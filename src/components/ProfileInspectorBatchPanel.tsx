import React, { useMemo, useState } from 'react';
import {
  Activity,
  ArrowRight,
  Briefcase,
  ChevronDown,
  ChevronUp,
  Code2,
  ExternalLink,
  Loader2,
  Play,
  RefreshCw,
  Search,
  Star,
} from 'lucide-react';
import type { Candidate, CandidateDigitalProfileReport, HiringBrief } from '../types';
import {
  extractProfileUrlsFromCandidate,
  inspectCandidateProfileApi,
} from '../services/profileInspectorApi';
import { getVerdictStyles } from './CandidateProfileInspectorPanel';

export interface ProfileInspectorBatchPanelProps {
  candidates: Candidate[];
  brief: HiringBrief | null;
  canManageCandidates: boolean;
  idToken?: string | null;
  companyId?: string | null;
  onSaveProfileReport: (
    candidateId: string,
    report: CandidateDigitalProfileReport,
    updatedUrls: { githubUrl?: string; linkedinUrl?: string }
  ) => void;
  onSelectCandidateForReview?: (candidateId: string) => void;
  onAppendAudit?: (actor: string, action: string, subject: string) => void;
}

type VerdictFilter = 'all' | 'strong' | 'regular' | 'sporadic' | 'uninspected';

function safeHref(raw?: string | null): string | null {
  if (!raw) return null;
  try {
    const u = new URL(raw);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : null;
  } catch {
    return null;
  }
}

