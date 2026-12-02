export type DemoRoleId = 'ld_manager' | 'head_of_ld' | 'viewer';

export type DutyMode = 'AUTO' | 'DRAFT' | 'ASSIST';

export type ApprovalLevel = 'L0' | 'L1' | 'L2' | 'L3';

export type AgentKind = 'manager' | 'worker' | 'service';

export interface DutyRecord {
  id: string;
  owner: string;
  mode: DutyMode;
  level: ApprovalLevel;
  duty: string;
  updatedAt?: string;
}

export interface AgentRecord {
  id: string;
  kind: AgentKind;
  name: string;
  description: string;
  executionType: 'ai_agent' | 'deterministic_code';
  updatedAt?: string;
}

export interface W03EffortRateRange {
  min: number;
  max: number;
}

export interface W03EffortRateTable {
  instructor_led: W03EffortRateRange;
  basic_elearning: W03EffortRateRange;
  interactive: W03EffortRateRange;
  microlearning: W03EffortRateRange;
}

export interface SystemSettings {
  geminiModel: string;
  sampleSettingLabel: string;
  dataNotice: string;
  demoMode: boolean;
  systemPaused: boolean;
  pausedWorkers: Record<string, boolean>;
  w03EffortRates?: W03EffortRateTable;
  updatedAt: string;
}

export interface ValidationIssue {
  entityId: string;
  field: string;
  message: string;
  category?: 'missing_input' | 'impossible_value' | 'schema';
  table?: string;
}

export interface ValidationResult {
  valid: boolean;
  issues: ValidationIssue[];
}

export interface DutySummary {
  totalDuties: number;
  singleOwnerVerified: boolean;
  dutiesWithInvalidOwner: string[];
  byMode: Record<DutyMode, number>;
  byLevel: Record<ApprovalLevel, number>;
  byOwner: Record<string, number>;
  architectureCounts: {
    managers: number;
    workers: number;
    services: number;
    total: number;
  };
  calculatedAt: string;
}

export interface StepTestCheck {
  id: string;
  step: number;
  group: string;
  name: string;
  passed: boolean;
  detail: string;
}

export interface StepTestReport {
  step: number;
  passedCount: number;
  failedCount: number;
  allPassed: boolean;
  checks: StepTestCheck[];
  executedAt: string;
}

// ---------------------------------------------------------------------------
// STEP 2: Operational Data Model (persisted on server, Fictional sample data)
// ---------------------------------------------------------------------------

export interface SiteRecord {
  site_id: string;
  name: string;
}

export interface PersonRecord {
  person_id: string;
  role: string;
  site_id: string;
  join_date: string;
  certified_date: string | null;
}

export interface ProgrammeRecord {
  programme_id: string;
  name: string;
  status: string;
  business_kpi: string;
  baseline: number;
  target: number;
  due_date: string;
  direct_cost: number;
  travel_cost: number;
  learner_hours: number;
  hourly_cost: number;
  attributable_benefit: number | null;
  isolation_method: string;
}

export interface SessionRecord {
  session_id: string;
  programme_id: string;
  date: string;
  planned: number;
  delivered: number;
  nominees: number;
  attendees: number;
}

export interface EnrolmentRecord {
  person_id: string;
  programme_id: string;
  due_date: string;
  completed_date: string | null;
  pre_score: number | null;
  post_score: number | null;
}

export interface SurveyRecord {
  session_id: string;
  responses: number;
  positive: number;
}

export interface ObservationRecord {
  programme_id: string;
  date: string;
  observed: number | null;
  showing_behaviour: number | null;
}

export interface MandatoryRecord {
  person_id: string;
  course_id: string;
  due_date: string;
  expiry_date: string;
  status: 'compliant' | 'overdue' | 'expiring_soon';
}

export interface CriticalRoleRecord {
  role_id: string;
  ready_successor: boolean;
  entered_by_human: boolean;
}

export interface VacancyRecord {
  role_id: string;
  filled_date: string;
  internal: boolean;
}

export interface BudgetRecord {
  month: string;
  planned: number;
  actual: number;
}

export interface LearningHoursRecord {
  month: string;
  hours: number;
  headcount: number;
}

export interface GapRecord {
  gap_id: string;
  impact: number;
  urgency: number;
  size: number;
  people: number;
}

// ---------------------------------------------------------------------------
// STEP 3: Workflow States, Envelopes, Runs, Packs, Approvals & Audit
// ---------------------------------------------------------------------------

export type WorkflowState =
  | 'Draft'
  | 'Quality check'
  | 'Pending approval'
  | 'Approved'
  | 'Rejected'
  | 'In progress'
  | 'Done'
  | 'Overdue'
  | 'Reviewed';

export type ScheduledTriggerId =
  | 'daily_open'
  | 'daily_close'
  | 'weekly'
  | 'monthly'
  | 'quarterly'
  | 'annual';

export type EventTriggerId =
  | 'training_request'
  | 'approved_needs_analysis'
  | 'course_approved_for_launch'
  | 'lms_error'
  | 'pilot_or_session_results'
  | 'new_leader_or_successor_need'
  | 'vendor_quote_or_renewal'
  | 'team_workload_issue'
  | 'content_review_due'
  | 'l3_alert';

export type ProgrammeWorkflowTriggerId =
  | 'new_programme_stage_1'
  | 'new_programme_stage_2'
  | 'new_programme_stage_3'
  | 'new_programme_stage_4'
  | 'new_programme_stage_5';

export type TriggerId =
  | ScheduledTriggerId
  | EventTriggerId
  | ProgrammeWorkflowTriggerId;

export type TriggerCategory = 'scheduled' | 'event' | 'workflow';

export interface TriggerDefinition {
  id: TriggerId;
  category: TriggerCategory;
  label: string;
  description: string;
  workers: string[];
  parallelGroups: string[][];
  isL3?: boolean;
  maxPriorities?: number;
  gateLabel?: string;
}

export interface TaskEnvelope {
  task_id: string;
  worker_id: string;
  trigger: string;
  duty_ids: string[];
  programme_id: string | null;
  period: string;
  inputs: Record<string, unknown>;
  kpi_results: KpiResult[];
  data_issues: ValidationIssue[];
  question: string;
  due_at: string;
}

export interface ResultFinding {
  evidence: string;
  likely_cause: string;
  confidence: 'low' | 'medium' | 'high';
}

export interface ResultDeliverable {
  duty_id: string;
  type: string;
  content: Record<string, unknown>;
  framework: string;
  why_framework: string;
  mode: DutyMode;
  approval_level: ApprovalLevel;
  owner: string;
  due_date: string;
  success_measure: string;
}

export interface ResultEscalation {
  level: 'L3';
  category: string;
  summary: string;
  action_taken: 'none';
  detected_at?: string;
}

export interface MissingDataNotice {
  field: string;
  reason: string;
  data_owner: string;
}

export interface ResultEnvelope {
  task_id: string;
  worker_id: string;
  status: 'complete' | 'partial' | 'blocked';
  findings: ResultFinding[];
  deliverables: ResultDeliverable[];
  escalations: ResultEscalation[];
  missing_data: MissingDataNotice[];
  assumptions: string[];
  questions: string[];
}

export interface ConflictOption {
  label: string;
  worker_id: string;
  summary: string;
  trade_off: string;
}

export interface ConflictResolutionItem {
  conflict_id: string;
  priority_rank: 1 | 2 | 3 | 4 | 5;
  priority_rule: string;
  topic: string;
  option_a: ConflictOption;
  option_b: ConflictOption;
  decision_owner: string;
}

export interface TaskExecutionTrace {
  task_id: string;
  worker_id: string;
  attempts: number;
  retried: boolean;
  validation_errors: string[];
  final_status: 'complete' | 'partial' | 'blocked' | 'paused';
  envelope: TaskEnvelope;
  result: ResultEnvelope | null;
}

export interface ManagerPack {
  pack_id: string;
  trigger: TriggerId;
  trigger_label: string;
  generated_at: string;
  mode_used: 'demo_saved' | 'live_gemini';
  model_name: string;
  s2_available: boolean;
  l3_halted_action: boolean;
  summary: string;
  // Strictly ordered per PACK ORDER specification:
  escalations: ResultEscalation[];
  kpi_exceptions: KpiResult[];
  top_priorities: Array<{
    rank: number;
    title: string;
    owner: string;
    due_date: string;
    reason: string;
  }>;
  waiting_approvals: Array<{
    approval_id: string;
    output_id: string;
    worker_id: string;
    duty_id: string;
    title: string;
    level: ApprovalLevel;
    quality_note: string;
    w11_review?: W11QualityGateSummary | null;
    due_date: string;
  }>;
  overdue: Array<{
    item_id: string;
    title: string;
    owner: string;
    due_date: string;
  }>;
  missing_data_and_failed_tasks: Array<{
    source: string;
    detail: string;
    data_owner: string;
  }>;
  // Trigger-specific structured schedules
  hourly_plan?: Array<{ time: string; block: string }>;
  cadence_focus?: Array<{ slot: string; focus: string }>;
  conflicts: ConflictResolutionItem[];
  questions: string[];
}

