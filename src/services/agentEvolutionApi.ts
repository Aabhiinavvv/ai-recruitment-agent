import type {
  AgentEvolutionState,
  Candidate,
  EvolutionGenerationRecord,
  EvolutionMode,
  EvolutionOutcomeEvent,
  HiringBrief,
} from '../types';

export interface EvolutionApiResponse {
  state: AgentEvolutionState;
  events?: EvolutionOutcomeEvent[];
  newGeneration?: EvolutionGenerationRecord;
}

function buildHeaders(params?: { idToken?: string | null; companyId?: string | null }): Record<string, string> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (params?.idToken) headers['x-firebase-id-token'] = params.idToken;
  if (params?.companyId) headers['x-company-id'] = params.companyId;
  return headers;
}

export async function fetchAgentEvolutionStateApi(params?: {
  companyId?: string | null;
  idToken?: string | null;
}): Promise<EvolutionApiResponse> {
  const qs = params?.companyId ? `?companyId=${encodeURIComponent(params.companyId)}` : '';
  const res = await fetch(`/api/ai/agent-evolution${qs}`, {
    headers: buildHeaders(params),
  });
  const data = (await res.json().catch(() => ({}))) as EvolutionApiResponse & { error?: string };
  if (!res.ok || !data.state) {
    throw new Error(data.error || 'Failed to load agent evolution state.');
  }
  return data;
}

export async function runAgentEvolutionCycleApi(params: {
  candidates: Candidate[];
  brief?: HiringBrief | null;
  actorName?: string;
  triggerType?: 'manual' | 'auto_feedback';
  companyId?: string | null;
  idToken?: string | null;
}): Promise<EvolutionApiResponse> {
  const res = await fetch('/api/ai/agent-evolution/evolve', {
    method: 'POST',
    headers: buildHeaders(params),
    body: JSON.stringify({
      companyId: params.companyId || undefined,
      candidates: params.candidates,
      brief: params.brief || null,
      actorName: params.actorName,
      triggerType: params.triggerType || 'manual',
    }),
  });
  const data = (await res.json().catch(() => ({}))) as EvolutionApiResponse & { error?: string };
  if (!res.ok || !data.state) {
    throw new Error(data.error || 'Failed to run agent evolution cycle.');
  }
  return data;
}

export async function promoteEvolutionGenerationApi(params: {
  generation: number;
  reviewerName?: string;
  companyId?: string | null;
  idToken?: string | null;
}): Promise<EvolutionApiResponse> {
  const res = await fetch('/api/ai/agent-evolution/promote', {
    method: 'POST',
    headers: buildHeaders(params),
    body: JSON.stringify({
      companyId: params.companyId || undefined,
      generation: params.generation,
      reviewerName: params.reviewerName,
    }),
  });
  const data = (await res.json().catch(() => ({}))) as EvolutionApiResponse & { error?: string };
  if (!res.ok || !data.state) {
    throw new Error(data.error || 'Failed to promote evolution generation.');
  }
  return data;
}

export async function rollbackEvolutionGenerationApi(params: {
  generation: number;
  reviewerName?: string;
  companyId?: string | null;
  idToken?: string | null;
}): Promise<EvolutionApiResponse> {
  const res = await fetch('/api/ai/agent-evolution/rollback', {
    method: 'POST',
    headers: buildHeaders(params),
    body: JSON.stringify({
      companyId: params.companyId || undefined,
      generation: params.generation,
      reviewerName: params.reviewerName,
    }),
  });
  const data = (await res.json().catch(() => ({}))) as EvolutionApiResponse & { error?: string };
  if (!res.ok || !data.state) {
    throw new Error(data.error || 'Failed to roll back evolution generation.');
  }
  return data;
}

export async function setAgentEvolutionModeApi(params: {
  mode: EvolutionMode;
  companyId?: string | null;
  idToken?: string | null;
}): Promise<EvolutionApiResponse> {
  const res = await fetch('/api/ai/agent-evolution/mode', {
    method: 'POST',
    headers: buildHeaders(params),
    body: JSON.stringify({
      companyId: params.companyId || undefined,
      mode: params.mode,
    }),
  });
  const data = (await res.json().catch(() => ({}))) as EvolutionApiResponse & { error?: string };
  if (!res.ok || !data.state) {
    throw new Error(data.error || 'Failed to update evolution mode.');
  }
  return data;
}

export async function updateLearnedAliasStatusApi(params: {
  alias: string;
  status: 'approved' | 'rejected';
  reviewerName?: string;
  companyId?: string | null;
  idToken?: string | null;
}): Promise<EvolutionApiResponse> {
  const res = await fetch('/api/ai/agent-evolution/alias', {
    method: 'POST',
    headers: buildHeaders(params),
    body: JSON.stringify({
      companyId: params.companyId || undefined,
      alias: params.alias,
      status: params.status,
      reviewerName: params.reviewerName,
    }),
  });
  const data = (await res.json().catch(() => ({}))) as EvolutionApiResponse & { error?: string };
  if (!res.ok || !data.state) {
    throw new Error(data.error || 'Failed to update learned skill alias.');
  }
  return data;
}

export async function resetAgentEvolutionApi(params?: {
  companyId?: string | null;
  idToken?: string | null;
}): Promise<EvolutionApiResponse> {
  const res = await fetch('/api/ai/agent-evolution/reset', {
    method: 'POST',
    headers: buildHeaders(params),
    body: JSON.stringify({
      companyId: params?.companyId || undefined,
    }),
  });
  const data = (await res.json().catch(() => ({}))) as EvolutionApiResponse & { error?: string };
  if (!res.ok || !data.state) {
    throw new Error(data.error || 'Failed to reset agent evolution.');
  }
  return data;
}

export async function recordEvolutionOutcomeApi(params: {
  candidateId: string;
  candidateName: string;
  source: 'search_feedback' | 'human_approval' | 'stage_decision';
  label: 0 | 1;
  actor: string;
  note: string;
  features: {
    requiredSkillsScore: number;
    experienceDepthScore: number;
    semanticSimilarityScore: number;
    keywordMatchScore: number;
  };
  companyId?: string | null;
  idToken?: string | null;
}): Promise<EvolutionApiResponse> {
  const res = await fetch('/api/ai/agent-evolution/outcome', {
    method: 'POST',
    headers: buildHeaders(params),
    body: JSON.stringify({
      companyId: params.companyId || undefined,
      candidateId: params.candidateId,
      candidateName: params.candidateName,
      source: params.source,
      label: params.label,
      actor: params.actor,
      note: params.note,
      features: params.features,
    }),
  });
  const data = (await res.json().catch(() => ({}))) as EvolutionApiResponse & { error?: string };
  if (!res.ok || !data.state) {
    throw new Error(data.error || 'Failed to record evolution outcome.');
  }
  return data;
}

export async function hydrateAgentEvolutionApi(params: {
  companyId: string;
  remoteState: AgentEvolutionState;
  idToken?: string | null;
}): Promise<EvolutionApiResponse> {
  const res = await fetch('/api/ai/agent-evolution/hydrate', {
    method: 'POST',
    headers: buildHeaders(params),
    body: JSON.stringify({
      companyId: params.companyId,
      remoteState: params.remoteState,
    }),
  });
  const data = (await res.json().catch(() => ({}))) as EvolutionApiResponse & { error?: string };
  if (!res.ok || !data.state) {
    throw new Error(data.error || 'Failed to hydrate agent evolution state.');
  }
  return data;
}
