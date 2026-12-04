import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type {
  ExecutableUnitTestCase,
  RealSandboxExecutionResult,
} from './codeSandboxRunner.ts';

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured on the server. Please configure your Gemini API key in Settings > Secrets.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function getModelName(): string {
  const configured = process.env.GEMINI_MODEL?.trim();
  if (
    configured &&
    !configured.includes('1.5') &&
    !configured.includes('2.0') &&
    !configured.includes('gemini-pro')
  ) {
    return configured;
  }
  return 'gemini-4-hydrogen';
}

function formatGeminiError(err: unknown): Error {
  const raw = err instanceof Error ? err.message : String(err || 'Unknown Gemini API error');
  if (
    raw.includes('API_KEY_INVALID') ||
    raw.includes('API key not valid') ||
    raw.includes('PERMISSION_DENIED') ||
    raw.includes('403')
  ) {
    return new Error(
      'Gemini API key is invalid or not set. Please check your API key in the Settings > Secrets panel.'
    );
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429')) {
    return new Error(
      'Gemini API rate limit or quota exceeded (429). Please retry in a moment.'
    );
  }
  return new Error(raw);
}

async function withRetry<T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err: unknown) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      if (
        msg.includes('API_KEY_INVALID') ||
        msg.includes('API key not valid') ||
        msg.includes('PERMISSION_DENIED') ||
        msg.includes('GEMINI_API_KEY is not configured')
      ) {
        throw err;
      }
      if (attempt < maxRetries) {
        await new Promise((r) => setTimeout(r, 400 * Math.pow(2, attempt)));
      }
    }
  }
  throw lastError;
}

export interface CodeVerifierAgentReport {
  verdict: 'verified_pass' | 'edge_case_gaps' | 'runtime_failure';
  headline: string;
  estimatedTimeComplexity: string;
  estimatedSpaceComplexity: string;
  edgeCaseCoverageScore: number;
  recommendedCodingScoreOutOf10: number;
  failingDiagnosis: string;
  recruiterNotesBullets: string[];
  autoFollowUpProbe: {
    shouldTrigger: boolean;
    probeQuestion: string;
    recruiterRationale: string;
    targetEdgeCase: string;
  };
  suggestedEdgeCaseTest?: ExecutableUnitTestCase;
  engine: string;
  generatedAt: string;
}

