import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { ProctorViolationType } from '../types';

export type FullscreenLockStatus =
  | 'standby'
  | 'locked'
  | 'exited_warning'
  | 'host_restricted';

export interface StrictProctorViolationPayload {
  violationType: Extract<
    ProctorViolationType,
    'fullscreen_exit' | 'clipboard_paste' | 'devtools_open' | 'window_resize'
  >;
  severity: 'warning' | 'critical';
  reason: string;
  evidence: string;
}

interface UseStrictProctorLockOptions {
  isActive: boolean;
  containerRef?: React.RefObject<HTMLElement | null>;
  maxFullscreenExits?: number;
  maxTamperStrikesBeforeCancel?: number;
  fullscreenGraceSeconds?: number;
  onViolation: (payload: StrictProctorViolationPayload) => void;
  onCancelAssessment?: (payload: {
    violationType: ProctorViolationType;
    reason: string;
    evidence: string;
  }) => void;
}

export function useStrictProctorLock({
  isActive,
  containerRef,
  maxFullscreenExits = 2,
  maxTamperStrikesBeforeCancel = 3,
  fullscreenGraceSeconds = 12,
  onViolation,
  onCancelAssessment,
}: UseStrictProctorLockOptions) {
  const [fullscreenStatus, setFullscreenStatus] =
    useState<FullscreenLockStatus>('standby');
  const [fullscreenExitCount, setFullscreenExitCount] = useState(0);
  const [blockedPasteCount, setBlockedPasteCount] = useState(0);
  const [tamperEventsCount, setTamperEventsCount] = useState(0);
  const [reenterCountdownSec, setReenterCountdownSec] = useState<number | null>(null);

  const isActiveRef = useRef(isActive);
  isActiveRef.current = isActive;

  const fullscreenWasEnteredRef = useRef(false);
  const ignoringFullscreenUntilRef = useRef(0);
  const fullscreenExitCountRef = useRef(0);
  const tamperCountRef = useRef(0);
  const internalClipboardRef = useRef<string>('');
  const baselineViewportRef = useRef<{
    innerW: number;
    innerH: number;
    gapW: number;
    gapH: number;
  } | null>(null);
  const lastDevtoolsAlertMsRef = useRef(0);
  const lastResizeAlertMsRef = useRef(0);
  const cancelledRef = useRef(false);

  const onViolationRef = useRef(onViolation);
  onViolationRef.current = onViolation;
  const onCancelRef = useRef(onCancelAssessment);
  onCancelRef.current = onCancelAssessment;

  const resetProctorCounters = useCallback(() => {
    cancelledRef.current = false;
    fullscreenWasEnteredRef.current = false;
    fullscreenExitCountRef.current = 0;
    tamperCountRef.current = 0;
    internalClipboardRef.current = '';
    lastDevtoolsAlertMsRef.current = 0;
    lastResizeAlertMsRef.current = 0;
    setFullscreenStatus('standby');
    setFullscreenExitCount(0);
    setBlockedPasteCount(0);
    setTamperEventsCount(0);
    setReenterCountdownSec(null);
    if (typeof window !== 'undefined') {
      baselineViewportRef.current = {
        innerW: window.innerWidth,
        innerH: window.innerHeight,
        gapW: Math.max(0, window.outerWidth - window.innerWidth),
        gapH: Math.max(0, window.outerHeight - window.innerHeight),
      };
    }
  }, []);

  const enterFullscreen = useCallback(async (): Promise<boolean> => {
    if (typeof document === 'undefined') return false;
    const target =
      (containerRef?.current as HTMLElement | null) || document.documentElement;
    if (!target || typeof target.requestFullscreen !== 'function') {
      setFullscreenStatus('host_restricted');
      return false;
    }

    ignoringFullscreenUntilRef.current = Date.now() + 1200;
    try {
      if (!document.fullscreenElement) {
        await target.requestFullscreen();
      }
      fullscreenWasEnteredRef.current = true;
      setFullscreenStatus('locked');
      setReenterCountdownSec(null);
      setTimeout(() => {
        if (typeof window !== 'undefined') {
          baselineViewportRef.current = {
            innerW: window.innerWidth,
            innerH: window.innerHeight,
            gapW: Math.max(0, window.outerWidth - window.innerWidth),
            gapH: Math.max(0, window.outerHeight - window.innerHeight),
          };
        }
      }, 300);
      return true;
    } catch {
      setFullscreenStatus((prev) =>
        prev === 'exited_warning' ? prev : 'host_restricted'
      );
      return false;
    }
  }, [containerRef]);

  const exitFullscreenSafely = useCallback(async () => {
    ignoringFullscreenUntilRef.current = Date.now() + 1000;
    setReenterCountdownSec(null);
    if (typeof document !== 'undefined' && document.fullscreenElement) {
      try {
        await document.exitFullscreen();
      } catch {
        // Ignore if document is no longer active
      }
    }
  }, []);

  const recordTamperStrike = useCallback(
    (
      violationType: 'devtools_open' | 'window_resize',
      reason: string,
      evidence: string
    ) => {
      if (!isActiveRef.current || cancelledRef.current) return;
      const nextCount = tamperCountRef.current + 1;
      tamperCountRef.current = nextCount;
      setTamperEventsCount(nextCount);

      const willCancel =
        Boolean(onCancelRef.current) && nextCount >= maxTamperStrikesBeforeCancel;

      onViolationRef.current({
        violationType,
        severity: willCancel ? 'critical' : 'warning',
        reason: `${reason} (${nextCount}/${maxTamperStrikesBeforeCancel})`,
        evidence,
      });

      if (willCancel && onCancelRef.current) {
        cancelledRef.current = true;
        onCancelRef.current({
          violationType,
          reason: `Test Cancelled: Repeated ${violationType === 'devtools_open' ? 'DevTools / Inspector' : 'window-resize split-screen'} tampering detected`,
          evidence,
        });
      }
    },
    [maxTamperStrikesBeforeCancel]
  );

  // 1. Monitor Fullscreen exit events while active
  useEffect(() => {
    if (!isActive) {
      setReenterCountdownSec(null);
      return;
    }

    if (typeof window !== 'undefined' && !baselineViewportRef.current) {
      baselineViewportRef.current = {
        innerW: window.innerWidth,
        innerH: window.innerHeight,
        gapW: Math.max(0, window.outerWidth - window.innerWidth),
        gapH: Math.max(0, window.outerHeight - window.innerHeight),
      };
    }

    const onFullscreenChange = () => {
      if (!isActiveRef.current || cancelledRef.current) return;
      ignoringFullscreenUntilRef.current = Date.now() + 900;

      if (document.fullscreenElement) {
        fullscreenWasEnteredRef.current = true;
        setFullscreenStatus('locked');
        setReenterCountdownSec(null);
        return;
      }

      if (!fullscreenWasEnteredRef.current) return;

      const nextExits = fullscreenExitCountRef.current + 1;
      fullscreenExitCountRef.current = nextExits;
      setFullscreenExitCount(nextExits);
      setFullscreenStatus('exited_warning');

      const willCancel = Boolean(onCancelRef.current) && nextExits >= maxFullscreenExits;
      const ts = new Date().toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });

      onViolationRef.current({
        violationType: 'fullscreen_exit',
        severity: willCancel ? 'critical' : 'warning',
        reason: `Exited mandatory Fullscreen mode (${nextExits}/${maxFullscreenExits})`,
        evidence: `Browser exited Fullscreen Lock at ${ts}`,
      });

      if (willCancel && onCancelRef.current) {
        cancelledRef.current = true;
        onCancelRef.current({
          violationType: 'fullscreen_exit',
          reason: 'Test Cancelled: Exited mandatory Fullscreen mode repeatedly',
          evidence: `Fullscreen exit strike #${nextExits} recorded at ${ts}`,
        });
      } else {
        setReenterCountdownSec(fullscreenGraceSeconds);
      }
    };

    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => {
      document.removeEventListener('fullscreenchange', onFullscreenChange);
    };
  }, [fullscreenGraceSeconds, isActive, maxFullscreenExits]);

  // 2. Grace countdown if candidate remains outside fullscreen after strike #1
  useEffect(() => {
    if (!isActive || reenterCountdownSec === null) return;
    if (reenterCountdownSec <= 0) {
      if (onCancelRef.current && !cancelledRef.current && fullscreenStatus === 'exited_warning') {
        cancelledRef.current = true;
        onCancelRef.current({
          violationType: 'fullscreen_exit',
          reason: `Test Cancelled: Candidate failed to restore Fullscreen mode within ${fullscreenGraceSeconds}s`,
          evidence: 'Fullscreen re-entry grace timer expired outside locked viewport',
        });
      }
      return;
    }

    const id = setTimeout(() => {
      setReenterCountdownSec((prev) => (prev !== null ? prev - 1 : null));
    }, 1000);
    return () => clearTimeout(id);
  }, [fullscreenGraceSeconds, fullscreenStatus, isActive, reenterCountdownSec]);

  // 3. DevTools shortcut block + docked DevTools heuristic + Window-Resize tampering monitor
  useEffect(() => {
    if (!isActive) return;

    let resizeTimer: ReturnType<typeof setTimeout> | null = null;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (!isActiveRef.current || cancelledRef.current) return;
      const key = e.key.toUpperCase();
      const isCtrlOrMeta = e.ctrlKey || e.metaKey;
      const isDevtoolsShortcut =
        e.key === 'F12' ||
        (isCtrlOrMeta && e.shiftKey && (key === 'I' || key === 'J' || key === 'C')) ||
        (e.metaKey && e.altKey && (key === 'I' || key === 'J' || key === 'C')) ||
        (isCtrlOrMeta && key === 'U');

      if (isDevtoolsShortcut) {
        e.preventDefault();
        e.stopPropagation();
        const ts = new Date().toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        });
        const combo = e.key === 'F12' ? 'F12' : `${e.metaKey ? 'Cmd' : 'Ctrl'}${e.shiftKey ? '+Shift' : ''}${e.altKey ? '+Alt' : ''}+${key}`;
        recordTamperStrike(
          'devtools_open',
          'Blocked DevTools / Source Inspector shortcut',
          `Intercepted ${combo} keystroke at ${ts}`
        );
      }
    };

    const handleResize = () => {
      if (!isActiveRef.current || cancelledRef.current) return;
      if (Date.now() < ignoringFullscreenUntilRef.current) return;

      if (resizeTimer) clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        if (!isActiveRef.current || cancelledRef.current) return;
        if (Date.now() < ignoringFullscreenUntilRef.current) return;

        const base = baselineViewportRef.current;
        const w = window.innerWidth;
        const h = window.innerHeight;
        if (!base) {
          baselineViewportRef.current = {
            innerW: w,
            innerH: h,
            gapW: Math.max(0, window.outerWidth - w),
            gapH: Math.max(0, window.outerHeight - h),
          };
          return;
        }

        const deltaW = Math.abs(w - base.innerW);
        const deltaH = Math.abs(h - base.innerH);
        const now = Date.now();

        if ((deltaW >= 120 || deltaH >= 120) && now - lastResizeAlertMsRef.current > 3000) {
          lastResizeAlertMsRef.current = now;
          baselineViewportRef.current = {
            ...base,
            innerW: w,
            innerH: h,
          };
          recordTamperStrike(
            'window_resize',
            'Window-resize / split-screen tampering detected',
            `Viewport changed from ${base.innerW}x${base.innerH} to ${w}x${h}`
          );
        }
      }, 380);
    };

    const devToolsPoll = setInterval(() => {
      if (!isActiveRef.current || cancelledRef.current) return;
      if (Date.now() < ignoringFullscreenUntilRef.current) return;
      if (!window.outerWidth || !window.outerHeight) return;

      const base = baselineViewportRef.current;
      const gapW = Math.max(0, window.outerWidth - window.innerWidth);
      const gapH = Math.max(0, window.outerHeight - window.innerHeight);
      const baseGapW = base?.gapW ?? 0;
      const baseGapH = base?.gapH ?? 0;

      const widthJump = gapW - baseGapW;
      const heightJump = gapH - baseGapH;
      const now = Date.now();

      if (
        ((gapW > 220 && widthJump > 140) || (gapH > 240 && heightJump > 140)) &&
        now - lastDevtoolsAlertMsRef.current > 6000
      ) {
        lastDevtoolsAlertMsRef.current = now;
        if (base) {
          base.gapW = gapW;
          base.gapH = gapH;
        }
        recordTamperStrike(
          'devtools_open',
          'Docked Browser DevTools viewport anomaly detected',
          `Chrome frame delta expanded (widthGap=${gapW}px, heightGap=${gapH}px)`
        );
      }
    }, 1800);

    window.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('resize', handleResize);

    return () => {
      if (resizeTimer) clearTimeout(resizeTimer);
      clearInterval(devToolsPoll);
      window.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('resize', handleResize);
    };
  }, [isActive, recordTamperStrike]);

  // 4. Protected Clipboard Copy / Cut / Paste / Drop Handlers for Code Editor
  const handleProtectedCopyOrCut = useCallback(
    (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
      const el = e.currentTarget;
      const start = el.selectionStart ?? 0;
      const end = el.selectionEnd ?? 0;
      if (end > start) {
        internalClipboardRef.current = el.value.slice(start, end);
      }
    },
    []
  );

  const handleProtectedPaste = useCallback(
    (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
      if (!isActiveRef.current) return;
      const pasted = e.clipboardData?.getData('text') || '';
      if (!pasted) return;

      // Allow only exact self-copy snippets created inside the editor
      if (
        internalClipboardRef.current &&
        pasted === internalClipboardRef.current
      ) {
        return;
      }

      e.preventDefault();
      setBlockedPasteCount((prev) => prev + 1);
      const tokens = pasted.trim().split(/\s+/).filter(Boolean).length;
      const ts = new Date().toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });

      onViolationRef.current({
        violationType: 'clipboard_paste',
        severity: 'warning',
        reason: `Blocked external clipboard paste (${pasted.length} chars / ${tokens} tokens)`,
        evidence: `External paste prevented inside editor at ${ts}`,
      });
    },
    []
  );

  const handleProtectedDrop = useCallback(
    (e: React.DragEvent<HTMLTextAreaElement>) => {
      if (!isActiveRef.current) return;
      const dropped = e.dataTransfer?.getData('text') || '';
      e.preventDefault();
      if (!dropped) return;

      setBlockedPasteCount((prev) => prev + 1);
      const ts = new Date().toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });

      onViolationRef.current({
        violationType: 'clipboard_paste',
        severity: 'warning',
        reason: `Blocked external drag-and-drop snippet (${dropped.length} chars)`,
        evidence: `Drag-drop injection prevented inside editor at ${ts}`,
      });
    },
    []
  );

  return {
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
  };
}
