import type { AgentRecord, DutyRecord, SystemSettings } from '../shared/types.ts';

export const BASELINE_AGENTS: AgentRecord[] = [
  {
    id: 'M0',
    kind: 'manager',
    name: 'Manager agent',
    description:
      'Receives triggers, dispatches workers, checks results, builds one prioritised pack.',
    executionType: 'ai_agent',
  },
  {
    id: 'W01',
    kind: 'worker',
    name: 'Strategy, stakeholders and change',
    description:
      'Owns learning strategy, roadmap, annual calendar, business cases, stakeholder demand backlog and change adoption.',
    executionType: 'ai_agent',
  },
  {
    id: 'W02',
    kind: 'worker',
    name: 'Needs analysis and competencies',
    description:
      'Owns training needs analysis, root cause review, competency framework, skills matrix and gap prioritisation.',
    executionType: 'ai_agent',
  },
  {
    id: 'W03',
    kind: 'worker',
    name: 'Course design',
    description:
      'Owns learning objectives, design documents, storyboards, lesson plans, assessments and pilot revisions.',
    executionType: 'ai_agent',
  },
  {
    id: 'W04',
    kind: 'worker',
    name: 'Delivery and facilitation',
    description:
      'Owns delivery kits, facilitation support, train the trainer certification evidence, observation, calibration and follow-ups.',
    executionType: 'ai_agent',
  },
  {
    id: 'W05',
    kind: 'worker',
    name: 'LMS and learning technology',
    description:
      'Owns LMS requirements, course publishing, learning paths, enrolment rules, platform data quality and integrations.',
    executionType: 'ai_agent',
  },
  {
    id: 'W06',
    kind: 'worker',
    name: 'Measurement and analytics',
    description:
      'Owns success measures, four-level evaluation, return on investment framing and reporting drafts.',
    executionType: 'ai_agent',
  },
  {
    id: 'W07',
    kind: 'worker',
    name: 'Leadership and talent',
    description:
      'Owns leadership pipeline programmes, development plans, coaching support and succession readiness evidence.',
    executionType: 'ai_agent',
  },
  {
    id: 'W08',
    kind: 'worker',
    name: 'L&D team leadership',
    description:
      'Owns L&D team goals, work allocation, stand-ups, one-to-ones, reviews and team capability development.',
    executionType: 'ai_agent',
  },
  {
    id: 'W09',
    kind: 'worker',
    name: 'Budget and vendors',
    description:
      'Owns budget planning and tracking, vendor selection, contracts and vendor scorecards.',
    executionType: 'ai_agent',
  },
  {
    id: 'W10',
    kind: 'worker',
    name: 'Compliance and governance',
    description:
      'Owns mandatory training matrix, expiry tracking, audit trail, content governance, privacy and responsible AI.',
    executionType: 'ai_agent',
  },
  {
    id: 'W11',
    kind: 'worker',
    name: 'Quality Reviewer',
    description:
      'Independent quality review worker dispatched via M0 to check draft outputs before approval.',
    executionType: 'ai_agent',
  },
  {
    id: 'S1',
    kind: 'service',
    name: 'Data validation',
    description:
      'Deterministic server code that validates schema integrity, ownership rules, required fields and missing data.',
    executionType: 'deterministic_code',
  },
  {
    id: 'S2',
    kind: 'service',
    name: 'Calculation engine',
    description:
      'Deterministic server code that calculates every number, count and metric without using a language model.',
    executionType: 'deterministic_code',
  },
  {
    id: 'S3',
    kind: 'service',
    name: 'Approval and audit',
    description:
      'Deterministic server code that enforces approval levels, prevents auto-approval and logs audit records.',
    executionType: 'deterministic_code',
  },
  {
    id: 'S4',
    kind: 'service',
    name: 'Runs and export',
    description:
      'Deterministic server code that records orchestration runs and produces structured exports.',
    executionType: 'deterministic_code',
  },
];

