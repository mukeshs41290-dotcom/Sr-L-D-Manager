import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowUpRight,
  Eye,
  Pause,
  Pencil,
  Play,
  RefreshCw,
  RotateCcw,
  X,
} from 'lucide-react';
import type {
  AgentRecord,
  DemoRoleId,
  DutySummary,
  WorkerActivityRecord,
} from '../../shared/types.ts';
import {
  fetchAgents,
  resetAgentsBaseline,
  type RuntimeControlsState,
  type WorkerActivityMap,
  updateAgent,
  updateControls,
} from '../lib/api.ts';
import {
  AlertIcon,
  CodeBlock,
  StatusBadge,
} from '../components/ThemePrimitives.tsx';
import { W01Workbench } from '../components/W01Workbench.tsx';
import { W02Workbench } from '../components/W02Workbench.tsx';
import { W03Workbench } from '../components/W03Workbench.tsx';
import { W04Workbench } from '../components/W04Workbench.tsx';
import { W05Workbench } from '../components/W05Workbench.tsx';
import { W06Workbench } from '../components/W06Workbench.tsx';
import { W07Workbench } from '../components/W07Workbench.tsx';
import { W08Workbench } from '../components/W08Workbench.tsx';
import { W09Workbench } from '../components/W09Workbench.tsx';
import { W10Workbench } from '../components/W10Workbench.tsx';
import { W11Workbench } from '../components/W11Workbench.tsx';

interface WorkersPageProps {
  demoRole: DemoRoleId;
  onInspectWorkerDuties: (workerId: string) => void;
}

