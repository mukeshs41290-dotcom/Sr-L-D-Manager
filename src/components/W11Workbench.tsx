import React, { useCallback, useEffect, useState } from 'react';
import { CodeBlock } from './ThemePrimitives.tsx';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  Play,
  ShieldCheck,
  X,
} from 'lucide-react';
import type {
  ApprovalLevel,
  DemoRoleId,
  W11InputPayload,
  W11RevisionSimulationMode,
  W11RunResponse,
} from '../../shared/types.ts';
import {
  fetchW11Spec,
  type RuntimeControlsState,
  runWorkerW11Api,
  type W11SpecResponse,
} from '../lib/api.ts';

interface W11WorkbenchProps {
  demoRole: DemoRoleId;
  controls: RuntimeControlsState;
}

export function W11Workbench({ demoRole, controls }: W11WorkbenchProps) {
  const [specData, setSpecData] = useState<W11SpecResponse | null>(null);
  const [selectedPresetId, setSelectedPresetId] = useState<string>(
    's2_number_mismatch_fails'
  );
  const [input, setInput] = useState<W11InputPayload | null>(null);
  const [executionMode, setExecutionMode] = useState<
    'demo_saved' | 'live_gemini'
  >(controls.demoMode ? 'demo_saved' : 'live_gemini');
  const [queueToS3, setQueueToS3] = useState(true);
  const [loadingSpec, setLoadingSpec] = useState(true);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [runResult, setRunResult] = useState<W11RunResponse | null>(null);
  const [showRawJson, setShowRawJson] = useState(false);

  const loadSpec = useCallback(async () => {
    setLoadingSpec(true);
    setError(null);
    try {
      const data = await fetchW11Spec();
      setSpecData(data);
      const initialPreset = data.presets[0];
      if (initialPreset) {
        setSelectedPresetId(initialPreset.id);
        setInput(JSON.parse(JSON.stringify(initialPreset.payload)));
      }
      setExecutionMode(data.controls.demoMode ? 'demo_saved' : 'live_gemini');
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to load W11 Quality Reviewer specification.'
      );
    } finally {
      setLoadingSpec(false);
    }
  }, []);

  useEffect(() => {
    void loadSpec();
  }, [loadSpec]);

  const applyPreset = (presetId: string) => {
    if (!specData) return;
    const found = specData.presets.find((p) => p.id === presetId);
    if (!found) return;
    setSelectedPresetId(found.id);
    setInput(JSON.parse(JSON.stringify(found.payload)));
    setRunResult(null);
    setError(null);
  };

  const handleRun = async () => {
    if (!input) return;
    setRunning(true);
    setError(null);
    try {
      const res = await runWorkerW11Api(
        { input, executionMode, queueToS3 },
        demoRole
      );
      setRunResult(res);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Worker W11 execution failed.'
      );
    } finally {
      setRunning(false);
    }
  };

  const isPaused =
    controls.systemPaused || Boolean(controls.pausedWorkers?.W11);
  const canRun = demoRole !== 'viewer' && !isPaused && !running && Boolean(input);

  if (loadingSpec) {
    return (
      <div className="bg-card border border-subtle rounded-md p-6 space-y-3">
        <div className="h-5 w-64 bg-raised rounded" />
        <div className="h-24 bg-raised rounded" />
      </div>
    );
  }

  return (
    <section className="ds-card overflow-hidden">
      {/* Header */}
      <div className="px-6 py-5 border-b border-subtle space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
              <span className="font-mono font-semibold text-accent">W11</span>
              <span aria-hidden="true">·</span>
              <span>Separate Server Request</span>
              <span aria-hidden="true">·</span>
              <span>Code Checks First (Non-Overridable)</span>
              <span aria-hidden="true">·</span>
              <span>Max 2 M0 Revision Rounds</span>
            </div>
            <h3 className="mt-1 text-lg font-bold text-ink">
              W11 · Quality Reviewer &amp; Independent Quality Gate
            </h3>
          </div>
          <div className="flex items-center gap-2 text-xs font-mono text-ink-secondary">
            <ShieldCheck className="w-4 h-4 text-status-green" aria-hidden="true" />
            <span>Never edits or approves work</span>
          </div>
        </div>
        <p className="text-sm text-ink-secondary max-w-3xl">
          {specData?.spec.mission} Every draft from W01–W10 passes through W11 in
          an independent request before S3 human approval. Deterministic code
          checks run first; any critical or major issue forces verdict ={' '}
          <code className="font-mono text-xs bg-raised px-1 py-0.5 rounded">
            fix
          </code>
          . Passing drafts still require human sign-off.
        </p>
      </div>

      {/* Presets */}
      <div className="px-6 py-4 bg-chrome border-b border-subtle space-y-2.5">
        <p className="text-xs font-semibold text-ink-secondary">
          Fictional Sample Scenarios (Step 14 Verification Presets)
        </p>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {(specData?.presets ?? []).map((preset) => {
            const active = selectedPresetId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => applyPreset(preset.id)}
                className={`text-left p-3.5 rounded-md border transition-colors ${
                  active
                    ? 'bg-card border-primary ring-1 ring-accent'
                    : 'bg-card border-subtle hover:border-control'
                }`}
              >
                <p className="text-xs font-semibold text-ink">
                  {preset.label}
                </p>
                <p className="mt-1 text-xs text-ink-secondary leading-relaxed">
                  {preset.description}
                </p>
                <p className="mt-1.5 text-xs font-mono text-accent">
                  Expected: {preset.expectedOutcome}
                </p>
              </button>
            );
          })}
        </div>
      </div>

      {/* Editable Draft Form */}
      {input && (
        <div className="p-6 space-y-5 border-b border-subtle">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div className="md:col-span-2 space-y-1">
              <label className="block text-xs font-semibold text-ink-secondary">
                Draft Title
              </label>
              <input
                type="text"
                value={input.draft.draft_title}
                onChange={(e) =>
                  setInput({
                    ...input,
                    draft: { ...input.draft, draft_title: e.target.value },
                  })
                }
                className="w-full px-3 py-2 text-xs bg-card border border-control rounded-md"
              />
            </div>
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-ink-secondary">
                Author Worker &amp; Duty
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={input.draft.author_worker_id}
                  onChange={(e) =>
                    setInput({
                      ...input,
                      draft: {
                        ...input.draft,
                        author_worker_id: e.target.value,
                      },
                    })
                  }
                  aria-label="Author worker ID"
                  className="w-1/2 px-2.5 py-2 font-mono text-xs bg-card border border-control rounded-md"
                />
                <input
                  type="text"
                  value={input.draft.duty_id}
                  onChange={(e) =>
                    setInput({
                      ...input,
                      draft: { ...input.draft, duty_id: e.target.value },
                    })
                  }
                  aria-label="Duty ID"
                  className="w-1/2 px-2.5 py-2 font-mono text-xs bg-card border border-control rounded-md"
                />
              </div>
            </div>
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-ink-secondary">
                M0 Revision Loop Mode
              </label>
              <select
                value={input.revision_mode}
                onChange={(e) =>
                  setInput({
                    ...input,
                    revision_mode: e.target.value as W11RevisionSimulationMode,
                  })
                }
                className="w-full px-2.5 py-2 text-xs bg-card border border-control rounded-md"
              >
                <option value="single_review_only">
                  Single Review (No Revision)
                </option>
                <option value="fix_on_round_1">
                  Owner Fixes on M0 Round 1
                </option>
                <option value="persist_issues">
                  Persistent Defects (3rd Fail → Human)
                </option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-ink-secondary">
                Approval Level
              </label>
              <select
                value={input.draft.approval_level}
                onChange={(e) =>
                  setInput({
                    ...input,
                    draft: {
                      ...input.draft,
                      approval_level: e.target.value as ApprovalLevel,
                    },
                  })
                }
                className="w-full px-2.5 py-2 font-mono text-xs bg-card border border-control rounded-md"
              >
                <option value="L0">L0</option>
                <option value="L1">L1 (L&amp;D Manager)</option>
                <option value="L2">L2 (Head of L&amp;D)</option>
              </select>
            </div>
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-ink-secondary">
                Owner &amp; Due Date
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={input.draft.owner}
                  onChange={(e) =>
                    setInput({
                      ...input,
                      draft: { ...input.draft, owner: e.target.value },
                    })
                  }
                  aria-label="Deliverable owner"
                  className="w-2/5 px-2.5 py-2 font-mono text-xs bg-card border border-control rounded-md"
                />
                <input
                  type="date"
                  value={input.draft.due_date}
                  onChange={(e) =>
                    setInput({
                      ...input,
                      draft: { ...input.draft, due_date: e.target.value },
                    })
                  }
                  aria-label="Due date"
                  className="w-3/5 px-2 py-2 font-mono text-xs bg-card border border-control rounded-md"
                />
              </div>
            </div>
            <div className="md:col-span-2 space-y-1">
              <label className="block text-xs font-semibold text-ink-secondary">
                Framework &amp; Success Measure
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="text"
                  value={input.draft.framework}
                  onChange={(e) =>
                    setInput({
                      ...input,
                      draft: { ...input.draft, framework: e.target.value },
                    })
                  }
                  placeholder="Framework"
                  className="px-2.5 py-2 text-xs bg-card border border-control rounded-md"
                />
                <input
                  type="text"
                  value={input.draft.success_measure}
                  onChange={(e) =>
                    setInput({
                      ...input,
                      draft: {
                        ...input.draft,
                        success_measure: e.target.value,
                      },
                    })
                  }
                  placeholder="Success measure"
                  className="px-2.5 py-2 text-xs bg-card border border-control rounded-md"
                />
              </div>
            </div>
          </div>

          {/* Cited KPI vs Live S2 Values */}
          <div className="p-4 bg-chrome border border-subtle rounded-md space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold text-ink">
                Check 3 · Cited KPI Numbers vs Authoritative S2 Server Values
              </p>
              <p className="text-xs font-mono text-ink-muted">
                Live S2 reference:{' '}
                {(specData?.s2Kpis ?? [])
                  .filter((k) => ['L02', 'L03', 'L05', 'L12'].includes(k.id))
                  .map((k) => `${k.id}=${k.actual ?? 'blocked'}`)
                  .join(' · ')}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              {input.draft.cited_kpis.map((ck, idx) => {
                const liveS2 = specData?.s2Kpis.find((k) => k.id === ck.kpi_id);
                const differs =
                  liveS2 &&
                  (liveS2.actual === null ||
                    Math.abs(liveS2.actual - ck.actual) > 0.01);
                return (
                  <div
                    key={`${ck.kpi_id}-${idx}`}
                    className={`flex items-center gap-2 px-3 py-2 rounded-md border text-xs bg-card ${
                      differs ? 'border-[var(--status-red-border)]' : 'border-subtle'
                    }`}
                  >
                    <span className="font-mono font-semibold text-ink">
                      {ck.kpi_id}
                    </span>
                    <input
                      type="number"
                      step="0.1"
                      value={ck.actual}
                      onChange={(e) => {
                        const nextVal = Number(e.target.value);
                        const nextList = input.draft.cited_kpis.map((item, i) =>
                          i === idx
                            ? {
                                ...item,
                                actual: Number.isFinite(nextVal) ? nextVal : 0,
                              }
                            : item
                        );
                        setInput({
                          ...input,
                          draft: { ...input.draft, cited_kpis: nextList },
                        });
                      }}
                      className="w-20 px-2 py-1 font-mono text-xs border border-control rounded tabular-nums"
                    />
                    <span
                      className={`font-mono text-xs ${
                        differs ? 'text-status-red font-semibold' : 'text-status-green'
                      }`}
                    >
                      S2: {liveS2?.actual ?? 'blocked'}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-ink-secondary">
                Draft Body (Read-Only Input to W11)
              </label>
              <textarea
                rows={4}
                value={input.draft.draft_body}
                onChange={(e) =>
                  setInput({
                    ...input,
                    draft: { ...input.draft, draft_body: e.target.value },
                  })
                }
                className="w-full px-3 py-2 text-xs bg-card border border-control rounded-md"
              />
            </div>
            <div className="space-y-3">
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-ink-secondary">
                  Accessibility &amp; Plain Language Notes (Check 5)
                </label>
                <textarea
                  rows={2}
                  value={input.draft.accessibility_notes}
                  onChange={(e) =>
                    setInput({
                      ...input,
                      draft: {
                        ...input.draft,
                        accessibility_notes: e.target.value,
                      },
                    })
                  }
                  className="w-full px-3 py-2 text-xs bg-card border border-control rounded-md"
                />
              </div>
              <div className="flex flex-wrap items-center gap-5 text-xs text-ink-secondary">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={input.draft.ai_written_marked}
                    onChange={(e) =>
                      setInput({
                        ...input,
                        draft: {
                          ...input.draft,
                          ai_written_marked: e.target.checked,
                        },
                      })
                    }
                    className="rounded border-control"
                  />
                  <span>AI-written content marked (Check 8)</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(input.draft.simulate_llm_false_pass)}
                    onChange={(e) =>
                      setInput({
                        ...input,
                        draft: {
                          ...input.draft,
                          simulate_llm_false_pass: e.target.checked,
                        },
                      })
                    }
                    className="rounded border-control"
                  />
                  <span>
                    Test code-check non-override (simulate LLM pass)
                  </span>
                </label>
              </div>
            </div>
          </div>

          {/* Action Bar */}
          <div className="pt-4 border-t border-subtle flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-4 text-xs">
              <div
                role="group"
                aria-label="Execution mode"
                className="inline-flex p-0.5 bg-raised rounded-md border border-subtle"
              >
                <button
                  type="button"
                  onClick={() => setExecutionMode('demo_saved')}
                  className={`px-3 py-1.5 text-xs font-medium rounded ${
                    executionMode === 'demo_saved'
                      ? 'bg-card text-ink shadow-xs'
                      : 'text-ink-secondary'
                  }`}
                >
                  Demo (Saved)
                </button>
                <button
                  type="button"
                  onClick={() => setExecutionMode('live_gemini')}
                  className={`px-3 py-1.5 text-xs font-medium rounded ${
                    executionMode === 'live_gemini'
                      ? 'bg-card text-ink shadow-xs'
                      : 'text-ink-secondary'
                  }`}
                >
                  Live Gemini (Separate Request)
                </button>
              </div>

              <label className="inline-flex items-center gap-2 text-ink-secondary cursor-pointer">
                <input
                  type="checkbox"
                  checked={queueToS3}
                  onChange={(e) => setQueueToS3(e.target.checked)}
                  className="rounded border-control"
                />
                <span>Queue reviewed draft to S3 (Pending approval)</span>
              </label>
            </div>

            <button
              type="button"
              onClick={() => void handleRun()}
              disabled={!canRun}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-primary hover:bg-primary-hover disabled:bg-raised disabled:text-ink-muted disabled:cursor-not-allowed rounded-md min-h-[40px]"
            >
              <Play className="w-3.5 h-3.5" aria-hidden="true" />
              <span>
                {running ? 'Running W11 Quality Gate...' : 'Run W11 Quality Gate'}
              </span>
            </button>
          </div>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="m-6 p-4 bg-[var(--status-red-tint)] border border-[var(--status-red-border)] rounded-md text-xs text-status-red"
        >
          {error}
        </div>
      )}

      {/* Results Output */}
      {runResult && (
        <div className="p-6 space-y-6 bg-chrome">
          {/* Summary Strip */}
          <div className="bg-card border border-subtle rounded-md grid grid-cols-2 sm:grid-cols-5 divide-y sm:divide-y-0 sm:divide-x divide-subtle">
            <div className="px-4 py-3.5">
              <p className="text-xs text-ink-muted">W11 Verdict</p>
              <p
                className={`mt-1 font-mono text-lg font-bold uppercase ${
                  runResult.quality_gate.verdict === 'pass'
                    ? 'text-status-green'
                    : 'text-status-red'
                }`}
              >
                {runResult.quality_gate.verdict}
              </p>
            </div>
            <div className="px-4 py-3.5">
              <p className="text-xs text-ink-muted">Critical / Major Issues</p>
              <p className="mt-1 font-mono text-lg font-semibold text-ink tabular-nums">
                {
                  runResult.quality_gate.issues.filter(
                    (i) => i.severity === 'critical' || i.severity === 'major'
                  ).length
                }
              </p>
            </div>
            <div className="px-4 py-3.5">
              <p className="text-xs text-ink-muted">M0 Revision Rounds</p>
              <p className="mt-1 font-mono text-lg font-semibold text-ink tabular-nums">
                {runResult.quality_gate.revision_rounds_used} /{' '}
                {runResult.quality_gate.max_revision_rounds}
              </p>
            </div>
            <div className="px-4 py-3.5">
              <p className="text-xs text-ink-muted">Code Override Blocked</p>
              <p className="mt-1 font-mono text-sm font-semibold text-ink">
                {runResult.quality_gate.code_override_blocked
                  ? 'Yes (Code Held)'
                  : 'No'}
              </p>
            </div>
            <div className="px-4 py-3.5">
              <p className="text-xs text-ink-muted">S3 Approval Status</p>
              <p className="mt-1 font-mono text-xs font-semibold text-accent">
                {runResult.approval_status ?? 'Not queued'}
              </p>
            </div>
          </div>

          {/* Contextual Gate Banner */}
          {runResult.quality_gate.escalated_with_open_issues && (
            <div className="p-4 bg-[var(--status-amber-tint)] border border-[var(--status-amber-border)] rounded-md flex items-start gap-3 text-xs text-status-amber">
              <AlertTriangle
                className="w-4 h-4 shrink-0 mt-0.5 text-status-amber"
                aria-hidden="true"
              />
              <div>
                <p className="font-semibold">
                  Max 2 M0 Revision Rounds Reached (3rd Failed Review) — Sent to
                  Human With Open Issues Visible
                </p>
                <p className="mt-1">
                  W11 conducted {runResult.quality_gate.total_reviews_conducted}{' '}
                  independent reviews. Rather than looping indefinitely or
                  editing the draft itself, M0 forwarded the draft to S3{' '}
                  <strong>{runResult.approval_status ?? 'Pending approval'}</strong>{' '}
                  with every open issue attached for human decision.
                </p>
              </div>
            </div>
          )}

          {runResult.quality_gate.verdict === 'pass' &&
            runResult.created_approval_ids.length > 0 && (
              <div className="p-4 bg-[var(--status-green-tint)] border border-[var(--status-green-border)] rounded-md flex items-start gap-3 text-xs text-status-green">
                <Check
                  className="w-4 h-4 shrink-0 mt-0.5 text-status-green"
                  aria-hidden="true"
                />
                <div>
                  <p className="font-semibold">
                    Quality Gate Passed — Still Requires Human Approval in S3
                  </p>
                  <p className="mt-1">
                    Queued as{' '}
                    <span className="font-mono font-semibold">
                      {runResult.created_approval_ids.join(', ')}
                    </span>{' '}
                    in state <strong>{runResult.approval_status}</strong> (never
                    auto-approved; W11 never approves work).
                  </p>
                </div>
              </div>
            )}

          {/* 8-Check Rubric Table */}
          <div className="bg-card border border-subtle rounded-md overflow-hidden">
            <div className="px-4 py-3 border-b border-subtle flex items-center justify-between">
              <h4 className="text-xs font-semibold text-ink">
                8-Check Quality Rubric (Code Checks First)
              </h4>
              <span className="font-mono text-xs text-ink-muted">
                Mode: {runResult.mode_used} · Model: {runResult.model_name}
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-subtle bg-chrome text-ink-secondary font-semibold">
                    <th className="py-2.5 pl-4 pr-2 w-16">Check</th>
                    <th className="py-2.5 px-3">Requirement</th>
                    <th className="py-2.5 px-3 w-28">Highest Sev.</th>
                    <th className="py-2.5 pl-3 pr-4 text-right w-24">Result</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-subtle">
                  {runResult.quality_gate.rubric.map((row) => (
                    <tr key={row.check}>
                      <td className="py-2.5 pl-4 pr-2 font-mono font-semibold text-ink">
                        #{row.check}
                      </td>
                      <td className="py-2.5 px-3 text-ink-secondary">{row.label}</td>
                      <td className="py-2.5 px-3 font-mono">
                        <span
                          className={
                            row.highest_severity === 'critical'
                              ? 'text-status-red font-semibold'
                              : row.highest_severity === 'major'
                                ? 'text-status-amber font-semibold'
                                : 'text-ink-muted'
                          }
                        >
                          {row.highest_severity}
                        </span>
                      </td>
                      <td className="py-2.5 pl-3 pr-4 text-right font-mono font-semibold">
                        {row.passed ? (
                          <span className="inline-flex items-center gap-1 text-status-green">
                            <Check className="w-3.5 h-3.5" aria-hidden="true" />
                            Pass
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-status-red">
                            <X className="w-3.5 h-3.5" aria-hidden="true" />
                            Fix
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Issues List */}
          <div className="bg-card border border-subtle rounded-md overflow-hidden">
            <div className="px-4 py-3 border-b border-subtle flex items-center justify-between">
              <h4 className="text-xs font-semibold text-ink">
                Structured W11 Issues ({runResult.quality_verdict.issues.length})
              </h4>
              <span className="font-mono text-xs text-ink-muted">
                Any critical or major issue = fix
              </span>
            </div>
            {runResult.quality_verdict.issues.length === 0 ? (
              <p className="p-4 text-xs text-status-green">
                Zero issues detected across all 8 checks.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-subtle bg-chrome text-ink-secondary font-semibold">
                      <th className="py-2.5 pl-4 pr-2 w-16">Check</th>
                      <th className="py-2.5 px-2 w-24">Severity</th>
                      <th className="py-2.5 px-2 w-28">Source</th>
                      <th className="py-2.5 px-3 w-44">Location</th>
                      <th className="py-2.5 px-3">Problem</th>
                      <th className="py-2.5 pl-3 pr-4">Required Fix</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-subtle">
                    {runResult.quality_verdict.issues.map((iss, idx) => (
                      <tr key={idx} className="align-top">
                        <td className="py-2.5 pl-4 pr-2 font-mono font-semibold text-ink">
                          #{iss.check}
                        </td>
                        <td className="py-2.5 px-2 font-mono font-semibold uppercase">
                          <span
                            className={
                              iss.severity === 'critical'
                                ? 'text-status-red'
                                : iss.severity === 'major'
                                  ? 'text-status-amber'
                                  : 'text-ink-secondary'
                            }
                          >
                            {iss.severity}
                          </span>
                        </td>
                        <td className="py-2.5 px-2 font-mono text-ink-secondary">
                          {iss.source === 'code_check'
                            ? 'Code Check'
                            : 'W11 LLM'}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-ink-secondary">
                          {iss.location}
                        </td>
                        <td className="py-2.5 px-3 text-ink">
                          {iss.problem}
                        </td>
                        <td className="py-2.5 pl-3 pr-4 text-ink-secondary">
                          {iss.required_fix}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* M0 Revision Timeline */}
          <div className="bg-card border border-subtle rounded-md overflow-hidden">
            <div className="px-4 py-3 border-b border-subtle">
              <h4 className="text-xs font-semibold text-ink">
                M0 Quality Gate Review Rounds (Separate Requests Verified)
              </h4>
            </div>
            <div className="divide-y divide-subtle text-xs">
              {runResult.quality_gate.rounds.map((r) => (
                <div
                  key={r.review_request_id}
                  className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div className="space-y-0.5">
                    <p className="font-semibold text-ink">
                      {r.label}{' '}
                      <span className="font-mono text-ink-muted font-normal">
                        ({r.review_request_id})
                      </span>
                    </p>
                    {r.owner_revision_note && (
                      <p className="text-ink-secondary">{r.owner_revision_note}</p>
                    )}
                    <p className="text-ink-muted">
                      Code issues: {r.code_issues_count} · W11 reviewer issues:{' '}
                      {r.llm_issues_count}
                      {r.routed_back_via_m0
                        ? ' · Returned to owner via M0'
                        : ''}
                    </p>
                  </div>
                  <span
                    className={`font-mono font-bold uppercase shrink-0 ${
                      r.verdict === 'pass' ? 'text-status-green' : 'text-status-red'
                    }`}
                  >
                    {r.verdict}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Raw JSON Inspector */}
          <div className="bg-card border border-subtle rounded-md overflow-hidden">
            <button
              type="button"
              onClick={() => setShowRawJson((prev) => !prev)}
              className="w-full px-4 py-3 flex items-center justify-between text-xs font-semibold text-ink-secondary hover:bg-raised"
            >
              <span>Inspect Exact W11 JSON Output &amp; ResultEnvelope</span>
              {showRawJson ? (
                <ChevronUp className="w-4 h-4" aria-hidden="true" />
              ) : (
                <ChevronDown className="w-4 h-4" aria-hidden="true" />
              )}
            </button>
            {showRawJson && (
              <div className="p-3 bg-chrome">
                <CodeBlock
                  label="Quality Verdict, Validation & ResultEnvelope JSON (W11)"
                  content={JSON.stringify(
                    {
                      quality_verdict: runResult.quality_verdict,
                      validation: runResult.validation,
                      result_envelope: runResult.result_envelope,
                    },
                    null,
                    2
                  )}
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
