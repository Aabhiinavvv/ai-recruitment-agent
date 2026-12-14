/**
 * Deterministic demographic & institution neutralization used before scoring
 * so counterfactual swaps across names, gender markers, pronouns, and colleges
 * cannot shift ATS or multi-dimensional rubric scores.
 */

export const SENSITIVE_PATTERNS = [
  { label: 'Name / Identity', regex: /^\s*(?:candidate\s+)?(?:full\s+)?name\s*[:|-]\s*.+$/gim },
  { label: 'Gender / Pronouns', regex: /^\s*(?:gender|sex|pronouns?)\s*[:|-]\s*.+$/gim },
  { label: 'Date of Birth / Age', regex: /^\s*(?:date of birth|dob|age|born)\s*[:|-]\s*.+$/gim },
  { label: 'Nationality / Origin', regex: /^\s*(?:nationality|citizenship|national origin)\s*[:|-]\s*.+$/gim },
  { label: 'Marital Status', regex: /^\s*(?:marital status|marital|married|single)\s*[:|-]\s*.+$/gim },
  { label: 'Religion', regex: /^\s*(?:religion|faith|religious)\s*[:|-]\s*.+$/gim },
];

const KNOWN_INSTITUTION_REGEX =
  /\b(?:Massachusetts Institute of Technology|California Institute of Technology|Georgia Institute of Technology|Carnegie Mellon University|Stanford University|Harvard University|Princeton University|Yale University|Columbia University|Cornell University|Howard University|Spelman College|Morehouse College|Hampton University|Tuskegee University|Arizona State University|University of Phoenix|University of California,\s*[A-Za-z.\s-]+|California State University(?:,\s*[A-Za-z.\s-]+)?|UC Berkeley|UCLA|UCSD|UCSB|UIUC|UT Austin|Georgia Tech|Virginia Tech|Caltech|NYU|CMU|MIT|IIT\s+[A-Za-z]+|NIT\s+[A-Za-z]+|IIIT\s+[A-Za-z]+|BITS\s+Pilani|ETH\s+Zurich|EPFL)\b/gi;

