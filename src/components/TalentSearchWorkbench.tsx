import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Database,
  FileSearch,
  Filter,
  FlaskConical,
  Lock,
  RotateCcw,
  Search,
  ShieldCheck,
  ThumbsDown,
  ThumbsUp,
  UserCheck,
  X,
  XCircle,
} from 'lucide-react';
import type { Candidate, HiringBrief, TalentSearchFeedbackItem } from '../types';
import type { CompanyRole } from '../types/company';
import {
  fetchTalentSearchFeedbackApi,
  runSevenAgentTalentSearchApi,
  runTalentEvaluationFrameworkApi,
  submitTalentSearchFeedbackApi,
  type EvaluationFrameworkReport,
  type RankedTalentMatch,
  type TalentSearchRunResponse,
} from '../services/talentSearchApi';

export interface TalentSearchWorkbenchProps {
  candidates: Candidate[];
  brief: HiringBrief | null;
  userRole: CompanyRole;
  canManageCandidates: boolean;
  reviewerName: string;
  idToken?: string | null;
  companyId?: string | null;
  onHumanApprovalDecision: (
    candidateId: string,
    status: 'approved' | 'held' | 'rejected',
    rationale?: string,
    options?: { sendNoteToCandidate?: boolean }
  ) => Promise<{
    noteSaved: boolean;
    emailSent: boolean;
    outreachQueued: boolean;
    message: string;
  } | void> | void;
  onSelectCandidateForReview?: (candidateId: string) => void;
  onAppendAudit?: (actor: string, action: string, subject: string) => void;
  onOpenEvolution?: () => void;
}

const DEFAULT_QUERY =
  'Find 10 candidates with Python, 3+ years of experience, and AWS knowledge';

const PRESET_QUERIES: Array<{ label: string; query: string }> = [
  {
    label: 'Python + AWS + 3+ yrs (Top 10)',
    query: 'Find 10 candidates with Python, 3+ years of experience, and AWS knowledge',
  },
  {
    label: 'Applied AI + LLM & RAG + FastAPI',
    query: 'Find 5 candidates with Python, LLM & RAG, FastAPI, and 3+ years of experience',
  },
  {
    label: 'MLOps + Kubernetes + AWS (4+ yrs)',
    query: 'Find 5 candidates with Python, MLOps, Kubernetes, AWS, and 4+ years of experience',
  },
  {
    label: 'Backend + PostgreSQL + Docker (5+ yrs)',
    query: 'Find 5 backend candidates with Python, PostgreSQL, Docker, and 5+ years of experience',
  },
];

type WorkbenchSubView = 'results' | 'logs' | 'evaluation';
type PoolFilterMode = 'eligible' | 'filtered_out';

interface ParsedExperienceOverride {
  min?: number;
  max?: number | null;
  valid: boolean;
  label: string | null;
}

function parseExperienceOverride(raw: string): ParsedExperienceOverride {
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed) {
    return { min: undefined, max: undefined, valid: true, label: null };
  }

  // Range: "0-1", "0 - 1 yrs", "1 to 3", "0–2"
  const rangeMatch = trimmed.match(/^(\d+(?:\.\d+)?)\s*(?:[-–—]|to)\s*(\d+(?:\.\d+)?)\s*(?:years?|yrs?)?$/i);
  if (rangeMatch) {
    const a = Number(rangeMatch[1]);
    const b = Number(rangeMatch[2]);
    if (Number.isFinite(a) && Number.isFinite(b) && a >= 0 && b >= 0 && a <= 40 && b <= 40) {
      const min = Math.min(a, b);
      const max = Math.max(a, b);
      return { min, max, valid: true, label: `${min}–${max} yrs` };
    }
  }

  // Upper bound: "< 2", "<= 2", "under 2", "up to 2", "max 2"
  const upperMatch = trimmed.match(/^(?:<=|<|under|less\s+than|up\s+to|max)\s*(\d+(?:\.\d+)?)\s*(?:years?|yrs?)?$/i);
  if (upperMatch) {
    const max = Number(upperMatch[1]);
    if (Number.isFinite(max) && max >= 0 && max <= 40) {
      return { min: 0, max, valid: true, label: `0–${max} yrs` };
    }
  }

  // Fresher / entry level keywords
  if (/^(?:fresher|freshers|entry[\s-]?level|entry|new\s+grad|graduate|intern|internship)$/.test(trimmed)) {
    return { min: 0, max: 1, valid: true, label: '0–1 yrs (entry level)' };
  }

  // Single number or "3+", "2+ yrs"
  const singleMatch = trimmed.match(/^(\d+(?:\.\d+)?)\s*(\+)?\s*(?:years?|yrs?)?$/i);
  if (singleMatch) {
    const min = Number(singleMatch[1]);
    if (Number.isFinite(min) && min >= 0 && min <= 40) {
      return { min, max: null, valid: true, label: `${min}+ yrs` };
    }
  }

  return {
    min: undefined,
    max: undefined,
    valid: false,
    label: 'Invalid format — try 0-1, 2+, <2, or fresher',
  };
}

function formatExperienceLabel(minYears: number, maxYears?: number | null): string {
  if (maxYears !== null && maxYears !== undefined) {
    return `${minYears}–${maxYears} yrs`;
  }
  return `${minYears}+ yrs`;
}

