import type {
  AgentRecord,
  ApprovalLevel,
  CalculationRules,
  DatasetValidationReport,
  DutyMode,
  DutyRecord,
  KpiDefinition,
  OperationalDataset,
  ValidationIssue,
  ValidationResult,
} from '../../shared/types.ts';
import { APPROVAL_LEVELS, DUTY_MODES } from '../../shared/types.ts';

const DUTY_ID_PATTERN = /^D\d{2}$/;
const AGENT_ID_PATTERN = /^(M0|W\d{2}|S\d)$/;
const MODEL_NAME_PATTERN = /^[a-zA-Z0-9._-]{3,64}$/;

export function isValidDutyMode(value: unknown): value is DutyMode {
  return typeof value === 'string' && (DUTY_MODES as string[]).includes(value);
}

export function isValidApprovalLevel(value: unknown): value is ApprovalLevel {
  return (
    typeof value === 'string' && (APPROVAL_LEVELS as string[]).includes(value)
  );
}

export function isValidModelName(value: unknown): value is string {
  return typeof value === 'string' && MODEL_NAME_PATTERN.test(value.trim());
}

/**
 * S1: Data validation service (deterministic code, not AI).
 * Step 1: Duty and agent register validation.
 */
export function validateDutyRecord(
  duty: DutyRecord,
  agents: AgentRecord[]
): ValidationResult {
  const issues: ValidationIssue[] = [];
  const validWorkerIds = new Set(
    agents.filter((a) => a.kind === 'worker').map((a) => a.id)
  );

  if (!duty.id || !DUTY_ID_PATTERN.test(duty.id)) {
    issues.push({
      entityId: duty.id || 'UNKNOWN',
      field: 'id',
      message: 'Duty ID must match format D01–D99.',
      category: 'schema',
    });
  }

  if (typeof duty.owner !== 'string' || !validWorkerIds.has(duty.owner)) {
    issues.push({
      entityId: duty.id || 'UNKNOWN',
      field: 'owner',
      message: `Primary owner "${String(duty.owner)}" must be exactly one registered worker (W01–W11).`,
      category: 'schema',
    });
  }

  if (!isValidDutyMode(duty.mode)) {
    issues.push({
      entityId: duty.id || 'UNKNOWN',
      field: 'mode',
      message: `Mode must be one of: ${DUTY_MODES.join(', ')}.`,
      category: 'schema',
    });
  }

  if (!isValidApprovalLevel(duty.level)) {
    issues.push({
      entityId: duty.id || 'UNKNOWN',
      field: 'level',
      message: `Approval level must be one of: ${APPROVAL_LEVELS.join(', ')}.`,
      category: 'schema',
    });
  }

  const trimmedDuty = typeof duty.duty === 'string' ? duty.duty.trim() : '';
  if (trimmedDuty.length < 3 || trimmedDuty.length > 240) {
    issues.push({
      entityId: duty.id || 'UNKNOWN',
      field: 'duty',
      message: 'Duty description must be between 3 and 240 characters.',
      category: 'schema',
    });
  }

  return { valid: issues.length === 0, issues };
}

export function validateDutyRegister(
  duties: DutyRecord[],
  agents: AgentRecord[]
): ValidationResult {
  const issues: ValidationIssue[] = [];
  const seenIds = new Set<string>();

  for (const duty of duties) {
    if (seenIds.has(duty.id)) {
      issues.push({
        entityId: duty.id,
        field: 'id',
        message: `Duplicate duty ID "${duty.id}" detected.`,
        category: 'schema',
      });
    }
    seenIds.add(duty.id);

    const recordResult = validateDutyRecord(duty, agents);
    issues.push(...recordResult.issues);
  }

  return { valid: issues.length === 0, issues };
}

