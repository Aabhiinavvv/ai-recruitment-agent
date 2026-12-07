export type RoundType = 'coding' | 'technical' | 'hr';

export type HiringStage = 'Screening' | 'Technical' | 'Interview' | 'Offered' | 'Rejected';

export type CandidateDecisionStatus = 
  | 'Pending recruiter review'
  | 'Advanced by recruiter'
  | 'Not proceeding (recruiter decision)'
  | 'Hired by recruiter';

export interface DimensionScores {
  technical: number;
  experience: number;
  education: number;
  projects: number;
  domain: number;
  communication: number;
}

export interface ReviewFlag {
  category: string;
  evidence: string;
  action: string;
}

export interface DetailedWeakness {
  skill: string;
  score: number;
  details: string;
  suggestions: string[];
  example?: string;
}

export interface CodingChallenge {
  title: string;
  prompt: string;
  input_format: string;
  output_format: string;
  constraints: string;
  examples: string;
  starter_code: string;
}

export interface CodingEvaluation {
  score: number;
  correctness: string;
  approach: string;
  complexity: string;
  strengths: string[];
  improvement_areas: string[];
}

export interface RoundEvaluation {
  evidence: string;
  strengths: string[];
  follow_up_areas: string[];
  communication_observations?: string;
}

export interface CandidateCodingRoundState {
  challenge?: CodingChallenge;
  candidate_submission?: string;
  challenge_version?: number;
  evaluation?: CodingEvaluation;
  decision?: 'pass' | 'not_proceeding' | null;
  notes?: string;
}

export interface CandidateInterviewRoundState {
  questions?: string[];
  answers?: string[];
  evaluation?: RoundEvaluation;
  decision?: 'pass' | 'not_proceeding' | null;
  notes?: string;
}

export interface ProfileSource {
  source_type: string;
  source_ref: string;
  source_location: string;
  content: string;
}

export interface OnboardingTask {
  label: string;
  status: 'Pending' | 'In Progress' | 'Completed' | 'Blocked';
  notes?: string;
}

export interface Candidate {
  candidate_id: string;
  name: string;
  email: string;
  phone?: string;
  role: string;
  resume_text: string;
  resume_profile: string;
  overall_score: number;
  stage?: HiringStage;
  recruiter_decision?: 'advance' | 'reject' | 'hold';
  decision_status: CandidateDecisionStatus;
  recommendation?: 'Advance' | 'Hold' | 'Reject';
  safety_warnings: string[];
  review_flags: ReviewFlag[];
  review_note?: string;
  private_notes?: string;
  notes_updated_at?: string;
  dimension_scores: DimensionScores;
  dimension_evidence: Record<string, string>;
  skill_scores: Record<string, number>;
  strengths: string[];
  missing_skills: string[];
  detailed_weaknesses: DetailedWeakness[];
  digital_profile_sources: ProfileSource[];
  current_round: RoundType;
  rounds: {
    coding?: CandidateCodingRoundState;
    technical?: CandidateInterviewRoundState;
    hr?: CandidateInterviewRoundState;
  };
  verification_checks: Record<string, 'pending' | 'in_progress' | 'verified' | 'flagged'>;
  document_validation: Record<string, { label: string; status: 'pending' | 'submitted' | 'verified' | 'rejected' }>;
  onboarding?: {
    status: string;
    tasks: Record<string, OnboardingTask>;
  };
  memory_consent: boolean;
  memory_email?: string;
  organizational_memory?: {
    history: Array<{
      recorded_at: string;
      snapshot_json: string;
    }>;
  };
  location?: string;
  detected_title?: string;
  education_summary?: string;
  experience_years?: string;
  summary_excerpt?: string;
  work_highlights?: string[];
  extracted_skills?: string[];
  source_file_name?: string;
  persona?: CandidatePersona;
  ai_insights?: ResumeAIInsights;
  ats_score?: number;
  ats_analysis?: ResumeATSBreakdown;
  stage_dwell_times?: Partial<Record<HiringStage, number>>;
  interview_feedback_reports?: InterviewRoundFeedback[];
  custom_tags?: string[];
  processed_at?: string;
  consent_status?: 'granted' | 'pending' | 'withdrawn';
  consent_granted_at?: string;
  consent_scope?: {
    automatedEvaluation: boolean;
    recordingAndTranscript: boolean;
    talentPoolRetention: boolean;
  };
  retention_days?: number;
  retention_expires_at?: string;
}

