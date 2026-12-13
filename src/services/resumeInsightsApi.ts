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

function normalizeResumeInsights(
  raw: unknown,
  candidateName: string,
  targetRole: string
): ResumeAIInsights | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Partial<ResumeAIInsights>;
  return {
    tldrHeadline:
      typeof obj.tldrHeadline === 'string' && obj.tldrHeadline.trim()
        ? obj.tldrHeadline
        : `${candidateName} — ${targetRole}`,
    briefSummary: typeof obj.briefSummary === 'string' ? obj.briefSummary : '',
    careerPatterns: Array.isArray(obj.careerPatterns) ? obj.careerPatterns : [],
    keyInsights: Array.isArray(obj.keyInsights) ? obj.keyInsights : [],
    riskOrProbeAreas: Array.isArray(obj.riskOrProbeAreas) ? obj.riskOrProbeAreas : [],
    workStyleSignals: {
      seniorityCalibration:
        obj.workStyleSignals?.seniorityCalibration || 'Requires interview calibration',
      technicalDepthVsBreadth:
        obj.workStyleSignals?.technicalDepthVsBreadth || 'Balanced technical profile',
      impactOrientation:
        obj.workStyleSignals?.impactOrientation || 'Execution-oriented',
    },
    engine: typeof obj.engine === 'string' ? obj.engine : 'gemini-4-hydrogen',
    generatedAt:
      typeof obj.generatedAt === 'string' ? obj.generatedAt : new Date().toISOString(),
  };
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
  const cached = normalizeResumeInsights(
    getCachedAgentOutput<ResumeAIInsights>(cacheKey),
    payload.candidateName,
    payload.targetRole
  );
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
  const insights = normalizeResumeInsights(
    data?.insights,
    payload.candidateName,
    payload.targetRole
  );
  if (!insights) {
    throw new Error('AI analysis returned an empty resume insights payload.');
  }
  setCachedAgentOutput(cacheKey, insights);
  return insights;
}
