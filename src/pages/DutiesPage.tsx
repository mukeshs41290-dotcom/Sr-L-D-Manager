import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Pencil, RotateCcw, Search, X } from 'lucide-react';
import type {
  AgentRecord,
  ApprovalLevel,
  DemoRoleId,
  DutyMode,
  DutyRecord,
  DutySummary,
} from '../../shared/types.ts';
import {
  APPROVAL_LEVELS,
  DUTY_MODES,
  LEVEL_DESCRIPTIONS,
  MODE_DESCRIPTIONS,
} from '../../shared/types.ts';
import {
  fetchAgents,
  fetchDuties,
  resetDutiesBaseline,
  updateDuty,
} from '../lib/api.ts';
import {
  AlertIcon,
  ApprovalLevelBadge,
  StatusBadge,
} from '../components/ThemePrimitives.tsx';

interface DutiesPageProps {
  demoRole: DemoRoleId;
  initialWorkerFilter?: string;
  onClearInitialWorkerFilter?: () => void;
}

function renderModeBadge(mode: DutyMode) {
  switch (mode) {
    case 'AUTO':
      return <StatusBadge tone="green" label="AUTO" icon="check" />;
    case 'DRAFT':
      return <StatusBadge tone="neutral" label="DRAFT" icon="draft" />;
    case 'ASSIST':
      return <StatusBadge tone="amber" label="ASSIST" icon="clock" />;
  }
}

