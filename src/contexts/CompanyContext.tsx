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
  type CompanyInvite,
  type CompanyMember,
  type CompanyMemberStatus,
  type CompanyRole,
  type CompanyWorkspace,
  type RolePermissions,
} from '../types/company';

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

  const loadCompanyDetails = useCallback(
    async (companyId: string, myRole: CompanyRole) => {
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
      } catch (err) {
        setCompanyError(
          extractFriendlyFirestoreError(err, 'Could not load company roster details.')
        );
      }
    },
    []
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
      return;
    }

    setIsLoadingCompany(true);
    setCompanyError(null);
    try {
      const ctx = await discoverUserCompanyContext(user);
      setMemberships(ctx.memberships);
      setCompanies(ctx.companies);
      setPendingUserInvites(ctx.pendingInvites);
      setActiveCompanyId(ctx.activeCompanyId);

      if (ctx.activeCompanyId) {
        const myMembership = ctx.memberships.find(
          (m) => m.companyId === ctx.activeCompanyId && m.status === 'active'
        );
        if (myMembership) {
          await loadCompanyDetails(ctx.activeCompanyId, myMembership.role);
        }
      } else {
        setMembers([]);
        setInvites([]);
        setCompanyAuditLogs([]);
      }
    } catch (err) {
      setCompanyError(
        extractFriendlyFirestoreError(err, 'Could not sync company workspace from Firestore.')
      );
    } finally {
      setIsLoadingCompany(false);
    }
  }, [authReady, user, loadCompanyDetails]);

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
      const myMembership = memberships.find(
        (m) => m.companyId === companyId && m.status === 'active'
      );
      if (myMembership) {
        await loadCompanyDetails(companyId, myMembership.role);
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
