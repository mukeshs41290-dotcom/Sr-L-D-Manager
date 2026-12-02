import type {
  AgentOutputRecord,
  AgentRecord,
  AnalyticsSnapshot,
  ApprovalLevel,
  ApprovalRecord,
  AuditLogRecord,
  CalculationRules,
  CoverageReport,
  DemoRoleId,
  DutyMode,
  DutyRecord,
  DutySummary,
  GapPriorityResult,
  KpiResult,
  ManagerPack,
  OperationalDataset,
  ProgrammeFinanceResult,
  ProgrammeGateNumber,
  ProgrammeRequestWorkflow,
  ProgrammeStageNumber,
  RagStatus,
  ReportPackDetail,
  ReportPackSummary,
  ResultEscalation,
  RunRecord,
  StepTestReport,
  SystemSettings,
  TriggerDefinition,
  TriggerId,
  ValidationResult,
  WorkerActivityRecord,
  W01InputPayload,
  W01RunResponse,
  W01SamplePreset,
  W01SpecSummary,
  W02InputPayload,
  W02RunResponse,
  W02SamplePreset,
  W02SpecSummary,
  W03EffortRateTable,
  W03InputPayload,
  W03RunResponse,
  W03SamplePreset,
  W03SpecSummary,
  W04InputPayload,
  W04ObservationScores,
  W04RunResponse,
  W04SamplePreset,
  W04SpecSummary,
  W04TrainerObservationRecord,
  W05InputPayload,
  W05RunResponse,
  W05SamplePreset,
  W05SpecSummary,
  W06InputPayload,
  W06RunResponse,
  W06SamplePreset,
  W06SpecSummary,
  W07InputPayload,
  W07RunResponse,
  W07SamplePreset,
  W07SpecSummary,
  W08InputPayload,
  W08RunResponse,
  W08SamplePreset,
  W08SpecSummary,
  W09InputPayload,
  W09RunResponse,
  W09SamplePreset,
  W09SpecSummary,
  W10InputPayload,
  W10RunResponse,
  W10SamplePreset,
  W10SpecSummary,
  W11InputPayload,
  W11RunResponse,
  W11SpecSummary,
  WorkflowState,
} from '../../shared/types.ts';

async function requestJson<T>(
  url: string,
  options: RequestInit = {},
  role?: DemoRoleId
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> | undefined),
  };
  if (role) {
    headers['X-Demo-Role'] = role;
  }

  const res = await fetch(url, { ...options, headers });
  const data = await res.json().catch(() => ({}));

  if (!res.ok) {
    const message =
      typeof data?.error === 'string'
        ? data.error
        : `Request failed with status ${res.status}`;
    throw new Error(message);
  }

  return data as T;
}

export interface DutiesResponse {
  duties: DutyRecord[];
  filteredCount: number;
  overallSummary: DutySummary;
  filteredSummary: DutySummary;
}

export function fetchDuties(filters?: {
  worker?: string;
  mode?: string;
  level?: string;
  q?: string;
}): Promise<DutiesResponse> {
  const params = new URLSearchParams();
  if (filters?.worker && filters.worker !== 'ALL') {
    params.set('worker', filters.worker);
  }
  if (filters?.mode && filters.mode !== 'ALL') {
    params.set('mode', filters.mode);
  }
  if (filters?.level && filters.level !== 'ALL') {
    params.set('level', filters.level);
  }
  if (filters?.q && filters.q.trim()) {
    params.set('q', filters.q.trim());
  }
  const query = params.toString();
  return requestJson<DutiesResponse>(`/api/duties${query ? `?${query}` : ''}`);
}

export function updateDuty(
  id: string,
  payload: {
    owner: string;
    mode: DutyMode;
    level: ApprovalLevel;
    duty: string;
  },
  role: DemoRoleId
): Promise<{ duty: DutyRecord; summary: DutySummary }> {
  return requestJson(
    `/api/duties/${encodeURIComponent(id)}`,
    {
      method: 'PUT',
      body: JSON.stringify(payload),
    },
    role
  );
}

