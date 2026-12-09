import crypto from 'crypto';
import fs from 'fs/promises';
import path from 'path';
import firebaseConfig from '../../firebase-applet-config.json' with { type: 'json' };
import type {
  AuditActorRole,
  AuditCategory,
  AuditSeverity,
  AuditSource,
  ServerAuditChainIntegrityReport,
  ServerAuditLogEntry,
  ServerAuditQueryResponse,
} from '../types/audit.ts';
import type { CompanyRole } from '../types/company.ts';

const AUDIT_BASE_DIR = path.resolve(process.cwd(), 'data', 'audit-logs');
const BOOTSTRAP_ADMIN_EMAIL = 'aabhiinavv30@gmail.com';
const MAX_RETURNED_ENTRIES = 250;

const VALID_CATEGORIES = new Set<AuditCategory>([
  'auth_access',
  'hiring_brief',
  'candidate_pipeline',
  'interview_room',
  'outreach_comms',
  'company_governance',
  'billing_quota',
  'privacy_retention',
  'database_backup',
  'system_ai',
]);

const VALID_SEVERITIES = new Set<AuditSeverity>(['info', 'warning', 'critical']);

// Per-company serialized write queue so sequence & previousHash never race
const writeQueues = new Map<string, Promise<unknown>>();
const inMemoryLedgerCache = new Map<string, ServerAuditLogEntry[]>();

interface CachedMembershipCheck {
  allowed: boolean;
  role: CompanyRole;
  displayName?: string;
  expiresAt: number;
}
const membershipVerifyCache = new Map<string, CachedMembershipCheck>();

export function isSafeAuditScopeId(raw: unknown): raw is string {
  return typeof raw === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(raw.trim());
}

function clampStr(val: unknown, maxLen: number, fallback = ''): string {
  if (typeof val !== 'string') return fallback;
  const trimmed = val.trim();
  return (trimmed || fallback).slice(0, maxLen);
}

function sanitizeMetadata(input: unknown): Record<string, unknown> | undefined {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return undefined;
  const out: Record<string, unknown> = {};
  let count = 0;
  for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
    if (count >= 20) break;
    const cleanKey = clampStr(k, 60);
    if (!cleanKey) continue;
    if (v === null || typeof v === 'boolean' || typeof v === 'number') {
      if (typeof v === 'number' && !Number.isFinite(v)) continue;
      out[cleanKey] = v;
      count += 1;
    } else if (typeof v === 'string') {
      out[cleanKey] = v.trim().slice(0, 300);
      count += 1;
    } else if (Array.isArray(v)) {
      out[cleanKey] = v.slice(0, 10).map((item) => String(item).slice(0, 100));
      count += 1;
    }
  }
  return count > 0 ? out : undefined;
}

