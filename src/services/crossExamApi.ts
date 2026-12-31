import type { Candidate, CandidateDigitalProfileReport } from '../types';
import type { OnlineInterviewQuestion } from './onlineInterviewService';

export type CrossExamSourceKind =
  | 'github_repo'
  | 'linkedin_claim'
  | 'resume_gap'
  | 'resume_project';

export interface CrossExamQuestionItem {
  id: string;
  sourceKind: CrossExamSourceKind;
  sourceLabel: string;
  sourceEvidence: string;
  category: string;
  interviewerId: 'sarah' | 'marcus' | 'elena';
  question: string;
  contextHint: string;
  expectedKeyPoints: string[];
  depthProbeOnVague: string;
  rationale: string;
}

export interface CrossExamResponse {
  questions: CrossExamQuestionItem[];
  evidenceSummary: string;
  engine: string;
  generatedAt: string;
}

export interface CandidateProfileEvidencePayload {
  githubReposSummary?: string;
  linkedinClaimsSummary?: string;
  resumeGapTargets: string[];
  profileVerdictSummary?: string;
}

export function buildCandidateProfileEvidencePayload(
  candidate: Candidate | null,
  reportOverride?: CandidateDigitalProfileReport | null
): CandidateProfileEvidencePayload {
  const report = reportOverride || candidate?.digital_profile_report || null;
  if (!candidate && !report) {
    return { resumeGapTargets: [] };
  }

  const originalRepos = (report?.recentRepos || []).filter((r) => !r.isFork);
  const reposToUse = originalRepos.length > 0 ? originalRepos : report?.recentRepos || [];

  const githubReposSummary =
    reposToUse.length > 0
      ? reposToUse
          .slice(0, 6)
          .map((r) => {
            const lang = r.language ? ` [${r.language}]` : '';
            const stars = r.stars > 0 ? ` (${r.stars}★)` : '';
            const desc = r.description ? ` — ${r.description.slice(0, 120)}` : '';
            return `- ${r.name}${lang}${stars}${desc}`;
          })
          .join('\n')
      : undefined;

  const linkedinParts: string[] = [];
  if (report?.dataSourceStatus?.linkedinStatus && report.dataSourceStatus.linkedinStatus !== 'not_provided') {
    linkedinParts.push(`Status: ${report.dataSourceStatus.linkedinStatus}`);
  }
  if (report?.summary) linkedinParts.push(`Profile Summary: ${report.summary.slice(0, 350)}`);
  if (report?.whatTheyBuilt?.length) {
    linkedinParts.push(`Built: ${report.whatTheyBuilt.slice(0, 3).join('; ')}`);
  }
  if (report?.cons?.length) {
    linkedinParts.push(`Concerns: ${report.cons.slice(0, 3).join('; ')}`);
  }
  if (candidate?.work_highlights?.length && linkedinParts.length < 2) {
    linkedinParts.push(`Resume Highlights: ${candidate.work_highlights.slice(0, 3).join('; ')}`);
  }

  const gapSet = new Set<string>();
  for (const s of report?.claimVerification?.unverifiedResumeSkills || []) {
    if (s && s.trim()) gapSet.add(s.trim());
  }
  for (const s of candidate?.missing_skills || []) {
    if (s && s.trim()) gapSet.add(s.trim());
  }

  const profileVerdictSummary = report
    ? `Verdict: ${report.verdict} (${report.profileScore}/100) · Cadence: ${report.regularityVerdict}`
    : undefined;

  return {
    githubReposSummary,
    linkedinClaimsSummary: linkedinParts.length > 0 ? linkedinParts.join(' | ') : undefined,
    resumeGapTargets: Array.from(gapSet).slice(0, 8),
    profileVerdictSummary,
  };
}

export function mapCrossExamItemToQuestion(
  item: CrossExamQuestionItem,
  roundType: 'system_design' | 'coding' | 'behavioral' | 'technical'
): OnlineInterviewQuestion {
  return {
    id: item.id,
    roundType,
    category: item.category,
    interviewerId: item.interviewerId,
    question: item.question,
    contextHint: item.contextHint,
    expectedKeyPoints: item.expectedKeyPoints,
    suggestedFollowUps: item.depthProbeOnVague ? [item.depthProbeOnVague] : [],
    isAdaptiveAI: true,
    adaptiveRationale: item.rationale,
    isCrossExamination: true,
    sourceKind: item.sourceKind,
    sourceLabel: item.sourceLabel,
    sourceEvidence: item.sourceEvidence,
    depthProbeOnVague: item.depthProbeOnVague,
  };
}

export async function requestCrossExamQuestions(params: {
  candidate: Candidate;
  reportOverride?: CandidateDigitalProfileReport | null;
  targetRole: string;
  roundType: 'technical' | 'system_design' | 'coding' | 'behavioral';
  customFocusNote?: string;
}): Promise<CrossExamResponse> {
  const report = params.reportOverride || params.candidate.digital_profile_report || null;
  const response = await fetch('/api/ai/cross-exam-questions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      candidateName: params.candidate.name,
      targetRole: params.targetRole,
      roundType: params.roundType,
      githubUsername: report?.githubUsername || null,
      githubRepos: (report?.recentRepos || []).slice(0, 8).map((r) => ({
        name: r.name,
        description: r.description,
        language: r.language,
        stars: r.stars,
        isFork: r.isFork,
        topics: r.topics,
      })),
      whatTheyBuilt: report?.whatTheyBuilt || [],
      linkedinStatus: report?.dataSourceStatus?.linkedinStatus || 'not_provided',
      linkedinSummary: report?.summary || '',
      verifiedSkills: report?.claimVerification?.verifiedSkills || [],
      unverifiedSkills: report?.claimVerification?.unverifiedResumeSkills || [],
      missingSkills: params.candidate.missing_skills || [],
      profileCons: report?.cons || [],
      profilePros: report?.pros || [],
      workHighlights: params.candidate.work_highlights || [],
      resumeExcerpt: (params.candidate.resume_text || params.candidate.resume_profile || '').slice(
        0,
        2800
      ),
      customFocusNote: params.customFocusNote || '',
    }),
  });

  const data = (await response.json().catch(() => ({}))) as CrossExamResponse & { error?: string };
  if (!response.ok || !Array.isArray(data.questions)) {
    throw new Error(data.error || 'Failed to generate cross-examination questions.');
  }
  return data;
}
