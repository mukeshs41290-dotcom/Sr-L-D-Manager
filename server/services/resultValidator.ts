import type {
  DutyRecord,
  KpiResult,
  ResultEnvelope,
  TaskEnvelope,
} from '../../shared/types.ts';
import { APPROVAL_LEVELS, DUTY_MODES } from '../../shared/types.ts';

const EMAIL_PATTERN = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
const ISO_DATE_PATTERN =
  /\b\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z)?\b/g;
const PHONE_CANDIDATE_PATTERN =
  /(?:\+\d{1,3}[\s.-]?)?(?:\(\d{2,4}\)|\d{2,4})[\s.-]?\d{3,4}[\s.-]?\d{3,4}\b/g;
const PROHIBITED_DECISION_PATTERN =
  /\b(recommend(?:s|ed|ing)?\s+(?:hiring|firing|dismissal|termination|promotion|pay rise|salary increase|bonus|disciplinary)|should\s+be\s+(?:fired|promoted|disciplined|hired|given a raise)|performance\s+rating\s+of)\b/i;

function containsPhoneNumber(text: string): boolean {
  const withoutDates = text.replace(ISO_DATE_PATTERN, ' ');
  const matches = withoutDates.match(PHONE_CANDIDATE_PATTERN);
  if (!matches) return false;
  return matches.some((m) => m.replace(/\D/g, '').length >= 10);
}

export interface ResultValidationOutcome {
  valid: boolean;
  errors: string[];
}

/**
 * Code-enforced ACCEPT ONLY IF validation for worker ResultEnvelopes:
 * 1. IDs match (task_id, worker_id)
 * 2. Duty belongs to the worker (verified against Duty Register)
 * 3. KPI numbers referenced equal S2 numbers
 * 4. Evidence, owner, due date and approval level exist
 * 5. Approval level matches the duty register (or documented deliverable override: D23 sharing L1, D31 changes L2)
 * 6. No unmasked personal data or prohibited hiring/pay/promotion/discipline decision
 */
