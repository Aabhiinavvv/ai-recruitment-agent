import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured on the server. Please configure your Gemini API key in Settings > Secrets.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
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

function formatGeminiError(err: unknown): Error {
  const raw = err instanceof Error ? err.message : String(err || 'Unknown Gemini API error');
  if (
    raw.includes('API_KEY_INVALID') ||
    raw.includes('API key not valid') ||
    raw.includes('PERMISSION_DENIED') ||
    raw.includes('403')
  ) {
    return new Error(
      'Gemini API key is invalid or not set. Please check your API key in the Settings > Secrets panel.'
    );
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429')) {
    return new Error('Gemini API rate limit exceeded (429). Please retry shortly.');
  }
  return new Error(raw);
}

async function withRetry<T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err: unknown) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      if (
        msg.includes('API_KEY_INVALID') ||
        msg.includes('API key not valid') ||
        msg.includes('PERMISSION_DENIED') ||
        msg.includes('GEMINI_API_KEY is not configured')
      ) {
        throw err;
      }
      if (attempt < maxRetries) {
        await new Promise((r) => setTimeout(r, 400 * Math.pow(2, attempt)));
      }
    }
  }
  throw lastError;
}

export interface DebriefFollowUpEmailResult {
  decisionCategory: 'pass_invite' | 'constructive_rejection';
  subject: string;
  body: string;
  toneSummary: string;
  agentRationale: string;
  suggestedNextStepTag: string;
  engine: string;
  generatedAt: string;
}

export async function runFollowUpEmailAgentWithGemini(input: {
  candidateName: string;
  companyName: string;
  targetRole: string;
  roundLabel: string;
  intent: 'auto' | 'pass_invite' | 'constructive_rejection';
  recommendedOutcome: string;
  compositeScore: number;
  calibratedLevel: string;
  keyStrengths: string[];
  areasToProbeOrRisks: string[];
  recommendedNextSteps: string[];
  recruiterName?: string;
}): Promise<DebriefFollowUpEmailResult> {
  const ai = getAiClient();
  const model = getModelName();

  const resolvedCategory: 'pass_invite' | 'constructive_rejection' =
    input.intent !== 'auto'
      ? input.intent
      : input.recommendedOutcome.includes('No Hire')
        ? 'constructive_rejection'
        : 'pass_invite';

  const prompt = [
    `Candidate Name: ${input.candidateName}`,
    `Company: ${input.companyName} | Target Role: ${input.targetRole} | Round: ${input.roundLabel}`,
    `Recruiter Sender Name: ${input.recruiterName || 'Talent Acquisition Team'}`,
    `Interview Verdict: ${input.recommendedOutcome} (${input.compositeScore}/100 | ${input.calibratedLevel})`,
    `Requested Email Category: ${resolvedCategory}`,
    `Evidenced Strengths:\n${input.keyStrengths.map((s) => `- ${s}`).join('\n') || '- Strong technical engagement'}`,
    `Constructive Observations / Growth Areas:\n${input.areasToProbeOrRisks.map((r) => `- ${r}`).join('\n') || '- Continue deepening edge-case architecture patterns'}`,
    `Next Steps:\n${input.recommendedNextSteps.map((n) => `- ${n}`).join('\n') || '- Next panel sync'}`,
  ].join('\n\n');

  try {
    const res = await withRetry(() =>
      ai.models.generateContent({
        model,
        contents: prompt,
        config: {
          systemInstruction:
            'You are the Post-Interview Follow-Up & Debrief Communications Agent. ' +
            'Draft a clear, warm, human-sounding email to send directly via Gmail from the Interview Conclusion screen. ' +
            'If category is `pass_invite`, celebrate 1-2 specific technical strengths evidenced in their answers and invite them smoothly to the next round or final panel with clear next-step scheduling prompt. ' +
            'If category is `constructive_rejection`, respectfully share appreciation, highlight 1 genuine strength they showed, offer 1-2 concrete constructive growth observations (without quoting harsh internal rubric scores or numerical ratings), and leave the door open for future roles. ' +
            'Return strict JSON only.',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              subject: { type: Type.STRING },
              body: { type: Type.STRING },
              toneSummary: { type: Type.STRING },
              agentRationale: { type: Type.STRING },
              suggestedNextStepTag: { type: Type.STRING },
            },
            required: [
              'subject',
              'body',
              'toneSummary',
              'agentRationale',
              'suggestedNextStepTag',
            ],
          },
        },
      })
    );

    const parsed = JSON.parse((res.text ?? '{}').trim()) as Partial<DebriefFollowUpEmailResult>;
    return {
      decisionCategory: resolvedCategory,
      subject: String(
        parsed.subject ||
          (resolvedCategory === 'pass_invite'
            ? `Next Steps: ${input.targetRole} Interview at ${input.companyName}`
            : `Thank You & Feedback: ${input.targetRole} Interview at ${input.companyName}`)
      ).trim(),
      body: String(parsed.body || '').trim(),
      toneSummary: String(parsed.toneSummary || 'Warm, concrete, rubric-backed').trim(),
      agentRationale: String(
        parsed.agentRationale ||
          `Tailored ${resolvedCategory === 'pass_invite' ? 'advancement invitation' : 'constructive feedback'} from ${input.roundLabel} conclusion.`
      ).trim(),
      suggestedNextStepTag: String(
        parsed.suggestedNextStepTag ||
          (resolvedCategory === 'pass_invite' ? 'Advance to Next Round' : 'Archive with Feedback')
      ).trim(),
      engine: `Gemini Follow-Up Communications Agent (${model})`,
      generatedAt: new Date().toISOString(),
    };
  } catch (err: unknown) {
    throw formatGeminiError(err);
  }
}

