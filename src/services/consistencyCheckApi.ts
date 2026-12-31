import type {
  Candidate,
  CrossRoundConsistencyReport,
  CrossRoundCoverageItem,
  CrossRoundFinding,
  CrossRoundSourceType,
  InterviewConclusionSummary,
} from '../types';
import type {
  CandidateAnswerEvaluation,
  OnlineInterviewQuestion,
} from './onlineInterviewService';

export interface LiveSessionContext {
  history?: Array<{
    question: OnlineInterviewQuestion;
    answer: string;
    evaluation: CandidateAnswerEvaluation;
  }>;
  conclusionSummary?: InterviewConclusionSummary | null;
}

export const CROSS_ROUND_SOURCE_LABELS: Record<CrossRoundSourceType, string> = {
  resume: 'Resume',
  github: 'GitHub',
  linkedin: 'LinkedIn',
  screening: 'Screening',
  live_panel: 'Live Panel',
  coding_arena: 'Coding Arena',
  system_design: 'System Design',
  pr_review: 'PR Review Lab',
};

export interface CrossRoundEvidencePayload {
  candidateName: string;
  targetRole: string;
  resumeEvidence: string;
  githubEvidence: string;
  linkedinEvidence: string;
  screeningEvidence: string;
  livePanelEvidence: string;
  codingArenaEvidence: string;
  systemDesignEvidence: string;
  prReviewEvidence: string;
  sourcesAnalyzed: CrossRoundCoverageItem[];
}

