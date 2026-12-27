import React, { useState } from 'react';
import { Activity, ArrowLeft, Code2, GitBranch, Layers, Play, Search } from 'lucide-react';
import { AgentEvolutionPanel } from '../components/AgentEvolutionPanel';
import { ArchitectureTab } from '../components/ArchitectureTab';
import { PageWorkspaceHeader } from '../components/PageWorkspaceHeader';
import { ProfileInspectorBatchPanel } from '../components/ProfileInspectorBatchPanel';
import { TalentSearchWorkbench } from '../components/TalentSearchWorkbench';
import type { CandidateDigitalProfileReport } from '../types';
import type { AppPageId } from '../services/appRoutes';
import type { CompanyRole } from '../types/company';

type ArchitectureProps = React.ComponentProps<typeof ArchitectureTab>;

export interface AgentsPageProps extends ArchitectureProps {
  companyName?: string | null;
  onNavigatePage: (page: AppPageId) => void;
  userRole: CompanyRole;
  canManageCandidates: boolean;
  reviewerName: string;
  userUid?: string | null;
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
  onSaveProfileReport?: (
    candidateId: string,
    report: CandidateDigitalProfileReport,
    updatedUrls: { githubUrl?: string; linkedinUrl?: string }
  ) => void;
}

export const AgentsPage: React.FC<AgentsPageProps> = ({
  companyName,
  onNavigatePage,
  userRole,
  canManageCandidates,
  reviewerName,
  userUid,
  idToken,
  companyId,
  onHumanApprovalDecision,
  onSelectCandidateForReview,
  onAppendAudit,
  onSaveProfileReport,
  ...archProps
}) => {
  const [agentsViewMode, setAgentsViewMode] = useState<
    'talent_search' | 'profile_inspector' | 'evolution' | 'orchestra'
  >('talent_search');

  const healthyCount =
    archProps.healthReport?.agents.filter((a) => a.status === 'healthy').length ?? 0;
  const totalCount = archProps.healthReport?.agents.length ?? 10;

  return (
    <div className="space-y-5">
      <PageWorkspaceHeader
        pageId="architecture"
        companyName={companyName}
        rightSlot={
          <>
            <span className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-md text-xs font-mono tabular-nums text-slate-700 flex items-center gap-1.5">
              <Activity className="w-3.5 h-3.5 text-[#0D7A5F]" />
              <span>
                {healthyCount}/{totalCount} live
              </span>
            </span>
            {agentsViewMode === 'orchestra' && (
              <button
                type="button"
                onClick={archProps.onRunMasterOrchestra}
                disabled={archProps.isRunningOrchestra || archProps.candidates.length === 0}
                className="px-3 py-1.5 bg-[#0D7A5F] hover:bg-[#095E49] text-white rounded-md text-xs font-semibold flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>
                  {archProps.isRunningOrchestra ? 'Running Orchestra...' : 'Run 5-Stage Orchestra'}
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onNavigatePage('workflow')}
              className="px-3 py-1.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-md text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Pipeline</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigatePage('interview')}
              className="px-3 py-1.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-md text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Layers className="w-3.5 h-3.5 text-[#0D7A5F]" />
              <span>Assessments</span>
            </button>
          </>
        }
      />

      {/* Mode Switcher: 7-Agent Talent Search, Self-Evolving Agent, Orchestra Diagnostics */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
          <button
            type="button"
            onClick={() => setAgentsViewMode('talent_search')}
            className={`px-3.5 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
              agentsViewMode === 'talent_search'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Search className="w-3.5 h-3.5 text-[#0D7A5F]" />
            <span>7-Agent Talent Search &amp; Evaluation</span>
          </button>
          <button
            type="button"
            onClick={() => setAgentsViewMode('profile_inspector')}
            className={`px-3.5 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
              agentsViewMode === 'profile_inspector'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Code2 className="w-3.5 h-3.5 text-[#0D7A5F]" />
            <span>Profile Inspector (GitHub &amp; LinkedIn)</span>
          </button>
          <button
            type="button"
            onClick={() => setAgentsViewMode('evolution')}
            className={`px-3.5 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
              agentsViewMode === 'evolution'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <GitBranch className="w-3.5 h-3.5 text-[#0D7A5F]" />
            <span>Self-Evolving Agent</span>
          </button>
          <button
            type="button"
            onClick={() => setAgentsViewMode('orchestra')}
            className={`px-3.5 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
              agentsViewMode === 'orchestra'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Activity className="w-3.5 h-3.5 text-[#0D7A5F]" />
            <span>Orchestra Telemetry &amp; Diagnostics</span>
          </button>
        </div>
      </div>

      {agentsViewMode === 'talent_search' ? (
        <TalentSearchWorkbench
          candidates={archProps.candidates}
          brief={archProps.brief}
          userRole={userRole}
          canManageCandidates={canManageCandidates}
          reviewerName={reviewerName}
          idToken={idToken}
          companyId={companyId}
          onHumanApprovalDecision={onHumanApprovalDecision}
          onSelectCandidateForReview={onSelectCandidateForReview}
          onAppendAudit={onAppendAudit}
          onOpenEvolution={() => setAgentsViewMode('evolution')}
        />
      ) : agentsViewMode === 'profile_inspector' ? (
        <ProfileInspectorBatchPanel
          candidates={archProps.candidates}
          brief={archProps.brief}
          canManageCandidates={canManageCandidates}
          idToken={idToken}
          companyId={companyId}
          onSaveProfileReport={onSaveProfileReport || (() => {})}
          onSelectCandidateForReview={onSelectCandidateForReview}
          onAppendAudit={onAppendAudit}
        />
      ) : agentsViewMode === 'evolution' ? (
        <AgentEvolutionPanel
          candidates={archProps.candidates}
          brief={archProps.brief}
          userRole={userRole}
          canManageCandidates={canManageCandidates}
          reviewerName={reviewerName}
          userUid={userUid}
          idToken={idToken}
          companyId={companyId}
          onAppendAudit={onAppendAudit}
        />
      ) : (
        <ArchitectureTab {...archProps} />
      )}
    </div>
  );
};
