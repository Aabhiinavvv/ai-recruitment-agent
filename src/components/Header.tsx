import React from 'react';
import { Building2, LogOut } from 'lucide-react';
import { HiringBrief } from '../types';
import { APP_ROUTES, type AppPageId } from '../services/appRoutes';

interface HeaderProps {
  brief?: HiringBrief | null;
  candidateCount?: number;
  onLoadSamples?: () => void;
  userEmail?: string | null;
  userName?: string | null;
  isSigningIn?: boolean;
  onSignIn?: () => void;
  onSignOut?: () => void;
  companyName?: string | null;
  roleLabel?: string | null;
  pendingInvitesCount?: number;
  onOpenCompanyAccounts?: () => void;
  canResetDemoData?: boolean;
  activeTab?: AppPageId;
  onSelectTab?: (tab: AppPageId) => void;
  canViewArchitecture?: boolean;
}

export const Header: React.FC<HeaderProps> = ({
  brief,
  candidateCount = 0,
  onLoadSamples,
  userEmail,
  userName,
  isSigningIn = false,
  onSignIn,
  onSignOut,
  pendingInvitesCount = 0,
  onOpenCompanyAccounts,
  canResetDemoData = true,
  activeTab = 'workflow',
  onSelectTab,
  canViewArchitecture = true,
}) => {
  const navItems: Array<{
    id: AppPageId;
    label: string;
    hidden?: boolean;
  }> = [
    { id: 'workflow', label: APP_ROUTES.workflow.navLabel },
    { id: 'interview', label: APP_ROUTES.interview.navLabel },
    { id: 'architecture', label: APP_ROUTES.architecture.navLabel, hidden: !canViewArchitecture },
    { id: 'company', label: APP_ROUTES.company.navLabel },
  ];

  const handleLinkClick = (e: React.MouseEvent<HTMLAnchorElement>, target: AppPageId) => {
    if (!onSelectTab) return;
    if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
      e.preventDefault();
      onSelectTab(target);
    }
  };

  return (
    <header className="bg-white border-b border-slate-200 px-5 lg:px-6 h-14 flex items-center sticky top-0 z-30">
      <div className="w-full max-w-[1600px] mx-auto flex items-center justify-between gap-8">
        {/* Zone 1: Single-line Brand Wordmark */}
        {onSelectTab ? (
          <a
            href={APP_ROUTES.workflow.path}
            onClick={(e) => handleLinkClick(e, 'workflow')}
            className="flex items-center gap-2.5 whitespace-nowrap shrink-0"
          >
            <div className="w-6 h-6 rounded-md bg-[#0D7A5F] flex items-center justify-center text-white font-bold text-xs tracking-tighter">
              TF
            </div>
            <span className="text-sm font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
              TalentFlow ATS
            </span>
          </a>
        ) : (
          <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
            <div className="w-6 h-6 rounded-md bg-[#0D7A5F] flex items-center justify-center text-white font-bold text-xs tracking-tighter">
              TF
            </div>
            <span className="text-sm font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
              TalentFlow ATS
            </span>
          </div>
        )}

        {/* Zone 2: Concise Top Navigation Links */}
        {onSelectTab ? (
          <nav
            aria-label="Primary pages"
            className="hidden md:flex items-center gap-6 text-xs font-semibold text-slate-500 whitespace-nowrap shrink-0"
          >
            {navItems
              .filter((item) => !item.hidden)
              .map((item) => {
                const isActive = activeTab === item.id;
                return (
                  <a
                    key={item.id}
                    href={APP_ROUTES[item.id].path}
                    onClick={(e) => handleLinkClick(e, item.id)}
                    aria-current={isActive ? 'page' : undefined}
                    className={`h-14 flex items-center border-b-2 px-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      isActive
                        ? 'border-[#0D7A5F] text-slate-900'
                        : 'border-transparent hover:text-slate-900'
                    }`}
                  >
                    {item.label}
                  </a>
                );
              })}
          </nav>
        ) : (
          <div className="hidden md:flex items-center gap-2 text-xs text-slate-500 tabular-nums whitespace-nowrap shrink-0">
            <span>{candidateCount} candidates</span>
            {brief?.job_title && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-medium text-slate-700">{brief.job_title}</span>
              </>
            )}
          </div>
        )}

        {/* Zone 3: Workspace Controls & Account */}
        <div className="flex items-center gap-2.5 shrink-0">
          {onOpenCompanyAccounts && (
            <a
              href={APP_ROUTES.company.path}
              onClick={(e) => {
                if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                  e.preventDefault();
                  onOpenCompanyAccounts();
                }
              }}
              className={`px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer border ${
                activeTab === 'company'
                  ? 'bg-emerald-50 text-[#0D7A5F] border-emerald-200'
                  : 'text-slate-700 hover:text-slate-900 bg-white border-slate-200 hover:bg-slate-50'
              }`}
            >
              <Building2 className="w-3.5 h-3.5 text-[#0D7A5F]" />
              <span>Workspace</span>
              {pendingInvitesCount > 0 && (
                <span className="font-mono text-[11px] font-bold text-[#0D7A5F] tabular-nums">
                  +{pendingInvitesCount}
                </span>
              )}
            </a>
          )}

          {onLoadSamples && canResetDemoData && (
            <button
              type="button"
              onClick={onLoadSamples}
              className="hidden sm:inline-flex px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Reset Demo
            </button>
          )}

          {userEmail ? (
            <div className="flex items-center gap-2 pl-2 border-l border-slate-200">
              <span
                className="hidden sm:inline text-xs font-medium text-slate-700 max-w-[140px] truncate"
                title={userEmail}
              >
                {userName || userEmail}
              </span>
              {onSignOut && (
                <button
                  type="button"
                  onClick={onSignOut}
                  className="px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:text-slate-900 bg-white border border-slate-200 hover:bg-slate-50 rounded-md transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5 text-slate-500" />
                  <span>Sign Out</span>
                </button>
              )}
            </div>
          ) : (
            onSignIn && (
              <button
                type="button"
                onClick={onSignIn}
                disabled={isSigningIn}
                className="px-3 py-1.5 text-xs font-semibold text-white bg-[#0D7A5F] hover:bg-[#095E49] rounded-md transition-colors flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
              >
                <span>{isSigningIn ? 'Signing in...' : 'Sign in with Google'}</span>
              </button>
            )
          )}
        </div>
      </div>
    </header>
  );
};
