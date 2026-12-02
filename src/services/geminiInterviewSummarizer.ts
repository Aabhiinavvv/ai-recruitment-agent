import { GoogleGenAI, Type, ThinkingLevel } from '@google/genai';
import type {
  AgentCommitteeDebrief,
  AutoInterviewNoteItem,
  InterviewConclusionSummary,
  InterviewRecommendationType,
} from '../types/index.ts';
import { formatInterviewNotesAndConclusionMarkdown } from './interviewNotesService.ts';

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

export interface SummarizeInterviewInput {
  candidateName: string;
  targetRole: string;
  roundLabel: string;
  durationMinutes: number;
  integrityTrustScore?: number;
  recruiterScratchpad?: string;
  rawNotes?: string;
  turns?: Array<{
    questionCategory: string;
    questionText: string;
    answerText: string;
    scoreOutOf10: number;
    panelFeedback?: string;
    timestamp?: string;
    panelistName?: string;
    mode?: 'voice' | 'text' | 'code';
  }>;
}

const VALID_RECOMMENDATIONS = new Set<InterviewRecommendationType>([
  'Strong Hire',
  'Hire',
  'Lean Hire',
  'Lean No Hire',
  'No Hire',
]);

function normalizeVote(raw?: string): InterviewRecommendationType {
  return VALID_RECOMMENDATIONS.has(raw as InterviewRecommendationType)
    ? (raw as InterviewRecommendationType)
    : 'Hire';
}

async function withRetry<T>(fn: () => Promise<T>, maxAttempts = 3): Promise<T> {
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
      await new Promise((resolve) => setTimeout(resolve, 600 * attempt));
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
  return err instanceof Error ? err : new Error(raw || 'Failed to synthesize interview conclusion.');
}

interface SpecialistDebriefOutput {
  vote?: string;
  score?: number;
  keyObservation?: string;
  notableStrengths?: string[];
  flaggedRisks?: string[];
}

interface GeminiInterviewPayload {
  headlineVerdict?: string;
  finalConclusion?: string;
  recommendedOutcome?: string;
  compositeScore?: number;
  calibratedLevel?: string;
  keyStrengths?: string[];
  areasToProbeOrRisks?: string[];
  decisionRationale?: string;
  recommendedNextSteps?: string[];
  questionNotes?: Array<{
    questionCategory?: string;
    questionText?: string;
    candidateSummary?: string;
    keyPointsCaptured?: string[];
    concernsOrFollowUps?: string[];
    scoreOutOf10?: number;
  }>;
}

const PANEL_AGENTS = [
  {
    agentName: 'Dr. Sarah Lin',
    agentTitle: 'Architecture & Systems Agent',
    instruction:
      'You are Dr. Sarah Lin (Principal Systems Architect AI Agent). Evaluate the interview transcript strictly for distributed systems depth, scalability trade-offs, data modeling, and architectural rigor. Vote fairly based strictly on the transcript evidence.',
  },
  {
    agentName: 'Marcus Reynolds',
    agentTitle: 'Execution & Edge-Case Agent',
    instruction:
      'You are Marcus Reynolds (Staff Performance & Execution AI Agent). Evaluate the interview transcript strictly for code/problem-solving correctness, edge cases, failure recovery, latency/performance awareness, and session integrity signals.',
  },
  {
    agentName: 'Elena Rostova',
    agentTitle: 'Leadership & Calibration Agent',
    instruction:
      'You are Elena Rostova (VP of Engineering & Level Bar AI Agent). Evaluate the interview transcript strictly for communication clarity, structured STAR reasoning, ownership mindset, collaboration, and engineering level calibration.',
  },
] as const;

