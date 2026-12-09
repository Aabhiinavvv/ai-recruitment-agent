import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import { handleFirestoreError, OperationType } from '../lib/firestoreError';
import {
  COMPANY_PLAN_CATALOG,
  type CompanyBillingCycle,
  type CompanyBillingSubscription,
  type CompanyInvoice,
  type CompanyInvoiceStatus,
  type CompanyPlanTier,
  type CompanySubscriptionStatus,
  type CompanyUsagePeriod,
  getCurrentUsagePeriodKey,
  getDefaultBillingPeriodWindow,
  type QuotaCheckResult,
  type QuotaResourceKey,
} from '../types/company';

const LOCAL_BILLING_STORAGE_KEY = 'talentflow_local_billing_v1';

function sanitizeId(raw: string, fallback = 'id'): string {
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '');
  return (cleaned || fallback).slice(0, 64);
}

function clampStr(val: string | undefined | null, maxLen: number, fallback = ''): string {
  const s = (val ?? fallback).trim();
  return s.slice(0, maxLen);
}

function timestampToIso(val: unknown): string | undefined {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'string') return val;
  return undefined;
}

export function buildDefaultSubscription(
  companyId: string,
  billingEmail: string,
  updatedByUid = 'system'
): CompanyBillingSubscription {
  const starter = COMPANY_PLAN_CATALOG.starter;
  const period = getDefaultBillingPeriodWindow('monthly');
  return {
    companyId: sanitizeId(companyId, 'local-preview'),
    planTier: 'starter',
    billingCycle: 'monthly',
    subscriptionStatus: 'active',
    billingEmail: clampStr(billingEmail || 'billing@company.com', 160, 'billing@company.com'),
    paymentMethodLabel: 'No card required on Starter',
    taxIdOrPoNumber: '',
    seatLimit: starter.seatLimit,
    candidateLimit: starter.candidateLimit,
    monthlyScreeningsLimit: starter.monthlyScreeningsLimit,
    monthlyInterviewsLimit: starter.monthlyInterviewsLimit,
    publicLinksLimit: starter.publicLinksLimit,
    monthlyPriceUsd: starter.monthlyPriceUsd,
    currentPeriodStart: period.currentPeriodStart,
    currentPeriodEnd: period.currentPeriodEnd,
    updatedByUid: sanitizeId(updatedByUid, 'system'),
  };
}

export function buildEmptyUsagePeriod(
  companyId: string,
  periodKey: string = getCurrentUsagePeriodKey(),
  updatedByUid = 'system'
): CompanyUsagePeriod {
  return {
    periodKey,
    companyId: sanitizeId(companyId, 'local-preview'),
    resumesScreened: 0,
    bulkBatchesRun: 0,
    aiInterviewsConducted: 0,
    publicApplicationsReceived: 0,
    emailsDispatched: 0,
    lastActivityAt: new Date().toISOString(),
    updatedByUid: sanitizeId(updatedByUid, 'system'),
  };
}

function getLocalPreviewBillingState(): {
  subscription: CompanyBillingSubscription;
  usagePeriod: CompanyUsagePeriod;
  invoices: CompanyInvoice[];
} {
  if (typeof window === 'undefined') {
    return {
      subscription: buildDefaultSubscription('local-preview', 'billing@anthropic-tech.demo'),
      usagePeriod: buildEmptyUsagePeriod('local-preview'),
      invoices: [],
    };
  }
  const periodKey = getCurrentUsagePeriodKey();
  try {
    const raw = window.localStorage.getItem(LOCAL_BILLING_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as {
        subscription?: CompanyBillingSubscription;
        usagePeriod?: CompanyUsagePeriod;
        invoices?: CompanyInvoice[];
      };
      const sub = parsed.subscription || buildDefaultSubscription('local-preview', 'billing@anthropic-tech.demo');
      const usage =
        parsed.usagePeriod && parsed.usagePeriod.periodKey === periodKey
          ? parsed.usagePeriod
          : buildEmptyUsagePeriod('local-preview', periodKey);
      return {
        subscription: sub,
        usagePeriod: usage,
        invoices: Array.isArray(parsed.invoices) ? parsed.invoices : [],
      };
    }
  } catch {
    // fall back to fresh default
  }
  return {
    subscription: buildDefaultSubscription('local-preview', 'billing@anthropic-tech.demo'),
    usagePeriod: buildEmptyUsagePeriod('local-preview', periodKey),
    invoices: [],
  };
}

