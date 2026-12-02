import React, { useCallback, useEffect, useState } from 'react';
import { CodeBlock } from './ThemePrimitives.tsx';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  Code2,
  HelpCircle,
  Lock,
  Play,
  Plus,
  Save,
  ShieldAlert,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import type {
  DemoRoleId,
  W03BloomLevel,
  W03DesignModel,
  W03Domain,
  W03EffortRateTable,
  W03InputPayload,
  W03Modality,
  W03RunResponse,
  W03SamplePreset,
  W03SpecSummary,
  W03Stage,
} from '../../shared/types.ts';
import {
  fetchW03Spec,
  type RuntimeControlsState,
  runWorkerW03Api,
  updateW03EffortRatesApi,
} from '../lib/api.ts';

interface W03WorkbenchProps {
  demoRole: DemoRoleId;
  controls: RuntimeControlsState;
}

const STAGE_LABELS: Record<W03Stage, string> = {
  stage_a_design_document: 'Stage A · Design Document (D09, pre-Gate 2)',
  stage_b_materials: 'Stage B · Full Materials (D10/D11, after Gate 2)',
  stage_c_pilot: 'Stage C · Pilot Plan, Fix List & Go/No-Go (D12)',
};

const MODALITY_LABELS: Record<W03Modality, string> = {
  instructor_led: 'Instructor-led',
  basic_elearning: 'Basic e-learning',
  interactive: 'Interactive e-learning',
  microlearning: 'Microlearning',
};

const DESIGN_MODELS: W03DesignModel[] = [
  'ADDIE',
  'SAM',
  'Backward Design',
  'Action Mapping',
  'Dick and Carey',
  'Kemp',
  '4C/ID',
];

const BLOOM_LEVELS: W03BloomLevel[] = [
  'Remember',
  'Understand',
  'Apply',
  'Analyse',
  'Evaluate',
  'Create',
];

const DOMAINS: W03Domain[] = ['Cognitive', 'Affective', 'Psychomotor'];

