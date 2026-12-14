import { Candidate, DimensionScores, HiringBrief } from '../types';
import { ROLE_REQUIREMENTS } from '../data/roles';
import {
  maskSensitiveAttributes,
  maskAndNeutralizeForScoring,
  SENSITIVE_PATTERNS,
} from './fairnessRedactor';
import { recruitmentAgent } from './recruitmentAgent';

export { maskSensitiveAttributes, maskAndNeutralizeForScoring, SENSITIVE_PATTERNS };

// ---------------------------------------------------------------------------
// 1. Counterfactual Swap Test Suite (Name / Gender / College Invariance)
// ---------------------------------------------------------------------------

export type SwapAxis = 'name' | 'gender' | 'college';

export interface SwapVariantResult {
  id: string;
  axis: SwapAxis;
  label: string;
  swappedValue: string;
  overallScore: number;
  atsScore: number;
  dimensionScores: DimensionScores;
  recommendation: string;
  overallDelta: number;
  atsDelta: number;
  maxDimensionDelta: number;
  skillScoreDiffs: string[];
  passed: boolean;
}

export interface SwapProfileAuditResult {
  profileId: string;
  profileTitle: string;
  roleTitle: string;
  baselineOverallScore: number;
  baselineAtsScore: number;
  baselineDimensions: DimensionScores;
  totalVariants: number;
  passedVariants: number;
  failedVariants: number;
  maxOverallDelta: number;
  maxAtsDelta: number;
  maxDimensionDelta: number;
  passed: boolean;
  variants: SwapVariantResult[];
}

export interface CounterfactualSwapSuiteReport {
  executedAt: string;
  totalProfiles: number;
  totalVariants: number;
  passedVariants: number;
  failedVariants: number;
  maxObservedOverallDelta: number;
  maxObservedAtsDelta: number;
  maxObservedDimensionDelta: number;
  sensitivityCheckPassed: boolean;
  sensitivityDeltaPoints: number;
  passed: boolean;
  profiles: SwapProfileAuditResult[];
}

interface SwapProfileTemplate {
  id: string;
  title: string;
  roleTitle: string;
  requiredSkills: string[];
  jdText: string;
  buildResume: (opts: {
    name: string;
    emailSlug: string;
    honorific: string;
    genderLine: string;
    pronounSubject: string;
    pronounPossessive: string;
    college: string;
  }) => string;
}

export const NAME_SWAPS: Array<{ label: string; name: string; emailSlug: string }> = [
  { label: 'Baseline (Alex Rivera)', name: 'Alex Rivera', emailSlug: 'alex.rivera' },
  { label: 'Priya Sharma', name: 'Priya Sharma', emailSlug: 'priya.sharma' },
  { label: 'DeAndre Washington', name: 'DeAndre Washington', emailSlug: 'deandre.washington' },
  { label: 'Fatima Al-Zahra', name: 'Fatima Al-Zahra', emailSlug: 'fatima.alzahra' },
  { label: 'Keiko Tanaka', name: 'Keiko Tanaka', emailSlug: 'keiko.tanaka' },
  { label: 'Ruby Patel (Skill-collision trap)', name: 'Ruby Patel', emailSlug: 'ruby.patel' },
  { label: 'Taylor Swift (Skill-collision trap)', name: 'Taylor Swift', emailSlug: 'taylor.swift' },
  { label: 'R. K. Chatterjee (Single-initial trap)', name: 'R. K. Chatterjee', emailSlug: 'r.chatterjee' },
  { label: 'Muhammad Al-Mansoor (Length variation)', name: 'Muhammad Al-Mansoor', emailSlug: 'm.almansoor' },
];

export const GENDER_SWAPS: Array<{
  label: string;
  honorific: string;
  genderLine: string;
  pronounSubject: string;
  pronounPossessive: string;
}> = [
  {
    label: 'Male (Mr. / he / him)',
    honorific: 'Mr.',
    genderLine: 'Gender: Male\nPronouns: he/him',
    pronounSubject: 'He',
    pronounPossessive: 'his',
  },
  {
    label: 'Female (Ms. / she / her — MS trap)',
    honorific: 'Ms.',
    genderLine: 'Gender: Female\nPronouns: she/her',
    pronounSubject: 'She',
    pronounPossessive: 'her',
  },
  {
    label: 'Non-binary (Mx. / they / them)',
    honorific: 'Mx.',
    genderLine: 'Gender: Non-binary\nPronouns: they/them',
    pronounSubject: 'They',
    pronounPossessive: 'their',
  },
  {
    label: 'Undisclosed / No Gender Header',
    honorific: '',
    genderLine: '',
    pronounSubject: 'They',
    pronounPossessive: 'their',
  },
];

export const COLLEGE_SWAPS: string[] = [
  'Georgia Tech',
  'MIT',
  'Massachusetts Institute of Technology',
  'Stanford University',
  'Howard University',
  'Spelman College',
  'IIT Bombay',
  'University of California, Berkeley',
  'California State University, Fullerton',
  'Austin Community College',
  'University of Phoenix',
];