export function resetDutiesBaseline(
  role: DemoRoleId
): Promise<{ duties: DutyRecord[]; summary: DutySummary }> {
  return requestJson('/api/duties/reset', { method: 'POST' }, role);
}

export interface RuntimeControlsState {
  demoMode: boolean;
  systemPaused: boolean;
  pausedWorkers: Record<string, boolean>;
  geminiModel?: string;
}

export function fetchAgents(): Promise<{
  agents: AgentRecord[];
  summary: DutySummary;
  controls: RuntimeControlsState;
  workerActivity?: WorkerActivityMap;
}> {
  return requestJson('/api/agents');
}

export function updateAgent(
  id: string,
  payload: { name: string; description: string },
  role: DemoRoleId
): Promise<{ agent: AgentRecord; summary: DutySummary }> {
  return requestJson(
    `/api/agents/${encodeURIComponent(id)}`,
    {
      method: 'PUT',
      body: JSON.stringify(payload),
    },
    role
  );
}

export function resetAgentsBaseline(
  role: DemoRoleId
): Promise<{ agents: AgentRecord[]; summary: DutySummary }> {
  return requestJson('/api/agents/reset', { method: 'POST' }, role);
}

export function fetchSummary(): Promise<{
  summary: DutySummary;
  validation: ValidationResult;
}> {
  return requestJson('/api/summary');
}

export function fetchSettings(): Promise<{ settings: SystemSettings }> {
  return requestJson('/api/settings');
}

export function updateSettings(
  payload: { geminiModel: string },
  role: DemoRoleId
): Promise<{ settings: SystemSettings }> {
  return requestJson(
    '/api/settings',
    {
      method: 'PUT',
      body: JSON.stringify(payload),
    },
    role
  );
}

// ---------------------------------------------------------------------------
// STEP 2 APIs
// ---------------------------------------------------------------------------

export function fetchAnalytics(): Promise<AnalyticsSnapshot> {
  return requestJson('/api/analytics');
}

export function fetchDataset(): Promise<OperationalDataset> {
  return requestJson('/api/dataset');
}

export function resetDatasetBaseline(
  role: DemoRoleId
): Promise<{ dataset: OperationalDataset; snapshot: AnalyticsSnapshot }> {
  return requestJson('/api/dataset/reset', { method: 'POST' }, role);
}

export function updateProgrammeFinance(
  id: string,
  payload: {
    direct_cost: number;
    travel_cost: number;
    learner_hours: number;
    hourly_cost: number;
    attributable_benefit: number | null;
    isolation_method: string;
  },
  role: DemoRoleId
): Promise<{ snapshot: AnalyticsSnapshot }> {
  return requestJson(
    `/api/programmes/${encodeURIComponent(id)}`,
    {
      method: 'PUT',
      body: JSON.stringify(payload),
    },
    role
  );
}

export function updateKpiTarget(
  id: string,
  payload: { target?: number; bandMin?: number; bandMax?: number },
  role: DemoRoleId
): Promise<{ snapshot: AnalyticsSnapshot }> {
  return requestJson(
    `/api/kpis/${encodeURIComponent(id)}`,
    {
      method: 'PUT',
      body: JSON.stringify(payload),
    },
    role
  );
}

export function updateCalculationRules(
  payload: Partial<CalculationRules>,
  role: DemoRoleId
): Promise<{ snapshot: AnalyticsSnapshot }> {
  return requestJson(
    '/api/rules',
    {
      method: 'PUT',
      body: JSON.stringify(payload),
    },
    role
  );
}

export function resetKpiConfigBaseline(
  role: DemoRoleId
): Promise<{ snapshot: AnalyticsSnapshot }> {
  return requestJson('/api/kpi-config/reset', { method: 'POST' }, role);
}

// ---------------------------------------------------------------------------
// STEP 3 APIs: M0 Runs, Triggers, Controls, S3 Approvals & Audit
// ---------------------------------------------------------------------------

export function fetchTriggers(): Promise<{
  triggers: TriggerDefinition[];
  controls: RuntimeControlsState;
}> {
  return requestJson('/api/triggers');
}