function resolveLedgerFilePath(scopeId: string): string {
  if (!isSafeAuditScopeId(scopeId)) {
    throw new Error('Invalid company or workspace audit scope identifier.');
  }
  const cleanId = scopeId.trim();
  const resolved = path.resolve(AUDIT_BASE_DIR, `${cleanId}.ndjson`);
  if (!resolved.startsWith(AUDIT_BASE_DIR + path.sep)) {
    throw new Error('Audit log path violates confinement boundaries.');
  }
  return resolved;
}

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableStringify(item)).join(',')}]`;
  }
  const keys = Object.keys(value as Record<string, unknown>).sort();
  const pairs = keys
    .filter((k) => (value as Record<string, unknown>)[k] !== undefined)
    .map(
      (k) =>
        `${JSON.stringify(k)}:${stableStringify((value as Record<string, unknown>)[k])}`
    );
  return `{${pairs.join(',')}}`;
}

function computeEntryHash(entryWithoutHash: Omit<ServerAuditLogEntry, 'entryHash'>): string {
  const canonical = stableStringify(entryWithoutHash);
  return crypto.createHash('sha256').update(canonical, 'utf8').digest('hex');
}

export function inferAuditCategoryAndSeverity(
  action: string,
  subject: string
): { category: AuditCategory; severity: AuditSeverity } {
  const hay = `${action} ${subject}`.toLowerCase();

  if (hay.includes('restore') || hay.includes('backup') || hay.includes('snapshot')) {
    return {
      category: 'database_backup',
      severity: hay.includes('restore') || hay.includes('deleted') ? 'critical' : 'info',
    };
  }
  if (
    hay.includes('consent') ||
    hay.includes('retention') ||
    hay.includes('purged') ||
    hay.includes('deleted') ||
    hay.includes('privacy')
  ) {
    return {
      category: 'privacy_retention',
      severity: hay.includes('deleted') || hay.includes('purged') ? 'warning' : 'info',
    };
  }
  if (hay.includes('billing') || hay.includes('plan') || hay.includes('invoice') || hay.includes('quota')) {
    return {
      category: 'billing_quota',
      severity: hay.includes('upgrade') || hay.includes('plan') ? 'warning' : 'info',
    };
  }
  if (
    hay.includes('role') ||
    hay.includes('invite') ||
    hay.includes('member') ||
    hay.includes('company account') ||
    hay.includes('suspended')
  ) {
    return {
      category: 'company_governance',
      severity: hay.includes('suspended') || hay.includes('removed') || hay.includes('role') ? 'warning' : 'info',
    };
  }
  if (
    hay.includes('gmail') ||
    hay.includes('outreach') ||
    hay.includes('calendar') ||
    hay.includes('scheduled') ||
    hay.includes('cancelled')
  ) {
    return {
      category: 'outreach_comms',
      severity: hay.includes('cancelled') ? 'warning' : 'info',
    };
  }
  if (
    hay.includes('interview') ||
    hay.includes('sandbox') ||
    hay.includes('scorecard') ||
    hay.includes('coding') ||
    hay.includes('guest portal')
  ) {
    return {
      category: 'interview_room',
      severity: 'info',
    };
  }
  if (hay.includes('brief') || hay.includes('rubric') || hay.includes('job description') || hay.includes('public job')) {
    return {
      category: 'hiring_brief',
      severity: 'info',
    };
  }
  if (
    hay.includes('sign-in') ||
    hay.includes('session') ||
    hay.includes('authenticated') ||
    hay.includes('access')
  ) {
    return {
      category: 'auth_access',
      severity: 'info',
    };
  }
  if (hay.includes('orchestra') || hay.includes('gemini') || hay.includes('ai ')) {
    return {
      category: 'system_ai',
      severity: 'info',
    };
  }
  return { category: 'candidate_pipeline', severity: 'info' };
}

async function readLedgerFromDisk(scopeId: string): Promise<ServerAuditLogEntry[]> {
  const cached = inMemoryLedgerCache.get(scopeId);
  if (cached) return cached;

  const filePath = resolveLedgerFilePath(scopeId);
  try {
    const raw = await fs.readFile(filePath, 'utf8');
    const entries: ServerAuditLogEntry[] = [];
    for (const line of raw.split('\n')) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      try {
        const parsed = JSON.parse(trimmed) as ServerAuditLogEntry;
        if (parsed && typeof parsed.entryId === 'string' && typeof parsed.sequence === 'number') {
          entries.push(parsed);
        }
      } catch {
        // skip corrupted trailing line; integrity verification will flag if sequence breaks
      }
    }
    inMemoryLedgerCache.set(scopeId, entries);
    return entries;
  } catch (err) {
    const code = (err as { code?: string })?.code;
    if (code === 'ENOENT') {
      inMemoryLedgerCache.set(scopeId, []);
      return [];
    }
    throw err;
  }
}

function enqueueSerializedWrite<T>(scopeId: string, fn: () => Promise<T>): Promise<T> {
  const previous = writeQueues.get(scopeId) || Promise.resolve();
  const next = previous.then(fn, fn);
  writeQueues.set(
    scopeId,
    next.catch(() => undefined)
  );
  return next;
}

export async function appendServerAuditLog(params: {
  companyId: string;
  actorUid: string;
  actorEmail: string;
  actorName: string;
  actorRole: AuditActorRole;
  category?: AuditCategory;
  severity?: AuditSeverity;
  source: AuditSource;
  action: string;
  subject: string;
  httpMethod?: string;
  endpoint?: string;
  ipAddress?: string;
  userAgent?: string;
  metadata?: Record<string, unknown>;
}): Promise<ServerAuditLogEntry> {
  const safeScopeId = isSafeAuditScopeId(params.companyId)
    ? params.companyId.trim()
    : 'global-server';
  const cleanAction = clampStr(params.action, 320, 'Recorded event');
  const cleanSubject = clampStr(params.subject, 200, 'Workspace');
  const inferred = inferAuditCategoryAndSeverity(cleanAction, cleanSubject);
  const category: AuditCategory =
    params.category && VALID_CATEGORIES.has(params.category)
      ? params.category
      : inferred.category;
  const severity: AuditSeverity =
    params.severity && VALID_SEVERITIES.has(params.severity)
      ? params.severity
      : inferred.severity;

  return enqueueSerializedWrite(safeScopeId, async () => {
    await fs.mkdir(AUDIT_BASE_DIR, { recursive: true });
    const filePath = resolveLedgerFilePath(safeScopeId);
    const existing = await readLedgerFromDisk(safeScopeId);
    const prev = existing[existing.length - 1];
    const sequence = prev ? prev.sequence + 1 : 1;
    const previousHash = prev ? prev.entryHash : 'GENESIS';

    const entryWithoutHash: Omit<ServerAuditLogEntry, 'entryHash'> = {
      entryId: `srv-${Date.now().toString(36)}-${crypto.randomBytes(4).toString('hex')}`,
      sequence,
      companyId: safeScopeId,
      serverTimestamp: new Date().toISOString(),
      actorUid: clampStr(params.actorUid, 128, 'system'),
      actorEmail: clampStr(params.actorEmail, 160, 'system@talentflow.internal'),
      actorName: clampStr(params.actorName, 120, 'Team Member'),
      actorRole: params.actorRole,
      category,
      severity,
      source: params.source,
      action: cleanAction,
      subject: cleanSubject,
      ...(params.httpMethod ? { httpMethod: clampStr(params.httpMethod, 12) } : {}),
      ...(params.endpoint ? { endpoint: clampStr(params.endpoint, 160) } : {}),
      ...(params.ipAddress ? { ipAddress: clampStr(params.ipAddress, 64) } : {}),
      ...(params.userAgent ? { userAgent: clampStr(params.userAgent, 180) } : {}),
      ...(params.metadata ? { metadata: sanitizeMetadata(params.metadata) } : {}),
      previousHash,
    };

    const entry: ServerAuditLogEntry = {
      ...entryWithoutHash,
      entryHash: computeEntryHash(entryWithoutHash),
    };

    await fs.appendFile(filePath, `${JSON.stringify(entry)}\n`, {
      encoding: 'utf8',
      mode: 0o600,
    });
    existing.push(entry);
    inMemoryLedgerCache.set(safeScopeId, existing);
    return entry;
  });
}

export async function verifyServerAuditChain(
  companyId: string
): Promise<ServerAuditChainIntegrityReport> {
  const safeScopeId = companyId.trim();
  const entries = await readLedgerFromDisk(safeScopeId);
  const checkedAt = new Date().toISOString();

  if (entries.length === 0) {
    return {
      valid: true,
      companyId: safeScopeId,
      totalEntries: 0,
      verifiedEntries: 0,
      brokenAtSequence: null,
      brokenReason: null,
      genesisHash: null,
      headHash: null,
      latestSequence: 0,
      firstTimestamp: null,
      latestTimestamp: null,
      checkedAt,
    };
  }

  let expectedPrevHash = 'GENESIS';
  for (let i = 0; i < entries.length; i += 1) {
    const entry = entries[i];
    const expectedSeq = i + 1;

    if (entry.sequence !== expectedSeq) {
      return {
        valid: false,
        companyId: safeScopeId,
        totalEntries: entries.length,
        verifiedEntries: i,
        brokenAtSequence: expectedSeq,
        brokenReason: `Expected sequence #${expectedSeq} but found #${entry.sequence}.`,
        genesisHash: entries[0]?.entryHash || null,
        headHash: entries[entries.length - 1]?.entryHash || null,
        latestSequence: entries[entries.length - 1]?.sequence || 0,
        firstTimestamp: entries[0]?.serverTimestamp || null,
        latestTimestamp: entries[entries.length - 1]?.serverTimestamp || null,
        checkedAt,
      };
    }

    if (entry.previousHash !== expectedPrevHash) {
      return {
        valid: false,
        companyId: safeScopeId,
        totalEntries: entries.length,
        verifiedEntries: i,
        brokenAtSequence: entry.sequence,
        brokenReason: `Previous hash link mismatch at sequence #${entry.sequence}.`,
        genesisHash: entries[0]?.entryHash || null,
        headHash: entries[entries.length - 1]?.entryHash || null,
        latestSequence: entries[entries.length - 1]?.sequence || 0,
        firstTimestamp: entries[0]?.serverTimestamp || null,
        latestTimestamp: entries[entries.length - 1]?.serverTimestamp || null,
        checkedAt,
      };
    }

    const { entryHash, ...withoutHash } = entry;
    const recomputed = computeEntryHash(withoutHash);
    if (recomputed !== entryHash) {
      return {
        valid: false,
        companyId: safeScopeId,
        totalEntries: entries.length,
        verifiedEntries: i,
        brokenAtSequence: entry.sequence,
        brokenReason: `SHA-256 digest mismatch at sequence #${entry.sequence}.`,
        genesisHash: entries[0]?.entryHash || null,
        headHash: entries[entries.length - 1]?.entryHash || null,
        latestSequence: entries[entries.length - 1]?.sequence || 0,
        firstTimestamp: entries[0]?.serverTimestamp || null,
        latestTimestamp: entries[entries.length - 1]?.serverTimestamp || null,
        checkedAt,
      };
    }

    expectedPrevHash = entry.entryHash;
  }

  return {
    valid: true,
    companyId: safeScopeId,
    totalEntries: entries.length,
    verifiedEntries: entries.length,
    brokenAtSequence: null,
    brokenReason: null,
    genesisHash: entries[0]?.entryHash || null,
    headHash: entries[entries.length - 1]?.entryHash || null,
    latestSequence: entries[entries.length - 1]?.sequence || 0,
    firstTimestamp: entries[0]?.serverTimestamp || null,
    latestTimestamp: entries[entries.length - 1]?.serverTimestamp || null,
    checkedAt,
  };
}

