import type { Candidate, HiringStage } from '../types';

export interface StageBlueprintDefinition {
  stage: HiringStage;
  atsLabel: string;
  shortLabel: string;
  description: string;
  slaDays: number;
  accentHex: string;
  topBarClass: string;
  textAccentClass: string;
  surfaceTintClass: string;
  borderAccentClass: string;
  agentName: string;
  agentPlaybookSummary: string;
  playbookSteps: string[];
  defaultAutoEnabled: boolean;
}

export interface StageBlueprintConfig {
  autoExecuteOnTransition: Record<HiringStage, boolean>;
  autoMintGuestOnTechnical: boolean;
  autoDraftOutreachOnMove: boolean;
}

const BLUEPRINT_STORAGE_KEY = 'talentflow_stage_blueprint_v1';

export const HIRING_STAGE_BLUEPRINTS: StageBlueprintDefinition[] = [
  {
    stage: 'Screening',
    atsLabel: 'Applied & Screening',
    shortLabel: 'Screening',
    description: 'Blind counterfactual scoring, ATS parseability, and skill extraction',
    slaDays: 2,
    accentHex: '#2563EB',
    topBarClass: 'bg-blue-600',
    textAccentClass: 'text-blue-700',
    surfaceTintClass: 'bg-blue-50/70',
    borderAccentClass: 'border-blue-200',
    agentName: 'Resume & Fairness Agent',
    agentPlaybookSummary: 'Auto-scores anonymized profile on 6 dimensions + flags missing role skills.',
    playbookSteps: [
      'Counterfactual PII-neutralized rubric scoring',
      'ATS structure & keyword alignment audit',
      'Career trajectory & gap detection',
    ],
    defaultAutoEnabled: true,
  },
  {
    stage: 'Technical',
    atsLabel: 'Technical Assessment',
    shortLabel: 'Technical',
    description: 'Adaptive coding challenge & 48h locked candidate portal',
    slaDays: 4,
    accentHex: '#0D7A5F',
    topBarClass: 'bg-[#0D7A5F]',
    textAccentClass: 'text-[#0D7A5F]',
    surfaceTintClass: 'bg-emerald-50/70',
    borderAccentClass: 'border-emerald-200',
    agentName: 'Coding & Portal Agent',
    agentPlaybookSummary: 'Tailors coding task to candidate stack, mints portal invite, queues outreach.',
    playbookSteps: [
      'Stack-adaptive coding challenge synthesis',
      'Mint 48h locked AI Guest Assessment link',
      'Prepare technical round invitation draft',
    ],
    defaultAutoEnabled: true,
  },
  {
    stage: 'Interview',
    atsLabel: 'Panel Interview',
    shortLabel: 'Interview',
    description: 'Structured panel scorecards, live Q&A, and consensus debrief',
    slaDays: 5,
    accentHex: '#D97706',
    topBarClass: 'bg-amber-600',
    textAccentClass: 'text-amber-700',
    surfaceTintClass: 'bg-amber-50/70',
    borderAccentClass: 'border-amber-200',
    agentName: 'Panel & Consensus Agent',
    agentPlaybookSummary: 'Generates probe questions for missing skills & stages structured scorecard.',
    playbookSteps: [
      'Targeted probe question pack from skill gaps',
      'Structured hiring committee rubric prep',
      'Interview scheduling & calendar follow-up',
    ],
    defaultAutoEnabled: true,
  },
  {
    stage: 'Offered',
    atsLabel: 'Offer & Hired',
    shortLabel: 'Offer / Hired',
    description: 'Verification checks, formal offer packet, and onboarding readiness',
    slaDays: 3,
    accentHex: '#059669',
    topBarClass: 'bg-emerald-600',
    textAccentClass: 'text-emerald-700',
    surfaceTintClass: 'bg-emerald-50/80',
    borderAccentClass: 'border-emerald-200',
    agentName: 'Offer & Preboarding Agent',
    agentPlaybookSummary: 'Marks offer readiness checks & drafts formal compensation/offer outreach.',
    playbookSteps: [
      'Advance verification & reference checklist',
      'Draft warm formal offer outreach email',
      'Tag candidate ready for onboarding handoff',
    ],
    defaultAutoEnabled: true,
  },
  {
    stage: 'Rejected',
    atsLabel: 'Archived / Pool',
    shortLabel: 'Archived',
    description: 'Constructive feedback draft & consent-scoped talent community',
    slaDays: 1,
    accentHex: '#64748B',
    topBarClass: 'bg-slate-500',
    textAccentClass: 'text-slate-600',
    surfaceTintClass: 'bg-slate-100/70',
    borderAccentClass: 'border-slate-200',
    agentName: 'Feedback & Retention Agent',
    agentPlaybookSummary: 'Drafts respectful reason-coded closure note & preserves talent pool flag.',
    playbookSteps: [
      'Generate constructive feedback email draft',
      'Record explicit stage exit disposition',
    ],
    defaultAutoEnabled: false,
  },
];

