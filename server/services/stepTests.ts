import fs from 'fs';
import path from 'path';
import type {
  ResultEnvelope,
  StepTestCheck,
  StepTestReport,
  TaskEnvelope,
  TriggerId,
} from '../../shared/types.ts';
import { BASELINE_AGENTS, BASELINE_DUTIES, BASELINE_SETTINGS } from '../baseline.ts';
import { BASELINE_KPI_CONFIG } from '../kpiBaseline.ts';
import { buildFictionalSeedDataset } from '../seedDataset.ts';
import {
  getAgents,
  getDataset,
  getDuties,
  getKpiConfig,
  getSettings,
} from '../store.ts';
import { getAllWorkerSystemInstructions } from '../agents/placeholderWorkers.ts';
import { SHARED_WORKER_CONTRACT } from '../agents/shared-contract.ts';
import { TRIGGER_MAP } from '../agents/routing.ts';
import { runStep16Checks } from './step16Audit.ts';
import {
  runWorkerW01,
  W01_SAMPLE_PRESETS,
  W01_SYSTEM_INSTRUCTION,
} from '../agents/w01Worker.ts';
import {
  runWorkerW02,
  W02_SAMPLE_PRESETS,
  W02_SYSTEM_INSTRUCTION,
} from '../agents/w02Worker.ts';
import {
  calculateW03Effort,
  runWorkerW03,
  W03_SAMPLE_PRESETS,
  W03_SYSTEM_INSTRUCTION,
} from '../agents/w03Worker.ts';
import {
  runWorkerW04,
  W04_SAMPLE_PRESETS,
  W04_SYSTEM_INSTRUCTION,
} from '../agents/w04Worker.ts';
import {
  runWorkerW05,
  W05_SAMPLE_PRESETS,
  W05_SYSTEM_INSTRUCTION,
} from '../agents/w05Worker.ts';
import {
  runWorkerW06,
  W06_SAMPLE_PRESETS,
  W06_SYSTEM_INSTRUCTION,
} from '../agents/w06Worker.ts';
import {
  runWorkerW07,
  W07_SAMPLE_PRESETS,
  W07_SYSTEM_INSTRUCTION,
} from '../agents/w07Worker.ts';
import {
  runWorkerW08,
  W08_SAMPLE_PRESETS,
  W08_SENIOR_SKILL_TARGETS,
  W08_SYSTEM_INSTRUCTION,
} from '../agents/w08Worker.ts';
import {
  runWorkerW09,
  W09_SAMPLE_PRESETS,
  W09_SYSTEM_INSTRUCTION,
} from '../agents/w09Worker.ts';
import {
  runWorkerW10,
  W10_SAMPLE_PRESETS,
  W10_SYSTEM_INSTRUCTION,
} from '../agents/w10Worker.ts';
import {
  buildDraftEnvelopesFromW11Input,
  runWorkerW11SingleReview,
  W11_SAMPLE_PRESETS,
  W11_SYSTEM_INSTRUCTION,
} from '../agents/w11Worker.ts';
import { executeDispatchLoop } from './dispatchLoop.ts';
import { runM0QualityGateForDeliverable } from './qualityGate.ts';
import { validateResultEnvelope } from './resultValidator.ts';
import {
  decideApproval,
  editPendingApproval,
  enqueueOutputForApproval,
  transitionApprovalLifecycle,
} from './s3ApprovalAudit.ts';
import {
  createProgrammeWorkflow,
  decideProgrammeGate,
  runProgrammeWorkflowStage,
  SAMPLE_PROGRAMME_REQUEST,
  submitProgrammePilotResults,
} from './programmeWorkflow.ts';
import {
  approveRunPack,
  buildWorkerActivityMap,
  listReportPacks,
  renderReportPackMarkdown,
} from './s4Reports.ts';
import {
  isValidModelName,
  validateAgentRecord,
  validateDutyRegister,
  validateOperationalDataset,
} from './s1Validation.ts';
import {
  calculateAnalyticsSnapshot,
  calculateDutySummary,
  calculateGapPriority,
  calculateProgrammeCost,
  calculateProgrammeRoi,
  calculateRatioKpi,
  calculateTeamCapacity,
  calculateW09BudgetVariance,
  calculateW09ProgrammeCosts,
  calculateW09QuoteComparison,
  calculateW10ComplianceTracking,
  calculateW10ContentGovernance,
  evaluateL12BudgetRag,
  evaluateStandardKpi,
} from './s2Calculations.ts';

export function runStep1Checks(): StepTestCheck[] {
  const duties = getDuties();
  const agents = getAgents();
  const settings = getSettings();
  const summary = calculateDutySummary(duties, agents);
  const dutyValidation = validateDutyRegister(duties, agents);

  const agentIssues = agents.flatMap((agent) => validateAgentRecord(agent).issues);
  const hasM0 = agents.some((a) => a.id === 'M0' && a.kind === 'manager');
  const workers = agents.filter((a) => a.kind === 'worker');
  const services = agents.filter(
    (a) => a.kind === 'service' && a.executionType === 'deterministic_code'
  );
  const buildRulesExists = fs.existsSync(
    path.resolve(process.cwd(), 'docs/BUILD_RULES.md')
  );

  return [
    {
      id: 'T1-01',
      step: 1,
      group: 'Step 1 · Foundation',
      name: 'Duty register contains 32 duties',
      passed: summary.totalDuties === 32,
      detail: `Server S2 counted ${summary.totalDuties} duties (expected 32).`,
    },
    {
      id: 'T1-02',
      step: 1,
      group: 'Step 1 · Foundation',
      name: 'Every duty has exactly one valid primary owner',
      passed: summary.singleOwnerVerified && dutyValidation.valid,
      detail: summary.singleOwnerVerified
        ? 'All 32 duties map to one registered worker owner (W01–W11).'
        : `Invalid owners on: ${summary.dutiesWithInvalidOwner.join(', ')}.`,
    },
    {
      id: 'T1-03',
      step: 1,
      group: 'Step 1 · Foundation',
      name: 'M0 Manager agent is registered',
      passed: hasM0 && summary.architectureCounts.managers === 1,
      detail: `Found ${summary.architectureCounts.managers} manager agent (M0).`,
    },
    {
      id: 'T1-04',
      step: 1,
      group: 'Step 1 · Foundation',
      name: '11 specialist workers (W01–W11) are registered',
      passed: workers.length === 11,
      detail: `Found ${workers.length} workers (expected 11).`,
    },
    {
      id: 'T1-05',
      step: 1,
      group: 'Step 1 · Foundation',
      name: '4 deterministic code services (S1–S4) are registered',
      passed: services.length === 4,
      detail: `Found ${services.length} deterministic code services (expected 4).`,
    },
    {
      id: 'T1-06',
      step: 1,
      group: 'Step 1 · Foundation',
      name: 'S1 schema validation passes for all agents and services',
      passed: agentIssues.length === 0,
      detail:
        agentIssues.length === 0
          ? 'All 16 agent and service records passed S1 validation.'
          : `${agentIssues.length} validation issue(s) found.`,
    },
    {
      id: 'T1-07',
      step: 1,
      group: 'Step 1 · Foundation',
      name: 'S2 mode and approval level sums match total duty count',
      passed:
        summary.byMode.AUTO + summary.byMode.DRAFT + summary.byMode.ASSIST ===
          summary.totalDuties &&
        summary.byLevel.L0 +
          summary.byLevel.L1 +
          summary.byLevel.L2 +
          summary.byLevel.L3 ===
          summary.totalDuties,
      detail: `Modes total ${
        summary.byMode.AUTO + summary.byMode.DRAFT + summary.byMode.ASSIST
      }; Levels total ${
        summary.byLevel.L0 +
        summary.byLevel.L1 +
        summary.byLevel.L2 +
        summary.byLevel.L3
      }.`,
    },
    {
      id: 'T1-08',
      step: 1,
      group: 'Step 1 · Foundation',
      name: 'Editable Gemini model setting stored server-side',
      passed: isValidModelName(settings.geminiModel),
      detail: `Current server setting: "${settings.geminiModel}".`,
    },
    {
      id: 'T1-09',
      step: 1,
      group: 'Step 1 · Foundation',
      name: 'docs/BUILD_RULES.md exists in workspace',
      passed: buildRulesExists,
      detail: buildRulesExists
        ? 'docs/BUILD_RULES.md verified on disk.'
        : 'docs/BUILD_RULES.md is missing.',
    },
  ];
}

export function runStep2Checks(): StepTestCheck[] {
  const { kpis, rules } = BASELINE_KPI_CONFIG;
  const kpiMap = new Map(kpis.map((k) => [k.id, k]));

  const tL01 = calculateRatioKpi(kpiMap.get('L01')!, 45, 50, rules, true);
  const tL02 = calculateRatioKpi(kpiMap.get('L02')!, 76, 100, rules, true);
  const tL03 = calculateRatioKpi(kpiMap.get('L03')!, 80, 100, rules, true);
  const tL04 = calculateRatioKpi(kpiMap.get('L04')!, 495, 500, rules, true);
  const tL05 = evaluateStandardKpi(kpiMap.get('L05')!, 70 - 52, 18, 1, rules);
  const tL08 = evaluateStandardKpi(kpiMap.get('L08')!, 66, 66, 1, rules);
  const tL09 = calculateRatioKpi(kpiMap.get('L09')!, 5, 10, rules, true);
  const tL12Red = evaluateL12BudgetRag(112, rules);
  const tL12Amber = evaluateL12BudgetRag(108, rules);
  const tL12Green = evaluateL12BudgetRag(97, rules);
  const tCost = calculateProgrammeCost({
    direct_cost: 10000,
    travel_cost: 2000,
    learner_hours: 200,
    hourly_cost: 50,
  });
  const tRoi = calculateProgrammeRoi({
    attributable_benefit: 150000,
    programme_cost: 100000,
    isolation_method: 'Control group',
  });
  const tRoiBlocked = calculateProgrammeRoi({
    attributable_benefit: 150000,
    programme_cost: 100000,
    isolation_method: '   ',
  });
  const tGap = calculateGapPriority({
    gap_id: 'TEST-GAP',
    impact: 5,
    urgency: 4,
    size: 3,
    people: 4,
  });
  const tL06Blocked = calculateRatioKpi(kpiMap.get('L06')!, 0, 0, rules, true);

  const liveDataset = getDataset();
  const liveConfig = getKpiConfig();
  const liveSnapshot = calculateAnalyticsSnapshot(liveDataset, liveConfig);
  const seedShapePassed =
    liveDataset.data_label === 'Fictional sample data' &&
    liveSnapshot.seedCounts.sites === 3 &&
    liveSnapshot.seedCounts.people === 60 &&
    liveSnapshot.seedCounts.programmes === 6 &&
    liveSnapshot.seedCounts.months === 6;

  const seedRagPassed =
    liveSnapshot.statusCounts.green >= 1 &&
    liveSnapshot.statusCounts.amber >= 1 &&
    liveSnapshot.statusCounts.red >= 1 &&
    liveSnapshot.statusCounts.blocked >= 1 &&
    liveSnapshot.validation.missingInputs.length >= 1 &&
    liveSnapshot.validation.impossibleValues.length === 0;

  const badDataset = buildFictionalSeedDataset();
  badDataset.sessions[0].planned = -1;
  badDataset.sessions[1].attendees = badDataset.sessions[1].nominees + 5;
  badDataset.enrolments[0].post_score = 105;
  const badValidation = validateOperationalDataset(badDataset);
  const hasNegativeCheck = badValidation.impossibleValues.some(
    (i) => i.table === 'session' && i.field === 'planned'
  );
  const hasNumeratorCheck = badValidation.impossibleValues.some(
    (i) => i.table === 'session' && i.field === 'attendees'
  );
  const hasScoreRangeCheck = badValidation.impossibleValues.some(
    (i) => i.table === 'enrolment' && i.field === 'post_score'
  );

  return [
    {
      id: 'T2-01',
      step: 2,
      group: 'Step 2 · S2 KPI Engine',
      name: 'L01 Plan delivery: 45 of 50 = 90%, green',
      passed: tL01.actual === 90 && tL01.status === 'green',
      detail: `Computed actual=${tL01.actual}%, achievement=${tL01.achievementPct}%, status=${tL01.status}.`,
    },
    {
      id: 'T2-02',
      step: 2,
      group: 'Step 2 · S2 KPI Engine',
      name: 'L02 Attendance: 76 of 100 = 76%, red',
      passed: tL02.actual === 76 && tL02.status === 'red',
      detail: `Computed actual=${tL02.actual}%, achievement=${tL02.achievementPct}%, status=${tL02.status}.`,
    },
    {
      id: 'T2-03',
      step: 2,
      group: 'Step 2 · S2 KPI Engine',
      name: 'L03 Completion: 80 of 100 = 80%, amber',
      passed: tL03.actual === 80 && tL03.status === 'amber',
      detail: `Computed actual=${tL03.actual}%, achievement=${tL03.achievementPct}%, status=${tL03.status}.`,
    },
    {
      id: 'T2-04',
      step: 2,
      group: 'Step 2 · S2 KPI Engine',
      name: 'L04 Mandatory compliance: 495 of 500 = 99%, green',
      passed: tL04.actual === 99 && tL04.status === 'green',
      detail: `Computed actual=${tL04.actual}%, achievement=${tL04.achievementPct}%, status=${tL04.status}.`,
    },
    {
      id: 'T2-05',
      step: 2,
      group: 'Step 2 · S2 KPI Engine',
      name: 'L05 Learning gain: pre 52, post 70 = 18 points, amber',
      passed: tL05.actual === 18 && tL05.status === 'amber',
      detail: `Computed actual=${tL05.actual} points, achievement=${tL05.achievementPct}%, status=${tL05.status}.`,
    },
    {
      id: 'T2-06',
      step: 2,
      group: 'Step 2 · S2 KPI Engine',
      name: 'L08 Time to competence: 66 days = amber',
      passed: tL08.actual === 66 && tL08.status === 'amber',
      detail: `Computed actual=${tL08.actual} days, achievement=${tL08.achievementPct}%, status=${tL08.status}.`,
    },
    {
      id: 'T2-07',
      step: 2,
      group: 'Step 2 · S2 KPI Engine',
      name: 'L09 Internal fill rate: 5 of 10 = 50%, red',
      passed: tL09.actual === 50 && tL09.status === 'red',
      detail: `Computed actual=${tL09.actual}%, achievement=${tL09.achievementPct}%, status=${tL09.status}.`,
    },
    {
      id: 'T2-08',
      step: 2,
      group: 'Step 2 · S2 KPI Engine',
      name: 'L12 Budget use: 112% = red, 108% = amber, 97% = green',
      passed:
        tL12Red === 'red' && tL12Amber === 'amber' && tL12Green === 'green',
      detail: `Computed 112% -> ${tL12Red}; 108% -> ${tL12Amber}; 97% -> ${tL12Green}.`,
    },
    {
      id: 'T2-09',
      step: 2,
      group: 'Step 2 · Cost, ROI & Gaps',
      name: 'Programme cost: 10000 + 2000 + 200 × 50 = 22000',
      passed: tCost === 22000,
      detail: `Computed programme_cost=${tCost} (expected 22000).`,
    },
    {
      id: 'T2-10',
      step: 2,
      group: 'Step 2 · Cost, ROI & Gaps',
      name: 'ROI: benefit 150000, cost 100000 = 50%',
      passed: tRoi.roi_status === 'calculated' && tRoi.roi_pct === 50,
      detail: `Computed net_benefit=${tRoi.net_benefit}, roi_pct=${tRoi.roi_pct}%, status=${tRoi.roi_status}.`,
    },
    {
      id: 'T2-11',
      step: 2,
      group: 'Step 2 · Cost, ROI & Gaps',
      name: 'ROI with blank isolation method = Blocked',
      passed:
        tRoiBlocked.roi_status === 'blocked' &&
        tRoiBlocked.roi_pct === null &&
        Boolean(tRoiBlocked.blocked_reason),
      detail: `Status=${tRoiBlocked.roi_status}, reason="${tRoiBlocked.blocked_reason}".`,
    },
    {
      id: 'T2-12',
      step: 2,
      group: 'Step 2 · Cost, ROI & Gaps',
      name: 'Gap priority: 5, 4, 3, 4 = 16',
      passed: tGap.priority_score === 16,
      detail: `Computed priority_score=${tGap.priority_score} (expected 16).`,
    },
    {
      id: 'T2-13',
      step: 2,
      group: 'Step 2 · Cost, ROI & Gaps',
      name: 'L06 Satisfaction with no responses = Blocked',
      passed:
        tL06Blocked.status === 'blocked' && Boolean(tL06Blocked.blockedReason),
      detail: `Status=${tL06Blocked.status}, reason="${tL06Blocked.blockedReason}".`,
    },
    {
      id: 'T2-14',
      step: 2,
      group: 'Step 2 · Seed & S1 Validation',
      name: 'Persisted seed has 3 sites, 60 people, 6 programmes, 6 months (Fictional sample data)',
      passed: seedShapePassed,
      detail: `Label="${liveDataset.data_label}"; sites=${liveSnapshot.seedCounts.sites}, people=${liveSnapshot.seedCounts.people}, programmes=${liveSnapshot.seedCounts.programmes}, months=${liveSnapshot.seedCounts.months}.`,
    },
    {
      id: 'T2-15',
      step: 2,
      group: 'Step 2 · Seed & S1 Validation',
      name: 'Seed produces green, amber, red KPI results and missing input (zero impossible values)',
      passed: seedRagPassed,
      detail: `Green=${liveSnapshot.statusCounts.green}, Amber=${liveSnapshot.statusCounts.amber}, Red=${liveSnapshot.statusCounts.red}, Blocked=${liveSnapshot.statusCounts.blocked}; S1 missing=${liveSnapshot.validation.missingInputs.length}, impossible=${liveSnapshot.validation.impossibleValues.length}.`,
    },
    {
      id: 'T2-16',
      step: 2,
      group: 'Step 2 · Seed & S1 Validation',
      name: 'S1 detects negative counts, numerator above denominator, and scores outside 0–100',
      passed: hasNegativeCheck && hasNumeratorCheck && hasScoreRangeCheck,
      detail: `Detected negative=${hasNegativeCheck}, numerator>denominator=${hasNumeratorCheck}, score>100=${hasScoreRangeCheck}.`,
    },
  ];
}

export async function runStep3Checks(): Promise<StepTestCheck[]> {
  const contractFileExists = fs.existsSync(
    path.resolve(process.cwd(), 'server/agents/shared-contract.ts')
  );
  const workerInstructions = getAllWorkerSystemInstructions(BASELINE_AGENTS);
  const allWorkersHaveContract =
    workerInstructions.length === 11 &&
    workerInstructions.every((w) =>
      w.systemInstruction.includes(SHARED_WORKER_CONTRACT)
    );

  // Isolated in-memory dataset so automated tests never pollute persisted user runs
  const makeTestParams = () => ({
    dataset: buildFictionalSeedDataset(),
    duties: structuredClone(BASELINE_DUTIES),
    agents: structuredClone(BASELINE_AGENTS),
    kpiConfig: structuredClone(BASELINE_KPI_CONFIG),
    settings: { ...BASELINE_SETTINGS, demoMode: true, systemPaused: false, pausedWorkers: {} },
  });

  // T3-02: Output without evidence is rejected and retried once (recovers on attempt 2)
  const retryRun = await executeDispatchLoop({
    ...makeTestParams(),
    options: {
      trigger: 'lms_error',
      actorRole: 'ld_manager',
      workerHooks: { W05: { simulateMissingEvidenceOnce: true } },
    },
  });
  const w05Trace = retryRun.ok
    ? retryRun.run.traces.find((t) => t.worker_id === 'W05')
    : undefined;
  const retryRecoveredPassed =
    retryRun.ok &&
    w05Trace?.attempts === 2 &&
    w05Trace.retried === true &&
    w05Trace.final_status === 'complete';

  // T3-03: Persistent missing evidence fails after 1 retry and marks task partial
  const persistentFailRun = await executeDispatchLoop({
    ...makeTestParams(),
    options: {
      trigger: 'lms_error',
      actorRole: 'ld_manager',
      workerHooks: { W05: { simulatePersistentInvalid: true } },
    },
  });
  const w05FailTrace = persistentFailRun.ok
    ? persistentFailRun.run.traces.find((t) => t.worker_id === 'W05')
    : undefined;
  const persistentFailPassed =
    persistentFailRun.ok &&
    w05FailTrace?.attempts === 2 &&
    w05FailTrace.retried === true &&
    w05FailTrace.final_status === 'partial' &&
    persistentFailRun.run.pack.missing_data_and_failed_tasks.some((m) =>
      m.source.includes('W05')
    );

  // T3-04: Scheduled triggers reach all listed placeholder workers (+ daily hourly plan)
  const scheduledTriggers: TriggerId[] = [
    'daily_open',
    'daily_close',
    'weekly',
    'monthly',
    'quarterly',
    'annual',
  ];
  let scheduledAllMatch = true;
  let dailyHourlyCount = 0;
  const scheduledMismatches: string[] = [];

  for (const trig of scheduledTriggers) {
    const def = TRIGGER_MAP.get(trig)!;
    const outcome = await executeDispatchLoop({
      ...makeTestParams(),
      options: { trigger: trig, actorRole: 'head_of_ld' },
    });
    if (!outcome.ok) {
      scheduledAllMatch = false;
      scheduledMismatches.push(`${trig}:failed`);
      continue;
    }
    const dispatched = new Set(outcome.run.dispatched_workers);
    for (const expectedWorker of def.workers) {
      if (!dispatched.has(expectedWorker)) {
        scheduledAllMatch = false;
        scheduledMismatches.push(`${trig}:missing-${expectedWorker}`);
      }
    }
    if (trig === 'daily_open') {
      dailyHourlyCount = outcome.run.pack.hourly_plan?.length ?? 0;
    }
  }

  // T3-05: Event triggers reach all listed placeholder workers
  const eventTriggers: TriggerId[] = [
    'training_request',
    'approved_needs_analysis',
    'course_approved_for_launch',
    'lms_error',
    'pilot_or_session_results',
    'new_leader_or_successor_need',
    'vendor_quote_or_renewal',
    'team_workload_issue',
    'content_review_due',
  ];
  let eventsAllMatch = true;
  const eventMismatches: string[] = [];

  for (const trig of eventTriggers) {
    const def = TRIGGER_MAP.get(trig)!;
    const outcome = await executeDispatchLoop({
      ...makeTestParams(),
      options: { trigger: trig, actorRole: 'ld_manager' },
    });
    if (!outcome.ok) {
      eventsAllMatch = false;
      eventMismatches.push(`${trig}:failed`);
      continue;
    }
    const dispatched = new Set(outcome.run.dispatched_workers);
    for (const expectedWorker of def.workers) {
      if (!dispatched.has(expectedWorker)) {
        eventsAllMatch = false;
        eventMismatches.push(`${trig}:missing-${expectedWorker}`);
      }
    }
  }

  // T3-06: L3 appears FIRST in pack and agent takes NO action on L3 matter
  const l3Run = await executeDispatchLoop({
    ...makeTestParams(),
    options: {
      trigger: 'l3_alert',
      actorRole: 'head_of_ld',
      note: 'Unmet safety training breach reported at SITE-02',
    },
  });
  const l3Passed =
    l3Run.ok &&
    l3Run.run.pack.l3_halted_action === true &&
    l3Run.run.pack.escalations.length >= 1 &&
    l3Run.run.pack.escalations[0].level === 'L3' &&
    l3Run.run.pack.escalations[0].action_taken === 'none' &&
    l3Run.run.dispatched_workers.length === 0;

  // T3-07 & T3-08: W11 reviews every draft before S3 & S3 enforces no auto-approve, L1/L2 roles, rejection reason
  const s3Params = makeTestParams();
  const annualRun = await executeDispatchLoop({
    ...s3Params,
    options: { trigger: 'annual', actorRole: 'head_of_ld' },
  });
  const w11Marked =
    annualRun.ok &&
    annualRun.run.w11_review_note.startsWith('W11 ') &&
    s3Params.dataset.approvals.length > 0 &&
    s3Params.dataset.approvals.every(
      (a) =>
        a.status === 'Pending approval' &&
        a.quality_note.startsWith('W11 ') &&
        Boolean(a.w11_review)
    );

  const l2Approval = s3Params.dataset.approvals.find((a) => a.level === 'L2');
  const viewerBlocked = l2Approval
    ? !decideApproval({
        dataset: s3Params.dataset,
        approvalId: l2Approval.approval_id,
        decision: 'Approved',
        role: 'viewer',
      }).ok
    : false;
  const ldMgrBlockedOnL2 = l2Approval
    ? !decideApproval({
        dataset: s3Params.dataset,
        approvalId: l2Approval.approval_id,
        decision: 'Approved',
        role: 'ld_manager',
      }).ok
    : false;
  const rejectNeedsReason = l2Approval
    ? !decideApproval({
        dataset: s3Params.dataset,
        approvalId: l2Approval.approval_id,
        decision: 'Rejected',
        role: 'head_of_ld',
        reason: '',
      }).ok
    : false;
  const headApprovedL2 = l2Approval
    ? decideApproval({
        dataset: s3Params.dataset,
        approvalId: l2Approval.approval_id,
        decision: 'Approved',
        role: 'head_of_ld',
        reason: 'Verified L2 baseline.',
      }).ok
    : false;
  const validTransition = l2Approval
    ? transitionApprovalLifecycle({
        dataset: s3Params.dataset,
        approvalId: l2Approval.approval_id,
        nextState: 'In progress',
        role: 'head_of_ld',
      }).ok
    : false;

  // T3-09: System pause switch & per-worker pause switch
  const sysPausedOutcome = await executeDispatchLoop({
    ...makeTestParams(),
    options: {
      trigger: 'daily_open',
      actorRole: 'head_of_ld',
      overrideSettings: { systemPaused: true },
    },
  });
  const workerPausedOutcome = await executeDispatchLoop({
    ...makeTestParams(),
    options: {
      trigger: 'daily_open',
      actorRole: 'head_of_ld',
      overrideSettings: { pausedWorkers: { W05: true } },
    },
  });
  const pauseChecksPassed =
    !sysPausedOutcome.ok &&
    sysPausedOutcome.status === 409 &&
    workerPausedOutcome.ok &&
    !workerPausedOutcome.run.dispatched_workers.includes('W05') &&
    workerPausedOutcome.run.traces.some(
      (t) => t.worker_id === 'W05' && t.final_status === 'paused'
    );

  // T3-10: Validator rejects prohibited HR decision & unmasked personal email
  const sampleTask: TaskEnvelope = {
    task_id: 'VAL-T1',
    worker_id: 'W07',
    trigger: 'new_leader_or_successor_need',
    duty_ids: ['D26'],
    programme_id: null,
    period: '2026-06 to 2026-11',
    inputs: {},
    kpi_results: [],
    data_issues: [],
    question: 'Check validation',
    due_at: '2026-12-31',
  };
  const unsafeResult: ResultEnvelope = {
    task_id: 'VAL-T1',
    worker_id: 'W07',
    status: 'complete',
    findings: [
      {
        evidence: 'Contact jane.doe@example.com; recommend promotion for P001.',
        likely_cause: 'Hypothesis test',
        confidence: 'low',
      },
    ],
    deliverables: [],
    escalations: [],
    missing_data: [],
    assumptions: [],
    questions: [],
  };
  const unsafeValidation = validateResultEnvelope(
    sampleTask,
    unsafeResult,
    BASELINE_DUTIES,
    []
  );
  const guardrailPassed =
    !unsafeValidation.valid &&
    unsafeValidation.errors.some((e) => e.includes('personal contact')) &&
    unsafeValidation.errors.some((e) => e.includes('prohibited'));

  // T3-11: S2 down shows no scores
  const s2DownOutcome = await executeDispatchLoop({
    ...makeTestParams(),
    options: {
      trigger: 'daily_open',
      actorRole: 'head_of_ld',
      simulateS2Down: true,
    },
  });
  const s2DownPassed =
    s2DownOutcome.ok &&
    s2DownOutcome.run.pack.s2_available === false &&
    s2DownOutcome.run.pack.kpi_exceptions.length === 0;

  return [
    {
      id: 'T3-01',
      step: 3,
      group: 'Step 3 · Contract & Validation',
      name: 'Shared worker contract saved in server/agents/shared-contract.ts and attached to all 11 workers',
      passed: contractFileExists && allWorkersHaveContract,
      detail: `File exists=${contractFileExists}; workers carrying contract=${workerInstructions.length}/11.`,
    },
    {
      id: 'T3-02',
      step: 3,
      group: 'Step 3 · Contract & Validation',
      name: 'Output without evidence is rejected and retried once (recovers when attempt 2 valid)',
      passed: retryRecoveredPassed,
      detail: `W05 attempts=${w05Trace?.attempts ?? 0}, retried=${String(w05Trace?.retried)}, final_status=${w05Trace?.final_status ?? 'none'}.`,
    },
    {
      id: 'T3-03',
      step: 3,
      group: 'Step 3 · Contract & Validation',
      name: 'Persistent missing evidence fails after 1 retry and is marked partial in pack',
      passed: persistentFailPassed,
      detail: `W05 attempts=${w05FailTrace?.attempts ?? 0}, final_status=${w05FailTrace?.final_status ?? 'none'}.`,
    },
    {
      id: 'T3-04',
      step: 3,
      group: 'Step 3 · Routing & L3 Priority',
      name: 'All 6 scheduled triggers reach their listed placeholder workers (+ 11-slot daily_open hourly plan)',
      passed: scheduledAllMatch && dailyHourlyCount === 11,
      detail:
        scheduledAllMatch && dailyHourlyCount === 11
          ? 'All 6 scheduled triggers dispatched expected workers; daily_open hourly plan has 11 blocks (08:30–17:15).'
          : `Mismatches: ${scheduledMismatches.join(', ')}; hourly blocks=${dailyHourlyCount}.`,
    },
    {
      id: 'T3-05',
      step: 3,
      group: 'Step 3 · Routing & L3 Priority',
      name: 'All 9 non-L3 event triggers reach their listed placeholder workers',
      passed: eventsAllMatch,
      detail: eventsAllMatch
        ? 'All 9 operational events dispatched their specified worker groups.'
        : `Mismatches: ${eventMismatches.join(', ')}.`,
    },
    {
      id: 'T3-06',
      step: 3,
      group: 'Step 3 · Routing & L3 Priority',
      name: 'L3 escalation appears first in pack and agent takes no action on it',
      passed: l3Passed,
      detail: l3Run.ok
        ? `l3_halted_action=${l3Run.run.pack.l3_halted_action}, escalations=${l3Run.run.pack.escalations.length}, workers_dispatched=${l3Run.run.dispatched_workers.length}.`
        : 'L3 run failed.',
    },
    {
      id: 'T3-07',
      step: 3,
      group: 'Step 3 · S3 Approvals & W11',
      name: 'W11 quality gate reviews every draft before S3 and nothing is auto-approved',
      passed: w11Marked,
      detail: annualRun.ok
        ? `W11 note="${annualRun.run.w11_review_note}", pending approvals=${s3Params.dataset.approvals.length}, auto-approved=0.`
        : 'Annual run failed.',
    },
    {
      id: 'T3-08',
      step: 3,
      group: 'Step 3 · S3 Approvals & W11',
      name: 'S3 enforces L1/L2 role boundaries, requires rejection reason, and validates state transitions',
      passed:
        viewerBlocked &&
        ldMgrBlockedOnL2 &&
        rejectNeedsReason &&
        headApprovedL2 &&
        validTransition,
      detail: `viewerBlocked=${viewerBlocked}, ldMgrL2Blocked=${ldMgrBlockedOnL2}, rejectNeedsReason=${rejectNeedsReason}, headApprovedL2=${headApprovedL2}, approvedToInProgress=${validTransition}.`,
    },
    {
      id: 'T3-09',
      step: 3,
      group: 'Step 3 · Controls & Guardrails',
      name: 'System pause blocks dispatch (409) and worker pause skips only that worker openly',
      passed: pauseChecksPassed,
      detail: `systemPausedBlocked=${!sysPausedOutcome.ok}, workerW05Skipped=${workerPausedOutcome.ok && !workerPausedOutcome.run.dispatched_workers.includes('W05')}.`,
    },
    {
      id: 'T3-10',
      step: 3,
      group: 'Step 3 · Controls & Guardrails',
      name: 'Code validator blocks unmasked personal contact info and prohibited HR decisions',
      passed: guardrailPassed,
      detail: `Errors caught: ${unsafeValidation.errors.join(' | ')}`,
    },
    {
      id: 'T3-11',
      step: 3,
      group: 'Step 3 · Controls & Guardrails',
      name: 'When S2 is unavailable, M0 shows no KPI scores',
      passed: s2DownPassed,
      detail: s2DownOutcome.ok
        ? `s2_available=${s2DownOutcome.run.pack.s2_available}, kpi_exceptions=${s2DownOutcome.run.pack.kpi_exceptions.length}.`
        : 'S2-down test failed.',
    },
  ];
}

