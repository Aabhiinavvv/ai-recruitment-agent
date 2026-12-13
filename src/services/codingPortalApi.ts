import type {
  CodingChallengeProblem,
  CodingChallengeTestCase,
  CodingDifficulty,
  CodingProblemAttemptRecord,
  CodingProblemDomain,
  ProctorFrameAnalysisResult,
  ProctorViolationType,
} from '../types';
import type {
  CodeVerifierAgentReport,
  RealSandboxExecutionResult,
} from './codeVerifierAgentApi';

export interface CodingPortalSubmitResponse {
  execution: RealSandboxExecutionResult;
  agentReport: CodeVerifierAgentReport | null;
  agentError?: string;
  solved: boolean;
  pointsAwarded: number;
  nextAction: 'advance_difficulty' | 'retry_or_skip' | 'round_mastered';
  nextDifficultyLevel: 1 | 2 | 3 | 4;
  interviewerComment: string;
}

export async function fetchRuntimeCodingProblemApi(params: {
  companyId?: string | null;
  targetRole: string;
  requirements?: string;
  candidateSkills?: string[];
  candidateDetectedTitle?: string;
  resumeSummary?: string;
  preferredDomain?: CodingProblemDomain;
  adaptationReason?: string;
  difficultyLevel: 1 | 2 | 3 | 4;
  previousTitles?: string[];
  elapsedRoundSec?: number;
  candidateName?: string;
  preferRuntimeAi?: boolean;
}): Promise<CodingChallengeProblem> {
  const res = await fetch('/api/ai/coding-portal/problem', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = (await res.json().catch(() => ({}))) as {
    problem?: CodingChallengeProblem;
    error?: string;
  };
  if (!res.ok || !data.problem) {
    throw new Error(data.error || 'Failed to generate runtime coding problem.');
  }
  return data.problem;
}

export async function submitCodingPortalAttemptApi(params: {
  companyId?: string | null;
  problemId: string;
  problemTitle: string;
  problemStatement: string;
  domain: CodingProblemDomain;
  difficulty: CodingDifficulty;
  difficultyLevel: 1 | 2 | 3 | 4;
  timeLimitSec: number;
  elapsedSec: number;
  code: string;
  language: 'typescript' | 'javascript';
  testCases: CodingChallengeTestCase[];
  targetRole: string;
  candidateName: string;
}): Promise<CodingPortalSubmitResponse> {
  const res = await fetch('/api/ai/coding-portal/submit', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = (await res.json().catch(() => ({}))) as Partial<CodingPortalSubmitResponse> & {
    error?: string;
  };
  if (!res.ok || !data.execution) {
    throw new Error(data.error || 'Failed to evaluate coding submission.');
  }
  return data as CodingPortalSubmitResponse;
}

export async function analyzeProctorFrameApi(params: {
  imageBase64?: string;
  localMotionScore: number;
  headShiftScore: number;
  consecutiveMotionSpikes: number;
  tabSwitchCount: number;
  candidateName?: string;
}): Promise<ProctorFrameAnalysisResult> {
  const res = await fetch('/api/ai/proctor/analyze-frame', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = (await res.json().catch(() => ({}))) as {
    analysis?: ProctorFrameAnalysisResult;
    error?: string;
  };
  if (!res.ok || !data.analysis) {
    throw new Error(data.error || 'Proctor frame analysis failed.');
  }
  return data.analysis;
}

export async function reportCodingCancellationApi(params: {
  candidateId: string;
  candidateName: string;
  targetRole: string;
  violationType: ProctorViolationType;
  cancellationReason: string;
  evidence: string;
  attemptsCompleted: number;
}): Promise<void> {
  await fetch('/api/ai/coding-portal/cancel', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  }).catch(() => {});
}

export async function reportCodingTamperApi(params: {
  candidateId: string;
  candidateName: string;
  violationType: ProctorViolationType;
  severity: 'warning' | 'critical';
  reason: string;
  evidence: string;
}): Promise<void> {
  await fetch('/api/ai/coding-portal/tamper', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  }).catch(() => {});
}

export type { CodingProblemAttemptRecord };