export function updateControls(
  payload: {
    demoMode?: boolean;
    systemPaused?: boolean;
    workerId?: string;
    paused?: boolean;
  },
  role: DemoRoleId
): Promise<{ settings: SystemSettings }> {
  return requestJson(
    '/api/controls',
    {
      method: 'PUT',
      body: JSON.stringify(payload),
    },
    role
  );
}

export function fetchRuns(role: DemoRoleId): Promise<{
  runs: RunRecord[];
  controls: RuntimeControlsState;
}> {
  return requestJson('/api/runs', {}, role);
}

export function executeTriggerRun(
  payload: {
    trigger: TriggerId;
    programmeId?: string | null;
    note?: string;
  },
  role: DemoRoleId
): Promise<{ run: RunRecord }> {
  return requestJson(
    '/api/runs',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    role
  );
}

export function fetchApprovals(role: DemoRoleId): Promise<{
  approvals: ApprovalRecord[];
  outputs: AgentOutputRecord[];
  viewerFiltered: boolean;
}> {
  return requestJson('/api/approvals', {}, role);
}

export function decideApprovalItem(
  approvalId: string,
  payload: { decision: 'Approved' | 'Rejected'; reason?: string },
  role: DemoRoleId
): Promise<{ approval: ApprovalRecord }> {
  return requestJson(
    `/api/approvals/${encodeURIComponent(approvalId)}/decide`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    role
  );
}

export function transitionApprovalItem(
  approvalId: string,
  nextState: WorkflowState,
  role: DemoRoleId
): Promise<{ approval: ApprovalRecord }> {
  return requestJson(
    `/api/approvals/${encodeURIComponent(approvalId)}/transition`,
    {
      method: 'POST',
      body: JSON.stringify({ nextState }),
    },
    role
  );
}

export function remindApprovalItem(
  approvalId: string,
  role: DemoRoleId
): Promise<{ approval: ApprovalRecord }> {
  return requestJson(
    `/api/approvals/${encodeURIComponent(approvalId)}/remind`,
    { method: 'POST' },
    role
  );
}

export function fetchAuditLogs(): Promise<{ audit_logs: AuditLogRecord[] }> {
  return requestJson('/api/audit');
}

export function fetchAllTests(): Promise<StepTestReport> {
  return requestJson('/api/tests/all');
}

// ---------------------------------------------------------------------------
// STEP 4 APIs: Worker W01 (Strategy, stakeholders and change)
// ---------------------------------------------------------------------------

export interface W01SpecResponse {
  spec: W01SpecSummary;
  presets: W01SamplePreset[];
  s2Gaps: GapPriorityResult[];
  s2Kpis: KpiResult[];
  controls: RuntimeControlsState;
}

export function fetchW01Spec(): Promise<W01SpecResponse> {
  return requestJson('/api/workers/W01/spec');
}

export function runWorkerW01Api(
  payload: {
    input: W01InputPayload;
    executionMode: 'demo_saved' | 'live_gemini';
    queueToS3: boolean;
  },
  role: DemoRoleId
): Promise<W01RunResponse> {
  return requestJson(
    '/api/workers/W01/run',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    role
  );
}

// ---------------------------------------------------------------------------
// STEP 5 APIs: Worker W02 (Needs analysis and competencies)
// ---------------------------------------------------------------------------

export interface W02SpecResponse {
  spec: W02SpecSummary;
  presets: W02SamplePreset[];
  s2Gaps: GapPriorityResult[];
  s2Kpis: KpiResult[];
  controls: RuntimeControlsState;
}

export function fetchW02Spec(): Promise<W02SpecResponse> {
  return requestJson('/api/workers/W02/spec');
}

export function runWorkerW02Api(
  payload: {
    input: W02InputPayload;
    executionMode: 'demo_saved' | 'live_gemini';
    queueToS3: boolean;
  },
  role: DemoRoleId
): Promise<W02RunResponse> {
  return requestJson(
    '/api/workers/W02/run',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    role
  );
}

// ---------------------------------------------------------------------------
// STEP 6 APIs: Worker W03 (Course design)
// ---------------------------------------------------------------------------

