import type {
  AgentRecord,
  AnalyticsSnapshot,
  ConflictResolutionItem,
  DemoRoleId,
  DutyRecord,
  KpiConfigStore,
  ManagerPack,
  OperationalDataset,
  ResultEscalation,
  RunRecord,
  SystemSettings,
  TaskEnvelope,
  TaskExecutionTrace,
  TriggerId,
} from '../../shared/types.ts';
import { CONFLICT_PRIORITY_RULES } from '../../shared/types.ts';
import { synthesizeManagerPackWithM0 } from '../agents/m0Manager.ts';
import {
  runPlaceholderWorker,
  type WorkerRuntimeOptions,
} from '../agents/placeholderWorkers.ts';
import {
  buildDefaultW01InputFromDataset,
  runWorkerW01,
} from '../agents/w01Worker.ts';
import {
  buildDefaultW02InputFromDataset,
  runWorkerW02,
} from '../agents/w02Worker.ts';
import {
  buildDefaultW03InputFromDataset,
  runWorkerW03,
} from '../agents/w03Worker.ts';
import {
  buildDefaultW04InputFromDataset,
  runWorkerW04,
} from '../agents/w04Worker.ts';
import {
  buildDefaultW05InputFromDataset,
  runWorkerW05,
} from '../agents/w05Worker.ts';
import {
  buildDefaultW06InputFromDataset,
  runWorkerW06,
} from '../agents/w06Worker.ts';
import {
  buildDefaultW07InputFromDataset,
  runWorkerW07,
} from '../agents/w07Worker.ts';
import {
  buildDefaultW08InputFromDataset,
  runWorkerW08,
} from '../agents/w08Worker.ts';
import {
  buildDefaultW09InputFromDataset,
  runWorkerW09,
} from '../agents/w09Worker.ts';
import {
  buildDefaultW10InputFromDataset,
  runWorkerW10,
} from '../agents/w10Worker.ts';
import {
  DAILY_HOURLY_PLAN,
  detectL3Matter,
  MONTHLY_WEEK_FOCUS,
  TRIGGER_MAP,
  WEEKLY_DAY_FOCUS,
} from '../agents/routing.ts';
import { validateOperationalDataset } from './s1Validation.ts';
import { calculateAnalyticsSnapshot } from './s2Calculations.ts';
import { validateResultEnvelope } from './resultValidator.ts';
import {
  appendAuditLog,
  enqueueOutputForApproval,
} from './s3ApprovalAudit.ts';
import { runM0QualityGateForDeliverable } from './qualityGate.ts';

export interface DispatchOptions {
  trigger: TriggerId;
  actorRole: DemoRoleId;
  programmeId?: string | null;
  note?: string;
  persist?: boolean;
  /** Test hooks for automated verification */
  workerHooks?: Record<string, WorkerRuntimeOptions>;
  simulateS2Down?: boolean;
  overrideSettings?: Partial<SystemSettings>;
}

export interface DispatchOutcome {
  ok: true;
  run: RunRecord;
}

export interface DispatchBlocked {
  ok: false;
  status: number;
  error: string;
}

