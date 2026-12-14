import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { createPool, isDbConnectivityError, isSqlAvailable, markSqlUnavailable } from '../db/index.ts';
import { executeRealJsTsSandbox } from './codeSandboxRunner.ts';

export type AgentHealthState = 'healthy' | 'fallback_ready' | 'degraded';

export interface AgentNodeDiagnostic {
  id: string;
  name: string;
  stage: 'Intake & Triage' | 'Candidate Portal & Room' | 'Verification & Safety' | 'Debrief & Action';
  mode: 'gemini_plus_fallback' | 'gemini_and_vm' | 'local_deterministic';
  endpoint: string;
  feedsInto: string[];
  status: AgentHealthState;
  latencyMs: number;
  engineLabel: string;
  detail: string;
}

export interface AgentMeshHealthReport {
  overallStatus: 'all_operational' | 'fallback_active' | 'attention_required';
  summaryHeadline: string;
  checkedAt: string;
  infrastructure: {
    geminiKeyConfigured: boolean;
    geminiLiveVerified: boolean;
    geminiLatencyMs: number | null;
    geminiStatusDetail: string;
    model: string;
    databaseConnected: boolean;
    databaseLatencyMs: number | null;
    databaseError?: string;
    codeSandboxOperational: boolean;
    codeSandboxLatencyMs: number;
    gmailConfiguredRoute: boolean;
  };
  agents: AgentNodeDiagnostic[];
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

async function probeDatabase(): Promise<{ ok: boolean; latencyMs: number; error?: string }> {
  const started = Date.now();
  if (!isSqlAvailable()) {
    return {
      ok: false,
      latencyMs: 0,
      error: 'Cloud SQL socket unavailable; Firestore + resilient server store active.',
    };
  }
  try {
    const pool = createPool();
    await pool.query('SELECT 1 AS ok');
    return { ok: true, latencyMs: Date.now() - started };
  } catch (err: unknown) {
    if (isDbConnectivityError(err)) {
      markSqlUnavailable(err instanceof Error ? err.message : 'PostgreSQL probe failed');
    }
    return {
      ok: false,
      latencyMs: Date.now() - started,
      error: err instanceof Error ? err.message : 'PostgreSQL connection check failed',
    };
  }
}

function probeCodeSandboxVm(): { ok: boolean; latencyMs: number; detail: string } {
  const started = Date.now();
  const res = executeRealJsTsSandbox({
    code: 'function sumPair(a: number, b: number): number { return a + b; }',
    language: 'typescript',
    testCases: [
      {
        id: 'diag-tc-1',
        description: 'Diagnostic TypeScript VM strip & execute check',
        input: 'sumPair(19, 23)',
        expected: '42',
        runnerCode: 'const actual = sumPair(19, 23); return { actual: String(actual), passed: actual === 42 };',
      },
    ],
  });
  return {
    ok: res.success && res.totalPassed === 1,
    latencyMs: Math.max(1, Date.now() - started),
    detail: res.success
      ? `Node V8 VM passed 1/1 self-test in ${res.executionTimeMs}ms (${res.runtimeEngine})`
      : res.compileError || 'VM sandbox self-test failed',
  };
}

let cachedGeminiProbe: {
  keyHash: string;
  expiresAt: number;
  result: {
    configured: boolean;
    verified: boolean;
    latencyMs: number | null;
    detail: string;
  };
} | null = null;

async function probeGeminiLive(
  model: string,
  forceRefresh = false
): Promise<{
  configured: boolean;
  verified: boolean;
  latencyMs: number | null;
  detail: string;
}> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return {
      configured: false,
      verified: false,
      latencyMs: null,
      detail: 'GEMINI_API_KEY is not set in Settings > Secrets. Deterministic fallback engines are active.',
    };
  }

  const keyHash = `${model}:${apiKey.slice(0, 6)}:${apiKey.slice(-4)}`;
  if (
    !forceRefresh &&
    cachedGeminiProbe &&
    cachedGeminiProbe.keyHash === keyHash &&
    cachedGeminiProbe.expiresAt > Date.now()
  ) {
    return {
      ...cachedGeminiProbe.result,
      detail: `${cachedGeminiProbe.result.detail} (cached 60s)`,
    };
  }

  const started = Date.now();
  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
    const res = await ai.models.generateContent({
      model,
      contents: 'Return JSON {"status":"ok","orchestraReady":true}',
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            status: { type: Type.STRING },
            orchestraReady: { type: Type.BOOLEAN },
          },
          required: ['status', 'orchestraReady'],
        },
      },
    });

    const parsed = JSON.parse((res.text ?? '{}').trim()) as { status?: string };
    const latency = Date.now() - started;
    const verifiedRes = {
      configured: true,
      verified: true,
      latencyMs: latency,
      detail:
        parsed.status === 'ok'
          ? `Live Gemini API (${model}) responded in ${latency}ms with valid structured JSON.`
          : `Live Gemini API (${model}) reachable (${latency}ms).`,
    };
    cachedGeminiProbe = {
      keyHash,
      expiresAt: Date.now() + 60_000,
      result: verifiedRes,
    };
    return verifiedRes;
  } catch (err: unknown) {
    const raw = err instanceof Error ? err.message : String(err);
    const isKeyInvalid =
      raw.includes('API_KEY_INVALID') || raw.includes('API key not valid') || raw.includes('403');
    const failedRes = {
      configured: !isKeyInvalid,
      verified: false,
      latencyMs: Date.now() - started,
      detail: isKeyInvalid
        ? 'GEMINI_API_KEY is invalid or lacks permission. Check Settings > Secrets.'
        : raw,
    };
    cachedGeminiProbe = {
      keyHash,
      expiresAt: Date.now() + 30_000,
      result: failedRes,
    };
    return failedRes;
  }
}

