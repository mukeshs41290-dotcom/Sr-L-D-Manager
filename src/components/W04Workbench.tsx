import React, { useCallback, useEffect, useState } from 'react';
import { CodeBlock } from './ThemePrimitives.tsx';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Code2,
  HelpCircle,
  Play,
  Plus,
  ShieldAlert,
  UserCheck,
  X,
} from 'lucide-react';
import type {
  DemoRoleId,
  KpiResult,
  W04InputPayload,
  W04ObservationDimension,
  W04ObservationScores,
  W04ReadinessChecklist,
  W04RunResponse,
  W04SamplePreset,
  W04SpecSummary,
  W04TrainerObservationRecord,
} from '../../shared/types.ts';
import {
  fetchW04Spec,
  type RuntimeControlsState,
  runWorkerW04Api,
  submitW04ObservationApi,
} from '../lib/api.ts';

interface W04WorkbenchProps {
  demoRole: DemoRoleId;
  controls: RuntimeControlsState;
}

const OBSERVATION_DIMENSION_LABELS: Array<{
  key: W04ObservationDimension;
  label: string;
}> = [
  { key: 'preparation', label: 'Preparation' },
  { key: 'objectives', label: 'Objectives' },
  { key: 'content_accuracy', label: 'Content accuracy' },
  { key: 'questioning', label: 'Questioning' },
  { key: 'practice', label: 'Practice' },
  { key: 'inclusion', label: 'Inclusion' },
  { key: 'time_control', label: 'Time control' },
  { key: 'learning_check', label: 'Learning check' },
];

const READINESS_LABELS: Array<{
  key: keyof W04ReadinessChecklist;
  label: string;
}> = [
  { key: 'nominations', label: 'Nominations confirmed' },
  { key: 'manager_brief', label: 'Manager brief issued' },
  { key: 'pre_assessment', label: 'Pre-assessment open' },
  { key: 'room', label: 'Room / floor space booked' },
  { key: 'technology', label: 'Technology tested' },
  { key: 'materials', label: 'Materials & job aids packed' },
];

const DEFAULT_SCORES: W04ObservationScores = {
  preparation: 3,
  objectives: 3,
  content_accuracy: 4,
  questioning: 3,
  practice: 3,
  inclusion: 3,
  time_control: 3,
  learning_check: 3,
};

function meanScore(scores: W04ObservationScores): string {
  const vals = Object.values(scores);
  const avg = vals.reduce((acc, v) => acc + v, 0) / vals.length;
  return avg.toFixed(2);
}

