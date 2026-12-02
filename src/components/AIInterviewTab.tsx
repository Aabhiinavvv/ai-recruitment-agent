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
} from 'lucide-react';
import {
  AutoInterviewNoteItem,
  Candidate,
  GuestInviteSummary,
  HiringBrief,
  InterviewConclusionSummary,
  InterviewRoundFeedback,
  ScheduledInterview,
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
import { PracticeInterviewMode } from './PracticeInterviewMode';
import { InterviewSchedulerModal } from './InterviewSchedulerModal';
import { formatTime12h, getFormatDisplayLabel } from '../services/interviewSchedulerService';

interface AIInterviewTabProps {
  brief?: HiringBrief | null;
  candidates?: Candidate[];
  selectedCandidateId?: string | null;
  onSelectCandidateId?: (id: string) => void;
  onSaveFeedback?: (candidateId: string, feedback: InterviewRoundFeedback) => void;
  onAppendAudit?: (actor: string, action: string, subject: string) => void;
  resumeReadinessScore?: number;
  scheduledInterviews?: ScheduledInterview[];
  activeScheduledSessionId?: string | null;
  onConfirmSchedule?: (scheduled: ScheduledInterview) => void;
  isSystemAutopilot?: boolean;
  sharedGuestInvites?: GuestInviteSummary[];
  onRegisterGuestInvite?: (invite: GuestInviteSummary) => void;
}

type InterviewPhase = 'lobby' | 'in_progress' | 'completed';
type RoundTypeOption = 'technical' | 'system_design' | 'coding' | 'behavioral';
type InterviewerMode = 'solo' | 'panel';
type ViewMode = 'recruiter_console' | 'async_candidate_portal' | 'practice_interview';

export const AIInterviewTab: React.FC<AIInterviewTabProps> = ({
  brief,
  candidates = [],
  selectedCandidateId,
  onSelectCandidateId,
  onSaveFeedback,
  onAppendAudit,
  resumeReadinessScore = 85,
  scheduledInterviews = [],
  activeScheduledSessionId,
  onConfirmSchedule,
  isSystemAutopilot = true,
  sharedGuestInvites,
  onRegisterGuestInvite,
}) => {
  const { idToken } = useAuth();

  // Top-level View Mode: Recruiter Console vs Asynchronous Candidate Self-Serve Portal
  const [viewMode, setViewMode] = useState<ViewMode>('recruiter_console');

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

  // Feature 3: In-Browser Code Sandbox State
  const [answerMode, setAnswerMode] = useState<'voice' | 'text' | 'code'>('voice');
  const [codeContent, setCodeContent] = useState<string>('');
  const [codeLanguage, setCodeLanguage] = useState<string>('python');
  const [sandboxResult, setSandboxResult] = useState<SandboxExecutionResult | null>(null);
  const [isExecutingSandbox, setIsExecutingSandbox] = useState<boolean>(false);

  // Feature 5: Environmental Integrity & Anti-Cheat State
  const [integrityEvents, setIntegrityEvents] = useState<IntegrityAuditEvent[]>([]);
  const [motionScore, setMotionScore] = useState<number>(0);
  const [showIntegrityDrawer, setShowIntegrityDrawer] = useState<boolean>(false);
  const keystrokeCountRef = useRef<number>(0);

  // Interview Questions & History
  const [questionPool, setQuestionPool] = useState<OnlineInterviewQuestion[]>([]);
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState<number>(0);
  const [activeFollowUpPrompt, setActiveFollowUpPrompt] = useState<string | null>(null);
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

  // Active question calculation
  const currentQuestion = questionPool[currentQuestionIndex] || null;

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

  // Generate question pool when candidate or roundType changes
  useEffect(() => {
    const questions = onlineInterviewService.generateQuestionPool(
      activeCandidate,
      brief || null,
      roundType
    );
    setQuestionPool(questions);
    setCurrentQuestionIndex(0);
    setActiveFollowUpPrompt(null);
    setActiveAdaptiveProbe(null);
    setAdaptiveProbeError(null);
    if (questions[0]?.starterCode) {
      setCodeContent(questions[0].starterCode);
      setCodeLanguage(questions[0].codeLanguage || 'python');
    }
  }, [activeCandidate, brief, roundType]);

  // Session duration timer
  useEffect(() => {
    let interval: any = null;
    if (isTimerRunning) {
      interval = setInterval(() => {
        setSessionTimer((prev) => prev + 1);
      }, 1000);
    }
    return () => {
      if (interval) clearInterval(interval);
    };
  }, [isTimerRunning]);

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

  // Camera cleanup on unmount
  useEffect(() => {
    return () => {
      if (micIntervalRef.current) clearInterval(micIntervalRef.current);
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

  // Feature 1: Sub-Second Voice AI Speech with Natural Cadence & Backchanneling
  const speakInterviewerPrompt = useCallback(
    (textToSpeak: string, customPitch: number = 1.05) => {
      if (!window.speechSynthesis || !isVoiceAiEnabled) return;
      window.speechSynthesis.cancel();

      const utterance = new SpeechSynthesisUtterance(textToSpeak);
      utterance.rate = 1.02;
      utterance.pitch = customPitch;

      const voices = window.speechSynthesis.getVoices();
      const naturalVoice = voices.find(
        (v) => v.lang.startsWith('en') && (v.name.includes('Google') || v.name.includes('Natural'))
      );
      if (naturalVoice) utterance.voice = naturalVoice;

      utterance.onstart = () => setIsAiSpeaking(true);
      utterance.onend = () => setIsAiSpeaking(false);
      utterance.onerror = () => setIsAiSpeaking(false);

      window.speechSynthesis.speak(utterance);
    },
    [isVoiceAiEnabled]
  );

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

    try {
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
      });

      setActiveAdaptiveProbe(probe);
      setActiveFollowUpPrompt(probe.followUpQuestion);
      speakInterviewerPrompt(probe.followUpQuestion, 1.0);
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Failed to generate live adaptive AI probe.';
      setAdaptiveProbeError(msg);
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

  // Feature 3: Run In-Browser Code Sandbox & Tests
  const handleRunSandbox = () => {
    setIsExecutingSandbox(true);
    setTimeout(() => {
      const result = onlineInterviewService.executeSandboxCode(
        codeContent,
        codeLanguage,
        currentQuestion?.testCases
      );
      setSandboxResult(result);
      setIsExecutingSandbox(false);
    }, 450);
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
    await startCameraStream();
    setPhase('in_progress');
    setIsTimerRunning(true);
    setSessionTimer(0);
    setHistory([]);
    setLatestEvaluation(null);
    setCurrentQuestionIndex(0);
    setIntegrityEvents([]);
    setAutoNotes([]);
    setRecruiterScratchpad('');
    setConclusionSummary(null);
    setConclusionError(null);
    setIsSynthesizingConclusion(false);
    setAutoSavedReportId(null);
    setFeedbackSaved(false);
    setActiveFollowUpPrompt(null);
    setActiveAdaptiveProbe(null);
    setIsGeneratingAdaptiveProbe(false);
    setAdaptiveProbeError(null);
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

    const firstQ = questionPool[0];
    if (firstQ) {
      speakInterviewerPrompt(firstQ.question);
      if (firstQ.starterCode) {
        setCodeContent(firstQ.starterCode);
        setCodeLanguage(firstQ.codeLanguage || 'python');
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
        aiResult.autoNotes.length > 0 ? aiResult.autoNotes : notesSnapshot;
      setAutoNotes(mergedNotes);
      setConclusionSummary(aiResult.conclusion);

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
            setCodeLanguage(nextQ.codeLanguage || 'python');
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
    setActiveAdaptiveProbe(null);
    setActiveFollowUpPrompt(hint.hintQuestion);
    setAnswerMode('voice');
    if (speakAloud) {
      speakInterviewerPrompt(hint.hintQuestion, 1.0);
    }
    appendAgentControlLog(
      'Recruiter Probe Hint',
      `Fired ${hint.targetDimension} Probe: ${hint.title}`,
      hint.hintQuestion,
      'manual'
    );
  };

  const handleExecuteRecommendedAgentAction = () => {
    if (!latestRoomAgentResult) return;
    const { roomControl, nextProbeHints } = latestRoomAgentResult;
    setAgentPanelistOverrideId(roomControl.recommendedPanelistId);
    setAnswerMode(roomControl.recommendedAnswerMode);

    if (roomControl.controllerAction === 'deepen_probe' && nextProbeHints[0]) {
      setActiveAdaptiveProbe(null);
      setActiveFollowUpPrompt(nextProbeHints[0].hintQuestion);
      speakInterviewerPrompt(nextProbeHints[0].hintQuestion, 1.0);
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

    const candidateResponse =
      answerMode === 'code' ? `${codeContent}\n\n[Explanation]: ${answerInput}` : answerInput;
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
      activeCandidate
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
      sandboxResult,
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
        setActiveAdaptiveProbe(probe);
        setActiveFollowUpPrompt(probe.followUpQuestion);
        if (overrideMode) {
          setAnswerMode(overrideMode);
        } else {
          setAnswerMode('voice');
        }
        setTimeout(() => {
          speakInterviewerPrompt(probe.followUpQuestion, 1.0);
        }, 300);
      } else {
        advanceToNextQuestionOrFinish(updatedPool, nextHistory, nextNotes, overrideMode);
      }
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Adaptive AI probing unavailable right now.';
      setAdaptiveProbeError(msg);
      advanceToNextQuestionOrFinish(questionPool, nextHistory, nextNotes);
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

          {/* Schedule Zoom Interview CTA */}
          {activeCandidate && (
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

          {/* Share Candidate Invite Link */}
          <button
            type="button"
            onClick={() => setShowInviteModal(true)}
            className="px-3 py-1.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-xl text-xs font-semibold flex items-center gap-1.5 shadow-2xs transition-colors cursor-pointer"
            title="Generate online candidate portal invite link"
          >
            <Share2 className="w-3.5 h-3.5 text-[#6743ee]" />
            <span>Candidate Link</span>
          </button>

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

                  <button
                    type="button"
                    onClick={handleStartInterview}
                    className="w-full py-3 bg-[#6743ee] hover:bg-[#5637d2] text-white rounded-xl text-xs font-bold transition-all shadow-md flex items-center justify-center gap-2 cursor-pointer mt-2"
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

              {adaptiveProbeError && (
                <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900 flex items-center justify-between gap-3">
                  <span>
                    <strong>Adaptive AI Probing Notice:</strong> {adaptiveProbeError}
                  </span>
                  <button
                    type="button"
                    onClick={() => setAdaptiveProbeError(null)}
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

              {/* Main Split Console */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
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

                    {/* Real-Time Adaptive AI Follow-Up Probe Card */}
                    {(activeAdaptiveProbe || activeFollowUpPrompt) && (
                      <div className="p-3.5 bg-gradient-to-br from-purple-50 to-indigo-50/70 border border-purple-300 rounded-xl space-y-2 text-xs shadow-2xs">
                        <div className="flex items-center justify-between gap-2">
                          <div className="font-bold text-[#6743ee] flex items-center gap-1.5">
                            <Zap className="w-3.5 h-3.5" />
                            <span>Live Adaptive Follow-Up Probe</span>
                          </div>
                          {activeAdaptiveProbe && (
                            <span className="px-2 py-0.5 rounded-full bg-white border border-purple-200 text-[#6743ee] text-[10px] font-bold uppercase tracking-wider">
                              {activeAdaptiveProbe.probeType.replace('_', ' ')}
                            </span>
                          )}
                        </div>

                        <p className="text-slate-900 font-semibold leading-snug">
                          {activeAdaptiveProbe?.followUpQuestion || activeFollowUpPrompt}
                        </p>

                        {activeAdaptiveProbe && (
                          <div className="p-2.5 bg-white/85 border border-purple-200/70 rounded-lg space-y-2 text-[11px]">
                            <div className="text-slate-700">
                              <strong className="text-slate-900">Committee Consensus ({activeAdaptiveProbe.targetSignal}):</strong>{' '}
                              {activeAdaptiveProbe.probeReason}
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

                        <div className="flex items-center justify-between pt-1">
                          <button
                            type="button"
                            onClick={() =>
                              speakInterviewerPrompt(
                                activeAdaptiveProbe?.followUpQuestion || activeFollowUpPrompt || '',
                                1.0
                              )
                            }
                            className="text-[11px] font-semibold text-[#6743ee] hover:underline flex items-center gap-1 cursor-pointer"
                          >
                            <Volume2 className="w-3 h-3" />
                            <span>Repeat Probe Aloud</span>
                          </button>
                          <button
                            type="button"
                            onClick={handleSkipQuestion}
                            className="text-[11px] font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
                          >
                            Skip Probe &rarr; Next Question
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

                  {/* Live Auto-Captured Interview Notes */}
                  <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs space-y-3">
                    <div className="flex items-center justify-between text-xs">
                      <div className="flex items-center gap-1.5 font-bold text-slate-800">
                        <FileText className="w-4 h-4 text-[#6743ee]" />
                        <span>Live Auto-Captured Notes</span>
                      </div>
                      <span className="text-[10px] font-bold text-[#6743ee] bg-purple-50 px-2 py-0.5 rounded-full border border-purple-200">
                        {autoNotes.length} {autoNotes.length === 1 ? 'Note' : 'Notes'} Logged
                      </span>
                    </div>

                    {autoNotes.length === 0 ? (
                      <p className="text-[11px] text-slate-500 bg-slate-50 border border-slate-200/80 rounded-xl p-2.5 leading-relaxed">
                        Structured notes automatically capture key points, code results, and follow-up flags as each answer is submitted.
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
                        Recruiter Quick Scratchpad (included in final conclusion)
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

                    {/* Mode: Feature 3 In-Browser Code Sandbox */}
                    {answerMode === 'code' && (
                      <div className="space-y-3">
                        <div className="flex items-center justify-between text-xs">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-slate-700 font-mono">Language:</span>
                            <select
                              value={codeLanguage}
                              onChange={(e) => setCodeLanguage(e.target.value)}
                              className="text-xs bg-slate-100 border border-slate-200 rounded-lg px-2 py-0.5 font-bold text-slate-800"
                            >
                              <option value="python">Python 3 (Sandbox)</option>
                              <option value="javascript">JavaScript / TypeScript</option>
                              <option value="sql">PostgreSQL / SQL</option>
                              <option value="go">Go 1.22</option>
                            </select>
                          </div>

                          <button
                            type="button"
                            onClick={handleRunSandbox}
                            disabled={isExecutingSandbox}
                            className="px-3 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs disabled:opacity-50"
                          >
                            <Play className="w-3.5 h-3.5 fill-white" />
                            <span>{isExecutingSandbox ? 'Compiling...' : 'Run Code & Test Suite'}</span>
                          </button>
                        </div>

                        <textarea
                          value={codeContent}
                          onChange={(e) => setCodeContent(e.target.value)}
                          onPaste={handleAnswerPaste}
                          rows={8}
                          className="w-full text-xs p-3 bg-slate-950 text-emerald-400 font-mono rounded-xl border border-slate-800 focus:outline-none focus:ring-1 focus:ring-[#6743ee] leading-relaxed"
                        />

                        {/* Sandbox Execution Terminal */}
                        {sandboxResult && (
                          <div className="p-3 bg-slate-900 text-slate-200 rounded-xl text-xs space-y-2 font-mono border border-slate-800">
                            <div className="flex items-center justify-between border-b border-slate-800 pb-1">
                              <span className="font-bold text-slate-400 text-[10px] uppercase flex items-center gap-1">
                                <Terminal className="w-3 h-3 text-emerald-400" />
                                Execution Profile ({sandboxResult.executionTimeMs}ms &bull; {sandboxResult.memoryEstimateKb}KB)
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

              {/* Structured Auto-Generated Interview Notes */}
              {autoNotes.length > 0 && (
                <div className="space-y-3">
                  <h4 className="font-bold text-slate-900 text-sm flex items-center gap-2">
                    <FileText className="w-4 h-4 text-[#6743ee]" />
                    <span>Auto-Generated Interview Notes ({autoNotes.length} Topics)</span>
                  </h4>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {autoNotes.map((note, idx) => (
                      <div key={note.id} className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-2 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-slate-900">
                            Q{idx + 1} ({note.questionCategory})
                          </span>
                          <span className="px-2 py-0.5 rounded-full font-bold bg-purple-100 text-[#6743ee] text-[11px]">
                            {note.scoreOutOf10}/10 &bull; {note.timestamp}
                          </span>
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
                    ))}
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
    </div>
  );
};
