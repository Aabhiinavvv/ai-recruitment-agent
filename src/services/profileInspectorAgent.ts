import { GoogleGenAI } from '@google/genai';
import type {
  Candidate,
  CandidateDigitalProfileReport,
  InspectedRepoSummary,
  ProfileActivityCadence,
  ProfileJudgeVerdict,
} from '../types/index.ts';
import { canonicalizeSkill } from './evidenceTaxonomyEngine.ts';

const GITHUB_HOST_ALLOWLIST = new Set(['github.com', 'www.github.com']);
const LINKEDIN_HOST_ALLOWLIST = new Set(['linkedin.com', 'www.linkedin.com']);
const GITHUB_USERNAME_RE = /^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,38})$/;
const GITHUB_RESERVED_PATHS = new Set([
  'features',
  'topics',
  'trending',
  'collections',
  'events',
  'sponsors',
  'marketplace',
  'explore',
  'settings',
  'organizations',
  'login',
  'join',
  'about',
  'pricing',
  'enterprise',
  'search',
]);

let sharedGeminiClient: GoogleGenAI | null = null;
function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  if (!sharedGeminiClient) {
    sharedGeminiClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return sharedGeminiClient;
}

function normalizeInputUrl(raw?: string | null): string | null {
  const trimmed = (raw || '').trim();
  if (!trimmed) return null;
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(withScheme);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function extractValidatedGitHubUsername(rawUrl?: string | null): {
  url: string | null;
  username: string | null;
} {
  const normalized = normalizeInputUrl(rawUrl);
  if (!normalized) return { url: null, username: null };
  try {
    const parsed = new URL(normalized);
    if (!GITHUB_HOST_ALLOWLIST.has(parsed.hostname.toLowerCase())) {
      return { url: null, username: null };
    }
    const firstSeg = parsed.pathname.split('/').filter(Boolean)[0]?.trim() || '';
    if (!firstSeg || GITHUB_RESERVED_PATHS.has(firstSeg.toLowerCase())) {
      return { url: null, username: null };
    }
    const cleanUser = firstSeg.replace(/\.git$/i, '');
    if (!GITHUB_USERNAME_RE.test(cleanUser)) {
      return { url: null, username: null };
    }
    return {
      url: `https://github.com/${cleanUser}`,
      username: cleanUser,
    };
  } catch {
    return { url: null, username: null };
  }
}

export function validateLinkedInProfileUrl(rawUrl?: string | null): {
  url: string | null;
  handle: string | null;
} {
  const normalized = normalizeInputUrl(rawUrl);
  if (!normalized) return { url: null, handle: null };
  try {
    const parsed = new URL(normalized);
    if (!LINKEDIN_HOST_ALLOWLIST.has(parsed.hostname.toLowerCase())) {
      return { url: null, handle: null };
    }
    const segments = parsed.pathname.split('/').filter(Boolean);
    if (segments.length >= 2 && (segments[0].toLowerCase() === 'in' || segments[0].toLowerCase() === 'pub')) {
      const handle = segments[1].replace(/[^a-zA-Z0-9._%-]/g, '').slice(0, 80);
      if (handle) {
        return {
          url: `https://www.linkedin.com/in/${handle}`,
          handle,
        };
      }
    }
    return { url: null, handle: null };
  } catch {
    return { url: null, handle: null };
  }
}

function discoverUrlsFromText(text: string): { githubUrl: string | null; linkedinUrl: string | null } {
  const src = text || '';
  const ghMatch = src.match(/(?:https?:\/\/)?(?:www\.)?github\.com\/([a-zA-Z0-9](?:[a-zA-Z0-9-]{0,38}))/i);
  const liMatch = src.match(/(?:https?:\/\/)?(?:www\.)?linkedin\.com\/in\/([a-zA-Z0-9._%-]{2,80})/i);
  return {
    githubUrl: ghMatch ? `https://github.com/${ghMatch[1]}` : null,
    linkedinUrl: liMatch ? `https://www.linkedin.com/in/${liMatch[1]}` : null,
  };
}

interface GitHubUserResponse {
  login?: string;
  name?: string | null;
  bio?: string | null;
  company?: string | null;
  blog?: string | null;
  public_repos?: number;
  followers?: number;
  following?: number;
  created_at?: string;
  updated_at?: string;
}

interface GitHubRepoResponse {
  name?: string;
  html_url?: string;
  description?: string | null;
  language?: string | null;
  stargazers_count?: number;
  forks_count?: number;
  fork?: boolean;
  pushed_at?: string;
  updated_at?: string;
  topics?: string[];
}

interface GitHubEventResponse {
  type?: string;
  created_at?: string;
  payload?: {
    size?: number;
    commits?: Array<unknown>;
  };
}

interface FetchedGitHubSnapshot {
  status: 'live_fetched' | 'not_found' | 'rate_limited' | 'error' | 'not_provided';
  note: string;
  bio: string;
  company: string;
  publicRepos: number;
  followers: number;
  accountAgeYears: number;
  originalReposAnalyzed: number;
  forkedReposAnalyzed: number;
  originalBuildRatioPercent: number;
  totalStars: number;
  topLanguages: Array<{ language: string; repoCount: number }>;
  recentRepos: InspectedRepoSummary[];
  pushEventsRecent: number;
  activeDaysRecent: number;
  daysSinceLastPush: number | null;
  cadence: ProfileActivityCadence;
  isRegular: boolean;
}

async function withTimeout<T>(
  promise: Promise<T>,
  ms: number,
  label: string
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
  });
  // Suppress late rejections when the timeout wins the race
  promise.catch(() => {});
  try {
    return await Promise.race([promise, timeoutPromise]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function fetchJsonWithTimeout<T>(url: string, headers: Record<string, string>, timeoutMs = 5000): Promise<{
  ok: boolean;
  status: number;
  data: T | null;
}> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: 'GET',
      headers,
      signal: controller.signal,
    });
    if (!res.ok) {
      return { ok: false, status: res.status, data: null };
    }
    const data = (await res.json()) as T;
    return { ok: true, status: res.status, data };
  } catch {
    return { ok: false, status: 0, data: null };
  } finally {
    clearTimeout(timer);
  }
}

