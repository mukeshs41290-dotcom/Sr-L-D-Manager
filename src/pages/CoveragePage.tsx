import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshCw, ShieldAlert } from 'lucide-react';
import type { CoverageReport, KpiUnit } from '../../shared/types.ts';
import { fetchCoverageReport } from '../lib/api.ts';
import {
  AlertIcon,
  ApprovalLevelBadge,
  PassFailBadge,
  RagStatusBadge,
  StatusBadge,
} from '../components/ThemePrimitives.tsx';

function formatKpiValue(value: number | null, unit: KpiUnit): string {
  if (value === null) return 'Blocked';
  if (unit === 'percent') return `${value}%`;
  if (unit === 'days') return `${value} d`;
  if (unit === 'points') return `${value} pts`;
  if (unit === 'hours_per_month') return `${value} h/mo`;
  return String(value);
}

export function CoveragePage() {
  const [report, setReport] = useState<CoverageReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [workerFilter, setWorkerFilter] = useState<string>('ALL');
  const [resultFilter, setResultFilter] = useState<'ALL' | 'PASS' | 'FAIL'>(
    'ALL'
  );

  const loadCoverage = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchCoverageReport();
      setReport(data);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to load Step 16 coverage and audit report.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadCoverage();
  }, [loadCoverage]);

  const workerIds = useMemo(() => {
    if (!report) return [];
    return Array.from(new Set(report.dutyCoverage.map((d) => d.owner))).sort();
  }, [report]);

  const filteredDuties = useMemo(() => {
    if (!report) return [];
    return report.dutyCoverage.filter((row) => {
      if (workerFilter !== 'ALL' && row.owner !== workerFilter) return false;
      if (resultFilter === 'PASS' && !row.passed) return false;
      if (resultFilter === 'FAIL' && row.passed) return false;
      return true;
    });
  }, [report, workerFilter, resultFilter]);

  return (
    <div className="space-y-8">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1.5">
          <p className="text-xs text-ink-muted">
            Step 16 of 16 · Test, Audit &amp; Coverage · Fictional sample data
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-ink">
            Duty, KPI &amp; Audit Coverage
          </h1>
          <p className="text-sm text-ink-secondary max-w-3xl">
            Live server-side verification across all 32 duties (D01–D32), all 12
            KPIs (L01–L12), and the 14 Step 16 audit checks (T01–T14), alongside
            an honest list of what must be built before real production use.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadCoverage()}
          disabled={loading}
          className="ds-btn-primary inline-flex items-center gap-2 px-4 py-2 text-xs font-medium whitespace-nowrap shrink-0 min-h-[44px]"
        >
          <RefreshCw
            className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          <span>{loading ? 'Running Audit...' : 'Re-run Coverage Audit'}</span>
        </button>
      </div>

      {/* Error State */}
      {error && (
        <div
          role="alert"
          className="ds-alert-red p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-start gap-2.5 text-sm">
            <AlertIcon tone="red" />
            <span className="text-ink">{error}</span>
          </div>
          <button
            type="button"
            onClick={() => void loadCoverage()}
            className="ds-btn-secondary px-3 py-1.5 text-xs font-medium whitespace-nowrap self-start sm:self-auto min-h-[38px]"
          >
            Retry
          </button>
        </div>
      )}

      {/* Loading Skeleton */}
      {loading && !report && (
        <div
          className="space-y-6"
          aria-busy="true"
          aria-label="Loading coverage audit"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="ds-card-featured h-28 p-5 animate-pulse">
                <div className="h-3 w-24 bg-raised rounded mb-3" />
                <div className="h-6 w-20 bg-raised rounded" />
              </div>
            ))}
          </div>
          <div className="ds-card h-64 animate-pulse" />
        </div>
      )}

      {report && (
        <>
          {/* Summary KPI Strip */}
          <section
            aria-label="Coverage summary"
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
          >
            <div className="ds-card-featured p-5 space-y-2">
              <p className="text-xs font-medium text-ink-muted">
                Overall Audit Status
              </p>
              <div>
                <StatusBadge
                  tone={report.summary.allPassed ? 'green' : 'red'}
                  label={
                    report.summary.allPassed
                      ? 'PASS · All Covered'
                      : 'FAIL · Gaps Found'
                  }
                  icon={report.summary.allPassed ? 'check' : 'error'}
                />
              </div>
              <p className="font-mono text-xs text-ink-muted tabular-nums">
                Ran {new Date(report.executedAt).toLocaleTimeString()}
              </p>
            </div>

            <div className="ds-card-featured p-5 space-y-1.5">
              <p className="text-xs font-medium text-ink-muted">
                Duties Covered (D01–D32)
              </p>
              <p className="font-mono text-2xl font-bold tracking-tight text-ink tabular-nums">
                {report.summary.dutiesPassed} / {report.summary.dutiesTotal}
              </p>
              <p
                className={`text-xs font-medium ${
                  report.summary.dutiesPassed === report.summary.dutiesTotal
                    ? 'text-status-green'
                    : 'text-status-red'
                }`}
              >
                {report.summary.dutiesPassed === report.summary.dutiesTotal
                  ? 'PASS · Single owner & deliverable verified'
                  : 'FAIL · One or more duties failed'}
              </p>
            </div>

            <div className="ds-card-featured p-5 space-y-1.5">
              <p className="text-xs font-medium text-ink-muted">
                KPIs Verified (L01–L12)
              </p>
              <p className="font-mono text-2xl font-bold tracking-tight text-ink tabular-nums">
                {report.summary.kpisPassed} / {report.summary.kpisTotal}
              </p>
              <p
                className={`text-xs font-medium ${
                  report.summary.kpisPassed === report.summary.kpisTotal
                    ? 'text-status-green'
                    : 'text-status-red'
                }`}
              >
                {report.summary.kpisPassed === report.summary.kpisTotal
                  ? 'PASS · Exact T02 primary owners & S2 math'
                  : 'FAIL · KPI ownership or S2 mismatch'}
              </p>
            </div>

            <div className="ds-card-featured p-5 space-y-1.5">
              <p className="text-xs font-medium text-ink-muted">
                Step 16 Audit Checks (T01–T14)
              </p>
              <p className="font-mono text-2xl font-bold tracking-tight text-ink tabular-nums">
                {report.summary.auditPassed} / {report.summary.auditTotal}
              </p>
              <p
                className={`text-xs font-medium ${
                  report.summary.auditPassed === report.summary.auditTotal
                    ? 'text-status-green'
                    : 'text-status-red'
                }`}
              >
                {report.summary.auditPassed === report.summary.auditTotal
                  ? 'PASS · All 14 governance & safety checks'
                  : 'FAIL · Audit check failure detected'}
              </p>
            </div>
          </section>

          {/* Section 1: Duty Coverage Matrix (D01–D32) */}
          <section className="ds-card overflow-hidden">
            <div className="px-6 py-4 border-b border-subtle flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-ink">
                  Duty Coverage Matrix (D01–D32)
                </h2>
                <p className="text-xs text-ink-muted mt-0.5">
                  Every duty executed through its assigned worker (W01–W10) and
                  checked by the M0 ResultEnvelope validator.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <label className="sr-only" htmlFor="coverage-worker-filter">
                  Filter duties by worker
                </label>
                <select
                  id="coverage-worker-filter"
                  value={workerFilter}
                  onChange={(e) => setWorkerFilter(e.target.value)}
                  className="ds-input text-xs font-medium px-3 py-2 min-h-[40px]"
                >
                  <option value="ALL">All workers (32 duties)</option>
                  {workerIds.map((wid) => (
                    <option key={wid} value={wid}>
                      {wid} (
                      {report.dutyCoverage.filter((d) => d.owner === wid).length}{' '}
                      duties)
                    </option>
                  ))}
                </select>

                <div
                  role="group"
                  aria-label="Filter duties by test result"
                  className="inline-flex items-center p-1 bg-chrome rounded-lg border border-subtle gap-0.5"
                >
                  {(['ALL', 'PASS', 'FAIL'] as const).map((status) => (
                    <button
                      key={status}
                      type="button"
                      onClick={() => setResultFilter(status)}
                      aria-pressed={resultFilter === status}
                      className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors min-h-[34px] ${
                        resultFilter === status
                          ? 'bg-primary text-white'
                          : 'text-ink-secondary hover:text-ink hover:bg-raised'
                      }`}
                    >
                      {status}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {filteredDuties.length === 0 ? (
              <div className="p-8 text-center text-sm text-ink-muted">
                No duties match the selected filter.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="ds-table">
                  <thead>
                    <tr>
                      <th className="py-3 pl-6 pr-3 w-16">Duty</th>
                      <th className="py-3 px-3">Responsibility</th>
                      <th className="py-3 px-3 w-20">Owner</th>
                      <th className="py-3 px-3 w-24">Mode</th>
                      <th className="py-3 px-3 w-24">Level</th>
                      <th className="py-3 px-3 w-28">Test</th>
                      <th className="py-3 pl-3 pr-6">
                        Deliverable / Blocked Reason
                      </th>
                    </tr>
                  </thead>
                  <tbody className="text-sm">
                    {filteredDuties.map((row) => (
                      <tr key={row.duty_id}>
                        <td className="py-3 pl-6 pr-3 font-mono text-xs font-semibold text-accent tabular-nums align-top">
                          {row.duty_id}
                        </td>
                        <td className="py-3 px-3 text-ink align-top">
                          {row.duty}
                        </td>
                        <td className="py-3 px-3 font-mono text-xs font-semibold text-ink-secondary align-top">
                          {row.owner}
                        </td>
                        <td className="py-3 px-3 font-mono text-xs text-ink-secondary align-top">
                          {row.mode}
                        </td>
                        <td className="py-3 px-3 align-top">
                          <ApprovalLevelBadge level={row.level} />
                        </td>
                        <td className="py-3 px-3 align-top">
                          <PassFailBadge passed={row.passed} />
                        </td>
                        <td className="py-3 pl-3 pr-6 align-top">
                          <p className="font-mono text-xs text-ink">
                            {row.deliverable_or_reason}
                          </p>
                          <p className="text-xs text-ink-muted mt-0.5">
                            {row.evidence}
                          </p>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Section 2: KPI Coverage Matrix (L01–L12) */}
          <section className="ds-card overflow-hidden">
            <div className="px-6 py-4 border-b border-subtle">
              <h2 className="text-base font-semibold text-ink">
                KPI Coverage Matrix (L01–L12)
              </h2>
              <p className="text-xs text-ink-muted mt-0.5">
                Primary worker ownership verified against T02 and deterministic
                S2 server calculations (missing observations stay Blocked and
                are never estimated).
              </p>
            </div>

            <div className="overflow-x-auto">
              <table className="ds-table">
                <thead>
                  <tr>
                    <th className="py-3 pl-6 pr-3 w-16">KPI</th>
                    <th className="py-3 px-3">Metric</th>
                    <th className="py-3 px-3 w-24">Owner</th>
                    <th className="py-3 px-3 w-28">S2 Actual</th>
                    <th className="py-3 px-3 w-24">Target</th>
                    <th className="py-3 px-3 w-44">S2 Status</th>
                    <th className="py-3 px-3 w-28">Test</th>
                    <th className="py-3 pl-3 pr-6">Verification Evidence</th>
                  </tr>
                </thead>
                <tbody className="text-sm">
                  {report.kpiCoverage.map((kpi) => (
                    <tr key={kpi.kpi_id}>
                      <td className="py-3 pl-6 pr-3 font-mono text-xs font-semibold text-accent tabular-nums align-top">
                        {kpi.kpi_id}
                      </td>
                      <td className="py-3 px-3 align-top">
                        <p className="font-medium text-ink">{kpi.name}</p>
                        <p className="text-xs text-ink-muted">{kpi.formula}</p>
                      </td>
                      <td className="py-3 px-3 font-mono text-xs font-semibold text-ink-secondary align-top">
                        {kpi.owner}
                      </td>
                      <td className="py-3 px-3 font-mono text-xs font-semibold text-ink tabular-nums align-top">
                        {formatKpiValue(kpi.actual, kpi.unit)}
                      </td>
                      <td className="py-3 px-3 font-mono text-xs text-ink-secondary tabular-nums align-top">
                        {formatKpiValue(kpi.target, kpi.unit)}
                      </td>
                      <td className="py-3 px-3 align-top">
                        <RagStatusBadge status={kpi.rag_status} />
                      </td>
                      <td className="py-3 px-3 align-top">
                        <PassFailBadge passed={kpi.passed} />
                      </td>
                      <td className="py-3 pl-3 pr-6 font-mono text-xs text-ink-secondary align-top">
                        {kpi.evidence}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Section 3: Step 16 Audit Suite (T01–T14) */}
          <section className="ds-card overflow-hidden">
            <div className="px-6 py-4 border-b border-subtle">
              <h2 className="text-base font-semibold text-ink">
                Step 16 Governance &amp; Safety Audit (T01–T14)
              </h2>
              <p className="text-xs text-ink-muted mt-0.5">
                Covers ownership, gate hard stops, retry &amp; partial packs, L3
                privacy halt, prohibited HR decisions, prompt-injection defence,
                role enforcement, missing-data blocking, secret scanning, and
                audit logging.
              </p>
            </div>

            <div className="overflow-x-auto">
              <table className="ds-table">
                <thead>
                  <tr>
                    <th className="py-3 pl-6 pr-3 w-16">Test</th>
                    <th className="py-3 px-3 w-28">Result</th>
                    <th className="py-3 px-3">Audit Requirement</th>
                    <th className="py-3 pl-3 pr-6">Server Evidence</th>
                  </tr>
                </thead>
                <tbody className="text-sm">
                  {report.auditChecks.map((check) => (
                    <tr key={check.id}>
                      <td className="py-3 pl-6 pr-3 font-mono text-xs font-semibold text-accent tabular-nums align-top">
                        {check.id}
                      </td>
                      <td className="py-3 px-3 align-top">
                        <PassFailBadge passed={check.passed} />
                      </td>
                      <td className="py-3 px-3 font-medium text-ink align-top">
                        {check.name}
                      </td>
                      <td className="py-3 pl-3 pr-6 font-mono text-xs text-ink-secondary align-top">
                        {check.detail}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Section 4: Honest Production Readiness Gaps */}
          <section className="ds-card overflow-hidden">
            <div className="px-6 py-4 border-b border-subtle flex items-start gap-3">
              <ShieldAlert
                className="w-4 h-4 text-status-amber shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <div>
                <h2 className="text-base font-semibold text-ink">
                  What Must Be Built Before Real Use
                </h2>
                <p className="text-xs text-ink-muted mt-0.5">
                  This application is a verified prototype running on fictional
                  sample data. The following five components are simulated or
                  omitted and are mandatory before connecting real employees or
                  organisational data.
                </p>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="ds-table">
                <thead>
                  <tr>
                    <th className="py-3 pl-6 pr-3 w-48">Area</th>
                    <th className="py-3 px-3">
                      Current Prototype State (Simulated)
                    </th>
                    <th className="py-3 pl-3 pr-6">Required Before Real Use</th>
                  </tr>
                </thead>
                <tbody className="text-sm">
                  {report.productionReadinessGaps.map((gap) => (
                    <tr key={gap.area}>
                      <td className="py-3.5 pl-6 pr-3 font-semibold text-ink align-top">
                        {gap.area}
                      </td>
                      <td className="py-3.5 px-3 text-ink-secondary align-top">
                        {gap.current_prototype_state}
                      </td>
                      <td className="py-3.5 pl-3 pr-6 text-ink align-top">
                        {gap.required_before_real_use}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
