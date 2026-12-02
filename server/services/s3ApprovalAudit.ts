import type {
  AgentOutputRecord,
  ApprovalLevel,
  ApprovalRecord,
  AuditLogRecord,
  DemoRoleId,
  OperationalDataset,
  W11QualityGateSummary,
  WorkflowState,
} from '../../shared/types.ts';

function nextId(prefix: string, existingCount: number): string {
  const ts = Date.now().toString(36).slice(-4).toUpperCase();
  return `${prefix}-${String(existingCount + 1).padStart(3, '0')}-${ts}`;
}

export function appendAuditLog(
  dataset: OperationalDataset,
  entry: Omit<AuditLogRecord, 'audit_id' | 'timestamp'>
): AuditLogRecord {
  const record: AuditLogRecord = {
    audit_id: nextId('AUD', dataset.audit_logs.length),
    timestamp: new Date().toISOString(),
    ...entry,
  };
  dataset.audit_logs.unshift(record);
  if (dataset.audit_logs.length > 500) {
    dataset.audit_logs.length = 500;
  }
  return record;
}

export function requiredRoleForLevel(level: ApprovalLevel): DemoRoleId {
  if (level === 'L2' || level === 'L3') {
    return 'head_of_ld';
  }
  return 'ld_manager';
}

export function canRoleApproveLevel(
  role: DemoRoleId,
  level: ApprovalLevel
): { allowed: boolean; reason?: string } {
  if (role === 'viewer') {
    return {
      allowed: false,
      reason: 'Viewer role is read-only and cannot approve or reject drafts.',
    };
  }
  if (level === 'L3') {
    return {
      allowed: false,
      reason:
        'L3 matters cannot be approved through standard workflow; they require immediate human escalation outside agent action.',
    };
  }
  if (level === 'L2' && role !== 'head_of_ld') {
    return {
      allowed: false,
      reason: 'L2 deliverables require the Head of L&D role to approve or reject.',
    };
  }
  return { allowed: true };
}

/**
 * Valid post-decision workflow state transitions enforced in code:
 * Draft > Quality check > Pending approval > Approved or Rejected > In progress > Done or Overdue > Reviewed
 */
const ALLOWED_NEXT_STATES: Record<WorkflowState, WorkflowState[]> = {
  Draft: ['Quality check'],
  'Quality check': ['Pending approval'],
  'Pending approval': ['Approved', 'Rejected'],
  Approved: ['In progress', 'Overdue'],
  Rejected: ['Draft'],
  'In progress': ['Done', 'Overdue'],
  Done: ['Reviewed'],
  Overdue: ['In progress', 'Done', 'Reviewed'],
  Reviewed: [],
};

export function isValidStateTransition(
  from: WorkflowState,
  to: WorkflowState
): boolean {
  return (ALLOWED_NEXT_STATES[from] ?? []).includes(to);
}

/**
 * Queues a worker draft through Draft -> Quality check (W11) -> Pending approval.
 * NEVER auto-approves.
 */
export function enqueueOutputForApproval(params: {
  dataset: OperationalDataset;
  runId: string;
  taskId: string;
  workerId: string;
  dutyId: string;
  title: string;
  payload: AgentOutputRecord['payload'];
  level: ApprovalLevel;
  dueDate: string;
  w11QualityNote: string;
  w11Review?: W11QualityGateSummary | null;
}): { output: AgentOutputRecord; approval: ApprovalRecord | null } {
  const {
    dataset,
    runId,
    taskId,
    workerId,
    dutyId,
    title,
    payload,
    level,
    dueDate,
    w11QualityNote,
    w11Review = null,
  } = params;

  const now = new Date().toISOString();
  const output_id = nextId('OUT', dataset.agent_outputs.length);

  // Step through Draft -> Quality check (W11) -> Pending approval.
  // To strictly enforce "Nothing leaves Draft without the required approval. Never auto-approve",
  // every deliverable enters S3 as Pending approval (never Approved!).
  const output: AgentOutputRecord = {
    output_id,
    run_id: runId,
    task_id: taskId,
    worker_id: workerId,
    duty_id: dutyId,
    title,
    version: w11Review ? w11Review.revision_rounds_used + 1 : 1,
    payload,
    approval_level: level,
    quality_status: w11QualityNote,
    w11_review: w11Review,
    status: 'Pending approval',
    due_date: dueDate,
    created_at: now,
    updated_at: now,
  };

  dataset.agent_outputs.unshift(output);

  appendAuditLog(dataset, {
    actor_role: 'system',
    action: 'state_transition',
    entity_type: 'agent_output',
    entity_id: output_id,
    detail: `Draft -> Quality check (${w11QualityNote}) -> Pending approval (${level}, owner ${workerId}, duty ${dutyId}). Never auto-approved.`,
  });

  const approval: ApprovalRecord = {
    approval_id: nextId('APR', dataset.approvals.length),
    run_id: runId,
    output_id,
    worker_id: workerId,
    duty_id: dutyId,
    title,
    version: output.version,
    level,
    required_role: requiredRoleForLevel(level),
    quality_note: w11QualityNote,
    w11_review: w11Review,
    status: 'Pending approval',
    due_date: dueDate,
    created_at: now,
    decided_by: null,
    decided_at: null,
    reason: null,
    reminder_count: 0,
    edited_by: null,
    edited_at: null,
    edit_notes: null,
  };

  dataset.approvals.unshift(approval);

  return { output, approval };
}

