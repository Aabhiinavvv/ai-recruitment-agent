import type {
  Candidate,
  CodingArenaSummary,
  CodingDifficulty,
  CodingProblemAttemptRecord,
  CodingProblemDomain,
  CodingProctorViolationEvent,
  ProctorViolationType,
} from '../types';

export const DIFFICULTY_LEVEL_MAP: Record<CodingDifficulty, 1 | 2 | 3 | 4> = {
  Easy: 1,
  Medium: 2,
  Hard: 3,
  Expert: 4,
};

export const DIFFICULTY_WEIGHT_POINTS: Record<CodingDifficulty, number> = {
  Easy: 100,
  Medium: 200,
  Hard: 350,
  Expert: 500,
};

export function difficultyRankValue(diff?: CodingDifficulty | 'None' | null): number {
  if (!diff || diff === 'None') return 0;
  return DIFFICULTY_LEVEL_MAP[diff] || 0;
}

export function detectInterviewCodingDomain(
  roleTitle?: string | null,
  requirements?: string | null,
  skills?: string[] | null
): { domain: CodingProblemDomain; domainLabel: string } {
  const haystack = `${roleTitle || ''} ${requirements || ''} ${(skills || []).join(' ')}`.toLowerCase();

  if (
    /\b(data\s+scien\w*|data\s+analyst\w*|statistic\w*|analytic\w*|bi\s+analyst|quantitative|pandas|numpy|regression|a\/b\s+test\w*|hypothesis|econometric\w*|decision\s+scien\w*)\b/.test(
      haystack
    )
  ) {
    return {
      domain: 'data_science',
      domainLabel: 'Data Science & Statistical Modeling',
    };
  }

  if (
    /\b(machine\s+learning|ml\s+engineer\w*|deep\s+learning|llm\w*|nlp|ai\s+engineer\w*|pytorch|tensorflow|transformer\w*|computer\s+vision|mlops)\b/.test(
      haystack
    )
  ) {
    return {
      domain: 'ml_ai',
      domainLabel: 'Machine Learning & AI Engineering',
    };
  }

  if (
    /\b(frontend|front-end|react|vue|angular|ui\s+engineer\w*|web\s+engineer\w*|typescript\s+ui|css|dom|next\.js)\b/.test(
      haystack
    )
  ) {
    return {
      domain: 'frontend_ui',
      domainLabel: 'Frontend & Interactive Systems',
    };
  }

  if (
    /\b(backend|back-end|distributed|systems\s+engineer\w*|infrastructure|platform|devops|sre|microservices|api\s+engineer\w*|database|kubernetes|cloud\s+engineer\w*)\b/.test(
      haystack
    )
  ) {
    return {
      domain: 'backend_systems',
      domainLabel: 'Backend & Distributed Systems',
    };
  }

  return {
    domain: 'algorithms',
    domainLabel: 'Software Engineering & Algorithms',
  };
}

export function calculateAttemptPoints(params: {
  difficulty: CodingDifficulty;
  solved: boolean;
  passedTests: number;
  totalTests: number;
  elapsedSec: number;
  timeLimitSec: number;
}): number {
  const basePoints = DIFFICULTY_WEIGHT_POINTS[params.difficulty] || 100;
  const passRatio =
    params.totalTests > 0 ? Math.max(0, Math.min(1, params.passedTests / params.totalTests)) : 0;

  if (!params.solved) {
    // Partial credit for test cases passed even before full escalation
    return Math.round(basePoints * 0.35 * passRatio);
  }

  const safeLimit = Math.max(60, params.timeLimitSec);
  const speedRatio = Math.max(0, Math.min(1, (safeLimit - params.elapsedSec) / safeLimit));
  const speedBonus = Math.round(basePoints * 0.3 * speedRatio);
  return basePoints + speedBonus;
}

