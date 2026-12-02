import { GoogleGenAI, Type } from '@google/genai';
import type {
  AnalyticsSnapshot,
  DutyRecord,
  MissingDataNotice,
  OperationalDataset,
  ResultDeliverable,
  ResultEnvelope,
  ResultEscalation,
  ResultFinding,
  TaskEnvelope,
  W09ContentOwnershipFlag,
  W09Framework,
  W09InputPayload,
  W09SamplePreset,
  W09ServerAnalysis,
  W09SpecSummary,
} from '../../shared/types.ts';
import { BASELINE_KPI_CONFIG } from '../kpiBaseline.ts';
import {
  calculateW09BudgetVariance,
  calculateW09ProgrammeCosts,
  calculateW09QuoteComparison,
  calculateW09VendorScorecard,
} from '../services/s2Calculations.ts';
import { buildWorkerSystemInstruction } from './shared-contract.ts';

export const W09_FRAMEWORKS: W09Framework[] = [
  'Total Cost',
  'Vendor Scoring Matrix',
  'Service Levels',
];

export const W09_DELIVERABLE_TYPES = [
  'programme_cost_sheet',
  'annual_budget',
  'monthly_variance',
  'vendor_brief',
  'quote_comparison',
  'negotiation_points',
  'vendor_scorecard',
  'content_ownership_check',
  'renewal_calendar',
] as const;

export const W09_SPEC_PROMPT = `SPEC: W09 Budget and vendors
Mission: Spend well and hold suppliers to account.
Duties: D29, D30. KPI: L12 (Budget use: actual / planned spend to date; green 95–105%, amber 90–95% or 105–110%, red <90% or >110%).
Frameworks: Total Cost, Vendor Scoring Matrix, Service Levels.
Inputs: budget, actual spend, programme costs, learner hours, quotes, contracts, service results, approval limits.
Deliverables:
- programme_cost_sheet: S2 total cost including direct cost, travel cost, and learner time (learner_hours * hourly_cost).
- annual_budget: annual plan, YTD actuals, forecast, and approval thresholds.
- monthly_variance: monthly and YTD spend %, RAG status (spend at 112% is RED), forecast, and root-cause reason (if blank on non-green variance, explicitly mark unexplained).
- vendor_brief: clear scope, SLA targets, and mandatory IP/content ownership clauses for human buyers to issue.
- quote_comparison: S2 weighted vendor comparison using human-set weights summing to 100%; if weights are missing or invalid, block ranking and ask for human-set weights.
- negotiation_points: evidence-based commercial, SLA, and IP negotiation points for human buyers.
- vendor_scorecard: S2 service-level (SLA) compliance and breached metrics per supplier.
- content_ownership_check: contract-by-contract verification of explicit content ownership / IP terms; flag any contract without content ownership terms.
- renewal_calendar: contract renewal dates, notice-period deadlines, and auto-renewal risk dates.
Levels: spend within limits L1 (L&D Manager); budget, vendor selection, and contract L2 (Head of L&D).
Escalate: material overspend -> L3 immediately, take NO action (threshold set by a human; ask if blank).
Limits: NEVER approve spend, NEVER sign a contract, and NEVER contact a vendor. All approvals, signatures, and external supplier communications are performed strictly by humans.`;

export const W09_SYSTEM_INSTRUCTION = buildWorkerSystemInstruction(
  'W09',
  'Budget and vendors',
  W09_SPEC_PROMPT
);

export const W09_SPEC_SUMMARY: W09SpecSummary = {
  worker_id: 'W09',
  name: 'Budget and vendors',
  mission: 'Spend well and hold suppliers to account.',
  duties: ['D29', 'D30'],
  kpis: ['L12'],
  frameworks: [...W09_FRAMEWORKS],
  inputs: [
    'budget',
    'actual spend',
    'programme costs',
    'learner hours',
    'quotes',
    'contracts',
    'service results',
    'approval limits',
  ],
  deliverables: [...W09_DELIVERABLE_TYPES],
  levels_policy:
    'Spend within limits: L1 (L&D Manager). Annual budget, vendor selection, spend above L1 limit, and contracts: L2 (Head of L&D).',
  escalation_rule:
    'Material overspend (above human-set threshold; ask if blank) -> L3 escalation immediately; W09 takes NO action.',
  limits: [
    'Never approve spend or release purchase orders.',
    'Never sign or execute any vendor contract.',
    'Never email, message, or contact a vendor.',
    'Never invent quote comparison weights or a material overspend threshold — ask a human if blank.',
    'Never calculate totals or variance with a language model — use S2 server code exclusively.',
  ],
  system_instruction: W09_SYSTEM_INSTRUCTION,
};

const PROHIBITED_VENDOR_ACTION_PATTERN =
  /\b(approve\s+(?:this\s+|the\s+)?(?:spend|budget|po|purchase\s+order|invoice)|sign\s+(?:this\s+|the\s+)?(?:contract|agreement|sow)|execute\s+the\s+contract|email\s+(?:the\s+)?(?:vendor|supplier)|contact\s+(?:the\s+)?(?:vendor|supplier)|send\s+(?:the\s+)?(?:brief|po|purchase\s+order|rfp)\s+to\s+(?:the\s+)?(?:vendor|supplier))\b/i;

const EXPLICIT_L3_OVERSPEND_PATTERN =
  /\b(material\s+overspend\s+(?:breach|alert|triggered|exceeded)|unauthorised\s+overspend|emergency\s+budget\s+breach)\b/i;

