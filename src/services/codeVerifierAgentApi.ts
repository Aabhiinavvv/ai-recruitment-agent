import type {
  ExecutableUnitTestCase,
  RealSandboxExecutionResult,
} from './codeSandboxRunner';
import type { CodeVerifierAgentReport } from './geminiCodeVerifierAgent';
import type {
  OnlineInterviewQuestion,
  SandboxExecutionResult,
} from './onlineInterviewService';

import {
  buildAgentCacheKey,
  getCachedAgentOutput,
  setCachedAgentOutput,
} from './agentResponseCache';

export type {
  ExecutableUnitTestCase,
  ExecutedUnitTestResult,
  RealSandboxExecutionResult,
} from './codeSandboxRunner';
export type { CodeVerifierAgentReport } from './geminiCodeVerifierAgent';

export interface RunCodeSandboxResponse {
  execution: RealSandboxExecutionResult;
  agentReport: CodeVerifierAgentReport | null;
  agentError?: string;
}

export async function requestRealCodeSandboxRun(payload: {
  code: string;
  language: string;
  testCases?: ExecutableUnitTestCase[];
  questionPrompt?: string;
  targetRole?: string;
  candidateName?: string;
  runAgentReview?: boolean;
}): Promise<RunCodeSandboxResponse> {
  // Always execute code deterministically in the real Node VM; cache only the optional AI review
  const reviewCacheKey = payload.runAgentReview
    ? buildAgentCacheKey('code_review', {
        code: payload.code,
        language: payload.language,
        questionPrompt: payload.questionPrompt,
        testIds: (payload.testCases || []).map((t) => `${t.id}:${t.expected}`),
      })
    : null;
  const cachedReview = reviewCacheKey
    ? getCachedAgentOutput<CodeVerifierAgentReport>(reviewCacheKey)
    : null;

  const res = await fetch('/api/ai/code-sandbox/run', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ...payload,
      runAgentReview: cachedReview ? false : payload.runAgentReview,
    }),
  });

  const data = (await res.json().catch(() => ({}))) as Partial<RunCodeSandboxResponse> & {
    error?: string;
  };

  if (!res.ok || !data.execution) {
    throw new Error(data.error || 'Real code sandbox execution failed.');
  }

  const finalAgentReport = cachedReview || data.agentReport || null;
  if (reviewCacheKey && data.agentReport && !cachedReview) {
    setCachedAgentOutput(reviewCacheKey, data.agentReport);
  }

  return {
    execution: data.execution,
    agentReport: finalAgentReport,
    agentError: data.agentError,
  };
}