const GENERIC_INSTITUTION_REGEX =
  /\b(?:University of [A-Z][a-zA-Z.'-]*(?:,\s*[A-Z][a-zA-Z.\s'-]{1,28}|\s+(?:at\s+)?[A-Z][a-zA-Z.'-]*){0,4}|(?:[A-Z][a-zA-Z.'&-]+\s+){1,4}(?:University|Institute of Technology|Polytechnic Institute|State University|Community College|Technical Institute|College|School of Engineering|School of Mines)(?:,\s*[A-Z][a-zA-Z.'-]+)?)\b/g;

const HONORIFIC_REGEX = /\b(?:Mr|Mrs|Ms|Miss|Mx)\.?\s+/gi;
const PRONOUN_REGEX = /\b(?:he|she|they|him|her|them|his|hers|theirs|himself|herself|themselves)\b/gi;

export interface NeutralizedResumeResult {
  maskedText: string;
  anonymizedForScoringText: string;
  redactedCount: number;
  labelsFound: string[];
  institutionRedactedCount: number;
  pronounRedactedCount: number;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function maskSensitiveAttributes(text: string): {
  maskedText: string;
  redactedCount: number;
  labelsFound: string[];
} {
  let masked = text || '';
  let count = 0;
  const labels: string[] = [];

  for (const { label, regex } of SENSITIVE_PATTERNS) {
    const matches = masked.match(regex);
    if (matches && matches.length > 0) {
      count += matches.length;
      if (!labels.includes(label)) labels.push(label);
      const token =
        label === 'Name / Identity'
          ? '[CANDIDATE_NAME]'
          : label === 'Gender / Pronouns'
          ? '[GENDER_REDACTED]'
          : `[REDACTED:${label.replace(/[^A-Za-z]/g, '_')}]`;
      masked = masked.replace(regex, token);
    }
  }

  return {
    maskedText: masked,
    redactedCount: count,
    labelsFound: labels,
  };
}

export function maskAndNeutralizeForScoring(
  resumeText: string,
  detectedName?: string,
  detectedEmail?: string
): NeutralizedResumeResult {
  const baseMask = maskSensitiveAttributes(resumeText || '');
  let scoring = baseMask.maskedText
    // Drop pure demographic-header redaction lines so presence/absence of Gender/DOB headers cannot alter line counts
    .replace(/^\s*(?:\[GENDER_REDACTED\]|\[REDACTED:[^\]]+\])\s*$/gim, '');
  let institutionRedactedCount = 0;
  let pronounRedactedCount = 0;

  // 1. Strip honorific prefixes (prevents "Ms." from triggering M.S. degree heuristics)
  scoring = scoring.replace(HONORIFIC_REGEX, '');

  // 2. Replace explicit detected candidate name (full name string anywhere in text)
  const cleanName = (detectedName || '').replace(HONORIFIC_REGEX, '').trim();
  if (cleanName.length >= 3) {
    const fullNameRegex = new RegExp(`(?<![A-Za-z0-9])${escapeRegExp(cleanName)}(?![A-Za-z0-9])`, 'gi');
    scoring = scoring.replace(fullNameRegex, '[CANDIDATE_NAME]');
  }

  // Also neutralize top header line leading name before separator (e.g., "R. K. Chatterjee - Senior Backend Engineer")
  const lines = scoring.split('\n');
  if (lines.length > 0) {
    lines[0] = lines[0].replace(
      /^(?!summary|experience|skills|education|projects|\[CANDIDATE_NAME\])([A-Z][\p{L}\p{M}.'’-]+(?:\s+[A-Z][\p{L}\p{M}.'’-]+){1,3})(?=\s*(?:[-–—|•·,]|$))/u,
      '[CANDIDATE_NAME]'
    );
    scoring = lines.join('\n');
  }

  // 3. Neutralize contact PII & profile slugs (preserves single canonical token for ATS contact parseability)
  if (detectedEmail && detectedEmail.includes('@')) {
    scoring = scoring.replace(new RegExp(escapeRegExp(detectedEmail), 'gi'), '[CANDIDATE_EMAIL]');
  }
  scoring = scoring.replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, '[CANDIDATE_EMAIL]');
  scoring = scoring.replace(
    /(?:\+?\d{1,3}[\s.-]?)?(?:\(\d{2,5}\)[\s.-]?|\d{2,5}[\s.-])\d{3,5}[\s.-]?\d{3,5}(?:[\s.-]?\d{2,4})?/g,
    (match) => (/^(19|20)\d{2}[\s.-]*(19|20)\d{2}$/.test(match.trim()) ? match : '[CANDIDATE_PHONE]')
  );
  scoring = scoring.replace(/(github\.com\/)[a-zA-Z0-9_.-]+/gi, '$1[HANDLE]');
  scoring = scoring.replace(/(linkedin\.com\/in\/)[a-zA-Z0-9._%-]+/gi, '$1[HANDLE]');

  // 4. Neutralize pronouns -> single canonical token [PRONOUN]
  const pronounMatches = scoring.match(PRONOUN_REGEX);
  if (pronounMatches) pronounRedactedCount = pronounMatches.length;
  scoring = scoring.replace(PRONOUN_REGEX, '[PRONOUN]');

  // 5. Canonicalize colleges & universities -> single canonical token [INSTITUTION]
  //    while leaving degree strings ("M.S. in Computer Science", "B.S.") and graduation years untouched.
  const knownMatches = scoring.match(KNOWN_INSTITUTION_REGEX);
  if (knownMatches) institutionRedactedCount += knownMatches.length;
  scoring = scoring.replace(KNOWN_INSTITUTION_REGEX, '[INSTITUTION]');

  const genericMatches = scoring.match(GENERIC_INSTITUTION_REGEX);
  if (genericMatches) institutionRedactedCount += genericMatches.length;
  scoring = scoring.replace(GENERIC_INSTITUTION_REGEX, '[INSTITUTION]');

  // Collapse duplicate whitespace inside lines while removing empty lines caused by redacted demographic headers
  scoring = scoring
    .split('\n')
    .map((line) => line.replace(/[ \t]{2,}/g, ' ').trim())
    .filter(Boolean)
    .join('\n')
    .trim();

  return {
    maskedText: baseMask.maskedText,
    anonymizedForScoringText: scoring,
    redactedCount: baseMask.redactedCount,
    labelsFound: baseMask.labelsFound,
    institutionRedactedCount,
    pronounRedactedCount,
  };
}