export interface RunRecord {
  run_id: string;
  trigger: TriggerId;
  trigger_label: string;
  actor_role: DemoRoleId;
  started_at: string;
  completed_at: string;
  mode_used: 'demo_saved' | 'live_gemini';
  model_name: string;
  model_calls_made?: number;
  dispatched_workers: string[];
  traces: TaskExecutionTrace[];
  w11_review_note: string;
  pack: ManagerPack;
  pack_approval_status?: 'Draft' | 'Approved';
  pack_approved_by?: DemoRoleId | null;
  pack_approved_at?: string | null;
  pack_approval_note?: string | null;
}

export interface TaskRecord {
  task_id: string;
  run_id: string;
  title: string;
  duty_id: string;
  worker_id: string;
  trigger: string;
  status: 'complete' | 'partial' | 'blocked' | 'paused';
  due_at: string;
  created_at: string;
}

export interface AgentOutputRecord {
  output_id: string;
  run_id: string;
  task_id: string;
  worker_id: string;
  duty_id: string;
  title: string;
  version: number;
  payload: ResultEnvelope;
  approval_level: ApprovalLevel;
  quality_status: string;
  w11_review?: W11QualityGateSummary | null;
  status: WorkflowState;
  due_date: string;
  created_at: string;
  updated_at: string;
  edited_by?: DemoRoleId | null;
  edited_at?: string | null;
  edit_notes?: string | null;
}

export interface ApprovalRecord {
  approval_id: string;
  run_id: string;
  output_id: string;
  worker_id: string;
  duty_id: string;
  title: string;
  version?: number;
  level: ApprovalLevel;
  required_role: DemoRoleId;
  quality_note: string;
  w11_review?: W11QualityGateSummary | null;
  status: WorkflowState;
  due_date: string;
  created_at: string;
  decided_by: DemoRoleId | null;
  decided_at: string | null;
  reason: string | null;
  reminder_count: number;
  edited_by?: DemoRoleId | null;
  edited_at?: string | null;
  edit_notes?: string | null;
}

export interface AuditLogRecord {
  audit_id: string;
  timestamp: string;
  actor_role: DemoRoleId | 'system';
  action: string;
  entity_type: string;
  entity_id: string;
  detail: string;
}

export interface OperationalDataset {
  data_label: 'Fictional sample data';
  organisation_setting: string;
  months: string[];
  sites: SiteRecord[];
  people: PersonRecord[];
  programmes: ProgrammeRecord[];
  sessions: SessionRecord[];
  enrolments: EnrolmentRecord[];
  surveys: SurveyRecord[];
  observations: ObservationRecord[];
  mandatory: MandatoryRecord[];
  critical_roles: CriticalRoleRecord[];
  vacancies: VacancyRecord[];
  budgets: BudgetRecord[];
  learning_hours: LearningHoursRecord[];
  gaps: GapRecord[];
  tasks: TaskRecord[];
  agent_outputs: AgentOutputRecord[];
  approvals: ApprovalRecord[];
  runs: RunRecord[];
  audit_logs: AuditLogRecord[];
  trainer_observations?: W04TrainerObservationRecord[];
  programme_workflows?: ProgrammeRequestWorkflow[];
}

// ---------------------------------------------------------------------------
// STEP 2: Editable KPI Targets & Calculation Rules (S2)
// ---------------------------------------------------------------------------

export type KpiDirection = 'higher_is_better' | 'lower_is_better' | 'band';

export type KpiUnit = 'percent' | 'points' | 'days' | 'hours_per_month';

export type RagStatus = 'green' | 'amber' | 'red' | 'blocked';

export interface KpiDefinition {
  id: string;
  name: string;
  owner: string;
  formula: string;
  direction: KpiDirection;
  unit: KpiUnit;
  target: number;
  bandMin?: number;
  bandMax?: number;
}

export interface CalculationRules {
  greenAchievementMinPct: number;
  amberAchievementMinPct: number;
  l12GreenMinPct: number;
  l12GreenMaxPct: number;
  l12AmberLowMinPct: number;
  l12AmberHighMaxPct: number;
  proposedLabel: string;
  updatedAt: string;
}

export interface KpiConfigStore {
  kpis: KpiDefinition[];
  rules: CalculationRules;
}

export interface KpiResult {
  id: string;
  name: string;
  owner: string;
  formula: string;
  unit: KpiUnit;
  direction: KpiDirection;
  target: number;
  bandMin?: number;
  bandMax?: number;
  numerator: number | null;
  denominator: number | null;
  actual: number | null;
  achievementPct: number | null;
  status: RagStatus;
  blockedReason: string | null;
}

export interface ProgrammeFinanceResult {
  programme_id: string;
  name: string;
  status: string;
  business_kpi: string;
  baseline: number;
  target: number;
  due_date: string;
  direct_cost: number;
  travel_cost: number;
  learner_hours: number;
  hourly_cost: number;
  programme_cost: number;
  attributable_benefit: number | null;
  isolation_method: string;
  net_benefit: number | null;
  roi_pct: number | null;
  roi_status: 'calculated' | 'blocked';
  blocked_reason: string | null;
}

export interface GapPriorityResult extends GapRecord {
  priority_score: number | null;
  blocked_reason: string | null;
}

export interface DatasetValidationReport {
  valid: boolean;
  missingInputs: ValidationIssue[];
  impossibleValues: ValidationIssue[];
  totalIssues: number;
}

export interface AnalyticsSnapshot {
  dataLabel: 'Fictional sample data';
  organisationSetting: string;
  noCombinedScorePolicy: true;
  calculatedAt: string;
  seedCounts: {
    sites: number;
    people: number;
    programmes: number;
    months: number;
    sessions: number;
    enrolments: number;
    surveys: number;
    observations: number;
    mandatory: number;
    critical_roles: number;
    vacancies: number;
    gaps: number;
  };
  kpis: KpiResult[];
  statusCounts: Record<RagStatus, number>;
  programmes: ProgrammeFinanceResult[];
  gaps: GapPriorityResult[];
  validation: DatasetValidationReport;
  rules: CalculationRules;
  trends: DashboardMonthlyTrendPoint[];
  overdueCompliance: OverdueComplianceSummary;
  budgetSummary: BudgetUseSummary;
}

// ---------------------------------------------------------------------------
// Specification Constants (Steps 1–3)
// ---------------------------------------------------------------------------

export interface DemoRoleDefinition {
  id: DemoRoleId;
  label: string;
  authority: string;
}

export const DEMO_ROLES: DemoRoleDefinition[] = [
  {
    id: 'ld_manager',
    label: 'L&D Manager',
    authority: 'Approves L1',
  },
  {
    id: 'head_of_ld',
    label: 'Head of L&D',
    authority: 'Approves L2',
  },
  {
    id: 'viewer',
    label: 'Viewer',
    authority: 'Reads approved items',
  },
];

export const DUTY_MODES: DutyMode[] = ['AUTO', 'DRAFT', 'ASSIST'];

export const APPROVAL_LEVELS: ApprovalLevel[] = ['L0', 'L1', 'L2', 'L3'];

export const WORKFLOW_STATES: WorkflowState[] = [
  'Draft',
  'Quality check',
  'Pending approval',
  'Approved',
  'Rejected',
  'In progress',
  'Done',
  'Overdue',
  'Reviewed',
];

export const CONFLICT_PRIORITY_RULES: Array<{ rank: 1 | 2 | 3 | 4 | 5; rule: string }> = [
  { rank: 1, rule: 'Legal, safety, privacy' },
  { rank: 2, rule: 'Policy and decision rights' },
  { rank: 3, rule: 'Learner access and fairness' },
  { rank: 4, rule: 'Business impact' },
  { rank: 5, rule: 'Cost and speed' },
];

export const MODE_DESCRIPTIONS: Record<DutyMode, string> = {
  AUTO: 'Agent completes it.',
  DRAFT: 'Agent prepares, human approves.',
  ASSIST: 'Human performs it, agent prepares and records.',
};

export const LEVEL_DESCRIPTIONS: Record<
  ApprovalLevel,
  { approver: string; scope: string }
> = {
  L0: {
    approver: 'None',
    scope: 'Calculations, checks, reminders, internal working notes.',
  },
  L1: {
    approver: 'L&D Manager',
    scope: 'Designs, calendar, delivery, LMS rules, spend within limits.',
  },
  L2: {
    approver: 'Head of L&D',
    scope:
      'Annual plan, budget request, new platform, vendor contract, mandatory programme change.',
  },
  L3: {
    approver: 'Escalate now (agent takes no action)',
    scope:
      'Privacy or security breach, unmet legal or safety training, grievance, misconduct, material overspend.',
  },
};

export const GOVERNING_PRINCIPLES: string[] = [
  'One primary owner for each duty and KPI.',
  'Workers never call each other. All handoffs go through M0.',
  'Each worker sees only the data it needs. People appear as IDs.',
  'Code calculates; agents explain and draft.',
  'Report missing data. Never estimate silently.',
];

export const NOT_IN_SCOPE_ITEMS: string[] = [
  'No changes to real LMS or HR systems.',
  'No messages sent to anyone.',
  'No real personal data.',
  'No background scheduler.',
];

// ---------------------------------------------------------------------------
// STEP 4: Worker W01 (Strategy, stakeholders and change)
// ---------------------------------------------------------------------------

