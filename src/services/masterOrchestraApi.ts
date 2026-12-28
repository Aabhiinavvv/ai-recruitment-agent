import type {
  Candidate,
  GuestInviteSummary,
  HiringBrief,
  OutreachDraft,
  ScheduledInterview,
} from '../types';
import type {
  AgentMeshHealthReport,
  AgentNodeDiagnostic,
} from './agentOrchestraDiagnostics';
import {
  getAgentCacheStats,
  mapWithConcurrency,
} from './agentResponseCache';
import { generateResumeAIInsights } from './resumeInsightsApi';
import { buildLocalResumeInsights } from './localResumeInsights';
import { requestRealCodeSandboxRun } from './codeVerifierAgentApi';
import {
  runPipelineAutopilotOrchestrator,
  type PipelineAutopilotResult,
  type CandidateAutopilotDirective,
} from './autopilotOrchestratorApi';
import {
  buildFallbackComparisonReport,
  buildFallbackFollowUpEmail,
  requestFollowUpEmailAgent,
  requestSideBySideComparisonAgent,
  type CandidateComparisonSnapshot,
  type DebriefFollowUpEmailResult,
  type SideBySideComparisonReport,
} from './debriefFollowUpAgentApi';
import { getCandidateATSScore } from './atsScoringEngine';
import { recruitmentAgent } from './recruitmentAgent';
import { analyzeTeamSkillsGap } from './skillsGapService';

export type { AgentMeshHealthReport, AgentNodeDiagnostic };

export interface OrchestraStageExecution {
  stageNumber: number;
  stageName: string;
  connectedAgents: string[];
  status: 'completed' | 'fallback_completed' | 'skipped';
  engineUsed: string;
  durationMs: number;
  handoffOutputSummary: string;
}

export interface OrchestraOptimizationMetrics {
  cacheHitsThisRun: number;
  sessionCacheEntries: number;
  parallelStagesExecuted: number;
  parallelConcurrencyLimit: number;
  aiCallsSavedByJudgmentGate: number;
  optimizationSummary: string;
}

export interface MasterOrchestraRunReport {
  runId: string;
  startedAt: string;
  completedAt: string;
  totalDurationMs: number;
  stages: OrchestraStageExecution[];
  healthReport: AgentMeshHealthReport;
  enrichedCandidateCount: number;
  codeVerifiedCount: number;
  pipelineResult: PipelineAutopilotResult;
  comparisonReport: SideBySideComparisonReport | null;
  followUpEmailDraft: {
    candidateId: string;
    candidateName: string;
    candidateEmail: string;
    packet: DebriefFollowUpEmailResult;
  } | null;
  teamGapHeadline: string;
  enrichedCandidates: Candidate[];
  optimizationMetrics: OrchestraOptimizationMetrics;
}

export async function fetchAgentsHealthReport(): Promise<AgentMeshHealthReport> {
  const res = await fetch('/api/agents/health');
  const data = (await res.json().catch(() => ({}))) as AgentMeshHealthReport & { error?: string };
  if (!res.ok || !Array.isArray(data.agents)) {
    throw new Error(data.error || 'Failed to read agent health status.');
  }
  return data;
}

export async function runLiveAgentsDiagnosticsTest(
  forceRefresh = false
): Promise<AgentMeshHealthReport> {
  const res = await fetch('/api/agents/test', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ forceRefresh }),
  });
  const data = (await res.json().catch(() => ({}))) as AgentMeshHealthReport & { error?: string };
  if (!res.ok || !Array.isArray(data.agents)) {
    throw new Error(data.error || 'Failed to run live agent diagnostics test.');
  }
  return data;
}

