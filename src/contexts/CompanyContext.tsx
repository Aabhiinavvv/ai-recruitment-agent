import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useAuth } from './AuthContext';
import { extractFriendlyFirestoreError } from '../lib/firestoreError';
import {
  acceptCompanyInvite,
  appendCompanyAuditLog,
  createCompanyInvite,
  createCompanyWorkspace,
  discoverUserCompanyContext,
  loadCompanyAuditLogs,
  loadCompanyInvites,
  loadCompanyMembers,
  lookupCompanyInviteByReference,
  removeCompanyMember,
  revokeCompanyInvite,
  setUserActiveCompany,
  updateCompanyMember,
  updateCompanyWorkspaceDetails,
} from '../services/companyFirestoreService';
import type { AuditEvent, HiringBrief } from '../types';
import {
  getRolePermissions,
  isBootstrapAdminEmail,
  type CompanyAuditEntry,
  type CompanyBillingCycle,
  type CompanyBillingSubscription,
  type CompanyInvite,
  type CompanyInvoice,
  type CompanyInvoiceStatus,
  type CompanyMember,
  type CompanyMemberStatus,
  type CompanyPlanTier,
  type CompanyRole,
  type CompanyUsagePeriod,
  type CompanyWorkspace,
  type QuotaCheckResult,
  type QuotaResourceKey,
  type RolePermissions,
} from '../types/company';
import {
  buildDefaultSubscription,
  buildEmptyUsagePeriod,
  evaluateCompanyQuota,
  incrementCompanyUsage,
  loadCompanyBillingSubscription,
  loadCompanyInvoices,
  loadCompanyUsageHistory,
  loadCompanyUsagePeriod,
  saveCompanyBillingSubscription,
  updateCompanyInvoiceStatus,
  type UsageIncrementDelta,
} from '../services/companyBillingService';

interface CompanyContextValue {
  isLoadingCompany: boolean;
  companyError: string | null;
  clearCompanyError: () => void;
  companies: CompanyWorkspace[];
  activeCompany: CompanyWorkspace | null;
  activeMembership: CompanyMember | null;
  members: CompanyMember[];
  invites: CompanyInvite[];
  pendingUserInvites: CompanyInvite[];
  companyAuditLogs: CompanyAuditEntry[];
  actualRole: CompanyRole;
  effectiveRole: CompanyRole;
  previewRole: CompanyRole | null;
  setPreviewRole: (role: CompanyRole | null) => void;
  permissions: RolePermissions;
  isRealCompanyActive: boolean;
  isBootstrapAdmin: boolean;
  hasSuspendedMembership: boolean;
  billingSubscription: CompanyBillingSubscription;
  usagePeriod: CompanyUsagePeriod;
  usageHistory: CompanyUsagePeriod[];
  invoices: CompanyInvoice[];
  isSavingBilling: boolean;
  billingError: string | null;
  clearBillingError: () => void;
  changeCompanyPlan: (params: {
    planTier: CompanyPlanTier;
    billingCycle?: CompanyBillingCycle;
  }) => Promise<boolean>;
  updateBillingDetails: (params: {
    billingEmail: string;
    paymentMethodLabel?: string;
    taxIdOrPoNumber?: string;
  }) => Promise<boolean>;
  markInvoiceStatus: (invoiceId: string, status: CompanyInvoiceStatus) => Promise<void>;
  recordUsageMetric: (delta: UsageIncrementDelta) => Promise<void>;
  checkQuota: (params: {
    resource: QuotaResourceKey;
    currentCandidatesCount?: number;
    currentPublicLinksCount?: number;
    requestedAmount?: number;
  }) => QuotaCheckResult;
  refreshCompanyContext: () => Promise<void>;
  switchCompany: (companyId: string) => Promise<void>;
  createCompany: (params: {
    companyName: string;
    domain?: string;
    department?: string;
    brief?: HiringBrief | null;
  }) => Promise<void>;
  updateCompanyDetails: (updates: {
    name?: string;
    domain?: string;
    activeJobTitle?: string;
    briefStatus?: HiringBrief['status'];
    briefSummary?: Record<string, unknown> | null;
    inviteOnlySignIn?: boolean;
    candidateRetentionDays?: number;
    autoDeleteExpiredCandidates?: boolean;
    autoBackupEnabled?: boolean;
    backupRetentionCount?: number;
  }) => Promise<void>;
  inviteTeamMember: (params: {
    email: string;
    name?: string;
    role: CompanyRole;
    department?: string;
  }) => Promise<CompanyInvite | null>;
  lookupInviteByReference: (reference: string) => Promise<CompanyInvite | null>;
  acceptInvite: (invite: CompanyInvite) => Promise<void>;
  revokeInvite: (inviteId: string) => Promise<void>;
  changeMemberRole: (memberUid: string, role: CompanyRole) => Promise<void>;
  changeMemberStatus: (memberUid: string, status: CompanyMemberStatus) => Promise<void>;
  assignCandidatesToMember: (memberUid: string, candidateIds: string[]) => Promise<void>;
  removeMember: (memberUid: string) => Promise<void>;
  recordCompanyAudit: (evt: AuditEvent) => Promise<void>;
}