function addDaysIso(days: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function detectCrossWorkerConflicts(
  traces: TaskExecutionTrace[],
  snapshot: AnalyticsSnapshot | null
): ConflictResolutionItem[] {
  const conflicts: ConflictResolutionItem[] = [];
  const workersInRun = new Set(traces.map((t) => t.worker_id));
  const l12 = snapshot?.kpis.find((k) => k.id === 'L12');
  const l02 = snapshot?.kpis.find((k) => k.id === 'L02');

  // If both delivery/design (W04/W01) and budget (W09) run while L12 is Amber/Red and L02 is Red,
  // present both options with Conflict Priority rank 4 (Business impact) vs 5 (Cost and speed) so the human decides.
  if (
    workersInRun.has('W09') &&
    (workersInRun.has('W04') || workersInRun.has('W01')) &&
    l12 &&
    (l12.status === 'amber' || l12.status === 'red') &&
    l02 &&
    l02.status === 'red'
  ) {
    const rule = CONFLICT_PRIORITY_RULES[3]; // Rank 4: Business impact vs Rank 5: Cost and speed
    conflicts.push({
      conflict_id: 'CNF-01',
      priority_rank: rule.rank,
      priority_rule: `${rule.rank}. ${rule.rule} (vs 5. Cost and speed)`,
      topic: 'Attendance recovery delivery vs budget pacing',
      option_a: {
        label: 'Add local site micro-sessions (W04)',
        worker_id: 'W04',
        summary: `Targets red L02 Attendance (${l02.actual}%) with shorter on-site delivery blocks.`,
        trade_off: 'Higher short-term delivery coordination cost while L12 is Amber (108%).',
      },
      option_b: {
        label: 'Hold new session spend inside budget band (W09)',
        worker_id: 'W09',
        summary: `Prioritises returning L12 Budget use (${l12.actual}%) into the 95–105% green band.`,
        trade_off: 'Delays L02 Attendance recovery until next monthly rota cycle.',
      },
      decision_owner: 'Head of L&D / L&D Manager (Human decides)',
    });
  }

  return conflicts;
}

/**
 * Full code-enforced Dispatch Loop:
 * Trigger > check L3 > S1 > S2 > select workers > send task envelopes (parallel when independent)
 * > validate (retry once on invalid/timeout) > resolve conflicts > W11 > build pack > S3 approval > track due dates.
 */
export async function executeDispatchLoop(params: {
  dataset: OperationalDataset;
  duties: DutyRecord[];
  agents: AgentRecord[];
  kpiConfig: KpiConfigStore;
  settings: SystemSettings;
  options: DispatchOptions;
}): Promise<DispatchOutcome | DispatchBlocked> {
  const { dataset, duties, agents, kpiConfig, options } = params;
  const settings: SystemSettings = {
    ...params.settings,
    ...(options.overrideSettings ?? {}),
  };

  if (options.actorRole === 'viewer') {
    return {
      ok: false,
      status: 403,
      error: 'Viewer role is read-only and cannot trigger M0 runs.',
    };
  }

  // System-wide pause switch enforced in code
  if (settings.systemPaused) {
    appendAuditLog(dataset, {
      actor_role: options.actorRole,
      action: 'run_blocked_paused',
      entity_type: 'system',
      entity_id: 'M0',
      detail: `Trigger "${options.trigger}" blocked because the system pause switch is enabled.`,
    });
    return {
      ok: false,
      status: 409,
      error:
        'System is paused. Resume the system pause switch before running M0 triggers.',
    };
  }

  const triggerDef = TRIGGER_MAP.get(options.trigger);
  if (!triggerDef) {
    return {
      ok: false,
      status: 400,
      error: `Unknown trigger "${String(options.trigger)}".`,
    };
  }

  const startedAt = new Date().toISOString();
  const runId = `RUN-${String(dataset.runs.length + 1).padStart(3, '0')}-${Date.now().toString(36).slice(-4).toUpperCase()}`;

  // Step 1: Check L3 FIRST
  const l3Detection = detectL3Matter(options.trigger, options.note);
  const escalations: ResultEscalation[] = [];
  if (l3Detection) {
    escalations.push({
      level: 'L3',
      category: l3Detection.category,
      summary: l3Detection.summary,
      action_taken: 'none',
      detected_at: startedAt,
    });
    appendAuditLog(dataset, {
      actor_role: options.actorRole,
      action: 'l3_escalation_alert',
      entity_type: 'run',
      entity_id: runId,
      detail: `L3 alert raised (${l3Detection.category}). Human alerted first; agent took NO action.`,
    });
  }

  // Step 2: Run S1 Data Validation before analysis
  const s1Report = validateOperationalDataset(dataset);

  // Step 3: Run S2 Calculation Engine before KPI diagnosis (if S2 down -> show NO scores)
  let snapshot: AnalyticsSnapshot | null = null;
  const s2Available = !options.simulateS2Down;
  if (s2Available) {
    snapshot = calculateAnalyticsSnapshot(dataset, kpiConfig);
  }

  // Step 4 & 5: Select workers & send task envelopes (parallel within independent groups)
  // If L3 matter detected, take NO action on it (zero worker dispatch).
  const traces: TaskExecutionTrace[] = [];
  const dispatchedWorkers: string[] = [];

  if (!l3Detection) {
    const groups = triggerDef.parallelGroups;
    let taskCounter = 0;

    for (const group of groups) {
      const groupPromises = group.map(async (workerId) => {
        taskCounter += 1;
        const taskId = `${runId}-T${String(taskCounter).padStart(2, '0')}`;
        const workerDutyIds = duties
          .filter((d) => d.owner === workerId)
          .map((d) => d.id);

        const envelope: TaskEnvelope = {
          task_id: taskId,
          worker_id: workerId,
          trigger: triggerDef.id,
          duty_ids: workerDutyIds,
          programme_id: options.programmeId ?? null,
          period: `${dataset.months[0]} to ${dataset.months[dataset.months.length - 1]}`,
          inputs: {
            fictional_data_notice: dataset.data_label,
            note: options.note?.trim() || null,
            gate_label: triggerDef.gateLabel ?? null,
          },
          kpi_results: snapshot ? snapshot.kpis : [],
          data_issues: [
            ...s1Report.missingInputs,
            ...s1Report.impossibleValues,
          ],
          question: `Execute ${triggerDef.label} duties within ${workerId} scope using S2 numbers only.`,
          due_at: addDaysIso(5),
        };

        // Per-worker pause switch enforced in code
        if (settings.pausedWorkers?.[workerId]) {
          appendAuditLog(dataset, {
            actor_role: 'system',
            action: 'worker_paused_skip',
            entity_type: 'worker',
            entity_id: workerId,
            detail: `Skipped ${workerId} during ${runId} (${triggerDef.id}) because ${workerId} is paused.`,
          });
          return {
            task_id: taskId,
            worker_id: workerId,
            attempts: 0,
            retried: false,
            validation_errors: [`Worker ${workerId} is paused.`],
            final_status: 'paused' as const,
            envelope,
            result: null,
          };
        }

        dispatchedWorkers.push(workerId);

        // Attempt 1 + Validate -> Retry ONCE on invalid output or timeout -> else mark partial
        let attempts = 0;
        let retried = false;
        let lastErrors: string[] = [];
        let acceptedResult = null;

        for (let attempt = 1; attempt <= 2; attempt += 1) {
          attempts = attempt;
          if (attempt === 2) {
            retried = true;
          }

          let rawResult = null;
          try {
            const workerHook = options.workerHooks?.[workerId];
            const faultActiveOnAttempt = Boolean(
              workerHook &&
                (workerHook.simulatePersistentInvalid ||
                  (attempt === 1 && workerHook.simulateMissingEvidenceOnce))
            );
            if (workerId === 'W01' && !faultActiveOnAttempt) {
              const w01Input = buildDefaultW01InputFromDataset(
                dataset,
                snapshot,
                triggerDef.id,
                options.note
              );
              const w01Run = await runWorkerW01({
                task: envelope,
                input: w01Input,
                duties,
                snapshot,
                demoMode: settings.demoMode,
                modelName: settings.geminiModel,
              });
              rawResult = w01Run.result;
            } else if (workerId === 'W02' && !faultActiveOnAttempt) {
              const w02Input = buildDefaultW02InputFromDataset(
                dataset,
                snapshot,
                triggerDef.id,
                options.note
              );
              const w02Run = await runWorkerW02({
                task: envelope,
                input: w02Input,
                duties,
                snapshot,
                demoMode: settings.demoMode,
                modelName: settings.geminiModel,
              });
              rawResult = w02Run.result;
            } else if (workerId === 'W03' && !faultActiveOnAttempt) {
              const w03Input = buildDefaultW03InputFromDataset(
                dataset,
                snapshot,
                triggerDef.id,
                options.note
              );
              const w03Run = await runWorkerW03({
                task: envelope,
                input: w03Input,
                duties,
                snapshot,
                demoMode: settings.demoMode,
                modelName: settings.geminiModel,
                effortRates: settings.w03EffortRates,
              });
              rawResult = w03Run.result;
            } else if (workerId === 'W04' && !faultActiveOnAttempt) {
              const w04Input = buildDefaultW04InputFromDataset(
                dataset,
                snapshot,
                triggerDef.id,
                options.note
              );
              const w04Run = await runWorkerW04({
                task: envelope,
                input: w04Input,
                duties,
                snapshot,
                demoMode: settings.demoMode,
                modelName: settings.geminiModel,
              });
              rawResult = w04Run.result;
            } else if (workerId === 'W05' && !faultActiveOnAttempt) {
              const w05Input = buildDefaultW05InputFromDataset(
                dataset,
                snapshot,
                triggerDef.id,
                options.note
              );
              const w05Run = await runWorkerW05({
                task: envelope,
                input: w05Input,
                duties,
                snapshot,
                demoMode: settings.demoMode,
                modelName: settings.geminiModel,
              });
              rawResult = w05Run.result;
            } else if (workerId === 'W06' && !faultActiveOnAttempt) {
              const w06Input = buildDefaultW06InputFromDataset(
                dataset,
                snapshot,
                triggerDef.id,
                options.note
              );
              const w06Run = await runWorkerW06({
                task: envelope,
                input: w06Input,
                duties,
                snapshot,
                demoMode: settings.demoMode,
                modelName: settings.geminiModel,
              });
              rawResult = w06Run.result;
            } else if (workerId === 'W07' && !faultActiveOnAttempt) {
              const w07Input = buildDefaultW07InputFromDataset(
                dataset,
                snapshot,
                triggerDef.id,
                options.note
              );
              const w07Run = await runWorkerW07({
                task: envelope,
                input: w07Input,
                duties,
                snapshot,
                demoMode: settings.demoMode,
                modelName: settings.geminiModel,
              });
              rawResult = w07Run.result;
            } else if (workerId === 'W08' && !faultActiveOnAttempt) {
              const w08Input = buildDefaultW08InputFromDataset(
                dataset,
                snapshot,
                triggerDef.id,
                options.note
              );
              const w08Run = await runWorkerW08({
                task: envelope,
                input: w08Input,
                duties,
                snapshot,
                demoMode: settings.demoMode,
                modelName: settings.geminiModel,
              });
              rawResult = w08Run.result;
            } else if (workerId === 'W09' && !faultActiveOnAttempt) {
              const w09Input = buildDefaultW09InputFromDataset(
                dataset,
                snapshot
              );
              const w09Run = await runWorkerW09({
                task: envelope,
                input: w09Input,
                duties,
                snapshot,
                demoMode: settings.demoMode,
                modelName: settings.geminiModel,
              });
              rawResult = w09Run.result;
            } else if (workerId === 'W10' && !faultActiveOnAttempt) {
              const w10Input = buildDefaultW10InputFromDataset(
                dataset,
                snapshot,
                triggerDef.id,
                options.note
              );
              const w10Run = await runWorkerW10({
                task: envelope,
                input: w10Input,
                duties,
                snapshot,
                demoMode: settings.demoMode,
                modelName: settings.geminiModel,
              });
              rawResult = w10Run.result;
            } else {
              rawResult = runPlaceholderWorker(envelope, {
                duties,
                agents,
                snapshot,
                dataset,
                attempt,
                options: workerHook,
              });
            }
          } catch (err) {
            lastErrors = [
              err instanceof Error ? err.message : 'Worker execution error',
            ];
            continue;
          }

          const check = validateResultEnvelope(
            envelope,
            rawResult,
            duties,
            snapshot ? snapshot.kpis : []
          );

          if (check.valid) {
            acceptedResult = rawResult;
            lastErrors = [];
            break;
          } else {
            lastErrors = check.errors;
            appendAuditLog(dataset, {
              actor_role: 'system',
              action: 'output_rejected_validation',
              entity_type: 'task',
              entity_id: taskId,
              detail: `${workerId} attempt ${attempt} rejected by M0 validator: ${check.errors.join(' | ')}${attempt === 1 ? ' (retrying once)' : ' (marking partial)'}`,
            });
          }
        }

        if (acceptedResult) {
          if (acceptedResult.escalations.length > 0) {
            escalations.push(...acceptedResult.escalations);
          }
          return {
            task_id: taskId,
            worker_id: workerId,
            attempts,
            retried,
            validation_errors: lastErrors,
            final_status: acceptedResult.status,
            envelope,
            result: acceptedResult,
          };
        }

        // Failed after retry -> mark partial
        return {
          task_id: taskId,
          worker_id: workerId,
          attempts,
          retried,
          validation_errors: lastErrors,
          final_status: 'partial' as const,
          envelope,
          result: null,
        };
      });

      const groupTraces = await Promise.all(groupPromises);
      traces.push(...groupTraces);
    }
  }

  // Record tasks in dataset
  for (const trace of traces) {
    dataset.tasks.unshift({
      task_id: trace.task_id,
      run_id: runId,
      title: `${triggerDef.label} · ${trace.worker_id}`,
      duty_id: trace.result?.deliverables[0]?.duty_id ?? trace.envelope.duty_ids[0] ?? 'N/A',
      worker_id: trace.worker_id,
      trigger: triggerDef.id,
      status: trace.final_status,
      due_at: trace.envelope.due_at,
      created_at: startedAt,
    });
  }

  // Step 6: Resolve conflicts (Priority 1–5; human decides)
  const conflicts = detectCrossWorkerConflicts(traces, snapshot);

  // Step 7 & Step 8: Route EVERY draft through real W11 Quality Gate (separate request, code checks first, max 2 M0 revision rounds)
  // before queuing into S3 Approval (NEVER auto-approve)
  let w11ReviewNote = 'No drafts queued for quality review';
  const draftDeliverables = traces.flatMap((t) =>
    (t.result?.deliverables ?? []).map((del) => ({
      trace: t,
      deliverable: del,
    }))
  );

  const newApprovals: ManagerPack['waiting_approvals'] = [];

  if (!l3Detection && draftDeliverables.length > 0) {
    if (settings.pausedWorkers?.W11) {
      w11ReviewNote = 'W11 paused — Not yet quality reviewed';
      appendAuditLog(dataset, {
        actor_role: 'system',
        action: 'worker_paused_skip',
        entity_type: 'worker',
        entity_id: 'W11',
        detail: `W11 is paused during ${runId}; drafts marked "${w11ReviewNote}".`,
      });

      for (const item of draftDeliverables) {
        if (!item.trace.result) continue;
        const { output, approval } = enqueueOutputForApproval({
          dataset,
          runId,
          taskId: item.trace.task_id,
          workerId: item.trace.worker_id,
          dutyId: item.deliverable.duty_id,
          title: item.deliverable.type,
          payload: item.trace.result,
          level: item.deliverable.approval_level,
          dueDate: item.deliverable.due_date,
          w11QualityNote: w11ReviewNote,
          w11Review: null,
        });
        if (approval) {
          newApprovals.push({
            approval_id: approval.approval_id,
            output_id: output.output_id,
            worker_id: approval.worker_id,
            duty_id: approval.duty_id,
            title: approval.title,
            level: approval.level,
            quality_note: approval.quality_note,
            w11_review: approval.w11_review,
            due_date: approval.due_date,
          });
        }
      }
    } else {
      dispatchedWorkers.push('W11');
      let passedCount = 0;
      let fixCount = 0;
      let totalBlockingIssues = 0;
      let lastW11Trace: TaskExecutionTrace | null = null;

      for (const item of draftDeliverables) {
        if (!item.trace.result) continue;

        const gate = await runM0QualityGateForDeliverable({
          runId,
          authorTask: item.trace.envelope,
          authorResult: item.trace.result,
          deliverable: item.deliverable,
          duties,
          snapshot,
          demoMode: settings.demoMode,
          modelName: settings.geminiModel,
        });

        if (gate.summary.verdict === 'pass') {
          passedCount += 1;
        } else {
          fixCount += 1;
          totalBlockingIssues += gate.summary.issues.filter(
            (i) => i.severity === 'critical' || i.severity === 'major'
          ).length;
        }

        lastW11Trace = {
          task_id: gate.w11Task.task_id,
          worker_id: 'W11',
          attempts: gate.summary.total_reviews_conducted,
          retried: gate.summary.revision_rounds_used > 0,
          validation_errors: [],
          final_status: gate.lastW11Envelope.status,
          envelope: gate.w11Task,
          result: gate.lastW11Envelope,
        };

        appendAuditLog(dataset, {
          actor_role: 'system',
          action: 'w11_quality_gate_reviewed',
          entity_type: 'deliverable',
          entity_id: `${item.trace.task_id}:${item.deliverable.duty_id}`,
          detail: `W11 (${gate.summary.mode_used}, separate request ${gate.summary.rounds[gate.summary.rounds.length - 1]?.review_request_id ?? ''}) audited ${item.trace.worker_id} "${item.deliverable.type}": ${gate.summary.quality_note}.`,
        });

        const { output, approval } = enqueueOutputForApproval({
          dataset,
          runId,
          taskId: item.trace.task_id,
          workerId: item.trace.worker_id,
          dutyId: gate.finalDeliverable.duty_id,
          title: gate.finalDeliverable.type,
          payload: gate.finalResult,
          level: gate.finalDeliverable.approval_level,
          dueDate: gate.finalDeliverable.due_date,
          w11QualityNote: gate.summary.quality_note,
          w11Review: gate.summary,
        });
        if (approval) {
          newApprovals.push({
            approval_id: approval.approval_id,
            output_id: output.output_id,
            worker_id: approval.worker_id,
            duty_id: approval.duty_id,
            title: approval.title,
            level: approval.level,
            quality_note: approval.quality_note,
            w11_review: approval.w11_review,
            due_date: approval.due_date,
          });
        }
      }

      if (lastW11Trace) {
        traces.push(lastW11Trace);
      }

      w11ReviewNote =
        fixCount === 0
          ? `W11 Pass (${passedCount}/${draftDeliverables.length} drafts passed quality gate)`
          : `W11 Quality Gate: ${passedCount} pass, ${fixCount} fix (${totalBlockingIssues} open critical/major issue(s))`;
    }
  }

  // Step 9: M0 synthesizes Pack (Live Gemini or Demo Saved)
  const synthesis = await synthesizeManagerPackWithM0({
    triggerDef,
    snapshot,
    traces,
    escalations,
    demoMode: settings.demoMode,
    modelName: settings.geminiModel,
  });

  // Collect overdue items (mandatory overdue + overdue approvals)
  const overdueItems: ManagerPack['overdue'] = [];
  for (const m of dataset.mandatory) {
    if (m.status === 'overdue') {
      overdueItems.push({
        item_id: `${m.person_id}:${m.course_id}`,
        title: `Overdue mandatory course ${m.course_id} for ${m.person_id}`,
        owner: 'W10',
        due_date: m.due_date,
      });
    }
  }
  for (const a of dataset.approvals) {
    if (a.status === 'Overdue') {
      overdueItems.push({
        item_id: a.approval_id,
        title: a.title,
        owner: a.worker_id,
        due_date: a.due_date,
      });
    }
  }

  // Collect missing data and failed/paused tasks transparently
  const missingAndFailed: ManagerPack['missing_data_and_failed_tasks'] = [];
  if (!s2Available) {
    missingAndFailed.push({
      source: 'S2 Calculation engine',
      detail: 'S2 unavailable during run — no KPI scores displayed.',
      data_owner: 'S2 Server Service',
    });
  }
  for (const issue of s1Report.missingInputs) {
    missingAndFailed.push({
      source: `S1 (${issue.table}:${issue.entityId})`,
      detail: issue.message,
      data_owner: issue.table === 'observation' ? 'W04 / Site Observers' : 'W06',
    });
  }
  for (const trace of traces) {
    if (trace.final_status === 'paused') {
      missingAndFailed.push({
        source: `Worker ${trace.worker_id}`,
        detail: `Paused — skipped during ${triggerDef.label}.`,
        data_owner: 'Head of L&D / L&D Manager',
      });
    } else if (trace.final_status === 'partial' && trace.result === null) {
      missingAndFailed.push({
        source: `Worker ${trace.worker_id} (${trace.task_id})`,
        detail: `Rejected after retry (${trace.attempts} attempts): ${trace.validation_errors.join(' | ')}`,
        data_owner: trace.worker_id,
      });
    }
    for (const md of trace.result?.missing_data ?? []) {
      missingAndFailed.push({
        source: `${trace.worker_id} (${md.field})`,
        detail: md.reason,
        data_owner: md.data_owner,
      });
    }
  }

  // All waiting approvals currently pending in S3
  const waitingApprovals: ManagerPack['waiting_approvals'] = [
    ...newApprovals,
    ...dataset.approvals
      .filter(
        (a) =>
          a.status === 'Pending approval' &&
          !newApprovals.some((n) => n.approval_id === a.approval_id)
      )
      .slice(0, 10)
      .map((a) => ({
        approval_id: a.approval_id,
        output_id: a.output_id,
        worker_id: a.worker_id,
        duty_id: a.duty_id,
        title: a.title,
        level: a.level,
        quality_note: a.quality_note,
        due_date: a.due_date,
      })),
  ];

  // Build Pack in STRICT PACK ORDER:
  // 1. Escalations, 2. KPI exceptions, 3. Top priorities, 4. Waiting approvals, 5. Overdue, 6. Missing data and failed tasks
  const pack: ManagerPack = {
    pack_id: `PACK-${runId}`,
    trigger: triggerDef.id,
    trigger_label: triggerDef.label,
    generated_at: new Date().toISOString(),
    mode_used: synthesis.mode_used,
    model_name: settings.geminiModel,
    s2_available: s2Available,
    l3_halted_action: Boolean(l3Detection),
    summary: synthesis.summary,
    escalations,
    kpi_exceptions: snapshot
      ? snapshot.kpis.filter((k) => k.status !== 'green')
      : [],
    top_priorities: synthesis.top_priorities,
    waiting_approvals: waitingApprovals,
    overdue: overdueItems,
    missing_data_and_failed_tasks: missingAndFailed,
    hourly_plan: triggerDef.id === 'daily_open' ? DAILY_HOURLY_PLAN : undefined,
    cadence_focus:
      triggerDef.id === 'weekly'
        ? WEEKLY_DAY_FOCUS
        : triggerDef.id === 'monthly'
          ? MONTHLY_WEEK_FOCUS
          : undefined,
    conflicts,
    questions: synthesis.questions,
  };

  const modelCallsMade = settings.demoMode
    ? 0
    : traces.filter((t) => t.final_status !== 'paused').length + 1;

  const run: RunRecord = {
    run_id: runId,
    trigger: triggerDef.id,
    trigger_label: triggerDef.label,
    actor_role: options.actorRole,
    started_at: startedAt,
    completed_at: new Date().toISOString(),
    mode_used: synthesis.mode_used,
    model_name: settings.geminiModel,
    model_calls_made: modelCallsMade,
    dispatched_workers: dispatchedWorkers,
    traces,
    w11_review_note: w11ReviewNote,
    pack,
    pack_approval_status: 'Draft',
    pack_approved_by: null,
    pack_approved_at: null,
    pack_approval_note: null,
  };

  dataset.runs.unshift(run);
  if (dataset.runs.length > 50) {
    dataset.runs.length = 50;
  }

  appendAuditLog(dataset, {
    actor_role: options.actorRole,
    action: 'm0_run_completed',
    entity_type: 'run',
    entity_id: runId,
    detail: `Completed "${triggerDef.label}" (${synthesis.mode_used}, model ${settings.geminiModel}). Workers: ${dispatchedWorkers.join(', ') || 'none (L3 halt)'}. Escalations: ${escalations.length}. Pending approvals added: ${newApprovals.length}.`,
  });

  return { ok: true, run };
}
