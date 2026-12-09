import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Lock,
  RefreshCw,
  Search,
  Server,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useCompany } from '../contexts/CompanyContext';
import {
  downloadServerAuditExportApi,
  fetchServerAuditLogsApi,
  verifyServerAuditChainApi,
} from '../services/auditLogApi';
import {
  AUDIT_CATEGORY_META,
  type AuditCategory,
  type AuditSeverity,
  type ServerAuditChainIntegrityReport,
  type ServerAuditLogEntry,
  type ServerAuditQueryResponse,
} from '../types/audit';

interface ServerAuditLogPanelProps {
  refreshNonce?: number;
}

function formatUtcAndLocal(iso: string): { utcLabel: string; localLabel: string } {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) {
    return { utcLabel: iso, localLabel: iso };
  }
  const utcLabel = `${d.toISOString().slice(0, 19).replace('T', ' ')} UTC`;
  const localLabel = d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  return { utcLabel, localLabel };
}

function getSeverityToneClass(severity: AuditSeverity): string {
  if (severity === 'critical') return 'text-rose-700 font-bold';
  if (severity === 'warning') return 'text-amber-700 font-semibold';
  return 'text-slate-700 font-medium';
}

export const ServerAuditLogPanel: React.FC<ServerAuditLogPanelProps> = ({
  refreshNonce = 0,
}) => {
  const { user } = useAuth();
  const { activeCompany, effectiveRole, actualRole } = useCompany();

  const canReadServerLogs =
    (actualRole === 'admin' || actualRole === 'recruiter') &&
    effectiveRole !== 'interviewer';

  const [ledgerData, setLedgerData] = useState<ServerAuditQueryResponse | null>(null);
  const [integrityOverride, setIntegrityOverride] =
    useState<ServerAuditChainIntegrityReport | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isVerifying, setIsVerifying] = useState<boolean>(false);
  const [isExporting, setIsExporting] = useState<'csv' | 'json' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [searchInput, setSearchInput] = useState<string>('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [severityFilter, setSeverityFilter] = useState<string>('all');
  const [sourceFilter, setSourceFilter] = useState<string>('all');
  const [expandedEntryId, setExpandedEntryId] = useState<string | null>(null);

  const loadLogs = useCallback(async () => {
    if (!user || !canReadServerLogs) return;
    setIsLoading(true);
    setError(null);
    try {
      const freshToken = await user.getIdToken();
      const data = await fetchServerAuditLogsApi({
        token: freshToken,
        companyId: activeCompany?.companyId || null,
        search: searchInput,
        category: categoryFilter,
        severity: severityFilter,
        source: sourceFilter,
        limit: 120,
      });
      setLedgerData(data);
      setIntegrityOverride(data.integrity);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to load server-side audit logs.'
      );
    } finally {
      setIsLoading(false);
    }
  }, [
    user,
    canReadServerLogs,
    activeCompany?.companyId,
    searchInput,
    categoryFilter,
    severityFilter,
    sourceFilter,
  ]);

  useEffect(() => {
    void loadLogs();
  }, [loadLogs, refreshNonce]);

  const handleVerifyChain = async () => {
    if (!user || !canReadServerLogs) return;
    setIsVerifying(true);
    setError(null);
    setNotice(null);
    try {
      const freshToken = await user.getIdToken();
      const report = await verifyServerAuditChainApi({
        token: freshToken,
        companyId: activeCompany?.companyId || null,
      });
      setIntegrityOverride(report);
      setNotice(
        report.valid
          ? `Cryptographic SHA-256 chain verified: ${report.verifiedEntries}/${report.totalEntries} server entries intact.`
          : `Chain verification warning at sequence #${report.brokenAtSequence}: ${report.brokenReason || 'Digest mismatch'}`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Chain verification failed.');
    } finally {
      setIsVerifying(false);
    }
  };

  const handleExport = async (format: 'csv' | 'json') => {
    if (!user || !canReadServerLogs) return;
    setIsExporting(format);
    setError(null);
    setNotice(null);
    try {
      const freshToken = await user.getIdToken();
      await downloadServerAuditExportApi({
        token: freshToken,
        companyId: activeCompany?.companyId || null,
        format,
      });
      setNotice(`Downloaded compliance server audit export (${format.toUpperCase()}).`);
      void loadLogs();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Audit export failed.');
    } finally {
      setIsExporting(null);
    }
  };

  const integrity = integrityOverride || ledgerData?.integrity || null;
  const entries: ServerAuditLogEntry[] = ledgerData?.entries || [];
  const warningOrCriticalCount =
    (ledgerData?.severityCounts?.warning || 0) + (ledgerData?.severityCounts?.critical || 0);
  const serverRouteCount = entries.filter((e) => e.source === 'server_route').length;

  return (
    <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-2xs">
      {/* Header */}
      <div className="px-6 py-4 bg-slate-50 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <Server className="w-5 h-5 text-indigo-700 mt-0.5 shrink-0" />
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Tamper-Evident Server-Side Audit Log
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Express-stamped, SHA-256 hash-chained compliance ledger verified against active
              company roles.
            </p>
          </div>
        </div>

        {canReadServerLogs && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleVerifyChain()}
              disabled={isVerifying}
              className="px-3 py-1.5 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-indigo-700" />
              <span>{isVerifying ? 'Verifying...' : 'Verify Hash Chain'}</span>
            </button>

            <button
              type="button"
              onClick={() => void handleExport('csv')}
              disabled={isExporting !== null || !ledgerData?.totalInLedger}
              className="px-3 py-1.5 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>{isExporting === 'csv' ? 'Exporting...' : 'Export CSV'}</span>
            </button>

            <button
              type="button"
              onClick={() => void handleExport('json')}
              disabled={isExporting !== null || !ledgerData?.totalInLedger}
              className="px-3 py-1.5 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{isExporting === 'json' ? 'Exporting...' : 'Export Signed JSON'}</span>
            </button>

            <button
              type="button"
              onClick={() => void loadLogs()}
              disabled={isLoading}
              title="Refresh server ledger"
              className="p-1.5 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg text-slate-700 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        )}
      </div>

      <div className="p-6 space-y-5">
        {!canReadServerLogs ? (
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl flex items-start gap-2.5 text-xs text-slate-700">
            <Lock className="w-4 h-4 text-slate-500 mt-0.5 shrink-0" />
            <div>
              <span className="font-semibold text-slate-900">
                Server audit log inspection requires Recruiter or Admin access.
              </span>{' '}
              Your evaluation actions continue to be recorded securely on the server, while reading
              and exporting company-wide audit records is restricted to Recruiters and Admins.
            </div>
          </div>
        ) : (
          <>
            {error && (
              <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{error}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setError(null)}
                  className="text-[11px] font-semibold underline cursor-pointer"
                >
                  Dismiss
                </button>
              </div>
            )}

            {notice && (
              <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-900 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-700" />
                  <span>{notice}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setNotice(null)}
                  className="text-[11px] font-semibold underline cursor-pointer"
                >
                  Dismiss
                </button>
              </div>
            )}

            {/* Ledger KPI Summary */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl">
                <div className="text-[11px] font-medium text-slate-500 uppercase tracking-wide">
                  Server Ledger Events
                </div>
                <div className="text-xl font-bold text-slate-900 tabular-nums mt-1">
                  {ledgerData?.totalInLedger ?? 0}
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                  Sequence #{integrity?.latestSequence ?? 0} head
                </div>
              </div>

              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl">
                <div className="text-[11px] font-medium text-slate-500 uppercase tracking-wide">
                  SHA-256 Chain Status
                </div>
                <div
                  className={`text-sm font-bold mt-1.5 ${
                    integrity?.valid !== false ? 'text-emerald-700' : 'text-rose-700'
                  }`}
                >
                  {integrity?.valid !== false ? 'Cryptographically Intact' : 'Chain Alert'}
                </div>
                <div className="text-[11px] font-mono text-slate-500 mt-0.5 truncate">
                  {integrity?.headHash ? `${integrity.headHash.slice(0, 14)}...` : 'Awaiting events'}
                </div>
              </div>

              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl">
                <div className="text-[11px] font-medium text-slate-500 uppercase tracking-wide">
                  Governance &amp; Alerts
                </div>
                <div className="text-xl font-bold text-slate-900 tabular-nums mt-1">
                  {warningOrCriticalCount}
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                  {ledgerData?.severityCounts?.critical || 0} critical ·{' '}
                  {ledgerData?.severityCounts?.warning || 0} warning
                </div>
              </div>

              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl">
                <div className="text-[11px] font-medium text-slate-500 uppercase tracking-wide">
                  Filtered Server Captures
                </div>
                <div className="text-xl font-bold text-slate-900 tabular-nums mt-1">
                  {entries.length}
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                  {serverRouteCount} direct route hooks
                </div>
              </div>
            </div>

            {/* Filter & Search Bar */}
            <div className="flex flex-col md:flex-row gap-2.5">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Search action, actor email, subject, or endpoint..."
                  className="w-full pl-8 pr-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs text-slate-800 placeholder:text-slate-400"
                />
              </div>

              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                aria-label="Filter by audit category"
                className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-700 cursor-pointer"
              >
                <option value="all">All Categories</option>
                {(Object.keys(AUDIT_CATEGORY_META) as AuditCategory[]).map((cat) => (
                  <option key={cat} value={cat}>
                    {AUDIT_CATEGORY_META[cat].label}
                  </option>
                ))}
              </select>

              <select
                value={severityFilter}
                onChange={(e) => setSeverityFilter(e.target.value)}
                aria-label="Filter by severity"
                className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-700 cursor-pointer"
              >
                <option value="all">All Severities</option>
                <option value="info">Info</option>
                <option value="warning">Warning</option>
                <option value="critical">Critical</option>
              </select>

              <select
                value={sourceFilter}
                onChange={(e) => setSourceFilter(e.target.value)}
                aria-label="Filter by event source"
                className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-700 cursor-pointer"
              >
                <option value="all">All Sources</option>
                <option value="server_route">Server Route Hook</option>
                <option value="client_action">Verified Client Action</option>
              </select>
            </div>

            {/* Server Audit Table */}
            <div className="border border-slate-200 rounded-xl overflow-hidden">
              <div className="overflow-x-auto max-h-[420px] overflow-y-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="sticky top-0 z-10">
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <th className="p-3 font-semibold">Seq / Time</th>
                      <th className="p-3 font-semibold">Verified Actor</th>
                      <th className="p-3 font-semibold">Category</th>
                      <th className="p-3 font-semibold">Action &amp; Subject</th>
                      <th className="p-3 font-semibold">Severity</th>
                      <th className="p-3 font-semibold text-right">Hash Chain</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {entries.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="p-6 text-center text-slate-500">
                          {isLoading
                            ? 'Querying server audit ledger...'
                            : 'No server audit records match your current filters.'}
                        </td>
                      </tr>
                    ) : (
                      entries.map((entry) => {
                        const { utcLabel, localLabel } = formatUtcAndLocal(entry.serverTimestamp);
                        const isExpanded = expandedEntryId === entry.entryId;
                        const catLabel =
                          AUDIT_CATEGORY_META[entry.category]?.label || entry.category;
                        return (
                          <React.Fragment key={entry.entryId}>
                            <tr className="hover:bg-slate-50/70 align-top">
                              <td className="p-3 whitespace-nowrap">
                                <div className="font-semibold text-slate-900 tabular-nums">
                                  #{entry.sequence} · {localLabel}
                                </div>
                                <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                                  {utcLabel}
                                </div>
                              </td>
                              <td className="p-3">
                                <div className="font-semibold text-slate-900">
                                  {entry.actorName}{' '}
                                  <span className="font-normal text-slate-500">
                                    ({entry.actorRole})
                                  </span>
                                </div>
                                <div className="text-[11px] text-slate-500">{entry.actorEmail}</div>
                              </td>
                              <td className="p-3 whitespace-nowrap">
                                <div className="text-slate-800 font-medium">{catLabel}</div>
                                <div className="text-[11px] text-slate-500">
                                  {entry.source === 'server_route'
                                    ? 'Server Route'
                                    : 'Verified Session'}
                                </div>
                              </td>
                              <td className="p-3 max-w-md">
                                <div className="text-slate-900 font-medium">{entry.action}</div>
                                <div className="text-[11px] text-slate-500 mt-0.5">
                                  Subject: {entry.subject}
                                  {entry.endpoint ? (
                                    <>
                                      {' '}
                                      · <span className="font-mono">{entry.httpMethod} {entry.endpoint}</span>
                                    </>
                                  ) : null}
                                </div>
                              </td>
                              <td className="p-3 whitespace-nowrap">
                                <span
                                  className={`text-[11px] uppercase tracking-wide ${getSeverityToneClass(
                                    entry.severity
                                  )}`}
                                >
                                  {entry.severity}
                                </span>
                              </td>
                              <td className="p-3 text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-2">
                                  <code className="text-[11px] font-mono text-slate-600">
                                    {entry.entryHash.slice(0, 10)}...
                                  </code>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setExpandedEntryId(isExpanded ? null : entry.entryId)
                                    }
                                    className="text-[11px] font-semibold text-indigo-700 hover:text-indigo-900 cursor-pointer"
                                  >
                                    {isExpanded ? 'Hide' : 'Inspect'}
                                  </button>
                                </div>
                              </td>
                            </tr>

                            {isExpanded && (
                              <tr>
                                <td
                                  colSpan={6}
                                  className="px-4 py-3 bg-slate-50 border-t border-slate-100 text-[11px] text-slate-700"
                                >
                                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2 font-mono">
                                    <div>
                                      <span className="text-slate-500">Entry ID:</span>{' '}
                                      {entry.entryId}
                                    </div>
                                    <div>
                                      <span className="text-slate-500">Actor UID:</span>{' '}
                                      {entry.actorUid}
                                    </div>
                                    <div className="break-all">
                                      <span className="text-slate-500">Prev SHA-256:</span>{' '}
                                      {entry.previousHash}
                                    </div>
                                    <div className="break-all">
                                      <span className="text-slate-500">Entry SHA-256:</span>{' '}
                                      {entry.entryHash}
                                    </div>
                                    <div>
                                      <span className="text-slate-500">Client IP:</span>{' '}
                                      {entry.ipAddress || 'n/a'}
                                    </div>
                                    <div className="truncate">
                                      <span className="text-slate-500">User-Agent:</span>{' '}
                                      {entry.userAgent || 'n/a'}
                                    </div>
                                    {entry.metadata && (
                                      <div className="md:col-span-2 break-all">
                                        <span className="text-slate-500">Metadata:</span>{' '}
                                        {JSON.stringify(entry.metadata)}
                                      </div>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            )}
                          </React.Fragment>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