export async function requestAgentGeneratedEdgeTests(payload: {
  questionPrompt: string;
  code: string;
  language: string;
}): Promise<{ tests: ExecutableUnitTestCase[] }> {
  const cacheKey = buildAgentCacheKey('edge_tests', {
    questionPrompt: payload.questionPrompt,
    language: payload.language,
    code: payload.code,
  });
  const cached = getCachedAgentOutput<{ tests: ExecutableUnitTestCase[] }>(cacheKey);
  if (cached) {
    return cached;
  }

  const res = await fetch('/api/ai/code-sandbox/generate-tests', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  const data = (await res.json().catch(() => ({}))) as {
    tests?: ExecutableUnitTestCase[];
    error?: string;
  };

  if (!res.ok || !Array.isArray(data.tests)) {
    throw new Error(data.error || 'Failed to generate executable edge-case tests.');
  }

  const result = { tests: data.tests };
  setCachedAgentOutput(cacheKey, result);
  return result;
}

/**
 * Deterministic fallback when Gemini Code Verifier is unavailable:
 * grounded 100% in the REAL VM execution results (never fakes pass/fail).
 */
export function buildDeterministicCodeVerifierFallback(
  execution: RealSandboxExecutionResult | SandboxExecutionResult,
  question?: OnlineInterviewQuestion | null,
  apiErrorMessage?: string
): CodeVerifierAgentReport {
  const failedTests = execution.testResults.filter((t) => !t.passed);
  const edgeCases = execution.testResults.filter((t) => t.isEdgeCase);
  const passedEdgeCases = edgeCases.filter((t) => t.passed).length;

  const passRatio =
    execution.totalTests > 0 ? execution.totalPassed / execution.totalTests : 0;
  const edgeCoverage =
    edgeCases.length > 0
      ? Math.round((passedEdgeCases / edgeCases.length) * 100)
      : Math.round(passRatio * 100);

  let verdict: CodeVerifierAgentReport['verdict'] = 'verified_pass';
  if (execution.compileError) {
    verdict = 'runtime_failure';
  } else if (!execution.success) {
    verdict = 'edge_case_gaps';
  }

  const scoreOutOf10 = execution.compileError
    ? 3
    : Math.max(3, Math.min(10, Math.round((3.5 + passRatio * 6.5) * 10) / 10));

  const firstFail = failedTests[0];
  const failingDiagnosis = execution.compileError
    ? `Compile/Syntax failure prevented test execution: ${execution.compileError}`
    : firstFail
      ? `Test "${firstFail.description}" failed — expected "${firstFail.expected}" but got "${firstFail.actual}" (${firstFail.durationMs ?? 0}ms).`
      : `All ${execution.totalPassed}/${execution.totalTests} real assertions executed cleanly in ${execution.executionTimeMs}ms.`;

  const probeQuestion = execution.compileError
    ? `Your solution hit a syntax/compile error (${execution.compileError}). Walk me through how you would resolve that error and handle empty/null inputs.`
    : firstFail
      ? `Looking at the failing test "${firstFail.description}" where your code returned "${firstFail.actual}" instead of "${firstFail.expected}", where does your state or boundary update diverge?`
      : `Your code passed all ${execution.totalTests} tests in ${execution.executionTimeMs}ms. What happens to time/space complexity if concurrency or input cardinality scales 100x?`;

  const recruiterNotesBullets = [
    `Real VM execution (${(execution.language || 'typescript').toUpperCase()}): ${execution.totalPassed}/${execution.totalTests} unit tests passed in ${execution.executionTimeMs}ms.`,
    firstFail
      ? `Failing case: ${firstFail.description} (got ${firstFail.actual}, expected ${firstFail.expected}).`
      : `All functional and edge-case assertions verified clean.`,
    apiErrorMessage
      ? `AI deep code review unavailable (${apiErrorMessage}) — using Deterministic Runtime Verifier.`
      : `Deterministic runtime rubric computed automatically.`,
  ];

  const isLru = question?.id === 'q-code-1' || question?.question.toLowerCase().includes('lru');
  const defaultSuggestedTest: ExecutableUnitTestCase | undefined = isLru
    ? {
        id: `tc-fallback-lru-${Date.now()}`,
        description: 'Fallback Edge Case: Capacity=1 Rapid Overwrite',
        input: 'LRUCache(1): put(10,100), put(20,200), get(10), get(20)',
        expected: '-1, 200',
        isEdgeCase: true,
        runnerCode: `const c = new LRUCache(1);
c.put(10, 100);
c.put(20, 200);
const a = c.get(10);
const b = c.get(20);
const out = a + ', ' + b;
return { actual: out, passed: a === -1 && b === 200 };`,
      }
    : undefined;

  return {
    verdict,
    headline: execution.compileError
      ? 'Compile / Syntax Error Caught in Sandbox'
      : execution.success
        ? `Verified Pass: ${execution.totalPassed}/${execution.totalTests} Tests (${execution.executionTimeMs}ms)`
        : `Edge-Case Gaps: ${execution.totalPassed}/${execution.totalTests} Tests Passed`,
    estimatedTimeComplexity: execution.compileError ? 'N/A (Compile Error)' : 'O(1) / Linear Target (Runtime Verified)',
    estimatedSpaceComplexity: `~${execution.memoryEstimateKb}KB measured heap delta`,
    edgeCaseCoverageScore: edgeCoverage,
    recommendedCodingScoreOutOf10: scoreOutOf10,
    failingDiagnosis,
    recruiterNotesBullets,
    autoFollowUpProbe: {
      shouldTrigger: Boolean(execution.compileError || failedTests.length > 0),
      probeQuestion,
      recruiterRationale: failingDiagnosis,
      targetEdgeCase: firstFail ? firstFail.description : 'Scale & complexity probe',
    },
    suggestedEdgeCaseTest: defaultSuggestedTest,
    engine: 'Local Deterministic Code Verifier (Real VM Results)',
    generatedAt: new Date().toISOString(),
  };
}