export async function summarizeInterviewWithGemini(
  input: SummarizeInterviewInput
): Promise<{
  autoNotes: AutoInterviewNoteItem[];
  conclusion: InterviewConclusionSummary;
}> {
  const ai = getGeminiClient();
  const model = 'gemini-4-hydrogen';

  const turns = Array.isArray(input.turns) ? input.turns : [];
  const hasTurns = turns.length > 0;
  const hasRaw = Boolean(input.rawNotes && input.rawNotes.trim());

  if (!hasTurns && !hasRaw) {
    throw new Error(
      'Interview transcript turns or raw notes are required to generate interview notes and conclusion.'
    );
  }

  const transcriptBlock = hasTurns
    ? turns
        .map((t, idx) =>
          [
            `Turn ${idx + 1} [${t.questionCategory}] (Panelist: ${t.panelistName || 'AI Committee'}, Score: ${t.scoreOutOf10}/10):`,
            `Question: ${t.questionText}`,
            `Candidate Response: ${t.answerText.slice(0, 3500)}`,
            t.panelFeedback ? `Initial Feedback: ${t.panelFeedback}` : '',
          ]
            .filter(Boolean)
            .join('\n')
        )
        .join('\n\n---\n\n')
    : `Raw Interview Notes:\n${(input.rawNotes || '').trim().slice(0, 14000)}`;

  const baseTranscriptPrompt = [
    `Candidate Name: ${input.candidateName}`,
    `Target Role: ${input.targetRole}`,
    `Round: ${input.roundLabel}`,
    `Duration: ${input.durationMinutes} minutes`,
    typeof input.integrityTrustScore === 'number'
      ? `Environmental Integrity Trust Score: ${input.integrityTrustScore}%`
      : '',
    input.recruiterScratchpad?.trim()
      ? `Recruiter Live Scratchpad:\n${input.recruiterScratchpad.trim()}`
      : '',
    '',
    '--- INTERVIEW TRANSCRIPT / NOTES ---',
    transcriptBlock,
    '--- END ---',
  ]
    .filter(Boolean)
    .join('\n');

  const specialistSchema = {
    type: Type.OBJECT,
    properties: {
      vote: {
        type: Type.STRING,
        description: 'Must be one of: Strong Hire, Hire, Lean Hire, Lean No Hire, No Hire',
      },
      score: {
        type: Type.NUMBER,
        description: 'Score from 0 to 100 from this agent perspective.',
      },
      keyObservation: {
        type: Type.STRING,
        description: 'Concise 1-2 sentence assessment from this agent lens.',
      },
      notableStrengths: {
        type: Type.ARRAY,
        items: { type: Type.STRING },
      },
      flaggedRisks: {
        type: Type.ARRAY,
        items: { type: Type.STRING },
      },
    },
    required: ['vote', 'score', 'keyObservation', 'notableStrengths', 'flaggedRisks'],
  };

  try {
    // STAGE 1: Run all 3 Specialist Panel AI Agents concurrently
    const specialistResults = await Promise.all(
      PANEL_AGENTS.map(async (agent) => {
        const res = await withRetry(() =>
          ai.models.generateContent({
            model,
            contents: baseTranscriptPrompt,
            config: {
              systemInstruction: agent.instruction,
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
              responseMimeType: 'application/json',
              responseSchema: specialistSchema,
            },
          })
        );
        const parsed = JSON.parse((res.text ?? '{}').trim()) as SpecialistDebriefOutput;
        const debrief: AgentCommitteeDebrief = {
          agentName: agent.agentName,
          agentTitle: agent.agentTitle,
          vote: normalizeVote(parsed.vote),
          score: Math.max(0, Math.min(100, Math.round(Number(parsed.score) || 76))),
          keyObservation: String(parsed.keyObservation || '').trim(),
        };
        return {
          debrief,
          strengths: Array.isArray(parsed.notableStrengths) ? parsed.notableStrengths : [],
          risks: Array.isArray(parsed.flaggedRisks) ? parsed.flaggedRisks : [],
        };
      })
    );

    const agentDebriefs: AgentCommitteeDebrief[] = specialistResults.map((r) => r.debrief);

    // STAGE 2: Committee Chair & Scribe Agent synthesizes specialist votes + transcript into final Notes & Conclusion
    const committeeMemos = specialistResults
      .map(
        (r) =>
          `[${r.debrief.agentName} — ${r.debrief.agentTitle}] Vote: ${r.debrief.vote} (${r.debrief.score}/100)\n` +
          `Observation: ${r.debrief.keyObservation}\n` +
          `Strengths: ${r.strengths.join('; ')}\n` +
          `Risks: ${r.risks.join('; ')}`
      )
      .join('\n\n');

    const chairPrompt = [
      `Synthesize the 3 Specialist Panel Agent evaluations and the interview transcript into final structured question notes and a decisive Committee Hiring Conclusion.`,
      baseTranscriptPrompt,
      '',
      '--- SPECIALIST COMMITTEE AGENT DEBRIEFS ---',
      committeeMemos,
    ].join('\n\n');

    const chairRes = await withRetry(() =>
      ai.models.generateContent({
        model,
        contents: chairPrompt,
        config: {
          systemInstruction:
            'You are Agent 4: Hiring Committee Chair & Executive Scribe. ' +
            'Strictly ground every statement in the transcript and the 3 specialist panel agents memos (never invent facts). ' +
            'Produce: (1) questionNotes — concise bulleted notes per question/topic capturing what the candidate actually demonstrated and any concerns or follow-ups; ' +
            '(2) headlineVerdict, finalConclusion (2-4 clear sentences synthesizing committee consensus), recommendedOutcome (Strong Hire | Hire | Lean Hire | Lean No Hire | No Hire), compositeScore (0-100 calibrated across the 3 agent scores), calibratedLevel, keyStrengths, areasToProbeOrRisks, decisionRationale, and concrete recommendedNextSteps.',
          thinkingConfig: {
            thinkingLevel: ThinkingLevel.MEDIUM,
          },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              headlineVerdict: {
                type: Type.STRING,
                description: 'Concise verdict headline, e.g. "Hire (84/100) — L5 Senior Track"',
              },
              finalConclusion: {
                type: Type.STRING,
                description:
                  '2-4 sentence executive conclusion summarizing overall interview performance and committee verdict.',
              },
              recommendedOutcome: {
                type: Type.STRING,
                description: 'Must be exactly one of: Strong Hire, Hire, Lean Hire, Lean No Hire, No Hire',
              },
              compositeScore: {
                type: Type.NUMBER,
                description: 'Overall interview score between 0 and 100.',
              },
              calibratedLevel: {
                type: Type.STRING,
                description: 'Calibrated engineering level (e.g., L4 Mid-Level, L5 Senior, L6 Staff Track).',
              },
              keyStrengths: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              areasToProbeOrRisks: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              decisionRationale: {
                type: Type.STRING,
              },
              recommendedNextSteps: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              questionNotes: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    questionCategory: { type: Type.STRING },
                    questionText: { type: Type.STRING },
                    candidateSummary: { type: Type.STRING },
                    keyPointsCaptured: {
                      type: Type.ARRAY,
                      items: { type: Type.STRING },
                    },
                    concernsOrFollowUps: {
                      type: Type.ARRAY,
                      items: { type: Type.STRING },
                    },
                    scoreOutOf10: { type: Type.NUMBER },
                  },
                  required: [
                    'questionCategory',
                    'questionText',
                    'candidateSummary',
                    'keyPointsCaptured',
                    'concernsOrFollowUps',
                    'scoreOutOf10',
                  ],
                },
              },
            },
            required: [
              'headlineVerdict',
              'finalConclusion',
              'recommendedOutcome',
              'compositeScore',
              'calibratedLevel',
              'keyStrengths',
              'areasToProbeOrRisks',
              'decisionRationale',
              'recommendedNextSteps',
              'questionNotes',
            ],
          },
        },
      })
    );

    const rawJson = (chairRes.text ?? '{}').trim();
    const parsed = JSON.parse(rawJson) as GeminiInterviewPayload;

    const outcome = normalizeVote(parsed.recommendedOutcome);
    const avgAgentScore = Math.round(
      agentDebriefs.reduce((acc, d) => acc + d.score, 0) / Math.max(1, agentDebriefs.length)
    );
    const compositeScore = Math.max(
      0,
      Math.min(100, Math.round(Number(parsed.compositeScore) || avgAgentScore))
    );

    const nowTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const rawQuestionNotes = Array.isArray(parsed.questionNotes) ? parsed.questionNotes : [];
    const autoNotes: AutoInterviewNoteItem[] = rawQuestionNotes.map((qn, idx) => ({
      id: `ai-note-${Date.now()}-${idx}`,
      timestamp: turns[idx]?.timestamp || nowTime,
      questionCategory: String(
        qn.questionCategory || turns[idx]?.questionCategory || input.roundLabel
      ).trim(),
      questionText: String(
        qn.questionText || turns[idx]?.questionText || `Topic ${idx + 1}`
      ).trim(),
      candidateSummary: String(qn.candidateSummary || '').trim(),
      keyPointsCaptured: Array.isArray(qn.keyPointsCaptured)
        ? qn.keyPointsCaptured.map((s) => String(s).trim()).filter(Boolean).slice(0, 4)
        : [],
      concernsOrFollowUps: Array.isArray(qn.concernsOrFollowUps)
        ? qn.concernsOrFollowUps.map((s) => String(s).trim()).filter(Boolean).slice(0, 3)
        : [],
      scoreOutOf10: Math.max(
        1,
        Math.min(10, Number(qn.scoreOutOf10) || turns[idx]?.scoreOutOf10 || 7)
      ),
      panelistName: turns[idx]?.panelistName,
      mode: turns[idx]?.mode,
    }));

    const baseConclusion: Omit<InterviewConclusionSummary, 'formattedNotesMarkdown'> = {
      headlineVerdict: String(parsed.headlineVerdict || `${outcome} (${compositeScore}/100)`).trim(),
      finalConclusion: String(parsed.finalConclusion || '').trim(),
      recommendedOutcome: outcome,
      compositeScore,
      calibratedLevel: String(parsed.calibratedLevel || 'L5 Senior Track').trim(),
      keyStrengths: Array.isArray(parsed.keyStrengths)
        ? parsed.keyStrengths.map((s) => String(s).trim()).filter(Boolean).slice(0, 5)
        : [],
      areasToProbeOrRisks: Array.isArray(parsed.areasToProbeOrRisks)
        ? parsed.areasToProbeOrRisks.map((s) => String(s).trim()).filter(Boolean).slice(0, 5)
        : [],
      decisionRationale: String(parsed.decisionRationale || '').trim(),
      recommendedNextSteps: Array.isArray(parsed.recommendedNextSteps)
        ? parsed.recommendedNextSteps.map((s) => String(s).trim()).filter(Boolean).slice(0, 4)
        : [],
      agentDebriefs,
      engine: `4-Agent Committee (${model})`,
      generatedAt: new Date().toISOString(),
    };

    const formattedNotesMarkdown = formatInterviewNotesAndConclusionMarkdown({
      candidateName: input.candidateName,
      roleTitle: input.targetRole,
      roundLabel: input.roundLabel,
      durationMinutes: input.durationMinutes,
      notes: autoNotes,
      conclusion: baseConclusion,
      recruiterScratchpad: input.recruiterScratchpad,
    });

    return {
      autoNotes,
      conclusion: {
        ...baseConclusion,
        formattedNotesMarkdown,
      },
    };
  } catch (err: unknown) {
    throw formatGeminiError(err);
  }
}
