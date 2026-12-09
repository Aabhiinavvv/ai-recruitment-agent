import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import { handleFirestoreError, OperationType } from '../lib/firestoreError';
import type {
  Candidate,
  HiringBrief,
  HiringStage,
  OutreachDraft,
  ScheduledInterview,
} from '../types';
import {
  DEFAULT_BACKUP_RETENTION_COUNT,
  DEFAULT_RETENTION_DAYS,
  computeRetentionExpiryIso,
  type BackupStorageEngine,
  type BackupTriggerType,
  type CompanyBackupSnapshotPayload,
  type CompanyDatabaseBackupRecord,
  type CompanyRole,
  type CompanyWorkspaceStateRecord,
} from '../types/company';

const LOCAL_WORKSPACE_PREFIX = 'talentflow_reliable_workspace_v1_';
const LOCAL_BACKUPS_PREFIX = 'talentflow_local_backups_v1_';

const VALID_STAGES = new Set<HiringStage>([
  'Screening',
  'Technical',
  'Interview',
  'Offered',
  'Rejected',
]);

function sanitizeId(raw: string, fallback = 'id'): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return (cleaned || fallback).slice(0, 64);
}

function makeShortId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return sanitizeId(`${prefix}-${Date.now()}-${rand}`);
}

function clampStr(val: string | undefined | null, maxLen: number, fallback = ''): string {
  const s = (val ?? fallback).trim();
  return s.slice(0, maxLen);
}

function timestampToIso(val: unknown): string | undefined {
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (typeof val === 'string') return val;
  return undefined;
}

/**
 * Recursively strips `undefined` values (and non-finite numbers) so Firestore
 * `setDoc` / `updateDoc` writes never fail with invalid-argument errors.
 */
export function sanitizeForFirestore<T>(value: T): T {
  if (value === null || value === undefined) {
    return null as unknown as T;
  }
  if (typeof value === 'number') {
    return (Number.isFinite(value) ? value : 0) as unknown as T;
  }
  if (typeof value !== 'object') {
    return value;
  }
  if (Array.isArray(value)) {
    return value
      .filter((item) => item !== undefined)
      .map((item) => sanitizeForFirestore(item)) as unknown as T;
  }
  const result: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    if (entry === undefined) continue;
    result[key] = sanitizeForFirestore(entry);
  }
  return result as T;
}

/**
 * Canonical key-sorted JSON serialization so SHA-256 digests are deterministic
 * across export, import, and repeated integrity checks.
 */
export function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableStringify(item)).join(',')}]`;
  }
  const keys = Object.keys(value as Record<string, unknown>).sort();
  const entries = keys
    .filter((k) => (value as Record<string, unknown>)[k] !== undefined)
    .map(
      (k) =>
        `${JSON.stringify(k)}:${stableStringify((value as Record<string, unknown>)[k])}`
    );
  return `{${entries.join(',')}}`;
}

/**
 * Fast deterministic non-crypto hash for dirty-checking local state before
 * dispatching Firestore writes (prevents redundant quota consumption).
 */
export function computeFastStateHash(value: unknown): string {
  const str = stableStringify(sanitizeForFirestore(value));
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < str.length; i += 1) {
    const ch = str.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + ((i & 255) << 1);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16)}-${(h2 >>> 0).toString(16)}-${str.length}`;
}

/**
 * Pure TypeScript SHA-256 fallback if Web Crypto `crypto.subtle` is unavailable.
 */
function sha256FallbackHex(ascii: string): string {
  const bytes = new TextEncoder().encode(ascii);
  const K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4,
    0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe,
    0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f,
    0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7,
    0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc,
    0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b,
    0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116,
    0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7,
    0xc67178f2,
  ]);
  const H = new Uint32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab,
    0x5be0cd19,
  ]);
  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);

  const w = new Uint32Array(64);
  const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i += 1) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i += 1) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i += 1) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + K[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;
      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }
    H[0] = (H[0] + a) >>> 0;
    H[1] = (H[1] + b) >>> 0;
    H[2] = (H[2] + c) >>> 0;
    H[3] = (H[3] + d) >>> 0;
    H[4] = (H[4] + e) >>> 0;
    H[5] = (H[5] + f) >>> 0;
    H[6] = (H[6] + g) >>> 0;
    H[7] = (H[7] + h) >>> 0;
  }
  return Array.from(H)
    .map((x) => x.toString(16).padStart(8, '0'))
    .join('');
}