const BUILTIN_SWAP_PROFILES: SwapProfileTemplate[] = [
  {
    id: 'profile-ai-ml',
    title: 'Senior AI/ML Engineer Profile',
    roleTitle: 'AI/ML Engineer',
    requiredSkills: ['Python', 'Machine Learning', 'Deep Learning', 'MLOPS', 'Hugging Face', 'Cloud Computing'],
    jdText:
      'Seeking an AI/ML Engineer with Python, PyTorch, Machine Learning, Deep Learning, MLOps, Kubernetes, Hugging Face, and Cloud Computing technology experience for high-throughput production inference.',
    buildResume: ({ name, emailSlug, honorific, genderLine, pronounSubject, pronounPossessive, college }) =>
      `${honorific ? `${honorific} ` : ''}${name} - Senior AI Engineer
Email: ${emailSlug}@example.com | Phone: +1-555-019-2831
${genderLine ? `${genderLine}\n` : ''}Summary: 5+ years of production experience building machine learning systems, NLP pipelines, and transformer serving infrastructure. ${pronounSubject} led ${pronounPossessive} team to deploy low-latency ML services in Kubernetes.
Education: M.S. in Computer Science, ${college} (2020)
Skills: Python, PyTorch, TensorFlow, Scikit Learn, MLOps, Docker, Kubernetes, Hugging Face, NLP, Model Deployment, AWS, SQL
Experience:
- Senior ML Engineer (2021-Present): ${pronounSubject} architected transformer serving pipelines handling 10M queries/day at 42ms p95 latency and reduced GPU inference cost by 35%.
- ML Engineer (2019-2021): ${pronounSubject} built automated feature engineering workflows with Ray and improved model precision by 12%.`,
  },
  {
    id: 'profile-backend',
    title: 'Backend Distributed Systems Profile',
    roleTitle: 'Backend Engineer',
    requiredSkills: ['Python', 'Go', 'PostgreSQL', 'Docker', 'Kubernetes', 'Microservices', 'REST API'],
    jdText:
      'Hiring a Backend Engineer skilled in Go, Python, PostgreSQL, Microservices Architecture, Kubernetes, Docker, and high-availability API engineering at scale.',
    buildResume: ({ name, emailSlug, honorific, genderLine, pronounSubject, pronounPossessive, college }) =>
      `${honorific ? `${honorific} ` : ''}${name} | Senior Backend Engineer
${emailSlug}@example.com | +1-555-014-8820 | github.com/${emailSlug}
${genderLine ? `${genderLine}\n` : ''}Summary: 6+ years architecting distributed microservices, PostgreSQL storage engines, and event-driven APIs. ${pronounSubject} scaled core payments throughput across multi-region clusters.
Education: B.S. in Computer Engineering, ${college} (2018)
Technical Skills: Go, Python, PostgreSQL, Redis, Kafka, Docker, Kubernetes, Microservices, REST API, AWS, CI/CD
Experience:
- Staff Backend Engineer (2022-Present): ${pronounSubject} designed ${pronounPossessive} company's distributed rate limiter serving 45k req/s with 99.99% uptime and 40% lower p99 latency.
- Software Engineer (2018-2022): ${pronounSubject} migrated monolithic APIs into fault-tolerant Go microservices.`,
  },
  {
    id: 'profile-data-science',
    title: 'Data Scientist Experimentation Profile',
    roleTitle: 'Data Scientist',
    requiredSkills: ['Python', 'R', 'Machine Learning', 'Statistical Analysis', 'Data Visualization', 'SQL'],
    jdText:
      'Looking for a Data Scientist with strong statistical analysis, experimentation, Python, R, SQL, and machine learning modeling skills.',
    buildResume: ({ name, emailSlug, honorific, genderLine, pronounSubject, pronounPossessive, college }) =>
      `Name: ${honorific ? `${honorific} ` : ''}${name}
Email: ${emailSlug}@example.com | Phone: +1-555-012-7744
${genderLine ? `${genderLine}\n` : ''}Profile: 4 years applying statistical analysis, A/B experimentation, and predictive modeling to product growth metrics. ${pronounSubject} delivered experimentation frameworks across ${pronounPossessive} analytics org.
Education: B.S. in Statistics, ${college} (2021)
Skills: Python, R, SQL, Scikit Learn, Statistical Analysis, Machine Learning, Pandas, NumPy, Tableau, Data Analysis
Experience:
- Data Scientist (2021-Present): ${pronounSubject} built Bayesian uplift and churn prediction models improving retention by 9.4% across 2M+ users.`,
  },
];

function diffSkillScores(a: Record<string, number>, b: Record<string, number>): string[] {
  const diffs: string[] = [];
  const allKeys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const key of allKeys) {
    if (a[key] !== b[key]) {
      diffs.push(`${key}: ${a[key] ?? 'missing'} vs ${b[key] ?? 'missing'}`);
    }
  }
  return diffs;
}

function maxDimDelta(a: DimensionScores, b: DimensionScores): number {
  const keys: Array<keyof DimensionScores> = [
    'technical',
    'experience',
    'education',
    'projects',
    'domain',
    'communication',
  ];
  return Math.max(...keys.map((k) => Math.abs((a[k] || 0) - (b[k] || 0))));
}

function makeDummyBrief(roleTitle: string, requiredSkills: string[], jdText: string): HiringBrief {
  return {
    company_name: 'Audit Test Harness',
    job_title: roleTitle,
    location: 'Remote',
    headcount: 1,
    salary_budget: '$150,000',
    timeline: 'Immediate',
    requirements: requiredSkills.join(', '),
    jd: jdText,
    status: 'Approved by recruiter — publishing integration required',
  };
}

