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
  Zap,
} from 'lucide-react';
import { ROLE_DISPLAY_META, type CompanyRole, type RolePermissions } from '../types/company';

interface SidebarProps {
  activeTab: 'workflow' | 'interview' | 'architecture' | 'company';
  setActiveTab: (tab: 'workflow' | 'interview' | 'architecture' | 'company') => void;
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
}) => {
  const [showModelSettings, setShowModelSettings] = useState<boolean>(false);
  const canToggleAutopilot = permissions ? permissions.canManageCandidates : true;
  const canViewArchitecture = userRole !== 'interviewer';

  return (
    <aside className="w-full lg:w-64 bg-white border-r border-slate-200 p-5 shrink-0 flex flex-col justify-between">
      <div className="space-y-6">
        {/* Active Company Role Indicator */}
        <div className="px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
          <div className="flex items-center justify-between text-[11px] text-slate-500">
            <span>Active Role</span>
            <span className="font-semibold text-indigo-700">
              {ROLE_DISPLAY_META[userRole].label}
            </span>
          </div>
          <p className="text-[11px] text-slate-600 leading-snug">
            {ROLE_DISPLAY_META[userRole].shortDescription}
          </p>
        </div>

        {/* Global Multi-Agent System Mode (Admins & Recruiters) */}
        {onToggleSystemAutopilot && canToggleAutopilot && (
          <div
            className={`p-3 rounded-xl border transition-colors ${
              isSystemAutopilot
                ? 'bg-indigo-50/70 border-indigo-200'
                : 'bg-slate-50 border-slate-200'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className={`p-1.5 rounded-lg shrink-0 ${
                    isSystemAutopilot
                      ? 'bg-[#6743ee] text-white'
                      : 'bg-slate-200 text-slate-600'
                  }`}
                >
                  <Bot className="w-3.5 h-3.5" />
                </span>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-900 truncate">
                    System Autopilot
                  </div>
                  <div className="text-[10px] text-slate-500">
                    {isSystemAutopilot ? 'Full-pipeline agents ON' : 'Supervised manual mode'}
                  </div>
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={isSystemAutopilot}
                onClick={() => onToggleSystemAutopilot(!isSystemAutopilot)}
                className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                  isSystemAutopilot ? 'bg-[#6743ee]' : 'bg-slate-300'
                }`}
                title="Toggle autonomous multi-agent execution across the entire system"
              >
                <span
                  className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                    isSystemAutopilot ? 'translate-x-4.5' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>
            {autopilotActionsCount > 0 && (
              <div className="mt-2 pt-2 border-t border-indigo-200/70 flex items-center justify-between text-[10px] text-indigo-800 font-medium">
                <span className="flex items-center gap-1">
                  <Zap className="w-3 h-3 text-[#6743ee]" />
                  Autonomous actions
                </span>
                <span className="font-mono font-bold tabular-nums">{autopilotActionsCount}</span>
              </div>
            )}
          </div>
        )}

        {/* Primary Navigation */}
        <div>
          <div className="text-[11px] font-semibold text-slate-400 px-3 mb-2">
            Workspace
          </div>
          <nav className="space-y-1">
            <button
              type="button"
              onClick={() => setActiveTab('workflow')}
              className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm transition-colors text-left whitespace-nowrap cursor-pointer ${
                activeTab === 'workflow'
                  ? 'bg-indigo-50 text-indigo-700 font-semibold'
                  : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900 font-medium'
              }`}
            >
              <Compass className="w-4 h-4 shrink-0" />
              <span>
                {userRole === 'interviewer' ? 'Assigned Candidates' : 'Hiring Pipeline'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('interview')}
              className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm transition-colors text-left whitespace-nowrap cursor-pointer ${
                activeTab === 'interview'
                  ? 'bg-indigo-50 text-indigo-700 font-semibold'
                  : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900 font-medium'
              }`}
            >
              <Mic className="w-4 h-4 shrink-0" />
              <span>AI Online Interview</span>
            </button>

            {canViewArchitecture && (
              <button
                type="button"
                onClick={() => setActiveTab('architecture')}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-sm transition-colors text-left whitespace-nowrap cursor-pointer ${
                  activeTab === 'architecture'
                    ? 'bg-indigo-50 text-indigo-700 font-semibold'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900 font-medium'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Layers className="w-4 h-4 shrink-0" />
                  <span>Agent Orchestra</span>
                </span>
                {agentMeshStatus && (
                  <span
                    className={`w-2 h-2 rounded-full shrink-0 ${
                      agentMeshStatus === 'all_operational'
                        ? 'bg-emerald-500'
                        : agentMeshStatus === 'fallback_active'
                          ? 'bg-amber-500'
                          : 'bg-rose-500'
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
              </button>
            )}

            <button
              type="button"
              onClick={() => setActiveTab('company')}
              className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-sm transition-colors text-left whitespace-nowrap cursor-pointer ${
                activeTab === 'company'
                  ? 'bg-indigo-50 text-indigo-700 font-semibold'
                  : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900 font-medium'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Building2 className="w-4 h-4 shrink-0" />
                <span>Company &amp; Roles</span>
              </span>
              {pendingInvitesCount > 0 && (
                <span className="text-xs font-bold text-emerald-700 tabular-nums">
                  +{pendingInvitesCount}
                </span>
              )}
            </button>
          </nav>
        </div>

        {/* High-Scoring Cutoff Threshold */}
        {canToggleAutopilot && (
          <div className="pt-5 border-t border-slate-100 px-1">
            <div className="flex justify-between items-center mb-1.5">
              <label
                htmlFor="cutoff-score-slider"
                className="text-xs font-semibold text-slate-700"
              >
                High-Scoring Cutoff
              </label>
              <span className="text-xs font-mono font-bold text-indigo-600 tabular-nums">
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
              className="w-full accent-indigo-600 cursor-pointer"
            />
            <p className="text-[11px] text-slate-500 mt-1 leading-relaxed">
              Defines the high-scoring cohort for candidate shortlisting and Team Skills Gap Analysis.
            </p>
          </div>
        )}

        {/* Compliance & Helper Agents */}
        <div className="pt-5 border-t border-slate-100">
          <div className="text-[11px] font-semibold text-slate-400 px-3 mb-2">
            Compliance &amp; Tools
          </div>
          <div className="space-y-1">
            <button
              type="button"
              onClick={onOpenFairness}
              className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium rounded-lg text-slate-600 hover:bg-slate-50 hover:text-slate-900 transition-colors text-left whitespace-nowrap cursor-pointer"
            >
              <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>Fairness &amp; Bias Audit</span>
            </button>

            <button
              type="button"
              onClick={onOpenResumeTools}
              className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium rounded-lg text-slate-600 hover:bg-slate-50 hover:text-slate-900 transition-colors text-left whitespace-nowrap cursor-pointer"
            >
              <FileText className="w-4 h-4 text-indigo-600 shrink-0" />
              <span>Resume Q&amp;A &amp; HR Policy</span>
            </button>
          </div>
        </div>
      </div>

      {/* Collapsible Advanced AI Model Settings */}
      <div className="pt-4 border-t border-slate-100 mt-6">
        <button
          type="button"
          onClick={() => setShowModelSettings((prev) => !prev)}
          className="w-full flex items-center justify-between px-2 py-1.5 text-xs font-medium text-slate-500 hover:text-slate-800 rounded-lg transition-colors cursor-pointer"
          aria-expanded={showModelSettings}
        >
          <span className="flex items-center gap-2">
            <Sliders className="w-3.5 h-3.5" />
            <span>Model Settings ({provider})</span>
          </span>
          {showModelSettings ? (
            <ChevronDown className="w-3.5 h-3.5" />
          ) : (
            <ChevronRight className="w-3.5 h-3.5" />
          )}
        </button>

        {showModelSettings && (
          <div className="mt-3 px-2 space-y-3 text-xs">
            <div>
              <label className="block text-slate-600 font-medium mb-1">Provider</label>
              <select
                value={provider}
                onChange={(e) => {
                  const p = e.target.value as 'Groq' | 'Gemini';
                  setProvider(p);
                  setModel(p === 'Groq' ? 'llama-3.3-70b-versatile' : 'gemini-4-hydrogen');
                }}
                className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:ring-1 focus:ring-indigo-600"
              >
                <option value="Gemini">Gemini</option>
                <option value="Groq">Groq</option>
              </select>
            </div>

            <div>
              <label className="block text-slate-600 font-medium mb-1">Model</label>
              <select
                value={model}
                onChange={(e) => setModel(e.target.value)}
                className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:ring-1 focus:ring-indigo-600"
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