function buildDeterministicPipelineFallback(params: {
  brief: HiringBrief;
  candidates: Candidate[];
  outreachQueue: OutreachDraft[];
  cutoffScore: number;
  autoIssueGuestLinks: boolean;
  autoDraftOutreach: boolean;
  activeGuestIds: Set<string>;
  completedGuestIds: Set<string>;
}): PipelineAutopilotResult {
  const directives: CandidateAutopilotDirective[] = params.candidates.map((c) => {
    const ats = getCandidateATSScore(c, params.brief).overall_ats_score;
    const reports = c.interview_feedback_reports || [];
    const latestReport = reports[0];
    const currentStage =
      c.stage ||
      (c.decision_status?.includes('Not proceeding')
        ? 'Rejected'
        : c.decision_status?.includes('Hired')
          ? 'Offered'
          : c.current_round === 'coding' || c.current_round === 'technical'
            ? 'Technical'
            : c.current_round === 'hr'
              ? 'Interview'
              : 'Screening');

    if (currentStage === 'Offered' || currentStage === 'Rejected') {
      return {
        candidateId: c.candidate_id,
        candidateName: c.name,
        action: 'hold_review',
        targetStage: currentStage,
        recommendedRoundType: 'technical',
        priority: 'medium',
        assignCodingChallenge: false,
        shouldGenerateGuestLink: false,
        shouldQueueOutreach: false,
        outreachType: 'none',
        outreachSubject: '',
        outreachBody: '',
        rationale: `Candidate already finalized in ${currentStage} stage.`,
      };
    }

    if (
      latestReport &&
      (latestReport.overallRecommendation === 'Strong Hire' ||
        (latestReport.evaluationReport?.compositeScore ?? 0) >= 84)
    ) {
      return {
        candidateId: c.candidate_id,
        candidateName: c.name,
        action: 'recommend_offer',
        targetStage: 'Offered',
        recommendedRoundType: 'behavioral',
        priority: 'high',
        assignCodingChallenge: false,
        shouldGenerateGuestLink: false,
        shouldQueueOutreach: params.autoDraftOutreach,
        outreachType: 'progress',
        outreachSubject: `Offer & Final Debrief Next Steps — ${params.brief.job_title} at ${params.brief.company_name}`,
        outreachBody: `Hi ${c.name.split(' ')[0]},\n\nCongratulations on a standout interview performance for ${params.brief.job_title} at ${params.brief.company_name}! Our committee is moving forward to final offer alignment.\n\nWarm regards,\nHiring Team`,
        rationale: `Interview recommendation "${latestReport.overallRecommendation}" warrants Offer stage progression.`,
      };
    }

    const arenaSummary = c.rounds?.coding?.arenaSummary;
    if (arenaSummary?.sessionStatus === 'cancelled_cheating') {
      return {
        candidateId: c.candidate_id,
        candidateName: c.name,
        action: 'send_rejection_outreach',
        targetStage: 'Rejected',
        recommendedRoundType: 'coding',
        priority: 'high',
        assignCodingChallenge: false,
        shouldGenerateGuestLink: false,
        shouldQueueOutreach: params.autoDraftOutreach,
        outreachType: 'rejection',
        outreachSubject: `Assessment Integrity Review — ${params.brief.job_title} at ${params.brief.company_name}`,
        outreachBody: `Hi ${c.name.split(' ')[0]},\n\nThank you for your interest in ${params.brief.job_title} at ${params.brief.company_name}. Unfortunately, your live coding assessment could not be validated due to our proctoring integrity policy, and we will not be advancing further at this time.\n\nRegards,\nTalent Team`,
        rationale: `Disqualified: Coding Arena test cancelled (${arenaSummary.cancellationReason || 'Integrity violation detected'}).`,
      };
    }

    const codingScore = arenaSummary?.totalScore ?? c.rounds?.coding?.evaluation?.score ?? 0;
    if (
      currentStage === 'Technical' &&
      (codingScore >= 75 ||
        (arenaSummary && arenaSummary.solvedCount >= 2) ||
        params.completedGuestIds.has(c.candidate_id))
    ) {
      return {
        candidateId: c.candidate_id,
        candidateName: c.name,
        action: 'advance_to_interview',
        targetStage: 'Interview',
        recommendedRoundType: 'system_design',
        priority: 'high',
        assignCodingChallenge: false,
        shouldGenerateGuestLink:
          params.autoIssueGuestLinks &&
          !params.activeGuestIds.has(c.candidate_id) &&
          !params.completedGuestIds.has(c.candidate_id),
        shouldQueueOutreach: params.autoDraftOutreach,
        outreachType: 'progress',
        outreachSubject: `Next Stage Interview Invitation: ${params.brief.job_title} at ${params.brief.company_name}`,
        outreachBody: `Hi ${c.name.split(' ')[0]},\n\nYou cleared our technical assessment for ${params.brief.job_title} at ${params.brief.company_name}. We are excited to invite you to the Interview stage.\n[GUEST_PORTAL_LINK]\n\nBest regards,\nHiring Team`,
        rationale: arenaSummary
          ? `Verified Coding Arena (${arenaSummary.totalScore}/100, ${arenaSummary.solvedCount} solved, peak ${arenaSummary.highestDifficultyCleared}) qualifies for Interview stage.`
          : `Strong technical/coding verification (${codingScore || c.overall_score}%) qualifies for live Interview stage.`,
      };
    }

    if (c.overall_score >= params.cutoffScore || ats >= params.cutoffScore) {
      const needsGuest =
        params.autoIssueGuestLinks &&
        !params.activeGuestIds.has(c.candidate_id) &&
        !params.completedGuestIds.has(c.candidate_id);
      return {
        candidateId: c.candidate_id,
        candidateName: c.name,
        action: needsGuest ? 'issue_guest_portal_link' : 'advance_to_technical',
        targetStage: currentStage === 'Interview' ? 'Interview' : 'Technical',
        recommendedRoundType: 'coding',
        priority: 'high',
        assignCodingChallenge: !c.rounds?.coding?.challenge,
        shouldGenerateGuestLink: needsGuest,
        shouldQueueOutreach: params.autoDraftOutreach,
        outreachType: 'progress',
        outreachSubject: `Technical Assessment Invite: ${params.brief.job_title} at ${params.brief.company_name}`,
        outreachBody: `Hi ${c.name.split(' ')[0]},\n\nThank you for applying for ${params.brief.job_title} at ${params.brief.company_name}. We would love to invite you to complete our technical round.\n[GUEST_PORTAL_LINK]\n\nBest regards,\nHiring Team`,
        rationale: `Match ${c.overall_score}% / ATS ${ats}% meets >=${params.cutoffScore}% cutoff.`,
      };
    }

    if (c.overall_score < Math.max(40, params.cutoffScore - 12) && ats < params.cutoffScore) {
      const gapHint = c.missing_skills.slice(0, 2).join(', ') || 'specialized stack depth';
      return {
        candidateId: c.candidate_id,
        candidateName: c.name,
        action: 'send_rejection_outreach',
        targetStage: 'Rejected',
        recommendedRoundType: 'technical',
        priority: 'medium',
        assignCodingChallenge: false,
        shouldGenerateGuestLink: false,
        shouldQueueOutreach: params.autoDraftOutreach,
        outreachType: 'rejection',
        outreachSubject: `Update on Your ${params.brief.job_title} Application at ${params.brief.company_name}`,
        outreachBody: `Hi ${c.name.split(' ')[0]},\n\nThank you for your interest in ${params.brief.job_title} at ${params.brief.company_name}. While we are not moving forward right now, strengthening ${gapHint} would position your profile strongly for upcoming openings.\n\nWarm regards,\nTalent Team`,
        rationale: `Below threshold (${c.overall_score}% vs ${params.cutoffScore}% cutoff); constructive outreach prepared.`,
      };
    }

    return {
      candidateId: c.candidate_id,
      candidateName: c.name,
      action: 'hold_review',
      targetStage: currentStage,
      recommendedRoundType: 'technical',
      priority: 'medium',
      assignCodingChallenge: false,
      shouldGenerateGuestLink: false,
      shouldQueueOutreach: false,
      outreachType: 'none',
      outreachSubject: '',
      outreachBody: '',
      rationale: `Borderline score (${c.overall_score}%); held for human recruiter review.`,
    };
  });

  return {
    executiveSummary: `Orchestrated ${params.candidates.length} candidates across Intake, Verification, and Routing stages using deterministic policy router.`,
    bottleneckDiagnosis: `Cutoff calibrated at ${params.cutoffScore}% — ${directives.filter((d) => d.targetStage === 'Technical').length} in Technical, ${directives.filter((d) => d.targetStage === 'Interview').length} in Interview.`,
    jdAudit: {
      readiness: params.brief.status?.includes('Approved') ? 'ready' : 'needs_refinement',
      headline: `${params.brief.job_title} rubric calibrated (${params.cutoffScore}% bar).`,
      recommendedFocusSkills: params.brief.requirements
        .split(/[\n,;]+/)
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 4),
    },
    agentTrace: [
      {
        agentName: 'JD & Rubric Architect Agent',
        phase: 'Brief Calibration',
        summary: `Verified role rubric for ${params.brief.job_title}.`,
        metricBadge: params.brief.status?.includes('Approved') ? 'Approved' : 'Auto-Ready',
      },
      {
        agentName: 'ATS & Match Screener Agent',
        phase: 'Cohort Triage',
        summary: `Evaluated ${params.candidates.length} candidates vs ${params.cutoffScore}% cutoff.`,
        metricBadge: `${params.candidates.length} Screened`,
      },
      {
        agentName: 'Guest Portal & Outreach Agent',
        phase: 'Engagement Dispatch',
        summary: `Prepared guest links and personalized emails.`,
        metricBadge: `${directives.filter((d) => d.shouldQueueOutreach).length} Drafted`,
      },
      {
        agentName: 'Hiring Committee Chair Agent',
        phase: 'Stage Governance',
        summary: `Synchronized pipeline transitions across cohorts.`,
        metricBadge: `${directives.filter((d) => d.targetStage !== 'Screening').length} Routed`,
      },
    ],
    candidateDirectives: directives,
    engine: 'Deterministic Pipeline Router Fallback',
    generatedAt: new Date().toISOString(),
  };
}

