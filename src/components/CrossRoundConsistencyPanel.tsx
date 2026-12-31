import React, { useMemo, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  ArrowRightLeft,
  Check,
  CheckCircle2,
  Copy,
  HelpCircle,
  Loader2,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import type {
  Candidate,
  CrossRoundConsistencyReport,
  CrossRoundFinding,
  CrossRoundFlagStatus,
  CrossRoundSourceType,
} from '../types';
import {
  buildCrossRoundEvidencePayload,
  buildInstantCrossRoundSignals,
  CROSS_ROUND_SOURCE_LABELS,
  runCrossRoundConsistencyAuditApi,
  type LiveSessionContext,
} from '../services/consistencyCheckApi';

interface CrossRoundConsistencyPanelProps {
  candidate: Candidate;
  targetRole?: string;
  liveContext?: LiveSessionContext;
  compact?: boolean;
  onSaveReport?: (candidateId: string, report: CrossRoundConsistencyReport) => void;
  onAppendAudit?: (actor: string, action: string, subject: string) => void;
}

const VERDICT_STYLES: Record<CrossRoundConsistencyReport['trustVerdict'], string> = {
  'High Consistency': 'bg-emerald-50 text-emerald-800 border-emerald-200',
  'Minor Discrepancies': 'bg-amber-50 text-amber-900 border-amber-200',
  'Material Contradictions': 'bg-rose-50 text-rose-800 border-rose-200',
  'Insufficient Cross-Round Data': 'bg-slate-100 text-slate-700 border-slate-200',
};

const SOURCE_BADGE_STYLES: Record<CrossRoundSourceType, string> = {
  resume: 'bg-slate-100 text-slate-700 border-slate-200',
  github: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  linkedin: 'bg-sky-50 text-sky-800 border-sky-200',
  screening: 'bg-purple-50 text-purple-800 border-purple-200',
  live_panel: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  coding_arena: 'bg-violet-50 text-violet-800 border-violet-200',
  system_design: 'bg-cyan-50 text-cyan-800 border-cyan-200',
  pr_review: 'bg-amber-50 text-amber-900 border-amber-200',
};

const STATUS_META: Record<
  CrossRoundFlagStatus,
  { label: string; style: string; icon: React.ReactNode }
> = {
  contradiction: {
    label: 'Contradiction',
    style: 'bg-rose-50 text-rose-800 border-rose-200',
    icon: <AlertOctagon className="w-3 h-3" />,
  },
  unverified_gap: {
    label: 'Unverified Gap',
    style: 'bg-amber-50 text-amber-900 border-amber-200',
    icon: <HelpCircle className="w-3 h-3" />,
  },
  aligned: {
    label: 'Aligned',
    style: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    icon: <CheckCircle2 className="w-3 h-3" />,
  },
};

export const CrossRoundConsistencyPanel: React.FC<CrossRoundConsistencyPanelProps> = ({
  candidate,
  targetRole,
  liveContext,
  compact = false,
  onSaveReport,
  onAppendAudit,
}) => {
  const [isRunning, setIsRunning] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | CrossRoundFlagStatus>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const report = candidate.cross_round_consistency_report || null;

  const evidencePayload = useMemo(
    () => buildCrossRoundEvidencePayload(candidate, targetRole, liveContext),
    [candidate, targetRole, liveContext]
  );

  const availableCount = useMemo(
    () => evidencePayload.sourcesAnalyzed.filter((s) => s.available).length,
    [evidencePayload.sourcesAnalyzed]
  );

  const instantSignals = useMemo(
    () => buildInstantCrossRoundSignals(candidate, liveContext),
    [candidate, liveContext]
  );

  const displayedFindings: CrossRoundFinding[] = useMemo(() => {
    const base = report ? report.findings : instantSignals;
    if (filter === 'all') return base;
    return base.filter((f) => f.status === filter);
  }, [report, instantSignals, filter]);

  const counts = useMemo(() => {
    const base = report ? report.findings : instantSignals;
    return {
      all: base.length,
      contradiction: base.filter((f) => f.status === 'contradiction').length,
      unverified_gap: base.filter((f) => f.status === 'unverified_gap').length,
      aligned: base.filter((f) => f.status === 'aligned').length,
    };
  }, [report, instantSignals]);

  const handleRunAudit = async () => {
    if (isRunning) return;
    setIsRunning(true);
    setErrorMsg(null);
    try {
      const nextReport = await runCrossRoundConsistencyAuditApi({
        candidate,
        targetRole,
        liveContext,
      });
      onSaveReport?.(candidate.candidate_id, nextReport);
      onAppendAudit?.(
        'Cross-Round Consistency Auditor',
        `Audited ${availableCount} sources: ${nextReport.trustVerdict} (${nextReport.consistencyScore}/100, ${nextReport.contradictionCount} contradiction(s))`,
        `${candidate.name} (${candidate.candidate_id})`
      );
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Cross-round consistency check failed.');
    } finally {
      setIsRunning(false);
    }
  };

  const handleCopyProbe = (finding: CrossRoundFinding) => {
    if (!finding.recommendedProbe) return;
    navigator.clipboard?.writeText(finding.recommendedProbe).catch(() => {});
    setCopiedId(finding.id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
      {/* Header */}
      <div className={`${compact ? 'px-4 py-3' : 'px-5 py-4'} bg-slate-50/80 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3`}>
        <div className="flex items-start gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-indigo-50 border border-indigo-200 text-indigo-700 flex items-center justify-center shrink-0 mt-0.5">
            <ArrowRightLeft className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h4 className="text-xs font-bold text-slate-900">
                Automated Cross-Round Consistency Check
              </h4>
              {report ? (
                <span
                  className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${VERDICT_STYLES[report.trustVerdict]}`}
                >
                  {report.trustVerdict} · {report.consistencyScore}/100
                </span>
              ) : instantSignals.some((s) => s.status === 'contradiction') ? (
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full border bg-rose-50 text-rose-800 border-rose-200">
                  Instant Alert: {instantSignals.filter((s) => s.status === 'contradiction').length} divergence(s)
                </span>
              ) : (
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full border bg-slate-100 text-slate-600 border-slate-200">
                  {availableCount}/8 sources ready
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Compares claims across Resume, GitHub, LinkedIn, Screening, Live Panel, Coding Arena, System Design &amp; PR Review.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void handleRunAudit()}
          disabled={isRunning}
          className="px-3 py-1.5 bg-[#6743ee] hover:bg-[#5637d2] disabled:bg-slate-300 text-white rounded-lg text-[11px] font-bold flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors"
        >
          {isRunning ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>Auditing Rounds...</span>
            </>
          ) : report ? (
            <>
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Re-run Audit</span>
            </>
          ) : (
            <>
              <Sparkles className="w-3.5 h-3.5" />
              <span>Run Consistency Audit</span>
            </>
          )}
        </button>
      </div>

      {/* Body */}
      <div className={`${compact ? 'p-4' : 'p-5'} space-y-4`}>
        {/* Source coverage strip */}
        <div className="flex flex-wrap gap-1.5">
          {evidencePayload.sourcesAnalyzed.map((src) => (
            <span
              key={src.source}
              title={src.summary}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[10px] font-semibold ${
                src.available
                  ? 'bg-emerald-50/70 border-emerald-200 text-emerald-800'
                  : 'bg-slate-50 border-slate-200 text-slate-400'
              }`}
            >
              {src.available ? (
                <ShieldCheck className="w-3 h-3 text-emerald-600" />
              ) : (
                <span className="w-1.5 h-1.5 rounded-full bg-slate-300" />
              )}
              <span>{src.label}</span>
            </span>
          ))}
        </div>

        {/* Error banner */}
        {errorMsg && (
          <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-[11px] flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Executive Summary */}
        {report && (
          <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-xs text-slate-700 leading-relaxed">{report.executiveSummary}</p>
            <div className="flex items-center gap-3 shrink-0 text-[10px] font-bold">
              <div className="text-center">
                <div className="text-base font-extrabold text-rose-700 tabular-nums">
                  {report.contradictionCount}
                </div>
                <div className="text-slate-500 uppercase tracking-wide">Flags</div>
              </div>
              <div className="h-7 w-px bg-slate-200" />
              <div className="text-center">
                <div className="text-base font-extrabold text-emerald-700 tabular-nums">
                  {report.verifiedAlignmentCount}
                </div>
                <div className="text-slate-500 uppercase tracking-wide">Aligned</div>
              </div>
              <div className="h-7 w-px bg-slate-200" />
              <div className="text-center">
                <div className="text-base font-extrabold text-slate-900 tabular-nums">
                  {report.consistencyScore}
                </div>
                <div className="text-slate-500 uppercase tracking-wide">Score</div>
              </div>
            </div>
          </div>
        )}

        {/* Filter bar */}
        {(report || instantSignals.length > 0) && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex rounded-lg bg-slate-100 p-0.5 border border-slate-200 text-[11px] font-semibold">
              {(['all', 'contradiction', 'unverified_gap', 'aligned'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setFilter(tab)}
                  className={`px-2.5 py-1 rounded-md cursor-pointer transition-colors ${
                    filter === tab
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab === 'all'
                    ? `All (${counts.all})`
                    : tab === 'contradiction'
                      ? `Contradictions (${counts.contradiction})`
                      : tab === 'unverified_gap'
                        ? `Gaps (${counts.unverified_gap})`
                        : `Aligned (${counts.aligned})`}
                </button>
              ))}
            </div>
            {!report && instantSignals.length > 0 && (
              <span className="text-[10px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full">
                Instant pre-scan — run audit for deep claim-by-claim check
              </span>
            )}
            {report && (
              <span className="text-[10px] text-slate-400">
                Audited {new Date(report.checkedAt).toLocaleString()}
              </span>
            )}
          </div>
        )}

        {/* Findings List */}
        {displayedFindings.length > 0 ? (
          <div className="space-y-2.5">
            {displayedFindings.map((finding) => {
              const meta = STATUS_META[finding.status];
              return (
                <div
                  key={finding.id}
                  className={`rounded-xl border p-3.5 space-y-2.5 ${
                    finding.status === 'contradiction' && finding.severity === 'critical'
                      ? 'border-rose-300 bg-rose-50/40'
                      : finding.status === 'contradiction'
                        ? 'border-amber-200 bg-amber-50/30'
                        : finding.status === 'aligned'
                          ? 'border-emerald-200 bg-emerald-50/30'
                          : 'border-slate-200 bg-slate-50/40'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-bold ${meta.style}`}
                      >
                        {meta.icon}
                        <span>{meta.label}</span>
                      </span>
                      {finding.severity === 'critical' && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border bg-rose-100 text-rose-800 border-rose-300 text-[10px] font-bold">
                          <ShieldAlert className="w-3 h-3" />
                          <span>Critical</span>
                        </span>
                      )}
                      <span className="text-xs font-bold text-slate-900">{finding.claimTopic}</span>
                    </div>
                  </div>

                  {/* Side-by-side comparison */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                    <div className="rounded-lg bg-white border border-slate-200 p-2.5">
                      <span
                        className={`inline-flex items-center px-1.5 py-0.5 rounded border text-[9px] font-bold uppercase tracking-wide ${SOURCE_BADGE_STYLES[finding.sourceA]}`}
                      >
                        {CROSS_ROUND_SOURCE_LABELS[finding.sourceA]}
                      </span>
                      <p className="text-[11px] text-slate-700 mt-1.5 leading-relaxed">
                        &ldquo;{finding.sourceAQuote}&rdquo;
                      </p>
                    </div>
                    <div className="rounded-lg bg-white border border-slate-200 p-2.5">
                      <span
                        className={`inline-flex items-center px-1.5 py-0.5 rounded border text-[9px] font-bold uppercase tracking-wide ${SOURCE_BADGE_STYLES[finding.sourceB]}`}
                      >
                        {CROSS_ROUND_SOURCE_LABELS[finding.sourceB]}
                      </span>
                      <p className="text-[11px] text-slate-700 mt-1.5 leading-relaxed">
                        &ldquo;{finding.sourceBQuote}&rdquo;
                      </p>
                    </div>
                  </div>

                  <p className="text-[11px] text-slate-600 leading-relaxed">{finding.explanation}</p>

                  {finding.recommendedProbe && (
                    <div className="flex items-start justify-between gap-2 pt-1.5 border-t border-slate-200/70">
                      <p className="text-[11px] text-indigo-900">
                        <strong className="font-bold">Next Probe:</strong> {finding.recommendedProbe}
                      </p>
                      <button
                        type="button"
                        onClick={() => handleCopyProbe(finding)}
                        className="px-2 py-1 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-[10px] font-semibold text-slate-700 flex items-center gap-1 cursor-pointer shrink-0"
                        title="Copy follow-up probe question"
                      >
                        {copiedId === finding.id ? (
                          <>
                            <Check className="w-3 h-3 text-emerald-600" />
                            <span>Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" />
                            <span>Copy Probe</span>
                          </>
                        )}
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="p-4 rounded-xl bg-slate-50 border border-dashed border-slate-300 text-center">
            <p className="text-xs font-semibold text-slate-700">
              {report
                ? `No findings under "${filter.replace('_', ' ')}" filter.`
                : 'No obvious instant divergences detected yet.'}
            </p>
            <p className="text-[11px] text-slate-500 mt-1">
              {report
                ? 'Switch filters to inspect all verified alignments and cross-round checks.'
                : 'Click "Run Consistency Audit" to deeply compare specific resume claims, GitHub repos, and round feedback.'}
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
