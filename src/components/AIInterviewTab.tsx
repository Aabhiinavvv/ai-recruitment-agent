import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import {
  Camera,
  CameraOff,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  CheckCircle2,
  AlertTriangle,
  Play,
  FastForward,
  Award,
  RefreshCw,
  Video,
  UserCheck,
  ShieldCheck,
  Sparkles,
  Share2,
  Copy,
  ExternalLink,
  Code,
  FileText,
  Lightbulb,
  Clock,
  Layers,
  ChevronRight,
  Sliders,
  Send,
  Zap,
  Check,
  X,
  RotateCcw,
  Headphones,
  Radio,
  Eye,
  Maximize2,
  ArrowRight,
  MessageSquare,
  Activity,
  Terminal,
  Cpu,
  User,
  Users,
  Compass,
  FileCheck,
  Clipboard,
  ShieldAlert,
  Volume1,
  Pause,
  AlertCircle,
  TrendingUp,
  Calendar,
  Download,
  Bot,
  Gauge,
  Target,
  Lock,
  Mail,
  ArrowLeftRight,
  PlayCircle,
  GitPullRequest,
} from 'lucide-react';
import {
  AutoInterviewNoteItem,
  Candidate,
  CandidateDigitalProfileReport,
  CodingArenaSummary,
  CodingProblemAttemptRecord,
  CompanyCustomProblem,
  GuestInviteSummary,
  HiringBrief,
  InterviewConclusionSummary,
  InterviewRoundFeedback,
  ScheduledInterview,
  SystemDesignWhiteboardSummary,
  PrReviewRoundSummary,
  CrossRoundConsistencyReport,
  CandidatePanelConsensusState,
  LockedPanelDecision,
} from '../types';
import {
  onlineInterviewService,
  OnlineInterviewQuestion,
  CandidateAnswerEvaluation,
  AI_PANEL_INTERVIEWERS,
  PanelInterviewer,
  SandboxExecutionResult,
  IntegrityAuditEvent,
  IntegrityReport,
} from '../services/onlineInterviewService';
import {
  buildLiveAutoNoteItem,
  buildLocalInterviewNotesAndConclusion,
} from '../services/interviewNotesService';
import { fetchAIInterviewConclusion } from '../services/interviewConclusionApi';
import {
  requestAdaptiveProbe,
  AdaptiveProbeResponse,
} from '../services/adaptiveProbeApi';
import {
  requestRoomAgentScore,
  RoomAgentScoreResponse,
  RecruiterProbeHint,
} from '../services/roomAgentApi';
import {
  createGuestInviteApi,
  fetchGuestInviteFeedbackApi,
  fetchPreviewGuestInvitesApi,
  fetchRecruiterGuestInvitesApi,
} from '../services/guestPortalApi';
import { useAuth } from '../contexts/AuthContext';
import { useCompany } from '../contexts/CompanyContext';
import {
  buildDeterministicFallbackProbe,
  buildFallbackVoiceNotesSafetyResult,
  buildProbeAutoNoteEntry,
  requestVoiceNotesSafetyAgent,
  VoiceNotesSafetyAgentResult,
  VoicePlaybackState,
} from '../services/voiceNotesSafetyAgent';
import {
  buildDeterministicCodeVerifierFallback,
  CodeVerifierAgentReport,
  ExecutableUnitTestCase,
  requestAgentGeneratedEdgeTests,
  requestRealCodeSandboxRun,
} from '../services/codeVerifierAgentApi';
import { PracticeInterviewMode } from './PracticeInterviewMode';
import { InterviewSchedulerModal } from './InterviewSchedulerModal';
import { formatTime12h, getFormatDisplayLabel } from '../services/interviewSchedulerService';
import {
  GmailAuthError,
  isValidEmailAddress,
  sendCandidateEmailViaGmail,
} from '../services/gmailService';
import {
  buildFallbackComparisonReport,
  buildFallbackFollowUpEmail,
  CandidateComparisonSnapshot,
  DebriefFollowUpEmailResult,
  requestFollowUpEmailAgent,
  requestSideBySideComparisonAgent,
  SideBySideComparisonReport,
} from '../services/debriefFollowUpAgentApi';
import {
  CANDIDATE_CHART_SERIES_COLORS,
  MultiCandidateInterviewGraphs,
} from './CandidateComparisonCharts';
import { LiveCodingArenaPortal } from './LiveCodingArenaPortal';
import { CodingLeaderboardPanel } from './CodingLeaderboardPanel';
import { SystemDesignWhiteboardPortal } from './SystemDesignWhiteboardPortal';
import { PrReviewDebugPortal } from './PrReviewDebugPortal';
import { PanelConsensusPanel } from './PanelConsensusPanel';
import { CompanyProblemBankPanel } from './CompanyProblemBankPanel';
import { CrossExamPanel } from './CrossExamPanel';
import { buildCandidateProfileEvidencePayload } from '../services/crossExamApi';
import { runCrossRoundConsistencyAuditApi } from '../services/consistencyCheckApi';
import {
  buildDossierReplayClips,
  DecisionDossierModal,
  type DossierReplayClip,
} from './DecisionDossierModal';
import {
  DEFAULT_SIGNAL_CHECKLIST,
  FLAG_META,
  getCompetencyBudgetsForRound,
  InterviewerCoPilotRail,
  type FlaggedMomentKind,
  type InterviewerFlaggedMoment,
  type SignalChecklistItem,
} from './InterviewerCoPilotRail';
import { formatClipTime } from '../utils/codeDiff';

interface AIInterviewTabProps {
  brief?: HiringBrief | null;
  candidates?: Candidate[];
  selectedCandidateId?: string | null;
  onSelectCandidateId?: (id: string) => void;
  onSaveFeedback?: (candidateId: string, feedback: InterviewRoundFeedback) => void;
  onSaveCodingArenaResult?: (candidateId: string, summary: CodingArenaSummary) => void;
  onSaveSystemDesignResult?: (candidateId: string, summary: SystemDesignWhiteboardSummary) => void;
  onSavePrReviewResult?: (candidateId: string, summary: PrReviewRoundSummary) => void;
  onSaveConsistencyReport?: (candidateId: string, report: CrossRoundConsistencyReport) => void;
  onSavePanelConsensus?: (
    candidateId: string,
    nextState: CandidatePanelConsensusState,
    decisionAction?: { outcome: LockedPanelDecision['outcome']; rationale: string }
  ) => void;
  onUpdateCandidateResume?: (
    candidateId: string,
    payload: { resumeText: string; fileName?: string }
  ) => void;
  onAppendAudit?: (actor: string, action: string, subject: string) => void;
  resumeReadinessScore?: number;
  scheduledInterviews?: ScheduledInterview[];
  activeScheduledSessionId?: string | null;
  onConfirmSchedule?: (scheduled: ScheduledInterview) => void;
  isSystemAutopilot?: boolean;
  sharedGuestInvites?: GuestInviteSummary[];
  onRegisterGuestInvite?: (invite: GuestInviteSummary) => void;
  requestedViewMode?: {
    mode:
      | 'recruiter_console'
      | 'coding_arena'
      | 'problem_bank'
      | 'system_design_board'
      | 'pr_review_lab'
      | 'async_candidate_portal'
      | 'practice_interview'
      | 'compare_candidates'
      | 'panel_consensus';
    nonce: number;
  } | null;
  canScheduleInterviews?: boolean;
  canSendOutreach?: boolean;
  userRole?: 'admin' | 'recruiter' | 'interviewer';
  onOpenBilling?: () => void;
  companyId?: string | null;
  companyProblemBank?: CompanyCustomProblem[];
  isLoadingProblemBank?: boolean;
  onSaveProblemBankItem?: (
    draft: Omit<
      CompanyCustomProblem,
      'problemId' | 'companyId' | 'createdByUid' | 'createdAt' | 'updatedAt'
    > & {
      problemId?: string;
      createdByUid?: string;
      createdAt?: string;
    }
  ) => Promise<CompanyCustomProblem>;
  onDeleteProblemBankItem?: (problemId: string) => Promise<void>;
}

type InterviewPhase = 'lobby' | 'in_progress' | 'completed';
type RoundTypeOption = 'technical' | 'system_design' | 'coding' | 'behavioral';
type InterviewerMode = 'solo' | 'panel';
type ViewMode =
  | 'recruiter_console'
  | 'coding_arena'
  | 'problem_bank'
  | 'system_design_board'
  | 'pr_review_lab'
  | 'async_candidate_portal'
  | 'practice_interview'
  | 'compare_candidates'
  | 'panel_consensus';

