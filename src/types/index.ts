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

export type CodingDifficulty = 'Easy' | 'Medium' | 'Hard' | 'Expert';

export type CodingProblemDomain =
  | 'data_science'
  | 'ml_ai'
  | 'backend_systems'
  | 'frontend_ui'
  | 'algorithms';

export type ProctorViolationType =
  | 'phone_detected'
  | 'heavy_movement'
  | 'tab_switch'
  | 'clipboard_paste'
  | 'fullscreen_exit'
  | 'devtools_open'
  | 'window_resize'
  | 'multiple_persons'
  | 'camera_off';

export interface CodingChallengeExample {
  input: string;
  output: string;
  explanation?: string;
}

export interface CodingChallengeTestCase {
  id: string;
  description: string;
  input: string;
  expected: string;
  runnerCode: string;
  isHidden?: boolean;
  isEdgeCase?: boolean;
}

export interface CodingChallengeProblem {
  id: string;
  title: string;
  domain: CodingProblemDomain;
  domainLabel: string;
  difficulty: CodingDifficulty;
  difficultyLevel: 1 | 2 | 3 | 4;
  timeLimitSec: number;
  pointsWeight: number;
  problemStatement: string;
  examples: CodingChallengeExample[];
  constraints: string[];
  functionSignature: string;
  starterTemplates: {
    typescript: string;
    javascript: string;
  };
  testCases: CodingChallengeTestCase[];
  interviewerHint?: string;
  source?: 'company_bank' | 'runtime_ai';
  companyProblemId?: string;
  hiddenTestsCount?: number;
  engine: string;
  generatedAt: string;
}

