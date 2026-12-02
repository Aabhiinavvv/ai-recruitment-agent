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
} from 'lucide-react';
import type { GuestInviteSummary } from '../types';
import type {
  AutopilotPolicy,
  PipelineAutopilotResult,
} from '../services/autopilotOrchestratorApi';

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

  return (
    <section className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-2xs">
      {/* Top Command Bar */}
      <div className="px-5 py-3.5 bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-start sm:items-center gap-3 min-w-0">
          <div
            className={`p-2 rounded-xl shrink-0 ${
              isSystemAutopilot
                ? 'bg-[#6743ee] text-white shadow-sm'
                : 'bg-slate-700 text-slate-300'
            }`}
          >
            <Bot className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-bold text-white">
                Multi-Agent System Autopilot
              </h2>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                  isSystemAutopilot
                    ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/40'
                    : 'bg-slate-700 text-slate-300 border-slate-600'
                }`}
              >
                {isSystemAutopilot ? 'Autonomous Mode ON' : 'Supervised Mode'}
              </span>
              {guestInvites.filter((g) => g.status === 'active').length > 0 && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-indigo-500/25 text-indigo-200 border border-indigo-400/30 tabular-nums">
                  {guestInvites.filter((g) => g.status === 'active').length} Live Guest Links
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-300 mt-0.5">
              Coordinates JD Architect, ATS Screener, Guest Portal Dispatcher, Outreach &amp; Committee Agents across the full hiring lifecycle.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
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
            className="px-4 py-1.5 bg-[#6743ee] hover:bg-[#5637d2] text-white rounded-lg text-xs font-bold flex items-center gap-1.5 shadow-sm disabled:opacity-60 cursor-pointer whitespace-nowrap"
          >
            {isRunning ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Orchestrating Agents...</span>
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>Run Full-System Autopilot</span>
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
                Screen, advance &amp; assign coding on upload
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
                Sync submitted interviews &amp; advance stage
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
      {lastRunResult && (
        <div className="p-5 space-y-4 bg-slate-50/40">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#6743ee]" />
                <span className="text-xs font-bold text-slate-900">
                  Latest Multi-Agent Pipeline Execution Report
                </span>
                <span className="text-[10px] text-slate-500 font-mono">
                  {lastRunResult.engine}
                </span>
              </div>
              <p className="text-xs text-slate-700 leading-relaxed">
                {lastRunResult.executiveSummary}
              </p>
              <p className="text-[11px] text-indigo-800 font-medium">
                Bottleneck Diagnosis: {lastRunResult.bottleneckDiagnosis}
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
              {/* 4 Specialist Agent Execution Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {lastRunResult.agentTrace.map((step, idx) => (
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

              {/* Candidate-by-Candidate Directives Executed */}
              {executedDirectives.length > 0 && (
                <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                  <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-xs">
                    <span className="font-bold text-slate-800 flex items-center gap-1.5">
                      <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                      Autonomous Candidate Actions Executed ({executedDirectives.length})
                    </span>
                    <span className="text-[10px] text-slate-500">
                      JD Readiness: {lastRunResult.jdAudit.headline}
                    </span>
                  </div>
                  <div className="divide-y divide-slate-100 max-h-64 overflow-y-auto">
                    {executedDirectives.map((item) => (
                      <div
                        key={item.candidateId}
                        className="px-4 py-2.5 flex flex-col md:flex-row md:items-center justify-between gap-2 text-xs hover:bg-slate-50/70"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-bold text-slate-900">
                              {item.candidateName}
                            </span>
                            <span className="font-mono text-[10px] text-slate-400">
                              {item.candidateId}
                            </span>
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 text-slate-700 border border-slate-200">
                              {item.fromStage === item.toStage
                                ? `Stage: ${item.toStage}`
                                : `${item.fromStage} → ${item.toStage}`}
                            </span>
                            {item.codingAssigned && (
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-amber-50 text-amber-800 border border-amber-200">
                                Coding Challenge Assigned
                              </span>
                            )}
                            {item.gmailSent ? (
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200 flex items-center gap-1">
                                <CheckCircle2 className="w-3 h-3" />
                                Sent via Gmail
                              </span>
                            ) : item.outreachQueued ? (
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-indigo-50 text-indigo-800 border border-indigo-200 flex items-center gap-1">
                                <Mail className="w-3 h-3" />
                                Outreach Queued
                              </span>
                            ) : null}
                          </div>
                          <p className="text-[11px] text-slate-600">{item.rationale}</p>
                        </div>

                        {item.guestLinkUrl && (
                          <div className="flex items-center gap-1.5 shrink-0">
                            <a
                              href={item.guestLinkUrl}
                              className="px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-[#6743ee] border border-indigo-200 text-[11px] font-semibold flex items-center gap-1"
                            >
                              <Link2 className="w-3 h-3" />
                              <span>Open Guest Portal</span>
                            </a>
                            <button
                              type="button"
                              onClick={() => handleCopy(item.guestLinkUrl!)}
                              className="px-2 py-1 rounded-lg bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-[11px] font-medium flex items-center gap-1 cursor-pointer"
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
                          </div>
                        )}
                      </div>
                    ))}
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
