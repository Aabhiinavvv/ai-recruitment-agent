import type {
  CandidateComparisonSnapshot,
  DebriefFollowUpEmailResult,
  SideBySideComparisonReport,
} from './geminiDebriefFollowUpAgent';

import {
  buildAgentCacheKey,
  getCachedAgentOutput,
  setCachedAgentOutput,
} from './agentResponseCache';

export type {
  CandidateComparisonSnapshot,
  DebriefFollowUpEmailResult,
  SideBySideComparisonReport,
} from './geminiDebriefFollowUpAgent';

export async function requestFollowUpEmailAgent(payload: {
  candidateName: string;
  companyName: string;
  targetRole: string;
  roundLabel: string;
  intent: 'auto' | 'pass_invite' | 'constructive_rejection';
  recommendedOutcome: string;
  compositeScore: number;
  calibratedLevel: string;
  keyStrengths: string[];
  areasToProbeOrRisks: string[];
  recommendedNextSteps: string[];
  recruiterName?: string;
}): Promise<DebriefFollowUpEmailResult> {
  const cacheKey = buildAgentCacheKey('followup_email', payload);
  const cached = getCachedAgentOutput<DebriefFollowUpEmailResult>(cacheKey);
  if (cached) {
    return cached;
  }

  const res = await fetch('/api/ai/debrief-followup-agent/email', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  const data = (await res.json().catch(() => ({}))) as Partial<DebriefFollowUpEmailResult> & {
    error?: string;
  };
  if (!res.ok || !data.body || !data.subject) {
    throw new Error(data.error || 'Follow-Up Email Agent request failed.');
  }
  const result = data as DebriefFollowUpEmailResult;
  setCachedAgentOutput(cacheKey, result);
  return result;
}

export async function requestSideBySideComparisonAgent(payload: {
  targetRole: string;
  companyName: string;
  candidates: CandidateComparisonSnapshot[];
}): Promise<SideBySideComparisonReport> {
  const cacheKey = buildAgentCacheKey('cohort_comparison', payload);
  const cached = getCachedAgentOutput<SideBySideComparisonReport>(cacheKey);
  if (cached) {
    return cached;
  }

  const res = await fetch('/api/ai/debrief-followup-agent/compare', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  const data = (await res.json().catch(() => ({}))) as Partial<SideBySideComparisonReport> & {
    error?: string;
  };
  if (!res.ok || !data.executiveSummary) {
    throw new Error(data.error || 'Side-by-Side Comparison Agent request failed.');
  }
  const result = data as SideBySideComparisonReport;
  setCachedAgentOutput(cacheKey, result);
  return result;
}

export function buildFallbackFollowUpEmail(params: {
  candidateName: string;
  companyName: string;
  targetRole: string;
  roundLabel: string;
  intent: 'auto' | 'pass_invite' | 'constructive_rejection';
  recommendedOutcome: string;
  keyStrengths: string[];
  areasToProbeOrRisks: string[];
  recommendedNextSteps: string[];
  recruiterName?: string;
}): DebriefFollowUpEmailResult {
  const firstName = params.candidateName.split(' ')[0] || 'there';
  const category: 'pass_invite' | 'constructive_rejection' =
    params.intent !== 'auto'
      ? params.intent
      : params.recommendedOutcome.includes('No Hire')
        ? 'constructive_rejection'
        : 'pass_invite';

  const strengthLine =
    params.keyStrengths[0] ||
    'your clear walkthrough of engineering trade-offs during the session';
  const growthLine =
    params.areasToProbeOrRisks[0] ||
    'deeper production edge-case handling under scale constraints';

  if (category === 'pass_invite') {
    const nextStep =
      params.recommendedNextSteps[0] ||
      'scheduling your next-stage technical debrief with our hiring panel';
    return {
      decisionCategory: 'pass_invite',
      subject: `Next Steps for ${params.targetRole} at ${params.companyName}`,
      body: [
        `Hi ${firstName},`,
        '',
        `Thank you again for taking the time to complete your ${params.roundLabel} for the ${params.targetRole} role at ${params.companyName}. Our panel especially appreciated ${strengthLine.charAt(0).toLowerCase() + strengthLine.slice(1)}.`,
        '',
        `We are excited to move forward with next steps: ${nextStep}. Please reply with a few time windows that work best for you over the coming week, and we will lock in the calendar invite right away.`,
        '',
        `Warm regards,`,
        `${params.recruiterName || 'Hiring Team'}`,
        `${params.companyName}`,
      ].join('\n'),
      toneSummary: 'Encouraging, specific next-round invitation',
      agentRationale: `Fallback Follow-Up Agent selected advancement invite matching verdict "${params.recommendedOutcome}".`,
      suggestedNextStepTag: 'Advance to Next Round',
      engine: 'Local Deterministic Follow-Up Agent',
      generatedAt: new Date().toISOString(),
    };
  }

  return {
    decisionCategory: 'constructive_rejection',
    subject: `Update & Feedback on Your ${params.targetRole} Interview at ${params.companyName}`,
    body: [
      `Hi ${firstName},`,
      '',
      `Thank you very much for interviewing with our team at ${params.companyName} for the ${params.targetRole} position.`,
      '',
      `We appreciated your engagement during the ${params.roundLabel}, particularly ${strengthLine.charAt(0).toLowerCase() + strengthLine.slice(1)}. After reviewing alignment with our current team priorities, we will not be moving forward with this specific opening at this time.`,
      '',
      `As constructive feedback from the session, focusing further on ${growthLine.charAt(0).toLowerCase() + growthLine.slice(1)} would strengthen future system discussions for similar senior tracks.`,
      '',
      `With your permission, we would love to keep your profile in our talent network for upcoming roles that match your strengths.`,
      '',
      `Best wishes,`,
      `${params.recruiterName || 'Talent Acquisition Team'}`,
      `${params.companyName}`,
    ].join('\n'),
    toneSummary: 'Respectful, constructive feedback & talent pool close',
    agentRationale: `Fallback Follow-Up Agent drafted constructive feedback email matching "${params.recommendedOutcome}".`,
    suggestedNextStepTag: 'Constructive Close + Talent Pool',
    engine: 'Local Deterministic Follow-Up Agent',
    generatedAt: new Date().toISOString(),
  };
}

export function buildFallbackComparisonReport(params: {
  candidates: CandidateComparisonSnapshot[];
}): SideBySideComparisonReport {
  const sorted = [...params.candidates].sort((a, b) => b.compositeScore - a.compositeScore);
  const top = sorted[0];
  const second = sorted[1];

  const pickWinner = (
    dimLabel: string,
    selector: (c: CandidateComparisonSnapshot) => number
  ) => {
    const ordered = [...sorted].sort((a, b) => selector(b) - selector(a));
    const leader = ordered[0];
    const runnerUp = ordered[1];
    const diff = runnerUp ? Number((selector(leader) - selector(runnerUp)).toFixed(1)) : 0;
    return {
      dimension: dimLabel,
      winnerName: leader.candidateName,
      marginNote:
        diff > 0
          ? `Leads ${runnerUp.candidateName} by +${diff} pts (${selector(leader).toFixed(1)}/10)`
          : `Tied at ${selector(leader).toFixed(1)}/10`,
    };
  };

  return {
    topRecommendedCandidateId: top.candidateId,
    topRecommendedCandidateName: top.candidateName,
    executiveSummary: second
      ? `${top.candidateName} leads this cohort at ${top.compositeScore}/100 (${top.recommendedOutcome}), ahead of ${second.candidateName} (${second.compositeScore}/100) with strong overall competency balance and ${top.integrityTrustIndex}% integrity verification.`
      : `${top.candidateName} leads at ${top.compositeScore}/100 (${top.recommendedOutcome}).`,
    rankedCandidates: sorted.map((c, idx) => ({
      candidateId: c.candidateId,
      candidateName: c.candidateName,
      rank: idx + 1,
      compositeScore: c.compositeScore,
      verdictBadge: c.recommendedOutcome,
      keyAdvantage: c.keyStrengths[0] || `Scored ${c.compositeScore}/100 (${c.calibratedLevel})`,
      primaryRisk: c.areasToProbeOrRisks[0] || 'No major blocking risk flagged',
    })),
    dimensionWinners: [
      pickWinner('Technical Depth', (c) => c.ratings.technicalDepth),
      pickWinner('System Architecture', (c) => c.ratings.systemArchitecture),
      pickWinner('Communication & Clarity', (c) => c.ratings.communicationClarity),
      pickWinner('Problem Solving Speed', (c) => c.ratings.problemSolvingSpeed),
    ],
    tieBreakerQuestions: [
      second
        ? `Ask references to contrast ${top.candidateName}'s end-to-end production ownership vs ${second.candidateName}'s domain specialization.`
        : `Verify production ownership scope during final hiring manager debrief.`,
      `Probe remaining gap areas noted in auto-captured notes before extending formal offer.`,
    ],
    engine: 'Local Deterministic Comparison Agent',
    generatedAt: new Date().toISOString(),
  };
}
