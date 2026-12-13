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

export const DOMAIN_DISPLAY_LABELS: Record<CodingProblemDomain, string> = {
  ml_ai: 'Machine Learning & AI Engineering',
  data_science: 'Data Science & Statistical Modeling',
  backend_systems: 'Backend & Distributed Systems',
  frontend_ui: 'Frontend & Interactive Systems',
  algorithms: 'Software Engineering & Algorithms',
};

export const DOMAIN_DEFAULT_ROLE_TITLES: Record<CodingProblemDomain, string> = {
  ml_ai: 'AI / Machine Learning Engineer',
  data_science: 'Data Scientist',
  backend_systems: 'Backend & Distributed Systems Engineer',
  frontend_ui: 'Frontend Engineer',
  algorithms: 'Software Engineer',
};

interface DomainPatternSpec {
  term: string;
  regex: RegExp;
  weight?: number;
}

const DOMAIN_LEXICONS: Record<CodingProblemDomain, DomainPatternSpec[]> = {
  ml_ai: [
    { term: 'Machine Learning', regex: /\b(machine\s+learning|ml\s+engineer\w*)\b/i, weight: 2.2 },
    { term: 'AI Engineering', regex: /\b(ai\s+engineer\w*|artificial\s+intelligence|generative\s+ai|genai)\b/i, weight: 2.2 },
    { term: 'Deep Learning', regex: /\b(deep\s+learning|neural\s+network\w*)\b/i, weight: 1.8 },
    { term: 'LLM', regex: /\b(llms?|large\s+language\s+models?|foundation\s+models?)\b/i, weight: 2.2 },
    { term: 'RAG', regex: /\b(rag|retrieval[- ]augmented|vector\s+(?:db|database|search|store))\b/i, weight: 2.2 },
    { term: 'PyTorch', regex: /\bpytorch\b/i, weight: 2.0 },
    { term: 'TensorFlow', regex: /\btensorflow|keras\b/i, weight: 1.8 },
    { term: 'Transformers', regex: /\b(transformers?|hugging\s*face|huggingface|bert|gpt)\b/i, weight: 1.8 },
    { term: 'LangChain', regex: /\b(langchain|llamaindex|langgraph|agentic\s+workflows?)\b/i, weight: 1.8 },
    { term: 'Embeddings', regex: /\b(embeddings?|pinecone|qdrant|weaviate|chroma|faiss|fine[- ]?tuning|lora|rlhf|vllm)\b/i, weight: 1.8 },
    { term: 'NLP', regex: /\b(nlp|natural\s+language|tokeniz\w*)\b/i, weight: 1.6 },
    { term: 'Computer Vision', regex: /\b(computer\s+vision|opencv|yolo|diffusion)\b/i, weight: 1.6 },
    { term: 'MLOps', regex: /\bmlops\b/i, weight: 1.5 },
  ],
  data_science: [
    { term: 'Data Science', regex: /\b(data\s+scien\w*|decision\s+scien\w*)\b/i, weight: 2.4 },
    { term: 'Data Analytics', regex: /\b(data\s+analyst\w*|bi\s+analyst|analytics\s+engineer\w*)\b/i, weight: 2.0 },
    { term: 'Statistical Modeling', regex: /\b(statistical\s+(?:analysis|modeling)|statistics|econometric\w*|quantitative)\b/i, weight: 2.0 },
    { term: 'Pandas / NumPy', regex: /\b(pandas|numpy|scipy|statsmodels)\b/i, weight: 2.0 },
    { term: 'Scikit-Learn / XGBoost', regex: /\b(scikit[- ]?learn|sklearn|xgboost|lightgbm|catboost)\b/i, weight: 1.8 },
    { term: 'A/B Testing', regex: /\b(a\/b\s+test\w*|ab\s+test\w*|hypothesis\s+test\w*|experimentation)\b/i, weight: 2.0 },
    { term: 'Regression / Forecasting', regex: /\b(linear\s+regression|logistic\s+regression|time\s+series|forecasting|roc[- ]?auc|churn\s+model\w*)\b/i, weight: 1.8 },
    { term: 'BI & Warehousing', regex: /\b(tableau|power\s+bi|looker|snowflake|bigquery|exploratory\s+data)\b/i, weight: 1.5 },
  ],
  backend_systems: [
    { term: 'Backend Engineering', regex: /\b(back[- ]?end(?:\s+engineer\w*|\s+developer)?|server[- ]?side)\b/i, weight: 2.4 },
    { term: 'Distributed Systems', regex: /\b(distributed\s+systems?|systems\s+engineer\w*|platform\s+engineer\w*|infrastructure\s+engineer\w*)\b/i, weight: 2.2 },
    { term: 'Microservices', regex: /\b(microservices?|service\s+mesh|event[- ]driven)\b/i, weight: 2.0 },
    { term: 'Node.js / Express', regex: /\b(node\.?js|express\.?js|nestjs|fastify)\b/i, weight: 1.8 },
    { term: 'Python API (FastAPI/Django)', regex: /\b(fastapi|django|flask|celery)\b/i, weight: 1.8 },
    { term: 'Go / Rust / Java / Spring', regex: /\b(golang|\bgo\b|spring\s+boot|rust|jvm|kotlin\s+backend)\b/i, weight: 1.8 },
    { term: 'PostgreSQL / SQL DB', regex: /\b(postgres(?:ql)?|mysql|cockroachdb|relational\s+database|indexing|connection\s+pool\w*)\b/i, weight: 1.7 },
    { term: 'Redis / Caching', regex: /\b(redis|memcached|rate\s+limit\w*|consistent\s+hash\w*)\b/i, weight: 1.8 },
    { term: 'Kafka / Queues', regex: /\b(kafka|rabbitmq|pulsar|sqs|message\s+queue\w*)\b/i, weight: 1.8 },
    { term: 'REST / gRPC / GraphQL', regex: /\b(grpc|rest\s+api\w*|restful|graphql|api\s+gateway)\b/i, weight: 1.6 },
    { term: 'Kubernetes / Docker / SRE', regex: /\b(kubernetes|k8s|docker|terraform|devops|sre|site\s+reliability)\b/i, weight: 1.6 },
  ],
  frontend_ui: [
    { term: 'Frontend Engineering', regex: /\b(front[- ]?end(?:\s+engineer\w*|\s+developer)?|ui\s+engineer\w*|web\s+engineer\w*)\b/i, weight: 2.4 },
    { term: 'React / Next.js', regex: /\b(react(?:\.js)?|next\.?js)\b/i, weight: 2.0 },
    { term: 'Vue / Angular / Svelte', regex: /\b(vue(?:\.js)?|angular|svelte|nuxt)\b/i, weight: 1.9 },
    { term: 'CSS / Tailwind / DOM', regex: /\b(tailwind(?:\s+css)?|css3?|sass|scss|dom\s+manipulation|virtual\s+dom|html5?)\b/i, weight: 1.7 },
    { term: 'State & Browser Perf', regex: /\b(redux|zustand|web\s+vitals|accessibility|a11y|responsive\s+ui|design\s+systems?)\b/i, weight: 1.6 },
  ],
  algorithms: [
    { term: 'Algorithms & Data Structures', regex: /\b(algorithms?|data\s+structures?|dynamic\s+programming|graph\s+traversal|competitive\s+programming)\b/i, weight: 1.6 },
    { term: 'Software Engineering', regex: /\b(software\s+development\s+engineer|sde|full[- ]?stack\s+engineer\w*)\b/i, weight: 1.2 },
  ],
};