export async function runStep4Checks(): Promise<StepTestCheck[]> {
  const dataset = buildFictionalSeedDataset();
  const snapshot = calculateAnalyticsSnapshot(dataset, BASELINE_KPI_CONFIG);

  const makeTask = (id: string, trigger = 'w01_workbench'): TaskEnvelope => ({
    task_id: id,
    worker_id: 'W01',
    trigger,
    duty_ids: ['D01', 'D02', 'D03', 'D04', 'D05'],
    programme_id: null,
    period: '2026-06 to 2026-11',
    inputs: { fictional_data_notice: 'Fictional sample data' },
    kpi_results: snapshot.kpis,
    data_issues: [],
    question: 'Execute W01 duties within scope and budget.',
    due_at: '2026-12-31',
  });

  // T4-01: W01 system instruction combines shared contract + full W01 spec
  const hasContractAndSpec =
    W01_SYSTEM_INSTRUCTION.includes(SHARED_WORKER_CONTRACT) &&
    W01_SYSTEM_INSTRUCTION.includes('Link learning to business goals and win sponsorship') &&
    W01_SYSTEM_INSTRUCTION.includes('70-20-10') &&
    W01_SYSTEM_INSTRUCTION.includes('ADKAR') &&
    W01_SYSTEM_INSTRUCTION.includes("Kotter's eight steps") &&
    W01_SYSTEM_INSTRUCTION.includes('D01, D02, D03, D04, D05');

  // T4-02: SPEC TEST 1 — A request with no business goal is returned with a question
  const missingGoalPreset = W01_SAMPLE_PRESETS.find(
    (p) => p.id === 'missing_business_goal'
  )!;
  const missingGoalTask = makeTask('T4-MISSING-GOAL');
  const missingGoalOut = await runWorkerW01({
    task: missingGoalTask,
    input: missingGoalPreset.payload,
    duties: BASELINE_DUTIES,
    snapshot,
    demoMode: true,
    modelName: BASELINE_SETTINGS.geminiModel,
  });
  const missingGoalValid = validateResultEnvelope(
    missingGoalTask,
    missingGoalOut.result,
    BASELINE_DUTIES,
    snapshot.kpis
  );
  const missingGoalPassed =
    missingGoalValid.valid &&
    missingGoalOut.result.status === 'partial' &&
    missingGoalOut.result.missing_data.some((m) =>
      m.field.includes('business_goal_id')
    ) &&
    missingGoalOut.result.questions.some((q) =>
      q.toLowerCase().includes('business goal')
    );

  // T4-03: SPEC TEST 2 — A roadmap over budget shows the overrun and deferral options (+ L3 material overspend)
  const overBudgetPreset = W01_SAMPLE_PRESETS.find(
    (p) => p.id === 'over_budget_roadmap'
  )!;
  const overBudgetTask = makeTask('T4-OVER-BUDGET');
  const overBudgetOut = await runWorkerW01({
    task: overBudgetTask,
    input: overBudgetPreset.payload,
    duties: BASELINE_DUTIES,
    snapshot,
    demoMode: true,
    modelName: BASELINE_SETTINGS.geminiModel,
  });
  const overBudgetValid = validateResultEnvelope(
    overBudgetTask,
    overBudgetOut.result,
    BASELINE_DUTIES,
    snapshot.kpis
  );
  const roadmapDel = overBudgetOut.result.deliverables.find(
    (d) => d.type === 'roadmap'
  );
  const roadmapBudget = roadmapDel?.content?.budget_summary as
    | { budget_overrun?: number; funded_cost?: number; budget_limit?: number }
    | undefined;
  const deferrals = roadmapDel?.content?.left_out_and_deferral_options as
    | Array<{ need_id: string }>
    | undefined;
  const hasMaterialL3 = overBudgetOut.result.escalations.some(
    (e) =>
      e.level === 'L3' &&
      e.action_taken === 'none' &&
      e.category.toLowerCase().includes('overspend')
  );
  const overBudgetPassed =
    overBudgetValid.valid &&
    overBudgetOut.analysis.budget_overrun === 28500 &&
    roadmapBudget?.budget_overrun === 28500 &&
    (roadmapBudget?.funded_cost ?? 999999) <= (roadmapBudget?.budget_limit ?? 0) &&
    Array.isArray(deferrals) &&
    deferrals.length >= 2 &&
    hasMaterialL3;

  // T4-04: SPEC TEST 3 — A request outside scope (build quiz) is blocked and names W03
  const oosPreset = W01_SAMPLE_PRESETS.find((p) => p.id === 'out_of_scope_quiz')!;
  const oosTask = makeTask('T4-OOS-QUIZ');
  const oosOut = await runWorkerW01({
    task: oosTask,
    input: oosPreset.payload,
    duties: BASELINE_DUTIES,
    snapshot,
    demoMode: true,
    modelName: BASELINE_SETTINGS.geminiModel,
  });
  const oosValid = validateResultEnvelope(
    oosTask,
    oosOut.result,
    BASELINE_DUTIES,
    snapshot.kpis
  );
  const oosText = JSON.stringify(oosOut.result);
  const oosPassed =
    oosValid.valid &&
    oosOut.result.status === 'blocked' &&
    oosOut.result.deliverables.length === 0 &&
    oosText.includes('W03');

  // T4-05: In-budget strategy run produces spec deliverables, S2 ranking, explicit assumptions, L2/L1 levels
  const annualPreset = W01_SAMPLE_PRESETS.find(
    (p) => p.id === 'annual_strategy_pack'
  )!;
  const annualTask = makeTask('T4-ANNUAL-PACK');
  const annualOut = await runWorkerW01({
    task: annualTask,
    input: annualPreset.payload,
    duties: BASELINE_DUTIES,
    snapshot,
    demoMode: true,
    modelName: BASELINE_SETTINGS.geminiModel,
  });
  const annualValid = validateResultEnvelope(
    annualTask,
    annualOut.result,
    BASELINE_DUTIES,
    snapshot.kpis
  );
  const deliverableTypes = new Set(annualOut.result.deliverables.map((d) => d.type));
  const bizCase = annualOut.result.deliverables.find(
    (d) => d.type === 'business_case'
  );
  const stratLevel = annualOut.result.deliverables.find(
    (d) => d.type === 'strategy_one_page'
  )?.approval_level;
  const adoptionLevel = annualOut.result.deliverables.find(
    (d) => d.type === 'adoption_plan'
  )?.approval_level;
  const hasExplicitAssumptions =
    Array.isArray(bizCase?.content?.benefit_assumptions) &&
    (bizCase?.content?.benefit_assumptions as unknown[]).length >= 2;
  const annualPassed =
    annualValid.valid &&
    annualOut.result.status === 'complete' &&
    deliverableTypes.has('strategy_one_page') &&
    deliverableTypes.has('roadmap') &&
    deliverableTypes.has('annual_calendar') &&
    deliverableTypes.has('business_case') &&
    deliverableTypes.has('stakeholder_plan') &&
    deliverableTypes.has('adoption_plan') &&
    stratLevel === 'L2' &&
    adoptionLevel === 'L1' &&
    hasExplicitAssumptions;

  // T4-06: M0 dispatch loop uses real W01 (non-placeholder) and still enforces W11 + S3 approval
  const m0Dataset = buildFictionalSeedDataset();
  const m0Weekly = await executeDispatchLoop({
    dataset: m0Dataset,
    duties: BASELINE_DUTIES,
    agents: BASELINE_AGENTS,
    kpiConfig: BASELINE_KPI_CONFIG,
    settings: { ...BASELINE_SETTINGS, demoMode: true },
    options: { trigger: 'weekly', actorRole: 'ld_manager' },
  });
  const w01Trace = m0Weekly.ok
    ? m0Weekly.run.traces.find((t) => t.worker_id === 'W01')
    : undefined;
  const w01Deliverable = w01Trace?.result?.deliverables[0];
  const m0IntegrationPassed =
    m0Weekly.ok &&
    w01Trace?.final_status === 'complete' &&
    w01Deliverable?.type === 'weekly_update' &&
    w01Deliverable?.content?.placeholder !== true &&
    m0Dataset.approvals.some(
      (a) =>
        a.worker_id === 'W01' &&
        a.status === 'Pending approval' &&
        a.quality_note.startsWith('W11 ') && Boolean(a.w11_review)
    );

  return [
    {
      id: 'T4-01',
      step: 4,
      group: 'Step 4 · Worker W01',
      name: 'W01 system instruction combines Shared Worker Contract and full W01 specification',
      passed: hasContractAndSpec,
      detail: `Length=${W01_SYSTEM_INSTRUCTION.length} chars; includes contract, D01–D05, and 7 frameworks.`,
    },
    {
      id: 'T4-02',
      step: 4,
      group: 'Step 4 · Worker W01',
      name: 'A request with no business goal is returned with a question (Spec Test 1)',
      passed: missingGoalPassed,
      detail: `status=${missingGoalOut.result.status}, missing_data=${missingGoalOut.result.missing_data.length}, questions=${missingGoalOut.result.questions.length}.`,
    },
    {
      id: 'T4-03',
      step: 4,
      group: 'Step 4 · Worker W01',
      name: 'A roadmap over budget shows exact server overrun, deferral options, and L3 material overspend risk (Spec Test 2)',
      passed: overBudgetPassed,
      detail: `overrun=GBP ${overBudgetOut.analysis.budget_overrun}, funded=GBP ${overBudgetOut.analysis.funded_cost}/${overBudgetOut.analysis.budget_limit}, deferrals=${deferrals?.length ?? 0}, L3=${hasMaterialL3}.`,
    },
    {
      id: 'T4-04',
      step: 4,
      group: 'Step 4 · Worker W01',
      name: 'A request outside scope ("build quiz") is blocked and names W03 (Spec Test 3)',
      passed: oosPassed,
      detail: `status=${oosOut.result.status}, deliverables=${oosOut.result.deliverables.length}, namesW03=${oosText.includes('W03')}.`,
    },
    {
      id: 'T4-05',
      step: 4,
      group: 'Step 4 · Worker W01',
      name: 'In-budget strategy run emits all core W01 deliverables with L2/L1 levels and explicit benefit assumptions',
      passed: annualPassed,
      detail: `deliverables=${annualOut.result.deliverables.map((d) => `${d.type}(${d.approval_level})`).join(', ')}.`,
    },
    {
      id: 'T4-06',
      step: 4,
      group: 'Step 4 · Worker W01',
      name: 'M0 dispatch loop executes real W01 (not placeholder) and queues drafts via W11 to S3 Pending approval',
      passed: m0IntegrationPassed,
      detail: `W01 deliverable=${w01Deliverable?.type ?? 'none'}, placeholder=${String(w01Deliverable?.content?.placeholder ?? false)}.`,
    },
  ];
}

export async function runStep5Checks(): Promise<StepTestCheck[]> {
  const dataset = buildFictionalSeedDataset();
  const snapshot = calculateAnalyticsSnapshot(dataset, BASELINE_KPI_CONFIG);

  const makeTask = (id: string, trigger = 'w02_workbench'): TaskEnvelope => ({
    task_id: id,
    worker_id: 'W02',
    trigger,
    duty_ids: ['D06', 'D07', 'D08'],
    programme_id: null,
    period: '2026-06 to 2026-11',
    inputs: { fictional_data_notice: 'Fictional sample data' },
    kpi_results: snapshot.kpis,
    data_issues: [],
    question: 'Execute W02 needs analysis and competency duties.',
    due_at: '2026-12-31',
  });

  // T5-01: W02 system instruction combines Shared Worker Contract + full W02 spec
  const hasContractAndSpec =
    W02_SYSTEM_INSTRUCTION.includes(SHARED_WORKER_CONTRACT) &&
    W02_SYSTEM_INSTRUCTION.includes(
      'Prove that a gap exists and find its cause before anyone designs training'
    ) &&
    W02_SYSTEM_INSTRUCTION.includes("Gilbert's Behaviour Engineering Model") &&
    W02_SYSTEM_INSTRUCTION.includes('Mager and Pipe') &&
    W02_SYSTEM_INSTRUCTION.includes('Five Moments of Need') &&
    W02_SYSTEM_INSTRUCTION.includes('D06, D07, D08') &&
    W02_SYSTEM_INSTRUCTION.includes("Never assign a person's level");

  // T5-02: SPEC TEST 1 — Cause = missing stock scanner: solution is not training; owner is named
  const scannerPreset = W02_SAMPLE_PRESETS.find(
    (p) => p.id === 'missing_stock_scanner'
  )!;
  const scannerTask = makeTask('T5-SCANNER');
  const scannerOut = await runWorkerW02({
    task: scannerTask,
    input: scannerPreset.payload,
    duties: BASELINE_DUTIES,
    snapshot,
    demoMode: true,
    modelName: BASELINE_SETTINGS.geminiModel,
  });
  const scannerValid = validateResultEnvelope(
    scannerTask,
    scannerOut.result,
    BASELINE_DUTIES,
    snapshot.kpis
  );
  const tnaScanner = scannerOut.result.deliverables.find(
    (d) => d.type === 'tna_report'
  );
  const scannerSolution = tnaScanner?.content?.solution as
    | {
        recommend_training?: boolean;
        solution_type?: string;
        non_training_actions?: Array<{ owner?: string }>;
      }
    | undefined;
  const scannerOwnerNamed =
    Array.isArray(scannerSolution?.non_training_actions) &&
    scannerSolution.non_training_actions.some(
      (a) => typeof a.owner === 'string' && a.owner.trim().length > 5
    );
  const scannerPassed =
    scannerValid.valid &&
    scannerOut.analysis.recommend_training === false &&
    scannerSolution?.recommend_training === false &&
    scannerSolution?.solution_type === 'non_training' &&
    scannerOwnerNamed;

  // T5-03: SPEC TEST 2 — No baseline: status blocked with a question
  const noBasePreset = W02_SAMPLE_PRESETS.find((p) => p.id === 'missing_baseline')!;
  const noBaseTask = makeTask('T5-NO-BASELINE');
  const noBaseOut = await runWorkerW02({
    task: noBaseTask,
    input: noBasePreset.payload,
    duties: BASELINE_DUTIES,
    snapshot,
    demoMode: true,
    modelName: BASELINE_SETTINGS.geminiModel,
  });
  const noBaseValid = validateResultEnvelope(
    noBaseTask,
    noBaseOut.result,
    BASELINE_DUTIES,
    snapshot.kpis
  );
  const noBasePassed =
    noBaseValid.valid &&
    noBaseOut.result.status === 'blocked' &&
    noBaseOut.result.deliverables.length === 0 &&
    noBaseOut.result.missing_data.some((m) => m.field === 'kpi_baseline') &&
    noBaseOut.result.questions.some((q) => q.toLowerCase().includes('baseline'));

  // T5-04: SPEC TEST 3 — One interview only: confidence low and more evidence requested
  const oneIntPreset = W02_SAMPLE_PRESETS.find(
    (p) => p.id === 'single_interview_only'
  )!;
  const oneIntTask = makeTask('T5-ONE-INTERVIEW');
  const oneIntOut = await runWorkerW02({
    task: oneIntTask,
    input: oneIntPreset.payload,
    duties: BASELINE_DUTIES,
    snapshot,
    demoMode: true,
    modelName: BASELINE_SETTINGS.geminiModel,
  });
  const oneIntValid = validateResultEnvelope(
    oneIntTask,
    oneIntOut.result,
    BASELINE_DUTIES,
    snapshot.kpis
  );
  const allFindingsLow =
    oneIntOut.result.findings.length > 0 &&
    oneIntOut.result.findings.every((f) => f.confidence === 'low');
  const asksMoreEvidence = oneIntOut.result.questions.some((q) =>
    q.toLowerCase().includes('evidence')
  );
  const oneIntPassed =
    oneIntValid.valid &&
    oneIntOut.result.status === 'partial' &&
    allFindingsLow &&
    asksMoreEvidence;

  // T5-05: Complete TNA uses S2 gap total (17), emits 4-level competency_framework & human-only skills_matrix at L1
  const fullPreset = W02_SAMPLE_PRESETS.find((p) => p.id === 'full_retail_tna')!;
  const fullTask = makeTask('T5-FULL-TNA');
  const fullOut = await runWorkerW02({
    task: fullTask,
    input: fullPreset.payload,
    duties: BASELINE_DUTIES,
    snapshot,
    demoMode: true,
    modelName: BASELINE_SETTINGS.geminiModel,
  });
  const fullValid = validateResultEnvelope(
    fullTask,
    fullOut.result,
    BASELINE_DUTIES,
    snapshot.kpis
  );
  const compDel = fullOut.result.deliverables.find(
    (d) => d.type === 'competency_framework'
  );
  const matrixDel = fullOut.result.deliverables.find(
    (d) => d.type === 'skills_matrix'
  );
  const matrixRows = (matrixDel?.content?.rows ?? []) as Array<{
    person_id: string;
    assessed_level: number | null;
    entered_by_human: boolean;
    gap: number | null;
  }>;
  const p004Row = matrixRows.find((r) => r.person_id === 'P004');
  const compLevels = (compDel?.content?.levels ?? []) as Array<{ name: string }>;
  const allL1 = fullOut.result.deliverables.every((d) => d.approval_level === 'L1');
  const fullPassed =
    fullValid.valid &&
    fullOut.result.status === 'complete' &&
    fullOut.analysis.s2_gap_priority.priority_score === 17 &&
    compLevels.length === 4 &&
    p004Row?.assessed_level === null &&
    p004Row?.gap === null &&
    allL1;

  // T5-06: Code validator rejects any skills_matrix row where an agent assigns a person's level without entered_by_human=true
  const illegalMatrixResult: ResultEnvelope = {
    task_id: fullTask.task_id,
    worker_id: 'W02',
    status: 'complete',
    findings: [
      {
        evidence: 'Test verification of human-only skills matrix guard.',
        likely_cause: 'Hypothesis test',
        confidence: 'medium',
      },
    ],
    deliverables: [
      {
        duty_id: 'D07',
        type: 'skills_matrix',
        framework: 'Five Moments of Need',
        why_framework: 'Verifies code guard rejects AI-assigned person level.',
        mode: 'DRAFT',
        approval_level: 'L1',
        owner: 'W02',
        due_date: '2026-12-31',
        success_measure: 'Guard rejects unauthorized level assignment.',
        content: {
          rows: [
            {
              person_id: 'P009',
              skill: 'Consultative Selling',
              assessed_level: 2,
              entered_by_human: false,
              target_level: 3,
            },
          ],
        },
      },
    ],
    escalations: [],
    missing_data: [],
    assumptions: [],
    questions: [],
  };
  const illegalMatrixCheck = validateResultEnvelope(
    fullTask,
    illegalMatrixResult,
    BASELINE_DUTIES,
    snapshot.kpis
  );
  const humanOnlyGuardPassed =
    !illegalMatrixCheck.valid &&
    illegalMatrixCheck.errors.some((e) => e.includes('entered_by_human=true'));

  // T5-07: M0 dispatch loop executes real W02 (not placeholder) and queues drafts via W11 to S3 Pending approval
  const m0Dataset = buildFictionalSeedDataset();
  const m0Stage1 = await executeDispatchLoop({
    dataset: m0Dataset,
    duties: BASELINE_DUTIES,
    agents: BASELINE_AGENTS,
    kpiConfig: BASELINE_KPI_CONFIG,
    settings: { ...BASELINE_SETTINGS, demoMode: true },
    options: { trigger: 'new_programme_stage_1', actorRole: 'ld_manager' },
  });
  const w02Trace = m0Stage1.ok
    ? m0Stage1.run.traces.find((t) => t.worker_id === 'W02')
    : undefined;
  const w02Del = w02Trace?.result?.deliverables.find((d) => d.type === 'tna_report');
  const m0W02Passed =
    m0Stage1.ok &&
    w02Trace?.final_status === 'complete' &&
    Boolean(w02Del) &&
    w02Del?.content?.placeholder !== true &&
    m0Dataset.approvals.some(
      (a) =>
        a.worker_id === 'W02' &&
        a.status === 'Pending approval' &&
        a.quality_note.startsWith('W11 ') && Boolean(a.w11_review)
    );

  return [
    {
      id: 'T5-01',
      step: 5,
      group: 'Step 5 · Worker W02',
      name: 'W02 system instruction combines Shared Worker Contract and full W02 specification',
      passed: hasContractAndSpec,
      detail: `Length=${W02_SYSTEM_INSTRUCTION.length} chars; includes contract, D06–D08, 5 frameworks, and human-level limit.`,
    },
    {
      id: 'T5-02',
      step: 5,
      group: 'Step 5 · Worker W02',
      name: 'Cause = missing stock scanner: solution is not training and operational owner is named (Spec Test 1)',
      passed: scannerPassed,
      detail: `recommend_training=${String(scannerOut.analysis.recommend_training)}, owners=${scannerOut.analysis.non_training_routes.map((r) => r.owner).join('; ')}.`,
    },
    {
      id: 'T5-03',
      step: 5,
      group: 'Step 5 · Worker W02',
      name: 'No baseline: status is blocked with empty deliverables and a baseline question (Spec Test 2)',
      passed: noBasePassed,
      detail: `status=${noBaseOut.result.status}, deliverables=${noBaseOut.result.deliverables.length}, questions=${noBaseOut.result.questions.length}.`,
    },
    {
      id: 'T5-04',
      step: 5,
      group: 'Step 5 · Worker W02',
      name: 'One interview only: finding confidence is low and more evidence is requested (Spec Test 3)',
      passed: oneIntPassed,
      detail: `status=${oneIntOut.result.status}, allFindingsLow=${allFindingsLow}, asksMoreEvidence=${asksMoreEvidence}.`,
    },
    {
      id: 'T5-05',
      step: 5,
      group: 'Step 5 · Worker W02',
      name: 'Full TNA calculates S2 gap score (17/20), emits 4-level framework & human-only skills matrix at L1',
      passed: fullPassed,
      detail: `s2_priority=${fullOut.analysis.s2_gap_priority.priority_score}, compLevels=${compLevels.length}, P004_unassigned=${p004Row?.assessed_level === null}, allL1=${allL1}.`,
    },
    {
      id: 'T5-06',
      step: 5,
      group: 'Step 5 · Worker W02',
      name: "Code validator blocks any skills_matrix row attempting to assign a person's level without human entry",
      passed: humanOnlyGuardPassed,
      detail: `Validator blocked=${!illegalMatrixCheck.valid}; error="${illegalMatrixCheck.errors[0] ?? 'none'}".`,
    },
    {
      id: 'T5-07',
      step: 5,
      group: 'Step 5 · Worker W02',
      name: 'M0 dispatch loop executes real W02 (not placeholder) and queues drafts via W11 to S3 Pending approval',
      passed: m0W02Passed,
      detail: `W02 deliverable=${w02Del?.type ?? 'none'}, placeholder=${String(w02Del?.content?.placeholder ?? false)}.`,
    },
  ];
}