export type ATSTier = 'Excellent' | 'Strong' | 'Moderate' | 'Needs Optimization';

export interface ResumeATSBreakdown {
  overall_ats_score: number;
  keyword_match_score: number;
  section_completeness_score: number;
  contact_info_score: number;
  quantified_impact_score: number;
  formatting_score: number;
  matched_keywords: string[];
  missing_keywords: string[];
  detected_sections: string[];
  passed_checks: string[];
  warnings: string[];
  tier: ATSTier;
}

export interface ResumePatternInsight {
  category: 'Trajectory' | 'Depth vs Breadth' | 'Ownership & Impact' | 'Specialization' | 'Consistency' | 'Leadership';
  pattern: string;
  insight: string;
  evidence: string;
  signal: 'positive' | 'neutral' | 'watch';
}

export interface ResumeProbeArea {
  concern: string;
  suggestedQuestion: string;
}

export interface ResumeAIInsights {
  tldrHeadline: string;
  briefSummary: string;
  careerPatterns: ResumePatternInsight[];
  keyInsights: string[];
  riskOrProbeAreas: ResumeProbeArea[];
  workStyleSignals: {
    seniorityCalibration: string;
    technicalDepthVsBreadth: string;
    impactOrientation: string;
  };
  engine: string;
  generatedAt: string;
}

export interface PersonaHighlight {
  title: string;
  metric?: string;
  category: 'Impact' | 'Architecture' | 'Leadership' | 'Execution';
  description: string;
}

export interface PersonaStrength {
  trait: string;
  evidence: string;
  businessImpact: string;
}

export interface PersonaGrowthArea {
  area: string;
  context: string;
  interviewProbe: string;
}

export interface CandidatePersona {
  candidateId: string;
  archetype: string;
  tagline: string;
  superpower: string;
  highlightReel: PersonaHighlight[];
  strengths: PersonaStrength[];
  growthAreas: PersonaGrowthArea[];
  workingStyle: {
    paceAndExecution: string;
    collaborationStyle: string;
    decisionMaking: string;
  };
  idealEnvironment: string;
  fitSignal: 'Immediate High-Impact Lead' | 'High-Ceiling Technical Generalist' | 'Specialized Domain Authority' | 'Rapid-Cycle Execution Specialist';
  generatedAt: string;
}

export interface JobRubricCriterion {
  criterion: string;
  weight_percent: number;
}

export interface EvaluationRubric {
  scoring_scale: string;
  criteria: JobRubricCriterion[];
  decision_boundary: string;
}

export interface HiringBrief {
  company_name: string;
  job_title: string;
  location: string;
  headcount: number;
  salary_budget: string;
  timeline: string;
  requirements: string;
  jd: string;
  status: 'Draft — recruiter review required' | 'Approved by recruiter — publishing integration required';
  evaluation_rubric?: EvaluationRubric;
}

export interface OutreachDraft {
  id: string;
  type: 'round' | 'rejection' | 'progress' | 'outreach' | 'follow_up_reminder';
  candidate_id: string;
  candidate_name: string;
  candidate_email: string;
  candidate_phone?: string;
  round_name?: RoundType;
  interview_format?: string;
  subject: string;
  body: string;
  call_script: string;
  availability: string;
  status: 'Draft — not sent or scheduled' | 'Recruiter approved — integration required; not sent or called' | 'Sent / Dispatched' | string;
  sent_at?: string;
  reminder_days?: number;
  response_status?: 'waiting' | 'responded';
  responded_at?: string;
  follow_up_sent_count?: number;
  last_follow_up_at?: string;
  notes?: string;
  gmail_message_id?: string;
  delivery_channel?: 'gmail' | 'queue';
}

