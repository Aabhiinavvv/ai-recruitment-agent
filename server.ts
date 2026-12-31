import 'dotenv/config';
import crypto from 'crypto';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { requireAuth } from './src/middleware/auth.ts';
import type { AuthRequest } from './src/middleware/auth.ts';
import { adminAuth } from './src/lib/firebase-admin.ts';
import { getOrCreateUser } from './src/db/users.ts';
import {
  insertAuditEvent,
  loadWorkspaceRecords,
  seedWorkspaceRecords,
  upsertCandidates,
  upsertHiringBrief,
  upsertOutreachDrafts,
  upsertScheduledInterview,
} from './src/db/records.ts';
import {
  appendServerAuditLog,
  authorizeCompanyAuditAccess,
  formatServerAuditLogsCsv,
  isSafeAuditScopeId,
  queryServerAuditLogs,
  verifyServerAuditChain,
} from './src/services/serverAuditLogService.ts';
import type {
  AuditCategory,
  AuditSeverity,
} from './src/types/audit.ts';
import {
  completeGuestInviteSubmission,
  createGuestInviteRecord,
  getGuestInviteByToken,
  listFallbackInvitesByTokens,
  listGuestInvitesByUser,
  type GuestInviteRecord,
} from './src/db/guestInvites.ts';
import { analyzeResumeWithGemini } from './src/services/geminiResumeAnalyzer.ts';
import { summarizeInterviewWithGemini } from './src/services/geminiInterviewSummarizer.ts';
import { generateAdaptiveProbeWithGemini } from './src/services/geminiAdaptiveProber.ts';
import { generateCrossExamQuestionsWithGemini } from './src/services/geminiCrossExam.ts';
import {
  evaluatePrReviewWithGemini,
  runPrReviewCopilotWithGemini,
} from './src/services/geminiPrReview.ts';
import { runCrossRoundConsistencyWithGemini } from './src/services/geminiConsistencyCheck.ts';
import { generatePanelDebriefWithGemini } from './src/services/geminiPanelConsensus.ts';
import { runRoomControllerAndRubricAgent } from './src/services/geminiRubricAgent.ts';
import {
  evaluateGuestSubmissionWithGemini,
  generateGuestPortalSession,
  runGuestConductorProbe,
} from './src/services/geminiGuestPortalAgent.ts';
import { runFullPipelineAutopilotOrchestrator } from './src/services/geminiPipelineOrchestrator.ts';
import { runVoiceNotesSafetyAgentWithGemini } from './src/services/geminiVoiceNotesSafetyAgent.ts';
import { executeRealJsTsSandbox } from './src/services/codeSandboxRunner.ts';
import {
  generateExecutableEdgeTestsWithGemini,
  runCodeVerifierAgentWithGemini,
} from './src/services/geminiCodeVerifierAgent.ts';
import {
  analyzeProctorFrameWithGemini,
  generateRuntimeCodingProblem,
} from './src/services/geminiCodingPortalAgent.ts';
import {
  evaluateSystemDesignWhiteboardWithGemini,
  generateSystemDesignPromptWithGemini,
} from './src/services/geminiSystemDesignAgent.ts';
import {
  deleteCompanyProblemBankItem,
  findMatchingCustomProblemForArena,
  listCompanyProblemBank,
  maskHiddenTestResultsInExecution,
  replaceCompanyProblemBank,
  resolveServerTestCasesForSubmission,
  upsertCompanyProblemBankItem,
} from './src/services/problemBankStore.ts';
import {
  calculateAttemptPoints,
  detectCandidateAdaptiveDomain,
} from './src/services/codingRankingService.ts';
import {
  getAgentEvolutionState,
  hydrateAgentEvolutionState,
  listEvolutionOutcomeEvents,
  promoteEvolutionGeneration,
  recordEvolutionOutcomeEvent,
  resetAgentEvolutionToBaseline,
  rollbackEvolutionGeneration,
  runAgentEvolutionCycle,
  setAgentEvolutionMode,
  updateLearnedSkillAliasStatus,
} from './src/services/agentEvolutionEngine.ts';
import {
  runFollowUpEmailAgentWithGemini,
  runSideBySideComparisonAgentWithGemini,
} from './src/services/geminiDebriefFollowUpAgent.ts';
import { runAgentMeshDiagnostics } from './src/services/agentOrchestraDiagnostics.ts';
import {
  executeSevenAgentTalentSearch,
  listExecutionLogsHistory,
  listTalentSearchFeedback,
  recordTalentSearchFeedback,
  runTalentEvaluationFramework,
} from './src/services/talentSearchAgents.ts';
import { inspectCandidateDigitalProfile } from './src/services/profileInspectorAgent.ts';
import type {
  GuestAnswerRecord,
  GuestConsentRecord,
  GuestIntegrityEvent,
  GuestInviteSummary,
  GuestPortalSubmissionPayload,
  InterviewRoundFeedback,
} from './src/types/index.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function resolveDbUserId(req: AuthRequest): Promise<number> {
  if (!req.user?.uid) {
    throw new Error('Authenticated user identity missing.');
  }
  const dbUser = await getOrCreateUser(
    req.user.uid,
    req.user.email || '',
    typeof req.user.name === 'string' ? req.user.name : null
  );
  return dbUser.id;
}

function isValidGuestToken(token: unknown): token is string {
  return typeof token === 'string' && /^[A-Za-z0-9_-]{16,80}$/.test(token);
}

function toGuestInviteSummary(row: GuestInviteRecord): GuestInviteSummary {
  const isExpired = row.status === 'active' && new Date() > new Date(row.expiresAt);
  const status: GuestInviteSummary['status'] =
    row.status === 'completed' ? 'completed' : isExpired ? 'expired' : 'active';
  return {
    token: row.token,
    candidateId: row.candidateId,
    candidateName: row.candidateName,
    companyName: row.companyName,
    jobTitle: row.jobTitle,
    roundType: row.roundType,
    status,
    portalUrl: `/interview/guest/${row.token}`,
    expiresAt: new Date(row.expiresAt).toISOString(),
    submittedAt: row.submittedAt ? new Date(row.submittedAt).toISOString() : null,
    createdAt: new Date(row.createdAt).toISOString(),
    compositeScore:
      row.submissionPayload?.feedbackReport?.conclusion?.compositeScore ??
      row.submissionPayload?.feedbackReport?.evaluationReport?.compositeScore ??
      null,
    recommendedOutcome:
      row.submissionPayload?.feedbackReport?.conclusion?.recommendedOutcome ??
      row.submissionPayload?.feedbackReport?.overallRecommendation ??
      null,
    integrityTrustIndex: row.submissionPayload?.integrity?.trustIndex ?? null,
  };
}

function sendGeminiErrorResponse(
  res: express.Response,
  routeLabel: string,
  error: unknown,
  fallbackMessage: string
) {
  const message = error instanceof Error ? error.message : fallbackMessage;
  const isConfigOrKeyIssue =
    message.includes('not configured') ||
    message.includes('invalid or not set') ||
    message.includes('GEMINI_API_KEY');
  const isQuotaIssue = message.includes('429') || message.includes('RESOURCE_EXHAUSTED');
  const status = isConfigOrKeyIssue ? 503 : isQuotaIssue ? 429 : 500;

  if (status === 503) {
    console.warn(`${routeLabel} unavailable (${status}): ${message}`);
  } else {
    console.error(`${routeLabel} failed:`, error);
  }
  res.status(status).json({ error: message });
}

function extractAuditReqContext(req: express.Request): {
  ipAddress: string;
  userAgent: string;
} {
  const fwd = req.headers['x-forwarded-for'];
  const rawIp = Array.isArray(fwd)
    ? fwd[0]
    : typeof fwd === 'string'
      ? fwd.split(',')[0]
      : req.socket?.remoteAddress || 'unknown';
  const rawUa = typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : 'unknown';
  return {
    ipAddress: String(rawIp || 'unknown').trim().slice(0, 64),
    userAgent: rawUa.trim().slice(0, 180),
  };
}

function getBearerFromAuthHeader(req: express.Request): string {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.slice('Bearer '.length).trim();
  }
  return '';
}

async function recordServerRouteAudit(
  req: express.Request,
  params: {
    category: AuditCategory;
    severity?: AuditSeverity;
    action: string;
    subject: string;
    fallbackRole?: 'system' | 'candidate';
    metadata?: Record<string, unknown>;
  }
): Promise<void> {
  try {
    const ctx = extractAuditReqContext(req);
    const idTokenHeader =
      typeof req.headers['x-firebase-id-token'] === 'string'
        ? req.headers['x-firebase-id-token'].trim()
        : '';
    const candidateToken = idTokenHeader || getBearerFromAuthHeader(req);
    const requestedCompanyId =
      typeof req.headers['x-company-id'] === 'string'
        ? req.headers['x-company-id'].trim()
        : '';

    let targetScope = 'global-server';
    let actorUid = 'server-system';
    let actorEmail = 'server@talentflow.internal';
    let actorName = 'Server Middleware';
    let actorRole: 'admin' | 'recruiter' | 'interviewer' | 'system' | 'candidate' =
      params.fallbackRole || 'system';

    if (candidateToken && !req.path.startsWith('/api/gmail/')) {
      try {
        const decoded = await adminAuth.verifyIdToken(candidateToken);
        actorUid = decoded.uid;
        actorEmail = decoded.email || `${decoded.uid}@company.local`;
        actorName =
          (typeof decoded.name === 'string' && decoded.name.trim()) ||
          actorEmail.split('@')[0] ||
          'Team Member';

        if (isSafeAuditScopeId(requestedCompanyId)) {
          const authz = await authorizeCompanyAuditAccess({
            companyId: requestedCompanyId,
            uid: decoded.uid,
            email: decoded.email,
            bearerToken: candidateToken,
          });
          if (authz.allowed) {
            targetScope = requestedCompanyId;
            actorRole = authz.role;
            if (authz.displayName) actorName = authz.displayName;
          } else {
            targetScope = `personal-${decoded.uid}`;
          }
        } else {
          targetScope = `personal-${decoded.uid}`;
        }
      } catch {
        // Unauthenticated or Gmail OAuth token; log cleanly under isolated global-server scope
      }
    }

    await appendServerAuditLog({
      companyId: targetScope,
      actorUid,
      actorEmail,
      actorName,
      actorRole,
      category: params.category,
      severity: params.severity || 'info',
      source: 'server_route',
      action: params.action,
      subject: params.subject,
      httpMethod: req.method,
      endpoint: req.path,
      ipAddress: ctx.ipAddress,
      userAgent: ctx.userAgent,
      metadata: params.metadata,
    });
  } catch {
    // Non-blocking audit hook
  }
}

