import type {
  AnalyticsSnapshot,
  DutyRecord,
  OperationalDataset,
  ResultDeliverable,
  ResultEnvelope,
  TaskEnvelope,
  W11QualityGateSummary,
  W11RevisionRoundTrace,
  W11ReviewIssue,
} from '../../shared/types.ts';
import {
  buildW11Rubric,
  runWorkerW11SingleReview,
} from '../agents/w11Worker.ts';
import { appendAuditLog, enqueueOutputForApproval } from './s3ApprovalAudit.ts';

export const MAX_W11_REVISION_ROUNDS = 2;

export type M0OwnerRevisionCallback = (params: {
  round: 1 | 2;
  issues: W11ReviewIssue[];
  currentResult: ResultEnvelope;
  currentDeliverable: ResultDeliverable;
}) => Promise<{
  revisedResult: ResultEnvelope;
  revisedDeliverable: ResultDeliverable;
  revisionNote: string;
}> | {
  revisedResult: ResultEnvelope;
  revisedDeliverable: ResultDeliverable;
  revisionNote: string;
};

export interface QualityGateExecutionResult {
  finalResult: ResultEnvelope;
  finalDeliverable: ResultDeliverable;
  summary: W11QualityGateSummary;
  lastW11Envelope: ResultEnvelope;
  w11Task: TaskEnvelope;
}

function buildQualityNote(params: {
  verdict: 'pass' | 'fix';
  revisionRoundsUsed: number;
  escalatedWithOpenIssues: boolean;
  issues: W11ReviewIssue[];
}): string {
  const blockingCount = params.issues.filter(
    (i) => i.severity === 'critical' || i.severity === 'major'
  ).length;
  const minorCount = params.issues.filter((i) => i.severity === 'minor').length;

  if (params.verdict === 'pass') {
    const revSuffix =
      params.revisionRoundsUsed > 0
        ? ` after ${params.revisionRoundsUsed} revision round${params.revisionRoundsUsed === 1 ? '' : 's'}`
        : '';
    return `W11 Pass${revSuffix} (0 critical/major${minorCount > 0 ? `, ${minorCount} minor` : ''})`;
  }

  if (params.escalatedWithOpenIssues) {
    return `W11 Fix — sent to human after ${params.revisionRoundsUsed} revision rounds (${blockingCount} open critical/major issue${blockingCount === 1 ? '' : 's'})`;
  }

  return `W11 Fix (${blockingCount} critical/major issue${blockingCount === 1 ? '' : 's'} open)`;
}

/**
 * Executes the M0-mediated W11 Quality Gate on a single draft deliverable:
 * - Code checks run first and cannot be overridden by W11.
 * - W11 executes in a separate server-side request from the authoring worker.
 * - W11 never edits or approves work.
 * - On verdict = "fix", M0 returns issues to the owning worker for at most TWO revision rounds
 *   (initial review + Revision 1 + Revision 2 = at most 3 reviews).
 * - If a 3rd review still fails (after 2 revision rounds), M0 stops revising and sends the draft
 *   to the human in S3 with all open issues visible.
 */
