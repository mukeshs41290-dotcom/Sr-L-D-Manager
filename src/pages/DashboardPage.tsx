import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Pencil,
  RefreshCw,
  RotateCcw,
  Save,
  X,
} from 'lucide-react';
import type {
  AnalyticsSnapshot,
  DemoRoleId,
  KpiResult,
  OperationalDataset,
} from '../../shared/types.ts';
import {
  fetchAnalytics,
  fetchDataset,
  resetKpiConfigBaseline,
  updateCalculationRules,
  updateKpiTarget,
} from '../lib/api.ts';
import {
  AlertIcon,
  RagStatusBadge,
  StatusBadge,
} from '../components/ThemePrimitives.tsx';

interface DashboardPageProps {
  demoRole: DemoRoleId;
}

type InspectorTab = 'sites' | 'people' | 'months' | 'talent';
type KpiViewMode = 'cards' | 'table';

function formatKpiValue(value: number | null, unit: KpiResult['unit']): string {
  if (value === null) return '—';
  switch (unit) {
    case 'percent':
      return `${value.toFixed(1)}%`;
    case 'points':
      return `${value.toFixed(1)} pts`;
    case 'days':
      return `${value.toFixed(1)} days`;
    case 'hours_per_month':
      return `${value.toFixed(2)} hrs/mo`;
  }
}

function formatKpiTarget(kpi: KpiResult): string {
  if (
    kpi.direction === 'band' &&
    kpi.bandMin !== undefined &&
    kpi.bandMax !== undefined
  ) {
    return `${kpi.bandMin}–${kpi.bandMax}%`;
  }
  const suffix = kpi.direction === 'lower_is_better' ? ' (lower better)' : '';
  return `${formatKpiValue(kpi.target, kpi.unit)}${suffix}`;
}

