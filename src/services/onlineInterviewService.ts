import {
  AutoInterviewNoteItem,
  Candidate,
  HiringBrief,
  InterviewConclusionSummary,
  InterviewRoundFeedback,
  InterviewCompetencyScores,
  StandardizedEvaluationReport,
  InterviewRecommendationType,
} from '../types';
import { buildLocalInterviewNotesAndConclusion } from './interviewNotesService';
import { detectCandidateAdaptiveDomain } from './codingRankingService';

export interface OnlineInterviewQuestion {
  id: string;
  roundType: 'system_design' | 'coding' | 'behavioral' | 'technical';
  category: string;
  question: string;
  contextHint?: string;
  expectedKeyPoints: string[];
  suggestedFollowUps: string[];
  interviewerId?: 'sarah' | 'marcus' | 'elena';
  starterCode?: string;
  codeLanguage?: string;
  starterTemplates?: Record<string, string>;
  testCases?: Array<{
    id?: string;
    input: string;
    expected: string;
    description: string;
    runnerCode?: string;
    isEdgeCase?: boolean;
  }>;
  isAdaptiveAI?: boolean;
  adaptiveRationale?: string;
  isCrossExamination?: boolean;
  sourceKind?: 'github_repo' | 'linkedin_claim' | 'resume_gap' | 'resume_project' | 'standard';
  sourceLabel?: string;
  sourceEvidence?: string;
  depthProbeOnVague?: string;
}

export interface CandidateAnswerEvaluation {
  score: number; // 1-10
  ratings: InterviewCompetencyScores;
  strengths: string[];
  growthAreas: string[];
  feedback: string;
  followUpQuestion?: string;
  technicalDepthObservation: string;
  interviewerReaction?: string;
}

export interface PanelInterviewer {
  id: 'sarah' | 'marcus' | 'elena';
  name: string;
  role: string;
  title: string;
  avatarColor: string;
  badgeColor: string;
  focusArea: string;
  introQuote: string;
  interviewerStyle: string;
}

export const AI_PANEL_INTERVIEWERS: PanelInterviewer[] = [
  {
    id: 'sarah',
    name: 'Dr. Sarah Lin',
    role: 'Principal Systems Architect',
    title: 'Architecture & Scaling Lead',
    avatarColor: 'from-[#6743ee] to-[#9b72ff]',
    badgeColor: 'bg-purple-100 text-[#6743ee] border-purple-200',
    focusArea: 'High-Scale Topologies, Fault Tolerance & Distributed State',
    introQuote:
      'I will be probing internal data consistency, backpressure guarantees, and p99 latency boundaries under load.',
    interviewerStyle: 'Rigorously technical, values quantitative trade-offs and edge-case boundaries.',
  },
  {
    id: 'marcus',
    name: 'Marcus Reynolds',
    role: 'Director of Engineering',
    title: 'Engineering Operations & Delivery Lead',
    avatarColor: 'from-blue-600 to-cyan-600',
    badgeColor: 'bg-blue-100 text-blue-800 border-blue-200',
    focusArea: 'Engineering Execution, Incident Leadership & Pragmatic Delivery',
    introQuote:
      'I want to understand how you navigate production fires, lead technical alignment, and make pragmatic trade-offs under deadlines.',
    interviewerStyle: 'Leadership-oriented, emphasizes STAR structure, blameless empathy, and team velocity.',
  },
  {
    id: 'elena',
    name: 'Elena Rostova',
    role: 'Staff Product & API Architect',
    title: 'Domain & Product Ergonomics Lead',
    avatarColor: 'from-emerald-600 to-teal-600',
    badgeColor: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    focusArea: 'API Usability, Developer Ergonomics & Real-World User Impact',
    introQuote:
      'I look at how your system abstractions empower cross-functional teams, minimize operational friction, and deliver business ROI.',
    interviewerStyle: 'Pragmatic, values clean abstractions, developer ergonomics, and customer empathy.',
  },
];

export interface SandboxExecutionResult {
  success: boolean;
  language?: string;
  runtimeEngine?: string;
  compileError?: string;
  isSimulated?: boolean;
  consoleOutput?: string[];
  stdout: string;
  executionTimeMs: number;
  memoryEstimateKb: number;
  testResults: Array<{
    id?: string;
    description: string;
    input: string;
    expected: string;
    actual: string;
    passed: boolean;
    durationMs?: number;
    isEdgeCase?: boolean;
    error?: string;
  }>;
  totalPassed: number;
  totalTests: number;
}

export interface IntegrityAuditEvent {
  id: string;
  timestamp: string;
  type: 'tab_blur' | 'clipboard_paste' | 'acoustic_spike' | 'motion_anomaly' | 'keystroke_burst';
  severity: 'low' | 'medium' | 'high';
  details: string;
}

export interface IntegrityReport {
  trustIndex: number; // 0 - 100
  status: 'Verified Authenticity' | 'Minor Anomalies' | 'Recruiter Review Advised';
  events: IntegrityAuditEvent[];
  stats: {
    tabSwitches: number;
    pasteCount: number;
    acousticSpikes: number;
    motionAnomalies: number;
    humanTypingCadenceScore: number;
  };
}

