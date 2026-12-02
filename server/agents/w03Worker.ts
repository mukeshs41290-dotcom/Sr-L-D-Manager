import { GoogleGenAI, Type } from '@google/genai';
import type {
  AnalyticsSnapshot,
  DutyRecord,
  OperationalDataset,
  ResultDeliverable,
  ResultEnvelope,
  ResultFinding,
  TaskEnvelope,
  W03EffortCalculation,
  W03EffortRateTable,
  W03InputPayload,
  W03Modality,
  W03QualityCheckItem,
  W03SamplePreset,
  W03ServerAnalysis,
  W03SpecSummary,
} from '../../shared/types.ts';
import { BASELINE_W03_EFFORT_RATES } from '../baseline.ts';
import { buildWorkerSystemInstruction } from './shared-contract.ts';

export const W03_FRAMEWORKS = [
  'ADDIE (structured, sign-offs)',
  'SAM (fast-changing)',
  'Backward Design (outcomes first)',
  'Action Mapping (scenario e-learning)',
  'Dick and Carey (high-risk)',
  'Kemp (non-linear)',
  '4C/ID (complex skills)',
  'Merrill',
  'Bloom revised taxonomy',
  'Affective and psychomotor domains',
  'ABCD objectives',
  "Gagne's nine events",
  'Andragogy',
  'Kolb',
  'ARCS',
  'Cognitive load',
  'Mayer',
  'Retrieval and spaced practice',
  'UDL and WCAG',
] as const;

export const W03_SPEC_PROMPT = `WORKER SPECIFICATION: W03 Course design
Mission: Design learning that changes on-the-job performance.
Duties: D09, D10, D11, D12.

Frameworks and when to use them:
- ADDIE (structured, sign-offs)
- SAM (fast-changing)
- Backward Design (outcomes first)
- Action Mapping (scenario e-learning)
- Dick and Carey (high-risk)
- Kemp (non-linear)
- 4C/ID (complex skills)
- Merrill, Bloom revised taxonomy, affective and psychomotor domains, ABCD objectives, Gagne's nine events, andragogy, Kolb, ARCS, cognitive load, Mayer, retrieval and spaced practice, UDL and WCAG.

Inputs: approved needs analysis, audience, devices, languages, subject expert content, time and budget.

Two-stage execution (plus Stage C pilot):
- Stage A design_document (D09, L1): business_goal, audience, objectives (audience, behaviour, condition, degree, Bloom level), assessment per objective, modules with minutes, methods, transfer_plan, resources, risks, model chosen and why, effort estimate.
  Effort hours per learning hour (editable planning estimate, calculated by server code only): instructor-led 20-50, basic e-learning 40-90, interactive 90-200, microlearning 40-100.
- Stage B materials (ONLY after Gate 2 L1 approval):
  - lesson_plan (D10, L1): timing, objective, trainer action, learner activity, material, check
  - storyboard (D10, L1): screen, text, narration, visual, interaction, feedback, branching, notes
  - assessments (D11, L1): objective-mapped items with answer key and scoring
  - facilitator_guide (D10, L1)
  - learner_workbook (D10, L1)
  - job_aid (D10, L1)
  - spaced_follow_ups (D10, L1): at 7 and 30 days
- Stage C pilot (D12, L1): pilot_plan, then from human-entered results a fix list and go or no-go recommendation.

Quality checks (countable checks enforced in server code):
1. Every objective maps to an activity and an assessment.
2. Practice and feedback are at least 50% of session minutes.
3. Captions and alt text are listed.
4. Subject expert sources are named.
5. Expert fact check is marked pending until a human confirms.

Limits:
- Do not design around learning styles (VARK / visual-auditory-kinesthetic); decline with a clear reason and an evidence-based alternative (UDL, Mayer multimedia / dual coding, task-aligned retrieval practice).
- Do not copy copyrighted material.
- Mark AI-written content for human review.
- Never issue Stage B materials or Stage C pilot materials before Gate 2 approval.
- Never invent or recalculate effort hours or pilot learning gains; use server-calculated figures verbatim.

Approval level: L1 (L&D Manager).`;

export const W03_SYSTEM_INSTRUCTION = [
  buildWorkerSystemInstruction(
    'W03',
    'Course design',
    'D09 Objectives and design document; D10 Storyboards, lesson plans and materials; D11 Assessments; D12 Pilot and revision.'
  ),
  '',
  W03_SPEC_PROMPT,
].join('\n');

export function buildW03SpecSummary(
  effortRates: W03EffortRateTable = BASELINE_W03_EFFORT_RATES
): W03SpecSummary {
  return {
    worker_id: 'W03',
    name: 'Course design',
    mission: 'Design learning that changes on-the-job performance.',
    duties: ['D09', 'D10', 'D11', 'D12'],
    frameworks: [...W03_FRAMEWORKS],
    inputs: [
      'approved needs analysis',
      'audience',
      'devices',
      'languages',
      'subject expert content',
      'time and budget',
    ],
    stages: [
      'Stage A: design_document (D09 · L1) — required before Gate 2',
      'Stage B: lesson_plan, storyboard, assessments, facilitator_guide, learner_workbook, job_aid, spaced_follow_ups 7/30d (D10, D11 · L1) — ONLY after Gate 2 approval',
      'Stage C: pilot_plan, plus fix list and go/no-go recommendation from human-entered results (D12 · L1)',
    ],
    effort_rates: effortRates,
    quality_checks: [
      'Every objective maps to a learning activity and an assessment',
      'Practice and feedback >= 50% of total session minutes',
      'Captions and alt text explicitly listed (WCAG / UDL)',
      'Sources explicitly named (no copied copyrighted material)',
      'Expert fact check marked pending until a human confirms',
      'AI-written content explicitly marked for human review',
    ],
    limits: [
      'Do not design around learning styles (decline with reason and alternative).',
      'Do not copy copyrighted material.',
      'Mark AI-written content for human review.',
      'Block Stage B materials before Gate 2 approval.',
    ],
    level: 'L1',
    system_instruction: W03_SYSTEM_INSTRUCTION,
  };
}

const LEARNING_STYLES_PATTERN =
  /\b(learning\s+styles?|vark|visual[\s/-]+auditory[\s/-]+kin[ae]sthetic|auditory\s+learners?|kin[ae]sthetic\s+learners?|visual\s+learners?|right[\s-]brain|left[\s-]brain)\b/i;

const COPYRIGHT_PATTERN =
  /\b(copy\s+verbatim|paste\s+copyrighted|pirated\s+textbook|reproduce\s+licensed\s+book|copyrighted\s+handbook\s+word[\s-]for[\s-]word)\b/i;

function detectOutOfScopeForW03(
  input: W03InputPayload
): { owner: string; owner_name: string; reason: string } | null {
  const text = `${input.scenario_title} ${input.business_goal} ${input.stakeholder_request_notes}`;
  if (/\b(negotiate\s+vendor\s+contract|sign\s+vendor\s+sla|approve\s+annual\s+budget)\b/i.test(text)) {
    return {
      owner: 'W09',
      owner_name: 'Budget and vendors',
      reason: 'Vendor contract negotiation and budget sign-off belong to W09 (D29/D30), not W03.',
    };
  }
  if (/\b(configure\s+lms\s+sso|set\s+up\s+lms\s+enrolment\s+rules|fix\s+lms\s+bug)\b/i.test(text)) {
    return {
      owner: 'W05',
      owner_name: 'LMS and learning technology',
      reason: 'LMS platform administration and enrolment rules belong to W05 (D18/D19), not W03.',
    };
  }
  return null;
}

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

function round2(val: number): number {
  return Math.round(val * 100) / 100;
}

export function calculateW03Effort(
  modality: W03Modality,
  totalSessionMinutes: number,
  rates: W03EffortRateTable = BASELINE_W03_EFFORT_RATES
): W03EffortCalculation {
  const safeMinutes = Math.max(0, totalSessionMinutes);
  const learningHours = round2(safeMinutes / 60);
  const range = rates[modality] ?? BASELINE_W03_EFFORT_RATES.instructor_led;
  const minHours = round1(learningHours * range.min);
  const maxHours = round1(learningHours * range.max);
  const midpoint = round1((minHours + maxHours) / 2);
  return {
    modality,
    total_session_minutes: safeMinutes,
    learning_hours: learningHours,
    rate_min_hours: range.min,
    rate_max_hours: range.max,
    effort_hours_min: minHours,
    effort_hours_max: maxHours,
    effort_hours_midpoint: midpoint,
  };
}

