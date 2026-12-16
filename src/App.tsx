import React, { useState, useEffect, useRef } from 'react';
import { Header } from './components/Header';
import { Sidebar } from './components/Sidebar';
import { HiringWorkflowTab } from './components/HiringWorkflowTab';
import { AIInterviewTab } from './components/AIInterviewTab';
import { ArchitectureTab } from './components/ArchitectureTab';
import { FairnessModal } from './components/FairnessModal';
import { ResumeToolsModal } from './components/ResumeToolsModal';
import { GuestCandidatePortal } from './components/GuestCandidatePortal';
import { CompanyAccountsTab } from './components/CompanyAccountsTab';
import { InviteOnlySignInGate } from './components/InviteOnlySignInGate';
import { PublicJobApplyPage } from './components/PublicJobApplyPage';
import { ErrorBoundary } from './components/ErrorBoundary';
import {
  Candidate,
  CodingArenaSummary,
  CompanyCustomProblem,
  HiringBrief,
  HiringStage,
  OutreachDraft,
  AuditEvent,
  InterviewRoundFeedback,
  ScheduledInterview,
  GuestInviteSummary,
  SystemDesignWhiteboardSummary,
} from './types';
import {
  DEFAULT_BACKUP_RETENTION_COUNT,
  DEFAULT_RETENTION_DAYS,
  ROLE_DISPLAY_META,
  computeRetentionExpiryIso,
  getDaysUntilRetentionExpiry,
  type BackupTriggerType,
  type CompanyBackupSnapshotPayload,
  type CompanyDatabaseBackupRecord,
} from './types/company';
import { ROLE_REQUIREMENTS, SAMPLE_CANDIDATES } from './data/roles';
import { recruitmentAgent } from './services/recruitmentAgent';
import { parseResumeText } from './services/resumeParser';
import { generateInterviewEmailConfirmation, getFormatDisplayLabel } from './services/interviewSchedulerService';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { CompanyProvider, useCompany } from './contexts/CompanyContext';
import { AutopilotPolicy, DEFAULT_AUTOPILOT_POLICY } from './services/autopilotOrchestratorApi';
import {
  createGuestInviteApi,
  fetchGuestInviteFeedbackApi,
  fetchPreviewGuestInvitesApi,
  fetchRecruiterGuestInvitesApi,
} from './services/guestPortalApi';
import {
  GmailAuthError,
  isValidEmailAddress,
  sendCandidateEmailViaGmail,
} from './services/gmailService';
import {
  conductMasterAgentOrchestra,
  fetchAgentsHealthReport,
  runLiveAgentsDiagnosticsTest,
  type AgentMeshHealthReport,
  type MasterOrchestraRunReport,
} from './services/masterOrchestraApi';
import type { ExecutedDirectiveLogItem } from './components/AutonomousCommandCenter';
import {
  fetchWorkspaceRecords,
  saveAuditEventApi,
  saveCandidatesApi,
  saveHiringBriefApi,
  saveOutreachDraftsApi,
  saveScheduledInterviewApi,
  seedWorkspaceRecordsApi,
} from './services/workspaceApi';
import {
  deleteCompanyCandidateData,
  loadCompanyCandidates,
  loadCompanyInterviews,
  syncCompanyCandidate,
  syncCompanyInterview,
} from './services/companyFirestoreService';
import {
  computeFastStateHash,
  createCompanyBackup,
  deleteCompanyBackup,
  loadCompanyBackups,
  loadCompanyWorkspaceState,
  loadWorkspaceStateLocal,
  restoreWorkspaceSnapshotToFirestore,
  saveCompanyWorkspaceState,
  saveWorkspaceStateLocal,
  verifyFirestoreStorageHealth,
  type StorageIntegrityReport,
} from './services/databaseBackupService';
import { appendServerAuditLogApi } from './services/auditLogApi';
import {
  deletePublicJobPosting,
  loadCompanyPublicApplications,
  loadCompanyPublicJobs,
  LOCAL_PREVIEW_COMPANY_ID,
  markPublicApplicationImported,
  PublicJobApplication,
  PublicJobPosting,
  publishPublicJobPosting,
  sanitizePublicApplyId,
  togglePublicJobActiveStatus,
} from './services/publicJobApplyService';
import {
  deleteCompanyCustomProblem,
  loadCompanyProblemBank,
  saveCompanyCustomProblem,
  syncProblemBankToServerApi,
} from './services/companyProblemBankService';
import { buildLocalResumeInsights } from './services/localResumeInsights';
import { deduplicateCandidates } from './services/candidateDedupe';

function resolveCandidateStage(cand: Candidate): HiringStage {
  if (cand.stage) return cand.stage;
  if (cand.decision_status?.includes('Not proceeding') || cand.recruiter_decision === 'reject') {
    return 'Rejected';
  }
  if (cand.decision_status?.includes('Hired')) {
    return 'Offered';
  }
  if (cand.current_round === 'coding' || cand.current_round === 'technical') {
    return 'Technical';
  }
  if (cand.current_round === 'hr') {
    return 'Interview';
  }
  return 'Screening';
}

function createInitialBrief(): HiringBrief {
  const { jd, rubric } = recruitmentAgent.generateJobDescription({
    company_name: 'Anthropic Tech',
    job_title: 'AI/ML Engineer',
    location: 'San Francisco, CA / Remote',
    headcount: 2,
    salary_budget: '$160,000 – $210,000',
    timeline: 'Within 30 days',
    requirements: ROLE_REQUIREMENTS['AI/ML Engineer'].join(', '),
  });

  return {
    company_name: 'Anthropic Tech',
    job_title: 'AI/ML Engineer',
    location: 'San Francisco, CA / Remote',
    headcount: 2,
    salary_budget: '$160,000 – $210,000',
    timeline: 'Within 30 days',
    requirements: ROLE_REQUIREMENTS['AI/ML Engineer'].join(', '),
    jd,
    status: 'Approved by recruiter — publishing integration required',
    evaluation_rubric: rubric,
  };
}

const INITIAL_OUTREACH_QUEUE: OutreachDraft[] = [
  {
    id: 'draft-overdue-1',
    type: 'round',
    candidate_id: 'CAN-8291',
    candidate_name: 'Marcus Vance',
    candidate_email: 'marcus.vance@example.com',
    candidate_phone: '+1-555-018-9921',
    round_name: 'technical',
    interview_format: 'Technical Architecture Deep-Dive (Google Meet)',
    subject: 'Interview Invitation: Technical Systems Round at Anthropic Tech',
    body: 'Dear Marcus Vance,\n\nWe were highly impressed by your evaluation score (93%) and your background in distributed GPU clusters. We would love to invite you to our Technical Systems Deep-Dive.\n\nPlease select a convenient slot via our calendar or reply with your availability.\n\nBest regards,\nRecruitment Team',
    call_script: 'Hi Marcus Vance, calling from Anthropic Tech to follow up on your technical systems interview invitation.',
    availability: 'Weekdays, 11:00 AM – 3:00 PM EST',
    status: 'Sent / Dispatched',
    sent_at: '2026-11-07T14:30:00.000Z',
    reminder_days: 3,
    response_status: 'waiting',
    follow_up_sent_count: 0,
  },
  {
    id: 'draft-pending-2',
    type: 'round',
    candidate_id: 'CAN-9821',
    candidate_name: 'Alex Rivera',
    candidate_email: 'alex.rivera@example.com',
    candidate_phone: '+1-555-019-2831',
    round_name: 'coding',
    interview_format: 'Video interview with live coding exercise',
    subject: 'Interview Invitation: AI/ML Engineer at Anthropic Tech',
    body: 'Dear Alex Rivera,\n\nWe were impressed by your background and would love to invite you to the Coding Round for the AI/ML Engineer position.\n\nIn this round, you will be invited to complete an adaptive coding exercise.\n\nPlease let us know if the suggested availability works for you.\n\nBest regards,\nRecruitment Team',
    call_script: 'Hi Alex Rivera, calling from Anthropic Tech to invite you to our upcoming coding round.',
    availability: 'Upcoming weekdays, 10:00 AM – 4:00 PM EST',
    status: 'Sent / Dispatched',
    sent_at: '2026-11-10T10:00:00.000Z',
    reminder_days: 3,
    response_status: 'waiting',
    follow_up_sent_count: 0,
  },
  {
    id: 'draft-responded-3',
    type: 'round',
    candidate_id: 'CAN-5502',
    candidate_name: 'Jordan Blake',
    candidate_email: 'jordan.blake@example.com',
    candidate_phone: '+1-555-017-3342',
    round_name: 'hr',
    interview_format: 'Final Alignment Discussion',
    subject: 'Final Alignment Conversation: Jordan Blake & Anthropic Tech',
    body: 'Dear Jordan Blake,\n\nFollowing your strong coding assessment, we would love to schedule your final alignment conversation.\n\nBest regards,\nRecruitment Team',
    call_script: 'Hi Jordan, following up regarding your interview schedule.',
    availability: 'Confirmed for Friday at 2:00 PM EST',
    status: 'Sent / Dispatched',
    sent_at: '2026-11-06T11:00:00.000Z',
    reminder_days: 3,
    response_status: 'responded',
    responded_at: '2026-11-08T15:20:00.000Z',
  },
];

const INITIAL_EVENTS: AuditEvent[] = [
  {
    timestamp: '10:14:00 AM',
    actor: 'AI Agent',
    action: 'AI drafted job description and evaluation rubric',
    subject: 'AI/ML Engineer',
  },
  {
    timestamp: '10:15:20 AM',
    actor: 'Recruiter',
    action: 'Approved job description for multi-channel distribution',
    subject: 'AI/ML Engineer',
  },
  {
    timestamp: '10:16:45 AM',
    actor: 'AI Screener',
    action: 'Screened resume with 6-dimension evaluation (Score: 88%)',
    subject: 'AI/ML Engineer: CAN-9821',
  },
];

function createInitialScheduledInterviews(jobTitle: string, companyName: string): ScheduledInterview[] {
  return [
    {
      id: 'interview-init-1',
      candidateId: 'CAN-9821',
      candidateName: 'Alex Rivera',
      candidateEmail: 'alex.rivera@example.com',
      candidatePhone: '+1-555-019-2831',
      jobTitle,
      companyName,
      roundName: 'Technical Live Coding Round',
      roundType: 'coding',
      durationMinutes: 45,
      format: 'video_zoom',
      meetingLink: 'https://zoom.us/j/84291043721?pwd=ALE492',
      zoomMeetingId: '842 9104 3721',
      zoomPasscode: 'ALE492',
      dateStr: '2026-11-04',
      startTime: '14:00',
      endTime: '14:45',
      timezone: 'America/New_York (EST)',
      panelInterviewerIds: ['int-2'],
      panelInterviewerNames: ['David Chen'],
      calendarInviteSent: true,
      calendarInviteSentAt: '10:18 AM',
      status: 'Confirmed',
      createdAt: new Date().toISOString(),
    },
  ];
}