export async function runCodeVerifierAgentWithGemini(input: {
  questionPrompt: string;
  targetRole: string;
  candidateName: string;
  language: string;
  code: string;
  execution: RealSandboxExecutionResult;
}): Promise<CodeVerifierAgentReport> {
  const ai = getAiClient();
  const model = getModelName();

  const testSummaryText =
    input.execution.testResults.length > 0
      ? input.execution.testResults
          .map(
            (t, idx) =>
              `${idx + 1}. [${t.passed ? 'PASS' : 'FAIL'}]${t.isEdgeCase ? ' [EDGE CASE]' : ''} ${t.description} (${t.durationMs}ms) | Input: ${t.input} | Expected: ${t.expected} | Actual: ${t.actual}`
          )
          .join('\n')
      : 'No structured unit tests run; smoke verification only.';

  const prompt = [
    `Candidate: ${input.candidateName} | Target Role: ${input.targetRole}`,
    `Coding Prompt: ${input.questionPrompt}`,
    `Language: ${input.language}`,
    `Execution Engine: ${input.execution.runtimeEngine}`,
    `Pass Count: ${input.execution.totalPassed}/${input.execution.totalTests} | Runtime: ${input.execution.executionTimeMs}ms`,
    input.execution.compileError ? `Compile/Syntax Error: ${input.execution.compileError}` : '',
    `Real Unit Test Results:\n${testSummaryText}`,
    `Candidate Code:\n\`\`\`${input.language}\n${input.code.slice(0, 6000)}\n\`\`\``,
  ]
    .filter(Boolean)
    .join('\n\n');

  try {
    const res = await withRetry(() =>
      ai.models.generateContent({
        model,
        contents: prompt,
        config: {
          systemInstruction:
            'You are the Autonomous Code Verifier & Engineering Rubric Agent for a live technical interview platform. ' +
            'Analyze the candidate code strictly against the REAL Node VM execution output above. NEVER invent fake test passes. ' +
            'Determine big-O time/space complexity from the actual implementation, diagnose any failing unit tests or syntax errors accurately, ' +
            'generate concise recruiter evaluation notes (to automate repetitive note-taking), and propose 1 targeted follow-up probe if an edge case failed or optimization is warranted. ' +
            'Optionally synthesize 1 additional executable JS unit test (`suggestedEdgeCaseTest.runnerCode`) formatted as pure JS body statements that return `{ actual: String(...), passed: boolean }` without using `import`, `require`, `process`, or `eval`.',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              verdict: {
                type: Type.STRING,
                description: 'verified_pass, edge_case_gaps, or runtime_failure',
              },
              headline: { type: Type.STRING },
              estimatedTimeComplexity: { type: Type.STRING },
              estimatedSpaceComplexity: { type: Type.STRING },
              edgeCaseCoverageScore: { type: Type.NUMBER },
              recommendedCodingScoreOutOf10: { type: Type.NUMBER },
              failingDiagnosis: { type: Type.STRING },
              recruiterNotesBullets: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              autoFollowUpProbe: {
                type: Type.OBJECT,
                properties: {
                  shouldTrigger: { type: Type.BOOLEAN },
                  probeQuestion: { type: Type.STRING },
                  recruiterRationale: { type: Type.STRING },
                  targetEdgeCase: { type: Type.STRING },
                },
                required: [
                  'shouldTrigger',
                  'probeQuestion',
                  'recruiterRationale',
                  'targetEdgeCase',
                ],
              },
              suggestedEdgeCaseTest: {
                type: Type.OBJECT,
                properties: {
                  description: { type: Type.STRING },
                  input: { type: Type.STRING },
                  expected: { type: Type.STRING },
                  runnerCode: { type: Type.STRING },
                },
                required: ['description', 'input', 'expected', 'runnerCode'],
              },
            },
            required: [
              'verdict',
              'headline',
              'estimatedTimeComplexity',
              'estimatedSpaceComplexity',
              'edgeCaseCoverageScore',
              'recommendedCodingScoreOutOf10',
              'failingDiagnosis',
              'recruiterNotesBullets',
              'autoFollowUpProbe',
            ],
          },
        },
      })
    );

    const parsed = JSON.parse((res.text ?? '{}').trim()) as Partial<CodeVerifierAgentReport>;
    const validVerdicts = new Set(['verified_pass', 'edge_case_gaps', 'runtime_failure']);
    const defaultVerdict: CodeVerifierAgentReport['verdict'] = input.execution.compileError
      ? 'runtime_failure'
      : input.execution.success
        ? 'verified_pass'
        : 'edge_case_gaps';

    const verdict = validVerdicts.has(String(parsed.verdict))
      ? (parsed.verdict as CodeVerifierAgentReport['verdict'])
      : defaultVerdict;

    const suggestedTest =
      parsed.suggestedEdgeCaseTest &&
      typeof parsed.suggestedEdgeCaseTest.runnerCode === 'string' &&
      parsed.suggestedEdgeCaseTest.runnerCode.trim().length > 10 &&
      parsed.suggestedEdgeCaseTest.runnerCode.includes('return')
        ? {
            id: `tc-agent-${Date.now()}`,
            description: String(
              parsed.suggestedEdgeCaseTest.description || 'Agent-Synthesized Boundary Test'
            ).trim(),
            input: String(parsed.suggestedEdgeCaseTest.input || 'Edge case scenario').trim(),
            expected: String(parsed.suggestedEdgeCaseTest.expected || 'True').trim(),
            runnerCode: String(parsed.suggestedEdgeCaseTest.runnerCode).trim(),
            isEdgeCase: true,
          }
        : undefined;

    return {
      verdict,
      headline: String(
        parsed.headline ||
          `${input.execution.totalPassed}/${input.execution.totalTests} unit tests passed in ${input.execution.executionTimeMs}ms`
      ).trim(),
      estimatedTimeComplexity: String(parsed.estimatedTimeComplexity || 'Analyzed by Code Verifier').trim(),
      estimatedSpaceComplexity: String(parsed.estimatedSpaceComplexity || 'Analyzed by Code Verifier').trim(),
      edgeCaseCoverageScore: Math.max(
        0,
        Math.min(100, Math.round(Number(parsed.edgeCaseCoverageScore) || (input.execution.success ? 92 : 48)))
      ),
      recommendedCodingScoreOutOf10: Math.max(
        1,
        Math.min(
          10,
          Math.round((Number(parsed.recommendedCodingScoreOutOf10) || (input.execution.success ? 9 : 5)) * 10) / 10
        )
      ),
      failingDiagnosis: String(
        parsed.failingDiagnosis ||
          (input.execution.success
            ? 'All functional and edge-case assertions passed cleanly in isolated execution.'
            : 'One or more test assertions failed; review edge-case boundary handling.')
      ).trim(),
      recruiterNotesBullets: Array.isArray(parsed.recruiterNotesBullets)
        ? parsed.recruiterNotesBullets.slice(0, 4).map(String)
        : [],
      autoFollowUpProbe: {
        shouldTrigger: Boolean(parsed.autoFollowUpProbe?.shouldTrigger),
        probeQuestion: String(
          parsed.autoFollowUpProbe?.probeQuestion ||
            'Walk through how your solution handles boundary conditions and memory pressure at scale.'
        ).trim(),
        recruiterRationale: String(
          parsed.autoFollowUpProbe?.recruiterRationale ||
            'Automated code verifier detected an optimization or boundary discussion opportunity.'
        ).trim(),
        targetEdgeCase: String(
          parsed.autoFollowUpProbe?.targetEdgeCase || 'Boundary & complexity audit'
        ).trim(),
      },
      suggestedEdgeCaseTest: suggestedTest,
      engine: `Gemini Code Verifier Agent (${model})`,
      generatedAt: new Date().toISOString(),
    };
  } catch (err: unknown) {
    throw formatGeminiError(err);
  }
}

