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
import type {
  CodingChallengeProblem,
  CodingChallengeTestCase,
  CodingDifficulty,
  CodingProblemDomain,
  CompanyCustomProblem,
} from '../types';
import type { RealSandboxExecutionResult } from './codeVerifierAgentApi';

export const LOCAL_PREVIEW_COMPANY_ID = 'local-preview';

function sanitizeId(raw: string, fallback = 'prob'): string {
  const cleaned = raw
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return (cleaned || fallback).slice(0, 120);
}

function clampStr(val: string | undefined | null, maxLen: number, fallback = ''): string {
  return (val ?? fallback).trim().slice(0, maxLen);
}

function timestampToIso(val: unknown): string {
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (typeof val === 'string' && val.trim()) {
    return val;
  }
  return new Date().toISOString();
}

const LEVEL_TO_DIFFICULTY: Record<1 | 2 | 3 | 4, CodingDifficulty> = {
  1: 'Easy',
  2: 'Medium',
  3: 'Hard',
  4: 'Expert',
};

function cleanTests(arr: CodingChallengeTestCase[], isHidden: boolean, probId: string): CodingChallengeTestCase[] {
  return arr
    .slice(0, isHidden ? 25 : 15)
    .filter((t) => t && t.runnerCode && t.runnerCode.trim())
    .map((t, idx) => ({
      id: sanitizeId(t.id || `${probId}-${isHidden ? 'h' : 'v'}-${idx + 1}`, `${probId}-${idx + 1}`),
      description: clampStr(t.description, 200, `Test Case ${idx + 1}`),
      input: clampStr(t.input, 500),
      expected: clampStr(t.expected, 500),
      runnerCode: clampStr(t.runnerCode, 3000),
      isHidden,
      isEdgeCase: isHidden ? true : Boolean(t.isEdgeCase),
    }));
}

export async function syncProblemBankToServerApi(params: {
  companyId: string | null;
  idToken?: string | null;
  problems: CompanyCustomProblem[];
}): Promise<void> {
  const targetCompanyId = params.companyId
    ? sanitizeId(params.companyId, LOCAL_PREVIEW_COMPANY_ID)
    : LOCAL_PREVIEW_COMPANY_ID;

  await fetch('/api/problem-bank/sync', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(params.idToken ? { Authorization: `Bearer ${params.idToken}` } : {}),
    },
    body: JSON.stringify({
      companyId: targetCompanyId,
      problems: params.problems,
    }),
  }).catch(() => {});
}

export async function loadCompanyProblemBank(params: {
  companyId: string | null;
  idToken?: string | null;
}): Promise<CompanyCustomProblem[]> {
  const targetCompanyId = params.companyId
    ? sanitizeId(params.companyId, LOCAL_PREVIEW_COMPANY_ID)
    : LOCAL_PREVIEW_COMPANY_ID;

  if (targetCompanyId === LOCAL_PREVIEW_COMPANY_ID) {
    const res = await fetch(`/api/problem-bank?companyId=${encodeURIComponent(LOCAL_PREVIEW_COMPANY_ID)}`);
    if (!res.ok) return [];
    const data = (await res.json().catch(() => ({}))) as { problems?: CompanyCustomProblem[] };
    return Array.isArray(data.problems) ? data.problems : [];
  }

  const colPath = `companies/${targetCompanyId}/problemBank`;
  try {
    const q = query(
      collection(db, 'companies', targetCompanyId, 'problemBank'),
      orderBy('updatedAt', 'desc'),
      limit(100)
    );
    const snap = await getDocs(q);
    const loaded: CompanyCustomProblem[] = snap.docs.map((d) => {
      const data = d.data();
      return {
        problemId: String(data.problemId || d.id),
        companyId: String(data.companyId || targetCompanyId),
        jobTitle: String(data.jobTitle || 'All Roles'),
        title: String(data.title || 'Custom Coding Challenge'),
        domain: (data.domain || 'algorithms') as CodingProblemDomain,
        difficulty: (data.difficulty || 'Medium') as CodingDifficulty,
        difficultyLevel: Math.max(1, Math.min(4, Number(data.difficultyLevel) || 2)) as 1 | 2 | 3 | 4,
        timeLimitSec: Number(data.timeLimitSec) || 600,
        pointsWeight: Number(data.pointsWeight) || 200,
        problemStatement: String(data.problemStatement || ''),
        functionSignature: String(data.functionSignature || ''),
        constraints: Array.isArray(data.constraints) ? data.constraints.map(String) : [],
        examples: Array.isArray(data.examples) ? data.examples : [],
        starterTemplates: {
          typescript: String(data.starterTemplates?.typescript || ''),
          javascript: String(data.starterTemplates?.javascript || ''),
        },
        referenceSolution: data.referenceSolution ? String(data.referenceSolution) : undefined,
        visibleTests: Array.isArray(data.visibleTests) ? data.visibleTests : [],
        hiddenTests: Array.isArray(data.hiddenTests) ? data.hiddenTests : [],
        interviewerHint: data.interviewerHint ? String(data.interviewerHint) : undefined,
        isActive: data.isActive !== false,
        createdByUid: String(data.createdByUid || ''),
        createdByName: data.createdByName ? String(data.createdByName) : undefined,
        updatedByUid: data.updatedByUid ? String(data.updatedByUid) : undefined,
        createdAt: timestampToIso(data.createdAt),
        updatedAt: timestampToIso(data.updatedAt),
      };
    });

    await syncProblemBankToServerApi({
      companyId: targetCompanyId,
      idToken: params.idToken,
      problems: loaded,
    });
    return loaded;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, colPath);
  }
}

