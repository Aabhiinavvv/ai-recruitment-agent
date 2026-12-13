import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Award,
  Bot,
  Camera,
  CheckCircle2,
  Clock,
  Code2,
  Eye,
  Flag,
  Layers,
  Lock,
  Maximize2,
  Play,
  RotateCcw,
  Send,
  ShieldAlert,
  ShieldCheck,
  SkipForward,
  Sparkles,
  Terminal,
  Trophy,
  Upload,
  FileText,
  XCircle,
} from 'lucide-react';
import type {
  Candidate,
  CodingArenaSummary,
  CodingChallengeProblem,
  CodingProblemAttemptRecord,
  CodingProblemDomain,
  CodingProctorViolationEvent,
  HiringBrief,
  ProctorFrameAnalysisResult,
  ProctorViolationType,
} from '../types';
import {
  analyzeProctorFrameApi,
  fetchRuntimeCodingProblemApi,
  reportCodingCancellationApi,
  reportCodingTamperApi,
  submitCodingPortalAttemptApi,
} from '../services/codingPortalApi';
import {
  buildCodingArenaSummary,
  detectCandidateAdaptiveDomain,
  DOMAIN_DISPLAY_LABELS,
} from '../services/codingRankingService';
import { extractTextFromResumeFile } from '../services/resumeFileReader';
import {
  requestRealCodeSandboxRun,
  type CodeVerifierAgentReport,
  type RealSandboxExecutionResult,
} from '../services/codeVerifierAgentApi';
import {
  useStrictProctorLock,
  type StrictProctorViolationPayload,
} from '../hooks/useStrictProctorLock';

interface LiveCodingArenaPortalProps {
  candidate: Candidate;
  brief?: HiringBrief | null;
  companyId?: string | null;
  customProblemsCount?: number;
  onUpdateCandidateResume?: (
    candidateId: string,
    payload: { resumeText: string; fileName?: string }
  ) => void;
  onAttemptEvaluated?: (attempt: CodingProblemAttemptRecord, verifierSummary: string) => void;
  onCompleteCodingArena: (summary: CodingArenaSummary) => void;
  onSpeakPrompt?: (text: string) => void;
  onAppendAudit?: (actor: string, action: string, subject: string) => void;
}

const MAX_TAB_SWITCHES_BEFORE_CANCEL = 2;
const MAX_CONSECUTIVE_HEAVY_MOTION_SPIKES = 3;
const MAX_FULLSCREEN_EXITS_BEFORE_CANCEL = 2;
const MAX_TAMPER_STRIKES_BEFORE_CANCEL = 3;

const QUICK_STACK_SAMPLES: Array<{
  id: string;
  label: string;
  resumeText: string;
}> = [
  {
    id: 'backend',
    label: 'Backend Resume (Go / Node.js / Kafka)',
    resumeText:
      'Senior Backend & Distributed Systems Engineer\n' +
      'Summary: Built high-throughput microservices in Go, Node.js, PostgreSQL, Redis, and Kafka handling 40k RPS.\n' +
      'Skills: Go, Golang, Node.js, TypeScript, PostgreSQL, Redis, Kafka, gRPC, REST API, Docker, Kubernetes, Distributed Systems\n' +
      'Experience: Architected sliding-window API rate limiters, consistent hash ring caches, and idempotent payment workers.',
  },
  {
    id: 'ai',
    label: 'AI / LLM Resume (PyTorch / RAG)',
    resumeText:
      'Senior AI / Machine Learning Engineer\n' +
      'Summary: Designed production LLM, RAG, and semantic retrieval pipelines using PyTorch, Transformers, LangChain, and Pinecone.\n' +
      'Skills: Python, PyTorch, LLM, RAG, Transformers, Hugging Face, LangChain, Vector Database, Embeddings, Fine-Tuning, MLOps\n' +
      'Experience: Built vector embedding chunk deduplication, causal attention inference kernels, and evaluation harnesses.',
  },
  {
    id: 'ds',
    label: 'Data Science Resume (Pandas / Stats)',
    resumeText:
      'Lead Data Scientist\n' +
      'Summary: Built statistical inference pipelines, A/B experimentation frameworks, and churn predictive models.\n' +
      'Skills: Python, Pandas, NumPy, Scikit Learn, XGBoost, Statistical Analysis, A/B Testing, Hypothesis Testing, SQL, BigQuery\n' +
      'Experience: Led hypothesis testing, ROC-AUC calibration, and automated time-series anomaly detection.',
  },
  {
    id: 'fe',
    label: 'Frontend Resume (React / Next.js)',
    resumeText:
      'Staff Frontend Engineer\n' +
      'Summary: Engineered accessible React, Next.js, TypeScript, and reactive state systems for data-heavy web apps.\n' +
      'Skills: React, Next.js, TypeScript, JavaScript, Tailwind CSS, CSS, DOM, Redux, Accessibility, Web Vitals\n' +
      'Experience: Built virtualized list windows, debounced typeahead coalescers, and fine-grained reactive signal graphs.',
  },
];

