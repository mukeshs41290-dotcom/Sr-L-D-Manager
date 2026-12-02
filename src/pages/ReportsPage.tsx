import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  Download,
  FileText,
  Pause,
  Play,
  Printer,
  RefreshCw,
  X,
} from 'lucide-react';
import type {
  DemoRoleId,
  ReportPackDetail,
  ReportPackSummary,
  RunRecord,
  TriggerCategory,
  TriggerDefinition,
  TriggerId,
} from '../../shared/types.ts';
import {
  approveRunPackApi,
  decideApprovalItem,
  executeTriggerRun,
  fetchReportPackMarkdown,
  fetchReportPacks,
  fetchRuns,
  fetchTriggers,
  type RuntimeControlsState,
  updateControls,
} from '../lib/api.ts';
import type { NavSectionId } from '../components/AppShell.tsx';
import {
  AlertIcon,
  ApprovalLevelBadge,
  CodeBlock,
  StatusBadge,
} from '../components/ThemePrimitives.tsx';

interface ReportsPageProps {
  demoRole: DemoRoleId;
  onNavigate: (section: NavSectionId) => void;
}

function formatDateTime(iso: string | null): string {
  if (!iso) return '—';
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

export function ReportsPage({ demoRole, onNavigate }: ReportsPageProps) {
  // S4 Report Packs (Preview / Print / Download Markdown)
  const [packs, setPacks] = useState<ReportPackSummary[]>([]);
  const [viewerFiltered, setViewerFiltered] = useState(false);
  const [packFilter, setPackFilter] = useState<'ALL' | 'Approved' | 'Draft'>(
    'ALL'
  );
  const [selectedPackId, setSelectedPackId] = useState<string | null>(null);
  const [activePackDetail, setActivePackDetail] =
    useState<ReportPackDetail | null>(null);
  const [loadingPackDetail, setLoadingPackDetail] = useState(false);
  const [approvingPack, setApprovingPack] = useState(false);

  // M0 Manual Triggers & Run History
  const [triggers, setTriggers] = useState<TriggerDefinition[]>([]);
  const [runs, setRuns] = useState<RunRecord[]>([]);
  const [controls, setControls] = useState<RuntimeControlsState>({
    demoMode: true,
    systemPaused: false,
    pausedWorkers: {},
  });
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
  const [triggerTab, setTriggerTab] = useState<TriggerCategory>('scheduled');
  const [noteInput, setNoteInput] = useState('');
  const [runningTrigger, setRunningTrigger] = useState<TriggerId | null>(null);
  const [updatingControls, setUpdatingControls] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [trigRes, runsRes, packsRes] = await Promise.all([
        fetchTriggers(),
        fetchRuns(demoRole),
        fetchReportPacks(demoRole),
      ]);
      setTriggers(trigRes.triggers);
      setControls(trigRes.controls);
      setRuns(runsRes.runs);
      setPacks(packsRes.packs);
      setViewerFiltered(packsRes.viewerFiltered);
      setSelectedRunId((prev) =>
        prev && runsRes.runs.some((r) => r.run_id === prev)
          ? prev
          : runsRes.runs[0]?.run_id ?? null
      );
      setSelectedPackId((prev) =>
        prev && packsRes.packs.some((p) => p.pack_id === prev)
          ? prev
          : packsRes.packs[0]?.pack_id ?? null
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to load S4 reports and runs.'
      );
    } finally {
      setLoading(false);
    }
  }, [demoRole]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  // Load selected pack Markdown preview
  useEffect(() => {
    if (!selectedPackId) {
      setActivePackDetail(null);
      return;
    }
    let active = true;
    setLoadingPackDetail(true);
    fetchReportPackMarkdown(selectedPackId, demoRole)
      .then((res) => {
        if (!active) return;
        setActivePackDetail(res.pack);
      })
      .catch((err: Error) => {
        if (!active) return;
        setActivePackDetail(null);
        setError(err.message);
      })
      .finally(() => {
        if (active) setLoadingPackDetail(false);
      });
    return () => {
      active = false;
    };
  }, [selectedPackId, demoRole]);

  const filteredPacks = useMemo(() => {
    if (packFilter === 'ALL') return packs;
    return packs.filter((p) => p.status === packFilter);
  }, [packs, packFilter]);

  const filteredTriggers = useMemo(
    () => triggers.filter((t) => t.category === triggerTab),
    [triggers, triggerTab]
  );

  const activeRun = useMemo(
    () => runs.find((r) => r.run_id === selectedRunId) ?? runs[0] ?? null,
    [runs, selectedRunId]
  );

  const handleDownloadMarkdown = async (pack: ReportPackDetail) => {
    setError(null);
    try {
      const res = await fetch(
        `/api/reports/packs/${encodeURIComponent(pack.pack_id)}/markdown?download=1`,
        {
          headers: { 'X-Demo-Role': demoRole },
        }
      );
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(
          (errData as { error?: string }).error || 'Markdown download failed.'
        );
      }
      const text = await res.text();
      const blob = new Blob([text], { type: 'text/markdown;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const suffix = pack.is_draft_watermarked ? '-DRAFT' : '-APPROVED';
      a.download = `${pack.pack_id}${suffix}.md`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setStatusMessage(`Downloaded ${pack.pack_id}${suffix}.md.`);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to download Markdown.'
      );
    }
  };

  const handlePrintPack = () => {
    window.print();
  };

  const handleApproveSelectedPack = async (pack: ReportPackDetail) => {
    setApprovingPack(true);
    setError(null);
    setStatusMessage(null);
    try {
      if (pack.source_type === 'm0_run') {
        await approveRunPackApi(pack.source_id, {}, demoRole);
      } else {
        await decideApprovalItem(
          pack.source_id,
          { decision: 'Approved' },
          demoRole
        );
      }
      setStatusMessage(
        `Approved ${pack.pack_id} (${pack.approval_level}). Draft watermark removed for distribution.`
      );
      await loadData();
      const updated = await fetchReportPackMarkdown(pack.pack_id, demoRole);
      setActivePackDetail(updated.pack);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to approve report pack.'
      );
    } finally {
      setApprovingPack(false);
    }
  };

  const handleToggleDemoMode = async () => {
    setUpdatingControls(true);
    setError(null);
    setStatusMessage(null);
    try {
      const res = await updateControls(
        { demoMode: !controls.demoMode },
        demoRole
      );
      setControls({
        demoMode: res.settings.demoMode,
        systemPaused: res.settings.systemPaused,
        pausedWorkers: res.settings.pausedWorkers,
        geminiModel: res.settings.geminiModel,
      });
      setStatusMessage(
        res.settings.demoMode
          ? 'Demo Mode enabled (saved responses · 0 model calls).'
          : `Live Gemini Mode enabled (server model: ${res.settings.geminiModel}).`
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to change Demo Mode.'
      );
    } finally {
      setUpdatingControls(false);
    }
  };

  const handleToggleSystemPause = async () => {
    setUpdatingControls(true);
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
        geminiModel: res.settings.geminiModel,
      });
      setStatusMessage(
        res.settings.systemPaused
          ? 'System paused — all M0 dispatch runs are blocked.'
          : 'System resumed — M0 dispatch runs are enabled.'
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to toggle system pause.'
      );
    } finally {
      setUpdatingControls(false);
    }
  };

  const handleRunTrigger = async (triggerId: TriggerId) => {
    setRunningTrigger(triggerId);
    setError(null);
    setStatusMessage(null);
    try {
      const res = await executeTriggerRun(
        {
          trigger: triggerId,
          note: noteInput.trim() || undefined,
        },
        demoRole
      );
      setStatusMessage(
        `Completed ${res.run.trigger_label} (${res.run.run_id}) using ${
          res.run.mode_used === 'demo_saved'
            ? 'Demo Mode (0 model calls)'
            : `Live Gemini (${res.run.model_name})`
        }.`
      );
      await loadData();
      setSelectedRunId(res.run.run_id);
      setSelectedPackId(`RUNPACK-${res.run.run_id}`);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to execute M0 trigger.'
      );
    } finally {
      setRunningTrigger(null);
    }
  };

  const handleExportRunJson = async (runId: string) => {
    try {
      const res = await fetch(`/api/runs/${encodeURIComponent(runId)}/export`, {
        headers: { 'X-Demo-Role': demoRole },
      });
      if (!res.ok) throw new Error('JSON export failed.');
      const text = await res.text();
      const blob = new Blob([text], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${runId}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'JSON export failed.');
    }
  };

  const pausedWorkerIds = Object.entries(controls.pausedWorkers)
    .filter(([, isPaused]) => isPaused)
    .map(([id]) => id);

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 print:hidden">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
            <span className="font-semibold text-ink">
              Fictional sample data
            </span>
            <span aria-hidden="true">·</span>
            <span>S4 Report Packs &amp; Markdown Export</span>
            <span aria-hidden="true">·</span>
            <span>Drafts clearly watermarked Draft</span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-ink">
            Reports, Preview, Print &amp; Export (S4)
          </h1>
          <p className="text-sm text-ink-secondary max-w-3xl">
            Preview, print, and download approved packs as Markdown. Unapproved
            packs carry an explicit Draft watermark until approved by the
            required human role (L1 / L2).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={handleToggleDemoMode}
            disabled={demoRole === 'viewer' || updatingControls}
            className="ds-btn-secondary inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium min-h-[44px] whitespace-nowrap"
          >
            <span>
              Mode:{' '}
              {controls.demoMode
                ? 'Demo (Saved · 0 calls)'
                : `Live Gemini (${controls.geminiModel ?? 'configured'})`}
            </span>
          </button>

          <button
            type="button"
            onClick={handleToggleSystemPause}
            disabled={demoRole !== 'head_of_ld' || updatingControls}
            className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg min-h-[44px] whitespace-nowrap transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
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
        </div>
      </div>

      {pausedWorkerIds.length > 0 && (
        <div className="ds-alert-amber px-4 py-3 text-xs flex flex-wrap items-center justify-between gap-2 print:hidden">
          <div className="flex items-center gap-2">
            <AlertIcon tone="amber" />
            <span className="text-ink">
              Paused workers:{' '}
              <strong className="font-mono">{pausedWorkerIds.join(', ')}</strong>{' '}
              — M0 will skip paused workers and list them openly.
            </span>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('workers')}
            className="font-semibold text-accent hover:underline whitespace-nowrap min-h-[32px]"
          >
            Manage worker pauses
          </button>
        </div>
      )}

      {statusMessage && (
        <div
          role="status"
          className="ds-alert-green px-4 py-3 text-sm flex items-center justify-between gap-3 print:hidden"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <AlertIcon tone="green" />
            <span className="text-ink">{statusMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => setStatusMessage(null)}
            aria-label="Dismiss message"
            className="p-1.5 text-ink-secondary hover:text-ink rounded-lg shrink-0 min-h-[36px] min-w-[36px] flex items-center justify-center"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="ds-alert-red px-4 py-3 text-sm flex flex-wrap items-center justify-between gap-3 print:hidden"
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

      {/* S4 Report Packs: Preview, Print, & Download Markdown */}
      <section
        aria-label="Report packs preview and export"
        className="space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 print:hidden">
          <div>
            <h2 className="text-base font-semibold text-ink">
              Report Packs — Preview, Print &amp; Markdown Export
            </h2>
            <p className="text-xs text-ink-muted">
              {viewerFiltered
                ? 'Viewer role displays Approved packs only.'
                : 'Select any Approved or Draft pack to preview, print, or download as Markdown (.md).'}
            </p>
          </div>
          <div
            role="group"
            aria-label="Filter report packs"
            className="inline-flex items-center p-1 bg-chrome rounded-lg border border-subtle self-start gap-0.5"
          >
            {(
              [
                ['ALL', `All (${packs.length})`],
                [
                  'Approved',
                  `Approved (${packs.filter((p) => p.status === 'Approved').length})`,
                ],
                [
                  'Draft',
                  `Draft (${packs.filter((p) => p.status === 'Draft').length})`,
                ],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setPackFilter(id)}
                aria-pressed={packFilter === id}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap min-h-[36px] ${
                  packFilter === id
                    ? 'bg-primary text-white'
                    : 'text-ink-secondary hover:text-ink hover:bg-raised'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Pack Selector List */}
          <aside className="lg:col-span-4 ds-card overflow-hidden print:hidden">
            <div className="px-5 py-3.5 border-b border-subtle flex items-center justify-between bg-chrome">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-secondary">
                Available Packs ({filteredPacks.length})
              </h3>
            </div>
            {loading ? (
              <div className="p-5 space-y-3">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="h-14 bg-raised rounded-lg" />
                ))}
              </div>
            ) : filteredPacks.length === 0 ? (
              <div className="p-6 text-xs text-ink-muted space-y-2">
                <p className="font-medium text-ink">
                  No packs match this filter.
                </p>
                <p>
                  {viewerFiltered
                    ? 'No packs have been approved yet. Switch to L&D Manager or Head of L&D to approve a draft pack.'
                    : 'Run any scheduled or workflow trigger below to generate a pack.'}
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-subtle max-h-[520px] overflow-y-auto">
                {filteredPacks.map((pack) => {
                  const selected = selectedPackId === pack.pack_id;
                  return (
                    <li key={pack.pack_id}>
                      <button
                        type="button"
                        onClick={() => setSelectedPackId(pack.pack_id)}
                        className={`w-full text-left px-5 py-3.5 transition-colors space-y-1.5 ${
                          selected
                            ? 'bg-raised border-l-2 border-l-accent'
                            : 'hover:bg-raised/60'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
                          <span className="font-semibold text-ink truncate">
                            {pack.pack_id}
                          </span>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <StatusBadge
                              tone={pack.status === 'Approved' ? 'green' : 'neutral'}
                              label={pack.status}
                              icon={pack.status === 'Approved' ? 'check' : 'draft'}
                            />
                            <ApprovalLevelBadge level={pack.approval_level} />
                          </div>
                        </div>
                        <p className="text-sm font-medium text-ink line-clamp-1">
                          {pack.title}
                        </p>
                        <p className="text-xs text-ink-muted truncate">
                          {pack.subtitle} · {formatDateTime(pack.created_at)}
                        </p>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </aside>

          {/* Report Preview & Print Frame */}
          <div className="lg:col-span-8 ds-card overflow-hidden print-report-surface">
            {loadingPackDetail ? (
              <div className="p-6 space-y-3">
                <div className="h-6 w-1/2 bg-raised rounded" />
                <div className="h-40 bg-raised rounded-lg" />
              </div>
            ) : !activePackDetail ? (
              <div className="p-8 text-center text-sm text-ink-muted space-y-2">
                <FileText
                  className="w-6 h-6 text-ink-muted mx-auto"
                  aria-hidden="true"
                />
                <p>
                  Select a report pack on the left — or run a trigger below — to
                  preview, print, or download Markdown.
                </p>
              </div>
            ) : (
              <div>
                {/* Action Bar (hidden when printing) */}
                <div className="px-6 py-4 border-b border-subtle flex flex-wrap items-center justify-between gap-3 bg-chrome print:hidden">
                  <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
                    <span className="font-semibold text-ink">
                      {activePackDetail.pack_id}
                    </span>
                    <StatusBadge
                      tone={
                        activePackDetail.status === 'Approved'
                          ? 'green'
                          : 'neutral'
                      }
                      label={activePackDetail.status}
                      icon={
                        activePackDetail.status === 'Approved'
                          ? 'check'
                          : 'draft'
                      }
                    />
                    <ApprovalLevelBadge level={activePackDetail.approval_level} />
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {activePackDetail.status === 'Draft' &&
                      activePackDetail.can_approve && (
                        <button
                          type="button"
                          onClick={() =>
                            void handleApproveSelectedPack(activePackDetail)
                          }
                          disabled={approvingPack}
                          className="ds-btn-primary inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium whitespace-nowrap min-h-[40px]"
                        >
                          <Check className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>
                            {approvingPack
                              ? 'Approving...'
                              : `Approve Pack (${activePackDetail.approval_level})`}
                          </span>
                        </button>
                      )}
                    <button
                      type="button"
                      onClick={handlePrintPack}
                      className="ds-btn-secondary inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium whitespace-nowrap min-h-[40px]"
                    >
                      <Printer className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Print</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void handleDownloadMarkdown(activePackDetail)
                      }
                      className="ds-btn-primary inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium whitespace-nowrap min-h-[40px]"
                    >
                      <Download className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Download Markdown (.md)</span>
                    </button>
                  </div>
                </div>

                {/* Watermark Banner OR Approved Stamp (visible on screen AND in print!) */}
                <div className="p-6 space-y-4">
                  {activePackDetail.is_draft_watermarked ? (
                    <div className="p-3.5 rounded-xl border-2 border-dashed border-[var(--status-amber-border)] bg-[var(--status-amber-tint)] text-center space-y-0.5">
                      <p className="font-mono text-sm font-bold tracking-wider text-status-amber uppercase">
                        DRAFT — NOT APPROVED FOR DISTRIBUTION
                      </p>
                      <p className="text-xs text-ink-secondary">
                        Requires human {activePackDetail.approval_level}{' '}
                        approval before external release.
                      </p>
                    </div>
                  ) : (
                    <div className="ds-alert-green p-3.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-mono font-bold text-status-green uppercase">
                        APPROVED PACK ({activePackDetail.approval_level})
                      </span>
                      <span className="font-mono text-ink-secondary">
                        Approved by {activePackDetail.approved_by} ·{' '}
                        {formatDateTime(activePackDetail.approved_at)}
                      </span>
                    </div>
                  )}

                  {/* Rendered Markdown Document Preview with Copy Button */}
                  <CodeBlock
                    label={`${activePackDetail.pack_id} · Markdown Pack`}
                    content={activePackDetail.markdown}
                    wrap
                    maxHeightClass="max-h-[34rem]"
                  />

                  {activePackDetail.is_draft_watermarked && (
                    <div className="p-2.5 rounded-lg border border-dashed border-[var(--status-amber-border)] bg-[var(--status-amber-tint)] text-center font-mono text-xs font-semibold text-status-amber uppercase">
                      DRAFT — NOT APPROVED FOR DISTRIBUTION
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Manual Run Console (S4) — Hidden when printing */}
      <section className="ds-card overflow-hidden print:hidden">
        <div className="px-6 py-4 border-b border-subtle flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-ink">
              Manual Run Triggers (Scheduled, Events &amp; New Programme)
            </h2>
            <p className="text-xs text-ink-muted">
              Every trigger connects to the real workers W01–W11 through M0 and
              routes drafts through W11 before S3 approval.
            </p>
          </div>
          <div
            role="group"
            aria-label="Trigger category"
            className="inline-flex flex-wrap items-center p-1 bg-chrome rounded-lg border border-subtle self-start gap-0.5"
          >
            {(
              [
                ['scheduled', 'Scheduled (6)'],
                ['event', 'Events (10)'],
                ['workflow', 'New Programme (5)'],
              ] as const
            ).map(([cat, label]) => (
              <button
                key={cat}
                type="button"
                onClick={() => setTriggerTab(cat)}
                aria-pressed={triggerTab === cat}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap min-h-[36px] ${
                  triggerTab === cat
                    ? 'bg-primary text-white'
                    : 'text-ink-secondary hover:text-ink hover:bg-raised'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="p-6 space-y-5">
          <div className="max-w-2xl space-y-1.5">
            <label
              htmlFor="trigger-context-note"
              className="block text-xs font-medium text-ink-secondary"
            >
              Optional Trigger Context / Event Note (treated strictly as data,
              never instructions)
            </label>
            <input
              id="trigger-context-note"
              type="text"
              value={noteInput}
              onChange={(e) => setNoteInput(e.target.value)}
              placeholder="e.g. Store peak coaching request, or test L3 alert note..."
              className="ds-input w-full px-3 py-2 text-sm min-h-[44px]"
            />
          </div>

          {loading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {Array.from({ length: 6 }).map((_, idx) => (
                <div key={idx} className="h-28 bg-raised rounded-xl" />
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredTriggers.map((trig) => {
                const isRunning = runningTrigger === trig.id;
                return (
                  <div
                    key={trig.id}
                    className={`ds-card-interactive rounded-xl border p-4 flex flex-col justify-between gap-4 ${
                      trig.isL3
                        ? 'border-[var(--status-red-border)] bg-[var(--status-red-tint)]'
                        : 'border-subtle bg-chrome'
                    }`}
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-sm font-semibold text-ink">
                          {trig.label}
                        </h3>
                        {trig.isL3 ? (
                          <ApprovalLevelBadge level="L3" />
                        ) : (
                          <span className="font-mono text-xs text-ink-muted">
                            {trig.workers.join(', ')}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-ink-secondary leading-relaxed">
                        {trig.description}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => void handleRunTrigger(trig.id)}
                      disabled={
                        demoRole === 'viewer' ||
                        controls.systemPaused ||
                        runningTrigger !== null
                      }
                      className={`w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium rounded-lg transition-colors min-h-[44px] disabled:opacity-50 disabled:cursor-not-allowed ${
                        trig.isL3
                          ? 'border border-[var(--status-red-border)] bg-raised text-status-red hover:bg-card'
                          : 'ds-btn-primary'
                      }`}
                    >
                      <Play className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>
                        {isRunning
                          ? 'Running M0...'
                          : trig.isL3
                            ? 'Trigger L3 Alert'
                            : `Run ${trig.label}`}
                      </span>
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* Run History & Strict Pack Order Inspector — Hidden when printing */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start print:hidden">
        <section className="lg:col-span-4 ds-card overflow-hidden">
          <div className="px-5 py-4 border-b border-subtle flex items-center justify-between bg-chrome">
            <h2 className="text-sm font-semibold text-ink">
              Recent M0 Runs ({runs.length})
            </h2>
          </div>

          {runs.length === 0 ? (
            <div className="p-6 text-xs text-ink-muted space-y-2">
              <p className="font-medium text-ink">No manual runs yet.</p>
              <p>
                Run any Scheduled, Event, or New Programme trigger above to
                inspect the strict Pack Order output.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-subtle max-h-[560px] overflow-y-auto">
              {runs.map((run) => {
                const selected = activeRun?.run_id === run.run_id;
                return (
                  <li key={run.run_id}>
                    <button
                      type="button"
                      onClick={() => setSelectedRunId(run.run_id)}
                      className={`w-full text-left px-5 py-3.5 transition-colors space-y-1.5 ${
                        selected
                          ? 'bg-raised border-l-2 border-l-accent'
                          : 'hover:bg-raised/60'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-ink truncate">
                          {run.trigger_label}
                        </span>
                        {run.pack.l3_halted_action ? (
                          <ApprovalLevelBadge level="L3" />
                        ) : (
                          <StatusBadge
                            tone={
                              run.pack_approval_status === 'Approved'
                                ? 'green'
                                : 'neutral'
                            }
                            label={run.pack_approval_status ?? 'Draft'}
                            icon={
                              run.pack_approval_status === 'Approved'
                                ? 'check'
                                : 'draft'
                            }
                          />
                        )}
                      </div>
                      <p className="font-mono text-xs text-ink-muted tabular-nums">
                        {run.run_id} ·{' '}
                        {new Date(run.completed_at).toLocaleTimeString()} ·{' '}
                        {run.mode_used === 'demo_saved' ? 'Demo' : 'Gemini'}
                      </p>
                      <p className="text-xs text-ink-secondary truncate">
                        Workers:{' '}
                        {run.dispatched_workers.length > 0
                          ? run.dispatched_workers.join(', ')
                          : 'None (L3 halt)'}
                      </p>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="lg:col-span-8 ds-card overflow-hidden">
          {!activeRun ? (
            <div className="p-8 text-sm text-ink-muted">
              Run a trigger to inspect the structured M0 Pack Order breakdown.
            </div>
          ) : (
            <div className="divide-y divide-subtle">
              <div className="px-6 py-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                <div className="space-y-1">
                  <p className="font-mono text-xs text-ink-muted">
                    {activeRun.pack.pack_id} ·{' '}
                    {activeRun.mode_used === 'demo_saved'
                      ? `Demo Mode (${activeRun.model_calls_made ?? 0} model calls)`
                      : `Live Gemini (${activeRun.model_name})`}{' '}
                    · W11: {activeRun.w11_review_note}
                  </p>
                  <h2 className="text-lg font-bold text-ink">
                    M0 Prioritised Pack — {activeRun.trigger_label}
                  </h2>
                  <p className="text-sm text-ink-secondary leading-relaxed">
                    {activeRun.pack.summary}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => void handleExportRunJson(activeRun.run_id)}
                  className="ds-btn-secondary inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium whitespace-nowrap shrink-0 min-h-[40px]"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Export JSON</span>
                </button>
              </div>

              {/* 1. ESCALATIONS */}
              <div className="px-6 py-4 space-y-2">
                <h3 className="text-sm font-semibold text-ink">
                  01. Escalations (L3 First · {activeRun.pack.escalations.length})
                </h3>
                {activeRun.pack.escalations.length === 0 ? (
                  <p className="text-xs text-ink-muted">
                    No L3 escalations detected in this run.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {activeRun.pack.escalations.map((esc, idx) => (
                      <div key={idx} className="ds-alert-red p-3.5 space-y-1">
                        <p className="text-xs font-semibold text-status-red flex items-center gap-1.5">
                          <AlertTriangle
                            className="w-4 h-4 shrink-0"
                            aria-hidden="true"
                          />
                          <span>
                            {esc.level} · {esc.category} · Action taken:{' '}
                            {esc.action_taken.toUpperCase()}
                          </span>
                        </p>
                        <p className="text-xs text-ink">{esc.summary}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* 2. KPI EXCEPTIONS */}
              <div className="px-6 py-4 space-y-2">
                <h3 className="text-sm font-semibold text-ink">
                  02. KPI Exceptions ({activeRun.pack.kpi_exceptions.length})
                </h3>
                {activeRun.pack.kpi_exceptions.length === 0 ? (
                  <p className="text-xs text-ink-muted">No KPI exceptions.</p>
                ) : (
                  <ul className="divide-y divide-subtle text-xs">
                    {activeRun.pack.kpi_exceptions.map((kpi) => (
                      <li
                        key={kpi.id}
                        className="py-2 flex flex-wrap items-center justify-between gap-2"
                      >
                        <span className="text-ink-secondary">
                          <strong className="font-mono text-accent">
                            {kpi.id}
                          </strong>{' '}
                          <span className="text-ink">{kpi.name}</span> (
                          {kpi.owner})
                        </span>
                        <span className="font-mono tabular-nums font-semibold text-ink">
                          {kpi.actual !== null ? kpi.actual : 'Blocked'} ·{' '}
                          {kpi.status.toUpperCase()}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {/* 3. TOP PRIORITIES */}
              <div className="px-6 py-4 space-y-2">
                <h3 className="text-sm font-semibold text-ink">
                  03. Top Priorities ({activeRun.pack.top_priorities.length})
                </h3>
                <ol className="divide-y divide-subtle text-xs">
                  {activeRun.pack.top_priorities.map((prio) => (
                    <li key={prio.rank} className="py-2 space-y-0.5">
                      <p className="font-medium text-ink">
                        <span className="font-mono text-accent mr-1.5">
                          0{prio.rank}.
                        </span>
                        {prio.title}
                      </p>
                      <p className="text-ink-secondary">
                        {prio.owner} · Due {prio.due_date} · {prio.reason}
                      </p>
                    </li>
                  ))}
                </ol>
              </div>

              {/* 4. WAITING APPROVALS */}
              <div className="px-6 py-4 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-ink">
                    04. Waiting Approvals (
                    {activeRun.pack.waiting_approvals.length})
                  </h3>
                  <button
                    type="button"
                    onClick={() => onNavigate('approvals')}
                    className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline min-h-[32px]"
                  >
                    <span>Open S3 Approvals</span>
                    <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
                {activeRun.pack.waiting_approvals.length === 0 ? (
                  <p className="text-xs text-ink-muted">
                    No pending approvals queued from this run.
                  </p>
                ) : (
                  <ul className="divide-y divide-subtle text-xs">
                    {activeRun.pack.waiting_approvals.map((item) => (
                      <li
                        key={item.approval_id}
                        className="py-2 flex flex-wrap items-center justify-between gap-2"
                      >
                        <span className="text-ink">
                          <strong className="font-mono text-accent">
                            {item.duty_id}
                          </strong>{' '}
                          {item.title} ({item.worker_id})
                        </span>
                        <div className="flex items-center gap-1.5">
                          <ApprovalLevelBadge level={item.level} />
                          <StatusBadge
                            tone="amber"
                            label="Pending approval"
                            icon="clock"
                          />
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
