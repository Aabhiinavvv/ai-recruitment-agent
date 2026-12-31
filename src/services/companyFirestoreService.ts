import { User } from 'firebase/auth';
import {
  collection,
  collectionGroup,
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
  where,
  writeBatch,
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import { handleFirestoreError, OperationType } from '../lib/firestoreError';
import type {
  AuditEvent,
  Candidate,
  HiringBrief,
  ScheduledInterview,
} from '../types';
import {
  DEFAULT_BACKUP_RETENTION_COUNT,
  DEFAULT_RETENTION_DAYS,
  computeRetentionExpiryIso,
  type CompanyAuditEntry,
  type CompanyInvite,
  type CompanyMember,
  type CompanyMemberStatus,
  type CompanyRole,
  type CompanyWorkspace,
} from '../types/company';

function sanitizeId(raw: string, fallback = 'id'): string {
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '');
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

function cleanUndefined<T>(val: T): T {
  if (val === null || val === undefined) return null as unknown as T;
  if (typeof val === 'number') return (Number.isFinite(val) ? val : 0) as unknown as T;
  if (typeof val !== 'object') return val;
  if (Array.isArray(val)) {
    return val.filter((x) => x !== undefined).map((x) => cleanUndefined(x)) as unknown as T;
  }
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
    if (v === undefined) continue;
    out[k] = cleanUndefined(v);
  }
  return out as T;
}

function compactCandidatePayload(cand: Candidate): Record<string, unknown> {
  return cleanUndefined({
    candidate_id: cand.candidate_id,
    name: cand.name,
    email: cand.email,
    phone: cand.phone || null,
    role: cand.role,
    overall_score: cand.overall_score,
    stage: cand.stage || 'Screening',
    decision_status: cand.decision_status,
    recruiter_decision: cand.recruiter_decision || null,
    current_round: cand.current_round,
    dimension_scores: cand.dimension_scores,
    skill_scores: cand.skill_scores,
    strengths: (cand.strengths || []).slice(0, 10),
    missing_skills: (cand.missing_skills || []).slice(0, 10),
    location: cand.location || null,
    detected_title: cand.detected_title || null,
    education_summary: cand.education_summary || null,
    experience_years: cand.experience_years || null,
    summary_excerpt: clampStr(cand.summary_excerpt, 800) || null,
    resume_text: clampStr(cand.resume_text, 6000) || '',
    private_notes: clampStr(cand.private_notes, 4000) || null,
    ats_score: cand.ats_score ?? null,
    processed_at: cand.processed_at || null,
    consent_status: cand.consent_status || 'granted',
    consent_granted_at: cand.consent_granted_at || null,
    consent_scope: cand.consent_scope || null,
    retention_days: cand.retention_days ?? null,
    retention_expires_at: cand.retention_expires_at || null,
    experience_years_num: cand.experience_years_num ?? null,
    human_approval: cand.human_approval || null,
    pending_stage_recommendation: cand.pending_stage_recommendation || null,
    digital_profile_sources: (cand.digital_profile_sources || []).slice(0, 6),
    digital_profile_report: cand.digital_profile_report || null,
    cross_round_consistency_report: cand.cross_round_consistency_report || null,
    panel_consensus: cand.panel_consensus || null,
    resume_versions: (cand.resume_versions || []).slice(-5).map((v) => ({
      ...v,
      resumeText: clampStr(v.resumeText, 2500),
    })),
    interview_feedback_reports: (cand.interview_feedback_reports || []).slice(-5),
  });
}

