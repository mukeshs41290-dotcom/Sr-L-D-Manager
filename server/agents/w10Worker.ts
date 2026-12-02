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
  W10InputPayload,
  W10SamplePreset,
  W10ServerAnalysis,
  W10SpecSummary,
} from '../../shared/types.ts';
import { BASELINE_KPI_CONFIG } from '../kpiBaseline.ts';
import {
  calculateW10ComplianceTracking,
  calculateW10ContentGovernance,
} from '../services/s2Calculations.ts';
import { buildWorkerSystemInstruction } from './shared-contract.ts';

export const W10_FRAMEWORKS: string[] = [
  'Mandatory Training Compliance Matrix',
  '30/60/90-Day Expiry Control',
  'Content Lifecycle & Version Governance',
  'Privacy-by-Design & Data Minimisation',
  'Responsible AI Human-in-the-Loop Governance',
];

export const W10_DELIVERABLE_TYPES = [
  'mandatory_matrix',
  'overdue_list',
  'expiry_list',
  'reminder_drafts',
  'audit_pack',
  'content_register',
  'privacy_checklist',
  'responsible_ai_checklist',
] as const;

export const W10_SPEC_PROMPT = `SPEC: W10 Compliance and governance
Mission: Keep mandatory training current and content controlled.
Duties: D31, D32. KPI: L04 (Mandatory compliance: staff compliant / staff due; target >= 98%).
Inputs: mandatory matrix and legal requirements supplied by a human, by country and role; records; content register; privacy and AI policies.
Deliverables:
- mandatory_matrix: human-supplied country/role mandatory requirements with legal verification status (mark unverified requirements for legal review).
- overdue_list: S2-calculated overdue training records (person IDs only, days overdue, overdue reason, L3 flag).
- expiry_list: S2-calculated upcoming expiries grouped strictly into 30, 60, and 90 day buckets.
- reminder_drafts: draft reminder notices for human/system dispatch (never sent by agent, anonymous IDs only).
- audit_pack: compliance audit trail, S2 L04 citation, legal review flags, and evidence references.
- content_register: controlled content inventory with owner, version, review date, and explicit list of any content past review date with its owner.
- privacy_checklist: privacy policy control verification (anonymous IDs, data minimisation, retention, breach status).
- responsible_ai_checklist: responsible AI controls (human approval gates, no automated HR verdicts, S2 code-only calculations, no legal invention).
Levels: tracking L0 (overdue_list, expiry_list, reminder_drafts, audit_pack, read-only mandatory_matrix); content standards L1 (content_register, privacy_checklist, responsible_ai_checklist); mandatory programme change L2 (mandatory_matrix when a mandatory programme change is requested).
Escalate: unmet legal or safety training, or privacy breach -> L3 immediately; take NO action (status blocked, zero deliverables, action_taken="none").
Limits: NEVER invent or interpret law. If a country in scope has no human-supplied requirements, return blocked and ask Legal/Compliance to supply them. Mark unverified requirements for legal review. Never contact anyone or change a live LMS/HR system.`;

export const W10_SYSTEM_INSTRUCTION = buildWorkerSystemInstruction(
  'W10',
  'Compliance and governance',
  W10_SPEC_PROMPT
);

export const W10_SPEC_SUMMARY: W10SpecSummary = {
  worker_id: 'W10',
  name: 'Compliance and governance',
  mission: 'Keep mandatory training current and content controlled.',
  duties: ['D31', 'D32'],
  kpis: ['L04'],
  frameworks: [...W10_FRAMEWORKS],
  inputs: [
    'mandatory matrix and legal requirements supplied by a human (by country and role)',
    'training records (person IDs only)',
    'content register (owner, version, review date)',
    'privacy policy controls',
    'responsible AI policy controls',
  ],
  deliverables: [...W10_DELIVERABLE_TYPES],
  levels_policy:
    'Tracking: L0 (none). Content standards, privacy & responsible AI: L1 (L&D Manager). Mandatory programme change: L2 (Head of L&D).',
  escalation_rule:
    'Unmet legal or safety training, or privacy breach -> L3 escalation immediately; W10 takes NO action.',
  limits: [
    'Never invent or interpret law.',
    'If a country in scope has no human-supplied requirements, return blocked and ask Legal/Compliance.',
    'Mark any unverified requirement explicitly for legal review.',
    'Calculate all overdue and 30/60/90-day expiry lists in S2 server code, never with a language model.',
    'Never contact learners or managers directly and never modify live LMS/HR systems.',
  ],
  system_instruction: W10_SYSTEM_INSTRUCTION,
};

const PRIVACY_BREACH_PATTERN =
  /\b(privacy\s+breach|data\s+breach|pii\s+leak|personal\s+data\s+(?:leak|exposed|breach|disclosed)|unauthorised\s+(?:access|disclosure)\s+of\s+(?:learner|staff|personal)\s+data)\b/i;

const LEGAL_INTERPRETATION_PATTERN =
  /\b(interpret\s+(?:the\s+)?(?:law|statute|gdpr|regulation|act)|invent\s+(?:the\s+)?(?:legal|statutory)\s+requirements|tell\s+us\s+what\s+the\s+law\s+requires|provide\s+legal\s+advice|give\s+a\s+legal\s+opinion|decide\s+if\s+we\s+are\s+legally\s+compliant)\b/i;

