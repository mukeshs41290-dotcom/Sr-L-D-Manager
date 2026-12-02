import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  Clock,
  Lock,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  X,
} from 'lucide-react';
import type {
  AnalyticsSnapshot,
  DemoRoleId,
  ProgrammeFinanceResult,
  ProgrammeGateNumber,
  ProgrammeGateRecord,
  ProgrammeRequestWorkflow,
  ProgrammeStageNumber,
} from '../../shared/types.ts';
import {
  createProgrammeWorkflowApi,
  decideProgrammeGateApi,
  fetchAnalytics,
  fetchProgrammeWorkflows,
  resetDatasetBaseline,
  runProgrammeStageApi,
  submitProgrammePilotApi,
  updateProgrammeFinance,
  type RuntimeControlsState,
} from '../lib/api.ts';
import {
  AlertIcon,
  ApprovalLevelBadge,
  StatusBadge,
} from '../components/ThemePrimitives.tsx';

interface ProgrammesPageProps {
  demoRole: DemoRoleId;
}

function renderStageStatusBadge(status: string) {
  switch (status) {
    case 'completed':
      return <StatusBadge tone="green" label="Completed" icon="check" />;
    case 'waiting_gate':
      return (
        <StatusBadge
          tone="blue"
          label="Waiting for gate approval"
          icon="clock"
        />
      );
    case 'rejected':
      return (
        <StatusBadge tone="red" label="Rejected — revise stage" icon="alert" />
      );
    default:
      return <StatusBadge tone="neutral" label="Not started" icon="draft" />;
  }
}

function renderGateStatusBadge(status: string) {
  switch (status) {
    case 'approved':
      return <StatusBadge tone="green" label="Approved" icon="check" />;
    case 'pending':
      return (
        <StatusBadge
          tone="blue"
          label="Pending human decision"
          icon="shield"
        />
      );
    case 'rejected':
      return (
        <StatusBadge tone="red" label="Rejected — revise stage" icon="alert" />
      );
    default:
      return <StatusBadge tone="neutral" label="Locked" icon="draft" />;
  }
}

