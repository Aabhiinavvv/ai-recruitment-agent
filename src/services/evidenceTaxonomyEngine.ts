import type { Candidate, ResumeEvidenceClaim, ResumeVersionRecord } from '../types/index.ts';

export interface SkillTaxonomyEntry {
  canonical: string;
  category: 'language' | 'cloud' | 'ai_ml' | 'backend' | 'data' | 'frontend' | 'devops';
  aliases: string[];
}

export const CANONICAL_SKILL_TAXONOMY: SkillTaxonomyEntry[] = [
  { canonical: 'Python', category: 'language', aliases: ['python', 'py', 'python3'] },
  { canonical: 'TypeScript', category: 'language', aliases: ['typescript', 'ts'] },
  { canonical: 'JavaScript', category: 'language', aliases: ['javascript', 'js', 'es6', 'node'] },
  { canonical: 'Go', category: 'language', aliases: ['golang', 'go'] },
  { canonical: 'Java', category: 'language', aliases: ['java', 'jvm'] },
  { canonical: 'C++', category: 'language', aliases: ['c++', 'cpp'] },
  { canonical: 'Rust', category: 'language', aliases: ['rust'] },
  { canonical: 'SQL', category: 'data', aliases: ['sql', 't-sql', 'pl/sql'] },
  {
    canonical: 'AWS',
    category: 'cloud',
    aliases: [
      'aws',
      'amazon web services',
      'sagemaker',
      'ec2',
      'ecs',
      'eks',
      's3',
      'aws lambda',
      'lambda',
      'rds',
      'dynamodb',
      'athena',
      'bedrock',
      'cloudformation',
    ],
  },
  {
    canonical: 'GCP',
    category: 'cloud',
    aliases: ['gcp', 'google cloud', 'vertex ai', 'bigquery', 'cloud sql', 'cloud run'],
  },
  { canonical: 'Azure', category: 'cloud', aliases: ['azure', 'microsoft azure', 'aks'] },
  { canonical: 'Docker', category: 'devops', aliases: ['docker', 'containerization', 'containers'] },
  { canonical: 'Kubernetes', category: 'devops', aliases: ['kubernetes', 'k8s', 'helm', 'istio'] },
  { canonical: 'Terraform', category: 'devops', aliases: ['terraform', 'iac', 'infrastructure as code'] },
  { canonical: 'CI/CD', category: 'devops', aliases: ['ci/cd', 'github actions', 'gitlab ci', 'jenkins'] },
  { canonical: 'FastAPI', category: 'backend', aliases: ['fastapi'] },
  { canonical: 'Django', category: 'backend', aliases: ['django'] },
  { canonical: 'Flask', category: 'backend', aliases: ['flask'] },
  { canonical: 'Node.js', category: 'backend', aliases: ['node.js', 'nodejs', 'express', 'express.js'] },
  { canonical: 'Microservices', category: 'backend', aliases: ['microservices', 'distributed systems', 'grpc'] },
  { canonical: 'REST API', category: 'backend', aliases: ['rest', 'restful', 'rest api', 'rest apis', 'graphql'] },
  { canonical: 'PostgreSQL', category: 'data', aliases: ['postgresql', 'postgres', 'pgvector', 'psql'] },
  { canonical: 'Redis', category: 'data', aliases: ['redis'] },
  { canonical: 'Kafka', category: 'data', aliases: ['kafka', 'rabbitmq', 'message queues'] },
  { canonical: 'Spark', category: 'data', aliases: ['spark', 'apache spark', 'pyspark', 'hadoop', 'airflow'] },
  { canonical: 'Snowflake', category: 'data', aliases: ['snowflake', 'dbt'] },
  { canonical: 'PyTorch', category: 'ai_ml', aliases: ['pytorch', 'torch'] },
  { canonical: 'TensorFlow', category: 'ai_ml', aliases: ['tensorflow', 'keras'] },
  { canonical: 'Scikit Learn', category: 'ai_ml', aliases: ['scikit-learn', 'scikit learn', 'sklearn', 'xgboost', 'lightgbm'] },
  { canonical: 'Machine Learning', category: 'ai_ml', aliases: ['machine learning', 'ml', 'predictive modeling'] },
  { canonical: 'Deep Learning', category: 'ai_ml', aliases: ['deep learning', 'neural networks', 'transformers'] },
  { canonical: 'NLP', category: 'ai_ml', aliases: ['nlp', 'natural language processing', 'spacy'] },
  { canonical: 'Computer Vision', category: 'ai_ml', aliases: ['computer vision', 'opencv', 'yolo', 'ocr', 'paddleocr'] },
  {
    canonical: 'LLM & RAG',
    category: 'ai_ml',
    aliases: ['llm', 'llms', 'rag', 'langchain', 'langgraph', 'llamaindex', 'hugging face', 'vllm', 'rlhf', 'fine-tuning'],
  },
  {
    canonical: 'Agentic AI',
    category: 'ai_ml',
    aliases: [
      'agentic ai',
      'agentic eng',
      'agentic engineer',
      'agentic engineering',
      'agentic systems',
      'agentic workflows',
      'agentic',
      'ai agent',
      'ai agents',
      'multi-agent',
      'multi agent',
      'autonomous agent',
      'autonomous agents',
      'llm agent',
      'llm agents',
      'agent orchestration',
      'crewai',
      'autogen',
      'tool calling',
      'function calling',
      'mcp',
      'model context protocol',
      'react agent',
    ],
  },
  {
    canonical: 'Generative AI',
    category: 'ai_ml',
    aliases: [
      'generative ai',
      'genai',
      'gen ai',
      'foundation models',
      'prompt engineering',
      'openai',
      'anthropic',
      'claude',
      'gemini',
    ],
  },
  {
    canonical: 'Backend',
    category: 'backend',
    aliases: ['backend', 'back-end', 'backend engineer', 'backend engineering', 'server-side', 'api development'],
  },
  {
    canonical: 'Frontend',
    category: 'frontend',
    aliases: ['frontend', 'front-end', 'frontend engineer', 'frontend engineering', 'ui engineer', 'web development'],
  },
  {
    canonical: 'Full Stack',
    category: 'backend',
    aliases: ['full stack', 'full-stack', 'fullstack', 'full stack engineer', 'full stack engineering'],
  },
  {
    canonical: 'Data Engineering',
    category: 'data',
    aliases: ['data engineering', 'data engineer', 'etl', 'elt', 'data pipeline', 'data pipelines'],
  },
  {
    canonical: 'Data Science',
    category: 'data',
    aliases: ['data science', 'data scientist', 'statistical modeling', 'a/b testing', 'experimentation'],
  },
  { canonical: 'MLOps', category: 'ai_ml', aliases: ['mlops', 'kubeflow', 'mlflow', 'triton', 'model deployment', 'model serving', 'ray'] },
  { canonical: 'Pandas', category: 'data', aliases: ['pandas', 'numpy', 'data analysis'] },
  { canonical: 'React', category: 'frontend', aliases: ['react', 'next.js', 'nextjs', 'redux'] },
  { canonical: 'Tailwind CSS', category: 'frontend', aliases: ['tailwind', 'tailwind css'] },
  { canonical: 'System Design', category: 'backend', aliases: ['system design', 'architecture', 'scalability'] },
  { canonical: 'Testing', category: 'devops', aliases: ['pytest', 'jest', 'playwright', 'cypress', 'unit testing'] },
];

