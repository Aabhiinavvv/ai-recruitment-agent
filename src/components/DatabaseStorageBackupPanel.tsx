import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  Database,
  Download,
  HardDriveDownload,
  History,
  Lock,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import { useCompany } from '../contexts/CompanyContext';
import {
  exportBackupArchiveJson,
  parseAndVerifyBackupFile,
  verifyBackupChecksum,
  type ParsedBackupArchiveResult,
  type StorageIntegrityReport,
} from '../services/databaseBackupService';
import {
  BACKUP_RETENTION_PRESETS,
  DEFAULT_BACKUP_RETENTION_COUNT,
  type BackupTriggerType,
  type CompanyBackupSnapshotPayload,
  type CompanyDatabaseBackupRecord,
} from '../types/company';

export interface WorkspaceStorageSyncStatusProps {
  syncState: 'synced' | 'syncing' | 'error' | 'local';
  storageBackend: 'firestore' | 'local_preview';
  lastSyncedAt: string | null;
  storageRevision: number;
  error: string | null;
  lastBackupAt: string | null;
}

interface DatabaseStorageBackupPanelProps {
  candidatesCount: number;
  scheduledInterviewsCount: number;
  outreachDraftsCount: number;
  storageSyncStatus: WorkspaceStorageSyncStatusProps;
  backups: CompanyDatabaseBackupRecord[];
  isLoadingBackups: boolean;
  isCreatingBackup: boolean;
  isRestoringBackup: boolean;
  latestIntegrityReport: StorageIntegrityReport | null;
  onCreateBackup: (
    label?: string,
    triggerType?: BackupTriggerType
  ) => Promise<CompanyDatabaseBackupRecord | null>;
  onRestoreBackup: (
    snapshot: CompanyBackupSnapshotPayload,
    sourceLabel: string
  ) => Promise<{ restoredCandidates: number; restoredInterviews: number }>;
  onDeleteBackup: (backupId: string) => Promise<void>;
  onVerifyStorageIntegrity: () => Promise<StorageIntegrityReport>;
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

function formatTimestamp(iso?: string | null): string {
  if (!iso) return 'Not yet recorded';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getTriggerLabel(trigger: BackupTriggerType): string {
  if (trigger === 'scheduled') return 'Automated 24h';
  if (trigger === 'pre_restore') return 'Pre-Restore Safety';
  return 'Manual Snapshot';
}

export const DatabaseStorageBackupPanel: React.FC<DatabaseStorageBackupPanelProps> = ({
  candidatesCount,
  scheduledInterviewsCount,
  outreachDraftsCount,
  storageSyncStatus,
  backups,
  isLoadingBackups,
  isCreatingBackup,
  isRestoringBackup,
  latestIntegrityReport,
  onCreateBackup,
  onRestoreBackup,
  onDeleteBackup,
  onVerifyStorageIntegrity,
}) => {
  const { activeCompany, permissions, updateCompanyDetails } = useCompany();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [snapshotLabel, setSnapshotLabel] = useState<string>('');
  const [isVerifyingStorage, setIsVerifyingStorage] = useState<boolean>(false);
  const [verifiedMap, setVerifiedMap] = useState<Record<string, 'valid' | 'invalid'>>({});
  const [confirmRestoreBackupId, setConfirmRestoreBackupId] = useState<string | null>(null);
  const [confirmDeleteBackupId, setConfirmDeleteBackupId] = useState<string | null>(null);
  const [pendingArchiveImport, setPendingArchiveImport] =
    useState<ParsedBackupArchiveResult | null>(null);
  const [actionNotice, setActionNotice] = useState<{
    tone: 'success' | 'error';
    text: string;
  } | null>(null);
  const [isUpdatingPolicy, setIsUpdatingPolicy] = useState<boolean>(false);

  const autoBackupEnabled = activeCompany?.autoBackupEnabled ?? true;
  const backupRetentionCount =
    activeCompany?.backupRetentionCount ?? DEFAULT_BACKUP_RETENTION_COUNT;

  const handleCreateManualSnapshot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!permissions.canManageBackups) return;
    setActionNotice(null);
    try {
      const created = await onCreateBackup(snapshotLabel.trim() || undefined, 'manual');
      if (created) {
        setSnapshotLabel('');
        setActionNotice({
          tone: 'success',
          text: `Saved immutable backup "${created.label}" (${formatBytes(created.approxBytes)}, SHA-256 ${created.checksumSha256.slice(0, 12)}...).`,
        });
      }
    } catch (err) {
      setActionNotice({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Could not create database backup.',
      });
    }
  };

