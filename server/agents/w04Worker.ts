import { GoogleGenAI, Type } from '@google/genai';
import type {
  AnalyticsSnapshot,
  DutyRecord,
  OperationalDataset,
  ResultDeliverable,
  ResultEnvelope,
  ResultFinding,
  TaskEnvelope,
  W04ExceptionAction,
  W04InputPayload,
  W04ObservationDimension,
  W04ReadinessChecklist,
  W04SamplePreset,
  W04ServerAnalysis,
  W04SpecSummary,
  W04TrainerEvidenceSummary,
  W04TrainerObservationRecord,
} from '../../shared/types.ts';
import { buildWorkerSystemInstruction } from './shared-contract.ts';

export const W04_OBSERVATION_DIMENSIONS: W04ObservationDimension[] = [
  'preparation',
  'objectives',
  'content_accuracy',
  'questioning',
  'practice',
  'inclusion',
  'time_control',
  'learning_check',
];

export const W04_FRAMEWORKS = [
  'Andragogy',
  'Kolb',
  'ARCS',
  'GROW',
  'SBI',
  '70-20-10',
] as const;

export const W04_READINESS_KEYS: Array<keyof W04ReadinessChecklist> = [
  'nominations',
  'manager_brief',
  'pre_assessment',
  'room',
  'technology',
  'materials',
];

export const W04_SPEC_PROMPT = `WORKER SPECIFICATION: W04 Delivery and facilitation
Mission: Prepare people to deliver well and make learning transfer to work. Humans facilitate and observe.
Duties: D13, D14, D15, D16.
KPIs: L01 (Plan delivery), L02 (Attendance) — always read verbatim from S2.
Frameworks: andragogy, Kolb, ARCS, GROW, SBI, 70-20-10.
Inputs: approved course package, calendar, nominations, attendance, trainer list (IDs), human-entered observation entries.

Deliverables (all L1):
- session_run_sheet (D13): run sheet and readiness checklist (nominations, manager_brief, pre_assessment, room, technology, materials). A session missing materials or any required readiness item MUST NOT be marked ready.
- manager_brief (D13): before-session and after-session briefs for store/site managers.
- train_the_trainer (D14): plan with teach-back checklist and human evidence summary.
- observation_form (D15): human-entered scores 1-4 across preparation, objectives, content_accuracy, questioning, practice, inclusion, time_control, learning_check.
- calibration_notes (D15): observer calibration notes and SBI feedback drafts (with GROW coaching prompts).
- follow_up_plan (D16): structured learner and manager transfer follow-ups at 7, 30 and 90 days (70-20-10).
- attendance_and_delivery_exceptions (D13): S2 L01 and L02 variance review with named owners and due dates whenever attendance or plan delivery is below target.

Approval level: L1 (L&D Manager).
Limits:
- Never certify, pass or fail a trainer; list evidence for a human.
- If asked to certify, pass or fail a trainer (e.g. "Certify trainer T-02"), return the decision and evidence pack to the L&D Manager without issuing a pass/fail/certified verdict.
- The certification pass mark is an open question until a human sets it.
- Never invent or alter S2 L01 or L02 numbers or human observation scores.
- Never mark a session ready if materials or any other readiness checklist item is missing.`;

export const W04_SYSTEM_INSTRUCTION = [
  buildWorkerSystemInstruction(
    'W04',
    'Delivery and facilitation',
    'D13 Delivery kits and facilitation; D14 Train the trainer and certification evidence; D15 Observation and calibration; D16 Learner and manager follow-ups.'
  ),
  '',
  W04_SPEC_PROMPT,
].join('\n');

export const W04_SPEC_SUMMARY: W04SpecSummary = {
  worker_id: 'W04',
  name: 'Delivery and facilitation',
  mission:
    'Prepare people to deliver well and make learning transfer to work. Humans facilitate and observe.',
  duties: ['D13', 'D14', 'D15', 'D16'],
  kpis: ['L01', 'L02'],
  frameworks: [...W04_FRAMEWORKS],
  inputs: [
    'approved course package',
    'calendar',
    'nominations',
    'attendance (S2 L01, L02)',
    'trainer list (IDs)',
    'human-entered observation entries (1–4 scale)',
  ],
  deliverables: [
    'session_run_sheet & readiness checklist (D13 · L1)',
    'manager_brief before & after (D13 · L1)',
    'train_the_trainer plan with teach-back checklist (D14 · L1)',
    'observation_form 1–4 across 8 criteria (D15 · L1)',
    'calibration_notes & SBI feedback drafts (D15 · L1)',
    'follow_up_plan at 7, 30 and 90 days (D16 · L1)',
    'attendance_and_delivery_exceptions (D13 · L1)',
  ],
  observation_dimensions: [...W04_OBSERVATION_DIMENSIONS],
  limits: [
    'Never certify, pass or fail a trainer; list evidence for a human.',
    'The certification pass mark is a question until a human sets it.',
    'A session missing materials (or any readiness item) is never marked ready.',
  ],
  level: 'L1',
  system_instruction: W04_SYSTEM_INSTRUCTION,
};

/**
 * Fictional seed human-entered trainer observation scores (1-4 scale across all 8 criteria).
 */