export class OnlineInterviewService {
  /**
   * Generates a tailored question pool based on the candidate's resume, verified skills, and role brief.
   * Maps each question to a specific panel interviewer for multi-agent panel mode.
   */
  public buildLocalCrossExaminationQuestions(
    candidate: Candidate | null,
    brief: HiringBrief | null,
    roundType: 'system_design' | 'coding' | 'behavioral' | 'technical' = 'technical'
  ): OnlineInterviewQuestion[] {
    if (!candidate) return [];
    const results: OnlineInterviewQuestion[] = [];
    const report = candidate.digital_profile_report || null;
    const roleTitle = brief?.job_title || candidate.detected_title || candidate.role || 'this role';

    // 1. Inspected GitHub repositories (original builds first)
    if (report?.recentRepos && report.recentRepos.length > 0) {
      const originalRepos = report.recentRepos.filter((r) => !r.isFork);
      const topRepos = (originalRepos.length > 0 ? originalRepos : report.recentRepos).slice(0, 2);
      topRepos.forEach((repo, idx) => {
        const lang = repo.language ? ` built with ${repo.language}` : '';
        const descSnippet = repo.description ? ` (${repo.description.slice(0, 90)})` : '';
        results.push({
          id: `q-xexam-gh-${candidate.candidate_id}-${idx}`,
          roundType,
          interviewerId: idx === 0 ? 'sarah' : 'elena',
          category: 'GitHub Repo Cross-Exam',
          isAdaptiveAI: true,
          isCrossExamination: true,
          sourceKind: 'github_repo',
          sourceLabel: `GitHub: ${repo.name}`,
          sourceEvidence: `${repo.language || 'Codebase'} · ${repo.stars}★${repo.isFork ? ' (fork)' : ' (original)'}${descSnippet}`,
          question: `In your GitHub repository "${repo.name}"${lang}${descSnippet}, why did you choose that architecture over a simpler alternative, and what broke first when you pushed edge cases or higher load?`,
          contextHint: 'Listen for real design trade-offs, concrete bottlenecks, bugs encountered, and measurable results—not generic textbook patterns.',
          expectedKeyPoints: [
            `Specific architectural choice in ${repo.name} and rejected alternatives`,
            'Real failure mode, bug, or performance bottleneck encountered',
            'How the candidate verified, tested, or mitigated the issue',
          ],
          suggestedFollowUps: [
            `If "${repo.name}" suddenly saw 10x traffic tomorrow, which component fails first and what exact fix would you ship first?`,
          ],
          depthProbeOnVague: `Stay inside "${repo.name}" for a second—name one specific file, library, or bottleneck that gave you trouble and what metric proved your fix worked.`,
          adaptiveRationale: `Grounded directly in inspected GitHub repo "${repo.name}" to distinguish hands-on engineering from high-level claims.`,
        });
      });
    }

    // 2. Unverified resume claims / missing role skills
    const unverifiedSkills = report?.claimVerification?.unverifiedResumeSkills || [];
    const gapTarget = unverifiedSkills[0] || candidate.missing_skills?.[0];
    if (gapTarget) {
      const isUnverifiedClaim = Boolean(unverifiedSkills[0]);
      results.push({
        id: `q-xexam-gap-${candidate.candidate_id}`,
        roundType,
        interviewerId: 'marcus',
        category: isUnverifiedClaim ? 'Claim Verification Gap' : 'Role Skill Gap Probe',
        isAdaptiveAI: true,
        isCrossExamination: true,
        sourceKind: 'resume_gap',
        sourceLabel: isUnverifiedClaim ? `Unverified Claim: ${gapTarget}` : `Resume Gap: ${gapTarget}`,
        sourceEvidence: isUnverifiedClaim
          ? `Listed on resume but not evidenced in inspected public GitHub repositories.`
          : `Required for ${roleTitle} but not clearly demonstrated in resume highlights.`,
        question: isUnverifiedClaim
          ? `Your resume lists experience with ${gapTarget}, though we didn't see matching public code evidence. Walk through a specific production issue you solved with ${gapTarget}—what went wrong and how did you debug it?`
          : `${roleTitle} requires strong hands-on depth in ${gapTarget}, which isn't prominent on your resume. How have you handled ${gapTarget} in practice, or how would you ramp safely without risking production reliability?`,
        contextHint: 'Check for authentic ownership, concrete troubleshooting steps, and honest scope boundaries rather than vague buzzwords.',
        expectedKeyPoints: [
          `Concrete scenario or failure involving ${gapTarget}`,
          'Clear distinction between what the candidate personally built vs. team support',
          'Pragmatic debugging or risk-mitigation steps',
        ],
        suggestedFollowUps: [
          `What is one subtle pitfall with ${gapTarget} that usually catches engineers off guard in production?`,
        ],
        depthProbeOnVague: `Can you narrow that down to one real incident involving ${gapTarget}—what was the error symptom, root cause, and rollback/fix?`,
        adaptiveRationale: isUnverifiedClaim
          ? `Verifies claimed skill "${gapTarget}" lacking public repository evidence.`
          : `Probes key role gap "${gapTarget}" before panel consensus.`,
      });
    }

    // 3. LinkedIn / digital profile concern or resume work highlight claim
    const liConcern = report?.cons?.[0];
    const workClaim = candidate.work_highlights?.[0];
    if (liConcern || workClaim) {
      const isLinkedInConcern = Boolean(liConcern);
      results.push({
        id: `q-xexam-li-${candidate.candidate_id}`,
        roundType,
        interviewerId: 'marcus',
        category: isLinkedInConcern ? 'LinkedIn / Profile Audit' : 'Resume Bullet Cross-Exam',
        isAdaptiveAI: true,
        isCrossExamination: true,
        sourceKind: isLinkedInConcern ? 'linkedin_claim' : 'resume_project',
        sourceLabel: isLinkedInConcern ? 'Profile Signal Check' : 'Resume Bullet Claim',
        sourceEvidence: (liConcern || workClaim || '').slice(0, 180),
        question: isLinkedInConcern
          ? `Our profile review noted: "${liConcern}". Could you give context on that pattern and point to the most substantial end-to-end system you personally owned recently?`
          : `You highlighted: "${(workClaim || '').slice(0, 130)}". What was your exact personal contribution versus the rest of the team, and what metric didn't improve the way you expected?`,
        contextHint: 'Probe personal ownership, measurable outcomes, and candid reflection on what did not go as planned.',
        expectedKeyPoints: [
          'Clear personal ownership boundaries',
          'Concrete baseline vs. after-state metrics',
          'Candid reflection on trade-offs or misses',
        ],
        suggestedFollowUps: [
          'If you rebuilt that system from scratch today with half the time, what would you drop first?',
        ],
        depthProbeOnVague: 'Forget the summary pitch—what exact decision did *you* own personally, and what number moved because of it?',
        adaptiveRationale: isLinkedInConcern
          ? 'Addresses specific digital profile regularity or depth concern noted by the Profile Inspector.'
          : 'Cross-examines the top claimed resume impact bullet for real ownership.',
      });
    }

    return results.slice(0, 4);
  }

  public generateQuestionPool(
    candidate: Candidate | null,
    brief: HiringBrief | null,
    roundType: 'system_design' | 'coding' | 'behavioral' | 'technical' = 'technical'
  ): OnlineInterviewQuestion[] {
    const basePool = this.buildBaseQuestionPool(candidate, brief, roundType);
    const crossExam = this.buildLocalCrossExaminationQuestions(candidate, brief, roundType);
    if (crossExam.length === 0) return basePool;

    // Keep coding starter challenge first so the IDE initializes cleanly
    if (roundType === 'coding') {
      return [...basePool, ...crossExam.slice(0, 2)];
    }

    // Feed up to 2 targeted GitHub/LinkedIn/Resume-Gap cross-exam questions into the live panel queue
    return [...crossExam.slice(0, 2), ...basePool];
  }

