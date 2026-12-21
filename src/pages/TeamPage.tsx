import React from 'react';
import { ArrowLeft, ShieldCheck } from 'lucide-react';
import { CompanyAccountsTab } from '../components/CompanyAccountsTab';
import { PageWorkspaceHeader } from '../components/PageWorkspaceHeader';
import type { AppPageId } from '../services/appRoutes';

type CompanyProps = React.ComponentProps<typeof CompanyAccountsTab>;

export interface TeamPageProps extends CompanyProps {
  companyName?: string | null;
  roleLabel?: string | null;
  onNavigatePage: (page: AppPageId) => void;
}

export const TeamPage: React.FC<TeamPageProps> = ({
  companyName,
  roleLabel,
  onNavigatePage,
  ...companyProps
}) => {
  return (
    <div className="space-y-5">
      <PageWorkspaceHeader
        pageId="company"
        companyName={companyName}
        rightSlot={
          <>
            {roleLabel && (
              <span className="px-2.5 py-1.5 bg-emerald-50 border border-emerald-200 rounded-md text-xs font-semibold text-[#0D7A5F] flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Role: {roleLabel}</span>
              </span>
            )}
            <button
              type="button"
              onClick={() => onNavigatePage('workflow')}
              className="px-3 py-1.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-md text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Pipeline</span>
            </button>
          </>
        }
      />

      <CompanyAccountsTab {...companyProps} />
    </div>
  );
};