async function fetchGitHubSnapshot(username: string): Promise<FetchedGitHubSnapshot> {
  const empty: FetchedGitHubSnapshot = {
    status: 'not_provided',
    note: 'No public GitHub profile provided.',
    bio: '',
    company: '',
    publicRepos: 0,
    followers: 0,
    accountAgeYears: 0,
    originalReposAnalyzed: 0,
    forkedReposAnalyzed: 0,
    originalBuildRatioPercent: 0,
    totalStars: 0,
    topLanguages: [],
    recentRepos: [],
    pushEventsRecent: 0,
    activeDaysRecent: 0,
    daysSinceLastPush: null,
    cadence: 'No Public Data',
    isRegular: false,
  };

  if (!GITHUB_USERNAME_RE.test(username)) {
    return { ...empty, status: 'error', note: 'Invalid GitHub username format.' };
  }

  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'HireAgent-Profile-Inspector/1.0',
  };
  const ghToken = process.env.GITHUB_TOKEN?.trim();
  if (ghToken) {
    headers.Authorization = `Bearer ${ghToken}`;
  }

  const encodedUser = encodeURIComponent(username);
  const userUrl = `https://api.github.com/users/${encodedUser}`;
  const reposUrl = `https://api.github.com/users/${encodedUser}/repos?sort=pushed&per_page=15`;
  const eventsUrl = `https://api.github.com/users/${encodedUser}/events/public?per_page=40`;

  const userRes = await fetchJsonWithTimeout<GitHubUserResponse>(userUrl, headers);
  if (!userRes.ok || !userRes.data) {
    if (userRes.status === 404) {
      return {
        ...empty,
        status: 'not_found',
        note: `GitHub user "@${username}" was not found or is private.`,
      };
    }
    if (userRes.status === 403 || userRes.status === 429) {
      return {
        ...empty,
        status: 'rate_limited',
        note: 'GitHub public API rate limit reached. Retry shortly or configure GITHUB_TOKEN on the server.',
      };
    }
    return {
      ...empty,
      status: 'error',
      note: 'Unable to reach GitHub public API right now.',
    };
  }

  const [reposRes, eventsRes] = await Promise.all([
    fetchJsonWithTimeout<GitHubRepoResponse[]>(reposUrl, headers),
    fetchJsonWithTimeout<GitHubEventResponse[]>(eventsUrl, headers),
  ]);

  const user = userRes.data;
  const repos = Array.isArray(reposRes.data) ? reposRes.data : [];
  const events = Array.isArray(eventsRes.data) ? eventsRes.data : [];

  const createdMs = user.created_at ? Date.parse(user.created_at) : NaN;
  const accountAgeYears = Number.isFinite(createdMs)
    ? Math.max(0, Number(((Date.now() - createdMs) / (1000 * 60 * 60 * 24 * 365.25)).toFixed(1)))
    : 0;

  let originalReposAnalyzed = 0;
  let forkedReposAnalyzed = 0;
  let totalStars = 0;
  const languageCounts = new Map<string, number>();

  const normalizedRepos: InspectedRepoSummary[] = repos
    .filter((r) => typeof r.name === 'string' && typeof r.html_url === 'string')
    .map((r) => {
      const isFork = Boolean(r.fork);
      if (isFork) forkedReposAnalyzed += 1;
      else originalReposAnalyzed += 1;

      const stars = typeof r.stargazers_count === 'number' ? r.stargazers_count : 0;
      totalStars += stars;

      if (!isFork && r.language) {
        languageCounts.set(r.language, (languageCounts.get(r.language) || 0) + 1);
      }

      const safeUrl =
        typeof r.html_url === 'string' && /^https?:\/\/(www\.)?github\.com\//i.test(r.html_url)
          ? r.html_url
          : `https://github.com/${username}`;

      return {
        name: String(r.name),
        url: safeUrl,
        description: (r.description || '').slice(0, 180),
        language: r.language || null,
        stars,
        forks: typeof r.forks_count === 'number' ? r.forks_count : 0,
        isFork,
        updatedAt: r.pushed_at || r.updated_at || '',
        topics: Array.isArray(r.topics) ? r.topics.slice(0, 6).map(String) : [],
      };
    });

  // Sort original repos first, then by stars, then by recency
  const recentRepos = [...normalizedRepos]
    .sort((a, b) => {
      if (a.isFork !== b.isFork) return a.isFork ? 1 : -1;
      if (b.stars !== a.stars) return b.stars - a.stars;
      return (b.updatedAt || '').localeCompare(a.updatedAt || '');
    })
    .slice(0, 8);

  const totalAnalyzed = originalReposAnalyzed + forkedReposAnalyzed;
  const originalBuildRatioPercent =
    totalAnalyzed > 0 ? Math.round((originalReposAnalyzed / totalAnalyzed) * 100) : 0;

  const topLanguages = Array.from(languageCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([language, repoCount]) => ({ language, repoCount }));

  // Analyze real public push / commit activity
  const nowMs = Date.now();
  const ninetyDaysMs = 90 * 24 * 60 * 60 * 1000;
  const activeDaySet = new Set<string>();
  let pushEventsRecent = 0;
  let latestActivityMs: number | null = null;

  for (const ev of events) {
    if (!ev.created_at) continue;
    const ms = Date.parse(ev.created_at);
    if (!Number.isFinite(ms)) continue;
    if (latestActivityMs === null || ms > latestActivityMs) latestActivityMs = ms;
    if (nowMs - ms <= ninetyDaysMs) {
      activeDaySet.add(ev.created_at.slice(0, 10));
      if (ev.type === 'PushEvent' || ev.type === 'PullRequestEvent' || ev.type === 'CreateEvent') {
        pushEventsRecent += 1;
      }
    }
  }

  for (const repo of normalizedRepos) {
    if (!repo.updatedAt) continue;
    const ms = Date.parse(repo.updatedAt);
    if (Number.isFinite(ms) && (latestActivityMs === null || ms > latestActivityMs)) {
      latestActivityMs = ms;
    }
  }

  const activeDaysRecent = activeDaySet.size;
  const daysSinceLastPush =
    latestActivityMs !== null
      ? Math.max(0, Math.floor((nowMs - latestActivityMs) / (1000 * 60 * 60 * 24)))
      : null;

  let cadence: ProfileActivityCadence = 'Dormant';
  let isRegular = false;
  if (pushEventsRecent >= 8 || activeDaysRecent >= 8) {
    cadence = 'Very Active (Weekly+)';
    isRegular = true;
  } else if (pushEventsRecent >= 3 || (daysSinceLastPush !== null && daysSinceLastPush <= 45)) {
    cadence = 'Regular (Monthly)';
    isRegular = true;
  } else if (daysSinceLastPush !== null && daysSinceLastPush <= 180) {
    cadence = 'Sporadic';
    isRegular = false;
  } else if ((user.public_repos ?? 0) === 0 && normalizedRepos.length === 0) {
    cadence = 'No Public Data';
    isRegular = false;
  } else {
    cadence = 'Dormant';
    isRegular = false;
  }

  return {
    status: 'live_fetched',
    note: `Live GitHub API data fetched for @${username} (${normalizedRepos.length} recent repos, ${events.length} public events analyzed).`,
    bio: (user.bio || '').slice(0, 260),
    company: (user.company || '').slice(0, 120),
    publicRepos: typeof user.public_repos === 'number' ? user.public_repos : normalizedRepos.length,
    followers: typeof user.followers === 'number' ? user.followers : 0,
    accountAgeYears,
    originalReposAnalyzed,
    forkedReposAnalyzed,
    originalBuildRatioPercent,
    totalStars,
    topLanguages,
    recentRepos,
    pushEventsRecent,
    activeDaysRecent,
    daysSinceLastPush,
    cadence,
    isRegular,
  };
}

