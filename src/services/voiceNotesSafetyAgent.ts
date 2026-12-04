import type { AutoInterviewNoteItem, Candidate } from '../types';
import type { OnlineInterviewQuestion } from './onlineInterviewService';
import type { AdaptiveProbeResponse } from './adaptiveProbeApi';
import type { VoiceNotesSafetyAgentResult } from './geminiVoiceNotesSafetyAgent';

export type { VoiceNotesSafetyAgentResult } from './geminiVoiceNotesSafetyAgent';

export type VoicePlaybackState =
  | 'idle'
  | 'speaking_probe'
  | 'paused_waiting_answer'
  | 'visual_fallback'
  | 'muted_manual';

export interface VoiceNotesSafetyRequestPayload {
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

export async function requestVoiceNotesSafetyAgent(
  payload: VoiceNotesSafetyRequestPayload
): Promise<VoiceNotesSafetyAgentResult> {
  const res = await fetch('/api/ai/voice-notes-safety-agent', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  const data = (await res.json().catch(() => ({}))) as VoiceNotesSafetyAgentResult & {
    error?: string;
  };

  if (!res.ok || !data.voicePlan || !data.capturedNote) {
    throw new Error(data.error || 'Voice, Notes & Safety Agent request failed.');
  }

  return data;
}

/**
 * Fallback Safety Guardian: builds a deterministic, grounded follow-up probe when
 * live Gemini probing is unavailable or returns an error AND the candidate's response
 * misses key rubric points or role skill requirements. Never pretends to be Gemini AI.
 */
export function buildDeterministicFallbackProbe(params: {
  question: OnlineInterviewQuestion;
  candidateAnswer: string;
  candidate?: Candidate | null;
  apiErrorMessage: string;
}): AdaptiveProbeResponse | null {
  const words = (params.candidateAnswer || '').trim().split(/\s+/).filter(Boolean);
  const lower = (params.candidateAnswer || '').toLowerCase();
  const expected: string[] = params.question.expectedKeyPoints || [];
  const uncoveredPoints = expected.filter((pt: string) => {
    const tokens = pt
      .toLowerCase()
      .split(/\W+/)
      .filter((t: string) => t.length > 3);
    return tokens.length > 0 && !tokens.some((tok: string) => lower.includes(tok));
  });

  const missingSkills = (params.candidate?.missing_skills || []).filter(
    (skill) => skill && !lower.includes(skill.toLowerCase())
  );

  // Trigger deterministic safety probe only when answer is brief or key concepts were skipped
  const isThinAnswer = words.length < 22;
  if (!isThinAnswer && uncoveredPoints.length === 0 && missingSkills.length === 0) {
    return null;
  }

  let followUpQuestion = '';
  let targetSignal = 'Fallback Technical Verification';
  let probeReason = '';
  const detectedGaps: string[] = [];

  if (isThinAnswer) {
    followUpQuestion = `You kept that fairly brief (${words.length} words). Could you walk through concrete implementation steps, edge cases, and trade-offs you would handle in production?`;
    targetSignal = 'Response Depth Check (Fallback Guard)';
    probeReason = `Fallback Safety Agent paused advancement because the response had only ${words.length} words and omitted production trade-offs (${params.apiErrorMessage}).`;
    detectedGaps.push(`Brief response (${words.length} words) lacking concrete architecture or edge cases.`);
  } else if (uncoveredPoints.length > 0) {
    const focusPoint = uncoveredPoints[0];
    followUpQuestion = `Before we move to the next topic, how would your design specifically address ${focusPoint.toLowerCase()} under failure or high load?`;
    targetSignal = `Missing Rubric Signal: ${focusPoint}`;
    probeReason = `Fallback Safety Agent paused advancement because expected rubric concept "${focusPoint}" was not covered in the answer.`;
    detectedGaps.push(`Uncovered rubric checkpoint: ${focusPoint}`);
  } else if (missingSkills.length > 0) {
    const gapSkill = missingSkills[0];
    followUpQuestion = `Your profile notes ${gapSkill} as a growth area for this role. How would you apply ${gapSkill} or mitigate risks around it in the scenario you just described?`;
    targetSignal = `Resume Skill Verification: ${gapSkill}`;
    probeReason = `Fallback Safety Agent paused advancement to verify role-critical skill "${gapSkill}" flagged on the candidate profile.`;
    detectedGaps.push(`Role skill verification target: ${gapSkill}`);
  }

  return {
    shouldProbeNow: true,
    probeType: missingSkills.length > 0 ? 'resume_claim' : 'edge_case',
    probeReason,
    followUpQuestion,
    targetSignal,
    detectedGaps,
    agentDeliberation: [
      {
        agentName: 'Fallback Safety Guardian',
        agentRole: 'Offline Continuity Agent',
        signal: 'probe',
        finding: probeReason,
      },
      {
        agentName: 'Voice & Notes Agent',
        agentRole: 'TTS & Evidence Logger',
        signal: 'verified',
        finding: 'Prepared browser TTS delivery and logged rationale note into recruiter scratchpad.',
      },
    ],
    engine: 'Deterministic Fallback Safety Agent',
    generatedAt: new Date().toISOString(),
  };
}

/**
 * Local fallback packet when /api/ai/voice-notes-safety-agent is unavailable.
 */
export function buildFallbackVoiceNotesSafetyResult(params: {
  panelistName: string;
  probeQuestion: string;
  probeType: string;
  probeRationale: string;
  candidateAnswer: string;
  detectedGaps?: string[];
  ttsAvailable: boolean;
  voiceEnabled: boolean;
}): VoiceNotesSafetyAgentResult {
  const excerpt = (params.candidateAnswer || '').trim().slice(0, 140);
  const introBridge =
    params.probeType === 'resume_claim'
      ? 'Before moving on, let us verify a point from your background.'
      : params.probeType === 'edge_case'
        ? 'Hold on, I want to check one edge case before the next question.'
        : 'Before we advance, could you clarify one detail?';

  return {
    voicePlan: {
      introBridge,
      spokenScript: `${introBridge} ${params.probeQuestion}`,
      recommendedRate: 1.0,
      recommendedPitch: 1.02,
      deliveryTone: 'analytical',
      pauseHoldGuidance: 'UI paused on probe card with recruiter rationale while TTS speaks aloud.',
    },
    capturedNote: {
      headline: `Paused for ${params.probeType.replace('_', ' ')} probe`,
      evidenceBullets: [
        ...(excerpt ? [`Candidate stated: "${excerpt}${params.candidateAnswer.length > 140 ? '...' : ''}"`] : []),
        ...(params.detectedGaps || []).slice(0, 2),
      ],
      recruiterRationaleNote: params.probeRationale || 'Targeted probe triggered prior to question advance.',
      scratchpadLine: `[Probe Rationale | ${params.panelistName}] ${params.probeRationale} -> Asked: "${params.probeQuestion}"`,
      claimVerificationStatus: 'needs_probe',
      actionTag: 'Probe Captured',
    },
    safetyPlan: {
      guardStatus: params.ttsAvailable && params.voiceEnabled ? 'protected' : 'fallback_ready',
      spokenFallbackCaption: params.probeQuestion,
      continuityNote:
        params.ttsAvailable && params.voiceEnabled
          ? 'Browser text-to-speech armed with automatic visual caption fallback.'
          : 'Audio playback muted/unavailable — Safe Visual Read-Along Card active.',
    },
    engine: 'Local Voice, Notes & Safety Guard',
    generatedAt: new Date().toISOString(),
  };
}

export function buildProbeAutoNoteEntry(params: {
  question: OnlineInterviewQuestion;
  probeQuestion: string;
  probeRationale: string;
  evidenceBullets: string[];
  panelistName: string;
  recordingOffsetSec?: number;
  fallbackUsed?: boolean;
}): AutoInterviewNoteItem {
  const nowStr = new Date().toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });

  return {
    id: `note-probe-${Date.now()}`,
    timestamp: nowStr,
    ...(typeof params.recordingOffsetSec === 'number'
      ? { recordingOffsetSec: params.recordingOffsetSec }
      : {}),
    questionCategory: `${params.question.category} • Probe Triggered`,
    questionText: params.probeQuestion,
    candidateSummary: params.probeRationale,
    keyPointsCaptured:
      params.evidenceBullets.length > 0
        ? params.evidenceBullets
        : [`Rationale: ${params.probeRationale}`],
    concernsOrFollowUps: [
      params.fallbackUsed
        ? 'Fallback Safety Guard paused progression and issued follow-up probe.'
        : 'Paused before advancing; awaiting candidate follow-up answer.',
    ],
    scoreOutOf10: 7,
    panelistName: `${params.panelistName} (Voice & Notes Agent)`,
    mode: 'voice',
  };
}
