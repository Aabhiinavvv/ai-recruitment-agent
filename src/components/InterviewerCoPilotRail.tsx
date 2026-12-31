import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bookmark,
  CheckCircle2,
  CheckSquare,
  Clock,
  Flag,
  HelpCircle,
  Lock,
  Plus,
  Square,
  Trash2,
} from 'lucide-react';
import { formatClipTime } from '../utils/codeDiff';

export type FlaggedMomentKind = 'strong' | 'red_flag' | 'verify_later';

export interface InterviewerFlaggedMoment {
  id: string;
  kind: FlaggedMomentKind;
  label: string;
  competencyId: string;
  competencyLabel: string;
  questionIndex: number;
  offsetSec: number;
  timestampClock: string;
  noteId?: string;
}

export interface SignalChecklistItem {
  id: string;
  label: string;
  checked: boolean;
}

export interface CompetencyBudgetItem {
  id: string;
  label: string;
  shareRatio: number;
}

export const FLAG_META: Record<
  FlaggedMomentKind,
  {
    label: string;
    hotkey: string;
    buttonClass: string;
    badgeClass: string;
    icon: React.ReactNode;
  }
> = {
  strong: {
    label: 'Strong Signal',
    hotkey: 'S',
    buttonClass:
      'bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border-emerald-200 active:scale-[0.98]',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    icon: <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />,
  },
  red_flag: {
    label: 'Red Flag',
    hotkey: 'R',
    buttonClass:
      'bg-rose-50 hover:bg-rose-100 text-rose-900 border-rose-200 active:scale-[0.98]',
    badgeClass: 'bg-rose-50 text-rose-800 border-rose-200',
    icon: <Flag className="w-3.5 h-3.5 text-rose-600" />,
  },
  verify_later: {
    label: 'Verify Later',
    hotkey: 'V',
    buttonClass:
      'bg-amber-50 hover:bg-amber-100 text-amber-900 border-amber-200 active:scale-[0.98]',
    badgeClass: 'bg-amber-50 text-amber-900 border-amber-200',
    icon: <HelpCircle className="w-3.5 h-3.5 text-amber-600" />,
  },
};

export const DEFAULT_SIGNAL_CHECKLIST: SignalChecklistItem[] = [
  { id: 'sig-tradeoff', label: 'Trade-off reasoning (why X over Y)', checked: false },
  { id: 'sig-ownership', label: 'Ownership vs team credit clarified', checked: false },
  { id: 'sig-prod-fail', label: 'Production failure / rollback handling', checked: false },
  { id: 'sig-scale', label: 'Scale limits & bottleneck awareness', checked: false },
  { id: 'sig-verify', label: 'Testing, observability & verification rigor', checked: false },
];

export function getCompetencyBudgetsForRound(roundType: string): CompetencyBudgetItem[] {
  if (roundType === 'system_design') {
    return [
      { id: 'arch', label: 'Architecture & Trade-offs', shareRatio: 0.35 },
      { id: 'scale', label: 'Scalability & Failure Modes', shareRatio: 0.25 },
      { id: 'data', label: 'Data Modeling & Consistency', shareRatio: 0.2 },
      { id: 'ownership', label: 'Ownership & Communication', shareRatio: 0.2 },
    ];
  }
  if (roundType === 'coding') {
    return [
      { id: 'problem', label: 'Problem Framing & Approach', shareRatio: 0.2 },
      { id: 'impl', label: 'Coding & Edge Cases', shareRatio: 0.45 },
      { id: 'debug', label: 'Testing & Complexity Analysis', shareRatio: 0.2 },
      { id: 'ownership', label: 'Communication & Collaboration', shareRatio: 0.15 },
    ];
  }
  if (roundType === 'behavioral') {
    return [
      { id: 'ownership', label: 'Ownership vs Team Credit', shareRatio: 0.3 },
      { id: 'conflict', label: 'Conflict & Stakeholder Alignment', shareRatio: 0.25 },
      { id: 'incident', label: 'Failure Handling & Growth', shareRatio: 0.25 },
      { id: 'impact', label: 'Execution & Business Impact', shareRatio: 0.2 },
    ];
  }
  return [
    { id: 'tech', label: 'Technical Depth', shareRatio: 0.35 },
    { id: 'debug', label: 'Debugging & Failure Handling', shareRatio: 0.25 },
    { id: 'arch', label: 'System Trade-offs & Design', shareRatio: 0.2 },
    { id: 'ownership', label: 'Ownership & Communication', shareRatio: 0.2 },
  ];
}

