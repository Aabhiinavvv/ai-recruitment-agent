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
  HiringBrief,
  HiringStage,
  OutreachDraft,
  AuditEvent,
  InterviewRoundFeedback,
  ScheduledInterview,
  GuestInviteSummary,
} from './types';
import {
  DEFAULT_RETENTION_DAYS,
  ROLE_DISPLAY_META,
  computeRetentionExpiryIso,
  getDaysUntilRetentionExpiry,
} from './types/company';
import { ROLE_REQUIREMENTS, SAMPLE_CANDIDATES } from './data/roles';
import { recruitmentAgent } from './services/recruitmentAgent';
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
  syncCompanyCandidate,
  syncCompanyInterview,
} from './services/companyFirestoreService';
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
import { buildLocalResumeInsights } from './services/localResumeInsights';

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
  } = useCompany();

  const [activeTab, setActiveTab] = useState<
    'workflow' | 'interview' | 'architecture' | 'company'
  >('workflow');
  const [interviewViewModeRequest, setInterviewViewModeRequest] = useState<{
    mode: 'recruiter_console' | 'async_candidate_portal' | 'practice_interview' | 'compare_candidates';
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
  const [candidates, setCandidates] = useState<Candidate[]>(SAMPLE_CANDIDATES);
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
  const suppressNextSyncRef = useRef<boolean>(false);
  const persistedEventCountRef = useRef<number>(0);
  const effectiveRetentionDays =
    activeCompany?.candidateRetentionDays ?? DEFAULT_RETENTION_DAYS;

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

  // Hydrate or seed authenticated user's persisted workspace
  useEffect(() => {
    if (!authReady) return;
    if (!user || !idToken) {
      hydratedUidRef.current = null;
      return;
    }
    if (hydratedUidRef.current === user.uid) return;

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
      } catch (err) {
        if (!cancelled) {
          console.warn('Legacy SQL workspace sync unavailable, continuing with Firestore/session state:', err);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [authReady, user?.uid, idToken]);

  // Hydrate shared Company Candidates from Firestore when activeCompany changes
  useEffect(() => {
    if (!user || !activeCompany) {
      companyHydratedIdRef.current = null;
      return;
    }
    let cancelled = false;
    companyHydratedIdRef.current = null;
    (async () => {
      try {
        const companyCands = await loadCompanyCandidates(activeCompany.companyId);
        if (cancelled) return;
        if (companyCands.length > 0) {
          suppressNextSyncRef.current = true;
          setCandidates((prev) => {
            const byId = new Map(prev.map((c) => [c.candidate_id, c]));
            companyCands.forEach((cc) => {
              const existing = byId.get(cc.candidateId);
              if (existing) {
                byId.set(cc.candidateId, { ...existing, ...cc.payload } as Candidate);
              } else if (cc.payload && cc.payload.name) {
                byId.set(cc.candidateId, cc.payload as Candidate);
              }
            });
            return Array.from(byId.values());
          });
          setTimeout(() => {
            suppressNextSyncRef.current = false;
          }, 300);
        } else if (actualRole === 'admin' || actualRole === 'recruiter') {
          // Seed current starter candidates into the newly created company workspace once
          for (const cand of candidates.slice(0, 6)) {
            await syncCompanyCandidate(
              activeCompany.companyId,
              user.uid,
              cand,
              actualRole
            ).catch(() => {});
          }
        }
        if (!cancelled) {
          companyHydratedIdRef.current = activeCompany.companyId;
        }
      } catch (err) {
        console.warn('Company candidate hydration notice:', err);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user?.uid, activeCompany?.companyId]);

  // Auto-sync candidate evaluations & feedback updates into Firestore Company Workspace
  useEffect(() => {
    if (
      !user ||
      !activeCompany ||
      companyHydratedIdRef.current !== activeCompany.companyId ||
      suppressNextSyncRef.current
    ) {
      return;
    }
    const timer = setTimeout(() => {
      const toSync = candidates.slice(0, 50);
      for (const cand of toSync) {
        void syncCompanyCandidate(
          activeCompany.companyId,
          user.uid,
          cand,
          actualRole
        ).catch(() => {});
      }
    }, 900);
    return () => clearTimeout(timer);
  }, [candidates, user?.uid, activeCompany?.companyId, actualRole]);

  // Public Job Apply Link: Load published links & auto-screen new inbound applications
  const handleSyncPublicApplications = async (): Promise<number> => {
    if (!permissions.canManageCandidates) {
      if (activeCompany?.companyId) {
        const jobsOnly = await loadCompanyPublicJobs(activeCompany.companyId).catch(() => []);
        setPublishedPublicJobs(jobsOnly);
      }
      return 0;
    }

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
      const newlyScreened: Candidate[] = [];
      const updatedAppsMap = new Map(apps.map((a) => [a.applicationId, a]));

      for (const app of pendingApps) {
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
      }

      return newlyScreened.length;
    } catch (err) {
      setPublicApplyError(
        err instanceof Error ? err.message : 'Failed to sync public job applications.'
      );
      return 0;
    } finally {
      setIsSyncingPublicApps(false);
    }
  };

  const handlePublishPublicJobLink = async (
    existingSlug?: string
  ): Promise<PublicJobPosting | null> => {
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
            />
          )}

          {activeTab === 'interview' && (
            <AIInterviewTab
              brief={brief}
              candidates={candidates}
              selectedCandidateId={selectedCandidateId}
              onSelectCandidateId={setSelectedCandidateId}
              onSaveFeedback={handleSaveInterviewFeedback}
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
              onAppendAudit={appendAudit}
              onPurgeExpiredCandidates={handlePurgeExpiredCandidates}
            />
          )}
        </main>
      </div>

      {/* Modals */}
      <FairnessModal
        isOpen={isFairnessOpen}
        onClose={() => setIsFairnessOpen(false)}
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

