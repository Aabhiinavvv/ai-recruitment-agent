import type {
  CandidatePanelConsensusState,
  HumanPanelScorecard,
  PanelCompetencyKey,
  PanelConsensusDebriefSummary,
  PanelSeatInvite,
} from '../types';

export const PANEL_COMPETENCIES: Array<{
  key: PanelCompetencyKey;
  label: string;
  hint: string;
}> = [
  { key: 'systemDesign', label: 'System Design', hint: 'Architecture, scale & trade-offs' },
  { key: 'codingExecution', label: 'Coding Execution', hint: 'Correctness, debugging & edge cases' },
  { key: 'technicalDepth', label: 'Technical Depth', hint: 'Fundamentals & production mastery' },
  { key: 'ownershipLeadership', label: 'Ownership & Leadership', hint: 'Autonomy vs team credit & impact' },
  { key: 'communication', label: 'Communication', hint: 'Clarity, structure & collaboration' },
];

export const DEFAULT_PANEL_SEATS: PanelSeatInvite[] = [
  { seatId: 'seat-recruiter', name: 'Recruiter', roleLabel: 'Recruiter' },
  { seatId: 'seat-engineer', name: 'Lead Engineer', roleLabel: 'Engineer' },
  { seatId: 'seat-hm', name: 'Hiring Manager', roleLabel: 'Hiring Manager' },
];

export function createInitialPanelConsensusState(
  companySeats?: PanelSeatInvite[]
): CandidatePanelConsensusState {
  const seats = companySeats && companySeats.length > 0 ? companySeats.slice(0, 6) : DEFAULT_PANEL_SEATS;
  return {
    expectedPanelSize: Math.max(2, seats.length),
    invitedSeats: seats,
    blindModeEnabled: true,
    chairUnlockedAt: null,
    scorecards: [],
    debrief: null,
    finalDecision: null,
    updatedAt: new Date().toISOString(),
  };
}

export interface CompetencyAlignmentRow {
  key: PanelCompetencyKey;
  label: string;
  avg: number;
  min: number;
  max: number;
  spread: number;
  highReviewer: string;
  lowReviewer: string;
  isDisagreement: boolean;
  isSevere: boolean;
}

export interface PanelAlignmentMatrixResult {
  rows: CompetencyAlignmentRow[];
  overallAvg: number;
  disagreementCount: number;
  alignmentPercent: number;
  isSplitRecommendation: boolean;
  hasHireVote: boolean;
  hasNoHireVote: boolean;
  consensusLabel: string;
}

export function computePanelAlignmentMatrix(
  scorecards: HumanPanelScorecard[]
): PanelAlignmentMatrixResult {
  if (scorecards.length === 0) {
    return {
      rows: PANEL_COMPETENCIES.map((c) => ({
        key: c.key,
        label: c.label,
        avg: 0,
        min: 0,
        max: 0,
        spread: 0,
        highReviewer: '',
        lowReviewer: '',
        isDisagreement: false,
        isSevere: false,
      })),
      overallAvg: 0,
      disagreementCount: 0,
      alignmentPercent: 100,
      isSplitRecommendation: false,
      hasHireVote: false,
      hasNoHireVote: false,
      consensusLabel: 'Awaiting Scorecards',
    };
  }

  const rows: CompetencyAlignmentRow[] = PANEL_COMPETENCIES.map((c) => {
    const entries = scorecards.map((s) => ({
      name: s.reviewerName,
      val: Math.max(1, Math.min(5, Number(s.ratings[c.key] || 3))),
    }));
    const sum = entries.reduce((acc, e) => acc + e.val, 0);
    const sorted = [...entries].sort((a, b) => b.val - a.val);
    const max = sorted[0].val;
    const min = sorted[sorted.length - 1].val;
    const spread = max - min;
    return {
      key: c.key,
      label: c.label,
      avg: Number((sum / entries.length).toFixed(1)),
      min,
      max,
      spread,
      highReviewer: sorted[0].name,
      lowReviewer: sorted[sorted.length - 1].name,
      isDisagreement: spread >= 2,
      isSevere: spread >= 3,
    };
  });

  const overallAvg = Number(
    (rows.reduce((acc, r) => acc + r.avg, 0) / Math.max(1, rows.length)).toFixed(1)
  );
  const disagreementCount = rows.filter((r) => r.isDisagreement).length;
  const maxPossibleSpread = rows.length * 4;
  const totalSpread = rows.reduce((acc, r) => acc + r.spread, 0);
  const alignmentPercent =
    scorecards.length === 1
      ? 100
      : Math.max(0, Math.min(100, Math.round((1 - totalSpread / maxPossibleSpread) * 100)));

  const hasHireVote = scorecards.some(
    (s) => s.recommendation === 'Strong Hire' || s.recommendation === 'Hire'
  );
  const hasNoHireVote = scorecards.some((s) => s.recommendation === 'No Hire');
  const isSplitRecommendation = hasHireVote && hasNoHireVote;

  let consensusLabel = 'Aligned';
  if (scorecards.length === 1) {
    consensusLabel = '1st Scorecard Logged';
  } else if (isSplitRecommendation) {
    consensusLabel = 'Split Vote (Hire vs No Hire)';
  } else if (disagreementCount >= 2) {
    consensusLabel = 'High Score Divergence';
  } else if (disagreementCount === 1) {
    consensusLabel = '1 Competency Gap';
  } else if (scorecards.every((s) => s.recommendation === 'Strong Hire' || s.recommendation === 'Hire')) {
    consensusLabel = 'Unanimous Hire';
  } else if (scorecards.every((s) => s.recommendation === 'No Hire')) {
    consensusLabel = 'Unanimous No Hire';
  } else {
    consensusLabel = 'Lean / Calibrated';
  }

  return {
    rows,
    overallAvg,
    disagreementCount,
    alignmentPercent,
    isSplitRecommendation,
    hasHireVote,
    hasNoHireVote,
    consensusLabel,
  };
}

export async function requestPanelDebriefApi(params: {
  candidateName: string;
  targetRole: string;
  scorecards: HumanPanelScorecard[];
}): Promise<PanelConsensusDebriefSummary> {
  const response = await fetch('/api/ai/panel-consensus/debrief', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });

  if (!response.ok) {
    const errData = (await response.json().catch(() => ({}))) as { error?: string };
    throw new Error(errData.error || `Failed to generate debrief agenda (${response.status}).`);
  }

  const data = (await response.json()) as { debrief?: PanelConsensusDebriefSummary };
  if (!data.debrief) {
    throw new Error('Server returned an empty debrief agenda.');
  }
  return data.debrief;
}
