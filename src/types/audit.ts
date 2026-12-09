export type AuditSeverity = 'info' | 'warning' | 'critical';

export type AuditCategory =
  | 'auth_access'
  | 'hiring_brief'
  | 'candidate_pipeline'
  | 'interview_room'
  | 'outreach_comms'
  | 'company_governance'
  | 'billing_quota'
  | 'privacy_retention'
  | 'database_backup'
  | 'system_ai';

export type AuditSource = 'client_action' | 'server_route';

export type AuditActorRole = 'admin' | 'recruiter' | 'interviewer' | 'system' | 'candidate';

export interface ServerAuditLogEntry {
  entryId: string;
  sequence: number;
  companyId: string;
  serverTimestamp: string;
  actorUid: string;
  actorEmail: string;
  actorName: string;
  actorRole: AuditActorRole;
  category: AuditCategory;
  severity: AuditSeverity;
  source: AuditSource;
  action: string;
  subject: string;
  httpMethod?: string;
  endpoint?: string;
  ipAddress?: string;
  userAgent?: string;
  metadata?: Record<string, unknown>;
  previousHash: string;
  entryHash: string;
}

export interface ServerAuditChainIntegrityReport {
  valid: boolean;
  companyId: string;
  totalEntries: number;
  verifiedEntries: number;
  brokenAtSequence: number | null;
  brokenReason: string | null;
  genesisHash: string | null;
  headHash: string | null;
  latestSequence: number;
  firstTimestamp: string | null;
  latestTimestamp: string | null;
  checkedAt: string;
}

export interface ServerAuditQueryResponse {
  companyId: string;
  entries: ServerAuditLogEntry[];
  totalMatched: number;
  totalInLedger: number;
  categoryCounts: Record<string, number>;
  severityCounts: Record<AuditSeverity, number>;
  integrity: ServerAuditChainIntegrityReport;
}

export const AUDIT_CATEGORY_META: Record<
  AuditCategory,
  { label: string }
> = {
  auth_access: { label: 'Auth & Access' },
  hiring_brief: { label: 'Hiring Brief & JD' },
  candidate_pipeline: { label: 'Candidate Pipeline' },
  interview_room: { label: 'Interview & Sandbox' },
  outreach_comms: { label: 'Outreach & Calendar' },
  company_governance: { label: 'Team Governance' },
  billing_quota: { label: 'Billing & Quotas' },
  privacy_retention: { label: 'Consent & Privacy' },
  database_backup: { label: 'Database & Backups' },
  system_ai: { label: 'Server AI Routes' },
};
