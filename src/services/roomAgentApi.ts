export type RoomControllerAction =
  | 'deepen_probe'
  | 'adapt_next_question'
  | 'switch_to_coding'
  | 'advance_next'
  | 'wrap_up_early'
  | 'fast_track_hire';

export interface RubricDimensionScore {
  score: number;
  evidence: string;
}

export interface RecruiterProbeHint {
  id: string;
  title: string;
  hintQuestion: string;
  targetDimension: 'Technical Depth' | 'System Design' | 'Communication' | 'Clarity';
  priority: 'high' | 'medium';
}

export interface RoomAgentScoreRequest {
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

export interface RoomAgentScoreResponse {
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

export async function requestRoomAgentScore(
  payload: RoomAgentScoreRequest
): Promise<RoomAgentScoreResponse> {
  const response = await fetch('/api/ai/room-agent-score', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  const data = (await response.json().catch(() => ({}))) as RoomAgentScoreResponse & {
    error?: string;
  };

  if (!response.ok || !data.turnScores || !data.roomControl) {
    throw new Error(data.error || 'Failed to compute real-time rubric score and room agent action.');
  }

  return data;
}