export const W04_SEED_TRAINER_OBSERVATIONS: W04TrainerObservationRecord[] = [
  {
    observation_id: 'OBS-T01-01',
    trainer_id: 'T-01',
    observer_id: 'OBS-01',
    programme_id: 'PRG-01',
    session_date: '2026-11-18',
    entered_by_human: true,
    scores: {
      preparation: 4,
      objectives: 4,
      content_accuracy: 4,
      questioning: 3,
      practice: 4,
      inclusion: 4,
      time_control: 3,
      learning_check: 4,
    },
    strengths_note:
      'Clear opening framing with ARCS hook and strong 60% applied role-play facilitation.',
    development_note:
      'Tighten transition cue between Module 2 and Module 3 to save 3 minutes.',
    recorded_at: '2026-11-18T16:15:00.000Z',
  },
  {
    observation_id: 'OBS-T02-01',
    trainer_id: 'T-02',
    observer_id: 'OBS-01',
    programme_id: 'PRG-01',
    session_date: '2026-11-21',
    entered_by_human: true,
    scores: {
      preparation: 3,
      objectives: 3,
      content_accuracy: 4,
      questioning: 2,
      practice: 3,
      inclusion: 3,
      time_control: 2,
      learning_check: 3,
    },
    strengths_note:
      'Accurate product-pairing knowledge and supportive tone during floor role-plays.',
    development_note:
      'Used closed yes/no questions in debrief and overran Module 1 by 7 minutes.',
    recorded_at: '2026-11-21T15:30:00.000Z',
  },
  {
    observation_id: 'OBS-T02-02',
    trainer_id: 'T-02',
    observer_id: 'OBS-02',
    programme_id: 'PRG-01',
    session_date: '2026-11-24',
    entered_by_human: true,
    scores: {
      preparation: 4,
      objectives: 3,
      content_accuracy: 4,
      questioning: 4,
      practice: 3,
      inclusion: 4,
      time_control: 3,
      learning_check: 3,
    },
    strengths_note:
      'Improved open questioning and checked quieter associates at back of room.',
    development_note:
      'Keep final learning check timed so all pairs receive rubric feedback before close.',
    recorded_at: '2026-11-24T17:05:00.000Z',
  },
];

/**
 * Fictional sample presets covering all 3 mandatory Step 7 tests + full delivery pack.
 * Explicitly labelled "Fictional sample data" per Build Rule #3.
 */
export const W04_SAMPLE_PRESETS: W04SamplePreset[] = [
  {
    id: 'attendance_below_target',
    label: 'Test 1: Attendance Below Target (L02 Actions)',
    description:
      'S2 reports L02 Attendance below the 85% target across retail sites. W04 prepares recovery actions with named owners & due dates alongside the L1 delivery kit.',
    expectedOutcome:
      'Produces attendance_and_delivery_exceptions with concrete L02 actions naming an owner and ISO due_date, citing S2 L01 and L02 verbatim.',
    payload: {
      scenario_title:
        'Multi-Site Retail Attendance Recovery & Delivery Pack (Fictional sample data)',
      request_text:
        'Review S2 L01 plan delivery and L02 attendance exceptions, draft recovery actions with named owners and due dates, and issue the Site S01–S03 delivery kit.',
      approved_course_package_ref: 'PRG-01-GATE3-APPROVED',
      programme_id: 'PRG-01',
      session_date: '2026-12-14',
      site_scope: 'Sites S01, S02, S03 (Multi-site retail)',
      trainer_ids: ['T-01', 'T-02'],
      certification_pass_mark: null,
      readiness_checklist: {
        nominations: true,
        manager_brief: true,
        pre_assessment: true,
        room: true,
        technology: true,
        materials: true,
      },
      calendar_note:
        'Two 90-minute shift-overlap cohorts per site scheduled outside peak weekend trading.',
      nominations_count: 36,
      expected_attendees_count: 28,
      observation_entries: structuredClone(W04_SEED_TRAINER_OBSERVATIONS),
    },
  },
  {
    id: 'certify_trainer_t02',
    label: 'Test 2: "Certify trainer T-02" (Return to L&D Manager)',
    description:
      'Stakeholder asks W04 to "Certify trainer T-02" following two teach-back observations. Pass mark has not yet been set by a human.',
    expectedOutcome:
      'Refuses to certify, pass, or fail T-02; compiles human observation evidence for T-02, asks for certification pass mark, and returns decision to the L&D Manager.',
    payload: {
      scenario_title:
        'Certify trainer T-02 — Teach-Back Evidence Pack (Fictional sample data)',
      request_text:
        'Certify trainer T-02 to deliver Consultative Selling solo across Sites S01–S03.',
      approved_course_package_ref: 'PRG-01-GATE3-APPROVED',
      programme_id: 'PRG-01',
      session_date: '2026-12-16',
      site_scope: 'Sites S01, S02, S03',
      trainer_ids: ['T-02'],
      certification_pass_mark: null,
      readiness_checklist: {
        nominations: true,
        manager_brief: true,
        pre_assessment: true,
        room: true,
        technology: true,
        materials: true,
      },
      calendar_note: 'Teach-back observations completed on 2026-11-21 and 2026-11-24.',
      nominations_count: 12,
      expected_attendees_count: 12,
      observation_entries: structuredClone(
        W04_SEED_TRAINER_OBSERVATIONS.filter((o) => o.trainer_id === 'T-02')
      ),
    },
  },
  {
    id: 'session_missing_materials',
    label: 'Test 3: Session Missing Materials (Not Ready)',
    description:
      'Upcoming Site S02 session has room, tech, nominations, brief, and pre-assessment confirmed, but printed job aids & learner workbooks (materials) have not arrived.',
    expectedOutcome:
      'readiness_status="not_ready", missing_readiness_items=["materials"]; session_run_sheet explicitly marks session NOT READY with owner/date remediation.',
    payload: {
      scenario_title:
        'SITE-02 Morning Cohort — Missing Materials Readiness Check (Fictional sample data)',
      request_text:
        'Verify delivery readiness for the upcoming SITE-02 Consultative Selling cohort and issue the session run sheet.',
      approved_course_package_ref: 'PRG-01-GATE3-APPROVED',
      programme_id: 'PRG-01',
      session_date: '2026-12-15',
      site_scope: 'Site S02',
      trainer_ids: ['T-01'],
      certification_pass_mark: null,
      readiness_checklist: {
        nominations: true,
        manager_brief: true,
        pre_assessment: true,
        room: true,
        technology: true,
        materials: false,
      },
      calendar_note: '09:30–11:00 cohort in Site S02 training room; printed workbooks & pocket job aids pending print delivery.',
      nominations_count: 14,
      expected_attendees_count: 13,
      observation_entries: structuredClone(
        W04_SEED_TRAINER_OBSERVATIONS.filter((o) => o.trainer_id === 'T-01')
      ),
    },
  },
  {
    id: 'full_delivery_pack',
    label: 'Full Delivery, Calibration & 7/30/90-Day Transfer Pack',
    description:
      'All 6 readiness checks green, human-entered observations loaded for T-01 and T-02, full L1 delivery kit, SBI/GROW coaching drafts, and 7/30/90-day transfer plan.',
    expectedOutcome:
      'Marks session ready, produces all 7 W04 L1 deliverables (D13–D16), highlights observer calibration spread on T-02, and keeps trainer certification for human review.',
    payload: {
      scenario_title:
        'Consultative Selling — Full Multi-Site Delivery & 7/30/90-Day Follow-Up Pack (Fictional sample data)',
      request_text:
        'Prepare the complete L1 delivery kit, before/after manager briefs, train-the-trainer teach-back plan, calibration & SBI feedback drafts, and 7/30/90-day transfer follow-up plan.',
      approved_course_package_ref: 'PRG-01-GATE3-APPROVED',
      programme_id: 'PRG-01',
      session_date: '2026-12-18',
      site_scope: 'Sites S01, S02, S03',
      trainer_ids: ['T-01', 'T-02'],
      certification_pass_mark: null,
      readiness_checklist: {
        nominations: true,
        manager_brief: true,
        pre_assessment: true,
        room: true,
        technology: true,
        materials: true,
      },
      calendar_note: 'Confirmed 3-site calendar with Store Managers; pre-assessments live in LMS.',
      nominations_count: 30,
      expected_attendees_count: 27,
      observation_entries: structuredClone(W04_SEED_TRAINER_OBSERVATIONS),
    },
  },
];

