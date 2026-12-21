import fs from 'fs';
import path from 'path';
import { and, desc, eq } from 'drizzle-orm';
import { db, isDbConnectivityError, isSqlAvailable, markSqlUnavailable } from './index.ts';
import { auditEvents, candidates, guestInterviewInvites } from './schema.ts';
import type {
  AuditEvent,
  Candidate,
  GuestPortalQuestion,
  GuestPortalSubmissionPayload,
  InterviewRoundFeedback,
} from '../types/index.ts';

export interface GuestInviteRecord {
  id: number;
  token: string;
  userId: number | null;
  candidateId: string;
  candidateName: string;
  candidateEmail: string;
  companyName: string;
  jobTitle: string;
  roundType: string;
  agentOpeningBrief: string;
  questions: GuestPortalQuestion[];
  status: string;
  expiresAt: Date;
  submittedAt: Date | null;
  submissionPayload: GuestPortalSubmissionPayload | null;
  createdAt: Date;
}

const FALLBACK_INVITES_FILE = path.resolve(process.cwd(), 'data', 'guest-invites.json');
const fallbackInviteStore = new Map<string, GuestInviteRecord>();
let fallbackLoadedFromDisk = false;
let fallbackSeqId = 1;

function hydrateFallbackInvitesFromDisk(): void {
  if (fallbackLoadedFromDisk) return;
  fallbackLoadedFromDisk = true;
  try {
    if (!fs.existsSync(FALLBACK_INVITES_FILE)) return;
    const raw = fs.readFileSync(FALLBACK_INVITES_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Array<
      Omit<GuestInviteRecord, 'expiresAt' | 'submittedAt' | 'createdAt'> & {
        expiresAt: string;
        submittedAt: string | null;
        createdAt: string;
      }
    >;
    if (Array.isArray(parsed)) {
      for (const item of parsed) {
        if (!item?.token) continue;
        fallbackInviteStore.set(item.token, {
          ...item,
          expiresAt: new Date(item.expiresAt),
          submittedAt: item.submittedAt ? new Date(item.submittedAt) : null,
          createdAt: new Date(item.createdAt),
        });
        if (typeof item.id === 'number' && item.id >= fallbackSeqId) {
          fallbackSeqId = item.id + 1;
        }
      }
    }
  } catch {
    // Non-blocking fallback cache load
  }
}

function persistFallbackInvitesToDisk(): void {
  try {
    fs.mkdirSync(path.dirname(FALLBACK_INVITES_FILE), { recursive: true });
    const rows = Array.from(fallbackInviteStore.values())
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .slice(0, 100);
    fs.writeFileSync(FALLBACK_INVITES_FILE, JSON.stringify(rows, null, 2), 'utf8');
  } catch {
    // Non-blocking fallback cache write
  }
}

export async function createGuestInviteRecord(params: {
  token: string;
  userId: number | null;
  candidateId: string;
  candidateName: string;
  candidateEmail: string;
  companyName: string;
  jobTitle: string;
  roundType: string;
  agentOpeningBrief: string;
  questions: GuestPortalQuestion[];
  expiresAt: Date;
}): Promise<GuestInviteRecord> {
  hydrateFallbackInvitesFromDisk();

  const buildFallbackRow = (): GuestInviteRecord => {
    const fallbackRow: GuestInviteRecord = {
      id: fallbackSeqId++,
      token: params.token,
      userId: params.userId,
      candidateId: params.candidateId,
      candidateName: params.candidateName,
      candidateEmail: params.candidateEmail,
      companyName: params.companyName,
      jobTitle: params.jobTitle,
      roundType: params.roundType,
      agentOpeningBrief: params.agentOpeningBrief,
      questions: params.questions,
      status: 'active',
      expiresAt: params.expiresAt,
      submittedAt: null,
      submissionPayload: null,
      createdAt: new Date(),
    };
    fallbackInviteStore.set(fallbackRow.token, fallbackRow);
    persistFallbackInvitesToDisk();
    return fallbackRow;
  };

  if (!isSqlAvailable()) {
    return buildFallbackRow();
  }

  try {
    const inserted = await db
      .insert(guestInterviewInvites)
      .values({
        token: params.token,
        userId: params.userId,
        candidateId: params.candidateId,
        candidateName: params.candidateName,
        candidateEmail: params.candidateEmail,
        companyName: params.companyName,
        jobTitle: params.jobTitle,
        roundType: params.roundType,
        agentOpeningBrief: params.agentOpeningBrief,
        questions: params.questions,
        status: 'active',
        expiresAt: params.expiresAt,
      })
      .returning();

    const row = inserted[0];
    fallbackInviteStore.set(row.token, row);
    persistFallbackInvitesToDisk();
    return row;
  } catch (error) {
    if (isDbConnectivityError(error)) {
      markSqlUnavailable(error instanceof Error ? error.message : 'createGuestInviteRecord failed');
      return buildFallbackRow();
    }
    console.error('Database write failed in createGuestInviteRecord:', error);
    throw new Error('Failed to create candidate portal invite.', { cause: error });
  }
}

export async function getGuestInviteByToken(token: string): Promise<GuestInviteRecord | null> {
  hydrateFallbackInvitesFromDisk();

  if (!isSqlAvailable()) {
    return fallbackInviteStore.get(token) || null;
  }

  try {
    const rows = await db
      .select()
      .from(guestInterviewInvites)
      .where(eq(guestInterviewInvites.token, token))
      .limit(1);

    if (rows[0]) {
      return rows[0];
    }
    return fallbackInviteStore.get(token) || null;
  } catch (error) {
    if (isDbConnectivityError(error)) {
      markSqlUnavailable(error instanceof Error ? error.message : 'getGuestInviteByToken failed');
      return fallbackInviteStore.get(token) || null;
    }
    console.error('Database read failed in getGuestInviteByToken:', error);
    throw new Error('Failed to load candidate portal invite.', { cause: error });
  }
}

export async function listGuestInvitesByUser(userId: number): Promise<GuestInviteRecord[]> {
  hydrateFallbackInvitesFromDisk();

  const getFallbackForUser = () =>
    Array.from(fallbackInviteStore.values())
      .filter((r) => r.userId === userId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  if (!isSqlAvailable()) {
    return getFallbackForUser();
  }

  try {
    const rows = await db
      .select()
      .from(guestInterviewInvites)
      .where(eq(guestInterviewInvites.userId, userId))
      .orderBy(desc(guestInterviewInvites.createdAt))
      .limit(30);
    return rows;
  } catch (error) {
    if (isDbConnectivityError(error)) {
      markSqlUnavailable(error instanceof Error ? error.message : 'listGuestInvitesByUser failed');
      return getFallbackForUser();
    }
    console.error('Database read failed in listGuestInvitesByUser:', error);
    throw new Error('Failed to list candidate portal invites.', { cause: error });
  }
}

export async function listFallbackInvitesByTokens(tokens: string[]): Promise<GuestInviteRecord[]> {
  const cleanTokens = tokens.slice(0, 20);
  const results: GuestInviteRecord[] = [];
  for (const tok of cleanTokens) {
    const rec = await getGuestInviteByToken(tok);
    if (rec && rec.userId === null) {
      results.push(rec);
    }
  }
  return results.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

export async function completeGuestInviteSubmission(params: {
  token: string;
  submissionPayload: GuestPortalSubmissionPayload;
  candidateFeedback: InterviewRoundFeedback;
  auditEvent: AuditEvent;
}): Promise<GuestInviteRecord | null> {
  const existing = await getGuestInviteByToken(params.token);
  if (!existing) return null;

  const submittedAt = new Date();
  const updatedFallback: GuestInviteRecord = {
    ...existing,
    status: 'completed',
    submittedAt,
    submissionPayload: params.submissionPayload,
  };

  if (!isSqlAvailable()) {
    fallbackInviteStore.set(params.token, updatedFallback);
    persistFallbackInvitesToDisk();
    return updatedFallback;
  }

  try {
    const updatedRows = await db
      .update(guestInterviewInvites)
      .set({
        status: 'completed',
        submittedAt,
        submissionPayload: params.submissionPayload,
      })
      .where(eq(guestInterviewInvites.token, params.token))
      .returning();

    const updatedInvite = updatedRows[0] || updatedFallback;
    fallbackInviteStore.set(params.token, updatedInvite);
    persistFallbackInvitesToDisk();

    if (existing.userId !== null) {
      const candRows = await db
        .select()
        .from(candidates)
        .where(
          and(
            eq(candidates.userId, existing.userId),
            eq(candidates.candidateId, existing.candidateId)
          )
        )
        .limit(1);

      if (candRows[0]) {
        const currentCand: Candidate = candRows[0].payload;
        const prevReports = Array.isArray(currentCand.interview_feedback_reports)
          ? currentCand.interview_feedback_reports
          : [];
        const withoutDup = prevReports.filter((r) => r.id !== params.candidateFeedback.id);
        const currentStage = currentCand.stage || 'Screening';
        const needsStageReview = currentStage === 'Screening';
        const pendingRec = needsStageReview
          ? {
              id: `rec-guest-${Date.now()}-${existing.candidateId}`,
              recommendedStage: 'Interview' as const,
              recommendedDecisionStatus: 'Advanced by recruiter' as const,
              recommendedRound: 'technical' as const,
              source: 'guest_portal' as const,
              sourceLabel: 'Guest Portal Submission',
              rationale: `Completed guest interview (${params.candidateFeedback.overallRecommendation}). Recruiter click required before moving from ${currentStage} to Interview.`,
              verdict: params.candidateFeedback.overallRecommendation,
              createdAt: new Date().toISOString(),
            }
          : currentCand.pending_stage_recommendation || null;

        const updatedPayload: Candidate = {
          ...currentCand,
          stage: currentStage,
          interview_feedback_reports: [params.candidateFeedback, ...withoutDup],
          pending_stage_recommendation: pendingRec,
          human_approval: needsStageReview
            ? { status: 'pending_approval' }
            : currentCand.human_approval,
        };

        await db
          .update(candidates)
          .set({
            stage: currentStage,
            payload: updatedPayload,
            updatedAt: new Date(),
          })
          .where(eq(candidates.id, candRows[0].id));
      }

      await db.insert(auditEvents).values({
        userId: existing.userId,
        timestamp: params.auditEvent.timestamp,
        actor: params.auditEvent.actor,
        action: params.auditEvent.action,
        subject: params.auditEvent.subject,
      });
    }

    return updatedInvite;
  } catch (error) {
    if (isDbConnectivityError(error)) {
      markSqlUnavailable(error instanceof Error ? error.message : 'completeGuestInviteSubmission failed');
      fallbackInviteStore.set(params.token, updatedFallback);
      persistFallbackInvitesToDisk();
      return updatedFallback;
    }
    console.error('Database write failed in completeGuestInviteSubmission:', error);
    throw new Error('Failed to persist guest interview submission.', { cause: error });
  }
}