export function validateAgentRecord(agent: AgentRecord): ValidationResult {
  const issues: ValidationIssue[] = [];

  if (!agent.id || !AGENT_ID_PATTERN.test(agent.id)) {
    issues.push({
      entityId: agent.id || 'UNKNOWN',
      field: 'id',
      message: 'Agent or service ID must match M0, W01–W99, or S1–S9.',
      category: 'schema',
    });
  }

  if (!['manager', 'worker', 'service'].includes(agent.kind)) {
    issues.push({
      entityId: agent.id || 'UNKNOWN',
      field: 'kind',
      message: 'Kind must be manager, worker, or service.',
      category: 'schema',
    });
  }

  const trimmedName = typeof agent.name === 'string' ? agent.name.trim() : '';
  if (trimmedName.length < 2 || trimmedName.length > 120) {
    issues.push({
      entityId: agent.id || 'UNKNOWN',
      field: 'name',
      message: 'Name must be between 2 and 120 characters.',
      category: 'schema',
    });
  }

  const trimmedDesc =
    typeof agent.description === 'string' ? agent.description.trim() : '';
  if (trimmedDesc.length < 5 || trimmedDesc.length > 400) {
    issues.push({
      entityId: agent.id || 'UNKNOWN',
      field: 'description',
      message: 'Description must be between 5 and 400 characters.',
      category: 'schema',
    });
  }

  const expectedExecution =
    agent.kind === 'service' ? 'deterministic_code' : 'ai_agent';
  if (agent.executionType !== expectedExecution) {
    issues.push({
      entityId: agent.id || 'UNKNOWN',
      field: 'executionType',
      message: `Execution type for ${agent.kind} must be ${expectedExecution}.`,
      category: 'schema',
    });
  }

  return { valid: issues.length === 0, issues };
}

/**
 * S1: Step 2 operational dataset validation.
 * Lists missing inputs and impossible values:
 * - Negative counts, costs, or hours
 * - Numerator above denominator
 * - Assessment scores outside 0-100
 * - Gap scores outside 1-5
 * - Invalid dates (certified_date before join_date)
 */
