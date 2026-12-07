export type CompanyRole = 'admin' | 'recruiter' | 'interviewer';
export type CompanyMemberStatus = 'active' | 'suspended';
export type CompanyInviteStatus = 'pending' | 'accepted' | 'revoked';

export const BOOTSTRAP_ADMIN_EMAIL = 'aabhiinavv30@gmail.com';

export function isBootstrapAdminEmail(email?: string | null): boolean {
  return Boolean(email && email.trim().toLowerCase() === BOOTSTRAP_ADMIN_EMAIL);
}

export const DEFAULT_RETENTION_DAYS = 90;
export const RETENTION_DAY_PRESETS = [30, 60, 90, 180, 365] as const;

export function computeRetentionExpiryIso(
  baseIsoOrDate: string | Date | undefined,
  retentionDays: number = DEFAULT_RETENTION_DAYS
): string {
  const safeDays = Math.max(7, Math.min(365, Math.round(retentionDays || DEFAULT_RETENTION_DAYS)));
  const start = baseIsoOrDate ? new Date(baseIsoOrDate) : new Date();
  const validStart = Number.isNaN(start.getTime()) ? new Date() : start;
  const expiry = new Date(validStart.getTime() + safeDays * 24 * 60 * 60 * 1000);
  return expiry.toISOString();
}

export function getDaysUntilRetentionExpiry(expiresAtIso?: string | null): number | null {
  if (!expiresAtIso) return null;
  const ms = new Date(expiresAtIso).getTime();
  if (Number.isNaN(ms)) return null;
  return Math.ceil((ms - Date.now()) / (24 * 60 * 60 * 1000));
}

export interface CompanyWorkspace {
  companyId: string;
  name: string;
  domain?: string;
  ownerUid: string;
  ownerEmail: string;
  activeJobTitle?: string;
  briefStatus?: string;
  briefSummary?: Record<string, unknown> | null;
  inviteOnlySignIn?: boolean;
  candidateRetentionDays?: number;
  autoDeleteExpiredCandidates?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface CompanyMember {
  uid: string;
  companyId: string;
  email: string;
  displayName: string;
  role: CompanyRole;
  status: CompanyMemberStatus;
  department?: string;
  assignedCandidateIds?: string[];
  invitedByUid?: string;
  claimInviteId?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface CompanyInvite {
  inviteId: string;
  companyId: string;
  companyName: string;
  invitedEmail: string;
  invitedName?: string;
  role: CompanyRole;
  department?: string;
  status: CompanyInviteStatus;
  invitedByUid: string;
  acceptedByUid?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface CompanyAuditEntry {
  logId: string;
  companyId: string;
  actorUid: string;
  actorName: string;
  actorRole: CompanyRole;
  action: string;
  subject: string;
  timestampLabel: string;
  createdAt?: string;
}

export interface RolePermissions {
  role: CompanyRole;
  label: string;
  description: string;
  canManageCompany: boolean;
  canManageTeamRoles: boolean;
  canEditHiringBrief: boolean;
  canManageCandidates: boolean;
  canSendOutreach: boolean;
  canScheduleInterviews: boolean;
  canConductInterview: boolean;
  canSubmitScorecard: boolean;
  canViewOrchestraAdmin: boolean;
  canResetDemoData: boolean;
}

export const ROLE_DISPLAY_META: Record<
  CompanyRole,
  {
    label: string;
    shortDescription: string;
    badgeTone: string;
    capabilities: string[];
  }
> = {
  admin: {
    label: 'Admin',
    shortDescription: 'Full company governance, member roles, hiring pipeline, and agent controls.',
    badgeTone: 'text-indigo-800 bg-indigo-50 border-indigo-200',
    capabilities: [
      'Create and configure company workspace & team roster',
      'Invite members and assign Admin, Recruiter, or Interviewer roles',
      'Assign candidates to interviewers & approve job briefs',
      'Full pipeline, scheduling, outreach, interview, and Agent Orchestra access',
    ],
  },
  recruiter: {
    label: 'Recruiter',
    shortDescription: 'Runs sourcing, job briefs, candidate shortlisting, scheduling, and outreach.',
    badgeTone: 'text-emerald-800 bg-emerald-50 border-emerald-200',
    capabilities: [
      'Create & approve job briefs, rubrics, and upload/screen resumes',
      'Advance, hold, or reject candidates across hiring stages',
      'Schedule Google Calendar & Google Meet interviews and send Gmail outreach',
      'Compare candidates side-by-side and review interviewer scorecards',
    ],
  },
  interviewer: {
    label: 'Interviewer',
    shortDescription: 'Conducts assigned interviews, live coding evaluations, and candidate scorecards.',
    badgeTone: 'text-amber-800 bg-amber-50 border-amber-200',
    capabilities: [
      'Review assigned candidate dossiers and interview prep materials',
      'Run AI Online Interview Room & Live Coding Sandbox evaluations',
      'Submit structured interview notes, feedback, and comparison reviews',
      'Cannot alter team roles, send bulk outreach, or change final hiring stages',
    ],
  },
};

export function getRolePermissions(role: CompanyRole): RolePermissions {
  if (role === 'admin') {
    return {
      role: 'admin',
      label: ROLE_DISPLAY_META.admin.label,
      description: ROLE_DISPLAY_META.admin.shortDescription,
      canManageCompany: true,
      canManageTeamRoles: true,
      canEditHiringBrief: true,
      canManageCandidates: true,
      canSendOutreach: true,
      canScheduleInterviews: true,
      canConductInterview: true,
      canSubmitScorecard: true,
      canViewOrchestraAdmin: true,
      canResetDemoData: true,
    };
  }
  if (role === 'recruiter') {
    return {
      role: 'recruiter',
      label: ROLE_DISPLAY_META.recruiter.label,
      description: ROLE_DISPLAY_META.recruiter.shortDescription,
      canManageCompany: false,
      canManageTeamRoles: false,
      canEditHiringBrief: true,
      canManageCandidates: true,
      canSendOutreach: true,
      canScheduleInterviews: true,
      canConductInterview: true,
      canSubmitScorecard: true,
      canViewOrchestraAdmin: false,
      canResetDemoData: false,
    };
  }
  return {
    role: 'interviewer',
    label: ROLE_DISPLAY_META.interviewer.label,
    description: ROLE_DISPLAY_META.interviewer.shortDescription,
    canManageCompany: false,
    canManageTeamRoles: false,
    canEditHiringBrief: false,
    canManageCandidates: false,
    canSendOutreach: false,
    canScheduleInterviews: false,
    canConductInterview: true,
    canSubmitScorecard: true,
    canViewOrchestraAdmin: false,
    canResetDemoData: false,
  };
}
