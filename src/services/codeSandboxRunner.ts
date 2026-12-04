import { stripTypeScriptTypes } from 'node:module';
import vm from 'node:vm';

export interface ExecutableUnitTestCase {
  id?: string;
  description: string;
  input: string;
  expected: string;
  runnerCode?: string;
  isEdgeCase?: boolean;
}

export interface ExecutedUnitTestResult {
  id?: string;
  description: string;
  input: string;
  expected: string;
  actual: string;
  passed: boolean;
  durationMs: number;
  isEdgeCase?: boolean;
  error?: string;
}

export interface RealSandboxExecutionResult {
  success: boolean;
  language: 'typescript' | 'javascript' | string;
  runtimeEngine: string;
  stdout: string;
  consoleOutput: string[];
  executionTimeMs: number;
  memoryEstimateKb: number;
  compileError?: string;
  isSimulated?: boolean;
  testResults: ExecutedUnitTestResult[];
  totalPassed: number;
  totalTests: number;
}

const MAX_CODE_BYTES = 25_000;
const MAX_TESTS = 12;
const PER_TEST_TIMEOUT_MS = 250;
const MAX_CONSOLE_LINES = 40;
const MAX_CONSOLE_CHARS = 3500;

function formatValue(val: unknown): string {
  if (val === undefined) return 'undefined';
  if (val === null) return 'null';
  if (typeof val === 'string') return val;
  if (typeof val === 'number' || typeof val === 'boolean' || typeof val === 'bigint') {
    return String(val);
  }
  try {
    return JSON.stringify(val);
  } catch {
    return String(val);
  }
}

/**
 * Strips common ESM module export prefixes so class/function declarations
 * bind cleanly inside an isolated vm.Script evaluation realm.
 */
function stripModuleExports(source: string): string {
  return source
    .replace(/^\s*import\s+[\s\S]*?from\s+['"][^'"]+['"];?\s*$/gm, '// [sandbox] import stripped')
    .replace(/^\s*export\s+default\s+(class|function|async\s+function)\b/gm, '$1')
    .replace(/^\s*export\s+default\s+/gm, 'const __defaultExport = ')
    .replace(/^\s*export\s+(class|function|async\s+function|const|let|var|type|interface|enum)\b/gm, '$1');
}

function createIsolatedContext(consoleLines: string[]): vm.Context {
  let totalChars = 0;
  const pushLog = (level: string, args: unknown[]) => {
    if (consoleLines.length >= MAX_CONSOLE_LINES || totalChars >= MAX_CONSOLE_CHARS) return;
    const formatted = args.map((a) => formatValue(a)).join(' ');
    const line = level === 'log' ? formatted : `[${level}] ${formatted}`;
    const remaining = MAX_CONSOLE_CHARS - totalChars;
    const clipped = line.slice(0, remaining);
    totalChars += clipped.length;
    consoleLines.push(clipped);
  };

  // Null-prototype global scope with only safe pure JS primitives; zero Node/process/require access.
  const sandbox = Object.create(null) as Record<string, unknown>;
  sandbox.Object = Object;
  sandbox.Array = Array;
  sandbox.Map = Map;
  sandbox.Set = Set;
  sandbox.WeakMap = WeakMap;
  sandbox.WeakSet = WeakSet;
  sandbox.Math = Math;
  sandbox.Date = Date;
  sandbox.JSON = JSON;
  sandbox.Number = Number;
  sandbox.String = String;
  sandbox.Boolean = Boolean;
  sandbox.RegExp = RegExp;
  sandbox.Error = Error;
  sandbox.TypeError = TypeError;
  sandbox.RangeError = RangeError;
  sandbox.SyntaxError = SyntaxError;
  sandbox.Symbol = Symbol;
  sandbox.BigInt = BigInt;
  sandbox.parseInt = parseInt;
  sandbox.parseFloat = parseFloat;
  sandbox.isNaN = isNaN;
  sandbox.isFinite = isFinite;
  sandbox.encodeURIComponent = encodeURIComponent;
  sandbox.decodeURIComponent = decodeURIComponent;
  sandbox.console = Object.freeze({
    log: (...args: unknown[]) => pushLog('log', args),
    info: (...args: unknown[]) => pushLog('info', args),
    warn: (...args: unknown[]) => pushLog('warn', args),
    error: (...args: unknown[]) => pushLog('error', args),
  });
  sandbox.__deepEqual = function deepEqual(a: unknown, b: unknown): boolean {
    if (Object.is(a, b)) return true;
    if (typeof a !== typeof b || a === null || b === null) return false;
    if (typeof a !== 'object') return false;
    if (Array.isArray(a) !== Array.isArray(b)) return false;
    if (Array.isArray(a) && Array.isArray(b)) {
      if (a.length !== b.length) return false;
      return a.every((v, i) => deepEqual(v, b[i]));
    }
    const keysA = Object.keys(a as Record<string, unknown>);
    const keysB = Object.keys(b as Record<string, unknown>);
    if (keysA.length !== keysB.length) return false;
    return keysA.every((k) =>
      deepEqual(
        (a as Record<string, unknown>)[k],
        (b as Record<string, unknown>)[k]
      )
    );
  };

  return vm.createContext(sandbox, {
    name: 'IsolatedCandidateCodeRealm',
    codeGeneration: {
      strings: false,
      wasm: false,
    },
  });
}