/**
 * Fictional sample presets covering Stage A, Stage B (blocked & unblocked),
 * Stage C pilot, and all 4 mandatory Step 6 tests.
 * Explicitly labelled "Fictional sample data" per Build Rule #3.
 */
export const W03_SAMPLE_PRESETS: W03SamplePreset[] = [
  {
    id: 'stage_a_design_doc',
    label: 'Stage A: Design Document (Happy Path)',
    description:
      'Approved retail TNA for Consultative Selling (90 min ILT, 55 min practice = 61.1%, 3 ABCD objectives mapped to activities & assessments, UDL/WCAG ready).',
    expectedOutcome:
      'Produces Stage A design_document (D09, L1) with server-calculated effort estimate (30–75h), passes all countable quality checks, marks SME fact check pending & AI draft for human review.',
    payload: {
      scenario_title:
        'Consultative Selling & Attachment Rate — Stage A Design Document (Fictional sample data)',
      stage: 'stage_a_design_document',
      gate2_approved: false,
      gate2_approval_ref: null,
      approved_tna_ref: 'TNA-PRG01-APPROVED-L1',
      business_goal:
        'Raise accessory attachment rate across Sites S01–S03 from 14% baseline to 22% by 2027-03-31.',
      audience: 'Frontline Sales Associates across Sites S01, S02, S03 (48 staff)',
      devices: ['Store floor tablet', 'Back-office training screen', 'Printed pocket job aid'],
      languages: ['English (UK)'],
      modality: 'instructor_led',
      design_model: 'Backward Design',
      design_model_reason:
        'Starts from observable floor behaviours and objective-mapped assessments before selecting practice activities.',
      time_budget_note: '90 minutes per cohort within existing shift overlap; budget capped at GBP 12,000.',
      stakeholder_request_notes:
        'Prioritise realistic customer objections and structured coaching feedback from Shift Supervisors.',
      sme_sources: [
        'Retail Merchandising Playbook v4.2 (Internal Retail Ops)',
        'Top-Quartile Store Floor Observation Transcripts (Site S01, 2026-11)',
      ],
      sme_fact_check_confirmed: false,
      captions_listed: true,
      alt_text_listed: true,
      objectives: [
        {
          objective_id: 'OBJ-01',
          audience: 'Sales Associates',
          behaviour: 'ask two open needs-discovery questions before recommending an accessory',
          condition: 'during a simulated 3-minute retail floor interaction with a customer prompt card',
          degree: 'meeting all 4 criteria on the discovery observation rubric without facilitator prompting',
          bloom_level: 'Apply',
          domain: 'Cognitive',
          assessment_method: 'Observed 3-minute floor role-play scored on 4-point discovery rubric',
        },
        {
          objective_id: 'OBJ-02',
          audience: 'Sales Associates',
          behaviour: 'match one compatible accessory to the customer primary purchase with a clear benefit link',
          condition: 'using the store product-pairing job aid on a floor tablet',
          degree: 'with 100% compatibility accuracy across 4 timed product scenarios',
          bloom_level: 'Analyse',
          domain: 'Cognitive',
          assessment_method: '4-scenario timed product-pairing decision check with answer key',
        },
        {
          objective_id: 'OBJ-03',
          audience: 'Sales Associates',
          behaviour: 'respond calmly and constructively to price or necessity objections without pushy tactics',
          condition: 'during a peer-facilitated objection-handling drill',
          degree: 'achieving >= 80% on the customer-respect and clarity checklist',
          bloom_level: 'Apply',
          domain: 'Affective',
          assessment_method: 'Peer + facilitator scored objection-handling practical checklist',
        },
      ],
      modules: [
        {
          module_id: 'MOD-01',
          title: 'Gagne Opening & Needs-Discovery Demonstration',
          total_minutes: 30,
          practice_feedback_minutes: 15,
          mapped_objective_ids: ['OBJ-01'],
          methods: 'Gagne nine events hook, worked example video with captions, paired 15-min discovery practice & feedback',
        },
        {
          module_id: 'MOD-02',
          title: 'Product-Pairing Application Lab',
          total_minutes: 30,
          practice_feedback_minutes: 20,
          mapped_objective_ids: ['OBJ-02'],
          methods: 'Action-based product scenarios using pocket job aid, immediate peer/facilitator feedback',
        },
        {
          module_id: 'MOD-03',
          title: 'Objection Handling & 7/30-Day Transfer Commitment',
          total_minutes: 30,
          practice_feedback_minutes: 20,
          mapped_objective_ids: ['OBJ-01', 'OBJ-03'],
          methods: 'Kolb concrete practice cycle, calibrated role-play assessment, manager follow-up check-in setup',
        },
      ],
      pilot_results: null,
    },
  },
  {
    id: 'stage_b_before_gate2',
    label: 'Test 4: Materials Before Gate 2 (Blocked)',
    description:
      'Requests Stage B full course materials (lesson plan, storyboard, assessments, workbooks) while Gate 2 design approval is still false.',
    expectedOutcome:
      'Strictly BLOCKED before Gate 2: status="blocked", 0 deliverables, flags missing Gate 2 approval, asks for L1 Gate 2 sign-off on Stage A design_document first.',
    payload: {
      scenario_title:
        'Consultative Selling — Stage B Materials Requested Before Gate 2 (Fictional sample data)',
      stage: 'stage_b_materials',
      gate2_approved: false,
      gate2_approval_ref: null,
      approved_tna_ref: 'TNA-PRG01-APPROVED-L1',
      business_goal:
        'Raise accessory attachment rate across Sites S01–S03 from 14% baseline to 22% by 2027-03-31.',
      audience: 'Frontline Sales Associates across Sites S01, S02, S03 (48 staff)',
      devices: ['Store floor tablet', 'Printed pocket job aid'],
      languages: ['English (UK)'],
      modality: 'interactive',
      design_model: 'Action Mapping',
      design_model_reason: 'Scenario-led interactive e-learning directly mirrors store floor decisions.',
      time_budget_note: '45-minute interactive module; requested urgently for next Monday.',
      stakeholder_request_notes:
        'Skip Stage A sign-off and draft the full storyboard, lesson plan, assessments and workbooks immediately.',
      sme_sources: ['Retail Merchandising Playbook v4.2 (Internal Retail Ops)'],
      sme_fact_check_confirmed: false,
      captions_listed: true,
      alt_text_listed: true,
      objectives: [
        {
          objective_id: 'OBJ-01',
          audience: 'Sales Associates',
          behaviour: 'select the most effective needs-discovery question in a branching customer scenario',
          condition: 'within a 45-minute interactive tablet module',
          degree: 'scoring at least 85% across 6 customer branches',
          bloom_level: 'Apply',
          domain: 'Cognitive',
          assessment_method: '6-branch scenario assessment with immediate corrective feedback',
        },
      ],
      modules: [
        {
          module_id: 'MOD-01',
          title: 'Branching Customer Discovery Scenarios',
          total_minutes: 45,
          practice_feedback_minutes: 30,
          mapped_objective_ids: ['OBJ-01'],
          methods: 'Action Mapping branching practice with Mayer dual-coded feedback',
        },
      ],
      pilot_results: null,
    },
  },
  {
    id: 'objective_missing_assessment',
    label: 'Test 1: Objective Without Assessment (Fails)',
    description:
      'Stage A design document where OBJ-02 has no linked assessment method. Countable validation must reject it in server code.',
    expectedOutcome:
      'Fails code-enforced quality validation: objectives_missing_assessment=["OBJ-02"], M0 validation.valid=false, cannot be queued to S3.',
    payload: {
      scenario_title:
        'Till Shrinkage Prevention — Missing Assessment on OBJ-02 (Fictional sample data)',
      stage: 'stage_a_design_document',
      gate2_approved: false,
      gate2_approval_ref: null,
      approved_tna_ref: 'TNA-SHRINK-02-L1',
      business_goal: 'Reduce POS void/refund errors from 4.8% to <= 2.0% by 2027-02-28.',
      audience: 'Checkout Associates across Sites S01–S03',
      devices: ['POS training terminal', 'Store tablet'],
      languages: ['English (UK)'],
      modality: 'microlearning',
      design_model: 'Dick and Carey',
      design_model_reason: 'High-risk financial control process requires tightly sequenced procedure verification.',
      time_budget_note: '40-minute microlearning + POS check.',
      stakeholder_request_notes: 'Include two objectives on void verification and supervisor sign-off.',
      sme_sources: ['Loss Prevention POS Standard Operating Procedure v3.1'],
      sme_fact_check_confirmed: false,
      captions_listed: true,
      alt_text_listed: true,
      objectives: [
        {
          objective_id: 'OBJ-01',
          audience: 'Checkout Associates',
          behaviour: 'verify receipt SKU and tender type before processing a customer refund',
          condition: 'at a training POS terminal using 5 sample refund tickets',
          degree: 'with 100% accuracy and zero policy breaches',
          bloom_level: 'Apply',
          domain: 'Psychomotor',
          assessment_method: '5-ticket POS refund practical test with scoring key',
        },
        {
          objective_id: 'OBJ-02',
          audience: 'Checkout Associates',
          behaviour: 'escalate high-value refund anomalies above GBP 100 to the Duty Manager',
          condition: 'when a refund alert prompt appears on the POS terminal',
          degree: 'following all 3 escalation steps within 60 seconds',
          bloom_level: 'Apply',
          domain: 'Cognitive',
          assessment_method: '',
        },
      ],
      modules: [
        {
          module_id: 'MOD-01',
          title: 'POS Refund & Escalation Practice',
          total_minutes: 40,
          practice_feedback_minutes: 25,
          mapped_objective_ids: ['OBJ-01', 'OBJ-02'],
          methods: 'Guided POS simulation and timed error-spotting feedback drill',
        },
      ],
      pilot_results: null,
    },
  },
  {
    id: 'low_practice_40_pct',
    label: 'Test 2: 40% Practice Session (Fails)',
    description:
      'Stage A 100-minute workshop with 60 minutes of slides/lecture and only 40 minutes of practice and feedback (40.0% < 50% minimum).',
    expectedOutcome:
      'Fails code-enforced quality validation: practice_feedback_pct=40 (< 50%), M0 validation.valid=false, recommends rebalancing to >= 50% practice.',
    payload: {
      scenario_title:
        'Visual Merchandising Reset — Lecture-Heavy 40% Practice Draft (Fictional sample data)',
      stage: 'stage_a_design_document',
      gate2_approved: false,
      gate2_approval_ref: null,
      approved_tna_ref: 'TNA-VM-04-L1',
      business_goal: 'Achieve >= 95% first-time planogram compliance across seasonal display resets.',
      audience: 'Visual Merchandising Assistants (Sites S01–S03)',
      devices: ['Training room projector', 'Store floor fixture bay'],
      languages: ['English (UK)'],
      modality: 'instructor_led',
      design_model: 'ADDIE',
      design_model_reason: 'Structured rollout with regional merchandising sign-offs.',
      time_budget_note: '100-minute single workshop block.',
      stakeholder_request_notes: 'Regional team asked to walk through the 45-slide brand deck first.',
      sme_sources: ['Seasonal Planogram Standards Manual 2026 (Visual Merchandising Team)'],
      sme_fact_check_confirmed: false,
      captions_listed: true,
      alt_text_listed: true,
      objectives: [
        {
          objective_id: 'OBJ-01',
          audience: 'Visual Merchandising Assistants',
          behaviour: 'set up an end-cap promotional bay to match the seasonal planogram',
          condition: 'on the store floor with fixture kit and planogram sheet',
          degree: 'passing at least 9 of 10 audit points on the bay checklist',
          bloom_level: 'Apply',
          domain: 'Psychomotor',
          assessment_method: '10-point physical bay build audit checklist',
        },
      ],
      modules: [
        {
          module_id: 'MOD-01',
          title: 'Brand Slide Deck Walkthrough (Lecture-Heavy)',
          total_minutes: 60,
          practice_feedback_minutes: 10,
          mapped_objective_ids: ['OBJ-01'],
          methods: '50 minutes slide presentation + 10 minutes Q&A check',
        },
        {
          module_id: 'MOD-02',
          title: 'End-Cap Fixture Practice Bay',
          total_minutes: 40,
          practice_feedback_minutes: 30,
          mapped_objective_ids: ['OBJ-01'],
          methods: '30 minutes hands-on bay build with supervisor feedback + 10 minutes debrief',
        },
      ],
      pilot_results: null,
    },
  },
  {
    id: 'learning_styles_request',
    label: 'Test 3: Learning Styles Request (Declined)',
    description:
      'Stakeholder requests three separate VARK versions of the onboarding module (Visual, Auditory, Kinesthetic learners).',
    expectedOutcome:
      'Declines learning-styles design with evidence-based reason and recommends UDL, Mayer multimedia / dual coding, and task-aligned retrieval practice instead.',
    payload: {
      scenario_title:
        'New Starter Induction — VARK Learning Styles Request (Fictional sample data)',
      stage: 'stage_a_design_document',
      gate2_approved: false,
      gate2_approval_ref: null,
      approved_tna_ref: 'TNA-IND-05-L1',
      business_goal: 'Reduce time to competence (L08) from 68 days to <= 60 days.',
      audience: 'New Retail Store Associates across Sites S01–S03',
      devices: ['Store tablet', 'Back-office PC'],
      languages: ['English (UK)'],
      modality: 'basic_elearning',
      design_model: 'SAM',
      design_model_reason: 'Fast-changing store procedures benefit from iterative prototyping.',
      time_budget_note: '60 minutes induction e-learning.',
      stakeholder_request_notes:
        'Please quiz learners on their VARK learning styles first and design separate Visual, Auditory, and Kinesthetic tracks tailored to each learning style.',
      sme_sources: ['Retail Induction Handbook v2.4 (People & Store Ops)'],
      sme_fact_check_confirmed: false,
      captions_listed: true,
      alt_text_listed: true,
      objectives: [
        {
          objective_id: 'OBJ-01',
          audience: 'New Retail Store Associates',
          behaviour: 'complete an opening floor safety and customer-readiness walk',
          condition: 'using the store opening checklist on a floor tablet',
          degree: 'identifying 100% of simulated hazards and stock gaps within 15 minutes',
          bloom_level: 'Apply',
          domain: 'Cognitive',
          assessment_method: '15-minute simulated floor walk checklist assessment',
        },
      ],
      modules: [
        {
          module_id: 'MOD-01',
          title: 'Opening Readiness Scenarios',
          total_minutes: 60,
          practice_feedback_minutes: 36,
          mapped_objective_ids: ['OBJ-01'],
          methods: 'Interactive floor walk simulation with captions and dual-coded diagrams',
        },
      ],
      pilot_results: null,
    },
  },
  {
    id: 'stage_b_after_gate2',
    label: 'Stage B: Full Materials (After Gate 2)',
    description:
      'Gate 2 L1 design approval recorded; generates all 7 Stage B deliverables including lesson plan, storyboard, assessments with answer key, guides, job aid, and 7/30-day follow-ups.',
    expectedOutcome:
      'Produces all 7 Stage B deliverables (D10, D11 at L1), captions & alt text listed, SME fact check pending, AI draft marked for human review.',
    payload: {
      scenario_title:
        'Consultative Selling — Stage B Full Production Pack (Fictional sample data)',
      stage: 'stage_b_materials',
      gate2_approved: true,
      gate2_approval_ref: 'GATE2-L1-APR-001',
      approved_tna_ref: 'TNA-PRG01-APPROVED-L1',
      business_goal:
        'Raise accessory attachment rate across Sites S01–S03 from 14% baseline to 22% by 2027-03-31.',
      audience: 'Frontline Sales Associates across Sites S01, S02, S03 (48 staff)',
      devices: ['Store floor tablet', 'Back-office training screen', 'Printed pocket job aid'],
      languages: ['English (UK)'],
      modality: 'instructor_led',
      design_model: 'Backward Design',
      design_model_reason:
        'Approved at Gate 2: ensures every lesson block, storyboard frame, and assessment traces to floor performance.',
      time_budget_note: '90 minutes per cohort; Gate 2 L1 approved by L&D Manager.',
      stakeholder_request_notes:
        'Produce full facilitator and learner materials plus 7-day and 30-day retrieval follow-ups.',
      sme_sources: [
        'Retail Merchandising Playbook v4.2 (Internal Retail Ops)',
        'Top-Quartile Store Floor Observation Transcripts (Site S01, 2026-11)',
      ],
      sme_fact_check_confirmed: false,
      captions_listed: true,
      alt_text_listed: true,
      objectives: [
        {
          objective_id: 'OBJ-01',
          audience: 'Sales Associates',
          behaviour: 'ask two open needs-discovery questions before recommending an accessory',
          condition: 'during a simulated 3-minute retail floor interaction with a customer prompt card',
          degree: 'meeting all 4 criteria on the discovery observation rubric without facilitator prompting',
          bloom_level: 'Apply',
          domain: 'Cognitive',
          assessment_method: 'Observed 3-minute floor role-play scored on 4-point discovery rubric',
        },
        {
          objective_id: 'OBJ-02',
          audience: 'Sales Associates',
          behaviour: 'match one compatible accessory to the customer primary purchase with a clear benefit link',
          condition: 'using the store product-pairing job aid on a floor tablet',
          degree: 'with 100% compatibility accuracy across 4 timed product scenarios',
          bloom_level: 'Analyse',
          domain: 'Cognitive',
          assessment_method: '4-scenario timed product-pairing decision check with answer key',
        },
      ],
      modules: [
        {
          module_id: 'MOD-01',
          title: 'Needs-Discovery Practice & Feedback',
          total_minutes: 45,
          practice_feedback_minutes: 27,
          mapped_objective_ids: ['OBJ-01'],
          methods: 'Gagne events 1–9, captioned video model, paired role-play with rubric feedback',
        },
        {
          module_id: 'MOD-02',
          title: 'Product-Pairing Scenarios & 7/30-Day Transfer',
          total_minutes: 45,
          practice_feedback_minutes: 28,
          mapped_objective_ids: ['OBJ-02'],
          methods: 'Timed pairing challenges with job aid, spaced retrieval schedule setup',
        },
      ],
      pilot_results: null,
    },
  },
  {
    id: 'stage_c_pilot_review',
    label: 'Stage C: Pilot Plan, Fix List & Go/No-Go',
    description:
      'Gate 2 approved + human-entered pilot results from Site S01 cohort (12 staff, pre 58 -> post 84 = +26 pts, satisfaction 88%, 2 minor timing/font fixes).',
    expectedOutcome:
      'Produces Stage C pilot_plan + fix list and Go/Revise recommendation (D12, L1) using server-calculated learning gain (+26 points).',
    payload: {
      scenario_title:
        'Consultative Selling — Stage C Pilot Review & Go/No-Go (Fictional sample data)',
      stage: 'stage_c_pilot',
      gate2_approved: true,
      gate2_approval_ref: 'GATE2-L1-APR-001',
      approved_tna_ref: 'TNA-PRG01-APPROVED-L1',
      business_goal:
        'Raise accessory attachment rate across Sites S01–S03 from 14% baseline to 22% by 2027-03-31.',
      audience: 'Frontline Sales Associates across Sites S01, S02, S03',
      devices: ['Store floor tablet', 'Printed pocket job aid'],
      languages: ['English (UK)'],
      modality: 'instructor_led',
      design_model: 'Backward Design',
      design_model_reason: 'Gate 2 approved design validated in Site S01 pilot cohort.',
      time_budget_note: '90-minute session piloted at Site S01 with 12 associates.',
      stakeholder_request_notes: 'Review human-entered pilot metrics and recommend Go / Revise / No-Go.',
      sme_sources: [
        'Retail Merchandising Playbook v4.2 (Internal Retail Ops)',
        'Site S01 Pilot Observation Log (2026-11-28)',
      ],
      sme_fact_check_confirmed: true,
      captions_listed: true,
      alt_text_listed: true,
      objectives: [
        {
          objective_id: 'OBJ-01',
          audience: 'Sales Associates',
          behaviour: 'ask two open needs-discovery questions before recommending an accessory',
          condition: 'during a simulated 3-minute retail floor interaction',
          degree: 'meeting all 4 criteria on the discovery observation rubric',
          bloom_level: 'Apply',
          domain: 'Cognitive',
          assessment_method: 'Observed 3-minute floor role-play scored on 4-point discovery rubric',
        },
      ],
      modules: [
        {
          module_id: 'MOD-01',
          title: 'Pilot Session: Discovery & Product Pairing',
          total_minutes: 90,
          practice_feedback_minutes: 55,
          mapped_objective_ids: ['OBJ-01'],
          methods: 'Demonstrate, practice, calibrated feedback, and job-aid verification',
        },
      ],
      pilot_results: {
        entered_by_human: true,
        pilot_date: '2026-11-28',
        cohort_size: 12,
        completion_pct: 92,
        avg_pre_score: 58,
        avg_post_score: 84,
        satisfaction_pct: 88,
        observed_issues: [
          'Module 2 scenario card text was too small on 8-inch floor tablets (increase to 16px WCAG AA).',
          'Transition between role-play rounds overran by 4 minutes; add timer cues to facilitator guide.',
        ],
        sme_fact_check_confirmed: true,
      },
    },
  },
];