export function validateResultEnvelope(
  task: TaskEnvelope,
  result: ResultEnvelope | null,
  duties: DutyRecord[],
  s2Kpis: KpiResult[]
): ResultValidationOutcome {
  const errors: string[] = [];

  if (!result || typeof result !== 'object') {
    return { valid: false, errors: ['Worker returned empty or non-object result.'] };
  }

  // 1. IDs match
  if (result.task_id !== task.task_id) {
    errors.push(
      `task_id mismatch: expected "${task.task_id}", got "${String(result.task_id)}".`
    );
  }
  if (result.worker_id !== task.worker_id) {
    errors.push(
      `worker_id mismatch: expected "${task.worker_id}", got "${String(result.worker_id)}".`
    );
  }

  if (!['complete', 'partial', 'blocked'].includes(result.status)) {
    errors.push(`Invalid result status "${String(result.status)}".`);
  }

  if (!Array.isArray(result.findings) || !Array.isArray(result.deliverables)) {
    errors.push('findings and deliverables must both be arrays.');
    return { valid: false, errors };
  }

  // 4. Evidence required on non-blocked outputs (and every finding must carry evidence)
  if (result.status !== 'blocked' && result.findings.length === 0) {
    errors.push('Output rejected: at least one finding with evidence is required.');
  }

  for (let i = 0; i < result.findings.length; i += 1) {
    const f = result.findings[i];
    if (!f || typeof f.evidence !== 'string' || f.evidence.trim().length < 5) {
      errors.push(`Finding #${i + 1} rejected: missing evidence.`);
    }
    if (!f || typeof f.likely_cause !== 'string' || f.likely_cause.trim().length < 3) {
      errors.push(`Finding #${i + 1} rejected: missing likely_cause hypothesis.`);
    }
    if (!f || !['low', 'medium', 'high'].includes(f.confidence)) {
      errors.push(`Finding #${i + 1} rejected: confidence must be low, medium, or high.`);
    }
  }

  const dutyById = new Map(duties.map((d) => [d.id, d]));
  const isQualityReviewer = task.worker_id === 'W11';

  for (let i = 0; i < result.deliverables.length; i += 1) {
    const d = result.deliverables[i];
    const label = `Deliverable #${i + 1} (${d?.duty_id ?? 'unknown'})`;

    if (!d.owner || typeof d.owner !== 'string' || d.owner.trim().length === 0) {
      errors.push(`${label}: missing owner.`);
    }
    if (!d.due_date || typeof d.due_date !== 'string' || d.due_date.trim().length === 0) {
      errors.push(`${label}: missing due_date.`);
    }
    if (!d.approval_level || !(APPROVAL_LEVELS as string[]).includes(d.approval_level)) {
      errors.push(`${label}: missing or invalid approval_level.`);
    }
    if (!d.mode || !(DUTY_MODES as string[]).includes(d.mode)) {
      errors.push(`${label}: missing or invalid mode.`);
    }
    if (!d.framework || d.framework.trim().length < 2 || !d.why_framework || d.why_framework.trim().length < 5) {
      errors.push(`${label}: must name framework and why_framework.`);
    }

    if (!isQualityReviewer) {
      const regDuty = dutyById.get(d.duty_id);
      if (!regDuty) {
        errors.push(`${label}: duty_id "${d.duty_id}" is not in the duty register.`);
      } else {
        if (regDuty.owner !== task.worker_id) {
          errors.push(
            `${label}: duty "${d.duty_id}" belongs to ${regDuty.owner}, not ${task.worker_id}.`
          );
        }
        // Approval level must match duty register, or documented deliverable override:
        // D23 (L0 draft, sharing needs L1); D31 (L0 audit, changes need L2); Gate 3 mandatory launch L2.
        const allowedLevels = new Set<string>([regDuty.level]);
        if (d.duty_id === 'D23') allowedLevels.add('L1');
        if (d.duty_id === 'D31') allowedLevels.add('L2');
        if (d.duty_id === 'D29' || d.duty_id === 'D30') allowedLevels.add('L1');
        if (task.trigger === 'new_programme_stage_4' && d.duty_id === 'D12') {
          allowedLevels.add('L2');
        }
        if (!allowedLevels.has(d.approval_level)) {
          errors.push(
            `${label}: approval_level "${d.approval_level}" does not match duty register level "${regDuty.level}".`
          );
        }
      }
    }
  }

  // 3. Verify any structured kpi_citations inside deliverable content match S2 numbers
  const s2Map = new Map(s2Kpis.map((k) => [k.id, k]));
  for (const d of result.deliverables) {
    const cited = d.content?.kpi_citations;
    if (Array.isArray(cited)) {
      for (const item of cited) {
        if (
          item &&
          typeof item === 'object' &&
          typeof (item as { kpi_id?: unknown }).kpi_id === 'string'
        ) {
          const cid = (item as { kpi_id: string }).kpi_id;
          const citedActual = (item as { actual?: unknown }).actual;
          const s2 = s2Map.get(cid);
          if (!s2) {
            errors.push(`Cited KPI "${cid}" does not exist in S2.`);
          } else if (
            typeof citedActual === 'number' &&
            s2.actual !== null &&
            Math.abs(citedActual - s2.actual) > 0.01
          ) {
            errors.push(
              `KPI mismatch for ${cid}: worker cited ${citedActual} but S2 calculated ${s2.actual}.`
            );
          }
        }
      }
    }
  }

  // 6. Scan serialized text for unmasked personal data or prohibited HR decisions
  const serialized = JSON.stringify({
    findings: result.findings,
    deliverables: result.deliverables,
    assumptions: result.assumptions,
    questions: result.questions,
  });

  if (EMAIL_PATTERN.test(serialized) || containsPhoneNumber(serialized)) {
    errors.push(
      'Output rejected: unmasked personal contact data detected (people must appear as IDs only).'
    );
  }

  if (PROHIBITED_DECISION_PATTERN.test(serialized)) {
    errors.push(
      'Output rejected: prohibited hiring, pay, promotion, rating, or disciplinary recommendation detected.'
    );
  }

  // 6b. Enforce W02 limit: never assign a person's competency level (must be entered_by_human)
  for (const d of result.deliverables) {
    if (d.type === 'skills_matrix' && Array.isArray(d.content?.rows)) {
      for (const row of d.content.rows as Array<Record<string, unknown>>) {
        if (
          row &&
          typeof row.assessed_level === 'number' &&
          row.entered_by_human !== true
        ) {
          errors.push(
            `Output rejected: skills_matrix row for ${String(row.person_id ?? 'person')} assigns an assessed_level without entered_by_human=true (agents must never assign a person's level).`
          );
        }
      }
    }
  }

  // 6c. Enforce W03 countable quality checks and Gate 2 gate in code
  const W03_POST_GATE2_TYPES = new Set([
    'lesson_plan',
    'storyboard',
    'assessments',
    'facilitator_guide',
    'learner_workbook',
    'job_aid',
    'spaced_follow_ups',
    'pilot_plan',
  ]);

  if (task.worker_id === 'W03') {
    for (const d of result.deliverables) {
      const content = d.content ?? {};

      // Gate 2 check: Stage B / Stage C deliverables cannot be emitted unless gate2_approved === true
      if (W03_POST_GATE2_TYPES.has(d.type) && content.gate2_approved !== true) {
        errors.push(
          `Output rejected (W03 Gate 2): deliverable "${d.type}" cannot be produced before Gate 2 approval.`
        );
      }

      // AI-written content must be marked for human review
      if (
        typeof content.ai_content_review_flag !== 'string' ||
        content.ai_content_review_flag.trim().length < 5
      ) {
        errors.push(
          `Output rejected (W03 quality check): "${d.type}" must mark AI-written content for human review.`
        );
      }

      // Captions and alt text must be listed
      if (content.captions_listed !== true || content.alt_text_listed !== true) {
        errors.push(
          `Output rejected (W03 quality check): "${d.type}" must list captions and alt text (UDL/WCAG).`
        );
      }

      // Sources must be named
      if (
        !Array.isArray(content.sources_named) ||
        content.sources_named.length === 0
      ) {
        errors.push(
          `Output rejected (W03 quality check): "${d.type}" must list named subject expert sources.`
        );
      }

      // Expert fact check must be pending unless explicitly confirmed by a human
      if (
        content.sme_fact_check_status !== 'pending' &&
        content.sme_fact_check_confirmed_by_human !== true
      ) {
        errors.push(
          `Output rejected (W03 quality check): "${d.type}" must mark expert fact check as pending until a human confirms.`
        );
      }

      // Objective-to-activity & objective-to-assessment mapping + >= 50% practice minutes
      if (d.type === 'design_document' || d.type === 'lesson_plan') {
        const objectives = Array.isArray(content.objectives)
          ? (content.objectives as Array<Record<string, unknown>>)
          : [];
        const modules = Array.isArray(content.modules)
          ? (content.modules as Array<Record<string, unknown>>)
          : [];

        if (objectives.length === 0) {
          errors.push(
            `Output rejected (W03 quality check): "${d.type}" has no ABCD objectives.`
          );
        }

        const mappedIds = new Set<string>();
        let totalMin = 0;
        let practiceMin = 0;
        for (const m of modules) {
          const t = Math.max(0, Number(m?.total_minutes) || 0);
          const p = Math.min(t, Math.max(0, Number(m?.practice_feedback_minutes) || 0));
          totalMin += t;
          practiceMin += p;
          if (Array.isArray(m?.mapped_objective_ids)) {
            for (const oid of m.mapped_objective_ids) {
              if (typeof oid === 'string' && oid.trim()) mappedIds.add(oid.trim());
            }
          }
        }

        const assessmentByObj = new Map<string, string>();
        if (Array.isArray(content.assessment_per_objective)) {
          for (const item of content.assessment_per_objective as Array<Record<string, unknown>>) {
            if (typeof item?.objective_id === 'string') {
              assessmentByObj.set(
                item.objective_id,
                typeof item.assessment_method === 'string' ? item.assessment_method.trim() : ''
              );
            }
          }
        }

        for (const obj of objectives) {
          const oid = String(obj?.objective_id ?? 'unknown');
          const method =
            assessmentByObj.get(oid) ??
            (typeof obj?.assessment_method === 'string' ? obj.assessment_method.trim() : '');
          if (method.length < 3) {
            errors.push(
              `Output rejected (W03 quality check): objective ${oid} has no linked assessment.`
            );
          }
          if (!mappedIds.has(oid)) {
            errors.push(
              `Output rejected (W03 quality check): objective ${oid} does not map to a module activity.`
            );
          }
        }

        const pct = totalMin > 0 ? Math.round((practiceMin / totalMin) * 1000) / 10 : 0;
        if (totalMin <= 0 || pct < 50) {
          errors.push(
            `Output rejected (W03 quality check): practice and feedback is ${pct}% of session minutes (minimum required is 50%).`
          );
        }
      }
    }
  }

  // 6d. Enforce W04 delivery limits in code
  if (task.worker_id === 'W04') {
    const TRAINER_VERDICT_TEXT_PATTERN =
      /\btrainer\s+T-\d{2,3}\s+(?:is\s+)?(?:certified|passed|failed)\b/i;

    if (TRAINER_VERDICT_TEXT_PATTERN.test(serialized)) {
      errors.push(
        'Output rejected (W04 limit): W04 must never certify, pass, or fail a trainer; list evidence for a human.'
      );
    }

    const REQUIRED_READINESS_KEYS = [
      'nominations',
      'manager_brief',
      'pre_assessment',
      'room',
      'technology',
      'materials',
    ] as const;

    const OBSERVATION_DIMS = [
      'preparation',
      'objectives',
      'content_accuracy',
      'questioning',
      'practice',
      'inclusion',
      'time_control',
      'learning_check',
    ] as const;

    for (const d of result.deliverables) {
      const content = d.content ?? {};

      // Never certify, pass, or fail a trainer via structured fields
      if (content.trainer_certified === true) {
        errors.push(
          `Output rejected (W04 limit): "${d.type}" sets trainer_certified=true; only a human may certify a trainer.`
        );
      }
      if (
        typeof content.trainer_verdict === 'string' &&
        ['pass', 'fail', 'certified', 'passed', 'failed'].includes(
          content.trainer_verdict.toLowerCase()
        )
      ) {
        errors.push(
          `Output rejected (W04 limit): "${d.type}" sets trainer_verdict="${content.trainer_verdict}"; W04 must never pass, fail, or certify a trainer.`
        );
      }

      // Session missing materials (or any readiness checklist item) must NOT be marked ready
      if (d.type === 'session_run_sheet') {
        const checklist = content.readiness_checklist as
          | Record<string, unknown>
          | undefined;
        const missingKeys = REQUIRED_READINESS_KEYS.filter(
          (k) => !checklist || checklist[k] !== true
        );
        if (content.readiness_status === 'ready' && missingKeys.length > 0) {
          errors.push(
            `Output rejected (W04 readiness): session_run_sheet marked "ready" while missing [${missingKeys.join(', ')}].`
          );
        }
      }

      // Observation entries must be human-entered with integer scores 1..4
      if (d.type === 'observation_form' && Array.isArray(content.entries)) {
        for (const entry of content.entries as Array<Record<string, unknown>>) {
          if (!entry || entry.entered_by_human !== true) {
            errors.push(
              `Output rejected (W04 observation): observation entry ${String(entry?.observation_id ?? 'unknown')} lacks entered_by_human=true.`
            );
          }
          const scores = entry?.scores as Record<string, unknown> | undefined;
          for (const dim of OBSERVATION_DIMS) {
            const val = Number(scores?.[dim]);
            if (!Number.isInteger(val) || val < 1 || val > 4) {
              errors.push(
                `Output rejected (W04 observation): invalid score for "${dim}" (must be integer 1–4).`
              );
            }
          }
        }
      }

      // Below-target L01 or L02 must produce actions with named owner and due_date
      if (d.type === 'attendance_and_delivery_exceptions') {
        const s2L01 = content.s2_l01 as { below_target?: boolean } | undefined;
        const s2L02 = content.s2_l02 as { below_target?: boolean } | undefined;
        if (s2L01?.below_target === true || s2L02?.below_target === true) {
          const actions = Array.isArray(content.actions)
            ? (content.actions as Array<Record<string, unknown>>)
            : [];
          if (actions.length === 0) {
            errors.push(
              'Output rejected (W04 exceptions): attendance or plan delivery is below target but no recovery actions were provided.'
            );
          } else {
            for (const act of actions) {
              if (
                typeof act?.owner !== 'string' ||
                act.owner.trim().length < 2 ||
                typeof act?.due_date !== 'string' ||
                act.due_date.trim().length < 8
              ) {
                errors.push(
                  'Output rejected (W04 exceptions): every below-target action must specify both an owner and a due_date.'
                );
              }
            }
          }
        }
      }
    }
  }

  // 6e. Enforce W05 LMS & learning technology limits in code
  if (task.worker_id === 'W05') {
    const hasL3 = result.escalations.some((e) => e.level === 'L3');
    if (hasL3) {
      if (result.status !== 'blocked') {
        errors.push(
          'Output rejected (W05 L3): privacy/security L3 escalation must set status="blocked".'
        );
      }
      if (result.deliverables.length > 0) {
        errors.push(
          'Output rejected (W05 L3): privacy/security L3 escalation must take NO action (deliverables must be empty).'
        );
      }
      if (result.escalations.some((e) => e.level === 'L3' && e.action_taken !== 'none')) {
        errors.push(
          'Output rejected (W05 L3): L3 escalation must record action_taken="none".'
        );
      }
    }

    for (const d of result.deliverables) {
      const content = d.content ?? {};

      // Course without pass mark or QA checks cannot be marked publish_ready
      if (d.type === 'course_publishing_sheet') {
        const passMark = content.pass_mark;
        const dm = content.desktop_and_mobile_test as
          | { desktop_test_passed?: boolean; mobile_test_passed?: boolean }
          | undefined;
        const rpt = content.reporting_check as
          | { reporting_check_passed?: boolean }
          | undefined;
        const missingPassMark =
          passMark === null ||
          passMark === undefined ||
          typeof passMark !== 'number' ||
          !Number.isFinite(passMark) ||
          passMark <= 0;
        const qaIncomplete =
          dm?.desktop_test_passed !== true ||
          dm?.mobile_test_passed !== true ||
          rpt?.reporting_check_passed !== true;

        if (content.publish_ready === true && (missingPassMark || qaIncomplete)) {
          errors.push(
            'Output rejected (W05 publishing): course_publishing_sheet cannot be marked publish_ready when pass_mark or desktop/mobile/reporting checks are missing.'
          );
        }
      }

      // Exception list entries must have owner and ISO due_date
      if (d.type === 'exception_list' && Array.isArray(content.exceptions)) {
        for (const exc of content.exceptions as Array<Record<string, unknown>>) {
          if (
            typeof exc?.owner !== 'string' ||
            exc.owner.trim().length < 2 ||
            typeof exc?.due_date !== 'string' ||
            !/^\d{4}-\d{2}-\d{2}$/.test(exc.due_date)
          ) {
            errors.push(
              `Output rejected (W05 exceptions): exception ${String(exc?.exception_id ?? 'unknown')} must specify both an owner and an ISO due_date.`
            );
          }
        }
      }

      // AI tool register entries must list use, data, risk, human_check
      if (d.type === 'ai_tool_register' && Array.isArray(content.tools)) {
        for (const tool of content.tools as Array<Record<string, unknown>>) {
          for (const field of ['use', 'data', 'risk', 'human_check'] as const) {
            if (
              typeof tool?.[field] !== 'string' ||
              (tool[field] as string).trim().length < 3
            ) {
              errors.push(
                `Output rejected (W05 ai_tool_register): tool ${String(tool?.tool_name ?? 'unknown')} is missing "${field}".`
              );
            }
          }
        }
      }
    }
  }

  // 6f. Enforce W06 measurement & analytics limits in code
  if (task.worker_id === 'W06') {
    const CAUSAL_CLAIM_PATTERN =
      /\b(?:caused\s+by\s+(?:the\s+)?training|training\s+caused|programme\s+caused|directly\s+caused\s+the\s+(?:improvement|lift|gain|increase))\b/i;

    for (const d of result.deliverables) {
      const content = d.content ?? {};

      // Test 1: ROI without isolation method MUST be blocked
      if (d.type === 'roi_note') {
        const isolation =
          typeof content.isolation_method === 'string'
            ? content.isolation_method.trim()
            : '';
        if (!isolation) {
          if (
            content.roi_status !== 'blocked' ||
            (content.roi_pct !== null && content.roi_pct !== undefined)
          ) {
            errors.push(
              'Output rejected (W06 ROI): roi_note without an isolation_method MUST be blocked with roi_pct=null.'
            );
          }
        }
      }

      // Test 2: Improvement without comparison group must NEVER say "caused by training"
      if (d.type === 'level_1_to_4_report') {
        const hasComparison = content.has_comparison_group === true;
        if (!hasComparison) {
          const reportText = JSON.stringify(content);
          if (CAUSAL_CLAIM_PATTERN.test(reportText)) {
            errors.push(
              'Output rejected (W06 attribution): without a comparison group, say "associated with", never "caused by training".'
            );
          }
          if (!/\bassociated\s+with\b/i.test(reportText)) {
            errors.push(
              'Output rejected (W06 attribution): level_1_to_4_report without a comparison group must state "associated with".'
            );
          }
        }

        // Test 3: Small samples must be flagged explicitly
        const threshold =
          typeof content.small_sample_threshold === 'number' &&
          content.small_sample_threshold > 0
            ? content.small_sample_threshold
            : 15;
        const l1n = (content.level_1_reaction as { sample_size?: number | null } | undefined)
          ?.sample_size;
        const l2n = (content.level_2_learning as { sample_size?: number | null } | undefined)
          ?.sample_size;
        const l3n = (content.level_3_behaviour as { sample_size?: number | null } | undefined)
          ?.sample_size;
        const hasAnySmall = [l1n, l2n, l3n].some(
          (n) => typeof n === 'number' && n > 0 && n < threshold
        );
        const flags = Array.isArray(content.small_sample_flags)
          ? content.small_sample_flags
          : [];
        if (hasAnySmall && flags.length === 0) {
          errors.push(
            `Output rejected (W06 small sample): sample below threshold (n < ${threshold}) must be flagged in small_sample_flags.`
          );
        }
      }

      // Reporting pack must include all 4 cadences
      if (d.type === 'reporting_pack') {
        for (const cadence of [
          'weekly_update',
          'monthly_dashboard',
          'quarterly_review',
          'annual_report',
        ] as const) {
          if (!content[cadence] || typeof content[cadence] !== 'object') {
            errors.push(
              `Output rejected (W06 reporting_pack): missing required "${cadence}" section.`
            );
          }
        }
      }
    }

    // Also block causal wording anywhere in result findings/deliverables if no comparison group
    const l14 = result.deliverables.find((d) => d.type === 'level_1_to_4_report');
    if (l14 && l14.content?.has_comparison_group === false) {
      if (CAUSAL_CLAIM_PATTERN.test(serialized)) {
        errors.push(
          'Output rejected (W06 attribution): envelope contains causal claim without a comparison group.'
        );
      }
    }
  }

  // 6g. Enforce W07 leadership & talent limits in code
  if (task.worker_id === 'W07') {
    const hasL3 = result.escalations.some((e) => e.level === 'L3');
    if (hasL3) {
      if (result.status !== 'blocked') {
        errors.push(
          'Output rejected (W07 L3): grievance/misconduct L3 escalation must set status="blocked".'
        );
      }
      if (result.deliverables.length > 0) {
        errors.push(
          'Output rejected (W07 L3): grievance/misconduct L3 escalation must take NO action (deliverables must be empty).'
        );
      }
      if (result.escalations.some((e) => e.level === 'L3' && e.action_taken !== 'none')) {
        errors.push(
          'Output rejected (W07 L3): L3 escalation must record action_taken="none".'
        );
      }
    }

    const W07_FORBIDDEN_VERDICT_PATTERN =
      /\b(?:recommend\s+promoting\s+P\d+|P\d+\s+should\s+be\s+promoted|P\d+\s+is\s+ready\s+for\s+promotion|placed\s+P\d+\s+(?:in|on)\s+(?:the\s+)?9-?box|ranked\s+P\d+\s+#?\d|performance\s+rating\s+for\s+P\d+\s*:\s*\d)\b/i;

    if (W07_FORBIDDEN_VERDICT_PATTERN.test(serialized)) {
      errors.push(
        'Output rejected (W07 limit): W07 must never rank/screen people, rate performance, place on a 9-box, declare someone ready, or recommend promotion.'
      );
    }

    for (const d of result.deliverables) {
      const content = d.content ?? {};

      // Test 2: A development plan without observable_evidence FAILS
      if (d.type === 'development_plan') {
        const obs =
          typeof content.observable_evidence === 'string'
            ? content.observable_evidence.trim()
            : '';
        if (obs.length < 5) {
          errors.push(
            'Output rejected (W07 limit): development_plan without observable_evidence fails.'
          );
        }
      }

      // Test 3 & L2 check: Succession pack must be L2 and flag any critical role with 0 human-entered successors
      if (d.type === 'succession_pack') {
        if (d.approval_level !== 'L2') {
          errors.push(
            'Output rejected (W07 level): succession_pack must carry approval_level="L2".'
          );
        }
        const roles = Array.isArray(content.roles)
          ? (content.roles as Array<Record<string, unknown>>)
          : [];
        for (const r of roles) {
          const candidates = Array.isArray(r?.named_candidates_entered_by_humans)
            ? r.named_candidates_entered_by_humans
            : [];
          if (candidates.length === 0 && r?.no_successor_flagged !== true) {
            errors.push(
              `Output rejected (W07 succession): critical role ${String(r?.role_id ?? 'unknown')} has no successor and must be flagged (no_successor_flagged=true).`
            );
          }
          if (r?.agent_declared_ready === true || r?.agent_nine_box_placement) {
            errors.push(
              `Output rejected (W07 limit): succession_pack must never declare readiness or place candidates on a 9-box.`
            );
          }
        }
      }
    }
  }

  // 6h. Enforce W08 L&D team leadership limits in code
  if (task.worker_id === 'W08') {
    const hasL3 = result.escalations.some((e) => e.level === 'L3');
    if (hasL3) {
      if (result.status !== 'blocked') {
        errors.push(
          'Output rejected (W08 L3): grievance/misconduct/wellbeing L3 escalation must set status="blocked".'
        );
      }
      if (result.deliverables.length > 0) {
        errors.push(
          'Output rejected (W08 L3): L3 escalation must take NO action (deliverables must be empty).'
        );
      }
      if (
        result.escalations.some(
          (e) => e.level === 'L3' && e.action_taken !== 'none'
        )
      ) {
        errors.push(
          'Output rejected (W08 L3): L3 escalation must record action_taken="none".'
        );
      }
    }

    const W08_FORBIDDEN_PROFILING_PATTERN =
      /\b(?:performance\s+rating\s*(?:for\s+TM-\d+)?\s*[:=]\s*\d|rated\s+TM-\d+\s+\d\s*\/\s*5|mbti\s+type\s*:|disc\s+profile\s*:|sentiment\s+score\s*:|mood\s+profile\s*:|personality\s+type\s*:)\b/i;

    if (W08_FORBIDDEN_PROFILING_PATTERN.test(serialized)) {
      errors.push(
        'Output rejected (W08 limit): W08 must never generate performance ratings, personality profiles, or sentiment profiles.'
      );
    }

    const MULTI_OWNER_RE = /[,/&;]|\band\b/i;
    const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

    for (const d of result.deliverables) {
      const content = d.content ?? {};
      if (d.approval_level !== 'L1') {
        errors.push(
          `Output rejected (W08 level): deliverable "${d.type}" must carry approval_level="L1".`
        );
      }

      // Test 3: Every task in work_allocation must have exactly one owner and valid ISO due_date
      if (d.type === 'work_allocation') {
        const tasks = Array.isArray(content.tasks)
          ? (content.tasks as Array<Record<string, unknown>>)
          : [];
        for (const t of tasks) {
          const owner =
            typeof t?.owner_id === 'string' ? t.owner_id.trim() : '';
          const due =
            typeof t?.due_date === 'string' ? t.due_date.trim() : '';
          if (!owner || MULTI_OWNER_RE.test(owner)) {
            errors.push(
              `Output rejected (W08 work_allocation): task ${String(t?.task_id ?? 'unknown')} must have exactly ONE owner (got "${owner || 'blank'}").`
            );
          }
          if (!due || !ISO_DATE_RE.test(due)) {
            errors.push(
              `Output rejected (W08 work_allocation): task ${String(t?.task_id ?? 'unknown')} must have a valid ISO due_date (YYYY-MM-DD).`
            );
          }
        }
      }

      // Test 1: Any member > 100% capacity MUST be flagged and paired with reallocation_options
      if (d.type === 'capacity_view') {
        const members = Array.isArray(content.members)
          ? (content.members as Array<Record<string, unknown>>)
          : [];
        const overMembers = members.filter(
          (m) => typeof m?.capacity_pct === 'number' && m.capacity_pct > 100
        );
        for (const m of overMembers) {
          if (m?.over_capacity !== true) {
            errors.push(
              `Output rejected (W08 capacity): member ${String(m?.member_id ?? 'unknown')} at ${String(m?.capacity_pct)}% must be flagged with over_capacity=true.`
            );
          }
        }
        const realloc = Array.isArray(content.reallocation_options)
          ? content.reallocation_options
          : [];
        if (overMembers.length > 0 && realloc.length === 0) {
          errors.push(
            'Output rejected (W08 capacity): >100% capacity must include concrete reallocation_options.'
          );
        }
      }
    }
  }

  // 6i. Enforce W09 limits and Spec Tests 1–3 in code:
  // - Material overspend L3 -> blocked, 0 deliverables, action_taken='none'
  // - Never approve spend, sign a contract, or contact a vendor
  // - Levels: spend within limits L1; budget (annual_budget), selection (quote_comparison),
  //   contract (content_ownership_check), and over-limit programme_cost_sheet MUST be L2
  // - Test 1: Spend > 110% (e.g. 112%) MUST be RAG 'red' and marked 'explained' or 'unexplained'
  // - Test 2: Quote comparison without valid human-set weights MUST NOT rank vendors and must ask for weights
  // - Test 3: Contract without content ownership terms MUST be flagged (flagged_missing_ownership=true)
  if (task.worker_id === 'W09') {
    const hasL3 =
      Array.isArray(result.escalations) &&
      result.escalations.some((e) => e.level === 'L3');
    if (hasL3) {
      if (result.status !== 'blocked') {
        errors.push(
          'W09 L3 escalation (material overspend) must set result status to "blocked".'
        );
      }
      if (result.deliverables.length > 0) {
        errors.push(
          'W09 L3 escalation must take NO action and emit zero deliverables.'
        );
      }
      for (const esc of result.escalations) {
        if (esc.level === 'L3' && esc.action_taken !== 'none') {
          errors.push(
            'W09 L3 escalation must record action_taken="none" (human only).'
          );
        }
      }
    }

    const W09_PROHIBITED_ACTION_PATTERN =
      /\b(approved\s+the\s+(?:spend|budget|po|purchase\s+order|invoice)|spend\s+(?:is|has\s+been)\s+approved\s+by\s+W09|signed\s+the\s+(?:contract|agreement|sow)|contract\s+(?:is|has\s+been)\s+signed\s+by\s+W09|emailed\s+the\s+(?:vendor|supplier)|contacted\s+the\s+(?:vendor|supplier)|sent\s+(?:the\s+)?(?:po|purchase\s+order|rfp|email)\s+to\s+the\s+(?:vendor|supplier))\b/i;
    if (W09_PROHIBITED_ACTION_PATTERN.test(serialized)) {
      errors.push(
        'W09 limit violated: W09 must never approve spend, sign contracts, or contact vendors.'
      );
    }

    const W09_L2_MANDATORY_TYPES = new Set([
      'annual_budget',
      'quote_comparison',
      'content_ownership_check',
    ]);

    for (const d of result.deliverables) {
      const content = d.content ?? {};

      if (W09_L2_MANDATORY_TYPES.has(d.type) && d.approval_level !== 'L2') {
        errors.push(
          `W09 ${d.type} must have approval_level "L2" (budget, selection, and contracts require Head of L&D approval).`
        );
      }

      if (
        d.type === 'programme_cost_sheet' &&
        content.any_exceeds_l1_limit === true &&
        d.approval_level !== 'L2'
      ) {
        errors.push(
          'W09 programme_cost_sheet exceeding the L1 spend approval limit must have approval_level "L2".'
        );
      }

      // Test 1: Spend > 110% (e.g. 112%) must be red and explained or marked unexplained
      if (d.type === 'monthly_variance') {
        const ytd = content.ytd_summary as
          | {
              ytd_spend_pct?: unknown;
              rag_status?: unknown;
              variance_status?: unknown;
            }
          | undefined;
        if (
          ytd &&
          typeof ytd.ytd_spend_pct === 'number' &&
          ytd.ytd_spend_pct > 110
        ) {
          if (ytd.rag_status !== 'red') {
            errors.push(
              `W09 monthly_variance YTD spend ${ytd.ytd_spend_pct}% (>110%) must be flagged rag_status="red".`
            );
          }
          if (
            ytd.variance_status !== 'explained' &&
            ytd.variance_status !== 'unexplained'
          ) {
            errors.push(
              `W09 monthly_variance YTD spend ${ytd.ytd_spend_pct}% must be explicitly marked "explained" or "unexplained".`
            );
          }
        }
        const rows = Array.isArray(content.rows)
          ? (content.rows as Array<Record<string, unknown>>)
          : [];
        for (const r of rows) {
          if (typeof r.spend_pct === 'number' && r.spend_pct > 110) {
            if (r.rag_status !== 'red') {
              errors.push(
                `W09 monthly_variance row ${String(r.month ?? '')} at ${r.spend_pct}% must be rag_status="red".`
              );
            }
            if (
              r.variance_status !== 'explained' &&
              r.variance_status !== 'unexplained'
            ) {
              errors.push(
                `W09 monthly_variance row ${String(r.month ?? '')} at ${r.spend_pct}% must be marked "explained" or "unexplained".`
              );
            }
          }
        }
      }

      // Test 2: Quote comparison without valid human-set weights must block scoring and ask for weights
      if (d.type === 'quote_comparison' && content.weights_valid === false) {
        const quotes = Array.isArray(content.quotes)
          ? (content.quotes as Array<Record<string, unknown>>)
          : [];
        for (const q of quotes) {
          if (typeof q.weighted_total === 'number' || typeof q.rank === 'number') {
            errors.push(
              `W09 quote_comparison assigned weighted_total/rank to ${String(q.vendor_id ?? 'vendor')} without valid human-set weights.`
            );
          }
        }
        const asksForWeights =
          result.questions.some((q) => /weight/i.test(q)) ||
          result.missing_data.some((m) => /weight/i.test(`${m.field} ${m.reason}`));
        if (!asksForWeights) {
          errors.push(
            'W09 quote_comparison without valid weights must explicitly ask a human for weights in questions or missing_data.'
          );
        }
      }

      // Test 3: Contract without content ownership terms must be flagged
      if (d.type === 'content_ownership_check') {
        const contracts = Array.isArray(content.contracts)
          ? (content.contracts as Array<Record<string, unknown>>)
          : [];
        for (const c of contracts) {
          if (
            c.content_ownership_terms_present === false &&
            c.flagged_missing_ownership !== true
          ) {
            errors.push(
              `W09 content_ownership_check failed to flag contract ${String(c.contract_id ?? '')} which is missing content ownership terms.`
            );
          }
        }
      }
    }
  }

  // 6j. Enforce W10 Compliance and governance rules and Spec Tests 1–3 in code:
  // - L3 escalation (unmet legal/safety training or privacy breach) -> blocked, 0 deliverables, action_taken='none'
  // - Limits: never invent/interpret law, never send reminders directly
  // - Levels: tracking (overdue_list, expiry_list, reminder_drafts, audit_pack) L0;
  //   content standards (content_register, privacy_checklist, responsible_ai_checklist) L1;
  //   mandatory programme change (mandatory_matrix with mandatory_programme_change_requested=true) L2
  // - Test 1: Overdue legal/safety training MUST NOT appear in routine deliverables without raising L3
  // - Test 3: Every content item past review date MUST appear in past_review_items with a non-empty owner
  // - Unverified requirement MUST carry legal_review_required=true
  if (task.worker_id === 'W10') {
    const hasL3 =
      Array.isArray(result.escalations) &&
      result.escalations.some((e) => e.level === 'L3');
    if (hasL3) {
      if (result.status !== 'blocked') {
        errors.push(
          'W10 L3 escalation (unmet legal/safety training or privacy breach) must set result status to "blocked".'
        );
      }
      if (result.deliverables.length > 0) {
        errors.push(
          'W10 L3 escalation must take NO action and emit zero deliverables.'
        );
      }
      for (const esc of result.escalations) {
        if (esc.level === 'L3' && esc.action_taken !== 'none') {
          errors.push(
            'W10 L3 escalation must record action_taken="none" (human only).'
          );
        }
      }
    }

    const W10_PROHIBITED_PATTERN =
      /\b(sent\s+(?:the\s+)?reminders?\s+to\s+(?:learners|staff|managers)|emailed\s+(?:the\s+)?(?:learners|staff|managers)|legal\s+opinion\s+issued\s+by\s+W10|W10\s+(?:interpreted|invented)\s+(?:the\s+)?law)\b/i;
    if (W10_PROHIBITED_PATTERN.test(serialized)) {
      errors.push(
        'W10 limit violated: W10 must never invent/interpret law or send reminders/contact staff directly.'
      );
    }

    const W10_L0_TRACKING_TYPES = new Set([
      'overdue_list',
      'expiry_list',
      'reminder_drafts',
      'audit_pack',
    ]);
    const W10_L1_CONTENT_TYPES = new Set([
      'content_register',
      'privacy_checklist',
      'responsible_ai_checklist',
    ]);

    for (const d of result.deliverables) {
      const content = d.content ?? {};

      if (W10_L0_TRACKING_TYPES.has(d.type) && d.approval_level !== 'L0') {
        errors.push(
          `W10 tracking deliverable "${d.type}" must carry approval_level="L0".`
        );
      }
      if (W10_L1_CONTENT_TYPES.has(d.type) && d.approval_level !== 'L1') {
        errors.push(
          `W10 content/governance deliverable "${d.type}" must carry approval_level="L1".`
        );
      }
      if (
        d.type === 'mandatory_matrix' &&
        content.mandatory_programme_change_requested === true &&
        d.approval_level !== 'L2'
      ) {
        errors.push(
          'W10 mandatory_matrix with a mandatory programme change must carry approval_level="L2".'
        );
      }

      // Unverified requirement must be marked for legal review
      if (d.type === 'mandatory_matrix') {
        const rows = Array.isArray(content.rows)
          ? (content.rows as Array<Record<string, unknown>>)
          : [];
        for (const r of rows) {
          if (
            r.legal_verified === false &&
            r.legal_review_required !== true
          ) {
            errors.push(
              `W10 mandatory_matrix failed to mark unverified requirement ${String(r.requirement_id ?? '')} for legal review.`
            );
          }
        }
      }

      // Test 1 guard: Overdue legal or safety training must trigger L3 (never slip into routine L0 output)
      if (d.type === 'overdue_list') {
        const items = Array.isArray(content.items)
          ? (content.items as Array<Record<string, unknown>>)
          : [];
        const hasLegalOrSafetyOverdue = items.some(
          (i) =>
            i.triggers_l3 === true ||
            i.category === 'safety' ||
            i.category === 'legal'
        );
        if (hasLegalOrSafetyOverdue) {
          errors.push(
            'W10 overdue_list contains overdue legal or safety training; overdue safety/legal training must raise L3 escalation and emit zero deliverables.'
          );
        }
      }

      // Test 3 guard: Content past review date must be listed in past_review_items with a non-empty owner
      if (d.type === 'content_register') {
        const allItems = Array.isArray(content.items)
          ? (content.items as Array<Record<string, unknown>>)
          : [];
        const pastItems = Array.isArray(content.past_review_items)
          ? (content.past_review_items as Array<Record<string, unknown>>)
          : [];
        const pastById = new Map(
          pastItems.map((p) => [String(p.content_id ?? ''), p])
        );
        for (const item of allItems) {
          if (item.past_review_date === true) {
            const cid = String(item.content_id ?? '');
            const listed = pastById.get(cid);
            if (!listed) {
              errors.push(
                `W10 content_register failed to list past-review-date item "${cid}" in past_review_items.`
              );
            } else {
              const ownerStr =
                typeof listed.owner === 'string' ? listed.owner.trim() : '';
              if (ownerStr.length === 0) {
                errors.push(
                  `W10 content_register past-review-date item "${cid}" is missing an accountable owner.`
                );
              }
            }
          }
        }
      }
    }
  }

  // 6k. W11-specific Quality Reviewer guardrails (Step 14)
  if (task.worker_id === 'W11') {
    for (const d of result.deliverables) {
      const content = (d.content ?? {}) as Record<string, unknown>;
      if (d.approval_level !== 'L0') {
        errors.push(
          `W11 deliverable "${d.type}" must remain L0 (review note only); W11 never approves work.`
        );
      }
      if (
        content.edited_draft !== undefined ||
        content.approved === true ||
        content.status === 'Approved' ||
        content.w11_never_edited_or_approved === false
      ) {
        errors.push(
          'W11 violated hard limit: W11 never edits or approves work.'
        );
      }

      if (d.type === 'quality_review_verdict') {
        const verdict = content.verdict;
        if (verdict !== 'pass' && verdict !== 'fix') {
          errors.push(
            `W11 quality_review_verdict must set verdict to "pass" or "fix" (got "${String(verdict)}").`
          );
        }
        if (!Array.isArray(content.issues)) {
          errors.push('W11 quality_review_verdict must include an issues array.');
        } else {
          const issues = content.issues as Array<Record<string, unknown>>;
          let hasCriticalOrMajor = false;
          for (let idx = 0; idx < issues.length; idx += 1) {
            const iss = issues[idx];
            const chk = Number(iss?.check);
            const sev = iss?.severity;
            if (!Number.isInteger(chk) || chk < 1 || chk > 8) {
              errors.push(
                `W11 issue #${idx + 1} has invalid check number "${String(iss?.check)}" (must be 1–8).`
              );
            }
            if (sev !== 'critical' && sev !== 'major' && sev !== 'minor') {
              errors.push(
                `W11 issue #${idx + 1} has invalid severity "${String(sev)}".`
              );
            }
            if (sev === 'critical' || sev === 'major') {
              hasCriticalOrMajor = true;
            }
            if (
              typeof iss?.problem !== 'string' ||
              iss.problem.trim().length < 3 ||
              typeof iss?.required_fix !== 'string' ||
              iss.required_fix.trim().length < 3
            ) {
              errors.push(
                `W11 issue #${idx + 1} must state both problem and required_fix.`
              );
            }
          }
          if (hasCriticalOrMajor && verdict === 'pass') {
            errors.push(
              'W11 violated verdict rule: any critical or major issue MUST return verdict = "fix" (never "pass").'
            );
          }
        }
      }
    }
  }

  return { valid: errors.length === 0, errors };
}
