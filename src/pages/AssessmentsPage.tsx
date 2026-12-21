import React from 'react';
import { ArrowLeft, Layers, Users } from 'lucide-react';
import { AIInterviewTab } from '../components/AIInterviewTab';
import { PageWorkspaceHeader } from '../components/PageWorkspaceHeader';
import type { AppPageId } from '../services/appRoutes';

type AIInterviewProps = React.ComponentProps<typeof AIInterviewTab>;

export interface AssessmentsPageProps extends AIInterviewProps {
  companyName?: string | null;
  onNavigatePage: (page: AppPageId) => void;
  canViewAgents?: boolean;
}

export const AssessmentsPage: React.FC<AssessmentsPageProps> = ({
  companyName,
  onNavigatePage,
  canViewAgents = true,
  ...interviewProps
}) => {
  return (
    <div className="space-y-5">
      <PageWorkspaceHeader
        pageId="interview"
        companyName={companyName}
        rightSlot={
          <>
            <span className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-md text-xs font-mono tabular-nums text-slate-700 flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-[#0D7A5F]" />
              <span>{interviewProps.candidates?.length ?? 0} candidates</span>
            </span>
            <button
              type="button"
              onClick={() => onNavigatePage('workflow')}
              className="px-3 py-1.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-md text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Pipeline</span>
            </button>
            {canViewAgents && (
              <button
                type="button"
                onClick={() => onNavigatePage('architecture')}
                className="px-3 py-1.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-md text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Layers className="w-3.5 h-3.5 text-[#0D7A5F]" />
                <span>Agents</span>
              </button>
            )}
          </>
        }
      />

      <AIInterviewTab {...interviewProps} />
    </div>
  );
};