function inferCompetencyId(
  category: string | undefined,
  budgets: CompetencyBudgetItem[]
): string {
  const lower = (category || '').toLowerCase();
  if (lower.includes('design') || lower.includes('arch') || lower.includes('scale')) {
    return budgets.find((b) => b.id === 'arch' || b.id === 'scale')?.id || budgets[0].id;
  }
  if (lower.includes('code') || lower.includes('algo') || lower.includes('implement')) {
    return budgets.find((b) => b.id === 'impl' || b.id === 'tech')?.id || budgets[0].id;
  }
  if (lower.includes('debug') || lower.includes('test') || lower.includes('fail') || lower.includes('incident')) {
    return budgets.find((b) => b.id === 'debug' || b.id === 'incident')?.id || budgets[0].id;
  }
  if (lower.includes('lead') || lower.includes('behav') || lower.includes('cult') || lower.includes('team')) {
    return budgets.find((b) => b.id === 'ownership' || b.id === 'conflict')?.id || budgets[budgets.length - 1].id;
  }
  return budgets[0].id;
}

interface InterviewerCoPilotRailProps {
  roundType: string;
  sessionTimerSec: number;
  currentQuestionIndex: number;
  currentQuestionCategory?: string;
  totalMinutesBudget: number;
  onChangeTotalMinutesBudget: (mins: number) => void;
  competencyElapsedSec: Record<string, number>;
  activeCompetencyId: string | null;
  onSelectActiveCompetencyId: (id: string) => void;
  signalChecklist: SignalChecklistItem[];
  onToggleSignal: (id: string) => void;
  onAddCustomSignal: (label: string) => void;
  flaggedMoments: InterviewerFlaggedMoment[];
  onFlagMoment: (kind: FlaggedMomentKind, customLabel?: string) => void;
  onRemoveFlaggedMoment: (id: string) => void;
  isHotkeysEnabled: boolean;
}

