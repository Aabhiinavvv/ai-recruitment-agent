import { GoogleGenAI, Type, ThinkingLevel } from '@google/genai';
import type {
  AutoInterviewNoteItem,
  GuestAnswerRecord,
  GuestIntegrityReport,
  GuestPortalQuestion,
  InterviewCompetencyScores,
  InterviewConclusionSummary,
  InterviewRecommendationType,
} from '../types/index.ts';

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
  return err instanceof Error ? err : new Error(raw || 'Guest Portal AI request failed.');
}

// ============================================================================
// AGENT 1: Guest Invite Architect Agent
// Generates a safe, personalized candidate interview packet for the guest route
// ============================================================================
export interface GenerateGuestSessionInput {
  candidateName: string;
  targetRole: string;
  companyName: string;
  roundType: string;
  resumeSummary?: string;
  candidateSkills?: string[];
  missingSkills?: string[];
}

export interface GenerateGuestSessionResult {
  agentOpeningBrief: string;
  questions: GuestPortalQuestion[];
}

export async function generateGuestPortalSession(
  input: GenerateGuestSessionInput
): Promise<GenerateGuestSessionResult> {
  const ai = getGeminiClient();
  const model = 'gemini-4-hydrogen';

  const prompt = [
    `Company: ${input.companyName}`,
    `Target Role: ${input.targetRole}`,
    `Round Format: ${input.roundType}`,
    `Candidate First Name: ${input.candidateName.split(' ')[0] || 'Candidate'}`,
    input.candidateSkills?.length
      ? `Candidate Uploaded Resume Tech Stack (HIGHEST PRIORITY FOR QUESTION DOMAIN): ${input.candidateSkills.slice(0, 12).join(', ')}`
      : '',
    input.missingSkills?.length
      ? `Secondary Focus Areas: ${input.missingSkills.slice(0, 5).join(', ')}`
      : '',
    input.resumeSummary
      ? `Uploaded Resume Context Summary (DO NOT reveal internal scores or critical labels to candidate): ${input.resumeSummary.slice(0, 800)}`
      : '',
  ]
    .filter(Boolean)
    .join('\n');

  try {
    const res = await withRetry(() =>
      ai.models.generateContent({
        model,
        contents: prompt,
        config: {
          systemInstruction:
            'You are Agent 1: Self-Adapting Guest Interview Architect. Design a clean, locked-down 4-question online candidate interview packet for an asynchronous/live guest portal. ' +
            'Write an encouraging, professional 2-3 sentence `agentOpeningBrief` welcoming the candidate to the assessment room (NEVER leak internal ATS scores, weaknesses, or private recruiter notes). ' +
            'CRITICAL SELF-ADAPTATION RULE: Tailor the questions directly to the candidate\'s uploaded resume and detected tech stack (`Candidate Uploaded Resume Tech Stack` and `Uploaded Resume Context Summary`). For example, if the resume reflects Backend (Node.js, Go, Kafka, SQL, Redis), ask Backend coding & systems questions; if it reflects AI/ML (PyTorch, LLM, RAG, Transformers, Embeddings), ask AI/ML coding & modeling questions; if Data Science, ask statistical/data questions. ' +
            'For `coding` or `technical` rounds, include 1 coding question with `answerType: "code"`, clean starter code, language set to `"typescript"` or `"javascript"` (so it executes in our real sandbox VM), and 3-4 `testCases` where each testCase `runnerCode` is valid JavaScript wrapped inside `(() => { <runnerCode> })()` that invokes the starter class/function and ends with `return { actual: String(...), passed: boolean };`. ' +
            'Keep each question focused and realistic for a 3-minute candidate response.',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              agentOpeningBrief: { type: Type.STRING },
              questions: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    category: { type: Type.STRING },
                    question: { type: Type.STRING },
                    hintForCandidate: { type: Type.STRING },
                    recommendedTimeSec: { type: Type.NUMBER },
                    answerType: {
                      type: Type.STRING,
                      description: 'Must be voice_or_text or code',
                    },
                    starterCode: { type: Type.STRING },
                    codeLanguage: { type: Type.STRING },
                    testCases: {
                      type: Type.ARRAY,
                      items: {
                        type: Type.OBJECT,
                        properties: {
                          description: { type: Type.STRING },
                          input: { type: Type.STRING },
                          expected: { type: Type.STRING },
                          runnerCode: { type: Type.STRING },
                          isEdgeCase: { type: Type.BOOLEAN },
                        },
                        required: ['description', 'input', 'expected', 'runnerCode'],
                      },
                    },
                  },
                  required: [
                    'category',
                    'question',
                    'hintForCandidate',
                    'recommendedTimeSec',
                    'answerType',
                  ],
                },
              },
            },
            required: ['agentOpeningBrief', 'questions'],
          },
        },
      })
    );

    const parsed = JSON.parse((res.text ?? '{}').trim()) as {
      agentOpeningBrief?: string;
      questions?: Array<{
        category?: string;
        question?: string;
        hintForCandidate?: string;
        recommendedTimeSec?: number;
        answerType?: string;
        starterCode?: string;
        codeLanguage?: string;
        testCases?: Array<{
          description?: string;
          input?: string;
          expected?: string;
          runnerCode?: string;
          isEdgeCase?: boolean;
        }>;
      }>;
    };

    const rawQuestions = Array.isArray(parsed.questions) ? parsed.questions.slice(0, 5) : [];
    const questions: GuestPortalQuestion[] = rawQuestions
      .map((q, idx) => {
        const isCode = q?.answerType === 'code';
        const rawLang = String(q?.codeLanguage || 'typescript').toLowerCase();
        const safeLang =
          rawLang.includes('javascript') || rawLang === 'js' ? 'javascript' : 'typescript';
        const parsedTests = Array.isArray(q?.testCases)
          ? q.testCases
              .filter(
                (t) =>
                  typeof t?.runnerCode === 'string' &&
                  t.runnerCode.trim().length > 8 &&
                  t.runnerCode.includes('return')
              )
              .slice(0, 5)
              .map((t, tIdx) => ({
                id: `gt-${idx + 1}-${tIdx + 1}`,
                description: String(t.description || `Unit Test ${tIdx + 1}`).trim(),
                input: String(t.input || '').trim(),
                expected: String(t.expected || '').trim(),
                runnerCode: String(t.runnerCode || '').trim(),
                isEdgeCase: Boolean(t.isEdgeCase),
              }))
          : undefined;

        return {
          id: `gq-${idx + 1}`,
          category: String(q?.category || 'Technical Assessment').trim(),
          question: String(q?.question || '').trim(),
          hintForCandidate: String(
            q?.hintForCandidate || 'Walk through your reasoning, edge cases, and concrete trade-offs.'
          ).trim(),
          recommendedTimeSec: Math.max(
            90,
            Math.min(360, Math.round(Number(q?.recommendedTimeSec) || 180))
          ),
          answerType: (isCode ? 'code' : 'voice_or_text') as 'voice_or_text' | 'code',
          starterCode: isCode && q?.starterCode ? String(q.starterCode) : undefined,
          codeLanguage: isCode ? safeLang : undefined,
          testCases: isCode && parsedTests && parsedTests.length > 0 ? parsedTests : undefined,
        };
      })
      .filter((q) => q.question.length > 0);

    if (questions.length === 0) {
      throw new Error('Guest Interview Architect returned zero questions.');
    }

    return {
      agentOpeningBrief: String(
        parsed.agentOpeningBrief ||
          `Welcome to your ${input.targetRole} assessment with ${input.companyName}. Answer each prompt thoughtfully using voice or text.`
      ).trim(),
      questions,
    };
  } catch (err: unknown) {
    throw formatGeminiError(err);
  }
}