function crossCheckResumeVsGitHub(
  resumeSkills: string[],
  gh: FetchedGitHubSnapshot
): {
  verifiedSkills: string[];
  bonusRepoSkills: string[];
  unverifiedResumeSkills: string[];
} {
  if (gh.status !== 'live_fetched') {
    return {
      verifiedSkills: [],
      bonusRepoSkills: [],
      unverifiedResumeSkills: resumeSkills.slice(0, 10),
    };
  }

  const repoEvidenceBlob = gh.recentRepos
    .flatMap((r) => [r.name, r.description, r.language || '', ...r.topics])
    .join(' ')
    .toLowerCase();

  const repoSkillSet = new Set<string>();
  for (const lang of gh.topLanguages) {
    repoSkillSet.add(canonicalizeSkill(lang.language));
  }
  for (const r of gh.recentRepos) {
    for (const t of r.topics) {
      const can = canonicalizeSkill(t);
      if (can && can.length <= 28) repoSkillSet.add(can);
    }
  }

  const verifiedSkills: string[] = [];
  const unverifiedResumeSkills: string[] = [];
  const resumeCanonicalSet = new Set<string>();

  for (const rawSkill of resumeSkills) {
    const can = canonicalizeSkill(rawSkill);
    if (!can) continue;
    const canLower = can.toLowerCase();
    resumeCanonicalSet.add(canLower);
    const inRepoSet = Array.from(repoSkillSet).some((rs) => rs.toLowerCase() === canLower);
    const inBlob = canLower.length >= 3 && repoEvidenceBlob.includes(canLower);
    if (inRepoSet || inBlob) {
      if (!verifiedSkills.includes(can)) verifiedSkills.push(can);
    } else {
      if (!unverifiedResumeSkills.includes(can)) unverifiedResumeSkills.push(can);
    }
  }

  const bonusRepoSkills = Array.from(repoSkillSet)
    .filter((s) => !resumeCanonicalSet.has(s.toLowerCase()))
    .slice(0, 6);

  return {
    verifiedSkills: verifiedSkills.slice(0, 10),
    bonusRepoSkills,
    unverifiedResumeSkills: unverifiedResumeSkills.slice(0, 8),
  };
}