export async function ensureUserPrivateProfile(user: User): Promise<{
  uid: string;
  email: string;
  displayName: string;
  activeCompanyId: string | null;
}> {
  const path = `users/${user.uid}/private/profile`;
  const ref = doc(db, 'users', user.uid, 'private', 'profile');
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data();
      return {
        uid: data.uid,
        email: data.email,
        displayName: data.displayName,
        activeCompanyId: data.activeCompanyId || null,
      };
    }

    const displayName = clampStr(
      user.displayName || user.email?.split('@')[0] || 'Team Member',
      120,
      'Team Member'
    );
    const email = clampStr(user.email || `${user.uid}@company.local`, 160);
    await setDoc(ref, {
      uid: user.uid,
      email,
      displayName,
      activeCompanyId: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return {
      uid: user.uid,
      email,
      displayName,
      activeCompanyId: null,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function setUserActiveCompany(
  uid: string,
  companyId: string | null
): Promise<void> {
  const path = `users/${uid}/private/profile`;
  try {
    await updateDoc(doc(db, 'users', uid, 'private', 'profile'), {
      activeCompanyId: companyId ? sanitizeId(companyId) : null,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export interface DiscoveredCompanyContext {
  memberships: CompanyMember[];
  companies: CompanyWorkspace[];
  pendingInvites: CompanyInvite[];
  activeCompanyId: string | null;
}

function isMissingIndexError(err: unknown): boolean {
  const code = (err as { code?: string })?.code || '';
  const msg = err instanceof Error ? err.message : String(err);
  return code === 'failed-precondition' || msg.toLowerCase().includes('requires an index');
}

export async function discoverUserCompanyContext(
  user: User
): Promise<DiscoveredCompanyContext> {
  const profile = await ensureUserPrivateProfile(user);
  const membershipMap = new Map<string, CompanyMember>();
  const pendingInviteMap = new Map<string, CompanyInvite>();
  const companyMap = new Map<string, CompanyWorkspace>();

  const pushMemberDoc = (d: Record<string, any>) => {
    if (!d?.companyId) return;
    membershipMap.set(d.companyId, {
      uid: d.uid,
      companyId: d.companyId,
      email: d.email,
      displayName: d.displayName,
      role: d.role,
      status: d.status,
      department: d.department || '',
      assignedCandidateIds: Array.isArray(d.assignedCandidateIds) ? d.assignedCandidateIds : [],
      invitedByUid: d.invitedByUid,
      claimInviteId: d.claimInviteId,
      createdAt: timestampToIso(d.createdAt),
      updatedAt: timestampToIso(d.updatedAt),
    });
  };

  // 1. Direct owner query (always supported by default single-field indexes)
  try {
    const ownedQ = query(
      collection(db, 'companies'),
      where('ownerUid', '==', user.uid),
      limit(10)
    );
    const ownedSnap = await getDocs(ownedQ);
    for (const cDoc of ownedSnap.docs) {
      const d = cDoc.data();
      companyMap.set(d.companyId, {
        companyId: d.companyId,
        name: d.name,
        domain: d.domain || '',
        ownerUid: d.ownerUid,
        ownerEmail: d.ownerEmail,
        activeJobTitle: d.activeJobTitle || '',
        briefStatus: d.briefStatus,
        briefSummary: d.briefSummary || null,
        inviteOnlySignIn: d.inviteOnlySignIn ?? true,
        candidateRetentionDays:
          typeof d.candidateRetentionDays === 'number'
            ? d.candidateRetentionDays
            : DEFAULT_RETENTION_DAYS,
        autoDeleteExpiredCandidates: d.autoDeleteExpiredCandidates ?? true,
        autoBackupEnabled: d.autoBackupEnabled ?? true,
        backupRetentionCount:
          typeof d.backupRetentionCount === 'number'
            ? d.backupRetentionCount
            : DEFAULT_BACKUP_RETENTION_COUNT,
        createdAt: timestampToIso(d.createdAt),
        updatedAt: timestampToIso(d.updatedAt),
      });
      try {
        const mSnap = await getDoc(doc(db, 'companies', d.companyId, 'members', user.uid));
        if (mSnap.exists()) pushMemberDoc(mSnap.data());
      } catch {
        // handled below
      }
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'companies');
  }

  // 2. Direct saved activeCompanyId lookup (works for any invited member without collectionGroup index)
  if (profile.activeCompanyId && !membershipMap.has(profile.activeCompanyId)) {
    try {
      const mSnap = await getDoc(doc(db, 'companies', profile.activeCompanyId, 'members', user.uid));
      if (mSnap.exists()) {
        pushMemberDoc(mSnap.data());
      }
    } catch {
      // non-fatal if user was removed from previous company
    }
  }

  // 3. Direct URL invite link lookup (?joinCompany=...&inviteId=...)
  if (typeof window !== 'undefined' && user.email) {
    const urlParams = new URLSearchParams(window.location.search);
    const joinCo = sanitizeId(urlParams.get('joinCompany') || '', '');
    const joinInv = sanitizeId(urlParams.get('inviteId') || '', '');
    if (joinCo && joinInv) {
      try {
        const invSnap = await getDoc(doc(db, 'companies', joinCo, 'invites', joinInv));
        if (invSnap.exists()) {
          const d = invSnap.data();
          if (d.status === 'pending') {
            pendingInviteMap.set(d.inviteId, {
              inviteId: d.inviteId,
              companyId: d.companyId,
              companyName: d.companyName,
              invitedEmail: d.invitedEmail,
              invitedName: d.invitedName || '',
              role: d.role,
              department: d.department || '',
              status: d.status,
              invitedByUid: d.invitedByUid,
              acceptedByUid: d.acceptedByUid || null,
              createdAt: timestampToIso(d.createdAt),
              updatedAt: timestampToIso(d.updatedAt),
            });
          }
        }
      } catch {
        // non-fatal if invalid or belongs to another email
      }
    }
  }

  // 4. Collection-group discovery across all companies
  try {
    const memberQ = query(
      collectionGroup(db, 'members'),
      where('uid', '==', user.uid),
      limit(10)
    );
    const memberSnap = await getDocs(memberQ);
    memberSnap.forEach((docSnap) => {
      pushMemberDoc(docSnap.data());
    });
  } catch (err) {
    if (!isMissingIndexError(err)) {
      handleFirestoreError(err, OperationType.LIST, 'collectionGroup/members');
    }
  }

  if (user.email) {
    const emailLower = user.email.trim().toLowerCase();
    try {
      const inviteQ = query(
        collectionGroup(db, 'invites'),
        where('invitedEmail', '==', emailLower),
        limit(10)
      );
      const inviteSnap = await getDocs(inviteQ);
      inviteSnap.forEach((docSnap) => {
        const d = docSnap.data();
        if (d.status === 'pending') {
          pendingInviteMap.set(d.inviteId, {
            inviteId: d.inviteId,
            companyId: d.companyId,
            companyName: d.companyName,
            invitedEmail: d.invitedEmail,
            invitedName: d.invitedName || '',
            role: d.role,
            department: d.department || '',
            status: d.status,
            invitedByUid: d.invitedByUid,
            acceptedByUid: d.acceptedByUid || null,
            createdAt: timestampToIso(d.createdAt),
            updatedAt: timestampToIso(d.updatedAt),
          });
        }
      });
    } catch (err) {
      if (!isMissingIndexError(err)) {
        handleFirestoreError(err, OperationType.LIST, 'collectionGroup/invites');
      }
    }
  }

  const memberships = Array.from(membershipMap.values());
  for (const m of memberships.filter((mem) => mem.status === 'active')) {
    if (companyMap.has(m.companyId)) continue;
    const companyPathStr = `companies/${m.companyId}`;
    try {
      const cSnap = await getDoc(doc(db, 'companies', m.companyId));
      if (cSnap.exists()) {
        const d = cSnap.data();
        companyMap.set(d.companyId, {
          companyId: d.companyId,
          name: d.name,
          domain: d.domain || '',
          ownerUid: d.ownerUid,
          ownerEmail: d.ownerEmail,
          activeJobTitle: d.activeJobTitle || '',
          briefStatus: d.briefStatus,
          briefSummary: d.briefSummary || null,
          inviteOnlySignIn: d.inviteOnlySignIn ?? true,
          candidateRetentionDays:
            typeof d.candidateRetentionDays === 'number'
              ? d.candidateRetentionDays
              : DEFAULT_RETENTION_DAYS,
          autoDeleteExpiredCandidates: d.autoDeleteExpiredCandidates ?? true,
          autoBackupEnabled: d.autoBackupEnabled ?? true,
          backupRetentionCount:
            typeof d.backupRetentionCount === 'number'
              ? d.backupRetentionCount
              : DEFAULT_BACKUP_RETENTION_COUNT,
          createdAt: timestampToIso(d.createdAt),
          updatedAt: timestampToIso(d.updatedAt),
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, companyPathStr);
    }
  }

  const companies = Array.from(companyMap.values());
  const pendingInvites = Array.from(pendingInviteMap.values());
  const activeCompanyId =
    profile.activeCompanyId && companies.some((c) => c.companyId === profile.activeCompanyId)
      ? profile.activeCompanyId
      : companies[0]?.companyId || null;

  return {
    memberships,
    companies,
    pendingInvites,
    activeCompanyId,
  };
}

export async function createCompanyWorkspace(params: {
  user: User;
  companyName: string;
  domain?: string;
  department?: string;
  brief?: HiringBrief | null;
}): Promise<{ company: CompanyWorkspace; member: CompanyMember }> {
  const { user, companyName, domain, department, brief } = params;
  const companyId = makeShortId(`co-${sanitizeId(companyName.slice(0, 16), 'company')}`);
  const displayName = clampStr(
    user.displayName || user.email?.split('@')[0] || 'Company Admin',
    120,
    'Company Admin'
  );
  const email = clampStr(user.email || '', 160);
  const cleanName = clampStr(companyName, 120, 'My Company');
  const cleanDomain = clampStr(domain || (email.includes('@') ? email.split('@')[1] : ''), 120);

  const batch = writeBatch(db);
  const companyRef = doc(db, 'companies', companyId);
  const memberRef = doc(db, 'companies', companyId, 'members', user.uid);
  const profileRef = doc(db, 'users', user.uid, 'private', 'profile');

  const briefSummary = brief
    ? {
        company_name: clampStr(brief.company_name, 120),
        job_title: clampStr(brief.job_title, 140),
        location: clampStr(brief.location, 120),
        headcount: Number(brief.headcount) || 1,
        salary_budget: clampStr(brief.salary_budget, 80),
        timeline: clampStr(brief.timeline, 80),
        requirements: clampStr(brief.requirements, 1500),
      }
    : null;

  batch.set(companyRef, {
    companyId,
    name: cleanName,
    domain: cleanDomain,
    ownerUid: user.uid,
    ownerEmail: email,
    activeJobTitle: clampStr(brief?.job_title || 'AI/ML Engineer', 140),
    briefStatus: brief?.status || 'Draft — recruiter review required',
    briefSummary,
    inviteOnlySignIn: true,
    candidateRetentionDays: DEFAULT_RETENTION_DAYS,
    autoDeleteExpiredCandidates: true,
    autoBackupEnabled: true,
    backupRetentionCount: DEFAULT_BACKUP_RETENTION_COUNT,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(memberRef, {
    uid: user.uid,
    companyId,
    email,
    displayName,
    role: 'admin',
    status: 'active',
    department: clampStr(department || 'Leadership & People Ops', 100),
    assignedCandidateIds: [],
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.update(profileRef, {
    activeCompanyId: companyId,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return {
      company: {
        companyId,
        name: cleanName,
        domain: cleanDomain,
        ownerUid: user.uid,
        ownerEmail: email,
        activeJobTitle: clampStr(brief?.job_title || 'AI/ML Engineer', 140),
        briefStatus: brief?.status || 'Draft — recruiter review required',
        briefSummary,
        inviteOnlySignIn: true,
        candidateRetentionDays: DEFAULT_RETENTION_DAYS,
        autoDeleteExpiredCandidates: true,
        autoBackupEnabled: true,
        backupRetentionCount: DEFAULT_BACKUP_RETENTION_COUNT,
      },
      member: {
        uid: user.uid,
        companyId,
        email,
        displayName,
        role: 'admin',
        status: 'active',
        department: clampStr(department || 'Leadership & People Ops', 100),
        assignedCandidateIds: [],
      },
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `companies/${companyId}`);
  }
}

export async function updateCompanyWorkspaceDetails(
  companyId: string,
  updates: {
    name?: string;
    domain?: string;
    activeJobTitle?: string;
    briefStatus?: HiringBrief['status'];
    briefSummary?: Record<string, unknown> | null;
    inviteOnlySignIn?: boolean;
    candidateRetentionDays?: number;
    autoDeleteExpiredCandidates?: boolean;
    autoBackupEnabled?: boolean;
    backupRetentionCount?: number;
  }
): Promise<void> {
  const path = `companies/${companyId}`;
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (updates.name !== undefined) payload.name = clampStr(updates.name, 120);
  if (updates.domain !== undefined) payload.domain = clampStr(updates.domain, 120);
  if (updates.activeJobTitle !== undefined) {
    payload.activeJobTitle = clampStr(updates.activeJobTitle, 140);
  }
  if (updates.briefStatus !== undefined) payload.briefStatus = updates.briefStatus;
  if (updates.briefSummary !== undefined) payload.briefSummary = updates.briefSummary;
  if (updates.inviteOnlySignIn !== undefined) {
    payload.inviteOnlySignIn = Boolean(updates.inviteOnlySignIn);
  }
  if (updates.candidateRetentionDays !== undefined) {
    const clampedDays = Math.max(7, Math.min(365, Math.round(updates.candidateRetentionDays)));
    payload.candidateRetentionDays = clampedDays;
  }
  if (updates.autoDeleteExpiredCandidates !== undefined) {
    payload.autoDeleteExpiredCandidates = Boolean(updates.autoDeleteExpiredCandidates);
  }
  if (updates.autoBackupEnabled !== undefined) {
    payload.autoBackupEnabled = Boolean(updates.autoBackupEnabled);
  }
  if (updates.backupRetentionCount !== undefined) {
    const clampedCount = Math.max(3, Math.min(50, Math.round(updates.backupRetentionCount)));
    payload.backupRetentionCount = clampedCount;
  }

  try {
    await updateDoc(doc(db, 'companies', companyId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function lookupCompanyInviteByReference(
  user: User,
  rawReference: string
): Promise<CompanyInvite | null> {
  if (!user.email) return null;
  const trimmed = rawReference.trim();
  if (!trimmed) return null;

  let companyId = '';
  let inviteId = '';

  try {
    const joinCoMatch = trimmed.match(/joinCompany=([a-zA-Z0-9_%-]+)/i);
    const inviteIdMatch = trimmed.match(/inviteId=([a-zA-Z0-9_%-]+)/i);
    if (joinCoMatch && inviteIdMatch) {
      companyId = sanitizeId(decodeURIComponent(joinCoMatch[1]), '');
      inviteId = sanitizeId(decodeURIComponent(inviteIdMatch[1]), '');
    } else if (trimmed.includes('/')) {
      const parts = trimmed.split('/').map((p) => p.trim()).filter(Boolean);
      if (parts.length >= 2) {
        companyId = sanitizeId(parts[parts.length - 2], '');
        inviteId = sanitizeId(parts[parts.length - 1], '');
      }
    } else if (trimmed.includes(':')) {
      const parts = trimmed.split(':').map((p) => p.trim()).filter(Boolean);
      if (parts.length >= 2) {
        companyId = sanitizeId(parts[0], '');
        inviteId = sanitizeId(parts[1], '');
      }
    }
  } catch {
    return null;
  }

  if (!companyId || !inviteId) return null;

  const path = `companies/${companyId}/invites/${inviteId}`;
  try {
    const snap = await getDoc(doc(db, 'companies', companyId, 'invites', inviteId));
    if (!snap.exists()) return null;
    const d = snap.data();
    if (d.status !== 'pending') return null;
    return {
      inviteId: d.inviteId,
      companyId: d.companyId,
      companyName: d.companyName,
      invitedEmail: d.invitedEmail,
      invitedName: d.invitedName || '',
      role: d.role,
      department: d.department || '',
      status: d.status,
      invitedByUid: d.invitedByUid,
      acceptedByUid: d.acceptedByUid || null,
      createdAt: timestampToIso(d.createdAt),
      updatedAt: timestampToIso(d.updatedAt),
    };
  } catch (err) {
    const code = (err as { code?: string })?.code || '';
    if (code === 'permission-denied') {
      return null;
    }
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function loadCompanyMembers(companyId: string): Promise<CompanyMember[]> {
  const path = `companies/${companyId}/members`;
  try {
    const snap = await getDocs(query(collection(db, 'companies', companyId, 'members'), limit(100)));
    return snap.docs.map((docSnap) => {
      const d = docSnap.data();
      return {
        uid: d.uid,
        companyId: d.companyId,
        email: d.email,
        displayName: d.displayName,
        role: d.role,
        status: d.status,
        department: d.department || '',
        assignedCandidateIds: Array.isArray(d.assignedCandidateIds) ? d.assignedCandidateIds : [],
        invitedByUid: d.invitedByUid,
        claimInviteId: d.claimInviteId,
        createdAt: timestampToIso(d.createdAt),
        updatedAt: timestampToIso(d.updatedAt),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function loadCompanyInvites(companyId: string): Promise<CompanyInvite[]> {
  const path = `companies/${companyId}/invites`;
  try {
    const snap = await getDocs(query(collection(db, 'companies', companyId, 'invites'), limit(100)));
    return snap.docs.map((docSnap) => {
      const d = docSnap.data();
      return {
        inviteId: d.inviteId,
        companyId: d.companyId,
        companyName: d.companyName,
        invitedEmail: d.invitedEmail,
        invitedName: d.invitedName || '',
        role: d.role,
        department: d.department || '',
        status: d.status,
        invitedByUid: d.invitedByUid,
        acceptedByUid: d.acceptedByUid || null,
        createdAt: timestampToIso(d.createdAt),
        updatedAt: timestampToIso(d.updatedAt),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createCompanyInvite(params: {
  companyId: string;
  companyName: string;
  invitedByUid: string;
  email: string;
  name?: string;
  role: CompanyRole;
  department?: string;
}): Promise<CompanyInvite> {
  const inviteId = makeShortId('inv');
  const cleanEmail = clampStr(params.email, 160).toLowerCase();
  const cleanName = clampStr(params.name || cleanEmail.split('@')[0], 120);
  const cleanDept = clampStr(params.department || '', 100);
  const path = `companies/${params.companyId}/invites/${inviteId}`;

  try {
    await setDoc(doc(db, 'companies', params.companyId, 'invites', inviteId), {
      inviteId,
      companyId: params.companyId,
      companyName: clampStr(params.companyName, 120),
      invitedEmail: cleanEmail,
      invitedName: cleanName,
      role: params.role,
      department: cleanDept,
      status: 'pending',
      invitedByUid: params.invitedByUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return {
      inviteId,
      companyId: params.companyId,
      companyName: clampStr(params.companyName, 120),
      invitedEmail: cleanEmail,
      invitedName: cleanName,
      role: params.role,
      department: cleanDept,
      status: 'pending',
      invitedByUid: params.invitedByUid,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function acceptCompanyInvite(params: {
  user: User;
  invite: CompanyInvite;
}): Promise<void> {
  const { user, invite } = params;
  const displayName = clampStr(
    user.displayName || invite.invitedName || user.email?.split('@')[0] || 'Team Member',
    120,
    'Team Member'
  );
  const email = clampStr(user.email || invite.invitedEmail, 160);

  const batch = writeBatch(db);
  const memberRef = doc(db, 'companies', invite.companyId, 'members', user.uid);
  const inviteRef = doc(db, 'companies', invite.companyId, 'invites', invite.inviteId);
  const profileRef = doc(db, 'users', user.uid, 'private', 'profile');

  batch.set(memberRef, {
    uid: user.uid,
    companyId: invite.companyId,
    email,
    displayName,
    role: invite.role,
    status: 'active',
    department: clampStr(invite.department || 'Hiring Team', 100),
    assignedCandidateIds: [],
    invitedByUid: invite.invitedByUid,
    claimInviteId: invite.inviteId,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.update(inviteRef, {
    status: 'accepted',
    acceptedByUid: user.uid,
    updatedAt: serverTimestamp(),
  });

  batch.update(profileRef, {
    activeCompanyId: invite.companyId,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.WRITE,
      `companies/${invite.companyId}/invites/${invite.inviteId}`
    );
  }
}

export async function revokeCompanyInvite(
  companyId: string,
  inviteId: string
): Promise<void> {
  const path = `companies/${companyId}/invites/${inviteId}`;
  try {
    await updateDoc(doc(db, 'companies', companyId, 'invites', inviteId), {
      status: 'revoked',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateCompanyMember(
  companyId: string,
  memberUid: string,
  updates: {
    role?: CompanyRole;
    status?: CompanyMemberStatus;
    department?: string;
    displayName?: string;
    assignedCandidateIds?: string[];
  }
): Promise<void> {
  const path = `companies/${companyId}/members/${memberUid}`;
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (updates.role !== undefined) payload.role = updates.role;
  if (updates.status !== undefined) payload.status = updates.status;
  if (updates.department !== undefined) payload.department = clampStr(updates.department, 100);
  if (updates.displayName !== undefined) payload.displayName = clampStr(updates.displayName, 120);
  if (updates.assignedCandidateIds !== undefined) {
    payload.assignedCandidateIds = updates.assignedCandidateIds.slice(0, 50);
  }

  try {
    await updateDoc(doc(db, 'companies', companyId, 'members', memberUid), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function removeCompanyMember(
  companyId: string,
  memberUid: string
): Promise<void> {
  const path = `companies/${companyId}/members/${memberUid}`;
  try {
    await deleteDoc(doc(db, 'companies', companyId, 'members', memberUid));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function syncCompanyCandidate(
  companyId: string,
  userUid: string,
  candidate: Candidate,
  userRole: CompanyRole,
  assignedInterviewerUids: string[] = []
): Promise<void> {
  const candidateDocId = sanitizeId(candidate.candidate_id, 'candidate');
  const path = `companies/${companyId}/candidates/${candidateDocId}`;
  const ref = doc(db, 'companies', companyId, 'candidates', candidateDocId);
  const consentStatus = candidate.consent_status || 'granted';
  const retentionExpiresAt = clampStr(
    candidate.retention_expires_at ||
      computeRetentionExpiryIso(
        candidate.consent_granted_at || candidate.processed_at || new Date().toISOString(),
        candidate.retention_days ?? DEFAULT_RETENTION_DAYS
      ),
    40
  );

  try {
    const existingSnap = await getDoc(ref);
    if (!existingSnap.exists()) {
      if (userRole === 'interviewer') return; // Interviewers cannot create new candidate records
      await setDoc(ref, {
        candidateId: candidateDocId,
        companyId,
        name: clampStr(candidate.name, 140, 'Candidate'),
        email: clampStr(candidate.email, 160),
        role: clampStr(candidate.role, 120, 'Role'),
        overallScore: Math.max(0, Math.min(100, Number(candidate.overall_score) || 0)),
        stage: candidate.stage || 'Screening',
        decisionStatus: clampStr(candidate.decision_status, 80, 'Pending recruiter review'),
        consentStatus,
        retentionExpiresAt,
        assignedInterviewerUids: assignedInterviewerUids.slice(0, 20),
        interviewerNotes: clampStr(candidate.private_notes || '', 10000),
        createdByUid: userUid,
        updatedByUid: userUid,
        payload: compactCandidatePayload(candidate),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return;
    }

    if (userRole === 'interviewer') {
      await updateDoc(ref, {
        interviewerNotes: clampStr(candidate.private_notes || '', 10000),
        payload: compactCandidatePayload(candidate),
        updatedByUid: userUid,
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        name: clampStr(candidate.name, 140, 'Candidate'),
        email: clampStr(candidate.email, 160),
        role: clampStr(candidate.role, 120, 'Role'),
        overallScore: Math.max(0, Math.min(100, Number(candidate.overall_score) || 0)),
        stage: candidate.stage || 'Screening',
        decisionStatus: clampStr(candidate.decision_status, 80, 'Pending recruiter review'),
        consentStatus,
        retentionExpiresAt,
        assignedInterviewerUids: assignedInterviewerUids.slice(0, 20),
        interviewerNotes: clampStr(candidate.private_notes || '', 10000),
        payload: compactCandidatePayload(candidate),
        updatedByUid: userUid,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function loadCompanyCandidates(
  companyId: string
): Promise<Array<{ candidateId: string; assignedInterviewerUids: string[]; payload: Partial<Candidate> }>> {
  const path = `companies/${companyId}/candidates`;
  try {
    const snap = await getDocs(
      query(collection(db, 'companies', companyId, 'candidates'), limit(100))
    );
    return snap.docs.map((docSnap) => {
      const d = docSnap.data();
      return {
        candidateId: d.candidateId,
        assignedInterviewerUids: Array.isArray(d.assignedInterviewerUids)
          ? d.assignedInterviewerUids
          : [],
        payload: {
          ...(d.payload || {}),
          candidate_id: d.candidateId,
          name: d.name,
          email: d.email,
          role: d.role,
          overall_score: d.overallScore,
          stage: d.stage,
          decision_status: d.decisionStatus,
          private_notes: d.interviewerNotes,
          consent_status: d.consentStatus || d.payload?.consent_status || 'granted',
          retention_expires_at: d.retentionExpiresAt || d.payload?.retention_expires_at,
        },
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function deleteCompanyCandidateData(
  companyId: string,
  candidateId: string
): Promise<void> {
  const sanitizedCandidateId = sanitizeId(candidateId, 'candidate');
  const candidatePath = `companies/${companyId}/candidates/${sanitizedCandidateId}`;
  try {
    await deleteDoc(doc(db, 'companies', companyId, 'candidates', sanitizedCandidateId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, candidatePath);
  }

  const interviewsPath = `companies/${companyId}/interviews`;
  try {
    const interviewsQ = query(
      collection(db, 'companies', companyId, 'interviews'),
      where('candidateId', '==', sanitizedCandidateId),
      limit(20)
    );
    const snap = await getDocs(interviewsQ);
    for (const interviewDoc of snap.docs) {
      await deleteDoc(interviewDoc.ref);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, interviewsPath);
  }
}

export async function syncCompanyInterview(
  companyId: string,
  userUid: string,
  interview: ScheduledInterview,
  assignedInterviewerUids: string[] = []
): Promise<void> {
  const interviewId = sanitizeId(interview.id, 'interview');
  const path = `companies/${companyId}/interviews/${interviewId}`;
  const ref = doc(db, 'companies', companyId, 'interviews', interviewId);
  const rawStatus = String(interview.status || 'Confirmed');
  const normalizedStatus =
    rawStatus === 'Completed' || rawStatus === 'Cancelled' || rawStatus === 'Rescheduled'
      ? rawStatus
      : 'Confirmed';
  const normalizedRound =
    interview.roundType === 'coding' || interview.roundType === 'hr'
      ? interview.roundType
      : 'technical';
  const cleanPayload = cleanUndefined(interview) as unknown as Record<string, unknown>;

  try {
    const existingSnap = await getDoc(ref);
    if (!existingSnap.exists()) {
      await setDoc(ref, {
        interviewId,
        companyId,
        candidateId: sanitizeId(interview.candidateId, 'candidate'),
        candidateName: clampStr(interview.candidateName, 140),
        roundType: normalizedRound,
        status: normalizedStatus,
        assignedInterviewerUids: assignedInterviewerUids.slice(0, 10),
        createdByUid: userUid,
        payload: cleanPayload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        candidateName: clampStr(interview.candidateName, 140),
        roundType: normalizedRound,
        status: normalizedStatus,
        assignedInterviewerUids: assignedInterviewerUids.slice(0, 10),
        payload: cleanPayload,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function loadCompanyInterviews(
  companyId: string
): Promise<ScheduledInterview[]> {
  const path = `companies/${companyId}/interviews`;
  try {
    const snap = await getDocs(
      query(collection(db, 'companies', companyId, 'interviews'), limit(100))
    );
    return snap.docs
      .map((docSnap) => {
        const d = docSnap.data();
        const payload = (d.payload || {}) as Partial<ScheduledInterview>;
        return {
          ...payload,
          id: payload.id || d.interviewId,
          candidateId: payload.candidateId || d.candidateId,
          candidateName: payload.candidateName || d.candidateName,
          roundType: (payload.roundType || d.roundType || 'technical') as ScheduledInterview['roundType'],
          status: (payload.status || d.status || 'Confirmed') as ScheduledInterview['status'],
        } as ScheduledInterview;
      })
      .filter((item) => Boolean(item.id && item.candidateId));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function appendCompanyAuditLog(
  companyId: string,
  actorUid: string,
  actorName: string,
  actorRole: CompanyRole,
  evt: AuditEvent
): Promise<void> {
  const logId = makeShortId('log');
  const path = `companies/${companyId}/auditLogs/${logId}`;
  try {
    await setDoc(doc(db, 'companies', companyId, 'auditLogs', logId), {
      logId,
      companyId,
      actorUid,
      actorName: clampStr(actorName, 120, 'Team Member'),
      actorRole,
      action: clampStr(evt.action, 240, 'Updated record'),
      subject: clampStr(evt.subject, 160, 'Workspace'),
      timestampLabel: clampStr(evt.timestamp, 40, 'Just now'),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function loadCompanyAuditLogs(companyId: string): Promise<CompanyAuditEntry[]> {
  const path = `companies/${companyId}/auditLogs`;
  try {
    const snap = await getDocs(
      query(
        collection(db, 'companies', companyId, 'auditLogs'),
        orderBy('createdAt', 'desc'),
        limit(100)
      )
    );
    return snap.docs.map((docSnap) => {
      const d = docSnap.data();
      return {
        logId: d.logId,
        companyId: d.companyId,
        actorUid: d.actorUid,
        actorName: d.actorName,
        actorRole: d.actorRole,
        action: d.action,
        subject: d.subject,
        timestampLabel: d.timestampLabel,
        createdAt: timestampToIso(d.createdAt),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}