export interface AdaptiveCodingDomainProfile {
  domain: CodingProblemDomain;
  domainLabel: string;
  adaptationSource: 'resume_stack' | 'job_brief' | 'hybrid' | 'manual_override';
  matchedStackTags: string[];
  effectiveFocusRole: string;
  adaptationReason: string;
  domainScores: Record<CodingProblemDomain, number>;
}

const DOMAIN_ORDER: CodingProblemDomain[] = [
  'ml_ai',
  'data_science',
  'backend_systems',
  'frontend_ui',
  'algorithms',
];

function accumulateTextDomainScores(
  text: string | null | undefined,
  baseWeight: number,
  scores: Record<CodingProblemDomain, number>,
  matchedTags: Record<CodingProblemDomain, Set<string>>,
  seenTermsPerDomain: Record<CodingProblemDomain, Set<string>>
): void {
  const clean = (text || '').trim();
  if (!clean) return;
  for (const domain of DOMAIN_ORDER) {
    for (const spec of DOMAIN_LEXICONS[domain]) {
      if (spec.regex.test(clean)) {
        if (!seenTermsPerDomain[domain].has(spec.term)) {
          seenTermsPerDomain[domain].add(spec.term);
          scores[domain] += baseWeight * (spec.weight ?? 1);
        }
        matchedTags[domain].add(spec.term);
      }
    }
  }
}