export async function runM0QualityGateForDeliverable(params: {
  runId: string;
  authorTask: TaskEnvelope;
  authorResult: ResultEnvelope;
  deliverable: ResultDeliverable;
  duties: DutyRecord[];
  snapshot: AnalyticsSnapshot | null;
  demoMode: boolean;
  modelName: string;
  onOwnerRevision?: M0OwnerRevisionCallback;
  expectedS2Numbers?: Record<string, number>;
  simulateLlmFalsePass?: boolean;
}): Promise<QualityGateExecutionResult> {
  const gateId = `QG-${params.runId}-${params.deliverable.duty_id}-${Date.now().toString(36).slice(-3).toUpperCase()}`;
  const dueAt = new Date(Date.now() + 2 * 86400_000).toISOString().slice(0, 10);

  let currentResult = params.authorResult;
  let currentDeliverable = params.deliverable;
  const rounds: W11RevisionRoundTrace[] = [];

  let latestReview = await runWorkerW11SingleReview({
    w11Task: {
      task_id: `${params.runId}-W11-R0`,
      worker_id: 'W11',
      trigger: params.authorTask.trigger,
      duty_ids: [],
      programme_id: params.authorTask.programme_id,
      period: params.authorTask.period,
      inputs: {
        draft_ref: `${params.authorTask.task_id}:${currentDeliverable.duty_id}`,
        round: 0,
      },
      kpi_results: params.snapshot?.kpis ?? params.authorTask.kpi_results ?? [],
      data_issues: [],
      question: `Run independent W11 quality gate (initial review) on ${currentResult.worker_id} deliverable ${currentDeliverable.type}.`,
      due_at: dueAt,
    },
    authorTask: params.authorTask,
    authorResult: currentResult,
    deliverable: currentDeliverable,
    duties: params.duties,
    snapshot: params.snapshot,
    demoMode: params.demoMode,
    modelName: params.modelName,
    expectedS2Numbers: params.expectedS2Numbers,
    simulateLlmFalsePass: params.simulateLlmFalsePass,
  });

  let lastW11Task: TaskEnvelope = {
    task_id: `${params.runId}-W11-R0`,
    worker_id: 'W11',
    trigger: params.authorTask.trigger,
    duty_ids: [],
    programme_id: params.authorTask.programme_id,
    period: params.authorTask.period,
    inputs: {
      draft_ref: `${params.authorTask.task_id}:${currentDeliverable.duty_id}`,
      round: 0,
    },
    kpi_results: params.snapshot?.kpis ?? params.authorTask.kpi_results ?? [],
    data_issues: [],
    question: `Run independent W11 quality gate (initial review) on ${currentResult.worker_id} deliverable ${currentDeliverable.type}.`,
    due_at: dueAt,
  };

  rounds.push({
    round: 0,
    label: 'Initial W11 Review',
    review_request_id: latestReview.review_request_id,
    separate_request_verified: latestReview.separate_request_verified,
    mode_used: latestReview.mode_used,
    model_name: latestReview.model_name,
    code_issues_count: latestReview.code_issues.length,
    llm_issues_count: latestReview.llm_issues.length,
    code_override_blocked: latestReview.code_override_blocked,
    verdict: latestReview.verdict,
    issues: latestReview.issues,
    routed_back_via_m0: false,
    owner_revision_note: null,
  });

  let revisionRoundsUsed = 0;

  // At most TWO revision rounds routed back to the owning worker through M0
  if (latestReview.verdict === 'fix' && params.onOwnerRevision) {
    for (
      let roundNum = 1 as 1 | 2;
      roundNum <= MAX_W11_REVISION_ROUNDS;
      roundNum = (roundNum + 1) as 1 | 2
    ) {
      // Mark previous round as routed back to owner through M0
      rounds[rounds.length - 1].routed_back_via_m0 = true;

      const revision = await params.onOwnerRevision({
        round: roundNum,
        issues: latestReview.issues,
        currentResult,
        currentDeliverable,
      });

      currentResult = revision.revisedResult;
      currentDeliverable = revision.revisedDeliverable;
      revisionRoundsUsed = roundNum;

      lastW11Task = {
        task_id: `${params.runId}-W11-R${roundNum}`,
        worker_id: 'W11',
        trigger: params.authorTask.trigger,
        duty_ids: [],
        programme_id: params.authorTask.programme_id,
        period: params.authorTask.period,
        inputs: {
          draft_ref: `${params.authorTask.task_id}:${currentDeliverable.duty_id}`,
          round: roundNum,
        },
        kpi_results:
          params.snapshot?.kpis ?? params.authorTask.kpi_results ?? [],
        data_issues: [],
        question: `Run independent W11 quality gate (revision round ${roundNum} review) on ${currentResult.worker_id} deliverable ${currentDeliverable.type}.`,
        due_at: dueAt,
      };

      latestReview = await runWorkerW11SingleReview({
        w11Task: lastW11Task,
        authorTask: params.authorTask,
        authorResult: currentResult,
        deliverable: currentDeliverable,
        duties: params.duties,
        snapshot: params.snapshot,
        demoMode: params.demoMode,
        modelName: params.modelName,
        expectedS2Numbers: params.expectedS2Numbers,
        simulateLlmFalsePass: params.simulateLlmFalsePass,
      });

      rounds.push({
        round: roundNum,
        label:
          roundNum === 1
            ? 'Revision Round 1 Re-Review'
            : 'Revision Round 2 Re-Review (3rd Review)',
        review_request_id: latestReview.review_request_id,
        separate_request_verified: latestReview.separate_request_verified,
        mode_used: latestReview.mode_used,
        model_name: latestReview.model_name,
        code_issues_count: latestReview.code_issues.length,
        llm_issues_count: latestReview.llm_issues.length,
        code_override_blocked: latestReview.code_override_blocked,
        verdict: latestReview.verdict,
        issues: latestReview.issues,
        routed_back_via_m0: false,
        owner_revision_note: revision.revisionNote,
      });

      if (latestReview.verdict === 'pass') {
        break;
      }
    }
  }

  const escalatedWithOpenIssues =
    latestReview.verdict === 'fix' &&
    revisionRoundsUsed >= MAX_W11_REVISION_ROUNDS;

  const qualityNote = buildQualityNote({
    verdict: latestReview.verdict,
    revisionRoundsUsed,
    escalatedWithOpenIssues,
    issues: latestReview.issues,
  });

  const summary: W11QualityGateSummary = {
    gate_id: gateId,
    author_worker_id: currentResult.worker_id,
    duty_id: currentDeliverable.duty_id,
    deliverable_type: currentDeliverable.type,
    verdict: latestReview.verdict,
    issues: latestReview.issues,
    code_checks_ran_first: true,
    code_override_blocked: rounds.some((r) => r.code_override_blocked),
    separate_request_verified: rounds.every((r) => r.separate_request_verified),
    w11_never_edited_or_approved: true,
    revision_rounds_used: revisionRoundsUsed,
    max_revision_rounds: 2,
    total_reviews_conducted: rounds.length,
    escalated_with_open_issues: escalatedWithOpenIssues,
    quality_note: qualityNote,
    rubric: buildW11Rubric(latestReview.issues),
    rounds,
    mode_used: latestReview.mode_used,
    model_name: latestReview.model_name,
    reviewed_at: new Date().toISOString(),
  };

  return {
    finalResult: currentResult,
    finalDeliverable: currentDeliverable,
    summary,
    lastW11Envelope: latestReview.result_envelope,
    w11Task: lastW11Task,
  };
}

