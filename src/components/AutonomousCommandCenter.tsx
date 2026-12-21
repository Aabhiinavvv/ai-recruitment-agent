import React, { useState } from 'react';
import {
  Bot,
  Play,
  Loader2,
  CheckCircle2,
  AlertCircle,
  Sparkles,
  Link2,
  Copy,
  Check,
  Mail,
  ChevronDown,
  ChevronUp,
  Sliders,
  Zap,
  ShieldCheck,
  Activity,
  Layers,
  Trophy,
} from 'lucide-react';
import type { GuestInviteSummary } from '../types';
import type {
  AutopilotPolicy,
  PipelineAutopilotResult,
} from '../services/autopilotOrchestratorApi';
import type {
  AgentMeshHealthReport,
  MasterOrchestraRunReport,
} from '../services/masterOrchestraApi';

export interface ExecutedDirectiveLogItem {
  candidateId: string;
  candidateName: string;
  fromStage: string;
  toStage: string;
  action: string;
  rationale: string;
  codingAssigned: boolean;
  guestLinkUrl?: string;
  outreachQueued: boolean;
  gmailSent: boolean;
  pendingHumanApproval?: boolean;
  approvalState?: 'pending' | 'approved' | 'dismissed';
}

interface AutonomousCommandCenterProps {
  isSystemAutopilot: boolean;
  onToggleSystemAutopilot: (enabled: boolean) => void;
  policy: AutopilotPolicy;
  onUpdatePolicy: (next: AutopilotPolicy) => void;
  isGmailConnected: boolean;
  userEmail?: string | null;
  candidateCount: number;
  isRunning: boolean;
  error: string | null;
  onDismissError: () => void;
  onRunFullSystemAutopilot: () => void;
  lastRunResult: PipelineAutopilotResult | null;
  executedDirectives: ExecutedDirectiveLogItem[];
  recentAutoActionsNotice: string | null;
  guestInvites: GuestInviteSummary[];
  agentMeshHealth?: AgentMeshHealthReport | null;
  isTestingAgents?: boolean;
  onTestAllAgents?: () => void;
  masterReport?: MasterOrchestraRunReport | null;
  onOpenOrchestraHub?: () => void;
  canManageCandidates?: boolean;
  pendingRecommendationsCount?: number;
  onApprovePendingStage?: (candidateId: string) => void;
  onDismissPendingStage?: (candidateId: string) => void;
}

