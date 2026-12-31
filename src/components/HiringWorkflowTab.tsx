import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  Candidate,
  CandidateDigitalProfileReport,
  HiringBrief,
  OutreachDraft,
  AuditEvent,
  RoundType,
  HiringStage,
  EmailDraftType,
  ScheduledInterview,
  InterviewRoundFeedback,
  GuestInviteSummary,
  CrossRoundConsistencyReport,
  CandidatePanelConsensusState,
  LockedPanelDecision,
} from '../types';
import {
  DEFAULT_RETENTION_DAYS,
  ROLE_DISPLAY_META,
  computeRetentionExpiryIso,
  getDaysUntilRetentionExpiry,
  type CompanyRole,
  type RolePermissions,
} from '../types/company';
import { ROLE_REQUIREMENTS } from '../data/roles';
import { SAMPLE_RESUME_PRESETS, SampleResumePreset } from '../data/sampleResumes';
import { recruitmentAgent } from '../services/recruitmentAgent';
import { generateCandidatePersona } from '../services/personaGenerator';
import { generateInterviewEmailConfirmation, getFormatDisplayLabel } from '../services/interviewSchedulerService';
import { parseResumeText, ParsedResumeData, extractNameFromFileName } from '../services/resumeParser';
import { extractTextFromResumeFile } from '../services/resumeFileReader';
import { generateResumeAIInsights } from '../services/resumeInsightsApi';
import { buildLocalResumeInsights } from '../services/localResumeInsights';
import { computeResumeATSScore, getAtsBadgeColors, getCandidateATSScore } from '../services/atsScoringEngine';
import { useAuth } from '../contexts/AuthContext';
import { useCompany } from '../contexts/CompanyContext';
import { createGuestInviteApi } from '../services/guestPortalApi';
import {
  GmailAuthError,
  isValidEmailAddress,
  sendCandidateEmailViaGmail,
} from '../services/gmailService';
import {
  AutopilotPolicy,
  DEFAULT_AUTOPILOT_POLICY,
  PipelineAutopilotResult,
  runPipelineAutopilotOrchestrator,
} from '../services/autopilotOrchestratorApi';
import {
  AutonomousCommandCenter,
  ExecutedDirectiveLogItem,
} from './AutonomousCommandCenter';
import type {
  AgentMeshHealthReport,
  MasterOrchestraRunReport,
} from '../services/masterOrchestraApi';
import { CandidateResumeInsightsPanel } from './CandidateResumeInsightsPanel';
import { CandidateProfileInspectorPanel } from './CandidateProfileInspectorPanel';
import { CrossRoundConsistencyPanel } from './CrossRoundConsistencyPanel';
import { PanelConsensusPanel } from './PanelConsensusPanel';
import { CandidateATSScorePanel } from './CandidateATSScorePanel';
import { TeamSkillsGapAnalysis } from './TeamSkillsGapAnalysis';
import { SkillRadarChart } from './SkillRadarChart';
import { CandidateRubricRadarChart } from './CandidateRubricRadarChart';
import { CandidateStageDropdown } from './CandidateStageDropdown';
import { CandidateComparisonModal } from './CandidateComparisonModal';
import { CandidatePrivateNotes } from './CandidatePrivateNotes';
import { EmailDraftModal } from './EmailDraftModal';
import { BulkActionToolbar } from './BulkActionToolbar';
import { CandidateKanbanBoard } from './CandidateKanbanBoard';
import { WorkforceGraph } from './WorkforceGraph';
import { CandidatePersonaModal } from './CandidatePersonaModal';
import { InterviewSchedulerModal } from './InterviewSchedulerModal';
import { ScheduledInterviewsSection } from './ScheduledInterviewsSection';
import { RecruitmentIntensityHeatmap } from './RecruitmentIntensityHeatmap';
import { InterviewFeedbackModal } from './InterviewFeedbackModal';
import { SplitPaneComparisonView } from './SplitPaneComparisonView';
import { CandidateScoreTrajectorySection } from './CandidateScoreTrajectorySection';
import { OutreachQueueSection } from './OutreachQueueSection';
import { ExportReportModal } from './ExportReportModal';
import {
  Briefcase,
  Upload,
  CheckCircle2,
  XCircle,
  Sparkles,
  Download,
  FileSpreadsheet,
  AlertCircle,
  Mail,
  FileCode,
  Search,
  Tag,
  X,
  Scale,
  CheckSquare,
  Square,
  Kanban,
  ListFilter,
  Check,
  Calendar,
  Flame,
  ClipboardCheck,
  MoreVertical,
  Plus,
  RotateCcw,
  ArrowUpDown,
  FileText,
  ExternalLink,
  Radar,
  TrendingUp,
  MapPin,
  GraduationCap,
  Shield,
  Trash2,
  ListOrdered,
  Globe,
  Code2,
  Columns2,
  ArrowRight,
  Clock,
  Bot,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { BulkResumeShortlistPanel } from './BulkResumeShortlistPanel';
import { PublicApplyLinkPanel } from './PublicApplyLinkPanel';
import type { PublicJobApplication, PublicJobPosting } from '../services/publicJobApplyService';
import { ATSStageFunnelBar } from './ATSStageFunnelBar';
import {
  HIRING_STAGE_BLUEPRINTS,
  STAGE_BLUEPRINT_MAP,
  loadStageBlueprintConfig,
  saveStageBlueprintConfig,
  getNextProgressionStage,
  getStageSlaMetrics,
  type StageBlueprintConfig,
} from '../services/stageAutomationBlueprint';
import {
  extractExperienceYearsFromResume,
  extractResumeEvidenceClaims,
  upsertCandidateWithVersioning,
} from '../services/evidenceTaxonomyEngine';

interface HiringWorkflowTabProps {
  brief: HiringBrief | null;
  setBrief: React.Dispatch<React.SetStateAction<HiringBrief | null>>;
  candidates: Candidate[];
  setCandidates: React.Dispatch<React.SetStateAction<Candidate[]>>;
  outreachQueue: OutreachDraft[];
  setOutreachQueue: React.Dispatch<React.SetStateAction<OutreachDraft[]>>;
  events: AuditEvent[];
  setEvents: React.Dispatch<React.SetStateAction<AuditEvent[]>>;
  cutoffScore?: number;
  selectedCandidateId?: string | null;
  onSelectCandidateId?: (id: string | null) => void;
  scheduledInterviews?: ScheduledInterview[];
  onConfirmScheduledInterview?: (scheduled: ScheduledInterview) => void;
  onUpdateScheduledInterview?: (updated: ScheduledInterview) => void;
  onCancelScheduledInterview?: (interviewId: string) => void;
  onLaunchOnlineInterview?: (interview: ScheduledInterview) => void;
  isSystemAutopilot?: boolean;
  onToggleSystemAutopilot?: (enabled: boolean) => void;
  autopilotPolicy?: AutopilotPolicy;
  onUpdateAutopilotPolicy?: (next: AutopilotPolicy) => void;
  guestInvites?: GuestInviteSummary[];
  onRegisterGuestInvite?: (invite: GuestInviteSummary) => void;
  onIncrementAutopilotActions?: (count?: number) => void;
  agentMeshHealth?: AgentMeshHealthReport | null;
  isTestingAgents?: boolean;
  onRunAgentsTest?: () => void;
  masterOrchestraReportExternal?: MasterOrchestraRunReport | null;
  isRunningOrchestraExternal?: boolean;
  orchestraErrorExternal?: string | null;
  onDismissOrchestraErrorExternal?: () => void;
  executedDirectivesExternal?: ExecutedDirectiveLogItem[];
  onRunMasterOrchestraExternal?: () => void;
  onOpenOrchestraHub?: () => void;
  userRole?: CompanyRole;
  permissions?: RolePermissions;
  assignedCandidateIds?: string[];
  onOpenCompanyAccounts?: () => void;
  retentionDays?: number;
  onDeleteCandidates?: (candidateIds: string[]) => void;
  onUpdateCandidateConsent?: (
    candidateId: string,
    consentStatus: 'granted' | 'pending' | 'withdrawn',
    talentPoolRetention?: boolean
  ) => void;
  companyId?: string | null;
  publishedPublicJobs?: PublicJobPosting[];
  inboundPublicApps?: PublicJobApplication[];
  isPublishingPublicJob?: boolean;
  isSyncingPublicApps?: boolean;
  publicApplyError?: string | null;
  onPublishPublicJobLink?: (existingSlug?: string) => Promise<PublicJobPosting | null>;
  onTogglePublicJobActive?: (jobSlug: string, nextActive: boolean) => Promise<void>;
  onDeletePublicJobLink?: (jobSlug: string) => Promise<void>;
  onSyncPublicApplications?: () => Promise<number>;
  onPreviewPublicJobLink?: (companyId: string, jobSlug: string) => void;
  problemBankCount?: number;
  onOpenProblemBank?: () => void;
  externalStageFilter?: HiringStage | 'all';
  onExternalStageFilterChange?: (stage: HiringStage | 'all') => void;
  onOpenTalentSearch?: () => void;
  onApprovePendingStage?: (candidateId: string) => void;
  onDismissPendingStage?: (candidateId: string) => void;
  profileJumpRequest?: { candidateId: string; nonce: number } | null;
  onSaveProfileReport?: (
    candidateId: string,
    report: CandidateDigitalProfileReport,
    updatedUrls: { githubUrl?: string; linkedinUrl?: string }
  ) => void;
  onSaveConsistencyReport?: (candidateId: string, report: CrossRoundConsistencyReport) => void;
  onSavePanelConsensus?: (
    candidateId: string,
    nextState: CandidatePanelConsensusState,
    decisionAction?: { outcome: LockedPanelDecision['outcome']; rationale: string }
  ) => void;
}

const PRESET_CUSTOM_TAGS = ['High Priority', 'Referred', 'Internal', 'Domain Specialist', 'Fast Track'];

export const getCandidateStage = (cand: Candidate): HiringStage => {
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
};

export const HiringWorkflowTab: React.FC<HiringWorkflowTabProps> = ({
  brief,
  setBrief,
  candidates,
  setCandidates,
  outreachQueue,
  setOutreachQueue,
  events,
  setEvents,
  cutoffScore = 75,
  selectedCandidateId: controlledSelectedId,
  onSelectCandidateId,
  scheduledInterviews: controlledScheduledInterviews,
  onConfirmScheduledInterview: onExternalConfirmScheduledInterview,
  onUpdateScheduledInterview: onExternalUpdateScheduledInterview,
  onCancelScheduledInterview: onExternalCancelScheduledInterview,
  onLaunchOnlineInterview,
  isSystemAutopilot: controlledSystemAutopilot,
  onToggleSystemAutopilot,
  autopilotPolicy: controlledAutopilotPolicy,
  onUpdateAutopilotPolicy,
  guestInvites: controlledGuestInvites,
  onRegisterGuestInvite,
  onIncrementAutopilotActions,
  agentMeshHealth,
  isTestingAgents,
  onRunAgentsTest,
  masterOrchestraReportExternal,
  isRunningOrchestraExternal,
  orchestraErrorExternal,
  onDismissOrchestraErrorExternal,
  executedDirectivesExternal,
  onRunMasterOrchestraExternal,
  onOpenOrchestraHub,
  userRole = 'admin',
  permissions,
  assignedCandidateIds = [],
  onOpenCompanyAccounts,
  retentionDays = DEFAULT_RETENTION_DAYS,
  onDeleteCandidates,
  onUpdateCandidateConsent,
  companyId = null,
  publishedPublicJobs = [],
  inboundPublicApps = [],
  isPublishingPublicJob = false,
  isSyncingPublicApps = false,
  publicApplyError = null,
  onPublishPublicJobLink,
  onTogglePublicJobActive,
  onDeletePublicJobLink,
  onSyncPublicApplications,
  onPreviewPublicJobLink,
  problemBankCount = 0,
  onOpenProblemBank,
  externalStageFilter,
  onExternalStageFilterChange,
  onOpenTalentSearch,
  onApprovePendingStage,
  onDismissPendingStage,
  profileJumpRequest,
  onSaveProfileReport,
  onSaveConsistencyReport,
  onSavePanelConsensus,
}) => {
  const { user, idToken, gmailAccessToken, clearGmailAccessToken } = useAuth();
  const { checkQuota, recordUsageMetric } = useCompany();
  const canManageCandidates = permissions ? permissions.canManageCandidates : true;
  const canEditBrief = permissions ? permissions.canEditHiringBrief : true;
  const canSendOutreach = permissions ? permissions.canSendOutreach : true;
  const canScheduleInterviews = permissions ? permissions.canScheduleInterviews : true;

  const candidatesQuota = checkQuota({
    resource: 'candidates',
    currentCandidatesCount: candidates.length,
    requestedAmount: 1,
  });
  const screeningsQuota = checkQuota({
    resource: 'screenings',
    requestedAmount: 1,
  });

  const visibleRoleCandidates = useMemo(() => {
    if (userRole === 'interviewer' && assignedCandidateIds.length > 0) {
      const assigned = candidates.filter((c) => assignedCandidateIds.includes(c.candidate_id));
      if (assigned.length > 0) return assigned;
    }
    return candidates;
  }, [candidates, userRole, assignedCandidateIds]);

  // Top-level workspace section
  const [workspaceSection, setWorkspaceSection] = useState<'pipeline' | 'intake' | 'brief' | 'activity'>('pipeline');

  // Selected candidate tracking (controlled or local fallback)
  const [localSelectedId, setLocalSelectedId] = useState<string | null>(
    candidates[2]?.candidate_id || candidates[0]?.candidate_id || null
  );
  const effectiveSelectedId =
    controlledSelectedId !== undefined ? controlledSelectedId : localSelectedId;

  const selectCandidate = (id: string | null) => {
    setLocalSelectedId(id);
    if (onSelectCandidateId) {
      onSelectCandidateId(id);
    }
  };

  const [justUploadedCandidateId, setJustUploadedCandidateId] = useState<string | null>(null);
  const [isReadingResumeFile, setIsReadingResumeFile] = useState<boolean>(false);
  const [selectedDetailTab, setSelectedDetailTab] = useState<'overview' | 'rounds' | 'resume'>('overview');
  const [showRadarInDetail, setShowRadarInDetail] = useState<boolean>(false);
  const [rubricViewMode, setRubricViewMode] = useState<'radar' | 'grid'>('radar');
  const [confirmDeleteCandidateId, setConfirmDeleteCandidateId] = useState<string | null>(null);
  const [highlightedCandidateId, setHighlightedCandidateId] = useState<string | null>(null);
  const [queueTriageNotice, setQueueTriageNotice] = useState<{
    candidateId: string;
    candidateName: string;
    stage: HiringStage;
    message: string;
  } | null>(null);
  const [offerModalCandidate, setOfferModalCandidate] = useState<Candidate | null>(null);
  const [offerCompensation, setOfferCompensation] = useState<string>('');
  const [offerStartDate, setOfferStartDate] = useState<string>('');
  const [offerWorkLocation, setOfferWorkLocation] = useState<string>('');
  const [offerSubject, setOfferSubject] = useState<string>('');
  const [offerBody, setOfferBody] = useState<string>('');
  const [offerBodyEdited, setOfferBodyEdited] = useState<boolean>(false);
  const [isSubmittingOffer, setIsSubmittingOffer] = useState<boolean>(false);

  // Job Brief state
  const [selectedRolePreset, setSelectedRolePreset] = useState<string>(brief?.job_title || 'AI/ML Engineer');
  const [companyName, setCompanyName] = useState<string>(brief?.company_name || 'Anthropic Tech');
  const [jobTitle, setJobTitle] = useState<string>(brief?.job_title || 'AI/ML Engineer');
  const [location, setLocation] = useState<string>(brief?.location || 'San Francisco, CA / Remote');
  const [headcount, setHeadcount] = useState<number>(brief?.headcount || 1);
  const [salaryBudget, setSalaryBudget] = useState<string>(brief?.salary_budget || '$160,000 – $210,000');
  const [timeline, setTimeline] = useState<string>(brief?.timeline || 'Within 30 days');
  const [requirementsText, setRequirementsText] = useState<string>(
    brief?.requirements || ROLE_REQUIREMENTS['AI/ML Engineer'].join(', ')
  );

  // Resume screening form state
  const [candidateNameInput, setCandidateNameInput] = useState<string>('');
  const [candidateEmailInput, setCandidateEmailInput] = useState<string>('');
  const [candidatePhoneInput, setCandidatePhoneInput] = useState<string>('');
  const [resumeTextInput, setResumeTextInput] = useState<string>('');
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null);
  const [githubUrl, setGithubUrl] = useState<string>('');
  const [linkedinUrl, setLinkedinUrl] = useState<string>('');
  const [portfolioUrl, setPortfolioUrl] = useState<string>('');
  const [workHighlights, setWorkHighlights] = useState<string>('');
  const [processingConsent, setProcessingConsent] = useState<boolean>(true);
  const [memoryConsent, setMemoryConsent] = useState<boolean>(true);
  const [selectedPresetId, setSelectedPresetId] = useState<string | null>(null);
  const [autoFillNotification, setAutoFillNotification] = useState<string | null>(null);
  const [uploadErrorMessage, setUploadErrorMessage] = useState<string | null>(null);
  const [lastParsedData, setLastParsedData] = useState<ParsedResumeData | null>(null);

  // Candidate list sorting & filtering state
  const [sortField, setSortField] = useState<'score' | 'ats' | 'technical' | 'experience' | 'name'>('score');
  const [sortDirection, setSortDirection] = useState<'desc' | 'asc'>('desc');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedSkillTag, setSelectedSkillTag] = useState<string | null>(null);
  const [selectedCustomTag, setSelectedCustomTag] = useState<string | null>(null);

  // Pipeline View Mode & Intake Mode
  const [pipelineViewMode, setPipelineViewMode] = useState<'split' | 'kanban' | 'list' | 'shortlist' | 'heatmap' | 'compare'>('split');
  const [blueprintConfig, setBlueprintConfig] = useState<StageBlueprintConfig>(() =>
    loadStageBlueprintConfig()
  );
  const [lastAgentStageEvent, setLastAgentStageEvent] = useState<{
    candidateName: string;
    stage: HiringStage;
    summary: string;
  } | null>(null);
  const [intakeMode, setIntakeMode] = useState<'bulk' | 'single'>('bulk');
  const [lastBulkBatchIds, setLastBulkBatchIds] = useState<string[]>([]);
  const quickResumeInputRef = useRef<HTMLInputElement | null>(null);
  const singleQuickResumeInputRef = useRef<HTMLInputElement | null>(null);
  const singleFormFileInputRef = useRef<HTMLInputElement | null>(null);
  const resumeTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (externalStageFilter === undefined) return;
    setStatusFilter(externalStageFilter);
    if (externalStageFilter !== 'all') {
      setWorkspaceSection('pipeline');
    }
  }, [externalStageFilter]);

  useEffect(() => {
    if (!profileJumpRequest) return;
    const targetId = profileJumpRequest.candidateId;
    setWorkspaceSection('pipeline');
    setStatusFilter('all');
    setSearchQuery('');
    setSelectedSkillTag(null);
    setSelectedCustomTag(null);
    setPipelineViewMode((prev) =>
      prev === 'compare' || prev === 'heatmap' || prev === 'shortlist' ? 'split' : prev
    );
    selectCandidate(targetId);
    setSelectedDetailTab('overview');
    setHighlightedCandidateId(targetId);

    const scrollTimer = window.setTimeout(() => {
      window.requestAnimationFrame(() => {
        document
          .getElementById('selected-candidate-panel')
          ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    }, 120);

    const highlightTimer = window.setTimeout(() => {
      setHighlightedCandidateId((prev) => (prev === targetId ? null : prev));
    }, 2800);

    return () => {
      window.clearTimeout(scrollTimer);
      window.clearTimeout(highlightTimer);
    };
  }, [profileJumpRequest?.nonce]);

  const handleStageFilterChange = (nextFilter: string) => {
    setStatusFilter(nextFilter);
    if (
      onExternalStageFilterChange &&
      (nextFilter === 'all' ||
        nextFilter === 'Screening' ||
        nextFilter === 'Technical' ||
        nextFilter === 'Interview' ||
        nextFilter === 'Offered' ||
        nextFilter === 'Rejected')
    ) {
      onExternalStageFilterChange(nextFilter);
    }
  };

  const handleUpdateBlueprintConfig = (next: StageBlueprintConfig) => {
    setBlueprintConfig(next);
    saveStageBlueprintConfig(next);
  };

  // Overflow menus & tag input
  const [openMoreMenuId, setOpenMoreMenuId] = useState<string | null>(null);
  const [newTagInput, setNewTagInput] = useState<string>('');

  // Candidate Compare Mode state
  const [selectedCompareIds, setSelectedCompareIds] = useState<string[]>([]);
  const [showCompareModal, setShowCompareModal] = useState<boolean>(false);

  // Automated Email Template Generator Modal state
  const [emailModalCandidate, setEmailModalCandidate] = useState<Candidate | null>(null);
  const [emailModalInitialType, setEmailModalInitialType] = useState<EmailDraftType>('progress');
  const [showEmailModal, setShowEmailModal] = useState<boolean>(false);

  // Candidate Persona Modal & Generation State
  const [personaModalCandidate, setPersonaModalCandidate] = useState<Candidate | null>(null);
  const [showPersonaModal, setShowPersonaModal] = useState<boolean>(false);
  const [generatingPersonaId, setGeneratingPersonaId] = useState<string | null>(null);

  // Gemini AI Resume Insights & Pattern Analysis State
  const [analyzingInsightIds, setAnalyzingInsightIds] = useState<Record<string, boolean>>({});
  const [insightErrors, setInsightErrors] = useState<Record<string, string>>({});
  const autoAnalyzedIdsRef = useRef<Set<string>>(new Set());

  // AI Interview Scheduler State & Handlers
  const [localScheduledInterviews, setLocalScheduledInterviews] = useState<ScheduledInterview[]>([
    {
      id: 'interview-init-1',
      candidateId: 'CAN-9821',
      candidateName: 'Alex Rivera',
      candidateEmail: 'alex.rivera@example.com',
      candidatePhone: '+1-555-019-2831',
      jobTitle: brief?.job_title || 'AI/ML Engineer',
      companyName: brief?.company_name || 'Anthropic Tech',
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
  ]);
  const scheduledInterviews = controlledScheduledInterviews ?? localScheduledInterviews;
  const [showSchedulerModal, setShowSchedulerModal] = useState<boolean>(false);
  const [schedulerCandidate, setSchedulerCandidate] = useState<Candidate | null>(null);

  // Interview Feedback Form & Standardized Evaluation Report State
  const [showFeedbackModal, setShowFeedbackModal] = useState<boolean>(false);
  const [feedbackCandidate, setFeedbackCandidate] = useState<Candidate | null>(null);

  // Bulk Action Selection State
  const [selectedCandidateIds, setSelectedCandidateIds] = useState<string[]>([]);

  // HR Report & Audit Log Export State
  const [showExportModal, setShowExportModal] = useState<boolean>(false);

  // Full-System Autonomous Multi-Agent Orchestrator State
  const [localSystemAutopilot, setLocalSystemAutopilot] = useState<boolean>(true);
  const effectiveSystemAutopilot =
    controlledSystemAutopilot !== undefined ? controlledSystemAutopilot : localSystemAutopilot;
  const handleToggleSystemAutopilot = (enabled: boolean) => {
    setLocalSystemAutopilot(enabled);
    onToggleSystemAutopilot?.(enabled);
  };

  const [localPolicy, setLocalPolicy] = useState<AutopilotPolicy>(DEFAULT_AUTOPILOT_POLICY);
  const effectivePolicy = controlledAutopilotPolicy || localPolicy;
  const handleUpdatePolicy = (next: AutopilotPolicy) => {
    setLocalPolicy(next);
    onUpdateAutopilotPolicy?.(next);
  };

  const [localGuestInvites, setLocalGuestInvites] = useState<GuestInviteSummary[]>([]);
  const effectiveGuestInvites = controlledGuestInvites ?? localGuestInvites;
  const registerGuestInvite = (inv: GuestInviteSummary) => {
    setLocalGuestInvites((prev) => [inv, ...prev.filter((i) => i.token !== inv.token)]);
    onRegisterGuestInvite?.(inv);
  };

  const [isRunningAutopilot, setIsRunningAutopilot] = useState<boolean>(false);
  const [autopilotError, setAutopilotError] = useState<string | null>(null);
  const [lastAutopilotResult, setLastAutopilotResult] = useState<PipelineAutopilotResult | null>(null);
  const [executedDirectives, setExecutedDirectives] = useState<ExecutedDirectiveLogItem[]>([]);
  const [recentAutoActionsNotice, setRecentAutoActionsNotice] = useState<string | null>(null);

  const appendAudit = (actor: string, action: string, subject: string) => {
    const newEvent: AuditEvent = {
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
      actor,
      action,
      subject,
    };
    setEvents((prev) => [...prev, newEvent]);
  };

  const dispatchDraftOrSendGmail = async (
    cand: Candidate,
    draft: OutreachDraft,
    reasonCategory: string
  ): Promise<boolean> => {
    let finalDraft = draft;
    let sentViaGmail = false;

    if (
      effectivePolicy.autoSendGmailWhenConnected &&
      gmailAccessToken &&
      isValidEmailAddress(cand.email)
    ) {
      try {
        const res = await sendCandidateEmailViaGmail({
          to: cand.email,
          subject: draft.subject,
          body: draft.body,
          accessToken: gmailAccessToken,
        });
        sentViaGmail = true;
        finalDraft = {
          ...draft,
          status: 'Sent / Dispatched',
          sent_at: new Date().toISOString(),
          reminder_days: 3,
          response_status: 'waiting',
          delivery_channel: 'gmail',
          gmail_message_id: res.id,
        };
        void recordUsageMetric({ emailsDispatched: 1 });
      } catch (err) {
        if (err instanceof GmailAuthError) {
          clearGmailAccessToken();
        }
      }
    }

    setOutreachQueue((prev) => [finalDraft, ...prev]);
    appendAudit(
      sentViaGmail ? 'Autopilot Gmail Agent' : 'Autopilot Outreach Agent',
      sentViaGmail
        ? `Auto-sent ${finalDraft.type} invitation via Gmail to ${cand.email}`
        : `Auto-queued ${finalDraft.type} email draft (${reasonCategory})`,
      `${cand.name} (${cand.candidate_id})`
    );
    return sentViaGmail;
  };

  // Automatic Intake Pipeline Chain: automatically triage new resume/LinkedIn candidates
  const runAutonomousIntakeChain = async (
    newCandidates: Candidate[],
    activeBrief: HiringBrief
  ) => {
    if (!effectiveSystemAutopilot || !effectivePolicy.autoTriageOnUpload || newCandidates.length === 0) {
      return;
    }

    let recommendedCount = 0;
    let guestLinksMinted = 0;
    let draftsQueued = 0;

    for (const cand of newCandidates) {
      const atsScore =
        cand.ats_score ?? getCandidateATSScore(cand, activeBrief).overall_ats_score;
      const topScore = Math.max(cand.overall_score, atsScore);
      const currentStage = getCandidateStage(cand);

      if (topScore >= cutoffScore) {
        recommendedCount += 1;
        const challenge =
          cand.rounds?.coding?.challenge ||
          recruitmentAgent.generateCodingChallenge(activeBrief.job_title, 'Medium');

        // Human decision gate: queue stage move recommendation instead of advancing automatically.
        setCandidates((prev) =>
          prev.map((c) => {
            if (c.candidate_id !== cand.candidate_id) return c;
            return {
              ...c,
              pending_stage_recommendation:
                currentStage !== 'Technical'
                  ? {
                      id: `rec-intake-${Date.now()}-${cand.candidate_id}`,
                      recommendedStage: 'Technical',
                      recommendedDecisionStatus: 'Advanced by recruiter',
                      recommendedRound: 'coding',
                      source: 'autopilot_intake',
                      sourceLabel: 'Auto-Triage Intake',
                      rationale: `Score ${topScore}% meets ${cutoffScore}% cutoff. Click Approve to move from ${currentStage} to Technical.`,
                      verdict: 'Advance',
                      createdAt: new Date().toISOString(),
                    }
                  : c.pending_stage_recommendation || null,
              human_approval:
                currentStage !== 'Technical'
                  ? { status: 'pending_approval' }
                  : c.human_approval,
              rounds: {
                ...(c.rounds || {}),
                coding: {
                  ...(c.rounds?.coding || {}),
                  challenge_version: (c.rounds?.coding?.challenge_version || 0) + 1,
                  challenge,
                  candidate_submission:
                    c.rounds?.coding?.candidate_submission || challenge.starter_code,
                },
              },
            };
          })
        );

        let guestPortalUrl = '';
        if (effectivePolicy.autoIssueGuestLinks) {
          try {
            const created = await createGuestInviteApi(
              {
                candidateId: cand.candidate_id,
                candidateName: cand.name,
                candidateEmail: cand.email,
                companyName: activeBrief.company_name,
                targetRole: activeBrief.job_title,
                roundType: 'technical',
                resumeSummary: cand.ai_insights?.briefSummary,
                candidateSkills:
                  cand.extracted_skills || Object.keys(cand.skill_scores || {}),
                missingSkills: cand.missing_skills,
              },
              idToken
            );
            registerGuestInvite(created.invite);
            guestPortalUrl = created.invite.portalUrl;
            guestLinksMinted += 1;
            appendAudit(
              'Autopilot Guest Agent',
              `Auto-minted locked candidate interview portal link`,
              `${cand.name} (${cand.candidate_id})`
            );
          } catch {
            // Do not fail intake if GEMINI_API_KEY is absent; continue queueing recommendation cleanly
          }
        }

        if (effectivePolicy.autoDraftOutreach) {
          const emailRes = recruitmentAgent.draftFollowUpEmail({
            candidate: cand,
            jobTitle: activeBrief.job_title,
            companyName: activeBrief.company_name,
            emailType: 'progress',
            reasonCategory: 'technical_excellence',
            tone: 'warm',
            nextRoundName: 'Automated Technical Interview & Coding Assessment',
            schedulingLink: guestPortalUrl || 'https://calendar.google.com/calendar/u/0/r',
            includeNextSteps: true,
          });
          const bodyWithPortal = guestPortalUrl
            ? `${emailRes.body}\n\nDirect Guest Interview Room Link (valid 48h):\n${guestPortalUrl}`
            : emailRes.body;

          // Keep as draft until recruiter approves stage move
          setOutreachQueue((prev) => [
            {
              id: `draft-auto-${Date.now()}-${cand.candidate_id}`,
              type: 'progress',
              candidate_id: cand.candidate_id,
              candidate_name: cand.name,
              candidate_email: cand.email,
              candidate_phone: cand.phone,
              round_name: 'technical',
              interview_format: guestPortalUrl
                ? 'Locked AI Guest Portal + Coding'
                : 'Technical Round',
              subject: emailRes.subject,
              body: bodyWithPortal,
              call_script: emailRes.call_script,
              availability: 'Self-serve 48-hour AI Guest Portal',
              status: 'Draft — not sent or scheduled',
              delivery_channel: 'queue',
            },
            ...prev,
          ]);
          draftsQueued += 1;
        }
      } else if (cand.overall_score < Math.max(40, cutoffScore - 15) && atsScore < cutoffScore) {
        recommendedCount += 1;
        // Human decision gate: never reject automatically; queue pending recommendation.
        setCandidates((prev) =>
          prev.map((c) => {
            if (c.candidate_id !== cand.candidate_id) return c;
            return {
              ...c,
              pending_stage_recommendation:
                currentStage !== 'Rejected'
                  ? {
                      id: `rec-intake-rej-${Date.now()}-${cand.candidate_id}`,
                      recommendedStage: 'Rejected',
                      recommendedDecisionStatus: 'Not proceeding (recruiter decision)',
                      source: 'autopilot_intake',
                      sourceLabel: 'Auto-Triage Cutoff Review',
                      rationale: `Match ${cand.overall_score}% and ATS ${atsScore}% are below ${cutoffScore}% cutoff. Click Approve to reject or Keep to review manually.`,
                      verdict: 'Reject',
                      createdAt: new Date().toISOString(),
                    }
                  : c.pending_stage_recommendation || null,
              human_approval:
                currentStage !== 'Rejected'
                  ? { status: 'pending_approval' }
                  : c.human_approval,
            };
          })
        );
        if (effectivePolicy.autoDraftOutreach) {
          const rejectRes = recruitmentAgent.draftFollowUpEmail({
            candidate: cand,
            jobTitle: activeBrief.job_title,
            companyName: activeBrief.company_name,
            emailType: 'rejection',
            reasonCategory: 'rubric_score_threshold',
            tone: 'constructive',
            includeTalentPoolNote: true,
          });
          setOutreachQueue((prev) => [
            {
              id: `draft-auto-rej-${Date.now()}-${cand.candidate_id}`,
              type: 'rejection',
              candidate_id: cand.candidate_id,
              candidate_name: cand.name,
              candidate_email: cand.email,
              candidate_phone: cand.phone,
              subject: rejectRes.subject,
              body: rejectRes.body,
              call_script: rejectRes.call_script,
              availability: 'N/A',
              status: 'Draft — not sent or scheduled',
              delivery_channel: 'queue',
            },
            ...prev,
          ]);
          draftsQueued += 1;
        }
      }
    }

    const totalActions = recommendedCount + guestLinksMinted + draftsQueued;
    if (totalActions > 0) {
      onIncrementAutopilotActions?.(totalActions);
      setRecentAutoActionsNotice(
        `Autopilot reviewed ${newCandidates.length} candidate(s): ${recommendedCount} stage recommendation(s) queued for recruiter click, ${guestLinksMinted} Guest Portal link(s) minted, ${draftsQueued} draft(s) saved.`
      );
      setTimeout(() => setRecentAutoActionsNotice(null), 9000);
    }
  };

  // Full-System Multi-Agent Orchestrator Trigger
  const handleRunFullSystemAutopilot = async () => {
    if (isRunningAutopilot || candidates.length === 0) return;
    setIsRunningAutopilot(true);
    setAutopilotError(null);

    try {
      const activeBrief: HiringBrief = brief || {
        company_name: companyName,
        job_title: jobTitle,
        location,
        headcount,
        salary_budget: salaryBudget,
        timeline,
        requirements: requirementsText,
        jd: '',
        status: 'Approved by recruiter — publishing integration required',
      };

      const activeGuestCandidateIds = new Set(
        effectiveGuestInvites.filter((i) => i.status === 'active').map((i) => i.candidateId)
      );
      const completedGuestCandidateIds = new Set(
        effectiveGuestInvites.filter((i) => i.status === 'completed').map((i) => i.candidateId)
      );

      const result = await runPipelineAutopilotOrchestrator({
        brief: activeBrief,
        candidates,
        outreachQueue,
        scheduledInterviews,
        cutoffScore,
        autoIssueGuestLinks: effectivePolicy.autoIssueGuestLinks,
        autoDraftOutreach: effectivePolicy.autoDraftOutreach,
        activeGuestCandidateIds,
        completedGuestCandidateIds,
      });

      // 1. JD Architect Agent: auto-approve brief if still draft
      if (brief && !brief.status.includes('Approved')) {
        setBrief({
          ...brief,
          status: 'Approved by recruiter — publishing integration required',
        });
        appendAudit(
          'Autopilot JD Agent',
          `Validated & approved hiring brief (${result.jdAudit.headline})`,
          activeBrief.job_title
        );
      }

      const directiveMap = new Map(result.candidateDirectives.map((d) => [d.candidateId, d]));
      const executionLogs: ExecutedDirectiveLogItem[] = [];
      let actionsAppliedCount = 0;

      // 2. Queue candidate stage recommendations & assign coding challenge drafts (no silent stage moves)
      const prevStageMap = new Map<string, HiringStage>();
      const codingAssignedMap = new Map<string, boolean>();
      candidates.forEach((c) => prevStageMap.set(c.candidate_id, getCandidateStage(c)));

      setCandidates((prev) =>
        prev.map((c) => {
          const dir = directiveMap.get(c.candidate_id);
          if (!dir) return c;
          const prevStage = getCandidateStage(c);
          const stageChangePending = prevStage !== dir.targetStage;
          const targetDecisionStatus: Candidate['decision_status'] =
            dir.targetStage === 'Offered'
              ? 'Hired by recruiter'
              : dir.targetStage === 'Rejected'
                ? 'Not proceeding (recruiter decision)'
                : 'Advanced by recruiter';
          const targetRound: Candidate['current_round'] | undefined =
            dir.targetStage === 'Technical'
              ? 'coding'
              : dir.targetStage === 'Interview'
                ? 'technical'
                : dir.targetStage === 'Offered'
                  ? 'hr'
                  : undefined;

          let updatedRounds = c.rounds;
          const shouldAssignChallenge = Boolean(
            dir.assignCodingChallenge && !c.rounds?.coding?.challenge
          );
          codingAssignedMap.set(c.candidate_id, shouldAssignChallenge);
          if (shouldAssignChallenge) {
            const challenge = recruitmentAgent.generateCodingChallenge(
              activeBrief.job_title,
              'Medium'
            );
            updatedRounds = {
              ...(c.rounds || {}),
              coding: {
                ...(c.rounds?.coding || {}),
                challenge_version: (c.rounds?.coding?.challenge_version || 0) + 1,
                challenge,
                candidate_submission:
                  c.rounds?.coding?.candidate_submission || challenge.starter_code,
              },
            };
          }

          if (stageChangePending || shouldAssignChallenge) {
            actionsAppliedCount += 1;
          }

          return {
            ...c,
            stage: prevStage,
            rounds: updatedRounds,
            pending_stage_recommendation: stageChangePending
              ? {
                  id: `rec-orch-${Date.now()}-${c.candidate_id}`,
                  recommendedStage: dir.targetStage,
                  recommendedDecisionStatus: targetDecisionStatus,
                  recommendedRound: targetRound,
                  source: 'orchestrator',
                  sourceLabel: 'Multi-Agent Orchestrator',
                  rationale: dir.rationale,
                  verdict: dir.action,
                  createdAt: new Date().toISOString(),
                }
              : c.pending_stage_recommendation || null,
            human_approval: stageChangePending
              ? { status: 'pending_approval' }
              : c.human_approval,
          };
        })
      );

      // 3. Guest Portal & Outreach Dispatcher Agent: issue real guest links + queue/send emails
      for (const dir of result.candidateDirectives) {
        const cand = candidates.find((c) => c.candidate_id === dir.candidateId);
        if (!cand) continue;
        const fromStage = getCandidateStage(cand);

        let existingActiveLink = effectiveGuestInvites.find(
          (i) => i.candidateId === cand.candidate_id && i.status === 'active'
        )?.portalUrl;

        let mintedUrl: string | undefined = existingActiveLink;
        if (
          dir.shouldGenerateGuestLink &&
          effectivePolicy.autoIssueGuestLinks &&
          !existingActiveLink &&
          !completedGuestCandidateIds.has(cand.candidate_id)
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
            registerGuestInvite(created.invite);
            mintedUrl = created.invite.portalUrl;
            actionsAppliedCount += 1;
          } catch (guestErr) {
            console.warn('Could not mint guest link for', cand.name, guestErr);
          }
        }

        let outreachQueued = false;
        let gmailSent = false;
        const alreadyQueuedForStage = outreachQueue.some(
          (d) =>
            d.candidate_id === cand.candidate_id &&
            d.type === (dir.outreachType === 'rejection' ? 'rejection' : 'progress')
        );

        if (
          dir.shouldQueueOutreach &&
          effectivePolicy.autoDraftOutreach &&
          dir.outreachType !== 'none' &&
          !alreadyQueuedForStage
        ) {
          const finalBody = mintedUrl
            ? dir.outreachBody.includes('[GUEST_PORTAL_LINK]')
              ? dir.outreachBody.replace('[GUEST_PORTAL_LINK]', mintedUrl)
              : `${dir.outreachBody}\n\nYour Locked Candidate Interview Link (48h validity):\n${mintedUrl}`
            : dir.outreachBody.replace('[GUEST_PORTAL_LINK]', '').trim();

          const draftObj: OutreachDraft = {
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

          if (fromStage !== dir.targetStage) {
            setOutreachQueue((prev) => [draftObj, ...prev]);
          } else {
            gmailSent = await dispatchDraftOrSendGmail(
              cand,
              draftObj,
              `orchestrator_${dir.action}`
            );
          }
          outreachQueued = true;
          actionsAppliedCount += 1;
        }

        const isPendingStageMove = (prevStageMap.get(cand.candidate_id) || fromStage) !== dir.targetStage;
        executionLogs.push({
          candidateId: cand.candidate_id,
          candidateName: cand.name,
          fromStage: prevStageMap.get(cand.candidate_id) || fromStage,
          toStage: dir.targetStage,
          action: dir.action,
          rationale: dir.rationale,
          codingAssigned: Boolean(codingAssignedMap.get(cand.candidate_id)),
          guestLinkUrl: mintedUrl,
          outreachQueued,
          gmailSent,
          pendingHumanApproval: isPendingStageMove,
          approvalState: isPendingStageMove ? 'pending' : undefined,
        });
      }

      setLastAutopilotResult(result);
      setExecutedDirectives(executionLogs);
      onIncrementAutopilotActions?.(Math.max(1, actionsAppliedCount));
      appendAudit(
        'Multi-Agent Orchestrator',
        `Evaluated ${executionLogs.length} candidate(s) (${executionLogs.filter((l) => l.pendingHumanApproval).length} stage move(s) awaiting recruiter approval, ${executionLogs.filter((l) => l.guestLinkUrl).length} guest links active)`,
        activeBrief.job_title
      );
    } catch (err: unknown) {
      setAutopilotError(
        err instanceof Error
          ? err.message
          : 'Failed to run Multi-Agent Pipeline Orchestrator.'
      );
    } finally {
      setIsRunningAutopilot(false);
    }
  };

  // Sorted & filtered candidates
  const sortedCandidates = useMemo(() => {
    let result = [...visibleRoleCandidates];

    if (statusFilter !== 'all') {
      result = result.filter((c) => {
        if (statusFilter === 'advanced') {
          return c.decision_status.includes('Advanced') || c.decision_status.includes('Hired');
        }
        if (statusFilter === 'pending') {
          return c.decision_status.includes('Pending');
        }
        if (statusFilter === 'not_proceeding') {
          return c.decision_status.includes('Not proceeding');
        }
        if (['Screening', 'Technical', 'Interview', 'Offered', 'Rejected'].includes(statusFilter)) {
          return getCandidateStage(c) === statusFilter;
        }
        return true;
      });
    }

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      result = result.filter((c) => {
        const matchesName =
          c.name.toLowerCase().includes(q) ||
          c.candidate_id.toLowerCase().includes(q) ||
          c.email.toLowerCase().includes(q);
        const matchesSkills = Object.keys(c.skill_scores || {}).some((skill) =>
          skill.toLowerCase().includes(q)
        );
        const matchesTags = (c.custom_tags || []).some((t) => t.toLowerCase().includes(q));
        const matchesStrengths = c.strengths?.some((s) => s.toLowerCase().includes(q));
        return matchesName || matchesSkills || matchesTags || matchesStrengths;
      });
    }

    if (selectedSkillTag) {
      const targetSkill = selectedSkillTag.toLowerCase();
      result = result.filter((c) =>
        Object.keys(c.skill_scores || {}).some((skill) => skill.toLowerCase() === targetSkill)
      );
    }

    if (selectedCustomTag) {
      const targetTag = selectedCustomTag.toLowerCase();
      result = result.filter((c) =>
        (c.custom_tags || []).some((t) => t.toLowerCase() === targetTag)
      );
    }

    result.sort((a, b) => {
      let comparison = 0;
      if (sortField === 'score') {
        comparison = b.overall_score - a.overall_score;
      } else if (sortField === 'ats') {
        comparison =
          getCandidateATSScore(b, brief).overall_ats_score -
          getCandidateATSScore(a, brief).overall_ats_score;
      } else if (sortField === 'technical') {
        comparison = (b.dimension_scores?.technical ?? 0) - (a.dimension_scores?.technical ?? 0);
      } else if (sortField === 'experience') {
        comparison = (b.dimension_scores?.experience ?? 0) - (a.dimension_scores?.experience ?? 0);
      } else if (sortField === 'name') {
        comparison = a.name.localeCompare(b.name);
      }
      if (comparison === 0) {
        comparison = a.candidate_id.localeCompare(b.candidate_id);
      }
      return sortDirection === 'desc' ? comparison : -comparison;
    });

    return result;
  }, [visibleRoleCandidates, sortField, sortDirection, statusFilter, searchQuery, selectedSkillTag, selectedCustomTag, brief]);

  // Active selected candidate for the Selected Candidate Details view
  const activeCandidate = useMemo(() => {
    return (
      candidates.find((c) => c.candidate_id === effectiveSelectedId) ||
      sortedCandidates[0] ||
      candidates[0] ||
      null
    );
  }, [candidates, effectiveSelectedId, sortedCandidates]);

  const runResumeAIAnalysis = async (cand: Candidate, forceRefresh = false) => {
    const resumeText = (cand.resume_text || cand.resume_profile || '').trim();
    if (!resumeText) return;
    if (!forceRefresh && (cand.ai_insights || analyzingInsightIds[cand.candidate_id])) {
      return;
    }

    autoAnalyzedIdsRef.current.add(cand.candidate_id);
    setAnalyzingInsightIds((prev) => ({ ...prev, [cand.candidate_id]: true }));
    setInsightErrors((prev) => {
      const next = { ...prev };
      delete next[cand.candidate_id];
      return next;
    });

    try {
      const reqSkills = (brief?.requirements || requirementsText)
        .split(/[\n,;]+/)
        .map((s) => s.trim())
        .filter(Boolean);

      const insights = await generateResumeAIInsights({
        candidateName: cand.name,
        resumeText,
        targetRole: brief?.job_title || cand.role || jobTitle,
        jobDescription: brief?.jd,
        requiredSkills: reqSkills,
        experienceYears: cand.experience_years,
        educationSummary: cand.education_summary,
        overallScore: cand.overall_score,
      });

      const patternCount = Array.isArray(insights?.careerPatterns)
        ? insights.careerPatterns.length
        : 0;

      setCandidates((prev) =>
        prev.map((c) => {
          if (c.candidate_id !== cand.candidate_id) return c;
          return {
            ...c,
            ai_insights: insights,
          };
        })
      );

      setEvents((prev) => [
        ...prev,
        {
          timestamp: new Date().toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          }),
          actor: 'AI Brain',
          action: `Synthesized brief summary & ${patternCount} resume patterns`,
          subject: `${cand.name} (${cand.candidate_id})`,
        },
      ]);
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Could not generate AI summary & pattern insights right now.';
      setInsightErrors((prev) => ({ ...prev, [cand.candidate_id]: msg }));

      const fallbackInsights = buildLocalResumeInsights(cand, brief);
      setCandidates((prev) =>
        prev.map((c) => {
          if (c.candidate_id !== cand.candidate_id) return c;
          return {
            ...c,
            ai_insights: fallbackInsights,
          };
        })
      );
    } finally {
      setAnalyzingInsightIds((prev) => ({ ...prev, [cand.candidate_id]: false }));
    }
  };

  useEffect(() => {
    if (!activeCandidate) return;
    if (
      !activeCandidate.ai_insights &&
      !autoAnalyzedIdsRef.current.has(activeCandidate.candidate_id) &&
      !analyzingInsightIds[activeCandidate.candidate_id]
    ) {
      autoAnalyzedIdsRef.current.add(activeCandidate.candidate_id);
      const baselineInsights = buildLocalResumeInsights(activeCandidate, brief);
      setCandidates((prev) =>
        prev.map((c) => {
          if (c.candidate_id !== activeCandidate.candidate_id || c.ai_insights) return c;
          return {
            ...c,
            ai_insights: baselineInsights,
          };
        })
      );
    }
  }, [activeCandidate?.candidate_id]);

  const availableSkillTags = useMemo(() => {
    const map = new Map<string, number>();
    candidates.forEach((c) => {
      Object.keys(c.skill_scores || {}).forEach((skill) => {
        map.set(skill, (map.get(skill) || 0) + 1);
      });
    });
    return Array.from(map.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([skill, count]) => ({ skill, count }));
  }, [candidates]);

  const availableCustomTags = useMemo(() => {
    const set = new Set<string>(PRESET_CUSTOM_TAGS);
    candidates.forEach((c) => {
      (c.custom_tags || []).forEach((t) => set.add(t));
    });
    return Array.from(set);
  }, [candidates]);

  // Count of candidates whose outreach is overdue for a follow-up reminder
  const overdueFollowUpCount = useMemo(() => {
    const now = Date.now();
    return outreachQueue.filter((d) => {
      if (d.response_status === 'responded') return false;
      const thresholdDays = d.reminder_days ?? 3;
      if (!d.sent_at) return false;
      const sentTime = new Date(d.sent_at).getTime();
      const days = Math.floor((now - sentTime) / (1000 * 60 * 60 * 24));
      return days >= thresholdDays;
    }).length;
  }, [outreachQueue]);

  const defaultCompareAId =
    activeCandidate?.candidate_id ||
    sortedCandidates[0]?.candidate_id ||
    candidates[0]?.candidate_id ||
    null;
  const defaultCompareBId =
    sortedCandidates.find((c) => c.candidate_id !== defaultCompareAId)?.candidate_id ||
    candidates.find((c) => c.candidate_id !== defaultCompareAId)?.candidate_id ||
    null;

  const effectiveCompareAId =
    selectedCompareIds[0] && candidates.some((c) => c.candidate_id === selectedCompareIds[0])
      ? selectedCompareIds[0]
      : defaultCompareAId;
  const effectiveCompareBId =
    selectedCompareIds[1] &&
    selectedCompareIds[1] !== effectiveCompareAId &&
    candidates.some((c) => c.candidate_id === selectedCompareIds[1])
      ? selectedCompareIds[1]
      : candidates.find(
          (c) => c.candidate_id === defaultCompareBId && c.candidate_id !== effectiveCompareAId
        )?.candidate_id ||
        sortedCandidates.find((c) => c.candidate_id !== effectiveCompareAId)?.candidate_id ||
        candidates.find((c) => c.candidate_id !== effectiveCompareAId)?.candidate_id ||
        null;

  const compareCandA =
    candidates.find((c) => c.candidate_id === effectiveCompareAId) || sortedCandidates[0] || candidates[0];
  const compareCandB =
    candidates.find((c) => c.candidate_id === effectiveCompareBId) ||
    sortedCandidates.find((c) => c.candidate_id !== compareCandA?.candidate_id) ||
    sortedCandidates[1] ||
    candidates[1];

  const focusSelectedCandidateDetails = (candidateId: string) => {
    selectCandidate(candidateId);
    setSelectedDetailTab('overview');
    setWorkspaceSection('pipeline');
    if (pipelineViewMode === 'compare' || pipelineViewMode === 'heatmap' || pipelineViewMode === 'shortlist') {
      setPipelineViewMode('split');
    }
    setTimeout(() => {
      document
        .getElementById('selected-candidate-panel')
        ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 80);
  };

  const openResumeIntakeSection = (mode: 'bulk' | 'single') => {
    setIntakeMode(mode);
    setWorkspaceSection('intake');
    setTimeout(() => {
      document
        .getElementById('resume-intake-section')
        ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      if (mode === 'single') {
        resumeTextareaRef.current?.focus({ preventScroll: true });
      }
    }, 80);
  };

  // Direct 1-click resume file upload -> parse -> evaluate -> select & display details
  const handleQuickUploadResume = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const candCheck = checkQuota({
      resource: 'candidates',
      currentCandidatesCount: candidates.length,
      requestedAmount: 1,
    });
    const screenCheck = checkQuota({
      resource: 'screenings',
      requestedAmount: 1,
    });
    if (!candCheck.allowed || !screenCheck.allowed) {
      setUploadErrorMessage(
        (!candCheck.allowed ? candCheck.reason : screenCheck.reason) ||
          'Company plan quota reached. Upgrade your subscription in Team & Billing to screen more resumes.'
      );
      openResumeIntakeSection('single');
      return;
    }

    setIsReadingResumeFile(true);
    setUploadErrorMessage(null);
    try {
      const extracted = await extractTextFromResumeFile(file);

      if (extracted.usedFallback || !extracted.text.trim()) {
        setUploadedFileName(file.name);
        setResumeTextInput('');
        setCandidateNameInput(extractNameFromFileName(file.name));
        setCandidateEmailInput('');
        setCandidatePhoneInput('');
        setGithubUrl('');
        setLinkedinUrl('');
        setPortfolioUrl('');
        setWorkHighlights('');
        setLastParsedData(null);
        setAutoFillNotification(null);
        setUploadErrorMessage(
          extracted.errorReason ||
            `Could not extract text from "${file.name}". Please paste the resume text below instead.`
        );
        openResumeIntakeSection('single');
        return;
      }

      const activeBrief: HiringBrief = brief || {
        company_name: companyName,
        job_title: jobTitle,
        location,
        headcount,
        salary_budget: salaryBudget,
        timeline,
        requirements: requirementsText,
        jd: '',
        status: 'Approved by recruiter — publishing integration required',
      };

      if (brief && !brief.status.includes('Approved')) {
        setBrief({
          ...brief,
          status: 'Approved by recruiter — publishing integration required',
        });
      }

      const requiredSkills = activeBrief.requirements
        .split(/[\n,;]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      const parsed = parseResumeText(extracted.text, requiredSkills, file.name);

      const rawScreened = recruitmentAgent.screenResume(
        parsed.candidateName,
        parsed.candidateEmail,
        extracted.text,
        activeBrief.job_title,
        requiredSkills,
        [],
        true,
        parsed.candidatePhone,
        activeBrief,
        file.name
      );
      const consentNowIso = new Date().toISOString();
      const screenedCandidate: Candidate = {
        ...rawScreened,
        consent_status: 'granted',
        consent_granted_at: consentNowIso,
        consent_scope: {
          automatedEvaluation: true,
          recordingAndTranscript: false,
          talentPoolRetention: memoryConsent,
        },
        retention_days: retentionDays,
        retention_expires_at: computeRetentionExpiryIso(consentNowIso, retentionDays),
      };

      const expInfo = extractExperienceYearsFromResume(
        screenedCandidate.resume_text,
        screenedCandidate.experience_years
      );
      const uploaderLabel = user?.displayName || user?.email || 'Recruiter';
      const upsertResult = upsertCandidateWithVersioning(
        candidates,
        {
          ...screenedCandidate,
          experience_years_num: expInfo.years,
        },
        { sourceChannel: 'upload', uploadedBy: uploaderLabel }
      );
      const finalCandidate = upsertResult.targetCandidate;

      setCandidates(upsertResult.nextCandidates);
      setStatusFilter('all');
      setSearchQuery('');
      setSelectedSkillTag(null);
      setSelectedCustomTag(null);
      setJustUploadedCandidateId(finalCandidate.candidate_id);
      focusSelectedCandidateDetails(finalCandidate.candidate_id);

      appendAudit(
        upsertResult.mergedIntoExisting ? 'Deduplication & Versioning' : 'AI Screener',
        upsertResult.mergedIntoExisting
          ? `${upsertResult.duplicateReason || `Updated resume to v${upsertResult.versionNumber}`} (Match: ${finalCandidate.overall_score}%)`
          : `Uploaded & evaluated ${extracted.fileType} resume "${file.name}" (Match: ${finalCandidate.overall_score}%, ATS: ${finalCandidate.ats_score ?? getCandidateATSScore(finalCandidate, activeBrief).overall_ats_score}%)`,
        `${finalCandidate.role}: ${finalCandidate.name} (${finalCandidate.candidate_id})`
      );

      void runResumeAIAnalysis(finalCandidate, true);
      void runAutonomousIntakeChain([finalCandidate], activeBrief);
      void recordUsageMetric({ resumesScreened: 1 });
    } finally {
      setIsReadingResumeFile(false);
    }
  };

  // Handle batch-screened resumes from BulkResumeShortlistPanel (updates pipeline + runs throttled AI enrichment)
  const handleBulkBatchProcessed = (
    newCandidates: Candidate[],
    meta: { fileCount: number; skippedCount: number }
  ) => {
    if (newCandidates.length === 0) return;
    void recordUsageMetric({ resumesScreened: newCandidates.length, bulkBatchesRun: 1 });

    const uploaderLabel = user?.displayName || user?.email || 'Recruiter';
    let workingList = [...candidates];
    const resolvedBatch: Candidate[] = [];
    let mergedDuplicatesCount = 0;

    for (const incoming of newCandidates) {
      const expInfo = extractExperienceYearsFromResume(
        incoming.resume_text,
        incoming.experience_years
      );
      const upsertRes = upsertCandidateWithVersioning(
        workingList,
        {
          ...incoming,
          experience_years_num: expInfo.years,
        },
        { sourceChannel: 'bulk', uploadedBy: uploaderLabel }
      );
      workingList = upsertRes.nextCandidates;
      resolvedBatch.push(upsertRes.targetCandidate);
      if (upsertRes.mergedIntoExisting) mergedDuplicatesCount += 1;
    }

    const sortedNew = [...resolvedBatch].sort(
      (a, b) => (Number(b.overall_score) || 0) - (Number(a.overall_score) || 0)
    );
    const topCand = sortedNew[0];

    setCandidates(workingList);
    setLastBulkBatchIds(sortedNew.map((c) => c.candidate_id));
    setStatusFilter('all');
    setSearchQuery('');
    setSelectedSkillTag(null);
    setSelectedCustomTag(null);
    setJustUploadedCandidateId(topCand.candidate_id);
    selectCandidate(topCand.candidate_id);

    const activeBrief: HiringBrief = brief || {
      company_name: companyName,
      job_title: jobTitle,
      location,
      headcount,
      salary_budget: salaryBudget,
      timeline,
      requirements: requirementsText,
      jd: '',
      status: 'Approved by recruiter — publishing integration required',
    };

    if (brief && !brief.status.includes('Approved')) {
      setBrief({
        ...brief,
        status: 'Approved by recruiter — publishing integration required',
      });
    }

    appendAudit(
      'AI Bulk Screener',
      `Screened ${sortedNew.length} resumes (${meta.skippedCount} skipped) — Top candidate: ${topCand.name} (${topCand.overall_score}%)`,
      `${activeBrief.job_title}: ${sortedNew.length} Candidates`
    );

    // Enrich top 5 shortlisted candidates with Gemini deep insights (avoids API burst limits)
    sortedNew.slice(0, 5).forEach((cand) => {
      void runResumeAIAnalysis(cand, true);
    });
    void runAutonomousIntakeChain(sortedNew.slice(0, 10), activeBrief);
  };

  // Handlers
  const handleOpenEmailDraftModal = (cand: Candidate, type?: EmailDraftType) => {
    const isReject =
      cand.decision_status?.includes('Not proceeding') || cand.recruiter_decision === 'reject';
    const chosenType = type || (isReject ? 'rejection' : 'progress');
    setEmailModalCandidate(cand);
    setEmailModalInitialType(chosenType);
    setShowEmailModal(true);
    setOpenMoreMenuId(null);
    appendAudit('Recruiter', `Opened email draft (${chosenType})`, `${cand.name} (${cand.candidate_id})`);
  };

  const handleQueueEmailDraft = (draft: OutreachDraft, reasonCategory: string) => {
    const isSent =
      draft.delivery_channel === 'gmail' || draft.status === 'Sent / Dispatched';
    const stampedDraft: OutreachDraft = {
      ...draft,
      sent_at: isSent ? draft.sent_at || new Date().toISOString() : undefined,
      reminder_days: draft.reminder_days ?? 3,
      response_status: isSent ? draft.response_status ?? 'waiting' : undefined,
      status: isSent ? 'Sent / Dispatched' : 'Draft — not sent or scheduled',
    };
    setOutreachQueue((prev) => [stampedDraft, ...prev]);
    appendAudit(
      isSent && draft.delivery_channel === 'gmail' ? 'Gmail' : 'Recruiter',
      isSent && draft.delivery_channel === 'gmail'
        ? `Sent ${draft.type} email directly to ${draft.candidate_email}`
        : `Saved ${draft.type} email draft (${reasonCategory.replace(/_/g, ' ')})`,
      `${draft.candidate_name} (${draft.candidate_id})`
    );
  };

  const handleUpdateCandidateEmail = (candidateId: string, email: string) => {
    setCandidates((prev) =>
      prev.map((c) => (c.candidate_id === candidateId ? { ...c, email } : c))
    );
  };

  const handleOpenPersona = (cand: Candidate) => {
    let target = cand;
    if (!cand.persona) {
      const persona = generateCandidatePersona(cand, brief);
      target = { ...cand, persona };
      setCandidates((prev) => prev.map((c) => (c.candidate_id === cand.candidate_id ? target : c)));
      appendAudit(
        'AI Agent',
        `Generated Candidate Persona summary (${persona.archetype})`,
        `${cand.name} (${cand.candidate_id})`
      );
    }
    setPersonaModalCandidate(target);
    setShowPersonaModal(true);
    setOpenMoreMenuId(null);
  };

  const handleRegeneratePersona = (candidateId: string) => {
    setGeneratingPersonaId(candidateId);
    const cand = candidates.find((c) => c.candidate_id === candidateId);
    if (!cand) {
      setGeneratingPersonaId(null);
      return;
    }
    const persona = generateCandidatePersona(cand, brief);
    const updated = { ...cand, persona };
    setCandidates((prev) => prev.map((c) => (c.candidate_id === candidateId ? updated : c)));
    if (personaModalCandidate?.candidate_id === candidateId) {
      setPersonaModalCandidate(updated);
    }
    appendAudit('AI Agent', `Refreshed Candidate Persona (${persona.archetype})`, `${cand.name} (${cand.candidate_id})`);
    setTimeout(() => {
      setGeneratingPersonaId(null);
    }, 300);
  };

  const handleOpenScheduler = (cand?: Candidate) => {
    const target = cand || activeCandidate || sortedCandidates[0] || candidates[0] || null;
    setSchedulerCandidate(target);
    setShowSchedulerModal(true);
    setOpenMoreMenuId(null);
    if (target) {
      appendAudit('Recruiter', `Opened Interview Scheduler for ${target.name}`, `${target.name} (${target.candidate_id})`);
    }
  };

  const handleConfirmScheduledInterview = (scheduled: ScheduledInterview) => {
    if (onExternalConfirmScheduledInterview) {
      onExternalConfirmScheduledInterview(scheduled);
      return;
    }

    setLocalScheduledInterviews((prev) => [scheduled, ...prev]);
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
      'Scheduler',
      `Scheduled ${scheduled.durationMinutes}m ${scheduled.roundName} (${platformLabel}) on ${scheduled.dateStr} at ${scheduled.startTime} EST`,
      `${scheduled.candidateName} (${scheduled.candidateId})`
    );
  };

  const handleUpdateScheduledInterview = (updated: ScheduledInterview) => {
    if (onExternalUpdateScheduledInterview) {
      onExternalUpdateScheduledInterview(updated);
      return;
    }
    setLocalScheduledInterviews((prev) =>
      prev.map((item) => (item.id === updated.id ? updated : item))
    );
    appendAudit(
      updated.isRealGoogleCalendarEvent ? 'Google Calendar' : 'Scheduler',
      `Rescheduled ${updated.roundName} to ${updated.dateStr} at ${updated.startTime}`,
      `${updated.candidateName} (${updated.candidateId})`
    );
  };

  const handleCancelScheduledInterview = (interviewId: string) => {
    if (onExternalCancelScheduledInterview) {
      onExternalCancelScheduledInterview(interviewId);
      return;
    }
    const target = localScheduledInterviews.find((item) => item.id === interviewId);
    setLocalScheduledInterviews((prev) =>
      prev.map((item) =>
        item.id === interviewId ? { ...item, status: 'Cancelled' } : item
      )
    );
    if (target) {
      appendAudit(
        target.isRealGoogleCalendarEvent ? 'Google Calendar' : 'Scheduler',
        `Cancelled ${target.roundName} on ${target.dateStr}`,
        `${target.candidateName} (${target.candidateId})`
      );
    }
  };

  const handleOpenFeedbackModal = (cand: Candidate) => {
    setFeedbackCandidate(cand);
    setShowFeedbackModal(true);
    setOpenMoreMenuId(null);
    appendAudit('Recruiter', `Opened Interview Feedback form for ${cand.name}`, `${cand.name} (${cand.candidate_id})`);
  };

  const handleSaveFeedbackReport = (candidateId: string, feedback: InterviewRoundFeedback) => {
    setCandidates((prev) =>
      prev.map((c) => {
        if (c.candidate_id !== candidateId) return c;
        const existing = c.interview_feedback_reports || [];
        const updatedReports = existing.some((f) => f.id === feedback.id)
          ? existing.map((f) => (f.id === feedback.id ? feedback : f))
          : [feedback, ...existing];
        return {
          ...c,
          interview_feedback_reports: updatedReports,
        };
      })
    );

    if (feedbackCandidate?.candidate_id === candidateId) {
      setFeedbackCandidate((prev) =>
        prev
          ? {
              ...prev,
              interview_feedback_reports: (prev.interview_feedback_reports || []).some(
                (f) => f.id === feedback.id
              )
                ? prev.interview_feedback_reports!.map((f) => (f.id === feedback.id ? feedback : f))
                : [feedback, ...(prev.interview_feedback_reports || [])],
            }
          : null
      );
    }

    appendAudit(
      'Evaluation Engine',
      `Saved standardized evaluation report: ${feedback.overallRecommendation} (${feedback.evaluationReport?.compositeScore || 85}/100)`,
      `${feedback.candidateName} (${candidateId})`
    );
  };

  const handleToggleSelectCandidate = (candidateId: string) => {
    setSelectedCandidateIds((prev) =>
      prev.includes(candidateId) ? prev.filter((id) => id !== candidateId) : [...prev, candidateId]
    );
  };

  const handleSelectAllFiltered = () => {
    const filteredIds = sortedCandidates.map((c) => c.candidate_id);
    setSelectedCandidateIds(filteredIds);
    appendAudit('Recruiter', `Selected all ${filteredIds.length} candidates for bulk action`, `${filteredIds.length} Candidates`);
  };

  const handleDeselectAll = () => {
    setSelectedCandidateIds([]);
  };

  const handleSelectAboveCutoff = () => {
    const above = sortedCandidates.filter((c) => c.overall_score >= cutoffScore).map((c) => c.candidate_id);
    setSelectedCandidateIds(above);
    appendAudit('Recruiter', `Selected ${above.length} candidates above cutoff (>=${cutoffScore}%)`, `${above.length} Candidates`);
  };

  const handleBulkStageChange = (newStage: HiringStage, candidateIds: string[]) => {
    setCandidates((prev) =>
      prev.map((c) => {
        if (!candidateIds.includes(c.candidate_id)) return c;
        let decision_status = c.decision_status;
        let recruiter_decision = c.recruiter_decision;
        let current_round = c.current_round;

        if (newStage === 'Rejected') {
          recruiter_decision = 'reject';
          decision_status = 'Not proceeding (recruiter decision)';
        } else if (newStage === 'Offered') {
          recruiter_decision = 'advance';
          decision_status = 'Hired by recruiter';
        } else if (newStage === 'Technical') {
          recruiter_decision = 'advance';
          decision_status = 'Advanced by recruiter';
          current_round = 'coding';
        } else if (newStage === 'Interview') {
          recruiter_decision = 'advance';
          decision_status = 'Advanced by recruiter';
          current_round = 'technical';
        } else if (newStage === 'Screening') {
          recruiter_decision = 'hold';
          decision_status = 'Pending recruiter review';
        }

        return {
          ...c,
          stage: newStage,
          decision_status,
          recruiter_decision,
          current_round,
        };
      })
    );
    appendAudit('Recruiter', `Bulk updated stage to "${newStage}" for ${candidateIds.length} candidate(s)`, candidateIds.join(', '));
  };

  const handleBulkAdvance = (candidateIds: string[]) => {
    setCandidates((prev) =>
      prev.map((c) =>
        candidateIds.includes(c.candidate_id)
          ? { ...c, recruiter_decision: 'advance', decision_status: 'Advanced by recruiter' }
          : c
      )
    );
    appendAudit('Recruiter', `Bulk advanced ${candidateIds.length} candidate(s)`, candidateIds.join(', '));
  };

  const handleBulkReject = (candidateIds: string[]) => {
    setCandidates((prev) =>
      prev.map((c) =>
        candidateIds.includes(c.candidate_id)
          ? { ...c, recruiter_decision: 'reject', decision_status: 'Not proceeding (recruiter decision)' }
          : c
      )
    );
    appendAudit('Recruiter', `Bulk declined ${candidateIds.length} candidate(s)`, candidateIds.join(', '));
  };

  const handleBulkAssignCoding = (candidateIds: string[]) => {
    if (!brief) return;
    const challenge = recruitmentAgent.generateCodingChallenge(brief.job_title, 'Medium');
    setCandidates((prev) =>
      prev.map((c) => {
        if (!candidateIds.includes(c.candidate_id)) return c;
        return {
          ...c,
          rounds: {
            ...(c.rounds || {}),
            coding: {
              ...(c.rounds?.coding || {}),
              challenge_version: (c.rounds?.coding?.challenge_version || 0) + 1,
              challenge,
              candidate_submission: challenge.starter_code,
            },
          },
        };
      })
    );
    appendAudit('Agent', `Assigned coding challenges to ${candidateIds.length} candidate(s)`, candidateIds.join(', '));
  };

  const handleBulkQueueEmails = (drafts: OutreachDraft[], description: string) => {
    const stamped = drafts.map((d) => ({
      ...d,
      sent_at: d.sent_at || new Date().toISOString(),
      reminder_days: d.reminder_days ?? 3,
      response_status: d.response_status ?? 'waiting',
      status: 'Sent / Dispatched',
    }));
    setOutreachQueue((prev) => [...stamped, ...prev]);
    appendAudit('Recruiter', `Queued & dispatched ${drafts.length} emails (${description})`, `${drafts.length} Candidates`);
  };

  const handleToggleCompareCandidate = (candidateId: string) => {
    setOpenMoreMenuId(null);
    setSelectedCompareIds((prev) => {
      let next: string[];
      if (prev.includes(candidateId)) {
        next = prev.filter((id) => id !== candidateId);
      } else if (prev.length >= 2) {
        next = [prev[0], candidateId];
      } else {
        next = [...prev, candidateId];
      }

      if (next.length === 2 && !prev.includes(candidateId)) {
        setWorkspaceSection('pipeline');
        setPipelineViewMode('compare');
        const cA = candidates.find((c) => c.candidate_id === next[0]);
        const cB = candidates.find((c) => c.candidate_id === next[1]);
        appendAudit('Recruiter', 'Compared two candidates side-by-side', `${cA?.name || next[0]} vs ${cB?.name || next[1]}`);
      }
      return next;
    });
  };

  const handleLaunchCompare = (idA?: string, idB?: string) => {
    let finalA = idA;
    let finalB = idB;

    if (!finalA || !finalB) {
      if (selectedCompareIds.length >= 2) {
        finalA = selectedCompareIds[0];
        finalB = selectedCompareIds[1];
      } else if (selectedCompareIds.length === 1) {
        finalA = selectedCompareIds[0];
        finalB =
          sortedCandidates.find((c) => c.candidate_id !== finalA)?.candidate_id ||
          candidates.find((c) => c.candidate_id !== finalA)?.candidate_id;
      } else if (activeCandidate && candidates.length >= 2) {
        finalA = activeCandidate.candidate_id;
        finalB =
          sortedCandidates.find((c) => c.candidate_id !== finalA)?.candidate_id ||
          candidates.find((c) => c.candidate_id !== finalA)?.candidate_id;
      } else if (sortedCandidates.length >= 2) {
        finalA = sortedCandidates[0]?.candidate_id;
        finalB = sortedCandidates[1]?.candidate_id;
      }
    }

    if (finalA && finalB && finalA !== finalB) {
      setSelectedCompareIds([finalA, finalB]);
      setWorkspaceSection('pipeline');
      setPipelineViewMode('compare');
      const cA = candidates.find((c) => c.candidate_id === finalA);
      const cB = candidates.find((c) => c.candidate_id === finalB);
      appendAudit('Recruiter', 'Compared two candidates side-by-side', `${cA?.name || finalA} vs ${cB?.name || finalB}`);
    }
  };

  const handleAddCustomTag = (candidateId: string, rawTag: string) => {
    const trimmed = rawTag.trim();
    if (!trimmed) return;
    setCandidates((prev) =>
      prev.map((c) => {
        if (c.candidate_id !== candidateId) return c;
        const current = c.custom_tags || [];
        if (current.some((t) => t.toLowerCase() === trimmed.toLowerCase())) return c;
        return { ...c, custom_tags: [...current, trimmed] };
      })
    );
    setNewTagInput('');
    appendAudit('Recruiter', `Added label "${trimmed}" to candidate`, candidateId);
  };

  const handleRemoveCustomTag = (candidateId: string, tagToRemove: string) => {
    setCandidates((prev) =>
      prev.map((c) => {
        if (c.candidate_id !== candidateId) return c;
        return {
          ...c,
          custom_tags: (c.custom_tags || []).filter((t) => t !== tagToRemove),
        };
      })
    );
    appendAudit('Recruiter', `Removed label "${tagToRemove}" from candidate`, candidateId);
  };

  const handleRolePresetChange = (role: string) => {
    setSelectedRolePreset(role);
    setJobTitle(role);
    if (ROLE_REQUIREMENTS[role]) {
      setRequirementsText(ROLE_REQUIREMENTS[role].join(', '));
    }
  };

  const handleGenerateJd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!jobTitle.trim() || !requirementsText.trim()) return;

    const { jd, rubric } = recruitmentAgent.generateJobDescription({
      company_name: companyName,
      job_title: jobTitle,
      location,
      headcount,
      salary_budget: salaryBudget,
      timeline,
      requirements: requirementsText,
    });

    const newBrief: HiringBrief = {
      company_name: companyName,
      job_title: jobTitle,
      location,
      headcount,
      salary_budget: salaryBudget,
      timeline,
      requirements: requirementsText,
      jd,
      status: 'Approved by recruiter — publishing integration required',
      evaluation_rubric: rubric,
    };

    setBrief(newBrief);
    appendAudit('AI Agent', 'Updated job description & evaluation rubric', jobTitle);
  };

  const handleApproveJd = () => {
    if (!brief) return;
    setBrief({
      ...brief,
      status: 'Approved by recruiter — publishing integration required',
    });
    appendAudit('Recruiter', 'Approved job description', brief.job_title);
  };

  const handleSelectSamplePreset = (preset: SampleResumePreset) => {
    setSelectedPresetId(preset.id);
    setUploadedFileName(`${preset.candidateName.replace(/\s+/g, '_')}_Resume.txt`);
    setCandidateNameInput(preset.candidateName);
    setCandidateEmailInput(preset.candidateEmail);
    setResumeTextInput(preset.resumeText);
    setGithubUrl(preset.githubUrl);
    setLinkedinUrl(preset.linkedinUrl);
    setPortfolioUrl(preset.portfolioUrl);
    setWorkHighlights(preset.workHighlights);

    const requiredSkills = brief
      ? brief.requirements.split(/[\n,;]+/).map((s) => s.trim()).filter(Boolean)
      : [];
    const parsed = parseResumeText(preset.resumeText, requiredSkills);
    if (parsed.candidatePhone) {
      setCandidatePhoneInput(parsed.candidatePhone);
    }
    setLastParsedData(parsed);
    setAutoFillNotification(`Loaded sample resume for ${preset.name}. Click "Screen & View Candidate Details" below to evaluate.`);
  };

  const applyExtractedFieldsFromText = (
    rawText: string,
    onlyFillEmpty: boolean
  ): { parsed: ParsedResumeData; filledCount: number } => {
    const requiredSkills = brief
      ? brief.requirements.split(/[\n,;]+/).map((s) => s.trim()).filter(Boolean)
      : [];
    const parsed = parseResumeText(rawText, requiredSkills, uploadedFileName || undefined);
    setLastParsedData(parsed);

    let filledCount = 0;
    if (parsed.candidateName && (!onlyFillEmpty || !candidateNameInput.trim())) {
      setCandidateNameInput(parsed.candidateName);
      filledCount++;
    }
    if (parsed.candidateEmail && (!onlyFillEmpty || !candidateEmailInput.trim())) {
      setCandidateEmailInput(parsed.candidateEmail);
      filledCount++;
    }
    if (parsed.candidatePhone && (!onlyFillEmpty || !candidatePhoneInput.trim())) {
      setCandidatePhoneInput(parsed.candidatePhone);
      filledCount++;
    }
    if (parsed.githubUrl && (!onlyFillEmpty || !githubUrl.trim())) {
      setGithubUrl(parsed.githubUrl);
      filledCount++;
    }
    if (parsed.linkedinUrl && (!onlyFillEmpty || !linkedinUrl.trim())) {
      setLinkedinUrl(parsed.linkedinUrl);
      filledCount++;
    }
    if (parsed.portfolioUrl && (!onlyFillEmpty || !portfolioUrl.trim())) {
      setPortfolioUrl(parsed.portfolioUrl);
      filledCount++;
    }
    if (parsed.workHighlights && (!onlyFillEmpty || !workHighlights.trim())) {
      setWorkHighlights(parsed.workHighlights);
      filledCount++;
    }
    return { parsed, filledCount };
  };

  const handleResumeTextChange = (nextText: string) => {
    setResumeTextInput(nextText);
    setUploadErrorMessage(null);
    if (nextText.trim().length >= 50) {
      const { parsed, filledCount } = applyExtractedFieldsFromText(nextText, true);
      if (filledCount > 0 || parsed.extractedSkills.length > 0) {
        setAutoFillNotification(
          `Detected ${parsed.candidateName || 'candidate'} (${parsed.extractedSkills.length} skills found, ${parsed.matchedSkills.length} matching role brief).`
        );
      }
    } else if (!nextText.trim()) {
      setLastParsedData(null);
      setAutoFillNotification(null);
    }
  };

  const handlePasteResumeFromClipboard = async () => {
    setUploadErrorMessage(null);
    try {
      if (!navigator.clipboard?.readText) {
        setUploadErrorMessage('Clipboard read is unavailable in this browser; click inside the text box and press Ctrl+V / Cmd+V.');
        resumeTextareaRef.current?.focus();
        return;
      }
      const clipText = await navigator.clipboard.readText();
      if (!clipText.trim()) {
        setUploadErrorMessage('Your clipboard is empty. Copy resume text first, then paste here.');
        resumeTextareaRef.current?.focus();
        return;
      }
      handleResumeTextChange(clipText);
    } catch {
      setUploadErrorMessage('Clipboard access was blocked by the browser; click inside the box below and press Ctrl+V / Cmd+V.');
      resumeTextareaRef.current?.focus();
    }
  };

  const handleAutoExtractFromResume = () => {
    if (!resumeTextInput.trim()) {
      setAutoFillNotification(null);
      setUploadErrorMessage('Paste or upload resume text first to extract candidate fields.');
      resumeTextareaRef.current?.focus();
      return;
    }

    setUploadErrorMessage(null);
    const { parsed, filledCount } = applyExtractedFieldsFromText(resumeTextInput, false);

    setAutoFillNotification(
      `Extracted ${filledCount} fields (${parsed.extractedSkills.length} skills found in resume, ${parsed.matchedSkills.length} matching role brief).`
    );
  };

  const handleClearScreeningForm = () => {
    setCandidateNameInput('');
    setCandidateEmailInput('');
    setCandidatePhoneInput('');
    setResumeTextInput('');
    setUploadedFileName(null);
    setGithubUrl('');
    setLinkedinUrl('');
    setPortfolioUrl('');
    setWorkHighlights('');
    setSelectedPresetId(null);
    setLastParsedData(null);
    setAutoFillNotification(null);
    setUploadErrorMessage(null);
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setIsReadingResumeFile(true);
    setUploadErrorMessage(null);
    setAutoFillNotification(null);
    try {
      const extracted = await extractTextFromResumeFile(file);
      setUploadedFileName(file.name);
      setSelectedPresetId(null);

      // Clear previous candidate form fields so stale data never leaks
      setCandidateNameInput('');
      setCandidateEmailInput('');
      setCandidatePhoneInput('');
      setGithubUrl('');
      setLinkedinUrl('');
      setPortfolioUrl('');
      setWorkHighlights('');

      if (extracted.usedFallback || !extracted.text.trim()) {
        setResumeTextInput('');
        setLastParsedData(null);
        setCandidateNameInput(extractNameFromFileName(file.name));
        setUploadErrorMessage(
          extracted.errorReason ||
            `No readable text layer found in "${file.name}". Please paste the resume text below.`
        );
        return;
      }

      setResumeTextInput(extracted.text);

      const requiredSkills = brief
        ? brief.requirements.split(/[\n,;]+/).map((s) => s.trim()).filter(Boolean)
        : [];
      const parsed = parseResumeText(extracted.text, requiredSkills, file.name);
      setLastParsedData(parsed);

      setCandidateNameInput(parsed.candidateName || extractNameFromFileName(file.name));
      setCandidateEmailInput(parsed.candidateEmail || '');
      setCandidatePhoneInput(parsed.candidatePhone || '');
      setGithubUrl(parsed.githubUrl || '');
      setLinkedinUrl(parsed.linkedinUrl || '');
      setPortfolioUrl(parsed.portfolioUrl || '');
      setWorkHighlights(parsed.workHighlights || '');

      setAutoFillNotification(
        `Extracted ${extracted.fileType} resume "${file.name}" for ${
          parsed.candidateName || 'candidate'
        } (${parsed.extractedSkills.length} skills extracted). Click "Screen & View Candidate Details" to add to pipeline.`
      );
    } finally {
      setIsReadingResumeFile(false);
    }
  };

  const handleScreenResume = (openSchedulerAfter: boolean = false) => {
    if (!resumeTextInput.trim()) return;

    const candCheck = checkQuota({
      resource: 'candidates',
      currentCandidatesCount: candidates.length,
      requestedAmount: 1,
    });
    const screenCheck = checkQuota({
      resource: 'screenings',
      requestedAmount: 1,
    });
    if (!candCheck.allowed || !screenCheck.allowed) {
      setUploadErrorMessage(
        (!candCheck.allowed ? candCheck.reason : screenCheck.reason) ||
          'Company plan quota reached. Upgrade your subscription in Team & Billing to screen more resumes.'
      );
      return;
    }

    const activeBrief: HiringBrief = brief || {
      company_name: companyName,
      job_title: jobTitle,
      location,
      headcount,
      salary_budget: salaryBudget,
      timeline,
      requirements: requirementsText,
      jd: '',
      status: 'Approved by recruiter — publishing integration required',
    };

    if (brief && !brief.status.includes('Approved')) {
      setBrief({
        ...brief,
        status: 'Approved by recruiter — publishing integration required',
      });
    }

    const requiredSkills = activeBrief.requirements
      .split(/[\n,;]+/)
      .map((s) => s.trim())
      .filter(Boolean);

    const digitalSources = [];
    if (githubUrl.trim()) {
      digitalSources.push({
        source_type: 'GitHub',
        source_ref: 'github',
        source_location: githubUrl.trim(),
        content: 'Candidate-provided link.',
      });
    }
    if (linkedinUrl.trim()) {
      digitalSources.push({
        source_type: 'LinkedIn',
        source_ref: 'linkedin',
        source_location: linkedinUrl.trim(),
        content: 'Candidate-provided link.',
      });
    }
    if (portfolioUrl.trim()) {
      digitalSources.push({
        source_type: 'Portfolio',
        source_ref: 'portfolio',
        source_location: portfolioUrl.trim(),
        content: 'Candidate-provided portfolio site.',
      });
    }
    if (workHighlights.trim()) {
      digitalSources.push({
        source_type: 'Candidate-submitted work highlights',
        source_ref: 'work_highlights',
        source_location: '',
        content: workHighlights.trim(),
      });
    }

    const rawScreened = recruitmentAgent.screenResume(
      candidateNameInput,
      candidateEmailInput,
      resumeTextInput,
      activeBrief.job_title,
      requiredSkills,
      digitalSources,
      memoryConsent,
      candidatePhoneInput,
      activeBrief,
      uploadedFileName || undefined
    );
    const consentNowIso = new Date().toISOString();
    const screenedCandidate: Candidate = {
      ...rawScreened,
      consent_status: processingConsent ? 'granted' : 'pending',
      consent_granted_at: processingConsent ? consentNowIso : undefined,
      consent_scope: {
        automatedEvaluation: processingConsent,
        recordingAndTranscript: false,
        talentPoolRetention: memoryConsent,
      },
      retention_days: retentionDays,
      retention_expires_at: computeRetentionExpiryIso(consentNowIso, retentionDays),
    };

    const expInfo = extractExperienceYearsFromResume(
      screenedCandidate.resume_text,
      screenedCandidate.experience_years
    );
    const uploaderLabel = user?.displayName || user?.email || 'Recruiter';
    const upsertResult = upsertCandidateWithVersioning(
      candidates,
      {
        ...screenedCandidate,
        experience_years_num: expInfo.years,
      },
      { sourceChannel: 'paste', uploadedBy: uploaderLabel }
    );
    const finalCandidate = upsertResult.targetCandidate;

    setCandidates(upsertResult.nextCandidates);
    setStatusFilter('all');
    setSearchQuery('');
    setSelectedSkillTag(null);
    setSelectedCustomTag(null);
    setJustUploadedCandidateId(finalCandidate.candidate_id);
    focusSelectedCandidateDetails(finalCandidate.candidate_id);

    appendAudit(
      upsertResult.mergedIntoExisting ? 'Deduplication & Versioning' : 'AI Screener',
      upsertResult.mergedIntoExisting
        ? `${upsertResult.duplicateReason || `Updated resume to v${upsertResult.versionNumber}`} (Match: ${finalCandidate.overall_score}%)`
        : `Screened resume (Match: ${finalCandidate.overall_score}%, ATS: ${finalCandidate.ats_score ?? getCandidateATSScore(finalCandidate, activeBrief).overall_ats_score}%)`,
      `${activeBrief.job_title}: ${finalCandidate.name} (${finalCandidate.candidate_id})`
    );

    void runResumeAIAnalysis(finalCandidate, true);
    void runAutonomousIntakeChain([finalCandidate], activeBrief);
    void recordUsageMetric({ resumesScreened: 1 });

    handleClearScreeningForm();

    if (openSchedulerAfter) {
      handleOpenScheduler(finalCandidate);
    }
  };

  const handleRecruiterDecision = (candidateId: string, decision: 'advance' | 'reject') => {
    setOpenMoreMenuId(null);
    setCandidates((prev) =>
      prev.map((c) => {
        if (c.candidate_id !== candidateId) return c;
        const status =
          decision === 'advance' ? 'Advanced by recruiter' : 'Not proceeding (recruiter decision)';
        return {
          ...c,
          recruiter_decision: decision,
          decision_status: status,
          pending_stage_recommendation: null,
        };
      })
    );

    const cand = candidates.find((c) => c.candidate_id === candidateId);
    appendAudit(
      'Recruiter',
      `Marked candidate as ${decision === 'advance' ? 'Advanced' : 'Not proceeding'}`,
      `${brief?.job_title || 'Role'}: ${cand?.name || candidateId}`
    );

    if (decision === 'advance' && cand) {
      const draft: OutreachDraft = {
        id: `draft-${Date.now()}`,
        type: 'round',
        candidate_id: cand.candidate_id,
        candidate_name: cand.name,
        candidate_email: cand.email,
        candidate_phone: cand.phone,
        round_name: 'coding',
        interview_format: 'Video interview with live coding exercise',
        subject: `Interview Invitation: ${brief?.job_title} at ${brief?.company_name || 'Our Company'}`,
        body: `Dear ${cand.name},\n\nWe were impressed by your background and would love to invite you to the Coding Round for the ${brief?.job_title} position.\n\nPlease let us know if the suggested availability works for you.\n\nBest regards,\nRecruitment Team`,
        call_script: `Hi ${cand.name}, calling from ${brief?.company_name}. We would like to schedule your technical coding round.`,
        availability: 'Upcoming weekdays, 10:00 AM – 4:00 PM EST',
        status: 'Draft — not sent or scheduled',
      };
      setOutreachQueue((prev) => [draft, ...prev]);
    } else if (decision === 'reject' && cand) {
      const draft: OutreachDraft = {
        id: `draft-${Date.now()}`,
        type: 'rejection',
        candidate_id: cand.candidate_id,
        candidate_name: cand.name,
        candidate_email: cand.email,
        candidate_phone: cand.phone,
        subject: `Application update regarding ${brief?.job_title} position`,
        body: `Dear ${cand.name},\n\nThank you for applying for the ${brief?.job_title} role at ${brief?.company_name || 'our company'}. After careful review, we have decided to move forward with other candidates for this opening.\n\nBest regards,\nRecruitment Team`,
        call_script: `Hi ${cand.name}, calling with an update regarding your application for ${brief?.job_title}.`,
        availability: 'N/A',
        status: 'Draft — not sent or scheduled',
      };
      setOutreachQueue((prev) => [draft, ...prev]);
    }
  };

  const runStageEntryAgentPlaybook = async (
    candidate: Candidate,
    newStage: HiringStage,
    activeBrief: HiringBrief
  ) => {
    if (!effectiveSystemAutopilot || !blueprintConfig.autoExecuteOnTransition[newStage]) {
      return;
    }

    const actionsSummary: string[] = [];

    if (newStage === 'Screening') {
      if (!candidate.ai_insights) {
        void runResumeAIAnalysis(candidate, false);
        actionsSummary.push('Triggered Resume Insights & ATS audit');
      }
    } else if (newStage === 'Technical') {
      const challenge =
        candidate.rounds?.coding?.challenge ||
        recruitmentAgent.generateCodingChallenge(activeBrief.job_title, 'Medium');

      if (!candidate.rounds?.coding?.challenge) {
        setCandidates((prev) =>
          prev.map((c) => {
            if (c.candidate_id !== candidate.candidate_id) return c;
            return {
              ...c,
              rounds: {
                ...(c.rounds || {}),
                coding: {
                  ...(c.rounds?.coding || {}),
                  challenge_version: (c.rounds?.coding?.challenge_version || 0) + 1,
                  challenge,
                  candidate_submission:
                    c.rounds?.coding?.candidate_submission || challenge.starter_code,
                },
              },
            };
          })
        );
        actionsSummary.push(`Assigned coding challenge "${challenge.title}"`);
      }

      let guestPortalUrl =
        effectiveGuestInvites.find(
          (inv) => inv.candidateId === candidate.candidate_id && inv.status === 'active'
        )?.portalUrl || '';

      if (
        !guestPortalUrl &&
        blueprintConfig.autoMintGuestOnTechnical &&
        effectivePolicy.autoIssueGuestLinks
      ) {
        try {
          const created = await createGuestInviteApi(
            {
              candidateId: candidate.candidate_id,
              candidateName: candidate.name,
              candidateEmail: candidate.email,
              companyName: activeBrief.company_name,
              targetRole: activeBrief.job_title,
              roundType: 'technical',
              resumeSummary: candidate.ai_insights?.briefSummary,
              candidateSkills:
                candidate.extracted_skills || Object.keys(candidate.skill_scores || {}),
              missingSkills: candidate.missing_skills,
            },
            idToken
          );
          registerGuestInvite(created.invite);
          guestPortalUrl = created.invite.portalUrl;
          actionsSummary.push('Minted 48h Guest Portal invite');
        } catch {
          // Proceed cleanly without blocking stage move if guest API is offline
        }
      }

      if (blueprintConfig.autoDraftOutreachOnMove && canSendOutreach) {
        const alreadyQueued = outreachQueue.some(
          (d) =>
            d.candidate_id === candidate.candidate_id &&
            (d.round_name === 'technical' || d.round_name === 'coding')
        );
        if (!alreadyQueued) {
          const emailRes = recruitmentAgent.draftFollowUpEmail({
            candidate,
            jobTitle: activeBrief.job_title,
            companyName: activeBrief.company_name,
            emailType: 'progress',
            reasonCategory: 'technical_excellence',
            tone: 'warm',
            nextRoundName: 'Technical Coding Assessment',
            schedulingLink: guestPortalUrl || 'https://calendar.google.com/calendar/u/0/r',
            includeNextSteps: true,
          });
          const bodyWithPortal = guestPortalUrl
            ? `${emailRes.body}\n\nDirect Candidate Assessment Portal (48h validity):\n${guestPortalUrl}`
            : emailRes.body;

          await dispatchDraftOrSendGmail(
            candidate,
            {
              id: `draft-stage-tech-${Date.now()}-${candidate.candidate_id}`,
              type: 'progress',
              candidate_id: candidate.candidate_id,
              candidate_name: candidate.name,
              candidate_email: candidate.email,
              candidate_phone: candidate.phone,
              round_name: 'technical',
              interview_format: guestPortalUrl
                ? 'Locked AI Guest Portal + Coding'
                : 'Technical Assessment',
              subject: emailRes.subject,
              body: bodyWithPortal,
              call_script: emailRes.call_script,
              availability: 'Self-serve 48-hour AI Guest Portal',
              status: 'Draft — not sent or scheduled',
              delivery_channel: 'queue',
            },
            'stage_blueprint_technical'
          );
          actionsSummary.push('Prepared technical round outreach');
        }
      }
    } else if (newStage === 'Interview') {
      if (!candidate.rounds?.technical?.questions) {
        const questions = recruitmentAgent.generateRoundQuestions(
          'technical',
          activeBrief.job_title
        );
        setCandidates((prev) =>
          prev.map((c) => {
            if (c.candidate_id !== candidate.candidate_id) return c;
            return {
              ...c,
              rounds: {
                ...(c.rounds || {}),
                technical: {
                  ...(c.rounds?.technical || {}),
                  questions,
                  answers: questions.map(() => ''),
                },
              },
            };
          })
        );
        actionsSummary.push('Prepared panel interview questions');
      }

      if (blueprintConfig.autoDraftOutreachOnMove && canSendOutreach) {
        const alreadyQueued = outreachQueue.some(
          (d) => d.candidate_id === candidate.candidate_id && d.round_name === 'hr'
        );
        if (!alreadyQueued) {
          const emailRes = recruitmentAgent.draftFollowUpEmail({
            candidate,
            jobTitle: activeBrief.job_title,
            companyName: activeBrief.company_name,
            emailType: 'progress',
            reasonCategory: 'interview_progression',
            tone: 'warm',
            nextRoundName: 'Panel Interview Round',
            schedulingLink: 'https://calendar.google.com/calendar/u/0/r',
            includeNextSteps: true,
          });
          await dispatchDraftOrSendGmail(
            candidate,
            {
              id: `draft-stage-int-${Date.now()}-${candidate.candidate_id}`,
              type: 'round',
              candidate_id: candidate.candidate_id,
              candidate_name: candidate.name,
              candidate_email: candidate.email,
              candidate_phone: candidate.phone,
              round_name: 'hr',
              interview_format: 'Structured Panel Interview',
              subject: emailRes.subject,
              body: emailRes.body,
              call_script: emailRes.call_script,
              availability: 'Upcoming weekdays, 10:00 AM – 4:00 PM',
              status: 'Draft — not sent or scheduled',
              delivery_channel: 'queue',
            },
            'stage_blueprint_interview'
          );
          actionsSummary.push('Prepared panel scheduling draft');
        }
      }
    } else if (newStage === 'Offered') {
      setCandidates((prev) =>
        prev.map((c) => {
          if (c.candidate_id !== candidate.candidate_id) return c;
          const nextChecks = { ...c.verification_checks };
          Object.keys(nextChecks).forEach((k) => {
            if (nextChecks[k] === 'pending') nextChecks[k] = 'in_progress';
          });
          return {
            ...c,
            verification_checks: nextChecks,
            onboarding: {
              status: 'Offer extended — preboarding ready',
              tasks: c.onboarding?.tasks || {},
            },
          };
        })
      );
      actionsSummary.push('Initialized preboarding verification checks');

      if (blueprintConfig.autoDraftOutreachOnMove && canSendOutreach) {
        const emailRes = recruitmentAgent.draftFollowUpEmail({
          candidate,
          jobTitle: activeBrief.job_title,
          companyName: activeBrief.company_name,
          emailType: 'progress',
          reasonCategory: 'offer_extended',
          tone: 'warm',
          nextRoundName: 'Formal Offer & Onboarding Alignment',
          includeNextSteps: true,
        });
        await dispatchDraftOrSendGmail(
          candidate,
          {
            id: `draft-stage-offer-${Date.now()}-${candidate.candidate_id}`,
            type: 'progress',
            candidate_id: candidate.candidate_id,
            candidate_name: candidate.name,
            candidate_email: candidate.email,
            candidate_phone: candidate.phone,
            interview_format: 'Formal Offer Discussion',
            subject: emailRes.subject,
            body: emailRes.body,
            call_script: emailRes.call_script,
            availability: 'Recruiter direct follow-up',
            status: 'Draft — not sent or scheduled',
            delivery_channel: 'queue',
          },
          'stage_blueprint_offer'
        );
        actionsSummary.push('Drafted formal offer outreach');
      }
    } else if (newStage === 'Rejected') {
      if (blueprintConfig.autoDraftOutreachOnMove && canSendOutreach) {
        const rejectRes = recruitmentAgent.draftFollowUpEmail({
          candidate,
          jobTitle: activeBrief.job_title,
          companyName: activeBrief.company_name,
          emailType: 'rejection',
          reasonCategory: 'rubric_score_threshold',
          tone: 'constructive',
          includeTalentPoolNote: Boolean(candidate.consent_scope?.talentPoolRetention),
        });
        await dispatchDraftOrSendGmail(
          candidate,
          {
            id: `draft-stage-rej-${Date.now()}-${candidate.candidate_id}`,
            type: 'rejection',
            candidate_id: candidate.candidate_id,
            candidate_name: candidate.name,
            candidate_email: candidate.email,
            candidate_phone: candidate.phone,
            subject: rejectRes.subject,
            body: rejectRes.body,
            call_script: rejectRes.call_script,
            availability: 'N/A',
            status: 'Draft — not sent or scheduled',
            delivery_channel: 'queue',
          },
          'stage_blueprint_rejected'
        );
        actionsSummary.push('Prepared constructive closure draft');
      }
    }

    if (actionsSummary.length > 0) {
      const summaryText = actionsSummary.join(' · ');
      const bp = STAGE_BLUEPRINT_MAP[newStage];
      setLastAgentStageEvent({
        candidateName: candidate.name,
        stage: newStage,
        summary: summaryText,
      });
      onIncrementAutopilotActions?.(actionsSummary.length);
      appendAudit(
        bp.agentName,
        summaryText,
        `${candidate.name} (${candidate.candidate_id})`
      );
    }
  };

  const handleStageChange = (candidateId: string, newStage: HiringStage) => {
    const candidate = candidates.find((c) => c.candidate_id === candidateId);
    if (!candidate) return;
    const previousStage = getCandidateStage(candidate);
    if (previousStage === newStage) return;
    const nowIso = new Date().toISOString();

    setCandidates((prev) =>
      prev.map((c) => {
        if (c.candidate_id !== candidateId) return c;
        let decision_status = c.decision_status;
        let recruiter_decision = c.recruiter_decision;
        let current_round = c.current_round;

        if (newStage === 'Rejected') {
          recruiter_decision = 'reject';
          decision_status = 'Not proceeding (recruiter decision)';
        } else if (newStage === 'Offered') {
          recruiter_decision = 'advance';
          decision_status = 'Hired by recruiter';
        } else if (newStage === 'Technical') {
          recruiter_decision = 'advance';
          decision_status = 'Advanced by recruiter';
          current_round = 'coding';
        } else if (newStage === 'Interview') {
          recruiter_decision = 'advance';
          decision_status = 'Advanced by recruiter';
          current_round = 'technical';
        } else if (newStage === 'Screening') {
          recruiter_decision = 'hold';
          decision_status = 'Pending recruiter review';
        }

        return {
          ...c,
          stage: newStage,
          stage_entered_at: nowIso,
          decision_status,
          recruiter_decision,
          current_round,
          pending_stage_recommendation: null,
        };
      })
    );

    setExecutedDirectives((prev) =>
      prev.map((d) =>
        d.candidateId === candidateId
          ? { ...d, pendingHumanApproval: false, approvalState: 'approved' }
          : d
      )
    );

    appendAudit(
      'Recruiter',
      `Moved stage from "${previousStage}" to "${newStage}"`,
      `${candidate.name} (${candidateId})`
    );

    const activeBrief: HiringBrief = brief || {
      company_name: companyName,
      job_title: jobTitle,
      location,
      headcount,
      salary_budget: salaryBudget,
      timeline,
      requirements: requirementsText,
      jd: '',
      status: 'Approved by recruiter — publishing integration required',
    };
    void runStageEntryAgentPlaybook(candidate, newStage, activeBrief);
  };

  const buildOfferLetterTemplate = (
    cand: Candidate,
    comp: string,
    startDt: string,
    workLoc: string
  ): { subject: string; body: string } => {
    const resolvedCompany = brief?.company_name || companyName || 'Our Company';
    const resolvedRole = cand.detected_title || cand.role || brief?.job_title || jobTitle || 'the role';
    const resolvedComp = comp.trim() || 'Competitive compensation package (details to follow)';
    const resolvedLoc = workLoc.trim() || 'Remote / Hybrid';
    let formattedStart = 'To be mutually agreed';
    if (startDt) {
      const parsed = new Date(`${startDt}T00:00:00`);
      if (!Number.isNaN(parsed.getTime())) {
        formattedStart = parsed.toLocaleDateString(undefined, {
          year: 'numeric',
          month: 'long',
          day: 'numeric',
        });
      }
    }

    return {
      subject: `Formal Offer of Employment — ${resolvedRole} at ${resolvedCompany}`,
      body: [
        `Dear ${cand.name},`,
        '',
        `We are thrilled to extend a formal offer to join ${resolvedCompany} as a ${resolvedRole}. Throughout our evaluation process, the team was deeply impressed by your experience and the impact you can bring to our mission.`,
        '',
        'Offer Summary:',
        `• Position: ${resolvedRole}`,
        `• Compensation: ${resolvedComp}`,
        `• Location / Work Mode: ${resolvedLoc}`,
        `• Proposed Start Date: ${formattedStart}`,
        '',
        'Next Steps:',
        'Please review the details above and reply directly to this email with any questions or to confirm your acceptance. Once confirmed, we will send over the formal onboarding packet and initiate standard preboarding verification checks.',
        '',
        'We are very excited about the prospect of working together!',
        '',
        'Warm regards,',
        `${resolvedCompany} Hiring Team`,
      ].join('\n'),
    };
  };

  const handleOpenOfferLetterModal = (cand: Candidate) => {
    if (!canManageCandidates) return;
    const defaultStart = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);
    const startDateStr = defaultStart.toISOString().slice(0, 10);
    const defaultComp = brief?.salary_budget || salaryBudget || '$150,000 – $180,000 / year';
    const defaultLoc = brief?.location || location || 'Remote / Hybrid';
    const tpl = buildOfferLetterTemplate(cand, defaultComp, startDateStr, defaultLoc);

    setOfferModalCandidate(cand);
    setOfferCompensation(defaultComp);
    setOfferStartDate(startDateStr);
    setOfferWorkLocation(defaultLoc);
    setOfferSubject(tpl.subject);
    setOfferBody(tpl.body);
    setOfferBodyEdited(false);
  };

  const handleQuickQueueStageAction = (cand: Candidate, targetStage: HiringStage) => {
    if (!canManageCandidates) return;
    if (targetStage === 'Offered') {
      handleOpenOfferLetterModal(cand);
      return;
    }

    const previousStage = getCandidateStage(cand);
    if (previousStage === targetStage) return;

    handleStageChange(cand.candidate_id, targetStage);

    const stageLabel =
      targetStage === 'Rejected'
        ? 'Rejected'
        : targetStage === 'Interview'
        ? 'Interview Round'
        : targetStage;
    setQueueTriageNotice({
      candidateId: cand.candidate_id,
      candidateName: cand.name,
      stage: targetStage,
      message: `${cand.name} moved to ${stageLabel}.`,
    });
  };

  const handleConfirmOfferLetter = async () => {
    const cand = offerModalCandidate;
    if (!cand || !canManageCandidates || !offerBody.trim()) return;
    setIsSubmittingOffer(true);
    try {
      const nowIso = new Date().toISOString();
      const previousStage = getCandidateStage(cand);

      setCandidates((prev) =>
        prev.map((c) => {
          if (c.candidate_id !== cand.candidate_id) return c;
          const nextChecks = { ...(c.verification_checks || {}) };
          Object.keys(nextChecks).forEach((k) => {
            if (nextChecks[k] === 'pending') nextChecks[k] = 'in_progress';
          });
          return {
            ...c,
            stage: 'Offered' as HiringStage,
            stage_entered_at: nowIso,
            decision_status: 'Hired by recruiter' as const,
            recruiter_decision: 'advance' as const,
            pending_stage_recommendation: null,
            verification_checks: nextChecks,
            onboarding: {
              status: `Offer extended (${offerCompensation.trim() || 'custom package'}) — preboarding ready`,
              tasks: c.onboarding?.tasks || {},
            },
          };
        })
      );

      setExecutedDirectives((prev) =>
        prev.map((d) =>
          d.candidateId === cand.candidate_id
            ? { ...d, pendingHumanApproval: false, approvalState: 'approved' }
            : d
        )
      );

      let sentViaGmail = false;
      if (canSendOutreach) {
        const draft: OutreachDraft = {
          id: `draft-offer-letter-${Date.now()}-${cand.candidate_id}`,
          type: 'progress',
          candidate_id: cand.candidate_id,
          candidate_name: cand.name,
          candidate_email: cand.email,
          candidate_phone: cand.phone,
          interview_format: 'Formal Offer Letter',
          subject: offerSubject.trim() || `Formal Offer of Employment — ${cand.role}`,
          body: offerBody.trim(),
          call_script: `Hi ${cand.name}, calling to share the great news that we have extended a formal offer for ${cand.detected_title || cand.role}. I just emailed the full details (${offerCompensation.trim() || 'package details'}) and proposed start date.`,
          availability: offerStartDate ? `Target start: ${offerStartDate}` : 'Recruiter direct follow-up',
          status: 'Draft — not sent or scheduled',
          delivery_channel: 'queue',
        };
        sentViaGmail = await dispatchDraftOrSendGmail(cand, draft, 'direct_offer_letter');
      }

      appendAudit(
        'Recruiter',
        `Extended formal offer letter (moved "${previousStage}" → "Offered"; ${sentViaGmail ? 'sent via Gmail' : canSendOutreach ? 'saved to Outreach Queue' : 'recorded on profile'})`,
        `${cand.name} (${cand.candidate_id})`
      );

      setQueueTriageNotice({
        candidateId: cand.candidate_id,
        candidateName: cand.name,
        stage: 'Offered',
        message: sentViaGmail
          ? `Offer letter sent via Gmail to ${cand.name} — moved to Offer / Hired.`
          : canSendOutreach
          ? `Offer letter saved to Outreach Queue for ${cand.name} — moved to Offer / Hired.`
          : `${cand.name} moved to Offer / Hired.`,
      });

      setOfferModalCandidate(null);
    } finally {
      setIsSubmittingOffer(false);
    }
  };

  const handleSaveCandidateNotes = (candidateId: string, notes: string) => {
    const candidate = candidates.find((c) => c.candidate_id === candidateId);
    if (!candidate) return;
    const formattedTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

    setCandidates((prev) =>
      prev.map((c) =>
        c.candidate_id === candidateId
          ? { ...c, private_notes: notes, notes_updated_at: `Today at ${formattedTime}` }
          : c
      )
    );
    appendAudit('Recruiter', 'Updated private candidate notes', `${candidate.name} (${candidateId})`);
  };

  const handleGenerateCoding = (candidateId: string) => {
    if (!brief) return;
    const challenge = recruitmentAgent.generateCodingChallenge(brief.job_title, 'Medium');
    setCandidates((prev) =>
      prev.map((c) => {
        if (c.candidate_id !== candidateId) return c;
        return {
          ...c,
          rounds: {
            ...(c.rounds || {}),
            coding: {
              ...(c.rounds?.coding || {}),
              challenge_version: (c.rounds?.coding?.challenge_version || 0) + 1,
              challenge,
              candidate_submission: challenge.starter_code,
            },
          },
        };
      })
    );
    appendAudit('Agent', 'Generated coding challenge', candidateId);
  };

  const handleEvaluateCoding = (candidateId: string) => {
    const candidate = candidates.find((c) => c.candidate_id === candidateId);
    const round = candidate?.rounds?.coding;
    if (!round?.challenge || !round.candidate_submission) return;

    const evaluation = recruitmentAgent.evaluateCodingSubmission(
      round.challenge,
      round.candidate_submission
    );
    setCandidates((prev) =>
      prev.map((c) => {
        if (c.candidate_id !== candidateId) return c;
        return {
          ...c,
          rounds: {
            ...(c.rounds || {}),
            coding: { ...(c.rounds?.coding || {}), evaluation },
          },
        };
      })
    );
    appendAudit('Agent', `Evaluated coding submission (${evaluation.score}/100)`, candidateId);
  };

  const handleRoundDecision = (
    candidateId: string,
    roundName: RoundType,
    decision: 'pass' | 'not_proceeding'
  ) => {
    setCandidates((prev) =>
      prev.map((c) => {
        if (c.candidate_id !== candidateId) return c;
        const roundData = c.rounds?.[roundName] || {};
        const nextRound: RoundType =
          roundName === 'coding' ? 'technical' : roundName === 'technical' ? 'hr' : 'hr';
        return {
          ...c,
          current_round: decision === 'pass' ? nextRound : c.current_round,
          decision_status:
            decision === 'pass' && roundName === 'hr' ? 'Hired by recruiter' : c.decision_status,
          rounds: {
            ...(c.rounds || {}),
            [roundName]: { ...roundData, decision },
          },
        };
      })
    );
    appendAudit('Recruiter', `${decision === 'pass' ? 'Passed' : 'Ended'} ${roundName} round`, candidateId);
  };

  const handleGenerateTechnicalQuestions = (candidateId: string) => {
    if (!brief) return;
    const questions = recruitmentAgent.generateRoundQuestions('technical', brief.job_title);
    setCandidates((prev) =>
      prev.map((c) => {
        if (c.candidate_id !== candidateId) return c;
        return {
          ...c,
          rounds: {
            ...(c.rounds || {}),
            technical: {
              ...(c.rounds?.technical || {}),
              questions,
              answers: questions.map(() => ''),
            },
          },
        };
      })
    );
    appendAudit('Agent', 'Generated technical interview questions', candidateId);
  };

  const handleEvaluateTechnical = (candidateId: string) => {
    const candidate = candidates.find((c) => c.candidate_id === candidateId);
    const round = candidate?.rounds?.technical;
    if (!round?.questions || !round.answers) return;

    const evaluation = recruitmentAgent.reflectOnInterviewAnswers(
      'technical',
      round.questions,
      round.answers
    );
    setCandidates((prev) =>
      prev.map((c) => {
        if (c.candidate_id !== candidateId) return c;
        return {
          ...c,
          rounds: {
            ...(c.rounds || {}),
            technical: { ...(c.rounds?.technical || {}), evaluation },
          },
        };
      })
    );
    appendAudit('Agent', 'Evaluated technical interview answers', candidateId);
  };

  const handleApproveDraft = (draftId: string) => {
    setOutreachQueue((prev) =>
      prev.map((d) =>
        d.id === draftId
          ? { ...d, status: 'Recruiter approved — integration required; not sent or called' }
          : d
      )
    );
    appendAudit('Recruiter', 'Approved communication draft', draftId);
  };

  const handleDownloadDraft = (draft: OutreachDraft) => {
    const text = `To: ${draft.candidate_email}\nSubject: ${draft.subject}\n\n${draft.body}\n\nCall Script:\n${draft.call_script}`;
    const blob = new Blob([text], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${draft.candidate_id.toLowerCase()}-${draft.type}-draft.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const isJdApproved = brief?.status.includes('Approved');
  const hasActiveFilters = Boolean(
    statusFilter !== 'all' || searchQuery.trim() || selectedSkillTag || selectedCustomTag
  );

  return (
    <div className="max-w-[1380px] mx-auto space-y-5">
      {/* Requisition Header & Primary ATS Toolbar */}
      <div className="bg-white border border-slate-200 rounded-lg px-5 py-4 space-y-3.5">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <h1 className="text-lg font-bold text-slate-900 tracking-tight">
                {brief?.job_title || jobTitle}
              </h1>
              <span className="text-slate-300 select-none">·</span>
              <span className="text-sm font-medium text-slate-600">
                {brief?.company_name || companyName}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500 mt-1">
              <span>{brief?.location || location}</span>
              <span className="text-slate-300 select-none">·</span>
              <span>{brief?.salary_budget || salaryBudget}</span>
              <span className="text-slate-300 select-none">·</span>
              <span>
                Shortlist cutoff{' '}
                <span className="font-mono font-semibold text-slate-800 tabular-nums">
                  {cutoffScore}%
                </span>
              </span>
            </div>
          </div>

          <div className="shrink-0 flex items-center gap-2">
            {isJdApproved ? (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-emerald-200 bg-emerald-50 text-xs font-semibold text-[#0D7A5F] whitespace-nowrap">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span>Requisition Open</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-2 px-2.5 py-1 rounded border border-amber-200 bg-amber-50 text-xs font-semibold text-amber-800 whitespace-nowrap">
                <span>Draft JD</span>
                {brief && (
                  <button
                    type="button"
                    onClick={handleApproveJd}
                    className="underline font-bold hover:text-amber-950 cursor-pointer"
                  >
                    Approve &amp; Open
                  </button>
                )}
              </span>
            )}
          </div>
        </div>

        <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {canManageCandidates && (
              <>
                <input
                  ref={quickResumeInputRef}
                  type="file"
                  accept=".pdf,.txt,.md,.docx,.doc,.rtf"
                  onChange={handleQuickUploadResume}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={isReadingResumeFile}
                  onClick={() => quickResumeInputRef.current?.click()}
                  className="px-3.5 py-1.5 bg-[#0D7A5F] hover:bg-[#095E49] text-white text-xs font-semibold rounded-md transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-60"
                  title="Upload a PDF, DOCX, TXT, or Markdown resume to immediately evaluate and view candidate details"
                >
                  <Upload className="w-3.5 h-3.5 shrink-0" />
                  <span>{isReadingResumeFile ? 'Reading Resume...' : 'Add Candidate'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => openResumeIntakeSection('bulk')}
                  className="px-3 py-1.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs font-medium rounded-md transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                  title="Upload multiple resumes or ZIP archives and rank a candidate shortlist"
                >
                  <ListOrdered className="w-3.5 h-3.5 text-[#0D7A5F] shrink-0" />
                  <span>Bulk Intake</span>
                </button>

                <button
                  type="button"
                  onClick={() => openResumeIntakeSection('single')}
                  className="px-3 py-1.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs font-medium rounded-md transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                  <span>Paste Resume</span>
                </button>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(onOpenTalentSearch || onOpenOrchestraHub) && (
              <button
                type="button"
                onClick={onOpenTalentSearch || onOpenOrchestraHub}
                className="px-3 py-1.5 bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 text-xs font-semibold rounded-md transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                title="Open hybrid 7-agent natural-language talent search with mandatory filtering and evidence ranking"
              >
                <Search className="w-3.5 h-3.5 text-[#0D7A5F] shrink-0" />
                <span>7-Agent Talent Search</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => handleOpenScheduler()}
              disabled={candidates.length === 0}
              className="px-3 py-1.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs font-medium rounded-md transition-colors flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50 cursor-pointer"
            >
              <Calendar className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              <span>Schedule</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setWorkspaceSection('brief');
                setTimeout(() => {
                  document
                    .getElementById('public-job-apply-link-section')
                    ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }, 80);
              }}
              className="px-3 py-1.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs font-medium rounded-md transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              title="Publish, copy, or inspect external public job apply links and inbound applications"
            >
              <Globe className="w-3.5 h-3.5 text-[#0D7A5F] shrink-0" />
              <span>
                Job Board Link
                {publishedPublicJobs.some((j) => j.isActive)
                  ? ` (${publishedPublicJobs.filter((j) => j.isActive).length})`
                  : ''}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setShowExportModal(true)}
              className="px-3 py-1.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs font-medium rounded-md transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              title="Export candidate evaluation summaries and recruitment workflow audit logs as formatted PDF or CSV report"
            >
              <Download className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              <span>Export Report</span>
            </button>
          </div>
        </div>
      </div>

      {/* Greenhouse / Workable Horizontal Stage Funnel & Zoho Blueprint Triggers */}
      <ATSStageFunnelBar
        candidates={visibleRoleCandidates}
        activeStageFilter={statusFilter}
        onSelectStageFilter={(st) => {
          setWorkspaceSection('pipeline');
          handleStageFilterChange(st);
        }}
        onInspectCandidate={(candidateId) => {
          setSearchQuery('');
          handleStageFilterChange('all');
          focusSelectedCandidateDetails(candidateId);
          setHighlightedCandidateId(candidateId);
          window.setTimeout(() => {
            setHighlightedCandidateId((prev) => (prev === candidateId ? null : prev));
          }, 2800);
        }}
        getCandidateStageFn={getCandidateStage}
        blueprintConfig={blueprintConfig}
        onUpdateBlueprintConfig={handleUpdateBlueprintConfig}
        isSystemAutopilot={effectiveSystemAutopilot}
        lastAgentStageEvent={lastAgentStageEvent}
      />

      {/* Multi-Agent Autonomous Pipeline Command Center */}
      <AutonomousCommandCenter
        isSystemAutopilot={effectiveSystemAutopilot}
        onToggleSystemAutopilot={handleToggleSystemAutopilot}
        policy={effectivePolicy}
        onUpdatePolicy={handleUpdatePolicy}
        isGmailConnected={Boolean(gmailAccessToken)}
        userEmail={user?.email}
        candidateCount={candidates.length}
        isRunning={isRunningOrchestraExternal ?? isRunningAutopilot}
        error={orchestraErrorExternal !== undefined ? orchestraErrorExternal : autopilotError}
        onDismissError={onDismissOrchestraErrorExternal ?? (() => setAutopilotError(null))}
        onRunFullSystemAutopilot={onRunMasterOrchestraExternal ?? handleRunFullSystemAutopilot}
        lastRunResult={masterOrchestraReportExternal?.pipelineResult ?? lastAutopilotResult}
        executedDirectives={executedDirectivesExternal ?? executedDirectives}
        recentAutoActionsNotice={recentAutoActionsNotice}
        guestInvites={effectiveGuestInvites}
        agentMeshHealth={agentMeshHealth}
        isTestingAgents={isTestingAgents}
        onTestAllAgents={onRunAgentsTest}
        masterReport={masterOrchestraReportExternal}
        onOpenOrchestraHub={onOpenOrchestraHub}
        canManageCandidates={canManageCandidates}
        pendingRecommendationsCount={
          candidates.filter((c) => Boolean(c.pending_stage_recommendation)).length
        }
        onApprovePendingStage={(candidateId) => {
          if (onApprovePendingStage) {
            onApprovePendingStage(candidateId);
            return;
          }
          const target = candidates.find((c) => c.candidate_id === candidateId);
          if (target?.pending_stage_recommendation) {
            handleStageChange(candidateId, target.pending_stage_recommendation.recommendedStage);
          }
        }}
        onDismissPendingStage={(candidateId) => {
          if (onDismissPendingStage) {
            onDismissPendingStage(candidateId);
            return;
          }
          setCandidates((prev) =>
            prev.map((c) =>
              c.candidate_id === candidateId
                ? { ...c, pending_stage_recommendation: null, human_approval: { status: 'held' } }
                : c
            )
          );
          setExecutedDirectives((prev) =>
            prev.map((d) =>
              d.candidateId === candidateId
                ? { ...d, pendingHumanApproval: false, approvalState: 'dismissed' }
                : d
            )
          );
        }}
      />

      {userRole === 'interviewer' && (
        <div className="bg-amber-50/70 border border-amber-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-950">
          <div>
            <strong>Interviewer Mode:</strong>{' '}
            {assignedCandidateIds.length > 0
              ? `Showing ${visibleRoleCandidates.length} candidate(s) assigned to you. `
              : 'Viewing candidate dossiers & evaluation scorecards. '}
            Stage decisions, bulk resume intake, job brief edits, and candidate outreach require Recruiter or Admin access.
          </div>
          {onOpenCompanyAccounts && (
            <button
              type="button"
              onClick={onOpenCompanyAccounts}
              className="font-semibold text-amber-900 underline cursor-pointer"
            >
              View Role Permissions
            </button>
          )}
        </div>
      )}

      {( !candidatesQuota.allowed ||
        !screeningsQuota.allowed ||
        candidatesQuota.used / Math.max(1, candidatesQuota.limit) >= 0.8 ||
        screeningsQuota.used / Math.max(1, screeningsQuota.limit) >= 0.8 ) && (
        <div
          className={`rounded-xl px-4 py-2.5 border flex flex-wrap items-center justify-between gap-3 text-xs ${
            !candidatesQuota.allowed || !screeningsQuota.allowed
              ? 'bg-rose-50 border-rose-200 text-rose-900'
              : 'bg-amber-50 border-amber-200 text-amber-900'
          }`}
        >
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 tabular-nums">
            <span className="font-semibold">
              {!candidatesQuota.allowed || !screeningsQuota.allowed
                ? 'Company Plan Quota Reached'
                : 'Approaching Company Plan Quota'}
            </span>
            <span>
              Candidates: <strong>{candidatesQuota.used}/{candidatesQuota.limit}</strong>
            </span>
            <span>
              Monthly AI Screenings: <strong>{screeningsQuota.used}/{screeningsQuota.limit}</strong>
            </span>
          </div>
          {onOpenCompanyAccounts && (
            <button
              type="button"
              onClick={onOpenCompanyAccounts}
              className="font-semibold underline cursor-pointer shrink-0"
            >
              Manage Plan &amp; Limits
            </button>
          )}
        </div>
      )}

      {/* Workspace Section Tabs */}
      <nav
        aria-label="Hiring workspace sections"
        className="flex items-center gap-6 border-b border-slate-200 px-1 overflow-x-auto"
      >
        {[
          {
            id: 'pipeline' as const,
            label: 'Candidates & Pipeline',
            count: visibleRoleCandidates.length,
          },
          ...(canManageCandidates
            ? [
                {
                  id: 'intake' as const,
                  label: 'Add / Bulk Intake',
                },
              ]
            : []),
          {
            id: 'brief' as const,
            label: 'Job Brief & JD',
          },
          {
            id: 'activity' as const,
            label: 'Interviews & Activity',
            count: scheduledInterviews.length + (canSendOutreach ? outreachQueue.length : 0),
            overdueAlert: canSendOutreach ? overdueFollowUpCount : 0,
          },
        ].map((tab) => {
          const isActive = workspaceSection === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setWorkspaceSection(tab.id)}
              className={`pb-3 text-xs font-semibold border-b-2 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                isActive
                  ? 'border-[#0D7A5F] text-[#0D7A5F]'
                  : 'border-transparent text-slate-500 hover:text-slate-900'
              }`}
            >
              <span>{tab.label}</span>
              {tab.count !== undefined && (
                <span className="text-slate-400 font-mono font-normal tabular-nums">
                  ({tab.count})
                </span>
              )}
              {tab.overdueAlert ? (
                <span className="ml-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-900 border border-amber-300">
                  {tab.overdueAlert} follow-up due
                </span>
              ) : null}
            </button>
          );
        })}
      </nav>

      {/* ================================================================= */}
      {/* TAB 1: CANDIDATE PIPELINE, SPLIT REVIEW & SELECTED CANDIDATE DOSSIER */}
      {/* ================================================================= */}
      {workspaceSection === 'pipeline' && (
        <div className="space-y-5">
          <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            {/* Pipeline Header & View Switcher */}
            <div className="px-5 py-3.5 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="min-w-0 flex-1">
                <h2 className="text-sm font-bold text-slate-900">
                  {statusFilter === 'all'
                    ? 'All Requisition Candidates'
                    : `Stage: ${
                        STAGE_BLUEPRINT_MAP[statusFilter as HiringStage]?.atsLabel || statusFilter
                      }`}{' '}
                  <span className="text-slate-400 font-mono font-normal tabular-nums">
                    ({sortedCandidates.length}
                    {sortedCandidates.length !== candidates.length ? ` / ${candidates.length}` : ''})
                  </span>
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Triage applicants side-by-side, drag across Kanban stages to trigger AI agents, or inspect full scorecards.
                </p>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                {activeCandidate && (
                  <button
                    type="button"
                    onClick={() => handleOpenScheduler(activeCandidate)}
                    className="px-2.5 py-1.5 bg-white hover:bg-slate-50 text-slate-800 border border-slate-200 rounded-md text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                    title={`Schedule interview for ${activeCandidate.name}`}
                  >
                    <Calendar className="w-3.5 h-3.5 text-[#0D7A5F]" />
                    <span>Schedule: {activeCandidate.name.split(' ')[0]}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    document
                      .getElementById('candidate-score-trajectory-section')
                      ?.scrollIntoView({ behavior: 'smooth' });
                  }}
                  className="px-2.5 py-1.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-md text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                  title="View overall score distribution & intake trajectory line chart"
                >
                  <TrendingUp className="w-3.5 h-3.5 text-slate-500" />
                  <span>Trajectory</span>
                </button>

                <div
                  role="group"
                  aria-label="Pipeline view mode"
                  className="inline-flex bg-slate-100 p-0.5 rounded-md border border-slate-200 flex-wrap"
                >
                  {[
                    { id: 'split' as const, label: 'Split Review', icon: Columns2 },
                    { id: 'kanban' as const, label: 'Board', icon: Kanban },
                    { id: 'list' as const, label: 'List', icon: ListFilter },
                    { id: 'shortlist' as const, label: 'Shortlist', icon: ListOrdered },
                    { id: 'heatmap' as const, label: 'SLA Heatmap', icon: Flame },
                    { id: 'compare' as const, label: 'Compare', icon: Scale },
                  ].map((mode) => {
                    const Icon = mode.icon;
                    const active = pipelineViewMode === mode.id;
                    return (
                      <button
                        key={mode.id}
                        type="button"
                        onClick={() => setPipelineViewMode(mode.id)}
                        className={`px-2.5 py-1 rounded text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          active
                            ? 'bg-white text-slate-900 shadow-2xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        <span>{mode.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {pipelineViewMode === 'split' ? (
              <div className="grid grid-cols-1 lg:grid-cols-12 min-h-[680px]">
                {/* Left Column: Workable / Greenhouse Triage Queue */}
                <div className="lg:col-span-4 xl:col-span-4 border-b lg:border-b-0 lg:border-r border-slate-200 bg-slate-50/50 flex flex-col">
                  <div className="p-3 border-b border-slate-200 space-y-2 bg-white">
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Search queue by name or skill..."
                        className="w-full pl-8 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-md text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:border-[#0D7A5F] focus:bg-white"
                      />
                    </div>
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <select
                        aria-label="Filter queue by stage"
                        value={statusFilter}
                        onChange={(e) => handleStageFilterChange(e.target.value)}
                        className="flex-1 px-2 py-1 bg-white border border-slate-200 rounded text-[11px] font-medium text-slate-700 focus:outline-none focus:border-[#0D7A5F]"
                      >
                        <option value="all">All Stages ({visibleRoleCandidates.length})</option>
                        {HIRING_STAGE_BLUEPRINTS.map((bp) => (
                          <option key={bp.stage} value={bp.stage}>
                            {bp.atsLabel}
                          </option>
                        ))}
                      </select>

                      <select
                        aria-label="Sort queue"
                        value={sortField}
                        onChange={(e) =>
                          setSortField(
                            e.target.value as 'score' | 'ats' | 'technical' | 'experience' | 'name'
                          )
                        }
                        className="px-2 py-1 bg-white border border-slate-200 rounded text-[11px] font-medium text-slate-700 focus:outline-none focus:border-[#0D7A5F]"
                      >
                        <option value="score">Match %</option>
                        <option value="ats">ATS %</option>
                        <option value="technical">Tech %</option>
                        <option value="name">Name</option>
                      </select>
                    </div>
                  </div>

                  {queueTriageNotice && (
                    <div
                      className={`px-3 py-2 border-b text-[11px] flex items-center justify-between gap-2 ${
                        queueTriageNotice.stage === 'Rejected'
                          ? 'bg-rose-50 border-rose-200 text-rose-800'
                          : 'bg-emerald-50 border-emerald-200 text-emerald-900'
                      }`}
                    >
                      <span className="truncate font-medium">{queueTriageNotice.message}</span>
                      <button
                        type="button"
                        onClick={() => setQueueTriageNotice(null)}
                        className="shrink-0 opacity-70 hover:opacity-100 cursor-pointer"
                        aria-label="Dismiss notice"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  )}

                  <div className="divide-y divide-slate-200 overflow-y-auto max-h-[820px] flex-1">
                    {sortedCandidates.length === 0 ? (
                      <div className="p-8 text-center space-y-2">
                        <p className="text-xs text-slate-500">
                          No candidates match the current filter.
                        </p>
                        {hasActiveFilters && (
                          <button
                            type="button"
                            onClick={() => {
                              handleStageFilterChange('all');
                              setSearchQuery('');
                              setSelectedSkillTag(null);
                              setSelectedCustomTag(null);
                            }}
                            className="text-xs font-semibold text-[#0D7A5F] hover:underline cursor-pointer"
                          >
                            Reset filters
                          </button>
                        )}
                      </div>
                    ) : (
                      sortedCandidates.map((cand) => {
                        const isSelected = activeCandidate?.candidate_id === cand.candidate_id;
                        const stage = getCandidateStage(cand);
                        const bp = STAGE_BLUEPRINT_MAP[stage];
                        const ats = getCandidateATSScore(cand, brief);
                        const sla = getStageSlaMetrics(cand, stage);
                        const topSkills = Object.entries(cand.skill_scores || {})
                          .sort((a, b) => b[1] - a[1])
                          .slice(0, 2);

                        return (
                          <div
                            key={cand.candidate_id}
                            role="button"
                            tabIndex={0}
                            onClick={() => selectCandidate(cand.candidate_id)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                selectCandidate(cand.candidate_id);
                              }
                            }}
                            className={`w-full text-left px-4 py-3 transition-colors cursor-pointer block ${
                              isSelected
                                ? 'bg-emerald-50/70 ring-1 ring-inset ring-[#0D7A5F]/35'
                                : 'bg-white hover:bg-slate-50'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1.5">
                                  <span
                                    className={`w-2 h-2 rounded-xs shrink-0 ${bp.topBarClass}`}
                                    aria-hidden="true"
                                  />
                                  <span
                                    className={`text-xs font-bold truncate ${
                                      isSelected ? 'text-[#0D7A5F]' : 'text-slate-900'
                                    }`}
                                  >
                                    {cand.name}
                                  </span>
                                </div>
                                <div className="text-[11px] text-slate-500 truncate mt-0.5">
                                  {cand.detected_title || cand.role}
                                </div>
                              </div>

                              <div className="text-right shrink-0">
                                <div className="text-xs font-mono font-bold tabular-nums text-slate-900">
                                  {cand.overall_score}%
                                </div>
                                <div className="text-[10px] font-mono tabular-nums text-slate-400">
                                  ATS {ats.overall_ats_score}%
                                </div>
                              </div>
                            </div>

                            <div className="mt-2 flex items-center justify-between gap-2 text-[10px]">
                              <span className="font-semibold text-slate-600 truncate">
                                {bp.shortLabel}
                                {topSkills.length > 0
                                  ? ` · ${topSkills.map(([s]) => s).join(', ')}`
                                  : ''}
                              </span>
                              <span
                                className={`font-mono tabular-nums shrink-0 ${
                                  sla.isOverdue ? 'text-amber-700 font-semibold' : 'text-slate-400'
                                }`}
                              >
                                {sla.label}
                              </span>
                            </div>

                            {canManageCandidates && (
                              <div
                                className="mt-2.5 pt-2 border-t border-slate-100 flex flex-wrap items-center gap-1.5"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <select
                                  aria-label={`Assign stage for ${cand.name}`}
                                  value={stage}
                                  onChange={(e) =>
                                    handleQuickQueueStageAction(cand, e.target.value as HiringStage)
                                  }
                                  className="px-1.5 py-1 bg-slate-50 border border-slate-200 rounded text-[10px] font-semibold text-slate-700 focus:outline-none focus:border-[#0D7A5F] cursor-pointer"
                                >
                                  <option value="Screening">Screening</option>
                                  <option value="Technical">Technical</option>
                                  <option value="Interview">Interview</option>
                                  <option value="Offered">Offer Letter</option>
                                  <option value="Rejected">Rejected</option>
                                </select>

                                <button
                                  type="button"
                                  onClick={() => handleQuickQueueStageAction(cand, 'Screening')}
                                  className={`px-2 py-1 rounded border text-[10px] font-semibold transition-colors cursor-pointer ${
                                    stage === 'Screening'
                                      ? 'bg-sky-50 border-sky-300 text-sky-800'
                                      : 'bg-white border-slate-200 text-slate-600 hover:border-sky-300 hover:text-sky-700'
                                  }`}
                                  title={`Move ${cand.name} to Screening`}
                                >
                                  Screen
                                </button>

                                <button
                                  type="button"
                                  onClick={() => handleQuickQueueStageAction(cand, 'Interview')}
                                  className={`px-2 py-1 rounded border text-[10px] font-semibold transition-colors cursor-pointer ${
                                    stage === 'Interview'
                                      ? 'bg-indigo-50 border-indigo-300 text-indigo-800'
                                      : 'bg-white border-slate-200 text-slate-600 hover:border-indigo-300 hover:text-indigo-700'
                                  }`}
                                  title={`Move ${cand.name} to Interview round`}
                                >
                                  Interview
                                </button>

                                <button
                                  type="button"
                                  onClick={() => handleOpenOfferLetterModal(cand)}
                                  className={`px-2 py-1 rounded border text-[10px] font-semibold transition-colors flex items-center gap-1 cursor-pointer ${
                                    stage === 'Offered'
                                      ? 'bg-emerald-50 border-emerald-300 text-[#0D7A5F]'
                                      : 'bg-white border-emerald-200 text-[#0D7A5F] hover:bg-emerald-50'
                                  }`}
                                  title={`Generate & send offer letter for ${cand.name}`}
                                >
                                  <FileText className="w-2.5 h-2.5 shrink-0" />
                                  <span>Offer</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => handleQuickQueueStageAction(cand, 'Rejected')}
                                  className={`px-2 py-1 rounded border text-[10px] font-semibold transition-colors cursor-pointer ${
                                    stage === 'Rejected'
                                      ? 'bg-rose-50 border-rose-300 text-rose-700'
                                      : 'bg-white border-slate-200 text-rose-600 hover:bg-rose-50 hover:border-rose-300'
                                  }`}
                                  title={`Reject ${cand.name}`}
                                >
                                  Reject
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>

                {/* Right Column: Sticky Candidate Review Workbench */}
                <div className="lg:col-span-8 xl:col-span-8 bg-white flex flex-col min-w-0">
                  {activeCandidate ? (
                    (() => {
                      const currentIdx = sortedCandidates.findIndex(
                        (c) => c.candidate_id === activeCandidate.candidate_id
                      );
                      const prevCand = currentIdx > 0 ? sortedCandidates[currentIdx - 1] : null;
                      const nextCand =
                        currentIdx >= 0 && currentIdx < sortedCandidates.length - 1
                          ? sortedCandidates[currentIdx + 1]
                          : null;
                      const currentStage = getCandidateStage(activeCandidate);
                      const nextStage = getNextProgressionStage(currentStage);
                      const sla = getStageSlaMetrics(activeCandidate, currentStage);

                      return (
                        <div className="flex-1 flex flex-col">
                          {/* Workable / Greenhouse Decision & Stage Stepper Ribbon */}
                          <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                            <div className="flex items-center gap-2">
                              <div className="inline-flex items-center border border-slate-200 rounded-md bg-white overflow-hidden">
                                <button
                                  type="button"
                                  disabled={!prevCand}
                                  onClick={() => prevCand && selectCandidate(prevCand.candidate_id)}
                                  className="px-2 py-1 text-slate-600 hover:bg-slate-50 disabled:opacity-35 cursor-pointer"
                                  title="Previous candidate"
                                >
                                  <ChevronLeft className="w-3.5 h-3.5" />
                                </button>
                                <span className="px-2.5 py-1 text-[11px] font-mono tabular-nums text-slate-600 border-x border-slate-200">
                                  {currentIdx >= 0
                                    ? `${currentIdx + 1} / ${sortedCandidates.length}`
                                    : `1 / ${sortedCandidates.length}`}
                                </span>
                                <button
                                  type="button"
                                  disabled={!nextCand}
                                  onClick={() => nextCand && selectCandidate(nextCand.candidate_id)}
                                  className="px-2 py-1 text-slate-600 hover:bg-slate-50 disabled:opacity-35 cursor-pointer"
                                  title="Next candidate"
                                >
                                  <ChevronRight className="w-3.5 h-3.5" />
                                </button>
                              </div>

                              <span className="text-[11px] text-slate-500 flex items-center gap-1 font-mono tabular-nums">
                                <Clock className="w-3 h-3 text-slate-400" />
                                {sla.label}
                              </span>
                            </div>

                            {/* Direct Stage Progression Stepper */}
                            {canManageCandidates && (
                              <div className="flex flex-wrap items-center gap-1.5">
                                {HIRING_STAGE_BLUEPRINTS.filter((b) => b.stage !== 'Rejected').map(
                                  (bp) => {
                                    const isCurr = currentStage === bp.stage;
                                    return (
                                      <button
                                        key={bp.stage}
                                        type="button"
                                        onClick={() =>
                                          handleStageChange(activeCandidate.candidate_id, bp.stage)
                                        }
                                        className={`px-2 py-1 rounded text-[11px] font-semibold border transition-colors cursor-pointer ${
                                          isCurr
                                            ? 'bg-[#0F172A] text-white border-[#0F172A]'
                                            : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300 hover:text-slate-900'
                                        }`}
                                      >
                                        {bp.shortLabel}
                                      </button>
                                    );
                                  }
                                )}

                                {nextStage && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleStageChange(activeCandidate.candidate_id, nextStage)
                                    }
                                    className="px-2.5 py-1 bg-[#0D7A5F] hover:bg-[#095E49] text-white rounded text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                                  >
                                    <span>Move to {nextStage}</span>
                                    <ArrowRight className="w-3 h-3" />
                                  </button>
                                )}

                                {currentStage !== 'Rejected' && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleStageChange(activeCandidate.candidate_id, 'Rejected')
                                    }
                                    className="px-2 py-1 bg-white hover:bg-rose-50 text-rose-700 border border-rose-200 rounded text-[11px] font-semibold cursor-pointer"
                                  >
                                    Decline
                                  </button>
                                )}
                              </div>
                            )}
                          </div>

                          <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
                            <div>
                              <div className="flex items-center gap-2">
                                <h3 className="text-base font-bold text-slate-900">
                                  {activeCandidate.name}
                                </h3>
                                <span className="font-mono text-[11px] text-slate-400">
                                  {activeCandidate.candidate_id}
                                </span>
                                {activeCandidate.persona && (
                                  <span className="text-xs font-medium text-[#0D7A5F]">
                                    · {activeCandidate.persona.archetype}
                                  </span>
                                )}
                              </div>
                              <div className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-x-2">
                                <span>{activeCandidate.detected_title || activeCandidate.role}</span>
                                <span>·</span>
                                <span>{activeCandidate.email || 'No email listed'}</span>
                                {activeCandidate.location && (
                                  <>
                                    <span>·</span>
                                    <span>{activeCandidate.location}</span>
                                  </>
                                )}
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                onClick={() => handleOpenFeedbackModal(activeCandidate)}
                                className="px-2.5 py-1.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-md text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                              >
                                <ClipboardCheck className="w-3.5 h-3.5 text-[#0D7A5F]" />
                                <span>Scorecard</span>
                              </button>
                              {canScheduleInterviews && (
                                <button
                                  type="button"
                                  onClick={() => handleOpenScheduler(activeCandidate)}
                                  className="px-2.5 py-1.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-md text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                                >
                                  <Calendar className="w-3.5 h-3.5 text-slate-500" />
                                  <span>Schedule</span>
                                </button>
                              )}
                              {canSendOutreach && (
                                <button
                                  type="button"
                                  onClick={() => handleOpenEmailDraftModal(activeCandidate)}
                                  className="px-2.5 py-1.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-md text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                                >
                                  <Mail className="w-3.5 h-3.5 text-slate-500" />
                                  <span>Email</span>
                                </button>
                              )}
                            </div>
                          </div>

                          <div className="p-4 text-xs text-slate-500 bg-emerald-50/40 border-b border-slate-200 flex items-center justify-between gap-2">
                            <span className="flex items-center gap-1.5 font-medium text-slate-700">
                              <Bot className="w-3.5 h-3.5 text-[#0D7A5F]" />
                              <span>
                                Stage Agent ({STAGE_BLUEPRINT_MAP[currentStage].agentName}):{' '}
                                {STAGE_BLUEPRINT_MAP[currentStage].agentPlaybookSummary}
                              </span>
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                document
                                  .getElementById('selected-candidate-panel')
                                  ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                              }}
                              className="text-[11px] font-bold text-[#0D7A5F] hover:underline shrink-0 cursor-pointer"
                            >
                              Jump to Full Dossier ↓
                            </button>
                          </div>

                          {/* Compact Executive Evaluation Snapshot Right in Split Pane */}
                          <div className="p-5 space-y-4 overflow-y-auto max-h-[610px]">
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                              <div className="p-3 rounded-md border border-slate-200 bg-slate-50/60">
                                <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                                  Role Match
                                </div>
                                <div className="text-xl font-bold font-mono tabular-nums text-[#0D7A5F] mt-1">
                                  {activeCandidate.overall_score}%
                                </div>
                              </div>
                              <div className="p-3 rounded-md border border-slate-200 bg-slate-50/60">
                                <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                                  ATS Score
                                </div>
                                <div className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                                  {getCandidateATSScore(activeCandidate, brief).overall_ats_score}%
                                </div>
                              </div>
                              <div className="p-3 rounded-md border border-slate-200 bg-slate-50/60">
                                <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                                  Technical Fit
                                </div>
                                <div className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                                  {activeCandidate.dimension_scores.technical}%
                                </div>
                              </div>
                              <div className="p-3 rounded-md border border-slate-200 bg-slate-50/60">
                                <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                                  Feedback Reports
                                </div>
                                <div className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                                  {activeCandidate.interview_feedback_reports?.length || 0}
                                </div>
                              </div>
                            </div>

                            <CandidateResumeInsightsPanel
                              candidate={activeCandidate}
                              isAnalyzing={Boolean(
                                analyzingInsightIds[activeCandidate.candidate_id]
                              )}
                              errorMessage={insightErrors[activeCandidate.candidate_id] || null}
                              onAnalyze={(force = true) =>
                                void runResumeAIAnalysis(activeCandidate, force)
                              }
                            />

                            {/* 6-Dimension Scores & Missing Gaps Quick Review */}
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                              <div className="p-4 border border-slate-200 rounded-md space-y-2.5">
                                <h4 className="text-xs font-bold text-slate-900">
                                  6-Dimension Rubric Summary
                                </h4>
                                <div className="space-y-2">
                                  {Object.entries(activeCandidate.dimension_scores).map(
                                    ([dim, val]) => (
                                      <div key={dim} className="space-y-1">
                                        <div className="flex items-center justify-between text-[11px]">
                                          <span className="capitalize font-medium text-slate-700">
                                            {dim}
                                          </span>
                                          <span className="font-mono font-bold tabular-nums text-slate-900">
                                            {val}%
                                          </span>
                                        </div>
                                        <div className="w-full h-1.5 bg-slate-100 rounded-xs overflow-hidden">
                                          <div
                                            className={`h-full ${
                                              val >= cutoffScore ? 'bg-[#0D7A5F]' : 'bg-slate-400'
                                            }`}
                                            style={{ width: `${val}%` }}
                                          />
                                        </div>
                                      </div>
                                    )
                                  )}
                                </div>
                              </div>

                              <div className="p-4 border border-slate-200 rounded-md space-y-2.5">
                                <h4 className="text-xs font-bold text-slate-900">
                                  Interview Probe &amp; Skill Gaps
                                </h4>
                                {activeCandidate.missing_skills.length > 0 ? (
                                  <ul className="space-y-1.5 text-[11px] text-slate-600">
                                    {activeCandidate.missing_skills.slice(0, 4).map((sk, idx) => (
                                      <li key={idx} className="flex items-start gap-1.5">
                                        <AlertCircle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                                        <span>
                                          <strong className="text-slate-800">{sk}:</strong> Probe
                                          applied production experience in panel.
                                        </span>
                                      </li>
                                    ))}
                                  </ul>
                                ) : (
                                  <p className="text-[11px] text-[#0D7A5F] font-medium">
                                    All core role requirements are evidenced in the resume.
                                  </p>
                                )}

                                {Object.keys(activeCandidate.skill_scores || {}).length > 0 && (
                                  <div className="pt-2 border-t border-slate-100 flex flex-wrap gap-1.5">
                                    {Object.entries(activeCandidate.skill_scores)
                                      .sort((a, b) => b[1] - a[1])
                                      .slice(0, 6)
                                      .map(([sk, sc]) => (
                                        <span
                                          key={sk}
                                          className="px-1.5 py-0.5 bg-slate-100 text-slate-700 rounded text-[10px] font-medium"
                                        >
                                          {sk}{' '}
                                          <strong className="font-mono text-slate-900">
                                            {sc}/10
                                          </strong>
                                        </span>
                                      ))}
                                  </div>
                                )}
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })()
                  ) : (
                    <div className="p-12 text-center text-xs text-slate-500">
                      Select a candidate from the queue to inspect their evaluation dossier.
                    </div>
                  )}
                </div>
              </div>
            ) : pipelineViewMode === 'shortlist' ? (
              <div className="p-5">
                <BulkResumeShortlistPanel
                  mode="pipeline"
                  brief={brief}
                  candidates={visibleRoleCandidates}
                  cutoffScore={cutoffScore}
                  retentionDays={retentionDays}
                  canManageCandidates={canManageCandidates}
                  canScheduleInterviews={canScheduleInterviews}
                  remainingScreeningsQuota={screeningsQuota.remaining}
                  remainingCandidatesQuota={candidatesQuota.remaining}
                  onOpenBilling={onOpenCompanyAccounts}
                  batchCandidateIds={lastBulkBatchIds}
                  onBatchProcessed={handleBulkBatchProcessed}
                  onInspectCandidate={(id) => focusSelectedCandidateDetails(id)}
                  onOpenScheduler={handleOpenScheduler}
                  onAdvanceShortlisted={(ids) => handleBulkStageChange('Technical', ids)}
                  onComparePair={(idA, idB) => handleLaunchCompare(idA, idB)}
                />
              </div>
            ) : pipelineViewMode === 'kanban' ? (
              <div className="p-4">
                <CandidateKanbanBoard
                  candidates={candidates}
                  brief={brief}
                  cutoffScore={cutoffScore}
                  onStageChange={handleStageChange}
                  onOpenEmailModal={handleOpenEmailDraftModal}
                  onInspectCandidate={(id) => focusSelectedCandidateDetails(id)}
                  onSaveNotes={handleSaveCandidateNotes}
                  auditEvents={events}
                  onOpenPersona={handleOpenPersona}
                  onLaunchCompare={handleLaunchCompare}
                  onOpenScheduler={handleOpenScheduler}
                  onOpenFeedbackModal={handleOpenFeedbackModal}
                />
              </div>
            ) : pipelineViewMode === 'heatmap' ? (
              <div className="p-4">
                <RecruitmentIntensityHeatmap
                  candidates={candidates}
                  brief={brief}
                  onInspectCandidate={(id) => focusSelectedCandidateDetails(id)}
                  onOpenScheduler={handleOpenScheduler}
                  onOpenEmailModal={handleOpenEmailDraftModal}
                  onStageChange={handleStageChange}
                />
              </div>
            ) : pipelineViewMode === 'compare' ? (
              <SplitPaneComparisonView
                candidates={candidates}
                candidateAId={effectiveCompareAId}
                candidateBId={effectiveCompareBId}
                onSelectCandidateA={(idA) =>
                  setSelectedCompareIds([idA, effectiveCompareBId].filter(Boolean) as string[])
                }
                onSelectCandidateB={(idB) =>
                  setSelectedCompareIds([effectiveCompareAId, idB].filter(Boolean) as string[])
                }
                onSelectPair={(idA, idB) => setSelectedCompareIds([idA, idB])}
                onSwapCandidates={() => {
                  if (effectiveCompareAId && effectiveCompareBId) {
                    setSelectedCompareIds([effectiveCompareBId, effectiveCompareAId]);
                  }
                }}
                brief={brief}
                cutoffScore={cutoffScore}
                onInspectCandidate={(id) => focusSelectedCandidateDetails(id)}
                onOpenScheduler={handleOpenScheduler}
                onOpenPersona={handleOpenPersona}
                onAdvanceCandidate={(id) => handleRecruiterDecision(id, 'advance')}
                onBackToList={() => setPipelineViewMode('split')}
              />
            ) : (
              <>
                {/* Single Clean Filter & Sort Bar */}
                <div className="px-5 py-3 bg-slate-50/70 border-b border-slate-200 flex flex-wrap items-center gap-2.5">
                  <div className="relative flex-1 min-w-[200px]">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search name, skill, or label..."
                      className="w-full pl-8 pr-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:border-[#0D7A5F]"
                    />
                  </div>

                  <select
                    aria-label="Filter by stage"
                    value={statusFilter}
                    onChange={(e) => handleStageFilterChange(e.target.value)}
                    className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs text-slate-700 focus:outline-none focus:border-[#0D7A5F]"
                  >
                    <option value="all">All Stages</option>
                    <option value="Screening">Stage: Screening</option>
                    <option value="Technical">Stage: Technical</option>
                    <option value="Interview">Stage: Interview</option>
                    <option value="Offered">Stage: Offered</option>
                    <option value="Rejected">Stage: Rejected</option>
                    <option value="advanced">Decision: Advanced</option>
                    <option value="pending">Decision: Pending</option>
                  </select>

                  <select
                    aria-label="Filter by label"
                    value={selectedCustomTag || ''}
                    onChange={(e) => setSelectedCustomTag(e.target.value || null)}
                    className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs text-slate-700 focus:outline-none focus:border-[#6743ee]"
                  >
                    <option value="">All Labels</option>
                    {availableCustomTags.map((tag) => (
                      <option key={tag} value={tag}>
                        Label: {tag}
                      </option>
                    ))}
                  </select>

                  <select
                    aria-label="Filter by skill"
                    value={selectedSkillTag || ''}
                    onChange={(e) => setSelectedSkillTag(e.target.value || null)}
                    className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs text-slate-700 focus:outline-none focus:border-[#6743ee]"
                  >
                    <option value="">All Skills</option>
                    {availableSkillTags.map((item) => (
                      <option key={item.skill} value={item.skill}>
                        {item.skill} ({item.count})
                      </option>
                    ))}
                  </select>

                  <div className="flex items-center gap-1">
                    <select
                      aria-label="Sort candidates by"
                      value={sortField}
                      onChange={(e) =>
                        setSortField(e.target.value as 'score' | 'ats' | 'technical' | 'experience' | 'name')
                      }
                      className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs text-slate-700 focus:outline-none focus:border-[#6743ee]"
                    >
                      <option value="score">Sort: Match Score</option>
                      <option value="ats">Sort: Resume ATS Score</option>
                      <option value="technical">Sort: Technical</option>
                      <option value="experience">Sort: Experience</option>
                      <option value="name">Sort: Name</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => setSortDirection((d) => (d === 'desc' ? 'asc' : 'desc'))}
                      className="p-1.5 bg-white border border-slate-200 rounded-lg text-slate-600 hover:text-slate-900 cursor-pointer"
                      title={sortDirection === 'desc' ? 'Descending order' : 'Ascending order'}
                    >
                      <ArrowUpDown className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {hasActiveFilters && (
                    <button
                      type="button"
                      onClick={() => {
                        setStatusFilter('all');
                        setSearchQuery('');
                        setSelectedSkillTag(null);
                        setSelectedCustomTag(null);
                      }}
                      className="text-xs font-medium text-[#6743ee] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Clear filters
                    </button>
                  )}
                </div>

                {/* Active Compare Pair Banner */}
                {selectedCompareIds.length > 0 && (
                  <div className="px-5 py-2.5 bg-purple-50/60 border-b border-slate-200 flex items-center justify-between gap-3 text-xs">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-medium text-slate-700">Comparing:</span>
                      {selectedCompareIds.map((id, idx) => {
                        const c = candidates.find((item) => item.candidate_id === id);
                        return (
                          <span key={id} className="inline-flex items-center gap-1 font-medium text-slate-900">
                            {idx === 1 && <span className="text-slate-400 mr-1">vs</span>}
                            {c?.name || id}
                            <button
                              type="button"
                              onClick={() => handleToggleCompareCandidate(id)}
                              className="text-slate-400 hover:text-slate-700"
                              aria-label={`Remove ${c?.name || id} from comparison`}
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </span>
                        );
                      })}
                      {selectedCompareIds.length === 1 && (
                        <span className="text-slate-500">— select a second candidate to compare</span>
                      )}
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      {selectedCompareIds.length === 2 && (
                        <button
                          type="button"
                          onClick={() => setPipelineViewMode('compare')}
                          className="font-semibold text-[#6743ee] hover:underline cursor-pointer"
                        >
                          Open side-by-side view
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setSelectedCompareIds([])}
                        className="text-slate-500 hover:text-slate-800 cursor-pointer"
                      >
                        Clear
                      </button>
                    </div>
                  </div>
                )}

                {/* Bulk Selection Strip / Action Bar */}
                {canManageCandidates && sortedCandidates.length > 0 && (
                  <BulkActionToolbar
                    selectedCandidateIds={selectedCandidateIds}
                    allFilteredCandidates={sortedCandidates}
                    allCandidates={candidates}
                    brief={brief}
                    cutoffScore={cutoffScore}
                    onSelectAll={handleSelectAllFiltered}
                    onDeselectAll={handleDeselectAll}
                    onSelectAboveCutoff={handleSelectAboveCutoff}
                    onBulkStageChange={handleBulkStageChange}
                    onBulkAdvance={handleBulkAdvance}
                    onBulkReject={handleBulkReject}
                    onBulkAssignCoding={handleBulkAssignCoding}
                    onBulkQueueEmails={handleBulkQueueEmails}
                    onLaunchCompare={(idA, idB) => handleLaunchCompare(idA, idB)}
                    onBulkDelete={onDeleteCandidates}
                  />
                )}

                {/* Candidate List */}
                <div className="divide-y divide-slate-200">
                  {sortedCandidates.length === 0 ? (
                    <div className="p-10 text-center space-y-2">
                      <p className="text-sm text-slate-600">
                        {candidates.length === 0
                          ? 'No candidates in the pipeline yet.'
                          : 'No candidates match your current filters.'}
                      </p>
                      <div className="flex items-center justify-center gap-3 pt-1">
                        {hasActiveFilters && (
                          <button
                            type="button"
                            onClick={() => {
                              setStatusFilter('all');
                              setSearchQuery('');
                              setSelectedSkillTag(null);
                              setSelectedCustomTag(null);
                            }}
                            className="px-3 py-1.5 text-xs font-semibold text-[#6743ee] hover:underline cursor-pointer"
                          >
                            Reset filters
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openResumeIntakeSection('single')}
                          className="px-3.5 py-1.5 bg-[#6743ee] text-white text-xs font-semibold rounded-lg hover:bg-[#5637d2] cursor-pointer"
                        >
                          Upload or Paste Resume
                        </button>
                      </div>
                    </div>
                  ) : (
                    sortedCandidates.map((cand, index) => {
                      const isSelectedCandidate = activeCandidate?.candidate_id === cand.candidate_id;
                      const isSelectedForBulk = selectedCandidateIds.includes(cand.candidate_id);
                      const isAboveCutoff = cand.overall_score >= cutoffScore;
                      const isMoreOpen = openMoreMenuId === cand.candidate_id;
                      const topSkills = Object.entries(cand.skill_scores || {})
                        .sort((a, b) => b[1] - a[1])
                        .slice(0, 4);
                      const latestFeedback = cand.interview_feedback_reports?.[0];
                      const ats = getCandidateATSScore(cand, brief);
                      const atsColors = getAtsBadgeColors(ats.overall_ats_score);

                      return (
                        <div
                          key={cand.candidate_id}
                          id={`candidate-card-${cand.candidate_id}`}
                          onClick={() => selectCandidate(cand.candidate_id)}
                          className={`px-5 py-3.5 flex flex-col md:flex-row md:items-center justify-between gap-4 transition-colors cursor-pointer ${
                            isSelectedCandidate
                              ? 'bg-purple-50/45'
                              : isSelectedForBulk
                              ? 'bg-slate-50/80'
                              : 'bg-white hover:bg-slate-50/60'
                          }`}
                        >
                          <div className="flex items-start sm:items-center gap-3.5 min-w-0">
                            {/* Selection Checkbox */}
                            <label
                              onClick={(e) => e.stopPropagation()}
                              className="cursor-pointer mt-1 sm:mt-0 text-slate-400 hover:text-[#6743ee] shrink-0"
                              title={`Select ${cand.name} for bulk actions`}
                            >
                              <input
                                type="checkbox"
                                checked={isSelectedForBulk}
                                onChange={() => handleToggleSelectCandidate(cand.candidate_id)}
                                className="sr-only"
                                aria-label={`Select ${cand.name}`}
                              />
                              {isSelectedForBulk ? (
                                <CheckSquare className="w-4 h-4 text-[#6743ee]" />
                              ) : (
                                <Square className="w-4 h-4 text-slate-300 hover:text-slate-500" />
                              )}
                            </label>

                            {/* Tabular Match & ATS Score */}
                            <div className="w-16 shrink-0 text-left">
                              {sortField === 'ats' ? (
                                <>
                                  <div className={`text-base font-bold tabular-nums leading-tight ${atsColors.text}`}>
                                    {ats.overall_ats_score}%
                                  </div>
                                  <div className="text-[10px] font-semibold text-slate-500 uppercase tracking-tight">
                                    ATS · #{index + 1}
                                  </div>
                                </>
                              ) : (
                                <>
                                  <div
                                    className={`text-base font-bold tabular-nums leading-tight ${
                                      isAboveCutoff ? 'text-slate-900' : 'text-slate-500'
                                    }`}
                                  >
                                    {cand.overall_score}%
                                  </div>
                                  <div className="text-[11px] text-slate-400 tabular-nums">
                                    #{index + 1}
                                  </div>
                                </>
                              )}
                            </div>

                            {/* Name, Explicit Status & Real Resume Summary */}
                            <div className="min-w-0 space-y-1">
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                <span
                                  className={`text-sm font-semibold ${
                                    isSelectedCandidate ? 'text-[#6743ee]' : 'text-slate-900'
                                  }`}
                                >
                                  {cand.name}
                                </span>

                                <span
                                  className={`inline-flex items-center gap-1 text-[11px] font-semibold px-1.5 py-0.5 rounded border tabular-nums ${atsColors.badge}`}
                                  title={`Resume ATS Score: ${ats.overall_ats_score}% (${ats.tier}) · Keyword Match ${ats.keyword_match_score}%`}
                                >
                                  ATS {ats.overall_ats_score}%
                                </span>

                                <span className="text-slate-300">·</span>

                                {/* Explicit Status Text */}
                                {cand.decision_status.includes('Not proceeding') ? (
                                  <span className="text-xs font-medium text-rose-700">
                                    Not proceeding
                                  </span>
                                ) : cand.decision_status.includes('Hired') ? (
                                  <span className="text-xs font-medium text-emerald-700">Hired</span>
                                ) : cand.decision_status.includes('Advanced') ? (
                                  <span className="text-xs font-medium text-emerald-700">
                                    Advanced
                                  </span>
                                ) : (
                                  <span className="text-xs text-slate-500">Pending review</span>
                                )}

                                {latestFeedback && (
                                  <>
                                    <span className="text-slate-300">·</span>
                                    <span className="text-xs font-medium text-[#6743ee]">
                                      {latestFeedback.overallRecommendation}
                                    </span>
                                  </>
                                )}

                                {cand.source_file_name && (
                                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-indigo-700 bg-indigo-50 border border-indigo-200/80 px-1.5 py-0.5 rounded">
                                    <FileText className="w-3 h-3 shrink-0" />
                                    <span className="max-w-[160px] truncate">{cand.source_file_name}</span>
                                  </span>
                                )}

                                {(cand.custom_tags || []).filter((tag) => tag !== 'Uploaded Resume' || !cand.source_file_name).map((tag) => (
                                  <button
                                    key={tag}
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setSelectedCustomTag((prev) => (prev === tag ? null : tag));
                                    }}
                                    className="text-[11px] font-medium text-slate-600 hover:text-[#6743ee] bg-slate-100 px-1.5 py-0.5 rounded cursor-pointer"
                                    title={`Filter by label: ${tag}`}
                                  >
                                    {tag}
                                  </button>
                                ))}
                              </div>

                              {/* Verified Role / Experience / Education / Location */}
                              {(cand.detected_title || cand.role || cand.experience_years || cand.education_summary || cand.location) && (
                                <div className="text-xs font-medium text-slate-700 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                  <span>{cand.detected_title || cand.role}</span>
                                  {cand.experience_years && (
                                    <>
                                      <span className="text-slate-300">·</span>
                                      <span className="text-slate-600">{cand.experience_years}</span>
                                    </>
                                  )}
                                  {cand.education_summary && (
                                    <>
                                      <span className="text-slate-300">·</span>
                                      <span className="text-slate-600 truncate max-w-[260px]">{cand.education_summary}</span>
                                    </>
                                  )}
                                  {cand.location && (
                                    <>
                                      <span className="text-slate-300">·</span>
                                      <span className="text-slate-500 inline-flex items-center gap-0.5">
                                        <MapPin className="w-3 h-3 text-slate-400" />
                                        {cand.location}
                                      </span>
                                    </>
                                  )}
                                </div>
                              )}

                              {/* AI Brief Summary or Grounded Resume Excerpt */}
                              {cand.ai_insights ? (
                                <div className="space-y-0.5">
                                  <div className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
                                    <Sparkles className="w-3 h-3 text-[#6743ee] shrink-0" />
                                    <span className="truncate">{cand.ai_insights.tldrHeadline}</span>
                                  </div>
                                  <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed">
                                    {cand.ai_insights.briefSummary}
                                  </p>
                                </div>
                              ) : (
                                (cand.summary_excerpt || cand.resume_profile) && (
                                  <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed">
                                    {cand.summary_excerpt || cand.resume_profile}
                                  </p>
                                )
                              )}

                              {/* Real Contact & Extracted Skills */}
                              <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                <span>{cand.email || 'Email not listed in resume'}</span>
                                {cand.phone && (
                                  <>
                                    <span>·</span>
                                    <span>{cand.phone}</span>
                                  </>
                                )}
                                <span>·</span>
                                <span className="tabular-nums font-medium text-slate-700">
                                  Tech {cand.dimension_scores.technical}%
                                </span>
                                {topSkills.length > 0 && (
                                  <>
                                    <span>·</span>
                                    <span className="truncate text-slate-600">
                                      {topSkills.map(([skill, val]) => `${skill} (${val}/10)`).join(', ')}
                                    </span>
                                  </>
                                )}
                              </div>
                            </div>
                          </div>

                          {/* Focused Primary Actions + Selected Details Trigger */}
                          <div
                            onClick={(e) => e.stopPropagation()}
                            className="flex items-center gap-2 shrink-0 pl-7 sm:pl-0"
                          >
                            {canManageCandidates ? (
                              <CandidateStageDropdown
                                currentStage={getCandidateStage(cand)}
                                onStageChange={(newStage) =>
                                  handleStageChange(cand.candidate_id, newStage)
                                }
                                candidateName={cand.name}
                                candidateId={cand.candidate_id}
                              />
                            ) : (
                              <span className="px-2.5 py-1 bg-slate-100 text-slate-700 rounded-lg text-xs font-medium">
                                {getCandidateStage(cand)}
                              </span>
                            )}

                            <button
                              type="button"
                              onClick={() => handleOpenFeedbackModal(cand)}
                              className="px-2.5 py-1.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              {latestFeedback ? 'Evaluation' : 'Feedback'}
                            </button>

                            {canScheduleInterviews && (
                              <button
                                type="button"
                                onClick={() => handleOpenScheduler(cand)}
                                className="px-2.5 py-1.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
                              >
                                Schedule
                              </button>
                            )}

                            {/* More Actions Menu */}
                            <div className="relative">
                              <button
                                type="button"
                                onClick={() =>
                                  setOpenMoreMenuId((prev) =>
                                    prev === cand.candidate_id ? null : cand.candidate_id
                                  )
                                }
                                className="p-1.5 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-lg cursor-pointer"
                                aria-label={`More actions for ${cand.name}`}
                                title="More actions"
                              >
                                <MoreVertical className="w-4 h-4" />
                              </button>

                              {isMoreOpen && (
                                <div className="absolute right-0 mt-1 w-48 bg-white border border-slate-200 rounded-xl shadow-md py-1.5 z-30 text-xs">
                                  <button
                                    type="button"
                                    onClick={() => handleOpenPersona(cand)}
                                    className="w-full px-3.5 py-2 text-left text-slate-700 hover:bg-slate-50 flex items-center gap-2 cursor-pointer"
                                  >
                                    <Sparkles className="w-3.5 h-3.5 text-[#6743ee]" />
                                    <span>Candidate Persona</span>
                                  </button>
                                  {canSendOutreach && (
                                    <button
                                      type="button"
                                      onClick={() => handleOpenEmailDraftModal(cand)}
                                      className="w-full px-3.5 py-2 text-left text-slate-700 hover:bg-slate-50 flex items-center gap-2 cursor-pointer"
                                    >
                                      <Mail className="w-3.5 h-3.5 text-slate-500" />
                                      <span>Draft Follow-Up Email</span>
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => handleToggleCompareCandidate(cand.candidate_id)}
                                    className="w-full px-3.5 py-2 text-left text-slate-700 hover:bg-slate-50 flex items-center gap-2 cursor-pointer"
                                  >
                                    <Scale className="w-3.5 h-3.5 text-slate-500" />
                                    <span>
                                      {selectedCompareIds.includes(cand.candidate_id)
                                        ? 'Remove from Compare'
                                        : 'Select to Compare'}
                                    </span>
                                  </button>
                                  {canManageCandidates && (
                                    <>
                                      <div className="my-1 border-t border-slate-100" />
                                      <button
                                        type="button"
                                        onClick={() =>
                                          handleRecruiterDecision(cand.candidate_id, 'advance')
                                        }
                                        className="w-full px-3.5 py-2 text-left text-emerald-700 hover:bg-emerald-50 flex items-center gap-2 cursor-pointer"
                                      >
                                        <CheckCircle2 className="w-3.5 h-3.5" />
                                        <span>Advance Candidate</span>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          handleRecruiterDecision(cand.candidate_id, 'reject')
                                        }
                                        className="w-full px-3.5 py-2 text-left text-rose-700 hover:bg-rose-50 flex items-center gap-2 cursor-pointer"
                                      >
                                        <XCircle className="w-3.5 h-3.5" />
                                        <span>Decline Candidate</span>
                                      </button>
                                    </>
                                  )}
                                </div>
                              )}
                            </div>

                            <button
                              type="button"
                              onClick={() => focusSelectedCandidateDetails(cand.candidate_id)}
                              className={`px-2.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                                isSelectedCandidate
                                  ? 'bg-[#6743ee] text-white'
                                  : 'text-[#6743ee] hover:bg-purple-50'
                              }`}
                            >
                              {isSelectedCandidate ? 'Selected' : 'View Details'}
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </>
            )}
          </section>

          {/* 2. Selected Candidate Details Panel */}
          {activeCandidate && (
            <section
              id="selected-candidate-panel"
              aria-label="Selected Candidate Details"
              className={`bg-white border rounded-xl overflow-hidden scroll-mt-6 transition-all duration-300 ${
                highlightedCandidateId === activeCandidate.candidate_id
                  ? 'border-[#0D7A5F] ring-2 ring-[#0D7A5F]/40 shadow-md'
                  : 'border-slate-200'
              }`}
            >
              {/* Newly Uploaded Resume Confirmation Strip */}
              {justUploadedCandidateId === activeCandidate.candidate_id && (
                <div className="px-5 py-2.5 bg-emerald-50 border-b border-emerald-200 flex flex-wrap items-center justify-between gap-3 text-xs text-emerald-900">
                  <span className="font-medium flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    Uploaded resume evaluated for <strong>{activeCandidate.name}</strong> — showing
                    full candidate profile and competency breakdown below.
                  </span>
                  <div className="flex items-center gap-3 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleOpenScheduler(activeCandidate)}
                      className="px-3 py-1 bg-[#2d8cff] hover:bg-[#1a7ae8] text-white rounded-lg text-xs font-bold flex items-center gap-1.5 shadow-2xs cursor-pointer"
                    >
                      <Calendar className="w-3.5 h-3.5" />
                      <span>Schedule Zoom Interview</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setJustUploadedCandidateId(null)}
                      className="text-emerald-700 hover:text-emerald-900 font-medium cursor-pointer"
                    >
                      Dismiss
                    </button>
                  </div>
                </div>
              )}

              {/* Selected Candidate Header */}
              <div className="px-5 py-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    <span>Selected Candidate Details</span>
                    <span>·</span>
                    <span className="font-mono text-slate-500">{activeCandidate.candidate_id}</span>
                    {activeCandidate.persona && (
                      <>
                        <span>·</span>
                        <span className="text-[#6743ee] normal-case font-medium">
                          {activeCandidate.persona.archetype}
                        </span>
                      </>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    <h3 className="text-base font-semibold text-slate-900">
                      {activeCandidate.name}
                    </h3>
                    {(activeCandidate.detected_title || activeCandidate.role) && (
                      <>
                        <span className="text-slate-300">·</span>
                        <span className="text-xs font-medium text-slate-800">
                          {activeCandidate.detected_title || activeCandidate.role}
                        </span>
                      </>
                    )}
                    <span className="text-slate-300">·</span>
                    <span className="text-xs font-medium text-slate-700">
                      Stage: {getCandidateStage(activeCandidate)}
                    </span>
                    <span className="text-slate-300">·</span>
                    <span
                      className={`text-xs font-medium ${
                        activeCandidate.decision_status.includes('Not proceeding')
                          ? 'text-rose-700'
                          : activeCandidate.decision_status.includes('Advanced') ||
                            activeCandidate.decision_status.includes('Hired')
                          ? 'text-emerald-700'
                          : 'text-amber-700'
                      }`}
                    >
                      {activeCandidate.decision_status}
                    </span>
                  </div>

                  <div className="text-xs text-slate-500 flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span>{activeCandidate.email || 'Email not listed in resume'}</span>
                    {activeCandidate.phone && (
                      <>
                        <span>·</span>
                        <span>{activeCandidate.phone}</span>
                      </>
                    )}
                    {activeCandidate.location && (
                      <>
                        <span>·</span>
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="w-3 h-3 text-slate-400" />
                          {activeCandidate.location}
                        </span>
                      </>
                    )}
                    {activeCandidate.education_summary && (
                      <>
                        <span>·</span>
                        <span className="inline-flex items-center gap-1">
                          <GraduationCap className="w-3.5 h-3.5 text-slate-400" />
                          {activeCandidate.education_summary}
                        </span>
                      </>
                    )}
                    {activeCandidate.digital_profile_sources
                      ?.filter((s) => s.source_location)
                      .map((src, i) => (
                        <React.Fragment key={i}>
                          <span>·</span>
                          <a
                            href={src.source_location}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[#6743ee] hover:underline inline-flex items-center gap-1 font-medium"
                          >
                            <span>{src.source_type}</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        </React.Fragment>
                      ))}
                    {(() => {
                      const expiryIso =
                        activeCandidate.retention_expires_at ||
                        computeRetentionExpiryIso(
                          activeCandidate.consent_granted_at || activeCandidate.processed_at,
                          activeCandidate.retention_days ?? retentionDays
                        );
                      const daysLeft = getDaysUntilRetentionExpiry(expiryIso);
                      const cStatus = activeCandidate.consent_status || 'granted';
                      return (
                        <>
                          <span>·</span>
                          <span
                            className={`inline-flex items-center gap-1 font-medium ${
                              cStatus === 'withdrawn' || (daysLeft !== null && daysLeft <= 0)
                                ? 'text-rose-700'
                                : 'text-slate-600'
                            }`}
                          >
                            <Shield className="w-3 h-3" />
                            {cStatus === 'withdrawn'
                              ? 'Consent withdrawn'
                              : cStatus === 'pending'
                                ? 'Consent pending'
                                : 'Consent granted'}
                            {daysLeft !== null &&
                              (daysLeft <= 0
                                ? ' · Retention expired'
                                : ` · ${daysLeft}d retention left`)}
                          </span>
                        </>
                      );
                    })()}
                  </div>

                  {activeCandidate.pending_stage_recommendation && (
                    <div className="mt-2.5 p-3 bg-amber-50 border border-amber-200 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs">
                      <div className="space-y-0.5 min-w-0">
                        <div className="font-semibold text-amber-950">
                          Human decision required: move {getCandidateStage(activeCandidate)} →{' '}
                          {activeCandidate.pending_stage_recommendation.recommendedStage}
                        </div>
                        <p className="text-amber-900/90">
                          {activeCandidate.pending_stage_recommendation.sourceLabel}:{' '}
                          {activeCandidate.pending_stage_recommendation.rationale}
                        </p>
                      </div>
                      {canManageCandidates ? (
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              if (onApprovePendingStage) {
                                onApprovePendingStage(activeCandidate.candidate_id);
                              } else if (activeCandidate.pending_stage_recommendation) {
                                handleStageChange(
                                  activeCandidate.candidate_id,
                                  activeCandidate.pending_stage_recommendation.recommendedStage
                                );
                              }
                            }}
                            className="px-3 py-1.5 bg-[#0D7A5F] hover:bg-[#095E49] text-white rounded-md text-xs font-semibold whitespace-nowrap cursor-pointer"
                          >
                            Approve Move
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (onDismissPendingStage) {
                                onDismissPendingStage(activeCandidate.candidate_id);
                              } else {
                                setCandidates((prev) =>
                                  prev.map((c) =>
                                    c.candidate_id === activeCandidate.candidate_id
                                      ? {
                                          ...c,
                                          pending_stage_recommendation: null,
                                          human_approval: { status: 'held' },
                                        }
                                      : c
                                  )
                                );
                              }
                            }}
                            className="px-3 py-1.5 bg-white hover:bg-amber-100/60 text-amber-950 border border-amber-300 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer"
                          >
                            Keep in {getCandidateStage(activeCandidate)}
                          </button>
                        </div>
                      ) : (
                        <span className="text-[11px] font-medium text-amber-900 whitespace-nowrap">
                          Recruiter click required
                        </span>
                      )}
                    </div>
                  )}

                  {activeCandidate.human_approval?.rationale && (() => {
                    const hrNote = activeCandidate.human_approval;
                    const matchedOutreach = outreachQueue.find(
                      (d) =>
                        d.candidate_id === activeCandidate.candidate_id &&
                        d.interview_format === 'HR Review Note'
                    );
                    const wasSent = matchedOutreach?.delivery_channel === 'gmail';
                    const isRejected = hrNote.status === 'rejected';
                    const isHeld = hrNote.status === 'held';
                    return (
                      <div
                        className={`mt-2.5 p-3 border rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs ${
                          isRejected
                            ? 'bg-rose-50/80 border-rose-200 text-rose-950'
                            : isHeld
                              ? 'bg-amber-50/80 border-amber-200 text-amber-950'
                              : 'bg-emerald-50/80 border-emerald-200 text-emerald-950'
                        }`}
                      >
                        <div className="space-y-0.5 min-w-0">
                          <div className="font-semibold flex flex-wrap items-center gap-2">
                            <span>
                              HR Review ({hrNote.status === 'approved' ? 'Approved & Advanced' : hrNote.status === 'held' ? 'Held for Review' : 'Rejected'})
                              {hrNote.reviewerName ? ` · ${hrNote.reviewerName}` : ''}
                            </span>
                            {matchedOutreach && (
                              <span
                                className={`text-[11px] font-medium px-1.5 py-0.5 rounded border ${
                                  wasSent
                                    ? 'bg-white/80 border-emerald-300 text-emerald-800'
                                    : 'bg-white/80 border-slate-300 text-slate-700'
                                }`}
                              >
                                {wasSent ? 'Sent via Gmail' : 'Queued in Outreach Drafts'}
                              </span>
                            )}
                          </div>
                          <p className="opacity-90 break-words">&ldquo;{hrNote.rationale}&rdquo;</p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {matchedOutreach && (
                            <button
                              type="button"
                              onClick={() => {
                                setWorkspaceSection('activity');
                                window.scrollTo({ top: 0, behavior: 'smooth' });
                              }}
                              className="px-2.5 py-1 bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 rounded-md text-[11px] font-semibold whitespace-nowrap cursor-pointer"
                            >
                              {wasSent ? 'View Sent Email' : 'Open Draft to Send'}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setSelectedDetailTab('resume')}
                            className="px-2.5 py-1 bg-white/80 hover:bg-white text-slate-700 border border-slate-200 rounded-md text-[11px] font-medium whitespace-nowrap cursor-pointer"
                          >
                            View Notes
                          </button>
                        </div>
                      </div>
                    );
                  })()}
                </div>

                {/* Right: Candidate Switcher, Overall Score & Actions */}
                <div className="flex flex-wrap items-center gap-3 shrink-0">
                  <select
                    aria-label="Switch selected candidate"
                    value={activeCandidate.candidate_id}
                    onChange={(e) => selectCandidate(e.target.value)}
                    className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700 focus:outline-none focus:border-[#6743ee]"
                  >
                    {candidates.map((c) => (
                      <option key={c.candidate_id} value={c.candidate_id}>
                        {c.name} ({c.overall_score}% · ATS {getCandidateATSScore(c, brief).overall_ats_score}%)
                      </option>
                    ))}
                  </select>

                  <div className="px-3 py-1 bg-slate-50 border border-slate-200 rounded-lg text-right">
                    <div className="text-sm font-bold text-slate-900 tabular-nums leading-tight">
                      {activeCandidate.overall_score}%
                    </div>
                    <div className="text-[10px] text-slate-500">
                      {activeCandidate.overall_score >= cutoffScore
                        ? 'Meets cutoff'
                        : 'Below cutoff'}
                    </div>
                  </div>

                  {(() => {
                    const activeAts = getCandidateATSScore(activeCandidate, brief);
                    const atsColors = getAtsBadgeColors(activeAts.overall_ats_score);
                    return (
                      <div
                        className={`px-3 py-1 border rounded-lg text-right ${atsColors.badge}`}
                        title={`Resume ATS Score: ${activeAts.overall_ats_score}% (${activeAts.tier})`}
                      >
                        <div className="text-sm font-bold tabular-nums leading-tight">
                          {activeAts.overall_ats_score}%
                        </div>
                        <div className="text-[10px] font-semibold">
                          ATS · {activeAts.tier}
                        </div>
                      </div>
                    );
                  })()}

                  {candidates.length >= 2 && (
                    <button
                      type="button"
                      onClick={() => {
                        const otherId =
                          sortedCandidates.find((c) => c.candidate_id !== activeCandidate.candidate_id)
                            ?.candidate_id ||
                          candidates.find((c) => c.candidate_id !== activeCandidate.candidate_id)
                            ?.candidate_id;
                        handleLaunchCompare(activeCandidate.candidate_id, otherId);
                      }}
                      className="px-3 py-1.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-lg text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Scale className="w-3.5 h-3.5 text-[#6743ee]" />
                      <span>Compare Side-by-Side</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => handleOpenPersona(activeCandidate)}
                    className="px-3 py-1.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-lg text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-[#6743ee]" />
                    <span>Persona Summary</span>
                  </button>

                  {canScheduleInterviews && (
                    <button
                      type="button"
                      onClick={() => handleOpenScheduler(activeCandidate)}
                      className="px-3 py-1.5 bg-[#2d8cff] hover:bg-[#1a7ae8] text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer shadow-2xs"
                    >
                      <Calendar className="w-3.5 h-3.5" />
                      <span>Schedule Interview</span>
                    </button>
                  )}

                  {canSendOutreach && (
                    <button
                      type="button"
                      onClick={() => handleOpenEmailDraftModal(activeCandidate)}
                      className="px-3 py-1.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-lg text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Mail className="w-3.5 h-3.5 text-slate-500" />
                      <span>Draft Email</span>
                    </button>
                  )}

                  {canManageCandidates &&
                    !activeCandidate.decision_status.includes('Advanced') &&
                    !activeCandidate.decision_status.includes('Hired') && (
                      <button
                        type="button"
                        onClick={() =>
                          handleRecruiterDecision(activeCandidate.candidate_id, 'advance')
                        }
                        className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Advance
                      </button>
                    )}
                </div>
              </div>

              {/* Detail Sub-Tabs */}
              <div className="px-5 border-b border-slate-200 bg-slate-50/50 flex items-center gap-6">
                {[
                  { id: 'overview' as const, label: 'Overview & Competency Breakdown' },
                  {
                    id: 'rounds' as const,
                    label: `Interview Rounds & Feedback (${
                      activeCandidate.interview_feedback_reports?.length || 0
                    })`,
                  },
                  { id: 'resume' as const, label: 'Full Resume, Labels & Notes' },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setSelectedDetailTab(tab.id)}
                    className={`py-2.5 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
                      selectedDetailTab === tab.id
                        ? 'border-[#6743ee] text-[#6743ee]'
                        : 'border-transparent text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {/* Detail Tab Content */}
              <div className="p-5 text-xs space-y-5">
                {selectedDetailTab === 'overview' && (
                  <>
                    {/* Gemini AI Brief Summary, Career Patterns & Resume Insights */}
                    <CandidateResumeInsightsPanel
                      candidate={activeCandidate}
                      isAnalyzing={Boolean(analyzingInsightIds[activeCandidate.candidate_id])}
                      errorMessage={insightErrors[activeCandidate.candidate_id] || null}
                      onAnalyze={(force = true) => void runResumeAIAnalysis(activeCandidate, force)}
                    />

                    {/* Live GitHub & LinkedIn Profile Inspector Agent */}
                    <CandidateProfileInspectorPanel
                      candidate={activeCandidate}
                      brief={brief}
                      canManageCandidates={canManageCandidates}
                      idToken={idToken}
                      companyId={companyId}
                      onSaveProfileReport={(candidateId, report, updatedUrls) => {
                        if (onSaveProfileReport) {
                          onSaveProfileReport(candidateId, report, updatedUrls);
                        } else {
                          setCandidates((prev) =>
                            prev.map((c) =>
                              c.candidate_id === candidateId
                                ? { ...c, digital_profile_report: report }
                                : c
                            )
                          );
                        }
                        appendAudit(
                          'Profile Inspector Agent',
                          `Judged profile as ${report.verdict} (${report.profileScore}/100, ${report.consistencySignals.cadence})`,
                          `${activeCandidate.name} (${candidateId})`
                        );
                      }}
                    />

                    {/* Automated Cross-Round Consistency Check (Resume vs GitHub vs Panel vs Technical Rounds) */}
                    <CrossRoundConsistencyPanel
                      candidate={activeCandidate}
                      targetRole={brief?.job_title || activeCandidate.role}
                      onSaveReport={(candidateId, report) => {
                        if (onSaveConsistencyReport) {
                          onSaveConsistencyReport(candidateId, report);
                        } else {
                          setCandidates((prev) =>
                            prev.map((c) =>
                              c.candidate_id === candidateId
                                ? { ...c, cross_round_consistency_report: report }
                                : c
                            )
                          );
                        }
                      }}
                      onAppendAudit={appendAudit}
                    />

                    {/* Multi-Human Blind Panel Consensus & Disagreement Resolver */}
                    <PanelConsensusPanel
                      candidate={activeCandidate}
                      targetRole={brief?.job_title || activeCandidate.role}
                      compact
                      canLockDecision={canManageCandidates}
                      onSavePanelConsensus={(candidateId, nextState, decisionAction) => {
                        if (onSavePanelConsensus) {
                          onSavePanelConsensus(candidateId, nextState, decisionAction);
                        } else {
                          setCandidates((prev) =>
                            prev.map((c) => {
                              if (c.candidate_id !== candidateId) return c;
                              const nextStage: HiringStage = decisionAction
                                ? decisionAction.outcome === 'Hire'
                                  ? 'Offered'
                                  : decisionAction.outcome === 'No-Hire'
                                    ? 'Rejected'
                                    : c.stage || 'Interview'
                                : c.stage || 'Interview';
                              return {
                                ...c,
                                panel_consensus: nextState,
                                stage: decisionAction ? nextStage : c.stage,
                                decision_status: decisionAction
                                  ? decisionAction.outcome === 'Hire'
                                    ? 'Hired by recruiter'
                                    : decisionAction.outcome === 'No-Hire'
                                      ? 'Not proceeding (recruiter decision)'
                                      : 'Pending recruiter review'
                                  : c.decision_status,
                              };
                            })
                          );
                        }
                      }}
                      onAppendAudit={appendAudit}
                    />

                    {/* Resume ATS Score & Parseability Breakdown */}
                    <CandidateATSScorePanel
                      candidate={activeCandidate}
                      brief={brief}
                    />

                    {/* 6-Dimension Evaluation Rubric & Spider Radar Analysis */}
                    <div className="space-y-3">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <h4 className="font-semibold text-slate-900">
                              6-Dimension Evaluation Rubric
                            </h4>
                            <span className="text-[11px] px-2 py-0.5 rounded-full bg-purple-100/80 text-[#6743ee] font-semibold">
                              Target Alignment
                            </span>
                          </div>
                          <span className="text-[11px] text-slate-500 block mt-0.5">
                            Weighted rubric across technical, experience, education, projects, domain &amp; communication vs target requirements
                          </span>
                        </div>

                        {/* View Switcher: Spider Chart vs Matrix Cards */}
                        <div className="flex items-center bg-slate-100 p-0.5 rounded-lg border border-slate-200 text-xs shrink-0 self-start sm:self-auto">
                          <button
                            type="button"
                            onClick={() => setRubricViewMode('radar')}
                            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md transition-all cursor-pointer ${
                              rubricViewMode === 'radar'
                                ? 'bg-white text-[#6743ee] shadow-xs font-semibold'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                            title="Interactive Spider / Radar chart comparing candidate scores with target job requirements"
                          >
                            <Radar className="w-3.5 h-3.5" />
                            <span>Spider Radar</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setRubricViewMode('grid')}
                            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md transition-all cursor-pointer ${
                              rubricViewMode === 'grid'
                                ? 'bg-white text-[#6743ee] shadow-xs font-semibold'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                            title="Compact card grid view of individual dimension scores"
                          >
                            <FileText className="w-3.5 h-3.5" />
                            <span>Card Matrix</span>
                          </button>
                        </div>
                      </div>

                      {rubricViewMode === 'radar' ? (
                        <CandidateRubricRadarChart
                          candidate={activeCandidate}
                          brief={brief}
                          cutoffScore={cutoffScore}
                        />
                      ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                        {Object.entries(activeCandidate.dimension_scores).map(([dim, score]) => {
                          const evidenceText =
                            activeCandidate.dimension_evidence?.[dim] ||
                            activeCandidate.dimension_evidence?.[
                              dim.charAt(0).toUpperCase() + dim.slice(1)
                            ];
                          return (
                            <div
                              key={dim}
                              className="p-3 bg-white border border-slate-200 rounded-lg space-y-1.5"
                            >
                              <div className="flex items-center justify-between">
                                <span className="font-semibold text-slate-800 capitalize">
                                  {dim}
                                </span>
                                <span className="font-bold text-slate-900 tabular-nums">
                                  {score}%
                                </span>
                              </div>
                              <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                                <div
                                  className={`h-full rounded-full ${
                                    score >= cutoffScore ? 'bg-[#6743ee]' : 'bg-slate-400'
                                  }`}
                                  style={{ width: `${score}%` }}
                                />
                              </div>
                              {evidenceText && (
                                <p className="text-[11px] text-slate-500 leading-snug">
                                  {evidenceText}
                                </p>
                              )}
                            </div>
                          );
                        })}
                      </div>
                      )}
                    </div>

                    {/* Evaluated Skills Matrix (0-10) + Optional Radar Toggle */}
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between">
                        <h4 className="font-semibold text-slate-900">
                          Evaluated Skills & Proficiency ({Object.keys(activeCandidate.skill_scores || {}).length})
                        </h4>
                        <button
                          type="button"
                          onClick={() => setShowRadarInDetail((prev) => !prev)}
                          className="text-xs font-medium text-[#6743ee] hover:underline flex items-center gap-1 cursor-pointer"
                        >
                          <Radar className="w-3.5 h-3.5" />
                          <span>{showRadarInDetail ? 'Hide Radar Chart' : 'Show Radar Chart'}</span>
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                        {Object.entries(activeCandidate.skill_scores || {})
                          .sort((a, b) => b[1] - a[1])
                          .map(([skill, val]) => (
                            <div
                              key={skill}
                              className="px-3 py-2 bg-slate-50/70 border border-slate-200 rounded-lg space-y-1"
                            >
                              <div className="flex items-center justify-between">
                                <span className="font-medium text-slate-800">{skill}</span>
                                <span
                                  className={`font-semibold tabular-nums ${
                                    val >= 7 ? 'text-emerald-700' : 'text-slate-500'
                                  }`}
                                >
                                  {val}/10
                                </span>
                              </div>
                              <div className="w-full h-1.5 bg-slate-200/70 rounded-full overflow-hidden">
                                <div
                                  className={`h-full rounded-full ${
                                    val >= 7 ? 'bg-emerald-600' : 'bg-amber-500'
                                  }`}
                                  style={{ width: `${val * 10}%` }}
                                />
                              </div>
                            </div>
                          ))}
                      </div>

                      {showRadarInDetail && (
                        <div className="pt-2">
                          <SkillRadarChart
                            skillScores={activeCandidate.skill_scores}
                            overallScore={activeCandidate.overall_score}
                            selected={
                              activeCandidate.decision_status === 'Advanced by recruiter' ||
                              activeCandidate.decision_status === 'Hired by recruiter'
                            }
                          />
                        </div>
                      )}
                    </div>

                    {/* Strengths & Missing Skills / Gaps */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="p-4 bg-white border border-slate-200 rounded-lg space-y-2">
                        <h4 className="font-semibold text-slate-900 flex items-center gap-1.5">
                          <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                          <span>Verified Strengths & Highlights</span>
                        </h4>
                        <ul className="list-disc list-inside space-y-1.5 text-slate-600">
                          {activeCandidate.strengths.map((s, i) => (
                            <li key={i}>{s}</li>
                          ))}
                          {(!activeCandidate.work_highlights || activeCandidate.work_highlights.length === 0) &&
                            activeCandidate.persona?.highlightReel?.slice(0, 2).map((h, i) => (
                              <li key={`hl-${i}`}>
                                <strong className="text-slate-800">{h.title}:</strong> {h.description}
                              </li>
                            ))}
                        </ul>
                      </div>

                      <div className="p-4 bg-white border border-slate-200 rounded-lg space-y-2">
                        <h4 className="font-semibold text-slate-900 flex items-center gap-1.5">
                          <AlertCircle className="w-4 h-4 text-amber-600" />
                          <span>Missing Competencies & Interview Focus</span>
                        </h4>
                        {activeCandidate.missing_skills.length > 0 ? (
                          <ul className="list-disc list-inside space-y-1.5 text-slate-600">
                            {activeCandidate.missing_skills.map((s, i) => {
                              const weakness = activeCandidate.detailed_weaknesses?.find(
                                (w) => w.skill.toLowerCase() === s.toLowerCase()
                              );
                              return (
                                <li key={i}>
                                  <strong className="text-slate-800">{s}:</strong>{' '}
                                  {weakness?.details ||
                                    'Not directly evidenced in resume; probe during technical round.'}
                                </li>
                              );
                            })}
                          </ul>
                        ) : (
                          <p className="text-slate-600">
                            All required role competencies are well-evidenced in {activeCandidate.name}&apos;s profile.
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Privacy, Consent & Data Retention Governance */}
                    {(() => {
                      const candConsent = activeCandidate.consent_status || 'granted';
                      const candRetentionDays = activeCandidate.retention_days ?? retentionDays;
                      const expiryIso =
                        activeCandidate.retention_expires_at ||
                        computeRetentionExpiryIso(
                          activeCandidate.consent_granted_at || activeCandidate.processed_at,
                          candRetentionDays
                        );
                      const daysLeft = getDaysUntilRetentionExpiry(expiryIso);
                      const isExpired = daysLeft !== null && daysLeft <= 0;
                      const isConfirmingThisDelete =
                        confirmDeleteCandidateId === activeCandidate.candidate_id;

                      return (
                        <div className="p-4 bg-slate-50/80 border border-slate-200 rounded-xl space-y-3">
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <div className="space-y-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <Shield className="w-4 h-4 text-indigo-700" />
                                <h4 className="font-semibold text-slate-900">
                                  Candidate Privacy, Consent &amp; Retention Limit
                                </h4>
                                <span
                                  className={`text-[11px] font-semibold ${
                                    candConsent === 'withdrawn'
                                      ? 'text-rose-700'
                                      : candConsent === 'pending'
                                        ? 'text-amber-700'
                                        : 'text-emerald-700'
                                  }`}
                                >
                                  {candConsent === 'withdrawn'
                                    ? 'Consent Withdrawn'
                                    : candConsent === 'pending'
                                      ? 'Consent Pending'
                                      : 'Consent Granted'}
                                </span>
                              </div>
                              <p className="text-[11px] text-slate-600 tabular-nums">
                                Policy limit: {candRetentionDays} days ·{' '}
                                {isExpired
                                  ? `Expired (${expiryIso.slice(0, 10)}) — eligible for purge`
                                  : `Auto-expires ${expiryIso.slice(0, 10)} (${daysLeft} days left)`}
                                {activeCandidate.consent_scope?.talentPoolRetention
                                  ? ' · Future role matching permitted'
                                  : ' · Active application only'}
                              </p>
                            </div>

                            {canManageCandidates && (
                              <div className="flex flex-wrap items-center gap-2 shrink-0">
                                {onUpdateCandidateConsent && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      onUpdateCandidateConsent(
                                        activeCandidate.candidate_id,
                                        candConsent === 'withdrawn' ? 'granted' : 'withdrawn'
                                      )
                                    }
                                    className={`px-3 py-1.5 rounded-lg border text-xs font-medium cursor-pointer transition-colors ${
                                      candConsent === 'withdrawn'
                                        ? 'bg-white border-emerald-200 text-emerald-700 hover:bg-emerald-50'
                                        : 'bg-white border-amber-200 text-amber-800 hover:bg-amber-50'
                                    }`}
                                  >
                                    {candConsent === 'withdrawn'
                                      ? 'Restore Consent'
                                      : 'Mark Consent Withdrawn'}
                                  </button>
                                )}

                                {onDeleteCandidates && !isConfirmingThisDelete && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setConfirmDeleteCandidateId(activeCandidate.candidate_id)
                                    }
                                    className="px-3 py-1.5 bg-white hover:bg-rose-50 border border-rose-200 text-rose-700 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                    <span>Delete Candidate Data</span>
                                  </button>
                                )}
                              </div>
                            )}
                          </div>

                          {canManageCandidates && onDeleteCandidates && isConfirmingThisDelete && (
                            <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg flex flex-wrap items-center justify-between gap-2 text-xs text-rose-950">
                              <span>
                                Permanently delete <strong>{activeCandidate.name}</strong>, resume
                                data, evaluation reports, and scheduled interviews?
                              </span>
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteCandidateId(null)}
                                  className="px-2.5 py-1 bg-white border border-rose-200 rounded-md font-medium text-slate-700 cursor-pointer"
                                >
                                  Cancel
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    onDeleteCandidates([activeCandidate.candidate_id]);
                                    setConfirmDeleteCandidateId(null);
                                  }}
                                  className="px-3 py-1 bg-rose-600 hover:bg-rose-700 text-white rounded-md font-semibold cursor-pointer"
                                >
                                  Confirm Permanent Delete
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })()}
                  </>
                )}

                {selectedDetailTab === 'rounds' && (
                  <div className="space-y-4">
                    {/* Interview Feedback Reports */}
                    <div className="p-4 bg-slate-50/70 border border-slate-200 rounded-lg space-y-3">
                      <div className="flex items-center justify-between">
                        <h4 className="font-semibold text-slate-900 flex items-center gap-1.5">
                          <ClipboardCheck className="w-4 h-4 text-[#6743ee]" />
                          Standardized Interview Evaluations
                        </h4>
                        <button
                          type="button"
                          onClick={() => handleOpenFeedbackModal(activeCandidate)}
                          className="px-3 py-1.5 bg-[#6743ee] hover:bg-[#5637d2] text-white font-semibold rounded-lg cursor-pointer"
                        >
                          + Log Interview Feedback
                        </button>
                      </div>

                      {activeCandidate.interview_feedback_reports &&
                      activeCandidate.interview_feedback_reports.length > 0 ? (
                        <div className="space-y-3">
                          {activeCandidate.interview_feedback_reports.map((rep) => (
                            <div
                              key={rep.id}
                              className="p-4 bg-white border border-slate-200 rounded-xl space-y-2.5"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="font-semibold text-slate-900">
                                  {rep.roundName} — {rep.overallRecommendation}
                                </span>
                                <span className="text-slate-500 tabular-nums text-xs">
                                  Score: {rep.conclusion?.compositeScore ?? rep.evaluationReport?.compositeScore ?? 85}/100
                                </span>
                              </div>

                              {rep.conclusion ? (
                                <div className="p-3 bg-purple-50/60 border border-purple-200/80 rounded-lg space-y-1.5 text-xs">
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="font-bold text-[#6743ee]">
                                      Interview Conclusion: {rep.conclusion.headlineVerdict}
                                    </span>
                                    <span className="text-[10px] text-slate-500">
                                      {rep.conclusion.engine}
                                    </span>
                                  </div>
                                  <p className="text-slate-700 leading-relaxed">
                                    {rep.conclusion.finalConclusion}
                                  </p>
                                  {rep.conclusion.recommendedNextSteps.length > 0 && (
                                    <div className="text-[11px] text-slate-700 pt-1 border-t border-purple-100">
                                      <strong className="text-slate-900">Next Steps:</strong>{' '}
                                      {rep.conclusion.recommendedNextSteps.join(' • ')}
                                    </div>
                                  )}
                                  {rep.conclusion.agentDebriefs && rep.conclusion.agentDebriefs.length > 0 && (
                                    <div className="grid grid-cols-1 md:grid-cols-3 gap-2 pt-1.5 border-t border-purple-100">
                                      {rep.conclusion.agentDebriefs.map((ag, aIdx) => (
                                        <div key={aIdx} className="p-2 bg-white border border-purple-100 rounded-lg text-[11px] space-y-0.5">
                                          <div className="font-bold text-slate-900 flex items-center justify-between gap-1">
                                            <span>{ag.agentName}</span>
                                            <span className="text-[#6743ee]">{ag.vote} ({ag.score}%)</span>
                                          </div>
                                          <p className="text-slate-600 line-clamp-2">{ag.keyObservation}</p>
                                        </div>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              ) : (
                                rep.evaluationReport?.executiveSummary && (
                                  <p className="text-slate-600 text-xs">
                                    {rep.evaluationReport.executiveSummary}
                                  </p>
                                )
                              )}

                              {rep.auto_notes && rep.auto_notes.length > 0 && (
                                <div className="space-y-1.5 pt-1">
                                  <span className="text-[11px] font-bold text-slate-700 block">
                                    Auto-Captured Interview Notes ({rep.auto_notes.length})
                                  </span>
                                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                                    {rep.auto_notes.map((n, nIdx) => (
                                      <div
                                        key={n.id || nIdx}
                                        className="p-2.5 bg-slate-50 border border-slate-200/80 rounded-lg text-[11px] space-y-1"
                                      >
                                        <div className="flex items-center justify-between font-semibold text-slate-800">
                                          <span>
                                            Q{nIdx + 1}: {n.questionCategory}
                                          </span>
                                          <span className="text-[#6743ee]">{n.scoreOutOf10}/10</span>
                                        </div>
                                        <p className="text-slate-600 line-clamp-2">
                                          {n.keyPointsCaptured[0] || n.candidateSummary}
                                        </p>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="text-slate-500">
                          No interview feedback logged yet for {activeCandidate.name}. Click &ldquo;+ Log
                          Interview Feedback&rdquo; to generate a standardized evaluation report.
                        </p>
                      )}
                    </div>

                    {/* Coding Challenge Round */}
                    <div className="p-4 bg-white border border-slate-200 rounded-lg space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-slate-900 flex items-center gap-1.5">
                          <FileCode className="w-4 h-4 text-slate-500" />
                          Adaptive Coding Challenge
                        </span>
                        {!activeCandidate.rounds?.coding?.challenge && (
                          <button
                            type="button"
                            onClick={() => handleGenerateCoding(activeCandidate.candidate_id)}
                            className="px-3 py-1 bg-[#6743ee] hover:bg-[#5637d2] text-white font-semibold rounded-lg cursor-pointer"
                          >
                            Generate Coding Task
                          </button>
                        )}
                      </div>

                      {activeCandidate.rounds?.coding?.challenge && (
                        <div className="space-y-2.5">
                          <div>
                            <div className="font-semibold text-slate-900">
                              {activeCandidate.rounds.coding.challenge.title}
                            </div>
                            <p className="text-slate-600 mt-0.5">
                              {activeCandidate.rounds.coding.challenge.prompt}
                            </p>
                          </div>
                          <textarea
                            value={activeCandidate.rounds?.coding?.candidate_submission || ''}
                            onChange={(e) => {
                              const val = e.target.value;
                              setCandidates((prev) =>
                                prev.map((c) =>
                                  c.candidate_id === activeCandidate.candidate_id
                                    ? {
                                        ...c,
                                        rounds: {
                                          ...(c.rounds || {}),
                                          coding: {
                                            ...(c.rounds?.coding || {}),
                                            candidate_submission: val,
                                          },
                                        },
                                      }
                                    : c
                                )
                              );
                            }}
                            rows={4}
                            className="w-full font-mono text-xs p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-slate-800"
                          />
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleEvaluateCoding(activeCandidate.candidate_id)}
                              className="px-3 py-1.5 bg-[#6743ee] hover:bg-[#5637d2] text-white font-semibold rounded-lg cursor-pointer"
                            >
                              Evaluate Submission
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                handleRoundDecision(activeCandidate.candidate_id, 'coding', 'pass')
                              }
                              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-lg cursor-pointer"
                            >
                              Pass Coding Round
                            </button>
                          </div>
                          {activeCandidate.rounds?.coding?.evaluation && (
                            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-1 text-slate-700">
                              <div className="font-semibold text-slate-900 tabular-nums">
                                Evaluation Score: {activeCandidate.rounds.coding.evaluation.score}/100
                              </div>
                              <p>{activeCandidate.rounds.coding.evaluation.correctness}</p>
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Technical Q&A Round */}
                    <div className="p-4 bg-white border border-slate-200 rounded-lg space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-slate-900">
                          Technical Interview Questions
                        </span>
                        {!activeCandidate.rounds?.technical?.questions && (
                          <button
                            type="button"
                            onClick={() =>
                              handleGenerateTechnicalQuestions(activeCandidate.candidate_id)
                            }
                            className="px-3 py-1 bg-[#6743ee] hover:bg-[#5637d2] text-white font-semibold rounded-lg cursor-pointer"
                          >
                            Generate Questions
                          </button>
                        )}
                      </div>

                      {activeCandidate.rounds?.technical?.questions && (
                        <div className="space-y-3">
                          {activeCandidate.rounds.technical.questions.map((q, idx) => (
                            <div key={idx} className="space-y-1">
                              <div className="font-medium text-slate-800">
                                Q{idx + 1}: {q}
                              </div>
                              <textarea
                                value={activeCandidate.rounds?.technical?.answers?.[idx] || ''}
                                onChange={(e) => {
                                  const newAns = [
                                    ...(activeCandidate.rounds?.technical?.answers || []),
                                  ];
                                  newAns[idx] = e.target.value;
                                  setCandidates((prev) =>
                                    prev.map((c) =>
                                      c.candidate_id === activeCandidate.candidate_id
                                        ? {
                                            ...c,
                                            rounds: {
                                              ...(c.rounds || {}),
                                              technical: {
                                                ...(c.rounds?.technical || {}),
                                                answers: newAns,
                                              },
                                            },
                                          }
                                        : c
                                    )
                                  );
                                }}
                                rows={2}
                                placeholder="Record candidate response..."
                                className="w-full p-2 bg-slate-50 border border-slate-200 rounded-lg text-slate-800"
                              />
                            </div>
                          ))}
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleEvaluateTechnical(activeCandidate.candidate_id)}
                              className="px-3 py-1.5 bg-[#6743ee] hover:bg-[#5637d2] text-white font-semibold rounded-lg cursor-pointer"
                            >
                              Evaluate Responses
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                handleRoundDecision(
                                  activeCandidate.candidate_id,
                                  'technical',
                                  'pass'
                                )
                              }
                              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-lg cursor-pointer"
                            >
                              Pass Technical Round
                            </button>
                          </div>
                          {activeCandidate.rounds?.technical?.evaluation && (
                            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-slate-700">
                              {activeCandidate.rounds.technical.evaluation.evidence}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {selectedDetailTab === 'resume' && (() => {
                  const versions = activeCandidate.resume_versions || [];
                  const evidenceClaims =
                    activeCandidate.evidence_claims && activeCandidate.evidence_claims.length > 0
                      ? activeCandidate.evidence_claims
                      : extractResumeEvidenceClaims(
                          activeCandidate.resume_text || activeCandidate.resume_profile || ''
                        );
                  return (
                  <div className="space-y-4">
                    {/* Uploaded / Parsed Resume Text Viewer */}
                    <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <h4 className="font-semibold text-slate-900 flex items-center gap-1.5">
                          <FileText className="w-4 h-4 text-[#0D7A5F]" />
                          <span>Resume Document Content</span>
                        </h4>
                        <span className="text-[11px] font-mono tabular-nums text-slate-500">
                          {activeCandidate.document_validation?.resume?.label || 'Resume Profile'} · v{Math.max(1, versions.length)}
                        </span>
                      </div>
                      <pre className="whitespace-pre-wrap font-sans text-xs text-slate-700 bg-white p-3.5 border border-slate-200 rounded-lg max-h-72 overflow-y-auto leading-relaxed">
                        {activeCandidate.resume_text || activeCandidate.resume_profile}
                      </pre>
                    </div>

                    {/* Extracted Evidence Spans & Line Citations */}
                    <div className="p-4 bg-white border border-slate-200 rounded-lg space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <h4 className="font-semibold text-slate-900 text-xs">
                          Extracted Resume Evidence &amp; Line Citations ({evidenceClaims.length})
                        </h4>
                        <span className="text-[11px] text-slate-500 font-mono tabular-nums">
                          Verbatim Grounding
                        </span>
                      </div>
                      {evidenceClaims.length === 0 ? (
                        <p className="text-xs text-slate-500">
                          No structured skill or experience claims detected in resume text.
                        </p>
                      ) : (
                        <div className="divide-y divide-slate-100 border border-slate-100 rounded-md max-h-56 overflow-y-auto">
                          {evidenceClaims.slice(0, 14).map((claim) => (
                            <div key={claim.claimId} className="px-3 py-2 text-xs flex flex-col gap-0.5">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-semibold text-slate-800">
                                  {claim.canonicalValue}
                                </span>
                                <span className="text-[11px] font-mono tabular-nums text-slate-500">
                                  L{claim.lineNumber} · {claim.section} · {Math.round(claim.confidence * 100)}%
                                </span>
                              </div>
                              <p className="text-slate-600 line-clamp-2">&ldquo;{claim.quote}&rdquo;</p>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Resume Version History */}
                    <div className="p-4 bg-white border border-slate-200 rounded-lg space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <h4 className="font-semibold text-slate-900 text-xs">
                          Resume Version History ({Math.max(1, versions.length)})
                        </h4>
                        <span className="text-[11px] text-slate-500">
                          Deduplication preserves prior assessments
                        </span>
                      </div>
                      {versions.length === 0 ? (
                        <div className="text-xs text-slate-600 flex items-center justify-between py-1">
                          <span>v1 · Baseline profile snapshot</span>
                          <span className="font-mono tabular-nums text-slate-500">
                            {activeCandidate.overall_score}% score
                          </span>
                        </div>
                      ) : (
                        <div className="divide-y divide-slate-100 border border-slate-100 rounded-md">
                          {[...versions].reverse().map((ver) => (
                            <div key={`${ver.version}-${ver.sha256}`} className="px-3 py-2 text-xs space-y-1">
                              <div className="flex items-center justify-between gap-2 flex-wrap">
                                <span className="font-semibold text-slate-900 font-mono tabular-nums">
                                  v{ver.version} · {ver.fileName || 'resume.txt'}
                                </span>
                                <span className="text-[11px] text-slate-500 font-mono tabular-nums">
                                  {ver.sourceChannel} · {ver.overallScore}% · #{ver.sha256.slice(0, 8)}
                                </span>
                              </div>
                              <div className="text-[11px] text-slate-600 flex flex-wrap items-center gap-2">
                                <span>Uploaded by {ver.uploadedBy}</span>
                                <span aria-hidden="true">·</span>
                                <span>{new Date(ver.uploadedAt).toLocaleDateString()}</span>
                                {ver.addedSkills.length > 0 && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span className="text-[#0D7A5F]">
                                      +{ver.addedSkills.slice(0, 4).join(', ')}
                                    </span>
                                  </>
                                )}
                                {ver.removedSkills.length > 0 && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span className="text-rose-700">
                                      -{ver.removedSkills.slice(0, 3).join(', ')}
                                    </span>
                                  </>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Custom Labels / Tags Manager */}
                    <div className="p-4 bg-white border border-slate-200 rounded-lg space-y-2.5">
                      <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                        <Tag className="w-3.5 h-3.5 text-[#6743ee]" />
                        <span>Candidate Labels</span>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {(activeCandidate.custom_tags || []).map((tag) => (
                          <span
                            key={tag}
                            className="inline-flex items-center gap-1 px-2 py-0.5 bg-purple-50 text-[#6743ee] rounded text-xs font-medium"
                          >
                            {tag}
                            <button
                              type="button"
                              onClick={() =>
                                handleRemoveCustomTag(activeCandidate.candidate_id, tag)
                              }
                              className="hover:text-rose-600"
                              aria-label={`Remove label ${tag}`}
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </span>
                        ))}
                        {PRESET_CUSTOM_TAGS.filter(
                          (preset) => !(activeCandidate.custom_tags || []).includes(preset)
                        ).map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() =>
                              handleAddCustomTag(activeCandidate.candidate_id, preset)
                            }
                            className="px-2 py-0.5 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded text-xs cursor-pointer"
                          >
                            + {preset}
                          </button>
                        ))}
                      </div>

                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          handleAddCustomTag(activeCandidate.candidate_id, newTagInput);
                        }}
                        className="flex items-center gap-2 pt-1 max-w-xs"
                      >
                        <input
                          type="text"
                          value={newTagInput}
                          onChange={(e) => setNewTagInput(e.target.value)}
                          placeholder="Custom label..."
                          className="flex-1 px-2.5 py-1 bg-slate-50 border border-slate-200 rounded-md text-xs"
                        />
                        <button
                          type="submit"
                          className="px-2.5 py-1 bg-slate-900 text-white rounded-md text-xs font-medium cursor-pointer"
                        >
                          Add
                        </button>
                      </form>
                    </div>

                    <CandidatePrivateNotes
                      candidate={activeCandidate}
                      onSaveNotes={handleSaveCandidateNotes}
                      auditHistory={events}
                    />

                    <div className="p-4 bg-white border border-slate-200 rounded-lg">
                      <h4 className="font-semibold text-slate-900 mb-2">Verification Checks</h4>
                      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                        {Object.entries(activeCandidate.verification_checks).map(
                          ([check, status]) => (
                            <div
                              key={check}
                              className="p-2 bg-slate-50 border border-slate-200 rounded-md"
                            >
                              <div className="capitalize text-slate-500">{check}</div>
                              <div
                                className={`font-semibold capitalize mt-0.5 ${
                                  status === 'verified' ? 'text-emerald-700' : 'text-amber-700'
                                }`}
                              >
                                {status.replace('_', ' ')}
                              </div>
                            </div>
                          )
                        )}
                      </div>
                    </div>
                  </div>
                  );
                })()}
              </div>
            </section>
          )}

          {/* 3. Candidate Score Distribution & Trajectory Line Chart */}
          <CandidateScoreTrajectorySection
            candidates={candidates}
            cutoffScore={cutoffScore}
            brief={brief}
            onInspectCandidate={(id) => focusSelectedCandidateDetails(id)}
            onQuickUploadClick={() => openResumeIntakeSection('single')}
          />

          {/* 4. Team Skills Gap Analysis */}
          <TeamSkillsGapAnalysis
            candidates={candidates}
            brief={brief}
            cutoffScore={cutoffScore}
            onInspectCandidate={(id) => focusSelectedCandidateDetails(id)}
            onFilterBySkill={(skill) => {
              setSelectedSkillTag((prev) => (prev === skill ? null : skill));
              setStatusFilter('all');
              setPipelineViewMode('list');
            }}
            onOpenResumeIntake={() => openResumeIntakeSection('bulk')}
          />
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 2: UPLOAD / PASTE RESUME (BULK + SINGLE)                      */}
      {/* ================================================================= */}
      {workspaceSection === 'intake' && (
        <div
          id="resume-intake-section"
          className="bg-white border border-slate-200 rounded-xl p-6 space-y-6 scroll-mt-4"
        >
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-4 border-b border-slate-200">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Upload &amp; Screen Candidate Resumes
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Batch-upload up to 30 resumes or a ZIP archive to rank a shortlist, or screen a single resume individually.
              </p>
            </div>
            <div className="flex items-center gap-2.5 shrink-0 flex-wrap">
              <div
                role="group"
                aria-label="Resume upload mode"
                className="inline-flex bg-slate-100 p-0.5 rounded-lg border border-slate-200"
              >
                <button
                  type="button"
                  onClick={() => setIntakeMode('bulk')}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    intakeMode === 'bulk'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <ListOrdered className="w-3.5 h-3.5 text-[#6743ee]" />
                  <span>Bulk Upload &amp; Shortlist</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIntakeMode('single')}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    intakeMode === 'single'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <FileText className="w-3.5 h-3.5 text-slate-500" />
                  <span>Single Resume / Paste</span>
                </button>
              </div>

              {intakeMode === 'single' && (
                <>
                  <input
                    ref={singleQuickResumeInputRef}
                    type="file"
                    accept=".pdf,.txt,.md,.docx,.doc,.rtf"
                    onChange={handleQuickUploadResume}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={isReadingResumeFile}
                    onClick={() => singleQuickResumeInputRef.current?.click()}
                    className="px-3.5 py-1.5 bg-[#6743ee] hover:bg-[#5637d2] text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>
                      {isReadingResumeFile ? 'Extracting...' : 'Quick Upload & View Details'}
                    </span>
                  </button>
                  {(resumeTextInput || candidateNameInput || candidateEmailInput) && (
                    <button
                      type="button"
                      onClick={handleClearScreeningForm}
                      className="px-2.5 py-1.5 text-slate-500 hover:text-slate-800 text-xs font-medium flex items-center gap-1 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Clear
                    </button>
                  )}
                </>
              )}
            </div>
          </div>

          {intakeMode === 'bulk' ? (
            <BulkResumeShortlistPanel
              mode="intake"
              brief={brief}
              candidates={visibleRoleCandidates}
              cutoffScore={cutoffScore}
              retentionDays={retentionDays}
              canManageCandidates={canManageCandidates}
              canScheduleInterviews={canScheduleInterviews}
              remainingScreeningsQuota={screeningsQuota.remaining}
              remainingCandidatesQuota={candidatesQuota.remaining}
              onOpenBilling={onOpenCompanyAccounts}
              batchCandidateIds={lastBulkBatchIds}
              onBatchProcessed={handleBulkBatchProcessed}
              onInspectCandidate={(id) => focusSelectedCandidateDetails(id)}
              onOpenScheduler={handleOpenScheduler}
              onAdvanceShortlisted={(ids) => handleBulkStageChange('Technical', ids)}
              onComparePair={(idA, idB) => handleLaunchCompare(idA, idB)}
              onOpenFullPipeline={() => {
                setWorkspaceSection('pipeline');
                setPipelineViewMode('list');
              }}
              onSwitchToPaste={() => openResumeIntakeSection('single')}
            />
          ) : (
            <div className="space-y-6">

          {/* Quick-Load Sample Profiles */}
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-slate-700">
              Quick-Load Sample Resume
            </label>
            <div className="flex flex-wrap gap-2">
              {SAMPLE_RESUME_PRESETS.map((preset) => {
                const isSelected = selectedPresetId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleSelectSamplePreset(preset)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[#6743ee] text-white border-[#6743ee]'
                        : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
                    }`}
                  >
                    {preset.name} ({preset.title})
                  </button>
                );
              })}
            </div>
          </div>

          {/* Resume Upload & Text Area */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-semibold text-slate-700">
                Resume File or Text *{' '}
                {uploadedFileName && (
                  <span className="text-[#6743ee] font-normal ml-1">({uploadedFileName})</span>
                )}
              </label>
              <div className="flex flex-wrap items-center gap-3">
                <input
                  ref={singleFormFileInputRef}
                  type="file"
                  accept=".pdf,.txt,.md,.docx,.doc,.rtf"
                  onChange={handleFileUpload}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={isReadingResumeFile}
                  onClick={() => singleFormFileInputRef.current?.click()}
                  className="text-xs font-medium text-[#6743ee] hover:underline cursor-pointer flex items-center gap-1 disabled:opacity-60"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>{isReadingResumeFile ? 'Reading...' : 'Load file into form (.pdf, .docx, .txt)'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handlePasteResumeFromClipboard()}
                  className="text-xs font-medium text-slate-700 hover:text-[#6743ee] hover:underline cursor-pointer"
                >
                  Paste from clipboard
                </button>
                <button
                  type="button"
                  onClick={handleAutoExtractFromResume}
                  className="text-xs font-semibold text-[#6743ee] hover:underline cursor-pointer"
                >
                  Auto-fill fields
                </button>
              </div>
            </div>
            <textarea
              ref={resumeTextareaRef}
              value={resumeTextInput}
              onChange={(e) => handleResumeTextChange(e.target.value)}
              rows={7}
              placeholder="Paste candidate resume text here or upload a file above..."
              className="w-full p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-800 focus:outline-none focus:border-[#6743ee]"
            />
            {uploadErrorMessage && (
              <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-800 flex items-start justify-between gap-2">
                <span className="flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <span>{uploadErrorMessage}</span>
                </span>
                <button
                  type="button"
                  onClick={() => setUploadErrorMessage(null)}
                  className="text-rose-600 hover:text-rose-900 font-semibold shrink-0 cursor-pointer"
                >
                  Dismiss
                </button>
              </div>
            )}
            {autoFillNotification && (
              <p className="text-xs text-emerald-700 flex items-center gap-1.5">
                <Check className="w-3.5 h-3.5" />
                {autoFillNotification}
              </p>
            )}
          </div>

          {/* Live Extracted Profile & Skill Match Preview */}
          {(() => {
            const requiredSkillsList = brief
              ? brief.requirements.split(/[\n,;]+/).map((s) => s.trim()).filter(Boolean)
              : [];
            const displayParsed =
              lastParsedData ||
              (resumeTextInput.trim().length > 20
                ? parseResumeText(resumeTextInput, requiredSkillsList, uploadedFileName || undefined)
                : null);

            if (!displayParsed) return null;

            const previewAts = computeResumeATSScore({
              resumeText: resumeTextInput,
              requiredSkills: requiredSkillsList,
              jdText: brief?.jd,
              email: candidateEmailInput || displayParsed.candidateEmail,
              phone: candidatePhoneInput || displayParsed.candidatePhone,
              extractedSkills: displayParsed.extractedSkills,
            });
            const previewAtsColors = getAtsBadgeColors(previewAts.overall_ats_score);

            return (
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg text-xs space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-semibold text-slate-900">
                    Extracted Candidate: {candidateNameInput || displayParsed.candidateName || 'Not detected'}
                    {(displayParsed.detectedTitle || displayParsed.location) && (
                      <span className="font-normal text-slate-600 ml-2">
                        {[displayParsed.detectedTitle, displayParsed.detectedExperienceYears, displayParsed.location]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`px-2 py-0.5 rounded-md font-bold border tabular-nums ${previewAtsColors.badge}`}
                    >
                      ATS Score: {previewAts.overall_ats_score}% ({previewAts.tier})
                    </span>
                    <span className="font-medium text-[#6743ee]">
                      {displayParsed.extractedSkills.length} resume skills · {displayParsed.matchedSkills.length}/{requiredSkillsList.length} brief match ({displayParsed.matchRatePercent}%)
                    </span>
                  </div>
                </div>
                {displayParsed.summaryText && (
                  <p className="text-slate-600 line-clamp-2">{displayParsed.summaryText}</p>
                )}
                {displayParsed.extractedSkills.length > 0 && (
                  <div className="text-slate-600">
                    <strong className="text-slate-800">Resume Skills:</strong>{' '}
                    {displayParsed.extractedSkills.slice(0, 12).join(', ')}
                  </div>
                )}
              </div>
            );
          })()}

          {/* Candidate Details Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
              <input
                type="text"
                value={candidateNameInput}
                onChange={(e) => setCandidateNameInput(e.target.value)}
                placeholder="e.g. Jordan Lee"
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Email</label>
              <input
                type="email"
                value={candidateEmailInput}
                onChange={(e) => setCandidateEmailInput(e.target.value)}
                placeholder="jordan.lee@example.com"
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Phone</label>
              <input
                type="text"
                value={candidatePhoneInput}
                onChange={(e) => setCandidatePhoneInput(e.target.value)}
                placeholder="+1-555-010-2030"
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">LinkedIn URL</label>
              <input
                type="url"
                value={linkedinUrl}
                onChange={(e) => setLinkedinUrl(e.target.value)}
                placeholder="https://linkedin.com/in/..."
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">GitHub URL</label>
              <input
                type="url"
                value={githubUrl}
                onChange={(e) => setGithubUrl(e.target.value)}
                placeholder="https://github.com/..."
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Work Highlights</label>
              <input
                type="text"
                value={workHighlights}
                onChange={(e) => setWorkHighlights(e.target.value)}
                placeholder="Key project or impact metric..."
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs"
              />
            </div>
          </div>

          <div className="space-y-2 pt-1 text-xs text-slate-600">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={processingConsent}
                onChange={(e) => setProcessingConsent(e.target.checked)}
              />
              <span>Candidate consented to automated evaluation against the role rubric.</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={memoryConsent}
                onChange={(e) => setMemoryConsent(e.target.checked)}
              />
              <span>
                Retain evaluation history for future role matching (auto-expires after {retentionDays}{' '}
                days unless deleted earlier).
              </span>
            </label>
          </div>

          <div className="pt-2 space-y-2">
            {uploadErrorMessage && (
              <p className="text-xs text-rose-700 font-medium">{uploadErrorMessage}</p>
            )}
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => handleScreenResume(false)}
                disabled={!resumeTextInput.trim() || !processingConsent}
                className="px-5 py-2.5 bg-[#6743ee] hover:bg-[#5637d2] text-white text-xs font-semibold rounded-lg disabled:opacity-50 cursor-pointer"
              >
                Screen &amp; View Candidate Details
              </button>
              <button
                type="button"
                onClick={() => handleScreenResume(true)}
                disabled={!resumeTextInput.trim() || !processingConsent}
                className="px-5 py-2.5 bg-[#2d8cff] hover:bg-[#1a7ae8] text-white text-xs font-semibold rounded-lg disabled:opacity-50 flex items-center gap-1.5 cursor-pointer shadow-2xs"
              >
                <Calendar className="w-3.5 h-3.5" />
                <span>Screen &amp; Schedule Zoom Interview</span>
              </button>
              {(!resumeTextInput.trim() || !processingConsent) && (
                <span className="text-[11px] text-slate-500">
                  {!processingConsent
                    ? 'Confirm evaluation consent above to continue.'
                    : 'Paste or upload resume text above to enable screening.'}
                </span>
              )}
            </div>
          </div>
          </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 3: JOB BRIEF & JD                                             */}
      {/* ================================================================= */}
      {workspaceSection === 'brief' && (
        <div className="space-y-6">
          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <div className="flex items-center gap-2">
                <Briefcase className="w-4 h-4 text-[#6743ee]" />
                <h2 className="text-base font-semibold text-slate-900">Hiring Brief & Requirements</h2>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {Object.keys(ROLE_REQUIREMENTS).map((role) => (
                  <button
                    key={role}
                    type="button"
                    onClick={() => handleRolePresetChange(role)}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer ${
                      selectedRolePreset === role
                        ? 'bg-[#6743ee] text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {role}
                  </button>
                ))}
              </div>
            </div>

            <form onSubmit={handleGenerateJd} className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Company</label>
                  <input
                    type="text"
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Job Title *</label>
                  <input
                    type="text"
                    value={jobTitle}
                    onChange={(e) => setJobTitle(e.target.value)}
                    required
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Location</label>
                  <input
                    type="text"
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Headcount</label>
                  <input
                    type="number"
                    min="1"
                    value={headcount}
                    onChange={(e) => setHeadcount(Number(e.target.value))}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Salary Budget
                  </label>
                  <input
                    type="text"
                    value={salaryBudget}
                    onChange={(e) => setSalaryBudget(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Timeline</label>
                  <input
                    type="text"
                    value={timeline}
                    onChange={(e) => setTimeline(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Required Competencies (comma separated — used in Team Skills Gap Analysis) *
                </label>
                <textarea
                  value={requirementsText}
                  onChange={(e) => setRequirementsText(e.target.value)}
                  rows={2}
                  required
                  className="w-full p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs"
                />
              </div>

              {!canEditBrief && (
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-600">
                  Viewing Job Brief in read-only mode ({ROLE_DISPLAY_META[userRole].label} role). Only Recruiters and Admins can modify job requirements or approve job descriptions.
                </div>
              )}

              {canEditBrief && (
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="submit"
                    className="px-4 py-2 bg-[#6743ee] hover:bg-[#5637d2] text-white text-xs font-semibold rounded-lg cursor-pointer"
                  >
                    Update Brief &amp; Regenerate JD
                  </button>
                  {onOpenProblemBank && (
                    <button
                      type="button"
                      onClick={onOpenProblemBank}
                      className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer"
                    >
                      <Code2 className="w-3.5 h-3.5 text-indigo-300" />
                      <span>Problem Bank ({problemBankCount})</span>
                    </button>
                  )}
                </div>
              )}
              {!canEditBrief && onOpenProblemBank && (
                <div>
                  <button
                    type="button"
                    onClick={onOpenProblemBank}
                    className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer"
                  >
                    <Code2 className="w-3.5 h-3.5 text-indigo-300" />
                    <span>View Problem Bank ({problemBankCount})</span>
                  </button>
                </div>
              )}
            </form>
          </section>

          {brief && (
            <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900">Job Description Draft</h3>
                {!isJdApproved ? (
                  <button
                    type="button"
                    onClick={handleApproveJd}
                    className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg cursor-pointer"
                  >
                    Approve JD
                  </button>
                ) : (
                  <span className="text-xs font-medium text-emerald-700 flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Approved
                  </span>
                )}
              </div>

              <textarea
                value={brief.jd}
                onChange={(e) => setBrief({ ...brief, jd: e.target.value })}
                rows={8}
                className="w-full p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs font-mono text-slate-800"
              />

              {brief.evaluation_rubric && (
                <div className="pt-2">
                  <div className="text-xs font-semibold text-slate-800 mb-2">
                    Evaluation Rubric Weights
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2.5">
                    {brief.evaluation_rubric.criteria.map((c, i) => (
                      <div key={i} className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg">
                        <div className="text-xs font-medium text-slate-800">{c.criterion}</div>
                        <div className="text-xs font-semibold text-[#6743ee] tabular-nums mt-0.5">
                          {c.weight_percent}%
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>
          )}

          <PublicApplyLinkPanel
            brief={brief}
            companyId={companyId}
            canManageLinks={canEditBrief}
            publishedJobs={publishedPublicJobs}
            inboundApplications={inboundPublicApps}
            isPublishing={isPublishingPublicJob}
            isSyncingApplications={isSyncingPublicApps}
            syncError={publicApplyError}
            onPublishJobLink={onPublishPublicJobLink || (async () => null)}
            onToggleJobActive={onTogglePublicJobActive || (async () => {})}
            onDeleteJobLink={onDeletePublicJobLink || (async () => {})}
            onSyncApplications={onSyncPublicApplications || (async () => 0)}
            onPreviewJobLink={onPreviewPublicJobLink || (() => {})}
            onInspectCandidate={(id) => focusSelectedCandidateDetails(id)}
          />
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 4: INTERVIEWS, OUTREACH DRAFTS & ACTIVITY LOG                 */}
      {/* ================================================================= */}
      {workspaceSection === 'activity' && (
        <div className="space-y-6">
          <ScheduledInterviewsSection
            scheduledInterviews={scheduledInterviews}
            onOpenScheduler={handleOpenScheduler}
            candidates={candidates}
            selectedCandidateId={activeCandidate?.candidate_id}
            onLaunchOnlineInterview={onLaunchOnlineInterview}
            onUpdateScheduledInterview={handleUpdateScheduledInterview}
            onCancelScheduledInterview={handleCancelScheduledInterview}
          />

          <OutreachQueueSection
            outreachQueue={outreachQueue}
            setOutreachQueue={setOutreachQueue}
            candidates={candidates}
            brief={brief}
            onInspectCandidate={(id) => focusSelectedCandidateDetails(id)}
            appendAudit={appendAudit}
          />

          <WorkforceGraph job={brief} candidates={candidates} />

          {events.length > 0 && (
            <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
              <div className="flex items-center justify-between pb-1">
                <h3 className="text-sm font-semibold text-slate-900">
                  Activity Log ({events.length})
                </h3>
                <button
                  type="button"
                  onClick={() => setShowExportModal(true)}
                  className="text-xs text-[#6743ee] hover:text-[#5233c7] hover:underline font-semibold flex items-center gap-1 cursor-pointer transition-colors"
                  title="Export audit events and candidate logs"
                >
                  <Download className="w-3 h-3" />
                  <span>Export Audit Trail</span>
                </button>
              </div>
              <div className="divide-y divide-slate-100 max-h-56 overflow-y-auto text-xs">
                {[...events].reverse().map((evt, idx) => (
                  <div key={idx} className="py-2 flex items-center justify-between gap-4">
                    <span className="text-slate-600">
                      <strong className="text-slate-900 font-medium">{evt.actor}</strong>: {evt.action}{' '}
                      <span className="text-slate-400">({evt.subject})</span>
                    </span>
                    <span className="text-[11px] text-slate-400 font-mono tabular-nums shrink-0">
                      {evt.timestamp}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* MODALS                                                            */}
      {/* ================================================================= */}
      {showCompareModal && compareCandA && compareCandB && (
        <CandidateComparisonModal
          candidateA={compareCandA}
          candidateB={compareCandB}
          allCandidates={candidates}
          onSelectCandidateA={(newA) => {
            setSelectedCompareIds([newA.candidate_id, compareCandB.candidate_id]);
          }}
          onSelectCandidateB={(newB) => {
            setSelectedCompareIds([compareCandA.candidate_id, newB.candidate_id]);
          }}
          onClose={() => setShowCompareModal(false)}
          cutoffScore={cutoffScore}
          brief={brief}
          onOpenPersonaModal={handleOpenPersona}
        />
      )}

      {showEmailModal && emailModalCandidate && (
        <EmailDraftModal
          isOpen={showEmailModal}
          onClose={() => setShowEmailModal(false)}
          candidate={emailModalCandidate}
          brief={brief}
          initialType={emailModalInitialType}
          onQueueDraft={handleQueueEmailDraft}
          onUpdateCandidateEmail={handleUpdateCandidateEmail}
        />
      )}

      {showPersonaModal && personaModalCandidate && (
        <CandidatePersonaModal
          isOpen={showPersonaModal}
          onClose={() => setShowPersonaModal(false)}
          candidate={personaModalCandidate}
          candidatesList={sortedCandidates}
          onSelectCandidate={handleOpenPersona}
          onRegeneratePersona={handleRegeneratePersona}
          isRegenerating={generatingPersonaId === personaModalCandidate.candidate_id}
        />
      )}

      {showSchedulerModal && schedulerCandidate && (
        <InterviewSchedulerModal
          isOpen={showSchedulerModal}
          onClose={() => setShowSchedulerModal(false)}
          candidate={schedulerCandidate}
          candidatesList={sortedCandidates}
          onSelectCandidate={(cand) => setSchedulerCandidate(cand)}
          brief={brief}
          onConfirmSchedule={handleConfirmScheduledInterview}
          onLaunchOnlineInterview={onLaunchOnlineInterview}
        />
      )}

      {showFeedbackModal && feedbackCandidate && (
        <InterviewFeedbackModal
          isOpen={showFeedbackModal}
          onClose={() => setShowFeedbackModal(false)}
          candidate={feedbackCandidate}
          brief={brief}
          onSaveFeedback={handleSaveFeedbackReport}
          onOpenEmailDraft={(cand) => handleOpenEmailDraftModal(cand)}
        />
      )}

      {showExportModal && (
        <ExportReportModal
          isOpen={showExportModal}
          onClose={() => setShowExportModal(false)}
          brief={brief}
          candidates={candidates}
          auditEvents={events}
          outreachQueue={outreachQueue}
          cutoffScore={cutoffScore}
          appendAudit={appendAudit}
        />
      )}

      {/* Direct Formal Offer Letter Composer Modal */}
      {offerModalCandidate && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Extend Offer Letter to ${offerModalCandidate.name}`}
          onClick={() => !isSubmittingOffer && setOfferModalCandidate(null)}
        >
          <div
            className="w-full max-w-2xl bg-white border border-slate-200 rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <FileText className="w-4 h-4 text-[#0D7A5F]" />
                  <span>Extend Formal Offer Letter</span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {offerModalCandidate.name} · {offerModalCandidate.email || 'No email on file'} ·{' '}
                  {offerModalCandidate.detected_title || offerModalCandidate.role}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOfferModalCandidate(null)}
                disabled={isSubmittingOffer}
                className="p-1 text-slate-400 hover:text-slate-700 rounded cursor-pointer"
                aria-label="Close offer letter dialog"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Compensation
                  </label>
                  <input
                    type="text"
                    value={offerCompensation}
                    onChange={(e) => {
                      const val = e.target.value;
                      setOfferCompensation(val);
                      if (!offerBodyEdited && offerModalCandidate) {
                        const tpl = buildOfferLetterTemplate(
                          offerModalCandidate,
                          val,
                          offerStartDate,
                          offerWorkLocation
                        );
                        setOfferSubject(tpl.subject);
                        setOfferBody(tpl.body);
                      }
                    }}
                    placeholder="$160,000 / year"
                    className="w-full px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-md text-slate-900 focus:outline-none focus:border-[#0D7A5F]"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Proposed Start Date
                  </label>
                  <input
                    type="date"
                    value={offerStartDate}
                    onChange={(e) => {
                      const val = e.target.value;
                      setOfferStartDate(val);
                      if (!offerBodyEdited && offerModalCandidate) {
                        const tpl = buildOfferLetterTemplate(
                          offerModalCandidate,
                          offerCompensation,
                          val,
                          offerWorkLocation
                        );
                        setOfferSubject(tpl.subject);
                        setOfferBody(tpl.body);
                      }
                    }}
                    className="w-full px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-md text-slate-900 focus:outline-none focus:border-[#0D7A5F]"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Location / Mode
                  </label>
                  <input
                    type="text"
                    value={offerWorkLocation}
                    onChange={(e) => {
                      const val = e.target.value;
                      setOfferWorkLocation(val);
                      if (!offerBodyEdited && offerModalCandidate) {
                        const tpl = buildOfferLetterTemplate(
                          offerModalCandidate,
                          offerCompensation,
                          offerStartDate,
                          val
                        );
                        setOfferSubject(tpl.subject);
                        setOfferBody(tpl.body);
                      }
                    }}
                    placeholder="Remote / Hybrid"
                    className="w-full px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-md text-slate-900 focus:outline-none focus:border-[#0D7A5F]"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Email Subject
                </label>
                <input
                  type="text"
                  value={offerSubject}
                  onChange={(e) => setOfferSubject(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-md text-slate-900 focus:outline-none focus:border-[#0D7A5F]"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-semibold text-slate-700">
                    Offer Letter Message
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      const tpl = buildOfferLetterTemplate(
                        offerModalCandidate,
                        offerCompensation,
                        offerStartDate,
                        offerWorkLocation
                      );
                      setOfferSubject(tpl.subject);
                      setOfferBody(tpl.body);
                      setOfferBodyEdited(false);
                    }}
                    className="text-[11px] font-semibold text-[#0D7A5F] hover:underline cursor-pointer"
                  >
                    Refresh Template
                  </button>
                </div>
                <textarea
                  rows={11}
                  value={offerBody}
                  onChange={(e) => {
                    setOfferBody(e.target.value);
                    setOfferBodyEdited(true);
                  }}
                  className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-md text-slate-900 leading-relaxed focus:outline-none focus:border-[#0D7A5F]"
                />
              </div>

              <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-md text-[11px] text-slate-600 flex items-center gap-2">
                <Mail className="w-3.5 h-3.5 text-[#0D7A5F] shrink-0" />
                <span>
                  {gmailAccessToken
                    ? `Gmail is connected — confirming will move ${offerModalCandidate.name} to Offer / Hired and send this offer letter directly.`
                    : `Confirming moves ${offerModalCandidate.name} to Offer / Hired and saves this formal offer letter in your Outreach Queue (connect Gmail to send directly).`}
                </span>
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setOfferModalCandidate(null)}
                disabled={isSubmittingOffer}
                className="px-3.5 py-2 bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 rounded-md text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmOfferLetter()}
                disabled={isSubmittingOffer || !offerBody.trim()}
                className="px-4 py-2 bg-[#0D7A5F] hover:bg-[#09624c] text-white rounded-md text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>
                  {isSubmittingOffer
                    ? 'Extending Offer...'
                    : gmailAccessToken
                      ? 'Send Offer Letter'
                      : 'Extend Offer & Save Draft'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
