import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  Camera,
  CheckCircle2,
  Clock,
  Code,
  FileText,
  Lock,
  Maximize2,
  Mic,
  MicOff,
  Play,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Terminal,
  Volume2,
  VolumeX,
  XCircle,
} from 'lucide-react';
import {
  fetchGuestPortalSessionApi,
  GuestPortalPublicSession,
  requestGuestConductorProbeApi,
  runGuestSandboxCodeApi,
  submitGuestPortalAssessmentApi,
} from '../services/guestPortalApi';
import { reportCodingTamperApi } from '../services/codingPortalApi';
import {
  useStrictProctorLock,
  type StrictProctorViolationPayload,
} from '../hooks/useStrictProctorLock';
import type {
  GuestAnswerRecord,
  GuestIntegrityEvent,
  GuestPortalQuestion,
  ProctorViolationType,
} from '../types';

interface GuestCandidatePortalProps {
  token: string;
}

type PortalStage = 'loading' | 'error' | 'lobby' | 'active' | 'submitting' | 'submitted' | 'cancelled';

export const GuestCandidatePortal: React.FC<GuestCandidatePortalProps> = ({ token }) => {
  const [stage, setStage] = useState<PortalStage>('loading');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [session, setSession] = useState<GuestPortalPublicSession | null>(null);

  // Interview runtime state
  const [currentIdx, setCurrentIdx] = useState<number>(0);
  const [answerText, setAnswerText] = useState<string>('');
  const [codeText, setCodeText] = useState<string>('');
  const [answerMode, setAnswerMode] = useState<'voice' | 'text' | 'code'>('text');
  const [elapsedSec, setElapsedSec] = useState<number>(0);
  const [questionStartSec, setQuestionStartSec] = useState<number>(0);

  // Conductor Agent Turn State
  const [isProbingTurn, setIsProbingTurn] = useState<boolean>(false);
  const [conductorAck, setConductorAck] = useState<string | null>(null);
  const [activeFollowUpQuestion, setActiveFollowUpQuestion] = useState<string | null>(null);
  const [pendingMainAnswer, setPendingMainAnswer] = useState<string>('');
  const [pendingCodeSummary, setPendingCodeSummary] =
    useState<GuestAnswerRecord['codeExecutionSummary']>(undefined);
  const [isRunningGuestCode, setIsRunningGuestCode] = useState<boolean>(false);
  const [guestCodeExecResult, setGuestCodeExecResult] = useState<{
    success: boolean;
    language: string;
    runtimeEngine: string;
    stdout: string;
    executionTimeMs: number;
    compileError?: string;
    totalPassed: number;
    totalTests: number;
    testResults: Array<{
      id?: string;
      description: string;
      input: string;
      expected: string;
      actual: string;
      passed: boolean;
      durationMs?: number;
      isEdgeCase?: boolean;
    }>;
  } | null>(null);

  // Completed answers array
  const [answersRecord, setAnswersRecord] = useState<GuestAnswerRecord[]>([]);
  const [receiptCode, setReceiptCode] = useState<string | null>(null);
  const [submittedAtIso, setSubmittedAtIso] = useState<string | null>(null);

  // Camera, Mic & Voice AI
  const [isCameraActive, setIsCameraActive] = useState<boolean>(false);
  const [cameraVerified, setCameraVerified] = useState<boolean>(false);
  const [cameraStatusText, setCameraStatusText] = useState<string>('Camera not enabled yet');
  const [isVoiceEnabled, setIsVoiceEnabled] = useState<boolean>(true);
  const [isListening, setIsListening] = useState<boolean>(false);
  const [speechNotice, setSpeechNotice] = useState<string>('Click microphone to dictate or type below.');

  // Environmental Integrity Telemetry
  const [tabSwitches, setTabSwitches] = useState<number>(0);
  const [pasteCount, setPasteCount] = useState<number>(0);
  const [integrityEvents, setIntegrityEvents] = useState<GuestIntegrityEvent[]>([]);
  const [proctorCancelReason, setProctorCancelReason] = useState<{
    reason: string;
    evidence: string;
  } | null>(null);

  // Candidate Privacy & Consent
  const [consentAutoEval, setConsentAutoEval] = useState<boolean>(false);
  const [consentTalentPool, setConsentTalentPool] = useState<boolean>(false);
  const [consentTimestampIso, setConsentTimestampIso] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recognitionRef = useRef<any>(null);
  const answersRecordRef = useRef<GuestAnswerRecord[]>([]);
  answersRecordRef.current = answersRecord;

  const questions: GuestPortalQuestion[] = session?.questions || [];
  const currentQuestion = questions[currentIdx] || null;

  // Load locked guest session from backend
  useEffect(() => {
    let cancelled = false;
    setStage('loading');
    setErrorMsg(null);

    fetchGuestPortalSessionApi(token)
      .then((data) => {
        if (cancelled) return;
        setSession(data);
        if (data.status === 'completed') {
          setSubmittedAtIso(data.submittedAt || null);
          setStage('submitted');
          return;
        }
        const firstQ = data.questions?.[0];
        if (firstQ) {
          if (firstQ.answerType === 'code') {
            setAnswerMode('code');
            setCodeText(firstQ.starterCode || '');
          } else {
            setAnswerMode('text');
          }
        }
        setStage('lobby');
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setErrorMsg(
          err instanceof Error
            ? err.message
            : 'Unable to load this candidate interview portal link.'
        );
        setStage('error');
      });

    return () => {
      cancelled = true;
    };
  }, [token]);

  // Attach media stream whenever video element mounts
  useEffect(() => {
    if (videoRef.current && streamRef.current) {
      videoRef.current.srcObject = streamRef.current;
    }
  }, [stage, isCameraActive]);

  // Cleanup camera & speech on unmount
  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // ignore
        }
      }
      if (window.speechSynthesis) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  // Assessment timer
  useEffect(() => {
    if (stage !== 'active') return;
    const timer = setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [stage]);

  // Real environmental integrity monitoring during active locked interview
  useEffect(() => {
    if (stage !== 'active') return;

    const handleVisibility = () => {
      const ts = new Date().toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });
      if (document.hidden) {
        setTabSwitches((prev) => prev + 1);
        setIntegrityEvents((prev) => [
          ...prev,
          {
            id: `int-${Date.now()}`,
            timestamp: ts,
            type: 'tab_switch',
            details: 'Candidate switched browser tab or minimized the assessment window.',
          },
        ]);
      } else {
        setIntegrityEvents((prev) => [
          ...prev,
          {
            id: `int-${Date.now()}-r`,
            timestamp: ts,
            type: 'focus_restored',
            details: 'Assessment window focus restored.',
          },
        ]);
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [stage]);

  const speakPrompt = useCallback(
    (text: string) => {
      if (!isVoiceEnabled || !window.speechSynthesis || !text.trim()) return;
      try {
        window.speechSynthesis.cancel();
        const utt = new SpeechSynthesisUtterance(text);
        utt.rate = 1.02;
        window.speechSynthesis.speak(utt);
      } catch {
        // ignore speech synthesis failures
      }
    },
    [isVoiceEnabled]
  );

  const enableCameraAndMic = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
      setIsCameraActive(true);
      setCameraVerified(true);
      setCameraStatusText('Webcam & Microphone Verified');
    } catch {
      setIsCameraActive(false);
      setCameraVerified(false);
      setCameraStatusText('Camera unavailable — continuing with verified browser focus monitor.');
    }
  };

  const handleGuestStrictViolation = useCallback(
    (payload: StrictProctorViolationPayload) => {
      const ts = new Date().toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });
      const mappedType: GuestIntegrityEvent['type'] =
        payload.violationType === 'clipboard_paste'
          ? 'paste_detected'
          : payload.violationType;

      if (payload.violationType === 'clipboard_paste') {
        setPasteCount((prev) => prev + 1);
      }
      setIntegrityEvents((prev) => [
        ...prev,
        {
          id: `strict-${payload.violationType}-${Date.now()}`,
          timestamp: ts,
          type: mappedType,
          details: `${payload.reason} (${payload.evidence})`,
        },
      ]);
      setErrorMsg(`${payload.reason} — ${payload.evidence}`);

      void reportCodingTamperApi({
        candidateId: token.slice(0, 16),
        candidateName: session?.candidateFirstName || 'Guest Candidate',
        violationType: payload.violationType,
        severity: payload.severity,
        reason: payload.reason,
        evidence: payload.evidence,
      });
    },
    [session?.candidateFirstName, token]
  );

  const handleGuestStrictCancel = useCallback(
    (payload: {
      violationType: ProctorViolationType;
      reason: string;
      evidence: string;
    }) => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
      if (typeof document !== 'undefined' && document.fullscreenElement) {
        void document.exitFullscreen().catch(() => {});
      }
      if (window.speechSynthesis) window.speechSynthesis.cancel();
      setProctorCancelReason({ reason: payload.reason, evidence: payload.evidence });
      setStage('cancelled');
    },
    []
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
    isActive: stage === 'active',
    maxFullscreenExits: 2,
    maxTamperStrikesBeforeCancel: 3,
    fullscreenGraceSeconds: 12,
    onViolation: handleGuestStrictViolation,
    onCancelAssessment: handleGuestStrictCancel,
  });

  const handleStartAssessment = async () => {
    if (!consentAutoEval) {
      setErrorMsg('Please confirm automated assessment consent above before beginning.');
      return;
    }
    setErrorMsg(null);
    resetProctorCounters();
    setConsentTimestampIso(new Date().toISOString());
    await enterFullscreen();
    if (!isCameraActive) {
      await enableCameraAndMic();
    }
    setStage('active');
    setElapsedSec(0);
    setQuestionStartSec(0);
    if (questions[0]) {
      speakPrompt(questions[0].question);
    }
  };

  const handleToggleListening = () => {
    if (isListening && recognitionRef.current) {
      recognitionRef.current.stop();
      setIsListening(false);
      return;
    }

    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setSpeechNotice('Voice dictation is not supported in this browser; please type your answer.');
      return;
    }

    try {
      const rec = new SpeechRecognition();
      rec.lang = 'en-US';
      rec.continuous = true;
      rec.interimResults = true;
      rec.onstart = () => {
        setIsListening(true);
        setSpeechNotice('Listening to your microphone...');
      };
      rec.onresult = (event: any) => {
        let transcript = '';
        for (let i = 0; i < event.results.length; i++) {
          transcript += event.results[i][0].transcript;
        }
        setAnswerText(transcript.trim());
      };
      rec.onerror = () => {
        setIsListening(false);
        setSpeechNotice('Microphone dictation paused. You may edit or type below.');
      };
      rec.onend = () => {
        setIsListening(false);
        setSpeechNotice('Dictation captured.');
      };
      recognitionRef.current = rec;
      rec.start();
    } catch {
      setIsListening(false);
    }
  };

  const finalizeAndSubmitPortal = async (finalAnswers: GuestAnswerRecord[]) => {
    setStage('submitting');
    setErrorMsg(null);
    void exitFullscreenSafely();
    if (window.speechSynthesis) window.speechSynthesis.cancel();
    if (isListening && recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
    }

    try {
      const receipt = await submitGuestPortalAssessmentApi(token, {
        durationSeconds: Math.max(15, elapsedSec),
        answers: finalAnswers,
        integrity: {
          tabSwitches,
          pasteCount: Math.max(pasteCount, blockedPasteCount),
          fullscreenExits: fullscreenExitCount,
          tamperEventsCount,
          cameraVerified,
          events: integrityEvents,
        },
        consent: {
          automatedEvaluation: consentAutoEval,
          recordingAndTranscript: cameraVerified || isCameraActive,
          talentPoolRetention: consentTalentPool,
          consentedAt: consentTimestampIso || new Date().toISOString(),
        },
      });
      setReceiptCode(receipt.receiptCode);
      setSubmittedAtIso(receipt.submittedAt);
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
      setStage('submitted');
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to submit assessment right now. Please retry.'
      );
      setStage('active');
    }
  };

  const handleRunGuestCode = async () => {
    if (!currentQuestion || !codeText.trim() || isRunningGuestCode) return undefined;
    setIsRunningGuestCode(true);
    setErrorMsg(null);
    try {
      const execution = await runGuestSandboxCodeApi(token, {
        questionId: currentQuestion.id,
        code: codeText,
        language: currentQuestion.codeLanguage || 'typescript',
      });
      setGuestCodeExecResult(execution);
      return execution;
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to execute code in sandbox right now.'
      );
      return undefined;
    } finally {
      setIsRunningGuestCode(false);
    }
  };

  const advanceOrFinish = async (updatedRecords: GuestAnswerRecord[]) => {
    setConductorAck(null);
    setActiveFollowUpQuestion(null);
    setPendingMainAnswer('');
    setPendingCodeSummary(undefined);
    setGuestCodeExecResult(null);
    setAnswerText('');

    if (currentIdx < questions.length - 1) {
      const nextIdx = currentIdx + 1;
      const nextQ = questions[nextIdx];
      setCurrentIdx(nextIdx);
      setQuestionStartSec(elapsedSec);
      if (nextQ.answerType === 'code') {
        setAnswerMode('code');
        setCodeText(nextQ.starterCode || '');
      } else {
        setAnswerMode('text');
        setCodeText('');
      }
      speakPrompt(nextQ.question);
    } else {
      await finalizeAndSubmitPortal(updatedRecords);
    }
  };

  const handleSubmitCurrentResponse = async () => {
    if (!currentQuestion || isProbingTurn) return;

    let effectiveCodeExec = guestCodeExecResult;
    const guestLang = (currentQuestion.codeLanguage || 'typescript').toLowerCase();
    if (
      answerMode === 'code' &&
      !activeFollowUpQuestion &&
      !effectiveCodeExec &&
      codeText.trim() &&
      (guestLang === 'typescript' || guestLang === 'javascript')
    ) {
      const ran = await handleRunGuestCode();
      if (ran) effectiveCodeExec = ran;
    }

    const codeExecSummary: GuestAnswerRecord['codeExecutionSummary'] = effectiveCodeExec
      ? {
          passed: effectiveCodeExec.totalPassed,
          total: effectiveCodeExec.totalTests,
          executionTimeMs: effectiveCodeExec.executionTimeMs,
          language: effectiveCodeExec.language,
          compileError: effectiveCodeExec.compileError,
        }
      : pendingCodeSummary;

    const combinedResponse =
      answerMode === 'code'
        ? `${codeText}\n\n[Explanation]: ${answerText}`.trim()
        : answerText.trim();

    if (!combinedResponse) return;

    if (isListening && recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
      setIsListening(false);
    }

    const turnDuration = Math.max(5, elapsedSec - questionStartSec);

    // Completing follow-up probe turn
    if (activeFollowUpQuestion) {
      const record: GuestAnswerRecord = {
        questionId: currentQuestion.id,
        category: currentQuestion.category,
        question: currentQuestion.question,
        answerText: pendingMainAnswer,
        answerMode,
        followUpQuestion: activeFollowUpQuestion,
        followUpAnswer: combinedResponse,
        durationSec: turnDuration,
        ...(codeExecSummary ? { codeExecutionSummary: codeExecSummary } : {}),
      };
      const nextRecords = [...answersRecord, record];
      setAnswersRecord(nextRecords);
      await advanceOrFinish(nextRecords);
      return;
    }

    // Standard turn: check with Guest Conductor Agent for acknowledgment + optional live follow-up probe
    setIsProbingTurn(true);
    setErrorMsg(null);
    try {
      const probe = await requestGuestConductorProbeApi(token, {
        questionId: currentQuestion.id,
        candidateAnswer: combinedResponse,
      });

      if (probe.needsFollowUp && probe.followUpQuestion.trim()) {
        setPendingMainAnswer(combinedResponse);
        setPendingCodeSummary(codeExecSummary);
        setConductorAck(probe.acknowledgment);
        setActiveFollowUpQuestion(probe.followUpQuestion);
        setAnswerText('');
        setAnswerMode('text');
        speakPrompt(`${probe.acknowledgment} ${probe.followUpQuestion}`);
      } else {
        const record: GuestAnswerRecord = {
          questionId: currentQuestion.id,
          category: currentQuestion.category,
          question: currentQuestion.question,
          answerText: combinedResponse,
          answerMode,
          durationSec: turnDuration,
          ...(codeExecSummary ? { codeExecutionSummary: codeExecSummary } : {}),
        };
        const nextRecords = [...answersRecord, record];
        setAnswersRecord(nextRecords);
        await advanceOrFinish(nextRecords);
      }
    } catch (err: unknown) {
      // Surface transparent AI/API notice only if Gemini fails, still allow progression cleanly
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Conductor agent notice — saved your response and advancing.'
      );
      const record: GuestAnswerRecord = {
        questionId: currentQuestion.id,
        category: currentQuestion.category,
        question: currentQuestion.question,
        answerText: combinedResponse,
        answerMode,
        durationSec: turnDuration,
        ...(codeExecSummary ? { codeExecutionSummary: codeExecSummary } : {}),
      };
      const nextRecords = [...answersRecord, record];
      setAnswersRecord(nextRecords);
      await advanceOrFinish(nextRecords);
    } finally {
      setIsProbingTurn(false);
    }
  };

  const formatDuration = (sec: number) => {
    const mins = Math.floor(sec / 60);
    const rem = sec % 60;
    return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  };

  const currentTrustPreview = Math.max(
    15,
    100 -
      tabSwitches * 8 -
      Math.max(pasteCount, blockedPasteCount) * 10 -
      fullscreenExitCount * 14 -
      tamperEventsCount * 10 -
      (cameraVerified ? 0 : 5)
  );

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Locked Candidate Portal Top Header (Zero Recruiter Chrome) */}
      <header className="bg-slate-950 text-white border-b border-slate-800 px-6 py-3.5">
        <div className="max-w-5xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#6743ee] flex items-center justify-center shadow-sm">
              <Lock className="w-4 h-4 text-white" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-bold text-sm tracking-tight">
                  {session?.companyName || 'Candidate Assessment Portal'}
                </span>
                <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 text-[10px] font-bold uppercase tracking-wider">
                  Locked Guest Room
                </span>
              </div>
              <p className="text-[11px] text-slate-400">
                {session?.jobTitle || 'Role Assessment'} &bull; Confidential Candidate Session
              </p>
            </div>
          </div>

          {stage === 'active' && (
            <div className="flex items-center gap-3 text-xs">
              <button
                type="button"
                onClick={() => void enterFullscreen()}
                className={`px-2.5 py-1 rounded-lg border font-semibold flex items-center gap-1.5 cursor-pointer ${
                  fullscreenStatus === 'locked'
                    ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-300'
                    : fullscreenStatus === 'exited_warning'
                      ? 'bg-rose-600 border-rose-400 text-white animate-pulse'
                      : 'bg-slate-900 border-slate-700 text-amber-300'
                }`}
              >
                <Maximize2 className="w-3.5 h-3.5" />
                <span>
                  {fullscreenStatus === 'locked'
                    ? 'Fullscreen Locked'
                    : fullscreenStatus === 'exited_warning'
                      ? `Restore (${reenterCountdownSec ?? 0}s)`
                      : 'Lock Fullscreen'}
                </span>
              </button>
              <span className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700 font-mono text-slate-200 flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-[#9d85ff]" />
                <span>{formatDuration(elapsedSec)}</span>
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700 text-emerald-300 font-semibold flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Integrity: {currentTrustPreview}%</span>
              </span>
              <button
                type="button"
                onClick={() => setIsVoiceEnabled((prev) => !prev)}
                className="p-2 rounded-lg bg-slate-900 border border-slate-700 hover:bg-slate-800 cursor-pointer"
                title={isVoiceEnabled ? 'Mute AI Voice' : 'Enable AI Voice'}
              >
                {isVoiceEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4 text-slate-400" />}
              </button>
            </div>
          )}
        </div>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto p-4 sm:p-6 lg:p-8">
        {stage === 'loading' && (
          <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-3 shadow-xs">
            <Sparkles className="w-8 h-8 text-[#6743ee] animate-spin mx-auto" />
            <h2 className="text-base font-bold text-slate-900">
              Verifying Your Secure Interview Link...
            </h2>
            <p className="text-xs text-slate-500">
              Preparing your personalized assessment room.
            </p>
          </div>
        )}

        {stage === 'error' && (
          <div className="bg-white rounded-2xl border border-rose-200 p-8 max-w-lg mx-auto text-center space-y-4 shadow-xs">
            <div className="w-12 h-12 rounded-full bg-rose-100 text-rose-700 flex items-center justify-center mx-auto">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <h2 className="text-base font-bold text-slate-900">
              Interview Link Unavailable
            </h2>
            <p className="text-xs text-slate-600 leading-relaxed">{errorMsg}</p>
          </div>
        )}

        {stage === 'lobby' && session && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-5">
              <div className="space-y-1.5 border-b border-slate-100 pb-4">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#6743ee]">
                  Candidate Check-In
                </span>
                <h1 className="text-xl font-extrabold text-slate-900">
                  Welcome, {session.candidateFirstName}
                </h1>
                <p className="text-xs text-slate-500">
                  {session.companyName} &bull; {session.jobTitle} ({session.roundType} round) &bull;{' '}
                  {questions.length} Prompts
                </p>
              </div>

              <div className="p-4 rounded-xl bg-purple-50/60 border border-purple-200 space-y-2">
                <div className="flex items-center gap-2 text-xs font-bold text-[#6743ee]">
                  <Bot className="w-4 h-4" />
                  <span>Guest Conductor Agent Brief</span>
                </div>
                <p className="text-xs text-slate-700 leading-relaxed">
                  {session.agentOpeningBrief}
                </p>
              </div>

              <div className="space-y-2.5 text-xs text-slate-600">
                <div className="flex items-start gap-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span>
                    <strong>Locked Environment:</strong> Stay in this browser window during the
                    session. Tab switches and external copy-paste actions are logged in your
                    submission integrity summary.
                  </span>
                </div>
                <div className="flex items-start gap-2">
                  <Sparkles className="w-4 h-4 text-[#6743ee] shrink-0 mt-0.5" />
                  <span>
                    <strong>Interactive Follow-Ups:</strong> Our Guest Conductor Agent may ask a brief
                    clarifying follow-up after an answer before advancing.
                  </span>
                </div>
              </div>

              {/* Explicit Candidate Privacy & Consent Checkboxes */}
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5 text-xs text-slate-700">
                <div className="font-bold text-slate-900 text-[11px] uppercase tracking-wider">
                  Candidate Consent &amp; Data Notice
                </div>
                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={consentAutoEval}
                    onChange={(e) => setConsentAutoEval(e.target.checked)}
                    className="mt-0.5 rounded border-slate-300 text-[#6743ee] focus:ring-[#6743ee]"
                  />
                  <span>
                    <strong className="text-slate-900">Required:</strong> I consent to automated AI
                    evaluation of my interview responses, code runs, and session integrity metrics
                    by {session.companyName} for this role. You may request deletion or withdraw
                    consent at any time.
                  </span>
                </label>
                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={consentTalentPool}
                    onChange={(e) => setConsentTalentPool(e.target.checked)}
                    className="mt-0.5 rounded border-slate-300 text-[#6743ee] focus:ring-[#6743ee]"
                  />
                  <span>
                    <strong className="text-slate-900">Optional:</strong> Retain my assessment
                    profile within {session.companyName}&apos;s data retention limit for matching
                    future roles.
                  </span>
                </label>
              </div>

              <button
                type="button"
                disabled={!consentAutoEval}
                onClick={() => void handleStartAssessment()}
                className="w-full py-3 bg-[#6743ee] hover:bg-[#5637d2] disabled:bg-slate-300 disabled:text-slate-500 text-white rounded-xl text-xs font-bold shadow-md flex items-center justify-center gap-2 cursor-pointer disabled:cursor-not-allowed transition-colors"
              >
                <Play className="w-4 h-4 fill-white" />
                <span>
                  {consentAutoEval
                    ? 'Start Locked Assessment'
                    : 'Confirm Consent Above to Start Assessment'}
                </span>
              </button>
            </div>

            <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                  <Camera className="w-4 h-4 text-[#6743ee]" />
                  <span>Camera &amp; Audio Verification</span>
                </span>
                <span
                  className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                    isCameraActive
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {isCameraActive ? 'Verified' : 'Standby'}
                </span>
              </div>

              <div className="aspect-video bg-slate-950 rounded-xl overflow-hidden border border-slate-800 flex items-center justify-center">
                <video
                  ref={videoRef}
                  playsInline
                  autoPlay
                  muted
                  className={`w-full h-full object-cover ${!isCameraActive ? 'hidden' : ''}`}
                />
                {!isCameraActive && (
                  <div className="text-center p-5 text-slate-400 space-y-3">
                    <Camera className="w-8 h-8 mx-auto text-slate-500" />
                    <p className="text-[11px]">{cameraStatusText}</p>
                    <button
                      type="button"
                      onClick={() => void enableCameraAndMic()}
                      className="px-3.5 py-1.5 bg-[#6743ee] hover:bg-[#5637d2] text-white text-xs font-bold rounded-lg cursor-pointer"
                    >
                      Verify Camera &amp; Mic
                    </button>
                  </div>
                )}
              </div>
              <p className="text-[11px] text-slate-500 leading-snug">
                One-time candidate access link. Your answers and integrity report submit straight to the hiring committee upon completion.
              </p>
            </div>
          </div>
        )}

        {(stage === 'active' || stage === 'submitting') && currentQuestion && (
          <div className="space-y-4">
            {fullscreenStatus === 'exited_warning' && (
              <div className="p-4 bg-rose-950 text-white border-2 border-rose-500 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-2.5 text-xs">
                  <ShieldAlert className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-bold text-sm text-rose-200">
                      Fullscreen Mode Exited ({fullscreenExitCount}/2) — Editing Locked
                    </div>
                    <p className="text-rose-100">
                      Restore Fullscreen within{' '}
                      <strong className="font-mono text-white">{reenterCountdownSec ?? 0}s</strong>{' '}
                      or this interview session will be cancelled.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void enterFullscreen()}
                  className="px-4 py-2 bg-rose-600 hover:bg-rose-500 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                  <span>Restore Fullscreen</span>
                </button>
              </div>
            )}

            {errorMsg && (
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900 flex items-center justify-between">
                <span>{errorMsg}</span>
                <button
                  type="button"
                  onClick={() => setErrorMsg(null)}
                  className="font-bold cursor-pointer"
                >
                  Dismiss
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Left Column: Proctor Video + Question Progress */}
              <div className="lg:col-span-4 space-y-4">
                <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-slate-800 flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4 text-emerald-600" />
                      <span>Session Integrity</span>
                    </span>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                      Active
                    </span>
                  </div>

                  <div className="aspect-video bg-slate-950 rounded-xl overflow-hidden border border-slate-800 flex items-center justify-center">
                    <video
                      ref={videoRef}
                      playsInline
                      autoPlay
                      muted
                      className={`w-full h-full object-cover ${!isCameraActive ? 'hidden' : ''}`}
                    />
                    {!isCameraActive && (
                      <span className="text-[11px] text-slate-400 px-3 text-center">
                        Focus Proctoring Active ({tabSwitches} tab flags)
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-[11px]">
                    <div className="p-2 rounded-lg bg-slate-50 border border-slate-200">
                      <span className="text-slate-400 block text-[10px]">Tab Switches</span>
                      <span className="font-bold text-slate-800">{tabSwitches}</span>
                    </div>
                    <div className="p-2 rounded-lg bg-slate-50 border border-slate-200">
                      <span className="text-slate-400 block text-[10px]">Blocked Pastes</span>
                      <span className="font-bold text-slate-800">{Math.max(pasteCount, blockedPasteCount)}</span>
                    </div>
                    <div className="p-2 rounded-lg bg-slate-50 border border-slate-200">
                      <span className="text-slate-400 block text-[10px]">Fullscreen Exits</span>
                      <span className="font-bold text-slate-800">{fullscreenExitCount} / 2</span>
                    </div>
                    <div className="p-2 rounded-lg bg-slate-50 border border-slate-200">
                      <span className="text-slate-400 block text-[10px]">DevTools / Resize</span>
                      <span className="font-bold text-slate-800">{tamperEventsCount} / 3</span>
                    </div>
                  </div>
                </div>

                <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-2.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                    Assessment Progress
                  </span>
                  <div className="space-y-1.5">
                    {questions.map((q, idx) => (
                      <div
                        key={q.id}
                        className={`p-2 rounded-lg border text-xs flex items-center justify-between ${
                          idx === currentIdx
                            ? 'border-[#6743ee] bg-purple-50/70 text-[#6743ee] font-bold'
                            : idx < currentIdx
                              ? 'border-emerald-200 bg-emerald-50/50 text-emerald-800'
                              : 'border-slate-200 bg-slate-50 text-slate-500'
                        }`}
                      >
                        <span className="truncate">
                          Q{idx + 1}. {q.category}
                        </span>
                        {idx < currentIdx && <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />}
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Right Column: Question Prompt & Response Composer */}
              <div className="lg:col-span-8 bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-5 flex flex-col justify-between">
                <div className="space-y-4">
                  {/* Main Question */}
                  <div className="p-5 rounded-xl bg-slate-900 text-white space-y-2">
                    <div className="flex items-center justify-between text-[11px] text-indigo-200">
                      <span className="font-bold uppercase tracking-wider">
                        Question {currentIdx + 1} of {questions.length} &bull; {currentQuestion.category}
                      </span>
                      <span className="font-mono text-slate-300">
                        ~{Math.round(currentQuestion.recommendedTimeSec / 60)}m target
                      </span>
                    </div>
                    <p className="text-sm sm:text-base font-semibold leading-snug">
                      {currentQuestion.question}
                    </p>
                    <p className="text-[11px] text-indigo-300/90 italic pt-1 border-t border-white/10">
                      Guidance: {currentQuestion.hintForCandidate}
                    </p>
                  </div>

                  {/* Active Follow-Up Probe from Guest Conductor Agent */}
                  {activeFollowUpQuestion && (
                    <div className="p-4 rounded-xl bg-purple-50 border border-purple-300 space-y-1.5 text-xs">
                      <div className="flex items-center gap-1.5 font-bold text-[#6743ee]">
                        <Bot className="w-4 h-4" />
                        <span>Guest Conductor Follow-Up Probe</span>
                      </div>
                      {conductorAck && (
                        <p className="text-slate-600 italic">{conductorAck}</p>
                      )}
                      <p className="text-slate-900 font-bold text-sm leading-snug">
                        {activeFollowUpQuestion}
                      </p>
                    </div>
                  )}

                  {/* Mode Indicator */}
                  <div className="flex items-center justify-between text-xs border-b border-slate-100 pb-2">
                    <div className="flex items-center gap-2">
                      {currentQuestion.answerType === 'code' && !activeFollowUpQuestion ? (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-900 text-emerald-400 font-bold text-xs">
                          <Code className="w-3.5 h-3.5" />
                          <span>Code Response ({currentQuestion.codeLanguage || 'python'})</span>
                        </span>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => setAnswerMode('text')}
                            className={`px-3 py-1 rounded-lg font-semibold cursor-pointer flex items-center gap-1 ${
                              answerMode === 'text'
                                ? 'bg-[#6743ee] text-white'
                                : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            <FileText className="w-3.5 h-3.5" />
                            <span>Written Response</span>
                          </button>
                          <button
                            type="button"
                            onClick={handleToggleListening}
                            className={`px-3 py-1 rounded-lg font-semibold cursor-pointer flex items-center gap-1 ${
                              isListening
                                ? 'bg-rose-600 text-white'
                                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                            }`}
                          >
                            {isListening ? (
                              <>
                                <MicOff className="w-3.5 h-3.5" />
                                <span>Stop Dictation</span>
                              </>
                            ) : (
                              <>
                                <Mic className="w-3.5 h-3.5" />
                                <span>Dictate Voice Answer</span>
                              </>
                            )}
                          </button>
                        </>
                      )}
                    </div>
                    <span className="text-[11px] text-slate-400">{speechNotice}</span>
                  </div>

                  {currentQuestion.answerType === 'code' && !activeFollowUpQuestion && (
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-semibold text-slate-500">
                          Isolated Node VM Verification ({(currentQuestion.codeLanguage || 'typescript').toUpperCase()})
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleRunGuestCode()}
                          disabled={isRunningGuestCode || !codeText.trim()}
                          className="px-3 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                        >
                          <Play className="w-3.5 h-3.5 fill-white" />
                          <span>{isRunningGuestCode ? 'Executing VM...' : 'Run Code & Verify Tests'}</span>
                        </button>
                      </div>

                      <textarea
                        value={codeText}
                        onChange={(e) => setCodeText(e.target.value)}
                        onCopy={handleProtectedCopyOrCut}
                        onCut={handleProtectedCopyOrCut}
                        onPaste={handleProtectedPaste}
                        onDrop={handleProtectedDrop}
                        readOnly={fullscreenStatus === 'exited_warning'}
                        rows={8}
                        placeholder="Write your solution code here (external clipboard paste blocked)..."
                        className="w-full text-xs p-3 bg-slate-950 text-emerald-400 font-mono rounded-xl border border-slate-800 focus:outline-none focus:ring-1 focus:ring-[#6743ee] leading-relaxed"
                      />

                      {guestCodeExecResult && (
                        <div className="p-3 bg-slate-900 text-slate-200 rounded-xl text-xs space-y-2 font-mono border border-slate-800">
                          <div className="flex items-center justify-between border-b border-slate-800 pb-1">
                            <span className="font-bold text-slate-400 text-[10px] uppercase flex items-center gap-1">
                              <Terminal className="w-3 h-3 text-emerald-400" />
                              {guestCodeExecResult.runtimeEngine} ({guestCodeExecResult.executionTimeMs}ms)
                            </span>
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                guestCodeExecResult.success
                                  ? 'bg-emerald-500/20 text-emerald-300'
                                  : 'bg-rose-500/20 text-rose-300'
                              }`}
                            >
                              {guestCodeExecResult.totalPassed} / {guestCodeExecResult.totalTests} Passed
                            </span>
                          </div>
                          <pre className="text-[11px] leading-snug whitespace-pre-wrap text-slate-300 max-h-32 overflow-y-auto">
                            {guestCodeExecResult.stdout}
                          </pre>
                        </div>
                      )}
                    </div>
                  )}

                  <textarea
                    value={answerText}
                    onChange={(e) => setAnswerText(e.target.value)}
                    onCopy={handleProtectedCopyOrCut}
                    onCut={handleProtectedCopyOrCut}
                    onPaste={handleProtectedPaste}
                    onDrop={handleProtectedDrop}
                    readOnly={fullscreenStatus === 'exited_warning'}
                    rows={currentQuestion.answerType === 'code' && !activeFollowUpQuestion ? 4 : 7}
                    placeholder={
                      currentQuestion.answerType === 'code' && !activeFollowUpQuestion
                        ? 'Briefly explain your time/space complexity and edge cases...'
                        : 'Type or dictate your detailed response here...'
                    }
                    className="w-full text-xs sm:text-sm p-3.5 bg-slate-50 border border-slate-300 rounded-xl text-slate-800 focus:outline-none focus:ring-1 focus:ring-[#6743ee] leading-relaxed"
                  />
                </div>

                <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-3">
                  <span className="text-[11px] text-slate-500">
                    {activeFollowUpQuestion
                      ? 'Answering follow-up probe before next topic'
                      : currentIdx === questions.length - 1
                        ? 'Final prompt — submits directly to hiring team'
                        : 'Response saves automatically upon advancing'}
                  </span>

                  <button
                    type="button"
                    disabled={
                      stage === 'submitting' ||
                      isProbingTurn ||
                      (!answerText.trim() && !codeText.trim())
                    }
                    onClick={() => void handleSubmitCurrentResponse()}
                    className="px-6 py-2.5 bg-[#6743ee] hover:bg-[#5637d2] text-white text-xs font-bold rounded-xl shadow-md flex items-center gap-2 disabled:opacity-50 cursor-pointer"
                  >
                    {stage === 'submitting' ? (
                      <>
                        <Sparkles className="w-4 h-4 animate-spin" />
                        <span>Submitting Assessment...</span>
                      </>
                    ) : isProbingTurn ? (
                      <>
                        <Bot className="w-4 h-4 animate-pulse" />
                        <span>Conductor Reviewing...</span>
                      </>
                    ) : (
                      <>
                        <Send className="w-3.5 h-3.5" />
                        <span>
                          {!activeFollowUpQuestion && currentIdx === questions.length - 1
                            ? 'Submit & Finish'
                            : activeFollowUpQuestion && currentIdx === questions.length - 1
                              ? 'Finish & Submit Assessment'
                              : 'Submit & Continue'}
                        </span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {stage === 'submitted' && (
          <div className="bg-white rounded-2xl border border-slate-200 p-8 max-w-lg mx-auto text-center space-y-5 shadow-xs">
            <div className="w-16 h-16 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-8 h-8" />
            </div>
            <div className="space-y-1.5">
              <h2 className="text-lg font-extrabold text-slate-900">
                Interview Assessment Submitted
              </h2>
              <p className="text-xs text-slate-600 leading-relaxed">
                Thank you{session?.candidateFirstName ? `, ${session.candidateFirstName}` : ''}. Your
                responses and integrity verification report have been securely transmitted to the{' '}
                <strong>{session?.companyName || 'hiring'}</strong> recruitment dashboard.
              </p>
            </div>

            {receiptCode && (
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl font-mono text-xs space-y-1">
                <span className="text-[10px] font-sans uppercase tracking-wider text-slate-400 block">
                  Verified Submission Receipt
                </span>
                <span className="font-bold text-sm text-[#6743ee]">{receiptCode}</span>
              </div>
            )}

            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-[11px] text-emerald-800 flex items-center justify-center gap-2">
              <Lock className="w-3.5 h-3.5" />
              <span>
                This one-time interview link is now locked.
                {submittedAtIso ? ` Completed ${new Date(submittedAtIso).toLocaleString()}.` : ''}
              </span>
            </div>
          </div>
        )}

        {stage === 'cancelled' && proctorCancelReason && (
          <div className="bg-white rounded-2xl border-2 border-rose-500 p-8 max-w-lg mx-auto text-center space-y-4 shadow-xs">
            <div className="w-16 h-16 rounded-full bg-rose-100 text-rose-700 flex items-center justify-center mx-auto">
              <XCircle className="w-8 h-8" />
            </div>
            <div className="space-y-1.5">
              <h2 className="text-lg font-extrabold text-rose-900">
                Assessment Terminated — Integrity Violation
              </h2>
              <p className="text-xs font-semibold text-rose-800">{proctorCancelReason.reason}</p>
              <p className="text-[11px] text-slate-600 font-mono">{proctorCancelReason.evidence}</p>
            </div>
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-[11px] text-rose-800">
              All integrity audit events have been logged to the hiring committee. You may close this window.
            </div>
          </div>
        )}
      </main>
    </div>
  );
};