export interface W03SpecResponse {
  spec: W03SpecSummary;
  presets: W03SamplePreset[];
  effortRates: W03EffortRateTable;
  s2Kpis: KpiResult[];
  controls: RuntimeControlsState;
}

export function fetchW03Spec(): Promise<W03SpecResponse> {
  return requestJson('/api/workers/W03/spec');
}

export function updateW03EffortRatesApi(
  rates: W03EffortRateTable,
  role: DemoRoleId
): Promise<{ effortRates: W03EffortRateTable; spec: W03SpecSummary }> {
  return requestJson(
    '/api/workers/W03/effort-rates',
    {
      method: 'PUT',
      body: JSON.stringify(rates),
    },
    role
  );
}

export function runWorkerW03Api(
  payload: {
    input: W03InputPayload;
    executionMode: 'demo_saved' | 'live_gemini';
    queueToS3: boolean;
  },
  role: DemoRoleId
): Promise<W03RunResponse> {
  return requestJson(
    '/api/workers/W03/run',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    role
  );
}

// ---------------------------------------------------------------------------
// STEP 7 APIs: Worker W04 (Delivery and facilitation)
// ---------------------------------------------------------------------------

export interface W04SpecResponse {
  spec: W04SpecSummary;
  presets: W04SamplePreset[];
  trainerObservations: W04TrainerObservationRecord[];
  s2Kpis: KpiResult[];
  controls: RuntimeControlsState;
}

export function fetchW04Spec(): Promise<W04SpecResponse> {
  return requestJson('/api/workers/W04/spec');
}

export function submitW04ObservationApi(
  payload: {
    trainer_id: string;
    observer_id: string;
    programme_id: string;
    session_date: string;
    scores: W04ObservationScores;
    strengths_note: string;
    development_note: string;
  },
  role: DemoRoleId
): Promise<{
  observation: W04TrainerObservationRecord;
  trainerObservations: W04TrainerObservationRecord[];
}> {
  return requestJson(
    '/api/workers/W04/observations',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    role
  );
}

export function runWorkerW04Api(
  payload: {
    input: W04InputPayload;
    executionMode: 'demo_saved' | 'live_gemini';
    queueToS3: boolean;
  },
  role: DemoRoleId
): Promise<W04RunResponse> {
  return requestJson(
    '/api/workers/W04/run',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    role
  );
}

// ---------------------------------------------------------------------------
// STEP 8 APIs: Worker W05 (LMS and learning technology)
// ---------------------------------------------------------------------------

export interface W05SpecResponse {
  spec: W05SpecSummary;
  presets: W05SamplePreset[];
  s2Kpis: KpiResult[];
  controls: RuntimeControlsState;
}

export function fetchW05Spec(): Promise<W05SpecResponse> {
  return requestJson('/api/workers/W05/spec');
}

export function runWorkerW05Api(
  payload: {
    input: W05InputPayload;
    executionMode: 'demo_saved' | 'live_gemini';
    queueToS3: boolean;
  },
  role: DemoRoleId
): Promise<W05RunResponse> {
  return requestJson(
    '/api/workers/W05/run',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    role
  );
}

// ---------------------------------------------------------------------------
// STEP 9 APIs: Worker W06 (Measurement and analytics)
// ---------------------------------------------------------------------------

export interface W06SpecResponse {
  spec: W06SpecSummary;
  presets: W06SamplePreset[];
  s2Kpis: KpiResult[];
  s2Programmes: ProgrammeFinanceResult[];
  controls: RuntimeControlsState;
}

export function fetchW06Spec(): Promise<W06SpecResponse> {
  return requestJson('/api/workers/W06/spec');
}

export function runWorkerW06Api(
  payload: {
    input: W06InputPayload;
    executionMode: 'demo_saved' | 'live_gemini';
    queueToS3: boolean;
  },
  role: DemoRoleId
): Promise<W06RunResponse> {
  return requestJson(
    '/api/workers/W06/run',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    role
  );
}

// ---------------------------------------------------------------------------
// STEP 10 APIs: Worker W07 (Leadership and talent)
// ---------------------------------------------------------------------------

export interface W07SpecResponse {
  spec: W07SpecSummary;
  presets: W07SamplePreset[];
  s2Kpis: KpiResult[];
  controls: RuntimeControlsState;
}