function AppContent() {
  const {
    user,
    idToken,
    gmailAccessToken,
    clearGmailAccessToken,
    authReady,
    isSigningIn,
    authError,
    signInWithGoogle,
    signOutUser,
    clearAuthError,
  } = useAuth();

  const {
    isLoadingCompany,
    activeCompany,
    activeMembership,
    pendingUserInvites,
    effectiveRole,
    actualRole,
    permissions,
    isRealCompanyActive,
    updateCompanyDetails,
    recordCompanyAudit,
    checkQuota,
    recordUsageMetric,
  } = useCompany();

  const [activeTab, setActiveTab] = useState<
    'workflow' | 'interview' | 'architecture' | 'company'
  >('workflow');
  const [interviewViewModeRequest, setInterviewViewModeRequest] = useState<{
    mode:
      | 'recruiter_console'
      | 'coding_arena'
      | 'problem_bank'
      | 'system_design_board'
      | 'async_candidate_portal'
      | 'practice_interview'
      | 'compare_candidates';
    nonce: number;
  } | null>(null);

  // AI settings
  const [provider, setProvider] = useState<'Groq' | 'Gemini'>('Gemini');
  const [model, setModel] = useState<string>('gemini-4-hydrogen');
  const [cutoffScore, setCutoffScore] = useState<number>(75);

  // Modals
  const [isFairnessOpen, setIsFairnessOpen] = useState<boolean>(false);
  const [isResumeToolsOpen, setIsResumeToolsOpen] = useState<boolean>(false);

  // Workflow Data
  const [brief, setBrief] = useState<HiringBrief | null>(() => createInitialBrief());
  const [candidates, setRawCandidates] = useState<Candidate[]>(() =>
    deduplicateCandidates(SAMPLE_CANDIDATES)
  );
  const setCandidates: React.Dispatch<React.SetStateAction<Candidate[]>> = React.useCallback(
    (updater) => {
      setRawCandidates((prev) => {
        const next = typeof updater === 'function' ? updater(prev) : updater;
        return deduplicateCandidates(next);
      });
    },
    []
  );
  const syncingPublicAppsRef = useRef<boolean>(false);
  const [selectedCandidateId, setSelectedCandidateId] = useState<string | null>(
    SAMPLE_CANDIDATES[2]?.candidate_id || SAMPLE_CANDIDATES[0]?.candidate_id || null
  );
  const selectedCandidate =
    candidates.find((c) => c.candidate_id === selectedCandidateId) || candidates[0] || null;
  const [outreachQueue, setOutreachQueue] = useState<OutreachDraft[]>(INITIAL_OUTREACH_QUEUE);
  const [events, setEvents] = useState<AuditEvent[]>(INITIAL_EVENTS);
  const [scheduledInterviews, setScheduledInterviews] = useState<ScheduledInterview[]>(() =>
    createInitialScheduledInterviews('AI/ML Engineer', 'Anthropic Tech')
  );
  const [activeScheduledSessionId, setActiveScheduledSessionId] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);

  // Full-System Autonomous Multi-Agent & Master Orchestra State
  const [isSystemAutopilot, setIsSystemAutopilot] = useState<boolean>(true);
  const [autopilotPolicy, setAutopilotPolicy] = useState<AutopilotPolicy>(DEFAULT_AUTOPILOT_POLICY);
  const [autopilotActionsCount, setAutopilotActionsCount] = useState<number>(0);
  const [guestInvites, setGuestInvites] = useState<GuestInviteSummary[]>([]);
  const syncedGuestTokensRef = useRef<Set<string>>(new Set());

  const [agentMeshHealth, setAgentMeshHealth] = useState<AgentMeshHealthReport | null>(null);
  const [isTestingAgents, setIsTestingAgents] = useState<boolean>(false);
  const [masterOrchestraReport, setMasterOrchestraReport] = useState<MasterOrchestraRunReport | null>(null);
  const [isRunningMasterOrchestra, setIsRunningMasterOrchestra] = useState<boolean>(false);
  const [orchestraError, setOrchestraError] = useState<string | null>(null);
  const [executedOrchestraDirectives, setExecutedOrchestraDirectives] = useState<
    ExecutedDirectiveLogItem[]
  >([]);

  const hydratedUidRef = useRef<string | null>(null);
  const companyHydratedIdRef = useRef<string | null>(null);
  const retentionCheckedCompanyRef = useRef<string | null>(null);
  const autoBackupCheckedCompanyRef = useRef<string | null>(null);
  const suppressNextSyncRef = useRef<boolean>(false);
  const persistedEventCountRef = useRef<number>(0);
  const storageRevisionRef = useRef<number>(1);
  const lastSyncedCandidateHashesRef = useRef<Map<string, string>>(new Map());
  const lastSyncedInterviewHashesRef = useRef<Map<string, string>>(new Map());
  const lastWorkspaceStateHashRef = useRef<string>('');
  const serverSessionAuditedRef = useRef<string | null>(null);
  const effectiveRetentionDays =
    activeCompany?.candidateRetentionDays ?? DEFAULT_RETENTION_DAYS;
  const [serverAuditRefreshNonce, setServerAuditRefreshNonce] = useState<number>(0);

  const [storageSyncStatus, setStorageSyncStatus] = useState<{
    syncState: 'synced' | 'syncing' | 'error' | 'local';
    storageBackend: 'firestore' | 'local_preview';
    lastSyncedAt: string | null;
    storageRevision: number;
    error: string | null;
    lastBackupAt: string | null;
  }>({
    syncState: 'local',
    storageBackend: 'local_preview',
    lastSyncedAt: null,
    storageRevision: 1,
    error: null,
    lastBackupAt: null,
  });
  const [companyBackups, setCompanyBackups] = useState<CompanyDatabaseBackupRecord[]>([]);
  const [isLoadingBackups, setIsLoadingBackups] = useState<boolean>(false);
  const [isCreatingBackup, setIsCreatingBackup] = useState<boolean>(false);
  const [isRestoringBackup, setIsRestoringBackup] = useState<boolean>(false);
  const [latestIntegrityReport, setLatestIntegrityReport] =
    useState<StorageIntegrityReport | null>(null);

  // Public Job Apply Link state
  const [publishedPublicJobs, setPublishedPublicJobs] = useState<PublicJobPosting[]>([]);
  const [inboundPublicApps, setInboundPublicApps] = useState<PublicJobApplication[]>([]);
  const [isPublishingPublicJob, setIsPublishingPublicJob] = useState<boolean>(false);
  const [isSyncingPublicApps, setIsSyncingPublicApps] = useState<boolean>(false);
  const [publicApplyError, setPublicApplyError] = useState<string | null>(null);
  const [previewPublicApplyTarget, setPreviewPublicApplyTarget] = useState<{
    companyId: string;
    jobSlug: string;
  } | null>(null);

  // Custom Company Problem Bank state
  const [companyProblemBank, setCompanyProblemBank] = useState<CompanyCustomProblem[]>([]);
  const [isLoadingProblemBank, setIsLoadingProblemBank] = useState<boolean>(false);

  // Passive health check on load
  useEffect(() => {
    let cancelled = false;
    fetchAgentsHealthReport()
      .then((report) => {
        if (!cancelled) setAgentMeshHealth(report);
      })
      .catch(() => {
        // non-fatal initial probe
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Update agent config whenever settings change
  useEffect(() => {
    recruitmentAgent.configure(undefined, provider, model, cutoffScore);
  }, [provider, model, cutoffScore]);

  // Hydrate reliable local fallback if legacy SQL workspace is not active
  useEffect(() => {
    if (!authReady) return;
    if (!user || !idToken) {
      hydratedUidRef.current = null;
      const localSnapshot = loadWorkspaceStateLocal(null);
      if (localSnapshot && !isRealCompanyActive) {
        suppressNextSyncRef.current = true;
        if (localSnapshot.brief) setBrief(localSnapshot.brief);
        if (typeof localSnapshot.cutoffScore === 'number') {
          setCutoffScore(localSnapshot.cutoffScore);
        }
        if (Array.isArray(localSnapshot.candidates) && localSnapshot.candidates.length > 0) {
          setCandidates(localSnapshot.candidates);
        }
        if (Array.isArray(localSnapshot.scheduledInterviews)) {
          setScheduledInterviews(localSnapshot.scheduledInterviews);
        }
        if (Array.isArray(localSnapshot.outreachQueue)) {
          setOutreachQueue(localSnapshot.outreachQueue);
        }
        storageRevisionRef.current = Math.max(1, localSnapshot.storageRevision || 1);
        setStorageSyncStatus((prev) => ({
          ...prev,
          syncState: 'local',
          storageBackend: 'local_preview',
          lastSyncedAt: localSnapshot.lastSyncedAt || null,
          storageRevision: storageRevisionRef.current,
        }));
        setTimeout(() => {
          suppressNextSyncRef.current = false;
        }, 250);
      }
      return;
    }
    if (hydratedUidRef.current === user.uid || isRealCompanyActive) return;

    let cancelled = false;
    (async () => {
      try {
        setSyncError(null);
        const snapshot = await fetchWorkspaceRecords(idToken);
        if (cancelled) return;

        if (!snapshot.initialized) {
          const seeded = await seedWorkspaceRecordsApi(
            idToken,
            {
              brief,
              candidates,
              scheduledInterviews,
              outreachQueue,
              events,
            },
            false
          );
          if (cancelled) return;
          hydratedUidRef.current = user.uid;
          persistedEventCountRef.current = seeded.events.length;
          if (seeded.brief) setBrief(seeded.brief);
        } else {
          suppressNextSyncRef.current = true;
          hydratedUidRef.current = user.uid;
          persistedEventCountRef.current = snapshot.events.length;
          if (snapshot.brief) setBrief(snapshot.brief);
          if (snapshot.candidates.length > 0) {
            setCandidates(snapshot.candidates);
            setSelectedCandidateId(snapshot.candidates[0]?.candidate_id || null);
          }
          setScheduledInterviews(snapshot.scheduledInterviews);
          setOutreachQueue(snapshot.outreachQueue);
          setEvents(snapshot.events);
          setTimeout(() => {
            suppressNextSyncRef.current = false;
          }, 300);
        }
      } catch {
        // Firestore workspaceState/current handles authoritative durable sync when a company is active
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [authReady, user?.uid, idToken, isRealCompanyActive]);

  // Hydrate full Company Workspace (workspaceState, candidates, interviews, backups) from Firestore
  useEffect(() => {
    if (!user || !activeCompany) {
      companyHydratedIdRef.current = null;
      return;
    }
    let cancelled = false;
    companyHydratedIdRef.current = null;
    lastSyncedCandidateHashesRef.current = new Map();
    lastSyncedInterviewHashesRef.current = new Map();
    lastWorkspaceStateHashRef.current = '';
    setIsLoadingBackups(true);
    setStorageSyncStatus((prev) => ({
      ...prev,
      syncState: 'syncing',
      storageBackend: 'firestore',
      error: null,
    }));

    (async () => {
      try {
        const [wsState, companyCands, companyInterviews, backupsList] = await Promise.all([
          loadCompanyWorkspaceState(activeCompany.companyId).catch(() => null),
          loadCompanyCandidates(activeCompany.companyId),
          loadCompanyInterviews(activeCompany.companyId).catch(() => []),
          permissions.canManageBackups
            ? loadCompanyBackups(activeCompany.companyId).catch(() => [])
            : Promise.resolve([]),
        ]);
        if (cancelled) return;

        suppressNextSyncRef.current = true;
        const sampleById = new Map(SAMPLE_CANDIDATES.map((c) => [c.candidate_id, c]));

        let resolvedBrief = brief;
        let resolvedCutoff = cutoffScore;
        let resolvedOutreach = outreachQueue;
        let resolvedCandidates = candidates;
        let resolvedInterviews = scheduledInterviews;

        if (wsState) {
          if (wsState.brief) {
            resolvedBrief = wsState.brief as unknown as HiringBrief;
            setBrief(resolvedBrief);
          }
          if (typeof wsState.cutoffScore === 'number') {
            resolvedCutoff = wsState.cutoffScore;
            setCutoffScore(resolvedCutoff);
          }
          if (Array.isArray(wsState.outreachQueue)) {
            resolvedOutreach = wsState.outreachQueue as unknown as OutreachDraft[];
            setOutreachQueue(resolvedOutreach);
          }
          storageRevisionRef.current = Math.max(1, wsState.storageRevision || 1);
        }

        if (companyCands.length > 0) {
          resolvedCandidates = companyCands
            .map((cc) => {
              const fallbackSample = sampleById.get(cc.candidateId);
              return {
                ...(fallbackSample || {}),
                ...(cc.payload || {}),
                candidate_id: cc.candidateId,
              } as Candidate;
            })
            .filter((c) => Boolean(c.name));
          setCandidates(resolvedCandidates);
          setSelectedCandidateId(resolvedCandidates[0]?.candidate_id || null);
        } else if (actualRole === 'admin' || actualRole === 'recruiter') {
          for (const cand of candidates.slice(0, 12)) {
            await syncCompanyCandidate(
              activeCompany.companyId,
              user.uid,
              cand,
              actualRole
            ).catch(() => {});
          }
        }

        if (companyInterviews.length > 0) {
          resolvedInterviews = companyInterviews;
          setScheduledInterviews(resolvedInterviews);
        } else if (wsState) {
          resolvedInterviews = [];
          setScheduledInterviews([]);
        } else if (actualRole === 'admin' || actualRole === 'recruiter') {
          for (const iv of scheduledInterviews.slice(0, 12)) {
            await syncCompanyInterview(activeCompany.companyId, user.uid, iv).catch(() => {});
          }
        }

        if (!wsState && (actualRole === 'admin' || actualRole === 'recruiter')) {
          const seededState = await saveCompanyWorkspaceState({
            companyId: activeCompany.companyId,
            userUid: user.uid,
            brief: resolvedBrief,
            cutoffScore: resolvedCutoff,
            outreachQueue: resolvedOutreach,
            candidateCount: resolvedCandidates.length,
            interviewCount: resolvedInterviews.length,
            storageRevision: 1,
          }).catch(() => ({
            storageRevision: 1,
            lastSyncedAt: new Date().toISOString(),
          }));
          storageRevisionRef.current = seededState.storageRevision;
        }

        // Prime hash caches to eliminate redundant initial writes
        const candHashMap = new Map<string, string>();
        resolvedCandidates.forEach((c) => candHashMap.set(c.candidate_id, computeFastStateHash(c)));
        lastSyncedCandidateHashesRef.current = candHashMap;

        const ivHashMap = new Map<string, string>();
        resolvedInterviews.forEach((iv) => ivHashMap.set(iv.id, computeFastStateHash(iv)));
        lastSyncedInterviewHashesRef.current = ivHashMap;

        lastWorkspaceStateHashRef.current = computeFastStateHash({
          brief: resolvedBrief,
          cutoffScore: resolvedCutoff,
          outreachQueue: resolvedOutreach,
          cLen: resolvedCandidates.length,
          iLen: resolvedInterviews.length,
        });

        setCompanyBackups(backupsList);
        setStorageSyncStatus({
          syncState: 'synced',
          storageBackend: 'firestore',
          lastSyncedAt: wsState?.lastSyncedAt || new Date().toISOString(),
          storageRevision: storageRevisionRef.current,
          error: null,
          lastBackupAt: backupsList[0]?.createdAt || null,
        });

        saveWorkspaceStateLocal(activeCompany.companyId, {
          brief: resolvedBrief,
          cutoffScore: resolvedCutoff,
          candidates: resolvedCandidates,
          scheduledInterviews: resolvedInterviews,
          outreachQueue: resolvedOutreach,
          storageRevision: storageRevisionRef.current,
          lastSyncedAt: wsState?.lastSyncedAt || new Date().toISOString(),
        });

        if (!cancelled) {
          companyHydratedIdRef.current = activeCompany.companyId;
          const sessionKey = `${user.uid}:${activeCompany.companyId}`;
          if (serverSessionAuditedRef.current !== sessionKey) {
            serverSessionAuditedRef.current = sessionKey;
            void user
              .getIdToken()
              .then((freshTok) =>
                appendServerAuditLogApi({
                  token: freshTok,
                  companyId: activeCompany.companyId,
                  category: 'auth_access',
                  severity: 'info',
                  action: `Verified workspace session started (${ROLE_DISPLAY_META[actualRole].label})`,
                  subject: activeCompany.name,
                })
              )
              .then(() => {
                setServerAuditRefreshNonce((n) => n + 1);
              })
              .catch(() => {});
          }
          setTimeout(() => {
            suppressNextSyncRef.current = false;
          }, 350);
        }
      } catch (err) {
        if (!cancelled) {
          setStorageSyncStatus((prev) => ({
            ...prev,
            syncState: 'error',
            error: err instanceof Error ? err.message : 'Unable to sync company workspace.',
          }));
        }
      } finally {
        if (!cancelled) {
          setIsLoadingBackups(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [user?.uid, activeCompany?.companyId]);

  // Dirty-checked auto-sync for Candidate evaluations & feedback updates into Firestore
  useEffect(() => {
    if (
      !user ||
      !activeCompany ||
      companyHydratedIdRef.current !== activeCompany.companyId ||
      suppressNextSyncRef.current
    ) {
      return;
    }

    const changedCandidates = candidates.slice(0, 100).filter((cand) => {
      const nextHash = computeFastStateHash(cand);
      return lastSyncedCandidateHashesRef.current.get(cand.candidate_id) !== nextHash;
    });

    if (changedCandidates.length === 0) return;

    const timer = setTimeout(() => {
      setStorageSyncStatus((prev) => ({ ...prev, syncState: 'syncing', error: null }));
      void (async () => {
        try {
          for (const cand of changedCandidates) {
            await syncCompanyCandidate(
              activeCompany.companyId,
              user.uid,
              cand,
              actualRole
            );
            lastSyncedCandidateHashesRef.current.set(
              cand.candidate_id,
              computeFastStateHash(cand)
            );
          }
          setStorageSyncStatus((prev) => ({
            ...prev,
            syncState: 'synced',
            lastSyncedAt: new Date().toISOString(),
            error: null,
          }));
        } catch (err) {
          setStorageSyncStatus((prev) => ({
            ...prev,
            syncState: 'error',
            error: err instanceof Error ? err.message : 'Candidate sync failed.',
          }));
        }
      })();
    }, 850);

    return () => clearTimeout(timer);
  }, [candidates, user?.uid, activeCompany?.companyId, actualRole]);

  // Dirty-checked auto-sync for Scheduled Interviews into Firestore
  useEffect(() => {
    if (
      !user ||
      !activeCompany ||
      companyHydratedIdRef.current !== activeCompany.companyId ||
      suppressNextSyncRef.current
    ) {
      return;
    }
    if (actualRole !== 'admin' && actualRole !== 'recruiter') return;

    const changedInterviews = scheduledInterviews.slice(0, 80).filter((iv) => {
      const nextHash = computeFastStateHash(iv);
      return lastSyncedInterviewHashesRef.current.get(iv.id) !== nextHash;
    });

    if (changedInterviews.length === 0) return;

    const timer = setTimeout(() => {
      void (async () => {
        try {
          for (const iv of changedInterviews) {
            await syncCompanyInterview(activeCompany.companyId, user.uid, iv);
            lastSyncedInterviewHashesRef.current.set(iv.id, computeFastStateHash(iv));
          }
        } catch {
          // non-fatal background sync notice handled by workspaceState
        }
      })();
    }, 850);

    return () => clearTimeout(timer);
  }, [scheduledInterviews, user?.uid, activeCompany?.companyId, actualRole]);

  // Dirty-checked durable sync for Workspace State (brief, cutoffScore, outreachQueue, counts)
  useEffect(() => {
    if (suppressNextSyncRef.current) return;

    const nextStateHash = computeFastStateHash({
      brief,
      cutoffScore,
      outreachQueue,
      cLen: candidates.length,
      iLen: scheduledInterviews.length,
    });

    if (nextStateHash === lastWorkspaceStateHashRef.current) return;

    const timer = setTimeout(() => {
      const targetCompanyId = activeCompany?.companyId || null;
      const nowIso = new Date().toISOString();

      saveWorkspaceStateLocal(targetCompanyId, {
        brief,
        cutoffScore,
        candidates,
        scheduledInterviews,
        outreachQueue,
        storageRevision: storageRevisionRef.current,
        lastSyncedAt: nowIso,
      });

      if (
        !user ||
        !activeCompany ||
        companyHydratedIdRef.current !== activeCompany.companyId ||
        (actualRole !== 'admin' && actualRole !== 'recruiter')
      ) {
        lastWorkspaceStateHashRef.current = nextStateHash;
        return;
      }

      const nextRev = storageRevisionRef.current + 1;
      setStorageSyncStatus((prev) => ({ ...prev, syncState: 'syncing', error: null }));

      void saveCompanyWorkspaceState({
        companyId: activeCompany.companyId,
        userUid: user.uid,
        brief,
        cutoffScore,
        outreachQueue,
        candidateCount: candidates.length,
        interviewCount: scheduledInterviews.length,
        storageRevision: nextRev,
      })
        .then((res) => {
          storageRevisionRef.current = res.storageRevision;
          lastWorkspaceStateHashRef.current = nextStateHash;
          setStorageSyncStatus((prev) => ({
            ...prev,
            syncState: 'synced',
            storageBackend: 'firestore',
            lastSyncedAt: res.lastSyncedAt,
            storageRevision: res.storageRevision,
            error: null,
          }));
        })
        .catch((err) => {
          setStorageSyncStatus((prev) => ({
            ...prev,
            syncState: 'error',
            error:
              err instanceof Error ? err.message : 'Workspace state backup sync failed.',
          }));
        });
    }, 1000);

    return () => clearTimeout(timer);
  }, [
    brief,
    cutoffScore,
    outreachQueue,
    candidates.length,
    scheduledInterviews.length,
    user?.uid,
    activeCompany?.companyId,
    actualRole,
  ]);

  // Public Job Apply Link: Load published links & auto-screen new inbound applications
  const handleSyncPublicApplications = async (): Promise<number> => {
    if (syncingPublicAppsRef.current) return 0;
    if (!permissions.canManageCandidates) {
      if (activeCompany?.companyId) {
        const jobsOnly = await loadCompanyPublicJobs(activeCompany.companyId).catch(() => []);
        setPublishedPublicJobs(jobsOnly);
      }
      return 0;
    }

    syncingPublicAppsRef.current = true;
    const targetCompanyId = activeCompany?.companyId || LOCAL_PREVIEW_COMPANY_ID;
    setIsSyncingPublicApps(true);
    setPublicApplyError(null);
    try {
      const [jobs, apps] = await Promise.all([
        loadCompanyPublicJobs(targetCompanyId),
        loadCompanyPublicApplications(targetCompanyId),
      ]);
      setPublishedPublicJobs(jobs);

      const activeBriefForScreening: HiringBrief = brief || createInitialBrief();
      const pendingApps = apps.filter((a) => a.status === 'submitted');
      const candQuota = checkQuota({
        resource: 'candidates',
        currentCandidatesCount: candidates.length,
        requestedAmount: 1,
      });
      const screenQuota = checkQuota({
        resource: 'screenings',
        requestedAmount: 1,
      });
      const maxImportable = Math.min(candQuota.remaining, screenQuota.remaining);
      const appsToImport = pendingApps.slice(0, maxImportable);
      if (pendingApps.length > 0 && appsToImport.length === 0) {
        setPublicApplyError(
          candQuota.remaining <= 0
            ? candQuota.reason || 'Company candidate profile limit reached.'
            : screenQuota.reason || 'Company monthly AI screening limit reached.'
        );
      } else if (pendingApps.length > appsToImport.length) {
        setPublicApplyError(
          `Imported ${appsToImport.length} of ${pendingApps.length} pending public application(s). Remaining submissions were paused because your plan quota was reached.`
        );
      }

      const newlyScreened: Candidate[] = [];
      const updatedAppsMap = new Map(apps.map((a) => [a.applicationId, a]));

      for (const app of appsToImport) {
        const matchedJob = jobs.find((j) => j.jobSlug === app.jobSlug);
        const roleTitle = app.jobTitle || matchedJob?.jobTitle || activeBriefForScreening.job_title;
        const reqText = matchedJob?.requirements || activeBriefForScreening.requirements;
        const reqSkills = reqText
          .split(/[\n,;]+/)
          .map((s) => s.trim())
          .filter(Boolean);

        const digitalSources = [
          app.linkedinUrl
            ? {
                source_type: 'LinkedIn',
                source_ref: app.linkedinUrl,
                source_location: app.linkedinUrl,
                content: `Applicant LinkedIn: ${app.linkedinUrl}`,
              }
            : null,
          app.githubUrl
            ? {
                source_type: 'GitHub',
                source_ref: app.githubUrl,
                source_location: app.githubUrl,
                content: `Applicant GitHub: ${app.githubUrl}`,
              }
            : null,
          app.portfolioUrl
            ? {
                source_type: 'Portfolio',
                source_ref: app.portfolioUrl,
                source_location: app.portfolioUrl,
                content: `Applicant Portfolio: ${app.portfolioUrl}`,
              }
            : null,
        ].filter(Boolean) as Candidate['digital_profile_sources'];

        const briefSnapshot: HiringBrief = {
          ...activeBriefForScreening,
          company_name: matchedJob?.companyName || activeBriefForScreening.company_name,
          job_title: roleTitle,
          requirements: reqText,
          jd: matchedJob?.jd || activeBriefForScreening.jd,
        };

        const rawScreened = recruitmentAgent.screenResume(
          app.applicantName,
          app.applicantEmail,
          app.resumeText,
          roleTitle,
          reqSkills,
          digitalSources,
          true,
          app.applicantPhone,
          briefSnapshot,
          app.sourceFileName || 'public-apply-submission'
        );

        const enrichedCandidate: Candidate = {
          ...rawScreened,
          work_highlights: app.workHighlights ? [app.workHighlights] : rawScreened.work_highlights,
          custom_tags: Array.from(new Set([...(rawScreened.custom_tags || []), 'Public Apply Link'])),
          consent_status: 'granted',
          consent_granted_at: app.submittedAt || new Date().toISOString(),
          consent_scope: {
            automatedEvaluation: true,
            recordingAndTranscript: false,
            talentPoolRetention: Boolean(app.consentTalentPoolRetention),
          },
          retention_days: app.retentionDays || effectiveRetentionDays,
          retention_expires_at:
            app.retentionExpiresAt ||
            computeRetentionExpiryIso(app.submittedAt || new Date().toISOString(), effectiveRetentionDays),
          ai_insights: buildLocalResumeInsights(rawScreened, briefSnapshot),
        };

        newlyScreened.push(enrichedCandidate);
        await markPublicApplicationImported(
          targetCompanyId,
          app.applicationId,
          enrichedCandidate.candidate_id
        );
        updatedAppsMap.set(app.applicationId, {
          ...app,
          status: 'imported',
          importedCandidateId: enrichedCandidate.candidate_id,
        });
      }

      setInboundPublicApps(Array.from(updatedAppsMap.values()));

      if (newlyScreened.length > 0) {
        setCandidates((prev) => [...newlyScreened, ...prev]);
        setSelectedCandidateId(newlyScreened[0].candidate_id);

        if (activeCompany?.companyId && user?.uid) {
          for (const cand of newlyScreened) {
            await syncCompanyCandidate(
              activeCompany.companyId,
              user.uid,
              cand,
              actualRole
            ).catch(() => {});
          }
        }

        const evt: AuditEvent = {
          timestamp: new Date().toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          }),
          actor: 'Public Apply Link',
          action: `Received & screened ${newlyScreened.length} public application${newlyScreened.length === 1 ? '' : 's'}`,
          subject: newlyScreened.map((c) => `${c.name} (${c.overall_score}%)`).join(', '),
        };
        setEvents((prev) => [...prev, evt]);
        void recordCompanyAudit(evt);
        void recordUsageMetric({
          resumesScreened: newlyScreened.length,
          publicApplicationsReceived: newlyScreened.length,
        });
      }

      return newlyScreened.length;
    } catch (err) {
      setPublicApplyError(
        err instanceof Error ? err.message : 'Failed to sync public job applications.'
      );
      return 0;
    } finally {
      syncingPublicAppsRef.current = false;
      setIsSyncingPublicApps(false);
    }
  };

  const handlePublishPublicJobLink = async (
    existingSlug?: string
  ): Promise<PublicJobPosting | null> => {
    const isAlreadyActiveExisting = Boolean(
      existingSlug && publishedPublicJobs.some((j) => j.jobSlug === existingSlug && j.isActive)
    );
    if (!isAlreadyActiveExisting) {
      const linkQuota = checkQuota({
        resource: 'publicLinks',
        currentPublicLinksCount: publishedPublicJobs.filter((j) => j.isActive).length,
        requestedAmount: 1,
      });
      if (!linkQuota.allowed) {
        setPublicApplyError(
          linkQuota.reason ||
            `Public job apply link limit reached (${linkQuota.used}/${linkQuota.limit}). Upgrade your plan in Company Accounts.`
        );
        return null;
      }
    }

    const targetBrief = brief || createInitialBrief();
    setIsPublishingPublicJob(true);
    setPublicApplyError(null);
    try {
      const created = await publishPublicJobPosting({
        companyId: activeCompany?.companyId || null,
        userUid: user?.uid || null,
        jobSlug: existingSlug,
        brief: {
          ...targetBrief,
          company_name: activeCompany?.name || targetBrief.company_name,
        },
        cutoffScore,
        retentionDays: effectiveRetentionDays,
        isActive: true,
      });

      setPublishedPublicJobs((prev) => {
        const rest = prev.filter((j) => j.jobSlug !== created.jobSlug);
        return [created, ...rest];
      });

      const evt: AuditEvent = {
        timestamp: new Date().toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        }),
        actor: 'Recruiter',
        action: existingSlug
          ? `Updated public job apply link (${created.jobSlug})`
          : `Published public job apply link (${created.jobSlug})`,
        subject: created.jobTitle,
      };
      setEvents((prev) => [...prev, evt]);
      void recordCompanyAudit(evt);
      return created;
    } catch (err) {
      setPublicApplyError(
        err instanceof Error ? err.message : 'Could not publish public apply link.'
      );
      return null;
    } finally {
      setIsPublishingPublicJob(false);
    }
  };

  const handleTogglePublicJobActive = async (jobSlug: string, nextActive: boolean) => {
    const targetCompanyId = activeCompany?.companyId || null;
    setPublicApplyError(null);
    if (nextActive) {
      const existingJob = publishedPublicJobs.find((j) => j.jobSlug === jobSlug);
      if (!existingJob?.isActive) {
        const linkQuota = checkQuota({
          resource: 'publicLinks',
          currentPublicLinksCount: publishedPublicJobs.filter((j) => j.isActive).length,
          requestedAmount: 1,
        });
        if (!linkQuota.allowed) {
          setPublicApplyError(
            linkQuota.reason ||
              `Public job apply link limit reached (${linkQuota.used}/${linkQuota.limit}). Upgrade your plan in Company Accounts.`
          );
          return;
        }
      }
    }
    try {
      await togglePublicJobActiveStatus(targetCompanyId, jobSlug, nextActive);
      setPublishedPublicJobs((prev) =>
        prev.map((j) => (j.jobSlug === jobSlug ? { ...j, isActive: nextActive } : j))
      );
    } catch (err) {
      setPublicApplyError(
        err instanceof Error ? err.message : 'Could not update public apply link status.'
      );
    }
  };

  const handleDeletePublicJobLink = async (jobSlug: string) => {
    const targetCompanyId = activeCompany?.companyId || null;
    setPublicApplyError(null);
    try {
      await deletePublicJobPosting(targetCompanyId, jobSlug);
      setPublishedPublicJobs((prev) => prev.filter((j) => j.jobSlug !== jobSlug));
    } catch (err) {
      setPublicApplyError(
        err instanceof Error ? err.message : 'Could not delete public apply link.'
      );
    }
  };

  useEffect(() => {
    if (!authReady || !user || !isRealCompanyActive) return;
    void handleSyncPublicApplications();
  }, [authReady, user?.uid, activeCompany?.companyId, isRealCompanyActive]);

  // Hydrate Custom Company Problem Bank (Firestore + Server VM sync)
  useEffect(() => {
    if (!authReady) return;
    let cancelled = false;
    setIsLoadingProblemBank(true);
    const targetCompanyId = activeCompany?.companyId || null;

    loadCompanyProblemBank({ companyId: targetCompanyId, idToken })
      .then((list) => {
        if (!cancelled) {
          setCompanyProblemBank(list);
          if (targetCompanyId && list.length > 0) {
            void syncProblemBankToServerApi({
              companyId: targetCompanyId,
              idToken,
              problems: list,
            }).catch(() => {});
          }
        }
      })
      .catch((err) => {
        console.error('Failed to load company problem bank:', err);
      })
      .finally(() => {
        if (!cancelled) setIsLoadingProblemBank(false);
      });

    return () => {
      cancelled = true;
    };
  }, [authReady, user?.uid, activeCompany?.companyId, idToken]);

  const handleSaveProblemBankItem = async (
    draft: Omit<
      CompanyCustomProblem,
      'problemId' | 'companyId' | 'createdByUid' | 'createdAt' | 'updatedAt'
    > & {
      problemId?: string;
      createdByUid?: string;
      createdAt?: string;
    }
  ): Promise<CompanyCustomProblem> => {
    const saved = await saveCompanyCustomProblem({
      companyId: activeCompany?.companyId || null,
      userUid: user?.uid || null,
      idToken,
      draft,
    });
    setCompanyProblemBank((prev) => {
      const rest = prev.filter((p) => p.problemId !== saved.problemId);
      return [saved, ...rest];
    });
    const actorName = activeMembership?.displayName || user?.displayName || 'Recruiter';
    appendAudit(
      actorName,
      `${draft.problemId ? 'Updated' : 'Created'} custom coding problem "${saved.title}" (${saved.hiddenTests.length} hidden tests)`,
      `${saved.jobTitle} · L${saved.difficultyLevel} ${saved.difficulty}`
    );
    return saved;
  };

  const handleDeleteProblemBankItem = async (problemId: string): Promise<void> => {
    const existing = companyProblemBank.find((p) => p.problemId === problemId);
    await deleteCompanyCustomProblem({
      companyId: activeCompany?.companyId || null,
      problemId,
      idToken,
    });
    setCompanyProblemBank((prev) => prev.filter((p) => p.problemId !== problemId));
    const actorName = activeMembership?.displayName || user?.displayName || 'Recruiter';
    appendAudit(
      actorName,
      `Deleted custom coding problem "${existing?.title || problemId}"`,
      existing?.jobTitle || 'Problem Bank'
    );
  };

  // Auto-persist Hiring Brief changes when signed in
  useEffect(() => {
    if (!user || !idToken || hydratedUidRef.current !== user.uid || suppressNextSyncRef.current || !brief) {
      return;
    }
    const timer = setTimeout(() => {
      saveHiringBriefApi(idToken, brief).catch((err) => {
        console.error('Failed to save brief:', err);
      });
    }, 350);
    return () => clearTimeout(timer);
  }, [brief, user, idToken]);

  // Auto-persist Candidate changes when signed in
  useEffect(() => {
    if (!user || !idToken || hydratedUidRef.current !== user.uid || suppressNextSyncRef.current) {
      return;
    }
    const timer = setTimeout(() => {
      saveCandidatesApi(idToken, candidates).catch((err) => {
        console.error('Failed to save candidates:', err);
      });
    }, 350);
    return () => clearTimeout(timer);
  }, [candidates, user, idToken]);

  // Auto-persist Outreach Queue changes when signed in
  useEffect(() => {
    if (!user || !idToken || hydratedUidRef.current !== user.uid || suppressNextSyncRef.current) {
      return;
    }
    const timer = setTimeout(() => {
      saveOutreachDraftsApi(idToken, outreachQueue).catch((err) => {
        console.error('Failed to save outreach drafts:', err);
      });
    }, 350);
    return () => clearTimeout(timer);
  }, [outreachQueue, user, idToken]);

  // Auto-persist newly appended Audit Events across all tabs
  useEffect(() => {
    if (
      !user ||
      !idToken ||
      hydratedUidRef.current !== user.uid ||
      suppressNextSyncRef.current
    ) {
      return;
    }
    if (events.length <= persistedEventCountRef.current) {
      return;
    }
    const newEvents = events.slice(persistedEventCountRef.current);
    persistedEventCountRef.current = events.length;
    (async () => {
      for (const evt of newEvents) {
        try {
          await saveAuditEventApi(idToken, evt);
        } catch (err) {
          console.error('Failed to save audit event:', err);
        }
      }
    })();
  }, [events, user, idToken]);

  const handleLoadSamples = () => {
    const freshBrief = createInitialBrief();
    const freshInterviews = createInitialScheduledInterviews(freshBrief.job_title, freshBrief.company_name);
    const resetEvent: AuditEvent = {
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
      actor: 'System',
      action: 'Loaded realistic demo candidate evaluations',
      subject: 'Workspace Refresh',
    };
    const nextEvents = [...INITIAL_EVENTS, resetEvent];

    suppressNextSyncRef.current = true;
    setBrief(freshBrief);
    setCandidates(SAMPLE_CANDIDATES);
    setSelectedCandidateId(SAMPLE_CANDIDATES[2]?.candidate_id || SAMPLE_CANDIDATES[0]?.candidate_id || null);
    setScheduledInterviews(freshInterviews);
    setOutreachQueue(INITIAL_OUTREACH_QUEUE);
    setEvents(nextEvents);

    if (user && idToken) {
      persistedEventCountRef.current = nextEvents.length;
      seedWorkspaceRecordsApi(
        idToken,
        {
          brief: freshBrief,
          candidates: SAMPLE_CANDIDATES,
          scheduledInterviews: freshInterviews,
          outreachQueue: INITIAL_OUTREACH_QUEUE,
          events: nextEvents,
        },
        true
      )
        .catch((err) => console.error('Failed to reset saved workspace:', err))
        .finally(() => {
          setTimeout(() => {
            suppressNextSyncRef.current = false;
          }, 300);
        });
    } else {
      setTimeout(() => {
        suppressNextSyncRef.current = false;
      }, 100);
    }
  };

  const appendAudit = (actor: string, action: string, subject: string) => {
    const newEvent: AuditEvent = {
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
      actor,
      action,
      subject,
    };
    setEvents((prev) => [...prev, newEvent]);
    if (isRealCompanyActive) {
      void recordCompanyAudit(newEvent);
    }
    if (user) {
      void user
        .getIdToken()
        .then((freshTok) =>
          appendServerAuditLogApi({
            token: freshTok,
            companyId: activeCompany?.companyId || null,
            action,
            subject,
          })
        )
        .then(() => {
          setServerAuditRefreshNonce((n) => n + 1);
        })
        .catch(() => {});
    }
  };

  const handleDeleteCandidates = async (candidateIds: string[]): Promise<number> => {
    if (!permissions.canManageCandidates || candidateIds.length === 0) return 0;
    const idSet = new Set(candidateIds);
    const matching = candidates.filter((c) => idSet.has(c.candidate_id));
    if (matching.length === 0) return 0;

    const remaining = candidates.filter((c) => !idSet.has(c.candidate_id));
    setCandidates(remaining);
    setScheduledInterviews((prev) => prev.filter((item) => !idSet.has(item.candidateId)));
    setOutreachQueue((prev) => prev.filter((draft) => !idSet.has(draft.candidate_id)));
    if (selectedCandidateId && idSet.has(selectedCandidateId)) {
      setSelectedCandidateId(remaining[0]?.candidate_id || null);
    }

    if (isRealCompanyActive && activeCompany) {
      await Promise.all(
        matching.map((cand) =>
          deleteCompanyCandidateData(activeCompany.companyId, cand.candidate_id).catch(() => {})
        )
      );
    }

    const actorName = activeMembership?.displayName || user?.displayName || 'Recruiter';
    appendAudit(
      actorName,
      `Deleted ${matching.length} candidate record(s) & linked interview schedules (privacy/retention)`,
      matching
        .slice(0, 3)
        .map((c) => `${c.name} (${c.candidate_id})`)
        .join(', ')
    );
    return matching.length;
  };

  const handleUpdateCandidateConsent = (
    candidateId: string,
    consentStatus: 'granted' | 'pending' | 'withdrawn',
    talentPoolRetention?: boolean
  ) => {
    if (!permissions.canManageCandidates) return;
    const target = candidates.find((c) => c.candidate_id === candidateId);
    if (!target) return;

    const nowIso = new Date().toISOString();
    setCandidates((prev) =>
      prev.map((c) => {
        if (c.candidate_id !== candidateId) return c;
        const nextRetentionDays = c.retention_days ?? effectiveRetentionDays;
        return {
          ...c,
          consent_status: consentStatus,
          consent_granted_at:
            consentStatus === 'granted' ? c.consent_granted_at || nowIso : c.consent_granted_at,
          consent_scope: {
            automatedEvaluation: consentStatus === 'granted',
            recordingAndTranscript: c.consent_scope?.recordingAndTranscript ?? false,
            talentPoolRetention:
              talentPoolRetention !== undefined
                ? talentPoolRetention
                : c.consent_scope?.talentPoolRetention ?? false,
          },
          retention_days: nextRetentionDays,
          retention_expires_at:
            consentStatus === 'granted'
              ? c.retention_expires_at || computeRetentionExpiryIso(nowIso, nextRetentionDays)
              : c.retention_expires_at,
        };
      })
    );

    const actorName = activeMembership?.displayName || user?.displayName || 'Recruiter';
    appendAudit(
      actorName,
      `Updated candidate consent status to ${consentStatus}`,
      `${target.name} (${target.candidate_id})`
    );
  };

  const handleUpdateCandidatePilotInfo = (
    candidateId: string,
    pilotFairnessConsent: boolean,
    pilotDemographicGroup: string
  ) => {
    if (!permissions.canManageCandidates) return;
    setCandidates((prev) =>
      prev.map((c) =>
        c.candidate_id === candidateId
          ? {
              ...c,
              pilot_fairness_consent: pilotFairnessConsent,
              pilot_demographic_group: pilotDemographicGroup,
            }
          : c
      )
    );
  };

  const handlePurgeExpiredCandidates = async (): Promise<number> => {
    if (!permissions.canManageCandidates) return 0;
    const purgeIds = candidates
      .filter((cand) => {
        if (cand.consent_status === 'withdrawn') return true;
        const expiryIso =
          cand.retention_expires_at ||
          computeRetentionExpiryIso(
            cand.consent_granted_at || cand.processed_at,
            cand.retention_days ?? effectiveRetentionDays
          );
        const daysLeft = getDaysUntilRetentionExpiry(expiryIso);
        return daysLeft !== null && daysLeft <= 0;
      })
      .map((c) => c.candidate_id);

    if (purgeIds.length === 0) return 0;
    return handleDeleteCandidates(purgeIds);
  };

  const handleConfirmScheduledInterview = (scheduled: ScheduledInterview) => {
    setScheduledInterviews((prev) => [scheduled, ...prev]);
    setCandidates((prev) =>
      prev.map((c) => {
        if (c.candidate_id !== scheduled.candidateId) return c;
        return {
          ...c,
          stage: 'Interview',
          recruiter_decision: 'advance',
          decision_status: 'Advanced by recruiter',
          current_round: scheduled.roundType,
        };
      })
    );

    if (user && activeCompany && (actualRole === 'admin' || actualRole === 'recruiter')) {
      void syncCompanyInterview(activeCompany.companyId, user.uid, scheduled).catch(() => {});
    }

    if (user && idToken && hydratedUidRef.current === user.uid) {
      saveScheduledInterviewApi(idToken, scheduled).catch((err) => {
        console.error('Failed to save scheduled interview:', err);
      });
    }

    const { subject, body } = generateInterviewEmailConfirmation(scheduled);
    const platformLabel = getFormatDisplayLabel(scheduled.format);
    const draft: OutreachDraft = {
      id: `draft-${Date.now()}`,
      type: 'round',
      candidate_id: scheduled.candidateId,
      candidate_name: scheduled.candidateName,
      candidate_email: scheduled.candidateEmail,
      candidate_phone: scheduled.candidatePhone,
      round_name: scheduled.roundType,
      interview_format: `${platformLabel} (${scheduled.meetingLink})`,
      subject,
      body,
      call_script: `Hi ${scheduled.candidateName}, calling from ${scheduled.companyName} to confirm your upcoming ${scheduled.roundName} on ${scheduled.dateStr} via ${platformLabel}. Calendar invite and meeting link have been dispatched.`,
      availability: `${scheduled.dateStr} at ${scheduled.startTime} EST`,
      status: 'Sent / Dispatched',
      sent_at: new Date().toISOString(),
      reminder_days: 3,
      response_status: 'waiting',
    };
    setOutreachQueue((prev) => [draft, ...prev]);
    appendAudit(
      scheduled.isRealGoogleCalendarEvent ? 'Google Calendar & Meet' : 'Scheduler',
      `Scheduled ${scheduled.durationMinutes}m ${scheduled.roundName} (${platformLabel}${scheduled.isRealGoogleCalendarEvent ? ' · synced to Google Calendar' : ''}) on ${scheduled.dateStr} at ${scheduled.startTime}`,
      `${scheduled.candidateName} (${scheduled.candidateId})`
    );
  };

  const handleUpdateScheduledInterview = (updated: ScheduledInterview) => {
    setScheduledInterviews((prev) =>
      prev.map((item) => (item.id === updated.id ? updated : item))
    );
    if (user && activeCompany && (actualRole === 'admin' || actualRole === 'recruiter')) {
      void syncCompanyInterview(activeCompany.companyId, user.uid, updated).catch(() => {});
    }
    if (user && idToken && hydratedUidRef.current === user.uid) {
      saveScheduledInterviewApi(idToken, updated).catch((err) => {
        console.error('Failed to update scheduled interview:', err);
      });
    }
    appendAudit(
      updated.isRealGoogleCalendarEvent ? 'Google Calendar' : 'Scheduler',
      `Rescheduled ${updated.roundName} to ${updated.dateStr} at ${updated.startTime}`,
      `${updated.candidateName} (${updated.candidateId})`
    );
  };

  const handleCancelScheduledInterview = (interviewId: string) => {
    const target = scheduledInterviews.find((item) => item.id === interviewId);
    if (!target) return;
    const cancelled: ScheduledInterview = {
      ...target,
      status: 'Cancelled',
    };
    setScheduledInterviews((prev) =>
      prev.map((item) => (item.id === interviewId ? cancelled : item))
    );
    if (user && activeCompany && (actualRole === 'admin' || actualRole === 'recruiter')) {
      void syncCompanyInterview(activeCompany.companyId, user.uid, cancelled).catch(() => {});
    }
    if (user && idToken && hydratedUidRef.current === user.uid) {
      saveScheduledInterviewApi(idToken, cancelled).catch((err) => {
        console.error('Failed to persist cancelled interview:', err);
      });
    }
    appendAudit(
      target.isRealGoogleCalendarEvent ? 'Google Calendar' : 'Scheduler',
      `Cancelled ${target.roundName} scheduled for ${target.dateStr} at ${target.startTime}`,
      `${target.candidateName} (${target.candidateId})`
    );
  };

  const handleLaunchOnlineInterview = (interview: ScheduledInterview) => {
    setSelectedCandidateId(interview.candidateId);
    setActiveScheduledSessionId(interview.id);
    setActiveTab('interview');
    appendAudit(
      'Recruiter',
      `Opened AI Online Interview Room for scheduled ${getFormatDisplayLabel(interview.format)}`,
      `${interview.candidateName} (${interview.candidateId})`
    );
  };

  const handleRegisterGuestInvite = (invite: GuestInviteSummary) => {
    const isBrandNewInvite = !guestInvites.some((i) => i.token === invite.token);
    if (isBrandNewInvite) {
      void recordUsageMetric({ aiInterviewsConducted: 1 });
    }
    setGuestInvites((prev) => [invite, ...prev.filter((i) => i.token !== invite.token)]);
    if (!idToken && typeof window !== 'undefined') {
      try {
        const raw = window.localStorage.getItem('recruiter_preview_guest_tokens');
        const existing: string[] = raw ? JSON.parse(raw) : [];
        const updated = [invite.token, ...existing.filter((t) => t !== invite.token)].slice(0, 30);
        window.localStorage.setItem('recruiter_preview_guest_tokens', JSON.stringify(updated));
      } catch {
        // ignore storage quota issues
      }
    }
  };

  const handleSaveInterviewFeedback = (candidateId: string, feedback: InterviewRoundFeedback) => {
    setCandidates((prev) =>
      prev.map((c) => {
        if (c.candidate_id !== candidateId) return c;
        const currentReports = c.interview_feedback_reports || [];
        const existsIdx = currentReports.findIndex((r) => r.id === feedback.id);
        const updatedReports =
          existsIdx >= 0
            ? currentReports.map((r) => (r.id === feedback.id ? { ...r, ...feedback } : r))
            : [feedback, ...currentReports];

        // Only Recruiters & Admins (never Interviewers) may update candidate stage or decisionStatus
        let nextStage = c.stage;
        let nextDecisionStatus = c.decision_status;
        if (permissions.canManageCandidates) {
          if (isSystemAutopilot) {
            if (feedback.overallRecommendation === 'Strong Hire') {
              nextStage = 'Offered';
              nextDecisionStatus = 'Hired by recruiter';
            } else if (feedback.overallRecommendation === 'No Hire') {
              nextStage = 'Rejected';
              nextDecisionStatus = 'Not proceeding (recruiter decision)';
            } else if (!nextStage || nextStage === 'Screening' || nextStage === 'Technical') {
              nextStage = 'Interview';
              nextDecisionStatus = 'Advanced by recruiter';
            }
          } else if (c.stage === 'Screening') {
            nextStage = 'Interview';
          }
        }

        return {
          ...c,
          interview_feedback_reports: updatedReports,
          stage: nextStage,
          decision_status: nextDecisionStatus,
        };
      })
    );
  };

  const handleUpdateCandidateResume = (
    candidateId: string,
    payload: { resumeText: string; fileName?: string }
  ) => {
    const cleanText = payload.resumeText.trim();
    if (!cleanText) return;
    const requiredSkills = (brief?.requirements || '')
      .split(/[\n,;]+/)
      .map((s) => s.trim())
      .filter(Boolean);

    setCandidates((prev) =>
      prev.map((c) => {
        if (c.candidate_id !== candidateId) return c;
        const reScreened = recruitmentAgent.screenResume(
          c.name,
          c.email,
          cleanText,
          c.detected_title || c.role,
          requiredSkills,
          c.digital_profile_sources || [],
          c.memory_consent ?? true,
          c.phone,
          brief,
          payload.fileName
        );
        const nextRole = reScreened.detected_title || c.role;
        const updatedCand: Candidate = {
          ...c,
          name: c.name,
          email: reScreened.email || c.email,
          phone: reScreened.phone || c.phone,
          role: nextRole,
          detected_title: reScreened.detected_title || nextRole,
          resume_text: cleanText,
          resume_profile: reScreened.resume_profile,
          extracted_skills: reScreened.extracted_skills,
          skill_scores: reScreened.skill_scores,
          strengths: reScreened.strengths,
          missing_skills: reScreened.missing_skills,
          work_highlights: reScreened.work_highlights,
          education_summary: reScreened.education_summary,
          experience_years: reScreened.experience_years,
          summary_excerpt: reScreened.summary_excerpt,
          location: reScreened.location || c.location,
          source_file_name: payload.fileName || reScreened.source_file_name || c.source_file_name,
          ats_score: reScreened.ats_score,
          ats_analysis: reScreened.ats_analysis,
          persona: reScreened.persona || c.persona,
          overall_score: reScreened.overall_score,
          dimension_scores: reScreened.dimension_scores,
          dimension_evidence: reScreened.dimension_evidence,
          detailed_weaknesses: reScreened.detailed_weaknesses,
          digital_profile_sources: reScreened.digital_profile_sources,
        };
        updatedCand.ai_insights = buildLocalResumeInsights(updatedCand, brief);
        return updatedCand;
      })
    );

    const parsedPreview = parseResumeText(cleanText, requiredSkills, payload.fileName);
    const stackPreview =
      parsedPreview.extractedSkills.slice(0, 5).join(', ') ||
      parsedPreview.detectedTitle ||
      'Updated stack';
    appendAudit(
      'Self-Adapting Coding Agent',
      `Updated candidate resume & re-adapted tech stack (${parsedPreview.detectedTitle || stackPreview})`,
      candidateId
    );
  };

  const handleSaveCodingArenaResult = (
    candidateId: string,
    arenaSummary: CodingArenaSummary
  ) => {
    setCandidates((prev) =>
      prev.map((c) => {
        if (c.candidate_id !== candidateId) return c;
        const isCancelled = arenaSummary.sessionStatus === 'cancelled_cheating';
        const lastAttempt = arenaSummary.attempts[arenaSummary.attempts.length - 1];

        const codingReportId = `fb-coding-arena-${candidateId}`;
        const existingReports = c.interview_feedback_reports || [];
        const ratingOutOf10 = isCancelled
          ? 1
          : Math.max(1, Math.min(10, Number((arenaSummary.totalScore / 10).toFixed(1))));

        const feedbackEntry: InterviewRoundFeedback = {
          id: codingReportId,
          candidateId: c.candidate_id,
          candidateName: c.name,
          interviewerName: 'AI Coding Arena & Vision Proctor',
          interviewerRole: 'Automated Coding Interview Agent',
          roundName: `Live Coding Arena (${arenaSummary.domainLabel})`,
          roundType: 'coding',
          interviewDate: arenaSummary.completedAt.slice(0, 10),
          durationMinutes: Math.max(1, Math.round(arenaSummary.totalDurationSec / 60)),
          rawNotes: isCancelled
            ? `TEST CANCELLED (Cheating/Integrity Policy Violation): ${arenaSummary.cancellationReason || 'Proctor violation'}`
            : `Solved ${arenaSummary.solvedCount}/${arenaSummary.attemptedCount} problems (Peak: ${arenaSummary.highestDifficultyCleared}, ${arenaSummary.arenaPoints} pts, Score: ${arenaSummary.totalScore}/100).`,
          ratings: {
            technicalDepth: ratingOutOf10,
            problemSolvingSpeed: isCancelled
              ? 1
              : Math.max(
                  1,
                  Math.min(10, Number((arenaSummary.solvedCount >= 2 ? 9.0 : ratingOutOf10).toFixed(1)))
                ),
            systemArchitecture: ratingOutOf10,
            communicationClarity: isCancelled ? 1 : 8.0,
            cultureAndLeadership: isCancelled ? 1 : 8.0,
          },
          overallRecommendation: isCancelled
            ? 'No Hire'
            : arenaSummary.totalScore >= 82
              ? 'Strong Hire'
              : arenaSummary.totalScore >= 68
                ? 'Hire'
                : arenaSummary.totalScore >= 52
                  ? 'Lean Hire'
                  : 'No Hire',
          createdAt: arenaSummary.completedAt,
          updatedAt: arenaSummary.completedAt,
        };

        const hasExistingCoding = existingReports.some((r) => r.id === codingReportId);
        const updatedReports = hasExistingCoding
          ? existingReports.map((r) => (r.id === codingReportId ? feedbackEntry : r))
          : [feedbackEntry, ...existingReports];

        let nextStage = c.stage;
        let nextDecisionStatus = c.decision_status;
        if (permissions.canManageCandidates && isSystemAutopilot) {
          if (isCancelled) {
            nextStage = 'Rejected';
            nextDecisionStatus = 'Not proceeding (recruiter decision)';
          } else if (arenaSummary.totalScore >= 72 && (!nextStage || nextStage === 'Screening' || nextStage === 'Technical')) {
            nextStage = 'Interview';
            nextDecisionStatus = 'Advanced by recruiter';
          }
        }

        const nextSafetyWarnings = isCancelled
          ? Array.from(
              new Set([
                ...(c.safety_warnings || []),
                `Coding test cancelled: ${arenaSummary.cancellationReason || 'Proctoring violation'}`,
              ])
            )
          : c.safety_warnings;

        return {
          ...c,
          stage: nextStage,
          decision_status: nextDecisionStatus,
          safety_warnings: nextSafetyWarnings,
          interview_feedback_reports: updatedReports,
          rounds: {
            ...c.rounds,
            coding: {
              ...c.rounds.coding,
              candidate_submission:
                lastAttempt?.codeSnapshot || c.rounds.coding?.candidate_submission,
              decision: isCancelled || arenaSummary.totalScore < 50 ? 'not_proceeding' : 'pass',
              evaluation: {
                score: isCancelled ? 0 : arenaSummary.totalScore,
                correctness: isCancelled
                  ? `Cancelled: ${arenaSummary.cancellationReason || 'Integrity violation'}`
                  : `${arenaSummary.testsPassedTotal}/${arenaSummary.testsTotal} unit tests passed across ${arenaSummary.attemptedCount} runtime challenge(s).`,
                approach: `${arenaSummary.domainLabel} — Peak difficulty cleared: ${arenaSummary.highestDifficultyCleared}`,
                complexity: lastAttempt?.estimatedTimeComplexity || 'Verified in Node V8 VM',
                strengths: isCancelled
                  ? []
                  : [
                      `Solved ${arenaSummary.solvedCount} runtime challenge(s) (${arenaSummary.arenaPoints} arena points)`,
                    ],
                improvement_areas: isCancelled
                  ? [arenaSummary.cancellationReason || 'Proctoring violation caused automatic termination']
                  : [],
              },
              arenaSummary,
            },
          },
        };
      })
    );
  };

  const handleSaveSystemDesignResult = (
    candidateId: string,
    summary: SystemDesignWhiteboardSummary
  ) => {
    setCandidates((prev) =>
      prev.map((c) => {
        if (c.candidate_id !== candidateId) return c;
        const evalReport = summary.evaluation;
        const reportId = `fb-sysdesign-${candidateId}`;
        const existingReports = c.interview_feedback_reports || [];
        const ratingOutOf10 = Math.max(
          1,
          Math.min(10, Number((evalReport.totalScore / 10).toFixed(1)))
        );

        const feedbackEntry: InterviewRoundFeedback = {
          id: reportId,
          candidateId: c.candidate_id,
          candidateName: c.name,
          interviewerName: 'AI System Design Architect Agent',
          interviewerRole: 'Distributed Systems & Architecture Evaluator',
          roundName: `System Design Whiteboard (${summary.promptTitle})`,
          roundType: 'system_design',
          interviewDate: summary.completedAt.slice(0, 10),
          durationMinutes: Math.max(1, Math.round(summary.durationSec / 60)),
          rawNotes: `${evalReport.calibratedLevel} — ${evalReport.summaryVerdict} (${summary.nodes.length} nodes, ${summary.edges.length} links).`,
          ratings: {
            technicalDepth: Math.max(1, Math.min(10, Number((evalReport.dataModelingScore / 10).toFixed(1)))),
            problemSolvingSpeed: Math.max(1, Math.min(10, Number((evalReport.tradeoffScore / 10).toFixed(1)))),
            systemArchitecture: ratingOutOf10,
            communicationClarity: Math.max(1, Math.min(10, Number((evalReport.tradeoffScore / 10).toFixed(1)))),
            cultureAndLeadership: 8.0,
          },
          overallRecommendation:
            evalReport.totalScore >= 82
              ? 'Strong Hire'
              : evalReport.totalScore >= 68
                ? 'Hire'
                : evalReport.totalScore >= 52
                  ? 'Lean Hire'
                  : 'No Hire',
          createdAt: summary.completedAt,
          updatedAt: summary.completedAt,
        };

        const hasExisting = existingReports.some((r) => r.id === reportId);
        const updatedReports = hasExisting
          ? existingReports.map((r) => (r.id === reportId ? feedbackEntry : r))
          : [feedbackEntry, ...existingReports];

        return {
          ...c,
          interview_feedback_reports: updatedReports,
          rounds: {
            ...c.rounds,
            system_design: {
              whiteboardSummary: summary,
              decision: evalReport.totalScore >= 55 ? 'pass' : 'not_proceeding',
              notes: evalReport.summaryVerdict,
            },
          },
        };
      })
    );
  };

  // Autonomous Watchdog: Sync completed Guest Portal interviews directly into candidate profiles even across tabs
  useEffect(() => {
    if (!isSystemAutopilot || !autopilotPolicy.autoSyncGuestWatchdog) return;
    let cancelled = false;

    const runWatchdog = async () => {
      try {
        let fetched: GuestInviteSummary[] = [];
        if (idToken) {
          fetched = await fetchRecruiterGuestInvitesApi(idToken);
        } else if (typeof window !== 'undefined') {
          const raw = window.localStorage.getItem('recruiter_preview_guest_tokens');
          const tokens: string[] = raw ? JSON.parse(raw) : [];
          const combined = Array.from(new Set([...tokens, ...guestInvites.map((g) => g.token)]));
          if (combined.length > 0) {
            fetched = await fetchPreviewGuestInvitesApi(combined);
          }
        }
        if (cancelled || fetched.length === 0) return;

        setGuestInvites((prev) => {
          const byToken = new Map(prev.map((i) => [i.token, i]));
          fetched.forEach((f) => byToken.set(f.token, f));
          return Array.from(byToken.values());
        });

        const newlyCompleted = fetched.filter(
          (inv) => inv.status === 'completed' && !syncedGuestTokensRef.current.has(inv.token)
        );
        for (const inv of newlyCompleted) {
          if (cancelled) break;
          try {
            const detail = await fetchGuestInviteFeedbackApi(inv.token, idToken);
            syncedGuestTokensRef.current.add(inv.token);
            if (detail.candidateId) {
              handleSaveInterviewFeedback(detail.candidateId, detail.feedbackReport);
              if (detail.submission?.consent) {
                const subConsent = detail.submission.consent;
                setCandidates((prev) =>
                  prev.map((c) =>
                    c.candidate_id === detail.candidateId
                      ? {
                          ...c,
                          consent_status: subConsent.automatedEvaluation ? 'granted' : 'pending',
                          consent_granted_at: subConsent.consentedAt,
                          consent_scope: {
                            automatedEvaluation: subConsent.automatedEvaluation,
                            recordingAndTranscript: subConsent.recordingAndTranscript,
                            talentPoolRetention: subConsent.talentPoolRetention,
                          },
                          retention_days: effectiveRetentionDays,
                          retention_expires_at: computeRetentionExpiryIso(
                            subConsent.consentedAt,
                            effectiveRetentionDays
                          ),
                        }
                      : c
                  )
                );
              }
              setAutopilotActionsCount((n) => n + 1);
              appendAudit(
                'Autopilot Watchdog',
                `Auto-synced submitted guest interview & updated stage (${detail.feedbackReport.overallRecommendation}, Trust: ${detail.submission.integrity.trustIndex}%)`,
                `${detail.candidateName} (${detail.candidateId})`
              );
            }
          } catch {
            // already handled or waiting
          }
        }
      } catch {
        // non-fatal background check
      }
    };

    void runWatchdog();
    const timer = setInterval(() => {
      void runWatchdog();
    }, 25000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [isSystemAutopilot, autopilotPolicy.autoSyncGuestWatchdog, idToken]);

  const handleRunAgentsTest = async () => {
    if (isTestingAgents) return;
    setIsTestingAgents(true);
    setOrchestraError(null);
    try {
      const report = await runLiveAgentsDiagnosticsTest(true);
      setAgentMeshHealth(report);
      appendAudit(
        'Agent Diagnostics',
        `Tested ${report.agents.length} agents (${report.summaryHeadline})`,
        'System Mesh'
      );
    } catch (err: unknown) {
      setOrchestraError(
        err instanceof Error ? err.message : 'Failed to run live agent health test.'
      );
    } finally {
      setIsTestingAgents(false);
    }
  };

  const handleRunMasterOrchestra = async () => {
    if (isRunningMasterOrchestra || candidates.length === 0) return;
    setIsRunningMasterOrchestra(true);
    setOrchestraError(null);

    try {
      const activeBrief: HiringBrief = brief || createInitialBrief();
      const report = await conductMasterAgentOrchestra({
        brief: activeBrief,
        candidates,
        outreachQueue,
        scheduledInterviews,
        guestInvites,
        cutoffScore,
        autoIssueGuestLinks: autopilotPolicy.autoIssueGuestLinks,
        autoDraftOutreach: autopilotPolicy.autoDraftOutreach,
        idToken,
        recruiterName: user?.displayName || user?.email || 'Hiring Team',
      });

      setAgentMeshHealth(report.healthReport);

      if (brief && !brief.status.includes('Approved')) {
        setBrief({
          ...brief,
          status: 'Approved by recruiter — publishing integration required',
        });
      }

      const directiveMap = new Map(
        report.pipelineResult.candidateDirectives.map((d) => [d.candidateId, d])
      );
      let actionsAppliedCount =
        report.enrichedCandidateCount + report.codeVerifiedCount;

      const updatedCandidates = report.enrichedCandidates.map((c) => {
        const dir = directiveMap.get(c.candidate_id);
        if (!dir) return c;
        const prevStage = resolveCandidateStage(c);
        let nextDecisionStatus = c.decision_status;
        let nextRecruiterDecision = c.recruiter_decision;
        let nextRound = c.current_round;

        if (dir.targetStage === 'Offered') {
          nextDecisionStatus = 'Hired by recruiter';
          nextRecruiterDecision = 'advance';
        } else if (dir.targetStage === 'Rejected') {
          nextDecisionStatus = 'Not proceeding (recruiter decision)';
          nextRecruiterDecision = 'reject';
        } else if (dir.targetStage === 'Technical') {
          nextDecisionStatus = 'Advanced by recruiter';
          nextRecruiterDecision = 'advance';
          nextRound = 'coding';
        } else if (dir.targetStage === 'Interview') {
          nextDecisionStatus = 'Advanced by recruiter';
          nextRecruiterDecision = 'advance';
          nextRound = 'technical';
        }

        let updatedRounds = c.rounds;
        if (dir.assignCodingChallenge && !c.rounds?.coding?.challenge) {
          const challenge = recruitmentAgent.generateCodingChallenge(
            activeBrief.job_title,
            'Medium'
          );
          updatedRounds = {
            ...c.rounds,
            coding: {
              ...c.rounds.coding,
              challenge_version: (c.rounds.coding?.challenge_version || 0) + 1,
              challenge,
              candidate_submission:
                c.rounds.coding?.candidate_submission || challenge.starter_code,
            },
          };
        }

        if (
          prevStage !== dir.targetStage ||
          (dir.assignCodingChallenge && !c.rounds?.coding?.challenge)
        ) {
          actionsAppliedCount += 1;
        }

        return {
          ...c,
          stage: dir.targetStage,
          decision_status: nextDecisionStatus,
          recruiter_decision: nextRecruiterDecision,
          current_round: nextRound,
          rounds: updatedRounds,
        };
      });

      setCandidates(updatedCandidates);

      const completedGuestIds = new Set(
        guestInvites.filter((g) => g.status === 'completed').map((g) => g.candidateId)
      );
      const executionLogs: ExecutedDirectiveLogItem[] = [];
      const newDrafts: OutreachDraft[] = [];

      for (const dir of report.pipelineResult.candidateDirectives) {
        const cand = updatedCandidates.find((c) => c.candidate_id === dir.candidateId);
        if (!cand) continue;
        const fromStage = resolveCandidateStage(cand);

        const existingActiveLink = guestInvites.find(
          (i) => i.candidateId === cand.candidate_id && i.status === 'active'
        )?.portalUrl;

        let mintedUrl: string | undefined = existingActiveLink;
        if (
          dir.shouldGenerateGuestLink &&
          autopilotPolicy.autoIssueGuestLinks &&
          !existingActiveLink &&
          !completedGuestIds.has(cand.candidate_id)
        ) {
          try {
            const created = await createGuestInviteApi(
              {
                candidateId: cand.candidate_id,
                candidateName: cand.name,
                candidateEmail: cand.email,
                companyName: activeBrief.company_name,
                targetRole: activeBrief.job_title,
                roundType: dir.recommendedRoundType,
                resumeSummary: cand.ai_insights?.briefSummary,
                candidateSkills:
                  cand.extracted_skills || Object.keys(cand.skill_scores || {}),
                missingSkills: cand.missing_skills,
              },
              idToken
            );
            handleRegisterGuestInvite(created.invite);
            mintedUrl = created.invite.portalUrl;
            actionsAppliedCount += 1;
          } catch {
            // non-fatal if guest link minting fails
          }
        }

        let outreachQueued = false;
        let gmailSent = false;
        const alreadyQueued = outreachQueue.some(
          (d) =>
            d.candidate_id === cand.candidate_id &&
            d.type === (dir.outreachType === 'rejection' ? 'rejection' : 'progress')
        );

        if (
          dir.shouldQueueOutreach &&
          autopilotPolicy.autoDraftOutreach &&
          dir.outreachType !== 'none' &&
          !alreadyQueued
        ) {
          const finalBody = mintedUrl
            ? dir.outreachBody.includes('[GUEST_PORTAL_LINK]')
              ? dir.outreachBody.replace('[GUEST_PORTAL_LINK]', mintedUrl)
              : `${dir.outreachBody}\n\nYour Locked Candidate Interview Link (48h validity):\n${mintedUrl}`
            : dir.outreachBody.replace('[GUEST_PORTAL_LINK]', '').trim();

          let draftObj: OutreachDraft = {
            id: `draft-orch-${Date.now()}-${cand.candidate_id}`,
            type: dir.outreachType === 'rejection' ? 'rejection' : 'progress',
            candidate_id: cand.candidate_id,
            candidate_name: cand.name,
            candidate_email: cand.email,
            candidate_phone: cand.phone,
            round_name:
              dir.recommendedRoundType === 'coding'
                ? 'coding'
                : dir.recommendedRoundType === 'behavioral'
                  ? 'hr'
                  : 'technical',
            interview_format: mintedUrl
              ? `Locked AI Guest Portal (${dir.recommendedRoundType})`
              : `${dir.targetStage} Stage Update`,
            subject: dir.outreachSubject,
            body: finalBody,
            call_script: `Hi ${cand.name}, calling from ${activeBrief.company_name} with an update on your ${activeBrief.job_title} application.`,
            availability: mintedUrl ? '48-hour AI Guest Portal' : 'Upcoming weekdays',
            status: 'Draft — not sent or scheduled',
            delivery_channel: 'queue',
          };

          if (
            autopilotPolicy.autoSendGmailWhenConnected &&
            gmailAccessToken &&
            isValidEmailAddress(cand.email)
          ) {
            try {
              const sentRes = await sendCandidateEmailViaGmail({
                to: cand.email,
                subject: draftObj.subject,
                body: draftObj.body,
                accessToken: gmailAccessToken,
              });
              gmailSent = true;
              draftObj = {
                ...draftObj,
                status: 'Sent / Dispatched',
                sent_at: new Date().toISOString(),
                reminder_days: 3,
                response_status: 'waiting',
                delivery_channel: 'gmail',
                gmail_message_id: sentRes.id,
              };
            } catch (gmailErr) {
              if (gmailErr instanceof GmailAuthError) {
                clearGmailAccessToken();
              }
            }
          }

          newDrafts.push(draftObj);
          outreachQueued = true;
          actionsAppliedCount += 1;
        }

        executionLogs.push({
          candidateId: cand.candidate_id,
          candidateName: cand.name,
          fromStage,
          toStage: dir.targetStage,
          action: dir.action,
          rationale: dir.rationale,
          codingAssigned: Boolean(dir.assignCodingChallenge && !cand.rounds?.coding?.challenge),
          guestLinkUrl: mintedUrl,
          outreachQueued,
          gmailSent,
        });
      }

      if (newDrafts.length > 0) {
        setOutreachQueue((prev) => [...newDrafts, ...prev]);
      }

      setMasterOrchestraReport(report);
      setExecutedOrchestraDirectives(executionLogs);
      setAutopilotActionsCount((n) => n + Math.max(1, actionsAppliedCount));
      appendAudit(
        'Master Agent Orchestra',
        `Completed 5-stage connected orchestra (${report.totalDurationMs}ms, ${executionLogs.length} candidates routed, ${report.enrichedCandidateCount} enriched, ${report.codeVerifiedCount} code verified)`,
        activeBrief.job_title
      );
    } catch (err: unknown) {
      setOrchestraError(
        err instanceof Error ? err.message : 'Failed to conduct Master Agent Orchestra.'
      );
    } finally {
      setIsRunningMasterOrchestra(false);
    }
  };

  // Sync brief status updates into Firestore Company Workspace when active
  useEffect(() => {
    if (!user || !activeCompany || !brief) return;
    if (actualRole !== 'admin' && actualRole !== 'recruiter') return;
    const timer = setTimeout(() => {
      void updateCompanyDetails({
        activeJobTitle: brief.job_title,
        briefStatus: brief.status,
      }).catch(() => {});
    }, 600);
    return () => clearTimeout(timer);
  }, [brief?.job_title, brief?.status, user?.uid, activeCompany?.companyId, actualRole]);

  // Redirect Interviewer away from Agent Orchestra tab if role changes
  useEffect(() => {
    if (effectiveRole === 'interviewer' && activeTab === 'architecture') {
      setActiveTab('workflow');
    }
  }, [effectiveRole, activeTab]);

  // Enforce automatic retention purge once per company hydration when enabled
  useEffect(() => {
    if (
      !user ||
      !activeCompany ||
      !isRealCompanyActive ||
      !permissions.canManageCandidates ||
      companyHydratedIdRef.current !== activeCompany.companyId ||
      activeCompany.autoDeleteExpiredCandidates === false
    ) {
      return;
    }
    const key = `${activeCompany.companyId}:${effectiveRetentionDays}`;
    if (retentionCheckedCompanyRef.current === key) return;
    retentionCheckedCompanyRef.current = key;

    const expiredIds = candidates
      .filter((cand) => {
        if (cand.consent_status === 'withdrawn') return true;
        if (!cand.retention_expires_at) return false;
        const daysLeft = getDaysUntilRetentionExpiry(cand.retention_expires_at);
        return daysLeft !== null && daysLeft <= 0;
      })
      .map((c) => c.candidate_id);

    if (expiredIds.length > 0) {
      void handleDeleteCandidates(expiredIds);
    }
  }, [
    user?.uid,
    activeCompany?.companyId,
    activeCompany?.autoDeleteExpiredCandidates,
    effectiveRetentionDays,
    isRealCompanyActive,
    permissions.canManageCandidates,
    candidates.length,
  ]);

  const handleCreateDatabaseBackup = async (
    label?: string,
    triggerType: BackupTriggerType = 'manual'
  ): Promise<CompanyDatabaseBackupRecord | null> => {
    if (!permissions.canManageBackups) return null;
    setIsCreatingBackup(true);
    try {
      const actorName =
        activeMembership?.displayName || user?.displayName || user?.email || 'Recruiter';
      const created = await createCompanyBackup({
        companyId: activeCompany?.companyId || null,
        companyName: activeCompany?.name || brief?.company_name || 'Company Workspace',
        userUid: user?.uid || 'local-user',
        userName: actorName,
        userRole: actualRole,
        label:
          label?.trim() ||
          (triggerType === 'scheduled'
            ? `Automated Checkpoint (${new Date().toLocaleDateString()})`
            : `Manual Snapshot (${new Date().toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
              })})`),
        triggerType,
        brief,
        cutoffScore,
        candidates,
        scheduledInterviews,
        outreachQueue,
        retentionDays: effectiveRetentionDays,
        autoDeleteExpiredCandidates: activeCompany?.autoDeleteExpiredCandidates ?? true,
        retentionCount:
          activeCompany?.backupRetentionCount ?? DEFAULT_BACKUP_RETENTION_COUNT,
        canDeleteBackups: permissions.canDeleteBackups,
      });

      const refreshed = await loadCompanyBackups(activeCompany?.companyId || null).catch(
        () => null
      );
      setCompanyBackups(
        refreshed && refreshed.length > 0 ? refreshed : [created, ...companyBackups]
      );
      setStorageSyncStatus((prev) => ({
        ...prev,
        lastBackupAt: created.createdAt || new Date().toISOString(),
      }));
      appendAudit(
        actorName,
        `Created ${triggerType} database backup (${created.counts.candidates} candidates, SHA-256 verified)`,
        created.label
      );
      return created;
    } finally {
      setIsCreatingBackup(false);
    }
  };

  const handleRestoreDatabaseBackup = async (
    snapshot: CompanyBackupSnapshotPayload,
    sourceLabel: string
  ): Promise<{ restoredCandidates: number; restoredInterviews: number }> => {
    if (!permissions.canRestoreBackups) {
      throw new Error('Only Company Admins can execute point-in-time database restores.');
    }
    setIsRestoringBackup(true);
    try {
      const actorName =
        activeMembership?.displayName || user?.displayName || user?.email || 'Admin';

      // 1. Capture pre-restore safety checkpoint automatically
      await createCompanyBackup({
        companyId: activeCompany?.companyId || null,
        companyName: activeCompany?.name || brief?.company_name || 'Company Workspace',
        userUid: user?.uid || 'local-user',
        userName: actorName,
        userRole: actualRole,
        label: `Pre-restore Safety Backup (before "${sourceLabel.slice(0, 60)}")`,
        triggerType: 'pre_restore',
        brief,
        cutoffScore,
        candidates,
        scheduledInterviews,
        outreachQueue,
        retentionDays: effectiveRetentionDays,
        autoDeleteExpiredCandidates: activeCompany?.autoDeleteExpiredCandidates ?? true,
        retentionCount:
          activeCompany?.backupRetentionCount ?? DEFAULT_BACKUP_RETENTION_COUNT,
        canDeleteBackups: permissions.canDeleteBackups,
      });

      // 2. Apply snapshot to React state cleanly
      const nextBrief = (snapshot.brief as unknown as HiringBrief | null) || null;
      const nextCutoff = Math.max(
        0,
        Math.min(100, Math.round(Number(snapshot.cutoffScore) || 75))
      );
      const nextCandidates = (snapshot.candidates || []) as unknown as Candidate[];
      const nextInterviews = (snapshot.scheduledInterviews || []) as unknown as ScheduledInterview[];
      const nextOutreach = (snapshot.outreachQueue || []) as unknown as OutreachDraft[];

      suppressNextSyncRef.current = true;
      if (nextBrief) setBrief(nextBrief);
      setCutoffScore(nextCutoff);
      setCandidates(nextCandidates);
      setSelectedCandidateId(nextCandidates[0]?.candidate_id || null);
      setScheduledInterviews(nextInterviews);
      setOutreachQueue(nextOutreach);

      // 3. Commit restored state to Firestore + update hash caches
      const nextRev = storageRevisionRef.current + 1;
      let restoredCandidates = nextCandidates.length;
      let restoredInterviews = nextInterviews.length;
      let syncedAt = new Date().toISOString();

      if (activeCompany && user) {
        const res = await restoreWorkspaceSnapshotToFirestore({
          companyId: activeCompany.companyId,
          userUid: user.uid,
          snapshot,
          nextRevision: nextRev,
        });
        restoredCandidates = res.restoredCandidates;
        restoredInterviews = res.restoredInterviews;
        syncedAt = res.lastSyncedAt;
      }

      storageRevisionRef.current = nextRev;
      const candHashes = new Map<string, string>();
      nextCandidates.forEach((c) => candHashes.set(c.candidate_id, computeFastStateHash(c)));
      lastSyncedCandidateHashesRef.current = candHashes;

      const ivHashes = new Map<string, string>();
      nextInterviews.forEach((iv) => ivHashes.set(iv.id, computeFastStateHash(iv)));
      lastSyncedInterviewHashesRef.current = ivHashes;

      lastWorkspaceStateHashRef.current = computeFastStateHash({
        brief: nextBrief,
        cutoffScore: nextCutoff,
        outreachQueue: nextOutreach,
        cLen: nextCandidates.length,
        iLen: nextInterviews.length,
      });

      saveWorkspaceStateLocal(activeCompany?.companyId || null, {
        brief: nextBrief,
        cutoffScore: nextCutoff,
        candidates: nextCandidates,
        scheduledInterviews: nextInterviews,
        outreachQueue: nextOutreach,
        storageRevision: nextRev,
        lastSyncedAt: syncedAt,
      });

      const refreshedBackups = await loadCompanyBackups(activeCompany?.companyId || null).catch(
        () => companyBackups
      );
      setCompanyBackups(refreshedBackups);
      setStorageSyncStatus({
        syncState: activeCompany ? 'synced' : 'local',
        storageBackend: activeCompany ? 'firestore' : 'local_preview',
        lastSyncedAt: syncedAt,
        storageRevision: nextRev,
        error: null,
        lastBackupAt: refreshedBackups[0]?.createdAt || syncedAt,
      });

      appendAudit(
        actorName,
        `Restored company database to "${sourceLabel}" (${restoredCandidates} candidates, ${restoredInterviews} interviews)`,
        activeCompany?.name || 'Workspace Restore'
      );

      setTimeout(() => {
        suppressNextSyncRef.current = false;
      }, 350);

      return { restoredCandidates, restoredInterviews };
    } finally {
      setIsRestoringBackup(false);
    }
  };

  const handleDeleteDatabaseBackup = async (backupId: string) => {
    if (!permissions.canDeleteBackups) return;
    await deleteCompanyBackup(activeCompany?.companyId || null, backupId);
    setCompanyBackups((prev) => prev.filter((b) => b.backupId !== backupId));
    appendAudit(
      activeMembership?.displayName || user?.displayName || 'Admin',
      'Deleted archived database backup snapshot',
      backupId
    );
  };

  const handleVerifyStorageIntegrity = async (): Promise<StorageIntegrityReport> => {
    const report = await verifyFirestoreStorageHealth(
      activeCompany?.companyId || null,
      companyBackups
    );
    setLatestIntegrityReport(report);
    return report;
  };

  // Automatic 24-hour checkpoint backup once per hydrated company workspace
  useEffect(() => {
    if (
      !user ||
      !activeCompany ||
      !isRealCompanyActive ||
      !permissions.canManageBackups ||
      isLoadingBackups ||
      companyHydratedIdRef.current !== activeCompany.companyId ||
      activeCompany.autoBackupEnabled === false
    ) {
      return;
    }
    if (autoBackupCheckedCompanyRef.current === activeCompany.companyId) return;
    autoBackupCheckedCompanyRef.current = activeCompany.companyId;

    const latestMs = companyBackups[0]?.createdAt
      ? new Date(companyBackups[0].createdAt).getTime()
      : 0;
    const ageHours = latestMs > 0 ? (Date.now() - latestMs) / (60 * 60 * 1000) : Infinity;
    if (ageHours >= 24) {
      void handleCreateDatabaseBackup(
        `Automated Daily Checkpoint (${new Date().toLocaleDateString()})`,
        'scheduled'
      ).catch(() => {});
    }
  }, [
    user?.uid,
    activeCompany?.companyId,
    activeCompany?.autoBackupEnabled,
    isRealCompanyActive,
    permissions.canManageBackups,
    isLoadingBackups,
    companyBackups.length,
  ]);

  if (!authReady || !user || isLoadingCompany || !isRealCompanyActive) {
    return <InviteOnlySignInGate brief={brief} />;
  }

  if (previewPublicApplyTarget) {
    return (
      <PublicJobApplyPage
        companyId={previewPublicApplyTarget.companyId}
        jobSlug={previewPublicApplyTarget.jobSlug}
        previewMode
        onExitPreview={() => {
          setPreviewPublicApplyTarget(null);
          void handleSyncPublicApplications();
        }}
        onApplicationSubmitted={() => {
          void handleSyncPublicApplications();
        }}
      />
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#f8fafc] text-slate-900">
      <Header
        brief={brief}
        candidateCount={candidates.length}
        onLoadSamples={handleLoadSamples}
        userEmail={user?.email}
        userName={user?.displayName}
        isSigningIn={isSigningIn}
        onSignIn={signInWithGoogle}
        onSignOut={signOutUser}
        companyName={activeCompany?.name || brief?.company_name}
        roleLabel={ROLE_DISPLAY_META[effectiveRole].label}
        pendingInvitesCount={pendingUserInvites.length}
        onOpenCompanyAccounts={() => setActiveTab('company')}
        canResetDemoData={permissions.canResetDemoData}
      />

      <div className="flex-1 flex flex-col lg:flex-row max-w-7xl w-full mx-auto">
        <Sidebar
          activeTab={activeTab}
          setActiveTab={setActiveTab}
          provider={provider}
          setProvider={setProvider}
          model={model}
          setModel={setModel}
          cutoffScore={cutoffScore}
          setCutoffScore={setCutoffScore}
          onLoadSamples={handleLoadSamples}
          onOpenFairness={() => setIsFairnessOpen(true)}
          onOpenResumeTools={() => setIsResumeToolsOpen(true)}
          isSystemAutopilot={isSystemAutopilot}
          onToggleSystemAutopilot={setIsSystemAutopilot}
          autopilotActionsCount={autopilotActionsCount}
          agentMeshStatus={agentMeshHealth?.overallStatus ?? null}
          userRole={effectiveRole}
          permissions={permissions}
          pendingInvitesCount={pendingUserInvites.length}
        />

        <main className="flex-1 p-4 sm:p-6 lg:p-8 overflow-y-auto space-y-4">
          {pendingUserInvites.length > 0 && activeTab !== 'company' && (
            <div className="max-w-6xl mx-auto px-4 py-2.5 bg-emerald-50 border border-emerald-200 rounded-xl flex flex-wrap items-center justify-between gap-3 text-xs text-emerald-950">
              <span>
                You have <strong>{pendingUserInvites.length}</strong> pending company invitation(s) ready to accept.
              </span>
              <button
                type="button"
                onClick={() => setActiveTab('company')}
                className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-lg cursor-pointer"
              >
                Review Invitation
              </button>
            </div>
          )}

          {(authError || syncError) && (
            <div className="max-w-6xl mx-auto px-4 py-2.5 bg-amber-50 border border-amber-200 rounded-xl flex items-center justify-between gap-3 text-xs text-amber-900">
              <span>{authError || syncError}</span>
              <button
                type="button"
                onClick={() => {
                  clearAuthError();
                  setSyncError(null);
                }}
                className="font-semibold text-amber-800 hover:text-amber-950 cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}

          {activeTab === 'workflow' && (
            <HiringWorkflowTab
              brief={brief}
              setBrief={setBrief}
              candidates={candidates}
              setCandidates={setCandidates}
              outreachQueue={outreachQueue}
              setOutreachQueue={setOutreachQueue}
              events={events}
              setEvents={setEvents}
              cutoffScore={cutoffScore}
              selectedCandidateId={selectedCandidateId}
              onSelectCandidateId={setSelectedCandidateId}
              scheduledInterviews={scheduledInterviews}
              onConfirmScheduledInterview={handleConfirmScheduledInterview}
              onUpdateScheduledInterview={handleUpdateScheduledInterview}
              onCancelScheduledInterview={handleCancelScheduledInterview}
              onLaunchOnlineInterview={handleLaunchOnlineInterview}
              isSystemAutopilot={isSystemAutopilot}
              onToggleSystemAutopilot={setIsSystemAutopilot}
              autopilotPolicy={autopilotPolicy}
              onUpdateAutopilotPolicy={setAutopilotPolicy}
              guestInvites={guestInvites}
              onRegisterGuestInvite={handleRegisterGuestInvite}
              onIncrementAutopilotActions={(count = 1) => setAutopilotActionsCount((n) => n + count)}
              agentMeshHealth={agentMeshHealth}
              isTestingAgents={isTestingAgents}
              onRunAgentsTest={handleRunAgentsTest}
              masterOrchestraReportExternal={masterOrchestraReport}
              isRunningOrchestraExternal={isRunningMasterOrchestra}
              orchestraErrorExternal={orchestraError}
              onDismissOrchestraErrorExternal={() => setOrchestraError(null)}
              executedDirectivesExternal={executedOrchestraDirectives}
              onRunMasterOrchestraExternal={handleRunMasterOrchestra}
              onOpenOrchestraHub={() => setActiveTab('architecture')}
              userRole={effectiveRole}
              permissions={permissions}
              assignedCandidateIds={activeMembership?.assignedCandidateIds || []}
              onOpenCompanyAccounts={() => setActiveTab('company')}
              retentionDays={effectiveRetentionDays}
              onDeleteCandidates={(ids) => {
                void handleDeleteCandidates(ids);
              }}
              onUpdateCandidateConsent={handleUpdateCandidateConsent}
              companyId={activeCompany?.companyId || null}
              publishedPublicJobs={publishedPublicJobs}
              inboundPublicApps={inboundPublicApps}
              isPublishingPublicJob={isPublishingPublicJob}
              isSyncingPublicApps={isSyncingPublicApps}
              publicApplyError={publicApplyError}
              onPublishPublicJobLink={handlePublishPublicJobLink}
              onTogglePublicJobActive={handleTogglePublicJobActive}
              onDeletePublicJobLink={handleDeletePublicJobLink}
              onSyncPublicApplications={handleSyncPublicApplications}
              onPreviewPublicJobLink={(cId, slug) =>
                setPreviewPublicApplyTarget({ companyId: cId, jobSlug: slug })
              }
              problemBankCount={companyProblemBank.filter((p) => p.isActive).length}
              onOpenProblemBank={() => {
                setInterviewViewModeRequest({
                  mode: 'problem_bank',
                  nonce: Date.now(),
                });
                setActiveTab('interview');
              }}
            />
          )}

          {activeTab === 'interview' && (
            <AIInterviewTab
              brief={brief}
              candidates={candidates}
              selectedCandidateId={selectedCandidateId}
              onSelectCandidateId={setSelectedCandidateId}
              onSaveFeedback={handleSaveInterviewFeedback}
              onSaveCodingArenaResult={handleSaveCodingArenaResult}
              onSaveSystemDesignResult={handleSaveSystemDesignResult}
              onUpdateCandidateResume={handleUpdateCandidateResume}
              onAppendAudit={appendAudit}
              resumeReadinessScore={selectedCandidate?.overall_score || 85}
              scheduledInterviews={scheduledInterviews}
              activeScheduledSessionId={activeScheduledSessionId}
              onConfirmSchedule={handleConfirmScheduledInterview}
              isSystemAutopilot={isSystemAutopilot}
              sharedGuestInvites={guestInvites}
              onRegisterGuestInvite={handleRegisterGuestInvite}
              requestedViewMode={interviewViewModeRequest}
              canScheduleInterviews={permissions.canScheduleInterviews}
              canSendOutreach={permissions.canSendOutreach}
              userRole={effectiveRole}
              onOpenBilling={() => setActiveTab('company')}
              companyId={activeCompany?.companyId || null}
              companyProblemBank={companyProblemBank}
              isLoadingProblemBank={isLoadingProblemBank}
              onSaveProblemBankItem={handleSaveProblemBankItem}
              onDeleteProblemBankItem={handleDeleteProblemBankItem}
            />
          )}

          {activeTab === 'architecture' && effectiveRole !== 'interviewer' && (
            <ArchitectureTab
              healthReport={agentMeshHealth}
              isTestingAgents={isTestingAgents}
              onRunDiagnosticsTest={handleRunAgentsTest}
              masterReport={masterOrchestraReport}
              isRunningOrchestra={isRunningMasterOrchestra}
              orchestraError={orchestraError}
              onDismissOrchestraError={() => setOrchestraError(null)}
              onRunMasterOrchestra={handleRunMasterOrchestra}
              candidates={candidates}
              brief={brief}
              guestInvites={guestInvites}
              isGmailConnected={Boolean(gmailAccessToken)}
              onNavigateTab={(tab) => setActiveTab(tab)}
              onOpenCompareCandidates={() => {
                setInterviewViewModeRequest({
                  mode: 'compare_candidates',
                  nonce: Date.now(),
                });
                setActiveTab('interview');
              }}
            />
          )}

          {activeTab === 'company' && (
            <CompanyAccountsTab
              brief={brief}
              candidates={candidates}
              scheduledInterviewsCount={scheduledInterviews.length}
              outreachDraftsCount={outreachQueue.length}
              activePublicLinksCount={publishedPublicJobs.filter((j) => j.isActive).length}
              onAppendAudit={appendAudit}
              onPurgeExpiredCandidates={handlePurgeExpiredCandidates}
              storageSyncStatus={storageSyncStatus}
              backups={companyBackups}
              isLoadingBackups={isLoadingBackups}
              isCreatingBackup={isCreatingBackup}
              isRestoringBackup={isRestoringBackup}
              latestIntegrityReport={latestIntegrityReport}
              onCreateBackup={handleCreateDatabaseBackup}
              onRestoreBackup={handleRestoreDatabaseBackup}
              onDeleteBackup={handleDeleteDatabaseBackup}
              onVerifyStorageIntegrity={handleVerifyStorageIntegrity}
              serverAuditRefreshNonce={serverAuditRefreshNonce}
            />
          )}
        </main>
      </div>

      {/* Modals */}
      <FairnessModal
        isOpen={isFairnessOpen}
        onClose={() => setIsFairnessOpen(false)}
        candidates={candidates}
        brief={brief}
        cutoffScore={cutoffScore}
        onUpdateCandidatePilotInfo={handleUpdateCandidatePilotInfo}
        onAppendAudit={appendAudit}
      />

      <ResumeToolsModal
        isOpen={isResumeToolsOpen}
        onClose={() => setIsResumeToolsOpen(false)}
        currentResumeText={selectedCandidate?.resume_text || ''}
        candidateName={selectedCandidate?.name || 'Candidate'}
        roleTitle={brief?.job_title || 'Software Engineer'}
      />
    </div>
  );
}

function getGuestTokenFromLocation(): string | null {
  if (typeof window === 'undefined') return null;
  const pathMatch = window.location.pathname.match(
    /^\/interview\/guest\/([A-Za-z0-9_-]{16,80})\/?$/
  );
  if (pathMatch?.[1]) return pathMatch[1];
  const params = new URLSearchParams(window.location.search);
  const queryTok = params.get('guestToken');
  if (queryTok && /^[A-Za-z0-9_-]{16,80}$/.test(queryTok)) return queryTok;
  return null;
}

function getPublicApplyFromLocation(): { companyId: string; jobSlug: string } | null {
  if (typeof window === 'undefined') return null;
  const pathMatch = window.location.pathname.match(
    /^\/apply\/([A-Za-z0-9_-]{1,80})\/([A-Za-z0-9_-]{1,128})\/?$/
  );
  if (pathMatch?.[1] && pathMatch?.[2]) {
    return {
      companyId: sanitizePublicApplyId(pathMatch[1]),
      jobSlug: sanitizePublicApplyId(pathMatch[2]),
    };
  }
  const params = new URLSearchParams(window.location.search);
  const applyCo = params.get('applyCompany');
  const jobId = params.get('jobId');
  if (
    applyCo &&
    jobId &&
    /^[A-Za-z0-9_-]{1,80}$/.test(applyCo) &&
    /^[A-Za-z0-9_-]{1,128}$/.test(jobId)
  ) {
    return {
      companyId: sanitizePublicApplyId(applyCo),
      jobSlug: sanitizePublicApplyId(jobId),
    };
  }
  return null;
}

export function App() {
  const [guestToken] = useState<string | null>(() => getGuestTokenFromLocation());
  const [publicApplyParams] = useState<{ companyId: string; jobSlug: string } | null>(() =>
    getPublicApplyFromLocation()
  );

  if (guestToken) {
    return (
      <ErrorBoundary>
        <GuestCandidatePortal token={guestToken} />
      </ErrorBoundary>
    );
  }

  if (publicApplyParams) {
    return (
      <ErrorBoundary>
        <PublicJobApplyPage
          companyId={publicApplyParams.companyId}
          jobSlug={publicApplyParams.jobSlug}
        />
      </ErrorBoundary>
    );
  }

  return (
    <ErrorBoundary>
      <AuthProvider>
        <CompanyProvider>
          <AppContent />
        </CompanyProvider>
      </AuthProvider>
    </ErrorBoundary>
  );
}

export default App;

