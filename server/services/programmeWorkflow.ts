import type {
  AgentRecord,
  ApprovalLevel,
  DemoRoleId,
  DutyRecord,
  KpiConfigStore,
  OperationalDataset,
  ProgrammeGateNumber,
  ProgrammeGateRecord,
  ProgrammeHistoryEvent,
  ProgrammePilotResult,
  ProgrammeRequestWorkflow,
  ProgrammeStageNumber,
  ProgrammeStageRecord,
  ProgrammeWorkflowTriggerId,
  SystemSettings,
} from '../../shared/types.ts';
import { executeDispatchLoop } from './dispatchLoop.ts';
import {
  appendAuditLog,
  decideApproval,
  enqueueOutputForApproval,
  requiredRoleForLevel,
} from './s3ApprovalAudit.ts';

function nextId(prefix: string, count: number): string {
  const ts = Date.now().toString(36).slice(-4).toUpperCase();
  return `${prefix}-${String(count + 1).padStart(3, '0')}-${ts}`;
}

export interface CreateProgrammeRequestInput {
  title: string;
  business_problem: string;
  sponsor: string;
  target_audience: string;
  business_kpi: string;
  mandatory_programme_change?: boolean;
}

export const SAMPLE_PROGRAMME_REQUEST: CreateProgrammeRequestInput = {
  title: 'Store Inventory & Stock-Accuracy Capability Programme (Fictional sample data)',
  business_problem:
    'Stock-count discrepancies across 12 retail sites are driving shrink and out-of-stock shelf gaps; shift leads need verified handheld scan and exception-reconciliation capability.',
  sponsor: 'Regional Retail Operations Director (Sponsor ID: SPN-04)',
  target_audience: 'Store Shift Leads & Replenishment Associates (60 fictional staff IDs)',
  business_kpi: 'Reduce weekly store stock-count variance by 25% within 90 days',
  mandatory_programme_change: false,
};

function buildInitialStages(): ProgrammeStageRecord[] {
  return [
    {
      stage: 1,
      name: 'Stage 1 · Needs Analysis (W02 → W11 → Gate 1)',
      trigger_id: 'new_programme_stage_1',
      workers: ['W02'],
      status: 'not_started',
      current_version: 0,
      versions: [],
      gate_number: 1,
      last_run_id: null,
      w11_note: null,
      approval_ids: [],
    },
    {
      stage: 2,
      name: 'Stage 2 · Course Design (W03 → W11 → Gate 2)',
      trigger_id: 'new_programme_stage_2',
      workers: ['W03'],
      status: 'not_started',
      current_version: 0,
      versions: [],
      gate_number: 2,
      last_run_id: null,
      w11_note: null,
      approval_ids: [],
    },
    {
      stage: 3,
      name: 'Stage 3 · Build Pack (W03; then W04, W05, W09, W10 in parallel → W11)',
      trigger_id: 'new_programme_stage_3',
      workers: ['W03', 'W04', 'W05', 'W09', 'W10'],
      status: 'not_started',
      current_version: 0,
      versions: [],
      gate_number: null,
      last_run_id: null,
      w11_note: null,
      approval_ids: [],
    },
    {
      stage: 4,
      name: 'Stage 4 · Pilot & Readiness (W03 → Pilot Results → Gate 3)',
      trigger_id: 'new_programme_stage_4',
      workers: ['W03'],
      status: 'not_started',
      current_version: 0,
      versions: [],
      gate_number: 3,
      last_run_id: null,
      w11_note: null,
      approval_ids: [],
    },
    {
      stage: 5,
      name: 'Stage 5 · Post-Launch Evaluation & Plan Update (W06 → W01)',
      trigger_id: 'new_programme_stage_5',
      workers: ['W06', 'W01'],
      status: 'not_started',
      current_version: 0,
      versions: [],
      gate_number: null,
      last_run_id: null,
      w11_note: null,
      approval_ids: [],
    },
  ];
}