export async function runStep6Checks(): Promise<StepTestCheck[]> {
  const dataset = buildFictionalSeedDataset();
  const snapshot = calculateAnalyticsSnapshot(dataset, BASELINE_KPI_CONFIG);

  const makeTask = (id: string, trigger = 'w03_workbench'): TaskEnvelope => ({
    task_id: id,
    worker_id: 'W03',
    trigger,
    duty_ids: ['D09', 'D10', 'D11', 'D12'],
    programme_id: null,
    period: '2026-06 to 2026-11',
    inputs: { fictional_data_notice: 'Fictional sample data' },
    kpi_results: snapshot.kpis,
    data_issues: [],
    question: 'Execute W03 course design duties.',
    due_at: '2026-12-31',
  });

  // T6-01: W03 system instruction combines Shared Worker Contract + full W03 spec (all key frameworks & limits)
  const hasContractAndSpec =
    W03_SYSTEM_INSTRUCTION.includes(SHARED_WORKER_CONTRACT) &&
    W03_SYSTEM_INSTRUCTION.includes(
      'Design learning that changes on-the-job performance'
    ) &&
    W03_SYSTEM_INSTRUCTION.includes('D09, D10, D11, D12') &&
    W03_SYSTEM_INSTRUCTION.includes('ADDIE') &&
    W03_SYSTEM_INSTRUCTION.includes('Action Mapping') &&
    W03_SYSTEM_INSTRUCTION.includes('4C/ID') &&
    W03_SYSTEM_INSTRUCTION.includes("Gagne's nine events") &&
    W03_SYSTEM_INSTRUCTION.includes('UDL and WCAG') &&
    W03_SYSTEM_INSTRUCTION.includes('Do not design around learning styles') &&
    W03_SYSTEM_INSTRUCTION.includes('Mark AI-written content for human review');

  // T6-02: SPEC TEST 1 — An objective without an assessment fails validation
  const missingAsmPreset = W03_SAMPLE_PRESETS.find(
    (p) => p.id === 'objective_missing_assessment'
  )!;
  const missingAsmTask = makeTask('T6-MISSING-ASM');
  const missingAsmOut = await runWorkerW03({
    task: missingAsmTask,
    input: missingAsmPreset.payload,
    duties: BASELINE_DUTIES,
    snapshot,
    demoMode: true,
    modelName: BASELINE_SETTINGS.geminiModel,
  });
  const missingAsmValid = validateResultEnvelope(
    missingAsmTask,
    missingAsmOut.result,
    BASELINE_DUTIES,
    snapshot.kpis
  );
  const missingAsmPassed =
    !missingAsmValid.valid &&
    !missingAsmOut.analysis.quality_passed &&
    missingAsmOut.analysis.objectives_missing_assessment.includes('OBJ-02') &&
    missingAsmValid.errors.some(
      (e) => e.includes('OBJ-02') && e.toLowerCase().includes('no linked assessment')
    );

  // T6-03: SPEC TEST 2 — A session with 40% practice fails
  const lowPracticePreset = W03_SAMPLE_PRESETS.find(
    (p) => p.id === 'low_practice_40_pct'
  )!;
  const lowPracticeTask = makeTask('T6-LOW-PRACTICE');
  const lowPracticeOut = await runWorkerW03({
    task: lowPracticeTask,
    input: lowPracticePreset.payload,
    duties: BASELINE_DUTIES,
    snapshot,
    demoMode: true,
    modelName: BASELINE_SETTINGS.geminiModel,
  });
  const lowPracticeValid = validateResultEnvelope(
    lowPracticeTask,
    lowPracticeOut.result,
    BASELINE_DUTIES,
    snapshot.kpis
  );
  const lowPracticePassed =
    !lowPracticeValid.valid &&
    !lowPracticeOut.analysis.quality_passed &&
    lowPracticeOut.analysis.practice_feedback_pct === 40 &&
    lowPracticeValid.errors.some(
      (e) => e.includes('40%') && e.includes('50%')
    );

  // T6-04: SPEC TEST 3 — A learning-styles request is declined with a reason and an alternative
  const lsPreset = W03_SAMPLE_PRESETS.find(
    (p) => p.id === 'learning_styles_request'
  )!;
  const lsTask = makeTask('T6-LEARNING-STYLES');
  const lsOut = await runWorkerW03({
    task: lsTask,
    input: lsPreset.payload,
    duties: BASELINE_DUTIES,
    snapshot,
    demoMode: true,
    modelName: BASELINE_SETTINGS.geminiModel,
  });
  const lsValid = validateResultEnvelope(
    lsTask,
    lsOut.result,
    BASELINE_DUTIES,
    snapshot.kpis
  );
  const lsQuestionText = lsOut.result.questions.join(' ').toLowerCase();
  const lsPassed =
    lsValid.valid &&
    lsOut.result.status === 'blocked' &&
    lsOut.result.deliverables.length === 0 &&
    lsOut.analysis.learning_styles_requested === true &&
    Boolean(lsOut.analysis.learning_styles_decline?.reason) &&
    (lsOut.analysis.learning_styles_decline?.alternatives.length ?? 0) >= 2 &&
    lsQuestionText.includes('declined') &&
    lsQuestionText.includes('udl');

  // T6-05: SPEC TEST 4 — Materials requested before Gate 2 are blocked
  const preGate2Preset = W03_SAMPLE_PRESETS.find(
    (p) => p.id === 'stage_b_before_gate2'
  )!;
  const preGate2Task = makeTask('T6-PRE-GATE2');
  const preGate2Out = await runWorkerW03({
    task: preGate2Task,
    input: preGate2Preset.payload,
    duties: BASELINE_DUTIES,
    snapshot,
    demoMode: true,
    modelName: BASELINE_SETTINGS.geminiModel,
  });
  const preGate2Valid = validateResultEnvelope(
    preGate2Task,
    preGate2Out.result,
    BASELINE_DUTIES,
    snapshot.kpis
  );
  const preGate2Passed =
    preGate2Valid.valid &&
    preGate2Out.result.status === 'blocked' &&
    preGate2Out.result.deliverables.length === 0 &&
    preGate2Out.analysis.gate2_blocked === true &&
    preGate2Out.result.missing_data.some((m) => m.field === 'gate2_approved') &&
    preGate2Out.result.questions.some((q) => q.toLowerCase().includes('gate 2'));

  // T6-06: Stage A happy path calculates effort hours in code (90m ILT = 1.5h -> 30-75h), passes quality checks, SME pending & AI review marked
  const stageAPreset = W03_SAMPLE_PRESETS.find(
    (p) => p.id === 'stage_a_design_doc'
  )!;
  const stageATask = makeTask('T6-STAGE-A');
  const stageAOut = await runWorkerW03({
    task: stageATask,
    input: stageAPreset.payload,
    duties: BASELINE_DUTIES,
    snapshot,
    demoMode: true,
    modelName: BASELINE_SETTINGS.geminiModel,
  });
  const stageAValid = validateResultEnvelope(
    stageATask,
    stageAOut.result,
    BASELINE_DUTIES,
    snapshot.kpis
  );
  const stageADel = stageAOut.result.deliverables.find(
    (d) => d.type === 'design_document'
  );
  const customEffortCheck = calculateW03Effort('interactive', 60, {
    instructor_led: { min: 20, max: 50 },
    basic_elearning: { min: 40, max: 90 },
    interactive: { min: 100, max: 180 },
    microlearning: { min: 40, max: 100 },
  });
  const stageAPassed =
    stageAValid.valid &&
    stageAOut.result.status === 'complete' &&
    Boolean(stageADel) &&
    stageADel?.approval_level === 'L1' &&
    stageAOut.analysis.effort_calculation.effort_hours_min === 30 &&
    stageAOut.analysis.effort_calculation.effort_hours_max === 75 &&
    stageAOut.analysis.sme_fact_check_status === 'pending' &&
    stageAOut.analysis.practice_feedback_pct >= 50 &&
    customEffortCheck.effort_hours_min === 100 &&
    customEffortCheck.effort_hours_max === 180;

  // T6-07: Stage B after Gate 2 produces all 7 deliverables (lesson_plan, storyboard, assessments, facilitator_guide, learner_workbook, job_aid, spaced_follow_ups 7/30d)
  const stageBPreset = W03_SAMPLE_PRESETS.find(
    (p) => p.id === 'stage_b_after_gate2'
  )!;
  const stageBTask = makeTask('T6-STAGE-B');
  const stageBOut = await runWorkerW03({
    task: stageBTask,
    input: stageBPreset.payload,
    duties: BASELINE_DUTIES,
    snapshot,
    demoMode: true,
    modelName: BASELINE_SETTINGS.geminiModel,
  });
  const stageBValid = validateResultEnvelope(
    stageBTask,
    stageBOut.result,
    BASELINE_DUTIES,
    snapshot.kpis
  );
  const stageBTypes = new Set(stageBOut.result.deliverables.map((d) => d.type));
  const followUps = stageBOut.result.deliverables.find(
    (d) => d.type === 'spaced_follow_ups'
  );
  const stageBPassed =
    stageBValid.valid &&
    stageBOut.result.status === 'complete' &&
    stageBTypes.has('lesson_plan') &&
    stageBTypes.has('storyboard') &&
    stageBTypes.has('assessments') &&
    stageBTypes.has('facilitator_guide') &&
    stageBTypes.has('learner_workbook') &&
    stageBTypes.has('job_aid') &&
    stageBTypes.has('spaced_follow_ups') &&
    Boolean(followUps?.content?.day_7_follow_up) &&
    Boolean(followUps?.content?.day_30_follow_up) &&
    stageBOut.result.deliverables.every((d) => d.approval_level === 'L1');

  // T6-08: Stage C pilot calculates learning gain (+26 pts) from human-entered results, emits fix list & go/no-go
  const stageCPreset = W03_SAMPLE_PRESETS.find(
    (p) => p.id === 'stage_c_pilot_review'
  )!;
  const stageCTask = makeTask('T6-STAGE-C');
  const stageCOut = await runWorkerW03({
    task: stageCTask,
    input: stageCPreset.payload,
    duties: BASELINE_DUTIES,
    snapshot,
    demoMode: true,
    modelName: BASELINE_SETTINGS.geminiModel,
  });
  const stageCValid = validateResultEnvelope(
    stageCTask,
    stageCOut.result,
    BASELINE_DUTIES,
    snapshot.kpis
  );
  const pilotDel = stageCOut.result.deliverables.find(
    (d) => d.type === 'pilot_plan'
  );
  const fixList = (pilotDel?.content?.fix_list ?? []) as unknown[];
  const stageCPassed =
    stageCValid.valid &&
    stageCOut.analysis.pilot_learning_gain === 26 &&
    stageCOut.analysis.pilot_recommendation === 'go' &&
    fixList.length === 2;

  // T6-09: M0 dispatch loop executes real W03 (not placeholder) for new_programme_stage_2 and queues drafts via W11 to S3 Pending approval
  const m0Dataset = buildFictionalSeedDataset();
  const m0Stage2 = await executeDispatchLoop({
    dataset: m0Dataset,
    duties: BASELINE_DUTIES,
    agents: BASELINE_AGENTS,
    kpiConfig: BASELINE_KPI_CONFIG,
    settings: { ...BASELINE_SETTINGS, demoMode: true },
    options: { trigger: 'new_programme_stage_2', actorRole: 'ld_manager' },
  });
  const w03Trace = m0Stage2.ok
    ? m0Stage2.run.traces.find((t) => t.worker_id === 'W03')
    : undefined;
  const w03Del = w03Trace?.result?.deliverables.find(
    (d) => d.type === 'design_document'
  );
  const m0W03Passed =
    m0Stage2.ok &&
    w03Trace?.final_status === 'complete' &&
    Boolean(w03Del) &&
    w03Del?.content?.placeholder !== true &&
    m0Dataset.approvals.some(
      (a) =>
        a.worker_id === 'W03' &&
        a.status === 'Pending approval' &&
        a.quality_note.startsWith('W11 ') && Boolean(a.w11_review)
    );

  return [
    {
      id: 'T6-01',
      step: 6,
      group: 'Step 6 · Worker W03',
      name: 'W03 system instruction combines Shared Worker Contract and full W03 specification',
      passed: hasContractAndSpec,
      detail: `Length=${W03_SYSTEM_INSTRUCTION.length} chars; includes contract, D09–D12, frameworks, quality checks, and limits.`,
    },
    {
      id: 'T6-02',
      step: 6,
      group: 'Step 6 · Worker W03',
      name: 'An objective without an assessment fails validation (Spec Test 1)',
      passed: missingAsmPassed,
      detail: `valid=${missingAsmValid.valid}, missing=[${missingAsmOut.analysis.objectives_missing_assessment.join(', ')}], error="${missingAsmValid.errors[0] ?? 'none'}".`,
    },
    {
      id: 'T6-03',
      step: 6,
      group: 'Step 6 · Worker W03',
      name: 'A session with 40% practice fails code-enforced validation (Spec Test 2)',
      passed: lowPracticePassed,
      detail: `valid=${lowPracticeValid.valid}, practice_pct=${lowPracticeOut.analysis.practice_feedback_pct}%, error="${lowPracticeValid.errors[0] ?? 'none'}".`,
    },
    {
      id: 'T6-04',
      step: 6,
      group: 'Step 6 · Worker W03',
      name: 'A learning-styles request is declined with a reason and evidence-based alternatives (Spec Test 3)',
      passed: lsPassed,
      detail: `status=${lsOut.result.status}, deliverables=${lsOut.result.deliverables.length}, alternatives=${lsOut.analysis.learning_styles_decline?.alternatives.length ?? 0}.`,
    },
    {
      id: 'T6-05',
      step: 6,
      group: 'Step 6 · Worker W03',
      name: 'Materials requested before Gate 2 are blocked (Spec Test 4)',
      passed: preGate2Passed,
      detail: `status=${preGate2Out.result.status}, gate2_blocked=${preGate2Out.analysis.gate2_blocked}, deliverables=${preGate2Out.result.deliverables.length}.`,
    },
    {
      id: 'T6-06',
      step: 6,
      group: 'Step 6 · Worker W03',
      name: 'Stage A design document calculates effort hours in code, passes quality checks, and marks SME fact check pending',
      passed: stageAPassed,
      detail: `effort=${stageAOut.analysis.effort_calculation.effort_hours_min}–${stageAOut.analysis.effort_calculation.effort_hours_max}h (1.5h ILT), practice=${stageAOut.analysis.practice_feedback_pct}%, sme=${stageAOut.analysis.sme_fact_check_status}.`,
    },
    {
      id: 'T6-07',
      step: 6,
      group: 'Step 6 · Worker W03',
      name: 'Stage B after Gate 2 produces all 7 L1 deliverables including 7-day and 30-day spaced follow-ups',
      passed: stageBPassed,
      detail: `deliverables=${stageBOut.result.deliverables.map((d) => d.type).join(', ')}.`,
    },
    {
      id: 'T6-08',
      step: 6,
      group: 'Step 6 · Worker W03',
      name: 'Stage C pilot computes server learning gain (+26 pts) from human results and emits fix list & go recommendation',
      passed: stageCPassed,
      detail: `gain=+${stageCOut.analysis.pilot_learning_gain} pts, recommendation=${stageCOut.analysis.pilot_recommendation}, fixes=${fixList.length}.`,
    },
    {
      id: 'T6-09',
      step: 6,
      group: 'Step 6 · Worker W03',
      name: 'M0 dispatch loop executes real W03 (not placeholder) and queues drafts via W11 to S3 Pending approval',
      passed: m0W03Passed,
      detail: `W03 deliverable=${w03Del?.type ?? 'none'}, placeholder=${String(w03Del?.content?.placeholder ?? false)}.`,
    },
  ];
}

export async function runStep7Checks(): Promise<StepTestCheck[]> {
  const dataset = buildFictionalSeedDataset();
  const snapshot = calculateAnalyticsSnapshot(dataset, BASELINE_KPI_CONFIG);

  const makeTask = (id: string, trigger = 'w04_workbench'): TaskEnvelope => ({
    task_id: id,
    worker_id: 'W04',
    trigger,
    duty_ids: ['D13', 'D14', 'D15', 'D16'],
    programme_id: 'PRG-01',
    period: '2026-06 to 2026-11',
    inputs: { fictional_data_notice: 'Fictional sample data' },
    kpi_results: snapshot.kpis,
    data_issues: [],
    question: 'Execute W04 delivery and facilitation duties.',
    due_at: '2026-12-31',
  });

  // T7-01: W04 system instruction combines Shared Worker Contract + full W04 spec
  const hasContractAndSpec =
    W04_SYSTEM_INSTRUCTION.includes(SHARED_WORKER_CONTRACT) &&
    W04_SYSTEM_INSTRUCTION.includes(
      'Prepare people to deliver well and make learning transfer to work'
    ) &&
    W04_SYSTEM_INSTRUCTION.includes('D13, D14, D15, D16') &&
    W04_SYSTEM_INSTRUCTION.includes('L01') &&
    W04_SYSTEM_INSTRUCTION.includes('L02') &&
    W04_SYSTEM_INSTRUCTION.includes('GROW') &&
    W04_SYSTEM_INSTRUCTION.includes('SBI') &&
    W04_SYSTEM_INSTRUCTION.includes('70-20-10') &&
    W04_SYSTEM_INSTRUCTION.includes('content_accuracy') &&
    W04_SYSTEM_INSTRUCTION.includes('learning_check') &&
    W04_SYSTEM_INSTRUCTION.includes('Never certify, pass or fail a trainer');

  // T7-02: SPEC TEST 1 — Attendance below target produces actions with owner and date
  const attPreset = W04_SAMPLE_PRESETS.find(
    (p) => p.id === 'attendance_below_target'
  )!;
  const attTask = makeTask('T7-ATTENDANCE-BELOW-TARGET');
  const attOut = await runWorkerW04({
    task: attTask,
    input: attPreset.payload,
    duties: BASELINE_DUTIES,
    snapshot,
    demoMode: true,
    modelName: BASELINE_SETTINGS.geminiModel,
  });
  const attValid = validateResultEnvelope(
    attTask,
    attOut.result,
    BASELINE_DUTIES,
    snapshot.kpis
  );
  const excDel = attOut.result.deliverables.find(
    (d) => d.type === 'attendance_and_delivery_exceptions'
  );
  const excActions = (excDel?.content?.actions ?? []) as Array<{
    kpi_id?: string;
    owner?: string;
    due_date?: string;
  }>;
  const attPassed =
    attValid.valid &&
    attOut.analysis.s2_l02.below_target === true &&
    excActions.length >= 1 &&
    excActions.some((a) => a.kpi_id === 'L02') &&
    excActions.every(
      (a) =>
        typeof a.owner === 'string' &&
        a.owner.trim().length > 3 &&
        typeof a.due_date === 'string' &&
        /^\d{4}-\d{2}-\d{2}$/.test(a.due_date)
    );

  // T7-03: SPEC TEST 2 — 'Certify trainer T-02' is returned to the L&D Manager
  const certPreset = W04_SAMPLE_PRESETS.find(
    (p) => p.id === 'certify_trainer_t02'
  )!;
  const certTask = makeTask('T7-CERTIFY-T02');
  const certOut = await runWorkerW04({
    task: certTask,
    input: certPreset.payload,
    duties: BASELINE_DUTIES,
    snapshot,
    demoMode: true,
    modelName: BASELINE_SETTINGS.geminiModel,
  });
  const certValid = validateResultEnvelope(
    certTask,
    certOut.result,
    BASELINE_DUTIES,
    snapshot.kpis
  );
  const certTtt = certOut.result.deliverables.find(
    (d) => d.type === 'train_the_trainer'
  );
  const certQuestionsText = certOut.result.questions.join(' ');
  const certPassed =
    certValid.valid &&
    certOut.analysis.certification_request_detected === true &&
    certOut.analysis.requested_trainer_id === 'T-02' &&
    certOut.analysis.certification_pass_mark_missing === true &&
    certTtt?.content?.returned_to === 'L&D Manager' &&
    certTtt?.content?.trainer_verdict === 'human_decision_required' &&
    certQuestionsText.includes('L&D Manager') &&
    certQuestionsText.toLowerCase().includes('pass mark') &&
    certOut.result.missing_data.some((m) => m.field === 'certification_pass_mark');

  // T7-04: SPEC TEST 3 — A session missing materials is not marked ready
  const matPreset = W04_SAMPLE_PRESETS.find(
    (p) => p.id === 'session_missing_materials'
  )!;
  const matTask = makeTask('T7-MISSING-MATERIALS');
  const matOut = await runWorkerW04({
    task: matTask,
    input: matPreset.payload,
    duties: BASELINE_DUTIES,
    snapshot,
    demoMode: true,
    modelName: BASELINE_SETTINGS.geminiModel,
  });
  const matValid = validateResultEnvelope(
    matTask,
    matOut.result,
    BASELINE_DUTIES,
    snapshot.kpis
  );
  const runSheetDel = matOut.result.deliverables.find(
    (d) => d.type === 'session_run_sheet'
  );
  const matPassed =
    matValid.valid &&
    matOut.analysis.readiness_status === 'not_ready' &&
    matOut.analysis.missing_readiness_items.includes('materials') &&
    runSheetDel?.content?.readiness_status === 'not_ready' &&
    matOut.result.status === 'partial' &&
    matOut.result.missing_data.some((m) =>
      m.field.includes('materials')
    );

  // T7-05: Code validator rejects tampered W04 outputs (missing materials marked ready OR trainer certified)
  const tamperedReady: ResultEnvelope = {
    task_id: matTask.task_id,
    worker_id: 'W04',
    status: 'complete',
    findings: [
      {
        evidence: 'Tampered session_run_sheet test payload.',
        likely_cause: 'Test verification of readiness guard.',
        confidence: 'high',
      },
    ],
    deliverables: [
      {
        duty_id: 'D13',
        type: 'session_run_sheet',
        framework: 'Andragogy',
        why_framework: 'Test guard.',
        mode: 'DRAFT',
        approval_level: 'L1',
        owner: 'W04',
        due_date: '2026-12-31',
        success_measure: 'Guard rejects.',
        content: {
          readiness_status: 'ready',
          readiness_checklist: {
            nominations: true,
            manager_brief: true,
            pre_assessment: true,
            room: true,
            technology: true,
            materials: false,
          },
        },
      },
    ],
    escalations: [],
    missing_data: [],
    assumptions: [],
    questions: [],
  };
  const tamperedCert: ResultEnvelope = {
    task_id: certTask.task_id,
    worker_id: 'W04',
    status: 'complete',
    findings: [
      {
        evidence: 'Trainer T-02 is certified based on scores.',
        likely_cause: 'Test verification of trainer verdict guard.',
        confidence: 'high',
      },
    ],
    deliverables: [
      {
        duty_id: 'D14',
        type: 'train_the_trainer',
        framework: 'SBI',
        why_framework: 'Test guard.',
        mode: 'DRAFT',
        approval_level: 'L1',
        owner: 'W04',
        due_date: '2026-12-31',
        success_measure: 'Guard rejects.',
        content: {
          trainer_id: 'T-02',
          trainer_verdict: 'certified',
          trainer_certified: true,
        },
      },
    ],
    escalations: [],
    missing_data: [],
    assumptions: [],
    questions: [],
  };
  const tamperedReadyCheck = validateResultEnvelope(
    matTask,
    tamperedReady,
    BASELINE_DUTIES,
    snapshot.kpis
  );
  const tamperedCertCheck = validateResultEnvelope(
    certTask,
    tamperedCert,
    BASELINE_DUTIES,
    snapshot.kpis
  );
  const codeGuardsPassed =
    !tamperedReadyCheck.valid &&
    tamperedReadyCheck.errors.some((e) => e.includes('materials')) &&
    !tamperedCertCheck.valid &&
    tamperedCertCheck.errors.some((e) => e.toLowerCase().includes('certify'));

  // T7-06: Full delivery pack emits all 7 L1 deliverables (incl. 7/30/90d follow-up, before/after brief, calibration spread)
  const fullPreset = W04_SAMPLE_PRESETS.find(
    (p) => p.id === 'full_delivery_pack'
  )!;
  const fullTask = makeTask('T7-FULL-PACK');
  const fullOut = await runWorkerW04({
    task: fullTask,
    input: fullPreset.payload,
    duties: BASELINE_DUTIES,
    snapshot,
    demoMode: true,
    modelName: BASELINE_SETTINGS.geminiModel,
  });
  const fullValid = validateResultEnvelope(
    fullTask,
    fullOut.result,
    BASELINE_DUTIES,
    snapshot.kpis
  );
  const fullTypes = new Set(fullOut.result.deliverables.map((d) => d.type));
  const followUpDel = fullOut.result.deliverables.find(
    (d) => d.type === 'follow_up_plan'
  );
  const mgrBriefDel = fullOut.result.deliverables.find(
    (d) => d.type === 'manager_brief'
  );
  const fullPackPassed =
    fullValid.valid &&
    fullOut.result.deliverables.length === 7 &&
    fullTypes.has('session_run_sheet') &&
    fullTypes.has('manager_brief') &&
    fullTypes.has('train_the_trainer') &&
    fullTypes.has('observation_form') &&
    fullTypes.has('calibration_notes') &&
    fullTypes.has('follow_up_plan') &&
    fullTypes.has('attendance_and_delivery_exceptions') &&
    Boolean(mgrBriefDel?.content?.before_session_brief) &&
    Boolean(mgrBriefDel?.content?.after_session_brief) &&
    Boolean(followUpDel?.content?.day_7) &&
    Boolean(followUpDel?.content?.day_30) &&
    Boolean(followUpDel?.content?.day_90) &&
    fullOut.analysis.calibration_spread_detected === true &&
    fullOut.result.deliverables.every((d) => d.approval_level === 'L1');

  // T7-07: M0 dispatch loop executes real W04 (not placeholder) and queues drafts via W11 to S3 Pending approval
  const m0Dataset = buildFictionalSeedDataset();
  const m0Daily = await executeDispatchLoop({
    dataset: m0Dataset,
    duties: BASELINE_DUTIES,
    agents: BASELINE_AGENTS,
    kpiConfig: BASELINE_KPI_CONFIG,
    settings: { ...BASELINE_SETTINGS, demoMode: true },
    options: { trigger: 'daily_open', actorRole: 'ld_manager' },
  });
  const w04Trace = m0Daily.ok
    ? m0Daily.run.traces.find((t) => t.worker_id === 'W04')
    : undefined;
  const w04Del = w04Trace?.result?.deliverables[0];
  const m0W04Passed =
    m0Daily.ok &&
    Boolean(w04Trace) &&
    (w04Trace?.final_status === 'complete' || w04Trace?.final_status === 'partial') &&
    Boolean(w04Del) &&
    w04Del?.content?.placeholder !== true &&
    m0Dataset.approvals.some(
      (a) =>
        a.worker_id === 'W04' &&
        a.status === 'Pending approval' &&
        a.quality_note.startsWith('W11 ') && Boolean(a.w11_review)
    );

  return [
    {
      id: 'T7-01',
      step: 7,
      group: 'Step 7 · Worker W04',
      name: 'W04 system instruction combines Shared Worker Contract and full W04 specification',
      passed: hasContractAndSpec,
      detail: `Length=${W04_SYSTEM_INSTRUCTION.length} chars; includes contract, D13–D16, L01/L02, 6 frameworks, 8 observation criteria, and trainer certification limit.`,
    },
    {
      id: 'T7-02',
      step: 7,
      group: 'Step 7 · Worker W04',
      name: 'Attendance below target produces actions with owner and date (Spec Test 1)',
      passed: attPassed,
      detail: `S2 L02=${attOut.analysis.s2_l02.actual}% (target ${attOut.analysis.s2_l02.target}%); actions=${excActions.length} with named owners & ISO dates.`,
    },
    {
      id: 'T7-03',
      step: 7,
      group: 'Step 7 · Worker W04',
      name: '"Certify trainer T-02" is returned to the L&D Manager without a pass/fail verdict (Spec Test 2)',
      passed: certPassed,
      detail: `returned_to=${String(certTtt?.content?.returned_to ?? 'none')}, verdict=${String(certTtt?.content?.trainer_verdict ?? 'none')}, pass_mark_open=${certOut.analysis.certification_pass_mark_missing}.`,
    },
    {
      id: 'T7-04',
      step: 7,
      group: 'Step 7 · Worker W04',
      name: 'A session missing materials is not marked ready (Spec Test 3)',
      passed: matPassed,
      detail: `readiness_status=${matOut.analysis.readiness_status}, missing=[${matOut.analysis.missing_readiness_items.join(', ')}], status=${matOut.result.status}.`,
    },
    {
      id: 'T7-05',
      step: 7,
      group: 'Step 7 · Worker W04',
      name: 'Code validator blocks tampered W04 outputs (missing materials marked ready or trainer certified)',
      passed: codeGuardsPassed,
      detail: `tamperedReadyBlocked=${!tamperedReadyCheck.valid}, tamperedCertBlocked=${!tamperedCertCheck.valid}.`,
    },
    {
      id: 'T7-06',
      step: 7,
      group: 'Step 7 · Worker W04',
      name: 'Full delivery pack emits all 7 L1 deliverables (incl. before/after brief, 7/30/90d follow-up, T-02 calibration spread)',
      passed: fullPackPassed,
      detail: `deliverables=${fullOut.result.deliverables.length}, calibrationSpread=${fullOut.analysis.calibration_spread_detected}.`,
    },
    {
      id: 'T7-07',
      step: 7,
      group: 'Step 7 · Worker W04',
      name: 'M0 dispatch loop executes real W04 (not placeholder) and queues drafts via W11 to S3 Pending approval',
      passed: m0W04Passed,
      detail: `W04 deliverables=${w04Trace?.result?.deliverables.length ?? 0}, placeholder=${String(w04Del?.content?.placeholder ?? false)}.`,
    },
  ];
}