export function fetchW07Spec(): Promise<W07SpecResponse> {
  return requestJson('/api/workers/W07/spec');
}

export function runWorkerW07Api(
  payload: {
    input: W07InputPayload;
    executionMode: 'demo_saved' | 'live_gemini';
    queueToS3: boolean;
  },
  role: DemoRoleId
): Promise<W07RunResponse> {
  return requestJson(
    '/api/workers/W07/run',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    role
  );
}

// ---------------------------------------------------------------------------
// STEP 11 APIs: Worker W08 (L&D team leadership) & S2 Capacity
// ---------------------------------------------------------------------------

export interface W08SpecResponse {
  spec: W08SpecSummary;
  presets: W08SamplePreset[];
  controls: RuntimeControlsState;
}

export function fetchW08Spec(): Promise<W08SpecResponse> {
  return requestJson('/api/workers/W08/spec');
}

export function runWorkerW08Api(
  payload: {
    input: W08InputPayload;
    executionMode: 'demo_saved' | 'live_gemini';
    queueToS3: boolean;
  },
  role: DemoRoleId
): Promise<W08RunResponse> {
  return requestJson(
    '/api/workers/W08/run',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    role
  );
}

// ---------------------------------------------------------------------------
// STEP 12 APIs: Worker W09 (Budget and vendors)
// ---------------------------------------------------------------------------

export interface W09SpecResponse {
  spec: W09SpecSummary;
  presets: W09SamplePreset[];
  controls: RuntimeControlsState;
}

export function fetchW09Spec(): Promise<W09SpecResponse> {
  return requestJson('/api/workers/W09/spec');
}

export function runWorkerW09Api(
  payload: {
    input: W09InputPayload;
    executionMode: 'demo_saved' | 'live_gemini';
    queueToS3: boolean;
  },
  role: DemoRoleId
): Promise<W09RunResponse> {
  return requestJson(
    '/api/workers/W09/run',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    role
  );
}

// ---------------------------------------------------------------------------
// STEP 13 APIs: Worker W10 (Compliance and governance)
// ---------------------------------------------------------------------------

export interface W10SpecResponse {
  spec: W10SpecSummary;
  presets: W10SamplePreset[];
  controls: RuntimeControlsState;
}

export function fetchW10Spec(): Promise<W10SpecResponse> {
  return requestJson('/api/workers/W10/spec');
}

export function runWorkerW10Api(
  payload: {
    input: W10InputPayload;
    executionMode: 'demo_saved' | 'live_gemini';
    queueToS3: boolean;
  },
  role: DemoRoleId
): Promise<W10RunResponse> {
  return requestJson(
    '/api/workers/W10/run',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    role
  );
}

// ---------------------------------------------------------------------------
// STEP 14 APIs: Worker W11 (Quality Reviewer & Independent Quality Gate)
// ---------------------------------------------------------------------------

export interface W11SamplePresetClient {
  id: string;
  label: string;
  description: string;
  expectedOutcome: string;
  payload: W11InputPayload;
}

export interface W11SpecResponse {
  spec: W11SpecSummary;
  presets: W11SamplePresetClient[];
  s2Kpis: Array<{
    id: string;
    name: string;
    actual: number | null;
    target: number | null;
    status: string;
  }>;
  controls: {
    demoMode: boolean;
    geminiModel: string;
    systemPaused: boolean;
    w11Paused: boolean;
  };
}

export function fetchW11Spec(): Promise<W11SpecResponse> {
  return requestJson('/api/workers/W11/spec');
}

export function runWorkerW11Api(
  payload: {
    input: W11InputPayload;
    executionMode: 'demo_saved' | 'live_gemini';
    queueToS3: boolean;
  },
  role: DemoRoleId
): Promise<W11RunResponse> {
  return requestJson(
    '/api/workers/W11/run',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    role
  );
}

// ---------------------------------------------------------------------------
// STEP 15 APIs: Home Overview, 3-Gate Programme Workflow, Approval Edit & S4 Reports
// ---------------------------------------------------------------------------