async function startServer() {
  const app = express();
  const port = Number(process.env.PORT || 3000);

  app.use(express.json({ limit: '10mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/agents/health', async (_req, res) => {
    try {
      const report = await runAgentMeshDiagnostics({ runLiveGeminiProbe: false });
      res.json(report);
    } catch (error) {
      console.error('GET /api/agents/health failed:', error);
      res.status(500).json({ error: 'Failed to check agent orchestra health.' });
    }
  });

  app.post('/api/agents/test', async (req, res) => {
    try {
      const report = await runAgentMeshDiagnostics({
        runLiveGeminiProbe: true,
        forceRefresh: Boolean(req.body?.forceRefresh),
      });
      res.json(report);
    } catch (error) {
      console.error('POST /api/agents/test failed:', error);
      res.status(500).json({ error: 'Failed to execute live agent diagnostics test.' });
    }
  });

  app.get('/api/workspace', requireAuth, async (req: AuthRequest, res) => {
    try {
      const userId = await resolveDbUserId(req);
      const workspace = await loadWorkspaceRecords(userId);
      res.json(workspace);
    } catch (error) {
      console.error('GET /api/workspace failed:', error);
      res.status(500).json({ error: 'Failed to load workspace records' });
    }
  });

  app.post('/api/workspace/seed', requireAuth, async (req: AuthRequest, res) => {
    try {
      const userId = await resolveDbUserId(req);
      const { brief, candidates, scheduledInterviews, outreachQueue, events, reset } =
        req.body || {};

      await seedWorkspaceRecords(
        userId,
        {
          brief: brief || null,
          candidates: Array.isArray(candidates) ? candidates : [],
          scheduledInterviews: Array.isArray(scheduledInterviews)
            ? scheduledInterviews
            : [],
          outreachQueue: Array.isArray(outreachQueue) ? outreachQueue : [],
          events: Array.isArray(events) ? events : [],
        },
        Boolean(reset)
      );

      const workspace = await loadWorkspaceRecords(userId);
      res.json(workspace);
    } catch (error) {
      console.error('POST /api/workspace/seed failed:', error);
      res.status(500).json({ error: 'Failed to seed workspace records' });
    }
  });

  app.put('/api/brief', requireAuth, async (req: AuthRequest, res) => {
    try {
      const userId = await resolveDbUserId(req);
      const { brief } = req.body || {};
      if (!brief) {
        res.status(400).json({ error: 'Missing brief payload' });
        return;
      }
      await upsertHiringBrief(userId, brief);
      res.json({ ok: true });
    } catch (error) {
      console.error('PUT /api/brief failed:', error);
      res.status(500).json({ error: 'Failed to save hiring brief' });
    }
  });

  app.put('/api/candidates', requireAuth, async (req: AuthRequest, res) => {
    try {
      const userId = await resolveDbUserId(req);
      const { candidates } = req.body || {};
      if (!Array.isArray(candidates)) {
        res.status(400).json({ error: 'Missing candidates array' });
        return;
      }
      await upsertCandidates(userId, candidates);
      res.json({ ok: true, count: candidates.length });
    } catch (error) {
      console.error('PUT /api/candidates failed:', error);
      res.status(500).json({ error: 'Failed to save candidates' });
    }
  });

  app.post('/api/interviews', requireAuth, async (req: AuthRequest, res) => {
    try {
      const userId = await resolveDbUserId(req);
      const { interview } = req.body || {};
      if (!interview || !interview.id) {
        res.status(400).json({ error: 'Missing interview payload' });
        return;
      }
      await upsertScheduledInterview(userId, interview);
      res.json({ ok: true });
    } catch (error) {
      console.error('POST /api/interviews failed:', error);
      res.status(500).json({ error: 'Failed to save scheduled interview' });
    }
  });

  app.put('/api/outreach', requireAuth, async (req: AuthRequest, res) => {
    try {
      const userId = await resolveDbUserId(req);
      const { drafts } = req.body || {};
      if (!Array.isArray(drafts)) {
        res.status(400).json({ error: 'Missing drafts array' });
        return;
      }
      await upsertOutreachDrafts(userId, drafts);
      res.json({ ok: true, count: drafts.length });
    } catch (error) {
      console.error('PUT /api/outreach failed:', error);
      res.status(500).json({ error: 'Failed to save outreach drafts' });
    }
  });

  // ============================================================================
  // TAMPER-EVIDENT SERVER-SIDE AUDIT LOG LEDGER (SHA-256 HASH-CHAINED)
  // ============================================================================
  app.post('/api/audit-logs', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user?.uid;
      if (!uid) {
        res.status(401).json({ error: 'Unauthorized: Verified identity missing.' });
        return;
      }

      const bearerToken = getBearerFromAuthHeader(req);
      const { companyId, action, subject, category, severity, metadata } = req.body || {};

      const targetCompanyId = isSafeAuditScopeId(companyId)
        ? companyId.trim()
        : `personal-${uid}`;

      if (!action || typeof action !== 'string' || !action.trim()) {
        res.status(400).json({ error: 'Audit event action is required.' });
        return;
      }

      const authz = await authorizeCompanyAuditAccess({
        companyId: targetCompanyId,
        uid,
        email: req.user?.email,
        bearerToken,
      });

      if (!authz.allowed) {
        res.status(403).json({ error: authz.reason || 'Forbidden: Not an active company member.' });
        return;
      }

      const ctx = extractAuditReqContext(req);
      const verifiedEmail = req.user?.email || `${uid}@company.local`;
      const verifiedName =
        authz.displayName ||
        (typeof req.user?.name === 'string' && req.user.name.trim()) ||
        verifiedEmail.split('@')[0] ||
        'Team Member';

      const entry = await appendServerAuditLog({
        companyId: targetCompanyId,
        actorUid: uid,
        actorEmail: verifiedEmail,
        actorName: verifiedName,
        actorRole: authz.role,
        category,
        severity,
        source: 'client_action',
        action: action.trim(),
        subject: typeof subject === 'string' && subject.trim() ? subject.trim() : 'Workspace',
        httpMethod: req.method,
        endpoint: req.path,
        ipAddress: ctx.ipAddress,
        userAgent: ctx.userAgent,
        metadata: metadata && typeof metadata === 'object' ? metadata : undefined,
      });

      if (process.env.SQL_HOST) {
        void resolveDbUserId(req)
          .then((dbUserId) =>
            insertAuditEvent(dbUserId, {
              timestamp: new Date(entry.serverTimestamp).toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit',
              }),
              actor: entry.actorName,
              action: entry.action,
              subject: entry.subject,
            })
          )
          .catch(() => {});
      }

      res.status(201).json({ entry });
    } catch (error) {
      console.error('POST /api/audit-logs failed:', error);
      res.status(500).json({ error: 'Failed to append server-side audit log.' });
    }
  });

  app.get('/api/audit-logs', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user?.uid;
      if (!uid) {
        res.status(401).json({ error: 'Unauthorized: Verified identity missing.' });
        return;
      }

      const bearerToken = getBearerFromAuthHeader(req);
      const rawCompanyId = req.query.companyId;
      const targetCompanyId = isSafeAuditScopeId(rawCompanyId)
        ? rawCompanyId.trim()
        : `personal-${uid}`;

      const authz = await authorizeCompanyAuditAccess({
        companyId: targetCompanyId,
        uid,
        email: req.user?.email,
        bearerToken,
      });

      if (!authz.allowed) {
        res.status(403).json({ error: authz.reason || 'Forbidden: Not an active company member.' });
        return;
      }

      if (authz.role !== 'admin' && authz.role !== 'recruiter') {
        res.status(403).json({
          error: 'Forbidden: Full server-side audit logs are restricted to Recruiters and Admins.',
        });
        return;
      }

      const result = await queryServerAuditLogs(targetCompanyId, {
        search: typeof req.query.search === 'string' ? req.query.search : undefined,
        category: typeof req.query.category === 'string' ? req.query.category : undefined,
        severity: typeof req.query.severity === 'string' ? req.query.severity : undefined,
        source: typeof req.query.source === 'string' ? req.query.source : undefined,
        actorRole: typeof req.query.actorRole === 'string' ? req.query.actorRole : undefined,
        limit: typeof req.query.limit === 'string' ? Number(req.query.limit) : 120,
        offset: typeof req.query.offset === 'string' ? Number(req.query.offset) : 0,
      });

      res.json(result);
    } catch (error) {
      console.error('GET /api/audit-logs failed:', error);
      res.status(500).json({ error: 'Failed to query server-side audit logs.' });
    }
  });

  app.get('/api/audit-logs/verify', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user?.uid;
      if (!uid) {
        res.status(401).json({ error: 'Unauthorized: Verified identity missing.' });
        return;
      }

      const bearerToken = getBearerFromAuthHeader(req);
      const rawCompanyId = req.query.companyId;
      const targetCompanyId = isSafeAuditScopeId(rawCompanyId)
        ? rawCompanyId.trim()
        : `personal-${uid}`;

      const authz = await authorizeCompanyAuditAccess({
        companyId: targetCompanyId,
        uid,
        email: req.user?.email,
        bearerToken,
      });

      if (!authz.allowed || (authz.role !== 'admin' && authz.role !== 'recruiter')) {
        res.status(403).json({
          error: 'Forbidden: Audit chain verification requires Recruiter or Admin access.',
        });
        return;
      }

      const integrity = await verifyServerAuditChain(targetCompanyId);
      res.json({ integrity });
    } catch (error) {
      console.error('GET /api/audit-logs/verify failed:', error);
      res.status(500).json({ error: 'Failed to verify server audit hash chain.' });
    }
  });

  app.get('/api/audit-logs/export', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user?.uid;
      if (!uid) {
        res.status(401).json({ error: 'Unauthorized: Verified identity missing.' });
        return;
      }

      const bearerToken = getBearerFromAuthHeader(req);
      const rawCompanyId = req.query.companyId;
      const targetCompanyId = isSafeAuditScopeId(rawCompanyId)
        ? rawCompanyId.trim()
        : `personal-${uid}`;

      const authz = await authorizeCompanyAuditAccess({
        companyId: targetCompanyId,
        uid,
        email: req.user?.email,
        bearerToken,
      });

      if (!authz.allowed || (authz.role !== 'admin' && authz.role !== 'recruiter')) {
        res.status(403).json({
          error: 'Forbidden: Audit log compliance export requires Recruiter or Admin access.',
        });
        return;
      }

      const format = req.query.format === 'csv' ? 'csv' : 'json';
      const ctx = extractAuditReqContext(req);
      const verifiedEmail = req.user?.email || `${uid}@company.local`;
      const verifiedName =
        authz.displayName ||
        (typeof req.user?.name === 'string' && req.user.name.trim()) ||
        verifiedEmail.split('@')[0] ||
        'Team Member';

      await appendServerAuditLog({
        companyId: targetCompanyId,
        actorUid: uid,
        actorEmail: verifiedEmail,
        actorName: verifiedName,
        actorRole: authz.role,
        category: 'privacy_retention',
        severity: 'warning',
        source: 'server_route',
        action: `Exported tamper-evident server audit ledger (${format.toUpperCase()})`,
        subject: targetCompanyId,
        httpMethod: req.method,
        endpoint: req.path,
        ipAddress: ctx.ipAddress,
        userAgent: ctx.userAgent,
      });

      const snapshot = await queryServerAuditLogs(targetCompanyId, { limit: 250, offset: 0 });
      const dateStamp = new Date().toISOString().slice(0, 10);

      if (format === 'csv') {
        const csv = formatServerAuditLogsCsv(snapshot.entries);
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="server-audit-log-${targetCompanyId}-${dateStamp}.csv"`
        );
        res.send(csv);
        return;
      }

      const bundle = {
        exportFormat: 'talentflow-server-audit-ledger-v1',
        exportedAt: new Date().toISOString(),
        exportedBy: verifiedEmail,
        companyId: targetCompanyId,
        chainIntegrity: snapshot.integrity,
        entries: snapshot.entries,
      };
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="server-audit-log-${targetCompanyId}-${dateStamp}.json"`
      );
      res.send(JSON.stringify(bundle, null, 2));
    } catch (error) {
      console.error('GET /api/audit-logs/export failed:', error);
      res.status(500).json({ error: 'Failed to export server audit log archive.' });
    }
  });

  app.post('/api/audit', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user?.uid;
      const { event, companyId } = req.body || {};
      if (!uid || !event || !event.action) {
        res.status(400).json({ error: 'Missing audit event payload' });
        return;
      }
      const bearerToken = getBearerFromAuthHeader(req);
      const targetCompanyId = isSafeAuditScopeId(companyId)
        ? companyId.trim()
        : `personal-${uid}`;
      const authz = await authorizeCompanyAuditAccess({
        companyId: targetCompanyId,
        uid,
        email: req.user?.email,
        bearerToken,
      });
      if (!authz.allowed) {
        res.status(403).json({ error: authz.reason || 'Forbidden' });
        return;
      }
      const ctx = extractAuditReqContext(req);
      await appendServerAuditLog({
        companyId: targetCompanyId,
        actorUid: uid,
        actorEmail: req.user?.email || `${uid}@company.local`,
        actorName:
          authz.displayName ||
          (typeof event.actor === 'string' ? event.actor : 'Team Member'),
        actorRole: authz.role,
        source: 'client_action',
        action: String(event.action),
        subject: String(event.subject || 'Workspace'),
        httpMethod: req.method,
        endpoint: req.path,
        ipAddress: ctx.ipAddress,
        userAgent: ctx.userAgent,
      });

      if (process.env.SQL_HOST) {
        const userId = await resolveDbUserId(req);
        await insertAuditEvent(userId, event);
      }
      res.json({ ok: true });
    } catch (error) {
      console.error('POST /api/audit failed:', error);
      res.status(500).json({ error: 'Failed to save audit event' });
    }
  });

  app.post('/api/ai/resume-insights', async (req, res) => {
    try {
      const {
        candidateName,
        resumeText,
        targetRole,
        jobDescription,
        requiredSkills,
        experienceYears,
        educationSummary,
        overallScore,
      } = req.body || {};

      if (!resumeText || typeof resumeText !== 'string' || !resumeText.trim()) {
        res.status(400).json({ error: 'Resume text is required for AI analysis.' });
        return;
      }

      const insights = await analyzeResumeWithGemini({
        candidateName: typeof candidateName === 'string' ? candidateName : 'Candidate',
        resumeText,
        targetRole: typeof targetRole === 'string' ? targetRole : 'Software Engineer',
        jobDescription: typeof jobDescription === 'string' ? jobDescription : undefined,
        requiredSkills: Array.isArray(requiredSkills) ? requiredSkills : undefined,
        experienceYears: typeof experienceYears === 'string' ? experienceYears : undefined,
        educationSummary: typeof educationSummary === 'string' ? educationSummary : undefined,
        overallScore: typeof overallScore === 'number' ? overallScore : undefined,
      });

      void recordServerRouteAudit(req, {
        category: 'system_ai',
        action: `Server analyzed candidate resume via Gemini (${typeof targetRole === 'string' ? targetRole : 'Software Engineer'})`,
        subject: typeof candidateName === 'string' ? candidateName : 'Candidate',
      });

      res.json({ insights });
    } catch (error: unknown) {
      sendGeminiErrorResponse(
        res,
        'POST /api/ai/resume-insights',
        error,
        'Failed to generate AI resume insights.'
      );
    }
  });

  app.post('/api/ai/interview-conclusion', async (req, res) => {
    try {
      const {
        candidateName,
        targetRole,
        roundLabel,
        durationMinutes,
        integrityTrustScore,
        recruiterScratchpad,
        rawNotes,
        turns,
      } = req.body || {};

      const hasTurns = Array.isArray(turns) && turns.length > 0;
      const hasRaw = typeof rawNotes === 'string' && rawNotes.trim().length > 0;

      if (!hasTurns && !hasRaw) {
        res.status(400).json({
          error: 'Interview transcript turns or raw notes are required to generate notes and conclusion.',
        });
        return;
      }

      const result = await summarizeInterviewWithGemini({
        candidateName: typeof candidateName === 'string' ? candidateName : 'Candidate',
        targetRole: typeof targetRole === 'string' ? targetRole : 'Software Engineer',
        roundLabel: typeof roundLabel === 'string' ? roundLabel : 'Technical Interview',
        durationMinutes: typeof durationMinutes === 'number' ? durationMinutes : 25,
        integrityTrustScore:
          typeof integrityTrustScore === 'number' ? integrityTrustScore : undefined,
        recruiterScratchpad:
          typeof recruiterScratchpad === 'string' ? recruiterScratchpad : undefined,
        rawNotes: typeof rawNotes === 'string' ? rawNotes : undefined,
        turns: Array.isArray(turns) ? turns : undefined,
      });

      void recordServerRouteAudit(req, {
        category: 'interview_room',
        action: `Server generated AI interview conclusion (${typeof roundLabel === 'string' ? roundLabel : 'Technical Interview'})`,
        subject: typeof candidateName === 'string' ? candidateName : 'Candidate',
      });

      res.json(result);
    } catch (error: unknown) {
      sendGeminiErrorResponse(
        res,
        'POST /api/ai/interview-conclusion',
        error,
        'Failed to generate AI interview notes and conclusion.'
      );
    }
  });

  app.post('/api/ai/adaptive-probe', async (req, res) => {
    try {
      const {
        candidateName,
        targetRole,
        roundType,
        panelistName,
        panelistFocusArea,
        mode,
        currentQuestion,
        currentCategory,
        candidateAnswer,
        resumeExcerpt,
        resumeSummary,
        candidateSkills,
        missingSkills,
        previousTurns,
        nextPresetQuestion,
        githubReposSummary,
        linkedinClaimsSummary,
        resumeGapTargets,
        profileVerdictSummary,
        activeQuestionSource,
      } = req.body || {};

      if (typeof currentQuestion !== 'string' || !currentQuestion.trim()) {
        res.status(400).json({ error: 'Current interview question is required for adaptive probing.' });
        return;
      }

      const probeMode = mode === 'live_interject' ? 'live_interject' : 'submit_answer';
      if (
        probeMode === 'submit_answer' &&
        (typeof candidateAnswer !== 'string' || !candidateAnswer.trim())
      ) {
        res.status(400).json({ error: 'Candidate answer text is required for post-answer analysis.' });
        return;
      }

      const result = await generateAdaptiveProbeWithGemini({
        candidateName: typeof candidateName === 'string' ? candidateName : 'Candidate',
        targetRole: typeof targetRole === 'string' ? targetRole : 'Software Engineer',
        roundType: typeof roundType === 'string' ? roundType : 'technical',
        panelistName: typeof panelistName === 'string' ? panelistName : 'AI Panelist',
        panelistFocusArea:
          typeof panelistFocusArea === 'string' ? panelistFocusArea : undefined,
        mode: probeMode,
        currentQuestion,
        currentCategory: typeof currentCategory === 'string' ? currentCategory : 'Technical',
        candidateAnswer: typeof candidateAnswer === 'string' ? candidateAnswer : '',
        resumeExcerpt: typeof resumeExcerpt === 'string' ? resumeExcerpt : undefined,
        resumeSummary: typeof resumeSummary === 'string' ? resumeSummary : undefined,
        candidateSkills: Array.isArray(candidateSkills) ? candidateSkills : undefined,
        missingSkills: Array.isArray(missingSkills) ? missingSkills : undefined,
        previousTurns: Array.isArray(previousTurns) ? previousTurns : undefined,
        nextPresetQuestion:
          typeof nextPresetQuestion === 'string' ? nextPresetQuestion : undefined,
        githubReposSummary:
          typeof githubReposSummary === 'string' ? githubReposSummary.slice(0, 2200) : undefined,
        linkedinClaimsSummary:
          typeof linkedinClaimsSummary === 'string'
            ? linkedinClaimsSummary.slice(0, 1500)
            : undefined,
        resumeGapTargets: Array.isArray(resumeGapTargets)
          ? resumeGapTargets
              .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
              .slice(0, 10)
          : undefined,
        profileVerdictSummary:
          typeof profileVerdictSummary === 'string'
            ? profileVerdictSummary.slice(0, 400)
            : undefined,
        activeQuestionSource:
          typeof activeQuestionSource === 'string'
            ? activeQuestionSource.slice(0, 240)
            : undefined,
      });

      res.json(result);
    } catch (error: unknown) {
      sendGeminiErrorResponse(
        res,
        'POST /api/ai/adaptive-probe',
        error,
        'Failed to generate adaptive follow-up probe.'
      );
    }
  });

  app.post('/api/ai/cross-exam-questions', async (req, res) => {
    try {
      const body = req.body || {};
      const validRounds = new Set(['technical', 'system_design', 'coding', 'behavioral']);
      const roundType = validRounds.has(body.roundType) ? body.roundType : 'technical';

      const sanitizeStringArr = (val: unknown, maxLen = 10, maxChars = 240): string[] =>
        Array.isArray(val)
          ? val
              .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
              .slice(0, maxLen)
              .map((s) => s.trim().slice(0, maxChars))
          : [];

      const githubRepos = Array.isArray(body.githubRepos)
        ? body.githubRepos
            .filter((r: unknown) => r && typeof r === 'object' && typeof (r as { name?: unknown }).name === 'string')
            .slice(0, 8)
            .map((r: Record<string, unknown>) => ({
              name: String(r.name).trim().slice(0, 100),
              description: typeof r.description === 'string' ? r.description.slice(0, 240) : '',
              language: typeof r.language === 'string' ? r.language.slice(0, 40) : null,
              stars: typeof r.stars === 'number' && Number.isFinite(r.stars) ? r.stars : 0,
              isFork: Boolean(r.isFork),
              topics: sanitizeStringArr(r.topics, 6, 40),
            }))
        : [];

      const result = await generateCrossExamQuestionsWithGemini({
        candidateName:
          typeof body.candidateName === 'string' && body.candidateName.trim()
            ? body.candidateName.trim().slice(0, 120)
            : 'Candidate',
        targetRole:
          typeof body.targetRole === 'string' && body.targetRole.trim()
            ? body.targetRole.trim().slice(0, 120)
            : 'Software Engineer',
        roundType,
        githubUsername:
          typeof body.githubUsername === 'string' ? body.githubUsername.trim().slice(0, 60) : null,
        githubRepos,
        whatTheyBuilt: sanitizeStringArr(body.whatTheyBuilt, 6, 260),
        linkedinStatus:
          typeof body.linkedinStatus === 'string' ? body.linkedinStatus.slice(0, 40) : 'not_provided',
        linkedinSummary:
          typeof body.linkedinSummary === 'string' ? body.linkedinSummary.slice(0, 900) : '',
        verifiedSkills: sanitizeStringArr(body.verifiedSkills, 12, 60),
        unverifiedSkills: sanitizeStringArr(body.unverifiedSkills, 12, 60),
        missingSkills: sanitizeStringArr(body.missingSkills, 10, 60),
        profileCons: sanitizeStringArr(body.profileCons, 6, 220),
        profilePros: sanitizeStringArr(body.profilePros, 6, 220),
        workHighlights: sanitizeStringArr(body.workHighlights, 6, 260),
        resumeExcerpt:
          typeof body.resumeExcerpt === 'string' ? body.resumeExcerpt.slice(0, 3200) : '',
        customFocusNote:
          typeof body.customFocusNote === 'string' ? body.customFocusNote.slice(0, 400) : '',
      });

      res.json(result);
    } catch (error: unknown) {
      sendGeminiErrorResponse(
        res,
        'POST /api/ai/cross-exam-questions',
        error,
        'Failed to generate Resume & GitHub cross-examination questions.'
      );
    }
  });

  app.post('/api/ai/room-agent-score', async (req, res) => {
    try {
      const {
        candidateName,
        targetRole,
        roundType,
        currentQuestion,
        currentCategory,
        candidateAnswer,
        turnNumber,
        totalQuestions,
        integrityTrustScore,
        missingSkills,
        previousScores,
      } = req.body || {};

      if (typeof candidateAnswer !== 'string' || !candidateAnswer.trim()) {
        res.status(400).json({ error: 'Candidate answer text is required for live rubric scoring.' });
        return;
      }
      if (typeof currentQuestion !== 'string' || !currentQuestion.trim()) {
        res.status(400).json({ error: 'Current interview question is required.' });
        return;
      }

      const result = await runRoomControllerAndRubricAgent({
        candidateName: typeof candidateName === 'string' ? candidateName : 'Candidate',
        targetRole: typeof targetRole === 'string' ? targetRole : 'Software Engineer',
        roundType: typeof roundType === 'string' ? roundType : 'technical',
        currentQuestion,
        currentCategory: typeof currentCategory === 'string' ? currentCategory : 'Technical',
        candidateAnswer,
        turnNumber: typeof turnNumber === 'number' ? turnNumber : 1,
        totalQuestions: typeof totalQuestions === 'number' ? totalQuestions : 4,
        integrityTrustScore:
          typeof integrityTrustScore === 'number' ? integrityTrustScore : undefined,
        missingSkills: Array.isArray(missingSkills) ? missingSkills : undefined,
        previousScores: Array.isArray(previousScores) ? previousScores : undefined,
      });

      res.json(result);
    } catch (error: unknown) {
      sendGeminiErrorResponse(
        res,
        'POST /api/ai/room-agent-score',
        error,
        'Failed to score answer and run room controller agent.'
      );
    }
  });

  app.post('/api/ai/autopilot-orchestrator', async (req, res) => {
    try {
      const {
        companyName,
        jobTitle,
        requirements,
        jdApproved,
        cutoffScore,
        autoIssueGuestLinks,
        autoDraftOutreach,
        candidates,
        scheduledCount,
        overdueFollowUpCount,
      } = req.body || {};

      if (!Array.isArray(candidates) || candidates.length === 0) {
        res.status(400).json({
          error: 'At least one candidate is required to run the Multi-Agent Pipeline Orchestrator.',
        });
        return;
      }

      const result = await runFullPipelineAutopilotOrchestrator({
        companyName: typeof companyName === 'string' && companyName.trim() ? companyName.trim().slice(0, 120) : 'Anthropic Tech',
        jobTitle: typeof jobTitle === 'string' && jobTitle.trim() ? jobTitle.trim().slice(0, 120) : 'Software Engineer',
        requirements: typeof requirements === 'string' ? requirements : '',
        jdApproved: Boolean(jdApproved),
        cutoffScore: typeof cutoffScore === 'number' && Number.isFinite(cutoffScore) ? Math.max(40, Math.min(95, cutoffScore)) : 75,
        autoIssueGuestLinks: Boolean(autoIssueGuestLinks),
        autoDraftOutreach: Boolean(autoDraftOutreach),
        candidates,
        scheduledCount: typeof scheduledCount === 'number' ? scheduledCount : 0,
        overdueFollowUpCount: typeof overdueFollowUpCount === 'number' ? overdueFollowUpCount : 0,
      });

      void recordServerRouteAudit(req, {
        category: 'system_ai',
        action: `Executed server-side Multi-Agent Pipeline Orchestra (${candidates.length} candidates)`,
        subject: typeof jobTitle === 'string' && jobTitle.trim() ? jobTitle.trim().slice(0, 120) : 'Hiring Pipeline',
      });

      res.json(result);
    } catch (error: unknown) {
      sendGeminiErrorResponse(
        res,
        'POST /api/ai/autopilot-orchestrator',
        error,
        'Failed to run Multi-Agent Pipeline Orchestrator.'
      );
    }
  });

  app.post('/api/ai/talent-search', async (req, res) => {
    try {
      const {
        queryText,
        candidates,
        brief,
        explicitTopK,
        explicitMinYears,
        explicitMaxYears,
        explicitRequiredSkills,
        strictMandatoryFilter,
      } = req.body || {};

      if (!Array.isArray(candidates)) {
        res.status(400).json({ error: 'candidates array is required for 7-agent talent search.' });
        return;
      }

      const headerCompanyId =
        typeof req.headers['x-company-id'] === 'string' ? req.headers['x-company-id'] : null;

      const result = await executeSevenAgentTalentSearch({
        queryText: typeof queryText === 'string' ? queryText.slice(0, 800) : '',
        candidates,
        brief: brief || null,
        companyId: headerCompanyId,
        explicitTopK:
          typeof explicitTopK === 'number' && Number.isFinite(explicitTopK)
            ? Math.max(1, Math.min(50, Math.round(explicitTopK)))
            : undefined,
        explicitMinYears:
          typeof explicitMinYears === 'number' && Number.isFinite(explicitMinYears)
            ? Math.max(0, Math.min(40, explicitMinYears))
            : undefined,
        explicitMaxYears:
          explicitMaxYears === null
            ? null
            : typeof explicitMaxYears === 'number' && Number.isFinite(explicitMaxYears)
              ? Math.max(0, Math.min(40, explicitMaxYears))
              : undefined,
        explicitRequiredSkills: Array.isArray(explicitRequiredSkills)
          ? explicitRequiredSkills.map((s) => String(s)).filter(Boolean).slice(0, 20)
          : undefined,
        strictMandatoryFilter:
          typeof strictMandatoryFilter === 'boolean' ? strictMandatoryFilter : true,
      });

      void recordServerRouteAudit(req, {
        category: 'system_ai',
        action: `7-Agent Talent Search ("${result.parsedQuery.rawQuery.slice(0, 80)}") -> ${result.returnedCount}/${result.totalPoolCount} matched`,
        subject: result.parsedQuery.roleFocus || 'Talent Search',
        metadata: {
          runId: result.runId,
          eligibleCount: result.eligibleCount,
          filteredOutCount: result.filteredOutCount,
          evidenceGrounding: result.auditSummary.evidenceGroundingRatePercent,
        },
      });

      res.json(result);
    } catch (error: unknown) {
      sendGeminiErrorResponse(
        res,
        'POST /api/ai/talent-search',
        error,
        'Failed to execute 7-agent talent search.'
      );
    }
  });

  app.get('/api/ai/talent-search/logs', (_req, res) => {
    res.json({ runs: listExecutionLogsHistory() });
  });

  app.get('/api/ai/talent-search/feedback', (req, res) => {
    const queryKey = typeof req.query?.queryKey === 'string' ? req.query.queryKey : undefined;
    res.json({ feedback: listTalentSearchFeedback(queryKey) });
  });

  app.post('/api/ai/talent-search/feedback', (req, res) => {
    const {
      queryKey,
      queryText,
      candidateId,
      candidateName,
      verdict,
      reason,
      rankPosition,
      matchScore,
      reviewerName,
      reviewerRole,
    } = req.body || {};

    if (
      typeof queryKey !== 'string' ||
      !queryKey.trim() ||
      typeof candidateId !== 'string' ||
      !candidateId.trim() ||
      (verdict !== 'relevant' && verdict !== 'irrelevant')
    ) {
      res.status(400).json({ error: 'queryKey, candidateId, and verdict (relevant/irrelevant) are required.' });
      return;
    }

    const saved = recordTalentSearchFeedback({
      queryKey: queryKey.trim().slice(0, 64),
      queryText: typeof queryText === 'string' ? queryText.trim().slice(0, 400) : '',
      candidateId: candidateId.trim().slice(0, 64),
      candidateName: typeof candidateName === 'string' ? candidateName.trim().slice(0, 120) : candidateId,
      verdict,
      reason: typeof reason === 'string' ? reason.trim().slice(0, 240) : undefined,
      rankPosition: typeof rankPosition === 'number' ? rankPosition : undefined,
      matchScore: typeof matchScore === 'number' ? matchScore : undefined,
      reviewerName: typeof reviewerName === 'string' && reviewerName.trim() ? reviewerName.trim().slice(0, 100) : 'Recruiter',
      reviewerRole: typeof reviewerRole === 'string' && reviewerRole.trim() ? reviewerRole.trim().slice(0, 40) : 'recruiter',
    });

    const headerCompanyId =
      typeof req.headers['x-company-id'] === 'string' ? req.headers['x-company-id'] : null;
    recordEvolutionOutcomeEvent(headerCompanyId, {
      candidateId: saved.candidateId,
      candidateName: saved.candidateName,
      source: 'search_feedback',
      label: verdict === 'relevant' ? 1 : 0,
      actor: saved.reviewerName,
      note: `Marked search result ${verdict}${typeof saved.rankPosition === 'number' ? ` at rank #${saved.rankPosition}` : ''}`,
      features: {
        requiredSkillsScore: saved.matchScore ?? (verdict === 'relevant' ? 84 : 52),
        experienceDepthScore: saved.matchScore ?? (verdict === 'relevant' ? 80 : 54),
        semanticSimilarityScore: saved.matchScore ?? (verdict === 'relevant' ? 82 : 55),
        keywordMatchScore: saved.matchScore ?? (verdict === 'relevant' ? 78 : 50),
      },
    });

    void recordServerRouteAudit(req, {
      category: 'candidate_decision',
      action: `Recorded search relevance feedback (${verdict}) for ${saved.candidateName}`,
      subject: saved.candidateId,
    });

    res.json({ feedback: saved });
  });

  app.post('/api/ai/talent-search/evaluate', async (req, res) => {
    try {
      const { candidates, brief } = req.body || {};
      if (!Array.isArray(candidates)) {
        res.status(400).json({ error: 'candidates array is required to run evaluation framework.' });
        return;
      }
      const report = await runTalentEvaluationFramework({
        candidates,
        brief: brief || null,
      });
      res.json(report);
    } catch (error: unknown) {
      sendGeminiErrorResponse(
        res,
        'POST /api/ai/talent-search/evaluate',
        error,
        'Failed to run talent evaluation framework.'
      );
    }
  });

  // Candidate GitHub & LinkedIn Profile Inspector Agent
  app.post('/api/ai/inspect-profile', async (req, res) => {
    try {
      const {
        candidate,
        githubUrlOverride,
        linkedinUrlOverride,
        linkedinText,
        targetRole,
      } = req.body || {};

      if (!candidate || typeof candidate !== 'object' || typeof candidate.candidate_id !== 'string') {
        res.status(400).json({ error: 'candidate object with candidate_id is required.' });
        return;
      }

      const report = await inspectCandidateDigitalProfile({
        candidate: {
          candidate_id: String(candidate.candidate_id).slice(0, 120),
          name: typeof candidate.name === 'string' ? candidate.name.slice(0, 160) : 'Candidate',
          role: typeof candidate.role === 'string' ? candidate.role.slice(0, 160) : 'Engineer',
          detected_title:
            typeof candidate.detected_title === 'string' ? candidate.detected_title.slice(0, 160) : undefined,
          summary_excerpt:
            typeof candidate.summary_excerpt === 'string' ? candidate.summary_excerpt.slice(0, 800) : undefined,
          extracted_skills: Array.isArray(candidate.extracted_skills)
            ? candidate.extracted_skills.map((s: unknown) => String(s)).slice(0, 40)
            : [],
          resume_text:
            typeof candidate.resume_text === 'string' ? candidate.resume_text.slice(0, 6000) : '',
          digital_profile_sources: Array.isArray(candidate.digital_profile_sources)
            ? candidate.digital_profile_sources.slice(0, 8)
            : [],
        },
        githubUrlOverride:
          typeof githubUrlOverride === 'string' ? githubUrlOverride.slice(0, 300) : null,
        linkedinUrlOverride:
          typeof linkedinUrlOverride === 'string' ? linkedinUrlOverride.slice(0, 300) : null,
        linkedinText: typeof linkedinText === 'string' ? linkedinText.slice(0, 5000) : null,
        targetRole: typeof targetRole === 'string' ? targetRole.slice(0, 160) : null,
      });

      void recordServerRouteAudit(req, {
        category: 'system_ai',
        action: `Profile Inspector judged ${report.verdict} (${report.profileScore}/100, ${report.consistencySignals.cadence})`,
        subject: `${candidate.name || candidate.candidate_id} (${candidate.candidate_id})`,
        metadata: {
          githubStatus: report.dataSourceStatus.githubStatus,
          linkedinStatus: report.dataSourceStatus.linkedinStatus,
          engine: report.dataSourceStatus.analysisEngine,
        },
      });

      res.json({ report });
    } catch (error: unknown) {
      sendGeminiErrorResponse(
        res,
        'POST /api/ai/inspect-profile',
        error,
        'Failed to inspect candidate GitHub/LinkedIn profile.'
      );
    }
  });

  // Self-Adapting & Evolving Agent Routes
  app.get('/api/ai/agent-evolution', (req, res) => {
    const companyId =
      (typeof req.query?.companyId === 'string' ? req.query.companyId : null) ||
      (typeof req.headers['x-company-id'] === 'string' ? req.headers['x-company-id'] : null);
    res.json({
      state: getAgentEvolutionState(companyId),
      events: listEvolutionOutcomeEvents(companyId).slice(0, 60),
    });
  });

  app.post('/api/ai/agent-evolution/evolve', async (req, res) => {
    try {
      const { companyId, candidates, brief, actorName, triggerType } = req.body || {};
      const resolvedCompanyId =
        (typeof companyId === 'string' ? companyId : null) ||
        (typeof req.headers['x-company-id'] === 'string' ? req.headers['x-company-id'] : null);
      if (!Array.isArray(candidates)) {
        res.status(400).json({ error: 'candidates array is required to run an evolution cycle.' });
        return;
      }
      const feedback = listTalentSearchFeedback();
      const result = await runAgentEvolutionCycle({
        companyId: resolvedCompanyId,
        candidates,
        feedback,
        brief: brief || null,
        actorName: typeof actorName === 'string' ? actorName.slice(0, 100) : undefined,
        triggerType: triggerType === 'auto_feedback' ? 'auto_feedback' : 'manual',
      });

      void recordServerRouteAudit(req, {
        category: 'system_ai',
        action: `Agent Evolution Cycle ${result.newGeneration.versionLabel} (${result.newGeneration.gateDecision})`,
        subject: `Gen v${result.newGeneration.generation}`,
        metadata: {
          mode: result.state.mode,
          activeGeneration: result.state.activeGeneration,
          biasDelta: result.newGeneration.shadowMetrics.biasSwapMaxDelta,
        },
      });

      res.json({
        state: result.state,
        newGeneration: result.newGeneration,
        events: listEvolutionOutcomeEvents(resolvedCompanyId).slice(0, 60),
      });
    } catch (error: unknown) {
      sendGeminiErrorResponse(
        res,
        'POST /api/ai/agent-evolution/evolve',
        error,
        'Failed to run agent evolution cycle.'
      );
    }
  });

  app.post('/api/ai/agent-evolution/promote', (req, res) => {
    try {
      const { companyId, generation, reviewerName } = req.body || {};
      const resolvedCompanyId =
        (typeof companyId === 'string' ? companyId : null) ||
        (typeof req.headers['x-company-id'] === 'string' ? req.headers['x-company-id'] : null);
      const genNum = Number(generation);
      if (!Number.isInteger(genNum) || genNum < 1) {
        res.status(400).json({ error: 'Valid generation integer is required.' });
        return;
      }
      const state = promoteEvolutionGeneration(
        resolvedCompanyId,
        genNum,
        typeof reviewerName === 'string' ? reviewerName.slice(0, 100) : 'Recruiter'
      );
      void recordServerRouteAudit(req, {
        category: 'system_ai',
        action: `Promoted evolved agent generation v${genNum}`,
        subject: `Gen v${genNum}`,
      });
      res.json({ state, events: listEvolutionOutcomeEvents(resolvedCompanyId).slice(0, 60) });
    } catch (err: unknown) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to promote generation.' });
    }
  });

  app.post('/api/ai/agent-evolution/rollback', (req, res) => {
    try {
      const { companyId, generation, reviewerName } = req.body || {};
      const resolvedCompanyId =
        (typeof companyId === 'string' ? companyId : null) ||
        (typeof req.headers['x-company-id'] === 'string' ? req.headers['x-company-id'] : null);
      const genNum = Number(generation);
      if (!Number.isInteger(genNum) || genNum < 1) {
        res.status(400).json({ error: 'Valid generation integer is required.' });
        return;
      }
      const state = rollbackEvolutionGeneration(
        resolvedCompanyId,
        genNum,
        typeof reviewerName === 'string' ? reviewerName.slice(0, 100) : 'Recruiter'
      );
      void recordServerRouteAudit(req, {
        category: 'system_ai',
        action: `Rolled back evolved agent to generation v${genNum}`,
        subject: `Gen v${genNum}`,
      });
      res.json({ state, events: listEvolutionOutcomeEvents(resolvedCompanyId).slice(0, 60) });
    } catch (err: unknown) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to roll back generation.' });
    }
  });

  app.post('/api/ai/agent-evolution/mode', (req, res) => {
    const { companyId, mode } = req.body || {};
    const resolvedCompanyId =
      (typeof companyId === 'string' ? companyId : null) ||
      (typeof req.headers['x-company-id'] === 'string' ? req.headers['x-company-id'] : null);
    if (mode !== 'human_gated' && mode !== 'adaptive_auto') {
      res.status(400).json({ error: 'mode must be human_gated or adaptive_auto.' });
      return;
    }
    const state = setAgentEvolutionMode(resolvedCompanyId, mode);
    void recordServerRouteAudit(req, {
      category: 'system_ai',
      action: `Switched agent evolution mode to ${mode}`,
      subject: 'Agent Evolution Policy',
    });
    res.json({ state, events: listEvolutionOutcomeEvents(resolvedCompanyId).slice(0, 60) });
  });

  app.post('/api/ai/agent-evolution/alias', (req, res) => {
    const { companyId, alias, status, reviewerName } = req.body || {};
    const resolvedCompanyId =
      (typeof companyId === 'string' ? companyId : null) ||
      (typeof req.headers['x-company-id'] === 'string' ? req.headers['x-company-id'] : null);
    if (typeof alias !== 'string' || !alias.trim() || (status !== 'approved' && status !== 'rejected')) {
      res.status(400).json({ error: 'alias and status (approved/rejected) are required.' });
      return;
    }
    const state = updateLearnedSkillAliasStatus(
      resolvedCompanyId,
      alias.trim().slice(0, 40),
      status,
      typeof reviewerName === 'string' ? reviewerName.slice(0, 100) : 'Recruiter'
    );
    res.json({ state, events: listEvolutionOutcomeEvents(resolvedCompanyId).slice(0, 60) });
  });

  app.post('/api/ai/agent-evolution/outcome', (req, res) => {
    const { companyId, candidateId, candidateName, source, label, actor, note, features } = req.body || {};
    const resolvedCompanyId =
      (typeof companyId === 'string' ? companyId : null) ||
      (typeof req.headers['x-company-id'] === 'string' ? req.headers['x-company-id'] : null);
    if (
      typeof candidateId !== 'string' ||
      !candidateId.trim() ||
      (label !== 0 && label !== 1)
    ) {
      res.status(400).json({ error: 'candidateId and binary label (0 or 1) are required.' });
      return;
    }
    const safeSource =
      source === 'search_feedback' || source === 'human_approval' ? source : 'stage_decision';
    const state = recordEvolutionOutcomeEvent(resolvedCompanyId, {
      candidateId: candidateId.trim().slice(0, 64),
      candidateName: typeof candidateName === 'string' ? candidateName.slice(0, 120) : candidateId,
      source: safeSource,
      label,
      actor: typeof actor === 'string' ? actor.slice(0, 100) : 'Recruiter',
      note: typeof note === 'string' ? note.slice(0, 220) : '',
      features: {
        requiredSkillsScore: Number(features?.requiredSkillsScore) || (label === 1 ? 80 : 50),
        experienceDepthScore: Number(features?.experienceDepthScore) || (label === 1 ? 78 : 52),
        semanticSimilarityScore: Number(features?.semanticSimilarityScore) || (label === 1 ? 80 : 54),
        keywordMatchScore: Number(features?.keywordMatchScore) || (label === 1 ? 75 : 48),
      },
    });
    res.json({ state, events: listEvolutionOutcomeEvents(resolvedCompanyId).slice(0, 60) });
  });

  app.post('/api/ai/agent-evolution/reset', (req, res) => {
    const { companyId } = req.body || {};
    const resolvedCompanyId =
      (typeof companyId === 'string' ? companyId : null) ||
      (typeof req.headers['x-company-id'] === 'string' ? req.headers['x-company-id'] : null);
    const state = resetAgentEvolutionToBaseline(resolvedCompanyId);
    res.json({ state, events: [] });
  });

  app.post('/api/ai/agent-evolution/hydrate', (req, res) => {
    const { companyId, remoteState } = req.body || {};
    const resolvedCompanyId =
      (typeof companyId === 'string' ? companyId : null) ||
      (typeof req.headers['x-company-id'] === 'string' ? req.headers['x-company-id'] : null);
    if (!resolvedCompanyId || !remoteState || typeof remoteState !== 'object') {
      res.status(400).json({ error: 'companyId and remoteState are required.' });
      return;
    }
    const state = hydrateAgentEvolutionState(resolvedCompanyId, remoteState);
    res.json({ state, events: listEvolutionOutcomeEvents(resolvedCompanyId).slice(0, 60) });
  });

  app.post('/api/ai/voice-notes-safety-agent', async (req, res) => {
    try {
      const {
        candidateName,
        targetRole,
        panelistName,
        questionCategory,
        originalQuestion,
        candidateAnswer,
        probeQuestion,
        probeType,
        probeRationale,
        detectedGaps,
        ttsAvailable,
        voiceEnabled,
      } = req.body || {};

      if (typeof probeQuestion !== 'string' || !probeQuestion.trim()) {
        res.status(400).json({
          error: 'Probe follow-up question is required for the Voice, Notes & Safety Agent.',
        });
        return;
      }

      const result = await runVoiceNotesSafetyAgentWithGemini({
        candidateName: typeof candidateName === 'string' && candidateName.trim() ? candidateName.trim().slice(0, 120) : 'Candidate',
        targetRole: typeof targetRole === 'string' && targetRole.trim() ? targetRole.trim().slice(0, 120) : 'Software Engineer',
        panelistName: typeof panelistName === 'string' && panelistName.trim() ? panelistName.trim().slice(0, 80) : 'AI Panelist',
        questionCategory: typeof questionCategory === 'string' && questionCategory.trim() ? questionCategory.trim().slice(0, 80) : 'Technical',
        originalQuestion: typeof originalQuestion === 'string' ? originalQuestion : '',
        candidateAnswer: typeof candidateAnswer === 'string' ? candidateAnswer : '',
        probeQuestion,
        probeType: typeof probeType === 'string' ? probeType : 'follow_up',
        probeRationale: typeof probeRationale === 'string' ? probeRationale : '',
        detectedGaps: Array.isArray(detectedGaps) ? detectedGaps.map(String).slice(0, 5) : undefined,
        ttsAvailable: Boolean(ttsAvailable),
        voiceEnabled: Boolean(voiceEnabled),
      });

      res.json(result);
    } catch (error: unknown) {
      sendGeminiErrorResponse(
        res,
        'POST /api/ai/voice-notes-safety-agent',
        error,
        'Failed to run Voice Playback, Notes Capture & Fallback Safety Agent.'
      );
    }
  });

  app.post('/api/ai/code-sandbox/run', async (req, res) => {
    try {
      const {
        code,
        language,
        testCases,
        questionPrompt,
        targetRole,
        candidateName,
        runAgentReview,
      } = req.body || {};

      if (typeof code !== 'string' || !code.trim()) {
        res.status(400).json({ error: 'Code source is required to execute tests.' });
        return;
      }

      const execution = executeRealJsTsSandbox({
        code,
        language: typeof language === 'string' ? language : 'typescript',
        testCases: Array.isArray(testCases) ? testCases : [],
      });

      let agentReport = null;
      let agentError: string | undefined;

      if (
        runAgentReview !== false &&
        (execution.language === 'typescript' || execution.language === 'javascript')
      ) {
        try {
          agentReport = await runCodeVerifierAgentWithGemini({
            questionPrompt:
              typeof questionPrompt === 'string' && questionPrompt.trim()
                ? questionPrompt
                : 'Technical Coding Assessment',
            targetRole:
              typeof targetRole === 'string' && targetRole.trim()
                ? targetRole
                : 'Software Engineer',
            candidateName:
              typeof candidateName === 'string' && candidateName.trim()
                ? candidateName
                : 'Candidate',
            language: execution.language,
            code,
            execution,
          });
        } catch (err: unknown) {
          agentError =
            err instanceof Error
              ? err.message
              : 'Code Verifier Agent unavailable right now.';
        }
      }

      void recordServerRouteAudit(req, {
        category: 'interview_room',
        action: `Executed server code sandbox evaluation (${execution.language}: ${execution.totalPassed ?? 0}/${execution.totalTests ?? 0} tests passed)`,
        subject: typeof candidateName === 'string' && candidateName.trim() ? candidateName : 'Candidate',
      });

      res.json({
        execution,
        agentReport,
        ...(agentError ? { agentError } : {}),
      });
    } catch (error: unknown) {
      console.error('POST /api/ai/code-sandbox/run failed:', error);
      res.status(500).json({ error: 'Code sandbox execution failed unexpectedly.' });
    }
  });

  app.post('/api/ai/code-sandbox/generate-tests', async (req, res) => {
    try {
      const { questionPrompt, code, language } = req.body || {};
      if (typeof code !== 'string' || !code.trim()) {
        res.status(400).json({ error: 'Candidate code is required to synthesize edge tests.' });
        return;
      }

      const tests = await generateExecutableEdgeTestsWithGemini({
        questionPrompt:
          typeof questionPrompt === 'string' && questionPrompt.trim()
            ? questionPrompt
            : 'Technical Coding Challenge',
        code,
        language: typeof language === 'string' ? language : 'typescript',
      });

      res.json({ tests });
    } catch (error: unknown) {
      sendGeminiErrorResponse(
        res,
        'POST /api/ai/code-sandbox/generate-tests',
        error,
        'Failed to synthesize executable edge-case unit tests.'
      );
    }
  });

  // ===========================================================================
  // CUSTOM COMPANY PROBLEM BANK & HIDDEN TEST SUITE ENDPOINTS
  // ===========================================================================
  const resolveProblemBankCompanyAuth = async (
    req: AuthRequest,
    rawCompanyId: unknown
  ): Promise<{ ok: true; companyId: string; actorUid: string } | { ok: false; status: number; error: string }> => {
    const requested = typeof rawCompanyId === 'string' && rawCompanyId.trim()
      ? rawCompanyId.trim().slice(0, 64)
      : 'local-preview';
    if (!/^[a-zA-Z0-9_-]{1,64}$/.test(requested)) {
      return { ok: false, status: 400, error: 'Invalid company identifier.' };
    }
    if (requested === 'local-preview') {
      return { ok: true, companyId: 'local-preview', actorUid: 'local-preview-recruiter' };
    }
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return { ok: false, status: 401, error: 'Sign in required to manage company problem bank.' };
    }
    try {
      const decoded = await adminAuth.verifyIdToken(authHeader.slice('Bearer '.length).trim());
      return { ok: true, companyId: requested, actorUid: decoded.uid };
    } catch {
      return { ok: false, status: 401, error: 'Invalid authentication token.' };
    }
  };

  app.get('/api/problem-bank', async (req: AuthRequest, res) => {
    const gate = await resolveProblemBankCompanyAuth(req, req.query.companyId);
    if (!gate.ok) {
      res.status(gate.status).json({ error: gate.error });
      return;
    }
    const problems = listCompanyProblemBank(gate.companyId);
    res.json({ companyId: gate.companyId, problems });
  });

  app.post('/api/problem-bank/sync', async (req: AuthRequest, res) => {
    const { companyId, problems } = req.body || {};
    const gate = await resolveProblemBankCompanyAuth(req, companyId);
    if (!gate.ok) {
      res.status(gate.status).json({ error: gate.error });
      return;
    }
    if (!Array.isArray(problems)) {
      res.status(400).json({ error: 'problems array is required.' });
      return;
    }
    const synced = replaceCompanyProblemBank(gate.companyId, problems);
    res.json({ companyId: gate.companyId, count: synced.length, problems: synced });
  });

  app.post('/api/problem-bank', async (req: AuthRequest, res) => {
    const { companyId, problem } = req.body || {};
    const gate = await resolveProblemBankCompanyAuth(req, companyId);
    if (!gate.ok) {
      res.status(gate.status).json({ error: gate.error });
      return;
    }
    if (!problem || typeof problem !== 'object') {
      res.status(400).json({ error: 'Problem payload is required.' });
      return;
    }
    const saved = upsertCompanyProblemBankItem(gate.companyId, problem, gate.actorUid);
    void recordServerRouteAudit(req, {
      category: 'interview_room',
      action: `Saved custom company coding problem "${saved.title}" (${saved.visibleTests.length} visible, ${saved.hiddenTests.length} hidden edge-case tests) for [${saved.jobTitle}]`,
      subject: gate.companyId,
    });
    res.json({ companyId: gate.companyId, problem: saved });
  });

  app.delete('/api/problem-bank/:problemId', async (req: AuthRequest, res) => {
    const rawId = typeof req.params.problemId === 'string' ? req.params.problemId.trim() : '';
    if (!/^[a-zA-Z0-9_-]{2,128}$/.test(rawId)) {
      res.status(400).json({ error: 'Invalid problem ID.' });
      return;
    }
    const gate = await resolveProblemBankCompanyAuth(req, req.query.companyId);
    if (!gate.ok) {
      res.status(gate.status).json({ error: gate.error });
      return;
    }
    const removed = deleteCompanyProblemBankItem(gate.companyId, rawId);
    if (removed) {
      void recordServerRouteAudit(req, {
        category: 'interview_room',
        action: `Deleted custom problem bank item ${rawId}`,
        subject: gate.companyId,
      });
    }
    res.json({ deleted: removed, problemId: rawId });
  });

  app.post('/api/problem-bank/test-run', async (req: AuthRequest, res) => {
    try {
      const { code, language, visibleTests, hiddenTests } = req.body || {};
      if (typeof code !== 'string' || !code.trim()) {
        res.status(400).json({ error: 'Reference solution or starter code cannot be empty.' });
        return;
      }
      const safeLang =
        language === 'javascript' || language === 'typescript' ? language : 'typescript';
      const combinedTests = [
        ...(Array.isArray(visibleTests) ? visibleTests.slice(0, 15) : []),
        ...(Array.isArray(hiddenTests) ? hiddenTests.slice(0, 25) : []),
      ];
      const execution = executeRealJsTsSandbox({
        code,
        language: safeLang,
        testCases: combinedTests,
      });
      res.json({ execution });
    } catch (error: unknown) {
      console.error('POST /api/problem-bank/test-run failed:', error);
      res.status(500).json({ error: 'Failed to test-run problem bank assertions.' });
    }
  });

  // ===========================================================================
  // LIVE CODING ARENA (HACKERRANK / LEETCODE PORTAL) + VISION PROCTOR ENDPOINTS
  // ===========================================================================
  app.post('/api/ai/coding-portal/problem', async (req, res) => {
    try {
      const {
        companyId,
        targetRole,
        requirements,
        candidateSkills,
        candidateDetectedTitle,
        resumeSummary,
        preferredDomain,
        adaptationReason,
        difficultyLevel,
        previousTitles,
        elapsedRoundSec,
        candidateName,
        preferRuntimeAi,
      } = req.body || {};

      const safeRole =
        typeof targetRole === 'string' && targetRole.trim()
          ? targetRole.trim().slice(0, 140)
          : 'Software Engineer';
      const safeDetectedTitle =
        typeof candidateDetectedTitle === 'string' && candidateDetectedTitle.trim()
          ? candidateDetectedTitle.trim().slice(0, 140)
          : '';
      const safeResumeSummary =
        typeof resumeSummary === 'string' && resumeSummary.trim()
          ? resumeSummary.trim().slice(0, 2000)
          : '';
      const safeAdaptationReason =
        typeof adaptationReason === 'string' && adaptationReason.trim()
          ? adaptationReason.trim().slice(0, 260)
          : '';
      const allowedDomains = new Set([
        'data_science',
        'ml_ai',
        'backend_systems',
        'frontend_ui',
        'algorithms',
      ]);
      const safePreferredDomain =
        typeof preferredDomain === 'string' && allowedDomains.has(preferredDomain)
          ? (preferredDomain as
              | 'data_science'
              | 'ml_ai'
              | 'backend_systems'
              | 'frontend_ui'
              | 'algorithms')
          : undefined;

      const safeSkills = Array.isArray(candidateSkills)
        ? candidateSkills.map((s) => String(s).slice(0, 60)).slice(0, 20)
        : [];
      const safeReqs = typeof requirements === 'string' ? requirements.slice(0, 2000) : '';

      const numericLevel = Math.max(1, Math.min(4, Math.round(Number(difficultyLevel) || 1))) as
        | 1
        | 2
        | 3
        | 4;
      const prevTitles = Array.isArray(previousTitles)
        ? previousTitles.map((t) => String(t).slice(0, 140)).slice(0, 10)
        : [];

      const safeCompanyId =
        typeof companyId === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(companyId.trim())
          ? companyId.trim()
          : 'local-preview';

      const adaptiveDecision = detectCandidateAdaptiveDomain({
        role: safeDetectedTitle || safeRole,
        detectedTitle: safeDetectedTitle || undefined,
        skills: safeSkills,
        resumeText: safeResumeSummary || undefined,
        briefTitle: safeRole,
        briefRequirements: safeReqs,
      });
      const effectivePreferredDomain = safePreferredDomain || adaptiveDecision.domain;
      const effectiveAdaptationReason =
        safeAdaptationReason || adaptiveDecision.adaptationReason;

      if (!preferRuntimeAi) {
        const customProblem = findMatchingCustomProblemForArena({
          companyId: safeCompanyId,
          targetRole: safeDetectedTitle || safeRole,
          difficultyLevel: numericLevel,
          previousTitles: prevTitles,
          preferredDomain: effectivePreferredDomain,
        });
        if (customProblem) {
          void recordServerRouteAudit(req, {
            category: 'interview_room',
            action: `Served proprietary company Problem Bank challenge Level-${customProblem.difficultyLevel} (${customProblem.difficulty}) [${customProblem.domain}]: ${customProblem.title} (${customProblem.hiddenTestsCount || 0} hidden edge cases armed)`,
            subject:
              typeof candidateName === 'string' && candidateName.trim()
                ? candidateName.trim().slice(0, 120)
                : safeDetectedTitle || safeRole,
          });
          res.json({ problem: customProblem });
          return;
        }
      }

      const problem = await generateRuntimeCodingProblem({
        targetRole: safeRole,
        requirements: safeReqs,
        candidateSkills: safeSkills,
        candidateDetectedTitle: safeDetectedTitle || undefined,
        resumeSummary: safeResumeSummary || undefined,
        preferredDomain: effectivePreferredDomain,
        adaptationReason: effectiveAdaptationReason || undefined,
        difficultyLevel: numericLevel,
        previousTitles: prevTitles,
        elapsedRoundSec: Math.max(0, Math.round(Number(elapsedRoundSec) || 0)),
      });

      problem.source = 'runtime_ai';
      problem.hiddenTestsCount = problem.testCases.filter((t) => t.isHidden).length;

      void recordServerRouteAudit(req, {
        category: 'interview_room',
        action: `Generated self-adapted Level-${problem.difficultyLevel} (${problem.difficulty}) coding problem [${problem.domain}]: ${problem.title}`,
        subject:
          typeof candidateName === 'string' && candidateName.trim()
            ? candidateName.trim().slice(0, 120)
            : safeDetectedTitle || safeRole,
      });

      res.json({ problem });
    } catch (error: unknown) {
      console.error('POST /api/ai/coding-portal/problem failed:', error);
      res.status(500).json({ error: 'Failed to generate runtime coding problem.' });
    }
  });

  app.post('/api/ai/coding-portal/submit', async (req, res) => {
    try {
      const {
        companyId,
        problemId,
        problemTitle,
        problemStatement,
        difficulty,
        difficultyLevel,
        timeLimitSec,
        elapsedSec,
        code,
        language,
        testCases,
        targetRole,
        candidateName,
      } = req.body || {};

      if (typeof code !== 'string' || !code.trim()) {
        res.status(400).json({ error: 'Code submission cannot be empty.' });
        return;
      }

      const safeLang =
        language === 'javascript' || language === 'typescript' ? language : 'typescript';
      const safeDiff: 'Easy' | 'Medium' | 'Hard' | 'Expert' =
        difficulty === 'Medium' || difficulty === 'Hard' || difficulty === 'Expert'
          ? difficulty
          : 'Easy';
      const safeLevel = Math.max(1, Math.min(4, Math.round(Number(difficultyLevel) || 1))) as
        | 1
        | 2
        | 3
        | 4;
      const safeCompanyId =
        typeof companyId === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(companyId.trim())
          ? companyId.trim()
          : 'local-preview';
      const clientTests = Array.isArray(testCases) ? testCases.slice(0, 40) : [];
      const { mergedTestCases, hiddenIds } = resolveServerTestCasesForSubmission({
        companyId: safeCompanyId,
        problemId: typeof problemId === 'string' ? problemId : undefined,
        clientTestCases: clientTests,
      });

      const rawExecution = executeRealJsTsSandbox({
        code,
        language: safeLang,
        testCases: mergedTestCases.slice(0, 40),
      });
      const execution = maskHiddenTestResultsInExecution(rawExecution, hiddenIds);

      let agentReport = null;
      let agentError: string | undefined;
      try {
        agentReport = await runCodeVerifierAgentWithGemini({
          questionPrompt:
            typeof problemStatement === 'string' && problemStatement.trim()
              ? problemStatement.slice(0, 4000)
              : String(problemTitle || 'Runtime Coding Problem'),
          targetRole:
            typeof targetRole === 'string' && targetRole.trim()
              ? targetRole.trim().slice(0, 120)
              : 'Software Engineer',
          candidateName:
            typeof candidateName === 'string' && candidateName.trim()
              ? candidateName.trim().slice(0, 120)
              : 'Candidate',
          language: safeLang,
          code,
          execution,
        });
      } catch (err: unknown) {
        agentError =
          err instanceof Error ? err.message : 'Code Verifier Agent unavailable right now.';
      }

      const solved = execution.totalTests > 0 && execution.totalPassed === execution.totalTests;
      const pointsAwarded = calculateAttemptPoints({
        difficulty: safeDiff,
        solved,
        passedTests: execution.totalPassed,
        totalTests: execution.totalTests,
        elapsedSec: Math.max(1, Math.round(Number(elapsedSec) || 60)),
        timeLimitSec: Math.max(60, Math.round(Number(timeLimitSec) || 420)),
      });

      const nextDifficultyLevel = (
        solved ? Math.min(4, safeLevel + 1) : safeLevel
      ) as 1 | 2 | 3 | 4;

      const nextAction: 'advance_difficulty' | 'retry_or_skip' | 'round_mastered' = solved
        ? safeLevel >= 4
          ? 'round_mastered'
          : 'advance_difficulty'
        : 'retry_or_skip';

      const interviewerComment = solved
        ? safeLevel >= 4
          ? `Outstanding! You cleared all ${execution.totalTests} test cases on the Level 4 (Expert) problem (${execution.executionTimeMs}ms).`
          : `All ${execution.totalPassed}/${execution.totalTests} test cases passed in ${execution.executionTimeMs}ms. Escalating now to Level ${nextDifficultyLevel} difficulty.`
        : `${execution.totalPassed}/${execution.totalTests} test cases passed. Review the failing assertions or refine edge-case handling.`;

      void recordServerRouteAudit(req, {
        category: 'interview_room',
        action: `Coding arena submission [${safeDiff} - ${String(problemTitle || 'Problem').slice(0, 80)}]: ${execution.totalPassed}/${execution.totalTests} tests passed (${solved ? `SOLVED +${pointsAwarded} pts` : 'INCOMPLETE'})`,
        subject:
          typeof candidateName === 'string' && candidateName.trim()
            ? candidateName.trim().slice(0, 120)
            : 'Candidate',
      });

      res.json({
        execution,
        agentReport,
        ...(agentError ? { agentError } : {}),
        solved,
        pointsAwarded,
        nextAction,
        nextDifficultyLevel,
        interviewerComment,
      });
    } catch (error: unknown) {
      console.error('POST /api/ai/coding-portal/submit failed:', error);
      res.status(500).json({ error: 'Coding portal submission evaluation failed.' });
    }
  });

  app.post('/api/ai/proctor/analyze-frame', async (req, res) => {
    try {
      const {
        imageBase64,
        localMotionScore,
        headShiftScore,
        consecutiveMotionSpikes,
        tabSwitchCount,
        candidateName,
      } = req.body || {};

      if (typeof imageBase64 === 'string' && imageBase64.length > 1_800_000) {
        res.status(413).json({ error: 'Proctor image frame payload too large.' });
        return;
      }

      const analysis = await analyzeProctorFrameWithGemini({
        imageBase64: typeof imageBase64 === 'string' ? imageBase64 : undefined,
        localMotionScore: Number(localMotionScore) || 0,
        headShiftScore: Number(headShiftScore) || 0,
        consecutiveMotionSpikes: Number(consecutiveMotionSpikes) || 0,
        tabSwitchCount: Number(tabSwitchCount) || 0,
      });

      if (analysis.severity === 'critical_violation') {
        void recordServerRouteAudit(req, {
          category: 'interview_room',
          severity: 'critical',
          action: `Proctor detected critical integrity violation (${analysis.violationType}): ${analysis.reason}`,
          subject:
            typeof candidateName === 'string' && candidateName.trim()
              ? candidateName.trim().slice(0, 120)
              : 'Candidate',
        });
      }

      res.json({ analysis });
    } catch (error: unknown) {
      console.error('POST /api/ai/proctor/analyze-frame failed:', error);
      res.status(500).json({ error: 'Proctor frame analysis failed.' });
    }
  });

  app.post('/api/ai/coding-portal/cancel', async (req, res) => {
    try {
      const {
        candidateId,
        candidateName,
        targetRole,
        violationType,
        cancellationReason,
        evidence,
        attemptsCompleted,
      } = req.body || {};

      const safeReason =
        typeof cancellationReason === 'string' && cancellationReason.trim()
          ? cancellationReason.trim().slice(0, 300)
          : 'Integrity policy violation detected';

      await recordServerRouteAudit(req, {
        category: 'interview_room',
        severity: 'critical',
        action: `CANCELLED AI Coding Test [${String(violationType || 'integrity').slice(0, 40)}]: ${safeReason}`,
        subject: `${String(candidateName || 'Candidate').slice(0, 100)} (${String(candidateId || 'CAN').slice(0, 40)})`,
        metadata: {
          targetRole: String(targetRole || '').slice(0, 120),
          evidence: String(evidence || '').slice(0, 400),
          attemptsCompleted: Number(attemptsCompleted) || 0,
        },
      });

      res.json({ ok: true });
    } catch (error: unknown) {
      console.error('POST /api/ai/coding-portal/cancel failed:', error);
      res.status(500).json({ error: 'Failed to record coding cancellation audit.' });
    }
  });

  app.post('/api/ai/coding-portal/tamper', async (req, res) => {
    try {
      const {
        candidateId,
        candidateName,
        violationType,
        severity,
        reason,
        evidence,
      } = req.body || {};

      const safeType = String(violationType || 'tamper').slice(0, 40);
      const safeReason =
        typeof reason === 'string' && reason.trim()
          ? reason.trim().slice(0, 300)
          : 'Environment tamper event recorded';
      const safeSeverity: AuditSeverity =
        severity === 'critical' ? 'critical' : 'warning';

      await recordServerRouteAudit(req, {
        category: 'interview_room',
        severity: safeSeverity,
        action: `Proctor Tamper Log [${safeType}]: ${safeReason}`,
        subject: `${String(candidateName || 'Candidate').slice(0, 100)} (${String(candidateId || 'CAN').slice(0, 40)})`,
        metadata: {
          violationType: safeType,
          evidence: String(evidence || '').slice(0, 400),
        },
      });

      res.json({ ok: true });
    } catch (error: unknown) {
      console.error('POST /api/ai/coding-portal/tamper failed:', error);
      res.status(500).json({ error: 'Failed to log proctor tamper event.' });
    }
  });

  app.post('/api/ai/system-design/prompt', async (req, res) => {
    try {
      const { targetRole, requirements, candidateSkills } = req.body || {};
      const safeRole =
        typeof targetRole === 'string' && targetRole.trim()
          ? targetRole.trim().slice(0, 120)
          : 'Senior Backend Architect';

      const prompt = await generateSystemDesignPromptWithGemini({
        targetRole: safeRole,
        requirements: typeof requirements === 'string' ? requirements.slice(0, 800) : undefined,
        candidateSkills: Array.isArray(candidateSkills)
          ? candidateSkills.map(String).slice(0, 12)
          : undefined,
      });
      res.json({ prompt });
    } catch (error: unknown) {
      console.error('POST /api/ai/system-design/prompt failed:', error);
      res.status(500).json({ error: 'Failed to generate system design prompt.' });
    }
  });

  app.post('/api/ai/system-design/evaluate', async (req, res) => {
    try {
      const { prompt, targetRole, candidateName, nodes, edges, candidateRationale } = req.body || {};
      if (!prompt || !Array.isArray(nodes) || !Array.isArray(edges)) {
        res.status(400).json({ error: 'Prompt, architecture nodes, and edges are required.' });
        return;
      }

      const evaluation = await evaluateSystemDesignWhiteboardWithGemini({
        prompt,
        targetRole:
          typeof targetRole === 'string' && targetRole.trim()
            ? targetRole.trim().slice(0, 120)
            : 'Senior Backend Architect',
        candidateName:
          typeof candidateName === 'string' && candidateName.trim()
            ? candidateName.trim().slice(0, 120)
            : 'Candidate',
        nodes: nodes.slice(0, 40),
        edges: edges.slice(0, 80),
        candidateRationale: typeof candidateRationale === 'string' ? candidateRationale.slice(0, 3000) : '',
      });

      void recordServerRouteAudit(req, {
        category: 'interview_room',
        action: `Evaluated System Design Whiteboard (${evaluation.totalScore}/100 · ${evaluation.calibratedLevel})`,
        subject: typeof candidateName === 'string' ? candidateName.slice(0, 100) : 'Candidate',
        metadata: {
          nodesCount: nodes.length,
          edgesCount: edges.length,
          scalabilityScore: evaluation.scalabilityScore,
          reliabilityScore: evaluation.reliabilityScore,
        },
      });

      res.json({ evaluation });
    } catch (error: unknown) {
      console.error('POST /api/ai/system-design/evaluate failed:', error);
      res.status(500).json({ error: 'Failed to evaluate system design architecture.' });
    }
  });

  app.post('/api/ai/pr-review/copilot', async (req, res) => {
    try {
      const { scenarioTitle, filePath, fileCode, candidatePrompt, priorTurnsCount } = req.body || {};
      if (typeof candidatePrompt !== 'string' || !candidatePrompt.trim()) {
        res.status(400).json({ error: 'Please enter a prompt for the AI Co-Pilot.' });
        return;
      }
      const result = await runPrReviewCopilotWithGemini({
        scenarioTitle: typeof scenarioTitle === 'string' ? scenarioTitle.slice(0, 120) : 'PR Review',
        filePath: typeof filePath === 'string' ? filePath.slice(0, 120) : 'index.ts',
        fileCode: typeof fileCode === 'string' ? fileCode.slice(0, 4500) : '',
        candidatePrompt: candidatePrompt.trim().slice(0, 1200),
        priorTurnsCount:
          typeof priorTurnsCount === 'number' && Number.isFinite(priorTurnsCount)
            ? Math.max(0, Math.floor(priorTurnsCount))
            : 0,
      });
      res.json(result);
    } catch (error: unknown) {
      sendGeminiErrorResponse(
        res,
        'POST /api/ai/pr-review/copilot',
        error,
        'Failed to query PR Review AI Co-Pilot.'
      );
    }
  });

  app.post('/api/ai/pr-review/evaluate', async (req, res) => {
    try {
      const body = req.body || {};
      if (!Array.isArray(body.plantedIssues) || body.plantedIssues.length === 0) {
        res.status(400).json({ error: 'PR rubric planted issues are required for grading.' });
        return;
      }

      const validCats = new Set(['bug', 'security', 'performance', 'maintainability']);
      const validSevs = new Set(['P0', 'P1', 'P2', 'P3']);

      const plantedIssues = body.plantedIssues.slice(0, 14).map((i: Record<string, unknown>, idx: number) => ({
        id: String(i?.id || `issue-${idx}`).slice(0, 60),
        filePath: String(i?.filePath || '').slice(0, 120),
        lineNumber: typeof i?.lineNumber === 'number' && Number.isFinite(i.lineNumber) ? i.lineNumber : 1,
        category: (validCats.has(String(i?.category)) ? String(i?.category) : 'bug') as 'bug' | 'security' | 'performance' | 'maintainability',
        severity: (validSevs.has(String(i?.severity)) ? String(i?.severity) : 'P1') as 'P0' | 'P1' | 'P2' | 'P3',
        title: String(i?.title || '').slice(0, 180),
        expectedFixHint: String(i?.expectedFixHint || '').slice(0, 260),
      }));

      const comments = Array.isArray(body.comments)
        ? body.comments.slice(0, 25).map((c: Record<string, unknown>, idx: number) => ({
            id: String(c?.id || `cmt-${idx}`).slice(0, 60),
            filePath: String(c?.filePath || '').slice(0, 120),
            lineNumber: typeof c?.lineNumber === 'number' && Number.isFinite(c.lineNumber) ? c.lineNumber : 1,
            category: (validCats.has(String(c?.category)) ? String(c?.category) : 'bug') as 'bug' | 'security' | 'performance' | 'maintainability',
            severity: (validSevs.has(String(c?.severity)) ? String(c?.severity) : 'P1') as 'P0' | 'P1' | 'P2' | 'P3',
            comment: String(c?.comment || '').slice(0, 500),
            proposedFix: typeof c?.proposedFix === 'string' ? c.proposedFix.slice(0, 350) : undefined,
          }))
        : [];

      const normalizeFileMap = (raw: unknown): Record<string, string> => {
        const out: Record<string, string> = {};
        if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
          Object.entries(raw as Record<string, unknown>)
            .slice(0, 4)
            .forEach(([k, v]) => {
              if (typeof v === 'string') out[k.slice(0, 120)] = v.slice(0, 4500);
            });
        }
        return out;
      };

      const aiTurns = Array.isArray(body.aiTurns)
        ? body.aiTurns.slice(0, 12).map((t: Record<string, unknown>) => ({
            prompt: String(t?.prompt || '').slice(0, 400),
            aiResponse: String(t?.aiResponse || '').slice(0, 500),
            verdict: String(t?.verdict || 'pending').slice(0, 40),
            critiqueNote: String(t?.critiqueNote || '').slice(0, 400),
          }))
        : [];

      const report = await evaluatePrReviewWithGemini({
        candidateName: typeof body.candidateName === 'string' ? body.candidateName.slice(0, 120) : 'Candidate',
        targetRole: typeof body.targetRole === 'string' ? body.targetRole.slice(0, 120) : 'Software Engineer',
        scenarioTitle: typeof body.scenarioTitle === 'string' ? body.scenarioTitle.slice(0, 120) : 'PR Review',
        plantedIssues,
        originalFiles: normalizeFileMap(body.originalFiles),
        patchedFiles: normalizeFileMap(body.patchedFiles),
        comments,
        aiAssistedMode: Boolean(body.aiAssistedMode),
        aiTurns,
      });

      res.json({ report });
    } catch (error: unknown) {
      sendGeminiErrorResponse(
        res,
        'POST /api/ai/pr-review/evaluate',
        error,
        'Failed to evaluate PR Review & Debugging submission.'
      );
    }
  });

  app.post('/api/ai/cross-round-consistency', async (req, res) => {
    try {
      const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
      const clampText = (v: unknown, max: number) =>
        typeof v === 'string' ? v.trim().slice(0, max) : '';

      const validSources = new Set([
        'resume',
        'github',
        'linkedin',
        'screening',
        'live_panel',
        'coding_arena',
        'system_design',
        'pr_review',
      ]);

      const sourcesAnalyzed = Array.isArray(body.sourcesAnalyzed)
        ? body.sourcesAnalyzed
            .slice(0, 10)
            .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === 'object'))
            .map((s) => ({
              source: (validSources.has(String(s.source)) ? String(s.source) : 'resume') as
                | 'resume'
                | 'github'
                | 'linkedin'
                | 'screening'
                | 'live_panel'
                | 'coding_arena'
                | 'system_design'
                | 'pr_review',
              label: clampText(s.label, 40) || 'Source',
              available: Boolean(s.available),
              summary: clampText(s.summary, 140),
            }))
        : [];

      const report = await runCrossRoundConsistencyWithGemini({
        candidateName: clampText(body.candidateName, 120) || 'Candidate',
        targetRole: clampText(body.targetRole, 120) || 'Software Engineer',
        resumeEvidence: clampText(body.resumeEvidence, 3800),
        githubEvidence: clampText(body.githubEvidence, 2400),
        linkedinEvidence: clampText(body.linkedinEvidence, 1600),
        screeningEvidence: clampText(body.screeningEvidence, 2200),
        livePanelEvidence: clampText(body.livePanelEvidence, 3800),
        codingArenaEvidence: clampText(body.codingArenaEvidence, 2200),
        systemDesignEvidence: clampText(body.systemDesignEvidence, 2200),
        prReviewEvidence: clampText(body.prReviewEvidence, 2200),
        sourcesAnalyzed,
      });

      res.json({ report });
    } catch (error: unknown) {
      sendGeminiErrorResponse(
        res,
        'POST /api/ai/cross-round-consistency',
        error,
        'Failed to run Cross-Round Consistency Check.'
      );
    }
  });

  app.post('/api/ai/panel-consensus/debrief', async (req, res) => {
    try {
      const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
      const rawScorecards = Array.isArray(body.scorecards) ? body.scorecards : [];
      if (rawScorecards.length < 2) {
        res.status(400).json({ error: 'Submit at least 2 independent scorecards to generate debrief questions.' });
        return;
      }

      const clampRating = (v: unknown) =>
        typeof v === 'number' && Number.isFinite(v) ? Math.max(1, Math.min(5, Math.round(v))) : 3;
      const clampText = (v: unknown, max: number) =>
        typeof v === 'string' ? v.trim().slice(0, max) : '';
      const validRecs = new Set(['Strong Hire', 'Hire', 'Lean Hire', 'No Hire']);
      const validConfs = new Set(['low', 'medium', 'high']);

      const scorecards = rawScorecards
        .slice(0, 8)
        .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === 'object'))
        .map((s, idx) => {
          const r = (s.ratings && typeof s.ratings === 'object' ? s.ratings : {}) as Record<string, unknown>;
          return {
            id: clampText(s.id, 80) || `sc-${idx}`,
            reviewerId: clampText(s.reviewerId, 80) || `rev-${idx}`,
            reviewerName: clampText(s.reviewerName, 80) || `Reviewer ${idx + 1}`,
            reviewerRoleLabel: clampText(s.reviewerRoleLabel, 40) || 'Interviewer',
            ratings: {
              systemDesign: clampRating(r.systemDesign),
              codingExecution: clampRating(r.codingExecution),
              technicalDepth: clampRating(r.technicalDepth),
              ownershipLeadership: clampRating(r.ownershipLeadership),
              communication: clampRating(r.communication),
            },
            recommendation: (validRecs.has(String(s.recommendation))
              ? String(s.recommendation)
              : 'Lean Hire') as 'Strong Hire' | 'Hire' | 'Lean Hire' | 'No Hire',
            confidence: (validConfs.has(String(s.confidence))
              ? String(s.confidence)
              : 'medium') as 'low' | 'medium' | 'high',
            strengthEvidence: clampText(s.strengthEvidence, 500),
            concernEvidence: clampText(s.concernEvidence, 500),
            submittedAt: clampText(s.submittedAt, 40) || new Date().toISOString(),
          };
        });

      const debrief = await generatePanelDebriefWithGemini({
        candidateName: clampText(body.candidateName, 120) || 'Candidate',
        targetRole: clampText(body.targetRole, 120) || 'Software Engineer',
        scorecards,
      });

      res.json({ debrief });
    } catch (error: unknown) {
      sendGeminiErrorResponse(
        res,
        'POST /api/ai/panel-consensus/debrief',
        error,
        'Failed to generate panel debrief questions.'
      );
    }
  });

  app.post('/api/ai/debrief-followup-agent/email', async (req, res) => {
    try {
      const {
        candidateName,
        companyName,
        targetRole,
        roundLabel,
        intent,
        recommendedOutcome,
        compositeScore,
        calibratedLevel,
        keyStrengths,
        areasToProbeOrRisks,
        recommendedNextSteps,
        recruiterName,
      } = req.body || {};

      if (typeof candidateName !== 'string' || !candidateName.trim()) {
        res.status(400).json({ error: 'Candidate name is required to draft follow-up email.' });
        return;
      }

      const validIntent =
        intent === 'pass_invite' || intent === 'constructive_rejection' ? intent : 'auto';

      const result = await runFollowUpEmailAgentWithGemini({
        candidateName: candidateName.trim().slice(0, 120),
        companyName:
          typeof companyName === 'string' && companyName.trim()
            ? companyName.trim().slice(0, 120)
            : 'Our Hiring Team',
        targetRole:
          typeof targetRole === 'string' && targetRole.trim()
            ? targetRole.trim().slice(0, 120)
            : 'Software Engineer',
        roundLabel:
          typeof roundLabel === 'string' && roundLabel.trim()
            ? roundLabel.trim().slice(0, 120)
            : 'Technical Interview',
        intent: validIntent,
        recommendedOutcome:
          typeof recommendedOutcome === 'string' ? recommendedOutcome : 'Hire',
        compositeScore:
          typeof compositeScore === 'number' && Number.isFinite(compositeScore)
            ? compositeScore
            : 75,
        calibratedLevel:
          typeof calibratedLevel === 'string' ? calibratedLevel : 'Senior Engineer',
        keyStrengths: Array.isArray(keyStrengths) ? keyStrengths.map(String).slice(0, 6) : [],
        areasToProbeOrRisks: Array.isArray(areasToProbeOrRisks)
          ? areasToProbeOrRisks.map(String).slice(0, 6)
          : [],
        recommendedNextSteps: Array.isArray(recommendedNextSteps)
          ? recommendedNextSteps.map(String).slice(0, 5)
          : [],
        recruiterName: typeof recruiterName === 'string' ? recruiterName.slice(0, 80) : undefined,
      });

      res.json(result);
    } catch (error: unknown) {
      sendGeminiErrorResponse(
        res,
        'POST /api/ai/debrief-followup-agent/email',
        error,
        'Failed to run Follow-Up Email Agent.'
      );
    }
  });

  app.post('/api/ai/debrief-followup-agent/compare', async (req, res) => {
    try {
      const { targetRole, companyName, candidates } = req.body || {};
      if (!Array.isArray(candidates) || candidates.length < 2) {
        res.status(400).json({
          error: 'Select at least 2 candidates to run the Side-by-Side Comparison Agent.',
        });
        return;
      }

      const result = await runSideBySideComparisonAgentWithGemini({
        targetRole:
          typeof targetRole === 'string' && targetRole.trim()
            ? targetRole.trim().slice(0, 120)
            : 'Software Engineer',
        companyName:
          typeof companyName === 'string' && companyName.trim()
            ? companyName.trim().slice(0, 120)
            : 'Hiring Organization',
        candidates: candidates.slice(0, 5),
      });

      res.json(result);
    } catch (error: unknown) {
      sendGeminiErrorResponse(
        res,
        'POST /api/ai/debrief-followup-agent/compare',
        error,
        'Failed to run Side-by-Side Comparison Agent.'
      );
    }
  });

  app.post('/api/gmail/send', async (req, res) => {
    try {
      const authHeader = req.headers.authorization || '';
      const accessToken = authHeader.startsWith('Bearer ')
        ? authHeader.slice(7).trim()
        : '';

      if (!accessToken) {
        res.status(401).json({
          error: 'Gmail permission token is missing. Please sign in with Google to connect Gmail.',
          requiresReauth: true,
        });
        return;
      }

      const { to, subject, body } = req.body || {};
      const cleanTo = typeof to === 'string' ? to.trim() : '';
      const cleanSubject = typeof subject === 'string' ? subject.trim() : '';
      const cleanBody = typeof body === 'string' ? body : '';

      if (!cleanTo || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanTo)) {
        res.status(400).json({ error: 'Valid candidate recipient email is required.' });
        return;
      }
      if (!cleanSubject) {
        res.status(400).json({ error: 'Email subject is required.' });
        return;
      }
      if (!cleanBody.trim()) {
        res.status(400).json({ error: 'Email body is required.' });
        return;
      }

      const encodedSubject = `=?UTF-8?B?${Buffer.from(cleanSubject, 'utf8').toString('base64')}?=`;
      const mimeMessage = [
        `To: ${cleanTo}`,
        `Subject: ${encodedSubject}`,
        'MIME-Version: 1.0',
        'Content-Type: text/plain; charset="UTF-8"',
        'Content-Transfer-Encoding: 8bit',
        '',
        cleanBody,
      ].join('\r\n');

      const raw = Buffer.from(mimeMessage, 'utf8')
        .toString('base64')
        .replace(/\+/g, '-')
        .replace(/\//g, '_')
        .replace(/=+$/, '');

      const gmailRes = await fetch(
        'https://gmail.googleapis.com/gmail/v1/users/me/messages/send',
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ raw }),
        }
      );

      const gmailData = (await gmailRes.json().catch(() => ({}))) as {
        id?: string;
        threadId?: string;
        error?: { message?: string; code?: number };
      };

      if (!gmailRes.ok) {
        const isAuthIssue = gmailRes.status === 401 || gmailRes.status === 403;
        const gmailErrMsg =
          gmailData?.error?.message ||
          (isAuthIssue
            ? 'Gmail authorization expired or missing send permission. Please reconnect Gmail.'
            : `Gmail delivery failed (${gmailRes.status}).`);
        res.status(gmailRes.status).json({
          error: gmailErrMsg,
          requiresReauth: isAuthIssue,
        });
        return;
      }

      void recordServerRouteAudit(req, {
        category: 'outreach_comms',
        action: `Dispatched real email via server Gmail relay (${cleanSubject.slice(0, 80)})`,
        subject: cleanTo,
      });

      res.json({
        ok: true,
        id: gmailData.id || `msg-${Date.now()}`,
        threadId: gmailData.threadId,
        to: cleanTo,
      });
    } catch (error) {
      console.error('POST /api/gmail/send failed:', error);
      res.status(500).json({ error: 'Failed to send email via Gmail.' });
    }
  });

  // ============================================================================
  // REAL CANDIDATE INTERVIEW PORTAL LINKS & MULTI-AGENT GUEST WORKFLOW
  // ============================================================================
  app.post('/api/guest-invites', async (req, res) => {
    try {
      let resolvedUserId: number | null = null;
      const authHeader = req.headers.authorization;
      if (authHeader && authHeader.startsWith('Bearer ')) {
        const bearerToken = authHeader.slice('Bearer '.length).trim();
        if (bearerToken) {
          try {
            const decoded = await adminAuth.verifyIdToken(bearerToken);
            const dbUser = await getOrCreateUser(
              decoded.uid,
              decoded.email || '',
              typeof decoded.name === 'string' ? decoded.name : null
            );
            resolvedUserId = dbUser.id;
          } catch (authErr) {
            console.error('Invalid Firebase token on POST /api/guest-invites:', authErr);
            res.status(401).json({ error: 'Unauthorized: Invalid session token' });
            return;
          }
        }
      }

      const {
        candidateId,
        candidateName,
        candidateEmail,
        companyName,
        targetRole,
        roundType,
        resumeSummary,
        candidateSkills,
        missingSkills,
      } = req.body || {};

      if (typeof candidateId !== 'string' || !candidateId.trim()) {
        res.status(400).json({ error: 'Candidate ID is required to generate an interview portal link.' });
        return;
      }
      if (typeof candidateName !== 'string' || !candidateName.trim()) {
        res.status(400).json({ error: 'Candidate name is required.' });
        return;
      }

      const safeCompany = typeof companyName === 'string' && companyName.trim() ? companyName.trim().slice(0, 120) : 'Hiring Team';
      const safeRole = typeof targetRole === 'string' && targetRole.trim() ? targetRole.trim().slice(0, 120) : 'Software Engineer';
      const safeRound = typeof roundType === 'string' && roundType.trim() ? roundType.trim().slice(0, 40) : 'technical';

      const sessionPacket = await generateGuestPortalSession({
        candidateName: candidateName.trim().slice(0, 120),
        targetRole: safeRole,
        companyName: safeCompany,
        roundType: safeRound,
        resumeSummary: typeof resumeSummary === 'string' ? resumeSummary : undefined,
        candidateSkills: Array.isArray(candidateSkills) ? candidateSkills.map(String).slice(0, 12) : undefined,
        missingSkills: Array.isArray(missingSkills) ? missingSkills.map(String).slice(0, 8) : undefined,
      });

      const token = crypto.randomBytes(24).toString('base64url');
      const expiresAt = new Date(Date.now() + 48 * 60 * 60 * 1000);

      const savedInvite = await createGuestInviteRecord({
        token,
        userId: resolvedUserId,
        candidateId: candidateId.trim().slice(0, 64),
        candidateName: candidateName.trim().slice(0, 120),
        candidateEmail: typeof candidateEmail === 'string' ? candidateEmail.trim().slice(0, 180) : '',
        companyName: safeCompany,
        jobTitle: safeRole,
        roundType: safeRound,
        agentOpeningBrief: sessionPacket.agentOpeningBrief,
        questions: sessionPacket.questions,
        expiresAt,
      });

      void recordServerRouteAudit(req, {
        category: 'interview_room',
        action: `Minted 48h locked AI guest portal link (${safeRound})`,
        subject: `${candidateName.trim().slice(0, 120)} (${candidateId.trim().slice(0, 64)})`,
      });

      res.json({
        invite: toGuestInviteSummary(savedInvite),
        agentOpeningBrief: savedInvite.agentOpeningBrief,
      });
    } catch (error: unknown) {
      sendGeminiErrorResponse(
        res,
        'POST /api/guest-invites',
        error,
        'Failed to create candidate portal invite.'
      );
    }
  });

  app.get('/api/guest-invites', requireAuth, async (req: AuthRequest, res) => {
    try {
      const userId = await resolveDbUserId(req);
      const rows = await listGuestInvitesByUser(userId);
      res.json({ invites: rows.map(toGuestInviteSummary) });
    } catch (error) {
      console.error('GET /api/guest-invites failed:', error);
      res.status(500).json({ error: 'Failed to load guest interview invites.' });
    }
  });

  app.post('/api/guest-invites/preview-status', async (req, res) => {
    try {
      const { tokens } = req.body || {};
      const validTokens = Array.isArray(tokens) ? tokens.filter(isValidGuestToken) : [];
      const rows = await listFallbackInvitesByTokens(validTokens);
      res.json({ invites: rows.map(toGuestInviteSummary) });
    } catch (error) {
      console.error('POST /api/guest-invites/preview-status failed:', error);
      res.status(500).json({ error: 'Failed to check invite status.' });
    }
  });

  app.get('/api/guest-invites/:token/feedback', async (req, res) => {
    try {
      const { token } = req.params;
      if (!isValidGuestToken(token)) {
        res.status(400).json({ error: 'Invalid invite token format.' });
        return;
      }

      const invite = await getGuestInviteByToken(token);
      if (!invite) {
        res.status(404).json({ error: 'Interview invite not found.' });
        return;
      }

      // Enforce recruiter ownership whenever the invite belongs to an authenticated recruiter workspace
      if (invite.userId !== null) {
        const authHeader = req.headers.authorization;
        if (!authHeader || !authHeader.startsWith('Bearer ')) {
          res.status(401).json({ error: 'Unauthorized: Sign in required to read synced candidate evaluation.' });
          return;
        }
        try {
          const decoded = await adminAuth.verifyIdToken(authHeader.slice('Bearer '.length).trim());
          const dbUser = await getOrCreateUser(
            decoded.uid,
            decoded.email || '',
            typeof decoded.name === 'string' ? decoded.name : null
          );
          if (dbUser.id !== invite.userId) {
            res.status(403).json({ error: 'Forbidden: You do not own this candidate invite.' });
            return;
          }
        } catch {
          res.status(401).json({ error: 'Unauthorized: Invalid session token.' });
          return;
        }
      }

      if (invite.status !== 'completed' || !invite.submissionPayload) {
        res.status(409).json({ error: 'Candidate has not completed this assessment yet.' });
        return;
      }

      res.json({
        candidateId: invite.candidateId,
        candidateName: invite.candidateName,
        feedbackReport: invite.submissionPayload.feedbackReport,
        submission: invite.submissionPayload,
      });
    } catch (error) {
      console.error('GET /api/guest-invites/:token/feedback failed:', error);
      res.status(500).json({ error: 'Failed to retrieve completed guest assessment.' });
    }
  });

  app.get('/api/guest-portal/:token', async (req, res) => {
    try {
      const { token } = req.params;
      if (!isValidGuestToken(token)) {
        res.status(400).json({ error: 'Invalid interview portal link.' });
        return;
      }

      const invite = await getGuestInviteByToken(token);
      if (!invite) {
        res.status(404).json({ error: 'Interview portal link not found or revoked.' });
        return;
      }

      const candidateFirstName = invite.candidateName.split(' ')[0] || 'Candidate';

      if (invite.status === 'completed') {
        res.json({
          status: 'completed',
          companyName: invite.companyName,
          jobTitle: invite.jobTitle,
          candidateFirstName,
          roundType: invite.roundType,
          submittedAt: invite.submittedAt ? new Date(invite.submittedAt).toISOString() : undefined,
        });
        return;
      }

      if (new Date() > new Date(invite.expiresAt)) {
        res.status(410).json({
          status: 'expired',
          error: 'This 48-hour candidate interview portal link has expired.',
        });
        return;
      }

      res.json({
        status: 'active',
        companyName: invite.companyName,
        jobTitle: invite.jobTitle,
        candidateFirstName,
        roundType: invite.roundType,
        agentOpeningBrief: invite.agentOpeningBrief,
        questions: invite.questions,
        expiresAt: new Date(invite.expiresAt).toISOString(),
      });
    } catch (error) {
      console.error('GET /api/guest-portal/:token failed:', error);
      res.status(500).json({ error: 'Failed to load candidate interview portal.' });
    }
  });

  app.post('/api/guest-portal/:token/probe', async (req, res) => {
    try {
      const { token } = req.params;
      if (!isValidGuestToken(token)) {
        res.status(400).json({ error: 'Invalid interview portal token.' });
        return;
      }

      const invite = await getGuestInviteByToken(token);
      if (!invite) {
        res.status(404).json({ error: 'Interview invite not found.' });
        return;
      }
      if (invite.status !== 'active') {
        res.status(409).json({ error: 'This assessment has already been submitted and locked.' });
        return;
      }
      if (new Date() > new Date(invite.expiresAt)) {
        res.status(410).json({ error: 'This interview portal link has expired.' });
        return;
      }

      const { questionId, candidateAnswer } = req.body || {};
      if (typeof questionId !== 'string' || typeof candidateAnswer !== 'string' || !candidateAnswer.trim()) {
        res.status(400).json({ error: 'Question ID and candidate answer are required.' });
        return;
      }

      const questionObj = invite.questions.find((q) => q.id === questionId);
      if (!questionObj) {
        res.status(400).json({ error: 'Question does not belong to this assessment session.' });
        return;
      }

      const probeResult = await runGuestConductorProbe({
        candidateName: invite.candidateName,
        targetRole: invite.jobTitle,
        questionCategory: questionObj.category,
        questionText: questionObj.question,
        candidateAnswer,
      });

      res.json(probeResult);
    } catch (error: unknown) {
      sendGeminiErrorResponse(
        res,
        'POST /api/guest-portal/:token/probe',
        error,
        'Conductor agent error.'
      );
    }
  });

  app.post('/api/guest-portal/:token/code-run', async (req, res) => {
    try {
      const { token } = req.params;
      if (!isValidGuestToken(token)) {
        res.status(400).json({ error: 'Invalid interview portal token.' });
        return;
      }

      const invite = await getGuestInviteByToken(token);
      if (!invite) {
        res.status(404).json({ error: 'Interview invite not found.' });
        return;
      }
      if (invite.status !== 'active') {
        res.status(409).json({ error: 'This assessment has already been submitted and locked.' });
        return;
      }
      if (new Date() > new Date(invite.expiresAt)) {
        res.status(410).json({ error: 'This interview portal link has expired.' });
        return;
      }

      const { questionId, code, language } = req.body || {};
      if (typeof questionId !== 'string' || typeof code !== 'string' || !code.trim()) {
        res.status(400).json({ error: 'Question ID and code source are required.' });
        return;
      }

      const questionObj = invite.questions.find((q) => q.id === questionId);
      if (!questionObj || questionObj.answerType !== 'code') {
        res.status(400).json({ error: 'Coding question not found in this invite.' });
        return;
      }

      const execution = executeRealJsTsSandbox({
        code,
        language:
          typeof language === 'string' && language.trim()
            ? language
            : questionObj.codeLanguage || 'typescript',
        testCases: questionObj.testCases || [],
      });

      res.json({ execution });
    } catch (error) {
      console.error('POST /api/guest-portal/:token/code-run failed:', error);
      res.status(500).json({ error: 'Failed to execute code in guest sandbox.' });
    }
  });

  app.post('/api/guest-portal/:token/submit', async (req, res) => {
    try {
      const { token } = req.params;
      if (!isValidGuestToken(token)) {
        res.status(400).json({ error: 'Invalid interview portal token.' });
        return;
      }

      const invite = await getGuestInviteByToken(token);
      if (!invite) {
        res.status(404).json({ error: 'Interview invite not found.' });
        return;
      }
      if (invite.status === 'completed') {
        res.status(409).json({ error: 'This interview assessment has already been submitted.' });
        return;
      }
      if (new Date() > new Date(invite.expiresAt)) {
        res.status(410).json({ error: 'This interview portal link has expired.' });
        return;
      }

      const { durationSeconds, answers, integrity, consent } = req.body || {};
      if (consent && consent.automatedEvaluation === false) {
        res.status(400).json({ error: 'Candidate consent for automated evaluation is required before submitting.' });
        return;
      }
      if (!Array.isArray(answers) || answers.length === 0) {
        res.status(400).json({ error: 'At least one interview response is required to submit.' });
        return;
      }

      const sanitizedAnswers: GuestAnswerRecord[] = answers.slice(0, 8).map((a: any, idx: number) => ({
        questionId: typeof a?.questionId === 'string' ? a.questionId : `gq-${idx + 1}`,
        category: typeof a?.category === 'string' ? a.category.slice(0, 80) : 'Assessment',
        question: typeof a?.question === 'string' ? a.question.slice(0, 600) : '',
        answerText: typeof a?.answerText === 'string' ? a.answerText.slice(0, 6000) : '',
        answerMode: a?.answerMode === 'code' || a?.answerMode === 'voice' ? a.answerMode : 'text',
        followUpQuestion: typeof a?.followUpQuestion === 'string' ? a.followUpQuestion.slice(0, 500) : undefined,
        followUpAnswer: typeof a?.followUpAnswer === 'string' ? a.followUpAnswer.slice(0, 4000) : undefined,
        durationSec: Math.max(1, Math.min(3600, Math.round(Number(a?.durationSec) || 60))),
        codeExecutionSummary:
          a?.codeExecutionSummary && typeof a.codeExecutionSummary === 'object'
            ? {
                passed: Number(a.codeExecutionSummary.passed) || 0,
                total: Number(a.codeExecutionSummary.total) || 0,
                executionTimeMs: Number(a.codeExecutionSummary.executionTimeMs) || 0,
                language: String(a.codeExecutionSummary.language || 'typescript').slice(0, 30),
                compileError: a.codeExecutionSummary.compileError
                  ? String(a.codeExecutionSummary.compileError).slice(0, 300)
                  : undefined,
              }
            : undefined,
      }));

      const tabSwitches = Math.max(0, Math.min(100, Math.round(Number(integrity?.tabSwitches) || 0)));
      const pasteCount = Math.max(0, Math.min(100, Math.round(Number(integrity?.pasteCount) || 0)));
      const fullscreenExits = Math.max(0, Math.min(100, Math.round(Number(integrity?.fullscreenExits) || 0)));
      const tamperEventsCount = Math.max(0, Math.min(100, Math.round(Number(integrity?.tamperEventsCount) || 0)));
      const cameraVerified = Boolean(integrity?.cameraVerified);
      const rawEvents: GuestIntegrityEvent[] = Array.isArray(integrity?.events)
        ? integrity.events.slice(0, 60).map((e: any, idx: number) => ({
            id: typeof e?.id === 'string' ? e.id.slice(0, 50) : `evt-${idx}`,
            timestamp: typeof e?.timestamp === 'string' ? e.timestamp.slice(0, 32) : '',
            type:
              e?.type === 'tab_switch' ||
              e?.type === 'paste_detected' ||
              e?.type === 'fullscreen_exit' ||
              e?.type === 'devtools_open' ||
              e?.type === 'window_resize' ||
              e?.type === 'camera_lost' ||
              e?.type === 'focus_restored'
                ? e.type
                : 'tab_switch',
            details: typeof e?.details === 'string' ? e.details.slice(0, 240) : '',
          }))
        : [];

      const trustIndex = Math.max(
        15,
        Math.min(
          100,
          100 -
            tabSwitches * 8 -
            pasteCount * 10 -
            fullscreenExits * 14 -
            tamperEventsCount * 10 -
            (cameraVerified ? 0 : 5)
        )
      );
      const integrityStatus =
        trustIndex >= 85 ? 'Verified Optimal' : trustIndex >= 70 ? 'Moderate Variance' : 'Requires Review';

      const normalizedIntegrity = {
        trustIndex,
        status: integrityStatus,
        tabSwitches,
        pasteCount,
        fullscreenExits,
        tamperEventsCount,
        cameraVerified,
        events: rawEvents,
      };

      const safeDurationSec = Math.max(10, Math.min(7200, Math.round(Number(durationSeconds) || 60)));

      const aiEval = await evaluateGuestSubmissionWithGemini({
        candidateName: invite.candidateName,
        targetRole: invite.jobTitle,
        companyName: invite.companyName,
        roundType: invite.roundType,
        durationSeconds: safeDurationSec,
        answers: sanitizedAnswers,
        integrity: normalizedIntegrity,
      });

      const submittedAtIso = new Date().toISOString();
      const roundLabel =
        invite.roundType === 'coding'
          ? 'coding'
          : invite.roundType === 'system_design'
            ? 'system_design'
            : invite.roundType === 'behavioral'
              ? 'behavioral'
              : 'technical';

      const feedbackReport: InterviewRoundFeedback = {
        id: `fb-guest-${invite.token.slice(0, 10)}-${Date.now()}`,
        candidateId: invite.candidateId,
        candidateName: invite.candidateName,
        interviewerName: 'Guest Portal Agent Panel',
        interviewerRole: 'Locked Candidate Portal + Integrity Proctor',
        roundName: `Guest Portal AI (${invite.roundType})`,
        roundType: roundLabel,
        interviewDate: submittedAtIso.slice(0, 10),
        durationMinutes: Math.max(1, Math.round(safeDurationSec / 60)),
        rawNotes: [
          `[Guest Portal Auto-Submitted | Trust Index: ${trustIndex}% (${integrityStatus}) | Tab Switches: ${tabSwitches} | Pastes: ${pasteCount}]`,
          aiEval.integrityAuditSummary,
          aiEval.conclusion.formattedNotesMarkdown,
        ].join('\n\n'),
        ratings: aiEval.ratings,
        overallRecommendation: aiEval.conclusion.recommendedOutcome,
        auto_notes: aiEval.autoNotes,
        conclusion: aiEval.conclusion,
        evaluationReport: {
          executiveSummary: aiEval.conclusion.finalConclusion,
          calibratedLevel: aiEval.conclusion.calibratedLevel,
          hiringVerdict: aiEval.conclusion.recommendedOutcome,
          compositeScore: aiEval.conclusion.compositeScore,
          confidenceScorePercent: Math.max(70, Math.min(96, trustIndex)),
          coreStrengths: aiEval.conclusion.keyStrengths.map((s) => ({
            title: s.slice(0, 60),
            evidence: s,
            signalStrength: 'Strong',
          })),
          riskFactorsOrGaps: [
            ...aiEval.conclusion.areasToProbeOrRisks.map((r) => ({
              concern: r.slice(0, 60),
              context: r,
              severity: 'Medium' as const,
              mitigation: 'Verify during live panel follow-up.',
            })),
            ...(tabSwitches > 0 || pasteCount > 0
              ? [
                  {
                    concern: 'Environmental Integrity Flags',
                    context: aiEval.integrityAuditSummary,
                    severity: trustIndex < 70 ? ('High' as const) : ('Low' as const),
                    mitigation: 'Review timestamped integrity audit log in submission.',
                  },
                ]
              : []),
          ],
          competencyEvaluations: [
            {
              competency: 'Technical Depth',
              score: aiEval.ratings.technicalDepth,
              benchmark: 'Bar: 7.5+',
              verdict: aiEval.ratings.technicalDepth >= 8 ? 'Exceeds Bar' : aiEval.ratings.technicalDepth >= 6.5 ? 'Meets Bar' : 'Below Bar',
              observations: aiEval.turnEvaluations[0]?.feedback || 'Assessed across submitted responses.',
            },
            {
              competency: 'System Architecture',
              score: aiEval.ratings.systemArchitecture,
              benchmark: 'Bar: 7.5+',
              verdict: aiEval.ratings.systemArchitecture >= 8 ? 'Exceeds Bar' : aiEval.ratings.systemArchitecture >= 6.5 ? 'Meets Bar' : 'Below Bar',
              observations: 'Evaluated architectural trade-offs and edge-case depth.',
            },
            {
              competency: 'Communication & Clarity',
              score: aiEval.ratings.communicationClarity,
              benchmark: 'Bar: 7.0+',
              verdict: aiEval.ratings.communicationClarity >= 8 ? 'Exceeds Bar' : aiEval.ratings.communicationClarity >= 6.5 ? 'Meets Bar' : 'Below Bar',
              observations: 'Evaluated structure and articulation clarity.',
            },
          ],
          questionDeepDives: sanitizedAnswers.map((ans, idx) => ({
            topic: ans.category,
            candidateResponseSummary: ans.answerText.slice(0, 260),
            technicalTradeoffsNoted: aiEval.turnEvaluations[idx]?.feedback || '',
            verdict: `${aiEval.turnEvaluations[idx]?.scoreOutOf10 ?? 7}/10`,
          })),
          onboardingFocusAreas: aiEval.conclusion.recommendedNextSteps,
          recommendedNextSteps: aiEval.conclusion.recommendedNextSteps.join(' '),
          generatedAt: submittedAtIso,
          engineVersion: aiEval.conclusion.engine,
        },
        createdAt: submittedAtIso,
        updatedAt: submittedAtIso,
      };

      const normalizedConsent: GuestConsentRecord = {
        automatedEvaluation: consent?.automatedEvaluation !== false,
        recordingAndTranscript: Boolean(consent?.recordingAndTranscript ?? cameraVerified),
        talentPoolRetention: Boolean(consent?.talentPoolRetention),
        consentedAt:
          typeof consent?.consentedAt === 'string' && consent.consentedAt
            ? consent.consentedAt.slice(0, 40)
            : submittedAtIso,
      };

      const submissionPayload: GuestPortalSubmissionPayload = {
        submittedAt: submittedAtIso,
        durationSeconds: safeDurationSec,
        answers: sanitizedAnswers,
        integrity: normalizedIntegrity,
        feedbackReport,
        consent: normalizedConsent,
      };

      const auditEvent = {
        timestamp: new Date().toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        }),
        actor: 'Guest Portal Agent',
        action: `Candidate submitted locked guest interview (${aiEval.conclusion.recommendedOutcome}, ${aiEval.conclusion.compositeScore}/100, Trust: ${trustIndex}%)`,
        subject: `${invite.candidateName} (${invite.candidateId})`,
      };

      await completeGuestInviteSubmission({
        token,
        submissionPayload,
        candidateFeedback: feedbackReport,
        auditEvent,
      });

      void recordServerRouteAudit(req, {
        category: 'interview_room',
        severity: trustIndex < 70 ? 'warning' : 'info',
        fallbackRole: 'candidate',
        action: `Candidate submitted locked guest portal assessment (${aiEval.conclusion.recommendedOutcome}, ${aiEval.conclusion.compositeScore}/100, Trust: ${trustIndex}%)`,
        subject: `${invite.candidateName} (${invite.candidateId})`,
        metadata: {
          trustIndex,
          compositeScore: aiEval.conclusion.compositeScore,
          roundType: invite.roundType,
        },
      });

      const receiptCode = `GUEST-${invite.candidateId}-${token.slice(0, 6).toUpperCase()}`;
      res.json({
        ok: true,
        receiptCode,
        submittedAt: submittedAtIso,
      });
    } catch (error: unknown) {
      sendGeminiErrorResponse(
        res,
        'POST /api/guest-portal/:token/submit',
        error,
        'Failed to evaluate and submit guest interview.'
      );
    }
  });

  // ---------------------------------------------------------------------------
  // Preview-Only Public Job Apply Link Store (used only when unauthenticated)
  // ---------------------------------------------------------------------------
  const localPreviewPublicJobs = new Map<
    string,
    {
      jobSlug: string;
      companyId: 'local-preview';
      companyName: string;
      jobTitle: string;
      location: string;
      headcount: number;
      salaryBudget: string;
      timeline: string;
      requirements: string;
      jd: string;
      isActive: boolean;
      retentionDays: number;
      cutoffScore: number;
      createdByUid: string;
      createdAt: string;
      updatedAt: string;
    }
  >();
  const localPreviewApplications = new Map<
    string,
    {
      applicationId: string;
      companyId: 'local-preview';
      jobSlug: string;
      jobTitle: string;
      applicantName: string;
      applicantEmail: string;
      applicantPhone: string;
      linkedinUrl: string;
      githubUrl: string;
      portfolioUrl: string;
      workHighlights: string;
      resumeText: string;
      sourceFileName: string;
      consentAutomatedEvaluation: boolean;
      consentTalentPoolRetention: boolean;
      retentionDays: number;
      retentionExpiresAt: string;
      status: 'submitted' | 'imported';
      importedCandidateId: string | null;
      submittedAt: string;
      updatedAt: string;
    }
  >();

  const isSafeSlug = (val: unknown): val is string =>
    typeof val === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(val);

  const clampServerStr = (val: unknown, maxLen: number, fallback = '') =>
    typeof val === 'string' ? val.trim().slice(0, maxLen) : fallback;

  const cleanHttpUrl = (val: unknown) => {
    const raw = clampServerStr(val, 300);
    if (!raw) return '';
    try {
      const parsed = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
      return parsed.protocol === 'http:' || parsed.protocol === 'https:'
        ? parsed.toString().slice(0, 300)
        : '';
    } catch {
      return '';
    }
  };

  app.get('/api/public-jobs/local-preview', (_req, res) => {
    const jobs = Array.from(localPreviewPublicJobs.values()).sort((a, b) =>
      b.updatedAt.localeCompare(a.updatedAt)
    );
    res.json({ jobs });
  });

  app.post('/api/public-jobs/local-preview', (req, res) => {
    const body = req.body || {};
    const jobSlug = isSafeSlug(body.jobSlug) ? body.jobSlug : `role-${Date.now()}`;
    const jobTitle = clampServerStr(body.jobTitle, 140);
    if (jobTitle.length < 2) {
      res.status(400).json({ error: 'Job title must be at least 2 characters.' });
      return;
    }
    if (!localPreviewPublicJobs.has(jobSlug) && localPreviewPublicJobs.size >= 25) {
      const oldestKey = localPreviewPublicJobs.keys().next().value;
      if (oldestKey) localPreviewPublicJobs.delete(oldestKey);
    }
    const existing = localPreviewPublicJobs.get(jobSlug);
    const nowIso = new Date().toISOString();
    const record = {
      jobSlug,
      companyId: 'local-preview' as const,
      companyName: clampServerStr(body.companyName, 120, 'Hiring Company'),
      jobTitle,
      location: clampServerStr(body.location, 120, 'Remote / Hybrid'),
      headcount: Math.max(1, Math.min(500, Math.round(Number(body.headcount) || 1))),
      salaryBudget: clampServerStr(body.salaryBudget, 80, 'Competitive'),
      timeline: clampServerStr(body.timeline, 80, 'Open until filled'),
      requirements: clampServerStr(body.requirements, 2000),
      jd: clampServerStr(body.jd, 15000),
      isActive: body.isActive !== false,
      retentionDays: Math.max(7, Math.min(365, Math.round(Number(body.retentionDays) || 90))),
      cutoffScore: Math.max(0, Math.min(100, Math.round(Number(body.cutoffScore) || 75))),
      createdByUid: 'local-preview-user',
      createdAt: existing?.createdAt || nowIso,
      updatedAt: nowIso,
    };
    localPreviewPublicJobs.set(jobSlug, record);
    res.json({ job: record });
  });

  app.get('/api/public-jobs/local-preview/applications', (_req, res) => {
    const applications = Array.from(localPreviewApplications.values()).sort((a, b) =>
      b.submittedAt.localeCompare(a.submittedAt)
    );
    res.json({ applications });
  });

  app.post('/api/public-jobs/local-preview/applications/:applicationId/import', (req, res) => {
    const { applicationId } = req.params;
    if (!isSafeSlug(applicationId)) {
      res.status(400).json({ error: 'Invalid application ID.' });
      return;
    }
    const existing = localPreviewApplications.get(applicationId);
    if (!existing) {
      res.status(404).json({ error: 'Application not found.' });
      return;
    }
    existing.status = 'imported';
    existing.importedCandidateId = isSafeSlug(req.body?.candidateId)
      ? req.body.candidateId
      : existing.importedCandidateId;
    existing.updatedAt = new Date().toISOString();
    res.json({ ok: true });
  });

  app.get('/api/public-jobs/local-preview/:jobSlug', (req, res) => {
    const { jobSlug } = req.params;
    if (!isSafeSlug(jobSlug)) {
      res.status(400).json({ error: 'Invalid job slug.' });
      return;
    }
    const job = localPreviewPublicJobs.get(jobSlug);
    if (!job) {
      res.status(404).json({ error: 'Public job posting not found.' });
      return;
    }
    res.json({ job });
  });

  app.patch('/api/public-jobs/local-preview/:jobSlug', (req, res) => {
    const { jobSlug } = req.params;
    if (!isSafeSlug(jobSlug)) {
      res.status(400).json({ error: 'Invalid job slug.' });
      return;
    }
    const job = localPreviewPublicJobs.get(jobSlug);
    if (!job) {
      res.status(404).json({ error: 'Public job posting not found.' });
      return;
    }
    job.isActive = Boolean(req.body?.isActive);
    job.updatedAt = new Date().toISOString();
    res.json({ job });
  });

  app.delete('/api/public-jobs/local-preview/:jobSlug', (req, res) => {
    const { jobSlug } = req.params;
    if (!isSafeSlug(jobSlug)) {
      res.status(400).json({ error: 'Invalid job slug.' });
      return;
    }
    localPreviewPublicJobs.delete(jobSlug);
    res.json({ ok: true });
  });

  app.post('/api/public-jobs/local-preview/:jobSlug/apply', (req, res) => {
    const { jobSlug } = req.params;
    if (!isSafeSlug(jobSlug)) {
      res.status(400).json({ error: 'Invalid job slug.' });
      return;
    }
    const job = localPreviewPublicJobs.get(jobSlug);
    if (!job) {
      res.status(404).json({ error: 'Job posting not found.' });
      return;
    }
    if (!job.isActive) {
      res.status(410).json({ error: 'This role is currently closed and no longer accepting applications.' });
      return;
    }
    const body = req.body || {};
    if (body.consentAutomatedEvaluation !== true) {
      res.status(400).json({ error: 'Automated evaluation consent is required before submitting.' });
      return;
    }
    const applicantName = clampServerStr(body.applicantName, 140);
    const applicantEmail = clampServerStr(body.applicantEmail, 160).toLowerCase();
    const resumeText = clampServerStr(body.resumeText, 35000);
    if (applicantName.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(applicantEmail) || resumeText.length < 20) {
      res.status(400).json({ error: 'Valid full name, email, and resume text are required.' });
      return;
    }

    const applicationId = isSafeSlug(body.applicationId)
      ? body.applicationId
      : `app-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    if (localPreviewApplications.size >= 100) {
      const oldestKey = localPreviewApplications.keys().next().value;
      if (oldestKey) localPreviewApplications.delete(oldestKey);
    }
    const nowIso = new Date().toISOString();
    const retentionDays = job.retentionDays || 90;
    const retentionExpiresAt = clampServerStr(
      body.retentionExpiresAt,
      40,
      new Date(Date.now() + retentionDays * 24 * 60 * 60 * 1000).toISOString()
    );

    const record = {
      applicationId,
      companyId: 'local-preview' as const,
      jobSlug,
      jobTitle: job.jobTitle,
      applicantName,
      applicantEmail,
      applicantPhone: clampServerStr(body.applicantPhone, 40),
      linkedinUrl: cleanHttpUrl(body.linkedinUrl),
      githubUrl: cleanHttpUrl(body.githubUrl),
      portfolioUrl: cleanHttpUrl(body.portfolioUrl),
      workHighlights: clampServerStr(body.workHighlights, 2000),
      resumeText,
      sourceFileName: clampServerStr(body.sourceFileName, 200),
      consentAutomatedEvaluation: true,
      consentTalentPoolRetention: Boolean(body.consentTalentPoolRetention),
      retentionDays,
      retentionExpiresAt,
      status: 'submitted' as const,
      importedCandidateId: null,
      submittedAt: nowIso,
      updatedAt: nowIso,
    };
    localPreviewApplications.set(applicationId, record);
    res.json({ applicationId, submittedAt: nowIso });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${port}`);
  });
}

startServer();
