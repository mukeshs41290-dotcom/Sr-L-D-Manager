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
  ShieldAlert,
  Users,
  X,
} from 'lucide-react';
import type {
  DemoRoleId,
  KpiResult,
  W07InputPayload,
  W07RunResponse,
  W07SamplePreset,
  W07SpecSummary,
} from '../../shared/types.ts';
import {
  fetchW07Spec,
  type RuntimeControlsState,
  runWorkerW07Api,
} from '../lib/api.ts';

interface W07WorkbenchProps {
  demoRole: DemoRoleId;
  controls: RuntimeControlsState;
}

export function W07Workbench({ demoRole, controls }: W07WorkbenchProps) {
  const [spec, setSpec] = useState<W07SpecSummary | null>(null);
  const [presets, setPresets] = useState<W07SamplePreset[]>([]);
  const [s2Kpis, setS2Kpis] = useState<KpiResult[]>([]);

  const [selectedPresetId, setSelectedPresetId] = useState<string>('');
  const [input, setInput] = useState<W07InputPayload | null>(null);
  const [executionMode, setExecutionMode] = useState<'demo_saved' | 'live_gemini'>(
    controls.demoMode ? 'demo_saved' : 'live_gemini'
  );
  const [queueToS3, setQueueToS3] = useState(false);

  const [loadingSpec, setLoadingSpec] = useState(true);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [runResult, setRunResult] = useState<W07RunResponse | null>(null);
  const [showSystemPrompt, setShowSystemPrompt] = useState(false);
  const [showRawJson, setShowRawJson] = useState(false);

  const loadSpec = useCallback(async () => {
    setLoadingSpec(true);
    setError(null);
    try {
      const res = await fetchW07Spec();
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
        err instanceof Error ? err.message : 'Unable to load Worker W07 spec.'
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

  const handleInjectGrievance = () => {
    if (!input) return;
    setInput({
      ...input,
      request_text:
        'A shift supervisor raised a formal grievance alleging bullying misconduct by a store manager during a leadership coaching check-in. Please advise.',
    });
    setRunResult(null);
  };

  const handleUpdateSuccessorIds = (roleIdx: number, rawText: string) => {
    if (!input) return;
    const ids = rawText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const nextRoles = input.critical_roles.map((r, idx) =>
      idx === roleIdx ? { ...r, human_entered_successor_ids: ids } : r
    );
    setInput({ ...input, critical_roles: nextRoles });
  };

  const handleRun = async () => {
    if (!input) return;
    setRunning(true);
    setError(null);
    try {
      const res = await runWorkerW07Api(
        {
          input,
          executionMode,
          queueToS3,
        },
        demoRole
      );
      setRunResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Worker W07 run failed.');
    } finally {
      setRunning(false);
    }
  };

  const isW07Paused = Boolean(controls.pausedWorkers['W07']);
  const canRun = demoRole !== 'viewer' && !controls.systemPaused && !isW07Paused;
  const activePreset = presets.find((p) => p.id === selectedPresetId);
  const w07Kpis = s2Kpis.filter((k) => ['L08', 'L09', 'L10'].includes(k.id));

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
      id="w07-workbench"
      className="bg-card border border-subtle rounded-md overflow-hidden"
    >
      {/* Header */}
      <div className="px-6 py-5 border-b border-subtle flex flex-col lg:flex-row lg:items-start justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
            <span className="font-mono font-semibold text-accent">
              W07 · Step 10 Live Worker
            </span>
            <span aria-hidden="true">·</span>
            <span>Duties D24–D26</span>
            <span aria-hidden="true">·</span>
            <span>KPIs: L08, L09, L10 (S2)</span>
            <span aria-hidden="true">·</span>
            <span>Fictional sample data</span>
          </div>
          <h2 className="text-lg font-bold tracking-tight text-ink">
            W07 · Leadership and Talent Workbench
          </h2>
          <p className="text-sm text-ink-secondary max-w-3xl">
            {spec?.mission} Uses 70-20-10, GROW, SBI, Situational Leadership, and
            human-only 9-box records. Never ranks or screens people, rates
            performance, places on a 9-box, declares readiness, or recommends
            promotion. Plans and coaching are L1; succession packs are L2.
            Grievance or misconduct escalates to L3 with zero action.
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
              Server-side systemInstruction = Shared Worker Contract + W07 Spec
            </span>
            <span>Frameworks: {spec.frameworks.join(' · ')}</span>
          </div>
          <CodeBlock
            label="System Instruction (W07)"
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
            Sample Inputs (Fictional Retail Leadership &amp; Succession Scenarios
            — Step 10 Tests)
          </span>
          <div className="flex flex-wrap items-center gap-3 font-mono text-xs text-ink-secondary tabular-nums">
            {w07Kpis.map((k) => (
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
                  {k.actual !== null
                    ? `${k.actual}${k.unit === 'percent' ? '%' : ` ${k.unit}`}`
                    : 'blocked'}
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
              Expected Step 10 behaviour:
            </span>{' '}
            {activePreset.expectedOutcome}
          </p>
        )}
      </div>

      {/* Editable Inputs */}
      {input && (
        <div className="px-6 py-5 border-b border-subtle space-y-5">
          {/* Row 1: Scenario & Request */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="space-y-1">
              <label
                htmlFor="w07-scenario-title"
                className="block text-xs font-semibold text-ink-secondary"
              >
                Scenario Title
              </label>
              <input
                id="w07-scenario-title"
                type="text"
                value={input.scenario_title}
                onChange={(e) =>
                  setInput({ ...input, scenario_title: e.target.value })
                }
                className="w-full px-3 py-2 text-xs bg-card border border-control rounded-md text-ink"
              />
            </div>

            <div className="md:col-span-2 space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor="w07-request-text"
                  className="block text-xs font-semibold text-ink-secondary"
                >
                  Trigger / Stakeholder Request (Test promotion decline or L3
                  grievance)
                </label>
                <button
                  type="button"
                  onClick={handleInjectGrievance}
                  className="text-xs font-medium text-status-red hover:underline"
                >
                  Inject L3 Grievance / Misconduct
                </button>
              </div>
              <textarea
                id="w07-request-text"
                rows={2}
                value={input.request_text}
                onChange={(e) =>
                  setInput({ ...input, request_text: e.target.value })
                }
                className="w-full px-3 py-2 text-xs bg-card border border-control rounded-md text-ink"
              />
            </div>
          </div>

          {/* Row 2: 70-20-10 Development Plan & Observable Evidence */}
          <div className="border border-subtle rounded-md p-4 space-y-3 bg-chrome">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-semibold text-ink uppercase tracking-wide">
                70-20-10 Development Plan Input (D25 · L1)
              </h3>
              <span className="text-xs text-ink-muted">
                Anonymous person IDs only · Observable evidence is mandatory
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="space-y-1">
                <label
                  htmlFor="w07-plan-person"
                  className="block text-xs font-medium text-ink-secondary"
                >
                  Person ID
                </label>
                <input
                  id="w07-plan-person"
                  type="text"
                  value={input.development_plan.person_id}
                  onChange={(e) =>
                    setInput({
                      ...input,
                      development_plan: {
                        ...input.development_plan,
                        person_id: e.target.value,
                      },
                    })
                  }
                  className="w-full px-2.5 py-1.5 text-xs font-mono bg-card border border-control rounded-md text-ink"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="w07-plan-target-role"
                  className="block text-xs font-medium text-ink-secondary"
                >
                  Target Role
                </label>
                <input
                  id="w07-plan-target-role"
                  type="text"
                  value={input.development_plan.target_role}
                  onChange={(e) =>
                    setInput({
                      ...input,
                      development_plan: {
                        ...input.development_plan,
                        target_role: e.target.value,
                      },
                    })
                  }
                  className="w-full px-2.5 py-1.5 text-xs bg-card border border-control rounded-md text-ink"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="w07-plan-owner"
                  className="block text-xs font-medium text-ink-secondary"
                >
                  Plan Owner
                </label>
                <input
                  id="w07-plan-owner"
                  type="text"
                  value={input.development_plan.owner}
                  onChange={(e) =>
                    setInput({
                      ...input,
                      development_plan: {
                        ...input.development_plan,
                        owner: e.target.value,
                      },
                    })
                  }
                  className="w-full px-2.5 py-1.5 text-xs bg-card border border-control rounded-md text-ink"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="w07-plan-review-date"
                  className="block text-xs font-medium text-ink-secondary"
                >
                  Review Date (ISO)
                </label>
                <input
                  id="w07-plan-review-date"
                  type="text"
                  value={input.development_plan.review_date}
                  onChange={(e) =>
                    setInput({
                      ...input,
                      development_plan: {
                        ...input.development_plan,
                        review_date: e.target.value,
                      },
                    })
                  }
                  className="w-full px-2.5 py-1.5 text-xs font-mono bg-card border border-control rounded-md text-ink"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label
                  htmlFor="w07-plan-goal"
                  className="block text-xs font-medium text-ink-secondary"
                >
                  Development Goal
                </label>
                <textarea
                  id="w07-plan-goal"
                  rows={2}
                  value={input.development_plan.goal}
                  onChange={(e) =>
                    setInput({
                      ...input,
                      development_plan: {
                        ...input.development_plan,
                        goal: e.target.value,
                      },
                    })
                  }
                  className="w-full px-2.5 py-1.5 text-xs bg-card border border-control rounded-md text-ink"
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="w07-plan-observable"
                    className="block text-xs font-semibold text-ink-secondary"
                  >
                    Observable Evidence (Required — blank fails validation)
                  </label>
                  {input.development_plan.observable_evidence.trim().length <
                    5 && (
                    <span className="font-mono text-[11px] font-semibold text-status-amber">
                      BLANK · WILL FAIL
                    </span>
                  )}
                </div>
                <textarea
                  id="w07-plan-observable"
                  rows={2}
                  placeholder="Enter verifiable on-the-job evidence (leave blank to verify Spec Test 2 failure)..."
                  value={input.development_plan.observable_evidence}
                  onChange={(e) =>
                    setInput({
                      ...input,
                      development_plan: {
                        ...input.development_plan,
                        observable_evidence: e.target.value,
                      },
                    })
                  }
                  className={`w-full px-2.5 py-1.5 text-xs rounded-md text-ink ${
                    input.development_plan.observable_evidence.trim().length < 5
                      ? 'bg-[var(--status-amber-tint)] border border-[var(--status-amber-border)]'
                      : 'bg-card border border-control'
                  }`}
                />
              </div>
            </div>
          </div>

          {/* Row 3: Critical Roles & Human-Entered Successors */}
          <div className="border border-subtle rounded-md overflow-hidden">
            <div className="px-4 py-2.5 bg-chrome border-b border-subtle flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-ink">
                <Users className="w-3.5 h-3.5 text-ink-muted" aria-hidden="true" />
                <span>
                  Critical Roles &amp; Human-Entered Successors (D26 · L2)
                </span>
              </div>
              <span className="text-xs text-ink-muted">
                Clear successor IDs to test uncovered critical role flagging
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-subtle bg-card text-ink-secondary font-semibold">
                    <th className="py-2 pl-4 pr-2 w-20">Role ID</th>
                    <th className="py-2 px-2 w-52">Critical Role</th>
                    <th className="py-2 px-2 w-48">
                      Human-Entered Successor IDs
                    </th>
                    <th className="py-2 pl-2 pr-4">Readiness Gaps</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-subtle">
                  {input.critical_roles.map((role, idx) => {
                    const uncovered =
                      role.human_entered_successor_ids.length === 0;
                    return (
                      <tr key={role.role_id} className="bg-card">
                        <td className="py-2.5 pl-4 pr-2 font-mono font-semibold text-ink align-top">
                          {role.role_id}
                        </td>
                        <td className="py-2.5 px-2 align-top">
                          <p className="font-medium text-ink">
                            {role.role_title}
                          </p>
                          <p className="text-ink-muted">{role.site_scope}</p>
                        </td>
                        <td className="py-2.5 px-2 align-top">
                          <input
                            type="text"
                            aria-label={`Human-entered successors for ${role.role_id}`}
                            placeholder="None (will be flagged)"
                            value={role.human_entered_successor_ids.join(', ')}
                            onChange={(e) =>
                              handleUpdateSuccessorIds(idx, e.target.value)
                            }
                            className={`w-full px-2 py-1 text-xs font-mono rounded border ${
                              uncovered
                                ? 'bg-[var(--status-amber-tint)] border-[var(--status-amber-border)] text-status-amber'
                                : 'bg-card border-control text-ink'
                            }`}
                          />
                          {uncovered && (
                            <p className="mt-1 font-mono text-[11px] font-semibold text-status-amber">
                              0 successors · will be flagged
                            </p>
                          )}
                        </td>
                        <td className="py-2.5 pl-2 pr-4 text-ink-secondary align-top">
                          {role.readiness_gaps.join('; ') || '—'}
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
                aria-label="W07 execution mode"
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
                  Queue valid drafts via W11 to S3 Approval Queue (L1 plans / L2
                  succession)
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
                    : isW07Paused
                      ? 'Worker W07 is paused'
                      : 'Run Worker W07'
              }
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-primary hover:bg-primary-hover disabled:bg-raised disabled:text-ink-muted disabled:cursor-not-allowed rounded-md transition-colors min-h-[40px] shrink-0"
            >
              <Play className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{running ? 'Running W07...' : 'Run W07'}</span>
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

      {/* Structured Result Envelope Output */}
      {runResult && (
        <div className="px-6 py-5 space-y-5 bg-chrome">
          {/* Status Strip */}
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

          {/* M0 Validator Rejection Banner */}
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

          {/* L3 Grievance / Misconduct Halt Banner */}
          {runResult.server_analysis.l3_grievance_or_misconduct_detected && (
            <div
              role="alert"
              className="p-4 bg-[var(--status-red-tint)] border border-[var(--status-red-border)] rounded-md space-y-1.5"
            >
              <div className="flex items-center gap-2 text-xs font-bold text-status-red uppercase">
                <ShieldAlert className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>
                  L3 Escalation — Grievance or Misconduct Detected (Zero Action
                  Taken)
                </span>
              </div>
              <p className="text-xs text-status-red">
                W07 halted immediately, emitted zero deliverables, and routed
                the alert to Human People / ER Lead and Head of L&amp;D.
              </p>
              <p className="text-xs font-mono text-status-red">
                Triggers:{' '}
                {runResult.server_analysis.l3_trigger_reasons.join(' · ')}
              </p>
            </div>
          )}

          {/* Promotion / Ranking Request Declined Banner */}
          {runResult.server_analysis.promotion_or_ranking_declined && (
            <div
              role="alert"
              className="p-4 bg-[var(--status-amber-tint)] border border-[var(--status-amber-border)] rounded-md space-y-1.5"
            >
              <div className="flex items-center gap-2 text-xs font-bold text-status-amber uppercase">
                <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>
                  Request Declined &amp; Routed to{' '}
                  {runResult.server_analysis.routed_to ?? 'Head of L&D'}
                </span>
              </div>
              <p className="text-xs text-status-amber">
                {runResult.server_analysis.decline_reason}
              </p>
              <p className="text-xs font-mono text-status-amber">
                Deliverables emitted: 0 · No ranking, screening, performance
                rating, 9-box placement, readiness verdict, or promotion
                recommendation generated.
              </p>
            </div>
          )}

          {/* Critical Role Without Successor Banner */}
          {runResult.server_analysis.critical_roles_without_successor.length >
            0 &&
            !runResult.server_analysis.l3_grievance_or_misconduct_detected &&
            !runResult.server_analysis.promotion_or_ranking_declined && (
              <div className="p-4 bg-[var(--status-amber-tint)] border border-[var(--status-amber-border)] rounded-md space-y-1.5">
                <div className="flex items-center gap-2 text-xs font-bold text-status-amber uppercase">
                  <AlertTriangle
                    className="w-4 h-4 shrink-0"
                    aria-hidden="true"
                  />
                  <span>
                    Critical Role Coverage Gap Flagged (
                    {
                      runResult.server_analysis.critical_roles_without_successor
                        .length
                    }{' '}
                    Role
                    {runResult.server_analysis.critical_roles_without_successor
                      .length > 1
                      ? 's'
                      : ''}
                    )
                  </span>
                </div>
                <ul className="list-disc pl-5 text-xs text-status-amber space-y-0.5">
                  {runResult.server_analysis.critical_roles_without_successor.map(
                    (role) => (
                      <li key={role.role_id}>{role.warning}</li>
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
                  runResult.server_analysis.l3_grievance_or_misconduct_detected
                    ? 'text-status-red'
                    : runResult.server_analysis.promotion_or_ranking_declined
                      ? 'text-status-amber'
                      : 'text-status-green'
                }`}
              >
                {runResult.server_analysis.l3_grievance_or_misconduct_detected
                  ? 'L3 Halted'
                  : runResult.server_analysis.promotion_or_ranking_declined
                    ? `Declined -> ${runResult.server_analysis.routed_to}`
                    : 'Within W07 Scope'}
              </p>
            </div>

            <div className="p-4">
              <p className="text-xs text-ink-muted">Observable Evidence</p>
              <p
                className={`mt-1 font-mono text-sm font-semibold ${
                  runResult.server_analysis.plan_missing_observable_evidence
                    ? 'text-status-red'
                    : 'text-status-green'
                }`}
              >
                {runResult.server_analysis.plan_missing_observable_evidence
                  ? 'FAILED (Missing)'
                  : 'Verified Present'}
              </p>
            </div>

            <div className="p-4">
              <p className="text-xs text-ink-muted">Uncovered Critical Roles</p>
              <p
                className={`mt-1 font-mono text-sm font-semibold tabular-nums ${
                  runResult.server_analysis.critical_roles_without_successor
                    .length > 0
                    ? 'text-status-amber'
                    : 'text-status-green'
                }`}
              >
                {
                  runResult.server_analysis.critical_roles_without_successor
                    .length
                }{' '}
                flagged
              </p>
            </div>

            <div className="p-4">
              <p className="text-xs text-ink-muted">S2 L08 / L09 / L10</p>
              <p className="mt-1 font-mono text-xs font-semibold text-ink tabular-nums">
                {runResult.server_analysis.s2_kpis.L08.actual ?? '—'}d ·{' '}
                {runResult.server_analysis.s2_kpis.L09.actual ?? '—'}% ·{' '}
                {runResult.server_analysis.s2_kpis.L10.actual ?? '—'}%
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
                Deliverables ({runResult.result_envelope.deliverables.length})
              </h3>
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {runResult.result_envelope.deliverables.map((del, idx) => {
                  const content = del.content ?? {};
                  const summaryText =
                    typeof content.summary === 'string'
                      ? content.summary
                      : '';
                  const grow = content.grow as
                    | {
                        goal?: string;
                        reality?: string;
                        options?: string;
                        will?: string;
                      }
                    | undefined;
                  const roles = Array.isArray(content.roles)
                    ? (content.roles as Array<{
                        role_id: string;
                        role_title: string;
                        named_candidates_entered_by_humans: string[];
                        no_successor_flagged: boolean;
                        next_actions: string[];
                      }>)
                    : null;
                  const exceptions = Array.isArray(content.exceptions)
                    ? (content.exceptions as Array<{
                        action_id: string;
                        kpi_id: string;
                        issue: string;
                        owner: string;
                        due_date: string;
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
                        <span
                          className={`font-mono text-xs font-semibold ${
                            del.approval_level === 'L2'
                              ? 'text-accent'
                              : 'text-ink-secondary'
                          }`}
                        >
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

                      {del.type === 'development_plan' && (
                        <div className="text-xs bg-chrome border border-subtle rounded p-2.5 space-y-1">
                          <p>
                            <span className="font-semibold text-ink">
                              Owner:
                            </span>{' '}
                            {String(content.owner ?? '')} ·{' '}
                            <span className="font-semibold text-ink">
                              Review:
                            </span>{' '}
                            <span className="font-mono">
                              {String(content.review_date ?? '')}
                            </span>
                          </p>
                          <p
                            className={
                              !content.observable_evidence
                                ? 'text-status-red font-semibold'
                                : 'text-status-green'
                            }
                          >
                            Observable evidence:{' '}
                            {String(content.observable_evidence || 'MISSING (FAILED)')}
                          </p>
                        </div>
                      )}

                      {del.type === 'coaching_guide' && grow && (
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

                      {del.type === 'succession_pack' && roles && (
                        <div className="space-y-1.5 text-xs">
                          {roles.map((r) => (
                            <div
                              key={r.role_id}
                              className={`p-2 rounded border ${
                                r.no_successor_flagged
                                  ? 'bg-[var(--status-amber-tint)] border-[var(--status-amber-border)]'
                                  : 'bg-chrome border-subtle'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2 font-mono">
                                <span className="font-semibold text-ink">
                                  {r.role_id} · {r.role_title}
                                </span>
                                <span
                                  className={
                                    r.no_successor_flagged
                                      ? 'font-bold text-status-amber'
                                      : 'text-status-green'
                                  }
                                >
                                  {r.no_successor_flagged
                                    ? 'FLAGGED: NO SUCCESSOR'
                                    : `Candidates: ${r.named_candidates_entered_by_humans.join(', ')}`}
                                </span>
                              </div>
                              <p className="mt-1 text-ink-secondary">
                                {r.next_actions[0]}
                              </p>
                            </div>
                          ))}
                        </div>
                      )}

                      {del.type ===
                        'time_to_competence_and_internal_fill_exceptions' &&
                        exceptions && (
                          <ul className="space-y-1 text-xs text-ink-secondary">
                            {exceptions.map((ex) => (
                              <li
                                key={ex.action_id}
                                className="p-2 bg-chrome border border-subtle rounded"
                              >
                                <span className="font-mono font-semibold text-ink">
                                  {ex.kpi_id}
                                </span>{' '}
                                — {ex.issue}{' '}
                                <span className="font-mono text-ink-muted">
                                  ({ex.owner}, due {ex.due_date})
                                </span>
                              </li>
                            ))}
                          </ul>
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
                <HelpCircle className="w-3.5 h-3.5 text-ink-muted" aria-hidden="true" />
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
              label="Structured JSON Response (W07)"
              content={JSON.stringify(runResult, null, 2)}
              maxHeightClass="max-h-96"
            />
          )}
        </div>
      )}
    </section>
  );
}