const CompanyContext = createContext<CompanyContextValue | undefined>(undefined);

const ROLE_RANK: Record<CompanyRole, number> = {
  interviewer: 1,
  recruiter: 2,
  admin: 3,
};

export const CompanyProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, authReady } = useAuth();

  const [isLoadingCompany, setIsLoadingCompany] = useState<boolean>(false);
  const [companyError, setCompanyError] = useState<string | null>(null);
  const [companies, setCompanies] = useState<CompanyWorkspace[]>([]);
  const [memberships, setMemberships] = useState<CompanyMember[]>([]);
  const [activeCompanyId, setActiveCompanyId] = useState<string | null>(null);
  const [members, setMembers] = useState<CompanyMember[]>([]);
  const [invites, setInvites] = useState<CompanyInvite[]>([]);
  const [pendingUserInvites, setPendingUserInvites] = useState<CompanyInvite[]>([]);
  const [companyAuditLogs, setCompanyAuditLogs] = useState<CompanyAuditEntry[]>([]);
  const [previewRole, setPreviewRoleState] = useState<CompanyRole | null>(null);

  const [billingSubscription, setBillingSubscription] = useState<CompanyBillingSubscription>(() =>
    buildDefaultSubscription('local-preview', 'billing@anthropic-tech.demo')
  );
  const [usagePeriod, setUsagePeriod] = useState<CompanyUsagePeriod>(() =>
    buildEmptyUsagePeriod('local-preview')
  );
  const [usageHistory, setUsageHistory] = useState<CompanyUsagePeriod[]>([]);
  const [invoices, setInvoices] = useState<CompanyInvoice[]>([]);
  const [isSavingBilling, setIsSavingBilling] = useState<boolean>(false);
  const [billingError, setBillingError] = useState<string | null>(null);

  const loadBillingAndUsage = useCallback(
    async (companyId: string | null, myRole: CompanyRole, fallbackEmail: string) => {
      try {
        const [sub, currentUsage, history] = await Promise.all([
          loadCompanyBillingSubscription(companyId, fallbackEmail),
          loadCompanyUsagePeriod(companyId),
          loadCompanyUsageHistory(companyId),
        ]);
        setBillingSubscription(sub);
        setUsagePeriod(currentUsage);
        setUsageHistory(history.length > 0 ? history : [currentUsage]);

        if (myRole === 'admin' || !companyId) {
          const loadedInvoices = await loadCompanyInvoices(companyId);
          setInvoices(loadedInvoices);
        } else {
          setInvoices([]);
        }
      } catch (err) {
        setBillingError(
          extractFriendlyFirestoreError(err, 'Could not load company billing & usage limits.')
        );
      }
    },
    []
  );

  const loadCompanyDetails = useCallback(
    async (companyId: string, myRole: CompanyRole, fallbackEmail: string) => {
      try {
        const loadedMembers = await loadCompanyMembers(companyId);
        setMembers(loadedMembers);

        if (myRole === 'admin') {
          const loadedInvites = await loadCompanyInvites(companyId);
          setInvites(loadedInvites);
        } else {
          setInvites([]);
        }

        if (myRole === 'admin' || myRole === 'recruiter') {
          const logs = await loadCompanyAuditLogs(companyId);
          setCompanyAuditLogs(logs);
        } else {
          setCompanyAuditLogs([]);
        }

        await loadBillingAndUsage(companyId, myRole, fallbackEmail);
      } catch (err) {
        setCompanyError(
          extractFriendlyFirestoreError(err, 'Could not load company roster details.')
        );
      }
    },
    [loadBillingAndUsage]
  );

  const refreshCompanyContext = useCallback(async () => {
    if (!authReady || !user) {
      setCompanies([]);
      setMemberships([]);
      setActiveCompanyId(null);
      setMembers([]);
      setInvites([]);
      setPendingUserInvites([]);
      setCompanyAuditLogs([]);
      await loadBillingAndUsage(null, 'admin', 'billing@anthropic-tech.demo');
      return;
    }

    setIsLoadingCompany(true);
    setCompanyError(null);
    setBillingError(null);
    try {
      const ctx = await discoverUserCompanyContext(user);
      setMemberships(ctx.memberships);
      setCompanies(ctx.companies);
      setPendingUserInvites(ctx.pendingInvites);
      setActiveCompanyId(ctx.activeCompanyId);

      if (ctx.activeCompanyId) {
        const activeCo = ctx.companies.find((c) => c.companyId === ctx.activeCompanyId);
        const myMembership = ctx.memberships.find(
          (m) => m.companyId === ctx.activeCompanyId && m.status === 'active'
        );
        if (myMembership) {
          await loadCompanyDetails(
            ctx.activeCompanyId,
            myMembership.role,
            activeCo?.ownerEmail || user.email || 'billing@company.com'
          );
        }
      } else {
        setMembers([]);
        setInvites([]);
        setCompanyAuditLogs([]);
        await loadBillingAndUsage(null, 'admin', user.email || 'billing@company.com');
      }
    } catch (err) {
      setCompanyError(
        extractFriendlyFirestoreError(err, 'Could not sync company workspace from Firestore.')
      );
    } finally {
      setIsLoadingCompany(false);
    }
  }, [authReady, user, loadCompanyDetails, loadBillingAndUsage]);

  useEffect(() => {
    void refreshCompanyContext();
  }, [refreshCompanyContext]);

  const activeCompany = useMemo(
    () => companies.find((c) => c.companyId === activeCompanyId) || null,
    [companies, activeCompanyId]
  );

  const activeMembership = useMemo(
    () =>
      memberships.find((m) => m.companyId === activeCompanyId && m.status === 'active') || null,
    [memberships, activeCompanyId]
  );

  const isRealCompanyActive = Boolean(user && activeCompany && activeMembership);
  const isBootstrapAdmin = isBootstrapAdminEmail(user?.email);
  const hasSuspendedMembership = Boolean(
    user &&
      !activeMembership &&
      memberships.some((m) => m.status === 'suspended')
  );

  // Authoritative role when signed into a real company; defaults to 'admin' only in anonymous demo mode
  const actualRole: CompanyRole = isRealCompanyActive
    ? activeMembership!.role
    : 'admin';

  // Safe UI preview role: never allows privilege escalation above actualRole
  const effectiveRole: CompanyRole = useMemo(() => {
    if (!previewRole) return actualRole;
    if (ROLE_RANK[previewRole] <= ROLE_RANK[actualRole]) {
      return previewRole;
    }
    return actualRole;
  }, [previewRole, actualRole]);

  const setPreviewRole = useCallback(
    (role: CompanyRole | null) => {
      if (!role) {
        setPreviewRoleState(null);
        return;
      }
      if (ROLE_RANK[role] <= ROLE_RANK[actualRole]) {
        setPreviewRoleState(role);
      }
    },
    [actualRole]
  );

  const permissions = useMemo(() => getRolePermissions(effectiveRole), [effectiveRole]);

  const switchCompany = async (companyId: string) => {
    if (!user) return;
    setIsLoadingCompany(true);
    setCompanyError(null);
    try {
      await setUserActiveCompany(user.uid, companyId);
      setActiveCompanyId(companyId);
      setPreviewRoleState(null);
      const activeCo = companies.find((c) => c.companyId === companyId);
      const myMembership = memberships.find(
        (m) => m.companyId === companyId && m.status === 'active'
      );
      if (myMembership) {
        await loadCompanyDetails(
          companyId,
          myMembership.role,
          activeCo?.ownerEmail || user.email || 'billing@company.com'
        );
      }
    } catch (err) {
      setCompanyError(extractFriendlyFirestoreError(err, 'Failed to switch company account.'));
    } finally {
      setIsLoadingCompany(false);
    }
  };

  const createCompany = async (params: {
    companyName: string;
    domain?: string;
    department?: string;
    brief?: HiringBrief | null;
  }) => {
    if (!user) {
      setCompanyError('Please sign in with Google first to create a company account.');
      return;
    }
    setIsLoadingCompany(true);
    setCompanyError(null);
    try {
      await createCompanyWorkspace({ user, ...params });
      setPreviewRoleState(null);
      await refreshCompanyContext();
    } catch (err) {
      setCompanyError(extractFriendlyFirestoreError(err, 'Could not create company account.'));
    } finally {
      setIsLoadingCompany(false);
    }
  };

  const updateCompanyDetails = async (updates: {
    name?: string;
    domain?: string;
    activeJobTitle?: string;
    briefStatus?: HiringBrief['status'];
    briefSummary?: Record<string, unknown> | null;
    inviteOnlySignIn?: boolean;
    candidateRetentionDays?: number;
    autoDeleteExpiredCandidates?: boolean;
    autoBackupEnabled?: boolean;
    backupRetentionCount?: number;
  }) => {
    if (!activeCompany) return;
    try {
      await updateCompanyWorkspaceDetails(activeCompany.companyId, updates);
      setCompanies((prev) =>
        prev.map((c) => (c.companyId === activeCompany.companyId ? { ...c, ...updates } : c))
      );
    } catch (err) {
      setCompanyError(extractFriendlyFirestoreError(err, 'Could not update company profile.'));
    }
  };

  const inviteTeamMember = async (params: {
    email: string;
    name?: string;
    role: CompanyRole;
    department?: string;
  }): Promise<CompanyInvite | null> => {
    if (!user || !activeCompany) return null;
    if (actualRole !== 'admin') {
      setCompanyError('Only Company Admins can invite teammates.');
      return null;
    }

    const activeAndPendingSeats =
      members.filter((m) => m.status === 'active').length +
      invites.filter((i) => i.status === 'pending').length;
    const seatQuota = evaluateCompanyQuota({
      subscription: billingSubscription,
      usage: usagePeriod,
      resource: 'seats',
      currentSeatsCount: activeAndPendingSeats,
      requestedAmount: 1,
    });
    if (!seatQuota.allowed) {
      setCompanyError(
        seatQuota.reason ||
          `Seat limit reached (${seatQuota.used}/${seatQuota.limit}). Upgrade your plan to invite more teammates.`
      );
      return null;
    }

    setCompanyError(null);
    try {
      const created = await createCompanyInvite({
        companyId: activeCompany.companyId,
        companyName: activeCompany.name,
        invitedByUid: user.uid,
        ...params,
      });
      setInvites((prev) => [created, ...prev]);
      return created;
    } catch (err) {
      setCompanyError(extractFriendlyFirestoreError(err, 'Failed to create team invitation.'));
      return null;
    }
  };

  const changeCompanyPlan = async (params: {
    planTier: CompanyPlanTier;
    billingCycle?: CompanyBillingCycle;
  }): Promise<boolean> => {
    if (isRealCompanyActive && actualRole !== 'admin') {
      setBillingError('Only Company Admins can change subscription plans or usage limits.');
      return false;
    }
    setIsSavingBilling(true);
    setBillingError(null);
    try {
      const result = await saveCompanyBillingSubscription({
        companyId: isRealCompanyActive && activeCompany ? activeCompany.companyId : null,
        actorUid: user?.uid || 'local-preview',
        planTier: params.planTier,
        billingCycle: params.billingCycle || billingSubscription.billingCycle,
        billingEmail:
          billingSubscription.billingEmail ||
          activeCompany?.ownerEmail ||
          user?.email ||
          'billing@company.com',
        paymentMethodLabel:
          params.planTier === 'starter'
            ? 'No card required on Starter'
            : billingSubscription.paymentMethodLabel === 'No card required on Starter'
            ? 'Corporate Visa •••• 4242'
            : billingSubscription.paymentMethodLabel,
        taxIdOrPoNumber: billingSubscription.taxIdOrPoNumber,
        subscriptionStatus: 'active',
        issueInvoiceOnPaidChange: true,
      });
      setBillingSubscription(result.subscription);
      if (result.createdInvoice) {
        setInvoices((prev) => [result.createdInvoice!, ...prev]);
      }
      return true;
    } catch (err) {
      setBillingError(
        extractFriendlyFirestoreError(err, 'Could not update company subscription plan.')
      );
      return false;
    } finally {
      setIsSavingBilling(false);
    }
  };

  const updateBillingDetails = async (params: {
    billingEmail: string;
    paymentMethodLabel?: string;
    taxIdOrPoNumber?: string;
  }): Promise<boolean> => {
    if (isRealCompanyActive && actualRole !== 'admin') {
      setBillingError('Only Company Admins can update billing preferences.');
      return false;
    }
    setIsSavingBilling(true);
    setBillingError(null);
    try {
      const result = await saveCompanyBillingSubscription({
        companyId: isRealCompanyActive && activeCompany ? activeCompany.companyId : null,
        actorUid: user?.uid || 'local-preview',
        planTier: billingSubscription.planTier,
        billingCycle: billingSubscription.billingCycle,
        billingEmail: params.billingEmail,
        paymentMethodLabel: params.paymentMethodLabel ?? billingSubscription.paymentMethodLabel,
        taxIdOrPoNumber: params.taxIdOrPoNumber ?? billingSubscription.taxIdOrPoNumber,
        subscriptionStatus: billingSubscription.subscriptionStatus,
        issueInvoiceOnPaidChange: false,
      });
      setBillingSubscription(result.subscription);
      return true;
    } catch (err) {
      setBillingError(
        extractFriendlyFirestoreError(err, 'Could not save billing contact or payment settings.')
      );
      return false;
    } finally {
      setIsSavingBilling(false);
    }
  };

  const markInvoiceStatus = async (invoiceId: string, status: CompanyInvoiceStatus) => {
    if (isRealCompanyActive && actualRole !== 'admin') {
      setBillingError('Only Company Admins can manage billing invoices.');
      return;
    }
    try {
      await updateCompanyInvoiceStatus(
        isRealCompanyActive && activeCompany ? activeCompany.companyId : null,
        invoiceId,
        status
      );
      setInvoices((prev) =>
        prev.map((inv) => (inv.invoiceId === invoiceId ? { ...inv, status } : inv))
      );
    } catch (err) {
      setBillingError(extractFriendlyFirestoreError(err, 'Could not update invoice status.'));
    }
  };

  const recordUsageMetric = useCallback(
    async (delta: UsageIncrementDelta) => {
      const targetCompanyId =
        isRealCompanyActive && activeCompany ? activeCompany.companyId : null;
      const actorUid = user?.uid || 'local-preview';
      try {
        const updated = await incrementCompanyUsage(targetCompanyId, actorUid, delta);
        setUsagePeriod(updated);
        setUsageHistory((prev) => {
          const rest = prev.filter((p) => p.periodKey !== updated.periodKey);
          return [updated, ...rest];
        });
      } catch {
        // non-fatal usage sync
      }
    },
    [isRealCompanyActive, activeCompany, user?.uid]
  );

  const checkQuota = useCallback(
    (params: {
      resource: QuotaResourceKey;
      currentCandidatesCount?: number;
      currentPublicLinksCount?: number;
      requestedAmount?: number;
    }): QuotaCheckResult => {
      const activeAndPendingSeats =
        members.filter((m) => m.status === 'active').length +
        invites.filter((i) => i.status === 'pending').length;
      return evaluateCompanyQuota({
        subscription: billingSubscription,
        usage: usagePeriod,
        resource: params.resource,
        currentSeatsCount: Math.max(1, activeAndPendingSeats),
        currentCandidatesCount: params.currentCandidatesCount ?? 0,
        currentPublicLinksCount: params.currentPublicLinksCount ?? 0,
        requestedAmount: params.requestedAmount ?? 1,
      });
    },
    [billingSubscription, usagePeriod, members, invites]
  );

  const lookupInviteByReference = async (reference: string): Promise<CompanyInvite | null> => {
    if (!user) return null;
    setCompanyError(null);
    try {
      const found = await lookupCompanyInviteByReference(user, reference);
      if (found) {
        setPendingUserInvites((prev) => [
          found,
          ...prev.filter((i) => i.inviteId !== found.inviteId),
        ]);
      }
      return found;
    } catch (err) {
      setCompanyError(extractFriendlyFirestoreError(err, 'Could not look up that invitation.'));
      return null;
    }
  };

  const acceptInvite = async (invite: CompanyInvite) => {
    if (!user) return;
    setIsLoadingCompany(true);
    setCompanyError(null);
    try {
      await acceptCompanyInvite({ user, invite });
      if (typeof window !== 'undefined') {
        const url = new URL(window.location.href);
        if (url.searchParams.has('joinCompany') || url.searchParams.has('inviteId')) {
          url.searchParams.delete('joinCompany');
          url.searchParams.delete('inviteId');
          window.history.replaceState({}, '', url.pathname + url.search);
        }
      }
      setPreviewRoleState(null);
      await refreshCompanyContext();
    } catch (err) {
      setCompanyError(extractFriendlyFirestoreError(err, 'Could not accept company invitation.'));
    } finally {
      setIsLoadingCompany(false);
    }
  };

  const revokeInvite = async (inviteId: string) => {
    if (!activeCompany || actualRole !== 'admin') return;
    try {
      await revokeCompanyInvite(activeCompany.companyId, inviteId);
      setInvites((prev) =>
        prev.map((inv) => (inv.inviteId === inviteId ? { ...inv, status: 'revoked' } : inv))
      );
    } catch (err) {
      setCompanyError(extractFriendlyFirestoreError(err, 'Could not revoke invitation.'));
    }
  };

  const changeMemberRole = async (memberUid: string, role: CompanyRole) => {
    if (!activeCompany || actualRole !== 'admin') return;
    try {
      await updateCompanyMember(activeCompany.companyId, memberUid, { role });
      setMembers((prev) =>
        prev.map((m) => (m.uid === memberUid ? { ...m, role } : m))
      );
      if (memberUid === user?.uid) {
        setMemberships((prev) =>
          prev.map((m) =>
            m.companyId === activeCompany.companyId && m.uid === memberUid ? { ...m, role } : m
          )
        );
      }
    } catch (err) {
      setCompanyError(extractFriendlyFirestoreError(err, 'Failed to update member role.'));
    }
  };

  const changeMemberStatus = async (memberUid: string, status: CompanyMemberStatus) => {
    if (!activeCompany || actualRole !== 'admin') return;
    try {
      await updateCompanyMember(activeCompany.companyId, memberUid, { status });
      setMembers((prev) =>
        prev.map((m) => (m.uid === memberUid ? { ...m, status } : m))
      );
    } catch (err) {
      setCompanyError(extractFriendlyFirestoreError(err, 'Failed to update member status.'));
    }
  };

  const assignCandidatesToMember = async (memberUid: string, candidateIds: string[]) => {
    if (!activeCompany || actualRole !== 'admin') return;
    try {
      await updateCompanyMember(activeCompany.companyId, memberUid, {
        assignedCandidateIds: candidateIds,
      });
      setMembers((prev) =>
        prev.map((m) =>
          m.uid === memberUid ? { ...m, assignedCandidateIds: candidateIds } : m
        )
      );
    } catch (err) {
      setCompanyError(
        extractFriendlyFirestoreError(err, 'Failed to update assigned candidates.')
      );
    }
  };

  const removeMember = async (memberUid: string) => {
    if (!activeCompany || actualRole !== 'admin' || memberUid === user?.uid) return;
    try {
      await removeCompanyMember(activeCompany.companyId, memberUid);
      setMembers((prev) => prev.filter((m) => m.uid !== memberUid));
    } catch (err) {
      setCompanyError(extractFriendlyFirestoreError(err, 'Failed to remove team member.'));
    }
  };

  const recordCompanyAudit = async (evt: AuditEvent) => {
    if (!user || !activeCompany || !activeMembership) return;
    try {
      await appendCompanyAuditLog(
        activeCompany.companyId,
        user.uid,
        activeMembership.displayName,
        activeMembership.role,
        evt
      );
    } catch {
      // non-fatal audit append
    }
  };

  return (
    <CompanyContext.Provider
      value={{
        isLoadingCompany,
        companyError,
        clearCompanyError: () => setCompanyError(null),
        companies,
        activeCompany,
        activeMembership,
        members,
        invites,
        pendingUserInvites,
        companyAuditLogs,
        actualRole,
        effectiveRole,
        previewRole,
        setPreviewRole,
        permissions,
        isRealCompanyActive,
        isBootstrapAdmin,
        hasSuspendedMembership,
        billingSubscription,
        usagePeriod,
        usageHistory,
        invoices,
        isSavingBilling,
        billingError,
        clearBillingError: () => setBillingError(null),
        changeCompanyPlan,
        updateBillingDetails,
        markInvoiceStatus,
        recordUsageMetric,
        checkQuota,
        refreshCompanyContext,
        switchCompany,
        createCompany,
        updateCompanyDetails,
        inviteTeamMember,
        lookupInviteByReference,
        acceptInvite,
        revokeInvite,
        changeMemberRole,
        changeMemberStatus,
        assignCandidatesToMember,
        removeMember,
        recordCompanyAudit,
      }}
    >
      {children}
    </CompanyContext.Provider>
  );
};

export function useCompany(): CompanyContextValue {
  const ctx = useContext(CompanyContext);
  if (!ctx) {
    throw new Error('useCompany must be used within a CompanyProvider');
  }
  return ctx;
}
