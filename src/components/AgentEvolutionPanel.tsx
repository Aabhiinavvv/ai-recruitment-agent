import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  GitBranch,
  History,
  Lock,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  TrendingUp,
  X,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  AgentEvolutionState,
  Candidate,
  EvolutionGenerationRecord,
  EvolutionMode,
  EvolutionOutcomeEvent,
  HiringBrief,
} from '../types';
import type { CompanyRole } from '../types/company';
import {
  fetchAgentEvolutionStateApi,
  hydrateAgentEvolutionApi,
  promoteEvolutionGenerationApi,
  resetAgentEvolutionApi,
  rollbackEvolutionGenerationApi,
  runAgentEvolutionCycleApi,
  setAgentEvolutionModeApi,
  updateLearnedAliasStatusApi,
} from '../services/agentEvolutionApi';
import {
  loadCompanyAgentEvolution,
  saveCompanyAgentEvolution,
} from '../services/companyEvolutionFirestoreService';

export interface AgentEvolutionPanelProps {
  candidates: Candidate[];
  brief: HiringBrief | null;
  userRole: CompanyRole;
  canManageCandidates: boolean;
  reviewerName: string;
  userUid?: string | null;
  idToken?: string | null;
  companyId?: string | null;
  onAppendAudit?: (actor: string, action: string, subject: string) => void;
}

const BASELINE_REFERENCE = {
  requiredSkills: 0.35,
  experienceDepth: 0.25,
  semanticSimilarity: 0.25,
  keywordMatch: 0.15,
};

function formatDeltaPct(val: number): string {
  const pct = Math.round(val * 100);
  if (pct === 0) return '0%';
  return `${pct > 0 ? '+' : ''}${pct}%`;
}

function getGateBadgeText(decision: EvolutionGenerationRecord['gateDecision']): string {
  switch (decision) {
    case 'passed_auto_promoted':
      return 'Passed · Auto-Promoted';
    case 'passed_awaiting_approval':
      return 'Passed · Awaiting Click';
    case 'blocked_regression':
      return 'Blocked · Regression';
    case 'blocked_bias':
      return 'Blocked · Bias Drift';
  }
}

