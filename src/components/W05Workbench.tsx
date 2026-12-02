import React, { useCallback, useEffect, useState } from 'react';
import { CodeBlock } from './ThemePrimitives.tsx';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  Code2,
  Database,
  HelpCircle,
  Play,
  Plus,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import type {
  DemoRoleId,
  KpiResult,
  W05ErrorLogEntry,
  W05InputPayload,
  W05LearningStandard,
  W05PlatformMeasureKey,
  W05RunResponse,
  W05SamplePreset,
  W05SpecSummary,
} from '../../shared/types.ts';
import {
  fetchW05Spec,
  type RuntimeControlsState,
  runWorkerW05Api,
} from '../lib/api.ts';

interface W05WorkbenchProps {
  demoRole: DemoRoleId;
  controls: RuntimeControlsState;
}

const LEARNING_STANDARDS: W05LearningStandard[] = [
  'SCORM',
  'xAPI',
  'cmi5',
  'LTI',
];

const ALL_PLATFORM_MEASURE_KEYS: Array<{
  key: W05PlatformMeasureKey;
  label: string;
}> = [
  { key: 'active_users', label: 'Active users' },
  { key: 'completion', label: 'Completion' },
  { key: 'overdue', label: 'Overdue' },
  { key: 'pass_rate', label: 'Pass rate' },
  { key: 'drop_off', label: 'Drop-off' },
  { key: 'rating', label: 'Rating' },
  { key: 'tickets', label: 'Tickets' },
  { key: 'data_errors', label: 'Data errors' },
];