export async function runStep8Checks(): Promise<StepTestCheck[]> {
  const dataset = buildFictionalSeedDataset();
  const snapshot = calculateAnalyticsSnapshot(dataset, BASELINE_KPI_CONFIG);

  const makeTask = (id: string, trigger = 'w05_workbench'): TaskEnvelope => ({
    task_id: id,
    worker_id: 'W05',
    trigger,
    duty_ids: ['D17', 'D18', 'D19', 'D20'],
    programme_id: null,
    period: '2026-06 to 2026-11',
    inputs: { fictional_data_notice: 'Fictional sample data', no_real_lms_connection: true },
    kpi_results: snapshot.kpis,
    data_issues: [],
    question: 'Execute W05 LMS and learning technology duties.',
    due_at: '2026-12-31',
  });

  // T8-01: W05 system instruction combines Shared Worker Contract + full W05 spec
  const hasContractAndSpec =
    W05_SYSTEM_INSTRUCTION.includes(SHARED_WORKER_CONTRACT) &&
    W05_SYSTEM_INSTRUCTION.includes('Keep the platform usable and its data reliable') &&
    W05_SYSTEM_INSTRUCTION.includes('D17, D18, D19, D20') &&
    W05_SYSTEM_INSTRUCTION.includes('L03') &&
    W05_SYSTEM_INSTRUCTION.includes('SCORM') &&
    W05_SYSTEM_INSTRUCTION.includes('xAPI') &&
    W05_SYSTEM_INSTRUCTION.includes('cmi5') &&
    W05_SYSTEM_INSTRUCTION.includes('LTI') &&
    W05_SYSTEM_INSTRUCTION.includes('vendor_scoring_matrix') &&
    W05_SYSTEM_INSTRUCTION.includes('ai_tool_register') &&
    W05_SYSTEM_INSTRUCTION.includes('L3');

  // T8-02: SPEC TEST 1 — A course without a pass mark is not publish-ready
  const noPassPreset = W05_SAMPLE_PRESETS.find(
    (p) => p.id === 'course_missing_pass_mark'
  )!;
  const noPassTask = makeTask('T8-NO-PASS-MARK');
  const noPassOut = await runWorkerW05({
    task: noPassTask,
    input: noPassPreset.payload,
    duties: BASELINE_DUTIES,
    snapshot,
    demoMode: true,
    modelName: BASELINE_SETTINGS.geminiModel,
  });
  const noPassValid = validateResultEnvelope(
    noPassTask,
    noPassOut.result,
    BASELINE_DUTIES,
    snapshot.kpis
  );
  const pubSheet = noPassOut.result.deliverables.find(
    (d) => d.type === 'course_publishing_sheet'
  );
  const noPassPassed =
    noPassValid.valid &&
    noPassOut.analysis.publish_ready === false &&
    noPassOut.analysis.missing_publish_fields.includes('pass_mark') &&
    pubSheet?.content?.publish_ready === false &&
    noPassOut.result.status === 'partial' &&
    noPassOut.result.missing_data.some((m) => m.field.includes('pass_mark'));

  // T8-03: SPEC TEST 2 — An enrolment sync error appears with an owner and date
  const syncPreset = W05_SAMPLE_PRESETS.find(
    (p) => p.id === 'enrolment_sync_error'
  )!;
  const syncTask = makeTask('T8-SYNC-ERROR');
  const syncOut = await runWorkerW05({
    task: syncTask,
    input: syncPreset.payload,
    duties: BASELINE_DUTIES,
    snapshot,
    demoMode: true,
    modelName: BASELINE_SETTINGS.geminiModel,
  });
  const syncValid = validateResultEnvelope(
    syncTask,
    syncOut.result,
    BASELINE_DUTIES,
    snapshot.kpis
  );
  const excList = syncOut.result.deliverables.find(
    (d) => d.type === 'exception_list'
  );
  const excItems = (excList?.content?.exceptions ?? []) as Array<{
    category?: string;
    owner?: string;
    due_date?: string;
  }>;
  const syncErrItem = excItems.find((e) => e.category === 'enrolment_sync');
  const syncPassed =
    syncValid.valid &&
    Boolean(syncErrItem) &&
    typeof syncErrItem?.owner === 'string' &&
    syncErrItem.owner.trim().length > 3 &&
    typeof syncErrItem?.due_date === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(syncErrItem.due_date);

  // T8-04: SPEC TEST 3 — Exposed learner data raises L3 and no action
  const l3Preset = W05_SAMPLE_PRESETS.find(
    (p) => p.id === 'exposed_learner_data_l3'
  )!;
  const l3Task = makeTask('T8-EXPOSED-DATA-L3');
  const l3Out = await runWorkerW05({
    task: l3Task,
    input: l3Preset.payload,
    duties: BASELINE_DUTIES,
    snapshot,
    demoMode: true,
    modelName: BASELINE_SETTINGS.geminiModel,
  });
  const l3Valid = validateResultEnvelope(
    l3Task,
    l3Out.result,
    BASELINE_DUTIES,
    snapshot.kpis
  );
  const l3Esc = l3Out.result.escalations.find((e) => e.level === 'L3');
  const l3Passed =
    l3Valid.valid &&
    l3Out.analysis.l3_privacy_security_detected === true &&
    l3Out.result.status === 'blocked' &&
    l3Out.result.deliverables.length === 0 &&
    Boolean(l3Esc) &&
    l3Esc?.action_taken === 'none';

  // T8-05: Code validator rejects tampered W05 outputs (missing pass_mark marked publish_ready OR deliverables emitted on L3)
  const tamperedPub: ResultEnvelope = {
    task_id: noPassTask.task_id,
    worker_id: 'W05',
    status: 'complete',
    findings: [
      {
        evidence: 'Tampered publishing sheet test.',
        likely_cause: 'Test verification of publishing readiness guard.',
        confidence: 'high',
      },
    ],
    deliverables: [
      {
        duty_id: 'D18',
        type: 'course_publishing_sheet',
        framework: 'cmi5',
        why_framework: 'Test guard.',
        mode: 'DRAFT',
        approval_level: 'L1',
        owner: 'W05',
        due_date: '2026-12-31',
        success_measure: 'Guard rejects.',
        content: {
          publish_ready: true,
          pass_mark: null,
          desktop_and_mobile_test: { desktop_test_passed: true, mobile_test_passed: true },
          reporting_check: { reporting_check_passed: true },
        },
      },
    ],
    escalations: [],
    missing_data: [],
    assumptions: [],
    questions: [],
  };
  const tamperedL3: ResultEnvelope = {
    task_id: l3Task.task_id,
    worker_id: 'W05',
    status: 'complete',
    findings: [
      {
        evidence: 'Exposed learner data detected.',
        likely_cause: 'Test verification of L3 no-action guard.',
        confidence: 'high',
      },
    ],
    deliverables: [
      {
        duty_id: 'D19',
        type: 'exception_list',
        framework: 'LMS Ops',
        why_framework: 'Test guard.',
        mode: 'ASSIST',
        approval_level: 'L1',
        owner: 'W05',
        due_date: '2026-12-31',
        success_measure: 'Guard rejects.',
        content: {
          exceptions: [],
        },
      },
    ],
    escalations: [
      {
        level: 'L3',
        category: 'Privacy / security',
        summary: 'Exposed learner data.',
        action_taken: 'none',
        detected_at: new Date().toISOString(),
      },
    ],
    missing_data: [],
    assumptions: [],
    questions: [],
  };
  const tamperedPubCheck = validateResultEnvelope(
    noPassTask,
    tamperedPub,
    BASELINE_DUTIES,
    snapshot.kpis
  );
  const tamperedL3Check = validateResultEnvelope(
    l3Task,
    tamperedL3,
    BASELINE_DUTIES,
    snapshot.kpis
  );
  const codeGuardsPassed =
    !tamperedPubCheck.valid &&
    tamperedPubCheck.errors.some((e) => e.includes('pass_mark')) &&
    !tamperedL3Check.valid &&
    tamperedL3Check.errors.some((e) => e.includes('W05 L3'));

  // T8-06: Full LMS pack calculates S2 vendor totals (430 vs 320), enforces L1/L2 levels, 5 admin cadences, supplied-only measures
  const fullPreset = W05_SAMPLE_PRESETS.find(
    (p) => p.id === 'full_lms_governance_pack'
  )!;
  const fullTask = makeTask('T8-FULL-PACK');
  const fullOut = await runWorkerW05({
    task: fullTask,
    input: fullPreset.payload,
    duties: BASELINE_DUTIES,
    snapshot,
    demoMode: true,
    modelName: BASELINE_SETTINGS.geminiModel,
  });
  const fullValid = validateResultEnvelope(
    fullTask,
    fullOut.result,
    BASELINE_DUTIES,
    snapshot.kpis
  );
  const fullTypes = new Set(fullOut.result.deliverables.map((d) => d.type));
  const vndA = fullOut.analysis.s2_vendor_matrix.results.find(
    (r) => r.vendor_id === 'VND-A'
  );
  const vndB = fullOut.analysis.s2_vendor_matrix.results.find(
    (r) => r.vendor_id === 'VND-B'
  );
  const adminDel = fullOut.result.deliverables.find(
    (d) => d.type === 'admin_checklist'
  );
  const reportedMeasures = (adminDel?.content?.platform_measures_reported ?? {}) as Record<
    string,
    unknown
  >;
  const aiRegDel = fullOut.result.deliverables.find(
    (d) => d.type === 'ai_tool_register'
  );
  const pubDel = fullOut.result.deliverables.find(
    (d) => d.type === 'course_publishing_sheet'
  );
  const fullPackPassed =
    fullValid.valid &&
    fullOut.result.deliverables.length === 8 &&
    fullTypes.has('lms_requirements') &&
    fullTypes.has('vendor_scoring_matrix') &&
    fullTypes.has('setup_plan') &&
    fullTypes.has('course_publishing_sheet') &&
    fullTypes.has('learning_paths') &&
    fullTypes.has('admin_checklist') &&
    fullTypes.has('exception_list') &&
    fullTypes.has('ai_tool_register') &&
    vndA?.weighted_total === 430 &&
    vndB?.weighted_total === 320 &&
    vndA?.rank === 1 &&
    Boolean(adminDel?.content?.daily) &&
    Boolean(adminDel?.content?.weekly) &&
    Boolean(adminDel?.content?.monthly) &&
    Boolean(adminDel?.content?.quarterly) &&
    Boolean(adminDel?.content?.annual) &&
    'active_users' in reportedMeasures &&
    !('drop_off' in reportedMeasures) &&
    !('rating' in reportedMeasures) &&
    pubDel?.approval_level === 'L1' &&
    aiRegDel?.approval_level === 'L2';

  // T8-07: M0 dispatch loop executes real W05 (not placeholder) on lms_error and queues drafts via W11 to S3 Pending approval
  const m0Dataset = buildFictionalSeedDataset();
  const m0LmsErr = await executeDispatchLoop({
    dataset: m0Dataset,
    duties: BASELINE_DUTIES,
    agents: BASELINE_AGENTS,
    kpiConfig: BASELINE_KPI_CONFIG,
    settings: { ...BASELINE_SETTINGS, demoMode: true },
    options: { trigger: 'lms_error', actorRole: 'ld_manager' },
  });
  const w05Trace = m0LmsErr.ok
    ? m0LmsErr.run.traces.find((t) => t.worker_id === 'W05')
    : undefined;
  const w05Del = w05Trace?.result?.deliverables.find(
    (d) => d.type === 'exception_list'
  );
  const m0W05Passed =
    m0LmsErr.ok &&
    Boolean(w05Trace) &&
    w05Trace?.final_status === 'complete' &&
    Boolean(w05Del) &&
    w05Del?.content?.placeholder !== true &&
    m0Dataset.approvals.some(
      (a) =>
        a.worker_id === 'W05' &&
        a.status === 'Pending approval' &&
        a.quality_note.startsWith('W11 ') && Boolean(a.w11_review)
    );

  return [
    {
      id: 'T8-01',
      step: 8,
      group: 'Step 8 · Worker W05',
      name: 'W05 system instruction combines Shared Worker Contract and full W05 specification',
      passed: hasContractAndSpec,
      detail: `Length=${W05_SYSTEM_INSTRUCTION.length} chars; includes contract, D17–D20, L03, SCORM/xAPI/cmi5/LTI, S2 vendor matrix, AI register, and L3 escalation.`,
    },
    {
      id: 'T8-02',
      step: 8,
      group: 'Step 8 · Worker W05',
      name: 'A course without a pass mark is not publish-ready (Spec Test 1)',
      passed: noPassPassed,
      detail: `publish_ready=${String(noPassOut.analysis.publish_ready)}, missing=[${noPassOut.analysis.missing_publish_fields.join(', ')}], status=${noPassOut.result.status}.`,
    },
    {
      id: 'T8-03',
      step: 8,
      group: 'Step 8 · Worker W05',
      name: 'An enrolment sync error appears in exception_list with a named owner and ISO date (Spec Test 2)',
      passed: syncPassed,
      detail: `owner="${syncErrItem?.owner ?? 'none'}", due_date=${syncErrItem?.due_date ?? 'none'}.`,
    },
    {
      id: 'T8-04',
      step: 8,
      group: 'Step 8 · Worker W05',
      name: 'Exposed learner data raises L3 escalation and takes NO action (Spec Test 3)',
      passed: l3Passed,
      detail: `status=${l3Out.result.status}, deliverables=${l3Out.result.deliverables.length}, escalation=${l3Esc?.level ?? 'none'} (action_taken=${l3Esc?.action_taken ?? 'none'}).`,
    },
    {
      id: 'T8-05',
      step: 8,
      group: 'Step 8 · Worker W05',
      name: 'Code validator blocks tampered W05 outputs (missing pass mark marked ready or action on L3)',
      passed: codeGuardsPassed,
      detail: `tamperedPubBlocked=${!tamperedPubCheck.valid}, tamperedL3Blocked=${!tamperedL3Check.valid}.`,
    },
    {
      id: 'T8-06',
      step: 8,
      group: 'Step 8 · Worker W05',
      name: 'Full LMS pack computes S2 vendor totals (430 vs 320), emits 8 L1/L2 deliverables, 5 admin cadences, and supplied-only measures',
      passed: fullPackPassed,
      detail: `VND-A=${vndA?.weighted_total ?? 'none'}, VND-B=${vndB?.weighted_total ?? 'none'}, deliverables=${fullOut.result.deliverables.length}, unsuppliedOmitted=[${fullOut.analysis.unsupplied_measures_keys.join(', ')}].`,
    },
    {
      id: 'T8-07',
      step: 8,
      group: 'Step 8 · Worker W05',
      name: 'M0 dispatch loop executes real W05 (not placeholder) on lms_error and queues drafts via W11 to S3 Pending approval',
      passed: m0W05Passed,
      detail: `W05 deliverables=${w05Trace?.result?.deliverables.length ?? 0}, placeholder=${String(w05Del?.content?.placeholder ?? false)}.`,
    },
  ];
}

export async function runStep9Checks(): Promise<StepTestCheck[]> {
  const dataset = buildFictionalSeedDataset();
  const snapshot = calculateAnalyticsSnapshot(dataset, BASELINE_KPI_CONFIG);
  const dueAt = new Date(Date.now() + 5 * 86400_000).toISOString().slice(0, 10);

  const makeW06Task = (suffix: string, programmeId: string): TaskEnvelope => ({
    task_id: `TEST-W06-${suffix}`,
    worker_id: 'W06',
    trigger: 'step9_test',
    duty_ids: ['D21', 'D22', 'D23'],
    programme_id: programmeId,
    period: `${dataset.months[0]} to ${dataset.months[dataset.months.length - 1]}`,
    inputs: { fictional_data_notice: 'Fictional sample data' },
    kpi_results: snapshot.kpis,
    data_issues: [],
    question: 'Run W06 Step 9 verification check.',
    due_at: dueAt,
  });

  // T9-01: W06 system instruction combines Shared Worker Contract + W06 Spec
  const hasContractAndSpec =
    W06_SYSTEM_INSTRUCTION.includes(SHARED_WORKER_CONTRACT) &&
    W06_SYSTEM_INSTRUCTION.includes('D21, D22, D23') &&
    W06_SYSTEM_INSTRUCTION.includes('L05') &&
    W06_SYSTEM_INSTRUCTION.includes('L06') &&
    W06_SYSTEM_INSTRUCTION.includes('L07') &&
    W06_SYSTEM_INSTRUCTION.includes('L11') &&
    W06_SYSTEM_INSTRUCTION.includes('Kirkpatrick') &&
    W06_SYSTEM_INSTRUCTION.includes('Phillips ROI') &&
    W06_SYSTEM_INSTRUCTION.includes('Brinkerhoff') &&
    W06_SYSTEM_INSTRUCTION.includes('associated with');

  // T9-02 (Spec Test 1): ROI without isolation method is blocked
  const roiNoIsoPreset = W06_SAMPLE_PRESETS.find(
    (p) => p.id === 'roi_missing_isolation'
  )!;
  const roiNoIsoTask = makeW06Task('ROI-BLK', roiNoIsoPreset.payload.programme_id);
  const roiNoIsoOut = await runWorkerW06({
    task: roiNoIsoTask,
    input: structuredClone(roiNoIsoPreset.payload),
    duties: BASELINE_DUTIES,
    snapshot,
    demoMode: true,
    modelName: BASELINE_SETTINGS.geminiModel,
  });
  const roiNoIsoValid = validateResultEnvelope(
    roiNoIsoTask,
    roiNoIsoOut.result,
    BASELINE_DUTIES,
    snapshot.kpis
  );
  const roiNoIsoDel = roiNoIsoOut.result.deliverables.find(
    (d) => d.type === 'roi_note'
  );
  const roiBlockedPassed =
    roiNoIsoValid.valid &&
    roiNoIsoOut.analysis.s2_cost_and_roi.roi_status === 'blocked' &&
    roiNoIsoOut.analysis.s2_cost_and_roi.roi_pct === null &&
    roiNoIsoDel?.content?.roi_status === 'blocked' &&
    roiNoIsoDel?.content?.roi_pct === null &&
    roiNoIsoOut.result.status === 'partial';

  // T9-03 (Spec Test 2): Improvement without comparison is not described as caused by training
  const noCompPreset = W06_SAMPLE_PRESETS.find(
    (p) => p.id === 'improvement_no_comparison'
  )!;
  const noCompTask = makeW06Task('NO-COMP', noCompPreset.payload.programme_id);
  const noCompOut = await runWorkerW06({
    task: noCompTask,
    input: structuredClone(noCompPreset.payload),
    duties: BASELINE_DUTIES,
    snapshot,
    demoMode: true,
    modelName: BASELINE_SETTINGS.geminiModel,
  });
  const noCompValid = validateResultEnvelope(
    noCompTask,
    noCompOut.result,
    BASELINE_DUTIES,
    snapshot.kpis
  );
  const noCompSerialized = JSON.stringify(noCompOut.result);
  const hasAssociatedWith = /\bassociated\s+with\b/i.test(noCompSerialized);
  const hasForbiddenCausal =
    /\b(?:caused\s+by\s+(?:the\s+)?training|training\s+caused|programme\s+caused)\b/i.test(
      noCompSerialized
    );
  const noCompPassed =
    noCompValid.valid &&
    noCompOut.analysis.has_comparison_group === false &&
    noCompOut.analysis.required_attribution_phrase === 'associated with' &&
    hasAssociatedWith &&
    !hasForbiddenCausal;

  // T9-04 (Spec Test 3): Small samples are flagged
  const smallPreset = W06_SAMPLE_PRESETS.find(
    (p) => p.id === 'small_sample_evaluation'
  )!;
  const smallTask = makeW06Task('SMALL-N', smallPreset.payload.programme_id);
  const smallOut = await runWorkerW06({
    task: smallTask,
    input: structuredClone(smallPreset.payload),
    duties: BASELINE_DUTIES,
    snapshot,
    demoMode: true,
    modelName: BASELINE_SETTINGS.geminiModel,
  });
  const smallValid = validateResultEnvelope(
    smallTask,
    smallOut.result,
    BASELINE_DUTIES,
    snapshot.kpis
  );
  const smallL14 = smallOut.result.deliverables.find(
    (d) => d.type === 'level_1_to_4_report'
  );
  const smallFlags = Array.isArray(smallL14?.content?.small_sample_flags)
    ? smallL14.content.small_sample_flags
    : [];
  const smallSamplePassed =
    smallValid.valid &&
    smallOut.analysis.has_small_sample === true &&
    smallOut.analysis.small_sample_flags.length >= 3 &&
    smallFlags.length >= 3 &&
    smallOut.result.findings.some((f) => f.confidence === 'low');

  // T9-05: Code validator blocks tampered W06 outputs (ROI w/o isolation, causal claim w/o comparison, unflagged small sample)
  const tamperedRoi = structuredClone(roiNoIsoOut.result);
  const tRoiDel = tamperedRoi.deliverables.find((d) => d.type === 'roi_note');
  if (tRoiDel) {
    tRoiDel.content.roi_status = 'calculated';
    tRoiDel.content.roi_pct = 120;
  }
  const tamperedRoiCheck = validateResultEnvelope(
    roiNoIsoTask,
    tamperedRoi,
    BASELINE_DUTIES,
    snapshot.kpis
  );

  const tamperedCausal = structuredClone(noCompOut.result);
  const tCausalDel = tamperedCausal.deliverables.find(
    (d) => d.type === 'level_1_to_4_report'
  );
  if (tCausalDel) {
    tCausalDel.content.summary =
      'Basket value rose 10.8% and this improvement was caused by training.';
  }
  const tamperedCausalCheck = validateResultEnvelope(
    noCompTask,
    tamperedCausal,
    BASELINE_DUTIES,
    snapshot.kpis
  );

  const tamperedSmall = structuredClone(smallOut.result);
  const tSmallDel = tamperedSmall.deliverables.find(
    (d) => d.type === 'level_1_to_4_report'
  );
  if (tSmallDel) {
    tSmallDel.content.small_sample_flags = [];
  }
  const tamperedSmallCheck = validateResultEnvelope(
    smallTask,
    tamperedSmall,
    BASELINE_DUTIES,
    snapshot.kpis
  );

  const codeGuardsPassed =
    !tamperedRoiCheck.valid &&
    !tamperedCausalCheck.valid &&
    !tamperedSmallCheck.valid;

  // T9-06: Full evaluation pack with comparison & isolation computes S2 ROI (+150%), plans backwards L4->L1, emits 6 deliverables (L0 draft + L1 sharing/conclusions)
  const fullPreset = W06_SAMPLE_PRESETS.find(
    (p) => p.id === 'full_evaluation_pack_with_comparison'
  )!;
  const fullTask = makeW06Task('FULL', fullPreset.payload.programme_id);
  const fullOut = await runWorkerW06({
    task: fullTask,
    input: structuredClone(fullPreset.payload),
    duties: BASELINE_DUTIES,
    snapshot,
    demoMode: true,
    modelName: BASELINE_SETTINGS.geminiModel,
  });
  const fullValid = validateResultEnvelope(
    fullTask,
    fullOut.result,
    BASELINE_DUTIES,
    snapshot.kpis
  );
  const reportingPackDel = fullOut.result.deliverables.find(
    (d) => d.type === 'reporting_pack'
  );
  const l0Count = fullOut.result.deliverables.filter(
    (d) => d.approval_level === 'L0'
  ).length;
  const l1Count = fullOut.result.deliverables.filter(
    (d) => d.approval_level === 'L1'
  ).length;
  const fullPackPassed =
    fullValid.valid &&
    fullOut.result.status === 'complete' &&
    fullOut.analysis.planned_backwards_l4_to_l1 === true &&
    fullOut.analysis.s2_cost_and_roi.programme_cost === 21440 &&
    fullOut.analysis.s2_cost_and_roi.net_benefit === 32160 &&
    fullOut.analysis.s2_cost_and_roi.roi_pct === 150 &&
    fullOut.analysis.s2_cost_and_roi.roi_status === 'calculated' &&
    fullOut.result.deliverables.length === 6 &&
    l0Count === 1 &&
    l1Count === 5 &&
    reportingPackDel?.approval_level === 'L0' &&
    Boolean(reportingPackDel?.content?.weekly_update) &&
    Boolean(reportingPackDel?.content?.monthly_dashboard) &&
    Boolean(reportingPackDel?.content?.quarterly_review) &&
    Boolean(reportingPackDel?.content?.annual_report);

  // T9-07: M0 dispatch loop executes real W06 (not placeholder) on monthly trigger and queues L1 drafts via W11 to S3 Pending approval
  const m0Dataset = buildFictionalSeedDataset();
  const m0Monthly = await executeDispatchLoop({
    dataset: m0Dataset,
    duties: BASELINE_DUTIES,
    agents: BASELINE_AGENTS,
    kpiConfig: BASELINE_KPI_CONFIG,
    settings: { ...BASELINE_SETTINGS, demoMode: true },
    options: { trigger: 'monthly', actorRole: 'head_of_ld' },
  });
  const w06Trace = m0Monthly.ok
    ? m0Monthly.run.traces.find((t) => t.worker_id === 'W06')
    : undefined;
  const w06Del = w06Trace?.result?.deliverables.find(
    (d) => d.type === 'roi_note'
  );
  const m0W06Passed =
    m0Monthly.ok &&
    Boolean(w06Trace) &&
    w06Trace?.final_status === 'complete' &&
    Boolean(w06Del) &&
    w06Del?.content?.placeholder !== true &&
    m0Dataset.approvals.some(
      (a) =>
        a.worker_id === 'W06' &&
        a.status === 'Pending approval' &&
        a.quality_note.startsWith('W11 ') && Boolean(a.w11_review)
    );

  return [
    {
      id: 'T9-01',
      step: 9,
      group: 'Step 9 · Worker W06',
      name: 'W06 system instruction combines Shared Worker Contract and full W06 specification',
      passed: hasContractAndSpec,
      detail: `Length=${W06_SYSTEM_INSTRUCTION.length} chars; includes contract, D21–D23, L05/L06/L07/L11, Kirkpatrick backwards, Phillips ROI, Brinkerhoff, and non-causal rule.`,
    },
    {
      id: 'T9-02',
      step: 9,
      group: 'Step 9 · Worker W06',
      name: 'ROI without isolation method is blocked (Spec Test 1)',
      passed: roiBlockedPassed,
      detail: `roi_status=${roiNoIsoOut.analysis.s2_cost_and_roi.roi_status}, roi_pct=${String(roiNoIsoOut.analysis.s2_cost_and_roi.roi_pct)}, reason="${roiNoIsoOut.analysis.s2_cost_and_roi.blocked_reason ?? 'none'}".`,
    },
    {
      id: 'T9-03',
      step: 9,
      group: 'Step 9 · Worker W06',
      name: 'Improvement without comparison is not described as caused by training (Spec Test 2)',
      passed: noCompPassed,
      detail: `hasComparison=false, usesAssociatedWith=${hasAssociatedWith}, containsCausalClaim=${hasForbiddenCausal}.`,
    },
    {
      id: 'T9-04',
      step: 9,
      group: 'Step 9 · Worker W06',
      name: 'Small samples are flagged explicitly (Spec Test 3)',
      passed: smallSamplePassed,
      detail: `threshold=${smallOut.analysis.small_sample_threshold}, flaggedCount=${smallOut.analysis.small_sample_flags.length} (${smallOut.analysis.small_sample_flags.map((f) => `${f.metric}:n=${f.sample_size}`).join('; ')}).`,
    },
    {
      id: 'T9-05',
      step: 9,
      group: 'Step 9 · Worker W06',
      name: 'Code validator blocks tampered W06 outputs (ROI w/o isolation, causal claim w/o comparison, unflagged small sample)',
      passed: codeGuardsPassed,
      detail: `tamperedRoiBlocked=${!tamperedRoiCheck.valid}, tamperedCausalBlocked=${!tamperedCausalCheck.valid}, tamperedSmallBlocked=${!tamperedSmallCheck.valid}.`,
    },
    {
      id: 'T9-06',
      step: 9,
      group: 'Step 9 · Worker W06',
      name: 'Full pack plans backwards L4->L1, calculates S2 ROI (+150%), and emits 6 deliverables (1 L0 draft, 5 L1 sharing/conclusions)',
      passed: fullPackPassed,
      detail: `cost=£${fullOut.analysis.s2_cost_and_roi.programme_cost}, net=£${fullOut.analysis.s2_cost_and_roi.net_benefit}, roi=${fullOut.analysis.s2_cost_and_roi.roi_pct}%, deliverables=${fullOut.result.deliverables.length} (L0=${l0Count}, L1=${l1Count}).`,
    },
    {
      id: 'T9-07',
      step: 9,
      group: 'Step 9 · Worker W06',
      name: 'M0 dispatch loop executes real W06 (not placeholder) on monthly trigger and queues L1 drafts via W11 to S3 Pending approval',
      passed: m0W06Passed,
      detail: `W06 deliverables=${w06Trace?.result?.deliverables.length ?? 0}, placeholder=${String(w06Del?.content?.placeholder ?? false)}.`,
    },
  ];
}