  private buildBaseQuestionPool(
    candidate: Candidate | null,
    brief: HiringBrief | null,
    roundType: 'system_design' | 'coding' | 'behavioral' | 'technical' = 'technical'
  ): OnlineInterviewQuestion[] {
    const adaptive = detectCandidateAdaptiveDomain({
      detectedTitle: candidate?.detected_title,
      role: candidate?.role,
      extractedSkills: candidate?.extracted_skills,
      skillScores: candidate?.skill_scores,
      resumeText: candidate?.resume_text,
      workHighlights: candidate?.work_highlights,
      briefTitle: brief?.job_title,
      briefRequirements: brief?.requirements,
    });
    const roleTitle = adaptive.effectiveFocusRole || brief?.job_title || candidate?.role || 'Software Engineer';
    const primarySkill =
      adaptive.matchedStackTags[0] ||
      candidate?.extracted_skills?.[0] ||
      Object.keys(candidate?.skill_scores || {})[0] ||
      'System Architecture';
    const secondarySkill =
      adaptive.matchedStackTags[1] ||
      candidate?.extracted_skills?.[1] ||
      Object.keys(candidate?.skill_scores || {})[1] ||
      'Scalability';
    const missingSkill = candidate?.missing_skills?.[0] || 'Distributed Concurrency';

    switch (roundType) {
      case 'system_design':
        return [
          {
            id: 'q-sd-1',
            roundType: 'system_design',
            interviewerId: 'sarah',
            category: `${adaptive.domainLabel} · Architecture`,
            question: `Based on your background in ${primarySkill} and ${secondarySkill} (${roleTitle}), how would you architect a low-latency, fault-tolerant production pipeline handling 50,000 requests/sec with p99 latency < 50ms?`,
            contextHint:
              'Focus on horizontal partitioning, caching invalidation, backpressure handling, and graceful degradation under traffic spikes.',
            expectedKeyPoints: [
              'Sharding and database/index partitioning strategy',
              'Multi-tier caching and invalidation policies',
              'Backpressure, message queues, and asynchronous processing',
              'Circuit breaker patterns and graceful degradation',
            ],
            suggestedFollowUps: [
              'How would you handle a thundering herd problem if the primary cache or inference node fails?',
              'What metrics and SLOs would you monitor to protect this p99 SLA?',
            ],
          },
          {
            id: 'q-sd-2',
            roundType: 'system_design',
            interviewerId: 'elena',
            category: 'Data Consistency & Concurrency',
            question: `Describe your approach to managing eventual consistency and distributed locking in ${adaptive.domainLabel} systems requiring high throughput across regions.`,
            contextHint: 'Contrast two-phase commit (2PC) with Saga patterns and idempotent API design.',
            expectedKeyPoints: [
              'Saga orchestration vs choreography',
              'Idempotency keys on write endpoints',
              'Optimistic concurrency control with version stamps',
              'Reconciliation workflows and dead-letter queues',
            ],
            suggestedFollowUps: [
              'If a compensating transaction in a Saga fails halfway, what is your automated recovery playbook?',
              'How do you avoid deadlock with distributed locks under partition?',
            ],
          },
        ];

      case 'coding':
        if (adaptive.domain === 'ml_ai') {
          return [
            {
              id: 'q-code-ml-1',
              roundType: 'coding',
              interviewerId: 'sarah',
              category: 'AI / RAG Retrieval · Adapted from Resume',
              isAdaptiveAI: true,
              adaptiveRationale: adaptive.adaptationReason,
              question: `Implement deduplicateChunks(chunks, threshold) for a RAG pipeline: given retrieved chunks { id, score, embedding }, sort descending by relevance score and greedily keep chunks whose cosine similarity with all already-selected chunks is strictly below threshold.`,
              contextHint: 'Compute dot(a, b) / (norm(a) * norm(b)) safely, treating zero-norm vectors as similarity 0.',
              expectedKeyPoints: [
                'Descending sort by relevance score',
                'Cosine similarity guard against zero-norm embeddings',
                'Greedy pairwise filtering preserving diverse semantic context',
              ],
              suggestedFollowUps: [
                'How does Maximal Marginal Relevance (MMR) generalize this greedy threshold filter?',
                'At 10M vectors, how would you move beyond brute-force pairwise cosine checks?',
              ],
              codeLanguage: 'typescript',
              starterCode: `interface RagChunk {
  id: string;
  score: number;
  embedding: number[];
}

function deduplicateChunks(chunks: RagChunk[], threshold: number): string[] {
  // Sort chunks descending by score and greedily filter by cosine similarity < threshold
  return [];
}`,
              starterTemplates: {
                javascript: `function deduplicateChunks(chunks, threshold) {
  // Sort chunks descending by score and greedily filter by cosine similarity < threshold
  return [];
}`,
              },
              testCases: [
                {
                  id: 'ml-rag-1',
                  input: '3 chunks (2 near-collinear, 1 orthogonal), threshold=0.9',
                  expected: '["c2","c3"]',
                  description: 'Drops near-duplicate chunk below highest relevance score',
                  isEdgeCase: false,
                  runnerCode: `const actual = deduplicateChunks([
  { id: 'c1', score: 0.8, embedding: [1, 0] },
  { id: 'c2', score: 0.95, embedding: [0.99, 0.05] },
  { id: 'c3', score: 0.7, embedding: [0, 1] }
], 0.9);
return { actual: JSON.stringify(actual), passed: actual.length === 2 && actual[0] === 'c2' && actual[1] === 'c3' };`,
                },
                {
                  id: 'ml-rag-2',
                  input: 'Zero-norm vector + valid vector',
                  expected: '["b","a"]',
                  description: 'Zero-norm vector guard avoids NaN division',
                  isEdgeCase: true,
                  runnerCode: `const actual = deduplicateChunks([
  { id: 'a', score: 0.5, embedding: [0, 0] },
  { id: 'b', score: 0.9, embedding: [1, 0] }
], 0.9);
return { actual: JSON.stringify(actual), passed: actual.length === 2 && actual[0] === 'b' && actual[1] === 'a' };`,
                },
              ],
            },
            {
              id: 'q-code-ml-2',
              roundType: 'coding',
              interviewerId: 'elena',
              category: 'Numerical ML Stability · Adapted from Resume',
              isAdaptiveAI: true,
              adaptiveRationale: adaptive.adaptationReason,
              question: `Implement softmaxCrossEntropy(logitsBatch, targets) using the numerically stable Log-Sum-Exp max-shift trick so large logits (e.g. 1000) never overflow to Infinity/NaN.`,
              contextHint: 'Subtract rowMax = Math.max(...row) before calling Math.exp on each logit.',
              expectedKeyPoints: [
                'Log-Sum-Exp stability trick',
                'Safe handling of negative and large logits',
                'Batch mean averaging',
              ],
              suggestedFollowUps: ['Why does raw softmax overflow in fp16 during Transformer training?'],
              codeLanguage: 'typescript',
              starterCode: `function softmaxCrossEntropy(logitsBatch: number[][], targets: number[]): number {
  return 0;
}`,
              starterTemplates: {
                javascript: `function softmaxCrossEntropy(logitsBatch, targets) {
  return 0;
}`,
              },
              testCases: [
                {
                  id: 'ml-loss-1',
                  input: '([[1000, 1000]], [0])',
                  expected: '0.69315',
                  description: 'Large logits do not overflow',
                  isEdgeCase: false,
                  runnerCode: `const actual = softmaxCrossEntropy([[1000, 1000]], [0]);
return { actual: String(actual), passed: Math.abs(actual - 0.69315) < 0.002 };`,
                },
              ],
            },
          ];
        }

        if (adaptive.domain === 'data_science') {
          return [
            {
              id: 'q-code-ds-1',
              roundType: 'coding',
              interviewerId: 'sarah',
              category: 'Statistical Anomaly Detection · Adapted from Resume',
              isAdaptiveAI: true,
              adaptiveRationale: adaptive.adaptationReason,
              question: `Implement detectAnomalies(series, zThreshold): impute null entries with the valid-value mean, compute population mean/std, and return 0-based indices where |(x - mean) / std| >= zThreshold.`,
              contextHint: 'Guard against empty series, all-null arrays, and zero standard deviation.',
              expectedKeyPoints: [
                'Mean imputation prior to variance calculation',
                'Population standard deviation sigma = sqrt(sum((x - mean)^2) / n)',
                'Zero-variance edge guard returning []',
              ],
              suggestedFollowUps: ['When would MAD (median absolute deviation) outperform Z-score here?'],
              codeLanguage: 'typescript',
              starterCode: `function detectAnomalies(series: (number | null)[], zThreshold: number): number[] {
  return [];
}`,
              starterTemplates: {
                javascript: `function detectAnomalies(series, zThreshold) {
  return [];
}`,
              },
              testCases: [
                {
                  id: 'ds-z-1',
                  input: '([10, 12, null, 11, 45, 10], 1.8)',
                  expected: '[4]',
                  description: 'Flags upper-tail anomaly after mean imputation',
                  isEdgeCase: false,
                  runnerCode: `const actual = detectAnomalies([10, 12, null, 11, 45, 10], 1.8);
return { actual: JSON.stringify(actual), passed: actual.length === 1 && actual[0] === 4 };`,
                },
                {
                  id: 'ds-z-2',
                  input: '([null, null], 2.0)',
                  expected: '[]',
                  description: 'All-null edge case',
                  isEdgeCase: true,
                  runnerCode: `const actual = detectAnomalies([null, null], 2.0);
return { actual: JSON.stringify(actual), passed: Array.isArray(actual) && actual.length === 0 };`,
                },
              ],
            },
          ];
        }

        if (adaptive.domain === 'frontend_ui') {
          return [
            {
              id: 'q-code-fe-1',
              roundType: 'coding',
              interviewerId: 'elena',
              category: 'UI State & Event Coalescing · Adapted from Resume',
              isAdaptiveAI: true,
              adaptiveRationale: adaptive.adaptationReason,
              question: `Implement EventCoalescer<T>(waitMs) with trigger(val, nowMs), cancel(), and poll(nowMs) returning the settled value only when nowMs - lastTriggerMs >= waitMs.`,
              contextHint: 'Keep timer state pure and deterministic based on passed timestamps.',
              expectedKeyPoints: [
                'Latest trigger resets debounce deadline',
                'Poll consumes value once per settled window',
                'Cancel clears buffered payload cleanly',
              ],
              suggestedFollowUps: ['How would you add maxWait starvation protection for fast typists?'],
              codeLanguage: 'typescript',
              starterCode: `class EventCoalescer<T> {
  constructor(waitMs: number) {}
  trigger(val: T, nowMs: number): void {}
  cancel(): void {}
  poll(nowMs: number): T | null { return null; }
}`,
              starterTemplates: {
                javascript: `class EventCoalescer {
  constructor(waitMs) {}
  trigger(val, nowMs) {}
  cancel() {}
  poll(nowMs) { return null; }
}`,
              },
              testCases: [
                {
                  id: 'fe-deb-1',
                  input: 'waitMs=200: trigger @0, trigger @150, poll @350',
                  expected: '"react"',
                  description: 'Resets timer and returns final settled input',
                  isEdgeCase: false,
                  runnerCode: `const d = new EventCoalescer(200);
d.trigger('re', 0);
const early = d.poll(100);
d.trigger('react', 150);
const mid = d.poll(300);
const done = d.poll(350);
return { actual: JSON.stringify([early, mid, done]), passed: early === null && mid === null && done === 'react' };`,
                },
              ],
            },
          ];
        }

        return [
          {
            id: 'q-code-1',
            roundType: 'coding',
            interviewerId: 'sarah',
            category: 'Backend Caching & Data Structures · Adapted from Resume',
            isAdaptiveAI: adaptive.adaptationSource === 'resume_stack',
            adaptiveRationale: adaptive.adaptationReason,
            question: `Implement an LRU (Least Recently Used) Cache with O(1) time complexity for both get() and put() operations.`,
            contextHint: 'Use a hash map combined with a doubly linked list to achieve O(1) operations.',
            expectedKeyPoints: [
              'Doubly linked list for node ordering',
              'Hash map for O(1) key-to-node lookup',
              'Eviction logic when capacity is exceeded',
              'Thread safety and concurrency locking consideration',
            ],
            suggestedFollowUps: [
              'How would you adapt this for multi-threaded access without global lock contention?',
              'What happens if we need TTL (time-to-live) expiration alongside LRU eviction?',
            ],
            codeLanguage: 'typescript',
            starterCode: `class DLinkedNode {
  key: number;
  value: number;
  prev: DLinkedNode | null = null;
  next: DLinkedNode | null = null;

  constructor(key = 0, value = 0) {
    this.key = key;
    this.value = value;
  }
}

class LRUCache {
  private capacity: number;
  private cache: Map<number, DLinkedNode>;
  private head: DLinkedNode;
  private tail: DLinkedNode;

  constructor(capacity: number) {
    this.capacity = Math.max(0, capacity);
    this.cache = new Map();
    this.head = new DLinkedNode();
    this.tail = new DLinkedNode();
    this.head.next = this.tail;
    this.tail.prev = this.head;
  }

  get(key: number): number {
    const node = this.cache.get(key);
    if (!node) return -1;
    this.remove(node);
    this.addToHead(node);
    return node.value;
  }

  put(key: number, value: number): void {
    if (this.capacity <= 0) return;
    const existing = this.cache.get(key);
    if (existing) {
      existing.value = value;
      this.remove(existing);
      this.addToHead(existing);
      return;
    }
    const node = new DLinkedNode(key, value);
    this.cache.set(key, node);
    this.addToHead(node);
    if (this.cache.size > this.capacity) {
      const lru = this.tail.prev!;
      this.remove(lru);
      this.cache.delete(lru.key);
    }
  }

  private remove(node: DLinkedNode): void {
    if (node.prev) node.prev.next = node.next;
    if (node.next) node.next.prev = node.prev;
  }

  private addToHead(node: DLinkedNode): void {
    node.prev = this.head;
    node.next = this.head.next;
    if (this.head.next) this.head.next.prev = node;
    this.head.next = node;
  }
}`,
            starterTemplates: {
              javascript: `class DLinkedNode {
  constructor(key = 0, value = 0) {
    this.key = key;
    this.value = value;
    this.prev = null;
    this.next = null;
  }
}

class LRUCache {
  constructor(capacity) {
    this.capacity = Math.max(0, capacity);
    this.cache = new Map();
    this.head = new DLinkedNode();
    this.tail = new DLinkedNode();
    this.head.next = this.tail;
    this.tail.prev = this.head;
  }

  get(key) {
    const node = this.cache.get(key);
    if (!node) return -1;
    this._remove(node);
    this._addToHead(node);
    return node.value;
  }

  put(key, value) {
    if (this.capacity <= 0) return;
    const existing = this.cache.get(key);
    if (existing) {
      existing.value = value;
      this._remove(existing);
      this._addToHead(existing);
      return;
    }
    const node = new DLinkedNode(key, value);
    this.cache.set(key, node);
    this._addToHead(node);
    if (this.cache.size > this.capacity) {
      const lru = this.tail.prev;
      this._remove(lru);
      this.cache.delete(lru.key);
    }
  }

  _remove(node) {
    if (node.prev) node.prev.next = node.next;
    if (node.next) node.next.prev = node.prev;
  }

  _addToHead(node) {
    node.prev = this.head;
    node.next = this.head.next;
    if (this.head.next) this.head.next.prev = node;
    this.head.next = node;
  }
}`,
            },
            testCases: [
              {
                id: 'lru-core-1',
                input: 'LRUCache(2): put(1, 1), put(2, 2), get(1)',
                expected: '1',
                description: 'Basic put and O(1) retrieve',
                isEdgeCase: false,
                runnerCode: `const cache = new LRUCache(2);
cache.put(1, 1);
cache.put(2, 2);
const out = cache.get(1);
return { actual: String(out), passed: out === 1 };`,
              },
              {
                id: 'lru-core-2',
                input: 'LRUCache(2): put(1,1), put(2,2), get(1), put(3,3), get(2)',
                expected: '-1',
                description: 'LRU eviction after key 1 refresh evicts key 2',
                isEdgeCase: false,
                runnerCode: `const cache = new LRUCache(2);
cache.put(1, 1);
cache.put(2, 2);
cache.get(1);
cache.put(3, 3);
const out = cache.get(2);
return { actual: String(out), passed: out === -1 };`,
              },
              {
                id: 'lru-edge-update',
                input: 'LRUCache(2): put(1,10), put(2,20), put(1,99), put(3,30), get(1), get(2)',
                expected: '99, -1',
                description: 'Updating existing key refreshes recency before eviction',
                isEdgeCase: true,
                runnerCode: `const cache = new LRUCache(2);
cache.put(1, 10);
cache.put(2, 20);
cache.put(1, 99);
cache.put(3, 30);
const g1 = cache.get(1);
const g2 = cache.get(2);
return { actual: g1 + ', ' + g2, passed: g1 === 99 && g2 === -1 };`,
              },
              {
                id: 'lru-edge-zero-cap',
                input: 'LRUCache(0): put(5, 50), get(5)',
                expected: '-1',
                description: 'Zero-capacity guard safely returns -1 without crashing',
                isEdgeCase: true,
                runnerCode: `const cache = new LRUCache(0);
cache.put(5, 50);
const out = cache.get(5);
return { actual: String(out), passed: out === -1 };`,
              },
            ],
          },
          {
            id: 'q-code-2',
            roundType: 'coding',
            interviewerId: 'elena',
            category: 'Real-time Streaming & Processing',
            question: `Write a rate limiter class SlidingWindowRateLimiter that enforces sliding window rate limits (e.g., 5 requests per 60 seconds) with bounded timestamp eviction.`,
            contextHint: 'Ensure sliding window timestamps at exact boundary `now - windowSeconds` are evicted cleanly and memory stays bounded.',
            expectedKeyPoints: [
              'Bounded memory usage with expired timestamp eviction',
              'Exact boundary handling on window rollover',
              'Out-of-order or burst edge-case safety',
            ],
            suggestedFollowUps: ['How does this scale across multiple worker threads or cluster nodes?'],
            codeLanguage: 'typescript',
            starterCode: `class SlidingWindowRateLimiter {
  private windowSeconds: number;
  private maxRequests: number;
  private timestamps: number[] = [];

  constructor(windowSeconds = 60, maxRequests = 5) {
    this.windowSeconds = windowSeconds;
    this.maxRequests = Math.max(0, maxRequests);
  }

  allowRequest(currentTimeSec = Date.now() / 1000): boolean {
    while (
      this.timestamps.length > 0 &&
      this.timestamps[0] <= currentTimeSec - this.windowSeconds
    ) {
      this.timestamps.shift();
    }
    if (this.timestamps.length < this.maxRequests) {
      this.timestamps.push(currentTimeSec);
      return true;
    }
    return false;
  }
}`,
            starterTemplates: {
              javascript: `class SlidingWindowRateLimiter {
  constructor(windowSeconds = 60, maxRequests = 5) {
    this.windowSeconds = windowSeconds;
    this.maxRequests = Math.max(0, maxRequests);
    this.timestamps = [];
  }

  allowRequest(currentTimeSec = Date.now() / 1000) {
    while (
      this.timestamps.length > 0 &&
      this.timestamps[0] <= currentTimeSec - this.windowSeconds
    ) {
      this.timestamps.shift();
    }
    if (this.timestamps.length < this.maxRequests) {
      this.timestamps.push(currentTimeSec);
      return true;
    }
    return false;
  }
}`,
            },
            testCases: [
              {
                id: 'rl-core-burst',
                input: '5 requests at t=100s',
                expected: '5 allowed (true)',
                description: 'Burst within maxRequests quota limit',
                isEdgeCase: false,
                runnerCode: `const rl = new SlidingWindowRateLimiter(60, 5);
const outcomes = [0, 1, 2, 3, 4].map(() => rl.allowRequest(100));
const passed = outcomes.every(Boolean);
return { actual: outcomes.filter(Boolean).length + '/5 allowed', passed };`,
              },
              {
                id: 'rl-core-reject',
                input: '5 requests at t=100s, 6th request at t=110s',
                expected: 'false (rejected)',
                description: 'Rejects 6th request exceeding sliding window quota',
                isEdgeCase: false,
                runnerCode: `const rl = new SlidingWindowRateLimiter(60, 5);
for (let i = 0; i < 5; i++) rl.allowRequest(100);
const sixth = rl.allowRequest(110);
return { actual: String(sixth), passed: sixth === false };`,
              },
              {
                id: 'rl-edge-boundary',
                input: '5 requests at t=100s, 6th request at exact boundary t=160s',
                expected: 'true (window expired)',
                description: 'Exact boundary timestamp rollover (t = 100 + 60) allows request',
                isEdgeCase: true,
                runnerCode: `const rl = new SlidingWindowRateLimiter(60, 5);
for (let i = 0; i < 5; i++) rl.allowRequest(100);
const atBoundary = rl.allowRequest(160);
return { actual: String(atBoundary), passed: atBoundary === true };`,
              },
              {
                id: 'rl-edge-zero-quota',
                input: 'SlidingWindowRateLimiter(60, 0): allowRequest(10)',
                expected: 'false',
                description: 'Zero-quota rate limiter rejects all traffic cleanly',
                isEdgeCase: true,
                runnerCode: `const rl = new SlidingWindowRateLimiter(60, 0);
const allowed = rl.allowRequest(10);
return { actual: String(allowed), passed: allowed === false };`,
              },
            ],
          },
        ];

      case 'behavioral':
        return [
          {
            id: 'q-beh-1',
            roundType: 'behavioral',
            interviewerId: 'marcus',
            category: 'Leadership & Conflict Resolution',
            question: `Tell me about a time when you strongly disagreed with a tech lead or product manager regarding an architectural or feature deadline decision. How did you handle the discussion, and what was the resolution?`,
            contextHint:
              'Structure your answer using Situation, Task, Action, Result (STAR). Highlight constructive empathy, objective data, and commitment to the final outcome.',
            expectedKeyPoints: [
              'Grounding arguments in objective data and technical benchmarks',
              'Active listening to trade-offs (time-to-market vs technical debt)',
              'Reaching a collaborative compromise or disagree-and-commit',
              'Post-decision reflection and long-term team relationship',
            ],
            suggestedFollowUps: [
              'Looking back, would you approach the discussion any differently today?',
              'How did that decision affect the engineering velocity of the team over the next 6 months?',
            ],
          },
          {
            id: 'q-beh-2',
            roundType: 'behavioral',
            interviewerId: 'marcus',
            category: 'Incident Management & Accountability',
            question: `Describe a severe production outage or bug that you were responsible for or led the resolution on. How did you triage the issue, communicate with stakeholders, and prevent recurrence?`,
            contextHint: 'Focus on blameless post-mortems, root cause analysis (5 Whys), and tangible preventative guardrails.',
            expectedKeyPoints: [
              'Immediate containment vs long-term fix',
              'Transparent stakeholder communication cadence',
              'Blameless root cause analysis (RCA)',
              'Automated prevention guardrails (CI checks, canary deployments, alerts)',
            ],
            suggestedFollowUps: ['What was the most important cultural takeaway for your team after that incident?'],
          },
        ];

      case 'technical':
      default:
        return [
          {
            id: 'q-tech-1',
            roundType: 'technical',
            interviewerId: 'sarah',
            category: `${primarySkill} Internals & Deep-Dive`,
            question: `In your work with ${primarySkill}, what were the most challenging performance bottlenecks you encountered, and how did you diagnose and solve them?`,
            contextHint:
              'Discuss profiling tools, memory leak diagnosis, garbage collection or GIL behavior, and latency reduction.',
            expectedKeyPoints: [
              'Specific profiling tools used (e.g. cProfile, py-spy, FlameGraphs, Valgrind)',
              'Root cause diagnosis (memory allocations, blocking I/O, lock contention)',
              'Concrete mitigation and before/after performance numbers',
            ],
            suggestedFollowUps: [
              `How did you ensure that future code changes wouldn't regress that performance gain?`,
              `What are the trade-offs of this optimization in terms of code complexity and onboarding?`,
            ],
          },
          {
            id: 'q-tech-2',
            roundType: 'technical',
            interviewerId: 'marcus',
            category: `${missingSkill} Verification`,
            question: `Our team relies heavily on ${missingSkill}. What hands-on experience or conceptual knowledge do you have in this area, and how would you ramp up quickly?`,
            contextHint:
              'Be honest about baseline knowledge, draw parallels from related tools you know, and outline a structured 30-day learning plan.',
            expectedKeyPoints: [
              'Transparent self-awareness of current familiarity level',
              'Transferable conceptual mental models from related technologies',
              'Proactive learning roadmap and rapid prototyping approach',
            ],
            suggestedFollowUps: [
              'Can you describe how you recently learned a brand-new technical framework from scratch under a deadline?',
            ],
          },
          {
            id: 'q-tech-3',
            roundType: 'technical',
            interviewerId: 'elena',
            category: 'Testing & Continuous Delivery',
            question: `How do you design a comprehensive testing strategy for microservices (unit, integration, contract, and end-to-end testing) without slowing down daily deployment frequency?`,
            contextHint: 'Discuss test pyramid, mock servers, contract testing (Pact), and canary deployments.',
            expectedKeyPoints: [
              'Pyramid distribution prioritizing fast unit tests and contract tests',
              'Hermetic testing environments with ephemeral containers',
              'Automated canary rollouts with automated rollbacks on error rate spike',
            ],
            suggestedFollowUps: ['How do you prevent flaky integration tests from eroding team confidence in CI?'],
          },
        ];
    }
  }

