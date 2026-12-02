import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshCw, Search } from 'lucide-react';
import type { AuditLogRecord } from '../../shared/types.ts';
import { fetchAuditLogs } from '../lib/api.ts';
import { AlertIcon, StatusBadge } from '../components/ThemePrimitives.tsx';

export function AuditPage() {
  const [logs, setLogs] = useState<AuditLogRecord[]>([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchAuditLogs();
      setLogs(res.audit_logs);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to load S3 audit trail.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const filteredLogs = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return logs;
    return logs.filter(
      (log) =>
        log.audit_id.toLowerCase().includes(q) ||
        log.action.toLowerCase().includes(q) ||
        log.actor_role.toLowerCase().includes(q) ||
        log.entity_id.toLowerCase().includes(q) ||
        log.detail.toLowerCase().includes(q)
    );
  }, [logs, query]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1.5">
          <p className="text-xs text-ink-muted">
            S3 Approval &amp; Audit · Persisted on server in data/dataset.json
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-ink">
            Audit Trail (S3)
          </h1>
          <p className="text-sm text-ink-secondary max-w-2xl">
            Append-only log of M0 runs, L3 escalations, validation rejections,
            pause toggles, approvals, rejections, and workflow state
            transitions.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadData()}
          disabled={loading}
          className="ds-btn-secondary inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium min-h-[44px] whitespace-nowrap shrink-0"
        >
          <RefreshCw
            className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          <span>Refresh Log</span>
        </button>
      </div>

      <div className="relative max-w-md">
        <Search
          className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
          aria-hidden="true"
        />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Filter by action, actor, ID, or detail..."
          className="ds-input w-full pl-9 pr-3 py-2 text-sm min-h-[44px]"
        />
      </div>

      {error && (
        <div
          role="alert"
          className="ds-alert-red px-4 py-3 text-sm flex items-center gap-2.5"
        >
          <AlertIcon tone="red" />
          <span className="text-ink">{error}</span>
        </div>
      )}

      <section className="ds-card overflow-hidden">
        {loading ? (
          <div className="p-6 space-y-3">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div key={idx} className="h-6 bg-raised rounded" />
            ))}
          </div>
        ) : filteredLogs.length === 0 ? (
          <div className="p-8 text-center text-sm text-ink-muted">
            No audit events recorded yet. Trigger an M0 run on the Reports page
            or approve/reject a draft on Approvals to populate the audit trail.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="ds-table">
              <thead>
                <tr>
                  <th className="py-3 pl-6 pr-3 w-40">Timestamp</th>
                  <th className="py-3 px-3 w-32">Actor</th>
                  <th className="py-3 px-3 w-52">Action</th>
                  <th className="py-3 px-3 w-36">Entity</th>
                  <th className="py-3 pl-3 pr-6">Detail</th>
                </tr>
              </thead>
              <tbody className="text-xs">
                {filteredLogs.map((log) => {
                  const isAlert =
                    log.action.includes('l3') ||
                    log.action.includes('rejected') ||
                    log.action.includes('denied');
                  const isApproved = log.action.includes('approved');
                  return (
                    <tr key={log.audit_id}>
                      <td className="py-3 pl-6 pr-3 font-mono text-ink-muted tabular-nums whitespace-nowrap align-top">
                        {new Date(log.timestamp).toLocaleString()}
                      </td>
                      <td className="py-3 px-3 font-mono text-ink-secondary whitespace-nowrap align-top">
                        {log.actor_role}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap align-top">
                        {isAlert ? (
                          <StatusBadge
                            tone="red"
                            label={log.action}
                            icon="alert"
                          />
                        ) : isApproved ? (
                          <StatusBadge
                            tone="green"
                            label={log.action}
                            icon="check"
                          />
                        ) : (
                          <span className="font-mono font-semibold text-ink">
                            {log.action}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3 font-mono text-accent whitespace-nowrap align-top">
                        {log.entity_id}
                      </td>
                      <td className="py-3 pl-3 pr-6 text-ink-secondary leading-relaxed align-top">
                        {log.detail}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
