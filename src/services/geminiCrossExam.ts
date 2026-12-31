import { GoogleGenAI } from '@google/genai';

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

export type CrossExamSourceKind =
  | 'github_repo'
  | 'linkedin_claim'
  | 'resume_gap'
  | 'resume_project';

export interface CrossExamRepoInput {
  name: string;
  description?: string;
  language?: string | null;
  stars?: number;
  isFork?: boolean;
  topics?: string[];
}

export interface CrossExamQuestionInput {
  candidateName: string;
  targetRole: string;
  roundType: 'technical' | 'system_design' | 'coding' | 'behavioral';
  githubUsername?: string | null;
  githubRepos?: CrossExamRepoInput[];
  whatTheyBuilt?: string[];
  linkedinStatus?: string;
  linkedinSummary?: string;
  verifiedSkills?: string[];
  unverifiedSkills?: string[];
  missingSkills?: string[];
  profileCons?: string[];
  profilePros?: string[];
  workHighlights?: string[];
  resumeExcerpt?: string;
  customFocusNote?: string;
}

export interface CrossExamQuestionItem {
  id: string;
  sourceKind: CrossExamSourceKind;
  sourceLabel: string;
  sourceEvidence: string;
  category: string;
  interviewerId: 'sarah' | 'marcus' | 'elena';
  question: string;
  contextHint: string;
  expectedKeyPoints: string[];
  depthProbeOnVague: string;
  rationale: string;
}

export interface CrossExamGenerationResult {
  questions: CrossExamQuestionItem[];
  evidenceSummary: string;
  engine: string;
  generatedAt: string;
}

const VALID_SOURCE_KINDS = new Set<CrossExamSourceKind>([
  'github_repo',
  'linkedin_claim',
  'resume_gap',
  'resume_project',
]);

const VALID_PANELISTS = new Set<'sarah' | 'marcus' | 'elena'>(['sarah', 'marcus', 'elena']);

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
  return err instanceof Error
    ? err
    : new Error(raw || 'Failed to generate cross-examination questions.');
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