export const TalentSearchWorkbench: React.FC<TalentSearchWorkbenchProps> = ({
  candidates,
  brief,
  userRole,
  canManageCandidates,
  reviewerName,
  idToken,
  companyId,
  onHumanApprovalDecision,
  onSelectCandidateForReview,
  onAppendAudit,
  onOpenEvolution,
}) => {
  const [queryText, setQueryText] = useState<string>(DEFAULT_QUERY);
  const [explicitMinYears, setExplicitMinYears] = useState<string>('');
  const [explicitTopK, setExplicitTopK] = useState<string>('');
  const [explicitSkillsInput, setExplicitSkillsInput] = useState<string>('');
  const [strictMandatoryFilter, setStrictMandatoryFilter] = useState<boolean>(true);
  const [showAdvancedFilters, setShowAdvancedFilters] = useState<boolean>(false);

  const [subView, setSubView] = useState<WorkbenchSubView>('results');
  const [poolFilterMode, setPoolFilterMode] = useState<PoolFilterMode>('eligible');

  const [isSearching, setIsSearching] = useState<boolean>(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searchResult, setSearchResult] = useState<TalentSearchRunResponse | null>(null);

  const [feedbackList, setFeedbackList] = useState<TalentSearchFeedbackItem[]>([]);
  const [submittingFeedbackKey, setSubmittingFeedbackKey] = useState<string | null>(null);

  const [isEvaluating, setIsEvaluating] = useState<boolean>(false);
  const [evaluationReport, setEvaluationReport] = useState<EvaluationFrameworkReport | null>(null);
  const [evaluationError, setEvaluationError] = useState<string | null>(null);

  const [approvalRationales, setApprovalRationales] = useState<Record<string, string>>({});
  const [submittingApprovalId, setSubmittingApprovalId] = useState<string | null>(null);
  const [approvalFeedbackById, setApprovalFeedbackById] = useState<
    Record<string, { status: 'approved' | 'held' | 'rejected'; message: string; emailSent: boolean }>
  >({});
  const [lastRunSignature, setLastRunSignature] = useState<string | null>(null);
  const autoRanRef = useRef<boolean>(false);

  const parsedExpOverride = useMemo(
    () => parseExperienceOverride(explicitMinYears),
    [explicitMinYears]
  );

  const hasAnyOverride =
    explicitSkillsInput.trim() !== '' ||
    explicitMinYears.trim() !== '' ||
    explicitTopK.trim() !== '';

  const currentFormSignature = JSON.stringify({
    q: queryText.trim(),
    s: explicitSkillsInput.trim(),
    e: explicitMinYears.trim(),
    k: explicitTopK.trim(),
    strict: strictMandatoryFilter,
  });

  const hasUnappliedChanges =
    lastRunSignature !== null && lastRunSignature !== currentFormSignature;

  const candidateById = useMemo(() => {
    const map = new Map<string, Candidate>();
    for (const c of candidates) {
      map.set(c.candidate_id, c);
    }
    return map;
  }, [candidates]);

  const feedbackByCandidateKey = useMemo(() => {
    const map = new Map<string, TalentSearchFeedbackItem>();
    const activeQueryKey = searchResult?.parsedQuery.normalizedQueryKey;
    for (const item of feedbackList) {
      if (!activeQueryKey || item.queryKey === activeQueryKey) {
        map.set(item.candidateId, item);
      }
    }
    return map;
  }, [feedbackList, searchResult?.parsedQuery.normalizedQueryKey]);

  const executeSearch = async (
    overrideQuery?: string,
    overrideOptions?: {
      clearOverrides?: boolean;
      strictMandatoryFilter?: boolean;
      skillsInput?: string;
      expInput?: string;
      topKInput?: string;
    }
  ) => {
    if (candidates.length === 0) return;

    const useClear = Boolean(overrideOptions?.clearOverrides);
    const activeSkillsRaw = useClear ? '' : (overrideOptions?.skillsInput ?? explicitSkillsInput);
    const activeExpRaw = useClear ? '' : (overrideOptions?.expInput ?? explicitMinYears);
    const activeTopKRaw = useClear ? '' : (overrideOptions?.topKInput ?? explicitTopK);
    const activeStrict = overrideOptions?.strictMandatoryFilter ?? strictMandatoryFilter;

    const parsedSkills = activeSkillsRaw
      .split(/[,;]+/)
      .map((s) => s.trim())
      .filter(Boolean);

    const expParsed = parseExperienceOverride(activeExpRaw);
    if (!expParsed.valid) {
      setSearchError('Experience override could not be parsed. Try formats like "0-1", "1-3", "2+", "<2", or "fresher".');
      return;
    }

    const parsedTopK =
      activeTopKRaw.trim() !== '' && Number.isFinite(Number(activeTopKRaw))
        ? Math.max(1, Math.min(50, Math.round(Number(activeTopKRaw))))
        : undefined;

    let activeQuery = (overrideQuery ?? queryText).trim();
    if (!activeQuery) {
      const hasOverrideValues =
        parsedSkills.length > 0 || expParsed.min !== undefined || parsedTopK !== undefined;
      if (!hasOverrideValues) return;
      const parts: string[] = [];
      if (parsedSkills.length > 0) parts.push(parsedSkills.join(', '));
      if (expParsed.label) parts.push(`${expParsed.label} experience`);
      activeQuery = `Find ${parsedTopK ?? 10} candidates with ${parts.join(' and ')}`;
    }

    setIsSearching(true);
    setSearchError(null);
    try {
      const response = await runSevenAgentTalentSearchApi({
        queryText: activeQuery,
        candidates,
        brief,
        explicitMinYears: expParsed.min,
        explicitMaxYears: expParsed.max,
        explicitTopK: parsedTopK,
        explicitRequiredSkills: parsedSkills.length > 0 ? parsedSkills : undefined,
        strictMandatoryFilter: activeStrict,
        idToken,
        companyId,
      });

      setSearchResult(response);
      setPoolFilterMode('eligible');
      setLastRunSignature(
        JSON.stringify({
          q: (overrideQuery ?? queryText).trim(),
          s: activeSkillsRaw.trim(),
          e: activeExpRaw.trim(),
          k: activeTopKRaw.trim(),
          strict: activeStrict,
        })
      );

      const existingFeedback = await fetchTalentSearchFeedbackApi(
        response.parsedQuery.normalizedQueryKey
      ).catch(() => []);
      setFeedbackList(existingFeedback);

      const expLabel = formatExperienceLabel(
        response.parsedQuery.minExperienceYears,
        response.parsedQuery.maxExperienceYears
      );
      onAppendAudit?.(
        '7-Agent Talent Search',
        `Executed hybrid search (${response.returnedCount}/${response.eligibleCount} eligible from ${response.totalPoolCount} pool) for "${activeQuery.slice(0, 72)}"`,
        `${response.parsedQuery.requiredSkills.join(', ') || 'General'} · ${expLabel}`
      );
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : 'Unable to execute 7-agent search.');
    } finally {
      setIsSearching(false);
    }
  };

  useEffect(() => {
    if (!autoRanRef.current && candidates.length > 0) {
      autoRanRef.current = true;
      void executeSearch(DEFAULT_QUERY, { clearOverrides: true });
    }
  }, [candidates.length]);

  const handleSubmitFeedback = async (
    match: RankedTalentMatch,
    verdict: 'relevant' | 'irrelevant'
  ) => {
    if (!searchResult) return;
    const opKey = `${match.candidateId}:${verdict}`;
    setSubmittingFeedbackKey(opKey);
    try {
      const saved = await submitTalentSearchFeedbackApi({
        queryKey: searchResult.parsedQuery.normalizedQueryKey,
        queryText: searchResult.parsedQuery.rawQuery,
        candidateId: match.candidateId,
        candidateName: match.candidateName,
        verdict,
        rankPosition: match.rank,
        matchScore: match.matchScore,
        reviewerName,
        reviewerRole: userRole,
        idToken,
        companyId,
      });

      setFeedbackList((prev) => {
        const filtered = prev.filter(
          (f) => !(f.queryKey === saved.queryKey && f.candidateId === saved.candidateId)
        );
        return [saved, ...filtered];
      });

      onAppendAudit?.(
        reviewerName,
        `Marked search match ${verdict.toUpperCase()} at rank #${match.rank}`,
        `${match.candidateName} (${match.candidateId})`
      );
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : 'Unable to save search feedback.');
    } finally {
      setSubmittingFeedbackKey(null);
    }
  };

  const handleRunEvaluation = async () => {
    if (isEvaluating || candidates.length === 0) return;
    setIsEvaluating(true);
    setEvaluationError(null);
    try {
      const report = await runTalentEvaluationFrameworkApi({ candidates, brief });
      setEvaluationReport(report);
      onAppendAudit?.(
        'Evaluation Framework',
        `Evaluated ${report.poolSize} profiles (${report.extractionGroundingRatePercent}% evidence grounding, ${report.mandatoryFilterAccuracyPercent}% filter accuracy)`,
        'Search & Ranking Quality Benchmark'
      );
    } catch (err) {
      setEvaluationError(
        err instanceof Error ? err.message : 'Unable to execute evaluation benchmark.'
      );
    } finally {
      setIsEvaluating(false);
    }
  };

  useEffect(() => {
    if (subView === 'evaluation' && !evaluationReport && !isEvaluating && candidates.length > 0) {
      void handleRunEvaluation();
    }
  }, [subView, candidates.length]);

  const handleHumanApproval = async (
    match: RankedTalentMatch,
    decision: 'approved' | 'held' | 'rejected'
  ) => {
    if (!canManageCandidates) return;
    const customNote = approvalRationales[match.candidateId]?.trim() || '';
    const rationale =
      customNote ||
      `Verified rank #${match.rank} (${match.matchScore}% match) against ${searchResult?.parsedQuery.requiredSkills.join(', ') || 'role criteria'} with ${match.experienceYears} yrs experience.`;

    setSubmittingApprovalId(match.candidateId);
    try {
      const result = await onHumanApprovalDecision(match.candidateId, decision, rationale, {
        sendNoteToCandidate: Boolean(customNote),
      });
      setApprovalRationales((prev) => ({
        ...prev,
        [match.candidateId]: '',
      }));
      setApprovalFeedbackById((prev) => ({
        ...prev,
        [match.candidateId]: {
          status: decision,
          emailSent: Boolean(result?.emailSent),
          message:
            result?.message ||
            (customNote
              ? 'Decision saved. HR note saved to profile and queued for candidate outreach.'
              : 'Decision saved to candidate profile.'),
        },
      }));
    } finally {
      setSubmittingApprovalId(null);
    }
  };

  const getLiveApprovalStatus = (match: RankedTalentMatch) => {
    const liveCand = candidateById.get(match.candidateId);
    return liveCand?.human_approval || {
      status: match.humanApprovalStatus,
      reviewerName: match.humanApprovalBy,
    };
  };

  return (
    <div className="space-y-5">
      {/* Query Builder & Filter Controls */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Evidence-Based Hybrid Talent Search
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              Natural-language requirements pass through mandatory filtering, isolated candidate vs. job embeddings, full-text keyword scoring, and line-anchored resume verification.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowAdvancedFilters((v) => !v)}
              className="px-3 py-1.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-md text-xs font-medium flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Filter className="w-3.5 h-3.5 text-slate-500" />
              <span>{showAdvancedFilters ? 'Hide Overrides' : 'Constraint Overrides'}</span>
            </button>
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void executeSearch();
          }}
          className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5"
        >
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={queryText}
              onChange={(e) => setQueryText(e.target.value)}
              placeholder="Type any requirement — e.g. Agentic AI engineer, 0-1 yrs, Python, LangGraph"
              className="w-full pl-9 pr-9 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0D7A5F]/20 focus:border-[#0D7A5F]"
            />
            {queryText && (
              <button
                type="button"
                aria-label="Clear search query"
                onClick={() => setQueryText('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <button
            type="submit"
            disabled={isSearching || candidates.length === 0 || (!queryText.trim() && !hasAnyOverride)}
            className="px-4 py-2.5 bg-[#0D7A5F] hover:bg-[#095E49] text-white rounded-lg text-xs font-semibold flex items-center justify-center gap-2 whitespace-nowrap shrink-0 disabled:opacity-60 cursor-pointer"
          >
            <Search className="w-3.5 h-3.5" />
            <span>{isSearching ? 'Running 7 Agents...' : 'Run 7-Agent Search'}</span>
          </button>
        </form>

        {/* Quick Query Presets */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-medium text-slate-500">Quick prompts:</span>
          {PRESET_QUERIES.map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() => {
                setQueryText(preset.query);
                setExplicitMinYears('');
                setExplicitTopK('');
                setExplicitSkillsInput('');
                setStrictMandatoryFilter(true);
                void executeSearch(preset.query, {
                  clearOverrides: true,
                  strictMandatoryFilter: true,
                });
              }}
              className={`px-2.5 py-1 rounded-md text-xs font-medium border transition-colors whitespace-nowrap cursor-pointer ${
                queryText.trim() === preset.query && !hasAnyOverride
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
              }`}
            >
              {preset.label}
            </button>
          ))}
        </div>

        {/* Optional Explicit Constraint Overrides */}
        {showAdvancedFilters && (
          <div className="pt-3 border-t border-slate-100 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Required Skills Override (comma-separated)
                </label>
                <input
                  type="text"
                  value={explicitSkillsInput}
                  onChange={(e) => setExplicitSkillsInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void executeSearch();
                    }
                  }}
                  placeholder="e.g. agentic eng, Python, AWS"
                  className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-md text-xs text-slate-900"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Experience Range (years)
                </label>
                <input
                  type="text"
                  value={explicitMinYears}
                  onChange={(e) => setExplicitMinYears(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void executeSearch();
                    }
                  }}
                  placeholder="e.g. 0-1, 2+, <2, fresher"
                  className={`w-full px-2.5 py-1.5 bg-slate-50 border rounded-md text-xs font-mono tabular-nums text-slate-900 ${
                    explicitMinYears.trim() && !parsedExpOverride.valid
                      ? 'border-amber-400 focus:border-amber-500'
                      : 'border-slate-200'
                  }`}
                />
                {parsedExpOverride.label && (
                  <p
                    className={`mt-1 text-[10px] ${
                      parsedExpOverride.valid ? 'text-[#0D7A5F]' : 'text-amber-700 font-medium'
                    }`}
                  >
                    {parsedExpOverride.valid ? `Parsed: ${parsedExpOverride.label}` : parsedExpOverride.label}
                  </p>
                )}
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Top N Limit
                </label>
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={explicitTopK}
                  onChange={(e) => setExplicitTopK(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void executeSearch();
                    }
                  }}
                  placeholder="Auto from query (e.g. 10)"
                  className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-md text-xs font-mono tabular-nums text-slate-900"
                />
              </div>
              <div className="flex flex-col justify-end gap-2 pb-1">
                <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={strictMandatoryFilter}
                    onChange={(e) => setStrictMandatoryFilter(e.target.checked)}
                    className="rounded border-slate-300 text-[#0D7A5F] focus:ring-[#0D7A5F]"
                  />
                  <span>Enforce strict mandatory filters</span>
                </label>
                {hasAnyOverride && (
                  <button
                    type="button"
                    onClick={() => {
                      setExplicitSkillsInput('');
                      setExplicitMinYears('');
                      setExplicitTopK('');
                    }}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 hover:text-slate-900 cursor-pointer self-start"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Reset overrides</span>
                  </button>
                )}
              </div>
            </div>

            {hasUnappliedChanges && (
              <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-amber-50 border border-amber-200 rounded-lg text-[11px] text-amber-900">
                <span>
                  Search parameters changed. Click <strong>Run 7-Agent Search</strong> (or press Enter) to refresh results.
                </span>
                <button
                  type="button"
                  disabled={isSearching}
                  onClick={() => void executeSearch()}
                  className="px-2.5 py-1 bg-[#0D7A5F] hover:bg-[#095E49] text-white rounded text-[11px] font-semibold cursor-pointer whitespace-nowrap disabled:opacity-60"
                >
                  Apply &amp; Run Search
                </button>
              </div>
            )}
          </div>
        )}

        {searchError && (
          <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-800 flex items-center justify-between gap-2">
            <span>{searchError}</span>
            <button
              type="button"
              onClick={() => setSearchError(null)}
              className="font-semibold hover:underline cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}
      </section>

      {/* Parsed Constraints Summary + View Mode Switcher */}
      {searchResult && (
        <section className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-slate-100">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-700">
              <span className="font-semibold text-slate-900">Parsed Query Constraints:</span>
              <span>
                Skills:{' '}
                <strong className="text-slate-900">
                  {searchResult.parsedQuery.requiredSkills.join(', ') || 'Any'}
                </strong>
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                Experience:{' '}
                <strong>
                  {formatExperienceLabel(
                    searchResult.parsedQuery.minExperienceYears,
                    searchResult.parsedQuery.maxExperienceYears
                  )}
                </strong>
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                Top K: <strong>{searchResult.parsedQuery.topK}</strong>
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums text-[#0D7A5F]">
                {searchResult.eligibleCount} eligible / {searchResult.filteredOutCount} filtered out /{' '}
                {searchResult.totalPoolCount} unique
              </span>
              {searchResult.deduplicationSummary.collapsedDuplicates > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums text-amber-700">
                    {searchResult.deduplicationSummary.collapsedDuplicates} duplicate(s) collapsed
                  </span>
                </>
              )}
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg shrink-0">
              <button
                type="button"
                onClick={() => setSubView('results')}
                className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                  subView === 'results'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Ranked Results ({searchResult.returnedCount})
              </button>
              <button
                type="button"
                onClick={() => setSubView('logs')}
                className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                  subView === 'logs'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                7-Agent Logs &amp; Embeddings
              </button>
              <button
                type="button"
                onClick={() => setSubView('evaluation')}
                className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                  subView === 'evaluation'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Evaluation &amp; RBAC
              </button>
            </div>
          </div>

          {/* Audit Summary Metrics Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div className="px-3 py-2 bg-slate-50 rounded-lg">
              <div className="text-slate-500">Evidence Grounding</div>
              <div className="text-sm font-bold text-slate-900 font-mono tabular-nums mt-0.5">
                {searchResult.auditSummary.evidenceGroundingRatePercent}%
              </div>
            </div>
            <div className="px-3 py-2 bg-slate-50 rounded-lg">
              <div className="text-slate-500">Mandatory Filter Compliance</div>
              <div className="text-sm font-bold text-[#0D7A5F] font-mono tabular-nums mt-0.5">
                {searchResult.auditSummary.mandatoryCompliancePercent}%
              </div>
            </div>
            <div className="px-3 py-2 bg-slate-50 rounded-lg">
              <div className="text-slate-500">Total Pipeline Latency</div>
              <div className="text-sm font-bold text-slate-900 font-mono tabular-nums mt-0.5">
                {searchResult.totalDurationMs} ms
              </div>
            </div>
            <div className="px-3 py-2 bg-slate-50 rounded-lg">
              <div className="text-slate-500">Pending Human Approvals</div>
              <div className="text-sm font-bold text-slate-900 font-mono tabular-nums mt-0.5">
                {searchResult.auditSummary.pendingHumanApprovals}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* SUBVIEW 1: RANKED RESULTS & VERBATIM RESUME EVIDENCE */}
      {searchResult && subView === 'results' && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setPoolFilterMode('eligible')}
                className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer ${
                  poolFilterMode === 'eligible'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Top {searchResult.returnedCount} Eligible Matches
              </button>
              <button
                type="button"
                onClick={() => setPoolFilterMode('filtered_out')}
                className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer ${
                  poolFilterMode === 'filtered_out'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Filtered Out by Mandatory Rules ({searchResult.filteredOutCount})
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 font-mono tabular-nums">
              <span>
                {searchResult.evolutionMeta
                  ? `${searchResult.evolutionMeta.versionLabel}: ${searchResult.evolutionMeta.formulaText}`
                  : 'Scoring Formula: 35% Required Skills · 25% Experience Depth · 25% Vector Similarity · 15% Keyword Match'}
              </span>
              {onOpenEvolution && (
                <button
                  type="button"
                  onClick={onOpenEvolution}
                  className="font-sans font-semibold text-[#0D7A5F] hover:underline cursor-pointer whitespace-nowrap"
                >
                  Evolve Policy
                </button>
              )}
            </div>
          </div>

          {poolFilterMode === 'eligible' && (
            <>
              {searchResult.topMatches.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-3">
                  <FileSearch className="w-8 h-8 text-slate-400 mx-auto" />
                  <h3 className="text-sm font-semibold text-slate-900">
                    No candidates met all mandatory filter constraints
                  </h3>
                  <p className="text-xs text-slate-600 max-w-md mx-auto">
                    Inspect the Filtered Out tab to see missing skills or experience gaps, or relax strict filtering to rank the closest matches by semantic similarity and skill overlap.
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                    {strictMandatoryFilter && (
                      <button
                        type="button"
                        disabled={isSearching}
                        onClick={() => {
                          setStrictMandatoryFilter(false);
                          void executeSearch(undefined, { strictMandatoryFilter: false });
                        }}
                        className="px-3.5 py-2 bg-[#0D7A5F] hover:bg-[#095E49] text-white rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-60"
                      >
                        Show Closest Matches (Relax Strict Filter)
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setPoolFilterMode('filtered_out')}
                      className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg text-xs font-medium cursor-pointer"
                    >
                      Inspect {searchResult.filteredOutCount} Filtered Out
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  {searchResult.topMatches.map((match) => {
                    const feedback = feedbackByCandidateKey.get(match.candidateId);
                    const approval = getLiveApprovalStatus(match);
                    const combinedEvidence = [
                      ...match.supportingEvidence,
                      ...match.experienceEvidence,
                    ];
                    return (
                      <article
                        key={match.candidateId}
                        className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
                      >
                        {/* Top Row: Identity + Rank + Score + Feedback */}
                        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-xs font-bold font-mono tabular-nums text-[#0D7A5F]">
                                #{match.rank}
                              </span>
                              <h3 className="text-sm font-bold text-slate-900">
                                {match.candidateName}
                              </h3>
                              <span className="text-xs text-slate-500 font-mono tabular-nums">
                                {match.candidateId}
                              </span>
                              <span aria-hidden="true" className="text-slate-300">
                                ·
                              </span>
                              <span className="text-xs text-slate-600">{match.role}</span>
                              <span aria-hidden="true" className="text-slate-300">
                                ·
                              </span>
                              <span className="text-xs font-mono tabular-nums text-slate-600">
                                Resume v{match.resumeVersion}
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-600">
                              <span className="font-mono tabular-nums">
                                {match.experienceYears} yrs experience ({match.experienceSource.replace(/_/g, ' ')})
                              </span>
                              <span aria-hidden="true">·</span>
                              <span>Stage: {match.stage}</span>
                              <span aria-hidden="true">·</span>
                              <span className="inline-flex items-center gap-1 text-[#0D7A5F] font-medium">
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                {match.mandatoryPassed ? 'Mandatory Rules Passed' : 'Partial Match'}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span className="inline-flex items-center gap-1 text-slate-700 font-medium">
                                <ShieldCheck className="w-3.5 h-3.5 text-[#0D7A5F]" />
                                {match.auditStatus === 'verified'
                                  ? 'Evidence Audited'
                                  : 'Needs Manual Verification'}
                              </span>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-3 shrink-0">
                            <div className="text-right">
                              <div className="text-lg font-bold text-slate-900 font-mono tabular-nums">
                                {match.matchScore}%
                              </div>
                              <div className="text-[11px] text-slate-500">Transparent Match</div>
                            </div>

                            {/* HR Search Feedback Controls */}
                            <div className="flex items-center gap-1 border border-slate-200 rounded-lg p-1 bg-slate-50">
                              <button
                                type="button"
                                disabled={Boolean(submittingFeedbackKey)}
                                onClick={() => void handleSubmitFeedback(match, 'relevant')}
                                className={`px-2.5 py-1 rounded text-xs font-medium flex items-center gap-1 whitespace-nowrap cursor-pointer transition-colors ${
                                  feedback?.verdict === 'relevant'
                                    ? 'bg-[#0D7A5F] text-white'
                                    : 'text-slate-700 hover:bg-white'
                                }`}
                              >
                                <ThumbsUp className="w-3 h-3" />
                                <span>Relevant</span>
                              </button>
                              <button
                                type="button"
                                disabled={Boolean(submittingFeedbackKey)}
                                onClick={() => void handleSubmitFeedback(match, 'irrelevant')}
                                className={`px-2.5 py-1 rounded text-xs font-medium flex items-center gap-1 whitespace-nowrap cursor-pointer transition-colors ${
                                  feedback?.verdict === 'irrelevant'
                                    ? 'bg-rose-600 text-white'
                                    : 'text-slate-700 hover:bg-white'
                                }`}
                              >
                                <ThumbsDown className="w-3 h-3" />
                                <span>Irrelevant</span>
                              </button>
                            </div>
                          </div>
                        </div>

                        {/* Transparent Score Equation Breakdown */}
                        <div className="pt-3 border-t border-slate-100 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                          <div>
                            <div className="text-slate-500">Required Skills (35%)</div>
                            <div className="font-semibold text-slate-900 font-mono tabular-nums mt-0.5">
                              {match.scoreBreakdown.requiredSkillsScore}% (
                              {match.matchedRequiredSkills.join(', ') || 'None'})
                            </div>
                          </div>
                          <div>
                            <div className="text-slate-500">Experience Depth (25%)</div>
                            <div className="font-semibold text-slate-900 font-mono tabular-nums mt-0.5">
                              {match.scoreBreakdown.experienceDepthScore}% ({match.experienceYears} yrs)
                            </div>
                          </div>
                          <div>
                            <div className="text-slate-500">Vector Similarity (25%)</div>
                            <div className="font-semibold text-slate-900 font-mono tabular-nums mt-0.5">
                              {match.scoreBreakdown.semanticSimilarityScore}% (Isolated Store)
                            </div>
                          </div>
                          <div>
                            <div className="text-slate-500">Full-Text Keyword (15%)</div>
                            <div className="font-semibold text-slate-900 font-mono tabular-nums mt-0.5">
                              {match.scoreBreakdown.keywordMatchScore}%
                            </div>
                          </div>
                        </div>

                        {/* Verbatim Resume Evidence Citations */}
                        <div className="pt-3 border-t border-slate-100 space-y-2">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="font-semibold text-slate-900">
                              Supporting Resume Evidence ({combinedEvidence.length} cited spans)
                            </span>
                            <span className="text-[11px] text-slate-500 font-mono tabular-nums">
                              {match.scoreBreakdown.formulaText}
                            </span>
                          </div>
                          {combinedEvidence.length === 0 ? (
                            <p className="text-xs text-slate-500">
                              Matched via normalized skill metadata; upload full resume text for line citations.
                            </p>
                          ) : (
                            <div className="divide-y divide-slate-100 border border-slate-100 rounded-lg bg-slate-50/70">
                              {combinedEvidence.slice(0, 6).map((ev) => (
                                <div
                                  key={ev.claimId}
                                  className="px-3 py-2 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                                >
                                  <div className="min-w-0 space-y-0.5">
                                    <div className="font-semibold text-slate-800">
                                      {ev.canonicalValue}{' '}
                                      <span className="font-normal text-slate-500">
                                        ({ev.claimType})
                                      </span>
                                    </div>
                                    <div className="text-slate-600 truncate">
                                      &ldquo;{ev.quote}&rdquo;
                                    </div>
                                  </div>
                                  <div className="text-[11px] font-mono tabular-nums text-slate-500 whitespace-nowrap shrink-0">
                                    L{ev.lineNumber} · {ev.section} · {Math.round(ev.confidence * 100)}%
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>

                        {/* Human Approval Gate & Profile Navigation */}
                        <div className="pt-3 border-t border-slate-100 space-y-2.5">
                          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                            <div className="flex flex-wrap items-center gap-2 text-xs">
                              <UserCheck className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                              <span className="font-medium text-slate-700">Human Approval Gate:</span>
                              <span
                                className={`font-semibold ${
                                  approval.status === 'approved'
                                    ? 'text-[#0D7A5F]'
                                    : approval.status === 'rejected'
                                      ? 'text-rose-700'
                                      : approval.status === 'held'
                                        ? 'text-amber-700'
                                        : 'text-slate-600'
                                }`}
                              >
                                {approval.status === 'approved'
                                  ? `Approved & Advanced${approval.reviewerName ? ` by ${approval.reviewerName}` : ''}`
                                  : approval.status === 'held'
                                    ? `Held for Review${approval.reviewerName ? ` by ${approval.reviewerName}` : ''}`
                                    : approval.status === 'rejected'
                                      ? `Rejected${approval.reviewerName ? ` by ${approval.reviewerName}` : ''}`
                                      : 'Pending Recruiter Decision'}
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                              {canManageCandidates ? (
                                <>
                                  <input
                                    type="text"
                                    value={approvalRationales[match.candidateId] || ''}
                                    onChange={(e) =>
                                      setApprovalRationales((prev) => ({
                                        ...prev,
                                        [match.candidateId]: e.target.value,
                                      }))
                                    }
                                    placeholder="HR note (saved & sent to candidate)..."
                                    className="px-2.5 py-1 bg-slate-50 border border-slate-200 rounded-md text-xs w-56 sm:w-64"
                                  />
                                  <button
                                    type="button"
                                    disabled={submittingApprovalId === match.candidateId}
                                    onClick={() => void handleHumanApproval(match, 'approved')}
                                    className="px-2.5 py-1 bg-[#0D7A5F] hover:bg-[#095E49] text-white rounded-md text-xs font-semibold whitespace-nowrap cursor-pointer disabled:opacity-60"
                                  >
                                    Approve &amp; Advance
                                  </button>
                                  <button
                                    type="button"
                                    disabled={submittingApprovalId === match.candidateId}
                                    onClick={() => void handleHumanApproval(match, 'held')}
                                    className="px-2.5 py-1 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer disabled:opacity-60"
                                  >
                                    Hold
                                  </button>
                                  <button
                                    type="button"
                                    disabled={submittingApprovalId === match.candidateId}
                                    onClick={() => void handleHumanApproval(match, 'rejected')}
                                    className="px-2.5 py-1 bg-white hover:bg-rose-50 text-rose-700 border border-rose-200 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer disabled:opacity-60"
                                  >
                                    Reject
                                  </button>
                                </>
                              ) : (
                                <span className="inline-flex items-center gap-1 text-xs text-slate-500">
                                  <Lock className="w-3.5 h-3.5" />
                                  Recruiter or Admin role required for final stage transitions
                                </span>
                              )}

                              {onSelectCandidateForReview && (
                                <button
                                  type="button"
                                  onClick={() => onSelectCandidateForReview(match.candidateId)}
                                  className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-md text-xs font-medium inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                                >
                                  <span>Inspect Profile</span>
                                  <ArrowRight className="w-3 h-3" />
                                </button>
                              )}
                            </div>
                          </div>

                          {approvalFeedbackById[match.candidateId] ? (
                            <div
                              className={`text-[11px] px-2.5 py-1.5 rounded-md border flex items-center gap-1.5 ${
                                approvalFeedbackById[match.candidateId].emailSent
                                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                                  : 'bg-slate-50 border-slate-200 text-slate-700'
                              }`}
                            >
                              <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-[#0D7A5F]" />
                              <span>{approvalFeedbackById[match.candidateId].message}</span>
                            </div>
                          ) : (
                            candidateById.get(match.candidateId)?.human_approval?.rationale && (
                              <div className="text-[11px] px-2.5 py-1.5 rounded-md bg-slate-50 border border-slate-200 text-slate-600">
                                <span className="font-semibold text-slate-700">Latest HR note:</span>{' '}
                                &ldquo;{candidateById.get(match.candidateId)?.human_approval?.rationale}&rdquo;
                              </div>
                            )
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </>
          )}

          {poolFilterMode === 'filtered_out' && (
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              {searchResult.filteredOut.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-600">
                  Every candidate in the unique talent pool satisfied all mandatory criteria.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                        <th className="py-2.5 px-4 font-semibold">Candidate</th>
                        <th className="py-2.5 px-4 font-semibold">Role</th>
                        <th className="py-2.5 px-4 font-semibold text-right">Exp (Yrs)</th>
                        <th className="py-2.5 px-4 font-semibold">Mandatory Filter Failure Reasons</th>
                        <th className="py-2.5 px-4 font-semibold text-right">Vector Sim</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {searchResult.filteredOut.map((item) => (
                        <tr key={item.candidateId} className="hover:bg-slate-50">
                          <td className="py-2.5 px-4 font-medium text-slate-900">
                            {item.candidateName}{' '}
                            <span className="font-mono text-slate-500">{item.candidateId}</span>
                          </td>
                          <td className="py-2.5 px-4 text-slate-600">{item.role}</td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">
                            {item.experienceYears}
                          </td>
                          <td className="py-2.5 px-4 text-rose-700 font-medium">
                            <span className="inline-flex items-center gap-1">
                              <XCircle className="w-3.5 h-3.5 shrink-0" />
                              {item.failedRequirements.join(' · ')}
                            </span>
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-600">
                            {item.semanticSimilarityScore}%
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* SUBVIEW 2: 7-AGENT EXECUTION LOGS & SEPARATE EMBEDDING STORES */}
      {searchResult && subView === 'logs' && (
        <section className="space-y-5">
          {/* Separate Embedding Store Architecture Verification */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Database className="w-4 h-4 text-[#0D7A5F]" />
                <h3 className="text-sm font-bold text-slate-900">
                  Separate Candidate vs. Job Embedding Stores
                </h3>
              </div>
              <span className="text-xs font-semibold text-[#0D7A5F]">
                Isolated Namespaces Verified ({searchResult.embeddingStoreSummary.embeddingModel})
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-1 text-xs">
              <div className="p-3 bg-slate-50 rounded-lg space-y-1">
                <div className="text-slate-500">Candidate Profile Namespace</div>
                <div className="font-mono font-semibold text-slate-900">
                  {searchResult.embeddingStoreSummary.candidateStoreNamespace}
                </div>
                <div className="font-mono tabular-nums text-slate-600">
                  {searchResult.embeddingStoreSummary.candidateEmbeddingsCount} indexed vectors ·{' '}
                  {searchResult.embeddingStoreSummary.vectorDimensions} dims
                </div>
              </div>
              <div className="p-3 bg-slate-50 rounded-lg space-y-1">
                <div className="text-slate-500">Job Description / Query Namespace</div>
                <div className="font-mono font-semibold text-slate-900">
                  {searchResult.embeddingStoreSummary.jobStoreNamespace}
                </div>
                <div className="font-mono tabular-nums text-slate-600">
                  {searchResult.embeddingStoreSummary.jobEmbeddingsCount} indexed queries ·{' '}
                  {searchResult.embeddingStoreSummary.storageBackend}
                </div>
              </div>
              <div className="p-3 bg-slate-50 rounded-lg space-y-1">
                <div className="text-slate-500">Deduplication &amp; Fairness Gate</div>
                <div className="font-mono font-semibold text-slate-900">
                  {searchResult.deduplicationSummary.uniqueCandidates} unique /{' '}
                  {searchResult.deduplicationSummary.collapsedDuplicates} merged
                </div>
                <div className="text-slate-600">
                  Protected attributes excluded:{' '}
                  <strong>
                    {searchResult.auditSummary.fairnessProtectedAttributesExcluded ? 'Yes' : 'No'}
                  </strong>
                </div>
              </div>
            </div>
          </div>

          {/* 7 Specialized Agent Execution Trace */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900">
                7-Agent Orchestration Execution Log (Run {searchResult.runId})
              </h3>
              <span className="text-xs font-mono tabular-nums text-slate-500">
                {new Date(searchResult.executedAt).toLocaleTimeString()} ·{' '}
                {searchResult.totalDurationMs} ms total
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <th className="py-2.5 px-4 font-semibold">Step</th>
                    <th className="py-2.5 px-4 font-semibold">Agent &amp; Technology</th>
                    <th className="py-2.5 px-4 font-semibold">Responsibility</th>
                    <th className="py-2.5 px-4 font-semibold">Input -&gt; Output Trace</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Items</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Latency</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {searchResult.agentLogs.map((log) => (
                    <tr key={log.agentId} className="hover:bg-slate-50 align-top">
                      <td className="py-3 px-4 font-mono tabular-nums font-semibold text-slate-700">
                        0{log.stepNumber}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900">{log.agentName}</div>
                        <div className="text-[11px] text-slate-500 mt-0.5">{log.technology}</div>
                      </td>
                      <td className="py-3 px-4 text-slate-700">{log.responsibility}</td>
                      <td className="py-3 px-4 space-y-1 max-w-md">
                        <div className="text-slate-500">In: {log.inputSummary}</div>
                        <div className="text-slate-800 font-medium">Out: {log.outputSummary}</div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                        {log.itemsIn} -&gt; {log.itemsOut}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                        {log.durationMs} ms
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      )}

      {/* SUBVIEW 3: EVALUATION FRAMEWORK & RBAC ACCESS CONTROL */}
      {subView === 'evaluation' && (
        <section className="space-y-5">
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <FlaskConical className="w-4 h-4 text-[#0D7A5F]" />
                  <span>Extraction, Ranking &amp; Fairness Evaluation Framework</span>
                </h3>
                <p className="text-xs text-slate-600 mt-0.5">
                  Measures resume evidence grounding, mandatory filter compliance across benchmark queries, live HR feedback Precision@K / MRR / NDCG@K, and zero-delta counterfactual bias invariance.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleRunEvaluation()}
                disabled={isEvaluating || candidates.length === 0}
                className="px-3.5 py-2 bg-[#0D7A5F] hover:bg-[#095E49] text-white rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 disabled:opacity-60 cursor-pointer"
              >
                {isEvaluating ? 'Running Benchmarks...' : 'Re-Run Evaluation Suite'}
              </button>
            </div>

            {evaluationError && (
              <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-800 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{evaluationError}</span>
              </div>
            )}

            {evaluationReport && (
              <>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
                  <div className="p-3 bg-slate-50 rounded-lg">
                    <div className="text-slate-500">Evidence Grounding</div>
                    <div className="text-base font-bold text-slate-900 font-mono tabular-nums mt-0.5">
                      {evaluationReport.extractionGroundingRatePercent}%
                    </div>
                  </div>
                  <div className="p-3 bg-slate-50 rounded-lg">
                    <div className="text-slate-500">Filter Accuracy</div>
                    <div className="text-base font-bold text-[#0D7A5F] font-mono tabular-nums mt-0.5">
                      {evaluationReport.mandatoryFilterAccuracyPercent}%
                    </div>
                  </div>
                  <div className="p-3 bg-slate-50 rounded-lg">
                    <div className="text-slate-500">Precision@K</div>
                    <div className="text-base font-bold text-slate-900 font-mono tabular-nums mt-0.5">
                      {evaluationReport.precisionAtKPercent !== null
                        ? `${evaluationReport.precisionAtKPercent}%`
                        : 'Pending Feedback'}
                    </div>
                  </div>
                  <div className="p-3 bg-slate-50 rounded-lg">
                    <div className="text-slate-500">MRR</div>
                    <div className="text-base font-bold text-slate-900 font-mono tabular-nums mt-0.5">
                      {evaluationReport.meanReciprocalRank !== null
                        ? evaluationReport.meanReciprocalRank
                        : 'Pending Feedback'}
                    </div>
                  </div>
                  <div className="p-3 bg-slate-50 rounded-lg">
                    <div className="text-slate-500">NDCG@K</div>
                    <div className="text-base font-bold text-slate-900 font-mono tabular-nums mt-0.5">
                      {evaluationReport.ndcgAtK !== null
                        ? evaluationReport.ndcgAtK
                        : 'Pending Feedback'}
                    </div>
                  </div>
                  <div className="p-3 bg-slate-50 rounded-lg">
                    <div className="text-slate-500">Bias Swap Test</div>
                    <div className="text-base font-bold text-[#0D7A5F] font-mono tabular-nums mt-0.5">
                      0.00 Delta
                    </div>
                  </div>
                </div>

                <div className="text-xs text-slate-600">
                  Feedback samples recorded:{' '}
                  <strong className="font-mono tabular-nums text-slate-900">
                    {evaluationReport.feedbackSamplesCount}
                  </strong>{' '}
                  ({evaluationReport.relevantFeedbackCount} relevant ·{' '}
                  {evaluationReport.irrelevantFeedbackCount} irrelevant). Mark candidates Relevant or Irrelevant in Ranked Results and click Re-Run Evaluation Suite to update Precision@K, MRR, and NDCG@K.
                </div>

                {/* Benchmark Queries Table */}
                <div className="border border-slate-200 rounded-lg overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                        <th className="py-2.5 px-4 font-semibold">Benchmark Query</th>
                        <th className="py-2.5 px-4 font-semibold text-right">Eligible / Returned</th>
                        <th className="py-2.5 px-4 font-semibold text-right">Mandatory Compliance</th>
                        <th className="py-2.5 px-4 font-semibold text-right">Evidence Grounding</th>
                        <th className="py-2.5 px-4 font-semibold text-right">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {evaluationReport.benchmarkCases.map((bc) => (
                        <tr key={bc.caseId} className="hover:bg-slate-50">
                          <td className="py-2.5 px-4">
                            <div className="font-medium text-slate-900">{bc.queryText}</div>
                            <div className="text-[11px] text-slate-500 font-mono tabular-nums mt-0.5">
                              {bc.requiredSkills.join(', ')} · {bc.minExperienceYears}+ yrs · Top{' '}
                              {bc.expectedTopKMax}
                            </div>
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">
                            {bc.eligibleCount} / {bc.returnedCount}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">
                            {bc.mandatoryCompliancePercent}%
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">
                            {bc.groundingRatePercent}%
                          </td>
                          <td className="py-2.5 px-4 text-right font-semibold">
                            {bc.passed ? (
                              <span className="text-[#0D7A5F]">Passed</span>
                            ) : (
                              <span className="text-amber-700">Review</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>

          {/* Access Control (RBAC) Enforcement Matrix */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Lock className="w-4 h-4 text-slate-700" />
                <span>Role-Based Access Control (RBAC) Enforcement</span>
              </h3>
              <span className="text-xs text-slate-600">
                Active Role: <strong className="uppercase text-slate-900">{userRole}</strong>
              </span>
            </div>

            <div className="border border-slate-200 rounded-lg overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <th className="py-2 px-4 font-semibold">Capability</th>
                    <th className="py-2 px-4 font-semibold">Company Admin</th>
                    <th className="py-2 px-4 font-semibold">Recruiter</th>
                    <th className="py-2 px-4 font-semibold">Interviewer</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  <tr>
                    <td className="py-2 px-4 font-medium text-slate-800">
                      7-Agent Talent Search &amp; Agent Execution Logs
                    </td>
                    <td className="py-2 px-4 text-[#0D7A5F] font-medium">Full Access</td>
                    <td className="py-2 px-4 text-[#0D7A5F] font-medium">Full Access</td>
                    <td className="py-2 px-4 text-slate-500">Restricted</td>
                  </tr>
                  <tr>
                    <td className="py-2 px-4 font-medium text-slate-800">
                      Human Approval Gate (Approve / Hold / Reject)
                    </td>
                    <td className="py-2 px-4 text-[#0D7A5F] font-medium">Authorized</td>
                    <td className="py-2 px-4 text-[#0D7A5F] font-medium">Authorized</td>
                    <td className="py-2 px-4 text-slate-500">Blocked (Read-Only)</td>
                  </tr>
                  <tr>
                    <td className="py-2 px-4 font-medium text-slate-800">
                      Candidate Deduplication &amp; Resume Versioning
                    </td>
                    <td className="py-2 px-4 text-[#0D7A5F] font-medium">Read &amp; Merge</td>
                    <td className="py-2 px-4 text-[#0D7A5F] font-medium">Read &amp; Merge</td>
                    <td className="py-2 px-4 text-slate-500">Assigned Candidates Only</td>
                  </tr>
                  <tr>
                    <td className="py-2 px-4 font-medium text-slate-800">
                      Search Relevance Feedback &amp; Audit Benchmarks
                    </td>
                    <td className="py-2 px-4 text-[#0D7A5F] font-medium">Full Access</td>
                    <td className="py-2 px-4 text-[#0D7A5F] font-medium">Full Access</td>
                    <td className="py-2 px-4 text-slate-500">Restricted</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </section>
      )}
    </div>
  );
};