function saveLocalPreviewBillingState(next: {
  subscription: CompanyBillingSubscription;
  usagePeriod: CompanyUsagePeriod;
  invoices: CompanyInvoice[];
}) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LOCAL_BILLING_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // non-fatal storage error
  }
}

export async function loadCompanyBillingSubscription(
  companyId: string | null,
  fallbackBillingEmail: string
): Promise<CompanyBillingSubscription> {
  if (!companyId) {
    return getLocalPreviewBillingState().subscription;
  }

  const path = `companies/${companyId}/billing/subscription`;
  try {
    const snap = await getDoc(doc(db, 'companies', companyId, 'billing', 'subscription'));
    if (!snap.exists()) {
      return buildDefaultSubscription(companyId, fallbackBillingEmail);
    }
    const d = snap.data();
    const tier = (['starter', 'growth', 'enterprise'].includes(d.planTier)
      ? d.planTier
      : 'starter') as CompanyPlanTier;
    const planDef = COMPANY_PLAN_CATALOG[tier];
    return {
      companyId: d.companyId || companyId,
      planTier: tier,
      billingCycle: d.billingCycle === 'annual' ? 'annual' : 'monthly',
      subscriptionStatus: (['active', 'trialing', 'past_due', 'canceled'].includes(d.subscriptionStatus)
        ? d.subscriptionStatus
        : 'active') as CompanySubscriptionStatus,
      billingEmail: d.billingEmail || fallbackBillingEmail,
      paymentMethodLabel: d.paymentMethodLabel || (tier === 'starter' ? 'No card required on Starter' : 'Corporate Card on file'),
      taxIdOrPoNumber: d.taxIdOrPoNumber || '',
      seatLimit: typeof d.seatLimit === 'number' ? d.seatLimit : planDef.seatLimit,
      candidateLimit: typeof d.candidateLimit === 'number' ? d.candidateLimit : planDef.candidateLimit,
      monthlyScreeningsLimit:
        typeof d.monthlyScreeningsLimit === 'number'
          ? d.monthlyScreeningsLimit
          : planDef.monthlyScreeningsLimit,
      monthlyInterviewsLimit:
        typeof d.monthlyInterviewsLimit === 'number'
          ? d.monthlyInterviewsLimit
          : planDef.monthlyInterviewsLimit,
      publicLinksLimit:
        typeof d.publicLinksLimit === 'number' ? d.publicLinksLimit : planDef.publicLinksLimit,
      monthlyPriceUsd:
        typeof d.monthlyPriceUsd === 'number' ? d.monthlyPriceUsd : planDef.monthlyPriceUsd,
      currentPeriodStart:
        d.currentPeriodStart || getDefaultBillingPeriodWindow('monthly').currentPeriodStart,
      currentPeriodEnd:
        d.currentPeriodEnd || getDefaultBillingPeriodWindow('monthly').currentPeriodEnd,
      updatedByUid: d.updatedByUid || 'system',
      createdAt: timestampToIso(d.createdAt),
      updatedAt: timestampToIso(d.updatedAt),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function saveCompanyBillingSubscription(params: {
  companyId: string | null;
  actorUid: string;
  planTier: CompanyPlanTier;
  billingCycle: CompanyBillingCycle;
  billingEmail: string;
  paymentMethodLabel?: string;
  taxIdOrPoNumber?: string;
  subscriptionStatus?: CompanySubscriptionStatus;
  issueInvoiceOnPaidChange?: boolean;
}): Promise<{
  subscription: CompanyBillingSubscription;
  createdInvoice: CompanyInvoice | null;
}> {
  const planDef = COMPANY_PLAN_CATALOG[params.planTier];
  const effectiveMonthlyPrice =
    params.billingCycle === 'annual' ? planDef.annualMonthlyEquivalentUsd : planDef.monthlyPriceUsd;
  const periodWindow = getDefaultBillingPeriodWindow(params.billingCycle);

  const cleanBillingEmail = clampStr(params.billingEmail, 160, 'billing@company.com');
  const cleanPaymentLabel = clampStr(
    params.paymentMethodLabel ??
      (params.planTier === 'starter' ? 'No card required on Starter' : 'Corporate Visa •••• 4242'),
    80
  );
  const cleanTaxId = clampStr(params.taxIdOrPoNumber, 80);
  const safeStatus: CompanySubscriptionStatus = params.subscriptionStatus || 'active';

  if (!params.companyId) {
    const local = getLocalPreviewBillingState();
    const prevPlan = local.subscription.planTier;
    const prevCycle = local.subscription.billingCycle;
    const nextSub: CompanyBillingSubscription = {
      companyId: 'local-preview',
      planTier: params.planTier,
      billingCycle: params.billingCycle,
      subscriptionStatus: safeStatus,
      billingEmail: cleanBillingEmail,
      paymentMethodLabel: cleanPaymentLabel,
      taxIdOrPoNumber: cleanTaxId,
      seatLimit: planDef.seatLimit,
      candidateLimit: planDef.candidateLimit,
      monthlyScreeningsLimit: planDef.monthlyScreeningsLimit,
      monthlyInterviewsLimit: planDef.monthlyInterviewsLimit,
      publicLinksLimit: planDef.publicLinksLimit,
      monthlyPriceUsd: effectiveMonthlyPrice,
      currentPeriodStart: periodWindow.currentPeriodStart,
      currentPeriodEnd: periodWindow.currentPeriodEnd,
      updatedByUid: 'local-preview',
      updatedAt: new Date().toISOString(),
    };

    let createdInvoice: CompanyInvoice | null = null;
    if (
      params.issueInvoiceOnPaidChange !== false &&
      effectiveMonthlyPrice > 0 &&
      (prevPlan !== params.planTier || prevCycle !== params.billingCycle || local.invoices.length === 0)
    ) {
      const amount = params.billingCycle === 'annual' ? effectiveMonthlyPrice * 12 : effectiveMonthlyPrice;
      const invoiceId = sanitizeId(`inv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);
      createdInvoice = {
        invoiceId,
        companyId: 'local-preview',
        invoiceNumber: `INV-${getCurrentUsagePeriodKey().replace('-', '')}-${String(local.invoices.length + 1).padStart(3, '0')}`,
        periodLabel: `${periodWindow.currentPeriodStart} to ${periodWindow.currentPeriodEnd}`,
        planTier: params.planTier,
        billingCycle: params.billingCycle,
        amountUsd: amount,
        status: 'paid',
        description: `${planDef.name} Plan (${params.billingCycle === 'annual' ? 'Annual Prepay' : 'Monthly Subscription'})`,
        issuedAt: new Date().toISOString().slice(0, 10),
        createdByUid: 'local-preview',
      };
    }

    saveLocalPreviewBillingState({
      subscription: nextSub,
      usagePeriod: local.usagePeriod,
      invoices: createdInvoice ? [createdInvoice, ...local.invoices] : local.invoices,
    });
    return { subscription: nextSub, createdInvoice };
  }

  const companyId = sanitizeId(params.companyId, 'company');
  const actorUid = sanitizeId(params.actorUid, 'admin');
  const subPath = `companies/${companyId}/billing/subscription`;
  const subRef = doc(db, 'companies', companyId, 'billing', 'subscription');

  let prevPlan: CompanyPlanTier | null = null;
  let prevCycle: CompanyBillingCycle | null = null;
  let exists = false;

  try {
    const snap = await getDoc(subRef);
    if (snap.exists()) {
      exists = true;
      const d = snap.data();
      prevPlan = (d.planTier as CompanyPlanTier) || null;
      prevCycle = (d.billingCycle as CompanyBillingCycle) || null;
    }

    const payload = {
      companyId,
      planTier: params.planTier,
      billingCycle: params.billingCycle,
      subscriptionStatus: safeStatus,
      billingEmail: cleanBillingEmail,
      paymentMethodLabel: cleanPaymentLabel,
      taxIdOrPoNumber: cleanTaxId,
      seatLimit: planDef.seatLimit,
      candidateLimit: planDef.candidateLimit,
      monthlyScreeningsLimit: planDef.monthlyScreeningsLimit,
      monthlyInterviewsLimit: planDef.monthlyInterviewsLimit,
      publicLinksLimit: planDef.publicLinksLimit,
      monthlyPriceUsd: effectiveMonthlyPrice,
      currentPeriodStart: periodWindow.currentPeriodStart,
      currentPeriodEnd: periodWindow.currentPeriodEnd,
      updatedByUid: actorUid,
      updatedAt: serverTimestamp(),
    };

    if (!exists) {
      await setDoc(subRef, {
        ...payload,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(subRef, payload);
    }

    let createdInvoice: CompanyInvoice | null = null;
    if (
      params.issueInvoiceOnPaidChange !== false &&
      effectiveMonthlyPrice > 0 &&
      (prevPlan !== params.planTier || prevCycle !== params.billingCycle)
    ) {
      const amount = params.billingCycle === 'annual' ? effectiveMonthlyPrice * 12 : effectiveMonthlyPrice;
      const invoiceId = sanitizeId(`inv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);
      const invoiceNumber = `INV-${getCurrentUsagePeriodKey().replace('-', '')}-${String(Math.floor(100 + Math.random() * 900))}`;
      const invoicePath = `companies/${companyId}/invoices/${invoiceId}`;
      const invoiceObj: CompanyInvoice = {
        invoiceId,
        companyId,
        invoiceNumber,
        periodLabel: `${periodWindow.currentPeriodStart} to ${periodWindow.currentPeriodEnd}`,
        planTier: params.planTier,
        billingCycle: params.billingCycle,
        amountUsd: amount,
        status: 'paid',
        description: clampStr(
          `${planDef.name} Plan (${params.billingCycle === 'annual' ? 'Annual Prepay' : 'Monthly Subscription'})`,
          240
        ),
        issuedAt: new Date().toISOString().slice(0, 10),
        createdByUid: actorUid,
      };
      try {
        await setDoc(doc(db, 'companies', companyId, 'invoices', invoiceId), {
          ...invoiceObj,
          createdAt: serverTimestamp(),
        });
        createdInvoice = invoiceObj;
      } catch (invErr) {
        handleFirestoreError(invErr, OperationType.CREATE, invoicePath);
      }
    }

    const resultSub: CompanyBillingSubscription = {
      companyId,
      planTier: params.planTier,
      billingCycle: params.billingCycle,
      subscriptionStatus: safeStatus,
      billingEmail: cleanBillingEmail,
      paymentMethodLabel: cleanPaymentLabel,
      taxIdOrPoNumber: cleanTaxId,
      seatLimit: planDef.seatLimit,
      candidateLimit: planDef.candidateLimit,
      monthlyScreeningsLimit: planDef.monthlyScreeningsLimit,
      monthlyInterviewsLimit: planDef.monthlyInterviewsLimit,
      publicLinksLimit: planDef.publicLinksLimit,
      monthlyPriceUsd: effectiveMonthlyPrice,
      currentPeriodStart: periodWindow.currentPeriodStart,
      currentPeriodEnd: periodWindow.currentPeriodEnd,
      updatedByUid: actorUid,
      updatedAt: new Date().toISOString(),
    };

    return { subscription: resultSub, createdInvoice };
  } catch (err) {
    handleFirestoreError(err, exists ? OperationType.UPDATE : OperationType.CREATE, subPath);
  }
}

export async function loadCompanyUsagePeriod(
  companyId: string | null,
  periodKey: string = getCurrentUsagePeriodKey()
): Promise<CompanyUsagePeriod> {
  if (!companyId) {
    return getLocalPreviewBillingState().usagePeriod;
  }
  const path = `companies/${companyId}/usagePeriods/${periodKey}`;
  try {
    const snap = await getDoc(doc(db, 'companies', companyId, 'usagePeriods', periodKey));
    if (!snap.exists()) {
      return buildEmptyUsagePeriod(companyId, periodKey);
    }
    const d = snap.data();
    return {
      periodKey: d.periodKey || periodKey,
      companyId: d.companyId || companyId,
      resumesScreened: Number(d.resumesScreened) || 0,
      bulkBatchesRun: Number(d.bulkBatchesRun) || 0,
      aiInterviewsConducted: Number(d.aiInterviewsConducted) || 0,
      publicApplicationsReceived: Number(d.publicApplicationsReceived) || 0,
      emailsDispatched: Number(d.emailsDispatched) || 0,
      lastActivityAt: d.lastActivityAt || timestampToIso(d.updatedAt),
      updatedByUid: d.updatedByUid || 'system',
      createdAt: timestampToIso(d.createdAt),
      updatedAt: timestampToIso(d.updatedAt),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function loadCompanyUsageHistory(
  companyId: string | null
): Promise<CompanyUsagePeriod[]> {
  if (!companyId) {
    return [getLocalPreviewBillingState().usagePeriod];
  }
  const path = `companies/${companyId}/usagePeriods`;
  try {
    const q = query(
      collection(db, 'companies', companyId, 'usagePeriods'),
      orderBy('periodKey', 'desc'),
      limit(12)
    );
    const snap = await getDocs(q);
    return snap.docs.map((docSnap) => {
      const d = docSnap.data();
      return {
        periodKey: d.periodKey,
        companyId: d.companyId,
        resumesScreened: Number(d.resumesScreened) || 0,
        bulkBatchesRun: Number(d.bulkBatchesRun) || 0,
        aiInterviewsConducted: Number(d.aiInterviewsConducted) || 0,
        publicApplicationsReceived: Number(d.publicApplicationsReceived) || 0,
        emailsDispatched: Number(d.emailsDispatched) || 0,
        lastActivityAt: d.lastActivityAt || timestampToIso(d.updatedAt),
        updatedByUid: d.updatedByUid || 'system',
        createdAt: timestampToIso(d.createdAt),
        updatedAt: timestampToIso(d.updatedAt),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export interface UsageIncrementDelta {
  resumesScreened?: number;
  bulkBatchesRun?: number;
  aiInterviewsConducted?: number;
  publicApplicationsReceived?: number;
  emailsDispatched?: number;
}

export async function incrementCompanyUsage(
  companyId: string | null,
  actorUid: string,
  delta: UsageIncrementDelta
): Promise<CompanyUsagePeriod> {
  const periodKey = getCurrentUsagePeriodKey();
  const safeResumes = Math.max(0, Math.min(100, Math.round(delta.resumesScreened || 0)));
  const safeBulk = Math.max(0, Math.min(10, Math.round(delta.bulkBatchesRun || 0)));
  const safeInterviews = Math.max(0, Math.min(20, Math.round(delta.aiInterviewsConducted || 0)));
  const safePublicApps = Math.max(0, Math.min(100, Math.round(delta.publicApplicationsReceived || 0)));
  const safeEmails = Math.max(0, Math.min(50, Math.round(delta.emailsDispatched || 0)));
  const nowIso = new Date().toISOString();

  if (!companyId) {
    const local = getLocalPreviewBillingState();
    const nextUsage: CompanyUsagePeriod = {
      ...local.usagePeriod,
      periodKey,
      resumesScreened: local.usagePeriod.resumesScreened + safeResumes,
      bulkBatchesRun: local.usagePeriod.bulkBatchesRun + safeBulk,
      aiInterviewsConducted: local.usagePeriod.aiInterviewsConducted + safeInterviews,
      publicApplicationsReceived: local.usagePeriod.publicApplicationsReceived + safePublicApps,
      emailsDispatched: local.usagePeriod.emailsDispatched + safeEmails,
      lastActivityAt: nowIso,
      updatedByUid: 'local-preview',
      updatedAt: nowIso,
    };
    saveLocalPreviewBillingState({
      ...local,
      usagePeriod: nextUsage,
    });
    return nextUsage;
  }

  const cleanCompanyId = sanitizeId(companyId, 'company');
  const cleanActorUid = sanitizeId(actorUid, 'member');
  const path = `companies/${cleanCompanyId}/usagePeriods/${periodKey}`;
  const ref = doc(db, 'companies', cleanCompanyId, 'usagePeriods', periodKey);

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      const initial: CompanyUsagePeriod = {
        periodKey,
        companyId: cleanCompanyId,
        resumesScreened: safeResumes,
        bulkBatchesRun: safeBulk,
        aiInterviewsConducted: safeInterviews,
        publicApplicationsReceived: safePublicApps,
        emailsDispatched: safeEmails,
        lastActivityAt: nowIso,
        updatedByUid: cleanActorUid,
      };
      await setDoc(ref, {
        ...initial,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return initial;
    }

    const d = snap.data();
    const updated: CompanyUsagePeriod = {
      periodKey,
      companyId: cleanCompanyId,
      resumesScreened: Math.min(100000, (Number(d.resumesScreened) || 0) + safeResumes),
      bulkBatchesRun: Math.min(10000, (Number(d.bulkBatchesRun) || 0) + safeBulk),
      aiInterviewsConducted: Math.min(
        100000,
        (Number(d.aiInterviewsConducted) || 0) + safeInterviews
      ),
      publicApplicationsReceived: Math.min(
        100000,
        (Number(d.publicApplicationsReceived) || 0) + safePublicApps
      ),
      emailsDispatched: Math.min(100000, (Number(d.emailsDispatched) || 0) + safeEmails),
      lastActivityAt: nowIso,
      updatedByUid: cleanActorUid,
      createdAt: timestampToIso(d.createdAt),
      updatedAt: nowIso,
    };

    await updateDoc(ref, {
      resumesScreened: updated.resumesScreened,
      bulkBatchesRun: updated.bulkBatchesRun,
      aiInterviewsConducted: updated.aiInterviewsConducted,
      publicApplicationsReceived: updated.publicApplicationsReceived,
      emailsDispatched: updated.emailsDispatched,
      lastActivityAt: nowIso,
      updatedByUid: cleanActorUid,
      updatedAt: serverTimestamp(),
    });
    return updated;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function loadCompanyInvoices(companyId: string | null): Promise<CompanyInvoice[]> {
  if (!companyId) {
    return getLocalPreviewBillingState().invoices;
  }
  const path = `companies/${companyId}/invoices`;
  try {
    const q = query(
      collection(db, 'companies', companyId, 'invoices'),
      orderBy('createdAt', 'desc'),
      limit(24)
    );
    const snap = await getDocs(q);
    return snap.docs.map((docSnap) => {
      const d = docSnap.data();
      return {
        invoiceId: d.invoiceId,
        companyId: d.companyId,
        invoiceNumber: d.invoiceNumber,
        periodLabel: d.periodLabel,
        planTier: d.planTier,
        billingCycle: d.billingCycle,
        amountUsd: Number(d.amountUsd) || 0,
        status: d.status,
        description: d.description,
        issuedAt: d.issuedAt,
        createdByUid: d.createdByUid,
        createdAt: timestampToIso(d.createdAt),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function updateCompanyInvoiceStatus(
  companyId: string | null,
  invoiceId: string,
  status: CompanyInvoiceStatus
): Promise<void> {
  if (!companyId) {
    const local = getLocalPreviewBillingState();
    saveLocalPreviewBillingState({
      ...local,
      invoices: local.invoices.map((inv) =>
        inv.invoiceId === invoiceId ? { ...inv, status } : inv
      ),
    });
    return;
  }
  const path = `companies/${companyId}/invoices/${invoiceId}`;
  try {
    await updateDoc(doc(db, 'companies', companyId, 'invoices', sanitizeId(invoiceId)), {
      status,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export function evaluateCompanyQuota(params: {
  subscription: CompanyBillingSubscription;
  usage: CompanyUsagePeriod;
  resource: QuotaResourceKey;
  currentSeatsCount?: number;
  currentCandidatesCount?: number;
  currentPublicLinksCount?: number;
  requestedAmount?: number;
}): QuotaCheckResult {
  const {
    subscription,
    usage,
    resource,
    currentSeatsCount = 0,
    currentCandidatesCount = 0,
    currentPublicLinksCount = 0,
    requestedAmount = 1,
  } = params;

  const requested = Math.max(1, Math.round(requestedAmount));
  let used = 0;
  let limitVal = 0;
  let label = '';

  switch (resource) {
    case 'seats':
      used = currentSeatsCount;
      limitVal = subscription.seatLimit;
      label = 'team seats';
      break;
    case 'candidates':
      used = currentCandidatesCount;
      limitVal = subscription.candidateLimit;
      label = 'active candidate profiles';
      break;
    case 'screenings':
      used = usage.resumesScreened;
      limitVal = subscription.monthlyScreeningsLimit;
      label = 'monthly AI resume screenings';
      break;
    case 'interviews':
      used = usage.aiInterviewsConducted;
      limitVal = subscription.monthlyInterviewsLimit;
      label = 'monthly AI interviews';
      break;
    case 'publicLinks':
      used = currentPublicLinksCount;
      limitVal = subscription.publicLinksLimit;
      label = 'active public job apply links';
      break;
  }

  const remaining = Math.max(0, limitVal - used);
  const allowed =
    subscription.subscriptionStatus !== 'canceled' && used + requested <= limitVal;

  return {
    allowed,
    resource,
    used,
    limit: limitVal,
    remaining,
    requested,
    planTier: subscription.planTier,
    reason: allowed
      ? undefined
      : subscription.subscriptionStatus === 'canceled'
      ? 'This company subscription is canceled. Reactivate billing in Company Accounts to continue.'
      : `Company ${COMPANY_PLAN_CATALOG[subscription.planTier].name} plan limit reached (${used}/${limitVal} ${label}). Upgrade your plan or free existing capacity in Team & Billing.`,
  };
}