export function buildCrossRoundEvidencePayload(
  candidate: Candidate,
  targetRole?: string,
  liveContext?: LiveSessionContext
): CrossRoundEvidencePayload {
  const roleLabel = targetRole || candidate.role || candidate.detected_title || 'Software Engineer';

  // 1. Resume
  const resumeParts: string[] = [];
  if (candidate.experience_years) resumeParts.push(`Experience: ${candidate.experience_years}`);
  if (candidate.detected_title) resumeParts.push(`Title: ${candidate.detected_title}`);
  if (candidate.extracted_skills?.length) {
    resumeParts.push(`Claimed Skills: ${candidate.extracted_skills.slice(0, 18).join(', ')}`);
  }
  const skillScorePairs = Object.entries(candidate.skill_scores || {})
    .slice(0, 12)
    .map(([k, v]) => `${k}=${v}%`);
  if (skillScorePairs.length > 0) {
    resumeParts.push(`Resume Skill Match Scores: ${skillScorePairs.join(', ')}`);
  }
  if (candidate.work_highlights?.length) {
    resumeParts.push(`Work Highlights:\n- ${candidate.work_highlights.slice(0, 6).join('\n- ')}`);
  }
  if (candidate.evidence_claims?.length) {
    resumeParts.push(
      `Extracted Claims:\n- ${candidate.evidence_claims
        .slice(0, 6)
        .map((c) => `${c.canonicalValue} (${c.section}: "${c.quote.slice(0, 120)}")`)
        .join('\n- ')}`
    );
  }
  if (candidate.resume_text?.trim()) {
    resumeParts.push(`Resume Excerpt:\n${candidate.resume_text.slice(0, 1600)}`);
  }
  const resumeEvidence = resumeParts.join('\n').trim();

  // 2. GitHub & 3. LinkedIn
  const prof = candidate.digital_profile_report;
  const githubParts: string[] = [];
  const linkedinParts: string[] = [];
  if (prof) {
    if (prof.githubUrl || prof.recentRepos?.length) {
      githubParts.push(`GitHub Verdict: ${prof.verdict} (${prof.profileScore}/100)`);
      if (prof.consistencySignals?.cadence) {
        githubParts.push(`Activity Cadence: ${prof.consistencySignals.cadence}`);
      }
      if (prof.claimVerification?.verifiedSkills?.length) {
        githubParts.push(`Verified Skills on GitHub: ${prof.claimVerification.verifiedSkills.join(', ')}`);
      }
      if (prof.claimVerification?.unverifiedResumeSkills?.length) {
        githubParts.push(
          `Unverified Resume Skills (no public repo evidence): ${prof.claimVerification.unverifiedResumeSkills.join(', ')}`
        );
      }
      if (prof.recentRepos?.length) {
        githubParts.push(
          `Top Repos:\n- ${prof.recentRepos
            .slice(0, 5)
            .map(
              (r) =>
                `${r.name} (${r.language || 'n/a'}, ${r.stars}★${r.isFork ? ', fork' : ''}): ${(r.description || 'no description').slice(0, 110)}`
            )
            .join('\n- ')}`
        );
      }
    }
    if (prof.linkedinUrl || prof.summary) {
      linkedinParts.push(`Profile Inspector Verdict: ${prof.verdict} (${prof.profileScore}/100)`);
      if (prof.linkedinUrl) linkedinParts.push(`URL: ${prof.linkedinUrl}`);
      if (prof.summary) linkedinParts.push(`Summary: ${prof.summary.slice(0, 500)}`);
      if (prof.consistencySignals) {
        const cs = prof.consistencySignals;
        linkedinParts.push(
          `Signals: ${cs.publicRepos} public repos, ${cs.originalBuildRatioPercent}% original builds, ${cs.totalStars} stars, ${cs.accountAgeYears}y account age, cadence ${cs.cadence}`
        );
      }
    }
  }
  const githubEvidence = githubParts.join('\n').trim();
  const linkedinEvidence = linkedinParts.join('\n').trim();

  // 4. Screening
  const screeningParts: string[] = [];
  if (typeof candidate.overall_score === 'number') {
    screeningParts.push(`Overall Match Score: ${candidate.overall_score}%`);
  }
  if (typeof candidate.ats_score === 'number') {
    screeningParts.push(`ATS Parse Score: ${candidate.ats_score}%`);
  }
  if (candidate.strengths?.length) {
    screeningParts.push(`Strengths: ${candidate.strengths.slice(0, 5).join('; ')}`);
  }
  if (candidate.missing_skills?.length) {
    screeningParts.push(`Missing Skills: ${candidate.missing_skills.slice(0, 5).join(', ')}`);
  }
  if (candidate.review_flags?.length) {
    screeningParts.push(
      `Screening Flags: ${candidate.review_flags
        .slice(0, 4)
        .map((f) => `${f.category}: ${f.evidence}`)
        .join('; ')}`
    );
  }
  if (candidate.private_notes?.trim()) {
    screeningParts.push(`Recruiter Notes: ${candidate.private_notes.slice(0, 450)}`);
  }
  if (candidate.review_note?.trim()) {
    screeningParts.push(`Review Note: ${candidate.review_note.slice(0, 350)}`);
  }
  const screeningEvidence = screeningParts.join('\n').trim();

  // 5. Live Panel (feedback reports + active session transcript)
  const panelParts: string[] = [];
  const reports = candidate.interview_feedback_reports || [];
  if (reports.length > 0) {
    reports.slice(0, 4).forEach((r) => {
      const avg = (
        (r.ratings.technicalDepth +
          r.ratings.problemSolvingSpeed +
          r.ratings.systemArchitecture +
          r.ratings.communicationClarity +
          r.ratings.cultureAndLeadership) /
        5
      ).toFixed(1);
      panelParts.push(
        `Round "${r.roundName}" (${r.roundType}, ${r.overallRecommendation}, Avg ${avg}/10 | Tech ${r.ratings.technicalDepth}, ProblemSolving ${r.ratings.problemSolvingSpeed}, Arch ${r.ratings.systemArchitecture}, Comm ${r.ratings.communicationClarity}): ${(r.rawNotes || '').slice(0, 420)}`
      );
    });
  }
  if (liveContext?.conclusionSummary) {
    const cs = liveContext.conclusionSummary;
    panelParts.push(
      `Live Session Conclusion (${cs.recommendedOutcome}, Composite ${cs.compositeScore}%): ${cs.finalConclusion.slice(0, 450)}`
    );
  }
  if (liveContext?.history?.length) {
    panelParts.push(
      `Live Panel Q&A Highlights:\n- ${liveContext.history
        .slice(0, 8)
        .map(
          (h) =>
            `[${h.question.category}] Q: "${h.question.question.slice(0, 120)}" | Score: ${h.evaluation.score}/10 | Answer: "${h.answer.slice(0, 220)}" | Feedback: ${h.evaluation.feedback.slice(0, 140)}`
        )
        .join('\n- ')}`
    );
  }
  const livePanelEvidence = panelParts.join('\n').trim();

  // 6. Coding Arena
  const arena = candidate.rounds?.coding?.arenaSummary;
  const codingParts: string[] = [];
  if (arena) {
    codingParts.push(
      `Coding Arena Score: ${arena.totalScore}/100 | Passed ${arena.solvedCount}/${arena.attemptedCount} problems | Tests ${arena.testsPassedTotal}/${arena.testsTotal} | Highest Difficulty: ${arena.highestDifficultyCleared}`
    );
    if (arena.sessionStatus === 'cancelled_cheating') {
      codingParts.push(`Integrity Violation: ${arena.cancellationReason || 'Terminated early'}`);
    }
    if (arena.attempts?.length) {
      codingParts.push(
        `Attempts: ${arena.attempts
          .slice(0, 4)
          .map(
            (a) =>
              `${a.title} (${a.difficulty}, ${a.domain}): ${a.passedTests}/${a.totalTests} tests, verdict ${a.aiVerdictScore}/100`
          )
          .join(' | ')}`
      );
    }
  } else if (candidate.rounds?.coding?.evaluation?.score !== undefined) {
    codingParts.push(
      `Coding Round Score: ${candidate.rounds.coding.evaluation.score} | Notes: ${candidate.rounds.coding.notes || 'none'}`
    );
  }
  const codingArenaEvidence = codingParts.join('\n').trim();

  // 7. System Design Whiteboard
  const sd = candidate.rounds?.system_design?.whiteboardSummary;
  const sdParts: string[] = [];
  if (sd) {
    sdParts.push(
      `System Design "${sd.promptTitle}": Total ${sd.evaluation.totalScore}/100 (${sd.evaluation.calibratedLevel}) | DataModeling ${sd.evaluation.dataModelingScore}/100, TradeOffs ${sd.evaluation.tradeoffScore}/100`
    );
    sdParts.push(`Verdict: ${sd.evaluation.summaryVerdict.slice(0, 320)}`);
    if (sd.evaluation.bottleneckRisks?.length) {
      sdParts.push(`Bottleneck Risks: ${sd.evaluation.bottleneckRisks.slice(0, 3).join('; ')}`);
    }
  }
  const systemDesignEvidence = sdParts.join('\n').trim();

  // 8. PR Review & Debug Lab
  const pr = candidate.rounds?.pr_review?.summary;
  const prParts: string[] = [];
  if (pr) {
    prParts.push(
      `PR Review ${pr.prNumber} ("${pr.scenarioTitle}"): Total ${pr.evaluation.totalScore}/100 (${pr.evaluation.calibratedLevel}) | Bugs ${pr.evaluation.bugDetectionScore}/100, Security ${pr.evaluation.securityCatchScore}/100, Perf ${pr.evaluation.performanceCatchScore}/100, Patch ${pr.evaluation.patchQualityScore}/100`
    );
    if (pr.aiAssistedMode && typeof pr.evaluation.aiCollaborationScore === 'number') {
      prParts.push(`AI Collaboration Score: ${pr.evaluation.aiCollaborationScore}/100`);
    }
    if (pr.evaluation.missedIssues?.length) {
      prParts.push(`Missed Issues: ${pr.evaluation.missedIssues.slice(0, 4).join('; ')}`);
    }
    prParts.push(`Verdict: ${pr.evaluation.summaryVerdict.slice(0, 300)}`);
  }
  const prReviewEvidence = prParts.join('\n').trim();

  const sourcesAnalyzed: CrossRoundCoverageItem[] = [
    {
      source: 'resume',
      label: 'Resume',
      available: Boolean(resumeEvidence),
      summary: resumeEvidence
        ? `${candidate.experience_years || 'Exp noted'} · ${candidate.extracted_skills?.length || 0} skills`
        : 'No resume parsed',
    },
    {
      source: 'github',
      label: 'GitHub',
      available: Boolean(githubEvidence),
      summary: githubEvidence
        ? `${prof?.recentRepos?.length || 0} repo(s) · ${prof?.claimVerification?.unverifiedResumeSkills?.length || 0} unverified`
        : 'Not inspected',
    },
    {
      source: 'linkedin',
      label: 'LinkedIn',
      available: Boolean(linkedinEvidence),
      summary: linkedinEvidence ? `Inspector: ${prof?.verdict}` : 'Not inspected',
    },
    {
      source: 'screening',
      label: 'Screening',
      available: Boolean(screeningEvidence),
      summary: screeningEvidence
        ? `Match ${candidate.overall_score}%${candidate.ats_score ? ` · ATS ${candidate.ats_score}%` : ''}`
        : 'Pending',
    },
    {
      source: 'live_panel',
      label: 'Live Panel',
      available: Boolean(livePanelEvidence),
      summary: livePanelEvidence
        ? `${reports.length} report(s)${liveContext?.history?.length ? ` + ${liveContext.history.length} live Q&A` : ''}`
        : 'Not completed',
    },
    {
      source: 'coding_arena',
      label: 'Coding Arena',
      available: Boolean(codingArenaEvidence),
      summary: arena
        ? `${arena.totalScore}/100 (${arena.testsPassedTotal}/${arena.testsTotal} tests)`
        : candidate.rounds?.coding?.evaluation?.score !== undefined
          ? `Score ${candidate.rounds.coding.evaluation.score}`
          : 'Not completed',
    },
    {
      source: 'system_design',
      label: 'System Design',
      available: Boolean(systemDesignEvidence),
      summary: sd ? `${sd.evaluation.totalScore}/100 (${sd.evaluation.calibratedLevel})` : 'Not completed',
    },
    {
      source: 'pr_review',
      label: 'PR Review Lab',
      available: Boolean(prReviewEvidence),
      summary: pr ? `${pr.evaluation.totalScore}/100 (${pr.prNumber})` : 'Not completed',
    },
  ];

  return {
    candidateName: candidate.name,
    targetRole: roleLabel,
    resumeEvidence,
    githubEvidence,
    linkedinEvidence,
    screeningEvidence,
    livePanelEvidence,
    codingArenaEvidence,
    systemDesignEvidence,
    prReviewEvidence,
    sourcesAnalyzed,
  };
}

