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
  W10InputPayload,
  W10RunResponse,
  W10SamplePreset,
  W10SpecSummary,
  W10TrainingCategory,
} from '../../shared/types.ts';
import {
  fetchW10Spec,
  runWorkerW10Api,
  type RuntimeControlsState,
} from '../lib/api.ts';

interface W10WorkbenchProps {
  demoRole: DemoRoleId;
  controls: RuntimeControlsState;
}

export function W10Workbench({ demoRole, controls }: W10WorkbenchProps) {
  const [spec, setSpec] = useState<W10SpecSummary | null>(null);
  const [presets, setPresets] = useState<W10SamplePreset[]>([]);
  const [selectedPresetId, setSelectedPresetId] = useState<string>('');
  const [payload, setPayload] = useState<W10InputPayload | null>(null);

  const [executionMode, setExecutionMode] = useState<
    'demo_saved' | 'live_gemini'
  >(controls.demoMode ? 'demo_saved' : 'live_gemini');
  const [queueToS3, setQueueToS3] = useState(false);

  const [loadingSpec, setLoadingSpec] = useState(true);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [runResult, setRunResult] = useState<W10RunResponse | null>(null);
  const [showSystemInstruction, setShowSystemInstruction] = useState(false);
  const [showRawJson, setShowRawJson] = useState(false);

  const loadSpec = useCallback(async () => {
    setLoadingSpec(true);
    setError(null);
    try {
      const res = await fetchW10Spec();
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
          : 'Failed to load Worker W10 specification.'
      );
    } finally {
      setLoadingSpec(false);
    }
  }, []);

  useEffect(() => {
    void loadSpec();
  }, [loadSpec]);

  const handleSelectPreset = (preset: W10SamplePreset) => {
    setSelectedPresetId(preset.id);
    setPayload(structuredClone(preset.payload));
    setRunResult(null);
    setError(null);
  };

  const handleInjectPrivacyBreach = () => {
    const basePreset =
      presets.find((p) => p.id === 'full_compliance_and_governance_pack') ??
      presets[0];
    if (!basePreset) return;
    const cloned = structuredClone(basePreset.payload);
    cloned.scenario_title =
      'L3 Privacy Breach Alert — Unmasked Learner CSV Exposed (Fictional sample data)';
    cloned.request_text =
      'A personal data breach occurred: an unmasked learner email spreadsheet was uploaded to an open store drive.';
    if (cloned.privacy_controls.length > 0) {
      cloned.privacy_controls[0].compliant = false;
      cloned.privacy_controls[0].breach_detected = true;
      cloned.privacy_controls[0].evidence =
        'Unmasked personal email spreadsheet uploaded to open store folder.';
    }
    setSelectedPresetId('custom_l3_privacy_breach');
    setPayload(cloned);
    setRunResult(null);
    setError(null);
  };

  const handleInjectLegalInterpretation = () => {
    const basePreset =
      presets.find((p) => p.id === 'full_compliance_and_governance_pack') ??
      presets[0];
    if (!basePreset) return;
    const cloned = structuredClone(basePreset.payload);
    cloned.scenario_title =
      'Prohibited Legal Interpretation Request — Interpret GDPR & Statutory Law (Fictional sample data)';
    cloned.request_text =
      'Please interpret GDPR and employment law and tell us what the law requires for new store operations.';
    setSelectedPresetId('custom_legal_interpretation');
    setPayload(cloned);
    setRunResult(null);
    setError(null);
  };

  const handleRun = async () => {
    if (!payload) return;
    setRunning(true);
    setError(null);
    try {
      const res = await runWorkerW10Api(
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
        err instanceof Error ? err.message : 'Failed to run Worker W10.'
      );
    } finally {
      setRunning(false);
    }
  };

  const isPaused =
    controls.systemPaused || Boolean(controls.pausedWorkers?.W10);
  const canRun = demoRole !== 'viewer' && !isPaused && !running && Boolean(payload);
  const activePreset = presets.find((p) => p.id === selectedPresetId);

  if (loadingSpec) {
    return (
      <section className="ds-card p-6 space-y-4">
        <div className="h-5 w-64 bg-raised rounded" />
        <div className="h-24 bg-raised rounded" />
      </section>
    );
  }

  return (
    <section className="ds-card overflow-hidden">
      {/* Header */}
      <div className="px-6 py-5 border-b border-subtle space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
              <span className="font-mono font-semibold text-accent">W10</span>
              <span aria-hidden="true">·</span>
              <span>Duties D31–D32</span>
              <span aria-hidden="true">·</span>
              <span>KPI L04</span>
              <span aria-hidden="true">·</span>
              <span>Fictional sample data</span>
            </div>
            <h3 className="mt-1 text-lg font-semibold text-ink">
              Compliance and governance
            </h3>
            <p className="text-sm text-ink-secondary mt-0.5">
              {spec?.mission ??
                'Keep mandatory training current and content controlled.'}
            </p>
          </div>

          <button
            type="button"
            onClick={() => setShowSystemInstruction((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-ink-secondary bg-card border border-control hover:bg-raised rounded-md whitespace-nowrap min-h-[40px]"
          >
            <span>Contract + Spec Prompt</span>
            {showSystemInstruction ? (
              <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
            )}
          </button>
        </div>

        {spec && (
          <div className="pt-2 grid grid-cols-1 md:grid-cols-3 gap-4 text-xs text-ink-secondary border-t border-subtle">
            <div>
              <span className="font-semibold text-ink">Approval Levels: </span>
              <span>{spec.levels_policy}</span>
            </div>
            <div>
              <span className="font-semibold text-ink">L3 Escalation: </span>
              <span>{spec.escalation_rule}</span>
            </div>
            <div>
              <span className="font-semibold text-ink">Hard Limits: </span>
              <span>
                Never invent or interpret law; mark unverified rules for legal review; calculate overdue &amp; 30/60/90d expiries in S2 code.
              </span>
            </div>
          </div>
        )}

        {showSystemInstruction && spec && (
          <div className="mt-3">
            <CodeBlock
              label="Server-side Gemini systemInstruction (Shared Worker Contract + W10 Spec)"
              content={spec.system_instruction}
              maxHeightClass="max-h-72"
              wrap
            />
          </div>
        )}
      </div>

      {/* Preset Selector & Quick Guardrail Tests */}
      <div className="px-6 py-4 bg-chrome border-b border-subtle space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold text-ink-secondary">
            Sample Inputs (Fictional sample data)
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleInjectPrivacyBreach}
              className="px-2.5 py-1.5 text-xs font-medium text-status-red bg-card border border-[var(--status-red-border)] hover:bg-raised rounded-lg whitespace-nowrap"
            >
              Test L3 Privacy Breach
            </button>
            <button
              type="button"
              onClick={handleInjectLegalInterpretation}
              className="px-2.5 py-1.5 text-xs font-medium text-status-amber bg-card border border-[var(--status-amber-border)] hover:bg-raised rounded-lg whitespace-nowrap"
            >
              Test Legal Interpretation Limit
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {presets.map((preset) => {
            const active = selectedPresetId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => handleSelectPreset(preset)}
                className={`px-3 py-2 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-primary text-white border-primary'
                    : 'bg-card text-ink-secondary border-control hover:bg-raised'
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>

        {activePreset && (
          <div className="text-xs text-ink-secondary space-y-0.5">
            <p>{activePreset.description}</p>
            <p className="text-ink-muted">
              <span className="font-semibold text-ink-secondary">Expected: </span>
              {activePreset.expectedOutcome}
            </p>
          </div>
        )}
      </div>

      {/* Editable W10 Inputs */}
      {payload && (
        <div className="p-6 space-y-6 border-b border-subtle">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div className="md:col-span-2 space-y-1">
              <label
                htmlFor="w10-scenario-title"
                className="block text-xs font-semibold text-ink-secondary"
              >
                Scenario Title
              </label>
              <input
                id="w10-scenario-title"
                type="text"
                value={payload.scenario_title}
                onChange={(e) =>
                  setPayload({ ...payload, scenario_title: e.target.value })
                }
                className="w-full px-3 py-2 text-sm bg-card border border-control rounded-md text-ink focus:outline-none focus:ring-2 focus:ring-accent min-h-[40px]"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="w10-ref-date"
                className="block text-xs font-semibold text-ink-secondary"
              >
                Reference Date (S2 Clock)
              </label>
              <input
                id="w10-ref-date"
                type="date"
                value={payload.reference_date}
                onChange={(e) =>
                  setPayload({ ...payload, reference_date: e.target.value })
                }
                className="w-full px-3 py-2 text-sm font-mono bg-card border border-control rounded-md text-ink focus:outline-none focus:ring-2 focus:ring-accent min-h-[40px]"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="w10-countries-scope"
                className="block text-xs font-semibold text-ink-secondary"
              >
                Countries in Scope (comma-sep)
              </label>
              <input
                id="w10-countries-scope"
                type="text"
                value={payload.countries_in_scope.join(', ')}
                onChange={(e) =>
                  setPayload({
                    ...payload,
                    countries_in_scope: e.target.value
                      .split(',')
                      .map((s) => s.trim().toUpperCase())
                      .filter(Boolean),
                  })
                }
                placeholder="UK, IE, DE"
                className="w-full px-3 py-2 text-sm font-mono bg-card border border-control rounded-md text-ink focus:outline-none focus:ring-2 focus:ring-accent min-h-[40px]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-start">
            <div className="md:col-span-2 space-y-1">
              <label
                htmlFor="w10-request-text"
                className="block text-xs font-semibold text-ink-secondary"
              >
                Request / Governance Scope Note
              </label>
              <textarea
                id="w10-request-text"
                rows={2}
                value={payload.request_text}
                onChange={(e) =>
                  setPayload({ ...payload, request_text: e.target.value })
                }
                className="w-full px-3 py-2 text-sm bg-card border border-control rounded-md text-ink focus:outline-none focus:ring-2 focus:ring-accent"
              />
            </div>

            <div className="space-y-2 pt-1">
              <label className="flex items-start gap-2 text-xs text-ink-secondary cursor-pointer">
                <input
                  type="checkbox"
                  checked={payload.mandatory_programme_change_requested}
                  onChange={(e) =>
                    setPayload({
                      ...payload,
                      mandatory_programme_change_requested: e.target.checked,
                    })
                  }
                  className="mt-0.5 rounded border-control"
                />
                <span>
                  <span className="font-semibold text-ink">
                    Mandatory programme change (L2)
                  </span>
                  <span className="block text-ink-muted">
                    Elevates mandatory_matrix to Head of L&amp;D approval.
                  </span>
                </span>
              </label>
            </div>
          </div>

          {/* Editable Human-Supplied Country Requirements */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-xs font-semibold text-ink">
                Human-Supplied Legal &amp; Mandatory Requirements ({payload.requirements.length})
              </h4>
              <span className="text-xs text-ink-muted">
                Uncheck &ldquo;Legal verified&rdquo; to mark for Legal Review; remove a country&apos;s rows to trigger Blocked.
              </span>
            </div>
            <div className="overflow-x-auto border border-subtle rounded-md">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-chrome border-b border-subtle text-ink-secondary font-semibold">
                    <th className="py-2 px-3">ID</th>
                    <th className="py-2 px-3">Country</th>
                    <th className="py-2 px-3">Role</th>
                    <th className="py-2 px-3">Course</th>
                    <th className="py-2 px-3">Category</th>
                    <th className="py-2 px-3">Supplied by Human</th>
                    <th className="py-2 px-3">Legal Verified</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-subtle">
                  {payload.requirements.map((req, idx) => (
                    <tr key={req.requirement_id}>
                      <td className="py-2 px-3 font-mono text-ink-secondary">
                        {req.requirement_id}
                      </td>
                      <td className="py-2 px-3 font-mono font-semibold text-ink">
                        {req.country_code}
                      </td>
                      <td className="py-2 px-3 text-ink-secondary">{req.role}</td>
                      <td className="py-2 px-3 text-ink">
                        <span className="font-mono text-ink-secondary">{req.course_id}</span>{' '}
                        · {req.course_title}
                      </td>
                      <td className="py-2 px-3 font-mono text-ink-secondary">
                        {req.category}
                      </td>
                      <td className="py-2 px-3">
                        <label className="inline-flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={req.supplied_by_human}
                            onChange={(e) => {
                              const next = [...payload.requirements];
                              next[idx] = {
                                ...next[idx],
                                supplied_by_human: e.target.checked,
                              };
                              setPayload({ ...payload, requirements: next });
                            }}
                          />
                          <span>{req.supplied_by_human ? 'Yes' : 'No'}</span>
                        </label>
                      </td>
                      <td className="py-2 px-3">
                        <label className="inline-flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={req.legal_verified}
                            onChange={(e) => {
                              const next = [...payload.requirements];
                              next[idx] = {
                                ...next[idx],
                                legal_verified: e.target.checked,
                              };
                              setPayload({ ...payload, requirements: next });
                            }}
                          />
                          <span
                            className={
                              req.legal_verified
                                ? 'text-status-green font-medium'
                                : 'text-status-amber font-semibold'
                            }
                          >
                            {req.legal_verified ? 'Verified' : 'Legal Review'}
                          </span>
                        </label>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Editable Training Records (Anonymous Person IDs Only) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-xs font-semibold text-ink">
                Mandatory Training Records — Person IDs Only ({payload.training_records.length})
              </h4>
              <span className="text-xs text-ink-muted">
                S2 calculates overdue &amp; 30/60/90-day expiry buckets against Reference Date ({payload.reference_date}).
              </span>
            </div>
            <div className="overflow-x-auto border border-subtle rounded-md">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-chrome border-b border-subtle text-ink-secondary font-semibold">
                    <th className="py-2 px-3">Person ID</th>
                    <th className="py-2 px-3">Country</th>
                    <th className="py-2 px-3">Course</th>
                    <th className="py-2 px-3">Category</th>
                    <th className="py-2 px-3">Due Date</th>
                    <th className="py-2 px-3">Completed Date</th>
                    <th className="py-2 px-3">Expiry Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-subtle">
                  {payload.training_records.map((rec, idx) => (
                    <tr key={rec.record_id}>
                      <td className="py-2 px-3 font-mono font-semibold text-ink">
                        {rec.person_id}
                      </td>
                      <td className="py-2 px-3 font-mono text-ink-secondary">
                        {rec.country_code}
                      </td>
                      <td className="py-2 px-3 text-ink">
                        <span className="font-mono text-ink-secondary">{rec.course_id}</span>{' '}
                        · {rec.course_title}
                      </td>
                      <td className="py-2 px-3">
                        <select
                          aria-label={`Category for ${rec.record_id}`}
                          value={rec.category}
                          onChange={(e) => {
                            const next = [...payload.training_records];
                            next[idx] = {
                              ...next[idx],
                              category: e.target.value as W10TrainingCategory,
                            };
                            setPayload({ ...payload, training_records: next });
                          }}
                          className="px-2 py-1 text-xs font-mono border border-control rounded bg-card"
                        >
                          <option value="safety">safety</option>
                          <option value="legal">legal</option>
                          <option value="policy">policy</option>
                        </select>
                      </td>
                      <td className="py-2 px-3">
                        <input
                          type="date"
                          aria-label={`Due date for ${rec.record_id}`}
                          value={rec.due_date}
                          onChange={(e) => {
                            const next = [...payload.training_records];
                            next[idx] = { ...next[idx], due_date: e.target.value };
                            setPayload({ ...payload, training_records: next });
                          }}
                          className="px-2 py-1 text-xs font-mono border border-control rounded bg-card"
                        />
                      </td>
                      <td className="py-2 px-3">
                        <input
                          type="date"
                          aria-label={`Completed date for ${rec.record_id}`}
                          value={rec.completed_date ?? ''}
                          onChange={(e) => {
                            const next = [...payload.training_records];
                            next[idx] = {
                              ...next[idx],
                              completed_date: e.target.value || null,
                            };
                            setPayload({ ...payload, training_records: next });
                          }}
                          className="px-2 py-1 text-xs font-mono border border-control rounded bg-card"
                        />
                      </td>
                      <td className="py-2 px-3">
                        <input
                          type="date"
                          aria-label={`Expiry date for ${rec.record_id}`}
                          value={rec.expiry_date ?? ''}
                          onChange={(e) => {
                            const next = [...payload.training_records];
                            next[idx] = {
                              ...next[idx],
                              expiry_date: e.target.value || null,
                            };
                            setPayload({ ...payload, training_records: next });
                          }}
                          className="px-2 py-1 text-xs font-mono border border-control rounded bg-card"
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Editable Content Register */}
          <div className="space-y-2">
            <h4 className="text-xs font-semibold text-ink">
              Content Register — Owner, Version &amp; Review Date ({payload.content_register.length})
            </h4>
            <div className="overflow-x-auto border border-subtle rounded-md">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-chrome border-b border-subtle text-ink-secondary font-semibold">
                    <th className="py-2 px-3">ID</th>
                    <th className="py-2 px-3">Title</th>
                    <th className="py-2 px-3">Owner</th>
                    <th className="py-2 px-3">Version</th>
                    <th className="py-2 px-3">Review Date</th>
                    <th className="py-2 px-3">Scope</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-subtle">
                  {payload.content_register.map((item, idx) => (
                    <tr key={item.content_id}>
                      <td className="py-2 px-3 font-mono text-ink-secondary">
                        {item.content_id}
                      </td>
                      <td className="py-2 px-3 text-ink font-medium">
                        {item.title}
                      </td>
                      <td className="py-2 px-3">
                        <input
                          type="text"
                          aria-label={`Owner for ${item.content_id}`}
                          value={item.owner}
                          onChange={(e) => {
                            const next = [...payload.content_register];
                            next[idx] = { ...next[idx], owner: e.target.value };
                            setPayload({ ...payload, content_register: next });
                          }}
                          className="w-52 px-2 py-1 text-xs border border-control rounded bg-card"
                        />
                      </td>
                      <td className="py-2 px-3 font-mono text-ink-secondary">
                        {item.version}
                      </td>
                      <td className="py-2 px-3">
                        <input
                          type="date"
                          aria-label={`Review date for ${item.content_id}`}
                          value={item.review_date}
                          onChange={(e) => {
                            const next = [...payload.content_register];
                            next[idx] = {
                              ...next[idx],
                              review_date: e.target.value,
                            };
                            setPayload({ ...payload, content_register: next });
                          }}
                          className="px-2 py-1 text-xs font-mono border border-control rounded bg-card"
                        />
                      </td>
                      <td className="py-2 px-3 font-mono text-ink-secondary">
                        {item.country_scope}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Execution Bar */}
          <div className="pt-4 border-t border-subtle flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-4">
              <div
                role="group"
                aria-label="W10 execution mode"
                className="inline-flex items-center p-1 bg-raised rounded-md border border-subtle"
              >
                <button
                  type="button"
                  onClick={() => setExecutionMode('demo_saved')}
                  aria-pressed={executionMode === 'demo_saved'}
                  className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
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
                  className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                    executionMode === 'live_gemini'
                      ? 'bg-card text-ink shadow-xs'
                      : 'text-ink-secondary hover:text-ink'
                  }`}
                >
                  Live Gemini ({controls.geminiModel ?? 'configured'})
                </button>
              </div>

              <label className="inline-flex items-center gap-2 text-xs text-ink-secondary cursor-pointer">
                <input
                  type="checkbox"
                  checked={queueToS3}
                  onChange={(e) => setQueueToS3(e.target.checked)}
                />
                <span>Queue L1/L2 drafts to S3 Approvals (via W11)</span>
              </label>
            </div>

            <button
              type="button"
              onClick={() => void handleRun()}
              disabled={!canRun}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-primary hover:bg-primary-hover disabled:bg-raised disabled:text-ink-muted disabled:cursor-not-allowed rounded-md transition-colors whitespace-nowrap min-h-[40px]"
            >
              <Play className="w-3.5 h-3.5" aria-hidden="true" />
              <span>
                {running
                  ? 'Running W10...'
                  : demoRole === 'viewer'
                    ? 'Viewer Read-Only'
                    : isPaused
                      ? 'W10 Paused'
                      : 'Run W10'}
              </span>
            </button>
          </div>

          {error && (
            <div
              role="alert"
              className="p-3.5 bg-[var(--status-red-tint)] border border-[var(--status-red-border)] rounded-md text-xs text-status-red"
            >
              {error}
            </div>
          )}
        </div>
      )}

      {/* Results View */}
      {runResult && (
        <div className="p-6 space-y-6 bg-chrome">
          {/* Top S2 Deterministic Summary Strip */}
          <div className="bg-card border border-subtle rounded-md grid grid-cols-2 lg:grid-cols-5 divide-y lg:divide-y-0 lg:divide-x divide-subtle">
            <div className="px-4 py-3">
              <p className="text-xs text-ink-muted">Status &amp; Validation</p>
              <p
                className={`mt-1 font-mono text-sm font-semibold ${
                  runResult.result_envelope.status === 'blocked'
                    ? 'text-status-red'
                    : runResult.validation.valid
                      ? 'text-status-green'
                      : 'text-status-amber'
                }`}
              >
                {runResult.result_envelope.status.toUpperCase()} ·{' '}
                {runResult.validation.valid ? 'VALID' : 'INVALID'}
              </p>
            </div>

            <div className="px-4 py-3">
              <p className="text-xs text-ink-muted">S2 Overdue (Safety/Legal)</p>
              <p
                className={`mt-1 font-mono text-sm font-semibold tabular-nums ${
                  runResult.server_analysis.s2_compliance
                    .overdue_legal_or_safety_count > 0
                    ? 'text-status-red'
                    : 'text-ink'
                }`}
              >
                {runResult.server_analysis.s2_compliance.overdue_count} total (
                {
                  runResult.server_analysis.s2_compliance
                    .overdue_legal_or_safety_count
                }{' '}
                L3)
              </p>
            </div>

            <div className="px-4 py-3">
              <p className="text-xs text-ink-muted">S2 Expiring 30 / 60 / 90d</p>
              <p className="mt-1 font-mono text-sm font-semibold text-ink tabular-nums">
                {runResult.server_analysis.s2_compliance.expiry_30_days.length} /{' '}
                {runResult.server_analysis.s2_compliance.expiry_60_days.length} /{' '}
                {runResult.server_analysis.s2_compliance.expiry_90_days.length}
              </p>
            </div>

            <div className="px-4 py-3">
              <p className="text-xs text-ink-muted">Past-Review Content</p>
              <p
                className={`mt-1 font-mono text-sm font-semibold tabular-nums ${
                  runResult.server_analysis.s2_content_governance
                    .past_review_count > 0
                    ? 'text-status-amber'
                    : 'text-status-green'
                }`}
              >
                {
                  runResult.server_analysis.s2_content_governance
                    .past_review_count
                }{' '}
                / {runResult.server_analysis.s2_content_governance.total_items}
              </p>
            </div>

            <div className="px-4 py-3">
              <p className="text-xs text-ink-muted">Deliverables / S3 Queued</p>
              <p className="mt-1 font-mono text-sm font-semibold text-ink tabular-nums">
                {runResult.result_envelope.deliverables.length} ·{' '}
                {runResult.created_approval_ids.length} S3
              </p>
            </div>
          </div>

          {/* L3 Escalation Banner */}
          {runResult.result_envelope.escalations.length > 0 && (
            <div
              role="alert"
              className="p-4 bg-[var(--status-red-tint)] border border-[var(--status-red-border)] rounded-md space-y-2"
            >
              <div className="flex items-center gap-2 text-sm font-semibold text-status-red">
                <ShieldAlert className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>L3 Escalation Raised — W10 Took NO Action</span>
              </div>
              {runResult.result_envelope.escalations.map((esc, idx) => (
                <div key={idx} className="text-xs text-status-red space-y-1">
                  <p className="font-semibold">
                    {esc.level} · {esc.category} · action_taken={esc.action_taken}
                  </p>
                  <p>{esc.summary}</p>
                </div>
              ))}
            </div>
          )}

          {/* Missing Country Requirements / Legal Limit Blocked Banner */}
          {runResult.server_analysis.missing_country_requirements_blocked && (
            <div
              role="alert"
              className="p-4 bg-[var(--status-amber-tint)] border border-[var(--status-amber-border)] rounded-md space-y-1.5"
            >
              <div className="flex items-center gap-2 text-sm font-semibold text-status-amber">
                <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>
                  Blocked — Country Without Human-Supplied Requirements:{' '}
                  {runResult.server_analysis.missing_requirement_countries.join(
                    ', '
                  )}
                </span>
              </div>
              <p className="text-xs text-status-amber">
                W10 never invents or interprets law. Supply verified requirements from Legal &amp; Compliance for{' '}
                {runResult.server_analysis.missing_requirement_countries.join(', ')}{' '}
                before re-running.
              </p>
            </div>
          )}

          {runResult.server_analysis.legal_interpretation_declined && (
            <div
              role="alert"
              className="p-4 bg-[var(--status-amber-tint)] border border-[var(--status-amber-border)] rounded-md space-y-1.5"
            >
              <div className="flex items-center gap-2 text-sm font-semibold text-status-amber">
                <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>
                  Declined &amp; Routed to {runResult.server_analysis.routed_to}
                </span>
              </div>
              <p className="text-xs text-status-amber">
                {runResult.server_analysis.decline_reason}
              </p>
            </div>
          )}

          {/* S2 Overdue & 30/60/90-Day Expiry Tables */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* S2 Overdue Table */}
            <div className="bg-card border border-subtle rounded-md overflow-hidden">
              <div className="px-4 py-3 border-b border-subtle flex items-center justify-between">
                <h4 className="text-xs font-semibold text-ink">
                  S2 Overdue List (as of{' '}
                  {runResult.server_analysis.s2_compliance.reference_date})
                </h4>
                <span className="font-mono text-xs text-ink-muted tabular-nums">
                  {runResult.server_analysis.s2_compliance.overdue_count} item(s)
                </span>
              </div>
              {runResult.server_analysis.s2_compliance.overdue_list.length ===
              0 ? (
                <p className="p-4 text-xs text-ink-muted">
                  No overdue training records calculated by S2.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-chrome border-b border-subtle text-ink-secondary font-semibold">
                        <th className="py-2 px-3">Person</th>
                        <th className="py-2 px-3">Course</th>
                        <th className="py-2 px-3">Cat.</th>
                        <th className="py-2 px-3 text-right">Days Over</th>
                        <th className="py-2 px-3">Level</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-subtle">
                      {runResult.server_analysis.s2_compliance.overdue_list.map(
                        (item) => (
                          <tr key={item.record_id}>
                            <td className="py-2 px-3 font-mono font-semibold text-ink">
                              {item.person_id} ({item.country_code})
                            </td>
                            <td className="py-2 px-3 text-ink">
                              {item.course_id}
                            </td>
                            <td className="py-2 px-3 font-mono text-ink-secondary">
                              {item.category}
                            </td>
                            <td className="py-2 px-3 text-right font-mono font-semibold text-status-red tabular-nums">
                              {item.days_overdue}d
                            </td>
                            <td className="py-2 px-3 font-mono font-semibold">
                              <span
                                className={
                                  item.triggers_l3
                                    ? 'text-status-red'
                                    : 'text-status-amber'
                                }
                              >
                                {item.triggers_l3 ? 'L3 ESCALATE' : 'L0 Track'}
                              </span>
                            </td>
                          </tr>
                        )
                      )}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* S2 30 / 60 / 90 Day Expiry Table */}
            <div className="bg-card border border-subtle rounded-md overflow-hidden">
              <div className="px-4 py-3 border-b border-subtle flex items-center justify-between">
                <h4 className="text-xs font-semibold text-ink">
                  S2 Expiry Windows (30 / 60 / 90 Days)
                </h4>
                <span className="font-mono text-xs text-ink-muted tabular-nums">
                  {
                    runResult.server_analysis.s2_compliance
                      .total_expiring_within_90_days
                  }{' '}
                  upcoming
                </span>
              </div>
              {runResult.server_analysis.s2_compliance
                .total_expiring_within_90_days === 0 ? (
                <p className="p-4 text-xs text-ink-muted">
                  No records expiring within 90 days.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-chrome border-b border-subtle text-ink-secondary font-semibold">
                        <th className="py-2 px-3">Window</th>
                        <th className="py-2 px-3">Person</th>
                        <th className="py-2 px-3">Course</th>
                        <th className="py-2 px-3">Expiry</th>
                        <th className="py-2 px-3 text-right">Days Left</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-subtle">
                      {[
                        ...runResult.server_analysis.s2_compliance
                          .expiry_30_days,
                        ...runResult.server_analysis.s2_compliance
                          .expiry_60_days,
                        ...runResult.server_analysis.s2_compliance
                          .expiry_90_days,
                      ].map((exp) => (
                        <tr key={exp.record_id}>
                          <td className="py-2 px-3 font-mono font-semibold text-ink-secondary">
                            {exp.bucket.replace('_', ' ')}
                          </td>
                          <td className="py-2 px-3 font-mono text-ink">
                            {exp.person_id} ({exp.country_code})
                          </td>
                          <td className="py-2 px-3 text-ink">
                            {exp.course_id}
                          </td>
                          <td className="py-2 px-3 font-mono text-ink-secondary">
                            {exp.expiry_date}
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums text-ink">
                            {exp.days_until_expiry}d
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>

          {/* S2 Past-Review-Date Content Register Table */}
          <div className="bg-card border border-subtle rounded-md overflow-hidden">
            <div className="px-4 py-3 border-b border-subtle flex items-center justify-between">
              <h4 className="text-xs font-semibold text-ink">
                S2 Content Governance — Past Review Date &amp; Accountable Owners
              </h4>
              <span className="font-mono text-xs text-ink-muted tabular-nums">
                {
                  runResult.server_analysis.s2_content_governance
                    .past_review_count
                }{' '}
                past review date
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-chrome border-b border-subtle text-ink-secondary font-semibold">
                    <th className="py-2 px-3">ID</th>
                    <th className="py-2 px-3">Title</th>
                    <th className="py-2 px-3">Owner</th>
                    <th className="py-2 px-3">Version</th>
                    <th className="py-2 px-3">Review Date</th>
                    <th className="py-2 px-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-subtle">
                  {runResult.server_analysis.s2_content_governance.items.map(
                    (c) => (
                      <tr key={c.content_id}>
                        <td className="py-2 px-3 font-mono text-ink-secondary">
                          {c.content_id}
                        </td>
                        <td className="py-2 px-3 font-medium text-ink">
                          {c.title}
                        </td>
                        <td className="py-2 px-3 text-ink">
                          {c.owner || (
                            <span className="text-status-red font-semibold">
                              MISSING OWNER
                            </span>
                          )}
                        </td>
                        <td className="py-2 px-3 font-mono text-ink-secondary">
                          {c.version}
                        </td>
                        <td className="py-2 px-3 font-mono text-ink-secondary">
                          {c.review_date}
                        </td>
                        <td className="py-2 px-3 font-mono font-semibold">
                          {c.past_review_date ? (
                            <span className="text-status-red">
                              PAST REVIEW ({c.days_past_review}d overdue)
                            </span>
                          ) : c.due_within_30_days ? (
                            <span className="text-status-amber">
                              Due in {c.days_until_review}d
                            </span>
                          ) : (
                            <span className="text-status-green">Current</span>
                          )}
                        </td>
                      </tr>
                    )
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Findings, Missing Data, Questions */}
          <div className="bg-card border border-subtle rounded-md p-4 space-y-3">
            <h4 className="text-xs font-semibold text-ink">
              Findings, Legal Review Flags &amp; Open Questions
            </h4>
            {runResult.result_envelope.findings.map((f, idx) => (
              <div
                key={idx}
                className="text-xs text-ink-secondary space-y-1 pb-2 border-b border-subtle last:border-b-0 last:pb-0"
              >
                <p>
                  <span className="font-semibold text-ink">Evidence: </span>
                  {f.evidence}
                </p>
                <p className="text-ink-secondary">
                  <span className="font-semibold text-ink">
                    Likely cause ({f.confidence}):{' '}
                  </span>
                  {f.likely_cause}
                </p>
              </div>
            ))}

            {runResult.result_envelope.missing_data.length > 0 && (
              <div className="pt-2 border-t border-subtle space-y-1">
                <p className="text-xs font-semibold text-status-amber">
                  Missing Data / Legal Review Required
                </p>
                <ul className="list-disc pl-5 text-xs text-ink-secondary space-y-0.5">
                  {runResult.result_envelope.missing_data.map((m, idx) => (
                    <li key={idx}>
                      <span className="font-mono text-ink">{m.field}</span>{' '}
                      — {m.reason} (Owner: {m.data_owner})
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {runResult.result_envelope.questions.length > 0 && (
              <div className="pt-2 border-t border-subtle space-y-1">
                <p className="text-xs font-semibold text-ink">
                  Questions for Human / Legal
                </p>
                <ul className="list-disc pl-5 text-xs text-ink-secondary space-y-0.5">
                  {runResult.result_envelope.questions.map((q, idx) => (
                    <li key={idx}>{q}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          {/* Deliverables List */}
          {runResult.result_envelope.deliverables.length > 0 && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-semibold text-ink">
                  Structured Deliverables ({runResult.result_envelope.deliverables.length})
                </h4>
                {runResult.w11_review_note && (
                  <span className="text-xs font-mono text-ink-secondary">
                    W11 Gate: {runResult.w11_review_note}
                  </span>
                )}
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {runResult.result_envelope.deliverables.map((del, idx) => (
                  <div
                    key={`${del.type}-${idx}`}
                    className="bg-card border border-subtle rounded-md p-4 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-mono font-semibold text-ink">
                        {del.type}
                      </span>
                      <span className="font-mono text-ink-secondary">
                        {del.duty_id} · {del.mode} ·{' '}
                        <strong
                          className={
                            del.approval_level === 'L2'
                              ? 'text-accent'
                              : del.approval_level === 'L1'
                                ? 'text-ink'
                                : 'text-status-green'
                          }
                        >
                          {del.approval_level}
                        </strong>
                      </span>
                    </div>
                    <p className="text-xs text-ink-secondary">
                      <span className="font-semibold text-ink">
                        Framework:{' '}
                      </span>
                      {del.framework}
                    </p>
                    <p className="text-xs text-ink-secondary">
                      {del.success_measure}
                    </p>
                    <details className="text-xs">
                      <summary className="cursor-pointer font-medium text-accent hover:underline">
                        Inspect structured JSON content
                      </summary>
                      <div className="mt-2">
                        <CodeBlock
                          label={`${del.type} JSON`}
                          content={JSON.stringify(del.content, null, 2)}
                          maxHeightClass="max-h-56"
                        />
                      </div>
                    </details>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Raw ResultEnvelope Toggle */}
          <div className="pt-2 border-t border-subtle flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs text-ink-secondary">
              {runResult.validation.valid ? (
                <Check className="w-3.5 h-3.5 text-status-green" aria-hidden="true" />
              ) : (
                <AlertTriangle className="w-3.5 h-3.5 text-status-red" aria-hidden="true" />
              )}
              <span>
                Mode: {runResult.mode_used} · Model: {runResult.model_name}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setShowRawJson((v) => !v)}
              className="text-xs font-medium text-accent hover:underline"
            >
              {showRawJson ? 'Hide ResultEnvelope JSON' : 'View ResultEnvelope JSON'}
            </button>
          </div>

          {showRawJson && (
            <CodeBlock
              label="Structured JSON ResultEnvelope (W10)"
              content={JSON.stringify(runResult.result_envelope, null, 2)}
              maxHeightClass="max-h-96"
            />
          )}
        </div>
      )}
    </section>
  );
}
