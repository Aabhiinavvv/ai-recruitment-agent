import { GoogleGenAI, Type, ThinkingLevel } from '@google/genai';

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
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return sharedClient;
}

export type AdaptiveProbeType =
  | 'weak_spot'
  | 'edge_case'
  | 'resume_claim'
  | 'github_repo'
  | 'linkedin_claim'
  | 'vague_depth'
  | 'scale_tradeoff'
  | 'follow_up';

export type AnswerQualityFlag =
  | 'solid'
  | 'vague'
  | 'rehearsed'
  | 'evasive'
  | 'contradicts_profile';

export interface AdaptiveProbeInput {
  candidateName: string;
  targetRole: string;
  roundType: string;
  panelistName: string;
  panelistFocusArea?: string;
  mode: 'submit_answer' | 'live_interject';
  currentQuestion: string;
  currentCategory: string;
  candidateAnswer: string;
  resumeExcerpt?: string;
  resumeSummary?: string;
  candidateSkills?: string[];
  missingSkills?: string[];
  previousTurns?: Array<{
    question: string;
    answerExcerpt: string;
    scoreOutOf10: number;
  }>;
  nextPresetQuestion?: string;
  githubReposSummary?: string;
  linkedinClaimsSummary?: string;
  resumeGapTargets?: string[];
  profileVerdictSummary?: string;
  activeQuestionSource?: string;
}

export interface AgentDeliberationNote {
  agentName: string;
  agentRole: string;
  signal: 'concern' | 'probe' | 'verified';
  finding: string;
}

export interface AdaptiveProbeResult {
  shouldProbeNow: boolean;
  probeType: AdaptiveProbeType;
  probeReason: string;
  followUpQuestion: string;
  targetSignal: string;
  detectedGaps: string[];
  adaptiveNextQuestion?: {
    category: string;
    question: string;
    contextHint: string;
    expectedKeyPoints: string[];
    rationale: string;
  };
  agentDeliberation: AgentDeliberationNote[];
  answerQualityFlag?: AnswerQualityFlag;
  vaguenessScore?: number;
  vaguenessReason?: string;
  engine: string;
  generatedAt: string;
}

const VALID_PROBE_TYPES = new Set<AdaptiveProbeType>([
  'weak_spot',
  'edge_case',
  'resume_claim',
  'github_repo',
  'linkedin_claim',
  'vague_depth',
  'scale_tradeoff',
  'follow_up',
]);

const VALID_QUALITY_FLAGS = new Set<AnswerQualityFlag>([
  'solid',
  'vague',
  'rehearsed',
  'evasive',
  'contradicts_profile',
]);

async function withRetry<T>(fn: () => Promise<T>, maxAttempts = 2): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err: unknown) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isTransient =
        msg.includes('429') ||
        msg.includes('503') ||
        msg.includes('UNAVAILABLE') ||
        msg.includes('RESOURCE_EXHAUSTED');

      if (!isTransient || attempt === maxAttempts) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, 450 * attempt));
    }
  }
  throw lastError;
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
  try {
    const parsed = JSON.parse(raw);
    const msg = parsed?.error?.message;
    if (typeof msg === 'string' && msg.trim()) {
      return new Error(msg.trim());
    }
  } catch {
    // non-json error
  }
  return err instanceof Error ? err : new Error(raw || 'Failed to generate adaptive follow-up probe.');
}

interface SpecialistAgentOutput {
  signal?: string;
  finding?: string;
  suspectedGaps?: string[];
  recommendedProbeAngle?: string;
}

interface LeadOrchestratorOutput {
  shouldProbeNow?: boolean;
  probeType?: string;
  probeReason?: string;
  followUpQuestion?: string;
  targetSignal?: string;
  detectedGaps?: string[];
  leadAgentFinding?: string;
  answerQualityFlag?: string;
  vaguenessScore?: number;
  vaguenessReason?: string;
  shouldAdaptNextQuestion?: boolean;
  adaptiveNextQuestion?: {
    category?: string;
    question?: string;
    contextHint?: string;
    expectedKeyPoints?: string[];
    rationale?: string;
  };
}

function normalizeSignal(raw?: string): 'concern' | 'probe' | 'verified' {
  if (raw === 'concern' || raw === 'probe' || raw === 'verified') return raw;
  return 'probe';
}