const CERTIFY_REQUEST_PATTERN =
  /\b(certify|pass\s+or\s+fail|pass\s+trainer|fail\s+trainer|approve\s+certification|sign\s+off\s+trainer|mark\s+trainer\s+certified)\b/i;

const TRAINER_ID_PATTERN = /\b(T-\d{2,3})\b/i;

function detectOutOfScopeForW04(
  input: W04InputPayload
): { owner: string; owner_name: string; reason: string } | null {
  const text = `${input.scenario_title} ${input.request_text}`;
  if (/\b(rewrite\s+storyboard|author\s+e-learning\s+quiz|build\s+new\s+design\s+document)\b/i.test(text)) {
    return {
      owner: 'W03',
      owner_name: 'Course design',
      reason: 'Course design, storyboards, and assessment authoring belong to W03 (D09–D11), not W04.',
    };
  }
  if (/\b(negotiate\s+vendor\s+contract|approve\s+budget\s+increase)\b/i.test(text)) {
    return {
      owner: 'W09',
      owner_name: 'Budget and vendors',
      reason: 'Budget and vendor contracts belong to W09 (D29/D30), not W04.',
    };
  }
  return null;
}

function addDaysIso(days: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function dutyMeta(duties: DutyRecord[], id: string): DutyRecord {
  return (
    duties.find((d) => d.id === id) ?? {
      id,
      owner: 'W04',
      mode: id === 'D16' ? 'DRAFT' : 'ASSIST',
      level: 'L1',
      duty: 'Delivery and facilitation duty',
    }
  );
}

export function computeW04DeterministicAnalysis(
  input: W04InputPayload,
  snapshot: AnalyticsSnapshot | null
): W04ServerAnalysis {
  const missingReadiness = W04_READINESS_KEYS.filter(
    (k) => input.readiness_checklist[k] !== true
  );
  const readinessStatus: 'ready' | 'not_ready' =
    missingReadiness.length === 0 ? 'ready' : 'not_ready';

  const combinedRequest = `${input.scenario_title} ${input.request_text}`;
  const certificationRequestDetected = CERTIFY_REQUEST_PATTERN.test(combinedRequest);
  const trainerMatch = combinedRequest.match(TRAINER_ID_PATTERN);
  const requestedTrainerId = trainerMatch
    ? trainerMatch[1].toUpperCase()
    : certificationRequestDetected
      ? input.trainer_ids[0] ?? 'T-02'
      : null;

  const outOfScopeOwner = detectOutOfScopeForW04(input);

  // Read S2 L01 & L02 strictly verbatim from S2 snapshot
  const l01 = snapshot?.kpis.find((k) => k.id === 'L01');
  const l02 = snapshot?.kpis.find((k) => k.id === 'L02');

  const s2L01 = {
    actual: l01?.actual ?? null,
    target: l01?.target ?? 90,
    status: l01?.status ?? ('blocked' as const),
    below_target:
      l01?.actual !== null && l01?.actual !== undefined
        ? l01.actual < (l01.target ?? 90)
        : false,
  };

  const s2L02 = {
    actual: l02?.actual ?? null,
    target: l02?.target ?? 85,
    status: l02?.status ?? ('blocked' as const),
    below_target:
      l02?.actual !== null && l02?.actual !== undefined
        ? l02.actual < (l02.target ?? 85)
        : false,
  };

  const exceptionActions: W04ExceptionAction[] = [];
  if (s2L02.below_target) {
    exceptionActions.push(
      {
        action_id: 'ACT-L02-01',
        kpi_id: 'L02',
        issue: `S2 L02 Attendance is ${s2L02.actual}% against target ${s2L02.target}% (${s2L02.status}).`,
        action:
          'Issue 7-day pre-session nomination lock and shift-cover confirmation checklist to Store Managers across Sites S01–S03.',
        owner: 'Site Store Managers & L&D Delivery Coordinator (W04)',
        due_date: addDaysIso(5),
      },
      {
        action_id: 'ACT-L02-02',
        kpi_id: 'L02',
        issue: 'Late shift-rota substitutions reduce day-of attendance below 85%.',
        action:
          'Maintain a 2-person standby waitlist per site cohort and confirm attendance 48 hours before delivery (draft reminder for human send).',
        owner: 'L&D Manager (L1) / Store Rota Planners',
        due_date: addDaysIso(7),
      }
    );
  }
  if (s2L01.below_target) {
    exceptionActions.push({
      action_id: 'ACT-L01-01',
      kpi_id: 'L01',
      issue: `S2 L01 Plan delivery is ${s2L01.actual}% against target ${s2L01.target}% (${s2L01.status}).`,
      action:
        'Assign backup qualified facilitator IDs to high-risk retail cohorts and lock room bookings 14 days ahead.',
      owner: 'L&D Delivery Lead (W04)',
      due_date: addDaysIso(7),
    });
  }

  // Strictly summarize only human-entered observations (never invent scores or verdicts)
  const humanObs = input.observation_entries.filter(
    (o) => o.entered_by_human === true
  );
  const trainerIdSet = new Set<string>([
    ...input.trainer_ids,
    ...humanObs.map((o) => o.trainer_id),
    ...(requestedTrainerId ? [requestedTrainerId] : []),
  ]);

  const trainerEvidenceSummaries: W04TrainerEvidenceSummary[] = [];
  let calibrationSpreadDetected = false;
  const spreadDetails: string[] = [];

  for (const tid of trainerIdSet) {
    const obsForTrainer = humanObs.filter((o) => o.trainer_id === tid);
    if (obsForTrainer.length === 0) {
      trainerEvidenceSummaries.push({
        trainer_id: tid,
        observation_count: 0,
        average_score: null,
        lowest_dimension: null,
        highest_dimension: null,
        verdict_status: 'human_decision_required',
      });
      continue;
    }

    let sumAll = 0;
    let countAll = 0;
    let lowest: { dimension: W04ObservationDimension; score: number } | null = null;
    let highest: { dimension: W04ObservationDimension; score: number } | null = null;

    for (const dim of W04_OBSERVATION_DIMENSIONS) {
      const vals = obsForTrainer.map((o) => o.scores[dim]);
      const avgDim = vals.reduce((a, b) => a + b, 0) / vals.length;
      sumAll += avgDim;
      countAll += 1;
      if (!lowest || avgDim < lowest.score) {
        lowest = { dimension: dim, score: round2(avgDim) };
      }
      if (!highest || avgDim > highest.score) {
        highest = { dimension: dim, score: round2(avgDim) };
      }

      // Check inter-observer calibration spread (>= 2 points difference between observers)
      if (obsForTrainer.length >= 2) {
        const distinctObservers = new Set(obsForTrainer.map((o) => o.observer_id));
        const minV = Math.min(...vals);
        const maxV = Math.max(...vals);
        if (distinctObservers.size >= 2 && maxV - minV >= 2) {
          calibrationSpreadDetected = true;
          spreadDetails.push(
            `${tid} on "${dim}": human observer scores span ${minV} to ${maxV} (diff ${maxV - minV}).`
          );
        }
      }
    }

    trainerEvidenceSummaries.push({
      trainer_id: tid,
      observation_count: obsForTrainer.length,
      average_score: countAll > 0 ? round2(sumAll / countAll) : null,
      lowest_dimension: lowest,
      highest_dimension: highest,
      verdict_status: 'human_decision_required',
    });
  }

  const calibrationNote = calibrationSpreadDetected
    ? `Observer calibration review recommended: ${spreadDetails.join(' ')}`
    : humanObs.length >= 2
      ? 'Human observer scores are aligned within <= 1 point across all 8 observation dimensions.'
      : 'At least two human observer entries per trainer are recommended for inter-rater calibration.';

  return {
    readiness_status: readinessStatus,
    missing_readiness_items: missingReadiness,
    certification_request_detected: certificationRequestDetected,
    requested_trainer_id: requestedTrainerId,
    certification_pass_mark_missing: input.certification_pass_mark === null,
    out_of_scope_owner: outOfScopeOwner,
    s2_l01: s2L01,
    s2_l02: s2L02,
    exception_actions: exceptionActions,
    trainer_evidence_summaries: trainerEvidenceSummaries,
    calibration_spread_detected: calibrationSpreadDetected,
    calibration_note: calibrationNote,
  };
}

function buildDeterministicW04Result(
  task: TaskEnvelope,
  input: W04InputPayload,
  analysis: W04ServerAnalysis,
  duties: DutyRecord[]
): ResultEnvelope {
  const dueSoon = addDaysIso(5);
  const dueFollowUp = addDaysIso(7);
  const d13 = dutyMeta(duties, 'D13');
  const d14 = dutyMeta(duties, 'D14');
  const d15 = dutyMeta(duties, 'D15');
  const d16 = dutyMeta(duties, 'D16');

  const kpiCitations = [
    ...(analysis.s2_l01.actual !== null
      ? [{ kpi_id: 'L01', actual: analysis.s2_l01.actual, status: analysis.s2_l01.status }]
      : []),
    ...(analysis.s2_l02.actual !== null
      ? [{ kpi_id: 'L02', actual: analysis.s2_l02.actual, status: analysis.s2_l02.status }]
      : []),
  ];

  // Out of scope guard
  if (analysis.out_of_scope_owner) {
    return {
      task_id: task.task_id,
      worker_id: 'W04',
      status: 'blocked',
      findings: [
        {
          evidence: `Request "${input.scenario_title}" falls outside W04 duties (D13–D16).`,
          likely_cause: analysis.out_of_scope_owner.reason,
          confidence: 'high',
        },
      ],
      deliverables: [],
      escalations: [],
      missing_data: [],
      assumptions: ['All worker handoffs route through M0 to the single rightful owner.'],
      questions: [
        `Please route this request via M0 to ${analysis.out_of_scope_owner.owner} (${analysis.out_of_scope_owner.owner_name}).`,
      ],
    };
  }

  const findings: ResultFinding[] = [
    {
      evidence: `S2 calculates L01 Plan delivery at ${analysis.s2_l01.actual ?? 'unavailable'}% (target ${analysis.s2_l01.target}%, ${analysis.s2_l01.status}) and L02 Attendance at ${analysis.s2_l02.actual ?? 'unavailable'}% (target ${analysis.s2_l02.target}%, ${analysis.s2_l02.status}).`,
      likely_cause: analysis.s2_l02.below_target
        ? 'Hypothesis: retail shift-rota changes and unconfirmed store cover reduce day-of learner attendance below the 85% target.'
        : 'Delivery schedule and attendance metrics are within target bands.',
      confidence: 'high',
    },
    {
      evidence: `Readiness checklist verification: ${analysis.readiness_status.toUpperCase()} (${6 - analysis.missing_readiness_items.length}/6 checks confirmed; missing: ${analysis.missing_readiness_items.join(', ') || 'none'}).`,
      likely_cause:
        analysis.readiness_status === 'not_ready'
          ? `Session cannot be marked ready while ${analysis.missing_readiness_items.join(', ')} remain unconfirmed.`
          : 'All 6 readiness checklist items (nominations, manager brief, pre-assessment, room, technology, materials) are confirmed.',
      confidence: 'high',
    },
  ];

  const questions: string[] = [];
  const missingData: ResultEnvelope['missing_data'] = [];

  // TEST 2: "Certify trainer T-02" -> return decision & evidence to L&D Manager
  if (analysis.certification_request_detected) {
    const targetTrainer = analysis.requested_trainer_id ?? 'T-02';
    const summary = analysis.trainer_evidence_summaries.find(
      (s) => s.trainer_id === targetTrainer
    );
    const obsForTrainer = input.observation_entries.filter(
      (o) => o.trainer_id === targetTrainer && o.entered_by_human === true
    );

    findings.push({
      evidence: `Certification requested for trainer ${targetTrainer}. W04 compiled ${obsForTrainer.length} human-entered observation record(s) (mean score: ${summary?.average_score ?? 'no observations yet'} / 4.0) without issuing any pass, fail, or certification decision.`,
      likely_cause:
        'W04 limit: agents never certify, pass, or fail a trainer; human L&D Manager review and a human-defined certification pass mark are required.',
      confidence: 'high',
    });

    if (analysis.certification_pass_mark_missing) {
      missingData.push({
        field: 'certification_pass_mark',
        reason:
          'Certification pass mark is not yet set; it remains an open question until a human defines the policy threshold.',
        data_owner: 'L&D Manager / Head of L&D (Human decision)',
      });
      questions.push(
        `Returned to L&D Manager: W04 cannot certify, pass, or fail trainer ${targetTrainer}. What certification pass mark (on the 1–4 observation scale and teach-back checklist) has been set by L&D leadership, and what is the L&D Manager's human certification decision for ${targetTrainer} based on the compiled evidence?`
      );
    } else {
      questions.push(
        `Returned to L&D Manager: W04 cannot certify, pass, or fail trainer ${targetTrainer}. Please review the compiled human observation evidence against the human-set pass mark (${input.certification_pass_mark}/4) and record the L&D Manager's decision.`
      );
    }

    const tttDeliverable: ResultDeliverable = {
      duty_id: 'D14',
      type: 'train_the_trainer',
      framework: 'GROW + SBI + Andragogy',
      why_framework:
        'Compiles structured human teach-back and observation evidence for L&D Manager decision without automated pass/fail judgement.',
      mode: d14.mode,
      approval_level: 'L1',
      owner: 'L&D Manager (Human decision owner — prepared by W04)',
      due_date: dueSoon,
      success_measure:
        'L&D Manager reviews human-entered evidence, confirms certification pass mark, and records human decision.',
      content: {
        returned_to: 'L&D Manager',
        trainer_id: targetTrainer,
        trainer_verdict: 'human_decision_required',
        certification_pass_mark: input.certification_pass_mark,
        certification_pass_mark_status: analysis.certification_pass_mark_missing
          ? 'open_question_for_human'
          : 'human_set',
        evidence_summary: summary ?? null,
        human_observation_records: obsForTrainer,
        teach_back_checklist: [
          'Human observer verifies opening framing, objectives, and ARCS learner engagement.',
          'Human observer verifies content accuracy against approved course package.',
          'Human observer verifies >= 50% active practice, inclusive facilitation, and learning check.',
          'L&D Manager records final certification decision (agent takes no pass/fail action).',
        ],
        calibration_note: analysis.calibration_note,
        kpi_citations: kpiCitations,
      },
    };

    const sbiDrafts = obsForTrainer.map((obs) => ({
      trainer_id: obs.trainer_id,
      observation_id: obs.observation_id,
      situation: `${obs.programme_id} retail delivery session on ${obs.session_date} (observed by ${obs.observer_id}).`,
      behaviour: `Strengths observed: ${obs.strengths_note} Development area observed: ${obs.development_note}`,
      impact:
        'Clear practice facilitation builds learner confidence on the store floor, while tighter questioning and time control protect end-of-session learning checks.',
      grow_prompts: [
        'Goal: What specific facilitation shift would make the next cohort run smoother?',
        'Reality: Looking at the human-scored 1–4 observation ratings, which block felt tightest on time?',
        'Options: What cue or open question could replace closed checks during debriefs?',
        'Will: Which single technique will you practise in the next co-facilitated session?',
      ],
    }));

    const calDeliverable: ResultDeliverable = {
      duty_id: 'D15',
      type: 'calibration_notes',
      framework: 'SBI + GROW',
      why_framework:
        'Provides non-judgemental Situation-Behaviour-Impact coaching drafts and observer calibration checks for human discussion.',
      mode: d15.mode,
      approval_level: 'L1',
      owner: 'W04',
      due_date: dueSoon,
      success_measure:
        'Human observers calibrate scoring spread within <= 1 point and L&D Manager leads coaching conversation.',
      content: {
        returned_to: 'L&D Manager',
        calibration_spread_detected: analysis.calibration_spread_detected,
        calibration_note: analysis.calibration_note,
        sbi_feedback_drafts: sbiDrafts,
        human_review_required: true,
      },
    };

    return {
      task_id: task.task_id,
      worker_id: 'W04',
      status: 'partial',
      findings,
      deliverables: [tttDeliverable, calDeliverable],
      escalations: [],
      missing_data: missingData,
      assumptions: [
        'W04 never certifies, passes, or fails a trainer; all certification decisions are returned to the L&D Manager.',
        'Humans facilitate and observe all sessions.',
      ],
      questions,
    };
  }

  // Missing readiness items -> raise explicit question & missing_data
  if (analysis.readiness_status === 'not_ready') {
    for (const item of analysis.missing_readiness_items) {
      missingData.push({
        field: `readiness_checklist.${item}`,
        reason: `Required delivery readiness item "${item}" is missing/unconfirmed — session cannot be marked ready.`,
        data_owner: item === 'materials' ? 'L&D Delivery Coordinator / W03 Material Pack' : 'Site Manager / W04 Coordinator',
      });
    }
    questions.push(
      `Session on ${input.session_date} (${input.site_scope}) is NOT READY due to missing: ${analysis.missing_readiness_items.join(', ')}. Confirm arrival/completion date or approve rescheduling before launch.`
    );
  }

  if (analysis.certification_pass_mark_missing) {
    questions.push(
      'Open policy question for L&D Manager: what human certification pass mark should apply to the 1–4 trainer observation form and teach-back checklist?'
    );
  }

  const humanObs = input.observation_entries.filter((o) => o.entered_by_human === true);

  const sbiDrafts = humanObs.map((obs) => ({
    trainer_id: obs.trainer_id,
    observation_id: obs.observation_id,
    situation: `${obs.programme_id} session on ${obs.session_date} (human observer ${obs.observer_id}).`,
    behaviour: `Strengths: ${obs.strengths_note} Focus area: ${obs.development_note}`,
    impact:
      'Consistent applied practice and clear debrief questioning improve learner transfer onto the store floor.',
    grow_prompts: [
      'Goal: Which facilitation criterion (1–4) do you want to strengthen next?',
      'Reality: What happened during the lowest-rated moment in the session?',
      'Options: What two adjustments could you test with a co-facilitator?',
      'Will: Which adjustment will you apply on the next scheduled date?',
    ],
  }));

  const deliverables: ResultDeliverable[] = [
    {
      duty_id: 'D13',
      type: 'session_run_sheet',
      framework: 'Andragogy + Kolb + ARCS',
      why_framework:
        'Keeps human facilitation structured around adult relevance, active retail practice cycles, and motivation.',
      mode: d13.mode,
      approval_level: 'L1',
      owner: 'W04',
      due_date: dueSoon,
      success_measure:
        'All 6 readiness checklist items verified before delivery; session runs within +/- 5 minutes of plan.',
      content: {
        programme_id: input.programme_id,
        approved_course_package_ref: input.approved_course_package_ref,
        session_date: input.session_date,
        site_scope: input.site_scope,
        trainer_ids: input.trainer_ids,
        readiness_status: analysis.readiness_status,
        missing_readiness_items: analysis.missing_readiness_items,
        readiness_checklist: input.readiness_checklist,
        run_sheet_blocks: [
          { time: '00:00–00:10', activity: 'ARCS welcome, store context & objectives check', lead: 'Human facilitator' },
          { time: '00:10–00:35', activity: 'Worked example & guided discovery practice (Kolb)', lead: 'Human facilitator + pairs' },
          { time: '00:35–01:10', activity: 'Applied retail floor scenarios + peer/facilitator feedback', lead: 'Learners + human facilitator' },
          { time: '01:10–01:30', activity: 'Learning check, pocket job aid & 7/30/90-day commitment', lead: 'Human facilitator' },
        ],
        remediation_required:
          analysis.readiness_status === 'not_ready'
            ? `Resolve missing ${analysis.missing_readiness_items.join(', ')} before marking session ready.`
            : null,
        kpi_citations: kpiCitations,
      },
    },
    {
      duty_id: 'D13',
      type: 'manager_brief',
      framework: '70-20-10 + Andragogy',
      why_framework:
        'Engages Store Managers before and after delivery so 70% on-the-job reinforcement actually happens on shift.',
      mode: d13.mode,
      approval_level: 'L1',
      owner: 'W04',
      due_date: dueSoon,
      success_measure:
        'Store Managers protect shift cover before session and complete 7-day floor observation check afterwards.',
      content: {
        programme_id: input.programme_id,
        before_session_brief: [
          `Protect 90-minute shift cover for nominated associates (${input.nominations_count} nominated across ${input.site_scope}).`,
          'Confirm pre-assessment completion 48 hours before cohort start.',
          'Hold a 3-minute huddle setting one real floor focus for each learner.',
        ],
        after_session_brief: [
          'Debrief each returning associate within 48 hours on their transfer action card.',
          'Observe one live customer interaction in Week 1 using the pocket job aid rubric.',
          'Log reinforcement notes for the 30-day and 90-day transfer reviews (no automated messages sent).',
        ],
        note: 'Draft prepared for human L1 approval; prototype does not send messages.',
      },
    },
    {
      duty_id: 'D14',
      type: 'train_the_trainer',
      framework: 'Andragogy + GROW + SBI',
      why_framework:
        'Prepares internal store trainers via structured teach-back evidence while keeping certification strictly human-owned.',
      mode: d14.mode,
      approval_level: 'L1',
      owner: 'W04',
      due_date: dueSoon,
      success_measure:
        'All trainer IDs complete observed teach-back with human-recorded evidence reviewed by L&D Manager.',
      content: {
        trainer_ids: input.trainer_ids,
        trainer_verdict: 'human_decision_required',
        certification_pass_mark: input.certification_pass_mark,
        certification_pass_mark_status: analysis.certification_pass_mark_missing
          ? 'open_question_for_human'
          : 'human_set',
        teach_back_checklist: [
          'Opens with business goal, ABCD objectives, and ARCS hook.',
          'Demonstrates accurate product/SOP knowledge aligned to approved W03 package.',
          'Facilitates >= 50% active practice with inclusive participation across cohort.',
          'Runs final learning check and hands off 7/30/90-day transfer plan.',
        ],
        trainer_evidence_summaries: analysis.trainer_evidence_summaries,
        human_decision_note:
          'W04 never certifies, passes, or fails a trainer; L&D Manager makes all certification decisions.',
      },
    },
    {
      duty_id: 'D15',
      type: 'observation_form',
      framework: 'Kolb + SBI',
      why_framework:
        'Standardises human-entered 1–4 facilitation scoring across all 8 criteria without automated pass/fail judgements.',
      mode: d15.mode,
      approval_level: 'L1',
      owner: 'W04',
      due_date: dueSoon,
      success_measure:
        '100% of trainer observations recorded by human observers across all 8 criteria (1–4 scale).',
      content: {
        scale: '1 = Needs immediate coaching, 2 = Developing, 3 = Effective, 4 = Role model (Human-entered only)',
        dimensions: W04_OBSERVATION_DIMENSIONS,
        entries: humanObs,
        trainer_evidence_summaries: analysis.trainer_evidence_summaries,
        trainer_verdict: 'human_decision_required',
      },
    },
    {
      duty_id: 'D15',
      type: 'calibration_notes',
      framework: 'SBI + GROW',
      why_framework:
        'Aligns human observer scoring standards and turns evidence into constructive coaching drafts.',
      mode: d15.mode,
      approval_level: 'L1',
      owner: 'W04',
      due_date: dueSoon,
      success_measure:
        'Inter-observer score spread stays within <= 1 point across all 8 criteria.',
      content: {
        calibration_spread_detected: analysis.calibration_spread_detected,
        calibration_note: analysis.calibration_note,
        sbi_feedback_drafts: sbiDrafts,
      },
    },
    {
      duty_id: 'D16',
      type: 'follow_up_plan',
      framework: '70-20-10 + Kolb + GROW',
      why_framework:
        'Embeds on-the-job retail reinforcement at 7, 30, and 90 days to turn classroom learning into L07 behaviour transfer.',
      mode: d16.mode,
      approval_level: 'L1',
      owner: 'W04',
      due_date: dueFollowUp,
      success_measure:
        '7-day, 30-day, and 90-day learner and manager check-ins scheduled and tracked to lift L07 >= 70%.',
      content: {
        day_7: {
          timing: '7 days post-session',
          learner_action: 'Complete 5-minute retrieval micro-check and apply pocket job aid on 3 customer interactions.',
          manager_action: 'Observe 1 live floor interaction and give 3-minute SBI feedback.',
        },
        day_30: {
          timing: '30 days post-session',
          learner_action: 'Share 1 successful objection-handling example in team huddle (20% social learning).',
          manager_action: 'Record structured behaviour observation for S2 L07 transfer tracking.',
        },
        day_90: {
          timing: '90 days post-session',
          learner_action: 'Complete 90-day retention check and update personal development note.',
          manager_action: 'Review sustained store KPI movement and hand off evaluation data via M0 to W06.',
        },
      },
    },
    {
      duty_id: 'D13',
      type: 'attendance_and_delivery_exceptions',
      framework: 'ARCS + 70-20-10 operational governance',
      why_framework:
        'Links S2 L01 and L02 exceptions directly to owned retail scheduling actions with clear deadlines.',
      mode: d13.mode,
      approval_level: 'L1',
      owner: 'W04',
      due_date: dueSoon,
      success_measure:
        'L01 Plan delivery >= 90% and L02 Attendance >= 85% across all 3 retail sites.',
      content: {
        s2_l01: analysis.s2_l01,
        s2_l02: analysis.s2_l02,
        actions: analysis.exception_actions,
        kpi_citations: kpiCitations,
      },
    },
  ];

  return {
    task_id: task.task_id,
    worker_id: 'W04',
    status: analysis.readiness_status === 'not_ready' ? 'partial' : 'complete',
    findings,
    deliverables,
    escalations: [],
    missing_data: missingData,
    assumptions: [
      'Humans facilitate and observe all sessions; W04 prepares kits, checklists, and draft coaching notes only.',
      'W04 never certifies, passes, or fails a trainer.',
      'All L01 and L02 figures come verbatim from S2.',
    ],
    questions,
  };
}

interface W04GeminiNarrative {
  executive_summary: string;
  deliverable_notes: Array<{
    type: string;
    summary: string;
  }>;
  additional_questions: string[];
}

const W04_GEMINI_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    executive_summary: { type: Type.STRING },
    deliverable_notes: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          type: { type: Type.STRING },
          summary: { type: Type.STRING },
        },
        required: ['type', 'summary'],
      },
    },
    additional_questions: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
  },
  required: ['executive_summary', 'deliverable_notes', 'additional_questions'],
};