export function W03Workbench({ demoRole, controls }: W03WorkbenchProps) {
  const [spec, setSpec] = useState<W03SpecSummary | null>(null);
  const [presets, setPresets] = useState<W03SamplePreset[]>([]);
  const [effortRates, setEffortRates] = useState<W03EffortRateTable | null>(null);
  const [savingRates, setSavingRates] = useState(false);
  const [rateSavedMsg, setRateSavedMsg] = useState<string | null>(null);
  const [showEffortPanel, setShowEffortPanel] = useState(false);

  const [selectedPresetId, setSelectedPresetId] = useState<string>('');
  const [input, setInput] = useState<W03InputPayload | null>(null);
  const [executionMode, setExecutionMode] = useState<'demo_saved' | 'live_gemini'>(
    controls.demoMode ? 'demo_saved' : 'live_gemini'
  );
  const [queueToS3, setQueueToS3] = useState(false);

  const [loadingSpec, setLoadingSpec] = useState(true);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [runResult, setRunResult] = useState<W03RunResponse | null>(null);
  const [showSystemPrompt, setShowSystemPrompt] = useState(false);
  const [showRawJson, setShowRawJson] = useState(false);

  const loadSpec = useCallback(async () => {
    setLoadingSpec(true);
    setError(null);
    try {
      const res = await fetchW03Spec();
      setSpec(res.spec);
      setPresets(res.presets);
      setEffortRates(res.effortRates);
      setExecutionMode(res.controls.demoMode ? 'demo_saved' : 'live_gemini');
      if (res.presets.length > 0) {
        setSelectedPresetId(res.presets[0].id);
        setInput(structuredClone(res.presets[0].payload));
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to load Worker W03 spec.'
      );
    } finally {
      setLoadingSpec(false);
    }
  }, []);

  useEffect(() => {
    void loadSpec();
  }, [loadSpec]);

  const selectPreset = (preset: W03SamplePreset) => {
    setSelectedPresetId(preset.id);
    setInput(structuredClone(preset.payload));
    setRunResult(null);
    setError(null);
  };

  const handleSaveEffortRates = async () => {
    if (!effortRates) return;
    setSavingRates(true);
    setRateSavedMsg(null);
    setError(null);
    try {
      const res = await updateW03EffortRatesApi(effortRates, demoRole);
      setEffortRates(res.effortRates);
      setSpec(res.spec);
      setRateSavedMsg('Saved W03 effort hours per learning hour on the server.');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to update effort rates.'
      );
    } finally {
      setSavingRates(false);
    }
  };

  const handleRun = async () => {
    if (!input) return;
    setRunning(true);
    setError(null);
    try {
      const res = await runWorkerW03Api(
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
        err instanceof Error ? err.message : 'Worker W03 execution failed.'
      );
    } finally {
      setRunning(false);
    }
  };

  const addObjective = () => {
    if (!input) return;
    const nextIdx = input.objectives.length + 1;
    setInput({
      ...input,
      objectives: [
        ...input.objectives,
        {
          objective_id: `OBJ-${String(nextIdx).padStart(2, '0')}`,
          audience: 'Sales Associates',
          behaviour: '',
          condition: 'during a simulated floor task',
          degree: 'with >= 85% accuracy on the scoring checklist',
          bloom_level: 'Apply',
          domain: 'Cognitive',
          assessment_method: '',
        },
      ],
    });
  };

  const removeObjective = (idx: number) => {
    if (!input) return;
    setInput({
      ...input,
      objectives: input.objectives.filter((_, i) => i !== idx),
    });
  };

  const addModule = () => {
    if (!input) return;
    const nextIdx = input.modules.length + 1;
    setInput({
      ...input,
      modules: [
        ...input.modules,
        {
          module_id: `MOD-${String(nextIdx).padStart(2, '0')}`,
          title: `Module ${nextIdx}`,
          total_minutes: 30,
          practice_feedback_minutes: 20,
          mapped_objective_ids: input.objectives[0]
            ? [input.objectives[0].objective_id]
            : [],
          methods: 'Applied retail floor scenario practice + rubric feedback',
        },
      ],
    });
  };

  const removeModule = (idx: number) => {
    if (!input) return;
    setInput({
      ...input,
      modules: input.modules.filter((_, i) => i !== idx),
    });
  };

  const isPaused = controls.systemPaused || Boolean(controls.pausedWorkers.W03);
  const selectedPreset = presets.find((p) => p.id === selectedPresetId);

  if (loadingSpec) {
    return (
      <section className="ds-card p-6">
        <p className="text-sm text-ink-muted">
          Loading Worker W03 specification...
        </p>
      </section>
    );
  }

  return (
    <section
      id="worker-w03-workbench"
      className="bg-card border border-subtle rounded-md overflow-hidden"
    >
      {/* Header */}
      <div className="px-6 py-5 border-b border-subtle flex flex-col lg:flex-row lg:items-start justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
            <span className="font-mono font-semibold text-accent">W03</span>
            <span aria-hidden="true">·</span>
            <span>Step 6 Live Specialist Worker</span>
            <span aria-hidden="true">·</span>
            <span>Two-stage Gate 2 workflow</span>
            <span aria-hidden="true">·</span>
            <span>Fictional sample data</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono">
              Model: {controls.geminiModel ?? 'gemini-4-hydrogen'}
            </span>
          </div>
          <h2 className="text-lg font-bold tracking-tight text-ink">
            W03 · Course design
          </h2>
          <p className="text-sm text-ink-secondary max-w-3xl">
            {spec?.mission} Duties:{' '}
            <span className="font-mono text-xs">{spec?.duties.join(', ')}</span>
            . Level: <span className="font-mono text-xs">{spec?.level}</span>.
            Stage A design document runs first; Stage B materials are blocked in
            server code until Gate 2 approval.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start">
          <button
            type="button"
            onClick={() => setShowEffortPanel((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-ink-secondary bg-chrome hover:bg-raised border border-subtle rounded-md whitespace-nowrap"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Effort Rates</span>
          </button>
          <button
            type="button"
            onClick={() => setShowSystemPrompt((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-ink-secondary bg-chrome hover:bg-raised border border-subtle rounded-md whitespace-nowrap"
          >
            <Code2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>
              {showSystemPrompt
                ? 'Hide System Instruction'
                : 'View Contract + Spec'}
            </span>
            {showSystemPrompt ? (
              <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {/* Spec summary strip */}
      {spec && (
        <div className="px-6 py-3.5 bg-chrome border-b border-subtle grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          <div>
            <p className="font-semibold text-ink-secondary">Two-Stage + Pilot Flow</p>
            <p className="mt-0.5 text-ink-secondary">
              Stage A: design_document (D09) → Gate 2 (L1) → Stage B: 7
              materials (D10/D11) → Stage C: pilot &amp; fix list (D12).
            </p>
          </div>
          <div>
            <p className="font-semibold text-ink-secondary">
              Code-Enforced Quality Checks
            </p>
            <p className="mt-0.5 text-ink-secondary">
              100% objective-activity-assessment map · &ge;50% practice &amp;
              feedback · captions &amp; alt text · named sources · SME fact
              check pending until human confirms.
            </p>
          </div>
          <div>
            <p className="font-semibold text-ink-secondary">Hard Limits</p>
            <p className="mt-0.5 text-ink-secondary">
              Decline learning styles (VARK) with reason &amp; alternative · no
              copied copyrighted text · mark AI-written drafts for human review.
            </p>
          </div>
        </div>
      )}

      {/* Editable Effort Hours per Learning Hour (calculated by server code) */}
      {showEffortPanel && effortRates && (
        <div className="px-6 py-4 bg-[var(--status-blue-tint)] border-b border-subtle space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <p className="text-xs font-semibold text-ink">
                Editable Planning Estimates: Effort Hours per Learning Hour
                (Calculated in Server Code)
              </p>
              <p className="text-xs text-ink-secondary">
                Baseline defaults: ILT 20–50, Basic e-learning 40–90,
                Interactive 90–200, Microlearning 40–100.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleSaveEffortRates()}
              disabled={savingRates || demoRole === 'viewer'}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-primary hover:bg-primary-hover disabled:bg-raised disabled:text-ink-muted rounded-md self-start"
            >
              <Save className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{savingRates ? 'Saving...' : 'Save Rates'}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {(
              [
                'instructor_led',
                'basic_elearning',
                'interactive',
                'microlearning',
              ] as W03Modality[]
            ).map((mod) => (
              <div
                key={mod}
                className="p-3 bg-card border border-subtle rounded-md space-y-2"
              >
                <p className="text-xs font-semibold text-ink">
                  {MODALITY_LABELS[mod]}
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <label className="text-[11px] text-ink-secondary space-y-1">
                    <span>Min hrs</span>
                    <input
                      type="number"
                      min={1}
                      max={1000}
                      value={effortRates[mod].min}
                      disabled={demoRole === 'viewer'}
                      onChange={(e) =>
                        setEffortRates({
                          ...effortRates,
                          [mod]: {
                            ...effortRates[mod],
                            min: Math.max(1, Number(e.target.value) || 1),
                          },
                        })
                      }
                      className="w-full px-2 py-1 font-mono text-xs border border-subtle rounded text-ink tabular-nums"
                    />
                  </label>
                  <label className="text-[11px] text-ink-secondary space-y-1">
                    <span>Max hrs</span>
                    <input
                      type="number"
                      min={1}
                      max={1000}
                      value={effortRates[mod].max}
                      disabled={demoRole === 'viewer'}
                      onChange={(e) =>
                        setEffortRates({
                          ...effortRates,
                          [mod]: {
                            ...effortRates[mod],
                            max: Math.max(1, Number(e.target.value) || 1),
                          },
                        })
                      }
                      className="w-full px-2 py-1 font-mono text-xs border border-subtle rounded text-ink tabular-nums"
                    />
                  </label>
                </div>
              </div>
            ))}
          </div>

          {rateSavedMsg && (
            <p className="text-xs text-status-green font-medium">{rateSavedMsg}</p>
          )}
        </div>
      )}

      {showSystemPrompt && spec && (
        <div className="px-6 py-4 bg-chrome border-b border-subtle">
          <CodeBlock
            label="System Instruction sent server-side (Shared Worker Contract + W03 Spec)"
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
              Load any Stage A/B/C or Step 6 test preset, or edit fields directly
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
            {/* Stage, Gate 2, Modality, Model */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="space-y-1">
                <label
                  htmlFor="w03-stage"
                  className="block text-xs font-semibold text-ink-secondary"
                >
                  Execution Stage
                </label>
                <select
                  id="w03-stage"
                  value={input.stage}
                  onChange={(e) =>
                    setInput({ ...input, stage: e.target.value as W03Stage })
                  }
                  className="w-full px-2.5 py-2 text-xs bg-card border border-control rounded-md text-ink min-h-[38px]"
                >
                  {(Object.keys(STAGE_LABELS) as W03Stage[]).map((st) => (
                    <option key={st} value={st}>
                      {STAGE_LABELS[st]}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="w03-modality"
                  className="block text-xs font-semibold text-ink-secondary"
                >
                  Modality (Effort Rate)
                </label>
                <select
                  id="w03-modality"
                  value={input.modality}
                  onChange={(e) =>
                    setInput({
                      ...input,
                      modality: e.target.value as W03Modality,
                    })
                  }
                  className="w-full px-2.5 py-2 text-xs bg-card border border-control rounded-md text-ink min-h-[38px]"
                >
                  {(Object.keys(MODALITY_LABELS) as W03Modality[]).map((m) => (
                    <option key={m} value={m}>
                      {MODALITY_LABELS[m]}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="w03-model"
                  className="block text-xs font-semibold text-ink-secondary"
                >
                  Design Model
                </label>
                <select
                  id="w03-model"
                  value={input.design_model}
                  onChange={(e) =>
                    setInput({
                      ...input,
                      design_model: e.target.value as W03DesignModel,
                    })
                  }
                  className="w-full px-2.5 py-2 text-xs bg-card border border-control rounded-md text-ink min-h-[38px]"
                >
                  {DESIGN_MODELS.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <span className="block text-xs font-semibold text-ink-secondary">
                  Gate 2 Approval (Required for Stage B/C)
                </span>
                <label className="flex items-center gap-2 px-3 py-2 border border-control rounded-md bg-chrome text-xs text-ink cursor-pointer min-h-[38px]">
                  <input
                    type="checkbox"
                    checked={input.gate2_approved}
                    onChange={(e) =>
                      setInput({
                        ...input,
                        gate2_approved: e.target.checked,
                        gate2_approval_ref: e.target.checked
                          ? input.gate2_approval_ref || 'GATE2-L1-APR-001'
                          : null,
                      })
                    }
                    className="rounded border-control text-accent"
                  />
                  <span className="font-medium">
                    {input.gate2_approved
                      ? `Approved (${input.gate2_approval_ref ?? 'L1'})`
                      : 'Not yet approved'}
                  </span>
                </label>
              </div>
            </div>

            {/* Goal, Audience, Stakeholder Request Notes */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="space-y-1">
                <label
                  htmlFor="w03-business-goal"
                  className="block text-xs font-semibold text-ink-secondary"
                >
                  Business Goal (from Approved TNA: {input.approved_tna_ref})
                </label>
                <textarea
                  id="w03-business-goal"
                  rows={2}
                  value={input.business_goal}
                  onChange={(e) =>
                    setInput({ ...input, business_goal: e.target.value })
                  }
                  className="w-full px-3 py-2 text-xs bg-card border border-control rounded-md text-ink"
                />
              </div>
              <div className="space-y-1">
                <label
                  htmlFor="w03-stakeholder-notes"
                  className="block text-xs font-semibold text-ink-secondary"
                >
                  Stakeholder Request Notes (VARK / learning styles declined)
                </label>
                <textarea
                  id="w03-stakeholder-notes"
                  rows={2}
                  value={input.stakeholder_request_notes}
                  onChange={(e) =>
                    setInput({
                      ...input,
                      stakeholder_request_notes: e.target.value,
                    })
                  }
                  className="w-full px-3 py-2 text-xs bg-card border border-control rounded-md text-ink"
                />
              </div>
            </div>

            {/* Accessibility & SME governance checkboxes + sources */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center p-3.5 bg-chrome border border-subtle rounded-md">
              <div className="lg:col-span-6 flex flex-wrap items-center gap-4 text-xs text-ink-secondary">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={input.captions_listed}
                    onChange={(e) =>
                      setInput({ ...input, captions_listed: e.target.checked })
                    }
                    className="rounded border-control text-accent"
                  />
                  <span>Captions listed (WCAG)</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={input.alt_text_listed}
                    onChange={(e) =>
                      setInput({ ...input, alt_text_listed: e.target.checked })
                    }
                    className="rounded border-control text-accent"
                  />
                  <span>Alt text listed (UDL/WCAG)</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={input.sme_fact_check_confirmed}
                    onChange={(e) =>
                      setInput({
                        ...input,
                        sme_fact_check_confirmed: e.target.checked,
                      })
                    }
                    className="rounded border-control text-accent"
                  />
                  <span>Human SME fact check confirmed</span>
                </label>
              </div>
              <div className="lg:col-span-6 space-y-1">
                <label
                  htmlFor="w03-sources"
                  className="block text-[11px] font-semibold text-ink-secondary"
                >
                  Named Subject Expert Sources (semicolon-separated)
                </label>
                <input
                  id="w03-sources"
                  type="text"
                  value={input.sme_sources.join('; ')}
                  onChange={(e) =>
                    setInput({
                      ...input,
                      sme_sources: e.target.value
                        .split(';')
                        .map((s) => s.trim())
                        .filter(Boolean),
                    })
                  }
                  className="w-full px-2.5 py-1.5 text-xs bg-card border border-subtle rounded text-ink"
                />
              </div>
            </div>

            {/* ABCD Objectives Table */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-ink-secondary">
                  ABCD Learning Objectives ({input.objectives.length}) · Every
                  objective must map to an activity and an assessment
                </p>
                <button
                  type="button"
                  onClick={addObjective}
                  className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Add Objective</span>
                </button>
              </div>
              <div className="overflow-x-auto border border-subtle rounded-md">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-chrome border-b border-subtle text-ink-secondary">
                      <th className="py-2 pl-3 pr-2 w-20">ID</th>
                      <th className="py-2 px-2">Behaviour (ABCD)</th>
                      <th className="py-2 px-2 w-28">Bloom</th>
                      <th className="py-2 px-2 w-28">Domain</th>
                      <th className="py-2 px-2">
                        Linked Assessment (blank fails validation)
                      </th>
                      <th className="py-2 pl-2 pr-3 w-10" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-subtle">
                    {input.objectives.map((obj, idx) => (
                      <tr key={`${obj.objective_id}-${idx}`}>
                        <td className="py-2 pl-3 pr-2 font-mono font-semibold text-ink">
                          {obj.objective_id}
                        </td>
                        <td className="py-2 px-2">
                          <input
                            type="text"
                            value={obj.behaviour}
                            onChange={(e) => {
                              const next = [...input.objectives];
                              next[idx] = { ...obj, behaviour: e.target.value };
                              setInput({ ...input, objectives: next });
                            }}
                            className="w-full px-2 py-1 border border-subtle rounded text-xs text-ink"
                          />
                        </td>
                        <td className="py-2 px-2">
                          <select
                            value={obj.bloom_level}
                            onChange={(e) => {
                              const next = [...input.objectives];
                              next[idx] = {
                                ...obj,
                                bloom_level: e.target.value as W03BloomLevel,
                              };
                              setInput({ ...input, objectives: next });
                            }}
                            aria-label={`Bloom level for ${obj.objective_id}`}
                            className="w-full px-1.5 py-1 border border-subtle rounded text-xs bg-card"
                          >
                            {BLOOM_LEVELS.map((b) => (
                              <option key={b} value={b}>
                                {b}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-2 px-2">
                          <select
                            value={obj.domain}
                            onChange={(e) => {
                              const next = [...input.objectives];
                              next[idx] = {
                                ...obj,
                                domain: e.target.value as W03Domain,
                              };
                              setInput({ ...input, objectives: next });
                            }}
                            aria-label={`Domain for ${obj.objective_id}`}
                            className="w-full px-1.5 py-1 border border-subtle rounded text-xs bg-card"
                          >
                            {DOMAINS.map((d) => (
                              <option key={d} value={d}>
                                {d}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-2 px-2">
                          <input
                            type="text"
                            value={obj.assessment_method}
                            placeholder="Missing assessment fails validation"
                            onChange={(e) => {
                              const next = [...input.objectives];
                              next[idx] = {
                                ...obj,
                                assessment_method: e.target.value,
                              };
                              setInput({ ...input, objectives: next });
                            }}
                            className={`w-full px-2 py-1 border rounded text-xs text-ink ${
                              obj.assessment_method.trim().length < 3
                                ? 'border-[var(--status-red-border)] bg-[var(--status-red-tint)]'
                                : 'border-subtle bg-card'
                            }`}
                          />
                        </td>
                        <td className="py-2 pl-2 pr-3 text-right">
                          <button
                            type="button"
                            onClick={() => removeObjective(idx)}
                            aria-label={`Remove ${obj.objective_id}`}
                            className="p-1 text-ink-muted hover:text-status-red"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Modules & Practice/Feedback Minutes Table */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-ink-secondary">
                  Modules &amp; Session Minutes ({input.modules.length}) ·
                  Practice &amp; feedback must be &ge; 50% of total session
                  minutes
                </p>
                <button
                  type="button"
                  onClick={addModule}
                  className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Add Module</span>
                </button>
              </div>
              <div className="overflow-x-auto border border-subtle rounded-md">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-chrome border-b border-subtle text-ink-secondary">
                      <th className="py-2 pl-3 pr-2 w-20">ID</th>
                      <th className="py-2 px-2">Module Title</th>
                      <th className="py-2 px-2 w-24 text-right">Total Min</th>
                      <th className="py-2 px-2 w-28 text-right">
                        Practice Min
                      </th>
                      <th className="py-2 px-2 w-36">Mapped Objectives</th>
                      <th className="py-2 pl-2 pr-3 w-10" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-subtle">
                    {input.modules.map((mod, idx) => (
                      <tr key={`${mod.module_id}-${idx}`}>
                        <td className="py-2 pl-3 pr-2 font-mono font-semibold text-ink">
                          {mod.module_id}
                        </td>
                        <td className="py-2 px-2">
                          <input
                            type="text"
                            value={mod.title}
                            onChange={(e) => {
                              const next = [...input.modules];
                              next[idx] = { ...mod, title: e.target.value };
                              setInput({ ...input, modules: next });
                            }}
                            className="w-full px-2 py-1 border border-subtle rounded text-xs text-ink"
                          />
                        </td>
                        <td className="py-2 px-2 text-right">
                          <input
                            type="number"
                            min={0}
                            max={600}
                            value={mod.total_minutes}
                            onChange={(e) => {
                              const next = [...input.modules];
                              next[idx] = {
                                ...mod,
                                total_minutes: Math.max(
                                  0,
                                  Number(e.target.value) || 0
                                ),
                              };
                              setInput({ ...input, modules: next });
                            }}
                            aria-label={`Total minutes for ${mod.module_id}`}
                            className="w-20 px-2 py-1 border border-subtle rounded font-mono text-xs text-right tabular-nums"
                          />
                        </td>
                        <td className="py-2 px-2 text-right">
                          <input
                            type="number"
                            min={0}
                            max={600}
                            value={mod.practice_feedback_minutes}
                            onChange={(e) => {
                              const next = [...input.modules];
                              next[idx] = {
                                ...mod,
                                practice_feedback_minutes: Math.max(
                                  0,
                                  Number(e.target.value) || 0
                                ),
                              };
                              setInput({ ...input, modules: next });
                            }}
                            aria-label={`Practice minutes for ${mod.module_id}`}
                            className="w-20 px-2 py-1 border border-subtle rounded font-mono text-xs text-right tabular-nums"
                          />
                        </td>
                        <td className="py-2 px-2">
                          <input
                            type="text"
                            value={mod.mapped_objective_ids.join(', ')}
                            onChange={(e) => {
                              const next = [...input.modules];
                              next[idx] = {
                                ...mod,
                                mapped_objective_ids: e.target.value
                                  .split(',')
                                  .map((s) => s.trim())
                                  .filter(Boolean),
                              };
                              setInput({ ...input, modules: next });
                            }}
                            aria-label={`Mapped objectives for ${mod.module_id}`}
                            className="w-full px-2 py-1 border border-subtle rounded font-mono text-xs"
                          />
                        </td>
                        <td className="py-2 pl-2 pr-3 text-right">
                          <button
                            type="button"
                            onClick={() => removeModule(idx)}
                            aria-label={`Remove ${mod.module_id}`}
                            className="p-1 text-ink-muted hover:text-status-red"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Stage C Human-Entered Pilot Results */}
            {input.stage === 'stage_c_pilot' && (
              <div className="p-4 border border-subtle rounded-md bg-chrome space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-ink">
                    Stage C Human-Entered Pilot Results (Server calculates
                    learning gain &amp; Go/No-Go)
                  </p>
                  <label className="inline-flex items-center gap-2 text-xs text-ink-secondary cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(input.pilot_results?.entered_by_human)}
                      onChange={(e) => {
                        if (e.target.checked) {
                          setInput({
                            ...input,
                            pilot_results: input.pilot_results ?? {
                              entered_by_human: true,
                              pilot_date: '2026-11-28',
                              cohort_size: 12,
                              completion_pct: 92,
                              avg_pre_score: 58,
                              avg_post_score: 84,
                              satisfaction_pct: 88,
                              observed_issues: [
                                'Increase pocket job-aid text to 16px on 8-inch floor tablets.',
                              ],
                              sme_fact_check_confirmed: true,
                            },
                          });
                        } else {
                          setInput({ ...input, pilot_results: null });
                        }
                      }}
                      className="rounded border-control text-accent"
                    />
                    <span>Human pilot results entered</span>
                  </label>
                </div>

                {input.pilot_results && input.pilot_results.entered_by_human && (
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
                    {(
                      [
                        ['cohort_size', 'Cohort Size'],
                        ['completion_pct', 'Completion %'],
                        ['avg_pre_score', 'Avg Pre Score'],
                        ['avg_post_score', 'Avg Post Score'],
                        ['satisfaction_pct', 'Satisfaction %'],
                      ] as const
                    ).map(([field, label]) => (
                      <label key={field} className="space-y-1 text-ink-secondary">
                        <span>{label}</span>
                        <input
                          type="number"
                          min={0}
                          max={100}
                          value={input.pilot_results![field]}
                          onChange={(e) =>
                            setInput({
                              ...input,
                              pilot_results: {
                                ...input.pilot_results!,
                                [field]: Number(e.target.value) || 0,
                              },
                            })
                          }
                          className="w-full px-2 py-1 border border-subtle rounded bg-card font-mono text-xs tabular-nums"
                        />
                      </label>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Run Bar */}
            <div className="pt-4 border-t border-subtle flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-4">
                <div
                  role="group"
                  aria-label="W03 execution mode"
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
                  <span>Queue valid L1 drafts via W11 to S3 Pending approval</span>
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
                      ? 'System or W03 is paused'
                      : 'Run Worker W03'
                }
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-primary hover:bg-primary-hover disabled:bg-raised disabled:text-ink-muted disabled:cursor-not-allowed rounded-md transition-colors whitespace-nowrap min-h-[42px]"
              >
                <Play className="w-4 h-4" aria-hidden="true" />
                <span>{running ? 'Running W03...' : 'Run W03'}</span>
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
                    M0 Code Validation:{' '}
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
                  W03 Structured Result Envelope ({runResult.task_envelope.task_id})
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

            {/* M0 Validation Failures Banner (Tests 1 & 2) */}
            {!runResult.validation.valid && (
              <div
                role="alert"
                className="p-4 bg-[var(--status-red-tint)] border border-[var(--status-red-border)] rounded-md space-y-2"
              >
                <div className="flex items-center gap-2 text-sm font-semibold text-status-red">
                  <ShieldAlert className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>
                    Rejected by Code-Enforced W03 Validation (Not Queued to S3)
                  </span>
                </div>
                <ul className="list-disc pl-5 space-y-1 text-xs text-status-red">
                  {runResult.validation.errors.map((err, i) => (
                    <li key={i}>{err}</li>
                  ))}
                </ul>
              </div>
            )}

            {/* Gate 2 Blocked Banner (Test 4) */}
            {runResult.server_analysis.gate2_blocked && (
              <div className="p-4 bg-[var(--status-red-tint)] border border-[var(--status-red-border)] rounded-md space-y-1.5">
                <div className="flex items-center gap-2 text-sm font-semibold text-status-red">
                  <Lock className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>
                    Stage B / C Materials Blocked — Gate 2 Approval Required
                    First
                  </span>
                </div>
                <p className="text-xs text-status-red">
                  W03 operates in two stages: run Stage A (`design_document`)
                  and record Gate 2 L1 approval before producing lesson plans,
                  storyboards, assessments, workbooks, job aids, or pilot kits.
                </p>
              </div>
            )}

            {/* Learning Styles Declined Banner (Test 3) */}
            {runResult.server_analysis.learning_styles_decline && (
              <div className="p-4 bg-[var(--status-amber-tint)] border border-[var(--status-amber-border)] rounded-md space-y-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-status-amber">
                  <AlertTriangle
                    className="w-4 h-4 shrink-0"
                    aria-hidden="true"
                  />
                  <span>
                    Learning-Styles Request Declined — Evidence-Based
                    Alternatives Provided
                  </span>
                </div>
                <p className="text-xs text-status-amber">
                  <strong>Reason: </strong>
                  {runResult.server_analysis.learning_styles_decline.reason}
                </p>
                <ul className="list-disc pl-5 space-y-1 text-xs text-status-amber">
                  {runResult.server_analysis.learning_styles_decline.alternatives.map(
                    (alt, i) => (
                      <li key={i}>{alt}</li>
                    )
                  )}
                </ul>
              </div>
            )}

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

            {/* Server-Calculated Metrics Strip */}
            <div className="grid grid-cols-2 lg:grid-cols-5 divide-y lg:divide-y-0 lg:divide-x divide-subtle border border-subtle rounded-md bg-chrome">
              <div className="px-4 py-3">
                <p className="text-[11px] text-ink-muted">Gate 2 State</p>
                <p
                  className={`mt-0.5 font-mono text-xs font-semibold ${
                    runResult.server_analysis.gate2_blocked
                      ? 'text-status-red'
                      : runResult.server_analysis.gate2_approved
                        ? 'text-status-green'
                        : 'text-ink-secondary'
                  }`}
                >
                  {runResult.server_analysis.gate2_blocked
                    ? 'BLOCKED (Pre-Gate 2)'
                    : runResult.server_analysis.gate2_approved
                      ? 'Approved (L1)'
                      : 'Stage A (Pre-Gate 2)'}
                </p>
              </div>
              <div className="px-4 py-3">
                <p className="text-[11px] text-ink-muted">
                  Practice &amp; Feedback
                </p>
                <p
                  className={`mt-0.5 font-mono text-sm font-semibold tabular-nums ${
                    runResult.server_analysis.practice_feedback_pct >= 50
                      ? 'text-status-green'
                      : 'text-status-red'
                  }`}
                >
                  {runResult.server_analysis.practice_feedback_pct}% (
                  {runResult.server_analysis.total_practice_feedback_minutes}/
                  {runResult.server_analysis.total_session_minutes}m)
                </p>
              </div>
              <div className="px-4 py-3">
                <p className="text-[11px] text-ink-muted">
                  Server Effort Estimate
                </p>
                <p className="mt-0.5 font-mono text-sm font-semibold text-ink tabular-nums">
                  {runResult.server_analysis.effort_calculation.effort_hours_min}
                  –
                  {runResult.server_analysis.effort_calculation.effort_hours_max}
                  h
                </p>
                <p className="text-[10px] font-mono text-ink-muted">
                  {runResult.server_analysis.effort_calculation.learning_hours}h
                  × {runResult.server_analysis.effort_calculation.rate_min_hours}
                  –{runResult.server_analysis.effort_calculation.rate_max_hours}
                </p>
              </div>
              <div className="px-4 py-3">
                <p className="text-[11px] text-ink-muted">Quality Checks</p>
                <p
                  className={`mt-0.5 font-mono text-sm font-semibold tabular-nums ${
                    runResult.server_analysis.quality_passed
                      ? 'text-status-green'
                      : 'text-status-red'
                  }`}
                >
                  {
                    runResult.server_analysis.quality_checks.filter(
                      (c) => c.passed
                    ).length
                  }{' '}
                  / {runResult.server_analysis.quality_checks.length} passed
                </p>
              </div>
              <div className="px-4 py-3">
                <p className="text-[11px] text-ink-muted">SME Fact Check</p>
                <p
                  className={`mt-0.5 font-mono text-xs font-semibold uppercase ${
                    runResult.server_analysis.sme_fact_check_status ===
                    'confirmed_by_human'
                      ? 'text-status-green'
                      : 'text-status-amber'
                  }`}
                >
                  {runResult.server_analysis.sme_fact_check_status.replaceAll(
                    '_',
                    ' '
                  )}
                </p>
              </div>
            </div>

            {/* Code-Enforced Countable Quality Checks Table */}
            <div className="space-y-2">
              <h4 className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                Countable Quality Checks (Enforced in Server Code)
              </h4>
              <div className="overflow-x-auto border border-subtle rounded-md">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-chrome border-b border-subtle text-ink-secondary">
                      <th className="py-2 pl-3 pr-2 w-16">ID</th>
                      <th className="py-2 px-2 w-20">Result</th>
                      <th className="py-2 px-2 w-72">Rule</th>
                      <th className="py-2 pl-2 pr-3">Server Evidence</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-subtle">
                    {runResult.server_analysis.quality_checks.map((qc) => (
                      <tr key={qc.check_id}>
                        <td className="py-2 pl-3 pr-2 font-mono font-semibold text-ink-secondary">
                          {qc.check_id}
                        </td>
                        <td className="py-2 px-2">
                          <span
                            className={`inline-flex items-center gap-1 font-mono font-semibold ${
                              qc.passed ? 'text-status-green' : 'text-status-red'
                            }`}
                          >
                            {qc.passed ? (
                              <Check className="w-3.5 h-3.5" aria-hidden="true" />
                            ) : (
                              <X className="w-3.5 h-3.5" aria-hidden="true" />
                            )}
                            <span>{qc.passed ? 'PASS' : 'FAIL'}</span>
                          </span>
                        </td>
                        <td className="py-2 px-2 font-medium text-ink">
                          {qc.label}
                        </td>
                        <td className="py-2 pl-2 pr-3 text-ink-secondary">
                          {qc.detail}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Questions & Missing Data */}
            {(runResult.result_envelope.questions.length > 0 ||
              runResult.result_envelope.missing_data.length > 0) && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {runResult.result_envelope.questions.length > 0 && (
                  <div className="p-4 bg-[var(--status-amber-tint)] border border-[var(--status-amber-border)] rounded-md space-y-2">
                    <div className="flex items-center gap-2 text-xs font-semibold text-status-amber">
                      <HelpCircle
                        className="w-4 h-4 shrink-0"
                        aria-hidden="true"
                      />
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

            {/* Deliverables */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                  Deliverables ({runResult.result_envelope.deliverables.length})
                </h4>
                <span className="text-[11px] font-mono text-ink-muted">
                  {runResult.server_analysis.ai_content_review_flag}
                </span>
              </div>

              {runResult.result_envelope.deliverables.length === 0 ? (
                <p className="text-xs text-ink-secondary p-3.5 bg-chrome border border-subtle rounded-md">
                  No deliverables produced while blocked (resolve Gate 2 or
                  policy question above).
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
                        <span>
                          SME Check:{' '}
                          <strong className="font-mono text-status-amber">
                            {String(del.content?.sme_fact_check_status ?? 'pending')}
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

                      {del.type === 'spaced_follow_ups' && (
                        <div className="text-xs bg-chrome border border-subtle rounded p-2.5 space-y-1 text-ink-secondary">
                          <p>
                            <strong>Day 7:</strong>{' '}
                            {(del.content?.day_7_follow_up as { activity?: string })?.activity}
                          </p>
                          <p>
                            <strong>Day 30:</strong>{' '}
                            {(del.content?.day_30_follow_up as { activity?: string })?.activity}
                          </p>
                        </div>
                      )}

                      {del.type === 'pilot_plan' &&
                        typeof del.content?.go_no_go_rationale === 'string' && (
                          <div className="text-xs bg-chrome border border-subtle rounded p-2.5 space-y-1 text-ink-secondary">
                            <p className="font-semibold text-ink">
                              Go / No-Go Recommendation:{' '}
                              <span className="font-mono uppercase text-accent">
                                {String(del.content.go_no_go_recommendation ?? 'pending')}
                              </span>
                            </p>
                            <p>{del.content.go_no_go_rationale}</p>
                          </div>
                        )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {showRawJson && (
              <CodeBlock
                label="Structured JSON ResultEnvelope (W03)"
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