  const handleRunIntegrityCheck = async () => {
    setIsVerifyingStorage(true);
    setActionNotice(null);
    try {
      const report = await onVerifyStorageIntegrity();
      const nextMap: Record<string, 'valid' | 'invalid'> = {};
      backups.forEach((b) => {
        nextMap[b.backupId] = report.corruptedBackupIds.includes(b.backupId)
          ? 'invalid'
          : 'valid';
      });
      setVerifiedMap(nextMap);
      setActionNotice({
        tone: report.healthy ? 'success' : 'error',
        text: report.summary,
      });
    } catch (err) {
      setActionNotice({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Storage integrity verification failed.',
      });
    } finally {
      setIsVerifyingStorage(false);
    }
  };

  const handleVerifySingleBackup = async (backup: CompanyDatabaseBackupRecord) => {
    const res = await verifyBackupChecksum(backup);
    setVerifiedMap((prev) => ({
      ...prev,
      [backup.backupId]: res.valid ? 'valid' : 'invalid',
    }));
  };

  const handleConfirmRestore = async (backup: CompanyDatabaseBackupRecord) => {
    if (!permissions.canRestoreBackups) return;
    setActionNotice(null);
    try {
      const res = await onRestoreBackup(backup.snapshot, backup.label);
      setConfirmRestoreBackupId(null);
      setActionNotice({
        tone: 'success',
        text: `Restored ${res.restoredCandidates} candidates and ${res.restoredInterviews} interviews from "${backup.label}". A pre-restore safety backup was saved automatically.`,
      });
    } catch (err) {
      setActionNotice({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Database restore failed.',
      });
    }
  };

