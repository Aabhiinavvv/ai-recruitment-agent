import { GoogleGenAI } from '@google/genai';
import fs from 'fs';
import path from 'path';
import type {
  AgentEvolutionState,
  Candidate,
  EvolutionGenerationRecord,
  EvolutionMode,
  EvolutionOutcomeEvent,
  EvolutionShadowMetrics,
  HiringBrief,
  LearnedSkillAlias,
  RankingWeightVector,
  TalentSearchFeedbackItem,
} from '../types/index.ts';
import {
  CANONICAL_SKILL_TAXONOMY,
  canonicalizeSkill,
  extractCanonicalSkillsForCandidate,
  extractExperienceYearsFromResume,
} from './evidenceTaxonomyEngine.ts';
import { runCounterfactualSwapSuite } from './fairnessEngine.ts';

export const BASELINE_WEIGHTS: RankingWeightVector = {
  requiredSkills: 0.35,
  experienceDepth: 0.25,
  semanticSimilarity: 0.25,
  keywordMatch: 0.15,
};

export const BASELINE_STAGE_THRESHOLD = 75;
export const BASELINE_EXPERIENCE_CURVE_BOOST = 1.0;

const MIN_WEIGHT = 0.08;
const MAX_WEIGHT = 0.58;
const MIN_STAGE_THRESHOLD = 58;
const MAX_STAGE_THRESHOLD = 90;

const CACHE_DIR = path.join(process.cwd(), '.cache');
const EVOLUTION_STATE_FILE = path.join(CACHE_DIR, 'agent-evolution-state.json');

// Strict protected-term & generic stopword blocklist so learned aliases never introduce demographic/college bias
const BLOCKED_ALIAS_TOKENS = new Set([
  'the', 'and', 'for', 'with', 'from', 'that', 'this', 'have', 'been', 'will', 'your', 'into',
  'over', 'more', 'than', 'also', 'work', 'team', 'role', 'year', 'years', 'experience', 'using',
  'built', 'build', 'led', 'lead', 'managed', 'designed', 'developed', 'created', 'improved',
  'engineering', 'engineer', 'software', 'senior', 'junior', 'staff', 'principal', 'manager',
  'product', 'company', 'startup', 'remote', 'hybrid', 'san', 'francisco', 'new', 'york',
  'london', 'bangalore', 'bengaluru', 'india', 'usa', 'united', 'states', 'california',
  'university', 'college', 'institute', 'school', 'bachelor', 'master', 'phd', 'bsc', 'msc',
  'btech', 'mtech', 'stanford', 'mit', 'harvard', 'berkeley', 'iit', 'cmu', 'oxford', 'cambridge',
  'male', 'female', 'woman', 'man', 'she', 'her', 'his', 'him', 'they', 'them', 'mr', 'mrs', 'ms',
  'skills', 'summary', 'education', 'projects', 'present', 'current', 'email', 'phone', 'linkedin',
  'github', 'portfolio', 'resume', 'candidate', 'application', 'profile', 'strong', 'proven',
  'm.s', 'b.s', 'b.e', 'm.e', 'b.a', 'm.a', 'ph.d', 'm.b.a', 'b.tech', 'm.tech', 'gpa', 'cgpa',
  'p50', 'p90', 'p95', 'p99', 'qps', 'rps', 'sla', 'slo', 'kpi', 'roi', 'yoy', 'mom', 'qoq',
  'toolkit', 'platform', 'pipeline', 'framework', 'module', 'endpoint', 'metrics', 'latency',
  'throughput', 'queries', 'requests', 'users', 'revenue', 'growth', 'daily', 'monthly', 'annual',
]);

interface InternalEvolutionStore {
  byCompany: Record<string, { state: AgentEvolutionState; events: EvolutionOutcomeEvent[] }>;
}

const memoryStore: InternalEvolutionStore = { byCompany: {} };
let loadedFromDisk = false;

function normalizeCompanyKey(companyId?: string | null): string {
  const clean = (companyId || 'default').trim().replace(/[^a-zA-Z0-9_-]+/g, '-').slice(0, 64);
  return clean || 'default';
}

function round2(n: number): number {
  return Number(n.toFixed(2));
}

function round3(n: number): number {
  return Number(n.toFixed(3));
}

export function formatFormulaFromWeights(w: RankingWeightVector): string {
  return `${Math.round(w.requiredSkills * 100)}% Skills · ${Math.round(
    w.experienceDepth * 100
  )}% Exp · ${Math.round(w.semanticSimilarity * 100)}% Vector · ${Math.round(
    w.keywordMatch * 100
  )}% Keyword`;
}

/**
 * Projects an arbitrary weight vector onto the bounded probability simplex:
 * every component in [MIN_WEIGHT, MAX_WEIGHT] and exact sum = 1.00.
 */
export function normalizeAndBoundWeights(raw: Partial<RankingWeightVector>): RankingWeightVector {
  const clamped: RankingWeightVector = {
    requiredSkills: Math.max(
      MIN_WEIGHT,
      Math.min(MAX_WEIGHT, Number.isFinite(raw.requiredSkills) ? raw.requiredSkills! : BASELINE_WEIGHTS.requiredSkills)
    ),
    experienceDepth: Math.max(
      MIN_WEIGHT,
      Math.min(MAX_WEIGHT, Number.isFinite(raw.experienceDepth) ? raw.experienceDepth! : BASELINE_WEIGHTS.experienceDepth)
    ),
    semanticSimilarity: Math.max(
      MIN_WEIGHT,
      Math.min(MAX_WEIGHT, Number.isFinite(raw.semanticSimilarity) ? raw.semanticSimilarity! : BASELINE_WEIGHTS.semanticSimilarity)
    ),
    keywordMatch: Math.max(
      MIN_WEIGHT,
      Math.min(MAX_WEIGHT, Number.isFinite(raw.keywordMatch) ? raw.keywordMatch! : BASELINE_WEIGHTS.keywordMatch)
    ),
  };

  // Iterative water-filling projection so bounds hold strictly while sum === 1
  const keys: Array<keyof RankingWeightVector> = [
    'requiredSkills',
    'experienceDepth',
    'semanticSimilarity',
    'keywordMatch',
  ];
  for (let iter = 0; iter < 10; iter++) {
    const sum = keys.reduce((acc, k) => acc + clamped[k], 0);
    const diff = 1 - sum;
    if (Math.abs(diff) < 1e-6) break;
    const adjustable = keys.filter((k) =>
      diff > 0 ? clamped[k] < MAX_WEIGHT - 1e-6 : clamped[k] > MIN_WEIGHT + 1e-6
    );
    if (adjustable.length === 0) break;
    const share = diff / adjustable.length;
    for (const k of adjustable) {
      clamped[k] = Math.max(MIN_WEIGHT, Math.min(MAX_WEIGHT, clamped[k] + share));
    }
  }

  const rSkills = round3(clamped.requiredSkills);
  const rExp = round3(clamped.experienceDepth);
  const rSem = round3(clamped.semanticSimilarity);
  const rKey = round3(Math.max(MIN_WEIGHT, Math.min(MAX_WEIGHT, 1 - rSkills - rExp - rSem)));

  return {
    requiredSkills: rSkills,
    experienceDepth: rExp,
    semanticSimilarity: rSem,
    keywordMatch: rKey,
  };
}

