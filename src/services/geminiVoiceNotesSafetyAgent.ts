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
    // non-json
  }
  return err instanceof Error ? err : new Error(raw || 'Voice, Notes & Safety Agent failed.');
}

export interface VoiceNotesSafetyAgentInput {
  candidateName: string;
  targetRole: string;
  panelistName: string;
  questionCategory: string;
  originalQuestion: string;
  candidateAnswer: string;
  probeQuestion: string;
  probeType: string;
  probeRationale: string;
  detectedGaps?: string[];
  ttsAvailable: boolean;
  voiceEnabled: boolean;
}

export interface VoiceNotesSafetyAgentResult {
  voicePlan: {
    introBridge: string;
    spokenScript: string;
    recommendedRate: number;
    recommendedPitch: number;
    deliveryTone: 'curious' | 'analytical' | 'encouraging' | 'direct';
    pauseHoldGuidance: string;
  };
  capturedNote: {
    headline: string;
    evidenceBullets: string[];
    recruiterRationaleNote: string;
    scratchpadLine: string;
    claimVerificationStatus: 'verified' | 'needs_probe' | 'unverified';
    actionTag: string;
  };
  safetyPlan: {
    guardStatus: 'protected' | 'fallback_ready';
    spokenFallbackCaption: string;
    continuityNote: string;
  };
  engine: string;
  generatedAt: string;
}

const VALID_TONES = new Set(['curious', 'analytical', 'encouraging', 'direct']);
const VALID_CLAIM_STATUS = new Set(['verified', 'needs_probe', 'unverified']);