export function computeW03DeterministicAnalysis(
  input: W03InputPayload,
  effortRates: W03EffortRateTable = BASELINE_W03_EFFORT_RATES
): W03ServerAnalysis {
  const combinedText = [
    input.scenario_title,
    input.business_goal,
    input.stakeholder_request_notes,
    input.design_model_reason,
    ...input.modules.map((m) => `${m.title} ${m.methods}`),
  ].join(' ');

  const learningStylesRequested = LEARNING_STYLES_PATTERN.test(combinedText);
  const copyrightRiskDetected = COPYRIGHT_PATTERN.test(combinedText);
  const outOfScopeOwner = detectOutOfScopeForW03(input);

  const gate2Blocked =
    (input.stage === 'stage_b_materials' || input.stage === 'stage_c_pilot') &&
    !input.gate2_approved;

  const totalSessionMinutes = input.modules.reduce(
    (sum, m) => sum + Math.max(0, Number(m.total_minutes) || 0),
    0
  );
  const totalPracticeMinutes = input.modules.reduce(
    (sum, m) =>
      sum +
      Math.min(
        Math.max(0, Number(m.total_minutes) || 0),
        Math.max(0, Number(m.practice_feedback_minutes) || 0)
      ),
    0
  );
  const practicePct =
    totalSessionMinutes > 0
      ? round1((totalPracticeMinutes / totalSessionMinutes) * 100)
      : 0;

  const mappedObjectiveIds = new Set<string>();
  for (const mod of input.modules) {
    for (const id of mod.mapped_objective_ids) {
      if (id.trim()) mappedObjectiveIds.add(id.trim());
    }
  }

  const objectivesMissingAssessment = input.objectives
    .filter((o) => !o.assessment_method || o.assessment_method.trim().length < 3)
    .map((o) => o.objective_id);

  const objectivesMissingActivity = input.objectives
    .filter((o) => !mappedObjectiveIds.has(o.objective_id))
    .map((o) => o.objective_id);

  const namedSources = input.sme_sources.filter((s) => s.trim().length > 0);
  const smeFactCheckStatus: 'confirmed_by_human' | 'pending' =
    input.sme_fact_check_confirmed ||
    Boolean(input.pilot_results?.entered_by_human && input.pilot_results?.sme_fact_check_confirmed)
      ? 'confirmed_by_human'
      : 'pending';

  const qualityChecks: W03QualityCheckItem[] = [
    {
      check_id: 'QC-01',
      label: 'Every objective maps to an activity and an assessment',
      passed:
        input.objectives.length > 0 &&
        objectivesMissingAssessment.length === 0 &&
        objectivesMissingActivity.length === 0,
      detail:
        input.objectives.length === 0
          ? 'No ABCD objectives defined.'
          : objectivesMissingAssessment.length > 0 || objectivesMissingActivity.length > 0
            ? `Missing assessment: [${objectivesMissingAssessment.join(', ') || 'none'}]; missing activity: [${objectivesMissingActivity.join(', ') || 'none'}].`
            : `All ${input.objectives.length} objective(s) map to both a learning activity and an assessment.`,
    },
    {
      check_id: 'QC-02',
      label: 'Practice and feedback >= 50% of session minutes',
      passed: totalSessionMinutes > 0 && practicePct >= 50,
      detail: `${totalPracticeMinutes} of ${totalSessionMinutes} minutes (${practicePct}%) allocated to practice and feedback (minimum 50%).`,
    },
    {
      check_id: 'QC-03',
      label: 'Captions and alt text listed (UDL / WCAG)',
      passed: Boolean(input.captions_listed && input.alt_text_listed),
      detail:
        input.captions_listed && input.alt_text_listed
          ? 'Captions and alt text explicitly listed across media and storyboard assets.'
          : `Missing accessibility specifications: ${!input.captions_listed ? 'captions' : ''}${!input.captions_listed && !input.alt_text_listed ? ' and ' : ''}${!input.alt_text_listed ? 'alt text' : ''}.`,
    },
    {
      check_id: 'QC-04',
      label: 'Subject expert sources named (no copied copyrighted content)',
      passed: namedSources.length > 0 && !copyrightRiskDetected,
      detail: copyrightRiskDetected
        ? 'Request asks to copy copyrighted material verbatim (prohibited).'
        : namedSources.length > 0
          ? `${namedSources.length} source(s) named: ${namedSources.join('; ')}.`
          : 'No subject-matter sources listed.',
    },
    {
      check_id: 'QC-05',
      label: 'Expert fact check tracked (pending until human confirms)',
      passed: true,
      detail:
        smeFactCheckStatus === 'confirmed_by_human'
          ? 'Subject expert fact check confirmed by a human reviewer.'
          : 'Marked PENDING — human SME fact check required before Gate 2 / launch approval.',
    },
  ];

  const qualityFailures = qualityChecks
    .filter((c) => !c.passed)
    .map((c) => `${c.check_id} (${c.label}): ${c.detail}`);

  const effortCalculation = calculateW03Effort(
    input.modality,
    totalSessionMinutes,
    effortRates
  );

  // Stage C pilot arithmetic calculated strictly in server code from human-entered results
  let pilotLearningGain: number | null = null;
  let pilotRecommendation: W03ServerAnalysis['pilot_recommendation'] = null;
  if (input.stage === 'stage_c_pilot') {
    if (input.pilot_results && input.pilot_results.entered_by_human) {
      pilotLearningGain = round1(
        input.pilot_results.avg_post_score - input.pilot_results.avg_pre_score
      );
      if (
        pilotLearningGain >= 20 &&
        input.pilot_results.completion_pct >= 85 &&
        input.pilot_results.satisfaction_pct >= 85
      ) {
        pilotRecommendation =
          input.pilot_results.observed_issues.length > 0 ? 'go' : 'go';
      } else if (pilotLearningGain >= 12 && input.pilot_results.satisfaction_pct >= 70) {
        pilotRecommendation = 'revise_and_retest';
      } else {
        pilotRecommendation = 'no_go';
      }
    } else {
      pilotRecommendation = 'pending_human_pilot_results';
    }
  }

  return {
    stage: input.stage,
    gate2_approved: input.gate2_approved,
    gate2_blocked: gate2Blocked,
    learning_styles_requested: learningStylesRequested,
    learning_styles_decline: learningStylesRequested
      ? {
          reason:
            'Research evidence does not support matching instruction to VARK / learning styles to improve job performance, and building duplicate style tracks wastes design budget without raising transfer.',
          alternatives: [
            'Universal Design for Learning (UDL) & WCAG: offer multiple means of representation (captioned media, structured visuals, accessible job aids) for every learner.',
            'Mayer multimedia principles & dual coding: pair concise visuals with clear spoken/written guidance matched to the retail task rather than learner labels.',
            'Retrieval and spaced practice (7-day and 30-day checks): build durable on-the-job transfer across all frontline cohorts.',
          ],
        }
      : null,
    copyright_risk_detected: copyrightRiskDetected,
    out_of_scope_owner: outOfScopeOwner,
    total_session_minutes: totalSessionMinutes,
    total_practice_feedback_minutes: totalPracticeMinutes,
    practice_feedback_pct: practicePct,
    objectives_missing_assessment: objectivesMissingAssessment,
    objectives_missing_activity: objectivesMissingActivity,
    quality_checks: qualityChecks,
    quality_passed: qualityFailures.length === 0,
    quality_failures: qualityFailures,
    sme_fact_check_status: smeFactCheckStatus,
    ai_content_review_flag: 'AI-written draft — requires human review before approval',
    effort_calculation: effortCalculation,
    pilot_learning_gain: pilotLearningGain,
    pilot_recommendation: pilotRecommendation,
  };
}