export async function computeSnapshotSha256(
  snapshot: CompanyBackupSnapshotPayload
): Promise<string> {
  const canonical = stableStringify(sanitizeForFirestore(snapshot));
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    try {
      const encoded = new TextEncoder().encode(canonical);
      const digestBuffer = await crypto.subtle.digest('SHA-256', encoded);
      return Array.from(new Uint8Array(digestBuffer))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    } catch {
      return sha256FallbackHex(canonical);
    }
  }
  return sha256FallbackHex(canonical);
}

export async function verifyBackupChecksum(
  backup: CompanyDatabaseBackupRecord
): Promise<{ valid: boolean; computedChecksum: string }> {
  const computedChecksum = await computeSnapshotSha256(backup.snapshot);
  return {
    valid: computedChecksum === backup.checksumSha256,
    computedChecksum,
  };
}

function compactBriefForStorage(brief: HiringBrief | null): Record<string, unknown> | null {
  if (!brief) return null;
  return sanitizeForFirestore({
    company_name: clampStr(brief.company_name, 120),
    job_title: clampStr(brief.job_title, 140),
    location: clampStr(brief.location, 120),
    headcount: Math.max(1, Number(brief.headcount) || 1),
    salary_budget: clampStr(brief.salary_budget, 80),
    timeline: clampStr(brief.timeline, 80),
    requirements: clampStr(brief.requirements, 2500),
    jd: clampStr(brief.jd, 12000),
    status: brief.status,
    evaluation_rubric: brief.evaluation_rubric || null,
  });
}

function compactOutreachForStorage(
  queue: OutreachDraft[],
  maxItems = 80,
  maxBodyLen = 1800
): Array<Record<string, unknown>> {
  return queue.slice(0, maxItems).map((draft) =>
    sanitizeForFirestore({
      ...draft,
      subject: clampStr(draft.subject, 240),
      body: clampStr(draft.body, maxBodyLen),
      call_script: clampStr(draft.call_script, 600),
    }) as Record<string, unknown>
  );
}

function compactCandidateForBackup(
  cand: Candidate,
  includeResumeText: boolean
): Record<string, unknown> {
  return sanitizeForFirestore({
    ...cand,
    summary_excerpt: clampStr(cand.summary_excerpt, 500) || undefined,
    resume_text: includeResumeText ? clampStr(cand.resume_text, 2500) : '',
    private_notes: clampStr(cand.private_notes, 2000) || undefined,
    strengths: (cand.strengths || []).slice(0, 8),
    missing_skills: (cand.missing_skills || []).slice(0, 8),
    interview_feedback_reports: (cand.interview_feedback_reports || []).slice(-4),
  }) as Record<string, unknown>;
}

function measureUtf8Bytes(value: unknown): number {
  const json = JSON.stringify(value);
  return new TextEncoder().encode(json).length;
}

export function buildCompactBackupSnapshot(params: {
  companyName: string;
  brief: HiringBrief | null;
  cutoffScore: number;
  candidates: Candidate[];
  scheduledInterviews: ScheduledInterview[];
  outreachQueue: OutreachDraft[];
  retentionDays?: number;
  autoDeleteExpiredCandidates?: boolean;
}): { snapshot: CompanyBackupSnapshotPayload; approxBytes: number } {
  const buildWithResume = (includeResume: boolean, maxCandidates: number): CompanyBackupSnapshotPayload =>
    sanitizeForFirestore({
      schemaVersion: '1.0',
      capturedAt: new Date().toISOString(),
      companyName: clampStr(params.companyName, 120, 'Company Workspace'),
      brief: compactBriefForStorage(params.brief),
      cutoffScore: Math.max(0, Math.min(100, Math.round(Number(params.cutoffScore) || 75))),
      candidates: params.candidates
        .slice(0, maxCandidates)
        .map((c) => compactCandidateForBackup(c, includeResume)),
      scheduledInterviews: params.scheduledInterviews
        .slice(0, 80)
        .map((i) => sanitizeForFirestore(i) as unknown as Record<string, unknown>),
      outreachQueue: compactOutreachForStorage(params.outreachQueue, 80, 1200),
      retentionDays: params.retentionDays ?? DEFAULT_RETENTION_DAYS,
      autoDeleteExpiredCandidates: params.autoDeleteExpiredCandidates ?? true,
    });

  let snapshot = buildWithResume(true, 120);
  let bytes = measureUtf8Bytes(snapshot) + 1024;
  if (bytes > 850000) {
    snapshot = buildWithResume(false, 120);
    bytes = measureUtf8Bytes(snapshot) + 1024;
  }
  if (bytes > 850000) {
    snapshot = buildWithResume(false, 60);
    bytes = measureUtf8Bytes(snapshot) + 1024;
  }
  return {
    snapshot,
    approxBytes: Math.max(100, Math.min(940000, bytes)),
  };
}