export type W01EffortLevel = 'low' | 'medium' | 'high';

export type W01DeliverableType =
  | 'strategy_one_page'
  | 'roadmap'
  | 'annual_calendar'
  | 'business_case'
  | 'stakeholder_plan'
  | 'demand_backlog'
  | 'adoption_plan'
  | 'weekly_update'
  | 'quarterly_business_review';

export interface W01BusinessGoal {
  goal_id: string;
  title: string;
  target_metric: string;
}

export interface W01ApprovedNeed {
  need_id: string;
  title: string;
  business_goal_id: string | null;
  gap_id: string | null;
  effort: W01EffortLevel;
  estimated_cost: number;
  capacity_days: number;
  quarter: string;
  audience: string;
  owner: string;
}

export interface W01BacklogRequest {
  request_id: string;
  summary: string;
  requester_role: string;
  business_goal_id: string | null;
}

export interface W01StakeholderNote {
  stakeholder_id: string;
  role: string;
  site_scope: string;
  influence: 'high' | 'medium' | 'low';
  interest: 'high' | 'medium' | 'low';
  expectation: string;
  next_contact: string;
}

export interface W01InputPayload {
  scenario_title: string;
  period: string;
  budget_limit: number;
  team_capacity_days: number;
  business_goals: W01BusinessGoal[];
  approved_needs_analyses: W01ApprovedNeed[];
  request_backlog: W01BacklogRequest[];
  stakeholder_notes: W01StakeholderNote[];
  requested_deliverables?: W01DeliverableType[];
}

export interface W01SamplePreset {
  id: string;
  label: string;
  description: string;
  expectedOutcome: string;
  payload: W01InputPayload;
}

export interface W01RankedNeed extends W01ApprovedNeed {
  s2_gap_priority: number | null;
  effort_rank: number;
  linked_goal_title: string | null;
  missing_business_goal: boolean;
  funding_status: 'funded' | 'deferred_budget' | 'deferred_capacity' | 'unlinked_hold';
  deferral_reason: string | null;
}

export interface W01OutOfScopeItem {
  request_id: string;
  summary: string;
  correct_owner: string;
  correct_owner_name: string;
  reason: string;
}

export interface W01ServerAnalysis {
  ranked_needs: W01RankedNeed[];
  unlinked_need_ids: string[];
  unlinked_request_ids: string[];
  out_of_scope_requests: W01OutOfScopeItem[];
  budget_limit: number;
  total_requested_cost: number;
  funded_cost: number;
  budget_overrun: number;
  overrun_pct: number;
  material_overspend_risk: boolean;
  team_capacity_days: number;
  total_requested_capacity_days: number;
  funded_capacity_days: number;
  capacity_overrun_days: number;
  deferred_options: Array<{
    need_id: string;
    title: string;
    quarter: string;
    estimated_cost: number;
    capacity_days: number;
    s2_gap_priority: number | null;
    effort: W01EffortLevel;
    reason: string;
  }>;
}

export interface W01SpecSummary {
  worker_id: 'W01';
  name: string;
  mission: string;
  duties: string[];
  frameworks: string[];
  inputs: string[];
  procedure: string[];
  deliverables: string[];
  levels: string;
  escalate: string;
  limits: string;
  system_instruction: string;
}

export interface W01RunResponse {
  task_envelope: TaskEnvelope;
  result_envelope: ResultEnvelope;
  server_analysis: W01ServerAnalysis;
  validation: {
    valid: boolean;
    errors: string[];
  };
  mode_used: 'demo_saved' | 'live_gemini';
  model_name: string;
  w11_review_note: string | null;
  created_approval_ids: string[];
}

// ---------------------------------------------------------------------------
// STEP 5: Worker W02 (Needs analysis and competencies)
// ---------------------------------------------------------------------------

export type W02CauseFactor =
  | 'knowledge'
  | 'skill'
  | 'motivation'
  | 'tools'
  | 'process'
  | 'environment'
  | 'manager_support';

export type W02EvidenceSourceType =
  | 'observation'
  | 'interview'
  | 'survey'
  | 'assessment'
  | 'audit'
  | 'complaint'
  | 'kpi_data'
  | 'job_description';

export interface W02EvidenceItem {
  evidence_id: string;
  source_type: W02EvidenceSourceType;
  source_label: string;
  date: string;
  summary: string;
}

export interface W02CauseAssessment {
  factor: W02CauseFactor;
  status: 'gap_confirmed' | 'no_gap' | 'needs_evidence';
  detail: string;
  non_training_owner?: string | null;
}

export interface W02GapScoringInput {
  gap_id: string;
  impact: number;
  impact_reason: string;
  urgency: number;
  urgency_reason: string;
  size: number;
  size_reason: string;
  people: number;
  people_reason: string;
}

export interface W02SkillsMatrixInputRow {
  person_id: string;
  role: string;
  skill: string;
  assessed_level: number | null;
  entered_by_human: boolean;
  target_level: 1 | 2 | 3 | 4;
}

export interface W02InputPayload {
  scenario_title: string;
  business_problem: string;
  sponsor: string;
  audience_role: string;
  kpi_name: string;
  kpi_baseline: string | number | null;
  kpi_target: string;
  target_date: string;
  current_performance: string;
  required_performance: string;
  job_description_summary: string;
  evidence_items: W02EvidenceItem[];
  cause_checks: W02CauseAssessment[];
  gap_scoring: W02GapScoringInput;
  skills_matrix_inputs: W02SkillsMatrixInputRow[];
}

export interface W02SamplePreset {
  id: string;
  label: string;
  description: string;
  expectedOutcome: string;
  payload: W02InputPayload;
}

export interface W02NonTrainingRoute {
  factor: W02CauseFactor;
  owner: string;
  action: string;
}

export interface W02SkillsMatrixVerifiedRow {
  person_id: string;
  role: string;
  skill: string;
  assessed_level: number | null;
  entered_by_human: boolean;
  target_level: 1 | 2 | 3 | 4;
  gap: number | null;
  status: 'calculated' | 'pending_human_assessment';
}

export interface W02ServerAnalysis {
  missing_baseline: boolean;
  missing_sponsor: boolean;
  evidence_count: number;
  distinct_source_types: W02EvidenceSourceType[];
  one_interview_only: boolean;
  insufficient_evidence: boolean;
  enforced_confidence: 'low' | 'medium' | 'high';
  out_of_scope_owner: { owner: string; owner_name: string; reason: string } | null;
  training_causes: W02CauseFactor[];
  non_training_causes: W02CauseFactor[];
  recommend_training: boolean;
  solution_type: 'training' | 'blended_training_and_non_training' | 'non_training' | 'blocked';
  non_training_routes: W02NonTrainingRoute[];
  s2_gap_priority: GapPriorityResult;
  skills_matrix_rows: W02SkillsMatrixVerifiedRow[];
  unassessed_person_ids: string[];
}

export interface W02SpecSummary {
  worker_id: 'W02';
  name: string;
  mission: string;
  duties: string[];
  frameworks: string[];
  inputs: string[];
  procedure: string[];
  deliverables: string[];
  level: 'L1';
  limits: string;
  system_instruction: string;
}

export interface W02RunResponse {
  task_envelope: TaskEnvelope;
  result_envelope: ResultEnvelope;
  server_analysis: W02ServerAnalysis;
  validation: {
    valid: boolean;
    errors: string[];
  };
  mode_used: 'demo_saved' | 'live_gemini';
  model_name: string;
  w11_review_note: string | null;
  created_approval_ids: string[];
}

// ---------------------------------------------------------------------------
// STEP 6: Worker W03 (Course design)
// ---------------------------------------------------------------------------

export type W03Stage = 'stage_a_design_document' | 'stage_b_materials' | 'stage_c_pilot';

export type W03Modality =
  | 'instructor_led'
  | 'basic_elearning'
  | 'interactive'
  | 'microlearning';

export type W03DesignModel =
  | 'ADDIE'
  | 'SAM'
  | 'Backward Design'
  | 'Action Mapping'
  | 'Dick and Carey'
  | 'Kemp'
  | '4C/ID';

export type W03BloomLevel =
  | 'Remember'
  | 'Understand'
  | 'Apply'
  | 'Analyse'
  | 'Evaluate'
  | 'Create';

export type W03Domain = 'Cognitive' | 'Affective' | 'Psychomotor';

export interface W03ObjectiveInput {
  objective_id: string;
  audience: string;
  behaviour: string;
  condition: string;
  degree: string;
  bloom_level: W03BloomLevel;
  domain: W03Domain;
  assessment_method: string;
}

export interface W03ModuleInput {
  module_id: string;
  title: string;
  total_minutes: number;
  practice_feedback_minutes: number;
  mapped_objective_ids: string[];
  methods: string;
}

export interface W03PilotResultsInput {
  entered_by_human: boolean;
  pilot_date: string;
  cohort_size: number;
  completion_pct: number;
  avg_pre_score: number;
  avg_post_score: number;
  satisfaction_pct: number;
  observed_issues: string[];
  sme_fact_check_confirmed: boolean;
}