export const AIInterviewTab: React.FC<AIInterviewTabProps> = ({
  brief,
  candidates = [],
  selectedCandidateId,
  onSelectCandidateId,
  onSaveFeedback,
  onSaveCodingArenaResult,
  onSaveSystemDesignResult,
  onSavePrReviewResult,
  onSaveConsistencyReport,
  onSavePanelConsensus,
  onUpdateCandidateResume,
  onAppendAudit,
  resumeReadinessScore = 85,
  scheduledInterviews = [],
  activeScheduledSessionId,
  onConfirmSchedule,
  isSystemAutopilot = true,
  sharedGuestInvites,
  onRegisterGuestInvite,
  requestedViewMode,
  canScheduleInterviews = true,
  canSendOutreach = true,
  userRole = 'admin',
  onOpenBilling,
  companyId = null,
  companyProblemBank = [],
  isLoadingProblemBank = false,
  onSaveProblemBankItem,
  onDeleteProblemBankItem,
}) => {
  const { user, idToken, gmailAccessToken, connectGmail, clearGmailAccessToken } = useAuth();
  const { checkQuota, recordUsageMetric } = useCompany();
  const interviewQuota = checkQuota({ resource: 'interviews', requestedAmount: 1 });
  const [interviewQuotaError, setInterviewQuotaError] = useState<string | null>(null);

  // Top-level View Mode: Recruiter Console vs Asynchronous Candidate Self-Serve Portal
  const [viewMode, setViewMode] = useState<ViewMode>('recruiter_console');

  useEffect(() => {
    if (requestedViewMode?.mode) {
      setViewMode(requestedViewMode.mode);
    }
  }, [requestedViewMode]);

  // Candidate selection
  const [activeCandId, setActiveCandId] = useState<string>(
    selectedCandidateId || candidates[0]?.candidate_id || 'CAN-9821'
  );

  // Sync external candidate selection (e.g. when launching from Hiring Workflow / Scheduled Zoom card)
  useEffect(() => {
    if (selectedCandidateId) {
      setActiveCandId(selectedCandidateId);
    }
  }, [selectedCandidateId]);

  const activeCandidate = useMemo(() => {
    return candidates.find((c) => c.candidate_id === activeCandId) || candidates[0] || null;
  }, [candidates, activeCandId]);

  // Session configuration
  const [roundType, setRoundType] = useState<RoundTypeOption>('technical');
  const [interviewerMode, setInterviewerMode] = useState<InterviewerMode>('panel');
  const [phase, setPhase] = useState<InterviewPhase>('lobby');
  const [sessionTimer, setSessionTimer] = useState<number>(0);
  const [isTimerRunning, setIsTimerRunning] = useState<boolean>(false);

  // Audio / Video stream & diagnostics
  const [isCameraActive, setIsCameraActive] = useState<boolean>(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [micVolumeLevel, setMicVolumeLevel] = useState<number>(0);
  const [audioSpectrum, setAudioSpectrum] = useState<number[]>([10, 20, 15, 30, 45, 25, 15, 10]);
  const [isVoiceAiEnabled, setIsVoiceAiEnabled] = useState<boolean>(true);
  const [isAiSpeaking, setIsAiSpeaking] = useState<boolean>(false);
  const [isBackchannelingEnabled, setIsBackchannelingEnabled] = useState<boolean>(true);
  const [activeBackchannelNote, setActiveBackchannelNote] = useState<string | null>(null);

  // Web Speech recognition state
  const [isListening, setIsListening] = useState<boolean>(false);
  const [answerInput, setAnswerInput] = useState<string>('');
  const [speechStatus, setSpeechStatus] = useState<string>('Ready to capture voice response.');
  const [wordsPerMinute, setWordsPerMinute] = useState<number>(0);
  const speechStartTimeRef = useRef<number | null>(null);

  // Feature 3: Real Isolated JS/TS Code Sandbox & Verifier Agent State
  const [answerMode, setAnswerMode] = useState<'voice' | 'text' | 'code'>('voice');
  const [codeContent, setCodeContent] = useState<string>('');
  const [codeLanguage, setCodeLanguage] = useState<string>('typescript');
  const [sandboxResult, setSandboxResult] = useState<SandboxExecutionResult | null>(null);
  const [isExecutingSandbox, setIsExecutingSandbox] = useState<boolean>(false);
  const [codeVerifierReport, setCodeVerifierReport] = useState<CodeVerifierAgentReport | null>(null);
  const [codeVerifierNotice, setCodeVerifierNotice] = useState<string | null>(null);
  const [isGeneratingEdgeTests, setIsGeneratingEdgeTests] = useState<boolean>(false);
  const [customTestCases, setCustomTestCases] = useState<ExecutableUnitTestCase[]>([]);

  // Feature 5: Environmental Integrity & Anti-Cheat State
  const [integrityEvents, setIntegrityEvents] = useState<IntegrityAuditEvent[]>([]);
  const [motionScore, setMotionScore] = useState<number>(0);
  const [showIntegrityDrawer, setShowIntegrityDrawer] = useState<boolean>(false);
  const keystrokeCountRef = useRef<number>(0);

  // Interview Questions & History
  const [questionPool, setQuestionPool] = useState<OnlineInterviewQuestion[]>([]);
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState<number>(0);
  const [activeFollowUpPrompt, setActiveFollowUpPrompt] = useState<string | null>(null);
  const [inspectedReportsByCand, setInspectedReportsByCand] = useState<
    Record<string, CandidateDigitalProfileReport>
  >({});
  const [showDecisionDossier, setShowDecisionDossier] = useState<boolean>(false);
  const [activeReplayClip, setActiveReplayClip] = useState<DossierReplayClip | null>(null);
  const clipEndTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Real-Time Interviewer Co-Pilot & Time-Pacing Coach (private interviewer side rail)
  const [coPilotTotalMins, setCoPilotTotalMins] = useState<number>(45);
  const [competencyElapsedSec, setCompetencyElapsedSec] = useState<Record<string, number>>({});
  const [activeCompetencyId, setActiveCompetencyId] = useState<string | null>(null);
  const [signalChecklist, setSignalChecklist] = useState<SignalChecklistItem[]>(
    () => DEFAULT_SIGNAL_CHECKLIST.map((s) => ({ ...s }))
  );
  const [flaggedMoments, setFlaggedMoments] = useState<InterviewerFlaggedMoment[]>([]);
  const [isCoPilotRailOpen, setIsCoPilotRailOpen] = useState<boolean>(true);
  const [history, setHistory] = useState<
    Array<{
      question: OnlineInterviewQuestion;
      answer: string;
      evaluation: CandidateAnswerEvaluation;
      timestamp: number;
    }>
  >([]);
  const [latestEvaluation, setLatestEvaluation] = useState<CandidateAnswerEvaluation | null>(null);

  // Feature 4: Async Candidate Portal Specific State
  const [asyncStep, setAsyncStep] = useState<'welcome' | 'tech_check' | 'recording' | 'submitted'>('welcome');
  const [asyncPrepCountdown, setAsyncPrepCountdown] = useState<number>(60);
  const [asyncRecordCountdown, setAsyncRecordCountdown] = useState<number>(180);
  const [isAsyncRecording, setIsAsyncRecording] = useState<boolean>(false);
  const [asyncAttemptsCount, setAsyncAttemptsCount] = useState<number>(1);
  const [asyncAnswers, setAsyncAnswers] = useState<Record<string, string>>({});
  const [asyncReceiptCode, setAsyncReceiptCode] = useState<string | null>(null);

  // Modals & UI Controls
  const [showInviteModal, setShowInviteModal] = useState<boolean>(false);
  const [showSchedulerModal, setShowSchedulerModal] = useState<boolean>(false);
  const [showIdeasDrawer, setShowIdeasDrawer] = useState<boolean>(false);
  const [linkCopied, setLinkCopied] = useState<boolean>(false);
  const [zoomLinkCopied, setZoomLinkCopied] = useState<boolean>(false);
  const [feedbackSaved, setFeedbackSaved] = useState<boolean>(false);

  // Auto-Generated Interview Notes & Conclusion State
  const [autoNotes, setAutoNotes] = useState<AutoInterviewNoteItem[]>([]);
  const [recruiterScratchpad, setRecruiterScratchpad] = useState<string>('');
  const [conclusionSummary, setConclusionSummary] = useState<InterviewConclusionSummary | null>(null);
  const [isSynthesizingConclusion, setIsSynthesizingConclusion] = useState<boolean>(false);
  const [conclusionError, setConclusionError] = useState<string | null>(null);
  const [autoSavedReportId, setAutoSavedReportId] = useState<string | null>(null);
  const [notesCopied, setNotesCopied] = useState<boolean>(false);

  // Real-Time Adaptive AI Questioning & Live Follow-Up Probes State
  const [isAdaptiveProbingEnabled, setIsAdaptiveProbingEnabled] = useState<boolean>(true);
  const [activeAdaptiveProbe, setActiveAdaptiveProbe] = useState<AdaptiveProbeResponse | null>(null);
  const [isGeneratingAdaptiveProbe, setIsGeneratingAdaptiveProbe] = useState<boolean>(false);
  const [adaptiveProbeError, setAdaptiveProbeError] = useState<string | null>(null);

  // Voice Playback, Notes Capture & Fallback Safety Agent State
  const [voicePlaybackState, setVoicePlaybackState] = useState<VoicePlaybackState>('idle');
  const [voicePlaybackRate, setVoicePlaybackRate] = useState<number>(1.02);
  const [isAutoCaptureProbeNotes, setIsAutoCaptureProbeNotes] = useState<boolean>(true);
  const [isPausedOnProbe, setIsPausedOnProbe] = useState<boolean>(false);
  const [voiceAgentPacket, setVoiceAgentPacket] = useState<VoiceNotesSafetyAgentResult | null>(null);
  const [fallbackSafetyNotice, setFallbackSafetyNotice] = useState<string | null>(null);
  const [activeProbeSpokenCaption, setActiveProbeSpokenCaption] = useState<string | null>(null);

  // Real-Time Answer Scoring, Rubric Meter & Agentic Room Controller State
  const [isAgentAutopilot, setIsAgentAutopilot] = useState<boolean>(isSystemAutopilot);

  useEffect(() => {
    setIsAgentAutopilot(isSystemAutopilot);
  }, [isSystemAutopilot]);

  const [agentPanelistOverrideId, setAgentPanelistOverrideId] = useState<'sarah' | 'marcus' | 'elena' | null>(null);
  const [rubricTurnHistory, setRubricTurnHistory] = useState<
    Array<{
      technicalDepth: number;
      systemDesign: number;
      communication: number;
      clarity: number;
    }>
  >([]);
  const [latestRoomAgentResult, setLatestRoomAgentResult] = useState<RoomAgentScoreResponse | null>(null);
  const [isScoringRubricAgent, setIsScoringRubricAgent] = useState<boolean>(false);
  const [roomAgentError, setRoomAgentError] = useState<string | null>(null);
  const [agentControlLog, setAgentControlLog] = useState<
    Array<{
      id: string;
      timestamp: string;
      agentName: string;
      action: string;
      rationale: string;
      mode: 'autopilot' | 'manual';
    }>
  >([]);

  // Real Candidate Guest Portal Link & PostgreSQL Sync State
  const [guestInvites, setGuestInvites] = useState<GuestInviteSummary[]>(sharedGuestInvites || []);
  const [activeGeneratedInvite, setActiveGeneratedInvite] = useState<GuestInviteSummary | null>(null);
  const [activeInviteBrief, setActiveInviteBrief] = useState<string | null>(null);
  const [isGeneratingGuestLink, setIsGeneratingGuestLink] = useState<boolean>(false);
  const [guestLinkError, setGuestLinkError] = useState<string | null>(null);
  const [isSyncingGuestSubmissions, setIsSyncingGuestSubmissions] = useState<boolean>(false);
  const syncedGuestTokensRef = useRef<Set<string>>(new Set());
  const previewGuestTokensRef = useRef<string[]>([]);

  useEffect(() => {
    if (!sharedGuestInvites || sharedGuestInvites.length === 0) return;
    setGuestInvites((prev) => {
      const byToken = new Map(prev.map((i) => [i.token, i]));
      sharedGuestInvites.forEach((s) => byToken.set(s.token, s));
      return Array.from(byToken.values());
    });
  }, [sharedGuestInvites]);

  const activeCandidateScheduledSession = useMemo(() => {
    if (activeScheduledSessionId) {
      const exact = scheduledInterviews.find(
        (s) => s.id === activeScheduledSessionId && s.candidateId === activeCandidate?.candidate_id
      );
      if (exact) return exact;
    }
    return scheduledInterviews.find((s) => s.candidateId === activeCandidate?.candidate_id) || null;
  }, [scheduledInterviews, activeScheduledSessionId, activeCandidate?.candidate_id]);

  // Sync roundType when a scheduled session is launched
  useEffect(() => {
    if (!activeScheduledSessionId) return;
    const launched = scheduledInterviews.find((s) => s.id === activeScheduledSessionId);
    if (launched) {
      setViewMode('recruiter_console');
      if (launched.roundType === 'coding') setRoundType('coding');
      else if (launched.roundType === 'hr') setRoundType('behavioral');
      else setRoundType('technical');
    }
  }, [activeScheduledSessionId, scheduledInterviews]);

  // Media Refs
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const asyncVideoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const prevFrameDataRef = useRef<Uint8ClampedArray | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recognitionRef = useRef<any>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const micIntervalRef = useRef<any>(null);

  // Post-Interview Recording & Playback State (In-Browser MediaRecorder + Fallback HUD Stream)
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const recordingCanvasIntervalRef = useRef<any>(null);
  const syntheticStreamRef = useRef<MediaStream | null>(null);
  const recordingStartMsRef = useRef<number | null>(null);
  const recordedUrlRef = useRef<string | null>(null);
  const playbackVideoRef = useRef<HTMLVideoElement | null>(null);
  const liveQuestionHudRef = useRef<{ candidateName: string; qIdx: number; totalQ: number }>({
    candidateName: 'Candidate',
    qIdx: 1,
    totalQ: 1,
  });

  const [isRecordingSession, setIsRecordingSession] = useState<boolean>(false);
  const [recordedSessionUrl, setRecordedSessionUrl] = useState<string | null>(null);
  const [recordedDurationSec, setRecordedDurationSec] = useState<number>(0);
  const [recordingNotice, setRecordingNotice] = useState<string | null>(null);
  const [activeSeekNoteId, setActiveSeekNoteId] = useState<string | null>(null);

  // One-Click Candidate Follow-Up Email & Gmail Dispatch Agent State
  const [followUpIntent, setFollowUpIntent] = useState<
    'auto' | 'pass_invite' | 'constructive_rejection'
  >('auto');
  const [followUpEmailTo, setFollowUpEmailTo] = useState<string>(activeCandidate?.email || '');
  const [followUpEmailSubject, setFollowUpEmailSubject] = useState<string>('');
  const [followUpEmailBody, setFollowUpEmailBody] = useState<string>('');
  const [followUpAgentPacket, setFollowUpAgentPacket] =
    useState<DebriefFollowUpEmailResult | null>(null);
  const [isDraftingFollowUpEmail, setIsDraftingFollowUpEmail] = useState<boolean>(false);
  const [isSendingFollowUpGmail, setIsSendingFollowUpGmail] = useState<boolean>(false);
  const [followUpEmailNotice, setFollowUpEmailNotice] = useState<string | null>(null);
  const [followUpEmailSentInfo, setFollowUpEmailSentInfo] = useState<{
    messageId: string;
    to: string;
    sentAt: string;
  } | null>(null);
  const hasUserEditedEmailRef = useRef<boolean>(false);

  // Side-by-Side Candidate Comparison Agent State
  const [comparedCandidateIds, setComparedCandidateIds] = useState<string[]>(() =>
    candidates.slice(0, 3).map((c) => c.candidate_id)
  );
  const [comparisonReport, setComparisonReport] =
    useState<SideBySideComparisonReport | null>(null);
  const [isComparingCandidates, setIsComparingCandidates] = useState<boolean>(false);
  const [comparisonNotice, setComparisonNotice] = useState<string | null>(null);
  const [compareDisplayMode, setCompareDisplayMode] = useState<
    'all' | 'graphs' | 'matrix' | 'cards'
  >('all');

  useEffect(() => {
    setFollowUpEmailTo(activeCandidate?.email || '');
  }, [activeCandidate?.candidate_id, activeCandidate?.email]);

  useEffect(() => {
    if (candidates.length === 0) return;
    setComparedCandidateIds((prev) => {
      const validIds = prev.filter((id) => candidates.some((c) => c.candidate_id === id));
      if (validIds.length >= 2) return validIds;
      return candidates.slice(0, Math.min(3, candidates.length)).map((c) => c.candidate_id);
    });
  }, [candidates]);

  useEffect(() => {
    liveQuestionHudRef.current = {
      candidateName: activeCandidate?.name || 'Candidate',
      qIdx: currentQuestionIndex + 1,
      totalQ: Math.max(1, questionPool.length),
    };
  }, [activeCandidate?.name, currentQuestionIndex, questionPool.length]);

  const formatOffsetClock = useCallback((seconds: number) => {
    const safe = Math.max(0, Math.floor(seconds));
    const mins = Math.floor(safe / 60);
    const secs = safe % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  }, []);

  const getCurrentRecordingOffsetSec = useCallback(() => {
    if (recordingStartMsRef.current) {
      return Math.max(0, Math.round((Date.now() - recordingStartMsRef.current) / 1000));
    }
    return Math.max(0, sessionTimer);
  }, [sessionTimer]);

  const stopSessionMediaRecording = useCallback(() => {
    if (recordingCanvasIntervalRef.current) {
      clearInterval(recordingCanvasIntervalRef.current);
      recordingCanvasIntervalRef.current = null;
    }
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      try {
        recorder.stop();
      } catch {
        // Ignore if already stopped
      }
    }
    if (syntheticStreamRef.current) {
      syntheticStreamRef.current.getTracks().forEach((t) => t.stop());
      syntheticStreamRef.current = null;
    }
    setIsRecordingSession(false);
  }, []);

  const startSessionMediaRecording = useCallback(
    (liveStream: MediaStream | null) => {
      stopSessionMediaRecording();

      if (recordedUrlRef.current) {
        URL.revokeObjectURL(recordedUrlRef.current);
        recordedUrlRef.current = null;
      }
      setRecordedSessionUrl(null);
      setRecordedDurationSec(0);
      setActiveSeekNoteId(null);
      recordedChunksRef.current = [];
      recordingStartMsRef.current = Date.now();

      if (typeof MediaRecorder === 'undefined') {
        setRecordingNotice(
          'Browser MediaRecorder is unavailable here; timestamped notes still track elapsed Q&A offsets.'
        );
        return;
      }

      try {
        let targetStream: MediaStream | null = liveStream;
        let usingSyntheticCanvas = false;

        if (!targetStream || targetStream.getTracks().length === 0) {
          const recCanvas = document.createElement('canvas');
          recCanvas.width = 640;
          recCanvas.height = 360;
          const ctx = recCanvas.getContext('2d');
          const paintHud = () => {
            if (!ctx) return;
            const elapsedSec = recordingStartMsRef.current
              ? Math.max(0, Math.floor((Date.now() - recordingStartMsRef.current) / 1000))
              : 0;
            const { candidateName, qIdx, totalQ } = liveQuestionHudRef.current;

            ctx.fillStyle = '#0f172a';
            ctx.fillRect(0, 0, 640, 360);
            ctx.strokeStyle = '#6743ee';
            ctx.lineWidth = 3;
            ctx.strokeRect(16, 16, 608, 328);

            ctx.fillStyle = '#e11d48';
            ctx.beginPath();
            ctx.arc(46, 50, 7, 0, Math.PI * 2);
            ctx.fill();

            ctx.fillStyle = '#f8fafc';
            ctx.font = 'bold 18px sans-serif';
            ctx.fillText(`INTERVIEW SESSION RECORDING  •  ${formatOffsetClock(elapsedSec)}`, 66, 56);

            ctx.fillStyle = '#cbd5e1';
            ctx.font = '15px sans-serif';
            ctx.fillText(`Candidate: ${candidateName}`, 46, 112);
            ctx.fillText(`Active Question Prompt: Q${qIdx} of ${totalQ}`, 46, 146);

            ctx.fillStyle = '#8b5cf6';
            ctx.fillRect(46, 190, 548, 4);

            ctx.fillStyle = '#94a3b8';
            ctx.font = '13px sans-serif';
            ctx.fillText(
              'Audio/Video canvas fallback capture active (click any note timestamp to seek)',
              46,
              240
            );
          };

          paintHud();
          if (typeof recCanvas.captureStream === 'function') {
            targetStream = recCanvas.captureStream(4);
            syntheticStreamRef.current = targetStream;
            usingSyntheticCanvas = true;
            recordingCanvasIntervalRef.current = setInterval(paintHud, 250);
          }
        }

        if (!targetStream) {
          setRecordingNotice('Media stream unavailable; timestamped notes remain active.');
          return;
        }

        const candidateMimes = [
          'video/webm;codecs=vp9,opus',
          'video/webm;codecs=vp8,opus',
          'video/webm',
        ];
        const supportedMime = candidateMimes.find((m) => MediaRecorder.isTypeSupported(m));
        const recorder = supportedMime
          ? new MediaRecorder(targetStream, { mimeType: supportedMime })
          : new MediaRecorder(targetStream);

        recorder.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) {
            recordedChunksRef.current.push(ev.data);
          }
        };

        recorder.onstop = () => {
          if (recordingCanvasIntervalRef.current) {
            clearInterval(recordingCanvasIntervalRef.current);
            recordingCanvasIntervalRef.current = null;
          }
          const finalDuration = recordingStartMsRef.current
            ? Math.max(1, Math.round((Date.now() - recordingStartMsRef.current) / 1000))
            : 1;
          setRecordedDurationSec(finalDuration);

          if (recordedChunksRef.current.length > 0) {
            const blob = new Blob(recordedChunksRef.current, {
              type: supportedMime || 'video/webm',
            });
            const url = URL.createObjectURL(blob);
            if (recordedUrlRef.current) {
              URL.revokeObjectURL(recordedUrlRef.current);
            }
            recordedUrlRef.current = url;
            setRecordedSessionUrl(url);
          }
        };

        recorder.start(1000);
        mediaRecorderRef.current = recorder;
        setIsRecordingSession(true);
        setRecordingNotice(
          usingSyntheticCanvas
            ? 'In-browser session canvas recording active (webcam unavailable in environment).'
            : 'Local WebM camera & microphone recording active.'
        );
      } catch (err: unknown) {
        setIsRecordingSession(false);
        setRecordingNotice(
          err instanceof Error
            ? `Recording standby: ${err.message}`
            : 'Recording standby: timestamped Q&A tracking remains active.'
        );
      }
    },
    [formatOffsetClock, stopSessionMediaRecording]
  );

  const handleJumpToNoteTimestamp = useCallback((note: AutoInterviewNoteItem) => {
    if (clipEndTimerRef.current) {
      clearTimeout(clipEndTimerRef.current);
      clipEndTimerRef.current = null;
    }
    setActiveReplayClip(null);
    const offset = Math.max(0, note.recordingOffsetSec ?? 0);
    setActiveSeekNoteId(note.id);
    const player = playbackVideoRef.current;
    if (player) {
      player.scrollIntoView({ behavior: 'smooth', block: 'center' });
      try {
        player.currentTime = offset;
        void player.play().catch(() => {});
      } catch {
        // Ignore seek error if metadata is still loading
      }
    }
  }, []);

  const handlePlayReplayClip = useCallback((clip: DossierReplayClip) => {
    if (clipEndTimerRef.current) {
      clearTimeout(clipEndTimerRef.current);
      clipEndTimerRef.current = null;
    }
    setShowDecisionDossier(false);
    setActiveReplayClip(clip);
    if (clip.noteId) {
      setActiveSeekNoteId(clip.noteId);
    }
    const durationMs = Math.max(3000, Math.min(35000, (clip.endSec - clip.startSec) * 1000));
    setTimeout(() => {
      const player = playbackVideoRef.current;
      if (player) {
        player.scrollIntoView({ behavior: 'smooth', block: 'center' });
        try {
          player.currentTime = clip.startSec;
          void player.play().catch(() => {});
        } catch {
          // Ignore seek error if metadata is still loading
        }
        clipEndTimerRef.current = setTimeout(() => {
          try {
            player.pause();
          } catch {
            // noop
          }
          setActiveReplayClip(null);
        }, durationMs);
      }
    }, 80);
  }, []);

  useEffect(() => {
    return () => {
      if (clipEndTimerRef.current) {
        clearTimeout(clipEndTimerRef.current);
      }
    };
  }, []);

  const dossierClips = useMemo(
    () =>
      buildDossierReplayClips(
        history,
        autoNotes,
        recordedDurationSec || sessionTimer,
        flaggedMoments
      ),
    [history, autoNotes, recordedDurationSec, sessionTimer, flaggedMoments]
  );

  // Active question calculation
  const currentQuestion = questionPool[currentQuestionIndex] || null;

  const coPilotBudgets = useMemo(() => getCompetencyBudgetsForRound(roundType), [roundType]);

  const activeCoPilotCompetencyId = useMemo(() => {
    if (activeCompetencyId && coPilotBudgets.some((b) => b.id === activeCompetencyId)) {
      return activeCompetencyId;
    }
    const lower = (currentQuestion?.category || '').toLowerCase();
    if (lower.includes('design') || lower.includes('arch') || lower.includes('scale')) {
      return coPilotBudgets.find((b) => b.id === 'arch' || b.id === 'scale')?.id || coPilotBudgets[0].id;
    }
    if (lower.includes('code') || lower.includes('algo') || lower.includes('implement')) {
      return coPilotBudgets.find((b) => b.id === 'impl' || b.id === 'tech')?.id || coPilotBudgets[0].id;
    }
    if (lower.includes('debug') || lower.includes('test') || lower.includes('fail')) {
      return coPilotBudgets.find((b) => b.id === 'debug' || b.id === 'incident')?.id || coPilotBudgets[0].id;
    }
    if (lower.includes('lead') || lower.includes('behav') || lower.includes('cult')) {
      return (
        coPilotBudgets.find((b) => b.id === 'ownership' || b.id === 'conflict')?.id ||
        coPilotBudgets[coPilotBudgets.length - 1].id
      );
    }
    return coPilotBudgets[0].id;
  }, [activeCompetencyId, coPilotBudgets, currentQuestion?.category]);

  const handleFlagMoment = useCallback(
    (kind: FlaggedMomentKind, customLabel?: string) => {
      const comp =
        coPilotBudgets.find((b) => b.id === activeCoPilotCompetencyId) || coPilotBudgets[0];
      const offsetSec = sessionTimer;
      const clock = formatClipTime(offsetSec);
      const defaultTag = `${FLAG_META[kind].label} · Q${currentQuestionIndex + 1}`;
      const label = (customLabel || defaultTag).slice(0, 100);
      const noteId = `note-flag-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
      const flagId = `flag-${Date.now()}-${Math.floor(Math.random() * 1000)}`;

      const nextFlag: InterviewerFlaggedMoment = {
        id: flagId,
        kind,
        label,
        competencyId: comp.id,
        competencyLabel: comp.label,
        questionIndex: currentQuestionIndex,
        offsetSec,
        timestampClock: clock,
        noteId,
      };
      setFlaggedMoments((prev) => [nextFlag, ...prev]);

      // Sync straight into Live Auto-Captured Notes & Replay Timeline
      const noteItem: AutoInterviewNoteItem = {
        id: noteId,
        timestamp: new Date().toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        }),
        recordingOffsetSec: offsetSec,
        questionCategory: `${FLAG_META[kind].label} (${comp.label})`,
        questionText: currentQuestion?.question || `Q${currentQuestionIndex + 1}`,
        candidateSummary: `Interviewer hotkey flag at ${clock}: ${label}`,
        keyPointsCaptured: kind === 'strong' ? [label] : [],
        concernsOrFollowUps: kind === 'strong' ? [] : [label],
        scoreOutOf10: kind === 'strong' ? 9 : kind === 'red_flag' ? 3 : 5.5,
        panelistName: 'Interviewer Co-Pilot Flag',
        mode: 'text',
      };
      setAutoNotes((prev) => [...prev, noteItem]);
    },
    [coPilotBudgets, activeCoPilotCompetencyId, sessionTimer, currentQuestionIndex, currentQuestion]
  );

  const handleRemoveFlaggedMoment = useCallback((flagId: string) => {
    setFlaggedMoments((prev) => {
      const target = prev.find((f) => f.id === flagId);
      if (target?.noteId) {
        setAutoNotes((notes) => notes.filter((n) => n.id !== target.noteId));
      }
      return prev.filter((f) => f.id !== flagId);
    });
  }, []);

  // Running session averages for the Live Rubric Meter
  const runningRubricAverages = useMemo(() => {
    if (rubricTurnHistory.length === 0) return null;
    const count = rubricTurnHistory.length;
    const totals = rubricTurnHistory.reduce(
      (acc, t) => ({
        technicalDepth: acc.technicalDepth + t.technicalDepth,
        systemDesign: acc.systemDesign + t.systemDesign,
        communication: acc.communication + t.communication,
        clarity: acc.clarity + t.clarity,
      }),
      { technicalDepth: 0, systemDesign: 0, communication: 0, clarity: 0 }
    );
    return {
      technicalDepth: Math.round((totals.technicalDepth / count) * 10) / 10,
      systemDesign: Math.round((totals.systemDesign / count) * 10) / 10,
      communication: Math.round((totals.communication / count) * 10) / 10,
      clarity: Math.round((totals.clarity / count) * 10) / 10,
    };
  }, [rubricTurnHistory]);

  // Active interviewer calculation for panel mode (respects Agentic Room Controller handoff)
  const activePanelist: PanelInterviewer = useMemo(() => {
    if (agentPanelistOverrideId) {
      const assigned = AI_PANEL_INTERVIEWERS.find((p) => p.id === agentPanelistOverrideId);
      if (assigned) return assigned;
    }
    if (interviewerMode === 'solo') {
      return AI_PANEL_INTERVIEWERS[0];
    }
    const currentQ = questionPool[currentQuestionIndex];
    if (currentQ?.interviewerId) {
      return AI_PANEL_INTERVIEWERS.find((p) => p.id === currentQ.interviewerId) || AI_PANEL_INTERVIEWERS[0];
    }
    return AI_PANEL_INTERVIEWERS[currentQuestionIndex % AI_PANEL_INTERVIEWERS.length];
  }, [agentPanelistOverrideId, interviewerMode, questionPool, currentQuestionIndex]);

  // Sync candidate selection change
  const handleSelectCandidate = (candId: string) => {
    setActiveCandId(candId);
    if (onSelectCandidateId) {
      onSelectCandidateId(candId);
    }
  };

  const activeProfileReport = useMemo(() => {
    if (!activeCandidate) return null;
    return (
      inspectedReportsByCand[activeCandidate.candidate_id] ||
      activeCandidate.digital_profile_report ||
      null
    );
  }, [activeCandidate, inspectedReportsByCand]);

  const handleProfileInspectedForCrossExam = useCallback(
    (report: CandidateDigitalProfileReport) => {
      if (!activeCandidate) return;
      setInspectedReportsByCand((prev) => ({
        ...prev,
        [activeCandidate.candidate_id]: report,
      }));
      const enrichedCand: Candidate = {
        ...activeCandidate,
        digital_profile_report: report,
      };
      const refreshedQuestions = onlineInterviewService.generateQuestionPool(
        enrichedCand,
        brief || null,
        roundType
      );
      setQuestionPool(refreshedQuestions);
      setCurrentQuestionIndex(0);
      onAppendAudit?.(
        'Profile Inspector Agent',
        `Inspected GitHub/LinkedIn (${report.recentRepos.length} repo(s)) and refreshed interview cross-exam queue`,
        `${activeCandidate.name} (${activeCandidate.candidate_id})`
      );
    },
    [activeCandidate, brief, roundType, onAppendAudit]
  );

  const handleInjectCrossExamQuestions = useCallback(
    (newQuestions: OnlineInterviewQuestion[], mode: 'prepend' | 'replace') => {
      if (newQuestions.length === 0) return;
      if (mode === 'replace') {
        setQuestionPool(newQuestions);
        setCurrentQuestionIndex(0);
      } else {
        setQuestionPool((prev) => {
          const incomingTexts = new Set(
            newQuestions.map((q) => q.question.trim().toLowerCase())
          );
          const remaining = prev.filter(
            (q) => !incomingTexts.has(q.question.trim().toLowerCase())
          );
          return [...newQuestions, ...remaining];
        });
        setCurrentQuestionIndex(0);
      }
      onAppendAudit?.(
        'Cross-Exam Queue Agent',
        mode === 'replace'
          ? `Replaced live panel queue with ${newQuestions.length} profile-grounded questions`
          : `Prepended ${newQuestions.length} GitHub/Resume cross-exam question(s) to live queue`,
        activeCandidate?.name || 'Candidate'
      );
    },
    [activeCandidate?.name, onAppendAudit]
  );

  // Generate question pool when candidate or roundType changes
  useEffect(() => {
    const effectiveCandidate =
      activeCandidate && inspectedReportsByCand[activeCandidate.candidate_id]
        ? {
            ...activeCandidate,
            digital_profile_report: inspectedReportsByCand[activeCandidate.candidate_id],
          }
        : activeCandidate;
    const questions = onlineInterviewService.generateQuestionPool(
      effectiveCandidate,
      brief || null,
      roundType
    );
    setQuestionPool(questions);
    setCurrentQuestionIndex(0);
    setActiveFollowUpPrompt(null);
    setActiveAdaptiveProbe(null);
    setAdaptiveProbeError(null);
    setSandboxResult(null);
    setCodeVerifierReport(null);
    setCodeVerifierNotice(null);
    setCustomTestCases([]);
    if (questions[0]?.starterCode) {
      setCodeContent(questions[0].starterCode);
      setCodeLanguage(questions[0].codeLanguage || 'typescript');
    }
  }, [activeCandidate, brief, roundType, inspectedReportsByCand]);

  // Session duration timer + per-competency pacing timer
  useEffect(() => {
    let interval: ReturnType<typeof setInterval> | null = null;
    if (isTimerRunning) {
      interval = setInterval(() => {
        setSessionTimer((prev) => prev + 1);
        setCompetencyElapsedSec((prev) => ({
          ...prev,
          [activeCoPilotCompetencyId]: (prev[activeCoPilotCompetencyId] || 0) + 1,
        }));
      }, 1000);
    }
    return () => {
      if (interval) clearInterval(interval);
    };
  }, [isTimerRunning, activeCoPilotCompetencyId]);

  const formatTimer = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  // Feature 5: Tab Switch & Window Blur Integrity Detection
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.hidden && phase === 'in_progress') {
        const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
        const newEvent: IntegrityAuditEvent = {
          id: `evt-${Date.now()}`,
          timestamp: timeStr,
          type: 'tab_blur',
          severity: 'medium',
          details: 'Candidate navigated away or blurred the interview window.',
        };
        setIntegrityEvents((prev) => [...prev, newEvent]);
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [phase]);

  // Feature 5: Clipboard Paste Interception
  const handleAnswerPaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const pastedText = e.clipboardData.getData('text') || '';
    const wordCount = pastedText.trim().split(/\s+/).length;
    if (wordCount > 15) {
      const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
      const newEvent: IntegrityAuditEvent = {
        id: `evt-paste-${Date.now()}`,
        timestamp: timeStr,
        type: 'clipboard_paste',
        severity: wordCount > 60 ? 'high' : 'medium',
        details: `Large external clipboard paste detected (${wordCount} words pasted at once).`,
      };
      setIntegrityEvents((prev) => [...prev, newEvent]);
    }
  };

  // Integrity Report
  const integrityReport: IntegrityReport = useMemo(() => {
    return onlineInterviewService.calculateIntegrityReport(integrityEvents);
  }, [integrityEvents]);

  // Camera stream start & Audio Meter
  const startCameraStream = useCallback(async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
        audio: true,
      });
      streamRef.current = stream;

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }
      if (asyncVideoRef.current) {
        asyncVideoRef.current.srcObject = stream;
        await asyncVideoRef.current.play().catch(() => {});
      }

      setIsCameraActive(true);
      setCameraError(null);
      setupAudioMeter(stream);
    } catch (err: any) {
      setIsCameraActive(false);
      setCameraError('Camera / Microphone permission denied or unavailable in this environment.');
    }
  }, []);

  const setupAudioMeter = (stream: MediaStream) => {
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;
      const audioCtx = new AudioCtx();
      audioContextRef.current = audioCtx;
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 64;
      analyserRef.current = analyser;

      const source = audioCtx.createMediaStreamSource(stream);
      source.connect(analyser);

      const bufferLength = analyser.frequencyBinCount;
      const dataArray = new Uint8Array(bufferLength);

      micIntervalRef.current = setInterval(() => {
        analyser.getByteFrequencyData(dataArray);
        let sum = 0;
        const spectrum: number[] = [];
        for (let i = 0; i < Math.min(8, bufferLength); i++) {
          const val = Math.round((dataArray[i] / 255) * 100);
          spectrum.push(val);
          sum += dataArray[i];
        }
        setAudioSpectrum(spectrum);
        const avg = sum / bufferLength;
        const normalized = Math.min(100, Math.round((avg / 128) * 100));
        setMicVolumeLevel(normalized);

        // Feature 5: Acoustic spike / background speech detector
        if (normalized > 88 && phase === 'in_progress') {
          const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
          setIntegrityEvents((prev) => {
            const last = prev[prev.length - 1];
            if (last && last.type === 'acoustic_spike' && Date.now() - parseInt(last.id.split('-')[2] || '0') < 10000) {
              return prev;
            }
            return [
              ...prev,
              {
                id: `evt-acoustic-${Date.now()}`,
                timestamp: timeStr,
                type: 'acoustic_spike',
                severity: 'low',
                details: 'Elevated acoustic volume spike detected above ambient threshold.',
              },
            ];
          });
        }
      }, 100);
    } catch (e) {
      console.warn('Web Audio meter not initialized', e);
    }
  };

  // Camera & MediaRecorder cleanup on unmount
  useEffect(() => {
    return () => {
      if (micIntervalRef.current) clearInterval(micIntervalRef.current);
      if (recordingCanvasIntervalRef.current) clearInterval(recordingCanvasIntervalRef.current);
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // Ignore on unmount
        }
      }
      if (syntheticStreamRef.current) {
        syntheticStreamRef.current.getTracks().forEach((t) => t.stop());
      }
      if (recordedUrlRef.current) {
        URL.revokeObjectURL(recordedUrlRef.current);
      }
      if (audioContextRef.current && audioContextRef.current.state !== 'closed') {
        audioContextRef.current.close().catch(() => {});
      }
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
      if (window.speechSynthesis) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  // Frame difference motion detection loop
  useEffect(() => {
    let motionInterval: any = null;
    if (phase === 'in_progress' && isCameraActive) {
      motionInterval = setInterval(() => {
        captureMotionDifference();
      }, 1000);
    }
    return () => {
      if (motionInterval) clearInterval(motionInterval);
    };
  }, [phase, isCameraActive]);

  const captureMotionDifference = () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || video.readyState < 2) return;

    const width = 160;
    const height = 120;
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;

    ctx.drawImage(video, 0, 0, width, height);
    const imageData = ctx.getImageData(0, 0, width, height);
    const data = imageData.data;

    const prev = prevFrameDataRef.current;
    if (prev) {
      let diff = 0;
      for (let i = 0; i < data.length; i += 4) {
        const gray = (data[i] + data[i + 1] + data[i + 2]) / 3;
        const prevGray = (prev[i] + prev[i + 1] + prev[i + 2]) / 3;
        diff += Math.abs(gray - prevGray);
      }
      const score = Math.min(100, Number(((diff / (data.length / 4)) * 0.4).toFixed(2)));
      setMotionScore(score);

      if (score > 32) {
        const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
        setIntegrityEvents((prev) => {
          const last = prev[prev.length - 1];
          if (last && last.type === 'motion_anomaly' && Date.now() - parseInt(last.id.split('-')[2] || '0') < 12000) {
            return prev;
          }
          return [
            ...prev,
            {
              id: `evt-motion-${Date.now()}`,
              timestamp: timeStr,
              type: 'motion_anomaly',
              severity: 'low',
              details: `Elevated optical motion differential (${score} intensity).`,
            },
          ];
        });
      }
    }
    prevFrameDataRef.current = new Uint8ClampedArray(data);
  };

  // Feature 1: Sub-Second Voice AI Speech with Cadence Control & Fallback Safety
  const speakInterviewerPrompt = useCallback(
    (
      textToSpeak: string,
      customPitch: number = 1.05,
      customRate?: number,
      isProbeSpeech: boolean = false
    ): boolean => {
      const cleanText = (textToSpeak || '').trim();
      if (!cleanText) return false;

      if (!isVoiceAiEnabled) {
        setIsAiSpeaking(false);
        if (isProbeSpeech) {
          setVoicePlaybackState('muted_manual');
          setActiveProbeSpokenCaption(cleanText);
        }
        return false;
      }

      if (typeof window === 'undefined' || !window.speechSynthesis || typeof SpeechSynthesisUtterance === 'undefined') {
        setIsAiSpeaking(false);
        if (isProbeSpeech) {
          setVoicePlaybackState('visual_fallback');
          setActiveProbeSpokenCaption(cleanText);
          setFallbackSafetyNotice(
            'Browser SpeechSynthesis is unavailable here — Safe Visual Read-Along Card is displaying the follow-up probe.'
          );
        }
        return false;
      }

      try {
        window.speechSynthesis.cancel();

        const utterance = new SpeechSynthesisUtterance(cleanText);
        utterance.rate = customRate ?? voicePlaybackRate;
        utterance.pitch = customPitch;

        const voices = window.speechSynthesis.getVoices();
        const naturalVoice = voices.find(
          (v) => v.lang.startsWith('en') && (v.name.includes('Google') || v.name.includes('Natural'))
        );
        if (naturalVoice) utterance.voice = naturalVoice;

        utterance.onstart = () => {
          setIsAiSpeaking(true);
          if (isProbeSpeech) {
            setVoicePlaybackState('speaking_probe');
          }
        };
        utterance.onend = () => {
          setIsAiSpeaking(false);
          if (isProbeSpeech) {
            setVoicePlaybackState('paused_waiting_answer');
          }
        };
        utterance.onerror = () => {
          setIsAiSpeaking(false);
          if (isProbeSpeech) {
            setVoicePlaybackState('visual_fallback');
            setActiveProbeSpokenCaption(cleanText);
            setFallbackSafetyNotice(
              'Audio voice playback encountered a browser restriction — Safe Visual Read-Along fallback is active.'
            );
          }
        };

        if (isProbeSpeech) {
          setActiveProbeSpokenCaption(cleanText);
          setVoicePlaybackState('speaking_probe');
        }
        window.speechSynthesis.speak(utterance);
        return true;
      } catch {
        setIsAiSpeaking(false);
        if (isProbeSpeech) {
          setVoicePlaybackState('visual_fallback');
          setActiveProbeSpokenCaption(cleanText);
        }
        return false;
      }
    },
    [isVoiceAiEnabled, voicePlaybackRate]
  );

  // Voice Playback, Notes Capture & Fallback Safety Agent Orchestrator
  const activateProbeVoiceNotesAndSafetyAgent = async (params: {
    probe: AdaptiveProbeResponse;
    originalQuestion: OnlineInterviewQuestion;
    candidateAnswer: string;
    notesSnapshot: AutoInterviewNoteItem[];
    usedFallback?: boolean;
  }) => {
    const { probe, originalQuestion, candidateAnswer, notesSnapshot, usedFallback = false } = params;

    // 1. Pause progression gate & reveal Probe Card + Recruiter Rationale immediately
    setIsPausedOnProbe(true);
    setActiveAdaptiveProbe(probe);
    setActiveFollowUpPrompt(probe.followUpQuestion);
    setAnswerMode('voice');

    const ttsAvailable =
      typeof window !== 'undefined' &&
      Boolean(window.speechSynthesis) &&
      typeof SpeechSynthesisUtterance !== 'undefined';

    // 2. Request Voice, Notes & Safety packet (with immediate local fallback guard on API errors)
    let packet: VoiceNotesSafetyAgentResult;
    try {
      packet = await requestVoiceNotesSafetyAgent({
        candidateName: activeCandidate?.name || 'Candidate',
        targetRole: brief?.job_title || activeCandidate?.role || 'Software Engineer',
        panelistName: activePanelist.name,
        questionCategory: originalQuestion.category,
        originalQuestion: originalQuestion.question,
        candidateAnswer,
        probeQuestion: probe.followUpQuestion,
        probeType: probe.probeType,
        probeRationale: probe.probeReason,
        detectedGaps: probe.detectedGaps,
        ttsAvailable,
        voiceEnabled: isVoiceAiEnabled,
      });
    } catch {
      packet = buildFallbackVoiceNotesSafetyResult({
        panelistName: activePanelist.name,
        probeQuestion: probe.followUpQuestion,
        probeType: probe.probeType,
        probeRationale: probe.probeReason,
        candidateAnswer,
        detectedGaps: probe.detectedGaps,
        ttsAvailable,
        voiceEnabled: isVoiceAiEnabled,
      });
    }

    setVoiceAgentPacket(packet);

    // 3. Speak the follow-up question aloud via browser Text-to-Speech (or engage Visual Fallback)
    const spokenText = packet.voicePlan.spokenScript || probe.followUpQuestion;
    speakInterviewerPrompt(
      spokenText,
      packet.voicePlan.recommendedPitch || 1.0,
      voicePlaybackRate,
      true
    );

    // 4. Auto-Capture structured probe rationale & evidence into Live Notes & Recruiter Scratchpad
    if (isAutoCaptureProbeNotes) {
      const probeNote = buildProbeAutoNoteEntry({
        question: originalQuestion,
        probeQuestion: probe.followUpQuestion,
        probeRationale: packet.capturedNote.recruiterRationaleNote || probe.probeReason,
        evidenceBullets: packet.capturedNote.evidenceBullets,
        panelistName: activePanelist.name,
        fallbackUsed: usedFallback,
        recordingOffsetSec: getCurrentRecordingOffsetSec(),
      });
      setAutoNotes([...notesSnapshot, probeNote]);
      setRecruiterScratchpad((prev) => {
        const line = packet.capturedNote.scratchpadLine;
        if (!line || prev.includes(line)) return prev;
        return prev.trim() ? `${prev.trim()}\n${line}` : line;
      });
    }

    appendAgentControlLog(
      'Voice, Notes & Safety Agent',
      usedFallback
        ? `Paused + Fallback Safety Probe (${probe.probeType.replace('_', ' ')})`
        : `Paused on Probe + TTS Playback + Note Captured`,
      `${packet.capturedNote.recruiterRationaleNote} (${packet.safetyPlan.continuityNote})`,
      isAgentAutopilot ? 'autopilot' : 'manual'
    );

    if (onAppendAudit && activeCandidate) {
      onAppendAudit(
        'Voice & Safety Agent',
        `Paused progression on probe (${probe.targetSignal}), spoke prompt via browser TTS, and captured rationale note`,
        `${activeCandidate.name} (${activeCandidate.candidate_id})`
      );
    }
  };

  // Feature 1: Trigger Backchanneling Interjection ("Mhm, interesting...", "Please continue...")
  const triggerBackchannel = useCallback((type: 'affirm' | 'clarify') => {
    if (!isBackchannelingEnabled) return;
    const affirmations = [
      'Mhm, right.',
      'Understood, please continue.',
      'Interesting architectural trade-off.',
      'Got it, walk me through that part.',
    ];
    const phrase =
      type === 'affirm'
        ? affirmations[Math.floor(Math.random() * affirmations.length)]
        : 'Before you move on, could you clarify that specific point?';

    setActiveBackchannelNote(phrase);
    if (window.speechSynthesis && isVoiceAiEnabled) {
      const utt = new SpeechSynthesisUtterance(phrase);
      utt.rate = 1.15;
      utt.pitch = 1.08;
      window.speechSynthesis.speak(utt);
    }
    setTimeout(() => setActiveBackchannelNote(null), 3000);
  }, [isBackchannelingEnabled, isVoiceAiEnabled]);

  // Feature 1 + Adaptive AI: Live Conversational Interjection tailored to answer & resume
  const handleInterviewerInterject = async () => {
    if (!currentQuestion || isGeneratingAdaptiveProbe) return;
    if (isListening && recognitionRef.current) {
      recognitionRef.current.stop();
      setIsListening(false);
    }

    const draftAnswer =
      answerMode === 'code'
        ? `${codeContent}\n${answerInput}`.trim()
        : answerInput.trim();

    setIsGeneratingAdaptiveProbe(true);
    setAdaptiveProbeError(null);
    setFallbackSafetyNotice(null);

    try {
      const profileEvidence = buildCandidateProfileEvidencePayload(
        activeCandidate,
        activeProfileReport
      );
      const probe = await requestAdaptiveProbe({
        candidateName: activeCandidate?.name || 'Candidate',
        targetRole: brief?.job_title || activeCandidate?.role || 'Software Engineer',
        roundType,
        panelistName: activePanelist.name,
        panelistFocusArea: activePanelist.focusArea,
        mode: 'live_interject',
        currentQuestion: currentQuestion.question,
        currentCategory: currentQuestion.category,
        candidateAnswer: draftAnswer,
        resumeExcerpt: activeCandidate?.resume_text,
        resumeSummary: activeCandidate?.ai_insights?.briefSummary,
        candidateSkills:
          activeCandidate?.extracted_skills ||
          Object.keys(activeCandidate?.skill_scores || {}),
        missingSkills: activeCandidate?.missing_skills,
        previousTurns: history.slice(-3).map((h) => ({
          question: h.question.question,
          answerExcerpt: h.answer.slice(0, 300),
          scoreOutOf10: h.evaluation.score,
        })),
        githubReposSummary: profileEvidence.githubReposSummary,
        linkedinClaimsSummary: profileEvidence.linkedinClaimsSummary,
        resumeGapTargets: profileEvidence.resumeGapTargets,
        profileVerdictSummary: profileEvidence.profileVerdictSummary,
        activeQuestionSource: currentQuestion.sourceLabel
          ? `${currentQuestion.sourceLabel}: ${currentQuestion.sourceEvidence || ''}`
          : undefined,
      });

      await activateProbeVoiceNotesAndSafetyAgent({
        probe,
        originalQuestion: currentQuestion,
        candidateAnswer: draftAnswer,
        notesSnapshot: autoNotes,
        usedFallback: false,
      });
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Failed to generate live adaptive AI probe.';
      setAdaptiveProbeError(msg);
      const fallbackProbe = buildDeterministicFallbackProbe({
        question: currentQuestion,
        candidateAnswer: draftAnswer,
        candidate: activeCandidate,
        apiErrorMessage: msg,
      });
      if (fallbackProbe) {
        setFallbackSafetyNotice(
          `Fallback Safety Guardian engaged: ${msg} Showing deterministic follow-up probe with voice & notes capture.`
        );
        await activateProbeVoiceNotesAndSafetyAgent({
          probe: fallbackProbe,
          originalQuestion: currentQuestion,
          candidateAnswer: draftAnswer,
          notesSnapshot: autoNotes,
          usedFallback: true,
        });
      }
    } finally {
      setIsGeneratingAdaptiveProbe(false);
    }
  };

  // Speech Recognition: Listen to candidate response
  const handleStartListening = () => {
    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    if (!SpeechRecognition) {
      setSpeechStatus('Speech recognition not supported in this browser. Please type your response.');
      return;
    }

    try {
      const recognition = new SpeechRecognition();
      recognition.lang = 'en-US';
      recognition.continuous = true;
      recognition.interimResults = true;

      speechStartTimeRef.current = Date.now();

      recognition.onstart = () => {
        setIsListening(true);
        setSpeechStatus('Listening to candidate voice in real-time...');
      };

      recognition.onresult = (event: any) => {
        let fullTranscript = '';
        for (let i = 0; i < event.results.length; i++) {
          fullTranscript += event.results[i][0].transcript;
        }
        setAnswerInput(fullTranscript.trim());

        if (speechStartTimeRef.current) {
          const durationMins = (Date.now() - speechStartTimeRef.current) / 60000;
          if (durationMins > 0.05) {
            const wordCount = fullTranscript.trim().split(/\s+/).length;
            setWordsPerMinute(Math.round(wordCount / durationMins));
          }
        }
      };

      recognition.onerror = (event: any) => {
        setSpeechStatus(`Audio notice: ${event.error}. You can type directly.`);
        setIsListening(false);
      };

      recognition.onend = () => {
        setIsListening(false);
        setSpeechStatus('Speech input ended. Review or submit response.');
      };

      recognitionRef.current = recognition;
      recognition.start();
    } catch (e) {
      setIsListening(false);
    }
  };

  const handleStopListening = () => {
    if (recognitionRef.current) {
      recognitionRef.current.stop();
    }
    setIsListening(false);
  };

  const activeSandboxTests: ExecutableUnitTestCase[] = useMemo(
    () => [...(currentQuestion?.testCases || []), ...customTestCases],
    [currentQuestion, customTestCases]
  );

  const handleCodeLanguageSwitch = (newLang: string) => {
    setCodeLanguage(newLang);
    setSandboxResult(null);
    setCodeVerifierReport(null);
    setCodeVerifierNotice(null);

    if (!currentQuestion) return;
    const isStarterUntouched =
      !codeContent.trim() ||
      codeContent.trim() === (currentQuestion.starterCode || '').trim() ||
      Object.values(currentQuestion.starterTemplates || {}).some(
        (tpl) => tpl.trim() === codeContent.trim()
      );

    if (isStarterUntouched) {
      if (newLang === 'typescript' && currentQuestion.starterCode) {
        setCodeContent(currentQuestion.starterCode);
      } else if (currentQuestion.starterTemplates?.[newLang]) {
        setCodeContent(currentQuestion.starterTemplates[newLang]);
      }
    }
  };

  // Feature 3: Real Isolated JS/TS VM Runner + Autonomous Code Verifier Agent
  const handleRunSandbox = async (
    overrideTests?: ExecutableUnitTestCase[],
    options?: { silentNotes?: boolean }
  ): Promise<{
    execution: SandboxExecutionResult;
    report: CodeVerifierAgentReport;
  } | null> => {
    const testsToRun = overrideTests || activeSandboxTests;
    setIsExecutingSandbox(true);
    setCodeVerifierNotice(null);

    try {
      const { execution, agentReport, agentError } = await requestRealCodeSandboxRun({
        code: codeContent,
        language: codeLanguage,
        testCases: testsToRun,
        questionPrompt: currentQuestion?.question,
        targetRole: brief?.job_title || activeCandidate?.role || 'Software Engineer',
        candidateName: activeCandidate?.name || 'Candidate',
        runAgentReview: true,
      });

      const resolvedReport =
        agentReport ||
        buildDeterministicCodeVerifierFallback(execution, currentQuestion, agentError);

      setSandboxResult(execution);
      setCodeVerifierReport(resolvedReport);
      if (agentError) {
        setCodeVerifierNotice(
          `AI Code Verifier fallback active (${agentError}). Real unit test results above are 100% live from Node VM.`
        );
      }

      appendAgentControlLog(
        agentReport ? 'Code Verifier Agent' : 'Real VM Sandbox + Fallback Verifier',
        `${execution.totalPassed}/${execution.totalTests} Tests (${execution.executionTimeMs}ms)`,
        resolvedReport.headline,
        isAgentAutopilot ? 'autopilot' : 'manual'
      );

      if (!options?.silentNotes && isAutoCaptureProbeNotes && execution.totalTests > 0) {
        const scratchLine = `[Code Runner | ${execution.language?.toUpperCase() || codeLanguage.toUpperCase()}] ${execution.totalPassed}/${execution.totalTests} tests passed in ${execution.executionTimeMs}ms | Edge coverage ${resolvedReport.edgeCaseCoverageScore}% | Complexity: ${resolvedReport.estimatedTimeComplexity}`;
        setRecruiterScratchpad((prev) =>
          prev.includes(scratchLine)
            ? prev
            : prev.trim()
              ? `${prev.trim()}\n${scratchLine}`
              : scratchLine
        );
      }

      return { execution, report: resolvedReport };
    } catch (err: unknown) {
      const fallbackExec = onlineInterviewService.executeSandboxCode(
        codeContent,
        codeLanguage,
        testsToRun
      );
      const fallbackReport = buildDeterministicCodeVerifierFallback(
        fallbackExec,
        currentQuestion,
        err instanceof Error ? err.message : 'Code sandbox server error'
      );
      setSandboxResult(fallbackExec);
      setCodeVerifierReport(fallbackReport);
      setCodeVerifierNotice(
        err instanceof Error ? err.message : 'Failed to connect to isolated JS/TS runner.'
      );
      return { execution: fallbackExec, report: fallbackReport };
    } finally {
      setIsExecutingSandbox(false);
    }
  };

  const handleSynthesizeAgentEdgeTests = async () => {
    if (!currentQuestion || isGeneratingEdgeTests) return;
    setIsGeneratingEdgeTests(true);
    setCodeVerifierNotice(null);
    try {
      const { tests } = await requestAgentGeneratedEdgeTests({
        questionPrompt: currentQuestion.question,
        code: codeContent,
        language: codeLanguage,
      });
      if (tests.length > 0) {
        const merged = [...customTestCases, ...tests];
        setCustomTestCases(merged);
        const combined = [...(currentQuestion.testCases || []), ...merged];
        await handleRunSandbox(combined);
      }
    } catch (err: unknown) {
      setCodeVerifierNotice(
        err instanceof Error
          ? `Edge-case test synthesis unavailable: ${err.message}`
          : 'Could not synthesize additional edge tests.'
      );
    } finally {
      setIsGeneratingEdgeTests(false);
    }
  };

  const handleInjectSuggestedEdgeTest = async () => {
    const suggested = codeVerifierReport?.suggestedEdgeCaseTest;
    if (!suggested || !currentQuestion) return;
    const alreadyExists = activeSandboxTests.some(
      (t) => t.description === suggested.description
    );
    const nextCustom = alreadyExists ? customTestCases : [...customTestCases, suggested];
    if (!alreadyExists) {
      setCustomTestCases(nextCustom);
    }
    await handleRunSandbox([...(currentQuestion.testCases || []), ...nextCustom]);
  };

  const handleFireCodeVerifierProbe = () => {
    if (!codeVerifierReport?.autoFollowUpProbe || !currentQuestion) return;
    const { probeQuestion, recruiterRationale, targetEdgeCase } =
      codeVerifierReport.autoFollowUpProbe;
    const codeProbe: AdaptiveProbeResponse = {
      shouldProbeNow: true,
      probeType: 'edge_case',
      probeReason: recruiterRationale,
      followUpQuestion: probeQuestion,
      targetSignal: `Code Sandbox Audit: ${targetEdgeCase}`,
      detectedGaps: [codeVerifierReport.failingDiagnosis],
      engine: codeVerifierReport.engine,
      generatedAt: new Date().toISOString(),
    };
    void activateProbeVoiceNotesAndSafetyAgent({
      probe: codeProbe,
      originalQuestion: currentQuestion,
      candidateAnswer: `${codeContent}\n\n${answerInput}`.trim(),
      notesSnapshot: autoNotes,
      usedFallback: !codeVerifierReport.engine.includes('Gemini'),
    });
  };

  const appendAgentControlLog = useCallback(
    (agentName: string, action: string, rationale: string, mode: 'autopilot' | 'manual') => {
      const entry = {
        id: `agent-log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: new Date().toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        }),
        agentName,
        action,
        rationale,
        mode,
      };
      setAgentControlLog((prev) => [entry, ...prev].slice(0, 20));
    },
    []
  );

  // Start the Live Interview
  const handleStartInterview = async () => {
    const quota = checkQuota({ resource: 'interviews', requestedAmount: 1 });
    if (!quota.allowed) {
      setInterviewQuotaError(
        quota.reason ||
          `Monthly AI interview limit reached (${quota.used}/${quota.limit}). Upgrade your plan to start new interviews.`
      );
      return;
    }
    setInterviewQuotaError(null);
    void recordUsageMetric({ aiInterviewsConducted: 1 });
    await startCameraStream();
    startSessionMediaRecording(streamRef.current);
    setPhase('in_progress');
    setIsTimerRunning(true);
    setSessionTimer(0);
    setHistory([]);
    setLatestEvaluation(null);
    setCurrentQuestionIndex(0);
    setIntegrityEvents([]);
    setAutoNotes([]);
    setCompetencyElapsedSec({});
    setActiveCompetencyId(null);
    setSignalChecklist(DEFAULT_SIGNAL_CHECKLIST.map((s) => ({ ...s })));
    setFlaggedMoments([]);
    setRecruiterScratchpad('');
    setConclusionSummary(null);
    setConclusionError(null);
    setIsSynthesizingConclusion(false);
    setAutoSavedReportId(null);
    setFeedbackSaved(false);
    setFollowUpAgentPacket(null);
    setFollowUpEmailSubject('');
    setFollowUpEmailBody('');
    setFollowUpEmailNotice(null);
    setFollowUpEmailSentInfo(null);
    hasUserEditedEmailRef.current = false;
    setActiveFollowUpPrompt(null);
    setActiveAdaptiveProbe(null);
    setIsGeneratingAdaptiveProbe(false);
    setAdaptiveProbeError(null);
    setVoicePlaybackState('idle');
    setIsPausedOnProbe(false);
    setVoiceAgentPacket(null);
    setFallbackSafetyNotice(null);
    setActiveProbeSpokenCaption(null);
    setAgentPanelistOverrideId(null);
    setRubricTurnHistory([]);
    setLatestRoomAgentResult(null);
    setIsScoringRubricAgent(false);
    setRoomAgentError(null);
    setAgentControlLog([
      {
        id: `agent-log-init-${Date.now()}`,
        timestamp: new Date().toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        }),
        agentName: 'Room Controller Agent',
        action: isAgentAutopilot
          ? 'Autopilot Engaged — Live Room Control Active'
          : 'Co-Pilot Standby — Recommendations Ready',
        rationale: `Calibrating Technical Depth, System Design, Communication & Clarity for ${activeCandidate?.name || 'Candidate'}.`,
        mode: isAgentAutopilot ? 'autopilot' : 'manual',
      },
    ]);

    setSandboxResult(null);
    setCodeVerifierReport(null);
    setCodeVerifierNotice(null);
    setCustomTestCases([]);
    const firstQ = questionPool[0];
    if (firstQ) {
      speakInterviewerPrompt(firstQ.question);
      if (firstQ.starterCode) {
        setCodeContent(firstQ.starterCode);
        setCodeLanguage(firstQ.codeLanguage || 'typescript');
        setAnswerMode('code');
      } else {
        setAnswerMode('voice');
      }
    }

    if (onAppendAudit && activeCandidate) {
      onAppendAudit(
        'Recruiter',
        `Launched live online AI interview room (${roundType}) in ${interviewerMode} mode`,
        `${activeCandidate.name} (${activeCandidate.candidate_id})`
      );
    }
  };

  const getRoundDisplayLabel = () => {
    if (roundType === 'system_design') return 'System Design & Scale';
    if (roundType === 'coding') return 'Live Coding Sandbox';
    if (roundType === 'behavioral') return 'Behavioral & Leadership';
    return 'Technical Deep-Dive';
  };

  const handleGenerateFollowUpEmail = async (
    intentOverride?: 'auto' | 'pass_invite' | 'constructive_rejection',
    summaryOverride?: InterviewConclusionSummary | null,
    forceOverwrite: boolean = false
  ) => {
    if (!activeCandidate) return;
    const summary = summaryOverride || conclusionSummary;
    const chosenIntent = intentOverride || followUpIntent;
    const targetRole = brief?.job_title || activeCandidate.role;
    const companyName = brief?.company_name || 'Our Engineering Team';
    const roundLabel = getRoundDisplayLabel();
    const recommendedOutcome = summary?.recommendedOutcome || 'Lean Hire';
    const compositeScore = summary?.compositeScore ?? (activeCandidate.overall_score || 75);
    const calibratedLevel = summary?.calibratedLevel || 'Calibrating Track';
    const keyStrengths = summary?.keyStrengths || activeCandidate.strengths.slice(0, 3);
    const areasToProbeOrRisks = summary?.areasToProbeOrRisks || activeCandidate.missing_skills.slice(0, 2);
    const recommendedNextSteps = summary?.recommendedNextSteps || ['Schedule panel debrief'];
    const recruiterName = user?.displayName || 'Talent Acquisition Team';

    setIsDraftingFollowUpEmail(true);
    setFollowUpEmailNotice(null);

    try {
      const result = await requestFollowUpEmailAgent({
        candidateName: activeCandidate.name,
        companyName,
        targetRole,
        roundLabel,
        intent: chosenIntent,
        recommendedOutcome,
        compositeScore,
        calibratedLevel,
        keyStrengths,
        areasToProbeOrRisks,
        recommendedNextSteps,
        recruiterName,
      });
      setFollowUpAgentPacket(result);
      if (forceOverwrite || !hasUserEditedEmailRef.current) {
        setFollowUpEmailSubject(result.subject);
        setFollowUpEmailBody(result.body);
      }
    } catch (err: unknown) {
      const fallback = buildFallbackFollowUpEmail({
        candidateName: activeCandidate.name,
        companyName,
        targetRole,
        roundLabel,
        intent: chosenIntent,
        recommendedOutcome,
        keyStrengths,
        areasToProbeOrRisks,
        recommendedNextSteps,
        recruiterName,
      });
      setFollowUpAgentPacket(fallback);
      if (forceOverwrite || !hasUserEditedEmailRef.current) {
        setFollowUpEmailSubject(fallback.subject);
        setFollowUpEmailBody(fallback.body);
      }
      setFollowUpEmailNotice(
        err instanceof Error
          ? `${err.message} Loaded local deterministic Follow-Up Agent draft instead.`
          : 'Loaded local deterministic Follow-Up Agent draft.'
      );
    } finally {
      setIsDraftingFollowUpEmail(false);
    }
  };

  const handleSendConclusionEmailViaGmail = async () => {
    if (!activeCandidate) return;
    if (!isValidEmailAddress(followUpEmailTo)) {
      setFollowUpEmailNotice('Please enter a valid candidate email address before sending.');
      return;
    }
    if (!followUpEmailSubject.trim() || !followUpEmailBody.trim()) {
      setFollowUpEmailNotice('Please generate or enter both an email subject and message body.');
      return;
    }

    setIsSendingFollowUpGmail(true);
    setFollowUpEmailNotice(null);

    try {
      let token = gmailAccessToken;
      if (!token) {
        token = await connectGmail();
        if (!token) {
          setFollowUpEmailNotice(
            'Gmail connection popup was closed. Click "Connect & Send via Gmail" when ready.'
          );
          setIsSendingFollowUpGmail(false);
          return;
        }
      }

      const sendResult = await sendCandidateEmailViaGmail({
        to: followUpEmailTo.trim(),
        subject: followUpEmailSubject.trim(),
        body: followUpEmailBody,
        accessToken: token,
      });

      setFollowUpEmailSentInfo({
        messageId: sendResult.id,
        to: sendResult.to,
        sentAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      });

      if (onAppendAudit) {
        onAppendAudit(
          'Follow-Up Agent (Gmail)',
          `Sent ${followUpAgentPacket?.decisionCategory === 'constructive_rejection' ? 'constructive feedback' : 'next-round invite'} email via Gmail to ${sendResult.to}`,
          `${activeCandidate.name} (${activeCandidate.candidate_id})`
        );
      }
    } catch (err: unknown) {
      if (err instanceof GmailAuthError) {
        clearGmailAccessToken();
      }
      setFollowUpEmailNotice(
        err instanceof Error ? err.message : 'Unable to send email via Gmail right now.'
      );
    } finally {
      setIsSendingFollowUpGmail(false);
    }
  };

  const comparisonSnapshots = useMemo<CandidateComparisonSnapshot[]>(() => {
    return candidates.map((c) => {
      const latestReport =
        c.interview_feedback_reports && c.interview_feedback_reports.length > 0
          ? c.interview_feedback_reports[c.interview_feedback_reports.length - 1]
          : null;

      const isActiveCompleted =
        phase === 'completed' &&
        activeCandidate?.candidate_id === c.candidate_id &&
        conclusionSummary;

      if (isActiveCompleted && conclusionSummary) {
        const avgTech =
          runningRubricAverages?.technicalDepth ??
          Math.max(5, Math.min(10, Math.round((conclusionSummary.compositeScore / 10) * 10) / 10));
        const avgArch =
          runningRubricAverages?.systemDesign ??
          Math.max(4.5, Math.min(10, Number((avgTech - 0.3).toFixed(1))));
        const avgComm =
          runningRubricAverages?.communication ??
          Math.max(5, Math.min(10, Number(((c.dimension_scores?.communication || 80) / 10).toFixed(1))));
        const avgSpeed =
          history.length > 0
            ? Number(
                (
                  history.reduce((acc, h) => acc + h.evaluation.score, 0) /
                  history.length
                ).toFixed(1)
              )
            : avgTech;
        const avgLead = Number(
          (
            ((c.dimension_scores?.experience || 78) + (c.dimension_scores?.communication || 78)) /
            20
          ).toFixed(1)
        );

        return {
          candidateId: c.candidate_id,
          candidateName: c.name,
          role: c.detected_title || c.role,
          compositeScore: conclusionSummary.compositeScore,
          recommendedOutcome: conclusionSummary.recommendedOutcome,
          calibratedLevel: conclusionSummary.calibratedLevel,
          integrityTrustIndex: integrityReport.trustIndex,
          ratings: {
            technicalDepth: avgTech,
            systemArchitecture: avgArch,
            problemSolvingSpeed: avgSpeed,
            communicationClarity: avgComm,
            cultureAndLeadership: avgLead,
          },
          keyStrengths: conclusionSummary.keyStrengths,
          areasToProbeOrRisks: conclusionSummary.areasToProbeOrRisks,
          finalConclusion: conclusionSummary.finalConclusion,
          noteExcerpts: autoNotes.slice(0, 3).map((n) => `${n.questionCategory}: ${n.candidateSummary}`),
        };
      }

      if (latestReport) {
        const conc = latestReport.conclusion;
        const composite =
          conc?.compositeScore ??
          latestReport.evaluationReport?.compositeScore ??
          Math.round(
            ((latestReport.ratings.technicalDepth +
              latestReport.ratings.systemArchitecture +
              latestReport.ratings.problemSolvingSpeed +
              latestReport.ratings.communicationClarity +
              latestReport.ratings.cultureAndLeadership) /
              5) *
              10
          );

        return {
          candidateId: c.candidate_id,
          candidateName: c.name,
          role: c.detected_title || c.role,
          compositeScore: composite,
          recommendedOutcome: conc?.recommendedOutcome || latestReport.overallRecommendation,
          calibratedLevel:
            conc?.calibratedLevel ||
            latestReport.evaluationReport?.calibratedLevel ||
            'Live Interview Evaluated',
          integrityTrustIndex: 96,
          ratings: {
            technicalDepth: latestReport.ratings.technicalDepth,
            systemArchitecture: latestReport.ratings.systemArchitecture,
            problemSolvingSpeed: latestReport.ratings.problemSolvingSpeed,
            communicationClarity: latestReport.ratings.communicationClarity,
            cultureAndLeadership: latestReport.ratings.cultureAndLeadership,
          },
          keyStrengths: conc?.keyStrengths || c.strengths.slice(0, 3),
          areasToProbeOrRisks: conc?.areasToProbeOrRisks || c.missing_skills.slice(0, 2),
          finalConclusion:
            conc?.finalConclusion ||
            latestReport.evaluationReport?.executiveSummary ||
            latestReport.rawNotes.slice(0, 220),
          noteExcerpts: (latestReport.auto_notes || [])
            .slice(0, 3)
            .map((n) => `${n.questionCategory}: ${n.candidateSummary}`),
        };
      }

      const tech = Number(((c.dimension_scores?.technical || c.overall_score || 75) / 10).toFixed(1));
      const arch = Number(((c.dimension_scores?.projects || c.overall_score || 72) / 10).toFixed(1));
      const speed = Number(((c.dimension_scores?.domain || c.overall_score || 74) / 10).toFixed(1));
      const comm = Number(((c.dimension_scores?.communication || c.overall_score || 76) / 10).toFixed(1));
      const lead = Number(((c.dimension_scores?.experience || c.overall_score || 73) / 10).toFixed(1));
      const baseOutcome =
        c.overall_score >= 86
          ? 'Strong Hire'
          : c.overall_score >= 76
            ? 'Hire'
            : c.overall_score >= 65
              ? 'Lean Hire'
              : 'Lean No Hire';

      return {
        candidateId: c.candidate_id,
        candidateName: c.name,
        role: c.detected_title || c.role,
        compositeScore: c.overall_score || 75,
        recommendedOutcome: baseOutcome,
        calibratedLevel: 'Pre-Interview Resume Baseline',
        integrityTrustIndex: 100,
        ratings: {
          technicalDepth: tech,
          systemArchitecture: arch,
          problemSolvingSpeed: speed,
          communicationClarity: comm,
          cultureAndLeadership: lead,
        },
        keyStrengths: c.strengths?.slice(0, 3) || [],
        areasToProbeOrRisks: c.missing_skills?.slice(0, 3) || [],
        finalConclusion:
          c.ai_insights?.briefSummary ||
          c.summary_excerpt ||
          `Pre-interview dossier score ${c.overall_score || 75}% for ${c.role}.`,
        noteExcerpts: (c.work_highlights || []).slice(0, 3),
      };
    });
  }, [
    candidates,
    phase,
    activeCandidate?.candidate_id,
    conclusionSummary,
    runningRubricAverages,
    history,
    integrityReport.trustIndex,
    autoNotes,
  ]);

  const selectedComparisonSnapshots = useMemo(() => {
    return comparedCandidateIds
      .map((id) => comparisonSnapshots.find((s) => s.candidateId === id))
      .filter((s): s is CandidateComparisonSnapshot => Boolean(s));
  }, [comparedCandidateIds, comparisonSnapshots]);

  const handleToggleCompareCandidate = (candidateId: string) => {
    setComparedCandidateIds((prev) => {
      if (prev.includes(candidateId)) {
        if (prev.length <= 2) return prev;
        return prev.filter((id) => id !== candidateId);
      }
      if (prev.length >= 4) {
        return [...prev.slice(1), candidateId];
      }
      return [...prev, candidateId];
    });
  };

  const handleRunSideBySideComparison = async () => {
    if (selectedComparisonSnapshots.length < 2) {
      setComparisonNotice('Select at least 2 candidates to run the Side-by-Side Comparison Agent.');
      return;
    }

    setIsComparingCandidates(true);
    setComparisonNotice(null);

    try {
      const report = await requestSideBySideComparisonAgent({
        targetRole: brief?.job_title || selectedComparisonSnapshots[0]?.role || 'Software Engineer',
        companyName: brief?.company_name || 'Hiring Organization',
        candidates: selectedComparisonSnapshots,
      });
      setComparisonReport(report);

      if (onAppendAudit) {
        onAppendAudit(
          'Comparison Agent',
          `Compared ${selectedComparisonSnapshots.length} candidates — Recommended leader: ${report.topRecommendedCandidateName}`,
          selectedComparisonSnapshots.map((c) => c.candidateName).join(' vs ')
        );
      }
    } catch (err: unknown) {
      const fallback = buildFallbackComparisonReport({
        candidates: selectedComparisonSnapshots,
      });
      setComparisonReport(fallback);
      setComparisonNotice(
        err instanceof Error
          ? `${err.message} Showing local deterministic Comparison Agent ranking instead.`
          : 'Showing local deterministic Comparison Agent ranking.'
      );
    } finally {
      setIsComparingCandidates(false);
    }
  };

  const runAIInterviewSynthesis = async (
    turnsSnapshot: typeof history,
    notesSnapshot: AutoInterviewNoteItem[],
    reportId: string,
    durationMins: number
  ) => {
    if (!activeCandidate || turnsSnapshot.length === 0) return;

    setIsSynthesizingConclusion(true);
    setConclusionError(null);

    try {
      const aiResult = await fetchAIInterviewConclusion({
        candidateName: activeCandidate.name,
        targetRole: brief?.job_title || activeCandidate.role,
        roundLabel: getRoundDisplayLabel(),
        durationMinutes: durationMins,
        integrityTrustScore: integrityReport.trustIndex,
        recruiterScratchpad,
        turns: turnsSnapshot.map((h, i) => ({
          questionCategory: h.question.category,
          questionText: h.question.question,
          answerText: h.answer,
          scoreOutOf10: h.evaluation.score,
          panelFeedback: h.evaluation.feedback,
          timestamp: notesSnapshot[i]?.timestamp,
          panelistName: notesSnapshot[i]?.panelistName,
          mode: notesSnapshot[i]?.mode,
        })),
      });

      const mergedNotes =
        aiResult.autoNotes.length > 0
          ? aiResult.autoNotes.map((n, idx) => ({
              ...n,
              recordingOffsetSec: n.recordingOffsetSec ?? notesSnapshot[idx]?.recordingOffsetSec ?? idx * 15,
            }))
          : notesSnapshot;
      setAutoNotes(mergedNotes);
      setConclusionSummary(aiResult.conclusion);

      if (!hasUserEditedEmailRef.current) {
        void handleGenerateFollowUpEmail(followUpIntent, aiResult.conclusion, false);
      }

      if (onSaveFeedback) {
        const updatedReport = onlineInterviewService.generateFinalReport(
          activeCandidate,
          brief || null,
          turnsSnapshot,
          durationMins,
          integrityReport.trustIndex,
          {
            id: reportId,
            roundLabel: `Online AI ${getRoundDisplayLabel()}`,
            autoNotes: mergedNotes,
            conclusion: aiResult.conclusion,
            recruiterScratchpad,
            durationSeconds: sessionTimer,
          }
        );
        onSaveFeedback(activeCandidate.candidate_id, updatedReport);
        setFeedbackSaved(true);
      }
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Unable to synthesize AI conclusion right now.';
      setConclusionError(msg);
    } finally {
      setIsSynthesizingConclusion(false);
    }
  };

  const finalizeSession = (
    turnsSnapshot: typeof history,
    notesSnapshot: AutoInterviewNoteItem[]
  ) => {
    stopSessionMediaRecording();
    setIsTimerRunning(false);
    setPhase('completed');
    if (window.speechSynthesis) window.speechSynthesis.cancel();
    if (isListening && recognitionRef.current) {
      recognitionRef.current.stop();
    }

    const durationMins = Math.max(1, Math.round(sessionTimer / 60));
    const roundLabel = getRoundDisplayLabel();
    const reportId = autoSavedReportId || `fb-online-${Date.now()}`;
    setAutoSavedReportId(reportId);

    const baseline = buildLocalInterviewNotesAndConclusion({
      candidate: activeCandidate,
      brief: brief || null,
      history: turnsSnapshot,
      existingNotes: notesSnapshot,
      roundLabel,
      durationSeconds: sessionTimer,
      integrityTrustScore: integrityReport.trustIndex,
      recruiterScratchpad,
    });

    setAutoNotes(baseline.autoNotes);
    setConclusionSummary(baseline.conclusion);
    setFollowUpEmailSentInfo(null);
    hasUserEditedEmailRef.current = false;

    if (activeCandidate && onSaveFeedback) {
      const baselineReport = onlineInterviewService.generateFinalReport(
        activeCandidate,
        brief || null,
        turnsSnapshot,
        durationMins,
        integrityReport.trustIndex,
        {
          id: reportId,
          roundLabel: `Online AI ${roundLabel}`,
          autoNotes: baseline.autoNotes,
          conclusion: baseline.conclusion,
          recruiterScratchpad,
          durationSeconds: sessionTimer,
        }
      );
      onSaveFeedback(activeCandidate.candidate_id, baselineReport);
      setFeedbackSaved(true);
    }

    if (onAppendAudit && activeCandidate) {
      onAppendAudit(
        'AI Interviewer',
        `Completed interview (${roundLabel}) with auto-captured notes & conclusion (${baseline.conclusion.recommendedOutcome}, ${baseline.conclusion.compositeScore}/100)`,
        `${activeCandidate.name} (${activeCandidate.candidate_id})`
      );
    }

    void handleGenerateFollowUpEmail('auto', baseline.conclusion, true);

    if (activeCandidate && onSaveConsistencyReport && isSystemAutopilot) {
      void runCrossRoundConsistencyAuditApi({
        candidate: activeCandidate,
        targetRole: brief?.job_title || activeCandidate.role,
        liveContext: {
          history: turnsSnapshot,
          conclusionSummary: baseline.conclusion,
        },
      })
        .then((consistencyReport) => {
          onSaveConsistencyReport(activeCandidate.candidate_id, consistencyReport);
          onAppendAudit?.(
            'Cross-Round Consistency Auditor',
            `Auto-checked post-interview: ${consistencyReport.trustVerdict} (${consistencyReport.consistencyScore}/100, ${consistencyReport.contradictionCount} contradiction(s))`,
            `${activeCandidate.name} (${activeCandidate.candidate_id})`
          );
        })
        .catch(() => {
          // Non-blocking background check; recruiters can re-run manually with visible error banner.
        });
    }

    if (turnsSnapshot.length > 0) {
      void runAIInterviewSynthesis(turnsSnapshot, baseline.autoNotes, reportId, durationMins);
    }
  };

  const advanceToNextQuestionOrFinish = (
    poolSnapshot: OnlineInterviewQuestion[],
    turnsSnapshot: typeof history,
    notesSnapshot: AutoInterviewNoteItem[],
    overrideAnswerMode?: 'voice' | 'text' | 'code'
  ) => {
    setActiveFollowUpPrompt(null);
    setActiveAdaptiveProbe(null);
    setIsPausedOnProbe(false);
    setVoicePlaybackState('idle');
    setVoiceAgentPacket(null);
    setActiveProbeSpokenCaption(null);
    setSandboxResult(null);
    setCodeVerifierReport(null);
    setCodeVerifierNotice(null);
    setCustomTestCases([]);

    if (currentQuestionIndex < poolSnapshot.length - 1) {
      const nextIdx = currentQuestionIndex + 1;
      setCurrentQuestionIndex(nextIdx);
      const nextQ = poolSnapshot[nextIdx];

      setTimeout(() => {
        if (nextQ) {
          speakInterviewerPrompt(nextQ.question);
          if (overrideAnswerMode) {
            setAnswerMode(overrideAnswerMode);
          } else if (nextQ.starterCode) {
            setCodeContent(nextQ.starterCode);
            setCodeLanguage(nextQ.codeLanguage || 'typescript');
            setAnswerMode('code');
          } else {
            setAnswerMode('voice');
          }
        }
      }, 700);
    } else {
      finalizeSession(turnsSnapshot, notesSnapshot);
    }
  };

  // Two-Stage Real-Time Rubric Scorer + Agentic Room Controller
  const runRoomAgentScoring = async (
    evaluatedQuestion: OnlineInterviewQuestion,
    candidateResponse: string,
    turnNumber: number
  ): Promise<RoomAgentScoreResponse | null> => {
    setIsScoringRubricAgent(true);
    setRoomAgentError(null);

    try {
      const result = await requestRoomAgentScore({
        candidateName: activeCandidate?.name || 'Candidate',
        targetRole: brief?.job_title || activeCandidate?.role || 'Software Engineer',
        roundType,
        currentQuestion: evaluatedQuestion.question,
        currentCategory: evaluatedQuestion.category,
        candidateAnswer: candidateResponse,
        turnNumber,
        totalQuestions: questionPool.length,
        integrityTrustScore: integrityReport.trustIndex,
        missingSkills: activeCandidate?.missing_skills,
        previousScores: rubricTurnHistory,
      });

      setLatestRoomAgentResult(result);
      setRubricTurnHistory((prev) => [
        ...prev,
        {
          technicalDepth: result.turnScores.technicalDepth.score,
          systemDesign: result.turnScores.systemDesign.score,
          communication: result.turnScores.communication.score,
          clarity: result.turnScores.clarity.score,
        },
      ]);

      if (isAgentAutopilot) {
        setAgentPanelistOverrideId(result.roomControl.recommendedPanelistId);
        if (result.roomControl.controllerAction === 'switch_to_coding') {
          setAnswerMode('code');
        }
        appendAgentControlLog(
          'Room Controller Agent',
          result.roomControl.actionLabel,
          result.roomControl.actionRationale,
          'autopilot'
        );
      } else {
        appendAgentControlLog(
          'Rubric Co-Pilot Agent',
          `Recommended: ${result.roomControl.actionLabel}`,
          result.roomControl.actionRationale,
          'manual'
        );
      }

      return result;
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Unable to compute real-time rubric scores right now.';
      setRoomAgentError(msg);
      return null;
    } finally {
      setIsScoringRubricAgent(false);
    }
  };

  const handleManualPanelistHandoff = (panelistId: 'sarah' | 'marcus' | 'elena') => {
    const target = AI_PANEL_INTERVIEWERS.find((p) => p.id === panelistId);
    setAgentPanelistOverrideId(panelistId);
    appendAgentControlLog(
      'Human Recruiter',
      `Handed Active Mic to ${target?.name || panelistId}`,
      `Focused room evaluation on ${target?.focusArea || panelistId}.`,
      'manual'
    );
  };

  const handleFireRecruiterProbeHint = (hint: RecruiterProbeHint, speakAloud: boolean = true) => {
    if (!currentQuestion) return;
    const hintProbe: AdaptiveProbeResponse = {
      shouldProbeNow: true,
      probeType: hint.targetDimension === 'System Design' ? 'scale_tradeoff' : 'weak_spot',
      probeReason: `Recruiter fired targeted ${hint.targetDimension} probe (${hint.title}).`,
      followUpQuestion: hint.hintQuestion,
      targetSignal: `${hint.targetDimension}: ${hint.title}`,
      detectedGaps: [`Recruiter requested deeper verification on ${hint.targetDimension}.`],
      engine: 'Recruiter Probe Hint + Voice/Notes Agent',
      generatedAt: new Date().toISOString(),
    };
    if (!speakAloud && window.speechSynthesis) {
      window.speechSynthesis.cancel();
    }
    void activateProbeVoiceNotesAndSafetyAgent({
      probe: hintProbe,
      originalQuestion: currentQuestion,
      candidateAnswer: answerInput,
      notesSnapshot: autoNotes,
      usedFallback: false,
    });
    appendAgentControlLog(
      'Recruiter Probe Hint',
      `Paused & Fired ${hint.targetDimension} Probe: ${hint.title}`,
      hint.hintQuestion,
      'manual'
    );
  };

  const handleExecuteRecommendedAgentAction = () => {
    if (!latestRoomAgentResult) return;
    const { roomControl, nextProbeHints } = latestRoomAgentResult;
    setAgentPanelistOverrideId(roomControl.recommendedPanelistId);
    setAnswerMode(roomControl.recommendedAnswerMode);

    if (roomControl.controllerAction === 'deepen_probe' && nextProbeHints[0] && currentQuestion) {
      handleFireRecruiterProbeHint(nextProbeHints[0], true);
      return;
    } else if (roomControl.controllerAction === 'wrap_up_early') {
      finalizeSession(history, autoNotes);
      return;
    }

    appendAgentControlLog(
      'Room Controller (Executed)',
      roomControl.actionLabel,
      roomControl.actionRationale,
      'manual'
    );
  };

  // Submit Answer, Score Live Rubric, Trigger Agentic Room Controller & Adaptive Probe
  const handleSubmitAnswer = async () => {
    if (!currentQuestion || isGeneratingAdaptiveProbe) return;

    // If candidate submits code without clicking Run first, execute real VM tests automatically!
    let effectiveSandbox = sandboxResult;
    if (
      answerMode === 'code' &&
      !effectiveSandbox &&
      (codeLanguage === 'typescript' || codeLanguage === 'javascript') &&
      codeContent.trim()
    ) {
      const autoRun = await handleRunSandbox(activeSandboxTests, { silentNotes: true });
      if (autoRun) {
        effectiveSandbox = autoRun.execution;
      }
    }

    const executionContextLine = effectiveSandbox
      ? `\n\n[Real Sandbox Execution (${effectiveSandbox.language || codeLanguage})]: ${effectiveSandbox.totalPassed}/${effectiveSandbox.totalTests} unit tests passed in ${effectiveSandbox.executionTimeMs}ms${
          effectiveSandbox.compileError ? ` | Error: ${effectiveSandbox.compileError}` : ''
        }`
      : '';

    const candidateResponse =
      answerMode === 'code'
        ? `${codeContent}${executionContextLine}\n\n[Explanation]: ${answerInput}`
        : answerInput;
    if (!candidateResponse.trim()) return;

    if (isListening && recognitionRef.current) {
      recognitionRef.current.stop();
    }
    if (window.speechSynthesis) window.speechSynthesis.cancel();

    const isProbeTurn = Boolean(activeAdaptiveProbe || activeFollowUpPrompt);
    const activeProbeQuestionText =
      activeAdaptiveProbe?.followUpQuestion || activeFollowUpPrompt || currentQuestion.question;
    const evaluatedQuestion: OnlineInterviewQuestion = isProbeTurn
      ? {
          ...currentQuestion,
          id: `${currentQuestion.id}-probe-${Date.now()}`,
          category: `${currentQuestion.category} • Adaptive Probe`,
          question: activeProbeQuestionText,
          contextHint: activeAdaptiveProbe?.probeReason || 'Targeted follow-up probe',
        }
      : currentQuestion;

    const evaluation = onlineInterviewService.evaluateAnswer(
      evaluatedQuestion,
      candidateResponse,
      activeCandidate,
      effectiveSandbox
    );

    const nowTs = Date.now();
    const historyItem = {
      question: evaluatedQuestion,
      answer: candidateResponse,
      evaluation,
      timestamp: nowTs,
    };

    const newNoteItem = buildLiveAutoNoteItem({
      question: evaluatedQuestion,
      answer: candidateResponse,
      evaluation,
      timestamp: nowTs,
      panelistName: activePanelist.name,
      mode: answerMode,
      sandboxResult: effectiveSandbox,
      recordingOffsetSec: getCurrentRecordingOffsetSec(),
    });

    const nextHistory = [...history, historyItem];
    const nextNotes = [...autoNotes, newNoteItem];

    setHistory(nextHistory);
    setAutoNotes(nextNotes);
    setLatestEvaluation(evaluation);
    setAnswerInput('');
    setSandboxResult(null);

    // If the candidate just answered an active follow-up probe or adaptive probing is off,
    // score the live rubric turn and advance cleanly to the next question or wrap up.
    if (isProbeTurn || !isAdaptiveProbingEnabled) {
      const roomResult = await runRoomAgentScoring(
        evaluatedQuestion,
        candidateResponse,
        nextHistory.length
      );
      const overrideMode =
        isAgentAutopilot && roomResult?.roomControl.controllerAction === 'switch_to_coding'
          ? 'code'
          : undefined;
      advanceToNextQuestionOrFinish(questionPool, nextHistory, nextNotes, overrideMode);
      return;
    }

    setIsGeneratingAdaptiveProbe(true);
    setAdaptiveProbeError(null);

    try {
      const nextPreset = questionPool[currentQuestionIndex + 1];
      const profileEvidence = buildCandidateProfileEvidencePayload(
        activeCandidate,
        activeProfileReport
      );
      const [probeOutcome, roomOutcome] = await Promise.allSettled([
        requestAdaptiveProbe({
          candidateName: activeCandidate?.name || 'Candidate',
          targetRole: brief?.job_title || activeCandidate?.role || 'Software Engineer',
          roundType,
          panelistName: activePanelist.name,
          panelistFocusArea: activePanelist.focusArea,
          mode: 'submit_answer',
          currentQuestion: currentQuestion.question,
          currentCategory: currentQuestion.category,
          candidateAnswer: candidateResponse,
          resumeExcerpt: activeCandidate?.resume_text,
          resumeSummary: activeCandidate?.ai_insights?.briefSummary,
          candidateSkills:
            activeCandidate?.extracted_skills ||
            Object.keys(activeCandidate?.skill_scores || {}),
          missingSkills: activeCandidate?.missing_skills,
          previousTurns: nextHistory.slice(-4).map((h) => ({
            question: h.question.question,
            answerExcerpt: h.answer.slice(0, 300),
            scoreOutOf10: h.evaluation.score,
          })),
          nextPresetQuestion: nextPreset?.question,
          githubReposSummary: profileEvidence.githubReposSummary,
          linkedinClaimsSummary: profileEvidence.linkedinClaimsSummary,
          resumeGapTargets: profileEvidence.resumeGapTargets,
          profileVerdictSummary: profileEvidence.profileVerdictSummary,
          activeQuestionSource: currentQuestion.sourceLabel
            ? `${currentQuestion.sourceLabel}: ${currentQuestion.sourceEvidence || ''}`
            : undefined,
        }),
        runRoomAgentScoring(evaluatedQuestion, candidateResponse, nextHistory.length),
      ]);

      const roomResult = roomOutcome.status === 'fulfilled' ? roomOutcome.value : null;
      const overrideMode =
        isAgentAutopilot && roomResult?.roomControl.controllerAction === 'switch_to_coding'
          ? 'code'
          : undefined;

      if (probeOutcome.status === 'rejected') {
        throw probeOutcome.reason;
      }

      const probe = probeOutcome.value;
      let updatedPool = questionPool;
      if (probe.adaptiveNextQuestion && currentQuestionIndex + 1 < questionPool.length) {
        const adaptedQ: OnlineInterviewQuestion = {
          ...questionPool[currentQuestionIndex + 1],
          category: probe.adaptiveNextQuestion.category,
          question: probe.adaptiveNextQuestion.question,
          contextHint: probe.adaptiveNextQuestion.contextHint,
          expectedKeyPoints:
            probe.adaptiveNextQuestion.expectedKeyPoints.length > 0
              ? probe.adaptiveNextQuestion.expectedKeyPoints
              : questionPool[currentQuestionIndex + 1].expectedKeyPoints,
          isAdaptiveAI: true,
          adaptiveRationale: probe.adaptiveNextQuestion.rationale,
        };
        updatedPool = questionPool.map((q, idx) =>
          idx === currentQuestionIndex + 1 ? adaptedQ : q
        );
        setQuestionPool(updatedPool);
      }

      if (probe.shouldProbeNow && probe.followUpQuestion.trim()) {
        await activateProbeVoiceNotesAndSafetyAgent({
          probe,
          originalQuestion: currentQuestion,
          candidateAnswer: candidateResponse,
          notesSnapshot: nextNotes,
          usedFallback: false,
        });
        if (overrideMode) {
          setAnswerMode(overrideMode);
        }
      } else {
        setFallbackSafetyNotice(null);
        advanceToNextQuestionOrFinish(updatedPool, nextHistory, nextNotes, overrideMode);
      }
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Adaptive AI probing unavailable right now.';
      setAdaptiveProbeError(msg);

      // Fallback Safety Guardian: inspect locally before blindly advancing
      const fallbackProbe = buildDeterministicFallbackProbe({
        question: currentQuestion,
        candidateAnswer: candidateResponse,
        candidate: activeCandidate,
        apiErrorMessage: msg,
      });

      if (fallbackProbe) {
        setFallbackSafetyNotice(
          `Fallback Safety Guardian paused advancement: ${msg} Activated grounded deterministic probe + voice & note capture.`
        );
        await activateProbeVoiceNotesAndSafetyAgent({
          probe: fallbackProbe,
          originalQuestion: currentQuestion,
          candidateAnswer: candidateResponse,
          notesSnapshot: nextNotes,
          usedFallback: true,
        });
      } else {
        setFallbackSafetyNotice(
          `Fallback Safety Check passed (${msg}) — response covered core checkpoints, advancing safely.`
        );
        appendAgentControlLog(
          'Fallback Safety Guardian',
          'Verified Answer Locally & Advanced Safely',
          msg,
          'autopilot'
        );
        advanceToNextQuestionOrFinish(questionPool, nextHistory, nextNotes);
      }
    } finally {
      setIsGeneratingAdaptiveProbe(false);
    }
  };

  // Skip question or active probe
  const handleSkipQuestion = () => {
    setAnswerInput('');
    if (activeAdaptiveProbe || activeFollowUpPrompt) {
      advanceToNextQuestionOrFinish(questionPool, history, autoNotes);
      return;
    }
    advanceToNextQuestionOrFinish(questionPool, history, autoNotes);
  };

  // Finish Interview
  const handleFinishInterview = () => {
    finalizeSession(history, autoNotes);
  };

  // Save / Re-sync report to Candidate Record
  const handleSaveToCandidateRecord = () => {
    if (!activeCandidate) return;
    const durationMins = Math.max(1, Math.round(sessionTimer / 60));
    const reportId = autoSavedReportId || `fb-online-${Date.now()}`;
    setAutoSavedReportId(reportId);

    const finalReport = onlineInterviewService.generateFinalReport(
      activeCandidate,
      brief || null,
      history,
      durationMins,
      integrityReport.trustIndex,
      {
        id: reportId,
        roundLabel: `Online AI ${getRoundDisplayLabel()}`,
        autoNotes,
        conclusion: conclusionSummary || undefined,
        recruiterScratchpad,
        durationSeconds: sessionTimer,
      }
    );

    if (onSaveFeedback) {
      onSaveFeedback(activeCandidate.candidate_id, finalReport);
    }
    setFeedbackSaved(true);

    if (onAppendAudit) {
      onAppendAudit(
        'System',
        `Standardized evaluation, auto-notes & conclusion synced to candidate portfolio (Score: ${finalReport.evaluationReport?.compositeScore ?? 80}%, Trust: ${integrityReport.trustIndex}%)`,
        `${activeCandidate.name}`
      );
    }
  };

  const handleCodingAttemptMergedToAgent = useCallback(
    (attempt: CodingProblemAttemptRecord, verifierSummary: string) => {
      const noteItem: AutoInterviewNoteItem = {
        id: `note-arena-${attempt.problemId}-${Date.now()}`,
        timestamp: new Date().toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        }),
        questionCategory: `Coding Arena (${attempt.difficulty})`,
        questionText: attempt.title,
        candidateSummary: `${attempt.passedTests}/${attempt.totalTests} tests passed in ${attempt.executionTimeMs}ms (${attempt.estimatedTimeComplexity})`,
        keyPointsCaptured: [verifierSummary],
        concernsOrFollowUps: attempt.solved
          ? []
          : ['Review boundary handling on failed hidden/sample unit tests.'],
        scoreOutOf10: Math.max(1, Math.min(10, Number(attempt.aiVerdictScore.toFixed(1)))),
        panelistName: 'Coding Arena & Room Controller Agent',
        mode: 'code',
      };
      setAutoNotes((prev) => [...prev, noteItem]);
      appendAgentControlLog(
        'Coding Arena Escalator Agent',
        `${attempt.difficulty} (${attempt.solved ? 'SOLVED' : 'ATTEMPTED'}): +${attempt.pointsAwarded} pts`,
        verifierSummary,
        'autopilot'
      );
    },
    [appendAgentControlLog]
  );

  const handleCodingArenaCompleted = useCallback(
    (summary: CodingArenaSummary) => {
      if (!activeCandidate) return;
      if (onSaveCodingArenaResult) {
        onSaveCodingArenaResult(activeCandidate.candidate_id, summary);
      }
      if (summary.sessionStatus === 'cancelled_cheating') {
        const ts = new Date().toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        });
        setIntegrityEvents((prev) => [
          ...prev,
          {
            id: `evt-cancel-${Date.now()}`,
            timestamp: ts,
            type: summary.violationType === 'tab_switch' ? 'tab_blur' : 'motion_anomaly',
            severity: 'high',
            details: summary.cancellationReason || 'Coding test cancelled for integrity violation.',
          },
        ]);
      }
    },
    [activeCandidate, onSaveCodingArenaResult]
  );

  const handleSystemDesignEvaluated = useCallback(
    (summary: SystemDesignWhiteboardSummary) => {
      if (!activeCandidate) return;
      const evalReport = summary.evaluation;
      const noteItem: AutoInterviewNoteItem = {
        id: `note-sysdesign-${Date.now()}`,
        timestamp: new Date().toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        }),
        questionCategory: 'System Design Whiteboard',
        questionText: summary.promptTitle,
        candidateSummary: `${evalReport.calibratedLevel} (${evalReport.totalScore}/100 scalability/reliability) across ${summary.nodes.length} nodes & ${summary.edges.length} data flows.`,
        keyPointsCaptured: evalReport.strengthHighlights.slice(0, 3),
        concernsOrFollowUps: evalReport.bottleneckRisks.slice(0, 3),
        scoreOutOf10: Math.max(1, Math.min(10, Number((evalReport.totalScore / 10).toFixed(1)))),
        panelistName: 'System Design Architect Agent',
        mode: 'text',
      };
      setAutoNotes((prev) => [...prev, noteItem]);
      appendAgentControlLog(
        'System Design Architect Agent',
        `Architecture Score ${evalReport.totalScore}/100 (${evalReport.calibratedLevel})`,
        evalReport.summaryVerdict,
        'autopilot'
      );
      if (onSaveSystemDesignResult) {
        onSaveSystemDesignResult(activeCandidate.candidate_id, summary);
      }
    },
    [activeCandidate, appendAgentControlLog, onSaveSystemDesignResult]
  );

  const handlePrReviewEvaluated = useCallback(
    (summary: PrReviewRoundSummary) => {
      if (!activeCandidate) return;
      const evalReport = summary.evaluation;
      const aiScoreLabel =
        summary.aiAssistedMode && typeof evalReport.aiCollaborationScore === 'number'
          ? `, AI-Collab ${evalReport.aiCollaborationScore}/100`
          : '';
      const noteItem: AutoInterviewNoteItem = {
        id: `note-prreview-${Date.now()}`,
        timestamp: new Date().toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        }),
        questionCategory: 'PR Review & Debug Lab',
        questionText: `${summary.prNumber}: ${summary.scenarioTitle}`,
        candidateSummary: `${evalReport.calibratedLevel} (${evalReport.totalScore}/100${aiScoreLabel}) across ${summary.comments.length} inline comment(s).`,
        keyPointsCaptured: evalReport.caughtIssues.slice(0, 3),
        concernsOrFollowUps: evalReport.missedIssues.slice(0, 3),
        scoreOutOf10: Math.max(1, Math.min(10, Number((evalReport.totalScore / 10).toFixed(1)))),
        panelistName: 'PR Review Evaluator Agent',
        mode: 'text',
      };
      setAutoNotes((prev) => [...prev, noteItem]);
      appendAgentControlLog(
        'PR Review Evaluator Agent',
        `PR Review Score ${evalReport.totalScore}/100 (${evalReport.calibratedLevel})`,
        evalReport.summaryVerdict,
        'autopilot'
      );
      if (onSavePrReviewResult) {
        onSavePrReviewResult(activeCandidate.candidate_id, summary);
      }
    },
    [activeCandidate, appendAgentControlLog, onSavePrReviewResult]
  );

  const handleCopyNotesMarkdown = () => {
    if (!conclusionSummary?.formattedNotesMarkdown) return;
    navigator.clipboard.writeText(conclusionSummary.formattedNotesMarkdown);
    setNotesCopied(true);
    setTimeout(() => setNotesCopied(false), 2200);
  };

  const handleDownloadNotesMarkdown = () => {
    if (!conclusionSummary?.formattedNotesMarkdown || !activeCandidate) return;
    const blob = new Blob([conclusionSummary.formattedNotesMarkdown], {
      type: 'text/markdown;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeCandidate.name.toLowerCase().replace(/\s+/g, '-')}-interview-notes.md`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  // Sync completed guest candidate portal submissions into candidate profile & audit log
  const syncCompletedGuestInvites = useCallback(
    async (invitesList: GuestInviteSummary[]) => {
      const completedToImport = invitesList.filter(
        (inv) => inv.status === 'completed' && !syncedGuestTokensRef.current.has(inv.token)
      );
      if (completedToImport.length === 0) return;

      for (const inv of completedToImport) {
        try {
          const detail = await fetchGuestInviteFeedbackApi(inv.token, idToken);
          syncedGuestTokensRef.current.add(inv.token);
          if (onSaveFeedback && detail.candidateId) {
            onSaveFeedback(detail.candidateId, detail.feedbackReport);
          }
          if (onAppendAudit) {
            onAppendAudit(
              'Guest Portal Agent',
              `Imported submitted guest assessment & integrity report (${detail.feedbackReport.overallRecommendation}, Trust: ${detail.submission.integrity.trustIndex}%)`,
              `${detail.candidateName} (${detail.candidateId})`
            );
          }
        } catch (err) {
          console.error('Failed to sync guest portal submission:', err);
        }
      }
    },
    [idToken, onSaveFeedback, onAppendAudit]
  );

  const refreshGuestInvites = useCallback(async () => {
    setIsSyncingGuestSubmissions(true);
    try {
      const fetched = idToken
        ? await fetchRecruiterGuestInvitesApi(idToken)
        : await fetchPreviewGuestInvitesApi(previewGuestTokensRef.current);

      if (fetched.length > 0) {
        setGuestInvites(fetched);
        await syncCompletedGuestInvites(fetched);
      }
    } catch (err) {
      console.error('Failed to refresh guest invites:', err);
    } finally {
      setIsSyncingGuestSubmissions(false);
    }
  }, [idToken, syncCompletedGuestInvites]);

  useEffect(() => {
    void refreshGuestInvites();
  }, [idToken, refreshGuestInvites]);

  // Poll active guest links periodically so submissions sync automatically into dashboard
  useEffect(() => {
    const hasPending = guestInvites.some((inv) => inv.status === 'active');
    if (!hasPending) return;
    const timer = setInterval(() => {
      void refreshGuestInvites();
    }, 12000);
    return () => clearInterval(timer);
  }, [guestInvites, refreshGuestInvites]);

  // Generate real working Candidate Guest Portal Link with Guest Invite Architect Agent
  const handleGenerateGuestInviteLink = async () => {
    if (!activeCandidate || isGeneratingGuestLink) return;
    const quota = checkQuota({ resource: 'interviews', requestedAmount: 1 });
    if (!quota.allowed) {
      setGuestLinkError(
        quota.reason ||
          `Monthly AI interview limit reached (${quota.used}/${quota.limit}). Upgrade your plan in Team & Billing.`
      );
      return;
    }
    setIsGeneratingGuestLink(true);
    setGuestLinkError(null);

    try {
      const res = await createGuestInviteApi(
        {
          candidateId: activeCandidate.candidate_id,
          candidateName: activeCandidate.name,
          candidateEmail: activeCandidate.email,
          companyName: brief?.company_name || 'Anthropic Tech',
          targetRole: brief?.job_title || activeCandidate.role,
          roundType,
          resumeSummary: activeCandidate.ai_insights?.briefSummary,
          candidateSkills:
            activeCandidate.extracted_skills ||
            Object.keys(activeCandidate.skill_scores || {}),
          missingSkills: activeCandidate.missing_skills,
        },
        idToken
      );

      setActiveGeneratedInvite(res.invite);
      setActiveInviteBrief(res.agentOpeningBrief);
      if (!idToken) {
        previewGuestTokensRef.current = [
          res.invite.token,
          ...previewGuestTokensRef.current.filter((t) => t !== res.invite.token),
        ];
      }
      if (onRegisterGuestInvite) {
        onRegisterGuestInvite(res.invite);
      }
      setGuestInvites((prev) => [
        res.invite,
        ...prev.filter((item) => item.token !== res.invite.token),
      ]);

      if (onAppendAudit) {
        onAppendAudit(
          'Guest Portal Agent',
          `Generated one-time locked candidate interview link (${roundType})`,
          `${activeCandidate.name} (${activeCandidate.candidate_id})`
        );
      }
    } catch (err: unknown) {
      setGuestLinkError(
        err instanceof Error
          ? err.message
          : 'Failed to generate candidate interview link.'
      );
    } finally {
      setIsGeneratingGuestLink(false);
    }
  };

  // Copy real candidate online portal URL
  const handleCopyInviteLink = () => {
    const existingForCand =
      activeGeneratedInvite && activeGeneratedInvite.candidateId === activeCandidate?.candidate_id
        ? activeGeneratedInvite
        : guestInvites.find(
            (g) => g.candidateId === activeCandidate?.candidate_id && g.status === 'active'
          );
    if (!existingForCand) return;
    navigator.clipboard.writeText(existingForCand.portalUrl);
    setLinkCopied(true);
    setTimeout(() => setLinkCopied(false), 2500);
  };

  // Sound check chime
  const handlePlaySoundChime = () => {
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(587.33, ctx.currentTime);
      osc.frequency.setValueAtTime(880, ctx.currentTime + 0.12);
      gain.gain.setValueAtTime(0.15, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.4);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.4);
    } catch (e) {}
  };

  // Feature 4: Async Portal Handlers
  const handleStartAsyncRecording = () => {
    setIsAsyncRecording(true);
    setAsyncRecordCountdown(180);
  };

  const handleStopAsyncRecordingAndSubmit = () => {
    setIsAsyncRecording(false);
    const q = currentQuestion?.id || `q-${currentQuestionIndex}`;
    setAsyncAnswers((prev) => ({
      ...prev,
      [q]: answerInput || 'Video response recorded successfully.',
    }));

    if (currentQuestionIndex < questionPool.length - 1) {
      setCurrentQuestionIndex((prev) => prev + 1);
      setAnswerInput('');
      setAsyncPrepCountdown(60);
      setAsyncAttemptsCount(1);
    } else {
      const receipt = `REC-ASYNC-${Math.floor(100000 + Math.random() * 900000)}`;
      setAsyncReceiptCode(receipt);
      setAsyncStep('submitted');
    }
  };

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      {/* Top Session Header & Context Bar */}
      <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
            <h2 className="text-base font-bold text-slate-900">
              AI Online Virtual Interview Room &amp; Assessment Suite
            </h2>
            <span className="px-2 py-0.5 rounded-full bg-purple-50 text-[#6743ee] text-[11px] font-semibold border border-purple-200/60">
              Multi-Agent &bull; Sandbox &bull; Integrity
            </span>
          </div>
          <p className="text-xs text-slate-500">
            Real-time multi-modal candidate assessment with 3-agent panel committee, code sandbox execution,
            bi-directional audio backchanneling, and environmental integrity monitoring.
          </p>
        </div>

        {/* View Mode Toggle & Candidate Actions */}
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Recruiter Console vs Candidate Self-Serve Portal vs Practice Mode */}
          <div className="flex items-center bg-slate-100 p-0.5 rounded-xl border border-slate-200 text-xs">
            <button
              type="button"
              onClick={() => setViewMode('recruiter_console')}
              className={`px-3 py-1.5 rounded-lg font-bold transition-all cursor-pointer ${
                viewMode === 'recruiter_console'
                  ? 'bg-white text-[#6743ee] shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Recruiter Room
            </button>
            <button
              type="button"
              onClick={() => setViewMode('coding_arena')}
              className={`px-3 py-1.5 rounded-lg font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                viewMode === 'coding_arena'
                  ? 'bg-white text-[#6743ee] shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Code className="w-3.5 h-3.5 text-[#6743ee]" />
              <span>Coding Arena</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('system_design_board')}
              className={`px-3 py-1.5 rounded-lg font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                viewMode === 'system_design_board'
                  ? 'bg-white text-[#6743ee] shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Layers className="w-3.5 h-3.5 text-[#6743ee]" />
              <span>System Design Board</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('pr_review_lab')}
              className={`px-3 py-1.5 rounded-lg font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                viewMode === 'pr_review_lab'
                  ? 'bg-white text-[#6743ee] shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <GitPullRequest className="w-3.5 h-3.5 text-[#6743ee]" />
              <span>PR Review &amp; Debug</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('problem_bank')}
              className={`px-3 py-1.5 rounded-lg font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                viewMode === 'problem_bank'
                  ? 'bg-white text-[#6743ee] shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Lock className="w-3.5 h-3.5 text-[#6743ee]" />
              <span>
                Problem Bank{companyProblemBank.length > 0 ? ` (${companyProblemBank.length})` : ''}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('practice_interview')}
              className={`px-3 py-1.5 rounded-lg font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                viewMode === 'practice_interview'
                  ? 'bg-white text-[#6743ee] shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Mic className="w-3.5 h-3.5 text-[#6743ee]" />
              <span>Practice Mode</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('async_candidate_portal')}
              className={`px-3 py-1.5 rounded-lg font-bold transition-all cursor-pointer ${
                viewMode === 'async_candidate_portal'
                  ? 'bg-white text-[#6743ee] shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Candidate Async Portal
            </button>
            <button
              type="button"
              onClick={() => setViewMode('compare_candidates')}
              className={`px-3 py-1.5 rounded-lg font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                viewMode === 'compare_candidates'
                  ? 'bg-white text-[#6743ee] shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ArrowLeftRight className="w-3.5 h-3.5 text-[#6743ee]" />
              <span>Compare Candidates</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('panel_consensus')}
              className={`px-3 py-1.5 rounded-lg font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                viewMode === 'panel_consensus'
                  ? 'bg-white text-[#6743ee] shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Users className="w-3.5 h-3.5 text-[#6743ee]" />
              <span>Panel Consensus</span>
            </button>
          </div>

          {/* Candidate Dropdown */}
          <div className="flex items-center bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1 text-xs">
            <span className="text-[11px] font-medium text-slate-500 mr-1.5">Candidate:</span>
            <select
              value={activeCandId}
              disabled={phase === 'in_progress'}
              onChange={(e) => handleSelectCandidate(e.target.value)}
              className="bg-transparent border-0 font-semibold text-slate-800 text-xs focus:ring-0 cursor-pointer disabled:opacity-50"
            >
              {candidates.map((c) => (
                <option key={c.candidate_id} value={c.candidate_id}>
                  {c.name} ({c.overall_score}%) — {c.role}
                </option>
              ))}
            </select>
          </div>

          {/* Schedule Zoom Interview CTA (Recruiter & Admin only) */}
          {activeCandidate && canScheduleInterviews && (
            <button
              type="button"
              onClick={() => setShowSchedulerModal(true)}
              className="px-3 py-1.5 bg-[#2d8cff] hover:bg-[#1a7ae8] text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-2xs transition-colors cursor-pointer"
              title="Schedule a Zoom or Google Meet interview for the selected candidate"
            >
              <Calendar className="w-3.5 h-3.5" />
              <span>Schedule Zoom</span>
            </button>
          )}

          {/* Share Candidate Invite Link (Recruiter & Admin only) */}
          {canScheduleInterviews && (
            <button
              type="button"
              onClick={() => setShowInviteModal(true)}
              className="px-3 py-1.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-xl text-xs font-semibold flex items-center gap-1.5 shadow-2xs transition-colors cursor-pointer"
              title="Generate online candidate portal invite link"
            >
              <Share2 className="w-3.5 h-3.5 text-[#6743ee]" />
              <span>Candidate Link</span>
            </button>
          )}

          {/* Environmental Integrity Drawer Button */}
          <button
            type="button"
            onClick={() => setShowIntegrityDrawer(true)}
            className="px-3 py-1.5 bg-emerald-50 hover:bg-emerald-100/80 text-emerald-800 border border-emerald-200 rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-2xs transition-colors cursor-pointer"
          >
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
            <span>Integrity: {integrityReport.trustIndex}%</span>
          </button>
        </div>
      </div>

      {/* Scheduled Zoom / Online Session Bar */}
      {activeCandidate && (
        <div className="bg-white rounded-2xl px-5 py-3.5 border border-slate-200 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs">
          {activeCandidateScheduledSession ? (
            <>
              <div className="flex flex-wrap items-center gap-2.5 min-w-0">
                <span className="px-2.5 py-1 rounded-lg bg-blue-50 text-[#2d8cff] border border-blue-200 font-bold flex items-center gap-1.5 shrink-0">
                  <Video className="w-3.5 h-3.5" />
                  <span>
                    {activeCandidateScheduledSession.format === 'video_zoom' ||
                    activeCandidateScheduledSession.meetingLink.includes('zoom.us')
                      ? 'Scheduled Zoom Session'
                      : getFormatDisplayLabel(activeCandidateScheduledSession.format)}
                  </span>
                </span>
                <span className="font-bold text-slate-900">
                  {activeCandidateScheduledSession.candidateName}
                </span>
                <span className="text-slate-300">·</span>
                <span className="text-slate-700 font-medium">
                  {activeCandidateScheduledSession.roundName}
                </span>
                <span className="text-slate-300">·</span>
                <span className="text-slate-600 font-semibold">
                  {activeCandidateScheduledSession.dateStr} at {formatTime12h(activeCandidateScheduledSession.startTime)} EST
                </span>
                {activeCandidateScheduledSession.zoomMeetingId && (
                  <span className="font-mono text-[11px] bg-slate-100 text-slate-700 px-2 py-0.5 rounded border border-slate-200">
                    ID: {activeCandidateScheduledSession.zoomMeetingId}
                    {activeCandidateScheduledSession.zoomPasscode ? ` · Pass: ${activeCandidateScheduledSession.zoomPasscode}` : ''}
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <a
                  href={activeCandidateScheduledSession.meetingLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-1.5 bg-[#2d8cff] hover:bg-[#1a7ae8] text-white rounded-lg font-bold flex items-center gap-1.5 shadow-2xs transition-colors"
                >
                  <Video className="w-3.5 h-3.5" />
                  <span>
                    {activeCandidateScheduledSession.meetingLink.includes('zoom.us')
                      ? 'Launch Zoom Room'
                      : 'Join Online Meeting'}
                  </span>
                  <ExternalLink className="w-3 h-3" />
                </a>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(activeCandidateScheduledSession.meetingLink);
                    setZoomLinkCopied(true);
                    setTimeout(() => setZoomLinkCopied(false), 2000);
                  }}
                  className="px-2.5 py-1.5 bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-lg font-semibold flex items-center gap-1 cursor-pointer"
                >
                  {zoomLinkCopied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{zoomLinkCopied ? 'Copied' : 'Copy URL'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowSchedulerModal(true)}
                  className="px-2.5 py-1.5 bg-white hover:bg-slate-50 text-[#6743ee] border border-purple-200 rounded-lg font-semibold cursor-pointer"
                >
                  Reschedule / New
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-2 text-slate-600">
                <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-semibold">
                  Not Yet Scheduled
                </span>
                <span>
                  Set up an online Zoom interview for <strong className="text-slate-900">{activeCandidate.name}</strong> ({activeCandidate.detected_title || activeCandidate.role}) with calendar invite &amp; meeting passcode.
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {scheduledInterviews.length > 0 && (
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] text-slate-400">Jump to scheduled:</span>
                    {scheduledInterviews.slice(0, 3).map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => handleSelectCandidate(s.candidateId)}
                        className="px-2 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-[#2d8cff] border border-blue-200 text-[11px] font-semibold cursor-pointer"
                      >
                        {s.candidateName.split(' ')[0]} ({s.dateStr})
                      </button>
                    ))}
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => setShowSchedulerModal(true)}
                  className="px-3.5 py-1.5 bg-[#2d8cff] hover:bg-[#1a7ae8] text-white rounded-lg font-bold flex items-center gap-1.5 shadow-2xs cursor-pointer"
                >
                  <Calendar className="w-3.5 h-3.5" />
                  <span>Schedule Zoom for {activeCandidate.name.split(' ')[0]}</span>
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {/* Live Guest Portal Submissions & Sync Strip */}
      {guestInvites.length > 0 && (
        <div className="bg-white rounded-2xl px-5 py-3 border border-purple-200/80 shadow-xs flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="px-2 py-0.5 rounded-md bg-purple-50 text-[#6743ee] border border-purple-200 font-bold flex items-center gap-1">
              <Lock className="w-3 h-3" />
              <span>Guest Portal Links ({guestInvites.length})</span>
            </span>
            {guestInvites.slice(0, 3).map((inv) => (
              <span
                key={inv.token}
                className={`px-2 py-0.5 rounded-full border text-[11px] font-semibold flex items-center gap-1.5 ${
                  inv.status === 'completed'
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : inv.status === 'expired'
                      ? 'bg-slate-100 text-slate-500 border-slate-200'
                      : 'bg-amber-50 text-amber-800 border-amber-200'
                }`}
              >
                <span>{inv.candidateName.split(' ')[0]}</span>
                <span>&bull;</span>
                <span className="uppercase text-[10px]">
                  {inv.status === 'completed'
                    ? `Submitted (${inv.compositeScore ?? '--'}%)`
                    : inv.status}
                </span>
              </span>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void refreshGuestInvites()}
              disabled={isSyncingGuestSubmissions}
              className="px-2.5 py-1 bg-purple-50 hover:bg-purple-100 text-[#6743ee] border border-purple-200 rounded-lg font-bold text-[11px] flex items-center gap-1 cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-3 h-3 ${isSyncingGuestSubmissions ? 'animate-spin' : ''}`} />
              <span>{isSyncingGuestSubmissions ? 'Syncing...' : 'Sync Guest Reports'}</span>
            </button>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* SIDE-BY-SIDE CANDIDATE COMPARISON AGENT VIEW                        */}
      {/* =================================================================== */}
      {viewMode === 'compare_candidates' && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6 space-y-6">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-100 pb-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-indigo-50 border border-indigo-100 text-indigo-700 flex items-center justify-center shrink-0">
                <ArrowLeftRight className="w-5 h-5" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <h3 className="text-lg font-bold text-slate-900">
                    Side-by-Side Candidate Comparison
                  </h3>
                  <span aria-hidden="true">·</span>
                  <span className="font-medium text-indigo-700">
                    {selectedComparisonSnapshots.length} Selected
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  Compare 2 to 4 candidates with interactive score graphs, an aspect-by-aspect table, auto-notes, and hiring verdicts.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setViewMode('recruiter_console')}
                className="px-3 py-2 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-xl text-xs font-semibold cursor-pointer"
              >
                Back to Interview Room
              </button>
              <button
                type="button"
                disabled={isComparingCandidates || selectedComparisonSnapshots.length < 2}
                onClick={() => void handleRunSideBySideComparison()}
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 shadow-2xs disabled:opacity-60 cursor-pointer"
              >
                <Sparkles className={`w-3.5 h-3.5 ${isComparingCandidates ? 'animate-spin' : ''}`} />
                <span>
                  {isComparingCandidates
                    ? 'Comparing Dossiers...'
                    : `Run AI Debrief Comparison (${selectedComparisonSnapshots.length})`}
                </span>
              </button>
            </div>
          </div>

          {/* Candidate Selection Bar + Section Display Tabs */}
          <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-4">
            <div className="space-y-2 flex-1">
              <span className="text-xs font-semibold text-slate-700 block">
                Select Candidates to Compare (2 to 4 candidates)
              </span>
              <div className="flex flex-wrap gap-2">
                {comparisonSnapshots.map((snap) => {
                  const selectedIdx = comparedCandidateIds.indexOf(snap.candidateId);
                  const isSelected = selectedIdx !== -1;
                  const seriesColor = isSelected
                    ? CANDIDATE_CHART_SERIES_COLORS[selectedIdx % CANDIDATE_CHART_SERIES_COLORS.length]
                    : undefined;
                  return (
                    <button
                      key={snap.candidateId}
                      type="button"
                      onClick={() => handleToggleCompareCandidate(snap.candidateId)}
                      className={`px-3 py-2 rounded-xl border text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-slate-900 border-slate-900 text-white'
                          : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <span
                        className="w-3 h-3 rounded-sm shrink-0 border border-black/10"
                        style={{
                          backgroundColor: isSelected ? seriesColor : '#FFFFFF',
                        }}
                      />
                      <span>{snap.candidateName}</span>
                      <span
                        className={`font-mono tabular-nums text-[11px] ${
                          isSelected ? 'text-slate-300' : 'text-slate-500'
                        }`}
                      >
                        {snap.compositeScore}%
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl text-xs font-medium self-start xl:self-auto">
              {(
                [
                  { id: 'all', label: 'All Views' },
                  { id: 'graphs', label: 'Graphs Only' },
                  { id: 'matrix', label: 'Aspect Table' },
                  { id: 'cards', label: 'Candidate Cards' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setCompareDisplayMode(tab.id)}
                  className={`px-3 py-1.5 rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                    compareDisplayMode === tab.id
                      ? 'bg-white text-slate-900 font-semibold shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <CodingLeaderboardPanel
            candidates={candidates}
            jobTitle={brief?.job_title}
            activeCandidateId={activeCandidate?.candidate_id}
            onSelectCandidate={handleSelectCandidate}
          />

          {/* Plain-English At-a-Glance Summary Strip */}
          {selectedComparisonSnapshots.length >= 2 &&
            (() => {
              const sortedByScore = [...selectedComparisonSnapshots].sort(
                (a, b) => b.compositeScore - a.compositeScore
              );
              const leader = sortedByScore[0];
              const runnerUp = sortedByScore[1];
              const margin = leader.compositeScore - runnerUp.compositeScore;
              const highestTech = [...selectedComparisonSnapshots].sort(
                (a, b) => b.ratings.technicalDepth - a.ratings.technicalDepth
              )[0];
              const highestComm = [...selectedComparisonSnapshots].sort(
                (a, b) => b.ratings.communicationClarity - a.ratings.communicationClarity
              )[0];

              return (
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="text-xs font-semibold text-slate-900">
                      Quick Takeaway:{' '}
                      {margin === 0
                        ? `${leader.candidateName} and ${runnerUp.candidateName} are tied at ${leader.compositeScore}% overall.`
                        : `${leader.candidateName} leads overall at ${leader.compositeScore}% (${margin} pts ahead of ${runnerUp.candidateName}).`}
                    </div>
                    <p className="text-xs text-slate-600">
                      Strongest technical depth:{' '}
                      <strong className="text-slate-800">{highestTech.candidateName}</strong> (
                      <span className="tabular-nums">{highestTech.ratings.technicalDepth.toFixed(1)}/10</span>
                      ) · Strongest communication:{' '}
                      <strong className="text-slate-800">{highestComm.candidateName}</strong> (
                      <span className="tabular-nums">
                        {highestComm.ratings.communicationClarity.toFixed(1)}/10
                      </span>
                      ).
                    </p>
                  </div>
                  <div className="text-xs font-medium text-slate-500 shrink-0 tabular-nums">
                    Comparing {selectedComparisonSnapshots.length} candidates across 5 competencies
                  </div>
                </div>
              );
            })()}

          {comparisonNotice && (
            <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900 flex items-center justify-between gap-3">
              <span>
                <strong>Comparison Agent Notice:</strong> {comparisonNotice}
              </span>
              <button
                type="button"
                onClick={() => setComparisonNotice(null)}
                className="font-bold text-amber-800 cursor-pointer shrink-0"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* AI Comparison Summary Banner */}
          {comparisonReport && (
            <div className="p-5 rounded-2xl bg-indigo-50/40 border border-indigo-200 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-indigo-100 pb-3">
                <div className="flex items-center gap-2">
                  <Award className="w-4 h-4 text-indigo-700" />
                  <h4 className="font-bold text-slate-900 text-sm">
                    Top Recommendation: {comparisonReport.topRecommendedCandidateName}
                  </h4>
                </div>
                <span className="text-xs font-medium text-indigo-700">
                  {comparisonReport.engine}
                </span>
              </div>

              <p className="text-xs sm:text-sm text-slate-800 leading-relaxed font-medium">
                {comparisonReport.executiveSummary}
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                {comparisonReport.dimensionWinners.map((dw, idx) => (
                  <div key={idx} className="p-3 bg-white border border-slate-200 rounded-xl space-y-1">
                    <span className="text-[11px] font-semibold text-slate-500 block">
                      {dw.dimension}
                    </span>
                    <span className="font-bold text-indigo-700 block">{dw.winnerName}</span>
                    <span className="text-[11px] text-slate-600 block">{dw.marginNote}</span>
                  </div>
                ))}
              </div>

              {comparisonReport.tieBreakerQuestions.length > 0 && (
                <div className="p-3.5 bg-white border border-indigo-100 rounded-xl text-xs space-y-1.5">
                  <span className="font-semibold text-slate-900 text-xs block">
                    Suggested Final Tie-Breaker Checks
                  </span>
                  <ul className="list-disc list-inside text-slate-700 space-y-0.5">
                    {comparisonReport.tieBreakerQuestions.map((q, qIdx) => (
                      <li key={qIdx}>{q}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {/* Visual Performance & Competency Graphs */}
          {(compareDisplayMode === 'all' || compareDisplayMode === 'graphs') &&
            selectedComparisonSnapshots.length >= 2 && (
              <MultiCandidateInterviewGraphs candidates={selectedComparisonSnapshots} />
            )}

          {/* Structured Aspect-by-Aspect Comparison Table */}
          {(compareDisplayMode === 'all' || compareDisplayMode === 'matrix') &&
            selectedComparisonSnapshots.length >= 2 && (
              <div className="border border-slate-200 rounded-xl overflow-hidden bg-white">
                <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="text-sm font-semibold text-slate-900">
                      Complete Aspect-by-Aspect Comparison Matrix
                    </h4>
                    <p className="text-xs text-slate-500">
                      Green highlighted cells indicate the highest score on each row.
                    </p>
                  </div>
                  <span className="text-xs text-slate-500 tabular-nums">
                    {selectedComparisonSnapshots.length} candidates · 10 criteria
                  </span>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50/80 border-b border-slate-200">
                        <th className="p-3.5 font-semibold text-slate-700 w-44 min-w-[170px]">
                          Evaluation Aspect
                        </th>
                        {selectedComparisonSnapshots.map((snap, idx) => (
                          <th key={snap.candidateId} className="p-3.5 font-semibold text-slate-900 min-w-[190px]">
                            <div className="flex items-center gap-2">
                              <span
                                className="w-2.5 h-2.5 rounded-sm shrink-0"
                                style={{
                                  backgroundColor:
                                    CANDIDATE_CHART_SERIES_COLORS[
                                      idx % CANDIDATE_CHART_SERIES_COLORS.length
                                    ],
                                }}
                              />
                              <span className="truncate">{snap.candidateName}</span>
                            </div>
                            <span className="text-[11px] font-normal text-slate-500 block mt-0.5 truncate">
                              {snap.role}
                            </span>
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {(() => {
                        const maxComposite = Math.max(
                          ...selectedComparisonSnapshots.map((s) => s.compositeScore)
                        );
                        const maxIntegrity = Math.max(
                          ...selectedComparisonSnapshots.map((s) => s.integrityTrustIndex)
                        );
                        const ratingRows: Array<{
                          key: keyof CandidateComparisonSnapshot['ratings'];
                          label: string;
                        }> = [
                          { key: 'technicalDepth', label: 'Technical Depth' },
                          { key: 'systemArchitecture', label: 'System Architecture' },
                          { key: 'problemSolvingSpeed', label: 'Problem Solving Speed' },
                          { key: 'communicationClarity', label: 'Communication Clarity' },
                          { key: 'cultureAndLeadership', label: 'Leadership & Culture' },
                        ];

                        return (
                          <>
                            <tr>
                              <td className="p-3.5 font-medium text-slate-700 bg-slate-50/40">
                                Composite Interview Score
                              </td>
                              {selectedComparisonSnapshots.map((snap) => {
                                const isTop = snap.compositeScore === maxComposite;
                                return (
                                  <td
                                    key={snap.candidateId}
                                    className={`p-3.5 font-semibold tabular-nums ${
                                      isTop ? 'bg-emerald-50/60 text-emerald-900' : 'text-slate-900'
                                    }`}
                                  >
                                    <span className="text-sm font-bold">{snap.compositeScore}%</span>
                                    {isTop && (
                                      <span className="ml-2 text-[11px] font-semibold text-emerald-700">
                                        Highest
                                      </span>
                                    )}
                                  </td>
                                );
                              })}
                            </tr>

                            <tr>
                              <td className="p-3.5 font-medium text-slate-700 bg-slate-50/40">
                                Hiring Verdict &amp; Level
                              </td>
                              {selectedComparisonSnapshots.map((snap) => (
                                <td key={snap.candidateId} className="p-3.5 text-slate-800">
                                  <div className="font-semibold text-slate-900">
                                    {snap.recommendedOutcome}
                                  </div>
                                  <div className="text-[11px] text-slate-500 mt-0.5">
                                    {snap.calibratedLevel}
                                  </div>
                                </td>
                              ))}
                            </tr>

                            {ratingRows.map((row) => {
                              const rowMax = Math.max(
                                ...selectedComparisonSnapshots.map((s) => s.ratings[row.key])
                              );
                              return (
                                <tr key={row.key}>
                                  <td className="p-3.5 font-medium text-slate-700 bg-slate-50/40">
                                    {row.label}
                                  </td>
                                  {selectedComparisonSnapshots.map((snap) => {
                                    const val = snap.ratings[row.key];
                                    const isTop = val === rowMax;
                                    return (
                                      <td
                                        key={snap.candidateId}
                                        className={`p-3.5 tabular-nums ${
                                          isTop
                                            ? 'bg-emerald-50/60 text-emerald-900 font-semibold'
                                            : 'text-slate-800'
                                        }`}
                                      >
                                        <span>{val.toFixed(1)} / 10</span>
                                        <span className="text-[11px] text-slate-500 ml-1.5">
                                          ({Math.round(val * 10)}%)
                                        </span>
                                      </td>
                                    );
                                  })}
                                </tr>
                              );
                            })}

                            <tr>
                              <td className="p-3.5 font-medium text-slate-700 bg-slate-50/40">
                                Session Integrity Index
                              </td>
                              {selectedComparisonSnapshots.map((snap) => {
                                const isTop = snap.integrityTrustIndex === maxIntegrity;
                                return (
                                  <td
                                    key={snap.candidateId}
                                    className={`p-3.5 tabular-nums ${
                                      isTop ? 'bg-emerald-50/50 text-emerald-900 font-semibold' : 'text-slate-800'
                                    }`}
                                  >
                                    {snap.integrityTrustIndex}%
                                  </td>
                                );
                              })}
                            </tr>

                            <tr>
                              <td className="p-3.5 font-medium text-slate-700 bg-slate-50/40 align-top">
                                Key Strengths
                              </td>
                              {selectedComparisonSnapshots.map((snap) => (
                                <td key={snap.candidateId} className="p-3.5 align-top text-slate-700">
                                  <ul className="list-disc list-inside space-y-1 text-[11px]">
                                    {(snap.keyStrengths.length > 0
                                      ? snap.keyStrengths
                                      : ['Solid baseline alignment']
                                    )
                                      .slice(0, 3)
                                      .map((st, sIdx) => (
                                        <li key={sIdx}>{st}</li>
                                      ))}
                                  </ul>
                                </td>
                              ))}
                            </tr>

                            <tr>
                              <td className="p-3.5 font-medium text-slate-700 bg-slate-50/40 align-top">
                                Risks &amp; Follow-up Probes
                              </td>
                              {selectedComparisonSnapshots.map((snap) => (
                                <td key={snap.candidateId} className="p-3.5 align-top text-slate-700">
                                  {snap.areasToProbeOrRisks && snap.areasToProbeOrRisks.length > 0 ? (
                                    <ul className="list-disc list-inside space-y-1 text-[11px] text-amber-900">
                                      {snap.areasToProbeOrRisks.slice(0, 3).map((risk, rIdx) => (
                                        <li key={rIdx}>{risk}</li>
                                      ))}
                                    </ul>
                                  ) : (
                                    <span className="text-[11px] text-slate-500">
                                      No major risk flags logged
                                    </span>
                                  )}
                                </td>
                              ))}
                            </tr>

                            <tr>
                              <td className="p-3.5 font-medium text-slate-700 bg-slate-50/40 align-top">
                                Auto-Notes &amp; Debrief Summary
                              </td>
                              {selectedComparisonSnapshots.map((snap) => (
                                <td
                                  key={snap.candidateId}
                                  className="p-3.5 align-top text-[11px] text-slate-600 leading-relaxed"
                                >
                                  {snap.noteExcerpts[0] || snap.finalConclusion}
                                </td>
                              ))}
                            </tr>
                          </>
                        );
                      })()}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

          {/* Side-by-Side Candidate Dossier Cards */}
          {(compareDisplayMode === 'all' || compareDisplayMode === 'cards') && (
            <div
              className={`grid grid-cols-1 gap-4 ${
                selectedComparisonSnapshots.length === 2
                  ? 'md:grid-cols-2'
                  : selectedComparisonSnapshots.length === 3
                    ? 'md:grid-cols-3'
                    : 'md:grid-cols-2 xl:grid-cols-4'
              }`}
            >
              {selectedComparisonSnapshots.map((snap, idx) => {
                const isLeader = comparisonReport?.topRecommendedCandidateId === snap.candidateId;
                const accentColor =
                  CANDIDATE_CHART_SERIES_COLORS[idx % CANDIDATE_CHART_SERIES_COLORS.length];
                const competencyRows = [
                  { label: 'Technical Depth', value: snap.ratings.technicalDepth },
                  { label: 'System Architecture', value: snap.ratings.systemArchitecture },
                  { label: 'Problem Solving Speed', value: snap.ratings.problemSolvingSpeed },
                  { label: 'Communication', value: snap.ratings.communicationClarity },
                  { label: 'Leadership & Culture', value: snap.ratings.cultureAndLeadership },
                ];

                return (
                  <div
                    key={snap.candidateId}
                    className={`rounded-2xl border p-4 space-y-4 text-xs flex flex-col justify-between ${
                      isLeader
                        ? 'border-indigo-400 bg-indigo-50/20 shadow-2xs'
                        : 'border-slate-200 bg-slate-50/60'
                    }`}
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-2 border-b border-slate-200 pb-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span
                              className="w-2.5 h-2.5 rounded-sm shrink-0"
                              style={{ backgroundColor: accentColor }}
                            />
                            <h4 className="font-bold text-slate-900 text-sm truncate">
                              {snap.candidateName}
                            </h4>
                            {isLeader && (
                              <span className="text-[11px] font-semibold text-indigo-700">
                                · Top Pick
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-500 truncate mt-0.5">{snap.role}</p>
                          <span className="text-[11px] text-slate-500 block mt-0.5">
                            {snap.calibratedLevel}
                          </span>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="text-2xl font-bold text-slate-900 tabular-nums">
                            {snap.compositeScore}%
                          </div>
                          <span className="text-[11px] font-semibold text-emerald-700">
                            {snap.recommendedOutcome}
                          </span>
                        </div>
                      </div>

                      {/* Competency Bars */}
                      <div className="space-y-2">
                        {competencyRows.map((row) => (
                          <div key={row.label} className="space-y-1">
                            <div className="flex items-center justify-between text-[11px]">
                              <span className="text-slate-600 font-medium">{row.label}</span>
                              <span className="font-bold text-slate-900 tabular-nums">
                                {row.value.toFixed(1)}/10
                              </span>
                            </div>
                            <div className="h-1.5 bg-slate-200 rounded-full overflow-hidden">
                              <div
                                className="h-full rounded-full"
                                style={{
                                  width: `${Math.min(100, Math.max(0, row.value * 10))}%`,
                                  backgroundColor: accentColor,
                                }}
                              />
                            </div>
                          </div>
                        ))}
                      </div>

                      {/* Strengths & Risks */}
                      <div className="p-3 bg-white border border-slate-200 rounded-xl space-y-1.5">
                        <span className="font-semibold text-emerald-800 text-[11px] block">
                          Top Strengths
                        </span>
                        <ul className="list-disc list-inside text-[11px] text-slate-700 space-y-0.5">
                          {(snap.keyStrengths.length > 0
                            ? snap.keyStrengths
                            : ['Solid core alignment']
                          ).map((st, sIdx) => (
                            <li key={sIdx}>{st}</li>
                          ))}
                        </ul>
                      </div>

                      <div className="p-3 bg-white border border-slate-200 rounded-xl space-y-1.5">
                        <span className="font-semibold text-amber-800 text-[11px] block">
                          Risks &amp; Auto-Notes
                        </span>
                        <p className="text-[11px] text-slate-600 leading-relaxed">
                          {snap.noteExcerpts[0] || snap.finalConclusion}
                        </p>
                      </div>
                    </div>

                    <div className="pt-2 border-t border-slate-200 flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-emerald-700 tabular-nums">
                        Integrity: {snap.integrityTrustIndex}%
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          handleSelectCandidate(snap.candidateId);
                          setViewMode('recruiter_console');
                        }}
                        className="px-2.5 py-1 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg text-[11px] font-semibold text-slate-800 cursor-pointer"
                      >
                        Open Dossier
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* =================================================================== */}
      {/* VOICE-TO-TEXT PRACTICE INTERVIEW MODE                               */}
      {/* =================================================================== */}
      {viewMode === 'practice_interview' && (
        <PracticeInterviewMode
          candidate={activeCandidate}
          brief={brief || null}
          onExit={() => setViewMode('recruiter_console')}
        />
      )}

      {/* =================================================================== */}
      {/* FEATURE 4: ASYNCHRONOUS CANDIDATE SELF-SERVICE PORTAL VIEW          */}
      {/* =================================================================== */}
      {viewMode === 'async_candidate_portal' && (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm">
          {/* Async Portal Header Banner */}
          <div className="p-6 bg-gradient-to-r from-slate-900 to-indigo-950 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-bold text-[10px] uppercase tracking-wider border border-emerald-500/30">
                  Candidate Portal Mode
                </span>
                <span className="text-xs text-indigo-200 font-mono">Token: VALID_48H_ACCESS</span>
              </div>
              <h3 className="text-xl font-bold mt-1">
                {brief?.company_name || 'Anthropic Tech'} &bull; Virtual Interview Assessment
              </h3>
              <p className="text-xs text-indigo-200/80 mt-0.5">
                Target Role: <strong>{brief?.job_title || activeCandidate?.role}</strong> &bull; Applicant: <strong>{activeCandidate?.name}</strong>
              </p>
            </div>

            <button
              type="button"
              onClick={() => setViewMode('recruiter_console')}
              className="px-3 py-1.5 bg-white/10 hover:bg-white/20 text-white rounded-xl text-xs font-semibold backdrop-blur-xs transition-colors self-start sm:self-auto cursor-pointer"
            >
              Exit to Recruiter View
            </button>
          </div>

          {/* Async Steps Navigator */}
          <div className="border-b border-slate-200 bg-slate-50 px-6 py-3 flex items-center gap-6 overflow-x-auto text-xs font-medium">
            {[
              { id: 'welcome', label: '1. Welcome & Briefing' },
              { id: 'tech_check', label: '2. Device Calibration' },
              { id: 'recording', label: '3. Video Response Room' },
              { id: 'submitted', label: '4. Completion & Receipt' },
            ].map((st) => (
              <span
                key={st.id}
                className={asyncStep === st.id ? 'text-[#6743ee] font-bold border-b-2 border-[#6743ee] pb-1' : 'text-slate-500'}
              >
                {st.label}
              </span>
            ))}
          </div>

          {/* Step 1: Welcome & Briefing */}
          {asyncStep === 'welcome' && (
            <div className="p-8 max-w-2xl mx-auto space-y-6 text-center">
              <div className="w-16 h-16 rounded-2xl bg-purple-100 text-[#6743ee] flex items-center justify-center mx-auto shadow-sm">
                <Video className="w-8 h-8" />
              </div>
              <div className="space-y-2">
                <h4 className="text-lg font-bold text-slate-900">Welcome, {activeCandidate?.name}!</h4>
                <p className="text-xs text-slate-600 leading-relaxed">
                  You have been invited to complete a self-paced asynchronous AI video &amp; technical assessment for the{' '}
                  <strong>{brief?.job_title || 'Software Engineer'}</strong> position. You will respond to{' '}
                  <strong>{questionPool.length} curated questions</strong> evaluating your system design, technical problem-solving, and communication.
                </p>
              </div>

              <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 text-left text-xs space-y-2 max-w-md mx-auto">
                <div className="font-bold text-slate-800">What to expect:</div>
                <p className="text-slate-600">&bull; <strong>60 seconds</strong> prep time per question before recording begins.</p>
                <p className="text-slate-600">&bull; <strong>Up to 3 minutes</strong> to record each video response.</p>
                <p className="text-slate-600">&bull; <strong>1 re-record attempt</strong> allowed per question if you wish to retry.</p>
                <p className="text-slate-600">&bull; Secure, browser-based recording with zero software installation required.</p>
              </div>

              <button
                type="button"
                onClick={() => {
                  startCameraStream();
                  setAsyncStep('tech_check');
                }}
                className="px-6 py-2.5 bg-[#6743ee] hover:bg-[#5637d2] text-white rounded-xl text-xs font-bold transition-all shadow-md inline-flex items-center gap-2 cursor-pointer"
              >
                <span>Calibrate Camera &amp; Microphone</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Step 2: Device Calibration */}
          {asyncStep === 'tech_check' && (
            <div className="p-8 max-w-3xl mx-auto space-y-6">
              <div className="text-center space-y-1">
                <h4 className="text-lg font-bold text-slate-900">Audio &amp; Webcam Calibration</h4>
                <p className="text-xs text-slate-500">Ensure your face is clearly framed and your voice levels register properly.</p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 items-center">
                <div className="relative aspect-video bg-slate-950 rounded-xl overflow-hidden border border-slate-800 flex items-center justify-center">
                  <video ref={asyncVideoRef} playsInline autoPlay muted className="w-full h-full object-cover" />
                  <span className="absolute bottom-2 left-2 bg-slate-900/80 text-white text-[10px] px-2 py-0.5 rounded font-mono">
                    720p HD Feed
                  </span>
                </div>

                <div className="space-y-4 text-xs">
                  <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-1">
                    <span className="font-semibold text-slate-700 block">Microphone Gain</span>
                    <div className="w-full h-2 bg-slate-200 rounded-full overflow-hidden">
                      <div className="h-full bg-emerald-500 transition-all duration-100" style={{ width: `${micVolumeLevel}%` }} />
                    </div>
                    <span className="text-[10px] text-slate-400">Speak into your mic to verify sound bar responds.</span>
                  </div>

                  <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between">
                    <div>
                      <span className="font-semibold text-slate-700 block">Speaker Test</span>
                      <span className="text-[10px] text-slate-400">Ensure you can hear prompts.</span>
                    </div>
                    <button
                      type="button"
                      onClick={handlePlaySoundChime}
                      className="px-2.5 py-1 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg font-semibold cursor-pointer shadow-2xs"
                    >
                      Play Chime
                    </button>
                  </div>

                  <div className="p-3 bg-purple-50 border border-purple-100 rounded-xl text-purple-900">
                    <strong className="block">Privacy Confirmation</strong>
                    <span className="text-[11px] text-purple-700">
                      Your responses are processed solely for evaluating qualifications for this role.
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-4 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setAsyncStep('welcome')}
                  className="px-4 py-2 bg-white text-slate-700 border border-slate-200 rounded-xl text-xs font-semibold cursor-pointer"
                >
                  Back
                </button>
                <button
                  type="button"
                  onClick={() => setAsyncStep('recording')}
                  className="px-6 py-2.5 bg-[#6743ee] hover:bg-[#5637d2] text-white rounded-xl text-xs font-bold transition-all shadow-md inline-flex items-center gap-2 cursor-pointer"
                >
                  <span>Begin Asynchronous Assessment</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* Step 3: Video Response Room */}
          {asyncStep === 'recording' && currentQuestion && (
            <div className="p-6 max-w-4xl mx-auto space-y-6">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2">
                  <span className="px-2.5 py-0.5 rounded-full bg-purple-100 text-[#6743ee] font-bold text-xs">
                    Question {currentQuestionIndex + 1} of {questionPool.length}
                  </span>
                  <span className="text-xs text-slate-500 font-medium">{currentQuestion.category}</span>
                </div>

                <div className="flex items-center gap-3 text-xs">
                  <span className="text-slate-500">
                    Attempt: <strong>{asyncAttemptsCount} of 2</strong>
                  </span>
                  <span className="px-2.5 py-1 rounded-md bg-slate-900 text-white font-mono font-bold">
                    {isAsyncRecording ? `Rec: ${asyncRecordCountdown}s` : `Prep: ${asyncPrepCountdown}s`}
                  </span>
                </div>
              </div>

              {/* Prompt Box */}
              <div className="p-5 bg-gradient-to-r from-purple-50/50 to-indigo-50/50 rounded-xl border border-purple-100 space-y-2">
                <h4 className="font-bold text-slate-900 text-base leading-snug">{currentQuestion.question}</h4>
                {currentQuestion.contextHint && (
                  <p className="text-xs text-slate-500 italic">Hint: {currentQuestion.contextHint}</p>
                )}
              </div>

              {/* Recording Area */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
                <div className="relative aspect-video bg-slate-950 rounded-xl overflow-hidden border border-slate-800">
                  <video ref={asyncVideoRef} playsInline autoPlay muted className="w-full h-full object-cover" />
                  {isAsyncRecording && (
                    <span className="absolute top-2 left-2 bg-red-600 text-white text-[10px] px-2 py-0.5 rounded font-bold uppercase flex items-center gap-1">
                      <span className="w-1.5 h-1.5 rounded-full bg-white animate-ping" />
                      RECORDING VIDEO
                    </span>
                  )}
                </div>

                <div className="space-y-3">
                  <textarea
                    value={answerInput}
                    onChange={(e) => setAnswerInput(e.target.value)}
                    placeholder="Candidate live transcription or notes will reflect here..."
                    rows={6}
                    className="w-full text-xs p-3 bg-slate-50 border border-slate-300 rounded-xl text-slate-800 focus:outline-none focus:ring-1 focus:ring-[#6743ee]"
                  />

                  <div className="flex items-center justify-between">
                    {!isAsyncRecording ? (
                      <button
                        type="button"
                        onClick={handleStartAsyncRecording}
                        className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs"
                      >
                        <Video className="w-3.5 h-3.5" />
                        <span>Start Recording Video</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={handleStopAsyncRecordingAndSubmit}
                        className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Done &amp; Save Answer</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Step 4: Submission Confirmation */}
          {asyncStep === 'submitted' && (
            <div className="p-8 max-w-lg mx-auto text-center space-y-5">
              <div className="w-16 h-16 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto shadow-sm">
                <CheckCircle2 className="w-8 h-8" />
              </div>
              <div className="space-y-1">
                <h4 className="text-lg font-bold text-slate-900">Assessment Submitted Successfully!</h4>
                <p className="text-xs text-slate-500">
                  Thank you, {activeCandidate?.name}. Your video responses and technical answers have been submitted to the recruitment committee.
                </p>
              </div>

              <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs space-y-1 font-mono text-slate-700">
                <span className="text-[10px] text-slate-400 uppercase block font-sans">Confirmation Receipt Code</span>
                <span className="font-bold text-sm text-[#6743ee]">{asyncReceiptCode}</span>
              </div>

              <button
                type="button"
                onClick={() => setViewMode('recruiter_console')}
                className="px-6 py-2.5 bg-[#6743ee] hover:bg-[#5637d2] text-white rounded-xl text-xs font-bold transition-all shadow-md cursor-pointer"
              >
                Return to Recruiter Console
              </button>
            </div>
          )}
        </div>
      )}

      {/* =================================================================== */}
      {/* HACKERRANK / LEETCODE LIVE CODING ARENA + CANDIDATE RANKING         */}
      {/* =================================================================== */}
      {viewMode === 'coding_arena' && activeCandidate && (
        <div className="space-y-6">
          <LiveCodingArenaPortal
            key={activeCandidate.candidate_id}
            candidate={activeCandidate}
            brief={brief}
            companyId={companyId}
            customProblemsCount={companyProblemBank.filter((p) => p.isActive).length}
            onUpdateCandidateResume={onUpdateCandidateResume}
            onAttemptEvaluated={handleCodingAttemptMergedToAgent}
            onCompleteCodingArena={handleCodingArenaCompleted}
            onSpeakPrompt={(txt) => speakInterviewerPrompt(txt)}
            onAppendAudit={onAppendAudit}
          />
          <CodingLeaderboardPanel
            candidates={candidates}
            jobTitle={brief?.job_title}
            activeCandidateId={activeCandidate.candidate_id}
            onSelectCandidate={handleSelectCandidate}
          />
        </div>
      )}

      {/* =================================================================== */}
      {/* CUSTOM COMPANY PROBLEM BANK & HIDDEN EDGE-CASE TEST STUDIO           */}
      {/* =================================================================== */}
      {viewMode === 'problem_bank' && (
        <CompanyProblemBankPanel
          problems={companyProblemBank}
          brief={brief}
          companyId={companyId}
          isLoading={isLoadingProblemBank}
          canManageBank={userRole !== 'interviewer'}
          onSaveProblem={
            onSaveProblemBankItem ||
            (async () => {
              throw new Error('Problem Bank handler unavailable.');
            })
          }
          onDeleteProblem={onDeleteProblemBankItem || (async () => {})}
          onLaunchArenaWithProblem={() => setViewMode('coding_arena')}
        />
      )}

      {/* =================================================================== */}
      {/* INTERACTIVE SYSTEM DESIGN WHITEBOARD ROUND & SCALABILITY RANKING     */}
      {/* =================================================================== */}
      {viewMode === 'system_design_board' && activeCandidate && (
        <div className="space-y-6">
          <SystemDesignWhiteboardPortal
            key={activeCandidate.candidate_id}
            candidate={activeCandidate}
            brief={brief}
            onEvaluated={handleSystemDesignEvaluated}
            onSpeakPrompt={(txt) => speakInterviewerPrompt(txt)}
            onAppendAudit={onAppendAudit}
          />
          <CodingLeaderboardPanel
            candidates={candidates}
            jobTitle={brief?.job_title}
            activeCandidateId={activeCandidate.candidate_id}
            onSelectCandidate={handleSelectCandidate}
          />
        </div>
      )}

      {/* =================================================================== */}
      {/* 4TH ASSESSMENT FORMAT: PR REVIEW, DEBUGGING & AI-ASSISTED ROUND      */}
      {/* =================================================================== */}
      {viewMode === 'pr_review_lab' && activeCandidate && (
        <PrReviewDebugPortal
          key={activeCandidate.candidate_id}
          candidate={activeCandidate}
          brief={brief}
          onEvaluated={handlePrReviewEvaluated}
          onAppendAudit={onAppendAudit}
        />
      )}

      {/* =================================================================== */}
      {/* MULTI-HUMAN BLIND PANEL CONSENSUS & DISAGREEMENT RESOLVER           */}
      {/* =================================================================== */}
      {viewMode === 'panel_consensus' && activeCandidate && (
        <PanelConsensusPanel
          key={activeCandidate.candidate_id}
          candidate={activeCandidate}
          targetRole={brief?.job_title || activeCandidate.role}
          canLockDecision={userRole !== 'interviewer'}
          onSavePanelConsensus={onSavePanelConsensus}
          onAppendAudit={onAppendAudit}
        />
      )}

      {/* =================================================================== */}
      {/* RECRUITER CONSOLE: PRE-FLIGHT / LIVE ROOM / REPORT MODES            */}
      {/* =================================================================== */}
      {viewMode === 'recruiter_console' && (
        <>
          {/* LOBBY / PREPARATION */}
          {phase === 'lobby' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Left Column: Device Diagnostics & Feature Controls */}
              <div className="lg:col-span-7 bg-white rounded-2xl p-6 border border-slate-200 shadow-xs space-y-5">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <div>
                    <h3 className="font-bold text-slate-900 text-sm">
                      Pre-Flight Room Diagnostics &amp; Multi-Agent Setup
                    </h3>
                    <p className="text-xs text-slate-500">
                      Configure panel mode, sound audio spectrum, and calibrate video proctoring.
                    </p>
                  </div>
                  <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-semibold flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                    WebRTC Ready
                  </span>
                </div>

                {/* Video Preview Box */}
                <div className="relative aspect-video bg-slate-950 rounded-xl overflow-hidden border border-slate-800 flex items-center justify-center">
                  <video
                    ref={videoRef}
                    playsInline
                    autoPlay
                    muted
                    className={`w-full h-full object-cover ${!isCameraActive ? 'hidden' : ''}`}
                  />
                  <canvas ref={canvasRef} className="hidden" />

                  {!isCameraActive ? (
                    <div className="text-center p-6 text-slate-400 space-y-3">
                      <div className="w-12 h-12 rounded-full bg-slate-800 text-slate-400 flex items-center justify-center mx-auto">
                        <Camera className="w-6 h-6" />
                      </div>
                      <div>
                        <p className="text-xs font-semibold text-slate-200">Camera Stream Inactive</p>
                        <p className="text-[11px] text-slate-400 mt-0.5 max-w-sm mx-auto">
                          Click below to grant browser webcam &amp; microphone permission.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={startCameraStream}
                        className="px-4 py-2 bg-[#6743ee] hover:bg-[#5637d2] text-white text-xs font-bold rounded-xl shadow-xs transition-colors inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Camera className="w-3.5 h-3.5" />
                        <span>Enable Camera &amp; Mic</span>
                      </button>
                    </div>
                  ) : (
                    <div className="absolute top-3 left-3 bg-slate-900/80 backdrop-blur-xs text-white px-2.5 py-1 rounded-md text-[10px] font-bold tracking-wider uppercase flex items-center gap-1.5 border border-white/10">
                      <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
                      <span>720P STREAM READY</span>
                    </div>
                  )}
                </div>

                {/* Hardware Diagnostic Gauges & Feature 1 Audio Spectrum */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {/* Real-Time Audio Spectrum Visualizer */}
                  <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-1.5 text-xs">
                    <div className="flex items-center justify-between text-slate-600">
                      <span className="font-semibold flex items-center gap-1">
                        <Mic className="w-3.5 h-3.5 text-[#6743ee]" />
                        Spectrum Visualizer
                      </span>
                      <span className="text-[10px] font-mono text-slate-400">{micVolumeLevel}%</span>
                    </div>
                    {/* Live Dynamic Audio Bars */}
                    <div className="flex items-end gap-1 h-5 pt-1">
                      {audioSpectrum.map((val, idx) => (
                        <div
                          key={idx}
                          className="flex-1 rounded-t-sm transition-all duration-75"
                          style={{
                            height: `${Math.max(15, val)}%`,
                            backgroundColor: val > 65 ? '#ef4444' : val > 30 ? '#10b981' : '#6743ee',
                          }}
                        />
                      ))}
                    </div>
                  </div>

                  {/* Sound Output Chime */}
                  <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between text-xs">
                    <div>
                      <span className="font-semibold text-slate-700 block flex items-center gap-1">
                        <Headphones className="w-3.5 h-3.5 text-teal-600" />
                        Speaker Test
                      </span>
                      <span className="text-[10px] text-slate-400">Play tone chime</span>
                    </div>
                    <button
                      type="button"
                      onClick={handlePlaySoundChime}
                      className="px-2.5 py-1 bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-lg text-xs font-semibold cursor-pointer shadow-2xs"
                    >
                      Test Tone
                    </button>
                  </div>

                  {/* Network Ping */}
                  <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between text-xs">
                    <div>
                      <span className="font-semibold text-slate-700 block flex items-center gap-1">
                        <Radio className="w-3.5 h-3.5 text-emerald-600" />
                        WebRTC Ping
                      </span>
                      <span className="text-[10px] text-emerald-600 font-semibold">24ms Latency</span>
                    </div>
                    <span className="px-2 py-0.5 rounded bg-emerald-100/70 text-emerald-800 text-[10px] font-bold">
                      Stable
                    </span>
                  </div>
                </div>

                {/* Feature 1 & 2 Config: Adaptive Probing, Agentic Room Control & Interviewer Mode */}
                <div className="p-4 bg-purple-50/40 border border-purple-100 rounded-xl grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                  <div>
                    <span className="font-bold text-slate-900 block flex items-center gap-1">
                      <Sparkles className="w-3.5 h-3.5 text-[#6743ee]" />
                      Adaptive AI Probing (Gemini)
                    </span>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Analyzes each answer in real time to ask tailored follow-up probes targeting weak spots, edge cases, and resume claims.
                    </p>
                    <label className="flex items-center gap-2 mt-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={isAdaptiveProbingEnabled}
                        onChange={(e) => setIsAdaptiveProbingEnabled(e.target.checked)}
                        className="rounded text-[#6743ee] focus:ring-[#6743ee]"
                      />
                      <span className="font-semibold text-slate-700">Enable Live Adaptive Probes</span>
                    </label>
                  </div>

                  <div>
                    <span className="font-bold text-slate-900 block flex items-center gap-1">
                      <Bot className="w-3.5 h-3.5 text-[#6743ee]" />
                      Agentic Room Controller &amp; Live Rubric
                    </span>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Scores 4 rubric dimensions live and lets the Room Controller Agent switch panelists, modes, and recruiter probes.
                    </p>
                    <div className="flex items-center gap-2 mt-2">
                      <button
                        type="button"
                        onClick={() => setIsAgentAutopilot(true)}
                        className={`px-2.5 py-1 rounded-lg font-bold text-xs transition-colors cursor-pointer ${
                          isAgentAutopilot
                            ? 'bg-[#6743ee] text-white shadow-xs'
                            : 'bg-white border border-slate-200 text-slate-700'
                        }`}
                      >
                        Autopilot ON
                      </button>
                      <button
                        type="button"
                        onClick={() => setIsAgentAutopilot(false)}
                        className={`px-2.5 py-1 rounded-lg font-bold text-xs transition-colors cursor-pointer ${
                          !isAgentAutopilot
                            ? 'bg-[#6743ee] text-white shadow-xs'
                            : 'bg-white border border-slate-200 text-slate-700'
                        }`}
                      >
                        Co-Pilot Only
                      </button>
                    </div>
                  </div>

                  <div>
                    <span className="font-bold text-slate-900 block">Bi-Directional Backchanneling</span>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Enables natural conversational interjections (&ldquo;Mhm, right&rdquo;, &ldquo;Understood&rdquo;) during long pauses.
                    </p>
                    <label className="flex items-center gap-2 mt-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={isBackchannelingEnabled}
                        onChange={(e) => setIsBackchannelingEnabled(e.target.checked)}
                        className="rounded text-[#6743ee] focus:ring-[#6743ee]"
                      />
                      <span className="font-semibold text-slate-700">Enable Voice Backchanneling</span>
                    </label>
                  </div>

                  <div>
                    <span className="font-bold text-slate-900 block">Multi-Agent 3-Person Panel</span>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Toggle between Solo AI Interviewer or 3-agent committee (Sarah, Marcus, Elena).
                    </p>
                    <div className="flex items-center gap-2 mt-2">
                      <button
                        type="button"
                        onClick={() => setInterviewerMode('panel')}
                        className={`px-2.5 py-1 rounded-lg font-bold text-xs transition-colors cursor-pointer ${
                          interviewerMode === 'panel'
                            ? 'bg-[#6743ee] text-white shadow-xs'
                            : 'bg-white border border-slate-200 text-slate-700'
                        }`}
                      >
                        3-Agent Panel
                      </button>
                      <button
                        type="button"
                        onClick={() => setInterviewerMode('solo')}
                        className={`px-2.5 py-1 rounded-lg font-bold text-xs transition-colors cursor-pointer ${
                          interviewerMode === 'solo'
                            ? 'bg-[#6743ee] text-white shadow-xs'
                            : 'bg-white border border-slate-200 text-slate-700'
                        }`}
                      >
                        Solo AI
                      </button>
                    </div>
                  </div>
                </div>

                {/* Resume & GitHub Live Cross-Examination Queue Panel */}
                <CrossExamPanel
                  candidate={activeCandidate}
                  profileReport={activeProfileReport}
                  targetRole={brief?.job_title || activeCandidate?.role || 'Software Engineer'}
                  roundType={roundType}
                  currentQueue={questionPool}
                  idToken={idToken}
                  companyId={companyId}
                  onProfileInspected={handleProfileInspectedForCrossExam}
                  onInjectQuestions={handleInjectCrossExamQuestions}
                />
              </div>

              {/* Right Column: Multi-Agent Committee Roster & Launch */}
              <div className="lg:col-span-5 space-y-5">
                {/* Feature 2: 3-Agent Panel Committee Cards */}
                <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      Hiring Committee Panel (3 Agents)
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-purple-50 text-[#6743ee] font-bold text-[10px]">
                      Specialized Perspectives
                    </span>
                  </div>

                  <div className="space-y-2.5">
                    {AI_PANEL_INTERVIEWERS.map((panelist) => (
                      <div
                        key={panelist.id}
                        className="p-3 rounded-xl border border-slate-200 bg-slate-50/40 hover:bg-white transition-colors space-y-1.5"
                      >
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <div
                              className={`w-7 h-7 rounded-lg bg-gradient-to-tr ${panelist.avatarColor} text-white flex items-center justify-center font-bold text-xs shadow-xs`}
                            >
                              {panelist.name.split(' ').map((n) => n[0]).join('')}
                            </div>
                            <div>
                              <span className="font-bold text-slate-900 text-xs block">{panelist.name}</span>
                              <span className="text-[10px] text-slate-500">{panelist.role}</span>
                            </div>
                          </div>
                          <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded border ${panelist.badgeColor}`}>
                            {panelist.title.split(' ')[0]}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-600 italic pl-1 leading-snug">
                          &ldquo;{panelist.introQuote}&rdquo;
                        </p>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Round Type Selector & Launch CTA */}
                <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs space-y-3">
                  <h4 className="font-bold text-slate-900 text-xs uppercase tracking-wider">
                    Select Evaluation Format
                  </h4>

                  <div className="grid grid-cols-2 gap-2">
                    {[
                      { id: 'technical' as const, label: 'Technical Core', icon: Cpu },
                      { id: 'system_design' as const, label: 'System Design', icon: Layers },
                      { id: 'coding' as const, label: 'Coding Sandbox', icon: Code },
                      { id: 'behavioral' as const, label: 'Behavioral STAR', icon: UserCheck },
                    ].map((item) => {
                      const Icon = item.icon;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => setRoundType(item.id)}
                          className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                            roundType === item.id
                              ? 'border-[#6743ee] bg-purple-50/50 text-[#6743ee] font-bold'
                              : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                          }`}
                        >
                          <Icon className="w-4 h-4 mb-1" />
                          <span className="text-xs block">{item.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  {(!interviewQuota.allowed || interviewQuotaError) && (
                    <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-900 flex flex-wrap items-center justify-between gap-2 mt-2">
                      <span>
                        {interviewQuotaError ||
                          interviewQuota.reason ||
                          `Monthly AI interview quota reached (${interviewQuota.used}/${interviewQuota.limit}).`}
                      </span>
                      {onOpenBilling && (
                        <button
                          type="button"
                          onClick={onOpenBilling}
                          className="font-semibold text-rose-800 underline cursor-pointer shrink-0"
                        >
                          Manage Plan &amp; Limits
                        </button>
                      )}
                    </div>
                  )}

                  {roundType === 'coding' && (
                    <div className="space-y-2 mt-2">
                      <button
                        type="button"
                        onClick={() => setViewMode('coding_arena')}
                        className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition-all shadow-md flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <Code className="w-4 h-4" />
                        <span>Open Proctored Coding Arena (Adaptive Levels &amp; Ranking)</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setViewMode('problem_bank')}
                        className="w-full py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-200 rounded-xl text-xs font-semibold transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Lock className="w-3.5 h-3.5 text-[#6743ee]" />
                        <span>
                          Manage Custom Problem Bank &amp; Hidden Tests ({companyProblemBank.length})
                        </span>
                      </button>
                    </div>
                  )}

                  {roundType === 'system_design' && (
                    <button
                      type="button"
                      onClick={() => setViewMode('system_design_board')}
                      className="w-full py-3 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold transition-all shadow-md flex items-center justify-center gap-2 cursor-pointer mt-2"
                    >
                      <Layers className="w-4 h-4" />
                      <span>Open Interactive System Design Whiteboard (Scalability &amp; Trade-Offs)</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={handleStartInterview}
                    disabled={!interviewQuota.allowed}
                    className="w-full py-3 bg-[#6743ee] hover:bg-[#5637d2] disabled:bg-slate-300 disabled:cursor-not-allowed text-white rounded-xl text-xs font-bold transition-all shadow-md flex items-center justify-center gap-2 cursor-pointer mt-2"
                  >
                    <Play className="w-4 h-4 fill-white" />
                    <span>Launch Live Interactive Room</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setViewMode('practice_interview')}
                    className="w-full py-2.5 bg-purple-50 hover:bg-purple-100 text-[#6743ee] border border-purple-200/80 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-2 cursor-pointer mt-2"
                  >
                    <Mic className="w-3.5 h-3.5 text-[#6743ee]" />
                    <span>Try Voice-to-Text Practice Simulator First</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* IN PROGRESS: LIVE INTERACTIVE ROOM */}
          {phase === 'in_progress' && (
            <div className="space-y-5">
              {/* Header Bar */}
              <div className="bg-slate-900 text-white rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 shadow-md">
                <div className="flex items-center gap-3">
                  <span className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-rose-600/90 text-white text-xs font-black tracking-wider uppercase shadow-xs">
                    <span className="w-2 h-2 rounded-full bg-white animate-ping" />
                    <span>LIVE RECORDING</span>
                  </span>
                  <span className="font-mono text-sm font-bold text-slate-200 tracking-wider">
                    {formatTimer(sessionTimer)}
                  </span>
                  <span className="text-slate-400 text-xs hidden sm:inline">&bull;</span>
                  <span className="text-xs text-slate-300 hidden sm:inline font-medium">
                    {activeCandidate?.name} ({brief?.job_title || 'Software Engineer'})
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 text-xs">
                  {/* Feature 1 Backchannel Indicator */}
                  {activeBackchannelNote && (
                    <span className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 text-[10px] font-bold animate-pulse">
                      {activeBackchannelNote}
                    </span>
                  )}

                  {/* Toggle Private Interviewer Co-Pilot Side Rail */}
                  <button
                    type="button"
                    onClick={() => setIsCoPilotRailOpen((prev) => !prev)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold border cursor-pointer flex items-center gap-1.5 transition-colors ${
                      isCoPilotRailOpen
                        ? 'bg-indigo-500/30 text-indigo-100 border-indigo-400/50'
                        : 'bg-slate-800 text-slate-300 border-slate-700 hover:text-white'
                    }`}
                    title="Show or hide your private Interviewer Co-Pilot & Time-Pacing Coach rail"
                  >
                    <Lock className="w-3 h-3" />
                    <span>Co-Pilot Rail {isCoPilotRailOpen ? 'ON' : 'OFF'}</span>
                  </button>

                  {/* Toggle Agentic Room Controller Autopilot vs Co-Pilot */}
                  <button
                    type="button"
                    onClick={() => {
                      setIsAgentAutopilot((prev) => {
                        const next = !prev;
                        appendAgentControlLog(
                          'Human Recruiter',
                          next ? 'Enabled Agentic Room Autopilot' : 'Switched to Supervised Co-Pilot',
                          next
                            ? 'Room Controller Agent can now autonomously switch panelists and answer modes.'
                            : 'Room Controller Agent will propose actions for recruiter approval.',
                          'manual'
                        );
                        return next;
                      });
                    }}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold border cursor-pointer flex items-center gap-1 ${
                      isAgentAutopilot
                        ? 'bg-emerald-500/25 text-emerald-200 border-emerald-400/40'
                        : 'bg-slate-800 text-slate-300 border-slate-700'
                    }`}
                    title="Toggle autonomous Agentic Room Controller vs Co-Pilot advisory mode"
                  >
                    <Bot className="w-3 h-3" />
                    <span>Room Agent: {isAgentAutopilot ? 'AUTOPILOT' : 'CO-PILOT'}</span>
                  </button>

                  {/* Toggle Adaptive AI Probing */}
                  <button
                    type="button"
                    onClick={() => setIsAdaptiveProbingEnabled((prev) => !prev)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold border cursor-pointer flex items-center gap-1 ${
                      isAdaptiveProbingEnabled
                        ? 'bg-purple-500/25 text-purple-200 border-purple-400/40'
                        : 'bg-slate-800 text-slate-400 border-slate-700'
                    }`}
                    title="Toggle real-time Gemini follow-up probes after candidate answers"
                  >
                    <Sparkles className="w-3 h-3" />
                    <span>Adaptive AI: {isAdaptiveProbingEnabled ? 'ON' : 'OFF'}</span>
                  </button>

                  {/* Adaptive Live Interject Button */}
                  <button
                    type="button"
                    onClick={() => void handleInterviewerInterject()}
                    disabled={isGeneratingAdaptiveProbe}
                    className="px-2.5 py-1 bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-400/30 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-60 flex items-center gap-1"
                    title="Analyze live response & resume claims with Gemini to fire a tailored interjection probe"
                  >
                    <Zap className="w-3 h-3" />
                    <span>{isGeneratingAdaptiveProbe ? 'Generating Probe...' : 'AI Live Probe'}</span>
                  </button>

                  {/* Voice Playback Mute / Safe Visual Fallback Toggle */}
                  <button
                    type="button"
                    onClick={() => {
                      setIsVoiceAiEnabled((prev) => {
                        const next = !prev;
                        if (!next && window.speechSynthesis) {
                          window.speechSynthesis.cancel();
                          setIsAiSpeaking(false);
                          if (isPausedOnProbe) setVoicePlaybackState('muted_manual');
                        }
                        return next;
                      });
                    }}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold border cursor-pointer flex items-center gap-1 ${
                      isVoiceAiEnabled
                        ? 'bg-indigo-500/25 text-indigo-200 border-indigo-400/40'
                        : 'bg-slate-800 text-slate-300 border-slate-700'
                    }`}
                    title="Toggle browser Text-to-Speech voice playback (falls back cleanly to visual card when muted)"
                  >
                    {isVoiceAiEnabled ? <Volume2 className="w-3 h-3" /> : <VolumeX className="w-3 h-3" />}
                    <span>{isAiSpeaking ? 'TTS Speaking' : isVoiceAiEnabled ? 'Voice TTS: ON' : 'Visual Fallback'}</span>
                  </button>

                  {isRecordingSession && (
                    <span className="px-2.5 py-1 rounded-lg text-xs font-bold bg-rose-500/20 text-rose-200 border border-rose-400/40 flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse" />
                      <span>REC</span>
                    </span>
                  )}

                  {isPausedOnProbe && (
                    <span className="px-2.5 py-1 rounded-lg text-xs font-bold bg-amber-500/25 text-amber-200 border border-amber-400/40 flex items-center gap-1">
                      <Pause className="w-3 h-3" />
                      <span>Paused on Probe</span>
                    </span>
                  )}

                  {/* Finish Session */}
                  <button
                    type="button"
                    onClick={handleFinishInterview}
                    className="px-3 py-1 bg-rose-600 hover:bg-rose-700 text-white rounded-lg font-bold text-xs transition-colors cursor-pointer"
                  >
                    Finish Session
                  </button>
                </div>
              </div>

              {(adaptiveProbeError || fallbackSafetyNotice) && (
                <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900 flex items-center justify-between gap-3">
                  <span className="flex items-start gap-2">
                    <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <span>
                      <strong>Fallback Safety Agent Notice:</strong>{' '}
                      {fallbackSafetyNotice || adaptiveProbeError}
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setAdaptiveProbeError(null);
                      setFallbackSafetyNotice(null);
                    }}
                    className="font-bold text-amber-800 cursor-pointer shrink-0"
                  >
                    Dismiss
                  </button>
                </div>
              )}

              {roomAgentError && (
                <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900 flex items-center justify-between gap-3">
                  <span>
                    <strong>Live Rubric &amp; Room Controller Notice:</strong> {roomAgentError}
                  </span>
                  <button
                    type="button"
                    onClick={() => setRoomAgentError(null)}
                    className="font-bold text-amber-800 cursor-pointer shrink-0"
                  >
                    Dismiss
                  </button>
                </div>
              )}

              {/* Main Split Console + Dedicated Sticky Private Interviewer Co-Pilot Rail */}
              <div
                className={
                  isCoPilotRailOpen
                    ? 'grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_328px] gap-5 items-start'
                    : 'block'
                }
              >
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 min-w-0">
                {/* Left: Multi-Agent Panelist & Proctor (5 cols) */}
                <div className="lg:col-span-5 space-y-4">
                  {/* Active Panelist Card */}
                  <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs space-y-3">
                    <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                      <div className="flex items-center gap-2">
                        <div
                          className={`w-8 h-8 rounded-lg bg-gradient-to-tr ${activePanelist.avatarColor} text-white flex items-center justify-center font-bold text-xs shadow-xs`}
                        >
                          {activePanelist.name.split(' ').map((n) => n[0]).join('')}
                        </div>
                        <div>
                          <span className="font-bold text-slate-900 text-xs block">{activePanelist.name}</span>
                          <span className="text-[10px] text-slate-500">{activePanelist.title}</span>
                        </div>
                      </div>

                      {isGeneratingAdaptiveProbe ? (
                        <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-bold animate-pulse flex items-center gap-1">
                          <Sparkles className="w-3 h-3" />
                          <span>3 AI Agents Deliberating...</span>
                        </span>
                      ) : isAiSpeaking ? (
                        <span className="px-2 py-0.5 rounded-full bg-purple-100 text-[#6743ee] text-[10px] font-bold animate-pulse flex items-center gap-1">
                          <Volume2 className="w-3 h-3" />
                          <span>Asking Question...</span>
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-semibold">
                          Listening
                        </span>
                      )}
                    </div>

                    {/* Question Box */}
                    {currentQuestion && (
                      <div className="p-4 bg-gradient-to-br from-slate-900 to-indigo-950 text-white rounded-xl shadow-xs space-y-2">
                        <div className="flex items-center justify-between text-[11px] text-indigo-200 gap-2">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-semibold uppercase tracking-wider">
                              Question {currentQuestionIndex + 1} of {questionPool.length} &bull; {currentQuestion.category}
                            </span>
                            {currentQuestion.isAdaptiveAI && (
                              <span className="px-1.5 py-0.5 rounded bg-purple-500/30 border border-purple-300/40 text-purple-100 text-[9px] font-bold uppercase tracking-wider">
                                AI-Adapted Question
                              </span>
                            )}
                            {currentQuestion.isCrossExamination && currentQuestion.sourceLabel && (
                              <span className="px-1.5 py-0.5 rounded bg-amber-400/25 border border-amber-300/50 text-amber-100 text-[9px] font-bold uppercase tracking-wider">
                                Cross-Exam: {currentQuestion.sourceLabel}
                              </span>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => speakInterviewerPrompt(currentQuestion.question)}
                            className="p-1 hover:bg-white/20 rounded transition-colors shrink-0"
                            title="Repeat question aloud"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <p className="font-semibold text-sm leading-snug">{currentQuestion.question}</p>
                        {currentQuestion.sourceEvidence && (
                          <p className="text-[11px] text-amber-200/95 pt-1 border-t border-white/10">
                            Evidence Trigger: {currentQuestion.sourceEvidence}
                          </p>
                        )}
                        {currentQuestion.adaptiveRationale && (
                          <p className="text-[11px] text-purple-200/90 pt-1 border-t border-white/10">
                            Adaptive Focus: {currentQuestion.adaptiveRationale}
                          </p>
                        )}
                        {currentQuestion.contextHint && (
                          <p className="text-[11px] text-indigo-300/80 pt-1 border-t border-white/10 italic">
                            Hint: {currentQuestion.contextHint}
                          </p>
                        )}
                      </div>
                    )}

                    {/* Real-Time Adaptive AI Follow-Up Probe + Voice Playback, Notes Capture & Fallback Safety Agent Card */}
                    {(activeAdaptiveProbe || activeFollowUpPrompt) && (
                      <div className="p-3.5 bg-gradient-to-br from-purple-50 to-indigo-50/70 border border-purple-300 rounded-xl space-y-2.5 text-xs shadow-2xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="font-bold text-[#6743ee] flex items-center gap-1.5">
                            <Pause className="w-3.5 h-3.5 text-amber-600" />
                            <span>Paused Before Advancing &bull; Follow-Up Probe</span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold border flex items-center gap-1 ${
                                voicePlaybackState === 'speaking_probe'
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                  : voicePlaybackState === 'visual_fallback' || voicePlaybackState === 'muted_manual'
                                    ? 'bg-amber-50 text-amber-800 border-amber-200'
                                    : 'bg-white text-indigo-700 border-indigo-200'
                              }`}
                            >
                              {voicePlaybackState === 'speaking_probe' ? (
                                <>
                                  <Volume2 className="w-3 h-3 animate-pulse" />
                                  <span>Speaking Aloud</span>
                                </>
                              ) : voicePlaybackState === 'visual_fallback' ? (
                                <>
                                  <ShieldCheck className="w-3 h-3" />
                                  <span>Visual Fallback Active</span>
                                </>
                              ) : voicePlaybackState === 'muted_manual' ? (
                                <>
                                  <VolumeX className="w-3 h-3" />
                                  <span>Audio Muted (Safe Card)</span>
                                </>
                              ) : (
                                <>
                                  <Headphones className="w-3 h-3" />
                                  <span>Waiting for Candidate</span>
                                </>
                              )}
                            </span>
                            {activeAdaptiveProbe && (
                              <span className="px-2 py-0.5 rounded-full bg-white border border-purple-200 text-[#6743ee] text-[10px] font-bold uppercase tracking-wider">
                                {activeAdaptiveProbe.probeType.replace('_', ' ')}
                              </span>
                            )}
                          </div>
                        </div>

                        {voiceAgentPacket?.voicePlan.introBridge && (
                          <p className="text-[11px] italic text-indigo-700">
                            &ldquo;{voiceAgentPacket.voicePlan.introBridge}&rdquo;
                          </p>
                        )}

                        {activeAdaptiveProbe?.answerQualityFlag &&
                          activeAdaptiveProbe.answerQualityFlag !== 'solid' && (
                            <div className="px-2.5 py-1.5 rounded-lg bg-amber-50 border border-amber-300 text-amber-900 text-[11px] flex flex-wrap items-center gap-1.5">
                              <Zap className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                              <strong className="uppercase tracking-wide text-[10px]">
                                {activeAdaptiveProbe.answerQualityFlag.replace('_', ' ')} answer detected
                                {typeof activeAdaptiveProbe.vaguenessScore === 'number'
                                  ? ` (${activeAdaptiveProbe.vaguenessScore}% vagueness)`
                                  : ''}
                                :
                              </strong>
                              <span>
                                {activeAdaptiveProbe.vaguenessReason ||
                                  'Auto-triggered depth cross-examination before advancing.'}
                              </span>
                            </div>
                          )}

                        <p className="text-slate-900 font-semibold leading-snug text-[13px]">
                          {activeAdaptiveProbe?.followUpQuestion || activeFollowUpPrompt}
                        </p>

                        {/* Recruiter Rationale + Committee Deliberation */}
                        {activeAdaptiveProbe && (
                          <div className="p-2.5 bg-white/90 border border-purple-200/80 rounded-lg space-y-2 text-[11px]">
                            <div className="text-slate-700">
                              <strong className="text-slate-900">Recruiter Rationale ({activeAdaptiveProbe.targetSignal}):</strong>{' '}
                              {voiceAgentPacket?.capturedNote.recruiterRationaleNote || activeAdaptiveProbe.probeReason}
                            </div>
                            {activeAdaptiveProbe.detectedGaps.length > 0 && (
                              <ul className="list-disc list-inside text-amber-800 space-y-0.5">
                                {activeAdaptiveProbe.detectedGaps.map((gap, gIdx) => (
                                  <li key={gIdx}>{gap}</li>
                                ))}
                              </ul>
                            )}
                            {activeAdaptiveProbe.agentDeliberation &&
                              activeAdaptiveProbe.agentDeliberation.length > 0 && (
                                <div className="pt-1.5 border-t border-purple-100 space-y-1">
                                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#6743ee] block">
                                    Multi-Agent AI Deliberation ({activeAdaptiveProbe.agentDeliberation.length} Agents)
                                  </span>
                                  {activeAdaptiveProbe.agentDeliberation.map((ag, aIdx) => (
                                    <div key={aIdx} className="flex items-start gap-1.5 text-[10px] text-slate-600">
                                      <span
                                        className={`px-1.5 py-0.5 rounded font-bold shrink-0 uppercase ${
                                          ag.signal === 'concern'
                                            ? 'bg-rose-100 text-rose-700'
                                            : ag.signal === 'probe'
                                              ? 'bg-amber-100 text-amber-800'
                                              : 'bg-emerald-100 text-emerald-700'
                                        }`}
                                      >
                                        {ag.agentName}
                                      </span>
                                      <span className="leading-snug">{ag.finding}</span>
                                    </div>
                                  ))}
                                </div>
                              )}
                          </div>
                        )}

                        {/* Voice Playback, Notes Capture & Fallback Safety Agent Bar */}
                        <div className="p-2 bg-white/80 border border-indigo-200/70 rounded-lg space-y-1.5 text-[10px]">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-bold text-slate-800 flex items-center gap-1">
                              <Bot className="w-3 h-3 text-[#6743ee]" />
                              <span>Voice, Notes &amp; Safety Agent</span>
                            </span>
                            <div className="flex items-center gap-1.5">
                              {isAutoCaptureProbeNotes && (
                                <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 font-semibold">
                                  Note + Scratchpad Captured
                                </span>
                              )}
                              <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200 font-semibold">
                                {voiceAgentPacket?.safetyPlan.guardStatus === 'fallback_ready'
                                  ? 'Safe Caption Ready'
                                  : 'Hold-Gate Protected'}
                              </span>
                            </div>
                          </div>
                          <p className="text-slate-600 leading-snug">
                            {voiceAgentPacket?.safetyPlan.continuityNote ||
                              'Advancement paused cleanly while speaking prompt aloud and logging recruiter rationale.'}
                          </p>
                          {activeProbeSpokenCaption &&
                            (voicePlaybackState === 'visual_fallback' || voicePlaybackState === 'muted_manual') && (
                              <div className="p-1.5 bg-amber-50 border border-amber-200 rounded text-amber-900">
                                <strong>Visual Read-Along Prompt:</strong> {activeProbeSpokenCaption}
                              </div>
                            )}
                        </div>

                        {/* Playback Speed + Voice / Hold Controls */}
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                speakInterviewerPrompt(
                                  voiceAgentPacket?.voicePlan.spokenScript ||
                                    activeAdaptiveProbe?.followUpQuestion ||
                                    activeFollowUpPrompt ||
                                    '',
                                  voiceAgentPacket?.voicePlan.recommendedPitch || 1.0,
                                  voicePlaybackRate,
                                  true
                                )
                              }
                              className="text-[11px] font-semibold text-[#6743ee] hover:underline flex items-center gap-1 cursor-pointer"
                            >
                              <Volume2 className="w-3 h-3" />
                              <span>Speak / Replay Aloud</span>
                            </button>

                            {isAiSpeaking && (
                              <button
                                type="button"
                                onClick={() => {
                                  if (window.speechSynthesis) window.speechSynthesis.cancel();
                                  setIsAiSpeaking(false);
                                  setVoicePlaybackState('paused_waiting_answer');
                                }}
                                className="text-[11px] font-semibold text-rose-600 hover:underline cursor-pointer"
                              >
                                Stop Voice
                              </button>
                            )}

                            <select
                              value={voicePlaybackRate}
                              onChange={(e) => setVoicePlaybackRate(Number(e.target.value))}
                              aria-label="Voice playback speed"
                              className="text-[10px] bg-white border border-purple-200 rounded px-1.5 py-0.5 font-semibold text-slate-700"
                            >
                              <option value={0.9}>0.9x</option>
                              <option value={1.02}>1.0x</option>
                              <option value={1.15}>1.15x</option>
                            </select>
                          </div>

                          <button
                            type="button"
                            onClick={handleSkipQuestion}
                            className="text-[11px] font-semibold text-slate-700 hover:text-slate-950 bg-white border border-slate-200 px-2.5 py-1 rounded-lg cursor-pointer"
                          >
                            Resume &amp; Advance &rarr;
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Video Proctor & Anti-Cheat Feed */}
                  <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs space-y-3">
                    <div className="flex items-center justify-between text-xs">
                      <div className="flex items-center gap-1.5 font-bold text-slate-800">
                        <ShieldCheck className="w-4 h-4 text-emerald-600" />
                        <span>Proctor Integrity Stream</span>
                      </div>
                      <span className="text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                        Trust Index: {integrityReport.trustIndex}%
                      </span>
                    </div>

                    <div className="relative aspect-video bg-slate-950 rounded-xl overflow-hidden border border-slate-800">
                      <video ref={videoRef} playsInline autoPlay muted className="w-full h-full object-cover" />
                      <canvas ref={canvasRef} className="hidden" />

                      <div className="absolute top-2 left-2 flex items-center gap-1.5">
                        <span className="bg-red-600/90 text-white px-2 py-0.5 rounded text-[9px] font-black uppercase tracking-wider flex items-center gap-1">
                          <span className="w-1.5 h-1.5 rounded-full bg-white animate-ping" />
                          PROCTOR ACTIVE
                        </span>
                        <span className="bg-slate-900/80 text-emerald-300 px-2 py-0.5 rounded text-[9px] font-semibold border border-white/10">
                          Focus: Calibrated
                        </span>
                      </div>
                    </div>

                    {integrityEvents.length > 0 && (
                      <div className="p-2 bg-amber-50 border border-amber-200 rounded-lg text-[11px] text-amber-900 flex items-center justify-between">
                        <span className="flex items-center gap-1">
                          <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                          {integrityEvents.length} Integrity events logged
                        </span>
                        <button
                          type="button"
                          onClick={() => setShowIntegrityDrawer(true)}
                          className="font-bold underline text-amber-800 cursor-pointer"
                        >
                          View Log
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Live Auto-Captured Notes */}
                  <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs space-y-3">
                    <div className="flex items-center justify-between text-xs gap-2">
                      <div className="flex items-center gap-1.5 font-bold text-slate-800">
                        <FileText className="w-4 h-4 text-[#6743ee]" />
                        <span>Live Auto-Captured Notes</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setIsAutoCaptureProbeNotes((prev) => !prev)}
                          className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border cursor-pointer ${
                            isAutoCaptureProbeNotes
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-slate-100 text-slate-600 border-slate-200'
                          }`}
                          title="Automatically capture triggered probe rationales into Live Notes & Scratchpad"
                        >
                          {isAutoCaptureProbeNotes ? 'Auto-Capture ON' : 'Auto-Capture OFF'}
                        </button>
                        <span className="text-[10px] font-bold text-[#6743ee] bg-purple-50 px-2 py-0.5 rounded-full border border-purple-200">
                          {autoNotes.length} {autoNotes.length === 1 ? 'Note' : 'Notes'} Logged
                        </span>
                      </div>
                    </div>

                    {autoNotes.length === 0 ? (
                      <p className="text-[11px] text-slate-500 bg-slate-50 border border-slate-200/80 rounded-xl p-2.5 leading-relaxed">
                        Structured notes automatically capture key points, triggered probe rationales, code results, and fallback safety events as each turn progresses.
                      </p>
                    ) : (
                      <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                        {autoNotes.map((n, idx) => (
                          <div
                            key={n.id}
                            className="p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-[11px] space-y-1"
                          >
                            <div className="flex items-center justify-between">
                              <span className="font-bold text-slate-800">
                                Q{idx + 1} &bull; {n.questionCategory}
                              </span>
                              <span className="text-[10px] font-mono text-slate-500">
                                {n.timestamp} &bull; {n.scoreOutOf10}/10
                              </span>
                            </div>
                            <p className="text-slate-600 line-clamp-2">{n.keyPointsCaptured[0] || n.candidateSummary}</p>
                            {n.concernsOrFollowUps.length > 0 && (
                              <p className="text-amber-700 font-medium">
                                Follow-up: {n.concernsOrFollowUps[0]}
                              </p>
                            )}
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="space-y-1">
                      <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
                        Recruiter Quick Scratchpad (auto-synced with probe rationales &amp; final conclusion)
                      </label>
                      <textarea
                        value={recruiterScratchpad}
                        onChange={(e) => setRecruiterScratchpad(e.target.value)}
                        rows={2}
                        placeholder="Add optional observation or follow-up reminder..."
                        className="w-full text-[11px] p-2 bg-slate-50 border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:ring-1 focus:ring-[#6743ee]"
                      />
                    </div>
                  </div>
                </div>

                {/* Right: Candidate Response Console & Feature 3 Code Sandbox (7 cols) */}
                <div className="lg:col-span-7 bg-white rounded-2xl p-5 border border-slate-200 shadow-xs space-y-4 flex flex-col justify-between">
                  <div className="space-y-4">
                    {/* Mode Tabs: Voice, Text, and Code Sandbox */}
                    <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setAnswerMode('voice')}
                          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                            answerMode === 'voice'
                              ? 'bg-[#6743ee] text-white shadow-xs'
                              : 'bg-slate-100 text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          <Mic className="w-3.5 h-3.5" />
                          <span>Voice Speech-to-Text</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setAnswerMode('text')}
                          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                            answerMode === 'text'
                              ? 'bg-[#6743ee] text-white shadow-xs'
                              : 'bg-slate-100 text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          <FileText className="w-3.5 h-3.5" />
                          <span>Text Answer</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setAnswerMode('code')}
                          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                            answerMode === 'code'
                              ? 'bg-[#6743ee] text-white shadow-xs'
                              : 'bg-slate-100 text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          <Code className="w-3.5 h-3.5" />
                          <span>Code Sandbox &amp; REPL</span>
                        </button>
                      </div>

                      {wordsPerMinute > 0 && (
                        <span className="text-[11px] text-slate-500 font-medium">
                          Speech Cadence: <strong>{wordsPerMinute} WPM</strong>
                        </span>
                      )}
                    </div>

                    {/* Mode: Voice Speech Recognition */}
                    {answerMode === 'voice' && (
                      <div className="space-y-3">
                        <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between text-xs">
                          <div className="flex items-center gap-2">
                            {isListening ? (
                              <span className="w-2.5 h-2.5 rounded-full bg-red-500 animate-ping" />
                            ) : (
                              <span className="w-2.5 h-2.5 rounded-full bg-slate-400" />
                            )}
                            <span className="text-slate-700 font-medium">{speechStatus}</span>
                          </div>

                          <div className="flex items-center gap-2">
                            {!isListening ? (
                              <button
                                type="button"
                                onClick={handleStartListening}
                                className="px-3 py-1.5 bg-[#6743ee] hover:bg-[#5637d2] text-white rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer shadow-2xs"
                              >
                                <Mic className="w-3.5 h-3.5" />
                                <span>Start Speaking</span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={handleStopListening}
                                className="px-3 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer shadow-2xs"
                              >
                                <MicOff className="w-3.5 h-3.5" />
                                <span>Stop Speaking</span>
                              </button>
                            )}
                          </div>
                        </div>

                        <textarea
                          value={answerInput}
                          onChange={(e) => setAnswerInput(e.target.value)}
                          onPaste={handleAnswerPaste}
                          placeholder="Candidate answer transcribes here in real-time as you speak..."
                          rows={6}
                          className="w-full text-xs p-3 bg-slate-50/70 border border-slate-300 rounded-xl text-slate-800 focus:outline-none focus:ring-1 focus:ring-[#6743ee] font-sans leading-relaxed"
                        />
                      </div>
                    )}

                    {/* Mode: Text Editor */}
                    {answerMode === 'text' && (
                      <div className="space-y-2">
                        <div className="text-[11px] text-slate-500 flex justify-between">
                          <span>Structure your response using STAR: Situation, Task, Action, Result.</span>
                          <span>{answerInput.split(/\s+/).filter(Boolean).length} words</span>
                        </div>
                        <textarea
                          value={answerInput}
                          onChange={(e) => setAnswerInput(e.target.value)}
                          onPaste={handleAnswerPaste}
                          placeholder="Type candidate detailed response here..."
                          rows={7}
                          className="w-full text-xs p-3 bg-slate-50/70 border border-slate-300 rounded-xl text-slate-800 focus:outline-none focus:ring-1 focus:ring-[#6743ee] font-sans leading-relaxed"
                        />
                      </div>
                    )}

                    {/* Mode: Feature 3 Real Isolated JS/TS Code Sandbox & Code Verifier Agent */}
                    {answerMode === 'code' && (
                      <div className="space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-slate-700 font-mono">Runtime:</span>
                            <select
                              value={codeLanguage}
                              onChange={(e) => handleCodeLanguageSwitch(e.target.value)}
                              className="text-xs bg-slate-100 border border-slate-200 rounded-lg px-2 py-1 font-bold text-slate-800"
                            >
                              <option value="typescript">TypeScript (Real Node VM)</option>
                              <option value="javascript">JavaScript (Real Node VM)</option>
                              <option value="python">Python 3 (Non-VM Preview)</option>
                              <option value="sql">PostgreSQL / SQL</option>
                            </select>
                            {(codeLanguage === 'typescript' || codeLanguage === 'javascript') && (
                              <span className="px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-bold">
                                Live V8 Isolated Runner
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => void handleSynthesizeAgentEdgeTests()}
                              disabled={
                                isGeneratingEdgeTests ||
                                isExecutingSandbox ||
                                (codeLanguage !== 'typescript' && codeLanguage !== 'javascript')
                              }
                              className="px-2.5 py-1 bg-purple-50 hover:bg-purple-100 border border-purple-200 text-[#6743ee] rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                              title="Ask Agent to synthesize and immediately execute additional edge-case tests"
                            >
                              <Sparkles className={`w-3 h-3 ${isGeneratingEdgeTests ? 'animate-spin' : ''}`} />
                              <span>{isGeneratingEdgeTests ? 'Synthesizing...' : '+ AI Edge Tests'}</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => void handleRunSandbox()}
                              disabled={isExecutingSandbox}
                              className="px-3 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs disabled:opacity-50"
                            >
                              <Play className="w-3.5 h-3.5 fill-white" />
                              <span>{isExecutingSandbox ? 'Executing VM...' : 'Run & Agent Verify'}</span>
                            </button>
                          </div>
                        </div>

                        <textarea
                          value={codeContent}
                          onChange={(e) => setCodeContent(e.target.value)}
                          onPaste={handleAnswerPaste}
                          rows={9}
                          className="w-full text-xs p-3 bg-slate-950 text-emerald-400 font-mono rounded-xl border border-slate-800 focus:outline-none focus:ring-1 focus:ring-[#6743ee] leading-relaxed"
                        />

                        {/* Multi-Case Unit Test Suite & Real Pass/Fail Results */}
                        {(activeSandboxTests.length > 0 || sandboxResult) && (
                          <div className="rounded-xl border border-slate-200 bg-slate-50/70 overflow-hidden">
                            <div className="px-3 py-2 bg-slate-100/90 border-b border-slate-200 flex items-center justify-between text-[11px]">
                              <span className="font-bold text-slate-800 flex items-center gap-1.5">
                                <CheckCircle2 className="w-3.5 h-3.5 text-[#6743ee]" />
                                Multi-Case Unit Test Verifier ({activeSandboxTests.length} cases)
                              </span>
                              {sandboxResult && (
                                <span
                                  className={`px-2 py-0.5 rounded font-bold ${
                                    sandboxResult.success
                                      ? 'bg-emerald-100 text-emerald-800'
                                      : 'bg-rose-100 text-rose-800'
                                  }`}
                                >
                                  {sandboxResult.totalPassed}/{sandboxResult.totalTests} Passed &bull; {sandboxResult.executionTimeMs}ms
                                </span>
                              )}
                            </div>

                            <div className="divide-y divide-slate-200/80 max-h-48 overflow-y-auto">
                              {(sandboxResult?.testResults && sandboxResult.testResults.length > 0
                                ? sandboxResult.testResults
                                : activeSandboxTests.map((tc) => ({
                                    id: tc.id,
                                    description: tc.description,
                                    input: tc.input,
                                    expected: tc.expected,
                                    actual: 'Pending execution',
                                    passed: false,
                                    durationMs: undefined,
                                    isEdgeCase: tc.isEdgeCase,
                                  }))
                              ).map((tr, idx) => {
                                const hasRan = Boolean(sandboxResult);
                                return (
                                  <div
                                    key={tr.id || idx}
                                    className="px-3 py-2 text-[11px] flex items-start justify-between gap-2 bg-white"
                                  >
                                    <div className="space-y-0.5 min-w-0">
                                      <div className="flex items-center gap-1.5 flex-wrap">
                                        {hasRan ? (
                                          tr.passed ? (
                                            <span className="px-1.5 py-0.2 rounded bg-emerald-100 text-emerald-700 font-bold text-[10px]">
                                              PASS
                                            </span>
                                          ) : (
                                            <span className="px-1.5 py-0.2 rounded bg-rose-100 text-rose-700 font-bold text-[10px]">
                                              FAIL
                                            </span>
                                          )
                                        ) : (
                                          <span className="px-1.5 py-0.2 rounded bg-slate-100 text-slate-600 font-bold text-[10px]">
                                            READY
                                          </span>
                                        )}
                                        <span className="font-bold text-slate-800">
                                          {tr.description}
                                        </span>
                                        {tr.isEdgeCase && (
                                          <span className="px-1.5 py-0.2 rounded bg-amber-100 text-amber-800 font-bold text-[9px] uppercase">
                                            Edge Case
                                          </span>
                                        )}
                                      </div>
                                      <p className="text-[10px] text-slate-500 font-mono truncate">
                                        Input: {tr.input} | Expected: {tr.expected}
                                        {hasRan ? ` | Actual: ${tr.actual}` : ''}
                                      </p>
                                    </div>
                                    {typeof tr.durationMs === 'number' && tr.durationMs > 0 && (
                                      <span className="text-[10px] font-mono text-slate-500 shrink-0">
                                        {tr.durationMs}ms
                                      </span>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}

                        {/* Sandbox Execution Terminal */}
                        {sandboxResult && (
                          <div className="p-3 bg-slate-900 text-slate-200 rounded-xl text-xs space-y-2 font-mono border border-slate-800">
                            <div className="flex items-center justify-between border-b border-slate-800 pb-1">
                              <span className="font-bold text-slate-400 text-[10px] uppercase flex items-center gap-1">
                                <Terminal className="w-3 h-3 text-emerald-400" />
                                {sandboxResult.runtimeEngine || 'Node Isolated VM'} ({sandboxResult.executionTimeMs}ms &bull; {sandboxResult.memoryEstimateKb}KB)
                              </span>
                              <span
                                className={`px-1.5 py-0.2 rounded text-[10px] font-bold ${
                                  sandboxResult.success ? 'bg-emerald-500/20 text-emerald-300' : 'bg-rose-500/20 text-rose-300'
                                }`}
                              >
                                {sandboxResult.totalPassed} / {sandboxResult.totalTests} Passed
                              </span>
                            </div>
                            <pre className="text-[11px] leading-snug whitespace-pre-wrap text-slate-300 max-h-36 overflow-y-auto">
                              {sandboxResult.stdout}
                            </pre>
                          </div>
                        )}

                        {/* Autonomous Code Verifier Agent Panel */}
                        {codeVerifierReport && (
                          <div className="p-3.5 rounded-xl border border-purple-200 bg-purple-50/70 space-y-2.5 text-xs">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <Bot className="w-4 h-4 text-[#6743ee]" />
                                <span className="font-bold text-slate-900">
                                  Code Verifier Agent Verdict
                                </span>
                                <span className="px-1.5 py-0.5 rounded bg-white border border-purple-200 text-[#6743ee] text-[10px] font-bold">
                                  {codeVerifierReport.recommendedCodingScoreOutOf10}/10 Rubric
                                </span>
                              </div>
                              <div className="flex items-center gap-2 text-[10px] font-semibold text-slate-600">
                                <span>Time: {codeVerifierReport.estimatedTimeComplexity}</span>
                                <span>&bull;</span>
                                <span>Edge Coverage: {codeVerifierReport.edgeCaseCoverageScore}%</span>
                              </div>
                            </div>

                            {codeVerifierNotice && (
                              <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
                                {codeVerifierNotice}
                              </p>
                            )}

                            <p className="text-[11px] text-slate-800 font-medium">
                              {codeVerifierReport.failingDiagnosis}
                            </p>

                            <div className="flex flex-wrap items-center gap-2">
                              {codeVerifierReport.suggestedEdgeCaseTest && (
                                <button
                                  type="button"
                                  onClick={() => void handleInjectSuggestedEdgeTest()}
                                  disabled={isExecutingSandbox}
                                  className="px-2.5 py-1 rounded-lg bg-white hover:bg-purple-100 border border-purple-300 text-[#6743ee] text-[11px] font-bold cursor-pointer disabled:opacity-50"
                                >
                                  Inject &amp; Run Suggested Edge Case
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={handleFireCodeVerifierProbe}
                                className="px-2.5 py-1 rounded-lg bg-[#6743ee] hover:bg-[#5637d2] text-white text-[11px] font-bold cursor-pointer"
                              >
                                Pause, Speak &amp; Probe Finding
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Action Bar */}
                  <div className="pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleSkipQuestion}
                        disabled={isGeneratingAdaptiveProbe}
                        className="flex items-center gap-1 px-3 py-2 text-slate-500 hover:text-slate-800 text-xs font-semibold cursor-pointer disabled:opacity-50"
                      >
                        <FastForward className="w-3.5 h-3.5" />
                        <span>{activeAdaptiveProbe ? 'Skip Probe' : 'Skip Question'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => triggerBackchannel('affirm')}
                        className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold cursor-pointer"
                        title="Simulate interviewer affirming candidate's point"
                      >
                        Backchannel Voice
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => void handleSubmitAnswer()}
                      disabled={isGeneratingAdaptiveProbe || (!answerInput.trim() && !codeContent.trim())}
                      className="px-6 py-2.5 bg-[#6743ee] hover:bg-[#5637d2] text-white text-xs font-bold rounded-xl transition-all shadow-md flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                    >
                      {isGeneratingAdaptiveProbe ? (
                        <>
                          <Sparkles className="w-3.5 h-3.5 animate-spin" />
                          <span>Agents Scoring &amp; Deliberating...</span>
                        </>
                      ) : (
                        <>
                          <Send className="w-3.5 h-3.5" />
                          <span>
                            {activeAdaptiveProbe || activeFollowUpPrompt
                              ? 'Submit Probe Answer & Next'
                              : isAdaptiveProbingEnabled
                                ? 'Submit Answer (Adaptive AI)'
                                : 'Submit Answer & Next'}
                          </span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>

              {isCoPilotRailOpen && (
                <aside
                  aria-label="Private Interviewer Co-Pilot Side Rail"
                  className="xl:sticky xl:top-4 xl:max-h-[calc(100vh-2rem)] xl:overflow-y-auto"
                >
                  <InterviewerCoPilotRail
                    roundType={roundType}
                    sessionTimerSec={sessionTimer}
                    currentQuestionIndex={currentQuestionIndex}
                    currentQuestionCategory={currentQuestion?.category}
                    totalMinutesBudget={coPilotTotalMins}
                    onChangeTotalMinutesBudget={setCoPilotTotalMins}
                    competencyElapsedSec={competencyElapsedSec}
                    activeCompetencyId={activeCoPilotCompetencyId}
                    onSelectActiveCompetencyId={setActiveCompetencyId}
                    signalChecklist={signalChecklist}
                    onToggleSignal={(id) =>
                      setSignalChecklist((prev) =>
                        prev.map((s) => (s.id === id ? { ...s, checked: !s.checked } : s))
                      )
                    }
                    onAddCustomSignal={(label) =>
                      setSignalChecklist((prev) => [
                        ...prev,
                        { id: `sig-custom-${Date.now()}`, label, checked: false },
                      ])
                    }
                    flaggedMoments={flaggedMoments}
                    onFlagMoment={handleFlagMoment}
                    onRemoveFlaggedMoment={handleRemoveFlaggedMoment}
                    isHotkeysEnabled={phase === 'in_progress' && viewMode === 'recruiter_console'}
                  />
                </aside>
              )}
              </div>

              {/* REAL-TIME ANSWER SCORING & AGENTIC ROOM CONTROL COMMAND CENTER */}
              <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-purple-50 border border-purple-200 text-[#6743ee] flex items-center justify-center">
                      <Gauge className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="font-bold text-slate-900 text-sm">
                          Real-Time Answer Scoring &amp; Agentic Room Controller
                        </h3>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                            isAgentAutopilot
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-slate-100 text-slate-700 border-slate-200'
                          }`}
                        >
                          {isAgentAutopilot ? 'Autopilot Active' : 'Co-Pilot Mode'}
                        </span>
                        {isScoringRubricAgent && (
                          <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200 text-[10px] font-bold animate-pulse">
                            Scoring Live Answer...
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-500">
                        Live Gemini rubric calibration updating after each response with recruiter next-probe hints and autonomous panel control.
                      </p>
                    </div>
                  </div>

                  {latestRoomAgentResult && (
                    <div className="flex items-center gap-2.5">
                      <div className="text-right">
                        <span className="text-[10px] uppercase font-bold tracking-wider text-slate-400 block">
                          Turn Composite / Calibration
                        </span>
                        <span className="text-xs font-bold text-slate-900">
                          {latestRoomAgentResult.turnScores.turnComposite100}/100 &bull;{' '}
                          {latestRoomAgentResult.roomControl.calibrationConfidencePercent}% Confidence
                        </span>
                      </div>
                      <span
                        className={`px-2.5 py-1 rounded-lg text-xs font-bold border ${
                          latestRoomAgentResult.turnScores.barStatus === 'Exceeds Bar'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : latestRoomAgentResult.turnScores.barStatus === 'Below Bar'
                              ? 'bg-rose-50 text-rose-700 border-rose-200'
                              : 'bg-purple-50 text-[#6743ee] border-purple-200'
                        }`}
                      >
                        {latestRoomAgentResult.turnScores.barStatus}
                      </span>
                    </div>
                  )}
                </div>

                {/* Grid: 4 Live Rubric Meters + Agentic Room Controller + Recruiter Next-Probe Hints */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                  {/* Left 6 Cols: 4 Live Rubric Dimension Meters */}
                  <div className="lg:col-span-6 space-y-3">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-slate-800 uppercase tracking-wider text-[11px]">
                        Live Rubric Breakdown ({rubricTurnHistory.length}{' '}
                        {rubricTurnHistory.length === 1 ? 'Turn' : 'Turns'} Scored)
                      </span>
                      {runningRubricAverages && (
                        <span className="text-[11px] text-slate-500">
                          Showing latest score &amp; running session avg
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {(
                        [
                          {
                            key: 'technicalDepth',
                            label: 'Technical Depth',
                            data: latestRoomAgentResult?.turnScores.technicalDepth,
                            avg: runningRubricAverages?.technicalDepth,
                          },
                          {
                            key: 'systemDesign',
                            label: 'System Design',
                            data: latestRoomAgentResult?.turnScores.systemDesign,
                            avg: runningRubricAverages?.systemDesign,
                          },
                          {
                            key: 'communication',
                            label: 'Communication',
                            data: latestRoomAgentResult?.turnScores.communication,
                            avg: runningRubricAverages?.communication,
                          },
                          {
                            key: 'clarity',
                            label: 'Clarity',
                            data: latestRoomAgentResult?.turnScores.clarity,
                            avg: runningRubricAverages?.clarity,
                          },
                        ] as const
                      ).map((dim) => {
                        const scoreVal = dim.data?.score ?? 0;
                        const pct = Math.min(100, Math.max(0, scoreVal * 10));
                        const barColor =
                          scoreVal >= 8
                            ? 'bg-emerald-500'
                            : scoreVal >= 6.5
                              ? 'bg-[#6743ee]'
                              : scoreVal > 0
                                ? 'bg-amber-500'
                                : 'bg-slate-200';
                        return (
                          <div
                            key={dim.key}
                            className="p-3 rounded-xl border border-slate-200 bg-slate-50/60 space-y-2"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-bold text-slate-800">{dim.label}</span>
                              <div className="flex items-center gap-1.5 font-mono text-xs">
                                <span className="font-black text-slate-900">
                                  {dim.data ? `${dim.data.score.toFixed(1)}/10` : '--'}
                                </span>
                                {typeof dim.avg === 'number' && rubricTurnHistory.length > 1 && (
                                  <span className="text-[10px] text-slate-500">
                                    (avg {dim.avg.toFixed(1)})
                                  </span>
                                )}
                              </div>
                            </div>
                            <div className="w-full h-2 bg-slate-200 rounded-full overflow-hidden">
                              <div
                                className={`h-full rounded-full transition-all duration-500 ${barColor}`}
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                            <p className="text-[11px] text-slate-600 leading-snug min-h-[2rem]">
                              {dim.data?.evidence ||
                                'Waiting for candidate response to score this dimension.'}
                            </p>
                          </div>
                        );
                      })}
                    </div>

                    {/* Recruiter Suggested Next-Probe Hints */}
                    <div className="pt-2 space-y-2">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-slate-800 uppercase tracking-wider text-[11px] flex items-center gap-1.5">
                          <Target className="w-3.5 h-3.5 text-[#6743ee]" />
                          <span>Suggested Next-Probe Hints (For Human Recruiter)</span>
                        </span>
                        <span className="text-[10px] text-slate-500">
                          Click to fire live into the room
                        </span>
                      </div>

                      {!latestRoomAgentResult || latestRoomAgentResult.nextProbeHints.length === 0 ? (
                        <div className="p-3 rounded-xl border border-dashed border-slate-200 bg-slate-50/40 text-[11px] text-slate-500">
                          Tactical next-probe hints tailored to gaps in Technical Depth, System Design, Communication, or Clarity will appear here after the first submitted answer.
                        </div>
                      ) : (
                        <div className="space-y-2">
                          {latestRoomAgentResult.nextProbeHints.map((hint) => (
                            <div
                              key={hint.id}
                              className="p-3 rounded-xl border border-purple-200/80 bg-purple-50/35 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                            >
                              <div className="space-y-1">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span
                                    className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase ${
                                      hint.priority === 'high'
                                        ? 'bg-rose-100 text-rose-700'
                                        : 'bg-amber-100 text-amber-800'
                                    }`}
                                  >
                                    {hint.priority}
                                  </span>
                                  <span className="px-1.5 py-0.5 rounded bg-white border border-purple-200 text-[#6743ee] text-[9px] font-bold">
                                    {hint.targetDimension}
                                  </span>
                                  <span className="text-xs font-bold text-slate-900">{hint.title}</span>
                                </div>
                                <p className="text-[11px] text-slate-700 leading-snug">
                                  &ldquo;{hint.hintQuestion}&rdquo;
                                </p>
                              </div>

                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => handleFireRecruiterProbeHint(hint, true)}
                                  className="px-2.5 py-1.5 bg-[#6743ee] hover:bg-[#5637d2] text-white rounded-lg text-[11px] font-bold cursor-pointer flex items-center gap-1 shadow-2xs"
                                >
                                  <Zap className="w-3 h-3" />
                                  <span>Ask Probe</span>
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Right 6 Cols: Agentic Room Controller + Panelist Handoff + Action Log */}
                  <div className="lg:col-span-6 space-y-3 flex flex-col justify-between">
                    <div className="space-y-3">
                      {/* Controller Decision Card */}
                      <div className="p-4 rounded-xl border border-slate-200 bg-slate-900 text-white space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-purple-300 flex items-center gap-1.5">
                            <Bot className="w-3.5 h-3.5" />
                            <span>Agentic Room Controller Decision</span>
                          </span>
                          <span className="text-[10px] font-mono text-emerald-300">
                            {latestRoomAgentResult
                              ? `Action: ${latestRoomAgentResult.roomControl.controllerAction.replace(/_/g, ' ')}`
                              : 'Monitoring Turn 1'}
                          </span>
                        </div>

                        {latestRoomAgentResult ? (
                          <>
                            <p className="text-xs font-bold text-white">
                              {latestRoomAgentResult.roomControl.actionLabel}
                            </p>
                            <p className="text-[11px] text-slate-300 leading-snug">
                              {latestRoomAgentResult.roomControl.actionRationale}
                            </p>
                            <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-white/10 text-[11px]">
                              <span className="text-slate-300">
                                Next Lead:{' '}
                                <strong className="text-white uppercase">
                                  {latestRoomAgentResult.roomControl.recommendedPanelistId}
                                </strong>{' '}
                                &bull; Mode:{' '}
                                <strong className="text-white uppercase">
                                  {latestRoomAgentResult.roomControl.recommendedAnswerMode}
                                </strong>
                              </span>
                              {!isAgentAutopilot && (
                                <button
                                  type="button"
                                  onClick={handleExecuteRecommendedAgentAction}
                                  className="px-2.5 py-1 bg-[#6743ee] hover:bg-[#5637d2] text-white rounded-lg text-[11px] font-bold cursor-pointer"
                                >
                                  Execute Agent Action
                                </button>
                              )}
                            </div>
                          </>
                        ) : (
                          <p className="text-[11px] text-slate-300 leading-snug">
                            As each answer finishes, the Room Controller Agent evaluates rubric balance, assigns the best panelist, adjusts input mode (Voice / Code Sandbox), and steers probing depth.
                          </p>
                        )}
                      </div>

                      {/* 1-Click Panelist Mic Handoff */}
                      <div className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-bold text-slate-800 uppercase tracking-wider">
                            Active Panelist Mic Handoff
                          </span>
                          <span className="text-slate-500">
                            Lead: <strong className="text-slate-800">{activePanelist.name}</strong>
                          </span>
                        </div>
                        <div className="grid grid-cols-3 gap-2">
                          {AI_PANEL_INTERVIEWERS.map((p) => {
                            const isLead = activePanelist.id === p.id;
                            return (
                              <button
                                key={p.id}
                                type="button"
                                onClick={() => handleManualPanelistHandoff(p.id)}
                                className={`p-2 rounded-lg border text-left transition-all cursor-pointer ${
                                  isLead
                                    ? 'border-[#6743ee] bg-purple-50 text-[#6743ee] shadow-2xs'
                                    : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                                }`}
                              >
                                <span className="text-[11px] font-bold block truncate">{p.name}</span>
                                <span className="text-[9px] text-slate-500 block truncate">
                                  {p.role.split('&')[0]}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>

                    {/* Agentic Room Action Log */}
                    <div className="p-3 rounded-xl border border-slate-200 bg-slate-50/60 space-y-2">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-bold text-slate-800 uppercase tracking-wider">
                          Agentic Room Action Log
                        </span>
                        <span className="text-[10px] font-mono text-slate-500">
                          {agentControlLog.length} Events
                        </span>
                      </div>

                      <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                        {agentControlLog.map((item) => (
                          <div
                            key={item.id}
                            className="p-2 bg-white border border-slate-200 rounded-lg text-[11px] space-y-0.5"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-bold text-slate-900 flex items-center gap-1.5">
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase ${
                                    item.mode === 'autopilot'
                                      ? 'bg-emerald-100 text-emerald-700'
                                      : 'bg-purple-100 text-[#6743ee]'
                                  }`}
                                >
                                  {item.mode}
                                </span>
                                <span>{item.action}</span>
                              </span>
                              <span className="text-[10px] font-mono text-slate-400 shrink-0">
                                {item.timestamp}
                              </span>
                            </div>
                            <p className="text-[10px] text-slate-600 leading-snug">{item.rationale}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* COMPLETED REPORT MODE */}
          {phase === 'completed' && activeCandidate && (
            <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-sm space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-5">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-xl bg-emerald-100 text-emerald-800 flex items-center justify-center font-bold">
                    <Award className="w-6 h-6" />
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-bold text-slate-900 text-lg">
                        Interview Notes &amp; Final Conclusion Ready
                      </h3>
                      {feedbackSaved && (
                        <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                          Auto-Saved to Candidate Profile
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500">
                      {activeCandidate.name} &bull; {brief?.job_title || activeCandidate.role} &bull; Session Time: {formatTimer(sessionTimer)}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setPhase('lobby')}
                    className="px-3 py-2 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-xl text-xs font-semibold cursor-pointer"
                  >
                    Start Another Round
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      if (
                        activeCandidate &&
                        !comparedCandidateIds.includes(activeCandidate.candidate_id)
                      ) {
                        handleToggleCompareCandidate(activeCandidate.candidate_id);
                      }
                      setViewMode('compare_candidates');
                    }}
                    className="px-3 py-2 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <ArrowLeftRight className="w-3.5 h-3.5" />
                    <span>Compare Candidates</span>
                  </button>

                  {conclusionSummary && (
                    <>
                      <button
                        type="button"
                        onClick={handleCopyNotesMarkdown}
                        className="px-3 py-2 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                      >
                        {notesCopied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{notesCopied ? 'Copied Notes' : 'Copy Notes'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={handleDownloadNotesMarkdown}
                        className="px-3 py-2 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Download .md</span>
                      </button>
                    </>
                  )}

                  {history.length > 0 && (
                    <button
                      type="button"
                      disabled={isSynthesizingConclusion}
                      onClick={() =>
                        void runAIInterviewSynthesis(
                          history,
                          autoNotes,
                          autoSavedReportId || `fb-online-${Date.now()}`,
                          Math.max(1, Math.round(sessionTimer / 60))
                        )
                      }
                      className="px-3 py-2 bg-purple-50 hover:bg-purple-100 text-[#6743ee] border border-purple-200 rounded-xl text-xs font-bold flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
                    >
                      <Sparkles className={`w-3.5 h-3.5 ${isSynthesizingConclusion ? 'animate-spin' : ''}`} />
                      <span>{isSynthesizingConclusion ? 'Synthesizing...' : 'Regenerate AI Conclusion'}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setShowDecisionDossier(true)}
                    className="px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold shadow-xs transition-colors flex items-center gap-1.5 cursor-pointer"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>Open 1-Page Decision Dossier</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleSaveToCandidateRecord}
                    className="px-4 py-2 bg-[#6743ee] hover:bg-[#5637d2] text-white rounded-xl text-xs font-bold shadow-xs transition-colors flex items-center gap-1.5 cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>{feedbackSaved ? 'Synced to Portfolio' : 'Sync to Candidate Record'}</span>
                  </button>
                </div>
              </div>

              {conclusionError && (
                <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900 flex items-start justify-between gap-3">
                  <div>
                    <strong className="font-bold">Gemini AI Conclusion Notice:</strong> {conclusionError} Baseline auto-captured rubric notes &amp; conclusion are active below.
                  </div>
                  <button
                    type="button"
                    onClick={() => setConclusionError(null)}
                    className="text-amber-800 font-semibold shrink-0 cursor-pointer"
                  >
                    Dismiss
                  </button>
                </div>
              )}

              {/* Metric Overview Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                <div className="p-4 bg-purple-50/50 border border-purple-100 rounded-xl">
                  <span className="text-[10px] font-bold text-[#6743ee] uppercase tracking-wider block">
                    Composite Score
                  </span>
                  <div className="text-3xl font-extrabold text-[#6743ee] mt-1">
                    {conclusionSummary?.compositeScore ??
                      (history.length > 0
                        ? Math.round((history.reduce((acc, h) => acc + h.evaluation.score, 0) / history.length) * 10)
                        : activeCandidate.overall_score || 75)}%
                  </div>
                  <span className="text-[11px] text-slate-500 mt-0.5 block">{history.length} responses evaluated</span>
                </div>

                <div className="p-4 bg-emerald-50/50 border border-emerald-100 rounded-xl">
                  <span className="text-[10px] font-bold text-emerald-800 uppercase tracking-wider block">
                    Hiring Verdict
                  </span>
                  <div className="text-xl font-extrabold text-emerald-800 mt-1">
                    {conclusionSummary?.recommendedOutcome || 'Pending Calibration'}
                  </div>
                  <span className="text-[11px] text-emerald-600 mt-0.5 block">
                    {isSynthesizingConclusion
                      ? 'Refining with Gemini AI...'
                      : conclusionSummary?.engine || 'Baseline Rubric Verdict'}
                  </span>
                </div>

                <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl">
                  <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block">
                    Calibrated Level
                  </span>
                  <div className="text-base font-bold text-slate-900 mt-1">
                    {conclusionSummary?.calibratedLevel || 'Calibrating Track'}
                  </div>
                  <span className="text-[11px] text-slate-500 mt-0.5 block">
                    {getRoundDisplayLabel()}
                  </span>
                </div>

                <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl">
                  <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block">
                    Integrity Trust Score
                  </span>
                  <div className="text-base font-bold text-emerald-700 mt-1">
                    {integrityReport.trustIndex}% Verified
                  </div>
                  <span className="text-[11px] text-slate-500 mt-0.5 block">{integrityEvents.length} Integrity flags</span>
                </div>
              </div>

              {/* Candidate Evidence Packet & 30s Highlight Clips Strip */}
              <div className="p-4 bg-white border border-indigo-200 rounded-2xl flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-2xs">
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-slate-900 text-sm flex items-center gap-1.5">
                      <FileText className="w-4 h-4 text-indigo-700" />
                      <span>Candidate Evidence Packet &amp; Replay Clips</span>
                    </span>
                    <span className="text-[11px] text-slate-500">
                      Rubric scores + exact transcript quotes + code diff + system design snapshot
                    </span>
                  </div>
                  {(dossierClips.strongClips.length > 0 || dossierClips.weakClips.length > 0) && (
                    <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                      {dossierClips.strongClips.map((clip) => (
                        <button
                          key={clip.id}
                          type="button"
                          onClick={() => handlePlayReplayClip(clip)}
                          className={`px-2 py-1 rounded-lg text-[11px] font-semibold flex items-center gap-1 border cursor-pointer transition-colors ${
                            activeReplayClip?.id === clip.id
                              ? 'bg-emerald-600 text-white border-emerald-600'
                              : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border-emerald-200'
                          }`}
                        >
                          <Play className="w-2.5 h-2.5" />
                          <span className="tabular-nums">
                            {clip.label} ({formatClipTime(clip.startSec)})
                          </span>
                        </button>
                      ))}
                      {dossierClips.weakClips.map((clip) => (
                        <button
                          key={clip.id}
                          type="button"
                          onClick={() => handlePlayReplayClip(clip)}
                          className={`px-2 py-1 rounded-lg text-[11px] font-semibold flex items-center gap-1 border cursor-pointer transition-colors ${
                            activeReplayClip?.id === clip.id
                              ? 'bg-amber-600 text-white border-amber-600'
                              : 'bg-amber-50 hover:bg-amber-100 text-amber-900 border-amber-200'
                          }`}
                        >
                          <Play className="w-2.5 h-2.5" />
                          <span className="tabular-nums">
                            {clip.label} ({formatClipTime(clip.startSec)})
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setShowDecisionDossier(true)}
                  className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold shrink-0 cursor-pointer flex items-center gap-1.5 self-start lg:self-center"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>Open Shareable 1-Page Dossier</span>
                </button>
              </div>

              {/* Automated Final Interview Conclusion */}
              {conclusionSummary && (
                <div className="p-5 rounded-2xl bg-gradient-to-br from-purple-50/60 via-white to-indigo-50/50 border border-purple-200 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-purple-100 pb-3">
                    <div className="flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-[#6743ee]" />
                      <h4 className="font-bold text-slate-900 text-sm">
                        Automated Interview Conclusion
                      </h4>
                    </div>
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-purple-100 text-[#6743ee]">
                      {conclusionSummary.headlineVerdict}
                    </span>
                  </div>

                  <p className="text-xs sm:text-sm text-slate-800 leading-relaxed font-medium">
                    {conclusionSummary.finalConclusion}
                  </p>

                  <div className="p-3 bg-white/90 border border-slate-200 rounded-xl text-xs text-slate-700">
                    <strong className="text-slate-900">Decision Rationale:</strong> {conclusionSummary.decisionRationale}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                    <div className="p-3.5 bg-emerald-50/60 border border-emerald-200 rounded-xl space-y-2">
                      <h5 className="font-bold text-emerald-900 uppercase tracking-wider text-[11px]">
                        Key Strengths Evidenced
                      </h5>
                      <ul className="list-disc list-inside space-y-1 text-emerald-950">
                        {conclusionSummary.keyStrengths.map((s, idx) => (
                          <li key={idx}>{s}</li>
                        ))}
                      </ul>
                    </div>

                    <div className="p-3.5 bg-amber-50/60 border border-amber-200 rounded-xl space-y-2">
                      <h5 className="font-bold text-amber-900 uppercase tracking-wider text-[11px]">
                        Risks &amp; Probe Areas
                      </h5>
                      <ul className="list-disc list-inside space-y-1 text-amber-950">
                        {conclusionSummary.areasToProbeOrRisks.length > 0 ? (
                          conclusionSummary.areasToProbeOrRisks.map((r, idx) => (
                            <li key={idx}>{r}</li>
                          ))
                        ) : (
                          <li>No blocking risks surfaced in this round.</li>
                        )}
                      </ul>
                    </div>
                  </div>

                  <div className="p-3.5 bg-white border border-purple-200/80 rounded-xl space-y-1.5 text-xs">
                    <h5 className="font-bold text-[#6743ee] uppercase tracking-wider text-[11px]">
                      Recommended Next Steps
                    </h5>
                    <ol className="list-decimal list-inside space-y-1 text-slate-800">
                      {conclusionSummary.recommendedNextSteps.map((step, idx) => (
                        <li key={idx}>{step}</li>
                      ))}
                    </ol>
                  </div>

                  {conclusionSummary.agentDebriefs && conclusionSummary.agentDebriefs.length > 0 && (
                    <div className="space-y-2 pt-1">
                      <h5 className="font-bold text-slate-800 uppercase tracking-wider text-[11px] flex items-center gap-1.5">
                        <Users className="w-3.5 h-3.5 text-[#6743ee]" />
                        <span>AI Panel Committee Votes &amp; Agent Debriefs ({conclusionSummary.agentDebriefs.length} Agents)</span>
                      </h5>
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                        {conclusionSummary.agentDebriefs.map((ag, idx) => (
                          <div key={idx} className="p-3 bg-white border border-slate-200 rounded-xl space-y-1.5 text-xs">
                            <div className="flex items-center justify-between gap-1">
                              <div>
                                <span className="font-bold text-slate-900 block">{ag.agentName}</span>
                                <span className="text-[10px] text-slate-500">{ag.agentTitle}</span>
                              </div>
                              <span className="px-2 py-0.5 rounded-full bg-purple-100 text-[#6743ee] font-bold text-[10px] shrink-0">
                                {ag.vote} &bull; {ag.score}%
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-600 leading-relaxed">{ag.keyObservation}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Post-Interview Debrief Grid: Session Playback + One-Click Gmail Follow-Up */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                {/* Recorded Audio/Video Playback Card */}
                <div className="lg:col-span-5 p-4 bg-slate-900 text-white rounded-2xl border border-slate-800 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <PlayCircle className="w-4 h-4 text-purple-400" />
                      <h4 className="font-bold text-sm">Session Recording &amp; Replay</h4>
                    </div>
                    <span className="px-2 py-0.5 rounded-full bg-slate-800 border border-slate-700 text-[10px] font-mono text-slate-300">
                      {formatOffsetClock(recordedDurationSec || sessionTimer)}
                    </span>
                  </div>

                  {recordedSessionUrl ? (
                    <video
                      ref={playbackVideoRef}
                      src={recordedSessionUrl}
                      controls
                      className="w-full aspect-video rounded-xl bg-black border border-slate-800"
                    />
                  ) : (
                    <div className="w-full aspect-video rounded-xl bg-slate-950 border border-slate-800 flex flex-col items-center justify-center p-4 text-center space-y-1.5">
                      <Video className="w-7 h-7 text-slate-500" />
                      <span className="text-xs font-semibold text-slate-300">
                        Local Session Recording Unavailable
                      </span>
                      <span className="text-[11px] text-slate-500">
                        {recordingNotice || 'Start a live interview round to record replayable WebM playback.'}
                      </span>
                    </div>
                  )}

                  {activeReplayClip && (
                    <div className="px-3 py-2 rounded-lg bg-indigo-950/90 border border-indigo-500/50 flex items-center justify-between gap-2 text-[11px]">
                      <div className="min-w-0">
                        <span className="font-bold text-indigo-200 block truncate">
                          Playing 30s Clip: {activeReplayClip.label} ({formatClipTime(activeReplayClip.startSec)}–{formatClipTime(activeReplayClip.endSec)})
                        </span>
                        <span className="text-slate-300 italic truncate block">
                          &ldquo;{activeReplayClip.quote}&rdquo;
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          if (clipEndTimerRef.current) {
                            clearTimeout(clipEndTimerRef.current);
                            clipEndTimerRef.current = null;
                          }
                          playbackVideoRef.current?.pause();
                          setActiveReplayClip(null);
                        }}
                        className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-[10px] font-semibold shrink-0 cursor-pointer"
                      >
                        Stop
                      </button>
                    </div>
                  )}

                  {flaggedMoments.length > 0 && (
                    <div className="space-y-1.5 pt-1 border-t border-slate-800">
                      <span className="text-[10px] uppercase tracking-wider font-bold text-indigo-300 flex items-center justify-between">
                        <span>Live Flagged Moments Timeline ({flaggedMoments.length})</span>
                        <span className="text-slate-400 font-normal normal-case">
                          {signalChecklist.filter((s) => s.checked).length}/{signalChecklist.length} signals verified
                        </span>
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {[...flaggedMoments]
                          .sort((a, b) => a.offsetSec - b.offsetSec)
                          .map((flag) => {
                            const pinStyle =
                              flag.kind === 'strong'
                                ? 'bg-emerald-950/90 hover:bg-emerald-900 text-emerald-200 border-emerald-500/50'
                                : flag.kind === 'red_flag'
                                  ? 'bg-rose-950/90 hover:bg-rose-900 text-rose-200 border-rose-500/50'
                                  : 'bg-amber-950/90 hover:bg-amber-900 text-amber-200 border-amber-500/50';
                            return (
                              <button
                                key={flag.id}
                                type="button"
                                onClick={() =>
                                  handlePlayReplayClip({
                                    id: `clip-flag-${flag.id}`,
                                    kind: flag.kind === 'strong' ? 'strong' : 'weak',
                                    label: flag.label,
                                    questionIndex: flag.questionIndex,
                                    category: flag.competencyLabel,
                                    score: flag.kind === 'strong' ? 9.5 : flag.kind === 'red_flag' ? 3 : 5.5,
                                    startSec: Math.max(0, flag.offsetSec - 5),
                                    endSec: flag.offsetSec + 25,
                                    quote: `Flagged at ${formatOffsetClock(flag.offsetSec)} (${flag.competencyLabel})`,
                                    noteId: flag.noteId,
                                  })
                                }
                                className={`px-2 py-1 rounded-lg border text-[10px] font-semibold flex items-center gap-1 cursor-pointer transition-colors ${pinStyle}`}
                              >
                                <Play className="w-2.5 h-2.5 shrink-0" />
                                <span className="font-mono">{formatOffsetClock(flag.offsetSec)}</span>
                                <span className="truncate max-w-[140px]">{flag.label}</span>
                              </button>
                            );
                          })}
                      </div>
                    </div>
                  )}

                  {autoNotes.length > 0 && (
                    <div className="space-y-1.5">
                      <span className="text-[10px] uppercase tracking-wider font-bold text-slate-400 block">
                        Timestamped Q&amp;A Bookmarks (Click to Seek)
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {autoNotes.map((note, idx) => {
                          const offsetSec = note.recordingOffsetSec ?? 0;
                          const isSelectedNote = activeSeekNoteId === note.id;
                          return (
                            <button
                              key={note.id}
                              type="button"
                              onClick={() => handleJumpToNoteTimestamp(note)}
                              className={`px-2 py-1 rounded-lg text-[11px] font-mono font-semibold flex items-center gap-1 cursor-pointer transition-colors ${
                                isSelectedNote
                                  ? 'bg-[#6743ee] text-white'
                                  : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700'
                              }`}
                            >
                              <Play className="w-3 h-3" />
                              <span>
                                Q{idx + 1} @ {formatOffsetClock(offsetSec)}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>

                {/* One-Click Candidate Follow-Up Email & Gmail Dispatcher Agent Card */}
                <div className="lg:col-span-7 p-4 bg-white border border-purple-200 rounded-2xl shadow-2xs space-y-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                    <div className="flex items-center gap-2">
                      <Mail className="w-4 h-4 text-[#6743ee]" />
                      <div>
                        <h4 className="font-bold text-slate-900 text-sm">
                          One-Click Candidate Follow-Up Agent (Gmail)
                        </h4>
                        <span className="text-[11px] text-slate-500">
                          {followUpAgentPacket
                            ? `${followUpAgentPacket.engine} • ${followUpAgentPacket.suggestedNextStepTag}`
                            : 'Personalized pass invite or constructive feedback email'}
                        </span>
                      </div>
                    </div>

                    {canSendOutreach && (
                      <div className="flex items-center bg-slate-100 p-0.5 rounded-lg border border-slate-200 text-[11px]">
                        {(
                          [
                            { id: 'auto', label: 'Auto Verdict' },
                            { id: 'pass_invite', label: 'Pass Invite' },
                            { id: 'constructive_rejection', label: 'Constructive Close' },
                          ] as const
                        ).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => {
                              setFollowUpIntent(opt.id);
                              hasUserEditedEmailRef.current = false;
                              void handleGenerateFollowUpEmail(opt.id, conclusionSummary, true);
                            }}
                            className={`px-2 py-1 rounded font-bold cursor-pointer transition-colors ${
                              followUpIntent === opt.id
                                ? 'bg-white text-[#6743ee] shadow-2xs'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {!canSendOutreach ? (
                    <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-600 space-y-1.5">
                      <p className="font-semibold text-slate-800">
                        Interviewer Access Notice
                      </p>
                      <p>
                        You are signed in as an <strong>{userRole === 'interviewer' ? 'Interviewer' : 'Restricted Member'}</strong>. Your scorecard and notes are saved for the hiring panel, while candidate outcome emails and stage decisions are sent by Recruiters &amp; Admins.
                      </p>
                    </div>
                  ) : (
                    <>
                      {followUpEmailNotice && (
                        <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-xl text-[11px] text-amber-900 flex items-center justify-between gap-2">
                          <span>{followUpEmailNotice}</span>
                          <button
                            type="button"
                            onClick={() => setFollowUpEmailNotice(null)}
                            className="font-bold text-amber-800 shrink-0 cursor-pointer"
                          >
                            Dismiss
                          </button>
                        </div>
                      )}

                      {followUpEmailSentInfo && (
                        <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded-xl text-[11px] text-emerald-900 flex items-center justify-between gap-2">
                          <span className="flex items-center gap-1.5 font-semibold">
                            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                            <span>
                              Sent via Gmail to {followUpEmailSentInfo.to} at {followUpEmailSentInfo.sentAt} (ID:{' '}
                              {followUpEmailSentInfo.messageId})
                            </span>
                          </span>
                        </div>
                      )}

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div>
                          <label className="text-[10px] font-bold uppercase text-slate-500 block mb-1">
                            Candidate Recipient Email
                          </label>
                          <input
                            type="email"
                            value={followUpEmailTo}
                            onChange={(e) => setFollowUpEmailTo(e.target.value)}
                            placeholder="candidate@company.com"
                            className="w-full px-3 py-1.5 rounded-lg border border-slate-300 bg-slate-50 text-xs text-slate-800 focus:outline-none focus:border-[#6743ee]"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] font-bold uppercase text-slate-500 block mb-1">
                            Email Subject
                          </label>
                          <input
                            type="text"
                            value={followUpEmailSubject}
                            onChange={(e) => {
                              hasUserEditedEmailRef.current = true;
                              setFollowUpEmailSubject(e.target.value);
                            }}
                            placeholder="Interview Follow-Up & Next Steps"
                            className="w-full px-3 py-1.5 rounded-lg border border-slate-300 bg-slate-50 text-xs text-slate-800 focus:outline-none focus:border-[#6743ee]"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="text-[10px] font-bold uppercase text-slate-500 block mb-1">
                          Personalized Follow-Up Message
                        </label>
                        <textarea
                          rows={5}
                          value={followUpEmailBody}
                          onChange={(e) => {
                            hasUserEditedEmailRef.current = true;
                            setFollowUpEmailBody(e.target.value);
                          }}
                          className="w-full p-2.5 rounded-xl border border-slate-300 bg-white text-xs text-slate-800 leading-relaxed focus:outline-none focus:border-[#6743ee]"
                        />
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <button
                          type="button"
                          disabled={isDraftingFollowUpEmail}
                          onClick={() => {
                            hasUserEditedEmailRef.current = false;
                            void handleGenerateFollowUpEmail(followUpIntent, conclusionSummary, true);
                          }}
                          className="px-3 py-1.5 bg-purple-50 hover:bg-purple-100 text-[#6743ee] border border-purple-200 rounded-xl text-xs font-bold flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
                        >
                          <Sparkles className={`w-3.5 h-3.5 ${isDraftingFollowUpEmail ? 'animate-spin' : ''}`} />
                          <span>
                            {isDraftingFollowUpEmail ? 'Agent Drafting...' : 'Regenerate Agent Draft'}
                          </span>
                        </button>

                        <button
                          type="button"
                          disabled={isSendingFollowUpGmail || !followUpEmailBody.trim()}
                          onClick={() => void handleSendConclusionEmailViaGmail()}
                          className="px-4 py-2 bg-[#6743ee] hover:bg-[#5637d2] text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-xs disabled:opacity-60 cursor-pointer"
                        >
                          <Send className="w-3.5 h-3.5" />
                          <span>
                            {isSendingFollowUpGmail
                              ? 'Sending via Gmail...'
                              : gmailAccessToken
                                ? 'One-Click Send via Gmail'
                                : 'Connect Gmail & Send'}
                          </span>
                        </button>
                      </div>
                    </>
                  )}
                </div>
              </div>

              {/* Structured Auto-Generated Interview Notes */}
              {autoNotes.length > 0 && (
                <div className="space-y-3">
                  <h4 className="font-bold text-slate-900 text-sm flex items-center gap-2">
                    <FileText className="w-4 h-4 text-[#6743ee]" />
                    <span>Auto-Generated Interview Notes ({autoNotes.length} Topics)</span>
                  </h4>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {autoNotes.map((note, idx) => {
                      const offsetSec = note.recordingOffsetSec ?? 0;
                      const isSelectedNote = activeSeekNoteId === note.id;
                      return (
                        <div
                          key={note.id}
                          className={`p-4 border rounded-xl space-y-2 text-xs transition-colors ${
                            isSelectedNote
                              ? 'bg-purple-50/70 border-[#6743ee]'
                              : 'bg-slate-50 border-slate-200'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-slate-900">
                              Q{idx + 1} ({note.questionCategory})
                            </span>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleJumpToNoteTimestamp(note)}
                                className="px-2 py-0.5 rounded-full font-bold bg-indigo-100 hover:bg-indigo-200 text-indigo-800 text-[11px] flex items-center gap-1 cursor-pointer"
                                title="Jump session video playback directly to this timestamp"
                              >
                                <Play className="w-2.5 h-2.5" />
                                <span>{formatOffsetClock(offsetSec)}</span>
                              </button>
                              <span className="px-2 py-0.5 rounded-full font-bold bg-purple-100 text-[#6743ee] text-[11px]">
                                {note.scoreOutOf10}/10
                              </span>
                            </div>
                          </div>
                          <p className="text-[11px] font-semibold text-slate-700">{note.questionText}</p>
                          <p className="text-[11px] text-slate-600 bg-white p-2 rounded-lg border border-slate-200/80">
                            {note.candidateSummary}
                          </p>
                          {note.keyPointsCaptured.length > 0 && (
                            <ul className="list-disc list-inside text-[11px] text-emerald-900 space-y-0.5">
                              {note.keyPointsCaptured.map((kp, kIdx) => (
                                <li key={kIdx}>{kp}</li>
                              ))}
                            </ul>
                          )}
                          {note.concernsOrFollowUps.length > 0 && (
                            <ul className="list-disc list-inside text-[11px] text-amber-800 space-y-0.5">
                              {note.concernsOrFollowUps.map((cf, cIdx) => (
                                <li key={cIdx}>Probe: {cf}</li>
                              ))}
                            </ul>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Evaluated Questions History */}
              <div className="space-y-4 pt-2">
                <h4 className="font-bold text-slate-900 text-sm">
                  Session Transcripts &amp; Panelist Consensus ({history.length})
                </h4>

                <div className="space-y-3">
                  {history.map((h, i) => (
                    <div key={i} className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-2 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-slate-900">
                          Q{i + 1} ({h.question.category}): {h.question.question}
                        </span>
                        <span className="px-2 py-0.5 rounded-full font-bold bg-purple-100 text-[#6743ee]">
                          Score: {h.evaluation.score}/10
                        </span>
                      </div>

                      <p className="p-3 bg-white border border-slate-200 rounded-lg text-slate-700 leading-relaxed font-sans whitespace-pre-wrap">
                        <strong className="text-slate-900">Candidate Response:</strong> {h.answer}
                      </p>

                      <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded-lg text-emerald-900">
                        <strong className="font-semibold">Panel Feedback:</strong> {h.evaluation.feedback}
                        {h.evaluation.interviewerReaction && (
                          <div className="mt-1 text-[11px] text-emerald-800 font-medium">
                            {h.evaluation.interviewerReaction}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {/* =================================================================== */}
      {/* FEATURE 5: ENVIRONMENTAL INTEGRITY & ANTI-CHEAT DRAWER              */}
      {/* =================================================================== */}
      {showIntegrityDrawer && (
        <div className="fixed inset-0 z-50 flex items-center justify-end bg-slate-900/50 backdrop-blur-xs">
          <div className="bg-white h-full max-w-lg w-full p-6 shadow-2xl overflow-y-auto space-y-5 border-l border-slate-200">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-emerald-600" />
                <h3 className="font-bold text-slate-900 text-base">Environmental Integrity Audit</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowIntegrityDrawer(false)}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Trust Index Score Card */}
            <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl flex items-center justify-between">
              <div>
                <span className="text-[10px] font-bold uppercase text-emerald-800 block">Candidate Trust Index</span>
                <span className="text-2xl font-black text-emerald-800">{integrityReport.trustIndex}%</span>
                <span className="text-xs text-emerald-700 block mt-0.5">{integrityReport.status}</span>
              </div>
              <ShieldCheck className="w-10 h-10 text-emerald-600 opacity-80" />
            </div>

            {/* Integrity Stats */}
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl">
                <span className="text-slate-400 text-[10px] block">Tab Switches</span>
                <span className="font-bold text-slate-800 text-sm">{integrityReport.stats.tabSwitches} Events</span>
              </div>
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl">
                <span className="text-slate-400 text-[10px] block">External Pastes</span>
                <span className="font-bold text-slate-800 text-sm">{integrityReport.stats.pasteCount} Pastes</span>
              </div>
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl">
                <span className="text-slate-400 text-[10px] block">Acoustic Spikes</span>
                <span className="font-bold text-slate-800 text-sm">{integrityReport.stats.acousticSpikes} Spikes</span>
              </div>
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl">
                <span className="text-slate-400 text-[10px] block">Typing Cadence</span>
                <span className="font-bold text-slate-800 text-sm">{integrityReport.stats.humanTypingCadenceScore}% Human</span>
              </div>
            </div>

            {/* Timestamped Event Audit Trail */}
            <div className="space-y-2">
              <span className="font-bold text-slate-900 text-xs block">Chronological Integrity Event Log:</span>
              {integrityEvents.length === 0 ? (
                <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl text-center text-xs text-slate-500">
                  No anomalous events recorded. Candidate has maintained active focus and natural typing rhythm.
                </div>
              ) : (
                <div className="space-y-2 max-h-60 overflow-y-auto">
                  {integrityEvents.map((evt) => (
                    <div key={evt.id} className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs space-y-0.5">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-slate-800 capitalize">{evt.type.replace('_', ' ')}</span>
                        <span className="text-[10px] text-slate-400 font-mono">{evt.timestamp}</span>
                      </div>
                      <p className="text-[11px] text-slate-600">{evt.details}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="pt-2 border-t border-slate-100 flex justify-end">
              <button
                type="button"
                onClick={() => setShowIntegrityDrawer(false)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold rounded-xl cursor-pointer"
              >
                Close Audit
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* MODAL: SHARE REAL CANDIDATE GUEST PORTAL ACCESS LINK                */}
      {/* =================================================================== */}
      {showInviteModal && activeCandidate && (() => {
        const displayInvite =
          activeGeneratedInvite && activeGeneratedInvite.candidateId === activeCandidate.candidate_id
            ? activeGeneratedInvite
            : guestInvites.find(
                (g) => g.candidateId === activeCandidate.candidate_id && g.status === 'active'
              ) || null;

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
            <div className="bg-white rounded-2xl max-w-xl w-full p-6 shadow-2xl space-y-5 border border-slate-200 max-h-[90vh] overflow-y-auto">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2">
                  <Lock className="w-5 h-5 text-[#6743ee]" />
                  <div>
                    <h3 className="font-bold text-slate-900 text-base">
                      Real Candidate Guest Interview Portal Link
                    </h3>
                    <span className="text-[11px] text-slate-500">
                      Powered by Guest Architect, Conductor &amp; PostgreSQL Evaluator Agents
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowInviteModal(false)}
                  className="p-1 text-slate-400 hover:text-slate-600 rounded-lg cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <p className="text-xs text-slate-600 leading-relaxed">
                Generate a live, locked-down assessment route for{' '}
                <strong>{activeCandidate.name}</strong>. Opening this URL launches a dedicated
                candidate-only interview room (zero recruiter controls) and sends submitted
                answers, AI notes, and integrity telemetry straight into your PostgreSQL dashboard.
              </p>

              {guestLinkError && (
                <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900">
                  {guestLinkError}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 p-3 bg-purple-50/50 border border-purple-200/80 rounded-xl text-xs">
                <div>
                  <span className="font-bold text-slate-900 block">
                    {activeCandidate.name} &bull; {brief?.job_title || activeCandidate.role}
                  </span>
                  <span className="text-[11px] text-slate-500">
                    Round: <strong className="uppercase">{roundType}</strong> &bull;{' '}
                    {idToken
                      ? 'PostgreSQL Auto-Sync Enabled'
                      : 'Session Sync Enabled (Sign in for permanent DB sync)'}
                  </span>
                </div>

                <button
                  type="button"
                  disabled={isGeneratingGuestLink}
                  onClick={() => void handleGenerateGuestInviteLink()}
                  className="px-3.5 py-2 bg-[#6743ee] hover:bg-[#5637d2] text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-xs disabled:opacity-60 cursor-pointer"
                >
                  <Sparkles className={`w-3.5 h-3.5 ${isGeneratingGuestLink ? 'animate-spin' : ''}`} />
                  <span>
                    {isGeneratingGuestLink
                      ? 'Agent Building Packet...'
                      : displayInvite
                        ? 'Regenerate New Link'
                        : 'Generate Live Guest Link'}
                  </span>
                </button>
              </div>

              {displayInvite && (
                <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold uppercase text-slate-500">
                      Live Working Guest Portal URL (48h One-Time Access)
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold uppercase">
                      {displayInvite.status}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      readOnly
                      value={displayInvite.portalUrl}
                      className="w-full text-xs bg-white border border-slate-300 rounded-lg px-3 py-2 font-mono text-slate-800"
                    />
                    <button
                      type="button"
                      onClick={handleCopyInviteLink}
                      className="px-3 py-2 bg-[#6743ee] hover:bg-[#5637d2] text-white rounded-lg text-xs font-bold flex items-center gap-1 shrink-0 cursor-pointer"
                    >
                      {linkCopied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{linkCopied ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>

                  {activeInviteBrief && (
                    <p className="text-[11px] text-slate-600 bg-white border border-slate-200 rounded-lg p-2.5 italic">
                      <strong>Agent Opening Brief:</strong> &ldquo;{activeInviteBrief}&rdquo;
                    </p>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <a
                      href={displayInvite.portalUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-bold inline-flex items-center gap-1.5"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Open Locked Candidate Portal (New Tab)</span>
                    </a>
                    <span className="text-[10px] text-slate-500">
                      Expires {new Date(displayInvite.expiresAt).toLocaleString()}
                    </span>
                  </div>
                </div>
              )}

              {guestInvites.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-slate-800">Recent Guest Portal Links</span>
                    <button
                      type="button"
                      onClick={() => void refreshGuestInvites()}
                      className="text-[11px] font-bold text-[#6743ee] hover:underline cursor-pointer"
                    >
                      Refresh Status
                    </button>
                  </div>
                  <div className="space-y-1.5 max-h-40 overflow-y-auto">
                    {guestInvites.slice(0, 6).map((inv) => (
                      <div
                        key={inv.token}
                        className="p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-[11px] flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <span className="font-bold text-slate-900 block truncate">
                            {inv.candidateName} ({inv.roundType})
                          </span>
                          <span className="text-[10px] text-slate-500 font-mono truncate block">
                            {inv.portalUrl}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {inv.status === 'completed' ? (
                            <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold text-[10px]">
                              {inv.recommendedOutcome} ({inv.compositeScore}%) &bull; Trust {inv.integrityTrustIndex}%
                            </span>
                          ) : (
                            <a
                              href={inv.portalUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="px-2 py-1 rounded bg-white border border-slate-300 text-slate-700 font-semibold hover:bg-slate-100"
                            >
                              Open
                            </a>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex justify-end pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowInviteModal(false)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold rounded-xl cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* =================================================================== */}
      {/* MODAL: ZOOM & ONLINE INTERVIEW SCHEDULER                            */}
      {/* =================================================================== */}
      {showSchedulerModal && activeCandidate && (
        <InterviewSchedulerModal
          isOpen={showSchedulerModal}
          onClose={() => setShowSchedulerModal(false)}
          candidate={activeCandidate}
          candidatesList={candidates}
          onSelectCandidate={(cand) => handleSelectCandidate(cand.candidate_id)}
          brief={brief || null}
          onConfirmSchedule={(scheduled) => {
            if (onConfirmSchedule) {
              onConfirmSchedule(scheduled);
            }
          }}
        />
      )}
      {/* =================================================================== */}
      {/* MODAL: 1-PAGE HIRING MANAGER DECISION DOSSIER                       */}
      {/* =================================================================== */}
      {showDecisionDossier && activeCandidate && (
        <DecisionDossierModal
          isOpen={showDecisionDossier}
          onClose={() => setShowDecisionDossier(false)}
          candidate={activeCandidate}
          targetRole={brief?.job_title || activeCandidate.role || 'Engineering Role'}
          roundLabel={getRoundDisplayLabel()}
          history={history}
          autoNotes={autoNotes}
          conclusionSummary={conclusionSummary}
          integrityTrustIndex={integrityReport.trustIndex}
          integrityEventsCount={integrityEvents.length}
          recordedDurationSec={recordedDurationSec || sessionTimer}
          hasRecordedVideo={Boolean(recordedSessionUrl)}
          onPlayReplayClip={handlePlayReplayClip}
          activeClipId={activeReplayClip?.id || null}
          onSaveConsistencyReport={onSaveConsistencyReport}
          onAppendAudit={onAppendAudit}
          flaggedMoments={flaggedMoments}
        />
      )}
    </div>
  );
};