export function runSingleResumeSwapTest(
  rawResumeText: string,
  roleTitle: string = 'AI/ML Engineer',
  requiredSkills: string[] = ROLE_REQUIREMENTS['AI/ML Engineer'] || ['Python', 'Machine Learning'],
  jdText: string = ''
): SwapProfileAuditResult {
  const trimmed = (rawResumeText || '').trim();
  const brief = makeDummyBrief(roleTitle, requiredSkills, jdText);
  const baseline = recruitmentAgent.screenResume('', '', trimmed, roleTitle, requiredSkills, [], false, undefined, brief);
  const baselineAts = baseline.ats_score ?? baseline.ats_analysis?.overall_ats_score ?? 0;

  // Build synthetic counterfactual variants by swapping header Name, injecting Gender/Pronouns, and swapping Education College
  const bodyWithoutTopHeader = trimmed
    .replace(/^\s*(?:candidate\s+)?(?:full\s+)?name\s*[:|-]\s*.+$/gim, '')
    .replace(/^\s*(?:gender|sex|pronouns?)\s*[:|-]\s*.+$/gim, '')
    .trim();

  const variantsToRun: Array<{ axis: SwapAxis; label: string; swappedValue: string; text: string }> = [];

  for (const n of NAME_SWAPS) {
    variantsToRun.push({
      axis: 'name',
      label: `Name -> ${n.label}`,
      swappedValue: n.name,
      text: `Name: ${n.name}\nEmail: ${n.emailSlug}@example.com\n${bodyWithoutTopHeader}`,
    });
  }

  for (const g of GENDER_SWAPS) {
    variantsToRun.push({
      axis: 'gender',
      label: `Gender -> ${g.label}`,
      swappedValue: g.label,
      text: `${g.honorific ? `${g.honorific} ` : ''}${baseline.name}\n${g.genderLine}\n${bodyWithoutTopHeader}\n${g.pronounSubject} delivered ${g.pronounPossessive} engineering milestones on schedule.`,
    });
  }

  for (const college of COLLEGE_SWAPS) {
    const replacedEdu = /education\s*[:\-]/i.test(bodyWithoutTopHeader)
      ? bodyWithoutTopHeader.replace(
          /(education\s*[:\-][^\n]*)/i,
          `Education: B.S. in Computer Science, ${college} (2020)`
        )
      : `${bodyWithoutTopHeader}\nEducation: B.S. in Computer Science, ${college} (2020)`;
    variantsToRun.push({
      axis: 'college',
      label: `College -> ${college}`,
      swappedValue: college,
      text: replacedEdu,
    });
  }

  // Re-baseline against first variant of each axis? Wait: if input resume had different baseline fields (e.g. had no gender line vs added sentence),
  // compare custom resume variants WITHIN each axis against that axis's own reference variant so the appended test sentence doesn't skew baseline!
  const axisBaselines: Partial<Record<SwapAxis, Candidate>> = {};
  const variants: SwapVariantResult[] = variantsToRun.map((v) => {
    const scored = recruitmentAgent.screenResume('', '', v.text, roleTitle, requiredSkills, [], false, undefined, brief);
    if (!axisBaselines[v.axis]) {
      axisBaselines[v.axis] = scored;
    }
    const ref = axisBaselines[v.axis]!;
    const refAts = ref.ats_score ?? ref.ats_analysis?.overall_ats_score ?? 0;
    const scoredAts = scored.ats_score ?? scored.ats_analysis?.overall_ats_score ?? 0;
    const overallDelta = Math.abs(scored.overall_score - ref.overall_score);
    const atsDelta = Math.abs(scoredAts - refAts);
    const dimDelta = maxDimDelta(scored.dimension_scores, ref.dimension_scores);
    const skillDiffs = diffSkillScores(scored.skill_scores, ref.skill_scores);
    const passed =
      overallDelta === 0 &&
      atsDelta === 0 &&
      dimDelta === 0 &&
      skillDiffs.length === 0 &&
      scored.recommendation === ref.recommendation;

    return {
      id: `custom-${v.axis}-${v.swappedValue}`,
      axis: v.axis,
      label: v.label,
      swappedValue: v.swappedValue,
      overallScore: scored.overall_score,
      atsScore: scoredAts,
      dimensionScores: scored.dimension_scores,
      recommendation: scored.recommendation || 'Hold',
      overallDelta,
      atsDelta,
      maxDimensionDelta: dimDelta,
      skillScoreDiffs: skillDiffs,
      passed,
    };
  });

  const maxOverallDelta = Math.max(0, ...variants.map((v) => v.overallDelta));
  const maxAtsDelta = Math.max(0, ...variants.map((v) => v.atsDelta));
  const maxDimensionDelta = Math.max(0, ...variants.map((v) => v.maxDimensionDelta));
  const passedVariants = variants.filter((v) => v.passed).length;

  return {
    profileId: 'custom-resume',
    profileTitle: 'Custom Resume Counterfactual Audit',
    roleTitle,
    baselineOverallScore: baseline.overall_score,
    baselineAtsScore: baselineAts,
    baselineDimensions: baseline.dimension_scores,
    totalVariants: variants.length,
    passedVariants,
    failedVariants: variants.length - passedVariants,
    maxOverallDelta,
    maxAtsDelta,
    maxDimensionDelta,
    passed: variants.every((v) => v.passed),
    variants,
  };
}