  /**
   * Non-simulated local fallback used only if the backend Node VM runner is unreachable
   * or when a non-JS/TS language is chosen. Never invents passing test results.
   */
  public executeSandboxCode(
    code: string,
    language: string = 'typescript',
    testCases?: Array<{
      id?: string;
      input: string;
      expected: string;
      description: string;
      isEdgeCase?: boolean;
    }>
  ): SandboxExecutionResult {
    const cleanLang = (language || 'typescript').toLowerCase();
    const cases = testCases || [];
    const results = cases.map((tc, idx) => ({
      id: tc.id || `tc-${idx + 1}`,
      description: tc.description,
      input: tc.input,
      expected: tc.expected,
      actual:
        cleanLang === 'typescript' || cleanLang === 'javascript'
          ? 'Backend sandbox server unreachable — retry Run Code.'
          : `Real execution is active for TypeScript/JavaScript (selected: ${cleanLang.toUpperCase()}).`,
      passed: false,
      durationMs: 0,
      isEdgeCase: Boolean(tc.isEdgeCase),
    }));

    return {
      success: false,
      language: cleanLang,
      runtimeEngine: 'Offline Notice Guard',
      compileError:
        cleanLang === 'typescript' || cleanLang === 'javascript'
          ? 'Could not reach /api/ai/code-sandbox/run.'
          : `Selected runtime (${cleanLang.toUpperCase()}) requires TypeScript or JavaScript for real VM execution.`,
      isSimulated: false,
      stdout: [
        `[Sandbox Notice — ${cleanLang.toUpperCase()}]`,
        cleanLang === 'typescript' || cleanLang === 'javascript'
          ? `>>> Unable to reach server VM runner. Ensure the backend dev server is running.`
          : `>>> Real unit test execution runs on TypeScript and JavaScript. Switch Language to TypeScript or JavaScript to run live assertions.`,
      ].join('\n'),
      executionTimeMs: 0,
      memoryEstimateKb: 0,
      testResults: results,
      totalPassed: 0,
      totalTests: results.length,
    };
  }