export async function generateExecutableEdgeTestsWithGemini(input: {
  questionPrompt: string;
  code: string;
  language: string;
}): Promise<ExecutableUnitTestCase[]> {
  const ai = getAiClient();
  const model = getModelName();

  try {
    const res = await withRetry(() =>
      ai.models.generateContent({
        model,
        contents: `Problem:\n${input.questionPrompt}\n\nCode (${input.language}):\n${input.code.slice(0, 5000)}`,
        config: {
          systemInstruction:
            'Generate 2 additional edge-case unit tests that directly exercise classes or functions defined in the candidate code above. ' +
            'Each `runnerCode` will be wrapped inside `(() => { <runnerCode> })()` AFTER the candidate code runs in an isolated V8 VM. ' +
            'Therefore `runnerCode` MUST use pure JavaScript syntax (no TypeScript types, no imports, no require, no process), invoke the class/function from the candidate code, and MUST end with `return { actual: String(result), passed: booleanExpression };`.',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              tests: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    description: { type: Type.STRING },
                    input: { type: Type.STRING },
                    expected: { type: Type.STRING },
                    runnerCode: { type: Type.STRING },
                  },
                  required: ['description', 'input', 'expected', 'runnerCode'],
                },
              },
            },
            required: ['tests'],
          },
        },
      })
    );

    const parsed = JSON.parse((res.text ?? '{}').trim()) as {
      tests?: Array<Partial<ExecutableUnitTestCase>>;
    };
    const tests = Array.isArray(parsed.tests) ? parsed.tests : [];
    return tests
      .filter(
        (t) =>
          typeof t?.runnerCode === 'string' &&
          t.runnerCode.trim().length > 10 &&
          t.runnerCode.includes('return')
      )
      .slice(0, 3)
      .map((t, idx) => ({
        id: `tc-gen-${Date.now()}-${idx + 1}`,
        description: String(t.description || `Agent Edge Case ${idx + 1}`).trim(),
        input: String(t.input || 'Edge case input').trim(),
        expected: String(t.expected || 'Expected assertion match').trim(),
        runnerCode: String(t.runnerCode).trim(),
        isEdgeCase: true,
      }));
  } catch (err: unknown) {
    throw formatGeminiError(err);
  }
}