export type EmailDraftType = 'progress' | 'rejection';
export type EmailDraftTone = 'warm' | 'professional' | 'constructive' | 'concise';

export interface FollowUpEmailOptions {
  candidate: Candidate;
  jobTitle: string;
  companyName: string;
  emailType: EmailDraftType;
  reasonCategory: string;
  specificFeedback?: string;
  tone?: EmailDraftTone;
  nextRoundName?: string;
  schedulingLink?: string;
  includeNextSteps?: boolean;
  includeTalentPoolNote?: boolean;
  recruiterNotes?: string;
}

export interface FollowUpEmailResult {
  subject: string;
  body: string;
  call_script: string;
  reasons_cited: string[];
  suggested_subjects: string[];
}

export interface AuditEvent {
  timestamp: string;
  actor: string;
  action: string;
  subject: string;
}

export interface InterviewHistoryItem {
  question: string;
  answer: string;
  result: {
    score: number;
    feedback: string;
    improvement?: string;
  };
  motion_alert: number | null;
  timestamp: number;
}

export interface InterviewerMember {
  id: string;
  name: string;
  role: string;
  email: string;
  avatarColor: string;
  timezone: string;
  workingHours: { start: string; end: string };
  busySlots: Array<{
    dayOffset: number; // 0 = today, 1 = tomorrow, etc.
    startTime: string; // "10:00"
    endTime: string; // "11:00"
    title: string;
  }>;
}

export type InterviewFormatType = 'video_meet' | 'video_zoom' | 'onsite' | 'phone';

export interface AISlotSuggestion {
  id: string;
  dateStr: string; // e.g. "2026-11-04"
  dayLabel: string; // e.g. "Wed, Nov 4"
  startTime: string; // e.g. "14:00"
  endTime: string; // e.g. "14:45"
  durationMinutes: number;
  matchScore: number; // 0-100
  recommendationTag: 'Optimal Team Focus' | 'Rapid Progression' | 'Zero Fatigue Slot' | 'Timezone Harmony';
  rationale: string;
  interviewerAvailability: Array<{
    interviewerId: string;
    interviewerName: string;
    isAvailable: boolean;
    bufferMinutes: number;
  }>;
}

export interface ScheduledInterview {
  id: string;
  candidateId: string;
  candidateName: string;
  candidateEmail: string;
  candidatePhone?: string;
  jobTitle: string;
  companyName: string;
  roundName: string;
  roundType: RoundType;
  durationMinutes: number;
  format: InterviewFormatType;
  meetingLink: string;
  zoomMeetingId?: string;
  zoomPasscode?: string;
  dateStr: string;
  startTime: string;
  endTime: string;
  timezone: string;
  panelInterviewerIds: string[];
  panelInterviewerNames: string[];
  calendarInviteSent: boolean;
  calendarInviteSentAt?: string;
  icsDownloadUrl?: string;
  googleCalendarUrl?: string;
  googleCalendarEventId?: string;
  googleCalendarHtmlLink?: string;
  googleMeetSpaceName?: string;
  googleMeetCode?: string;
  googleMeetAccessType?: 'OPEN' | 'TRUSTED' | 'RESTRICTED';
  isRealGoogleCalendarEvent?: boolean;
  isRealGoogleMeetSpace?: boolean;
  status: 'Scheduled' | 'Confirmed' | 'Completed' | 'Cancelled';
  notes?: string;
  createdAt: string;
}

export type StageIntensityLevel = 'optimal' | 'moderate' | 'elevated' | 'bottleneck' | 'unreached';

export interface StageSlaConfig {
  stage: HiringStage;
  targetDays: number;
  warningDays: number;
  bottleneckDays: number;
  label: string;
}