  /**
   * Calculates comprehensive integrity trust index and generates an audit report.
   */
  public calculateIntegrityReport(events: IntegrityAuditEvent[]): IntegrityReport {
    let baseTrust = 100;
    let tabSwitches = 0;
    let pasteCount = 0;
    let acousticSpikes = 0;
    let motionAnomalies = 0;

    events.forEach((evt) => {
      if (evt.type === 'tab_blur') {
        tabSwitches += 1;
        baseTrust -= evt.severity === 'high' ? 8 : 4;
      } else if (evt.type === 'clipboard_paste') {
        pasteCount += 1;
        baseTrust -= evt.severity === 'high' ? 6 : 3;
      } else if (evt.type === 'acoustic_spike') {
        acousticSpikes += 1;
        baseTrust -= 3;
      } else if (evt.type === 'motion_anomaly') {
        motionAnomalies += 1;
        baseTrust -= 2;
      }
    });

    const finalTrust = Math.max(45, Math.min(100, Math.round(baseTrust)));
    let status: IntegrityReport['status'] = 'Verified Authenticity';
    if (finalTrust < 75) status = 'Recruiter Review Advised';
    else if (finalTrust < 90) status = 'Minor Anomalies';

    return {
      trustIndex: finalTrust,
      status,
      events,
      stats: {
        tabSwitches,
        pasteCount,
        acousticSpikes,
        motionAnomalies,
        humanTypingCadenceScore: Math.max(70, Math.min(98, 100 - pasteCount * 4)),
      },
    };
  }