export async function generateCrossExamQuestionsWithGemini(
  input: CrossExamQuestionInput
): Promise<CrossExamGenerationResult> {
  const ai = getGeminiClient();
  const model = 'gemini-4-hydrogen';

  const originalRepos = (input.githubRepos || [])
    .filter((r) => r && r.name && !r.isFork)
    .slice(0, 6);
  const allRepos = originalRepos.length > 0 ? originalRepos : (input.githubRepos || []).slice(0, 4);

  const repoLines = allRepos.map((r) => {
    const meta = [
      r.language || 'Unknown lang',
      typeof r.stars === 'number' ? `${r.stars} stars` : '',
      r.isFork ? 'fork' : 'original',
      r.topics?.length ? `topics: ${r.topics.slice(0, 4).join(', ')}` : '',
    ]
      .filter(Boolean)
      .join(' · ');
    return `- ${r.name} (${meta}): ${(r.description || 'No description').slice(0, 180)}`;
  });

  const promptSections = [
    `Candidate: ${input.candidateName.slice(0, 120)}`,
    `Target Role: ${input.targetRole.slice(0, 120)}`,
    `Interview Round: ${input.roundType}`,
    input.customFocusNote?.trim()
      ? `Recruiter Extra Focus: ${input.customFocusNote.trim().slice(0, 400)}`
      : '',
    repoLines.length > 0
      ? `Inspected GitHub Repositories${input.githubUsername ? ` (@${input.githubUsername})` : ''}:\n${repoLines.join('\n')}`
      : 'Inspected GitHub Repositories: None fetched yet.',
    input.whatTheyBuilt?.length
      ? `Summary of What They Built:\n${input.whatTheyBuilt
          .slice(0, 5)
          .map((w) => `- ${w.slice(0, 220)}`)
          .join('\n')}`
      : '',
    input.linkedinSummary?.trim()
      ? `LinkedIn / Digital Profile Summary (${input.linkedinStatus || 'provided'}): ${input.linkedinSummary.trim().slice(0, 700)}`
      : '',
    input.profileCons?.length
      ? `Profile Concerns / Red Flags:\n${input.profileCons
          .slice(0, 5)
          .map((c) => `- ${c.slice(0, 200)}`)
          .join('\n')}`
      : '',
    input.unverifiedSkills?.length
      ? `Unverified Resume Claims (listed on resume, NOT seen in public code): ${input.unverifiedSkills.slice(0, 10).join(', ')}`
      : '',
    input.missingSkills?.length
      ? `Missing Role Skills / Gaps: ${input.missingSkills.slice(0, 8).join(', ')}`
      : '',
    input.verifiedSkills?.length
      ? `Verified Skills (resume + repo overlap): ${input.verifiedSkills.slice(0, 10).join(', ')}`
      : '',
    input.workHighlights?.length
      ? `Resume Work Highlights:\n${input.workHighlights
          .slice(0, 5)
          .map((h) => `- ${h.slice(0, 220)}`)
          .join('\n')}`
      : '',
    input.resumeExcerpt?.trim()
      ? `Resume Excerpt:\n${input.resumeExcerpt.trim().slice(0, 2400)}`
      : '',
  ]
    .filter(Boolean)
    .join('\n\n');

  const systemInstruction =
    'You are an expert technical hiring panel designer creating LIVE CROSS-EXAMINATION questions. ' +
    'Generate 4 sharp, specific interview questions directly grounded in the candidate\'s inspected GitHub repositories, LinkedIn/profile claims, and resume bullet gaps. ' +
    'Cite exact repository names, exact technologies, exact claims, or exact unverified/missing skills — never ask generic textbook questions! ' +
    'Good example style: "In your distributed-cache repo, why did you choose Redis over an in-memory LRU cache, and what broke first under concurrent writes?" ' +
    'Assign each question to the best panelist: ' +
    '"sarah" (Principal Systems Architect — architecture, scale, fault tolerance, GitHub deep dives), ' +
    '"marcus" (Director of Engineering — execution, incidents, ownership, resume gaps & LinkedIn claims), or ' +
    '"elena" (Staff Product & API Architect — design trade-offs, developer ergonomics, real-world impact). ' +
    'For every question also provide a sharp `depthProbeOnVague` follow-up to ask automatically if the candidate gives a vague, rehearsed, or buzzword-heavy answer.';

  try {
    const interaction = await withTimeout(
      ai.interactions.create({
        model,
        input: promptSections,
        system_instruction: systemInstruction,
        generation_config: { thinking_level: 'low' },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              evidenceSummary: {
                type: 'string',
                description:
                  '1-2 sentence overview of the GitHub, LinkedIn, and resume evidence powering these questions.',
              },
              questions: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    sourceKind: {
                      type: 'string',
                      description: 'One of: github_repo, linkedin_claim, resume_gap, resume_project',
                    },
                    sourceLabel: {
                      type: 'string',
                      description:
                        'Short badge label referencing exact repo/claim/gap, e.g. "GitHub: distributed-cache" or "Resume Gap: Kubernetes".',
                    },
                    sourceEvidence: {
                      type: 'string',
                      description: '1 concise sentence citing the exact repo detail, claim, or missing skill.',
                    },
                    category: { type: 'string' },
                    interviewerId: {
                      type: 'string',
                      description: 'One of: sarah, marcus, elena',
                    },
                    question: {
                      type: 'string',
                      description: 'Direct, targeted cross-examination question citing exact evidence.',
                    },
                    contextHint: {
                      type: 'string',
                      description: 'Brief interviewer cue on what concrete proof to listen for.',
                    },
                    expectedKeyPoints: {
                      type: 'array',
                      items: { type: 'string' },
                      description: '3 concrete proof checkpoints expected in a genuine answer.',
                    },
                    depthProbeOnVague: {
                      type: 'string',
                      description:
                        'Targeted follow-up depth probe to trigger if the candidate sounds vague or rehearsed.',
                    },
                    rationale: {
                      type: 'string',
                      description: 'Why this cross-examination question differentiates real hands-on builders.',
                    },
                  },
                  required: [
                    'sourceKind',
                    'sourceLabel',
                    'sourceEvidence',
                    'category',
                    'interviewerId',
                    'question',
                    'contextHint',
                    'expectedKeyPoints',
                    'depthProbeOnVague',
                    'rationale',
                  ],
                },
              },
            },
            required: ['evidenceSummary', 'questions'],
          },
        },
      }),
      15000,
      'Cross-examination generation'
    );

    const rawText = interaction.output_text?.trim() || '{}';
    const parsed = JSON.parse(rawText) as {
      evidenceSummary?: string;
      questions?: Array<Partial<CrossExamQuestionItem>>;
    };

    const panelistCycle: Array<'sarah' | 'marcus' | 'elena'> = ['sarah', 'marcus', 'elena'];
    const questions: CrossExamQuestionItem[] = (parsed.questions || [])
      .filter((q) => typeof q.question === 'string' && q.question.trim().length > 10)
      .slice(0, 5)
      .map((q, idx) => {
        const sourceKind: CrossExamSourceKind = VALID_SOURCE_KINDS.has(
          q.sourceKind as CrossExamSourceKind
        )
          ? (q.sourceKind as CrossExamSourceKind)
          : 'resume_gap';
        const interviewerId: 'sarah' | 'marcus' | 'elena' = VALID_PANELISTS.has(
          q.interviewerId as 'sarah' | 'marcus' | 'elena'
        )
          ? (q.interviewerId as 'sarah' | 'marcus' | 'elena')
          : panelistCycle[idx % panelistCycle.length];

        return {
          id: `q-xexam-ai-${Date.now()}-${idx}`,
          sourceKind,
          sourceLabel: String(q.sourceLabel || 'Cross-Examination').trim().slice(0, 80),
          sourceEvidence: String(q.sourceEvidence || '').trim().slice(0, 260),
          category: String(q.category || 'Profile Cross-Exam').trim().slice(0, 60),
          interviewerId,
          question: String(q.question || '').trim(),
          contextHint: String(q.contextHint || '').trim(),
          expectedKeyPoints: Array.isArray(q.expectedKeyPoints)
            ? q.expectedKeyPoints
                .map((p) => String(p).trim())
                .filter(Boolean)
                .slice(0, 4)
            : [],
          depthProbeOnVague: String(
            q.depthProbeOnVague ||
              'Can you share a specific metric, error log, or design trade-off from that exact project rather than a general principle?'
          ).trim(),
          rationale: String(q.rationale || 'Grounded in candidate profile evidence.').trim(),
        };
      });

    if (questions.length === 0) {
      throw new Error('Cross-examination model returned no usable questions.');
    }

    return {
      questions,
      evidenceSummary: String(
        parsed.evidenceSummary || 'Questions synthesized from candidate GitHub, LinkedIn, and resume evidence.'
      ).trim(),
      engine: `Gemini Cross-Exam Agent (${model})`,
      generatedAt: new Date().toISOString(),
    };
  } catch (err: unknown) {
    throw formatGeminiError(err);
  }
}