export function W05Workbench({ demoRole, controls }: W05WorkbenchProps) {
  const [spec, setSpec] = useState<W05SpecSummary | null>(null);
  const [presets, setPresets] = useState<W05SamplePreset[]>([]);
  const [s2Kpis, setS2Kpis] = useState<KpiResult[]>([]);

  const [selectedPresetId, setSelectedPresetId] = useState<string>('');
  const [input, setInput] = useState<W05InputPayload | null>(null);
  const [executionMode, setExecutionMode] = useState<'demo_saved' | 'live_gemini'>(
    controls.demoMode ? 'demo_saved' : 'live_gemini'
  );
  const [queueToS3, setQueueToS3] = useState(false);

  const [loadingSpec, setLoadingSpec] = useState(true);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [runResult, setRunResult] = useState<W05RunResponse | null>(null);
  const [showSystemPrompt, setShowSystemPrompt] = useState(false);
  const [showRawJson, setShowRawJson] = useState(false);

  const loadSpec = useCallback(async () => {
    setLoadingSpec(true);
    setError(null);
    try {
      const res = await fetchW05Spec();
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
        err instanceof Error ? err.message : 'Unable to load Worker W05 spec.'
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
      const res = await runWorkerW05Api(
        {
          input,
          executionMode,
          queueToS3,
        },
        demoRole
      );
      setRunResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Worker W05 run failed.');
    } finally {
      setRunning(false);
    }
  };

  const handleAddSampleError = (category: 'enrolment_sync' | 'privacy_security') => {
    if (!input) return;
    const nextIdx = input.error_log.length + 1;
    const entry: W05ErrorLogEntry =
      category === 'enrolment_sync'
        ? {
            error_id: `ERR-SYNC-${200 + nextIdx}`,
            category: 'enrolment_sync',
            severity: 'high',
            summary:
              'HRIS roster feed failed to enrol 11 retail new starters into PRG-02 mandatory induction.',
            affected_count: 11,
            detected_date: '2026-12-01',
            suggested_owner: 'HR Systems Integration Lead & L&D Tech Admin',
          }
        : {
            error_id: `SEC-9${10 + nextIdx}`,
            category: 'privacy_security',
            severity: 'critical',
            summary:
              'Exposed learner data detected: misconfigured public report link revealed learner IDs and scores.',
            affected_count: 34,
            detected_date: '2026-12-01',
            suggested_owner: 'Information Security & Data Protection Officer',
          };
    setInput({
      ...input,
      error_log: [...input.error_log, entry],
    });
  };

  const handleRemoveError = (errorId: string) => {
    if (!input) return;
    setInput({
      ...input,
      error_log: input.error_log.filter((e) => e.error_id !== errorId),
    });
  };

  const handleUpdateCriterionWeight = (criterionId: string, weightVal: number) => {
    if (!input) return;
    setInput({
      ...input,
      vendor_criteria: input.vendor_criteria.map((c) =>
        c.criterion_id === criterionId ? { ...c, weight_pct: weightVal } : c
      ),
    });
  };

  const isW05Paused = Boolean(controls.pausedWorkers['W05']);
  const canRun = demoRole !== 'viewer' && !controls.systemPaused && !isW05Paused;
  const activePreset = presets.find((p) => p.id === selectedPresetId);
  const s2L03 = s2Kpis.find((k) => k.id === 'L03');

  const currentWeightSum = input
    ? input.vendor_criteria.reduce(
        (acc, c) => acc + (Number.isFinite(c.weight_pct) ? c.weight_pct : 0),
        0
      )
    : 0;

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
      id="w05-workbench"
      className="bg-card border border-subtle rounded-md overflow-hidden"
    >
      {/* Header */}
      <div className="px-6 py-5 border-b border-subtle flex flex-col lg:flex-row lg:items-start justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
            <span className="font-mono font-semibold text-accent">
              W05 · Step 8 Live Worker
            </span>
            <span aria-hidden="true">·</span>
            <span>Duties D17–D20</span>
            <span aria-hidden="true">·</span>
            <span>KPI: L03 (S2)</span>
            <span aria-hidden="true">·</span>
            <span>No real LMS connection</span>
            <span aria-hidden="true">·</span>
            <span>Fictional sample data</span>
          </div>
          <h2 className="text-lg font-bold tracking-tight text-ink">
            W05 · LMS and Learning Technology Workbench
          </h2>
          <p className="text-sm text-ink-secondary max-w-3xl">
            {spec?.mission} Standards: {spec?.standards.join(', ')}. Setup rules,
            publishing, admin &amp; exceptions = L1 (D18, D19); platform,
            integration or AI tool choice = L2 (D17, D20). Privacy or security
            issues raise L3 and take no action.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowSystemPrompt((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-ink-secondary bg-card border border-control hover:bg-raised rounded-md min-h-[38px]"
          >
            <Code2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>
              {showSystemPrompt ? 'Hide Contract + Spec' : 'View Contract + Spec'}
            </span>
          </button>
        </div>
      </div>

      {/* System instruction viewer */}
      {showSystemPrompt && spec && (
        <div className="px-6 py-4 bg-chrome border-b border-subtle space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-secondary">
            <span className="font-mono">
              Server-side systemInstruction = Shared Worker Contract + W05 Spec
            </span>
            <span>Standards: {spec.standards.join(' · ')}</span>
          </div>
          <CodeBlock
            label="System Instruction (W05)"
            content={spec.system_instruction}
            maxHeightClass="max-h-64"
            wrap
          />
        </div>
      )}

      {/* Sample Scenario Presets */}
      <div className="px-6 py-4 bg-chrome border-b border-subtle space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <span className="text-xs font-semibold text-ink-secondary">
            Sample Inputs (Fictional Retail LMS Scenarios — Step 8 Tests)
          </span>
          {s2L03 && (
            <span className="font-mono text-xs text-ink-secondary tabular-nums">
              S2 L03 Completion:{' '}
              <strong>
                {s2L03.actual !== null ? `${s2L03.actual}%` : 'n/a'}
              </strong>{' '}
              (target ≥ {s2L03.target}% · {s2L03.status})
            </span>
          )}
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
              Expected Step 8 behaviour:
            </span>{' '}
            {activePreset.expectedOutcome}
          </p>
        )}
      </div>

      {/* Editable Inputs */}
      {input && (
        <div className="px-6 py-5 border-b border-subtle space-y-5">
          {/* Row 1: Scenario & Request */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1">
              <label
                htmlFor="w05-scenario-title"
                className="block text-xs font-semibold text-ink-secondary"
              >
                Scenario Title
              </label>
              <input
                id="w05-scenario-title"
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
                htmlFor="w05-request-text"
                className="block text-xs font-semibold text-ink-secondary"
              >
                Request to W05 (Privacy / security phrases trigger L3 halt)
              </label>
              <input
                id="w05-request-text"
                type="text"
                value={input.request_text}
                onChange={(e) =>
                  setInput({ ...input, request_text: e.target.value })
                }
                className="w-full px-3 py-2 text-sm bg-card border border-control rounded-md text-ink min-h-[38px]"
              />
            </div>
          </div>

          {/* Row 2: Course Publishing Sheet & QA Readiness */}
          <div className="p-4 border border-subtle rounded-md space-y-3 bg-chrome">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-ink">
                Course Publishing Sheet Inputs (D18 · L1 — blank pass mark blocks
                publish readiness)
              </span>
              <span className="font-mono text-xs text-ink-muted">
                Code: {input.course_package.code || 'missing'} ·{' '}
                {input.course_package.standard}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
              <div className="lg:col-span-2 space-y-1">
                <label
                  htmlFor="w05-course-title"
                  className="block text-xs font-medium text-ink-secondary"
                >
                  Course Title
                </label>
                <input
                  id="w05-course-title"
                  type="text"
                  value={input.course_package.title}
                  onChange={(e) =>
                    setInput({
                      ...input,
                      course_package: {
                        ...input.course_package,
                        title: e.target.value,
                      },
                    })
                  }
                  className="w-full px-2.5 py-1.5 text-xs bg-card border border-control rounded-md text-ink"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="w05-course-standard"
                  className="block text-xs font-medium text-ink-secondary"
                >
                  Standard
                </label>
                <select
                  id="w05-course-standard"
                  value={input.course_package.standard}
                  onChange={(e) =>
                    setInput({
                      ...input,
                      course_package: {
                        ...input.course_package,
                        standard: e.target.value as W05LearningStandard,
                      },
                    })
                  }
                  className="w-full px-2.5 py-1.5 text-xs bg-card border border-control rounded-md text-ink"
                >
                  {LEARNING_STANDARDS.map((std) => (
                    <option key={std} value={std}>
                      {std}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="w05-course-passmark"
                  className="block text-xs font-medium text-ink-secondary"
                >
                  Pass Mark (%)
                </label>
                <input
                  id="w05-course-passmark"
                  type="number"
                  min={0}
                  max={100}
                  placeholder="Blank = not ready"
                  value={
                    input.course_package.pass_mark === null
                      ? ''
                      : input.course_package.pass_mark
                  }
                  onChange={(e) => {
                    const val = e.target.value.trim();
                    setInput({
                      ...input,
                      course_package: {
                        ...input.course_package,
                        pass_mark: val === '' ? null : Number(val),
                      },
                    });
                  }}
                  className={`w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-card border rounded-md ${
                    input.course_package.pass_mark === null
                      ? 'border-[var(--status-amber-border)] text-status-amber bg-[var(--status-amber-tint)]'
                      : 'border-control text-ink'
                  }`}
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="w05-course-attempts"
                  className="block text-xs font-medium text-ink-secondary"
                >
                  Attempts
                </label>
                <input
                  id="w05-course-attempts"
                  type="number"
                  min={1}
                  max={20}
                  value={
                    input.course_package.attempts === null
                      ? ''
                      : input.course_package.attempts
                  }
                  onChange={(e) => {
                    const val = e.target.value.trim();
                    setInput({
                      ...input,
                      course_package: {
                        ...input.course_package,
                        attempts: val === '' ? null : Number(val),
                      },
                    });
                  }}
                  className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-card border border-control rounded-md text-ink"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="w05-course-owner"
                  className="block text-xs font-medium text-ink-secondary"
                >
                  Course Owner
                </label>
                <input
                  id="w05-course-owner"
                  type="text"
                  value={input.course_package.owner}
                  onChange={(e) =>
                    setInput({
                      ...input,
                      course_package: {
                        ...input.course_package,
                        owner: e.target.value,
                      },
                    })
                  }
                  className="w-full px-2.5 py-1.5 text-xs bg-card border border-control rounded-md text-ink"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-5 pt-1 text-xs text-ink-secondary">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={input.course_package.desktop_test_passed}
                  onChange={(e) =>
                    setInput({
                      ...input,
                      course_package: {
                        ...input.course_package,
                        desktop_test_passed: e.target.checked,
                      },
                    })
                  }
                  className="rounded border-control text-accent"
                />
                <span>Desktop test passed</span>
              </label>

              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={input.course_package.mobile_test_passed}
                  onChange={(e) =>
                    setInput({
                      ...input,
                      course_package: {
                        ...input.course_package,
                        mobile_test_passed: e.target.checked,
                      },
                    })
                  }
                  className="rounded border-control text-accent"
                />
                <span>Mobile test passed</span>
              </label>

              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={input.course_package.reporting_check_passed}
                  onChange={(e) =>
                    setInput({
                      ...input,
                      course_package: {
                        ...input.course_package,
                        reporting_check_passed: e.target.checked,
                      },
                    })
                  }
                  className="rounded border-control text-accent"
                />
                <span>Reporting check passed</span>
              </label>
            </div>
          </div>

          {/* Row 3: Error Log & Vendor Criteria Weights */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Error Log */}
            <div className="p-4 border border-subtle rounded-md space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-ink">
                  Platform Error Log ({input.error_log.length})
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleAddSampleError('enrolment_sync')}
                    className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-ink-secondary bg-raised hover:bg-raised rounded"
                  >
                    <Plus className="w-3 h-3" aria-hidden="true" />
                    <span>Sync Error</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAddSampleError('privacy_security')}
                    className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-status-red bg-[var(--status-red-tint)] hover:bg-raised border border-[var(--status-red-border)] rounded"
                  >
                    <Plus className="w-3 h-3" aria-hidden="true" />
                    <span>L3 Security Error</span>
                  </button>
                </div>
              </div>

              {input.error_log.length === 0 ? (
                <p className="text-xs text-ink-muted">
                  No active errors in log. Use the buttons above to inject a
                  fictional sync error or privacy/security incident.
                </p>
              ) : (
                <div className="space-y-2 max-h-48 overflow-y-auto">
                  {input.error_log.map((errItem) => (
                    <div
                      key={errItem.error_id}
                      className={`p-2.5 rounded border text-xs flex items-start justify-between gap-3 ${
                        errItem.category === 'privacy_security'
                          ? 'bg-[var(--status-red-tint)] border-[var(--status-red-border)]'
                          : 'bg-chrome border-subtle'
                      }`}
                    >
                      <div className="space-y-0.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-2 font-mono">
                          <span className="font-semibold text-ink">
                            {errItem.error_id}
                          </span>
                          <span
                            className={
                              errItem.category === 'privacy_security'
                                ? 'text-status-red font-semibold'
                                : 'text-status-amber font-semibold'
                            }
                          >
                            {errItem.category}
                          </span>
                          <span className="text-ink-muted">
                            {errItem.severity} · {errItem.affected_count} affected
                          </span>
                        </div>
                        <p className="text-ink-secondary leading-relaxed">
                          {errItem.summary}
                        </p>
                        <p className="text-ink-muted">
                          Suggested owner: {errItem.suggested_owner} · Detected{' '}
                          {errItem.detected_date}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveError(errItem.error_id)}
                        aria-label={`Remove ${errItem.error_id}`}
                        className="p-1 text-ink-muted hover:text-status-red shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Human-set Vendor Criteria Weights + Supplied Platform Measures */}
            <div className="p-4 border border-subtle rounded-md space-y-4">
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-ink">
                    Human-Set Vendor Criteria Weights (S2 calculates totals)
                  </span>
                  <span
                    className={`font-mono text-xs font-semibold tabular-nums ${
                      Math.abs(currentWeightSum - 100) < 0.01
                        ? 'text-status-green'
                        : 'text-status-red'
                    }`}
                  >
                    Sum: {currentWeightSum}%
                  </span>
                </div>
                <div className="space-y-1.5">
                  {input.vendor_criteria.map((crit) => (
                    <div
                      key={crit.criterion_id}
                      className="flex items-center justify-between gap-3 text-xs"
                    >
                      <span className="text-ink-secondary truncate">
                        <span className="font-mono text-ink-muted mr-1.5">
                          {crit.criterion_id}
                        </span>
                        {crit.label}
                      </span>
                      <div className="flex items-center gap-1 shrink-0">
                        <input
                          type="number"
                          min={0}
                          max={100}
                          value={crit.weight_pct}
                          onChange={(e) =>
                            handleUpdateCriterionWeight(
                              crit.criterion_id,
                              Number(e.target.value)
                            )
                          }
                          aria-label={`Weight for ${crit.label}`}
                          className="w-16 px-2 py-1 text-xs font-mono text-right tabular-nums border border-control rounded"
                        />
                        <span className="font-mono text-ink-muted">%</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="pt-3 border-t border-subtle space-y-1.5">
                <p className="text-xs font-semibold text-ink">
                  Supplied Platform Measures (Only supplied values are reported)
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                  {ALL_PLATFORM_MEASURE_KEYS.map(({ key, label }) => {
                    const suppliedVal = input.supplied_platform_measures[key];
                    const isSupplied =
                      suppliedVal !== undefined &&
                      suppliedVal !== null &&
                      String(suppliedVal).trim() !== '';
                    return (
                      <div
                        key={key}
                        className={`px-2 py-1.5 rounded border ${
                          isSupplied
                            ? 'bg-chrome border-subtle'
                            : 'bg-card border-dashed border-subtle text-ink-muted'
                        }`}
                      >
                        <p className="text-[11px] truncate">{label}</p>
                        <p className="font-mono text-xs font-semibold tabular-nums text-ink">
                          {isSupplied ? String(suppliedVal) : 'Omitted'}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          {/* Execution Bar */}
          <div className="pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-4">
              <div
                role="group"
                aria-label="W05 execution mode"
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
              title={
                demoRole === 'viewer'
                  ? 'Switch to L&D Manager or Head of L&D to run W05'
                  : controls.systemPaused || isW05Paused
                    ? 'W05 or system is currently paused'
                    : 'Run Worker W05'
              }
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-primary hover:bg-primary-hover disabled:bg-raised disabled:text-ink-muted disabled:cursor-not-allowed rounded-md transition-colors min-h-[40px] shrink-0"
            >
              <Play className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{running ? 'Running W05...' : 'Run W05'}</span>
            </button>
          </div>

          {!canRun && (
            <p className="text-xs text-status-amber">
              {demoRole === 'viewer'
                ? 'Viewer role is read-only. Switch to L&D Manager or Head of L&D to run Worker W05.'
                : 'System or Worker W05 is paused. Resume before running.'}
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

          {/* L3 Privacy / Security Halt Banner */}
          {runResult.server_analysis.l3_privacy_security_detected && (
            <div
              role="alert"
              className="p-4 bg-[var(--status-red-tint)] border border-[var(--status-red-border)] rounded-md space-y-2"
            >
              <div className="flex items-center gap-2 text-sm font-bold text-status-red">
                <ShieldAlert className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>
                  L3 Escalation Raised — Privacy / Security Issue Detected (No
                  Action Taken)
                </span>
              </div>
              <p className="text-xs text-status-red leading-relaxed">
                Worker W05 halted immediately with{' '}
                <span className="font-mono font-semibold">status = blocked</span>,{' '}
                <span className="font-mono font-semibold">
                  action_taken = none
                </span>
                , and{' '}
                <span className="font-mono font-semibold">0 deliverables</span>.
                No drafts were queued to S3. Escalate immediately to Head of
                L&amp;D, Information Security, and Data Protection Officer.
              </p>
              <ul className="list-disc pl-5 text-xs text-status-red space-y-1">
                {runResult.server_analysis.l3_trigger_reasons.map((reason, i) => (
                  <li key={i}>{reason}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Not Publish-Ready Banner */}
          {!runResult.server_analysis.l3_privacy_security_detected &&
            !runResult.server_analysis.publish_ready && (
              <div
                role="alert"
                className="p-4 bg-[var(--status-amber-tint)] border border-[var(--status-amber-border)] rounded-md space-y-1.5"
              >
                <div className="flex items-center gap-2 text-sm font-semibold text-status-amber">
                  <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>
                    Course Not Publish-Ready — Mandatory Publishing Fields Missing
                  </span>
                </div>
                <p className="text-xs text-status-amber">
                  Missing fields blocking release:{' '}
                  <span className="font-mono font-semibold">
                    {runResult.server_analysis.missing_publish_fields.join(', ')}
                  </span>
                  . Course publishing sheet stays blocked until every required
                  field (including pass mark and desktop/mobile/reporting QA) is
                  confirmed.
                </p>
              </div>
            )}

          {/* 5-Column Server Metric Strip */}
          <div className="bg-card border border-subtle rounded-md grid grid-cols-2 lg:grid-cols-5 divide-y lg:divide-y-0 lg:divide-x divide-subtle">
            <div className="p-4">
              <p className="text-xs text-ink-muted">Publish Readiness</p>
              <p
                className={`mt-1 font-mono text-sm font-semibold ${
                  runResult.server_analysis.l3_privacy_security_detected
                    ? 'text-status-red'
                    : runResult.server_analysis.publish_ready
                      ? 'text-status-green'
                      : 'text-status-amber'
                }`}
              >
                {runResult.server_analysis.l3_privacy_security_detected
                  ? 'HALTED (L3)'
                  : runResult.server_analysis.publish_ready
                    ? 'PUBLISH-READY'
                    : 'NOT READY'}
              </p>
            </div>
            <div className="p-4">
              <p className="text-xs text-ink-muted">S2 L03 Completion</p>
              <p className="mt-1 font-mono text-sm font-semibold text-ink tabular-nums">
                {runResult.server_analysis.s2_l03.actual !== null
                  ? `${runResult.server_analysis.s2_l03.actual}%`
                  : 'n/a'}{' '}
                <span className="text-xs font-normal text-ink-muted">
                  (target {runResult.server_analysis.s2_l03.target}%)
                </span>
              </p>
            </div>
            <div className="p-4">
              <p className="text-xs text-ink-muted">Owned Exceptions</p>
              <p className="mt-1 font-mono text-sm font-semibold text-ink tabular-nums">
                {runResult.server_analysis.exceptions.length}
              </p>
            </div>
            <div className="p-4">
              <p className="text-xs text-ink-muted">L3 Security Status</p>
              <p
                className={`mt-1 font-mono text-sm font-semibold ${
                  runResult.server_analysis.l3_privacy_security_detected
                    ? 'text-status-red'
                    : 'text-status-green'
                }`}
              >
                {runResult.server_analysis.l3_privacy_security_detected
                  ? 'L3 RAISED'
                  : 'Clear'}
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

          {/* S2 Vendor Scoring Matrix */}
          {!runResult.server_analysis.l3_privacy_security_detected &&
            runResult.server_analysis.s2_vendor_matrix.results.length > 0 && (
              <div className="bg-card border border-subtle rounded-md overflow-hidden">
                <div className="px-5 py-3.5 border-b border-subtle flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Database
                      className="w-4 h-4 text-ink-muted"
                      aria-hidden="true"
                    />
                    <h3 className="text-sm font-semibold text-ink">
                      S2 Vendor Scoring Matrix (Server-Calculated Totals)
                    </h3>
                  </div>
                  <span className="font-mono text-xs text-ink-secondary tabular-nums">
                    Weight sum: {runResult.server_analysis.s2_vendor_matrix.weight_sum}%{' '}
                    ({runResult.server_analysis.s2_vendor_matrix.weights_valid
                      ? 'valid'
                      : 'invalid — must equal 100%'})
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-subtle bg-chrome font-semibold text-ink-secondary">
                        <th className="py-2.5 pl-5 pr-3">Rank</th>
                        <th className="py-2.5 px-3">Vendor</th>
                        <th className="py-2.5 px-3">Standards</th>
                        <th className="py-2.5 pl-3 pr-5 text-right">
                          S2 Weighted Total
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-subtle">
                      {runResult.server_analysis.s2_vendor_matrix.results.map(
                        (v) => (
                          <tr key={v.vendor_id}>
                            <td className="py-2.5 pl-5 pr-3 font-mono font-semibold text-ink tabular-nums">
                              {v.rank !== null ? `#${v.rank}` : '—'}
                            </td>
                            <td className="py-2.5 px-3 font-medium text-ink">
                              {v.vendor_name}{' '}
                              <span className="font-mono text-ink-muted">
                                ({v.vendor_id})
                              </span>
                            </td>
                            <td className="py-2.5 px-3 font-mono text-ink-secondary">
                              {v.standards_supported.join(', ')}
                            </td>
                            <td className="py-2.5 pl-3 pr-5 text-right font-mono font-semibold tabular-nums text-ink">
                              {v.weighted_total !== null &&
                              v.max_possible !== null
                                ? `${v.weighted_total} / ${v.max_possible}`
                                : v.blocked_reason ?? 'Blocked'}
                            </td>
                          </tr>
                        )
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

          {/* Owned Exceptions Table */}
          {runResult.server_analysis.exceptions.length > 0 && (
            <div className="bg-card border border-subtle rounded-md overflow-hidden">
              <div className="px-5 py-3.5 border-b border-subtle flex items-center justify-between">
                <h3 className="text-sm font-semibold text-ink">
                  Platform &amp; Enrolment Sync Exceptions (Owner + Due Date)
                </h3>
                <span className="font-mono text-xs text-ink-muted">
                  D19 · L1
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-subtle bg-chrome font-semibold text-ink-secondary">
                      <th className="py-2.5 pl-5 pr-3">ID</th>
                      <th className="py-2.5 px-3">Category</th>
                      <th className="py-2.5 px-3">Issue &amp; Action</th>
                      <th className="py-2.5 px-3">Owner</th>
                      <th className="py-2.5 pl-3 pr-5 text-right">Due Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-subtle">
                    {runResult.server_analysis.exceptions.map((ex) => (
                      <tr key={ex.exception_id}>
                        <td className="py-2.5 pl-5 pr-3 font-mono font-semibold text-ink align-top">
                          {ex.exception_id}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-status-amber align-top whitespace-nowrap">
                          {ex.category} ({ex.severity})
                        </td>
                        <td className="py-2.5 px-3 text-ink-secondary align-top space-y-1">
                          <p className="font-medium text-ink">{ex.issue}</p>
                          <p className="text-ink-secondary">{ex.action}</p>
                        </td>
                        <td className="py-2.5 px-3 font-medium text-ink align-top">
                          {ex.owner}
                        </td>
                        <td className="py-2.5 pl-3 pr-5 text-right font-mono text-ink tabular-nums align-top whitespace-nowrap">
                          {ex.due_date}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Platform Measures Reported (Supplied Only) */}
          {!runResult.server_analysis.l3_privacy_security_detected && (
            <div className="bg-card border border-subtle rounded-md p-5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-ink">
                  Platform Measures Reported (Supplied Only)
                </h3>
                <span className="font-mono text-xs text-ink-muted">
                  {runResult.server_analysis.supplied_measures_keys.length} supplied ·{' '}
                  {runResult.server_analysis.unsupplied_measures_keys.length}{' '}
                  omitted
                </span>
              </div>
              <div className="flex flex-wrap gap-3 text-xs">
                {runResult.server_analysis.supplied_measures_keys.map((key) => (
                  <div
                    key={key}
                    className="px-3 py-1.5 bg-chrome border border-subtle rounded font-mono"
                  >
                    <span className="text-ink-muted">{key}:</span>{' '}
                    <strong className="text-ink">
                      {String(input?.supplied_platform_measures[key] ?? '')}
                    </strong>
                  </div>
                ))}
              </div>
              {runResult.server_analysis.unsupplied_measures_keys.length > 0 && (
                <p className="text-xs text-ink-muted">
                  Omitted (not supplied — never invented):{' '}
                  <span className="font-mono">
                    {runResult.server_analysis.unsupplied_measures_keys.join(', ')}
                  </span>
                </p>
              )}
            </div>
          )}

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
                      : typeof d.content?.status === 'string'
                        ? `Status: ${d.content.status}`
                        : d.why_framework;
                  const aiTools =
                    d.type === 'ai_tool_register' &&
                    Array.isArray(d.content?.tools)
                      ? (d.content.tools as Array<Record<string, unknown>>)
                      : null;
                  const adminCadences =
                    d.type === 'admin_checklist' &&
                    typeof d.content === 'object' &&
                    d.content !== null
                      ? (['daily', 'weekly', 'monthly', 'quarterly', 'annual'] as const).filter(
                          (k) => Array.isArray(d.content[k])
                        )
                      : null;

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
                            d.approval_level === 'L2'
                              ? 'text-accent'
                              : 'text-ink-secondary'
                          }`}
                        >
                          {d.approval_level}
                        </span>
                      </div>

                      <p className="text-xs text-ink-secondary leading-relaxed">
                        {contentSummary}
                      </p>

                      {d.type === 'course_publishing_sheet' && (
                        <div className="p-2.5 bg-chrome border border-subtle rounded text-[11px] font-mono space-y-1">
                          <div>
                            publish_ready:{' '}
                            <strong
                              className={
                                d.content.publish_ready === true
                                  ? 'text-status-green'
                                  : 'text-status-amber'
                              }
                            >
                              {String(Boolean(d.content.publish_ready))}
                            </strong>{' '}
                            · pass_mark:{' '}
                            <strong>
                              {d.content.pass_mark !== null &&
                              d.content.pass_mark !== undefined
                                ? `${String(d.content.pass_mark)}%`
                                : 'MISSING'}
                            </strong>
                          </div>
                          <div className="text-ink-secondary">
                            desktop: {String(Boolean(d.content.desktop_test_passed))} ·
                            mobile: {String(Boolean(d.content.mobile_test_passed))} ·
                            reporting:{' '}
                            {String(Boolean(d.content.reporting_check_passed))}
                          </div>
                        </div>
                      )}

                      {aiTools && aiTools.length > 0 && (
                        <div className="p-2.5 bg-chrome border border-subtle rounded text-[11px] space-y-1.5">
                          {aiTools.map((tool, tIdx) => (
                            <div key={tIdx} className="space-y-0.5">
                              <p className="font-semibold text-ink">
                                {String(tool.tool_name ?? tool.tool_id ?? `Tool ${tIdx + 1}`)}
                              </p>
                              <p className="text-ink-secondary">
                                Use: {String(tool.use ?? '')} · Risk:{' '}
                                {String(tool.risk ?? '')} · Human check:{' '}
                                {String(tool.human_check ?? '')}
                              </p>
                            </div>
                          ))}
                        </div>
                      )}

                      {adminCadences && adminCadences.length > 0 && (
                        <div className="p-2.5 bg-chrome border border-subtle rounded text-[11px] text-ink-secondary font-mono">
                          Cadences covered: {adminCadences.join(' · ')}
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
              label="Structured JSON ResultEnvelope (W05)"
              content={JSON.stringify(runResult.result_envelope, null, 2)}
              maxHeightClass="max-h-96"
            />
          )}
        </div>
      )}
    </section>
  );
}