function toComparisonSnapshot(c: Candidate): CandidateComparisonSnapshot {
  const latestReport =
    c.interview_feedback_reports && c.interview_feedback_reports.length > 0
      ? c.interview_feedback_reports[0]
      : null;

  if (latestReport) {
    const arena = c.rounds?.coding?.arenaSummary;
    const isCheatingCancelled = arena?.sessionStatus === 'cancelled_cheating';
    const conc = latestReport.conclusion;
    const composite = isCheatingCancelled
      ? 0
      : conc?.compositeScore ??
        latestReport.evaluationReport?.compositeScore ??
        c.overall_score;
    return {
      candidateId: c.candidate_id,
      candidateName: c.name,
      role: c.detected_title || c.role,
      compositeScore: composite,
      recommendedOutcome: isCheatingCancelled
        ? 'No Hire'
        : conc?.recommendedOutcome || latestReport.overallRecommendation,
      calibratedLevel: isCheatingCancelled
        ? 'Disqualified (Proctor Violation)'
        : conc?.calibratedLevel ||
          latestReport.evaluationReport?.calibratedLevel ||
          'Interview Evaluated',
      integrityTrustIndex: isCheatingCancelled
        ? 0
        : arena?.integrityTrustIndex ?? 96,
      ratings: {
        technicalDepth: latestReport.ratings.technicalDepth,
        systemArchitecture: latestReport.ratings.systemArchitecture,
        problemSolvingSpeed: latestReport.ratings.problemSolvingSpeed,
        communicationClarity: latestReport.ratings.communicationClarity,
        cultureAndLeadership: latestReport.ratings.cultureAndLeadership,
      },
      keyStrengths: isCheatingCancelled
        ? []
        : conc?.keyStrengths || c.strengths.slice(0, 3),
      areasToProbeOrRisks: isCheatingCancelled
        ? [arena?.cancellationReason || 'Coding test cancelled due to proctoring integrity violation']
        : conc?.areasToProbeOrRisks || c.missing_skills.slice(0, 2),
      finalConclusion: isCheatingCancelled
        ? `Coding Arena session cancelled: ${arena?.cancellationReason || 'Proctor policy violation'}.`
        : conc?.finalConclusion ||
          latestReport.evaluationReport?.executiveSummary ||
          c.ai_insights?.briefSummary ||
          '',
      noteExcerpts: [
        ...(arena
          ? [
              `Coding Arena (${arena.domainLabel}): ${arena.solvedCount}/${arena.attemptedCount} solved, peak ${arena.highestDifficultyCleared}, ${arena.arenaPoints} pts`,
            ]
          : []),
        ...(latestReport.auto_notes || [])
          .slice(0, 3)
          .map((n) => `${n.questionCategory}: ${n.candidateSummary}`),
      ].slice(0, 4),
    };
  }

  return {
    candidateId: c.candidate_id,
    candidateName: c.name,
    role: c.detected_title || c.role,
    compositeScore: c.overall_score || 75,
    recommendedOutcome:
      c.overall_score >= 86
        ? 'Strong Hire'
        : c.overall_score >= 76
          ? 'Hire'
          : c.overall_score >= 65
            ? 'Lean Hire'
            : 'Lean No Hire',
    calibratedLevel: 'Orchestrated Cohort Baseline',
    integrityTrustIndex: 100,
    ratings: {
      technicalDepth: Number(((c.dimension_scores?.technical || 75) / 10).toFixed(1)),
      systemArchitecture: Number(((c.dimension_scores?.projects || 74) / 10).toFixed(1)),
      problemSolvingSpeed: Number(((c.dimension_scores?.domain || 74) / 10).toFixed(1)),
      communicationClarity: Number(((c.dimension_scores?.communication || 76) / 10).toFixed(1)),
      cultureAndLeadership: Number(((c.dimension_scores?.experience || 74) / 10).toFixed(1)),
    },
    keyStrengths: c.strengths.slice(0, 3),
    areasToProbeOrRisks: c.missing_skills.slice(0, 2),
    finalConclusion:
      c.ai_insights?.briefSummary ||
      c.summary_excerpt ||
      `Cohort evaluation score ${c.overall_score}% for ${c.role}.`,
    noteExcerpts: (c.ai_insights?.keyInsights || c.work_highlights || []).slice(0, 3),
  };
}