export async function queryServerAuditLogs(
  companyId: string,
  filters: {
    search?: string;
    category?: string;
    severity?: string;
    source?: string;
    actorRole?: string;
    limit?: number;
    offset?: number;
  } = {}
): Promise<ServerAuditQueryResponse> {
  const safeScopeId = companyId.trim();
  const allEntries = await readLedgerFromDisk(safeScopeId);
  const integrity = await verifyServerAuditChain(safeScopeId);

  const categoryCounts: Record<string, number> = {};
  const severityCounts: Record<AuditSeverity, number> = {
    info: 0,
    warning: 0,
    critical: 0,
  };

  for (const e of allEntries) {
    categoryCounts[e.category] = (categoryCounts[e.category] || 0) + 1;
    severityCounts[e.severity] = (severityCounts[e.severity] || 0) + 1;
  }

  const searchQ = (filters.search || '').trim().toLowerCase();
  const catFilter =
    filters.category && VALID_CATEGORIES.has(filters.category as AuditCategory)
      ? (filters.category as AuditCategory)
      : null;
  const sevFilter =
    filters.severity && VALID_SEVERITIES.has(filters.severity as AuditSeverity)
      ? (filters.severity as AuditSeverity)
      : null;
  const sourceFilter =
    filters.source === 'client_action' || filters.source === 'server_route'
      ? filters.source
      : null;
  const roleFilter =
    filters.actorRole &&
    ['admin', 'recruiter', 'interviewer', 'system', 'candidate'].includes(filters.actorRole)
      ? filters.actorRole
      : null;

  // Return newest entries first
  const filtered = [...allEntries]
    .reverse()
    .filter((entry) => {
      if (catFilter && entry.category !== catFilter) return false;
      if (sevFilter && entry.severity !== sevFilter) return false;
      if (sourceFilter && entry.source !== sourceFilter) return false;
      if (roleFilter && entry.actorRole !== roleFilter) return false;
      if (searchQ) {
        const hay = [
          entry.action,
          entry.subject,
          entry.actorName,
          entry.actorEmail,
          entry.entryId,
          entry.endpoint || '',
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(searchQ)) return false;
      }
      return true;
    });

  const safeLimit = Math.max(
    1,
    Math.min(MAX_RETURNED_ENTRIES, Math.round(Number(filters.limit) || 100))
  );
  const safeOffset = Math.max(0, Math.round(Number(filters.offset) || 0));

  return {
    companyId: safeScopeId,
    entries: filtered.slice(safeOffset, safeOffset + safeLimit),
    totalMatched: filtered.length,
    totalInLedger: allEntries.length,
    categoryCounts,
    severityCounts,
    integrity,
  };
}