function computeDeterministicScoreAndReport(params: {
  candidate: Pick<Candidate, 'candidate_id' | 'role' | 'detected_title' | 'summary_excerpt' | 'extracted_skills'>;
  githubUrl: string | null;
  githubUsername: string | null;
  linkedinUrl: string | null;
  linkedinText: string;
  gh: FetchedGitHubSnapshot;
  crossCheck: ReturnType<typeof crossCheckResumeVsGitHub>;
}): {
  profileScore: number;
  verdict: ProfileJudgeVerdict;
  regularityVerdict: string;
  summary: string;
  whatTheyBuilt: string[];
  pros: string[];
  cons: string[];
  suggestedInterviewQuestions: string[];
} {
  const { candidate, gh, crossCheck, linkedinText, linkedinUrl } = params;
  const hasLinkedInText = linkedinText.trim().length >= 40;

  let score = 40;
  if (gh.status === 'live_fetched') {
    score = 45;
    if (gh.originalReposAnalyzed >= 6) score += 14;
    else if (gh.originalReposAnalyzed >= 3) score += 9;
    else if (gh.originalReposAnalyzed >= 1) score += 4;

    if (gh.originalBuildRatioPercent >= 70) score += 8;
    else if (gh.originalBuildRatioPercent >= 40) score += 4;

    if (gh.totalStars >= 50) score += 10;
    else if (gh.totalStars >= 10) score += 6;
    else if (gh.totalStars >= 1) score += 3;

    if (gh.cadence === 'Very Active (Weekly+)') score += 15;
    else if (gh.cadence === 'Regular (Monthly)') score += 10;
    else if (gh.cadence === 'Sporadic') score += 4;

    if (crossCheck.verifiedSkills.length >= 3) score += 8;
    else if (crossCheck.verifiedSkills.length >= 1) score += 4;
  } else if (hasLinkedInText) {
    score = 58;
    if (linkedinText.length >= 400) score += 10;
  } else {
    score = linkedinUrl ? 38 : 28;
  }
  score = Math.max(15, Math.min(98, score));

  let verdict: ProfileJudgeVerdict = 'Low Public Signal';
  if (gh.status === 'live_fetched') {
    if (score >= 82) verdict = 'Strong Builder';
    else if (score >= 66) verdict = 'Solid Contributor';
    else if (score >= 50) verdict = 'Developing Builder';
    else verdict = 'Low Public Signal';
  } else if (gh.status === 'rate_limited' || gh.status === 'error') {
    verdict = 'Needs Manual Review';
  } else if (hasLinkedInText) {
    verdict = score >= 65 ? 'Solid Contributor' : 'Developing Builder';
  } else {
    verdict = 'Needs Manual Review';
  }

  const regularityVerdict =
    gh.status === 'live_fetched'
      ? gh.isRegular
        ? `${gh.cadence} — ${gh.pushEventsRecent} recent push/PR events across ${gh.activeDaysRecent} active day(s)${gh.daysSinceLastPush !== null ? `, last pushed ${gh.daysSinceLastPush}d ago` : ''}.`
        : `${gh.cadence} — ${gh.daysSinceLastPush !== null ? `last public activity was ${gh.daysSinceLastPush} days ago` : 'limited recent public push events'} (${gh.pushEventsRecent} recent events in last 90 days).`
      : hasLinkedInText
        ? 'GitHub activity unavailable; consistency inferred only from pasted LinkedIn career history.'
        : 'Public commit cadence could not be measured (no live GitHub data available).';

  const whatTheyBuilt: string[] = [];
  if (gh.status === 'live_fetched' && gh.recentRepos.length > 0) {
    for (const r of gh.recentRepos.slice(0, 4)) {
      const desc = r.description ? ` — ${r.description}` : '';
      const meta = [r.isFork ? 'fork' : 'original', r.language, r.stars > 0 ? `${r.stars}★` : null]
        .filter(Boolean)
        .join(', ');
      whatTheyBuilt.push(`${r.name} (${meta})${desc}`);
    }
  } else if (hasLinkedInText) {
    const snippets = linkedinText
      .split(/\r?\n|[.!?]+/)
      .map((s) => s.trim())
      .filter((s) => s.length >= 25 && s.length <= 160)
      .slice(0, 3);
    whatTheyBuilt.push(...snippets);
  } else {
    whatTheyBuilt.push(
      `No public repository list retrieved; review candidate's resume highlights for ${candidate.detected_title || candidate.role}.`
    );
  }

  const pros: string[] = [];
  const cons: string[] = [];

  if (gh.status === 'live_fetched') {
    if (gh.isRegular) pros.push(`Consistent public coding activity (${gh.cadence}).`);
    else cons.push(`Public GitHub activity is ${gh.cadence.toLowerCase()} — check for private/employer repos.`);

    if (gh.originalBuildRatioPercent >= 65 && gh.originalReposAnalyzed >= 2) {
      pros.push(`${gh.originalBuildRatioPercent}% of analyzed repositories are original builds rather than forks.`);
    } else if (gh.originalReposAnalyzed === 0) {
      cons.push('No original (non-fork) public repositories found among recent repos.');
    }

    if (gh.totalStars >= 10) {
      pros.push(`External community validation with ${gh.totalStars} stars across recent repositories.`);
    }
    if (crossCheck.verifiedSkills.length > 0) {
      pros.push(`Resume skills backed by public repo code: ${crossCheck.verifiedSkills.slice(0, 4).join(', ')}.`);
    }
    if (crossCheck.bonusRepoSkills.length > 0) {
      pros.push(`Additional skills visible on GitHub not highlighted on resume: ${crossCheck.bonusRepoSkills.slice(0, 4).join(', ')}.`);
    }
    if (crossCheck.unverifiedResumeSkills.length >= 2) {
      cons.push(`Several resume skills not visible in public repos: ${crossCheck.unverifiedResumeSkills.slice(0, 4).join(', ')} (probe in interview).`);
    }
    if (gh.recentRepos.some((r) => !r.description)) {
      cons.push('Some public repositories lack concise descriptions or documentation context.');
    }
  } else {
    cons.push(gh.note);
  }

  if (hasLinkedInText) {
    pros.push('LinkedIn profile summary text provided and incorporated into the evaluation.');
  } else if (linkedinUrl) {
    cons.push('LinkedIn blocks automated scraping — paste their LinkedIn About/Experience text for deeper career verification.');
  } else {
    cons.push('No LinkedIn profile URL attached for career timeline cross-checking.');
  }

  if (pros.length === 0) {
    pros.push('Candidate profile links are tracked for manual recruiter verification.');
  }

  const summary =
    gh.status === 'live_fetched'
      ? `GitHub inspection of @${params.githubUsername} shows ${gh.publicRepos} public repos (${gh.originalBuildRatioPercent}% original builds among analyzed repos, ${gh.totalStars} stars) with ${gh.cadence.toLowerCase()} activity. ${
          crossCheck.verifiedSkills.length > 0
            ? `Public code confirms hands-on work in ${crossCheck.verifiedSkills.slice(0, 3).join(', ')}.`
            : 'Public repos should be paired with technical interview probing.'
        }`
      : hasLinkedInText
        ? `Evaluation is based on pasted LinkedIn context for ${candidate.detected_title || candidate.role}. Live GitHub metrics were unavailable, so code-level depth should be verified during the technical round.`
        : `Insufficient live public GitHub or LinkedIn text data to judge code consistency automatically. Verify private work or request code samples during screening.`;

  const suggestedInterviewQuestions: string[] = [];
  if (gh.recentRepos[0]) {
    suggestedInterviewQuestions.push(
      `Walk us through the architecture and biggest technical trade-off you made in "${gh.recentRepos[0].name}".`
    );
  }
  if (crossCheck.unverifiedResumeSkills[0]) {
    suggestedInterviewQuestions.push(
      `Your resume lists ${crossCheck.unverifiedResumeSkills[0]}, which isn't visible in your public repos — describe a production system where you used it.`
    );
  }
  if (gh.status === 'live_fetched' && !gh.isRegular) {
    suggestedInterviewQuestions.push(
      'Most of your recent work appears outside public GitHub — what engineering projects are you building regularly in private or work repos?'
    );
  }
  while (suggestedInterviewQuestions.length < 3) {
    suggestedInterviewQuestions.push(
      suggestedInterviewQuestions.length === 1
        ? `How do you test, monitor, and maintain code quality across the projects you build?`
        : `Which project from your portfolio best represents your engineering depth for this ${candidate.detected_title || candidate.role} role?`
    );
  }

  return {
    profileScore: score,
    verdict,
    regularityVerdict,
    summary,
    whatTheyBuilt: whatTheyBuilt.slice(0, 5),
    pros: pros.slice(0, 5),
    cons: cons.slice(0, 4),
    suggestedInterviewQuestions: suggestedInterviewQuestions.slice(0, 3),
  };
}