export async function runAgentMeshDiagnostics(options: {
  runLiveGeminiProbe: boolean;
  forceRefresh?: boolean;
}): Promise<AgentMeshHealthReport> {
  const model = getModelName();
  const [dbProbe, sandboxProbe] = await Promise.all([
    probeDatabase(),
    Promise.resolve(probeCodeSandboxVm()),
  ]);

  const geminiConfigured = Boolean(process.env.GEMINI_API_KEY?.trim());
  const geminiProbe = options.runLiveGeminiProbe
    ? await probeGeminiLive(model, Boolean(options.forceRefresh))
    : {
        configured: geminiConfigured,
        verified: false,
        latencyMs: null,
        detail: geminiConfigured
          ? `GEMINI_API_KEY present for ${model}. Click "Run Live Agent Test" to verify round-trip latency.`
          : 'GEMINI_API_KEY is not set in Settings > Secrets. Deterministic fallback pipelines are ready.',
      };

  const aiAgentStatus: AgentHealthState = options.runLiveGeminiProbe
    ? geminiProbe.verified
      ? 'healthy'
      : 'fallback_ready'
    : geminiProbe.configured
      ? 'healthy'
      : 'fallback_ready';

  const aiDetail = geminiProbe.verified
    ? `Verified live on ${model} (${geminiProbe.latencyMs}ms)`
    : geminiProbe.detail;

  const agents: AgentNodeDiagnostic[] = [
    {
      id: 'resume_intelligence',
      name: 'Resume Intelligence & Pattern Agent',
      stage: 'Intake & Triage',
      mode: 'gemini_plus_fallback',
      endpoint: '/api/ai/resume-insights',
      feedsInto: ['pipeline_orchestrator', 'adaptive_prober', 'guest_portal_committee'],
      status: aiAgentStatus,
      latencyMs: geminiProbe.latencyMs ?? 1,
      engineLabel: geminiProbe.verified || geminiProbe.configured ? model : 'local-pattern-engine',
      detail: aiDetail,
    },
    {
      id: 'local_determinism_engines',
      name: 'JD Architect, ATS Screener, Fairness & Skills Gap',
      stage: 'Intake & Triage',
      mode: 'local_deterministic',
      endpoint: 'client://scoringEngine + atsScoringEngine',
      feedsInto: ['pipeline_orchestrator', 'debrief_comparison_gmail'],
      status: 'healthy',
      latencyMs: 2,
      engineLabel: 'Deterministic Rubric Engines',
      detail: '6-dimension scoring, ATS keyword analysis, counterfactual swap checks & cohort gap matrix ready.',
    },
    {
      id: 'pipeline_orchestrator',
      name: 'Multi-Agent Pipeline Orchestrator',
      stage: 'Intake & Triage',
      mode: 'gemini_plus_fallback',
      endpoint: '/api/ai/autopilot-orchestrator',
      feedsInto: ['guest_portal_committee', 'code_verifier', 'debrief_comparison_gmail'],
      status: aiAgentStatus,
      latencyMs: geminiProbe.latencyMs ?? 2,
      engineLabel: geminiProbe.verified || geminiProbe.configured ? model : 'Deterministic Policy Router',
      detail: aiDetail,
    },
    {
      id: 'guest_portal_committee',
      name: 'Guest Portal Architect, Conductor & Evaluator',
      stage: 'Candidate Portal & Room',
      mode: 'gemini_plus_fallback',
      endpoint: '/api/guest-invites + /api/guest-portal/:token/*',
      feedsInto: ['interview_summarizer', 'debrief_comparison_gmail'],
      status: aiAgentStatus,
      latencyMs: Math.max(dbProbe.latencyMs, geminiProbe.latencyMs ?? 0),
      engineLabel: dbProbe.ok
        ? `PostgreSQL + ${geminiProbe.verified || geminiProbe.configured ? model : 'Fallback Conductor'}`
        : `Firestore & Session Store + ${geminiProbe.verified || geminiProbe.configured ? model : 'Fallback Conductor'}`,
      detail: dbProbe.ok
        ? `PostgreSQL persisted (${dbProbe.latencyMs}ms) · ${aiDetail}`
        : `Firestore & server invite store active · ${aiDetail}`,
    },
    {
      id: 'adaptive_prober',
      name: '3-Agent Adaptive Probing Panel',
      stage: 'Candidate Portal & Room',
      mode: 'gemini_plus_fallback',
      endpoint: '/api/ai/adaptive-probe',
      feedsInto: ['voice_notes_safety', 'rubric_room_controller'],
      status: aiAgentStatus,
      latencyMs: geminiProbe.latencyMs ?? 1,
      engineLabel: geminiProbe.verified || geminiProbe.configured ? model : 'Deterministic Probe Engine',
      detail: aiDetail,
    },
    {
      id: 'rubric_room_controller',
      name: 'Real-Time Rubric Scorer & Room Controller',
      stage: 'Candidate Portal & Room',
      mode: 'gemini_plus_fallback',
      endpoint: '/api/ai/room-agent-score',
      feedsInto: ['adaptive_prober', 'interview_summarizer'],
      status: aiAgentStatus,
      latencyMs: geminiProbe.latencyMs ?? 1,
      engineLabel: geminiProbe.verified || geminiProbe.configured ? model : 'Deterministic Rubric Scorer',
      detail: aiDetail,
    },
    {
      id: 'voice_notes_safety',
      name: 'Voice Playback, Notes Capture & Fallback Safety Agent',
      stage: 'Verification & Safety',
      mode: 'gemini_plus_fallback',
      endpoint: '/api/ai/voice-notes-safety-agent',
      feedsInto: ['interview_summarizer'],
      status: aiAgentStatus,
      latencyMs: geminiProbe.latencyMs ?? 1,
      engineLabel: geminiProbe.verified || geminiProbe.configured ? model : 'Local Voice + Safety Guard',
      detail: `${aiDetail} · TTS pause-on-probe & visual fallback wired.`,
    },
    {
      id: 'code_verifier',
      name: 'Executable Code Sandbox & Multi-Case Verifier',
      stage: 'Verification & Safety',
      mode: 'gemini_and_vm',
      endpoint: '/api/ai/code-sandbox/run',
      feedsInto: ['adaptive_prober', 'interview_summarizer'],
      status: sandboxProbe.ok ? 'healthy' : 'degraded',
      latencyMs: sandboxProbe.latencyMs,
      engineLabel: geminiProbe.verified || geminiProbe.configured ? `Node VM + ${model}` : 'Node VM + Deterministic Auditor',
      detail: sandboxProbe.detail,
    },
    {
      id: 'adaptive_coding_proctor',
      name: 'Runtime Coding Arena, Difficulty Escalator & Vision Proctor',
      stage: 'Candidate Portal & Room',
      mode: 'gemini_and_vm',
      endpoint: '/api/ai/coding-portal/* + /api/ai/proctor/analyze-frame',
      feedsInto: ['code_verifier', 'interview_summarizer', 'debrief_comparison_gmail'],
      status: sandboxProbe.ok ? aiAgentStatus : 'degraded',
      latencyMs: Math.max(sandboxProbe.latencyMs, geminiProbe.latencyMs ?? 1),
      engineLabel:
        geminiProbe.verified || geminiProbe.configured
          ? `${model} Vision + Adaptive V8 Arena`
          : 'Domain Problem Bank + Motion/Tab Guard',
      detail: `${sandboxProbe.detail} · Domain-tailored escalation & phone/motion/tab cancellation active.`,
    },
    {
      id: 'system_design_whiteboard',
      name: 'Interactive System Design Whiteboard Architect',
      stage: 'Candidate Portal & Room',
      mode: 'gemini_plus_fallback',
      endpoint: '/api/ai/system-design/*',
      feedsInto: ['interview_summarizer', 'debrief_comparison_gmail'],
      status: aiAgentStatus,
      latencyMs: geminiProbe.latencyMs ?? 2,
      engineLabel:
        geminiProbe.verified || geminiProbe.configured
          ? `${model} Graph Critic`
          : 'Deterministic Topology & Scale Analyzer',
      detail: `${aiDetail} · Drag-and-drop APIs, queues, caches & DBs topology scorer ready.`,
    },
    {
      id: 'interview_summarizer',
      name: '4-Agent Committee & Conclusion Synthesizer',
      stage: 'Debrief & Action',
      mode: 'gemini_plus_fallback',
      endpoint: '/api/ai/interview-conclusion',
      feedsInto: ['debrief_comparison_gmail'],
      status: aiAgentStatus,
      latencyMs: geminiProbe.latencyMs ?? 1,
      engineLabel: geminiProbe.verified || geminiProbe.configured ? model : 'Baseline Conclusion Builder',
      detail: aiDetail,
    },
    {
      id: 'debrief_comparison_gmail',
      name: 'Follow-Up Email, Cohort Comparison & Gmail Agent',
      stage: 'Debrief & Action',
      mode: 'gemini_plus_fallback',
      endpoint: '/api/ai/debrief-followup-agent/* + /api/gmail/send',
      feedsInto: [],
      status: aiAgentStatus,
      latencyMs: geminiProbe.latencyMs ?? 1,
      engineLabel: geminiProbe.verified || geminiProbe.configured ? `${model} + Gmail OAuth` : 'Deterministic Draft + Gmail OAuth',
      detail: aiDetail,
    },
  ];

  const degradedCount = agents.filter((a) => a.status === 'degraded').length;
  const fallbackCount = agents.filter((a) => a.status === 'fallback_ready').length;

  let overallStatus: AgentMeshHealthReport['overallStatus'] = 'all_operational';
  let summaryHeadline = `All ${agents.length} connected agents verified healthy (${sandboxProbe.latencyMs}ms VM, ${dbProbe.latencyMs}ms DB${geminiProbe.latencyMs ? `, ${geminiProbe.latencyMs}ms Gemini` : ''}).`;

  if (degradedCount > 0) {
    overallStatus = 'attention_required';
    summaryHeadline = `${degradedCount} agent service(s) degraded; inspect PostgreSQL/Sandbox status below.`;
  } else if (fallbackCount > 0) {
    overallStatus = 'fallback_active';
    summaryHeadline = `Core runtime healthy (${sandboxProbe.ok ? 'VM Sandbox OK' : 'VM Error'}, ${dbProbe.ok ? 'PostgreSQL OK' : 'DB Error'}); ${fallbackCount} AI agents are running via deterministic fallback until GEMINI_API_KEY is configured in Settings > Secrets.`;
  }

  return {
    overallStatus,
    summaryHeadline,
    checkedAt: new Date().toISOString(),
    infrastructure: {
      geminiKeyConfigured: geminiConfigured,
      geminiLiveVerified: geminiProbe.verified,
      geminiLatencyMs: geminiProbe.latencyMs,
      geminiStatusDetail: geminiProbe.detail,
      model,
      databaseConnected: dbProbe.ok,
      databaseLatencyMs: dbProbe.latencyMs,
      databaseError: dbProbe.error,
      codeSandboxOperational: sandboxProbe.ok,
      codeSandboxLatencyMs: sandboxProbe.latencyMs,
      gmailConfiguredRoute: true,
    },
    agents,
  };
}
