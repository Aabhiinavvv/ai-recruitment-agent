import type {
  SystemDesignEdge,
  SystemDesignEvaluationReport,
  SystemDesignNode,
  SystemDesignPrompt,
} from '../types';

export async function fetchSystemDesignPromptApi(params: {
  targetRole: string;
  requirements?: string;
  candidateSkills?: string[];
}): Promise<SystemDesignPrompt> {
  const res = await fetch('/api/ai/system-design/prompt', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = (await res.json().catch(() => ({}))) as {
    prompt?: SystemDesignPrompt;
    error?: string;
  };
  if (!res.ok || !data.prompt) {
    throw new Error(data.error || 'Failed to generate system design prompt.');
  }
  return data.prompt;
}

export async function evaluateSystemDesignWhiteboardApi(params: {
  prompt: SystemDesignPrompt;
  targetRole: string;
  candidateName: string;
  nodes: SystemDesignNode[];
  edges: SystemDesignEdge[];
  candidateRationale: string;
}): Promise<SystemDesignEvaluationReport> {
  const res = await fetch('/api/ai/system-design/evaluate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = (await res.json().catch(() => ({}))) as {
    evaluation?: SystemDesignEvaluationReport;
    error?: string;
  };
  if (!res.ok || !data.evaluation) {
    throw new Error(data.error || 'Failed to evaluate architecture diagram.');
  }
  return data.evaluation;
}
