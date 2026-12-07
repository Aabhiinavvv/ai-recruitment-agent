import type { ResumeAIInsights } from '../types';
import {
  buildAgentCacheKey,
  getCachedAgentOutput,
  setCachedAgentOutput,
} from './agentResponseCache';

export interface ResumeInsightsRequest {
  candidateName: string;
  resumeText: string;
  targetRole: string;
  jobDescription?: string;
  requiredSkills?: string[];
  experienceYears?: string;
  educationSummary?: string;
  overallScore?: number;
}

export async function generateResumeAIInsights(
  payload: ResumeInsightsRequest,
  idToken?: string | null
): Promise<ResumeAIInsights> {
  const cacheKey = buildAgentCacheKey('resume_insights', {
    candidateName: payload.candidateName,
    targetRole: payload.targetRole,
    overallScore: payload.overallScore,
    requiredSkills: payload.requiredSkills,
    resumeText: payload.resumeText.slice(0, 4000),
  });
  const cached = getCachedAgentOutput<ResumeAIInsights>(cacheKey);
  if (cached) {
    return cached;
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (idToken) {
    headers.Authorization = `Bearer ${idToken}`;
  }

  const response = await fetch('/api/ai/resume-insights', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data?.error || `AI analysis failed (${response.status})`);
  }
  const insights = data.insights as ResumeAIInsights;
  setCachedAgentOutput(cacheKey, insights);
  return insights;
}