export interface CandidateStageDwellInfo {
  stage: HiringStage;
  days: number;
  intensityLevel: StageIntensityLevel;
  slaTarget: number;
  isCurrent: boolean;
  isOverdue: boolean;
  overdueDays: number;
  blockerReason?: string;
}

export interface CandidateHeatmapRow {
  candidate: Candidate;
  currentStage: HiringStage;
  stageDwells: Record<HiringStage, CandidateStageDwellInfo>;
  totalPipelineDays: number;
  worstIntensityLevel: StageIntensityLevel;
  hasBottleneck: boolean;
  primaryBottleneckStage?: HiringStage;
}

export interface PipelineBottleneckAnalytics {
  primaryBottleneckStage: HiringStage;
  stageAverages: Record<HiringStage, {
    avgDays: number;
    activeCount: number;
    stalledCount: number;
    slaTarget: number;
    bottleneckRatePercent: number;
  }>;
  overallAvgCycleDays: number;
  totalCandidatesAtRisk: number;
  slaHealthIndexPercent: number;
  recommendedActions: string[];
}

export type InterviewRecommendationType = 
  | 'Strong Hire'
  | 'Hire'
  | 'Lean Hire'
  | 'Lean No Hire'
  | 'No Hire';

export interface InterviewCompetencyScores {
  technicalDepth: number;         // 1-10
  problemSolvingSpeed: number;    // 1-10
  systemArchitecture: number;     // 1-10
  communicationClarity: number;   // 1-10
  cultureAndLeadership: number;   // 1-10
}

export interface StandardizedCompetencyEvaluation {
  competency: string;
  score: number;             // e.g. 8.5
  benchmark: string;         // e.g. "Senior L5: 7.5+"
  verdict: 'Exceeds Bar' | 'Meets Bar' | 'Below Bar';
  observations: string;
}

export interface StandardizedStrengthItem {
  title: string;
  evidence: string;
  signalStrength: 'Exceptional' | 'Strong' | 'Solid';
}

export interface StandardizedRiskItem {
  concern: string;
  context: string;
  severity: 'High' | 'Medium' | 'Low';
  mitigation: string;
}

export interface StandardizedQuestionDeepDive {
  topic: string;
  candidateResponseSummary: string;
  technicalTradeoffsNoted: string;
  verdict: string;
}

export interface StandardizedEvaluationReport {
  executiveSummary: string;
  calibratedLevel: string;
  hiringVerdict: InterviewRecommendationType;
  compositeScore: number;
  confidenceScorePercent: number;
  coreStrengths: StandardizedStrengthItem[];
  riskFactorsOrGaps: StandardizedRiskItem[];
  competencyEvaluations: StandardizedCompetencyEvaluation[];
  questionDeepDives: StandardizedQuestionDeepDive[];
  onboardingFocusAreas: string[];
  recommendedNextSteps: string;
  generatedAt: string;
  engineVersion: string;
}

export interface AutoInterviewNoteItem {
  id: string;
  timestamp: string;
  recordingOffsetSec?: number;
  questionCategory: string;
  questionText: string;
  candidateSummary: string;
  keyPointsCaptured: string[];
  concernsOrFollowUps: string[];
  scoreOutOf10: number;
  panelistName?: string;
  mode?: 'voice' | 'text' | 'code';
}

export interface AgentCommitteeDebrief {
  agentName: string;
  agentTitle: string;
  vote: InterviewRecommendationType;
  score: number;
  keyObservation: string;
}

export interface InterviewConclusionSummary {
  headlineVerdict: string;
  finalConclusion: string;
  recommendedOutcome: InterviewRecommendationType;
  compositeScore: number;
  calibratedLevel: string;
  keyStrengths: string[];
  areasToProbeOrRisks: string[];
  decisionRationale: string;
  recommendedNextSteps: string[];
  formattedNotesMarkdown: string;
  agentDebriefs?: AgentCommitteeDebrief[];
  engine: string;
  generatedAt: string;
}

