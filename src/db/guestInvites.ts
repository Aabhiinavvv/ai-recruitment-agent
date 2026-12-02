import { and, desc, eq } from 'drizzle-orm';
import { db } from './index.ts';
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

// Resilient in-process mirror ONLY used when the Cloud SQL proxy socket is temporarily unavailable
const fallbackInviteStore = new Map<string, GuestInviteRecord>();
let fallbackSeqId = 1;

function isDbConnectivityError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  const code = (err as { code?: string } | null)?.code || '';
  return (
    code === 'ENOENT' ||
    code === 'ECONNREFUSED' ||
    code === 'ETIMEDOUT' ||
    msg.includes('ENOENT') ||
    msg.includes('ECONNREFUSED') ||
    msg.includes('Connection terminated') ||
    msg.includes('does not exist')
  );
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
    return row;
  } catch (error) {
    if (isDbConnectivityError(error)) {
      console.warn('Cloud SQL unavailable while creating guest invite; retaining server session record.');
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
      return fallbackRow;
    }
    console.error('Database write failed in createGuestInviteRecord:', error);
    throw new Error('Failed to create candidate portal invite.', { cause: error });
  }
}

export async function getGuestInviteByToken(token: string): Promise<GuestInviteRecord | null> {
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
      return fallbackInviteStore.get(token) || null;
    }
    console.error('Database read failed in getGuestInviteByToken:', error);
    throw new Error('Failed to load candidate portal invite.', { cause: error });
  }
}

export async function listGuestInvitesByUser(userId: number): Promise<GuestInviteRecord[]> {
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
      return Array.from(fallbackInviteStore.values())
        .filter((r) => r.userId === userId)
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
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
  return results.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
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

    const updatedInvite = updatedRows[0] || {
      ...existing,
      status: 'completed',
      submittedAt,
      submissionPayload: params.submissionPayload,
    };

    fallbackInviteStore.set(params.token, updatedInvite);

    // Sync directly into the recruiter's PostgreSQL candidate record & audit log when linked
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
        const nextStage =
          currentCand.stage === 'Screening' ? 'Interview' : currentCand.stage || 'Interview';

        const updatedPayload: Candidate = {
          ...currentCand,
          stage: nextStage,
          interview_feedback_reports: [params.candidateFeedback, ...withoutDup],
        };

        await db
          .update(candidates)
          .set({
            stage: nextStage,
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
      const updatedFallback: GuestInviteRecord = {
        ...existing,
        status: 'completed',
        submittedAt,
        submissionPayload: params.submissionPayload,
      };
      fallbackInviteStore.set(params.token, updatedFallback);
      return updatedFallback;
    }
    console.error('Database write failed in completeGuestInviteSubmission:', error);
    throw new Error('Failed to persist guest interview submission.', { cause: error });
  }
}