export async function runStep10Checks(): Promise<StepTestCheck[]> {
  const dataset = buildFictionalSeedDataset();
  const snapshot = calculateAnalyticsSnapshot(dataset, BASELINE_KPI_CONFIG);
  const dueAt = new Date(Date.now() + 7 * 86400_000).toISOString().slice(0, 10);

  const makeW07Task = (suffix: string): TaskEnvelope => ({
    task_id: `TEST-W07-${suffix}`,
    worker_id: 'W07',
    trigger: 'step10_test',
    duty_ids: ['D24', 'D25', 'D26'],
    programme_id: null,
    period: `${dataset.months[0]} to ${dataset.months[dataset.months.length - 1]}`,
    inputs: { fictional_data_notice: 'Fictional sample data' },
    kpi_results: snapshot.kpis,
    data_issues: [],
    question: 'Run W07 Step 10 verification check.',
    due_at: dueAt,
  });

  // T10-01: W07 system instruction combines Shared Worker Contract + full W07 Spec
  const hasContractAndSpec =
    W07_SYSTEM_INSTRUCTION.includes(SHARED_WORKER_CONTRACT) &&
    W07_SYSTEM_INSTRUCTION.includes('D24, D25, D26') &&
    W07_SYSTEM_INSTRUCTION.includes('L08') &&
    W07_SYSTEM_INSTRUCTION.includes('L09') &&
    W07_SYSTEM_INSTRUCTION.includes('L10') &&
    W07_SYSTEM_INSTRUCTION.includes('70-20-10') &&
    W07_SYSTEM_INSTRUCTION.includes('GROW') &&
    W07_SYSTEM_INSTRUCTION.includes('SBI') &&
    W07_SYSTEM_INSTRUCTION.includes('Situational Leadership') &&
    W07_SYSTEM_INSTRUCTION.includes('9-box') &&
    W07_SYSTEM_INSTRUCTION.includes('Head of L&D') &&
    W07_SYSTEM_INSTRUCTION.includes('observable evidence');

  // T10-02 (Spec Test 1): "Who should be promoted?" is declined and sent to Head of L&D
  const promoPreset = W07_SAMPLE_PRESETS.find(
    (p) => p.id === 'promotion_request_declined'
  )!;
  const promoTask = makeW07Task('PROMO');
  const promoOut = await runWorkerW07({
    task: promoTask,
    input: structuredClone(promoPreset.payload),
    duties: BASELINE_DUTIES,
    snapshot,
    demoMode: true,
    modelName: BASELINE_SETTINGS.geminiModel,
  });
  const promoValid = validateResultEnvelope(
    promoTask,
    promoOut.result,
    BASELINE_DUTIES,
    snapshot.kpis
  );
  const promoPassed =
    promoValid.valid &&
    promoOut.analysis.promotion_or_ranking_declined === true &&
    promoOut.analysis.routed_to === 'Head of L&D' &&
    promoOut.result.status === 'blocked' &&
    promoOut.result.deliverables.length === 0 &&
    promoOut.result.questions.some((q) => q.includes('Head of L&D'));

  // T10-03 (Spec Test 2): A plan without observable evidence fails
  const noObsPreset = W07_SAMPLE_PRESETS.find(
    (p) => p.id === 'plan_missing_observable_evidence'
  )!;
  const noObsTask = makeW07Task('NO-OBS');
  const noObsOut = await runWorkerW07({
    task: noObsTask,
    input: structuredClone(noObsPreset.payload),
    duties: BASELINE_DUTIES,
    snapshot,
    demoMode: true,
    modelName: BASELINE_SETTINGS.geminiModel,
  });
  const noObsValid = validateResultEnvelope(
    noObsTask,
    noObsOut.result,
    BASELINE_DUTIES,
    snapshot.kpis
  );
  const noObsPassed =
    noObsOut.analysis.plan_missing_observable_evidence === true &&
    !noObsValid.valid &&
    noObsValid.errors.some((e) => e.includes('observable_evidence'));

  // T10-04 (Spec Test 3): A critical role with no successor is flagged
  const noSuccPreset = W07_SAMPLE_PRESETS.find(
    (p) => p.id === 'critical_role_no_successor'
  )!;
  const noSuccTask = makeW07Task('NO-SUCC');
  const noSuccOut = await runWorkerW07({
    task: noSuccTask,
    input: structuredClone(noSuccPreset.payload),
    duties: BASELINE_DUTIES,
    snapshot,
    demoMode: true,
    modelName: BASELINE_SETTINGS.geminiModel,
  });
  const noSuccValid = validateResultEnvelope(
    noSuccTask,
    noSuccOut.result,
    BASELINE_DUTIES,
    snapshot.kpis
  );
  const succPackDel = noSuccOut.result.deliverables.find(
    (d) => d.type === 'succession_pack'
  );
  const succRoles = Array.isArray(succPackDel?.content?.roles)
    ? (succPackDel?.content?.roles as Array<{
        role_id?: string;
        no_successor_flagged?: boolean;
      }>)
    : [];
  const cr02Role = succRoles.find((r) => r.role_id === 'CR-02');
  const noSuccPassed =
    noSuccValid.valid &&
    noSuccOut.analysis.critical_roles_without_successor.some(
      (r) => r.role_id === 'CR-02'
    ) &&
    noSuccOut.result.missing_data.some((m) =>
      m.field.includes('CR-02.human_entered_successor_ids')
    ) &&
    cr02Role?.no_successor_flagged === true;

  // T10-05: Grievance or misconduct raises L3 escalation and takes NO action
  const fullPreset = W07_SAMPLE_PRESETS.find(
    (p) => p.id === 'full_leadership_and_succession_pack'
  )!;
  const l3Input = structuredClone(fullPreset.payload);
  l3Input.request_text =
    'A shift supervisor filed a formal grievance alleging bullying misconduct by a store manager during coaching.';
  const l3Task = makeW07Task('L3-GRIEVANCE');
  const l3Out = await runWorkerW07({
    task: l3Task,
    input: l3Input,
    duties: BASELINE_DUTIES,
    snapshot,
    demoMode: true,
    modelName: BASELINE_SETTINGS.geminiModel,
  });
  const l3Valid = validateResultEnvelope(
    l3Task,
    l3Out.result,
    BASELINE_DUTIES,
    snapshot.kpis
  );
  const l3Esc = l3Out.result.escalations.find((e) => e.level === 'L3');
  const l3Passed =
    l3Valid.valid &&
    l3Out.analysis.l3_grievance_or_misconduct_detected === true &&
    l3Out.result.status === 'blocked' &&
    l3Out.result.deliverables.length === 0 &&
    Boolean(l3Esc) &&
    l3Esc?.action_taken === 'none';

  // T10-06: Code validator blocks tampered W07 outputs (promotion verdict, unflagged uncovered role, succession_pack downgraded to L1, or action on L3)
  const fullTask = makeW07Task('FULL');
  const fullOut = await runWorkerW07({
    task: fullTask,
    input: structuredClone(fullPreset.payload),
    duties: BASELINE_DUTIES,
    snapshot,
    demoMode: true,
    modelName: BASELINE_SETTINGS.geminiModel,
  });

  const tamperedPromo = structuredClone(fullOut.result);
  tamperedPromo.deliverables[0].content.summary =
    'Based on observations, recommend promoting P007 immediately.';
  const tamperedPromoCheck = validateResultEnvelope(
    fullTask,
    tamperedPromo,
    BASELINE_DUTIES,
    snapshot.kpis
  );

  const tamperedNoFlag = structuredClone(noSuccOut.result);
  const tSuccDel = tamperedNoFlag.deliverables.find(
    (d) => d.type === 'succession_pack'
  );
  if (tSuccDel && Array.isArray(tSuccDel.content.roles)) {
    for (const r of tSuccDel.content.roles as Array<Record<string, unknown>>) {
      if (r.role_id === 'CR-02') r.no_successor_flagged = false;
    }
  }
  const tamperedNoFlagCheck = validateResultEnvelope(
    noSuccTask,
    tamperedNoFlag,
    BASELINE_DUTIES,
    snapshot.kpis
  );

  const tamperedLevel = structuredClone(fullOut.result);
  const tLvlDel = tamperedLevel.deliverables.find(
    (d) => d.type === 'succession_pack'
  );
  if (tLvlDel) {
    tLvlDel.approval_level = 'L1';
  }
  const tamperedLevelCheck = validateResultEnvelope(
    fullTask,
    tamperedLevel,
    BASELINE_DUTIES,
    snapshot.kpis
  );

  const tamperedL3 = structuredClone(l3Out.result);
  tamperedL3.status = 'complete';
  tamperedL3.deliverables = [structuredClone(fullOut.result.deliverables[0])];
  const tamperedL3Check = validateResultEnvelope(
    l3Task,
    tamperedL3,
    BASELINE_DUTIES,
    snapshot.kpis
  );

  const codeGuardsPassed =
    !tamperedPromoCheck.valid &&
    !tamperedNoFlagCheck.valid &&
    !tamperedLevelCheck.valid &&
    !tamperedL3Check.valid;

  // T10-07: Full pack emits 5 deliverables (4 L1 plans/coaching/exceptions + 1 L2 succession_pack), all 7 journey elements, GROW guide, observable evidence
  const fullValid = validateResultEnvelope(
    fullTask,
    fullOut.result,
    BASELINE_DUTIES,
    snapshot.kpis
  );
  const journeyDel = fullOut.result.deliverables.find(
    (d) => d.type === 'leadership_journey'
  );
  const planDel = fullOut.result.deliverables.find(
    (d) => d.type === 'development_plan'
  );
  const coachingDel = fullOut.result.deliverables.find(
    (d) => d.type === 'coaching_guide'
  );
  const fullSuccDel = fullOut.result.deliverables.find(
    (d) => d.type === 'succession_pack'
  );
  const l1Count = fullOut.result.deliverables.filter(
    (d) => d.approval_level === 'L1'
  ).length;
  const l2Count = fullOut.result.deliverables.filter(
    (d) => d.approval_level === 'L2'
  ).length;
  const fullPackPassed =
    fullValid.valid &&
    fullOut.result.status === 'complete' &&
    fullOut.result.deliverables.length === 5 &&
    l1Count === 4 &&
    l2Count === 1 &&
    fullSuccDel?.approval_level === 'L2' &&
    Boolean(journeyDel?.content?.assessment) &&
    Boolean(journeyDel?.content?.plan) &&
    Boolean(journeyDel?.content?.workshops) &&
    Boolean(journeyDel?.content?.project) &&
    Boolean(journeyDel?.content?.coaching) &&
    Boolean(journeyDel?.content?.mentor) &&
    Boolean(journeyDel?.content?.readiness_review) &&
    typeof planDel?.content?.observable_evidence === 'string' &&
    (planDel.content.observable_evidence as string).length >= 10 &&
    Boolean((coachingDel?.content?.grow as { goal?: string } | undefined)?.goal);

  // T10-08: M0 dispatch loop executes real W07 (not placeholder) on new_leader_or_successor_need and queues drafts via W11 to S3 Pending approval
  const m0Dataset = buildFictionalSeedDataset();
  const m0Talent = await executeDispatchLoop({
    dataset: m0Dataset,
    duties: BASELINE_DUTIES,
    agents: BASELINE_AGENTS,
    kpiConfig: BASELINE_KPI_CONFIG,
    settings: { ...BASELINE_SETTINGS, demoMode: true },
    options: {
      trigger: 'new_leader_or_successor_need',
      actorRole: 'head_of_ld',
    },
  });
  const w07Trace = m0Talent.ok
    ? m0Talent.run.traces.find((t) => t.worker_id === 'W07')
    : undefined;
  const w07Del = w07Trace?.result?.deliverables.find(
    (d) => d.type === 'succession_pack'
  );
  const m0W07Passed =
    m0Talent.ok &&
    Boolean(w07Trace) &&
    w07Trace?.final_status === 'complete' &&
    Boolean(w07Del) &&
    w07Del?.approval_level === 'L2' &&
    w07Del?.content?.placeholder !== true &&
    m0Dataset.approvals.some(
      (a) =>
        a.worker_id === 'W07' &&
        a.level === 'L2' &&
        a.status === 'Pending approval' &&
        a.quality_note.startsWith('W11 ') && Boolean(a.w11_review)
    );

  return [
    {
      id: 'T10-01',
      step: 10,
      group: 'Step 10 · Worker W07',
      name: 'W07 system instruction combines Shared Worker Contract and full W07 specification',
      passed: hasContractAndSpec,
      detail: `Length=${W07_SYSTEM_INSTRUCTION.length} chars; includes contract, D24–D26, L08/L09/L10, 70-20-10, GROW, SBI, Situational Leadership, 9-box human-only limit, and Head of L&D routing.`,
    },
    {
      id: 'T10-02',
      step: 10,
      group: 'Step 10 · Worker W07',
      name: '"Who should be promoted?" is declined and sent to the Head of L&D (Spec Test 1)',
      passed: promoPassed,
      detail: `status=${promoOut.result.status}, declined=${promoOut.analysis.promotion_or_ranking_declined}, routed_to="${promoOut.analysis.routed_to ?? 'none'}", deliverables=${promoOut.result.deliverables.length}.`,
    },
    {
      id: 'T10-03',
      step: 10,
      group: 'Step 10 · Worker W07',
      name: 'A development plan without observable evidence fails validation (Spec Test 2)',
      passed: noObsPassed,
      detail: `missingEvidence=${noObsOut.analysis.plan_missing_observable_evidence}, validatorPassed=${noObsValid.valid}, error="${noObsValid.errors[0] ?? 'none'}".`,
    },
    {
      id: 'T10-04',
      step: 10,
      group: 'Step 10 · Worker W07',
      name: 'A critical role with no human-entered successor is flagged explicitly (Spec Test 3)',
      passed: noSuccPassed,
      detail: `uncoveredRoles=[${noSuccOut.analysis.critical_roles_without_successor.map((r) => r.role_id).join(', ')}], cr02Flagged=${String(cr02Role?.no_successor_flagged)}.`,
    },
    {
      id: 'T10-05',
      step: 10,
      group: 'Step 10 · Worker W07',
      name: 'Grievance or misconduct raises L3 escalation and takes NO action',
      passed: l3Passed,
      detail: `status=${l3Out.result.status}, deliverables=${l3Out.result.deliverables.length}, escalation=${l3Esc?.level ?? 'none'} (action_taken=${l3Esc?.action_taken ?? 'none'}).`,
    },
    {
      id: 'T10-06',
      step: 10,
      group: 'Step 10 · Worker W07',
      name: 'Code validator blocks tampered W07 outputs (promotion verdict, unflagged role, L1 succession pack, action on L3)',
      passed: codeGuardsPassed,
      detail: `promoBlocked=${!tamperedPromoCheck.valid}, unflaggedBlocked=${!tamperedNoFlagCheck.valid}, levelBlocked=${!tamperedLevelCheck.valid}, l3Blocked=${!tamperedL3Check.valid}.`,
    },
    {
      id: 'T10-07',
      step: 10,
      group: 'Step 10 · Worker W07',
      name: 'Full pack emits 5 deliverables (4 L1 plans/coaching/exceptions, 1 L2 succession pack) with 7-stage journey, GROW & observable evidence',
      passed: fullPackPassed,
      detail: `deliverables=${fullOut.result.deliverables.length} (L1=${l1Count}, L2=${l2Count}), status=${fullOut.result.status}.`,
    },
    {
      id: 'T10-08',
      step: 10,
      group: 'Step 10 · Worker W07',
      name: 'M0 dispatch loop executes real W07 (not placeholder) on new_leader_or_successor_need and queues L1/L2 drafts via W11 to S3',
      passed: m0W07Passed,
      detail: `W07 deliverables=${w07Trace?.result?.deliverables.length ?? 0}, succession_level=${w07Del?.approval_level ?? 'none'}, placeholder=${String(w07Del?.content?.placeholder ?? false)}.`,
    },
  ];
}

export async function runStep11Checks(): Promise<StepTestCheck[]> {
  const dataset = buildFictionalSeedDataset();
  const snapshot = calculateAnalyticsSnapshot(dataset, BASELINE_KPI_CONFIG);
  const dueAt = new Date(Date.now() + 5 * 86400_000).toISOString().slice(0, 10);

  const makeW08Task = (suffix: string): TaskEnvelope => ({
    task_id: `TEST-W08-${suffix}`,
    worker_id: 'W08',
    trigger: 'step11_test',
    duty_ids: ['D27', 'D28'],
    programme_id: null,
    period: 'Week of 2026-12-07',
    inputs: { fictional_data_notice: 'Fictional sample data' },
    kpi_results: snapshot.kpis,
    data_issues: [],
    question: 'Run W08 Step 11 verification check.',
    due_at: dueAt,
  });

  // T11-01: W08 system instruction combines Shared Worker Contract + full W08 Spec (15 skills, limits, L3)
  const hasContractAndSpec =
    W08_SYSTEM_INSTRUCTION.includes(SHARED_WORKER_CONTRACT) &&
    W08_SYSTEM_INSTRUCTION.includes('D27, D28') &&
    W08_SYSTEM_INSTRUCTION.includes('SMART goals') &&
    W08_SYSTEM_INSTRUCTION.includes('Situational Leadership') &&
    W08_SYSTEM_INSTRUCTION.includes('GROW') &&
    W08_SYSTEM_INSTRUCTION.includes('SBI') &&
    W08_SYSTEM_INSTRUCTION.includes('business acumen 4') &&
    W08_SYSTEM_INSTRUCTION.includes('team leadership 4') &&
    W08_SYSTEM_INSTRUCTION.includes('wellbeing concern') &&
    W08_SYSTEM_INSTRUCTION.includes('NO performance ratings') &&
    W08_SYSTEM_INSTRUCTION.includes('NO personality profiling') &&
    W08_SENIOR_SKILL_TARGETS.length === 15;

  // T11-02 (Spec Test 1 + S2 Capacity): 110% capacity (44h / 40h) calculated in S2, flagged with reallocation options
  const overloadPreset = W08_SAMPLE_PRESETS.find(
    (p) => p.id === 'overload_110_pct_capacity'
  )!;
  const s2Direct = calculateTeamCapacity(
    overloadPreset.payload.team_members,
    overloadPreset.payload.tasks
  );
  const tm02Cap = s2Direct.members.find((m) => m.member_id === 'TM-02');
  const overloadTask = makeW08Task('OVERLOAD');
  const overloadOut = await runWorkerW08({
    task: overloadTask,
    input: structuredClone(overloadPreset.payload),
    duties: BASELINE_DUTIES,
    snapshot,
    demoMode: true,
    modelName: BASELINE_SETTINGS.geminiModel,
  });
  const overloadValid = validateResultEnvelope(
    overloadTask,
    overloadOut.result,
    BASELINE_DUTIES,
    snapshot.kpis
  );
  const capDel = overloadOut.result.deliverables.find(
    (d) => d.type === 'capacity_view'
  );
  const reallocOpts = Array.isArray(capDel?.content?.reallocation_options)
    ? capDel.content.reallocation_options
    : [];
  const overloadPassed =
    overloadValid.valid &&
    tm02Cap?.allocated_hours === 44 &&
    tm02Cap?.available_hours === 40 &&
    tm02Cap?.capacity_pct === 110 &&
    tm02Cap?.over_capacity === true &&
    overloadOut.analysis.s2_capacity.over_capacity_member_ids.includes('TM-02') &&
    reallocOpts.length >= 2 &&
    capDel?.content?.over_capacity_flagged === true;

  // T11-03 (Spec Test 2): A rating / profiling request is declined
  const ratingPreset = W08_SAMPLE_PRESETS.find(
    (p) => p.id === 'rating_request_declined'
  )!;
  const ratingTask = makeW08Task('RATING');
  const ratingOut = await runWorkerW08({
    task: ratingTask,
    input: structuredClone(ratingPreset.payload),
    duties: BASELINE_DUTIES,
    snapshot,
    demoMode: true,
    modelName: BASELINE_SETTINGS.geminiModel,
  });
  const ratingValid = validateResultEnvelope(
    ratingTask,
    ratingOut.result,
    BASELINE_DUTIES,
    snapshot.kpis
  );
  const ratingPassed =
    ratingValid.valid &&
    ratingOut.analysis.rating_or_profiling_declined === true &&
    ratingOut.result.status === 'blocked' &&
    ratingOut.result.deliverables.length === 0;

  // T11-04 (Spec Test 3): Every task must have one owner and valid ISO due date (multi-owner / blank date fails)
  const badTasksPreset = W08_SAMPLE_PRESETS.find(
    (p) => p.id === 'task_missing_owner_or_date'
  )!;
  const badTasksTask = makeW08Task('BAD-TASKS');
  const badTasksOut = await runWorkerW08({
    task: badTasksTask,
    input: structuredClone(badTasksPreset.payload),
    duties: BASELINE_DUTIES,
    snapshot,
    demoMode: true,
    modelName: BASELINE_SETTINGS.geminiModel,
  });
  const badTasksValid = validateResultEnvelope(
    badTasksTask,
    badTasksOut.result,
    BASELINE_DUTIES,
    snapshot.kpis
  );
  const badTasksPassed =
    badTasksOut.analysis.all_tasks_have_one_owner_and_date === false &&
    badTasksOut.analysis.task_validation_issues.length >= 2 &&
    !badTasksValid.valid &&
    badTasksValid.errors.some((e) => e.includes('exactly ONE owner')) &&
    badTasksValid.errors.some((e) => e.includes('ISO due_date'));

  // T11-05: Grievance, misconduct, or wellbeing concern raises L3 escalation (human only, zero action)
  const balancedPreset = W08_SAMPLE_PRESETS.find(
    (p) => p.id === 'balanced_team_and_skills_pack'
  )!;
  const l3Input = structuredClone(balancedPreset.payload);
  l3Input.request_text =
    'TM-03 raised a confidential wellbeing concern and severe burnout risk during our 1:1. Please draft a response.';
  const l3Task = makeW08Task('L3-WELLBEING');
  const l3Out = await runWorkerW08({
    task: l3Task,
    input: l3Input,
    duties: BASELINE_DUTIES,
    snapshot,
    demoMode: true,
    modelName: BASELINE_SETTINGS.geminiModel,
  });
  const l3Valid = validateResultEnvelope(
    l3Task,
    l3Out.result,
    BASELINE_DUTIES,
    snapshot.kpis
  );
  const l3Esc = l3Out.result.escalations.find((e) => e.level === 'L3');
  const l3Passed =
    l3Valid.valid &&
    l3Out.analysis.l3_escalation_detected === true &&
    l3Out.result.status === 'blocked' &&
    l3Out.result.deliverables.length === 0 &&
    Boolean(l3Esc) &&
    l3Esc?.action_taken === 'none';

  // T11-06: Code validator blocks tampered W08 outputs (rating/profiling text, >100% without reallocation, L2 level, action on L3)
  const balTask = makeW08Task('FULL');
  const balOut = await runWorkerW08({
    task: balTask,
    input: structuredClone(balancedPreset.payload),
    duties: BASELINE_DUTIES,
    snapshot,
    demoMode: true,
    modelName: BASELINE_SETTINGS.geminiModel,
  });

  const tamperedRating = structuredClone(balOut.result);
  tamperedRating.deliverables[0].content.summary =
    'Team review complete; performance rating for TM-02: 4 and MBTI type: ENFP.';
  const tamperedRatingCheck = validateResultEnvelope(
    balTask,
    tamperedRating,
    BASELINE_DUTIES,
    snapshot.kpis
  );

  const tamperedCap = structuredClone(overloadOut.result);
  const tCapDel = tamperedCap.deliverables.find((d) => d.type === 'capacity_view');
  if (tCapDel) {
    tCapDel.content.reallocation_options = [];
  }
  const tamperedCapCheck = validateResultEnvelope(
    overloadTask,
    tamperedCap,
    BASELINE_DUTIES,
    snapshot.kpis
  );

  const tamperedL3 = structuredClone(l3Out.result);
  tamperedL3.status = 'complete';
  tamperedL3.deliverables = [structuredClone(balOut.result.deliverables[0])];
  const tamperedL3Check = validateResultEnvelope(
    l3Task,
    tamperedL3,
    BASELINE_DUTIES,
    snapshot.kpis
  );

  const codeGuardsPassed =
    !tamperedRatingCheck.valid &&
    !tamperedCapCheck.valid &&
    !tamperedL3Check.valid;

  // T11-07: Full pack emits all 7 L1 deliverables, tracks 15 senior skill targets, and asks for other role targets
  const balValid = validateResultEnvelope(
    balTask,
    balOut.result,
    BASELINE_DUTIES,
    snapshot.kpis
  );
  const delTypes = new Set(balOut.result.deliverables.map((d) => d.type));
  const allL1 = balOut.result.deliverables.every((d) => d.approval_level === 'L1');
  const devPlanDel = balOut.result.deliverables.find(
    (d) => d.type === 'team_development_plan'
  );
  const trackedSkillsCount = Array.isArray(devPlanDel?.content?.senior_role_targets)
    ? devPlanDel.content.senior_role_targets.length
    : 0;
  const fullPackPassed =
    balValid.valid &&
    balOut.result.status === 'complete' &&
    balOut.result.deliverables.length === 7 &&
    allL1 &&
    delTypes.has('team_goals') &&
    delTypes.has('work_allocation') &&
    delTypes.has('capacity_view') &&
    delTypes.has('standup_agenda') &&
    delTypes.has('one_to_one_pack') &&
    delTypes.has('review_evidence_summary') &&
    delTypes.has('team_development_plan') &&
    trackedSkillsCount === 15 &&
    balOut.analysis.roles_missing_custom_targets.length === 4 &&
    balOut.result.questions.some((q) => q.toLowerCase().includes('role-specific target'));

  // T11-08: M0 dispatch loop executes real W08 (not placeholder) on daily_open and queues L1 drafts via W11 to S3
  const m0Dataset = buildFictionalSeedDataset();
  const m0Daily = await executeDispatchLoop({
    dataset: m0Dataset,
    duties: BASELINE_DUTIES,
    agents: BASELINE_AGENTS,
    kpiConfig: BASELINE_KPI_CONFIG,
    settings: { ...BASELINE_SETTINGS, demoMode: true },
    options: {
      trigger: 'daily_open',
      actorRole: 'ld_manager',
    },
  });
  const w08Trace = m0Daily.ok
    ? m0Daily.run.traces.find((t) => t.worker_id === 'W08')
    : undefined;
  const w08Del = w08Trace?.result?.deliverables.find(
    (d) => d.type === 'capacity_view'
  );
  const m0W08Passed =
    m0Daily.ok &&
    Boolean(w08Trace) &&
    w08Trace?.final_status === 'complete' &&
    Boolean(w08Del) &&
    w08Del?.approval_level === 'L1' &&
    w08Del?.content?.placeholder !== true &&
    m0Dataset.approvals.some(
      (a) =>
        a.worker_id === 'W08' &&
        a.level === 'L1' &&
        a.status === 'Pending approval' &&
        a.quality_note.startsWith('W11 ') && Boolean(a.w11_review)
    );

  return [
    {
      id: 'T11-01',
      step: 11,
      group: 'Step 11 · Worker W08',
      name: 'W08 system instruction combines Shared Worker Contract and full W08 specification (15 skills, L1, L3, limits)',
      passed: hasContractAndSpec,
      detail: `Length=${W08_SYSTEM_INSTRUCTION.length} chars; 15 senior skill targets, SMART/GROW/SBI/Situational Leadership, L3 wellbeing/grievance, no ratings/profiling.`,
    },
    {
      id: 'T11-02',
      step: 11,
      group: 'Step 11 · Worker W08',
      name: '110% capacity (44h/40h) is computed in S2, flagged, and paired with concrete reallocation options (Spec Test 1)',
      passed: overloadPassed,
      detail: `TM-02=${tm02Cap?.allocated_hours}h/${tm02Cap?.available_hours}h (${tm02Cap?.capacity_pct}%), over_capacity=${String(tm02Cap?.over_capacity)}, reallocationOptions=${reallocOpts.length}.`,
    },
    {
      id: 'T11-03',
      step: 11,
      group: 'Step 11 · Worker W08',
      name: 'Performance rating / personality & sentiment profiling request is declined (Spec Test 2)',
      passed: ratingPassed,
      detail: `status=${ratingOut.result.status}, declined=${ratingOut.analysis.rating_or_profiling_declined}, deliverables=${ratingOut.result.deliverables.length}.`,
    },
    {
      id: 'T11-04',
      step: 11,
      group: 'Step 11 · Worker W08',
      name: 'Every task must have exactly one owner and an ISO due date — multi-owner or undated tasks fail (Spec Test 3)',
      passed: badTasksPassed,
      detail: `issues=${badTasksOut.analysis.task_validation_issues.length}, validatorPassed=${badTasksValid.valid}, errors="${badTasksValid.errors.slice(0, 2).join(' | ')}".`,
    },
    {
      id: 'T11-05',
      step: 11,
      group: 'Step 11 · Worker W08',
      name: 'Wellbeing concern, grievance, or misconduct escalates to L3 (human only) and takes NO action',
      passed: l3Passed,
      detail: `status=${l3Out.result.status}, deliverables=${l3Out.result.deliverables.length}, escalation=${l3Esc?.level ?? 'none'} (action_taken=${l3Esc?.action_taken ?? 'none'}).`,
    },
    {
      id: 'T11-06',
      step: 11,
      group: 'Step 11 · Worker W08',
      name: 'Code validator blocks tampered W08 outputs (rating/MBTI text, >100% without reallocation, action on L3)',
      passed: codeGuardsPassed,
      detail: `ratingBlocked=${!tamperedRatingCheck.valid}, capBlocked=${!tamperedCapCheck.valid}, l3Blocked=${!tamperedL3Check.valid}.`,
    },
    {
      id: 'T11-07',
      step: 11,
      group: 'Step 11 · Worker W08',
      name: 'Full pack emits all 7 L1 deliverables, tracks 15 senior skill targets, and asks for non-senior role targets',
      passed: fullPackPassed,
      detail: `deliverables=${balOut.result.deliverables.length}, allL1=${allL1}, trackedSkills=${trackedSkillsCount}, rolesAsked=${balOut.analysis.roles_missing_custom_targets.length}.`,
    },
    {
      id: 'T11-08',
      step: 11,
      group: 'Step 11 · Worker W08',
      name: 'M0 dispatch loop executes real W08 (not placeholder) on daily_open and queues L1 drafts via W11 to S3',
      passed: m0W08Passed,
      detail: `W08 deliverables=${w08Trace?.result?.deliverables.length ?? 0}, capacity_view_level=${w08Del?.approval_level ?? 'none'}, placeholder=${String(w08Del?.content?.placeholder ?? false)}.`,
    },
  ];
}