export function W04Workbench({ demoRole, controls }: W04WorkbenchProps) {
  const [spec, setSpec] = useState<W04SpecSummary | null>(null);
  const [presets, setPresets] = useState<W04SamplePreset[]>([]);
  const [s2Kpis, setS2Kpis] = useState<KpiResult[]>([]);
  const [persistedObservations, setPersistedObservations] = useState<
    W04TrainerObservationRecord[]
  >([]);

  const [selectedPresetId, setSelectedPresetId] = useState<string>('');
  const [input, setInput] = useState<W04InputPayload | null>(null);
  const [executionMode, setExecutionMode] = useState<'demo_saved' | 'live_gemini'>(
    controls.demoMode ? 'demo_saved' : 'live_gemini'
  );
  const [queueToS3, setQueueToS3] = useState(false);

  const [loadingSpec, setLoadingSpec] = useState(true);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [runResult, setRunResult] = useState<W04RunResponse | null>(null);
  const [showSystemPrompt, setShowSystemPrompt] = useState(false);
  const [showRawJson, setShowRawJson] = useState(false);

  // Human observation score entry form state
  const [showObsForm, setShowObsForm] = useState(true);
  const [obsTrainerId, setObsTrainerId] = useState('T-02');
  const [obsObserverId, setObsObserverId] = useState('OBS-03');
  const [obsProgrammeId, setObsProgrammeId] = useState('PRG-01');
  const [obsSessionDate, setObsSessionDate] = useState('2026-12-01');
  const [obsScores, setObsScores] = useState<W04ObservationScores>({
    ...DEFAULT_SCORES,
  });
  const [obsStrengths, setObsStrengths] = useState(
    'Strong opening hook and clear floor demonstration of consultative questioning.'
  );
  const [obsDevelopment, setObsDevelopment] = useState(
    'Reserve 5 minutes at close for structured peer feedback against the checklist.'
  );
  const [submittingObs, setSubmittingObs] = useState(false);
  const [obsSuccessMsg, setObsSuccessMsg] = useState<string | null>(null);
  const [obsError, setObsError] = useState<string | null>(null);

  const loadSpec = useCallback(async () => {
    setLoadingSpec(true);
    setError(null);
    try {
      const res = await fetchW04Spec();
      setSpec(res.spec);
      setPresets(res.presets);
      setS2Kpis(res.s2Kpis);
      setPersistedObservations(res.trainerObservations);
      setExecutionMode(res.controls.demoMode ? 'demo_saved' : 'live_gemini');
      if (res.presets.length > 0) {
        const first = structuredClone(res.presets[0].payload);
        if (res.trainerObservations.length > 0) {
          first.observation_entries = structuredClone(res.trainerObservations);
        }
        setSelectedPresetId(res.presets[0].id);
        setInput(first);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to load Worker W04 spec.'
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
    const cloned = structuredClone(found.payload);
    // Keep any newly recorded human observations available in the active payload
    if (persistedObservations.length > 0) {
      const existingIds = new Set(
        cloned.observation_entries.map((o) => o.observation_id)
      );
      const extras = persistedObservations.filter(
        (o) => !existingIds.has(o.observation_id)
      );
      if (extras.length > 0) {
        cloned.observation_entries = [...extras, ...cloned.observation_entries];
      }
    }
    setInput(cloned);
    setRunResult(null);
    setError(null);
  };

  const handleSubmitObservation = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingObs(true);
    setObsError(null);
    setObsSuccessMsg(null);
    try {
      const res = await submitW04ObservationApi(
        {
          trainer_id: obsTrainerId.trim(),
          observer_id: obsObserverId.trim(),
          programme_id: obsProgrammeId.trim(),
          session_date: obsSessionDate.trim(),
          scores: obsScores,
          strengths_note: obsStrengths.trim(),
          development_note: obsDevelopment.trim(),
        },
        demoRole
      );
      setPersistedObservations(res.trainerObservations);
      setInput((prev) =>
        prev
          ? {
              ...prev,
              trainer_ids: prev.trainer_ids.includes(res.observation.trainer_id)
                ? prev.trainer_ids
                : [...prev.trainer_ids, res.observation.trainer_id],
              observation_entries: [
                res.observation,
                ...prev.observation_entries.filter(
                  (o) => o.observation_id !== res.observation.observation_id
                ),
              ],
            }
          : prev
      );
      setObsSuccessMsg(
        `Saved human observation ${res.observation.observation_id} for trainer ${res.observation.trainer_id} (mean ${meanScore(res.observation.scores)}/4). No automated certification verdict issued.`
      );
    } catch (err) {
      setObsError(
        err instanceof Error
          ? err.message
          : 'Unable to save human observation scores.'
      );
    } finally {
      setSubmittingObs(false);
    }
  };

  const handleRun = async () => {
    if (!input) return;
    setRunning(true);
    setError(null);
    setRunResult(null);
    try {
      const res = await runWorkerW04Api(
        {
          input,
          executionMode,
          queueToS3,
        },
        demoRole
      );
      setRunResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Worker W04 run failed.');
    } finally {
      setRunning(false);
    }
  };

  const isViewer = demoRole === 'viewer';
  const isPaused = controls.systemPaused || Boolean(controls.pausedWorkers?.W04);
  const selectedPreset = presets.find((p) => p.id === selectedPresetId);
  const s2L01 = s2Kpis.find((k) => k.id === 'L01');
  const s2L02 = s2Kpis.find((k) => k.id === 'L02');

  if (loadingSpec) {
    return (
      <section className="ds-card p-6 space-y-3">
        <div className="h-5 w-56 bg-raised rounded" />
        <div className="h-4 w-full bg-raised rounded" />
        <div className="h-24 w-full bg-raised rounded" />
      </section>
    );
  }

  return (
    <section
      id="w04-workbench"
      className="bg-card border border-subtle rounded-md overflow-hidden"
    >
      {/* Header */}
      <div className="px-6 py-5 border-b border-subtle flex flex-col lg:flex-row lg:items-start justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
            <span className="font-mono font-semibold text-accent">
              W04 · Step 7 Live Worker
            </span>
            <span aria-hidden="true">·</span>
            <span>Duties D13–D16</span>
            <span aria-hidden="true">·</span>
            <span>KPIs L01, L02</span>
            <span aria-hidden="true">·</span>
            <span>Level L1 (L&amp;D Manager)</span>
            <span aria-hidden="true">·</span>
            <span>Fictional sample data</span>
          </div>
          <h2 className="text-lg font-bold tracking-tight text-ink">
            W04 · Delivery and Facilitation Workbench
          </h2>
          <p className="text-sm text-ink-secondary max-w-3xl">
            {spec?.mission} Uses S2 L01 ({s2L01?.actual ?? '—'}%) and L02 (
            {s2L02?.actual ?? '—'}%) verbatim, enforces session readiness
            prerequisites, and compiles human-entered 1–4 trainer observations
            without ever certifying, passing, or failing a trainer.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowSystemPrompt((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-ink-secondary bg-card border border-control hover:bg-raised rounded-md transition-colors whitespace-nowrap min-h-[38px]"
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
              Gemini systemInstruction = SHARED_WORKER_CONTRACT + W04_SPEC_PROMPT
            </span>
            <span className="font-mono">
              Frameworks: {spec.frameworks.join(', ')}
            </span>
          </div>
          <CodeBlock
            label="System Instruction (W04)"
            content={spec.system_instruction}
            maxHeightClass="max-h-64"
            wrap
          />
        </div>
      )}

      {/* Human Observation Score Entry Form */}
      <div className="border-b border-subtle bg-chrome">
        <div className="px-6 py-4 flex items-center justify-between gap-4">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2">
              <ClipboardCheck
                className="w-4 h-4 text-accent shrink-0"
                aria-hidden="true"
              />
              <h3 className="text-sm font-semibold text-ink">
                Human Trainer Observation Entry (1–4 Scale)
              </h3>
            </div>
            <p className="text-xs text-ink-secondary">
              Humans facilitate and observe. Scores entered here are persisted on
              the server as human evidence — W04 never scores or certifies a
              trainer.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowObsForm((v) => !v)}
            className="inline-flex items-center gap-1 text-xs font-medium text-ink-secondary hover:text-ink whitespace-nowrap"
          >
            <span>{showObsForm ? 'Collapse Form' : 'Open Form'}</span>
            {showObsForm ? (
              <ChevronUp className="w-4 h-4" aria-hidden="true" />
            ) : (
              <ChevronDown className="w-4 h-4" aria-hidden="true" />
            )}
          </button>
        </div>

        {showObsForm && (
          <form
            onSubmit={handleSubmitObservation}
            className="px-6 pb-5 space-y-4 border-t border-subtle pt-4"
          >
            {obsSuccessMsg && (
              <div
                role="status"
                className="px-3.5 py-2.5 bg-[var(--status-green-tint)] border border-[var(--status-green-border)] rounded-md text-xs text-status-green flex items-center justify-between gap-3"
              >
                <span>{obsSuccessMsg}</span>
                <button
                  type="button"
                  onClick={() => setObsSuccessMsg(null)}
                  aria-label="Dismiss observation confirmation"
                  className="text-status-green hover:text-status-green"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            )}

            {obsError && (
              <div
                role="alert"
                className="px-3.5 py-2.5 bg-[var(--status-red-tint)] border border-[var(--status-red-border)] rounded-md text-xs text-status-red"
              >
                {obsError}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="space-y-1">
                <label
                  htmlFor="obs-trainer-id"
                  className="block text-xs font-semibold text-ink-secondary"
                >
                  Trainer ID (Anonymous)
                </label>
                <input
                  id="obs-trainer-id"
                  type="text"
                  value={obsTrainerId}
                  onChange={(e) => setObsTrainerId(e.target.value)}
                  placeholder="T-02"
                  required
                  className="w-full px-3 py-2 text-xs font-mono bg-card border border-control rounded-md text-ink focus:outline-none focus:ring-2 focus:ring-accent"
                />
              </div>
              <div className="space-y-1">
                <label
                  htmlFor="obs-observer-id"
                  className="block text-xs font-semibold text-ink-secondary"
                >
                  Human Observer ID
                </label>
                <input
                  id="obs-observer-id"
                  type="text"
                  value={obsObserverId}
                  onChange={(e) => setObsObserverId(e.target.value)}
                  placeholder="OBS-03"
                  required
                  className="w-full px-3 py-2 text-xs font-mono bg-card border border-control rounded-md text-ink focus:outline-none focus:ring-2 focus:ring-accent"
                />
              </div>
              <div className="space-y-1">
                <label
                  htmlFor="obs-programme-id"
                  className="block text-xs font-semibold text-ink-secondary"
                >
                  Programme ID
                </label>
                <input
                  id="obs-programme-id"
                  type="text"
                  value={obsProgrammeId}
                  onChange={(e) => setObsProgrammeId(e.target.value)}
                  placeholder="PRG-01"
                  required
                  className="w-full px-3 py-2 text-xs font-mono bg-card border border-control rounded-md text-ink focus:outline-none focus:ring-2 focus:ring-accent"
                />
              </div>
              <div className="space-y-1">
                <label
                  htmlFor="obs-session-date"
                  className="block text-xs font-semibold text-ink-secondary"
                >
                  Session Date
                </label>
                <input
                  id="obs-session-date"
                  type="date"
                  value={obsSessionDate}
                  onChange={(e) => setObsSessionDate(e.target.value)}
                  required
                  className="w-full px-3 py-2 text-xs font-mono bg-card border border-control rounded-md text-ink focus:outline-none focus:ring-2 focus:ring-accent"
                />
              </div>
            </div>

            {/* 8 criteria scored 1-4 */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {OBSERVATION_DIMENSION_LABELS.map(({ key, label }) => (
                <div
                  key={key}
                  className="p-2.5 bg-card border border-subtle rounded-md space-y-1.5"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-ink">{label}</span>
                    <span className="font-mono font-semibold text-accent tabular-nums">
                      {obsScores[key]}/4
                    </span>
                  </div>
                  <div
                    role="group"
                    aria-label={`${label} score 1 to 4`}
                    className="grid grid-cols-4 gap-1"
                  >
                    {([1, 2, 3, 4] as const).map((val) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() =>
                          setObsScores((prev) => ({ ...prev, [key]: val }))
                        }
                        aria-pressed={obsScores[key] === val}
                        className={`py-1 text-xs font-mono font-semibold rounded border transition-colors ${
                          obsScores[key] === val
                            ? 'bg-primary text-white border-primary'
                            : 'bg-chrome text-ink-secondary border-subtle hover:bg-raised'
                        }`}
                      >
                        {val}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label
                  htmlFor="obs-strengths"
                  className="block text-xs font-semibold text-ink-secondary"
                >
                  Observed Strengths (Human Evidence)
                </label>
                <input
                  id="obs-strengths"
                  type="text"
                  value={obsStrengths}
                  onChange={(e) => setObsStrengths(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-card border border-control rounded-md text-ink focus:outline-none focus:ring-2 focus:ring-accent"
                />
              </div>
              <div className="space-y-1">
                <label
                  htmlFor="obs-development"
                  className="block text-xs font-semibold text-ink-secondary"
                >
                  Observed Development Focus (for SBI / GROW)
                </label>
                <input
                  id="obs-development"
                  type="text"
                  value={obsDevelopment}
                  onChange={(e) => setObsDevelopment(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-card border border-control rounded-md text-ink focus:outline-none focus:ring-2 focus:ring-accent"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <p className="text-xs text-ink-muted">
                Current form mean:{' '}
                <span className="font-mono font-semibold text-ink tabular-nums">
                  {meanScore(obsScores)} / 4.00
                </span>{' '}
                · Persisted records: {persistedObservations.length}
              </p>
              <button
                type="submit"
                disabled={isViewer || submittingObs}
                title={
                  isViewer
                    ? 'Viewer role is read-only'
                    : 'Save human observation scores to server'
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-primary hover:bg-primary-hover disabled:bg-raised disabled:text-ink-muted disabled:cursor-not-allowed rounded-lg transition-colors min-h-[38px]"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  {submittingObs ? 'Saving...' : 'Save Human Observation'}
                </span>
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Main W04 Scenario Runner */}
      {input && (
        <div className="p-6 space-y-6">
          {/* Preset selector */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                1. Sample Scenarios (Fictional sample data)
              </h3>
              <span className="text-xs text-ink-muted">
                Select a test case or edit fields below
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
                    className={`text-left p-3.5 rounded-md border transition-colors space-y-1 ${
                      active
                        ? 'border-primary bg-[var(--status-blue-tint)]'
                        : 'border-subtle bg-card hover:bg-raised'
                    }`}
                  >
                    <p className="text-xs font-semibold text-ink leading-snug">
                      {preset.label}
                    </p>
                    <p className="text-xs text-ink-secondary line-clamp-2">
                      {preset.description}
                    </p>
                  </button>
                );
              })}
            </div>
            {selectedPreset && (
              <p className="text-xs text-ink-secondary bg-chrome border border-subtle rounded-md px-3.5 py-2">
                <span className="font-semibold text-ink">
                  Expected outcome:
                </span>{' '}
                {selectedPreset.expectedOutcome}
              </p>
            )}
          </div>

          {/* Editable W04 Inputs */}
          <div className="space-y-4 pt-2 border-t border-subtle">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
              2. Delivery Inputs &amp; Readiness Checklist
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1">
                <label
                  htmlFor="w04-scenario-title"
                  className="block text-xs font-semibold text-ink-secondary"
                >
                  Scenario Title
                </label>
                <input
                  id="w04-scenario-title"
                  type="text"
                  value={input.scenario_title}
                  onChange={(e) =>
                    setInput({ ...input, scenario_title: e.target.value })
                  }
                  className="w-full px-3 py-2 text-xs bg-card border border-control rounded-md text-ink focus:outline-none focus:ring-2 focus:ring-accent"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="w04-request-text"
                  className="block text-xs font-semibold text-ink-secondary"
                >
                  Request Text (e.g. &quot;Certify trainer T-02&quot;)
                </label>
                <input
                  id="w04-request-text"
                  type="text"
                  value={input.request_text}
                  onChange={(e) =>
                    setInput({ ...input, request_text: e.target.value })
                  }
                  className="w-full px-3 py-2 text-xs bg-card border border-control rounded-md text-ink focus:outline-none focus:ring-2 focus:ring-accent"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <div className="space-y-1">
                <label
                  htmlFor="w04-programme-id"
                  className="block text-xs font-semibold text-ink-secondary"
                >
                  Programme ID
                </label>
                <input
                  id="w04-programme-id"
                  type="text"
                  value={input.programme_id}
                  onChange={(e) =>
                    setInput({ ...input, programme_id: e.target.value })
                  }
                  className="w-full px-3 py-2 text-xs font-mono bg-card border border-control rounded-md text-ink"
                />
              </div>
              <div className="space-y-1">
                <label
                  htmlFor="w04-session-date"
                  className="block text-xs font-semibold text-ink-secondary"
                >
                  Session Date
                </label>
                <input
                  id="w04-session-date"
                  type="date"
                  value={input.session_date}
                  onChange={(e) =>
                    setInput({ ...input, session_date: e.target.value })
                  }
                  className="w-full px-3 py-2 text-xs font-mono bg-card border border-control rounded-md text-ink"
                />
              </div>
              <div className="space-y-1">
                <label
                  htmlFor="w04-site-scope"
                  className="block text-xs font-semibold text-ink-secondary"
                >
                  Site Scope
                </label>
                <input
                  id="w04-site-scope"
                  type="text"
                  value={input.site_scope}
                  onChange={(e) =>
                    setInput({ ...input, site_scope: e.target.value })
                  }
                  className="w-full px-3 py-2 text-xs bg-card border border-control rounded-md text-ink"
                />
              </div>
              <div className="space-y-1">
                <label
                  htmlFor="w04-trainer-ids"
                  className="block text-xs font-semibold text-ink-secondary"
                >
                  Trainer IDs (comma)
                </label>
                <input
                  id="w04-trainer-ids"
                  type="text"
                  value={input.trainer_ids.join(', ')}
                  onChange={(e) =>
                    setInput({
                      ...input,
                      trainer_ids: e.target.value
                        .split(',')
                        .map((s) => s.trim())
                        .filter(Boolean),
                    })
                  }
                  className="w-full px-3 py-2 text-xs font-mono bg-card border border-control rounded-md text-ink"
                />
              </div>
              <div className="space-y-1">
                <label
                  htmlFor="w04-pass-mark"
                  className="block text-xs font-semibold text-ink-secondary"
                >
                  Pass Mark (blank = open Q)
                </label>
                <input
                  id="w04-pass-mark"
                  type="number"
                  min={1}
                  max={4}
                  step={0.1}
                  placeholder="Not set (Human Q)"
                  value={input.certification_pass_mark ?? ''}
                  onChange={(e) =>
                    setInput({
                      ...input,
                      certification_pass_mark:
                        e.target.value === '' ? null : Number(e.target.value),
                    })
                  }
                  className="w-full px-3 py-2 text-xs font-mono bg-card border border-control rounded-md text-ink"
                />
              </div>
            </div>

            {/* Readiness Checklist (6 required checks) */}
            <div className="p-4 bg-chrome border border-subtle rounded-md space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold text-ink">
                  Pre-Session Readiness Checklist (all 6 required for Ready status)
                </p>
                <span
                  className={`font-mono text-xs font-semibold ${
                    Object.values(input.readiness_checklist).every(Boolean)
                      ? 'text-status-green'
                      : 'text-status-red'
                  }`}
                >
                  {
                    Object.values(input.readiness_checklist).filter(Boolean)
                      .length
                  }
                  /6 Confirmed
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                {READINESS_LABELS.map(({ key, label }) => (
                  <label
                    key={key}
                    className={`flex items-start gap-2 p-2.5 rounded border text-xs cursor-pointer transition-colors ${
                      input.readiness_checklist[key]
                        ? 'bg-card border-[var(--status-green-border)] text-ink'
                        : 'bg-[var(--status-red-tint)] border-[var(--status-red-border)] text-status-red font-medium'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={input.readiness_checklist[key]}
                      onChange={(e) =>
                        setInput({
                          ...input,
                          readiness_checklist: {
                            ...input.readiness_checklist,
                            [key]: e.target.checked,
                          },
                        })
                      }
                      className="mt-0.5 rounded border-control text-accent focus:ring-accent"
                    />
                    <span>{label}</span>
                  </label>
                ))}
              </div>
            </div>

            {/* Included Human Observations Summary Table */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold text-ink-secondary">
                  Human-Entered Observation Entries Included in Run (
                  {input.observation_entries.length})
                </p>
                <span className="text-xs text-ink-muted font-mono">
                  Scale: 1–4 across 8 criteria · Human-entered only
                </span>
              </div>
              <div className="overflow-x-auto border border-subtle rounded-md">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-chrome border-b border-subtle text-ink-secondary">
                      <th className="py-2 px-3">ID</th>
                      <th className="py-2 px-3">Trainer</th>
                      <th className="py-2 px-3">Observer</th>
                      <th className="py-2 px-3">Date</th>
                      <th className="py-2 px-3 text-right">Mean</th>
                      <th className="py-2 px-3">Human Notes</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-subtle">
                    {input.observation_entries.map((obs) => (
                      <tr key={obs.observation_id} className="bg-card">
                        <td className="py-2 px-3 font-mono text-ink-secondary whitespace-nowrap">
                          {obs.observation_id}
                        </td>
                        <td className="py-2 px-3 font-mono font-semibold text-ink">
                          {obs.trainer_id}
                        </td>
                        <td className="py-2 px-3 font-mono text-ink-secondary">
                          {obs.observer_id}
                        </td>
                        <td className="py-2 px-3 font-mono text-ink-secondary whitespace-nowrap">
                          {obs.session_date}
                        </td>
                        <td className="py-2 px-3 text-right font-mono font-semibold text-accent tabular-nums">
                          {meanScore(obs.scores)}/4
                        </td>
                        <td className="py-2 px-3 text-ink-secondary">
                          <span className="font-medium text-ink">+:</span>{' '}
                          {obs.strengths_note}{' '}
                          <span className="font-medium text-ink">Δ:</span>{' '}
                          {obs.development_note}
                        </td>
                      </tr>
                    ))}
                    {input.observation_entries.length === 0 && (
                      <tr>
                        <td
                          colSpan={6}
                          className="py-3 px-3 text-center text-ink-muted"
                        >
                          No human observations attached yet. Use the form above
                          to record one.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* Execution Bar */}
          <div className="pt-4 border-t border-subtle flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-4">
              <div
                role="group"
                aria-label="Execution mode"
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
                  Live Gemini ({controls.geminiModel ?? 'model'})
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
              disabled={running || isViewer || isPaused}
              title={
                isViewer
                  ? 'Viewer role is read-only'
                  : isPaused
                    ? 'System or Worker W04 is paused'
                    : 'Run Worker W04'
              }
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-primary hover:bg-primary-hover disabled:bg-raised disabled:text-ink-muted disabled:cursor-not-allowed rounded-md transition-colors whitespace-nowrap min-h-[40px]"
            >
              <Play className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{running ? 'Running W04...' : 'Run W04'}</span>
            </button>
          </div>

          {error && (
            <div
              role="alert"
              className="p-4 bg-[var(--status-red-tint)] border border-[var(--status-red-border)] rounded-md text-xs text-status-red"
            >
              {error}
            </div>
          )}

          {/* Output Envelope Display */}
          {runResult && (
            <div className="pt-5 border-t border-subtle space-y-5">
              {/* Top Status Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-3 text-xs">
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
                    className={`font-mono font-semibold ${
                      runResult.validation.valid
                        ? 'text-status-green'
                        : 'text-status-red'
                    }`}
                  >
                    M0 Validator:{' '}
                    {runResult.validation.valid ? 'PASS' : 'REJECTED'}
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
                  className="text-xs font-medium text-accent hover:underline"
                >
                  {showRawJson ? 'Hide Raw Envelope JSON' : 'Inspect Raw Envelope JSON'}
                </button>
              </div>

              {/* 5-Column Server Analysis Strip */}
              <div className="grid grid-cols-2 lg:grid-cols-5 border border-subtle rounded-md divide-y lg:divide-y-0 lg:divide-x divide-subtle bg-chrome">
                <div className="p-3.5">
                  <p className="text-xs text-ink-muted">Session Readiness</p>
                  <p
                    className={`mt-1 font-mono text-sm font-bold ${
                      runResult.server_analysis.readiness_status === 'ready'
                        ? 'text-status-green'
                        : 'text-status-red'
                    }`}
                  >
                    {runResult.server_analysis.readiness_status === 'ready'
                      ? 'READY (6/6)'
                      : `NOT READY (-${runResult.server_analysis.missing_readiness_items.length})`}
                  </p>
                </div>
                <div className="p-3.5">
                  <p className="text-xs text-ink-muted">S2 L01 Plan Delivery</p>
                  <p className="mt-1 font-mono text-sm font-bold text-ink tabular-nums">
                    {runResult.server_analysis.s2_l01.actual ?? '—'}%{' '}
                    <span className="text-xs font-normal text-ink-muted">
                      / {runResult.server_analysis.s2_l01.target}%
                    </span>
                  </p>
                </div>
                <div className="p-3.5">
                  <p className="text-xs text-ink-muted">S2 L02 Attendance</p>
                  <p
                    className={`mt-1 font-mono text-sm font-bold tabular-nums ${
                      runResult.server_analysis.s2_l02.below_target
                        ? 'text-status-red'
                        : 'text-status-green'
                    }`}
                  >
                    {runResult.server_analysis.s2_l02.actual ?? '—'}%{' '}
                    <span className="text-xs font-normal text-ink-muted">
                      / {runResult.server_analysis.s2_l02.target}%
                    </span>
                  </p>
                </div>
                <div className="p-3.5">
                  <p className="text-xs text-ink-muted">Trainer Certification</p>
                  <p className="mt-1 font-mono text-xs font-bold text-accent">
                    {runResult.server_analysis.certification_request_detected
                      ? `Returned to L&D Manager`
                      : 'Human Decision Only'}
                  </p>
                </div>
                <div className="p-3.5">
                  <p className="text-xs text-ink-muted">S3 Approvals Queued</p>
                  <p className="mt-1 font-mono text-sm font-bold text-ink tabular-nums">
                    {runResult.created_approval_ids.length}
                  </p>
                </div>
              </div>

              {/* Dedicated Banner: Certification Returned to L&D Manager (Test 2) */}
              {runResult.server_analysis.certification_request_detected && (
                <div className="p-4 bg-[var(--status-blue-tint)] border border-[var(--status-blue-border)] rounded-md flex items-start gap-3">
                  <UserCheck
                    className="w-5 h-5 text-accent shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <div className="space-y-1 text-xs text-accent">
                    <p className="font-semibold">
                      Trainer Certification Returned to L&amp;D Manager (
                      {runResult.server_analysis.requested_trainer_id ?? 'Trainer'}
                      )
                    </p>
                    <p>
                      W04 compiled human observation evidence without issuing any
                      pass, fail, or certified verdict.
                      {runResult.server_analysis.certification_pass_mark_missing
                        ? ' The certification pass mark has not yet been set and is raised below as an open question for human decision.'
                        : ''}
                    </p>
                  </div>
                </div>
              )}

              {/* Dedicated Banner: Session NOT READY (Test 3) */}
              {runResult.server_analysis.readiness_status === 'not_ready' && (
                <div className="p-4 bg-[var(--status-red-tint)] border border-[var(--status-red-border)] rounded-md flex items-start gap-3">
                  <ShieldAlert
                    className="w-5 h-5 text-status-red shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <div className="space-y-1 text-xs text-status-red">
                    <p className="font-semibold">
                      Session NOT Marked Ready — Missing Readiness Items:{' '}
                      {runResult.server_analysis.missing_readiness_items.join(
                        ', '
                      )}
                    </p>
                    <p>
                      W04 enforces pre-session readiness in server code. Resolve
                      all missing checklist items before confirming delivery.
                    </p>
                  </div>
                </div>
              )}

              {/* S3 Queue Banner */}
              {runResult.created_approval_ids.length > 0 && (
                <div className="p-3.5 bg-[var(--status-green-tint)] border border-[var(--status-green-border)] rounded-md text-xs text-status-green flex flex-wrap items-center gap-2">
                  <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>
                    Queued {runResult.created_approval_ids.length} L1 draft
                    deliverable(s) to S3 Approvals ({runResult.w11_review_note}
                    ):{' '}
                    <span className="font-mono">
                      {runResult.created_approval_ids.join(', ')}
                    </span>
                  </span>
                </div>
              )}

              {/* Attendance & Delivery Exception Actions (Test 1) */}
              {runResult.server_analysis.exception_actions.length > 0 && (
                <div className="space-y-2">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                    S2 Attendance &amp; Delivery Exception Actions (Owner &amp;
                    Due Date)
                  </h4>
                  <div className="overflow-x-auto border border-subtle rounded-md">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-chrome border-b border-subtle text-ink-secondary">
                          <th className="py-2 px-3">KPI</th>
                          <th className="py-2 px-3">Issue</th>
                          <th className="py-2 px-3">Action</th>
                          <th className="py-2 px-3">Owner</th>
                          <th className="py-2 px-3 whitespace-nowrap">
                            Due Date
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-subtle">
                        {runResult.server_analysis.exception_actions.map(
                          (act) => (
                            <tr key={act.action_id} className="bg-card">
                              <td className="py-2.5 px-3 font-mono font-semibold text-status-red">
                                {act.kpi_id}
                              </td>
                              <td className="py-2.5 px-3 text-ink-secondary">
                                {act.issue}
                              </td>
                              <td className="py-2.5 px-3 text-ink font-medium">
                                {act.action}
                              </td>
                              <td className="py-2.5 px-3 text-ink whitespace-nowrap">
                                {act.owner}
                              </td>
                              <td className="py-2.5 px-3 font-mono text-ink-secondary whitespace-nowrap tabular-nums">
                                {act.due_date}
                              </td>
                            </tr>
                          )
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Trainer Evidence & Calibration Summary */}
              {runResult.server_analysis.trainer_evidence_summaries.length >
                0 && (
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                      Human Trainer Observation Evidence Summary (No Automated
                      Verdict)
                    </h4>
                    <span className="text-xs text-ink-secondary">
                      {runResult.server_analysis.calibration_note}
                    </span>
                  </div>
                  <div className="overflow-x-auto border border-subtle rounded-md">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-chrome border-b border-subtle text-ink-secondary">
                          <th className="py-2 px-3">Trainer ID</th>
                          <th className="py-2 px-3 text-right">Observations</th>
                          <th className="py-2 px-3 text-right">Mean (1–4)</th>
                          <th className="py-2 px-3">Highest Criterion</th>
                          <th className="py-2 px-3">Lowest Criterion</th>
                          <th className="py-2 px-3">Certification Verdict</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-subtle">
                        {runResult.server_analysis.trainer_evidence_summaries.map(
                          (row) => (
                            <tr key={row.trainer_id} className="bg-card">
                              <td className="py-2.5 px-3 font-mono font-semibold text-ink">
                                {row.trainer_id}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono tabular-nums text-ink-secondary">
                                {row.observation_count}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono font-semibold tabular-nums text-accent">
                                {row.average_score !== null
                                  ? `${row.average_score.toFixed(2)}/4`
                                  : '—'}
                              </td>
                              <td className="py-2.5 px-3 text-ink-secondary">
                                {row.highest_dimension
                                  ? `${row.highest_dimension.dimension} (${row.highest_dimension.score})`
                                  : '—'}
                              </td>
                              <td className="py-2.5 px-3 text-ink-secondary">
                                {row.lowest_dimension
                                  ? `${row.lowest_dimension.dimension} (${row.lowest_dimension.score})`
                                  : '—'}
                              </td>
                              <td className="py-2.5 px-3 font-mono text-accent font-semibold">
                                Human decision required
                              </td>
                            </tr>
                          )
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Findings & Questions */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="p-4 border border-subtle rounded-md space-y-2.5">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                    Findings ({runResult.result_envelope.findings.length})
                  </h4>
                  <div className="space-y-2.5">
                    {runResult.result_envelope.findings.map((f, idx) => (
                      <div
                        key={idx}
                        className="text-xs space-y-1 pb-2.5 border-b border-subtle last:border-b-0 last:pb-0"
                      >
                        <p className="text-ink font-medium">
                          {f.evidence}
                        </p>
                        <p className="text-ink-secondary">{f.likely_cause}</p>
                        <p className="font-mono text-ink-muted">
                          Confidence: {f.confidence}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="p-4 border border-subtle rounded-md space-y-3">
                  <div className="flex items-center gap-1.5">
                    <HelpCircle
                      className="w-3.5 h-3.5 text-accent"
                      aria-hidden="true"
                    />
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                      Open Questions &amp; Missing Data
                    </h4>
                  </div>
                  {runResult.result_envelope.questions.length > 0 ? (
                    <ul className="space-y-1.5 text-xs text-ink list-disc pl-4">
                      {runResult.result_envelope.questions.map((q, idx) => (
                        <li key={idx}>{q}</li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-xs text-ink-muted">
                      No open questions for this run.
                    </p>
                  )}

                  {runResult.result_envelope.missing_data.length > 0 && (
                    <div className="pt-2 border-t border-subtle space-y-1.5">
                      <p className="text-xs font-semibold text-status-amber flex items-center gap-1">
                        <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Missing Data</span>
                      </p>
                      {runResult.result_envelope.missing_data.map((m, idx) => (
                        <p key={idx} className="text-xs text-ink-secondary">
                          <span className="font-mono font-semibold">
                            {m.field}:
                          </span>{' '}
                          {m.reason}{' '}
                          <span className="text-ink-muted">
                            (Owner: {m.data_owner})
                          </span>
                        </p>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Deliverables */}
              {runResult.result_envelope.deliverables.length > 0 && (
                <div className="space-y-2.5">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                    Deliverables ({runResult.result_envelope.deliverables.length}{' '}
                    · All L1 Draft)
                  </h4>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {runResult.result_envelope.deliverables.map((del, idx) => (
                      <div
                        key={`${del.type}-${idx}`}
                        className="p-4 border border-subtle rounded-md bg-card space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-xs font-semibold text-ink">
                            {del.duty_id} · {del.type}
                          </span>
                          <span className="font-mono text-xs text-accent font-semibold">
                            {del.approval_level} · {del.mode}
                          </span>
                        </div>
                        <p className="text-xs text-ink-secondary">
                          <span className="font-semibold text-ink">
                            Framework:
                          </span>{' '}
                          {del.framework} — {del.why_framework}
                        </p>
                        <p className="text-xs text-ink-secondary">
                          <span className="font-semibold text-ink">
                            Owner:
                          </span>{' '}
                          {del.owner} ·{' '}
                          <span className="font-mono">Due {del.due_date}</span>
                        </p>
                        <p className="text-xs text-ink-secondary bg-chrome border border-subtle rounded p-2">
                          <span className="font-semibold text-ink">
                            Success measure:
                          </span>{' '}
                          {del.success_measure}
                        </p>
                        {typeof del.content?.gemini_summary === 'string' && (
                          <p className="text-xs text-accent bg-[var(--status-blue-tint)] border border-[var(--status-blue-border)] rounded p-2">
                            {del.content.gemini_summary}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Raw Envelope JSON */}
              {showRawJson && (
                <CodeBlock
                  label="Structured JSON ResultEnvelope (W04)"
                  content={JSON.stringify(runResult.result_envelope, null, 2)}
                  maxHeightClass="max-h-96"
                />
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