function buildInitialGates(mandatoryChange: boolean): ProgrammeGateRecord[] {
  const gate3Level: ApprovalLevel = mandatoryChange ? 'L2' : 'L1';
  return [
    {
      gate: 1,
      stage: 1,
      label: 'GATE 1 (L1): Sponsor problem confirmed',
      level: 'L1',
      required_role: requiredRoleForLevel('L1'),
      status: 'locked',
      approval_id: null,
      decided_by: null,
      decided_at: null,
      reason: null,
    },
    {
      gate: 2,
      stage: 2,
      label: 'GATE 2 (L1): Design sign-off',
      level: 'L1',
      required_role: requiredRoleForLevel('L1'),
      status: 'locked',
      approval_id: null,
      decided_by: null,
      decided_at: null,
      reason: null,
    },
    {
      gate: 3,
      stage: 4,
      label: mandatoryChange
        ? 'GATE 3 (L2): Launch sign-off (mandatory programme change)'
        : 'GATE 3 (L1): Launch sign-off',
      level: gate3Level,
      required_role: requiredRoleForLevel(gate3Level),
      status: 'locked',
      approval_id: null,
      decided_by: null,
      decided_at: null,
      reason: null,
    },
  ];
}

function pushHistory(
  wf: ProgrammeRequestWorkflow,
  entry: Omit<ProgrammeHistoryEvent, 'event_id' | 'timestamp'>
): void {
  wf.history.unshift({
    event_id: nextId('EVT', wf.history.length),
    timestamp: new Date().toISOString(),
    ...entry,
  });
}

export function createProgrammeWorkflow(params: {
  dataset: OperationalDataset;
  actorRole: DemoRoleId;
  input: CreateProgrammeRequestInput;
}):
  | { ok: true; workflow: ProgrammeRequestWorkflow }
  | { ok: false; status: number; error: string } {
  const { dataset, actorRole, input } = params;
  if (actorRole === 'viewer') {
    return {
      ok: false,
      status: 403,
      error: 'Viewer role is read-only and cannot create programme requests.',
    };
  }

  const title = (input.title ?? '').trim();
  const problem = (input.business_problem ?? '').trim();
  const sponsor = (input.sponsor ?? '').trim();
  const audience = (input.target_audience ?? '').trim();
  const kpi = (input.business_kpi ?? '').trim();

  if (title.length < 3 || problem.length < 5) {
    return {
      ok: false,
      status: 400,
      error:
        'Programme title (min 3 chars) and business problem (min 5 chars) are required.',
    };
  }

  if (!Array.isArray(dataset.programme_workflows)) {
    dataset.programme_workflows = [];
  }

  const now = new Date().toISOString();
  const mandatoryChange = Boolean(input.mandatory_programme_change);
  const workflow: ProgrammeRequestWorkflow = {
    workflow_id: nextId('REQ', dataset.programme_workflows.length),
    title,
    business_problem: problem,
    sponsor: sponsor || 'Operations Sponsor (Fictional)',
    target_audience: audience || 'Retail Store Staff (Anonymous IDs)',
    business_kpi: kpi || 'Measurable operational KPI improvement',
    mandatory_programme_change: mandatoryChange,
    status: 'active',
    current_stage: 1,
    created_by: actorRole,
    created_at: now,
    updated_at: now,
    total_model_calls: 0,
    stages: buildInitialStages(),
    gates: buildInitialGates(mandatoryChange),
    pilot_results: null,
    history: [],
  };

  pushHistory(workflow, {
    actor_role: actorRole,
    event_type: 'request_created',
    stage: 1,
    gate: null,
    version: null,
    detail: `Created new programme request "${title}" (Gate 3 level: ${mandatoryChange ? 'L2 mandatory change' : 'L1 standard launch'}).`,
  });

  dataset.programme_workflows.unshift(workflow);

  appendAuditLog(dataset, {
    actor_role: actorRole,
    action: 'programme_request_created',
    entity_type: 'programme_workflow',
    entity_id: workflow.workflow_id,
    detail: `Created New Programme Request "${title}" (Gate 3: ${mandatoryChange ? 'L2' : 'L1'}).`,
  });

  return { ok: true, workflow };
}

/**
 * Executes Stage 1..5 of a New Programme Request through M0 + real workers + W11,
 * strictly enforcing hard stops at Gate 1, Gate 2, and Gate 3.
 * In Demo mode, runs with zero Gemini model calls (model_calls_made === 0).
 */
