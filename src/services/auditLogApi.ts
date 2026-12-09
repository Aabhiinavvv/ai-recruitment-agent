import type {
  AuditCategory,
  AuditSeverity,
  ServerAuditChainIntegrityReport,
  ServerAuditLogEntry,
  ServerAuditQueryResponse,
} from '../types/audit';

export async function appendServerAuditLogApi(params: {
  token: string;
  companyId?: string | null;
  action: string;
  subject: string;
  category?: AuditCategory;
  severity?: AuditSeverity;
  metadata?: Record<string, unknown>;
}): Promise<ServerAuditLogEntry> {
  const resp = await fetch('/api/audit-logs', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${params.token}`,
    },
    body: JSON.stringify({
      companyId: params.companyId || undefined,
      action: params.action,
      subject: params.subject,
      category: params.category,
      severity: params.severity,
      metadata: params.metadata,
    }),
  });

  if (!resp.ok) {
    const err = await resp.json().catch(() => ({}));
    throw new Error(err.error || `Server audit append failed (${resp.status})`);
  }

  const data = (await resp.json()) as { entry: ServerAuditLogEntry };
  return data.entry;
}

export async function fetchServerAuditLogsApi(params: {
  token: string;
  companyId?: string | null;
  search?: string;
  category?: string;
  severity?: string;
  source?: string;
  actorRole?: string;
  limit?: number;
  offset?: number;
}): Promise<ServerAuditQueryResponse> {
  const qs = new URLSearchParams();
  if (params.companyId) qs.set('companyId', params.companyId);
  if (params.search?.trim()) qs.set('search', params.search.trim());
  if (params.category && params.category !== 'all') qs.set('category', params.category);
  if (params.severity && params.severity !== 'all') qs.set('severity', params.severity);
  if (params.source && params.source !== 'all') qs.set('source', params.source);
  if (params.actorRole && params.actorRole !== 'all') qs.set('actorRole', params.actorRole);
  if (typeof params.limit === 'number') qs.set('limit', String(params.limit));
  if (typeof params.offset === 'number') qs.set('offset', String(params.offset));

  const resp = await fetch(`/api/audit-logs?${qs.toString()}`, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${params.token}`,
    },
  });

  if (!resp.ok) {
    const err = await resp.json().catch(() => ({}));
    throw new Error(err.error || `Could not load server audit logs (${resp.status})`);
  }

  return resp.json() as Promise<ServerAuditQueryResponse>;
}

export async function verifyServerAuditChainApi(params: {
  token: string;
  companyId?: string | null;
}): Promise<ServerAuditChainIntegrityReport> {
  const qs = new URLSearchParams();
  if (params.companyId) qs.set('companyId', params.companyId);

  const resp = await fetch(`/api/audit-logs/verify?${qs.toString()}`, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${params.token}`,
    },
  });

  if (!resp.ok) {
    const err = await resp.json().catch(() => ({}));
    throw new Error(err.error || `Chain verification failed (${resp.status})`);
  }

  const data = (await resp.json()) as { integrity: ServerAuditChainIntegrityReport };
  return data.integrity;
}

export async function downloadServerAuditExportApi(params: {
  token: string;
  companyId?: string | null;
  format: 'csv' | 'json';
}): Promise<void> {
  const qs = new URLSearchParams();
  if (params.companyId) qs.set('companyId', params.companyId);
  qs.set('format', params.format);

  const resp = await fetch(`/api/audit-logs/export?${qs.toString()}`, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${params.token}`,
    },
  });

  if (!resp.ok) {
    const err = await resp.json().catch(() => ({}));
    throw new Error(err.error || `Audit export failed (${resp.status})`);
  }

  const blob = await resp.blob();
  const disposition = resp.headers.get('Content-Disposition') || '';
  const match = disposition.match(/filename="([^"]+)"/);
  const fallbackName = `server-audit-log-${new Date().toISOString().slice(0, 10)}.${params.format}`;
  const filename = match?.[1] || fallbackName;

  if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
  }
}