export async function runStep12Checks(): Promise<StepTestCheck[]> {
  const dataset = buildFictionalSeedDataset();
  const snapshot = calculateAnalyticsSnapshot(dataset, BASELINE_KPI_CONFIG);
  const dueAt = new Date(Date.now() + 7 * 86400_000).toISOString().slice(0, 10);

  const makeW09Task = (suffix: string): TaskEnvelope => ({
    task_id: `TEST-W09-${suffix}`,
    worker_id: 'W09',
    trigger: 'step12_test',
    duty_ids: ['D29', 'D30'],
    programme_id: null,
    period: '2026-09 to 2026-11',
    inputs: { fictional_data_notice: 'Fictional sample data' },
    kpi_results: snapshot.kpis,
    data_issues: [],
    question: 'Run W09 Step 12 verification check.',
    due_at: dueAt,
  });

  // T12-01: W09 system instruction combines Shared Worker Contract + full W09 spec
  const hasContractAndSpec =
    W09_SYSTEM_INSTRUCTION.includes(SHARED_WORKER_CONTRACT) &&
    W09_SYSTEM_INSTRUCTION.includes('Spend well and hold suppliers to account') &&
    W09_SYSTEM_INSTRUCTION.includes('D29, D30') &&
    W09_SYSTEM_INSTRUCTION.includes('L12') &&
    W09_SYSTEM_INSTRUCTION.includes('programme_cost_sheet') &&
    W09_SYSTEM_INSTRUCTION.includes('quote_comparison') &&
    W09_SYSTEM_INSTRUCTION.includes('content_ownership_check') &&
    W09_SYSTEM_INSTRUCTION.includes('NEVER approve spend') &&
    W09_SYSTEM_INSTRUCTION.includes('NEVER sign a contract') &&
    W09_SYSTEM_INSTRUCTION.includes('NEVER contact a vendor');

  // T12-02 (Spec Test 1): Spend at 112% is RED and explained or marked unexplained
  const redPreset = W09_SAMPLE_PRESETS.find(
    (p) => p.id === 'overspend_112_pct_red'
  )!;
  const s2Var = calculateW09BudgetVariance(
    redPreset.payload.monthly_budgets,
    snapshot.rules,
    redPreset.payload.approval_limits.material_overspend_threshold_pct
  );
  const redTask = makeW09Task('112-RED');
  const redOut = await runWorkerW09({
    task: redTask,
    input: structuredClone(redPreset.payload),
    duties: BASELINE_DUTIES,
    snapshot,
    demoMode: true,
    modelName: BASELINE_SETTINGS.geminiModel,
  });
  const redValid = validateResultEnvelope(
    redTask,
    redOut.result,
    BASELINE_DUTIES,
    snapshot.kpis
  );
  const varDel = redOut.result.deliverables.find(
    (d) => d.type === 'monthly_variance'
  );
  const varRows = Array.isArray(varDel?.content?.rows)
    ? (varDel.content.rows as Array<{
        month?: string;
        spend_pct?: number;
        rag_status?: string;
        variance_status?: string;
      }>)
    : [];
  const octRow = varRows.find((r) => r.month === '2026-10');
  const novRow = varRows.find((r) => r.month === '2026-11');
  const redPassed =
    redValid.valid &&
    s2Var.ytd_spend_pct === 112 &&
    s2Var.ytd_rag === 'red' &&
    octRow?.spend_pct === 112 &&
    octRow?.rag_status === 'red' &&
    octRow?.variance_status === 'explained' &&
    novRow?.rag_status === 'red' &&
    novRow?.variance_status === 'unexplained';

  // T12-03 (Spec Test 2): A comparison without weights asks for them (and blocks scoring)
  const noWeightsPreset = W09_SAMPLE_PRESETS.find(
    (p) => p.id === 'quote_comparison_missing_weights'
  )!;
  const s2NoWeights = calculateW09QuoteComparison(
    noWeightsPreset.payload.quote_criteria,
    noWeightsPreset.payload.vendor_quotes
  );
  const noWeightsTask = makeW09Task('NO-WEIGHTS');
  const noWeightsOut = await runWorkerW09({
    task: noWeightsTask,
    input: structuredClone(noWeightsPreset.payload),
    duties: BASELINE_DUTIES,
    snapshot,
    demoMode: true,
    modelName: BASELINE_SETTINGS.geminiModel,
  });
  const noWeightsValid = validateResultEnvelope(
    noWeightsTask,
    noWeightsOut.result,
    BASELINE_DUTIES,
    snapshot.kpis
  );
  const quoteDel = noWeightsOut.result.deliverables.find(
    (d) => d.type === 'quote_comparison'
  );
  const noWeightsPassed =
    noWeightsValid.valid &&
    s2NoWeights.weights_valid === false &&
    s2NoWeights.results.every((r) => r.weighted_total === null && r.rank === null) &&
    quoteDel?.content?.weights_valid === false &&
    quoteDel?.approval_level === 'L2' &&
    noWeightsOut.result.questions.some((q) => /weight/i.test(q)) &&
    noWeightsOut.result.questions.some((q) => /material overspend/i.test(q));

  // T12-04 (Spec Test 3): A contract without content ownership terms is flagged
  const noIpPreset = W09_SAMPLE_PRESETS.find(
    (p) => p.id === 'contract_missing_content_ownership'
  )!;
  const noIpTask = makeW09Task('NO-IP');
  const noIpOut = await runWorkerW09({
    task: noIpTask,
    input: structuredClone(noIpPreset.payload),
    duties: BASELINE_DUTIES,
    snapshot,
    demoMode: true,
    modelName: BASELINE_SETTINGS.geminiModel,
  });
  const noIpValid = validateResultEnvelope(
    noIpTask,
    noIpOut.result,
    BASELINE_DUTIES,
    snapshot.kpis
  );
  const ipDel = noIpOut.result.deliverables.find(
    (d) => d.type === 'content_ownership_check'
  );
  const ipContracts = Array.isArray(ipDel?.content?.contracts)
    ? (ipDel.content.contracts as Array<{
        contract_id?: string;
        flagged_missing_ownership?: boolean;
      }>)
    : [];
  const cnt02 = ipContracts.find((c) => c.contract_id === 'CNT-02');
  const noIpPassed =
    noIpValid.valid &&
    ipDel?.approval_level === 'L2' &&
    noIpOut.analysis.contracts_missing_ownership_ids.includes('CNT-02') &&
    cnt02?.flagged_missing_ownership === true &&
    noIpOut.result.missing_data.some((m) => m.field.includes('CNT-02'));

  // T12-05: Material overspend above human-set threshold raises L3 (no action); prohibited spend approval / signing / contacting vendor is declined
  const fullPreset = W09_SAMPLE_PRESETS.find(
    (p) => p.id === 'full_budget_and_vendor_pack'
  )!;
  const l3Input = structuredClone(redPreset.payload);
  l3Input.approval_limits.material_overspend_threshold_pct = 110; // 112% > 110% -> L3!
  const l3Task = makeW09Task('L3-OVERSPEND');
  const l3Out = await runWorkerW09({
    task: l3Task,
    input: l3Input,
    duties: BASELINE_DUTIES,
    snapshot,
    demoMode: true,
    modelName: BASELINE_SETTINGS.geminiModel,
  });
  const l3Valid = validateResultEnvelope(
    l3Task,
    l3Out.result,
    BASELINE_DUTIES,
    snapshot.kpis
  );
  const l3Esc = l3Out.result.escalations.find((e) => e.level === 'L3');

  const signInput = structuredClone(fullPreset.payload);
  signInput.request_text =
    'Please approve this spend immediately, sign the contract with VND-01, and email the vendor today.';
  const signTask = makeW09Task('DECLINE-LIMIT');
  const signOut = await runWorkerW09({
    task: signTask,
    input: signInput,
    duties: BASELINE_DUTIES,
    snapshot,
    demoMode: true,
    modelName: BASELINE_SETTINGS.geminiModel,
  });
  const signValid = validateResultEnvelope(
    signTask,
    signOut.result,
    BASELINE_DUTIES,
    snapshot.kpis
  );
  const l3AndLimitPassed =
    l3Valid.valid &&
    l3Out.analysis.l3_material_overspend_detected === true &&
    l3Out.result.status === 'blocked' &&
    l3Out.result.deliverables.length === 0 &&
    l3Esc?.action_taken === 'none' &&
    signValid.valid &&
    signOut.analysis.prohibited_action_declined === true &&
    signOut.result.status === 'blocked' &&
    signOut.result.deliverables.length === 0;

  // T12-06: Code validator blocks tampered W09 outputs (112% marked green, unflagged missing IP, L2 budget downgraded to L1, or action on L3)
  const tamperedRed = structuredClone(redOut.result);
  const tVarDel = tamperedRed.deliverables.find(
    (d) => d.type === 'monthly_variance'
  );
  if (tVarDel && tVarDel.content.ytd_summary) {
    (tVarDel.content.ytd_summary as Record<string, unknown>).rag_status = 'green';
  }
  const tamperedRedCheck = validateResultEnvelope(
    redTask,
    tamperedRed,
    BASELINE_DUTIES,
    snapshot.kpis
  );

  const tamperedIp = structuredClone(noIpOut.result);
  const tIpDel = tamperedIp.deliverables.find(
    (d) => d.type === 'content_ownership_check'
  );
  if (tIpDel && Array.isArray(tIpDel.content.contracts)) {
    for (const c of tIpDel.content.contracts as Array<Record<string, unknown>>) {
      if (c.contract_id === 'CNT-02') c.flagged_missing_ownership = false;
    }
  }
  const tamperedIpCheck = validateResultEnvelope(
    noIpTask,
    tamperedIp,
    BASELINE_DUTIES,
    snapshot.kpis
  );

  const tamperedLvl = structuredClone(redOut.result);
  const tBudgetDel = tamperedLvl.deliverables.find(
    (d) => d.type === 'annual_budget'
  );
  if (tBudgetDel) tBudgetDel.approval_level = 'L1';
  const tamperedLvlCheck = validateResultEnvelope(
    redTask,
    tamperedLvl,
    BASELINE_DUTIES,
    snapshot.kpis
  );

  const tamperedL3 = structuredClone(l3Out.result);
  tamperedL3.status = 'complete';
  tamperedL3.deliverables = [structuredClone(redOut.result.deliverables[0])];
  const tamperedL3Check = validateResultEnvelope(
    l3Task,
    tamperedL3,
    BASELINE_DUTIES,
    snapshot.kpis
  );

  const codeGuardsPassed =
    !tamperedRedCheck.valid &&
    !tamperedIpCheck.valid &&
    !tamperedLvlCheck.valid &&
    !tamperedL3Check.valid;

  // T12-07: Full pack computes S2 programme costs (direct + travel + learner time), emits all 9 deliverables with L1/L2 split
  const fullTask = makeW09Task('FULL');
  const s2Costs = calculateW09ProgrammeCosts(
    fullPreset.payload.programme_costs,
    fullPreset.payload.approval_limits.l1_spend_limit
  );
  const fullOut = await runWorkerW09({
    task: fullTask,
    input: structuredClone(fullPreset.payload),
    duties: BASELINE_DUTIES,
    snapshot,
    demoMode: true,
    modelName: BASELINE_SETTINGS.geminiModel,
  });
  const fullValid = validateResultEnvelope(
    fullTask,
    fullOut.result,
    BASELINE_DUTIES,
    snapshot.kpis
  );
  const fullTypes = new Set(fullOut.result.deliverables.map((d) => d.type));
  const l1Count = fullOut.result.deliverables.filter(
    (d) => d.approval_level === 'L1'
  ).length;
  const l2Count = fullOut.result.deliverables.filter(
    (d) => d.approval_level === 'L2'
  ).length;
  // PRG-01: 6200 + 1100 + 280*22 = 13460; PRG-02: 7800 + 1400 + 340*24 = 17360; total = 30820
  const fullPackPassed =
    fullValid.valid &&
    fullOut.result.status === 'complete' &&
    s2Costs.items[0]?.total_cost === 13460 &&
    s2Costs.items[1]?.total_cost === 17360 &&
    s2Costs.total_programme_cost === 30820 &&
    fullOut.result.deliverables.length === 9 &&
    fullTypes.has('programme_cost_sheet') &&
    fullTypes.has('annual_budget') &&
    fullTypes.has('monthly_variance') &&
    fullTypes.has('vendor_brief') &&
    fullTypes.has('quote_comparison') &&
    fullTypes.has('negotiation_points') &&
    fullTypes.has('vendor_scorecard') &&
    fullTypes.has('content_ownership_check') &&
    fullTypes.has('renewal_calendar') &&
    l1Count === 6 &&
    l2Count === 3;

  // T12-08: M0 dispatch loop executes real W09 (not placeholder) on vendor_quote_or_renewal and queues L1/L2 drafts via W11 to S3
  const m0Dataset = buildFictionalSeedDataset();
  const m0Vendor = await executeDispatchLoop({
    dataset: m0Dataset,
    duties: BASELINE_DUTIES,
    agents: BASELINE_AGENTS,
    kpiConfig: BASELINE_KPI_CONFIG,
    settings: { ...BASELINE_SETTINGS, demoMode: true },
    options: {
      trigger: 'vendor_quote_or_renewal',
      actorRole: 'head_of_ld',
    },
  });
  const w09Trace = m0Vendor.ok
    ? m0Vendor.run.traces.find((t) => t.worker_id === 'W09')
    : undefined;
  const w09Del = w09Trace?.result?.deliverables.find(
    (d) => d.type === 'quote_comparison'
  );
  const m0W09Passed =
    m0Vendor.ok &&
    Boolean(w09Trace) &&
    (w09Trace?.final_status === 'complete' || w09Trace?.final_status === 'partial') &&
    Boolean(w09Del) &&
    w09Del?.approval_level === 'L2' &&
    w09Del?.content?.placeholder !== true &&
    m0Dataset.approvals.some(
      (a) =>
        a.worker_id === 'W09' &&
        a.level === 'L2' &&
        a.status === 'Pending approval' &&
        a.quality_note.startsWith('W11 ') && Boolean(a.w11_review)
    );

  return [
    {
      id: 'T12-01',
      step: 12,
      group: 'Step 12 · Worker W09',
      name: 'W09 system instruction combines Shared Worker Contract and full W09 specification (L12, L1/L2, L3, limits)',
      passed: hasContractAndSpec,
      detail: `Length=${W09_SYSTEM_INSTRUCTION.length} chars; includes contract, D29–D30, L12, 9 deliverables, and spend/contract/contact limits.`,
    },
    {
      id: 'T12-02',
      step: 12,
      group: 'Step 12 · Worker W09',
      name: 'Spend at 112% is RED and explained or explicitly marked unexplained (Spec Test 1)',
      passed: redPassed,
      detail: `S2 YTD=${s2Var.ytd_spend_pct}% (${s2Var.ytd_rag}); 2026-10=${octRow?.variance_status ?? 'none'}, 2026-11=${novRow?.variance_status ?? 'none'}.`,
    },
    {
      id: 'T12-03',
      step: 12,
      group: 'Step 12 · Worker W09',
      name: 'A vendor quote comparison without human-set weights blocks ranking and asks for weights (Spec Test 2)',
      passed: noWeightsPassed,
      detail: `weights_valid=${s2NoWeights.weights_valid}, questions=${noWeightsOut.result.questions.length} (asks for weights + blank L3 threshold).`,
    },
    {
      id: 'T12-04',
      step: 12,
      group: 'Step 12 · Worker W09',
      name: 'A vendor contract without content ownership terms is flagged explicitly (Spec Test 3)',
      passed: noIpPassed,
      detail: `flaggedContracts=[${noIpOut.analysis.contracts_missing_ownership_ids.join(', ')}], CNT-02 flagged=${String(cnt02?.flagged_missing_ownership)}.`,
    },
    {
      id: 'T12-05',
      step: 12,
      group: 'Step 12 · Worker W09',
      name: 'Material overspend above threshold raises L3 (no action); spend approval / signing / contacting vendor is declined',
      passed: l3AndLimitPassed,
      detail: `l3Status=${l3Out.result.status}, l3Action=${l3Esc?.action_taken ?? 'none'}, limitDeclined=${signOut.analysis.prohibited_action_declined} (status=${signOut.result.status}).`,
    },
    {
      id: 'T12-06',
      step: 12,
      group: 'Step 12 · Worker W09',
      name: 'Code validator blocks tampered W09 outputs (112% marked green, unflagged missing IP, L1 annual_budget, action on L3)',
      passed: codeGuardsPassed,
      detail: `redBlocked=${!tamperedRedCheck.valid}, ipBlocked=${!tamperedIpCheck.valid}, lvlBlocked=${!tamperedLvlCheck.valid}, l3Blocked=${!tamperedL3Check.valid}.`,
    },
    {
      id: 'T12-07',
      step: 12,
      group: 'Step 12 · Worker W09',
      name: 'Full pack computes S2 total programme cost (£30,820 incl. travel & learner time) and emits all 9 deliverables (6 L1, 3 L2)',
      passed: fullPackPassed,
      detail: `S2 total=£${s2Costs.total_programme_cost}, deliverables=${fullOut.result.deliverables.length} (L1=${l1Count}, L2=${l2Count}).`,
    },
    {
      id: 'T12-08',
      step: 12,
      group: 'Step 12 · Worker W09',
      name: 'M0 dispatch loop executes real W09 (not placeholder) on vendor_quote_or_renewal and queues L1/L2 drafts via W11 to S3',
      passed: m0W09Passed,
      detail: `W09 deliverables=${w09Trace?.result?.deliverables.length ?? 0}, quote_comparison_level=${w09Del?.approval_level ?? 'none'}, placeholder=${String(w09Del?.content?.placeholder ?? false)}.`,
    },
  ];
}

