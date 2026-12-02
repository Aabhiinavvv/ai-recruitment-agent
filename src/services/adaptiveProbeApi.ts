export type AdaptiveProbeType =
  | 'weak_spot'
  | 'edge_case'
  | 'resume_claim'
  | 'scale_tradeoff'
  | 'follow_up';

export interface AdaptiveProbeRequest {
  candidateName: string;
  targetRole: string;
  roundType: string;
  panelistName: string;
  panelistFocusArea?: string;
  mode: 'submit_answer' | 'live_interject';
  currentQuestion: string;
  currentCategory: string;
  candidateAnswer: string;
  resumeExcerpt?: string;
  resumeSummary?: string;
  candidateSkills?: string[];
  missingSkills?: string[];
  previousTurns?: Array<{
    question: string;
    answerExcerpt: string;
    scoreOutOf10: number;
  }>;
  nextPresetQuestion?: string;
}

export interface AgentDeliberationNote {
  agentName: string;
  agentRole: string;
  signal: 'concern' | 'probe' | 'verified';
  finding: string;
}

export interface AdaptiveProbeResponse {
  shouldProbeNow: boolean;
  probeType: AdaptiveProbeType;
  probeReason: string;
  followUpQuestion: string;
  targetSignal: string;
  detectedGaps: string[];
  adaptiveNextQuestion?: {
    category: string;
    question: string;
    contextHint: string;
    expectedKeyPoints: string[];
    rationale: string;
  };
  agentDeliberation?: AgentDeliberationNote[];
  engine: string;
  generatedAt: string;
}

export async function requestAdaptiveProbe(
  payload: AdaptiveProbeRequest
): Promise<AdaptiveProbeResponse> {
  const response = await fetch('/api/ai/adaptive-probe', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  const data = (await response.json().catch(() => ({}))) as AdaptiveProbeResponse & {
    error?: string;
  };

  if (!response.ok || typeof data.followUpQuestion !== 'string') {
    throw new Error(data.error || 'Failed to generate adaptive follow-up probe.');
  }

  return data;
}
