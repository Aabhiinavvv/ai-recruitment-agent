import type {
  CodingChallengeProblem,
  CodingChallengeTestCase,
  CodingDifficulty,
  CodingProblemDomain,
  CompanyCustomProblem,
} from '../types/index.ts';
import type { RealSandboxExecutionResult } from './codeSandboxRunner.ts';

const LEVEL_TO_DIFFICULTY: Record<1 | 2 | 3 | 4, CodingDifficulty> = {
  1: 'Easy',
  2: 'Medium',
  3: 'Hard',
  4: 'Expert',
};

const problemBankByCompany = new Map<string, Map<string, CompanyCustomProblem>>();

function makeSeedLocalPreviewProblems(): CompanyCustomProblem[] {
  const now = new Date().toISOString();
  return [
    {
      problemId: 'prob-ds-rolling-retention-1',
      companyId: 'local-preview',
      jobTitle: 'All Roles',
      title: 'Cohort Retention & Rolling Churn Rate Window',
      domain: 'data_science',
      difficulty: 'Medium',
      difficultyLevel: 2,
      timeLimitSec: 600,
      pointsWeight: 220,
      problemStatement:
        'Given daily user activity counts across cohorts, compute the smoothed K-day rolling retention ratio rounded to 4 decimal places.\n\n' +
        'Implement `computeRollingRetention(activeCounts, windowSize)` where:\n' +
        '1. `activeCounts` is a non-negative integer array representing cohort DAU from day 0..N-1.\n' +
        '2. `base = activeCounts[0]`. If `activeCounts.length === 0` or `base <= 0` or `windowSize <= 0`, return `[]`.\n' +
        '3. For each day index `i` from `0` to `activeCounts.length - 1`, let the trailing window cover `Math.max(0, i - windowSize + 1)` through `i` inclusive.\n' +
        '4. Return `Number(((windowMean) / base).toFixed(4))` for every index.',
      functionSignature:
        'function computeRollingRetention(activeCounts: number[], windowSize: number): number[]',
      constraints: [
        '0 <= activeCounts.length <= 10^4',
        '1 <= windowSize <= 365',
        'Clamp negative noise inputs safely or compute exact floating ratios rounded to 4 decimals',
      ],
      examples: [
        {
          input: 'activeCounts = [100, 80, 60, 40], windowSize = 2',
          output: '[1, 0.9, 0.7, 0.5]',
          explanation: 'Day 0: 100/100=1; Day 1: avg(100,80)/100=0.9; Day 2: avg(80,60)/100=0.7.',
        },
      ],
      starterTemplates: {
        typescript: `function computeRollingRetention(activeCounts: number[], windowSize: number): number[] {
  // Compute K-day trailing rolling average normalized by Day 0 base cohort size
  return [];
}`,
        javascript: `function computeRollingRetention(activeCounts, windowSize) {
  // Compute K-day trailing rolling average normalized by Day 0 base cohort size
  return [];
}`,
      },
      referenceSolution: `function computeRollingRetention(activeCounts: number[], windowSize: number): number[] {
  if (!Array.isArray(activeCounts) || activeCounts.length === 0 || windowSize <= 0) return [];
  const base = activeCounts[0];
  if (!Number.isFinite(base) || base <= 0) return [];
  const out: number[] = [];
  let runningSum = 0;
  for (let i = 0; i < activeCounts.length; i++) {
    runningSum += activeCounts[i];
    if (i >= windowSize) runningSum -= activeCounts[i - windowSize];
    const count = Math.min(i + 1, windowSize);
    out.push(Number(((runningSum / count) / base).toFixed(4)));
  }
  return out;
}`,
      visibleTests: [
        {
          id: 'ds-bank-v1',
          description: 'Standard 2-day rolling cohort retention decay',
          input: '([100, 80, 60, 40], 2)',
          expected: '[1, 0.9, 0.7, 0.5]',
          isHidden: false,
          runnerCode:
            'const actual = computeRollingRetention([100, 80, 60, 40], 2); return { actual: JSON.stringify(actual), passed: __deepEqual(actual, [1, 0.9, 0.7, 0.5]) };',
        },
        {
          id: 'ds-bank-v2',
          description: 'Window size larger than series length',
          input: '([50, 25], 7)',
          expected: '[1, 0.75]',
          isHidden: false,
          runnerCode:
            'const actual = computeRollingRetention([50, 25], 7); return { actual: JSON.stringify(actual), passed: __deepEqual(actual, [1, 0.75]) };',
        },
      ],
      hiddenTests: [
        {
          id: 'ds-bank-h1',
          description: 'Zero initial cohort guard (prevents DivisionByZero / Infinity)',
          input: '([0, 10, 20], 2)',
          expected: '[]',
          isHidden: true,
          isEdgeCase: true,
          runnerCode:
            'const actual = computeRollingRetention([0, 10, 20], 2); return { actual: JSON.stringify(actual), passed: __deepEqual(actual, []) };',
        },
        {
          id: 'ds-bank-h2',
          description: 'Empty series & non-positive window edge case',
          input: '([], 3)',
          expected: '[]',
          isHidden: true,
          isEdgeCase: true,
          runnerCode:
            'const a = computeRollingRetention([], 3); const b = computeRollingRetention([10, 5], 0); return { actual: JSON.stringify({ a, b }), passed: __deepEqual(a, []) && __deepEqual(b, []) };',
        },
      ],
      interviewerHint: 'Maintain a sliding sum so time complexity stays O(N) instead of O(N * K).',
      isActive: true,
      createdByUid: 'system-seed',
      createdByName: 'Proprietary Question Bank',
      createdAt: now,
      updatedAt: now,
    },
    {
      problemId: 'prob-be-token-bucket-1',
      companyId: 'local-preview',
      jobTitle: 'All Roles',
      title: 'Multi-Tenant Token Bucket Rate Limiter Simulator',
      domain: 'backend_systems',
      difficulty: 'Easy',
      difficultyLevel: 1,
      timeLimitSec: 420,
      pointsWeight: 120,
      problemStatement:
        'Design an exact per-tenant token bucket evaluator over a stream of `(tenantId, timestampMs)` API events.\n\n' +
        'Implement `evaluateRateLimits(events, capacity, refillPerSec)` where:\n' +
        '1. Every tenant starts with `capacity` full tokens upon their first request.\n' +
        '2. Before checking a request at `timestampMs`, refill `(timestampMs - lastTs) / 1000 * refillPerSec` tokens, capped at `capacity`.\n' +
        '3. If remaining tokens `>= 1`, consume `1` token and emit `true`; otherwise emit `false` without consuming a token (and still advance `lastTs` after refill).',
      functionSignature:
        'function evaluateRateLimits(events: { tenantId: string; timestampMs: number }[], capacity: number, refillPerSec: number): boolean[]',
      constraints: [
        'Events are ordered non-decreasing by timestampMs',
        'capacity >= 0, refillPerSec >= 0',
      ],
      examples: [
        {
          input:
            'events=[{tenantId:"a",timestampMs:0},{tenantId:"a",timestampMs:100},{tenantId:"a",timestampMs:200}], capacity=2, refillPerSec=1',
          output: '[true, true, false]',
        },
      ],
      starterTemplates: {
        typescript: `interface RateEvent {
  tenantId: string;
  timestampMs: number;
}

function evaluateRateLimits(events: RateEvent[], capacity: number, refillPerSec: number): boolean[] {
  // Track per-tenant { tokens, lastTs } state
  return [];
}`,
        javascript: `function evaluateRateLimits(events, capacity, refillPerSec) {
  // Track per-tenant { tokens, lastTs } state
  return [];
}`,
      },
      referenceSolution: `function evaluateRateLimits(events: { tenantId: string; timestampMs: number }[], capacity: number, refillPerSec: number): boolean[] {
  if (!Array.isArray(events) || capacity < 1) return (events || []).map(() => false);
  const buckets = new Map<string, { tokens: number; lastTs: number }>();
  return events.map((ev) => {
    let state = buckets.get(ev.tenantId);
    if (!state) {
      state = { tokens: capacity, lastTs: ev.timestampMs };
      buckets.set(ev.tenantId, state);
    } else {
      const elapsedSec = Math.max(0, (ev.timestampMs - state.lastTs) / 1000);
      state.tokens = Math.min(capacity, state.tokens + elapsedSec * refillPerSec);
      state.lastTs = ev.timestampMs;
    }
    if (state.tokens >= 1 - 1e-9) {
      state.tokens -= 1;
      return true;
    }
    return false;
  });
}`,
      visibleTests: [
        {
          id: 'be-bank-v1',
          description: 'Burst consumption then throttle until refill',
          input: '3 events in 200ms with cap=2, refill=1/s',
          expected: '[true, true, false]',
          isHidden: false,
          runnerCode:
            'const actual = evaluateRateLimits([{tenantId:"a",timestampMs:0},{tenantId:"a",timestampMs:100},{tenantId:"a",timestampMs:200}], 2, 1); return { actual: JSON.stringify(actual), passed: __deepEqual(actual, [true, true, false]) };',
        },
      ],
      hiddenTests: [
        {
          id: 'be-bank-h1',
          description: 'Tenant isolation & fractional refill recovery after 1s',
          input: 'Interleaved tenants a & b across 0ms..1200ms',
          expected: '[true, true, false, true]',
          isHidden: true,
          isEdgeCase: true,
          runnerCode:
            'const actual = evaluateRateLimits([{tenantId:"a",timestampMs:0},{tenantId:"b",timestampMs:0},{tenantId:"a",timestampMs:100},{tenantId:"a",timestampMs:1200}], 1, 1); return { actual: JSON.stringify(actual), passed: __deepEqual(actual, [true, true, false, true]) };',
        },
        {
          id: 'be-bank-h2',
          description: 'Zero-capacity lockdown boundary',
          input: 'capacity = 0 edge case',
          expected: '[false]',
          isHidden: true,
          isEdgeCase: true,
          runnerCode:
            'const actual = evaluateRateLimits([{tenantId:"x",timestampMs:0}], 0, 5); return { actual: JSON.stringify(actual), passed: __deepEqual(actual, [false]) };',
        },
      ],
      interviewerHint: 'Keep separate bucket state per tenantId so noisy tenants do not starve neighbors.',
      isActive: true,
      createdByUid: 'system-seed',
      createdByName: 'Proprietary Question Bank',
      createdAt: now,
      updatedAt: now,
    },
  ];
}

