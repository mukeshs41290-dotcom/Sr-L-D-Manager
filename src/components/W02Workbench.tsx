import React, { useCallback, useEffect, useState } from 'react';
import { CodeBlock, SkillLevelCell, StatusBadge } from './ThemePrimitives.tsx';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  Code2,
  HelpCircle,
  Play,
  Plus,
  Route,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import type {
  DemoRoleId,
  W02CauseAssessment,
  W02CauseFactor,
  W02EvidenceSourceType,
  W02InputPayload,
  W02RunResponse,
  W02SamplePreset,
  W02SpecSummary,
} from '../../shared/types.ts';
import {
  fetchW02Spec,
  type RuntimeControlsState,
  runWorkerW02Api,
} from '../lib/api.ts';

interface W02WorkbenchProps {
  demoRole: DemoRoleId;
  controls: RuntimeControlsState;
}

const CAUSE_FACTOR_LABELS: Record<W02CauseFactor, string> = {
  knowledge: 'Knowledge (Training)',
  skill: 'Skill (Training)',
  motivation: 'Motivation (Non-training)',
  tools: 'Tools / Equipment (Non-training)',
  process: 'Process / SOP (Non-training)',
  environment: 'Environment (Non-training)',
  manager_support: 'Manager Support (Non-training)',
};

const EVIDENCE_SOURCE_TYPES: W02EvidenceSourceType[] = [
  'observation',
  'interview',
  'survey',
  'assessment',
  'audit',
  'complaint',
  'kpi_data',
  'job_description',
];

