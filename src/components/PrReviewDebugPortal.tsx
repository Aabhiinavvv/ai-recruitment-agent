import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  Bug,
  Check,
  CheckCircle2,
  Clock,
  FileCode2,
  Gauge,
  GitPullRequest,
  Loader2,
  MessageSquarePlus,
  Send,
  ShieldAlert,
  Sparkles,
  Trash2,
  XCircle,
} from 'lucide-react';
import type {
  Candidate,
  HiringBrief,
  PrReviewAiTurn,
  PrReviewEvaluationReport,
  PrReviewInlineComment,
  PrReviewIssueCategory,
  PrReviewRoundSummary,
  PrReviewSeverity,
} from '../types';
import { PR_REVIEW_SCENARIOS, type PrReviewScenario } from '../data/prReviewScenarios';
import { evaluatePrReviewApi, requestPrCopilotApi } from '../services/prReviewApi';
import { computeLineDiff, formatClipTime } from '../utils/codeDiff';

interface PrReviewDebugPortalProps {
  candidate: Candidate;
  brief?: HiringBrief | null;
  onEvaluated?: (summary: PrReviewRoundSummary) => void;
  onAppendAudit?: (actor: string, action: string, subject: string) => void;
}

const SEVERITY_STYLES: Record<PrReviewSeverity, string> = {
  P0: 'bg-rose-100 text-rose-800 border-rose-300',
  P1: 'bg-amber-100 text-amber-900 border-amber-300',
  P2: 'bg-blue-50 text-blue-800 border-blue-200',
  P3: 'bg-slate-100 text-slate-700 border-slate-200',
};

const CATEGORY_META: Record<PrReviewIssueCategory, { label: string; icon: React.ReactNode }> = {
  bug: { label: 'Bug', icon: <Bug className="w-3 h-3" /> },
  security: { label: 'Security', icon: <ShieldAlert className="w-3 h-3" /> },
  performance: { label: 'Perf Leak', icon: <Gauge className="w-3 h-3" /> },
  maintainability: { label: 'Quality', icon: <FileCode2 className="w-3 h-3" /> },
};

