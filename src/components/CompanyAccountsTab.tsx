import React, { useState } from 'react';
import {
  Building2,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Loader2,
  Lock,
  Mail,
  Plus,
  RefreshCw,
  Send,
  Shield,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useCompany } from '../contexts/CompanyContext';
import { GmailAuthError, sendCandidateEmailViaGmail } from '../services/gmailService';
import type { Candidate, HiringBrief } from '../types';
import {
  DEFAULT_RETENTION_DAYS,
  RETENTION_DAY_PRESETS,
  ROLE_DISPLAY_META,
  computeRetentionExpiryIso,
  getDaysUntilRetentionExpiry,
  type BackupTriggerType,
  type CompanyBackupSnapshotPayload,
  type CompanyDatabaseBackupRecord,
  type CompanyRole,
} from '../types/company';
import type { StorageIntegrityReport } from '../services/databaseBackupService';
import { CompanyBillingPanel } from './CompanyBillingPanel';
import {
  DatabaseStorageBackupPanel,
  type WorkspaceStorageSyncStatusProps,
} from './DatabaseStorageBackupPanel';
import { ServerAuditLogPanel } from './ServerAuditLogPanel';

interface CompanyAccountsTabProps {
  brief?: HiringBrief | null;
  candidates?: Candidate[];
  scheduledInterviewsCount?: number;
  outreachDraftsCount?: number;
  activePublicLinksCount?: number;
  onAppendAudit?: (actor: string, action: string, subject: string) => void;
  onPurgeExpiredCandidates?: () => Promise<number>;
  storageSyncStatus?: WorkspaceStorageSyncStatusProps;
  backups?: CompanyDatabaseBackupRecord[];
  isLoadingBackups?: boolean;
  isCreatingBackup?: boolean;
  isRestoringBackup?: boolean;
  latestIntegrityReport?: StorageIntegrityReport | null;
  onCreateBackup?: (
    label?: string,
    triggerType?: BackupTriggerType
  ) => Promise<CompanyDatabaseBackupRecord | null>;
  onRestoreBackup?: (
    snapshot: CompanyBackupSnapshotPayload,
    sourceLabel: string
  ) => Promise<{ restoredCandidates: number; restoredInterviews: number }>;
  onDeleteBackup?: (backupId: string) => Promise<void>;
  onVerifyStorageIntegrity?: () => Promise<StorageIntegrityReport>;
  serverAuditRefreshNonce?: number;
}

const ROLE_OPTIONS: CompanyRole[] = ['admin', 'recruiter', 'interviewer'];

const PERMISSION_MATRIX: Array<{
  feature: string;
  admin: string;
  recruiter: string;
  interviewer: string;
}> = [
  {
    feature: 'Company Account & Billing Setup',
    admin: 'Full control',
    recruiter: 'View only',
    interviewer: 'View only',
  },
  {
    feature: 'Team Invites & Role Assignment',
    admin: 'Invite, promote, suspend, remove',
    recruiter: 'View team roster',
    interviewer: 'View team roster',
  },
  {
    feature: 'Job Briefs, Rubrics & Resume Upload',
    admin: 'Full control',
    recruiter: 'Full control',
    interviewer: 'Read only',
  },
  {
    feature: 'Pipeline Stage Decisions (Advance / Offer / Reject)',
    admin: 'Full control',
    recruiter: 'Full control',
    interviewer: 'Not permitted',
  },
  {
    feature: 'Google Calendar, Meet Scheduling & Gmail Outreach',
    admin: 'Full control',
    recruiter: 'Full control',
    interviewer: 'Join assigned interviews',
  },
  {
    feature: 'AI Interview Room, Code Sandbox & Scorecards',
    admin: 'Full control',
    recruiter: 'Full control',
    interviewer: 'Full evaluation access',
  },
  {
    feature: 'Agent Orchestra & Autopilot Controls',
    admin: 'Full control',
    recruiter: 'View status',
    interviewer: 'Restricted',
  },
];