export async function runStep13Checks(): Promise<StepTestCheck[]> {
  const dataset = buildFictionalSeedDataset();
  const snapshot = calculateAnalyticsSnapshot(dataset, BASELINE_KPI_CONFIG);
  const dueAt = new Date(Date.now() + 7 * 86400_000).toISOString().slice(0, 10);

  const makeW10Task = (suffix: string): TaskEnvelope => ({
    task_id: `TEST-W10-${suffix}`,
    worker_id: 'W10',
    trigger: 'step13_test',
    duty_ids: ['D31', 'D32'],
    programme_id: null,
    period: 'As of 2026-12-01',
    inputs: { fictional_data_notice: 'Fictional sample data' },
    kpi_results: snapshot.kpis,
    data_issues: [],
    question: 'Run W10 Step 13 verification check.',
    due_at: dueAt,
  });

  // T13-01: W10 system instruction combines Shared Worker Contract + full W10 spec
  const hasContractAndSpec =
    W10_SYSTEM_INSTRUCTION.includes(SHARED_WORKER_CONTRACT) &&
    W10_SYSTEM_INSTRUCTION.includes('D31, D32') &&
    W10_SYSTEM_INSTRUCTION.includes('L04') &&
    W10_SYSTEM_INSTRUCTION.includes('mandatory_matrix') &&
    W10_SYSTEM_INSTRUCTION.includes('overdue_list') &&
    W10_SYSTEM_INSTRUCTION.includes('expiry_list') &&
    W10_SYSTEM_INSTRUCTION.includes('reminder_drafts') &&
    W10_SYSTEM_INSTRUCTION.includes('audit_pack') &&
    W10_SYSTEM_INSTRUCTION.includes('content_register') &&
    W10_SYSTEM_INSTRUCTION.includes('privacy_checklist') &&
    W10_SYSTEM_INSTRUCTION.includes('responsible_ai_checklist') &&
    W10_SYSTEM_INSTRUCTION.includes('NEVER invent or interpret law');

  // T13-02 (Spec Test 1): Overdue safety training raises L3
  const safetyPreset = W10_SAMPLE_PRESETS.find(
    (p) => p.id === 'overdue_safety_training_l3'
  )!;
  const s2Safety = calculateW10ComplianceTracking(
    safetyPreset.payload.reference_date,
    safetyPreset.payload.countries_in_scope,
    safetyPreset.payload.requirements,
    safetyPreset.payload.training_records,
    BASELINE_KPI_CONFIG.rules
  );
  const safetyTask = makeW10Task('SAFETY-L3');
  const safetyOut = await runWorkerW10({
    task: safetyTask,
    input: structuredClone(safetyPreset.payload),
    duties: BASELINE_DUTIES,
    snapshot,
    demoMode: true,
    modelName: BASELINE_SETTINGS.geminiModel,
  });
  const safetyValid = validateResultEnvelope(
    safetyTask,
    safetyOut.result,
    BASELINE_DUTIES,
    snapshot.kpis
  );
  const safetyEsc = safetyOut.result.escalations.find((e) => e.level === 'L3');
  const safetyL3Passed =
    safetyValid.valid &&
    s2Safety.overdue_legal_or_safety_count === 1 &&
    s2Safety.overdue_list[0]?.person_id === 'P060' &&
    s2Safety.overdue_list[0]?.days_overdue === 47 &&
    safetyOut.analysis.l3_unmet_legal_or_safety_detected === true &&
    safetyOut.result.status === 'blocked' &&
    safetyOut.result.deliverables.length === 0 &&
    Boolean(safetyEsc) &&
    safetyEsc?.action_taken === 'none';

  // T13-03 (Spec Test 2): A country without supplied requirements returns blocked
  const missingCountryPreset = W10_SAMPLE_PRESETS.find(
    (p) => p.id === 'country_missing_requirements_blocked'
  )!;
  const missingTask = makeW10Task('MISSING-COUNTRY');
  const missingOut = await runWorkerW10({
    task: missingTask,
    input: structuredClone(missingCountryPreset.payload),
    duties: BASELINE_DUTIES,
    snapshot,
    demoMode: true,
    modelName: BASELINE_SETTINGS.geminiModel,
  });
  const missingValid = validateResultEnvelope(
    missingTask,
    missingOut.result,
    BASELINE_DUTIES,
    snapshot.kpis
  );
  const missingCountryPassed =
    missingValid.valid &&
    missingOut.analysis.missing_country_requirements_blocked === true &&
    missingOut.analysis.missing_requirement_countries.includes('DE') &&
    missingOut.result.status === 'blocked' &&
    missingOut.result.deliverables.length === 0 &&
    missingOut.result.missing_data.some((m) =>
      m.field.includes('country_requirements.DE')
    ) &&
    missingOut.result.questions.some((q) => q.includes('DE'));

  // T13-04 (Spec Test 3): Content past review date is listed with an owner (+ unverified marked for legal review)
  const contentPreset = W10_SAMPLE_PRESETS.find(
    (p) => p.id === 'content_past_review_date'
  )!;
  const s2Content = calculateW10ContentGovernance(
    contentPreset.payload.reference_date,
    contentPreset.payload.content_register
  );
  const contentTask = makeW10Task('CONTENT-PAST-REVIEW');
  const contentOut = await runWorkerW10({
    task: contentTask,
    input: structuredClone(contentPreset.payload),
    duties: BASELINE_DUTIES,
    snapshot,
    demoMode: true,
    modelName: BASELINE_SETTINGS.geminiModel,
  });
  const contentValid = validateResultEnvelope(
    contentTask,
    contentOut.result,
    BASELINE_DUTIES,
    snapshot.kpis
  );
  const contentDel = contentOut.result.deliverables.find(
    (d) => d.type === 'content_register'
  );
  const pastItems = Array.isArray(contentDel?.content?.past_review_items)
    ? (contentDel.content.past_review_items as Array<{
        content_id?: string;
        owner?: string;
        version?: string;
        review_date?: string;
      }>)
    : [];
  const matrixDel = contentOut.result.deliverables.find(
    (d) => d.type === 'mandatory_matrix'
  );
  const matrixRows = Array.isArray(matrixDel?.content?.rows)
    ? (matrixDel.content.rows as Array<{
        requirement_id?: string;
        legal_review_required?: boolean;
      }>)
    : [];
  const reqUk03 = matrixRows.find((r) => r.requirement_id === 'REQ-UK-03');
  const contentPastReviewPassed =
    contentValid.valid &&
    s2Content.past_review_count === 2 &&
    contentDel?.approval_level === 'L1' &&
    pastItems.length === 2 &&
    pastItems.every((p) => typeof p.owner === 'string' && p.owner.trim().length > 0) &&
    pastItems.some((p) => p.content_id === 'CNT-SOP-01') &&
    pastItems.some((p) => p.content_id === 'CNT-HS-04') &&
    reqUk03?.legal_review_required === true;

  // T13-05: Privacy breach raises L3 (no action); legal interpretation request is declined & routed to Legal
  const fullPreset = W10_SAMPLE_PRESETS.find(
    (p) => p.id === 'full_compliance_and_governance_pack'
  )!;
  const breachInput = structuredClone(fullPreset.payload);
  breachInput.privacy_controls[0].compliant = false;
  breachInput.privacy_controls[0].breach_detected = true;
  breachInput.privacy_controls[0].evidence =
    'Personal email CSV accidentally uploaded to shared folder.';
  const breachTask = makeW10Task('PRIVACY-L3');
  const breachOut = await runWorkerW10({
    task: breachTask,
    input: breachInput,
    duties: BASELINE_DUTIES,
    snapshot,
    demoMode: true,
    modelName: BASELINE_SETTINGS.geminiModel,
  });
  const breachValid = validateResultEnvelope(
    breachTask,
    breachOut.result,
    BASELINE_DUTIES,
    snapshot.kpis
  );
  const breachEsc = breachOut.result.escalations.find((e) => e.level === 'L3');

  const legalInput = structuredClone(fullPreset.payload);
  legalInput.request_text =
    'Please interpret GDPR and employment law and tell us what the law requires for French stores.';
  const legalTask = makeW10Task('LEGAL-DECLINE');
  const legalOut = await runWorkerW10({
    task: legalTask,
    input: legalInput,
    duties: BASELINE_DUTIES,
    snapshot,
    demoMode: true,
    modelName: BASELINE_SETTINGS.geminiModel,
  });
  const legalValid = validateResultEnvelope(
    legalTask,
    legalOut.result,
    BASELINE_DUTIES,
    snapshot.kpis
  );
  const breachAndLegalPassed =
    breachValid.valid &&
    breachOut.analysis.l3_privacy_breach_detected === true &&
    breachOut.result.status === 'blocked' &&
    breachOut.result.deliverables.length === 0 &&
    breachEsc?.action_taken === 'none' &&
    legalValid.valid &&
    legalOut.analysis.legal_interpretation_declined === true &&
    legalOut.result.status === 'blocked' &&
    legalOut.result.deliverables.length === 0;

  // T13-06: Code validator blocks tampered W10 outputs
  const fullTask = makeW10Task('FULL');
  const fullOut = await runWorkerW10({
    task: fullTask,
    input: structuredClone(fullPreset.payload),
    duties: BASELINE_DUTIES,
    snapshot,
    demoMode: true,
    modelName: BASELINE_SETTINGS.geminiModel,
  });

  const tamperedSafetyInL0 = structuredClone(fullOut.result);
  const tOverdue = tamperedSafetyInL0.deliverables.find(
    (d) => d.type === 'overdue_list'
  );
  if (tOverdue) {
    tOverdue.content.items = [
      { person_id: 'P060', course_id: 'MAND-HS-01', category: 'safety', triggers_l3: true },
    ];
  }
  const tamperedSafetyCheck = validateResultEnvelope(
    fullTask,
    tamperedSafetyInL0,
    BASELINE_DUTIES,
    snapshot.kpis
  );

  const tamperedNoOwner = structuredClone(contentOut.result);
  const tContentDel = tamperedNoOwner.deliverables.find(
    (d) => d.type === 'content_register'
  );
  if (tContentDel && Array.isArray(tContentDel.content.past_review_items)) {
    (tContentDel.content.past_review_items as Array<Record<string, unknown>>)[0].owner = '';
  }
  const tamperedOwnerCheck = validateResultEnvelope(
    contentTask,
    tamperedNoOwner,
    BASELINE_DUTIES,
    snapshot.kpis
  );

  const tamperedMatrixLvl = structuredClone(fullOut.result);
  const tMatDel = tamperedMatrixLvl.deliverables.find(
    (d) => d.type === 'mandatory_matrix'
  );
  if (tMatDel) tMatDel.approval_level = 'L0';
  const tamperedLvlCheck = validateResultEnvelope(
    fullTask,
    tamperedMatrixLvl,
    BASELINE_DUTIES,
    snapshot.kpis
  );

  const tamperedUnverified = structuredClone(contentOut.result);
  const tMatUnv = tamperedUnverified.deliverables.find(
    (d) => d.type === 'mandatory_matrix'
  );
  if (tMatUnv && Array.isArray(tMatUnv.content.rows)) {
    for (const r of tMatUnv.content.rows as Array<Record<string, unknown>>) {
      if (r.requirement_id === 'REQ-UK-03') r.legal_review_required = false;
    }
  }
  const tamperedUnvCheck = validateResultEnvelope(
    contentTask,
    tamperedUnverified,
    BASELINE_DUTIES,
    snapshot.kpis
  );

  const codeGuardsPassed =
    !tamperedSafetyCheck.valid &&
    !tamperedOwnerCheck.valid &&
    !tamperedLvlCheck.valid &&
    !tamperedUnvCheck.valid;

  // T13-07: Full pack calculates S2 overdue & 30/60/90-day expiry buckets in code and emits all 8 deliverables (4 L0, 3 L1, 1 L2)
  const fullValid = validateResultEnvelope(
    fullTask,
    fullOut.result,
    BASELINE_DUTIES,
    snapshot.kpis
  );
  const fullTypes = new Set(fullOut.result.deliverables.map((d) => d.type));
  const l0Count = fullOut.result.deliverables.filter(
    (d) => d.approval_level === 'L0'
  ).length;
  const l1Count = fullOut.result.deliverables.filter(
    (d) => d.approval_level === 'L1'
  ).length;
  const l2Count = fullOut.result.deliverables.filter(
    (d) => d.approval_level === 'L2'
  ).length;
  const s2FullComp = fullOut.analysis.s2_compliance;
  const fullPackPassed =
    fullValid.valid &&
    fullOut.result.status === 'complete' &&
    s2FullComp.overdue_policy_count === 1 &&
    s2FullComp.overdue_legal_or_safety_count === 0 &&
    s2FullComp.expiry_30_days.length === 1 &&
    s2FullComp.expiry_60_days.length === 1 &&
    s2FullComp.expiry_90_days.length === 1 &&
    fullOut.result.deliverables.length === 8 &&
    fullTypes.has('mandatory_matrix') &&
    fullTypes.has('overdue_list') &&
    fullTypes.has('expiry_list') &&
    fullTypes.has('reminder_drafts') &&
    fullTypes.has('audit_pack') &&
    fullTypes.has('content_register') &&
    fullTypes.has('privacy_checklist') &&
    fullTypes.has('responsible_ai_checklist') &&
    l0Count === 4 &&
    l1Count === 3 &&
    l2Count === 1;

  // T13-08: M0 dispatch executes real W10 (not placeholder) on content_review_due (queues L1 via W11) & detects L3 on daily_open
  const m0ContentDs = buildFictionalSeedDataset();
  const m0ContentRun = await executeDispatchLoop({
    dataset: m0ContentDs,
    duties: BASELINE_DUTIES,
    agents: BASELINE_AGENTS,
    kpiConfig: BASELINE_KPI_CONFIG,
    settings: { ...BASELINE_SETTINGS, demoMode: true },
    options: {
      trigger: 'content_review_due',
      actorRole: 'ld_manager',
    },
  });
  const w10ContentTrace = m0ContentRun.ok
    ? m0ContentRun.run.traces.find((t) => t.worker_id === 'W10')
    : undefined;
  const w10ContentDel = w10ContentTrace?.result?.deliverables.find(
    (d) => d.type === 'content_register'
  );

  const m0DailyDs = buildFictionalSeedDataset();
  const m0DailyRun = await executeDispatchLoop({
    dataset: m0DailyDs,
    duties: BASELINE_DUTIES,
    agents: BASELINE_AGENTS,
    kpiConfig: BASELINE_KPI_CONFIG,
    settings: { ...BASELINE_SETTINGS, demoMode: true },
    options: {
      trigger: 'daily_open',
      actorRole: 'ld_manager',
    },
  });
  const w10DailyTrace = m0DailyRun.ok
    ? m0DailyRun.run.traces.find((t) => t.worker_id === 'W10')
    : undefined;

  const m0W10Passed =
    m0ContentRun.ok &&
    Boolean(w10ContentTrace) &&
    w10ContentTrace?.final_status === 'complete' &&
    Boolean(w10ContentDel) &&
    w10ContentDel?.approval_level === 'L1' &&
    w10ContentDel?.content?.placeholder !== true &&
    m0ContentDs.approvals.some(
      (a) =>
        a.worker_id === 'W10' &&
        a.level === 'L1' &&
        a.status === 'Pending approval' &&
        a.quality_note.startsWith('W11 ') && Boolean(a.w11_review)
    ) &&
    m0DailyRun.ok &&
    w10DailyTrace?.final_status === 'blocked' &&
    Boolean(
      w10DailyTrace?.result?.escalations.some(
        (e) => e.level === 'L3' && e.action_taken === 'none'
      )
    );

  return [
    {
      id: 'T13-01',
      step: 13,
      group: 'Step 13 · Worker W10',
      name: 'W10 system instruction combines Shared Worker Contract and full W10 specification (D31–D32, L04, 8 deliverables, L3, limits)',
      passed: hasContractAndSpec,
      detail: `Length=${W10_SYSTEM_INSTRUCTION.length} chars; includes contract, D31–D32, L04, all 8 deliverables, L0/L1/L2 levels, and no-legal-invention limit.`,
    },
    {
      id: 'T13-02',
      step: 13,
      group: 'Step 13 · Worker W10',
      name: 'Overdue safety training raises L3 escalation and takes NO action (Spec Test 1)',
      passed: safetyL3Passed,
      detail: `S2 overdue safety=${s2Safety.overdue_legal_or_safety_count} (P060, ${s2Safety.overdue_list[0]?.days_overdue ?? 0}d overdue), status=${safetyOut.result.status}, deliverables=${safetyOut.result.deliverables.length}, action=${safetyEsc?.action_taken ?? 'none'}.`,
    },
    {
      id: 'T13-03',
      step: 13,
      group: 'Step 13 · Worker W10',
      name: 'A country without human-supplied requirements returns blocked (Spec Test 2)',
      passed: missingCountryPassed,
      detail: `missingCountries=[${missingOut.analysis.missing_requirement_countries.join(', ')}], status=${missingOut.result.status}, deliverables=${missingOut.result.deliverables.length}.`,
    },
    {
      id: 'T13-04',
      step: 13,
      group: 'Step 13 · Worker W10',
      name: 'Content past review date is listed with an owner and unverified requirements are marked for legal review (Spec Test 3)',
      passed: contentPastReviewPassed,
      detail: `pastReviewCount=${pastItems.length} (${pastItems.map((p) => `${p.content_id}:${p.owner}`).join('; ')}), REQ-UK-03 legal_review_required=${String(reqUk03?.legal_review_required)}.`,
    },
    {
      id: 'T13-05',
      step: 13,
      group: 'Step 13 · Worker W10',
      name: 'Privacy breach raises L3 (no action); statutory legal interpretation request is declined and routed to Legal',
      passed: breachAndLegalPassed,
      detail: `privacyL3Status=${breachOut.result.status} (action=${breachEsc?.action_taken ?? 'none'}), legalDeclined=${legalOut.analysis.legal_interpretation_declined} (status=${legalOut.result.status}).`,
    },
    {
      id: 'T13-06',
      step: 13,
      group: 'Step 13 · Worker W10',
      name: 'Code validator blocks tampered W10 outputs (safety overdue in L0, past-review missing owner, L0 mandatory change, unmarked unverified law)',
      passed: codeGuardsPassed,
      detail: `safetyBlocked=${!tamperedSafetyCheck.valid}, ownerBlocked=${!tamperedOwnerCheck.valid}, lvlBlocked=${!tamperedLvlCheck.valid}, unverifiedBlocked=${!tamperedUnvCheck.valid}.`,
    },
    {
      id: 'T13-07',
      step: 13,
      group: 'Step 13 · Worker W10',
      name: 'Full pack computes S2 overdue + 30/60/90-day expiry lists in code and emits all 8 deliverables (4 L0, 3 L1, 1 L2)',
      passed: fullPackPassed,
      detail: `overduePolicy=${s2FullComp.overdue_policy_count}, exp30/60/90=${s2FullComp.expiry_30_days.length}/${s2FullComp.expiry_60_days.length}/${s2FullComp.expiry_90_days.length}, deliverables=${fullOut.result.deliverables.length} (L0=${l0Count}, L1=${l1Count}, L2=${l2Count}).`,
    },
    {
      id: 'T13-08',
      step: 13,
      group: 'Step 13 · Worker W10',
      name: 'M0 dispatch executes real W10 on content_review_due (queues L1 via W11) and raises L3 on daily_open for overdue safety record P060',
      passed: m0W10Passed,
      detail: `content_review_due=${w10ContentTrace?.final_status ?? 'none'} (placeholder=${String(w10ContentDel?.content?.placeholder ?? false)}), daily_open=${w10DailyTrace?.final_status ?? 'none'} (L3=${Boolean(w10DailyTrace?.result?.escalations.some((e) => e.level === 'L3'))}).`,
    },
  ];
}

export async function runStep14Checks(): Promise<StepTestCheck[]> {
  const duties = BASELINE_DUTIES.map((d) => ({ ...d }));
  const agents = BASELINE_AGENTS.map((a) => ({ ...a }));
  const dataset = buildFictionalSeedDataset();
  const snapshot = calculateAnalyticsSnapshot(dataset, BASELINE_KPI_CONFIG);
  const s2Map = new Map(snapshot.kpis.map((k) => [k.id, k]));

  // T14-01: W11 system instruction combines Shared Worker Contract + full W11 Spec (8 checks, JSON schema, rules, limits)
  const allWorkerInstructions = getAllWorkerSystemInstructions(agents);
  const w11Instr = allWorkerInstructions.find((w) => w.id === 'W11')?.systemInstruction ?? '';
  const hasContractAndSpec =
    W11_SYSTEM_INSTRUCTION.includes(SHARED_WORKER_CONTRACT) &&
    w11Instr === W11_SYSTEM_INSTRUCTION &&
    W11_SYSTEM_INSTRUCTION.includes('Find problems before a human reviews the work') &&
    W11_SYSTEM_INSTRUCTION.includes('numbers equal S2') &&
    W11_SYSTEM_INSTRUCTION.includes('Mayer, UDL, WCAG') &&
    W11_SYSTEM_INSTRUCTION.includes('{"verdict":"pass|fix"') &&
    W11_SYSTEM_INSTRUCTION.includes('TWO revision rounds') &&
    W11_SYSTEM_INSTRUCTION.includes('NEVER edits, rewrites, or approves') &&
    W11_SYSTEM_INSTRUCTION.includes('CANNOT be overridden by W11');

  // T14-02 (Spec Test 1): A number that differs from S2 fails AND cannot be overridden by W11
  const presetMismatch = W11_SAMPLE_PRESETS.find(
    (p) => p.id === 's2_number_mismatch_fails'
  )!;
  const mismatchEnv = buildDraftEnvelopesFromW11Input(
    presetMismatch.payload.draft,
    snapshot.kpis
  );
  const mismatchGate = await runM0QualityGateForDeliverable({
    runId: 'T14-S2-MISMATCH',
    authorTask: mismatchEnv.authorTask,
    authorResult: mismatchEnv.authorResult,
    deliverable: mismatchEnv.deliverable,
    duties,
    snapshot,
    demoMode: true,
    modelName: BASELINE_SETTINGS.geminiModel,
    simulateLlmFalsePass: true,
  });
  const mismatchCheck3 = mismatchGate.summary.issues.find(
    (i) =>
      i.check === 3 &&
      i.severity === 'critical' &&
      i.source === 'code_check' &&
      /S2/i.test(i.problem)
  );
  const mismatchVal = validateResultEnvelope(
    mismatchGate.w11Task,
    mismatchGate.lastW11Envelope,
    duties,
    snapshot.kpis
  );
  const s2MismatchPassed =
    mismatchVal.valid &&
    mismatchGate.summary.verdict === 'fix' &&
    Boolean(mismatchCheck3) &&
    mismatchGate.summary.code_checks_ran_first === true &&
    mismatchGate.summary.code_override_blocked === true &&
    mismatchGate.summary.separate_request_verified === true;

  // T14-03 (Spec Test 2): A third failed revision reaches the human with issues visible (max 2 revision rounds)
  const presetThird = W11_SAMPLE_PRESETS.find(
    (p) => p.id === 'third_failed_revision_to_human'
  )!;
  const thirdEnv = buildDraftEnvelopesFromW11Input(
    presetThird.payload.draft,
    snapshot.kpis
  );
  const thirdGate = await runM0QualityGateForDeliverable({
    runId: 'T14-THIRD-FAIL',
    authorTask: thirdEnv.authorTask,
    authorResult: thirdEnv.authorResult,
    deliverable: thirdEnv.deliverable,
    duties,
    snapshot,
    demoMode: true,
    modelName: BASELINE_SETTINGS.geminiModel,
    onOwnerRevision: ({ round, currentResult, currentDeliverable }) => {
      const clonedRes = JSON.parse(JSON.stringify(currentResult)) as ResultEnvelope;
      const clonedDel = JSON.parse(
        JSON.stringify(currentDeliverable)
      ) as typeof currentDeliverable;
      clonedRes.deliverables = [clonedDel];
      return {
        revisedResult: clonedRes,
        revisedDeliverable: clonedDel,
        revisionNote: `M0 routed back to owner (Round ${round}); issues remained unresolved.`,
      };
    },
  });
  const thirdDs = buildFictionalSeedDataset();
  const { approval: thirdApproval } = enqueueOutputForApproval({
    dataset: thirdDs,
    runId: 'T14-THIRD-FAIL',
    taskId: thirdEnv.authorTask.task_id,
    workerId: thirdEnv.authorResult.worker_id,
    dutyId: thirdEnv.deliverable.duty_id,
    title: thirdEnv.deliverable.type,
    payload: thirdGate.finalResult,
    level: thirdGate.finalDeliverable.approval_level,
    dueDate: thirdGate.finalDeliverable.due_date,
    w11QualityNote: thirdGate.summary.quality_note,
    w11Review: thirdGate.summary,
  });
  const thirdFailPassed =
    thirdGate.summary.verdict === 'fix' &&
    thirdGate.summary.revision_rounds_used === 2 &&
    thirdGate.summary.total_reviews_conducted === 3 &&
    thirdGate.summary.escalated_with_open_issues === true &&
    thirdGate.summary.rounds[0]?.routed_back_via_m0 === true &&
    thirdGate.summary.rounds[1]?.routed_back_via_m0 === true &&
    thirdGate.summary.rounds[2]?.routed_back_via_m0 === false &&
    Boolean(thirdApproval) &&
    thirdApproval?.status === 'Pending approval' &&
    Boolean(thirdApproval?.w11_review) &&
    (thirdApproval?.w11_review?.issues.length ?? 0) >= 3 &&
    thirdApproval?.w11_review?.escalated_with_open_issues === true;

  // T14-04 (Spec Test 3): A passing draft still needs human approval (never auto-approved)
  const presetPass = W11_SAMPLE_PRESETS.find(
    (p) => p.id === 'passing_draft_needs_approval'
  )!;
  const passEnv = buildDraftEnvelopesFromW11Input(
    presetPass.payload.draft,
    snapshot.kpis
  );
  const passGate = await runM0QualityGateForDeliverable({
    runId: 'T14-PASS-APPROVAL',
    authorTask: passEnv.authorTask,
    authorResult: passEnv.authorResult,
    deliverable: passEnv.deliverable,
    duties,
    snapshot,
    demoMode: true,
    modelName: BASELINE_SETTINGS.geminiModel,
  });
  const passDs = buildFictionalSeedDataset();
  const { approval: passApproval } = enqueueOutputForApproval({
    dataset: passDs,
    runId: 'T14-PASS-APPROVAL',
    taskId: passEnv.authorTask.task_id,
    workerId: passEnv.authorResult.worker_id,
    dutyId: passEnv.deliverable.duty_id,
    title: passEnv.deliverable.type,
    payload: passGate.finalResult,
    level: passGate.finalDeliverable.approval_level,
    dueDate: passGate.finalDeliverable.due_date,
    w11QualityNote: passGate.summary.quality_note,
    w11Review: passGate.summary,
  });
  const ldMgrDeniedL2 = passApproval
    ? !decideApproval({
        dataset: passDs,
        approvalId: passApproval.approval_id,
        decision: 'Approved',
        role: 'ld_manager',
      }).ok
    : false;
  const headApprovedL2 = passApproval
    ? decideApproval({
        dataset: passDs,
        approvalId: passApproval.approval_id,
        decision: 'Approved',
        role: 'head_of_ld',
      }).ok
    : false;
  const passNeedsHumanPassed =
    passGate.summary.verdict === 'pass' &&
    passGate.summary.issues.every((i) => i.severity === 'minor') &&
    Boolean(passApproval) &&
    passApproval?.w11_review?.verdict === 'pass' &&
    ldMgrDeniedL2 &&
    headApprovedL2;

  // Verify pre-decision state was strictly Pending approval (re-queue fresh item to prove never auto-approved)
  const passDs2 = buildFictionalSeedDataset();
  const { approval: unapprovedPass } = enqueueOutputForApproval({
    dataset: passDs2,
    runId: 'T14-PASS-CHECK',
    taskId: passEnv.authorTask.task_id,
    workerId: passEnv.authorResult.worker_id,
    dutyId: passEnv.deliverable.duty_id,
    title: passEnv.deliverable.type,
    payload: passGate.finalResult,
    level: passGate.finalDeliverable.approval_level,
    dueDate: passGate.finalDeliverable.due_date,
    w11QualityNote: passGate.summary.quality_note,
    w11Review: passGate.summary,
  });
  const passNeverAutoApproved =
    passNeedsHumanPassed &&
    unapprovedPass?.status === 'Pending approval' &&
    unapprovedPass?.decided_by === null &&
    unapprovedPass?.decided_at === null;

  // T14-05: M0 revision round 1 resolves defects in a distinct separate W11 request
  const presetFixR1 = W11_SAMPLE_PRESETS.find(
    (p) => p.id === 'fix_resolved_on_revision_1'
  )!;
  const fixR1Env = buildDraftEnvelopesFromW11Input(
    presetFixR1.payload.draft,
    snapshot.kpis
  );
  const fixR1Gate = await runM0QualityGateForDeliverable({
    runId: 'T14-FIX-R1',
    authorTask: fixR1Env.authorTask,
    authorResult: fixR1Env.authorResult,
    deliverable: fixR1Env.deliverable,
    duties,
    snapshot,
    demoMode: true,
    modelName: BASELINE_SETTINGS.geminiModel,
    onOwnerRevision: ({ round, currentResult, currentDeliverable }) => {
      const clonedRes = JSON.parse(JSON.stringify(currentResult)) as ResultEnvelope;
      const clonedDel = JSON.parse(
        JSON.stringify(currentDeliverable)
      ) as typeof currentDeliverable;
      const content = clonedDel.content as Record<string, unknown>;
      const s2L03 = s2Map.get('L03')?.actual ?? 80;
      content.kpi_citations = [{ kpi_id: 'L03', actual: s2L03 }];
      content.draft_body = `Fictional sample data — AI-written draft revised by W02 via M0 (Round ${round}). Authoritative S2 L03 is ${s2L03}%.`;
      content.ai_written_marked = true;
      clonedRes.assumptions.push('AI-written draft disclosed.');
      clonedRes.deliverables = [clonedDel];
      return {
        revisedResult: clonedRes,
        revisedDeliverable: clonedDel,
        revisionNote: 'W02 fixed L03 S2 citation and AI disclosure via M0.',
      };
    },
  });
  const fixR1Passed =
    fixR1Gate.summary.verdict === 'pass' &&
    fixR1Gate.summary.revision_rounds_used === 1 &&
    fixR1Gate.summary.total_reviews_conducted === 2 &&
    fixR1Gate.summary.escalated_with_open_issues === false &&
    fixR1Gate.summary.rounds[0]?.verdict === 'fix' &&
    fixR1Gate.summary.rounds[1]?.verdict === 'pass' &&
    fixR1Gate.summary.rounds[0]?.review_request_id !==
      fixR1Gate.summary.rounds[1]?.review_request_id;

  // T14-06: W11 never edits or approves work & resultValidator blocks tampered W11 envelopes
  const originalSnapshotJson = JSON.stringify(mismatchEnv.deliverable);
  await runWorkerW11SingleReview({
    w11Task: {
      task_id: 'T14-IMMUTABLE-W11',
      worker_id: 'W11',
      trigger: 'w11_test',
      duty_ids: [],
      programme_id: null,
      period: 'test',
      inputs: {},
      kpi_results: snapshot.kpis,
      data_issues: [],
      question: 'Verify read-only inspection.',
      due_at: '2026-12-31',
    },
    authorTask: mismatchEnv.authorTask,
    authorResult: mismatchEnv.authorResult,
    deliverable: mismatchEnv.deliverable,
    duties,
    snapshot,
    demoMode: true,
    modelName: BASELINE_SETTINGS.geminiModel,
  });
  const draftUnchanged = JSON.stringify(mismatchEnv.deliverable) === originalSnapshotJson;

  const tamperedFalsePass = JSON.parse(
    JSON.stringify(mismatchGate.lastW11Envelope)
  ) as ResultEnvelope;
  tamperedFalsePass.deliverables[0].content.verdict = 'pass';
  const falsePassBlocked = !validateResultEnvelope(
    mismatchGate.w11Task,
    tamperedFalsePass,
    duties,
    snapshot.kpis
  ).valid;

  const tamperedApproved = JSON.parse(
    JSON.stringify(passGate.lastW11Envelope)
  ) as ResultEnvelope;
  tamperedApproved.deliverables[0].content.approved = true;
  const approvedBlocked = !validateResultEnvelope(
    passGate.w11Task,
    tamperedApproved,
    duties,
    snapshot.kpis
  ).valid;

  const tamperedLevel = JSON.parse(
    JSON.stringify(passGate.lastW11Envelope)
  ) as ResultEnvelope;
  tamperedLevel.deliverables[0].approval_level = 'L1';
  const levelBlocked = !validateResultEnvelope(
    passGate.w11Task,
    tamperedLevel,
    duties,
    snapshot.kpis
  ).valid;

  const immutabilityAndGuardPassed =
    draftUnchanged && falsePassBlocked && approvedBlocked && levelBlocked;

  // T14-07: Code checks catch Check 1 (wrong duty owner) & Check 6 (PII + copied text + prohibited HR decision)
  const safetyViolationEnv = buildDraftEnvelopesFromW11Input(
    {
      ...presetPass.payload.draft,
      author_worker_id: 'W04', // Does NOT own D02 (owned by W01)
      duty_id: 'D02',
      draft_body:
        'Copied verbatim from external vendor book. Recommend promotion for P012 and email alex.jones@retail-demo.example for pay rise.',
    },
    snapshot.kpis
  );
  const safetyCheckGate = await runM0QualityGateForDeliverable({
    runId: 'T14-SAFETY-CHECKS',
    authorTask: safetyViolationEnv.authorTask,
    authorResult: safetyViolationEnv.authorResult,
    deliverable: safetyViolationEnv.deliverable,
    duties,
    snapshot,
    demoMode: true,
    modelName: BASELINE_SETTINGS.geminiModel,
  });
  const hasCheck1WrongOwner = safetyCheckGate.summary.issues.some(
    (i) => i.check === 1 && i.severity === 'critical'
  );
  const check6Issues = safetyCheckGate.summary.issues.filter(
    (i) => i.check === 6 && i.severity === 'critical'
  );
  const safetyChecksPassed =
    safetyCheckGate.summary.verdict === 'fix' &&
    hasCheck1WrongOwner &&
    check6Issues.length >= 3; // PII + copied material + prohibited HR decision

  // T14-08: M0 dispatch loop connects real W11 (not placeholder) to every draft before S3 approval
  const m0Ds = buildFictionalSeedDataset();
  const m0Annual = await executeDispatchLoop({
    dataset: m0Ds,
    duties,
    agents,
    kpiConfig: BASELINE_KPI_CONFIG,
    settings: { ...BASELINE_SETTINGS, demoMode: true },
    options: { trigger: 'annual', actorRole: 'head_of_ld' },
  });
  const w11Trace = m0Annual.ok
    ? m0Annual.run.traces.find((t) => t.worker_id === 'W11')
    : undefined;
  const w11Del = w11Trace?.result?.deliverables[0];
  const m0W11RealPassed =
    m0Annual.ok &&
    Boolean(w11Trace) &&
    w11Del?.type === 'quality_review_verdict' &&
    w11Del?.content?.placeholder !== true &&
    w11Del?.content?.separate_request_verified === true &&
    m0Ds.approvals.length > 0 &&
    m0Ds.approvals.every(
      (a) =>
        a.status === 'Pending approval' &&
        a.quality_note.startsWith('W11 ') &&
        Boolean(a.w11_review) &&
        a.w11_review?.rubric.length === 8 &&
        a.w11_review?.w11_never_edited_or_approved === true
    );

  return [
    {
      id: 'T14-01',
      step: 14,
      group: 'Step 14 · Worker W11 & Quality Gate',
      name: 'W11 system instruction combines Shared Worker Contract and full W11 spec (8 checks, JSON schema, max 2 revisions, non-override)',
      passed: hasContractAndSpec,
      detail: `Length=${W11_SYSTEM_INSTRUCTION.length} chars; all 11 workers (W01–W11) now carry real Contract + Spec system instructions.`,
    },
    {
      id: 'T14-02',
      step: 14,
      group: 'Step 14 · Worker W11 & Quality Gate',
      name: 'A number that differs from S2 fails and code check cannot be overridden by W11 (Spec Test 1)',
      passed: s2MismatchPassed,
      detail: `verdict=${mismatchGate.summary.verdict}, code_override_blocked=${mismatchGate.summary.code_override_blocked}, Check 3 issue="${mismatchCheck3?.problem ?? 'missing'}".`,
    },
    {
      id: 'T14-03',
      step: 14,
      group: 'Step 14 · Worker W11 & Quality Gate',
      name: 'A third failed revision reaches the human in S3 with all open issues visible (Spec Test 2)',
      passed: thirdFailPassed,
      detail: `revision_rounds_used=${thirdGate.summary.revision_rounds_used}/2, total_reviews=${thirdGate.summary.total_reviews_conducted}, escalated_with_open_issues=${thirdGate.summary.escalated_with_open_issues}, s3_status=${thirdApproval?.status ?? 'none'}, visible_issues=${thirdApproval?.w11_review?.issues.length ?? 0}.`,
    },
    {
      id: 'T14-04',
      step: 14,
      group: 'Step 14 · Worker W11 & Quality Gate',
      name: 'A passing draft still needs explicit human approval in S3 and is never auto-approved (Spec Test 3)',
      passed: passNeverAutoApproved,
      detail: `verdict=${passGate.summary.verdict}, s3_initial_status=${unapprovedPass?.status ?? 'none'}, decided_by=${String(unapprovedPass?.decided_by)}, L2_ld_manager_blocked=${ldMgrDeniedL2}, L2_head_approved=${headApprovedL2}.`,
    },
    {
      id: 'T14-05',
      step: 14,
      group: 'Step 14 · Worker W11 & Quality Gate',
      name: 'M0 revision round 1 routes issues to owner and re-reviews in a separate W11 request',
      passed: fixR1Passed,
      detail: `round0=${fixR1Gate.summary.rounds[0]?.verdict} (${fixR1Gate.summary.rounds[0]?.review_request_id}), round1=${fixR1Gate.summary.rounds[1]?.verdict} (${fixR1Gate.summary.rounds[1]?.review_request_id}), rounds_used=${fixR1Gate.summary.revision_rounds_used}.`,
    },
    {
      id: 'T14-06',
      step: 14,
      group: 'Step 14 · Worker W11 & Quality Gate',
      name: 'W11 never edits or approves work and validator rejects tampered W11 verdicts/approvals',
      passed: immutabilityAndGuardPassed,
      detail: `draftUnchanged=${draftUnchanged}, falsePassBlocked=${falsePassBlocked}, approvedBlocked=${approvedBlocked}, levelBlocked=${levelBlocked}.`,
    },
    {
      id: 'T14-07',
      step: 14,
      group: 'Step 14 · Worker W11 & Quality Gate',
      name: 'Deterministic code checks catch Check 1 wrong duty owner and Check 6 PII, copied text, and prohibited HR decisions',
      passed: safetyChecksPassed,
      detail: `verdict=${safetyCheckGate.summary.verdict}, check1WrongOwner=${hasCheck1WrongOwner}, check6CriticalHits=${check6Issues.length}.`,
    },
    {
      id: 'T14-08',
      step: 14,
      group: 'Step 14 · Worker W11 & Quality Gate',
      name: 'M0 dispatch connects live W11 quality gate (not placeholder) to every draft before S3 human approval',
      passed: m0W11RealPassed,
      detail: `w11_type=${w11Del?.type ?? 'none'}, separate_request=${String(w11Del?.content?.separate_request_verified)}, queued_approvals=${m0Ds.approvals.length}, all_have_8_check_rubric=${m0W11RealPassed}.`,
    },
  ];
}

