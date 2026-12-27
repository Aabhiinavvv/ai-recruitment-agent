import type { Candidate, CandidateDigitalProfileReport } from '../types';

export function extractProfileUrlsFromCandidate(candidate: Candidate): {
  githubUrl: string;
  linkedinUrl: string;
} {
  const fromSourcesGh = candidate.digital_profile_sources?.find((s) =>
    s.source_type?.toLowerCase().includes('github')
  )?.source_location;
  const fromSourcesLi = candidate.digital_profile_sources?.find((s) =>
    s.source_type?.toLowerCase().includes('linkedin')
  )?.source_location;

  const text = candidate.resume_text || candidate.resume_profile || '';
  const ghMatch = text.match(
    /(?:https?:\/\/)?(?:www\.)?github\.com\/([a-zA-Z0-9](?:[a-zA-Z0-9-]{0,38}))/i
  );
  const liMatch = text.match(
    /(?:https?:\/\/)?(?:www\.)?linkedin\.com\/in\/([a-zA-Z0-9._%-]{2,80})/i
  );

  return {
    githubUrl:
      candidate.digital_profile_report?.githubUrl ||
      fromSourcesGh ||
      (ghMatch ? `https://github.com/${ghMatch[1]}` : ''),
    linkedinUrl:
      candidate.digital_profile_report?.linkedinUrl ||
      fromSourcesLi ||
      (liMatch ? `https://www.linkedin.com/in/${liMatch[1]}` : ''),
  };
}

export async function inspectCandidateProfileApi(params: {
  candidate: Candidate;
  githubUrlOverride?: string;
  linkedinUrlOverride?: string;
  linkedinText?: string;
  targetRole?: string;
  idToken?: string | null;
  companyId?: string | null;
}): Promise<CandidateDigitalProfileReport> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (params.idToken) headers['x-firebase-id-token'] = params.idToken;
  if (params.companyId) headers['x-company-id'] = params.companyId;

  const res = await fetch('/api/ai/inspect-profile', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      candidate: {
        candidate_id: params.candidate.candidate_id,
        name: params.candidate.name,
        role: params.candidate.role,
        detected_title: params.candidate.detected_title,
        summary_excerpt: params.candidate.summary_excerpt,
        extracted_skills: params.candidate.extracted_skills || [],
        resume_text: (params.candidate.resume_text || params.candidate.resume_profile || '').slice(
          0,
          6000
        ),
        digital_profile_sources: params.candidate.digital_profile_sources || [],
      },
      githubUrlOverride: params.githubUrlOverride || null,
      linkedinUrlOverride: params.linkedinUrlOverride || null,
      linkedinText: params.linkedinText || null,
      targetRole: params.targetRole || null,
    }),
  });

  const data = (await res.json().catch(() => ({}))) as {
    report?: CandidateDigitalProfileReport;
    error?: string;
  };
  if (!res.ok || !data.report) {
    throw new Error(data.error || 'Failed to inspect candidate GitHub/LinkedIn profile.');
  }
  return data.report;
}