function getCompanyMap(companyId: string): Map<string, CompanyCustomProblem> {
  const key = (companyId || 'local-preview').trim() || 'local-preview';
  let map = problemBankByCompany.get(key);
  if (!map) {
    map = new Map<string, CompanyCustomProblem>();
    if (key === 'local-preview') {
      for (const seed of makeSeedLocalPreviewProblems()) {
        map.set(seed.problemId, seed);
      }
    }
    problemBankByCompany.set(key, map);
  }
  return map;
}

export function sanitizeProblemInput(
  raw: Partial<CompanyCustomProblem>,
  companyId: string,
  actorUid = 'recruiter'
): CompanyCustomProblem {
  const safeCompanyId = (companyId || 'local-preview').trim().slice(0, 64) || 'local-preview';
  const safeLevel = Math.max(
    1,
    Math.min(4, Math.round(Number(raw.difficultyLevel) || 1))
  ) as 1 | 2 | 3 | 4;
  const safeDomain: CodingProblemDomain =
    raw.domain === 'data_science' ||
    raw.domain === 'ml_ai' ||
    raw.domain === 'backend_systems' ||
    raw.domain === 'frontend_ui' ||
    raw.domain === 'algorithms'
      ? raw.domain
      : 'algorithms';
  const safeId =
    typeof raw.problemId === 'string' && /^[a-zA-Z0-9_-]{2,128}$/.test(raw.problemId.trim())
      ? raw.problemId.trim()
      : `prob-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

  const normalizeTests = (
    arr: unknown,
    isHidden: boolean
  ): CodingChallengeTestCase[] => {
    if (!Array.isArray(arr)) return [];
    return arr
      .slice(0, isHidden ? 25 : 15)
      .filter((t) => t && typeof t === 'object' && String((t as CodingChallengeTestCase).runnerCode || '').trim())
      .map((t, idx) => {
        const item = t as Partial<CodingChallengeTestCase>;
        return {
          id:
            typeof item.id === 'string' && item.id.trim()
              ? item.id.trim().slice(0, 64)
              : `${safeId}-${isHidden ? 'h' : 'v'}-${idx + 1}`,
          description: String(item.description || `Test Case ${idx + 1}`).slice(0, 200),
          input: String(item.input || '').slice(0, 500),
          expected: String(item.expected || '').slice(0, 500),
          runnerCode: String(item.runnerCode || '').slice(0, 3000),
          isHidden,
          isEdgeCase: isHidden ? true : Boolean(item.isEdgeCase),
        };
      });
  };

  const now = new Date().toISOString();
  return {
    problemId: safeId,
    companyId: safeCompanyId,
    jobTitle: String(raw.jobTitle || 'All Roles').trim().slice(0, 140) || 'All Roles',
    title: String(raw.title || 'Untitled Custom Challenge').trim().slice(0, 160),
    domain: safeDomain,
    difficulty: raw.difficulty || LEVEL_TO_DIFFICULTY[safeLevel],
    difficultyLevel: safeLevel,
    timeLimitSec: Math.max(60, Math.min(7200, Math.round(Number(raw.timeLimitSec) || 600))),
    pointsWeight: Math.max(50, Math.min(2000, Math.round(Number(raw.pointsWeight) || 200))),
    problemStatement: String(raw.problemStatement || '').slice(0, 12000),
    functionSignature: String(raw.functionSignature || 'function solve(input: unknown): unknown').slice(0, 500),
    constraints: Array.isArray(raw.constraints)
      ? raw.constraints.map((c) => String(c).slice(0, 240)).filter(Boolean).slice(0, 20)
      : [],
    examples: Array.isArray(raw.examples)
      ? raw.examples
          .slice(0, 10)
          .map((ex) => ({
            input: String(ex?.input || '').slice(0, 400),
            output: String(ex?.output || '').slice(0, 400),
            ...(ex?.explanation ? { explanation: String(ex.explanation).slice(0, 400) } : {}),
          }))
      : [],
    starterTemplates: {
      typescript: String(raw.starterTemplates?.typescript || 'function solve() {\n  return null;\n}').slice(0, 12000),
      javascript: String(raw.starterTemplates?.javascript || 'function solve() {\n  return null;\n}').slice(0, 12000),
    },
    ...(raw.referenceSolution
      ? { referenceSolution: String(raw.referenceSolution).slice(0, 20000) }
      : {}),
    visibleTests: normalizeTests(raw.visibleTests, false),
    hiddenTests: normalizeTests(raw.hiddenTests, true),
    ...(raw.interviewerHint
      ? { interviewerHint: String(raw.interviewerHint).slice(0, 1000) }
      : {}),
    isActive: raw.isActive !== false,
    createdByUid: String(raw.createdByUid || actorUid).slice(0, 128),
    createdByName: raw.createdByName ? String(raw.createdByName).slice(0, 120) : undefined,
    updatedByUid: String(raw.updatedByUid || actorUid).slice(0, 128),
    createdAt: typeof raw.createdAt === 'string' && raw.createdAt ? raw.createdAt : now,
    updatedAt: now,
  };
}

export function listCompanyProblemBank(companyId: string): CompanyCustomProblem[] {
  return Array.from(getCompanyMap(companyId).values()).sort((a, b) =>
    b.updatedAt.localeCompare(a.updatedAt)
  );
}

export function upsertCompanyProblemBankItem(
  companyId: string,
  raw: Partial<CompanyCustomProblem>,
  actorUid = 'recruiter'
): CompanyCustomProblem {
  const sanitized = sanitizeProblemInput(raw, companyId, actorUid);
  getCompanyMap(companyId).set(sanitized.problemId, sanitized);
  return sanitized;
}

export function replaceCompanyProblemBank(
  companyId: string,
  items: Partial<CompanyCustomProblem>[]
): CompanyCustomProblem[] {
  const safeCo = (companyId || 'local-preview').trim().slice(0, 64) || 'local-preview';
  const nextMap = new Map<string, CompanyCustomProblem>();
  for (const item of items.slice(0, 100)) {
    const sanitized = sanitizeProblemInput(item, safeCo, item.createdByUid || 'recruiter');
    nextMap.set(sanitized.problemId, sanitized);
  }
  problemBankByCompany.set(safeCo, nextMap);
  return listCompanyProblemBank(safeCo);
}

export function deleteCompanyProblemBankItem(
  companyId: string,
  problemId: string
): boolean {
  return getCompanyMap(companyId).delete(problemId);
}

const DOMAIN_LABELS: Record<CodingProblemDomain, string> = {
  data_science: 'Data Science & Statistical Modeling',
  ml_ai: 'Machine Learning & AI Engineering',
  backend_systems: 'Backend & Distributed Systems',
  frontend_ui: 'Frontend & Interactive Systems',
  algorithms: 'Software Engineering & Algorithms',
};

function sanitizeProblemForCandidate(
  prob: CompanyCustomProblem
): CodingChallengeProblem {
  const hiddenStubs: CodingChallengeTestCase[] = prob.hiddenTests.map((t, idx) => ({
    id: t.id,
    description: `Hidden Edge Case #${idx + 1}`,
    input: '[Proprietary Hidden Input]',
    expected: '[Evaluated Server-Side]',
    runnerCode: '', // Never expose proprietary assertion logic to candidate runtime
    isHidden: true,
    isEdgeCase: true,
  }));

  return {
    id: prob.problemId,
    title: prob.title,
    domain: prob.domain,
    domainLabel: DOMAIN_LABELS[prob.domain] || 'Company Custom Assessment',
    difficulty: prob.difficulty,
    difficultyLevel: prob.difficultyLevel,
    timeLimitSec: prob.timeLimitSec,
    pointsWeight: prob.pointsWeight,
    problemStatement: prob.problemStatement,
    examples: prob.examples,
    constraints: prob.constraints,
    functionSignature: prob.functionSignature,
    starterTemplates: prob.starterTemplates,
    testCases: [...prob.visibleTests.map((t) => ({ ...t, isHidden: false })), ...hiddenStubs],
    ...(prob.interviewerHint ? { interviewerHint: prob.interviewerHint } : {}),
    source: 'company_bank',
    companyProblemId: prob.problemId,
    hiddenTestsCount: prob.hiddenTests.length,
    engine: 'Company Proprietary Problem Bank',
    generatedAt: new Date().toISOString(),
  };
}