export function W02Workbench({ demoRole, controls }: W02WorkbenchProps) {
  const [spec, setSpec] = useState<W02SpecSummary | null>(null);
  const [presets, setPresets] = useState<W02SamplePreset[]>([]);
  const [selectedPresetId, setSelectedPresetId] = useState<string>('');
  const [input, setInput] = useState<W02InputPayload | null>(null);
  const [executionMode, setExecutionMode] = useState<'demo_saved' | 'live_gemini'>(
    controls.demoMode ? 'demo_saved' : 'live_gemini'
  );
  const [queueToS3, setQueueToS3] = useState(false);

  const [loadingSpec, setLoadingSpec] = useState(true);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [runResult, setRunResult] = useState<W02RunResponse | null>(null);
  const [showSystemPrompt, setShowSystemPrompt] = useState(false);
  const [showRawJson, setShowRawJson] = useState(false);

  const loadSpec = useCallback(async () => {
    setLoadingSpec(true);
    setError(null);
    try {
      const res = await fetchW02Spec();
      setSpec(res.spec);
      setPresets(res.presets);
      setExecutionMode(res.controls.demoMode ? 'demo_saved' : 'live_gemini');
      if (res.presets.length > 0) {
        setSelectedPresetId(res.presets[0].id);
        setInput(structuredClone(res.presets[0].payload));
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to load Worker W02 spec.'
      );
    } finally {
      setLoadingSpec(false);
    }
  }, []);

  useEffect(() => {
    void loadSpec();
  }, [loadSpec]);

  const selectPreset = (preset: W02SamplePreset) => {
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
      const res = await runWorkerW02Api(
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
        err instanceof Error ? err.message : 'Worker W02 execution failed.'
      );
    } finally {
      setRunning(false);
    }
  };

  const addEvidenceItem = () => {
    if (!input) return;
    const nextIdx = input.evidence_items.length + 1;
    setInput({
      ...input,
      evidence_items: [
        ...input.evidence_items,
        {
          evidence_id: `EV-${String(nextIdx).padStart(2, '0')}`,
          source_type: 'observation',
          source_label: 'Store floor observation (Site S01)',
          date: '2026-06-12',
          summary: '',
        },
      ],
    });
  };

  const removeEvidenceItem = (idx: number) => {
    if (!input) return;
    setInput({
      ...input,
      evidence_items: input.evidence_items.filter((_, i) => i !== idx),
    });
  };

  const updateCauseCheck = (
    idx: number,
    patch: Partial<W02CauseAssessment>
  ) => {
    if (!input) return;
    const next = [...input.cause_checks];
    next[idx] = { ...next[idx], ...patch };
    setInput({ ...input, cause_checks: next });
  };

  const isPaused = controls.systemPaused || Boolean(controls.pausedWorkers.W02);
  const selectedPreset = presets.find((p) => p.id === selectedPresetId);

  if (loadingSpec) {
    return (
      <section className="ds-card p-6">
        <p className="text-sm text-ink-muted">
          Loading Worker W02 specification...
        </p>
      </section>
    );
  }

  return (
    <section
      id="worker-w02-workbench"
      className="bg-card border border-subtle rounded-md overflow-hidden"
    >
      {/* Header */}
      <div className="px-6 py-5 border-b border-subtle flex flex-col lg:flex-row lg:items-start justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
            <span className="font-mono font-semibold text-accent">W02</span>
            <span aria-hidden="true">·</span>
            <span>Step 5 Live Specialist Worker</span>
            <span aria-hidden="true">·</span>
            <span>Fictional sample data</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono">
              Model: {controls.geminiModel ?? 'gemini-4-hydrogen'}
            </span>
          </div>
          <h2 className="text-lg font-bold tracking-tight text-ink">
            W02 · Needs analysis and competencies
          </h2>
          <p className="text-sm text-ink-secondary max-w-3xl">
            {spec?.mission} Duties:{' '}
            <span className="font-mono text-xs">{spec?.duties.join(', ')}</span>
            . Level: <span className="font-mono text-xs">{spec?.level}</span>.{' '}
            {spec?.limits}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowSystemPrompt((v) => !v)}
          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-ink-secondary bg-chrome hover:bg-raised border border-subtle rounded-md whitespace-nowrap self-start"
        >
          <Code2 className="w-3.5 h-3.5" aria-hidden="true" />
          <span>
            {showSystemPrompt ? 'Hide System Instruction' : 'View Contract + Spec'}
          </span>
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
            <p className="mt-0.5 text-ink-secondary">
              {spec.frameworks.join(' · ')}
            </p>
          </div>
          <div>
            <p className="font-semibold text-ink-secondary">
              Approval Level &amp; Hard Limit
            </p>
            <p className="mt-0.5 text-ink-secondary">
              Level {spec.level} (L&amp;D Manager). {spec.limits}
            </p>
          </div>
          <div>
            <p className="font-semibold text-ink-secondary">Deliverables</p>
            <p className="mt-0.5 text-ink-secondary">
              {spec.deliverables.join(' · ')}
            </p>
          </div>
        </div>
      )}

      {showSystemPrompt && spec && (
        <div className="px-6 py-4 bg-chrome border-b border-subtle">
          <CodeBlock
            label="System Instruction sent server-side (Shared Worker Contract + W02 Spec)"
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
              Select a verification scenario or edit fields directly below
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
              <span className="font-semibold text-ink">
                Expected check:{' '}
              </span>
              {selectedPreset.expectedOutcome}
            </p>
          )}
        </div>

        {/* Editable Inputs */}
        {input && (
          <div className="space-y-5 border-t border-subtle pt-5">
            {/* Problem, Sponsor, Audience */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              <div className="lg:col-span-2 space-y-1">
                <label
                  htmlFor="w02-business-problem"
                  className="block text-xs font-semibold text-ink-secondary"
                >
                  Business Problem
                </label>
                <textarea
                  id="w02-business-problem"
                  rows={2}
                  value={input.business_problem}
                  onChange={(e) =>
                    setInput({ ...input, business_problem: e.target.value })
                  }
                  className="w-full px-3 py-2 text-sm bg-card border border-control rounded-md text-ink"
                />
              </div>
              <div className="space-y-3">
                <div className="space-y-1">
                  <label
                    htmlFor="w02-sponsor"
                    className="block text-xs font-semibold text-ink-secondary"
                  >
                    Sponsor
                  </label>
                  <input
                    id="w02-sponsor"
                    type="text"
                    value={input.sponsor}
                    onChange={(e) =>
                      setInput({ ...input, sponsor: e.target.value })
                    }
                    className="w-full px-3 py-2 text-sm bg-card border border-control rounded-md text-ink min-h-[38px]"
                  />
                </div>
                <div className="space-y-1">
                  <label
                    htmlFor="w02-audience-role"
                    className="block text-xs font-semibold text-ink-secondary"
                  >
                    Audience Role
                  </label>
                  <input
                    id="w02-audience-role"
                    type="text"
                    value={input.audience_role}
                    onChange={(e) =>
                      setInput({ ...input, audience_role: e.target.value })
                    }
                    className="w-full px-3 py-2 text-sm bg-card border border-control rounded-md text-ink min-h-[38px]"
                  />
                </div>
              </div>
            </div>

            {/* Step 1 KPI, Baseline, Target, Date */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="space-y-1">
                <label
                  htmlFor="w02-kpi-name"
                  className="block text-xs font-semibold text-ink-secondary"
                >
                  Business KPI
                </label>
                <input
                  id="w02-kpi-name"
                  type="text"
                  value={input.kpi_name}
                  onChange={(e) =>
                    setInput({ ...input, kpi_name: e.target.value })
                  }
                  className="w-full px-3 py-2 text-xs bg-card border border-control rounded-md text-ink min-h-[38px]"
                />
              </div>
              <div className="space-y-1">
                <label
                  htmlFor="w02-kpi-baseline"
                  className="block text-xs font-semibold text-ink-secondary"
                >
                  KPI Baseline (blank = blocked)
                </label>
                <input
                  id="w02-kpi-baseline"
                  type="text"
                  placeholder="Missing baseline blocks TNA"
                  value={input.kpi_baseline ?? ''}
                  onChange={(e) =>
                    setInput({
                      ...input,
                      kpi_baseline:
                        e.target.value.trim() === '' ? null : e.target.value,
                    })
                  }
                  className="w-full px-3 py-2 font-mono text-xs bg-card border border-control rounded-md text-ink min-h-[38px]"
                />
              </div>
              <div className="space-y-1">
                <label
                  htmlFor="w02-kpi-target"
                  className="block text-xs font-semibold text-ink-secondary"
                >
                  KPI Target
                </label>
                <input
                  id="w02-kpi-target"
                  type="text"
                  value={input.kpi_target}
                  onChange={(e) =>
                    setInput({ ...input, kpi_target: e.target.value })
                  }
                  className="w-full px-3 py-2 font-mono text-xs bg-card border border-control rounded-md text-ink min-h-[38px]"
                />
              </div>
              <div className="space-y-1">
                <label
                  htmlFor="w02-target-date"
                  className="block text-xs font-semibold text-ink-secondary"
                >
                  Target Date
                </label>
                <input
                  id="w02-target-date"
                  type="date"
                  value={input.target_date}
                  onChange={(e) =>
                    setInput({ ...input, target_date: e.target.value })
                  }
                  className="w-full px-3 py-2 font-mono text-xs bg-card border border-control rounded-md text-ink min-h-[38px]"
                />
              </div>
            </div>

            {/* Current vs Required Performance */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="space-y-1">
                <label
                  htmlFor="w02-current-perf"
                  className="block text-xs font-semibold text-ink-secondary"
                >
                  Current Performance (by role)
                </label>
                <textarea
                  id="w02-current-perf"
                  rows={2}
                  value={input.current_performance}
                  onChange={(e) =>
                    setInput({ ...input, current_performance: e.target.value })
                  }
                  className="w-full px-3 py-2 text-xs bg-card border border-control rounded-md text-ink"
                />
              </div>
              <div className="space-y-1">
                <label
                  htmlFor="w02-required-perf"
                  className="block text-xs font-semibold text-ink-secondary"
                >
                  Required Performance (by role)
                </label>
                <textarea
                  id="w02-required-perf"
                  rows={2}
                  value={input.required_performance}
                  onChange={(e) =>
                    setInput({ ...input, required_performance: e.target.value })
                  }
                  className="w-full px-3 py-2 text-xs bg-card border border-control rounded-md text-ink"
                />
              </div>
            </div>

            {/* Evidence Items */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-ink-secondary">
                  Evidence with Source &amp; Date ({input.evidence_items.length})
                  · Single interview triggers low confidence
                </p>
                <button
                  type="button"
                  onClick={addEvidenceItem}
                  className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Add Evidence</span>
                </button>
              </div>
              <div className="space-y-2">
                {input.evidence_items.map((ev, idx) => (
                  <div
                    key={`${ev.evidence_id}-${idx}`}
                    className="grid grid-cols-1 md:grid-cols-12 gap-2 items-center p-2.5 border border-subtle rounded-md bg-chrome"
                  >
                    <select
                      value={ev.source_type}
                      onChange={(e) => {
                        const next = [...input.evidence_items];
                        next[idx] = {
                          ...ev,
                          source_type: e.target.value as W02EvidenceSourceType,
                        };
                        setInput({ ...input, evidence_items: next });
                      }}
                      aria-label={`Source type for ${ev.evidence_id}`}
                      className="md:col-span-2 px-2 py-1.5 text-xs font-mono bg-card border border-subtle rounded"
                    >
                      {EVIDENCE_SOURCE_TYPES.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={ev.source_label}
                      placeholder="Source label"
                      onChange={(e) => {
                        const next = [...input.evidence_items];
                        next[idx] = { ...ev, source_label: e.target.value };
                        setInput({ ...input, evidence_items: next });
                      }}
                      className="md:col-span-3 px-2 py-1.5 text-xs bg-card border border-subtle rounded text-ink"
                    />
                    <input
                      type="date"
                      value={ev.date}
                      onChange={(e) => {
                        const next = [...input.evidence_items];
                        next[idx] = { ...ev, date: e.target.value };
                        setInput({ ...input, evidence_items: next });
                      }}
                      className="md:col-span-2 px-2 py-1.5 text-xs font-mono bg-card border border-subtle rounded text-ink"
                    />
                    <input
                      type="text"
                      value={ev.summary}
                      placeholder="Observed evidence finding"
                      onChange={(e) => {
                        const next = [...input.evidence_items];
                        next[idx] = { ...ev, summary: e.target.value };
                        setInput({ ...input, evidence_items: next });
                      }}
                      className="md:col-span-4 px-2 py-1.5 text-xs bg-card border border-subtle rounded text-ink"
                    />
                    <div className="md:col-span-1 flex justify-end">
                      <button
                        type="button"
                        onClick={() => removeEvidenceItem(idx)}
                        aria-label={`Remove ${ev.evidence_id}`}
                        className="p-1.5 text-ink-muted hover:text-status-red"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* 7-Factor Gilbert / Mager & Pipe Cause Diagnostic */}
            <div className="space-y-2">
              <p className="text-xs font-semibold text-ink-secondary">
                7-Factor Root-Cause Check (Gilbert BEM &amp; Mager-Pipe) ·
                Training recommended only for knowledge/skill gaps
              </p>
              <div className="overflow-x-auto border border-subtle rounded-md">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-chrome border-b border-subtle text-ink-secondary">
                      <th className="py-2 pl-3 pr-2 w-52">Factor</th>
                      <th className="py-2 px-2 w-36">Diagnostic Status</th>
                      <th className="py-2 px-2">Finding Detail</th>
                      <th className="py-2 pl-2 pr-3 w-48">Named Non-Training Owner</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-subtle">
                    {input.cause_checks.map((check, idx) => (
                      <tr key={check.factor}>
                        <td className="py-2 pl-3 pr-2 font-medium text-ink">
                          {CAUSE_FACTOR_LABELS[check.factor]}
                        </td>
                        <td className="py-2 px-2">
                          <select
                            value={check.status}
                            onChange={(e) =>
                              updateCauseCheck(idx, {
                                status: e.target
                                  .value as W02CauseAssessment['status'],
                              })
                            }
                            aria-label={`Cause status for ${check.factor}`}
                            className="w-full px-1.5 py-1 border border-subtle rounded font-mono text-xs bg-card"
                          >
                            <option value="gap_confirmed">gap_confirmed</option>
                            <option value="no_gap">no_gap</option>
                            <option value="needs_evidence">needs_evidence</option>
                          </select>
                        </td>
                        <td className="py-2 px-2">
                          <input
                            type="text"
                            value={check.detail}
                            onChange={(e) =>
                              updateCauseCheck(idx, { detail: e.target.value })
                            }
                            className="w-full px-2 py-1 border border-subtle rounded text-xs text-ink"
                          />
                        </td>
                        <td className="py-2 pl-2 pr-3">
                          {check.factor === 'knowledge' ||
                          check.factor === 'skill' ? (
                            <span className="font-mono text-[11px] text-ink-muted">
                              L&amp;D scope (W03)
                            </span>
                          ) : (
                            <input
                              type="text"
                              value={check.non_training_owner ?? ''}
                              placeholder="Named operational role"
                              onChange={(e) =>
                                updateCauseCheck(idx, {
                                  non_training_owner: e.target.value || null,
                                })
                              }
                              className="w-full px-2 py-1 border border-subtle rounded text-xs text-ink"
                            />
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* 1-5 Gap Scoring (S2 totals server-side) & Human-Only Skills Matrix */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {/* Gap Scoring */}
              <div className="space-y-2">
                <p className="text-xs font-semibold text-ink-secondary">
                  Gap Priority Scoring (1–5 with reasons · S2 calculates total)
                </p>
                <div className="border border-subtle rounded-md p-3.5 space-y-2.5 bg-chrome">
                  {(
                    [
                      ['impact', 'impact_reason', 'Impact (1–5)'],
                      ['urgency', 'urgency_reason', 'Urgency (1–5)'],
                      ['size', 'size_reason', 'Size (1–5)'],
                      ['people', 'people_reason', 'People (1–5)'],
                    ] as const
                  ).map(([scoreKey, reasonKey, label]) => (
                    <div
                      key={scoreKey}
                      className="grid grid-cols-12 gap-2 items-center"
                    >
                      <label className="col-span-3 text-xs font-medium text-ink-secondary">
                        {label}
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={5}
                        step={1}
                        value={input.gap_scoring[scoreKey]}
                        onChange={(e) =>
                          setInput({
                            ...input,
                            gap_scoring: {
                              ...input.gap_scoring,
                              [scoreKey]: Math.min(
                                5,
                                Math.max(1, Math.round(Number(e.target.value) || 1))
                              ),
                            },
                          })
                        }
                        aria-label={label}
                        className="col-span-2 px-2 py-1 border border-subtle rounded bg-card font-mono text-xs text-center tabular-nums"
                      />
                      <input
                        type="text"
                        value={input.gap_scoring[reasonKey]}
                        onChange={(e) =>
                          setInput({
                            ...input,
                            gap_scoring: {
                              ...input.gap_scoring,
                              [reasonKey]: e.target.value,
                            },
                          })
                        }
                        placeholder="Reason"
                        className="col-span-7 px-2 py-1 border border-subtle rounded bg-card text-xs text-ink"
                      />
                    </div>
                  ))}
                </div>
              </div>

              {/* Skills Matrix Input (Human-only assessed level) */}
              <div className="space-y-2">
                <p className="text-xs font-semibold text-ink-secondary">
                  Skills Matrix Inputs · Assessed level must be entered by a human
                </p>
                <div className="overflow-x-auto border border-subtle rounded-md">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-chrome border-b border-subtle text-ink-secondary">
                        <th className="py-2 pl-3 pr-2 w-16">Person</th>
                        <th className="py-2 px-2">Skill</th>
                        <th className="py-2 px-2 w-24">Human Level</th>
                        <th className="py-2 pl-2 pr-3 w-20 text-right">Target</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-subtle">
                      {input.skills_matrix_inputs.map((row, idx) => (
                        <tr key={`${row.person_id}-${row.skill}-${idx}`}>
                          <td className="py-2 pl-3 pr-2 font-mono font-semibold text-ink">
                            {row.person_id}
                          </td>
                          <td className="py-2 px-2 text-ink-secondary">{row.skill}</td>
                          <td className="py-2 px-2">
                            <select
                              value={
                                row.entered_by_human && row.assessed_level !== null
                                  ? String(row.assessed_level)
                                  : ''
                              }
                              onChange={(e) => {
                                const next = [...input.skills_matrix_inputs];
                                const val = e.target.value;
                                next[idx] = {
                                  ...row,
                                  assessed_level: val ? Number(val) : null,
                                  entered_by_human: Boolean(val),
                                };
                                setInput({
                                  ...input,
                                  skills_matrix_inputs: next,
                                });
                              }}
                              aria-label={`Human assessed level for ${row.person_id}`}
                              className="w-full px-1.5 py-1 border border-subtle rounded font-mono text-xs bg-card"
                            >
                              <option value="">Unassessed</option>
                              <option value="1">1 · Foundation</option>
                              <option value="2">2 · Practitioner</option>
                              <option value="3">3 · Advanced</option>
                              <option value="4">4 · Expert</option>
                            </select>
                          </td>
                          <td className="py-2 pl-2 pr-3 text-right font-mono tabular-nums text-ink-secondary">
                            L{row.target_level}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            {/* Run Bar */}
            <div className="pt-4 border-t border-subtle flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-4">
                <div
                  role="group"
                  aria-label="W02 execution mode"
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
                  <span>Queue L1 drafts via W11 to S3 Pending approval</span>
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
                      ? 'System or W02 is paused'
                      : 'Run Worker W02'
                }
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-primary hover:bg-primary-hover disabled:bg-raised disabled:text-ink-muted disabled:cursor-not-allowed rounded-md transition-colors whitespace-nowrap min-h-[42px]"
              >
                <Play className="w-4 h-4" aria-hidden="true" />
                <span>{running ? 'Running W02...' : 'Run W02'}</span>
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
                  <span className="text-ink-muted" aria-hidden="true">
                    ·
                  </span>
                  <span
                    className={`font-mono font-semibold ${
                      runResult.validation.valid
                        ? 'text-status-green'
                        : 'text-status-red'
                    }`}
                  >
                    M0 Validation:{' '}
                    {runResult.validation.valid ? 'PASSED' : 'FAILED'}
                  </span>
                  <span className="text-ink-muted" aria-hidden="true">
                    ·
                  </span>
                  <span className="font-mono text-ink-secondary">
                    {runResult.mode_used === 'live_gemini'
                      ? `Live Gemini (${runResult.model_name})`
                      : 'Demo Saved'}
                  </span>
                </div>
                <h3 className="text-base font-bold text-ink">
                  W02 Structured Result Envelope ({runResult.task_envelope.task_id})
                </h3>
              </div>

              <button
                type="button"
                onClick={() => setShowRawJson((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-ink-secondary bg-chrome hover:bg-raised border border-subtle rounded-md self-start"
              >
                <Code2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  {showRawJson ? 'Hide Raw JSON' : 'Inspect ResultEnvelope JSON'}
                </span>
              </button>
            </div>

            {runResult.created_approval_ids.length > 0 && (
              <div className="px-4 py-3 bg-[var(--status-green-tint)] border border-[var(--status-green-border)] rounded-md text-xs text-status-green flex items-center gap-2">
                <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>
                  Routed through W11 (&ldquo;{runResult.w11_review_note}&rdquo;)
                  and queued{' '}
                  <strong>{runResult.created_approval_ids.length}</strong> L1
                  draft(s) in S3 Pending approval (
                  {runResult.created_approval_ids.join(', ')}). Nothing was
                  auto-approved.
                </span>
              </div>
            )}

            {/* Diagnostic Summary Strip */}
            <div className="grid grid-cols-2 lg:grid-cols-5 divide-y lg:divide-y-0 lg:divide-x divide-subtle border border-subtle rounded-md bg-chrome">
              <div className="px-4 py-3">
                <p className="text-[11px] text-ink-muted">Solution Decision</p>
                <p
                  className={`mt-0.5 font-mono text-xs font-semibold uppercase ${
                    runResult.server_analysis.solution_type === 'non_training'
                      ? 'text-accent'
                      : runResult.server_analysis.solution_type === 'blocked'
                        ? 'text-status-red'
                        : 'text-status-green'
                  }`}
                >
                  {runResult.server_analysis.solution_type.replaceAll('_', ' ')}
                </p>
              </div>
              <div className="px-4 py-3">
                <p className="text-[11px] text-ink-muted">Training Recommended</p>
                <p className="mt-0.5 font-mono text-sm font-semibold text-ink">
                  {runResult.server_analysis.recommend_training ? 'Yes' : 'No'}
                </p>
              </div>
              <div className="px-4 py-3">
                <p className="text-[11px] text-ink-muted">Evidence Confidence</p>
                <p
                  className={`mt-0.5 font-mono text-sm font-semibold uppercase ${
                    runResult.server_analysis.enforced_confidence === 'low'
                      ? 'text-status-amber'
                      : 'text-status-green'
                  }`}
                >
                  {runResult.server_analysis.enforced_confidence} (
                  {runResult.server_analysis.evidence_count} item
                  {runResult.server_analysis.evidence_count === 1 ? '' : 's'})
                </p>
              </div>
              <div className="px-4 py-3">
                <p className="text-[11px] text-ink-muted">S2 Gap Priority</p>
                <p className="mt-0.5 font-mono text-sm font-semibold text-ink tabular-nums">
                  {runResult.server_analysis.s2_gap_priority.priority_score !==
                  null
                    ? `${runResult.server_analysis.s2_gap_priority.priority_score} / 20`
                    : 'Blocked'}
                </p>
              </div>
              <div className="px-4 py-3">
                <p className="text-[11px] text-ink-muted">
                  Pending Human Assessment
                </p>
                <p className="mt-0.5 font-mono text-sm font-semibold text-ink tabular-nums">
                  {runResult.server_analysis.unassessed_person_ids.length} person(s)
                </p>
              </div>
            </div>

            {/* Non-training routing highlight (Test 1) */}
            {!runResult.server_analysis.recommend_training &&
              runResult.server_analysis.non_training_routes.length > 0 && (
                <div className="p-4 bg-[var(--status-blue-tint)] border border-[var(--status-blue-border)] rounded-md space-y-2">
                  <div className="flex items-center gap-2 text-sm font-semibold text-accent">
                    <Route className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>
                      Non-Training Root Cause Confirmed — Training Not
                      Recommended
                    </span>
                  </div>
                  <div className="space-y-1.5 text-xs text-accent">
                    {runResult.server_analysis.non_training_routes.map(
                      (route, i) => (
                        <p key={i}>
                          <span className="font-mono font-semibold uppercase">
                            [{route.factor}]
                          </span>{' '}
                          Routed to named owner{' '}
                          <strong>{route.owner}</strong>: {route.action}
                        </p>
                      )
                    )}
                  </div>
                </div>
              )}

            {/* Blocked / Missing baseline notice (Test 2) */}
            {runResult.server_analysis.missing_baseline && (
              <div className="p-4 bg-[var(--status-red-tint)] border border-[var(--status-red-border)] rounded-md space-y-1.5">
                <div className="flex items-center gap-2 text-sm font-semibold text-status-red">
                  <ShieldAlert className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>
                    Status Blocked — Missing KPI Baseline (No Silent Estimation)
                  </span>
                </div>
                <p className="text-xs text-status-red">
                  W02 cannot prove a capability gap or recommend training until
                  the sponsor supplies a verified baseline figure for the target
                  KPI.
                </p>
              </div>
            )}

            {/* Low confidence single interview warning (Test 3) */}
            {runResult.server_analysis.one_interview_only && (
              <div className="p-4 bg-[var(--status-amber-tint)] border border-[var(--status-amber-border)] rounded-md space-y-1.5">
                <div className="flex items-center gap-2 text-sm font-semibold text-status-amber">
                  <AlertTriangle
                    className="w-4 h-4 shrink-0"
                    aria-hidden="true"
                  />
                  <span>
                    Single Interview Only — Confidence Enforced as Low
                  </span>
                </div>
                <p className="text-xs text-status-amber">
                  Additional independent evidence (store observation, KPI data,
                  audit or assessment) is required before approving training
                  investment.
                </p>
              </div>
            )}

            {/* Questions & Missing Data */}
            {(runResult.result_envelope.questions.length > 0 ||
              runResult.result_envelope.missing_data.length > 0) && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {runResult.result_envelope.questions.length > 0 && (
                  <div className="p-4 bg-[var(--status-amber-tint)] border border-[var(--status-amber-border)] rounded-md space-y-2">
                    <div className="flex items-center gap-2 text-xs font-semibold text-status-amber">
                      <HelpCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>
                        Questions Returned to Human (
                        {runResult.result_envelope.questions.length})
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
                      <AlertTriangle
                        className="w-4 h-4 text-status-amber shrink-0"
                        aria-hidden="true"
                      />
                      <span>
                        Missing Data Flagged (
                        {runResult.result_envelope.missing_data.length})
                      </span>
                    </div>
                    <ul className="space-y-1.5 text-xs text-ink-secondary">
                      {runResult.result_envelope.missing_data.map((m, i) => (
                        <li key={i}>
                          <span className="font-mono font-semibold">
                            {m.field}
                          </span>
                          : {m.reason}{' '}
                          <span className="text-ink-muted">
                            (Owner: {m.data_owner})
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}

            {/* Evidence & Findings */}
            <div className="space-y-2">
              <h4 className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                Evidence &amp; Hypotheses (
                {runResult.result_envelope.findings.length})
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
                      <span
                        className={`font-mono font-semibold ${
                          f.confidence === 'low'
                            ? 'text-status-amber'
                            : 'text-ink-secondary'
                        }`}
                      >
                        (confidence: {f.confidence})
                      </span>
                    </p>
                  </div>
                ))}
              </div>
            </div>

            {/* Verified Skills Matrix Preview (Human-entered levels only) */}
            {runResult.server_analysis.skills_matrix_rows.length > 0 && (
              <div className="space-y-2">
                <h4 className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                  Verified Skills Matrix (W02 never assigns a person&apos;s level)
                </h4>
                <div className="overflow-x-auto border border-subtle rounded-lg">
                  <table className="ds-table w-full text-left border-collapse text-xs">
                    <thead>
                      <tr>
                        <th className="py-2.5 pl-3 pr-2 w-20">Person ID</th>
                        <th className="py-2.5 px-2">Role</th>
                        <th className="py-2.5 px-2">Skill</th>
                        <th className="py-2.5 px-2 w-36">Human Level</th>
                        <th className="py-2.5 px-2 w-24 text-right">Target</th>
                        <th className="py-2.5 px-2 w-20 text-right">Gap</th>
                        <th className="py-2.5 pl-2 pr-3 w-44">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {runResult.server_analysis.skills_matrix_rows.map(
                        (row, idx) => (
                          <tr key={`${row.person_id}-${idx}`}>
                            <td className="py-2 pl-3 pr-2 font-mono font-semibold text-ink">
                              {row.person_id}
                            </td>
                            <td className="py-2 px-2 text-ink-secondary">
                              {row.role}
                            </td>
                            <td className="py-2 px-2 text-ink">
                              {row.skill}
                            </td>
                            <td className="py-2 px-2">
                              <SkillLevelCell
                                level={row.assessed_level}
                                label={
                                  row.assessed_level !== null
                                    ? 'Human'
                                    : 'Unassessed'
                                }
                              />
                            </td>
                            <td className="py-2 px-2 text-right">
                              <SkillLevelCell level={row.target_level} />
                            </td>
                            <td className="py-2 px-2 text-right font-mono font-semibold tabular-nums text-ink">
                              {row.gap !== null ? row.gap : '—'}
                            </td>
                            <td className="py-2 pl-2 pr-3">
                              <StatusBadge
                                tone={
                                  row.status === 'calculated'
                                    ? 'green'
                                    : 'amber'
                                }
                                label={row.status}
                                icon={
                                  row.status === 'calculated'
                                    ? 'check'
                                    : 'clock'
                                }
                              />
                            </td>
                          </tr>
                        )
                      )}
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
                  No deliverables produced while status is blocked. Resolve the
                  open question(s) above and re-run W02.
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
                            <span className="text-ink-muted" aria-hidden="true">
                              ·
                            </span>
                            <span className="font-semibold text-ink">
                              {del.type}
                            </span>
                          </div>
                          <p className="text-xs text-ink-muted mt-0.5">
                            Framework:{' '}
                            <strong className="text-ink-secondary">
                              {del.framework}
                            </strong>{' '}
                            — {del.why_framework}
                          </p>
                        </div>
                        <span className="font-mono text-xs font-semibold text-ink-secondary shrink-0">
                          {del.approval_level} · {del.mode}
                        </span>
                      </div>

                      <div className="text-xs text-ink-secondary flex flex-wrap gap-x-4 gap-y-1 border-t border-subtle pt-2">
                        <span>
                          Owner:{' '}
                          <strong className="font-mono text-ink">
                            {del.owner}
                          </strong>
                        </span>
                        <span>
                          Due:{' '}
                          <strong className="font-mono text-ink">
                            {del.due_date}
                          </strong>
                        </span>
                      </div>

                      <p className="text-xs text-ink-secondary">
                        <span className="font-semibold text-ink-secondary">
                          Measure:{' '}
                        </span>
                        {del.success_measure}
                      </p>

                      {typeof del.content?.gemini_summary === 'string' &&
                        del.content.gemini_summary && (
                          <p className="text-xs text-ink bg-[var(--status-blue-tint)] border border-[var(--status-blue-border)] rounded p-2.5 leading-relaxed">
                            {del.content.gemini_summary}
                          </p>
                        )}

                      {del.type === 'tna_report' &&
                        typeof del.content?.solution === 'object' &&
                        del.content.solution !== null && (
                          <div className="text-xs bg-chrome border border-subtle rounded p-2.5 space-y-1">
                            <p className="font-semibold text-ink">
                              TNA Recommendation:{' '}
                              {(
                                del.content.solution as {
                                  summary?: string;
                                }
                              ).summary ?? ''}
                            </p>
                            {typeof del.content.cost_estimate_request ===
                              'string' && (
                              <p className="text-ink-secondary">
                                Cost request: {del.content.cost_estimate_request}
                              </p>
                            )}
                          </div>
                        )}

                      {del.type === 'competency_framework' &&
                        Array.isArray(del.content?.levels) && (
                          <div className="text-xs bg-chrome border border-subtle rounded p-2.5 space-y-1">
                            <p className="font-semibold text-ink">
                              4-Level Competency Scale (1–4)
                            </p>
                            <ul className="space-y-1 text-ink-secondary">
                              {(
                                del.content.levels as Array<{
                                  level: number;
                                  name: string;
                                  evidence: string;
                                }>
                              ).map((lvl) => (
                                <li key={lvl.level}>
                                  <span className="font-mono font-semibold text-ink">
                                    L{lvl.level} {lvl.name}:
                                  </span>{' '}
                                  {lvl.evidence}
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {showRawJson && (
              <CodeBlock
                label="Structured JSON ResultEnvelope (W02)"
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
