import { GoogleGenAI, Type, ThinkingLevel } from '@google/genai';

let sharedClient: GoogleGenAI | null = null;

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured on the server. Add your Gemini API key in Settings > Secrets.'
    );
  }
  if (!sharedClient) {
    sharedClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return sharedClient;
}

async function withRetry<T>(fn: () => Promise<T>, maxAttempts = 2): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err: unknown) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isTransient =
        msg.includes('429') ||
        msg.includes('503') ||
        msg.includes('UNAVAILABLE') ||
        msg.includes('RESOURCE_EXHAUSTED');

      if (!isTransient || attempt === maxAttempts) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, 500 * attempt));
    }
  }
  throw lastError;
}

function formatGeminiError(err: unknown): Error {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('API_KEY_INVALID') || raw.includes('PERMISSION_DENIED') || raw.includes('403')) {
    return new Error(
      'Gemini API key is invalid or not set. Please check your API key in the Settings > Secrets panel.'
    );
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429')) {
    return new Error(
      'Gemini API quota exceeded. Please try again shortly or check your billing key in Settings > Secrets.'
    );
  }
  if (raw.includes('NOT_FOUND') || raw.includes('404')) {
    return new Error('Selected AI model is currently unavailable. Please verify model configuration.');
  }
  try {
    const parsed = JSON.parse(raw);
    const msg = parsed?.error?.message;
    if (typeof msg === 'string' && msg.trim()) {
      return new Error(msg.trim());
    }
  } catch {
    // non-json error
  }
  return err instanceof Error ? err : new Error(raw || 'Pipeline autopilot orchestration failed.');
}

export type AutopilotDirectiveAction =
  | 'advance_to_technical'
  | 'issue_guest_portal_link'
  | 'advance_to_interview'
  | 'recommend_offer'
  | 'send_rejection_outreach'
  | 'hold_review';

export type AutopilotTargetStage = 'Screening' | 'Technical' | 'Interview' | 'Offered' | 'Rejected';
export type AutopilotRoundType = 'technical' | 'system_design' | 'coding' | 'behavioral';

export interface OrchestratorCandidateInput {
  candidateId: string;
  name: string;
  email: string;
  currentStage: AutopilotTargetStage;
  overallScore: number;
  atsScore: number;
  decisionStatus: string;
  experienceYears?: string;
  missingSkills: string[];
  strengths: string[];
  hasCodingChallenge: boolean;
  codingEvalScore?: number;
  interviewReportsCount: number;
  latestInterviewOutcome?: string;
  latestInterviewScore?: number;
  hasGuestInviteActive: boolean;
  hasGuestCompleted: boolean;
  outreachCount: number;
  hasOverdueOutreach: boolean;
}

export interface PipelineAutopilotInput {
  companyName: string;
  jobTitle: string;
  requirements: string;
  jdApproved: boolean;
  cutoffScore: number;
  autoIssueGuestLinks: boolean;
  autoDraftOutreach: boolean;
  candidates: OrchestratorCandidateInput[];
  scheduledCount: number;
  overdueFollowUpCount: number;
}

export interface CandidateAutopilotDirective {
  candidateId: string;
  candidateName: string;
  action: AutopilotDirectiveAction;
  targetStage: AutopilotTargetStage;
  recommendedRoundType: AutopilotRoundType;
  priority: 'high' | 'medium';
  assignCodingChallenge: boolean;
  shouldGenerateGuestLink: boolean;
  shouldQueueOutreach: boolean;
  outreachType: 'progress' | 'rejection' | 'none';
  outreachSubject: string;
  outreachBody: string;
  rationale: string;
}

export interface AgentTraceStep {
  agentName: string;
  phase: string;
  summary: string;
  metricBadge: string;
}

export interface PipelineAutopilotResult {
  executiveSummary: string;
  bottleneckDiagnosis: string;
  jdAudit: {
    readiness: 'ready' | 'needs_refinement';
    headline: string;
    recommendedFocusSkills: string[];
  };
  agentTrace: AgentTraceStep[];
  candidateDirectives: CandidateAutopilotDirective[];
  engine: string;
  generatedAt: string;
}

