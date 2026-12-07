import React, { useMemo, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  KeyRound,
  Lock,
  LogOut,
  Mail,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useCompany } from '../contexts/CompanyContext';
import type { HiringBrief } from '../types';
import { ROLE_DISPLAY_META } from '../types/company';

interface InviteOnlySignInGateProps {
  brief?: HiringBrief | null;
}

export const InviteOnlySignInGate: React.FC<InviteOnlySignInGateProps> = ({ brief }) => {
  const {
    user,
    authReady,
    isSigningIn,
    authError,
    signInWithGoogle,
    signOutUser,
    clearAuthError,
  } = useAuth();
  const {
    isLoadingCompany,
    companyError,
    clearCompanyError,
    pendingUserInvites,
    isBootstrapAdmin,
    hasSuspendedMembership,
    refreshCompanyContext,
    createCompany,
    acceptInvite,
    lookupInviteByReference,
  } = useCompany();

  const [companyName, setCompanyName] = useState<string>(brief?.company_name || 'Anthropic Tech');
  const [companyDomain, setCompanyDomain] = useState<string>('');
  const [department, setDepartment] = useState<string>('Leadership & People Ops');

  const [inviteRefInput, setInviteRefInput] = useState<string>('');
  const [lookupMessage, setLookupMessage] = useState<string | null>(null);
  const [isCheckingRef, setIsCheckingRef] = useState<boolean>(false);

  const hasInviteUrlParams = useMemo(() => {
    if (typeof window === 'undefined') return false;
    const params = new URLSearchParams(window.location.search);
    return Boolean(params.get('joinCompany') && params.get('inviteId'));
  }, []);

  const handleLookupInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteRefInput.trim()) return;
    setIsCheckingRef(true);
    setLookupMessage(null);
    const found = await lookupInviteByReference(inviteRefInput.trim());
    setIsCheckingRef(false);
    if (!found) {
      setLookupMessage(
        `No pending invitation matching ${user?.email || 'your account'} was found for that link or code.`
      );
    }
  };

  const handleCreateInitialCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!companyName.trim()) return;
    await createCompany({
      companyName: companyName.trim(),
      domain: companyDomain.trim(),
      department: department.trim(),
      brief,
    });
  };

  return (
    <div className="min-h-screen bg-[#f8fafc] flex flex-col items-center justify-center px-4 py-10 text-slate-900">
      <div className="w-full max-w-lg bg-white border border-slate-200 rounded-2xl shadow-xs p-7 space-y-6">
        {/* Top Brand Row */}
        <div className="flex items-center justify-between border-b border-slate-100 pb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-indigo-50 border border-indigo-100 text-indigo-700 flex items-center justify-center">
              <Building2 className="w-4.5 h-4.5" />
            </div>
            <div>
              <div className="text-sm font-bold text-slate-900 tracking-tight">TalentFlow</div>
              <div className="text-[11px] text-slate-500">Company Recruitment Platform</div>
            </div>
          </div>
          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-600">
            <Lock className="w-3.5 h-3.5 text-indigo-600" />
            <span>Invite-Only</span>
          </span>
        </div>

        {(authError || companyError) && (
          <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900 flex items-center justify-between gap-2">
            <span>{authError || companyError}</span>
            <button
              type="button"
              onClick={() => {
                clearAuthError();
                clearCompanyError();
              }}
              className="font-semibold text-amber-800 hover:text-amber-950 shrink-0 cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* State 1: Auth initializing */}
        {!authReady && (
          <div className="py-8 text-center space-y-2">
            <RefreshCw className="w-5 h-5 text-indigo-600 animate-spin mx-auto" />
            <p className="text-xs text-slate-600">Checking sign-in session...</p>
          </div>
        )}

        {/* State 2: Not signed in */}
        {authReady && !user && (
          <div className="space-y-5">
            <div className="space-y-1.5">
              <h1 className="text-lg font-bold text-slate-900">Invite-Only Company Sign-In</h1>
              <p className="text-xs text-slate-600 leading-relaxed">
                This workspace is restricted to invited company team members. Sign in with the Google email invited by your Company Admin.
              </p>
            </div>

            {hasInviteUrlParams && (
              <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-900 flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <span>
                  Company invitation link detected. Sign in with your invited Google email to accept your role.
                </span>
              </div>
            )}

            <button
              type="button"
              onClick={() => void signInWithGoogle()}
              disabled={isSigningIn}
              className="w-full py-2.5 px-4 bg-white hover:bg-slate-50 border border-slate-300 text-slate-900 rounded-xl text-sm font-semibold flex items-center justify-center gap-2.5 shadow-2xs transition-colors cursor-pointer disabled:opacity-60"
            >
              <svg className="w-4 h-4 shrink-0" viewBox="0 0 48 48" aria-hidden="true">
                <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
              </svg>
              <span>{isSigningIn ? 'Signing in...' : 'Sign in with Google'}</span>
            </button>

            <div className="pt-2 border-t border-slate-100 text-[11px] text-slate-500 flex flex-wrap items-center justify-between gap-2">
              <span>Supported roles: Admin · Recruiter · Interviewer</span>
              <span>Uninvited accounts cannot access pipeline data.</span>
            </div>
          </div>
        )}

        {/* State 3: Loading company membership / invites */}
        {authReady && user && isLoadingCompany && (
          <div className="py-8 text-center space-y-2">
            <RefreshCw className="w-5 h-5 text-indigo-600 animate-spin mx-auto" />
            <p className="text-xs text-slate-600">
              Verifying invitation &amp; role access for <strong>{user.email}</strong>...
            </p>
          </div>
        )}

        {/* State 4: Signed in with Pending Invitation(s) */}
        {authReady && user && !isLoadingCompany && pendingUserInvites.length > 0 && (
          <div className="space-y-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-emerald-800">
                <Mail className="w-4 h-4" />
                <h1 className="text-base font-bold text-slate-900">
                  Company Invitation Ready
                </h1>
              </div>
              <p className="text-xs text-slate-600">
                Signed in as <strong>{user.email}</strong>. Accept your invitation below to enter the workspace.
              </p>
            </div>

            <div className="space-y-2.5">
              {pendingUserInvites.map((inv) => (
                <div
                  key={inv.inviteId}
                  className="p-4 bg-emerald-50/60 border border-emerald-200 rounded-xl flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-slate-900 truncate">
                      {inv.companyName}
                    </div>
                    <div className="text-xs text-slate-600 mt-0.5">
                      Role:{' '}
                      <strong className="text-indigo-700">
                        {ROLE_DISPLAY_META[inv.role].label}
                      </strong>
                      {inv.department ? ` · ${inv.department}` : ''}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void acceptInvite(inv)}
                    className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold shrink-0 cursor-pointer"
                  >
                    Accept &amp; Join
                  </button>
                </div>
              ))}
            </div>

            <div className="pt-2 border-t border-slate-100 flex justify-end">
              <button
                type="button"
                onClick={() => void signOutUser()}
                className="text-xs font-medium text-slate-500 hover:text-slate-800 flex items-center gap-1.5 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Switch Google Account</span>
              </button>
            </div>
          </div>
        )}

        {/* State 5: Initial Company Admin Setup (Bootstrapped Admin only) */}
        {authReady &&
          user &&
          !isLoadingCompany &&
          pendingUserInvites.length === 0 &&
          isBootstrapAdmin &&
          !hasSuspendedMembership && (
            <form onSubmit={handleCreateInitialCompany} className="space-y-4">
              <div className="space-y-1">
                <h1 className="text-base font-bold text-slate-900">
                  Set Up Your Company Account
                </h1>
                <p className="text-xs text-slate-600">
                  Signed in as <strong>{user.email}</strong>. Create your company workspace as Admin to enable invite-only sign-in and invite Recruiters and Interviewers.
                </p>
              </div>

              <div className="space-y-3 text-xs">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Company Name
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={120}
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                    placeholder="e.g. Acme Engineering"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Company Domain (optional)
                    </label>
                    <input
                      type="text"
                      maxLength={120}
                      value={companyDomain}
                      onChange={(e) => setCompanyDomain(e.target.value)}
                      placeholder="e.g. acme.com"
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Department
                    </label>
                    <input
                      type="text"
                      maxLength={100}
                      value={department}
                      onChange={(e) => setDepartment(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900"
                    />
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between pt-2">
                <button
                  type="button"
                  onClick={() => void signOutUser()}
                  className="text-xs font-medium text-slate-500 hover:text-slate-800 flex items-center gap-1.5 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Sign Out</span>
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-semibold cursor-pointer"
                >
                  Create Company as Admin
                </button>
              </div>
            </form>
          )}

        {/* State 6: Blocked (Uninvited or Suspended Account) */}
        {authReady &&
          user &&
          !isLoadingCompany &&
          pendingUserInvites.length === 0 &&
          (!isBootstrapAdmin || hasSuspendedMembership) && (
            <div className="space-y-4">
              <div className="flex items-start gap-3 p-4 bg-slate-50 border border-slate-200 rounded-xl">
                <ShieldAlert className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                <div className="space-y-1 text-xs">
                  <h1 className="text-sm font-bold text-slate-900">
                    {hasSuspendedMembership
                      ? 'Company Access Suspended'
                      : 'Invite-Only Access Required'}
                  </h1>
                  <p className="text-slate-600 leading-relaxed">
                    {hasSuspendedMembership ? (
                      <>
                        Your membership for <strong>{user.email}</strong> is currently suspended. Contact your Company Admin to restore access.
                      </>
                    ) : (
                      <>
                        No active membership or pending invitation was found for{' '}
                        <strong>{user.email}</strong>. Ask your Company Admin to send an invitation to this Google email address.
                      </>
                    )}
                  </p>
                </div>
              </div>

              {!hasSuspendedMembership && (
                <form onSubmit={handleLookupInvite} className="space-y-2 text-xs">
                  <label className="block font-semibold text-slate-700">
                    Have an invite link or code? Paste it here:
                  </label>
                  <div className="flex gap-2">
                    <div className="relative flex-1">
                      <KeyRound className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                      <input
                        type="text"
                        value={inviteRefInput}
                        onChange={(e) => setInviteRefInput(e.target.value)}
                        placeholder="Paste join URL or companyId/inviteId"
                        className="w-full pl-8 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={isCheckingRef || !inviteRefInput.trim()}
                      className="px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-semibold shrink-0 cursor-pointer disabled:opacity-50"
                    >
                      {isCheckingRef ? 'Checking...' : 'Verify'}
                    </button>
                  </div>
                  {lookupMessage && (
                    <p className="text-[11px] text-amber-700">{lookupMessage}</p>
                  )}
                </form>
              )}

              <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => void refreshCompanyContext()}
                  className="px-3 py-2 bg-white hover:bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Check Invitation Again</span>
                </button>
                <button
                  type="button"
                  onClick={() => void signOutUser()}
                  className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Switch Google Account</span>
                </button>
              </div>
            </div>
          )}
      </div>
    </div>
  );
};