// ============================================================================
// AGENT 2: Guest Conductor Agent (Live Turn Acknowledgment & Probe)
// ============================================================================
export interface GuestConductorProbeInput {
  candidateName: string;
  targetRole: string;
  questionCategory: string;
  questionText: string;
  candidateAnswer: string;
}

export interface GuestConductorProbeResult {
  acknowledgment: string;
  needsFollowUp: boolean;
  followUpQuestion: string;
}

export async function runGuestConductorProbe(
  input: GuestConductorProbeInput
): Promise<GuestConductorProbeResult> {
  const ai = getGeminiClient();
  const model = 'gemini-4-hydrogen';

  const cleanAnswer = input.candidateAnswer.trim().slice(0, 5000);
  if (!cleanAnswer) {
    throw new Error('Answer text is required for guest interview progression.');
  }

  const prompt = [
    `Candidate: ${input.candidateName.split(' ')[0] || 'Candidate'} | Role: ${input.targetRole}`,
    `Question (${input.questionCategory}): ${input.questionText}`,
    `Candidate Answer:\n${cleanAnswer}`,
  ].join('\n\n');

  try {
    const res = await withRetry(() =>
      ai.models.generateContent({
        model,
        contents: prompt,
        config: {
          systemInstruction:
            'You are Agent 2: Guest Room Conductor Agent interacting directly with an external candidate in a locked interview room. ' +
            'Provide a brief, polite 1-sentence `acknowledgment` referencing their point without revealing scores or rubric decisions. ' +
            'Decide if a single targeted follow-up probe (`needsFollowUp: true`) is genuinely needed because the answer is too brief, hand-waves failure modes, or skips a key architectural detail. ' +
            'If `needsFollowUp` is true, write one concise `followUpQuestion` (under 30 words). Otherwise set `followUpQuestion` to "".',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              acknowledgment: { type: Type.STRING },
              needsFollowUp: { type: Type.BOOLEAN },
              followUpQuestion: { type: Type.STRING },
            },
            required: ['acknowledgment', 'needsFollowUp', 'followUpQuestion'],
          },
        },
      })
    );

    const parsed = JSON.parse((res.text ?? '{}').trim()) as {
      acknowledgment?: string;
      needsFollowUp?: boolean;
      followUpQuestion?: string;
    };

    const needsFollowUp = Boolean(parsed.needsFollowUp && parsed.followUpQuestion?.trim());
    return {
      acknowledgment: String(
        parsed.acknowledgment || 'Thank you, response recorded.'
      ).trim(),
      needsFollowUp,
      followUpQuestion: needsFollowUp ? String(parsed.followUpQuestion || '').trim() : '',
    };
  } catch (err: unknown) {
    throw formatGeminiError(err);
  }
}