export const BASELINE_DUTIES: DutyRecord[] = [
  { id: 'D01', owner: 'W01', mode: 'DRAFT', level: 'L2', duty: 'Learning strategy linked to business goals' },
  { id: 'D02', owner: 'W01', mode: 'DRAFT', level: 'L2', duty: 'Priorities, roadmap and annual calendar' },
  { id: 'D03', owner: 'W01', mode: 'DRAFT', level: 'L2', duty: 'Business cases' },
  { id: 'D04', owner: 'W01', mode: 'ASSIST', level: 'L1', duty: 'Stakeholder management and demand backlog' },
  { id: 'D05', owner: 'W01', mode: 'DRAFT', level: 'L1', duty: 'Change, communication and adoption' },
  { id: 'D06', owner: 'W02', mode: 'DRAFT', level: 'L1', duty: 'Training needs analysis and root cause' },
  { id: 'D07', owner: 'W02', mode: 'DRAFT', level: 'L1', duty: 'Competency framework and skills matrix' },
  { id: 'D08', owner: 'W02', mode: 'DRAFT', level: 'L1', duty: 'Prioritise gaps and agree success measures' },
  { id: 'D09', owner: 'W03', mode: 'DRAFT', level: 'L1', duty: 'Objectives and design document' },
  { id: 'D10', owner: 'W03', mode: 'DRAFT', level: 'L1', duty: 'Storyboards, lesson plans and materials' },
  { id: 'D11', owner: 'W03', mode: 'DRAFT', level: 'L1', duty: 'Assessments' },
  { id: 'D12', owner: 'W03', mode: 'ASSIST', level: 'L1', duty: 'Pilot and revision' },
  { id: 'D13', owner: 'W04', mode: 'ASSIST', level: 'L1', duty: 'Delivery kits and facilitation' },
  { id: 'D14', owner: 'W04', mode: 'ASSIST', level: 'L1', duty: 'Train the trainer and certification evidence' },
  { id: 'D15', owner: 'W04', mode: 'ASSIST', level: 'L1', duty: 'Observation and calibration' },
  { id: 'D16', owner: 'W04', mode: 'DRAFT', level: 'L1', duty: 'Learner and manager follow-ups' },
  { id: 'D17', owner: 'W05', mode: 'DRAFT', level: 'L2', duty: 'LMS requirements, selection and setup' },
  { id: 'D18', owner: 'W05', mode: 'DRAFT', level: 'L1', duty: 'Course publishing, learning paths, enrolment rules' },
  { id: 'D19', owner: 'W05', mode: 'ASSIST', level: 'L1', duty: 'Platform administration and data quality' },
  { id: 'D20', owner: 'W05', mode: 'DRAFT', level: 'L2', duty: 'Integrations and AI learning tools' },
  { id: 'D21', owner: 'W06', mode: 'DRAFT', level: 'L1', duty: 'Success measures and four-level evaluation' },
  { id: 'D22', owner: 'W06', mode: 'DRAFT', level: 'L1', duty: 'Return on investment' },
  { id: 'D23', owner: 'W06', mode: 'AUTO', level: 'L0', duty: 'Dashboards and reporting drafts (sharing needs L1)' },
  { id: 'D24', owner: 'W07', mode: 'DRAFT', level: 'L1', duty: 'Leadership pipeline programmes' },
  { id: 'D25', owner: 'W07', mode: 'ASSIST', level: 'L1', duty: 'Development plans and coaching' },
  { id: 'D26', owner: 'W07', mode: 'ASSIST', level: 'L2', duty: 'Succession evidence and readiness gaps' },
  { id: 'D27', owner: 'W08', mode: 'DRAFT', level: 'L1', duty: 'Team goals, work allocation and stand-ups' },
  { id: 'D28', owner: 'W08', mode: 'ASSIST', level: 'L1', duty: 'One-to-ones, reviews and team capability' },
  { id: 'D29', owner: 'W09', mode: 'DRAFT', level: 'L2', duty: 'Budget planning and tracking' },
  { id: 'D30', owner: 'W09', mode: 'ASSIST', level: 'L2', duty: 'Vendor selection, contracts and scorecards' },
  { id: 'D31', owner: 'W10', mode: 'AUTO', level: 'L0', duty: 'Mandatory training matrix, expiry and audit trail (changes need L2)' },
  { id: 'D32', owner: 'W10', mode: 'DRAFT', level: 'L1', duty: 'Content governance, privacy and responsible AI' },
];

export const BASELINE_W03_EFFORT_RATES = {
  instructor_led: { min: 20, max: 50 },
  basic_elearning: { min: 40, max: 90 },
  interactive: { min: 90, max: 200 },
  microlearning: { min: 40, max: 100 },
};

export const BASELINE_SETTINGS: SystemSettings = {
  geminiModel: 'gemini-4-hydrogen',
  sampleSettingLabel: 'Multi-site retail organisation',
  dataNotice: 'Fictional sample data',
  demoMode: true,
  systemPaused: false,
  pausedWorkers: {},
  w03EffortRates: structuredClone(BASELINE_W03_EFFORT_RATES),
  updatedAt: '2026-01-01T00:00:00.000Z',
};
