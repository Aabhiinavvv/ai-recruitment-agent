import React, { useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Code,
  Copy,
  Download,
  FileText,
  Layers,
  Play,
  Printer,
  Quote,
  ShieldCheck,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react';
import type {
  AutoInterviewNoteItem,
  Candidate,
  InterviewConclusionSummary,
  InterviewCompetencyScores,
  SystemDesignNode,
  CrossRoundConsistencyReport,
} from '../types';
import { CrossRoundConsistencyPanel } from './CrossRoundConsistencyPanel';
import type { InterviewerFlaggedMoment } from './InterviewerCoPilotRail';
import type {
  CandidateAnswerEvaluation,
  OnlineInterviewQuestion,
} from '../services/onlineInterviewService';
import {
  computeLineDiff,
  extractExactTranscriptQuote,
  formatClipTime,
} from '../utils/codeDiff';

export interface DossierHistoryTurn {
  question: OnlineInterviewQuestion;
  answer: string;
  evaluation: CandidateAnswerEvaluation;
  timestamp: number;
}

export interface DossierReplayClip {
  id: string;
  kind: 'strong' | 'weak';
  label: string;
  questionIndex: number;
  category: string;
  score: number;
  startSec: number;
  endSec: number;
  quote: string;
  noteId?: string;
}

interface DecisionDossierModalProps {
  isOpen: boolean;
  onClose: () => void;
  candidate: Candidate;
  targetRole: string;
  roundLabel: string;
  history: DossierHistoryTurn[];
  autoNotes: AutoInterviewNoteItem[];
  conclusionSummary: InterviewConclusionSummary | null;
  integrityTrustIndex: number;
  integrityEventsCount: number;
  recordedDurationSec: number;
  hasRecordedVideo: boolean;
  onPlayReplayClip: (clip: DossierReplayClip) => void;
  activeClipId?: string | null;
  onSaveConsistencyReport?: (candidateId: string, report: CrossRoundConsistencyReport) => void;
  onAppendAudit?: (actor: string, action: string, subject: string) => void;
  flaggedMoments?: InterviewerFlaggedMoment[];
}

const RUBRIC_DIMENSIONS: Array<{
  key: keyof InterviewCompetencyScores;
  label: string;
}> = [
  { key: 'technicalDepth', label: 'Technical Depth' },
  { key: 'problemSolvingSpeed', label: 'Problem Solving & Speed' },
  { key: 'systemArchitecture', label: 'System Architecture' },
  { key: 'communicationClarity', label: 'Communication Clarity' },
  { key: 'cultureAndLeadership', label: 'Culture & Leadership' },
];

const NODE_CATEGORY_COLORS: Record<string, { fill: string; stroke: string; text: string }> = {
  client: { fill: '#eff6ff', stroke: '#3b82f6', text: '#1e3a8a' },
  edge: { fill: '#f5f3ff', stroke: '#7c3aed', text: '#4c1d95' },
  compute: { fill: '#ecfdf5', stroke: '#10b981', text: '#065f46' },
  data: { fill: '#fffbeb', stroke: '#f59e0b', text: '#78350f' },
  messaging: { fill: '#fdf2f8', stroke: '#ec4899', text: '#831843' },
  ai: { fill: '#eef2ff', stroke: '#6366f1', text: '#312e81' },
  observability: { fill: '#f8fafc', stroke: '#64748b', text: '#0f172a' },
};

export const buildDossierReplayClips = (
  history: DossierHistoryTurn[],
  autoNotes: AutoInterviewNoteItem[],
  recordedDurationSec: number,
  flaggedMoments: InterviewerFlaggedMoment[] = []
): { strongClips: DossierReplayClip[]; weakClips: DossierReplayClip[] } => {
  const maxSec = Math.max(recordedDurationSec, history.length * 45, 30);

  const manualStrong: DossierReplayClip[] = flaggedMoments
    .filter((f) => f.kind === 'strong')
    .map((f) => ({
      id: `clip-flag-${f.id}`,
      kind: 'strong',
      label: `Flag · ${f.label}`,
      questionIndex: f.questionIndex,
      category: f.competencyLabel,
      score: 9.5,
      startSec: Math.max(0, f.offsetSec - 5),
      endSec: Math.min(Math.max(maxSec, f.offsetSec + 25), f.offsetSec + 25),
      quote: `Interviewer bookmarked Strong Signal at ${formatClipTime(f.offsetSec)} (${f.competencyLabel}).`,
      noteId: f.noteId,
    }));

  const manualWatch: DossierReplayClip[] = flaggedMoments
    .filter((f) => f.kind !== 'strong')
    .map((f) => ({
      id: `clip-flag-${f.id}`,
      kind: 'weak',
      label: `${f.kind === 'red_flag' ? 'Red Flag' : 'Verify'} · ${f.label}`,
      questionIndex: f.questionIndex,
      category: f.competencyLabel,
      score: f.kind === 'red_flag' ? 3 : 5.5,
      startSec: Math.max(0, f.offsetSec - 5),
      endSec: Math.min(Math.max(maxSec, f.offsetSec + 25), f.offsetSec + 25),
      quote: `Interviewer bookmarked ${f.kind === 'red_flag' ? 'Red Flag' : 'Verify Later'} at ${formatClipTime(f.offsetSec)} (${f.competencyLabel}).`,
      noteId: f.noteId,
    }));

  if (history.length === 0) {
    return {
      strongClips: manualStrong.slice(0, 4),
      weakClips: manualWatch.slice(0, 4),
    };
  }

  const scoredTurns = history.map((turn, idx) => {
    const matchedNote = autoNotes[idx];
    const startSec = Math.max(
      0,
      Math.floor(
        typeof matchedNote?.recordingOffsetSec === 'number'
          ? matchedNote.recordingOffsetSec
          : idx * 35
      )
    );
    const endSec = Math.min(maxSec, startSec + 30);
    return {
      idx,
      turn,
      matchedNote,
      score: turn.evaluation.score,
      startSec,
      endSec: endSec > startSec ? endSec : startSec + 30,
    };
  });

  const sortedDesc = [...scoredTurns].sort((a, b) => b.score - a.score || a.idx - b.idx);
  const strongClips: DossierReplayClip[] = [
    ...manualStrong,
    ...sortedDesc.slice(0, 3).map((item, rank) => ({
      id: `clip-strong-${item.idx}`,
      kind: 'strong' as const,
      label: `Strong #${rank + 1} · Q${item.idx + 1}`,
      questionIndex: item.idx,
      category: item.turn.question.category,
      score: item.score,
      startSec: item.startSec,
      endSec: item.endSec,
      quote: extractExactTranscriptQuote(item.turn.answer, 175),
      noteId: item.matchedNote?.id,
    })),
  ].slice(0, 5);

  const usedStrongIndices = new Set(
    history.length > 3 ? strongClips.filter((c) => !c.id.startsWith('clip-flag-')).map((c) => c.questionIndex) : []
  );
  const sortedAsc = [...scoredTurns]
    .filter((item) => !usedStrongIndices.has(item.idx))
    .sort((a, b) => a.score - b.score || a.idx - b.idx);

  const weakClips: DossierReplayClip[] = [
    ...manualWatch,
    ...sortedAsc
      .slice(0, 3)
      .filter((item) => (history.length === 1 ? false : item.score <= 8 || sortedAsc.length <= 3))
      .map((item, rank) => ({
        id: `clip-weak-${item.idx}`,
        kind: 'weak' as const,
        label: `Watch #${rank + 1} · Q${item.idx + 1}`,
        questionIndex: item.idx,
        category: item.turn.question.category,
        score: item.score,
        startSec: item.startSec,
        endSec: item.endSec,
        quote: extractExactTranscriptQuote(item.turn.answer, 175),
        noteId: item.matchedNote?.id,
      })),
  ].slice(0, 5);

  return { strongClips, weakClips };
};

export const DecisionDossierModal: React.FC<DecisionDossierModalProps> = ({
  isOpen,
  onClose,
  candidate,
  targetRole,
  roundLabel,
  history,
  autoNotes,
  conclusionSummary,
  integrityTrustIndex,
  integrityEventsCount,
  recordedDurationSec,
  hasRecordedVideo,
  onPlayReplayClip,
  activeClipId,
  onSaveConsistencyReport,
  onAppendAudit,
  flaggedMoments = [],
}) => {
  const [copiedMarkdown, setCopiedMarkdown] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [codeStepPercent, setCodeStepPercent] = useState<number>(100);

  const rubricRows = useMemo(() => {
    return RUBRIC_DIMENSIONS.map(({ key, label }) => {
      if (history.length === 0) {
        return {
          key,
          label,
          avgScore: 0,
          quote: 'No recorded interview turn for this dimension yet.',
          questionLabel: '—',
          startSec: 0,
        };
      }

      const avgScore =
        history.reduce((acc, h) => acc + (h.evaluation.ratings?.[key] ?? h.evaluation.score), 0) /
        history.length;

      // Pick the turn with the strongest signal (or highest rating) for this specific rubric dimension
      let bestIdx = 0;
      let bestVal = -1;
      history.forEach((h, idx) => {
        const val = h.evaluation.ratings?.[key] ?? h.evaluation.score;
        if (val > bestVal || (val === bestVal && h.answer.length > history[bestIdx].answer.length)) {
          bestVal = val;
          bestIdx = idx;
        }
      });

      const bestTurn = history[bestIdx];
      const matchedNote = autoNotes[bestIdx];
      return {
        key,
        label,
        avgScore: Math.round(avgScore * 10) / 10,
        quote: extractExactTranscriptQuote(bestTurn.answer, 210),
        questionLabel: `Q${bestIdx + 1}: ${bestTurn.question.category}`,
        startSec: Math.max(0, Math.floor(matchedNote?.recordingOffsetSec ?? bestIdx * 35)),
      };
    });
  }, [history, autoNotes]);

  const { strongClips, weakClips } = useMemo(
    () => buildDossierReplayClips(history, autoNotes, recordedDurationSec),
    [history, autoNotes, recordedDurationSec]
  );

  // Best available code replay diff source (live interview coding turn -> arena attempt -> coding round state)
  const codeReplaySource = useMemo(() => {
    const liveCodingTurn = [...history]
      .reverse()
      .find((h) => h.question.roundType === 'coding' || Boolean(h.question.starterCode));
    if (liveCodingTurn) {
      return {
        title: liveCodingTurn.question.category || 'Live Coding Challenge',
        language: liveCodingTurn.question.codeLanguage || 'typescript',
        beforeCode: liveCodingTurn.question.starterCode || '',
        afterCode: liveCodingTurn.answer || '',
        metaLabel: `Score ${liveCodingTurn.evaluation.score}/10 · Live Interview Turn`,
      };
    }

    const codingRound = candidate.rounds?.coding;
    const latestAttempt =
      codingRound?.arenaSummary?.attempts && codingRound.arenaSummary.attempts.length > 0
        ? codingRound.arenaSummary.attempts[codingRound.arenaSummary.attempts.length - 1]
        : null;

    if (latestAttempt) {
      return {
        title: `${latestAttempt.title} (${latestAttempt.difficulty})`,
        language: latestAttempt.domain || 'code',
        beforeCode: codingRound?.challenge?.starter_code || '',
        afterCode: latestAttempt.codeSnapshot || '',
        metaLabel: `${latestAttempt.passedTests}/${latestAttempt.totalTests} tests passed · ${latestAttempt.estimatedTimeComplexity} time · ${latestAttempt.elapsedSec}s`,
      };
    }

    if (codingRound?.candidate_submission?.trim()) {
      return {
        title: codingRound.challenge?.title || 'Coding Round Submission',
        language: 'typescript',
        beforeCode: codingRound.challenge?.starter_code || '',
        afterCode: codingRound.candidate_submission,
        metaLabel: codingRound.evaluation
          ? `Score ${codingRound.evaluation.score}/100 · ${codingRound.evaluation.complexity}`
          : 'Submitted Solution',
      };
    }

    return null;
  }, [history, candidate.rounds?.coding]);

  const codeDiff = useMemo(() => {
    if (!codeReplaySource) return null;
    return computeLineDiff(codeReplaySource.beforeCode, codeReplaySource.afterCode);
  }, [codeReplaySource]);

  const visibleDiffLines = useMemo(() => {
    if (!codeDiff) return [];
    const total = codeDiff.lines.length;
    if (codeStepPercent >= 100) return codeDiff.lines;
    const cutoff = Math.max(1, Math.ceil((total * codeStepPercent) / 100));
    return codeDiff.lines.slice(0, cutoff);
  }, [codeDiff, codeStepPercent]);

  const systemDesignSummary = candidate.rounds?.system_design?.whiteboardSummary || null;

  const diagramGeometry = useMemo(() => {
    if (!systemDesignSummary || systemDesignSummary.nodes.length === 0) return null;
    const nodeW = 156;
    const nodeH = 58;
    const pad = 36;
    const xs = systemDesignSummary.nodes.map((n) => n.x);
    const ys = systemDesignSummary.nodes.map((n) => n.y);
    const minX = Math.min(...xs) - pad;
    const minY = Math.min(...ys) - pad;
    const maxX = Math.max(...xs) + nodeW + pad;
    const maxY = Math.max(...ys) + nodeH + pad;
    const width = Math.max(520, maxX - minX);
    const height = Math.max(240, maxY - minY);
    const nodeById = new Map<string, SystemDesignNode>();
    systemDesignSummary.nodes.forEach((n) => nodeById.set(n.id, n));
    return { nodeW, nodeH, minX, minY, width, height, nodeById };
  }, [systemDesignSummary]);

  const compositeScore =
    conclusionSummary?.compositeScore ??
    (history.length > 0
      ? Math.round((history.reduce((acc, h) => acc + h.evaluation.score, 0) / history.length) * 10)
      : candidate.overall_score || 0);

  const buildShareableMarkdown = () => {
    const lines: string[] = [
      `# 1-Page Hiring Decision Dossier — ${candidate.name} (${candidate.candidate_id})`,
      `**Role:** ${targetRole} | **Round:** ${roundLabel}`,
      `**Verdict:** ${conclusionSummary?.recommendedOutcome || 'Pending Calibration'} | **Composite Score:** ${compositeScore}% | **Integrity:** ${integrityTrustIndex}%`,
      '',
      conclusionSummary?.finalConclusion ? `> ${conclusionSummary.finalConclusion}` : '',
      '',
      '## Rubric Scores & Exact Transcript Evidence',
      ...rubricRows.map(
        (r) =>
          `- **${r.label}: ${r.avgScore}/10** (${r.questionLabel} @ ${formatClipTime(r.startSec)})\n  > "${r.quote}"`
      ),
      '',
      '## Top 3 Strong Moments (30s Clips)',
      ...(strongClips.length > 0
        ? strongClips.map(
            (c) =>
              `- **${c.label}** (${c.score}/10 · ${formatClipTime(c.startSec)}–${formatClipTime(c.endSec)}): "${c.quote}"`
          )
        : ['- No strong clips recorded yet.']),
      '',
      '## Top Watch / Risk Moments (30s Clips)',
      ...(weakClips.length > 0
        ? weakClips.map(
            (c) =>
              `- **${c.label}** (${c.score}/10 · ${formatClipTime(c.startSec)}–${formatClipTime(c.endSec)}): "${c.quote}"`
          )
        : ['- No weak moments flagged.']),
    ];

    if (codeReplaySource && codeDiff) {
      lines.push(
        '',
        `## Code Replay Diff — ${codeReplaySource.title}`,
        `${codeReplaySource.metaLabel} (+${codeDiff.addedCount} / -${codeDiff.removedCount} lines)`
      );
    }

    if (flaggedMoments.length > 0) {
      lines.push(
        '',
        '## Interviewer Live Flagged Moments',
        ...flaggedMoments.map(
          (f) =>
            `- **[${f.kind === 'strong' ? 'STRONG SIGNAL' : f.kind === 'red_flag' ? 'RED FLAG' : 'VERIFY LATER'} @ ${formatClipTime(f.offsetSec)}]** ${f.label} (${f.competencyLabel})`
        )
      );
    }

    if (candidate.cross_round_consistency_report) {
      const cr = candidate.cross_round_consistency_report;
      lines.push(
        '',
        `## Cross-Round Consistency Check (${cr.trustVerdict} · ${cr.consistencyScore}/100)`,
        cr.executiveSummary,
        ...cr.findings
          .filter((f) => f.status === 'contradiction')
          .map((f) => `- **[${f.severity.toUpperCase()} CONTRADICTION] ${f.claimTopic}**: ${f.explanation}`)
      );
    }

    if (systemDesignSummary) {
      lines.push(
        '',
        `## System Design Snapshot — ${systemDesignSummary.promptTitle}`,
        `Nodes: ${systemDesignSummary.nodes.length} | Connections: ${systemDesignSummary.edges.length} | Overall Score: ${systemDesignSummary.evaluation.totalScore}%`
      );
    }

    return lines.filter((l) => l !== undefined).join('\n');
  };

  const handleCopyMarkdown = () => {
    navigator.clipboard?.writeText(buildShareableMarkdown()).catch(() => {});
    setCopiedMarkdown(true);
    setTimeout(() => setCopiedMarkdown(false), 2400);
  };

  const handleCopyShareLink = () => {
    const rawOrigin = typeof window !== 'undefined' ? window.location.origin : '';
    const shareOrigin =
      typeof window !== 'undefined' && window.location.hostname.startsWith('ais-dev-')
        ? rawOrigin.replace('://ais-dev-', '://ais-pre-')
        : rawOrigin;
    const shareText = `${candidate.name} (${candidate.candidate_id}) — Decision Dossier (${compositeScore}% · ${conclusionSummary?.recommendedOutcome || 'Review'}) at ${shareOrigin}/?candidate=${encodeURIComponent(candidate.candidate_id)}&view=dossier`;
    navigator.clipboard?.writeText(shareText).catch(() => {});
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2400);
  };

  const handleDownloadMarkdown = () => {
    const blob = new Blob([buildShareableMarkdown()], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${candidate.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-decision-dossier.md`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-5 print:static print:bg-white print:p-0"
      role="dialog"
      aria-modal="true"
      aria-label={`Decision Dossier for ${candidate.name}`}
      onClick={onClose}
    >
      <div
        className="w-full max-w-5xl max-h-[92vh] bg-white border border-slate-200 rounded-2xl shadow-2xl flex flex-col overflow-hidden print:max-h-none print:shadow-none print:border-0"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Action Bar */}
        <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 print:hidden">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-700 flex items-center justify-center shrink-0">
              <FileText className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-slate-900 truncate">
                1-Page Hiring Manager Decision Dossier
              </h3>
              <p className="text-[11px] text-slate-500 truncate">
                {candidate.name} ({candidate.candidate_id}) &bull; {targetRole} &bull; {roundLabel}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={handleCopyShareLink}
              className="px-2.5 py-1.5 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg text-[11px] font-semibold text-slate-700 flex items-center gap-1 cursor-pointer"
            >
              {copiedLink ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
              <span>{copiedLink ? 'Link Copied' : 'Copy Share Link'}</span>
            </button>
            <button
              type="button"
              onClick={handleCopyMarkdown}
              className="px-2.5 py-1.5 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg text-[11px] font-semibold text-slate-700 flex items-center gap-1 cursor-pointer"
            >
              {copiedMarkdown ? (
                <Check className="w-3 h-3 text-emerald-600" />
              ) : (
                <FileText className="w-3 h-3" />
              )}
              <span>{copiedMarkdown ? 'Copied Packet' : 'Copy Summary'}</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadMarkdown}
              className="px-2.5 py-1.5 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg text-[11px] font-semibold text-slate-700 flex items-center gap-1 cursor-pointer"
            >
              <Download className="w-3 h-3" />
              <span>Export .md</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="px-2.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
            >
              <Printer className="w-3 h-3" />
              <span>Print / PDF</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              aria-label="Close Decision Dossier"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Printable 1-Page Packet Body */}
        <div className="p-5 overflow-y-auto space-y-5 text-xs">
          {/* Executive Header */}
          <div className="p-4 rounded-xl bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-300 block">
                Candidate Evidence Packet &bull; {new Date().toLocaleDateString()}
              </span>
              <h2 className="text-xl font-bold">{candidate.name}</h2>
              <p className="text-xs text-slate-300">
                {targetRole} &bull; {roundLabel} &bull; {candidate.email || 'No email on file'}
              </p>
              {conclusionSummary?.finalConclusion && (
                <p className="text-[11px] text-indigo-100/90 max-w-2xl pt-1 leading-relaxed">
                  {conclusionSummary.finalConclusion}
                </p>
              )}
            </div>
            <div className="grid grid-cols-3 gap-2 shrink-0 text-center">
              <div className="px-3 py-2 rounded-lg bg-white/10 border border-white/15">
                <div className="text-lg font-extrabold tabular-nums">{compositeScore}%</div>
                <div className="text-[10px] text-indigo-200 uppercase">Score</div>
              </div>
              <div className="px-3 py-2 rounded-lg bg-emerald-500/20 border border-emerald-400/30">
                <div className="text-xs font-bold leading-tight">
                  {conclusionSummary?.recommendedOutcome || 'Pending'}
                </div>
                <div className="text-[10px] text-emerald-200 uppercase mt-0.5">Verdict</div>
              </div>
              <div className="px-3 py-2 rounded-lg bg-white/10 border border-white/15">
                <div className="text-sm font-bold flex items-center justify-center gap-1 tabular-nums">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                  <span>{integrityTrustIndex}%</span>
                </div>
                <div className="text-[10px] text-indigo-200 uppercase">
                  {integrityEventsCount} flags
                </div>
              </div>
            </div>
          </div>

          {/* Section 1: Rubric Scores Side-by-Side with Exact Transcript Quotes */}
          <div className="border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <h4 className="font-bold text-slate-900 flex items-center gap-1.5">
                <Quote className="w-3.5 h-3.5 text-indigo-700" />
                <span>Rubric Scores &amp; Exact Transcript Quotes</span>
              </h4>
              <span className="text-[11px] text-slate-500 tabular-nums">
                {history.length} turn{history.length === 1 ? '' : 's'} analyzed
              </span>
            </div>
            <div className="divide-y divide-slate-100">
              {rubricRows.map((row) => {
                const pct = Math.max(0, Math.min(100, (row.avgScore / 10) * 100));
                const tone =
                  row.avgScore >= 8
                    ? 'bg-emerald-500'
                    : row.avgScore >= 6
                      ? 'bg-indigo-500'
                      : 'bg-amber-500';
                return (
                  <div
                    key={row.key}
                    className="p-3.5 grid grid-cols-1 md:grid-cols-12 gap-3 items-start"
                  >
                    <div className="md:col-span-4 space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-slate-900">{row.label}</span>
                        <span className="font-bold text-slate-900 tabular-nums">
                          {row.avgScore.toFixed(1)} / 10
                        </span>
                      </div>
                      <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                        <div className={`h-full rounded-full ${tone}`} style={{ width: `${pct}%` }} />
                      </div>
                      <span className="text-[10px] text-slate-500 block">
                        Source: {row.questionLabel} @ {formatClipTime(row.startSec)}
                      </span>
                    </div>
                    <div className="md:col-span-8 p-2.5 bg-slate-50 border border-slate-200/80 rounded-lg text-[11px] text-slate-700 italic leading-relaxed">
                      &ldquo;{row.quote}&rdquo;
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Section 2: Top 3 Strong & Weak 30-Second Replay Clips */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Strong Moments */}
            <div className="border border-emerald-200 rounded-xl overflow-hidden bg-emerald-50/20">
              <div className="px-4 py-2.5 bg-emerald-50 border-b border-emerald-200 flex items-center justify-between">
                <h4 className="font-bold text-emerald-950 flex items-center gap-1.5">
                  <TrendingUp className="w-3.5 h-3.5 text-emerald-700" />
                  <span>Top 3 Strong Moments (30s Clips)</span>
                </h4>
                {!hasRecordedVideo && (
                  <span className="text-[10px] text-emerald-800">Transcript-synced</span>
                )}
              </div>
              <div className="p-3 space-y-2.5">
                {strongClips.length === 0 ? (
                  <p className="text-[11px] text-slate-500">Complete interview turns to generate highlight clips.</p>
                ) : (
                  strongClips.map((clip) => (
                    <div
                      key={clip.id}
                      className="p-2.5 bg-white border border-emerald-200/80 rounded-lg space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <span className="font-bold text-emerald-900">
                            {clip.label} ({clip.score}/10)
                          </span>
                          <span className="text-[10px] text-slate-500 block truncate">
                            {clip.category}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => onPlayReplayClip(clip)}
                          className={`px-2.5 py-1 rounded-md text-[10px] font-bold flex items-center gap-1 shrink-0 cursor-pointer print:hidden ${
                            activeClipId === clip.id
                              ? 'bg-emerald-700 text-white'
                              : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                          }`}
                        >
                          <Play className="w-2.5 h-2.5" />
                          <span className="tabular-nums">
                            {formatClipTime(clip.startSec)}–{formatClipTime(clip.endSec)}
                          </span>
                        </button>
                      </div>
                      <p className="text-[11px] text-slate-700 italic leading-snug">
                        &ldquo;{clip.quote}&rdquo;
                      </p>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Weak / Risk Moments */}
            <div className="border border-amber-200 rounded-xl overflow-hidden bg-amber-50/20">
              <div className="px-4 py-2.5 bg-amber-50 border-b border-amber-200 flex items-center justify-between">
                <h4 className="font-bold text-amber-950 flex items-center gap-1.5">
                  <TrendingDown className="w-3.5 h-3.5 text-amber-700" />
                  <span>Top Watch / Weak Moments (30s Clips)</span>
                </h4>
                {!hasRecordedVideo && (
                  <span className="text-[10px] text-amber-800">Transcript-synced</span>
                )}
              </div>
              <div className="p-3 space-y-2.5">
                {weakClips.length === 0 ? (
                  <p className="text-[11px] text-emerald-800 flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span>No weak or low-confidence moments flagged in this round.</span>
                  </p>
                ) : (
                  weakClips.map((clip) => (
                    <div
                      key={clip.id}
                      className="p-2.5 bg-white border border-amber-200/80 rounded-lg space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <span className="font-bold text-amber-900">
                            {clip.label} ({clip.score}/10)
                          </span>
                          <span className="text-[10px] text-slate-500 block truncate">
                            {clip.category}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => onPlayReplayClip(clip)}
                          className={`px-2.5 py-1 rounded-md text-[10px] font-bold flex items-center gap-1 shrink-0 cursor-pointer print:hidden ${
                            activeClipId === clip.id
                              ? 'bg-amber-800 text-white'
                              : 'bg-amber-600 hover:bg-amber-700 text-white'
                          }`}
                        >
                          <Play className="w-2.5 h-2.5" />
                          <span className="tabular-nums">
                            {formatClipTime(clip.startSec)}–{formatClipTime(clip.endSec)}
                          </span>
                        </button>
                      </div>
                      <p className="text-[11px] text-slate-700 italic leading-snug">
                        &ldquo;{clip.quote}&rdquo;
                      </p>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          {/* Section 3: Code Replay Diff & Scrubber */}
          <div className="border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <h4 className="font-bold text-slate-900 flex items-center gap-1.5">
                <Code className="w-3.5 h-3.5 text-indigo-700" />
                <span>Code Replay Diff</span>
              </h4>
              {codeReplaySource && codeDiff && (
                <div className="flex flex-wrap items-center gap-2 text-[11px] tabular-nums">
                  <span className="font-semibold text-slate-700">{codeReplaySource.title}</span>
                  <span className="text-emerald-700 font-bold">+{codeDiff.addedCount}</span>
                  <span className="text-rose-700 font-bold">-{codeDiff.removedCount}</span>
                  <span className="text-slate-500">{codeReplaySource.metaLabel}</span>
                </div>
              )}
            </div>

            {codeReplaySource && codeDiff ? (
              <div className="p-3 space-y-2">
                <div className="flex items-center gap-3 text-[11px] text-slate-600 print:hidden">
                  <span className="font-semibold shrink-0">Replay Progress:</span>
                  <input
                    type="range"
                    min={10}
                    max={100}
                    value={codeStepPercent}
                    onChange={(e) => setCodeStepPercent(Number(e.target.value))}
                    className="flex-1 accent-indigo-600"
                    aria-label="Code replay diff timeline"
                  />
                  <span className="font-mono w-10 text-right">{codeStepPercent}%</span>
                </div>
                <div className="rounded-lg bg-slate-950 text-slate-100 font-mono text-[11px] leading-relaxed max-h-60 overflow-auto border border-slate-800">
                  {visibleDiffLines.map((line, idx) => (
                    <div
                      key={idx}
                      className={`px-3 py-0.5 flex gap-3 whitespace-pre ${
                        line.type === 'add'
                          ? 'bg-emerald-950/60 text-emerald-200'
                          : line.type === 'remove'
                            ? 'bg-rose-950/60 text-rose-200'
                            : 'text-slate-300'
                      }`}
                    >
                      <span className="w-6 text-right text-slate-500 select-none shrink-0">
                        {line.oldLineNo ?? ''}
                      </span>
                      <span className="w-6 text-right text-slate-500 select-none shrink-0">
                        {line.newLineNo ?? ''}
                      </span>
                      <span className="w-3 select-none shrink-0 font-bold">
                        {line.type === 'add' ? '+' : line.type === 'remove' ? '-' : ' '}
                      </span>
                      <span>{line.content}</span>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="p-4 text-[11px] text-slate-500">
                No coding challenge submission recorded for this candidate yet. Run a Coding Sandbox or Coding Arena round to attach a line-by-line code diff.
              </div>
            )}
          </div>

          {/* Section 4: System Design Diagram Snapshot */}
          <div className="border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <h4 className="font-bold text-slate-900 flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-indigo-700" />
                <span>System Design Diagram Snapshot</span>
              </h4>
              {systemDesignSummary && (
                <span className="text-[11px] text-slate-600 tabular-nums">
                  {systemDesignSummary.promptTitle} &bull; {systemDesignSummary.nodes.length} nodes &bull;{' '}
                  {systemDesignSummary.edges.length} edges &bull;{' '}
                  <strong>{systemDesignSummary.evaluation.totalScore}%</strong>
                </span>
              )}
            </div>

            {systemDesignSummary && diagramGeometry ? (
              <div className="p-3 space-y-2.5">
                <div className="w-full overflow-x-auto bg-slate-50 border border-slate-200 rounded-lg p-2">
                  <svg
                    viewBox={`${diagramGeometry.minX} ${diagramGeometry.minY} ${diagramGeometry.width} ${diagramGeometry.height}`}
                    className="w-full max-h-64"
                    role="img"
                    aria-label={`System design architecture snapshot for ${systemDesignSummary.promptTitle}`}
                  >
                    <defs>
                      <marker
                        id="dossier-arrow"
                        markerWidth="8"
                        markerHeight="8"
                        refX="7"
                        refY="4"
                        orient="auto"
                      >
                        <path d="M0,0 L8,4 L0,8 Z" fill="#64748b" />
                      </marker>
                    </defs>

                    {systemDesignSummary.edges.map((edge) => {
                      const from = diagramGeometry.nodeById.get(edge.fromId);
                      const to = diagramGeometry.nodeById.get(edge.toId);
                      if (!from || !to) return null;
                      const x1 = from.x + diagramGeometry.nodeW / 2;
                      const y1 = from.y + diagramGeometry.nodeH / 2;
                      const x2 = to.x + diagramGeometry.nodeW / 2;
                      const y2 = to.y + diagramGeometry.nodeH / 2;
                      const midX = (x1 + x2) / 2;
                      const midY = (y1 + y2) / 2;
                      return (
                        <g key={edge.id}>
                          <line
                            x1={x1}
                            y1={y1}
                            x2={x2}
                            y2={y2}
                            stroke="#64748b"
                            strokeWidth="1.8"
                            markerEnd="url(#dossier-arrow)"
                          />
                          <text
                            x={midX}
                            y={midY - 5}
                            textAnchor="middle"
                            fontSize="9"
                            fontWeight="600"
                            fill="#334155"
                          >
                            {edge.label || edge.protocol}
                          </text>
                        </g>
                      );
                    })}

                    {systemDesignSummary.nodes.map((node) => {
                      const palette =
                        NODE_CATEGORY_COLORS[node.category] || NODE_CATEGORY_COLORS.observability;
                      return (
                        <g key={node.id} transform={`translate(${node.x}, ${node.y})`}>
                          <rect
                            width={diagramGeometry.nodeW}
                            height={diagramGeometry.nodeH}
                            rx="8"
                            fill={palette.fill}
                            stroke={palette.stroke}
                            strokeWidth="1.6"
                          />
                          <text
                            x="10"
                            y="22"
                            fontSize="11"
                            fontWeight="700"
                            fill={palette.text}
                          >
                            {node.label.slice(0, 22)}
                          </text>
                          <text x="10" y="37" fontSize="9" fill="#475569">
                            {node.subtitle.slice(0, 25)}
                          </text>
                          {node.replicas && (
                            <text x="10" y="50" fontSize="8" fontWeight="600" fill="#64748b">
                              {node.replicas}
                            </text>
                          )}
                        </g>
                      );
                    })}
                  </svg>
                </div>

                {systemDesignSummary.candidateRationale && (
                  <p className="text-[11px] text-slate-700 bg-slate-50 border border-slate-200 rounded-lg p-2.5">
                    <strong>Candidate Trade-off Rationale:</strong>{' '}
                    {systemDesignSummary.candidateRationale}
                  </p>
                )}
              </div>
            ) : (
              <div className="p-4 text-[11px] text-slate-500">
                No system design whiteboard snapshot saved for this candidate yet. Complete a round in the System Design Board to embed the architecture snapshot here.
              </div>
            )}
          </div>

          {/* Automated Cross-Round Consistency Check */}
          <CrossRoundConsistencyPanel
            candidate={candidate}
            targetRole={targetRole}
            compact
            liveContext={{
              history,
              conclusionSummary,
            }}
            onSaveReport={onSaveConsistencyReport}
            onAppendAudit={onAppendAudit}
          />
        </div>
      </div>
    </div>
  );
};