export async function generateAdaptiveProbeWithGemini(
  input: AdaptiveProbeInput
): Promise<AdaptiveProbeResult> {
  const ai = getGeminiClient();
  const model = 'gemini-4-hydrogen';

  const cleanAnswer = (input.candidateAnswer || '').trim().slice(0, 6000);
  const cleanQuestion = (input.currentQuestion || '').trim().slice(0, 1200);
  if (!cleanQuestion) {
    throw new Error('Current interview question is required to generate an adaptive probe.');
  }
  if (!cleanAnswer && input.mode === 'submit_answer') {
    throw new Error('Candidate answer is required to analyze for adaptive follow-up probing.');
  }

  const sharedContext = [
    `Mode: ${input.mode === 'live_interject' ? 'LIVE INTERJECTION (mid-answer)' : 'POST-ANSWER TURN'}`,
    `Candidate: ${input.candidateName} | Target Role: ${input.targetRole} | Round: ${input.roundType}`,
    input.candidateSkills?.length
      ? `Candidate Skills: ${input.candidateSkills.slice(0, 15).join(', ')}`
      : '',
    input.missingSkills?.length
      ? `Missing Role Skills / Weaknesses: ${input.missingSkills.slice(0, 8).join(', ')}`
      : '',
    input.profileVerdictSummary
      ? `Digital Profile Audit: ${input.profileVerdictSummary.slice(0, 400)}`
      : '',
    input.githubReposSummary
      ? `Inspected GitHub Repositories (cite exact repo names when cross-examining):\n${input.githubReposSummary.slice(0, 2000)}`
      : '',
    input.linkedinClaimsSummary
      ? `LinkedIn & Profile Claims:\n${input.linkedinClaimsSummary.slice(0, 1400)}`
      : '',
    input.resumeGapTargets?.length
      ? `Unverified Resume Claims / Bullet Gaps: ${input.resumeGapTargets.slice(0, 8).join(', ')}`
      : '',
    input.resumeSummary
      ? `Resume Insight Summary: ${input.resumeSummary.slice(0, 900)}`
      : '',
    input.resumeExcerpt
      ? `Resume Excerpt:\n${input.resumeExcerpt.slice(0, 2600)}`
      : '',
    input.previousTurns?.length
      ? `Earlier Turns:\n${input.previousTurns
          .map(
            (t, idx) =>
              `- Q${idx + 1} (${t.scoreOutOf10}/10): ${t.question} | Ans: ${t.answerExcerpt.slice(0, 220)}`
          )
          .join('\n')}`
      : '',
    input.activeQuestionSource
      ? `Active Question Evidence Source: ${input.activeQuestionSource}`
      : '',
    `Active Question (${input.currentCategory}): ${cleanQuestion}`,
    cleanAnswer
      ? `Candidate Current Answer / Draft:\n${cleanAnswer}`
      : 'Candidate has not entered substantial response yet; evaluate resume/GitHub claims against the active question.',
  ]
    .filter(Boolean)
    .join('\n\n');

  const specialistSchema = {
    type: Type.OBJECT,
    properties: {
      signal: {
        type: Type.STRING,
        description: 'Must be one of: concern, probe, verified',
      },
      finding: {
        type: Type.STRING,
        description: 'Crisp 1-2 sentence finding grounded strictly in the resume or answer.',
      },
      suspectedGaps: {
        type: Type.ARRAY,
        items: { type: Type.STRING },
        description: '1 to 2 short gaps or verification targets.',
      },
      recommendedProbeAngle: {
        type: Type.STRING,
        description: 'Specific angle to probe next if needed.',
      },
    },
    required: ['signal', 'finding', 'suspectedGaps', 'recommendedProbeAngle'],
  };

  try {
    // STAGE 1: Two Specialist AI Agents execute concurrently in parallel
    const [claimRes, criticRes] = await Promise.all([
      withRetry(() =>
        ai.models.generateContent({
          model,
          contents: sharedContext,
          config: {
            systemInstruction:
              'You are Agent 1: Resume, GitHub & Claims Verifier Agent. ' +
              'Cross-check the candidate live answer against their inspected GitHub repositories, LinkedIn claims, resume bullet gaps, and missing role skills. ' +
              'Call out when an answer avoids mentioning real trade-offs or contradicts what they actually built on GitHub/LinkedIn. Keep findings concise and strictly grounded.',
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: 'application/json',
            responseSchema: specialistSchema,
          },
        })
      ),
      withRetry(() =>
        ai.models.generateContent({
          model,
          contents: sharedContext,
          config: {
            systemInstruction:
              'You are Agent 2: Technical Depth & Authenticity Critic Agent. ' +
              'Audit the candidate live answer for BOTH engineering rigor AND whether it sounds vague, buzzword-heavy, textbook/rehearsed, or evasive (lacking concrete metrics, failure modes, trade-offs, or real "what broke first" stories). ' +
              'Flag clearly when an answer sounds rehearsed rather than lived experience.',
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: 'application/json',
            responseSchema: specialistSchema,
          },
        })
      ),
    ]);

    const claimOutput = JSON.parse((claimRes.text ?? '{}').trim()) as SpecialistAgentOutput;
    const criticOutput = JSON.parse((criticRes.text ?? '{}').trim()) as SpecialistAgentOutput;

    // STAGE 2: Lead Panelist Orchestrator Agent synthesizes both specialist agents
    const orchestratorPrompt = [
      sharedContext,
      `--- SPECIALIST AGENT DELIBERATION ---`,
      `[Claim Verifier Agent | Signal: ${claimOutput.signal || 'probe'}]: ${claimOutput.finding || ''} | Gaps: ${(claimOutput.suspectedGaps || []).join('; ')} | Angle: ${claimOutput.recommendedProbeAngle || ''}`,
      `[Technical Critic Agent | Signal: ${criticOutput.signal || 'probe'}]: ${criticOutput.finding || ''} | Gaps: ${(criticOutput.suspectedGaps || []).join('; ')} | Angle: ${criticOutput.recommendedProbeAngle || ''}`,
      input.nextPresetQuestion
        ? `Upcoming Preset Next Question (can be adapted if warranted): ${input.nextPresetQuestion}`
        : '',
    ]
      .filter(Boolean)
      .join('\n\n');

    const leadRes = await withRetry(() =>
      ai.models.generateContent({
        model,
        contents: orchestratorPrompt,
        config: {
          systemInstruction:
            `You are Agent 3: Lead Panelist Orchestrator (${input.panelistName}${input.panelistFocusArea ? `, Focus: ${input.panelistFocusArea}` : ''}). ` +
            'Weigh the findings from the Claim Verifier Agent and Technical Critic Agent. ' +
            'Classify answerQualityFlag as one of: "solid", "vague", "rehearsed", "evasive", or "contradicts_profile", and score vaguenessScore from 0 (hyper-specific lived engineering) to 100 (generic textbook/buzzwords). ' +
            'In live_interject mode, ALWAYS set shouldProbeNow=true with a crisp 1-2 sentence spoken cross-examination interjection. ' +
            'In submit_answer mode, AUTOMATICALLY set shouldProbeNow=true whenever answerQualityFlag is vague/rehearsed/evasive/contradicts_profile, vaguenessScore >= 55, OR either specialist surfaced an unverified GitHub/LinkedIn/resume claim or missing edge case. ' +
            'When citing a GitHub repo or LinkedIn claim, name it directly (e.g., "In your distributed-cache repo, what broke first?"). ' +
            'Optionally set shouldAdaptNextQuestion=true with a tailored adaptiveNextQuestion targeting unresolved GitHub/LinkedIn/resume gaps.',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              shouldProbeNow: { type: Type.BOOLEAN },
              probeType: {
                type: Type.STRING,
                description:
                  'One of: weak_spot, edge_case, resume_claim, github_repo, linkedin_claim, vague_depth, scale_tradeoff, follow_up',
              },
              probeReason: { type: Type.STRING },
              followUpQuestion: { type: Type.STRING },
              targetSignal: { type: Type.STRING },
              detectedGaps: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              answerQualityFlag: {
                type: Type.STRING,
                description: 'One of: solid, vague, rehearsed, evasive, contradicts_profile',
              },
              vaguenessScore: {
                type: Type.INTEGER,
                description: '0 (concrete lived engineering) to 100 (generic/rehearsed buzzwords).',
              },
              vaguenessReason: {
                type: Type.STRING,
                description: 'Short 1-sentence reason explaining why the answer felt solid, vague, rehearsed, or contradictory.',
              },
              leadAgentFinding: {
                type: Type.STRING,
                description: '1-sentence synthesis note from the Lead Panelist Orchestrator.',
              },
              shouldAdaptNextQuestion: { type: Type.BOOLEAN },
              adaptiveNextQuestion: {
                type: Type.OBJECT,
                properties: {
                  category: { type: Type.STRING },
                  question: { type: Type.STRING },
                  contextHint: { type: Type.STRING },
                  expectedKeyPoints: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                  },
                  rationale: { type: Type.STRING },
                },
                required: ['category', 'question', 'contextHint', 'expectedKeyPoints', 'rationale'],
              },
            },
            required: [
              'shouldProbeNow',
              'probeType',
              'probeReason',
              'followUpQuestion',
              'targetSignal',
              'detectedGaps',
              'answerQualityFlag',
              'vaguenessScore',
              'vaguenessReason',
              'leadAgentFinding',
              'shouldAdaptNextQuestion',
            ],
          },
        },
      })
    );

    const parsed = JSON.parse((leadRes.text ?? '{}').trim()) as LeadOrchestratorOutput;
    const probeType: AdaptiveProbeType = VALID_PROBE_TYPES.has(
      parsed.probeType as AdaptiveProbeType
    )
      ? (parsed.probeType as AdaptiveProbeType)
      : 'follow_up';

    const shouldAdaptNext =
      Boolean(parsed.shouldAdaptNextQuestion) &&
      Boolean(parsed.adaptiveNextQuestion?.question?.trim());

    const answerQualityFlag: AnswerQualityFlag = VALID_QUALITY_FLAGS.has(
      parsed.answerQualityFlag as AnswerQualityFlag
    )
      ? (parsed.answerQualityFlag as AnswerQualityFlag)
      : 'solid';
    const vaguenessScore =
      typeof parsed.vaguenessScore === 'number' && Number.isFinite(parsed.vaguenessScore)
        ? Math.max(0, Math.min(100, Math.round(parsed.vaguenessScore)))
        : answerQualityFlag === 'solid'
          ? 22
          : 68;
    const isDepthProbeMandatory =
      answerQualityFlag === 'vague' ||
      answerQualityFlag === 'rehearsed' ||
      answerQualityFlag === 'evasive' ||
      answerQualityFlag === 'contradicts_profile' ||
      vaguenessScore >= 55;

    const shouldProbeNow =
      input.mode === 'live_interject'
        ? true
        : Boolean(parsed.shouldProbeNow) || isDepthProbeMandatory;

    const agentDeliberation: AgentDeliberationNote[] = [
      {
        agentName: 'Claim Verifier Agent',
        agentRole: 'Resume, GitHub & LinkedIn Auditor',
        signal: normalizeSignal(claimOutput.signal),
        finding: String(claimOutput.finding || 'Checked answer against resume, GitHub, and LinkedIn claims.').trim(),
      },
      {
        agentName: 'Technical Critic Agent',
        agentRole: 'Depth & Authenticity Reviewer',
        signal: isDepthProbeMandatory ? 'concern' : normalizeSignal(criticOutput.signal),
        finding: String(criticOutput.finding || 'Audited engineering depth, trade-offs, and specificity.').trim(),
      },
      {
        agentName: input.panelistName || 'Lead Panelist Agent',
        agentRole: 'Lead Orchestrator',
        signal: shouldProbeNow ? 'probe' : 'verified',
        finding: String(
          parsed.leadAgentFinding ||
            parsed.probeReason ||
            'Synthesized specialist memos into final probing decision.'
        ).trim(),
      },
    ];

    return {
      shouldProbeNow,
      probeType,
      probeReason: String(
        parsed.probeReason || 'Targeted follow-up synthesized by 3-agent committee.'
      ).trim(),
      followUpQuestion: String(parsed.followUpQuestion || '').trim(),
      targetSignal: String(parsed.targetSignal || 'Technical & Profile Cross-Examination').trim(),
      detectedGaps: Array.isArray(parsed.detectedGaps)
        ? parsed.detectedGaps.map((g) => String(g).trim()).filter(Boolean).slice(0, 3)
        : [],
      adaptiveNextQuestion:
        shouldAdaptNext && parsed.adaptiveNextQuestion
          ? {
              category: String(parsed.adaptiveNextQuestion.category || input.currentCategory).trim(),
              question: String(parsed.adaptiveNextQuestion.question || '').trim(),
              contextHint: String(parsed.adaptiveNextQuestion.contextHint || '').trim(),
              expectedKeyPoints: Array.isArray(parsed.adaptiveNextQuestion.expectedKeyPoints)
                ? parsed.adaptiveNextQuestion.expectedKeyPoints
                    .map((k) => String(k).trim())
                    .filter(Boolean)
                    .slice(0, 4)
                : [],
              rationale: String(
                parsed.adaptiveNextQuestion.rationale ||
                  'Adapted from specialist agent findings.'
              ).trim(),
            }
          : undefined,
      agentDeliberation,
      answerQualityFlag,
      vaguenessScore,
      vaguenessReason: String(
        parsed.vaguenessReason ||
          (isDepthProbeMandatory
            ? 'Response lacked concrete metrics, failure details, or real trade-offs.'
            : 'Response demonstrated concrete technical specifics.')
      ).trim(),
      engine: `Multi-Agent Cross-Exam Panel (${model})`,
      generatedAt: new Date().toISOString(),
    };
  } catch (err: unknown) {
    throw formatGeminiError(err);
  }
}
