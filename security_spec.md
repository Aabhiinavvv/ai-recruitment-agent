# Security Specification & Threat Model: Company Accounts & Multi-Role RBAC

## 1. Core Data Invariants
1. **Verified User Identity**: Every authenticated write requires `request.auth != null && request.auth.token.email_verified == true`.
2. **No Self-Assigned Roles**:
   - A user creating a brand-new company (`/companies/{companyId}`) may only register themselves as `admin` if they are the `ownerUid` of that new company (`getAfter` / `existsAfter` atomic batch verification).
   - A user joining an existing company (`/companies/{companyId}/members/{uid}`) MUST reference an active `/companies/{companyId}/invites/{inviteId}` where `invite.invitedEmail == request.auth.token.email`, `invite.status == 'pending'`, and `member.role == invite.role`, and must atomically mark the invite as `accepted`.
3. **Role Hierarchy (`admin` > `recruiter` > `interviewer`)**:
   - `admin`: Manage company profile, invite team members, assign/change/suspend member roles (`admin`, `recruiter`, `interviewer`), manage candidates/briefs/interviews/audit logs.
   - `recruiter`: Read company workspace, manage hiring brief, create/update/advance/reject candidates, schedule/update interviews, append audit logs. Cannot modify company members, roles, or invites.
   - `interviewer`: Read company workspace, candidates, and scheduled interviews; update ONLY evaluation feedback (`interviewerNotes`, `payload`, `updatedByUid`, `updatedAt`) on candidates. Cannot modify member roles, invites, hiring briefs, or candidate hiring stages/decisions.
4. **Master Gate & Instant Revocation**: Every subcollection operation under `/companies/{companyId}/...` verifies active membership in `/companies/{companyId}/members/{request.auth.uid}` (`status == 'active'`). Changing a member's status to `suspended` or removing the member immediately blocks subcollection reads and writes.
5. **PII Isolation & Query Enforcement**:
   - User email and personal workspace state live under `/users/{userId}/private/profile`, strictly readable/writable only by `request.auth.uid == userId`.
   - Company invites (`allow list` / `allow get`) only return documents where the caller is a company `admin` OR `resource.data.invitedEmail == request.auth.token.email`.
6. **Immutable Fields & Server Timestamps**: `ownerUid`, `companyId`, `createdByUid`, `createdAt` cannot be modified after creation; `createdAt` and `updatedAt` must equal `request.time`.

## 2. Adversarial Test Payloads ("Dirty Dozen")
1. **Self-Privilege Escalation on Join**: Invited `interviewer` submits `role: 'admin'` when creating `/companies/{c}/members/{uid}` -> MUST BE DENIED.
2. **Invite Email Spoofing**: User B tries to accept User A's invite where `invitedEmail != request.auth.token.email` -> MUST BE DENIED.
3. **Unverified Email Bypass**: Attacker with `email_verified: false` tries to create a company or claim an invite -> MUST BE DENIED.
4. **Role Self-Promotion on Update**: An active `recruiter` or `interviewer` updates their own `/members/{uid}` document setting `role: 'admin'` -> MUST BE DENIED.
5. **Interviewer Stage Override**: An `interviewer` updates `/candidates/{id}` trying to change `stage: 'Offered'` or `decisionStatus` -> MUST BE DENIED.
6. **Recruiter Member Tampering**: A `recruiter` attempts to create an invite in `/companies/{c}/invites/{id}` -> MUST BE DENIED.
7. **Suspended Member Access**: A member with `status: 'suspended'` attempts to read `/candidates/{id}` or write `/auditLogs/{id}` -> MUST BE DENIED.
8. **Shadow Field Injection**: A payload includes an unexpected field `isSuperAdmin: true` on `/members/{uid}` or `/candidates/{id}` -> MUST BE DENIED via `keys().hasOnly(...)`.
9. **Path ID Poisoning**: Document creation with oversized (>128 chars) or invalid characters in `companyId` or `candidateDocId` -> MUST BE DENIED via `isValidId()`.
10. **PII Scraping List Query**: Signed-in non-admin user runs `collectionGroup('invites')` or `collection(db, 'companies/c1/invites')` without matching `invitedEmail` -> MUST BE DENIED.
11. **Backdated Timestamp Spoofing**: Client sends a custom past `Date` for `createdAt` or `updatedAt` instead of `serverTimestamp()` -> MUST BE DENIED (`== request.time`).
12. **Orphaned Company Without Owner Member**: Creating `/companies/{c}` with `ownerUid` set to another user's UID -> MUST BE DENIED (`ownerUid == request.auth.uid`).
13. **Public Application Enumeration / PII Scrape**: Unauthenticated user or interviewer calls `get` or `list` on `/companies/{c}/publicApplications` -> MUST BE DENIED (`isCompanyRecruiterOrAdmin(companyId)` required).
14. **Paused/Closed Job Submission Abuse**: External applicant tries to `create` in `/companies/{c}/publicApplications` targeting an inactive (`isActive == false`) or non-existent `jobSlug`, or injects `status: 'imported'` or `consentAutomatedEvaluation: false` -> MUST BE DENIED.
15. **Public Job Hijacking**: External applicant or interviewer tries to `list`, `create`, `update`, or `delete` `/companies/{c}/publicJobs/{jobSlug}` -> MUST BE DENIED (`isCompanyRecruiterOrAdmin(companyId)` required for writes and `isActiveCompanyMember(companyId)` for `list`).
16. **Recruiter/Interviewer Plan Limit Tampering**: A `recruiter` or `interviewer` updates `/companies/{c}/billing/subscription` trying to upgrade `planTier: 'enterprise'` or increase `monthlyScreeningsLimit` -> MUST BE DENIED (`isCompanyAdmin(companyId)` required).
17. **Quota Counter Reset / Decrement Attack**: A `recruiter` or `interviewer` updates `/companies/{c}/usagePeriods/{periodKey}` setting `resumesScreened: 0` or `aiInterviewsConducted: 0` to bypass monthly limits -> MUST BE DENIED (non-admins restricted to bounded monotonic increments `>= existing()`).
18. **Unauthorized Billing Invoice Read**: A `recruiter`, `interviewer`, or non-member reads `/companies/{c}/invoices/{invoiceId}` -> MUST BE DENIED (`isCompanyAdmin(companyId)` required).
19. **Interviewer Backup Dump / PII Scraping**: An `interviewer` attempts `get` or `list` on `/companies/{c}/backups/{backupId}` -> MUST BE DENIED (`isCompanyRecruiterOrAdmin(companyId)` required to isolate bulk candidate PII snapshots).
20. **Backup Snapshot Tampering**: Any user (including Admin) attempts `update` on `/companies/{c}/backups/{backupId}` to alter `checksumSha256` or `snapshot` payloads -> MUST BE DENIED (`allow update: if false` preserves immutable point-in-time recovery checkpoints).
21. **Unauthorized Backup Deletion / Workspace State Forgery**: A `recruiter` or `interviewer` tries to `delete` `/companies/{c}/backups/{backupId}` or an `interviewer` tries to overwrite `/companies/{c}/workspaceState/current` -> MUST BE DENIED.
22. **Problem Bank & Hidden Test Tampering**: An `interviewer` or external non-member attempts `create`, `update`, or `delete` on `/companies/{c}/problemBank/{problemId}` to alter hidden edge-case tests or reference solutions -> MUST BE DENIED (`isCompanyRecruiterOrAdmin(companyId)` required for writes; `isActiveCompanyMember(companyId)` required for reads).