export function DutiesPage({
  demoRole,
  initialWorkerFilter,
  onClearInitialWorkerFilter,
}: DutiesPageProps) {
  const [duties, setDuties] = useState<DutyRecord[]>([]);
  const [agents, setAgents] = useState<AgentRecord[]>([]);
  const [overallSummary, setOverallSummary] = useState<DutySummary | null>(null);
  const [filteredSummary, setFilteredSummary] = useState<DutySummary | null>(null);

  const [workerFilter, setWorkerFilter] = useState<string>(
    initialWorkerFilter || 'ALL'
  );
  const [modeFilter, setModeFilter] = useState<string>('ALL');
  const [levelFilter, setLevelFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');

  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  // Edit drawer state
  const [editingDuty, setEditingDuty] = useState<DutyRecord | null>(null);
  const [editOwner, setEditOwner] = useState<string>('');
  const [editMode, setEditMode] = useState<DutyMode>('DRAFT');
  const [editLevel, setEditLevel] = useState<ApprovalLevel>('L1');
  const [editText, setEditText] = useState<string>('');
  const [saving, setSaving] = useState<boolean>(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [resetting, setResetting] = useState<boolean>(false);

  useEffect(() => {
    if (initialWorkerFilter) {
      setWorkerFilter(initialWorkerFilter);
      onClearInitialWorkerFilter?.();
    }
  }, [initialWorkerFilter, onClearInitialWorkerFilter]);

  const workers = useMemo(
    () => agents.filter((a) => a.kind === 'worker'),
    [agents]
  );

  const workerNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const w of workers) {
      map.set(w.id, w.name);
    }
    return map;
  }, [workers]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [dutiesRes, agentsRes] = await Promise.all([
        fetchDuties({
          worker: workerFilter,
          mode: modeFilter,
          level: levelFilter,
          q: searchQuery,
        }),
        fetchAgents(),
      ]);
      setDuties(dutiesRes.duties);
      setOverallSummary(dutiesRes.overallSummary);
      setFilteredSummary(dutiesRes.filteredSummary);
      setAgents(agentsRes.agents);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to load duty register.'
      );
    } finally {
      setLoading(false);
    }
  }, [workerFilter, modeFilter, levelFilter, searchQuery]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadData();
    }, 80);
    return () => window.clearTimeout(timer);
  }, [loadData]);

  const hasActiveFilters =
    workerFilter !== 'ALL' ||
    modeFilter !== 'ALL' ||
    levelFilter !== 'ALL' ||
    searchQuery.trim().length > 0;

  const clearFilters = () => {
    setWorkerFilter('ALL');
    setModeFilter('ALL');
    setLevelFilter('ALL');
    setSearchQuery('');
  };

  const canCurrentRoleEditDuty = (duty: DutyRecord): boolean => {
    if (demoRole === 'viewer') return false;
    if (demoRole === 'head_of_ld') return true;
    return duty.level === 'L0' || duty.level === 'L1';
  };

  const openEditor = (duty: DutyRecord) => {
    setEditingDuty(duty);
    setEditOwner(duty.owner);
    setEditMode(duty.mode);
    setEditLevel(duty.level);
    setEditText(duty.duty);
    setEditError(null);
  };

  const closeEditor = () => {
    setEditingDuty(null);
    setEditError(null);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingDuty) return;
    setSaving(true);
    setEditError(null);
    setStatusMessage(null);
    try {
      await updateDuty(
        editingDuty.id,
        {
          owner: editOwner,
          mode: editMode,
          level: editLevel,
          duty: editText,
        },
        demoRole
      );
      setStatusMessage(`Saved changes to ${editingDuty.id}.`);
      closeEditor();
      await loadData();
    } catch (err) {
      setEditError(
        err instanceof Error ? err.message : 'Unable to save duty update.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleResetBaseline = async () => {
    setResetting(true);
    setError(null);
    setStatusMessage(null);
    try {
      await resetDutiesBaseline(demoRole);
      setStatusMessage(
        'Duty register restored to the 32-duty baseline specification.'
      );
      await loadData();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to reset duty register.'
      );
    } finally {
      setResetting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
            <span>Editable reference data</span>
            <span aria-hidden="true">·</span>
            <span>Fictional sample data</span>
            <span aria-hidden="true">·</span>
            <span>1 primary owner per duty</span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-ink">
            Duty Register
          </h1>
          <p className="text-sm text-ink-secondary max-w-2xl">
            Filter the 32 Senior L&amp;D Manager duties by primary worker owner,
            operating mode, or approval level. All counts are calculated on the
            server by S2.
          </p>
        </div>

        {demoRole === 'head_of_ld' && (
          <button
            type="button"
            onClick={handleResetBaseline}
            disabled={resetting}
            className="ds-btn-secondary inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium whitespace-nowrap shrink-0 min-h-[44px]"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{resetting ? 'Resetting...' : 'Reset Baseline'}</span>
          </button>
        )}
      </div>

      {/* S2 Server Summary Strip */}
      <section
        aria-label="Duty register counts"
        className="ds-card grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-subtle overflow-hidden"
      >
        <div className="px-5 py-4">
          <p className="text-xs text-ink-muted">Showing / Total</p>
          <p className="mt-1 font-mono text-xl font-bold text-ink tabular-nums">
            {filteredSummary ? filteredSummary.totalDuties : '—'}
            <span className="text-ink-muted font-normal">
              {' '}
              / {overallSummary ? overallSummary.totalDuties : '32'}
            </span>
          </p>
        </div>
        <div className="px-5 py-4">
          <p className="text-xs text-ink-muted">By Mode (Filtered)</p>
          <p className="mt-1 font-mono text-xs text-ink-secondary tabular-nums space-x-2">
            <span>AUTO {filteredSummary?.byMode.AUTO ?? 0}</span>
            <span className="text-ink-muted">·</span>
            <span>DRAFT {filteredSummary?.byMode.DRAFT ?? 0}</span>
            <span className="text-ink-muted">·</span>
            <span>ASSIST {filteredSummary?.byMode.ASSIST ?? 0}</span>
          </p>
        </div>
        <div className="px-5 py-4">
          <p className="text-xs text-ink-muted">By Level (Filtered)</p>
          <p className="mt-1 font-mono text-xs text-ink-secondary tabular-nums space-x-2">
            <span>L0 {filteredSummary?.byLevel.L0 ?? 0}</span>
            <span className="text-ink-muted">·</span>
            <span>L1 {filteredSummary?.byLevel.L1 ?? 0}</span>
            <span className="text-ink-muted">·</span>
            <span>L2 {filteredSummary?.byLevel.L2 ?? 0}</span>
            <span className="text-ink-muted">·</span>
            <span>L3 {filteredSummary?.byLevel.L3 ?? 0}</span>
          </p>
        </div>
        <div className="px-5 py-4">
          <p className="text-xs text-ink-muted">Edit Permission</p>
          <p className="mt-1 text-xs font-medium text-ink">
            {demoRole === 'head_of_ld'
              ? 'Head of L&D (All levels)'
              : demoRole === 'ld_manager'
                ? 'L&D Manager (L0–L1)'
                : 'Viewer (Read-only)'}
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
            className="text-ink-secondary hover:text-ink p-1.5 rounded-lg min-h-[36px] min-w-[36px] flex items-center justify-center"
            aria-label="Dismiss message"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="ds-alert-red px-4 py-3 text-sm flex items-center gap-2.5"
        >
          <AlertIcon tone="red" />
          <span className="text-ink">{error}</span>
        </div>
      )}

      {/* Filter Controls */}
      <section aria-label="Duty filters" className="ds-card p-4 sm:p-5 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
          {/* Search Input */}
          <div className="md:col-span-5">
            <label
              htmlFor="duty-search"
              className="block text-xs font-medium text-ink-secondary mb-1.5"
            >
              Search duty or ID
            </label>
            <div className="relative">
              <Search
                className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                id="duty-search"
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="e.g. D06, competency, LMS, budget..."
                className="ds-input w-full pl-9 pr-3 py-2 text-sm min-h-[44px]"
              />
            </div>
          </div>

          {/* Worker Owner Select */}
          <div className="md:col-span-7">
            <label
              htmlFor="worker-filter"
              className="block text-xs font-medium text-ink-secondary mb-1.5"
            >
              Worker (Primary Owner)
            </label>
            <select
              id="worker-filter"
              value={workerFilter}
              onChange={(e) => setWorkerFilter(e.target.value)}
              className="ds-input w-full px-3 py-2 text-sm min-h-[44px]"
            >
              <option value="ALL">
                All workers ({overallSummary?.totalDuties ?? 32} duties)
              </option>
              {workers.map((worker) => {
                const count = overallSummary?.byOwner[worker.id] ?? 0;
                return (
                  <option key={worker.id} value={worker.id}>
                    {worker.id} — {worker.name} ({count})
                  </option>
                );
              })}
            </select>
          </div>
        </div>

        {/* Mode & Level Segmented Filter Controls */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pt-3 border-t border-subtle">
          <div className="flex flex-wrap items-center gap-4">
            {/* Mode filter */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-ink-secondary whitespace-nowrap">
                Mode
              </span>
              <div
                role="group"
                aria-label="Filter by mode"
                className="inline-flex flex-wrap items-center p-1 bg-chrome rounded-lg border border-subtle"
              >
                {(['ALL', ...DUTY_MODES] as const).map((mode) => {
                  const active = modeFilter === mode;
                  return (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setModeFilter(mode)}
                      aria-pressed={active}
                      className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 min-h-[36px] ${
                        active
                          ? 'bg-primary text-white'
                          : 'text-ink-secondary hover:text-ink hover:bg-raised'
                      }`}
                    >
                      {mode === 'ALL' ? 'All' : mode}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Approval Level filter */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-ink-secondary whitespace-nowrap">
                Approval Level
              </span>
              <div
                role="group"
                aria-label="Filter by approval level"
                className="inline-flex flex-wrap items-center p-1 bg-chrome rounded-lg border border-subtle"
              >
                {(['ALL', ...APPROVAL_LEVELS] as const).map((level) => {
                  const active = levelFilter === level;
                  return (
                    <button
                      key={level}
                      type="button"
                      onClick={() => setLevelFilter(level)}
                      aria-pressed={active}
                      className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 min-h-[36px] ${
                        active
                          ? 'bg-primary text-white'
                          : 'text-ink-secondary hover:text-ink hover:bg-raised'
                      }`}
                    >
                      {level === 'ALL' ? 'All' : level}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="text-xs font-medium text-accent hover:underline self-start lg:self-auto whitespace-nowrap py-1 min-h-[36px]"
            >
              Clear filters
            </button>
          )}
        </div>
      </section>

      {/* Duty Register Table (Desktop) & Structured Rows (Mobile) */}
      <section className="ds-card overflow-hidden">
        {loading ? (
          <div className="divide-y divide-subtle">
            {Array.from({ length: 8 }).map((_, idx) => (
              <div key={idx} className="px-6 py-3.5 flex items-center gap-4">
                <div className="h-4 w-10 bg-raised rounded" />
                <div className="h-4 flex-1 bg-raised rounded" />
                <div className="h-4 w-40 bg-raised rounded hidden md:block" />
                <div className="h-4 w-16 bg-raised rounded" />
              </div>
            ))}
          </div>
        ) : duties.length === 0 ? (
          <div className="px-6 py-12 text-center space-y-3">
            <p className="text-sm font-medium text-ink">
              No duties match the current filter selection.
            </p>
            <p className="text-xs text-ink-muted">
              {workerFilter === 'W11'
                ? 'W11 (Quality Reviewer) checks draft outputs across duties via M0 and holds 0 primary duties in the baseline register.'
                : levelFilter === 'L3'
                  ? 'No baseline duties are permanently assigned L3; L3 is triggered for immediate escalation events.'
                  : 'Adjust or clear filters to inspect all 32 registered duties.'}
            </p>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="ds-btn-primary inline-flex items-center px-4 py-2 text-xs font-medium min-h-[44px]"
              >
                Clear Filters
              </button>
            )}
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="ds-table">
                <thead>
                  <tr>
                    <th className="py-3 pl-6 pr-3 w-20">ID</th>
                    <th className="py-3 px-3">Duty</th>
                    <th className="py-3 px-3 w-64">Primary Owner</th>
                    <th className="py-3 px-3 w-28">Mode</th>
                    <th className="py-3 px-3 w-28">Level</th>
                    <th className="py-3 pl-3 pr-6 w-24 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="text-sm">
                  {duties.map((duty) => {
                    const ownerName = workerNameById.get(duty.owner) ?? 'Unknown';
                    const editable = canCurrentRoleEditDuty(duty);
                    return (
                      <tr key={duty.id}>
                        <td className="py-3 pl-6 pr-3 font-mono text-xs font-semibold text-ink tabular-nums align-top">
                          {duty.id}
                        </td>
                        <td className="py-3 px-3 text-ink align-top">
                          {duty.duty}
                        </td>
                        <td className="py-3 px-3 text-xs text-ink-secondary align-top">
                          <span className="font-mono font-semibold text-accent">
                            {duty.owner}
                          </span>
                          <span className="mx-1.5 text-ink-muted" aria-hidden="true">
                            ·
                          </span>
                          <span>{ownerName}</span>
                        </td>
                        <td className="py-3 px-3 align-top">
                          {renderModeBadge(duty.mode)}
                        </td>
                        <td className="py-3 px-3 align-top">
                          <ApprovalLevelBadge level={duty.level} />
                        </td>
                        <td className="py-3 pl-3 pr-6 text-right align-top">
                          <button
                            type="button"
                            onClick={() => openEditor(duty)}
                            disabled={!editable}
                            title={
                              editable
                                ? `Edit ${duty.id}`
                                : demoRole === 'viewer'
                                  ? 'Viewer role is read-only'
                                  : 'Requires Head of L&D role for L2/L3 duties'
                            }
                            className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline disabled:text-ink-muted disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap min-h-[32px]"
                          >
                            <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Edit</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Stacked List */}
            <ul className="md:hidden divide-y divide-subtle">
              {duties.map((duty) => {
                const ownerName = workerNameById.get(duty.owner) ?? 'Unknown';
                const editable = canCurrentRoleEditDuty(duty);
                return (
                  <li key={duty.id} className="p-4 space-y-2.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <div className="flex flex-wrap items-center gap-2 font-mono">
                        <span className="font-semibold text-ink tabular-nums">
                          {duty.id}
                        </span>
                        {renderModeBadge(duty.mode)}
                        <ApprovalLevelBadge level={duty.level} />
                      </div>

                      <button
                        type="button"
                        onClick={() => openEditor(duty)}
                        disabled={!editable}
                        className="inline-flex items-center gap-1 text-xs font-medium text-accent disabled:text-ink-muted disabled:opacity-50 min-h-[44px] px-2"
                      >
                        <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Edit</span>
                      </button>
                    </div>

                    <p className="text-sm font-medium text-ink leading-snug">
                      {duty.duty}
                    </p>

                    <p className="text-xs text-ink-secondary">
                      <span className="font-mono font-semibold text-accent">
                        {duty.owner}
                      </span>
                      <span className="mx-1.5 text-ink-muted" aria-hidden="true">
                        ·
                      </span>
                      <span>{ownerName}</span>
                    </p>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </section>

      {/* Edit Duty Slide-Over */}
      {editingDuty && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-duty-title"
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
                  {editingDuty.id} · Reference Data
                </p>
                <h2
                  id="edit-duty-title"
                  className="text-base font-semibold text-ink"
                >
                  Edit Duty Record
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
              onSubmit={handleSaveEdit}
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
                  htmlFor="edit-duty-text"
                  className="block text-xs font-semibold text-ink-secondary"
                >
                  Duty Description
                </label>
                <textarea
                  id="edit-duty-text"
                  rows={3}
                  value={editText}
                  onChange={(e) => setEditText(e.target.value)}
                  required
                  className="ds-input w-full px-3 py-2 text-sm"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="edit-duty-owner"
                  className="block text-xs font-semibold text-ink-secondary"
                >
                  Primary Owner (Exactly One Worker)
                </label>
                <select
                  id="edit-duty-owner"
                  value={editOwner}
                  onChange={(e) => setEditOwner(e.target.value)}
                  className="ds-input w-full px-3 py-2 text-sm min-h-[44px]"
                >
                  {workers.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.id} — {w.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="edit-duty-mode"
                  className="block text-xs font-semibold text-ink-secondary"
                >
                  Operating Mode
                </label>
                <select
                  id="edit-duty-mode"
                  value={editMode}
                  onChange={(e) => setEditMode(e.target.value as DutyMode)}
                  className="ds-input w-full px-3 py-2 text-sm min-h-[44px]"
                >
                  {DUTY_MODES.map((m) => (
                    <option key={m} value={m}>
                      {m} — {MODE_DESCRIPTIONS[m]}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="edit-duty-level"
                  className="block text-xs font-semibold text-ink-secondary"
                >
                  Approval Level
                </label>
                <select
                  id="edit-duty-level"
                  value={editLevel}
                  onChange={(e) => setEditLevel(e.target.value as ApprovalLevel)}
                  className="ds-input w-full px-3 py-2 text-sm min-h-[44px]"
                >
                  {APPROVAL_LEVELS.map((l) => (
                    <option key={l} value={l}>
                      {l} — {LEVEL_DESCRIPTIONS[l].approver}
                    </option>
                  ))}
                </select>
                {demoRole === 'ld_manager' && (
                  <p className="text-xs text-ink-muted">
                    L&amp;D Manager role may assign L0 or L1. Escalating to L2 or
                    L3 requires Head of L&amp;D.
                  </p>
                )}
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