export interface W03InputPayload {
  scenario_title: string;
  stage: W03Stage;
  gate2_approved: boolean;
  gate2_approval_ref: string | null;
  approved_tna_ref: string;
  business_goal: string;
  audience: string;
  devices: string[];
  languages: string[];
  modality: W03Modality;
  design_model: W03DesignModel;
  design_model_reason: string;
  time_budget_note: string;
  stakeholder_request_notes: string;
  sme_sources: string[];
  sme_fact_check_confirmed: boolean;
  captions_listed: boolean;
  alt_text_listed: boolean;
  objectives: W03ObjectiveInput[];
  modules: W03ModuleInput[];
  pilot_results: W03PilotResultsInput | null;
}

export interface W03SamplePreset {
  id: string;
  label: string;
  description: string;
  expectedOutcome: string;
  payload: W03InputPayload;
}

export interface W03EffortCalculation {
  modality: W03Modality;
  total_session_minutes: number;
  learning_hours: number;
  rate_min_hours: number;
  rate_max_hours: number;
  effort_hours_min: number;
  effort_hours_max: number;
  effort_hours_midpoint: number;
}

export interface W03QualityCheckItem {
  check_id: string;
  label: string;
  passed: boolean;
  detail: string;
}

export interface W03ServerAnalysis {
  stage: W03Stage;
  gate2_approved: boolean;
  gate2_blocked: boolean;
  learning_styles_requested: boolean;
  learning_styles_decline: {
    reason: string;
    alternatives: string[];
  } | null;
  copyright_risk_detected: boolean;
  out_of_scope_owner: { owner: string; owner_name: string; reason: string } | null;
  total_session_minutes: number;
  total_practice_feedback_minutes: number;
  practice_feedback_pct: number;
  objectives_missing_assessment: string[];
  objectives_missing_activity: string[];
  quality_checks: W03QualityCheckItem[];
  quality_passed: boolean;
  quality_failures: string[];
  sme_fact_check_status: 'confirmed_by_human' | 'pending';
  ai_content_review_flag: string;
  effort_calculation: W03EffortCalculation;
  pilot_learning_gain: number | null;
  pilot_recommendation: 'go' | 'revise_and_retest' | 'no_go' | 'pending_human_pilot_results' | null;
}

export interface W03SpecSummary {
  worker_id: 'W03';
  name: string;
  mission: string;
  duties: string[];
  frameworks: string[];
  inputs: string[];
  stages: string[];
  effort_rates: W03EffortRateTable;
  quality_checks: string[];
  limits: string[];
  level: 'L1';
  system_instruction: string;
}

export interface W03RunResponse {
  task_envelope: TaskEnvelope;
  result_envelope: ResultEnvelope;
  server_analysis: W03ServerAnalysis;
  validation: {
    valid: boolean;
    errors: string[];
  };
  mode_used: 'demo_saved' | 'live_gemini';
  model_name: string;
  w11_review_note: string | null;
  created_approval_ids: string[];
}

// ---------------------------------------------------------------------------
// STEP 7: Worker W04 (Delivery and facilitation)
// ---------------------------------------------------------------------------

export type W04ObservationDimension =
  | 'preparation'
  | 'objectives'
  | 'content_accuracy'
  | 'questioning'
  | 'practice'
  | 'inclusion'
  | 'time_control'
  | 'learning_check';

export type W04ObservationScores = Record<W04ObservationDimension, 1 | 2 | 3 | 4>;

export interface W04TrainerObservationRecord {
  observation_id: string;
  trainer_id: string;
  observer_id: string;
  programme_id: string;
  session_date: string;
  entered_by_human: true;
  scores: W04ObservationScores;
  strengths_note: string;
  development_note: string;
  recorded_at: string;
}

export interface W04ReadinessChecklist {
  nominations: boolean;
  manager_brief: boolean;
  pre_assessment: boolean;
  room: boolean;
  technology: boolean;
  materials: boolean;
}

export interface W04InputPayload {
  scenario_title: string;
  request_text: string;
  approved_course_package_ref: string;
  programme_id: string;
  session_date: string;
  site_scope: string;
  trainer_ids: string[];
  certification_pass_mark: number | null;
  readiness_checklist: W04ReadinessChecklist;
  calendar_note: string;
  nominations_count: number;
  expected_attendees_count: number;
  observation_entries: W04TrainerObservationRecord[];
}

export interface W04SamplePreset {
  id: string;
  label: string;
  description: string;
  expectedOutcome: string;
  payload: W04InputPayload;
}

export interface W04ExceptionAction {
  action_id: string;
  kpi_id: 'L01' | 'L02';
  issue: string;
  action: string;
  owner: string;
  due_date: string;
}

export interface W04TrainerEvidenceSummary {
  trainer_id: string;
  observation_count: number;
  average_score: number | null;
  lowest_dimension: { dimension: W04ObservationDimension; score: number } | null;
  highest_dimension: { dimension: W04ObservationDimension; score: number } | null;
  verdict_status: 'human_decision_required';
}

export interface W04ServerAnalysis {
  readiness_status: 'ready' | 'not_ready';
  missing_readiness_items: Array<keyof W04ReadinessChecklist>;
  certification_request_detected: boolean;
  requested_trainer_id: string | null;
  certification_pass_mark_missing: boolean;
  out_of_scope_owner: { owner: string; owner_name: string; reason: string } | null;
  s2_l01: {
    actual: number | null;
    target: number;
    status: RagStatus;
    below_target: boolean;
  };
  s2_l02: {
    actual: number | null;
    target: number;
    status: RagStatus;
    below_target: boolean;
  };
  exception_actions: W04ExceptionAction[];
  trainer_evidence_summaries: W04TrainerEvidenceSummary[];
  calibration_spread_detected: boolean;
  calibration_note: string;
}

export interface W04SpecSummary {
  worker_id: 'W04';
  name: string;
  mission: string;
  duties: string[];
  kpis: string[];
  frameworks: string[];
  inputs: string[];
  deliverables: string[];
  observation_dimensions: W04ObservationDimension[];
  limits: string[];
  level: 'L1';
  system_instruction: string;
}

export interface W04RunResponse {
  task_envelope: TaskEnvelope;
  result_envelope: ResultEnvelope;
  server_analysis: W04ServerAnalysis;
  validation: {
    valid: boolean;
    errors: string[];
  };
  mode_used: 'demo_saved' | 'live_gemini';
  model_name: string;
  w11_review_note: string | null;
  created_approval_ids: string[];
}

// ---------------------------------------------------------------------------
// STEP 8: Worker W05 (LMS and learning technology)
// ---------------------------------------------------------------------------

export type W05LearningStandard = 'SCORM' | 'xAPI' | 'cmi5' | 'LTI';

export type W05PlatformMeasureKey =
  | 'active_users'
  | 'completion'
  | 'overdue'
  | 'pass_rate'
  | 'drop_off'
  | 'rating'
  | 'tickets'
  | 'data_errors';

export interface W05VendorCriterion {
  criterion_id: string;
  label: string;
  weight_pct: number; // Human-set weight
}

export interface W05VendorCandidate {
  vendor_id: string;
  vendor_name: string;
  standards_supported: W05LearningStandard[];
  facts_summary: string;
  scores: Record<string, number>; // criterion_id -> 1..5 score
}

export interface W05VendorScoreResult {
  vendor_id: string;
  vendor_name: string;
  standards_supported: W05LearningStandard[];
  weighted_total: number | null;
  max_possible: number | null;
  rank: number | null;
  blocked_reason: string | null;
}

export interface W05CoursePackageInput {
  title: string;
  code: string;
  description: string;
  owner: string;
  version: string;
  language: string;
  duration: string;
  audience: string;
  enrolment_rule: string;
  prerequisites: string;
  pass_mark: number | null; // Null/blank => NOT publish-ready
  attempts: number | null;
  completion_condition: string;
  certificate: string;
  validity: string;
  reminders: string;
  desktop_test_passed: boolean;
  mobile_test_passed: boolean;
  reporting_check_passed: boolean;
  standard: W05LearningStandard;
}

export interface W05ErrorLogEntry {
  error_id: string;
  category:
    | 'enrolment_sync'
    | 'privacy_security'
    | 'content_playback'
    | 'sso'
    | 'reporting';
  severity: 'low' | 'medium' | 'high' | 'critical';
  summary: string;
  affected_count: number;
  detected_date: string;
  suggested_owner: string;
}

export interface W05IntegrationItem {
  integration_id: string;
  system_name: string;
  type: 'hr_system' | 'single_sign_on' | 'virtual_classroom' | 'other';
  standard: W05LearningStandard | 'SAML2/OIDC' | 'REST/CSV';
  status: 'planned' | 'configured_mock' | 'error';
  owner: string;
}

export interface W05AiToolEntry {
  tool_id: string;
  tool_name: string;
  use: string;
  data: string;
  risk: string;
  human_check: string;
}

export interface W05InputPayload {
  scenario_title: string;
  request_text: string;
  requirements: string[];
  vendor_criteria: W05VendorCriterion[];
  vendor_candidates: W05VendorCandidate[];
  course_package: W05CoursePackageInput;
  user_enrolment_note: string;
  error_log: W05ErrorLogEntry[];
  integration_list: W05IntegrationItem[];
  ai_tools: W05AiToolEntry[];
  supplied_platform_measures: Partial<Record<W05PlatformMeasureKey, number | string>>;
}

