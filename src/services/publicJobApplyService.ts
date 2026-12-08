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
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import { handleFirestoreError, OperationType } from '../lib/firestoreError';
import type { HiringBrief } from '../types';
import { computeRetentionExpiryIso, DEFAULT_RETENTION_DAYS } from '../types/company';

export const LOCAL_PREVIEW_COMPANY_ID = 'local-preview';

export interface PublicJobPosting {
  jobSlug: string;
  companyId: string;
  companyName: string;
  jobTitle: string;
  location: string;
  headcount: number;
  salaryBudget: string;
  timeline: string;
  requirements: string;
  jd: string;
  isActive: boolean;
  retentionDays: number;
  cutoffScore: number;
  createdByUid: string;
  createdAt?: string;
  updatedAt?: string;
  source?: 'firestore' | 'local-preview';
}

export interface PublicJobApplication {
  applicationId: string;
  companyId: string;
  jobSlug: string;
  jobTitle: string;
  applicantName: string;
  applicantEmail: string;
  applicantPhone?: string;
  linkedinUrl?: string;
  githubUrl?: string;
  portfolioUrl?: string;
  workHighlights?: string;
  resumeText: string;
  sourceFileName?: string;
  consentAutomatedEvaluation: boolean;
  consentTalentPoolRetention: boolean;
  retentionDays: number;
  retentionExpiresAt: string;
  status: 'submitted' | 'imported';
  importedCandidateId?: string | null;
  submittedAt?: string;
  updatedAt?: string;
}

export function sanitizePublicApplyId(raw: string, fallback = 'job'): string {
  const cleaned = raw
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return (cleaned || fallback).slice(0, 80);
}

export function makePublicJobSlug(jobTitle: string): string {
  const base = sanitizePublicApplyId(jobTitle.toLowerCase().slice(0, 36), 'role');
  const suffix = Math.random().toString(36).slice(2, 7);
  return sanitizePublicApplyId(`${base}-${suffix}`, `role-${Date.now()}`);
}

function clampStr(val: string | undefined | null, maxLen: number, fallback = ''): string {
  return (val ?? fallback).trim().slice(0, maxLen);
}

export function sanitizeExternalProfileUrl(raw?: string | null): string {
  const trimmed = (raw || '').trim().slice(0, 300);
  if (!trimmed) return '';
  try {
    const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const parsed = new URL(candidate);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString().slice(0, 300);
    }
    return '';
  } catch {
    return '';
  }
}

function timestampToIso(val: unknown): string | undefined {
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (typeof val === 'string') return val;
  return undefined;
}

export function buildPublicApplyUrl(companyId: string, jobSlug: string): string {
  const safeCo = sanitizePublicApplyId(companyId, LOCAL_PREVIEW_COMPANY_ID);
  const safeSlug = sanitizePublicApplyId(jobSlug, 'role');
  if (typeof window === 'undefined') {
    return `/apply/${safeCo}/${safeSlug}`;
  }
  return `${window.location.origin}/apply/${safeCo}/${safeSlug}`;
}