/**
 * Connects real Worker W11 to every draft produced by W01–W10 before S3 human approval.
 * Used by all worker workbench endpoints (POST /api/workers/W01..W10/run).
 * - Respects W11 pause switch transparently.
 * - Never auto-approves anything in S3.
 */
export async function reviewAndQueueWorkerDraftsWithW11(params: {
  dataset: OperationalDataset;
  runId: string;
  authorTask: TaskEnvelope;
  authorResult: ResultEnvelope;
  duties: DutyRecord[];
  snapshot: AnalyticsSnapshot | null;
  demoMode: boolean;
  modelName: string;
  w11Paused: boolean;
}): Promise<{
  w11ReviewNote: string;
  createdApprovalIds: string[];
  gateSummaries: W11QualityGateSummary[];
}> {
  const {
    dataset,
    runId,
    authorTask,
    authorResult,
    duties,
    snapshot,
    demoMode,
    modelName,
    w11Paused,
  } = params;

  const createdApprovalIds: string[] = [];
  const gateSummaries: W11QualityGateSummary[] = [];

  if (w11Paused) {
    const pausedNote = 'W11 paused — Not yet quality reviewed';
    appendAuditLog(dataset, {
      actor_role: 'system',
      action: 'worker_paused_skip',
      entity_type: 'worker',
      entity_id: 'W11',
      detail: `W11 is paused during ${runId}; drafts marked "${pausedNote}".`,
    });

    for (const del of authorResult.deliverables) {
      const { approval } = enqueueOutputForApproval({
        dataset,
        runId,
        taskId: authorTask.task_id,
        workerId: authorResult.worker_id,
        dutyId: del.duty_id,
        title: del.type,
        payload: authorResult,
        level: del.approval_level,
        dueDate: del.due_date,
        w11QualityNote: pausedNote,
        w11Review: null,
      });
      if (approval) createdApprovalIds.push(approval.approval_id);
    }

    return {
      w11ReviewNote: pausedNote,
      createdApprovalIds,
      gateSummaries,
    };
  }

  for (const del of authorResult.deliverables) {
    const gate = await runM0QualityGateForDeliverable({
      runId,
      authorTask,
      authorResult,
      deliverable: del,
      duties,
      snapshot,
      demoMode,
      modelName,
    });
    gateSummaries.push(gate.summary);

    appendAuditLog(dataset, {
      actor_role: 'system',
      action: 'w11_quality_gate_reviewed',
      entity_type: 'deliverable',
      entity_id: `${authorTask.task_id}:${del.duty_id}`,
      detail: `W11 (${gate.summary.mode_used}, separate request ${gate.summary.rounds[gate.summary.rounds.length - 1]?.review_request_id ?? ''}) audited ${authorResult.worker_id} "${del.type}": ${gate.summary.quality_note}.`,
    });

    const { approval } = enqueueOutputForApproval({
      dataset,
      runId,
      taskId: authorTask.task_id,
      workerId: authorResult.worker_id,
      dutyId: gate.finalDeliverable.duty_id,
      title: gate.finalDeliverable.type,
      payload: gate.finalResult,
      level: gate.finalDeliverable.approval_level,
      dueDate: gate.finalDeliverable.due_date,
      w11QualityNote: gate.summary.quality_note,
      w11Review: gate.summary,
    });
    if (approval) createdApprovalIds.push(approval.approval_id);
  }

  const passedCount = gateSummaries.filter((g) => g.verdict === 'pass').length;
  const fixCount = gateSummaries.length - passedCount;
  const w11ReviewNote =
    gateSummaries.length === 1
      ? gateSummaries[0].quality_note
      : fixCount === 0
        ? `W11 Pass (${passedCount}/${gateSummaries.length} drafts passed quality gate)`
        : `W11 Quality Gate: ${passedCount} pass, ${fixCount} fix (${gateSummaries.reduce((acc, g) => acc + g.issues.filter((i) => i.severity !== 'minor').length, 0)} open critical/major issue(s))`;

  return {
    w11ReviewNote,
    createdApprovalIds,
    gateSummaries,
  };
}
