import { GoogleGenAI } from '@google/genai';
import type {
  CrossRoundConsistencyReport,
  CrossRoundCoverageItem,
  CrossRoundFinding,
  CrossRoundFlagStatus,
  CrossRoundSeverity,
  CrossRoundSourceType,
} from '../types';

let sharedClient: GoogleGenAI | null = null;

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured on the server. Add your Gemini API key in Settings > Secrets.'
    );
  }
  if (!sharedClient) {
    sharedClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: { 'User-Agent': 'aistudio-build' },
      },
    });
  }
  return sharedClient;
}

function clampScore(val: unknown, fallback = 75): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.max(0, Math.min(100, Math.round(val)));
}

function formatGeminiError(err: unknown): Error {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('API_KEY_INVALID') || raw.includes('PERMISSION_DENIED') || raw.includes('403')) {
    return new Error(
      'Gemini API key is invalid or not set. Please check your API key in the Settings > Secrets panel.'
    );
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429')) {
    return new Error(
      'Gemini API quota exceeded. Please try again shortly or check your billing key in Settings > Secrets.'
    );
  }
  if (raw.includes('NOT_FOUND') || raw.includes('404')) {
    return new Error('Selected AI model is currently unavailable. Please verify model configuration.');
  }
  return err instanceof Error ? err : new Error(raw || 'Cross-round consistency audit failed.');
}

async function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  promise.catch(() => {});
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

const VALID_SOURCES = new Set<CrossRoundSourceType>([
  'resume',
  'github',
  'linkedin',
  'screening',
  'live_panel',
  'coding_arena',
  'system_design',
  'pr_review',
]);

const VALID_SEVERITIES = new Set<CrossRoundSeverity>(['critical', 'warning', 'info']);
const VALID_STATUSES = new Set<CrossRoundFlagStatus>(['contradiction', 'unverified_gap', 'aligned']);
const VALID_VERDICTS = new Set<CrossRoundConsistencyReport['trustVerdict']>([
  'High Consistency',
  'Minor Discrepancies',
  'Material Contradictions',
  'Insufficient Cross-Round Data',
]);

export interface CrossRoundAuditServerInput {
  candidateName: string;
  targetRole: string;
  resumeEvidence: string;
  githubEvidence: string;
  linkedinEvidence: string;
  screeningEvidence: string;
  livePanelEvidence: string;
  codingArenaEvidence: string;
  systemDesignEvidence: string;
  prReviewEvidence: string;
  sourcesAnalyzed: CrossRoundCoverageItem[];
}