export const CompanyAccountsTab: React.FC<CompanyAccountsTabProps> = ({
  brief,
  candidates = [],
  scheduledInterviewsCount = 0,
  outreachDraftsCount = 0,
  activePublicLinksCount = 0,
  onAppendAudit,
  onPurgeExpiredCandidates,
  storageSyncStatus = {
    syncState: 'local',
    storageBackend: 'local_preview',
    lastSyncedAt: null,
    storageRevision: 1,
    error: null,
    lastBackupAt: null,
  },
  backups = [],
  isLoadingBackups = false,
  isCreatingBackup = false,
  isRestoringBackup = false,
  latestIntegrityReport = null,
  onCreateBackup,
  onRestoreBackup,
  onDeleteBackup,
  onVerifyStorageIntegrity,
  serverAuditRefreshNonce = 0,
}) => {
  const {
    user,
    isSigningIn,
    signInWithGoogle,
    gmailAccessToken,
    connectGmail,
    clearGmailAccessToken,
  } = useAuth();
  const {
    isLoadingCompany,
    companyError,
    clearCompanyError,
    companies,
    activeCompany,
    activeMembership,
    members,
    invites,
    pendingUserInvites,
    companyAuditLogs,
    actualRole,
    effectiveRole,
    previewRole,
    setPreviewRole,
    permissions,
    isRealCompanyActive,
    isBootstrapAdmin,
    refreshCompanyContext,
    switchCompany,
    createCompany,
    updateCompanyDetails,
    inviteTeamMember,
    acceptInvite,
    revokeInvite,
    changeMemberRole,
    changeMemberStatus,
    assignCandidatesToMember,
    removeMember,
  } = useCompany();

  const [showCreateForm, setShowCreateForm] = useState<boolean>(false);
  const [companyNameInput, setCompanyNameInput] = useState<string>(
    brief?.company_name || 'Anthropic Tech'
  );
  const [companyDomainInput, setCompanyDomainInput] = useState<string>('');
  const [creatorDepartmentInput, setCreatorDepartmentInput] = useState<string>(
    'Talent & Engineering'
  );

  const [inviteEmail, setInviteEmail] = useState<string>('');
  const [inviteName, setInviteName] = useState<string>('');
  const [inviteRole, setInviteRole] = useState<CompanyRole>('recruiter');
  const [inviteDepartment, setInviteDepartment] = useState<string>('Engineering Hiring');
  const [inviteFeedback, setInviteFeedback] = useState<string | null>(null);
  const [lastCreatedInvite, setLastCreatedInvite] = useState<{
    email: string;
    name?: string;
    role: CompanyRole;
    inviteId: string;
    joinUrl: string;
  } | null>(null);
  const [copiedInviteId, setCopiedInviteId] = useState<string | null>(null);
  const [sendingInviteId, setSendingInviteId] = useState<string | null>(null);
  const [sentInviteIds, setSentInviteIds] = useState<Record<string, string>>({});
  const [inviteEmailError, setInviteEmailError] = useState<string | null>(null);
  const [sendInviteOnCreate, setSendInviteOnCreate] = useState<boolean>(false);

  const [editingCompanyName, setEditingCompanyName] = useState<string>('');
  const [editingCompanyDomain, setEditingCompanyDomain] = useState<string>('');
  const [isEditingCompany, setIsEditingCompany] = useState<boolean>(false);

  const [assigningMemberUid, setAssigningMemberUid] = useState<string | null>(null);
  const [confirmingPurge, setConfirmingPurge] = useState<boolean>(false);
  const [isPurgingExpired, setIsPurgingExpired] = useState<boolean>(false);
  const [purgeNotice, setPurgeNotice] = useState<string | null>(null);

  const activeRetentionDays = activeCompany?.candidateRetentionDays ?? DEFAULT_RETENTION_DAYS;
  const autoDeleteEnabled = activeCompany?.autoDeleteExpiredCandidates ?? true;

  const retentionStats = candidates.reduce(
    (acc, cand) => {
      const isWithdrawn = cand.consent_status === 'withdrawn';
      const expiryIso =
        cand.retention_expires_at ||
        computeRetentionExpiryIso(
          cand.consent_granted_at || cand.processed_at,
          cand.retention_days ?? activeRetentionDays
        );
      const daysLeft = getDaysUntilRetentionExpiry(expiryIso);
      const isExpired = daysLeft !== null && daysLeft <= 0;
      const isExpiringSoon = daysLeft !== null && daysLeft > 0 && daysLeft <= 7;
      if (isWithdrawn) acc.withdrawn += 1;
      if (isExpired) acc.expired += 1;
      if (isExpiringSoon) acc.expiringSoon += 1;
      if (isWithdrawn || isExpired) acc.purgeable += 1;
      return acc;
    },
    { withdrawn: 0, expired: 0, expiringSoon: 0, purgeable: 0 }
  );

  const handleCreateCompanySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!companyNameInput.trim()) return;
    await createCompany({
      companyName: companyNameInput.trim(),
      domain: companyDomainInput.trim(),
      department: creatorDepartmentInput.trim(),
      brief,
    });
    setShowCreateForm(false);
    onAppendAudit?.(
      user?.displayName || user?.email || 'Admin',
      `Created company account (${companyNameInput.trim()}) as Admin`,
      companyNameInput.trim()
    );
  };

  const buildShareableJoinUrl = (inviteId: string): string => {
    if (typeof window === 'undefined') return '';
    // AI Studio ais-dev-* URLs are private to the owner; share the ais-pre-* URL instead
    const rawOrigin = window.location.origin;
    const shareOrigin = window.location.hostname.startsWith('ais-dev-')
      ? rawOrigin.replace('://ais-dev-', '://ais-pre-')
      : rawOrigin;
    return activeCompany?.companyId
      ? `${shareOrigin}/?joinCompany=${encodeURIComponent(activeCompany.companyId)}&inviteId=${encodeURIComponent(inviteId)}`
      : shareOrigin;
  };

  const isPrivateDevPreview =
    typeof window !== 'undefined' && window.location.hostname.startsWith('ais-dev-');

  const buildInviteEmailPayload = (
    email: string,
    role: CompanyRole,
    inviteId: string,
    recipientName?: string
  ) => {
    const companyLabel = activeCompany?.name || 'our company';
    const roleLabel = ROLE_DISPLAY_META[role].label;
    const joinUrl = buildShareableJoinUrl(inviteId);
    const senderName =
      activeMembership?.displayName || user?.displayName || user?.email || 'Workspace Admin';
    const subject = `You're invited to join ${companyLabel} as a ${roleLabel}`;
    const body = [
      `Hi${recipientName ? ` ${recipientName}` : ''},`,
      '',
      `You have been invited to join ${companyLabel} as a ${roleLabel}.`,
      '',
      `Sign in with your Google account (${email}) at the link below to accept your invitation:`,
      joinUrl,
      '',
      'Best regards,',
      senderName,
      companyLabel,
    ].join('\n');
    return { subject, body, joinUrl, companyLabel, roleLabel };
  };

  const buildGmailComposeUrl = (
    email: string,
    role: CompanyRole,
    inviteId: string,
    recipientName?: string
  ): string => {
    const { subject, body } = buildInviteEmailPayload(email, role, inviteId, recipientName);
    const params = new URLSearchParams({
      view: 'cm',
      fs: '1',
      to: email,
      su: subject,
      body,
    });
    return `https://mail.google.com/mail/?${params.toString()}`;
  };

  const handleSendInviteViaGmail = async (
    email: string,
    role: CompanyRole,
    inviteId: string,
    recipientName?: string
  ) => {
    setInviteEmailError(null);
    setSendingInviteId(inviteId);
    try {
      let token = gmailAccessToken;
      if (!token) {
        token = await connectGmail();
      }
      if (!token) {
        return;
      }
      const { subject, body, companyLabel, roleLabel } = buildInviteEmailPayload(
        email,
        role,
        inviteId,
        recipientName
      );
      await sendCandidateEmailViaGmail({
        to: email,
        subject,
        body,
        accessToken: token,
      });
      const sentLabel = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      setSentInviteIds((prev) => ({ ...prev, [inviteId]: sentLabel }));
      setInviteFeedback(
        `Invite link sent directly to ${email} via Gmail (${roleLabel}).`
      );
      onAppendAudit?.(
        activeMembership?.displayName || user?.email || 'Admin',
        `Sent team invite link via Gmail to ${email} (${roleLabel})`,
        companyLabel
      );
    } catch (err: any) {
      if (err instanceof GmailAuthError) {
        clearGmailAccessToken();
      }
      setInviteEmailError(
        err?.message ||
          'Could not send via Gmail right now. You can use "Open in Gmail" to send the pre-filled invite directly.'
      );
    } finally {
      setSendingInviteId(null);
    }
  };

  const handleInviteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setInviteFeedback(null);
    setInviteEmailError(null);
    setLastCreatedInvite(null);
    const cleanEmail = inviteEmail.trim().toLowerCase();
    const cleanName = inviteName.trim();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setInviteFeedback('Please enter a valid work email address.');
      return;
    }
    const created = await inviteTeamMember({
      email: cleanEmail,
      name: cleanName || undefined,
      role: inviteRole,
      department: inviteDepartment.trim() || undefined,
    });
    if (created) {
      const joinUrl = buildShareableJoinUrl(created.inviteId);
      onAppendAudit?.(
        activeMembership?.displayName || 'Admin',
        `Invited ${cleanEmail} as ${ROLE_DISPLAY_META[inviteRole].label}`,
        activeCompany?.name || 'Company Team'
      );
      setLastCreatedInvite({
        email: cleanEmail,
        name: cleanName || undefined,
        role: inviteRole,
        inviteId: created.inviteId,
        joinUrl,
      });
      setInviteFeedback(
        `Invitation created for ${cleanEmail} (${ROLE_DISPLAY_META[inviteRole].label}). Send it directly to their Gmail below or copy the join link.`
      );
      setInviteEmail('');
      setInviteName('');
      if (sendInviteOnCreate) {
        await handleSendInviteViaGmail(cleanEmail, inviteRole, created.inviteId, cleanName || undefined);
      }
    }
  };

  const handleCopyInviteInstructions = (email: string, role: CompanyRole, inviteId: string) => {
    const joinUrl = buildShareableJoinUrl(inviteId);
    const msg = `You have been invited to join ${activeCompany?.name || 'our company'} as a ${ROLE_DISPLAY_META[role].label}. Sign in with your Google account (${email}) at ${joinUrl} to accept your invitation.`;
    navigator.clipboard?.writeText(msg).catch(() => {});
    setCopiedInviteId(inviteId);
    setTimeout(() => setCopiedInviteId(null), 2500);
  };

  const handleToggleCandidateAssignment = async (
    memberUid: string,
    currentAssigned: string[],
    candidateId: string
  ) => {
    const exists = currentAssigned.includes(candidateId);
    const next = exists
      ? currentAssigned.filter((id) => id !== candidateId)
      : [...currentAssigned, candidateId];
    await assignCandidatesToMember(memberUid, next);
  };

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      {/* Header Banner */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-indigo-50 border border-indigo-100 text-indigo-700 flex items-center justify-center shrink-0">
            <Building2 className="w-5 h-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <h2 className="text-lg font-bold text-slate-900">
                Company Accounts &amp; Role Access
              </h2>
              <span aria-hidden="true">·</span>
              <span className="font-semibold text-indigo-700">
                {ROLE_DISPLAY_META[effectiveRole].label} View
              </span>
              {previewRole && previewRole !== actualRole && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-amber-700 font-medium">
                    Previewing as {ROLE_DISPLAY_META[previewRole].label}
                  </span>
                </>
              )}
            </div>
            <p className="text-xs text-slate-500 mt-1">
              Manage your company workspace, assign Admin, Recruiter, and Interviewer roles, and enforce team-level permissions across the hiring pipeline.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {user && (
            <button
              type="button"
              onClick={() => void refreshCompanyContext()}
              disabled={isLoadingCompany}
              className="px-3 py-2 bg-white hover:bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoadingCompany ? 'animate-spin' : ''}`} />
              <span>Sync Workspace</span>
            </button>
          )}
          {user && activeCompany && isBootstrapAdmin && (
            <button
              type="button"
              onClick={() => setShowCreateForm((v) => !v)}
              className="px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New Company Account</span>
            </button>
          )}
        </div>
      </div>

      {companyError && (
        <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900 flex items-center justify-between gap-3">
          <span>{companyError}</span>
          <button
            type="button"
            onClick={clearCompanyError}
            className="font-semibold text-amber-800 hover:text-amber-950 cursor-pointer shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Role Preview Switcher (Visible to Admins or Demo Mode) */}
      {(actualRole === 'admin' || !isRealCompanyActive) && (
        <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <h3 className="text-sm font-semibold text-slate-900">
              {isRealCompanyActive
                ? 'Admin Role View Switcher (Preview Experience)'
                : 'Preview Company Roles (Demo Mode)'}
            </h3>
            <p className="text-xs text-slate-500">
              {isRealCompanyActive
                ? 'As a Company Admin, preview how your workspace looks to Recruiters or Interviewers before inviting teammates.'
                : 'Switch roles below to inspect Admin, Recruiter, and Interviewer workflows, or sign in with Google to create a persistent company account.'}
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl text-xs font-medium self-start lg:self-auto">
            {ROLE_OPTIONS.map((r) => {
              const isSelected = effectiveRole === r;
              return (
                <button
                  key={r}
                  type="button"
                  onClick={() => setPreviewRole(r === actualRole ? null : r)}
                  className={`px-3.5 py-1.5 rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                    isSelected
                      ? 'bg-white text-slate-900 font-semibold shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {ROLE_DISPLAY_META[r].label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Sign-In Callout when Anonymous */}
      {!user && (
        <div className="bg-white border border-indigo-200 rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h3 className="text-sm font-bold text-slate-900">
              Sign in with Google to Activate Company Accounts
            </h3>
            <p className="text-xs text-slate-600 max-w-2xl">
              Signing in lets you create a persistent company account as Admin, invite Recruiters and Interviewers by email, and enforce role-based access across sessions.
            </p>
          </div>
          <button
            type="button"
            onClick={signInWithGoogle}
            disabled={isSigningIn}
            className="px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-semibold shrink-0 cursor-pointer disabled:opacity-60"
          >
            {isSigningIn ? 'Signing in...' : 'Sign in with Google'}
          </button>
        </div>
      )}

      {/* Pending Company Invitations for Signed-in User */}
      {user && pendingUserInvites.length > 0 && (
        <div className="bg-emerald-50/70 border border-emerald-200 rounded-2xl p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Mail className="w-4 h-4 text-emerald-700" />
            <h3 className="text-sm font-bold text-emerald-950">
              Pending Company Invitations ({pendingUserInvites.length})
            </h3>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {pendingUserInvites.map((inv) => (
              <div
                key={inv.inviteId}
                className="bg-white border border-emerald-200 rounded-xl p-4 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="text-sm font-bold text-slate-900 truncate">
                    {inv.companyName}
                  </div>
                  <div className="text-xs text-slate-600 mt-0.5">
                    Assigned role:{' '}
                    <strong className="text-indigo-700">
                      {ROLE_DISPLAY_META[inv.role].label}
                    </strong>
                    {inv.department ? ` · ${inv.department}` : ''}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={isLoadingCompany}
                  onClick={() => void acceptInvite(inv)}
                  className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold shrink-0 cursor-pointer disabled:opacity-60"
                >
                  Accept &amp; Join
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Create Company Form (Shown for authorized bootstrap Admin) */}
      {user && isBootstrapAdmin && (!activeCompany || showCreateForm) && (
        <form
          onSubmit={handleCreateCompanySubmit}
          className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4 shadow-2xs"
        >
          <div className="border-b border-slate-100 pb-3">
            <h3 className="text-sm font-bold text-slate-900">
              {activeCompany ? 'Create Another Company Workspace' : 'Set Up Your Company Account'}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              You will be registered as the initial Company Admin and can immediately invite Recruiters and Interviewers.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Company Name</label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={120}
                value={companyNameInput}
                onChange={(e) => setCompanyNameInput(e.target.value)}
                placeholder="e.g. Acme Engineering"
                className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-50 text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Company Domain (optional)
              </label>
              <input
                type="text"
                maxLength={120}
                value={companyDomainInput}
                onChange={(e) => setCompanyDomainInput(e.target.value)}
                placeholder="e.g. acme.com"
                className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-50 text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Your Department</label>
              <input
                type="text"
                maxLength={100}
                value={creatorDepartmentInput}
                onChange={(e) => setCreatorDepartmentInput(e.target.value)}
                placeholder="e.g. People Ops / Engineering"
                className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-50 text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            {activeCompany && (
              <button
                type="button"
                onClick={() => setShowCreateForm(false)}
                className="px-3.5 py-2 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 rounded-xl text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
            )}
            <button
              type="submit"
              disabled={isLoadingCompany}
              className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-60"
            >
              {isLoadingCompany ? 'Creating Company...' : 'Create Company Account as Admin'}
            </button>
          </div>
        </form>
      )}

      {/* Active Company Profile & Switcher */}
      {isRealCompanyActive && activeCompany && activeMembership && (
        <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5 shadow-2xs">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-100 pb-4">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-base font-bold text-slate-900">{activeCompany.name}</h3>
                {activeCompany.domain && (
                  <>
                    <span className="text-slate-300" aria-hidden="true">·</span>
                    <span className="text-xs text-slate-500">{activeCompany.domain}</span>
                  </>
                )}
                <span className="text-slate-300" aria-hidden="true">·</span>
                <span className="text-xs font-semibold text-indigo-700">
                  Your Role: {ROLE_DISPLAY_META[activeMembership.role].label}
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                {members.length} team member{members.length === 1 ? '' : 's'} · Owner: {activeCompany.ownerEmail}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {companies.length > 1 && (
                <select
                  value={activeCompany.companyId}
                  onChange={(e) => void switchCompany(e.target.value)}
                  className="px-3 py-1.5 border border-slate-200 rounded-xl bg-slate-50 text-xs font-semibold text-slate-800 cursor-pointer"
                  aria-label="Switch Company Account"
                >
                  {companies.map((c) => (
                    <option key={c.companyId} value={c.companyId}>
                      {c.name}
                    </option>
                  ))}
                </select>
              )}
              {permissions.canManageCompany && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingCompanyName(activeCompany.name);
                    setEditingCompanyDomain(activeCompany.domain || '');
                    setIsEditingCompany((v) => !v);
                  }}
                  className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl text-xs font-semibold cursor-pointer"
                >
                  {isEditingCompany ? 'Close Edit' : 'Edit Company Info'}
                </button>
              )}
            </div>
          </div>

          {isEditingCompany && permissions.canManageCompany && (
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl grid grid-cols-1 md:grid-cols-3 gap-3 items-end text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Company Name</label>
                <input
                  type="text"
                  value={editingCompanyName}
                  onChange={(e) => setEditingCompanyName(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-slate-900"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Domain</label>
                <input
                  type="text"
                  value={editingCompanyDomain}
                  onChange={(e) => setEditingCompanyDomain(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-slate-900"
                />
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    await updateCompanyDetails({
                      name: editingCompanyName,
                      domain: editingCompanyDomain,
                    });
                    setIsEditingCompany(false);
                  }}
                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg font-semibold cursor-pointer"
                >
                  Save Changes
                </button>
              </div>
            </div>
          )}

          {/* Invite-Only Sign-In Security Policy */}
          <div className="p-4 bg-indigo-50/50 border border-indigo-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <Lock className="w-4 h-4 text-indigo-700 shrink-0 mt-0.5" />
              <div className="space-y-0.5 text-xs">
                <div className="font-semibold text-slate-900">
                  Invite-Only Sign-In:{' '}
                  <span className="text-indigo-700">
                    {activeCompany.inviteOnlySignIn === false ? 'Open Policy' : 'Enforced'}
                  </span>
                </div>
                <p className="text-slate-600">
                  Only team members invited below by email (verified Google Sign-In) or suspended-free active members can enter this company workspace.
                </p>
              </div>
            </div>
            {permissions.canManageCompany && (
              <span className="text-[11px] font-semibold text-emerald-700 shrink-0">
                Active on Sign-In Gate
              </span>
            )}
          </div>

          {/* Candidate Consent & Data Retention Limits */}
          <div className="p-5 bg-slate-50/70 border border-slate-200 rounded-xl space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <Clock className="w-4 h-4 text-indigo-700 shrink-0 mt-0.5" />
                <div className="space-y-1 text-xs">
                  <div className="font-semibold text-slate-900">
                    Candidate Consent &amp; Data Retention Limits:{' '}
                    <span className="text-indigo-700 tabular-nums">
                      {activeRetentionDays} days
                    </span>
                  </div>
                  <p className="text-slate-600">
                    Candidate profiles, resumes, and interview reports automatically expire after the company retention limit or immediately when consent is withdrawn.
                  </p>
                </div>
              </div>

              {permissions.canManageCompany && (
                <div className="flex flex-wrap items-center gap-3 shrink-0 text-xs">
                  <label className="flex items-center gap-2 font-medium text-slate-700">
                    <span>Retention Window:</span>
                    <select
                      aria-label="Candidate data retention limit in days"
                      value={activeRetentionDays}
                      onChange={async (e) => {
                        const nextDays = Number(e.target.value);
                        await updateCompanyDetails({ candidateRetentionDays: nextDays });
                        onAppendAudit?.(
                          activeMembership?.displayName || 'Admin',
                          `Updated candidate data retention limit to ${nextDays} days`,
                          activeCompany.name
                        );
                      }}
                      className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg font-semibold text-slate-900 cursor-pointer"
                    >
                      {RETENTION_DAY_PRESETS.map((days) => (
                        <option key={days} value={days}>
                          {days} days{days === 90 ? ' (Standard)' : ''}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="flex items-center gap-2 text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={autoDeleteEnabled}
                      onChange={async (e) => {
                        const nextVal = e.target.checked;
                        await updateCompanyDetails({ autoDeleteExpiredCandidates: nextVal });
                        onAppendAudit?.(
                          activeMembership?.displayName || 'Admin',
                          `${nextVal ? 'Enabled' : 'Paused'} automatic purge of expired candidate records`,
                          activeCompany.name
                        );
                      }}
                    />
                    <span>Auto-purge expired</span>
                  </label>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-200/80 text-xs">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-slate-600 tabular-nums">
                <span>
                  Active Records: <strong className="text-slate-900">{candidates.length}</strong>
                </span>
                <span>
                  Withdrawn Consent:{' '}
                  <strong className={retentionStats.withdrawn > 0 ? 'text-rose-700' : 'text-slate-900'}>
                    {retentionStats.withdrawn}
                  </strong>
                </span>
                <span>
                  Expiring &le;7d:{' '}
                  <strong className={retentionStats.expiringSoon > 0 ? 'text-amber-700' : 'text-slate-900'}>
                    {retentionStats.expiringSoon}
                  </strong>
                </span>
                <span>
                  Expired:{' '}
                  <strong className={retentionStats.expired > 0 ? 'text-rose-700' : 'text-slate-900'}>
                    {retentionStats.expired}
                  </strong>
                </span>
              </div>

              {permissions.canManageCandidates && onPurgeExpiredCandidates && (
                <div className="flex items-center gap-2">
                  {!confirmingPurge ? (
                    <button
                      type="button"
                      disabled={retentionStats.purgeable === 0 || isPurgingExpired}
                      onClick={() => setConfirmingPurge(true)}
                      className="px-3 py-1.5 bg-white hover:bg-rose-50 disabled:hover:bg-white border border-rose-200 text-rose-700 disabled:text-slate-400 disabled:border-slate-200 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span className="tabular-nums">
                        Purge Expired &amp; Withdrawn ({retentionStats.purgeable})
                      </span>
                    </button>
                  ) : (
                    <div className="flex items-center gap-2 bg-rose-50 border border-rose-200 px-3 py-1.5 rounded-lg">
                      <span className="text-rose-900 font-medium tabular-nums">
                        Delete {retentionStats.purgeable} record(s)?
                      </span>
                      <button
                        type="button"
                        onClick={() => setConfirmingPurge(false)}
                        className="px-2 py-0.5 bg-white border border-rose-200 rounded text-slate-700 cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={isPurgingExpired}
                        onClick={async () => {
                          setIsPurgingExpired(true);
                          try {
                            const count = await onPurgeExpiredCandidates();
                            setPurgeNotice(
                              count > 0
                                ? `Permanently deleted ${count} expired or consent-withdrawn candidate record(s).`
                                : 'No expired or consent-withdrawn records required deletion.'
                            );
                          } finally {
                            setIsPurgingExpired(false);
                            setConfirmingPurge(false);
                          }
                        }}
                        className="px-2.5 py-0.5 bg-rose-600 hover:bg-rose-700 text-white rounded font-semibold cursor-pointer"
                      >
                        {isPurgingExpired ? 'Deleting...' : 'Confirm Purge'}
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>

            {purgeNotice && (
              <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-900 flex items-center justify-between gap-2">
                <span>{purgeNotice}</span>
                <button
                  type="button"
                  onClick={() => setPurgeNotice(null)}
                  className="font-semibold text-emerald-800 cursor-pointer"
                >
                  Dismiss
                </button>
              </div>
            )}
          </div>

          {/* Invite Team Member Form (Admin Only) */}
          {permissions.canManageTeamRoles ? (
            <form
              onSubmit={handleInviteSubmit}
              className="p-5 bg-slate-50/80 border border-slate-200 rounded-xl space-y-4"
            >
              <div className="flex items-center gap-2">
                <UserPlus className="w-4 h-4 text-indigo-700" />
                <h4 className="text-sm font-semibold text-slate-900">
                  Invite Team Member by Role
                </h4>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Work Email</label>
                  <input
                    type="email"
                    required
                    value={inviteEmail}
                    onChange={(e) => setInviteEmail(e.target.value)}
                    placeholder="teammate@company.com"
                    className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-slate-900"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Full Name</label>
                  <input
                    type="text"
                    value={inviteName}
                    onChange={(e) => setInviteName(e.target.value)}
                    placeholder="Optional name"
                    className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-slate-900"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Assigned Role</label>
                  <select
                    value={inviteRole}
                    onChange={(e) => setInviteRole(e.target.value as CompanyRole)}
                    className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-slate-900 font-medium cursor-pointer"
                  >
                    <option value="admin">Admin (Full governance)</option>
                    <option value="recruiter">Recruiter (Pipeline &amp; Outreach)</option>
                    <option value="interviewer">Interviewer (Interviews &amp; Scorecards)</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Department</label>
                  <input
                    type="text"
                    value={inviteDepartment}
                    onChange={(e) => setInviteDepartment(e.target.value)}
                    placeholder="e.g. Engineering"
                    className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-slate-900"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="flex items-center gap-2 text-[11px] font-medium text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={sendInviteOnCreate}
                    onChange={(e) => setSendInviteOnCreate(e.target.checked)}
                    className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                  />
                  <span>
                    Send invite link directly via my Gmail on create
                    {gmailAccessToken ? ' (Gmail connected)' : ' (will prompt Gmail sign-in)'}
                    {isPrivateDevPreview ? ' · uses shared app URL' : ''}
                  </span>
                </label>
                <button
                  type="submit"
                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>{sendInviteOnCreate ? 'Create & Send Invite' : 'Create Invite & Link'}</span>
                </button>
              </div>

              {inviteEmailError && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-900 flex items-start justify-between gap-2">
                  <span>{inviteEmailError}</span>
                  <button
                    type="button"
                    onClick={() => setInviteEmailError(null)}
                    className="font-semibold text-rose-800 hover:text-rose-950 shrink-0 cursor-pointer"
                  >
                    Dismiss
                  </button>
                </div>
              )}

              {inviteFeedback && (
                <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-900 space-y-2.5">
                  <div className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                    <span>{inviteFeedback}</span>
                  </div>
                  {lastCreatedInvite && (
                    <div className="space-y-2 pt-1">
                      <code className="block w-full px-2.5 py-1.5 bg-white border border-emerald-200 rounded text-[11px] text-slate-800 break-all">
                        {lastCreatedInvite.joinUrl}
                      </code>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={sendingInviteId === lastCreatedInvite.inviteId}
                          onClick={() =>
                            void handleSendInviteViaGmail(
                              lastCreatedInvite.email,
                              lastCreatedInvite.role,
                              lastCreatedInvite.inviteId,
                              lastCreatedInvite.name
                            )
                          }
                          className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white rounded-lg text-[11px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          {sendingInviteId === lastCreatedInvite.inviteId ? (
                            <>
                              <Loader2 className="w-3 h-3 animate-spin" />
                              <span>Sending...</span>
                            </>
                          ) : sentInviteIds[lastCreatedInvite.inviteId] ? (
                            <>
                              <Check className="w-3 h-3" />
                              <span>Sent via Gmail ({sentInviteIds[lastCreatedInvite.inviteId]})</span>
                            </>
                          ) : (
                            <>
                              <Send className="w-3 h-3" />
                              <span>Send via Gmail</span>
                            </>
                          )}
                        </button>
                        <a
                          href={buildGmailComposeUrl(
                            lastCreatedInvite.email,
                            lastCreatedInvite.role,
                            lastCreatedInvite.inviteId,
                            lastCreatedInvite.name
                          )}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-3 py-1.5 bg-white hover:bg-slate-50 border border-emerald-300 text-emerald-900 rounded-lg text-[11px] font-semibold flex items-center justify-center gap-1.5"
                        >
                          <ExternalLink className="w-3 h-3" />
                          <span>Open in Gmail</span>
                        </a>
                        <button
                          type="button"
                          onClick={() =>
                            handleCopyInviteInstructions(
                              lastCreatedInvite.email,
                              lastCreatedInvite.role,
                              lastCreatedInvite.inviteId
                            )
                          }
                          className="px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg text-[11px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          {copiedInviteId === lastCreatedInvite.inviteId ? (
                            <>
                              <Check className="w-3 h-3" />
                              <span>Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3 h-3" />
                              <span>Copy Invite Link</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </form>
          ) : (
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-600 flex items-center gap-2.5">
              <Shield className="w-4 h-4 text-slate-500 shrink-0" />
              <span>
                Team invitations and role changes are restricted to Company Admins. You are viewing the company directory as{' '}
                <strong>{ROLE_DISPLAY_META[effectiveRole].label}</strong>.
              </span>
            </div>
          )}

          {/* Team Members Roster Table */}
          <div className="border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-slate-700" />
                <h4 className="text-sm font-semibold text-slate-900">
                  Team Members &amp; Role Assignments
                </h4>
              </div>
              <span className="text-xs text-slate-500 tabular-nums">
                {members.length} member{members.length === 1 ? '' : 's'}
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50/70 border-b border-slate-200 text-slate-600">
                    <th className="p-3.5 font-semibold">Member</th>
                    <th className="p-3.5 font-semibold">Department</th>
                    <th className="p-3.5 font-semibold">Role</th>
                    <th className="p-3.5 font-semibold">Status</th>
                    <th className="p-3.5 font-semibold">Assigned Candidates</th>
                    {permissions.canManageTeamRoles && (
                      <th className="p-3.5 font-semibold text-right">Actions</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {members.map((member) => {
                    const isSelf = member.uid === user?.uid;
                    const assignedIds = member.assignedCandidateIds || [];
                    const isAssignOpen = assigningMemberUid === member.uid;

                    return (
                      <React.Fragment key={member.uid}>
                        <tr className="hover:bg-slate-50/60">
                          <td className="p-3.5">
                            <div className="font-semibold text-slate-900">
                              {member.displayName}
                              {isSelf && (
                                <span className="ml-1.5 text-[11px] font-medium text-indigo-700">
                                  (You)
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-500">{member.email}</div>
                          </td>
                          <td className="p-3.5 text-slate-700">
                            {member.department || 'General'}
                          </td>
                          <td className="p-3.5">
                            {permissions.canManageTeamRoles ? (
                              <select
                                value={member.role}
                                onChange={(e) =>
                                  void changeMemberRole(member.uid, e.target.value as CompanyRole)
                                }
                                className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-semibold text-slate-800 cursor-pointer"
                              >
                                <option value="admin">Admin</option>
                                <option value="recruiter">Recruiter</option>
                                <option value="interviewer">Interviewer</option>
                              </select>
                            ) : (
                              <span
                                className={`inline-block px-2.5 py-1 rounded-md border text-[11px] font-semibold ${
                                  ROLE_DISPLAY_META[member.role].badgeTone
                                }`}
                              >
                                {ROLE_DISPLAY_META[member.role].label}
                              </span>
                            )}
                          </td>
                          <td className="p-3.5">
                            {permissions.canManageTeamRoles && !isSelf ? (
                              <select
                                value={member.status}
                                onChange={(e) =>
                                  void changeMemberStatus(
                                    member.uid,
                                    e.target.value as 'active' | 'suspended'
                                  )
                                }
                                className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-700 cursor-pointer"
                              >
                                <option value="active">Active</option>
                                <option value="suspended">Suspended</option>
                              </select>
                            ) : (
                              <span
                                className={`font-semibold text-[11px] ${
                                  member.status === 'active'
                                    ? 'text-emerald-700'
                                    : 'text-rose-700'
                                }`}
                              >
                                {member.status === 'active' ? 'Active' : 'Suspended'}
                              </span>
                            )}
                          </td>
                          <td className="p-3.5">
                            <div className="flex items-center gap-2">
                              <span className="tabular-nums text-slate-700">
                                {assignedIds.length === 0
                                  ? member.role === 'interviewer'
                                    ? 'All pipeline'
                                    : 'Full access'
                                  : `${assignedIds.length} assigned`}
                              </span>
                              {permissions.canManageTeamRoles && candidates.length > 0 && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setAssigningMemberUid(isAssignOpen ? null : member.uid)
                                  }
                                  className="text-[11px] font-semibold text-indigo-700 hover:text-indigo-900 cursor-pointer"
                                >
                                  {isAssignOpen ? 'Done' : 'Assign'}
                                </button>
                              )}
                            </div>
                          </td>
                          {permissions.canManageTeamRoles && (
                            <td className="p-3.5 text-right">
                              {!isSelf && (
                                <button
                                  type="button"
                                  onClick={() => void removeMember(member.uid)}
                                  className="p-1.5 text-slate-400 hover:text-rose-700 rounded-lg cursor-pointer"
                                  title="Remove member from company"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </td>
                          )}
                        </tr>

                        {isAssignOpen && permissions.canManageTeamRoles && (
                          <tr>
                            <td colSpan={6} className="p-3.5 bg-slate-50 border-t border-slate-100">
                              <div className="text-[11px] font-semibold text-slate-700 mb-2">
                                Select candidates assigned to {member.displayName} (leave unchecked for full pipeline view):
                              </div>
                              <div className="flex flex-wrap gap-2">
                                {candidates.map((cand) => {
                                  const checked = assignedIds.includes(cand.candidate_id);
                                  return (
                                    <button
                                      key={cand.candidate_id}
                                      type="button"
                                      onClick={() =>
                                        void handleToggleCandidateAssignment(
                                          member.uid,
                                          assignedIds,
                                          cand.candidate_id
                                        )
                                      }
                                      className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-medium flex items-center gap-1.5 cursor-pointer ${
                                        checked
                                          ? 'bg-indigo-600 border-indigo-600 text-white'
                                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                                      }`}
                                    >
                                      {checked && <Check className="w-3 h-3" />}
                                      <span>{cand.name}</span>
                                    </button>
                                  );
                                })}
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Pending / Past Invitations (Admin Only) */}
          {permissions.canManageTeamRoles && invites.length > 0 && (
            <div className="border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                <h4 className="text-sm font-semibold text-slate-900">
                  Team Invitations Log
                </h4>
                <span className="text-xs text-slate-500 tabular-nums">
                  {invites.filter((i) => i.status === 'pending').length} pending
                </span>
              </div>
              {inviteEmailError && (
                <div className="px-4 py-2.5 bg-rose-50 border-b border-rose-200 text-xs text-rose-900 flex items-center justify-between gap-2">
                  <span>{inviteEmailError}</span>
                  <button
                    type="button"
                    onClick={() => setInviteEmailError(null)}
                    className="font-semibold text-rose-800 hover:text-rose-950 shrink-0 cursor-pointer"
                  >
                    Dismiss
                  </button>
                </div>
              )}
              <div className="divide-y divide-slate-100">
                {invites.map((inv) => (
                  <div
                    key={inv.inviteId}
                    className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <span className="font-semibold text-slate-900">{inv.invitedEmail}</span>
                      <span className="text-slate-400 mx-1.5">·</span>
                      <span className="font-medium text-indigo-700">
                        {ROLE_DISPLAY_META[inv.role].label}
                      </span>
                      <span className="text-slate-400 mx-1.5">·</span>
                      <span
                        className={`font-semibold ${
                          inv.status === 'accepted'
                            ? 'text-emerald-700'
                            : inv.status === 'pending'
                              ? 'text-amber-700'
                              : 'text-slate-500'
                        }`}
                      >
                        {inv.status === 'accepted'
                          ? 'Joined'
                          : inv.status === 'pending'
                            ? 'Pending acceptance'
                            : 'Revoked'}
                      </span>
                    </div>

                    {inv.status === 'pending' && (
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={sendingInviteId === inv.inviteId}
                          onClick={() =>
                            void handleSendInviteViaGmail(
                              inv.invitedEmail,
                              inv.role,
                              inv.inviteId,
                              inv.invitedName
                            )
                          }
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-60 ${
                            sentInviteIds[inv.inviteId]
                              ? 'bg-emerald-50 border border-emerald-200 text-emerald-800'
                              : 'bg-indigo-600 hover:bg-indigo-700 text-white'
                          }`}
                        >
                          {sendingInviteId === inv.inviteId ? (
                            <>
                              <Loader2 className="w-3 h-3 animate-spin" />
                              <span>Sending...</span>
                            </>
                          ) : sentInviteIds[inv.inviteId] ? (
                            <>
                              <Check className="w-3 h-3" />
                              <span>Sent ({sentInviteIds[inv.inviteId]})</span>
                            </>
                          ) : (
                            <>
                              <Send className="w-3 h-3" />
                              <span>Send via Gmail</span>
                            </>
                          )}
                        </button>
                        <a
                          href={buildGmailComposeUrl(
                            inv.invitedEmail,
                            inv.role,
                            inv.inviteId,
                            inv.invitedName
                          )}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-2.5 py-1 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg text-[11px] font-semibold text-slate-700 flex items-center gap-1"
                        >
                          <ExternalLink className="w-3 h-3" />
                          <span>Open Gmail</span>
                        </a>
                        <button
                          type="button"
                          onClick={() =>
                            handleCopyInviteInstructions(inv.invitedEmail, inv.role, inv.inviteId)
                          }
                          className="px-2.5 py-1 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg text-[11px] font-semibold text-slate-700 flex items-center gap-1 cursor-pointer"
                        >
                          {copiedInviteId === inv.inviteId ? (
                            <>
                              <Check className="w-3 h-3 text-emerald-600" />
                              <span>Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3 h-3" />
                              <span>Copy Join Link</span>
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => void revokeInvite(inv.inviteId)}
                          className="px-2.5 py-1 bg-white hover:bg-rose-50 border border-slate-200 rounded-lg text-[11px] font-semibold text-rose-700 cursor-pointer"
                        >
                          Revoke
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Company Firestore Audit Log Snapshot */}
          {companyAuditLogs.length > 0 && (
            <div className="border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                <h4 className="text-sm font-semibold text-slate-900">
                  Recent Company Activity Log
                </h4>
                <span className="text-xs text-slate-500 tabular-nums">
                  Latest {Math.min(10, companyAuditLogs.length)} events
                </span>
              </div>
              <div className="divide-y divide-slate-100 max-h-56 overflow-y-auto">
                {companyAuditLogs.slice(0, 10).map((log) => (
                  <div
                    key={log.logId}
                    className="px-4 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2"
                  >
                    <div className="text-slate-700">
                      <span className="font-semibold text-slate-900">{log.actorName}</span>{' '}
                      <span className="text-slate-500">({ROLE_DISPLAY_META[log.actorRole].label})</span>{' '}
                      — {log.action}
                    </div>
                    <span className="text-[11px] text-slate-400 tabular-nums">
                      {log.timestampLabel}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Usage Limits & Company Billing */}
      <CompanyBillingPanel
        candidatesCount={candidates.length}
        activePublicLinksCount={activePublicLinksCount}
        onAppendAudit={onAppendAudit}
      />

      {/* Reliable Database Storage & Backups */}
      {onCreateBackup && onRestoreBackup && onDeleteBackup && onVerifyStorageIntegrity && (
        <DatabaseStorageBackupPanel
          candidatesCount={candidates.length}
          scheduledInterviewsCount={scheduledInterviewsCount}
          outreachDraftsCount={outreachDraftsCount}
          storageSyncStatus={storageSyncStatus}
          backups={backups}
          isLoadingBackups={isLoadingBackups}
          isCreatingBackup={isCreatingBackup}
          isRestoringBackup={isRestoringBackup}
          latestIntegrityReport={latestIntegrityReport}
          onCreateBackup={onCreateBackup}
          onRestoreBackup={onRestoreBackup}
          onDeleteBackup={onDeleteBackup}
          onVerifyStorageIntegrity={onVerifyStorageIntegrity}
        />
      )}

      {/* Server-Side Audit Log */}
      <ServerAuditLogPanel refreshNonce={serverAuditRefreshNonce} />

      {/* Clear 3-Role Permission Guide */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-2xs">
        <div className="px-6 py-4 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <UserCheck className="w-4 h-4 text-indigo-700" />
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Company Role Permissions Matrix
              </h3>
              <p className="text-xs text-slate-500">
                Clear separation of duties across Admin, Recruiter, and Interviewer accounts.
              </p>
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50/70 border-b border-slate-200 text-slate-700">
                <th className="p-3.5 font-semibold">Capability / Area</th>
                <th className="p-3.5 font-semibold">Admin</th>
                <th className="p-3.5 font-semibold">Recruiter</th>
                <th className="p-3.5 font-semibold">Interviewer</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {PERMISSION_MATRIX.map((row) => (
                <tr key={row.feature} className="hover:bg-slate-50/50">
                  <td className="p-3.5 font-medium text-slate-900">{row.feature}</td>
                  <td className="p-3.5 text-emerald-800 font-medium">{row.admin}</td>
                  <td className="p-3.5 text-slate-700">{row.recruiter}</td>
                  <td className="p-3.5 text-slate-600">{row.interviewer}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
