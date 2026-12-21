import React, { useState } from 'react';
import {
  Building2,
  Compass,
  Mic,
  Layers,
  ShieldCheck,
  FileText,
  ChevronDown,
  ChevronRight,
  Sliders,
  Bot,
  Briefcase,
} from 'lucide-react';
import { ROLE_DISPLAY_META, type CompanyRole, type RolePermissions } from '../types/company';
import type { HiringBrief, HiringStage } from '../types';
import { HIRING_STAGE_BLUEPRINTS } from '../services/stageAutomationBlueprint';
import { APP_ROUTES, buildAppRouteUrl, type AppPageId } from '../services/appRoutes';

interface SidebarProps {
  activeTab: AppPageId;
  setActiveTab: (tab: AppPageId) => void;
  provider: 'Groq' | 'Gemini';
  setProvider: (p: 'Groq' | 'Gemini') => void;
  model: string;
  setModel: (m: string) => void;
  cutoffScore: number;
  setCutoffScore: (s: number) => void;
  onLoadSamples: () => void;
  onOpenFairness: () => void;
  onOpenResumeTools: () => void;
  isSystemAutopilot?: boolean;
  onToggleSystemAutopilot?: (enabled: boolean) => void;
  autopilotActionsCount?: number;
  agentMeshStatus?: 'all_operational' | 'fallback_active' | 'attention_required' | null;
  userRole?: CompanyRole;
  permissions?: RolePermissions;
  pendingInvitesCount?: number;
  brief?: HiringBrief | null;
  companyName?: string | null;
  stageCounts?: Partial<Record<HiringStage, number>>;
  activeStageFilter?: string;
  onSelectStageFilter?: (stage: HiringStage | 'all') => void;
  totalCandidates?: number;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  setActiveTab,
  provider,
  setProvider,
  model,
  setModel,
  cutoffScore,
  setCutoffScore,
  onOpenFairness,
  onOpenResumeTools,
  isSystemAutopilot = true,
  onToggleSystemAutopilot,
  autopilotActionsCount = 0,
  agentMeshStatus = null,
  userRole = 'admin',
  permissions,
  pendingInvitesCount = 0,
  brief,
  companyName,
  stageCounts,
  activeStageFilter = 'all',
  onSelectStageFilter,
  totalCandidates = 0,
}) => {
  const [showModelSettings, setShowModelSettings] = useState<boolean>(false);
  const canToggleAutopilot = permissions ? permissions.canManageCandidates : true;
  const canViewArchitecture = userRole !== 'interviewer';

  return (
    <aside className="w-full lg:w-64 bg-[#0F172A] text-slate-200 border-b lg:border-b-0 lg:border-r border-slate-800 p-4 shrink-0 flex flex-col justify-between">
      <div className="space-y-5">
        {/* Active Requisition Switcher Summary */}
        <div className="p-3 rounded-lg bg-slate-800/70 border border-slate-700/80 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
              <Briefcase className="w-3 h-3 text-emerald-400" />
              Active Requisition
            </span>
            <span className="text-[10px] font-semibold text-emerald-400">
              {ROLE_DISPLAY_META[userRole].label}
            </span>
          </div>
          <div className="text-xs font-bold text-white truncate">
            {brief?.job_title || 'Open Position'}
          </div>
          <div className="flex items-center justify-between text-[11px] text-slate-400">
            <span className="truncate">{companyName || brief?.company_name || 'Company'}</span>
            <span className="font-mono tabular-nums text-slate-300 shrink-0">
              {totalCandidates} total
            </span>
          </div>
        </div>

        {/* Workspace Navigation */}
        <div>
          <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 px-2.5 mb-1.5">
            ATS Workspace
          </div>
          <nav aria-label="ATS pages" className="space-y-1">
            <a
              href={APP_ROUTES.workflow.path}
              onClick={(e) => {
                if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                  e.preventDefault();
                  setActiveTab('workflow');
                }
              }}
              aria-current={activeTab === 'workflow' ? 'page' : undefined}
              className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-md text-xs transition-colors text-left whitespace-nowrap cursor-pointer ${
                activeTab === 'workflow'
                  ? 'bg-[#0D7A5F] text-white font-semibold'
                  : 'text-slate-300 hover:bg-slate-800/70 hover:text-white font-medium'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Compass className="w-4 h-4 shrink-0" />
                <span>
                  {userRole === 'interviewer' ? 'Assigned Candidates' : 'Requisition Pipeline'}
                </span>
              </span>
              <span className="font-mono text-[11px] tabular-nums opacity-85">
                {totalCandidates}
              </span>
            </a>

            <a
              href={APP_ROUTES.interview.path}
              onClick={(e) => {
                if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                  e.preventDefault();
                  setActiveTab('interview');
                }
              }}
              aria-current={activeTab === 'interview' ? 'page' : undefined}
              className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-md text-xs transition-colors text-left whitespace-nowrap cursor-pointer ${
                activeTab === 'interview'
                  ? 'bg-[#0D7A5F] text-white font-semibold'
                  : 'text-slate-300 hover:bg-slate-800/70 hover:text-white font-medium'
              }`}
            >
              <Mic className="w-4 h-4 shrink-0" />
              <span>AI Assessments &amp; Arena</span>
            </a>

            {canViewArchitecture && (
              <a
                href={APP_ROUTES.architecture.path}
                onClick={(e) => {
                  if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                    e.preventDefault();
                    setActiveTab('architecture');
                  }
                }}
                aria-current={activeTab === 'architecture' ? 'page' : undefined}
                className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-md text-xs transition-colors text-left whitespace-nowrap cursor-pointer ${
                  activeTab === 'architecture'
                    ? 'bg-[#0D7A5F] text-white font-semibold'
                    : 'text-slate-300 hover:bg-slate-800/70 hover:text-white font-medium'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Layers className="w-4 h-4 shrink-0" />
                  <span>Agent Orchestra</span>
                </span>
                {agentMeshStatus && (
                  <span
                    className={`w-1.5 h-1.5 rounded-xs shrink-0 ${
                      agentMeshStatus === 'all_operational'
                        ? 'bg-emerald-400'
                        : agentMeshStatus === 'fallback_active'
                          ? 'bg-amber-400'
                          : 'bg-rose-400'
                    }`}
                    title={
                      agentMeshStatus === 'all_operational'
                        ? 'All agents verified healthy'
                        : agentMeshStatus === 'fallback_active'
                          ? 'Fallback engines active'
                          : 'Attention required'
                    }
                  />
                )}
              </a>
            )}

            <a
              href={APP_ROUTES.company.path}
              onClick={(e) => {
                if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                  e.preventDefault();
                  setActiveTab('company');
                }
              }}
              aria-current={activeTab === 'company' ? 'page' : undefined}
              className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-md text-xs transition-colors text-left whitespace-nowrap cursor-pointer ${
                activeTab === 'company'
                  ? 'bg-[#0D7A5F] text-white font-semibold'
                  : 'text-slate-300 hover:bg-slate-800/70 hover:text-white font-medium'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Building2 className="w-4 h-4 shrink-0" />
                <span>Team &amp; Governance</span>
              </span>
              {pendingInvitesCount > 0 && (
                <span className="font-mono text-[11px] font-bold text-emerald-400 tabular-nums">
                  +{pendingInvitesCount}
                </span>
              )}
            </a>
          </nav>
        </div>

        {/* Live Stage Funnel Breakdown (shown directly on Pipeline page for clean multi-page separation) */}
        {activeTab === 'workflow' && stageCounts && onSelectStageFilter && (
          <div className="pt-4 border-t border-slate-800">
            <div className="flex items-center justify-between px-2.5 mb-2">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Stage Funnel
              </span>
              {activeStageFilter !== 'all' && (
                <a
                  href={APP_ROUTES.workflow.path}
                  onClick={(e) => {
                    if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                      e.preventDefault();
                      setActiveTab('workflow');
                      onSelectStageFilter('all');
                    }
                  }}
                  className="text-[10px] font-semibold text-emerald-400 hover:text-emerald-300 cursor-pointer"
                >
                  All Stages
                </a>
              )}
            </div>
            <div className="space-y-0.5">
              {HIRING_STAGE_BLUEPRINTS.map((bp) => {
                const count = stageCounts[bp.stage] ?? 0;
                const isSelected = activeStageFilter === bp.stage;
                const targetStage = isSelected ? 'all' : bp.stage;
                return (
                  <a
                    key={bp.stage}
                    href={buildAppRouteUrl('workflow', targetStage)}
                    onClick={(e) => {
                      if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                        e.preventDefault();
                        onSelectStageFilter(targetStage);
                      }
                    }}
                    className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-md text-xs transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-slate-800 text-white font-semibold'
                        : 'text-slate-400 hover:bg-slate-800/50 hover:text-slate-200'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <span
                        className={`w-2 h-2 rounded-xs shrink-0 ${bp.topBarClass}`}
                        aria-hidden="true"
                      />
                      <span className="truncate">{bp.shortLabel}</span>
                    </span>
                    <span className="font-mono text-[11px] tabular-nums text-slate-300">
                      {count}
                    </span>
                  </a>
                );
              })}
            </div>
          </div>
        )}

        {/* Stage Blueprint Autopilot Toggle */}
        {onToggleSystemAutopilot && canToggleAutopilot && (
          <div className="pt-4 border-t border-slate-800">
            <div className="p-3 rounded-lg bg-slate-800/60 border border-slate-700/80 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Bot className="w-4 h-4 text-emerald-400 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-white truncate">
                      Stage Autopilot
                    </div>
                    <div className="text-[10px] text-slate-400">
                      {isSystemAutopilot ? 'Agent triggers armed' : 'Manual transitions'}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={isSystemAutopilot}
                  onClick={() => onToggleSystemAutopilot(!isSystemAutopilot)}
                  className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-md transition-colors cursor-pointer ${
                    isSystemAutopilot ? 'bg-[#0D7A5F]' : 'bg-slate-600'
                  }`}
                  title="Toggle autonomous AI stage-entry triggers"
                >
                  <span
                    className={`inline-block h-3.5 w-3.5 transform rounded-xs bg-white transition-transform ${
                      isSystemAutopilot ? 'translate-x-4.5' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>
              {autopilotActionsCount > 0 && (
                <div className="pt-1.5 border-t border-slate-700/70 flex items-center justify-between text-[10px] text-slate-300">
                  <span>Actions executed</span>
                  <span className="font-mono font-bold text-emerald-400 tabular-nums">
                    {autopilotActionsCount}
                  </span>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Shortlist Cutoff Threshold (Pipeline triage page only) */}
        {activeTab === 'workflow' && canToggleAutopilot && (
          <div className="pt-4 border-t border-slate-800 px-1">
            <div className="flex justify-between items-center mb-1.5">
              <label
                htmlFor="cutoff-score-slider"
                className="text-xs font-semibold text-slate-300"
              >
                Shortlist Cutoff
              </label>
              <span className="text-xs font-mono font-bold text-emerald-400 tabular-nums">
                {cutoffScore}%
              </span>
            </div>
            <input
              id="cutoff-score-slider"
              type="range"
              min="50"
              max="90"
              value={cutoffScore}
              onChange={(e) => setCutoffScore(Number(e.target.value))}
              className="w-full accent-[#0D7A5F] cursor-pointer"
            />
            <p className="text-[10px] text-slate-400 mt-1 leading-relaxed">
              Threshold for auto-advance &amp; high-scoring skill cohort.
            </p>
          </div>
        )}

        {/* Compliance & Helper Tools */}
        <div className="pt-4 border-t border-slate-800">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 px-2.5 mb-1.5">
            Compliance &amp; Audit
          </div>
          <div className="space-y-1">
            <button
              type="button"
              onClick={onOpenFairness}
              className="w-full flex items-center gap-2.5 px-2.5 py-1.5 text-xs font-medium rounded-md text-slate-300 hover:bg-slate-800/70 hover:text-white transition-colors text-left whitespace-nowrap cursor-pointer"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span>Fairness &amp; Bias Testing</span>
            </button>

            <button
              type="button"
              onClick={onOpenResumeTools}
              className="w-full flex items-center gap-2.5 px-2.5 py-1.5 text-xs font-medium rounded-md text-slate-300 hover:bg-slate-800/70 hover:text-white transition-colors text-left whitespace-nowrap cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5 text-sky-400 shrink-0" />
              <span>Resume Q&amp;A &amp; Policy</span>
            </button>
          </div>
        </div>
      </div>

      {/* Collapsible Model Settings */}
      <div className="pt-4 border-t border-slate-800 mt-6">
        <button
          type="button"
          onClick={() => setShowModelSettings((prev) => !prev)}
          className="w-full flex items-center justify-between px-2 py-1.5 text-xs font-medium text-slate-400 hover:text-slate-200 rounded-md transition-colors cursor-pointer"
          aria-expanded={showModelSettings}
        >
          <span className="flex items-center gap-2">
            <Sliders className="w-3.5 h-3.5" />
            <span>Engine: {provider}</span>
          </span>
          {showModelSettings ? (
            <ChevronDown className="w-3.5 h-3.5" />
          ) : (
            <ChevronRight className="w-3.5 h-3.5" />
          )}
        </button>

        {showModelSettings && (
          <div className="mt-2.5 px-2 space-y-2.5 text-xs">
            <div>
              <label className="block text-slate-400 font-medium mb-1">Provider</label>
              <select
                value={provider}
                onChange={(e) => {
                  const p = e.target.value as 'Groq' | 'Gemini';
                  setProvider(p);
                  setModel(p === 'Groq' ? 'llama-3.3-70b-versatile' : 'gemini-4-hydrogen');
                }}
                className="w-full px-2.5 py-1.5 bg-slate-800 border border-slate-700 rounded-md text-slate-200 focus:outline-none focus:border-emerald-500"
              >
                <option value="Gemini">Gemini</option>
                <option value="Groq">Groq</option>
              </select>
            </div>

            <div>
              <label className="block text-slate-400 font-medium mb-1">Model</label>
              <select
                value={model}
                onChange={(e) => setModel(e.target.value)}
                className="w-full px-2.5 py-1.5 bg-slate-800 border border-slate-700 rounded-md text-slate-200 focus:outline-none focus:border-emerald-500"
              >
                {provider === 'Groq' ? (
                  <>
                    <option value="llama-3.3-70b-versatile">llama-3.3-70b-versatile</option>
                    <option value="llama-3.1-8b-instant">llama-3.1-8b-instant</option>
                  </>
                ) : (
                  <>
                    <option value="gemini-4-hydrogen">gemini-4-hydrogen</option>
                    <option value="gemini-3.1-flash-lite">gemini-3.1-flash-lite</option>
                  </>
                )}
              </select>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
};