export interface HomeOverviewResponse {
  hourlyPlan: Array<{ time: string; block: string }>;
  hourlyPlanSource: string;
  latestRun: RunRecord | null;
  escalations: ResultEscalation[];
  topPriorities: ManagerPack['top_priorities'];
  statusCounts: Record<RagStatus, number>;
  pendingApprovalsCount: number;
  activeProgrammeWorkflows: number;
  controls: RuntimeControlsState;
}

export function fetchHomeOverview(
  role: DemoRoleId
): Promise<HomeOverviewResponse> {
  return requestJson('/api/home/overview', {}, role);
}

export function editApprovalItem(
  approvalId: string,
  payload: { title?: string; due_date?: string; edit_notes?: string },
  role: DemoRoleId
): Promise<{ approval: ApprovalRecord }> {
  return requestJson(
    `/api/approvals/${encodeURIComponent(approvalId)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    },
    role
  );
}

export interface ProgrammeWorkflowsResponse {
  workflows: ProgrammeRequestWorkflow[];
  sampleRequest: {
    title: string;
    business_problem: string;
    sponsor: string;
    target_audience: string;
    business_kpi: string;
    mandatory_programme_change?: boolean;
  };
  controls: RuntimeControlsState;
}

export function fetchProgrammeWorkflows(): Promise<ProgrammeWorkflowsResponse> {
  return requestJson('/api/programme-workflows');
}

export function createProgrammeWorkflowApi(
  payload: {
    title: string;
    business_problem: string;
    sponsor: string;
    target_audience: string;
    business_kpi: string;
    mandatory_programme_change?: boolean;
  },
  role: DemoRoleId
): Promise<{ workflow: ProgrammeRequestWorkflow }> {
  return requestJson(
    '/api/programme-workflows',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    role
  );
}

export function runProgrammeStageApi(
  workflowId: string,
  stage: ProgrammeStageNumber,
  payload: { note?: string },
  role: DemoRoleId
): Promise<{ workflow: ProgrammeRequestWorkflow; run_id: string }> {
  return requestJson(
    `/api/programme-workflows/${encodeURIComponent(workflowId)}/stages/${stage}/run`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    role
  );
}

export function submitProgrammePilotApi(
  workflowId: string,
  payload: {
    cohort_size: number;
    avg_post_score: number;
    satisfaction_pct: number;
    issues_found: string;
    fixes_applied: string;
  },
  role: DemoRoleId
): Promise<{ workflow: ProgrammeRequestWorkflow }> {
  return requestJson(
    `/api/programme-workflows/${encodeURIComponent(workflowId)}/pilot`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    role
  );
}

export function decideProgrammeGateApi(
  workflowId: string,
  gate: ProgrammeGateNumber,
  payload: { decision: 'Approved' | 'Rejected'; reason?: string },
  role: DemoRoleId
): Promise<{ workflow: ProgrammeRequestWorkflow }> {
  return requestJson(
    `/api/programme-workflows/${encodeURIComponent(workflowId)}/gates/${gate}/decide`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    role
  );
}

export function fetchReportPacks(role: DemoRoleId): Promise<{
  packs: ReportPackSummary[];
  viewerFiltered: boolean;
}> {
  return requestJson('/api/reports/packs', {}, role);
}

export function fetchReportPackMarkdown(
  packId: string,
  role: DemoRoleId
): Promise<{ pack: ReportPackDetail }> {
  return requestJson(
    `/api/reports/packs/${encodeURIComponent(packId)}/markdown`,
    {},
    role
  );
}

export function approveRunPackApi(
  runId: string,
  payload: { note?: string },
  role: DemoRoleId
): Promise<{ run: RunRecord }> {
  return requestJson(
    `/api/runs/${encodeURIComponent(runId)}/approve`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    role
  );
}

export type WorkerActivityMap = Record<string, WorkerActivityRecord>;

// ---------------------------------------------------------------------------
// STEP 16 API: Duty, KPI & Audit Coverage Matrix
// ---------------------------------------------------------------------------

export function fetchCoverageReport(): Promise<CoverageReport> {
  return requestJson('/api/coverage');
}