export function validateOperationalDataset(
  dataset: OperationalDataset
): DatasetValidationReport {
  const missingInputs: ValidationIssue[] = [];
  const impossibleValues: ValidationIssue[] = [];

  const siteIds = new Set(dataset.sites.map((s) => s.site_id));
  const personIds = new Set(dataset.people.map((p) => p.person_id));
  const programmeIds = new Set(dataset.programmes.map((p) => p.programme_id));
  const sessionIds = new Set(dataset.sessions.map((s) => s.session_id));

  // People checks
  for (const person of dataset.people) {
    if (!siteIds.has(person.site_id)) {
      impossibleValues.push({
        table: 'person',
        entityId: person.person_id,
        field: 'site_id',
        category: 'impossible_value',
        message: `Unknown site_id "${person.site_id}".`,
      });
    }
    if (person.certified_date) {
      const joinMs = Date.parse(person.join_date);
      const certMs = Date.parse(person.certified_date);
      if (Number.isNaN(joinMs) || Number.isNaN(certMs)) {
        impossibleValues.push({
          table: 'person',
          entityId: person.person_id,
          field: 'certified_date',
          category: 'impossible_value',
          message: 'Invalid join_date or certified_date format.',
        });
      } else if (certMs < joinMs) {
        impossibleValues.push({
          table: 'person',
          entityId: person.person_id,
          field: 'certified_date',
          category: 'impossible_value',
          message: 'certified_date cannot be earlier than join_date.',
        });
      }
    }
  }

  // Programme checks
  for (const prg of dataset.programmes) {
    const numericChecks: Array<[string, number]> = [
      ['direct_cost', prg.direct_cost],
      ['travel_cost', prg.travel_cost],
      ['learner_hours', prg.learner_hours],
      ['hourly_cost', prg.hourly_cost],
    ];
    for (const [field, val] of numericChecks) {
      if (typeof val !== 'number' || Number.isNaN(val) || val < 0) {
        impossibleValues.push({
          table: 'programme',
          entityId: prg.programme_id,
          field,
          category: 'impossible_value',
          message: `${field} cannot be negative (${String(val)}).`,
        });
      }
    }
    if (
      prg.attributable_benefit !== null &&
      (typeof prg.attributable_benefit !== 'number' ||
        Number.isNaN(prg.attributable_benefit) ||
        prg.attributable_benefit < 0)
    ) {
      impossibleValues.push({
        table: 'programme',
        entityId: prg.programme_id,
        field: 'attributable_benefit',
        category: 'impossible_value',
        message: 'attributable_benefit cannot be negative.',
      });
    }
    if (!prg.isolation_method || prg.isolation_method.trim().length === 0) {
      missingInputs.push({
        table: 'programme',
        entityId: prg.programme_id,
        field: 'isolation_method',
        category: 'missing_input',
        message: `Isolation method is blank for ${prg.programme_id} (${prg.name}); ROI calculation is blocked.`,
      });
    }
  }

  // Session checks
  for (const ses of dataset.sessions) {
    if (!programmeIds.has(ses.programme_id)) {
      impossibleValues.push({
        table: 'session',
        entityId: ses.session_id,
        field: 'programme_id',
        category: 'impossible_value',
        message: `Unknown programme_id "${ses.programme_id}".`,
      });
    }
    const counts: Array<[string, number]> = [
      ['planned', ses.planned],
      ['delivered', ses.delivered],
      ['nominees', ses.nominees],
      ['attendees', ses.attendees],
    ];
    for (const [field, val] of counts) {
      if (typeof val !== 'number' || Number.isNaN(val) || val < 0) {
        impossibleValues.push({
          table: 'session',
          entityId: ses.session_id,
          field,
          category: 'impossible_value',
          message: `${field} cannot be negative (${String(val)}).`,
        });
      }
    }
    if (ses.delivered > ses.planned) {
      impossibleValues.push({
        table: 'session',
        entityId: ses.session_id,
        field: 'delivered',
        category: 'impossible_value',
        message: `delivered (${ses.delivered}) exceeds planned (${ses.planned}).`,
      });
    }
    if (ses.attendees > ses.nominees) {
      impossibleValues.push({
        table: 'session',
        entityId: ses.session_id,
        field: 'attendees',
        category: 'impossible_value',
        message: `attendees (${ses.attendees}) exceeds nominees (${ses.nominees}).`,
      });
    }
  }

  // Enrolment checks
  for (const enr of dataset.enrolments) {
    const entityId = `${enr.person_id}:${enr.programme_id}`;
    if (!personIds.has(enr.person_id)) {
      impossibleValues.push({
        table: 'enrolment',
        entityId,
        field: 'person_id',
        category: 'impossible_value',
        message: `Unknown person_id "${enr.person_id}".`,
      });
    }
    if (!programmeIds.has(enr.programme_id)) {
      impossibleValues.push({
        table: 'enrolment',
        entityId,
        field: 'programme_id',
        category: 'impossible_value',
        message: `Unknown programme_id "${enr.programme_id}".`,
      });
    }
    if (enr.pre_score !== null) {
      if (
        typeof enr.pre_score !== 'number' ||
        Number.isNaN(enr.pre_score) ||
        enr.pre_score < 0 ||
        enr.pre_score > 100
      ) {
        impossibleValues.push({
          table: 'enrolment',
          entityId,
          field: 'pre_score',
          category: 'impossible_value',
          message: `pre_score (${String(enr.pre_score)}) must be between 0 and 100.`,
        });
      }
    }
    if (enr.post_score !== null) {
      if (
        typeof enr.post_score !== 'number' ||
        Number.isNaN(enr.post_score) ||
        enr.post_score < 0 ||
        enr.post_score > 100
      ) {
        impossibleValues.push({
          table: 'enrolment',
          entityId,
          field: 'post_score',
          category: 'impossible_value',
          message: `post_score (${String(enr.post_score)}) must be between 0 and 100.`,
        });
      }
    }
  }

  // Survey checks
  for (const survey of dataset.surveys) {
    if (!sessionIds.has(survey.session_id)) {
      impossibleValues.push({
        table: 'survey',
        entityId: survey.session_id,
        field: 'session_id',
        category: 'impossible_value',
        message: `Unknown session_id "${survey.session_id}".`,
      });
    }
    if (survey.responses < 0 || survey.positive < 0) {
      impossibleValues.push({
        table: 'survey',
        entityId: survey.session_id,
        field: survey.responses < 0 ? 'responses' : 'positive',
        category: 'impossible_value',
        message: 'Survey counts cannot be negative.',
      });
    }
    if (survey.positive > survey.responses) {
      impossibleValues.push({
        table: 'survey',
        entityId: survey.session_id,
        field: 'positive',
        category: 'impossible_value',
        message: `positive responses (${survey.positive}) exceeds total responses (${survey.responses}).`,
      });
    }
  }

  // Observation checks
  if (dataset.observations.length === 0) {
    missingInputs.push({
      table: 'observation',
      entityId: 'ALL',
      field: 'observed',
      category: 'missing_input',
      message: 'No behaviour transfer observations recorded; L07 is blocked.',
    });
  } else {
    for (const obs of dataset.observations) {
      const entityId = `${obs.programme_id}:${obs.date}`;
      if (obs.observed === null || obs.showing_behaviour === null) {
        missingInputs.push({
          table: 'observation',
          entityId,
          field: obs.observed === null ? 'observed' : 'showing_behaviour',
          category: 'missing_input',
          message: `Missing observation counts for ${obs.programme_id} on ${obs.date}; L07 cannot include this record.`,
        });
      } else {
        if (obs.observed < 0 || obs.showing_behaviour < 0) {
          impossibleValues.push({
            table: 'observation',
            entityId,
            field: obs.observed < 0 ? 'observed' : 'showing_behaviour',
            category: 'impossible_value',
            message: 'Observation counts cannot be negative.',
          });
        }
        if (obs.showing_behaviour > obs.observed) {
          impossibleValues.push({
            table: 'observation',
            entityId,
            field: 'showing_behaviour',
            category: 'impossible_value',
            message: `showing_behaviour (${obs.showing_behaviour}) exceeds observed (${obs.observed}).`,
          });
        }
      }
    }
  }

  // Budget checks
  for (const b of dataset.budgets) {
    if (b.planned < 0 || b.actual < 0) {
      impossibleValues.push({
        table: 'budget',
        entityId: b.month,
        field: b.planned < 0 ? 'planned' : 'actual',
        category: 'impossible_value',
        message: `Budget values for ${b.month} cannot be negative.`,
      });
    }
  }

  // Learning hours checks
  for (const lh of dataset.learning_hours) {
    if (lh.hours < 0 || lh.headcount < 0) {
      impossibleValues.push({
        table: 'learning_hours',
        entityId: lh.month,
        field: lh.hours < 0 ? 'hours' : 'headcount',
        category: 'impossible_value',
        message: `Learning hours or headcount for ${lh.month} cannot be negative.`,
      });
    }
  }

  // Gap checks (each 1-5)
  for (const g of dataset.gaps) {
    const fields: Array<[string, number]> = [
      ['impact', g.impact],
      ['urgency', g.urgency],
      ['size', g.size],
      ['people', g.people],
    ];
    for (const [field, val] of fields) {
      if (
        typeof val !== 'number' ||
        !Number.isInteger(val) ||
        val < 1 ||
        val > 5
      ) {
        impossibleValues.push({
          table: 'gap',
          entityId: g.gap_id,
          field,
          category: 'impossible_value',
          message: `Gap ${field} (${String(val)}) must be an integer between 1 and 5.`,
        });
      }
    }
  }

  const totalIssues = missingInputs.length + impossibleValues.length;
  return {
    valid: impossibleValues.length === 0,
    missingInputs,
    impossibleValues,
    totalIssues,
  };
}

