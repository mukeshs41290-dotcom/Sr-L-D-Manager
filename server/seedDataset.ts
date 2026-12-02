import type {
  BudgetRecord,
  CriticalRoleRecord,
  EnrolmentRecord,
  GapRecord,
  LearningHoursRecord,
  MandatoryRecord,
  ObservationRecord,
  OperationalDataset,
  PersonRecord,
  ProgrammeRecord,
  SessionRecord,
  SiteRecord,
  SurveyRecord,
  VacancyRecord,
} from '../shared/types.ts';
import { W04_SEED_TRAINER_OBSERVATIONS } from './agents/w04Worker.ts';

function addDaysIso(baseIso: string, days: number): string {
  const d = new Date(`${baseIso}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * Generates deterministic Fictional sample data:
 * - 3 retail sites
 * - 60 people (IDs only, P001-P060, no personal names or PII)
 * - 6 programmes (including one blank isolation_method for ROI Blocked)
 * - 6 months (2026-06 through 2026-11)
 * - Green, amber, red KPI results and one intentional missing input (L07 observations)
 */
export function buildFictionalSeedDataset(): OperationalDataset {
  const months = [
    '2026-06',
    '2026-07',
    '2026-08',
    '2026-09',
    '2026-10',
    '2026-11',
  ];

  const sites: SiteRecord[] = [
    { site_id: 'SITE-01', name: 'North Retail Park (Fictional)' },
    { site_id: 'SITE-02', name: 'Midlands High Street (Fictional)' },
    { site_id: 'SITE-03', name: 'South Flagship Store (Fictional)' },
  ];

  const roleList = [
    'Store Associate',
    'Store Associate',
    'Shift Supervisor',
    'Stock Controller',
    'Customer Service Advisor',
    'Department Lead',
  ];

  // 60 fictional people (IDs only). 48 certified with deterministic average = 65 days (Amber vs 60d target).
  const certDayOffsets = [
    54, 58, 60, 62, 64, 66, 68, 70, 72, 76, 63, 67,
  ]; // mean = 65.0 days exactly
  const people: PersonRecord[] = [];
  for (let i = 1; i <= 60; i += 1) {
    const person_id = `P${String(i).padStart(3, '0')}`;
    const site_id = sites[(i - 1) % 3].site_id;
    const role = roleList[(i - 1) % roleList.length];
    const joinMonthIndex = (i - 1) % 6;
    const joinDay = String(1 + ((i * 3) % 20)).padStart(2, '0');
    const join_date = `${months[joinMonthIndex]}-${joinDay}`;
    const isCertified = i <= 48;
    const certified_date = isCertified
      ? addDaysIso(join_date, certDayOffsets[(i - 1) % certDayOffsets.length])
      : null;

    people.push({
      person_id,
      role,
      site_id,
      join_date,
      certified_date,
    });
  }

  const programmes: ProgrammeRecord[] = [
    {
      programme_id: 'PRG-01',
      name: 'Store Associate Onboarding',
      status: 'Active',
      business_kpi: '90-day retention & checkout accuracy',
      baseline: 78,
      target: 90,
      due_date: '2026-12-15',
      direct_cost: 12000,
      travel_cost: 2400,
      learner_hours: 320,
      hourly_cost: 25,
      attributable_benefit: 42000,
      isolation_method: 'Matched control store comparison',
    },
    {
      programme_id: 'PRG-02',
      name: 'POS Accuracy & Shrink Reduction',
      status: 'Active',
      business_kpi: 'Till variance rate',
      baseline: 1.8,
      target: 0.9,
      due_date: '2026-11-30',
      direct_cost: 9500,
      travel_cost: 1500,
      learner_hours: 240,
      hourly_cost: 30,
      attributable_benefit: 34000,
      isolation_method: 'Pre/post store trend adjustment',
    },
    {
      programme_id: 'PRG-03',
      name: 'Shift Supervisor Readiness',
      status: 'Active',
      business_kpi: 'Internal supervisor readiness',
      baseline: 48,
      target: 70,
      due_date: '2027-01-31',
      direct_cost: 15000,
      travel_cost: 3200,
      learner_hours: 280,
      hourly_cost: 40,
      attributable_benefit: 52000,
      isolation_method: 'Regional manager attribution estimate (conservative 60%)',
    },
    {
      programme_id: 'PRG-04',
      name: 'Health, Safety & Manual Handling Refresh',
      status: 'Mandatory',
      business_kpi: 'Zero overdue safety certifications',
      baseline: 94,
      target: 98,
      due_date: '2026-12-31',
      direct_cost: 6000,
      travel_cost: 800,
      learner_hours: 180,
      hourly_cost: 25,
      attributable_benefit: 19000,
      isolation_method: 'Incident rate baseline comparison',
    },
    {
      programme_id: 'PRG-05',
      name: 'Visual Merchandising Standards',
      status: 'Active',
      business_kpi: 'Store audit compliance score',
      baseline: 72,
      target: 85,
      due_date: '2026-12-20',
      direct_cost: 8400,
      travel_cost: 1600,
      learner_hours: 200,
      hourly_cost: 28,
      attributable_benefit: 25000,
      isolation_method: 'Pilot vs non-pilot store audit delta',
    },
    {
      programme_id: 'PRG-06',
      name: 'Peak Season Service Coaching',
      status: 'Pilot',
      business_kpi: 'Store customer satisfaction score',
      baseline: 81,
      target: 88,
      due_date: '2026-12-10',
      direct_cost: 7000,
      travel_cost: 1000,
      learner_hours: 160,
      hourly_cost: 25,
      attributable_benefit: 26000,
      isolation_method: '', // Intentionally blank -> S2 blocks ROI
    },
  ];

  // 18 sessions across 6 months & 6 programmes.
  // Summed planned = 60, delivered = 56 (93.33% -> L01 Green vs 90%).
  // Summed nominees = 480, attendees = 360 (75.00% -> L02 Red vs 85%).
  const sessions: SessionRecord[] = [];
  const surveys: SurveyRecord[] = [];

  const sessionSpecs: Array<{
    monthIdx: number;
    prgIdx: number;
    planned: number;
    delivered: number;
    nominees: number;
    attendees: number;
    responses: number;
    positive: number;
  }> = [
    { monthIdx: 0, prgIdx: 0, planned: 4, delivered: 4, nominees: 30, attendees: 24, responses: 20, positive: 18 },
    { monthIdx: 0, prgIdx: 1, planned: 3, delivered: 3, nominees: 25, attendees: 18, responses: 16, positive: 14 },
    { monthIdx: 0, prgIdx: 3, planned: 3, delivered: 3, nominees: 25, attendees: 20, responses: 18, positive: 16 },
    { monthIdx: 1, prgIdx: 0, planned: 4, delivered: 4, nominees: 30, attendees: 23, responses: 20, positive: 18 },
    { monthIdx: 1, prgIdx: 2, planned: 3, delivered: 2, nominees: 25, attendees: 17, responses: 15, positive: 13 },
    { monthIdx: 1, prgIdx: 4, planned: 3, delivered: 3, nominees: 25, attendees: 18, responses: 16, positive: 14 },
    { monthIdx: 2, prgIdx: 1, planned: 4, delivered: 4, nominees: 30, attendees: 23, responses: 20, positive: 18 },
    { monthIdx: 2, prgIdx: 3, planned: 3, delivered: 3, nominees: 25, attendees: 19, responses: 17, positive: 15 },
    { monthIdx: 2, prgIdx: 5, planned: 3, delivered: 2, nominees: 25, attendees: 18, responses: 16, positive: 14 },
    { monthIdx: 3, prgIdx: 0, planned: 4, delivered: 4, nominees: 30, attendees: 22, responses: 20, positive: 18 },
    { monthIdx: 3, prgIdx: 2, planned: 3, delivered: 3, nominees: 25, attendees: 19, responses: 17, positive: 15 },
    { monthIdx: 3, prgIdx: 4, planned: 3, delivered: 3, nominees: 25, attendees: 19, responses: 17, positive: 15 },
    { monthIdx: 4, prgIdx: 1, planned: 4, delivered: 3, nominees: 30, attendees: 22, responses: 20, positive: 18 },
    { monthIdx: 4, prgIdx: 3, planned: 3, delivered: 3, nominees: 25, attendees: 19, responses: 18, positive: 16 },
    { monthIdx: 4, prgIdx: 5, planned: 3, delivered: 3, nominees: 25, attendees: 19, responses: 18, positive: 16 },
    { monthIdx: 5, prgIdx: 0, planned: 4, delivered: 4, nominees: 30, attendees: 22, responses: 22, positive: 20 },
    { monthIdx: 5, prgIdx: 2, planned: 3, delivered: 2, nominees: 25, attendees: 19, responses: 20, positive: 18 },
    { monthIdx: 5, prgIdx: 4, planned: 3, delivered: 3, nominees: 25, attendees: 19, responses: 20, positive: 18 },
  ];

  sessionSpecs.forEach((spec, idx) => {
    const session_id = `SES-${String(idx + 1).padStart(3, '0')}`;
    const month = months[spec.monthIdx];
    const day = String(6 + (idx % 3) * 8).padStart(2, '0');
    sessions.push({
      session_id,
      programme_id: programmes[spec.prgIdx].programme_id,
      date: `${month}-${day}`,
      planned: spec.planned,
      delivered: spec.delivered,
      nominees: spec.nominees,
      attendees: spec.attendees,
    });
    surveys.push({
      session_id,
      responses: spec.responses,
      positive: spec.positive,
    });
  });

  // 120 enrolments (2 per person across the 6 programmes).
  // 96 completed of 120 due = 80.00% -> L03 Amber (94.12% of 85% target).
  // Completed paired pre/post average gain = 18.5 points -> L05 Amber (92.5% of 20 pt target).
  const enrolments: EnrolmentRecord[] = [];
  for (let i = 0; i < 60; i += 1) {
    const person = people[i];
    for (let slot = 0; slot < 2; slot += 1) {
      const idx = i * 2 + slot;
      const prg = programmes[(i + slot * 3) % programmes.length];
      const month = months[(i + slot) % months.length];
      const due_date = `${month}-28`;
      const completed = idx < 96; // 96 completed, 24 not yet completed
      const preBase = 50 + (idx % 5); // avg = 52.0 over 96 (Wait: 96 % 5 = 1; let's use mod 4 for exact average)
      const preScore = 50 + (idx % 4) * 2; // 50, 52, 54, 56 -> mean = 53.0
      const gain = idx % 2 === 0 ? 18 : 19; // mean gain = 18.5 exactly across 96 items
      enrolments.push({
        person_id: person.person_id,
        programme_id: prg.programme_id,
        due_date,
        completed_date: completed ? `${month}-21` : null,
        pre_score: completed ? preScore : preBase,
        post_score: completed ? preScore + gain : null,
      });
    }
  }

  // Intentional ONE missing input in the operational dataset:
  // Observation record for PRG-05 has missing observed/showing_behaviour counts (null),
  // leaving L07 Behaviour transfer Blocked until field observation counts are submitted.
  const observations: ObservationRecord[] = [
    {
      programme_id: 'PRG-05',
      date: '2026-11-18',
      observed: null,
      showing_behaviour: null,
    },
  ];

  // 120 mandatory compliance rows (60 people x 2 mandatory courses).
  // 119 compliant, 1 overdue -> 99.17% -> L04 Green (>= 98%).
  const mandatory: MandatoryRecord[] = [];
  people.forEach((person, idx) => {
    mandatory.push({
      person_id: person.person_id,
      course_id: 'MAND-HS-01',
      due_date: '2026-09-30',
      expiry_date: '2027-09-30',
      status: idx === 59 ? 'overdue' : 'compliant',
    });
    mandatory.push({
      person_id: person.person_id,
      course_id: 'MAND-DATA-02',
      due_date: '2026-10-31',
      expiry_date: '2027-10-31',
      status: 'compliant',
    });
  });

  // 10 critical roles (ready_successor entered by a human): 8 ready of 10 = 80% -> L10 Green (>= 70%).
  const critical_roles: CriticalRoleRecord[] = [
    { role_id: 'CR-01-STORE-MGR-N', ready_successor: true, entered_by_human: true },
    { role_id: 'CR-02-STORE-MGR-M', ready_successor: true, entered_by_human: true },
    { role_id: 'CR-03-STORE-MGR-S', ready_successor: false, entered_by_human: true },
    { role_id: 'CR-04-OPS-LEAD-N', ready_successor: true, entered_by_human: true },
    { role_id: 'CR-05-OPS-LEAD-M', ready_successor: true, entered_by_human: true },
    { role_id: 'CR-06-OPS-LEAD-S', ready_successor: true, entered_by_human: true },
    { role_id: 'CR-07-STOCK-LEAD-N', ready_successor: false, entered_by_human: true },
    { role_id: 'CR-08-STOCK-LEAD-M', ready_successor: true, entered_by_human: true },
    { role_id: 'CR-09-SAFETY-LEAD-S', ready_successor: true, entered_by_human: true },
    { role_id: 'CR-10-MERCH-LEAD-ALL', ready_successor: true, entered_by_human: true },
  ];

  // 10 filled vacancies across 6 months: 5 internal of 10 = 50% -> L09 Red (83.33% of 60% target).
  const vacancies: VacancyRecord[] = [
    { role_id: 'VAC-01-SHIFT-SUP', filled_date: '2026-06-14', internal: true },
    { role_id: 'VAC-02-DEPT-LEAD', filled_date: '2026-06-25', internal: false },
    { role_id: 'VAC-03-SHIFT-SUP', filled_date: '2026-07-12', internal: true },
    { role_id: 'VAC-04-STOCK-LEAD', filled_date: '2026-07-29', internal: false },
    { role_id: 'VAC-05-DEPT-LEAD', filled_date: '2026-08-18', internal: true },
    { role_id: 'VAC-06-STORE-MGR', filled_date: '2026-09-04', internal: false },
    { role_id: 'VAC-07-SHIFT-SUP', filled_date: '2026-09-21', internal: true },
    { role_id: 'VAC-08-OPS-LEAD', filled_date: '2026-10-10', internal: false },
    { role_id: 'VAC-09-SHIFT-SUP', filled_date: '2026-11-03', internal: true },
    { role_id: 'VAC-10-DEPT-LEAD', filled_date: '2026-11-22', internal: false },
  ];

  // 6 months budget: summed planned = 120000, actual = 129600 -> 108.00% -> L12 Amber (105% < x <= 110%).
  const budgets: BudgetRecord[] = [
    { month: '2026-06', planned: 20000, actual: 20800 },
    { month: '2026-07', planned: 20000, actual: 21400 },
    { month: '2026-08', planned: 20000, actual: 21800 },
    { month: '2026-09', planned: 20000, actual: 22000 },
    { month: '2026-10', planned: 20000, actual: 21600 },
    { month: '2026-11', planned: 20000, actual: 22000 },
  ];

  // 6 months learning hours: summed hours = 1152, summed headcount = 360 -> 3.20 hrs/month -> L11 Green (>= 3).
  const learning_hours: LearningHoursRecord[] = [
    { month: '2026-06', hours: 186, headcount: 60 },
    { month: '2026-07', hours: 192, headcount: 60 },
    { month: '2026-08', hours: 180, headcount: 60 },
    { month: '2026-09', hours: 198, headcount: 60 },
    { month: '2026-10', hours: 192, headcount: 60 },
    { month: '2026-11', hours: 204, headcount: 60 },
  ];

  // 6 capability gaps scored 1-5 on impact, urgency, size, people.
  const gaps: GapRecord[] = [
    { gap_id: 'GAP-01', impact: 5, urgency: 4, size: 4, people: 5 },
    { gap_id: 'GAP-02', impact: 5, urgency: 4, size: 3, people: 4 },
    { gap_id: 'GAP-03', impact: 4, urgency: 4, size: 3, people: 4 },
    { gap_id: 'GAP-04', impact: 4, urgency: 3, size: 3, people: 3 },
    { gap_id: 'GAP-05', impact: 3, urgency: 3, size: 2, people: 4 },
    { gap_id: 'GAP-06', impact: 3, urgency: 2, size: 2, people: 3 },
  ];

  return {
    data_label: 'Fictional sample data',
    organisation_setting: 'Multi-site retail organisation',
    months,
    sites,
    people,
    programmes,
    sessions,
    enrolments,
    surveys,
    observations,
    mandatory,
    critical_roles,
    vacancies,
    budgets,
    learning_hours,
    gaps,
    trainer_observations: structuredClone(W04_SEED_TRAINER_OBSERVATIONS),
    tasks: [],
    agent_outputs: [],
    approvals: [],
    runs: [],
    audit_logs: [],
  };
}
