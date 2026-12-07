import type { AutoInterviewNoteItem, InterviewConclusionSummary } from '../types';
import {
  buildAgentCacheKey,
  getCachedAgentOutput,
  setCachedAgentOutput,
} from './agentResponseCache';

export interface RequestInterviewConclusionPayload {
  candidateName: string;
  targetRole: string;
  roundLabel: string;
  durationMinutes: number;
  integrityTrustScore?: number;
  recruiterScratchpad?: string;
  rawNotes?: string;
  turns?: Array<{
    questionCategory: string;
    questionText: string;
    answerText: string;
    scoreOutOf10: number;
    panelFeedback?: string;
    timestamp?: string;
    panelistName?: string;
    mode?: 'voice' | 'text' | 'code';
  }>;
}

export async function fetchAIInterviewConclusion(
  payload: RequestInterviewConclusionPayload
): Promise<{
  autoNotes: AutoInterviewNoteItem[];
  conclusion: InterviewConclusionSummary;
}> {
  const cacheKey = buildAgentCacheKey('interview_conclusion', payload);
  const cached = getCachedAgentOutput<{
    autoNotes: AutoInterviewNoteItem[];
    conclusion: InterviewConclusionSummary;
  }>(cacheKey);
  if (cached) {
    return cached;
  }

  const response = await fetch('/api/ai/interview-conclusion', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  const data = (await response.json().catch(() => ({}))) as {
    autoNotes?: AutoInterviewNoteItem[];
    conclusion?: InterviewConclusionSummary;
    error?: string;
  };

  if (!response.ok || !data.conclusion) {
    throw new Error(data.error || 'Failed to synthesize AI interview notes and conclusion.');
  }

  const result = {
    autoNotes: Array.isArray(data.autoNotes) ? data.autoNotes : [],
    conclusion: data.conclusion,
  };
  setCachedAgentOutput(cacheKey, result);
  return result;
}