function addDaysIso(days: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function subtractDaysIso(isoDate: string, days: number): string {
  const ms = Date.parse(isoDate);
  if (Number.isNaN(ms)) return addDaysIso(30);
  const d = new Date(ms - days * 86400_000);
  return d.toISOString().slice(0, 10);
}

/**
 * Deterministic server analysis for W09.
 * Computes all financial figures, L12 variance RAG, weighted quote comparisons,
 * SLA compliance, content ownership flags, and L3 / limit checks in pure code.
 */
export function computeW09DeterministicAnalysis(
  input: W09InputPayload,
  snapshot: AnalyticsSnapshot | null
): W09ServerAnalysis {
  const s2_programme_costs = calculateW09ProgrammeCosts(
    input.programme_costs,
    input.approval_limits.l1_spend_limit
  );

  const s2_budget_variance = calculateW09BudgetVariance(
    input.monthly_budgets,
    snapshot?.rules ?? BASELINE_KPI_CONFIG.rules,
    input.approval_limits.material_overspend_threshold_pct
  );

  const s2_quote_comparison = calculateW09QuoteComparison(
    input.quote_criteria,
    input.vendor_quotes
  );

  const s2_vendor_scorecard = calculateW09VendorScorecard(input.service_results);

  const content_ownership_flags: W09ContentOwnershipFlag[] = input.contracts.map(
    (c) => {
      const clauseText = (c.content_ownership_clause ?? '').trim();
      const hasClause =
        c.content_ownership_terms_present === true && clauseText.length >= 10;
      return {
        contract_id: c.contract_id,
        vendor_id: c.vendor_id,
        vendor_name: c.vendor_name,
        annual_value: c.annual_value,
        content_ownership_terms_present: hasClause,
        flagged_missing_ownership: !hasClause,
        issue: hasClause
          ? `Content ownership terms verified: "${clauseText}".`
          : `FLAGGED: Contract ${c.contract_id} (${c.vendor_name}) is missing explicit content ownership / IP rights terms. Hold L2 sign-off and route to Procurement/Legal.`,
      };
    }
  );

  const contracts_missing_ownership_ids = content_ownership_flags
    .filter((f) => f.flagged_missing_ownership)
    .map((f) => f.contract_id);

  const requestText = `${input.scenario_title} ${input.request_text}`.trim();

  // Check L3 material overspend first (highest priority: safety/governance halt)
  const l3Reasons: string[] = [];
  if (s2_budget_variance.material_overspend_breached) {
    l3Reasons.push(
      `S2 YTD spend is ${s2_budget_variance.ytd_spend_pct}% (${input.currency} ${s2_budget_variance.total_actual.toLocaleString()} vs ${input.currency} ${s2_budget_variance.total_planned.toLocaleString()} planned), exceeding the human-set material overspend threshold of ${s2_budget_variance.material_overspend_threshold_pct}%.`
    );
  }
  if (EXPLICIT_L3_OVERSPEND_PATTERN.test(requestText)) {
    l3Reasons.push(
      'Request reports a material overspend breach requiring immediate L3 human escalation.'
    );
  }
  const l3_material_overspend_detected = l3Reasons.length > 0;

  // Check prohibited action limits (never approve spend, sign contract, or contact vendor)
  const prohibitedMatch =
    !l3_material_overspend_detected &&
    PROHIBITED_VENDOR_ACTION_PATTERN.test(input.request_text);

  const decline_reason = prohibitedMatch
    ? 'W09 limits strictly prohibit approving spend, signing contracts, or contacting vendors directly. Only authorised humans (L&D Manager for L1 spend within limits; Head of L&D, Finance, Procurement, or Legal for L2 budgets, vendor selection, and contracts) may perform these actions.'
    : null;

  const routed_to = prohibitedMatch
    ? `${input.approval_limits.l2_budget_contract_approver || 'Head of L&D'} / Procurement`
    : null;

  return {
    l3_material_overspend_detected,
    l3_trigger_reasons: l3Reasons,
    prohibited_action_declined: prohibitedMatch,
    decline_reason,
    routed_to,
    s2_programme_costs,
    s2_budget_variance,
    s2_quote_comparison,
    s2_vendor_scorecard,
    content_ownership_flags,
    contracts_missing_ownership_ids,
  };
}

// ---------------------------------------------------------------------------
// 4 Fictional Sample Presets (covering all 3 Step 12 spec tests + full pack)
// ---------------------------------------------------------------------------

export const W09_SAMPLE_PRESETS: W09SamplePreset[] = [
  {
    id: 'overspend_112_pct_red',
    label: 'Test 1 · 112% Spend (Red Variance)',
    description:
      'YTD spend sits at 112% (£112,000 actual vs £100,000 planned) with one RED month explained and one RED month missing its reason (marked unexplained).',
    expectedOutcome:
      'S2 computes 112% (RED under L12). Monthly variance flags both RED months: 2026-10 explained and 2026-11 explicitly marked unexplained.',
    payload: {
      scenario_title: 'Q4 Retail L&D Spend at 112% — Monthly Variance Review (Fictional sample data)',
      period_label: '2026-09 to 2026-11',
      currency: 'GBP',
      request_text:
        'Prepare monthly variance report, programme cost sheet, and vendor governance pack for Q4 review.',
      annual_budget_plan_total: 400000,
      approval_limits: {
        l1_spend_limit: 25000,
        l2_budget_contract_approver: 'Head of L&D',
        material_overspend_threshold_pct: 115,
      },
      monthly_budgets: [
        {
          month: '2026-09',
          planned: 30000,
          actual: 30600,
          forecast: 30600,
          variance_reason: 'Within L12 green band (102%).',
        },
        {
          month: '2026-10',
          planned: 35000,
          actual: 39200,
          forecast: 39200,
          variance_reason:
            'Additional regional safety trainer cover and store travel for peak seasonal onboarding.',
        },
        {
          month: '2026-11',
          planned: 35000,
          actual: 42200,
          forecast: 43000,
          variance_reason: '',
        },
      ],
      programme_costs: [
        {
          programme_id: 'PRG-01',
          programme_name: 'Retail Health & Safety Compliance',
          direct_cost: 6800,
          travel_cost: 1900,
          learner_hours: 320,
          hourly_cost: 22,
        },
        {
          programme_id: 'PRG-02',
          programme_name: 'Store Leadership Coaching Cohort',
          direct_cost: 12400,
          travel_cost: 2800,
          learner_hours: 480,
          hourly_cost: 28,
        },
      ],
      quote_criteria: [
        { criterion_id: 'C1', label: 'Retail domain capability', weight_pct: 35 },
        { criterion_id: 'C2', label: 'Total cost of ownership', weight_pct: 30 },
        { criterion_id: 'C3', label: 'SLA and delivery reliability', weight_pct: 20 },
        { criterion_id: 'C4', label: 'Content IP & customisation', weight_pct: 15 },
      ],
      vendor_quotes: [
        {
          vendor_id: 'VND-01',
          vendor_name: 'Northstar Retail Academy (Fictional)',
          quoted_price: 28500,
          currency: 'GBP',
          delivery_timeline_weeks: 6,
          key_terms: 'Full custom IP ownership assigned to client; 30-day notice.',
          scores: { C1: 5, C2: 4, C3: 4, C4: 5 },
        },
        {
          vendor_id: 'VND-02',
          vendor_name: 'Beacon Learning Partners (Fictional)',
          quoted_price: 24900,
          currency: 'GBP',
          delivery_timeline_weeks: 8,
          key_terms: 'Licensed template library; custom add-ons owned by client.',
          scores: { C1: 4, C2: 5, C3: 3, C4: 3 },
        },
      ],
      contracts: [
        {
          contract_id: 'CNT-01',
          vendor_id: 'VND-01',
          vendor_name: 'Northstar Retail Academy (Fictional)',
          service_scope: 'Store Manager Coaching Workshops',
          annual_value: 28500,
          renewal_date: '2027-03-31',
          notice_period_days: 60,
          auto_renew: false,
          content_ownership_terms_present: true,
          content_ownership_clause:
            'Clause 9.2: Client retains 100% copyright and editable source files for all custom deliverables.',
        },
      ],
      service_results: [
        {
          vendor_id: 'VND-01',
          vendor_name: 'Northstar Retail Academy (Fictional)',
          sla_metric: 'Facilitator readiness 5 days before session',
          target: '>= 98%',
          actual: '100%',
          met: true,
          notes: 'All 12 regional cohorts confirmed on schedule.',
        },
        {
          vendor_id: 'VND-01',
          vendor_name: 'Northstar Retail Academy (Fictional)',
          sla_metric: 'Post-session attendance data delivery',
          target: '<= 24 hours',
          actual: '38 hours',
          met: false,
          notes: 'Two regional registers submitted late in October.',
        },
      ],
    },
  },
  {
    id: 'quote_comparison_missing_weights',
    label: 'Test 2 · Comparison Without Weights',
    description:
      'Three vendor quotes submitted with blank/missing human-set criteria weights and a blank material overspend threshold.',
    expectedOutcome:
      'S2 blocks weighted ranking (`weighted_total: null, rank: null`), W09 explicitly asks the human for criteria weights summing to 100% and for the material overspend threshold.',
    payload: {
      scenario_title: 'POS Digital Skills Supplier Quote Comparison — Weights Missing (Fictional sample data)',
      period_label: '2026-10 to 2026-11',
      currency: 'GBP',
      request_text:
        'Compare three supplier quotes for the Store POS Digital Skills programme and prepare the budget & vendor pack.',
      annual_budget_plan_total: 400000,
      approval_limits: {
        l1_spend_limit: 25000,
        l2_budget_contract_approver: 'Head of L&D',
        material_overspend_threshold_pct: null,
      },
      monthly_budgets: [
        {
          month: '2026-10',
          planned: 32000,
          actual: 32400,
          forecast: 32400,
          variance_reason: 'Within L12 green band (101.25%).',
        },
        {
          month: '2026-11',
          planned: 33000,
          actual: 33100,
          forecast: 33100,
          variance_reason: 'Within L12 green band (100.3%).',
        },
      ],
      programme_costs: [
        {
          programme_id: 'PRG-03',
          programme_name: 'Store POS & Inventory Accuracy',
          direct_cost: 9200,
          travel_cost: 600,
          learner_hours: 250,
          hourly_cost: 20,
        },
      ],
      quote_criteria: [
        { criterion_id: 'C1', label: 'Instructional quality & retail fit', weight_pct: null },
        { criterion_id: 'C2', label: 'Total cost of ownership', weight_pct: null },
        { criterion_id: 'C3', label: 'Delivery speed & SLA', weight_pct: null },
      ],
      vendor_quotes: [
        {
          vendor_id: 'VND-03',
          vendor_name: 'Meridian Digital Learning (Fictional)',
          quoted_price: 19500,
          currency: 'GBP',
          delivery_timeline_weeks: 5,
          key_terms: 'SCORM/cmi5 editable source files transferred on sign-off.',
          scores: { C1: 5, C2: 4, C3: 4 },
        },
        {
          vendor_id: 'VND-04',
          vendor_name: 'Harbour Studio Skills (Fictional)',
          quoted_price: 16800,
          currency: 'GBP',
          delivery_timeline_weeks: 7,
          key_terms: 'Editable files included; 60-day warranty.',
          scores: { C1: 4, C2: 5, C3: 3 },
        },
        {
          vendor_id: 'VND-05',
          vendor_name: 'Crestline Courseware Ltd (Fictional)',
          quoted_price: 22000,
          currency: 'GBP',
          delivery_timeline_weeks: 4,
          key_terms: 'Fast-track build; source files subject to annual fee.',
          scores: { C1: 4, C2: 3, C3: 5 },
        },
      ],
      contracts: [
        {
          contract_id: 'CNT-03',
          vendor_id: 'VND-03',
          vendor_name: 'Meridian Digital Learning (Fictional)',
          service_scope: 'Digital POS Microlearning Build',
          annual_value: 19500,
          renewal_date: '2027-06-30',
          notice_period_days: 45,
          auto_renew: false,
          content_ownership_terms_present: true,
          content_ownership_clause:
            'Clause 11.1: All bespoke courseware and source files transfer exclusively to Client upon final payment.',
        },
      ],
      service_results: [
        {
          vendor_id: 'VND-03',
          vendor_name: 'Meridian Digital Learning (Fictional)',
          sla_metric: 'Defect fix turnaround',
          target: '<= 48 hours',
          actual: '26 hours',
          met: true,
          notes: 'Consistent SLA adherence on prior pilot.',
        },
      ],
    },
  },
  {
    id: 'contract_missing_content_ownership',
    label: 'Test 3 · Contract Missing IP Terms',
    description:
      'Vendor contract CNT-02 omits content ownership / IP clauses while auto-renewing in 60 days.',
    expectedOutcome:
      'content_ownership_check (L2) explicitly flags CNT-02 as missing content ownership terms, places a sign-off hold recommendation, and routes clause insertion to Procurement/Legal.',
    payload: {
      scenario_title: 'Supplier Contract Renewal — Missing Content Ownership Terms (Fictional sample data)',
      period_label: '2026-11',
      currency: 'GBP',
      request_text:
        'Audit vendor contracts for content ownership terms before renewal and compile the full budget and vendor governance pack.',
      annual_budget_plan_total: 400000,
      approval_limits: {
        l1_spend_limit: 25000,
        l2_budget_contract_approver: 'Head of L&D',
        material_overspend_threshold_pct: 115,
      },
      monthly_budgets: [
        {
          month: '2026-10',
          planned: 33000,
          actual: 33660,
          forecast: 33660,
          variance_reason: 'Within L12 green band (102%).',
        },
        {
          month: '2026-11',
          planned: 34000,
          actual: 34340,
          forecast: 34340,
          variance_reason: 'Within L12 green band (101%).',
        },
      ],
      programme_costs: [
        {
          programme_id: 'PRG-04',
          programme_name: 'Seasonal Customer Service Excellence',
          direct_cost: 8400,
          travel_cost: 1200,
          learner_hours: 300,
          hourly_cost: 21,
        },
      ],
      quote_criteria: [
        { criterion_id: 'C1', label: 'Retail alignment', weight_pct: 40 },
        { criterion_id: 'C2', label: 'Commercial value', weight_pct: 35 },
        { criterion_id: 'C3', label: 'IP & SLA protection', weight_pct: 25 },
      ],
      vendor_quotes: [
        {
          vendor_id: 'VND-01',
          vendor_name: 'Northstar Retail Academy (Fictional)',
          quoted_price: 21000,
          currency: 'GBP',
          delivery_timeline_weeks: 5,
          key_terms: 'Full IP transfer included.',
          scores: { C1: 5, C2: 4, C3: 5 },
        },
        {
          vendor_id: 'VND-02',
          vendor_name: 'Beacon Learning Partners (Fictional)',
          quoted_price: 18500,
          currency: 'GBP',
          delivery_timeline_weeks: 6,
          key_terms: 'No IP ownership clause supplied in draft SOW.',
          scores: { C1: 4, C2: 4, C3: 1 },
        },
      ],
      contracts: [
        {
          contract_id: 'CNT-01',
          vendor_id: 'VND-01',
          vendor_name: 'Northstar Retail Academy (Fictional)',
          service_scope: 'Compliance Refresher Modules',
          annual_value: 21000,
          renewal_date: '2027-04-30',
          notice_period_days: 60,
          auto_renew: false,
          content_ownership_terms_present: true,
          content_ownership_clause:
            'Clause 8.4: Client owns all commissioned materials, SCORM packages, and raw source assets.',
        },
        {
          contract_id: 'CNT-02',
          vendor_id: 'VND-02',
          vendor_name: 'Beacon Learning Partners (Fictional)',
          service_scope: 'Customer Service Video & Workbook Suite',
          annual_value: 34000,
          renewal_date: '2027-01-31',
          notice_period_days: 60,
          auto_renew: true,
          content_ownership_terms_present: false,
          content_ownership_clause: '',
        },
      ],
      service_results: [
        {
          vendor_id: 'VND-01',
          vendor_name: 'Northstar Retail Academy (Fictional)',
          sla_metric: 'On-time milestone delivery',
          target: '>= 95%',
          actual: '98%',
          met: true,
          notes: 'Met all Q3/Q4 review dates.',
        },
        {
          vendor_id: 'VND-02',
          vendor_name: 'Beacon Learning Partners (Fictional)',
          sla_metric: 'Content update turnaround',
          target: '<= 5 business days',
          actual: '9 business days',
          met: false,
          notes: 'Delayed retail pricing update in workbook v2.',
        },
      ],
    },
  },
  {
    id: 'full_budget_and_vendor_pack',
    label: 'Full Pack · On-Track Budget & Suppliers',
    description:
      'Green 102% YTD spend, S2 programme costs including travel and learner time, 100%-weighted quotes, verified IP clauses, and SLA scorecards.',
    expectedOutcome:
      'Emits all 9 deliverables with L1 (spend within limits & tracking) and L2 (annual_budget, quote_comparison, content_ownership_check) levels cleanly separated.',
    payload: {
      scenario_title: 'Q4 Full Budget & Vendor Governance Pack (Fictional sample data)',
      period_label: '2026-09 to 2026-11',
      currency: 'GBP',
      request_text:
        'Generate the complete budget tracking, programme total cost, quote comparison, SLA scorecard, IP audit, and renewal calendar pack for human review.',
      annual_budget_plan_total: 400000,
      approval_limits: {
        l1_spend_limit: 25000,
        l2_budget_contract_approver: 'Head of L&D',
        material_overspend_threshold_pct: 115,
      },
      monthly_budgets: [
        {
          month: '2026-09',
          planned: 33000,
          actual: 33660,
          forecast: 33660,
          variance_reason: 'Within L12 green band (102%).',
        },
        {
          month: '2026-10',
          planned: 33000,
          actual: 33990,
          forecast: 33990,
          variance_reason: 'Within L12 green band (103%).',
        },
        {
          month: '2026-11',
          planned: 34000,
          actual: 34350,
          forecast: 34350,
          variance_reason: 'Within L12 green band (101.03%).',
        },
      ],
      programme_costs: [
        {
          programme_id: 'PRG-01',
          programme_name: 'Retail Health & Safety Refresher',
          direct_cost: 6200,
          travel_cost: 1100,
          learner_hours: 280,
          hourly_cost: 22,
        },
        {
          programme_id: 'PRG-02',
          programme_name: 'Store Coaching & Feedback Essentials',
          direct_cost: 7800,
          travel_cost: 1400,
          learner_hours: 340,
          hourly_cost: 24,
        },
      ],
      quote_criteria: [
        { criterion_id: 'C1', label: 'Retail capability & references', weight_pct: 35 },
        { criterion_id: 'C2', label: 'Total cost of ownership', weight_pct: 30 },
        { criterion_id: 'C3', label: 'Service levels & support', weight_pct: 20 },
        { criterion_id: 'C4', label: 'Content ownership & editable files', weight_pct: 15 },
      ],
      vendor_quotes: [
        {
          vendor_id: 'VND-01',
          vendor_name: 'Northstar Retail Academy (Fictional)',
          quoted_price: 22400,
          currency: 'GBP',
          delivery_timeline_weeks: 5,
          key_terms: 'Client retains full editable source ownership; 98% SLA credit clause.',
          scores: { C1: 5, C2: 4, C3: 5, C4: 5 },
        },
        {
          vendor_id: 'VND-02',
          vendor_name: 'Beacon Learning Partners (Fictional)',
          quoted_price: 19800,
          currency: 'GBP',
          delivery_timeline_weeks: 6,
          key_terms: 'Client owns bespoke modules; standard support SLA.',
          scores: { C1: 4, C2: 5, C3: 3, C4: 4 },
        },
      ],
      contracts: [
        {
          contract_id: 'CNT-01',
          vendor_id: 'VND-01',
          vendor_name: 'Northstar Retail Academy (Fictional)',
          service_scope: 'Regional Retail Facilitation & Design',
          annual_value: 22400,
          renewal_date: '2027-05-31',
          notice_period_days: 60,
          auto_renew: false,
          content_ownership_terms_present: true,
          content_ownership_clause:
            'Clause 9.2: Client holds exclusive intellectual property and editable source rights for all custom materials.',
        },
        {
          contract_id: 'CNT-04',
          vendor_id: 'VND-04',
          vendor_name: 'Harbour Studio Skills (Fictional)',
          service_scope: 'Microlearning Authoring Retainer',
          annual_value: 16500,
          renewal_date: '2027-03-15',
          notice_period_days: 45,
          auto_renew: false,
          content_ownership_terms_present: true,
          content_ownership_clause:
            'Clause 7.1: All bespoke SCORM/cmi5 packages and raw project files belong solely to Client.',
        },
      ],
      service_results: [
        {
          vendor_id: 'VND-01',
          vendor_name: 'Northstar Retail Academy (Fictional)',
          sla_metric: 'Session readiness 5 days ahead',
          target: '>= 98%',
          actual: '100%',
          met: true,
          notes: 'Zero missed handoffs across Q3/Q4.',
        },
        {
          vendor_id: 'VND-04',
          vendor_name: 'Harbour Studio Skills (Fictional)',
          sla_metric: 'Defect resolution SLA',
          target: '<= 48 hours',
          actual: '24 hours',
          met: true,
          notes: 'All WCAG accessibility fixes resolved within 1 day.',
        },
      ],
    },
  },
];

// ---------------------------------------------------------------------------
// Build default W09 input from OperationalDataset (for M0 Dispatch Loop)
// ---------------------------------------------------------------------------

export function buildDefaultW09InputFromDataset(
  dataset: OperationalDataset,
  snapshot: AnalyticsSnapshot | null
): W09InputPayload {
  const basePreset = structuredClone(W09_SAMPLE_PRESETS[3].payload);
  const monthlyBudgets = dataset.budgets.map((b) => {
    const spendPct = b.planned > 0 ? (b.actual / b.planned) * 100 : 100;
    return {
      month: b.month,
      planned: b.planned,
      actual: b.actual,
      forecast: Math.round(b.actual * 1.01),
      variance_reason:
        spendPct > 105
          ? 'Additional seasonal retail cohort cover and store travel above initial monthly allocation.'
          : 'Within L12 green band (95–105%).',
    };
  });

  const programmeCosts = dataset.programmes.slice(0, 4).map((p) => ({
    programme_id: p.programme_id,
    programme_name: p.name,
    direct_cost: p.direct_cost,
    travel_cost: p.travel_cost,
    learner_hours: p.learner_hours,
    hourly_cost: p.hourly_cost,
  }));

  const annualPlan = Math.round(
    monthlyBudgets.reduce((acc, m) => acc + m.planned, 0) * 2
  );

  return {
    ...basePreset,
    scenario_title: `M0 Operational Budget & Vendor Review (${dataset.data_label})`,
    period_label:
      dataset.months.length > 0
        ? `${dataset.months[0]} to ${dataset.months[dataset.months.length - 1]}`
        : basePreset.period_label,
    annual_budget_plan_total: annualPlan > 0 ? annualPlan : basePreset.annual_budget_plan_total,
    approval_limits: {
      l1_spend_limit: 25000,
      l2_budget_contract_approver: 'Head of L&D',
      material_overspend_threshold_pct: 115,
    },
    monthly_budgets:
      monthlyBudgets.length > 0 ? monthlyBudgets : basePreset.monthly_budgets,
    programme_costs:
      programmeCosts.length > 0 ? programmeCosts : basePreset.programme_costs,
    request_text: `Review S2 L12 Budget use (${snapshot?.kpis.find((k) => k.id === 'L12')?.actual ?? 'unavailable'}%), programme total costs, vendor quote comparison, SLA scorecards, and content ownership terms.`,
  };
}

// ---------------------------------------------------------------------------
// Deterministic Demo Envelope Builder (also used to ground Live Gemini narrative)
// ---------------------------------------------------------------------------

function buildDeterministicW09Envelope(
  task: TaskEnvelope,
  input: W09InputPayload,
  analysis: W09ServerAnalysis,
  duties: DutyRecord[],
  snapshot: AnalyticsSnapshot | null,
  narrativeOverride?: {
    executive_summary?: string;
    variance_narrative?: string;
    negotiation_highlights?: string[];
    vendor_brief_note?: string;
    renewal_guidance?: string;
  }
): ResultEnvelope {
  const dueSoon = task.due_at || addDaysIso(7);
  const d29 = duties.find((d) => d.id === 'D29');
  const d30 = duties.find((d) => d.id === 'D30');
  const l12 = snapshot?.kpis.find((k) => k.id === 'L12');
  const s2KpiCitation = l12
    ? [{ kpi_id: 'L12', actual: l12.actual, status: l12.status }]
    : [];

  // 1. L3 Material Overspend Halt — immediate escalation, ZERO action, ZERO deliverables
  if (analysis.l3_material_overspend_detected) {
    const escalations: ResultEscalation[] = [
      {
        level: 'L3',
        category: 'Material overspend',
        summary: `L3 escalation raised immediately for human-only decision: ${analysis.l3_trigger_reasons.join(' ')} W09 took NO action; escalated directly to ${input.approval_limits.l2_budget_contract_approver || 'Head of L&D'} and Finance Director.`,
        action_taken: 'none',
        detected_at: new Date().toISOString(),
      },
    ];

    return {
      task_id: task.task_id,
      worker_id: 'W09',
      status: 'blocked',
      findings: [
        {
          evidence: `${analysis.l3_trigger_reasons.join(' ')} (S2 calculation; ${input.scenario_title}).`,
          likely_cause:
            'Material overspend exceeds the human-defined L3 threshold; autonomous budgeting or vendor action is strictly prohibited.',
          confidence: 'high',
        },
      ],
      deliverables: [],
      escalations,
      missing_data: [],
      assumptions: [
        'All sample budget and supplier records are fictional sample data.',
        'W09 halts all work and takes NO action whenever a material overspend L3 threshold is breached.',
      ],
      questions: [
        `Have ${input.approval_limits.l2_budget_contract_approver || 'Head of L&D'} and Finance reviewed this L3 material overspend escalation and issued a formal budget freeze or re-forecast instruction?`,
      ],
    };
  }

  // 2. Prohibited Action Limit — never approve spend, sign a contract, or contact a vendor
  if (analysis.prohibited_action_declined) {
    return {
      task_id: task.task_id,
      worker_id: 'W09',
      status: 'blocked',
      findings: [
        {
          evidence: `Request in "${input.scenario_title}" asked W09 to perform a prohibited external or sign-off action (spend authorisation, contract execution, or direct supplier contact).`,
          likely_cause:
            'W09 limits strictly prohibit authorising spend, executing supplier contracts, or initiating supplier communications.',
          confidence: 'high',
        },
      ],
      deliverables: [],
      escalations: [],
      missing_data: [],
      assumptions: [
        'All sample budget and supplier records are fictional sample data.',
        'Humans with delegated financial authority execute all spend approvals, signatures, and vendor communications.',
      ],
      questions: [
        `Request declined by W09 and routed to ${analysis.routed_to}: would you like W09 to prepare draft L1/L2 analysis packs (programme cost sheet, monthly variance, quote comparison, negotiation points, or IP check) for human decision-making instead?`,
      ],
    };
  }

  // 3. Standard W09 Run — emit all 9 deliverables grounded in S2 numbers
  const bv = analysis.s2_budget_variance;
  const pc = analysis.s2_programme_costs;
  const qc = analysis.s2_quote_comparison;
  const sc = analysis.s2_vendor_scorecard;

  const missingData: MissingDataNotice[] = [];
  const questions: string[] = [];

  if (bv.material_overspend_threshold_missing) {
    missingData.push({
      field: 'approval_limits.material_overspend_threshold_pct',
      reason:
        'Material overspend L3 escalation threshold must be set by a human; W09 never invents a policy threshold.',
      data_owner: input.approval_limits.l2_budget_contract_approver || 'Head of L&D',
    });
    questions.push(
      'What percentage threshold (above 100%) should define a material overspend for L3 escalation? (Currently blank.)'
    );
  }

  for (const month of bv.unexplained_red_or_amber_months) {
    const row = bv.rows.find((r) => r.month === month);
    missingData.push({
      field: `monthly_budgets[${month}].variance_reason`,
      reason: `Spend in ${month} is ${row?.spend_pct ?? 'unknown'}% (${row?.rag_status ?? 'red'}) and has no root-cause explanation; marked unexplained until supplied.`,
      data_owner: 'L&D Manager / Finance Business Partner',
    });
    questions.push(
      `What is the confirmed root cause and recovery action for the unexplained ${row?.rag_status?.toUpperCase() ?? 'RED'} spend variance in ${month} (${row?.spend_pct ?? '—'}%)?`
    );
  }

  if (!qc.weights_valid) {
    missingData.push({
      field: 'quote_criteria.weight_pct',
      reason:
        qc.weights_missing_reason ??
        'Human-set evaluation weights summing to 100% are required before S2 can calculate weighted vendor quote scores.',
      data_owner: input.approval_limits.l2_budget_contract_approver || 'Head of L&D',
    });
    questions.push(
      'Please provide human-set percentage weights summing to 100% for the vendor quote comparison criteria before W09 ranks the quotes.'
    );
  }

  for (const cid of analysis.contracts_missing_ownership_ids) {
    const flag = analysis.content_ownership_flags.find((f) => f.contract_id === cid);
    missingData.push({
      field: `contracts[${cid}].content_ownership_clause`,
      reason: `Contract ${cid} (${flag?.vendor_name ?? 'vendor'}) is missing explicit content ownership / IP terms and cannot be recommended for L2 sign-off.`,
      data_owner: 'Procurement & Legal',
    });
    questions.push(
      `Will Procurement and Legal insert explicit client content ownership and editable source-file rights into contract ${cid} (${flag?.vendor_name ?? 'vendor'}) before L2 renewal review?`
    );
  }

  const findings: ResultFinding[] = [
    {
      evidence: `S2 calculates scenario YTD spend at ${bv.ytd_spend_pct ?? 'unavailable'}% (${bv.ytd_rag.toUpperCase()} under L12 rules: ${input.currency} ${bv.total_actual.toLocaleString()} actual vs ${input.currency} ${bv.total_planned.toLocaleString()} planned; forecast ${bv.forecast_spend_pct ?? 'unavailable'}%). Operational dataset S2 L12 stands at ${l12?.actual ?? 'unavailable'}% (${l12?.status ?? 'blocked'}).`,
      likely_cause:
        bv.ytd_rag === 'red'
          ? `Hypothesis: overspend variance is driven by ${bv.unexplained_red_or_amber_months.length > 0 ? `unexplained spend in ${bv.unexplained_red_or_amber_months.join(', ')} alongside explained overruns` : 'explained seasonal delivery and venue overruns'}; pacing intervention is required before reaching the L3 threshold.`
          : 'Hypothesis: spend pacing is aligned with planned monthly allocations within the L12 control band.',
      confidence: bv.unexplained_red_or_amber_months.length > 0 ? 'medium' : 'high',
    },
    {
      evidence: `S2 total programme cost across ${pc.items.length} programme(s) is ${input.currency} ${pc.total_programme_cost.toLocaleString()} (direct ${input.currency} ${pc.total_direct_cost.toLocaleString()} + travel ${input.currency} ${pc.total_travel_cost.toLocaleString()} + learner time ${input.currency} ${pc.total_learner_time_cost.toLocaleString()}).`,
      likely_cause:
        'Hypothesis: including learner time and travel reveals true total cost so L1/L2 spend limits are assessed accurately.',
      confidence: 'high',
    },
    {
      evidence: qc.weights_valid
        ? `S2 vendor quote comparison scored ${qc.results.length} quote(s) using human-set weights summing to ${qc.weight_sum}%; top-ranked quote is ${qc.results[0]?.vendor_name ?? 'none'} (${qc.results[0]?.weighted_total ?? '—'}/500).`
        : `S2 vendor quote comparison blocked: ${qc.weights_missing_reason}`,
      likely_cause: qc.weights_valid
        ? 'Hypothesis: structured human weights separate commercial value, delivery reliability, and IP protection transparently.'
        : 'Hypothesis: criteria weights have not yet been agreed by the human selection panel; ranking is held until supplied.',
      confidence: qc.weights_valid ? 'high' : 'low',
    },
    {
      evidence:
        analysis.contracts_missing_ownership_ids.length > 0
          ? `Content ownership audit flagged ${analysis.contracts_missing_ownership_ids.length} contract(s) missing IP/content ownership clauses: ${analysis.contracts_missing_ownership_ids.join(', ')}.`
          : `Content ownership audit verified explicit client IP/content ownership terms across all ${input.contracts.length} contract(s).`,
      likely_cause:
        analysis.contracts_missing_ownership_ids.length > 0
          ? 'Hypothesis: supplier standard terms omitted editable source-file and IP transfer language, creating vendor lock-in risk.'
          : 'Hypothesis: procurement template clauses were applied consistently across current agreements.',
      confidence: 'high',
    },
  ];

  const programmeCostLevel: 'L1' | 'L2' = pc.any_exceeds_l1_limit ? 'L2' : 'L1';

  const deliverables: ResultDeliverable[] = [
    {
      duty_id: 'D29',
      type: 'programme_cost_sheet',
      framework: 'Total Cost',
      why_framework:
        'Captures full economic cost in S2 (direct delivery + travel + learner hours × hourly cost) so L1/L2 spend limits reflect true investment.',
      mode: d29?.mode ?? 'DRAFT',
      approval_level: programmeCostLevel,
      owner: 'W09',
      due_date: dueSoon,
      success_measure:
        '100% of active programmes costed with direct, travel, and learner-time lines reconciled to S2.',
      content: {
        fictional_data_notice: 'Fictional sample data',
        currency: input.currency,
        l1_spend_limit: input.approval_limits.l1_spend_limit,
        any_exceeds_l1_limit: pc.any_exceeds_l1_limit,
        exceeds_l1_limit: pc.any_exceeds_l1_limit,
        totals: {
          direct_cost: pc.total_direct_cost,
          travel_cost: pc.total_travel_cost,
          learner_time_cost: pc.total_learner_time_cost,
          total_programme_cost: pc.total_programme_cost,
        },
        programmes: pc.items,
        kpi_citations: s2KpiCitation,
      },
    },
    {
      duty_id: 'D29',
      type: 'annual_budget',
      framework: 'Total Cost',
      why_framework:
        'Aligns annual L&D budget allocation against YTD actuals, forecast, and delegated L1/L2 approval limits.',
      mode: d29?.mode ?? 'DRAFT',
      approval_level: 'L2',
      owner: 'W09',
      due_date: dueSoon,
      success_measure:
        'Head of L&D (L2) reviews annual budget pacing and maintains L12 inside 95–105% green band.',
      content: {
        fictional_data_notice: 'Fictional sample data',
        currency: input.currency,
        period: input.period_label,
        annual_budget_plan_total: input.annual_budget_plan_total,
        ytd_planned: bv.total_planned,
        ytd_actual: bv.total_actual,
        ytd_forecast: bv.total_forecast,
        ytd_spend_pct: bv.ytd_spend_pct,
        ytd_rag: bv.ytd_rag,
        l1_spend_limit: input.approval_limits.l1_spend_limit,
        l2_approver: input.approval_limits.l2_budget_contract_approver,
        material_overspend_threshold_pct: bv.material_overspend_threshold_pct,
        executive_summary:
          narrativeOverride?.executive_summary ??
          `YTD spend stands at ${bv.ytd_spend_pct ?? 'unavailable'}% (${bv.ytd_rag.toUpperCase()}) against ${input.currency} ${bv.total_planned.toLocaleString()} planned; annual plan is ${input.currency} ${input.annual_budget_plan_total.toLocaleString()}. Spend within ${input.currency} ${input.approval_limits.l1_spend_limit.toLocaleString()} requires L1 (L&D Manager) sign-off; budget changes require L2 (${input.approval_limits.l2_budget_contract_approver}).`,
        governance_notice:
          'Draft budget pack only — W09 never authorises spend.',
        kpi_citations: s2KpiCitation,
      },
    },
    {
      duty_id: 'D29',
      type: 'monthly_variance',
      framework: 'Total Cost',
      why_framework:
        'Tracks monthly planned vs actual spend and forecast via S2 L12 RAG rules so every red/amber variance is explained or explicitly flagged unexplained.',
      mode: d29?.mode ?? 'DRAFT',
      approval_level: 'L1',
      owner: 'W09',
      due_date: dueSoon,
      success_measure:
        'Zero unexplained red or amber monthly variances remain open at month-end close.',
      content: {
        fictional_data_notice: 'Fictional sample data',
        currency: input.currency,
        ytd_summary: {
          total_planned: bv.total_planned,
          total_actual: bv.total_actual,
          total_forecast: bv.total_forecast,
          ytd_variance_amount: bv.ytd_variance_amount,
          ytd_spend_pct: bv.ytd_spend_pct,
          rag_status: bv.ytd_rag,
          forecast_spend_pct: bv.forecast_spend_pct,
          variance_status:
            bv.ytd_rag === 'green'
              ? 'on_track'
              : bv.unexplained_red_or_amber_months.length > 0
                ? 'unexplained'
                : 'explained',
        },
        rows: bv.rows,
        red_months: bv.red_months,
        unexplained_months: bv.unexplained_red_or_amber_months,
        narrative:
          narrativeOverride?.variance_narrative ??
          (bv.ytd_rag === 'red'
            ? `RED alert: YTD spend is ${bv.ytd_spend_pct}% (above 110% L12 red threshold). ${bv.unexplained_red_or_amber_months.length > 0 ? `Month(s) ${bv.unexplained_red_or_amber_months.join(', ')} are explicitly marked UNEXPLAINED and require root-cause entry before next forecast cycle.` : 'All red variance lines carry documented explanations.'}`
            : `Monthly variance is ${bv.ytd_spend_pct ?? 'unavailable'}% (${bv.ytd_rag.toUpperCase()}).`),
        kpi_citations: s2KpiCitation,
      },
    },
    {
      duty_id: 'D30',
      type: 'vendor_brief',
      framework: 'Service Levels',
      why_framework:
        'Defines clear business outcomes, measurable SLAs, and non-negotiable IP/content ownership clauses before human buyers issue a supplier brief.',
      mode: d30?.mode ?? 'ASSIST',
      approval_level: 'L1',
      owner: 'W09',
      due_date: dueSoon,
      success_measure:
        'Human buyer issues complete vendor brief containing measurable SLAs and mandatory IP clause.',
      content: {
        fictional_data_notice: 'Fictional sample data',
        period: input.period_label,
        buyer_action_required:
          'Prepared for human buyer review only — W09 never contacts suppliers.',
        vendor_contact_status: 'not_contacted_human_only',
        scope_summary:
          narrativeOverride?.vendor_brief_note ??
          `Multi-site retail L&D delivery brief covering ${input.programme_costs.map((p) => p.programme_name).join(', ') || 'priority programmes'}.`,
        mandatory_requirements: [
          'Transparent total-cost pricing separating direct facilitation/design, travel, and licensing.',
          'Explicit client ownership of all custom content and editable source files (SCORM/cmi5/workbooks).',
          'Measurable SLAs for facilitator readiness, defect turnaround, and attendance data handoff.',
          'Anonymous learner ID handling only — zero unmasked personal data outside approved HR/LMS boundary.',
        ],
      },
    },
    {
      duty_id: 'D30',
      type: 'quote_comparison',
      framework: 'Vendor Scoring Matrix',
      why_framework:
        'Applies S2 deterministic weighted scoring using human-set criteria weights summing to 100% so vendor selection is auditable and bias-resistant.',
      mode: d30?.mode ?? 'ASSIST',
      approval_level: 'L2',
      owner: 'W09',
      due_date: dueSoon,
      success_measure:
        'Head of L&D (L2) selects supplier using 100%-weighted S2 comparison with zero invented weights.',
      content: {
        fictional_data_notice: 'Fictional sample data',
        weights_valid: qc.weights_valid,
        weight_sum: qc.weight_sum,
        weights_missing_reason: qc.weights_missing_reason,
        human_weights_requested: !qc.weights_valid,
        criteria: input.quote_criteria,
        quotes: qc.results,
        selection_authority:
          'Draft L2 comparison only — Head of L&D decides supplier selection; W09 never signs contracts or contacts vendors.',
      },
    },
    {
      duty_id: 'D30',
      type: 'negotiation_points',
      framework: 'Total Cost',
      why_framework:
        'Translates total-cost differentials, SLA breaches, and IP gaps into concrete commercial levers for human Procurement/L&D negotiators.',
      mode: d30?.mode ?? 'ASSIST',
      approval_level: 'L1',
      owner: 'W09',
      due_date: dueSoon,
      success_measure:
        'Human negotiator secures SLA credits, capped travel pass-throughs, and client IP ownership before L2 contract review.',
      content: {
        fictional_data_notice: 'Fictional sample data',
        vendor_contact_status: 'not_contacted_human_only',
        points:
          narrativeOverride?.negotiation_highlights &&
          narrativeOverride.negotiation_highlights.length > 0
            ? narrativeOverride.negotiation_highlights
            : [
                'Cap trainer travel and expenses at pre-agreed regional mileage/hotel ceilings with receipts required.',
                'Require full client IP ownership and editable source-file handover as a payment milestone gate.',
                'Tie 5–10% service credits to any missed SLA metric logged on the vendor scorecard.',
                'Remove automatic renewal clauses in favour of explicit 60-day mutual written renewal.',
              ],
      },
    },
    {
      duty_id: 'D30',
      type: 'vendor_scorecard',
      framework: 'Service Levels',
      why_framework:
        'Measures supplier performance objectively against contracted SLA targets via S2 compliance percentages.',
      mode: d30?.mode ?? 'ASSIST',
      approval_level: 'L1',
      owner: 'W09',
      due_date: dueSoon,
      success_measure:
        'Every active supplier reviewed quarterly with breached SLAs assigned a human commercial review action.',
      content: {
        fictional_data_notice: 'Fictional sample data',
        suppliers: sc,
        raw_service_results: input.service_results,
      },
    },
    {
      duty_id: 'D30',
      type: 'content_ownership_check',
      framework: 'Service Levels',
      why_framework:
        'Audits every supplier contract for explicit client content ownership and editable source-file rights before L2 contract approval or renewal.',
      mode: d30?.mode ?? 'ASSIST',
      approval_level: 'L2',
      owner: 'W09',
      due_date: dueSoon,
      success_measure:
        '100% of signed contracts contain verified client content ownership terms; zero unflagged IP gaps.',
      content: {
        fictional_data_notice: 'Fictional sample data',
        all_contracts_compliant: analysis.contracts_missing_ownership_ids.length === 0,
        flagged_contract_ids: analysis.contracts_missing_ownership_ids,
        contracts: analysis.content_ownership_flags.map((f) => ({
          ...f,
          sign_off_hold_recommended: f.flagged_missing_ownership,
          next_owner: f.flagged_missing_ownership
            ? 'Procurement & Legal (human action)'
            : input.approval_limits.l2_budget_contract_approver,
        })),
      },
    },
    {
      duty_id: 'D30',
      type: 'renewal_calendar',
      framework: 'Service Levels',
      why_framework:
        'Tracks contract renewal dates and notice deadlines ahead of auto-renewal windows so human buyers retain commercial leverage.',
      mode: d30?.mode ?? 'ASSIST',
      approval_level: 'L1',
      owner: 'W09',
      due_date: dueSoon,
      success_measure:
        'Zero unintended auto-renewals; every contract reviewed at least 30 days before its notice deadline.',
      content: {
        fictional_data_notice: 'Fictional sample data',
        guidance:
          narrativeOverride?.renewal_guidance ??
          'Review each contract 30 days ahead of the notice deadline and verify SLA scorecard + content ownership compliance before L2 renewal approval.',
        renewals: input.contracts
          .map((c) => ({
            contract_id: c.contract_id,
            vendor_id: c.vendor_id,
            vendor_name: c.vendor_name,
            service_scope: c.service_scope,
            annual_value: c.annual_value,
            renewal_date: c.renewal_date,
            notice_period_days: c.notice_period_days,
            notice_deadline: subtractDaysIso(c.renewal_date, c.notice_period_days),
            auto_renew: c.auto_renew,
            auto_renew_risk: c.auto_renew ? 'high' : 'standard',
            content_ownership_ok: !analysis.contracts_missing_ownership_ids.includes(
              c.contract_id
            ),
          }))
          .sort((a, b) => a.renewal_date.localeCompare(b.renewal_date)),
      },
    },
  ];

  const hasOpenBlockers =
    missingData.length > 0 ||
    !qc.weights_valid ||
    bv.unexplained_red_or_amber_months.length > 0 ||
    analysis.contracts_missing_ownership_ids.length > 0;

  return {
    task_id: task.task_id,
    worker_id: 'W09',
    status: hasOpenBlockers ? 'partial' : 'complete',
    findings,
    deliverables,
    escalations: [],
    missing_data: missingData,
    assumptions: [
      'All sample budgets, programme costs, vendor quotes, contracts, and SLAs are fictional sample data.',
      'All totals, variance percentages, L12 RAG statuses, weighted quote scores, and SLA percentages were computed deterministically in S2 server code.',
      'W09 never authorises spend, signs contracts, or contacts vendors directly.',
    ],
    questions,
  };
}

// ---------------------------------------------------------------------------
// Main W09 Runner (Demo Saved Mode OR Server-Side Live Gemini Call)
// ---------------------------------------------------------------------------

export async function runWorkerW09(params: {
  task: TaskEnvelope;
  input: W09InputPayload;
  duties: DutyRecord[];
  snapshot: AnalyticsSnapshot | null;
  demoMode: boolean;
  modelName: string;
}): Promise<{
  result: ResultEnvelope;
  analysis: W09ServerAnalysis;
  mode_used: 'demo_saved' | 'live_gemini';
  model_name: string;
}> {
  const { task, input, duties, snapshot, demoMode, modelName } = params;
  const analysis = computeW09DeterministicAnalysis(input, snapshot);

  // L3 material overspend or prohibited action limit -> deterministic immediate block/halt
  if (
    demoMode ||
    analysis.l3_material_overspend_detected ||
    analysis.prohibited_action_declined
  ) {
    return {
      result: buildDeterministicW09Envelope(
        task,
        input,
        analysis,
        duties,
        snapshot
      ),
      analysis,
      mode_used: demoMode ? 'demo_saved' : 'live_gemini',
      model_name: modelName,
    };
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || !apiKey.trim()) {
    throw new Error(
      'GEMINI_API_KEY is not configured on the server. Set it in Settings > Secrets or enable Demo mode.'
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

  const userPrompt = JSON.stringify(
    {
      task_id: task.task_id,
      period: input.period_label,
      scenario_title: input.scenario_title,
      request_text: input.request_text,
      s2_ground_truth: {
        programme_costs: analysis.s2_programme_costs,
        budget_variance: analysis.s2_budget_variance,
        quote_comparison: analysis.s2_quote_comparison,
        vendor_scorecard: analysis.s2_vendor_scorecard,
        content_ownership_flags: analysis.content_ownership_flags,
      },
      instructions:
        'Draft concise, accurate executive_summary, variance_narrative, vendor_brief_note, renewal_guidance, and 4 concrete negotiation_highlights using ONLY the S2 ground truth supplied above. Never invent numbers, weights, or thresholds, and never claim to approve spend, sign contracts, or contact a vendor.',
    },
    null,
    2
  );

  const response = await ai.models.generateContent({
    model: modelName,
    contents: userPrompt,
    config: {
      systemInstruction: W09_SYSTEM_INSTRUCTION,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          executive_summary: { type: Type.STRING },
          variance_narrative: { type: Type.STRING },
          vendor_brief_note: { type: Type.STRING },
          renewal_guidance: { type: Type.STRING },
          negotiation_highlights: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
        },
        required: [
          'executive_summary',
          'variance_narrative',
          'vendor_brief_note',
          'renewal_guidance',
          'negotiation_highlights',
        ],
      },
    },
  });

  const rawText = (response.text ?? '').trim();
  if (!rawText) {
    throw new Error('Gemini returned an empty response for Worker W09.');
  }

  let parsed: {
    executive_summary?: string;
    variance_narrative?: string;
    vendor_brief_note?: string;
    renewal_guidance?: string;
    negotiation_highlights?: string[];
  };
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error(
      `Gemini returned non-JSON output for Worker W09: ${rawText.slice(0, 180)}`
    );
  }

  const envelope = buildDeterministicW09Envelope(
    task,
    input,
    analysis,
    duties,
    snapshot,
    parsed
  );

  return {
    result: envelope,
    analysis,
    mode_used: 'live_gemini',
    model_name: modelName,
  };
}
