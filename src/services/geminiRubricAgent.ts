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

export type RoomControllerAction =
  | 'deepen_probe'
  | 'adapt_next_question'
  | 'switch_to_coding'
  | 'advance_next'
  | 'wrap_up_early'
  | 'fast_track_hire';

export interface RubricDimensionScore {
  score: number; // 1-10
  evidence: string;
}

export interface RecruiterProbeHint {
  id: string;
  title: string;
  hintQuestion: string;
  targetDimension: 'Technical Depth' | 'System Design' | 'Communication' | 'Clarity';
  priority: 'high' | 'medium';
}

export interface RoomAgentScoreInput {
  candidateName: string;
  targetRole: string;
  roundType: string;
  currentQuestion: string;
  currentCategory: string;
  candidateAnswer: string;
  turnNumber: number;
  totalQuestions: number;
  integrityTrustScore?: number;
  missingSkills?: string[];
  previousScores?: Array<{
    technicalDepth: number;
    systemDesign: number;
    communication: number;
    clarity: number;
  }>;
}

export interface RoomAgentScoreResult {
  turnScores: {
    technicalDepth: RubricDimensionScore;
    systemDesign: RubricDimensionScore;
    communication: RubricDimensionScore;
    clarity: RubricDimensionScore;
    turnComposite100: number;
    barStatus: 'Exceeds Bar' | 'Meets Bar' | 'Below Bar';
  };
  roomControl: {
    controllerAction: RoomControllerAction;
    actionLabel: string;
    actionRationale: string;
    recommendedPanelistId: 'sarah' | 'marcus' | 'elena';
    recommendedAnswerMode: 'voice' | 'text' | 'code';
    calibrationConfidencePercent: number;
  };
  nextProbeHints: RecruiterProbeHint[];
  engine: string;
  generatedAt: string;
}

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
  return err instanceof Error ? err : new Error(raw || 'Failed to score live answer.');
}

const VALID_ACTIONS = new Set<RoomControllerAction>([
  'deepen_probe',
  'adapt_next_question',
  'switch_to_coding',
  'advance_next',
  'wrap_up_early',
  'fast_track_hire',
]);

function clamp10(n: unknown): number {
  const num = Number(n);
  if (!Number.isFinite(num)) return 7;
  return Math.max(1, Math.min(10, Math.round(num * 10) / 10));
}

