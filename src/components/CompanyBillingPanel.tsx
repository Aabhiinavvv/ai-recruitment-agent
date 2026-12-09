import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  CreditCard,
  FileText,
  Gauge,
  Receipt,
  Shield,
  TrendingUp,
} from 'lucide-react';
import { useCompany } from '../contexts/CompanyContext';
import {
  COMPANY_PLAN_CATALOG,
  type CompanyBillingCycle,
  type CompanyPlanTier,
} from '../types/company';

interface CompanyBillingPanelProps {
  candidatesCount: number;
  activePublicLinksCount: number;
  onAppendAudit?: (actor: string, action: string, subject: string) => void;
}

const PLAN_ORDER: CompanyPlanTier[] = ['starter', 'growth', 'enterprise'];

const PAYMENT_LABEL_PRESETS = [
  'Corporate Visa •••• 4242',
  'Corporate Mastercard •••• 8810',
  'ACH Direct Debit (Verified)',
  'Invoice / PO (Net 30)',
  'No card required on Starter',
];

function getUsageTone(used: number, limit: number): {
  barClass: string;
  textClass: string;
  statusLabel: string;
} {
  const safeLimit = Math.max(1, limit);
  const pct = (used / safeLimit) * 100;
  if (used >= safeLimit) {
    return {
      barClass: 'bg-rose-600',
      textClass: 'text-rose-700',
      statusLabel: 'Limit reached',
    };
  }
  if (pct >= 80) {
    return {
      barClass: 'bg-amber-500',
      textClass: 'text-amber-700',
      statusLabel: 'Near limit',
    };
  }
  return {
    barClass: 'bg-emerald-600',
    textClass: 'text-emerald-700',
    statusLabel: 'Available',
  };
}