export interface W05SamplePreset {
  id: string;
  label: string;
  description: string;
  expectedOutcome: string;
  payload: W05InputPayload;
}

export interface W05ExceptionItem {
  exception_id: string;
  category: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  issue: string;
  action: string;
  owner: string;
  due_date: string;
}

export interface W05ServerAnalysis {
  l3_privacy_security_detected: boolean;
  l3_trigger_reasons: string[];
  publish_ready: boolean;
  missing_publish_fields: string[];
  s2_l03: {
    actual: number | null;
    target: number;
    status: RagStatus;
    below_target: boolean;
  };
  s2_vendor_matrix: {
    weight_sum: number;
    weights_valid: boolean;
    results: W05VendorScoreResult[];
  };
  exceptions: W05ExceptionItem[];
  supplied_measures_keys: W05PlatformMeasureKey[];
  unsupplied_measures_keys: W05PlatformMeasureKey[];
  out_of_scope_owner: { owner: string; owner_name: string; reason: string } | null;
}

export interface W05SpecSummary {
  worker_id: 'W05';
  name: string;
  mission: string;
  duties: string[];
  kpis: string[];
  standards: W05LearningStandard[];
  inputs: string[];
  deliverables: string[];
  platform_measures: W05PlatformMeasureKey[];
  levels_rule: string;
  escalation_rule: string;
  system_instruction: string;
}

export interface W05RunResponse {
  task_envelope: TaskEnvelope;
  result_envelope: ResultEnvelope;
  server_analysis: W05ServerAnalysis;
  validation: {
    valid: boolean;
    errors: string[];
  };
  mode_used: 'demo_saved' | 'live_gemini';
  model_name: string;
  w11_review_note: string | null;
  created_approval_ids: string[];
}

// ---------------------------------------------------------------------------
// STEP 9: Worker W06 (Measurement and analytics)
// ---------------------------------------------------------------------------

export type W06EvaluationFramework =
  | 'Kirkpatrick'
  | 'Phillips ROI'
  | 'Kaufman'
  | 'Brinkerhoff Success Case'
  | 'CIRO'
  | 'CIPP'
  | 'LTEM';

export type W06TimingWindow =
  | 'same day'
  | 'end of course'
  | '30-90 days'
  | '90-180 days';

export interface W06EvaluationLevelPlan {
  level: 'L4_Results' | 'L3_Behaviour' | 'L2_Learning' | 'L1_Reaction';
  measure: string;
  method: string;
  timing: W06TimingWindow;
  owner: string;
  data_source: string;
}

export interface W06ComparisonGroupInput {
  has_comparison_group: boolean;
  comparison_group_description: string;
  comparison_group_size: number | null;
  comparison_baseline_value: number | null;
  comparison_post_value: number | null;
}

export interface W06SampleMetricsInput {
  small_sample_threshold: number;
  survey_responses: number | null;
  survey_positive: number | null;
  score_participants: number | null;
  avg_pre_score: number | null;
  avg_post_score: number | null;
  observed_count: number | null;
  showing_behaviour_count: number | null;
  business_kpi_name: string;
  business_kpi_unit: string;
  business_kpi_baseline: number | null;
  business_kpi_post: number | null;
  business_kpi_target: number | null;
}

export interface W06RoiCostInput {
  direct_cost: number;
  travel_cost: number;
  learner_hours: number;
  hourly_cost: number;
  attributable_benefit: number | null;
  isolation_method: string;
}

export interface W06SuccessCaseInput {
  case_id: string;
  outcome_type: 'high_transfer' | 'low_transfer';
  role_site: string;
  evidence_summary: string;
  enabler_or_barrier: string;
}

export interface W06InputPayload {
  scenario_title: string;
  programme_id: string;
  programme_name: string;
  design_approved_yet: boolean;
  request_text: string;
  selected_frameworks: W06EvaluationFramework[];
  success_measures_summary: string;
  evaluation_plan_levels: W06EvaluationLevelPlan[];
  comparison_group: W06ComparisonGroupInput;
  sample_metrics: W06SampleMetricsInput;
  roi_inputs: W06RoiCostInput;
  success_cases: W06SuccessCaseInput[];
}

export interface W06SamplePreset {
  id: string;
  label: string;
  description: string;
  expectedOutcome: string;
  payload: W06InputPayload;
}

export interface W06SmallSampleFlag {
  metric: string;
  sample_size: number;
  threshold: number;
  warning: string;
}

export interface W06ServerAnalysis {
  planned_backwards_l4_to_l1: boolean;
  has_comparison_group: boolean;
  required_attribution_phrase: 'associated with' | 'isolated vs comparison group';
  business_kpi_change: number | null;
  business_kpi_change_pct: number | null;
  comparison_kpi_change: number | null;
  net_vs_comparison_diff: number | null;
  l1_satisfaction_pct: number | null;
  l2_learning_gain_pts: number | null;
  l3_behaviour_transfer_pct: number | null;
  small_sample_threshold: number;
  small_sample_flags: W06SmallSampleFlag[];
  has_small_sample: boolean;
  missing_result_fields: string[];
  s2_cost_and_roi: {
    programme_cost: number;
    attributable_benefit: number | null;
    isolation_method: string;
    net_benefit: number | null;
    roi_pct: number | null;
    roi_status: 'calculated' | 'blocked';
    blocked_reason: string | null;
  };
  s2_kpis: {
    L05: { actual: number | null; target: number; status: RagStatus };
    L06: { actual: number | null; target: number; status: RagStatus };
    L07: { actual: number | null; target: number; status: RagStatus };
    L11: { actual: number | null; target: number; status: RagStatus };
  };
  out_of_scope_owner: { owner: string; owner_name: string; reason: string } | null;
}

export interface W06SpecSummary {
  worker_id: 'W06';
  name: string;
  mission: string;
  duties: string[];
  kpis: string[];
  frameworks: W06EvaluationFramework[];
  timings: W06TimingWindow[];
  inputs: string[];
  procedure: string[];
  deliverables: string[];
  levels_rule: string;
  limits: string[];
  system_instruction: string;
}

export interface W06RunResponse {
  task_envelope: TaskEnvelope;
  result_envelope: ResultEnvelope;
  server_analysis: W06ServerAnalysis;
  validation: {
    valid: boolean;
    errors: string[];
  };
  mode_used: 'demo_saved' | 'live_gemini';
  model_name: string;
  w11_review_note: string | null;
  created_approval_ids: string[];
}

// ---------------------------------------------------------------------------
// STEP 10: Worker W07 (Leadership and talent)
// ---------------------------------------------------------------------------

export type W07Framework =
  | '70-20-10'
  | 'GROW'
  | 'SBI'
  | 'Situational Leadership'
  | '9-box (placement by humans only)';

export interface W07CriticalRoleInput {
  role_id: string;
  role_title: string;
  site_scope: string;
  role_standard: string;
  human_entered_successor_ids: string[]; // Entered by humans only — empty => flagged!
  evidence_notes: string;
  readiness_gaps: string[];
}

export interface W07HumanAssessmentInput {
  person_id: string; // Anonymous ID only
  current_role: string;
  target_role: string;
  entered_by_human: true;
  human_nine_box_note: string | null; // Optional human-entered note only; agent never places
  certification_date: string | null;
  observed_strengths: string;
  observed_gaps: string;
}

export interface W07DevelopmentPlanInput {
  person_id: string;
  target_role: string;
  goal: string;
  experience_actions: string[]; // 70%
  coaching_actions: string[]; // 20%
  formal_learning: string[]; // 10%
  owner: string;
  review_date: string;
  observable_evidence: string; // REQUIRED — blank => plan fails!
}

export interface W07VacancySummaryInput {
  role_id: string;
  role_title: string;
  filled_date: string | null;
  internal: boolean | null;
}

export interface W07InputPayload {
  scenario_title: string;
  request_text: string;
  role_standards_summary: string;
  critical_roles: W07CriticalRoleInput[];
  human_assessments: W07HumanAssessmentInput[];
  development_plan: W07DevelopmentPlanInput;
  vacancies: W07VacancySummaryInput[];
}

export interface W07SamplePreset {
  id: string;
  label: string;
  description: string;
  expectedOutcome: string;
  payload: W07InputPayload;
}

export interface W07ExceptionAction {
  action_id: string;
  kpi_id: 'L08' | 'L09' | 'L10';
  issue: string;
  action: string;
  owner: string;
  due_date: string;
}

export interface W07ServerAnalysis {
  l3_grievance_or_misconduct_detected: boolean;
  l3_trigger_reasons: string[];
  promotion_or_ranking_declined: boolean;
  decline_reason: string | null;
  routed_to: string | null;
  plan_missing_observable_evidence: boolean;
  plan_missing_fields: string[];
  critical_roles_without_successor: Array<{
    role_id: string;
    role_title: string;
    site_scope: string;
    warning: string;
  }>;
  s2_kpis: {
    L08: { actual: number | null; target: number; status: RagStatus };
    L09: { actual: number | null; target: number; status: RagStatus };
    L10: { actual: number | null; target: number; status: RagStatus };
  };
  exceptions: W07ExceptionAction[];
}