export async function inspectCandidateDigitalProfile(params: {
  candidate: Pick<
    Candidate,
    | 'candidate_id'
    | 'name'
    | 'role'
    | 'detected_title'
    | 'summary_excerpt'
    | 'extracted_skills'
    | 'resume_text'
    | 'digital_profile_sources'
  >;
  githubUrlOverride?: string | null;
  linkedinUrlOverride?: string | null;
  linkedinText?: string | null;
  targetRole?: string | null;
}): Promise<CandidateDigitalProfileReport> {
  const { candidate } = params;

  const sourceGh = candidate.digital_profile_sources?.find((s) =>
    s.source_type?.toLowerCase().includes('github')
  )?.source_location;
  const sourceLi = candidate.digital_profile_sources?.find((s) =>
    s.source_type?.toLowerCase().includes('linkedin')
  )?.source_location;
  const discovered = discoverUrlsFromText(candidate.resume_text || '');

  const rawGh = (params.githubUrlOverride ?? sourceGh ?? discovered.githubUrl ?? '').trim();
  const rawLi = (params.linkedinUrlOverride ?? sourceLi ?? discovered.linkedinUrl ?? '').trim();

  const ghValidated = extractValidatedGitHubUsername(rawGh);
  const liValidated = validateLinkedInProfileUrl(rawLi);
  const safeLinkedinText = (params.linkedinText || '').trim().slice(0, 5000);

  const gh = ghValidated.username
    ? await fetchGitHubSnapshot(ghValidated.username)
    : await fetchGitHubSnapshot('');

  const resumeSkills = Array.isArray(candidate.extracted_skills) ? candidate.extracted_skills : [];
  const crossCheck = crossCheckResumeVsGitHub(resumeSkills, gh);

  const fallback = computeDeterministicScoreAndReport({
    candidate,
    githubUrl: ghValidated.url,
    githubUsername: ghValidated.username,
    linkedinUrl: liValidated.url,
    linkedinText: safeLinkedinText,
    gh,
    crossCheck,
  });

  const linkedinStatus: 'parsed_text' | 'url_only' | 'not_provided' =
    safeLinkedinText.length >= 40
      ? 'parsed_text'
      : liValidated.url
        ? 'url_only'
        : 'not_provided';
  const linkedinNote =
    linkedinStatus === 'parsed_text'
      ? `Analyzed ${safeLinkedinText.length} characters of pasted LinkedIn profile text.`
      : linkedinStatus === 'url_only'
        ? 'LinkedIn URL verified; automated scraping is blocked by LinkedIn. Paste profile text for deeper career analysis.'
        : 'No LinkedIn profile URL provided.';

  let finalJudgement = fallback;
  let analysisEngine = 'Objective GitHub Signals + Resume Cross-Check';

  const ai = getGeminiClient();
  if (ai && (gh.status === 'live_fetched' || safeLinkedinText.length >= 40)) {
    try {
      const evidencePayload = {
        targetRole: params.targetRole || candidate.detected_title || candidate.role,
        githubStatus: gh.status,
        githubMetrics:
          gh.status === 'live_fetched'
            ? {
                bio: gh.bio,
                company: gh.company,
                publicRepos: gh.publicRepos,
                originalReposAnalyzed: gh.originalReposAnalyzed,
                forkedReposAnalyzed: gh.forkedReposAnalyzed,
                originalBuildRatioPercent: gh.originalBuildRatioPercent,
                totalStars: gh.totalStars,
                followers: gh.followers,
                accountAgeYears: gh.accountAgeYears,
                pushEventsRecent90d: gh.pushEventsRecent,
                activeDaysRecent90d: gh.activeDaysRecent,
                daysSinceLastPush: gh.daysSinceLastPush,
                cadence: gh.cadence,
                topLanguages: gh.topLanguages,
                recentRepos: gh.recentRepos.map((r) => ({
                  name: r.name,
                  description: r.description,
                  language: r.language,
                  stars: r.stars,
                  isFork: r.isFork,
                  updatedAt: r.updatedAt,
                  topics: r.topics,
                })),
              }
            : null,
        resumeVsGithubSkillCheck: crossCheck,
        linkedinProfileTextProvided: safeLinkedinText ? safeLinkedinText.slice(0, 3200) : null,
      };

      const interaction = await withTimeout(
        ai.interactions.create({
          model: 'gemini-helium',
          store: false,
          system_instruction:
            'You are an objective Engineering Hiring Reviewer Agent inspecting a candidate\'s public GitHub activity and/or pasted LinkedIn profile text. Base every claim strictly on the supplied facts—never invent repos, companies, commits, or degrees. Be neutral and fair (ignore name, gender, age, or college prestige). Evaluate: (1) who they are as a builder, (2) what they actually built, (3) whether they code regularly or sporadically, (4) concrete pros, (5) honest cons/gaps, and (6) 3 grounded technical interview questions.',
          input: JSON.stringify(evidencePayload),
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                profileScore: { type: 'integer' },
                verdict: {
                  type: 'string',
                  enum: [
                    'Strong Builder',
                    'Solid Contributor',
                    'Developing Builder',
                    'Low Public Signal',
                    'Needs Manual Review',
                  ],
                },
                regularityVerdict: { type: 'string' },
                summary: { type: 'string' },
                whatTheyBuilt: { type: 'array', items: { type: 'string' } },
                pros: { type: 'array', items: { type: 'string' } },
                cons: { type: 'array', items: { type: 'string' } },
                suggestedInterviewQuestions: { type: 'array', items: { type: 'string' } },
              },
              required: [
                'profileScore',
                'verdict',
                'regularityVerdict',
                'summary',
                'whatTheyBuilt',
                'pros',
                'cons',
                'suggestedInterviewQuestions',
              ],
            },
          },
        }),
        8000,
        'gemini-helium profile inspector'
      );

      const outText = interaction.output_text?.trim();
      if (outText) {
        const parsed = JSON.parse(outText) as Partial<typeof fallback>;
        finalJudgement = {
          profileScore:
            typeof parsed.profileScore === 'number'
              ? Math.max(0, Math.min(100, Math.round(parsed.profileScore)))
              : fallback.profileScore,
          verdict:
            parsed.verdict &&
            [
              'Strong Builder',
              'Solid Contributor',
              'Developing Builder',
              'Low Public Signal',
              'Needs Manual Review',
            ].includes(parsed.verdict)
              ? parsed.verdict
              : fallback.verdict,
          regularityVerdict: parsed.regularityVerdict?.trim() || fallback.regularityVerdict,
          summary: parsed.summary?.trim() || fallback.summary,
          whatTheyBuilt:
            Array.isArray(parsed.whatTheyBuilt) && parsed.whatTheyBuilt.length > 0
              ? parsed.whatTheyBuilt.map(String).slice(0, 5)
              : fallback.whatTheyBuilt,
          pros:
            Array.isArray(parsed.pros) && parsed.pros.length > 0
              ? parsed.pros.map(String).slice(0, 5)
              : fallback.pros,
          cons:
            Array.isArray(parsed.cons) && parsed.cons.length > 0
              ? parsed.cons.map(String).slice(0, 4)
              : fallback.cons,
          suggestedInterviewQuestions:
            Array.isArray(parsed.suggestedInterviewQuestions) &&
            parsed.suggestedInterviewQuestions.length > 0
              ? parsed.suggestedInterviewQuestions.map(String).slice(0, 3)
              : fallback.suggestedInterviewQuestions,
        };
        analysisEngine = 'Gemini (gemini-helium) + Live GitHub Signals';
      }
    } catch {
      // Fall back cleanly to deterministic objective evaluation
    }
  }

  return {
    candidateId: candidate.candidate_id,
    githubUrl: ghValidated.url,
    githubUsername: ghValidated.username,
    linkedinUrl: liValidated.url,
    profileScore: finalJudgement.profileScore,
    verdict: finalJudgement.verdict,
    regularityVerdict: finalJudgement.regularityVerdict,
    summary: finalJudgement.summary,
    whatTheyBuilt: finalJudgement.whatTheyBuilt,
    pros: finalJudgement.pros,
    cons: finalJudgement.cons,
    consistencySignals: {
      cadence: gh.cadence,
      isRegular: gh.isRegular,
      publicRepos: gh.publicRepos,
      originalReposAnalyzed: gh.originalReposAnalyzed,
      forkedReposAnalyzed: gh.forkedReposAnalyzed,
      originalBuildRatioPercent: gh.originalBuildRatioPercent,
      totalStars: gh.totalStars,
      followers: gh.followers,
      accountAgeYears: gh.accountAgeYears,
      pushEventsRecent: gh.pushEventsRecent,
      activeDaysRecent: gh.activeDaysRecent,
      daysSinceLastPush: gh.daysSinceLastPush,
      topLanguages: gh.topLanguages,
    },
    recentRepos: gh.recentRepos,
    claimVerification: crossCheck,
    suggestedInterviewQuestions: finalJudgement.suggestedInterviewQuestions,
    dataSourceStatus: {
      githubStatus: gh.status,
      githubNote: gh.note,
      linkedinStatus,
      linkedinNote,
      analysisEngine,
    },
    inspectedAt: new Date().toISOString(),
  };
}