export const STAGE_BLUEPRINT_MAP: Record<HiringStage, StageBlueprintDefinition> =
  HIRING_STAGE_BLUEPRINTS.reduce(
    (acc, item) => {
      acc[item.stage] = item;
      return acc;
    },
    {} as Record<HiringStage, StageBlueprintDefinition>
  );

export const ACTIVE_STAGE_PROGRESSION: HiringStage[] = [
  'Screening',
  'Technical',
  'Interview',
  'Offered',
];

export const DEFAULT_STAGE_BLUEPRINT_CONFIG: StageBlueprintConfig = {
  autoExecuteOnTransition: {
    Screening: true,
    Technical: true,
    Interview: true,
    Offered: true,
    Rejected: false,
  },
  autoMintGuestOnTechnical: true,
  autoDraftOutreachOnMove: true,
};

export function loadStageBlueprintConfig(): StageBlueprintConfig {
  if (typeof window === 'undefined') return DEFAULT_STAGE_BLUEPRINT_CONFIG;
  try {
    const raw = window.localStorage.getItem(BLUEPRINT_STORAGE_KEY);
    if (!raw) return DEFAULT_STAGE_BLUEPRINT_CONFIG;
    const parsed = JSON.parse(raw) as Partial<StageBlueprintConfig>;
    return {
      autoExecuteOnTransition: {
        ...DEFAULT_STAGE_BLUEPRINT_CONFIG.autoExecuteOnTransition,
        ...(parsed.autoExecuteOnTransition || {}),
      },
      autoMintGuestOnTechnical:
        typeof parsed.autoMintGuestOnTechnical === 'boolean'
          ? parsed.autoMintGuestOnTechnical
          : DEFAULT_STAGE_BLUEPRINT_CONFIG.autoMintGuestOnTechnical,
      autoDraftOutreachOnMove:
        typeof parsed.autoDraftOutreachOnMove === 'boolean'
          ? parsed.autoDraftOutreachOnMove
          : DEFAULT_STAGE_BLUEPRINT_CONFIG.autoDraftOutreachOnMove,
    };
  } catch {
    return DEFAULT_STAGE_BLUEPRINT_CONFIG;
  }
}

export function saveStageBlueprintConfig(config: StageBlueprintConfig): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(BLUEPRINT_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // ignore quota errors
  }
}

export function getNextProgressionStage(current: HiringStage): HiringStage | null {
  const idx = ACTIVE_STAGE_PROGRESSION.indexOf(current);
  if (idx >= 0 && idx < ACTIVE_STAGE_PROGRESSION.length - 1) {
    return ACTIVE_STAGE_PROGRESSION[idx + 1];
  }
  return null;
}

export function getPreviousProgressionStage(current: HiringStage): HiringStage | null {
  if (current === 'Rejected') return 'Screening';
  const idx = ACTIVE_STAGE_PROGRESSION.indexOf(current);
  if (idx > 0) {
    return ACTIVE_STAGE_PROGRESSION[idx - 1];
  }
  return null;
}

export function getStageSlaMetrics(
  candidate: Candidate,
  stage: HiringStage
): { daysInStage: number; slaDays: number; isOverdue: boolean; label: string } {
  const blueprint = STAGE_BLUEPRINT_MAP[stage] || STAGE_BLUEPRINT_MAP.Screening;
  const enteredIso = candidate.stage_entered_at || candidate.consent_granted_at;
  let daysInStage = 0;

  if (enteredIso) {
    const parsed = Date.parse(enteredIso);
    if (Number.isFinite(parsed)) {
      daysInStage = Math.max(0, Math.floor((Date.now() - parsed) / (1000 * 60 * 60 * 24)));
    }
  } else if (candidate.processed_at) {
    const parsed = Date.parse(candidate.processed_at);
    if (Number.isFinite(parsed)) {
      daysInStage = Math.max(0, Math.floor((Date.now() - parsed) / (1000 * 60 * 60 * 24)));
    }
  }

  const isOverdue = stage !== 'Offered' && stage !== 'Rejected' && daysInStage > blueprint.slaDays;
  const label = daysInStage === 0 ? '<1d in stage' : `${daysInStage}d in stage`;

  return {
    daysInStage,
    slaDays: blueprint.slaDays,
    isOverdue,
    label,
  };
}
