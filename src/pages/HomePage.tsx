import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  Clock,
  Play,
  RefreshCw,
  Save,
  X,
} from 'lucide-react';
import type {
  DemoRoleId,
  DutySummary,
  SystemSettings,
  TriggerId,
  ValidationResult,
} from '../../shared/types.ts';
import {
  APPROVAL_LEVELS,
  LEVEL_DESCRIPTIONS,
} from '../../shared/types.ts';
import {
  executeTriggerRun,
  fetchHomeOverview,
  fetchSettings,
  fetchSummary,
  updateSettings,
  type HomeOverviewResponse,
} from '../lib/api.ts';
import type { NavSectionId } from '../components/AppShell.tsx';
import {
  AlertIcon,
  ApprovalLevelBadge,
  StatusBadge,
} from '../components/ThemePrimitives.tsx';

interface HomePageProps {
  demoRole: DemoRoleId;
  onNavigate: (section: NavSectionId) => void;
}

const SCHEDULED_RUN_BUTTONS: Array<{
  trigger: TriggerId;
  label: string;
  cadence: string;
  description: string;
}> = [
  {
    trigger: 'daily_open',
    label: 'Daily Open',
    cadence: '08:30',
    description: 'Plan the day, check escalations, LMS health & compliance',
  },
  {
    trigger: 'daily_close',
    label: 'Daily Close',
    cadence: '17:15',
    description: 'Check completed items, overdue approvals & tomorrow priorities',
  },
  {
    trigger: 'weekly',
    label: 'Weekly',
    cadence: 'Mon',
    description: 'Team capacity, delivery schedule, tickets & KPI pulse',
  },
  {
    trigger: 'monthly',
    label: 'Monthly',
    cadence: 'Month-end',
    description: 'Dashboard, budget variance, compliance audit & vendor review',
  },
  {
    trigger: 'quarterly',
    label: 'Quarterly',
    cadence: 'QBR',
    description: 'Business review, ROI evaluation, capability gaps & succession',
  },
  {
    trigger: 'annual',
    label: 'Annual',
    cadence: 'FY Plan',
    description: 'Annual learning strategy, roadmap & budget proposal',
  },
];

