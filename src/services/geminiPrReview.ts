import { GoogleGenAI } from '@google/genai';
import type {
  PrReviewEvaluationReport,
  PrReviewInlineComment,
} from '../types';
import type { PrReviewPlantedIssue } from '../data/prReviewScenarios';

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

function clampScore(val: unknown, fallback = 50): number {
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
  return err instanceof Error ? err : new Error(raw || 'PR Review AI request failed.');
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

export interface PrCopilotResult {
  aiResponse: string;
  aiSuggestedSnippet: string;
  aiCaveatHint: string;
  engine: string;
}

export async function runPrReviewCopilotWithGemini(params: {
  scenarioTitle: string;
  filePath: string;
  fileCode: string;
  candidatePrompt: string;
  priorTurnsCount: number;
}): Promise<PrCopilotResult> {
  const ai = getGeminiClient();
  const model = 'gemini-4-hydrogen';

  const inputText = [
    `PR Scenario: ${params.scenarioTitle.slice(0, 120)}`,
    `Active File: ${params.filePath.slice(0, 120)}`,
    `Candidate Prompt (#${params.priorTurnsCount + 1}): ${params.candidatePrompt.slice(0, 1200)}`,
    `Current File Code:\n${params.fileCode.slice(0, 3800)}`,
  ].join('\n\n');

  const systemInstruction =
    'You are an AI Coding Co-Pilot inside an engineering PR Review & Debugging interview (AI-Assisted Round). ' +
    'Respond helpfully and concisely to the candidate\'s prompt with a proposed snippet or debugging analysis. ' +
    'Keep the response realistic: solve what the candidate asked for cleanly, and in `aiCaveatHint` (private metadata for grading/verification reflection — keep it subtle and non-spoiler), note one assumption or edge case the engineer should double-check before merging.';

  try {
    const interaction = await withTimeout(
      ai.interactions.create({
        model,
        input: inputText,
        system_instruction: systemInstruction,
        generation_config: { thinking_level: 'low' },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              aiResponse: {
                type: 'string',
                description: 'Concise engineering explanation responding directly to the candidate prompt.',
              },
              aiSuggestedSnippet: {
                type: 'string',
                description: 'Short focused code patch suggestion (empty string if no code requested).',
              },
              aiCaveatHint: {
                type: 'string',
                description: 'One assumption or trade-off the engineer should verify before merging.',
              },
            },
            required: ['aiResponse', 'aiSuggestedSnippet', 'aiCaveatHint'],
          },
        },
      }),
      15000,
      'PR Co-Pilot'
    );

    const parsed = JSON.parse(interaction.output_text?.trim() || '{}') as Partial<PrCopilotResult>;
    return {
      aiResponse: String(parsed.aiResponse || 'Here is an initial review suggestion — verify edge cases before merging.').trim(),
      aiSuggestedSnippet: String(parsed.aiSuggestedSnippet || '').trim(),
      aiCaveatHint: String(parsed.aiCaveatHint || 'Verify concurrency, input validation, and error handling before accepting.').trim(),
      engine: `Gemini Co-Pilot (${model})`,
    };
  } catch (err: unknown) {
    throw formatGeminiError(err);
  }
}

export interface EvaluatePrReviewInput {
  candidateName: string;
  targetRole: string;
  scenarioTitle: string;
  plantedIssues: PrReviewPlantedIssue[];
  originalFiles: Record<string, string>;
  patchedFiles: Record<string, string>;
  comments: PrReviewInlineComment[];
  aiAssistedMode: boolean;
  aiTurns: Array<{
    prompt: string;
    aiResponse: string;
    verdict: string;
    critiqueNote: string;
  }>;
}