export const AutonomousCommandCenter: React.FC<AutonomousCommandCenterProps> = ({
  isSystemAutopilot,
  onToggleSystemAutopilot,
  policy,
  onUpdatePolicy,
  isGmailConnected,
  userEmail,
  candidateCount,
  isRunning,
  error,
  onDismissError,
  onRunFullSystemAutopilot,
  lastRunResult,
  executedDirectives,
  recentAutoActionsNotice,
  guestInvites,
  agentMeshHealth,
  isTestingAgents = false,
  onTestAllAgents,
  masterReport,
  onOpenOrchestraHub,
  canManageCandidates = true,
  pendingRecommendationsCount = 0,
  onApprovePendingStage,
  onDismissPendingStage,
}) => {
  const [showPolicies, setShowPolicies] = useState<boolean>(false);
  const [showReportDetails, setShowReportDetails] = useState<boolean>(true);
  const [copiedUrl, setCopiedUrl] = useState<string | null>(null);

  const handleCopy = (url: string) => {
    navigator.clipboard.writeText(url);
    setCopiedUrl(url);
    setTimeout(() => setCopiedUrl(null), 2000);
  };

  const togglePolicy = (key: keyof AutopilotPolicy) => {
    onUpdatePolicy({
      ...policy,
      [key]: !policy[key],
    });
  };

  const effectivePipelineResult = masterReport?.pipelineResult || lastRunResult;
  const totalAgentsCount = agentMeshHealth?.agents.length || 10;
  const healthyLiveCount =
    agentMeshHealth?.agents.filter((a) => a.status === 'healthy').length ?? 0;

  return (
    <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
      {/* Top Command Bar */}
      <div className="px-4 py-3 bg-[#0F172A] text-white flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="flex items-start sm:items-center gap-3 min-w-0">
          <div
            className={`p-2 rounded-md shrink-0 ${
              isSystemAutopilot
                ? 'bg-[#0D7A5F] text-white'
                : 'bg-slate-800 text-slate-300'
            }`}
          >
            <Bot className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-xs font-bold tracking-tight text-white">
                AI Agent Pipeline Orchestra
              </h2>
              <span
                className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border ${
                  isSystemAutopilot
                    ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                    : 'bg-slate-800 text-slate-300 border-slate-700'
                }`}
              >
                {isSystemAutopilot ? 'Autopilot Active' : 'Manual Mode'}
              </span>
              {agentMeshHealth && (
                <span
                  className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border tabular-nums ${
                    agentMeshHealth.overallStatus === 'all_operational'
                      ? 'bg-emerald-500/15 text-emerald-200 border-emerald-500/35'
                      : agentMeshHealth.overallStatus === 'fallback_active'
                        ? 'bg-amber-500/15 text-amber-200 border-amber-500/35'
                        : 'bg-rose-500/15 text-rose-200 border-rose-500/35'
                  }`}
                >
                  {agentMeshHealth.overallStatus === 'all_operational'
                    ? `${healthyLiveCount}/${totalAgentsCount} Agents Healthy`
                    : agentMeshHealth.overallStatus === 'fallback_active'
                      ? `${totalAgentsCount} Agents · Fallback`
                      : `${totalAgentsCount} Agents · Check`}
                </span>
              )}
              {pendingRecommendationsCount > 0 && (
                <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-amber-500/20 text-amber-200 border border-amber-400/40 tabular-nums">
                  {pendingRecommendationsCount} Awaiting Recruiter Click
                </span>
              )}
              {guestInvites.filter((g) => g.status === 'active').length > 0 && (
                <span className="px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold bg-slate-800 text-emerald-300 border border-slate-700 tabular-nums">
                  {guestInvites.filter((g) => g.status === 'active').length} Live Guest Links
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-400 mt-0.5">
              AI prepares analysis, coding challenges &amp; stage recommendations. Every stage change requires an explicit recruiter click.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          {onTestAllAgents && (
            <button
              type="button"
              onClick={onTestAllAgents}
              disabled={isTestingAgents}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-white/10 hover:bg-white/15 text-emerald-200 border border-emerald-400/35 flex items-center gap-1.5 disabled:opacity-60 cursor-pointer whitespace-nowrap"
            >
              {isTestingAgents ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Activity className="w-3.5 h-3.5" />
              )}
              <span>{isTestingAgents ? 'Testing...' : 'Test All Agents'}</span>
            </button>
          )}

          {onOpenOrchestraHub && (
            <button
              type="button"
              onClick={onOpenOrchestraHub}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-white/10 hover:bg-white/15 text-indigo-200 border border-indigo-400/35 flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Orchestra Hub</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onToggleSystemAutopilot(!isSystemAutopilot)}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
              isSystemAutopilot
                ? 'bg-white/10 hover:bg-white/15 text-emerald-200 border-emerald-400/40'
                : 'bg-white/10 hover:bg-white/15 text-slate-200 border-slate-500/50'
            }`}
          >
            {isSystemAutopilot ? 'Autopilot: ON' : 'Autopilot: OFF'}
          </button>

          <button
            type="button"
            onClick={() => setShowPolicies((p) => !p)}
            className="px-3 py-1.5 rounded-lg text-xs font-medium bg-white/10 hover:bg-white/15 text-slate-200 border border-white/15 flex items-center gap-1.5 cursor-pointer"
          >
            <Sliders className="w-3.5 h-3.5" />
            <span>Rules</span>
            {showPolicies ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
          </button>

          <button
            type="button"
            onClick={onRunFullSystemAutopilot}
            disabled={isRunning || candidateCount === 0}
            className="px-3.5 py-1.5 bg-[#0D7A5F] hover:bg-[#095E49] text-white rounded-md text-xs font-bold flex items-center gap-1.5 disabled:opacity-60 cursor-pointer whitespace-nowrap"
          >
            {isRunning ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Conducting 5 Stages...</span>
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>Run Orchestra</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Expandable Automation Policy Rules */}
      {showPolicies && (
        <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
          <label className="flex items-start gap-2 cursor-pointer p-2 bg-white rounded-lg border border-slate-200">
            <input
              type="checkbox"
              checked={policy.autoTriageOnUpload}
              onChange={() => togglePolicy('autoTriageOnUpload')}
              className="mt-0.5 accent-[#6743ee]"
            />
            <span>
              <strong className="block text-slate-800">Auto-Triage Uploads</strong>
              <span className="text-[10px] text-slate-500">
                Screen, assign coding &amp; recommend stage (click required)
              </span>
            </span>
          </label>

          <label className="flex items-start gap-2 cursor-pointer p-2 bg-white rounded-lg border border-slate-200">
            <input
              type="checkbox"
              checked={policy.autoIssueGuestLinks}
              onChange={() => togglePolicy('autoIssueGuestLinks')}
              className="mt-0.5 accent-[#6743ee]"
            />
            <span>
              <strong className="block text-slate-800">Auto-Issue Guest Links</strong>
              <span className="text-[10px] text-slate-500">
                Mint real locked guest portals for shortlisted
              </span>
            </span>
          </label>

          <label className="flex items-start gap-2 cursor-pointer p-2 bg-white rounded-lg border border-slate-200">
            <input
              type="checkbox"
              checked={policy.autoDraftOutreach}
              onChange={() => togglePolicy('autoDraftOutreach')}
              className="mt-0.5 accent-[#6743ee]"
            />
            <span>
              <strong className="block text-slate-800">Auto-Draft Outreach</strong>
              <span className="text-[10px] text-slate-500">
                Queue emails with guest portal links
              </span>
            </span>
          </label>

          <label className="flex items-start gap-2 cursor-pointer p-2 bg-white rounded-lg border border-slate-200">
            <input
              type="checkbox"
              checked={policy.autoSendGmailWhenConnected}
              onChange={() => togglePolicy('autoSendGmailWhenConnected')}
              className="mt-0.5 accent-[#6743ee]"
            />
            <span>
              <strong className="block text-slate-800">Auto-Send via Gmail</strong>
              <span className="text-[10px] text-slate-500">
                {isGmailConnected
                  ? `Armed (${userEmail || 'Gmail ready'})`
                  : 'Connect Gmail in Email Draft first'}
              </span>
            </span>
          </label>

          <label className="flex items-start gap-2 cursor-pointer p-2 bg-white rounded-lg border border-slate-200">
            <input
              type="checkbox"
              checked={policy.autoSyncGuestWatchdog}
              onChange={() => togglePolicy('autoSyncGuestWatchdog')}
              className="mt-0.5 accent-[#6743ee]"
            />
            <span>
              <strong className="block text-slate-800">Guest Result Watchdog</strong>
              <span className="text-[10px] text-slate-500">
                Sync submitted interviews &amp; queue stage review
              </span>
            </span>
          </label>
        </div>
      )}

      {/* Auto-Intake Toast Notice */}
      {recentAutoActionsNotice && (
        <div className="px-5 py-2.5 bg-emerald-50 border-b border-emerald-200 text-xs text-emerald-900 flex items-center gap-2">
          <Zap className="w-4 h-4 text-emerald-600 shrink-0" />
          <span className="font-medium">{recentAutoActionsNotice}</span>
        </div>
      )}

      {/* Transparent Error Banner */}
      {error && (
        <div className="px-5 py-3 bg-rose-50 border-b border-rose-200 text-xs text-rose-900 flex items-center justify-between gap-3">
          <span className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            <span>{error}</span>
          </span>
          <button
            type="button"
            onClick={onDismissError}
            className="font-semibold text-rose-700 hover:text-rose-950 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Multi-Agent Execution Report */}
      {effectivePipelineResult && (
        <div className="p-5 space-y-4 bg-slate-50/40">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#6743ee]" />
                <span className="text-xs font-bold text-slate-900">
                  {masterReport
                    ? `Master 5-Stage Orchestra Run (${masterReport.totalDurationMs}ms)`
                    : 'Latest Multi-Agent Pipeline Execution Report'}
                </span>
                <span className="text-[10px] text-slate-500 font-mono">
                  {effectivePipelineResult.engine}
                </span>
                {masterReport?.optimizationMetrics && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200 tabular-nums">
                    {masterReport.optimizationMetrics.optimizationSummary}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-700 leading-relaxed">
                {effectivePipelineResult.executiveSummary}
              </p>
              <p className="text-[11px] text-indigo-800 font-medium">
                Bottleneck Diagnosis: {effectivePipelineResult.bottleneckDiagnosis}
                {masterReport?.teamGapHeadline ? ` · ${masterReport.teamGapHeadline}` : ''}
              </p>
            </div>

            <button
              type="button"
              onClick={() => setShowReportDetails((d) => !d)}
              className="text-xs font-semibold text-slate-600 hover:text-slate-900 flex items-center gap-1 shrink-0 cursor-pointer"
            >
              <span>{showReportDetails ? 'Hide Details' : 'Show Details'}</span>
              {showReportDetails ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>
          </div>

          {showReportDetails && (
            <>
              {/* 5-Stage Connected Orchestra Execution Strip */}
              {masterReport && masterReport.stages.length > 0 && (
                <div className="grid grid-cols-1 md:grid-cols-5 gap-2.5">
                  {masterReport.stages.map((st) => (
                    <div
                      key={st.stageNumber}
                      className="p-3 bg-white border border-slate-200 rounded-xl space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-[#6743ee]">
                          Stage {st.stageNumber}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                            st.status === 'completed'
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : st.status === 'fallback_completed'
                                ? 'bg-amber-50 text-amber-700 border border-amber-200'
                                : 'bg-slate-100 text-slate-600 border border-slate-200'
                          }`}
                        >
                          {st.status === 'completed'
                            ? `${st.durationMs}ms`
                            : st.status === 'fallback_completed'
                              ? 'Fallback'
                              : 'Skipped'}
                        </span>
                      </div>
                      <div className="text-xs font-bold text-slate-900 leading-snug">
                        {st.stageName}
                      </div>
                      <p className="text-[11px] text-slate-600 leading-snug">
                        {st.handoffOutputSummary}
                      </p>
                      <div className="text-[10px] text-slate-400 truncate font-mono">
                        {st.engineUsed}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Cohort Comparison Winner & Follow-Up Email Draft Handoff */}
              {masterReport && (masterReport.comparisonReport || masterReport.followUpEmailDraft) && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                  {masterReport.comparisonReport && (
                    <div className="p-3.5 bg-white border border-indigo-200 rounded-xl space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                          <Trophy className="w-3.5 h-3.5 text-amber-500" />
                          Stage 5 Committee Leader: {masterReport.comparisonReport.topRecommendedCandidateName}
                        </span>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-[#6743ee] border border-indigo-200">
                          {masterReport.comparisonReport.engine}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-600 leading-relaxed">
                        {masterReport.comparisonReport.executiveSummary}
                      </p>
                    </div>
                  )}

                  {masterReport.followUpEmailDraft && (
                    <div className="p-3.5 bg-white border border-emerald-200 rounded-xl space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                          <Mail className="w-3.5 h-3.5 text-emerald-600" />
                          Follow-Up Draft Prepared for {masterReport.followUpEmailDraft.candidateName}
                        </span>
                        <span className="text-[10px] font-mono text-slate-500 truncate">
                          {masterReport.followUpEmailDraft.candidateEmail}
                        </span>
                      </div>
                      <div className="text-[11px] font-semibold text-slate-800 truncate">
                        Subject: {masterReport.followUpEmailDraft.packet.subject}
                      </div>
                      <p className="text-[11px] text-slate-600 line-clamp-2">
                        {masterReport.followUpEmailDraft.packet.body}
                      </p>
                    </div>
                  )}
                </div>
              )}

              {/* 4 Specialist Agent Execution Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {effectivePipelineResult.agentTrace.map((step, idx) => (
                  <div
                    key={idx}
                    className="p-3 bg-white border border-slate-200 rounded-xl space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-slate-900 truncate">
                        {step.agentName}
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-[#6743ee] border border-indigo-200 text-[10px] font-bold shrink-0">
                        {step.metricBadge}
                      </span>
                    </div>
                    <div className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">
                      {step.phase}
                    </div>
                    <p className="text-[11px] text-slate-600 leading-snug">{step.summary}</p>
                  </div>
                ))}
              </div>

              {/* Candidate-by-Candidate Recommendations & Prep */}
              {executedDirectives.length > 0 && (
                <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                  <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-bold text-slate-800 flex items-center gap-1.5">
                      <ShieldCheck className="w-3.5 h-3.5 text-[#0D7A5F]" />
                      AI Stage Recommendations &amp; Prep ({executedDirectives.length})
                    </span>
                    <span className="text-[10px] text-slate-500">
                      Human Decision Gate: recruiter click required to move stages · JD: {effectivePipelineResult.jdAudit.headline}
                    </span>
                  </div>
                  <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
                    {executedDirectives.map((item) => {
                      const isAwaitingClick =
                        Boolean(item.pendingHumanApproval) && item.approvalState !== 'approved' && item.approvalState !== 'dismissed';
                      return (
                        <div
                          key={item.candidateId}
                          className="px-4 py-2.5 flex flex-col md:flex-row md:items-center justify-between gap-2.5 text-xs hover:bg-slate-50/70"
                        >
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-bold text-slate-900">
                                {item.candidateName}
                              </span>
                              <span className="font-mono text-[10px] text-slate-400">
                                {item.candidateId}
                              </span>
                              <span className="text-[11px] font-medium text-slate-700">
                                {item.fromStage === item.toStage
                                  ? `Stage: ${item.toStage}`
                                  : item.approvalState === 'approved'
                                    ? `Moved: ${item.fromStage} → ${item.toStage}`
                                    : item.approvalState === 'dismissed'
                                      ? `Kept in ${item.fromStage}`
                                      : `Suggested: ${item.fromStage} → ${item.toStage}`}
                              </span>
                              {isAwaitingClick && (
                                <span className="text-[11px] font-semibold text-amber-700">
                                  · Recruiter click required
                                </span>
                              )}
                              {item.approvalState === 'approved' && (
                                <span className="text-[11px] font-semibold text-[#0D7A5F]">
                                  · Approved
                                </span>
                              )}
                              {item.codingAssigned && (
                                <span className="text-[11px] text-slate-600">
                                  · Coding draft ready
                                </span>
                              )}
                              {item.gmailSent ? (
                                <span className="text-[11px] font-medium text-emerald-700 inline-flex items-center gap-1">
                                  <CheckCircle2 className="w-3 h-3" />
                                  Sent via Gmail
                                </span>
                              ) : item.outreachQueued ? (
                                <span className="text-[11px] font-medium text-slate-600 inline-flex items-center gap-1">
                                  <Mail className="w-3 h-3" />
                                  Draft Queued
                                </span>
                              ) : null}
                            </div>
                            <p className="text-[11px] text-slate-600">{item.rationale}</p>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                            {isAwaitingClick && canManageCandidates && onApprovePendingStage && (
                              <button
                                type="button"
                                onClick={() => onApprovePendingStage(item.candidateId)}
                                className="px-2.5 py-1 rounded-md bg-[#0D7A5F] hover:bg-[#095E49] text-white text-[11px] font-semibold whitespace-nowrap cursor-pointer"
                              >
                                Approve → {item.toStage}
                              </button>
                            )}
                            {isAwaitingClick && canManageCandidates && onDismissPendingStage && (
                              <button
                                type="button"
                                onClick={() => onDismissPendingStage(item.candidateId)}
                                className="px-2.5 py-1 rounded-md bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-[11px] font-medium whitespace-nowrap cursor-pointer"
                              >
                                Keep in {item.fromStage}
                              </button>
                            )}
                            {item.guestLinkUrl && (
                              <>
                                <a
                                  href={item.guestLinkUrl}
                                  className="px-2.5 py-1 rounded-md bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200 text-[11px] font-semibold flex items-center gap-1 whitespace-nowrap"
                                >
                                  <Link2 className="w-3 h-3" />
                                  <span>Guest Portal</span>
                                </a>
                                <button
                                  type="button"
                                  onClick={() => handleCopy(item.guestLinkUrl!)}
                                  className="px-2 py-1 rounded-md bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-[11px] font-medium flex items-center gap-1 cursor-pointer"
                                >
                                  {copiedUrl === item.guestLinkUrl ? (
                                    <>
                                      <Check className="w-3 h-3 text-emerald-600" />
                                      <span>Copied</span>
                                    </>
                                  ) : (
                                    <>
                                      <Copy className="w-3 h-3" />
                                      <span>Copy</span>
                                    </>
                                  )}
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </section>
  );
};