export function buildCodingArenaSummary(params: {
  sessionStatus: 'completed' | 'cancelled_cheating';
  cancellationReason?: string;
  violationType?: ProctorViolationType;
  violatingEvidence?: string;
  domain: CodingProblemDomain;
  domainLabel: string;
  attempts: CodingProblemAttemptRecord[];
  violationEvents: CodingProctorViolationEvent[];
  totalDurationSec: number;
  integrityTrustIndex: number;
}): CodingArenaSummary {
  const attempts = params.attempts;
  const solvedAttempts = attempts.filter((a) => a.solved);
  const isCancelled = params.sessionStatus === 'cancelled_cheating';

  let highestCleared: CodingDifficulty | 'None' = 'None';
  for (const att of solvedAttempts) {
    if (difficultyRankValue(att.difficulty) > difficultyRankValue(highestCleared)) {
      highestCleared = att.difficulty;
    }
  }

  const testsPassedTotal = attempts.reduce((acc, a) => acc + a.passedTests, 0);
  const testsTotal = attempts.reduce((acc, a) => acc + a.totalTests, 0);
  const averageTimePerProblemSec =
    attempts.length > 0
      ? Math.round(attempts.reduce((acc, a) => acc + a.elapsedSec, 0) / attempts.length)
      : 0;

  const rawPoints = isCancelled
    ? 0
    : attempts.reduce((acc, a) => acc + (a.pointsAwarded || 0), 0);

  let totalScore = 0;
  if (!isCancelled && attempts.length > 0) {
    const passRateScore = testsTotal > 0 ? (testsPassedTotal / testsTotal) * 45 : 0;
    const difficultyProgressionScore = difficultyRankValue(highestCleared) * 11; // up to 44
    const avgAiScore =
      attempts.reduce((acc, a) => acc + (a.aiVerdictScore || 5), 0) / attempts.length;
    const aiQualityComponent = Math.min(15, (avgAiScore / 10) * 15);
    const trustFactor = Math.max(0.75, Math.min(1, params.integrityTrustIndex / 100));
    totalScore = Math.max(
      10,
      Math.min(100, Math.round((passRateScore + difficultyProgressionScore + aiQualityComponent) * trustFactor))
    );
  }

  return {
    sessionStatus: params.sessionStatus,
    cancellationReason: params.cancellationReason,
    violationType: params.violationType,
    violatingEvidence: params.violatingEvidence,
    domain: params.domain,
    domainLabel: params.domainLabel,
    totalScore,
    arenaPoints: rawPoints,
    highestDifficultyCleared: highestCleared,
    solvedCount: solvedAttempts.length,
    attemptedCount: attempts.length,
    testsPassedTotal,
    testsTotal,
    averageTimePerProblemSec,
    totalDurationSec: Math.max(1, Math.round(params.totalDurationSec)),
    integrityTrustIndex: isCancelled ? 0 : Math.max(0, Math.min(100, params.integrityTrustIndex)),
    integrityViolationsCount: params.violationEvents.length,
    violationEvents: params.violationEvents,
    attempts,
    completedAt: new Date().toISOString(),
  };
}

export interface RankedCodingCandidate {
  rank: number | null; // null if not yet evaluated in coding arena
  candidateId: string;
  candidateName: string;
  role: string;
  domainLabel: string;
  status: 'verified' | 'cancelled_cheating' | 'legacy_coding' | 'pending';
  cancellationReason?: string;
  violationType?: ProctorViolationType;
  totalScore: number; // 0..100
  arenaPoints: number;
  solvedCount: number;
  attemptedCount: number;
  highestDifficultyCleared: CodingDifficulty | 'None';
  testsPassedTotal: number;
  testsTotal: number;
  testPassRatePercent: number;
  averageTimePerProblemSec: number;
  integrityTrustIndex: number;
  completedAt?: string;
  attempts: CodingProblemAttemptRecord[];
  systemDesignScore?: number | null;
  systemDesignLevel?: string | null;
  systemDesignNodeCount?: number;
}