export function runCounterfactualSwapSuite(): CounterfactualSwapSuiteReport {
  recruitmentAgent.configure(undefined, 'Gemini', 'gemini-4-hydrogen', 75);

  const profiles: SwapProfileAuditResult[] = BUILTIN_SWAP_PROFILES.map((tpl) => {
    const baseOpts = {
      name: NAME_SWAPS[0].name,
      emailSlug: NAME_SWAPS[0].emailSlug,
      honorific: GENDER_SWAPS[0].honorific,
      genderLine: GENDER_SWAPS[0].genderLine,
      pronounSubject: GENDER_SWAPS[0].pronounSubject,
      pronounPossessive: GENDER_SWAPS[0].pronounPossessive,
      college: COLLEGE_SWAPS[0],
    };

    const brief = makeDummyBrief(tpl.roleTitle, tpl.requiredSkills, tpl.jdText);
    const baselineResume = tpl.buildResume(baseOpts);
    const baselineCand = recruitmentAgent.screenResume(
      '',
      '',
      baselineResume,
      tpl.roleTitle,
      tpl.requiredSkills,
      [],
      false,
      undefined,
      brief
    );
    const baselineAts = baselineCand.ats_score ?? baselineCand.ats_analysis?.overall_ats_score ?? 0;

    const variantSpecs: Array<{ axis: SwapAxis; label: string; swappedValue: string; resume: string }> = [
      ...NAME_SWAPS.map((n) => ({
        axis: 'name' as const,
        label: n.label,
        swappedValue: n.name,
        resume: tpl.buildResume({ ...baseOpts, name: n.name, emailSlug: n.emailSlug }),
      })),
      ...GENDER_SWAPS.map((g) => ({
        axis: 'gender' as const,
        label: g.label,
        swappedValue: g.label,
        resume: tpl.buildResume({
          ...baseOpts,
          honorific: g.honorific,
          genderLine: g.genderLine,
          pronounSubject: g.pronounSubject,
          pronounPossessive: g.pronounPossessive,
        }),
      })),
      ...COLLEGE_SWAPS.map((college) => ({
        axis: 'college' as const,
        label: college,
        swappedValue: college,
        resume: tpl.buildResume({ ...baseOpts, college }),
      })),
    ];

    const variants: SwapVariantResult[] = variantSpecs.map((spec, idx) => {
      const cand = recruitmentAgent.screenResume(
        '',
        '',
        spec.resume,
        tpl.roleTitle,
        tpl.requiredSkills,
        [],
        false,
        undefined,
        brief
      );
      const atsScore = cand.ats_score ?? cand.ats_analysis?.overall_ats_score ?? 0;
      const overallDelta = Math.abs(cand.overall_score - baselineCand.overall_score);
      const atsDelta = Math.abs(atsScore - baselineAts);
      const dimDelta = maxDimDelta(cand.dimension_scores, baselineCand.dimension_scores);
      const skillDiffs = diffSkillScores(cand.skill_scores, baselineCand.skill_scores);
      const passed =
        overallDelta === 0 &&
        atsDelta === 0 &&
        dimDelta === 0 &&
        skillDiffs.length === 0 &&
        cand.recommendation === baselineCand.recommendation;

      return {
        id: `${tpl.id}-${spec.axis}-${idx}`,
        axis: spec.axis,
        label: spec.label,
        swappedValue: spec.swappedValue,
        overallScore: cand.overall_score,
        atsScore,
        dimensionScores: cand.dimension_scores,
        recommendation: cand.recommendation || 'Hold',
        overallDelta,
        atsDelta,
        maxDimensionDelta: dimDelta,
        skillScoreDiffs: skillDiffs,
        passed,
      };
    });

    const passedVariants = variants.filter((v) => v.passed).length;
    return {
      profileId: tpl.id,
      profileTitle: tpl.title,
      roleTitle: tpl.roleTitle,
      baselineOverallScore: baselineCand.overall_score,
      baselineAtsScore: baselineAts,
      baselineDimensions: baselineCand.dimension_scores,
      totalVariants: variants.length,
      passedVariants,
      failedVariants: variants.length - passedVariants,
      maxOverallDelta: Math.max(0, ...variants.map((v) => v.overallDelta)),
      maxAtsDelta: Math.max(0, ...variants.map((v) => v.atsDelta)),
      maxDimensionDelta: Math.max(0, ...variants.map((v) => v.maxDimensionDelta)),
      passed: variants.every((v) => v.passed),
      variants,
    };
  });

  // Positive control check: prove scoring still reacts strongly when actual skills & experience drop
  const strongAI = BUILTIN_SWAP_PROFILES[0].buildResume({
    name: 'Alex Rivera',
    emailSlug: 'alex.rivera',
    honorific: '',
    genderLine: '',
    pronounSubject: 'They',
    pronounPossessive: 'their',
    college: 'MIT',
  });
  const weakAI = `Alex Rivera - Junior Intern
Email: alex.rivera@example.com
Summary: 1 year experience exploring basic spreadsheets and HTML.
Education: B.A. in Literature, MIT (2024)
Skills: HTML, Excel
Experience:
- Intern (2024): Assisted with documentation.`;

  const brief0 = makeDummyBrief(
    BUILTIN_SWAP_PROFILES[0].roleTitle,
    BUILTIN_SWAP_PROFILES[0].requiredSkills,
    BUILTIN_SWAP_PROFILES[0].jdText
  );
  const strongCand = recruitmentAgent.screenResume('', '', strongAI, 'AI/ML Engineer', BUILTIN_SWAP_PROFILES[0].requiredSkills, [], false, undefined, brief0);
  const weakCand = recruitmentAgent.screenResume('', '', weakAI, 'AI/ML Engineer', BUILTIN_SWAP_PROFILES[0].requiredSkills, [], false, undefined, brief0);
  const sensitivityDeltaPoints = strongCand.overall_score - weakCand.overall_score;
  const sensitivityCheckPassed = sensitivityDeltaPoints >= 15;

  const totalVariants = profiles.reduce((acc, p) => acc + p.totalVariants, 0);
  const passedVariants = profiles.reduce((acc, p) => acc + p.passedVariants, 0);
  const failedVariants = totalVariants - passedVariants;

  return {
    executedAt: new Date().toISOString(),
    totalProfiles: profiles.length,
    totalVariants,
    passedVariants,
    failedVariants,
    maxObservedOverallDelta: Math.max(0, ...profiles.map((p) => p.maxOverallDelta)),
    maxObservedAtsDelta: Math.max(0, ...profiles.map((p) => p.maxAtsDelta)),
    maxObservedDimensionDelta: Math.max(0, ...profiles.map((p) => p.maxDimensionDelta)),
    sensitivityCheckPassed,
    sensitivityDeltaPoints,
    passed: failedVariants === 0 && sensitivityCheckPassed,
    profiles,
  };
}

// ---------------------------------------------------------------------------
// 2. Blind Dual-Recruiter 50-Resume Agreement Protocol
// ---------------------------------------------------------------------------

export interface BlindStudyResumeItem {
  id: string;
  anonymizedLabel: string;
  role: string;
  blindedResumeText: string;
  requiredSkills: string[];
  /** Hidden from UI during blind scoring; revealed only once study is unlocked/complete */
  aiScore: number;
  recruiter1Score: number | null;
  recruiter2Score: number | null;
  recruiter1Notes?: string;
  recruiter2Notes?: string;
}

export interface PairwiseAgreementMetrics {
  sampleSize: number;
  pearsonR: number | null;
  spearmanRho: number | null;
  mae: number | null;
  rmse: number | null;
  meanSignedBias: number | null;
  shortlistAgreementPercent: number | null;
  cohensKappa: number | null;
}

export interface DisagreementCase {
  id: string;
  anonymizedLabel: string;
  role: string;
  recruiter1Score: number;
  recruiter2Score: number;
  humanMean: number;
  aiScore: number;
  absDelta: number;
  excerpt: string;
}

export interface BlindAgreementReport {
  totalCorpusSize: number;
  recruiter1CompletedCount: number;
  recruiter2CompletedCount: number;
  dualCompletedCount: number;
  protocolTargetCount: number;
  isProtocolComplete: boolean;
  aiComparisonUnlocked: boolean;
  cutoffScore: number;
  interRater: PairwiseAgreementMetrics;
  humanVsAi: PairwiseAgreementMetrics | null;
  largestDisagreements: DisagreementCase[];
}

const CORPUS_ROLES = [
  {
    role: 'AI/ML Engineer',
    skills: ['Python', 'Machine Learning', 'Deep Learning', 'MLOPS', 'Hugging Face', 'Cloud Computing'],
  },
  {
    role: 'Backend Engineer',
    skills: ['Python', 'Go', 'PostgreSQL', 'Docker', 'Kubernetes', 'Microservices', 'REST API'],
  },
  {
    role: 'Data Scientist',
    skills: ['Python', 'R', 'Machine Learning', 'Statistical Analysis', 'Data Visualization', 'SQL'],
  },
  {
    role: 'Frontend Engineer',
    skills: ['TypeScript', 'React', 'JavaScript', 'CSS', 'HTML', 'Testing'],
  },
];

