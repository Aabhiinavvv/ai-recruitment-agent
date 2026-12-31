import type {
  PrReviewEvaluationReport,
  PrReviewInlineComment,
} from '../types';
import type { PrReviewPlantedIssue } from '../data/prReviewScenarios';

export interface PrCopilotApiResponse {
  aiResponse: string;
  aiSuggestedSnippet: string;
  aiCaveatHint: string;
  engine: string;
}

export async function requestPrCopilotApi(params: {
  scenarioTitle: string;
  filePath: string;
  fileCode: string;
  candidatePrompt: string;
  priorTurnsCount: number;
}): Promise<PrCopilotApiResponse> {
  const res = await fetch('/api/ai/pr-review/copilot', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = (await res.json().catch(() => ({}))) as PrCopilotApiResponse & { error?: string };
  if (!res.ok || typeof data.aiResponse !== 'string') {
    throw new Error(data.error || 'Failed to query PR AI Co-Pilot.');
  }
  return data;
}

export async function evaluatePrReviewApi(params: {
  candidateName: string;
  targetRole: string;
  scenarioTitle: string;
  plantedIssues: PrReviewPlantedIssue[];
  originalFiles: Record<string, string>;
  patchedFiles: Record<string, string>;
  comments: PrReviewInlineComment[];
  aiAssistedMode: boolean;
  aiTurns: Array<{
    prompt: string;
    aiResponse: string;
    verdict: string;
    critiqueNote: string;
  }>;
}): Promise<PrReviewEvaluationReport> {
  const res = await fetch('/api/ai/pr-review/evaluate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = (await res.json().catch(() => ({}))) as {
    report?: PrReviewEvaluationReport;
    error?: string;
  };
  if (!res.ok || !data.report) {
    throw new Error(data.error || 'Failed to evaluate PR Review submission.');
  }
  return data.report;
}
