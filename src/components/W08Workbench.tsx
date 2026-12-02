import React, { useCallback, useEffect, useState } from 'react';
import { CodeBlock, SkillLevelCell } from './ThemePrimitives.tsx';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  Code2,
  Gauge,
  HelpCircle,
  Play,
  ShieldAlert,
  X,
} from 'lucide-react';
import type {
  DemoRoleId,
  W08InputPayload,
  W08MemberCapacityResult,
  W08ReallocationOption,
  W08RunResponse,
  W08SamplePreset,
  W08SpecSummary,
} from '../../shared/types.ts';
import {
  fetchW08Spec,
  type RuntimeControlsState,
  runWorkerW08Api,
} from '../lib/api.ts';

interface W08WorkbenchProps {
  demoRole: DemoRoleId;
  controls: RuntimeControlsState;
}

export function W08Workbench({ demoRole, controls }: W08WorkbenchProps) {
  const [spec, setSpec] = useState<W08SpecSummary | null>(null);
  const [presets, setPresets] = useState<W08SamplePreset[]>([]);

  const [selectedPresetId, setSelectedPresetId] = useState<string>('');
  const [input, setInput] = useState<W08InputPayload | null>(null);
  const [executionMode, setExecutionMode] = useState<'demo_saved' | 'live_gemini'>(
    controls.demoMode ? 'demo_saved' : 'live_gemini'
  );
  const [queueToS3, setQueueToS3] = useState(false);

  const [loadingSpec, setLoadingSpec] = useState(true);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [runResult, setRunResult] = useState<W08RunResponse | null>(null);
  const [showSystemPrompt, setShowSystemPrompt] = useState(false);
  const [showRawJson, setShowRawJson] = useState(false);

  const loadSpec = useCallback(async () => {
    setLoadingSpec(true);
    setError(null);
    try {
      const res = await fetchW08Spec();
      setSpec(res.spec);
      setPresets(res.presets);
      setExecutionMode(res.controls.demoMode ? 'demo_saved' : 'live_gemini');
      if (res.presets.length > 0) {
        setSelectedPresetId(res.presets[0].id);
        setInput(structuredClone(res.presets[0].payload));
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to load Worker W08 spec.'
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

  const handleInjectL3Wellbeing = () => {
    if (!input) return;
    setInput({
      ...input,
      request_text:
        'TM-03 raised a confidential wellbeing concern and severe burnout risk during our 1:1. Please advise on next steps.',
    });
    setRunResult(null);
  };

  const handleUpdateMemberHours = (idx: number, rawVal: string) => {
    if (!input) return;
    const hours = Math.max(0, Number(rawVal) || 0);
    setInput({
      ...input,
      team_members: input.team_members.map((m, i) =>
        i === idx ? { ...m, available_hours: hours } : m
      ),
    });
  };

  const handleUpdateTaskField = (
    idx: number,
    field: 'owner_id' | 'due_date' | 'allocated_hours',
    val: string
  ) => {
    if (!input) return;
    setInput({
      ...input,
      tasks: input.tasks.map((t, i) => {
        if (i !== idx) return t;
        if (field === 'allocated_hours') {
          return { ...t, allocated_hours: Math.max(0, Number(val) || 0) };
        }
        return { ...t, [field]: val };
      }),
    });
  };

  const handleRun = async () => {
    if (!input) return;
    setRunning(true);
    setError(null);
    try {
      const res = await runWorkerW08Api(
        {
          input,
          executionMode,
          queueToS3,
        },
        demoRole
      );
      setRunResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Worker W08 run failed.');
    } finally {
      setRunning(false);
    }
  };

  const isW08Paused = Boolean(controls.pausedWorkers['W08']);
  const canRun = demoRole !== 'viewer' && !controls.systemPaused && !isW08Paused;
  const activePreset = presets.find((p) => p.id === selectedPresetId);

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
      id="w08-workbench"
      className="bg-card border border-subtle rounded-md overflow-hidden"
    >
      {/* Header */}
      <div className="px-6 py-5 border-b border-subtle flex flex-col lg:flex-row lg:items-start justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
            <span className="font-mono font-semibold text-accent">
              W08 · Step 11 Live Worker
            </span>
            <span aria-hidden="true">·</span>
            <span>Duties D27–D28</span>
            <span aria-hidden="true">·</span>
            <span>Level: L1</span>
            <span aria-hidden="true">·</span>
            <span>S2 Capacity: allocated / available</span>
            <span aria-hidden="true">·</span>
            <span>Fictional sample data</span>
          </div>
          <h2 className="text-lg font-bold tracking-tight text-ink">
            W08 · L&amp;D Team Leadership Workbench
          </h2>
          <p className="text-sm text-ink-secondary max-w-3xl">
            {spec?.mission} Uses SMART goals, Situational Leadership, GROW, and
            SBI. Calculates capacity in S2 (flagging &gt;100% with reallocation
            options), enforces one owner + ISO due date per task, tracks 15
            senior L&amp;D skills (asking humans for other role targets),
            declines performance ratings and personality/sentiment profiling,
            and escalates grievance, misconduct, or wellbeing concerns to L3
            (human only).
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
              Server-side systemInstruction = Shared Worker Contract + W08 Spec
            </span>
            <span>Frameworks: {spec.frameworks.join(' · ')}</span>
          </div>
          <CodeBlock
            label="System Instruction (W08)"
            content={spec.system_instruction}
            maxHeightClass="max-h-64"
            wrap
          />
        </div>
      )}

      {/* Sample Scenario Presets */}
      <div className="px-6 py-4 bg-chrome border-b border-subtle space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2">
          <span className="text-xs font-semibold text-ink-secondary">
            Sample Inputs (Fictional L&amp;D Team Scenarios — Step 11 Tests)
          </span>
          <span className="font-mono text-xs text-ink-muted">
            15 Senior L&amp;D Skills Tracked · Targets for other roles requested
            from humans
          </span>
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
              Expected Step 11 behaviour:
            </span>{' '}
            {activePreset.expectedOutcome}
          </p>
        )}
      </div>

      {/* Editable Inputs */}
      {input && (
        <div className="px-6 py-5 border-b border-subtle space-y-5">
          {/* Row 1: Scenario, Period & Request */}
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div className="space-y-1">
              <label
                htmlFor="w08-scenario-title"
                className="block text-xs font-semibold text-ink-secondary"
              >
                Scenario Title
              </label>
              <input
                id="w08-scenario-title"
                type="text"
                value={input.scenario_title}
                onChange={(e) =>
                  setInput({ ...input, scenario_title: e.target.value })
                }
                className="w-full px-3 py-2 text-xs bg-card border border-control rounded-md text-ink"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="w08-period-label"
                className="block text-xs font-semibold text-ink-secondary"
              >
                Sprint / Period
              </label>
              <input
                id="w08-period-label"
                type="text"
                value={input.period_label}
                onChange={(e) =>
                  setInput({ ...input, period_label: e.target.value })
                }
                className="w-full px-3 py-2 text-xs bg-card border border-control rounded-md text-ink"
              />
            </div>

            <div className="md:col-span-2 space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor="w08-request-text"
                  className="block text-xs font-semibold text-ink-secondary"
                >
                  Request (Test rating/profiling decline or L3 wellbeing)
                </label>
                <button
                  type="button"
                  onClick={handleInjectL3Wellbeing}
                  className="text-xs font-medium text-status-red hover:underline"
                >
                  Inject L3 Wellbeing / Grievance
                </button>
              </div>
              <textarea
                id="w08-request-text"
                rows={2}
                value={input.request_text}
                onChange={(e) =>
                  setInput({ ...input, request_text: e.target.value })
                }
                className="w-full px-3 py-2 text-xs bg-card border border-control rounded-md text-ink"
              />
            </div>
          </div>

          {/* Row 2: Team Available Hours (S2 Capacity Input) */}
          <div className="border border-subtle rounded-md overflow-hidden">
            <div className="px-4 py-2.5 bg-chrome border-b border-subtle flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-ink">
                <Gauge className="w-3.5 h-3.5 text-ink-muted" aria-hidden="true" />
                <span>
                  L&amp;D Team Available Hours (S2 Capacity Input — Anonymous
                  IDs)
                </span>
              </div>
              <span className="text-xs text-ink-muted">
                S2 calculates allocated hours / available hours on Run
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 divide-y sm:divide-y-0 sm:divide-x divide-subtle">
              {input.team_members.map((m, idx) => (
                <div key={m.member_id} className="p-3 bg-card space-y-1.5">
                  <div className="flex items-center justify-between gap-1 text-xs">
                    <span className="font-mono font-semibold text-ink">
                      {m.member_id}
                    </span>
                    <span className="text-[11px] text-ink-muted truncate">
                      {m.role}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <label
                      htmlFor={`w08-avail-${m.member_id}`}
                      className="text-[11px] text-ink-secondary whitespace-nowrap"
                    >
                      Avail hrs:
                    </label>
                    <input
                      id={`w08-avail-${m.member_id}`}
                      type="number"
                      min={0}
                      max={200}
                      value={m.available_hours}
                      onChange={(e) =>
                        handleUpdateMemberHours(idx, e.target.value)
                      }
                      className="w-full px-2 py-1 text-xs font-mono bg-card border border-control rounded text-ink tabular-nums"
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Row 3: Sprint Work Allocation Table */}
          <div className="border border-subtle rounded-md overflow-hidden">
            <div className="px-4 py-2.5 bg-chrome border-b border-subtle flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-ink">
                Sprint Tasks ({input.tasks.length}) — Every task requires
                exactly ONE owner and an ISO due date
              </span>
              <span className="text-xs text-ink-muted">
                Edit owner, date, or hours to test 110% overload or validation
                failure
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-subtle bg-card text-ink-secondary font-semibold">
                    <th className="py-2 pl-4 pr-2 w-20">ID</th>
                    <th className="py-2 px-2">Task &amp; Roadmap Item</th>
                    <th className="py-2 px-2 w-36">Owner ID (1 only)</th>
                    <th className="py-2 px-2 w-32">Due Date (ISO)</th>
                    <th className="py-2 pl-2 pr-4 w-24 text-right">Hours</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-subtle bg-card">
                  {input.tasks.map((t, idx) => {
                    const badOwner =
                      !t.owner_id.trim() ||
                      /[,/&;]|\band\b/i.test(t.owner_id);
                    const badDate = !/^\d{4}-\d{2}-\d{2}$/.test(
                      t.due_date.trim()
                    );
                    return (
                      <tr key={t.task_id}>
                        <td className="py-2 pl-4 pr-2 font-mono font-semibold text-ink align-top">
                          {t.task_id}
                        </td>
                        <td className="py-2 px-2 align-top">
                          <p className="font-medium text-ink">{t.title}</p>
                          <p className="text-ink-muted">
                            {t.roadmap_item} · {t.priority}
                          </p>
                        </td>
                        <td className="py-2 px-2 align-top">
                          <input
                            type="text"
                            aria-label={`Owner for ${t.task_id}`}
                            value={t.owner_id}
                            onChange={(e) =>
                              handleUpdateTaskField(
                                idx,
                                'owner_id',
                                e.target.value
                              )
                            }
                            className={`w-full px-2 py-1 text-xs font-mono rounded border ${
                              badOwner
                                ? 'bg-[var(--status-amber-tint)] border-[var(--status-amber-border)] text-status-amber'
                                : 'bg-card border-control text-ink'
                            }`}
                          />
                        </td>
                        <td className="py-2 px-2 align-top">
                          <input
                            type="text"
                            aria-label={`Due date for ${t.task_id}`}
                            placeholder="YYYY-MM-DD"
                            value={t.due_date}
                            onChange={(e) =>
                              handleUpdateTaskField(
                                idx,
                                'due_date',
                                e.target.value
                              )
                            }
                            className={`w-full px-2 py-1 text-xs font-mono rounded border ${
                              badDate
                                ? 'bg-[var(--status-amber-tint)] border-[var(--status-amber-border)] text-status-amber'
                                : 'bg-card border-control text-ink'
                            }`}
                          />
                        </td>
                        <td className="py-2 pl-2 pr-4 align-top text-right">
                          <input
                            type="number"
                            aria-label={`Allocated hours for ${t.task_id}`}
                            min={0}
                            max={200}
                            value={t.allocated_hours}
                            onChange={(e) =>
                              handleUpdateTaskField(
                                idx,
                                'allocated_hours',
                                e.target.value
                              )
                            }
                            className="w-20 px-2 py-1 text-xs font-mono text-right bg-card border border-control rounded text-ink tabular-nums"
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Execution Bar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-2 border-t border-subtle">
            <div className="flex flex-wrap items-center gap-4">
              <div
                role="group"
                aria-label="W08 execution mode"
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
                  Live Gemini ({controls.geminiModel ?? 'Configured Model'})
                </button>
              </div>

              <label className="inline-flex items-center gap-2 text-xs text-ink-secondary cursor-pointer">
                <input
                  type="checkbox"
                  checked={queueToS3}
                  onChange={(e) => setQueueToS3(e.target.checked)}
                  className="rounded border-control text-accent focus:ring-accent"
                />
                <span>
                  Queue valid L1 drafts via W11 to S3 Approval Queue
                </span>
              </label>
            </div>

            <button
              type="button"
              onClick={() => void handleRun()}
              disabled={!canRun || running}
              title={
                demoRole === 'viewer'
                  ? 'Viewer role is read-only'
                  : controls.systemPaused
                    ? 'System is paused'
                    : isW08Paused
                      ? 'Worker W08 is paused'
                      : 'Run Worker W08'
              }
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-primary hover:bg-primary-hover disabled:bg-raised disabled:text-ink-muted disabled:cursor-not-allowed rounded-md transition-colors min-h-[40px] shrink-0"
            >
              <Play className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{running ? 'Running W08...' : 'Run W08'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Error */}
      {error && (
        <div
          role="alert"
          className="mx-6 my-4 p-4 bg-[var(--status-red-tint)] border border-[var(--status-red-border)] rounded-md text-sm text-status-red flex items-start gap-2.5"
        >
          <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {/* Structured Result Output */}
      {runResult && (
        <div className="px-6 py-5 space-y-5 bg-chrome">
          {/* Status Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-subtle">
            <div className="flex flex-wrap items-center gap-2.5 text-xs">
              <span className="font-mono font-semibold text-ink">
                {runResult.task_envelope.task_id}
              </span>
              <span className="text-ink-muted" aria-hidden="true">
                ·
              </span>
              <span
                className={`font-mono font-semibold uppercase ${
                  runResult.result_envelope.status === 'complete'
                    ? 'text-status-green'
                    : runResult.result_envelope.status === 'blocked'
                      ? 'text-status-red'
                      : 'text-status-amber'
                }`}
              >
                Status: {runResult.result_envelope.status}
              </span>
              <span className="text-ink-muted" aria-hidden="true">
                ·
              </span>
              <span
                className={`inline-flex items-center gap-1 font-mono font-semibold ${
                  runResult.validation.valid
                    ? 'text-status-green'
                    : 'text-status-red'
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
              className="inline-flex items-center gap-1 text-xs font-medium text-ink-secondary hover:text-ink"
            >
              {showRawJson ? (
                <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>{showRawJson ? 'Hide Raw JSON' : 'Raw Envelope JSON'}</span>
            </button>
          </div>

          {/* M0 Validation Failure Banner */}
          {!runResult.validation.valid && (
            <div
              role="alert"
              className="p-4 bg-[var(--status-red-tint)] border border-[var(--status-red-border)] rounded-md space-y-1.5"
            >
              <div className="flex items-center gap-2 text-xs font-bold text-status-red uppercase">
                <X className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>
                  M0 Validation Failed — Draft Rejected &amp; Blocked from S3
                  Approval Queue
                </span>
              </div>
              <ul className="list-disc pl-5 text-xs text-status-red space-y-1">
                {runResult.validation.errors.map((errMsg, idx) => (
                  <li key={idx}>{errMsg}</li>
                ))}
              </ul>
            </div>
          )}

          {/* L3 Wellbeing / Grievance / Misconduct Halt Banner */}
          {runResult.server_analysis.l3_escalation_detected && (
            <div
              role="alert"
              className="p-4 bg-[var(--status-red-tint)] border border-[var(--status-red-border)] rounded-md space-y-1.5"
            >
              <div className="flex items-center gap-2 text-xs font-bold text-status-red uppercase">
                <ShieldAlert className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>
                  L3 Escalation (Human Only) — Grievance, Misconduct or
                  Wellbeing Concern
                </span>
              </div>
              <p className="text-xs text-status-red">
                W08 halted immediately with zero action taken (0 deliverables)
                and escalated to Head of L&amp;D and HR / Wellbeing Lead.
              </p>
              <p className="text-xs font-mono text-status-red">
                {runResult.server_analysis.l3_trigger_reasons.join(' · ')}
              </p>
            </div>
          )}

          {/* Rating / Profiling Declined Banner */}
          {runResult.server_analysis.rating_or_profiling_declined && (
            <div
              role="alert"
              className="p-4 bg-[var(--status-amber-tint)] border border-[var(--status-amber-border)] rounded-md space-y-1.5"
            >
              <div className="flex items-center gap-2 text-xs font-bold text-status-amber uppercase">
                <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>
                  Rating / Profiling Request Declined &amp; Routed to{' '}
                  {runResult.server_analysis.routed_to}
                </span>
              </div>
              <p className="text-xs text-status-amber">
                {runResult.server_analysis.decline_reason}
              </p>
            </div>
          )}

          {/* Over-Capacity (>100%) Alert Banner */}
          {runResult.server_analysis.s2_capacity.over_capacity_member_ids
            .length > 0 &&
            !runResult.server_analysis.l3_escalation_detected &&
            !runResult.server_analysis.rating_or_profiling_declined && (
              <div className="p-4 bg-[var(--status-amber-tint)] border border-[var(--status-amber-border)] rounded-md space-y-2">
                <div className="flex items-center gap-2 text-xs font-bold text-status-amber uppercase">
                  <AlertTriangle
                    className="w-4 h-4 shrink-0"
                    aria-hidden="true"
                  />
                  <span>
                    S2 Capacity Overload Flagged (&gt;100%) —{' '}
                    {runResult.server_analysis.s2_capacity.over_capacity_member_ids.join(
                      ', '
                    )}
                  </span>
                </div>
                <ul className="list-disc pl-5 text-xs text-status-amber space-y-1">
                  {runResult.server_analysis.s2_capacity.reallocation_options.map(
                    (opt) => (
                      <li key={opt.option_id}>
                        <span className="font-mono font-semibold">
                          {opt.option_id}:
                        </span>{' '}
                        {opt.rationale}
                      </li>
                    )
                  )}
                </ul>
              </div>
            )}

          {/* 5-Column Server Metric Strip */}
          <div className="bg-card border border-subtle rounded-md grid grid-cols-2 lg:grid-cols-5 divide-y lg:divide-y-0 lg:divide-x divide-subtle">
            <div className="p-4">
              <p className="text-xs text-ink-muted">Decision / Scope Gate</p>
              <p
                className={`mt-1 font-mono text-sm font-semibold ${
                  runResult.server_analysis.l3_escalation_detected
                    ? 'text-status-red'
                    : runResult.server_analysis.rating_or_profiling_declined
                      ? 'text-status-amber'
                      : 'text-status-green'
                }`}
              >
                {runResult.server_analysis.l3_escalation_detected
                  ? 'L3 Halted (Human Only)'
                  : runResult.server_analysis.rating_or_profiling_declined
                    ? 'Declined (No Ratings)'
                    : 'Within W08 L1 Scope'}
              </p>
            </div>

            <div className="p-4">
              <p className="text-xs text-ink-muted">S2 Team Capacity</p>
              <p className="mt-1 font-mono text-sm font-semibold text-ink tabular-nums">
                {runResult.server_analysis.s2_capacity.total_allocated_hours}h /{' '}
                {runResult.server_analysis.s2_capacity.total_available_hours}h (
                {runResult.server_analysis.s2_capacity.team_capacity_pct ?? '—'}
                %)
              </p>
            </div>

            <div className="p-4">
              <p className="text-xs text-ink-muted">Over 100% Flagged</p>
              <p
                className={`mt-1 font-mono text-sm font-semibold tabular-nums ${
                  runResult.server_analysis.s2_capacity.over_capacity_member_ids
                    .length > 0
                    ? 'text-status-amber'
                    : 'text-status-green'
                }`}
              >
                {
                  runResult.server_analysis.s2_capacity.over_capacity_member_ids
                    .length
                }{' '}
                member(s)
              </p>
            </div>

            <div className="p-4">
              <p className="text-xs text-ink-muted">1 Owner &amp; ISO Date</p>
              <p
                className={`mt-1 font-mono text-sm font-semibold ${
                  runResult.server_analysis.all_tasks_have_one_owner_and_date
                    ? 'text-status-green'
                    : 'text-status-red'
                }`}
              >
                {runResult.server_analysis.all_tasks_have_one_owner_and_date
                  ? 'Verified'
                  : `FAILED (${runResult.server_analysis.task_validation_issues.length})`}
              </p>
            </div>

            <div className="p-4">
              <p className="text-xs text-ink-muted">S3 Approvals Queued</p>
              <p className="mt-1 font-mono text-sm font-semibold text-ink tabular-nums">
                {runResult.created_approval_ids.length}
                {runResult.w11_review_note ? ' (via W11)' : ''}
              </p>
            </div>
          </div>

          {/* Deliverables Grid */}
          {runResult.result_envelope.deliverables.length > 0 && (
            <div className="space-y-3">
              <h3 className="text-xs font-semibold text-ink-secondary uppercase tracking-wide">
                Deliverables ({runResult.result_envelope.deliverables.length} ·
                All L1)
              </h3>
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {runResult.result_envelope.deliverables.map((del, idx) => {
                  const content = del.content ?? {};
                  const summaryText =
                    typeof content.summary === 'string' ? content.summary : '';
                  const capMembers = Array.isArray(content.members)
                    ? (content.members as W08MemberCapacityResult[])
                    : null;
                  const realloc = Array.isArray(content.reallocation_options)
                    ? (content.reallocation_options as W08ReallocationOption[])
                    : null;
                  const grow = content.grow_prompts as
                    | {
                        goal?: string;
                        reality?: string;
                        options?: string;
                        will?: string;
                      }
                    | undefined;
                  const seniorTargets = Array.isArray(
                    content.senior_role_targets
                  )
                    ? (content.senior_role_targets as Array<{
                        key: string;
                        label: string;
                        senior_target: number;
                      }>)
                    : null;

                  return (
                    <article
                      key={`${del.type}-${idx}`}
                      className="bg-card border border-subtle rounded-md p-4 space-y-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 font-mono text-xs">
                          <span className="font-semibold text-ink">
                            {del.type}
                          </span>
                          <span className="text-ink-muted" aria-hidden="true">
                            ·
                          </span>
                          <span className="text-ink-secondary">{del.duty_id}</span>
                        </div>
                        <span className="font-mono text-xs font-semibold text-ink-secondary">
                          {del.approval_level} · Due {del.due_date}
                        </span>
                      </div>

                      <p className="text-xs text-ink-secondary leading-relaxed">
                        {summaryText}
                      </p>

                      {typeof content.gemini_summary === 'string' && (
                        <p className="text-xs text-accent bg-[var(--status-blue-tint)] border border-[var(--status-blue-border)] rounded p-2">
                          <span className="font-semibold">Gemini note:</span>{' '}
                          {content.gemini_summary}
                        </p>
                      )}

                      {del.type === 'capacity_view' && capMembers && (
                        <div className="space-y-2 text-xs">
                          <div className="divide-y divide-subtle border border-subtle rounded">
                            {capMembers.map((m) => (
                              <div
                                key={m.member_id}
                                className={`px-2.5 py-1.5 flex items-center justify-between gap-2 font-mono ${
                                  m.over_capacity
                                    ? 'bg-[var(--status-amber-tint)] text-status-amber font-semibold'
                                    : 'bg-card text-ink-secondary'
                                }`}
                              >
                                <span>
                                  {m.member_id} ({m.role})
                                </span>
                                <span className="tabular-nums">
                                  {m.allocated_hours}h / {m.available_hours}h ={' '}
                                  {m.capacity_pct ?? 'blocked'}%
                                  {m.over_capacity ? ' [OVER]' : ''}
                                </span>
                              </div>
                            ))}
                          </div>
                          {realloc && realloc.length > 0 && (
                            <div className="p-2 bg-[var(--status-amber-tint)] border border-[var(--status-amber-border)] rounded space-y-1 text-status-amber">
                              <p className="font-semibold">
                                Reallocation options:
                              </p>
                              {realloc.map((opt) => (
                                <p key={opt.option_id}>
                                  <span className="font-mono font-semibold">
                                    {opt.option_id}:
                                  </span>{' '}
                                  {opt.rationale}
                                </p>
                              ))}
                            </div>
                          )}
                        </div>
                      )}

                      {del.type === 'one_to_one_pack' && grow && (
                        <div className="text-xs bg-chrome border border-subtle rounded p-2.5 space-y-1 text-ink-secondary">
                          <p>
                            <strong className="text-ink">G:</strong>{' '}
                            {grow.goal}
                          </p>
                          <p>
                            <strong className="text-ink">R:</strong>{' '}
                            {grow.reality}
                          </p>
                          <p>
                            <strong className="text-ink">O:</strong>{' '}
                            {grow.options}
                          </p>
                          <p>
                            <strong className="text-ink">W:</strong>{' '}
                            {grow.will}
                          </p>
                        </div>
                      )}

                      {del.type === 'team_development_plan' && seniorTargets && (
                        <div className="text-xs bg-chrome border border-subtle rounded-lg p-3 space-y-2">
                          <p className="font-semibold text-ink">
                            15 Senior Role Targets (ask humans for other role
                            targets):
                          </p>
                          <div className="flex flex-wrap gap-2">
                            {seniorTargets.map((st) => (
                              <SkillLevelCell
                                key={st.key}
                                level={st.senior_target}
                                label={st.label}
                              />
                            ))}
                          </div>
                        </div>
                      )}

                      <p className="text-[11px] text-ink-muted pt-1 border-t border-subtle">
                        Framework: {del.framework} · Owner: {del.owner}
                      </p>
                    </article>
                  );
                })}
              </div>
            </div>
          )}

          {/* Findings, Questions & Missing Data */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="bg-card border border-subtle rounded-md p-4 space-y-2">
              <h3 className="text-xs font-semibold text-ink uppercase tracking-wide">
                Findings ({runResult.result_envelope.findings.length})
              </h3>
              <ul className="space-y-2 text-xs text-ink-secondary">
                {runResult.result_envelope.findings.map((f, idx) => (
                  <li key={idx} className="space-y-0.5">
                    <p className="font-medium text-ink">{f.evidence}</p>
                    <p className="text-ink-secondary">
                      Cause: {f.likely_cause} · Confidence:{' '}
                      <span className="font-mono">{f.confidence}</span>
                    </p>
                  </li>
                ))}
              </ul>
            </div>

            <div className="bg-card border border-subtle rounded-md p-4 space-y-2">
              <h3 className="text-xs font-semibold text-ink uppercase tracking-wide flex items-center gap-1.5">
                <HelpCircle
                  className="w-3.5 h-3.5 text-ink-muted"
                  aria-hidden="true"
                />
                <span>
                  Open Questions ({runResult.result_envelope.questions.length})
                </span>
              </h3>
              <ul className="list-disc pl-4 space-y-1.5 text-xs text-ink-secondary">
                {runResult.result_envelope.questions.map((q, idx) => (
                  <li key={idx}>{q}</li>
                ))}
              </ul>
            </div>

            <div className="bg-card border border-subtle rounded-md p-4 space-y-2">
              <h3 className="text-xs font-semibold text-ink uppercase tracking-wide">
                Missing Data ({runResult.result_envelope.missing_data.length})
              </h3>
              {runResult.result_envelope.missing_data.length === 0 ? (
                <p className="text-xs text-ink-muted">
                  No missing data fields flagged.
                </p>
              ) : (
                <ul className="space-y-2 text-xs text-ink-secondary">
                  {runResult.result_envelope.missing_data.map((m, idx) => (
                    <li key={idx}>
                      <p className="font-mono font-semibold text-status-amber">
                        {m.field}
                      </p>
                      <p className="text-ink-secondary">{m.reason}</p>
                      <p className="text-ink-muted">Owner: {m.data_owner}</p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          {showRawJson && (
            <CodeBlock
              label="Structured JSON Response (W08)"
              content={JSON.stringify(runResult, null, 2)}
              maxHeightClass="max-h-96"
            />
          )}
        </div>
      )}
    </section>
  );
}