const PARALLEL_CONCURRENCY = 3;

/**
 * Unified 5-Stage Master Multi-Agent Orchestra Conductor
 * with all 3 Speed & Hybrid AI Optimizations enabled:
 * 1) Content-Hash Caching across Resume Insights, Code Reviews, Pipeline & Debriefs
 * 2) Parallel Batch Execution across independent candidate stages
 * 3) Judgment-Only AI Gating (deterministic engines execute in <5ms; Gemini reserved for complex judgment)
 */
export async function conductMasterAgentOrchestra(params: {
  brief: HiringBrief;
  candidates: Candidate[];
  outreachQueue: OutreachDraft[];
  scheduledInterviews: ScheduledInterview[];
  guestInvites: GuestInviteSummary[];
  cutoffScore: number;
  autoIssueGuestLinks: boolean;
  autoDraftOutreach: boolean;
  idToken?: string | null;
  recruiterName?: string;
}): Promise<MasterOrchestraRunReport> {
  const orchestraStart = Date.now();
  const initialCacheStats = getAgentCacheStats();
  const runId = `orch-${Date.now()}`;
  const startedAt = new Date().toISOString();
  const stages: OrchestraStageExecution[] = [];
  let aiCallsSavedByJudgmentGate = 0;
  let parallelStagesExecuted = 0;

  // STAGE 1: Health & Infrastructure Mesh Audit (uses 60s server probe cache) + Team Skills Gap Check
  const s1Start = Date.now();
  const healthReport = await runLiveAgentsDiagnosticsTest(false);
  const geminiLive = healthReport.infrastructure.geminiLiveVerified;
  const requiredSkills = params.brief.requirements
    .split(/[\n,;]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const gapReport = analyzeTeamSkillsGap(
    params.candidates,
    params.brief,
    params.cutoffScore
  );
  const criticalGaps = gapReport.competencies
    .filter((c) => c.status === 'missing')
    .map((c) => c.skill);
  const teamGapHeadline =
    criticalGaps.length > 0
      ? `Coverage ${gapReport.overallCoveragePercent}% · Priority gap: ${criticalGaps.slice(0, 2).join(', ')}`
      : `Coverage ${gapReport.overallCoveragePercent}% across high-scoring cohort`;

  stages.push({
    stageNumber: 1,
    stageName: 'Agent Mesh Diagnostics & Rubric Gate',
    connectedAgents: ['Agent Health Inspector', 'JD Architect Agent', 'Skills Gap & Fairness Engines'],
    status: 'completed',
    engineUsed: geminiLive
      ? `Live ${healthReport.infrastructure.model} + PostgreSQL + Node VM`
      : 'PostgreSQL + Node VM + Deterministic Engines',
    durationMs: Date.now() - s1Start,
    handoffOutputSummary: `${healthReport.agents.length} agents verified (${healthReport.infrastructure.codeSandboxLatencyMs}ms VM) · ${teamGapHeadline}`,
  });

  // STAGE 2: Parallel Resume Intelligence Enrichment (Judgment-Gated + Content-Cached)
  const s2Start = Date.now();
  let resumeAiUsed = false;
  const workingCandidates: Candidate[] = [...params.candidates];

  const candidatesNeedingInsights = workingCandidates
    .filter((c) => !c.ai_insights && (c.resume_text || c.resume_profile))
    .slice(0, 6);

  if (candidatesNeedingInsights.length > 0) {
    parallelStagesExecuted += 1;
    await mapWithConcurrency(
      candidatesNeedingInsights,
      PARALLEL_CONCURRENCY,
      async (target) => {
        const idx = workingCandidates.findIndex(
          (c) => c.candidate_id === target.candidate_id
        );
        if (idx < 0) return;

        const rawText = (target.resume_text || target.resume_profile || '').trim();
        // Judgment gate: use instant local pattern engine if Gemini isn't live OR resume text is brief
        const shouldInvokeGemini = geminiLive && rawText.length >= 80;
        if (!shouldInvokeGemini) {
          aiCallsSavedByJudgmentGate += 1;
          workingCandidates[idx] = {
            ...target,
            ai_insights: buildLocalResumeInsights(target, params.brief),
          };
          return;
        }

        try {
          const insights = await generateResumeAIInsights(
            {
              candidateName: target.name,
              resumeText: rawText,
              targetRole: params.brief.job_title,
              jobDescription: params.brief.jd,
              requiredSkills,
              experienceYears: target.experience_years,
              educationSummary: target.education_summary,
              overallScore: target.overall_score,
            },
            params.idToken
          );
          workingCandidates[idx] = { ...target, ai_insights: insights };
          resumeAiUsed = true;
        } catch {
          workingCandidates[idx] = {
            ...target,
            ai_insights: buildLocalResumeInsights(target, params.brief),
          };
        }
      }
    );
  } else {
    aiCallsSavedByJudgmentGate += workingCandidates.length;
  }

  const enrichedCandidateCount = candidatesNeedingInsights.length;
  stages.push({
    stageNumber: 2,
    stageName: 'Resume Intelligence & Pattern Enrichment',
    connectedAgents: ['Resume Intelligence Agent', 'Local Career Pattern Engine'],
    status:
      candidatesNeedingInsights.length === 0
        ? 'skipped'
        : resumeAiUsed
          ? 'completed'
          : 'fallback_completed',
    engineUsed: resumeAiUsed
      ? `${healthReport.infrastructure.model} (Parallel x${PARALLEL_CONCURRENCY})`
      : 'local-pattern-engine (Parallel)',
    durationMs: Date.now() - s2Start,
    handoffOutputSummary:
      candidatesNeedingInsights.length === 0
        ? `Cached/ready: all ${workingCandidates.length} candidate dossiers already enriched.`
        : `Enriched ${enrichedCandidateCount} dossier(s) in parallel (${PARALLEL_CONCURRENCY}x) with probes.`,
  });

  // STAGE 3: Parallel Isolated Node VM Code Sandbox & Judgment-Gated Code Verifier Agent
  const s3Start = Date.now();
  let codeVerifiedCount = 0;
  let codeAiUsed = false;

  const codingCandidates = workingCandidates
    .filter((c) => Boolean(c.rounds?.coding?.candidate_submission?.trim()))
    .slice(0, 4);

  if (codingCandidates.length > 0) {
    parallelStagesExecuted += 1;
    await mapWithConcurrency(
      codingCandidates,
      PARALLEL_CONCURRENCY,
      async (target) => {
        const idx = workingCandidates.findIndex(
          (c) => c.candidate_id === target.candidate_id
        );
        const codeText = target.rounds?.coding?.candidate_submission || '';
        if (idx < 0 || !codeText.trim()) return;

        // Judgment gate: reuse cached evaluation or avoid Gemini code review if evaluation already exists
        const existingEval = target.rounds?.coding?.evaluation;
        const shouldRunAiCodeReview = geminiLive && !existingEval;
        if (!shouldRunAiCodeReview) {
          aiCallsSavedByJudgmentGate += 1;
        }

        try {
          const runRes = await requestRealCodeSandboxRun({
            code: codeText,
            language: 'typescript',
            testCases: [],
            questionPrompt:
              target.rounds?.coding?.challenge?.prompt ||
              `${params.brief.job_title} Coding Check`,
            targetRole: params.brief.job_title,
            candidateName: target.name,
            runAgentReview: shouldRunAiCodeReview,
          });

          if (runRes.agentReport) codeAiUsed = true;
          const scoreOutOf100 = runRes.agentReport
            ? Math.round(runRes.agentReport.recommendedCodingScoreOutOf10 * 10)
            : existingEval?.score ?? (runRes.execution.success ? 88 : 55);

          workingCandidates[idx] = {
            ...target,
            rounds: {
              ...(target.rounds || {}),
              coding: {
                ...(target.rounds?.coding || {}),
                evaluation: existingEval || {
                  score: scoreOutOf100,
                  correctness: runRes.execution.success
                    ? 'Compiled & executed cleanly in isolated Node V8 VM.'
                    : runRes.execution.compileError || 'Execution flagged runtime issues.',
                  approach:
                    runRes.agentReport?.headline ||
                    'Verified via isolated Node V8 VM runner.',
                  complexity:
                    runRes.agentReport?.estimatedTimeComplexity ||
                    'Analyzed during sandbox verification',
                  strengths: runRes.agentReport?.recruiterNotesBullets || [
                    'Executable code verified',
                  ],
                  improvement_areas:
                    runRes.agentReport?.failingDiagnosis && !runRes.execution.success
                      ? [runRes.agentReport.failingDiagnosis]
                      : [],
                },
              },
            },
          };
          codeVerifiedCount += 1;
        } catch {
          // keep existing coding state if evaluation skipped
        }
      }
    );
  }

  const arenaAuditedCount = workingCandidates.filter((c) =>
    Boolean(c.rounds?.coding?.arenaSummary)
  ).length;
  const totalStage3Verified = codeVerifiedCount + arenaAuditedCount;

  stages.push({
    stageNumber: 3,
    stageName: 'Executable Code Sandbox & Adaptive Coding Arena',
    connectedAgents: [
      'Runtime Coding Arena Agent',
      'Vision & Tab Proctor Guard',
      'Node V8 Sandbox Runner',
      'Code Verifier Agent',
    ],
    status: codingCandidates.length === 0 && arenaAuditedCount === 0 ? 'skipped' : 'completed',
    engineUsed: codeAiUsed
      ? `Node VM + ${healthReport.infrastructure.model} (Parallel)`
      : `Node V8 VM Sandbox + Vision Proctor`,
    durationMs: Date.now() - s3Start,
    handoffOutputSummary:
      codingCandidates.length === 0 && arenaAuditedCount === 0
        ? 'No pending code submissions; coding challenges will auto-assign in Stage 4.'
        : `Verified ${totalStage3Verified} coding submission(s) (${arenaAuditedCount} adaptive arena session(s) ranked).`,
  });

  // STAGE 4: Full-Pipeline Orchestrator -> Guest Portal & Outreach Routing (Judgment-Gated + Cached)
  const s4Start = Date.now();
  const activeGuestIds = new Set(
    params.guestInvites.filter((g) => g.status === 'active').map((g) => g.candidateId)
  );
  const completedGuestIds = new Set(
    params.guestInvites.filter((g) => g.status === 'completed').map((g) => g.candidateId)
  );

  // Judgment gate: only invoke Gemini Pipeline Orchestrator when live Gemini is available
  // AND cohort has candidates needing nuanced multi-stage routing (borderline scores or interview feedback)
  const hasNuancedRoutingNeed = workingCandidates.some((c) => {
    const nearCutoff = Math.abs(c.overall_score - params.cutoffScore) <= 12;
    const hasReports = (c.interview_feedback_reports?.length || 0) > 0;
    return nearCutoff || hasReports;
  });

  let pipelineResult: PipelineAutopilotResult;
  let pipelineStatus: OrchestraStageExecution['status'] = 'completed';

  if (geminiLive && hasNuancedRoutingNeed) {
    try {
      pipelineResult = await runPipelineAutopilotOrchestrator({
        brief: params.brief,
        candidates: workingCandidates,
        outreachQueue: params.outreachQueue,
        scheduledInterviews: params.scheduledInterviews,
        cutoffScore: params.cutoffScore,
        autoIssueGuestLinks: params.autoIssueGuestLinks,
        autoDraftOutreach: params.autoDraftOutreach,
        activeGuestCandidateIds: activeGuestIds,
        completedGuestCandidateIds: completedGuestIds,
      });
    } catch {
      pipelineStatus = 'fallback_completed';
      pipelineResult = buildDeterministicPipelineFallback({
        brief: params.brief,
        candidates: workingCandidates,
        outreachQueue: params.outreachQueue,
        cutoffScore: params.cutoffScore,
        autoIssueGuestLinks: params.autoIssueGuestLinks,
        autoDraftOutreach: params.autoDraftOutreach,
        activeGuestIds,
        completedGuestIds,
      });
    }
  } else {
    aiCallsSavedByJudgmentGate += 1;
    pipelineStatus = geminiLive ? 'completed' : 'fallback_completed';
    pipelineResult = buildDeterministicPipelineFallback({
      brief: params.brief,
      candidates: workingCandidates,
      outreachQueue: params.outreachQueue,
      cutoffScore: params.cutoffScore,
      autoIssueGuestLinks: params.autoIssueGuestLinks,
      autoDraftOutreach: params.autoDraftOutreach,
      activeGuestIds,
      completedGuestIds,
    });
  }

  stages.push({
    stageNumber: 4,
    stageName: 'Pipeline Orchestrator & Guest Portal Dispatcher',
    connectedAgents: [
      'Pipeline Autopilot Orchestrator',
      'Guest Interview Architect Agent',
      'ATS & Committee Chair Agent',
    ],
    status: pipelineStatus,
    engineUsed: pipelineResult.engine,
    durationMs: Date.now() - s4Start,
    handoffOutputSummary: `Issued ${pipelineResult.candidateDirectives.length} directive(s): ${pipelineResult.candidateDirectives.filter((d) => d.shouldGenerateGuestLink).length} guest link target(s), ${pipelineResult.candidateDirectives.filter((d) => d.shouldQueueOutreach).length} outreach draft(s).`,
  });

  // STAGE 5: Cohort Side-by-Side Comparison & Follow-Up Email Synthesis (Judgment-Gated + Cached)
  const s5Start = Date.now();
  const topCohort = [...workingCandidates]
    .sort((a, b) => b.overall_score - a.overall_score)
    .slice(0, 3);

  let comparisonReport: SideBySideComparisonReport | null = null;
  let comparisonAiUsed = false;

  if (topCohort.length >= 2) {
    const snapshots = topCohort.map(toComparisonSnapshot);
    if (geminiLive) {
      try {
        comparisonReport = await requestSideBySideComparisonAgent({
          targetRole: params.brief.job_title,
          companyName: params.brief.company_name,
          candidates: snapshots,
        });
        comparisonAiUsed = true;
      } catch {
        comparisonReport = buildFallbackComparisonReport({ candidates: snapshots });
      }
    } else {
      aiCallsSavedByJudgmentGate += 1;
      comparisonReport = buildFallbackComparisonReport({ candidates: snapshots });
    }
  }

  let followUpEmailDraft: MasterOrchestraRunReport['followUpEmailDraft'] = null;
  const leadCandidate =
    (comparisonReport &&
      workingCandidates.find(
        (c) => c.candidate_id === comparisonReport.topRecommendedCandidateId
      )) ||
    topCohort[0] ||
    null;

  if (leadCandidate) {
    const leadDir = pipelineResult.candidateDirectives.find(
      (d) => d.candidateId === leadCandidate.candidate_id
    );
    const recommendedOutcome =
      leadCandidate.interview_feedback_reports?.[0]?.overallRecommendation ||
      (leadDir?.targetStage === 'Rejected' ? 'Lean No Hire' : 'Strong Hire');
    const intent =
      leadDir?.outreachType === 'rejection' ? 'constructive_rejection' : 'pass_invite';

    if (geminiLive) {
      try {
        const emailPacket = await requestFollowUpEmailAgent({
          candidateName: leadCandidate.name,
          companyName: params.brief.company_name,
          targetRole: params.brief.job_title,
          roundLabel: leadDir?.recommendedRoundType || 'Technical Panel',
          intent,
          recommendedOutcome,
          compositeScore: leadCandidate.overall_score,
          calibratedLevel: leadCandidate.detected_title || leadCandidate.role,
          keyStrengths: leadCandidate.strengths.slice(0, 3),
          areasToProbeOrRisks: leadCandidate.missing_skills.slice(0, 2),
          recommendedNextSteps: ['Proceed to next Hiring Committee round'],
          recruiterName: params.recruiterName || 'Hiring Team',
        });
        followUpEmailDraft = {
          candidateId: leadCandidate.candidate_id,
          candidateName: leadCandidate.name,
          candidateEmail: leadCandidate.email,
          packet: emailPacket,
        };
      } catch {
        const fallbackEmail = buildFallbackFollowUpEmail({
          candidateName: leadCandidate.name,
          companyName: params.brief.company_name,
          targetRole: params.brief.job_title,
          roundLabel: leadDir?.recommendedRoundType || 'Technical Panel',
          intent,
          recommendedOutcome,
          keyStrengths: leadCandidate.strengths.slice(0, 3),
          areasToProbeOrRisks: leadCandidate.missing_skills.slice(0, 2),
          recommendedNextSteps: ['Proceed to next Hiring Committee round'],
          recruiterName: params.recruiterName || 'Hiring Team',
        });
        followUpEmailDraft = {
          candidateId: leadCandidate.candidate_id,
          candidateName: leadCandidate.name,
          candidateEmail: leadCandidate.email,
          packet: fallbackEmail,
        };
      }
    } else {
      aiCallsSavedByJudgmentGate += 1;
      const fallbackEmail = buildFallbackFollowUpEmail({
        candidateName: leadCandidate.name,
        companyName: params.brief.company_name,
        targetRole: params.brief.job_title,
        roundLabel: leadDir?.recommendedRoundType || 'Technical Panel',
        intent,
        recommendedOutcome,
        keyStrengths: leadCandidate.strengths.slice(0, 3),
        areasToProbeOrRisks: leadCandidate.missing_skills.slice(0, 2),
        recommendedNextSteps: ['Proceed to next Hiring Committee round'],
        recruiterName: params.recruiterName || 'Hiring Team',
      });
      followUpEmailDraft = {
        candidateId: leadCandidate.candidate_id,
        candidateName: leadCandidate.name,
        candidateEmail: leadCandidate.email,
        packet: fallbackEmail,
      };
    }
  }

  stages.push({
    stageNumber: 5,
    stageName: 'Comparison Committee & Gmail Follow-Up Synthesis',
    connectedAgents: [
      'Side-by-Side Comparison Agent',
      'Interview Conclusion Synthesizer',
      'Follow-Up Email & Gmail Agent',
    ],
    status: comparisonAiUsed ? 'completed' : 'fallback_completed',
    engineUsed: comparisonAiUsed
      ? healthReport.infrastructure.model
      : 'Deterministic Debrief & Comparison Engine',
    durationMs: Date.now() - s5Start,
    handoffOutputSummary: comparisonReport
      ? `Ranked top ${topCohort.length} candidates — Leader: ${comparisonReport.topRecommendedCandidateName} · Ready-to-send Gmail follow-up drafted.`
      : 'Prepared follow-up communications for pipeline cohort.',
  });

  const finalCacheStats = getAgentCacheStats();
  const cacheHitsThisRun = Math.max(0, finalCacheStats.sessionHits - initialCacheStats.sessionHits);
  const totalDurationMs = Date.now() - orchestraStart;

  void recruitmentAgent;

  return {
    runId,
    startedAt,
    completedAt: new Date().toISOString(),
    totalDurationMs,
    stages,
    healthReport,
    enrichedCandidateCount,
    codeVerifiedCount,
    pipelineResult,
    comparisonReport,
    followUpEmailDraft,
    teamGapHeadline,
    enrichedCandidates: workingCandidates,
    optimizationMetrics: {
      cacheHitsThisRun,
      sessionCacheEntries: finalCacheStats.entries,
      parallelStagesExecuted,
      parallelConcurrencyLimit: PARALLEL_CONCURRENCY,
      aiCallsSavedByJudgmentGate,
      optimizationSummary: `${totalDurationMs}ms total · ${cacheHitsThisRun} cache hit(s) · ${parallelStagesExecuted} parallel batch stage(s) (${PARALLEL_CONCURRENCY}x) · ${aiCallsSavedByJudgmentGate} deterministic fast-path(s)`,
    },
  };
}