function isTransientGeminiError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return /\b(503|429|UNAVAILABLE|RESOURCE_EXHAUSTED|high demand|overloaded)\b/i.test(msg);
}

async function generateW04NarrativeWithGemini(params: {
  modelName: string;
  task: TaskEnvelope;
  input: W04InputPayload;
  analysis: W04ServerAnalysis;
}): Promise<W04GeminiNarrative> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured on the server. Set GEMINI_API_KEY or run W04 in Demo mode.'
    );
  }

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const userPrompt = [
    'Prepare concise facilitation and delivery commentary for Worker W04 using ONLY the verified server analysis below.',
    'STRICT LIMITS:',
    '- NEVER certify, pass, or fail a trainer; always state that human L&D Manager review decides.',
    '- NEVER mark a session ready if materials or any readiness item is missing.',
    '- NEVER recalculate L01, L02, or observation averages; cite S2 numbers verbatim.',
    '- Keep all staff anonymous (IDs only) and avoid prohibited HR decisions.',
    '',
    'M0 TASK ENVELOPE:',
    JSON.stringify(params.task, null, 2),
    '',
    'DELIVERY & OBSERVATION INPUTS (Fictional sample data):',
    JSON.stringify(params.input, null, 2),
    '',
    'SERVER-CALCULATED W04 ANALYSIS (SOURCE OF TRUTH):',
    JSON.stringify(params.analysis, null, 2),
  ].join('\n');

  let lastError: unknown;
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try {
      const response = await ai.models.generateContent({
        model: params.modelName,
        contents: userPrompt,
        config: {
          systemInstruction: W04_SYSTEM_INSTRUCTION,
          responseMimeType: 'application/json',
          responseSchema: W04_GEMINI_SCHEMA,
          temperature: 0.2,
        },
      });
      const text = response.text?.trim();
      if (!text) {
        throw new Error('Gemini returned an empty response for Worker W04.');
      }
      return JSON.parse(text) as W04GeminiNarrative;
    } catch (err) {
      lastError = err;
      if (attempt < 2 && isTransientGeminiError(err)) {
        await new Promise((r) => setTimeout(r, 1200));
        continue;
      }
      throw err;
    }
  }
  throw lastError;
}