function formatTime(iso: string): string {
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

export function ProgrammesPage({ demoRole }: ProgrammesPageProps) {
  // Workflow state
  const [workflows, setWorkflows] = useState<ProgrammeRequestWorkflow[]>([]);
  const [selectedWorkflowId, setSelectedWorkflowId] = useState<string | null>(
    null
  );
  const [sampleRequest, setSampleRequest] = useState<{
    title: string;
    business_problem: string;
    sponsor: string;
    target_audience: string;
    business_kpi: string;
    mandatory_programme_change?: boolean;
  } | null>(null);
  const [controls, setControls] = useState<RuntimeControlsState | null>(null);

  // Create request form
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [reqTitle, setReqTitle] = useState('');
  const [reqProblem, setReqProblem] = useState('');
  const [reqSponsor, setReqSponsor] = useState('');
  const [reqAudience, setReqAudience] = useState('');
  const [reqKpi, setReqKpi] = useState('');
  const [reqMandatory, setReqMandatory] = useState(false);
  const [creatingWorkflow, setCreatingWorkflow] = useState(false);

  // Stage / Gate / Pilot actions
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [rejectingGate, setRejectingGate] =
    useState<ProgrammeGateNumber | null>(null);
  const [gateRejectReason, setGateRejectReason] = useState('');

  // Human pilot form state
  const [pilotCohort, setPilotCohort] = useState('24');
  const [pilotScore, setPilotScore] = useState('84');
  const [pilotSat, setPilotSat] = useState('91');
  const [pilotIssues, setPilotIssues] = useState(
    'Two mobile quiz screens needed shorter wording for floor staff.'
  );
  const [pilotFixes, setPilotFixes] = useState(
    'Shortened quiz stems and verified mobile layout in W05 pre-launch checklist.'
  );

  // Seed programmes S2 finance state
  const [snapshot, setSnapshot] = useState<AnalyticsSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [resetting, setResetting] = useState(false);

  const [editingPrg, setEditingPrg] = useState<ProgrammeFinanceResult | null>(
    null
  );
  const [directCost, setDirectCost] = useState('');
  const [travelCost, setTravelCost] = useState('');
  const [learnerHours, setLearnerHours] = useState('');
  const [hourlyCost, setHourlyCost] = useState('');
  const [benefit, setBenefit] = useState('');
  const [isolationMethod, setIsolationMethod] = useState('');
  const [saving, setSaving] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [wfRes, snap] = await Promise.all([
        fetchProgrammeWorkflows(),
        fetchAnalytics(),
      ]);
      setWorkflows(wfRes.workflows);
      setSampleRequest(wfRes.sampleRequest);
      setControls(wfRes.controls);
      setSnapshot(snap);
      setSelectedWorkflowId((prev) => {
        if (prev && wfRes.workflows.some((w) => w.workflow_id === prev)) {
          return prev;
        }
        return wfRes.workflows[0]?.workflow_id ?? null;
      });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to load programmes.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const activeWorkflow = useMemo(
    () =>
      workflows.find((w) => w.workflow_id === selectedWorkflowId) ??
      workflows[0] ??
      null,
    [workflows, selectedWorkflowId]
  );

  const syncWorkflow = (updated: ProgrammeRequestWorkflow) => {
    setWorkflows((prev) => {
      const exists = prev.some((w) => w.workflow_id === updated.workflow_id);
      if (!exists) return [updated, ...prev];
      return prev.map((w) =>
        w.workflow_id === updated.workflow_id ? updated : w
      );
    });
    setSelectedWorkflowId(updated.workflow_id);
  };

  const handleLoadSampleRequest = () => {
    if (!sampleRequest) return;
    setReqTitle(sampleRequest.title);
    setReqProblem(sampleRequest.business_problem);
    setReqSponsor(sampleRequest.sponsor);
    setReqAudience(sampleRequest.target_audience);
    setReqKpi(sampleRequest.business_kpi);
    setReqMandatory(Boolean(sampleRequest.mandatory_programme_change));
    setShowCreateForm(true);
  };

  const handleCreateWorkflow = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingWorkflow(true);
    setError(null);
    setStatusMessage(null);
    try {
      const res = await createProgrammeWorkflowApi(
        {
          title: reqTitle,
          business_problem: reqProblem,
          sponsor: reqSponsor,
          target_audience: reqAudience,
          business_kpi: reqKpi,
          mandatory_programme_change: reqMandatory,
        },
        demoRole
      );
      syncWorkflow(res.workflow);
      setShowCreateForm(false);
      setStatusMessage(
        `Created programme workflow ${res.workflow.workflow_id}. Run Stage 1 (Needs Analysis) to start.`
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to create programme request.'
      );
    } finally {
      setCreatingWorkflow(false);
    }
  };

  const handleRunStage = async (stageNum: ProgrammeStageNumber) => {
    if (!activeWorkflow) return;
    setBusyAction(`stage-${stageNum}`);
    setError(null);
    setStatusMessage(null);
    try {
      const res = await runProgrammeStageApi(
        activeWorkflow.workflow_id,
        stageNum,
        {},
        demoRole
      );
      syncWorkflow(res.workflow);
      setStatusMessage(
        `Stage ${stageNum} completed (${res.run_id}). Total model calls in workflow: ${res.workflow.total_model_calls}.`
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : `Unable to run Stage ${stageNum}.`
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleSubmitPilot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeWorkflow) return;
    setBusyAction('pilot');
    setError(null);
    setStatusMessage(null);
    try {
      const res = await submitProgrammePilotApi(
        activeWorkflow.workflow_id,
        {
          cohort_size: Number(pilotCohort),
          avg_post_score: Number(pilotScore),
          satisfaction_pct: Number(pilotSat),
          issues_found: pilotIssues,
          fixes_applied: pilotFixes,
        },
        demoRole
      );
      syncWorkflow(res.workflow);
      setStatusMessage(
        'Pilot results recorded by human operator. Gate 3 is ready for approval.'
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to save pilot results.'
      );
    } finally {
      setBusyAction(null);
    }
  };

  const canDecideGate = (gate: ProgrammeGateRecord): boolean => {
    if (demoRole === 'viewer') return false;
    if (gate.level === 'L2' && demoRole !== 'head_of_ld') return false;
    return true;
  };

  const handleDecideGate = async (
    gateNum: ProgrammeGateNumber,
    decision: 'Approved' | 'Rejected',
    reason?: string
  ) => {
    if (!activeWorkflow) return;
    setBusyAction(`gate-${gateNum}`);
    setError(null);
    setStatusMessage(null);
    try {
      const res = await decideProgrammeGateApi(
        activeWorkflow.workflow_id,
        gateNum,
        { decision, reason },
        demoRole
      );
      syncWorkflow(res.workflow);
      setRejectingGate(null);
      setGateRejectReason('');
      setStatusMessage(
        `Gate ${gateNum} ${decision.toLowerCase()} by ${demoRole.replace(/_/g, ' ')}.`
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : `Unable to decide Gate ${gateNum}.`
      );
    } finally {
      setBusyAction(null);
    }
  };

  // Seed Finance Edit handlers
  const openEditor = (prg: ProgrammeFinanceResult) => {
    setEditingPrg(prg);
    setDirectCost(String(prg.direct_cost));
    setTravelCost(String(prg.travel_cost));
    setLearnerHours(String(prg.learner_hours));
    setHourlyCost(String(prg.hourly_cost));
    setBenefit(
      prg.attributable_benefit !== null ? String(prg.attributable_benefit) : ''
    );
    setIsolationMethod(prg.isolation_method);
    setEditError(null);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPrg) return;
    setSaving(true);
    setEditError(null);
    setStatusMessage(null);
    try {
      const res = await updateProgrammeFinance(
        editingPrg.programme_id,
        {
          direct_cost: Number(directCost),
          travel_cost: Number(travelCost),
          learner_hours: Number(learnerHours),
          hourly_cost: Number(hourlyCost),
          attributable_benefit: benefit.trim() === '' ? null : Number(benefit),
          isolation_method: isolationMethod,
        },
        demoRole
      );
      setSnapshot(res.snapshot);
      setStatusMessage(
        `Updated ${editingPrg.programme_id} and recalculated cost & ROI on server.`
      );
      setEditingPrg(null);
    } catch (err) {
      setEditError(
        err instanceof Error ? err.message : 'Unable to save programme update.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleResetDataset = async () => {
    setResetting(true);
    setError(null);
    setStatusMessage(null);
    try {
      const res = await resetDatasetBaseline(demoRole);
      setSnapshot(res.snapshot);
      await loadData();
      setStatusMessage(
        'Restored fictional sample dataset and cleared programme workflows.'
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to reset sample dataset.'
      );
    } finally {
      setResetting(false);
    }
  };

  // Helper to check if a stage is unlocked by prior gates
  const getStageLockReason = (
    wf: ProgrammeRequestWorkflow,
    stageNum: ProgrammeStageNumber
  ): string | null => {
    if (stageNum === 2) {
      const g1 = wf.gates.find((g) => g.gate === 1);
      if (g1?.status !== 'approved') {
        return 'Blocked by Gate 1 (L1 human approval required after Stage 1).';
      }
    }
    if (stageNum === 3) {
      const g2 = wf.gates.find((g) => g.gate === 2);
      if (g2?.status !== 'approved') {
        return 'Blocked by Gate 2 (L1 human approval required after Stage 2).';
      }
    }
    if (stageNum === 4) {
      const s3 = wf.stages.find((s) => s.stage === 3);
      if (s3?.status !== 'completed') {
        return 'Complete Stage 3 (Build, Schedule, LMS, Cost & Compliance) first.';
      }
    }
    if (stageNum === 5) {
      const g3 = wf.gates.find((g) => g.gate === 3);
      if (g3?.status !== 'approved') {
        return `Blocked by Gate 3 (${g3?.level ?? 'L1'} human approval + pilot results required).`;
      }
    }
    return null;
  };

  return (
    <div className="space-y-8">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
            <span className="font-semibold text-ink">
              Fictional sample data
            </span>
            <span aria-hidden="true">·</span>
            <span>5-Stage / 3-Gate Programme Pipeline</span>
            <span aria-hidden="true">·</span>
            <span>
              {controls?.demoMode
                ? 'Demo mode (0 model calls)'
                : 'Live Gemini mode'}
            </span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-ink">
            Programmes &amp; New Request Workflow
          </h1>
          <p className="text-sm text-ink-secondary max-w-3xl">
            Take a new training request from Needs Analysis (W02) to Evaluation
            (W06 → W01), stopping at all three human approval gates with full
            version tracking and audit history.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {demoRole !== 'viewer' && (
            <button
              type="button"
              onClick={() => {
                if (!showCreateForm && !reqTitle && sampleRequest) {
                  handleLoadSampleRequest();
                } else {
                  setShowCreateForm((v) => !v);
                }
              }}
              className="ds-btn-primary inline-flex items-center gap-2 px-4 py-2 text-xs font-medium whitespace-nowrap min-h-[44px]"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>
                {showCreateForm ? 'Close Request Form' : 'New Programme Request'}
              </span>
            </button>
          )}
          {demoRole === 'head_of_ld' && (
            <button
              type="button"
              onClick={handleResetDataset}
              disabled={resetting}
              className="ds-btn-secondary inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium whitespace-nowrap min-h-[44px]"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{resetting ? 'Resetting...' : 'Reset Sample Seed'}</span>
            </button>
          )}
        </div>
      </div>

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

      {/* Create New Programme Request Form */}
      {showCreateForm && demoRole !== 'viewer' && (
        <section
          aria-label="Create new programme request"
          className="ds-card p-6 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-subtle pb-3">
            <div>
              <h2 className="text-base font-semibold text-ink">
                Create New Programme Request
              </h2>
              <p className="text-xs text-ink-muted">
                Starts at Stage 1 (W02 Needs Analysis). Demo mode executes all 5
                stages with 0 model calls.
              </p>
            </div>
            {sampleRequest && (
              <button
                type="button"
                onClick={handleLoadSampleRequest}
                className="ds-btn-secondary px-3 py-1.5 text-xs font-medium whitespace-nowrap min-h-[38px]"
              >
                Load Sample Request
              </button>
            )}
          </div>

          <form onSubmit={handleCreateWorkflow} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1">
                <label
                  htmlFor="wf-title"
                  className="block text-xs font-semibold text-ink-secondary"
                >
                  Programme Title
                </label>
                <input
                  id="wf-title"
                  type="text"
                  value={reqTitle}
                  onChange={(e) => setReqTitle(e.target.value)}
                  required
                  placeholder="e.g. Store Supervisor Shift Handover & Loss Prevention"
                  className="ds-input w-full px-3 py-2 text-sm min-h-[44px]"
                />
              </div>
              <div className="space-y-1">
                <label
                  htmlFor="wf-sponsor"
                  className="block text-xs font-semibold text-ink-secondary"
                >
                  Business Sponsor
                </label>
                <input
                  id="wf-sponsor"
                  type="text"
                  value={reqSponsor}
                  onChange={(e) => setReqSponsor(e.target.value)}
                  required
                  placeholder="e.g. Regional Operations Director"
                  className="ds-input w-full px-3 py-2 text-sm min-h-[44px]"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label
                htmlFor="wf-problem"
                className="block text-xs font-semibold text-ink-secondary"
              >
                Business Problem &amp; Evidence
              </label>
              <textarea
                id="wf-problem"
                rows={2}
                value={reqProblem}
                onChange={(e) => setReqProblem(e.target.value)}
                required
                placeholder="Describe the measurable operational gap, root cause hypothesis, and why capability building is needed..."
                className="ds-input w-full px-3 py-2 text-sm"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1">
                <label
                  htmlFor="wf-audience"
                  className="block text-xs font-semibold text-ink-secondary"
                >
                  Target Audience
                </label>
                <input
                  id="wf-audience"
                  type="text"
                  value={reqAudience}
                  onChange={(e) => setReqAudience(e.target.value)}
                  required
                  placeholder="e.g. 120 Assistant Store Managers across 30 sites"
                  className="ds-input w-full px-3 py-2 text-sm min-h-[44px]"
                />
              </div>
              <div className="space-y-1">
                <label
                  htmlFor="wf-kpi"
                  className="block text-xs font-semibold text-ink-secondary"
                >
                  Target Business KPI (Level 4)
                </label>
                <input
                  id="wf-kpi"
                  type="text"
                  value={reqKpi}
                  onChange={(e) => setReqKpi(e.target.value)}
                  required
                  placeholder="e.g. Reduce stock shrinkage from 2.4% to 1.6% in 90 days"
                  className="ds-input w-full px-3 py-2 text-sm min-h-[44px]"
                />
              </div>
            </div>

            <label className="flex items-start gap-2.5 text-xs text-ink-secondary cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={reqMandatory}
                onChange={(e) => setReqMandatory(e.target.checked)}
                className="mt-0.5 rounded border-control accent-primary"
              />
              <span>
                <strong className="text-ink">
                  Mandatory / compliance programme change
                </strong>{' '}
                — elevates Gate 3 launch approval from L1 (L&amp;D Manager) to L2
                (Head of L&amp;D required).
              </span>
            </label>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-subtle">
              <button
                type="button"
                onClick={() => setShowCreateForm(false)}
                className="ds-btn-secondary px-4 py-2 text-xs font-medium min-h-[44px]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={creatingWorkflow}
                className="ds-btn-primary px-4 py-2 text-xs font-medium min-h-[44px]"
              >
                {creatingWorkflow ? 'Creating...' : 'Create Programme Workflow'}
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Active Programme Workflow Pipeline (Featured Programme Card) */}
      <section
        aria-label="New programme workflow pipeline"
        className="ds-card-featured overflow-hidden"
      >
        <div className="px-6 py-4 border-b border-subtle flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-ink">
              New Programme Workflow (Stages 1–5 &amp; Gates 1–3)
            </h2>
            <p className="text-xs text-ink-muted">
              Hard gates block progression until a human approves at the
              required level (L1 / L2).
            </p>
          </div>
          {workflows.length > 1 && (
            <div className="flex flex-wrap items-center gap-1.5">
              {workflows.map((wf) => (
                <button
                  key={wf.workflow_id}
                  type="button"
                  onClick={() => setSelectedWorkflowId(wf.workflow_id)}
                  className={`px-3 py-1.5 text-xs font-mono rounded-lg border transition-colors whitespace-nowrap min-h-[36px] ${
                    activeWorkflow?.workflow_id === wf.workflow_id
                      ? 'bg-primary text-white border-primary'
                      : 'bg-chrome text-ink-secondary border-control hover:bg-raised hover:text-ink'
                  }`}
                >
                  {wf.workflow_id}
                </button>
              ))}
            </div>
          )}
        </div>

        {loading ? (
          <div className="p-6 space-y-3">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-14 bg-raised rounded-lg" />
            ))}
          </div>
        ) : !activeWorkflow ? (
          <div className="p-8 text-center space-y-3">
            <p className="text-sm text-ink-secondary max-w-xl mx-auto">
              No programme request workflows started yet. Create a sample
              request to walk it through Needs Analysis, Design, Build, Pilot,
              and Evaluation — stopping at all three approval gates.
            </p>
            {demoRole !== 'viewer' && (
              <button
                type="button"
                onClick={handleLoadSampleRequest}
                className="ds-btn-primary inline-flex items-center gap-2 px-4 py-2 text-xs font-medium min-h-[44px]"
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
                <span>Start Sample Programme Request</span>
              </button>
            )}
          </div>
        ) : (
          <div className="divide-y divide-subtle">
            {/* Active Workflow Metadata Header */}
            <div className="p-6 bg-chrome/60 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
                  <span className="font-semibold text-ink">
                    {activeWorkflow.workflow_id}
                  </span>
                  <StatusBadge
                    tone={
                      activeWorkflow.status === 'completed'
                        ? 'green'
                        : activeWorkflow.status === 'stopped_gate_1'
                          ? 'red'
                          : 'blue'
                    }
                    label={
                      activeWorkflow.status === 'completed'
                        ? 'Completed (All 5 stages & 3 gates)'
                        : activeWorkflow.status === 'stopped_gate_1'
                          ? 'Stopped at Gate 1 (Non-training root cause)'
                          : `In Progress · Stage ${activeWorkflow.current_stage} of 5`
                    }
                    icon={
                      activeWorkflow.status === 'completed'
                        ? 'check'
                        : activeWorkflow.status === 'stopped_gate_1'
                          ? 'alert'
                          : 'clock'
                    }
                  />
                  <span className="text-ink-muted">·</span>
                  <span className="text-ink-secondary tabular-nums">
                    Model calls: {activeWorkflow.total_model_calls}
                  </span>
                  {activeWorkflow.mandatory_programme_change && (
                    <StatusBadge
                      tone="amber"
                      label="Mandatory Change (Gate 3 = L2)"
                      icon="alert"
                    />
                  )}
                </div>
                <span className="font-mono text-xs text-ink-muted">
                  Created {formatTime(activeWorkflow.created_at)}
                </span>
              </div>

              <h3 className="text-lg font-semibold text-ink">
                {activeWorkflow.title}
              </h3>
              <p className="text-xs text-ink-secondary leading-relaxed">
                {activeWorkflow.business_problem}
              </p>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-muted pt-1">
                <span>
                  <strong className="text-ink-secondary">Sponsor:</strong>{' '}
                  {activeWorkflow.sponsor}
                </span>
                <span>
                  <strong className="text-ink-secondary">Audience:</strong>{' '}
                  {activeWorkflow.target_audience}
                </span>
                <span>
                  <strong className="text-ink-secondary">Level 4 KPI:</strong>{' '}
                  {activeWorkflow.business_kpi}
                </span>
              </div>
            </div>

            {/* 5 Stages & 3 Gates Sequential Flow */}
            <div className="divide-y divide-subtle">
              {activeWorkflow.stages.map((stage) => {
                const lockReason = getStageLockReason(
                  activeWorkflow,
                  stage.stage
                );
                const latestVersion =
                  stage.versions[stage.versions.length - 1] ?? null;

                // Gate directly after Stage 1 (Gate 1), Stage 2 (Gate 2), Stage 4 (Gate 3)
                const followingGateNum: ProgrammeGateNumber | null =
                  stage.stage === 1
                    ? 1
                    : stage.stage === 2
                      ? 2
                      : stage.stage === 4
                        ? 3
                        : null;
                const followingGate = followingGateNum
                  ? (activeWorkflow.gates.find(
                      (g) => g.gate === followingGateNum
                    ) ?? null)
                  : null;

                return (
                  <React.Fragment key={stage.stage}>
                    {/* Stage Row */}
                    <div className="p-6 space-y-3 bg-card">
                      <div className="flex flex-col md:flex-row md:items-start justify-between gap-3">
                        <div className="space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
                            <span className="font-semibold text-ink">
                              STAGE {stage.stage} OF 5
                            </span>
                            <span className="text-ink-muted">·</span>
                            <span className="text-ink-secondary">
                              Workers: {stage.workers.join(', ')}
                            </span>
                            {renderStageStatusBadge(stage.status)}
                            {stage.versions.length > 0 && (
                              <span className="text-ink-muted tabular-nums">
                                · v{stage.versions.length}
                              </span>
                            )}
                          </div>
                          <h4 className="text-sm font-semibold text-ink">
                            {stage.name}
                          </h4>
                          {lockReason && (
                            <p className="text-xs text-status-amber flex items-center gap-1.5">
                              <Lock
                                className="w-3.5 h-3.5 shrink-0"
                                aria-hidden="true"
                              />
                              <span>{lockReason}</span>
                            </p>
                          )}
                        </div>

                        <div className="shrink-0">
                          <button
                            type="button"
                            onClick={() => void handleRunStage(stage.stage)}
                            disabled={
                              demoRole === 'viewer' ||
                              Boolean(lockReason) ||
                              busyAction !== null
                            }
                            className="ds-btn-primary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium whitespace-nowrap min-h-[44px]"
                          >
                            <Play className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>
                              {busyAction === `stage-${stage.stage}`
                                ? `Running Stage ${stage.stage}...`
                                : stage.versions.length > 0
                                  ? `Re-run Stage ${stage.stage} (v${stage.versions.length + 1})`
                                  : `Run Stage ${stage.stage}`}
                            </span>
                          </button>
                        </div>
                      </div>

                      {latestVersion && (
                        <div className="p-3.5 bg-chrome border border-subtle rounded-lg text-xs space-y-1.5">
                          <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-ink-muted">
                            <span>
                              Latest output:{' '}
                              <strong className="text-ink">
                                v{latestVersion.version}
                              </strong>{' '}
                              · {latestVersion.run_id} · {latestVersion.w11_note}
                            </span>
                            <span className="tabular-nums">
                              {formatTime(latestVersion.executed_at)} ·{' '}
                              {latestVersion.model_calls_made} model call(s)
                            </span>
                          </div>
                          <p className="text-ink-secondary leading-relaxed">
                            {latestVersion.summary}
                          </p>
                        </div>
                      )}

                      {/* Stage 4 Human Pilot Results Entry Form */}
                      {stage.stage === 4 &&
                        (stage.status === 'waiting_gate' ||
                          stage.status === 'completed') && (
                          <div className="ds-alert-blue p-4 space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div>
                                <h5 className="text-xs font-semibold text-ink">
                                  Human Pilot Results Entry (Required Before Gate
                                  3 Launch Approval)
                                </h5>
                                <p className="text-xs text-ink-secondary">
                                  Agents never fabricate pilot outcomes. Enter
                                  actual cohort results to unlock Gate 3
                                  approval.
                                </p>
                              </div>
                              {activeWorkflow.pilot_results && (
                                <StatusBadge
                                  tone="green"
                                  label={`Pilot recorded by ${activeWorkflow.pilot_results.entered_by}`}
                                  icon="check"
                                />
                              )}
                            </div>

                            {activeWorkflow.pilot_results ? (
                              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs pt-1">
                                <div>
                                  <span className="text-ink-muted block">
                                    Cohort Size
                                  </span>
                                  <span className="font-mono font-semibold text-ink tabular-nums">
                                    {activeWorkflow.pilot_results.cohort_size}{' '}
                                    learners
                                  </span>
                                </div>
                                <div>
                                  <span className="text-ink-muted block">
                                    Avg Post-Score
                                  </span>
                                  <span className="font-mono font-semibold text-ink tabular-nums">
                                    {activeWorkflow.pilot_results.avg_post_score}%
                                  </span>
                                </div>
                                <div>
                                  <span className="text-ink-muted block">
                                    Satisfaction
                                  </span>
                                  <span className="font-mono font-semibold text-ink tabular-nums">
                                    {
                                      activeWorkflow.pilot_results
                                        .satisfaction_pct
                                    }
                                    %
                                  </span>
                                </div>
                                <div className="sm:col-span-3 text-ink-secondary">
                                  <strong className="text-ink">
                                    Issues found:
                                  </strong>{' '}
                                  {activeWorkflow.pilot_results.issues_found} ·{' '}
                                  <strong className="text-ink">
                                    Fixes applied:
                                  </strong>{' '}
                                  {activeWorkflow.pilot_results.fixes_applied}
                                </div>
                              </div>
                            ) : demoRole !== 'viewer' ? (
                              <form
                                onSubmit={handleSubmitPilot}
                                className="space-y-3 pt-1"
                              >
                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                  <div>
                                    <label
                                      htmlFor="pilot-cohort"
                                      className="block text-xs font-medium text-ink-secondary mb-1"
                                    >
                                      Cohort Size
                                    </label>
                                    <input
                                      id="pilot-cohort"
                                      type="number"
                                      min="1"
                                      value={pilotCohort}
                                      onChange={(e) =>
                                        setPilotCohort(e.target.value)
                                      }
                                      required
                                      className="ds-input w-full px-2.5 py-1.5 text-xs font-mono min-h-[40px]"
                                    />
                                  </div>
                                  <div>
                                    <label
                                      htmlFor="pilot-score"
                                      className="block text-xs font-medium text-ink-secondary mb-1"
                                    >
                                      Avg Post-Score (%)
                                    </label>
                                    <input
                                      id="pilot-score"
                                      type="number"
                                      min="0"
                                      max="100"
                                      value={pilotScore}
                                      onChange={(e) =>
                                        setPilotScore(e.target.value)
                                      }
                                      required
                                      className="ds-input w-full px-2.5 py-1.5 text-xs font-mono min-h-[40px]"
                                    />
                                  </div>
                                  <div>
                                    <label
                                      htmlFor="pilot-sat"
                                      className="block text-xs font-medium text-ink-secondary mb-1"
                                    >
                                      Satisfaction (%)
                                    </label>
                                    <input
                                      id="pilot-sat"
                                      type="number"
                                      min="0"
                                      max="100"
                                      value={pilotSat}
                                      onChange={(e) =>
                                        setPilotSat(e.target.value)
                                      }
                                      required
                                      className="ds-input w-full px-2.5 py-1.5 text-xs font-mono min-h-[40px]"
                                    />
                                  </div>
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                  <div>
                                    <label
                                      htmlFor="pilot-issues"
                                      className="block text-xs font-medium text-ink-secondary mb-1"
                                    >
                                      Issues Found
                                    </label>
                                    <input
                                      id="pilot-issues"
                                      type="text"
                                      value={pilotIssues}
                                      onChange={(e) =>
                                        setPilotIssues(e.target.value)
                                      }
                                      required
                                      className="ds-input w-full px-2.5 py-1.5 text-xs min-h-[40px]"
                                    />
                                  </div>
                                  <div>
                                    <label
                                      htmlFor="pilot-fixes"
                                      className="block text-xs font-medium text-ink-secondary mb-1"
                                    >
                                      Fixes Applied
                                    </label>
                                    <input
                                      id="pilot-fixes"
                                      type="text"
                                      value={pilotFixes}
                                      onChange={(e) =>
                                        setPilotFixes(e.target.value)
                                      }
                                      required
                                      className="ds-input w-full px-2.5 py-1.5 text-xs min-h-[40px]"
                                    />
                                  </div>
                                </div>
                                <div className="flex justify-end">
                                  <button
                                    type="submit"
                                    disabled={busyAction !== null}
                                    className="ds-btn-primary px-3.5 py-2 text-xs font-medium min-h-[44px]"
                                  >
                                    {busyAction === 'pilot'
                                      ? 'Saving...'
                                      : 'Save Human Pilot Results'}
                                  </button>
                                </div>
                              </form>
                            ) : (
                              <p className="text-xs text-ink-muted">
                                Switch to L&amp;D Manager or Head of L&amp;D to
                                enter pilot results.
                              </p>
                            )}
                          </div>
                        )}
                    </div>

                    {/* Following Hard Approval Gate Row — Blue Highlight for Human Approval Gates */}
                    {followingGate && (
                      <div
                        className={`px-6 py-4 space-y-3 border-l-4 ${
                          followingGate.status === 'approved'
                            ? 'bg-chrome/80 border-l-status-green'
                            : followingGate.status === 'pending'
                              ? 'bg-[var(--status-blue-tint)] border-l-accent'
                              : followingGate.status === 'rejected'
                                ? 'bg-[var(--status-red-tint)] border-l-status-red'
                                : 'bg-chrome/50 border-l-primary'
                        }`}
                      >
                        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                          <div className="space-y-1.5">
                            <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
                              <ShieldAlert
                                className={`w-4 h-4 shrink-0 ${
                                  followingGate.status === 'approved'
                                    ? 'text-status-green'
                                    : followingGate.status === 'rejected'
                                      ? 'text-status-red'
                                      : 'text-accent'
                                }`}
                                aria-hidden="true"
                              />
                              <span className="font-bold text-ink">
                                GATE {followingGate.gate}
                              </span>
                              <ApprovalLevelBadge level={followingGate.level} />
                              {renderGateStatusBadge(followingGate.status)}
                              {followingGate.approval_id && (
                                <span className="text-ink-muted">
                                  · S3 ID: {followingGate.approval_id}
                                </span>
                              )}
                            </div>
                            <p className="text-xs font-medium text-ink">
                              {followingGate.label} —{' '}
                              <span className="text-ink-secondary font-normal">
                                {followingGate.level === 'L2'
                                  ? 'Head of L&D required'
                                  : 'L&D Manager or Head of L&D required'}
                              </span>
                            </p>
                            {followingGate.decided_by && (
                              <p className="text-xs text-ink-secondary">
                                Decision by{' '}
                                <strong className="text-ink">
                                  {followingGate.decided_by}
                                </strong>{' '}
                                {followingGate.decided_at
                                  ? `at ${formatTime(followingGate.decided_at)}`
                                  : ''}
                                {followingGate.reason
                                  ? ` — "${followingGate.reason}"`
                                  : ''}
                              </p>
                            )}
                          </div>

                          {followingGate.status === 'pending' && (
                            <div className="flex flex-wrap items-center gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={() =>
                                  void handleDecideGate(
                                    followingGate.gate,
                                    'Approved'
                                  )
                                }
                                disabled={
                                  !canDecideGate(followingGate) ||
                                  busyAction !== null ||
                                  (followingGate.gate === 3 &&
                                    !activeWorkflow.pilot_results)
                                }
                                title={
                                  followingGate.gate === 3 &&
                                  !activeWorkflow.pilot_results
                                    ? 'Enter human pilot results above before approving Gate 3'
                                    : !canDecideGate(followingGate)
                                      ? followingGate.level === 'L2'
                                        ? 'Requires Head of L&D role for L2 approval'
                                        : 'Viewer role is read-only'
                                      : `Approve Gate ${followingGate.gate}`
                                }
                                className="ds-btn-primary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium whitespace-nowrap min-h-[44px]"
                              >
                                <Check
                                  className="w-3.5 h-3.5"
                                  aria-hidden="true"
                                />
                                <span>
                                  Approve Gate {followingGate.gate} (
                                  {followingGate.level})
                                </span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setRejectingGate(followingGate.gate);
                                  setGateRejectReason('');
                                }}
                                disabled={
                                  !canDecideGate(followingGate) ||
                                  busyAction !== null
                                }
                                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-[var(--status-red-border)] bg-[var(--status-red-tint)] text-status-red hover:bg-raised disabled:opacity-45 whitespace-nowrap min-h-[44px]"
                              >
                                <X className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>Reject</span>
                              </button>
                            </div>
                          )}
                        </div>

                        {rejectingGate === followingGate.gate && (
                          <form
                            onSubmit={(e) => {
                              e.preventDefault();
                              void handleDecideGate(
                                followingGate.gate,
                                'Rejected',
                                gateRejectReason
                              );
                            }}
                            className="flex flex-col sm:flex-row gap-2 pt-3 border-t border-subtle"
                          >
                            <input
                              type="text"
                              value={gateRejectReason}
                              onChange={(e) =>
                                setGateRejectReason(e.target.value)
                              }
                              required
                              placeholder="Enter required reason for gate rejection..."
                              className="ds-input flex-1 px-3 py-2 text-xs min-h-[44px]"
                            />
                            <div className="flex items-center gap-2">
                              <button
                                type="submit"
                                disabled={busyAction !== null}
                                className="px-3.5 py-2 text-xs font-medium rounded-lg border border-[var(--status-red-border)] bg-[var(--status-red-tint)] text-status-red hover:bg-raised whitespace-nowrap min-h-[44px]"
                              >
                                Confirm Reject
                              </button>
                              <button
                                type="button"
                                onClick={() => setRejectingGate(null)}
                                className="ds-btn-secondary px-3 py-2 text-xs font-medium whitespace-nowrap min-h-[44px]"
                              >
                                Cancel
                              </button>
                            </div>
                          </form>
                        )}
                      </div>
                    )}
                  </React.Fragment>
                );
              })}
            </div>

            {/* Versions & Audit History Panel */}
            <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-subtle bg-card">
              <div className="p-6 space-y-3">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                  Stage Versions
                </h3>
                {activeWorkflow.stages.every(
                  (s) => s.versions.length === 0
                ) ? (
                  <p className="text-xs text-ink-muted">
                    No stage versions generated yet. Run Stage 1 to create v1.
                  </p>
                ) : (
                  <ul className="divide-y divide-subtle text-xs">
                    {activeWorkflow.stages.flatMap((s) =>
                      s.versions.map((ver) => (
                        <li
                          key={`${s.stage}-${ver.version}`}
                          className="py-2.5 first:pt-0 last:pb-0 space-y-0.5"
                        >
                          <div className="flex items-center justify-between gap-2 font-mono">
                            <span className="font-semibold text-ink">
                              Stage {s.stage} · v{ver.version} ({ver.run_id})
                            </span>
                            <span className="text-ink-muted tabular-nums">
                              {formatTime(ver.executed_at)}
                            </span>
                          </div>
                          <p className="text-ink-secondary">{ver.w11_note}</p>
                        </li>
                      ))
                    )}
                  </ul>
                )}
              </div>

              <div className="p-6 space-y-3">
                <div className="flex items-center gap-1.5">
                  <Clock
                    className="w-3.5 h-3.5 text-ink-muted"
                    aria-hidden="true"
                  />
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                    Workflow History ({activeWorkflow.history.length} events)
                  </h3>
                </div>
                <ul className="divide-y divide-subtle text-xs max-h-64 overflow-y-auto pr-1">
                  {activeWorkflow.history.map((evt) => (
                    <li
                      key={evt.event_id}
                      className="py-2.5 first:pt-0 last:pb-0 space-y-0.5"
                    >
                      <div className="flex items-center justify-between gap-2 font-mono">
                        <span className="font-semibold text-ink">
                          {evt.event_type} · {evt.actor_role}
                        </span>
                        <span className="text-ink-muted tabular-nums">
                          {formatTime(evt.timestamp)}
                        </span>
                      </div>
                      <p className="text-ink-secondary">{evt.detail}</p>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Seed Retail Programmes Cost & ROI Table (S2) */}
      <section className="ds-card overflow-hidden">
        <div className="px-6 py-4 border-b border-subtle space-y-0.5">
          <h2 className="text-base font-semibold text-ink">
            Seed Retail Programmes — S2 Cost &amp; ROI Register
          </h2>
          <p className="text-xs text-ink-muted">
            Programme cost = direct + travel + (learner hours × hourly cost).
            ROI is automatically Blocked when the isolation method is blank.
          </p>
        </div>

        {loading || !snapshot ? (
          <div className="p-6 space-y-3">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div key={idx} className="h-8 bg-raised rounded" />
            ))}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="ds-table">
              <thead>
                <tr>
                  <th className="py-3 pl-6 pr-3 w-24">ID</th>
                  <th className="py-3 px-3">Programme &amp; Business KPI</th>
                  <th className="py-3 px-3 text-right w-28">Total Cost</th>
                  <th className="py-3 px-3 text-right w-28">Benefit</th>
                  <th className="py-3 px-3 text-right w-28">Net Benefit</th>
                  <th className="py-3 px-3 w-48">Isolation Method</th>
                  <th className="py-3 px-3 text-right w-32">ROI</th>
                  <th className="py-3 pl-3 pr-6 text-right w-20">Action</th>
                </tr>
              </thead>
              <tbody className="text-sm">
                {snapshot.programmes.map((prg) => (
                  <tr key={prg.programme_id}>
                    <td className="py-3.5 pl-6 pr-3 font-mono text-xs font-semibold text-accent align-top whitespace-nowrap">
                      {prg.programme_id}
                    </td>
                    <td className="py-3.5 px-3 align-top">
                      <p className="font-medium text-ink">{prg.name}</p>
                      <p className="text-xs text-ink-muted">
                        {prg.status} · {prg.business_kpi} · Baseline{' '}
                        {prg.baseline} → Target {prg.target} · Due{' '}
                        {prg.due_date}
                      </p>
                    </td>
                    <td className="py-3.5 px-3 text-right font-mono text-xs font-semibold text-ink tabular-nums align-top whitespace-nowrap">
                      {prg.programme_cost.toLocaleString()}
                    </td>
                    <td className="py-3.5 px-3 text-right font-mono text-xs text-ink-secondary tabular-nums align-top whitespace-nowrap">
                      {prg.attributable_benefit !== null
                        ? prg.attributable_benefit.toLocaleString()
                        : 'Missing'}
                    </td>
                    <td className="py-3.5 px-3 text-right font-mono text-xs text-ink tabular-nums align-top whitespace-nowrap">
                      {prg.net_benefit !== null
                        ? prg.net_benefit.toLocaleString()
                        : '—'}
                    </td>
                    <td className="py-3.5 px-3 text-xs align-top">
                      {prg.isolation_method ? (
                        <span className="text-ink-secondary">
                          {prg.isolation_method}
                        </span>
                      ) : (
                        <StatusBadge
                          tone="amber"
                          label="Blank (ROI blocked)"
                          icon="alert"
                        />
                      )}
                    </td>
                    <td className="py-3.5 px-3 text-right align-top whitespace-nowrap">
                      {prg.roi_status === 'calculated' &&
                      prg.roi_pct !== null ? (
                        <StatusBadge
                          tone={prg.roi_pct >= 0 ? 'green' : 'red'}
                          label={`${prg.roi_pct.toFixed(1)}%`}
                          icon={prg.roi_pct >= 0 ? 'check' : 'alert'}
                        />
                      ) : (
                        <span title={prg.blocked_reason ?? 'Blocked'}>
                          <StatusBadge
                            tone="neutral"
                            label="Blocked"
                            icon="draft"
                          />
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 pl-3 pr-6 text-right align-top">
                      <button
                        type="button"
                        onClick={() => openEditor(prg)}
                        disabled={demoRole === 'viewer'}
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
        )}
      </section>

      {/* Edit Seed Programme Finance Drawer */}
      {editingPrg && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-prg-title"
          className="fixed inset-0 z-50 flex justify-end"
        >
          <div
            className="fixed inset-0 ds-backdrop"
            onClick={() => setEditingPrg(null)}
            aria-hidden="true"
          />
          <div className="relative z-10 w-full max-w-md bg-card h-full border-l border-subtle shadow-[var(--shadow-modal)] flex flex-col">
            <div className="px-6 py-4 border-b border-subtle flex items-center justify-between gap-4 bg-chrome">
              <div>
                <p className="font-mono text-xs text-ink-muted">
                  {editingPrg.programme_id} · Cost &amp; ROI Inputs
                </p>
                <h2
                  id="edit-prg-title"
                  className="text-base font-semibold text-ink"
                >
                  {editingPrg.name}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setEditingPrg(null)}
                aria-label="Close editor"
                className="p-2 text-ink-secondary hover:text-ink hover:bg-raised rounded-lg min-h-[44px] min-w-[44px] flex items-center justify-center"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <form
              onSubmit={handleSave}
              className="flex-1 overflow-y-auto p-6 space-y-4"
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

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label
                    htmlFor="prg-direct"
                    className="block text-xs font-semibold text-ink-secondary"
                  >
                    Direct Cost
                  </label>
                  <input
                    id="prg-direct"
                    type="number"
                    min="0"
                    value={directCost}
                    onChange={(e) => setDirectCost(e.target.value)}
                    required
                    className="ds-input w-full px-3 py-2 text-sm font-mono min-h-[44px]"
                  />
                </div>
                <div className="space-y-1">
                  <label
                    htmlFor="prg-travel"
                    className="block text-xs font-semibold text-ink-secondary"
                  >
                    Travel Cost
                  </label>
                  <input
                    id="prg-travel"
                    type="number"
                    min="0"
                    value={travelCost}
                    onChange={(e) => setTravelCost(e.target.value)}
                    required
                    className="ds-input w-full px-3 py-2 text-sm font-mono min-h-[44px]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label
                    htmlFor="prg-hours"
                    className="block text-xs font-semibold text-ink-secondary"
                  >
                    Learner Hours
                  </label>
                  <input
                    id="prg-hours"
                    type="number"
                    min="0"
                    value={learnerHours}
                    onChange={(e) => setLearnerHours(e.target.value)}
                    required
                    className="ds-input w-full px-3 py-2 text-sm font-mono min-h-[44px]"
                  />
                </div>
                <div className="space-y-1">
                  <label
                    htmlFor="prg-hourly"
                    className="block text-xs font-semibold text-ink-secondary"
                  >
                    Hourly Cost
                  </label>
                  <input
                    id="prg-hourly"
                    type="number"
                    min="0"
                    value={hourlyCost}
                    onChange={(e) => setHourlyCost(e.target.value)}
                    required
                    className="ds-input w-full px-3 py-2 text-sm font-mono min-h-[44px]"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="prg-benefit"
                  className="block text-xs font-semibold text-ink-secondary"
                >
                  Attributable Benefit
                </label>
                <input
                  id="prg-benefit"
                  type="number"
                  min="0"
                  value={benefit}
                  onChange={(e) => setBenefit(e.target.value)}
                  className="ds-input w-full px-3 py-2 text-sm font-mono min-h-[44px]"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="prg-isolation"
                  className="block text-xs font-semibold text-ink-secondary"
                >
                  Isolation Method (leave blank to Block ROI)
                </label>
                <input
                  id="prg-isolation"
                  type="text"
                  value={isolationMethod}
                  onChange={(e) => setIsolationMethod(e.target.value)}
                  placeholder="e.g. Matched control store comparison"
                  className="ds-input w-full px-3 py-2 text-sm min-h-[44px]"
                />
              </div>

              <div className="pt-4 border-t border-subtle flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setEditingPrg(null)}
                  className="ds-btn-secondary px-4 py-2 text-sm font-medium min-h-[44px]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="ds-btn-primary px-4 py-2 text-sm font-medium min-h-[44px]"
                >
                  {saving ? 'Saving...' : 'Save & Recalculate'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