function escapeCsvCell(val: unknown): string {
  const str = String(val ?? '');
  // Prevent CSV formula injection in spreadsheet tools
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function formatServerAuditLogsCsv(entries: ServerAuditLogEntry[]): string {
  const headers = [
    'Sequence',
    'Entry ID',
    'Server Timestamp (UTC)',
    'Company ID',
    'Actor Name',
    'Actor Email',
    'Actor Role',
    'Category',
    'Severity',
    'Source',
    'Action',
    'Subject',
    'HTTP Endpoint',
    'IP Address',
    'Previous SHA-256',
    'Entry SHA-256',
  ];
  const rows = entries.map((e) =>
    [
      e.sequence,
      e.entryId,
      e.serverTimestamp,
      e.companyId,
      e.actorName,
      e.actorEmail,
      e.actorRole,
      e.category,
      e.severity,
      e.source,
      e.action,
      e.subject,
      e.endpoint ? `${e.httpMethod || 'POST'} ${e.endpoint}` : '',
      e.ipAddress || '',
      e.previousHash,
      e.entryHash,
    ]
      .map(escapeCsvCell)
      .join(',')
  );
  return [headers.map(escapeCsvCell).join(','), ...rows].join('\n');
}

/**
 * Verifies the caller's membership & true role in a Firestore company using
 * the caller's own Firebase ID token via the Firestore REST API so firestore.rules
 * are natively enforced without requiring Admin SDK IAM permissions.
 */
export async function authorizeCompanyAuditAccess(params: {
  companyId: string;
  uid: string;
  email?: string | null;
  bearerToken: string;
}): Promise<{ allowed: boolean; role: CompanyRole; displayName?: string; reason?: string }> {
  const { companyId, uid, email, bearerToken } = params;
  if (!isSafeAuditScopeId(companyId) || !isSafeAuditScopeId(uid)) {
    return { allowed: false, role: 'interviewer', reason: 'Invalid company or user ID.' };
  }

  // Personal scope is strictly owned by the authenticated uid
  if (companyId === `personal-${uid}`) {
    return { allowed: true, role: 'admin' };
  }

  const cacheKey = `${companyId}:${uid}`;
  const cached = membershipVerifyCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return {
      allowed: cached.allowed,
      role: cached.role,
      displayName: cached.displayName,
    };
  }

  const isBootstrap = Boolean(email && email.trim().toLowerCase() === BOOTSTRAP_ADMIN_EMAIL);

  try {
    const projectId = firebaseConfig.projectId;
    const databaseId = firebaseConfig.firestoreDatabaseId || '(default)';
    const endpoint = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      projectId
    )}/databases/${encodeURIComponent(
      databaseId
    )}/documents/companies/${encodeURIComponent(companyId)}/members/${encodeURIComponent(uid)}`;

    const resp = await fetch(endpoint, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${bearerToken}`,
      },
    });

    if (resp.ok) {
      const docJson = (await resp.json()) as {
        fields?: Record<string, { stringValue?: string }>;
      };
      const status = docJson.fields?.status?.stringValue;
      const rawRole = docJson.fields?.role?.stringValue;
      const displayName = docJson.fields?.displayName?.stringValue;
      const role: CompanyRole =
        rawRole === 'admin' || rawRole === 'recruiter' ? rawRole : 'interviewer';
      const allowed = status === 'active';
      membershipVerifyCache.set(cacheKey, {
        allowed,
        role,
        displayName,
        expiresAt: Date.now() + 30_000,
      });
      return {
        allowed,
        role,
        displayName,
        ...(allowed ? {} : { reason: 'Company membership is suspended.' }),
      };
    }

    if (isBootstrap) {
      membershipVerifyCache.set(cacheKey, {
        allowed: true,
        role: 'admin',
        expiresAt: Date.now() + 30_000,
      });
      return { allowed: true, role: 'admin' };
    }

    return {
      allowed: false,
      role: 'interviewer',
      reason: 'Caller is not an active member of this company workspace.',
    };
  } catch {
    if (isBootstrap) {
      return { allowed: true, role: 'admin' };
    }
    return {
      allowed: false,
      role: 'interviewer',
      reason: 'Unable to verify company membership for audit access.',
    };
  }
}