/**
 * Instant, deterministic cross-round contradiction & alignment pre-signals
 * rendered immediately while awaiting (or prior to) the deep Gemini audit.
 */
export function buildInstantCrossRoundSignals(
  candidate: Candidate,
  liveContext?: LiveSessionContext
): CrossRoundFinding[] {
  const findings: CrossRoundFinding[] = [];
  const overallMatch = candidate.overall_score ?? 0;

  // Check unverified GitHub skills vs Resume
  const unverified = candidate.digital_profile_report?.claimVerification?.unverifiedResumeSkills || [];
  if (unverified.length >= 2) {
    findings.push({
      id: 'instant-gh-unverified',
      claimTopic: `Unverified Public Skills (${unverified.slice(0, 3).join(', ')})`,
      severity: unverified.length >= 4 ? 'warning' : 'info',
      status: 'unverified_gap',
      sourceA: 'resume',
      sourceAQuote: `Resume lists: ${unverified.slice(0, 4).join(', ')}`,
      sourceB: 'github',
      sourceBQuote: `GitHub inspection found no matching public repos for these skills.`,
      explanation: 'Listed resume skills lack public code artifacts (may be private/enterprise work).',
      recommendedProbe: `Ask for a concrete production war story or architecture trade-off using ${unverified[0]}.`,
    });
  }

  // Check High Resume Match vs Low Coding Arena Score
  const arena = candidate.rounds?.coding?.arenaSummary;
  if (arena && overallMatch >= 75 && arena.totalScore < 55) {
    findings.push({
      id: 'instant-coding-divergence',
      claimTopic: 'Resume Match vs Coding Arena Execution',
      severity: 'critical',
      status: 'contradiction',
      sourceA: 'resume',
      sourceAQuote: `Screening match score ${overallMatch}% (${candidate.experience_years || 'experience claimed'}).`,
      sourceB: 'coding_arena',
      sourceBQuote: `Scored ${arena.totalScore}/100 (${arena.testsPassedTotal}/${arena.testsTotal} tests passed).`,
      explanation: 'Strong resume screening fit sharply diverges from hands-on coding execution.',
      recommendedProbe: 'Walk through the failing test case live and verify debugging fundamentals.',
    });
  }

  // Check High Resume Match vs Low Live Panel Feedback
  const latestPanel = (candidate.interview_feedback_reports || [])[0];
  if (latestPanel && overallMatch >= 78 && latestPanel.ratings.technicalDepth <= 4.5) {
    findings.push({
      id: 'instant-panel-divergence',
      claimTopic: 'Resume Technical Claims vs Live Panel Depth',
      severity: 'critical',
      status: 'contradiction',
      sourceA: 'resume',
      sourceAQuote: `Overall screening match ${overallMatch}% with claimed skills: ${(candidate.extracted_skills || []).slice(0, 4).join(', ')}.`,
      sourceB: 'live_panel',
      sourceBQuote: `"${latestPanel.roundName}" rated Technical Depth ${latestPanel.ratings.technicalDepth}/10 (${latestPanel.overallRecommendation}).`,
      explanation: 'Technical depth observed in live questioning fell well below resume expectations.',
      recommendedProbe: 'Probe hands-on ownership on their most recent claimed production project.',
    });
  }

  // Check High Resume Match vs Low PR Review / Security Catch
  const pr = candidate.rounds?.pr_review?.summary;
  if (pr && overallMatch >= 75 && pr.evaluation.totalScore < 55) {
    findings.push({
      id: 'instant-pr-divergence',
      claimTopic: 'Engineering Seniority vs PR Debugging Rigor',
      severity: 'warning',
      status: 'contradiction',
      sourceA: 'resume',
      sourceAQuote: `Resume match ${overallMatch}% (${candidate.detected_title || candidate.role}).`,
      sourceB: 'pr_review',
      sourceBQuote: `${pr.prNumber} scored ${pr.evaluation.totalScore}/100 (Security ${pr.evaluation.securityCatchScore}/100).`,
      explanation: 'Candidate missed major planted defects or security issues in the PR review lab.',
      recommendedProbe: 'Ask how they run production code reviews and prioritize P0 security fixes.',
    });
  }

  // Check live session low Q&A turn scores
  const lowLiveTurn = liveContext?.history?.find((h) => h.evaluation.score <= 3);
  if (lowLiveTurn && overallMatch >= 70) {
    findings.push({
      id: 'instant-live-turn',
      claimTopic: `Live Answer Gap: ${lowLiveTurn.question.category}`,
      severity: 'warning',
      status: 'contradiction',
      sourceA: 'resume',
      sourceAQuote: `Resume overall alignment ${overallMatch}%.`,
      sourceB: 'live_panel',
      sourceBQuote: `Scored ${lowLiveTurn.evaluation.score}/10 on "${lowLiveTurn.question.question.slice(0, 90)}"`,
      explanation: 'Weak live response conflicts with expected depth for this candidate profile.',
      recommendedProbe: `Re-ask with a concrete production scenario focused on ${lowLiveTurn.question.category}.`,
    });
  }

  return findings;
}

export async function runCrossRoundConsistencyAuditApi(params: {
  candidate: Candidate;
  targetRole?: string;
  liveContext?: LiveSessionContext;
}): Promise<CrossRoundConsistencyReport> {
  const payload = buildCrossRoundEvidencePayload(
    params.candidate,
    params.targetRole,
    params.liveContext
  );

  const response = await fetch('/api/ai/cross-round-consistency', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    const errData = (await response.json().catch(() => ({}))) as { error?: string };
    throw new Error(errData.error || `Cross-round consistency audit failed (${response.status}).`);
  }

  const data = (await response.json()) as { report?: CrossRoundConsistencyReport };
  if (!data.report) {
    throw new Error('Server returned an empty cross-round consistency report.');
  }
  return data.report;
}