export async function publishPublicJobPosting(params: {
  companyId: string | null;
  userUid: string | null;
  jobSlug?: string;
  brief: HiringBrief;
  cutoffScore?: number;
  retentionDays?: number;
  isActive?: boolean;
}): Promise<PublicJobPosting> {
  const targetCompanyId = params.companyId
    ? sanitizePublicApplyId(params.companyId)
    : LOCAL_PREVIEW_COMPANY_ID;
  const slug = params.jobSlug
    ? sanitizePublicApplyId(params.jobSlug)
    : makePublicJobSlug(params.brief.job_title);

  const safeRetention = Math.max(
    7,
    Math.min(365, Math.round(params.retentionDays ?? DEFAULT_RETENTION_DAYS))
  );
  const safeCutoff = Math.max(0, Math.min(100, Math.round(params.cutoffScore ?? 75)));
  const safeHeadcount = Math.max(1, Math.min(500, Math.round(Number(params.brief.headcount) || 1)));

  const normalizedFields = {
    companyName: clampStr(params.brief.company_name, 120, 'Hiring Company'),
    jobTitle: clampStr(params.brief.job_title, 140, 'Open Position'),
    location: clampStr(params.brief.location, 120, 'Remote / Hybrid'),
    headcount: safeHeadcount,
    salaryBudget: clampStr(params.brief.salary_budget, 80, 'Competitive'),
    timeline: clampStr(params.brief.timeline, 80, 'Open until filled'),
    requirements: clampStr(params.brief.requirements, 2000),
    jd: clampStr(params.brief.jd, 15000),
    isActive: params.isActive !== false,
    retentionDays: safeRetention,
    cutoffScore: safeCutoff,
  };

  if (targetCompanyId === LOCAL_PREVIEW_COMPANY_ID || !params.userUid) {
    const resp = await fetch('/api/public-jobs/local-preview', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jobSlug: slug,
        ...normalizedFields,
      }),
    });
    if (!resp.ok) {
      const errData = await resp.json().catch(() => ({}));
      throw new Error(errData.error || 'Failed to publish preview job link.');
    }
    const data = await resp.json();
    return {
      ...data.job,
      source: 'local-preview',
    } as PublicJobPosting;
  }

  const path = `companies/${targetCompanyId}/publicJobs/${slug}`;
  const ref = doc(db, 'companies', targetCompanyId, 'publicJobs', slug);
  try {
    const existingSnap = await getDoc(ref);
    if (!existingSnap.exists()) {
      await setDoc(ref, {
        jobSlug: slug,
        companyId: targetCompanyId,
        ...normalizedFields,
        createdByUid: params.userUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        ...normalizedFields,
        updatedAt: serverTimestamp(),
      });
    }

    return {
      jobSlug: slug,
      companyId: targetCompanyId,
      ...normalizedFields,
      createdByUid: existingSnap.exists()
        ? String(existingSnap.data().createdByUid || params.userUid)
        : params.userUid,
      updatedAt: new Date().toISOString(),
      source: 'firestore',
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function togglePublicJobActiveStatus(
  companyId: string | null,
  jobSlug: string,
  isActive: boolean
): Promise<void> {
  const targetCompanyId = companyId
    ? sanitizePublicApplyId(companyId)
    : LOCAL_PREVIEW_COMPANY_ID;
  const safeSlug = sanitizePublicApplyId(jobSlug);

  if (targetCompanyId === LOCAL_PREVIEW_COMPANY_ID) {
    const resp = await fetch(`/api/public-jobs/local-preview/${safeSlug}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ isActive }),
    });
    if (!resp.ok) {
      throw new Error('Failed to update public job link status.');
    }
    return;
  }

  const path = `companies/${targetCompanyId}/publicJobs/${safeSlug}`;
  try {
    await updateDoc(doc(db, 'companies', targetCompanyId, 'publicJobs', safeSlug), {
      isActive: Boolean(isActive),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deletePublicJobPosting(
  companyId: string | null,
  jobSlug: string
): Promise<void> {
  const targetCompanyId = companyId
    ? sanitizePublicApplyId(companyId)
    : LOCAL_PREVIEW_COMPANY_ID;
  const safeSlug = sanitizePublicApplyId(jobSlug);

  if (targetCompanyId === LOCAL_PREVIEW_COMPANY_ID) {
    await fetch(`/api/public-jobs/local-preview/${safeSlug}`, {
      method: 'DELETE',
    });
    return;
  }

  const path = `companies/${targetCompanyId}/publicJobs/${safeSlug}`;
  try {
    await deleteDoc(doc(db, 'companies', targetCompanyId, 'publicJobs', safeSlug));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function loadCompanyPublicJobs(companyId: string | null): Promise<PublicJobPosting[]> {
  if (!companyId || companyId === LOCAL_PREVIEW_COMPANY_ID) {
    try {
      const resp = await fetch('/api/public-jobs/local-preview');
      if (!resp.ok) return [];
      const data = await resp.json();
      return Array.isArray(data.jobs) ? data.jobs : [];
    } catch {
      return [];
    }
  }

  const path = `companies/${companyId}/publicJobs`;
  try {
    const q = query(
      collection(db, 'companies', companyId, 'publicJobs'),
      orderBy('updatedAt', 'desc'),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((docSnap) => {
      const d = docSnap.data();
      return {
        jobSlug: d.jobSlug,
        companyId: d.companyId,
        companyName: d.companyName,
        jobTitle: d.jobTitle,
        location: d.location || 'Remote / Hybrid',
        headcount: typeof d.headcount === 'number' ? d.headcount : 1,
        salaryBudget: d.salaryBudget || 'Competitive',
        timeline: d.timeline || 'Open until filled',
        requirements: d.requirements || '',
        jd: d.jd || '',
        isActive: Boolean(d.isActive),
        retentionDays:
          typeof d.retentionDays === 'number' ? d.retentionDays : DEFAULT_RETENTION_DAYS,
        cutoffScore: typeof d.cutoffScore === 'number' ? d.cutoffScore : 75,
        createdByUid: d.createdByUid,
        createdAt: timestampToIso(d.createdAt),
        updatedAt: timestampToIso(d.updatedAt),
        source: 'firestore',
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function fetchPublicJobPosting(
  companyId: string,
  jobSlug: string
): Promise<PublicJobPosting | null> {
  const safeCo = sanitizePublicApplyId(companyId, '');
  const safeSlug = sanitizePublicApplyId(jobSlug, '');
  if (!safeCo || !safeSlug) return null;

  if (safeCo === LOCAL_PREVIEW_COMPANY_ID) {
    const resp = await fetch(`/api/public-jobs/local-preview/${safeSlug}`);
    if (resp.status === 404) return null;
    if (!resp.ok) {
      throw new Error('Failed to load job posting.');
    }
    const data = await resp.json();
    return data.job ? ({ ...data.job, source: 'local-preview' } as PublicJobPosting) : null;
  }

  const path = `companies/${safeCo}/publicJobs/${safeSlug}`;
  try {
    const snap = await getDoc(doc(db, 'companies', safeCo, 'publicJobs', safeSlug));
    if (!snap.exists()) return null;
    const d = snap.data();
    return {
      jobSlug: d.jobSlug,
      companyId: d.companyId,
      companyName: d.companyName,
      jobTitle: d.jobTitle,
      location: d.location || 'Remote / Hybrid',
      headcount: typeof d.headcount === 'number' ? d.headcount : 1,
      salaryBudget: d.salaryBudget || 'Competitive',
      timeline: d.timeline || 'Open until filled',
      requirements: d.requirements || '',
      jd: d.jd || '',
      isActive: Boolean(d.isActive),
      retentionDays:
        typeof d.retentionDays === 'number' ? d.retentionDays : DEFAULT_RETENTION_DAYS,
      cutoffScore: typeof d.cutoffScore === 'number' ? d.cutoffScore : 75,
      createdByUid: d.createdByUid,
      createdAt: timestampToIso(d.createdAt),
      updatedAt: timestampToIso(d.updatedAt),
      source: 'firestore',
    };
  } catch (err) {
    const code = (err as { code?: string })?.code || '';
    if (code === 'not-found') return null;
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function submitPublicJobApplication(params: {
  job: PublicJobPosting;
  applicantName: string;
  applicantEmail: string;
  applicantPhone?: string;
  linkedinUrl?: string;
  githubUrl?: string;
  portfolioUrl?: string;
  workHighlights?: string;
  resumeText: string;
  sourceFileName?: string;
  consentAutomatedEvaluation: boolean;
  consentTalentPoolRetention: boolean;
}): Promise<{ applicationId: string; submittedAt: string }> {
  if (!params.consentAutomatedEvaluation) {
    throw new Error('Consent for automated evaluation is required before submitting.');
  }
  const trimmedName = clampStr(params.applicantName, 140);
  const trimmedEmail = clampStr(params.applicantEmail, 160).toLowerCase();
  const trimmedResume = clampStr(params.resumeText, 35000);
  if (trimmedName.length < 2) {
    throw new Error('Please enter your full name (at least 2 characters).');
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
    throw new Error('Please enter a valid email address.');
  }
  if (trimmedResume.length < 20) {
    throw new Error('Please upload a resume file or paste at least 20 characters of resume text.');
  }

  const applicationId = sanitizePublicApplyId(
    `app-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  );
  const retentionDays = Math.max(
    7,
    Math.min(365, Math.round(params.job.retentionDays || DEFAULT_RETENTION_DAYS))
  );
  const nowIso = new Date().toISOString();
  const retentionExpiresAt = computeRetentionExpiryIso(nowIso, retentionDays);

  const cleanLinkedin = sanitizeExternalProfileUrl(params.linkedinUrl);
  const cleanGithub = sanitizeExternalProfileUrl(params.githubUrl);
  const cleanPortfolio = sanitizeExternalProfileUrl(params.portfolioUrl);

  if (params.job.companyId === LOCAL_PREVIEW_COMPANY_ID) {
    const resp = await fetch(
      `/api/public-jobs/local-preview/${sanitizePublicApplyId(params.job.jobSlug)}/apply`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          applicationId,
          jobSlug: params.job.jobSlug,
          jobTitle: params.job.jobTitle,
          applicantName: trimmedName,
          applicantEmail: trimmedEmail,
          applicantPhone: clampStr(params.applicantPhone, 40),
          linkedinUrl: cleanLinkedin,
          githubUrl: cleanGithub,
          portfolioUrl: cleanPortfolio,
          workHighlights: clampStr(params.workHighlights, 2000),
          resumeText: trimmedResume,
          sourceFileName: clampStr(params.sourceFileName, 200),
          consentAutomatedEvaluation: true,
          consentTalentPoolRetention: Boolean(params.consentTalentPoolRetention),
          retentionDays,
          retentionExpiresAt,
        }),
      }
    );
    if (!resp.ok) {
      const errData = await resp.json().catch(() => ({}));
      throw new Error(errData.error || 'Could not submit application.');
    }
    const data = await resp.json();
    return {
      applicationId: data.applicationId || applicationId,
      submittedAt: data.submittedAt || nowIso,
    };
  }

  const path = `companies/${params.job.companyId}/publicApplications/${applicationId}`;
  try {
    await setDoc(doc(db, 'companies', params.job.companyId, 'publicApplications', applicationId), {
      applicationId,
      companyId: params.job.companyId,
      jobSlug: params.job.jobSlug,
      jobTitle: clampStr(params.job.jobTitle, 140),
      applicantName: trimmedName,
      applicantEmail: trimmedEmail,
      applicantPhone: clampStr(params.applicantPhone, 40),
      linkedinUrl: cleanLinkedin,
      githubUrl: cleanGithub,
      portfolioUrl: cleanPortfolio,
      workHighlights: clampStr(params.workHighlights, 2000),
      resumeText: trimmedResume,
      sourceFileName: clampStr(params.sourceFileName, 200),
      consentAutomatedEvaluation: true,
      consentTalentPoolRetention: Boolean(params.consentTalentPoolRetention),
      retentionDays,
      retentionExpiresAt: clampStr(retentionExpiresAt, 40),
      status: 'submitted',
      importedCandidateId: null,
      submittedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { applicationId, submittedAt: nowIso };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function loadCompanyPublicApplications(
  companyId: string | null
): Promise<PublicJobApplication[]> {
  if (!companyId || companyId === LOCAL_PREVIEW_COMPANY_ID) {
    try {
      const resp = await fetch('/api/public-jobs/local-preview/applications');
      if (!resp.ok) return [];
      const data = await resp.json();
      return Array.isArray(data.applications) ? data.applications : [];
    } catch {
      return [];
    }
  }

  const path = `companies/${companyId}/publicApplications`;
  try {
    const q = query(
      collection(db, 'companies', companyId, 'publicApplications'),
      orderBy('submittedAt', 'desc'),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((docSnap) => {
      const d = docSnap.data();
      return {
        applicationId: d.applicationId,
        companyId: d.companyId,
        jobSlug: d.jobSlug,
        jobTitle: d.jobTitle,
        applicantName: d.applicantName,
        applicantEmail: d.applicantEmail,
        applicantPhone: d.applicantPhone || '',
        linkedinUrl: d.linkedinUrl || '',
        githubUrl: d.githubUrl || '',
        portfolioUrl: d.portfolioUrl || '',
        workHighlights: d.workHighlights || '',
        resumeText: d.resumeText || '',
        sourceFileName: d.sourceFileName || '',
        consentAutomatedEvaluation: Boolean(d.consentAutomatedEvaluation),
        consentTalentPoolRetention: Boolean(d.consentTalentPoolRetention),
        retentionDays:
          typeof d.retentionDays === 'number' ? d.retentionDays : DEFAULT_RETENTION_DAYS,
        retentionExpiresAt: d.retentionExpiresAt || '',
        status: d.status === 'imported' ? 'imported' : 'submitted',
        importedCandidateId: d.importedCandidateId || null,
        submittedAt: timestampToIso(d.submittedAt),
        updatedAt: timestampToIso(d.updatedAt),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function markPublicApplicationImported(
  companyId: string | null,
  applicationId: string,
  candidateId: string
): Promise<void> {
  const safeAppId = sanitizePublicApplyId(applicationId);
  const safeCandId = sanitizePublicApplyId(candidateId, 'cand').slice(0, 64);

  if (!companyId || companyId === LOCAL_PREVIEW_COMPANY_ID) {
    await fetch(`/api/public-jobs/local-preview/applications/${safeAppId}/import`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ candidateId: safeCandId }),
    }).catch(() => {});
    return;
  }

  const path = `companies/${companyId}/publicApplications/${safeAppId}`;
  try {
    await updateDoc(doc(db, 'companies', companyId, 'publicApplications', safeAppId), {
      status: 'imported',
      importedCandidateId: safeCandId,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}