export function findMatchingCustomProblemForArena(params: {
  companyId?: string | null;
  targetRole: string;
  difficultyLevel: 1 | 2 | 3 | 4;
  previousTitles?: string[];
  preferredDomain?: CodingProblemDomain | null;
}): CodingChallengeProblem | null {
  const safeCo = (params.companyId || '').trim();
  if (!safeCo) return null;

  const bank = listCompanyProblemBank(safeCo).filter((p) => p.isActive);
  if (bank.length === 0) return null;

  const prevSet = new Set((params.previousTitles || []).map((t) => t.trim().toLowerCase()));
  const roleLower = params.targetRole.trim().toLowerCase();

  const unused = bank.filter((p) => !prevSet.has(p.title.trim().toLowerCase()));
  if (unused.length === 0) return null;

  const scored = unused
    .map((p) => {
      const pJobLower = p.jobTitle.trim().toLowerCase();
      let score = 0;

      // If candidate resume/stack domain is known, never serve a conflicting domain problem
      if (params.preferredDomain && p.domain !== params.preferredDomain) {
        return { p, score: -1 };
      }

      if (pJobLower === roleLower) score += 100;
      else if (roleLower.includes(pJobLower) || pJobLower.includes(roleLower)) score += 60;
      else if (pJobLower === 'all roles' || pJobLower === '*') score += 30;
      else if (params.preferredDomain && p.domain === params.preferredDomain) score += 45;
      else return { p, score: -1 }; // belongs strictly to another job brief

      if (params.preferredDomain && p.domain === params.preferredDomain) {
        score += 50;
      }

      const levelDiff = Math.abs(p.difficultyLevel - params.difficultyLevel);
      if (levelDiff === 0) score += 40;
      else if (levelDiff === 1) score += 15;
      else score += 2;

      return { p, score };
    })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score);

  if (scored.length === 0) return null;
  return sanitizeProblemForCandidate(scored[0].p);
}