export function detectCandidateAdaptiveDomain(input: {
  detectedTitle?: string | null;
  role?: string | null;
  extractedSkills?: string[] | null;
  skillScores?: Record<string, number> | null;
  resumeText?: string | null;
  workHighlights?: string[] | string | null;
  briefTitle?: string | null;
  briefRequirements?: string | null;
  preferredDomain?: CodingProblemDomain | null;
}): AdaptiveCodingDomainProfile {
  const candScores: Record<CodingProblemDomain, number> = {
    ml_ai: 0,
    data_science: 0,
    backend_systems: 0,
    frontend_ui: 0,
    algorithms: 0,
  };
  const briefScores: Record<CodingProblemDomain, number> = {
    ml_ai: 0,
    data_science: 0,
    backend_systems: 0,
    frontend_ui: 0,
    algorithms: 0,
  };
  const candTags: Record<CodingProblemDomain, Set<string>> = {
    ml_ai: new Set(),
    data_science: new Set(),
    backend_systems: new Set(),
    frontend_ui: new Set(),
    algorithms: new Set(),
  };
  const seenCand: Record<CodingProblemDomain, Set<string>> = {
    ml_ai: new Set(),
    data_science: new Set(),
    backend_systems: new Set(),
    frontend_ui: new Set(),
    algorithms: new Set(),
  };
  const briefTags: Record<CodingProblemDomain, Set<string>> = {
    ml_ai: new Set(),
    data_science: new Set(),
    backend_systems: new Set(),
    frontend_ui: new Set(),
    algorithms: new Set(),
  };
  const seenBrief: Record<CodingProblemDomain, Set<string>> = {
    ml_ai: new Set(),
    data_science: new Set(),
    backend_systems: new Set(),
    frontend_ui: new Set(),
    algorithms: new Set(),
  };

  // 1. Candidate's own resume title carries highest signal
  accumulateTextDomainScores(input.detectedTitle, 14, candScores, candTags, seenCand);
  if (
    input.role &&
    (!input.briefTitle || input.role.trim().toLowerCase() !== input.briefTitle.trim().toLowerCase())
  ) {
    accumulateTextDomainScores(input.role, 8, candScores, candTags, seenCand);
  }

  // 2. Candidate's extracted skills & scored verified skills (score >= 6)
  const mergedSkills = Array.from(
    new Set([
      ...(input.extractedSkills || []),
      ...Object.entries(input.skillScores || {})
        .filter(([, score]) => typeof score === 'number' && score >= 6)
        .map(([skill]) => skill),
    ])
  );
  for (const skill of mergedSkills) {
    for (const domain of DOMAIN_ORDER) {
      for (const spec of DOMAIN_LEXICONS[domain]) {
        if (spec.regex.test(skill)) {
          candScores[domain] += 6 * (spec.weight ?? 1);
          candTags[domain].add(skill);
          break;
        }
      }
    }
  }

  // 3. Candidate's raw uploaded resume text & work highlights
  const highlightsText = Array.isArray(input.workHighlights)
    ? input.workHighlights.join(' ')
    : input.workHighlights || '';
  accumulateTextDomainScores(input.resumeText, 4, candScores, candTags, seenCand);
  accumulateTextDomainScores(highlightsText, 3, candScores, candTags, seenCand);

  // 4. Job Brief signals (strong only when candidate has no uploaded resume stack)
  accumulateTextDomainScores(input.briefTitle, 10, briefScores, briefTags, seenBrief);
  accumulateTextDomainScores(input.briefRequirements, 4, briefScores, briefTags, seenBrief);

  const candidateTotal = DOMAIN_ORDER.reduce((acc, d) => acc + candScores[d], 0);
  const combinedScores: Record<CodingProblemDomain, number> = {
    ml_ai: 0,
    data_science: 0,
    backend_systems: 0,
    frontend_ui: 0,
    algorithms: 0,
  };

  for (const d of DOMAIN_ORDER) {
    combinedScores[d] =
      candidateTotal > 0
        ? Math.round((candScores[d] + Math.min(3, briefScores[d] * 0.25)) * 10) / 10
        : Math.round(briefScores[d] * 10) / 10;
  }

  if (input.preferredDomain && DOMAIN_DISPLAY_LABELS[input.preferredDomain]) {
    const manualTags = Array.from(
      new Set([
        ...Array.from(candTags[input.preferredDomain]),
        ...Array.from(briefTags[input.preferredDomain]),
      ])
    ).slice(0, 8);
    const focusRole =
      (input.detectedTitle && input.detectedTitle.trim()) ||
      DOMAIN_DEFAULT_ROLE_TITLES[input.preferredDomain];
    return {
      domain: input.preferredDomain,
      domainLabel: DOMAIN_DISPLAY_LABELS[input.preferredDomain],
      adaptationSource: 'manual_override',
      matchedStackTags: manualTags,
      effectiveFocusRole: focusRole,
      adaptationReason: `Manually switched tech stack focus to ${DOMAIN_DISPLAY_LABELS[input.preferredDomain]}.`,
      domainScores: combinedScores,
    };
  }

  // Pick winning domain (prefer specialized technical domains over generic 'algorithms' on tie)
  const rankedDomains = [...DOMAIN_ORDER].sort((a, b) => {
    const diff = combinedScores[b] - combinedScores[a];
    if (Math.abs(diff) > 0.01) return diff;
    if (a === 'algorithms' && b !== 'algorithms') return 1;
    if (b === 'algorithms' && a !== 'algorithms') return -1;
    return DOMAIN_ORDER.indexOf(a) - DOMAIN_ORDER.indexOf(b);
  });

  const winningDomain =
    combinedScores[rankedDomains[0]] > 0 ? rankedDomains[0] : 'algorithms';

  // Determine adaptation source cleanly
  const candRanked = [...DOMAIN_ORDER].sort((a, b) => candScores[b] - candScores[a]);
  const topCandDomain = candScores[candRanked[0]] > 0 ? candRanked[0] : null;
  const adaptationSource: AdaptiveCodingDomainProfile['adaptationSource'] =
    candidateTotal === 0
      ? 'job_brief'
      : topCandDomain === winningDomain && candScores[winningDomain] >= 6
        ? 'resume_stack'
        : 'hybrid';

  const matchedStackTags = Array.from(
    new Set([
      ...Array.from(candTags[winningDomain]),
      ...(adaptationSource === 'job_brief' ? Array.from(briefTags[winningDomain]) : []),
    ])
  ).slice(0, 8);

  const effectiveFocusRole =
    adaptationSource === 'job_brief'
      ? input.briefTitle?.trim() || DOMAIN_DEFAULT_ROLE_TITLES[winningDomain]
      : input.detectedTitle?.trim() ||
        DOMAIN_DEFAULT_ROLE_TITLES[winningDomain];

  const tagsPreview =
    matchedStackTags.length > 0 ? matchedStackTags.slice(0, 5).join(', ') : DOMAIN_DISPLAY_LABELS[winningDomain];
  const adaptationReason =
    adaptationSource === 'resume_stack'
      ? `Self-adapted from uploaded resume & detected tech stack (${tagsPreview}).`
      : adaptationSource === 'hybrid'
        ? `Aligned candidate resume signals with brief focus (${tagsPreview}).`
        : `Adapted from target job brief (${input.briefTitle || tagsPreview}).`;

  return {
    domain: winningDomain,
    domainLabel: DOMAIN_DISPLAY_LABELS[winningDomain],
    adaptationSource,
    matchedStackTags,
    effectiveFocusRole,
    adaptationReason,
    domainScores: combinedScores,
  };
}

export function detectInterviewCodingDomain(
  roleTitle?: string | null,
  requirements?: string | null,
  skills?: string[] | null,
  resumeText?: string | null,
  detectedTitle?: string | null,
  workHighlights?: string[] | string | null
): { domain: CodingProblemDomain; domainLabel: string } {
  const profile = detectCandidateAdaptiveDomain({
    detectedTitle: detectedTitle || roleTitle,
    role: roleTitle,
    extractedSkills: skills,
    resumeText,
    workHighlights,
    briefTitle: roleTitle,
    briefRequirements: requirements,
  });
  return {
    domain: profile.domain,
    domainLabel: profile.domainLabel,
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
    const detected = detectCandidateAdaptiveDomain({
      detectedTitle: c.detected_title,
      role: c.role,
      extractedSkills: c.extracted_skills,
      skillScores: c.skill_scores,
      resumeText: c.resume_text,
      workHighlights: c.work_highlights,
      briefTitle: defaultRoleTitle,
    });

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
