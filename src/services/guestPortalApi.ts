import type {
  GuestAnswerRecord,
  GuestConsentRecord,
  GuestIntegrityReport,
  GuestInviteSummary,
  GuestPortalQuestion,
  GuestPortalSubmissionPayload,
  InterviewRoundFeedback,
} from '../types';

export interface CreateGuestInviteRequest {
  candidateId: string;
  candidateName: string;
  candidateEmail?: string;
  companyName: string;
  targetRole: string;
  roundType: 'technical' | 'system_design' | 'coding' | 'behavioral';
  resumeSummary?: string;
  candidateSkills?: string[];
  missingSkills?: string[];
}

export interface GuestPortalPublicSession {
  status: 'active' | 'completed' | 'expired';
  companyName: string;
  jobTitle: string;
  candidateFirstName: string;
  roundType: string;
  agentOpeningBrief?: string;
  questions?: GuestPortalQuestion[];
  expiresAt?: string;
  submittedAt?: string;
}

export interface GuestConductorProbeResponse {
  acknowledgment: string;
  needsFollowUp: boolean;
  followUpQuestion: string;
}

export async function createGuestInviteApi(
  payload: CreateGuestInviteRequest,
  idToken?: string | null
): Promise<{ invite: GuestInviteSummary; agentOpeningBrief: string }> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (idToken) {
    headers.Authorization = `Bearer ${idToken}`;
  }

  const res = await fetch('/api/guest-invites', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });

  const data = (await res.json().catch(() => ({}))) as {
    invite?: GuestInviteSummary;
    agentOpeningBrief?: string;
    error?: string;
  };

  if (!res.ok || !data.invite) {
    throw new Error(data.error || 'Failed to generate candidate portal link.');
  }

  const portalUrl = `${window.location.origin}/interview/guest/${data.invite.token}`;
  return {
    invite: { ...data.invite, portalUrl },
    agentOpeningBrief: data.agentOpeningBrief || '',
  };
}

export async function fetchRecruiterGuestInvitesApi(
  idToken: string
): Promise<GuestInviteSummary[]> {
  const res = await fetch('/api/guest-invites', {
    headers: { Authorization: `Bearer ${idToken}` },
  });
  const data = (await res.json().catch(() => ({}))) as {
    invites?: GuestInviteSummary[];
    error?: string;
  };
  if (!res.ok) {
    throw new Error(data.error || 'Failed to load guest interview invites.');
  }
  return (data.invites || []).map((inv) => ({
    ...inv,
    portalUrl: `${window.location.origin}/interview/guest/${inv.token}`,
  }));
}

export async function fetchPreviewGuestInvitesApi(
  tokens: string[]
): Promise<GuestInviteSummary[]> {
  if (tokens.length === 0) return [];
  const res = await fetch('/api/guest-invites/preview-status', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ tokens }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    invites?: GuestInviteSummary[];
  };
  if (!res.ok) return [];
  return (data.invites || []).map((inv) => ({
    ...inv,
    portalUrl: `${window.location.origin}/interview/guest/${inv.token}`,
  }));
}

export async function fetchGuestInviteFeedbackApi(
  token: string,
  idToken?: string | null
): Promise<{
  candidateId: string;
  candidateName: string;
  feedbackReport: InterviewRoundFeedback;
  submission: GuestPortalSubmissionPayload;
}> {
  const headers: Record<string, string> = {};
  if (idToken) {
    headers.Authorization = `Bearer ${idToken}`;
  }
  const res = await fetch(`/api/guest-invites/${encodeURIComponent(token)}/feedback`, {
    headers,
  });
  const data = (await res.json().catch(() => ({}))) as {
    candidateId?: string;
    candidateName?: string;
    feedbackReport?: InterviewRoundFeedback;
    submission?: GuestPortalSubmissionPayload;
    error?: string;
  };
  if (!res.ok || !data.feedbackReport || !data.submission) {
    throw new Error(data.error || 'Failed to load completed guest submission.');
  }
  return {
    candidateId: data.candidateId || '',
    candidateName: data.candidateName || '',
    feedbackReport: data.feedbackReport,
    submission: data.submission,
  };
}

export async function fetchGuestPortalSessionApi(
  token: string
): Promise<GuestPortalPublicSession> {
  const res = await fetch(`/api/guest-portal/${encodeURIComponent(token)}`);
  const data = (await res.json().catch(() => ({}))) as GuestPortalPublicSession & {
    error?: string;
  };
  if (!res.ok) {
    throw new Error(data.error || 'This interview portal link is invalid or unavailable.');
  }
  return data;
}

export async function requestGuestConductorProbeApi(
  token: string,
  payload: { questionId: string; candidateAnswer: string }
): Promise<GuestConductorProbeResponse> {
  const res = await fetch(`/api/guest-portal/${encodeURIComponent(token)}/probe`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = (await res.json().catch(() => ({}))) as GuestConductorProbeResponse & {
    error?: string;
  };
  if (!res.ok) {
    throw new Error(data.error || 'Unable to process response with conductor agent.');
  }
  return data;
}

export async function runGuestSandboxCodeApi(
  token: string,
  payload: { questionId: string; code: string; language?: string }
): Promise<{
  success: boolean;
  language: string;
  runtimeEngine: string;
  stdout: string;
  executionTimeMs: number;
  memoryEstimateKb: number;
  compileError?: string;
  testResults: Array<{
    id?: string;
    description: string;
    input: string;
    expected: string;
    actual: string;
    passed: boolean;
    durationMs?: number;
    isEdgeCase?: boolean;
  }>;
  totalPassed: number;
  totalTests: number;
}> {
  const res = await fetch(`/api/guest-portal/${encodeURIComponent(token)}/code-run`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = (await res.json().catch(() => ({}))) as {
    execution?: any;
    error?: string;
  };
  if (!res.ok || !data.execution) {
    throw new Error(data.error || 'Failed to execute code in sandbox.');
  }
  return data.execution;
}

export async function submitGuestPortalAssessmentApi(
  token: string,
  payload: {
    durationSeconds: number;
    answers: GuestAnswerRecord[];
    integrity: Omit<GuestIntegrityReport, 'trustIndex' | 'status'>;
    consent?: GuestConsentRecord;
  }
): Promise<{ ok: boolean; receiptCode: string; submittedAt: string }> {
  const res = await fetch(`/api/guest-portal/${encodeURIComponent(token)}/submit`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    receiptCode?: string;
    submittedAt?: string;
    error?: string;
  };
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Failed to submit interview assessment.');
  }
  return {
    ok: true,
    receiptCode: data.receiptCode || 'CONFIRMED',
    submittedAt: data.submittedAt || new Date().toISOString(),
  };
}
