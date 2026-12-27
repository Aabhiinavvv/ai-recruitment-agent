import type {
  Candidate,
  HiringBrief,
  TalentSearchFeedbackItem,
} from '../types';
import type {
  EvaluationFrameworkReport,
  TalentSearchRunResponse,
} from './talentSearchAgents';

export type {
  EvaluationFrameworkReport,
  FilteredOutCandidateSummary,
  ParsedSearchQuerySpec,
  RankedTalentMatch,
  TalentSearchRunResponse,
  TransparentScoreBreakdown,
} from './talentSearchAgents';

export async function runSevenAgentTalentSearchApi(params: {
  queryText: string;
  candidates: Candidate[];
  brief?: HiringBrief | null;
  explicitTopK?: number;
  explicitMinYears?: number;
  explicitMaxYears?: number | null;
  explicitRequiredSkills?: string[];
  strictMandatoryFilter?: boolean;
  idToken?: string | null;
  companyId?: string | null;
}): Promise<TalentSearchRunResponse> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (params.idToken) headers['x-firebase-id-token'] = params.idToken;
  if (params.companyId) headers['x-company-id'] = params.companyId;

  const res = await fetch('/api/ai/talent-search', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      queryText: params.queryText,
      candidates: params.candidates,
      brief: params.brief || null,
      explicitTopK: params.explicitTopK,
      explicitMinYears: params.explicitMinYears,
      explicitMaxYears: params.explicitMaxYears,
      explicitRequiredSkills: params.explicitRequiredSkills,
      strictMandatoryFilter: params.strictMandatoryFilter,
    }),
  });
  const data = (await res.json().catch(() => ({}))) as TalentSearchRunResponse & { error?: string };
  if (!res.ok || !Array.isArray(data.topMatches)) {
    throw new Error(data.error || 'Failed to execute 7-agent talent search.');
  }
  return data;
}

export async function fetchTalentSearchFeedbackApi(
  queryKey?: string
): Promise<TalentSearchFeedbackItem[]> {
  const qs = queryKey ? `?queryKey=${encodeURIComponent(queryKey)}` : '';
  const res = await fetch(`/api/ai/talent-search/feedback${qs}`);
  const data = (await res.json().catch(() => ({}))) as {
    feedback?: TalentSearchFeedbackItem[];
    error?: string;
  };
  if (!res.ok) {
    throw new Error(data.error || 'Failed to load search relevance feedback.');
  }
  return Array.isArray(data.feedback) ? data.feedback : [];
}

export async function submitTalentSearchFeedbackApi(params: {
  queryKey: string;
  queryText: string;
  candidateId: string;
  candidateName: string;
  verdict: 'relevant' | 'irrelevant';
  reason?: string;
  rankPosition?: number;
  matchScore?: number;
  reviewerName: string;
  reviewerRole: string;
  idToken?: string | null;
  companyId?: string | null;
}): Promise<TalentSearchFeedbackItem> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (params.idToken) headers['x-firebase-id-token'] = params.idToken;
  if (params.companyId) headers['x-company-id'] = params.companyId;

  const res = await fetch('/api/ai/talent-search/feedback', {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });
  const data = (await res.json().catch(() => ({}))) as {
    feedback?: TalentSearchFeedbackItem;
    error?: string;
  };
  if (!res.ok || !data.feedback) {
    throw new Error(data.error || 'Failed to save search relevance feedback.');
  }
  return data.feedback;
}

export async function runTalentEvaluationFrameworkApi(params: {
  candidates: Candidate[];
  brief?: HiringBrief | null;
}): Promise<EvaluationFrameworkReport> {
  const res = await fetch('/api/ai/talent-search/evaluate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = (await res.json().catch(() => ({}))) as EvaluationFrameworkReport & { error?: string };
  if (!res.ok || !Array.isArray(data.benchmarkCases)) {
    throw new Error(data.error || 'Failed to execute evaluation framework.');
  }
  return data;
}