export async function runProgrammeWorkflowStage(params: {
  dataset: OperationalDataset;
  duties: DutyRecord[];
  agents: AgentRecord[];
  kpiConfig: KpiConfigStore;
  settings: SystemSettings;
  workflowId: string;
  stage: ProgrammeStageNumber;
  actorRole: DemoRoleId;
  note?: string;
}): Promise<
  | { ok: true; workflow: ProgrammeRequestWorkflow; runId: string }
  | { ok: false; status: number; error: string }
> {
  const {
    dataset,
    duties,
    agents,
    kpiConfig,
    settings,
    workflowId,
    stage,
    actorRole,
    note,
  } = params;

  if (actorRole === 'viewer') {
    return {
      ok: false,
      status: 403,
      error: 'Viewer role is read-only and cannot run programme workflow stages.',
    };
  }

  const wf = (dataset.programme_workflows ?? []).find(
    (w) => w.workflow_id === workflowId
  );
  if (!wf) {
    return {
      ok: false,
      status: 404,
      error: `Programme workflow "${workflowId}" not found.`,
    };
  }

  const gate1 = wf.gates.find((g) => g.gate === 1)!;
  const gate2 = wf.gates.find((g) => g.gate === 2)!;
  const gate3 = wf.gates.find((g) => g.gate === 3)!;
  const stage3 = wf.stages.find((s) => s.stage === 3)!;

  // Hard Gate Enforcement: workflow MUST stop at all three gates!
  if (stage === 2 && gate1.status !== 'approved') {
    return {
      ok: false,
      status: 409,
      error:
        'Blocked at Gate 1: Stage 2 (Course Design) cannot start until GATE 1 (L1) is approved in S3.',
    };
  }
  if (stage === 3 && gate2.status !== 'approved') {
    return {
      ok: false,
      status: 409,
      error:
        'Blocked at Gate 2: Stage 3 (Build Pack) cannot start until GATE 2 (L1) is approved in S3.',
    };
  }
  if (stage === 4 && stage3.status !== 'completed') {
    return {
      ok: false,
      status: 409,
      error:
        'Stage 4 (Pilot & Gate 3) requires Stage 3 (Build Pack) to be completed first.',
    };
  }
  if (stage === 5 && gate3.status !== 'approved') {
    return {
      ok: false,
      status: 409,
      error: `Blocked at Gate 3: Stage 5 (Post-Launch Evaluation) cannot start until GATE 3 (${gate3.level}) is approved in S3.`,
    };
  }

  const stageRec = wf.stages.find((s) => s.stage === stage);
  if (!stageRec) {
    return { ok: false, status: 400, error: `Invalid stage number ${stage}.` };
  }

  const triggerId: ProgrammeWorkflowTriggerId = stageRec.trigger_id;
  const contextNote = [
    `Programme Request ${wf.workflow_id}: ${wf.title}`,
    `Business problem: ${wf.business_problem}`,
    `Sponsor: ${wf.sponsor}`,
    `Business KPI: ${wf.business_kpi}`,
    note?.trim() ? `Stage note: ${note.trim()}` : '',
  ]
    .filter(Boolean)
    .join(' | ');

  const dispatch = await executeDispatchLoop({
    dataset,
    duties,
    agents,
    kpiConfig,
    settings,
    options: {
      trigger: triggerId,
      actorRole,
      programmeId: wf.workflow_id,
      note: contextNote,
      persist: true,
    },
  });

  if (!dispatch.ok) {
    return { ok: false, status: dispatch.status, error: dispatch.error };
  }

  const run = dispatch.run;
  const now = new Date().toISOString();
  const nextVersion = stageRec.current_version + 1;
  const stageApprovals = dataset.approvals.filter((a) => a.run_id === run.run_id);
  const stageApprovalIds = stageApprovals.map((a) => a.approval_id);
  const modelCalls = run.model_calls_made ?? (settings.demoMode ? 0 : 1);

  stageRec.current_version = nextVersion;
  stageRec.last_run_id = run.run_id;
  stageRec.w11_note = run.w11_review_note;
  stageRec.approval_ids = stageApprovalIds;
  stageRec.versions.unshift({
    version: nextVersion,
    run_id: run.run_id,
    executed_at: now,
    executed_by: actorRole,
    mode_used: run.mode_used,
    model_calls_made: modelCalls,
    workers: [...run.dispatched_workers],
    w11_note: run.w11_review_note,
    approval_ids: stageApprovalIds,
    summary: run.pack.summary,
  });

  wf.total_model_calls += modelCalls;
  wf.updated_at = now;

  pushHistory(wf, {
    actor_role: actorRole,
    event_type: 'stage_run',
    stage,
    gate: stageRec.gate_number,
    version: nextVersion,
    detail: `Ran Stage ${stage} v${nextVersion} via M0 (${run.run_id}; workers: ${run.dispatched_workers.join(', ')}; W11: ${run.w11_review_note}; model calls: ${modelCalls}).`,
  });

  // Wire stage completion or Gate submission
  if (stageRec.gate_number !== null) {
    const gateRec = wf.gates.find((g) => g.gate === stageRec.gate_number)!;

    // T04 Enforcement: If Stage 1 W02 tna_report determines a non-training root cause
    // (recommend_training === false), name the non-training owner and STOP at Gate 1!
    if (stage === 1) {
      const w02Trace = run.traces.find(
        (t) => t.worker_id === 'W02' && t.result !== null
      );
      const tnaDeliverable = w02Trace?.result?.deliverables.find(
        (d) => d.type === 'tna_report'
      );
      const solution = tnaDeliverable?.content?.solution as
        | {
            recommend_training?: boolean;
            non_training_actions?: Array<{ factor?: string; owner?: string }>;
          }
        | undefined;
      if (solution && solution.recommend_training === false) {
        const routedOwners = Array.isArray(solution.non_training_actions)
          ? solution.non_training_actions
              .map((a) => `${a.factor ?? 'non-training'} -> ${a.owner ?? 'Operations Owner'}`)
              .join('; ')
          : 'Operations Owner';
        const stopReason = `Stopped at Gate 1: W02 diagnosed a non-training root cause (not a knowledge or skill gap). Routed to ${routedOwners || 'Operations Owner'}. No training design may proceed.`;

        gateRec.status = 'rejected';
        gateRec.approval_id = stageApprovalIds[0] ?? null;
        gateRec.decided_by = null;
        gateRec.decided_at = now;
        gateRec.reason = stopReason;

        stageRec.status = 'rejected';
        wf.current_stage = 1;
        wf.status = 'stopped_gate_1';

        pushHistory(wf, {
          actor_role: 'system',
          event_type: 'gate_rejected',
          stage: 1,
          gate: 1,
          version: nextVersion,
          detail: stopReason,
        });

        appendAuditLog(dataset, {
          actor_role: actorRole,
          action: 'programme_stopped_non_training',
          entity_type: 'programme_workflow',
          entity_id: wf.workflow_id,
          detail: stopReason,
        });

        return { ok: true, workflow: wf, runId: run.run_id };
      }
    }

    // Create a dedicated S3 Gate Approval record so Gate 1/2/3 has exact level (L1 or L2)
    // and never auto-approves!
    const primaryTrace = run.traces.find(
      (t) => t.worker_id !== 'W11' && t.result !== null
    );
    const gateApprovalTitle = `${wf.workflow_id} · ${gateRec.label} — ${wf.title} (v${nextVersion})`;
    const primaryDutyId =
      primaryTrace?.result?.deliverables[0]?.duty_id ??
      (stage === 1 ? 'D05' : 'D09');
    const primaryWorkerId =
      primaryTrace?.worker_id ?? (stage === 1 ? 'W02' : 'W03');

    const firstApproval = stageApprovals[0] ?? null;
    let gateApprovalId: string;
    if (firstApproval && firstApproval.level === gateRec.level) {
      firstApproval.title = gateApprovalTitle;
      gateApprovalId = firstApproval.approval_id;
    } else {
      const payload = primaryTrace?.result ?? {
        task_id: `${run.run_id}-GATE${gateRec.gate}`,
        worker_id: primaryWorkerId,
        status: 'complete' as const,
        findings: [
          {
            evidence: `${gateRec.label} package prepared for ${wf.workflow_id} (${wf.title}).`,
            likely_cause: wf.business_problem,
            confidence: 'medium' as const,
          },
        ],
        deliverables: [
          {
            duty_id: primaryDutyId,
            type: gateApprovalTitle,
            content: {
              workflow_id: wf.workflow_id,
              gate: gateRec.gate,
              stage,
              version: nextVersion,
              run_id: run.run_id,
            },
            framework: stage === 1 ? 'Mager & Pipe' : 'ADDIE',
            why_framework: 'Structured gated L&D lifecycle governance.',
            mode: 'DRAFT' as const,
            approval_level: gateRec.level,
            owner: primaryWorkerId,
            due_date: new Date(Date.now() + 5 * 86_400_000)
              .toISOString()
              .slice(0, 10),
            success_measure: wf.business_kpi,
          },
        ],
        escalations: [],
        missing_data: [],
        assumptions: ['AI-written draft from fictional sample data awaiting human gate approval.'],
        questions: [],
      };

      const { approval } = enqueueOutputForApproval({
        dataset,
        runId: run.run_id,
        taskId: `${run.run_id}-GATE${gateRec.gate}`,
        workerId: primaryWorkerId,
        dutyId: primaryDutyId,
        title: gateApprovalTitle,
        payload,
        level: gateRec.level,
        dueDate: new Date(Date.now() + 5 * 86_400_000)
          .toISOString()
          .slice(0, 10),
        w11QualityNote: run.w11_review_note,
        w11Review: firstApproval?.w11_review ?? null,
      });
      gateApprovalId = approval!.approval_id;
      stageRec.approval_ids = [gateApprovalId, ...stageRec.approval_ids];
    }

    gateRec.status = 'pending';
    gateRec.approval_id = gateApprovalId;
    gateRec.decided_by = null;
    gateRec.decided_at = null;
    gateRec.reason = null;

    stageRec.status = 'waiting_gate';
    wf.current_stage = stage;

    pushHistory(wf, {
      actor_role: 'system',
      event_type: 'gate_submitted',
      stage,
      gate: gateRec.gate,
      version: nextVersion,
      detail: `Stopped at ${gateRec.label} — queued S3 Approval ${gateApprovalId} (Pending approval; required role: ${gateRec.required_role}).`,
    });
  } else if (stage === 3) {
    stageRec.status = 'completed';
    wf.current_stage = 4;
  } else if (stage === 5) {
    stageRec.status = 'completed';
    wf.current_stage = 5;
    wf.status = 'completed';
    pushHistory(wf, {
      actor_role: actorRole,
      event_type: 'workflow_completed',
      stage: 5,
      gate: null,
      version: nextVersion,
      detail: `Completed full 5-stage New Programme Workflow from Needs Analysis through Post-Launch Evaluation (total model calls: ${wf.total_model_calls}).`,
    });
  }

  return { ok: true, workflow: wf, runId: run.run_id };
}