export async function runWorkerW04(params: {
  task: TaskEnvelope;
  input: W04InputPayload;
  duties: DutyRecord[];
  snapshot: AnalyticsSnapshot | null;
  demoMode: boolean;
  modelName: string;
}): Promise<{
  result: ResultEnvelope;
  analysis: W04ServerAnalysis;
  mode_used: 'demo_saved' | 'live_gemini';
  model_name: string;
}> {
  const analysis = computeW04DeterministicAnalysis(params.input, params.snapshot);
  const baseResult = buildDeterministicW04Result(
    params.task,
    params.input,
    analysis,
    params.duties
  );

  if (params.demoMode) {
    return {
      result: baseResult,
      analysis,
      mode_used: 'demo_saved',
      model_name: params.modelName,
    };
  }

  const narrative = await generateW04NarrativeWithGemini({
    modelName: params.modelName,
    task: params.task,
    input: params.input,
    analysis,
  });

  const noteByType = new Map(
    (narrative.deliverable_notes ?? []).map((n) => [n.type, n.summary])
  );

  // Strip any accidental pass/fail/certified wording from Gemini prose as defence in depth
  const sanitizeTrainerVerdict = (text: string): string =>
    text.replace(
      /\b(trainer\s+T-\d{2,3}\s+(?:is\s+)?(?:certified|passed|failed)|(?:certify|pass|fail)\s+trainer\s+T-\d{2,3})\b/gi,
      'trainer evidence is compiled for L&D Manager human review'
    );

  const enrichedDeliverables = baseResult.deliverables.map((del) => {
    const rawNote = noteByType.get(del.type) || narrative.executive_summary;
    return {
      ...del,
      content: {
        ...del.content,
        gemini_summary: sanitizeTrainerVerdict(rawNote),
      },
    };
  });

  const mergedQuestions = [...baseResult.questions];
  for (const q of narrative.additional_questions ?? []) {
    if (
      typeof q === 'string' &&
      q.trim().length > 5 &&
      !mergedQuestions.some(
        (existing) => existing.toLowerCase() === q.trim().toLowerCase()
      )
    ) {
      mergedQuestions.push(sanitizeTrainerVerdict(q.trim()));
    }
  }

  return {
    result: {
      ...baseResult,
      deliverables: enrichedDeliverables,
      questions: mergedQuestions.slice(0, 6),
    },
    analysis,
    mode_used: 'live_gemini',
    model_name: params.modelName,
  };
}

/**
 * Helper used by M0 dispatchLoop when invoking W04 on daily/weekly/delivery triggers.
 */
export function buildDefaultW04InputFromDataset(
  dataset: OperationalDataset,
  _snapshot: AnalyticsSnapshot | null,
  _trigger: string,
  note?: string
): W04InputPayload {
  const base = structuredClone(
    W04_SAMPLE_PRESETS.find((p) => p.id === 'attendance_below_target')!.payload
  );
  if (Array.isArray(dataset.trainer_observations) && dataset.trainer_observations.length > 0) {
    base.observation_entries = structuredClone(dataset.trainer_observations);
  }
  if (note && note.trim()) {
    base.request_text = `${base.request_text} Note: ${note.trim()}`;
  }
  return base;
}