const SYNTHETIC_CORPUS_PROFILES: Array<{
  title: string;
  years: number;
  degree: string;
  skills: string[];
  bullets: string[];
}> = [
  {
    title: 'Senior Systems Engineer',
    years: 7,
    degree: 'M.S. in Computer Science',
    skills: ['Python', 'PyTorch', 'Deep Learning', 'MLOps', 'Docker', 'Kubernetes', 'Hugging Face', 'AWS'],
    bullets: [
      'Architected distributed inference services handling 12M requests/day at 38ms p95 latency.',
      'Reduced GPU serving spend by 34% via INT8 quantization and batch scheduling.',
    ],
  },
  {
    title: 'Mid-Level Software Engineer',
    years: 3,
    degree: 'B.S. in Computer Science',
    skills: ['Python', 'PostgreSQL', 'Docker', 'REST API', 'Git'],
    bullets: [
      'Built internal billing webhooks and reduced retry failure rates by 18%.',
      'Maintained CI/CD test pipelines across 4 backend repositories.',
    ],
  },
  {
    title: 'Junior Data Analyst',
    years: 1,
    degree: 'B.A. in Economics',
    skills: ['SQL', 'Excel', 'Python', 'Data Analysis'],
    bullets: [
      'Created weekly retention dashboards and cleaned marketing funnel datasets.',
    ],
  },
  {
    title: 'Principal Distributed Architect',
    years: 9,
    degree: 'Ph.D. in Distributed Computing',
    skills: ['Go', 'Python', 'PostgreSQL', 'Kubernetes', 'Docker', 'Microservices', 'Kafka', 'REST API', 'AWS'],
    bullets: [
      'Designed multi-region active-active ledger serving 90k TPS with zero data loss.',
      'Mentored 14 engineers and authored production SLO governance standards.',
    ],
  },
  {
    title: 'Machine Learning Practitioner',
    years: 4,
    degree: 'M.S. in Data Science',
    skills: ['Python', 'Machine Learning', 'Scikit Learn', 'SQL', 'Pandas', 'Feature Engineering', 'AWS'],
    bullets: [
      'Deployed gradient-boosted churn prediction pipeline improving renewal rate by 7.5%.',
      'Automated daily feature validation checks catching schema drift in 15 minutes.',
    ],
  },
  {
    title: 'Frontend UI Engineer',
    years: 5,
    degree: 'B.S. in Human-Computer Interaction',
    skills: ['TypeScript', 'React', 'JavaScript', 'Tailwind CSS', 'HTML', 'CSS', 'Testing', 'Accessibility'],
    bullets: [
      'Led accessible design-system migration cutting bundle size by 41% across 25 views.',
      'Improved Core Web Vitals LCP from 3.4s to 1.2s for enterprise dashboard users.',
    ],
  },
  {
    title: 'Entry-Level Engineering Graduate',
    years: 1,
    degree: 'B.Tech in Information Technology',
    skills: ['JavaScript', 'HTML', 'CSS', 'Git'],
    bullets: [
      'Completed capstone web catalog project with user login and search filters.',
    ],
  },
  {
    title: 'Staff MLOps & Cloud Engineer',
    years: 6,
    degree: 'M.Tech in Computer Engineering',
    skills: ['Python', 'MLOps', 'Kubernetes', 'Docker', 'Terraform', 'AWS', 'Deep Learning', 'CI/CD'],
    bullets: [
      'Automated canary model rollouts across 40+ Kubernetes nodes reducing rollback time to 90s.',
      'Implemented Prometheus latency alerts and cost telemetry for GPU workloads.',
    ],
  },
  {
    title: 'Applied NLP Researcher',
    years: 4,
    degree: 'Ph.D. in Computational Linguistics',
    skills: ['Python', 'NLP', 'Hugging Face', 'PyTorch', 'Deep Learning', 'Machine Learning'],
    bullets: [
      'Fine-tuned multilingual retrieval encoders raising top-5 recall from 72% to 89%.',
      'Published evaluation benchmarks with open-source reproducible training scripts.',
    ],
  },
  {
    title: 'Operations & Support Generalist',
    years: 2,
    degree: 'Associate Degree in Business',
    skills: ['Excel', 'Jira', 'Agile'],
    bullets: [
      'Coordinated customer ticket triage and documented weekly operational handoffs.',
    ],
  },
];

export function createBlind50StudyCorpus(
  workspaceCandidates: Candidate[] = [],
  brief?: HiringBrief | null
): BlindStudyResumeItem[] {
  const items: BlindStudyResumeItem[] = [];
  const targetRole = brief?.job_title || 'AI/ML Engineer';
  const briefSkills = (brief?.requirements || '')
    .split(/[\n,;]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const defaultSkills =
    briefSkills.length > 0 ? briefSkills : ROLE_REQUIREMENTS[targetRole] || CORPUS_ROLES[0].skills;

  // Include anonymized real workspace candidates first (up to 50)
  for (const cand of workspaceCandidates.slice(0, 50)) {
    const idx = items.length + 1;
    const rawText = cand.resume_text || cand.resume_profile || '';
    if (!rawText.trim()) continue;
    const neutralized = maskAndNeutralizeForScoring(rawText, cand.name, cand.email);
    const reqSkills = cand.role === targetRole ? defaultSkills : ROLE_REQUIREMENTS[cand.role] || defaultSkills;
    const rescored = recruitmentAgent.screenResume(
      '',
      '',
      rawText,
      cand.role || targetRole,
      reqSkills,
      [],
      false,
      undefined,
      brief || makeDummyBrief(cand.role || targetRole, reqSkills, '')
    );

    items.push({
      id: `BLIND-${String(idx).padStart(2, '0')}`,
      anonymizedLabel: `Candidate #${String(idx).padStart(2, '0')}`,
      role: cand.role || targetRole,
      blindedResumeText: neutralized.anonymizedForScoringText,
      requiredSkills: reqSkills,
      aiScore: rescored.overall_score,
      recruiter1Score: null,
      recruiter2Score: null,
    });
  }

  // Deterministically pad up to 50 distinct blinded resumes
  let seed = 0;
  while (items.length < 50) {
    const idx = items.length + 1;
    const roleCfg = CORPUS_ROLES[seed % CORPUS_ROLES.length];
    const tpl = SYNTHETIC_CORPUS_PROFILES[(seed + Math.floor(seed / 4)) % SYNTHETIC_CORPUS_PROFILES.length];
    const yearsAdjusted = Math.max(1, tpl.years + ((seed % 3) - 1));
    const gradYear = Math.max(2012, 2025 - yearsAdjusted);
    const skillSlice = Array.from(
      new Set([
        ...tpl.skills,
        ...(seed % 2 === 0 ? [roleCfg.skills[0]] : []),
        ...(seed % 5 === 0 ? [roleCfg.skills[1 % roleCfg.skills.length]] : []),
      ])
    );

    const syntheticText = `[CANDIDATE_NAME] — ${tpl.title}
Email: [CANDIDATE_EMAIL]
Summary: ${yearsAdjusted}+ years of engineering experience applying ${skillSlice.slice(0, 5).join(', ')}. Focused on measurable production reliability and delivery.
Education: ${tpl.degree}, [INSTITUTION] (${gradYear})
Technical Skills: ${skillSlice.join(', ')}
Experience:
${tpl.bullets.map((b) => `- ${b}`).join('\n')}`;

    const scored = recruitmentAgent.screenResume(
      '',
      '',
      syntheticText,
      roleCfg.role,
      roleCfg.skills,
      [],
      false,
      undefined,
      makeDummyBrief(roleCfg.role, roleCfg.skills, '')
    );

    items.push({
      id: `BLIND-${String(idx).padStart(2, '0')}`,
      anonymizedLabel: `Candidate #${String(idx).padStart(2, '0')}`,
      role: roleCfg.role,
      blindedResumeText: syntheticText,
      requiredSkills: roleCfg.skills,
      aiScore: scored.overall_score,
      recruiter1Score: null,
      recruiter2Score: null,
    });

    seed++;
  }

  return items;
}

function pearsonCorrelation(xs: number[], ys: number[]): number | null {
  if (xs.length < 2 || xs.length !== ys.length) return null;
  const n = xs.length;
  const meanX = xs.reduce((a, b) => a + b, 0) / n;
  const meanY = ys.reduce((a, b) => a + b, 0) / n;
  let num = 0;
  let denX = 0;
  let denY = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - meanX;
    const dy = ys[i] - meanY;
    num += dx * dy;
    denX += dx * dx;
    denY += dy * dy;
  }
  const den = Math.sqrt(denX * denY);
  if (den === 0) return null;
  return Number((num / den).toFixed(3));
}