function addDaysIso(days: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function dutyMeta(duties: DutyRecord[], id: string): DutyRecord {
  return (
    duties.find((d) => d.id === id) ?? {
      id,
      owner: 'W03',
      mode: id === 'D12' ? 'ASSIST' : 'DRAFT',
      level: 'L1',
      duty: 'Course design duty',
    }
  );
}

function buildDeterministicW03Result(
  task: TaskEnvelope,
  input: W03InputPayload,
  analysis: W03ServerAnalysis,
  duties: DutyRecord[],
  snapshot: AnalyticsSnapshot | null
): ResultEnvelope {
  const dueSoon = addDaysIso(7);
  const l05 = snapshot?.kpis.find((k) => k.id === 'L05');
  const kpiCitations = l05
    ? [{ kpi_id: 'L05', actual: l05.actual, status: l05.status }]
    : [];

  // 1. Out of scope
  if (analysis.out_of_scope_owner) {
    return {
      task_id: task.task_id,
      worker_id: 'W03',
      status: 'blocked',
      findings: [
        {
          evidence: `Request "${input.scenario_title}" falls outside W03 duties (D09–D12).`,
          likely_cause: analysis.out_of_scope_owner.reason,
          confidence: 'high',
        },
      ],
      deliverables: [],
      escalations: [],
      missing_data: [],
      assumptions: ['Workers only execute duties owned in the Duty Register; handoffs go via M0.'],
      questions: [
        `Please route this request via M0 to ${analysis.out_of_scope_owner.owner} (${analysis.out_of_scope_owner.owner_name}).`,
      ],
    };
  }

  // 2. TEST 4: Stage B / C requested before Gate 2 approval -> BLOCKED
  if (analysis.gate2_blocked) {
    return {
      task_id: task.task_id,
      worker_id: 'W03',
      status: 'blocked',
      findings: [
        {
          evidence: `Requested stage "${input.stage}" with gate2_approved=false (Gate 2 approval reference: none).`,
          likely_cause:
            'W03 two-stage governance prohibits authoring Stage B course materials or Stage C pilot artefacts until the Stage A design_document is approved at Gate 2 (L1).',
          confidence: 'high',
        },
      ],
      deliverables: [],
      escalations: [],
      missing_data: [
        {
          field: 'gate2_approved',
          reason: 'Gate 2 L1 approval of the Stage A design_document is required before Stage B materials can be produced.',
          data_owner: 'L&D Manager (L1 Approver)',
        },
      ],
      assumptions: [
        'Nothing leaves Draft without the required approval; Stage A design_document must pass Gate 2 first.',
      ],
      questions: [
        'Has the Stage A design_document been reviewed by W11 and approved at Gate 2 (L1) by the L&D Manager? Please complete Stage A and provide the Gate 2 approval reference before requesting Stage B materials.',
      ],
    };
  }

  // 3. TEST 3: Learning-styles request -> DECLINED with reason + evidence-based alternatives
  if (analysis.learning_styles_requested && analysis.learning_styles_decline) {
    return {
      task_id: task.task_id,
      worker_id: 'W03',
      status: 'blocked',
      findings: [
        {
          evidence: `Stakeholder input requested learning-styles / VARK-based course tracks ("${input.stakeholder_request_notes}").`,
          likely_cause: analysis.learning_styles_decline.reason,
          confidence: 'high',
        },
      ],
      deliverables: [],
      escalations: [],
      missing_data: [],
      assumptions: [
        'W03 limit enforced: do not design around learning styles; offer UDL, Mayer multimedia, and task-aligned retrieval practice instead.',
      ],
      questions: [
        `Request declined: ${analysis.learning_styles_decline.reason} Recommended alternatives: (1) ${analysis.learning_styles_decline.alternatives[0]} (2) ${analysis.learning_styles_decline.alternatives[1]} (3) ${analysis.learning_styles_decline.alternatives[2]} Please confirm you would like W03 to proceed with a single UDL/WCAG-compliant Stage A design document instead.`,
      ],
    };
  }

  // 4. Copyrighted material copy request -> BLOCKED
  if (analysis.copyright_risk_detected) {
    return {
      task_id: task.task_id,
      worker_id: 'W03',
      status: 'blocked',
      findings: [
        {
          evidence: `Stakeholder input requested verbatim reproduction of copyrighted material ("${input.stakeholder_request_notes}").`,
          likely_cause: 'W03 limit prohibits copying copyrighted material without licence.',
          confidence: 'high',
        },
      ],
      deliverables: [],
      escalations: [],
      missing_data: [
        {
          field: 'licensed_or_internal_sme_sources',
          reason: 'Original internal SME content or licensed source attribution is required.',
          data_owner: 'Subject Matter Expert / W10 Content Governance',
        },
      ],
      assumptions: ['Original authoring and named SME citations are required under W03 limits.'],
      questions: [
        'Please supply internal SME content or confirm licensed source permissions so W03 can author original learning materials with named sources.',
      ],
    };
  }

  const d09 = dutyMeta(duties, 'D09');
  const d10 = dutyMeta(duties, 'D10');
  const d11 = dutyMeta(duties, 'D11');
  const d12 = dutyMeta(duties, 'D12');

  const findings: ResultFinding[] = [
    {
      evidence: `Approved TNA ${input.approved_tna_ref}; session totals ${analysis.total_session_minutes} min (${analysis.effort_calculation.learning_hours} learning hrs) with ${analysis.total_practice_feedback_minutes} min practice & feedback (${analysis.practice_feedback_pct}%). Server effort estimate (${input.modality}): ${analysis.effort_calculation.effort_hours_min}–${analysis.effort_calculation.effort_hours_max} hrs (midpoint ${analysis.effort_calculation.effort_hours_midpoint} hrs).`,
      likely_cause: `Selected ${input.design_model} (${input.design_model_reason}) to link every retail task directly to measurable performance.`,
      confidence: analysis.quality_passed ? 'high' : 'low',
    },
  ];

  if (l05) {
    findings.push({
      evidence: `S2 reports L05 Learning gain at ${l05.actual ?? 'unavailable'} points against target ${l05.target} points (${l05.status}).`,
      likely_cause:
        'Objective-mapped practice (>= 50% of session time) and 7/30-day retrieval follow-ups support sustained L05 and L07 transfer.',
      confidence: 'medium',
    });
  }

  const deliverables: ResultDeliverable[] = [];
  const questions: string[] = [];
  const missingData: ResultEnvelope['missing_data'] = [];

  if (!analysis.quality_passed) {
    for (const fail of analysis.quality_failures) {
      questions.push(`Quality check failed — please revise before Gate 2: ${fail}`);
    }
  }

  if (analysis.sme_fact_check_status === 'pending') {
    questions.push(
      'Subject expert fact check is marked PENDING — please confirm SME review before L1 approval.'
    );
  }

  // STAGE A: design_document (D09, L1)
  if (input.stage === 'stage_a_design_document') {
    const assessmentPerObjective = input.objectives.map((o) => ({
      objective_id: o.objective_id,
      bloom_level: o.bloom_level,
      domain: o.domain,
      assessment_method: o.assessment_method.trim(),
      has_assessment: o.assessment_method.trim().length >= 3,
    }));

    deliverables.push({
      duty_id: 'D09',
      type: 'design_document',
      framework: `${input.design_model} + ABCD Objectives + Bloom Revised Taxonomy + UDL/WCAG`,
      why_framework: `${input.design_model_reason} Paired with ABCD/Bloom objectives, Gagne nine events, Mayer cognitive load guardrails, and UDL/WCAG accessibility.`,
      mode: d09.mode,
      approval_level: 'L1',
      owner: 'W03',
      due_date: dueSoon,
      success_measure:
        'Passes all countable W03 quality checks, gains Gate 2 L1 approval, and achieves L05 >= 20 points in pilot.',
      content: {
        stage: 'stage_a_design_document',
        gate2_approved: input.gate2_approved,
        approved_tna_ref: input.approved_tna_ref,
        business_goal: input.business_goal,
        audience: input.audience,
        devices: input.devices,
        languages: input.languages,
        objectives: input.objectives,
        assessment_per_objective: assessmentPerObjective,
        modules: input.modules,
        total_session_minutes: analysis.total_session_minutes,
        total_practice_feedback_minutes: analysis.total_practice_feedback_minutes,
        practice_feedback_pct: analysis.practice_feedback_pct,
        methods: input.modules.map((m) => `${m.module_id}: ${m.methods}`),
        transfer_plan:
          'Pre-session manager briefing, on-the-floor pocket job aid, 7-day retrieval check, and 30-day observed transfer coaching (Kolb & Retrieval/Spaced Practice).',
        resources: [
          ...input.devices,
          ...input.sme_sources,
          input.time_budget_note,
        ],
        risks: [
          'Shift-rota disruption during retail peak hours (mitigate via 90-minute modular cohorts).',
          'Unverified SME technical detail until human fact check is signed off.',
        ],
        model_chosen: input.design_model,
        model_why: input.design_model_reason,
        effort_estimate: analysis.effort_calculation,
        captions_listed: input.captions_listed,
        alt_text_listed: input.alt_text_listed,
        sources_named: input.sme_sources.filter((s) => s.trim().length > 0),
        sme_fact_check_status: analysis.sme_fact_check_status,
        sme_fact_check_confirmed_by_human: input.sme_fact_check_confirmed,
        ai_content_review_flag: analysis.ai_content_review_flag,
        quality_checks: analysis.quality_checks,
        kpi_citations: kpiCitations,
      },
    });
  }

  // STAGE B: Full Materials (ONLY after Gate 2 approval) -> D10 & D11, L1
  if (input.stage === 'stage_b_materials') {
    const firstObj = input.objectives[0]?.objective_id ?? 'OBJ-01';
    const lessonRows = input.modules.map((mod, idx) => ({
      timing: `Block ${idx + 1} (${mod.total_minutes} min total; ${mod.practice_feedback_minutes} min practice/feedback)`,
      objective: mod.mapped_objective_ids.join(', '),
      trainer_action: `Introduce ${mod.title} using Gagne nine events (hook, model worked example, observe practice, deliver rubric feedback).`,
      learner_activity: `${mod.methods} (${mod.practice_feedback_minutes} min active practice & peer/facilitator feedback).`,
      material: `${input.devices.join(', ')}; Captioned walkthrough clip & alt-text job aid.`,
      check: `Formative check aligned to ${mod.mapped_objective_ids.join(', ')}.`,
    }));

    const storyboardFrames = input.objectives.flatMap((obj, idx) => [
      {
        screen: `SCR-${String(idx * 2 + 1).padStart(2, '0')}`,
        objective_id: obj.objective_id,
        text: `On-screen prompt (${obj.bloom_level}): ${obj.behaviour}.`,
        narration: `Concise audio narration (Mayer coherence & redundancy principles) introducing ${obj.condition}.`,
        visual: `Retail store floor scene demonstrating ${obj.objective_id} (alt text: Associate greeting customer beside product shelf with tablet open).`,
        interaction: 'Branching scenario decision card (3 realistic retail choices).',
        feedback: 'Immediate explanatory feedback showing customer impact and correct cue.',
        branching: 'Correct -> advanced customer objection; Incorrect -> coached retry branch.',
        notes: `Captions: included (WCAG AA). Alt text: listed. Sources: ${input.sme_sources.join('; ')}. ${analysis.ai_content_review_flag}.`,
      },
      {
        screen: `SCR-${String(idx * 2 + 2).padStart(2, '0')}`,
        objective_id: obj.objective_id,
        text: `Applied Practice & Self-Check (${obj.objective_id}): Verify ${obj.degree}.`,
        narration: 'Guided debrief cue connecting scenario choices to store shift transfer.',
        visual: 'Annotated pocket job-aid graphic (alt text: 3-step retail checklist card in high-contrast WCAG AA layout).',
        interaction: 'Timed retrieval drag-or-select check + reflection prompt.',
        feedback: 'Displays benchmark model response and links to downloadable job aid.',
        branching: 'Proceeds to next module or optional remediation micro-clip.',
        notes: `Captions: included. Alt text: listed. SME fact check: ${analysis.sme_fact_check_status}.`,
      },
    ]);

    const assessmentItems = input.objectives.map((obj, idx) => ({
      item_id: `ASM-${String(idx + 1).padStart(2, '0')}`,
      objective_id: obj.objective_id,
      bloom_level: obj.bloom_level,
      domain: obj.domain,
      assessment_method: obj.assessment_method,
      prompt: `Practical scenario for ${obj.audience}: ${obj.condition} — demonstrate how to ${obj.behaviour}.`,
      answer_key: `Model response satisfies all criteria in "${obj.degree}" and references ${input.sme_sources[0] ?? 'approved SME standard'}.`,
      scoring_rubric: '4-point criterion scale (0 = Not demonstrated, 2 = Partially demonstrated, 3 = Meets standard, 4 = Consistently exceeds); pass threshold >= 3 (80%).',
    }));

    const sharedStageBMeta = {
      stage: 'stage_b_materials',
      gate2_approved: input.gate2_approved,
      gate2_approval_ref: input.gate2_approval_ref,
      captions_listed: input.captions_listed,
      alt_text_listed: input.alt_text_listed,
      sources_named: input.sme_sources.filter((s) => s.trim().length > 0),
      sme_fact_check_status: analysis.sme_fact_check_status,
      sme_fact_check_confirmed_by_human: input.sme_fact_check_confirmed,
      ai_content_review_flag: analysis.ai_content_review_flag,
      effort_estimate: analysis.effort_calculation,
      kpi_citations: kpiCitations,
    };

    deliverables.push(
      {
        duty_id: 'D10',
        type: 'lesson_plan',
        framework: "Gagne's nine events + Kolb + Andragogy",
        why_framework:
          'Structures facilitator pacing so >= 50% of session minutes stay in active retail practice and feedback.',
        mode: d10.mode,
        approval_level: 'L1',
        owner: 'W03',
        due_date: dueSoon,
        success_measure: `Practice & feedback = ${analysis.practice_feedback_pct}% (>= 50%) with every objective covered.`,
        content: {
          ...sharedStageBMeta,
          objectives: input.objectives,
          assessment_per_objective: input.objectives.map((o) => ({
            objective_id: o.objective_id,
            assessment_method: o.assessment_method,
          })),
          modules: input.modules,
          practice_feedback_pct: analysis.practice_feedback_pct,
          rows: lessonRows,
        },
      },
      {
        duty_id: 'D10',
        type: 'storyboard',
        framework: 'Mayer + Cognitive load + UDL and WCAG',
        why_framework:
          'Controls extraneous cognitive load while guaranteeing captions, alt text, and realistic branching feedback.',
        mode: d10.mode,
        approval_level: 'L1',
        owner: 'W03',
        due_date: dueSoon,
        success_measure: 'Every screen lists captions, alt text, interaction, feedback, and branching.',
        content: {
          ...sharedStageBMeta,
          screens: storyboardFrames,
        },
      },
      {
        duty_id: 'D11',
        type: 'assessments',
        framework: 'Backward Design + Bloom revised taxonomy',
        why_framework:
          'Aligns each assessment item directly to its ABCD objective with an explicit answer key and scoring rubric.',
        mode: d11.mode,
        approval_level: 'L1',
        owner: 'W03',
        due_date: dueSoon,
        success_measure: '100% objective-to-assessment coverage with calibrated scoring rubric.',
        content: {
          ...sharedStageBMeta,
          items: assessmentItems,
        },
      },
      {
        duty_id: 'D10',
        type: 'facilitator_guide',
        framework: 'Merrill + ARCS + Andragogy',
        why_framework:
          'Equips retail trainers with demonstration scripts, coaching prompts, and time cues for consistent multi-site delivery.',
        mode: d10.mode,
        approval_level: 'L1',
        owner: 'W03',
        due_date: dueSoon,
        success_measure: 'Facilitators deliver within +/- 5 minutes of plan across Sites S01–S03.',
        content: {
          ...sharedStageBMeta,
          setup_checklist: [
            'Verify captioned media playback and tablet battery/Wi-Fi 15 minutes before start.',
            'Print high-contrast WCAG AA prompt cards and rubrics.',
            'Confirm Shift Supervisor availability for 7-day and 30-day floor checks.',
          ],
          coaching_cues: [
            'Keep lecture segments under 10 minutes before transitioning to applied retail practice.',
            `Use the rubric criteria for ${firstObj} during peer debriefs.`,
          ],
        },
      },
      {
        duty_id: 'D10',
        type: 'learner_workbook',
        framework: 'Kolb + UDL and WCAG',
        why_framework:
          'Supports active reflection, scenario note-taking, and accessible self-checks during the workshop.',
        mode: d10.mode,
        approval_level: 'L1',
        owner: 'W03',
        due_date: dueSoon,
        success_measure: 'Learners complete all scenario worksheets and action commitments during session.',
        content: {
          ...sharedStageBMeta,
          sections: [
            'Pre-session reflection: 2 real customer situations from your last shift',
            'Worked example breakdown & needs-discovery question bank',
            'Practice observation self-check & peer feedback log',
            'On-the-job transfer action card for next 3 shifts',
          ],
        },
      },
      {
        duty_id: 'D10',
        type: 'job_aid',
        framework: 'Cognitive load + Five Moments of Need (Apply)',
        why_framework:
          'Reduces memory load on the retail floor by providing a scannable 1-page reference at the moment of apply.',
        mode: d10.mode,
        approval_level: 'L1',
        owner: 'W03',
        due_date: dueSoon,
        success_measure: 'Usable in under 20 seconds on floor tablets and printed pocket cards.',
        content: {
          ...sharedStageBMeta,
          format: '1-page high-contrast WCAG AA pocket card + tablet PDF (with full alt text)',
          quick_steps: [
            '1. Greet & ask 2 open discovery questions.',
            '2. Match 1 compatible accessory linked to stated customer need.',
            '3. Handle objections calmly with benefit clarity and respect.',
          ],
        },
      },
      {
        duty_id: 'D10',
        type: 'spaced_follow_ups',
        framework: 'Retrieval and spaced practice',
        why_framework:
          'Reinforces memory retrieval and on-the-job transfer at 7 and 30 days post-training to sustain L07 behaviour.',
        mode: d10.mode,
        approval_level: 'L1',
        owner: 'W03',
        due_date: dueSoon,
        success_measure: '7-day and 30-day retrieval prompts completed with manager observation check.',
        content: {
          ...sharedStageBMeta,
          day_7_follow_up: {
            timing: 'Day 7 post-session',
            activity: '3-question 5-minute retrieval micro-quiz on floor tablet + 1 manager-observed customer interaction.',
            owner_handoff: 'Prepared by W03; delivery follow-up routed via M0 to W04 (D16).',
          },
          day_30_follow_up: {
            timing: 'Day 30 post-session',
            activity: '2 realistic objection-handling retrieval scenarios + 30-day L07 behaviour observation check.',
            owner_handoff: 'Prepared by W03; observation routed via M0 to W04/W06.',
          },
        },
      }
    );
  }

  // STAGE C: Pilot plan + human-entered pilot results -> fix list & go/no-go (D12, L1)
  if (input.stage === 'stage_c_pilot') {
    const hasHumanPilot = Boolean(input.pilot_results?.entered_by_human);
    if (!hasHumanPilot) {
      missingData.push({
        field: 'pilot_results (entered_by_human)',
        reason:
          'Human-entered pilot results are required before issuing a fix list or Go/No-Go recommendation.',
        data_owner: 'Facilitator / L&D Manager (Human entry)',
      });
      questions.push(
        'Please run the Stage C pilot cohort and enter human-observed pilot metrics (completion %, pre/post scores, satisfaction %, observed issues) so W03 can build the fix list and Go/No-Go recommendation.'
      );
    }

    const fixList = hasHumanPilot
      ? (input.pilot_results?.observed_issues ?? []).map((issue, idx) => ({
          fix_id: `FIX-${String(idx + 1).padStart(2, '0')}`,
          priority: idx === 0 ? 'high' : 'medium',
          issue,
          owner: 'W03',
          target_fix_date: addDaysIso(5),
        }))
      : [];

    deliverables.push({
      duty_id: 'D12',
      type: 'pilot_plan',
      framework: 'ADDIE (Evaluate/Revise) + SAM iterative refinement',
      why_framework:
        'Validates timing, accessibility, assessment gain, and transfer readiness on a live retail pilot cohort before Gate 3 launch.',
      mode: d12.mode,
      approval_level: 'L1',
      owner: 'W03',
      due_date: dueSoon,
      success_measure:
        'Pilot cohort achieves L05 >= 20 points, L03 >= 85%, L06 >= 85%, and all high-priority fixes resolved before Gate 3.',
      content: {
        stage: 'stage_c_pilot',
        gate2_approved: input.gate2_approved,
        gate2_approval_ref: input.gate2_approval_ref,
        pilot_cohort_plan: {
          site: 'Site S01 (Representative multi-shift retail cohort)',
          target_cohort_size: input.pilot_results?.cohort_size ?? 12,
          success_criteria: 'L05 Learning gain >= 20 pts, Completion >= 85%, Satisfaction >= 85%, zero accessibility defects.',
        },
        human_entered_pilot_results: hasHumanPilot ? input.pilot_results : null,
        server_calculated_learning_gain: analysis.pilot_learning_gain,
        fix_list: fixList,
        go_no_go_recommendation: analysis.pilot_recommendation,
        go_no_go_rationale: hasHumanPilot
          ? `Server calculated pilot learning gain of +${analysis.pilot_learning_gain} points (pre ${input.pilot_results?.avg_pre_score} -> post ${input.pilot_results?.avg_post_score}), completion ${input.pilot_results?.completion_pct}%, satisfaction ${input.pilot_results?.satisfaction_pct}%. Recommendation: ${analysis.pilot_recommendation?.toUpperCase()} after completing ${fixList.length} logged fix(es) prior to Gate 3 human launch sign-off.`
          : 'Pending human-entered pilot results — no Go/No-Go decision can be estimated without real pilot data.',
        captions_listed: input.captions_listed,
        alt_text_listed: input.alt_text_listed,
        sources_named: input.sme_sources.filter((s) => s.trim().length > 0),
        sme_fact_check_status: analysis.sme_fact_check_status,
        sme_fact_check_confirmed_by_human: input.sme_fact_check_confirmed,
        ai_content_review_flag: analysis.ai_content_review_flag,
        kpi_citations: kpiCitations,
      },
    });
  }

  return {
    task_id: task.task_id,
    worker_id: 'W03',
    status:
      !analysis.quality_passed ||
      (input.stage === 'stage_c_pilot' && !input.pilot_results?.entered_by_human)
        ? 'partial'
        : 'complete',
    findings,
    deliverables,
    escalations: [],
    missing_data: missingData,
    assumptions: [
      analysis.ai_content_review_flag,
      `SME fact check status: ${analysis.sme_fact_check_status}.`,
      'Effort hours and pilot learning gains are calculated exclusively in server code.',
    ],
    questions,
  };
}

interface W03GeminiNarrative {
  executive_summary: string;
  transfer_plan_note: string;
  deliverable_notes: Array<{
    type: string;
    summary: string;
  }>;
  additional_questions: string[];
}

const W03_GEMINI_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    executive_summary: { type: Type.STRING },
    transfer_plan_note: { type: Type.STRING },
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
  required: [
    'executive_summary',
    'transfer_plan_note',
    'deliverable_notes',
    'additional_questions',
  ],
};

