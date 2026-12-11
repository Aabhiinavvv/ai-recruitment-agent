import React, { useState } from 'react';
import {
  Activity,
  AlertCircle,
  ArrowRight,
  Bot,
  CheckCircle2,
  Cpu,
  Database,
  Layers,
  Loader2,
  Mail,
  Play,
  RefreshCw,
  ShieldCheck,
  Terminal,
  Trophy,
  Users,
  ArrowLeftRight,
} from 'lucide-react';
import type { Candidate, GuestInviteSummary, HiringBrief } from '../types';
import type {
  AgentMeshHealthReport,
  MasterOrchestraRunReport,
} from '../services/masterOrchestraApi';
import {
  clearAllAgentCaches,
  getAgentCacheStats,
} from '../services/agentResponseCache';

interface ArchitectureTabProps {
  healthReport: AgentMeshHealthReport | null;
  isTestingAgents: boolean;
  onRunDiagnosticsTest: () => void;
  masterReport: MasterOrchestraRunReport | null;
  isRunningOrchestra: boolean;
  orchestraError: string | null;
  onDismissOrchestraError: () => void;
  onRunMasterOrchestra: () => void;
  candidates: Candidate[];
  brief: HiringBrief | null;
  guestInvites: GuestInviteSummary[];
  isGmailConnected: boolean;
  onNavigateTab: (tab: 'workflow' | 'interview' | 'architecture') => void;
  onOpenCompareCandidates?: () => void;
}

const DEFAULT_ORCHESTRA_STAGES = [
  {
    stageNumber: 1,
    stageName: 'Agent Mesh Diagnostics & Rubric Gate',
    connectedAgents: ['Agent Health Inspector', 'JD Architect Agent', 'Skills Gap & Fairness Engines'],
    description: 'Verifies PostgreSQL, Node V8 Sandbox, and Gemini model health before scoring team gaps.',
    jumpTab: 'workflow' as const,
    jumpLabel: 'Hiring Pipeline',
  },
  {
    stageNumber: 2,
    stageName: 'Resume Intelligence & Pattern Enrichment',
    connectedAgents: ['Resume Intelligence Agent', 'Local Career Pattern Engine'],
    description: 'Extracts career arcs, skill strengths, and tailored technical interview probes for uploaded resumes.',
    jumpTab: 'workflow' as const,
    jumpLabel: 'Inspect Dossiers',
  },
  {
    stageNumber: 3,
    stageName: 'Executable Code Sandbox & Live Interview Agents',
    connectedAgents: ['Node V8 Sandbox Runner', 'Code Verifier Agent', 'Live Room & Voice Safety Agents'],
    description: 'Executes TypeScript/JS candidate solutions in an isolated VM and feeds live rubric/probe scoring.',
    jumpTab: 'interview' as const,
    jumpLabel: 'AI Interview Room',
  },
  {
    stageNumber: 4,
    stageName: 'Pipeline Orchestrator & Guest Portal Dispatcher',
    connectedAgents: ['Pipeline Autopilot Orchestrator', 'Guest Interview Architect Agent', 'ATS Screener'],
    description: 'Routes candidates across Screening/Technical/Interview/Offered, mints locked Guest Portals, and drafts outreach.',
    jumpTab: 'workflow' as const,
    jumpLabel: 'View Directives',
  },
  {
    stageNumber: 5,
    stageName: 'Comparison Committee & Gmail Follow-Up Synthesis',
    connectedAgents: ['Side-by-Side Comparison Agent', 'Interview Conclusion Synthesizer', 'Follow-Up Email & Gmail Agent'],
    description: 'Ranks top candidates side-by-side and prepares pass/feedback follow-up emails for Gmail dispatch.',
    jumpTab: 'interview' as const,
    jumpLabel: 'Compare & Email',
  },
];