export async function runVoiceNotesSafetyAgentWithGemini(
  input: VoiceNotesSafetyAgentInput
): Promise<VoiceNotesSafetyAgentResult> {
  const ai = getGeminiClient();
  const model = 'gemini-4-hydrogen';

  const cleanProbe = (input.probeQuestion || '').trim().slice(0, 1200);
  const cleanRationale = (input.probeRationale || '').trim().slice(0, 1000);
  if (!cleanProbe) {
    throw new Error('Probe follow-up question is required for the Voice, Notes & Safety Agent.');
  }

  const prompt = [
    `You are coordinating 3 real-time interview room micro-agents during a live pause-on-probe gate:`,
    `1. Voice Playback Director Agent: Crafts a crisp natural spoken bridge ("introBridge") + full TTS script ("spokenScript") and delivery cadence (rate 0.92-1.10, pitch 0.95-1.10) for ${input.panelistName} to read aloud via browser speechSynthesis.`,
    `2. Structured Notes Capture Agent: Extracts grounded evidence bullets from the candidate's answer, logs the recruiter rationale explaining why advancement paused on this probe, and formats a one-line recruiter scratchpad append note.`,
    `3. Fallback Safety Guardian Agent: Generates a clean visual caption & session-continuity note in case browser audio or speech synthesis is unavailable (ttsAvailable=${input.ttsAvailable}, voiceEnabled=${input.voiceEnabled}).`,
    ``,
    `Candidate: ${input.candidateName} | Role: ${input.targetRole} | Category: ${input.questionCategory}`,
    `Original Question: ${(input.originalQuestion || '').slice(0, 800)}`,
    `Candidate Answer: ${(input.candidateAnswer || '(Interjection mid-answer)').slice(0, 3000)}`,
    `Probe Type: ${input.probeType}`,
    `Triggered Probe Question: ${cleanProbe}`,
    `Committee / Recruiter Rationale: ${cleanRationale || 'Probe triggered to verify depth and trade-offs.'}`,
    input.detectedGaps?.length ? `Detected Gaps: ${input.detectedGaps.join('; ')}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const responseSchema = {
    type: Type.OBJECT,
    properties: {
      voicePlan: {
        type: Type.OBJECT,
        properties: {
          introBridge: { type: Type.STRING },
          spokenScript: { type: Type.STRING },
          recommendedRate: { type: Type.NUMBER },
          recommendedPitch: { type: Type.NUMBER },
          deliveryTone: {
            type: Type.STRING,
            enum: ['curious', 'analytical', 'encouraging', 'direct'],
          },
          pauseHoldGuidance: { type: Type.STRING },
        },
        required: [
          'introBridge',
          'spokenScript',
          'recommendedRate',
          'recommendedPitch',
          'deliveryTone',
          'pauseHoldGuidance',
        ],
      },
      capturedNote: {
        type: Type.OBJECT,
        properties: {
          headline: { type: Type.STRING },
          evidenceBullets: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          recruiterRationaleNote: { type: Type.STRING },
          scratchpadLine: { type: Type.STRING },
          claimVerificationStatus: {
            type: Type.STRING,
            enum: ['verified', 'needs_probe', 'unverified'],
          },
          actionTag: { type: Type.STRING },
        },
        required: [
          'headline',
          'evidenceBullets',
          'recruiterRationaleNote',
          'scratchpadLine',
          'claimVerificationStatus',
          'actionTag',
        ],
      },
      safetyPlan: {
        type: Type.OBJECT,
        properties: {
          guardStatus: { type: Type.STRING, enum: ['protected', 'fallback_ready'] },
          spokenFallbackCaption: { type: Type.STRING },
          continuityNote: { type: Type.STRING },
        },
        required: ['guardStatus', 'spokenFallbackCaption', 'continuityNote'],
      },
    },
    required: ['voicePlan', 'capturedNote', 'safetyPlan'],
  };

  try {
    const response = await withRetry(() =>
      ai.models.generateContent({
        model,
        contents: prompt,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema,
          temperature: 0.2,
        },
      })
    );

    const text = response.text?.trim();
    if (!text) {
      throw new Error('Voice, Notes & Safety Agent returned an empty response.');
    }

    const parsed = JSON.parse(text) as Omit<VoiceNotesSafetyAgentResult, 'engine' | 'generatedAt'>;
    const rawRate = Number(parsed.voicePlan?.recommendedRate);
    const rawPitch = Number(parsed.voicePlan?.recommendedPitch);

    return {
      voicePlan: {
        introBridge: (parsed.voicePlan?.introBridge || 'Before we move on,').trim(),
        spokenScript: (parsed.voicePlan?.spokenScript || cleanProbe).trim(),
        recommendedRate: Number.isFinite(rawRate) ? Math.max(0.85, Math.min(1.18, rawRate)) : 1.0,
        recommendedPitch: Number.isFinite(rawPitch) ? Math.max(0.9, Math.min(1.15, rawPitch)) : 1.02,
        deliveryTone: (VALID_TONES.has(parsed.voicePlan?.deliveryTone)
          ? parsed.voicePlan.deliveryTone
          : 'analytical') as VoiceNotesSafetyAgentResult['voicePlan']['deliveryTone'],
        pauseHoldGuidance: (
          parsed.voicePlan?.pauseHoldGuidance ||
          'Advancement paused on probe until candidate responds.'
        ).trim(),
      },
      capturedNote: {
        headline: (parsed.capturedNote?.headline || `Probe Triggered: ${input.probeType}`).trim(),
        evidenceBullets: Array.isArray(parsed.capturedNote?.evidenceBullets)
          ? parsed.capturedNote.evidenceBullets.map((b) => String(b).trim()).filter(Boolean).slice(0, 3)
          : [],
        recruiterRationaleNote: (
          parsed.capturedNote?.recruiterRationaleNote ||
          cleanRationale ||
          'Targeted probe issued prior to advancing.'
        ).trim(),
        scratchpadLine: (
          parsed.capturedNote?.scratchpadLine ||
          `[Probe: ${input.probeType}] ${cleanRationale || cleanProbe}`
        ).trim(),
        claimVerificationStatus: (VALID_CLAIM_STATUS.has(parsed.capturedNote?.claimVerificationStatus)
          ? parsed.capturedNote.claimVerificationStatus
          : 'needs_probe') as VoiceNotesSafetyAgentResult['capturedNote']['claimVerificationStatus'],
        actionTag: (parsed.capturedNote?.actionTag || 'Probe Active').trim(),
      },
      safetyPlan: {
        guardStatus:
          parsed.safetyPlan?.guardStatus === 'fallback_ready' || !input.ttsAvailable || !input.voiceEnabled
            ? 'fallback_ready'
            : 'protected',
        spokenFallbackCaption: (parsed.safetyPlan?.spokenFallbackCaption || cleanProbe).trim(),
        continuityNote: (
          parsed.safetyPlan?.continuityNote ||
          'Question progression paused cleanly with visual card + structured notes persisted.'
        ).trim(),
      },
      engine: `Voice, Notes & Safety Agent (${model})`,
      generatedAt: new Date().toISOString(),
    };
  } catch (err: unknown) {
    throw formatGeminiError(err);
  }
}