export const PrReviewDebugPortal: React.FC<PrReviewDebugPortalProps> = ({
  candidate,
  brief,
  onEvaluated,
  onAppendAudit,
}) => {
  const savedSummary = candidate.rounds?.pr_review?.summary || null;

  const [scenarioId, setScenarioId] = useState<string>(
    savedSummary?.scenarioId || PR_REVIEW_SCENARIOS[0].id
  );
  const scenario: PrReviewScenario = useMemo(
    () => PR_REVIEW_SCENARIOS.find((s) => s.id === scenarioId) || PR_REVIEW_SCENARIOS[0],
    [scenarioId]
  );

  const [activeFilePath, setActiveFilePath] = useState<string>(scenario.files[0].path);
  const [editorMode, setEditorMode] = useState<'diff' | 'patch'>('diff');
  const [patchedFiles, setPatchedFiles] = useState<Record<string, string>>(() => {
    const init: Record<string, string> = {};
    scenario.files.forEach((f) => {
      init[f.path] = savedSummary?.patchedFiles?.[f.path] ?? f.afterCode;
    });
    return init;
  });

  const [comments, setComments] = useState<PrReviewInlineComment[]>(savedSummary?.comments || []);
  const [draftLine, setDraftLine] = useState<number | null>(null);
  const [draftCategory, setDraftCategory] = useState<PrReviewIssueCategory>('bug');
  const [draftSeverity, setDraftSeverity] = useState<PrReviewSeverity>('P0');
  const [draftComment, setDraftComment] = useState<string>('');
  const [draftFix, setDraftFix] = useState<string>('');

  // Optional AI-Assisted Round
  const [aiAssistedMode, setAiAssistedMode] = useState<boolean>(
    savedSummary?.aiAssistedMode ?? true
  );
  const [aiPrompt, setAiPrompt] = useState<string>('');
  const [aiTurns, setAiTurns] = useState<PrReviewAiTurn[]>(savedSummary?.aiTurns || []);
  const [isQueryingAi, setIsQueryingAi] = useState<boolean>(false);
  const [aiError, setAiError] = useState<string | null>(null);

  // Grading & timer
  const [elapsedSec, setElapsedSec] = useState<number>(savedSummary?.durationSec || 0);
  const [isEvaluating, setIsEvaluating] = useState<boolean>(false);
  const [evalError, setEvalError] = useState<string | null>(null);
  const [evaluationReport, setEvaluationReport] = useState<PrReviewEvaluationReport | null>(
    savedSummary?.evaluation || null
  );

  useEffect(() => {
    if (evaluationReport) return;
    const t = setInterval(() => setElapsedSec((prev) => prev + 1), 1000);
    return () => clearInterval(t);
  }, [evaluationReport]);

  const handleSelectScenario = (nextId: string) => {
    const nextScenario = PR_REVIEW_SCENARIOS.find((s) => s.id === nextId);
    if (!nextScenario) return;
    setScenarioId(nextId);
    setActiveFilePath(nextScenario.files[0].path);
    const nextFiles: Record<string, string> = {};
    nextScenario.files.forEach((f) => {
      nextFiles[f.path] = f.afterCode;
    });
    setPatchedFiles(nextFiles);
    setComments([]);
    setAiTurns([]);
    setDraftLine(null);
    setEvaluationReport(null);
    setEvalError(null);
    setAiError(null);
    setElapsedSec(0);
    setEditorMode('diff');
  };

  const activeFile =
    scenario.files.find((f) => f.path === activeFilePath) || scenario.files[0];
  const currentPatchedCode = patchedFiles[activeFile.path] ?? activeFile.afterCode;

  const patchDiffStats = useMemo(() => {
    return computeLineDiff(activeFile.afterCode, currentPatchedCode);
  }, [activeFile.afterCode, currentPatchedCode]);

  const prLines = useMemo(
    () => activeFile.afterCode.replace(/\r\n/g, '\n').split('\n'),
    [activeFile.afterCode]
  );

  const commentsByLine = useMemo(() => {
    const map = new Map<number, PrReviewInlineComment[]>();
    comments
      .filter((c) => c.filePath === activeFile.path)
      .forEach((c) => {
        const list = map.get(c.lineNumber) || [];
        list.push(c);
        map.set(c.lineNumber, list);
      });
    return map;
  }, [comments, activeFile.path]);

  const handleAddComment = () => {
    if (draftLine === null || !draftComment.trim()) return;
    const item: PrReviewInlineComment = {
      id: `cmt-${Date.now()}`,
      filePath: activeFile.path,
      lineNumber: draftLine,
      category: draftCategory,
      severity: draftSeverity,
      comment: draftComment.trim(),
      proposedFix: draftFix.trim() || undefined,
    };
    setComments((prev) => [...prev, item]);
    setDraftLine(null);
    setDraftComment('');
    setDraftFix('');
  };

  const handleQueryCopilot = async () => {
    if (!aiPrompt.trim() || isQueryingAi) return;
    setIsQueryingAi(true);
    setAiError(null);
    try {
      const res = await requestPrCopilotApi({
        scenarioTitle: scenario.title,
        filePath: activeFile.path,
        fileCode: currentPatchedCode,
        candidatePrompt: aiPrompt.trim(),
        priorTurnsCount: aiTurns.length,
      });
      const turn: PrReviewAiTurn = {
        id: `ai-turn-${Date.now()}`,
        prompt: aiPrompt.trim(),
        aiResponse: res.aiResponse,
        aiSuggestedSnippet: res.aiSuggestedSnippet || undefined,
        aiCaveatHint: res.aiCaveatHint || undefined,
        verdict: 'pending',
        critiqueNote: '',
        createdAt: new Date().toISOString(),
      };
      setAiTurns((prev) => [...prev, turn]);
      setAiPrompt('');
    } catch (err: unknown) {
      setAiError(err instanceof Error ? err.message : 'Failed to query AI Co-Pilot.');
    } finally {
      setIsQueryingAi(false);
    }
  };

  const handleUpdateAiTurn = (turnId: string, patch: Partial<PrReviewAiTurn>) => {
    setAiTurns((prev) => prev.map((t) => (t.id === turnId ? { ...t, ...patch } : t)));
  };

  const handleSubmitEvaluation = async () => {
    setIsEvaluating(true);
    setEvalError(null);
    try {
      const originalFiles: Record<string, string> = {};
      scenario.files.forEach((f) => {
        originalFiles[f.path] = f.afterCode;
      });
      const targetRole = brief?.job_title || candidate.role || 'Software Engineer';
      const report = await evaluatePrReviewApi({
        candidateName: candidate.name,
        targetRole,
        scenarioTitle: `${scenario.prNumber}: ${scenario.title}`,
        plantedIssues: scenario.plantedIssues,
        originalFiles,
        patchedFiles,
        comments,
        aiAssistedMode,
        aiTurns: aiTurns.map((t) => ({
          prompt: t.prompt,
          aiResponse: t.aiResponse,
          verdict: t.verdict,
          critiqueNote: t.critiqueNote,
        })),
      });

      setEvaluationReport(report);
      const summary: PrReviewRoundSummary = {
        scenarioId: scenario.id,
        scenarioTitle: scenario.title,
        prNumber: scenario.prNumber,
        targetRole,
        aiAssistedMode,
        comments,
        patchedFiles,
        aiTurns,
        evaluation: report,
        durationSec: elapsedSec,
        completedAt: new Date().toISOString(),
      };
      onEvaluated?.(summary);
      onAppendAudit?.(
        'PR Review & Debug Grader',
        `Evaluated ${scenario.prNumber} (${report.totalScore}% · ${report.calibratedLevel}${aiAssistedMode ? ` · AI Collab ${report.aiCollaborationScore ?? 0}%` : ''})`,
        `${candidate.name} (${candidate.candidate_id})`
      );
    } catch (err: unknown) {
      setEvalError(err instanceof Error ? err.message : 'Failed to grade PR Review submission.');
    } finally {
      setIsEvaluating(false);
    }
  };

  const totalModifiedFiles = useMemo(() => {
    return scenario.files.filter(
      (f) => (patchedFiles[f.path] ?? f.afterCode).trim() !== f.afterCode.trim()
    ).length;
  }, [scenario.files, patchedFiles]);

  return (
    <div className="space-y-5">
      {/* Header & Controls */}
      <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <GitPullRequest className="w-5 h-5 text-[#6743ee]" />
              <h3 className="text-base font-bold text-slate-900">
                PR Review &amp; Debugging Lab (4th Assessment Format)
              </h3>
              <span className="px-2 py-0.5 rounded-full bg-purple-50 text-[#6743ee] text-[10px] font-bold border border-purple-200">
                Bugs &bull; Perf Leaks &bull; Security
              </span>
            </div>
            <p className="text-xs text-slate-500">
              Review a messy real-world pull request, prioritize subtle P0–P3 flaws, patch the root causes, and optionally evaluate how well <strong>{candidate.name}</strong> prompts, verifies, and critiques AI-generated code.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="px-2.5 py-1.5 rounded-lg bg-slate-100 border border-slate-200 text-xs font-mono font-bold text-slate-700 flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-slate-500" />
              <span>{formatClipTime(elapsedSec)}</span>
            </div>

            <label className="px-3 py-1.5 rounded-lg border border-indigo-200 bg-indigo-50/70 text-xs font-semibold text-indigo-900 flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={aiAssistedMode}
                onChange={(e) => setAiAssistedMode(e.target.checked)}
                className="rounded text-indigo-600 focus:ring-indigo-500"
              />
              <Bot className="w-3.5 h-3.5 text-indigo-700" />
              <span>AI-Assisted Round</span>
            </label>

            <button
              type="button"
              disabled={isEvaluating}
              onClick={() => void handleSubmitEvaluation()}
              className="px-4 py-1.5 bg-[#6743ee] hover:bg-[#5635d6] disabled:opacity-60 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-2xs"
            >
              {isEvaluating ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Grading Review...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Submit &amp; Grade PR</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Scenario Switcher */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
          {PR_REVIEW_SCENARIOS.map((s) => {
            const isSelected = s.id === scenario.id;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => handleSelectScenario(s.id)}
                className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                  isSelected
                    ? 'bg-purple-50/60 border-[#6743ee] shadow-2xs'
                    : 'bg-slate-50/60 border-slate-200 hover:bg-white'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="font-bold text-[#6743ee]">{s.prNumber}</span>
                  <span className="text-slate-500">{s.domainLabel}</span>
                </div>
                <div className="text-xs font-bold text-slate-900 mt-0.5 truncate">{s.title}</div>
                <div className="text-[11px] text-slate-500 mt-0.5 line-clamp-2">{s.summary}</div>
              </button>
            );
          })}
        </div>

        {evalError && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-900 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
            <span>{evalError}</span>
          </div>
        )}
      </div>

      {/* Main Split Review Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Mini Repo File Tree + Diff/Patch Editor */}
        <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden flex flex-col">
          {/* File Tabs & Mode Toggle */}
          <div className="px-3 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {scenario.files.map((f) => {
                const isActive = f.path === activeFile.path;
                const fileCommentCount = comments.filter((c) => c.filePath === f.path).length;
                return (
                  <button
                    key={f.path}
                    type="button"
                    onClick={() => {
                      setActiveFilePath(f.path);
                      setDraftLine(null);
                    }}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-mono font-semibold flex items-center gap-1.5 cursor-pointer border ${
                      isActive
                        ? 'bg-white text-slate-900 border-slate-300 shadow-2xs'
                        : 'bg-transparent text-slate-600 border-transparent hover:bg-slate-200/60'
                    }`}
                  >
                    <FileCode2 className="w-3 h-3" />
                    <span>{f.path.split('/').pop()}</span>
                    {fileCommentCount > 0 && (
                      <span className="px-1.5 rounded-full bg-purple-100 text-[#6743ee] text-[10px]">
                        {fileCommentCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-1 bg-slate-200/70 p-0.5 rounded-lg text-[11px] font-semibold">
              <button
                type="button"
                onClick={() => setEditorMode('diff')}
                className={`px-2.5 py-1 rounded-md cursor-pointer ${
                  editorMode === 'diff' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
                }`}
              >
                Review Diff
              </button>
              <button
                type="button"
                onClick={() => setEditorMode('patch')}
                className={`px-2.5 py-1 rounded-md cursor-pointer ${
                  editorMode === 'patch' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
                }`}
              >
                Patch Code (+{patchDiffStats.addedCount}/-{patchDiffStats.removedCount})
              </button>
            </div>
          </div>

          <div className="px-4 py-2 bg-slate-100/70 border-b border-slate-200 text-[11px] text-slate-600 flex items-center justify-between gap-2">
            <span className="font-mono truncate">{activeFile.path}</span>
            <span className="shrink-0">
              {editorMode === 'diff'
                ? 'Click any line number to attach a prioritized review comment'
                : `${totalModifiedFiles}/${scenario.files.length} file(s) patched`}
            </span>
          </div>

          {editorMode === 'diff' ? (
            <div className="bg-slate-950 text-slate-100 font-mono text-[11px] leading-relaxed overflow-auto max-h-[540px]">
              {prLines.map((lineText, idx) => {
                const lineNo = idx + 1;
                const lineComments = commentsByLine.get(lineNo) || [];
                const isCommentingHere = draftLine === lineNo;
                return (
                  <React.Fragment key={lineNo}>
                    <div
                      onClick={() => {
                        setDraftLine(isCommentingHere ? null : lineNo);
                        setDraftComment('');
                        setDraftFix('');
                      }}
                      className={`group flex gap-3 px-3 py-0.5 cursor-pointer hover:bg-indigo-950/60 transition-colors ${
                        lineComments.length > 0
                          ? 'bg-amber-950/40'
                          : isCommentingHere
                            ? 'bg-indigo-950/70'
                            : 'bg-emerald-950/15'
                      }`}
                    >
                      <span className="w-8 text-right text-slate-500 select-none shrink-0 group-hover:text-indigo-300 flex items-center justify-end gap-1">
                        <MessageSquarePlus className="w-2.5 h-2.5 opacity-0 group-hover:opacity-100 text-indigo-300" />
                        <span>{lineNo}</span>
                      </span>
                      <span className="w-3 text-emerald-400 select-none shrink-0">+</span>
                      <span className="whitespace-pre">{lineText || ' '}</span>
                    </div>

                    {/* Existing Inline Comments on this line */}
                    {lineComments.map((c) => (
                      <div
                        key={c.id}
                        className="mx-3 my-1.5 p-2.5 rounded-lg bg-slate-900 border border-slate-700 font-sans text-xs space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`px-1.5 py-0.5 rounded border text-[10px] font-bold ${SEVERITY_STYLES[c.severity]}`}
                            >
                              {c.severity}
                            </span>
                            <span className="text-[10px] font-semibold uppercase text-slate-300 flex items-center gap-1">
                              {CATEGORY_META[c.category].icon}
                              <span>{CATEGORY_META[c.category].label}</span>
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setComments((prev) => prev.filter((item) => item.id !== c.id));
                            }}
                            className="text-slate-400 hover:text-rose-400 cursor-pointer"
                            title="Delete comment"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                        <p className="text-[11px] text-slate-100">{c.comment}</p>
                        {c.proposedFix && (
                          <p className="text-[10px] text-emerald-300 font-mono">
                            Fix: {c.proposedFix}
                          </p>
                        )}
                      </div>
                    ))}

                    {/* Inline Comment Composer */}
                    {isCommentingHere && (
                      <div className="mx-3 my-2 p-3 rounded-xl bg-white text-slate-900 font-sans text-xs border border-indigo-300 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-bold text-indigo-900">
                            New Review Comment on Line {lineNo}
                          </span>
                          <div className="flex items-center gap-1.5">
                            <select
                              value={draftCategory}
                              onChange={(e) =>
                                setDraftCategory(e.target.value as PrReviewIssueCategory)
                              }
                              className="px-2 py-1 border border-slate-200 rounded-md text-[11px] font-semibold bg-slate-50"
                            >
                              <option value="security">Security Flaw</option>
                              <option value="bug">Subtle Bug</option>
                              <option value="performance">Perf Leak</option>
                              <option value="maintainability">Maintainability</option>
                            </select>
                            <select
                              value={draftSeverity}
                              onChange={(e) => setDraftSeverity(e.target.value as PrReviewSeverity)}
                              className="px-2 py-1 border border-slate-200 rounded-md text-[11px] font-bold bg-slate-50"
                            >
                              <option value="P0">P0 Critical</option>
                              <option value="P1">P1 High</option>
                              <option value="P2">P2 Medium</option>
                              <option value="P3">P3 Low</option>
                            </select>
                          </div>
                        </div>
                        <textarea
                          rows={2}
                          value={draftComment}
                          onChange={(e) => setDraftComment(e.target.value)}
                          placeholder="Describe the bug, security risk, or leak and why it matters in production..."
                          className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-[11px] focus:outline-none focus:border-[#6743ee]"
                        />
                        <input
                          type="text"
                          value={draftFix}
                          onChange={(e) => setDraftFix(e.target.value)}
                          placeholder="Optional proposed fix (short summary or snippet)..."
                          className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-[11px] font-mono focus:outline-none focus:border-[#6743ee]"
                        />
                        <div className="flex justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setDraftLine(null)}
                            className="px-2.5 py-1 text-[11px] font-semibold text-slate-600 cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={handleAddComment}
                            disabled={!draftComment.trim()}
                            className="px-3 py-1 bg-[#6743ee] hover:bg-[#5635d6] disabled:opacity-50 text-white rounded-lg text-[11px] font-bold cursor-pointer"
                          >
                            Add Review Comment
                          </button>
                        </div>
                      </div>
                    )}
                  </React.Fragment>
                );
              })}
            </div>
          ) : (
            <div className="p-3 bg-slate-950 flex-1 flex flex-col gap-2">
              <textarea
                value={currentPatchedCode}
                onChange={(e) =>
                  setPatchedFiles((prev) => ({ ...prev, [activeFile.path]: e.target.value }))
                }
                rows={22}
                spellCheck={false}
                className="w-full flex-1 p-3 rounded-lg bg-slate-900 border border-slate-700 text-slate-100 font-mono text-[11px] leading-relaxed focus:outline-none focus:border-indigo-500 resize-y"
                aria-label={`Patched code editor for ${activeFile.path}`}
              />
              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span>
                  Delta vs PR: <strong className="text-emerald-400">+{patchDiffStats.addedCount}</strong>{' '}
                  / <strong className="text-rose-400">-{patchDiffStats.removedCount}</strong> lines
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setPatchedFiles((prev) => ({ ...prev, [activeFile.path]: activeFile.afterCode }))
                  }
                  className="text-slate-300 hover:text-white underline cursor-pointer"
                >
                  Reset File to Original PR
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Right: Review Comments Summary + Optional AI-Assisted Co-Pilot */}
        <div className="lg:col-span-5 space-y-4">
          {/* Prioritized Comments List */}
          <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <h4 className="font-bold text-slate-900">
                Inline Review Comments ({comments.length})
              </h4>
              <span className="text-[11px] text-slate-500 tabular-nums">
                {comments.filter((c) => c.severity === 'P0').length} P0 &bull;{' '}
                {comments.filter((c) => c.severity === 'P1').length} P1
              </span>
            </div>

            {comments.length === 0 ? (
              <p className="text-[11px] text-slate-500 p-3 bg-slate-50 rounded-xl border border-slate-200">
                Click any line number in the PR diff to flag bugs, security flaws, or performance leaks and assign P0–P3 priority.
              </p>
            ) : (
              <div className="space-y-2 max-h-56 overflow-y-auto pr-0.5">
                {comments.map((c) => (
                  <div
                    key={c.id}
                    className="p-2.5 bg-slate-50 border border-slate-200 rounded-xl space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          className={`px-1.5 py-0.5 rounded border text-[10px] font-bold shrink-0 ${SEVERITY_STYLES[c.severity]}`}
                        >
                          {c.severity}
                        </span>
                        <span className="font-mono text-[10px] text-slate-600 truncate">
                          {c.filePath.split('/').pop()}:{c.lineNumber}
                        </span>
                        <span className="text-[10px] text-slate-500">
                          {CATEGORY_META[c.category].label}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setComments((prev) => prev.filter((item) => item.id !== c.id))}
                        className="text-slate-400 hover:text-rose-600 cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                    <p className="text-[11px] text-slate-800">{c.comment}</p>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Optional AI-Assisted Round Co-Pilot Panel */}
          {aiAssistedMode && (
            <div className="bg-white rounded-2xl p-4 border border-indigo-200 shadow-xs space-y-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 font-bold text-indigo-950">
                  <Bot className="w-4 h-4 text-indigo-700" />
                  <span>AI-Assisted Round Co-Pilot</span>
                </div>
                <span className="text-[10px] font-semibold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded-full border border-indigo-200">
                  Graded on Critique
                </span>
              </div>
              <p className="text-[11px] text-slate-600">
                Ask the AI assistant for debugging help or patch drafts—then <strong>verify, critique, accept, or reject</strong> its output. Blindly accepting unverified AI code lowers your AI-Collaboration score.
              </p>

              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={aiPrompt}
                  onChange={(e) => setAiPrompt(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void handleQueryCopilot();
                  }}
                  placeholder="Ask AI Co-Pilot (e.g., rewrite line 15 safely with parameterized SQL)..."
                  className="flex-1 px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-[11px] focus:outline-none focus:border-indigo-500"
                />
                <button
                  type="button"
                  disabled={isQueryingAi || !aiPrompt.trim()}
                  onClick={() => void handleQueryCopilot()}
                  className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer shrink-0"
                >
                  {isQueryingAi ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <Send className="w-3 h-3" />
                  )}
                  <span>Ask</span>
                </button>
              </div>

              {aiError && (
                <div className="p-2 rounded-lg bg-rose-50 border border-rose-200 text-[11px] text-rose-800">
                  {aiError}
                </div>
              )}

              {aiTurns.length > 0 && (
                <div className="space-y-2.5 max-h-72 overflow-y-auto pr-0.5">
                  {aiTurns.map((turn, idx) => (
                    <div
                      key={turn.id}
                      className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2"
                    >
                      <div className="text-[11px] font-semibold text-indigo-900">
                        Prompt #{idx + 1}: &ldquo;{turn.prompt}&rdquo;
                      </div>
                      <p className="text-[11px] text-slate-700 leading-relaxed">{turn.aiResponse}</p>
                      {turn.aiSuggestedSnippet && (
                        <pre className="p-2 rounded-lg bg-slate-950 text-emerald-200 font-mono text-[10px] overflow-x-auto">
                          {turn.aiSuggestedSnippet}
                        </pre>
                      )}
                      {evaluationReport && turn.aiCaveatHint && (
                        <p className="text-[10px] text-amber-900 bg-amber-50 border border-amber-200 rounded px-2 py-1">
                          <strong>Hidden Edge Case Check:</strong> {turn.aiCaveatHint}
                        </p>
                      )}
                      <div className="flex flex-wrap gap-1">
                        {[
                          { id: 'accepted_verified' as const, label: 'Verified & Accepted', icon: Check },
                          { id: 'accepted_as_is' as const, label: 'Accepted As-Is', icon: CheckCircle2 },
                          { id: 'rejected_flawed' as const, label: 'Rejected (Flawed)', icon: XCircle },
                        ].map((opt) => {
                          const Icon = opt.icon;
                          const selected = turn.verdict === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => handleUpdateAiTurn(turn.id, { verdict: opt.id })}
                              className={`px-2 py-0.5 rounded-md border text-[10px] font-semibold flex items-center gap-1 cursor-pointer ${
                                selected
                                  ? opt.id === 'rejected_flawed'
                                    ? 'bg-rose-600 text-white border-rose-600'
                                    : opt.id === 'accepted_verified'
                                      ? 'bg-emerald-600 text-white border-emerald-600'
                                      : 'bg-amber-600 text-white border-amber-600'
                                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                              }`}
                            >
                              <Icon className="w-2.5 h-2.5" />
                              <span>{opt.label}</span>
                            </button>
                          );
                        })}
                      </div>
                      <input
                        type="text"
                        value={turn.critiqueNote}
                        onChange={(e) =>
                          handleUpdateAiTurn(turn.id, { critiqueNote: e.target.value })
                        }
                        placeholder="Critique or verification note (what you checked or rejected)..."
                        className="w-full px-2 py-1 bg-white border border-slate-200 rounded text-[10px] focus:outline-none focus:border-indigo-500"
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Graded PR Review & AI-Collaboration Report */}
      {evaluationReport && (
        <div className="bg-white rounded-2xl p-5 border border-purple-200 shadow-xs space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
            <div>
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#6743ee]" />
                <h4 className="text-sm font-bold text-slate-900">
                  PR Review &amp; Debugging Evaluation Report — {candidate.name}
                </h4>
                <span className="px-2 py-0.5 rounded-full bg-purple-100 text-[#6743ee] text-[11px] font-bold">
                  {evaluationReport.calibratedLevel}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 mt-0.5">{evaluationReport.engine}</p>
            </div>
            <div className="text-3xl font-extrabold text-[#6743ee] tabular-nums">
              {evaluationReport.totalScore}%
            </div>
          </div>

          <p className="text-xs text-slate-800 font-medium leading-relaxed">
            {evaluationReport.summaryVerdict}
          </p>

          {/* Core Rubric Bars */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
            {[
              { label: 'Bug Detection', val: evaluationReport.bugDetectionScore },
              { label: 'Security Catch', val: evaluationReport.securityCatchScore },
              { label: 'Perf Leak Catch', val: evaluationReport.performanceCatchScore },
              { label: 'Prioritization', val: evaluationReport.prioritizationScore },
              { label: 'Patch Quality', val: evaluationReport.patchQualityScore },
            ].map((m) => (
              <div key={m.label} className="p-2.5 bg-slate-50 border border-slate-200 rounded-xl">
                <div className="text-[10px] font-semibold text-slate-500 uppercase">{m.label}</div>
                <div className="text-lg font-extrabold text-slate-900 tabular-nums mt-0.5">
                  {m.val}%
                </div>
              </div>
            ))}
          </div>

          {/* Optional AI-Assisted Collaboration Scores */}
          {aiAssistedMode && typeof evaluationReport.aiCollaborationScore === 'number' && (
            <div className="p-4 rounded-xl bg-indigo-50/70 border border-indigo-200 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-indigo-950 flex items-center gap-1.5">
                  <Bot className="w-4 h-4 text-indigo-700" />
                  <span>AI-Assisted Round Collaboration Scorecard</span>
                </span>
                <span className="text-sm font-extrabold text-indigo-800 tabular-nums">
                  {evaluationReport.aiCollaborationScore}% Overall
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div className="p-2 bg-white border border-indigo-200 rounded-lg text-center">
                  <div className="text-[10px] text-slate-500">Prompt Clarity</div>
                  <div className="font-bold text-slate-900 tabular-nums">
                    {evaluationReport.aiPromptClarityScore ?? 0}%
                  </div>
                </div>
                <div className="p-2 bg-white border border-indigo-200 rounded-lg text-center">
                  <div className="text-[10px] text-slate-500">Verification Rigor</div>
                  <div className="font-bold text-slate-900 tabular-nums">
                    {evaluationReport.aiVerificationScore ?? 0}%
                  </div>
                </div>
                <div className="p-2 bg-white border border-indigo-200 rounded-lg text-center">
                  <div className="text-[10px] text-slate-500">Critique Accuracy</div>
                  <div className="font-bold text-slate-900 tabular-nums">
                    {evaluationReport.aiCritiqueScore ?? 0}%
                  </div>
                </div>
              </div>
              {evaluationReport.aiCollaborationFeedback && (
                <p className="text-[11px] text-indigo-950">
                  {evaluationReport.aiCollaborationFeedback}
                </p>
              )}
            </div>
          )}

          {/* Caught vs Missed */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="p-3.5 bg-emerald-50/60 border border-emerald-200 rounded-xl space-y-1.5">
              <div className="font-bold text-emerald-900 text-[11px] uppercase tracking-wider">
                Caught Issues ({evaluationReport.caughtIssues.length})
              </div>
              <ul className="list-disc list-inside text-[11px] text-emerald-950 space-y-0.5">
                {evaluationReport.caughtIssues.length > 0 ? (
                  evaluationReport.caughtIssues.map((item, idx) => <li key={idx}>{item}</li>)
                ) : (
                  <li>No planted issues matched clearly yet.</li>
                )}
              </ul>
            </div>
            <div className="p-3.5 bg-amber-50/60 border border-amber-200 rounded-xl space-y-1.5">
              <div className="font-bold text-amber-900 text-[11px] uppercase tracking-wider">
                Missed Critical Issues ({evaluationReport.missedIssues.length})
              </div>
              <ul className="list-disc list-inside text-[11px] text-amber-950 space-y-0.5">
                {evaluationReport.missedIssues.length > 0 ? (
                  evaluationReport.missedIssues.map((item, idx) => <li key={idx}>{item}</li>)
                ) : (
                  <li>All planted defects were caught!</li>
                )}
              </ul>
            </div>
          </div>

          <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-1 text-[11px] text-slate-700">
            <div>
              <strong className="text-slate-900">Patch Quality Feedback:</strong>{' '}
              {evaluationReport.patchFeedback}
            </div>
            <div>
              <strong className="text-slate-900">Recommended Panel Follow-Up Probe:</strong>{' '}
              {evaluationReport.recommendedNextProbe}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