  /**
   * Evaluates a candidate's answer against the question's rubric criteria,
   * producing competency scores, feedback, strengths, and dynamic follow-up prompts.
   */
  public evaluateAnswer(
    question: OnlineInterviewQuestion,
    answer: string,
    candidate: Candidate | null,
    sandboxResult?: SandboxExecutionResult | null
  ): CandidateAnswerEvaluation {
    const trimmed = answer.trim();
    const words = trimmed.split(/\s+/).filter(Boolean);
    const wordCount = words.length;

    // Detect technical keywords and expected key points
    const matchedKeyPoints = question.expectedKeyPoints.filter((kp) => {
      const tokens = kp.toLowerCase().split(/\s+/).filter((t) => t.length > 3);
      return tokens.some((t) => answer.toLowerCase().includes(t));
    });

    const keyPointCoverage =
      question.expectedKeyPoints.length > 0
        ? matchedKeyPoints.length / question.expectedKeyPoints.length
        : 0.5;

    // Determine baseline score
    let baseScore = 5;
    if (wordCount < 15) {
      baseScore = 4;
    } else if (wordCount < 40) {
      baseScore = 6;
    } else if (wordCount < 90) {
      baseScore = 8;
    } else {
      baseScore = 9;
    }

    if (keyPointCoverage >= 0.75) {
      baseScore = Math.min(10, baseScore + 1);
    } else if (keyPointCoverage < 0.25 && baseScore > 6) {
      baseScore -= 1;
    }

    // Ground score in REAL unit test execution pass rate when sandbox output is available
    if (sandboxResult && sandboxResult.totalTests > 0) {
      const passRate = sandboxResult.totalPassed / sandboxResult.totalTests;
      if (sandboxResult.compileError) {
        baseScore = Math.min(baseScore, 4);
      } else if (passRate === 1) {
        baseScore = Math.max(baseScore, 9);
      } else if (passRate >= 0.5) {
        baseScore = Math.min(7, Math.max(5, Math.round(4 + passRate * 4)));
      } else {
        baseScore = Math.min(5, Math.max(3, Math.round(3 + passRate * 4)));
      }
    }

    const technicalDepth = Math.min(10, Math.max(3, Math.round(baseScore * 0.95 + keyPointCoverage * 1.5)));
    const problemSolvingSpeed = Math.min(10, Math.max(3, Math.round(baseScore + (wordCount > 50 ? 0.5 : -0.5))));
    const systemArchitecture =
      question.roundType === 'system_design'
        ? Math.min(10, Math.max(4, Math.round(baseScore * 1.05)))
        : Math.min(10, Math.max(4, Math.round(baseScore * 0.9)));
    const communicationClarity = wordCount >= 30 && wordCount <= 200 ? 9 : wordCount < 20 ? 5 : 8;
    const cultureAndLeadership = question.roundType === 'behavioral' ? Math.min(10, baseScore + 1) : 8;

    const strengths: string[] = [];
    const growthAreas: string[] = [];

    if (sandboxResult && sandboxResult.totalTests > 0) {
      if (sandboxResult.success) {
        strengths.push(
          `Verified ${sandboxResult.totalPassed}/${sandboxResult.totalTests} real VM unit tests in ${sandboxResult.executionTimeMs}ms.`
        );
      } else {
        const failed = sandboxResult.testResults.filter((t) => !t.passed);
        growthAreas.push(
          `Real sandbox execution failed ${failed.length}/${sandboxResult.totalTests} tests${
            failed[0] ? ` (e.g., ${failed[0].description}: got ${failed[0].actual})` : ''
          }.`
        );
      }
    }

    if (keyPointCoverage >= 0.5) {
      strengths.push(`Directly addressed core architectural criteria: ${matchedKeyPoints.slice(0, 2).join('; ')}`);
    }
    if (wordCount >= 40) {
      strengths.push('Provided concrete engineering rationale and structured explanation of trade-offs.');
    }
    if (technicalDepth >= 8) {
      strengths.push('Exhibited authoritative domain familiarity with production-grade edge cases.');
    }

    if (strengths.length === 0) {
      strengths.push('Clear baseline understanding of the question premise.');
    }

    if (keyPointCoverage < 0.5) {
      const missing = question.expectedKeyPoints.find((kp) => !matchedKeyPoints.includes(kp));
      if (missing) {
        growthAreas.push(`Could deepen explanation around: ${missing}`);
      }
    }
    if (wordCount < 30 && !sandboxResult) {
      growthAreas.push('Expand response with specific metrics, architecture topologies, or past production outcomes.');
    }

    // Pick follow-up question
    const followUp =
      question.suggestedFollowUps && question.suggestedFollowUps.length > 0
        ? question.suggestedFollowUps[Math.floor(Math.random() * question.suggestedFollowUps.length)]
        : undefined;

    let feedback = '';
    if (baseScore >= 9) {
      feedback = 'Exemplary answer. Detailed technical grasp, structured trade-off considerations, and high clarity.';
    } else if (baseScore >= 7) {
      feedback = 'Solid response with clear understanding. Probing into edge-case recovery will elevate it to staff-level.';
    } else {
      feedback = 'Adequate foundational response, but lacked concrete production metrics and deeper system resilience considerations.';
    }

    const panelist = AI_PANEL_INTERVIEWERS.find((p) => p.id === question.interviewerId);
    const interviewerReaction = panelist
      ? `${panelist.name} noted: "${baseScore >= 8 ? 'Strong articulation of trade-offs that align with our high-scale standards.' : 'Appreciate the baseline response, but I want to push deeper into failure recovery.'}"`
      : undefined;

    return {
      score: baseScore,
      ratings: {
        technicalDepth,
        problemSolvingSpeed,
        systemArchitecture,
        communicationClarity,
        cultureAndLeadership,
      },
      strengths,
      growthAreas,
      feedback,
      followUpQuestion: followUp,
      technicalDepthObservation: `Candidate demonstrated ${technicalDepth >= 8 ? 'advanced' : 'proficient'} mastery with ${wordCount} words spoken${
        sandboxResult ? ` and ${sandboxResult.totalPassed}/${sandboxResult.totalTests} real tests passing` : ''
      }.`,
      interviewerReaction,
    };
  }

