export type CompanyRole = 'admin' | 'recruiter' | 'interviewer';
export type CompanyMemberStatus = 'active' | 'suspended';
export type CompanyInviteStatus = 'pending' | 'accepted' | 'revoked';

export const BOOTSTRAP_ADMIN_EMAIL = 'aabhiinavv30@gmail.com';

export function isBootstrapAdminEmail(email?: string | null): boolean {
  return Boolean(email && email.trim().toLowerCase() === BOOTSTRAP_ADMIN_EMAIL);
}

export const DEFAULT_RETENTION_DAYS = 90;
export const RETENTION_DAY_PRESETS = [30, 60, 90, 180, 365] as const;
export const DEFAULT_BACKUP_RETENTION_COUNT = 15;
export const BACKUP_RETENTION_PRESETS = [5, 10, 15, 30, 50] as const;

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
  autoBackupEnabled?: boolean;
  backupRetentionCount?: number;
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

export type CompanyPlanTier = 'starter' | 'growth' | 'enterprise';
export type CompanyBillingCycle = 'monthly' | 'annual';
export type CompanySubscriptionStatus = 'active' | 'trialing' | 'past_due' | 'canceled';
export type CompanyInvoiceStatus = 'paid' | 'open' | 'void';
export type QuotaResourceKey =
  | 'seats'
  | 'candidates'
  | 'screenings'
  | 'interviews'
  | 'publicLinks';

export interface CompanyPlanDefinition {
  tier: CompanyPlanTier;
  name: string;
  audience: string;
  description: string;
  monthlyPriceUsd: number;
  annualMonthlyEquivalentUsd: number;
  seatLimit: number;
  candidateLimit: number;
  monthlyScreeningsLimit: number;
  monthlyInterviewsLimit: number;
  publicLinksLimit: number;
  highlights: string[];
}

export const COMPANY_PLAN_CATALOG: Record<CompanyPlanTier, CompanyPlanDefinition> = {
  starter: {
    tier: 'starter',
    name: 'Starter',
    audience: 'For early-stage teams',
    description: 'Essential AI screening, structured interviews, and invite-only role access.',
    monthlyPriceUsd: 0,
    annualMonthlyEquivalentUsd: 0,
    seatLimit: 3,
    candidateLimit: 25,
    monthlyScreeningsLimit: 50,
    monthlyInterviewsLimit: 15,
    publicLinksLimit: 2,
    highlights: [
      'Up to 3 team seats (Admin, Recruiter, Interviewer)',
      '25 active candidate profiles & 50 AI screenings/mo',
      '15 AI interviews/mo & 2 public job apply links',
      'Consent tracking & automated retention limits',
    ],
  },
  growth: {
    tier: 'growth',
    name: 'Growth',
    audience: 'For scaling hiring teams',
    description: 'High-volume bulk resume shortlisting, Google Calendar/Meet sync, and collaborative scorecards.',
    monthlyPriceUsd: 149,
    annualMonthlyEquivalentUsd: 119,
    seatLimit: 15,
    candidateLimit: 250,
    monthlyScreeningsLimit: 500,
    monthlyInterviewsLimit: 150,
    publicLinksLimit: 15,
    highlights: [
      'Up to 15 team seats across hiring panels',
      '250 active candidate profiles & 500 AI screenings/mo',
      '150 AI interviews/mo & 15 public job apply links',
      'Bulk ZIP resume intake & Google Workspace integration',
    ],
  },
  enterprise: {
    tier: 'enterprise',
    name: 'Enterprise',
    audience: 'For high-volume organizations',
    description: 'Multi-department orchestration, high concurrency quotas, and priority billing support.',
    monthlyPriceUsd: 499,
    annualMonthlyEquivalentUsd: 399,
    seatLimit: 100,
    candidateLimit: 2500,
    monthlyScreeningsLimit: 5000,
    monthlyInterviewsLimit: 1500,
    publicLinksLimit: 100,
    highlights: [
      'Up to 100 team seats with role-tiered access',
      '2,500 active candidate profiles & 5,000 AI screenings/mo',
      '1,500 AI interviews/mo & 100 public job apply links',
      'Custom PO / Net-30 invoicing & dedicated audit trails',
    ],
  },
};