  const handleArchiveFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setActionNotice(null);
    try {
      const text = await file.text();
      const parsed = await parseAndVerifyBackupFile(text);
      setPendingArchiveImport(parsed);
    } catch (err) {
      setActionNotice({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Unable to read selected backup file.',
      });
    }
  };

  const handleConfirmArchiveImportRestore = async () => {
    if (
      !pendingArchiveImport?.checksumVerified ||
      !pendingArchiveImport.snapshot ||
      !permissions.canRestoreBackups
    ) {
      return;
    }
    setActionNotice(null);
    try {
      const res = await onRestoreBackup(
        pendingArchiveImport.snapshot,
        `Imported JSON (${pendingArchiveImport.label})`
      );
      setPendingArchiveImport(null);
      setActionNotice({
        tone: 'success',
        text: `Restored ${res.restoredCandidates} candidates and ${res.restoredInterviews} interviews from verified archive file.`,
      });
    } catch (err) {
      setActionNotice({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Archive restore failed.',
      });
    }
  };

  const handleUpdateBackupPolicy = async (updates: {
    autoBackupEnabled?: boolean;
    backupRetentionCount?: number;
  }) => {
    if (!permissions.canManageCompany) return;
    setIsUpdatingPolicy(true);
    try {
      await updateCompanyDetails(updates);
      setActionNotice({
        tone: 'success',
        text: 'Updated automated database backup schedule and retention cap.',
      });
    } catch (err) {
      setActionNotice({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Could not update backup policy.',
      });
    } finally {
      setIsUpdatingPolicy(false);
    }
  };

  const syncToneClass =
    storageSyncStatus.syncState === 'error'
      ? 'text-rose-700'
      : storageSyncStatus.syncState === 'syncing'
        ? 'text-indigo-700'
        : 'text-emerald-700';

  const syncLabel =
    storageSyncStatus.syncState === 'error'
      ? 'Sync attention needed'
      : storageSyncStatus.syncState === 'syncing'
        ? 'Synchronizing to Firestore'
        : storageSyncStatus.storageBackend === 'firestore'
          ? 'Synced to Cloud Firestore'
          : 'Local Browser Persistence';

  return (
    <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-2xs">
      {/* Header */}
      <div className="px-6 py-4 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <Database className="w-5 h-5 text-indigo-700 mt-0.5 shrink-0" />
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Reliable Database Storage &amp; Point-in-Time Backups
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Durable multi-collection Firestore persistence with SHA-256 verified immutable
              snapshots, offline archive export, and Admin rollback.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div className="text-right">
            <div className={`text-xs font-semibold ${syncToneClass}`}>{syncLabel}</div>
            <div className="text-[11px] text-slate-500 tabular-nums">
              Rev #{storageSyncStatus.storageRevision} ·{' '}
              {formatTimestamp(storageSyncStatus.lastSyncedAt)}
            </div>
          </div>
          <button
            type="button"
            onClick={() => void handleRunIntegrityCheck()}
            disabled={isVerifyingStorage}
            className="px-3 py-1.5 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isVerifyingStorage ? 'animate-spin' : ''}`} />
            <span>{isVerifyingStorage ? 'Verifying...' : 'Run Integrity Check'}</span>
          </button>
        </div>
      </div>

      <div className="p-6 space-y-5">
        {storageSyncStatus.error && (
          <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{storageSyncStatus.error}</span>
          </div>
        )}

        {actionNotice && (
          <div
            className={`p-3 rounded-xl border text-xs flex items-center justify-between gap-2 ${
              actionNotice.tone === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-rose-50 border-rose-200 text-rose-900'
            }`}
          >
            <div className="flex items-center gap-2">
              {actionNotice.tone === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-700" />
              ) : (
                <AlertTriangle className="w-4 h-4 shrink-0 text-rose-700" />
              )}
              <span>{actionNotice.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setActionNotice(null)}
              className="text-[11px] font-semibold underline cursor-pointer shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Storage Metrics */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl">
            <div className="text-[11px] font-medium text-slate-500 uppercase tracking-wide">
              Candidates Persisted
            </div>
            <div className="text-xl font-bold text-slate-900 tabular-nums mt-1">
              {candidatesCount}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              Synced by diff-hash per profile
            </div>
          </div>

          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl">
            <div className="text-[11px] font-medium text-slate-500 uppercase tracking-wide">
              Interviews &amp; Outreach
            </div>
            <div className="text-xl font-bold text-slate-900 tabular-nums mt-1">
              {scheduledInterviewsCount} / {outreachDraftsCount}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              Schedules &amp; brief synced live
            </div>
          </div>

          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl">
            <div className="text-[11px] font-medium text-slate-500 uppercase tracking-wide">
              Immutable Backups
            </div>
            <div className="text-xl font-bold text-slate-900 tabular-nums mt-1">
              {backups.length} / {backupRetentionCount}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              Last: {formatTimestamp(backups[0]?.createdAt || storageSyncStatus.lastBackupAt)}
            </div>
          </div>

          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl">
            <div className="text-[11px] font-medium text-slate-500 uppercase tracking-wide">
              Integrity Status
            </div>
            <div
              className={`text-sm font-bold mt-1.5 ${
                latestIntegrityReport
                  ? latestIntegrityReport.healthy
                    ? 'text-emerald-700'
                    : 'text-rose-700'
                  : 'text-slate-900'
              }`}
            >
              {latestIntegrityReport
                ? latestIntegrityReport.healthy
                  ? `Verified (${latestIntegrityReport.latencyMs}ms)`
                  : 'Check Alert'
                : 'SHA-256 Protected'}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              Write-once tamper detection
            </div>
          </div>
        </div>

        {/* Interviewer Restricted Read-Only Notice */}
        {!permissions.canManageBackups ? (
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl flex items-start gap-2.5 text-xs text-slate-700">
            <Lock className="w-4 h-4 text-slate-500 mt-0.5 shrink-0" />
            <div>
              <span className="font-semibold text-slate-900">
                Database backups restricted to Recruiters and Admins.
              </span>{' '}
              Point-in-time snapshots include full company candidate PII and pipeline dossiers.
              Contact a Company Admin to export or restore a snapshot.
            </div>
          </div>
        ) : (
          <>
            {/* Automated Policy + Snapshot Action Row */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Automated Backup Schedule & Retention */}
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-indigo-700" />
                    <span className="text-xs font-bold text-slate-900">
                      Automated Checkpoint Policy
                    </span>
                  </div>
                  <span className="text-[11px] text-slate-500">
                    {permissions.canManageCompany ? 'Admin editable' : 'Admin managed'}
                  </span>
                </div>

                <p className="text-xs text-slate-600">
                  Captures an automatic SHA-256 verified database snapshot every 24 hours and
                  always records a pre-restore safety snapshot before any rollback.
                </p>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <label className="flex items-center gap-2 text-xs text-slate-800 font-medium cursor-pointer">
                    <input
                      type="checkbox"
                      checked={autoBackupEnabled}
                      disabled={!permissions.canManageCompany || isUpdatingPolicy}
                      onChange={(e) =>
                        void handleUpdateBackupPolicy({
                          autoBackupEnabled: e.target.checked,
                        })
                      }
                      className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer disabled:opacity-50"
                    />
                    <span>Enable 24h auto-backups</span>
                  </label>

                  <div className="flex items-center gap-1.5 text-xs text-slate-700">
                    <span className="text-slate-500">Retain last</span>
                    <select
                      value={backupRetentionCount}
                      disabled={!permissions.canManageCompany || isUpdatingPolicy}
                      onChange={(e) =>
                        void handleUpdateBackupPolicy({
                          backupRetentionCount: Number(e.target.value),
                        })
                      }
                      className="px-2 py-1 bg-white border border-slate-200 rounded-lg text-xs font-semibold text-slate-800 cursor-pointer disabled:opacity-50"
                    >
                      {BACKUP_RETENTION_PRESETS.map((n) => (
                        <option key={n} value={n}>
                          {n} snapshots
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {/* Manual Snapshot & Archive Controls */}
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Archive className="w-4 h-4 text-indigo-700" />
                    <span className="text-xs font-bold text-slate-900">
                      Snapshot &amp; Portable Archive Controls
                    </span>
                  </div>
                  <span className="text-[11px] text-slate-500 tabular-nums">
                    SHA-256 signed
                  </span>
                </div>

                <form
                  onSubmit={(e) => void handleCreateManualSnapshot(e)}
                  className="flex flex-col sm:flex-row gap-2"
                >
                  <input
                    type="text"
                    value={snapshotLabel}
                    onChange={(e) => setSnapshotLabel(e.target.value)}
                    placeholder="Snapshot label (e.g., Pre-final-offers)"
                    maxLength={120}
                    className="flex-1 px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs text-slate-800 placeholder:text-slate-400"
                  />
                  <button
                    type="submit"
                    disabled={isCreatingBackup}
                    className="px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                  >
                    {isCreatingBackup ? 'Capturing...' : 'Create Backup Snapshot'}
                  </button>
                </form>

                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  <button
                    type="button"
                    disabled={backups.length === 0}
                    onClick={() => {
                      if (backups[0]) exportBackupArchiveJson(backups[0]);
                    }}
                    className="px-3 py-1.5 bg-white hover:bg-slate-100 border border-slate-200 text-xs font-semibold text-slate-700 rounded-lg flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40"
                  >
                    <HardDriveDownload className="w-3.5 h-3.5" />
                    <span>Download Latest .json Archive</span>
                  </button>

                  {permissions.canRestoreBackups && (
                    <>
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="application/json,.json"
                        onChange={(e) => void handleArchiveFileSelected(e)}
                        className="hidden"
                      />
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="px-3 py-1.5 bg-white hover:bg-slate-100 border border-slate-200 text-xs font-semibold text-slate-700 rounded-lg flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        <span>Verify &amp; Restore from .json</span>
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>

            {/* Verified JSON Archive Import Preview */}
            {pendingArchiveImport && (
              <div
                className={`p-4 rounded-xl border space-y-2.5 text-xs ${
                  pendingArchiveImport.checksumVerified
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                    : 'bg-rose-50 border-rose-200 text-rose-950'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="font-bold">
                      {pendingArchiveImport.checksumVerified
                        ? `Verified Archive Ready to Restore: ${pendingArchiveImport.label}`
                        : `Archive Verification Blocked: ${pendingArchiveImport.label}`}
                    </div>
                    {pendingArchiveImport.checksumVerified && pendingArchiveImport.snapshot ? (
                      <div className="text-[11px] mt-1 tabular-nums">
                        Contains {pendingArchiveImport.snapshot.candidates.length} candidates,{' '}
                        {pendingArchiveImport.snapshot.scheduledInterviews.length} interviews, and{' '}
                        {pendingArchiveImport.snapshot.outreachQueue.length} outreach drafts ·
                        SHA-256 <code className="font-mono">{pendingArchiveImport.computedChecksum?.slice(0, 16)}...</code> matched.
                      </div>
                    ) : (
                      <div className="text-[11px] mt-1">
                        {pendingArchiveImport.error ||
                          'Checksum verification failed; archive restore prevented.'}
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {pendingArchiveImport.checksumVerified && (
                      <button
                        type="button"
                        disabled={isRestoringBackup}
                        onClick={() => void handleConfirmArchiveImportRestore()}
                        className="px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white font-semibold rounded-lg whitespace-nowrap cursor-pointer disabled:opacity-50"
                      >
                        {isRestoringBackup ? 'Restoring...' : 'Restore Verified Archive'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setPendingArchiveImport(null)}
                      className="px-2.5 py-1.5 bg-white border border-slate-200 text-slate-700 font-semibold rounded-lg cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Point-in-Time Backups Table */}
            <div className="border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <History className="w-4 h-4 text-slate-600" />
                  <h4 className="text-xs font-bold text-slate-900">
                    Point-in-Time Database Snapshots
                  </h4>
                </div>
                <span className="text-[11px] text-slate-500 tabular-nums">
                  {isLoadingBackups ? 'Loading snapshots...' : `${backups.length} snapshots stored`}
                </span>
              </div>

              {backups.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500">
                  No snapshots captured yet. Create your first manual snapshot above or wait for
                  the next automated 24h checkpoint.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50/70 border-b border-slate-200 text-slate-600">
                        <th className="p-3 font-semibold">Snapshot Label / Trigger</th>
                        <th className="p-3 font-semibold">Created</th>
                        <th className="p-3 font-semibold">Records</th>
                        <th className="p-3 font-semibold">Size</th>
                        <th className="p-3 font-semibold">SHA-256 Digest</th>
                        <th className="p-3 font-semibold text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {backups.map((b) => {
                        const verifyStatus = verifiedMap[b.backupId];
                        const isConfirmingRestore = confirmRestoreBackupId === b.backupId;
                        const isConfirmingDelete = confirmDeleteBackupId === b.backupId;
                        return (
                          <React.Fragment key={b.backupId}>
                            <tr className="hover:bg-slate-50/50">
                              <td className="p-3">
                                <div className="font-semibold text-slate-900">{b.label}</div>
                                <div className="text-[11px] text-slate-500">
                                  {getTriggerLabel(b.triggerType)} · by {b.createdByName}
                                </div>
                              </td>
                              <td className="p-3 text-slate-700 tabular-nums whitespace-nowrap">
                                {formatTimestamp(b.createdAt || b.snapshot?.capturedAt)}
                              </td>
                              <td className="p-3 text-slate-700 tabular-nums whitespace-nowrap">
                                {b.counts.candidates} cand · {b.counts.interviews} int ·{' '}
                                {b.counts.outreachDrafts} mail
                              </td>
                              <td className="p-3 text-slate-700 tabular-nums whitespace-nowrap">
                                {formatBytes(b.approxBytes)}
                              </td>
                              <td className="p-3 whitespace-nowrap">
                                <div className="flex items-center gap-2">
                                  <code className="text-[11px] font-mono text-slate-600">
                                    {b.checksumSha256.slice(0, 12)}...
                                  </code>
                                  <button
                                    type="button"
                                    onClick={() => void handleVerifySingleBackup(b)}
                                    className={`text-[11px] font-semibold cursor-pointer ${
                                      verifyStatus === 'valid'
                                        ? 'text-emerald-700'
                                        : verifyStatus === 'invalid'
                                          ? 'text-rose-700'
                                          : 'text-indigo-700 hover:text-indigo-900'
                                    }`}
                                  >
                                    {verifyStatus === 'valid'
                                      ? 'Valid'
                                      : verifyStatus === 'invalid'
                                        ? 'Corrupted'
                                        : 'Verify'}
                                  </button>
                                </div>
                              </td>
                              <td className="p-3 text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => exportBackupArchiveJson(b)}
                                    title="Download JSON backup archive"
                                    className="px-2 py-1 bg-white hover:bg-slate-100 border border-slate-200 rounded-md text-[11px] font-semibold text-slate-700 inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    <Download className="w-3 h-3" />
                                    <span>Export</span>
                                  </button>

                                  {permissions.canRestoreBackups && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setConfirmDeleteBackupId(null);
                                        setConfirmRestoreBackupId(
                                          isConfirmingRestore ? null : b.backupId
                                        );
                                      }}
                                      className="px-2 py-1 bg-white hover:bg-indigo-50 border border-slate-200 rounded-md text-[11px] font-semibold text-indigo-700 inline-flex items-center gap-1 cursor-pointer"
                                    >
                                      <RotateCcw className="w-3 h-3" />
                                      <span>Restore</span>
                                    </button>
                                  )}

                                  {permissions.canDeleteBackups && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setConfirmRestoreBackupId(null);
                                        setConfirmDeleteBackupId(
                                          isConfirmingDelete ? null : b.backupId
                                        );
                                      }}
                                      title="Delete backup"
                                      className="p-1 text-slate-400 hover:text-rose-700 rounded-md cursor-pointer"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>

                            {isConfirmingRestore && permissions.canRestoreBackups && (
                              <tr>
                                <td
                                  colSpan={6}
                                  className="px-4 py-3 bg-amber-50 border-t border-amber-200"
                                >
                                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-amber-950">
                                    <span>
                                      Restore workspace to <strong>{b.label}</strong> (
                                      {b.counts.candidates} candidates, {b.counts.interviews}{' '}
                                      interviews)? A pre-restore safety backup of current state is
                                      saved first.
                                    </span>
                                    <div className="flex items-center gap-2 shrink-0">
                                      <button
                                        type="button"
                                        disabled={isRestoringBackup}
                                        onClick={() => void handleConfirmRestore(b)}
                                        className="px-3 py-1 bg-amber-700 hover:bg-amber-800 text-white font-semibold rounded-md whitespace-nowrap cursor-pointer disabled:opacity-50"
                                      >
                                        {isRestoringBackup ? 'Restoring...' : 'Confirm Restore'}
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setConfirmRestoreBackupId(null)}
                                        className="px-2.5 py-1 bg-white border border-amber-300 text-amber-900 font-semibold rounded-md cursor-pointer"
                                      >
                                        Cancel
                                      </button>
                                    </div>
                                  </div>
                                </td>
                              </tr>
                            )}

                            {isConfirmingDelete && permissions.canDeleteBackups && (
                              <tr>
                                <td
                                  colSpan={6}
                                  className="px-4 py-3 bg-rose-50 border-t border-rose-200"
                                >
                                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-rose-950">
                                    <span>
                                      Permanently delete backup snapshot <strong>{b.label}</strong>?
                                    </span>
                                    <div className="flex items-center gap-2 shrink-0">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          void onDeleteBackup(b.backupId).then(() =>
                                            setConfirmDeleteBackupId(null)
                                          );
                                        }}
                                        className="px-3 py-1 bg-rose-700 hover:bg-rose-800 text-white font-semibold rounded-md whitespace-nowrap cursor-pointer"
                                      >
                                        Confirm Delete
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setConfirmDeleteBackupId(null)}
                                        className="px-2.5 py-1 bg-white border border-rose-300 text-rose-900 font-semibold rounded-md cursor-pointer"
                                      >
                                        Cancel
                                      </button>
                                    </div>
                                  </div>
                                </td>
                              </tr>
                            )}
                          </React.Fragment>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
};