function transpileCandidateSource(
  rawCode: string,
  language: string
): { jsCode: string; transpileTimeMs: number } {
  const t0 = performance.now();
  const normalized = stripModuleExports(rawCode);
  let jsCode = normalized;

  if (language === 'typescript' || language === 'ts') {
    jsCode = stripTypeScriptTypes(normalized, { mode: 'strip' });
  }

  const transpileTimeMs = Number(Math.max(0.05, performance.now() - t0).toFixed(2));
  return { jsCode, transpileTimeMs };
}

export function executeRealJsTsSandbox(params: {
  code: string;
  language: string;
  testCases?: ExecutableUnitTestCase[];
}): RealSandboxExecutionResult {
  const rawLang = (params.language || 'typescript').toLowerCase().trim();
  const normalizedLang: 'typescript' | 'javascript' | string =
    rawLang === 'ts' || rawLang === 'typescript'
      ? 'typescript'
      : rawLang === 'js' || rawLang === 'javascript'
        ? 'javascript'
        : rawLang;

  const code = typeof params.code === 'string' ? params.code : '';
  if (!code.trim()) {
    return {
      success: false,
      language: normalizedLang,
      runtimeEngine: `Node ${process.version} Isolated VM`,
      stdout: '[Sandbox] Error: Code editor is empty.',
      consoleOutput: [],
      executionTimeMs: 0,
      memoryEstimateKb: 0,
      compileError: 'Code submission cannot be empty.',
      isSimulated: false,
      testResults: [],
      totalPassed: 0,
      totalTests: 0,
    };
  }

  if (code.length > MAX_CODE_BYTES) {
    return {
      success: false,
      language: normalizedLang,
      runtimeEngine: `Node ${process.version} Isolated VM`,
      stdout: `[Sandbox] Error: Submission exceeds maximum size (${MAX_CODE_BYTES} chars).`,
      consoleOutput: [],
      executionTimeMs: 0,
      memoryEstimateKb: 0,
      compileError: `Code exceeds ${MAX_CODE_BYTES} characters.`,
      isSimulated: false,
      testResults: [],
      totalPassed: 0,
      totalTests: 0,
    };
  }

  if (normalizedLang !== 'typescript' && normalizedLang !== 'javascript') {
    return {
      success: false,
      language: normalizedLang,
      runtimeEngine: 'Unsupported Runtime Guard',
      stdout:
        `[Sandbox Notice] Real live execution currently supports TypeScript and JavaScript in the isolated Node VM.\n` +
        `Switch the language dropdown to TypeScript or JavaScript to execute real unit tests and measure live runtime.`,
      consoleOutput: [],
      executionTimeMs: 0,
      memoryEstimateKb: 0,
      compileError: `Real execution requires JavaScript or TypeScript (selected: ${normalizedLang}).`,
      isSimulated: false,
      testResults: [],
      totalPassed: 0,
      totalTests: 0,
    };
  }

  // Defense-in-depth static pattern block before entering VM
  const forbiddenPattern = /\b(process\.exit|child_process|require\s*\(|__dirname|__filename|Bun\.|Deno\.)/;
  const forbiddenMatch = code.match(forbiddenPattern);
  if (forbiddenMatch) {
    return {
      success: false,
      language: normalizedLang,
      runtimeEngine: `Node ${process.version} Isolated VM`,
      stdout: `[Security Guard] Disallowed runtime API referenced: "${forbiddenMatch[0]}".`,
      consoleOutput: [],
      executionTimeMs: 0,
      memoryEstimateKb: 0,
      compileError: `Restricted API not permitted in interview sandbox: ${forbiddenMatch[0]}`,
      isSimulated: false,
      testResults: [],
      totalPassed: 0,
      totalTests: 0,
    };
  }

  let jsCode = '';
  let transpileTimeMs = 0;
  try {
    const transpiled = transpileCandidateSource(code, normalizedLang);
    jsCode = transpiled.jsCode;
    transpileTimeMs = transpiled.transpileTimeMs;
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'TypeScript/JavaScript syntax check failed.';
    return {
      success: false,
      language: normalizedLang,
      runtimeEngine: `Node ${process.version} Isolated VM`,
      stdout: `[Compile Error — ${normalizedLang.toUpperCase()}]\n${message}`,
      consoleOutput: [],
      executionTimeMs: 0,
      memoryEstimateKb: 0,
      compileError: message,
      isSimulated: false,
      testResults: [],
      totalPassed: 0,
      totalTests: 0,
    };
  }

  const heapBefore = process.memoryUsage().heapUsed;
  const consoleOutput: string[] = [];

  // Compile user script once to validate JS syntax before running tests
  let candidateScript: vm.Script;
  try {
    candidateScript = new vm.Script(jsCode, {
      filename: normalizedLang === 'typescript' ? 'candidate.ts' : 'candidate.js',
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Syntax error in submitted code.';
    return {
      success: false,
      language: normalizedLang,
      runtimeEngine: `Node ${process.version} Isolated VM`,
      stdout: `[Syntax Error]\n${message}`,
      consoleOutput: [],
      executionTimeMs: transpileTimeMs,
      memoryEstimateKb: Math.max(128, Math.round(code.length / 8)),
      compileError: message,
      isSimulated: false,
      testResults: [],
      totalPassed: 0,
      totalTests: 0,
    };
  }

  const tests = Array.isArray(params.testCases) ? params.testCases.slice(0, MAX_TESTS) : [];
  const runnableTests = tests.filter((t) => typeof t.runnerCode === 'string' && t.runnerCode.trim().length > 0);
  const results: ExecutedUnitTestResult[] = [];
  let totalExecMs = 0;

  if (runnableTests.length > 0) {
    for (let i = 0; i < runnableTests.length; i++) {
      const tc = runnableTests[i];
      const testLogs: string[] = [];
      const ctx = createIsolatedContext(testLogs);
      const tStart = performance.now();

      try {
        candidateScript.runInContext(ctx, {
          timeout: PER_TEST_TIMEOUT_MS,
          breakOnSigint: true,
        });

        const wrappedAssertion = `(() => {\n${tc.runnerCode}\n})()`;
        const assertScript = new vm.Script(wrappedAssertion, {
          filename: `test-case-${i + 1}.js`,
        });

        const rawOutcome = assertScript.runInContext(ctx, {
          timeout: PER_TEST_TIMEOUT_MS,
          breakOnSigint: true,
        }) as { passed?: boolean; actual?: unknown } | boolean | undefined;

        const durationMs = Number(Math.max(0.02, performance.now() - tStart).toFixed(2));
        totalExecMs += durationMs;

        if (i === 0 && testLogs.length > 0) {
          consoleOutput.push(...testLogs);
        }

        const passed =
          typeof rawOutcome === 'boolean'
            ? rawOutcome
            : Boolean(rawOutcome && typeof rawOutcome === 'object' && rawOutcome.passed);
        const actual =
          typeof rawOutcome === 'boolean'
            ? String(rawOutcome)
            : rawOutcome && typeof rawOutcome === 'object' && 'actual' in rawOutcome
              ? formatValue(rawOutcome.actual)
              : 'No return value from test assertion';

        results.push({
          id: tc.id || `tc-${i + 1}`,
          description: tc.description,
          input: tc.input,
          expected: tc.expected,
          actual,
          passed,
          durationMs,
          isEdgeCase: Boolean(tc.isEdgeCase),
        });
      } catch (err: unknown) {
        const durationMs = Number(Math.max(0.02, performance.now() - tStart).toFixed(2));
        totalExecMs += durationMs;
        const rawErrMsg =
          err instanceof Error ? `${err.name}: ${err.message}` : String(err || 'Runtime failure');
        const friendlyErr =
          rawErrMsg.includes('Script execution timed out')
            ? `Timeout (> ${PER_TEST_TIMEOUT_MS}ms — possible infinite loop)`
            : rawErrMsg;

        results.push({
          id: tc.id || `tc-${i + 1}`,
          description: tc.description,
          input: tc.input,
          expected: tc.expected,
          actual: friendlyErr,
          passed: false,
          durationMs,
          isEdgeCase: Boolean(tc.isEdgeCase),
          error: friendlyErr,
        });
      }
    }
  } else {
    // Standalone smoke execution when no structured assertion runnerCode is provided
    const ctx = createIsolatedContext(consoleOutput);
    const tStart = performance.now();
    try {
      const returnVal = candidateScript.runInContext(ctx, {
        timeout: PER_TEST_TIMEOUT_MS,
        breakOnSigint: true,
      });
      const durationMs = Number(Math.max(0.05, performance.now() - tStart).toFixed(2));
      totalExecMs = durationMs;

      const outputStr =
        consoleOutput.length > 0
          ? consoleOutput.join(' | ')
          : returnVal !== undefined
            ? formatValue(returnVal)
            : 'Compiled & executed cleanly (0 runtime errors)';

      results.push({
        id: 'tc-smoke',
        description: 'Isolated VM Compile & Runtime Smoke Verification',
        input: 'Direct module execution',
        expected: '0 syntax or runtime errors',
        actual: outputStr,
        passed: true,
        durationMs,
        isEdgeCase: false,
      });
    } catch (err: unknown) {
      const durationMs = Number(Math.max(0.05, performance.now() - tStart).toFixed(2));
      totalExecMs = durationMs;
      const errMsg = err instanceof Error ? `${err.name}: ${err.message}` : 'Runtime failure';
      results.push({
        id: 'tc-smoke',
        description: 'Isolated VM Compile & Runtime Smoke Verification',
        input: 'Direct module execution',
        expected: '0 syntax or runtime errors',
        actual: errMsg,
        passed: false,
        durationMs,
        isEdgeCase: false,
        error: errMsg,
      });
    }
  }

  const heapAfter = process.memoryUsage().heapUsed;
  const deltaKb = Math.max(64, Math.round(Math.abs(heapAfter - heapBefore) / 1024));
  const passedCount = results.filter((r) => r.passed).length;
  const totalCount = results.length;
  const success = totalCount > 0 && passedCount === totalCount;
  const roundedTotalMs = Number((transpileTimeMs + totalExecMs).toFixed(2));

  const stdoutLines = [
    `[Real VM Sandbox — ${normalizedLang.toUpperCase()} | Node ${process.version}]`,
    `>>> Transpile & syntax check: ${transpileTimeMs}ms | Isolated V8 context armed (250ms timeout/case)`,
    `>>> Executing ${totalCount} real unit test${totalCount === 1 ? '' : 's'}...`,
    ...results.map(
      (r) =>
        `  ${r.passed ? '✓ PASS' : '✗ FAIL'}${r.isEdgeCase ? ' [EDGE]' : ''}: ${r.description} (${r.durationMs}ms) -> actual: ${r.actual}${
          r.passed ? '' : ` | expected: ${r.expected}`
        }`
    ),
    ...(consoleOutput.length > 0
      ? [`>>> Captured stdout:`, ...consoleOutput.map((line) => `  > ${line}`)]
      : []),
    `>>> Total runtime: ${roundedTotalMs}ms | Sandbox heap delta: ~${deltaKb}KB`,
    success
      ? `>>> Verdict: All ${passedCount}/${totalCount} unit tests passed.`
      : `>>> Verdict: ${passedCount}/${totalCount} passed — inspect failing test cases above.`,
  ];

  return {
    success,
    language: normalizedLang,
    runtimeEngine: `Node ${process.version} Isolated VM`,
    stdout: stdoutLines.join('\n'),
    consoleOutput,
    executionTimeMs: roundedTotalMs,
    memoryEstimateKb: deltaKb,
    isSimulated: false,
    testResults: results,
    totalPassed: passedCount,
    totalTests: totalCount,
  };
}