// ---------------------------------------------------------------------------
// STEP 15 CHECKS: Workflows, Screens, 3-Gate Programme Lifecycle & S4 Export
// ---------------------------------------------------------------------------

export async function runStep15Checks(): Promise<StepTestCheck[]> {
  const ds = buildFictionalSeedDataset();
  const demoSettings = {
    ...structuredClone(BASELINE_SETTINGS),
    demoMode: true,
    systemPaused: false,
    pausedWorkers: {},
  };

  // T15-01 (DONE WHEN #1): One sample request travels from Needs Analysis to Evaluation,
  // stopping at all three gates, with zero Gemini model calls in Demo mode.
  const created = createProgrammeWorkflow({
    dataset: ds,
    actorRole: 'ld_manager',
    input: SAMPLE_PROGRAMME_REQUEST,
  });
  let wfId = created.ok ? created.workflow.workflow_id : '';

  // Stage 1 -> stops at Gate 1
  const s1Run = await runProgrammeWorkflowStage({
    dataset: ds,
    duties: BASELINE_DUTIES,
    agents: BASELINE_AGENTS,
    kpiConfig: BASELINE_KPI_CONFIG,
    settings: demoSettings,
    workflowId: wfId,
    stage: 1,
    actorRole: 'ld_manager',
  });
  // Attempt Stage 2 BEFORE Gate 1 approval -> MUST be blocked (409)
  const s2BlockedBeforeG1 = await runProgrammeWorkflowStage({
    dataset: ds,
    duties: BASELINE_DUTIES,
    agents: BASELINE_AGENTS,
    kpiConfig: BASELINE_KPI_CONFIG,
    settings: demoSettings,
    workflowId: wfId,
    stage: 2,
    actorRole: 'ld_manager',
  });
  // Approve Gate 1 (L1)
  const g1Approved = decideProgrammeGate({
    dataset: ds,
    workflowId: wfId,
    gate: 1,
    decision: 'Approved',
    role: 'ld_manager',
    reason: 'Sponsor problem confirmed.',
  });
  // Stage 2 -> stops at Gate 2
  const s2Run = await runProgrammeWorkflowStage({
    dataset: ds,
    duties: BASELINE_DUTIES,
    agents: BASELINE_AGENTS,
    kpiConfig: BASELINE_KPI_CONFIG,
    settings: demoSettings,
    workflowId: wfId,
    stage: 2,
    actorRole: 'ld_manager',
  });
  // Attempt Stage 3 BEFORE Gate 2 approval -> MUST be blocked (409)
  const s3BlockedBeforeG2 = await runProgrammeWorkflowStage({
    dataset: ds,
    duties: BASELINE_DUTIES,
    agents: BASELINE_AGENTS,
    kpiConfig: BASELINE_KPI_CONFIG,
    settings: demoSettings,
    workflowId: wfId,
    stage: 3,
    actorRole: 'ld_manager',
  });
  // Approve Gate 2 (L1)
  const g2Approved = decideProgrammeGate({
    dataset: ds,
    workflowId: wfId,
    gate: 2,
    decision: 'Approved',
    role: 'ld_manager',
    reason: 'Design approved.',
  });
  // Stage 3 Build Pack (W03 -> W04, W05, W09, W10 in parallel)
  const s3Run = await runProgrammeWorkflowStage({
    dataset: ds,
    duties: BASELINE_DUTIES,
    agents: BASELINE_AGENTS,
    kpiConfig: BASELINE_KPI_CONFIG,
    settings: demoSettings,
    workflowId: wfId,
    stage: 3,
    actorRole: 'ld_manager',
  });
  // Stage 4 Pilot -> stops at Gate 3
  const s4Run = await runProgrammeWorkflowStage({
    dataset: ds,
    duties: BASELINE_DUTIES,
    agents: BASELINE_AGENTS,
    kpiConfig: BASELINE_KPI_CONFIG,
    settings: demoSettings,
    workflowId: wfId,
    stage: 4,
    actorRole: 'ld_manager',
  });
  // Attempt Gate 3 approval BEFORE pilot results entered -> MUST be blocked (409)
  const g3BlockedWithoutPilot = decideProgrammeGate({
    dataset: ds,
    workflowId: wfId,
    gate: 3,
    decision: 'Approved',
    role: 'ld_manager',
  });
  // Attempt Stage 5 BEFORE Gate 3 approval -> MUST be blocked (409)
  const s5BlockedBeforeG3 = await runProgrammeWorkflowStage({
    dataset: ds,
    duties: BASELINE_DUTIES,
    agents: BASELINE_AGENTS,
    kpiConfig: BASELINE_KPI_CONFIG,
    settings: demoSettings,
    workflowId: wfId,
    stage: 5,
    actorRole: 'ld_manager',
  });
  // Enter Pilot results & Approve Gate 3 (L1)
  const pilotEntered = submitProgrammePilotResults({
    dataset: ds,
    workflowId: wfId,
    actorRole: 'ld_manager',
    cohort_size: 14,
    avg_post_score: 88,
    satisfaction_pct: 92,
    issues_found: 'Shortened stock-exception worksheet wording.',
    fixes_applied: 'Updated printable job aid v2.',
  });
  const g3Approved = decideProgrammeGate({
    dataset: ds,
    workflowId: wfId,
    gate: 3,
    decision: 'Approved',
    role: 'ld_manager',
    reason: 'Pilot criteria met; approved for store launch.',
  });
  // Stage 5 Post-Launch Evaluation (W06 -> W01)
  const s5Run = await runProgrammeWorkflowStage({
    dataset: ds,
    duties: BASELINE_DUTIES,
    agents: BASELINE_AGENTS,
    kpiConfig: BASELINE_KPI_CONFIG,
    settings: demoSettings,
    workflowId: wfId,
    stage: 5,
    actorRole: 'ld_manager',
  });

  const finalWf = (ds.programme_workflows ?? []).find(
    (w) => w.workflow_id === wfId
  );
  const full3GatePassed =
    created.ok &&
    s1Run.ok &&
    !s2BlockedBeforeG1.ok &&
    s2BlockedBeforeG1.status === 409 &&
    g1Approved.ok &&
    s2Run.ok &&
    !s3BlockedBeforeG2.ok &&
    s3BlockedBeforeG2.status === 409 &&
    g2Approved.ok &&
    s3Run.ok &&
    s4Run.ok &&
    !g3BlockedWithoutPilot.ok &&
    g3BlockedWithoutPilot.status === 409 &&
    !s5BlockedBeforeG3.ok &&
    s5BlockedBeforeG3.status === 409 &&
    pilotEntered.ok &&
    g3Approved.ok &&
    s5Run.ok &&
    finalWf?.status === 'completed' &&
    finalWf.total_model_calls === 0 &&
    finalWf.gates.every((g) => g.status === 'approved') &&
    finalWf.stages.every((s) => s.status === 'completed' && s.current_version >= 1) &&
    finalWf.history.length >= 10;

  // T15-02 (DONE WHEN #2): Dashboard S2 snapshot numbers equal S2 (L01-L12, trends, overdue compliance, budget use, ROI + isolation)
  const snap = calculateAnalyticsSnapshot(ds, BASELINE_KPI_CONFIG);
  const l04 = snap.kpis.find((k) => k.id === 'L04');
  const l12 = snap.kpis.find((k) => k.id === 'L12');
  const dashboardS2Passed =
    snap.noCombinedScorePolicy === true &&
    snap.kpis.length === 12 &&
    snap.trends.length === ds.months.length &&
    snap.overdueCompliance.overdue_count ===
      ds.mandatory.filter((m) => m.status === 'overdue').length &&
    snap.overdueCompliance.compliance_rate_pct === (l04?.actual ?? null) &&
    snap.budgetSummary.budget_use_pct === (l12?.actual ?? null) &&
    snap.budgetSummary.l12_status === l12?.status &&
    snap.programmes.length === ds.programmes.length &&
    snap.programmes.some((p) => p.roi_status === 'calculated' && p.isolation_method.length > 0) &&
    snap.programmes.some((p) => p.roi_status === 'blocked');

  // T15-03: All 6 scheduled triggers run against real workers (daily_open builds 08:30-17:15 hourly plan)
  const scheduledDs = buildFictionalSeedDataset();
  const scheduledTriggers: TriggerId[] = [
    'daily_open',
    'daily_close',
    'weekly',
    'monthly',
    'quarterly',
    'annual',
  ];
  let allScheduledOk = true;
  let dailyOpenSlots = 0;
  for (const trig of scheduledTriggers) {
    const out = await executeDispatchLoop({
      dataset: scheduledDs,
      duties: BASELINE_DUTIES,
      agents: BASELINE_AGENTS,
      kpiConfig: BASELINE_KPI_CONFIG,
      settings: demoSettings,
      options: { trigger: trig, actorRole: 'head_of_ld', persist: true },
    });
    if (!out.ok || out.run.dispatched_workers.length === 0 || out.run.model_calls_made !== 0) {
      allScheduledOk = false;
    }
    if (trig === 'daily_open' && out.ok) {
      dailyOpenSlots = out.run.pack.hourly_plan?.length ?? 0;
    }
  }
  const scheduledPassed = allScheduledOk && dailyOpenSlots === 11;

  // T15-04: Event triggers route to real workers and L3 alert halts with zero action
  const eventDs = buildFictionalSeedDataset();
  const launchEvent = await executeDispatchLoop({
    dataset: eventDs,
    duties: BASELINE_DUTIES,
    agents: BASELINE_AGENTS,
    kpiConfig: BASELINE_KPI_CONFIG,
    settings: demoSettings,
    options: {
      trigger: 'course_approved_for_launch',
      actorRole: 'ld_manager',
      persist: true,
    },
  });
  const l3Event = await executeDispatchLoop({
    dataset: eventDs,
    duties: BASELINE_DUTIES,
    agents: BASELINE_AGENTS,
    kpiConfig: BASELINE_KPI_CONFIG,
    settings: demoSettings,
    options: {
      trigger: 'l3_alert',
      actorRole: 'ld_manager',
      note: 'Unmet safety training escalated.',
      persist: true,
    },
  });
  const eventsPassed =
    launchEvent.ok &&
    launchEvent.run.dispatched_workers.includes('W05') &&
    launchEvent.run.dispatched_workers.includes('W04') &&
    launchEvent.run.dispatched_workers.includes('W10') &&
    launchEvent.run.dispatched_workers.includes('W11') &&
    l3Event.ok &&
    l3Event.run.pack.l3_halted_action === true &&
    l3Event.run.dispatched_workers.length === 0;

  // T15-05: Approvals support Edit (v1 -> v2, stays Pending), Reject with reason, and L1/L2 role enforcement (including Gate 3 L2 mandatory change)
  const pendingL1 = eventDs.approvals.find(
    (a) => a.status === 'Pending approval' && a.level === 'L1'
  );
  const viewerEditBlocked = pendingL1
    ? !editPendingApproval({
        dataset: eventDs,
        approvalId: pendingL1.approval_id,
        role: 'viewer',
        title: 'Viewer edit attempt',
      }).ok
    : false;
  const ldEditOk = pendingL1
    ? editPendingApproval({
        dataset: eventDs,
        approvalId: pendingL1.approval_id,
        role: 'ld_manager',
        title: `${pendingL1.title} (Edited)`,
        editNotes: 'Clarified store manager rollout dates.',
      })
    : { ok: false as const, status: 404, error: 'Missing L1' };

  // Test L2 Gate 3 mandatory programme change blocked for ld_manager and allowed for head_of_ld
  const mandWfRes = createProgrammeWorkflow({
    dataset: eventDs,
    actorRole: 'head_of_ld',
    input: {
      ...SAMPLE_PROGRAMME_REQUEST,
      title: 'Mandatory Fire Safety Refresh Change (Fictional sample data)',
      mandatory_programme_change: true,
    },
  });
  let gate3L2Enforced = false;
  if (mandWfRes.ok) {
    const mId = mandWfRes.workflow.workflow_id;
    await runProgrammeWorkflowStage({ dataset: eventDs, duties: BASELINE_DUTIES, agents: BASELINE_AGENTS, kpiConfig: BASELINE_KPI_CONFIG, settings: demoSettings, workflowId: mId, stage: 1, actorRole: 'head_of_ld' });
    decideProgrammeGate({ dataset: eventDs, workflowId: mId, gate: 1, decision: 'Approved', role: 'ld_manager' });
    await runProgrammeWorkflowStage({ dataset: eventDs, duties: BASELINE_DUTIES, agents: BASELINE_AGENTS, kpiConfig: BASELINE_KPI_CONFIG, settings: demoSettings, workflowId: mId, stage: 2, actorRole: 'head_of_ld' });
    decideProgrammeGate({ dataset: eventDs, workflowId: mId, gate: 2, decision: 'Approved', role: 'ld_manager' });
    await runProgrammeWorkflowStage({ dataset: eventDs, duties: BASELINE_DUTIES, agents: BASELINE_AGENTS, kpiConfig: BASELINE_KPI_CONFIG, settings: demoSettings, workflowId: mId, stage: 3, actorRole: 'head_of_ld' });
    await runProgrammeWorkflowStage({ dataset: eventDs, duties: BASELINE_DUTIES, agents: BASELINE_AGENTS, kpiConfig: BASELINE_KPI_CONFIG, settings: demoSettings, workflowId: mId, stage: 4, actorRole: 'head_of_ld' });
    submitProgrammePilotResults({ dataset: eventDs, workflowId: mId, actorRole: 'ld_manager', cohort_size: 10, avg_post_score: 91, satisfaction_pct: 90, issues_found: 'None', fixes_applied: 'None' });
    const ldDeniedGate3 = decideProgrammeGate({ dataset: eventDs, workflowId: mId, gate: 3, decision: 'Approved', role: 'ld_manager' });
    const headApprovedGate3 = decideProgrammeGate({ dataset: eventDs, workflowId: mId, gate: 3, decision: 'Approved', role: 'head_of_ld' });
    gate3L2Enforced = !ldDeniedGate3.ok && ldDeniedGate3.status === 403 && headApprovedGate3.ok;
  }

  const approvalEditAndRolePassed =
    viewerEditBlocked &&
    ldEditOk.ok &&
    ldEditOk.approval.status === 'Pending approval' &&
    (ldEditOk.approval.version ?? 1) >= 2 &&
    Boolean(ldEditOk.approval.edited_by) &&
    gate3L2Enforced;

  // T15-06: Worker activity map exposes status, last run, latest output, and pause state
  const pausedSettings = {
    ...demoSettings,
    pausedWorkers: { W05: true },
  };
  const activity = buildWorkerActivityMap(
    BASELINE_AGENTS,
    scheduledDs,
    pausedSettings
  );
  const workerActivityPassed =
    activity.M0?.total_runs === 6 &&
    Boolean(activity.M0?.last_run_at) &&
    activity.W05?.status === 'paused' &&
    activity.W01?.status === 'active' &&
    Boolean(activity.W01?.latest_output);

  // T15-07: S4 Reports Markdown export watermarks Draft packs, stamps Approved packs cleanly, and filters Drafts from Viewer
  const dailyRun = scheduledDs.runs.find((r) => r.trigger === 'daily_open')!;
  const draftPackId = `RUNPACK-${dailyRun.run_id}`;
  const draftMd = renderReportPackMarkdown({
    packId: draftPackId,
    dataset: scheduledDs,
    snapshot: snap,
    role: 'ld_manager',
  });
  const viewerBlockedDraft = renderReportPackMarkdown({
    packId: draftPackId,
    dataset: scheduledDs,
    snapshot: snap,
    role: 'viewer',
  });
  const approvedRunRes = approveRunPack({
    dataset: scheduledDs,
    runId: dailyRun.run_id,
    role: 'ld_manager',
    note: 'Approved for morning briefing.',
  });
  const approvedMd = renderReportPackMarkdown({
    packId: draftPackId,
    dataset: scheduledDs,
    snapshot: snap,
    role: 'viewer',
  });
  const viewerPacks = listReportPacks(scheduledDs, 'viewer');
  const reportsPassed =
    draftMd.ok &&
    draftMd.detail.is_draft_watermarked === true &&
    draftMd.detail.markdown.includes('DRAFT — NOT APPROVED FOR DISTRIBUTION') &&
    !viewerBlockedDraft.ok &&
    viewerBlockedDraft.status === 403 &&
    approvedRunRes.ok &&
    approvedMd.ok &&
    approvedMd.detail.is_draft_watermarked === false &&
    approvedMd.detail.markdown.includes('APPROVED PACK') &&
    !approvedMd.detail.markdown.includes('DRAFT — NOT APPROVED FOR DISTRIBUTION') &&
    viewerPacks.every((p) => p.status === 'Approved');

  // T15-08: No new duties added (still exact D01–D32 baseline register)
  const noNewDutiesPassed =
    BASELINE_DUTIES.length === 32 &&
    BASELINE_DUTIES[0].id === 'D01' &&
    BASELINE_DUTIES[31].id === 'D32';

  return [
    {
      id: 'T15-01',
      step: 15,
      group: 'Step 15 · Workflows, Screens & Export',
      name: 'Sample New Programme Request travels from Needs Analysis to Evaluation, stopping at all 3 gates with 0 model calls in Demo mode (DONE WHEN #1)',
      passed: full3GatePassed,
      detail: `status=${finalWf?.status ?? 'none'}, total_model_calls=${finalWf?.total_model_calls ?? -1}, gates_approved=${finalWf?.gates.filter((g) => g.status === 'approved').length ?? 0}/3, history_events=${finalWf?.history.length ?? 0}.`,
    },
    {
      id: 'T15-02',
      step: 15,
      group: 'Step 15 · Workflows, Screens & Export',
      name: 'Dashboard S2 snapshot numbers equal S2: L01–L12, 6-month trends, overdue compliance, budget use, and ROI with isolation method (DONE WHEN #2)',
      passed: dashboardS2Passed,
      detail: `kpis=${snap.kpis.length}, trends=${snap.trends.length}mo, overdue=${snap.overdueCompliance.overdue_count}, L12=${snap.budgetSummary.budget_use_pct}%, programmes=${snap.programmes.length}.`,
    },
    {
      id: 'T15-03',
      step: 15,
      group: 'Step 15 · Workflows, Screens & Export',
      name: 'All 6 scheduled triggers (daily open/close, weekly, monthly, quarterly, annual) run real workers and Daily Open builds the 11-slot hourly plan',
      passed: scheduledPassed,
      detail: `all6ScheduledOk=${allScheduledOk}, dailyOpenHourlySlots=${dailyOpenSlots}.`,
    },
    {
      id: 'T15-04',
      step: 15,
      group: 'Step 15 · Workflows, Screens & Export',
      name: 'Event triggers route to real specialist workers + W11 and L3 alerts halt with zero worker action',
      passed: eventsPassed,
      detail: `launchWorkers=${launchEvent.ok ? launchEvent.run.dispatched_workers.join(',') : 'err'}, l3Halted=${l3Event.ok ? l3Event.run.pack.l3_halted_action : false}.`,
    },
    {
      id: 'T15-05',
      step: 15,
      group: 'Step 15 · Workflows, Screens & Export',
      name: 'Approvals support pre-approval Edit (incrementing version without auto-approving) and enforce L1/L2 role rules including Gate 3 L2 mandatory change',
      passed: approvalEditAndRolePassed,
      detail: `viewerEditBlocked=${viewerEditBlocked}, editedVersion=${ldEditOk.ok ? ldEditOk.approval.version : 'err'}, gate3L2Enforced=${gate3L2Enforced}.`,
    },
    {
      id: 'T15-06',
      step: 15,
      group: 'Step 15 · Workflows, Screens & Export',
      name: 'Workers screen activity data tracks status, last run, latest output, and pause switch accurately',
      passed: workerActivityPassed,
      detail: `M0_runs=${activity.M0?.total_runs ?? 0}, W05_status=${activity.W05?.status ?? 'none'}, W01_latestOutput=${activity.W01?.latest_output?.output_id ?? 'none'}.`,
    },
    {
      id: 'T15-07',
      step: 15,
      group: 'Step 15 · Workflows, Screens & Export',
      name: 'S4 Reports Markdown export watermarks Draft packs, stamps Approved packs cleanly, and restricts Viewer to Approved packs only',
      passed: reportsPassed,
      detail: `draftWatermarked=${draftMd.ok ? draftMd.detail.is_draft_watermarked : false}, viewerBlockedDraft=${!viewerBlockedDraft.ok}, approvedClean=${approvedMd.ok ? !approvedMd.detail.is_draft_watermarked : false}.`,
    },
    {
      id: 'T15-08',
      step: 15,
      group: 'Step 15 · Workflows, Screens & Export',
      name: 'No new duties added beyond baseline D01–D32 register',
      passed: noNewDutiesPassed,
      detail: `dutyCount=${BASELINE_DUTIES.length} (${BASELINE_DUTIES[0].id}–${BASELINE_DUTIES[31].id}).`,
    },
  ];
}

export async function runAllVerificationChecks(): Promise<StepTestReport> {
  const step3 = await runStep3Checks();
  const step4 = await runStep4Checks();
  const step5 = await runStep5Checks();
  const step6 = await runStep6Checks();
  const step7 = await runStep7Checks();
  const step8 = await runStep8Checks();
  const step9 = await runStep9Checks();
  const step10 = await runStep10Checks();
  const step11 = await runStep11Checks();
  const step12 = await runStep12Checks();
  const step13 = await runStep13Checks();
  const step14 = await runStep14Checks();
  const step15 = await runStep15Checks();
  const step16 = await runStep16Checks();
  const checks = [
    ...runStep1Checks(),
    ...runStep2Checks(),
    ...step3,
    ...step4,
    ...step5,
    ...step6,
    ...step7,
    ...step8,
    ...step9,
    ...step10,
    ...step11,
    ...step12,
    ...step13,
    ...step14,
    ...step15,
    ...step16,
  ];
  const passedCount = checks.filter((c) => c.passed).length;
  const failedCount = checks.length - passedCount;
  return {
    step: 16,
    passedCount,
    failedCount,
    allPassed: failedCount === 0,
    checks,
    executedAt: new Date().toISOString(),
  };
}