const ALIAS_TO_CANONICAL = new Map<string, string>();
for (const entry of CANONICAL_SKILL_TAXONOMY) {
  ALIAS_TO_CANONICAL.set(entry.canonical.toLowerCase(), entry.canonical);
  for (const alias of entry.aliases) {
    ALIAS_TO_CANONICAL.set(alias.toLowerCase(), entry.canonical);
  }
}

const ABBREVIATION_EXPANSIONS: Array<[RegExp, string]> = [
  [/\beng\b/g, 'engineer'],
  [/\bengr\b/g, 'engineer'],
  [/\bengs\b/g, 'engineers'],
  [/\bdev\b/g, 'developer'],
  [/\bdevs\b/g, 'developers'],
  [/\bfe\b/g, 'frontend'],
  [/\bbe\b/g, 'backend'],
  [/\bds\b/g, 'data science'],
  [/\bde\b/g, 'data engineering'],
  [/\bpg\b/g, 'postgresql'],
];

export function normalizeSkillPhrase(raw: string): string {
  let clean = (raw || '').trim().toLowerCase().replace(/[_]+/g, ' ').replace(/\s+/g, ' ');
  for (const [pattern, replacement] of ABBREVIATION_EXPANSIONS) {
    clean = clean.replace(pattern, replacement);
  }
  return clean;
}