// ---------------------------------------------------------------------------
// Resilient Local Storage Mirror (fallback + instant warm state)
// ---------------------------------------------------------------------------

export function saveWorkspaceStateLocal(
  companyId: string | null,
  payload: {
    brief: HiringBrief | null;
    cutoffScore: number;
    candidates: Candidate[];
    scheduledInterviews: ScheduledInterview[];
    outreachQueue: OutreachDraft[];
    storageRevision: number;
    lastSyncedAt: string;
  }
): void {
  if (typeof window === 'undefined') return;
  try {
    const key = `${LOCAL_WORKSPACE_PREFIX}${companyId || 'local'}`;
    window.localStorage.setItem(key, JSON.stringify(payload));
  } catch {
    // non-fatal if storage quota exceeded
  }
}

export function loadWorkspaceStateLocal(companyId: string | null): {
  brief: HiringBrief | null;
  cutoffScore: number;
  candidates: Candidate[];
  scheduledInterviews: ScheduledInterview[];
  outreachQueue: OutreachDraft[];
  storageRevision: number;
  lastSyncedAt: string;
} | null {
  if (typeof window === 'undefined') return null;
  try {
    const key = `${LOCAL_WORKSPACE_PREFIX}${companyId || 'local'}`;
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    return parsed;
  } catch {
    return null;
  }
}

function loadLocalBackups(companyId: string | null): CompanyDatabaseBackupRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const key = `${LOCAL_BACKUPS_PREFIX}${companyId || 'local'}`;
    const raw = window.localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveLocalBackups(
  companyId: string | null,
  backups: CompanyDatabaseBackupRecord[],
  retentionCount: number
): void {
  if (typeof window === 'undefined') return;
  try {
    const key = `${LOCAL_BACKUPS_PREFIX}${companyId || 'local'}`;
    window.localStorage.setItem(key, JSON.stringify(backups.slice(0, retentionCount)));
  } catch {
    // non-fatal
  }
}

// ---------------------------------------------------------------------------
// Durable Firestore Workspace State Sync
// ---------------------------------------------------------------------------