export async function runCrossRoundConsistencyWithGemini(
  input: CrossRoundAuditServerInput
): Promise<CrossRoundConsistencyReport> {
  const ai = getGeminiClient();
  const model = 'gemini-4-hydrogen';

  const sections = [
    `Candidate: ${input.candidateName.slice(0, 120)} | Target Role: ${input.targetRole.slice(0, 120)}`,
    `--- RESUME EVIDENCE ---\n${input.resumeEvidence.slice(0, 3500) || '(Not provided)'}`,
    `--- GITHUB EVIDENCE ---\n${input.githubEvidence.slice(0, 2200) || '(Not inspected)'}`,
    `--- LINKEDIN EVIDENCE ---\n${input.linkedinEvidence.slice(0, 1500) || '(Not inspected)'}`,
    `--- SCREENING & RECRUITER NOTES ---\n${input.screeningEvidence.slice(0, 2000) || '(Not available)'}`,
    `--- LIVE PANEL INTERVIEW FEEDBACK & TRANSCRIPT ---\n${input.livePanelEvidence.slice(0, 3500) || '(Not completed)'}`,
    `--- CODING ARENA ---\n${input.codingArenaEvidence.slice(0, 2000) || '(Not completed)'}`,
    `--- SYSTEM DESIGN WHITEBOARD ---\n${input.systemDesignEvidence.slice(0, 2000) || '(Not completed)'}`,
    `--- PR REVIEW & DEBUG LAB ---\n${input.prReviewEvidence.slice(0, 2000) || '(Not completed)'}`,
  ].join('\n\n');

  const systemInstruction =
    'You are an impartial Hiring Calibration Auditor running an Automated Cross-Round Consistency Check. ' +
    'Compare specific claims, experience years, technical depth, architecture ownership, and skill scores across ALL available rounds ' +
    '(Resume, GitHub, LinkedIn, Screening, Live Panel, Coding Arena, System Design, PR Review & Debug). ' +
    'STRICT GROUNDING RULES: ' +
    '(1) Never fabricate quotes, years, repos, or scores that are not explicitly present in the provided evidence. ' +
    '(2) Label a finding "contradiction" only when two sources genuinely conflict (e.g., strong resume claim vs weak observed score/answer or absent practical depth). ' +
    '(3) Label a finding "unverified_gap" when a prominent claim has not yet been backed up by public repos or completed rounds. ' +
    '(4) Label a finding "aligned" when two distinct sources independently confirm a capability. ' +
    '(5) Assign "critical" severity only to high-impact technical/integrity contradictions that affect the hiring decision. ' +
    '(6) Give each finding a crisp recommendedProbe for the hiring manager or next interviewer. ' +
    '(7) Return trustVerdict="Insufficient Cross-Round Data" only if fewer than 2 sources contain real evidence. ' +
    '(8) Avoid bias against career gaps, demographics, or writing styles; evaluate purely factual consistency of claims and competencies.';

  try {
    const interaction = await withTimeout(
      ai.interactions.create({
        model,
        input: sections,
        system_instruction: systemInstruction,
        generation_config: { thinking_level: 'low' },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              consistencyScore: { type: 'integer' },
              trustVerdict: {
                type: 'string',
                enum: [
                  'High Consistency',
                  'Minor Discrepancies',
                  'Material Contradictions',
                  'Insufficient Cross-Round Data',
                ],
              },
              executiveSummary: { type: 'string' },
              findings: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    claimTopic: { type: 'string' },
                    severity: { type: 'string', enum: ['critical', 'warning', 'info'] },
                    status: { type: 'string', enum: ['contradiction', 'unverified_gap', 'aligned'] },
                    sourceA: {
                      type: 'string',
                      enum: [
                        'resume',
                        'github',
                        'linkedin',
                        'screening',
                        'live_panel',
                        'coding_arena',
                        'system_design',
                        'pr_review',
                      ],
                    },
                    sourceAQuote: { type: 'string' },
                    sourceB: {
                      type: 'string',
                      enum: [
                        'resume',
                        'github',
                        'linkedin',
                        'screening',
                        'live_panel',
                        'coding_arena',
                        'system_design',
                        'pr_review',
                      ],
                    },
                    sourceBQuote: { type: 'string' },
                    explanation: { type: 'string' },
                    recommendedProbe: { type: 'string' },
                  },
                  required: [
                    'claimTopic',
                    'severity',
                    'status',
                    'sourceA',
                    'sourceAQuote',
                    'sourceB',
                    'sourceBQuote',
                    'explanation',
                    'recommendedProbe',
                  ],
                },
              },
            },
            required: ['consistencyScore', 'trustVerdict', 'executiveSummary', 'findings'],
          },
        },
      }),
      22000,
      'Cross-Round Consistency Check'
    );

    const parsed = JSON.parse(interaction.output_text?.trim() || '{}') as {
      consistencyScore?: number;
      trustVerdict?: string;
      executiveSummary?: string;
      findings?: Array<Record<string, unknown>>;
    };

    const rawFindings = Array.isArray(parsed.findings) ? parsed.findings : [];
    const findings: CrossRoundFinding[] = rawFindings.slice(0, 12).map((item, idx) => {
      const sourceA = VALID_SOURCES.has(String(item.sourceA) as CrossRoundSourceType)
        ? (String(item.sourceA) as CrossRoundSourceType)
        : 'resume';
      const sourceB = VALID_SOURCES.has(String(item.sourceB) as CrossRoundSourceType)
        ? (String(item.sourceB) as CrossRoundSourceType)
        : 'live_panel';
      const status = VALID_STATUSES.has(String(item.status) as CrossRoundFlagStatus)
        ? (String(item.status) as CrossRoundFlagStatus)
        : 'unverified_gap';
      const severity = VALID_SEVERITIES.has(String(item.severity) as CrossRoundSeverity)
        ? (String(item.severity) as CrossRoundSeverity)
        : status === 'contradiction'
          ? 'warning'
          : 'info';

      return {
        id: `crc-${Date.now()}-${idx}`,
        claimTopic: String(item.claimTopic || 'Technical Claim').trim().slice(0, 120),
        severity,
        status,
        sourceA,
        sourceAQuote: String(item.sourceAQuote || '').trim().slice(0, 320),
        sourceB,
        sourceBQuote: String(item.sourceBQuote || '').trim().slice(0, 320),
        explanation: String(item.explanation || '').trim().slice(0, 420),
        recommendedProbe: String(item.recommendedProbe || '').trim().slice(0, 280),
      };
    });

    const contradictionCount = findings.filter((f) => f.status === 'contradiction').length;
    const verifiedAlignmentCount = findings.filter((f) => f.status === 'aligned').length;

    const rawVerdict = String(parsed.trustVerdict || '');
    const trustVerdict: CrossRoundConsistencyReport['trustVerdict'] = VALID_VERDICTS.has(
      rawVerdict as CrossRoundConsistencyReport['trustVerdict']
    )
      ? (rawVerdict as CrossRoundConsistencyReport['trustVerdict'])
      : contradictionCount >= 2
        ? 'Material Contradictions'
        : contradictionCount === 1
          ? 'Minor Discrepancies'
          : 'High Consistency';

    return {
      consistencyScore: clampScore(parsed.consistencyScore, contradictionCount > 0 ? 60 : 86),
      trustVerdict,
      executiveSummary: String(
        parsed.executiveSummary ||
          'Cross-round signals compared across all available assessment sources.'
      )
        .trim()
        .slice(0, 600),
      contradictionCount,
      verifiedAlignmentCount,
      sourcesAnalyzed: input.sourcesAnalyzed,
      findings,
      engine: `Gemini Cross-Round Auditor (${model})`,
      checkedAt: new Date().toISOString(),
    };
  } catch (err: unknown) {
    throw formatGeminiError(err);
  }
}