export interface InterviewRoundFeedback {
  id: string;
  candidateId: string;
  candidateName: string;
  interviewerName: string;
  interviewerRole: string;
  roundName: string;
  roundType: 'screening' | 'technical' | 'coding' | 'system_design' | 'behavioral' | 'hiring_manager';
  interviewDate: string;
  durationMinutes: number;
  rawNotes: string;
  ratings: InterviewCompetencyScores;
  overallRecommendation: InterviewRecommendationType;
  evaluationReport?: StandardizedEvaluationReport;
  auto_notes?: AutoInterviewNoteItem[];
  conclusion?: InterviewConclusionSummary;
  createdAt: string;
  updatedAt: string;
}

export type SkillCoverageStatus = 'covered' | 'thin' | 'missing';

export interface CompetencyHolderInfo {
  candidateId: string;
  candidateName: string;
  overallScore: number;
  skillScore: number; // 1-10
}

export interface CompetencyGapItem {
  skill: string;
  status: SkillCoverageStatus;
  coveredCount: number;
  cohortSize: number;
  coveragePercent: number;
  avgProficiency: number; // 0-10
  holders: CompetencyHolderInfo[];
  nearCutoffHolders: CompetencyHolderInfo[];
}

export interface TeamSkillsGapReport {
  roleTitle: string;
  scoreThreshold: number;
  cohortCandidates: Candidate[];
  totalRequiredSkills: number;
  coveredSkillsCount: number;
  thinSkillsCount: number;
  missingSkillsCount: number;
  overallCoveragePercent: number;
  cohortAvgScore: number;
  competencies: CompetencyGapItem[];
  surplusSkills: Array<{
    skill: string;
    holderCount: number;
    avgProficiency: number;
  }>;
}

export interface GuestPortalQuestion {
  id: string;
  category: string;
  question: string;
  hintForCandidate: string;
  recommendedTimeSec: number;
  answerType: 'voice_or_text' | 'code';
  starterCode?: string;
  codeLanguage?: string;
  testCases?: Array<{
    id?: string;
    description: string;
    input: string;
    expected: string;
    runnerCode?: string;
    isEdgeCase?: boolean;
  }>;
}

export interface GuestIntegrityEvent {
  id: string;
  timestamp: string;
  type: 'tab_switch' | 'paste_detected' | 'camera_lost' | 'focus_restored';
  details: string;
}

export interface GuestIntegrityReport {
  trustIndex: number;
  status: string;
  tabSwitches: number;
  pasteCount: number;
  cameraVerified: boolean;
  events: GuestIntegrityEvent[];
}

export interface GuestAnswerRecord {
  questionId: string;
  category: string;
  question: string;
  answerText: string;
  answerMode: 'voice' | 'text' | 'code';
  followUpQuestion?: string;
  followUpAnswer?: string;
  durationSec: number;
  codeExecutionSummary?: {
    passed: number;
    total: number;
    executionTimeMs: number;
    language: string;
    compileError?: string;
  };
}

export interface GuestConsentRecord {
  automatedEvaluation: boolean;
  recordingAndTranscript: boolean;
  talentPoolRetention: boolean;
  consentedAt: string;
}

export interface GuestPortalSubmissionPayload {
  submittedAt: string;
  durationSeconds: number;
  answers: GuestAnswerRecord[];
  integrity: GuestIntegrityReport;
  feedbackReport: InterviewRoundFeedback;
  consent?: GuestConsentRecord;
}

export interface GuestInviteSummary {
  token: string;
  candidateId: string;
  candidateName: string;
  companyName: string;
  jobTitle: string;
  roundType: string;
  status: 'active' | 'completed' | 'expired';
  portalUrl: string;
  expiresAt: string;
  submittedAt?: string | null;
  createdAt: string;
  compositeScore?: number | null;
  recommendedOutcome?: string | null;
  integrityTrustIndex?: number | null;
}