export function validateKpiTargetUpdate(
  kpi: KpiDefinition,
  body: Record<string, unknown>
): { valid: boolean; error?: string; target?: number; bandMin?: number; bandMax?: number } {
  if (kpi.direction === 'band') {
    const bandMin = Number(body.bandMin);
    const bandMax = Number(body.bandMax);
    if (
      Number.isNaN(bandMin) ||
      Number.isNaN(bandMax) ||
      bandMin <= 0 ||
      bandMax <= bandMin ||
      bandMax > 200
    ) {
      return {
        valid: false,
        error: 'Band target must satisfy 0 < bandMin < bandMax <= 200.',
      };
    }
    return { valid: true, target: (bandMin + bandMax) / 2, bandMin, bandMax };
  }

  const target = Number(body.target);
  if (Number.isNaN(target) || target <= 0 || target > 1000) {
    return {
      valid: false,
      error: 'KPI target must be a positive number up to 1000.',
    };
  }
  if (kpi.unit === 'percent' && target > 100) {
    return {
      valid: false,
      error: 'Percentage KPI target cannot exceed 100.',
    };
  }
  return { valid: true, target };
}

export function validateCalculationRules(
  rules: CalculationRules
): { valid: boolean; error?: string } {
  if (
    rules.amberAchievementMinPct <= 0 ||
    rules.amberAchievementMinPct >= rules.greenAchievementMinPct
  ) {
    return {
      valid: false,
      error: 'Amber threshold must be positive and below the Green threshold.',
    };
  }
  if (
    rules.l12AmberLowMinPct <= 0 ||
    rules.l12AmberLowMinPct >= rules.l12GreenMinPct ||
    rules.l12GreenMinPct >= rules.l12GreenMaxPct ||
    rules.l12GreenMaxPct >= rules.l12AmberHighMaxPct
  ) {
    return {
      valid: false,
      error:
        'L12 thresholds must strictly increase: Amber Low < Green Min < Green Max < Amber High.',
    };
  }
  return { valid: true };
}
