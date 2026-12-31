import { GoogleGenAI } from '@google/genai';
import type {
  HumanPanelScorecard,
  PanelConsensusDebriefSummary,
  PanelDisagreementQuestion,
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
  return err instanceof Error ? err : new Error(raw || 'Panel debrief generation failed.');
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

const COMP_LABELS: Record<keyof HumanPanelScorecard['ratings'], string> = {
  systemDesign: 'System Design',
  codingExecution: 'Coding Execution',
  technicalDepth: 'Technical Depth',
  ownershipLeadership: 'Ownership & Leadership',
  communication: 'Communication',
};

export async function generatePanelDebriefWithGemini(input: {
  candidateName: string;
  targetRole: string;
  scorecards: HumanPanelScorecard[];
}): Promise<PanelConsensusDebriefSummary> {
  const ai = getGeminiClient();
  const model = 'gemini-4-hydrogen';

  const gapSummaries: string[] = [];
  (Object.keys(COMP_LABELS) as Array<keyof HumanPanelScorecard['ratings']>).forEach((key) => {
    const vals = input.scorecards.map((s) => ({
      who: `${s.reviewerName} (${s.reviewerRoleLabel})`,
      val: s.ratings[key],
    }));
    const sorted = [...vals].sort((a, b) => b.val - a.val);
    const spread = sorted[0].val - sorted[sorted.length - 1].val;
    if (spread >= 1) {
      gapSummaries.push(
        `${COMP_LABELS[key]}: high ${sorted[0].val}/5 (${sorted[0].who}) vs low ${sorted[sorted.length - 1].val}/5 (${sorted[sorted.length - 1].who}) [Δ ${spread}]`
      );
    }
  });

  const scorecardText = input.scorecards
    .slice(0, 8)
    .map(
      (s) =>
        `- ${s.reviewerName.slice(0, 60)} (${s.reviewerRoleLabel.slice(0, 40)}) | Rec: ${s.recommendation} | Confidence: ${s.confidence}\n` +
        `  Scores (1-5): SystemDesign=${s.ratings.systemDesign}, Coding=${s.ratings.codingExecution}, TechDepth=${s.ratings.technicalDepth}, Ownership=${s.ratings.ownershipLeadership}, Comm=${s.ratings.communication}\n` +
        `  Strengths: ${s.strengthEvidence.slice(0, 320) || '(none noted)'}\n` +
        `  Concerns: ${s.concernEvidence.slice(0, 320) || '(none noted)'}`
    )
    .join('\n');

  const prompt = [
    `Candidate: ${input.candidateName.slice(0, 100)} | Target Role: ${input.targetRole.slice(0, 100)}`,
    `--- HUMAN PANEL BLIND SCORECARDS (${input.scorecards.length}) ---\n${scorecardText}`,
    `--- MEASURED SCORE GAPS ---\n${gapSummaries.join('\n') || '(Tight alignment across all competencies)'}`,
  ].join('\n\n');

  const systemInstruction =
    'You are an impartial Hiring Bar Raiser facilitating a focused 10-minute post-interview panel debrief. ' +
    'Given blind independent scorecards from multiple human teammates, synthesize: ' +
    '(1) alignmentSummary (2 concise sentences summarizing where the panel agrees vs splits), ' +
    '(2) biggestGaps (up to 4 exact short strings like "System Design: 4 vs 2 (Δ 2)"), and ' +
    '(3) EXACTLY 3 targeted disagreement resolution questions for a 10-minute debrief (timeBoxMinutes summing to 10, e.g., 4, 3, 3). ' +
    'Ground every question strictly in the reviewers\' real score gaps and written strength/concern evidence — never invent claims. ' +
    'If scores are tightly aligned, target the lowest-confidence competency or remaining hiring risk.';

  try {
    const interaction = await withTimeout(
      ai.interactions.create({
        model,
        input: prompt,
        system_instruction: systemInstruction,
        generation_config: { thinking_level: 'low' },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              alignmentSummary: { type: 'string' },
              biggestGaps: { type: 'array', items: { type: 'string' } },
              questions: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    competencyLabel: { type: 'string' },
                    gapSummary: { type: 'string' },
                    question: { type: 'string' },
                    whyItMatters: { type: 'string' },
                    timeBoxMinutes: { type: 'integer' },
                  },
                  required: [
                    'competencyLabel',
                    'gapSummary',
                    'question',
                    'whyItMatters',
                    'timeBoxMinutes',
                  ],
                },
              },
            },
            required: ['alignmentSummary', 'biggestGaps', 'questions'],
          },
        },
      }),
      20000,
      'Panel Debrief Resolver'
    );

    const parsed = JSON.parse(interaction.output_text?.trim() || '{}') as {
      alignmentSummary?: string;
      biggestGaps?: string[];
      questions?: Array<Record<string, unknown>>;
    };

    const defaultTimeboxes = [4, 3, 3];
    const questions: PanelDisagreementQuestion[] = (
      Array.isArray(parsed.questions) ? parsed.questions : []
    )
      .slice(0, 3)
      .map((q, idx) => ({
        id: `debrief-q-${Date.now()}-${idx}`,
        competencyLabel: String(q.competencyLabel || 'Calibration').trim().slice(0, 60),
        gapSummary: String(q.gapSummary || gapSummaries[idx] || 'Score alignment check')
          .trim()
          .slice(0, 120),
        question: String(q.question || '').trim().slice(0, 340),
        whyItMatters: String(q.whyItMatters || '').trim().slice(0, 260),
        timeBoxMinutes:
          typeof q.timeBoxMinutes === 'number' &&
          Number.isFinite(q.timeBoxMinutes) &&
          q.timeBoxMinutes >= 1 &&
          q.timeBoxMinutes <= 8
            ? Math.round(q.timeBoxMinutes)
            : defaultTimeboxes[idx] ?? 3,
      }));

    return {
      alignmentSummary: String(
        parsed.alignmentSummary ||
          'Review each flagged score divergence below before locking the final hiring decision.'
      )
        .trim()
        .slice(0, 480),
      biggestGaps: Array.isArray(parsed.biggestGaps)
        ? parsed.biggestGaps.map((g) => String(g).trim()).filter(Boolean).slice(0, 4)
        : gapSummaries.slice(0, 4),
      questions,
      engine: `Gemini Bar Raiser (${model})`,
      generatedAt: new Date().toISOString(),
    };
  } catch (err: unknown) {
    throw formatGeminiError(err);
  }
}