export const InterviewerCoPilotRail: React.FC<InterviewerCoPilotRailProps> = ({
  roundType,
  sessionTimerSec,
  currentQuestionIndex,
  currentQuestionCategory,
  totalMinutesBudget,
  onChangeTotalMinutesBudget,
  competencyElapsedSec,
  activeCompetencyId,
  onSelectActiveCompetencyId,
  signalChecklist,
  onToggleSignal,
  onAddCustomSignal,
  flaggedMoments,
  onFlagMoment,
  onRemoveFlaggedMoment,
  isHotkeysEnabled,
}) => {
  const [quickLabel, setQuickLabel] = useState('');
  const [newSignalText, setNewSignalText] = useState('');
  const [recentHotkeyFlash, setRecentHotkeyFlash] = useState<FlaggedMomentKind | null>(null);

  const budgets = useMemo(() => getCompetencyBudgetsForRound(roundType), [roundType]);

  const effectiveActiveId =
    activeCompetencyId && budgets.some((b) => b.id === activeCompetencyId)
      ? activeCompetencyId
      : inferCompetencyId(currentQuestionCategory, budgets);

  const triggerFlag = (kind: FlaggedMomentKind) => {
    const trimmed = quickLabel.trim().slice(0, 100);
    onFlagMoment(kind, trimmed || undefined);
    setQuickLabel('');
    setRecentHotkeyFlash(kind);
    setTimeout(() => setRecentHotkeyFlash(null), 900);
  };

  // Safe global hotkeys (S / R / V) — never fire while typing in form fields
  useEffect(() => {
    if (!isHotkeysEnabled) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
      const target = e.target as HTMLElement | null;
      if (target) {
        const tag = target.tagName?.toUpperCase();
        if (
          tag === 'INPUT' ||
          tag === 'TEXTAREA' ||
          tag === 'SELECT' ||
          target.isContentEditable
        ) {
          return;
        }
      }
      const key = e.key.toLowerCase();
      if (key === 's') {
        e.preventDefault();
        onFlagMoment('strong');
        setRecentHotkeyFlash('strong');
        setTimeout(() => setRecentHotkeyFlash(null), 900);
      } else if (key === 'r') {
        e.preventDefault();
        onFlagMoment('red_flag');
        setRecentHotkeyFlash('red_flag');
        setTimeout(() => setRecentHotkeyFlash(null), 900);
      } else if (key === 'v') {
        e.preventDefault();
        onFlagMoment('verify_later');
        setRecentHotkeyFlash('verify_later');
        setTimeout(() => setRecentHotkeyFlash(null), 900);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isHotkeysEnabled, onFlagMoment]);

  const totalBudgetSec = Math.max(60, totalMinutesBudget * 60);
  const totalRemainingSec = totalBudgetSec - sessionTimerSec;

  const pacingRows = useMemo(() => {
    return budgets.map((b) => {
      const budgetSec = Math.max(60, Math.round(totalBudgetSec * b.shareRatio));
      const usedSec = competencyElapsedSec[b.id] || 0;
      const remainingSec = budgetSec - usedSec;
      const pct = Math.round((usedSec / budgetSec) * 100);
      return {
        ...b,
        budgetSec,
        usedSec,
        remainingSec,
        pct,
        isActive: b.id === effectiveActiveId,
        isWarning: pct >= 85 && pct <= 100,
        isOver: pct > 100,
      };
    });
  }, [budgets, totalBudgetSec, competencyElapsedSec, effectiveActiveId]);

  const activeRow = pacingRows.find((r) => r.isActive) || pacingRows[0];
  const nextUncoveredRow = pacingRows.find((r) => !r.isActive && r.pct < 85);
  const verifiedCount = signalChecklist.filter((s) => s.checked).length;

  const handleAddSignal = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newSignalText.trim().slice(0, 90);
    if (!cleaned) return;
    onAddCustomSignal(cleaned);
    setNewSignalText('');
  };

  return (
    <div className="bg-white rounded-2xl border border-indigo-200 shadow-xs overflow-hidden">
      {/* Private Header */}
      <div className="px-4 py-3 bg-indigo-50/70 border-b border-indigo-100 flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <Lock className="w-3.5 h-3.5 text-indigo-700 shrink-0" />
            <h4 className="text-xs font-bold text-slate-900">
              Interviewer Co-Pilot &amp; Pacing Coach
            </h4>
          </div>
          <span className="text-[10px] font-semibold text-indigo-700 block mt-0.5">
            Private side rail — hidden from candidate
          </span>
        </div>

        <div className="flex items-center gap-1 bg-white border border-indigo-200 rounded-lg p-0.5 text-[10px] font-bold">
          {[30, 45, 60].map((mins) => (
            <button
              key={mins}
              type="button"
              onClick={() => onChangeTotalMinutesBudget(mins)}
              className={`px-1.5 py-0.5 rounded cursor-pointer transition-colors ${
                totalMinutesBudget === mins
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {mins}m
            </button>
          ))}
        </div>
      </div>

      <div className="p-4 space-y-4">
        {/* 1. Time-Pacing Coach */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-bold text-slate-800 flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-indigo-600" />
              <span>Competency Time Budget</span>
            </span>
            <span
              className={`font-mono font-bold tabular-nums ${
                totalRemainingSec < 0
                  ? 'text-rose-700'
                  : totalRemainingSec < 300
                    ? 'text-amber-700'
                    : 'text-slate-600'
              }`}
            >
              {totalRemainingSec >= 0
                ? `${formatClipTime(totalRemainingSec)} left`
                : `+${formatClipTime(Math.abs(totalRemainingSec))} over`}
            </span>
          </div>

          {/* Active Topic Pacing Alert */}
          {(activeRow.isOver || activeRow.isWarning) && (
            <div
              className={`p-2.5 rounded-xl border text-[11px] flex items-start justify-between gap-2 ${
                activeRow.isOver
                  ? 'bg-rose-50 border-rose-200 text-rose-900'
                  : 'bg-amber-50 border-amber-200 text-amber-900'
              }`}
            >
              <div className="flex items-start gap-1.5 min-w-0">
                <AlertTriangle
                  className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${
                    activeRow.isOver ? 'text-rose-600' : 'text-amber-600'
                  }`}
                />
                <span>
                  {activeRow.isOver ? (
                    <>
                      <strong>Over budget on {activeRow.label}</strong> (
                      +{formatClipTime(Math.abs(activeRow.remainingSec))}). Wrap up soon.
                    </>
                  ) : (
                    <>
                      <strong>Approaching limit on {activeRow.label}</strong> (
                      {formatClipTime(activeRow.remainingSec)} left).
                    </>
                  )}
                </span>
              </div>
              {nextUncoveredRow && (
                <button
                  type="button"
                  onClick={() => onSelectActiveCompetencyId(nextUncoveredRow.id)}
                  className="px-2 py-1 rounded-md bg-white border border-slate-200 text-[10px] font-bold text-slate-800 hover:bg-slate-50 cursor-pointer shrink-0"
                >
                  Move on &rarr;
                </button>
              )}
            </div>
          )}

          <div className="space-y-1.5">
            {pacingRows.map((row) => {
              const barPct = Math.min(100, Math.max(0, row.pct));
              return (
                <button
                  key={row.id}
                  type="button"
                  onClick={() => onSelectActiveCompetencyId(row.id)}
                  className={`w-full text-left p-2 rounded-lg border transition-colors cursor-pointer space-y-1 ${
                    row.isActive
                      ? 'bg-indigo-50/50 border-indigo-300'
                      : 'bg-slate-50/70 border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-semibold text-slate-800 truncate flex items-center gap-1.5">
                      {row.isActive && (
                        <span className="w-1.5 h-1.5 rounded-full bg-indigo-600 shrink-0" />
                      )}
                      <span className="truncate">{row.label}</span>
                    </span>
                    <span
                      className={`font-mono text-[10px] font-bold tabular-nums shrink-0 ${
                        row.isOver
                          ? 'text-rose-700'
                          : row.isWarning
                            ? 'text-amber-700'
                            : 'text-slate-600'
                      }`}
                    >
                      {row.remainingSec >= 0
                        ? `${formatClipTime(row.remainingSec)} left`
                        : `+${formatClipTime(Math.abs(row.remainingSec))} over`}
                    </span>
                  </div>
                  <progress
                    max={100}
                    value={barPct}
                    className={`w-full h-1.5 rounded-full overflow-hidden appearance-none bg-slate-200 ${
                      row.isOver
                        ? '[&::-webkit-progress-value]:bg-rose-500 [&::-moz-progress-bar]:bg-rose-500'
                        : row.isWarning
                          ? '[&::-webkit-progress-value]:bg-amber-500 [&::-moz-progress-bar]:bg-amber-500'
                          : row.isActive
                            ? '[&::-webkit-progress-value]:bg-indigo-600 [&::-moz-progress-bar]:bg-indigo-600'
                            : '[&::-webkit-progress-value]:bg-emerald-500 [&::-moz-progress-bar]:bg-emerald-500'
                    } [&::-webkit-progress-bar]:bg-slate-200 [&::-webkit-progress-value]:rounded-full`}
                  />
                </button>
              );
            })}
          </div>
        </div>

        {/* 2. One-Click Flag Moment Hotkeys (Synced to Replay Timeline) */}
        <div className="pt-3 border-t border-slate-100 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-800 flex items-center gap-1.5">
              <Bookmark className="w-3.5 h-3.5 text-indigo-600" />
              <span>Flag Replay Moment</span>
            </span>
            <span className="text-[10px] text-slate-500 font-mono">
              Keys: S / R / V &bull; Q{currentQuestionIndex + 1}
            </span>
          </div>

          <input
            type="text"
            value={quickLabel}
            onChange={(e) => setQuickLabel(e.target.value)}
            placeholder="Optional short tag (e.g. Nailed Redis failover)..."
            maxLength={100}
            className="w-full text-[11px] px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:ring-1 focus:ring-indigo-500"
          />

          <div className="grid grid-cols-3 gap-1.5">
            {(['strong', 'red_flag', 'verify_later'] as FlaggedMomentKind[]).map((kind) => {
              const meta = FLAG_META[kind];
              const isFlashing = recentHotkeyFlash === kind;
              return (
                <button
                  key={kind}
                  type="button"
                  onClick={() => triggerFlag(kind)}
                  className={`px-2 py-2 rounded-lg border text-[10px] font-bold flex flex-col items-center justify-center gap-1 cursor-pointer transition-all ${meta.buttonClass} ${
                    isFlashing ? 'ring-2 ring-indigo-500' : ''
                  }`}
                >
                  {meta.icon}
                  <span className="leading-tight text-center">{meta.label}</span>
                  <span className="text-[9px] font-mono opacity-75">[{meta.hotkey}]</span>
                </button>
              );
            })}
          </div>

          {flaggedMoments.length > 0 && (
            <div className="space-y-1.5 max-h-28 overflow-y-auto pr-0.5">
              {flaggedMoments.map((flag) => {
                const meta = FLAG_META[flag.kind];
                return (
                  <div
                    key={flag.id}
                    className={`px-2 py-1.5 rounded-lg border text-[10px] flex items-center justify-between gap-2 ${meta.badgeClass}`}
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="font-mono font-bold tabular-nums shrink-0">
                        {formatClipTime(flag.offsetSec)}
                      </span>
                      <span className="font-semibold truncate">{flag.label}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => onRemoveFlaggedMoment(flag.id)}
                      className="text-slate-500 hover:text-rose-700 cursor-pointer shrink-0"
                      title="Remove flagged moment"
                      aria-label="Remove flagged moment"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* 3. Must-Verify Signal Checklist */}
        <div className="pt-3 border-t border-slate-100 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-800">
              Must-Verify Signal Checklist
            </span>
            <span
              className={`text-[10px] font-bold px-2 py-0.5 rounded-full border tabular-nums ${
                verifiedCount === signalChecklist.length && signalChecklist.length > 0
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-slate-100 text-slate-600 border-slate-200'
              }`}
            >
              {verifiedCount}/{signalChecklist.length} verified
            </span>
          </div>

          <div className="space-y-1">
            {signalChecklist.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onToggleSignal(item.id)}
                className={`w-full text-left px-2 py-1.5 rounded-lg text-[11px] flex items-center gap-2 cursor-pointer transition-colors ${
                  item.checked
                    ? 'bg-emerald-50/70 text-emerald-900'
                    : 'hover:bg-slate-50 text-slate-700'
                }`}
              >
                {item.checked ? (
                  <CheckSquare className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                ) : (
                  <Square className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                )}
                <span className={item.checked ? 'line-through opacity-80' : ''}>
                  {item.label}
                </span>
              </button>
            ))}
          </div>

          <form onSubmit={handleAddSignal} className="flex items-center gap-1.5 pt-1">
            <input
              type="text"
              value={newSignalText}
              onChange={(e) => setNewSignalText(e.target.value)}
              placeholder="Add must-verify signal..."
              maxLength={90}
              className="flex-1 text-[11px] px-2 py-1 bg-slate-50 border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:ring-1 focus:ring-indigo-500"
            />
            <button
              type="submit"
              className="px-2 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 cursor-pointer flex items-center justify-center"
              aria-label="Add checklist item"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
