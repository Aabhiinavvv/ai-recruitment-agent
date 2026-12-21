import type { HiringStage } from '../types';

export type AppPageId = 'workflow' | 'interview' | 'architecture' | 'company';

export interface AppRouteMeta {
  id: AppPageId;
  path: string;
  navLabel: string;
  breadcrumb: string;
  title: string;
  pageTitle: string;
  description: string;
}

export const APP_ROUTES: Record<AppPageId, AppRouteMeta> = {
  workflow: {
    id: 'workflow',
    path: '/pipeline',
    navLabel: 'Pipeline',
    breadcrumb: 'Pipeline',
    title: 'Requisition Pipeline · TalentFlow ATS',
    pageTitle: 'Requisition Pipeline',
    description:
      'Triage applicants across Screening, Technical, Interview, and Offer stages with automated blueprint triggers.',
  },
  interview: {
    id: 'interview',
    path: '/assessments',
    navLabel: 'Assessments',
    breadcrumb: 'Assessments',
    title: 'AI Assessments · TalentFlow ATS',
    pageTitle: 'AI Assessments & Coding Arena',
    description:
      'Conduct adaptive speech interviews, run Node VM coding challenges with custom hidden tests, and evaluate system design.',
  },
  architecture: {
    id: 'architecture',
    path: '/agents',
    navLabel: 'Agents',
    breadcrumb: 'Agents',
    title: 'Agent Orchestra · TalentFlow ATS',
    pageTitle: 'Agent Orchestra & Telemetry',
    description:
      'Monitor live diagnostics across all 10 specialized hiring agents, inspect response caches, and run autonomous workflows.',
  },
  company: {
    id: 'company',
    path: '/team',
    navLabel: 'Team',
    breadcrumb: 'Team',
    title: 'Team & Governance · TalentFlow ATS',
    pageTitle: 'Team, Roles & Governance',
    description:
      'Manage company team invitations, RBAC role assignments, plan quotas, Firestore backups, and audit logs.',
  },
};

export function resolvePageFromPathname(pathname: string): AppPageId {
  const clean = pathname.toLowerCase().replace(/\/+$/, '') || '/';
  if (clean === '/assessments' || clean === '/assessment' || clean === '/interview') {
    return 'interview';
  }
  if (clean === '/agents' || clean === '/agent' || clean === '/architecture') {
    return 'architecture';
  }
  if (clean === '/team' || clean === '/company' || clean === '/settings') {
    return 'company';
  }
  return 'workflow';
}

export function resolveStageFromSearch(search: string): HiringStage | 'all' {
  try {
    const params = new URLSearchParams(search);
    const stage = params.get('stage');
    if (
      stage === 'Screening' ||
      stage === 'Technical' ||
      stage === 'Interview' ||
      stage === 'Offered' ||
      stage === 'Rejected'
    ) {
      return stage;
    }
  } catch {
    // ignore malformed query strings
  }
  return 'all';
}

export function buildAppRouteUrl(pageId: AppPageId, stageFilter?: HiringStage | 'all'): string {
  const basePath = APP_ROUTES[pageId].path;
  if (pageId === 'workflow' && stageFilter && stageFilter !== 'all') {
    return `${basePath}?stage=${encodeURIComponent(stageFilter)}`;
  }
  return basePath;
}