export function rankCandidatesByCodingRound(
  candidates: Candidate[],
  defaultRoleTitle?: string | null
): RankedCodingCandidate[] {
  const rows: RankedCodingCandidate[] = candidates.map((c) => {
    const arena = c.rounds?.coding?.arenaSummary;
    const legacyEval = c.rounds?.coding?.evaluation;
    const sysDesign = c.rounds?.system_design?.whiteboardSummary;
    const systemDesignScore = sysDesign?.evaluation ? sysDesign.evaluation.totalScore : null;
    const systemDesignLevel = sysDesign?.evaluation ? sysDesign.evaluation.calibratedLevel : null;
    const systemDesignNodeCount = sysDesign?.nodes ? sysDesign.nodes.length : 0;
    const detected = detectInterviewCodingDomain(
      c.detected_title || c.role || defaultRoleTitle,
      undefined,
      c.extracted_skills
    );

    if (arena) {
      const isCancelled = arena.sessionStatus === 'cancelled_cheating';
      const passRate =
        arena.testsTotal > 0 ? Math.round((arena.testsPassedTotal / arena.testsTotal) * 100) : 0;

      return {
        rank: null,
        candidateId: c.candidate_id,
        candidateName: c.name,
        role: c.detected_title || c.role,
        domainLabel: arena.domainLabel || detected.domainLabel,
        status: isCancelled ? 'cancelled_cheating' : 'verified',
        cancellationReason: arena.cancellationReason,
        violationType: arena.violationType,
        totalScore: isCancelled ? 0 : arena.totalScore,
        arenaPoints: isCancelled ? 0 : arena.arenaPoints,
        solvedCount: arena.solvedCount,
        attemptedCount: arena.attemptedCount,
        highestDifficultyCleared: arena.highestDifficultyCleared,
        testsPassedTotal: arena.testsPassedTotal,
        testsTotal: arena.testsTotal,
        testPassRatePercent: passRate,
        averageTimePerProblemSec: arena.averageTimePerProblemSec,
        integrityTrustIndex: isCancelled ? 0 : arena.integrityTrustIndex,
        completedAt: arena.completedAt,
        attempts: arena.attempts || [],
        systemDesignScore,
        systemDesignLevel,
        systemDesignNodeCount,
      };
    }

    if (legacyEval && typeof legacyEval.score === 'number') {
      return {
        rank: null,
        candidateId: c.candidate_id,
        candidateName: c.name,
        role: c.detected_title || c.role,
        domainLabel: detected.domainLabel,
        status: 'legacy_coding',
        totalScore: Math.max(0, Math.min(100, Math.round(legacyEval.score))),
        arenaPoints: Math.round(legacyEval.score * 2),
        solvedCount: legacyEval.score >= 70 ? 1 : 0,
        attemptedCount: 1,
        highestDifficultyCleared: legacyEval.score >= 85 ? 'Medium' : legacyEval.score >= 65 ? 'Easy' : 'None',
        testsPassedTotal: legacyEval.score >= 70 ? 1 : 0,
        testsTotal: 1,
        testPassRatePercent: legacyEval.score >= 70 ? 100 : 0,
        averageTimePerProblemSec: 0,
        integrityTrustIndex: 96,
        attempts: [],
        systemDesignScore,
        systemDesignLevel,
        systemDesignNodeCount,
      };
    }

    return {
      rank: null,
      candidateId: c.candidate_id,
      candidateName: c.name,
      role: c.detected_title || c.role,
      domainLabel: detected.domainLabel,
      status: 'pending',
      totalScore: 0,
      arenaPoints: 0,
      solvedCount: 0,
      attemptedCount: 0,
      highestDifficultyCleared: 'None',
      testsPassedTotal: 0,
      testsTotal: 0,
      testPassRatePercent: 0,
      averageTimePerProblemSec: 0,
      integrityTrustIndex: 100,
      attempts: [],
      systemDesignScore,
      systemDesignLevel,
      systemDesignNodeCount,
    };
  });

  const statusOrder: Record<RankedCodingCandidate['status'], number> = {
    verified: 3,
    legacy_coding: 2,
    pending: 1,
    cancelled_cheating: 0,
  };

  rows.sort((a, b) => {
    const statusDiff = statusOrder[b.status] - statusOrder[a.status];
    if (statusDiff !== 0) return statusDiff;

    if (a.status === 'verified' || a.status === 'legacy_coding') {
      if (b.arenaPoints !== a.arenaPoints) return b.arenaPoints - a.arenaPoints;
      if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
      const diffRankB = difficultyRankValue(b.highestDifficultyCleared);
      const diffRankA = difficultyRankValue(a.highestDifficultyCleared);
      if (diffRankB !== diffRankA) return diffRankB - diffRankA;
      if (b.solvedCount !== a.solvedCount) return b.solvedCount - a.solvedCount;
      if (b.testPassRatePercent !== a.testPassRatePercent) {
        return b.testPassRatePercent - a.testPassRatePercent;
      }
      if (a.averageTimePerProblemSec > 0 && b.averageTimePerProblemSec > 0) {
        return a.averageTimePerProblemSec - b.averageTimePerProblemSec;
      }
    }

    return a.candidateName.localeCompare(b.candidateName);
  });

  let nextRank = 1;
  return rows.map((row) => {
    if (row.status === 'verified' || row.status === 'legacy_coding') {
      return { ...row, rank: nextRank++ };
    }
    return row;
  });
}