/**
 * Human enters Stage 4 pilot results before Gate 3 launch approval.
 */
export function submitProgrammePilotResults(params: {
  dataset: OperationalDataset;
  workflowId: string;
  actorRole: DemoRoleId;
  cohort_size: number;
  avg_post_score: number;
  satisfaction_pct: number;
  issues_found: string;
  fixes_applied: string;
}):
  | { ok: true; workflow: ProgrammeRequestWorkflow }
  | { ok: false; status: number; error: string } {
  const {
    dataset,
    workflowId,
    actorRole,
    cohort_size,
    avg_post_score,
    satisfaction_pct,
    issues_found,
    fixes_applied,
  } = params;

  if (actorRole === 'viewer') {
    return {
      ok: false,
      status: 403,
      error: 'Viewer role cannot enter pilot results.',
    };
  }

  const wf = (dataset.programme_workflows ?? []).find(
    (w) => w.workflow_id === workflowId
  );
  if (!wf) {
    return {
      ok: false,
      status: 404,
      error: `Programme workflow "${workflowId}" not found.`,
    };
  }

  const stage4 = wf.stages.find((s) => s.stage === 4)!;
  if (stage4.status === 'not_started') {
    return {
      ok: false,
      status: 409,
      error: 'Run Stage 4 (Pilot Plan) before entering pilot results.',
    };
  }

  if (
    !Number.isFinite(cohort_size) ||
    cohort_size <= 0 ||
    !Number.isFinite(avg_post_score) ||
    avg_post_score < 0 ||
    avg_post_score > 100 ||
    !Number.isFinite(satisfaction_pct) ||
    satisfaction_pct < 0 ||
    satisfaction_pct > 100
  ) {
    return {
      ok: false,
      status: 400,
      error:
        'Pilot cohort size must be > 0, and avg post score / satisfaction must be between 0 and 100.',
    };
  }

  const now = new Date().toISOString();
  const pilot: ProgrammePilotResult = {
    entered_by: actorRole,
    entered_at: now,
    cohort_size: Math.round(cohort_size),
    avg_post_score: Math.round(avg_post_score * 10) / 10,
    satisfaction_pct: Math.round(satisfaction_pct * 10) / 10,
    issues_found: issues_found.trim() || 'None reported.',
    fixes_applied: fixes_applied.trim() || 'No pre-launch fixes needed.',
  };

  wf.pilot_results = pilot;
  wf.updated_at = now;

  pushHistory(wf, {
    actor_role: actorRole,
    event_type: 'pilot_entered',
    stage: 4,
    gate: 3,
    version: stage4.current_version,
    detail: `Human entered Stage 4 pilot results: cohort=${pilot.cohort_size}, post-test=${pilot.avg_post_score}%, satisfaction=${pilot.satisfaction_pct}%. Fixes: ${pilot.fixes_applied}`,
  });

  appendAuditLog(dataset, {
    actor_role: actorRole,
    action: 'programme_pilot_entered',
    entity_type: 'programme_workflow',
    entity_id: wf.workflow_id,
    detail: `Pilot results entered for ${wf.workflow_id}: cohort ${pilot.cohort_size}, post score ${pilot.avg_post_score}%, satisfaction ${pilot.satisfaction_pct}%.`,
  });

  return { ok: true, workflow: wf };
}