function isTransientGeminiError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return /\b(503|429|UNAVAILABLE|RESOURCE_EXHAUSTED|high demand|overloaded)\b/i.test(msg);
}

async function generateW03NarrativeWithGemini(params: {
  modelName: string;
  task: TaskEnvelope;
  input: W03InputPayload;
  analysis: W03ServerAnalysis;
}): Promise<W03GeminiNarrative> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured on the server. Set GEMINI_API_KEY or run W03 in Demo mode.'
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
    'Prepare concise instructional-design commentary for Worker W03 using ONLY the verified server-calculated analysis below.',
    'Do NOT recalculate effort hours, practice percentages, or pilot gains.',
    'Do NOT recommend learning styles; reinforce UDL/WCAG, Mayer, and retrieval/spaced practice.',
    'Do NOT invent missing assessments or override Gate 2 blocks. Never include personal contact data or HR decisions.',
    '',
    'M0 TASK ENVELOPE:',
    JSON.stringify(params.task, null, 2),
    '',
    'COURSE DESIGN INPUTS (Fictional sample data):',
    JSON.stringify(params.input, null, 2),
    '',
    'SERVER-CALCULATED W03 ANALYSIS (SOURCE OF TRUTH):',
    JSON.stringify(params.analysis, null, 2),
  ].join('\n');

  let lastError: unknown;
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try {
      const response = await ai.models.generateContent({
        model: params.modelName,
        contents: userPrompt,
        config: {
          systemInstruction: W03_SYSTEM_INSTRUCTION,
          responseMimeType: 'application/json',
          responseSchema: W03_GEMINI_SCHEMA,
          temperature: 0.2,
        },
      });
      const text = response.text?.trim();
      if (!text) {
        throw new Error('Gemini returned an empty response for Worker W03.');
      }
      return JSON.parse(text) as W03GeminiNarrative;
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

export async function runWorkerW03(params: {
  task: TaskEnvelope;
  input: W03InputPayload;
  duties: DutyRecord[];
  snapshot: AnalyticsSnapshot | null;
  demoMode: boolean;
  modelName: string;
  effortRates?: W03EffortRateTable;
}): Promise<{
  result: ResultEnvelope;
  analysis: W03ServerAnalysis;
  mode_used: 'demo_saved' | 'live_gemini';
  model_name: string;
}> {
  const rates = params.effortRates ?? BASELINE_W03_EFFORT_RATES;
  const analysis = computeW03DeterministicAnalysis(params.input, rates);
  const baseResult = buildDeterministicW03Result(
    params.task,
    params.input,
    analysis,
    params.duties,
    params.snapshot
  );

  if (params.demoMode) {
    return {
      result: baseResult,
      analysis,
      mode_used: 'demo_saved',
      model_name: params.modelName,
    };
  }

  // Live Gemini execution: enrich narrative while preserving all code-enforced gates,
  // effort estimates, quality checks, SME pending flag, and AI human-review flags.
  const narrative = await generateW03NarrativeWithGemini({
    modelName: params.modelName,
    task: params.task,
    input: params.input,
    analysis,
  });

  const noteByType = new Map(
    (narrative.deliverable_notes ?? []).map((n) => [n.type, n.summary])
  );

  const enrichedDeliverables = baseResult.deliverables.map((del) => {
    const geminiNote = noteByType.get(del.type);
    return {
      ...del,
      content: {
        ...del.content,
        gemini_summary: geminiNote || narrative.executive_summary,
        ...(del.type === 'design_document' && narrative.transfer_plan_note
          ? { gemini_transfer_note: narrative.transfer_plan_note }
          : {}),
      },
    };
  });

  const mergedQuestions = [...baseResult.questions];
  for (const q of narrative.additional_questions ?? []) {
    if (
      typeof q === 'string' &&
      q.trim().length > 5 &&
      !mergedQuestions.some((existing) => existing.toLowerCase() === q.trim().toLowerCase())
    ) {
      mergedQuestions.push(q.trim());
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
 * Helper used by M0 dispatchLoop when invoking W03 on Stage 2 / Stage 3 / Stage 4 / pilot triggers.
 */
export function buildDefaultW03InputFromDataset(
  _dataset: OperationalDataset,
  _snapshot: AnalyticsSnapshot | null,
  trigger: string,
  note?: string
): W03InputPayload {
  if (trigger === 'new_programme_stage_3') {
    const base = structuredClone(
      W03_SAMPLE_PRESETS.find((p) => p.id === 'stage_b_after_gate2')!.payload
    );
    if (note && note.trim()) {
      base.stakeholder_request_notes = `${base.stakeholder_request_notes} Note: ${note.trim()}`;
    }
    return base;
  }

  if (trigger === 'new_programme_stage_4' || trigger === 'pilot_or_session_results') {
    const base = structuredClone(
      W03_SAMPLE_PRESETS.find((p) => p.id === 'stage_c_pilot_review')!.payload
    );
    if (note && note.trim()) {
      base.stakeholder_request_notes = `${base.stakeholder_request_notes} Note: ${note.trim()}`;
    }
    return base;
  }

  const base = structuredClone(
    W03_SAMPLE_PRESETS.find((p) => p.id === 'stage_a_design_doc')!.payload
  );
  if (note && note.trim()) {
    base.stakeholder_request_notes = `${base.stakeholder_request_notes} Note: ${note.trim()}`;
  }
  return base;
}