const VALID_ACTIONS = new Set<AutopilotDirectiveAction>([
  'advance_to_technical',
  'issue_guest_portal_link',
  'advance_to_interview',
  'recommend_offer',
  'send_rejection_outreach',
  'hold_review',
]);

const VALID_STAGES = new Set<AutopilotTargetStage>([
  'Screening',
  'Technical',
  'Interview',
  'Offered',
  'Rejected',
]);

const VALID_ROUNDS = new Set<AutopilotRoundType>([
  'technical',
  'system_design',
  'coding',
  'behavioral',
]);

export async function runFullPipelineAutopilotOrchestrator(
  input: PipelineAutopilotInput
): Promise<PipelineAutopilotResult> {
  const ai = getGeminiClient();
  const model = 'gemini-4-hydrogen';

  const safeCandidates = input.candidates.slice(0, 20).map((c) => ({
    candidateId: c.candidateId.slice(0, 40),
    name: c.name.slice(0, 80),
    email: c.email.slice(0, 120),
    currentStage: c.currentStage,
    overallScore: Math.round(c.overallScore),
    atsScore: Math.round(c.atsScore),
    decisionStatus: c.decisionStatus.slice(0, 80),
    experienceYears: c.experienceYears || 'N/A',
    missingSkills: c.missingSkills.slice(0, 5),
    strengths: c.strengths.slice(0, 4),
    hasCodingChallenge: c.hasCodingChallenge,
    codingEvalScore: c.codingEvalScore ?? null,
    interviewReportsCount: c.interviewReportsCount,
    latestInterviewOutcome: c.latestInterviewOutcome || null,
    latestInterviewScore: c.latestInterviewScore ?? null,
    hasGuestInviteActive: c.hasGuestInviteActive,
    hasGuestCompleted: c.hasGuestCompleted,
    outreachCount: c.outreachCount,
    hasOverdueOutreach: c.hasOverdueOutreach,
  }));

  const prompt = `You are the Multi-Agent Autonomous Hiring System Orchestrator for ${input.companyName}, coordinating 4 specialist recruitment AI agents end-to-end:
1. JD & Rubric Architect Agent: Audits job brief readiness (${input.jdApproved ? 'Currently Approved' : 'Currently Draft'}) and identifies focus evaluation skills.
2. ATS & Screening Agent: Evaluates each candidate's Match Score & ATS Score against the ${input.cutoffScore}% cutoff, coding evaluations, and skill gaps.
3. Guest Portal & Outreach Dispatcher Agent: Decides which shortlisted candidates need a locked Guest Candidate Interview Portal link (${input.autoIssueGuestLinks ? 'ENABLED' : 'DISABLED'}) and drafts personalized progression or constructive rejection emails (${input.autoDraftOutreach ? 'ENABLED' : 'DISABLED'}).
4. Hiring Committee Chair Agent: Recommends stage transitions (Screening -> Technical -> Interview -> Offered/Rejected) and diagnoses pipeline bottlenecks.

Role: ${input.jobTitle} at ${input.companyName}
Core Requirements: ${input.requirements.slice(0, 500)}
Cutoff Score: ${input.cutoffScore}%
Scheduled Live Interviews: ${input.scheduledCount}
Overdue Outreach Follow-ups: ${input.overdueFollowUpCount}

Pipeline Candidates (${safeCandidates.length}):
${JSON.stringify(safeCandidates, null, 2)}

Decision Policies:
- If a candidate is already in "Offered" or "Rejected" with outreach sent, keep them cleanly in that stage unless strong completed interview evidence warrants change, and set shouldQueueOutreach=false / shouldGenerateGuestLink=false if already notified.
- If a candidate is in "Screening" and overallScore >= ${input.cutoffScore} (or atsScore >= ${input.cutoffScore}): advance_to_technical or issue_guest_portal_link, targetStage="Technical", assignCodingChallenge=true (if not already assigned), shouldGenerateGuestLink=${input.autoIssueGuestLinks ? 'true (if not already active/completed)' : 'false'}.
- If a candidate in "Technical" already has strong codingEvalScore >= 75 or hasGuestCompleted with high latestInterviewScore >= 78: advance_to_interview (or recommend_offer if interview outcome is Strong Hire / Hire and >= 82), targetStage="Interview" or "Offered".
- If a candidate in "Screening" or "Technical" is clearly below threshold (overallScore < ${Math.max(40, input.cutoffScore - 12)} AND atsScore < ${input.cutoffScore}) or has a completed interview verdict of "No Hire": send_rejection_outreach, targetStage="Rejected", outreachType="rejection", polite constructive email referencing missingSkills respectfully.
- Return a directive for EVERY candidate in the input list (matching candidateId exactly).
- Keep outreachSubject concise and outreachBody warm, professional, and ready to send (leave a placeholder "[GUEST_PORTAL_LINK]" ONLY if shouldGenerateGuestLink is true so the system can inject the live URL).`;

  const responseSchema = {
    type: Type.OBJECT,
    properties: {
      executiveSummary: { type: Type.STRING },
      bottleneckDiagnosis: { type: Type.STRING },
      jdAudit: {
        type: Type.OBJECT,
        properties: {
          readiness: { type: Type.STRING, enum: ['ready', 'needs_refinement'] },
          headline: { type: Type.STRING },
          recommendedFocusSkills: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
        },
        required: ['readiness', 'headline', 'recommendedFocusSkills'],
      },
      agentTrace: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            agentName: { type: Type.STRING },
            phase: { type: Type.STRING },
            summary: { type: Type.STRING },
            metricBadge: { type: Type.STRING },
          },
          required: ['agentName', 'phase', 'summary', 'metricBadge'],
        },
      },
      candidateDirectives: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            candidateId: { type: Type.STRING },
            candidateName: { type: Type.STRING },
            action: {
              type: Type.STRING,
              enum: [
                'advance_to_technical',
                'issue_guest_portal_link',
                'advance_to_interview',
                'recommend_offer',
                'send_rejection_outreach',
                'hold_review',
              ],
            },
            targetStage: {
              type: Type.STRING,
              enum: ['Screening', 'Technical', 'Interview', 'Offered', 'Rejected'],
            },
            recommendedRoundType: {
              type: Type.STRING,
              enum: ['technical', 'system_design', 'coding', 'behavioral'],
            },
            priority: { type: Type.STRING, enum: ['high', 'medium'] },
            assignCodingChallenge: { type: Type.BOOLEAN },
            shouldGenerateGuestLink: { type: Type.BOOLEAN },
            shouldQueueOutreach: { type: Type.BOOLEAN },
            outreachType: { type: Type.STRING, enum: ['progress', 'rejection', 'none'] },
            outreachSubject: { type: Type.STRING },
            outreachBody: { type: Type.STRING },
            rationale: { type: Type.STRING },
          },
          required: [
            'candidateId',
            'candidateName',
            'action',
            'targetStage',
            'recommendedRoundType',
            'priority',
            'assignCodingChallenge',
            'shouldGenerateGuestLink',
            'shouldQueueOutreach',
            'outreachType',
            'outreachSubject',
            'outreachBody',
            'rationale',
          ],
        },
      },
    },
    required: ['executiveSummary', 'bottleneckDiagnosis', 'jdAudit', 'agentTrace', 'candidateDirectives'],
  };

  try {
    const response = await withRetry(() =>
      ai.models.generateContent({
        model,
        contents: prompt,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema,
          temperature: 0.2,
        },
      })
    );

    const text = response.text?.trim();
    if (!text) {
      throw new Error('Gemini orchestrator returned an empty plan.');
    }

    const parsed = JSON.parse(text) as Omit<PipelineAutopilotResult, 'engine' | 'generatedAt'>;
    const byId = new Map(safeCandidates.map((c) => [c.candidateId, c]));

    const directives: CandidateAutopilotDirective[] = (parsed.candidateDirectives || [])
      .filter((d) => d && byId.has(d.candidateId))
      .map((d) => {
        const ref = byId.get(d.candidateId)!;
        const action: AutopilotDirectiveAction = VALID_ACTIONS.has(d.action)
          ? d.action
          : 'hold_review';
        const targetStage: AutopilotTargetStage = VALID_STAGES.has(d.targetStage)
          ? d.targetStage
          : ref.currentStage;
        const recommendedRoundType: AutopilotRoundType = VALID_ROUNDS.has(d.recommendedRoundType)
          ? d.recommendedRoundType
          : 'technical';
        const priority = (d.priority === 'high' ? 'high' : 'medium') as CandidateAutopilotDirective['priority'];
        const outreachType: CandidateAutopilotDirective['outreachType'] =
          d.outreachType === 'progress' || d.outreachType === 'rejection' ? d.outreachType : 'none';

        return {
          candidateId: ref.candidateId,
          candidateName: ref.name,
          action,
          targetStage,
          recommendedRoundType,
          priority,
          assignCodingChallenge: Boolean(d.assignCodingChallenge),
          shouldGenerateGuestLink: Boolean(d.shouldGenerateGuestLink) && input.autoIssueGuestLinks,
          shouldQueueOutreach:
            Boolean(d.shouldQueueOutreach) && input.autoDraftOutreach && outreachType !== 'none',
          outreachType,
          outreachSubject: (d.outreachSubject || '').trim() || `Update on your ${input.jobTitle} application at ${input.companyName}`,
          outreachBody: (d.outreachBody || '').trim(),
          rationale: (d.rationale || 'Evaluated by Multi-Agent Pipeline Orchestrator.').trim(),
        };
      });

    return {
      executiveSummary:
        parsed.executiveSummary?.trim() ||
        `Evaluated ${safeCandidates.length} candidates for ${input.jobTitle} against ${input.cutoffScore}% cutoff.`,
      bottleneckDiagnosis:
        parsed.bottleneckDiagnosis?.trim() || 'Pipeline stages synchronized across active cohorts.',
      jdAudit: {
        readiness: parsed.jdAudit?.readiness === 'needs_refinement' ? 'needs_refinement' : 'ready',
        headline: parsed.jdAudit?.headline?.trim() || `${input.jobTitle} rubric calibrated.`,
        recommendedFocusSkills: Array.isArray(parsed.jdAudit?.recommendedFocusSkills)
          ? parsed.jdAudit.recommendedFocusSkills.slice(0, 5)
          : [],
      },
      agentTrace: Array.isArray(parsed.agentTrace) && parsed.agentTrace.length > 0
        ? parsed.agentTrace.slice(0, 6)
        : [
            {
              agentName: 'JD & Rubric Architect Agent',
              phase: 'Brief Calibration',
              summary: `Validated role requirements for ${input.jobTitle}.`,
              metricBadge: input.jdApproved ? 'Approved' : 'Auto-Ready',
            },
            {
              agentName: 'ATS & Match Screener Agent',
              phase: 'Cohort Triage',
              summary: `Scored ${safeCandidates.length} candidates against ${input.cutoffScore}% cutoff.`,
              metricBadge: `${safeCandidates.length} Reviewed`,
            },
            {
              agentName: 'Guest Portal & Outreach Agent',
              phase: 'Engagement Dispatch',
              summary: `Prepared guest links and candidate communications.`,
              metricBadge: `${directives.filter((x) => x.shouldQueueOutreach).length} Actions`,
            },
            {
              agentName: 'Hiring Committee Chair Agent',
              phase: 'Stage Governance',
              summary: `Applied stage transitions across pipeline cohorts.`,
              metricBadge: `${directives.filter((x) => x.targetStage !== byId.get(x.candidateId)?.currentStage).length} Moves`,
            },
          ],
      candidateDirectives: directives,
      engine: `Gemini Multi-Agent Orchestrator (${model})`,
      generatedAt: new Date().toISOString(),
    };
  } catch (err) {
    throw formatGeminiError(err);
  }
}