export function decideApproval(params: {
  dataset: OperationalDataset;
  approvalId: string;
  decision: 'Approved' | 'Rejected';
  role: DemoRoleId;
  reason?: string;
}): { ok: true; approval: ApprovalRecord } | { ok: false; status: number; error: string } {
  const { dataset, approvalId, decision, role, reason } = params;
  const approval = dataset.approvals.find((a) => a.approval_id === approvalId);
  if (!approval) {
    return { ok: false, status: 404, error: `Approval "${approvalId}" not found.` };
  }

  if (approval.status !== 'Pending approval') {
    return {
      ok: false,
      status: 400,
      error: `Approval "${approvalId}" is in state "${approval.status}" and cannot be decided again.`,
    };
  }

  const perm = canRoleApproveLevel(role, approval.level);
  if (!perm.allowed) {
    appendAuditLog(dataset, {
      actor_role: role,
      action: 'approval_denied',
      entity_type: 'approval',
      entity_id: approvalId,
      detail: perm.reason ?? 'Permission denied.',
    });
    return { ok: false, status: 403, error: perm.reason ?? 'Forbidden.' };
  }

  const cleanReason = typeof reason === 'string' ? reason.trim() : '';
  if (decision === 'Rejected' && cleanReason.length < 3) {
    return {
      ok: false,
      status: 400,
      error: 'Rejection requires a clear reason (at least 3 characters).',
    };
  }

  const now = new Date().toISOString();
  approval.status = decision;
  approval.decided_by = role;
  approval.decided_at = now;
  approval.reason = cleanReason || null;

  const output = dataset.agent_outputs.find(
    (o) => o.output_id === approval.output_id
  );
  if (output) {
    output.status = decision;
    output.updated_at = now;
  }

  appendAuditLog(dataset, {
    actor_role: role,
    action: decision === 'Approved' ? 'approval_approved' : 'approval_rejected',
    entity_type: 'approval',
    entity_id: approvalId,
    detail:
      decision === 'Approved'
        ? `Approved ${approval.level} deliverable "${approval.title}" (${approval.output_id}).${cleanReason ? ` Note: ${cleanReason}` : ''}`
        : `Rejected ${approval.level} deliverable "${approval.title}" (${approval.output_id}). Reason: ${cleanReason}`,
  });

  // Synchronize any linked New Programme Workflow Gate waiting on this approval ID
  if (Array.isArray(dataset.programme_workflows)) {
    for (const wf of dataset.programme_workflows) {
      const gate = wf.gates.find((g) => g.approval_id === approvalId);
      if (gate) {
        gate.status = decision === 'Approved' ? 'approved' : 'rejected';
        gate.decided_by = role;
        gate.decided_at = now;
        gate.reason = cleanReason || null;
        const stageRec = wf.stages.find((s) => s.stage === gate.stage);
        if (stageRec) {
          stageRec.status = decision === 'Approved' ? 'completed' : 'rejected';
        }
        if (decision === 'Approved' && gate.stage < 5) {
          wf.current_stage = (gate.stage + 1) as 1 | 2 | 3 | 4 | 5;
        }
        wf.updated_at = now;
        wf.history.unshift({
          event_id: nextId('EVT', wf.history.length),
          timestamp: now,
          actor_role: role,
          event_type: decision === 'Approved' ? 'gate_approved' : 'gate_rejected',
          stage: gate.stage,
          gate: gate.gate,
          version: stageRec?.current_version ?? null,
          detail:
            decision === 'Approved'
              ? `Gate ${gate.gate} (${gate.level}) approved by ${role} via S3 (${approvalId}).${cleanReason ? ` Note: ${cleanReason}` : ''}`
              : `Gate ${gate.gate} (${gate.level}) rejected by ${role} via S3 (${approvalId}). Reason: ${cleanReason}`,
        });
      }
    }
  }

  return { ok: true, approval };
}

/**
 * Edit a Pending approval draft before human approval.
 * Enforces L1/L2 role rules, increments version, logs audit trail, and NEVER auto-approves.
 */