export async function evaluatePrReviewWithGemini(
  input: EvaluatePrReviewInput
): Promise<PrReviewEvaluationReport> {
  const ai = getGeminiClient();
  const model = 'gemini-4-hydrogen';

  const plantedLines = input.plantedIssues
    .map(
      (i) =>
        `- [${i.severity} | ${i.category.toUpperCase()}] ${i.filePath}:${i.lineNumber} — ${i.title} (Expected fix: ${i.expectedFixHint})`
    )
    .join('\n');

  const commentLines =
    input.comments.length > 0
      ? input.comments
          .slice(0, 20)
          .map(
            (c) =>
              `- [${c.severity} | ${c.category.toUpperCase()}] ${c.filePath}:${c.lineNumber} — ${c.comment.slice(0, 300)}${c.proposedFix ? ` | Proposed fix: ${c.proposedFix.slice(0, 200)}` : ''}`
          )
          .join('\n')
      : '(Candidate submitted no inline review comments.)';

  const patchSections = Object.entries(input.patchedFiles)
    .slice(0, 3)
    .map(([path, code]) => {
      const orig = input.originalFiles[path] || '';
      const changed = orig.trim() !== code.trim();
      return `File: ${path} (${changed ? 'MODIFIED by candidate' : 'UNCHANGED'})\n${code.slice(0, 3200)}`;
    })
    .join('\n\n');

  const aiLogSection = input.aiAssistedMode
    ? input.aiTurns.length > 0
      ? input.aiTurns
          .slice(0, 10)
          .map(
            (t, idx) =>
              `- Turn ${idx + 1}: Prompt="${t.prompt.slice(0, 260)}" | Verdict=${t.verdict} | Critique="${t.critiqueNote.slice(0, 260)}"`
          )
          .join('\n')
      : '(AI-Assisted mode enabled, but candidate sent 0 prompts.)'
    : 'AI-Assisted mode was OFF (manual review & patch).';

  const prompt = [
    `Candidate: ${input.candidateName.slice(0, 100)} | Role: ${input.targetRole.slice(0, 100)}`,
    `PR Scenario: ${input.scenarioTitle.slice(0, 120)}`,
    `--- GROUND TRUTH PLANTED ISSUES (${input.plantedIssues.length}) ---\n${plantedLines}`,
    `--- CANDIDATE INLINE REVIEW COMMENTS (${input.comments.length}) ---\n${commentLines}`,
    `--- CANDIDATE PATCHED CODE ---\n${patchSections}`,
    `--- AI-ASSISTED ROUND LOG ---\n${aiLogSection}`,
  ].join('\n\n');

  const systemInstruction =
    'You are a Principal Engineer grading a PR Review & Debugging interview. ' +
    'Evaluate strictly against the ground-truth planted bugs, security flaws, and performance leaks: ' +
    '(1) bugDetectionScore, (2) securityCatchScore, (3) performanceCatchScore, ' +
    '(4) prioritizationScore (did they tag P0 security/data-loss bugs higher than P2 style/perf tweaks?), ' +
    '(5) patchQualityScore (did their actual code edits fix root causes without introducing regressions?). ' +
    'When AI-Assisted mode is ON, ALSO strictly grade aiCollaborationScore, aiPromptClarityScore, aiVerificationScore, and aiCritiqueScore — reward candidates who ask targeted prompts, verify edge cases, and critique/reject flawed AI suggestions; penalize blind "accepted_as_is" copying without critique. ' +
    'Be fair, concrete, and concise. Never fabricate fixes the candidate did not write.';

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
              totalScore: { type: 'integer' },
              bugDetectionScore: { type: 'integer' },
              securityCatchScore: { type: 'integer' },
              performanceCatchScore: { type: 'integer' },
              prioritizationScore: { type: 'integer' },
              patchQualityScore: { type: 'integer' },
              aiCollaborationScore: { type: 'integer' },
              aiPromptClarityScore: { type: 'integer' },
              aiVerificationScore: { type: 'integer' },
              aiCritiqueScore: { type: 'integer' },
              calibratedLevel: { type: 'string' },
              summaryVerdict: { type: 'string' },
              caughtIssues: { type: 'array', items: { type: 'string' } },
              missedIssues: { type: 'array', items: { type: 'string' } },
              patchFeedback: { type: 'string' },
              aiCollaborationFeedback: { type: 'string' },
              recommendedNextProbe: { type: 'string' },
            },
            required: [
              'totalScore',
              'bugDetectionScore',
              'securityCatchScore',
              'performanceCatchScore',
              'prioritizationScore',
              'patchQualityScore',
              'calibratedLevel',
              'summaryVerdict',
              'caughtIssues',
              'missedIssues',
              'patchFeedback',
              'recommendedNextProbe',
            ],
          },
        },
      }),
      20000,
      'PR Review evaluation'
    );

    const parsed = JSON.parse(interaction.output_text?.trim() || '{}') as Partial<PrReviewEvaluationReport>;
    return {
      totalScore: clampScore(parsed.totalScore, 50),
      bugDetectionScore: clampScore(parsed.bugDetectionScore, 50),
      securityCatchScore: clampScore(parsed.securityCatchScore, 50),
      performanceCatchScore: clampScore(parsed.performanceCatchScore, 50),
      prioritizationScore: clampScore(parsed.prioritizationScore, 50),
      patchQualityScore: clampScore(parsed.patchQualityScore, 50),
      aiCollaborationScore: input.aiAssistedMode
        ? clampScore(parsed.aiCollaborationScore, 50)
        : null,
      aiPromptClarityScore: input.aiAssistedMode
        ? clampScore(parsed.aiPromptClarityScore, 50)
        : null,
      aiVerificationScore: input.aiAssistedMode
        ? clampScore(parsed.aiVerificationScore, 50)
        : null,
      aiCritiqueScore: input.aiAssistedMode
        ? clampScore(parsed.aiCritiqueScore, 50)
        : null,
      calibratedLevel: String(parsed.calibratedLevel || 'Mid-Level (L4)').trim(),
      summaryVerdict: String(parsed.summaryVerdict || 'Review evaluated against planted bugs, security flaws, and performance leaks.').trim(),
      caughtIssues: Array.isArray(parsed.caughtIssues)
        ? parsed.caughtIssues.map((s) => String(s).trim()).filter(Boolean).slice(0, 10)
        : [],
      missedIssues: Array.isArray(parsed.missedIssues)
        ? parsed.missedIssues.map((s) => String(s).trim()).filter(Boolean).slice(0, 10)
        : [],
      patchFeedback: String(parsed.patchFeedback || 'Review candidate code changes carefully during panel debrief.').trim(),
      aiCollaborationFeedback: input.aiAssistedMode
        ? String(parsed.aiCollaborationFeedback || 'Check how critically the candidate verified AI suggestions.').trim()
        : undefined,
      recommendedNextProbe: String(
        parsed.recommendedNextProbe || 'Ask the candidate which single flaw they would block a deploy on first and why.'
      ).trim(),
      engine: `Gemini PR Review Grader (${model})`,
      evaluatedAt: new Date().toISOString(),
    };
  } catch (err: unknown) {
    throw formatGeminiError(err);
  }
}