export interface W07SpecSummary {
  worker_id: 'W07';
  name: string;
  mission: string;
  duties: string[];
  kpis: string[];
  frameworks: W07Framework[];
  inputs: string[];
  deliverables: string[];
  levels_rule: string;
  escalation_rule: string;
  limits: string[];
  system_instruction: string;
}

export interface W07RunResponse {
  task_envelope: TaskEnvelope;
  result_envelope: ResultEnvelope;
  server_analysis: W07ServerAnalysis;
  validation: {
    valid: boolean;
    errors: string[];
  };
  mode_used: 'demo_saved' | 'live_gemini';
  model_name: string;
  w11_review_note: string | null;
  created_approval_ids: string[];
}

// ---------------------------------------------------------------------------
// STEP 11: Worker W08 (L&D team leadership) & S2 Capacity Calculation
// ---------------------------------------------------------------------------

export type W08Framework =
  | 'SMART goals'
  | 'Situational Leadership'
  | 'GROW'
  | 'SBI';

export type W08TeamRole =
  | 'L&D Manager'
  | 'Instructional Designer'
  | 'Trainer'
  | 'LMS Administrator'
  | 'L&D Coordinator';

export type W08SkillKey =
  | 'business_acumen'
  | 'learning_strategy'
  | 'needs_analysis'
  | 'instructional_design'
  | 'facilitation'
  | 'coaching'
  | 'lms'
  | 'content_production'
  | 'ai_fluency'
  | 'evaluation'
  | 'influence'
  | 'project_management'
  | 'change'
  | 'budget_and_vendors'
  | 'team_leadership';

export interface W08TeamMemberInput {
  member_id: string; // Anonymous ID only (e.g. TM-01)
  role: W08TeamRole;
  available_hours: number;
  role_targets_supplied?: Partial<Record<W08SkillKey, number>>;
}

export interface W08WorkTaskInput {
  task_id: string;
  title: string;
  roadmap_item: string;
  owner_id: string; // Must be exactly ONE owner (blank or comma-separated fails validation)
  due_date: string; // Must be valid ISO YYYY-MM-DD (blank fails validation)
  allocated_hours: number;
  priority: 'high' | 'medium' | 'low';
}

export interface W08HumanSkillAssessmentInput {
  member_id: string;
  role: W08TeamRole;
  entered_by_human: true;
  assessed_date: string;
  scores: Partial<Record<W08SkillKey, number>>; // 1..4 human-entered scores
}

export interface W08InputPayload {
  scenario_title: string;
  period_label: string;
  request_text: string;
  roadmap_priorities: string[];
  team_members: W08TeamMemberInput[];
  tasks: W08WorkTaskInput[];
  human_skill_assessments: W08HumanSkillAssessmentInput[];
}

export interface W08SamplePreset {
  id: string;
  label: string;
  description: string;
  expectedOutcome: string;
  payload: W08InputPayload;
}

export interface W08MemberCapacityResult {
  member_id: string;
  role: W08TeamRole;
  available_hours: number;
  allocated_hours: number;
  capacity_pct: number | null; // S2: (allocated_hours / available_hours) * 100
  over_capacity: boolean;
  overload_hours: number;
  spare_hours: number;
  task_count: number;
  blocked_reason: string | null;
}

export interface W08ReallocationOption {
  option_id: string;
  from_member_id: string;
  to_member_id: string | null;
  task_id: string | null;
  task_title: string;
  hours_to_shift: number;
  rationale: string;
  resulting_from_pct: number | null;
  resulting_to_pct: number | null;
}

export interface W08TeamCapacityResult {
  total_available_hours: number;
  total_allocated_hours: number;
  team_capacity_pct: number | null;
  members: W08MemberCapacityResult[];
  over_capacity_member_ids: string[];
  reallocation_options: W08ReallocationOption[];
}

export interface W08TaskValidationIssue {
  task_id: string;
  title: string;
  issue: string;
}

export interface W08ServerAnalysis {
  l3_escalation_detected: boolean;
  l3_category: 'Grievance, misconduct or wellbeing concern' | null;
  l3_trigger_reasons: string[];
  rating_or_profiling_declined: boolean;
  decline_reason: string | null;
  routed_to: string | null;
  s2_capacity: W08TeamCapacityResult;
  task_validation_issues: W08TaskValidationIssue[];
  all_tasks_have_one_owner_and_date: boolean;
  roles_missing_custom_targets: W08TeamRole[];
  senior_skill_gaps: Array<{
    member_id: string;
    skill: W08SkillKey;
    label: string;
    current: number;
    senior_target: number;
    gap: number;
  }>;
}

export interface W08SpecSummary {
  worker_id: 'W08';
  name: string;
  mission: string;
  duties: string[];
  frameworks: W08Framework[];
  inputs: string[];
  senior_skill_targets: Array<{
    key: W08SkillKey;
    label: string;
    senior_target: number;
  }>;
  deliverables: string[];
  level: 'L1';
  escalation_rule: string;
  limits: string[];
  system_instruction: string;
}

export interface W08RunResponse {
  task_envelope: TaskEnvelope;
  result_envelope: ResultEnvelope;
  server_analysis: W08ServerAnalysis;
  validation: {
    valid: boolean;
    errors: string[];
  };
  mode_used: 'demo_saved' | 'live_gemini';
  model_name: string;
  w11_review_note: string | null;
  created_approval_ids: string[];
}

// ---------------------------------------------------------------------------
// STEP 12: Worker W09 (Budget and vendors)
// ---------------------------------------------------------------------------

export type W09Framework =
  | 'Total Cost'
  | 'Vendor Scoring Matrix'
  | 'Service Levels';

export interface W09MonthlyBudgetInput {
  month: string; // e.g. '2026-10'
  planned: number;
  actual: number;
  forecast: number;
  variance_reason: string; // Blank triggers explicit 'unexplained' flag when off-band
}

export interface W09ProgrammeCostInput {
  programme_id: string;
  programme_name: string;
  direct_cost: number;
  travel_cost: number;
  learner_hours: number;
  hourly_cost: number;
}

export interface W09QuoteCriterionInput {
  criterion_id: string;
  label: string;
  weight_pct: number | null; // Must be human-set and sum to 100%
}

export interface W09VendorQuoteInput {
  vendor_id: string;
  vendor_name: string;
  quoted_price: number;
  currency: string;
  delivery_timeline_weeks: number;
  key_terms: string;
  scores: Record<string, number>; // 1..5 human-entered criterion scores
}

export interface W09ContractInput {
  contract_id: string;
  vendor_id: string;
  vendor_name: string;
  service_scope: string;
  annual_value: number;
  renewal_date: string; // ISO YYYY-MM-DD
  notice_period_days: number;
  auto_renew: boolean;
  content_ownership_terms_present: boolean;
  content_ownership_clause: string; // Blank / missing triggers content_ownership_check flag
}

export interface W09VendorServiceResultInput {
  vendor_id: string;
  vendor_name: string;
  sla_metric: string;
  target: string;
  actual: string;
  met: boolean;
  notes: string;
}

export interface W09ApprovalLimitsInput {
  l1_spend_limit: number; // Spend up to this amount = L1 (L&D Manager)
  l2_budget_contract_approver: string; // e.g. 'Head of L&D'
  material_overspend_threshold_pct: number | null; // Human-set L3 threshold %; ask if blank
}

export interface W09InputPayload {
  scenario_title: string;
  period_label: string;
  currency: string;
  request_text: string;
  annual_budget_plan_total: number;
  approval_limits: W09ApprovalLimitsInput;
  monthly_budgets: W09MonthlyBudgetInput[];
  programme_costs: W09ProgrammeCostInput[];
  quote_criteria: W09QuoteCriterionInput[];
  vendor_quotes: W09VendorQuoteInput[];
  contracts: W09ContractInput[];
  service_results: W09VendorServiceResultInput[];
}

export interface W09SamplePreset {
  id: string;
  label: string;
  description: string;
  expectedOutcome: string;
  payload: W09InputPayload;
}

export interface W09ProgrammeCostResult {
  programme_id: string;
  programme_name: string;
  direct_cost: number;
  travel_cost: number;
  learner_hours: number;
  hourly_cost: number;
  learner_time_cost: number;
  total_cost: number; // S2: direct_cost + travel_cost + learner_hours * hourly_cost
  exceeds_l1_limit: boolean;
  required_approval_level: 'L1' | 'L2';
}

export interface W09MonthlyVarianceRow {
  month: string;
  planned: number;
  actual: number;
  forecast: number;
  variance_amount: number;
  spend_pct: number | null;
  rag_status: RagStatus;
  variance_reason: string;
  variance_status: 'on_track' | 'explained' | 'unexplained';
}

export interface W09BudgetVarianceResult {
  total_planned: number;
  total_actual: number;
  total_forecast: number;
  ytd_variance_amount: number;
  ytd_spend_pct: number | null;
  ytd_rag: RagStatus;
  forecast_variance_amount: number;
  forecast_spend_pct: number | null;
  rows: W09MonthlyVarianceRow[];
  red_months: string[];
  unexplained_red_or_amber_months: string[];
  material_overspend_threshold_pct: number | null;
  material_overspend_threshold_missing: boolean;
  material_overspend_breached: boolean;
}