export function DashboardPage({ demoRole }: DashboardPageProps) {
  const [snapshot, setSnapshot] = useState<AnalyticsSnapshot | null>(null);
  const [dataset, setDataset] = useState<OperationalDataset | null>(null);
  const [kpiView, setKpiView] = useState<KpiViewMode>('cards');
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('sites');
  const [hoveredMonth, setHoveredMonth] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  // KPI target editor state
  const [editingKpi, setEditingKpi] = useState<KpiResult | null>(null);
  const [targetInput, setTargetInput] = useState('');
  const [bandMinInput, setBandMinInput] = useState('');
  const [bandMaxInput, setBandMaxInput] = useState('');
  const [savingTarget, setSavingTarget] = useState(false);

  // Rules editor state
  const [greenMin, setGreenMin] = useState('100');
  const [amberMin, setAmberMin] = useState('90');
  const [l12GreenMin, setL12GreenMin] = useState('95');
  const [l12GreenMax, setL12GreenMax] = useState('105');
  const [l12AmberLow, setL12AmberLow] = useState('90');
  const [l12AmberHigh, setL12AmberHigh] = useState('110');
  const [savingRules, setSavingRules] = useState(false);
  const [resettingConfig, setResettingConfig] = useState(false);

  const syncRuleInputs = (snap: AnalyticsSnapshot) => {
    setGreenMin(String(snap.rules.greenAchievementMinPct));
    setAmberMin(String(snap.rules.amberAchievementMinPct));
    setL12GreenMin(String(snap.rules.l12GreenMinPct));
    setL12GreenMax(String(snap.rules.l12GreenMaxPct));
    setL12AmberLow(String(snap.rules.l12AmberLowMinPct));
    setL12AmberHigh(String(snap.rules.l12AmberHighMaxPct));
  };

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [snapRes, dataRes] = await Promise.all([
        fetchAnalytics(),
        fetchDataset(),
      ]);
      setSnapshot(snapRes);
      setDataset(dataRes);
      syncRuleInputs(snapRes);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to load S2 analytics.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const openKpiEditor = (kpi: KpiResult) => {
    setEditingKpi(kpi);
    setTargetInput(String(kpi.target));
    setBandMinInput(String(kpi.bandMin ?? 95));
    setBandMaxInput(String(kpi.bandMax ?? 105));
    setError(null);
  };

  const handleSaveKpiTarget = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingKpi) return;
    setSavingTarget(true);
    setError(null);
    setStatusMessage(null);
    try {
      const payload =
        editingKpi.direction === 'band'
          ? { bandMin: Number(bandMinInput), bandMax: Number(bandMaxInput) }
          : { target: Number(targetInput) };
      const res = await updateKpiTarget(editingKpi.id, payload, demoRole);
      setSnapshot(res.snapshot);
      syncRuleInputs(res.snapshot);
      setStatusMessage(
        `Updated target for ${editingKpi.id} (${editingKpi.name}).`
      );
      setEditingKpi(null);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to save KPI target.'
      );
    } finally {
      setSavingTarget(false);
    }
  };

  const handleSaveRules = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingRules(true);
    setError(null);
    setStatusMessage(null);
    try {
      const res = await updateCalculationRules(
        {
          greenAchievementMinPct: Number(greenMin),
          amberAchievementMinPct: Number(amberMin),
          l12GreenMinPct: Number(l12GreenMin),
          l12GreenMaxPct: Number(l12GreenMax),
          l12AmberLowMinPct: Number(l12AmberLow),
          l12AmberHighMaxPct: Number(l12AmberHigh),
        },
        demoRole
      );
      setSnapshot(res.snapshot);
      syncRuleInputs(res.snapshot);
      setStatusMessage(
        'Saved S2 calculation rules and recalculated all 12 KPIs.'
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to update calculation rules.'
      );
    } finally {
      setSavingRules(false);
    }
  };

  const handleResetConfig = async () => {
    setResettingConfig(true);
    setError(null);
    setStatusMessage(null);
    try {
      const res = await resetKpiConfigBaseline(demoRole);
      setSnapshot(res.snapshot);
      syncRuleInputs(res.snapshot);
      setStatusMessage(
        'KPI targets and proposed calculation rules restored to baseline.'
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to reset KPI configuration.'
      );
    } finally {
      setResettingConfig(false);
    }
  };

  const compliance = snapshot?.overdueCompliance;
  const budget = snapshot?.budgetSummary;

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
            <span className="font-semibold text-ink">
              {snapshot?.dataLabel ?? 'Fictional sample data'}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {snapshot?.organisationSetting ??
                'Multi-site retail organisation'}
            </span>
            <span aria-hidden="true">·</span>
            <span>All values equal S2 server engine</span>
            <span aria-hidden="true">·</span>
            <span>No combined overall score</span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-ink">
            L&amp;D KPI Dashboard (L01–L12)
          </h1>
          <p className="text-sm text-ink-secondary max-w-3xl">
            Every KPI card, 6-month trend, overdue compliance item, budget use
            figure, and programme ROI with its isolation method is computed
            deterministically by S2 on the server.
          </p>
        </div>

        {demoRole === 'head_of_ld' && (
          <button
            type="button"
            onClick={handleResetConfig}
            disabled={resettingConfig}
            className="ds-btn-secondary inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium whitespace-nowrap shrink-0 min-h-[44px]"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>
              {resettingConfig ? 'Resetting...' : 'Reset Targets & Rules'}
            </span>
          </button>
        )}
      </div>

      {/* Status Distribution Strip (No Combined Overall Score) */}
      <section
        aria-label="KPI status counts"
        className="ds-card grid grid-cols-2 lg:grid-cols-5 divide-y lg:divide-y-0 lg:divide-x divide-subtle overflow-hidden"
      >
        <div className="px-5 py-4">
          <p className="text-xs text-ink-muted">Green KPIs</p>
          <p className="mt-1 font-mono text-2xl font-bold text-status-green tabular-nums">
            {snapshot?.statusCounts.green ?? '—'}
          </p>
        </div>
        <div className="px-5 py-4">
          <p className="text-xs text-ink-muted">Amber KPIs</p>
          <p className="mt-1 font-mono text-2xl font-bold text-status-amber tabular-nums">
            {snapshot?.statusCounts.amber ?? '—'}
          </p>
        </div>
        <div className="px-5 py-4">
          <p className="text-xs text-ink-muted">Red KPIs</p>
          <p className="mt-1 font-mono text-2xl font-bold text-status-red tabular-nums">
            {snapshot?.statusCounts.red ?? '—'}
          </p>
        </div>
        <div className="px-5 py-4">
          <p className="text-xs text-ink-muted">Blocked KPIs</p>
          <p className="mt-1 font-mono text-2xl font-bold text-status-neutral tabular-nums">
            {snapshot?.statusCounts.blocked ?? '—'}
          </p>
        </div>
        <div className="px-5 py-4 col-span-2 lg:col-span-1">
          <p className="text-xs text-ink-muted">Persisted Sample Seed</p>
          <p className="mt-1 font-mono text-xs text-ink-secondary tabular-nums leading-relaxed">
            {snapshot
              ? `${snapshot.seedCounts.sites} sites · ${snapshot.seedCounts.people} people · ${snapshot.seedCounts.programmes} programmes · ${snapshot.seedCounts.months} months`
              : 'Loading...'}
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
            aria-label="Dismiss message"
            className="text-ink-secondary hover:text-ink p-1.5 rounded-lg shrink-0 min-h-[36px] min-w-[36px] flex items-center justify-center"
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

      {/* L01–L12 KPI Cards & Formula Table Switcher */}
      <section aria-label="L01 to L12 KPI Scorecard" className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-ink">
              L01–L12 KPI Scorecard (Colour + Text Status)
            </h2>
            <p className="text-xs text-ink-muted">
              All 12 KPIs match S2 server outputs verbatim. Missing inputs show
              as Blocked with reason.
            </p>
          </div>
          <div
            role="group"
            aria-label="KPI view mode"
            className="inline-flex items-center p-1 bg-chrome rounded-lg border border-subtle self-start gap-0.5"
          >
            <button
              type="button"
              onClick={() => setKpiView('cards')}
              aria-pressed={kpiView === 'cards'}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap min-h-[36px] ${
                kpiView === 'cards'
                  ? 'bg-primary text-white'
                  : 'text-ink-secondary hover:text-ink hover:bg-raised'
              }`}
            >
              KPI Cards (12)
            </button>
            <button
              type="button"
              onClick={() => setKpiView('table')}
              aria-pressed={kpiView === 'table'}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap min-h-[36px] ${
                kpiView === 'table'
                  ? 'bg-primary text-white'
                  : 'text-ink-secondary hover:text-ink hover:bg-raised'
              }`}
            >
              Formula Table
            </button>
          </div>
        </div>

        {loading || !snapshot ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {Array.from({ length: 12 }).map((_, idx) => (
              <div key={idx} className="ds-card-featured h-44 p-5 space-y-3">
                <div className="h-3 w-20 bg-raised rounded" />
                <div className="h-8 w-24 bg-raised rounded" />
                <div className="h-3 w-full bg-raised rounded" />
              </div>
            ))}
          </div>
        ) : kpiView === 'cards' ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {snapshot.kpis.map((kpi) => (
              <article
                key={kpi.id}
                className="ds-card-featured ds-card-interactive p-5 flex flex-col justify-between gap-3"
              >
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
                    <span className="font-semibold text-ink-secondary tabular-nums">
                      {kpi.id} · {kpi.owner}
                    </span>
                    <RagStatusBadge status={kpi.status} />
                  </div>

                  <h3 className="text-sm font-semibold text-ink leading-snug">
                    {kpi.name}
                  </h3>

                  <p className="font-mono text-3xl font-bold text-ink tabular-nums tracking-tight">
                    {kpi.actual !== null
                      ? formatKpiValue(kpi.actual, kpi.unit)
                      : 'Blocked'}
                  </p>
                </div>

                <div className="space-y-1.5 pt-3 border-t border-subtle text-xs">
                  <div className="flex items-center justify-between gap-2 font-mono text-ink-secondary tabular-nums">
                    <span>Target: {formatKpiTarget(kpi)}</span>
                    <span>
                      {kpi.achievementPct !== null
                        ? `${kpi.achievementPct.toFixed(1)}%`
                        : kpi.direction === 'band'
                          ? 'Band'
                          : '—'}
                    </span>
                  </div>
                  {kpi.blockedReason ? (
                    <p className="text-ink-muted leading-snug">
                      {kpi.blockedReason}
                    </p>
                  ) : (
                    <p className="font-mono text-ink-muted tabular-nums">
                      {kpi.numerator !== null && kpi.denominator !== null
                        ? `${kpi.numerator.toLocaleString()} / ${kpi.denominator.toLocaleString()}`
                        : 'Missing inputs'}
                    </p>
                  )}

                  <div className="pt-1 flex justify-end">
                    <button
                      type="button"
                      onClick={() => openKpiEditor(kpi)}
                      disabled={demoRole === 'viewer'}
                      className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline disabled:text-ink-muted disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap min-h-[32px]"
                    >
                      <Pencil className="w-3 h-3" aria-hidden="true" />
                      <span>Edit target</span>
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <div className="ds-card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="ds-table">
                <thead>
                  <tr>
                    <th className="py-3 pl-6 pr-3 w-16">ID</th>
                    <th className="py-3 px-3">KPI &amp; Formula</th>
                    <th className="py-3 px-3 w-20">Owner</th>
                    <th className="py-3 px-3 text-right w-36">Num / Denom</th>
                    <th className="py-3 px-3 text-right w-28">Actual</th>
                    <th className="py-3 px-3 text-right w-36">Target</th>
                    <th className="py-3 px-3 text-right w-24">Achiev.</th>
                    <th className="py-3 px-3 w-48">Status</th>
                    <th className="py-3 pl-3 pr-6 text-right w-20">Edit</th>
                  </tr>
                </thead>
                <tbody className="text-sm">
                  {snapshot.kpis.map((kpi) => (
                    <tr key={kpi.id}>
                      <td className="py-3.5 pl-6 pr-3 font-mono text-xs font-semibold text-accent tabular-nums align-top">
                        {kpi.id}
                      </td>
                      <td className="py-3.5 px-3 align-top">
                        <p className="font-medium text-ink">{kpi.name}</p>
                        <p className="text-xs text-ink-muted">{kpi.formula}</p>
                      </td>
                      <td className="py-3.5 px-3 font-mono text-xs text-ink-secondary align-top">
                        {kpi.owner}
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono text-xs text-ink-secondary tabular-nums align-top whitespace-nowrap">
                        {kpi.numerator !== null && kpi.denominator !== null
                          ? `${kpi.numerator.toLocaleString()} / ${kpi.denominator.toLocaleString()}`
                          : 'Missing'}
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono text-xs font-semibold text-ink tabular-nums align-top whitespace-nowrap">
                        {formatKpiValue(kpi.actual, kpi.unit)}
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono text-xs text-ink-secondary tabular-nums align-top whitespace-nowrap">
                        {formatKpiTarget(kpi)}
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono text-xs text-ink-secondary tabular-nums align-top whitespace-nowrap">
                        {kpi.achievementPct !== null
                          ? `${kpi.achievementPct.toFixed(1)}%`
                          : kpi.direction === 'band'
                            ? 'Band rule'
                            : '—'}
                      </td>
                      <td className="py-3.5 px-3 align-top">
                        <RagStatusBadge status={kpi.status} />
                        {kpi.blockedReason && (
                          <p className="text-xs text-ink-muted mt-1 leading-snug">
                            {kpi.blockedReason}
                          </p>
                        )}
                      </td>
                      <td className="py-3.5 pl-3 pr-6 text-right align-top">
                        <button
                          type="button"
                          onClick={() => openKpiEditor(kpi)}
                          disabled={demoRole === 'viewer'}
                          className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline disabled:text-ink-muted disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap min-h-[32px]"
                        >
                          <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Target</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      {/* Overdue Compliance & Budget Use Two-Column Strip (S2) */}
      {snapshot && compliance && budget && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 items-start">
          {/* Overdue Compliance */}
          <section
            aria-label="Overdue compliance"
            className="ds-card overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-subtle flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-ink">
                  Overdue Mandatory Compliance (L04)
                </h2>
                <p className="text-xs text-ink-muted">
                  Anonymous person IDs only · Computed by S2
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span className="font-mono text-xs font-semibold text-ink tabular-nums">
                  {compliance.compliance_rate_pct !== null
                    ? `${compliance.compliance_rate_pct.toFixed(2)}%`
                    : 'Blocked'}
                </span>
                <RagStatusBadge status={compliance.l04_status} />
              </div>
            </div>

            <div className="grid grid-cols-3 divide-x divide-subtle border-b border-subtle">
              <div className="px-5 py-3.5">
                <p className="text-xs text-ink-muted">Compliant</p>
                <p className="font-mono text-lg font-bold text-status-green tabular-nums">
                  {compliance.compliant_count}/{compliance.total_mandatory}
                </p>
              </div>
              <div className="px-5 py-3.5">
                <p className="text-xs text-ink-muted">Overdue</p>
                <p
                  className={`font-mono text-lg font-bold tabular-nums ${
                    compliance.overdue_count > 0
                      ? 'text-status-red'
                      : 'text-status-green'
                  }`}
                >
                  {compliance.overdue_count}
                </p>
              </div>
              <div className="px-5 py-3.5">
                <p className="text-xs text-ink-muted">Expiring ≤ 90d</p>
                <p className="font-mono text-lg font-bold text-status-amber tabular-nums">
                  {compliance.expiring_soon_count}
                </p>
              </div>
            </div>

            <div className="p-5">
              {compliance.overdue_items.length === 0 ? (
                <p className="text-xs text-status-green">
                  Zero overdue mandatory compliance records.
                </p>
              ) : (
                <ul className="divide-y divide-subtle text-xs">
                  {compliance.overdue_items.map((item, idx) => (
                    <li
                      key={`${item.person_id}-${item.course_id}-${idx}`}
                      className="py-2.5 first:pt-0 last:pb-0 flex flex-wrap items-center justify-between gap-2"
                    >
                      <div className="flex items-center gap-2">
                        <AlertTriangle
                          className="w-3.5 h-3.5 text-status-red shrink-0"
                          aria-hidden="true"
                        />
                        <span className="font-mono font-semibold text-ink">
                          {item.person_id}
                        </span>
                        <span className="text-ink-muted">·</span>
                        <span className="font-mono text-ink-secondary">
                          {item.course_id}
                        </span>
                      </div>
                      <StatusBadge
                        tone="red"
                        label={`Overdue (Due ${item.due_date})`}
                        icon="alert"
                      />
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>

          {/* Budget Use Summary */}
          <section
            aria-label="Budget use summary"
            className="ds-card overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-subtle flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-ink">
                  Budget Use &amp; Variance (L12)
                </h2>
                <p className="text-xs text-ink-muted">
                  Green band {budget.green_band_min}–{budget.green_band_max}% ·
                  6-month S2 totals
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span className="font-mono text-xs font-semibold text-ink tabular-nums">
                  {budget.budget_use_pct !== null
                    ? `${budget.budget_use_pct.toFixed(1)}%`
                    : 'Blocked'}
                </span>
                <RagStatusBadge status={budget.l12_status} />
              </div>
            </div>

            <div className="grid grid-cols-3 divide-x divide-subtle border-b border-subtle">
              <div className="px-5 py-3.5">
                <p className="text-xs text-ink-muted">Planned</p>
                <p className="font-mono text-lg font-bold text-ink tabular-nums">
                  {budget.total_planned.toLocaleString()}
                </p>
              </div>
              <div className="px-5 py-3.5">
                <p className="text-xs text-ink-muted">Actual Spend</p>
                <p className="font-mono text-lg font-bold text-ink tabular-nums">
                  {budget.total_actual.toLocaleString()}
                </p>
              </div>
              <div className="px-5 py-3.5">
                <p className="text-xs text-ink-muted">Variance</p>
                <p
                  className={`font-mono text-lg font-bold tabular-nums ${
                    budget.variance_amount > 0
                      ? 'text-status-amber'
                      : 'text-status-green'
                  }`}
                >
                  {budget.variance_amount > 0 ? '+' : ''}
                  {budget.variance_amount.toLocaleString()}
                </p>
              </div>
            </div>

            <div className="p-5 space-y-2.5">
              <div className="flex items-center justify-between text-xs text-ink-secondary">
                <span>6-Month Budget Utilisation Bar</span>
                <span className="font-mono font-semibold text-ink tabular-nums">
                  {budget.budget_use_pct !== null
                    ? `${budget.budget_use_pct.toFixed(1)}% of plan`
                    : 'Blocked'}
                </span>
              </div>
              {/* Bar uses Chart Series 1 (#4F8CFF) with dashed #94A3B8 100% target line */}
              <div className="relative w-full h-3.5 bg-chrome border border-subtle rounded overflow-hidden">
                <div
                  className="h-full bg-chart-1 transition-all"
                  style={{
                    width: `${Math.min(100, Math.max(0, ((budget.budget_use_pct ?? 0) / 120) * 100))}%`,
                  }}
                />
                <div
                  className="absolute top-0 bottom-0 border-l border-dashed border-status-neutral"
                  style={{ left: `${(100 / 120) * 100}%` }}
                  aria-hidden="true"
                  title="100% Plan Target"
                />
              </div>
              <div className="flex items-center justify-between font-mono text-[11px] text-ink-secondary tabular-nums">
                <span>0%</span>
                <span>
                  Target band: {budget.green_band_min}–{budget.green_band_max}%
                </span>
                <span>120%</span>
              </div>
            </div>
          </section>
        </div>
      )}

      {/* 6-Month S2 Trends Chart & Table */}
      {snapshot && snapshot.trends && snapshot.trends.length > 0 && (
        <section
          aria-label="6-month trends"
          className="ds-card overflow-hidden"
        >
          <div className="px-6 py-4 border-b border-subtle flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-ink">
                6-Month Operational Trends (S2 Server Series)
              </h2>
              <p className="text-xs text-ink-muted">
                Monthly Budget Use (L12), Learning Hours/Person (L11), Plan
                Delivery (L01), and Attendance (L02).
              </p>
            </div>
            {/* Chart Series Legend (#4F8CFF, #22D3EE, #A78BFA + Dashed Target #94A3B8) */}
            <div className="flex flex-wrap items-center gap-3 text-xs text-ink-secondary">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-chart-1" aria-hidden="true" />
                <span>Budget Use %</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-chart-2" aria-hidden="true" />
                <span>Plan Delivery %</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-chart-3" aria-hidden="true" />
                <span>Attendance %</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-4 border-t border-dashed border-status-neutral" aria-hidden="true" />
                <span>100% Target</span>
              </span>
            </div>
          </div>

          {/* Multi-Series Grouped Bar Chart (Series #4F8CFF / #22D3EE / #A78BFA, Grid #26344F, Axis #A9B6CC, Raised Tooltip #1B2740) */}
          <div className="px-6 py-5 border-b border-subtle bg-chrome/50">
            <div className="relative h-44 flex items-end justify-between gap-3 pt-4 pb-6 px-2">
              {/* Grid lines (#26344F) */}
              {[0, 30, 60, 90, 120].map((tick) => (
                <div
                  key={tick}
                  className="pointer-events-none absolute left-0 right-0 border-t border-subtle"
                  style={{ bottom: `calc(1.5rem + ${(tick / 120) * 100}% * 0.78)` }}
                >
                  <span className="font-mono text-[10px] text-ink-secondary -top-2.5 relative bg-chrome/80 pr-1">
                    {tick}%
                  </span>
                </div>
              ))}
              {/* Dashed Target Line (#94A3B8) at 100% */}
              <div
                className="pointer-events-none absolute left-8 right-0 border-t border-dashed border-status-neutral"
                style={{ bottom: `calc(1.5rem + ${(100 / 120) * 100}% * 0.78)` }}
                aria-hidden="true"
              />

              {snapshot.trends.map((pt) => {
                const bH = Math.min(100, Math.max(0, ((pt.budget_use_pct ?? 0) / 120) * 100));
                const pH = Math.min(100, Math.max(0, ((pt.plan_delivery_pct ?? 0) / 120) * 100));
                const aH = Math.min(100, Math.max(0, ((pt.attendance_pct ?? 0) / 120) * 100));
                const isHovered = hoveredMonth === pt.month;

                return (
                  <div
                    key={pt.month}
                    onMouseEnter={() => setHoveredMonth(pt.month)}
                    onMouseLeave={() => setHoveredMonth(null)}
                    className="relative flex-1 h-full flex flex-col justify-end items-center z-10"
                  >
                    {isHovered && (
                      <div className="ds-raised absolute -top-2 z-20 px-3 py-2 text-[11px] font-mono tabular-nums whitespace-nowrap pointer-events-none">
                        <p className="font-semibold text-ink mb-1">{pt.month}</p>
                        <p className="text-chart-1">
                          Budget: {pt.budget_use_pct !== null ? `${pt.budget_use_pct.toFixed(1)}%` : '—'}
                        </p>
                        <p className="text-chart-2">
                          Plan: {pt.plan_delivery_pct !== null ? `${pt.plan_delivery_pct.toFixed(1)}%` : '—'}
                        </p>
                        <p className="text-chart-3">
                          Attend: {pt.attendance_pct !== null ? `${pt.attendance_pct.toFixed(1)}%` : '—'}
                        </p>
                      </div>
                    )}
                    <div className="w-full max-w-[60px] h-[78%] flex items-end justify-center gap-1">
                      <div
                        className="flex-1 bg-chart-1 rounded-t-xs transition-all"
                        style={{ height: `${bH}%` }}
                      />
                      <div
                        className="flex-1 bg-chart-2 rounded-t-xs transition-all"
                        style={{ height: `${pH}%` }}
                      />
                      <div
                        className="flex-1 bg-chart-3 rounded-t-xs transition-all"
                        style={{ height: `${aH}%` }}
                      />
                    </div>
                    <span className="mt-2 font-mono text-[11px] text-ink-secondary tabular-nums">
                      {pt.month}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="ds-table text-sm">
              <thead>
                <tr>
                  <th className="py-3 pl-6 pr-3 w-28">Month</th>
                  <th className="py-3 px-3">Budget Use % (Status)</th>
                  <th className="py-3 px-3 text-right w-36">
                    Learning Hrs / Person
                  </th>
                  <th className="py-3 px-3 text-right w-32">
                    Plan Delivery %
                  </th>
                  <th className="py-3 pl-3 pr-6 text-right w-32">
                    Attendance %
                  </th>
                </tr>
              </thead>
              <tbody className="font-mono text-xs tabular-nums">
                {snapshot.trends.map((pt) => (
                  <tr key={pt.month}>
                    <td className="py-3 pl-6 pr-3 font-semibold text-ink whitespace-nowrap">
                      {pt.month}
                    </td>
                    <td className="py-3 px-3">
                      <div className="flex flex-wrap items-center gap-3">
                        <div className="w-28 sm:w-36 h-2 bg-chrome border border-subtle rounded-xs overflow-hidden shrink-0">
                          <div
                            className="h-full bg-chart-1"
                            style={{
                              width: `${Math.min(100, Math.max(0, ((pt.budget_use_pct ?? 0) / 120) * 100))}%`,
                            }}
                          />
                        </div>
                        <span className="text-ink font-semibold whitespace-nowrap">
                          {pt.budget_use_pct !== null
                            ? `${pt.budget_use_pct.toFixed(1)}%`
                            : 'Blocked'}
                        </span>
                        <RagStatusBadge status={pt.budget_rag} />
                      </div>
                    </td>
                    <td className="py-3 px-3 text-right text-ink-secondary whitespace-nowrap">
                      {pt.learning_hours_per_person !== null
                        ? `${pt.learning_hours_per_person.toFixed(2)} hrs`
                        : '—'}
                    </td>
                    <td className="py-3 px-3 text-right text-ink-secondary whitespace-nowrap">
                      {pt.plan_delivery_pct !== null
                        ? `${pt.plan_delivery_pct.toFixed(1)}%`
                        : '—'}
                    </td>
                    <td className="py-3 pl-3 pr-6 text-right text-ink-secondary whitespace-nowrap">
                      {pt.attendance_pct !== null
                        ? `${pt.attendance_pct.toFixed(1)}%`
                        : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Programme ROI & Isolation Method Table (S2) */}
      {snapshot && (
        <section
          aria-label="Programme ROI and isolation method"
          className="ds-card overflow-hidden"
        >
          <div className="px-6 py-4 border-b border-subtle">
            <h2 className="text-base font-semibold text-ink">
              Programme ROI &amp; Isolation Method (S2 Phillips ROI)
            </h2>
            <p className="text-xs text-ink-muted">
              ROI is shown strictly alongside its stated isolation method and is
              Blocked whenever isolation method or attributable benefit is
              missing.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="ds-table text-sm">
              <thead>
                <tr>
                  <th className="py-3 pl-6 pr-3 w-24">ID</th>
                  <th className="py-3 px-3">Programme</th>
                  <th className="py-3 px-3 text-right w-28">Total Cost</th>
                  <th className="py-3 px-3 text-right w-32">
                    Attributable Benefit
                  </th>
                  <th className="py-3 px-3 w-56">Isolation Method</th>
                  <th className="py-3 pl-3 pr-6 text-right w-40">
                    ROI Status
                  </th>
                </tr>
              </thead>
              <tbody>
                {snapshot.programmes.map((prg) => (
                  <tr key={prg.programme_id}>
                    <td className="py-3 pl-6 pr-3 font-mono text-xs font-semibold text-accent whitespace-nowrap">
                      {prg.programme_id}
                    </td>
                    <td className="py-3 px-3">
                      <p className="text-xs font-medium text-ink">{prg.name}</p>
                      <p className="text-xs text-ink-muted">
                        {prg.business_kpi}
                      </p>
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-xs text-ink tabular-nums whitespace-nowrap">
                      {prg.programme_cost.toLocaleString()}
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-xs text-ink-secondary tabular-nums whitespace-nowrap">
                      {prg.attributable_benefit !== null
                        ? prg.attributable_benefit.toLocaleString()
                        : 'Missing'}
                    </td>
                    <td className="py-3 px-3 text-xs">
                      {prg.isolation_method ? (
                        <span className="text-ink-secondary">
                          {prg.isolation_method}
                        </span>
                      ) : (
                        <StatusBadge
                          tone="amber"
                          label="Not stated (ROI Blocked)"
                          icon="alert"
                        />
                      )}
                    </td>
                    <td className="py-3 pl-3 pr-6 text-right whitespace-nowrap">
                      {prg.roi_status === 'calculated' &&
                      prg.roi_pct !== null ? (
                        <StatusBadge
                          tone={prg.roi_pct >= 0 ? 'green' : 'red'}
                          label={`${prg.roi_pct.toFixed(1)}% (Calculated)`}
                          icon={prg.roi_pct >= 0 ? 'check' : 'alert'}
                        />
                      ) : (
                        <StatusBadge tone="neutral" label="Blocked" icon="draft" />
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Two-Column: S1 Input Validation Report & Gap Priority Register */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 items-start">
        <section className="ds-card overflow-hidden">
          <div className="px-6 py-4 border-b border-subtle">
            <h2 className="text-base font-semibold text-ink">
              S1 Input Validation Report
            </h2>
            <p className="text-xs text-ink-muted">
              Reports missing inputs and impossible values without silent
              estimation.
            </p>
          </div>
          <div className="p-6 space-y-5">
            <div className="grid grid-cols-2 gap-4 pb-4 border-b border-subtle">
              <div>
                <p className="text-xs text-ink-muted">Missing Inputs</p>
                <p className="font-mono text-xl font-bold text-status-amber tabular-nums">
                  {snapshot?.validation.missingInputs.length ?? 0}
                </p>
              </div>
              <div>
                <p className="text-xs text-ink-muted">Impossible Values</p>
                <p
                  className={`font-mono text-xl font-bold tabular-nums ${
                    (snapshot?.validation.impossibleValues.length ?? 0) === 0
                      ? 'text-status-green'
                      : 'text-status-red'
                  }`}
                >
                  {snapshot?.validation.impossibleValues.length ?? 0}
                </p>
              </div>
            </div>

            {snapshot && snapshot.validation.missingInputs.length > 0 ? (
              <div className="space-y-2">
                <p className="text-xs font-semibold text-ink">
                  Reported Missing Inputs
                </p>
                <ul className="divide-y divide-subtle text-xs">
                  {snapshot.validation.missingInputs.map((issue, idx) => (
                    <li
                      key={idx}
                      className="py-2.5 first:pt-0 last:pb-0 space-y-0.5"
                    >
                      <p className="font-mono text-ink">
                        {issue.table} · {issue.entityId} · {issue.field}
                      </p>
                      <p className="text-ink-secondary">{issue.message}</p>
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <p className="text-xs text-ink-muted">
                No missing inputs detected.
              </p>
            )}

            {snapshot && snapshot.validation.impossibleValues.length > 0 ? (
              <div className="space-y-2 pt-3 border-t border-subtle">
                <p className="text-xs font-semibold text-status-red">
                  Impossible Values
                </p>
                <ul className="divide-y divide-subtle text-xs">
                  {snapshot.validation.impossibleValues.map((issue, idx) => (
                    <li key={idx} className="py-2 space-y-0.5">
                      <p className="font-mono text-status-red">
                        {issue.table} · {issue.entityId} · {issue.field}
                      </p>
                      <p className="text-ink-secondary">{issue.message}</p>
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <p className="text-xs text-status-green pt-2 border-t border-subtle">
                Zero impossible values (negative counts, numerator &gt;
                denominator, or scores outside 0–100).
              </p>
            )}
          </div>
        </section>

        <section className="ds-card overflow-hidden">
          <div className="px-6 py-4 border-b border-subtle">
            <h2 className="text-base font-semibold text-ink">
              Capability Gap Priority (S2)
            </h2>
            <p className="text-xs text-ink-muted">
              Formula: impact + urgency + size + people (each 1–5, max 20).
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="ds-table">
              <thead>
                <tr>
                  <th className="py-3 pl-6 pr-3">Gap ID</th>
                  <th className="py-3 px-2 text-right">Impact</th>
                  <th className="py-3 px-2 text-right">Urgency</th>
                  <th className="py-3 px-2 text-right">Size</th>
                  <th className="py-3 px-2 text-right">People</th>
                  <th className="py-3 pl-2 pr-6 text-right">Priority</th>
                </tr>
              </thead>
              <tbody className="text-sm font-mono tabular-nums">
                {snapshot?.gaps.map((gap) => (
                  <tr key={gap.gap_id}>
                    <td className="py-3 pl-6 pr-3 text-xs font-semibold text-ink">
                      {gap.gap_id}
                    </td>
                    <td className="py-3 px-2 text-right text-xs text-ink-secondary">
                      {gap.impact}
                    </td>
                    <td className="py-3 px-2 text-right text-xs text-ink-secondary">
                      {gap.urgency}
                    </td>
                    <td className="py-3 px-2 text-right text-xs text-ink-secondary">
                      {gap.size}
                    </td>
                    <td className="py-3 px-2 text-right text-xs text-ink-secondary">
                      {gap.people}
                    </td>
                    <td className="py-3 pl-2 pr-6 text-right text-xs font-semibold text-accent">
                      {gap.priority_score ?? 'Blocked'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* Editable Proposed Calculation Rules (S2) */}
      <section className="ds-card p-6 space-y-4">
        <div>
          <h2 className="text-base font-semibold text-ink">
            S2 Calculation Rules (Proposed, Editable)
          </h2>
          <p className="text-xs text-ink-muted">
            Head of L&amp;D role can edit threshold percentages; S2 immediately
            recalculates every KPI on the server.
          </p>
        </div>

        <form onSubmit={handleSaveRules} className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
            <div>
              <label
                htmlFor="rule-green-min"
                className="block text-xs font-medium text-ink-secondary mb-1"
              >
                Green Min (%)
              </label>
              <input
                id="rule-green-min"
                type="number"
                step="0.5"
                value={greenMin}
                onChange={(e) => setGreenMin(e.target.value)}
                disabled={demoRole !== 'head_of_ld'}
                className="ds-input w-full px-3 py-2 text-sm font-mono min-h-[44px]"
              />
            </div>
            <div>
              <label
                htmlFor="rule-amber-min"
                className="block text-xs font-medium text-ink-secondary mb-1"
              >
                Amber Min (%)
              </label>
              <input
                id="rule-amber-min"
                type="number"
                step="0.5"
                value={amberMin}
                onChange={(e) => setAmberMin(e.target.value)}
                disabled={demoRole !== 'head_of_ld'}
                className="ds-input w-full px-3 py-2 text-sm font-mono min-h-[44px]"
              />
            </div>
            <div>
              <label
                htmlFor="rule-l12-alow"
                className="block text-xs font-medium text-ink-secondary mb-1"
              >
                L12 Amber Low (%)
              </label>
              <input
                id="rule-l12-alow"
                type="number"
                step="0.5"
                value={l12AmberLow}
                onChange={(e) => setL12AmberLow(e.target.value)}
                disabled={demoRole !== 'head_of_ld'}
                className="ds-input w-full px-3 py-2 text-sm font-mono min-h-[44px]"
              />
            </div>
            <div>
              <label
                htmlFor="rule-l12-gmin"
                className="block text-xs font-medium text-ink-secondary mb-1"
              >
                L12 Green Min (%)
              </label>
              <input
                id="rule-l12-gmin"
                type="number"
                step="0.5"
                value={l12GreenMin}
                onChange={(e) => setL12GreenMin(e.target.value)}
                disabled={demoRole !== 'head_of_ld'}
                className="ds-input w-full px-3 py-2 text-sm font-mono min-h-[44px]"
              />
            </div>
            <div>
              <label
                htmlFor="rule-l12-gmax"
                className="block text-xs font-medium text-ink-secondary mb-1"
              >
                L12 Green Max (%)
              </label>
              <input
                id="rule-l12-gmax"
                type="number"
                step="0.5"
                value={l12GreenMax}
                onChange={(e) => setL12GreenMax(e.target.value)}
                disabled={demoRole !== 'head_of_ld'}
                className="ds-input w-full px-3 py-2 text-sm font-mono min-h-[44px]"
              />
            </div>
            <div>
              <label
                htmlFor="rule-l12-ahigh"
                className="block text-xs font-medium text-ink-secondary mb-1"
              >
                L12 Amber High (%)
              </label>
              <input
                id="rule-l12-ahigh"
                type="number"
                step="0.5"
                value={l12AmberHigh}
                onChange={(e) => setL12AmberHigh(e.target.value)}
                disabled={demoRole !== 'head_of_ld'}
                className="ds-input w-full px-3 py-2 text-sm font-mono min-h-[44px]"
              />
            </div>
          </div>

          <div className="flex items-center justify-end">
            <button
              type="submit"
              disabled={demoRole !== 'head_of_ld' || savingRules}
              className="ds-btn-primary inline-flex items-center gap-2 px-4 py-2 text-xs font-medium min-h-[44px]"
            >
              <Save className="w-3.5 h-3.5" aria-hidden="true" />
              <span>
                {savingRules ? 'Saving...' : 'Save Calculation Rules'}
              </span>
            </button>
          </div>
        </form>
      </section>

      {/* Persisted Fictional Sample Dataset Inspector */}
      {dataset && (
        <section className="ds-card overflow-hidden">
          <div className="px-6 py-4 border-b border-subtle flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-ink">
                Persisted Sample Data Tables (Fictional sample data)
              </h2>
              <p className="text-xs text-ink-muted">
                People appear strictly as anonymous IDs (P001–P060). No personal
                data stored.
              </p>
            </div>
            <div
              role="group"
              aria-label="Sample data tables"
              className="inline-flex flex-wrap items-center p-1 bg-chrome rounded-lg border border-subtle self-start gap-0.5"
            >
              {(
                [
                  ['sites', `Sites (${dataset.sites.length})`],
                  ['people', `People (${dataset.people.length})`],
                  ['months', `6 Months (${dataset.months.length})`],
                  [
                    'talent',
                    `Talent (${dataset.critical_roles.length}/${dataset.vacancies.length})`,
                  ],
                ] as const
              ).map(([tabId, label]) => (
                <button
                  key={tabId}
                  type="button"
                  onClick={() => setInspectorTab(tabId)}
                  aria-pressed={inspectorTab === tabId}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap min-h-[36px] ${
                    inspectorTab === tabId
                      ? 'bg-primary text-white'
                      : 'text-ink-secondary hover:text-ink hover:bg-raised'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            {inspectorTab === 'sites' && (
              <table className="ds-table text-sm">
                <thead>
                  <tr>
                    <th className="py-3 pl-6 pr-3 w-36">Site ID</th>
                    <th className="py-3 px-3">Site Name</th>
                    <th className="py-3 pl-3 pr-6 text-right">
                      Headcount (IDs)
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {dataset.sites.map((site) => {
                    const count = dataset.people.filter(
                      (p) => p.site_id === site.site_id
                    ).length;
                    return (
                      <tr key={site.site_id}>
                        <td className="py-3 pl-6 pr-3 font-mono text-xs font-semibold text-accent">
                          {site.site_id}
                        </td>
                        <td className="py-3 px-3 text-ink">{site.name}</td>
                        <td className="py-3 pl-3 pr-6 text-right font-mono text-xs text-ink-secondary tabular-nums">
                          {count}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}

            {inspectorTab === 'people' && (
              <table className="ds-table text-sm">
                <thead>
                  <tr>
                    <th className="py-3 pl-6 pr-3">Person ID</th>
                    <th className="py-3 px-3">Role</th>
                    <th className="py-3 px-3">Site ID</th>
                    <th className="py-3 px-3">Join Date</th>
                    <th className="py-3 pl-3 pr-6">Certified Date</th>
                  </tr>
                </thead>
                <tbody>
                  {dataset.people.slice(0, 12).map((p) => (
                    <tr key={p.person_id}>
                      <td className="py-2.5 pl-6 pr-3 font-mono text-xs font-semibold text-accent">
                        {p.person_id}
                      </td>
                      <td className="py-2.5 px-3 text-xs text-ink">{p.role}</td>
                      <td className="py-2.5 px-3 font-mono text-xs text-ink-secondary">
                        {p.site_id}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-xs text-ink-secondary tabular-nums">
                        {p.join_date}
                      </td>
                      <td className="py-2.5 pl-3 pr-6 font-mono text-xs text-ink-secondary tabular-nums">
                        {p.certified_date ?? 'In progress'}
                      </td>
                    </tr>
                  ))}
                  <tr className="bg-chrome">
                    <td colSpan={5} className="py-2.5 px-6 text-xs text-ink-muted">
                      Showing first 12 of {dataset.people.length} fictional
                      person IDs persisted in data/dataset.json.
                    </td>
                  </tr>
                </tbody>
              </table>
            )}

            {inspectorTab === 'months' && (
              <table className="ds-table text-sm">
                <thead>
                  <tr>
                    <th className="py-3 pl-6 pr-3">Month</th>
                    <th className="py-3 px-3 text-right">Planned Spend</th>
                    <th className="py-3 px-3 text-right">Actual Spend</th>
                    <th className="py-3 px-3 text-right">Learning Hours</th>
                    <th className="py-3 pl-3 pr-6 text-right">Headcount</th>
                  </tr>
                </thead>
                <tbody className="font-mono text-xs tabular-nums">
                  {dataset.budgets.map((b) => {
                    const lh = dataset.learning_hours.find(
                      (item) => item.month === b.month
                    );
                    return (
                      <tr key={b.month}>
                        <td className="py-3 pl-6 pr-3 font-semibold text-ink">
                          {b.month}
                        </td>
                        <td className="py-3 px-3 text-right text-ink-secondary">
                          {b.planned.toLocaleString()}
                        </td>
                        <td className="py-3 px-3 text-right text-ink">
                          {b.actual.toLocaleString()}
                        </td>
                        <td className="py-3 px-3 text-right text-ink-secondary">
                          {lh?.hours ?? '—'}
                        </td>
                        <td className="py-3 pl-3 pr-6 text-right text-ink-secondary">
                          {lh?.headcount ?? '—'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}

            {inspectorTab === 'talent' && (
              <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-subtle">
                <div>
                  <div className="px-6 py-3 bg-raised border-b border-subtle text-xs font-semibold text-ink-secondary">
                    Critical Roles (Human-entered ready_successor)
                  </div>
                  <ul className="divide-y divide-subtle text-xs">
                    {dataset.critical_roles.map((cr) => (
                      <li
                        key={cr.role_id}
                        className="px-6 py-2.5 flex items-center justify-between"
                      >
                        <span className="font-mono text-ink">{cr.role_id}</span>
                        <StatusBadge
                          tone={cr.ready_successor ? 'green' : 'amber'}
                          label={cr.ready_successor ? 'Ready successor' : 'Gap'}
                          icon={cr.ready_successor ? 'check' : 'alert'}
                        />
                      </li>
                    ))}
                  </ul>
                </div>
                <div>
                  <div className="px-6 py-3 bg-raised border-b border-subtle text-xs font-semibold text-ink-secondary">
                    Filled Vacancies (6 Months)
                  </div>
                  <ul className="divide-y divide-subtle text-xs">
                    {dataset.vacancies.map((v, idx) => (
                      <li
                        key={`${v.role_id}-${idx}`}
                        className="px-6 py-2.5 flex items-center justify-between"
                      >
                        <span className="font-mono text-ink">
                          {v.role_id} · {v.filled_date}
                        </span>
                        <StatusBadge
                          tone={v.internal ? 'blue' : 'neutral'}
                          label={v.internal ? 'Internal' : 'External'}
                          icon={v.internal ? 'check' : 'draft'}
                        />
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            )}
          </div>
        </section>
      )}

      {/* KPI Target Edit Modal */}
      {editingKpi && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-kpi-title"
          className="fixed inset-0 z-50 flex justify-end"
        >
          <div
            className="fixed inset-0 ds-backdrop"
            onClick={() => setEditingKpi(null)}
            aria-hidden="true"
          />
          <div className="relative z-10 w-full max-w-md bg-card h-full border-l border-subtle shadow-[var(--shadow-modal)] flex flex-col">
            <div className="px-6 py-4 border-b border-subtle flex items-center justify-between gap-4 bg-chrome">
              <div>
                <p className="font-mono text-xs text-ink-muted">
                  {editingKpi.id} · Sample Target (Editable)
                </p>
                <h2
                  id="edit-kpi-title"
                  className="text-base font-semibold text-ink"
                >
                  {editingKpi.name}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setEditingKpi(null)}
                aria-label="Close target editor"
                className="p-2 text-ink-secondary hover:text-ink hover:bg-raised rounded-lg min-h-[44px] min-w-[44px] flex items-center justify-center"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <form
              onSubmit={handleSaveKpiTarget}
              className="flex-1 p-6 space-y-5"
            >
              <p className="text-xs text-ink-secondary">
                Formula:{' '}
                <span className="font-mono text-ink">{editingKpi.formula}</span>
              </p>

              {editingKpi.direction === 'band' ? (
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="kpi-band-min"
                      className="block text-xs font-semibold text-ink-secondary"
                    >
                      Green Band Min (%)
                    </label>
                    <input
                      id="kpi-band-min"
                      type="number"
                      step="0.5"
                      value={bandMinInput}
                      onChange={(e) => setBandMinInput(e.target.value)}
                      required
                      className="ds-input w-full px-3 py-2 text-sm font-mono min-h-[44px]"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label
                      htmlFor="kpi-band-max"
                      className="block text-xs font-semibold text-ink-secondary"
                    >
                      Green Band Max (%)
                    </label>
                    <input
                      id="kpi-band-max"
                      type="number"
                      step="0.5"
                      value={bandMaxInput}
                      onChange={(e) => setBandMaxInput(e.target.value)}
                      required
                      className="ds-input w-full px-3 py-2 text-sm font-mono min-h-[44px]"
                    />
                  </div>
                </div>
              ) : (
                <div className="space-y-1.5">
                  <label
                    htmlFor="kpi-target-value"
                    className="block text-xs font-semibold text-ink-secondary"
                  >
                    Target Value ({editingKpi.unit.replace('_', ' ')})
                  </label>
                  <input
                    id="kpi-target-value"
                    type="number"
                    step="0.5"
                    value={targetInput}
                    onChange={(e) => setTargetInput(e.target.value)}
                    required
                    className="ds-input w-full px-3 py-2 text-sm font-mono min-h-[44px]"
                  />
                </div>
              )}

              <div className="pt-4 border-t border-subtle flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setEditingKpi(null)}
                  className="ds-btn-secondary px-4 py-2 text-sm font-medium min-h-[44px]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingTarget}
                  className="ds-btn-primary px-4 py-2 text-sm font-medium min-h-[44px]"
                >
                  {savingTarget ? 'Saving...' : 'Save Target'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