function formatRunTime(iso: string | null): string {
  if (!iso) return 'No runs yet';
  try {
    return new Date(iso).toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

function renderWorkerStatusBadge(
  status: WorkerActivityRecord['status'] | undefined,
  isPaused: boolean,
  systemPaused: boolean
) {
  if (status === 'system_paused' || systemPaused) {
    return <StatusBadge tone="red" label="System Paused" icon="pause" />;
  }
  if (status === 'paused' || isPaused) {
    return <StatusBadge tone="neutral" label="Paused" icon="pause" />;
  }
  return <StatusBadge tone="green" label="Active" icon="check" />;
}

export function WorkersPage({
  demoRole,
  onInspectWorkerDuties,
}: WorkersPageProps) {
  const [agents, setAgents] = useState<AgentRecord[]>([]);
  const [summary, setSummary] = useState<DutySummary | null>(null);
  const [activityMap, setActivityMap] = useState<WorkerActivityMap>({});
  const [controls, setControls] = useState<RuntimeControlsState>({
    demoMode: true,
    systemPaused: false,
    pausedWorkers: {},
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [resetting, setResetting] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [activeWorkbench, setActiveWorkbench] = useState<
    | 'W01'
    | 'W02'
    | 'W03'
    | 'W04'
    | 'W05'
    | 'W06'
    | 'W07'
    | 'W08'
    | 'W09'
    | 'W10'
    | 'W11'
  >('W11');

  // Inspect Latest Output drawer state
  const [inspectingWorker, setInspectingWorker] = useState<{
    agent: AgentRecord;
    activity: WorkerActivityRecord;
  } | null>(null);

  // Edit drawer state
  const [editingAgent, setEditingAgent] = useState<AgentRecord | null>(null);
  const [editName, setEditName] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [saving, setSaving] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchAgents();
      setAgents(res.agents);
      setSummary(res.summary);
      if (res.controls) {
        setControls(res.controls);
      }
      if (res.workerActivity) {
        setActivityMap(res.workerActivity);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to load architecture directory.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const managerAgents = agents.filter((a) => a.kind === 'manager');
  const workers = agents.filter((a) => a.kind === 'worker');
  const services = agents.filter((a) => a.kind === 'service');

  const canEdit = (agent: AgentRecord): boolean => {
    if (demoRole === 'viewer') return false;
    if (demoRole === 'head_of_ld') return true;
    return agent.kind === 'worker';
  };

  const openEditor = (agent: AgentRecord) => {
    setEditingAgent(agent);
    setEditName(agent.name);
    setEditDesc(agent.description);
    setEditError(null);
  };

  const closeEditor = () => {
    setEditingAgent(null);
    setEditError(null);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAgent) return;
    setSaving(true);
    setEditError(null);
    setStatusMessage(null);
    try {
      await updateAgent(
        editingAgent.id,
        { name: editName, description: editDesc },
        demoRole
      );
      setStatusMessage(`Saved changes to ${editingAgent.id}.`);
      closeEditor();
      await loadData();
    } catch (err) {
      setEditError(
        err instanceof Error ? err.message : 'Unable to save agent update.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    setResetting(true);
    setError(null);
    setStatusMessage(null);
    try {
      await resetAgentsBaseline(demoRole);
      setStatusMessage(
        'Agent and service directory restored to baseline specification.'
      );
      await loadData();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to reset agent directory.'
      );
    } finally {
      setResetting(false);
    }
  };

  const handleToggleSystemPause = async () => {
    setTogglingId('SYSTEM');
    setError(null);
    setStatusMessage(null);
    try {
      const res = await updateControls(
        { systemPaused: !controls.systemPaused },
        demoRole
      );
      setControls({
        demoMode: res.settings.demoMode,
        systemPaused: res.settings.systemPaused,
        pausedWorkers: res.settings.pausedWorkers,
      });
      setStatusMessage(
        res.settings.systemPaused
          ? 'System pause switch enabled — all M0 dispatches blocked.'
          : 'System pause switch cleared — M0 dispatches enabled.'
      );
      await loadData();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to toggle system pause.'
      );
    } finally {
      setTogglingId(null);
    }
  };

  const handleToggleWorkerPause = async (workerId: string) => {
    setTogglingId(workerId);
    setError(null);
    setStatusMessage(null);
    const nextPaused = !controls.pausedWorkers[workerId];
    try {
      const res = await updateControls(
        { workerId, paused: nextPaused },
        demoRole
      );
      setControls({
        demoMode: res.settings.demoMode,
        systemPaused: res.settings.systemPaused,
        pausedWorkers: res.settings.pausedWorkers,
      });
      setStatusMessage(
        nextPaused
          ? `Paused ${workerId} — M0 will skip this worker and report it openly.`
          : `Resumed ${workerId}.`
      );
      await loadData();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to update worker pause.'
      );
    } finally {
      setTogglingId(null);
    }
  };

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
            <span>Live Worker Activity &amp; Pause Switches</span>
            <span aria-hidden="true">·</span>
            <span>All handoffs go through M0</span>
            <span aria-hidden="true">·</span>
            <span>S1–S4 are deterministic code, not AI</span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-ink">
            Workers &amp; Architecture Directory
          </h1>
          <p className="text-sm text-ink-secondary max-w-2xl">
            Monitor status, last run timestamp, and latest structured output for
            M0 and all 11 specialist workers (W01–W11), toggle per-worker or
            system pause switches, and run live worker workbenches.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void handleToggleSystemPause()}
            disabled={demoRole !== 'head_of_ld' || togglingId !== null}
            title={
              demoRole !== 'head_of_ld'
                ? 'Requires Head of L&D role'
                : 'Pause or resume the entire system'
            }
            className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap min-h-[44px] disabled:opacity-50 disabled:cursor-not-allowed ${
              controls.systemPaused
                ? 'border border-[var(--status-red-border)] bg-[var(--status-red-tint)] text-status-red hover:bg-raised'
                : 'ds-btn-primary'
            }`}
          >
            {controls.systemPaused ? (
              <Play className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <Pause className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            <span>
              {controls.systemPaused ? 'System Paused (Resume)' : 'Pause System'}
            </span>
          </button>

          {demoRole === 'head_of_ld' && (
            <button
              type="button"
              onClick={handleReset}
              disabled={resetting}
              className="ds-btn-secondary inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium whitespace-nowrap min-h-[44px]"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{resetting ? 'Resetting...' : 'Reset Baseline'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Server S2 Architecture Totals */}
      <section className="ds-card grid grid-cols-3 divide-x divide-subtle overflow-hidden">
        <div className="px-5 py-4">
          <p className="text-xs text-ink-muted">Manager Agent</p>
          <p className="mt-1 font-mono text-2xl font-bold text-accent tabular-nums">
            {summary?.architectureCounts.managers ?? 1}
          </p>
        </div>
        <div className="px-5 py-4">
          <p className="text-xs text-ink-muted">Specialist Workers</p>
          <p className="mt-1 font-mono text-2xl font-bold text-ink tabular-nums">
            {summary?.architectureCounts.workers ?? 11}
          </p>
        </div>
        <div className="px-5 py-4">
          <p className="text-xs text-ink-muted">Code Services (Not AI)</p>
          <p className="mt-1 font-mono text-2xl font-bold text-ink tabular-nums">
            {summary?.architectureCounts.services ?? 4}
          </p>
        </div>
      </section>

      {statusMessage && (
        <div
          role="status"
          className="ds-alert-green px-4 py-3 text-sm flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <AlertIcon tone="green" />
            <span className="text-ink">{statusMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => setStatusMessage(null)}
            className="text-ink-secondary hover:text-ink p-1.5 rounded-lg shrink-0 min-h-[36px] min-w-[36px] flex items-center justify-center"
            aria-label="Dismiss message"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="ds-alert-red px-4 py-3 text-sm flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <AlertIcon tone="red" />
            <span className="text-ink">{error}</span>
          </div>
          <button
            type="button"
            onClick={() => void loadData()}
            className="ds-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium whitespace-nowrap min-h-[36px]"
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Retry</span>
          </button>
        </div>
      )}

      {loading ? (
        <div className="ds-card p-6 space-y-4">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div key={idx} className="h-6 bg-raised rounded" />
          ))}
        </div>
      ) : (
        <>
          {/* 1. Manager Agent (M0) — Featured blue highlight per architecture spec */}
          <section className="ds-card-featured overflow-hidden">
            <div className="px-6 py-4 border-b border-subtle flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-ink">
                  01. Manager Agent ({managerAgents.length})
                </h2>
                <p className="text-xs text-ink-muted">
                  Central orchestrator. Workers never call each other directly.
                </p>
              </div>
              <StatusBadge
                tone={controls.systemPaused ? 'red' : 'blue'}
                label={
                  controls.systemPaused
                    ? 'Status: System Paused'
                    : controls.demoMode
                      ? 'Mode: Demo (Saved · 0 model calls)'
                      : 'Mode: Live Gemini'
                }
                icon={controls.systemPaused ? 'pause' : 'shield'}
              />
            </div>
            <div className="divide-y divide-subtle">
              {managerAgents.map((agent) => {
                const act = activityMap[agent.id];
                return (
                  <div
                    key={agent.id}
                    className="px-6 py-4 flex flex-col sm:flex-row sm:items-start justify-between gap-4"
                  >
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2 text-sm">
                        <span className="ds-badge ds-badge-blue font-mono">
                          {agent.id}
                        </span>
                        <span className="font-semibold text-ink">
                          {agent.name}
                        </span>
                        {renderWorkerStatusBadge(
                          act?.status,
                          false,
                          controls.systemPaused
                        )}
                      </div>
                      <p className="text-sm text-ink-secondary max-w-3xl">
                        {agent.description}
                      </p>
                      <p className="font-mono text-xs text-ink-muted tabular-nums pt-0.5">
                        Last run: {formatRunTime(act?.last_run_at ?? null)}
                        {act?.last_trigger ? ` (${act.last_trigger})` : ''} ·
                        Total runs: {act?.total_runs ?? 0}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => openEditor(agent)}
                      disabled={!canEdit(agent)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline disabled:text-ink-muted disabled:opacity-50 disabled:cursor-not-allowed shrink-0 self-start min-h-[36px]"
                    >
                      <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Edit</span>
                    </button>
                  </div>
                );
              })}
            </div>
          </section>

          {/* 2. Specialist Workers (W01–W11) with Status, Last Run, Latest Output & Pause Switch */}
          <section className="ds-card overflow-hidden">
            <div className="px-6 py-4 border-b border-subtle flex items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-ink">
                  02. Specialist Workers ({workers.length})
                </h2>
                <p className="text-xs text-ink-muted">
                  Status, last run timestamp, latest output inspector, and
                  per-worker pause switch.
                </p>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="ds-table">
                <thead>
                  <tr>
                    <th className="py-3 pl-6 pr-3 w-16">ID</th>
                    <th className="py-3 px-3 w-48">Worker</th>
                    <th className="py-3 px-3 w-36">Status</th>
                    <th className="py-3 px-3 w-44">Last Run</th>
                    <th className="py-3 px-3">Latest Output</th>
                    <th className="py-3 pl-3 pr-6 text-right w-64">
                      Pause &amp; Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="text-sm">
                  {workers.map((worker) => {
                    const count = summary?.byOwner[worker.id] ?? 0;
                    const isPaused = Boolean(controls.pausedWorkers[worker.id]);
                    const act = activityMap[worker.id];
                    const latestOut = act?.latest_output ?? null;

                    return (
                      <tr key={worker.id}>
                        <td className="py-3.5 pl-6 pr-3 font-mono text-xs font-semibold text-accent tabular-nums align-top">
                          {worker.id}
                        </td>
                        <td className="py-3.5 px-3 align-top">
                          <p className="font-medium text-ink text-sm">
                            {worker.name}
                          </p>
                          <p className="font-mono text-xs text-ink-muted tabular-nums">
                            {count} {count === 1 ? 'duty' : 'duties'}
                          </p>
                        </td>
                        <td className="py-3.5 px-3 align-top whitespace-nowrap">
                          {renderWorkerStatusBadge(
                            act?.status,
                            isPaused,
                            controls.systemPaused
                          )}
                        </td>
                        <td className="py-3.5 px-3 font-mono text-xs text-ink-secondary tabular-nums align-top">
                          <p>{formatRunTime(act?.last_run_at ?? null)}</p>
                          {act?.last_trigger && (
                            <p className="text-[11px] text-ink-muted truncate max-w-[160px]">
                              {act.last_trigger} ({act.total_runs} runs)
                            </p>
                          )}
                        </td>
                        <td className="py-3.5 px-3 text-xs align-top">
                          {latestOut ? (
                            <div className="space-y-1">
                              <p className="font-medium text-ink line-clamp-1">
                                {latestOut.title}
                              </p>
                              <p className="font-mono text-[11px] text-ink-muted">
                                {latestOut.duty_id} · v{latestOut.version} ·{' '}
                                {latestOut.status}
                              </p>
                              <button
                                type="button"
                                onClick={() =>
                                  act &&
                                  setInspectingWorker({
                                    agent: worker,
                                    activity: act,
                                  })
                                }
                                className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline min-h-[28px]"
                              >
                                <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>Inspect Output</span>
                              </button>
                            </div>
                          ) : (
                            <span className="text-ink-muted">
                              No output recorded yet
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 pl-3 pr-6 text-right align-top">
                          <div className="inline-flex flex-wrap items-center justify-end gap-2.5">
                            <button
                              type="button"
                              onClick={() =>
                                void handleToggleWorkerPause(worker.id)
                              }
                              disabled={
                                demoRole === 'viewer' ||
                                togglingId === worker.id
                              }
                              aria-pressed={isPaused}
                              className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border whitespace-nowrap disabled:opacity-45 disabled:cursor-not-allowed min-h-[36px] transition-colors ${
                                isPaused
                                  ? 'border-[var(--status-green-border)] bg-[var(--status-green-tint)] text-status-green hover:bg-raised'
                                  : 'border-[var(--status-amber-border)] bg-[var(--status-amber-tint)] text-status-amber hover:bg-raised'
                              }`}
                            >
                              {isPaused ? (
                                <Play className="w-3 h-3" aria-hidden="true" />
                              ) : (
                                <Pause className="w-3 h-3" aria-hidden="true" />
                              )}
                              <span>{isPaused ? 'Resume' : 'Pause'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setActiveWorkbench(
                                  worker.id as typeof activeWorkbench
                                );
                                document
                                  .getElementById('live-worker-workbenches')
                                  ?.scrollIntoView({ behavior: 'smooth' });
                              }}
                              className="text-xs font-semibold text-accent hover:underline whitespace-nowrap min-h-[36px]"
                            >
                              Run
                            </button>
                            <button
                              type="button"
                              onClick={() => onInspectWorkerDuties(worker.id)}
                              className="inline-flex items-center gap-0.5 text-xs font-medium text-ink-secondary hover:text-accent whitespace-nowrap min-h-[36px]"
                            >
                              <span>Duties</span>
                              <ArrowUpRight
                                className="w-3 h-3"
                                aria-hidden="true"
                              />
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditor(worker)}
                              disabled={!canEdit(worker)}
                              className="text-xs font-medium text-ink-secondary hover:text-ink disabled:text-ink-muted disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap min-h-[36px]"
                            >
                              Edit
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          {/* 2B. Live Specialist Worker Workbenches (W01–W11) */}
          <div id="live-worker-workbenches" className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-ink">
                  Live Specialist Worker Workbenches (W01–W11)
                </h2>
                <p className="text-xs text-ink-muted">
                  Run server-side Gemini or saved Demo mode directly against
                  curated fictional retail scenarios.
                </p>
              </div>
              <div
                role="tablist"
                aria-label="Select live worker workbench"
                className="inline-flex flex-wrap items-center p-1 bg-chrome rounded-lg border border-subtle self-start gap-0.5"
              >
                {(
                  [
                    ['W01', 'W01 · Strategy'],
                    ['W02', 'W02 · Needs'],
                    ['W03', 'W03 · Design'],
                    ['W04', 'W04 · Delivery'],
                    ['W05', 'W05 · LMS'],
                    ['W06', 'W06 · Analytics'],
                    ['W07', 'W07 · Leadership'],
                    ['W08', 'W08 · L&D Team'],
                    ['W09', 'W09 · Budget'],
                    ['W10', 'W10 · Compliance'],
                    ['W11', 'W11 · Quality Gate'],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={activeWorkbench === id}
                    onClick={() => setActiveWorkbench(id)}
                    className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap min-h-[36px] ${
                      activeWorkbench === id
                        ? 'bg-primary text-white'
                        : 'text-ink-secondary hover:text-ink hover:bg-raised'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {activeWorkbench === 'W01' ? (
              <W01Workbench demoRole={demoRole} controls={controls} />
            ) : activeWorkbench === 'W02' ? (
              <W02Workbench demoRole={demoRole} controls={controls} />
            ) : activeWorkbench === 'W03' ? (
              <W03Workbench demoRole={demoRole} controls={controls} />
            ) : activeWorkbench === 'W04' ? (
              <W04Workbench demoRole={demoRole} controls={controls} />
            ) : activeWorkbench === 'W05' ? (
              <W05Workbench demoRole={demoRole} controls={controls} />
            ) : activeWorkbench === 'W06' ? (
              <W06Workbench demoRole={demoRole} controls={controls} />
            ) : activeWorkbench === 'W07' ? (
              <W07Workbench demoRole={demoRole} controls={controls} />
            ) : activeWorkbench === 'W08' ? (
              <W08Workbench demoRole={demoRole} controls={controls} />
            ) : activeWorkbench === 'W09' ? (
              <W09Workbench demoRole={demoRole} controls={controls} />
            ) : activeWorkbench === 'W10' ? (
              <W10Workbench demoRole={demoRole} controls={controls} />
            ) : (
              <W11Workbench demoRole={demoRole} controls={controls} />
            )}
          </div>

          {/* 3. Deterministic Code Services (S1–S4) */}
          <section className="ds-card overflow-hidden">
            <div className="px-6 py-4 border-b border-subtle">
              <h2 className="text-base font-semibold text-ink">
                03. Deterministic Code Services ({services.length})
              </h2>
              <p className="text-xs text-ink-muted">
                Server-side code only — never executed by a language model.
              </p>
            </div>

            <div className="overflow-x-auto">
              <table className="ds-table">
                <thead>
                  <tr>
                    <th className="py-3 pl-6 pr-3 w-20">ID</th>
                    <th className="py-3 px-3 w-56">Service</th>
                    <th className="py-3 px-3">Responsibility</th>
                    <th className="py-3 px-3 w-36">Execution</th>
                    <th className="py-3 pl-3 pr-6 text-right w-20">Action</th>
                  </tr>
                </thead>
                <tbody className="text-sm">
                  {services.map((service) => (
                    <tr key={service.id}>
                      <td className="py-3.5 pl-6 pr-3 font-mono text-xs font-semibold text-status-green tabular-nums align-top">
                        {service.id}
                      </td>
                      <td className="py-3.5 px-3 font-medium text-ink align-top">
                        {service.name}
                      </td>
                      <td className="py-3.5 px-3 text-xs text-ink-secondary leading-relaxed align-top">
                        {service.description}
                      </td>
                      <td className="py-3.5 px-3 font-mono text-xs text-ink-muted align-top whitespace-nowrap">
                        Server code
                      </td>
                      <td className="py-3.5 pl-3 pr-6 text-right align-top">
                        <button
                          type="button"
                          onClick={() => openEditor(service)}
                          disabled={!canEdit(service)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline disabled:text-ink-muted disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap min-h-[32px]"
                        >
                          <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Edit</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}

      {/* Inspect Worker Output Slide-Over Drawer */}
      {inspectingWorker && inspectingWorker.activity.latest_output && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="inspect-output-title"
          className="fixed inset-0 z-50 flex justify-end"
        >
          <div
            className="fixed inset-0 ds-backdrop"
            onClick={() => setInspectingWorker(null)}
            aria-hidden="true"
          />
          <div className="relative z-10 w-full max-w-2xl bg-card h-full border-l border-subtle shadow-[var(--shadow-modal)] flex flex-col">
            <div className="px-6 py-4 border-b border-subtle flex items-center justify-between gap-4 bg-chrome">
              <div className="min-w-0">
                <p className="font-mono text-xs text-ink-muted">
                  {inspectingWorker.agent.id} ·{' '}
                  {inspectingWorker.activity.latest_output.output_id} · v
                  {inspectingWorker.activity.latest_output.version} ·{' '}
                  {inspectingWorker.activity.latest_output.status}
                </p>
                <h2
                  id="inspect-output-title"
                  className="text-base font-semibold text-ink truncate"
                >
                  {inspectingWorker.activity.latest_output.title}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setInspectingWorker(null)}
                aria-label="Close output inspector"
                className="p-2 text-ink-secondary hover:text-ink hover:bg-raised rounded-lg min-h-[44px] min-w-[44px] flex items-center justify-center shrink-0"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-5 text-xs">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pb-4 border-b border-subtle font-mono">
                <div>
                  <span className="text-ink-muted block">Duty ID</span>
                  <span className="font-semibold text-ink">
                    {inspectingWorker.activity.latest_output.duty_id}
                  </span>
                </div>
                <div>
                  <span className="text-ink-muted block">W11 Quality</span>
                  <span className="font-semibold text-ink">
                    {inspectingWorker.activity.latest_output.quality_status}
                  </span>
                </div>
                <div>
                  <span className="text-ink-muted block">Created</span>
                  <span className="text-ink-secondary tabular-nums">
                    {formatRunTime(
                      inspectingWorker.activity.latest_output.created_at
                    )}
                  </span>
                </div>
              </div>

              {inspectingWorker.activity.latest_output.payload.findings.length >
                0 && (
                <div className="space-y-2">
                  <h3 className="font-semibold text-ink uppercase tracking-wide">
                    Findings
                  </h3>
                  <ul className="space-y-2">
                    {inspectingWorker.activity.latest_output.payload.findings.map(
                      (f, idx) => (
                        <li
                          key={idx}
                          className="p-3 bg-chrome border border-subtle rounded-lg space-y-1"
                        >
                          <p className="font-semibold text-ink">{f.evidence}</p>
                          <p className="text-ink-secondary">
                            Likely cause: {f.likely_cause} ({f.confidence}{' '}
                            confidence)
                          </p>
                        </li>
                      )
                    )}
                  </ul>
                </div>
              )}

              <div className="space-y-2">
                <h3 className="font-semibold text-ink uppercase tracking-wide">
                  Structured JSON Envelope
                </h3>
                <CodeBlock
                  label={`${inspectingWorker.agent.id} · JSON Payload`}
                  content={JSON.stringify(
                    inspectingWorker.activity.latest_output.payload,
                    null,
                    2
                  )}
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Edit Agent/Service Slide-Over */}
      {editingAgent && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-agent-title"
          className="fixed inset-0 z-50 flex justify-end"
        >
          <div
            className="fixed inset-0 ds-backdrop"
            onClick={closeEditor}
            aria-hidden="true"
          />
          <div className="relative z-10 w-full max-w-md bg-card h-full border-l border-subtle shadow-[var(--shadow-modal)] flex flex-col">
            <div className="px-6 py-4 border-b border-subtle flex items-center justify-between gap-4 bg-chrome">
              <div>
                <p className="font-mono text-xs text-ink-muted">
                  {editingAgent.id} · Reference Data
                </p>
                <h2
                  id="edit-agent-title"
                  className="text-base font-semibold text-ink"
                >
                  Edit Architecture Record
                </h2>
              </div>
              <button
                type="button"
                onClick={closeEditor}
                aria-label="Close editor"
                className="p-2 text-ink-secondary hover:text-ink hover:bg-raised rounded-lg min-h-[44px] min-w-[44px] flex items-center justify-center"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <form
              onSubmit={handleSave}
              className="flex-1 overflow-y-auto p-6 space-y-5"
            >
              {editError && (
                <div
                  role="alert"
                  className="ds-alert-red p-3 text-xs flex items-center gap-2"
                >
                  <AlertIcon tone="red" />
                  <span className="text-ink">{editError}</span>
                </div>
              )}

              <div className="space-y-1.5">
                <label
                  htmlFor="edit-agent-name"
                  className="block text-xs font-semibold text-ink-secondary"
                >
                  Name
                </label>
                <input
                  id="edit-agent-name"
                  type="text"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  required
                  className="ds-input w-full px-3 py-2 text-sm min-h-[44px]"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="edit-agent-desc"
                  className="block text-xs font-semibold text-ink-secondary"
                >
                  Scope Description
                </label>
                <textarea
                  id="edit-agent-desc"
                  rows={4}
                  value={editDesc}
                  onChange={(e) => setEditDesc(e.target.value)}
                  required
                  className="ds-input w-full px-3 py-2 text-sm"
                />
              </div>

              <div className="pt-4 border-t border-subtle flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={closeEditor}
                  className="ds-btn-secondary px-4 py-2 text-sm font-medium min-h-[44px]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="ds-btn-primary px-4 py-2 text-sm font-medium min-h-[44px]"
                >
                  {saving ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