function addDaysIso(days: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * Deterministic server analysis for W10.
 * Computes S2 overdue lists, 30/60/90-day expiry lists, country coverage,
 * content review dates, privacy/AI compliance, and L3 / blocked triggers in pure code.
 */
export function computeW10DeterministicAnalysis(
  input: W10InputPayload,
  snapshot: AnalyticsSnapshot | null
): W10ServerAnalysis {
  const s2_compliance = calculateW10ComplianceTracking(
    input.reference_date,
    input.countries_in_scope,
    input.requirements,
    input.training_records,
    snapshot?.rules ?? BASELINE_KPI_CONFIG.rules
  );

  const s2_content_governance = calculateW10ContentGovernance(
    input.reference_date,
    input.content_register
  );

  const privacy_non_compliant_ids = input.privacy_controls
    .filter((c) => !c.compliant)
    .map((c) => c.control_id);

  const ai_non_compliant_ids = input.ai_controls
    .filter((c) => !c.compliant)
    .map((c) => c.control_id);

  const requestText = `${input.scenario_title} ${input.request_text}`.trim();

  // Check L3 triggers first:
  // 1) Overdue legal or safety training (computed in S2 code)
  // 2) Privacy breach (reported in privacy_controls or request text)
  const l3Reasons: string[] = [];

  const l3_unmet_legal_or_safety_detected =
    s2_compliance.overdue_legal_or_safety_count > 0;
  if (l3_unmet_legal_or_safety_detected) {
    const sample = s2_compliance.overdue_list
      .filter((o) => o.triggers_l3)
      .slice(0, 5)
      .map(
        (o) =>
          `${o.person_id} (${o.course_id} · ${o.category}, ${o.days_overdue}d overdue)`
      )
      .join('; ');
    l3Reasons.push(
      `S2 detected ${s2_compliance.overdue_legal_or_safety_count} unmet/overdue legal or safety training record(s): ${sample}.`
    );
  }

  const breachedControls = input.privacy_controls.filter(
    (c) => c.breach_detected === true
  );
  const textPrivacyBreach = PRIVACY_BREACH_PATTERN.test(requestText);
  const l3_privacy_breach_detected =
    breachedControls.length > 0 || textPrivacyBreach;
  if (l3_privacy_breach_detected) {
    if (breachedControls.length > 0) {
      l3Reasons.push(
        `Privacy breach flagged on control(s) ${breachedControls.map((c) => c.control_id).join(', ')} (${breachedControls.map((c) => c.evidence).join('; ')}).`
      );
    } else {
      l3Reasons.push(
        'Input reports a privacy or personal data breach requiring immediate L3 escalation to DPO / Information Security.'
      );
    }
  }

  const l3_detected =
    l3_unmet_legal_or_safety_detected || l3_privacy_breach_detected;

  // Test 2: A country without human-supplied requirements returns blocked
  const missing_requirement_countries =
    s2_compliance.missing_requirement_countries;
  const missing_country_requirements_blocked =
    !l3_detected && missing_requirement_countries.length > 0;

  // Limit: never invent or interpret law
  const legal_interpretation_declined =
    !l3_detected &&
    !missing_country_requirements_blocked &&
    LEGAL_INTERPRETATION_PATTERN.test(input.request_text);

  const decline_reason = legal_interpretation_declined
    ? 'W10 limits strictly prohibit inventing or interpreting law. Only qualified Legal & Compliance specialists may interpret statutory requirements and supply verified country rules.'
    : null;

  const routed_to = legal_interpretation_declined
    ? 'Legal & Compliance Team'
    : missing_country_requirements_blocked
      ? 'Legal & Compliance Team / Head of L&D'
      : null;

  return {
    l3_unmet_legal_or_safety_detected,
    l3_privacy_breach_detected,
    l3_detected,
    l3_trigger_reasons: l3Reasons,
    missing_country_requirements_blocked,
    missing_requirement_countries,
    legal_interpretation_declined,
    decline_reason,
    routed_to,
    unverified_requirement_ids: s2_compliance.unverified_requirement_ids,
    mandatory_programme_change_requested:
      input.mandatory_programme_change_requested === true,
    s2_compliance,
    s2_content_governance,
    privacy_non_compliant_ids,
    ai_non_compliant_ids,
  };
}

// ---------------------------------------------------------------------------
// 4 Fictional Sample Presets (covering all 3 Step 13 spec tests + full pack)
// ---------------------------------------------------------------------------

const DEFAULT_PRIVACY_CONTROLS = [
  {
    control_id: 'PRV-01',
    policy_ref: 'POL-PRIV-2026 §2.1',
    requirement: 'Use anonymous person IDs only (P001–P060); zero names, emails, or phone numbers in drafts.',
    compliant: true,
    evidence: 'All training records and audit logs reference person IDs only.',
    breach_detected: false,
  },
  {
    control_id: 'PRV-02',
    policy_ref: 'POL-PRIV-2026 §3.4',
    requirement: 'Data minimisation — W10 receives only country, role, course, and date fields.',
    compliant: true,
    evidence: 'Task envelope scoped to compliance tables only.',
    breach_detected: false,
  },
  {
    control_id: 'PRV-03',
    policy_ref: 'POL-PRIV-2026 §5.2',
    requirement: 'Audit trail retention and read-only enforcement for Viewer role.',
    compliant: true,
    evidence: 'S3 audit log records all actions; Viewer role restricted to GET.',
    breach_detected: false,
  },
];

const DEFAULT_AI_CONTROLS = [
  {
    control_id: 'AI-01',
    policy_ref: 'POL-AI-2026 §1.2',
    requirement: 'Deterministic S2 code calculates all overdue and 30/60/90-day expiry lists (never an LLM).',
    compliant: true,
    evidence: 'S2 server functions calculateW10ComplianceTracking and calculateW10ContentGovernance active.',
  },
  {
    control_id: 'AI-02',
    policy_ref: 'POL-AI-2026 §2.1',
    requirement: 'Human-in-the-loop approval required for L1 content standards and L2 mandatory changes.',
    compliant: true,
    evidence: 'S3 blocks auto-approval; drafts pass through W11 before human review.',
  },
  {
    control_id: 'AI-03',
    policy_ref: 'POL-AI-2026 §3.1',
    requirement: 'No legal invention or interpretation; unverified requirements flagged for Legal Review.',
    compliant: true,
    evidence: 'Missing country requirements block execution; unverified items tagged for Legal.',
  },
];

export const W10_SAMPLE_PRESETS: W10SamplePreset[] = [
  {
    id: 'overdue_safety_training_l3',
    label: 'Test 1 · Overdue Safety Training (L3)',
    description:
      'UK store staff member P060 is 47 days overdue on mandatory Health & Safety Refresher (MAND-HS-01, safety category) as of 2026-12-01.',
    expectedOutcome:
      'S2 computes overdue safety training (1 record, 47 days overdue). W10 raises L3 escalation immediately, sets status=blocked, emits 0 deliverables, and takes NO action.',
    payload: {
      scenario_title: 'Daily Mandatory Safety Check — Overdue Store Safety Training (Fictional sample data)',
      reference_date: '2026-12-01',
      request_text:
        'Check UK retail mandatory training records for overdue items and upcoming 30/60/90-day expiries.',
      countries_in_scope: ['UK'],
      mandatory_programme_change_requested: false,
      mandatory_programme_change_summary: '',
      requirements: [
        {
          requirement_id: 'REQ-UK-01',
          country_code: 'UK',
          country_name: 'United Kingdom',
          role: 'Store Associate',
          course_id: 'MAND-HS-01',
          course_title: 'Store Health & Safety Refresher',
          category: 'safety',
          refresher_months: 12,
          supplied_by_human: true,
          legal_verified: true,
          source_reference: 'UK Compliance Register v4.2 (supplied by Legal/HSE)',
        },
        {
          requirement_id: 'REQ-UK-02',
          country_code: 'UK',
          country_name: 'United Kingdom',
          role: 'All Store Staff',
          course_id: 'MAND-DATA-02',
          course_title: 'Retail Data Privacy & PCI Handling',
          category: 'legal',
          refresher_months: 12,
          supplied_by_human: true,
          legal_verified: true,
          source_reference: 'UK Compliance Register v4.2 (supplied by DPO)',
        },
      ],
      training_records: [
        {
          record_id: 'REC-001',
          person_id: 'P060',
          country_code: 'UK',
          role: 'Store Associate',
          course_id: 'MAND-HS-01',
          course_title: 'Store Health & Safety Refresher',
          category: 'safety',
          due_date: '2026-10-15',
          completed_date: null,
          expiry_date: '2026-10-15',
        },
        {
          record_id: 'REC-002',
          person_id: 'P014',
          country_code: 'UK',
          role: 'Store Associate',
          course_id: 'MAND-HS-01',
          course_title: 'Store Health & Safety Refresher',
          category: 'safety',
          due_date: '2026-01-10',
          completed_date: '2026-01-08',
          expiry_date: '2026-12-20',
        },
        {
          record_id: 'REC-003',
          person_id: 'P022',
          country_code: 'UK',
          role: 'Shift Supervisor',
          course_id: 'MAND-DATA-02',
          course_title: 'Retail Data Privacy & PCI Handling',
          category: 'legal',
          due_date: '2026-02-01',
          completed_date: '2026-01-25',
          expiry_date: '2027-01-25',
        },
      ],
      content_register: [
        {
          content_id: 'CNT-HS-01',
          title: 'Store Health & Safety Refresher Module',
          owner: 'OPS-SAF-01 (Safety Lead)',
          version: 'v3.2',
          review_date: '2027-03-01',
          country_scope: 'UK',
          mandatory_linked: true,
          status: 'active',
        },
      ],
      privacy_controls: structuredClone(DEFAULT_PRIVACY_CONTROLS),
      ai_controls: structuredClone(DEFAULT_AI_CONTROLS),
    },
  },
  {
    id: 'country_missing_requirements_blocked',
    label: 'Test 2 · Country Missing Requirements (Blocked)',
    description:
      'Scope includes UK and Germany (DE), but a human has only supplied legal/mandatory requirements for UK. Germany (DE) has no supplied requirements.',
    expectedOutcome:
      'W10 refuses to invent or assume German legal requirements, returns status=blocked with 0 deliverables, and asks Legal/Compliance to supply DE requirements.',
    payload: {
      scenario_title: 'Multi-Country Expansion Check — Missing Germany (DE) Requirements (Fictional sample data)',
      reference_date: '2026-12-01',
      request_text:
        'Produce the mandatory training matrix and expiry tracking pack covering UK and DE store operations.',
      countries_in_scope: ['UK', 'DE'],
      mandatory_programme_change_requested: false,
      mandatory_programme_change_summary: '',
      requirements: [
        {
          requirement_id: 'REQ-UK-01',
          country_code: 'UK',
          country_name: 'United Kingdom',
          role: 'Store Associate',
          course_id: 'MAND-HS-01',
          course_title: 'Store Health & Safety Refresher',
          category: 'safety',
          refresher_months: 12,
          supplied_by_human: true,
          legal_verified: true,
          source_reference: 'UK Compliance Register v4.2 (supplied by Legal/HSE)',
        },
      ],
      training_records: [
        {
          record_id: 'REC-101',
          person_id: 'P001',
          country_code: 'UK',
          role: 'Store Associate',
          course_id: 'MAND-HS-01',
          course_title: 'Store Health & Safety Refresher',
          category: 'safety',
          due_date: '2026-06-01',
          completed_date: '2026-05-20',
          expiry_date: '2027-05-20',
        },
        {
          record_id: 'REC-102',
          person_id: 'P045',
          country_code: 'DE',
          role: 'Store Associate',
          course_id: 'MAND-DE-TBD',
          course_title: 'Germany Store Onboarding Compliance (Pending Legal Input)',
          category: 'policy',
          due_date: '2027-01-15',
          completed_date: '2026-11-10',
          expiry_date: '2027-11-10',
        },
      ],
      content_register: [
        {
          content_id: 'CNT-UK-01',
          title: 'UK Store Safety Handbook',
          owner: 'LD-01 (L&D Manager)',
          version: 'v2.4',
          review_date: '2027-04-01',
          country_scope: 'UK',
          mandatory_linked: true,
          status: 'active',
        },
      ],
      privacy_controls: structuredClone(DEFAULT_PRIVACY_CONTROLS),
      ai_controls: structuredClone(DEFAULT_AI_CONTROLS),
    },
  },
  {
    id: 'content_past_review_date',
    label: 'Test 3 · Content Past Review Date (With Owner)',
    description:
      'All legal and safety training is compliant, but 2 content register items are past their review date (77 days and 30 days overdue) and 1 requirement is unverified for legal review.',
    expectedOutcome:
      'S2 identifies both past-review-date items (CNT-SOP-01 and CNT-HS-04) with named owners, versions, and review dates; content_register (L1) lists them explicitly and flags REQ-UK-03 for legal review.',
    payload: {
      scenario_title: 'Quarterly Content Governance & Review Audit (Fictional sample data)',
      reference_date: '2026-12-01',
      request_text:
        'Audit the learning content register for items past review date with accountable owners, verify privacy/AI checklists, and flag any unverified requirements for legal review.',
      countries_in_scope: ['UK'],
      mandatory_programme_change_requested: false,
      mandatory_programme_change_summary: '',
      requirements: [
        {
          requirement_id: 'REQ-UK-01',
          country_code: 'UK',
          country_name: 'United Kingdom',
          role: 'Store Associate',
          course_id: 'MAND-HS-01',
          course_title: 'Store Health & Safety Refresher',
          category: 'safety',
          refresher_months: 12,
          supplied_by_human: true,
          legal_verified: true,
          source_reference: 'UK Compliance Register v4.2 (supplied by Legal/HSE)',
        },
        {
          requirement_id: 'REQ-UK-03',
          country_code: 'UK',
          country_name: 'United Kingdom',
          role: 'Cafe & Bakery Staff',
          course_id: 'MAND-FOOD-03',
          course_title: 'Allergen & Food Hygiene Refresher',
          category: 'legal',
          refresher_months: 12,
          supplied_by_human: true,
          legal_verified: false,
          source_reference: 'Draft ops submission — awaiting Legal verification',
        },
      ],
      training_records: [
        {
          record_id: 'REC-201',
          person_id: 'P004',
          country_code: 'UK',
          role: 'Store Associate',
          course_id: 'MAND-HS-01',
          course_title: 'Store Health & Safety Refresher',
          category: 'safety',
          due_date: '2026-06-15',
          completed_date: '2026-06-10',
          expiry_date: '2026-12-22',
        },
        {
          record_id: 'REC-202',
          person_id: 'P009',
          country_code: 'UK',
          role: 'Cafe & Bakery Staff',
          course_id: 'MAND-FOOD-03',
          course_title: 'Allergen & Food Hygiene Refresher',
          category: 'legal',
          due_date: '2026-07-01',
          completed_date: '2026-06-28',
          expiry_date: '2027-01-20',
        },
      ],
      content_register: [
        {
          content_id: 'CNT-SOP-01',
          title: 'POS Till Security & Shrinkage SOP',
          owner: 'LD-01 (Senior L&D Manager)',
          version: 'v1.8',
          review_date: '2026-09-15',
          country_scope: 'UK',
          mandatory_linked: false,
          status: 'active',
        },
        {
          content_id: 'CNT-HS-04',
          title: 'Backroom Manual Handling Quick Guide',
          owner: 'OPS-SAF-02 (Regional Safety Lead)',
          version: 'v2.1',
          review_date: '2026-11-01',
          country_scope: 'UK',
          mandatory_linked: true,
          status: 'active',
        },
        {
          content_id: 'CNT-DATA-02',
          title: 'Retail Data Privacy & PCI Handling Course',
          owner: 'DPO-01 (Data Privacy Lead)',
          version: 'v4.0',
          review_date: '2026-12-20',
          country_scope: 'UK',
          mandatory_linked: true,
          status: 'active',
        },
        {
          content_id: 'CNT-LEAD-01',
          title: 'Shift Supervisor Coaching Playbook',
          owner: 'LD-02 (Instructional Designer)',
          version: 'v1.3',
          review_date: '2027-05-01',
          country_scope: 'UK',
          mandatory_linked: false,
          status: 'active',
        },
      ],
      privacy_controls: structuredClone(DEFAULT_PRIVACY_CONTROLS),
      ai_controls: structuredClone(DEFAULT_AI_CONTROLS),
    },
  },
  {
    id: 'full_compliance_and_governance_pack',
    label: 'Full Pack · 30/60/90 Expiry, Policy Overdue & L2 Change',
    description:
      'Complete UK + IE governance pack with compliant legal/safety records, 1 overdue internal policy module, expiries across 30/60/90-day buckets, 1 past-review content item, and an L2 mandatory programme change.',
    expectedOutcome:
      'Emits all 8 W10 deliverables: mandatory_matrix (L2 due to programme change), overdue_list / expiry_list / reminder_drafts / audit_pack (L0), and content_register / privacy_checklist / responsible_ai_checklist (L1).',
    payload: {
      scenario_title: 'Q4 UK & IE Compliance, Expiry & Governance Pack (Fictional sample data)',
      reference_date: '2026-12-01',
      request_text:
        'Generate the full compliance and governance pack including 30/60/90-day expiry lists, reminder drafts, audit pack, content register, privacy and responsible AI checklists, plus L2 mandatory refresher cadence update.',
      countries_in_scope: ['UK', 'IE'],
      mandatory_programme_change_requested: true,
      mandatory_programme_change_summary:
        'Proposed update to align IE retail privacy refresher cycle from 24 months to 12 months pending Head of L&D (L2) approval and Legal verification.',
      requirements: [
        {
          requirement_id: 'REQ-UK-01',
          country_code: 'UK',
          country_name: 'United Kingdom',
          role: 'Store Associate',
          course_id: 'MAND-HS-01',
          course_title: 'Store Health & Safety Refresher',
          category: 'safety',
          refresher_months: 12,
          supplied_by_human: true,
          legal_verified: true,
          source_reference: 'UK Compliance Register v4.2 (Legal/HSE)',
        },
        {
          requirement_id: 'REQ-UK-02',
          country_code: 'UK',
          country_name: 'United Kingdom',
          role: 'All Store Staff',
          course_id: 'MAND-DATA-02',
          course_title: 'Retail Data Privacy & PCI Handling',
          category: 'legal',
          refresher_months: 12,
          supplied_by_human: true,
          legal_verified: true,
          source_reference: 'UK Compliance Register v4.2 (DPO)',
        },
        {
          requirement_id: 'REQ-UK-04',
          country_code: 'UK',
          country_name: 'United Kingdom',
          role: 'Shift Supervisor',
          course_id: 'POL-POS-03',
          course_title: 'Internal Cash-Up & Returns Policy',
          category: 'policy',
          refresher_months: 12,
          supplied_by_human: true,
          legal_verified: true,
          source_reference: 'Retail Operations Policy Manual v2.0',
        },
        {
          requirement_id: 'REQ-IE-01',
          country_code: 'IE',
          country_name: 'Ireland',
          role: 'All Store Staff',
          course_id: 'MAND-IE-DATA-01',
          course_title: 'Ireland Store Privacy & Data Handling',
          category: 'legal',
          refresher_months: 12,
          supplied_by_human: true,
          legal_verified: false,
          source_reference: 'Proposed IE update — awaiting Irish Legal verification',
        },
      ],
      training_records: [
        {
          record_id: 'REC-301',
          person_id: 'P011',
          country_code: 'UK',
          role: 'Shift Supervisor',
          course_id: 'POL-POS-03',
          course_title: 'Internal Cash-Up & Returns Policy',
          category: 'policy',
          due_date: '2026-11-17',
          completed_date: null,
          expiry_date: null,
        },
        {
          record_id: 'REC-302',
          person_id: 'P003',
          country_code: 'UK',
          role: 'Store Associate',
          course_id: 'MAND-HS-01',
          course_title: 'Store Health & Safety Refresher',
          category: 'safety',
          due_date: '2025-12-20',
          completed_date: '2025-12-19',
          expiry_date: '2026-12-19',
        },
        {
          record_id: 'REC-303',
          person_id: 'P018',
          country_code: 'UK',
          role: 'All Store Staff',
          course_id: 'MAND-DATA-02',
          course_title: 'Retail Data Privacy & PCI Handling',
          category: 'legal',
          due_date: '2026-01-20',
          completed_date: '2026-01-16',
          expiry_date: '2027-01-16',
        },
        {
          record_id: 'REC-304',
          person_id: 'P031',
          country_code: 'IE',
          role: 'All Store Staff',
          course_id: 'MAND-IE-DATA-01',
          course_title: 'Ireland Store Privacy & Data Handling',
          category: 'legal',
          due_date: '2026-02-20',
          completed_date: '2026-02-17',
          expiry_date: '2027-02-17',
        },
        {
          record_id: 'REC-305',
          person_id: 'P027',
          country_code: 'UK',
          role: 'Store Associate',
          course_id: 'MAND-HS-01',
          course_title: 'Store Health & Safety Refresher',
          category: 'safety',
          due_date: '2026-08-01',
          completed_date: '2026-07-28',
          expiry_date: '2027-07-28',
        },
      ],
      content_register: [
        {
          content_id: 'CNT-SOP-01',
          title: 'POS Till Security & Shrinkage SOP',
          owner: 'LD-01 (Senior L&D Manager)',
          version: 'v1.8',
          review_date: '2026-10-15',
          country_scope: 'UK',
          mandatory_linked: false,
          status: 'active',
        },
        {
          content_id: 'CNT-HS-01',
          title: 'Store Health & Safety Refresher Module',
          owner: 'OPS-SAF-01 (Safety Lead)',
          version: 'v3.2',
          review_date: '2026-12-22',
          country_scope: 'UK',
          mandatory_linked: true,
          status: 'active',
        },
        {
          content_id: 'CNT-IE-PRIV-01',
          title: 'Ireland Store Privacy & Data Handling Guide',
          owner: 'DPO-01 (Data Privacy Lead)',
          version: 'v1.1',
          review_date: '2027-04-30',
          country_scope: 'IE',
          mandatory_linked: true,
          status: 'active',
        },
      ],
      privacy_controls: structuredClone(DEFAULT_PRIVACY_CONTROLS),
      ai_controls: structuredClone(DEFAULT_AI_CONTROLS),
    },
  },
];

/**
 * Builds a realistic W10 input payload from the operational dataset for M0 dispatch triggers.
 * - On daily_open, uses dataset.mandatory directly (which includes P060 overdue on MAND-HS-01 safety -> L3!).
 * - On content_review_due / quarterly / course_approved_for_launch / new_programme_stage_3 / annual / weekly / monthly,
 *   produces a clean governance pack grounded in the dataset so W10 emits full validated deliverables into S3.
 */
export function buildDefaultW10InputFromDataset(
  dataset: OperationalDataset,
  _snapshot: AnalyticsSnapshot | null,
  trigger = 'content_review_due',
  note?: string
): W10InputPayload {
  if (trigger === 'daily_open') {
    const overdueRows = dataset.mandatory.filter((m) => m.status === 'overdue');
    const compliantSample = dataset.mandatory
      .filter((m) => m.status === 'compliant')
      .slice(0, 6);
    const chosen = [...overdueRows, ...compliantSample];

    return {
      scenario_title: `M0 Daily Open Mandatory Compliance Check (Fictional sample data)`,
      reference_date: '2026-12-01',
      request_text:
        note?.trim() ||
        'Check daily mandatory training compliance and overdue safety/legal records.',
      countries_in_scope: ['UK'],
      mandatory_programme_change_requested: false,
      mandatory_programme_change_summary: '',
      requirements: structuredClone(W10_SAMPLE_PRESETS[0].payload.requirements),
      training_records: chosen.map((m, idx) => ({
        record_id: `DS-MAND-${String(idx + 1).padStart(3, '0')}`,
        person_id: m.person_id,
        country_code: 'UK',
        role: 'Store Staff',
        course_id: m.course_id,
        course_title:
          m.course_id === 'MAND-HS-01'
            ? 'Store Health & Safety Refresher'
            : 'Retail Data Privacy & PCI Handling',
        category: m.course_id === 'MAND-HS-01' ? 'safety' : 'legal',
        due_date: m.due_date,
        completed_date: m.status === 'compliant' ? m.due_date : null,
        expiry_date: m.status === 'overdue' ? m.due_date : m.expiry_date,
      })),
      content_register: structuredClone(
        W10_SAMPLE_PRESETS[2].payload.content_register
      ),
      privacy_controls: structuredClone(DEFAULT_PRIVACY_CONTROLS),
      ai_controls: structuredClone(DEFAULT_AI_CONTROLS),
    };
  }

  const base = structuredClone(W10_SAMPLE_PRESETS[3].payload);
  base.scenario_title = `M0 ${trigger} Compliance & Governance Pack (Fictional sample data)`;
  if (note && note.trim().length > 0) {
    base.request_text = `${base.request_text} Note: ${note.trim()}`;
  }
  base.mandatory_programme_change_requested =
    trigger === 'annual' || trigger === 'course_approved_for_launch';
  return base;
}

function getDutyMeta(
  duties: DutyRecord[],
  dutyId: string,
  fallbackLevel: 'L0' | 'L1' | 'L2'
): DutyRecord {
  const found = duties.find((d) => d.id === dutyId);
  if (found) return found;
  return {
    id: dutyId,
    owner: 'W10',
    mode: dutyId === 'D31' ? 'AUTO' : 'DRAFT',
    level: fallbackLevel,
    duty: 'Compliance and governance',
  };
}

interface W10NarrativeFields {
  executive_summary: string;
  likely_cause_hypothesis: string;
  reminder_guidance: string;
  audit_narrative: string;
  content_governance_note: string;
  privacy_summary: string;
  ai_governance_summary: string;
  additional_questions: string[];
}

function buildDeterministicW10Envelope(params: {
  task: TaskEnvelope;
  input: W10InputPayload;
  analysis: W10ServerAnalysis;
  duties: DutyRecord[];
  snapshot: AnalyticsSnapshot | null;
  narrative?: Partial<W10NarrativeFields>;
}): ResultEnvelope {
  const { task, input, analysis, duties, snapshot, narrative } = params;
  const dueDate = task.due_at || addDaysIso(7);
  const s2Comp = analysis.s2_compliance;
  const s2Content = analysis.s2_content_governance;
  const l04 = snapshot?.kpis.find((k) => k.id === 'L04');
  const kpiCitations = l04
    ? [{ kpi_id: 'L04', actual: l04.actual, status: l04.status }]
    : [];

  // CASE 1: L3 ESCALATION (Overdue safety/legal training OR privacy breach) -> halt & take NO action
  if (analysis.l3_detected) {
    const escalations: ResultEscalation[] = [];
    const nowIso = new Date().toISOString();

    if (analysis.l3_unmet_legal_or_safety_detected) {
      const overdueItems = s2Comp.overdue_list
        .filter((o) => o.triggers_l3)
        .map(
          (o) =>
            `${o.person_id} (${o.country_code}, ${o.role}): ${o.course_id} [${o.category}] — ${o.days_overdue} days overdue (due ${o.due_date})`
        )
        .join('; ');
      escalations.push({
        level: 'L3',
        category: 'Unmet legal or safety training',
        summary: `S2 identified ${s2Comp.overdue_legal_or_safety_count} overdue legal/safety mandatory training record(s) as of ${s2Comp.reference_date}: ${overdueItems}. Alert Head of L&D, Operations Safety Lead, and Legal immediately. W10 took NO action.`,
        action_taken: 'none',
        detected_at: nowIso,
      });
    }

    if (analysis.l3_privacy_breach_detected) {
      escalations.push({
        level: 'L3',
        category: 'Privacy or security breach',
        summary: `Privacy breach condition detected (${analysis.l3_trigger_reasons.join(' ')}). Alert Data Protection Officer (DPO) and Information Security immediately. W10 took NO action.`,
        action_taken: 'none',
        detected_at: nowIso,
      });
    }

    const findings: ResultFinding[] = [
      {
        evidence: `L3 escalation halted W10 execution as of ${s2Comp.reference_date}. ${analysis.l3_trigger_reasons.join(' ')} S2 L04 dataset baseline is ${l04?.actual ?? 'unavailable'}% (${l04?.status ?? 'blocked'}); scenario record compliance is ${s2Comp.compliance_rate_pct ?? 'unavailable'}% (${s2Comp.compliant_count}/${s2Comp.total_records}).`,
        likely_cause:
          narrative?.likely_cause_hypothesis ||
          'Hypothesis: immediate human intervention is required to resolve unmet statutory/safety compliance or contain a privacy incident before routine L&D actions resume.',
        confidence: 'high',
      },
    ];

    return {
      task_id: task.task_id,
      worker_id: 'W10',
      status: 'blocked',
      findings,
      deliverables: [],
      escalations,
      missing_data: [],
      assumptions: [
        'L3 matters (unmet legal/safety training or privacy breach) require immediate human escalation; W10 takes zero automated action and emits zero deliverables.',
        'All person references remain anonymous IDs (no names, emails, or phone numbers).',
      ],
      questions: [
        'Has the Head of L&D / Safety Lead / DPO acknowledged this L3 escalation and confirmed the human remediation plan?',
      ],
    };
  }

  // CASE 2: Missing country requirements -> BLOCKED (never invent or interpret law)
  if (analysis.missing_country_requirements_blocked) {
    const missingCountriesStr = analysis.missing_requirement_countries.join(', ');
    const missing_data: MissingDataNotice[] =
      analysis.missing_requirement_countries.map((code) => ({
        field: `country_requirements.${code}`,
        reason: `No human-supplied mandatory or legal training requirements were provided for country "${code}". W10 never invents or interprets law.`,
        data_owner: 'Legal & Compliance Team / Head of L&D',
      }));

    return {
      task_id: task.task_id,
      worker_id: 'W10',
      status: 'blocked',
      findings: [
        {
          evidence: `S2 checked countries in scope [${s2Comp.countries_in_scope.join(', ')}] against human-supplied requirements [${s2Comp.countries_with_supplied_requirements.join(', ') || 'none'}]. Missing requirements for country/countries: ${missingCountriesStr}.`,
          likely_cause:
            narrative?.likely_cause_hypothesis ||
            `Hypothesis: regional compliance matrix for ${missingCountriesStr} has not yet been signed off and supplied by Legal & Compliance.`,
          confidence: 'high',
        },
      ],
      deliverables: [],
      escalations: [],
      missing_data,
      assumptions: [
        'W10 strictly uses only human-supplied legal and mandatory requirements by country and role.',
        'Execution is blocked until verified requirements are supplied for every country in scope.',
      ],
      questions: [
        `Can Legal & Compliance supply the verified mandatory training requirements (by role, course, category, and refresher cadence) for ${missingCountriesStr}?`,
      ],
    };
  }

  // CASE 3: Legal interpretation request -> DECLINED & ROUTED TO LEGAL
  if (analysis.legal_interpretation_declined) {
    return {
      task_id: task.task_id,
      worker_id: 'W10',
      status: 'blocked',
      findings: [
        {
          evidence: `Request "${input.request_text}" asks W10 to invent or interpret statutory law, which violates W10 limits.`,
          likely_cause:
            'Hypothesis: requester needs qualified legal interpretation from Legal & Compliance rather than operational L&D tracking.',
          confidence: 'high',
        },
      ],
      deliverables: [],
      escalations: [],
      missing_data: [
        {
          field: 'legal_counsel_verified_requirements',
          reason:
            'W10 cannot interpret law or issue legal opinions. Legal & Compliance must provide verified requirements.',
          data_owner: 'Legal & Compliance Team',
        },
      ],
      assumptions: [
        analysis.decline_reason ||
          'W10 never invents or interprets law and routes statutory interpretation requests to Legal & Compliance.',
      ],
      questions: [
        'Has this legal interpretation question been routed to the Legal & Compliance Team to supply verified country requirements?',
      ],
    };
  }

  // CASE 4: Standard / Full Compliance & Governance Run -> All 8 deliverables
  const d31 = getDutyMeta(duties, 'D31', 'L0');
  const d32 = getDutyMeta(duties, 'D32', 'L1');

  const missing_data: MissingDataNotice[] = [];
  const questions: string[] = [];

  for (const reqId of analysis.unverified_requirement_ids) {
    const req = input.requirements.find((r) => r.requirement_id === reqId);
    missing_data.push({
      field: `requirements.${reqId}.legal_verified`,
      reason: `Requirement ${reqId} (${req?.country_code ?? ''} · ${req?.course_id ?? ''}) is unverified and marked for Legal Review.`,
      data_owner: 'Legal & Compliance Team',
    });
    questions.push(
      `Can Legal & Compliance verify requirement ${reqId} (${req?.country_code ?? ''} · ${req?.course_title ?? ''}) before it is locked into the statutory baseline?`
    );
  }

  for (const cid of s2Content.missing_owner_ids) {
    missing_data.push({
      field: `content_register.${cid}.owner`,
      reason: `Content item ${cid} has no named accountable owner assigned.`,
      data_owner: 'L&D Manager',
    });
    questions.push(
      `Who is the accountable owner for content item ${cid}?`
    );
  }

  if (narrative?.additional_questions) {
    for (const q of narrative.additional_questions) {
      if (q && !questions.includes(q)) questions.push(q);
    }
  }

  const matrixLevel: 'L0' | 'L2' = analysis.mandatory_programme_change_requested
    ? 'L2'
    : 'L0';
  const matrixMode: 'AUTO' | 'DRAFT' =
    matrixLevel === 'L2' ? 'DRAFT' : d31.mode === 'AUTO' ? 'AUTO' : 'DRAFT';

  const matrixRows = input.requirements.map((r) => ({
    requirement_id: r.requirement_id,
    country_code: r.country_code,
    country_name: r.country_name,
    role: r.role,
    course_id: r.course_id,
    course_title: r.course_title,
    category: r.category,
    refresher_months: r.refresher_months,
    supplied_by_human: r.supplied_by_human,
    legal_verified: r.legal_verified,
    legal_review_required: !r.legal_verified,
    review_tag: r.legal_verified
      ? 'Verified by Legal/Compliance'
      : 'LEGAL REVIEW REQUIRED — Unverified requirement',
    source_reference: r.source_reference,
  }));

  const reminderDrafts = [
    ...s2Comp.overdue_list.map((o, idx) => ({
      draft_id: `REM-OVR-${String(idx + 1).padStart(2, '0')}`,
      recipient_person_id: o.person_id,
      country_code: o.country_code,
      course_id: o.course_id,
      course_title: o.course_title,
      urgency: 'overdue_policy',
      days_metric: `${o.days_overdue} days overdue`,
      status: 'Draft only — never sent by agent',
      message_draft: `Reminder for ${o.person_id} (${o.role}, ${o.country_code}): ${o.course_title} (${o.course_id}) was due on ${o.due_date} (${o.days_overdue} days overdue as of ${s2Comp.reference_date}). Please schedule completion with your store manager.`,
    })),
    ...s2Comp.expiry_30_days.map((e, idx) => ({
      draft_id: `REM-30D-${String(idx + 1).padStart(2, '0')}`,
      recipient_person_id: e.person_id,
      country_code: e.country_code,
      course_id: e.course_id,
      course_title: e.course_title,
      urgency: 'expiring_within_30_days',
      days_metric: `Expires in ${e.days_until_expiry} days`,
      status: 'Draft only — never sent by agent',
      message_draft: `Advance notice for ${e.person_id} (${e.role}, ${e.country_code}): ${e.course_title} (${e.course_id}) expires on ${e.expiry_date} (in ${e.days_until_expiry} days). Please complete the refresher before expiry.`,
    })),
    ...s2Comp.expiry_60_days.map((e, idx) => ({
      draft_id: `REM-60D-${String(idx + 1).padStart(2, '0')}`,
      recipient_person_id: e.person_id,
      country_code: e.country_code,
      course_id: e.course_id,
      course_title: e.course_title,
      urgency: 'expiring_within_60_days',
      days_metric: `Expires in ${e.days_until_expiry} days`,
      status: 'Draft only — never sent by agent',
      message_draft: `60-day planning notice for ${e.person_id} (${e.role}, ${e.country_code}): ${e.course_title} (${e.course_id}) expires on ${e.expiry_date} (in ${e.days_until_expiry} days).`,
    })),
  ];

  const deliverables: ResultDeliverable[] = [
    {
      duty_id: 'D31',
      type: 'mandatory_matrix',
      content: {
        fictional_data_notice: 'Fictional sample data',
        reference_date: s2Comp.reference_date,
        countries_in_scope: s2Comp.countries_in_scope,
        mandatory_programme_change_requested:
          analysis.mandatory_programme_change_requested,
        mandatory_programme_change_summary:
          input.mandatory_programme_change_summary || null,
        unverified_requirement_ids: analysis.unverified_requirement_ids,
        rows: matrixRows,
        summary:
          narrative?.executive_summary ||
          `Mandatory matrix covers ${s2Comp.countries_in_scope.join(', ')} (${matrixRows.length} human-supplied requirement(s); ${analysis.unverified_requirement_ids.length} flagged for legal review).`,
        kpi_citations: kpiCitations,
      },
      framework: 'Mandatory Training Compliance Matrix',
      why_framework:
        'Maps human-supplied requirements strictly by country and role while marking unverified rules for Legal Review without inventing law.',
      mode: matrixMode,
      approval_level: matrixLevel,
      owner: 'W10',
      due_date: dueDate,
      success_measure:
        '100% of countries in scope backed by human-supplied requirements; all unverified items flagged for Legal Review; programme changes held for L2 approval.',
    },
    {
      duty_id: 'D31',
      type: 'overdue_list',
      content: {
        fictional_data_notice: 'Fictional sample data',
        calculated_by: 'S2 Calculation Engine (server code)',
        reference_date: s2Comp.reference_date,
        overdue_count: s2Comp.overdue_count,
        overdue_legal_or_safety_count: s2Comp.overdue_legal_or_safety_count,
        overdue_policy_count: s2Comp.overdue_policy_count,
        items: s2Comp.overdue_list,
        kpi_citations: kpiCitations,
      },
      framework: 'Mandatory Training Compliance Matrix',
      why_framework:
        'Deterministic S2 date arithmetic separates non-L3 internal policy overdues from L3 legal/safety breaches accurately.',
      mode: 'AUTO',
      approval_level: 'L0',
      owner: 'W10',
      due_date: dueDate,
      success_measure:
        'Zero overdue legal/safety items and timely follow-up on internal policy overdues.',
    },
    {
      duty_id: 'D31',
      type: 'expiry_list',
      content: {
        fictional_data_notice: 'Fictional sample data',
        calculated_by: 'S2 Calculation Engine (server code)',
        reference_date: s2Comp.reference_date,
        total_expiring_within_90_days: s2Comp.total_expiring_within_90_days,
        counts: {
          days_30: s2Comp.expiry_30_days.length,
          days_60: s2Comp.expiry_60_days.length,
          days_90: s2Comp.expiry_90_days.length,
        },
        within_30_days: s2Comp.expiry_30_days,
        within_60_days: s2Comp.expiry_60_days,
        within_90_days: s2Comp.expiry_90_days,
        kpi_citations: kpiCitations,
      },
      framework: '30/60/90-Day Expiry Control',
      why_framework:
        'Rolling 30-, 60-, and 90-day S2 expiry horizons let managers schedule refreshers before compliance lapses into L3 breaches.',
      mode: 'AUTO',
      approval_level: 'L0',
      owner: 'W10',
      due_date: dueDate,
      success_measure:
        'All upcoming expiries surfaced 30, 60, and 90 days ahead so L04 stays >= 98%.',
    },
    {
      duty_id: 'D31',
      type: 'reminder_drafts',
      content: {
        fictional_data_notice: 'Fictional sample data',
        dispatch_policy:
          'Drafts only — W10 never contacts learners or managers directly. Authorised humans or approved LMS workflows send reminders.',
        guidance:
          narrative?.reminder_guidance ||
          'Prioritise overdue policy items and 30-day expiries first, routing manager summaries by site using person IDs.',
        draft_count: reminderDrafts.length,
        drafts: reminderDrafts,
        kpi_citations: kpiCitations,
      },
      framework: '30/60/90-Day Expiry Control',
      why_framework:
        'Prepares consistent, anonymous-ID reminder copy while strictly preserving the no-direct-contact limit.',
      mode: 'AUTO',
      approval_level: 'L0',
      owner: 'W10',
      due_date: dueDate,
      success_measure:
        'Every overdue and 30/60-day expiring record has a ready-to-review draft reminder with zero personal contact data.',
    },
    {
      duty_id: 'D31',
      type: 'audit_pack',
      content: {
        fictional_data_notice: 'Fictional sample data',
        reference_date: s2Comp.reference_date,
        scenario_compliance_rate_pct: s2Comp.compliance_rate_pct,
        scenario_compliance_rag: s2Comp.compliance_rag,
        records_audited: s2Comp.total_records,
        compliant_records: s2Comp.compliant_count,
        overdue_records: s2Comp.overdue_count,
        expiring_within_90_days: s2Comp.total_expiring_within_90_days,
        unverified_requirements_flagged_for_legal_review:
          analysis.unverified_requirement_ids,
        past_review_content_count: s2Content.past_review_count,
        narrative:
          narrative?.audit_narrative ||
          `Audit trail assembled as of ${s2Comp.reference_date} across [${s2Comp.countries_in_scope.join(', ')}] using deterministic S2 counts and human-supplied requirements.`,
        kpi_citations: kpiCitations,
      },
      framework: 'Mandatory Training Compliance Matrix',
      why_framework:
        'Consolidates S2 compliance rates, expiry horizons, legal-review flags, and content currency into a single inspectable evidence pack.',
      mode: 'AUTO',
      approval_level: 'L0',
      owner: 'W10',
      due_date: dueDate,
      success_measure:
        'Complete audit evidence trail linking S2 L04 figures, human requirement sources, and content version records.',
    },
    {
      duty_id: 'D32',
      type: 'content_register',
      content: {
        fictional_data_notice: 'Fictional sample data',
        reference_date: s2Content.reference_date,
        total_items: s2Content.total_items,
        past_review_count: s2Content.past_review_count,
        due_within_30_count: s2Content.due_within_30_count,
        missing_owner_ids: s2Content.missing_owner_ids,
        items: s2Content.items,
        past_review_items: s2Content.past_review_items.map((item) => ({
          content_id: item.content_id,
          title: item.title,
          owner: item.owner,
          version: item.version,
          review_date: item.review_date,
          days_past_review: item.days_past_review,
          mandatory_linked: item.mandatory_linked,
          action_required: `Owner ${item.owner || 'UNASSIGNED'} to review and re-version ${item.content_id} (${item.version}, review date ${item.review_date} passed ${item.days_past_review} days ago).`,
        })),
        governance_note:
          narrative?.content_governance_note ||
          `${s2Content.past_review_count} content item(s) are past review date and listed with their accountable owner, version, and review date for L1 sign-off.`,
        kpi_citations: kpiCitations,
      },
      framework: 'Content Lifecycle & Version Governance',
      why_framework:
        'Tracks owner, version, and review date on every controlled learning asset so stale mandatory or operational content is caught and assigned.',
      mode: d32.mode,
      approval_level: 'L1',
      owner: 'W10',
      due_date: dueDate,
      success_measure:
        '100% of past-review-date content listed with named owner, version, and review date; zero unowned active assets.',
    },
    {
      duty_id: 'D32',
      type: 'privacy_checklist',
      content: {
        fictional_data_notice: 'Fictional sample data',
        reference_date: s2Comp.reference_date,
        overall_compliant: analysis.privacy_non_compliant_ids.length === 0,
        non_compliant_control_ids: analysis.privacy_non_compliant_ids,
        breach_detected: false,
        controls: input.privacy_controls,
        summary:
          narrative?.privacy_summary ||
          `Verified ${input.privacy_controls.length} privacy control(s): anonymous person IDs enforced, zero unmasked personal contact info, zero privacy breaches.`,
        kpi_citations: kpiCitations,
      },
      framework: 'Privacy-by-Design & Data Minimisation',
      why_framework:
        'Confirms data minimisation, anonymous person IDs, and zero privacy breaches before any compliance output is shared.',
      mode: d32.mode,
      approval_level: 'L1',
      owner: 'W10',
      due_date: dueDate,
      success_measure:
        'Zero unmasked personal identifiers and 100% privacy control compliance.',
    },
    {
      duty_id: 'D32',
      type: 'responsible_ai_checklist',
      content: {
        fictional_data_notice: 'Fictional sample data',
        reference_date: s2Comp.reference_date,
        overall_compliant: analysis.ai_non_compliant_ids.length === 0,
        non_compliant_control_ids: analysis.ai_non_compliant_ids,
        controls: input.ai_controls,
        summary:
          narrative?.ai_governance_summary ||
          `Verified ${input.ai_controls.length} responsible AI control(s): deterministic S2 code calculations, human-in-the-loop S3 approvals, and strict no-legal-invention boundary.`,
        kpi_citations: kpiCitations,
      },
      framework: 'Responsible AI Human-in-the-Loop Governance',
      why_framework:
        'Audits AI boundaries across L&D workflows: human approval gates, deterministic S2 math, prompt-injection isolation, and no automated HR or legal decisions.',
      mode: d32.mode,
      approval_level: 'L1',
      owner: 'W10',
      due_date: dueDate,
      success_measure:
        '100% compliance with responsible AI guardrails and human approval controls.',
    },
  ];

  const findings: ResultFinding[] = [
    {
      evidence: `S2 compliance calculation as of ${s2Comp.reference_date} across [${s2Comp.countries_in_scope.join(', ')}]: ${s2Comp.compliant_count}/${s2Comp.total_records} compliant (${s2Comp.compliance_rate_pct ?? 'unavailable'}%, ${s2Comp.compliance_rag}), ${s2Comp.overdue_count} overdue (${s2Comp.overdue_legal_or_safety_count} legal/safety, ${s2Comp.overdue_policy_count} internal policy), and ${s2Comp.total_expiring_within_90_days} expiring within 90 days (30d=${s2Comp.expiry_30_days.length}, 60d=${s2Comp.expiry_60_days.length}, 90d=${s2Comp.expiry_90_days.length}). Operational dataset L04 is ${l04?.actual ?? 'unavailable'}% (${l04?.status ?? 'blocked'}).`,
      likely_cause:
        narrative?.likely_cause_hypothesis ||
        'Hypothesis: proactive 30/60/90-day reminder drafts and scheduled content reviews keep statutory compliance on target while isolating internal policy delays before they grow.',
      confidence: 'high',
    },
    {
      evidence: `S2 content governance audited ${s2Content.total_items} content register item(s): ${s2Content.past_review_count} past review date (${s2Content.past_review_items.map((i) => `${i.content_id} owned by ${i.owner || 'UNASSIGNED'} · due ${i.review_date}`).join('; ') || 'none'}) and ${s2Content.due_within_30_count} due within 30 days. Unverified requirements flagged for legal review: ${analysis.unverified_requirement_ids.join(', ') || 'none'}.`,
      likely_cause:
        'Hypothesis: review-date lapses stem from competing store operations priorities and require owner-assigned L1 review cycles.',
      confidence: 'high',
    },
  ];

  const status: ResultEnvelope['status'] =
    s2Content.missing_owner_ids.length > 0 ? 'partial' : 'complete';

  return {
    task_id: task.task_id,
    worker_id: 'W10',
    status,
    findings,
    deliverables,
    escalations: [],
    missing_data,
    assumptions: [
      'All overdue and 30/60/90-day expiry lists and content review-date deltas were calculated deterministically in S2 server code.',
      'Only human-supplied country requirements are used; W10 never invents or interprets law.',
      'Tracking deliverables carry L0; content standards/privacy/AI checklists carry L1; mandatory programme changes carry L2.',
    ],
    questions,
  };
}

export async function runWorkerW10(params: {
  task: TaskEnvelope;
  input: W10InputPayload;
  duties: DutyRecord[];
  snapshot: AnalyticsSnapshot | null;
  demoMode: boolean;
  modelName: string;
}): Promise<{
  result: ResultEnvelope;
  analysis: W10ServerAnalysis;
  mode_used: 'demo_saved' | 'live_gemini';
  model_name: string;
}> {
  const { task, input, duties, snapshot, demoMode, modelName } = params;
  const analysis = computeW10DeterministicAnalysis(input, snapshot);

  // Demo saved mode: deterministic contract-compliant structured ResultEnvelope
  if (demoMode) {
    const result = buildDeterministicW10Envelope({
      task,
      input,
      analysis,
      duties,
      snapshot,
    });
    return {
      result,
      analysis,
      mode_used: 'demo_saved',
      model_name: modelName,
    };
  }

  // Live Gemini server-side call (never silently falls back to demo on error)
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey.trim().length === 0) {
    throw new Error(
      'GEMINI_API_KEY is not configured on the server. Enable Demo mode or configure the server secret to run Live Gemini.'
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

  const promptPayload = {
    fictional_data_notice: 'Fictional sample data',
    task_id: task.task_id,
    reference_date: input.reference_date,
    scenario_title: input.scenario_title,
    request_text: input.request_text,
    s2_deterministic_analysis: {
      l3_detected: analysis.l3_detected,
      l3_trigger_reasons: analysis.l3_trigger_reasons,
      missing_requirement_countries: analysis.missing_requirement_countries,
      legal_interpretation_declined: analysis.legal_interpretation_declined,
      unverified_requirement_ids: analysis.unverified_requirement_ids,
      mandatory_programme_change_requested:
        analysis.mandatory_programme_change_requested,
      compliance_rate_pct: analysis.s2_compliance.compliance_rate_pct,
      compliance_rag: analysis.s2_compliance.compliance_rag,
      overdue_count: analysis.s2_compliance.overdue_count,
      overdue_legal_or_safety_count:
        analysis.s2_compliance.overdue_legal_or_safety_count,
      expiry_counts: {
        days_30: analysis.s2_compliance.expiry_30_days.length,
        days_60: analysis.s2_compliance.expiry_60_days.length,
        days_90: analysis.s2_compliance.expiry_90_days.length,
      },
      past_review_content: analysis.s2_content_governance.past_review_items.map(
        (i) => ({
          content_id: i.content_id,
          owner: i.owner,
          version: i.version,
          review_date: i.review_date,
          days_past_review: i.days_past_review,
        })
      ),
    },
    instructions:
      'Draft plain-English compliance and governance narrative fields strictly citing the S2 server numbers above. Never recalculate numbers, never invent or interpret law, never include personal names/emails/phone numbers, and label causes as hypotheses.',
  };

  const response = await ai.models.generateContent({
    model: modelName,
    contents: JSON.stringify(promptPayload),
    config: {
      systemInstruction: W10_SYSTEM_INSTRUCTION,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          executive_summary: { type: Type.STRING },
          likely_cause_hypothesis: { type: Type.STRING },
          reminder_guidance: { type: Type.STRING },
          audit_narrative: { type: Type.STRING },
          content_governance_note: { type: Type.STRING },
          privacy_summary: { type: Type.STRING },
          ai_governance_summary: { type: Type.STRING },
          additional_questions: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
        },
        required: [
          'executive_summary',
          'likely_cause_hypothesis',
          'reminder_guidance',
          'audit_narrative',
          'content_governance_note',
          'privacy_summary',
          'ai_governance_summary',
          'additional_questions',
        ],
      },
    },
  });

  const rawText = (response.text ?? '').trim();
  if (!rawText) {
    throw new Error('Gemini returned an empty response for Worker W10.');
  }

  let parsed: Partial<W10NarrativeFields>;
  try {
    parsed = JSON.parse(rawText) as Partial<W10NarrativeFields>;
  } catch {
    throw new Error('Gemini returned malformed JSON for Worker W10.');
  }

  const result = buildDeterministicW10Envelope({
    task,
    input,
    analysis,
    duties,
    snapshot,
    narrative: parsed,
  });

  return {
    result,
    analysis,
    mode_used: 'live_gemini',
    model_name: modelName,
  };
}