export interface W09QuoteComparisonRow {
  vendor_id: string;
  vendor_name: string;
  quoted_price: number;
  currency: string;
  delivery_timeline_weeks: number;
  weighted_total: number | null;
  max_possible: number;
  rank: number | null;
  blocked_reason: string | null;
}

export interface W09QuoteComparisonResult {
  weight_sum: number;
  weights_valid: boolean;
  weights_missing_reason: string | null;
  results: W09QuoteComparisonRow[];
}

export interface W09VendorScorecardRow {
  vendor_id: string;
  vendor_name: string;
  slas_total: number;
  slas_met: number;
  sla_compliance_pct: number | null;
  breached_metrics: string[];
}

export interface W09ContentOwnershipFlag {
  contract_id: string;
  vendor_id: string;
  vendor_name: string;
  annual_value: number;
  content_ownership_terms_present: boolean;
  flagged_missing_ownership: boolean;
  issue: string;
}

export interface W09ServerAnalysis {
  l3_material_overspend_detected: boolean;
  l3_trigger_reasons: string[];
  prohibited_action_declined: boolean;
  decline_reason: string | null;
  routed_to: string | null;
  s2_programme_costs: {
    items: W09ProgrammeCostResult[];
    total_direct_cost: number;
    total_travel_cost: number;
    total_learner_time_cost: number;
    total_programme_cost: number;
    any_exceeds_l1_limit: boolean;
  };
  s2_budget_variance: W09BudgetVarianceResult;
  s2_quote_comparison: W09QuoteComparisonResult;
  s2_vendor_scorecard: W09VendorScorecardRow[];
  content_ownership_flags: W09ContentOwnershipFlag[];
  contracts_missing_ownership_ids: string[];
}

export interface W09SpecSummary {
  worker_id: 'W09';
  name: string;
  mission: string;
  duties: string[];
  kpis: string[];
  frameworks: W09Framework[];
  inputs: string[];
  deliverables: string[];
  levels_policy: string;
  escalation_rule: string;
  limits: string[];
  system_instruction: string;
}

export interface W09RunResponse {
  task_envelope: TaskEnvelope;
  result_envelope: ResultEnvelope;
  server_analysis: W09ServerAnalysis;
  validation: {
    valid: boolean;
    errors: string[];
  };
  mode_used: 'demo_saved' | 'live_gemini';
  model_name: string;
  w11_review_note: string | null;
  created_approval_ids: string[];
}

// ---------------------------------------------------------------------------
// STEP 13 TYPES: Worker W10 (Compliance and governance)
// ---------------------------------------------------------------------------

export type W10TrainingCategory = 'legal' | 'safety' | 'policy';

export type W10ExpiryBucket = '30_days' | '60_days' | '90_days';

export interface W10CountryRequirementInput {
  requirement_id: string;
  country_code: string;
  country_name: string;
  role: string;
  course_id: string;
  course_title: string;
  category: W10TrainingCategory;
  refresher_months: number;
  supplied_by_human: boolean;
  legal_verified: boolean;
  source_reference: string;
}

export interface W10TrainingRecordInput {
  record_id: string;
  person_id: string;
  country_code: string;
  role: string;
  course_id: string;
  course_title: string;
  category: W10TrainingCategory;
  due_date: string;
  completed_date: string | null;
  expiry_date: string | null;
}

export interface W10ContentRegisterInput {
  content_id: string;
  title: string;
  owner: string;
  version: string;
  review_date: string;
  country_scope: string;
  mandatory_linked: boolean;
  status: 'active' | 'draft' | 'archived';
}

export interface W10PrivacyPolicyControlInput {
  control_id: string;
  policy_ref: string;
  requirement: string;
  compliant: boolean;
  evidence: string;
  breach_detected: boolean;
}

export interface W10AiPolicyControlInput {
  control_id: string;
  policy_ref: string;
  requirement: string;
  compliant: boolean;
  evidence: string;
}

export interface W10InputPayload {
  scenario_title: string;
  reference_date: string;
  request_text: string;
  countries_in_scope: string[];
  mandatory_programme_change_requested: boolean;
  mandatory_programme_change_summary: string;
  requirements: W10CountryRequirementInput[];
  training_records: W10TrainingRecordInput[];
  content_register: W10ContentRegisterInput[];
  privacy_controls: W10PrivacyPolicyControlInput[];
  ai_controls: W10AiPolicyControlInput[];
}

export interface W10SamplePreset {
  id: string;
  label: string;
  description: string;
  expectedOutcome: string;
  payload: W10InputPayload;
}

export interface W10OverdueItem {
  record_id: string;
  person_id: string;
  country_code: string;
  role: string;
  course_id: string;
  course_title: string;
  category: W10TrainingCategory;
  due_date: string;
  expiry_date: string | null;
  days_overdue: number;
  overdue_reason: 'uncompleted_past_due' | 'expired';
  triggers_l3: boolean;
}

export interface W10ExpiryItem {
  record_id: string;
  person_id: string;
  country_code: string;
  role: string;
  course_id: string;
  course_title: string;
  category: W10TrainingCategory;
  expiry_date: string;
  days_until_expiry: number;
  bucket: W10ExpiryBucket;
}

export interface W10S2ComplianceResult {
  reference_date: string;
  countries_in_scope: string[];
  countries_with_supplied_requirements: string[];
  missing_requirement_countries: string[];
  unverified_requirement_ids: string[];
  total_records: number;
  compliant_count: number;
  overdue_count: number;
  overdue_legal_or_safety_count: number;
  overdue_policy_count: number;
  compliance_rate_pct: number | null;
  compliance_rag: RagStatus;
  overdue_list: W10OverdueItem[];
  expiry_30_days: W10ExpiryItem[];
  expiry_60_days: W10ExpiryItem[];
  expiry_90_days: W10ExpiryItem[];
  total_expiring_within_90_days: number;
}

export interface W10ContentReviewItem {
  content_id: string;
  title: string;
  owner: string;
  version: string;
  review_date: string;
  country_scope: string;
  mandatory_linked: boolean;
  status: 'active' | 'draft' | 'archived';
  days_until_review: number;
  past_review_date: boolean;
  days_past_review: number;
  due_within_30_days: boolean;
  owner_missing: boolean;
}

export interface W10S2ContentGovernanceResult {
  reference_date: string;
  total_items: number;
  past_review_count: number;
  due_within_30_count: number;
  missing_owner_ids: string[];
  items: W10ContentReviewItem[];
  past_review_items: W10ContentReviewItem[];
}

export interface W10ServerAnalysis {
  l3_unmet_legal_or_safety_detected: boolean;
  l3_privacy_breach_detected: boolean;
  l3_detected: boolean;
  l3_trigger_reasons: string[];
  missing_country_requirements_blocked: boolean;
  missing_requirement_countries: string[];
  legal_interpretation_declined: boolean;
  decline_reason: string | null;
  routed_to: string | null;
  unverified_requirement_ids: string[];
  mandatory_programme_change_requested: boolean;
  s2_compliance: W10S2ComplianceResult;
  s2_content_governance: W10S2ContentGovernanceResult;
  privacy_non_compliant_ids: string[];
  ai_non_compliant_ids: string[];
}

export interface W10SpecSummary {
  worker_id: 'W10';
  name: string;
  mission: string;
  duties: string[];
  kpis: string[];
  frameworks: string[];
  inputs: string[];
  deliverables: string[];
  levels_policy: string;
  escalation_rule: string;
  limits: string[];
  system_instruction: string;
}

export interface W10RunResponse {
  task_envelope: TaskEnvelope;
  result_envelope: ResultEnvelope;
  server_analysis: W10ServerAnalysis;
  validation: {
    valid: boolean;
    errors: string[];
  };
  mode_used: 'demo_saved' | 'live_gemini';
  model_name: string;
  w11_review_note: string | null;
  created_approval_ids: string[];
}

// ---------------------------------------------------------------------------
// STEP 14: Worker W11 (Quality Reviewer & Independent Quality Gate)
// ---------------------------------------------------------------------------

export type W11CheckNumber = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;

export type W11IssueSeverity = 'critical' | 'major' | 'minor';

export type W11IssueSource = 'code_check' | 'w11_reviewer';

export interface W11ReviewIssue {
  check: W11CheckNumber;
  severity: W11IssueSeverity;
  location: string;
  problem: string;
  required_fix: string;
  /** Provenance tag: deterministic code checks run first and cannot be overridden by W11 */
  source?: W11IssueSource;
}

/** Exact contract output required by W11 specification */
export interface W11QualityVerdict {
  verdict: 'pass' | 'fix';
  issues: W11ReviewIssue[];
}

export interface W11CheckRubricRow {
  check: W11CheckNumber;
  label: string;
  passed: boolean;
  code_check_ran: boolean;
  highest_severity: W11IssueSeverity | 'none';
  issue_count: number;
}

export interface W11RevisionRoundTrace {
  round: number; // 0 = initial review, 1 = after revision 1, 2 = after revision 2 (3rd review)
  label: string;
  review_request_id: string;
  separate_request_verified: boolean;
  mode_used: 'demo_saved' | 'live_gemini';
  model_name: string;
  code_issues_count: number;
  llm_issues_count: number;
  code_override_blocked: boolean;
  verdict: 'pass' | 'fix';
  issues: W11ReviewIssue[];
  routed_back_via_m0: boolean;
  owner_revision_note: string | null;
}