// ============================================================================
// AGENT 3: Guest Evaluation & Integrity Synthesis Agent
// Grades completed guest submission + integrity telemetry for PostgreSQL sync
// ============================================================================
export interface EvaluateGuestSubmissionInput {
  candidateName: string;
  targetRole: string;
  companyName: string;
  roundType: string;
  durationSeconds: number;
  answers: GuestAnswerRecord[];
  integrity: GuestIntegrityReport;
}

export interface EvaluateGuestSubmissionResult {
  autoNotes: AutoInterviewNoteItem[];
  conclusion: InterviewConclusionSummary;
  ratings: InterviewCompetencyScores;
  turnEvaluations: Array<{
    questionId: string;
    scoreOutOf10: number;
    feedback: string;
  }>;
  integrityAuditSummary: string;
}

const VALID_VERDICTS = new Set<InterviewRecommendationType>([
  'Strong Hire',
  'Hire',
  'Lean Hire',
  'Lean No Hire',
  'No Hire',
]);

function clamp(n: unknown, min: number, max: number, fallback: number): number {
  const num = Number(n);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, num));
}

export async function evaluateGuestSubmissionWithGemini(
  input: EvaluateGuestSubmissionInput
): Promise<EvaluateGuestSubmissionResult> {
  const ai = getGeminiClient();
  const model = 'gemini-4-hydrogen';

  const durationMins = Math.max(1, Math.round(input.durationSeconds / 60));

  const transcriptBlock = input.answers
    .map((a, idx) => {
      const execPart = a.codeExecutionSummary
        ? `\nReal Code Sandbox Execution (${a.codeExecutionSummary.language.toUpperCase()}): ${a.codeExecutionSummary.passed}/${a.codeExecutionSummary.total} unit tests passed in ${a.codeExecutionSummary.executionTimeMs}ms${
            a.codeExecutionSummary.compileError
              ? ` | Compile Error: ${a.codeExecutionSummary.compileError}`
              : ''
          }`
        : '';
      const followUpPart = a.followUpQuestion
        ? `\nFollow-Up Probe: ${a.followUpQuestion}\nCandidate Follow-Up Answer: ${a.followUpAnswer || '(No follow-up answer provided)'}`
        : '';
      return `--- Q${idx + 1} (${a.category} | Mode: ${a.answerMode} | Time: ${a.durationSec}s) ---\nQuestion: ${a.question}\nAnswer:\n${a.answerText.slice(0, 3000)}${execPart}${followUpPart}`;
    })
    .join('\n\n');

  const integrityBlock = [
    `Trust Index: ${input.integrity.trustIndex}% (${input.integrity.status})`,
    `Tab Switches Detected: ${input.integrity.tabSwitches}`,
    `External Pastes Detected: ${input.integrity.pasteCount}`,
    `Camera Verified Active: ${input.integrity.cameraVerified ? 'Yes' : 'No'}`,
    input.integrity.events.length
      ? `Events:\n${input.integrity.events.slice(0, 12).map((e) => `- [${e.timestamp}] ${e.type}: ${e.details}`).join('\n')}`
      : 'No integrity infractions triggered.',
  ].join('\n');

  const prompt = [
    `Company: ${input.companyName} | Target Role: ${input.targetRole} | Round: ${input.roundType}`,
    `Candidate: ${input.candidateName} | Total Session Duration: ${durationMins} min`,
    '',
    '=== INTEGRITY TELEMETRY ===',
    integrityBlock,
    '',
    '=== CANDIDATE TRANSCRIPT ===',
    transcriptBlock,
  ].join('\n');

  try {
    const res = await withRetry(() =>
      ai.models.generateContent({
        model,
        contents: prompt,
        config: {
          systemInstruction:
            'You are Agent 3: Guest Portal Hiring Committee Evaluator & Integrity Auditor. ' +
            'Critically evaluate the completed guest candidate interview transcript and environmental integrity report for the recruiter PostgreSQL dashboard. ' +
            'Score every question strictly out of 10 (never inflate empty or vague answers), score the 5 overall competencies (1-10), write crisp structured interview notes per question, synthesize a decisive final hiring conclusion with 3 committee agent debriefs (Technical Assessor, Systems Critic, Integrity & Bar Chair), and summarize environmental integrity.',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              headlineVerdict: { type: Type.STRING },
              finalConclusion: { type: Type.STRING },
              recommendedOutcome: {
                type: Type.STRING,
                description: 'Must be one of: Strong Hire, Hire, Lean Hire, Lean No Hire, No Hire',
              },
              compositeScore: { type: Type.NUMBER },
              calibratedLevel: { type: Type.STRING },
              decisionRationale: { type: Type.STRING },
              integrityAuditSummary: { type: Type.STRING },
              keyStrengths: { type: Type.ARRAY, items: { type: Type.STRING } },
              areasToProbeOrRisks: { type: Type.ARRAY, items: { type: Type.STRING } },
              recommendedNextSteps: { type: Type.ARRAY, items: { type: Type.STRING } },
              competencies: {
                type: Type.OBJECT,
                properties: {
                  technicalDepth: { type: Type.NUMBER },
                  problemSolvingSpeed: { type: Type.NUMBER },
                  systemArchitecture: { type: Type.NUMBER },
                  communicationClarity: { type: Type.NUMBER },
                  cultureAndLeadership: { type: Type.NUMBER },
                },
                required: [
                  'technicalDepth',
                  'problemSolvingSpeed',
                  'systemArchitecture',
                  'communicationClarity',
                  'cultureAndLeadership',
                ],
              },
              turnNotes: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    questionId: { type: Type.STRING },
                    scoreOutOf10: { type: Type.NUMBER },
                    candidateSummary: { type: Type.STRING },
                    feedback: { type: Type.STRING },
                    keyPointsCaptured: { type: Type.ARRAY, items: { type: Type.STRING } },
                    concernsOrFollowUps: { type: Type.ARRAY, items: { type: Type.STRING } },
                  },
                  required: [
                    'questionId',
                    'scoreOutOf10',
                    'candidateSummary',
                    'feedback',
                    'keyPointsCaptured',
                    'concernsOrFollowUps',
                  ],
                },
              },
              agentDebriefs: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    agentName: { type: Type.STRING },
                    agentTitle: { type: Type.STRING },
                    vote: { type: Type.STRING },
                    score: { type: Type.NUMBER },
                    keyObservation: { type: Type.STRING },
                  },
                  required: ['agentName', 'agentTitle', 'vote', 'score', 'keyObservation'],
                },
              },
            },
            required: [
              'headlineVerdict',
              'finalConclusion',
              'recommendedOutcome',
              'compositeScore',
              'calibratedLevel',
              'decisionRationale',
              'integrityAuditSummary',
              'keyStrengths',
              'areasToProbeOrRisks',
              'recommendedNextSteps',
              'competencies',
              'turnNotes',
              'agentDebriefs',
            ],
          },
        },
      })
    );

    const parsed = JSON.parse((res.text ?? '{}').trim()) as {
      headlineVerdict?: string;
      finalConclusion?: string;
      recommendedOutcome?: string;
      compositeScore?: number;
      calibratedLevel?: string;
      decisionRationale?: string;
      integrityAuditSummary?: string;
      keyStrengths?: string[];
      areasToProbeOrRisks?: string[];
      recommendedNextSteps?: string[];
      competencies?: Partial<InterviewCompetencyScores>;
      turnNotes?: Array<{
        questionId?: string;
        scoreOutOf10?: number;
        candidateSummary?: string;
        feedback?: string;
        keyPointsCaptured?: string[];
        concernsOrFollowUps?: string[];
      }>;
      agentDebriefs?: Array<{
        agentName?: string;
        agentTitle?: string;
        vote?: string;
        score?: number;
        keyObservation?: string;
      }>;
    };

    const recommendedOutcome: InterviewRecommendationType = VALID_VERDICTS.has(
      parsed.recommendedOutcome as InterviewRecommendationType
    )
      ? (parsed.recommendedOutcome as InterviewRecommendationType)
      : 'Lean Hire';

    const compositeScore = Math.round(clamp(parsed.compositeScore, 15, 99, 72));
    const timestampStr = new Date().toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    });

    const autoNotes: AutoInterviewNoteItem[] = input.answers.map((ans, idx) => {
      const matched =
        parsed.turnNotes?.find((t) => t.questionId === ans.questionId) ||
        parsed.turnNotes?.[idx];
      return {
        id: `guest-note-${idx + 1}`,
        timestamp: timestampStr,
        questionCategory: ans.category,
        questionText: ans.question,
        candidateSummary: String(
          matched?.candidateSummary || ans.answerText.slice(0, 180)
        ).trim(),
        keyPointsCaptured: Array.isArray(matched?.keyPointsCaptured)
          ? matched.keyPointsCaptured.slice(0, 4).map(String)
          : [],
        concernsOrFollowUps: Array.isArray(matched?.concernsOrFollowUps)
          ? matched.concernsOrFollowUps.slice(0, 3).map(String)
          : [],
        scoreOutOf10: Math.round(clamp(matched?.scoreOutOf10, 1, 10, 7) * 10) / 10,
        panelistName: 'Guest Portal Agent',
        mode: ans.answerMode,
      };
    });

    const turnEvaluations = input.answers.map((ans, idx) => {
      const matched =
        parsed.turnNotes?.find((t) => t.questionId === ans.questionId) ||
        parsed.turnNotes?.[idx];
      return {
        questionId: ans.questionId,
        scoreOutOf10: Math.round(clamp(matched?.scoreOutOf10, 1, 10, 7) * 10) / 10,
        feedback: String(matched?.feedback || 'Evaluated by Guest Portal Agent.').trim(),
      };
    });

    const keyStrengths = Array.isArray(parsed.keyStrengths)
      ? parsed.keyStrengths.slice(0, 5).map(String)
      : [];
    const areasToProbeOrRisks = Array.isArray(parsed.areasToProbeOrRisks)
      ? parsed.areasToProbeOrRisks.slice(0, 5).map(String)
      : [];
    const recommendedNextSteps = Array.isArray(parsed.recommendedNextSteps)
      ? parsed.recommendedNextSteps.slice(0, 4).map(String)
      : ['Review transcript and integrity audit before advancing to panel debrief.'];

    const integrityAuditSummary = String(
      parsed.integrityAuditSummary ||
        `Trust Index ${input.integrity.trustIndex}% (${input.integrity.tabSwitches} tab switches, ${input.integrity.pasteCount} pastes).`
    ).trim();

    const formattedNotesMarkdown = [
      `# Guest Interview Notes & Conclusion: ${input.candidateName}`,
      `- **Role:** ${input.targetRole} (${input.companyName})`,
      `- **Round:** Guest Portal Assessment (${input.roundType})`,
      `- **Verdict:** ${recommendedOutcome} (${compositeScore}/100 | ${parsed.calibratedLevel || 'Calibrated'})`,
      `- **Integrity Trust Index:** ${input.integrity.trustIndex}% — ${integrityAuditSummary}`,
      '',
      '## Final Conclusion',
      String(parsed.finalConclusion || '').trim(),
      '',
      '## Question-by-Question Notes',
      ...autoNotes.map(
        (n, i) =>
          `### Q${i + 1}: ${n.questionCategory} (${n.scoreOutOf10}/10)\n${n.candidateSummary}\n- Key Points: ${n.keyPointsCaptured.join('; ') || 'None'}\n- Follow-ups: ${n.concernsOrFollowUps.join('; ') || 'None'}`
      ),
    ].join('\n');

    const ratings: InterviewCompetencyScores = {
      technicalDepth: Math.round(clamp(parsed.competencies?.technicalDepth, 1, 10, 7) * 10) / 10,
      problemSolvingSpeed: Math.round(clamp(parsed.competencies?.problemSolvingSpeed, 1, 10, 7) * 10) / 10,
      systemArchitecture: Math.round(clamp(parsed.competencies?.systemArchitecture, 1, 10, 7) * 10) / 10,
      communicationClarity: Math.round(clamp(parsed.competencies?.communicationClarity, 1, 10, 7) * 10) / 10,
      cultureAndLeadership: Math.round(clamp(parsed.competencies?.cultureAndLeadership, 1, 10, 7) * 10) / 10,
    };

    const agentDebriefs = Array.isArray(parsed.agentDebriefs)
      ? parsed.agentDebriefs.slice(0, 3).map((d, idx) => ({
          agentName: String(d?.agentName || `Committee Agent ${idx + 1}`).trim(),
          agentTitle: String(d?.agentTitle || 'Evaluator').trim(),
          vote: (VALID_VERDICTS.has(d?.vote as InterviewRecommendationType)
            ? d?.vote
            : recommendedOutcome) as InterviewRecommendationType,
          score: Math.round(clamp(d?.score, 15, 99, compositeScore)),
          keyObservation: String(d?.keyObservation || '').trim(),
        }))
      : [];

    const conclusion: InterviewConclusionSummary = {
      headlineVerdict: String(parsed.headlineVerdict || `${recommendedOutcome} (${compositeScore}/100)`).trim(),
      finalConclusion: String(parsed.finalConclusion || '').trim(),
      recommendedOutcome,
      compositeScore,
      calibratedLevel: String(parsed.calibratedLevel || 'Senior Engineer Track').trim(),
      keyStrengths,
      areasToProbeOrRisks,
      decisionRationale: String(parsed.decisionRationale || '').trim(),
      recommendedNextSteps,
      formattedNotesMarkdown,
      agentDebriefs,
      engine: `Guest Portal Committee Agent (${model})`,
      generatedAt: new Date().toISOString(),
    };

    return {
      autoNotes,
      conclusion,
      ratings,
      turnEvaluations,
      integrityAuditSummary,
    };
  } catch (err: unknown) {
    throw formatGeminiError(err);
  }
}
