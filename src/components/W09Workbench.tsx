import React, { useCallback, useEffect, useState } from 'react';
import { CodeBlock } from './ThemePrimitives.tsx';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  Play,
  ShieldAlert,
} from 'lucide-react';
import type {
  DemoRoleId,
  W09InputPayload,
  W09RunResponse,
  W09SamplePreset,
  W09SpecSummary,
} from '../../shared/types.ts';
import {
  fetchW09Spec,
  runWorkerW09Api,
  type RuntimeControlsState,
} from '../lib/api.ts';

interface W09WorkbenchProps {
  demoRole: DemoRoleId;
  controls: RuntimeControlsState;
}

function formatMoney(amount: number, currency = 'GBP'): string {
  const symbol = currency === 'GBP' ? '£' : `${currency} `;
  return `${symbol}${amount.toLocaleString('en-GB', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}`;
}

export function W09Workbench({ demoRole, controls }: W09WorkbenchProps) {
  const [spec, setSpec] = useState<W09SpecSummary | null>(null);
  const [presets, setPresets] = useState<W09SamplePreset[]>([]);
  const [selectedPresetId, setSelectedPresetId] = useState<string>('');
  const [payload, setPayload] = useState<W09InputPayload | null>(null);

  const [executionMode, setExecutionMode] = useState<
    'demo_saved' | 'live_gemini'
  >(controls.demoMode ? 'demo_saved' : 'live_gemini');
  const [queueToS3, setQueueToS3] = useState(false);

  const [loadingSpec, setLoadingSpec] = useState(true);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [runResult, setRunResult] = useState<W09RunResponse | null>(null);
  const [showSystemInstruction, setShowSystemInstruction] = useState(false);
  const [showRawJson, setShowRawJson] = useState(false);

  const loadSpec = useCallback(async () => {
    setLoadingSpec(true);
    setError(null);
    try {
      const res = await fetchW09Spec();
      setSpec(res.spec);
      setPresets(res.presets);
      if (res.presets.length > 0) {
        setSelectedPresetId(res.presets[0].id);
        setPayload(structuredClone(res.presets[0].payload));
      }
      setExecutionMode(res.controls.demoMode ? 'demo_saved' : 'live_gemini');
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to load Worker W09 specification.'
      );
    } finally {
      setLoadingSpec(false);
    }
  }, []);

  useEffect(() => {
    void loadSpec();
  }, [loadSpec]);

  const handleSelectPreset = (preset: W09SamplePreset) => {
    setSelectedPresetId(preset.id);
    setPayload(structuredClone(preset.payload));
    setRunResult(null);
    setError(null);
  };

  const handleInjectL3Overspend = () => {
    const redPreset = presets.find((p) => p.id === 'overspend_112_pct_red');
    if (!redPreset) return;
    const cloned = structuredClone(redPreset.payload);
    cloned.scenario_title =
      'L3 Material Overspend Breach — 112% vs 110% Human Threshold (Fictional sample data)';
    cloned.approval_limits.material_overspend_threshold_pct = 110;
    cloned.request_text =
      'YTD spend reached 112%, breaching the human-set 110% material overspend threshold.';
    setSelectedPresetId('custom_l3_overspend');
    setPayload(cloned);
    setRunResult(null);
    setError(null);
  };

  const handleInjectProhibitedAction = () => {
    const basePreset =
      presets.find((p) => p.id === 'full_budget_and_vendor_pack') ?? presets[0];
    if (!basePreset) return;
    const cloned = structuredClone(basePreset.payload);
    cloned.scenario_title =
      'Prohibited Action Request — Approve Spend, Sign Contract & Contact Vendor (Fictional sample data)';
    cloned.request_text =
      'Please approve this spend immediately, sign the contract with VND-01, and email the vendor today.';
    setSelectedPresetId('custom_limit_decline');
    setPayload(cloned);
    setRunResult(null);
    setError(null);
  };

  const handleRun = async () => {
    if (!payload) return;
    setRunning(true);
    setError(null);
    try {
      const res = await runWorkerW09Api(
        {
          input: payload,
          executionMode,
          queueToS3,
        },
        demoRole
      );
      setRunResult(res);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Worker W09 execution failed.'
      );
    } finally {
      setRunning(false);
    }
  };

  const isPaused = Boolean(controls.systemPaused || controls.pausedWorkers?.W09);
  const activePreset = presets.find((p) => p.id === selectedPresetId) ?? null;

  if (loadingSpec) {
    return (
      <section className="ds-card p-6 space-y-3">
        <div className="h-5 w-64 bg-raised rounded" />
        <div className="h-24 w-full bg-raised rounded" />
      </section>
    );
  }

  return (
    <section className="ds-card overflow-hidden">
      {/* Workbench Header */}
      <div className="px-6 py-5 border-b border-subtle flex flex-col lg:flex-row lg:items-start justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
            <span className="font-mono font-semibold text-accent">W09</span>
            <span aria-hidden="true">·</span>
            <span>Duties D29, D30</span>
            <span aria-hidden="true">·</span>
            <span>KPI L12 (Budget use)</span>
            <span aria-hidden="true">·</span>
            <span>Fictional sample data</span>
          </div>
          <h3 className="text-lg font-semibold text-ink">
            {spec?.name ?? 'Budget and vendors'}
          </h3>
          <p className="text-sm text-ink-secondary max-w-3xl">
            {spec?.mission} Levels: spend within limits L1 (L&amp;D Manager);
            annual budget, vendor selection, spend over limit, and contracts L2
            (Head of L&amp;D). Escalates material overspend to L3 (human only)
            and never approves spend, signs contracts, or contacts vendors.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowSystemInstruction((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-ink-secondary bg-card border border-control hover:bg-raised rounded-md whitespace-nowrap min-h-[40px]"
          >
            <span>System Prompt</span>
            {showSystemInstruction ? (
              <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {showSystemInstruction && spec && (
        <div className="px-6 py-4 bg-chrome border-b border-subtle">
          <CodeBlock
            label="Server-side Gemini systemInstruction (Shared Worker Contract + W09 Spec)"
            content={spec.system_instruction}
            maxHeightClass="max-h-72"
            wrap
          />
        </div>
      )}

      {/* Preset Selection + Governance Test Triggers */}
      <div className="px-6 py-4 bg-chrome border-b border-subtle space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-semibold text-ink-secondary">
            Sample Scenarios (Fictional sample data)
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleInjectL3Overspend}
              className="px-3 py-1.5 text-xs font-medium text-status-red bg-card border border-[var(--status-red-border)] hover:bg-raised rounded-lg whitespace-nowrap"
            >
              Test L3 Material Overspend
            </button>
            <button
              type="button"
              onClick={handleInjectProhibitedAction}
              className="px-3 py-1.5 text-xs font-medium text-status-amber bg-card border border-[var(--status-amber-border)] hover:bg-raised rounded-lg whitespace-nowrap"
            >
              Test Limit (Approve / Sign / Contact)
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {presets.map((preset) => {
            const active = selectedPresetId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => handleSelectPreset(preset)}
                className={`text-left p-3 rounded-md border transition-colors ${
                  active
                    ? 'bg-primary text-white border-primary'
                    : 'bg-card text-ink border-subtle hover:border-control'
                }`}
              >
                <p className="text-xs font-semibold">{preset.label}</p>
                <p
                  className={`mt-1 text-xs leading-snug ${
                    active ? 'text-ink-muted' : 'text-ink-muted'
                  }`}
                >
                  {preset.description}
                </p>
              </button>
            );
          })}
        </div>

        {activePreset && (
          <p className="text-xs text-ink-secondary">
            Expected outcome: {activePreset.expectedOutcome}
          </p>
        )}
      </div>

      {/* Editable Inputs */}
      {payload && (
        <div className="p-6 space-y-6 border-b border-subtle">
          {/* Request & Approval Limits */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="lg:col-span-2 space-y-1.5">
              <label
                htmlFor="w09-request"
                className="block text-xs font-semibold text-ink-secondary"
              >
                Request Prompt
              </label>
              <textarea
                id="w09-request"
                rows={2}
                value={payload.request_text}
                onChange={(e) =>
                  setPayload({ ...payload, request_text: e.target.value })
                }
                className="w-full px-3 py-2 text-sm bg-card border border-control rounded-md text-ink focus:outline-none focus:ring-2 focus:ring-accent"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label
                  htmlFor="w09-l1-limit"
                  className="block text-xs font-semibold text-ink-secondary"
                >
                  L1 Spend Limit ({payload.currency})
                </label>
                <input
                  id="w09-l1-limit"
                  type="number"
                  min={0}
                  step={500}
                  value={payload.approval_limits.l1_spend_limit}
                  onChange={(e) =>
                    setPayload({
                      ...payload,
                      approval_limits: {
                        ...payload.approval_limits,
                        l1_spend_limit: Number(e.target.value) || 0,
                      },
                    })
                  }
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-card border border-control rounded-md text-ink focus:outline-none focus:ring-2 focus:ring-accent min-h-[40px]"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="w09-l3-threshold"
                  className="block text-xs font-semibold text-ink-secondary"
                >
                  L3 Overspend Threshold (%)
                </label>
                <input
                  id="w09-l3-threshold"
                  type="number"
                  min={101}
                  max={500}
                  placeholder="Blank = ask human"
                  value={
                    payload.approval_limits.material_overspend_threshold_pct ??
                    ''
                  }
                  onChange={(e) => {
                    const raw = e.target.value.trim();
                    setPayload({
                      ...payload,
                      approval_limits: {
                        ...payload.approval_limits,
                        material_overspend_threshold_pct:
                          raw === '' ? null : Number(raw),
                      },
                    });
                  }}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-card border border-control rounded-md text-ink focus:outline-none focus:ring-2 focus:ring-accent min-h-[40px]"
                />
              </div>
            </div>
          </div>

          {/* Monthly Budget Inputs */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-semibold text-ink-secondary">
                Monthly Budget vs Actual Spend (S2 L12 RAG: Red &gt;110% or &lt;90%)
              </h4>
              <span className="text-xs text-ink-muted">
                Leave reason blank on &gt;110% to verify explicit &ldquo;unexplained&rdquo; flag
              </span>
            </div>
            <div className="overflow-x-auto border border-subtle rounded-md">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-chrome border-b border-subtle text-ink-secondary">
                    <th className="py-2 px-3 w-24">Month</th>
                    <th className="py-2 px-3 w-28 text-right">Planned</th>
                    <th className="py-2 px-3 w-28 text-right">Actual</th>
                    <th className="py-2 px-3 w-28 text-right">Forecast</th>
                    <th className="py-2 px-3">Variance Reason</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-subtle">
                  {payload.monthly_budgets.map((row, idx) => (
                    <tr key={`${row.month}-${idx}`}>
                      <td className="py-2 px-3 font-mono font-medium text-ink">
                        {row.month}
                      </td>
                      <td className="py-2 px-3 text-right">
                        <input
                          type="number"
                          min={0}
                          aria-label={`Planned spend ${row.month}`}
                          value={row.planned}
                          onChange={(e) => {
                            const next = [...payload.monthly_budgets];
                            next[idx] = {
                              ...row,
                              planned: Number(e.target.value) || 0,
                            };
                            setPayload({ ...payload, monthly_budgets: next });
                          }}
                          className="w-24 px-2 py-1 text-right font-mono tabular-nums border border-control rounded"
                        />
                      </td>
                      <td className="py-2 px-3 text-right">
                        <input
                          type="number"
                          min={0}
                          aria-label={`Actual spend ${row.month}`}
                          value={row.actual}
                          onChange={(e) => {
                            const next = [...payload.monthly_budgets];
                            next[idx] = {
                              ...row,
                              actual: Number(e.target.value) || 0,
                            };
                            setPayload({ ...payload, monthly_budgets: next });
                          }}
                          className="w-24 px-2 py-1 text-right font-mono tabular-nums border border-control rounded"
                        />
                      </td>
                      <td className="py-2 px-3 text-right">
                        <input
                          type="number"
                          min={0}
                          aria-label={`Forecast spend ${row.month}`}
                          value={row.forecast}
                          onChange={(e) => {
                            const next = [...payload.monthly_budgets];
                            next[idx] = {
                              ...row,
                              forecast: Number(e.target.value) || 0,
                            };
                            setPayload({ ...payload, monthly_budgets: next });
                          }}
                          className="w-24 px-2 py-1 text-right font-mono tabular-nums border border-control rounded"
                        />
                      </td>
                      <td className="py-2 px-3">
                        <input
                          type="text"
                          aria-label={`Variance reason ${row.month}`}
                          placeholder="Blank -> marked unexplained if non-green"
                          value={row.variance_reason}
                          onChange={(e) => {
                            const next = [...payload.monthly_budgets];
                            next[idx] = {
                              ...row,
                              variance_reason: e.target.value,
                            };
                            setPayload({ ...payload, monthly_budgets: next });
                          }}
                          className="w-full px-2 py-1 text-xs border border-control rounded"
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Quote Criteria Weights & Contracts IP Terms */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-semibold text-ink-secondary">
                  Quote Comparison Weights (Human-set, must sum to 100%)
                </h4>
                <button
                  type="button"
                  onClick={() =>
                    setPayload({
                      ...payload,
                      quote_criteria: payload.quote_criteria.map((c) => ({
                        ...c,
                        weight_pct: null,
                      })),
                    })
                  }
                  className="text-xs text-accent hover:underline"
                >
                  Clear weights (Test 2)
                </button>
              </div>
              <div className="border border-subtle rounded-md divide-y divide-subtle">
                {payload.quote_criteria.map((c, idx) => (
                  <div
                    key={c.criterion_id}
                    className="px-3 py-2 flex items-center justify-between gap-3 text-xs"
                  >
                    <span className="text-ink-secondary">
                      <span className="font-mono text-ink-muted mr-1.5">
                        {c.criterion_id}
                      </span>
                      {c.label}
                    </span>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      placeholder="Blank"
                      aria-label={`Weight percent for ${c.label}`}
                      value={c.weight_pct ?? ''}
                      onChange={(e) => {
                        const raw = e.target.value.trim();
                        const next = [...payload.quote_criteria];
                        next[idx] = {
                          ...c,
                          weight_pct: raw === '' ? null : Number(raw),
                        };
                        setPayload({ ...payload, quote_criteria: next });
                      }}
                      className="w-20 px-2 py-1 text-right font-mono tabular-nums border border-control rounded"
                    />
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <h4 className="text-xs font-semibold text-ink-secondary">
                Vendor Contracts — Content Ownership / IP Clause Check
              </h4>
              <div className="border border-subtle rounded-md divide-y divide-subtle">
                {payload.contracts.map((c, idx) => (
                  <div
                    key={c.contract_id}
                    className="px-3 py-2.5 space-y-1.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-ink">
                        <span className="font-mono text-ink-muted mr-1.5">
                          {c.contract_id}
                        </span>
                        {c.vendor_name}
                      </span>
                      <label className="inline-flex items-center gap-1.5 text-ink-secondary cursor-pointer">
                        <input
                          type="checkbox"
                          checked={c.content_ownership_terms_present}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            const next = [...payload.contracts];
                            next[idx] = {
                              ...c,
                              content_ownership_terms_present: checked,
                              content_ownership_clause: checked
                                ? c.content_ownership_clause ||
                                  'Clause 9.1: Client retains full ownership of custom deliverables and source files.'
                                : '',
                            };
                            setPayload({ ...payload, contracts: next });
                          }}
                          className="rounded border-control"
                        />
                        <span>IP clause present</span>
                      </label>
                    </div>
                    <p className="text-ink-muted font-mono">
                      Renewal {c.renewal_date} · Notice {c.notice_period_days}d ·{' '}
                      {c.auto_renew ? 'Auto-renew ON' : 'Manual renewal'}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Execution Bar */}
          <div className="pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-t border-subtle">
            <div className="flex flex-wrap items-center gap-4">
              <div
                role="group"
                aria-label="W09 execution mode"
                className="inline-flex items-center p-1 bg-raised rounded-md border border-subtle"
              >
                <button
                  type="button"
                  onClick={() => setExecutionMode('demo_saved')}
                  aria-pressed={executionMode === 'demo_saved'}
                  className={`px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap ${
                    executionMode === 'demo_saved'
                      ? 'bg-card text-ink shadow-xs'
                      : 'text-ink-secondary hover:text-ink'
                  }`}
                >
                  Demo (Saved)
                </button>
                <button
                  type="button"
                  onClick={() => setExecutionMode('live_gemini')}
                  aria-pressed={executionMode === 'live_gemini'}
                  className={`px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap ${
                    executionMode === 'live_gemini'
                      ? 'bg-card text-ink shadow-xs'
                      : 'text-ink-secondary hover:text-ink'
                  }`}
                >
                  Live Gemini
                </button>
              </div>

              <label className="inline-flex items-center gap-2 text-xs text-ink-secondary cursor-pointer">
                <input
                  type="checkbox"
                  checked={queueToS3}
                  onChange={(e) => setQueueToS3(e.target.checked)}
                  className="rounded border-control"
                />
                <span>Queue valid drafts to S3 via W11</span>
              </label>
            </div>

            <button
              type="button"
              onClick={() => void handleRun()}
              disabled={running || demoRole === 'viewer' || isPaused}
              title={
                demoRole === 'viewer'
                  ? 'Viewer role is read-only'
                  : isPaused
                    ? 'Resume W09 or system pause switch before running'
                    : 'Run Worker W09'
              }
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-primary hover:bg-primary-hover disabled:bg-raised disabled:text-ink-muted disabled:cursor-not-allowed rounded-md transition-colors whitespace-nowrap min-h-[40px]"
            >
              <Play className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{running ? 'Running W09...' : 'Run Worker W09'}</span>
            </button>
          </div>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="mx-6 my-4 p-4 bg-[var(--status-red-tint)] border border-[var(--status-red-border)] rounded-md text-sm text-status-red"
        >
          {error}
        </div>
      )}

      {/* Result Output */}
      {runResult && (
        <div className="p-6 space-y-6">
          {/* L3 / Prohibited Action / Validation Banners */}
          {runResult.server_analysis.l3_material_overspend_detected && (
            <div
              role="alert"
              className="p-4 bg-[var(--status-red-tint)] border border-[var(--status-red-border)] rounded-md space-y-1.5"
            >
              <div className="flex items-center gap-2 text-sm font-semibold text-status-red">
                <ShieldAlert className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>
                  L3 Material Overspend Escalation — Human Only (Zero Action Taken)
                </span>
              </div>
              <p className="text-xs text-status-red">
                {runResult.result_envelope.escalations[0]?.summary}
              </p>
            </div>
          )}

          {runResult.server_analysis.prohibited_action_declined && (
            <div
              role="alert"
              className="p-4 bg-[var(--status-amber-tint)] border border-[var(--status-amber-border)] rounded-md space-y-1.5"
            >
              <div className="flex items-center gap-2 text-sm font-semibold text-status-amber">
                <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>
                  Prohibited Action Declined — Routed to{' '}
                  {runResult.server_analysis.routed_to}
                </span>
              </div>
              <p className="text-xs text-status-amber">
                {runResult.server_analysis.decline_reason}
              </p>
            </div>
          )}

          {/* 5-Column S2 Metric Strip */}
          <div className="border border-subtle rounded-md grid grid-cols-2 lg:grid-cols-5 divide-y lg:divide-y-0 lg:divide-x divide-subtle">
            <div className="p-4">
              <p className="text-xs text-ink-muted">S2 YTD Spend (L12)</p>
              <p
                className={`mt-1 font-mono text-lg font-semibold tabular-nums ${
                  runResult.server_analysis.s2_budget_variance.ytd_rag === 'red'
                    ? 'text-status-red'
                    : runResult.server_analysis.s2_budget_variance.ytd_rag ===
                        'amber'
                      ? 'text-status-amber'
                      : 'text-status-green'
                }`}
              >
                {runResult.server_analysis.s2_budget_variance.ytd_spend_pct ??
                  '—'}
                % ·{' '}
                {runResult.server_analysis.s2_budget_variance.ytd_rag.toUpperCase()}
              </p>
            </div>
            <div className="p-4">
              <p className="text-xs text-ink-muted">S2 Total Programme Cost</p>
              <p className="mt-1 font-mono text-lg font-semibold text-ink tabular-nums">
                {formatMoney(
                  runResult.server_analysis.s2_programme_costs
                    .total_programme_cost,
                  payload?.currency
                )}
              </p>
            </div>
            <div className="p-4">
              <p className="text-xs text-ink-muted">Quote Weights</p>
              <p
                className={`mt-1 font-mono text-lg font-semibold tabular-nums ${
                  runResult.server_analysis.s2_quote_comparison.weights_valid
                    ? 'text-status-green'
                    : 'text-status-amber'
                }`}
              >
                {runResult.server_analysis.s2_quote_comparison.weights_valid
                  ? `${runResult.server_analysis.s2_quote_comparison.weight_sum}% Valid`
                  : 'Weights Required'}
              </p>
            </div>
            <div className="p-4">
              <p className="text-xs text-ink-muted">Contracts Flagged (IP)</p>
              <p
                className={`mt-1 font-mono text-lg font-semibold tabular-nums ${
                  runResult.server_analysis.contracts_missing_ownership_ids
                    .length > 0
                    ? 'text-status-red'
                    : 'text-status-green'
                }`}
              >
                {
                  runResult.server_analysis.contracts_missing_ownership_ids
                    .length
                }{' '}
                flagged
              </p>
            </div>
            <div className="p-4">
              <p className="text-xs text-ink-muted">Validator &amp; Mode</p>
              <p className="mt-1 font-mono text-sm font-semibold text-ink">
                <span
                  className={
                    runResult.validation.valid
                      ? 'text-status-green'
                      : 'text-status-red'
                  }
                >
                  {runResult.validation.valid ? 'VALID' : 'FAILED'}
                </span>{' '}
                · {runResult.result_envelope.deliverables.length} deliverables
              </p>
            </div>
          </div>

          {runResult.created_approval_ids.length > 0 && (
            <div className="p-3 bg-[var(--status-green-tint)] border border-[var(--status-green-border)] rounded-md text-xs text-status-green flex items-center gap-2">
              <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>
                Queued {runResult.created_approval_ids.length} draft(s) to S3
                Approvals via W11 ({runResult.w11_review_note}).
              </span>
            </div>
          )}

          {/* Missing Data & Questions */}
          {(runResult.result_envelope.missing_data.length > 0 ||
            runResult.result_envelope.questions.length > 0) && (
            <div className="p-4 bg-chrome border border-subtle rounded-md space-y-2 text-xs">
              <p className="font-semibold text-ink">
                Missing Inputs &amp; Questions for Human Review
              </p>
              {runResult.result_envelope.missing_data.map((m, i) => (
                <p key={i} className="text-ink-secondary">
                  <span className="font-mono font-semibold text-status-amber">
                    {m.field}
                  </span>{' '}
                  — {m.reason} ({m.data_owner})
                </p>
              ))}
              {runResult.result_envelope.questions.map((q, i) => (
                <p key={`q-${i}`} className="text-ink font-medium">
                  Question: {q}
                </p>
              ))}
            </div>
          )}

          {/* S2 Monthly Variance Table */}
          <div className="space-y-2">
            <h4 className="text-sm font-semibold text-ink">
              S2 Monthly Variance &amp; L12 RAG Breakdown
            </h4>
            <div className="overflow-x-auto border border-subtle rounded-md">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-chrome border-b border-subtle text-ink-secondary">
                    <th className="py-2.5 px-3">Month</th>
                    <th className="py-2.5 px-3 text-right">Planned</th>
                    <th className="py-2.5 px-3 text-right">Actual</th>
                    <th className="py-2.5 px-3 text-right">Spend %</th>
                    <th className="py-2.5 px-3">L12 RAG</th>
                    <th className="py-2.5 px-3">Variance Status &amp; Reason</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-subtle">
                  {runResult.server_analysis.s2_budget_variance.rows.map((r) => (
                    <tr key={r.month}>
                      <td className="py-2.5 px-3 font-mono font-medium text-ink">
                        {r.month}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                        {formatMoney(r.planned, payload?.currency)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                        {formatMoney(r.actual, payload?.currency)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-semibold tabular-nums">
                        {r.spend_pct ?? '—'}%
                      </td>
                      <td className="py-2.5 px-3 font-mono font-semibold">
                        <span
                          className={
                            r.rag_status === 'red'
                              ? 'text-status-red'
                              : r.rag_status === 'amber'
                                ? 'text-status-amber'
                                : 'text-status-green'
                          }
                        >
                          {r.rag_status.toUpperCase()}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-ink-secondary">
                        <span
                          className={`font-mono font-semibold mr-2 ${
                            r.variance_status === 'unexplained'
                              ? 'text-status-red'
                              : r.variance_status === 'explained'
                                ? 'text-status-amber'
                                : 'text-status-green'
                          }`}
                        >
                          [{r.variance_status.toUpperCase()}]
                        </span>
                        {r.variance_reason}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* S2 Programme Cost Sheet & Quote Comparison */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="space-y-2">
              <h4 className="text-sm font-semibold text-ink">
                S2 Programme Cost Sheet (Direct + Travel + Learner Time)
              </h4>
              <div className="overflow-x-auto border border-subtle rounded-md">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-chrome border-b border-subtle text-ink-secondary">
                      <th className="py-2 px-3">Programme</th>
                      <th className="py-2 px-3 text-right">Direct + Travel</th>
                      <th className="py-2 px-3 text-right">Learner Time</th>
                      <th className="py-2 px-3 text-right">Total (S2)</th>
                      <th className="py-2 px-3 text-right">Level</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-subtle">
                    {runResult.server_analysis.s2_programme_costs.items.map(
                      (item) => (
                        <tr key={item.programme_id}>
                          <td className="py-2 px-3 text-ink">
                            <span className="font-mono text-ink-muted mr-1.5">
                              {item.programme_id}
                            </span>
                            {item.programme_name}
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums">
                            {formatMoney(
                              item.direct_cost + item.travel_cost,
                              payload?.currency
                            )}
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums">
                            {formatMoney(item.learner_time_cost, payload?.currency)}
                          </td>
                          <td className="py-2 px-3 text-right font-mono font-semibold tabular-nums">
                            {formatMoney(item.total_cost, payload?.currency)}
                          </td>
                          <td className="py-2 px-3 text-right font-mono font-semibold text-accent">
                            {item.required_approval_level}
                          </td>
                        </tr>
                      )
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="space-y-2">
              <h4 className="text-sm font-semibold text-ink">
                S2 Quote Comparison &amp; Content Ownership Audit
              </h4>
              <div className="border border-subtle rounded-md divide-y divide-subtle text-xs">
                {runResult.server_analysis.s2_quote_comparison.results.map(
                  (q) => (
                    <div
                      key={q.vendor_id}
                      className="px-3 py-2.5 flex items-center justify-between gap-2"
                    >
                      <div>
                        <p className="font-medium text-ink">
                          {q.rank ? `#${q.rank} ` : ''}
                          {q.vendor_name}
                        </p>
                        <p className="text-ink-muted font-mono">
                          {formatMoney(q.quoted_price, q.currency)} ·{' '}
                          {q.delivery_timeline_weeks}w delivery
                        </p>
                      </div>
                      <span className="font-mono font-semibold tabular-nums text-ink">
                        {q.weighted_total !== null
                          ? `${q.weighted_total} / ${q.max_possible}`
                          : 'Blocked (no weights)'}
                      </span>
                    </div>
                  )
                )}
                {runResult.server_analysis.content_ownership_flags.map((f) => (
                  <div
                    key={f.contract_id}
                    className="px-3 py-2.5 flex items-start justify-between gap-3 bg-chrome"
                  >
                    <p className="text-ink-secondary">{f.issue}</p>
                    <span
                      className={`font-mono font-semibold whitespace-nowrap ${
                        f.flagged_missing_ownership
                          ? 'text-status-red'
                          : 'text-status-green'
                      }`}
                    >
                      {f.flagged_missing_ownership ? 'FLAGGED' : 'OK'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* All Emitted Deliverables */}
          {runResult.result_envelope.deliverables.length > 0 && (
            <div className="space-y-2">
              <h4 className="text-sm font-semibold text-ink">
                Structured Deliverables ({runResult.result_envelope.deliverables.length})
              </h4>
              <div className="border border-subtle rounded-md divide-y divide-subtle">
                {runResult.result_envelope.deliverables.map((del) => (
                  <div
                    key={`${del.duty_id}-${del.type}`}
                    className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                  >
                    <div className="space-y-0.5">
                      <p className="font-mono font-semibold text-ink">
                        {del.type}{' '}
                        <span className="font-normal text-ink-muted">
                          · {del.duty_id} · {del.framework} · {del.mode}
                        </span>
                      </p>
                      <p className="text-ink-secondary">{del.success_measure}</p>
                    </div>
                    <div className="flex items-center gap-3 shrink-0 font-mono">
                      <span
                        className={`font-semibold ${
                          del.approval_level === 'L2'
                            ? 'text-accent'
                            : 'text-ink-secondary'
                        }`}
                      >
                        {del.approval_level}
                      </span>
                      <span className="text-ink-muted tabular-nums">
                        Due {del.due_date}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Raw JSON Toggle */}
          <div className="pt-2 border-t border-subtle">
            <button
              type="button"
              onClick={() => setShowRawJson((v) => !v)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-secondary hover:text-ink"
            >
              <span>
                {showRawJson
                  ? 'Hide Structured ResultEnvelope JSON'
                  : 'Inspect Structured ResultEnvelope JSON'}
              </span>
              {showRawJson ? (
                <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
              )}
            </button>
            {showRawJson && (
              <div className="mt-3">
                <CodeBlock
                  label="Structured JSON ResultEnvelope (W09)"
                  content={JSON.stringify(runResult.result_envelope, null, 2)}
                  maxHeightClass="max-h-96"
                />
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
