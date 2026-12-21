import React from 'react';
import { ChevronRight } from 'lucide-react';
import { APP_ROUTES, type AppPageId } from '../services/appRoutes';

interface PageWorkspaceHeaderProps {
  pageId: AppPageId;
  companyName?: string | null;
  rightSlot?: React.ReactNode;
  subNavSlot?: React.ReactNode;
}

export const PageWorkspaceHeader: React.FC<PageWorkspaceHeaderProps> = ({
  pageId,
  companyName,
  rightSlot,
  subNavSlot,
}) => {
  const meta = APP_ROUTES[pageId];

  return (
    <div className="max-w-[1380px] mx-auto bg-white border border-slate-200 rounded-lg px-5 py-4 space-y-3">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            <span className="truncate">{companyName || 'TalentFlow Workspace'}</span>
            <ChevronRight className="w-3 h-3 shrink-0" />
            <span className="text-[#0D7A5F]">{meta.breadcrumb}</span>
          </div>
          <h1 className="text-lg font-bold text-slate-900 tracking-tight">
            {meta.pageTitle}
          </h1>
          <p className="text-xs text-slate-500 max-w-3xl">
            {meta.description}
          </p>
        </div>

        {rightSlot && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {rightSlot}
          </div>
        )}
      </div>

      {subNavSlot && (
        <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center gap-2">
          {subNavSlot}
        </div>
      )}
    </div>
  );
};