export interface CompanyBillingSubscription {
  companyId: string;
  planTier: CompanyPlanTier;
  billingCycle: CompanyBillingCycle;
  subscriptionStatus: CompanySubscriptionStatus;
  billingEmail: string;
  paymentMethodLabel: string;
  taxIdOrPoNumber?: string;
  seatLimit: number;
  candidateLimit: number;
  monthlyScreeningsLimit: number;
  monthlyInterviewsLimit: number;
  publicLinksLimit: number;
  monthlyPriceUsd: number;
  currentPeriodStart: string;
  currentPeriodEnd: string;
  updatedByUid: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface CompanyUsagePeriod {
  periodKey: string;
  companyId: string;
  resumesScreened: number;
  bulkBatchesRun: number;
  aiInterviewsConducted: number;
  publicApplicationsReceived: number;
  emailsDispatched: number;
  lastActivityAt?: string;
  updatedByUid: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface CompanyInvoice {
  invoiceId: string;
  companyId: string;
  invoiceNumber: string;
  periodLabel: string;
  planTier: CompanyPlanTier;
  billingCycle: CompanyBillingCycle;
  amountUsd: number;
  status: CompanyInvoiceStatus;
  description: string;
  issuedAt: string;
  createdByUid: string;
  createdAt?: string;
}

export interface QuotaCheckResult {
  allowed: boolean;
  resource: QuotaResourceKey;
  used: number;
  limit: number;
  remaining: number;
  requested: number;
  planTier: CompanyPlanTier;
  reason?: string;
}

export function getCurrentUsagePeriodKey(date: Date = new Date()): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

export function getDefaultBillingPeriodWindow(
  cycle: CompanyBillingCycle = 'monthly',
  now: Date = new Date()
): { currentPeriodStart: string; currentPeriodEnd: string } {
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const end =
    cycle === 'annual'
      ? new Date(Date.UTC(now.getUTCFullYear() + 1, now.getUTCMonth(), 1))
      : new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
  return {
    currentPeriodStart: start.toISOString().slice(0, 10),
    currentPeriodEnd: end.toISOString().slice(0, 10),
  };
}

export type BackupTriggerType = 'manual' | 'scheduled' | 'pre_restore';
export type BackupStorageEngine = 'firestore' | 'local_archive';

export interface CompanyBackupCounts {
  candidates: number;
  interviews: number;
  outreachDrafts: number;
}

export interface CompanyBackupSnapshotPayload {
  schemaVersion: '1.0';
  capturedAt: string;
  companyName: string;
  brief: Record<string, unknown> | null;
  cutoffScore: number;
  candidates: Array<Record<string, unknown>>;
  scheduledInterviews: Array<Record<string, unknown>>;
  outreachQueue: Array<Record<string, unknown>>;
  retentionDays?: number;
  autoDeleteExpiredCandidates?: boolean;
}

export interface CompanyDatabaseBackupRecord {
  backupId: string;
  companyId: string;
  label: string;
  triggerType: BackupTriggerType;
  storageEngine: BackupStorageEngine;
  checksumSha256: string;
  approxBytes: number;
  counts: CompanyBackupCounts;
  createdByUid: string;
  createdByName: string;
  createdByRole: CompanyRole;
  snapshot: CompanyBackupSnapshotPayload;
  createdAt?: string;
}

export interface CompanyWorkspaceStateRecord {
  companyId: string;
  brief: Record<string, unknown> | null;
  cutoffScore: number;
  outreachQueue: Array<Record<string, unknown>>;
  candidateCount: number;
  interviewCount: number;
  outreachCount: number;
  storageRevision: number;
  lastSyncedAt: string;
  updatedByUid: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface RolePermissions {
  role: CompanyRole;
  label: string;
  description: string;
  canManageCompany: boolean;
  canManageBilling: boolean;
  canManageTeamRoles: boolean;
  canManageBackups: boolean;
  canRestoreBackups: boolean;
  canDeleteBackups: boolean;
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
    shortDescription: 'Full company governance, billing & plan limits, member roles, and hiring pipeline controls.',
    badgeTone: 'text-indigo-800 bg-indigo-50 border-indigo-200',
    capabilities: [
      'Manage company subscription plan, usage limits, and billing invoices',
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
      'Cannot alter team roles, billing plans, send bulk outreach, or change final hiring stages',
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
      canManageBilling: true,
      canManageTeamRoles: true,
      canManageBackups: true,
      canRestoreBackups: true,
      canDeleteBackups: true,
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
      canManageBilling: false,
      canManageTeamRoles: false,
      canManageBackups: true,
      canRestoreBackups: false,
      canDeleteBackups: false,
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
    canManageBilling: false,
    canManageTeamRoles: false,
    canManageBackups: false,
    canRestoreBackups: false,
    canDeleteBackups: false,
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
