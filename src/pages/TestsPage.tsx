import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import type { StepTestReport } from '../../shared/types.ts';
import { fetchAllTests } from '../lib/api.ts';
import {
  AlertIcon,
  PassFailBadge,
  StatusBadge,
} from '../components/ThemePrimitives.tsx';

export function TestsPage() {
  const [report, setReport] = useState<StepTestReport | null>(null);
  const [stepFilter, setStepFilter] = useState<
    | 'ALL'
    | '1'
    | '2'
    | '3'
    | '4'
    | '5'
    | '6'
    | '7'
    | '8'
    | '9'
    | '10'
    | '11'
    | '12'
    | '13'
    | '14'
    | '15'
    | '16'
  >('ALL');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const runChecks = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchAllTests();
      setReport(res);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to execute verification tests.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void runChecks();
  }, [runChecks]);

  const filteredChecks = useMemo(() => {
    if (!report) return [];
    if (stepFilter === 'ALL') return report.checks;
    return report.checks.filter((c) => String(c.step) === stepFilter);
  }, [report, stepFilter]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1.5">
          <p className="text-xs text-ink-muted">
            Steps 1–16 of 16 · Deterministic server verification · Fictional
            sample data
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-ink">
            Automated Verification Tests
          </h1>
          <p className="text-sm text-ink-secondary max-w-2xl">
            Live server-side test suite verifying Steps 1–15 plus Step 16
            end-to-end audit checks (T01–T14): single-owner duties, exact KPI
            ownership, 3-gate hard stops, retry &amp; partial packs, L3 privacy
            halt, prohibited HR decision refusal, prompt-injection defence,
            secret scan, and audit logging.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void runChecks()}
          disabled={loading}
          className="ds-btn-primary inline-flex items-center gap-2 px-4 py-2 text-xs font-medium whitespace-nowrap shrink-0 min-h-[44px]"
        >
          <RefreshCw
            className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          <span>{loading ? 'Running...' : 'Re-run All Tests'}</span>
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="ds-alert-red p-4 text-sm flex items-center gap-2.5"
        >
          <AlertIcon tone="red" />
          <span className="text-ink">{error}</span>
        </div>
      )}

      {report && (
        <section className="ds-card overflow-hidden">
          <div className="px-6 py-4 border-b border-subtle flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <StatusBadge
                tone={report.allPassed ? 'green' : 'red'}
                label={
                  report.allPassed
                    ? 'All automated tests passed'
                    : 'One or more tests failed'
                }
                icon={report.allPassed ? 'check' : 'error'}
              />
              <span className="text-ink-muted" aria-hidden="true">
                ·
              </span>
              <span className="font-mono text-xs text-ink-secondary tabular-nums">
                {report.passedCount} passed / {report.failedCount} failed
              </span>
              <span className="text-ink-muted" aria-hidden="true">
                ·
              </span>
              <span className="font-mono text-xs text-ink-muted tabular-nums">
                Executed {new Date(report.executedAt).toLocaleTimeString()}
              </span>
            </div>

            <div
              role="group"
              aria-label="Filter tests by step"
              className="inline-flex flex-wrap items-center p-1 bg-chrome rounded-lg border border-subtle self-start gap-0.5"
            >
              {(
                [
                  ['ALL', `All (${report.checks.length})`],
                  ['1', `Step 1 (${report.checks.filter((c) => c.step === 1).length})`],
                  ['2', `Step 2 (${report.checks.filter((c) => c.step === 2).length})`],
                  ['3', `Step 3 (${report.checks.filter((c) => c.step === 3).length})`],
                  ['4', `Step 4 (${report.checks.filter((c) => c.step === 4).length})`],
                  ['5', `Step 5 (${report.checks.filter((c) => c.step === 5).length})`],
                  ['6', `Step 6 (${report.checks.filter((c) => c.step === 6).length})`],
                  ['7', `Step 7 (${report.checks.filter((c) => c.step === 7).length})`],
                  ['8', `Step 8 (${report.checks.filter((c) => c.step === 8).length})`],
                  ['9', `Step 9 (${report.checks.filter((c) => c.step === 9).length})`],
                  ['10', `Step 10 (${report.checks.filter((c) => c.step === 10).length})`],
                  ['11', `Step 11 (${report.checks.filter((c) => c.step === 11).length})`],
                  ['12', `Step 12 (${report.checks.filter((c) => c.step === 12).length})`],
                  ['13', `Step 13 (${report.checks.filter((c) => c.step === 13).length})`],
                  ['14', `Step 14 (${report.checks.filter((c) => c.step === 14).length})`],
                  ['15', `Step 15 (${report.checks.filter((c) => c.step === 15).length})`],
                  ['16', `Step 16 (${report.checks.filter((c) => c.step === 16).length})`],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setStepFilter(id)}
                  aria-pressed={stepFilter === id}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap min-h-[34px] ${
                    stepFilter === id
                      ? 'bg-primary text-white'
                      : 'text-ink-secondary hover:text-ink hover:bg-raised'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="ds-table">
              <thead>
                <tr>
                  <th className="py-3 pl-6 pr-3 w-20">Test</th>
                  <th className="py-3 px-3 w-44">Group</th>
                  <th className="py-3 px-3 w-28">Result</th>
                  <th className="py-3 px-3">Assertion</th>
                  <th className="py-3 pl-3 pr-6">Server Evidence</th>
                </tr>
              </thead>
              <tbody className="text-sm">
                {filteredChecks.map((check) => (
                  <tr key={check.id}>
                    <td className="py-3.5 pl-6 pr-3 font-mono text-xs font-semibold text-accent tabular-nums align-top">
                      {check.id}
                    </td>
                    <td className="py-3.5 px-3 text-xs text-ink-muted align-top whitespace-nowrap">
                      {check.group}
                    </td>
                    <td className="py-3.5 px-3 align-top">
                      <PassFailBadge passed={check.passed} />
                    </td>
                    <td className="py-3.5 px-3 font-medium text-ink align-top">
                      {check.name}
                    </td>
                    <td className="py-3.5 pl-3 pr-6 text-xs text-ink-secondary align-top font-mono">
                      {check.detail}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