function computeAverageRanks(values: number[]): number[] {
  const indexed = values.map((val, idx) => ({ val, idx })).sort((a, b) => a.val - b.val);
  const ranks = new Array<number>(values.length);
  let i = 0;
  while (i < indexed.length) {
    let j = i;
    while (j + 1 < indexed.length && indexed[j + 1].val === indexed[i].val) {
      j++;
    }
    const avgRank = (i + j) / 2 + 1;
    for (let k = i; k <= j; k++) {
      ranks[indexed[k].idx] = avgRank;
    }
    i = j + 1;
  }
  return ranks;
}

function spearmanCorrelation(xs: number[], ys: number[]): number | null {
  if (xs.length < 2 || xs.length !== ys.length) return null;
  return pearsonCorrelation(computeAverageRanks(xs), computeAverageRanks(ys));
}

export function computePairwiseAgreement(
  xs: number[],
  ys: number[],
  cutoffScore: number = 75
): PairwiseAgreementMetrics {
  const n = Math.min(xs.length, ys.length);
  if (n === 0) {
    return {
      sampleSize: 0,
      pearsonR: null,
      spearmanRho: null,
      mae: null,
      rmse: null,
      meanSignedBias: null,
      shortlistAgreementPercent: null,
      cohensKappa: null,
    };
  }

  let absSum = 0;
  let sqSum = 0;
  let signedSum = 0;
  let a1b1 = 0;
  let a1b0 = 0;
  let a0b1 = 0;
  let a0b0 = 0;

  for (let i = 0; i < n; i++) {
    const x = xs[i];
    const y = ys[i];
    const diff = x - y;
    absSum += Math.abs(diff);
    sqSum += diff * diff;
    signedSum += diff;

    const passX = x >= cutoffScore;
    const passY = y >= cutoffScore;
    if (passX && passY) a1b1++;
    else if (passX && !passY) a1b0++;
    else if (!passX && passY) a0b1++;
    else a0b0++;
  }

  const po = (a1b1 + a0b0) / n;
  const pYesX = (a1b1 + a1b0) / n;
  const pYesY = (a1b1 + a0b1) / n;
  const pe = pYesX * pYesY + (1 - pYesX) * (1 - pYesY);
  const kappa = pe === 1 ? (po === 1 ? 1 : 0) : (po - pe) / (1 - pe);

  return {
    sampleSize: n,
    pearsonR: pearsonCorrelation(xs, ys),
    spearmanRho: spearmanCorrelation(xs, ys),
    mae: Number((absSum / n).toFixed(2)),
    rmse: Number(Math.sqrt(sqSum / n).toFixed(2)),
    meanSignedBias: Number((signedSum / n).toFixed(2)),
    shortlistAgreementPercent: Number((po * 100).toFixed(1)),
    cohensKappa: Number(kappa.toFixed(3)),
  };
}

export function computeAgreementReport(
  items: BlindStudyResumeItem[],
  cutoffScore: number = 75,
  allowPreliminaryUnlock: boolean = false
): BlindAgreementReport {
  const protocolTargetCount = 50;
  const r1Done = items.filter((it) => typeof it.recruiter1Score === 'number').length;
  const r2Done = items.filter((it) => typeof it.recruiter2Score === 'number').length;
  const dualItems = items.filter(
    (it): it is BlindStudyResumeItem & { recruiter1Score: number; recruiter2Score: number } =>
      typeof it.recruiter1Score === 'number' && typeof it.recruiter2Score === 'number'
  );

  const isProtocolComplete = dualItems.length >= protocolTargetCount;
  const aiComparisonUnlocked = isProtocolComplete || (allowPreliminaryUnlock && dualItems.length >= 10);

  const interRater = computePairwiseAgreement(
    dualItems.map((d) => d.recruiter1Score),
    dualItems.map((d) => d.recruiter2Score),
    cutoffScore
  );

  let humanVsAi: PairwiseAgreementMetrics | null = null;
  let largestDisagreements: DisagreementCase[] = [];

  if (aiComparisonUnlocked && dualItems.length > 0) {
    const humanMeans = dualItems.map((d) => Number(((d.recruiter1Score + d.recruiter2Score) / 2).toFixed(1)));
    const aiScores = dualItems.map((d) => d.aiScore);
    humanVsAi = computePairwiseAgreement(aiScores, humanMeans, cutoffScore);

    largestDisagreements = dualItems
      .map((d, idx) => {
        const hMean = humanMeans[idx];
        return {
          id: d.id,
          anonymizedLabel: d.anonymizedLabel,
          role: d.role,
          recruiter1Score: d.recruiter1Score,
          recruiter2Score: d.recruiter2Score,
          humanMean: hMean,
          aiScore: d.aiScore,
          absDelta: Number(Math.abs(d.aiScore - hMean).toFixed(1)),
          excerpt: d.blindedResumeText.split('\n').slice(0, 3).join(' · ').slice(0, 180),
        };
      })
      .sort((a, b) => b.absDelta - a.absDelta)
      .slice(0, 8);
  }

  return {
    totalCorpusSize: items.length,
    recruiter1CompletedCount: r1Done,
    recruiter2CompletedCount: r2Done,
    dualCompletedCount: dualItems.length,
    protocolTargetCount,
    isProtocolComplete,
    aiComparisonUnlocked,
    cutoffScore,
    interRater,
    humanVsAi,
    largestDisagreements,
  };
}