export function canonicalizeSkill(rawSkill: string): string {
  const clean = rawSkill.trim();
  if (!clean) return '';
  const lower = clean.toLowerCase();
  const normalized = normalizeSkillPhrase(clean);
  if (ALIAS_TO_CANONICAL.has(lower)) {
    return ALIAS_TO_CANONICAL.get(lower)!;
  }
  if (ALIAS_TO_CANONICAL.has(normalized)) {
    return ALIAS_TO_CANONICAL.get(normalized)!;
  }
  for (const entry of CANONICAL_SKILL_TAXONOMY) {
    const canLower = entry.canonical.toLowerCase();
    if (lower.includes(canLower) || normalized.includes(canLower)) {
      return entry.canonical;
    }
    for (const alias of entry.aliases) {
      if (alias.length >= 3 && (lower.includes(alias) || normalized.includes(alias))) {
        return entry.canonical;
      }
    }
  }
  return clean;
}

export function getSkillSearchAliases(skill: string): string[] {
  const canonical = canonicalizeSkill(skill);
  const rawLower = skill.trim().toLowerCase();
  const normalized = normalizeSkillPhrase(skill);
  const aliases = new Set<string>([rawLower, normalized, canonical.toLowerCase()]);
  const entry = CANONICAL_SKILL_TAXONOMY.find(
    (e) => e.canonical.toLowerCase() === canonical.toLowerCase()
  );
  if (entry) {
    for (const a of entry.aliases) aliases.add(a.toLowerCase());
  }
  // Cross-link Agentic AI searches to core agent orchestration frameworks
  if (canonical === 'Agentic AI') {
    for (const extra of ['langgraph', 'langchain', 'llamaindex', 'agent', 'agents', 'agentic', 'ai agent', 'multi-agent', 'tool calling', 'function calling', 'crewai', 'autogen', 'mcp']) {
      aliases.add(extra);
    }
  }
  return Array.from(aliases).filter((a) => a.length >= 2);
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function lineMatchesAlias(lowerLine: string, alias: string): boolean {
  if (alias.length <= 4 || /^[a-z0-9.+/#-]+$/i.test(alias)) {
    // Special care for "go" so it does not match common English "go"
    if (alias === 'go') {
      return /(?:^|[\s,•|/()])go(?:lang)?(?:$|[\s,•|/()])/i.test(lowerLine);
    }
    const re = new RegExp(`(?:^|[^a-z0-9])${escapeRegExp(alias)}(?:$|[^a-z0-9])`, 'i');
    return re.test(lowerLine);
  }
  return lowerLine.includes(alias);
}

function detectSectionHeading(line: string): string | null {
  const cleaned = line.replace(/[:\-–—]+$/, '').trim().toLowerCase();
  if (!cleaned || cleaned.length > 48) return null;
  if (/^(summary|professional summary|executive summary|profile|about|objective)$/.test(cleaned)) {
    return 'Summary';
  }
  if (/^(experience|work experience|professional experience|professional work history|employment)$/.test(cleaned)) {
    return 'Experience';
  }
  if (/^(skills|technical skills|core technical skills|technical proficiencies|key competencies|core competencies)$/.test(cleaned)) {
    return 'Skills';
  }
  if (/^(education|academic background)$/.test(cleaned)) {
    return 'Education';
  }
  if (/^(projects|key projects|open source|open source & technical highlights)$/.test(cleaned)) {
    return 'Projects';
  }
  return null;
}

export function extractResumeEvidenceClaims(
  resumeText: string,
  targetSkills: string[] = []
): ResumeEvidenceClaim[] {
  const lines = (resumeText || '').split(/\r?\n/);
  const claims: ResumeEvidenceClaim[] = [];
  const seenSkillLines = new Set<string>();
  const seenExpLines = new Set<string>();

  let currentSection = 'Header';

  // Build candidate skills list combining full taxonomy + any extra targetSkills
  const taxonomyEntries: Array<{ canonical: string; aliases: string[] }> = CANONICAL_SKILL_TAXONOMY.map(
    (entry) => ({ canonical: entry.canonical, aliases: [entry.canonical.toLowerCase(), ...entry.aliases] })
  );

  for (const rawTarget of targetSkills) {
    const can = canonicalizeSkill(rawTarget);
    if (!taxonomyEntries.some((t) => t.canonical.toLowerCase() === can.toLowerCase())) {
      taxonomyEntries.push({
        canonical: can,
        aliases: getSkillSearchAliases(rawTarget),
      });
    }
  }

  const CURRENT_YEAR = new Date().getFullYear();

  lines.forEach((rawLine, idx) => {
    const line = rawLine.trim();
    if (!line) return;
    const lineNumber = idx + 1;

    const maybeHeading = detectSectionHeading(line);
    if (maybeHeading) {
      currentSection = maybeHeading;
      return;
    }

    const lowerLine = line.toLowerCase();

    // 1. Skill evidence claims
    for (const entry of taxonomyEntries) {
      const matchedAlias = entry.aliases.find((alias) => lineMatchesAlias(lowerLine, alias));
      if (matchedAlias) {
        const key = `${entry.canonical.toLowerCase()}@${lineNumber}`;
        if (!seenSkillLines.has(key)) {
          seenSkillLines.add(key);
          claims.push({
            claimId: `ev-skill-${entry.canonical.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-L${lineNumber}`,
            claimType: 'skill',
            canonicalValue: entry.canonical,
            rawMention: matchedAlias,
            lineNumber,
            section: currentSection,
            quote: line.slice(0, 220),
            confidence: currentSection === 'Experience' || currentSection === 'Skills' ? 0.96 : 0.88,
          });
        }
      }
    }

    // 2. Experience duration evidence claims ("5+ years", "3.5 years", "2021 - Present")
    const expRegex = /(\d+(?:\.\d+)?)\s*\+?\s*(?:years?|yrs?)\b/gi;
    let expMatch: RegExpExecArray | null;
    while ((expMatch = expRegex.exec(line)) !== null) {
      const yrs = parseFloat(expMatch[1]);
      if (Number.isFinite(yrs) && yrs > 0 && yrs <= 45) {
        const key = `exp-num@${lineNumber}:${yrs}`;
        if (!seenExpLines.has(key)) {
          seenExpLines.add(key);
          claims.push({
            claimId: `ev-exp-L${lineNumber}-${yrs}`,
            claimType: 'experience',
            canonicalValue: `${yrs} yrs`,
            rawMention: expMatch[0],
            lineNumber,
            section: currentSection,
            quote: line.slice(0, 220),
            confidence: 0.95,
          });
        }
      }
    }

    // Employment year spans inside Experience (exclude Education degrees so school years don't inflate experience)
    if (currentSection !== 'Education') {
      const rangeRegex = /\b(20\d{2}|19\d{2})\s*[-–—to]+\s*(present|current|now|20\d{2})\b/gi;
      let rangeMatch: RegExpExecArray | null;
      while ((rangeMatch = rangeRegex.exec(line)) !== null) {
        const startYear = Number(rangeMatch[1]);
        const endToken = rangeMatch[2].toLowerCase();
        const endYear =
          endToken === 'present' || endToken === 'current' || endToken === 'now'
            ? CURRENT_YEAR
            : Number(endToken);
        if (
          Number.isFinite(startYear) &&
          Number.isFinite(endYear) &&
          endYear >= startYear &&
          endYear - startYear <= 35
        ) {
          const span = Math.max(1, endYear - startYear);
          const key = `exp-span@${lineNumber}:${startYear}-${endYear}`;
          if (!seenExpLines.has(key)) {
            seenExpLines.add(key);
            claims.push({
              claimId: `ev-span-L${lineNumber}-${startYear}`,
              claimType: 'experience',
              canonicalValue: `${span} yrs (${startYear}-${endToken === 'present' ? 'Present' : endYear})`,
              rawMention: rangeMatch[0],
              lineNumber,
              section: currentSection,
              quote: line.slice(0, 220),
              confidence: 0.92,
            });
          }
        }
      }
    }
  });

  return claims;
}

export function extractExperienceYearsFromResume(
  resumeText: string,
  fallbackString?: string
): { years: number; source: string; evidence: ResumeEvidenceClaim[] } {
  const claims = extractResumeEvidenceClaims(resumeText);
  const expClaims = claims.filter((c) => c.claimType === 'experience');

  let explicitMax = 0;
  for (const c of expClaims) {
    if (!c.canonicalValue.includes('(')) {
      const parsed = parseFloat(c.canonicalValue);
      if (Number.isFinite(parsed) && parsed > explicitMax) {
        explicitMax = parsed;
      }
    }
  }

  // Merge non-overlapping date ranges for total timeline years
  const intervals: Array<[number, number]> = [];
  const CURRENT_YEAR = new Date().getFullYear();
  let inEducation = false;
  for (const rawLine of (resumeText || '').split(/\r?\n/)) {
    const line = rawLine.trim();
    const heading = detectSectionHeading(line);
    if (heading) {
      inEducation = heading === 'Education';
      continue;
    }
    if (inEducation) continue;
    const rangeRegex = /\b(20\d{2}|19\d{2})\s*[-–—to]+\s*(present|current|now|20\d{2})\b/gi;
    let m: RegExpExecArray | null;
    while ((m = rangeRegex.exec(line)) !== null) {
      const start = Number(m[1]);
      const endTok = m[2].toLowerCase();
      const end =
        endTok === 'present' || endTok === 'current' || endTok === 'now'
          ? CURRENT_YEAR
          : Number(endTok);
      if (end >= start && end - start <= 35) {
        intervals.push([start, end]);
      }
    }
  }

  let mergedRangeYears = 0;
  if (intervals.length > 0) {
    intervals.sort((a, b) => a[0] - b[0]);
    const merged: Array<[number, number]> = [intervals[0]];
    for (let i = 1; i < intervals.length; i++) {
      const prev = merged[merged.length - 1];
      const curr = intervals[i];
      if (curr[0] <= prev[1]) {
        prev[1] = Math.max(prev[1], curr[1]);
      } else {
        merged.push(curr);
      }
    }
    mergedRangeYears = merged.reduce((sum, [s, e]) => sum + Math.max(1, e - s), 0);
  }

  let fallbackNum = 0;
  if (fallbackString) {
    const m = fallbackString.match(/(\d+(?:\.\d+)?)/);
    if (m) fallbackNum = parseFloat(m[1]);
  }

  const resolvedYears = Math.max(explicitMax, mergedRangeYears, fallbackNum);
  const source =
    explicitMax > 0 && explicitMax >= mergedRangeYears
      ? 'explicit_resume_statement'
      : mergedRangeYears > 0
        ? 'merged_role_date_spans'
        : 'metadata_fallback';

  return {
    years: Number(resolvedYears.toFixed(1)),
    source,
    evidence: expClaims,
  };
}

export function extractCanonicalSkillsForCandidate(candidate: Candidate): {
  canonicalSkills: string[];
  evidenceClaims: ResumeEvidenceClaim[];
} {
  const combinedText = [
    candidate.resume_text || '',
    candidate.resume_profile || '',
    ...(candidate.extracted_skills || []),
    ...Object.keys(candidate.skill_scores || {}),
  ]
    .filter(Boolean)
    .join('\n');

  const claims = extractResumeEvidenceClaims(candidate.resume_text || combinedText);
  const set = new Set<string>();

  for (const c of claims) {
    if (c.claimType === 'skill') set.add(c.canonicalValue);
  }
  for (const s of candidate.extracted_skills || []) {
    const can = canonicalizeSkill(s);
    if (can) set.add(can);
  }
  for (const [skill, score] of Object.entries(candidate.skill_scores || {})) {
    if (score >= 5) {
      const can = canonicalizeSkill(skill);
      if (can) set.add(can);
    }
  }

  return {
    canonicalSkills: Array.from(set),
    evidenceClaims: claims,
  };
}

/**
 * Deterministic lightweight 64-bit hex fingerprint for resume versioning (no async crypto dependency needed in browser).
 */
export function computeResumeContentDigest(text: string): string {
  const normalized = (text || '').trim().replace(/\s+/g, ' ');
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + ((i + 1) & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const part1 = (h1 >>> 0).toString(16).padStart(8, '0');
  const part2 = (h2 >>> 0).toString(16).padStart(8, '0');
  const lenHex = normalized.length.toString(16).padStart(6, '0');
  return `${part1}${part2}${lenHex}`;
}

export function buildInitialResumeVersion(
  cand: Candidate,
  sourceChannel: ResumeVersionRecord['sourceChannel'] = 'seed',
  uploadedBy = 'System'
): ResumeVersionRecord {
  const { canonicalSkills } = extractCanonicalSkillsForCandidate(cand);
  return {
    version: 1,
    sha256: computeResumeContentDigest(cand.resume_text || cand.resume_profile || cand.name),
    fileName: cand.source_file_name || 'resume.txt',
    uploadedAt: cand.processed_at || new Date().toISOString(),
    uploadedBy,
    sourceChannel,
    overallScore: cand.overall_score,
    skillsCount: canonicalSkills.length,
    addedSkills: canonicalSkills,
    removedSkills: [],
    resumeText: (cand.resume_text || cand.resume_profile || '').slice(0, 6000),
  };
}

export function upsertCandidateWithVersioning(
  existingList: Candidate[],
  incoming: Candidate,
  options: {
    sourceChannel?: ResumeVersionRecord['sourceChannel'];
    uploadedBy?: string;
  } = {}
): {
  nextCandidates: Candidate[];
  mergedIntoExisting: boolean;
  targetCandidate: Candidate;
  versionNumber: number;
  duplicateReason?: string;
} {
  const channel = options.sourceChannel || 'upload';
  const actor = options.uploadedBy || 'Recruiter';
  const incEmail = (incoming.email || '').trim().toLowerCase();
  const incName = (incoming.name || '').trim().toLowerCase();
  const incDigest = computeResumeContentDigest(incoming.resume_text || incoming.resume_profile || '');

  const matchIndex = existingList.findIndex((c) => {
    if (c.candidate_id === incoming.candidate_id) return true;
    const cEmail = (c.email || '').trim().toLowerCase();
    if (incEmail && cEmail && incEmail === cEmail && !incEmail.includes('pending')) {
      return true;
    }
    const cName = (c.name || '').trim().toLowerCase();
    if (incName && cName && incName === cName && (!incEmail || !cEmail || incEmail === cEmail)) {
      return true;
    }
    const cDigest = computeResumeContentDigest(c.resume_text || c.resume_profile || '');
    if (incDigest && cDigest && incDigest === cDigest && (incoming.resume_text || '').length > 60) {
      return true;
    }
    return false;
  });

  const incomingSkills = extractCanonicalSkillsForCandidate(incoming).canonicalSkills;
  const incomingExp = extractExperienceYearsFromResume(
    incoming.resume_text || '',
    incoming.experience_years
  );
  const incomingClaims = extractResumeEvidenceClaims(incoming.resume_text || '');

  if (matchIndex < 0) {
    const v1 = buildInitialResumeVersion(incoming, channel, actor);
    const created: Candidate = {
      ...incoming,
      experience_years_num: incomingExp.years,
      evidence_claims: incomingClaims.slice(0, 40),
      resume_versions: incoming.resume_versions?.length ? incoming.resume_versions : [v1],
      human_approval: incoming.human_approval || { status: 'pending_approval' },
    };
    return {
      nextCandidates: [created, ...existingList],
      mergedIntoExisting: false,
      targetCandidate: created,
      versionNumber: 1,
    };
  }

  const existing = existingList[matchIndex];
  const prevVersions =
    existing.resume_versions && existing.resume_versions.length > 0
      ? existing.resume_versions
      : [buildInitialResumeVersion(existing, 'seed', 'Initial Import')];
  const prevSkills = new Set(extractCanonicalSkillsForCandidate(existing).canonicalSkills);
  const nextSkillsSet = new Set(incomingSkills);

  const addedSkills = incomingSkills.filter((s) => !prevSkills.has(s));
  const removedSkills = Array.from(prevSkills).filter((s) => !nextSkillsSet.has(s));
  const latestDigest = prevVersions[prevVersions.length - 1]?.sha256;
  const isIdenticalContent = latestDigest === incDigest;

  const nextVersionNum = isIdenticalContent ? prevVersions.length : prevVersions.length + 1;
  const newVersionEntry: ResumeVersionRecord = {
    version: nextVersionNum,
    sha256: incDigest,
    fileName: incoming.source_file_name || existing.source_file_name || 'updated-resume.txt',
    uploadedAt: new Date().toISOString(),
    uploadedBy: actor,
    sourceChannel: channel,
    overallScore: incoming.overall_score,
    skillsCount: incomingSkills.length,
    addedSkills,
    removedSkills,
    resumeText: (incoming.resume_text || incoming.resume_profile || '').slice(0, 6000),
  };

  const mergedCandidate: Candidate = {
    ...existing,
    ...incoming,
    candidate_id: existing.candidate_id,
    stage: existing.stage || incoming.stage || 'Screening',
    recruiter_decision: existing.recruiter_decision || incoming.recruiter_decision,
    decision_status: existing.decision_status || incoming.decision_status,
    private_notes: existing.private_notes || incoming.private_notes,
    interview_feedback_reports: existing.interview_feedback_reports || incoming.interview_feedback_reports,
    rounds: existing.rounds && Object.keys(existing.rounds).length > 0 ? existing.rounds : incoming.rounds,
    experience_years_num: incomingExp.years,
    evidence_claims: incomingClaims.slice(0, 40),
    resume_versions: isIdenticalContent
      ? prevVersions
      : [...prevVersions, newVersionEntry].slice(-10),
    human_approval: existing.human_approval || { status: 'pending_approval' },
    processed_at: new Date().toISOString(),
  };

  const nextList = existingList.map((c, i) => (i === matchIndex ? mergedCandidate : c));
  return {
    nextCandidates: nextList,
    mergedIntoExisting: true,
    targetCandidate: mergedCandidate,
    versionNumber: nextVersionNum,
    duplicateReason: isIdenticalContent
      ? `Identical resume matched existing profile (${existing.name})`
      : `Merged duplicate profile for ${existing.name} as Resume v${nextVersionNum}`,
  };
}