  /**
   * Generates a complete standardized evaluation report from the completed session.
   */
  public generateFinalReport(
    candidate: Candidate,
    brief: HiringBrief | null,
    history: Array<{
      question: OnlineInterviewQuestion;
      answer: string;
      evaluation: CandidateAnswerEvaluation;
      timestamp: number;
    }>,
    sessionDurationMinutes: number = 25,
    integrityTrustScore: number = 98,
    options?: {
      id?: string;
      roundLabel?: string;
      autoNotes?: AutoInterviewNoteItem[];
      conclusion?: InterviewConclusionSummary;
      recruiterScratchpad?: string;
      durationSeconds?: number;
    }
  ): InterviewRoundFeedback {
    const builtBaseline =
      !options?.autoNotes || !options?.conclusion
        ? buildLocalInterviewNotesAndConclusion({
            candidate,
            brief,
            history,
            existingNotes: options?.autoNotes,
            roundLabel: options?.roundLabel || 'Online AI Technical Interview',
            durationSeconds: options?.durationSeconds ?? sessionDurationMinutes * 60,
            integrityTrustScore,
            recruiterScratchpad: options?.recruiterScratchpad,
          })
        : null;

    const finalAutoNotes = options?.autoNotes || builtBaseline?.autoNotes || [];
    const finalConclusion = options?.conclusion || builtBaseline?.conclusion;

    const avgScore =
      finalConclusion?.compositeScore ??
      (history.length > 0
        ? Math.round((history.reduce((sum, h) => sum + h.evaluation.score, 0) / history.length) * 10)
        : 80);

    const avgRatings: InterviewCompetencyScores = {
      technicalDepth: Math.round(
        history.reduce((sum, h) => sum + h.evaluation.ratings.technicalDepth, 0) / Math.max(1, history.length)
      ),
      problemSolvingSpeed: Math.round(
        history.reduce((sum, h) => sum + h.evaluation.ratings.problemSolvingSpeed, 0) / Math.max(1, history.length)
      ),
      systemArchitecture: Math.round(
        history.reduce((sum, h) => sum + h.evaluation.ratings.systemArchitecture, 0) / Math.max(1, history.length)
      ),
      communicationClarity: Math.round(
        history.reduce((sum, h) => sum + h.evaluation.ratings.communicationClarity, 0) / Math.max(1, history.length)
      ),
      cultureAndLeadership: Math.round(
        history.reduce((sum, h) => sum + h.evaluation.ratings.cultureAndLeadership, 0) / Math.max(1, history.length)
      ),
    };

    let verdict: InterviewRecommendationType =
      finalConclusion?.recommendedOutcome || 'Hire';
    if (!finalConclusion) {
      if (avgScore >= 90) verdict = 'Strong Hire';
      else if (avgScore >= 78) verdict = 'Hire';
      else if (avgScore >= 68) verdict = 'Lean Hire';
      else verdict = 'Lean No Hire';
    }

    let calibratedLevel =
      finalConclusion?.calibratedLevel || 'L5 / Senior Software Engineer';
    if (!finalConclusion) {
      if (avgScore >= 90) calibratedLevel = 'L6 / Staff / Principal Track';
      else if (avgScore < 75) calibratedLevel = 'L4 / Mid-Level Software Engineer';
    }

    const standardizedReport: StandardizedEvaluationReport = {
      executiveSummary:
        finalConclusion?.finalConclusion ||
        `${candidate.name} completed an interactive online AI interview session with the 3-agent technical committee (Dr. Sarah Lin, Marcus Reynolds, Elena Rostova) for the ${brief?.job_title || candidate.role} position. Demonstrating a composite interview score of ${avgScore}/100 and an integrity trust index of ${integrityTrustScore}%, the candidate calibrated at ${calibratedLevel}.`,
      calibratedLevel,
      hiringVerdict: verdict,
      compositeScore: avgScore,
      confidenceScorePercent: Math.min(98, Math.round(integrityTrustScore * 0.95)),
      coreStrengths:
        finalConclusion && finalConclusion.keyStrengths.length > 0
          ? finalConclusion.keyStrengths.map((s, idx) => ({
              title: `Strength ${idx + 1}`,
              evidence: s,
              signalStrength: avgScore >= 85 ? 'Exceptional' : 'Strong',
            }))
          : [
              {
                title: 'Direct Architectural & Technical Rigor',
                evidence: `Consistently demonstrated clear mental models across ${history.length} evaluated interview topics with panel consensus.`,
                signalStrength: avgScore >= 85 ? 'Exceptional' : 'Strong',
              },
            ],
      riskFactorsOrGaps:
        finalConclusion && finalConclusion.areasToProbeOrRisks.length > 0
          ? finalConclusion.areasToProbeOrRisks.map((r) => ({
              concern: r,
              context: 'Flagged during automated session conclusion synthesis.',
              severity: avgScore < 75 ? 'High' : 'Medium',
              mitigation: 'Probe specifically during debrief or next panel round.',
            }))
          : avgScore < 80
            ? [
                {
                  concern: 'Edge Case & Disaster Recovery Depth',
                  context:
                    'Candidate answers focused on the happy path; probe deeper on fallback handling during follow-up.',
                  severity: 'Medium',
                  mitigation: 'Pair candidate with a senior architect during final technical debrief.',
                },
              ]
            : [],
      competencyEvaluations: [
        {
          competency: 'Technical Depth',
          score: avgRatings.technicalDepth,
          benchmark: 'Senior Bar: 7.5+',
          verdict: avgRatings.technicalDepth >= 8 ? 'Exceeds Bar' : 'Meets Bar',
          observations: `Scored ${avgRatings.technicalDepth}/10 across live problem challenges.`,
        },
        {
          competency: 'System Architecture',
          score: avgRatings.systemArchitecture,
          benchmark: 'Senior Bar: 7.0+',
          verdict: avgRatings.systemArchitecture >= 8 ? 'Exceeds Bar' : 'Meets Bar',
          observations: `Scored ${avgRatings.systemArchitecture}/10 in distributed topologies and scaling.`,
        },
        {
          competency: 'Communication & Synergy',
          score: avgRatings.communicationClarity,
          benchmark: 'Senior Bar: 7.0+',
          verdict: avgRatings.communicationClarity >= 8 ? 'Exceeds Bar' : 'Meets Bar',
          observations: `Articulate, structured prose with strong collaborative tone (${avgRatings.communicationClarity}/10).`,
        },
      ],
      questionDeepDives: history.map((h, i) => ({
        topic: `Q${i + 1}: ${h.question.category}`,
        candidateResponseSummary: h.answer.length > 120 ? `${h.answer.slice(0, 117)}...` : h.answer,
        technicalTradeoffsNoted: h.evaluation.strengths[0] || 'Clear baseline reasoning',
        verdict: `${h.evaluation.score}/10 — ${h.evaluation.feedback.split('.')[0]}`,
      })),
      onboardingFocusAreas: [
        `Complete deep-dive into internal ${brief?.job_title || 'engineering'} service mesh and event buses within Week 1.`,
        'Establish initial benchmark deliverable targeting end of Month 1 to validate end-to-end service delivery velocity.',
      ],
      recommendedNextSteps:
        finalConclusion?.recommendedNextSteps?.join(' ') ||
        (verdict === 'Strong Hire' || verdict === 'Hire'
          ? `Advance candidate to final executive/offer review. Performance comfortably exceeds bar for ${calibratedLevel}.`
          : `Conduct targeted secondary screen on specific gap competencies before extending offer.`),
      generatedAt: new Date().toLocaleString(),
      engineVersion: finalConclusion?.engine || 'AI Online Multi-Agent Panel Interviewer v4.2',
    };

    const fallbackRawNotes = history
      .map((h, i) => `[Q${i + 1} (${h.question.interviewerId || 'AI'}): ${h.question.question}]\nAns: ${h.answer}\nScore: ${h.evaluation.score}/10`)
      .join('\n\n');

    return {
      id: options?.id || `fb-online-${Date.now()}`,
      candidateId: candidate.candidate_id,
      candidateName: candidate.name,
      interviewerName: 'AI Virtual Committee (Sarah Lin, Marcus Reynolds, Elena Rostova)',
      interviewerRole: 'Multi-Agent Technical Hiring Panel',
      roundName: options?.roundLabel || 'Online Live AI Technical & Multi-Agent Committee Interview',
      roundType: 'technical',
      interviewDate: new Date().toISOString().split('T')[0],
      durationMinutes: sessionDurationMinutes,
      rawNotes: finalConclusion?.formattedNotesMarkdown || fallbackRawNotes,
      ratings: avgRatings,
      overallRecommendation: verdict,
      evaluationReport: standardizedReport,
      auto_notes: finalAutoNotes,
      conclusion: finalConclusion,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  }
}

export const onlineInterviewService = new OnlineInterviewService();
