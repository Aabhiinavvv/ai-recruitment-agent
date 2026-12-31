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
  const unverifiedClaims = (
    params.candidate?.digital_profile_report?.claimVerification?.unverifiedResumeSkills || []
  ).filter((skill) => skill && !lower.includes(skill.toLowerCase()));
  const primaryRepo =
    params.candidate?.digital_profile_report?.recentRepos?.find((r) => !r.isFork) ||
    params.candidate?.digital_profile_report?.recentRepos?.[0];

  const buzzwordHits = [
    'best practice',
    'scalable',
    'robust',
    'seamlessly',
    'leverage',
    'synergy',
    'industry standard',
    'generally',
    'usually',
    'in theory',
    'basically',
    'just use',
    'modern architecture',
    'high performance',
    'efficient',
  ].filter((phrase) => lower.includes(phrase));
  const hasConcreteNumbers = /\b\d+(\.\d+)?\s*(ms|s|sec|min|k|m|%|x|qps|rps|gb|mb|tb|users|nodes)?\b/i.test(
    params.candidateAnswer || ''
  );
  const hasFailureSpecifics = /(broke|failed|outage|incident|bug|bottleneck|trade-?off|rollback|latency spike|timeout|deadlock|memory leak)/i.test(
    lower
  );

  // Trigger deterministic safety probe when answer is thin, vague/rehearsed, or skips key proof
  const isThinAnswer = words.length < 22;
  const isVagueOrRehearsed =
    !isThinAnswer &&
    ((buzzwordHits.length >= 2 && !hasConcreteNumbers && !hasFailureSpecifics) ||
      (words.length >= 22 && !hasConcreteNumbers && !hasFailureSpecifics && uncoveredPoints.length > 0));

  if (
    !isThinAnswer &&
    !isVagueOrRehearsed &&
    uncoveredPoints.length === 0 &&
    missingSkills.length === 0 &&
    unverifiedClaims.length === 0
  ) {
    return null;
  }

  let followUpQuestion = '';
  let targetSignal = 'Fallback Technical Verification';
  let probeReason = '';
  let probeType: AdaptiveProbeResponse['probeType'] = 'edge_case';
  let answerQualityFlag: AdaptiveProbeResponse['answerQualityFlag'] = 'solid';
  let vaguenessScore = 30;
  let vaguenessReason = '';
  const detectedGaps: string[] = [];

  if (isThinAnswer) {
    probeType = primaryRepo ? 'github_repo' : 'vague_depth';
    answerQualityFlag = 'vague';
    vaguenessScore = 78;
    vaguenessReason = `Brief response (${words.length} words) missing concrete engineering specifics or trade-offs.`;
    followUpQuestion = params.question.depthProbeOnVague
      ? params.question.depthProbeOnVague
      : primaryRepo
        ? `You kept that brief — specifically in your GitHub repo "${primaryRepo.name}", what architectural trade-off did you make and what broke first when you tested edge cases?`
        : `You kept that fairly brief (${words.length} words). Could you walk through concrete implementation steps, metrics, edge cases, and what broke first in production?`;
    targetSignal = primaryRepo
      ? `GitHub Depth Check: ${primaryRepo.name}`
      : 'Response Depth Check (Fallback Guard)';
    probeReason = `Fallback Safety Agent paused advancement because the response had only ${words.length} words and omitted production trade-offs (${params.apiErrorMessage}).`;
    detectedGaps.push(`Brief response (${words.length} words) lacking concrete architecture or edge cases.`);
  } else if (isVagueOrRehearsed) {
    probeType = primaryRepo ? 'github_repo' : 'vague_depth';
    answerQualityFlag = buzzwordHits.length >= 2 ? 'rehearsed' : 'vague';
    vaguenessScore = buzzwordHits.length >= 2 ? 74 : 62;
    vaguenessReason =
      buzzwordHits.length >= 2
        ? `Answer used generic phrases (${buzzwordHits.slice(0, 2).join(', ')}) without concrete metrics or failure examples.`
        : 'Answer stayed high-level without concrete metrics, bottlenecks, or production trade-offs.';
    followUpQuestion = params.question.depthProbeOnVague
      ? params.question.depthProbeOnVague
      : primaryRepo
        ? `That sounds a bit high-level. Grounding this in "${primaryRepo.name}", why did you choose your current stack over a simpler alternative, and what actually failed or slowed down first?`
        : 'That stayed fairly textbook — can you point to one real project, give exact numbers (latency, traffic, or error rate), and describe what broke first?';
    targetSignal = answerQualityFlag === 'rehearsed' ? 'Rehearsed Answer Depth Probe' : 'Vague Answer Cross-Exam';
    probeReason = `Fallback Depth Guard auto-triggered because ${vaguenessReason.toLowerCase()}`;
    detectedGaps.push(vaguenessReason);
  } else if (uncoveredPoints.length > 0) {
    const focusPoint = uncoveredPoints[0];
    probeType = 'edge_case';
    answerQualityFlag = 'vague';
    vaguenessScore = 58;
    vaguenessReason = `Expected rubric checkpoint "${focusPoint}" was not addressed.`;
    followUpQuestion = `Before we move to the next topic, how would your design specifically address ${focusPoint.toLowerCase()} under failure or high load?`;
    targetSignal = `Missing Rubric Signal: ${focusPoint}`;
    probeReason = `Fallback Safety Agent paused advancement because expected rubric concept "${focusPoint}" was not covered in the answer.`;
    detectedGaps.push(`Uncovered rubric checkpoint: ${focusPoint}`);
  } else if (unverifiedClaims.length > 0 || missingSkills.length > 0) {
    const gapSkill = unverifiedClaims[0] || missingSkills[0];
    probeType = 'resume_claim';
    answerQualityFlag = 'evasive';
    vaguenessScore = 60;
    vaguenessReason = `Claimed or required skill "${gapSkill}" lacks concrete verification in the answer.`;
    followUpQuestion = `Your resume/profile flags "${gapSkill}" without matching public repo proof. Walk through a specific production bug or design trade-off you handled using ${gapSkill}.`;
    targetSignal = `Resume/GitHub Claim Verification: ${gapSkill}`;
    probeReason = `Fallback Safety Agent paused advancement to verify "${gapSkill}" flagged on the candidate profile.`;
    detectedGaps.push(`Unverified profile skill: ${gapSkill}`);
  }

  return {
    shouldProbeNow: true,
    probeType,
    probeReason,
    followUpQuestion,
    targetSignal,
    detectedGaps,
    answerQualityFlag,
    vaguenessScore,
    vaguenessReason,
    agentDeliberation: [
      {
        agentName: 'Fallback Safety Guardian',
        agentRole: 'Depth & Continuity Agent',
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
