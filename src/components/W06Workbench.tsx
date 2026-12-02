import React, { useCallback, useEffect, useState } from 'react';
import { CodeBlock } from './ThemePrimitives.tsx';
import {
  AlertTriangle,
  BarChart3,
  Check,
  ChevronDown,
  ChevronUp,
  Code2,
  HelpCircle,
  Play,
  ShieldAlert,
  X,
} from 'lucide-react';
import type {
  DemoRoleId,
  KpiResult,
  W06InputPayload,
  W06RunResponse,
  W06SamplePreset,
  W06SpecSummary,
} from '../../shared/types.ts';
import {
  fetchW06Spec,
  type RuntimeControlsState,
  runWorkerW06Api,
} from '../lib/api.ts';

interface W06WorkbenchProps {
  demoRole: DemoRoleId;
  controls: RuntimeControlsState;
}

export function W06Workbench({ demoRole, controls }: W06WorkbenchProps) {
  const [spec, setSpec] = useState<W06SpecSummary | null>(null);
  const [presets, setPresets] = useState<W06SamplePreset[]>([]);
  const [s2Kpis, setS2Kpis] = useState<KpiResult[]>([]);

  const [selectedPresetId, setSelectedPresetId] = useState<string>('');
  const [input, setInput] = useState<W06InputPayload | null>(null);
  const [executionMode, setExecutionMode] = useState<'demo_saved' | 'live_gemini'>(
    controls.demoMode ? 'demo_saved' : 'live_gemini'
  );
  const [queueToS3, setQueueToS3] = useState(false);

  const [loadingSpec, setLoadingSpec] = useState(true);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [runResult, setRunResult] = useState<W06RunResponse | null>(null);
  const [showSystemPrompt, setShowSystemPrompt] = useState(false);
  const [showRawJson, setShowRawJson] = useState(false);

  const loadSpec = useCallback(async () => {
    setLoadingSpec(true);
    setError(null);
    try {
      const res = await fetchW06Spec();
      setSpec(res.spec);
      setPresets(res.presets);
      setS2Kpis(res.s2Kpis);
      setExecutionMode(res.controls.demoMode ? 'demo_saved' : 'live_gemini');
      if (res.presets.length > 0) {
        setSelectedPresetId(res.presets[0].id);
        setInput(structuredClone(res.presets[0].payload));
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to load Worker W06 spec.'
      );
    } finally {
      setLoadingSpec(false);
    }
  }, []);

  useEffect(() => {
    void loadSpec();
  }, [loadSpec]);

  const handleSelectPreset = (presetId: string) => {
    const found = presets.find((p) => p.id === presetId);
    if (!found) return;
    setSelectedPresetId(found.id);
    setInput(structuredClone(found.payload));
    setRunResult(null);
    setError(null);
  };

  const handleRun = async () => {
    if (!input) return;
    setRunning(true);
    setError(null);
    try {
      const res = await runWorkerW06Api(
        {
          input,
          executionMode,
          queueToS3,
        },
        demoRole
      );
      setRunResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Worker W06 run failed.');
    } finally {
      setRunning(false);
    }
  };

  const isW06Paused = Boolean(controls.pausedWorkers['W06']);
  const canRun = demoRole !== 'viewer' && !controls.systemPaused && !isW06Paused;
  const activePreset = presets.find((p) => p.id === selectedPresetId);
  const w06Kpis = s2Kpis.filter((k) =>
    ['L05', 'L06', 'L07', 'L11'].includes(k.id)
  );

  if (loadingSpec) {
    return (
      <section className="ds-card p-6 space-y-3">
        <div className="h-5 w-64 bg-raised rounded" />
        <div className="h-4 w-full bg-raised rounded" />
        <div className="h-24 w-full bg-raised rounded" />
      </section>
    );
  }

  return (
    <section
      id="w06-workbench"
      className="bg-card border border-subtle rounded-md overflow-hidden"
    >
      {/* Header */}
      <div className="px-6 py-5 border-b border-subtle flex flex-col lg:flex-row lg:items-start justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
            <span className="font-mono font-semibold text-accent">
              W06 · Step 9 Live Worker
            </span>
            <span aria-hidden="true">·</span>
            <span>Duties D21–D23</span>
            <span aria-hidden="true">·</span>
            <span>KPIs: L05, L06, L07, L11 (S2)</span>
            <span aria-hidden="true">·</span>
            <span>Fictional sample data</span>
          </div>
          <h2 className="text-lg font-bold tracking-tight text-ink">
            W06 · Measurement and Analytics Workbench
          </h2>
          <p className="text-sm text-ink-secondary max-w-3xl">
            {spec?.mission} Plans backwards (L4 → L3 → L2 → L1) before design
            approval, calculates ROI strictly in S2 (blocking ROI without an
            isolation method), enforces &ldquo;associated with&rdquo; (never
            &ldquo;caused&rdquo;) without a comparison group, and flags small
            samples. Dashboard drafts are L0; sharing and conclusions are L1.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowSystemPrompt((v) => !v)}
          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-ink-secondary bg-card border border-control hover:bg-raised rounded-md min-h-[38px] shrink-0 self-start"
        >
          <Code2 className="w-3.5 h-3.5" aria-hidden="true" />
          <span>
            {showSystemPrompt ? 'Hide Contract + Spec' : 'View Contract + Spec'}
          </span>
        </button>
      </div>

      {/* System instruction viewer */}
      {showSystemPrompt && spec && (
        <div className="px-6 py-4 bg-chrome border-b border-subtle space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-secondary">
            <span className="font-mono">
              Server-side systemInstruction = Shared Worker Contract + W06 Spec
            </span>
            <span>Frameworks: {spec.frameworks.join(' · ')}</span>
          </div>
          <CodeBlock
            label="System Instruction (W06)"
            content={spec.system_instruction}
            maxHeightClass="max-h-64"
            wrap
          />
        </div>
      )}

      {/* Sample Scenario Presets + S2 KPI Bar */}
      <div className="px-6 py-4 bg-chrome border-b border-subtle space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2">
          <span className="text-xs font-semibold text-ink-secondary">
            Sample Inputs (Fictional Retail Evaluation Scenarios — Step 9 Tests)
          </span>
          <div className="flex flex-wrap items-center gap-3 font-mono text-xs text-ink-secondary tabular-nums">
            {w06Kpis.map((k) => (
              <span key={k.id}>
                {k.id}:{' '}
                <strong
                  className={
                    k.status === 'blocked'
                      ? 'text-status-red'
                      : k.status === 'green'
                        ? 'text-status-green'
                        : 'text-status-amber'
                  }
                >
                  {k.actual !== null ? k.actual : 'blocked'}
                </strong>
              </span>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
          {presets.map((preset) => {
            const active = preset.id === selectedPresetId;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => handleSelectPreset(preset.id)}
                className={`text-left p-3.5 rounded-md border transition-colors ${
                  active
                    ? 'bg-card border-accent ring-1 ring-accent'
                    : 'bg-card border-subtle hover:border-control'
                }`}
              >
                <p className="text-xs font-semibold text-ink">
                  {preset.label}
                </p>
                <p className="mt-1 text-xs text-ink-secondary leading-relaxed">
                  {preset.description}
                </p>
              </button>
            );
          })}
        </div>

        {activePreset && (
          <p className="text-xs text-ink-secondary">
            <span className="font-semibold text-ink">
              Expected Step 9 behaviour:
            </span>{' '}
            {activePreset.expectedOutcome}
          </p>
        )}
      </div>

      {/* Editable Inputs */}
      {input && (
        <div className="px-6 py-5 border-b border-subtle space-y-5">
          {/* Row 1: Programme & Request */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="space-y-1">
              <label
                htmlFor="w06-scenario-title"
                className="block text-xs font-semibold text-ink-secondary"
              >
                Scenario Title
              </label>
              <input
                id="w06-scenario-title"
                type="text"
                value={input.scenario_title}
                onChange={(e) =>
                  setInput({ ...input, scenario_title: e.target.value })
                }
                className="w-full px-3 py-2 text-sm bg-card border border-control rounded-md text-ink min-h-[38px]"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="w06-programme-name"
                className="block text-xs font-semibold text-ink-secondary"
              >
                Programme ({input.programme_id})
              </label>
              <input
                id="w06-programme-name"
                type="text"
                value={input.programme_name}
                onChange={(e) =>
                  setInput({ ...input, programme_name: e.target.value })
                }
                className="w-full px-3 py-2 text-sm bg-card border border-control rounded-md text-ink min-h-[38px]"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="w06-request-text"
                className="block text-xs font-semibold text-ink-secondary"
              >
                Evaluation Request
              </label>
              <input
                id="w06-request-text"
                type="text"
                value={input.request_text}
                onChange={(e) =>
                  setInput({ ...input, request_text: e.target.value })
                }
                className="w-full px-3 py-2 text-sm bg-card border border-control rounded-md text-ink min-h-[38px]"
              />
            </div>
          </div>

          {/* Row 2: ROI & Isolation Method (S2) */}
          <div className="p-4 border border-subtle rounded-md space-y-3 bg-chrome">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-ink">
                Phillips ROI Inputs (D22 · S2 Server Calculation — blank
                isolation method blocks ROI)
              </span>
              <span className="font-mono text-xs text-ink-muted">
                Isolation:{' '}
                {input.roi_inputs.isolation_method.trim() ? 'Provided' : 'BLANK (Blocked)'}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
              <div className="space-y-1">
                <label
                  htmlFor="w06-direct-cost"
                  className="block text-xs font-medium text-ink-secondary"
                >
                  Direct Cost (£)
                </label>
                <input
                  id="w06-direct-cost"
                  type="number"
                  min={0}
                  value={input.roi_inputs.direct_cost}
                  onChange={(e) =>
                    setInput({
                      ...input,
                      roi_inputs: {
                        ...input.roi_inputs,
                        direct_cost: Number(e.target.value) || 0,
                      },
                    })
                  }
                  className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-card border border-control rounded-md"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="w06-travel-cost"
                  className="block text-xs font-medium text-ink-secondary"
                >
                  Travel Cost (£)
                </label>
                <input
                  id="w06-travel-cost"
                  type="number"
                  min={0}
                  value={input.roi_inputs.travel_cost}
                  onChange={(e) =>
                    setInput({
                      ...input,
                      roi_inputs: {
                        ...input.roi_inputs,
                        travel_cost: Number(e.target.value) || 0,
                      },
                    })
                  }
                  className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-card border border-control rounded-md"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="w06-learner-hours"
                  className="block text-xs font-medium text-ink-secondary"
                >
                  Learner Hours
                </label>
                <input
                  id="w06-learner-hours"
                  type="number"
                  min={0}
                  value={input.roi_inputs.learner_hours}
                  onChange={(e) =>
                    setInput({
                      ...input,
                      roi_inputs: {
                        ...input.roi_inputs,
                        learner_hours: Number(e.target.value) || 0,
                      },
                    })
                  }
                  className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-card border border-control rounded-md"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="w06-hourly-cost"
                  className="block text-xs font-medium text-ink-secondary"
                >
                  Hourly Cost (£)
                </label>
                <input
                  id="w06-hourly-cost"
                  type="number"
                  min={0}
                  value={input.roi_inputs.hourly_cost}
                  onChange={(e) =>
                    setInput({
                      ...input,
                      roi_inputs: {
                        ...input.roi_inputs,
                        hourly_cost: Number(e.target.value) || 0,
                      },
                    })
                  }
                  className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-card border border-control rounded-md"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="w06-benefit"
                  className="block text-xs font-medium text-ink-secondary"
                >
                  Attributable Benefit (£)
                </label>
                <input
                  id="w06-benefit"
                  type="number"
                  placeholder="Blank = missing"
                  value={
                    input.roi_inputs.attributable_benefit === null
                      ? ''
                      : input.roi_inputs.attributable_benefit
                  }
                  onChange={(e) => {
                    const v = e.target.value.trim();
                    setInput({
                      ...input,
                      roi_inputs: {
                        ...input.roi_inputs,
                        attributable_benefit: v === '' ? null : Number(v),
                      },
                    });
                  }}
                  className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-card border border-control rounded-md"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label
                htmlFor="w06-isolation-method"
                className="block text-xs font-medium text-ink-secondary"
              >
                Isolation Method (Leave blank to verify S2 ROI blocking)
              </label>
              <input
                id="w06-isolation-method"
                type="text"
                placeholder="Blank -> ROI blocked in S2"
                value={input.roi_inputs.isolation_method}
                onChange={(e) =>
                  setInput({
                    ...input,
                    roi_inputs: {
                      ...input.roi_inputs,
                      isolation_method: e.target.value,
                    },
                  })
                }
                className={`w-full px-3 py-1.5 text-xs bg-card border rounded-md ${
                  !input.roi_inputs.isolation_method.trim()
                    ? 'border-[var(--status-amber-border)] bg-[var(--status-amber-tint)] text-status-amber'
                    : 'border-control text-ink'
                }`}
              />
            </div>
          </div>

          {/* Row 3: Comparison Group + Sample Sizes & Business KPI */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Comparison Group */}
            <div className="p-4 border border-subtle rounded-md space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-ink">
                  Comparison Group &amp; Attribution Rule
                </span>
                <label className="inline-flex items-center gap-2 text-xs font-medium text-ink-secondary cursor-pointer">
                  <input
                    type="checkbox"
                    checked={input.comparison_group.has_comparison_group}
                    onChange={(e) =>
                      setInput({
                        ...input,
                        comparison_group: {
                          ...input.comparison_group,
                          has_comparison_group: e.target.checked,
                        },
                      })
                    }
                    className="rounded border-control text-accent"
                  />
                  <span>Comparison group present</span>
                </label>
              </div>

              <p className="text-xs text-ink-muted">
                {input.comparison_group.has_comparison_group
                  ? 'Comparison group active: W06 compares baseline-to-post movement against the control group.'
                  : 'No comparison group: W06 MUST state "associated with" and NEVER describe gains as "caused by training".'}
              </p>

              <div className="grid grid-cols-3 gap-2.5">
                <div className="space-y-1">
                  <label
                    htmlFor="w06-cg-size"
                    className="block text-[11px] font-medium text-ink-secondary"
                  >
                    Control n
                  </label>
                  <input
                    id="w06-cg-size"
                    type="number"
                    min={0}
                    disabled={!input.comparison_group.has_comparison_group}
                    value={input.comparison_group.comparison_group_size ?? ''}
                    onChange={(e) => {
                      const v = e.target.value.trim();
                      setInput({
                        ...input,
                        comparison_group: {
                          ...input.comparison_group,
                          comparison_group_size: v === '' ? null : Number(v),
                        },
                      });
                    }}
                    className="w-full px-2 py-1.5 text-xs font-mono tabular-nums bg-card border border-control rounded disabled:bg-raised disabled:text-ink-muted"
                  />
                </div>
                <div className="space-y-1">
                  <label
                    htmlFor="w06-cg-base"
                    className="block text-[11px] font-medium text-ink-secondary"
                  >
                    Control Baseline
                  </label>
                  <input
                    id="w06-cg-base"
                    type="number"
                    step="0.1"
                    disabled={!input.comparison_group.has_comparison_group}
                    value={input.comparison_group.comparison_baseline_value ?? ''}
                    onChange={(e) => {
                      const v = e.target.value.trim();
                      setInput({
                        ...input,
                        comparison_group: {
                          ...input.comparison_group,
                          comparison_baseline_value: v === '' ? null : Number(v),
                        },
                      });
                    }}
                    className="w-full px-2 py-1.5 text-xs font-mono tabular-nums bg-card border border-control rounded disabled:bg-raised disabled:text-ink-muted"
                  />
                </div>
                <div className="space-y-1">
                  <label
                    htmlFor="w06-cg-post"
                    className="block text-[11px] font-medium text-ink-secondary"
                  >
                    Control Post
                  </label>
                  <input
                    id="w06-cg-post"
                    type="number"
                    step="0.1"
                    disabled={!input.comparison_group.has_comparison_group}
                    value={input.comparison_group.comparison_post_value ?? ''}
                    onChange={(e) => {
                      const v = e.target.value.trim();
                      setInput({
                        ...input,
                        comparison_group: {
                          ...input.comparison_group,
                          comparison_post_value: v === '' ? null : Number(v),
                        },
                      });
                    }}
                    className="w-full px-2 py-1.5 text-xs font-mono tabular-nums bg-card border border-control rounded disabled:bg-raised disabled:text-ink-muted"
                  />
                </div>
              </div>
            </div>

            {/* Sample Sizes & Business KPI */}
            <div className="p-4 border border-subtle rounded-md space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-ink">
                  Sample Sizes &amp; L4 Business KPI (Small sample threshold: n &lt;{' '}
                  {input.sample_metrics.small_sample_threshold})
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="space-y-1">
                  <label
                    htmlFor="w06-threshold"
                    className="block text-[11px] font-medium text-ink-secondary"
                  >
                    Small-n Threshold
                  </label>
                  <input
                    id="w06-threshold"
                    type="number"
                    min={2}
                    max={200}
                    value={input.sample_metrics.small_sample_threshold}
                    onChange={(e) =>
                      setInput({
                        ...input,
                        sample_metrics: {
                          ...input.sample_metrics,
                          small_sample_threshold: Math.max(
                            2,
                            Number(e.target.value) || 15
                          ),
                        },
                      })
                    }
                    className="w-full px-2 py-1.5 text-xs font-mono tabular-nums bg-card border border-control rounded"
                  />
                </div>
                <div className="space-y-1">
                  <label
                    htmlFor="w06-l1-n"
                    className="block text-[11px] font-medium text-ink-secondary"
                  >
                    L1 Surveys (n)
                  </label>
                  <input
                    id="w06-l1-n"
                    type="number"
                    min={0}
                    value={input.sample_metrics.survey_responses ?? ''}
                    onChange={(e) => {
                      const v = e.target.value.trim();
                      setInput({
                        ...input,
                        sample_metrics: {
                          ...input.sample_metrics,
                          survey_responses: v === '' ? null : Number(v),
                        },
                      });
                    }}
                    className="w-full px-2 py-1.5 text-xs font-mono tabular-nums bg-card border border-control rounded"
                  />
                </div>
                <div className="space-y-1">
                  <label
                    htmlFor="w06-l2-n"
                    className="block text-[11px] font-medium text-ink-secondary"
                  >
                    L2 Scores (n)
                  </label>
                  <input
                    id="w06-l2-n"
                    type="number"
                    min={0}
                    value={input.sample_metrics.score_participants ?? ''}
                    onChange={(e) => {
                      const v = e.target.value.trim();
                      setInput({
                        ...input,
                        sample_metrics: {
                          ...input.sample_metrics,
                          score_participants: v === '' ? null : Number(v),
                        },
                      });
                    }}
                    className="w-full px-2 py-1.5 text-xs font-mono tabular-nums bg-card border border-control rounded"
                  />
                </div>
                <div className="space-y-1">
                  <label
                    htmlFor="w06-l3-n"
                    className="block text-[11px] font-medium text-ink-secondary"
                  >
                    L3 Observed (n)
                  </label>
                  <input
                    id="w06-l3-n"
                    type="number"
                    min={0}
                    value={input.sample_metrics.observed_count ?? ''}
                    onChange={(e) => {
                      const v = e.target.value.trim();
                      setInput({
                        ...input,
                        sample_metrics: {
                          ...input.sample_metrics,
                          observed_count: v === '' ? null : Number(v),
                        },
                      });
                    }}
                    className="w-full px-2 py-1.5 text-xs font-mono tabular-nums bg-card border border-control rounded"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2.5 pt-1">
                <div className="space-y-1">
                  <label
                    htmlFor="w06-kpi-base"
                    className="block text-[11px] font-medium text-ink-secondary"
                  >
                    L4 Baseline ({input.sample_metrics.business_kpi_unit})
                  </label>
                  <input
                    id="w06-kpi-base"
                    type="number"
                    step="0.1"
                    value={input.sample_metrics.business_kpi_baseline ?? ''}
                    onChange={(e) => {
                      const v = e.target.value.trim();
                      setInput({
                        ...input,
                        sample_metrics: {
                          ...input.sample_metrics,
                          business_kpi_baseline: v === '' ? null : Number(v),
                        },
                      });
                    }}
                    className="w-full px-2 py-1.5 text-xs font-mono tabular-nums bg-card border border-control rounded"
                  />
                </div>
                <div className="space-y-1">
                  <label
                    htmlFor="w06-kpi-post"
                    className="block text-[11px] font-medium text-ink-secondary"
                  >
                    L4 Post ({input.sample_metrics.business_kpi_unit})
                  </label>
                  <input
                    id="w06-kpi-post"
                    type="number"
                    step="0.1"
                    value={input.sample_metrics.business_kpi_post ?? ''}
                    onChange={(e) => {
                      const v = e.target.value.trim();
                      setInput({
                        ...input,
                        sample_metrics: {
                          ...input.sample_metrics,
                          business_kpi_post: v === '' ? null : Number(v),
                        },
                      });
                    }}
                    className="w-full px-2 py-1.5 text-xs font-mono tabular-nums bg-card border border-control rounded"
                  />
                </div>
                <div className="space-y-1">
                  <label
                    htmlFor="w06-kpi-target"
                    className="block text-[11px] font-medium text-ink-secondary"
                  >
                    L4 Target ({input.sample_metrics.business_kpi_unit})
                  </label>
                  <input
                    id="w06-kpi-target"
                    type="number"
                    step="0.1"
                    value={input.sample_metrics.business_kpi_target ?? ''}
                    onChange={(e) => {
                      const v = e.target.value.trim();
                      setInput({
                        ...input,
                        sample_metrics: {
                          ...input.sample_metrics,
                          business_kpi_target: v === '' ? null : Number(v),
                        },
                      });
                    }}
                    className="w-full px-2 py-1.5 text-xs font-mono tabular-nums bg-card border border-control rounded"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Execution Bar */}
          <div className="pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-4">
              <div
                role="group"
                aria-label="W06 execution mode"
                className="inline-flex items-center p-1 bg-raised rounded-md border border-subtle"
              >
                <button
                  type="button"
                  onClick={() => setExecutionMode('demo_saved')}
                  aria-pressed={executionMode === 'demo_saved'}
                  className={`px-3 py-1.5 text-xs font-medium rounded transition-colors ${
                    executionMode === 'demo_saved'
                      ? 'bg-card text-ink shadow-xs'
                      : 'text-ink-secondary hover:text-ink'
                  }`}
                >
                  Demo Mode (Saved)
                </button>
                <button
                  type="button"
                  onClick={() => setExecutionMode('live_gemini')}
                  aria-pressed={executionMode === 'live_gemini'}
                  className={`px-3 py-1.5 text-xs font-medium rounded transition-colors ${
                    executionMode === 'live_gemini'
                      ? 'bg-card text-ink shadow-xs'
                      : 'text-ink-secondary hover:text-ink'
                  }`}
                >
                  Live Gemini (Server)
                </button>
              </div>

              <label className="inline-flex items-center gap-2 text-xs text-ink-secondary cursor-pointer">
                <input
                  type="checkbox"
                  checked={queueToS3}
                  onChange={(e) => setQueueToS3(e.target.checked)}
                  className="rounded border-control text-accent"
                />
                <span>Queue valid drafts via W11 to S3 Approval Queue</span>
              </label>
            </div>

            <button
              type="button"
              onClick={() => void handleRun()}
              disabled={!canRun || running}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-primary hover:bg-primary-hover disabled:bg-raised disabled:text-ink-muted disabled:cursor-not-allowed rounded-md transition-colors min-h-[40px] shrink-0"
            >
              <Play className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{running ? 'Running W06...' : 'Run W06'}</span>
            </button>
          </div>

          {!canRun && (
            <p className="text-xs text-status-amber">
              {demoRole === 'viewer'
                ? 'Viewer role is read-only. Switch to L&D Manager or Head of L&D to run Worker W06.'
                : 'System or Worker W06 is paused. Resume before running.'}
            </p>
          )}
        </div>
      )}

      {/* Error */}
      {error && (
        <div
          role="alert"
          className="mx-6 my-4 p-4 bg-[var(--status-red-tint)] border border-[var(--status-red-border)] rounded-md text-sm text-status-red flex items-start justify-between gap-3"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            aria-label="Dismiss error"
            className="text-status-red hover:text-status-red"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Structured ResultEnvelope Output */}
      {runResult && (
        <div className="px-6 py-6 space-y-6 bg-chrome">
          {/* Status Header Bar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-subtle">
            <div className="flex flex-wrap items-center gap-2.5 text-xs">
              <span className="font-mono font-semibold text-ink">
                {runResult.result_envelope.task_id}
              </span>
              <span className="text-ink-muted" aria-hidden="true">
                ·
              </span>
              <span
                className={`font-mono font-semibold uppercase ${
                  runResult.result_envelope.status === 'complete'
                    ? 'text-status-green'
                    : runResult.result_envelope.status === 'partial'
                      ? 'text-status-amber'
                      : 'text-status-red'
                }`}
              >
                Status: {runResult.result_envelope.status}
              </span>
              <span className="text-ink-muted" aria-hidden="true">
                ·
              </span>
              <span
                className={`inline-flex items-center gap-1 font-mono font-semibold ${
                  runResult.validation.valid ? 'text-status-green' : 'text-status-red'
                }`}
              >
                {runResult.validation.valid ? (
                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                <span>
                  M0 Validator: {runResult.validation.valid ? 'PASS' : 'REJECTED'}
                </span>
              </span>
              <span className="text-ink-muted" aria-hidden="true">
                ·
              </span>
              <span className="font-mono text-ink-secondary">
                {runResult.mode_used === 'live_gemini'
                  ? `Live Gemini (${runResult.model_name})`
                  : 'Demo Mode (Saved)'}
              </span>
            </div>

            <button
              type="button"
              onClick={() => setShowRawJson((v) => !v)}
              className="inline-flex items-center gap-1 text-xs font-medium text-ink-secondary hover:text-ink self-start sm:self-auto"
            >
              {showRawJson ? (
                <ChevronUp className="w-4 h-4" aria-hidden="true" />
              ) : (
                <ChevronDown className="w-4 h-4" aria-hidden="true" />
              )}
              <span>{showRawJson ? 'Hide Raw Envelope' : 'Raw Envelope JSON'}</span>
            </button>
          </div>

          {/* Governance Alert Banners */}
          {runResult.server_analysis.s2_cost_and_roi.roi_status === 'blocked' && (
            <div
              role="alert"
              className="p-4 bg-[var(--status-red-tint)] border border-[var(--status-red-border)] rounded-md space-y-1"
            >
              <div className="flex items-center gap-2 text-sm font-semibold text-status-red">
                <ShieldAlert className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>S2 ROI Blocked — No Estimated ROI Issued</span>
              </div>
              <p className="text-xs text-status-red">
                Reason:{' '}
                <strong>
                  {runResult.server_analysis.s2_cost_and_roi.blocked_reason}
                </strong>{' '}
                S2 calculated total programme cost at £
                {runResult.server_analysis.s2_cost_and_roi.programme_cost.toLocaleString()}
                , and blocked ROI until the missing input is supplied.
              </p>
            </div>
          )}

          {!runResult.server_analysis.has_comparison_group && (
            <div
              role="status"
              className="p-4 bg-[var(--status-amber-tint)] border border-[var(--status-amber-border)] rounded-md space-y-1"
            >
              <div className="flex items-center gap-2 text-sm font-semibold text-status-amber">
                <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>
                  No Comparison Group — Strict &ldquo;Associated With&rdquo;
                  Wording Enforced
                </span>
              </div>
              <p className="text-xs text-status-amber">
                Without a control/comparison group, observed business KPI changes
                are reported strictly as{' '}
                <strong className="font-mono">associated with</strong> the
                programme and are never described as caused by training.
              </p>
            </div>
          )}

          {runResult.server_analysis.has_small_sample && (
            <div
              role="alert"
              className="p-4 bg-[var(--status-amber-tint)] border border-[var(--status-amber-border)] rounded-md space-y-1.5"
            >
              <div className="flex items-center gap-2 text-sm font-semibold text-status-amber">
                <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>
                  Small Samples Flagged ({runResult.server_analysis.small_sample_flags.length}{' '}
                  below n = {runResult.server_analysis.small_sample_threshold})
                </span>
              </div>
              <ul className="list-disc pl-5 text-xs text-status-amber space-y-0.5">
                {runResult.server_analysis.small_sample_flags.map((sf, idx) => (
                  <li key={idx}>{sf.warning}</li>
                ))}
              </ul>
            </div>
          )}

          {/* 5-Column Server Metric Strip */}
          <div className="bg-card border border-subtle rounded-md grid grid-cols-2 lg:grid-cols-5 divide-y lg:divide-y-0 lg:divide-x divide-subtle">
            <div className="p-4">
              <p className="text-xs text-ink-muted">S2 ROI Status</p>
              <p
                className={`mt-1 font-mono text-sm font-semibold tabular-nums ${
                  runResult.server_analysis.s2_cost_and_roi.roi_status ===
                  'calculated'
                    ? 'text-status-green'
                    : 'text-status-red'
                }`}
              >
                {runResult.server_analysis.s2_cost_and_roi.roi_status ===
                'calculated'
                  ? `${runResult.server_analysis.s2_cost_and_roi.roi_pct}%`
                  : 'BLOCKED'}
              </p>
            </div>
            <div className="p-4">
              <p className="text-xs text-ink-muted">S2 Programme Cost</p>
              <p className="mt-1 font-mono text-sm font-semibold text-ink tabular-nums">
                £
                {runResult.server_analysis.s2_cost_and_roi.programme_cost.toLocaleString()}
              </p>
            </div>
            <div className="p-4">
              <p className="text-xs text-ink-muted">Attribution Rule</p>
              <p className="mt-1 font-mono text-xs font-semibold text-ink">
                {runResult.server_analysis.required_attribution_phrase}
              </p>
            </div>
            <div className="p-4">
              <p className="text-xs text-ink-muted">Small Samples Flagged</p>
              <p
                className={`mt-1 font-mono text-sm font-semibold tabular-nums ${
                  runResult.server_analysis.has_small_sample
                    ? 'text-status-amber'
                    : 'text-status-green'
                }`}
              >
                {runResult.server_analysis.small_sample_flags.length}
              </p>
            </div>
            <div className="p-4">
              <p className="text-xs text-ink-muted">S3 Approvals Queued</p>
              <p className="mt-1 font-mono text-sm font-semibold text-ink tabular-nums">
                {runResult.created_approval_ids.length}
              </p>
              {runResult.w11_review_note && (
                <p className="text-[11px] text-ink-muted mt-0.5 truncate">
                  W11: {runResult.w11_review_note}
                </p>
              )}
            </div>
          </div>

          {/* Four-Level Measured Results Strip */}
          <div className="bg-card border border-subtle rounded-md overflow-hidden">
            <div className="px-5 py-3 border-b border-subtle flex items-center justify-between">
              <div className="flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-ink-muted" aria-hidden="true" />
                <h3 className="text-sm font-semibold text-ink">
                  Kirkpatrick L1–L4 Measured Results (Missing Values Never
                  Estimated)
                </h3>
              </div>
              <span className="font-mono text-xs text-ink-muted">
                Backwards planned (L4→L1):{' '}
                {runResult.server_analysis.planned_backwards_l4_to_l1
                  ? 'Yes'
                  : 'No'}
              </span>
            </div>
            <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-subtle text-xs">
              <div className="p-4 space-y-1">
                <p className="font-mono text-ink-muted">L1 Reaction · same day</p>
                <p className="font-mono text-base font-semibold text-ink tabular-nums">
                  {runResult.server_analysis.l1_satisfaction_pct !== null
                    ? `${runResult.server_analysis.l1_satisfaction_pct}%`
                    : 'Missing'}
                </p>
              </div>
              <div className="p-4 space-y-1">
                <p className="font-mono text-ink-muted">
                  L2 Learning · end of course
                </p>
                <p className="font-mono text-base font-semibold text-ink tabular-nums">
                  {runResult.server_analysis.l2_learning_gain_pts !== null
                    ? `+${runResult.server_analysis.l2_learning_gain_pts} pts`
                    : 'Missing'}
                </p>
              </div>
              <div className="p-4 space-y-1">
                <p className="font-mono text-ink-muted">
                  L3 Behaviour · 30-90 days
                </p>
                <p className="font-mono text-base font-semibold text-ink tabular-nums">
                  {runResult.server_analysis.l3_behaviour_transfer_pct !== null
                    ? `${runResult.server_analysis.l3_behaviour_transfer_pct}%`
                    : 'Missing'}
                </p>
              </div>
              <div className="p-4 space-y-1">
                <p className="font-mono text-ink-muted">
                  L4 Results · 90-180 days
                </p>
                <p className="font-mono text-base font-semibold text-ink tabular-nums">
                  {runResult.server_analysis.business_kpi_change !== null
                    ? `${runResult.server_analysis.business_kpi_change >= 0 ? '+' : ''}${runResult.server_analysis.business_kpi_change} (${runResult.server_analysis.business_kpi_change_pct ?? 0}%)`
                    : 'Missing'}
                </p>
                {runResult.server_analysis.net_vs_comparison_diff !== null && (
                  <p className="text-[11px] font-mono text-status-green tabular-nums">
                    Net vs control:{' '}
                    {runResult.server_analysis.net_vs_comparison_diff >= 0
                      ? '+'
                      : ''}
                    {runResult.server_analysis.net_vs_comparison_diff}
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Deliverables Grid */}
          {runResult.result_envelope.deliverables.length > 0 && (
            <div className="space-y-3">
              <h3 className="text-sm font-semibold text-ink">
                Draft Deliverables ({runResult.result_envelope.deliverables.length})
              </h3>
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {runResult.result_envelope.deliverables.map((d, idx) => {
                  const contentSummary =
                    typeof d.content?.summary === 'string'
                      ? d.content.summary
                      : d.why_framework;
                  return (
                    <article
                      key={`${d.duty_id}-${d.type}-${idx}`}
                      className="bg-card border border-subtle rounded-md p-4 space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="font-mono text-[11px] text-ink-muted">
                            {d.duty_id} · {d.mode} · {d.framework}
                          </p>
                          <h4 className="text-sm font-semibold text-ink font-mono">
                            {d.type}
                          </h4>
                        </div>
                        <span
                          className={`font-mono text-xs font-semibold shrink-0 ${
                            d.approval_level === 'L0'
                              ? 'text-status-green'
                              : 'text-accent'
                          }`}
                        >
                          {d.approval_level}
                        </span>
                      </div>

                      <p className="text-xs text-ink-secondary leading-relaxed">
                        {contentSummary}
                      </p>

                      {d.type === 'roi_note' && (
                        <div className="p-2.5 bg-chrome border border-subtle rounded text-[11px] font-mono space-y-0.5 tabular-nums">
                          <div>
                            roi_status:{' '}
                            <strong
                              className={
                                d.content.roi_status === 'calculated'
                                  ? 'text-status-green'
                                  : 'text-status-red'
                              }
                            >
                              {String(d.content.roi_status)}
                            </strong>{' '}
                            · roi_pct:{' '}
                            <strong>
                              {d.content.roi_pct !== null &&
                              d.content.roi_pct !== undefined
                                ? `${String(d.content.roi_pct)}%`
                                : 'BLOCKED'}
                            </strong>
                          </div>
                          <div className="text-ink-secondary">
                            cost: £{String(d.content.programme_cost)} · net_benefit:{' '}
                            {d.content.net_benefit !== null &&
                            d.content.net_benefit !== undefined
                              ? `£${String(d.content.net_benefit)}`
                              : 'n/a'}
                          </div>
                        </div>
                      )}

                      {d.type === 'reporting_pack' && (
                        <div className="p-2.5 bg-chrome border border-subtle rounded text-[11px] font-mono text-ink-secondary">
                          Cadences: weekly_update · monthly_dashboard ·
                          quarterly_review · annual_report (L0 draft / L1 sharing)
                        </div>
                      )}

                      <div className="pt-2 border-t border-subtle grid grid-cols-2 gap-2 text-[11px] text-ink-muted">
                        <div>
                          <span className="font-medium text-ink-secondary">Owner:</span>{' '}
                          {d.owner}
                        </div>
                        <div className="text-right font-mono tabular-nums">
                          Due {d.due_date}
                        </div>
                        <div className="col-span-2">
                          <span className="font-medium text-ink-secondary">
                            Success measure:
                          </span>{' '}
                          {d.success_measure}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            </div>
          )}

          {/* Findings, Open Questions & Missing Data */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-card border border-subtle rounded-md p-4 space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-secondary">
                Findings ({runResult.result_envelope.findings.length})
              </h3>
              <ul className="space-y-2 text-xs text-ink-secondary">
                {runResult.result_envelope.findings.map((f, idx) => (
                  <li key={idx} className="space-y-0.5">
                    <p className="font-medium text-ink">{f.evidence}</p>
                    <p className="text-ink-muted">
                      Likely cause: {f.likely_cause} · Confidence: {f.confidence}
                    </p>
                  </li>
                ))}
              </ul>
            </div>

            <div className="bg-card border border-subtle rounded-md p-4 space-y-3">
              <div className="space-y-1.5">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-secondary flex items-center gap-1.5">
                  <HelpCircle className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>
                    Open Questions ({runResult.result_envelope.questions.length})
                  </span>
                </h3>
                {runResult.result_envelope.questions.length === 0 ? (
                  <p className="text-xs text-ink-muted">None raised.</p>
                ) : (
                  <ul className="list-disc pl-4 space-y-1 text-xs text-ink-secondary">
                    {runResult.result_envelope.questions.map((q, idx) => (
                      <li key={idx}>{q}</li>
                    ))}
                  </ul>
                )}
              </div>

              {runResult.result_envelope.missing_data.length > 0 && (
                <div className="pt-2 border-t border-subtle space-y-1">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-status-amber">
                    Missing Data ({runResult.result_envelope.missing_data.length})
                  </h4>
                  <ul className="list-disc pl-4 space-y-1 text-xs text-status-amber">
                    {runResult.result_envelope.missing_data.map((m, idx) => (
                      <li key={idx}>
                        <span className="font-mono font-semibold">{m.field}</span>:{' '}
                        {m.reason}{' '}
                        <span className="text-status-amber">
                          (Owner: {m.data_owner})
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>

          {/* Raw Envelope JSON */}
          {showRawJson && (
            <CodeBlock
              label="Structured JSON ResultEnvelope (W06)"
              content={JSON.stringify(runResult.result_envelope, null, 2)}
              maxHeightClass="max-h-96"
            />
          )}
        </div>
      )}
    </section>
  );
}