export const ProfileInspectorBatchPanel: React.FC<ProfileInspectorBatchPanelProps> = ({
  candidates,
  brief,
  canManageCandidates,
  idToken,
  companyId,
  onSaveProfileReport,
  onSelectCandidateForReview,
  onAppendAudit,
}) => {
  const [filterMode, setFilterMode] = useState<VerdictFilter>('all');
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [activeInspectId, setActiveInspectId] = useState<string | null>(null);
  const [batchProgress, setBatchProgress] = useState<{ current: number; total: number } | null>(
    null
  );
  const [batchError, setBatchError] = useState<string | null>(null);

  const stats = useMemo(() => {
    let inspected = 0;
    let strong = 0;
    let regular = 0;
    let needsReview = 0;
    for (const c of candidates) {
      const rep = c.digital_profile_report;
      if (!rep) continue;
      inspected += 1;
      if (rep.verdict === 'Strong Builder' || rep.verdict === 'Solid Contributor') strong += 1;
      if (rep.consistencySignals.isRegular) regular += 1;
      if (rep.verdict === 'Low Public Signal' || rep.verdict === 'Needs Manual Review') {
        needsReview += 1;
      }
    }
    return { inspected, strong, regular, needsReview };
  }, [candidates]);

  const filteredCandidates = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return candidates.filter((c) => {
      const rep = c.digital_profile_report;
      if (filterMode === 'strong') {
        if (!rep || (rep.verdict !== 'Strong Builder' && rep.verdict !== 'Solid Contributor')) {
          return false;
        }
      } else if (filterMode === 'regular') {
        if (!rep || !rep.consistencySignals.isRegular) return false;
      } else if (filterMode === 'sporadic') {
        if (!rep || rep.consistencySignals.isRegular) return false;
      } else if (filterMode === 'uninspected') {
        if (rep) return false;
      }
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        (c.detected_title || c.role || '').toLowerCase().includes(q) ||
        (rep?.githubUsername || '').toLowerCase().includes(q) ||
        (rep?.summary || '').toLowerCase().includes(q)
      );
    });
  }, [candidates, filterMode, searchTerm]);

  const inspectOne = async (cand: Candidate) => {
    setActiveInspectId(cand.candidate_id);
    setBatchError(null);
    try {
      const report = await inspectCandidateProfileApi({
        candidate: cand,
        targetRole: brief?.job_title || cand.detected_title || cand.role,
        idToken,
        companyId,
      });
      onSaveProfileReport(cand.candidate_id, report, {
        githubUrl: report.githubUrl || undefined,
        linkedinUrl: report.linkedinUrl || undefined,
      });
      onAppendAudit?.(
        'Profile Inspector Agent',
        `Judged profile as ${report.verdict} (${report.profileScore}/100, ${report.consistencySignals.cadence})`,
        `${cand.name} (${cand.candidate_id})`
      );
      return report;
    } catch (err) {
      setBatchError(
        `Failed inspecting ${cand.name}: ${err instanceof Error ? err.message : 'Unknown error'}`
      );
      return null;
    } finally {
      setActiveInspectId(null);
    }
  };

  const handleBatchInspect = async (onlyMissing: boolean) => {
    if (batchProgress || !canManageCandidates) return;
    const queue = onlyMissing
      ? candidates.filter((c) => !c.digital_profile_report)
      : [...candidates];
    if (queue.length === 0) return;

    setBatchError(null);
    setBatchProgress({ current: 0, total: queue.length });
    for (let i = 0; i < queue.length; i++) {
      setBatchProgress({ current: i + 1, total: queue.length });
      await inspectOne(queue[i]);
    }
    setBatchProgress(null);
  };

  return (
    <div className="space-y-5">
      {/* Header & Batch Controls */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="space-y-1">
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Code2 className="w-4 h-4 text-slate-800" />
              <span>GitHub &amp; LinkedIn Profile Inspector Agent</span>
            </h2>
            <p className="text-xs text-slate-600">
              Batch-inspect candidate GitHub repositories, commit regularity, original build ratios, pros/cons, and resume-to-code verification across your entire pipeline.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={
                !canManageCandidates ||
                Boolean(batchProgress) ||
                candidates.every((c) => Boolean(c.digital_profile_report))
              }
              onClick={() => void handleBatchInspect(true)}
              className="px-3.5 py-2 bg-[#0D7A5F] hover:bg-[#095E49] text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-60"
            >
              {batchProgress ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>
                    Inspecting {batchProgress.current}/{batchProgress.total}...
                  </span>
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>
                    Inspect Uninspected ({candidates.length - stats.inspected})
                  </span>
                </>
              )}
            </button>
            <button
              type="button"
              disabled={!canManageCandidates || Boolean(batchProgress) || candidates.length === 0}
              onClick={() => void handleBatchInspect(false)}
              className="px-3.5 py-2 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Re-Inspect All ({candidates.length})</span>
            </button>
          </div>
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div className="p-3 bg-slate-50 rounded-lg">
            <div className="text-slate-500">Profiles Inspected</div>
            <div className="text-base font-bold text-slate-900 font-mono tabular-nums mt-0.5">
              {stats.inspected} / {candidates.length}
            </div>
          </div>
          <div className="p-3 bg-emerald-50/70 rounded-lg">
            <div className="text-emerald-800">Strong / Solid Builders</div>
            <div className="text-base font-bold text-emerald-900 font-mono tabular-nums mt-0.5">
              {stats.strong}
            </div>
          </div>
          <div className="p-3 bg-teal-50/70 rounded-lg">
            <div className="text-teal-800">Regular Contributors</div>
            <div className="text-base font-bold text-teal-900 font-mono tabular-nums mt-0.5">
              {stats.regular}
            </div>
          </div>
          <div className="p-3 bg-amber-50/70 rounded-lg">
            <div className="text-amber-800">Low Signal / Needs Review</div>
            <div className="text-base font-bold text-amber-900 font-mono tabular-nums mt-0.5">
              {stats.needsReview}
            </div>
          </div>
        </div>

        {batchError && (
          <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-800">
            {batchError}
          </div>
        )}

        {/* Filter & Search Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(
              [
                { id: 'all', label: `All (${candidates.length})` },
                { id: 'strong', label: 'Strong / Solid' },
                { id: 'regular', label: 'Regular Activity' },
                { id: 'sporadic', label: 'Sporadic / Dormant' },
                { id: 'uninspected', label: 'Not Inspected' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setFilterMode(opt.id)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer ${
                  filterMode === opt.id
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Filter candidate or handle..."
              className="w-full pl-8 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-md text-xs text-slate-900"
            />
          </div>
        </div>
      </section>

      {/* Candidate Inspection Cards */}
      <div className="space-y-3">
        {filteredCandidates.map((cand) => {
          const rep = cand.digital_profile_report;
          const urls = extractProfileUrlsFromCandidate(cand);
          const ghHref = safeHref(rep?.githubUrl || urls.githubUrl);
          const liHref = safeHref(rep?.linkedinUrl || urls.linkedinUrl);
          const isExpanded = expandedId === cand.candidate_id;
          const isBusy = activeInspectId === cand.candidate_id;

          return (
            <article
              key={cand.candidate_id}
              className="bg-white border border-slate-200 rounded-xl p-4 space-y-3"
            >
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-bold text-slate-900">{cand.name}</h3>
                    <span className="text-xs text-slate-500">{cand.detected_title || cand.role}</span>
                    {rep ? (
                      <>
                        <span
                          className={`px-2 py-0.5 rounded-full border text-[11px] font-semibold ${getVerdictStyles(
                            rep.verdict
                          )}`}
                        >
                          {rep.verdict} · {rep.profileScore}/100
                        </span>
                        <span
                          className={`text-[11px] font-semibold inline-flex items-center gap-1 ${
                            rep.consistencySignals.isRegular
                              ? 'text-[#0D7A5F]'
                              : 'text-amber-700'
                          }`}
                        >
                          <Activity className="w-3 h-3" />
                          {rep.consistencySignals.cadence}
                        </span>
                      </>
                    ) : (
                      <span className="text-[11px] text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full">
                        Not inspected yet
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600">
                    {ghHref ? (
                      <a
                        href={ghHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 hover:text-[#0D7A5F]"
                      >
                        <Code2 className="w-3.5 h-3.5" />
                        <span>{rep?.githubUsername ? `@${rep.githubUsername}` : 'GitHub'}</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    ) : (
                      <span className="text-slate-400">No GitHub link</span>
                    )}
                    {liHref ? (
                      <a
                        href={liHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[#0A66C2] hover:underline"
                      >
                        <Briefcase className="w-3.5 h-3.5" />
                        <span>LinkedIn</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    ) : (
                      <span className="text-slate-400">No LinkedIn link</span>
                    )}
                    {rep && rep.dataSourceStatus.githubStatus === 'live_fetched' && (
                      <span className="font-mono tabular-nums text-slate-500 inline-flex items-center gap-2">
                        <span>{rep.consistencySignals.publicRepos} repos</span>
                        <span>· {rep.consistencySignals.originalBuildRatioPercent}% original</span>
                        <span className="inline-flex items-center gap-0.5">
                          <Star className="w-3 h-3 text-amber-500" />
                          {rep.consistencySignals.totalStars}
                        </span>
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={!canManageCandidates || isBusy || Boolean(batchProgress)}
                    onClick={() => void inspectOne(cand)}
                    className="px-2.5 py-1.5 bg-[#0D7A5F] hover:bg-[#095E49] text-white rounded-md text-xs font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-60"
                  >
                    {isBusy ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <RefreshCw className="w-3.5 h-3.5" />
                    )}
                    <span>{rep ? 'Re-Inspect' : 'Inspect'}</span>
                  </button>
                  {rep && (
                    <button
                      type="button"
                      onClick={() => setExpandedId(isExpanded ? null : cand.candidate_id)}
                      className="px-2.5 py-1.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-md text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                    >
                      <span>{isExpanded ? 'Hide Details' : 'Pros / Cons'}</span>
                      {isExpanded ? (
                        <ChevronUp className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5" />
                      )}
                    </button>
                  )}
                  {onSelectCandidateForReview && (
                    <button
                      type="button"
                      onClick={() => onSelectCandidateForReview(cand.candidate_id)}
                      className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-md text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                    >
                      <span>Inspect Profile</span>
                      <ArrowRight className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>

              {rep && (
                <p className="text-xs text-slate-700 bg-slate-50 border border-slate-100 rounded-lg px-3 py-2">
                  {rep.summary}
                </p>
              )}

              {rep && isExpanded && (
                <div className="pt-2 border-t border-slate-100 grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                  <div className="space-y-1">
                    <div className="font-semibold text-slate-900">What They Build</div>
                    <ul className="list-disc pl-4 space-y-1 text-slate-700">
                      {rep.whatTheyBuilt.map((b, i) => (
                        <li key={i}>{b}</li>
                      ))}
                    </ul>
                  </div>
                  <div className="space-y-1">
                    <div className="font-semibold text-emerald-800">Pros</div>
                    <ul className="list-disc pl-4 space-y-1 text-emerald-950/90">
                      {rep.pros.map((p, i) => (
                        <li key={i}>{p}</li>
                      ))}
                    </ul>
                  </div>
                  <div className="space-y-1">
                    <div className="font-semibold text-rose-800">Cons / Gaps</div>
                    <ul className="list-disc pl-4 space-y-1 text-rose-950/90">
                      {rep.cons.map((c, i) => (
                        <li key={i}>{c}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              )}
            </article>
          );
        })}

        {filteredCandidates.length === 0 && (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-xs text-slate-500">
            No candidates match the selected filter.
          </div>
        )}
      </div>
    </div>
  );
};
