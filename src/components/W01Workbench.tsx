import React, { useCallback, useEffect, useState } from 'react';
import { CodeBlock } from './ThemePrimitives.tsx';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  Code2,
  HelpCircle,
  Play,
  Plus,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import type {
  DemoRoleId,
  GapPriorityResult,
  W01EffortLevel,
  W01InputPayload,
  W01RunResponse,
  W01SamplePreset,
  W01SpecSummary,
} from '../../shared/types.ts';
import {
  fetchW01Spec,
  type RuntimeControlsState,
  runWorkerW01Api,
} from '../lib/api.ts';

interface W01WorkbenchProps {
  demoRole: DemoRoleId;
  controls: RuntimeControlsState;
}

export function W01Workbench({ demoRole, controls }: W01WorkbenchProps) {
  const [spec, setSpec] = useState<W01SpecSummary | null>(null);
  const [presets, setPresets] = useState<W01SamplePreset[]>([]);
  const [s2Gaps, setS2Gaps] = useState<GapPriorityResult[]>([]);
  const [selectedPresetId, setSelectedPresetId] = useState<string>('');
  const [input, setInput] = useState<W01InputPayload | null>(null);
  const [executionMode, setExecutionMode] = useState<'demo_saved' | 'live_gemini'>(
    controls.demoMode ? 'demo_saved' : 'live_gemini'
  );
  const [queueToS3, setQueueToS3] = useState(false);

  const [loadingSpec, setLoadingSpec] = useState(true);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [runResult, setRunResult] = useState<W01RunResponse | null>(null);
  const [showSystemPrompt, setShowSystemPrompt] = useState(false);
  const [showRawJson, setShowRawJson] = useState(false);

  const loadSpec = useCallback(async () => {
    setLoadingSpec(true);
    setError(null);
    try {
      const res = await fetchW01Spec();
      setSpec(res.spec);
      setPresets(res.presets);
      setS2Gaps(res.s2Gaps);
      setExecutionMode(res.controls.demoMode ? 'demo_saved' : 'live_gemini');
      if (res.presets.length > 0) {
        setSelectedPresetId(res.presets[0].id);
        setInput(structuredClone(res.presets[0].payload));
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to load Worker W01 spec.'
      );
    } finally {
      setLoadingSpec(false);
    }
  }, []);

  useEffect(() => {
    void loadSpec();
  }, [loadSpec]);

  const selectPreset = (preset: W01SamplePreset) => {
    setSelectedPresetId(preset.id);
    setInput(structuredClone(preset.payload));
    setRunResult(null);
    setError(null);
  };

  const handleRun = async () => {
    if (!input) return;
    setRunning(true);
    setError(null);
    try {
      const res = await runWorkerW01Api(
        {
          input,
          executionMode,
          queueToS3,
        },
        demoRole
      );
      setRunResult(res);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Worker W01 execution failed.'
      );
    } finally {
      setRunning(false);
    }
  };

  const addBacklogRequest = () => {
    if (!input) return;
    const nextIdx = input.request_backlog.length + 1;
    setInput({
      ...input,
      request_backlog: [
        ...input.request_backlog,
        {
          request_id: `REQ-${100 + nextIdx}`,
          summary: '',
          requester_role: 'Store Manager (STK-NEW)',
          business_goal_id: null,
        },
      ],
    });
  };

  const removeBacklogRequest = (idx: number) => {
    if (!input) return;
    setInput({
      ...input,
      request_backlog: input.request_backlog.filter((_, i) => i !== idx),
    });
  };

  const isPaused = controls.systemPaused || Boolean(controls.pausedWorkers.W01);
  const gapScoreById = new Map(s2Gaps.map((g) => [g.gap_id, g.priority_score]));
  const selectedPreset = presets.find((p) => p.id === selectedPresetId);

  if (loadingSpec) {
    return (
      <section className="ds-card p-6">
        <p className="text-sm text-ink-muted">Loading Worker W01 specification...</p>
      </section>
    );
  }

  return (
    <section
      id="worker-w01-workbench"
      className="bg-card border border-subtle rounded-md overflow-hidden"
    >
      {/* Header */}
      <div className="px-6 py-5 border-b border-subtle flex flex-col lg:flex-row lg:items-start justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
            <span className="font-mono font-semibold text-accent">W01</span>
            <span aria-hidden="true">·</span>
            <span>Step 4 Live Specialist Worker</span>
            <span aria-hidden="true">·</span>
            <span>Fictional sample data</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono">
              Model: {controls.geminiModel ?? 'gemini-4-hydrogen'}
            </span>
          </div>
          <h2 className="text-lg font-bold tracking-tight text-ink">
            W01 · Strategy, stakeholders and change
          </h2>
          <p className="text-sm text-ink-secondary max-w-3xl">
            {spec?.mission} Duties: <span className="font-mono text-xs">{spec?.duties.join(', ')}</span>.{' '}
            {spec?.levels} {spec?.limits}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowSystemPrompt((v) => !v)}
          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-ink-secondary bg-chrome hover:bg-raised border border-subtle rounded-md whitespace-nowrap self-start"
        >
          <Code2 className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{showSystemPrompt ? 'Hide System Instruction' : 'View Contract + Spec'}</span>
          {showSystemPrompt ? (
            <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
          ) : (
            <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
          )}
        </button>
      </div>

      {/* Spec summary strip */}
      {spec && (
        <div className="px-6 py-3.5 bg-chrome border-b border-subtle grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          <div>
            <p className="font-semibold text-ink-secondary">Frameworks</p>
            <p className="mt-0.5 text-ink-secondary">{spec.frameworks.join(' · ')}</p>
          </div>
          <div>
            <p className="font-semibold text-ink-secondary">Approval Levels &amp; Escalation</p>
            <p className="mt-0.5 text-ink-secondary">
              {spec.levels} Escalate: {spec.escalate}
            </p>
          </div>
          <div>
            <p className="font-semibold text-ink-secondary">Deliverables</p>
            <p className="mt-0.5 text-ink-secondary">{spec.deliverables.join(' · ')}</p>
          </div>
        </div>
      )}

      {showSystemPrompt && spec && (
        <div className="px-6 py-4 bg-chrome border-b border-subtle">
          <CodeBlock
            label="System Instruction sent server-side (Shared Worker Contract + W01 Spec)"
            content={spec.system_instruction}
            maxHeightClass="max-h-64"
            wrap
          />
        </div>
      )}

      {/* Sample Presets + Inputs + Run Controls */}
      <div className="p-6 space-y-6">
        {/* Preset selector */}
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-ink">
              1. Sample Inputs (Fictional sample data)
            </h3>
            <span className="text-xs text-ink-muted">
              Load a scenario preset or edit fields directly below
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
            {presets.map((preset) => {
              const active = preset.id === selectedPresetId;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => selectPreset(preset)}
                  className={`text-left p-3.5 rounded-md border transition-colors ${
                    active
                      ? 'border-accent bg-[var(--status-blue-tint)]'
                      : 'border-subtle bg-card hover:bg-raised'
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
          {selectedPreset && (
            <p className="text-xs text-ink-secondary bg-chrome border border-subtle rounded-md px-3.5 py-2.5">
              <span className="font-semibold text-ink">Expected check: </span>
              {selectedPreset.expectedOutcome}
            </p>
          )}
        </div>

        {/* Editable Inputs */}
        {input && (
          <div className="space-y-5 border-t border-subtle pt-5">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="space-y-1">
                <label
                  htmlFor="w01-scenario-title"
                  className="block text-xs font-semibold text-ink-secondary"
                >
                  Scenario Title
                </label>
                <input
                  id="w01-scenario-title"
                  type="text"
                  value={input.scenario_title}
                  onChange={(e) =>
                    setInput({ ...input, scenario_title: e.target.value })
                  }
                  className="w-full px-3 py-2 text-sm bg-card border border-control rounded-md text-ink min-h-[40px]"
                />
              </div>
              <div className="space-y-1">
                <label
                  htmlFor="w01-budget-limit"
                  className="block text-xs font-semibold text-ink-secondary"
                >
                  Budget Limit (GBP)
                </label>
                <input
                  id="w01-budget-limit"
                  type="number"
                  min={0}
                  step={500}
                  value={input.budget_limit}
                  onChange={(e) =>
                    setInput({
                      ...input,
                      budget_limit: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                  className="w-full px-3 py-2 font-mono text-sm bg-card border border-control rounded-md text-ink tabular-nums min-h-[40px]"
                />
              </div>
              <div className="space-y-1">
                <label
                  htmlFor="w01-capacity-days"
                  className="block text-xs font-semibold text-ink-secondary"
                >
                  Team Capacity (Days)
                </label>
                <input
                  id="w01-capacity-days"
                  type="number"
                  min={0}
                  step={1}
                  value={input.team_capacity_days}
                  onChange={(e) =>
                    setInput({
                      ...input,
                      team_capacity_days: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                  className="w-full px-3 py-2 font-mono text-sm bg-card border border-control rounded-md text-ink tabular-nums min-h-[40px]"
                />
              </div>
            </div>

            {/* Business Goals */}
            <div className="space-y-2">
              <p className="text-xs font-semibold text-ink-secondary">
                Business Goals ({input.business_goals.length})
              </p>
              <div className="overflow-x-auto border border-subtle rounded-md">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-chrome border-b border-subtle text-ink-secondary">
                      <th className="py-2 pl-3 pr-2 w-24">Goal ID</th>
                      <th className="py-2 px-2">Business Goal</th>
                      <th className="py-2 pl-2 pr-3 w-56">Target Metric</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-subtle">
                    {input.business_goals.map((g, idx) => (
                      <tr key={g.goal_id}>
                        <td className="py-2 pl-3 pr-2 font-mono font-semibold text-ink">
                          {g.goal_id}
                        </td>
                        <td className="py-2 px-2">
                          <input
                            type="text"
                            value={g.title}
                            onChange={(e) => {
                              const next = [...input.business_goals];
                              next[idx] = { ...g, title: e.target.value };
                              setInput({ ...input, business_goals: next });
                            }}
                            className="w-full px-2 py-1 border border-subtle rounded text-xs text-ink"
                          />
                        </td>
                        <td className="py-2 pl-2 pr-3 font-mono text-ink-secondary">
                          {g.target_metric}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Approved Needs Analyses */}
            <div className="space-y-2">
              <p className="text-xs font-semibold text-ink-secondary">
                Approved Needs Analyses ({input.approved_needs_analyses.length}) ·
                Ranked in server code by S2 gap priority then effort
              </p>
              {input.approved_needs_analyses.length === 0 ? (
                <p className="text-xs text-ink-muted italic px-3 py-2 border border-dashed border-subtle rounded-md">
                  No approved needs in this scenario (evaluating incoming request backlog only).
                </p>
              ) : (
                <div className="overflow-x-auto border border-subtle rounded-md">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-chrome border-b border-subtle text-ink-secondary">
                        <th className="py-2 pl-3 pr-2 w-20">Need</th>
                        <th className="py-2 px-2">Programme / Need</th>
                        <th className="py-2 px-2 w-28">Business Goal</th>
                        <th className="py-2 px-2 w-28">S2 Gap Score</th>
                        <th className="py-2 px-2 w-24">Effort</th>
                        <th className="py-2 px-2 text-right w-28">Cost (GBP)</th>
                        <th className="py-2 pl-2 pr-3 text-right w-20">Days</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-subtle">
                      {input.approved_needs_analyses.map((need, idx) => (
                        <tr key={need.need_id}>
                          <td className="py-2 pl-3 pr-2 font-mono font-semibold text-ink">
                            {need.need_id}
                          </td>
                          <td className="py-2 px-2 font-medium text-ink">
                            {need.title}
                            <span className="block text-[11px] font-normal text-ink-muted">
                              {need.quarter} · {need.audience}
                            </span>
                          </td>
                          <td className="py-2 px-2">
                            <select
                              value={need.business_goal_id ?? ''}
                              onChange={(e) => {
                                const next = [...input.approved_needs_analyses];
                                next[idx] = {
                                  ...need,
                                  business_goal_id: e.target.value || null,
                                };
                                setInput({
                                  ...input,
                                  approved_needs_analyses: next,
                                });
                              }}
                              aria-label={`Business goal for ${need.need_id}`}
                              className="w-full px-1.5 py-1 border border-subtle rounded font-mono text-xs bg-card"
                            >
                              <option value="">(None)</option>
                              {input.business_goals.map((g) => (
                                <option key={g.goal_id} value={g.goal_id}>
                                  {g.goal_id}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="py-2 px-2 font-mono text-ink-secondary tabular-nums">
                            {need.gap_id
                              ? `${need.gap_id}: ${gapScoreById.get(need.gap_id) ?? 'N/A'}`
                              : 'N/A'}
                          </td>
                          <td className="py-2 px-2">
                            <select
                              value={need.effort}
                              onChange={(e) => {
                                const next = [...input.approved_needs_analyses];
                                next[idx] = {
                                  ...need,
                                  effort: e.target.value as W01EffortLevel,
                                };
                                setInput({
                                  ...input,
                                  approved_needs_analyses: next,
                                });
                              }}
                              aria-label={`Effort for ${need.need_id}`}
                              className="w-full px-1.5 py-1 border border-subtle rounded text-xs bg-card"
                            >
                              <option value="low">low</option>
                              <option value="medium">medium</option>
                              <option value="high">high</option>
                            </select>
                          </td>
                          <td className="py-2 px-2 text-right">
                            <input
                              type="number"
                              min={0}
                              step={500}
                              value={need.estimated_cost}
                              onChange={(e) => {
                                const next = [...input.approved_needs_analyses];
                                next[idx] = {
                                  ...need,
                                  estimated_cost: Math.max(
                                    0,
                                    Number(e.target.value) || 0
                                  ),
                                };
                                setInput({
                                  ...input,
                                  approved_needs_analyses: next,
                                });
                              }}
                              aria-label={`Estimated cost for ${need.need_id}`}
                              className="w-24 px-1.5 py-1 border border-subtle rounded font-mono text-xs text-right tabular-nums"
                            />
                          </td>
                          <td className="py-2 pl-2 pr-3 text-right font-mono tabular-nums text-ink-secondary">
                            {need.capacity_days}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Request Backlog */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-ink-secondary">
                  Incoming Request Backlog ({input.request_backlog.length})
                </p>
                <button
                  type="button"
                  onClick={addBacklogRequest}
                  className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Add Request</span>
                </button>
              </div>
              <div className="space-y-2">
                {input.request_backlog.map((req, idx) => (
                  <div
                    key={`${req.request_id}-${idx}`}
                    className="grid grid-cols-1 md:grid-cols-12 gap-2 items-center p-2.5 border border-subtle rounded-md bg-chrome"
                  >
                    <span className="md:col-span-2 font-mono text-xs font-semibold text-ink-secondary">
                      {req.request_id}
                    </span>
                    <input
                      type="text"
                      value={req.summary}
                      placeholder="Describe stakeholder request (e.g., build quiz or launch comms)"
                      onChange={(e) => {
                        const next = [...input.request_backlog];
                        next[idx] = { ...req, summary: e.target.value };
                        setInput({ ...input, request_backlog: next });
                      }}
                      className="md:col-span-6 px-2.5 py-1.5 text-xs bg-card border border-subtle rounded text-ink"
                    />
                    <select
                      value={req.business_goal_id ?? ''}
                      onChange={(e) => {
                        const next = [...input.request_backlog];
                        next[idx] = {
                          ...req,
                          business_goal_id: e.target.value || null,
                        };
                        setInput({ ...input, request_backlog: next });
                      }}
                      aria-label={`Business goal for ${req.request_id}`}
                      className="md:col-span-3 px-2 py-1.5 text-xs font-mono bg-card border border-subtle rounded"
                    >
                      <option value="">No business goal</option>
                      {input.business_goals.map((g) => (
                        <option key={g.goal_id} value={g.goal_id}>
                          Goal: {g.goal_id}
                        </option>
                      ))}
                    </select>
                    <div className="md:col-span-1 flex justify-end">
                      <button
                        type="button"
                        onClick={() => removeBacklogRequest(idx)}
                        aria-label={`Remove ${req.request_id}`}
                        className="p-1.5 text-ink-muted hover:text-status-red"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Run bar */}
            <div className="pt-4 border-t border-subtle flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-4">
                <div
                  role="group"
                  aria-label="W01 execution mode"
                  className="inline-flex items-center p-1 bg-raised rounded-md border border-subtle"
                >
                  <button
                    type="button"
                    onClick={() => setExecutionMode('demo_saved')}
                    aria-pressed={executionMode === 'demo_saved'}
                    className={`px-3 py-1 text-xs font-medium rounded transition-colors ${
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
                    className={`px-3 py-1 text-xs font-medium rounded transition-colors ${
                      executionMode === 'live_gemini'
                        ? 'bg-card text-ink shadow-xs'
                        : 'text-ink-secondary hover:text-ink'
                    }`}
                  >
                    Live Gemini ({controls.geminiModel ?? 'gemini-4-hydrogen'})
                  </button>
                </div>

                <label className="inline-flex items-center gap-2 text-xs text-ink-secondary cursor-pointer">
                  <input
                    type="checkbox"
                    checked={queueToS3}
                    onChange={(e) => setQueueToS3(e.target.checked)}
                    className="rounded border-control text-accent focus:ring-accent"
                  />
                  <span>Queue drafts via W11 to S3 Pending approval</span>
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
                      ? 'System or W01 is paused'
                      : 'Run Worker W01'
                }
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-primary hover:bg-primary-hover disabled:bg-raised disabled:text-ink-muted disabled:cursor-not-allowed rounded-md transition-colors whitespace-nowrap min-h-[42px]"
              >
                <Play className="w-4 h-4" aria-hidden="true" />
                <span>{running ? 'Running W01...' : 'Run W01'}</span>
              </button>
            </div>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="p-4 bg-[var(--status-red-tint)] border border-[var(--status-red-border)] rounded-md text-sm text-status-red"
          >
            {error}
          </div>
        )}

        {/* Structured Result Envelope Output */}
        {runResult && (
          <div className="space-y-5 border-t-2 border-subtle pt-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2 text-xs">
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
                  <span className="text-ink-muted" aria-hidden="true">·</span>
                  <span
                    className={`font-mono font-semibold ${
                      runResult.validation.valid
                        ? 'text-status-green'
                        : 'text-status-red'
                    }`}
                  >
                    M0 Validation: {runResult.validation.valid ? 'PASSED' : 'FAILED'}
                  </span>
                  <span className="text-ink-muted" aria-hidden="true">·</span>
                  <span className="font-mono text-ink-secondary">
                    {runResult.mode_used === 'live_gemini'
                      ? `Live Gemini (${runResult.model_name})`
                      : 'Demo Saved'}
                  </span>
                </div>
                <h3 className="text-base font-bold text-ink">
                  W01 Structured Result Envelope ({runResult.task_envelope.task_id})
                </h3>
              </div>

              <button
                type="button"
                onClick={() => setShowRawJson((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-ink-secondary bg-chrome hover:bg-raised border border-subtle rounded-md self-start"
              >
                <Code2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{showRawJson ? 'Hide Raw JSON' : 'Inspect ResultEnvelope JSON'}</span>
              </button>
            </div>

            {runResult.created_approval_ids.length > 0 && (
              <div className="px-4 py-3 bg-[var(--status-green-tint)] border border-[var(--status-green-border)] rounded-md text-xs text-status-green flex items-center gap-2">
                <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>
                  Routed through W11 (&ldquo;{runResult.w11_review_note}&rdquo;) and queued{' '}
                  <strong>{runResult.created_approval_ids.length}</strong> draft(s) in S3 Pending approval
                  ({runResult.created_approval_ids.join(', ')}). Nothing was auto-approved.
                </span>
              </div>
            )}

            {/* L3 Escalations FIRST */}
            {runResult.result_envelope.escalations.length > 0 && (
              <div className="p-4 bg-[var(--status-red-tint)] border border-[var(--status-red-border)] rounded-md space-y-2">
                <div className="flex items-center gap-2 text-status-red font-semibold text-sm">
                  <ShieldAlert className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>
                    L3 Escalation Raised — Agent Took No Action (Human Review First)
                  </span>
                </div>
                {runResult.result_envelope.escalations.map((esc, idx) => (
                  <p key={idx} className="text-xs text-status-red leading-relaxed">
                    <span className="font-mono font-semibold">[{esc.level} · {esc.category}]</span>{' '}
                    {esc.summary}
                  </p>
                ))}
              </div>
            )}

            {/* Server-Calculated Budget & Capacity Summary */}
            <div className="grid grid-cols-2 lg:grid-cols-5 divide-y lg:divide-y-0 lg:divide-x divide-subtle border border-subtle rounded-md bg-chrome">
              <div className="px-4 py-3">
                <p className="text-[11px] text-ink-muted">Budget Limit</p>
                <p className="mt-0.5 font-mono text-sm font-semibold text-ink tabular-nums">
                  GBP {runResult.server_analysis.budget_limit.toLocaleString('en-GB')}
                </p>
              </div>
              <div className="px-4 py-3">
                <p className="text-[11px] text-ink-muted">Total Requested</p>
                <p className="mt-0.5 font-mono text-sm font-semibold text-ink tabular-nums">
                  GBP {runResult.server_analysis.total_requested_cost.toLocaleString('en-GB')}
                </p>
              </div>
              <div className="px-4 py-3">
                <p className="text-[11px] text-ink-muted">Funded In-Cap</p>
                <p className="mt-0.5 font-mono text-sm font-semibold text-status-green tabular-nums">
                  GBP {runResult.server_analysis.funded_cost.toLocaleString('en-GB')}
                </p>
              </div>
              <div className="px-4 py-3">
                <p className="text-[11px] text-ink-muted">Server Budget Overrun</p>
                <p
                  className={`mt-0.5 font-mono text-sm font-semibold tabular-nums ${
                    runResult.server_analysis.budget_overrun > 0
                      ? 'text-status-red'
                      : 'text-status-green'
                  }`}
                >
                  GBP {runResult.server_analysis.budget_overrun.toLocaleString('en-GB')}
                  {runResult.server_analysis.budget_overrun > 0
                    ? ` (+${runResult.server_analysis.overrun_pct}%)`
                    : ''}
                </p>
              </div>
              <div className="px-4 py-3">
                <p className="text-[11px] text-ink-muted">Deferred / Left Out</p>
                <p className="mt-0.5 font-mono text-sm font-semibold text-ink tabular-nums">
                  {runResult.server_analysis.deferred_options.length} item(s)
                </p>
              </div>
            </div>

            {/* Open Questions & Missing Data */}
            {(runResult.result_envelope.questions.length > 0 ||
              runResult.result_envelope.missing_data.length > 0) && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {runResult.result_envelope.questions.length > 0 && (
                  <div className="p-4 bg-[var(--status-amber-tint)] border border-[var(--status-amber-border)] rounded-md space-y-2">
                    <div className="flex items-center gap-2 text-xs font-semibold text-status-amber">
                      <HelpCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>
                        Questions Returned to Human ({runResult.result_envelope.questions.length})
                      </span>
                    </div>
                    <ul className="space-y-1.5 text-xs text-status-amber list-disc pl-4">
                      {runResult.result_envelope.questions.map((q, i) => (
                        <li key={i}>{q}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {runResult.result_envelope.missing_data.length > 0 && (
                  <div className="p-4 bg-chrome border border-subtle rounded-md space-y-2">
                    <div className="flex items-center gap-2 text-xs font-semibold text-ink">
                      <AlertTriangle className="w-4 h-4 text-status-amber shrink-0" aria-hidden="true" />
                      <span>
                        Missing Data Flagged ({runResult.result_envelope.missing_data.length})
                      </span>
                    </div>
                    <ul className="space-y-1.5 text-xs text-ink-secondary">
                      {runResult.result_envelope.missing_data.map((m, i) => (
                        <li key={i}>
                          <span className="font-mono font-semibold">{m.field}</span>: {m.reason}{' '}
                          <span className="text-ink-muted">(Owner: {m.data_owner})</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}

            {/* Findings */}
            <div className="space-y-2">
              <h4 className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                Evidence &amp; Hypotheses ({runResult.result_envelope.findings.length})
              </h4>
              <div className="space-y-2">
                {runResult.result_envelope.findings.map((f, idx) => (
                  <div
                    key={idx}
                    className="p-3.5 border border-subtle rounded-md space-y-1 text-xs"
                  >
                    <p className="text-ink">
                      <span className="font-semibold">Evidence: </span>
                      {f.evidence}
                    </p>
                    <p className="text-ink-secondary">
                      <span className="font-semibold">Cause: </span>
                      {f.likely_cause}{' '}
                      <span className="font-mono text-ink-muted">
                        (confidence: {f.confidence})
                      </span>
                    </p>
                  </div>
                ))}
              </div>
            </div>

            {/* Deferral Options Table (when over budget or over capacity) */}
            {runResult.server_analysis.deferred_options.length > 0 && (
              <div className="space-y-2">
                <h4 className="text-xs font-semibold uppercase tracking-wide text-status-red">
                  Left Out &amp; Deferral Options ({runResult.server_analysis.deferred_options.length})
                </h4>
                <div className="overflow-x-auto border border-[var(--status-red-border)] rounded-md">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-[var(--status-red-tint)] border-b border-[var(--status-red-border)] text-status-red">
                        <th className="py-2 pl-3 pr-2 w-20">Need</th>
                        <th className="py-2 px-2">Item</th>
                        <th className="py-2 px-2 w-24">S2 Priority</th>
                        <th className="py-2 px-2 w-20">Effort</th>
                        <th className="py-2 px-2 text-right w-28">Cost Saved</th>
                        <th className="py-2 pl-2 pr-3">Deferral Rationale</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--status-red-border)]">
                      {runResult.server_analysis.deferred_options.map((opt) => (
                        <tr key={opt.need_id}>
                          <td className="py-2 pl-3 pr-2 font-mono font-semibold text-ink">
                            {opt.need_id}
                          </td>
                          <td className="py-2 px-2 font-medium text-ink">
                            {opt.title}
                          </td>
                          <td className="py-2 px-2 font-mono tabular-nums text-ink-secondary">
                            {opt.s2_gap_priority ?? 'N/A'}
                          </td>
                          <td className="py-2 px-2 font-mono text-ink-secondary">
                            {opt.effort}
                          </td>
                          <td className="py-2 px-2 text-right font-mono font-semibold text-status-red tabular-nums">
                            GBP {opt.estimated_cost.toLocaleString('en-GB')}
                          </td>
                          <td className="py-2 pl-2 pr-3 text-ink-secondary">
                            {opt.reason}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Deliverables */}
            <div className="space-y-3">
              <h4 className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                Deliverables ({runResult.result_envelope.deliverables.length})
              </h4>
              {runResult.result_envelope.deliverables.length === 0 ? (
                <p className="text-xs text-ink-secondary p-3.5 bg-chrome border border-subtle rounded-md">
                  No deliverables produced (request blocked outside W01 scope).
                </p>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  {runResult.result_envelope.deliverables.map((del, idx) => (
                    <div
                      key={`${del.duty_id}-${del.type}-${idx}`}
                      className="p-4 border border-subtle rounded-md space-y-2.5 bg-card"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2 font-mono text-xs">
                            <span className="font-semibold text-accent">
                              {del.duty_id}
                            </span>
                            <span className="text-ink-muted" aria-hidden="true">·</span>
                            <span className="font-semibold text-ink">
                              {del.type}
                            </span>
                          </div>
                          <p className="text-xs text-ink-muted mt-0.5">
                            Framework: <strong className="text-ink-secondary">{del.framework}</strong> — {del.why_framework}
                          </p>
                        </div>
                        <span
                          className={`font-mono text-xs font-semibold shrink-0 ${
                            del.approval_level === 'L2'
                              ? 'text-accent'
                              : 'text-ink-secondary'
                          }`}
                        >
                          {del.approval_level} · {del.mode}
                        </span>
                      </div>

                      <div className="text-xs text-ink-secondary flex flex-wrap gap-x-4 gap-y-1 border-t border-subtle pt-2">
                        <span>
                          Owner: <strong className="font-mono text-ink">{del.owner}</strong>
                        </span>
                        <span>
                          Due: <strong className="font-mono text-ink">{del.due_date}</strong>
                        </span>
                      </div>

                      <p className="text-xs text-ink-secondary">
                        <span className="font-semibold text-ink-secondary">Measure: </span>
                        {del.success_measure}
                      </p>

                      {typeof del.content?.gemini_summary === 'string' &&
                        del.content.gemini_summary && (
                          <p className="text-xs text-ink bg-[var(--status-blue-tint)] border border-[var(--status-blue-border)] rounded p-2.5 leading-relaxed">
                            {del.content.gemini_summary}
                          </p>
                        )}

                      {Array.isArray(del.content?.benefit_assumptions) && (
                        <div className="text-xs bg-chrome border border-subtle rounded p-2.5 space-y-1">
                          <p className="font-semibold text-ink">
                            Stated Benefit Assumptions (Not Guaranteed):
                          </p>
                          <ul className="list-disc pl-4 space-y-0.5 text-ink-secondary">
                            {(del.content.benefit_assumptions as string[]).map(
                              (a, i) => (
                                <li key={i}>{a}</li>
                              )
                            )}
                          </ul>
                        </div>
                      )}

                      {typeof del.content?.decision_asked === 'string' && (
                        <p className="text-xs font-medium text-accent">
                          Decision asked: {del.content.decision_asked}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {showRawJson && (
              <CodeBlock
                label="Structured JSON ResultEnvelope (W01)"
                content={JSON.stringify(runResult.result_envelope, null, 2)}
                maxHeightClass="max-h-96"
                wrap
              />
            )}
          </div>
        )}
      </div>
    </section>
  );
}