export const CompanyBillingPanel: React.FC<CompanyBillingPanelProps> = ({
  candidatesCount,
  activePublicLinksCount,
  onAppendAudit,
}) => {
  const {
    activeCompany,
    activeMembership,
    members,
    invites,
    permissions,
    isRealCompanyActive,
    billingSubscription,
    usagePeriod,
    usageHistory,
    invoices,
    isSavingBilling,
    billingError,
    clearBillingError,
    changeCompanyPlan,
    updateBillingDetails,
    markInvoiceStatus,
  } = useCompany();

  const canManageBilling = permissions.canManageBilling;

  const [selectedCycle, setSelectedCycle] = useState<CompanyBillingCycle>(
    billingSubscription.billingCycle
  );
  const [billingEmailInput, setBillingEmailInput] = useState<string>(
    billingSubscription.billingEmail
  );
  const [paymentLabelInput, setPaymentLabelInput] = useState<string>(
    billingSubscription.paymentMethodLabel
  );
  const [taxIdInput, setTaxIdInput] = useState<string>(
    billingSubscription.taxIdOrPoNumber || ''
  );
  const [billingNotice, setBillingNotice] = useState<string | null>(null);

  useEffect(() => {
    setSelectedCycle(billingSubscription.billingCycle);
    setBillingEmailInput(billingSubscription.billingEmail);
    setPaymentLabelInput(billingSubscription.paymentMethodLabel);
    setTaxIdInput(billingSubscription.taxIdOrPoNumber || '');
  }, [billingSubscription]);

  const activeMembersCount = members.filter((m) => m.status === 'active').length;
  const pendingInvitesCount = invites.filter((i) => i.status === 'pending').length;
  const seatsUsed = isRealCompanyActive ? Math.max(1, activeMembersCount + pendingInvitesCount) : 1;

  const currentPlanDef = COMPANY_PLAN_CATALOG[billingSubscription.planTier];

  const meters = [
    {
      key: 'seats',
      label: 'Team Seats',
      used: seatsUsed,
      limit: billingSubscription.seatLimit,
      unit: 'members & pending invites',
    },
    {
      key: 'candidates',
      label: 'Active Candidate Profiles',
      used: candidatesCount,
      limit: billingSubscription.candidateLimit,
      unit: 'stored profiles',
    },
    {
      key: 'screenings',
      label: 'Monthly AI Screenings',
      used: usagePeriod.resumesScreened,
      limit: billingSubscription.monthlyScreeningsLimit,
      unit: `resumes (${usagePeriod.periodKey})`,
    },
    {
      key: 'interviews',
      label: 'Monthly AI Interviews',
      used: usagePeriod.aiInterviewsConducted,
      limit: billingSubscription.monthlyInterviewsLimit,
      unit: `sessions (${usagePeriod.periodKey})`,
    },
    {
      key: 'publicLinks',
      label: 'Public Job Apply Links',
      used: activePublicLinksCount,
      limit: billingSubscription.publicLinksLimit,
      unit: 'active links',
    },
  ];

  const anyLimitReached = meters.some((m) => m.used >= m.limit);
  const anyNearLimit = meters.some((m) => m.used < m.limit && (m.used / Math.max(1, m.limit)) >= 0.8);

  const handlePlanSwitch = async (tier: CompanyPlanTier) => {
    if (!canManageBilling || isSavingBilling) return;
    setBillingNotice(null);
    clearBillingError();

    const ok = await changeCompanyPlan({
      planTier: tier,
      billingCycle: selectedCycle,
    });
    if (ok) {
      const targetPlan = COMPANY_PLAN_CATALOG[tier];
      setBillingNotice(
        `Updated subscription to ${targetPlan.name} (${
          selectedCycle === 'annual' ? 'Annual' : 'Monthly'
        }). Updated limits are active immediately.`
      );
      onAppendAudit?.(
        activeMembership?.displayName || 'Admin',
        `Changed company billing plan to ${targetPlan.name} (${selectedCycle})`,
        activeCompany?.name || 'Company Billing'
      );
    }
  };

  const handleSaveBillingDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageBilling || isSavingBilling) return;
    setBillingNotice(null);
    clearBillingError();

    const cleanEmail = billingEmailInput.trim();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setBillingNotice('Please provide a valid billing contact email address.');
      return;
    }

    const ok = await updateBillingDetails({
      billingEmail: cleanEmail,
      paymentMethodLabel: paymentLabelInput.trim() || billingSubscription.paymentMethodLabel,
      taxIdOrPoNumber: taxIdInput.trim(),
    });
    if (ok) {
      setBillingNotice('Saved company billing contact and invoicing preferences.');
      onAppendAudit?.(
        activeMembership?.displayName || 'Admin',
        'Updated company billing contact & invoice details',
        activeCompany?.name || 'Company Billing'
      );
    }
  };

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-6 shadow-2xs">
      {/* Section Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-100 pb-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-indigo-50 border border-indigo-100 text-indigo-700 flex items-center justify-center shrink-0">
            <CreditCard className="w-5 h-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base font-bold text-slate-900">
                Usage Limits &amp; Company Billing
              </h3>
              <span className="text-slate-300" aria-hidden="true">·</span>
              <span className="text-xs font-semibold text-indigo-700">
                {currentPlanDef.name} Plan
              </span>
              <span className="text-slate-300" aria-hidden="true">·</span>
              <span className="text-xs text-slate-600 tabular-nums">
                ${billingSubscription.monthlyPriceUsd}/mo ({billingSubscription.billingCycle})
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
              Billing cycle {billingSubscription.currentPeriodStart} to{' '}
              {billingSubscription.currentPeriodEnd} · Metering period {usagePeriod.periodKey}
              {!isRealCompanyActive ? ' · Preview mode saved locally' : ''}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs">
          {anyLimitReached ? (
            <span className="text-rose-700 font-semibold flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>Quota Limit Reached</span>
            </span>
          ) : anyNearLimit ? (
            <span className="text-amber-700 font-semibold flex items-center gap-1.5">
              <Gauge className="w-4 h-4 shrink-0" />
              <span>Approaching Quota</span>
            </span>
          ) : (
            <span className="text-emerald-700 font-semibold flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>All Quotas Healthy</span>
            </span>
          )}
        </div>
      </div>

      {billingError && (
        <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-900 flex items-center justify-between gap-3">
          <span>{billingError}</span>
          <button
            type="button"
            onClick={clearBillingError}
            className="font-semibold text-rose-800 hover:text-rose-950 cursor-pointer shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {billingNotice && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-900 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>{billingNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setBillingNotice(null)}
            className="font-semibold text-emerald-800 hover:text-emerald-950 cursor-pointer shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Real-Time Quota Meters */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
            <Gauge className="w-4 h-4 text-indigo-700" />
            <span>Current Period Usage &amp; Enforced Limits</span>
          </h4>
          <div className="text-xs text-slate-500 tabular-nums flex flex-wrap items-center gap-x-4 gap-y-1">
            <span>Bulk batches: {usagePeriod.bulkBatchesRun}</span>
            <span>Public applications: {usagePeriod.publicApplicationsReceived}</span>
            <span>Emails sent: {usagePeriod.emailsDispatched}</span>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {meters.map((m) => {
            const pct = Math.min(100, Math.round((m.used / Math.max(1, m.limit)) * 100));
            const tone = getUsageTone(m.used, m.limit);
            return (
              <div
                key={m.key}
                className="p-4 bg-slate-50/70 border border-slate-200 rounded-xl space-y-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold text-slate-900">{m.label}</div>
                    <div className="text-[11px] text-slate-500">{m.unit}</div>
                  </div>
                  <span className={`text-[11px] font-semibold whitespace-nowrap ${tone.textClass}`}>
                    {tone.statusLabel}
                  </span>
                </div>

                <div className="w-full h-2 bg-slate-200 rounded-full overflow-hidden">
                  <div
                    className={`h-full transition-all duration-200 ${tone.barClass}`}
                    style={{ width: `${pct}%` }}
                  />
                </div>

                <div className="flex items-center justify-between text-xs tabular-nums">
                  <span className="font-semibold text-slate-900">
                    {m.used.toLocaleString()} / {m.limit.toLocaleString()}
                  </span>
                  <span className="text-slate-500">{pct}% used</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Plan Comparison & Upgrade Selector */}
      <div className="space-y-4 pt-2 border-t border-slate-100">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h4 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-indigo-700" />
              <span>Subscription Plans &amp; Quota Tiers</span>
            </h4>
            <p className="text-xs text-slate-500 mt-0.5">
              Plans enforce team seats, candidate capacity, monthly AI screenings, AI interviews, and public apply links per company.
            </p>
          </div>

          <div className="inline-flex items-center p-1 bg-slate-100 rounded-xl text-xs font-medium self-start sm:self-auto">
            <button
              type="button"
              onClick={() => setSelectedCycle('monthly')}
              className={`px-3 py-1.5 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                selectedCycle === 'monthly'
                  ? 'bg-white text-slate-900 font-semibold shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Monthly
            </button>
            <button
              type="button"
              onClick={() => setSelectedCycle('annual')}
              className={`px-3 py-1.5 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                selectedCycle === 'annual'
                  ? 'bg-white text-slate-900 font-semibold shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Annual (Save 20%)
            </button>
          </div>
        </div>

        {!canManageBilling && (
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-600 flex items-center gap-2">
            <Shield className="w-4 h-4 text-slate-500 shrink-0" />
            <span>
              Subscription upgrades, payment methods, and invoices are restricted to Company Admins.
            </span>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {PLAN_ORDER.map((tier) => {
            const plan = COMPANY_PLAN_CATALOG[tier];
            const isCurrent =
              billingSubscription.planTier === tier &&
              billingSubscription.billingCycle === selectedCycle;
            const isSameTierDifferentCycle =
              billingSubscription.planTier === tier &&
              billingSubscription.billingCycle !== selectedCycle;
            const displayPrice =
              selectedCycle === 'annual'
                ? plan.annualMonthlyEquivalentUsd
                : plan.monthlyPriceUsd;

            const exceedsCapacity =
              seatsUsed > plan.seatLimit ||
              candidatesCount > plan.candidateLimit ||
              activePublicLinksCount > plan.publicLinksLimit;

            return (
              <div
                key={tier}
                className={`rounded-xl border p-5 flex flex-col justify-between gap-4 ${
                  billingSubscription.planTier === tier
                    ? 'border-indigo-300 bg-indigo-50/25'
                    : 'border-slate-200 bg-white'
                }`}
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-sm font-bold text-slate-900">{plan.name}</div>
                      <div className="text-[11px] text-slate-500">{plan.audience}</div>
                    </div>
                    {billingSubscription.planTier === tier && (
                      <span className="text-[11px] font-semibold text-indigo-700 whitespace-nowrap">
                        Current Plan
                      </span>
                    )}
                  </div>

                  <div className="flex items-baseline gap-1 tabular-nums">
                    <span className="text-2xl font-bold text-slate-900">${displayPrice}</span>
                    <span className="text-xs text-slate-500">
                      / mo{selectedCycle === 'annual' && displayPrice > 0 ? ' billed annually' : ''}
                    </span>
                  </div>

                  <p className="text-xs text-slate-600 leading-relaxed">{plan.description}</p>

                  <div className="border-t border-slate-100 pt-3 space-y-2 text-xs">
                    <div className="flex justify-between tabular-nums">
                      <span className="text-slate-600">Team seats</span>
                      <span className="font-semibold text-slate-900">{plan.seatLimit}</span>
                    </div>
                    <div className="flex justify-between tabular-nums">
                      <span className="text-slate-600">Active candidates</span>
                      <span className="font-semibold text-slate-900">
                        {plan.candidateLimit.toLocaleString()}
                      </span>
                    </div>
                    <div className="flex justify-between tabular-nums">
                      <span className="text-slate-600">AI screenings / mo</span>
                      <span className="font-semibold text-slate-900">
                        {plan.monthlyScreeningsLimit.toLocaleString()}
                      </span>
                    </div>
                    <div className="flex justify-between tabular-nums">
                      <span className="text-slate-600">AI interviews / mo</span>
                      <span className="font-semibold text-slate-900">
                        {plan.monthlyInterviewsLimit.toLocaleString()}
                      </span>
                    </div>
                    <div className="flex justify-between tabular-nums">
                      <span className="text-slate-600">Public apply links</span>
                      <span className="font-semibold text-slate-900">{plan.publicLinksLimit}</span>
                    </div>
                  </div>

                  {exceedsCapacity && (
                    <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-lg text-[11px] text-amber-900">
                      Current workspace usage exceeds one or more limits in {plan.name}. New additions remain paused until capacity fits within this tier.
                    </div>
                  )}
                </div>

                {canManageBilling && (
                  <button
                    type="button"
                    disabled={isCurrent || isSavingBilling}
                    onClick={() => void handlePlanSwitch(tier)}
                    className={`w-full py-2 px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:cursor-default ${
                      isCurrent
                        ? 'bg-slate-100 text-slate-500 border border-slate-200'
                        : tier === 'growth'
                        ? 'bg-indigo-600 hover:bg-indigo-700 text-white'
                        : 'bg-white hover:bg-slate-50 text-slate-900 border border-slate-300'
                    }`}
                  >
                    {isCurrent ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        <span>Active on {selectedCycle === 'annual' ? 'Annual' : 'Monthly'}</span>
                      </>
                    ) : isSameTierDifferentCycle ? (
                      <span>
                        Switch to {selectedCycle === 'annual' ? 'Annual Billing' : 'Monthly Billing'}
                      </span>
                    ) : (
                      <span>
                        {PLAN_ORDER.indexOf(tier) >
                        PLAN_ORDER.indexOf(billingSubscription.planTier)
                          ? `Upgrade to ${plan.name}`
                          : `Select ${plan.name}`}
                      </span>
                    )}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Billing Contact & Preferences */}
      {canManageBilling && (
        <form
          onSubmit={handleSaveBillingDetails}
          className="p-5 bg-slate-50/70 border border-slate-200 rounded-xl space-y-4"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h4 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                <FileText className="w-4 h-4 text-indigo-700" />
                <span>Billing Contact &amp; Invoice Preferences</span>
              </h4>
              <p className="text-xs text-slate-500 mt-0.5">
                Store billing recipient email, non-sensitive payment label (e.g. last 4 digits or Net-30), and PO or Tax ID for invoices.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Billing Contact Email
              </label>
              <input
                type="email"
                required
                value={billingEmailInput}
                onChange={(e) => setBillingEmailInput(e.target.value)}
                placeholder="finance@company.com"
                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-slate-900"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Payment Method Label (Display Only)
              </label>
              <input
                type="text"
                list="billing-payment-label-presets"
                maxLength={80}
                value={paymentLabelInput}
                onChange={(e) => setPaymentLabelInput(e.target.value)}
                placeholder="Corporate Visa •••• 4242"
                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-slate-900"
              />
              <datalist id="billing-payment-label-presets">
                {PAYMENT_LABEL_PRESETS.map((preset) => (
                  <option key={preset} value={preset} />
                ))}
              </datalist>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                PO Number / Tax ID (optional)
              </label>
              <input
                type="text"
                maxLength={80}
                value={taxIdInput}
                onChange={(e) => setTaxIdInput(e.target.value)}
                placeholder="e.g. PO-2026-041 or US-EIN"
                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-slate-900"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-[11px] text-slate-500">
              Never enter full card numbers or security codes; use masked labels or Net-30 PO references.
            </span>
            <button
              type="submit"
              disabled={isSavingBilling}
              className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
            >
              {isSavingBilling ? 'Saving Billing...' : 'Save Billing Preferences'}
            </button>
          </div>
        </form>
      )}

      {/* Invoices Table (Admin Only) & Monthly Usage History */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5 pt-2 border-t border-slate-100">
        {canManageBilling && (
          <div className="border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Receipt className="w-4 h-4 text-slate-700" />
                <h4 className="text-sm font-semibold text-slate-900">Company Invoices</h4>
              </div>
              <span className="text-xs text-slate-500 tabular-nums">
                {invoices.length} invoice{invoices.length === 1 ? '' : 's'}
              </span>
            </div>

            {invoices.length === 0 ? (
              <div className="p-4 text-xs text-slate-500">
                No paid invoices issued yet on the {currentPlanDef.name} plan. Plan changes generate itemized billing records automatically.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50/70 border-b border-slate-200 text-slate-600">
                      <th className="p-3 font-semibold">Invoice</th>
                      <th className="p-3 font-semibold">Description</th>
                      <th className="p-3 font-semibold text-right">Amount</th>
                      <th className="p-3 font-semibold">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {invoices.slice(0, 8).map((inv) => (
                      <tr key={inv.invoiceId} className="hover:bg-slate-50/60">
                        <td className="p-3">
                          <div className="font-semibold text-slate-900 font-mono text-[11px]">
                            {inv.invoiceNumber}
                          </div>
                          <div className="text-[11px] text-slate-500 tabular-nums">
                            {inv.issuedAt}
                          </div>
                        </td>
                        <td className="p-3 text-slate-700">
                          <div>{inv.description}</div>
                          <div className="text-[11px] text-slate-500 tabular-nums">
                            {inv.periodLabel}
                          </div>
                        </td>
                        <td className="p-3 text-right font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                          ${inv.amountUsd.toLocaleString()}
                        </td>
                        <td className="p-3">
                          <div className="flex items-center gap-2">
                            <span
                              className={`font-semibold text-[11px] capitalize ${
                                inv.status === 'paid'
                                  ? 'text-emerald-700'
                                  : inv.status === 'open'
                                  ? 'text-amber-700'
                                  : 'text-slate-500'
                              }`}
                            >
                              {inv.status}
                            </span>
                            {inv.status === 'open' && (
                              <button
                                type="button"
                                onClick={() => void markInvoiceStatus(inv.invoiceId, 'paid')}
                                className="text-[11px] font-semibold text-indigo-700 hover:underline cursor-pointer"
                              >
                                Mark Paid
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        <div
          className={`border border-slate-200 rounded-xl overflow-hidden ${
            !canManageBilling ? 'xl:col-span-2' : ''
          }`}
        >
          <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
            <h4 className="text-sm font-semibold text-slate-900">Monthly Usage Ledger</h4>
            <span className="text-xs text-slate-500 tabular-nums">
              {usageHistory.length} period{usageHistory.length === 1 ? '' : 's'}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50/70 border-b border-slate-200 text-slate-600">
                  <th className="p-3 font-semibold">Period</th>
                  <th className="p-3 font-semibold text-right">Screenings</th>
                  <th className="p-3 font-semibold text-right">Bulk Batches</th>
                  <th className="p-3 font-semibold text-right">AI Interviews</th>
                  <th className="p-3 font-semibold text-right">Public Apps</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {usageHistory.map((row) => (
                  <tr key={row.periodKey} className="hover:bg-slate-50/60 tabular-nums">
                    <td className="p-3 font-semibold text-slate-900 font-mono">
                      {row.periodKey}
                    </td>
                    <td className="p-3 text-right text-slate-700">{row.resumesScreened}</td>
                    <td className="p-3 text-right text-slate-700">{row.bulkBatchesRun}</td>
                    <td className="p-3 text-right text-slate-700">{row.aiInterviewsConducted}</td>
                    <td className="p-3 text-right text-slate-700">
                      {row.publicApplicationsReceived}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};