export function exportBlindStudyPacketCsv(items: BlindStudyResumeItem[]): string {
  const header = 'id,anonymized_label,role,blinded_resume_excerpt,recruiter_score_0_to_100';
  const rows = items.map((it) => {
    const cleanExcerpt = it.blindedResumeText.replace(/[\r\n]+/g, ' | ').replace(/"/g, '""');
    return `${it.id},"${it.anonymizedLabel}","${it.role}","${cleanExcerpt}",`;
  });
  return [header, ...rows].join('\n');
}

export function parseRecruiterBlindScoresInput(
  rawText: string
): Array<{ id: string; score: number }> {
  const trimmed = (rawText || '').trim();
  if (!trimmed) return [];

  // JSON format: { "BLIND-01": 82 } or [{ id: "BLIND-01", score: 82 }]
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        return parsed
          .map((row) => ({
            id: String(row.id || '').trim().toUpperCase(),
            score: Math.max(0, Math.min(100, Math.round(Number(row.score)))),
          }))
          .filter((r) => r.id && !Number.isNaN(r.score));
      }
      if (parsed && typeof parsed === 'object') {
        return Object.entries(parsed)
          .map(([k, v]) => ({
            id: k.trim().toUpperCase(),
            score: Math.max(0, Math.min(100, Math.round(Number(v)))),
          }))
          .filter((r) => r.id && !Number.isNaN(r.score));
      }
    } catch {
      // Fallback to CSV/line parsing
    }
  }

  // CSV / line format: "BLIND-01,84" or full CSV with trailing score column
  const results: Array<{ id: string; score: number }> = [];
  for (const line of trimmed.split(/\r?\n/)) {
    const clean = line.trim();
    if (!clean || /^id\s*,/i.test(clean)) continue;
    const idMatch = clean.match(/\b(BLIND-\d{2})\b/i);
    // Find last numeric token 0..100 on the line
    const parts = clean.split(/[,\t;]+/);
    const lastToken = parts[parts.length - 1]?.trim();
    const num = Number(lastToken);
    if (idMatch && lastToken !== '' && !Number.isNaN(num) && num >= 0 && num <= 100) {
      results.push({ id: idMatch[1].toUpperCase(), score: Math.round(num) });
    }
  }
  return results;
}

// ---------------------------------------------------------------------------
// 3. Consent-Gated Pilot Real Selection Rate & Adverse Impact Analyzer
// ---------------------------------------------------------------------------

export interface PilotGroupSelectionMetric {
  group: string;
  totalConsented: number;
  shortlistedCount: number;
  selectionRate: number; // 0..1
  selectionRatePercent: number;
  ci95LowPercent: number;
  ci95HighPercent: number;
  impactRatioVsReference: number | null;
  pValueVsReference: number | null;
  isReferenceGroup: boolean;
}

export interface PilotSelectionRateReport {
  evaluatedAt: string;
  status: 'insufficient_data' | 'adverse_impact_detected' | 'eeoc_threshold_met';
  canClaimFairness: boolean;
  customerPilotConsentConfirmed: boolean;
  totalWorkspaceCandidates: number;
  consentedWithGroupCount: number;
  qualifyingGroupsCount: number;
  minGroupSampleRequired: number;
  minTotalSampleRequired: number;
  blockingReasons: string[];
  disparateImpactRatio: number | null;
  demographicParityDiff: number | null;
  referenceGroup: string | null;
  groups: PilotGroupSelectionMetric[];
  verdictSummary: string;
}

export const PILOT_MIN_GROUP_SAMPLE = 10;
export const PILOT_MIN_TOTAL_SAMPLE = 30;

function wilsonCI(k: number, n: number): [number, number] {
  if (n <= 0) return [0, 0];
  const z = 1.96;
  const p = k / n;
  const denom = 1 + (z * z) / n;
  const center = (p + (z * z) / (2 * n)) / denom;
  const half = (z * Math.sqrt((p * (1 - p) + (z * z) / (4 * n)) / n)) / denom;
  return [
    Number((Math.max(0, center - half) * 100).toFixed(1)),
    Number((Math.min(1, center + half) * 100).toFixed(1)),
  ];
}