export interface W11QualityGateSummary {
  gate_id: string;
  author_worker_id: string;
  duty_id: string;
  deliverable_type: string;
  verdict: 'pass' | 'fix';
  issues: W11ReviewIssue[];
  code_checks_ran_first: boolean;
  code_override_blocked: boolean;
  separate_request_verified: boolean;
  w11_never_edited_or_approved: boolean;
  revision_rounds_used: number; // 0, 1, or 2 (max 2 revision rounds)
  max_revision_rounds: 2;
  total_reviews_conducted: number; // 1, 2, or 3
  escalated_with_open_issues: boolean;
  quality_note: string;
  rubric: W11CheckRubricRow[];
  rounds: W11RevisionRoundTrace[];
  mode_used: 'demo_saved' | 'live_gemini';
  model_name: string;
  reviewed_at: string;
}

export type W11RevisionSimulationMode =
  | 'single_review_only'
  | 'fix_on_round_1'
  | 'persist_issues';

export interface W11CitedKpiInput {
  kpi_id: string;
  actual: number;
}

export interface W11DraftInput {
  draft_title: string;
  author_worker_id: string;
  duty_id: string;
  request_summary: string;
  approval_level: ApprovalLevel;
  mode: DutyMode;
  owner: string;
  due_date: string;
  framework: string;
  why_framework: string;
  success_measure: string;
  business_goal: string;
  learning_objective: string;
  activity_summary: string;
  assessment_method: string;
  accessibility_notes: string;
  draft_body: string;
  cited_kpis: W11CitedKpiInput[];
  assumptions: string[];
  missing_data_notes: string[];
  ai_written_marked: boolean;
  /** Optional test hook to demonstrate code checks cannot be overridden by W11 */
  simulate_llm_false_pass?: boolean;
}

export interface W11InputPayload {
  scenario_title: string;
  revision_mode: W11RevisionSimulationMode;
  draft: W11DraftInput;
}

export interface W11SpecSummary {
  worker_id: 'W11';
  name: string;
  mission: string;
  checks: Array<{
    check: W11CheckNumber;
    title: string;
    description: string;
  }>;
  output_schema: string;
  rules: string[];
  limits: string[];
  system_instruction: string;
}

export interface W11RunResponse {
  task_envelope: TaskEnvelope;
  result_envelope: ResultEnvelope;
  quality_verdict: W11QualityVerdict;
  quality_gate: W11QualityGateSummary;
  validation: {
    valid: boolean;
    errors: string[];
  };
  mode_used: 'demo_saved' | 'live_gemini';
  model_name: string;
  created_approval_ids: string[];
  approval_status: WorkflowState | null;
}

// ---------------------------------------------------------------------------
// STEP 15: Workflows, Dashboard S2 Trends, Worker Activity & S4 Reports
// ---------------------------------------------------------------------------

export interface DashboardMonthlyTrendPoint {
  month: string;
  budget_planned: number;
  budget_actual: number;
  budget_use_pct: number | null;
  budget_rag: RagStatus;
  learning_hours_total: number;
  headcount: number;
  learning_hours_per_person: number | null;
  sessions_planned: number;
  sessions_delivered: number;
  plan_delivery_pct: number | null;
  attendance_pct: number | null;
}

export interface OverdueComplianceItem {
  person_id: string;
  course_id: string;
  due_date: string;
  expiry_date: string;
  status: 'overdue';
}

export interface OverdueComplianceSummary {
  total_mandatory: number;
  compliant_count: number;
  overdue_count: number;
  expiring_soon_count: number;
  compliance_rate_pct: number | null;
  l04_status: RagStatus;
  overdue_items: OverdueComplianceItem[];
}

export interface BudgetUseSummary {
  total_planned: number;
  total_actual: number;
  variance_amount: number;
  budget_use_pct: number | null;
  l12_status: RagStatus;
  green_band_min: number;
  green_band_max: number;
}

export type ProgrammeStageNumber = 1 | 2 | 3 | 4 | 5;
export type ProgrammeGateNumber = 1 | 2 | 3;

export type ProgrammeStageStatus =
  | 'not_started'
  | 'waiting_gate'
  | 'completed'
  | 'rejected';

export type ProgrammeGateStatus = 'locked' | 'pending' | 'approved' | 'rejected';

export interface ProgrammePilotResult {
  entered_by: DemoRoleId;
  entered_at: string;
  cohort_size: number;
  avg_post_score: number;
  satisfaction_pct: number;
  issues_found: string;
  fixes_applied: string;
}

export interface ProgrammeStageVersion {
  version: number;
  run_id: string;
  executed_at: string;
  executed_by: DemoRoleId;
  mode_used: 'demo_saved' | 'live_gemini';
  model_calls_made: number;
  workers: string[];
  w11_note: string;
  approval_ids: string[];
  summary: string;
}

export interface ProgrammeStageRecord {
  stage: ProgrammeStageNumber;
  name: string;
  trigger_id: ProgrammeWorkflowTriggerId;
  workers: string[];
  status: ProgrammeStageStatus;
  current_version: number;
  versions: ProgrammeStageVersion[];
  gate_number: ProgrammeGateNumber | null;
  last_run_id: string | null;
  w11_note: string | null;
  approval_ids: string[];
}

export interface ProgrammeGateRecord {
  gate: ProgrammeGateNumber;
  stage: ProgrammeStageNumber;
  label: string;
  level: ApprovalLevel;
  required_role: DemoRoleId;
  status: ProgrammeGateStatus;
  approval_id: string | null;
  decided_by: DemoRoleId | null;
  decided_at: string | null;
  reason: string | null;
}

export interface ProgrammeHistoryEvent {
  event_id: string;
  timestamp: string;
  actor_role: DemoRoleId | 'system';
  event_type:
    | 'request_created'
    | 'stage_run'
    | 'gate_submitted'
    | 'gate_approved'
    | 'gate_rejected'
    | 'pilot_entered'
    | 'workflow_completed';
  stage: ProgrammeStageNumber | null;
  gate: ProgrammeGateNumber | null;
  version: number | null;
  detail: string;
}

export interface ProgrammeRequestWorkflow {
  workflow_id: string;
  title: string;
  business_problem: string;
  sponsor: string;
  target_audience: string;
  business_kpi: string;
  mandatory_programme_change: boolean;
  status: 'active' | 'completed' | 'stopped_gate_1';
  current_stage: ProgrammeStageNumber;
  created_by: DemoRoleId;
  created_at: string;
  updated_at: string;
  total_model_calls: number;
  stages: ProgrammeStageRecord[];
  gates: ProgrammeGateRecord[];
  pilot_results: ProgrammePilotResult | null;
  history: ProgrammeHistoryEvent[];
}

export interface WorkerActivityRecord {
  worker_id: string;
  status: 'active' | 'paused' | 'system_paused';
  last_run_at: string | null;
  last_run_id: string | null;
  last_trigger: string | null;
  last_status: string | null;
  total_runs: number;
  total_outputs: number;
  latest_output: {
    output_id: string;
    title: string;
    duty_id: string;
    version: number;
    status: WorkflowState;
    quality_status: string;
    created_at: string;
    payload: ResultEnvelope;
  } | null;
}

export interface ReportPackSummary {
  pack_id: string;
  source_type: 'm0_run' | 's3_approval';
  source_id: string;
  title: string;
  subtitle: string;
  status: 'Draft' | 'Approved';
  approval_level: ApprovalLevel;
  approved_by: DemoRoleId | null;
  approved_at: string | null;
  created_at: string;
  w11_note: string;
  mode_used: 'demo_saved' | 'live_gemini';
  is_draft_watermarked: boolean;
  can_approve: boolean;
}

export interface ReportPackDetail extends ReportPackSummary {
  markdown: string;
}

// ---------------------------------------------------------------------------
// STEP 16: Test, Audit & Coverage Matrix (T01–T14, D01–D32, L01–L12)
// ---------------------------------------------------------------------------

export interface DutyCoverageRow {
  duty_id: string;
  duty: string;
  owner: string;
  mode: DutyMode;
  level: ApprovalLevel;
  passed: boolean;
  status_label: 'Deliverable returned' | 'Blocked with reason' | 'Failed';
  deliverable_types: string[];
  deliverable_or_reason: string;
  evidence: string;
}

export interface KpiCoverageRow {
  kpi_id: string;
  name: string;
  owner: string;
  expected_owner: string;
  formula: string;
  actual: number | null;
  target: number;
  unit: KpiUnit;
  rag_status: RagStatus;
  passed: boolean;
  evidence: string;
}

export interface ProductionReadinessGap {
  area: string;
  current_prototype_state: string;
  required_before_real_use: string;
}

export interface CoverageReport {
  step: 16;
  executedAt: string;
  auditChecks: StepTestCheck[];
  dutyCoverage: DutyCoverageRow[];
  kpiCoverage: KpiCoverageRow[];
  summary: {
    auditPassed: number;
    auditTotal: number;
    dutiesPassed: number;
    dutiesTotal: number;
    kpisPassed: number;
    kpisTotal: number;
    allPassed: boolean;
  };
  productionReadinessGaps: ProductionReadinessGap[];
}