export async function loadCompanyWorkspaceState(
  companyId: string
): Promise<CompanyWorkspaceStateRecord | null> {
  const path = `companies/${companyId}/workspaceState/current`;
  try {
    const snap = await getDoc(doc(db, 'companies', companyId, 'workspaceState', 'current'));
    if (!snap.exists()) return null;
    const d = snap.data();
    return {
      companyId: d.companyId,
      brief: (d.brief as Record<string, unknown> | null) || null,
      cutoffScore: typeof d.cutoffScore === 'number' ? d.cutoffScore : 75,
      outreachQueue: Array.isArray(d.outreachQueue) ? d.outreachQueue : [],
      candidateCount: Number(d.candidateCount) || 0,
      interviewCount: Number(d.interviewCount) || 0,
      outreachCount: Number(d.outreachCount) || 0,
      storageRevision: Number(d.storageRevision) || 1,
      lastSyncedAt: d.lastSyncedAt || timestampToIso(d.updatedAt) || new Date().toISOString(),
      updatedByUid: d.updatedByUid,
      createdAt: timestampToIso(d.createdAt),
      updatedAt: timestampToIso(d.updatedAt),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function saveCompanyWorkspaceState(params: {
  companyId: string;
  userUid: string;
  brief: HiringBrief | null;
  cutoffScore: number;
  outreachQueue: OutreachDraft[];
  candidateCount: number;
  interviewCount: number;
  storageRevision: number;
}): Promise<{ storageRevision: number; lastSyncedAt: string }> {
  const path = `companies/${params.companyId}/workspaceState/current`;
  const ref = doc(db, 'companies', params.companyId, 'workspaceState', 'current');
  const nextRevision = Math.max(1, Math.min(10000000, Math.round(params.storageRevision)));
  const lastSyncedAt = new Date().toISOString();

  const mutableFields = {
    brief: compactBriefForStorage(params.brief),
    cutoffScore: Math.max(0, Math.min(100, Math.round(Number(params.cutoffScore) || 75))),
    outreachQueue: compactOutreachForStorage(params.outreachQueue, 100, 1800),
    candidateCount: Math.max(0, Math.min(10000, params.candidateCount)),
    interviewCount: Math.max(0, Math.min(10000, params.interviewCount)),
    outreachCount: Math.max(0, Math.min(10000, params.outreachQueue.length)),
    storageRevision: nextRevision,
    lastSyncedAt,
    updatedByUid: params.userUid,
    updatedAt: serverTimestamp(),
  };

  try {
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      await updateDoc(ref, mutableFields);
    } else {
      await setDoc(ref, {
        companyId: params.companyId,
        ...mutableFields,
        createdAt: serverTimestamp(),
      });
    }
    return { storageRevision: nextRevision, lastSyncedAt };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

// ---------------------------------------------------------------------------
// Immutable Point-in-Time Database Backups
// ---------------------------------------------------------------------------

export async function loadCompanyBackups(
  companyId: string | null
): Promise<CompanyDatabaseBackupRecord[]> {
  if (!companyId) {
    return loadLocalBackups(null);
  }
  const path = `companies/${companyId}/backups`;
  try {
    const snap = await getDocs(
      query(
        collection(db, 'companies', companyId, 'backups'),
        orderBy('createdAt', 'desc'),
        limit(50)
      )
    );
    return snap.docs.map((docSnap) => {
      const d = docSnap.data();
      return {
        backupId: d.backupId,
        companyId: d.companyId,
        label: d.label,
        triggerType: d.triggerType,
        storageEngine: d.storageEngine,
        checksumSha256: d.checksumSha256,
        approxBytes: Number(d.approxBytes) || 0,
        counts: d.counts || { candidates: 0, interviews: 0, outreachDrafts: 0 },
        createdByUid: d.createdByUid,
        createdByName: d.createdByName,
        createdByRole: d.createdByRole,
        snapshot: d.snapshot,
        createdAt: timestampToIso(d.createdAt) || d.snapshot?.capturedAt,
      } as CompanyDatabaseBackupRecord;
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createCompanyBackup(params: {
  companyId: string | null;
  companyName: string;
  userUid: string;
  userName: string;
  userRole: CompanyRole;
  label: string;
  triggerType: BackupTriggerType;
  brief: HiringBrief | null;
  cutoffScore: number;
  candidates: Candidate[];
  scheduledInterviews: ScheduledInterview[];
  outreachQueue: OutreachDraft[];
  retentionDays?: number;
  autoDeleteExpiredCandidates?: boolean;
  retentionCount?: number;
  canDeleteBackups?: boolean;
}): Promise<CompanyDatabaseBackupRecord> {
  const backupId = makeShortId('bkp');
  const { snapshot, approxBytes } = buildCompactBackupSnapshot({
    companyName: params.companyName,
    brief: params.brief,
    cutoffScore: params.cutoffScore,
    candidates: params.candidates,
    scheduledInterviews: params.scheduledInterviews,
    outreachQueue: params.outreachQueue,
    retentionDays: params.retentionDays,
    autoDeleteExpiredCandidates: params.autoDeleteExpiredCandidates,
  });
  const checksumSha256 = await computeSnapshotSha256(snapshot);
  const counts = {
    candidates: snapshot.candidates.length,
    interviews: snapshot.scheduledInterviews.length,
    outreachDrafts: snapshot.outreachQueue.length,
  };
  const cleanLabel = clampStr(
    params.label || `Backup (${params.triggerType})`,
    140,
    'Workspace Snapshot'
  );
  const safeName = clampStr(params.userName || 'Team Member', 120, 'Team Member');
  const storageEngine: BackupStorageEngine = params.companyId ? 'firestore' : 'local_archive';

  const record: CompanyDatabaseBackupRecord = {
    backupId,
    companyId: params.companyId || 'local-preview',
    label: cleanLabel,
    triggerType: params.triggerType,
    storageEngine,
    checksumSha256,
    approxBytes,
    counts,
    createdByUid: params.userUid || 'local-user',
    createdByName: safeName,
    createdByRole: params.userRole,
    snapshot,
    createdAt: snapshot.capturedAt,
  };

  if (!params.companyId) {
    const existing = loadLocalBackups(null);
    const updated = [record, ...existing];
    saveLocalBackups(
      null,
      updated,
      params.retentionCount ?? DEFAULT_BACKUP_RETENTION_COUNT
    );
    return record;
  }

  const path = `companies/${params.companyId}/backups/${backupId}`;
  try {
    await setDoc(doc(db, 'companies', params.companyId, 'backups', backupId), {
      backupId,
      companyId: params.companyId,
      label: cleanLabel,
      triggerType: params.triggerType,
      storageEngine: 'firestore',
      checksumSha256,
      approxBytes,
      counts,
      createdByUid: params.userUid,
      createdByName: safeName,
      createdByRole: params.userRole,
      snapshot,
      createdAt: serverTimestamp(),
    });

    // Enforce retention cap automatically if caller is Admin (who holds delete permission)
    const maxRetention = Math.max(
      3,
      Math.min(50, params.retentionCount ?? DEFAULT_BACKUP_RETENTION_COUNT)
    );
    if (params.canDeleteBackups) {
      try {
        const allSnap = await getDocs(
          query(
            collection(db, 'companies', params.companyId, 'backups'),
            orderBy('createdAt', 'desc'),
            limit(60)
          )
        );
        if (allSnap.docs.length > maxRetention) {
          const toPrune = allSnap.docs.slice(maxRetention);
          await Promise.all(toPrune.map((d) => deleteDoc(d.ref).catch(() => {})));
        }
      } catch {
        // non-fatal if retention prune skips
      }
    }

    return record;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function deleteCompanyBackup(
  companyId: string | null,
  backupId: string
): Promise<void> {
  if (!companyId) {
    const existing = loadLocalBackups(null);
    saveLocalBackups(
      null,
      existing.filter((b) => b.backupId !== backupId),
      50
    );
    return;
  }
  const path = `companies/${companyId}/backups/${backupId}`;
  try {
    await deleteDoc(doc(db, 'companies', companyId, 'backups', backupId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// ---------------------------------------------------------------------------
// Point-in-Time Restore to Firestore
// ---------------------------------------------------------------------------

export async function restoreWorkspaceSnapshotToFirestore(params: {
  companyId: string;
  userUid: string;
  snapshot: CompanyBackupSnapshotPayload;
  nextRevision: number;
}): Promise<{ restoredCandidates: number; restoredInterviews: number; lastSyncedAt: string }> {
  const { companyId, userUid, snapshot } = params;
  const restoredCandidates = (snapshot.candidates || []) as unknown as Candidate[];
  const restoredInterviews = (snapshot.scheduledInterviews || []) as unknown as ScheduledInterview[];
  const restoredOutreach = (snapshot.outreachQueue || []) as unknown as OutreachDraft[];
  const restoredBrief = (snapshot.brief as unknown as HiringBrief | null) || null;
  const cutoff = Math.max(0, Math.min(100, Math.round(Number(snapshot.cutoffScore) || 75)));

  // 1. Update workspaceState/current
  const { lastSyncedAt } = await saveCompanyWorkspaceState({
    companyId,
    userUid,
    brief: restoredBrief,
    cutoffScore: cutoff,
    outreachQueue: restoredOutreach,
    candidateCount: restoredCandidates.length,
    interviewCount: restoredInterviews.length,
    storageRevision: params.nextRevision,
  });

  // 2. Reconcile candidates collection with snapshot
  const candidatesPath = `companies/${companyId}/candidates`;
  try {
    const existingCandSnap = await getDocs(
      query(collection(db, 'companies', companyId, 'candidates'), limit(200))
    );
    const existingCandMap = new Map<string, Record<string, unknown>>();
    existingCandSnap.docs.forEach((d) => {
      existingCandMap.set(d.id, d.data());
    });

    const targetCandIds = new Set<string>();
    const batchOps: Array<() => void> = [];
    let batch = writeBatch(db);
    let opCount = 0;

    const flushIfNeeded = async () => {
      if (opCount >= 180) {
        await batch.commit();
        batch = writeBatch(db);
        opCount = 0;
      }
    };

    for (const cand of restoredCandidates.slice(0, 120)) {
      const candidateDocId = sanitizeId(cand.candidate_id, 'candidate');
      targetCandIds.add(candidateDocId);
      const candRef = doc(db, 'companies', companyId, 'candidates', candidateDocId);
      const rawStage = (cand.stage || 'Screening') as HiringStage;
      const safeStage: HiringStage = VALID_STAGES.has(rawStage) ? rawStage : 'Screening';
      const consentStatus =
        cand.consent_status === 'pending' || cand.consent_status === 'withdrawn'
          ? cand.consent_status
          : 'granted';
      const retentionExpiresAt = clampStr(
        cand.retention_expires_at ||
          computeRetentionExpiryIso(
            cand.consent_granted_at || cand.processed_at || new Date().toISOString(),
            cand.retention_days ?? snapshot.retentionDays ?? DEFAULT_RETENTION_DAYS
          ),
        40
      );

      const mutableCandFields = sanitizeForFirestore({
        name: clampStr(cand.name, 140, 'Candidate'),
        email: clampStr(cand.email, 160),
        role: clampStr(cand.role, 120, 'Role'),
        overallScore: Math.max(0, Math.min(100, Number(cand.overall_score) || 0)),
        stage: safeStage,
        decisionStatus: clampStr(cand.decision_status, 80, 'Pending recruiter review'),
        consentStatus,
        retentionExpiresAt,
        assignedInterviewerUids: [],
        interviewerNotes: clampStr(cand.private_notes || '', 10000),
        updatedByUid: userUid,
        payload: sanitizeForFirestore({
          ...cand,
          candidate_id: candidateDocId,
          resume_text: clampStr(cand.resume_text, 6000) || '',
        }),
        updatedAt: serverTimestamp(),
      });

      if (existingCandMap.has(candidateDocId)) {
        batch.update(candRef, mutableCandFields);
      } else {
        batch.set(candRef, {
          candidateId: candidateDocId,
          companyId,
          createdByUid: userUid,
          createdAt: serverTimestamp(),
          ...mutableCandFields,
        });
      }
      opCount += 1;
      await flushIfNeeded();
    }

    // Delete candidate docs not present in restored snapshot
    for (const [existingId] of existingCandMap) {
      if (!targetCandIds.has(existingId)) {
        batch.delete(doc(db, 'companies', companyId, 'candidates', existingId));
        opCount += 1;
        await flushIfNeeded();
      }
    }

    if (opCount > 0) {
      await batch.commit();
    }
    void batchOps;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, candidatesPath);
  }

  // 3. Reconcile interviews collection with snapshot
  const interviewsPath = `companies/${companyId}/interviews`;
  try {
    const existingIntSnap = await getDocs(
      query(collection(db, 'companies', companyId, 'interviews'), limit(200))
    );
    const existingIntIds = new Set(existingIntSnap.docs.map((d) => d.id));
    const targetIntIds = new Set<string>();
    let batch = writeBatch(db);
    let opCount = 0;

    const flushIfNeeded = async () => {
      if (opCount >= 180) {
        await batch.commit();
        batch = writeBatch(db);
        opCount = 0;
      }
    };

    for (const iv of restoredInterviews.slice(0, 80)) {
      const interviewId = sanitizeId(iv.id, 'interview');
      targetIntIds.add(interviewId);
      const ivRef = doc(db, 'companies', companyId, 'interviews', interviewId);
      const roundType =
        iv.roundType === 'coding' || iv.roundType === 'hr' ? iv.roundType : 'technical';
      const rawIvStatus = String(iv.status || 'Confirmed');
      const status =
        rawIvStatus === 'Completed' || rawIvStatus === 'Cancelled' || rawIvStatus === 'Rescheduled'
          ? rawIvStatus
          : 'Confirmed';

      const mutableIvFields = sanitizeForFirestore({
        candidateName: clampStr(iv.candidateName, 140, 'Candidate'),
        roundType,
        status,
        assignedInterviewerUids: [],
        payload: sanitizeForFirestore(iv) as unknown as Record<string, unknown>,
        updatedAt: serverTimestamp(),
      });

      if (existingIntIds.has(interviewId)) {
        batch.update(ivRef, mutableIvFields);
      } else {
        batch.set(ivRef, {
          interviewId,
          companyId,
          candidateId: sanitizeId(iv.candidateId, 'candidate'),
          createdByUid: userUid,
          createdAt: serverTimestamp(),
          ...mutableIvFields,
        });
      }
      opCount += 1;
      await flushIfNeeded();
    }

    for (const existingId of existingIntIds) {
      if (!targetIntIds.has(existingId)) {
        batch.delete(doc(db, 'companies', companyId, 'interviews', existingId));
        opCount += 1;
        await flushIfNeeded();
      }
    }

    if (opCount > 0) {
      await batch.commit();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, interviewsPath);
  }

  return {
    restoredCandidates: restoredCandidates.length,
    restoredInterviews: restoredInterviews.length,
    lastSyncedAt,
  };
}

// ---------------------------------------------------------------------------
// Live Storage Integrity Probe & Export/Import Helpers
// ---------------------------------------------------------------------------

export interface StorageIntegrityReport {
  checkedAt: string;
  storageBackend: 'firestore' | 'local_preview';
  latencyMs: number;
  workspaceStateReadable: boolean;
  candidatesReadableCount: number;
  interviewsReadableCount: number;
  backupsCheckedCount: number;
  backupsChecksumPassedCount: number;
  corruptedBackupIds: string[];
  healthy: boolean;
  summary: string;
}

export async function verifyFirestoreStorageHealth(
  companyId: string | null,
  backups: CompanyDatabaseBackupRecord[]
): Promise<StorageIntegrityReport> {
  const started = performance.now();
  let workspaceStateReadable = true;
  let candidatesReadableCount = 0;
  let interviewsReadableCount = 0;

  if (companyId) {
    try {
      const [wsSnap, candSnap, intSnap] = await Promise.all([
        getDoc(doc(db, 'companies', companyId, 'workspaceState', 'current')),
        getDocs(query(collection(db, 'companies', companyId, 'candidates'), limit(100))),
        getDocs(query(collection(db, 'companies', companyId, 'interviews'), limit(100))),
      ]);
      workspaceStateReadable = wsSnap.exists();
      candidatesReadableCount = candSnap.size;
      interviewsReadableCount = intSnap.size;
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, `companies/${companyId}/workspaceState/current`);
    }
  } else {
    const local = loadWorkspaceStateLocal(null);
    workspaceStateReadable = Boolean(local);
    candidatesReadableCount = local?.candidates?.length ?? 0;
    interviewsReadableCount = local?.scheduledInterviews?.length ?? 0;
  }

  const corruptedBackupIds: string[] = [];
  let passedCount = 0;
  for (const b of backups) {
    const res = await verifyBackupChecksum(b);
    if (res.valid) {
      passedCount += 1;
    } else {
      corruptedBackupIds.push(b.backupId);
    }
  }

  const latencyMs = Math.max(1, Math.round(performance.now() - started));
  const healthy = corruptedBackupIds.length === 0 && (companyId ? workspaceStateReadable : true);

  return {
    checkedAt: new Date().toISOString(),
    storageBackend: companyId ? 'firestore' : 'local_preview',
    latencyMs,
    workspaceStateReadable,
    candidatesReadableCount,
    interviewsReadableCount,
    backupsCheckedCount: backups.length,
    backupsChecksumPassedCount: passedCount,
    corruptedBackupIds,
    healthy,
    summary: healthy
      ? `Verified in ${latencyMs}ms · ${candidatesReadableCount} candidates, ${interviewsReadableCount} interviews, ${passedCount}/${backups.length} SHA-256 backup digests valid.`
      : `Integrity alert: ${corruptedBackupIds.length} backup(s) failed SHA-256 verification or workspace state not yet initialized.`,
  };
}

export function exportBackupArchiveJson(backup: CompanyDatabaseBackupRecord): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const archivePayload = {
    archiveFormat: 'talentflow-company-backup-v1',
    exportedAt: new Date().toISOString(),
    backupId: backup.backupId,
    companyId: backup.companyId,
    label: backup.label,
    triggerType: backup.triggerType,
    checksumSha256: backup.checksumSha256,
    createdAt: backup.createdAt || backup.snapshot.capturedAt,
    createdByName: backup.createdByName,
    snapshot: backup.snapshot,
  };
  const blob = new Blob([JSON.stringify(archivePayload, null, 2)], {
    type: 'application/json',
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  const safeSlug = sanitizeId(backup.snapshot.companyName || 'company', 'company').toLowerCase();
  const dateStamp = (backup.snapshot.capturedAt || new Date().toISOString()).slice(0, 10);
  anchor.href = url;
  anchor.download = `${safeSlug}-backup-${dateStamp}-${backup.backupId.slice(-6)}.json`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

export interface ParsedBackupArchiveResult {
  validFormat: boolean;
  checksumVerified: boolean;
  expectedChecksum?: string;
  computedChecksum?: string;
  label: string;
  snapshot?: CompanyBackupSnapshotPayload;
  error?: string;
}

export async function parseAndVerifyBackupFile(
  rawText: string
): Promise<ParsedBackupArchiveResult> {
  try {
    const parsed = JSON.parse(rawText);
    if (!parsed || typeof parsed !== 'object') {
      return {
        validFormat: false,
        checksumVerified: false,
        label: 'Invalid file',
        error: 'The selected file is not a valid JSON object.',
      };
    }

    const snapshot: CompanyBackupSnapshotPayload | undefined =
      parsed.snapshot && typeof parsed.snapshot === 'object'
        ? parsed.snapshot
        : parsed.schemaVersion === '1.0' && Array.isArray(parsed.candidates)
          ? parsed
          : undefined;

    if (
      !snapshot ||
      !Array.isArray(snapshot.candidates) ||
      !Array.isArray(snapshot.scheduledInterviews)
    ) {
      return {
        validFormat: false,
        checksumVerified: false,
        label: 'Unsupported archive',
        error: 'Archive is missing required candidate or interview snapshot arrays.',
      };
    }

    const computedChecksum = await computeSnapshotSha256(snapshot);
    const expectedChecksum =
      typeof parsed.checksumSha256 === 'string' ? parsed.checksumSha256.trim().toLowerCase() : '';
    const checksumVerified = Boolean(expectedChecksum && computedChecksum === expectedChecksum);

    if (expectedChecksum && !checksumVerified) {
      return {
        validFormat: true,
        checksumVerified: false,
        expectedChecksum,
        computedChecksum,
        label: String(parsed.label || snapshot.companyName || 'Imported Archive'),
        snapshot,
        error:
          'SHA-256 checksum mismatch detected. This archive was modified or corrupted after export and cannot be restored safely.',
      };
    }

    if (!expectedChecksum) {
      return {
        validFormat: false,
        checksumVerified: false,
        computedChecksum,
        label: String(parsed.label || snapshot.companyName || 'Unverified Archive'),
        error: 'Archive is missing its mandatory SHA-256 verification digest.',
      };
    }

    return {
      validFormat: true,
      checksumVerified: true,
      expectedChecksum,
      computedChecksum,
      label: String(parsed.label || `Imported Snapshot (${snapshot.companyName})`),
      snapshot,
    };
  } catch (err) {
    return {
      validFormat: false,
      checksumVerified: false,
      label: 'Parse failure',
      error: err instanceof Error ? err.message : 'Unable to parse backup JSON file.',
    };
  }
}