export async function saveCompanyCustomProblem(params: {
  companyId: string | null;
  userUid: string | null;
  userName?: string | null;
  idToken?: string | null;
  draft: Omit<
    CompanyCustomProblem,
    'problemId' | 'companyId' | 'createdByUid' | 'createdAt' | 'updatedAt'
  > & {
    problemId?: string;
    createdByUid?: string;
    createdAt?: string;
  };
}): Promise<CompanyCustomProblem> {
  const targetCompanyId = params.companyId
    ? sanitizeId(params.companyId, LOCAL_PREVIEW_COMPANY_ID)
    : LOCAL_PREVIEW_COMPANY_ID;
  const problemId = params.draft.problemId
    ? sanitizeId(params.draft.problemId)
    : sanitizeId(`prob-${params.draft.domain}-${Date.now()}`);
  const safeLevel = Math.max(1, Math.min(4, Math.round(Number(params.draft.difficultyLevel) || 2))) as
    | 1
    | 2
    | 3
    | 4;
  const visibleTests = cleanTests(params.draft.visibleTests || [], false, problemId);
  const hiddenTests = cleanTests(params.draft.hiddenTests || [], true, problemId);
  const nowIso = new Date().toISOString();

  const normalizedPayload = {
    problemId,
    companyId: targetCompanyId,
    jobTitle: clampStr(params.draft.jobTitle, 140, 'All Roles'),
    title: clampStr(params.draft.title, 160, 'Custom Technical Problem'),
    domain: params.draft.domain,
    difficulty: LEVEL_TO_DIFFICULTY[safeLevel],
    difficultyLevel: safeLevel,
    timeLimitSec: Math.max(60, Math.min(7200, Math.round(Number(params.draft.timeLimitSec) || 600))),
    pointsWeight: Math.max(50, Math.min(2000, Math.round(Number(params.draft.pointsWeight) || 200))),
    problemStatement: clampStr(params.draft.problemStatement, 12000),
    functionSignature: clampStr(params.draft.functionSignature, 500, 'function solve() {}'),
    constraints: (params.draft.constraints || []).map((c) => clampStr(c, 240)).filter(Boolean).slice(0, 20),
    examples: (params.draft.examples || []).slice(0, 10).map((ex) => ({
      input: clampStr(ex.input, 400),
      output: clampStr(ex.output, 400),
      ...(ex.explanation ? { explanation: clampStr(ex.explanation, 400) } : {}),
    })),
    starterTemplates: {
      typescript: clampStr(params.draft.starterTemplates?.typescript, 12000, 'function solve() {\n  return null;\n}'),
      javascript: clampStr(params.draft.starterTemplates?.javascript, 12000, 'function solve() {\n  return null;\n}'),
    },
    ...(params.draft.referenceSolution?.trim()
      ? { referenceSolution: clampStr(params.draft.referenceSolution, 20000) }
      : {}),
    visibleTests,
    hiddenTests,
    ...(params.draft.interviewerHint?.trim()
      ? { interviewerHint: clampStr(params.draft.interviewerHint, 1000) }
      : {}),
    isActive: params.draft.isActive !== false,
  };

  if (targetCompanyId === LOCAL_PREVIEW_COMPANY_ID || !params.userUid) {
    const res = await fetch('/api/problem-bank', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        companyId: LOCAL_PREVIEW_COMPANY_ID,
        problem: {
          ...normalizedPayload,
          createdByUid: 'local-preview-recruiter',
          createdByName: params.userName || 'Recruiter',
          createdAt: params.draft.createdAt || nowIso,
          updatedAt: nowIso,
        },
      }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      problem?: CompanyCustomProblem;
      error?: string;
    };
    if (!res.ok || !data.problem) {
      throw new Error(data.error || 'Failed to save custom problem.');
    }
    return data.problem;
  }

  const docPath = `companies/${targetCompanyId}/problemBank/${problemId}`;
  const ref = doc(db, 'companies', targetCompanyId, 'problemBank', problemId);

  try {
    const existingSnap = await getDoc(ref);
    const firestoreFields = {
      ...normalizedPayload,
      referenceSolution: normalizedPayload.referenceSolution ?? null,
      interviewerHint: normalizedPayload.interviewerHint ?? null,
      updatedByUid: params.userUid,
      updatedAt: serverTimestamp(),
    };

    if (!existingSnap.exists()) {
      await setDoc(ref, {
        ...firestoreFields,
        createdByUid: params.userUid,
        createdByName: clampStr(params.userName, 120, 'Recruiter'),
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        jobTitle: firestoreFields.jobTitle,
        title: firestoreFields.title,
        domain: firestoreFields.domain,
        difficulty: firestoreFields.difficulty,
        difficultyLevel: firestoreFields.difficultyLevel,
        timeLimitSec: firestoreFields.timeLimitSec,
        pointsWeight: firestoreFields.pointsWeight,
        problemStatement: firestoreFields.problemStatement,
        functionSignature: firestoreFields.functionSignature,
        constraints: firestoreFields.constraints,
        examples: firestoreFields.examples,
        starterTemplates: firestoreFields.starterTemplates,
        referenceSolution: firestoreFields.referenceSolution,
        visibleTests: firestoreFields.visibleTests,
        hiddenTests: firestoreFields.hiddenTests,
        interviewerHint: firestoreFields.interviewerHint,
        isActive: firestoreFields.isActive,
        updatedByUid: params.userUid,
        updatedAt: serverTimestamp(),
      });
    }

    const savedProblem: CompanyCustomProblem = {
      ...normalizedPayload,
      createdByUid: existingSnap.exists()
        ? String(existingSnap.data().createdByUid || params.userUid)
        : params.userUid,
      createdByName: existingSnap.exists()
        ? String(existingSnap.data().createdByName || params.userName || 'Recruiter')
        : clampStr(params.userName, 120, 'Recruiter'),
      updatedByUid: params.userUid,
      createdAt: existingSnap.exists()
        ? timestampToIso(existingSnap.data().createdAt)
        : nowIso,
      updatedAt: nowIso,
    };

    // Keep server runtime evaluator in sync immediately
    await fetch('/api/problem-bank', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(params.idToken ? { Authorization: `Bearer ${params.idToken}` } : {}),
      },
      body: JSON.stringify({
        companyId: targetCompanyId,
        problem: savedProblem,
      }),
    }).catch(() => {});

    return savedProblem;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, docPath);
  }
}