export function editPendingApproval(params: {
  dataset: OperationalDataset;
  approvalId: string;
  role: DemoRoleId;
  title?: string;
  dueDate?: string;
  editNotes?: string;
}): { ok: true; approval: ApprovalRecord } | { ok: false; status: number; error: string } {
  const { dataset, approvalId, role, title, dueDate, editNotes } = params;
  const approval = dataset.approvals.find((a) => a.approval_id === approvalId);
  if (!approval) {
    return { ok: false, status: 404, error: `Approval "${approvalId}" not found.` };
  }

  if (approval.status !== 'Pending approval') {
    return {
      ok: false,
      status: 400,
      error: `Only Pending approval items can be edited (current state: "${approval.status}").`,
    };
  }

  const perm = canRoleApproveLevel(role, approval.level);
  if (!perm.allowed) {
    appendAuditLog(dataset, {
      actor_role: role,
      action: 'approval_edit_denied',
      entity_type: 'approval',
      entity_id: approvalId,
      detail: perm.reason ?? 'Permission denied.',
    });
    return { ok: false, status: 403, error: perm.reason ?? 'Forbidden.' };
  }

  const nextTitle = typeof title === 'string' ? title.trim() : approval.title;
  if (nextTitle.length < 3) {
    return {
      ok: false,
      status: 400,
      error: 'Title must be at least 3 characters.',
    };
  }

  const nextDue =
    typeof dueDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dueDate.trim())
      ? dueDate.trim()
      : approval.due_date;
  const cleanNotes = typeof editNotes === 'string' ? editNotes.trim() : '';

  const now = new Date().toISOString();
  const output = dataset.agent_outputs.find(
    (o) => o.output_id === approval.output_id
  );
  const nextVersion = (output?.version ?? approval.version ?? 1) + 1;

  approval.title = nextTitle;
  approval.due_date = nextDue;
  approval.version = nextVersion;
  approval.edited_by = role;
  approval.edited_at = now;
  approval.edit_notes = cleanNotes || 'Human pre-approval edit applied.';

  if (output) {
    output.title = nextTitle;
    output.due_date = nextDue;
    output.version = nextVersion;
    output.updated_at = now;
    output.edited_by = role;
    output.edited_at = now;
    output.edit_notes = approval.edit_notes;
    if (output.payload.deliverables[0]) {
      output.payload.deliverables[0].type = nextTitle;
      output.payload.deliverables[0].due_date = nextDue;
    }
  }

  appendAuditLog(dataset, {
    actor_role: role,
    action: 'approval_edited',
    entity_type: 'approval',
    entity_id: approvalId,
    detail: `Edited ${approval.level} draft "${nextTitle}" to v${nextVersion} (due ${nextDue}; remains Pending approval). Notes: ${approval.edit_notes}`,
  });

  return { ok: true, approval };
}

export function transitionApprovalLifecycle(params: {
  dataset: OperationalDataset;
  approvalId: string;
  nextState: WorkflowState;
  role: DemoRoleId;
}): { ok: true; approval: ApprovalRecord } | { ok: false; status: number; error: string } {
  const { dataset, approvalId, nextState, role } = params;
  if (role === 'viewer') {
    return {
      ok: false,
      status: 403,
      error: 'Viewer role is read-only and cannot change workflow states.',
    };
  }

  const approval = dataset.approvals.find((a) => a.approval_id === approvalId);
  if (!approval) {
    return { ok: false, status: 404, error: `Approval "${approvalId}" not found.` };
  }

  if (nextState === 'Approved' || nextState === 'Rejected') {
    return {
      ok: false,
      status: 400,
      error: 'Use the explicit approval/rejection action to decide pending items.',
    };
  }

  if (!isValidStateTransition(approval.status, nextState)) {
    return {
      ok: false,
      status: 400,
      error: `Invalid state transition from "${approval.status}" to "${nextState}".`,
    };
  }

  const previous = approval.status;
  approval.status = nextState;

  const output = dataset.agent_outputs.find(
    (o) => o.output_id === approval.output_id
  );
  if (output) {
    output.status = nextState;
    output.updated_at = new Date().toISOString();
  }

  appendAuditLog(dataset, {
    actor_role: role,
    action: 'state_transition',
    entity_type: 'approval',
    entity_id: approvalId,
    detail: `Transitioned "${approval.title}" from ${previous} -> ${nextState}.`,
  });

  return { ok: true, approval };
}

export function remindPendingApproval(params: {
  dataset: OperationalDataset;
  approvalId: string;
  role: DemoRoleId;
}): { ok: true; approval: ApprovalRecord } | { ok: false; status: number; error: string } {
  const { dataset, approvalId, role } = params;
  if (role === 'viewer') {
    return {
      ok: false,
      status: 403,
      error: 'Viewer role cannot log approval reminders.',
    };
  }
  const approval = dataset.approvals.find((a) => a.approval_id === approvalId);
  if (!approval) {
    return { ok: false, status: 404, error: `Approval "${approvalId}" not found.` };
  }
  if (approval.status !== 'Pending approval') {
    return {
      ok: false,
      status: 400,
      error: `Reminders only apply to Pending approval items (current state: ${approval.status}).`,
    };
  }

  approval.reminder_count += 1;
  appendAuditLog(dataset, {
    actor_role: role,
    action: 'approval_reminder',
    entity_type: 'approval',
    entity_id: approvalId,
    detail: `Reminder #${approval.reminder_count} logged for ${approval.level} item "${approval.title}" (no external message sent; never auto-approved).`,
  });

  return { ok: true, approval };
}