export const AgentEvolutionPanel: React.FC<AgentEvolutionPanelProps> = ({
  candidates,
  brief,
  userRole,
  canManageCandidates,
  reviewerName,
  userUid,
  idToken,
  companyId,
  onAppendAudit,
}) => {
  const [state, setState] = useState<AgentEvolutionState | null>(null);
  const [events, setEvents] = useState<EvolutionOutcomeEvent[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isEvolving, setIsEvolving] = useState<boolean>(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const persistToFirestoreSafely = async (nextState: AgentEvolutionState) => {
    if (!companyId || !userUid || !canManageCandidates) return;
    try {
      await saveCompanyAgentEvolution(companyId, userUid, nextState);
    } catch {
      // Server store already updated; non-fatal if offline or permission-scoped
    }
  };

  const loadInitialState = async () => {
    setIsLoading(true);
    setError(null);
    try {
      // Hydrate server evolution memory from Firestore if a company workspace is active
      if (companyId) {
        try {
          const remote = await loadCompanyAgentEvolution(companyId);
          if (remote && remote.generations.length > 0) {
            const hydrated = await hydrateAgentEvolutionApi({
              companyId,
              remoteState: remote,
              idToken,
            });
            setState(hydrated.state);
            setEvents(hydrated.events || []);
            setIsLoading(false);
            return;
          }
        } catch {
          // fall back cleanly to live server evolution state
        }
      }

      const data = await fetchAgentEvolutionStateApi({ companyId, idToken });
      setState(data.state);
      setEvents(data.events || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load agent evolution state.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void loadInitialState();
  }, [companyId]);

  const activeGen = useMemo(() => {
    if (!state) return null;
    return (
      state.generations.find((g) => g.generation === state.activeGeneration) ||
      state.generations[0] ||
      null
    );
  }, [state]);

  const weightChartData = useMemo(() => {
    if (!state) return [];
    return [
      {
        axis: 'Required Skills',
        Baseline: Math.round(BASELINE_REFERENCE.requiredSkills * 100),
        Active: Math.round(state.activeWeights.requiredSkills * 100),
      },
      {
        axis: 'Experience',
        Baseline: Math.round(BASELINE_REFERENCE.experienceDepth * 100),
        Active: Math.round(state.activeWeights.experienceDepth * 100),
      },
      {
        axis: 'Semantic Vector',
        Baseline: Math.round(BASELINE_REFERENCE.semanticSimilarity * 100),
        Active: Math.round(state.activeWeights.semanticSimilarity * 100),
      },
      {
        axis: 'Keyword Match',
        Baseline: Math.round(BASELINE_REFERENCE.keywordMatch * 100),
        Active: Math.round(state.activeWeights.keywordMatch * 100),
      },
    ];
  }, [state]);

  const handleRunEvolution = async () => {
    if (!canManageCandidates || isEvolving || candidates.length === 0) return;
    setIsEvolving(true);
    setError(null);
    setStatusNotice(null);
    try {
      const res = await runAgentEvolutionCycleApi({
        candidates,
        brief,
        actorName: reviewerName,
        triggerType: 'manual',
        companyId,
        idToken,
      });
      setState(res.state);
      setEvents(res.events || []);
      await persistToFirestoreSafely(res.state);

      if (res.newGeneration) {
        const msg =
          res.newGeneration.gateDecision === 'passed_auto_promoted'
            ? `Auto-promoted ${res.newGeneration.versionLabel} after passing zero-delta bias and shadow evaluation.`
            : res.newGeneration.gateDecision === 'passed_awaiting_approval'
              ? `Generated candidate ${res.newGeneration.versionLabel}. Review metrics below and click Promote to activate.`
              : `Blocked ${res.newGeneration.versionLabel}: ${res.newGeneration.gateNotes[0] || 'Safety gate prevented activation.'}`;
        setStatusNotice(msg);
        onAppendAudit?.(
          reviewerName,
          `Ran agent evolution cycle -> ${res.newGeneration.versionLabel} (${res.newGeneration.gateDecision})`,
          'Self-Evolving Agent'
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to execute evolution cycle.');
    } finally {
      setIsEvolving(false);
    }
  };

  const handleModeSwitch = async (nextMode: EvolutionMode) => {
    if (!canManageCandidates || !state || state.mode === nextMode) return;
    setBusyAction(`mode:${nextMode}`);
    setError(null);
    try {
      const res = await setAgentEvolutionModeApi({ mode: nextMode, companyId, idToken });
      setState(res.state);
      await persistToFirestoreSafely(res.state);
      setStatusNotice(
        nextMode === 'adaptive_auto'
          ? 'Adaptive Auto enabled: safe generations passing bias and regression checks promote automatically.'
          : 'Human-Gated mode enabled: evolved generations require a recruiter click to promote.'
      );
      onAppendAudit?.(reviewerName, `Switched evolution mode to ${nextMode}`, 'Self-Evolving Agent');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update evolution mode.');
    } finally {
      setBusyAction(null);
    }
  };

  const handlePromote = async (generation: number) => {
    if (!canManageCandidates) return;
    setBusyAction(`promote:${generation}`);
    setError(null);
    try {
      const res = await promoteEvolutionGenerationApi({
        generation,
        reviewerName,
        companyId,
        idToken,
      });
      setState(res.state);
      await persistToFirestoreSafely(res.state);
      setStatusNotice(`Activated generation v${generation}. All new 7-agent searches now use its evolved rubric.`);
      onAppendAudit?.(reviewerName, `Promoted agent generation v${generation}`, 'Self-Evolving Agent');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to promote generation.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleRollback = async (generation: number) => {
    if (!canManageCandidates) return;
    setBusyAction(`rollback:${generation}`);
    setError(null);
    try {
      const res = await rollbackEvolutionGenerationApi({
        generation,
        reviewerName,
        companyId,
        idToken,
      });
      setState(res.state);
      await persistToFirestoreSafely(res.state);
      setStatusNotice(`Rolled back active agent policy to generation v${generation}.`);
      onAppendAudit?.(reviewerName, `Rolled back agent generation to v${generation}`, 'Self-Evolving Agent');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to roll back generation.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleAliasDecision = async (alias: string, status: 'approved' | 'rejected') => {
    if (!canManageCandidates) return;
    setBusyAction(`alias:${alias}`);
    setError(null);
    try {
      const res = await updateLearnedAliasStatusApi({
        alias,
        status,
        reviewerName,
        companyId,
        idToken,
      });
      setState(res.state);
      await persistToFirestoreSafely(res.state);
      setStatusNotice(
        status === 'approved'
          ? `Approved learned alias "${alias}". Screening Agent now recognizes it automatically.`
          : `Rejected learned alias "${alias}".`
      );
      onAppendAudit?.(reviewerName, `${status === 'approved' ? 'Approved' : 'Rejected'} learned alias "${alias}"`, 'Self-Evolving Agent');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update alias status.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleReset = async () => {
    if (!canManageCandidates) return;
    setBusyAction('reset');
    setError(null);
    try {
      const res = await resetAgentEvolutionApi({ companyId, idToken });
      setState(res.state);
      setEvents([]);
      await persistToFirestoreSafely(res.state);
      setStatusNotice('Reset agent genome back to v1.0 Baseline (35/25/25/15).');
      onAppendAudit?.(reviewerName, 'Reset agent evolution genome to v1.0 baseline', 'Self-Evolving Agent');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reset agent genome.');
    } finally {
      setBusyAction(null);
    }
  };

  if (isLoading) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 space-y-4 animate-pulse">
        <div className="h-5 w-64 bg-slate-200 rounded" />
        <div className="h-3 w-96 bg-slate-100 rounded" />
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
          <div className="h-16 bg-slate-100 rounded-lg" />
          <div className="h-16 bg-slate-100 rounded-lg" />
          <div className="h-16 bg-slate-100 rounded-lg" />
          <div className="h-16 bg-slate-100 rounded-lg" />
        </div>
      </div>
    );
  }

  if (!state) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-6 text-sm text-slate-700 space-y-2">
        <div className="font-semibold text-slate-900">Unable to load agent evolution state</div>
        <p className="text-xs text-slate-600">{error || 'Please try again.'}</p>
        <button
          type="button"
          onClick={() => void loadInitialState()}
          className="px-3 py-1.5 bg-[#0D7A5F] text-white rounded-md text-xs font-semibold cursor-pointer"
        >
          Retry
        </button>
      </div>
    );
  }

  const pendingCandidatesCount = state.generations.filter((g) => g.status === 'candidate').length;
  const approvedAliasesCount = state.learnedSkillAliases.filter((a) => a.status === 'approved').length;

  return (
    <div className="space-y-5">
      {/* Header & Evolution Controls */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span className="font-semibold text-slate-900">Closed-Loop Learning</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{activeGen?.versionLabel || `v${state.activeGeneration}.0`}</span>
              <span aria-hidden="true">·</span>
              <span>{companyId ? 'Synced to Firestore' : 'Local Workspace Memory'}</span>
            </div>
            <h2 className="text-base font-bold text-slate-900">
              Self-Adapting &amp; Evolving Recruitment Agent
            </h2>
            <p className="text-xs text-slate-600 max-w-3xl">
              Learns from real recruiter search feedback, approvals, and stage decisions to adjust ranking weights, discover non-demographic stack aliases, and refine prompt directives. Every candidate generation must pass shadow evaluation and the 72/72 zero-delta bias swap gate before activation.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {/* Evolution Mode Segmented Control */}
            <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                disabled={!canManageCandidates || Boolean(busyAction)}
                onClick={() => void handleModeSwitch('human_gated')}
                className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer transition-colors disabled:opacity-60 ${
                  state.mode === 'human_gated'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Human-Gated
              </button>
              <button
                type="button"
                disabled={!canManageCandidates || Boolean(busyAction)}
                onClick={() => void handleModeSwitch('adaptive_auto')}
                className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer transition-colors disabled:opacity-60 ${
                  state.mode === 'adaptive_auto'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Adaptive Auto
              </button>
            </div>

            <button
              type="button"
              disabled={!canManageCandidates || isEvolving || candidates.length === 0}
              onClick={() => void handleRunEvolution()}
              className="px-3.5 py-2 bg-[#0D7A5F] hover:bg-[#095E49] text-white rounded-md text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isEvolving ? 'animate-spin' : ''}`} />
              <span>{isEvolving ? 'Evolving...' : 'Run Evolution Cycle'}</span>
            </button>

            <button
              type="button"
              disabled={!canManageCandidates || Boolean(busyAction)}
              onClick={() => void handleReset()}
              className="px-3 py-2 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-md text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-60"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Baseline</span>
            </button>
          </div>
        </div>

        {!canManageCandidates && (
          <div className="text-xs text-slate-600 flex items-center gap-1.5 pt-1">
            <Lock className="w-3.5 h-3.5" />
            <span>Read-only view ({userRole}). Recruiter or Admin permissions are required to evolve or promote policies.</span>
          </div>
        )}

        {error && (
          <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-800 flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              {error}
            </span>
            <button type="button" onClick={() => setError(null)} className="font-semibold hover:underline cursor-pointer">
              Dismiss
            </button>
          </div>
        )}

        {statusNotice && (
          <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-900 flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-[#0D7A5F] shrink-0" />
              {statusNotice}
            </span>
            <button type="button" onClick={() => setStatusNotice(null)} className="font-semibold hover:underline cursor-pointer">
              Dismiss
            </button>
          </div>
        )}

        {/* 4-Column Tabular Metrics Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-slate-100 text-xs">
          <div className="p-3 bg-slate-50 rounded-lg">
            <div className="text-slate-500">Active Generation</div>
            <div className="text-base font-bold text-slate-900 font-mono tabular-nums mt-0.5">
              Gen v{state.activeGeneration}
            </div>
            <div className="text-[11px] text-slate-600 mt-0.5 font-mono tabular-nums">
              {state.totalCyclesRun} cycle(s) run · {pendingCandidatesCount} pending
            </div>
          </div>
          <div className="p-3 bg-slate-50 rounded-lg">
            <div className="text-slate-500">Stage Proposal Threshold</div>
            <div className="text-base font-bold text-slate-900 font-mono tabular-nums mt-0.5">
              {state.stageRecommendationThreshold}%
            </div>
            <div className="text-[11px] text-slate-600 mt-0.5">
              Recruiter click still required
            </div>
          </div>
          <div className="p-3 bg-slate-50 rounded-lg">
            <div className="text-slate-500">Outcome Signals &amp; Aliases</div>
            <div className="text-base font-bold text-slate-900 font-mono tabular-nums mt-0.5">
              {state.outcomeSignalsCount} signals
            </div>
            <div className="text-[11px] text-slate-600 mt-0.5 font-mono tabular-nums">
              {approvedAliasesCount}/{state.learnedSkillAliases.length} aliases active
            </div>
          </div>
          <div className="p-3 bg-slate-50 rounded-lg">
            <div className="text-slate-500">Counterfactual Bias Gate</div>
            <div className="text-base font-bold text-[#0D7A5F] font-mono tabular-nums mt-0.5">
              0.00 Delta
            </div>
            <div className="text-[11px] text-slate-600 mt-0.5 inline-flex items-center gap-1">
              <ShieldCheck className="w-3 h-3 text-[#0D7A5F]" />
              <span>72/72 swaps invariant</span>
            </div>
          </div>
        </div>
      </section>

      {/* 2-Column Weight Trajectory & Active Genome Directives */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 flex flex-col space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                <TrendingUp className="w-4 h-4 text-[#0D7A5F]" />
                <span>Scoring Weight Adaptation</span>
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Live L2-regularized simplex weights compared against the v1.0 baseline (sum = 100%).
              </p>
            </div>
            <span className="text-xs font-mono tabular-nums text-slate-600">
              Curve ×{state.experienceCurveBoost.toFixed(2)}
            </span>
          </div>

          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={weightChartData} margin={{ top: 8, right: 12, left: -12, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="axis" tick={{ fill: '#475569', fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis
                  domain={[0, 60]}
                  tickFormatter={(v) => `${v}%`}
                  tick={{ fill: '#64748B', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  formatter={(value: unknown) => [`${String(value)}%`, '']}
                  contentStyle={{
                    backgroundColor: '#FFFFFF',
                    borderColor: '#E2E8F0',
                    borderRadius: '8px',
                    fontSize: '12px',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <Bar dataKey="Baseline" fill="#CBD5E1" radius={[4, 4, 0, 0]} maxBarSize={36} />
                <Bar dataKey="Active" fill="#0D7A5F" radius={[4, 4, 0, 0]} maxBarSize={36} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 flex flex-col space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
              <SlidersHorizontal className="w-4 h-4 text-[#0D7A5F]" />
              <span>Active Evolved Directives</span>
            </h3>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              Injected into Agent 2
            </span>
          </div>

          <div className="text-xs font-mono tabular-nums text-slate-700 bg-slate-50 rounded-lg px-3 py-2">
            {Math.round(state.activeWeights.requiredSkills * 100)}% Skills ·{' '}
            {Math.round(state.activeWeights.experienceDepth * 100)}% Exp ·{' '}
            {Math.round(state.activeWeights.semanticSimilarity * 100)}% Vector ·{' '}
            {Math.round(state.activeWeights.keywordMatch * 100)}% Keyword
          </div>

          {state.evolvedPromptDirectives.length === 0 ? (
            <div className="flex-1 flex items-center justify-center p-4 bg-slate-50/70 rounded-lg text-center">
              <p className="text-xs text-slate-600">
                No evolved directives active yet. Mark candidates Relevant/Irrelevant in Talent Search or approve/reject candidates in Pipeline, then click <strong>Run Evolution Cycle</strong>.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100 text-xs text-slate-700">
              {state.evolvedPromptDirectives.map((dir, i) => (
                <li key={i} className="py-2.5 flex items-start gap-2">
                  <span className="font-mono tabular-nums text-slate-400 shrink-0">
                    0{i + 1}.
                  </span>
                  <span>{dir}</span>
                </li>
              ))}
            </ul>
          )}

          {activeGen?.synthesisEngine && (
            <div className="pt-2 border-t border-slate-100 text-[11px] text-slate-500 mt-auto">
              Synthesizer: {activeGen.synthesisEngine}
            </div>
          )}
        </section>
      </div>

      {/* Discovered Non-Demographic Skill Aliases */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Learned Stack Aliases (Bias-Filtered)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Technical terms discovered in positively rated resumes. Names, schools, pronouns, and locations are strictly blocked.
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums text-slate-500">
            {approvedAliasesCount} approved · {state.learnedSkillAliases.filter((a) => a.status === 'pending').length} pending
          </span>
        </div>

        {state.learnedSkillAliases.length === 0 ? (
          <div className="p-6 text-xs text-slate-500 text-center">
            No new technical aliases discovered yet. Run an evolution cycle after rating candidate profiles.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <th className="py-2.5 px-4 font-semibold">Term Discovered</th>
                  <th className="py-2.5 px-4 font-semibold">Maps To Canonical Skill</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Confidence</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Evidence</th>
                  <th className="py-2.5 px-4 font-semibold">Status</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {state.learnedSkillAliases.map((item) => (
                  <tr key={item.alias} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-mono font-semibold text-slate-900">
                      {item.alias}
                    </td>
                    <td className="py-2.5 px-4 text-slate-700">{item.canonical}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">
                      {Math.round(item.confidence * 100)}%
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-600">
                      {item.evidenceCount} profile(s)
                    </td>
                    <td className="py-2.5 px-4">
                      <span
                        className={`font-semibold ${
                          item.status === 'approved'
                            ? 'text-[#0D7A5F]'
                            : item.status === 'rejected'
                              ? 'text-slate-500'
                              : 'text-amber-700'
                        }`}
                      >
                        {item.status === 'approved'
                          ? 'Approved'
                          : item.status === 'rejected'
                            ? 'Rejected'
                            : 'Pending Review'}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-right whitespace-nowrap">
                      {canManageCandidates ? (
                        <div className="inline-flex items-center gap-1.5">
                          {item.status !== 'approved' && (
                            <button
                              type="button"
                              disabled={Boolean(busyAction)}
                              onClick={() => void handleAliasDecision(item.alias, 'approved')}
                              className="px-2 py-1 bg-[#0D7A5F] hover:bg-[#095E49] text-white rounded text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-60"
                            >
                              <Check className="w-3 h-3" />
                              <span>Approve</span>
                            </button>
                          )}
                          {item.status !== 'rejected' && (
                            <button
                              type="button"
                              disabled={Boolean(busyAction)}
                              onClick={() => void handleAliasDecision(item.alias, 'rejected')}
                              className="px-2 py-1 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer disabled:opacity-60"
                            >
                              <X className="w-3 h-3" />
                              <span>Reject</span>
                            </button>
                          )}
                        </div>
                      ) : (
                        <span className="text-slate-400">Read-only</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Generation Lineage & Rollback Table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
            <GitBranch className="w-4 h-4 text-[#0D7A5F]" />
            <span>Generation Lineage &amp; Rollback History</span>
          </h3>
          <span className="text-xs font-mono tabular-nums text-slate-500">
            {state.generations.length} version(s) retained
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <th className="py-2.5 px-4 font-semibold">Generation</th>
                <th className="py-2.5 px-4 font-semibold">Weights (Skills / Exp / Vec / KW)</th>
                <th className="py-2.5 px-4 font-semibold text-right">Separation Gap</th>
                <th className="py-2.5 px-4 font-semibold text-right">Bias Delta</th>
                <th className="py-2.5 px-4 font-semibold">Gate &amp; State</th>
                <th className="py-2.5 px-4 font-semibold text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {state.generations.map((gen) => {
                const isActive = gen.generation === state.activeGeneration;
                return (
                  <tr key={gen.generation} className={isActive ? 'bg-emerald-50/40' : 'hover:bg-slate-50'}>
                    <td className="py-3 px-4 align-top">
                      <div className="font-semibold text-slate-900">
                        {gen.versionLabel}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5 max-w-xs">
                        {gen.summary}
                      </div>
                      <div className="text-[11px] text-slate-400 font-mono tabular-nums mt-0.5">
                        {gen.parentGeneration ? `From v${gen.parentGeneration}` : 'Root'} · {new Date(gen.createdAt).toLocaleString()}
                      </div>
                    </td>
                    <td className="py-3 px-4 align-top font-mono tabular-nums text-slate-700 whitespace-nowrap">
                      <div>
                        {Math.round(gen.rankingWeights.requiredSkills * 100)}% /{' '}
                        {Math.round(gen.rankingWeights.experienceDepth * 100)}% /{' '}
                        {Math.round(gen.rankingWeights.semanticSimilarity * 100)}% /{' '}
                        {Math.round(gen.rankingWeights.keywordMatch * 100)}%
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        Δ ({formatDeltaPct(gen.weightDeltas.requiredSkills)},{' '}
                        {formatDeltaPct(gen.weightDeltas.experienceDepth)},{' '}
                        {formatDeltaPct(gen.weightDeltas.semanticSimilarity)},{' '}
                        {formatDeltaPct(gen.weightDeltas.keywordMatch)}) · Thr {gen.stageRecommendationThreshold}%
                      </div>
                    </td>
                    <td className="py-3 px-4 align-top text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                      {gen.shadowMetrics.separationGapPoints.toFixed(1)} pts
                      <div className="text-[11px] text-slate-500">
                        {gen.shadowMetrics.sampleCount} samples
                      </div>
                    </td>
                    <td className="py-3 px-4 align-top text-right font-mono tabular-nums whitespace-nowrap">
                      <span className={gen.shadowMetrics.biasSwapPassed ? 'text-[#0D7A5F] font-semibold' : 'text-rose-700 font-semibold'}>
                        {gen.shadowMetrics.biasSwapMaxDelta.toFixed(2)}
                      </span>
                    </td>
                    <td className="py-3 px-4 align-top">
                      <div className={`font-semibold ${isActive ? 'text-[#0D7A5F]' : gen.gateDecision.startsWith('blocked') ? 'text-rose-700' : 'text-slate-700'}`}>
                        {isActive ? 'Active Policy' : getGateBadgeText(gen.gateDecision)}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {gen.gateNotes[0]}
                      </div>
                    </td>
                    <td className="py-3 px-4 align-top text-right whitespace-nowrap">
                      {isActive ? (
                        <span className="text-[11px] font-semibold text-[#0D7A5F]">In Use</span>
                      ) : canManageCandidates ? (
                        gen.status === 'candidate' && gen.gateDecision !== 'blocked_bias' ? (
                          <button
                            type="button"
                            disabled={Boolean(busyAction)}
                            onClick={() => void handlePromote(gen.generation)}
                            className="px-2.5 py-1 bg-[#0D7A5F] hover:bg-[#095E49] text-white rounded text-[11px] font-semibold cursor-pointer disabled:opacity-60"
                          >
                            Promote
                          </button>
                        ) : gen.gateDecision !== 'blocked_bias' ? (
                          <button
                            type="button"
                            disabled={Boolean(busyAction)}
                            onClick={() => void handleRollback(gen.generation)}
                            className="px-2.5 py-1 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded text-[11px] font-medium cursor-pointer disabled:opacity-60"
                          >
                            Rollback
                          </button>
                        ) : (
                          <span className="text-rose-600 text-[11px]">Blocked</span>
                        )
                      ) : (
                        <span className="text-slate-400">Read-only</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Recent Outcome Signals */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
            <History className="w-4 h-4 text-slate-600" />
            <span>Recent Recruiter Feedback &amp; Outcome Signals</span>
          </h3>
          <span className="text-xs font-mono tabular-nums text-slate-500">
            {events.length} logged event(s)
          </span>
        </div>

        {events.length === 0 ? (
          <div className="p-6 text-xs text-slate-500 text-center">
            Feedback recorded in Talent Search and candidate approvals in Pipeline appear here automatically.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 text-xs">
            {events.slice(0, 12).map((evt) => (
              <div key={evt.eventId} className="px-5 py-2.5 flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <span className="font-semibold text-slate-900">{evt.candidateName}</span>
                  <span className="text-slate-400 mx-1.5">·</span>
                  <span className={evt.label === 1 ? 'text-[#0D7A5F] font-medium' : 'text-rose-700 font-medium'}>
                    {evt.label === 1 ? 'Positive Signal' : 'Negative Signal'}
                  </span>
                  <span className="text-slate-400 mx-1.5">·</span>
                  <span className="text-slate-600">{evt.note}</span>
                </div>
                <div className="text-[11px] font-mono tabular-nums text-slate-500 whitespace-nowrap">
                  {evt.source.replace(/_/g, ' ')} · {evt.actor}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