export async function runRoomControllerAndRubricAgent(
  input: RoomAgentScoreInput
): Promise<RoomAgentScoreResult> {
  const ai = getGeminiClient();
  const model = 'gemini-4-hydrogen';

  const cleanAnswer = (input.candidateAnswer || '').trim().slice(0, 6000);
  if (!cleanAnswer) {
    throw new Error('Candidate answer is required for real-time rubric scoring.');
  }

  const contextPrompt = [
    `Candidate: ${input.candidateName} | Target Role: ${input.targetRole} | Round: ${input.roundType}`,
    `Progress: Turn ${input.turnNumber} of ${input.totalQuestions}`,
    typeof input.integrityTrustScore === 'number'
      ? `Proctor Integrity Trust Score: ${input.integrityTrustScore}%`
      : '',
    input.missingSkills?.length
      ? `Candidate Missing/Gap Competencies: ${input.missingSkills.slice(0, 8).join(', ')}`
      : '',
    input.previousScores?.length
      ? `Prior Turn Averages -> Tech: ${(input.previousScores.reduce((a, b) => a + b.technicalDepth, 0) / input.previousScores.length).toFixed(1)}, SysDesign: ${(input.previousScores.reduce((a, b) => a + b.systemDesign, 0) / input.previousScores.length).toFixed(1)}, Comm: ${(input.previousScores.reduce((a, b) => a + b.communication, 0) / input.previousScores.length).toFixed(1)}, Clarity: ${(input.previousScores.reduce((a, b) => a + b.clarity, 0) / input.previousScores.length).toFixed(1)}`
      : '',
    `Question (${input.currentCategory}): ${input.currentQuestion}`,
    `Candidate Answer:\n${cleanAnswer}`,
  ]
    .filter(Boolean)
    .join('\n\n');

  try {
    // STAGE 1: Real-Time Rubric Scorer Agent
    const scorerRes = await withRetry(() =>
      ai.models.generateContent({
        model,
        contents: contextPrompt,
        config: {
          systemInstruction:
            'You are Agent 1: Real-Time Interview Rubric Scorer Agent. ' +
            'Score the candidate answer objectively from 1 to 10 across exactly 4 rubric dimensions: ' +
            'technicalDepth, systemDesign, communication, and clarity. ' +
            'Provide a concise 1-sentence grounded evidence note for each dimension based strictly on what the candidate wrote/spoke. Never inflate vague or short answers.',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              technicalDepthScore: { type: Type.NUMBER },
              technicalDepthEvidence: { type: Type.STRING },
              systemDesignScore: { type: Type.NUMBER },
              systemDesignEvidence: { type: Type.STRING },
              communicationScore: { type: Type.NUMBER },
              communicationEvidence: { type: Type.STRING },
              clarityScore: { type: Type.NUMBER },
              clarityEvidence: { type: Type.STRING },
              barStatus: {
                type: Type.STRING,
                description: 'Must be one of: Exceeds Bar, Meets Bar, Below Bar',
              },
            },
            required: [
              'technicalDepthScore',
              'technicalDepthEvidence',
              'systemDesignScore',
              'systemDesignEvidence',
              'communicationScore',
              'communicationEvidence',
              'clarityScore',
              'clarityEvidence',
              'barStatus',
            ],
          },
        },
      })
    );

    const sParsed = JSON.parse((scorerRes.text ?? '{}').trim()) as {
      technicalDepthScore?: number;
      technicalDepthEvidence?: string;
      systemDesignScore?: number;
      systemDesignEvidence?: string;
      communicationScore?: number;
      communicationEvidence?: string;
      clarityScore?: number;
      clarityEvidence?: string;
      barStatus?: string;
    };

    const technicalDepth: RubricDimensionScore = {
      score: clamp10(sParsed.technicalDepthScore),
      evidence: String(sParsed.technicalDepthEvidence || 'Assessed technical accuracy.').trim(),
    };
    const systemDesign: RubricDimensionScore = {
      score: clamp10(sParsed.systemDesignScore),
      evidence: String(sParsed.systemDesignEvidence || 'Assessed architectural scalability.').trim(),
    };
    const communication: RubricDimensionScore = {
      score: clamp10(sParsed.communicationScore),
      evidence: String(sParsed.communicationEvidence || 'Assessed structured articulation.').trim(),
    };
    const clarity: RubricDimensionScore = {
      score: clamp10(sParsed.clarityScore),
      evidence: String(sParsed.clarityEvidence || 'Assessed conciseness and signal clarity.').trim(),
    };

    const turnComposite100 = Math.round(
      ((technicalDepth.score + systemDesign.score + communication.score + clarity.score) / 4) * 10
    );
    const barStatus: 'Exceeds Bar' | 'Meets Bar' | 'Below Bar' =
      sParsed.barStatus === 'Exceeds Bar' || sParsed.barStatus === 'Below Bar'
        ? sParsed.barStatus
        : turnComposite100 >= 82
          ? 'Exceeds Bar'
          : turnComposite100 < 65
            ? 'Below Bar'
            : 'Meets Bar';

    // STAGE 2: Agentic Room Controller Agent (decides room state + generates human recruiter next-probe hints)
    const controllerPrompt = [
      contextPrompt,
      `--- LIVE RUBRIC SCORES ---`,
      `Technical Depth: ${technicalDepth.score}/10 (${technicalDepth.evidence})`,
      `System Design: ${systemDesign.score}/10 (${systemDesign.evidence})`,
      `Communication: ${communication.score}/10 (${communication.evidence})`,
      `Clarity: ${clarity.score}/10 (${clarity.evidence})`,
      `Composite Turn Score: ${turnComposite100}/100 (${barStatus})`,
      '',
      `Panelists available to assign next: "sarah" (Dr. Sarah Lin — Architecture & Scale), "marcus" (Marcus Reynolds — Coding, Concurrency & Edge Cases), "elena" (Elena Rostova — Leadership, Clarity & Bar Calibration).`,
    ].join('\n');

    const controllerRes = await withRetry(() =>
      ai.models.generateContent({
        model,
        contents: controllerPrompt,
        config: {
          systemInstruction:
            'You are Agent 2: Agentic Interview Room Controller. ' +
            'Based on the live rubric scores above, autonomously decide the best next room control action (`controllerAction`: one of deepen_probe, adapt_next_question, switch_to_coding, advance_next, wrap_up_early, fast_track_hire), ' +
            'which panelist (`sarah`, `marcus`, or `elena`) should take lead next to address the weakest or highest-signal area, what answer mode (`voice`, `text`, or `code`) makes sense next, calibration confidence (0-100), ' +
            'and generate 2 to 3 crisp, ready-to-ask Suggested Next-Probe Hints specifically for the human recruiter to click and fire.',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              controllerAction: {
                type: Type.STRING,
                description:
                  'One of: deepen_probe, adapt_next_question, switch_to_coding, advance_next, wrap_up_early, fast_track_hire',
              },
              actionLabel: {
                type: Type.STRING,
                description: 'Short crisp label (e.g., "Hand Mic to Marcus — Probe Concurrency Edge Cases").',
              },
              actionRationale: {
                type: Type.STRING,
                description: '1-2 sentence explanation for why the room controller recommends/executes this action.',
              },
              recommendedPanelistId: {
                type: Type.STRING,
                description: 'One of: sarah, marcus, elena',
              },
              recommendedAnswerMode: {
                type: Type.STRING,
                description: 'One of: voice, text, code',
              },
              calibrationConfidencePercent: {
                type: Type.NUMBER,
                description: 'Confidence in level calibration so far (0-100).',
              },
              nextProbeHints: {
                type: Type.ARRAY,
                description: '2 to 3 tactical next-probe hints for the human recruiter.',
                items: {
                  type: Type.OBJECT,
                  properties: {
                    title: { type: Type.STRING },
                    hintQuestion: { type: Type.STRING },
                    targetDimension: {
                      type: Type.STRING,
                      description: 'One of: Technical Depth, System Design, Communication, Clarity',
                    },
                    priority: {
                      type: Type.STRING,
                      description: 'One of: high, medium',
                    },
                  },
                  required: ['title', 'hintQuestion', 'targetDimension', 'priority'],
                },
              },
            },
            required: [
              'controllerAction',
              'actionLabel',
              'actionRationale',
              'recommendedPanelistId',
              'recommendedAnswerMode',
              'calibrationConfidencePercent',
              'nextProbeHints',
            ],
          },
        },
      })
    );

    const cParsed = JSON.parse((controllerRes.text ?? '{}').trim()) as {
      controllerAction?: string;
      actionLabel?: string;
      actionRationale?: string;
      recommendedPanelistId?: string;
      recommendedAnswerMode?: string;
      calibrationConfidencePercent?: number;
      nextProbeHints?: Array<{
        title?: string;
        hintQuestion?: string;
        targetDimension?: string;
        priority?: string;
      }>;
    };

    const controllerAction: RoomControllerAction = VALID_ACTIONS.has(
      cParsed.controllerAction as RoomControllerAction
    )
      ? (cParsed.controllerAction as RoomControllerAction)
      : 'advance_next';

    const recommendedPanelistId: 'sarah' | 'marcus' | 'elena' =
      cParsed.recommendedPanelistId === 'marcus' || cParsed.recommendedPanelistId === 'elena'
        ? cParsed.recommendedPanelistId
        : 'sarah';

    const recommendedAnswerMode: 'voice' | 'text' | 'code' =
      cParsed.recommendedAnswerMode === 'code' || cParsed.recommendedAnswerMode === 'text'
        ? cParsed.recommendedAnswerMode
        : 'voice';

    const validDim = new Set(['Technical Depth', 'System Design', 'Communication', 'Clarity']);
    const nextProbeHints: RecruiterProbeHint[] = Array.isArray(cParsed.nextProbeHints)
      ? cParsed.nextProbeHints.slice(0, 3).map((h, idx) => ({
          id: `hint-${Date.now()}-${idx}`,
          title: String(h?.title || `Probe Hint ${idx + 1}`).trim(),
          hintQuestion: String(h?.hintQuestion || '').trim(),
          targetDimension: (validDim.has(String(h?.targetDimension))
            ? h?.targetDimension
            : 'Technical Depth') as RecruiterProbeHint['targetDimension'],
          priority: (h?.priority === 'high' ? 'high' : 'medium') as RecruiterProbeHint['priority'],
        })).filter((h) => h.hintQuestion.length > 0)
      : [];

    return {
      turnScores: {
        technicalDepth,
        systemDesign,
        communication,
        clarity,
        turnComposite100,
        barStatus,
      },
      roomControl: {
        controllerAction,
        actionLabel: String(cParsed.actionLabel || 'Advance & Monitor Signal').trim(),
        actionRationale: String(
          cParsed.actionRationale || 'Balanced coverage across live dimensions.'
        ).trim(),
        recommendedPanelistId,
        recommendedAnswerMode,
        calibrationConfidencePercent: Math.max(
          25,
          Math.min(98, Math.round(Number(cParsed.calibrationConfidencePercent) || 68))
        ),
      },
      nextProbeHints,
      engine: `Rubric & Room Control Agents (${model})`,
      generatedAt: new Date().toISOString(),
    };
  } catch (err: unknown) {
    throw formatGeminiError(err);
  }
}
