import type {
  Candidate,
  HiringBrief,
  OutreachDraft,
  ScheduledInterview,
} from '../types';
import type {
  PipelineAutopilotInput,
  PipelineAutopilotResult,
  OrchestratorCandidateInput,
} from './geminiPipelineOrchestrator';
import { getCandidateATSScore } from './atsScoringEngine';
import {
  buildAgentCacheKey,
  getCachedAgentOutput,
  setCachedAgentOutput,
} from './agentResponseCache';

export type {
  AutopilotDirectiveAction,
  AutopilotTargetStage,
  AutopilotRoundType,
  CandidateAutopilotDirective,
  AgentTraceStep,
  PipelineAutopilotResult,
} from './geminiPipelineOrchestrator';

export interface AutopilotPolicy {
  autoTriageOnUpload: boolean;
  autoIssueGuestLinks: boolean;
  autoDraftOutreach: boolean;
  autoSendGmailWhenConnected: boolean;
  autoSyncGuestWatchdog: boolean;
}

export const DEFAULT_AUTOPILOT_POLICY: AutopilotPolicy = {
  autoTriageOnUpload: true,
  autoIssueGuestLinks: true,
  autoDraftOutreach: true,
  autoSendGmailWhenConnected: false,
  autoSyncGuestWatchdog: true,
};

function resolveStage(cand: Candidate): OrchestratorCandidateInput['currentStage'] {
  if (cand.stage) return cand.stage;
  if (cand.decision_status?.includes('Not proceeding') || cand.recruiter_decision === 'reject') {
    return 'Rejected';
  }
  if (cand.decision_status?.includes('Hired')) return 'Offered';
  if (cand.current_round === 'coding' || cand.current_round === 'technical') return 'Technical';
  if (cand.current_round === 'hr') return 'Interview';
  return 'Screening';
}

export async function runPipelineAutopilotOrchestrator(params: {
  brief: HiringBrief | null;
  candidates: Candidate[];
  outreachQueue: OutreachDraft[];
  scheduledInterviews: ScheduledInterview[];
  cutoffScore: number;
  autoIssueGuestLinks: boolean;
  autoDraftOutreach: boolean;
  activeGuestCandidateIds?: Set<string>;
  completedGuestCandidateIds?: Set<string>;
}): Promise<PipelineAutopilotResult> {
  const now = Date.now();
  const overdueFollowUpCount = params.outreachQueue.filter((d) => {
    if (d.response_status === 'responded' || !d.sent_at) return false;
    const days = Math.floor((now - new Date(d.sent_at).getTime()) / (1000 * 60 * 60 * 24));
    return days >= (d.reminder_days ?? 3);
  }).length;

  const candidateInputs: OrchestratorCandidateInput[] = params.candidates.map((c) => {
    const ats = getCandidateATSScore(c, params.brief);
    const reports = c.interview_feedback_reports || [];
    const latestReport = reports[0];
    const candOutreach = params.outreachQueue.filter((d) => d.candidate_id === c.candidate_id);
    const hasOverdueOutreach = candOutreach.some((d) => {
      if (d.response_status === 'responded' || !d.sent_at) return false;
      const days = Math.floor((now - new Date(d.sent_at).getTime()) / (1000 * 60 * 60 * 24));
      return days >= (d.reminder_days ?? 3);
    });

    return {
      candidateId: c.candidate_id,
      name: c.name,
      email: c.email,
      currentStage: resolveStage(c),
      overallScore: c.overall_score,
      atsScore: ats.overall_ats_score,
      decisionStatus: c.decision_status || 'Pending recruiter review',
      experienceYears: c.experience_years,
      missingSkills: c.missing_skills || [],
      strengths: c.strengths || [],
      hasCodingChallenge: Boolean(c.rounds?.coding?.challenge),
      codingEvalScore: c.rounds?.coding?.evaluation?.score,
      interviewReportsCount: reports.length,
      latestInterviewOutcome: latestReport?.overallRecommendation,
      latestInterviewScore: latestReport?.evaluationReport?.compositeScore,
      hasGuestInviteActive: params.activeGuestCandidateIds?.has(c.candidate_id) ?? false,
      hasGuestCompleted:
        (params.completedGuestCandidateIds?.has(c.candidate_id) ?? false) ||
        reports.some((r) => r.roundName?.includes('Guest Portal')),
      outreachCount: candOutreach.length,
      hasOverdueOutreach,
    };
  });

  const payload: PipelineAutopilotInput = {
    companyName: params.brief?.company_name || 'Anthropic Tech',
    jobTitle: params.brief?.job_title || 'AI/ML Engineer',
    requirements: params.brief?.requirements || '',
    jdApproved: Boolean(params.brief?.status?.includes('Approved')),
    cutoffScore: params.cutoffScore,
    autoIssueGuestLinks: params.autoIssueGuestLinks,
    autoDraftOutreach: params.autoDraftOutreach,
    candidates: candidateInputs,
    scheduledCount: params.scheduledInterviews.length,
    overdueFollowUpCount,
  };

  const cacheKey = buildAgentCacheKey('pipeline_autopilot', payload);
  const cached = getCachedAgentOutput<PipelineAutopilotResult>(cacheKey);
  if (cached) {
    return cached;
  }

  const res = await fetch('/api/ai/autopilot-orchestrator', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  const data = (await res.json().catch(() => ({}))) as PipelineAutopilotResult & {
    error?: string;
  };

  if (!res.ok) {
    throw new Error(data.error || 'Failed to run Multi-Agent Pipeline Orchestrator.');
  }

  setCachedAgentOutput(cacheKey, data);
  return data;
}