export async function deleteCompanyCustomProblem(params: {
  companyId: string | null;
  problemId: string;
  idToken?: string | null;
}): Promise<void> {
  const targetCompanyId = params.companyId
    ? sanitizeId(params.companyId, LOCAL_PREVIEW_COMPANY_ID)
    : LOCAL_PREVIEW_COMPANY_ID;
  const safePid = sanitizeId(params.problemId);

  if (targetCompanyId === LOCAL_PREVIEW_COMPANY_ID) {
    await fetch(`/api/problem-bank/${encodeURIComponent(safePid)}?companyId=local-preview`, {
      method: 'DELETE',
    });
    return;
  }

  const docPath = `companies/${targetCompanyId}/problemBank/${safePid}`;
  try {
    await deleteDoc(doc(db, 'companies', targetCompanyId, 'problemBank', safePid));
    await fetch(
      `/api/problem-bank/${encodeURIComponent(safePid)}?companyId=${encodeURIComponent(targetCompanyId)}`,
      {
        method: 'DELETE',
        headers: params.idToken ? { Authorization: `Bearer ${params.idToken}` } : undefined,
      }
    ).catch(() => {});
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, docPath);
  }
}

export async function testRunProblemBankDraftApi(params: {
  code: string;
  language: 'typescript' | 'javascript';
  visibleTests: CodingChallengeTestCase[];
  hiddenTests: CodingChallengeTestCase[];
}): Promise<RealSandboxExecutionResult> {
  const res = await fetch('/api/problem-bank/test-run', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = (await res.json().catch(() => ({}))) as {
    execution?: RealSandboxExecutionResult;
    error?: string;
  };
  if (!res.ok || !data.execution) {
    throw new Error(data.error || 'Failed to test-run problem bank assertions.');
  }
  return data.execution;
}

export async function draftProblemWithAiApi(params: {
  targetRole: string;
  domain: CodingProblemDomain;
  difficultyLevel: 1 | 2 | 3 | 4;
}): Promise<CodingChallengeProblem> {
  const domainPromptHints: Record<CodingProblemDomain, string> = {
    data_science: 'Data Science, statistical modeling, pandas-like transforms, feature metrics',
    ml_ai: 'Machine Learning, vector embeddings, softmax, evaluation metrics',
    backend_systems: 'Backend systems, distributed rate limiting, streaming, caching',
    frontend_ui: 'Frontend engineering, state reconciliation, virtualized scheduling',
    algorithms: 'Data structures, graphs, dynamic programming',
  };

  const res = await fetch('/api/ai/coding-portal/problem', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      targetRole: `${params.targetRole} (${domainPromptHints[params.domain]})`,
      requirements: domainPromptHints[params.domain],
      difficultyLevel: params.difficultyLevel,
      preferRuntimeAi: true,
    }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    problem?: CodingChallengeProblem;
    error?: string;
  };
  if (!res.ok || !data.problem) {
    throw new Error(data.error || 'Unable to generate starting problem draft.');
  }
  return data.problem;
}