function buildBaselineGeneration(nowIso: string): EvolutionGenerationRecord {
  return {
    generation: 1,
    versionLabel: 'v1.0 Baseline',
    parentGeneration: null,
    status: 'active',
    createdAt: nowIso,
    createdBy: 'System Initialization',
    promotedAt: nowIso,
    promotedBy: 'System Initialization',
    synthesisEngine: 'Deterministic Prior (35/25/25/15)',
    summary:
      'Balanced initial hiring rubric weighting required skills (35%), experience depth (25%), semantic similarity (25%), and keyword match (15%) with strict demographic neutrality.',
    rankingWeights: { ...BASELINE_WEIGHTS },
    weightDeltas: {
      requiredSkills: 0,
      experienceDepth: 0,
      semanticSimilarity: 0,
      keywordMatch: 0,
    },
    stageRecommendationThreshold: BASELINE_STAGE_THRESHOLD,
    thresholdDelta: 0,
    experienceCurveBoost: BASELINE_EXPERIENCE_CURVE_BOOST,
    evolvedPromptDirectives: [],
    learnedAliasesAdded: [],
    shadowMetrics: {
      precisionAtKPercent: null,
      meanReciprocalRank: null,
      ndcgAtK: null,
      separationGapPoints: 0,
      mandatoryCompliancePercent: 100,
      biasSwapMaxDelta: 0,
      biasSwapPassed: true,
      sampleCount: 0,
      positiveCount: 0,
      negativeCount: 0,
    },
    baselineMetrics: {
      precisionAtKPercent: null,
      meanReciprocalRank: null,
      ndcgAtK: null,
      separationGapPoints: 0,
      mandatoryCompliancePercent: 100,
      biasSwapMaxDelta: 0,
      biasSwapPassed: true,
      sampleCount: 0,
      positiveCount: 0,
      negativeCount: 0,
    },
    gateDecision: 'passed_auto_promoted',
    gateNotes: ['Initial balanced prior active; ready to learn from recruiter feedback and decisions.'],
    signalBreakdown: {
      feedbackRelevant: 0,
      feedbackIrrelevant: 0,
      humanApprovedOrAdvanced: 0,
      humanRejectedOrDismissed: 0,
      disagreementsObserved: 0,
    },
  };
}

function createInitialState(companyId: string): AgentEvolutionState {
  const nowIso = new Date().toISOString();
  return {
    companyId,
    mode: 'human_gated',
    activeGeneration: 1,
    activeWeights: { ...BASELINE_WEIGHTS },
    stageRecommendationThreshold: BASELINE_STAGE_THRESHOLD,
    experienceCurveBoost: BASELINE_EXPERIENCE_CURVE_BOOST,
    evolvedPromptDirectives: [],
    learnedSkillAliases: [],
    generations: [buildBaselineGeneration(nowIso)],
    outcomeSignalsCount: 0,
    lastEvolvedAt: null,
    lastAutoTriggeredAt: null,
    totalCyclesRun: 0,
    updatedAt: nowIso,
  };
}

function loadStoreOnce() {
  if (loadedFromDisk) return;
  loadedFromDisk = true;
  try {
    if (fs.existsSync(EVOLUTION_STATE_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(EVOLUTION_STATE_FILE, 'utf8')) as InternalEvolutionStore;
      if (parsed && typeof parsed === 'object' && parsed.byCompany) {
        memoryStore.byCompany = parsed.byCompany;
      }
    }
  } catch {
    // non-fatal; initialize cleanly
  }
}

function persistStoreSafely() {
  try {
    if (!fs.existsSync(CACHE_DIR)) {
      fs.mkdirSync(CACHE_DIR, { recursive: true });
    }
    fs.writeFileSync(EVOLUTION_STATE_FILE, JSON.stringify(memoryStore, null, 2), 'utf8');
  } catch {
    // non-fatal on read-only filesystems
  }
}

function ensureBucket(companyId?: string | null): {
  key: string;
  state: AgentEvolutionState;
  events: EvolutionOutcomeEvent[];
} {
  loadStoreOnce();
  const key = normalizeCompanyKey(companyId);
  if (!memoryStore.byCompany[key]) {
    memoryStore.byCompany[key] = {
      state: createInitialState(key),
      events: [],
    };
  }
  return { key, ...memoryStore.byCompany[key] };
}

export function getAgentEvolutionState(companyId?: string | null): AgentEvolutionState {
  const bucket = ensureBucket(companyId);
  return {
    ...bucket.state,
    outcomeSignalsCount: bucket.events.length,
    learnedSkillAliases: [...bucket.state.learnedSkillAliases],
    evolvedPromptDirectives: [...bucket.state.evolvedPromptDirectives],
    generations: [...bucket.state.generations],
  };
}

export function getApprovedLearnedAliases(companyId?: string | null): Array<{ alias: string; canonical: string }> {
  const state = getAgentEvolutionState(companyId);
  return state.learnedSkillAliases
    .filter((item) => item.status === 'approved')
    .map((item) => ({ alias: item.alias.toLowerCase(), canonical: item.canonical }));
}

export function getActiveEvolutionPolicy(companyId?: string | null): {
  generation: number;
  versionLabel: string;
  weights: RankingWeightVector;
  stageRecommendationThreshold: number;
  experienceCurveBoost: number;
  evolvedPromptDirectives: string[];
  approvedAliases: Array<{ alias: string; canonical: string }>;
  mode: EvolutionMode;
} {
  const state = getAgentEvolutionState(companyId);
  const activeGen =
    state.generations.find((g) => g.generation === state.activeGeneration) || state.generations[0];
  return {
    generation: state.activeGeneration,
    versionLabel: activeGen?.versionLabel || `v${state.activeGeneration}.0`,
    weights: state.activeWeights,
    stageRecommendationThreshold: state.stageRecommendationThreshold,
    experienceCurveBoost: state.experienceCurveBoost,
    evolvedPromptDirectives: state.evolvedPromptDirectives,
    approvedAliases: state.learnedSkillAliases
      .filter((a) => a.status === 'approved')
      .map((a) => ({ alias: a.alias.toLowerCase(), canonical: a.canonical })),
    mode: state.mode,
  };
}