export const LiveCodingArenaPortal: React.FC<LiveCodingArenaPortalProps> = ({
  candidate,
  brief,
  companyId = null,
  customProblemsCount = 0,
  onUpdateCandidateResume,
  onAttemptEvaluated,
  onCompleteCodingArena,
  onSpeakPrompt,
  onAppendAudit,
}) => {
  const resumeFileInputRef = useRef<HTMLInputElement | null>(null);
  const [domainOverride, setDomainOverride] = useState<'auto' | CodingProblemDomain>('auto');
  const [showResumePasteDrawer, setShowResumePasteDrawer] = useState(false);
  const [resumeDraftText, setResumeDraftText] = useState(candidate.resume_text || '');
  const [isParsingResumeUpload, setIsParsingResumeUpload] = useState(false);
  const [resumeAdaptNotice, setResumeAdaptNotice] = useState<string | null>(null);
  const [resumeAdaptError, setResumeAdaptError] = useState<string | null>(null);

  const adaptiveProfile = useMemo(
    () =>
      detectCandidateAdaptiveDomain({
        detectedTitle: candidate.detected_title,
        role: candidate.role,
        extractedSkills: candidate.extracted_skills,
        skillScores: candidate.skill_scores,
        resumeText: candidate.resume_text,
        workHighlights: candidate.work_highlights,
        briefTitle: brief?.job_title,
        briefRequirements: brief?.requirements,
        preferredDomain: domainOverride === 'auto' ? null : domainOverride,
      }),
    [
      brief?.job_title,
      brief?.requirements,
      candidate.detected_title,
      candidate.extracted_skills,
      candidate.resume_text,
      candidate.role,
      candidate.skill_scores,
      candidate.work_highlights,
      domainOverride,
    ]
  );

  const targetRole =
    adaptiveProfile.effectiveFocusRole ||
    candidate.detected_title ||
    brief?.job_title ||
    candidate.role ||
    'Software Engineer';

  const detectedDomain = useMemo(
    () => ({
      domain: adaptiveProfile.domain,
      domainLabel: adaptiveProfile.domainLabel,
    }),
    [adaptiveProfile.domain, adaptiveProfile.domainLabel]
  );

  useEffect(() => {
    setResumeDraftText(candidate.resume_text || '');
  }, [candidate.candidate_id, candidate.resume_text]);

  // Arena lifecycle
  const [arenaPhase, setArenaPhase] = useState<'ready' | 'running' | 'completed' | 'cancelled'>(
    'ready'
  );
  const [currentLevel, setCurrentLevel] = useState<1 | 2 | 3 | 4>(1);
  const [currentProblem, setCurrentProblem] = useState<CodingChallengeProblem | null>(null);
  const [isLoadingProblem, setIsLoadingProblem] = useState(false);
  const [problemLoadError, setProblemLoadError] = useState<string | null>(null);

  // Editor & Execution state
  const [language, setLanguage] = useState<'typescript' | 'javascript'>('typescript');
  const [code, setCode] = useState('');
  const [isRunningTests, setIsRunningTests] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [executionResult, setExecutionResult] = useState<RealSandboxExecutionResult | null>(null);
  const [verifierReport, setVerifierReport] = useState<CodeVerifierAgentReport | null>(null);
  const [consoleTab, setConsoleTab] = useState<'cases' | 'stdout' | 'agent'>('cases');
  const [interviewerMessage, setInterviewerMessage] = useState<string>(
    'Problems are generated at runtime for your interview domain and scale dynamically as you solve them.'
  );

  // Scoring & Attempts tracking
  const [attempts, setAttempts] = useState<CodingProblemAttemptRecord[]>([]);
  const [roundSeconds, setRoundSeconds] = useState(0);
  const [problemElapsedSec, setProblemElapsedSec] = useState(0);
  const [finalSummary, setFinalSummary] = useState<CodingArenaSummary | null>(null);

  // Proctor Camera + Integrity state
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraStatusText, setCameraStatusText] = useState('Webcam standby');
  const [motionScore, setMotionScore] = useState(0);
  const [headShiftScore, setHeadShiftScore] = useState(0);
  const [tabSwitchCount, setTabSwitchCount] = useState(0);
  const [pasteWarningsCount, setPasteWarningsCount] = useState(0);
  const [consecutiveMotionSpikes, setConsecutiveMotionSpikes] = useState(0);
  const [proctorWarningBanner, setProctorWarningBanner] = useState<string | null>(null);
  const [lastVisionAnalysis, setLastVisionAnalysis] = useState<ProctorFrameAnalysisResult | null>(null);
  const [violationEvents, setViolationEvents] = useState<CodingProctorViolationEvent[]>([]);
  const [cancellationInfo, setCancellationInfo] = useState<{
    violationType: ProctorViolationType;
    reason: string;
    evidence: string;
    timestamp: string;
  } | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const motionCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const snapshotCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const prevFrameRef = useRef<Uint8ClampedArray | null>(null);
  const prevHeadCentroidRef = useRef<{ x: number; y: number } | null>(null);
  const lastVisionCheckMsRef = useRef<number>(0);
  const cancelledLockRef = useRef<boolean>(false);
  const attemptsRef = useRef<CodingProblemAttemptRecord[]>([]);
  const violationsRef = useRef<CodingProctorViolationEvent[]>([]);
  const roundSecRef = useRef<number>(0);

  attemptsRef.current = attempts;
  violationsRef.current = violationEvents;
  roundSecRef.current = roundSeconds;

  const stopCameraStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  }, []);

  useEffect(() => {
    return () => {
      stopCameraStream();
    };
  }, [stopCameraStream]);

  const startProctorCamera = useCallback(async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }
      setCameraActive(true);
      setCameraStatusText('Vision Proctor Live');
    } catch {
      setCameraActive(false);
      setCameraStatusText('Camera unavailable — Tab & Clipboard Guards Active');
    }
  }, []);

  const triggerTestCancellation = useCallback(
    (violationType: ProctorViolationType, reason: string, evidence: string) => {
      if (cancelledLockRef.current) return;
      cancelledLockRef.current = true;

      const timestamp = new Date().toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });
      const criticalEvent: CodingProctorViolationEvent = {
        id: `viol-crit-${Date.now()}`,
        timestamp,
        type: violationType,
        severity: 'critical',
        reason,
        evidence,
      };
      const allEvents = [...violationsRef.current, criticalEvent];
      setViolationEvents(allEvents);
      setCancellationInfo({ violationType, reason, evidence, timestamp });
      setArenaPhase('cancelled');
      stopCameraStream();
      if (typeof document !== 'undefined' && document.fullscreenElement) {
        void document.exitFullscreen().catch(() => {});
      }

      const summary = buildCodingArenaSummary({
        sessionStatus: 'cancelled_cheating',
        cancellationReason: reason,
        violationType,
        violatingEvidence: evidence,
        domain: detectedDomain.domain,
        domainLabel: detectedDomain.domainLabel,
        attempts: attemptsRef.current,
        violationEvents: allEvents,
        totalDurationSec: Math.max(1, roundSecRef.current),
        integrityTrustIndex: 0,
      });
      setFinalSummary(summary);
      onCompleteCodingArena(summary);

      if (onSpeakPrompt) {
        onSpeakPrompt(`Assessment terminated. ${reason}`);
      }
      if (onAppendAudit) {
        onAppendAudit(
          'Coding Proctor Guard',
          `CANCELLED test (${violationType}): ${reason}`,
          `${candidate.name} (${candidate.candidate_id})`
        );
      }

      void reportCodingCancellationApi({
        candidateId: candidate.candidate_id,
        candidateName: candidate.name,
        targetRole,
        violationType,
        cancellationReason: reason,
        evidence,
        attemptsCompleted: attemptsRef.current.length,
      });
    },
    [
      candidate.candidate_id,
      candidate.name,
      detectedDomain.domain,
      detectedDomain.domainLabel,
      onAppendAudit,
      onCompleteCodingArena,
      onSpeakPrompt,
      stopCameraStream,
      targetRole,
    ]
  );

  const handleStrictProctorViolation = useCallback(
    (payload: StrictProctorViolationPayload) => {
      if (cancelledLockRef.current) return;
      const ts = new Date().toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });
      const evt: CodingProctorViolationEvent = {
        id: `viol-${payload.violationType}-${Date.now()}`,
        timestamp: ts,
        type: payload.violationType,
        severity: payload.severity,
        reason: payload.reason,
        evidence: payload.evidence,
      };
      setViolationEvents((prev) => [...prev, evt]);

      if (payload.violationType === 'clipboard_paste') {
        setPasteWarningsCount((prev) => prev + 1);
      }

      const bannerPrefix =
        payload.violationType === 'fullscreen_exit'
          ? 'STRICT FULLSCREEN LOCK'
          : payload.violationType === 'clipboard_paste'
            ? 'PASTE GUARD BLOCKED'
            : payload.violationType === 'devtools_open'
              ? 'DEVTOOLS TAMPER BLOCKED'
              : 'WINDOW RESIZE TAMPER';

      const bannerMsg = `${bannerPrefix}: ${payload.reason}. ${payload.evidence}`;
      setProctorWarningBanner(bannerMsg);
      if (
        onSpeakPrompt &&
        (payload.violationType === 'fullscreen_exit' ||
          payload.violationType === 'devtools_open')
      ) {
        onSpeakPrompt(`${bannerPrefix}. ${payload.reason}`);
      }
      if (onAppendAudit) {
        onAppendAudit(
          'Strict Proctor Lock',
          `${payload.violationType}: ${payload.reason}`,
          `${candidate.name} (${candidate.candidate_id})`
        );
      }

      void reportCodingTamperApi({
        candidateId: candidate.candidate_id,
        candidateName: candidate.name,
        violationType: payload.violationType,
        severity: payload.severity,
        reason: payload.reason,
        evidence: payload.evidence,
      });
    },
    [candidate.candidate_id, candidate.name, onAppendAudit, onSpeakPrompt]
  );

  const handleStrictProctorCancel = useCallback(
    (payload: {
      violationType: ProctorViolationType;
      reason: string;
      evidence: string;
    }) => {
      triggerTestCancellation(
        payload.violationType,
        payload.reason,
        payload.evidence
      );
    },
    [triggerTestCancellation]
  );

  const {
    fullscreenStatus,
    fullscreenExitCount,
    blockedPasteCount,
    tamperEventsCount,
    reenterCountdownSec,
    enterFullscreen,
    exitFullscreenSafely,
    resetProctorCounters,
    handleProtectedCopyOrCut,
    handleProtectedPaste,
    handleProtectedDrop,
  } = useStrictProctorLock({
    isActive: arenaPhase === 'running',
    maxFullscreenExits: MAX_FULLSCREEN_EXITS_BEFORE_CANCEL,
    maxTamperStrikesBeforeCancel: MAX_TAMPER_STRIKES_BEFORE_CANCEL,
    fullscreenGraceSeconds: 12,
    onViolation: handleStrictProctorViolation,
    onCancelAssessment: handleStrictProctorCancel,
  });

  // Round & per-problem timers
  useEffect(() => {
    if (arenaPhase !== 'running') return;
    const id = setInterval(() => {
      setRoundSeconds((prev) => prev + 1);
      setProblemElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(id);
  }, [arenaPhase]);

  // Tab switch & window blur strict monitor
  useEffect(() => {
    if (arenaPhase !== 'running') return;

    const recordSwitch = (sourceLabel: string) => {
      if (cancelledLockRef.current) return;
      setTabSwitchCount((prev) => {
        const next = prev + 1;
        const ts = new Date().toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        });
        const evt: CodingProctorViolationEvent = {
          id: `viol-tab-${Date.now()}`,
          timestamp: ts,
          type: 'tab_switch',
          severity: next >= MAX_TAB_SWITCHES_BEFORE_CANCEL ? 'critical' : 'warning',
          reason: `Switched browser tab / left coding assessment window (${next}/${MAX_TAB_SWITCHES_BEFORE_CANCEL})`,
          evidence: `Detected via ${sourceLabel} during active coding challenge`,
        };
        setViolationEvents((list) => [...list, evt]);

        if (next >= MAX_TAB_SWITCHES_BEFORE_CANCEL) {
          triggerTestCancellation(
            'tab_switch',
            'Test Cancelled: Repeated tab switching / leaving assessment window detected',
            `Trigger #${next} via ${sourceLabel} at ${ts}`
          );
        } else {
          const warnMsg = `FINAL PROCTOR WARNING (${next}/${MAX_TAB_SWITCHES_BEFORE_CANCEL}): Switching tabs is prohibited. Next violation cancels your test immediately.`;
          setProctorWarningBanner(warnMsg);
          if (onSpeakPrompt) onSpeakPrompt(warnMsg);
        }
        return next;
      });
    };

    const onVisibilityChange = () => {
      if (document.hidden) {
        recordSwitch('document.visibilitychange');
      }
    };
    const onWindowBlur = () => {
      // Only fire if document isn't simultaneously hidden to avoid double-counting single switch
      if (!document.hidden) {
        recordSwitch('window.blur');
      }
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('blur', onWindowBlur);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('blur', onWindowBlur);
    };
  }, [arenaPhase, onSpeakPrompt, triggerTestCancellation]);

  // Webcam Vision & Heavy Neck/Body Movement Monitor
  useEffect(() => {
    if (arenaPhase !== 'running' || !cameraActive) return;

    const captureJpegBase64 = (): string | undefined => {
      const video = videoRef.current;
      const snapCanvas = snapshotCanvasRef.current;
      if (!video || !snapCanvas || video.readyState < 2) return undefined;
      snapCanvas.width = 320;
      snapCanvas.height = 240;
      const ctx = snapCanvas.getContext('2d');
      if (!ctx) return undefined;
      ctx.drawImage(video, 0, 0, 320, 240);
      return snapCanvas.toDataURL('image/jpeg', 0.68);
    };

    const runVisionCheck = async (
      localM: number,
      headShift: number,
      spikes: number
    ) => {
      if (cancelledLockRef.current) return;
      lastVisionCheckMsRef.current = Date.now();
      const imageBase64 = captureJpegBase64();
      try {
        const analysis = await analyzeProctorFrameApi({
          imageBase64,
          localMotionScore: localM,
          headShiftScore: headShift,
          consecutiveMotionSpikes: spikes,
          tabSwitchCount,
          candidateName: candidate.name,
        });
        if (cancelledLockRef.current) return;
        setLastVisionAnalysis(analysis);

        if (analysis.phoneDetected) {
          triggerTestCancellation(
            'phone_detected',
            'Test Cancelled: Mobile phone usage detected in webcam frame',
            analysis.evidence || analysis.reason
          );
          return;
        }
        if (analysis.multipleFacesOrAbsent && analysis.severity === 'critical_violation') {
          triggerTestCancellation(
            'multiple_persons',
            'Test Cancelled: Unauthorized person or candidate absent from frame',
            analysis.evidence || analysis.reason
          );
          return;
        }
        if (analysis.heavyNeckOrBodyMovement && analysis.severity === 'critical_violation') {
          triggerTestCancellation(
            'heavy_movement',
            'Test Cancelled: Heavy neck or body movement detected by AI Vision Proctor',
            analysis.evidence || analysis.reason
          );
          return;
        }
        if (analysis.severity === 'warning') {
          setProctorWarningBanner(`Proctor Alert: ${analysis.reason}`);
        }
      } catch {
        // Keep local threshold protection running seamlessly
      }
    };

    const interval = setInterval(() => {
      if (cancelledLockRef.current) return;
      const video = videoRef.current;
      const canvas = motionCanvasRef.current;
      if (!video || !canvas || video.readyState < 2) return;

      const w = 160;
      const h = 120;
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;

      ctx.drawImage(video, 0, 0, w, h);
      const data = ctx.getImageData(0, 0, w, h).data;
      const prev = prevFrameRef.current;

      let computedMotion = 0;
      let computedHeadShift = 0;

      if (prev) {
        let diffSum = 0;
        let motionWeightSum = 0;
        let weightedX = 0;
        let weightedY = 0;

        for (let y = 0; y < h; y++) {
          for (let x = 0; x < w; x++) {
            const idx = (y * w + x) * 4;
            const g1 = (data[idx] + data[idx + 1] + data[idx + 2]) / 3;
            const g0 = (prev[idx] + prev[idx + 1] + prev[idx + 2]) / 3;
            const d = Math.abs(g1 - g0);
            diffSum += d;
            // Focus centroid tracking on upper 70% (head + neck + shoulders zone)
            if (y < Math.round(h * 0.72) && d > 18) {
              motionWeightSum += d;
              weightedX += x * d;
              weightedY += y * d;
            }
          }
        }

        computedMotion = Math.min(100, Number(((diffSum / (w * h)) * 0.45).toFixed(1)));
        setMotionScore(computedMotion);

        if (motionWeightSum > 800) {
          const cx = weightedX / motionWeightSum;
          const cy = weightedY / motionWeightSum;
          if (prevHeadCentroidRef.current) {
            const dx = cx - prevHeadCentroidRef.current.x;
            const dy = cy - prevHeadCentroidRef.current.y;
            const dist = Math.sqrt(dx * dx + dy * dy);
            computedHeadShift = Math.min(100, Number((dist * 1.4).toFixed(1)));
          }
          prevHeadCentroidRef.current = { x: cx, y: cy };
        } else {
          computedHeadShift = 0;
        }
        setHeadShiftScore(computedHeadShift);

        const isHeavySpike = computedMotion >= 34 || computedHeadShift >= 32;
        setConsecutiveMotionSpikes((prevSpikes) => {
          const nextSpikes = isHeavySpike ? prevSpikes + 1 : Math.max(0, prevSpikes - 1);

          if (isHeavySpike) {
            const ts = new Date().toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
              second: '2-digit',
            });
            setViolationEvents((evts) => [
              ...evts.slice(-15),
              {
                id: `viol-mov-${Date.now()}`,
                timestamp: ts,
                type: 'heavy_movement',
                severity: nextSpikes >= MAX_CONSECUTIVE_HEAVY_MOTION_SPIKES ? 'critical' : 'warning',
                reason: 'Heavy neck or upper-body movement spike detected',
                evidence: `Optical delta=${computedMotion}, head/neck shift=${computedHeadShift} (streak ${nextSpikes}/${MAX_CONSECUTIVE_HEAVY_MOTION_SPIKES})`,
              },
            ]);
            setProctorWarningBanner(
              `Posture Warning (${nextSpikes}/${MAX_CONSECUTIVE_HEAVY_MOTION_SPIKES}): Keep head and torso facing the screen.`
            );
          }

          if (nextSpikes >= MAX_CONSECUTIVE_HEAVY_MOTION_SPIKES) {
            triggerTestCancellation(
              'heavy_movement',
              'Test Cancelled: Sustained heavy movement of neck and body detected',
              `Motion delta ${computedMotion}, head/neck displacement ${computedHeadShift} across ${nextSpikes} consecutive intervals`
            );
          } else {
            const msSinceLastVision = Date.now() - lastVisionCheckMsRef.current;
            if ((isHeavySpike && msSinceLastVision > 2500) || msSinceLastVision > 7500) {
              void runVisionCheck(computedMotion, computedHeadShift, nextSpikes);
            }
          }

          return nextSpikes;
        });
      }

      prevFrameRef.current = new Uint8ClampedArray(data);
    }, 950);

    return () => clearInterval(interval);
  }, [arenaPhase, cameraActive, candidate.name, tabSwitchCount, triggerTestCancellation]);

  const loadProblemForLevel = useCallback(
    async (
      level: 1 | 2 | 3 | 4,
      existingTitles: string[],
      overrideDomain?: CodingProblemDomain
    ) => {
      setIsLoadingProblem(true);
      setProblemLoadError(null);
      setExecutionResult(null);
      setVerifierReport(null);
      setConsoleTab('cases');
      try {
        const mergedSkills = Array.from(
          new Set([
            ...(candidate.extracted_skills || []),
            ...Object.keys(candidate.skill_scores || {}),
          ])
        );
        const problem = await fetchRuntimeCodingProblemApi({
          companyId: companyId || 'local-preview',
          targetRole,
          requirements: brief?.requirements,
          candidateSkills: mergedSkills,
          candidateDetectedTitle: candidate.detected_title || candidate.role,
          resumeSummary: candidate.resume_text,
          preferredDomain: overrideDomain || adaptiveProfile.domain,
          adaptationReason: adaptiveProfile.adaptationReason,
          difficultyLevel: level,
          previousTitles: existingTitles,
          elapsedRoundSec: roundSecRef.current,
          candidateName: candidate.name,
        });
        setCurrentProblem(problem);
        setCurrentLevel(problem.difficultyLevel);
        setCode(problem.starterTemplates[language]);
        setProblemElapsedSec(0);
        setInterviewerMessage(
          `Level ${problem.difficultyLevel} (${problem.difficulty}) · ${problem.domainLabel}: ${problem.title}`
        );
        if (onSpeakPrompt) {
          onSpeakPrompt(
            `Loading Level ${problem.difficultyLevel} ${problem.difficulty} problem for ${problem.domainLabel}: ${problem.title}.`
          );
        }
      } catch (err: unknown) {
        setProblemLoadError(
          err instanceof Error ? err.message : 'Unable to fetch runtime coding problem.'
        );
      } finally {
        setIsLoadingProblem(false);
      }
    },
    [
      adaptiveProfile.adaptationReason,
      adaptiveProfile.domain,
      brief?.requirements,
      candidate.detected_title,
      candidate.extracted_skills,
      candidate.name,
      candidate.resume_text,
      candidate.role,
      candidate.skill_scores,
      companyId,
      language,
      onSpeakPrompt,
      targetRole,
    ]
  );

  const handleResumeFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !onUpdateCandidateResume) return;

    setIsParsingResumeUpload(true);
    setResumeAdaptError(null);
    setResumeAdaptNotice(null);
    try {
      const extracted = await extractTextFromResumeFile(file);
      if (extracted.usedFallback || !extracted.text.trim()) {
        setResumeAdaptError(
          extracted.errorReason ||
            `No readable text found in "${file.name}". Please paste the resume text below.`
        );
        setShowResumePasteDrawer(true);
        return;
      }
      onUpdateCandidateResume(candidate.candidate_id, {
        resumeText: extracted.text,
        fileName: file.name,
      });
      setDomainOverride('auto');
      setResumeDraftText(extracted.text);
      setResumeAdaptNotice(
        `Uploaded "${file.name}" — coding agent self-adapted to the extracted tech stack.`
      );
    } catch (err: unknown) {
      setResumeAdaptError(
        err instanceof Error ? err.message : 'Failed to read uploaded resume file.'
      );
    } finally {
      setIsParsingResumeUpload(false);
    }
  };

  const handleApplyResumeText = () => {
    if (!onUpdateCandidateResume) return;
    const clean = resumeDraftText.trim();
    if (!clean) {
      setResumeAdaptError('Paste resume text first before applying stack adaptation.');
      return;
    }
    setResumeAdaptError(null);
    onUpdateCandidateResume(candidate.candidate_id, { resumeText: clean });
    setDomainOverride('auto');
    setShowResumePasteDrawer(false);
    setResumeAdaptNotice('Updated resume text — coding domain re-adapted automatically.');
  };

  const handleApplyQuickResumeSample = (sample: {
    id: string;
    label: string;
    resumeText: string;
  }) => {
    if (!onUpdateCandidateResume) return;
    setResumeAdaptError(null);
    onUpdateCandidateResume(candidate.candidate_id, {
      resumeText: sample.resumeText,
      fileName: `${sample.id}_resume.txt`,
    });
    setDomainOverride('auto');
    setResumeDraftText(sample.resumeText);
    setResumeAdaptNotice(`Switched to ${sample.label} — coding questions adapted.`);
  };

  const handleLaunchCodingArena = async () => {
    cancelledLockRef.current = false;
    resetProctorCounters();
    setArenaPhase('running');
    setAttempts([]);
    setViolationEvents([]);
    setTabSwitchCount(0);
    setPasteWarningsCount(0);
    setConsecutiveMotionSpikes(0);
    setRoundSeconds(0);
    setProblemElapsedSec(0);
    setProctorWarningBanner(null);
    setCancellationInfo(null);
    setFinalSummary(null);
    // Request Fullscreen immediately inside user click activation
    await enterFullscreen();
    await startProctorCamera();
    await loadProblemForLevel(1, []);
  };

  const handleLanguageChange = (nextLang: 'typescript' | 'javascript') => {
    setLanguage(nextLang);
    if (!currentProblem) return;
    const trimmed = code.trim();
    const isStarter =
      !trimmed ||
      trimmed === currentProblem.starterTemplates.typescript.trim() ||
      trimmed === currentProblem.starterTemplates.javascript.trim();
    if (isStarter) {
      setCode(currentProblem.starterTemplates[nextLang]);
    }
  };

  const handleRunSampleTests = async () => {
    if (!currentProblem || isRunningTests || arenaPhase !== 'running') return;
    setIsRunningTests(true);
    try {
      const visibleTests = currentProblem.testCases.filter((t) => !t.isHidden);
      const res = await requestRealCodeSandboxRun({
        code,
        language,
        testCases: visibleTests.length > 0 ? visibleTests : currentProblem.testCases.slice(0, 3),
        questionPrompt: currentProblem.problemStatement,
        targetRole,
        candidateName: candidate.name,
        runAgentReview: false,
      });
      setExecutionResult(res.execution);
      setConsoleTab('cases');
    } catch (err: unknown) {
      setInterviewerMessage(
        err instanceof Error ? err.message : 'Sample execution failed.'
      );
    } finally {
      setIsRunningTests(false);
    }
  };

  const finalizeCompletedRound = useCallback(
    (finalAttempts: CodingProblemAttemptRecord[]) => {
      stopCameraStream();
      void exitFullscreenSafely();
      setArenaPhase('completed');
      const penaltyPoints =
        tabSwitchCount * 12 +
        Math.max(pasteWarningsCount, blockedPasteCount) * 6 +
        fullscreenExitCount * 14 +
        tamperEventsCount * 10 +
        consecutiveMotionSpikes * 5;
      const trustIndex = Math.max(30, Math.min(100, 100 - penaltyPoints));

      const summary = buildCodingArenaSummary({
        sessionStatus: 'completed',
        domain: detectedDomain.domain,
        domainLabel: detectedDomain.domainLabel,
        attempts: finalAttempts,
        violationEvents: violationsRef.current,
        totalDurationSec: Math.max(1, roundSecRef.current),
        integrityTrustIndex: trustIndex,
      });
      setFinalSummary(summary);
      onCompleteCodingArena(summary);
      if (onAppendAudit) {
        onAppendAudit(
          'Coding Arena Agent',
          `Completed ${detectedDomain.domainLabel} round (${summary.solvedCount}/${summary.attemptedCount} solved, Rank Score ${summary.totalScore}/100, Peak ${summary.highestDifficultyCleared})`,
          `${candidate.name} (${candidate.candidate_id})`
        );
      }
    },
    [
      blockedPasteCount,
      candidate.candidate_id,
      candidate.name,
      consecutiveMotionSpikes,
      detectedDomain.domain,
      detectedDomain.domainLabel,
      exitFullscreenSafely,
      fullscreenExitCount,
      onAppendAudit,
      onCompleteCodingArena,
      pasteWarningsCount,
      stopCameraStream,
      tabSwitchCount,
      tamperEventsCount,
    ]
  );

  const handleSubmitAndEscalate = async () => {
    if (!currentProblem || isSubmitting || arenaPhase !== 'running') return;
    setIsSubmitting(true);
    try {
      const res = await submitCodingPortalAttemptApi({
        companyId: companyId || 'local-preview',
        problemId: currentProblem.id,
        problemTitle: currentProblem.title,
        problemStatement: currentProblem.problemStatement,
        domain: currentProblem.domain,
        difficulty: currentProblem.difficulty,
        difficultyLevel: currentProblem.difficultyLevel,
        timeLimitSec: currentProblem.timeLimitSec,
        elapsedSec: Math.max(1, problemElapsedSec),
        code,
        language,
        testCases: currentProblem.testCases,
        targetRole,
        candidateName: candidate.name,
      });

      setExecutionResult(res.execution);
      setVerifierReport(res.agentReport);
      setInterviewerMessage(res.interviewerComment);
      setConsoleTab('cases');

      const attemptRecord: CodingProblemAttemptRecord = {
        problemId: currentProblem.id,
        title: currentProblem.title,
        domain: currentProblem.domain,
        difficulty: currentProblem.difficulty,
        difficultyLevel: currentProblem.difficultyLevel,
        solved: res.solved,
        passedTests: res.execution.totalPassed,
        totalTests: res.execution.totalTests,
        executionTimeMs: res.execution.executionTimeMs,
        estimatedTimeComplexity:
          res.agentReport?.estimatedTimeComplexity || 'Evaluated in V8 Sandbox',
        estimatedSpaceComplexity:
          res.agentReport?.estimatedSpaceComplexity || 'Evaluated in V8 Sandbox',
        elapsedSec: Math.max(1, problemElapsedSec),
        pointsAwarded: res.pointsAwarded,
        aiVerdictScore:
          res.agentReport?.recommendedCodingScoreOutOf10 ??
          (res.solved ? 9.5 : Math.max(2, (res.execution.totalPassed / Math.max(1, res.execution.totalTests)) * 8)),
        codeSnapshot: code,
        submittedAt: new Date().toISOString(),
      };

      const nextAttempts = [
        ...attempts.filter((a) => a.problemId !== currentProblem.id),
        attemptRecord,
      ];
      setAttempts(nextAttempts);

      if (onAttemptEvaluated) {
        onAttemptEvaluated(attemptRecord, res.interviewerComment);
      }

      if (res.solved) {
        if (res.nextAction === 'round_mastered') {
          if (onSpeakPrompt) {
            onSpeakPrompt('All four difficulty tiers mastered! Completing coding round and computing ranking.');
          }
          finalizeCompletedRound(nextAttempts);
        } else {
          const prevTitles = nextAttempts.map((a) => a.title);
          await loadProblemForLevel(res.nextDifficultyLevel, prevTitles);
        }
      } else {
        setConsoleTab('agent');
      }
    } catch (err: unknown) {
      setInterviewerMessage(
        err instanceof Error ? err.message : 'Submission evaluation encountered an error.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleManualSkipToNext = async () => {
    if (!currentProblem || isLoadingProblem || arenaPhase !== 'running') return;
    // Record current partial attempt if user wrote any code
    const partialAttempt: CodingProblemAttemptRecord = {
      problemId: currentProblem.id,
      title: currentProblem.title,
      domain: currentProblem.domain,
      difficulty: currentProblem.difficulty,
      difficultyLevel: currentProblem.difficultyLevel,
      solved: Boolean(executionResult?.success),
      passedTests: executionResult?.totalPassed || 0,
      totalTests: executionResult?.totalTests || currentProblem.testCases.length,
      executionTimeMs: executionResult?.executionTimeMs || 0,
      estimatedTimeComplexity: verifierReport?.estimatedTimeComplexity || 'Skipped/Partial',
      estimatedSpaceComplexity: verifierReport?.estimatedSpaceComplexity || 'Skipped/Partial',
      elapsedSec: Math.max(1, problemElapsedSec),
      pointsAwarded: 0,
      aiVerdictScore: executionResult?.totalPassed ? 4 : 1,
      codeSnapshot: code,
      submittedAt: new Date().toISOString(),
    };

    const nextAttempts = [
      ...attempts.filter((a) => a.problemId !== currentProblem.id),
      partialAttempt,
    ];
    setAttempts(nextAttempts);

    if (currentLevel >= 4) {
      finalizeCompletedRound(nextAttempts);
    } else {
      const nextLvl = Math.min(4, currentLevel + 1) as 1 | 2 | 3 | 4;
      await loadProblemForLevel(
        nextLvl,
        nextAttempts.map((a) => a.title)
      );
    }
  };

  const formatClock = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const visibleTests = useMemo(
    () => (currentProblem?.testCases || []).filter((t) => !t.isHidden),
    [currentProblem]
  );
  const hiddenCount = useMemo(
    () =>
      Math.max(
        currentProblem?.hiddenTestsCount ?? 0,
        (currentProblem?.testCases || []).filter((t) => t.isHidden).length
      ),
    [currentProblem]
  );

  // =========================================================================
  // RENDER: LOBBY / READY STATE
  // =========================================================================
  if (arenaPhase === 'ready') {
    const stackPreview =
      adaptiveProfile.matchedStackTags.length > 0
        ? adaptiveProfile.matchedStackTags.join(' · ')
        : (candidate.extracted_skills || []).slice(0, 6).join(' · ') || 'General engineering';

    return (
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-200 pb-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <Code2 className="w-5 h-5 text-indigo-600" />
              <h3 className="text-base font-bold text-slate-900">
                Self-Adapting Live Coding Portal
              </h3>
            </div>
            <p className="text-xs text-slate-600">
              Detected focus: <strong className="text-slate-900">{detectedDomain.domainLabel}</strong>
              <span aria-hidden="true"> · </span>
              <span>Role: {targetRole}</span>
              {customProblemsCount > 0 && (
                <>
                  <span aria-hidden="true"> · </span>
                  <span className="text-emerald-700 font-medium">
                    {customProblemsCount} Company Bank problem{customProblemsCount === 1 ? '' : 's'} available
                  </span>
                </>
              )}
            </p>
            <p className="text-xs text-slate-500">
              {adaptiveProfile.adaptationReason} Difficulty escalates from Easy to Expert as {candidate.name} clears test suites.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleLaunchCodingArena()}
            className="px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-bold flex items-center gap-2 cursor-pointer shrink-0"
          >
            <Play className="w-4 h-4 fill-white" />
            <span>Start Proctored Coding Round</span>
          </button>
        </div>

        {/* Live Resume & Tech Stack Self-Adaptation Panel */}
        <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-3">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <div className="text-xs font-bold text-slate-900">
                Resume &amp; Tech Stack Adaptation ({candidate.name})
              </div>
              <div className="text-xs text-slate-600 truncate">
                Extracted stack: <span className="font-medium text-slate-800">{stackPreview}</span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {onUpdateCandidateResume && (
                <>
                  <input
                    ref={resumeFileInputRef}
                    type="file"
                    accept=".pdf,.docx,.txt,.md,.rtf"
                    onChange={(e) => void handleResumeFileUpload(e)}
                    disabled={isParsingResumeUpload}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={isParsingResumeUpload}
                    onClick={() => resumeFileInputRef.current?.click()}
                    className="px-3 py-1.5 bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    <Upload className="w-3.5 h-3.5 text-indigo-600" />
                    <span>{isParsingResumeUpload ? 'Reading Resume...' : 'Upload New Resume'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowResumePasteDrawer((v) => !v)}
                    className="px-3 py-1.5 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    <FileText className="w-3.5 h-3.5 text-slate-600" />
                    <span>{showResumePasteDrawer ? 'Hide Resume Text' : 'Paste / Edit Resume'}</span>
                  </button>
                </>
              )}

              <select
                aria-label="Coding question domain focus"
                value={domainOverride}
                onChange={(e) =>
                  setDomainOverride(e.target.value as 'auto' | CodingProblemDomain)
                }
                className="px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-semibold text-slate-800 cursor-pointer"
              >
                <option value="auto">Auto-Adapt from Resume</option>
                {(Object.keys(DOMAIN_DISPLAY_LABELS) as CodingProblemDomain[]).map((domKey) => (
                  <option key={domKey} value={domKey}>
                    {DOMAIN_DISPLAY_LABELS[domKey]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {onUpdateCandidateResume && (
            <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
              <span className="text-slate-500">Test stack switch:</span>
              {QUICK_STACK_SAMPLES.map((sample) => (
                <button
                  key={sample.id}
                  type="button"
                  onClick={() => handleApplyQuickResumeSample(sample)}
                  className="px-2.5 py-1 bg-white hover:bg-indigo-50 text-slate-700 hover:text-indigo-700 border border-slate-200 rounded-md font-medium cursor-pointer transition-colors"
                >
                  {sample.label}
                </button>
              ))}
            </div>
          )}

          {showResumePasteDrawer && onUpdateCandidateResume && (
            <div className="pt-2 space-y-2 border-t border-slate-200">
              <textarea
                rows={4}
                value={resumeDraftText}
                onChange={(e) => setResumeDraftText(e.target.value)}
                placeholder="Paste backend, AI/ML, Data Science, or Frontend resume text here to self-adapt coding challenges..."
                className="w-full p-2.5 bg-white border border-slate-300 rounded-lg text-xs text-slate-800 font-mono focus:outline-none focus:ring-1 focus:ring-indigo-500"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowResumePasteDrawer(false)}
                  className="px-3 py-1.5 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg text-xs font-semibold text-slate-700 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleApplyResumeText}
                  className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-semibold cursor-pointer"
                >
                  Apply Resume &amp; Re-Adapt Questions
                </button>
              </div>
            </div>
          )}

          {resumeAdaptNotice && (
            <div className="text-xs text-emerald-700 font-medium">{resumeAdaptNotice}</div>
          )}
          {resumeAdaptError && (
            <div className="text-xs text-rose-700 font-medium">{resumeAdaptError}</div>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-1.5">
            <div className="font-bold text-slate-900 flex items-center gap-1.5">
              <Layers className="w-4 h-4 text-indigo-600" />
              <span>Resume-Driven Problem Engine</span>
            </div>
            <p className="text-slate-600 leading-relaxed">
              Automatically adapts coding challenges to the candidate&apos;s uploaded resume — Backend caches
              and rate limiters for backend resumes, RAG and softmax stability for AI resumes, statistics for Data Science.
            </p>
          </div>

          <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-1.5">
            <div className="font-bold text-slate-900 flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-emerald-600" />
              <span>4-Tier Difficulty Escalation</span>
            </div>
            <p className="text-slate-600 leading-relaxed">
              Starts at Level 1 (Easy) and unlocks Medium, Hard, and Expert problems with speed-weighted
              scoring in an isolated V8 test runner.
            </p>
          </div>

          <div className="p-4 bg-rose-50/60 border border-rose-200 rounded-lg space-y-1.5">
            <div className="font-bold text-rose-900 flex items-center gap-1.5">
              <ShieldAlert className="w-4 h-4 text-rose-600" />
              <span>Strict Fullscreen Lock &amp; Zero-Cheat Guard</span>
            </div>
            <p className="text-rose-800 leading-relaxed">
              Enforces browser Fullscreen mode (auto-warning + cancel if exited), blocks external
              clipboard paste, and logs DevTools, window-resize, phone, motion, and tab-switch tampering.
            </p>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // RENDER: CANCELLED DUE TO CHEATING
  // =========================================================================
  if (arenaPhase === 'cancelled' && cancellationInfo) {
    return (
      <div className="bg-white border-2 border-rose-500 rounded-xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-rose-200 pb-4">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-lg bg-rose-100 text-rose-700 flex items-center justify-center shrink-0">
              <XCircle className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-lg font-bold text-rose-900">
                  Coding Test Cancelled — Integrity Violation
                </h3>
                <span className="px-2 py-0.5 rounded bg-rose-100 border border-rose-300 text-rose-800 text-[11px] font-mono font-bold uppercase">
                  DISQUALIFIED
                </span>
              </div>
              <p className="text-xs text-rose-800 mt-0.5">
                {candidate.name} &bull; {targetRole} &bull; Locked at {cancellationInfo.timestamp}
              </p>
            </div>
          </div>
          <div className="text-right font-mono tabular-nums">
            <span className="text-[11px] text-slate-500 block uppercase">Ranked Score</span>
            <span className="text-2xl font-bold text-rose-700">0 / 100</span>
          </div>
        </div>

        <div className="p-4 bg-rose-50 border border-rose-200 rounded-lg space-y-2 text-xs">
          <div className="font-bold text-rose-950">
            Cancellation Reason: {cancellationInfo.reason}
          </div>
          <div className="text-rose-900">
            <strong>Violation Type:</strong>{' '}
            <span className="font-mono uppercase">{cancellationInfo.violationType.replace(/_/g, ' ')}</span>
          </div>
          <div className="text-rose-800">
            <strong>Proctor Evidence:</strong> {cancellationInfo.evidence}
          </div>
        </div>

        <div className="space-y-2">
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Recorded Integrity Audit Trail ({violationEvents.length})
          </h4>
          <div className="space-y-1.5 max-h-48 overflow-y-auto">
            {violationEvents.map((ev) => (
              <div
                key={ev.id}
                className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg flex items-center justify-between gap-3 text-xs"
              >
                <div>
                  <span className="font-semibold text-slate-900">{ev.reason}</span>
                  <span className="block text-[11px] text-slate-600">{ev.evidence}</span>
                </div>
                <span className="font-mono text-[11px] text-slate-500 shrink-0 tabular-nums">
                  {ev.timestamp}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="flex justify-end pt-2 border-t border-slate-200">
          <button
            type="button"
            onClick={() => void handleLaunchCodingArena()}
            className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset &amp; Re-Proctor New Session</span>
          </button>
        </div>
      </div>
    );
  }

  // =========================================================================
  // RENDER: COMPLETED ARENA SUMMARY
  // =========================================================================
  if (arenaPhase === 'completed' && finalSummary) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
              <Trophy className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-slate-900">
                Coding Arena Completed &amp; Ranked
              </h3>
              <p className="text-xs text-slate-600">
                {candidate.name} &bull; {finalSummary.domainLabel} &bull; Synced to AI Interview Pipeline &amp; Leaderboard
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void handleLaunchCodingArena()}
            className="px-3.5 py-2 bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Run New Coding Round</span>
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 font-mono tabular-nums">
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
            <span className="text-[10px] font-sans uppercase font-bold text-slate-500 block">
              Coding Score
            </span>
            <span className="text-xl font-bold text-indigo-700">{finalSummary.totalScore}/100</span>
          </div>
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
            <span className="text-[10px] font-sans uppercase font-bold text-slate-500 block">
              Arena Points
            </span>
            <span className="text-xl font-bold text-slate-900">{finalSummary.arenaPoints} pts</span>
          </div>
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
            <span className="text-[10px] font-sans uppercase font-bold text-slate-500 block">
              Solved / Attempted
            </span>
            <span className="text-xl font-bold text-emerald-700">
              {finalSummary.solvedCount}/{finalSummary.attemptedCount}
            </span>
          </div>
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
            <span className="text-[10px] font-sans uppercase font-bold text-slate-500 block">
              Peak Difficulty
            </span>
            <span className="text-lg font-bold text-slate-900">
              {finalSummary.highestDifficultyCleared}
            </span>
          </div>
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
            <span className="text-[10px] font-sans uppercase font-bold text-slate-500 block">
              Trust Index
            </span>
            <span className="text-xl font-bold text-emerald-700">
              {finalSummary.integrityTrustIndex}%
            </span>
          </div>
        </div>

        {finalSummary.attempts.length > 0 && (
          <div className="space-y-2">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Problem-by-Problem Breakdown
            </h4>
            <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg overflow-hidden">
              {finalSummary.attempts.map((att) => (
                <div
                  key={att.problemId}
                  className="px-4 py-3 bg-white flex flex-wrap items-center justify-between gap-3 text-xs"
                >
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 text-slate-700 text-[10px] font-bold">
                        L{att.difficultyLevel} {att.difficulty}
                      </span>
                      <span className="font-bold text-slate-900">{att.title}</span>
                    </div>
                    <p className="text-[11px] text-slate-500 font-mono">
                      Complexity: {att.estimatedTimeComplexity} &bull; {att.passedTests}/
                      {att.totalTests} tests &bull; {att.executionTimeMs}ms VM &bull; {att.elapsedSec}s elapsed
                    </p>
                  </div>
                  <div className="flex items-center gap-3 font-mono tabular-nums">
                    <span className="font-bold text-slate-800">+{att.pointsAwarded} pts</span>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                        att.solved
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : 'bg-amber-50 text-amber-800 border border-amber-200'
                      }`}
                    >
                      {att.solved ? 'SOLVED' : 'PARTIAL'}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  // =========================================================================
  // RENDER: ACTIVE HACKERRANK / LEETCODE SPLIT WORKSPACE
  // =========================================================================
  const earnedPoints = attempts.reduce((acc, a) => acc + a.pointsAwarded, 0);
  const solvedCount = attempts.filter((a) => a.solved).length;

  return (
    <div className="space-y-4">
      {currentProblem && currentProblem.domain !== detectedDomain.domain && (
        <div className="bg-indigo-50 border border-indigo-200 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs text-indigo-950">
          <span>
            Resume stack changed to <strong>{detectedDomain.domainLabel}</strong> — re-adapt active challenge?
          </span>
          <button
            type="button"
            onClick={() =>
              void loadProblemForLevel(
                currentLevel,
                [...attempts.map((a) => a.title), currentProblem.title],
                detectedDomain.domain
              )
            }
            className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg font-semibold cursor-pointer"
          >
            Re-Adapt Problem to {detectedDomain.domainLabel}
          </button>
        </div>
      )}

      {/* Top Arena Status & Proctor Telemetry Bar */}
      <div className="bg-slate-900 text-white border border-slate-800 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <span className="px-2 py-0.5 rounded bg-indigo-600 text-white font-bold uppercase tracking-wider text-[10px]">
            {detectedDomain.domainLabel}
          </span>
          <span className="font-mono tabular-nums font-bold text-slate-100 flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-slate-400" />
            {formatClock(roundSeconds)}
          </span>
          <span className="text-slate-600">|</span>
          <span className="font-mono tabular-nums text-emerald-300 font-semibold">
            Solved: {solvedCount} &bull; Score: {earnedPoints} pts
          </span>
        </div>

        {/* Difficulty Progression Stepper */}
        <div className="flex items-center gap-1.5 text-[11px] font-mono">
          {([1, 2, 3, 4] as const).map((lvl) => {
            const labels: Record<1 | 2 | 3 | 4, string> = {
              1: 'L1 Easy',
              2: 'L2 Med',
              3: 'L3 Hard',
              4: 'L4 Expert',
            };
            const isCurrent = currentLevel === lvl;
            const isCleared = attempts.some((a) => a.difficultyLevel === lvl && a.solved);
            return (
              <span
                key={lvl}
                className={`px-2 py-0.5 rounded border ${
                  isCurrent
                    ? 'bg-indigo-600 border-indigo-400 text-white font-bold'
                    : isCleared
                      ? 'bg-emerald-900/60 border-emerald-500/60 text-emerald-300'
                      : 'bg-slate-800 border-slate-700 text-slate-400'
                }`}
              >
                {labels[lvl]}
              </span>
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void enterFullscreen()}
            className={`px-2.5 py-1.5 border rounded-lg text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer ${
              fullscreenStatus === 'locked'
                ? 'bg-emerald-950/60 border-emerald-500/50 text-emerald-300'
                : fullscreenStatus === 'exited_warning'
                  ? 'bg-rose-600 hover:bg-rose-700 border-rose-400 text-white animate-pulse'
                  : 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-amber-300'
            }`}
          >
            {fullscreenStatus === 'locked' ? (
              <Lock className="w-3 h-3" />
            ) : (
              <Maximize2 className="w-3 h-3" />
            )}
            <span>
              {fullscreenStatus === 'locked'
                ? 'Fullscreen Locked'
                : fullscreenStatus === 'exited_warning'
                  ? `Restore Fullscreen (${reenterCountdownSec ?? 0}s)`
                  : 'Lock Fullscreen'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => finalizeCompletedRound(attempts)}
            className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <Flag className="w-3.5 h-3.5 text-emerald-400" />
            <span>Finish &amp; Rank Round</span>
          </button>
        </div>
      </div>

      {/* Mandatory Fullscreen Lock Warning Overlay */}
      {fullscreenStatus === 'exited_warning' && (
        <div className="p-4 bg-rose-950 text-white border-2 border-rose-500 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
            <div className="text-xs space-y-1">
              <div className="font-bold text-sm text-rose-200">
                Fullscreen Lock Broken ({fullscreenExitCount}/{MAX_FULLSCREEN_EXITS_BEFORE_CANCEL}) — Editor Paused
              </div>
              <p className="text-rose-100">
                Mandatory Fullscreen mode was exited. Restore Fullscreen within{' '}
                <strong className="font-mono text-white">{reenterCountdownSec ?? 0}s</strong> or this coding assessment will be automatically cancelled and disqualified.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void enterFullscreen()}
            className="px-4 py-2 bg-rose-600 hover:bg-rose-500 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0"
          >
            <Maximize2 className="w-3.5 h-3.5" />
            <span>Restore Fullscreen Now</span>
          </button>
        </div>
      )}

      {/* Active Proctor Warning Banner */}
      {proctorWarningBanner && (
        <div className="p-3 bg-rose-50 border border-rose-300 rounded-lg text-xs text-rose-900 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 font-semibold">
            <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0" />
            <span>{proctorWarningBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setProctorWarningBanner(null)}
            className="text-rose-700 font-bold cursor-pointer shrink-0"
          >
            Acknowledge
          </button>
        </div>
      )}

      {problemLoadError && (
        <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900">
          {problemLoadError}
        </div>
      )}

      {/* Split Workspace: Left Problem + Proctor Feed | Right Code Editor + Test Console */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* LEFT PANE (5 cols) */}
        <div className="lg:col-span-5 space-y-4">
          {/* Problem Card */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            {isLoadingProblem || !currentProblem ? (
              <div className="py-16 text-center space-y-2 text-xs text-slate-500">
                <Sparkles className="w-6 h-6 text-indigo-600 mx-auto animate-spin" />
                <p className="font-semibold text-slate-800">
                  Synthesizing Level {currentLevel} {detectedDomain.domainLabel} challenge...
                </p>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-200 pb-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 mb-1">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase border ${
                          currentProblem.difficulty === 'Easy'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : currentProblem.difficulty === 'Medium'
                              ? 'bg-amber-50 text-amber-800 border-amber-200'
                              : currentProblem.difficulty === 'Hard'
                                ? 'bg-rose-50 text-rose-700 border-rose-200'
                                : 'bg-purple-50 text-purple-800 border-purple-200'
                        }`}
                      >
                        {currentProblem.difficulty} (+{currentProblem.pointsWeight} pts)
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-semibold border ${
                          currentProblem.source === 'company_bank'
                            ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                            : 'bg-slate-50 text-slate-600 border-slate-200'
                        }`}
                      >
                        {currentProblem.source === 'company_bank'
                          ? 'Company Proprietary Problem'
                          : 'Runtime AI Generated'}
                      </span>
                      <span className="text-[11px] font-mono text-slate-500 tabular-nums">
                        Problem Elapsed: {formatClock(problemElapsedSec)}
                      </span>
                    </div>
                    <h4 className="text-base font-bold text-slate-900">{currentProblem.title}</h4>
                  </div>
                </div>

                <div className="text-xs text-slate-700 leading-relaxed whitespace-pre-wrap">
                  {currentProblem.problemStatement}
                </div>

                {currentProblem.examples.length > 0 && (
                  <div className="space-y-2">
                    <h5 className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      Examples
                    </h5>
                    {currentProblem.examples.map((ex, i) => (
                      <div
                        key={i}
                        className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-[11px] font-mono space-y-1 text-slate-800"
                      >
                        <div>
                          <span className="text-slate-500">Input:</span> {ex.input}
                        </div>
                        <div>
                          <span className="text-slate-500">Output:</span> {ex.output}
                        </div>
                        {ex.explanation && (
                          <div className="font-sans text-slate-600 pt-0.5">{ex.explanation}</div>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {currentProblem.constraints.length > 0 && (
                  <div className="space-y-1">
                    <h5 className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      Constraints
                    </h5>
                    <ul className="list-disc list-inside text-[11px] text-slate-600 space-y-0.5 font-mono">
                      {currentProblem.constraints.map((c, idx) => (
                        <li key={idx}>{c}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {currentProblem.interviewerHint && (
                  <div className="p-2.5 bg-indigo-50/70 border border-indigo-200 rounded-lg text-[11px] text-indigo-900">
                    <strong>AI Interviewer Hint:</strong> {currentProblem.interviewerHint}
                  </div>
                )}

                <div className="text-[10px] text-slate-400 pt-1 border-t border-slate-100 flex items-center justify-between gap-2">
                  <span>{currentProblem.engine}</span>
                  <span>
                    {visibleTests.length} visible +{' '}
                    {hiddenCount > 0
                      ? `${hiddenCount} hidden edge-case tests armed (server-side on submit)`
                      : '0 hidden tests'}
                  </span>
                </div>
              </>
            )}
          </div>

          {/* Live Proctor Camera & Guardrails Card */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between text-xs">
              <div className="font-bold text-slate-900 flex items-center gap-1.5">
                <Eye className="w-4 h-4 text-emerald-600" />
                <span>Anti-Cheat Vision &amp; Behavior Guard</span>
              </div>
              <span className="text-[11px] font-mono text-slate-500">{cameraStatusText}</span>
            </div>

            <div className="grid grid-cols-12 gap-3 items-center">
              <div className="col-span-5 relative aspect-video bg-slate-950 rounded-lg overflow-hidden border border-slate-800 flex items-center justify-center">
                <video
                  ref={videoRef}
                  playsInline
                  autoPlay
                  muted
                  className={`w-full h-full object-cover ${!cameraActive ? 'hidden' : ''}`}
                />
                {!cameraActive && (
                  <button
                    type="button"
                    onClick={() => void startProctorCamera()}
                    className="px-2 py-1 bg-slate-800 hover:bg-slate-700 text-white rounded text-[10px] font-semibold flex items-center gap-1 cursor-pointer"
                  >
                    <Camera className="w-3 h-3" />
                    <span>Enable Cam</span>
                  </button>
                )}
                <canvas ref={motionCanvasRef} className="hidden" />
                <canvas ref={snapshotCanvasRef} className="hidden" />
              </div>

              <div className="col-span-7 grid grid-cols-2 gap-2 text-[11px] font-mono tabular-nums">
                <div className="p-2 bg-slate-50 border border-slate-200 rounded">
                  <span className="text-[10px] font-sans text-slate-500 block">Tab Switches</span>
                  <span
                    className={`font-bold ${
                      tabSwitchCount > 0 ? 'text-rose-600' : 'text-emerald-700'
                    }`}
                  >
                    {tabSwitchCount} / {MAX_TAB_SWITCHES_BEFORE_CANCEL}
                  </span>
                </div>
                <div className="p-2 bg-slate-50 border border-slate-200 rounded">
                  <span className="text-[10px] font-sans text-slate-500 block">Fullscreen Exits</span>
                  <span
                    className={`font-bold ${
                      fullscreenExitCount > 0 ? 'text-rose-600' : 'text-emerald-700'
                    }`}
                  >
                    {fullscreenExitCount} / {MAX_FULLSCREEN_EXITS_BEFORE_CANCEL}
                  </span>
                </div>
                <div className="p-2 bg-slate-50 border border-slate-200 rounded">
                  <span className="text-[10px] font-sans text-slate-500 block">Blocked Pastes</span>
                  <span
                    className={`font-bold ${
                      blockedPasteCount > 0 ? 'text-amber-700' : 'text-emerald-700'
                    }`}
                  >
                    {blockedPasteCount} blocked
                  </span>
                </div>
                <div className="p-2 bg-slate-50 border border-slate-200 rounded">
                  <span className="text-[10px] font-sans text-slate-500 block">DevTools / Resize</span>
                  <span
                    className={`font-bold ${
                      tamperEventsCount > 0 ? 'text-rose-600' : 'text-emerald-700'
                    }`}
                  >
                    {tamperEventsCount} / {MAX_TAMPER_STRIKES_BEFORE_CANCEL}
                  </span>
                </div>
                <div className="p-2 bg-slate-50 border border-slate-200 rounded">
                  <span className="text-[10px] font-sans text-slate-500 block">Neck/Body Shift</span>
                  <span
                    className={`font-bold ${
                      motionScore > 30 || headShiftScore > 28
                        ? 'text-rose-600'
                        : 'text-slate-900'
                    }`}
                  >
                    {Math.max(motionScore, headShiftScore).toFixed(0)} / 100
                  </span>
                </div>
                <div className="p-2 bg-slate-50 border border-slate-200 rounded">
                  <span className="text-[10px] font-sans text-slate-500 block">Phone Scan</span>
                  <span className="font-bold text-emerald-700">
                    {lastVisionAnalysis
                      ? lastVisionAnalysis.phoneDetected
                        ? 'PHONE FLAGGED'
                        : 'Clear'
                      : 'Active'}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* RIGHT PANE: CODE EDITOR + SANDBOX CONSOLE (7 cols) */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
          {/* Editor Toolbar */}
          <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2">
              <select
                value={language}
                onChange={(e) =>
                  handleLanguageChange(e.target.value as 'typescript' | 'javascript')
                }
                aria-label="Coding Language"
                className="bg-white border border-slate-300 rounded-lg px-2.5 py-1 font-mono font-semibold text-slate-800 text-xs"
              >
                <option value="typescript">TypeScript (Node V8)</option>
                <option value="javascript">JavaScript (Node V8)</option>
              </select>
              {currentProblem && (
                <button
                  type="button"
                  onClick={() => setCode(currentProblem.starterTemplates[language])}
                  className="px-2 py-1 text-slate-600 hover:text-slate-900 text-[11px] font-medium cursor-pointer"
                >
                  Reset Template
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleManualSkipToNext()}
                disabled={isLoadingProblem || isSubmitting}
                className="px-2.5 py-1.5 bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 rounded-lg text-xs font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-50"
              >
                <SkipForward className="w-3.5 h-3.5" />
                <span>{currentLevel >= 4 ? 'Finish' : 'Next Tier'}</span>
              </button>

              <button
                type="button"
                onClick={() => void handleRunSampleTests()}
                disabled={isRunningTests || isSubmitting || !currentProblem}
                className="px-3 py-1.5 bg-slate-800 hover:bg-slate-900 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Play className="w-3.5 h-3.5" />
                <span>{isRunningTests ? 'Running...' : 'Run Sample Tests'}</span>
              </button>

              <button
                type="button"
                onClick={() => void handleSubmitAndEscalate()}
                disabled={isSubmitting || !currentProblem}
                className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                <span>
                  {isSubmitting
                    ? 'Evaluating...'
                    : currentLevel >= 4
                      ? 'Submit Final'
                      : 'Submit & Escalate'}
                </span>
              </button>
            </div>
          </div>

          {/* Code Editor Surface */}
          <div className="bg-slate-950 p-3 relative">
            <div className="mb-2 flex items-center justify-between text-[10px] font-mono text-slate-400 border-b border-slate-800/80 pb-1.5">
              <span className="flex items-center gap-1.5 text-emerald-400">
                <Lock className="w-3 h-3" />
                <span>External Paste Blocked &bull; DevTools &amp; Resize Tamper Guard Active</span>
              </span>
              <span>{blockedPasteCount > 0 ? `${blockedPasteCount} paste attempt(s) blocked` : 'Protected Buffer'}</span>
            </div>
            <textarea
              value={code}
              onChange={(e) => setCode(e.target.value)}
              onCopy={handleProtectedCopyOrCut}
              onCut={handleProtectedCopyOrCut}
              onPaste={handleProtectedPaste}
              onDrop={handleProtectedDrop}
              readOnly={fullscreenStatus === 'exited_warning'}
              spellCheck={false}
              rows={15}
              aria-label="Coding Editor"
              className="w-full bg-slate-950 text-emerald-300 font-mono text-xs leading-relaxed focus:outline-none resize-y"
            />
          </div>

          {/* AI Interviewer Signal Bar */}
          <div className="px-4 py-2 bg-indigo-50/60 border-y border-indigo-100 flex items-center gap-2 text-xs text-indigo-950">
            <Bot className="w-4 h-4 text-indigo-600 shrink-0" />
            <span className="truncate font-medium">{interviewerMessage}</span>
          </div>

          {/* Bottom Console Tabs */}
          <div className="p-4 space-y-3 bg-white">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2 text-xs">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setConsoleTab('cases')}
                  className={`px-2.5 py-1 rounded font-semibold cursor-pointer ${
                    consoleTab === 'cases'
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Test Cases
                </button>
                <button
                  type="button"
                  onClick={() => setConsoleTab('stdout')}
                  className={`px-2.5 py-1 rounded font-semibold cursor-pointer ${
                    consoleTab === 'stdout'
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-600 hover:text-slate-900'
                  }`}
                >
                  VM Output
                </button>
                <button
                  type="button"
                  onClick={() => setConsoleTab('agent')}
                  className={`px-2.5 py-1 rounded font-semibold cursor-pointer ${
                    consoleTab === 'agent'
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Code Verifier Diagnosis
                </button>
              </div>

              {executionResult && (
                <span
                  className={`font-mono text-xs font-bold tabular-nums ${
                    executionResult.success ? 'text-emerald-700' : 'text-rose-700'
                  }`}
                >
                  {executionResult.totalPassed}/{executionResult.totalTests} Passed (
                  {executionResult.executionTimeMs}ms)
                </span>
              )}
            </div>

            {consoleTab === 'cases' && (
              <div className="space-y-2 max-h-56 overflow-y-auto">
                {(executionResult?.testResults && executionResult.testResults.length > 0
                  ? executionResult.testResults
                  : visibleTests.map((t) => ({
                      id: t.id,
                      description: t.description,
                      input: t.input,
                      expected: t.expected,
                      actual: 'Not executed yet',
                      passed: false,
                      durationMs: undefined,
                      isEdgeCase: t.isEdgeCase,
                    }))
                ).map((tr, i) => {
                  const ran = Boolean(executionResult);
                  return (
                    <div
                      key={tr.id || i}
                      className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs flex items-start justify-between gap-2"
                    >
                      <div className="space-y-0.5 min-w-0">
                        <div className="flex items-center gap-2">
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold ${
                              !ran
                                ? 'bg-slate-200 text-slate-700'
                                : tr.passed
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : 'bg-rose-100 text-rose-800'
                            }`}
                          >
                            {!ran ? 'READY' : tr.passed ? 'PASS' : 'FAIL'}
                          </span>
                          <span className="font-semibold text-slate-900">{tr.description}</span>
                        </div>
                        <div className="text-[11px] font-mono text-slate-600 truncate">
                          Input: {tr.input} | Expected: {tr.expected}
                          {ran ? ` | Actual: ${tr.actual}` : ''}
                        </div>
                      </div>
                      {typeof tr.durationMs === 'number' && (
                        <span className="font-mono text-[10px] text-slate-500 tabular-nums shrink-0">
                          {tr.durationMs}ms
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {consoleTab === 'stdout' && (
              <pre className="p-3 bg-slate-900 text-slate-200 rounded-lg font-mono text-[11px] max-h-56 overflow-y-auto whitespace-pre-wrap">
                {executionResult?.stdout || 'Click "Run Sample Tests" or "Submit & Escalate" to execute inside the Node V8 VM.'}
              </pre>
            )}

            {consoleTab === 'agent' && (
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs space-y-2">
                {verifierReport ? (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-slate-900">{verifierReport.headline}</span>
                      <span className="font-mono text-[11px] text-indigo-700 font-bold">
                        {verifierReport.estimatedTimeComplexity} &bull; {verifierReport.recommendedCodingScoreOutOf10}/10
                      </span>
                    </div>
                    <p className="text-slate-700">{verifierReport.failingDiagnosis}</p>
                    {verifierReport.recruiterNotesBullets.length > 0 && (
                      <ul className="list-disc list-inside text-[11px] text-slate-600 space-y-0.5">
                        {verifierReport.recruiterNotesBullets.map((b, i) => (
                          <li key={i}>{b}</li>
                        ))}
                      </ul>
                    )}
                  </>
                ) : (
                  <p className="text-slate-500">
                    Submit your solution to receive complexity analysis and edge-case feedback from the Code Verifier Agent.
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