export interface CompanyCustomProblem {
  problemId: string;
  companyId: string;
  jobTitle: string;
  title: string;
  domain: CodingProblemDomain;
  difficulty: CodingDifficulty;
  difficultyLevel: 1 | 2 | 3 | 4;
  timeLimitSec: number;
  pointsWeight: number;
  problemStatement: string;
  functionSignature: string;
  constraints: string[];
  examples: CodingChallengeExample[];
  starterTemplates: {
    typescript: string;
    javascript: string;
  };
  referenceSolution?: string;
  visibleTests: CodingChallengeTestCase[];
  hiddenTests: CodingChallengeTestCase[];
  interviewerHint?: string;
  isActive: boolean;
  createdByUid: string;
  createdByName?: string;
  updatedByUid?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CodingProblemAttemptRecord {
  problemId: string;
  title: string;
  domain: CodingProblemDomain;
  difficulty: CodingDifficulty;
  difficultyLevel: 1 | 2 | 3 | 4;
  solved: boolean;
  passedTests: number;
  totalTests: number;
  executionTimeMs: number;
  estimatedTimeComplexity: string;
  estimatedSpaceComplexity: string;
  elapsedSec: number;
  pointsAwarded: number;
  aiVerdictScore: number;
  codeSnapshot: string;
  submittedAt: string;
}

export interface CodingProctorViolationEvent {
  id: string;
  timestamp: string;
  type: ProctorViolationType;
  severity: 'warning' | 'critical';
  reason: string;
  evidence: string;
}

export interface ProctorFrameAnalysisResult {
  phoneDetected: boolean;
  phoneConfidence: number;
  heavyNeckOrBodyMovement: boolean;
  movementSeverity: 'none' | 'mild' | 'heavy';
  multipleFacesOrAbsent: boolean;
  gazeAwaySustained: boolean;
  severity: 'clear' | 'warning' | 'critical_violation';
  violationType: 'phone_detected' | 'heavy_movement' | 'absent_or_multiple_persons' | 'clear';
  reason: string;
  evidence: string;
  engine: string;
  analyzedAt: string;
}

export interface CodingArenaSummary {
  sessionStatus: 'completed' | 'cancelled_cheating';
  cancellationReason?: string;
  violationType?: ProctorViolationType;
  violatingEvidence?: string;
  domain: CodingProblemDomain;
  domainLabel: string;
  totalScore: number;
  arenaPoints: number;
  highestDifficultyCleared: CodingDifficulty | 'None';
  solvedCount: number;
  attemptedCount: number;
  testsPassedTotal: number;
  testsTotal: number;
  averageTimePerProblemSec: number;
  totalDurationSec: number;
  integrityTrustIndex: number;
  integrityViolationsCount: number;
  violationEvents: CodingProctorViolationEvent[];
  attempts: CodingProblemAttemptRecord[];
  completedAt: string;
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
  arenaSummary?: CodingArenaSummary;
}

export interface CandidateInterviewRoundState {
  questions?: string[];
  answers?: string[];
  evaluation?: RoundEvaluation;
  decision?: 'pass' | 'not_proceeding' | null;
  notes?: string;
}

export type SystemDesignNodeCategory =
  | 'client'
  | 'gateway'
  | 'service'
  | 'cache'
  | 'queue'
  | 'database'
  | 'storage'
  | 'observability';

export type SystemDesignProtocol = 'HTTPS' | 'gRPC' | 'Async' | 'SQL/TCP' | 'Cache';

export interface SystemDesignNode {
  id: string;
  typeId: string;
  category: SystemDesignNodeCategory;
  label: string;
  subtitle: string;
  x: number;
  y: number;
  replicas?: string;
  strategy?: string;
}

export interface SystemDesignEdge {
  id: string;
  fromId: string;
  toId: string;
  protocol: SystemDesignProtocol;
  label?: string;
}

export interface SystemDesignPrompt {
  id: string;
  title: string;
  domainLabel: string;
  targetScale: string;
  qpsEstimate: string;
  slaTarget: string;
  functionalRequirements: string[];
  nonFunctionalRequirements: string[];
  keyBottlenecksToAddress: string[];
  engine: string;
}

export interface SystemDesignEvaluationReport {
  totalScore: number;
  scalabilityScore: number;
  reliabilityScore: number;
  dataModelingScore: number;
  tradeoffScore: number;
  calibratedLevel: string;
  summaryVerdict: string;
  strengthHighlights: string[];
  bottleneckRisks: string[];
  tradeoffCritiques: string[];
  recommendedNextProbe: string;
  engine: string;
  evaluatedAt: string;
}

export interface SystemDesignWhiteboardSummary {
  promptId: string;
  promptTitle: string;
  targetRole: string;
  nodes: SystemDesignNode[];
  edges: SystemDesignEdge[];
  candidateRationale: string;
  evaluation: SystemDesignEvaluationReport;
  durationSec: number;
  completedAt: string;
}

export interface CandidateSystemDesignRoundState {
  whiteboardSummary?: SystemDesignWhiteboardSummary;
  decision?: 'pass' | 'not_proceeding' | null;
  notes?: string;
}

export type PrReviewIssueCategory = 'bug' | 'security' | 'performance' | 'maintainability';
export type PrReviewSeverity = 'P0' | 'P1' | 'P2' | 'P3';

export interface PrReviewInlineComment {
  id: string;
  filePath: string;
  lineNumber: number;
  category: PrReviewIssueCategory;
  severity: PrReviewSeverity;
  comment: string;
  proposedFix?: string;
}

export interface PrReviewAiTurn {
  id: string;
  prompt: string;
  aiResponse: string;
  aiSuggestedSnippet?: string;
  aiCaveatHint?: string;
  verdict: 'pending' | 'accepted_verified' | 'accepted_as_is' | 'rejected_flawed';
  critiqueNote: string;
  createdAt: string;
}

export interface PrReviewEvaluationReport {
  totalScore: number;
  bugDetectionScore: number;
  securityCatchScore: number;
  performanceCatchScore: number;
  prioritizationScore: number;
  patchQualityScore: number;
  aiCollaborationScore?: number | null;
  aiPromptClarityScore?: number | null;
  aiVerificationScore?: number | null;
  aiCritiqueScore?: number | null;
  calibratedLevel: string;
  summaryVerdict: string;
  caughtIssues: string[];
  missedIssues: string[];
  patchFeedback: string;
  aiCollaborationFeedback?: string;
  recommendedNextProbe: string;
  engine: string;
  evaluatedAt: string;
}

export interface PrReviewRoundSummary {
  scenarioId: string;
  scenarioTitle: string;
  prNumber: string;
  targetRole: string;
  aiAssistedMode: boolean;
  comments: PrReviewInlineComment[];
  patchedFiles: Record<string, string>;
  aiTurns: PrReviewAiTurn[];
  evaluation: PrReviewEvaluationReport;
  durationSec: number;
  completedAt: string;
}

export interface CandidatePrReviewRoundState {
  summary?: PrReviewRoundSummary;
  decision?: 'pass' | 'not_proceeding' | null;
  notes?: string;
}

export type CrossRoundSourceType =
  | 'resume'
  | 'github'
  | 'linkedin'
  | 'screening'
  | 'live_panel'
  | 'coding_arena'
  | 'system_design'
  | 'pr_review';

export type CrossRoundSeverity = 'critical' | 'warning' | 'info';
export type CrossRoundFlagStatus = 'contradiction' | 'unverified_gap' | 'aligned';

export interface CrossRoundFinding {
  id: string;
  claimTopic: string;
  severity: CrossRoundSeverity;
  status: CrossRoundFlagStatus;
  sourceA: CrossRoundSourceType;
  sourceAQuote: string;
  sourceB: CrossRoundSourceType;
  sourceBQuote: string;
  explanation: string;
  recommendedProbe: string;
}

export interface CrossRoundCoverageItem {
  source: CrossRoundSourceType;
  label: string;
  available: boolean;
  summary: string;
}

export interface CrossRoundConsistencyReport {
  consistencyScore: number;
  trustVerdict:
    | 'High Consistency'
    | 'Minor Discrepancies'
    | 'Material Contradictions'
    | 'Insufficient Cross-Round Data';
  executiveSummary: string;
  contradictionCount: number;
  verifiedAlignmentCount: number;
  sourcesAnalyzed: CrossRoundCoverageItem[];
  findings: CrossRoundFinding[];
  engine: string;
  checkedAt: string;
}

export type PanelScorecardRecommendation = 'Strong Hire' | 'Hire' | 'Lean Hire' | 'No Hire';
export type PanelCompetencyKey =
  | 'systemDesign'
  | 'codingExecution'
  | 'technicalDepth'
  | 'ownershipLeadership'
  | 'communication';

export interface HumanPanelScorecard {
  id: string;
  reviewerId: string;
  reviewerName: string;
  reviewerEmail?: string;
  reviewerRoleLabel: string;
  ratings: Record<PanelCompetencyKey, number>;
  recommendation: PanelScorecardRecommendation;
  confidence: 'low' | 'medium' | 'high';
  strengthEvidence: string;
  concernEvidence: string;
  submittedAt: string;
}

export interface PanelDisagreementQuestion {
  id: string;
  competencyLabel: string;
  gapSummary: string;
  question: string;
  whyItMatters: string;
  timeBoxMinutes: number;
}

export interface PanelConsensusDebriefSummary {
  alignmentSummary: string;
  biggestGaps: string[];
  questions: PanelDisagreementQuestion[];
  engine: string;
  generatedAt: string;
}

export interface LockedPanelDecision {
  outcome: 'Hire' | 'No-Hire' | 'Hold / Extra Round';
  decidedBy: string;
  decidedByRole: string;
  decidedAt: string;
  rationale: string;
  dissentNoted?: string;
  locked: boolean;
}

export interface PanelSeatInvite {
  seatId: string;
  name: string;
  email?: string;
  roleLabel: string;
}

export interface CandidatePanelConsensusState {
  expectedPanelSize: number;
  invitedSeats: PanelSeatInvite[];
  blindModeEnabled: boolean;
  chairUnlockedAt?: string | null;
  scorecards: HumanPanelScorecard[];
  debrief?: PanelConsensusDebriefSummary | null;
  finalDecision?: LockedPanelDecision | null;
  updatedAt: string;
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
    system_design?: CandidateSystemDesignRoundState;
    pr_review?: CandidatePrReviewRoundState;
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
  stage_entered_at?: string;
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
  pilot_fairness_consent?: boolean;
  pilot_demographic_group?: string;
  retention_days?: number;
  retention_expires_at?: string;
  experience_years_num?: number;
  resume_versions?: ResumeVersionRecord[];
  evidence_claims?: ResumeEvidenceClaim[];
  human_approval?: HumanApprovalRecord;
  pending_stage_recommendation?: PendingStageRecommendation | null;
  digital_profile_report?: CandidateDigitalProfileReport | null;
  cross_round_consistency_report?: CrossRoundConsistencyReport | null;
  panel_consensus?: CandidatePanelConsensusState | null;
}

export interface InspectedRepoSummary {
  name: string;
  url: string;
  description: string;
  language: string | null;
  stars: number;
  forks: number;
  isFork: boolean;
  updatedAt: string;
  topics: string[];
}

export type ProfileActivityCadence =
  | 'Very Active (Weekly+)'
  | 'Regular (Monthly)'
  | 'Sporadic'
  | 'Dormant'
  | 'No Public Data';

export type ProfileJudgeVerdict =
  | 'Strong Builder'
  | 'Solid Contributor'
  | 'Developing Builder'
  | 'Low Public Signal'
  | 'Needs Manual Review';

export interface CandidateDigitalProfileReport {
  candidateId: string;
  githubUrl?: string | null;
  githubUsername?: string | null;
  linkedinUrl?: string | null;
  profileScore: number; // 0-100
  verdict: ProfileJudgeVerdict;
  regularityVerdict: string;
  summary: string;
  whatTheyBuilt: string[];
  pros: string[];
  cons: string[];
  consistencySignals: {
    cadence: ProfileActivityCadence;
    isRegular: boolean;
    publicRepos: number;
    originalReposAnalyzed: number;
    forkedReposAnalyzed: number;
    originalBuildRatioPercent: number;
    totalStars: number;
    followers: number;
    accountAgeYears: number;
    pushEventsRecent: number;
    activeDaysRecent: number;
    daysSinceLastPush: number | null;
    topLanguages: Array<{ language: string; repoCount: number }>;
  };
  recentRepos: InspectedRepoSummary[];
  claimVerification: {
    verifiedSkills: string[];
    bonusRepoSkills: string[];
    unverifiedResumeSkills: string[];
  };
  suggestedInterviewQuestions: string[];
  dataSourceStatus: {
    githubStatus: 'live_fetched' | 'not_found' | 'rate_limited' | 'error' | 'not_provided';
    githubNote: string;
    linkedinStatus: 'parsed_text' | 'url_only' | 'not_provided';
    linkedinNote: string;
    analysisEngine: string;
  };
  inspectedAt: string;
}

export interface PendingStageRecommendation {
  id: string;
  recommendedStage: HiringStage;
  recommendedDecisionStatus: CandidateDecisionStatus;
  recommendedRound?: RoundType;
  source: 'autopilot_intake' | 'orchestrator' | 'interview_verdict' | 'coding_arena' | 'guest_portal';
  sourceLabel: string;
  rationale: string;
  verdict?: string;
  createdAt: string;
}

export interface ResumeEvidenceClaim {
  claimId: string;
  claimType: 'skill' | 'experience' | 'role' | 'education';
  canonicalValue: string;
  rawMention: string;
  lineNumber: number;
  section: string;
  quote: string;
  confidence: number;
}

export interface ResumeVersionRecord {
  version: number;
  sha256: string;
  fileName?: string;
  uploadedAt: string;
  uploadedBy: string;
  sourceChannel: 'upload' | 'paste' | 'bulk' | 'public_apply' | 'seed';
  overallScore: number;
  skillsCount: number;
  addedSkills: string[];
  removedSkills: string[];
  resumeText: string;
}

export interface HumanApprovalRecord {
  status: 'pending_approval' | 'approved' | 'held' | 'rejected';
  reviewerName?: string;
  reviewerRole?: string;
  reviewedAt?: string;
  rationale?: string;
}

export interface TalentSearchAgentLogEntry {
  stepNumber: number;
  agentId:
    | 'master_orchestrator'
    | 'job_analysis'
    | 'resume_parsing'
    | 'semantic_search'
    | 'screening'
    | 'ranking'
    | 'audit';
  agentName: string;
  responsibility: string;
  technology: string;
  status: 'completed' | 'fallback_completed' | 'warning';
  durationMs: number;
  inputSummary: string;
  outputSummary: string;
  itemsIn: number;
  itemsOut: number;
}

export interface TalentSearchFeedbackItem {
  feedbackId: string;
  queryKey: string;
  queryText: string;
  candidateId: string;
  candidateName: string;
  verdict: 'relevant' | 'irrelevant';
  reason?: string;
  rankPosition?: number;
  matchScore?: number;
  reviewerName: string;
  reviewerRole: string;
  createdAt: string;
}

export type EvolutionMode = 'human_gated' | 'adaptive_auto';

export interface RankingWeightVector {
  requiredSkills: number;
  experienceDepth: number;
  semanticSimilarity: number;
  keywordMatch: number;
}

export interface LearnedSkillAlias {
  alias: string;
  canonical: string;
  confidence: number;
  evidenceCount: number;
  status: 'pending' | 'approved' | 'rejected';
  discoveredAt: string;
  reviewedBy?: string;
  sourceNote: string;
}

export interface EvolutionShadowMetrics {
  precisionAtKPercent: number | null;
  meanReciprocalRank: number | null;
  ndcgAtK: number | null;
  separationGapPoints: number;
  mandatoryCompliancePercent: number;
  biasSwapMaxDelta: number;
  biasSwapPassed: boolean;
  sampleCount: number;
  positiveCount: number;
  negativeCount: number;
}

export interface EvolutionGenerationRecord {
  generation: number;
  versionLabel: string;
  parentGeneration: number | null;
  status: 'active' | 'candidate' | 'superseded' | 'rejected' | 'rolled_back';
  createdAt: string;
  createdBy: string;
  promotedAt?: string;
  promotedBy?: string;
  synthesisEngine: string;
  summary: string;
  rankingWeights: RankingWeightVector;
  weightDeltas: RankingWeightVector;
  stageRecommendationThreshold: number;
  thresholdDelta: number;
  experienceCurveBoost: number;
  evolvedPromptDirectives: string[];
  learnedAliasesAdded: string[];
  shadowMetrics: EvolutionShadowMetrics;
  baselineMetrics: EvolutionShadowMetrics;
  gateDecision: 'passed_auto_promoted' | 'passed_awaiting_approval' | 'blocked_regression' | 'blocked_bias';
  gateNotes: string[];
  signalBreakdown: {
    feedbackRelevant: number;
    feedbackIrrelevant: number;
    humanApprovedOrAdvanced: number;
    humanRejectedOrDismissed: number;
    disagreementsObserved: number;
  };
}

export interface EvolutionOutcomeEvent {
  eventId: string;
  candidateId: string;
  candidateName: string;
  source: 'search_feedback' | 'human_approval' | 'stage_decision';
  label: 0 | 1;
  createdAt: string;
  actor: string;
  note: string;
  features: {
    requiredSkillsScore: number;
    experienceDepthScore: number;
    semanticSimilarityScore: number;
    keywordMatchScore: number;
  };
}

export interface AgentEvolutionState {
  companyId: string;
  mode: EvolutionMode;
  activeGeneration: number;
  activeWeights: RankingWeightVector;
  stageRecommendationThreshold: number;
  experienceCurveBoost: number;
  evolvedPromptDirectives: string[];
  learnedSkillAliases: LearnedSkillAlias[];
  generations: EvolutionGenerationRecord[];
  outcomeSignalsCount: number;
  lastEvolvedAt: string | null;
  lastAutoTriggeredAt: string | null;
  totalCyclesRun: number;
  updatedAt: string;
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
  type:
    | 'tab_switch'
    | 'paste_detected'
    | 'fullscreen_exit'
    | 'devtools_open'
    | 'window_resize'
    | 'camera_lost'
    | 'focus_restored';
  details: string;
}

export interface GuestIntegrityReport {
  trustIndex: number;
  status: string;
  tabSwitches: number;
  pasteCount: number;
  fullscreenExits?: number;
  tamperEventsCount?: number;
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