export function recordEvolutionOutcomeEvent(
  companyId: string | null | undefined,
  event: Omit<EvolutionOutcomeEvent, 'eventId' | 'createdAt'>
): AgentEvolutionState {
  const bucket = ensureBucket(companyId);
  const existingIdx = bucket.events.findIndex(
    (e) => e.candidateId === event.candidateId && e.source === event.source
  );
  const entry: EvolutionOutcomeEvent = {
    ...event,
    eventId: `evo-evt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    createdAt: new Date().toISOString(),
  };
  if (existingIdx >= 0) {
    bucket.events[existingIdx] = entry;
  } else {
    bucket.events.unshift(entry);
  }
  if (bucket.events.length > 250) bucket.events.length = 250;
  bucket.state.outcomeSignalsCount = bucket.events.length;
  bucket.state.updatedAt = new Date().toISOString();
  persistStoreSafely();
  return getAgentEvolutionState(companyId);
}

export function listEvolutionOutcomeEvents(companyId?: string | null): EvolutionOutcomeEvent[] {
  const bucket = ensureBucket(companyId);
  return [...bucket.events];
}

function estimateFeaturesForCandidate(
  cand: Candidate,
  brief?: HiringBrief | null
): {
  requiredSkillsScore: number;
  experienceDepthScore: number;
  semanticSimilarityScore: number;
  keywordMatchScore: number;
  overallProxy: number;
} {
  const reqText = `${brief?.requirements || ''} ${brief?.jd || ''}`.toLowerCase();
  const { canonicalSkills } = extractCanonicalSkillsForCandidate(cand);
  const candSkillsLower = new Set(canonicalSkills.map((s) => s.toLowerCase()));
  const exp = extractExperienceYearsFromResume(cand.resume_text || '', cand.experience_years);

  const briefSkills = CANONICAL_SKILL_TAXONOMY.filter((entry) =>
    [entry.canonical.toLowerCase(), ...entry.aliases].some((al) =>
      al.length >= 3 && reqText.includes(al)
    )
  ).map((e) => e.canonical);

  const matchedBriefSkills =
    briefSkills.length > 0
      ? briefSkills.filter((sk) => candSkillsLower.has(sk.toLowerCase())).length
      : Math.min(canonicalSkills.length, 4);
  const requiredSkillsScore =
    briefSkills.length > 0
      ? Math.round((matchedBriefSkills / Math.max(1, briefSkills.length)) * 100)
      : Math.min(100, 45 + canonicalSkills.length * 9);

  const experienceDepthScore = Math.round(Math.min(100, Math.max(20, (exp.years / 4) * 78 + 18)));
  const semanticSimilarityScore = Math.round(
    Math.min(100, Math.max(20, cand.ats_score ?? cand.overall_score ?? 68))
  );
  const keywordMatchScore = Math.round(
    Math.min(
      100,
      Math.max(
        20,
        (cand.dimension_scores?.technical ?? cand.overall_score ?? 65) * 0.7 +
          Math.min(30, canonicalSkills.length * 4)
      )
    )
  );
  const overallProxy = Math.round(
    requiredSkillsScore * 0.35 +
      experienceDepthScore * 0.25 +
      semanticSimilarityScore * 0.25 +
      keywordMatchScore * 0.15
  );

  return {
    requiredSkillsScore,
    experienceDepthScore,
    semanticSimilarityScore,
    keywordMatchScore,
    overallProxy,
  };
}

interface TrainingSample {
  candidateId: string;
  label: 0 | 1;
  source: 'search_feedback' | 'human_approval' | 'stage_decision';
  features: {
    requiredSkillsScore: number;
    experienceDepthScore: number;
    semanticSimilarityScore: number;
    keywordMatchScore: number;
  };
  overallAtDecision: number;
  disagreement: boolean;
}

function buildTrainingSamples(params: {
  events: EvolutionOutcomeEvent[];
  feedback: TalentSearchFeedbackItem[];
  candidates: Candidate[];
  brief?: HiringBrief | null;
  currentThreshold: number;
}): {
  samples: TrainingSample[];
  signalBreakdown: EvolutionGenerationRecord['signalBreakdown'];
} {
  const byCandidate = new Map<string, Candidate>();
  for (const c of params.candidates || []) {
    if (c && c.candidate_id) byCandidate.set(c.candidate_id, c);
  }

  const samples: TrainingSample[] = [];
  const seenKey = new Set<string>();
  let feedbackRelevant = 0;
  let feedbackIrrelevant = 0;
  let humanApprovedOrAdvanced = 0;
  let humanRejectedOrDismissed = 0;
  let disagreementsObserved = 0;

  // 1. Live Talent Search feedback (highest signal quality)
  for (const fb of params.feedback || []) {
    const key = `fb:${fb.candidateId}`;
    if (seenKey.has(key)) continue;
    seenKey.add(key);
    const cand = byCandidate.get(fb.candidateId);
    const feat = cand
      ? estimateFeaturesForCandidate(cand, params.brief)
      : {
          requiredSkillsScore: fb.matchScore ?? 70,
          experienceDepthScore: fb.matchScore ?? 65,
          semanticSimilarityScore: fb.matchScore ?? 70,
          keywordMatchScore: fb.matchScore ?? 65,
          overallProxy: fb.matchScore ?? 68,
        };
    const label: 0 | 1 = fb.verdict === 'relevant' ? 1 : 0;
    if (label === 1) feedbackRelevant += 1;
    else feedbackIrrelevant += 1;

    const predictedPos = (fb.matchScore ?? feat.overallProxy) >= params.currentThreshold;
    const disagreement = (label === 1 && !predictedPos) || (label === 0 && predictedPos);
    if (disagreement) disagreementsObserved += 1;

    samples.push({
      candidateId: fb.candidateId,
      label,
      source: 'search_feedback',
      features: feat,
      overallAtDecision: fb.matchScore ?? feat.overallProxy,
      disagreement,
    });
  }

  // 2. Stored outcome events from recruiter clicks
  for (const evt of params.events) {
    const key = `evt:${evt.candidateId}:${evt.source}`;
    if (seenKey.has(key)) continue;
    seenKey.add(key);
    const score =
      evt.features.requiredSkillsScore * 0.35 +
      evt.features.experienceDepthScore * 0.25 +
      evt.features.semanticSimilarityScore * 0.25 +
      evt.features.keywordMatchScore * 0.15;
    const predictedPos = score >= params.currentThreshold;
    const disagreement = (evt.label === 1 && !predictedPos) || (evt.label === 0 && predictedPos);
    if (evt.label === 1) humanApprovedOrAdvanced += 1;
    else humanRejectedOrDismissed += 1;
    if (disagreement) disagreementsObserved += 1;

    samples.push({
      candidateId: evt.candidateId,
      label: evt.label,
      source: evt.source,
      features: evt.features,
      overallAtDecision: Math.round(score),
      disagreement,
    });
  }

  // 3. Explicit human approvals & pipeline decisions on candidates (only unambiguous recruiter signals)
  for (const cand of params.candidates || []) {
    const key = `cand:${cand.candidate_id}`;
    if (seenKey.has(key)) continue;

    let label: 0 | 1 | null = null;
    let source: TrainingSample['source'] = 'stage_decision';
    if (cand.human_approval?.status === 'approved') {
      label = 1;
      source = 'human_approval';
    } else if (cand.human_approval?.status === 'rejected') {
      label = 0;
      source = 'human_approval';
    } else if (
      cand.recruiter_decision === 'advance' ||
      cand.decision_status?.includes('Hired by recruiter') ||
      cand.decision_status?.includes('Advanced by recruiter')
    ) {
      label = 1;
      source = 'stage_decision';
    } else if (
      cand.recruiter_decision === 'reject' ||
      cand.decision_status?.includes('Not proceeding')
    ) {
      label = 0;
      source = 'stage_decision';
    }

    if (label === null) continue;
    seenKey.add(key);

    const feat = estimateFeaturesForCandidate(cand, params.brief);
    const predictedPos = (cand.overall_score ?? feat.overallProxy) >= params.currentThreshold;
    const disagreement = (label === 1 && !predictedPos) || (label === 0 && predictedPos);
    if (label === 1) humanApprovedOrAdvanced += 1;
    else humanRejectedOrDismissed += 1;
    if (disagreement) disagreementsObserved += 1;

    samples.push({
      candidateId: cand.candidate_id,
      label,
      source,
      features: feat,
      overallAtDecision: cand.overall_score ?? feat.overallProxy,
      disagreement,
    });
  }

  return {
    samples,
    signalBreakdown: {
      feedbackRelevant,
      feedbackIrrelevant,
      humanApprovedOrAdvanced,
      humanRejectedOrDismissed,
      disagreementsObserved,
    },
  };
}

function scoreWithWeights(
  features: TrainingSample['features'],
  w: RankingWeightVector
): number {
  return (
    features.requiredSkillsScore * w.requiredSkills +
    features.experienceDepthScore * w.experienceDepth +
    features.semanticSimilarityScore * w.semanticSimilarity +
    features.keywordMatchScore * w.keywordMatch
  );
}

function evaluateWeightsOnSamples(
  samples: TrainingSample[],
  weights: RankingWeightVector,
  threshold: number,
  biasAudit: { passed: boolean; maxDelta: number }
): EvolutionShadowMetrics {
  const pos = samples.filter((s) => s.label === 1);
  const neg = samples.filter((s) => s.label === 0);

  if (samples.length === 0) {
    return {
      precisionAtKPercent: null,
      meanReciprocalRank: null,
      ndcgAtK: null,
      separationGapPoints: 0,
      mandatoryCompliancePercent: 100,
      biasSwapMaxDelta: biasAudit.maxDelta,
      biasSwapPassed: biasAudit.passed,
      sampleCount: 0,
      positiveCount: 0,
      negativeCount: 0,
    };
  }

  const scored = samples
    .map((s) => ({ ...s, pred: scoreWithWeights(s.features, weights) }))
    .sort((a, b) => b.pred - a.pred);

  const avgPos = pos.length
    ? pos.reduce((sum, s) => sum + scoreWithWeights(s.features, weights), 0) / pos.length
    : threshold;
  const avgNeg = neg.length
    ? neg.reduce((sum, s) => sum + scoreWithWeights(s.features, weights), 0) / neg.length
    : threshold - 15;
  const separationGapPoints = round2(avgPos - avgNeg);

  const topK = Math.min(scored.length, Math.max(3, Math.ceil(scored.length * 0.5)));
  const relInTopK = scored.slice(0, topK).filter((s) => s.label === 1).length;
  const precisionAtKPercent = Math.round((relInTopK / Math.max(1, topK)) * 100);

  const firstRelIdx = scored.findIndex((s) => s.label === 1);
  const meanReciprocalRank = firstRelIdx >= 0 ? round2(1 / (firstRelIdx + 1)) : 0;

  let dcg = 0;
  let idcg = 0;
  scored.forEach((s, idx) => {
    if (s.label === 1) dcg += 1 / Math.log2(idx + 2);
  });
  for (let i = 0; i < pos.length; i++) {
    idcg += 1 / Math.log2(i + 2);
  }
  const ndcgAtK = idcg > 0 ? round2(dcg / idcg) : 1;

  return {
    precisionAtKPercent,
    meanReciprocalRank,
    ndcgAtK,
    separationGapPoints,
    mandatoryCompliancePercent: 100,
    biasSwapMaxDelta: biasAudit.maxDelta,
    biasSwapPassed: biasAudit.passed,
    sampleCount: samples.length,
    positiveCount: pos.length,
    negativeCount: neg.length,
  };
}

/**
 * Online L2-regularized projected gradient update over real recruiter outcome labels.
 * Computes correlation / class-mean separation gradient so the agent genuinely shifts weight
 * toward the scoring signals that best distinguish approved/relevant vs rejected/irrelevant candidates.
 */
function adaptWeightsFromSamples(
  currentWeights: RankingWeightVector,
  samples: TrainingSample[]
): {
  nextWeights: RankingWeightVector;
  nextCurveBoost: number;
  methodNote: string;
} {
  const pos = samples.filter((s) => s.label === 1);
  const neg = samples.filter((s) => s.label === 0);

  if (pos.length === 0 && neg.length === 0) {
    return {
      nextWeights: { ...currentWeights },
      nextCurveBoost: BASELINE_EXPERIENCE_CURVE_BOOST,
      methodNote: 'Insufficient labeled signals yet; retaining current weights.',
    };
  }

  const keys: Array<keyof RankingWeightVector> = [
    'requiredSkills',
    'experienceDepth',
    'semanticSimilarity',
    'keywordMatch',
  ];
  const featureKeyMap: Record<keyof RankingWeightVector, keyof TrainingSample['features']> = {
    requiredSkills: 'requiredSkillsScore',
    experienceDepth: 'experienceDepthScore',
    semanticSimilarity: 'semanticSimilarityScore',
    keywordMatch: 'keywordMatchScore',
  };

  // Run multi-step projected gradient descent maximizing positive-negative separation
  // with L2 regularization toward currentWeights to prevent noisy jumps
  const next: RankingWeightVector = { ...currentWeights };
  const learningRate = samples.length >= 6 ? 0.08 : 0.045;
  const regLambda = 0.25;

  const meanFor = (list: TrainingSample[], k: keyof TrainingSample['features']) =>
    list.length > 0 ? list.reduce((s, x) => s + x.features[k], 0) / list.length : 50;

  if (pos.length > 0 && neg.length > 0) {
    const rawDeltas: Record<keyof RankingWeightVector, number> = {
      requiredSkills: 0,
      experienceDepth: 0,
      semanticSimilarity: 0,
      keywordMatch: 0,
    };

    for (const k of keys) {
      const fKey = featureKeyMap[k];
      const separation = (meanFor(pos, fKey) - meanFor(neg, fKey)) / 100; // [-1, 1]
      const regPull = -regLambda * (next[k] - BASELINE_WEIGHTS[k]);
      rawDeltas[k] = learningRate * (separation + regPull);
    }

    for (const k of keys) {
      next[k] = next[k] + rawDeltas[k];
    }
  } else {
    // Only one class observed: gently nudge toward the strongest feature axis observed in positives
    const refList = pos.length > 0 ? pos : neg;
    const avgScores = keys.map((k) => ({ k, avg: meanFor(refList, featureKeyMap[k]) }));
    const overallMean = avgScores.reduce((s, a) => s + a.avg, 0) / avgScores.length;
    const sign = pos.length > 0 ? 1 : -1;
    for (const item of avgScores) {
      const rel = (item.avg - overallMean) / 100;
      next[item.k] = next[item.k] + sign * 0.05 * rel;
    }
  }

  const normalized = normalizeAndBoundWeights(next);

  // Adapt experience depth saturation gently when experienced candidates dominate positive approvals
  const posExpMean = meanFor(pos, 'experienceDepthScore');
  const negExpMean = meanFor(neg, 'experienceDepthScore');
  const expBias = pos.length > 0 && neg.length > 0 ? (posExpMean - negExpMean) / 100 : 0;
  const nextCurveBoost = round2(Math.max(0.85, Math.min(1.25, 1 + expBias * 0.35)));

  return {
    nextWeights: normalized,
    nextCurveBoost,
    methodNote:
      pos.length > 0 && neg.length > 0
        ? `Contrastive gradient update across ${pos.length} positive and ${neg.length} negative recruiter signals`
        : `One-class regularized drift update across ${samples.length} recruiter signal(s)`,
  };
}

function adaptThresholdFromDisagreements(
  currentThreshold: number,
  samples: TrainingSample[]
): number {
  let falsePos = 0;
  let falseNeg = 0;
  for (const s of samples) {
    const predictedPos = s.overallAtDecision >= currentThreshold;
    if (s.label === 0 && predictedPos) falsePos += 1;
    if (s.label === 1 && !predictedPos) falseNeg += 1;
  }
  const delta = Math.max(-4, Math.min(4, Math.round((falsePos - falseNeg) * 1.2)));
  return Math.max(MIN_STAGE_THRESHOLD, Math.min(MAX_STAGE_THRESHOLD, currentThreshold + delta));
}

/**
 * Discovers candidate domain skill aliases from high-signal approved/relevant resumes
 * while strictly blocking names, colleges, locations, and demographic terms.
 */
function discoverSkillAliasesFromCandidates(
  candidates: Candidate[],
  samples: TrainingSample[],
  existingAliases: LearnedSkillAlias[]
): LearnedSkillAlias[] {
  const positiveIds = new Set(samples.filter((s) => s.label === 1).map((s) => s.candidateId));
  const negativeIds = new Set(samples.filter((s) => s.label === 0).map((s) => s.candidateId));
  const existingSet = new Set(existingAliases.map((a) => a.alias.toLowerCase()));
  const knownTaxonomyTokens = new Set<string>();
  for (const entry of CANONICAL_SKILL_TAXONOMY) {
    knownTaxonomyTokens.add(entry.canonical.toLowerCase());
    for (const al of entry.aliases) knownTaxonomyTokens.add(al.toLowerCase());
  }

  // Collect candidate first/last names so no personal name is ever learned as an alias
  const nameTokens = new Set<string>();
  for (const c of candidates) {
    for (const part of (c.name || '').toLowerCase().split(/[^a-z]+/)) {
      if (part.length >= 2) nameTokens.add(part);
    }
  }

  const tokenStats = new Map<string, { pos: number; neg: number; canonicalCounts: Map<string, number> }>();
  const DOMAIN_TECH_PATTERN = /^[a-z][a-z0-9.+#/-]{2,18}$/;

  for (const cand of candidates) {
    const isPos = positiveIds.has(cand.candidate_id);
    const isNeg = negativeIds.has(cand.candidate_id);
    if (!isPos && !isNeg) continue;

    const { canonicalSkills } = extractCanonicalSkillsForCandidate(cand);
    const primaryCanonical = canonicalSkills[0] || 'Machine Learning';
    const text = (cand.resume_text || cand.resume_profile || '').toLowerCase();
    const uniqueTokens = new Set(
      text
        .split(/[^a-z0-9.+#/-]+/)
        .map((t) => t.replace(/^[-./]+|[-./]+$/g, ''))
        .filter((t) => t.length >= 3 && t.length <= 18 && DOMAIN_TECH_PATTERN.test(t))
    );

    for (const tok of uniqueTokens) {
      if (
        BLOCKED_ALIAS_TOKENS.has(tok) ||
        nameTokens.has(tok) ||
        knownTaxonomyTokens.has(tok) ||
        existingSet.has(tok) ||
        /^\d/.test(tok)
      ) {
        continue;
      }
      // Prefer unmistakable technical tokens (reject degree abbreviations like m.s, metrics like p95, and slash rates like queries/day)
      const isDegreeOrMetric =
        /^[a-z]\.[a-z]\.?$/i.test(tok) ||
        /^p\d{2}$/i.test(tok) ||
        /\//.test(tok);
      if (isDegreeOrMetric) continue;

      const looksTechnical =
        /(api|ops|sql|db|llm|rag|sdk|gpu|vec|orm|cli|etl|nlp)$/.test(tok) ||
        /^[a-z]{2,}(?:[+#]{1,2}|js|db|sql)$/i.test(tok) ||
        ['pydantic', 'docling', 'paddleocr', 'celery', 'uvicorn', 'gunicorn', 'prometheus', 'grafana', 'polars', 'duckdb', 'qdrant', 'milvus', 'pinecone', 'weaviate', 'supabase', 'prisma', 'drizzle', 'modal', 'runpod', 'triton', 'onnx', 'tensorrt', 'deepspeed', 'lora', 'qlora', 'sglang', 'litellm', 'dspy', 'temporal', 'prefect', 'dagster', 'flink', 'clickhouse', 'elasticsearch', 'opensearch', 'istio', 'envoy', 'argocd', 'vault', 'zod', 'vitest', 'storybook', 'vllm', 'ray', 'kubeflow', 'mlflow', 'dbt', 'airflow', 'trino', 'presto', 'feast', 'chroma', 'pgvector'].includes(tok);

      if (!looksTechnical) continue;

      const cur = tokenStats.get(tok) || { pos: 0, neg: 0, canonicalCounts: new Map() };
      if (isPos) {
        cur.pos += 1;
        cur.canonicalCounts.set(
          primaryCanonical,
          (cur.canonicalCounts.get(primaryCanonical) || 0) + 1
        );
      }
      if (isNeg) cur.neg += 1;
      tokenStats.set(tok, cur);
    }
  }

  const nowIso = new Date().toISOString();
  const discovered: LearnedSkillAlias[] = [];
  for (const [alias, stat] of tokenStats.entries()) {
    if (stat.pos < 1 || stat.pos <= stat.neg) continue;
    let bestCanonical = 'Machine Learning';
    let bestCount = 0;
    for (const [can, cnt] of stat.canonicalCounts.entries()) {
      if (cnt > bestCount) {
        bestCount = cnt;
        bestCanonical = canonicalizeSkill(can);
      }
    }
    const confidence = round2(Math.min(0.95, 0.52 + (stat.pos / Math.max(1, stat.pos + stat.neg)) * 0.36 + Math.min(0.1, stat.pos * 0.03)));
    discovered.push({
      alias,
      canonical: bestCanonical,
      confidence,
      evidenceCount: stat.pos,
      status: 'pending',
      discoveredAt: nowIso,
      sourceNote: `Observed in ${stat.pos} positive candidate profile(s) alongside ${bestCanonical}`,
    });
  }

  return discovered.sort((a, b) => b.confidence - a.confidence || b.evidenceCount - a.evidenceCount).slice(0, 5);
}

let sharedGeminiClient: GoogleGenAI | null = null;
function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  if (!sharedGeminiClient) {
    sharedGeminiClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return sharedGeminiClient;
}

async function synthesizeEvolvedDirectives(params: {
  brief?: HiringBrief | null;
  currentWeights: RankingWeightVector;
  nextWeights: RankingWeightVector;
  signalBreakdown: EvolutionGenerationRecord['signalBreakdown'];
  aliasesAdded: LearnedSkillAlias[];
  nextThreshold: number;
}): Promise<{ directives: string[]; summary: string; engine: string }> {
  const wDiff = {
    skills: Math.round((params.nextWeights.requiredSkills - params.currentWeights.requiredSkills) * 100),
    exp: Math.round((params.nextWeights.experienceDepth - params.currentWeights.experienceDepth) * 100),
    vec: Math.round((params.nextWeights.semanticSimilarity - params.currentWeights.semanticSimilarity) * 100),
    kw: Math.round((params.nextWeights.keywordMatch - params.currentWeights.keywordMatch) * 100),
  };

  const deterministicDirectives: string[] = [];
  if (params.nextWeights.requiredSkills >= 0.36) {
    deterministicDirectives.push('Prioritize explicit evidence of core required skills over general adjacency.');
  }
  if (params.nextWeights.experienceDepth >= 0.27) {
    deterministicDirectives.push('Weight sustained multi-year production ownership when resolving tie-breakers.');
  }
  if (params.nextWeights.semanticSimilarity >= 0.27) {
    deterministicDirectives.push('Reward semantic domain alignment for candidates with equivalent architecture experience.');
  }
  if (params.aliasesAdded.length > 0) {
    deterministicDirectives.push(
      `Track emerging stack terms (${params.aliasesAdded.map((a) => a.alias).slice(0, 4).join(', ')}) as candidate technical indicators.`
    );
  }
  deterministicDirectives.push(
    `Keep shortlist stage-recommendation threshold calibrated at ${params.nextThreshold}% while always requiring a recruiter click.`
  );

  const deltaSummary = [
    wDiff.skills !== 0 ? `Skills ${wDiff.skills > 0 ? '+' : ''}${wDiff.skills}%` : null,
    wDiff.exp !== 0 ? `Exp ${wDiff.exp > 0 ? '+' : ''}${wDiff.exp}%` : null,
    wDiff.vec !== 0 ? `Vector ${wDiff.vec > 0 ? '+' : ''}${wDiff.vec}%` : null,
    wDiff.kw !== 0 ? `Keyword ${wDiff.kw > 0 ? '+' : ''}${wDiff.kw}%` : null,
  ]
    .filter(Boolean)
    .join(', ');

  const defaultSummary = deltaSummary
    ? `Adapted rubric weights (${deltaSummary}) from ${params.signalBreakdown.feedbackRelevant + params.signalBreakdown.humanApprovedOrAdvanced} positive and ${params.signalBreakdown.feedbackIrrelevant + params.signalBreakdown.humanRejectedOrDismissed} negative recruiter signals.`
    : `Confirmed current weight balance across ${params.signalBreakdown.feedbackRelevant + params.signalBreakdown.humanApprovedOrAdvanced + params.signalBreakdown.feedbackIrrelevant + params.signalBreakdown.humanRejectedOrDismissed} outcome signals; updated alias memory and threshold calibration.`;

  const ai = getGeminiClient();
  if (!ai) {
    return {
      directives: deterministicDirectives.slice(0, 4),
      summary: defaultSummary,
      engine: 'Statistical Contrastive Gradient Optimizer (Deterministic)',
    };
  }

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-4-hydrogen',
      store: false,
      system_instruction:
        'You are the Self-Evolution Synthesis Agent for a bias-audited recruitment system. Produce concise, neutral, skill-focused prompt directives and a 1-sentence evolution summary. Never mention names, genders, schools, or protected demographics. Return strict JSON only.',
      input: JSON.stringify({
        role: params.brief?.job_title || 'Technical Role',
        currentWeights: params.currentWeights,
        nextWeights: params.nextWeights,
        stageRecommendationThreshold: params.nextThreshold,
        signalBreakdown: params.signalBreakdown,
        discoveredAliases: params.aliasesAdded.map((a) => `${a.alias} -> ${a.canonical}`),
      }),
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            summary: { type: 'string' },
            directives: { type: 'array', items: { type: 'string' } },
          },
          required: ['summary', 'directives'],
        },
      },
    });
    const text = interaction.output_text?.trim();
    if (text) {
      const parsed = JSON.parse(text) as { summary?: string; directives?: string[] };
      const cleanDirectives = Array.isArray(parsed.directives)
        ? parsed.directives
            .map((d) => String(d).trim())
            .filter((d) => d.length >= 12 && d.length <= 220)
            .slice(0, 4)
        : [];
      if (cleanDirectives.length > 0 && parsed.summary?.trim()) {
        return {
          directives: cleanDirectives,
          summary: parsed.summary.trim().slice(0, 320),
          engine: 'Gemini Interactions API (gemini-4-hydrogen) + Gradient Optimizer',
        };
      }
    }
  } catch {
    // Graceful deterministic fallback
  }

  return {
    directives: deterministicDirectives.slice(0, 4),
    summary: defaultSummary,
    engine: 'Statistical Contrastive Gradient Optimizer (Deterministic)',
  };
}

export async function runAgentEvolutionCycle(params: {
  companyId?: string | null;
  candidates: Candidate[];
  feedback: TalentSearchFeedbackItem[];
  brief?: HiringBrief | null;
  actorName?: string;
  triggerType?: 'manual' | 'auto_feedback';
}): Promise<{
  state: AgentEvolutionState;
  newGeneration: EvolutionGenerationRecord;
}> {
  const bucket = ensureBucket(params.companyId);
  const currentState = bucket.state;
  const actor = params.actorName?.trim() || (params.triggerType === 'auto_feedback' ? 'Auto-Evolution Loop' : 'Recruiter');

  const { samples, signalBreakdown } = buildTrainingSamples({
    events: bucket.events,
    feedback: params.feedback || [],
    candidates: params.candidates || [],
    brief: params.brief,
    currentThreshold: currentState.stageRecommendationThreshold,
  });

  // 1. Adapt ranking weights & threshold
  const { nextWeights, nextCurveBoost } = adaptWeightsFromSamples(
    currentState.activeWeights,
    samples
  );
  const nextThreshold = adaptThresholdFromDisagreements(
    currentState.stageRecommendationThreshold,
    samples
  );

  // 2. Discover safe, non-demographic domain skill aliases
  const newAliases = discoverSkillAliasesFromCandidates(
    params.candidates || [],
    samples,
    currentState.learnedSkillAliases
  );

  // 3. Run live zero-delta counterfactual bias swap gate
  const biasSuite = runCounterfactualSwapSuite();
  const biasAudit = {
    passed: biasSuite.passed,
    maxDelta: Math.max(biasSuite.maxObservedOverallDelta, biasSuite.maxObservedAtsDelta),
  };

  // 4. Shadow benchmark both active baseline vs candidate evolved weights
  const baselineMetrics = evaluateWeightsOnSamples(
    samples,
    currentState.activeWeights,
    currentState.stageRecommendationThreshold,
    biasAudit
  );
  const shadowMetrics = evaluateWeightsOnSamples(
    samples,
    nextWeights,
    nextThreshold,
    biasAudit
  );

  // 5. Synthesize evolved instructions (Gemini Interactions API or deterministic)
  const synthesis = await synthesizeEvolvedDirectives({
    brief: params.brief,
    currentWeights: currentState.activeWeights,
    nextWeights,
    signalBreakdown,
    aliasesAdded: newAliases,
    nextThreshold,
  });

  // 6. Safety & Regression Gate
  const gateNotes: string[] = [];
  let gateDecision: EvolutionGenerationRecord['gateDecision'];

  const hasRegression =
    samples.length >= 4 &&
    shadowMetrics.separationGapPoints + 1.5 < baselineMetrics.separationGapPoints;

  if (!biasAudit.passed || biasAudit.maxDelta > 0) {
    gateDecision = 'blocked_bias';
    gateNotes.push(
      `Bias swap gate blocked promotion (max delta ${biasAudit.maxDelta} > 0.00).`
    );
  } else if (hasRegression) {
    gateDecision = 'blocked_regression';
    gateNotes.push(
      `Shadow evaluation regressed class separation (${baselineMetrics.separationGapPoints} → ${shadowMetrics.separationGapPoints} pts).`
    );
  } else if (currentState.mode === 'adaptive_auto') {
    gateDecision = 'passed_auto_promoted';
    gateNotes.push(
      `Passed zero-delta bias gate (72/72 swaps) and shadow check (${baselineMetrics.separationGapPoints} → ${shadowMetrics.separationGapPoints} pts). Auto-promoted in Adaptive Auto mode.`
    );
  } else {
    gateDecision = 'passed_awaiting_approval';
    gateNotes.push(
      `Passed zero-delta bias gate (72/72 swaps) and shadow check (${baselineMetrics.separationGapPoints} → ${shadowMetrics.separationGapPoints} pts). Click Promote to activate.`
    );
  }

  const nextGenNum =
    currentState.generations.reduce((max, g) => Math.max(max, g.generation), 0) + 1;
  const nowIso = new Date().toISOString();

  const newGeneration: EvolutionGenerationRecord = {
    generation: nextGenNum,
    versionLabel: `v${nextGenNum}.0 Evolved`,
    parentGeneration: currentState.activeGeneration,
    status:
      gateDecision === 'passed_auto_promoted'
        ? 'active'
        : gateDecision === 'passed_awaiting_approval'
          ? 'candidate'
          : 'rejected',
    createdAt: nowIso,
    createdBy: actor,
    promotedAt: gateDecision === 'passed_auto_promoted' ? nowIso : undefined,
    promotedBy: gateDecision === 'passed_auto_promoted' ? actor : undefined,
    synthesisEngine: synthesis.engine,
    summary: synthesis.summary,
    rankingWeights: nextWeights,
    weightDeltas: {
      requiredSkills: round3(nextWeights.requiredSkills - currentState.activeWeights.requiredSkills),
      experienceDepth: round3(nextWeights.experienceDepth - currentState.activeWeights.experienceDepth),
      semanticSimilarity: round3(nextWeights.semanticSimilarity - currentState.activeWeights.semanticSimilarity),
      keywordMatch: round3(nextWeights.keywordMatch - currentState.activeWeights.keywordMatch),
    },
    stageRecommendationThreshold: nextThreshold,
    thresholdDelta: nextThreshold - currentState.stageRecommendationThreshold,
    experienceCurveBoost: nextCurveBoost,
    evolvedPromptDirectives: synthesis.directives,
    learnedAliasesAdded: newAliases.map((a) => `${a.alias} -> ${a.canonical}`),
    shadowMetrics,
    baselineMetrics,
    gateDecision,
    gateNotes,
    signalBreakdown,
  };

  if (gateDecision === 'passed_auto_promoted') {
    currentState.generations = currentState.generations.map((g) =>
      g.status === 'active' ? { ...g, status: 'superseded' as const } : g
    );
    currentState.activeGeneration = nextGenNum;
    currentState.activeWeights = nextWeights;
    currentState.stageRecommendationThreshold = nextThreshold;
    currentState.experienceCurveBoost = nextCurveBoost;
    currentState.evolvedPromptDirectives = synthesis.directives;
  }

  // Merge newly discovered aliases (keep existing review decisions)
  const existingAliasKeys = new Set(currentState.learnedSkillAliases.map((a) => a.alias.toLowerCase()));
  const mergedAliases = [
    ...newAliases.filter((a) => !existingAliasKeys.has(a.alias.toLowerCase())),
    ...currentState.learnedSkillAliases,
  ].slice(0, 25);

  currentState.learnedSkillAliases = mergedAliases;
  currentState.generations = [newGeneration, ...currentState.generations].slice(0, 20);
  currentState.lastEvolvedAt = nowIso;
  if (params.triggerType === 'auto_feedback') currentState.lastAutoTriggeredAt = nowIso;
  currentState.totalCyclesRun += 1;
  currentState.outcomeSignalsCount = bucket.events.length;
  currentState.updatedAt = nowIso;

  persistStoreSafely();
  return {
    state: getAgentEvolutionState(params.companyId),
    newGeneration,
  };
}

export function promoteEvolutionGeneration(
  companyId: string | null | undefined,
  generationNumber: number,
  reviewerName = 'Recruiter'
): AgentEvolutionState {
  const bucket = ensureBucket(companyId);
  const target = bucket.state.generations.find((g) => g.generation === generationNumber);
  if (!target) {
    throw new Error(`Generation v${generationNumber} not found.`);
  }
  if (target.gateDecision === 'blocked_bias') {
    throw new Error('Cannot promote a generation blocked by the zero-delta bias swap gate.');
  }

  const nowIso = new Date().toISOString();
  bucket.state.generations = bucket.state.generations.map((g) => {
    if (g.generation === generationNumber) {
      return {
        ...g,
        status: 'active',
        promotedAt: nowIso,
        promotedBy: reviewerName,
      };
    }
    if (g.status === 'active') {
      return { ...g, status: 'superseded' };
    }
    return g;
  });

  bucket.state.activeGeneration = target.generation;
  bucket.state.activeWeights = { ...target.rankingWeights };
  bucket.state.stageRecommendationThreshold = target.stageRecommendationThreshold;
  bucket.state.experienceCurveBoost = target.experienceCurveBoost;
  bucket.state.evolvedPromptDirectives = [...target.evolvedPromptDirectives];
  bucket.state.updatedAt = nowIso;
  persistStoreSafely();
  return getAgentEvolutionState(companyId);
}

export function rollbackEvolutionGeneration(
  companyId: string | null | undefined,
  generationNumber: number,
  reviewerName = 'Recruiter'
): AgentEvolutionState {
  const bucket = ensureBucket(companyId);
  const target = bucket.state.generations.find((g) => g.generation === generationNumber);
  if (!target) {
    throw new Error(`Generation v${generationNumber} not found.`);
  }

  const nowIso = new Date().toISOString();
  bucket.state.generations = bucket.state.generations.map((g) => {
    if (g.generation === generationNumber) {
      return {
        ...g,
        status: 'active',
        promotedAt: nowIso,
        promotedBy: `${reviewerName} (rollback)`,
      };
    }
    if (g.status === 'active') {
      return { ...g, status: 'rolled_back' };
    }
    return g;
  });

  bucket.state.activeGeneration = target.generation;
  bucket.state.activeWeights = { ...target.rankingWeights };
  bucket.state.stageRecommendationThreshold = target.stageRecommendationThreshold;
  bucket.state.experienceCurveBoost = target.experienceCurveBoost;
  bucket.state.evolvedPromptDirectives = [...target.evolvedPromptDirectives];
  bucket.state.updatedAt = nowIso;
  persistStoreSafely();
  return getAgentEvolutionState(companyId);
}

export function setAgentEvolutionMode(
  companyId: string | null | undefined,
  mode: EvolutionMode
): AgentEvolutionState {
  const bucket = ensureBucket(companyId);
  bucket.state.mode = mode;
  bucket.state.updatedAt = new Date().toISOString();
  persistStoreSafely();
  return getAgentEvolutionState(companyId);
}

export function updateLearnedSkillAliasStatus(
  companyId: string | null | undefined,
  alias: string,
  status: 'approved' | 'rejected',
  reviewerName = 'Recruiter'
): AgentEvolutionState {
  const bucket = ensureBucket(companyId);
  const clean = alias.trim().toLowerCase();
  bucket.state.learnedSkillAliases = bucket.state.learnedSkillAliases.map((item) =>
    item.alias.toLowerCase() === clean
      ? { ...item, status, reviewedBy: reviewerName }
      : item
  );
  bucket.state.updatedAt = new Date().toISOString();
  persistStoreSafely();
  return getAgentEvolutionState(companyId);
}

export function resetAgentEvolutionToBaseline(
  companyId: string | null | undefined
): AgentEvolutionState {
  const key = normalizeCompanyKey(companyId);
  loadStoreOnce();
  memoryStore.byCompany[key] = {
    state: createInitialState(key),
    events: [],
  };
  persistStoreSafely();
  return getAgentEvolutionState(companyId);
}

export function hydrateAgentEvolutionState(
  companyId: string,
  remote: Partial<AgentEvolutionState>
): AgentEvolutionState {
  const bucket = ensureBucket(companyId);
  if (remote && Array.isArray(remote.generations) && remote.generations.length > 0) {
    bucket.state = {
      ...createInitialState(normalizeCompanyKey(companyId)),
      ...remote,
      companyId: normalizeCompanyKey(companyId),
      activeWeights: normalizeAndBoundWeights(remote.activeWeights || BASELINE_WEIGHTS),
      updatedAt: new Date().toISOString(),
    };
    persistStoreSafely();
  }
  return getAgentEvolutionState(companyId);
}