export interface CandidateComparisonSnapshot {
  candidateId: string;
  candidateName: string;
  role: string;
  compositeScore: number;
  recommendedOutcome: string;
  calibratedLevel: string;
  integrityTrustIndex: number;
  ratings: {
    technicalDepth: number;
    systemArchitecture: number;
    problemSolvingSpeed: number;
    communicationClarity: number;
    cultureAndLeadership: number;
  };
  keyStrengths: string[];
  areasToProbeOrRisks: string[];
  finalConclusion: string;
  noteExcerpts: string[];
}

export interface SideBySideComparisonReport {
  topRecommendedCandidateId: string;
  topRecommendedCandidateName: string;
  executiveSummary: string;
  rankedCandidates: Array<{
    candidateId: string;
    candidateName: string;
    rank: number;
    compositeScore: number;
    verdictBadge: string;
    keyAdvantage: string;
    primaryRisk: string;
  }>;
  dimensionWinners: Array<{
    dimension: string;
    winnerName: string;
    marginNote: string;
  }>;
  tieBreakerQuestions: string[];
  engine: string;
  generatedAt: string;
}

export async function runSideBySideComparisonAgentWithGemini(input: {
  targetRole: string;
  companyName: string;
  candidates: CandidateComparisonSnapshot[];
}): Promise<SideBySideComparisonReport> {
  const ai = getAiClient();
  const model = getModelName();

  const dossierText = input.candidates
    .map(
      (c, idx) =>
        `=== Candidate ${idx + 1}: ${c.candidateName} (ID: ${c.candidateId}) ===\n` +
        `Composite: ${c.compositeScore}/100 | Outcome: ${c.recommendedOutcome} | Level: ${c.calibratedLevel} | Integrity: ${c.integrityTrustIndex}%\n` +
        `Ratings: Tech=${c.ratings.technicalDepth}, Arch=${c.ratings.systemArchitecture}, Speed=${c.ratings.problemSolvingSpeed}, Comm=${c.ratings.communicationClarity}, Lead=${c.ratings.cultureAndLeadership}\n` +
        `Strengths: ${c.keyStrengths.join('; ') || 'N/A'}\n` +
        `Risks: ${c.areasToProbeOrRisks.join('; ') || 'None'}\n` +
        `Conclusion: ${c.finalConclusion}\n` +
        `Top Auto-Notes: ${c.noteExcerpts.slice(0, 3).join(' | ') || 'N/A'}`
    )
    .join('\n\n');

  try {
    const res = await withRetry(() =>
      ai.models.generateContent({
        model,
        contents: `Target Role: ${input.targetRole} at ${input.companyName}\n\n${dossierText}`,
        config: {
          systemInstruction:
            'You are the Hiring Committee Side-by-Side Comparison Agent. ' +
            'Compare the interviewed candidates objectively across composite interview scores, competencies, auto-captured Q&A evidence, risks, and integrity scores. ' +
            'Rank all candidates clearly, explain each finalist key advantage and primary risk, identify dimension winners (Technical Depth, System Architecture, Communication & Clarity, Execution & Problem Solving), and recommend 2 concrete tie-breaker reference/debrief questions.',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              topRecommendedCandidateId: { type: Type.STRING },
              topRecommendedCandidateName: { type: Type.STRING },
              executiveSummary: { type: Type.STRING },
              rankedCandidates: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    candidateId: { type: Type.STRING },
                    candidateName: { type: Type.STRING },
                    rank: { type: Type.NUMBER },
                    compositeScore: { type: Type.NUMBER },
                    verdictBadge: { type: Type.STRING },
                    keyAdvantage: { type: Type.STRING },
                    primaryRisk: { type: Type.STRING },
                  },
                  required: [
                    'candidateId',
                    'candidateName',
                    'rank',
                    'compositeScore',
                    'verdictBadge',
                    'keyAdvantage',
                    'primaryRisk',
                  ],
                },
              },
              dimensionWinners: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    dimension: { type: Type.STRING },
                    winnerName: { type: Type.STRING },
                    marginNote: { type: Type.STRING },
                  },
                  required: ['dimension', 'winnerName', 'marginNote'],
                },
              },
              tieBreakerQuestions: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
            },
            required: [
              'topRecommendedCandidateId',
              'topRecommendedCandidateName',
              'executiveSummary',
              'rankedCandidates',
              'dimensionWinners',
              'tieBreakerQuestions',
            ],
          },
        },
      })
    );

    const parsed = JSON.parse((res.text ?? '{}').trim()) as Partial<SideBySideComparisonReport>;
    const sorted = [...input.candidates].sort((a, b) => b.compositeScore - a.compositeScore);
    const topFallback = sorted[0];

    return {
      topRecommendedCandidateId: String(
        parsed.topRecommendedCandidateId || topFallback.candidateId
      ).trim(),
      topRecommendedCandidateName: String(
        parsed.topRecommendedCandidateName || topFallback.candidateName
      ).trim(),
      executiveSummary: String(parsed.executiveSummary || '').trim(),
      rankedCandidates: Array.isArray(parsed.rankedCandidates) && parsed.rankedCandidates.length > 0
        ? parsed.rankedCandidates.map((r, i) => ({
            candidateId: String(r.candidateId || sorted[i]?.candidateId || ''),
            candidateName: String(r.candidateName || sorted[i]?.candidateName || ''),
            rank: Number(r.rank) || i + 1,
            compositeScore: Number(r.compositeScore) || sorted[i]?.compositeScore || 75,
            verdictBadge: String(r.verdictBadge || sorted[i]?.recommendedOutcome || 'Hire'),
            keyAdvantage: String(r.keyAdvantage || ''),
            primaryRisk: String(r.primaryRisk || ''),
          }))
        : sorted.map((c, idx) => ({
            candidateId: c.candidateId,
            candidateName: c.candidateName,
            rank: idx + 1,
            compositeScore: c.compositeScore,
            verdictBadge: c.recommendedOutcome,
            keyAdvantage: c.keyStrengths[0] || 'Solid overall signal',
            primaryRisk: c.areasToProbeOrRisks[0] || 'Standard onboarding verification',
          })),
      dimensionWinners: Array.isArray(parsed.dimensionWinners)
        ? parsed.dimensionWinners.slice(0, 5).map((d) => ({
            dimension: String(d.dimension || ''),
            winnerName: String(d.winnerName || ''),
            marginNote: String(d.marginNote || ''),
          }))
        : [],
      tieBreakerQuestions: Array.isArray(parsed.tieBreakerQuestions)
        ? parsed.tieBreakerQuestions.slice(0, 3).map(String)
        : [],
      engine: `Gemini Comparison Committee Agent (${model})`,
      generatedAt: new Date().toISOString(),
    };
  } catch (err: unknown) {
    throw formatGeminiError(err);
  }
}