export const ArchitectureTab: React.FC<ArchitectureTabProps> = ({
  healthReport,
  isTestingAgents,
  onRunDiagnosticsTest,
  masterReport,
  isRunningOrchestra,
  orchestraError,
  onDismissOrchestraError,
  onRunMasterOrchestra,
  candidates,
  brief,
  guestInvites,
  isGmailConnected,
  onNavigateTab,
  onOpenCompareCandidates,
}) => {
  const [, setCacheRefreshTick] = useState(0);
  const activeGuestCount = guestInvites.filter((g) => g.status === 'active').length;
  const completedGuestCount = guestInvites.filter((g) => g.status === 'completed').length;

  const overallBadgeClass =
    healthReport?.overallStatus === 'all_operational'
      ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/40'
      : healthReport?.overallStatus === 'fallback_active'
        ? 'bg-amber-500/20 text-amber-200 border-amber-400/40'
        : 'bg-slate-700 text-slate-200 border-slate-600';

  const overallLabel =
    healthReport?.overallStatus === 'all_operational'
      ? 'All Agents Live & Verified'
      : healthReport?.overallStatus === 'fallback_active'
        ? 'Orchestra Connected · Deterministic Fallbacks Ready'
        : healthReport
          ? 'Attention Needed'
          : 'Awaiting Live Diagnostic';

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      {/* Hero Orchestra Control Header */}
      <div className="bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 rounded-2xl p-6 text-white border border-slate-800 shadow-sm space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="p-2 rounded-xl bg-[#6743ee] text-white">
                <Layers className="w-5 h-5" />
              </div>
              <h2 className="text-xl font-bold text-white">
                Master Multi-Agent Orchestra &amp; Health Hub
              </h2>
              <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${overallBadgeClass}`}>
                {overallLabel}
              </span>
            </div>
            <p className="text-xs text-slate-300 max-w-3xl leading-relaxed">
              {healthReport?.summaryHeadline ||
                'Inspect every agent subsystem in real time and execute the connected 5-stage hiring orchestra from resume parsing through live code execution, guest portals, comparison committee, and Gmail outreach.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onRunDiagnosticsTest}
              disabled={isTestingAgents}
              className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-white/10 hover:bg-white/15 text-emerald-200 border border-emerald-400/35 flex items-center gap-2 disabled:opacity-60 cursor-pointer"
            >
              {isTestingAgents ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <RefreshCw className="w-4 h-4" />
              )}
              <span>{isTestingAgents ? 'Probing All Agents...' : 'Test All Agents Now'}</span>
            </button>

            <button
              type="button"
              onClick={onRunMasterOrchestra}
              disabled={isRunningOrchestra || candidates.length === 0}
              className="px-4 py-2 rounded-xl text-xs font-bold bg-[#6743ee] hover:bg-[#5637d2] text-white shadow-sm flex items-center gap-2 disabled:opacity-60 cursor-pointer"
            >
              {isRunningOrchestra ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Play className="w-4 h-4 fill-current" />
              )}
              <span>
                {isRunningOrchestra
                  ? 'Conducting Orchestra...'
                  : 'Conduct All Agents Together'}
              </span>
            </button>
          </div>
        </div>

        {/* Core Infrastructure Probes */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-white/10">
          <div className="p-3.5 rounded-xl bg-white/5 border border-white/10 space-y-1">
            <div className="flex items-center justify-between text-[11px] text-slate-300">
              <span className="flex items-center gap-1.5 font-semibold">
                <Cpu className="w-3.5 h-3.5 text-indigo-300" />
                Gemini Agent Engine
              </span>
              <span
                className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                  healthReport?.infrastructure.geminiLiveVerified
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : healthReport?.infrastructure.geminiKeyConfigured
                      ? 'bg-amber-500/20 text-amber-200'
                      : 'bg-amber-500/20 text-amber-200'
                }`}
              >
                {healthReport?.infrastructure.geminiLiveVerified
                  ? 'Live Verified'
                  : healthReport?.infrastructure.geminiKeyConfigured
                    ? 'Key Present (Probe)'
                    : 'Fallback Ready'}
              </span>
            </div>
            <div className="text-sm font-bold font-mono text-white">
              {healthReport?.infrastructure.model || 'gemini-4-hydrogen'}
            </div>
            <div className="text-[11px] text-slate-400">
              {healthReport?.infrastructure.geminiLiveVerified
                ? `Structured JSON verified (${healthReport.infrastructure.geminiLatencyMs ?? 0}ms)`
                : healthReport?.infrastructure.geminiStatusDetail ||
                  'Add GEMINI_API_KEY in Settings > Secrets for live AI inference; deterministic engines active.'}
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-white/5 border border-white/10 space-y-1">
            <div className="flex items-center justify-between text-[11px] text-slate-300">
              <span className="flex items-center gap-1.5 font-semibold">
                <Database className="w-3.5 h-3.5 text-emerald-300" />
                {healthReport?.infrastructure.databaseConnected
                  ? 'PostgreSQL Persistence'
                  : 'Firestore & Session Store'}
              </span>
              <span
                className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                  healthReport?.infrastructure.databaseConnected
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : 'bg-cyan-500/20 text-cyan-200'
                }`}
              >
                {healthReport?.infrastructure.databaseConnected ? 'Connected' : 'Firestore Active'}
              </span>
            </div>
            <div className="text-sm font-bold font-mono text-white tabular-nums">
              {healthReport?.infrastructure.databaseConnected &&
              healthReport?.infrastructure.databaseLatencyMs !== null &&
              healthReport?.infrastructure.databaseLatencyMs !== undefined
                ? `${healthReport.infrastructure.databaseLatencyMs} ms`
                : 'Cloud + Local Mirror'}
            </div>
            <div className="text-[11px] text-slate-400">
              Candidates: {candidates.length} · Guest Links: {activeGuestCount} active / {completedGuestCount} done
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-white/5 border border-white/10 space-y-1">
            <div className="flex items-center justify-between text-[11px] text-slate-300">
              <span className="flex items-center gap-1.5 font-semibold">
                <Terminal className="w-3.5 h-3.5 text-cyan-300" />
                Node V8 Sandbox VM
              </span>
              <span
                className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                  healthReport?.infrastructure.codeSandboxOperational
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : 'bg-rose-500/20 text-rose-300'
                }`}
              >
                {healthReport?.infrastructure.codeSandboxOperational ? 'Verified' : 'Error'}
              </span>
            </div>
            <div className="text-sm font-bold font-mono text-white tabular-nums">
              {healthReport ? `${healthReport.infrastructure.codeSandboxLatencyMs} ms` : 'Isolated VM'}
            </div>
            <div className="text-[11px] text-slate-400">
              Executes TypeScript &amp; JavaScript submissions against unit tests.
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-white/5 border border-white/10 space-y-1">
            <div className="flex items-center justify-between text-[11px] text-slate-300">
              <span className="flex items-center gap-1.5 font-semibold">
                <Mail className="w-3.5 h-3.5 text-purple-300" />
                Gmail Follow-Up Dispatch
              </span>
              <span
                className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                  isGmailConnected
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : 'bg-slate-600 text-slate-200'
                }`}
              >
                {isGmailConnected ? 'OAuth Armed' : 'Queue Mode'}
              </span>
            </div>
            <div className="text-sm font-bold text-white truncate">
              {brief?.job_title || 'AI/ML Engineer'}
            </div>
            <div className="text-[11px] text-slate-400">
              {isGmailConnected
                ? 'Authorized to dispatch personalized candidate invitations.'
                : 'Connect Gmail in Email Draft or Interview Conclusion to send.'}
            </div>
          </div>
        </div>
      </div>

      {orchestraError && (
        <div className="p-4 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-900 flex items-center justify-between gap-3">
          <span className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            <span>{orchestraError}</span>
          </span>
          <button
            type="button"
            onClick={onDismissOrchestraError}
            className="font-semibold text-rose-700 hover:text-rose-950 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* 5-Stage End-to-End Connected Orchestra Pipeline */}
      <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-2xs space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Activity className="w-4 h-4 text-[#6743ee]" />
              5-Stage Connected Agent Orchestra Flow
            </h3>
            <p className="text-xs text-slate-500">
              Each stage hands enriched structured output directly into the next downstream agent group.
            </p>
          </div>
          {masterReport && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-mono font-semibold text-indigo-700 bg-indigo-50 px-3 py-1 rounded-full border border-indigo-200 tabular-nums">
                {masterReport.optimizationMetrics.optimizationSummary}
              </span>
              {getAgentCacheStats().entries > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    clearAllAgentCaches();
                    setCacheRefreshTick((t) => t + 1);
                  }}
                  className="px-2.5 py-1 rounded-full text-[11px] font-medium bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 cursor-pointer"
                  title="Clear cached AI resume, code review, and debrief outputs"
                >
                  Clear AI Cache ({getAgentCacheStats().entries})
                </button>
              )}
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-5 gap-3 items-stretch">
          {DEFAULT_ORCHESTRA_STAGES.map((template, idx) => {
            const liveStage = masterReport?.stages.find(
              (s) => s.stageNumber === template.stageNumber
            );
            return (
              <div
                key={template.stageNumber}
                className="relative p-4 rounded-xl border border-slate-200 bg-slate-50/60 flex flex-col justify-between gap-3"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="px-2 py-0.5 rounded bg-indigo-100 text-[#6743ee] text-[10px] font-bold">
                      Stage {template.stageNumber}
                    </span>
                    {liveStage ? (
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                          liveStage.status === 'completed'
                            ? 'bg-emerald-100 text-emerald-800'
                            : liveStage.status === 'fallback_completed'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-slate-200 text-slate-700'
                        }`}
                      >
                        {liveStage.status === 'completed'
                          ? `${liveStage.durationMs}ms`
                          : liveStage.status === 'fallback_completed'
                            ? 'Fallback OK'
                            : 'Skipped'}
                      </span>
                    ) : (
                      idx < DEFAULT_ORCHESTRA_STAGES.length - 1 && (
                        <ArrowRight className="w-3.5 h-3.5 text-slate-400 hidden lg:block" />
                      )
                    )}
                  </div>

                  <h4 className="text-xs font-bold text-slate-900 leading-snug">
                    {template.stageName}
                  </h4>

                  <p className="text-[11px] text-slate-600 leading-relaxed">
                    {liveStage ? liveStage.handoffOutputSummary : template.description}
                  </p>
                </div>

                <div className="space-y-2 pt-2 border-t border-slate-200/80">
                  <div className="flex flex-wrap gap-1">
                    {template.connectedAgents.map((agentLabel) => (
                      <span
                        key={agentLabel}
                        className="px-1.5 py-0.5 rounded bg-white border border-slate-200 text-[10px] font-medium text-slate-700"
                      >
                        {agentLabel}
                      </span>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (template.stageNumber === 5 && onOpenCompareCandidates) {
                        onOpenCompareCandidates();
                      } else {
                        onNavigateTab(template.jumpTab);
                      }
                    }}
                    className="w-full py-1.5 rounded-lg bg-white hover:bg-indigo-50 text-[#6743ee] border border-indigo-200 text-[11px] font-semibold transition-colors cursor-pointer"
                  >
                    {template.jumpLabel}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Latest Cross-Agent Orchestra Output Cards */}
      {masterReport && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {masterReport.comparisonReport && (
            <div className="bg-white rounded-2xl p-5 border border-indigo-200 shadow-2xs space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <Trophy className="w-4 h-4 text-amber-500" />
                  Committee Comparison Leader: {masterReport.comparisonReport.topRecommendedCandidateName}
                </h3>
                {onOpenCompareCandidates && (
                  <button
                    type="button"
                    onClick={onOpenCompareCandidates}
                    className="px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-[#6743ee] text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                  >
                    <ArrowLeftRight className="w-3.5 h-3.5" />
                    <span>Open Side-by-Side View</span>
                  </button>
                )}
              </div>

              <p className="text-xs text-slate-700 leading-relaxed">
                {masterReport.comparisonReport.executiveSummary}
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {masterReport.comparisonReport.dimensionWinners.map((dw, idx) => (
                  <div
                    key={idx}
                    className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs"
                  >
                    <div className="text-[10px] font-bold uppercase text-slate-400">
                      {dw.dimension}
                    </div>
                    <div className="font-bold text-slate-900">{dw.winnerName}</div>
                    <div className="text-[11px] text-slate-600 line-clamp-2">{dw.marginNote}</div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {masterReport.followUpEmailDraft && (
            <div className="bg-white rounded-2xl p-5 border border-emerald-200 shadow-2xs space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <Mail className="w-4 h-4 text-emerald-600" />
                  Drafted Follow-Up Packet ({masterReport.followUpEmailDraft.candidateName})
                </h3>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">
                  {masterReport.followUpEmailDraft.packet.engine}
                </span>
              </div>

              <div className="text-xs font-semibold text-slate-800">
                To: {masterReport.followUpEmailDraft.candidateEmail} · Subject:{' '}
                {masterReport.followUpEmailDraft.packet.subject}
              </div>

              <pre className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-[11px] text-slate-700 whitespace-pre-wrap font-sans max-h-44 overflow-y-auto leading-relaxed">
                {masterReport.followUpEmailDraft.packet.body}
              </pre>
            </div>
          )}
        </div>
      )}

      {/* All 10 Agents Live Health & Wiring Matrix */}
      <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-2xs space-y-4">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div>
            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Bot className="w-4 h-4 text-[#6743ee]" />
              All Connected Agents &amp; Runtime Diagnostics ({healthReport?.agents.length || 10})
            </h3>
            <p className="text-xs text-slate-500">
              End-to-end wiring showing engine, endpoint/service, runtime health, and downstream handoffs.
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <Users className="w-4 h-4" />
            <span>Checked: {healthReport ? new Date(healthReport.checkedAt).toLocaleTimeString() : 'Initializing...'}</span>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {(healthReport?.agents || []).map((agent) => (
            <div
              key={agent.id}
              className="p-4 rounded-xl border border-slate-200 bg-slate-50/50 space-y-2.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-bold text-slate-900">{agent.name}</span>
                    <span className="px-1.5 py-0.5 rounded bg-slate-200/70 text-slate-700 text-[10px] font-mono">
                      Stage {agent.stage}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 font-mono truncate mt-0.5">
                    {agent.endpoint} · {agent.engineLabel}
                  </div>
                </div>

                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 flex items-center gap-1 ${
                    agent.status === 'healthy'
                      ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                      : agent.status === 'fallback_ready'
                        ? 'bg-amber-100 text-amber-800 border border-amber-200'
                        : 'bg-rose-100 text-rose-800 border border-rose-200'
                  }`}
                >
                  {agent.status === 'healthy' ? (
                    <CheckCircle2 className="w-3 h-3" />
                  ) : agent.status === 'fallback_ready' ? (
                    <ShieldCheck className="w-3 h-3" />
                  ) : (
                    <AlertCircle className="w-3 h-3" />
                  )}
                  <span>
                    {agent.status === 'healthy'
                      ? `Healthy (${agent.latencyMs ?? 0}ms)`
                      : agent.status === 'fallback_ready'
                        ? 'Fallback Ready'
                        : 'Degraded'}
                  </span>
                </span>
              </div>

              <p className="text-xs text-slate-700">{agent.detail}</p>

              {agent.feedsInto.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-slate-200/80 text-[10px] text-slate-500">
                  <span className="font-semibold text-slate-600">Feeds into:</span>
                  {agent.feedsInto.map((target) => (
                    <span
                      key={target}
                      className="px-1.5 py-0.5 rounded bg-white border border-slate-200 text-slate-700 font-medium"
                    >
                      {target}
                    </span>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