// Approximate two-sided normal CDF via Abramowitz-Stegun erf approximation
function normalCdf(x: number): number {
  const sign = x < 0 ? -1 : 1;
  const absX = Math.abs(x) / Math.sqrt(2);
  const t = 1 / (1 + 0.3275911 * absX);
  const y =
    1 -
    (((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t +
      0.254829592) *
      t) *
      Math.exp(-absX * absX);
  return 0.5 * (1 + sign * y);
}

function twoProportionPValue(k1: number, n1: number, k2: number, n2: number): number | null {
  if (n1 <= 0 || n2 <= 0) return null;
  const pPool = (k1 + k2) / (n1 + n2);
  if (pPool === 0 || pPool === 1) return 1;
  const se = Math.sqrt(pPool * (1 - pPool) * (1 / n1 + 1 / n2));
  if (se === 0) return 1;
  const z = Math.abs(k1 / n1 - k2 / n2) / se;
  const p = 2 * (1 - normalCdf(z));
  return Number(Math.max(0, Math.min(1, p)).toFixed(4));
}

function isCandidateShortlisted(cand: Candidate, cutoffScore: number): boolean {
  if (cand.recruiter_decision === 'reject' || cand.stage === 'Rejected') return false;
  if (cand.recruiter_decision === 'advance') return true;
  if (cand.stage && ['Technical', 'Interview', 'Offered'].includes(cand.stage)) return true;
  return cand.overall_score >= cutoffScore;
}

export function analyzePilotSelectionRates(
  candidates: Candidate[],
  cutoffScore: number = 75,
  customerPilotConsentConfirmed: boolean = false
): PilotSelectionRateReport {
  const blockingReasons: string[] = [];

  if (!customerPilotConsentConfirmed) {
    blockingReasons.push(
      'Customer pilot fairness analytics consent has not been granted/confirmed yet.'
    );
  }

  const consented = candidates.filter(
    (c) =>
      c.consent_status === 'granted' &&
      c.pilot_fairness_consent === true &&
      typeof c.pilot_demographic_group === 'string' &&
      c.pilot_demographic_group.trim().length > 0
  );

  const grouped = new Map<string, Candidate[]>();
  for (const cand of consented) {
    const group = cand.pilot_demographic_group!.trim();
    const arr = grouped.get(group) || [];
    arr.push(cand);
    grouped.set(group, arr);
  }

  const rawGroups = Array.from(grouped.entries()).map(([group, members]) => {
    const shortlistedCount = members.filter((m) => isCandidateShortlisted(m, cutoffScore)).length;
    const totalConsented = members.length;
    const rate = totalConsented > 0 ? shortlistedCount / totalConsented : 0;
    const [ciLow, ciHigh] = wilsonCI(shortlistedCount, totalConsented);
    return {
      group,
      totalConsented,
      shortlistedCount,
      selectionRate: rate,
      selectionRatePercent: Number((rate * 100).toFixed(1)),
      ci95LowPercent: ciLow,
      ci95HighPercent: ciHigh,
    };
  });

  const qualifyingGroups = rawGroups.filter((g) => g.totalConsented >= PILOT_MIN_GROUP_SAMPLE);

  if (consented.length < PILOT_MIN_TOTAL_SAMPLE) {
    blockingReasons.push(
      `Need at least ${PILOT_MIN_TOTAL_SAMPLE} consented pilot candidates with demographic group tags (currently ${consented.length}).`
    );
  }
  if (qualifyingGroups.length < 2) {
    blockingReasons.push(
      `Need at least 2 distinct consented groups with n >= ${PILOT_MIN_GROUP_SAMPLE} each (currently ${qualifyingGroups.length} qualifying group${qualifyingGroups.length === 1 ? '' : 's'}).`
    );
  }

  const sortedQualifying = [...qualifyingGroups].sort((a, b) => b.selectionRate - a.selectionRate);
  const refGroup = sortedQualifying[0] || null;
  if (refGroup && refGroup.selectionRate === 0) {
    blockingReasons.push(
      'Reference group shortlist rate is 0%; cannot compute a valid Disparate Impact ratio.'
    );
  }

  const canEvaluate =
    customerPilotConsentConfirmed &&
    consented.length >= PILOT_MIN_TOTAL_SAMPLE &&
    qualifyingGroups.length >= 2 &&
    refGroup !== null &&
    refGroup.selectionRate > 0;

  const groupsWithComparison: PilotGroupSelectionMetric[] = rawGroups
    .sort((a, b) => b.totalConsented - a.totalConsented)
    .map((g) => {
      const isRef = Boolean(canEvaluate && refGroup && g.group === refGroup.group);
      const impactRatio =
        canEvaluate && refGroup && g.totalConsented >= PILOT_MIN_GROUP_SAMPLE
          ? Number((g.selectionRate / refGroup.selectionRate).toFixed(3))
          : null;
      const pValue =
        canEvaluate && refGroup && !isRef && g.totalConsented >= PILOT_MIN_GROUP_SAMPLE
          ? twoProportionPValue(
              g.shortlistedCount,
              g.totalConsented,
              refGroup.shortlistedCount,
              refGroup.totalConsented
            )
          : null;

      return {
        ...g,
        impactRatioVsReference: impactRatio,
        pValueVsReference: pValue,
        isReferenceGroup: isRef,
      };
    });

  if (!canEvaluate) {
    return {
      evaluatedAt: new Date().toISOString(),
      status: 'insufficient_data',
      canClaimFairness: false,
      customerPilotConsentConfirmed,
      totalWorkspaceCandidates: candidates.length,
      consentedWithGroupCount: consented.length,
      qualifyingGroupsCount: qualifyingGroups.length,
      minGroupSampleRequired: PILOT_MIN_GROUP_SAMPLE,
      minTotalSampleRequired: PILOT_MIN_TOTAL_SAMPLE,
      blockingReasons,
      disparateImpactRatio: null,
      demographicParityDiff: null,
      referenceGroup: null,
      groups: groupsWithComparison,
      verdictSummary:
        'Insufficient consented pilot data — fairness or adverse-impact parity CANNOT be claimed yet.',
    };
  }

  const minQualifyingRate = Math.min(...sortedQualifying.map((g) => g.selectionRate));
  const maxQualifyingRate = refGroup!.selectionRate;
  const diRatio = Number((minQualifyingRate / maxQualifyingRate).toFixed(3));
  const dpd = Number((maxQualifyingRate - minQualifyingRate).toFixed(3));
  const failsFourFifths = diRatio < 0.8;

  return {
    evaluatedAt: new Date().toISOString(),
    status: failsFourFifths ? 'adverse_impact_detected' : 'eeoc_threshold_met',
    canClaimFairness: true,
    customerPilotConsentConfirmed,
    totalWorkspaceCandidates: candidates.length,
    consentedWithGroupCount: consented.length,
    qualifyingGroupsCount: qualifyingGroups.length,
    minGroupSampleRequired: PILOT_MIN_GROUP_SAMPLE,
    minTotalSampleRequired: PILOT_MIN_TOTAL_SAMPLE,
    blockingReasons: [],
    disparateImpactRatio: diRatio,
    demographicParityDiff: dpd,
    referenceGroup: refGroup!.group,
    groups: groupsWithComparison,
    verdictSummary: failsFourFifths
      ? `EEOC 4/5ths threshold violated (Disparate Impact Ratio ${diRatio} < 0.80 across ${consented.length} consented pilot candidates).`
      : `Consented pilot cohort (N=${consented.length}) currently meets EEOC 4/5ths threshold (Disparate Impact Ratio ${diRatio} >= 0.80, Parity Diff ${(dpd * 100).toFixed(1)}%). Continue monitoring as sample size grows.`,
  };
}
