import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Bell, Check, Pencil, RefreshCw, X } from 'lucide-react';
import type {
  AgentOutputRecord,
  ApprovalRecord,
  DemoRoleId,
  WorkflowState,
} from '../../shared/types.ts';
import {
  decideApprovalItem,
  editApprovalItem,
  fetchApprovals,
  remindApprovalItem,
  transitionApprovalItem,
} from '../lib/api.ts';
import {
  AlertIcon,
  ApprovalLevelBadge,
  StatusBadge,
} from '../components/ThemePrimitives.tsx';

interface ApprovalsPageProps {
  demoRole: DemoRoleId;
}

function renderWorkflowStatusBadge(status: WorkflowState) {
  switch (status) {
    case 'Approved':
    case 'Done':
    case 'Reviewed':
      return <StatusBadge tone="green" label={status} icon="check" />;
    case 'Pending approval':
    case 'Quality check':
    case 'In progress':
      return <StatusBadge tone="blue" label={status} icon="clock" />;
    case 'Rejected':
    case 'Overdue':
      return <StatusBadge tone="red" label={status} icon="alert" />;
    default:
      return <StatusBadge tone="neutral" label={status} icon="draft" />;
  }
}

export function ApprovalsPage({ demoRole }: ApprovalsPageProps) {
  const [approvals, setApprovals] = useState<ApprovalRecord[]>([]);
  const [outputs, setOutputs] = useState<AgentOutputRecord[]>([]);
  const [viewerFiltered, setViewerFiltered] = useState(false);
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  // Inline reject reason input per approval ID
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  // Inline edit state per approval ID
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editDueDate, setEditDueDate] = useState('');
  const [editNotes, setEditNotes] = useState('');

  const [busyId, setBusyId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchApprovals(demoRole);
      setApprovals(res.approvals);
      setOutputs(res.outputs);
      setViewerFiltered(res.viewerFiltered);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to load S3 approvals.'
      );
    } finally {
      setLoading(false);
    }
  }, [demoRole]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const outputMap = useMemo(
    () => new Map(outputs.map((o) => [o.output_id, o])),
    [outputs]
  );

  const filteredApprovals = useMemo(() => {
    if (statusFilter === 'ALL') return approvals;
    return approvals.filter((a) => a.status === statusFilter);
  }, [approvals, statusFilter]);

  const counts = useMemo(() => {
    let pending = 0;
    let approved = 0;
    let rejected = 0;
    let lifecycle = 0;
    for (const a of approvals) {
      if (a.status === 'Pending approval') pending += 1;
      else if (a.status === 'Approved') approved += 1;
      else if (a.status === 'Rejected') rejected += 1;
      else lifecycle += 1;
    }
    return { pending, approved, rejected, lifecycle };
  }, [approvals]);

  const canDecide = (item: ApprovalRecord): boolean => {
    if (demoRole === 'viewer') return false;
    if (item.level === 'L3') return false;
    if (item.level === 'L2' && demoRole !== 'head_of_ld') return false;
    return true;
  };

  const openInlineEdit = (item: ApprovalRecord) => {
    setRejectingId(null);
    setEditingId(item.approval_id);
    setEditTitle(item.title);
    setEditDueDate(item.due_date);
    setEditNotes(item.edit_notes ?? '');
  };

  const handleSaveEdit = async (e: React.FormEvent, item: ApprovalRecord) => {
    e.preventDefault();
    setBusyId(item.approval_id);
    setError(null);
    setStatusMessage(null);
    try {
      const res = await editApprovalItem(
        item.approval_id,
        {
          title: editTitle,
          due_date: editDueDate,
          edit_notes: editNotes,
        },
        demoRole
      );
      setStatusMessage(
        `Saved edit to ${item.approval_id} (v${res.approval.version ?? 2}). Status remains Pending approval.`
      );
      setEditingId(null);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save edit.');
    } finally {
      setBusyId(null);
    }
  };

  const handleApprove = async (item: ApprovalRecord) => {
    setBusyId(item.approval_id);
    setError(null);
    setStatusMessage(null);
    try {
      await decideApprovalItem(
        item.approval_id,
        { decision: 'Approved' },
        demoRole
      );
      setStatusMessage(`Approved ${item.approval_id} (${item.level}).`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Approval failed.');
    } finally {
      setBusyId(null);
    }
  };

  const handleReject = async (e: React.FormEvent, item: ApprovalRecord) => {
    e.preventDefault();
    setBusyId(item.approval_id);
    setError(null);
    setStatusMessage(null);
    try {
      await decideApprovalItem(
        item.approval_id,
        { decision: 'Rejected', reason: rejectReason },
        demoRole
      );
      setStatusMessage(`Rejected ${item.approval_id} with logged reason.`);
      setRejectingId(null);
      setRejectReason('');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Rejection failed.');
    } finally {
      setBusyId(null);
    }
  };

  const handleTransition = async (
    item: ApprovalRecord,
    nextState: WorkflowState
  ) => {
    setBusyId(item.approval_id);
    setError(null);
    setStatusMessage(null);
    try {
      await transitionApprovalItem(item.approval_id, nextState, demoRole);
      setStatusMessage(`Moved ${item.approval_id} to "${nextState}".`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'State update failed.');
    } finally {
      setBusyId(null);
    }
  };

  const handleRemind = async (item: ApprovalRecord) => {
    setBusyId(item.approval_id);
    setError(null);
    setStatusMessage(null);
    try {
      await remindApprovalItem(item.approval_id, demoRole);
      setStatusMessage(
        `Logged internal reminder for ${item.approval_id} (no external message sent; never auto-approved).`
      );
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Reminder failed.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
          <span>S3 Approval &amp; State Machine</span>
          <span aria-hidden="true">·</span>
          <span>Approve, Edit, or Reject with reason</span>
          <span aria-hidden="true">·</span>
          <span>L1: L&amp;D Manager · L2: Head of L&amp;D</span>
        </div>
        <h1 className="text-2xl font-bold tracking-tight text-ink">
          Approvals Queue (S3)
        </h1>
        <p className="text-sm text-ink-secondary max-w-3xl">
          Enforced states: Draft → Quality check (W11 separate request, code
          checks first, max 2 M0 revision rounds) → Pending approval → Approved
          or Rejected (reason required) → In progress → Done or Overdue →
          Reviewed. Edits increment version while preserving Pending approval.
        </p>
      </div>

      {viewerFiltered && (
        <div className="ds-alert-blue px-4 py-3 text-xs flex items-center gap-2.5">
          <AlertIcon tone="blue" />
          <span className="text-ink-secondary">
            Active demo role is <strong className="text-ink">Viewer</strong> —
            displaying approved items only. Switch to L&amp;D Manager or Head of
            L&amp;D to review, edit, or approve pending drafts.
          </span>
        </div>
      )}

      {/* Summary Strip */}
      <section className="ds-card grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-subtle overflow-hidden">
        <div className="px-5 py-4">
          <p className="text-xs text-ink-muted">Pending Approval</p>
          <p className="mt-1 font-mono text-2xl font-bold text-accent tabular-nums">
            {counts.pending}
          </p>
        </div>
        <div className="px-5 py-4">
          <p className="text-xs text-ink-muted">Approved</p>
          <p className="mt-1 font-mono text-2xl font-bold text-status-green tabular-nums">
            {counts.approved}
          </p>
        </div>
        <div className="px-5 py-4">
          <p className="text-xs text-ink-muted">Rejected</p>
          <p className="mt-1 font-mono text-2xl font-bold text-status-red tabular-nums">
            {counts.rejected}
          </p>
        </div>
        <div className="px-5 py-4">
          <p className="text-xs text-ink-muted">In Progress / Done / Reviewed</p>
          <p className="mt-1 font-mono text-2xl font-bold text-ink tabular-nums">
            {counts.lifecycle}
          </p>
        </div>
      </section>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center gap-2">
        <div
          role="group"
          aria-label="Filter approvals by status"
          className="inline-flex flex-wrap items-center p-1 bg-chrome rounded-lg border border-subtle gap-0.5"
        >
          {(
            [
              'ALL',
              'Pending approval',
              'Approved',
              'Rejected',
              'In progress',
              'Done',
              'Reviewed',
            ] as const
          ).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              aria-pressed={statusFilter === st}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap min-h-[38px] ${
                statusFilter === st
                  ? 'bg-primary text-white'
                  : 'text-ink-secondary hover:text-ink hover:bg-raised'
              }`}
            >
              {st === 'ALL' ? `All (${approvals.length})` : st}
            </button>
          ))}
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
            onClick={() => void loadData()}
            className="ds-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium whitespace-nowrap min-h-[36px]"
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Retry</span>
          </button>
        </div>
      )}

      {/* Queue List */}
      <section className="ds-card divide-y divide-subtle overflow-hidden">
        {loading ? (
          <div className="p-6 space-y-3">
            {Array.from({ length: 4 }).map((_, idx) => (
              <div key={idx} className="h-16 bg-raised rounded-lg" />
            ))}
          </div>
        ) : filteredApprovals.length === 0 ? (
          <div className="p-8 text-center text-sm text-ink-muted">
            No items match this filter. Run a cycle on Home or start a Programme
            Workflow to queue new drafts for human approval.
          </div>
        ) : (
          filteredApprovals.map((item) => {
            const output = outputMap.get(item.output_id);
            const firstFinding = output?.payload.findings[0];
            const firstDeliverable = output?.payload.deliverables[0];
            const allowed = canDecide(item);
            const isBusy = busyId === item.approval_id;

            return (
              <div key={item.approval_id} className="p-6 space-y-4">
                <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
                      <span className="font-semibold text-ink">
                        {item.approval_id}
                      </span>
                      <span className="text-ink-muted">·</span>
                      <span className="text-ink-secondary">
                        v{item.version ?? 1}
                      </span>
                      <span className="text-ink-muted">·</span>
                      <span className="text-ink-secondary">
                        {item.duty_id} ({item.worker_id})
                      </span>
                      <ApprovalLevelBadge level={item.level} />
                      {renderWorkflowStatusBadge(item.status)}
                    </div>

                    <h2 className="text-base font-semibold text-ink">
                      {item.title}
                    </h2>
                    <p className="text-xs text-ink-muted">
                      W11 Quality Gate:{' '}
                      <strong className="text-ink-secondary">
                        {item.quality_note}
                      </strong>{' '}
                      · Due {item.due_date} · Reminders logged:{' '}
                      <span className="font-mono tabular-nums text-ink">
                        {item.reminder_count}
                      </span>
                    </p>
                    {item.edited_by && (
                      <p className="text-xs text-ink-secondary">
                        Last edited by{' '}
                        <strong className="text-ink">{item.edited_by}</strong>
                        {item.edit_notes ? ` — "${item.edit_notes}"` : ''}
                      </p>
                    )}
                  </div>

                  {/* Decision / Edit / Transition Controls */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {item.status === 'Pending approval' && (
                      <>
                        <button
                          type="button"
                          onClick={() => void handleApprove(item)}
                          disabled={!allowed || isBusy}
                          title={
                            allowed
                              ? `Approve ${item.level}`
                              : item.level === 'L2'
                                ? 'Requires Head of L&D role for L2 approval'
                                : 'Viewer role is read-only'
                          }
                          className="ds-btn-primary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium min-h-[44px] whitespace-nowrap"
                        >
                          <Check className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Approve ({item.level})</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => openInlineEdit(item)}
                          disabled={!allowed || isBusy}
                          title={
                            allowed
                              ? `Edit draft before ${item.level} decision`
                              : item.level === 'L2'
                                ? 'Requires Head of L&D role to edit L2 item'
                                : 'Viewer role is read-only'
                          }
                          className="ds-btn-secondary inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium min-h-[44px] whitespace-nowrap"
                        >
                          <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(null);
                            setRejectingId(item.approval_id);
                            setRejectReason('');
                          }}
                          disabled={!allowed || isBusy}
                          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-[var(--status-red-border)] bg-[var(--status-red-tint)] text-status-red hover:bg-raised disabled:opacity-50 disabled:cursor-not-allowed min-h-[44px] whitespace-nowrap transition-colors"
                        >
                          <X className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Reject</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleRemind(item)}
                          disabled={demoRole === 'viewer' || isBusy}
                          className="ds-btn-secondary inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium min-h-[44px] whitespace-nowrap"
                        >
                          <Bell className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Remind</span>
                        </button>
                      </>
                    )}

                    {item.status === 'Approved' && demoRole !== 'viewer' && (
                      <button
                        type="button"
                        onClick={() =>
                          void handleTransition(item, 'In progress')
                        }
                        disabled={isBusy}
                        className="ds-btn-primary px-3.5 py-2 text-xs font-medium min-h-[44px] whitespace-nowrap"
                      >
                        Start (In progress)
                      </button>
                    )}

                    {item.status === 'In progress' && demoRole !== 'viewer' && (
                      <>
                        <button
                          type="button"
                          onClick={() => void handleTransition(item, 'Done')}
                          disabled={isBusy}
                          className="ds-btn-primary px-3.5 py-2 text-xs font-medium min-h-[44px] whitespace-nowrap"
                        >
                          Mark Done
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleTransition(item, 'Overdue')}
                          disabled={isBusy}
                          className="px-3.5 py-2 text-xs font-medium rounded-lg border border-[var(--status-red-border)] bg-[var(--status-red-tint)] text-status-red hover:bg-raised min-h-[44px] whitespace-nowrap transition-colors"
                        >
                          Mark Overdue
                        </button>
                      </>
                    )}

                    {(item.status === 'Done' || item.status === 'Overdue') &&
                      demoRole !== 'viewer' && (
                        <button
                          type="button"
                          onClick={() =>
                            void handleTransition(item, 'Reviewed')
                          }
                          disabled={isBusy}
                          className="ds-btn-primary px-3.5 py-2 text-xs font-medium min-h-[44px] whitespace-nowrap"
                        >
                          Mark Reviewed
                        </button>
                      )}
                  </div>
                </div>

                {/* Inline Edit Form (keeps Pending approval) */}
                {editingId === item.approval_id && (
                  <form
                    onSubmit={(e) => void handleSaveEdit(e, item)}
                    className="p-4 bg-chrome border border-subtle rounded-xl space-y-3"
                  >
                    <p className="text-xs text-ink-secondary">
                      Editing increments version to{' '}
                      <strong className="font-mono text-ink">
                        v{(item.version ?? 1) + 1}
                      </strong>{' '}
                      and logs an audit entry. Status remains{' '}
                      <strong className="text-ink">Pending approval</strong>.
                    </p>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                      <div className="md:col-span-2 space-y-1">
                        <label
                          htmlFor={`edit-title-${item.approval_id}`}
                          className="block text-xs font-semibold text-ink-secondary"
                        >
                          Title
                        </label>
                        <input
                          id={`edit-title-${item.approval_id}`}
                          type="text"
                          value={editTitle}
                          onChange={(e) => setEditTitle(e.target.value)}
                          required
                          className="ds-input w-full px-3 py-2 text-xs min-h-[40px]"
                        />
                      </div>
                      <div className="space-y-1">
                        <label
                          htmlFor={`edit-due-${item.approval_id}`}
                          className="block text-xs font-semibold text-ink-secondary"
                        >
                          Due Date
                        </label>
                        <input
                          id={`edit-due-${item.approval_id}`}
                          type="date"
                          value={editDueDate}
                          onChange={(e) => setEditDueDate(e.target.value)}
                          required
                          className="ds-input w-full px-3 py-2 text-xs font-mono min-h-[40px]"
                        />
                      </div>
                    </div>
                    <div className="space-y-1">
                      <label
                        htmlFor={`edit-notes-${item.approval_id}`}
                        className="block text-xs font-semibold text-ink-secondary"
                      >
                        Edit Notes (logged in S3 audit trail)
                      </label>
                      <input
                        id={`edit-notes-${item.approval_id}`}
                        type="text"
                        value={editNotes}
                        onChange={(e) => setEditNotes(e.target.value)}
                        placeholder="Describe revision made before human decision..."
                        className="ds-input w-full px-3 py-2 text-xs min-h-[40px]"
                      />
                    </div>
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="ds-btn-secondary px-3 py-2 text-xs font-medium min-h-[40px]"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={isBusy}
                        className="ds-btn-primary px-3.5 py-2 text-xs font-medium min-h-[40px]"
                      >
                        {isBusy ? 'Saving...' : 'Save Revision'}
                      </button>
                    </div>
                  </form>
                )}

                {/* Structured W11 Quality Gate Findings */}
                {item.w11_review && (
                  <div
                    className={`p-3.5 text-xs space-y-2 ${
                      item.w11_review.verdict === 'fix'
                        ? 'ds-alert-amber'
                        : 'ds-alert-green'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2 font-mono">
                        <StatusBadge
                          tone={item.w11_review.verdict === 'pass' ? 'green' : 'red'}
                          label={`W11 ${item.w11_review.verdict.toUpperCase()}`}
                          icon={item.w11_review.verdict === 'pass' ? 'check' : 'alert'}
                        />
                        <span className="text-ink-muted">·</span>
                        <span className="text-ink">
                          Revisions: {item.w11_review.revision_rounds_used}/
                          {item.w11_review.max_revision_rounds}
                        </span>
                        <span className="text-ink-muted">·</span>
                        <span className="text-ink-secondary">
                          Code checks first · Separate request
                        </span>
                      </div>
                      {item.w11_review.escalated_with_open_issues && (
                        <StatusBadge
                          tone="red"
                          label="Escalated after 2 failed revision rounds — open issues shown"
                          icon="alert"
                        />
                      )}
                    </div>

                    {item.w11_review.issues.length > 0 && (
                      <ul className="space-y-1.5 pt-2 border-t border-subtle">
                        {item.w11_review.issues.map((iss, idx) => (
                          <li key={idx} className="text-ink">
                            <span
                              className={`font-mono font-semibold uppercase ${
                                iss.severity === 'critical'
                                  ? 'text-status-red'
                                  : iss.severity === 'major'
                                    ? 'text-status-amber'
                                    : 'text-ink-secondary'
                              }`}
                            >
                              [Check #{iss.check} · {iss.severity}
                              {iss.source === 'code_check' ? ' · Code' : ''}]
                            </span>{' '}
                            <span className="font-medium">{iss.location}:</span>{' '}
                            {iss.problem}{' '}
                            <span className="text-ink-secondary">
                              Fix: {iss.required_fix}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}

                {/* Evidence & Framework Metadata */}
                {(firstFinding || firstDeliverable) && (
                  <div className="pt-3 border-t border-subtle grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                    {firstFinding && (
                      <div className="space-y-1">
                        <p className="font-semibold text-ink">
                          Evidence &amp; Hypothesis ({firstFinding.confidence}{' '}
                          confidence)
                        </p>
                        <p className="text-ink-secondary">
                          {firstFinding.evidence}
                        </p>
                        <p className="text-ink-muted">
                          {firstFinding.likely_cause}
                        </p>
                      </div>
                    )}
                    {firstDeliverable && (
                      <div className="space-y-1">
                        <p className="font-semibold text-ink">
                          Framework: {firstDeliverable.framework}
                        </p>
                        <p className="text-ink-secondary">
                          {firstDeliverable.why_framework}
                        </p>
                        <p className="text-ink-muted">
                          Success measure: {firstDeliverable.success_measure}
                        </p>
                      </div>
                    )}
                  </div>
                )}

                {item.reason && (
                  <p className="text-xs text-ink-secondary pt-2 border-t border-subtle">
                    <strong className="text-ink">
                      Decision note ({item.decided_by}):
                    </strong>{' '}
                    {item.reason}
                  </p>
                )}

                {/* Rejection Reason Form */}
                {rejectingId === item.approval_id && (
                  <form
                    onSubmit={(e) => void handleReject(e, item)}
                    className="pt-3 border-t border-subtle flex flex-col sm:flex-row gap-3"
                  >
                    <input
                      type="text"
                      value={rejectReason}
                      onChange={(e) => setRejectReason(e.target.value)}
                      required
                      placeholder="Enter required rejection reason..."
                      className="ds-input flex-1 px-3 py-2 text-xs min-h-[44px]"
                    />
                    <div className="flex items-center gap-2">
                      <button
                        type="submit"
                        disabled={isBusy}
                        className="px-3.5 py-2 text-xs font-medium rounded-lg border border-[var(--status-red-border)] bg-[var(--status-red-tint)] text-status-red hover:bg-raised whitespace-nowrap min-h-[44px]"
                      >
                        Confirm Reject
                      </button>
                      <button
                        type="button"
                        onClick={() => setRejectingId(null)}
                        className="ds-btn-secondary px-3 py-2 text-xs font-medium whitespace-nowrap min-h-[44px]"
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                )}
              </div>
            );
          })
        )}
      </section>
    </div>
  );
}