export function resolveServerTestCasesForSubmission(params: {
  companyId?: string | null;
  problemId?: string | null;
  clientTestCases: CodingChallengeTestCase[];
}): {
  mergedTestCases: CodingChallengeTestCase[];
  hiddenIds: Set<string>;
} {
  const safeCo = (params.companyId || '').trim();
  const safePid = (params.problemId || '').trim();

  if (safeCo && safePid) {
    const bankItem = getCompanyMap(safeCo).get(safePid);
    if (bankItem) {
      const visible = bankItem.visibleTests.map((t) => ({ ...t, isHidden: false }));
      const hidden = bankItem.hiddenTests.map((t) => ({
        ...t,
        isHidden: true,
        isEdgeCase: true,
      }));
      const merged = [...visible, ...hidden];
      return {
        mergedTestCases: merged,
        hiddenIds: new Set(hidden.map((h) => h.id)),
      };
    }
  }

  return {
    mergedTestCases: params.clientTestCases,
    hiddenIds: new Set(
      params.clientTestCases.filter((t) => t.isHidden).map((t) => t.id)
    ),
  };
}

export function maskHiddenTestResultsInExecution(
  execution: RealSandboxExecutionResult,
  hiddenIds: Set<string>
): RealSandboxExecutionResult {
  if (hiddenIds.size === 0) return execution;
  let hiddenIdx = 0;
  return {
    ...execution,
    testResults: execution.testResults.map((tr) => {
      if (!tr.id || !hiddenIds.has(tr.id)) return tr;
      hiddenIdx += 1;
      return {
        ...tr,
        description: `Hidden Edge Case #${hiddenIdx}`,
        input: '[Proprietary Hidden Input]',
        expected: '[Hidden Assertion]',
        actual: tr.passed ? 'Passed hidden assertion' : 'Failed hidden assertion',
      };
    }),
  };
}