function formatShortTime(iso: string): string {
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

export function HomePage({ demoRole, onNavigate }: HomePageProps) {
  const [overview, setOverview] = useState<HomeOverviewResponse | null>(null);
  const [summary, setSummary] = useState<DutySummary | null>(null);
  const [validation, setValidation] = useState<ValidationResult | null>(null);
  const [settings, setSettings] = useState<SystemSettings | null>(null);
  const [modelInput, setModelInput] = useState('');

  const [loading, setLoading] = useState(true);
  const [runningTrigger, setRunningTrigger] = useState<TriggerId | null>(null);
  const [savingModel, setSavingModel] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [modelMessage, setModelMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [overviewRes, summaryRes, settingsRes] = await Promise.all([
        fetchHomeOverview(demoRole),
        fetchSummary(),
        fetchSettings(),
      ]);
      setOverview(overviewRes);
      setSummary(summaryRes.summary);
      setValidation(summaryRes.validation);
      setSettings(settingsRes.settings);
      setModelInput(settingsRes.settings.geminiModel);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to load home command centre.'
      );
    } finally {
      setLoading(false);
    }
  }, [demoRole]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleRunTrigger = async (trigger: TriggerId, label: string) => {
    setRunningTrigger(trigger);
    setError(null);
    setStatusMessage(null);
    try {
      const res = await executeTriggerRun({ trigger }, demoRole);
      setStatusMessage(
        `${label} completed (${res.run.run_id}) — ${res.run.dispatched_workers.length} worker(s) dispatched, ${res.run.model_calls_made ?? 0} model call(s). Pack status: ${res.run.pack_approval_status ?? 'Draft'}.`
      );
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : `Failed to run ${label}.`);
    } finally {
      setRunningTrigger(null);
    }
  };

  const handleSaveModel = async (e: React.FormEvent) => {
    e.preventDefault();
    setModelMessage(null);
    setError(null);
    setSavingModel(true);
    try {
      const res = await updateSettings({ geminiModel: modelInput }, demoRole);
      setSettings(res.settings);
      setModelInput(res.settings.geminiModel);
      setModelMessage('Model setting saved on server.');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to save model setting.'
      );
    } finally {
      setSavingModel(false);
    }
  };

  const controls = overview?.controls;
  const runDisabled =
    demoRole === 'viewer' ||
    Boolean(controls?.systemPaused) ||
    runningTrigger !== null;

  return (
    <div className="space-y-8">
      {/* Page Header */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
          <span className="font-semibold text-ink">
            Fictional sample data
          </span>
          <span aria-hidden="true">·</span>
          <span>Multi-site retail organisation</span>
          <span aria-hidden="true">·</span>
          <span>
            {controls?.demoMode
              ? 'Demo mode active (0 model calls)'
              : `Live Gemini mode (${controls?.geminiModel ?? settings?.geminiModel ?? 'configured'})`}
          </span>
          {controls?.systemPaused && (
            <>
              <span aria-hidden="true">·</span>
              <StatusBadge tone="red" label="System Paused" icon="pause" />
            </>
          )}
        </div>

        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="max-w-3xl space-y-1.5">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-ink">
              Senior L&amp;D Manager Command Centre
            </h1>
            <p className="text-sm text-ink-secondary leading-relaxed">
              Run scheduled operating cycles, review L3 escalations first, track
              today&apos;s hourly plan and priorities, and route every draft
              through W11 quality review before human approval.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('programmes')}
              className="ds-btn-primary inline-flex items-center gap-2 px-4 py-2 text-sm font-medium whitespace-nowrap min-h-[44px]"
            >
              <span>New Programme Workflow</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('approvals')}
              className="ds-btn-secondary inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium whitespace-nowrap min-h-[44px]"
            >
              <span>
                Approvals ({overview ? overview.pendingApprovalsCount : '—'})
              </span>
            </button>
          </div>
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
            aria-label="Dismiss status message"
            className="p-1.5 text-ink-secondary hover:text-ink rounded-lg shrink-0 min-h-[36px] min-w-[36px] flex items-center justify-center"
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
            onClick={() => void loadAll()}
            className="ds-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium whitespace-nowrap min-h-[36px]"
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Retry</span>
          </button>
        </div>
      )}

      {/* Scheduled Trigger Run Bar (All 6 Cadences) */}
      <section aria-label="Scheduled runs" className="ds-card overflow-hidden">
        <div className="px-6 py-4 border-b border-subtle flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-ink">
              Scheduled Operating Cycles (Connected to Real Workers W01–W11)
            </h2>
            <p className="text-xs text-ink-muted">
              Every run builds a Draft M0 manager pack and queues L1/L2 outputs
              for W11 quality review and human approval.
            </p>
          </div>
          {demoRole === 'viewer' && (
            <span className="text-xs text-ink-muted">
              Viewer role is read-only — switch role to run cycles
            </span>
          )}
        </div>

        <div className="p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {SCHEDULED_RUN_BUTTONS.map((item) => {
            const isRunning = runningTrigger === item.trigger;
            return (
              <button
                key={item.trigger}
                type="button"
                onClick={() => void handleRunTrigger(item.trigger, item.label)}
                disabled={runDisabled}
                className="ds-card ds-card-interactive text-left p-4 bg-chrome hover:bg-raised disabled:opacity-55 disabled:cursor-not-allowed flex flex-col justify-between gap-2 min-h-[92px]"
              >
                <div className="flex items-center justify-between gap-2 w-full">
                  <span className="text-sm font-semibold text-ink flex items-center gap-2">
                    <Play
                      className={`w-3.5 h-3.5 shrink-0 ${
                        isRunning ? 'text-accent animate-pulse' : 'text-accent'
                      }`}
                      aria-hidden="true"
                    />
                    <span>{isRunning ? `Running ${item.label}...` : item.label}</span>
                  </span>
                  <span className="font-mono text-xs text-ink-muted tabular-nums whitespace-nowrap">
                    {item.cadence}
                  </span>
                </div>
                <p className="text-xs text-ink-secondary leading-snug">
                  {item.description}
                </p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Operational KPI & Queue Strip (Featured Executive Cards) */}
      <section aria-label="Operational overview totals">
        {loading || !overview ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {[0, 1, 2, 3].map((idx) => (
              <div key={idx} className="ds-card-featured p-5 space-y-2.5">
                <div className="h-3 w-28 bg-raised rounded" />
                <div className="h-7 w-20 bg-raised rounded" />
                <div className="h-3 w-32 bg-raised rounded" />
              </div>
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="ds-card-featured p-5 flex flex-col justify-between gap-2">
              <p className="text-xs text-ink-muted">S2 KPI Status (L01–L12)</p>
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                <StatusBadge
                  tone="green"
                  label={`${overview.statusCounts.green} Green`}
                  icon="check"
                />
                <StatusBadge
                  tone="amber"
                  label={`${overview.statusCounts.amber} Amber`}
                  icon="clock"
                />
                <StatusBadge
                  tone="red"
                  label={`${overview.statusCounts.red} Red`}
                  icon="alert"
                />
                <StatusBadge
                  tone="neutral"
                  label={`${overview.statusCounts.blocked} Blocked`}
                  icon="draft"
                />
              </div>
              <button
                type="button"
                onClick={() => onNavigate('dashboard')}
                className="text-xs font-medium text-accent hover:underline self-start pt-1 min-h-[32px]"
              >
                Open S2 Dashboard
              </button>
            </div>

            <div className="ds-card-featured p-5 flex flex-col justify-between gap-1.5">
              <p className="text-xs text-ink-muted">Pending Approvals (S3)</p>
              <p className="font-mono text-3xl font-bold text-accent tabular-nums">
                {overview.pendingApprovalsCount}
              </p>
              <button
                type="button"
                onClick={() => onNavigate('approvals')}
                className="text-xs font-medium text-accent hover:underline self-start min-h-[32px]"
              >
                Review approval queue
              </button>
            </div>

            <div className="ds-card-featured p-5 flex flex-col justify-between gap-1.5">
              <p className="text-xs text-ink-muted">Active Programme Workflows</p>
              <p className="font-mono text-3xl font-bold text-ink tabular-nums">
                {overview.activeProgrammeWorkflows}
              </p>
              <button
                type="button"
                onClick={() => onNavigate('programmes')}
                className="text-xs font-medium text-accent hover:underline self-start min-h-[32px]"
              >
                Manage 3-gate pipeline
              </button>
            </div>

            <div className="ds-card-featured p-5 flex flex-col justify-between gap-1.5">
              <p className="text-xs text-ink-muted">Active Escalations (L3)</p>
              <p
                className={`font-mono text-3xl font-bold tabular-nums ${
                  overview.escalations.length > 0
                    ? 'text-status-red'
                    : 'text-status-green'
                }`}
              >
                {overview.escalations.length}
              </p>
              <p className="text-xs text-ink-secondary">
                {overview.escalations.length > 0
                  ? 'Human action required first'
                  : 'No active L3 halts'}
              </p>
            </div>
          </div>
        )}
      </section>

      {/* Escalations Section (L3 First) */}
      <section
        aria-label="Escalations"
        className={`ds-card overflow-hidden ${
          overview && overview.escalations.length > 0
            ? 'border-[var(--status-red-border)]'
            : ''
        }`}
      >
        <div
          className={`px-6 py-4 border-b border-subtle flex flex-wrap items-center justify-between gap-2 ${
            overview && overview.escalations.length > 0
              ? 'bg-[var(--status-red-tint)]'
              : ''
          }`}
        >
          <div className="flex items-center gap-2">
            <AlertTriangle
              className={`w-4 h-4 shrink-0 ${
                overview && overview.escalations.length > 0
                  ? 'text-status-red'
                  : 'text-ink-muted'
              }`}
              aria-hidden="true"
            />
            <h2 className="text-sm font-semibold text-ink">
              Escalations (L3 First — Stop and Alert Human)
            </h2>
          </div>
          <span className="font-mono text-xs text-ink-secondary tabular-nums">
            {overview ? `${overview.escalations.length} item(s)` : 'Loading...'}
          </span>
        </div>

        {loading || !overview ? (
          <div className="p-6 space-y-2.5">
            <div className="h-5 w-2/3 bg-raised rounded" />
            <div className="h-5 w-1/2 bg-raised rounded" />
          </div>
        ) : overview.escalations.length === 0 ? (
          <div className="p-6 text-sm text-ink-secondary flex flex-wrap items-center justify-between gap-3">
            <span>
              No active L3 escalations. Legal, safety, privacy, and misconduct
              triggers appear here immediately and halt automated action.
            </span>
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="text-xs font-medium text-accent hover:underline whitespace-nowrap min-h-[36px]"
            >
              Simulate event trigger in Reports
            </button>
          </div>
        ) : (
          <ul className="divide-y divide-subtle">
            {overview.escalations.map((esc, idx) => (
              <li key={idx} className="px-6 py-4 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
                  <ApprovalLevelBadge level={esc.level} />
                  <span className="text-ink-muted">·</span>
                  <span className="text-ink font-semibold">
                    {esc.category}
                  </span>
                  <span className="text-ink-muted">·</span>
                  <span className="text-ink-secondary">
                    Agent action taken:{' '}
                    <strong className="text-ink">
                      {esc.action_taken.toUpperCase()}
                    </strong>
                  </span>
                </div>
                <p className="text-sm font-medium text-ink">{esc.summary}</p>
                <p className="text-xs text-ink-secondary">
                  Human review and action required before proceeding.
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Main Workspace Grid: Top Priorities (Left) + Hourly Plan 08:30-17:15 (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Top Priorities */}
        <section
          aria-label="Top priorities"
          className="lg:col-span-7 ds-card overflow-hidden"
        >
          <div className="px-6 py-4 border-b border-subtle flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-ink">
                Top Priorities
              </h2>
              <p className="text-xs text-ink-muted">
                {overview?.latestRun
                  ? `From latest M0 run ${overview.latestRun.run_id} (${overview.latestRun.trigger}) · ${formatShortTime(overview.latestRun.completed_at)}`
                  : 'Run Daily Open or Weekly to generate prioritised actions'}
              </p>
            </div>
            {overview?.latestRun && (
              <button
                type="button"
                onClick={() => onNavigate('reports')}
                className="text-xs font-medium text-accent hover:underline whitespace-nowrap min-h-[36px]"
              >
                Open pack ({overview.latestRun.pack_approval_status ?? 'Draft'})
              </button>
            )}
          </div>

          {loading || !overview ? (
            <div className="p-6 space-y-3">
              {[0, 1, 2].map((i) => (
                <div key={i} className="h-12 bg-raised rounded" />
              ))}
            </div>
          ) : overview.topPriorities.length === 0 ? (
            <div className="p-8 text-center space-y-3">
              <p className="text-sm text-ink-secondary">
                No manager priorities generated yet. Run{' '}
                <strong className="text-ink">Daily Open</strong> to collect S2
                metrics, compliance flags, and worker priorities.
              </p>
              <button
                type="button"
                onClick={() => void handleRunTrigger('daily_open', 'Daily Open')}
                disabled={runDisabled}
                className="ds-btn-primary inline-flex items-center gap-2 px-4 py-2 text-xs font-medium min-h-[44px]"
              >
                <Play className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Run Daily Open</span>
              </button>
            </div>
          ) : (
            <ol className="divide-y divide-subtle">
              {overview.topPriorities.map((pri) => (
                <li
                  key={`${pri.rank}-${pri.title}`}
                  className="px-6 py-4 flex items-start gap-4 hover:bg-raised/60 transition-colors"
                >
                  <span className="font-mono text-xs font-semibold text-accent tabular-nums pt-0.5 w-6 shrink-0">
                    #{pri.rank}
                  </span>
                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <p className="text-sm font-semibold text-ink">
                        {pri.title}
                      </p>
                      <span className="font-mono text-xs text-ink-muted tabular-nums whitespace-nowrap">
                        {pri.owner} · Due {pri.due_date}
                      </span>
                    </div>
                    <p className="text-xs text-ink-secondary leading-relaxed">
                      {pri.reason}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </section>

        {/* Hourly Plan (08:30 - 17:15) */}
        <section
          aria-label="Daily hourly plan"
          className="lg:col-span-5 ds-card overflow-hidden"
        >
          <div className="px-6 py-4 border-b border-subtle flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-ink-muted shrink-0" aria-hidden="true" />
              <h2 className="text-base font-semibold text-ink">
                Daily Hourly Plan
              </h2>
            </div>
            <span className="font-mono text-xs text-ink-muted tabular-nums">
              08:30 – 17:15
            </span>
          </div>

          {loading || !overview ? (
            <div className="p-6 space-y-2.5">
              {Array.from({ length: 6 }).map((_, idx) => (
                <div key={idx} className="h-6 bg-raised rounded" />
              ))}
            </div>
          ) : (
            <>
              <ul className="divide-y divide-subtle">
                {overview.hourlyPlan.map((slot) => (
                  <li
                    key={slot.time}
                    className="px-6 py-2.5 flex items-baseline gap-4 text-sm hover:bg-raised/60 transition-colors"
                  >
                    <span className="font-mono text-xs font-semibold text-accent tabular-nums w-12 shrink-0">
                      {slot.time}
                    </span>
                    <span className="text-xs text-ink-secondary leading-snug">
                      {slot.block}
                    </span>
                  </li>
                ))}
              </ul>
              <div className="px-6 py-3 border-t border-subtle bg-chrome text-xs text-ink-muted">
                Source: {overview.hourlyPlanSource}
              </div>
            </>
          )}
        </section>
      </div>

      {/* Foundation Register Totals & Governance Summary */}
      <section aria-label="Foundation summary" className="ds-card overflow-hidden">
        <div className="px-6 py-4 border-b border-subtle flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-ink">
            Foundation Register &amp; Approval Governance (D01–D32)
          </h2>
          <div className="flex flex-wrap items-center gap-3 text-xs">
            {validation ? (
              <StatusBadge
                tone={validation.valid ? 'green' : 'red'}
                label={
                  validation.valid
                    ? 'S1 validation: All records valid'
                    : `S1 validation: ${validation.issues.length} issue(s)`
                }
                icon={validation.valid ? 'check' : 'alert'}
              />
            ) : (
              <span className="text-ink-muted">Checking...</span>
            )}
            <button
              type="button"
              onClick={() => onNavigate('duties')}
              className="font-medium text-accent hover:underline whitespace-nowrap min-h-[36px]"
            >
              Open Duty Register
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-subtle border-b border-subtle">
          <div className="p-5 space-y-1">
            <p className="text-xs text-ink-muted">Registered Duties</p>
            <p className="font-mono text-2xl font-bold text-ink tabular-nums">
              {summary ? summary.totalDuties : '—'}
            </p>
            <p className="text-xs text-ink-muted">D01–D32 (1 owner each)</p>
          </div>
          <div className="p-5 space-y-1">
            <p className="text-xs text-ink-muted">Manager &amp; Workers</p>
            <p className="font-mono text-2xl font-bold text-ink tabular-nums">
              {summary
                ? `${summary.architectureCounts.managers} + ${summary.architectureCounts.workers}`
                : '—'}
            </p>
            <p className="text-xs text-ink-muted">M0 + W01 through W11</p>
          </div>
          <div className="p-5 space-y-1">
            <p className="text-xs text-ink-muted">Deterministic Services</p>
            <p className="font-mono text-2xl font-bold text-ink tabular-nums">
              {summary ? summary.architectureCounts.services : '—'}
            </p>
            <p className="text-xs text-ink-muted">S1–S4 (code, not AI)</p>
          </div>
          <div className="p-5 space-y-1">
            <p className="text-xs text-ink-muted">Approval Levels</p>
            <p className="font-mono text-xs font-semibold text-ink tabular-nums pt-1">
              {summary
                ? APPROVAL_LEVELS.map(
                    (lvl) => `${lvl}: ${summary.byLevel[lvl]}`
                  ).join(' · ')
                : '—'}
            </p>
            <p className="text-xs text-ink-muted">
              {LEVEL_DESCRIPTIONS.L1.approver} / {LEVEL_DESCRIPTIONS.L2.approver}
            </p>
          </div>
        </div>

        {/* Server Gemini Model Setting */}
        <div className="p-6">
          <form
            onSubmit={handleSaveModel}
            className="flex flex-col md:flex-row md:items-end justify-between gap-4"
          >
            <div className="space-y-1 flex-1 max-w-xl">
              <label
                htmlFor="gemini-model-input"
                className="block text-sm font-semibold text-ink"
              >
                Server Gemini Model Setting
              </label>
              <p className="text-xs text-ink-muted">
                All Gemini API calls and keys stay server-side. Head of L&amp;D
                role required to edit.
              </p>
              <input
                id="gemini-model-input"
                type="text"
                value={modelInput}
                onChange={(e) => setModelInput(e.target.value)}
                disabled={demoRole !== 'head_of_ld' || savingModel}
                className="ds-input mt-1.5 w-full max-w-sm px-3 py-2 text-sm font-mono min-h-[44px]"
              />
              {modelMessage && (
                <p className="text-xs text-status-green flex items-center gap-1 pt-1">
                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{modelMessage}</span>
                </p>
              )}
            </div>

            <button
              type="submit"
              disabled={
                demoRole !== 'head_of_ld' ||
                savingModel ||
                !modelInput.trim() ||
                modelInput.trim() === settings?.geminiModel
              }
              className="ds-btn-primary inline-flex items-center gap-2 px-4 py-2 text-sm font-medium whitespace-nowrap min-h-[44px] shrink-0"
            >
              <Save className="w-4 h-4" aria-hidden="true" />
              <span>{savingModel ? 'Saving...' : 'Save Model'}</span>
            </button>
          </form>
        </div>
      </section>
    </div>
  );
}