/**
 * Decides Gate 1, Gate 2, or Gate 3 directly through S3 decideApproval (enforcing L1/L2 roles
 * and required pilot results for Gate 3 approval).
 */
export function decideProgrammeGate(params: {
  dataset: OperationalDataset;
  workflowId: string;
  gate: ProgrammeGateNumber;
  decision: 'Approved' | 'Rejected';
  role: DemoRoleId;
  reason?: string;
}):
  | { ok: true; workflow: ProgrammeRequestWorkflow }
  | { ok: false; status: number; error: string } {
  const { dataset, workflowId, gate, decision, role, reason } = params;
  const wf = (dataset.programme_workflows ?? []).find(
    (w) => w.workflow_id === workflowId
  );
  if (!wf) {
    return {
      ok: false,
      status: 404,
      error: `Programme workflow "${workflowId}" not found.`,
    };
  }

  const gateRec = wf.gates.find((g) => g.gate === gate);
  if (!gateRec) {
    return { ok: false, status: 400, error: `Invalid gate ${gate}.` };
  }
  if (gateRec.status !== 'pending' || !gateRec.approval_id) {
    return {
      ok: false,
      status: 409,
      error: `Gate ${gate} is currently "${gateRec.status}" and is not awaiting a decision.`,
    };
  }

  if (gate === 3 && decision === 'Approved' && !wf.pilot_results) {
    return {
      ok: false,
      status: 409,
      error:
        'Gate 3 launch approval requires human-entered Stage 4 pilot results first.',
    };
  }

  // Delegate strictly to S3 decideApproval so role checks (L1/L2), audit logs,
  // and workflow synchronization share one authoritative code path!
  const outcome = decideApproval({
    dataset,
    approvalId: gateRec.approval_id,
    decision,
    role,
    reason,
  });

  if (!outcome.ok) {
    return outcome;
  }

  return { ok: true, workflow: wf };
}
