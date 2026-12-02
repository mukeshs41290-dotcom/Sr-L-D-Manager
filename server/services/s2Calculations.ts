import type {
  AgentRecord,
  AnalyticsSnapshot,
  ApprovalLevel,
  BudgetUseSummary,
  CalculationRules,
  DashboardMonthlyTrendPoint,
  DutyMode,
  DutyRecord,
  DutySummary,
  GapPriorityResult,
  GapRecord,
  KpiConfigStore,
  KpiDefinition,
  KpiResult,
  OperationalDataset,
  OverdueComplianceSummary,
  ProgrammeFinanceResult,
  ProgrammeRecord,
  RagStatus,
  W05VendorCandidate,
  W05VendorCriterion,
  W05VendorScoreResult,
  W08MemberCapacityResult,
  W08ReallocationOption,
  W08TeamCapacityResult,
  W08TeamMemberInput,
  W08WorkTaskInput,
  W09BudgetVarianceResult,
  W09MonthlyBudgetInput,
  W09MonthlyVarianceRow,
  W09ProgrammeCostInput,
  W09ProgrammeCostResult,
  W09QuoteComparisonResult,
  W09QuoteComparisonRow,
  W09QuoteCriterionInput,
  W09VendorQuoteInput,
  W09VendorScorecardRow,
  W09VendorServiceResultInput,
  W10ContentRegisterInput,
  W10ContentReviewItem,
  W10CountryRequirementInput,
  W10ExpiryItem,
  W10OverdueItem,
  W10S2ComplianceResult,
  W10S2ContentGovernanceResult,
  W10TrainingRecordInput,
} from '../../shared/types.ts';
import { validateOperationalDataset } from './s1Validation.ts';

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * S2: Calculation engine (deterministic code, not AI).
 * Step 1: Duty register & architecture summary counts.
 */
export function calculateDutySummary(
  duties: DutyRecord[],
  agents: AgentRecord[]
): DutySummary {
  const byMode: Record<DutyMode, number> = {
    AUTO: 0,
    DRAFT: 0,
    ASSIST: 0,
  };

  const byLevel: Record<ApprovalLevel, number> = {
    L0: 0,
    L1: 0,
    L2: 0,
    L3: 0,
  };

  const byOwner: Record<string, number> = {};
  const validWorkers = new Set<string>();

  let managers = 0;
  let workers = 0;
  let services = 0;

  for (const agent of agents) {
    if (agent.kind === 'manager') {
      managers += 1;
    } else if (agent.kind === 'worker') {
      workers += 1;
      validWorkers.add(agent.id);
      byOwner[agent.id] = 0;
    } else if (agent.kind === 'service') {
      services += 1;
    }
  }

  const dutiesWithInvalidOwner: string[] = [];

  for (const duty of duties) {
    if (duty.mode in byMode) {
      byMode[duty.mode] += 1;
    }
    if (duty.level in byLevel) {
      byLevel[duty.level] += 1;
    }
    if (typeof duty.owner === 'string' && validWorkers.has(duty.owner)) {
      byOwner[duty.owner] = (byOwner[duty.owner] ?? 0) + 1;
    } else {
      dutiesWithInvalidOwner.push(duty.id);
    }
  }

  return {
    totalDuties: duties.length,
    singleOwnerVerified: dutiesWithInvalidOwner.length === 0,
    dutiesWithInvalidOwner,
    byMode,
    byLevel,
    byOwner,
    architectureCounts: {
      managers,
      workers,
      services,
      total: managers + workers + services,
    },
    calculatedAt: new Date().toISOString(),
  };
}

// ---------------------------------------------------------------------------
// STEP 2: Pure Deterministic Calculation Primitives (S2)
// ---------------------------------------------------------------------------

export function evaluateRagFromAchievement(
  achievementPct: number,
  rules: CalculationRules
): 'green' | 'amber' | 'red' {
  if (achievementPct >= rules.greenAchievementMinPct) {
    return 'green';
  }
  if (achievementPct >= rules.amberAchievementMinPct) {
    return 'amber';
  }
  return 'red';
}

export function evaluateL12BudgetRag(
  budgetUsePct: number,
  rules: CalculationRules
): 'green' | 'amber' | 'red' {
  if (
    budgetUsePct >= rules.l12GreenMinPct &&
    budgetUsePct <= rules.l12GreenMaxPct
  ) {
    return 'green';
  }
  if (
    (budgetUsePct >= rules.l12AmberLowMinPct &&
      budgetUsePct < rules.l12GreenMinPct) ||
    (budgetUsePct > rules.l12GreenMaxPct &&
      budgetUsePct <= rules.l12AmberHighMaxPct)
  ) {
    return 'amber';
  }
  return 'red';
}

export function evaluateStandardKpi(
  def: KpiDefinition,
  actual: number | null,
  numerator: number | null,
  denominator: number | null,
  rules: CalculationRules,
  blockedReason: string | null = null
): KpiResult {
  if (blockedReason !== null || actual === null) {
    return {
      id: def.id,
      name: def.name,
      owner: def.owner,
      formula: def.formula,
      unit: def.unit,
      direction: def.direction,
      target: def.target,
      bandMin: def.bandMin,
      bandMax: def.bandMax,
      numerator,
      denominator,
      actual: null,
      achievementPct: null,
      status: 'blocked',
      blockedReason: blockedReason ?? 'Missing required input.',
    };
  }

  if (def.direction === 'band') {
    const status = evaluateL12BudgetRag(actual, rules);
    return {
      id: def.id,
      name: def.name,
      owner: def.owner,
      formula: def.formula,
      unit: def.unit,
      direction: def.direction,
      target: def.target,
      bandMin: rules.l12GreenMinPct,
      bandMax: rules.l12GreenMaxPct,
      numerator,
      denominator,
      actual: round2(actual),
      achievementPct: null,
      status,
      blockedReason: null,
    };
  }

  if (def.direction === 'lower_is_better') {
    if (actual <= 0) {
      return {
        id: def.id,
        name: def.name,
        owner: def.owner,
        formula: def.formula,
        unit: def.unit,
        direction: def.direction,
        target: def.target,
        numerator,
        denominator,
        actual: null,
        achievementPct: null,
        status: 'blocked',
        blockedReason: 'Actual value must be greater than zero for lower-is-better calculation.',
      };
    }
    const achievementPct = (def.target / actual) * 100;
    return {
      id: def.id,
      name: def.name,
      owner: def.owner,
      formula: def.formula,
      unit: def.unit,
      direction: def.direction,
      target: def.target,
      numerator,
      denominator,
      actual: round2(actual),
      achievementPct: round2(achievementPct),
      status: evaluateRagFromAchievement(achievementPct, rules),
      blockedReason: null,
    };
  }

  // higher_is_better
  if (def.target <= 0) {
    return {
      id: def.id,
      name: def.name,
      owner: def.owner,
      formula: def.formula,
      unit: def.unit,
      direction: def.direction,
      target: def.target,
      numerator,
      denominator,
      actual: null,
      achievementPct: null,
      status: 'blocked',
      blockedReason: 'Target must be greater than zero.',
    };
  }

  const achievementPct = (actual / def.target) * 100;
  return {
    id: def.id,
    name: def.name,
    owner: def.owner,
    formula: def.formula,
    unit: def.unit,
    direction: def.direction,
    target: def.target,
    numerator,
    denominator,
    actual: round2(actual),
    achievementPct: round2(achievementPct),
    status: evaluateRagFromAchievement(achievementPct, rules),
    blockedReason: null,
  };
}

export function calculateRatioKpi(
  def: KpiDefinition,
  numerator: number | null,
  denominator: number | null,
  rules: CalculationRules,
  scalePercent = true
): KpiResult {
  if (
    numerator === null ||
    denominator === null ||
    Number.isNaN(numerator) ||
    Number.isNaN(denominator) ||
    denominator <= 0
  ) {
    return evaluateStandardKpi(
      def,
      null,
      numerator,
      denominator,
      rules,
      `Missing or zero denominator for ${def.id} (${def.name}).`
    );
  }
  const actual = scalePercent
    ? (numerator / denominator) * 100
    : numerator / denominator;
  return evaluateStandardKpi(def, actual, numerator, denominator, rules, null);
}

export function calculateProgrammeCost(input: {
  direct_cost: number;
  travel_cost: number;
  learner_hours: number;
  hourly_cost: number;
}): number {
  return round2(
    input.direct_cost + input.travel_cost + input.learner_hours * input.hourly_cost
  );
}

export function calculateProgrammeRoi(input: {
  attributable_benefit: number | null;
  programme_cost: number;
  isolation_method: string;
}): {
  net_benefit: number | null;
  roi_pct: number | null;
  roi_status: 'calculated' | 'blocked';
  blocked_reason: string | null;
} {
  if (!input.isolation_method || input.isolation_method.trim().length === 0) {
    return {
      net_benefit: null,
      roi_pct: null,
      roi_status: 'blocked',
      blocked_reason: 'Isolation method is blank.',
    };
  }
  if (
    input.attributable_benefit === null ||
    Number.isNaN(input.attributable_benefit)
  ) {
    return {
      net_benefit: null,
      roi_pct: null,
      roi_status: 'blocked',
      blocked_reason: 'Attributable benefit is missing.',
    };
  }
  if (input.programme_cost <= 0 || Number.isNaN(input.programme_cost)) {
    return {
      net_benefit: null,
      roi_pct: null,
      roi_status: 'blocked',
      blocked_reason: 'Programme cost must be greater than zero.',
    };
  }

  const net_benefit = round2(input.attributable_benefit - input.programme_cost);
  const roi_pct = round2((net_benefit / input.programme_cost) * 100);
  return {
    net_benefit,
    roi_pct,
    roi_status: 'calculated',
    blocked_reason: null,
  };
}

export function calculateProgrammeFinance(
  prg: ProgrammeRecord
): ProgrammeFinanceResult {
  const programme_cost = calculateProgrammeCost(prg);
  const roi = calculateProgrammeRoi({
    attributable_benefit: prg.attributable_benefit,
    programme_cost,
    isolation_method: prg.isolation_method,
  });

  return {
    ...prg,
    programme_cost,
    net_benefit: roi.net_benefit,
    roi_pct: roi.roi_pct,
    roi_status: roi.roi_status,
    blocked_reason: roi.blocked_reason,
  };
}

export function calculateGapPriority(gap: GapRecord): GapPriorityResult {
  const values = [gap.impact, gap.urgency, gap.size, gap.people];
  const valid = values.every(
    (v) => typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 5
  );
  if (!valid) {
    return {
      ...gap,
      priority_score: null,
      blocked_reason: 'All four gap inputs (impact, urgency, size, people) must be integers from 1 to 5.',
    };
  }
  return {
    ...gap,
    priority_score: gap.impact + gap.urgency + gap.size + gap.people,
    blocked_reason: null,
  };
}

/**
 * S2 deterministic calculation for W05 LMS vendor_scoring_matrix.
 * Uses human-set percentage weights (must sum to 100%) and 1–5 vendor scores.
 * Never calculated by a language model.
 */
export function calculateVendorScoringMatrix(
  criteria: W05VendorCriterion[],
  candidates: W05VendorCandidate[]
): {
  weight_sum: number;
  weights_valid: boolean;
  results: W05VendorScoreResult[];
} {
  const weightSum = round2(
    criteria.reduce((acc, c) => acc + (Number.isFinite(c.weight_pct) ? c.weight_pct : 0), 0)
  );
  const weightsValid =
    criteria.length > 0 &&
    criteria.every((c) => Number.isFinite(c.weight_pct) && c.weight_pct > 0) &&
    Math.abs(weightSum - 100) <= 0.01;

  const rawResults: W05VendorScoreResult[] = candidates.map((cand) => {
    if (!weightsValid) {
      return {
        vendor_id: cand.vendor_id,
        vendor_name: cand.vendor_name,
        standards_supported: cand.standards_supported,
        weighted_total: null,
        max_possible: 500,
        rank: null,
        blocked_reason: `Human-set criteria weights sum to ${weightSum}% (must equal 100%).`,
      };
    }

    let weightedSum = 0;
    for (const crit of criteria) {
      const score = Number(cand.scores?.[crit.criterion_id]);
      if (!Number.isFinite(score) || score < 1 || score > 5) {
        return {
          vendor_id: cand.vendor_id,
          vendor_name: cand.vendor_name,
          standards_supported: cand.standards_supported,
          weighted_total: null,
          max_possible: 500,
          rank: null,
          blocked_reason: `Missing or invalid 1–5 score for criterion "${crit.label}" (${crit.criterion_id}).`,
        };
      }
      weightedSum += score * crit.weight_pct;
    }

    return {
      vendor_id: cand.vendor_id,
      vendor_name: cand.vendor_name,
      standards_supported: cand.standards_supported,
      weighted_total: round2(weightedSum),
      max_possible: 500,
      rank: null,
      blocked_reason: null,
    };
  });

  // Sort scored vendors descending and assign ranks (1 = highest)
  const scored = rawResults
    .filter((r) => r.weighted_total !== null)
    .sort((a, b) => (b.weighted_total as number) - (a.weighted_total as number));
  scored.forEach((item, idx) => {
    item.rank = idx + 1;
  });

  return {
    weight_sum: weightSum,
    weights_valid: weightsValid,
    results: rawResults.sort((a, b) => (a.rank ?? 999) - (b.rank ?? 999)),
  };
}

/**
 * S2 deterministic calculation for W08 L&D team capacity:
 * capacity_pct = (allocated_hours / available_hours) * 100.
 * Flags any member > 100% and generates concrete reallocation options.
 * Never calculated by a language model.
 */
export function calculateTeamCapacity(
  members: W08TeamMemberInput[],
  tasks: W08WorkTaskInput[]
): W08TeamCapacityResult {
  const allocatedByMember = new Map<string, number>();
  const taskCountByMember = new Map<string, number>();
  const tasksByMember = new Map<string, W08WorkTaskInput[]>();

  for (const t of tasks) {
    const owner = (t.owner_id ?? '').trim();
    if (!owner) continue;
    const hrs =
      typeof t.allocated_hours === 'number' &&
      Number.isFinite(t.allocated_hours) &&
      t.allocated_hours >= 0
        ? t.allocated_hours
        : 0;
    allocatedByMember.set(owner, round2((allocatedByMember.get(owner) ?? 0) + hrs));
    taskCountByMember.set(owner, (taskCountByMember.get(owner) ?? 0) + 1);
    const list = tasksByMember.get(owner) ?? [];
    list.push(t);
    tasksByMember.set(owner, list);
  }

  const memberResults: W08MemberCapacityResult[] = members.map((m) => {
    const avail =
      typeof m.available_hours === 'number' && Number.isFinite(m.available_hours)
        ? round2(m.available_hours)
        : 0;
    const alloc = round2(allocatedByMember.get(m.member_id) ?? 0);
    const taskCount = taskCountByMember.get(m.member_id) ?? 0;

    if (avail <= 0) {
      return {
        member_id: m.member_id,
        role: m.role,
        available_hours: avail,
        allocated_hours: alloc,
        capacity_pct: null,
        over_capacity: alloc > 0,
        overload_hours: alloc > 0 ? alloc : 0,
        spare_hours: 0,
        task_count: taskCount,
        blocked_reason: `Available hours for ${m.member_id} must be greater than zero.`,
      };
    }

    const pct = round2((alloc / avail) * 100);
    const over = pct > 100;
    return {
      member_id: m.member_id,
      role: m.role,
      available_hours: avail,
      allocated_hours: alloc,
      capacity_pct: pct,
      over_capacity: over,
      overload_hours: over ? round2(alloc - avail) : 0,
      spare_hours: !over ? round2(avail - alloc) : 0,
      task_count: taskCount,
      blocked_reason: null,
    };
  });

  const totalAvail = round2(
    memberResults.reduce(
      (acc, m) => acc + (m.available_hours > 0 ? m.available_hours : 0),
      0
    )
  );
  const totalAlloc = round2(
    memberResults.reduce((acc, m) => acc + m.allocated_hours, 0)
  );
  const teamCapacityPct =
    totalAvail > 0 ? round2((totalAlloc / totalAvail) * 100) : null;

  const overMembers = memberResults.filter((m) => m.over_capacity);
  const underMembers = memberResults
    .filter((m) => !m.over_capacity && m.spare_hours > 0 && m.available_hours > 0)
    .sort((a, b) => b.spare_hours - a.spare_hours);

  const reallocationOptions: W08ReallocationOption[] = [];
  let optIdx = 0;

  for (const ov of overMembers) {
    const memberTasks = [...(tasksByMember.get(ov.member_id) ?? [])].sort((a, b) => {
      const pWeight = { low: 0, medium: 1, high: 2 };
      return (
        pWeight[a.priority] - pWeight[b.priority] ||
        a.allocated_hours - b.allocated_hours
      );
    });
    const shiftTask =
      memberTasks.find((t) => t.allocated_hours >= ov.overload_hours) ??
      memberTasks[0] ??
      null;
    const hoursNeeded = ov.overload_hours > 0 ? ov.overload_hours : 4;

    if (underMembers.length > 0) {
      const receiver = underMembers[0];
      const shiftHours = shiftTask
        ? round2(Math.min(shiftTask.allocated_hours, Math.max(hoursNeeded, receiver.spare_hours >= shiftTask.allocated_hours ? shiftTask.allocated_hours : hoursNeeded)))
        : round2(Math.min(hoursNeeded, receiver.spare_hours));
      const newFromPct =
        ov.available_hours > 0
          ? round2(((ov.allocated_hours - shiftHours) / ov.available_hours) * 100)
          : null;
      const newToPct =
        receiver.available_hours > 0
          ? round2(((receiver.allocated_hours + shiftHours) / receiver.available_hours) * 100)
          : null;
      optIdx += 1;
      reallocationOptions.push({
        option_id: `REALLOC-0${optIdx}`,
        from_member_id: ov.member_id,
        to_member_id: receiver.member_id,
        task_id: shiftTask?.task_id ?? null,
        task_title: shiftTask?.title ?? 'Lowest-priority deliverable block',
        hours_to_shift: shiftHours,
        rationale: `Reassign ${shiftHours}h${shiftTask ? ` (${shiftTask.task_id}: ${shiftTask.title})` : ''} from ${ov.member_id} (${ov.role}, ${ov.capacity_pct}%) to ${receiver.member_id} (${receiver.role}, ${receiver.spare_hours}h spare capacity).`,
        resulting_from_pct: newFromPct,
        resulting_to_pct: newToPct,
      });
    }

    // Always also offer a scope-deferral / sequencing option so L&D Manager has >= 2 actionable choices
    optIdx += 1;
    const deferHours = shiftTask ? shiftTask.allocated_hours : hoursNeeded;
    const postDeferPct =
      ov.available_hours > 0
        ? round2(((ov.allocated_hours - deferHours) / ov.available_hours) * 100)
        : null;
    reallocationOptions.push({
      option_id: `REALLOC-0${optIdx}`,
      from_member_id: ov.member_id,
      to_member_id: null,
      task_id: shiftTask?.task_id ?? null,
      task_title: shiftTask?.title ?? 'Non-critical sprint item',
      hours_to_shift: deferHours,
      rationale: `Defer ${deferHours}h (${shiftTask ? `${shiftTask.task_id}: ${shiftTask.title}` : 'lowest-priority task'}) to next sprint to bring ${ov.member_id} from ${ov.capacity_pct ?? 'blocked'}% to ${postDeferPct ?? '—'}% (requires L1 L&D Manager approval).`,
      resulting_from_pct: postDeferPct,
      resulting_to_pct: null,
    });
  }

  return {
    total_available_hours: totalAvail,
    total_allocated_hours: totalAlloc,
    team_capacity_pct: teamCapacityPct,
    members: memberResults,
    over_capacity_member_ids: overMembers.map((m) => m.member_id),
    reallocation_options: reallocationOptions,
  };
}

/**
 * S2 deterministic calculation for W09 programme_cost_sheet:
 * total_cost = direct_cost + travel_cost + (learner_hours * hourly_cost).
 * Flags any programme exceeding the human-set L1 spend limit as L2.
 * Never calculated by a language model.
 */
export function calculateW09ProgrammeCosts(
  programmes: W09ProgrammeCostInput[],
  l1SpendLimit: number
): {
  items: W09ProgrammeCostResult[];
  total_direct_cost: number;
  total_travel_cost: number;
  total_learner_time_cost: number;
  total_programme_cost: number;
  any_exceeds_l1_limit: boolean;
} {
  const safeLimit =
    typeof l1SpendLimit === 'number' && Number.isFinite(l1SpendLimit) && l1SpendLimit >= 0
      ? l1SpendLimit
      : 0;

  const items: W09ProgrammeCostResult[] = programmes.map((p) => {
    const direct = Number.isFinite(p.direct_cost) ? round2(p.direct_cost) : 0;
    const travel = Number.isFinite(p.travel_cost) ? round2(p.travel_cost) : 0;
    const hours = Number.isFinite(p.learner_hours) ? round2(p.learner_hours) : 0;
    const rate = Number.isFinite(p.hourly_cost) ? round2(p.hourly_cost) : 0;
    const learnerTimeCost = round2(hours * rate);
    const totalCost = calculateProgrammeCost({
      direct_cost: direct,
      travel_cost: travel,
      learner_hours: hours,
      hourly_cost: rate,
    });
    const exceedsL1 = safeLimit > 0 ? totalCost > safeLimit : true;
    return {
      programme_id: p.programme_id,
      programme_name: p.programme_name,
      direct_cost: direct,
      travel_cost: travel,
      learner_hours: hours,
      hourly_cost: rate,
      learner_time_cost: learnerTimeCost,
      total_cost: totalCost,
      exceeds_l1_limit: exceedsL1,
      required_approval_level: exceedsL1 ? 'L2' : 'L1',
    };
  });

  const totalDirect = round2(items.reduce((a, b) => a + b.direct_cost, 0));
  const totalTravel = round2(items.reduce((a, b) => a + b.travel_cost, 0));
  const totalLearner = round2(items.reduce((a, b) => a + b.learner_time_cost, 0));
  const totalAll = round2(items.reduce((a, b) => a + b.total_cost, 0));

  return {
    items,
    total_direct_cost: totalDirect,
    total_travel_cost: totalTravel,
    total_learner_time_cost: totalLearner,
    total_programme_cost: totalAll,
    any_exceeds_l1_limit: items.some((i) => i.exceeds_l1_limit),
  };
}

/**
 * S2 deterministic calculation for W09 monthly_variance & L12 budget use.
 * Evaluates RAG via L12 rules (green 95–105%, amber 90–95%/105–110%, red <90% or >110%),
 * verifies whether non-green months have an explanation or marks them 'unexplained',
 * and checks human-set material overspend threshold (or flags if blank).
 */
export function calculateW09BudgetVariance(
  months: W09MonthlyBudgetInput[],
  rules: CalculationRules,
  materialOverspendThresholdPct: number | null
): W09BudgetVarianceResult {
  const rows: W09MonthlyVarianceRow[] = months.map((m) => {
    const planned = Number.isFinite(m.planned) ? round2(m.planned) : 0;
    const actual = Number.isFinite(m.actual) ? round2(m.actual) : 0;
    const forecast = Number.isFinite(m.forecast) ? round2(m.forecast) : actual;
    const varianceAmount = round2(actual - planned);
    const spendPct = planned > 0 ? round2((actual / planned) * 100) : null;
    const rag: RagStatus =
      spendPct !== null ? evaluateL12BudgetRag(spendPct, rules) : 'blocked';
    const cleanReason = (m.variance_reason ?? '').trim();
    const hasReason = cleanReason.length >= 6;
    const varianceStatus: 'on_track' | 'explained' | 'unexplained' =
      rag === 'green' ? 'on_track' : hasReason ? 'explained' : 'unexplained';

    return {
      month: m.month,
      planned,
      actual,
      forecast,
      variance_amount: varianceAmount,
      spend_pct: spendPct,
      rag_status: rag,
      variance_reason: hasReason
        ? cleanReason
        : rag === 'green'
          ? 'Within 95–105% L12 green band.'
          : 'Unexplained — root-cause variance explanation required.',
      variance_status: varianceStatus,
    };
  });

  const totalPlanned = round2(rows.reduce((a, r) => a + r.planned, 0));
  const totalActual = round2(rows.reduce((a, r) => a + r.actual, 0));
  const totalForecast = round2(rows.reduce((a, r) => a + r.forecast, 0));
  const ytdVariance = round2(totalActual - totalPlanned);
  const ytdSpendPct =
    totalPlanned > 0 ? round2((totalActual / totalPlanned) * 100) : null;
  const ytdRag: RagStatus =
    ytdSpendPct !== null ? evaluateL12BudgetRag(ytdSpendPct, rules) : 'blocked';
  const forecastVariance = round2(totalForecast - totalPlanned);
  const forecastSpendPct =
    totalPlanned > 0 ? round2((totalForecast / totalPlanned) * 100) : null;

  const thresholdMissing =
    materialOverspendThresholdPct === null ||
    !Number.isFinite(materialOverspendThresholdPct) ||
    materialOverspendThresholdPct <= 100;
  const materialOverspendBreached =
    !thresholdMissing &&
    ytdSpendPct !== null &&
    ytdSpendPct > (materialOverspendThresholdPct as number);

  return {
    total_planned: totalPlanned,
    total_actual: totalActual,
    total_forecast: totalForecast,
    ytd_variance_amount: ytdVariance,
    ytd_spend_pct: ytdSpendPct,
    ytd_rag: ytdRag,
    forecast_variance_amount: forecastVariance,
    forecast_spend_pct: forecastSpendPct,
    rows,
    red_months: rows.filter((r) => r.rag_status === 'red').map((r) => r.month),
    unexplained_red_or_amber_months: rows
      .filter((r) => r.variance_status === 'unexplained')
      .map((r) => r.month),
    material_overspend_threshold_pct: thresholdMissing
      ? null
      : round2(materialOverspendThresholdPct as number),
    material_overspend_threshold_missing: thresholdMissing,
    material_overspend_breached: materialOverspendBreached,
  };
}

/**
 * S2 deterministic calculation for W09 quote_comparison.
 * Requires human-set percentage weights summing to 100%.
 * If weights are missing, blank, or do not sum to 100%, scoring is blocked and W09 must ask for weights.
 */
export function calculateW09QuoteComparison(
  criteria: W09QuoteCriterionInput[],
  quotes: W09VendorQuoteInput[]
): W09QuoteComparisonResult {
  const hasCriteria = criteria.length > 0;
  const anyNullOrInvalid = criteria.some(
    (c) =>
      c.weight_pct === null ||
      typeof c.weight_pct !== 'number' ||
      !Number.isFinite(c.weight_pct) ||
      c.weight_pct <= 0
  );
  const weightSum = round2(
    criteria.reduce(
      (acc, c) =>
        acc +
        (typeof c.weight_pct === 'number' && Number.isFinite(c.weight_pct)
          ? c.weight_pct
          : 0),
      0
    )
  );
  const weightsValid =
    hasCriteria && !anyNullOrInvalid && Math.abs(weightSum - 100) <= 0.01;

  let weightsMissingReason: string | null = null;
  if (!hasCriteria) {
    weightsMissingReason =
      'No human-set evaluation criteria or weights were supplied for vendor quote comparison.';
  } else if (anyNullOrInvalid) {
    weightsMissingReason =
      'One or more vendor quote comparison criteria are missing a positive human-set weight (%).';
  } else if (Math.abs(weightSum - 100) > 0.01) {
    weightsMissingReason = `Human-set vendor comparison weights sum to ${weightSum}% (must equal 100%).`;
  }

  const rawRows: W09QuoteComparisonRow[] = quotes.map((q) => {
    if (!weightsValid) {
      return {
        vendor_id: q.vendor_id,
        vendor_name: q.vendor_name,
        quoted_price: round2(q.quoted_price),
        currency: q.currency,
        delivery_timeline_weeks: q.delivery_timeline_weeks,
        weighted_total: null,
        max_possible: 500,
        rank: null,
        blocked_reason: weightsMissingReason,
      };
    }

    let weightedSum = 0;
    for (const crit of criteria) {
      const score = Number(q.scores?.[crit.criterion_id]);
      if (!Number.isFinite(score) || score < 1 || score > 5) {
        return {
          vendor_id: q.vendor_id,
          vendor_name: q.vendor_name,
          quoted_price: round2(q.quoted_price),
          currency: q.currency,
          delivery_timeline_weeks: q.delivery_timeline_weeks,
          weighted_total: null,
          max_possible: 500,
          rank: null,
          blocked_reason: `Missing or invalid 1–5 score for criterion "${crit.label}" (${crit.criterion_id}).`,
        };
      }
      weightedSum += score * (crit.weight_pct as number);
    }

    return {
      vendor_id: q.vendor_id,
      vendor_name: q.vendor_name,
      quoted_price: round2(q.quoted_price),
      currency: q.currency,
      delivery_timeline_weeks: q.delivery_timeline_weeks,
      weighted_total: round2(weightedSum),
      max_possible: 500,
      rank: null,
      blocked_reason: null,
    };
  });

  const scored = rawRows
    .filter((r) => r.weighted_total !== null)
    .sort((a, b) => (b.weighted_total as number) - (a.weighted_total as number));
  scored.forEach((item, idx) => {
    item.rank = idx + 1;
  });

  return {
    weight_sum: weightSum,
    weights_valid: weightsValid,
    weights_missing_reason: weightsMissingReason,
    results: rawRows.sort((a, b) => (a.rank ?? 999) - (b.rank ?? 999)),
  };
}

/**
 * S2 deterministic calculation for W09 vendor_scorecard (service levels).
 */
export function calculateW09VendorScorecard(
  serviceResults: W09VendorServiceResultInput[]
): W09VendorScorecardRow[] {
  const byVendor = new Map<
    string,
    { vendor_name: string; total: number; met: number; breached: string[] }
  >();

  for (const r of serviceResults) {
    const existing = byVendor.get(r.vendor_id) ?? {
      vendor_name: r.vendor_name,
      total: 0,
      met: 0,
      breached: [],
    };
    existing.total += 1;
    if (r.met) {
      existing.met += 1;
    } else {
      existing.breached.push(`${r.sla_metric} (target: ${r.target}, actual: ${r.actual})`);
    }
    byVendor.set(r.vendor_id, existing);
  }

  return Array.from(byVendor.entries()).map(([vendor_id, info]) => ({
    vendor_id,
    vendor_name: info.vendor_name,
    slas_total: info.total,
    slas_met: info.met,
    sla_compliance_pct:
      info.total > 0 ? round2((info.met / info.total) * 100) : null,
    breached_metrics: info.breached,
  }));
}

// ---------------------------------------------------------------------------
// STEP 13: S2 Deterministic Calculations for Worker W10 (Overdue, 30/60/90d Expiry, Content Review)
// ---------------------------------------------------------------------------

function parseUtcDateMs(isoDate: string | null | undefined): number | null {
  if (!isoDate || typeof isoDate !== 'string') return null;
  const trimmed = isoDate.trim();
  if (!/^\d{4}-\d{2}-\d{2}/.test(trimmed)) return null;
  const ms = Date.parse(`${trimmed.slice(0, 10)}T00:00:00.000Z`);
  return Number.isNaN(ms) ? null : ms;
}

function diffUtcDays(fromIso: string, toIso: string): number | null {
  const fromMs = parseUtcDateMs(fromIso);
  const toMs = parseUtcDateMs(toIso);
  if (fromMs === null || toMs === null) return null;
  return Math.round((toMs - fromMs) / 86_400_000);
}

/**
 * S2 deterministic calculation for W10 overdue_list, expiry_list (30, 60, 90 days),
 * country requirement coverage, and L04 mandatory compliance rate.
 */
export function calculateW10ComplianceTracking(
  referenceDate: string,
  countriesInScope: string[],
  requirements: W10CountryRequirementInput[],
  records: W10TrainingRecordInput[],
  rules: CalculationRules
): W10S2ComplianceResult {
  const refDateClean =
    parseUtcDateMs(referenceDate) !== null
      ? referenceDate.trim().slice(0, 10)
      : new Date().toISOString().slice(0, 10);

  const normalizedScope = Array.from(
    new Set(
      [
        ...countriesInScope,
        ...records.map((r) => r.country_code),
      ]
        .map((c) => c.trim().toUpperCase())
        .filter(Boolean)
    )
  );

  const humanSuppliedReqs = requirements.filter((r) => r.supplied_by_human === true);
  const countriesWithSupplied = Array.from(
    new Set(
      humanSuppliedReqs
        .map((r) => r.country_code.trim().toUpperCase())
        .filter(Boolean)
    )
  );
  const suppliedSet = new Set(countriesWithSupplied);

  const missingRequirementCountries = normalizedScope.filter(
    (code) => !suppliedSet.has(code)
  );

  const unverifiedRequirementIds = humanSuppliedReqs
    .filter((r) => r.legal_verified !== true)
    .map((r) => r.requirement_id);

  const overdueList: W10OverdueItem[] = [];
  const expiry30: W10ExpiryItem[] = [];
  const expiry60: W10ExpiryItem[] = [];
  const expiry90: W10ExpiryItem[] = [];
  let compliantCount = 0;

  for (const rec of records) {
    const dueDiff = diffUtcDays(refDateClean, rec.due_date);
    const expDiff = rec.expiry_date ? diffUtcDays(refDateClean, rec.expiry_date) : null;

    const isUncompletedPastDue =
      rec.completed_date === null && dueDiff !== null && dueDiff < 0;
    const isExpired = expDiff !== null && expDiff < 0;

    if (isUncompletedPastDue || isExpired) {
      const daysOverdue = isExpired
        ? Math.abs(expDiff as number)
        : Math.abs(dueDiff as number);
      overdueList.push({
        record_id: rec.record_id,
        person_id: rec.person_id,
        country_code: rec.country_code.trim().toUpperCase(),
        role: rec.role,
        course_id: rec.course_id,
        course_title: rec.course_title,
        category: rec.category,
        due_date: rec.due_date,
        expiry_date: rec.expiry_date,
        days_overdue: daysOverdue,
        overdue_reason: isExpired ? 'expired' : 'uncompleted_past_due',
        triggers_l3: rec.category === 'legal' || rec.category === 'safety',
      });
      continue;
    }

    // Record is currently compliant / not past due
    if (rec.completed_date !== null) {
      compliantCount += 1;
    } else {
      // Upcoming due date (not yet overdue, not yet completed) — not counted as compliant yet
    }

    if (expDiff !== null && expDiff >= 0 && expDiff <= 90 && rec.expiry_date) {
      const bucket =
        expDiff <= 30
          ? ('30_days' as const)
          : expDiff <= 60
            ? ('60_days' as const)
            : ('90_days' as const);
      const item: W10ExpiryItem = {
        record_id: rec.record_id,
        person_id: rec.person_id,
        country_code: rec.country_code.trim().toUpperCase(),
        role: rec.role,
        course_id: rec.course_id,
        course_title: rec.course_title,
        category: rec.category,
        expiry_date: rec.expiry_date,
        days_until_expiry: expDiff,
        bucket,
      };
      if (bucket === '30_days') expiry30.push(item);
      else if (bucket === '60_days') expiry60.push(item);
      else expiry90.push(item);
    }
  }

  overdueList.sort((a, b) => b.days_overdue - a.days_overdue);
  expiry30.sort((a, b) => a.days_until_expiry - b.days_until_expiry);
  expiry60.sort((a, b) => a.days_until_expiry - b.days_until_expiry);
  expiry90.sort((a, b) => a.days_until_expiry - b.days_until_expiry);

  const totalRecords = records.length;
  const complianceRatePct =
    totalRecords > 0 ? round2((compliantCount / totalRecords) * 100) : null;

  let complianceRag: RagStatus = 'blocked';
  if (complianceRatePct !== null) {
    // L04 target is 98% — apply standard S2 achievement RAG rules
    const achievementPct = round2((complianceRatePct / 98) * 100);
    complianceRag = evaluateRagFromAchievement(achievementPct, rules);
  }

  const overdueLegalOrSafetyCount = overdueList.filter((o) => o.triggers_l3).length;
  const overduePolicyCount = overdueList.length - overdueLegalOrSafetyCount;

  return {
    reference_date: refDateClean,
    countries_in_scope: normalizedScope,
    countries_with_supplied_requirements: countriesWithSupplied,
    missing_requirement_countries: missingRequirementCountries,
    unverified_requirement_ids: unverifiedRequirementIds,
    total_records: totalRecords,
    compliant_count: compliantCount,
    overdue_count: overdueList.length,
    overdue_legal_or_safety_count: overdueLegalOrSafetyCount,
    overdue_policy_count: overduePolicyCount,
    compliance_rate_pct: complianceRatePct,
    compliance_rag: complianceRag,
    overdue_list: overdueList,
    expiry_30_days: expiry30,
    expiry_60_days: expiry60,
    expiry_90_days: expiry90,
    total_expiring_within_90_days:
      expiry30.length + expiry60.length + expiry90.length,
  };
}

/**
 * S2 deterministic calculation for W10 content_register review dates and ownership.
 */
export function calculateW10ContentGovernance(
  referenceDate: string,
  contentItems: W10ContentRegisterInput[]
): W10S2ContentGovernanceResult {
  const refDateClean =
    parseUtcDateMs(referenceDate) !== null
      ? referenceDate.trim().slice(0, 10)
      : new Date().toISOString().slice(0, 10);

  const items: W10ContentReviewItem[] = contentItems.map((item) => {
    const diff = diffUtcDays(refDateClean, item.review_date) ?? 0;
    const pastReview = diff < 0;
    const ownerClean = (item.owner ?? '').trim();
    return {
      content_id: item.content_id,
      title: item.title,
      owner: ownerClean,
      version: item.version,
      review_date: item.review_date,
      country_scope: item.country_scope,
      mandatory_linked: item.mandatory_linked,
      status: item.status,
      days_until_review: diff,
      past_review_date: pastReview,
      days_past_review: pastReview ? Math.abs(diff) : 0,
      due_within_30_days: !pastReview && diff <= 30,
      owner_missing: ownerClean.length === 0,
    };
  });

  const pastReviewItems = items
    .filter((i) => i.past_review_date)
    .sort((a, b) => b.days_past_review - a.days_past_review);

  const dueWithin30Count = items.filter((i) => i.due_within_30_days).length;
  const missingOwnerIds = items
    .filter((i) => i.owner_missing)
    .map((i) => i.content_id);

  return {
    reference_date: refDateClean,
    total_items: items.length,
    past_review_count: pastReviewItems.length,
    due_within_30_count: dueWithin30Count,
    missing_owner_ids: missingOwnerIds,
    items,
    past_review_items: pastReviewItems,
  };
}

// ---------------------------------------------------------------------------
// STEP 2: Full Operational Analytics Snapshot (No combined overall score!)
// ---------------------------------------------------------------------------

export function calculateAnalyticsSnapshot(
  dataset: OperationalDataset,
  config: KpiConfigStore
): AnalyticsSnapshot {
  const { rules } = config;
  const kpiById = new Map(config.kpis.map((k) => [k.id, k]));
  const getDef = (id: string): KpiDefinition => {
    const found = kpiById.get(id);
    if (!found) {
      throw new Error(`Missing KPI definition: ${id}`);
    }
    return found;
  };

  // L01 Plan delivery = summed sessions delivered / planned
  const sumDelivered = dataset.sessions.reduce((acc, s) => acc + s.delivered, 0);
  const sumPlanned = dataset.sessions.reduce((acc, s) => acc + s.planned, 0);
  const l01 = calculateRatioKpi(getDef('L01'), sumDelivered, sumPlanned, rules, true);

  // L02 Attendance = summed attendees / nominees
  const sumAttendees = dataset.sessions.reduce((acc, s) => acc + s.attendees, 0);
  const sumNominees = dataset.sessions.reduce((acc, s) => acc + s.nominees, 0);
  const l02 = calculateRatioKpi(getDef('L02'), sumAttendees, sumNominees, rules, true);

  // L03 Completion = completions / enrolments due
  const enrolmentsDue = dataset.enrolments.length;
  const completions = dataset.enrolments.filter((e) => e.completed_date !== null).length;
  const l03 = calculateRatioKpi(getDef('L03'), completions, enrolmentsDue, rules, true);

  // L04 Mandatory compliance = staff compliant / staff due
  const mandatoryDue = dataset.mandatory.length;
  const mandatoryCompliant = dataset.mandatory.filter(
    (m) => m.status === 'compliant'
  ).length;
  const l04 = calculateRatioKpi(
    getDef('L04'),
    mandatoryCompliant,
    mandatoryDue,
    rules,
    true
  );

  // L05 Learning gain = average post score - average pre score (paired records)
  const pairedScores = dataset.enrolments.filter(
    (e) =>
      e.pre_score !== null &&
      e.post_score !== null &&
      e.pre_score >= 0 &&
      e.pre_score <= 100 &&
      e.post_score >= 0 &&
      e.post_score <= 100
  );
  let l05: KpiResult;
  if (pairedScores.length === 0) {
    l05 = evaluateStandardKpi(
      getDef('L05'),
      null,
      null,
      0,
      rules,
      'Missing or zero denominator: no paired pre/post scores available.'
    );
  } else {
    const avgPre =
      pairedScores.reduce((acc, e) => acc + (e.pre_score as number), 0) /
      pairedScores.length;
    const avgPost =
      pairedScores.reduce((acc, e) => acc + (e.post_score as number), 0) /
      pairedScores.length;
    const gain = avgPost - avgPre;
    l05 = evaluateStandardKpi(
      getDef('L05'),
      gain,
      round2(avgPost - avgPre),
      pairedScores.length,
      rules,
      null
    );
  }

  // L06 Satisfaction = positive responses / responses
  const sumPositive = dataset.surveys.reduce((acc, s) => acc + s.positive, 0);
  const sumResponses = dataset.surveys.reduce((acc, s) => acc + s.responses, 0);
  const l06 = calculateRatioKpi(getDef('L06'), sumPositive, sumResponses, rules, true);

  // L07 Behaviour transfer = showing behaviour / observed
  const validObs = dataset.observations.filter(
    (o) => o.observed !== null && o.showing_behaviour !== null
  );
  const sumShowing = validObs.reduce(
    (acc, o) => acc + (o.showing_behaviour as number),
    0
  );
  const sumObserved = validObs.reduce((acc, o) => acc + (o.observed as number), 0);
  const l07 = calculateRatioKpi(getDef('L07'), sumShowing, sumObserved, rules, true);

  // L08 Time to competence = average days from joining to certification (lower is better)
  const certDurations: number[] = [];
  for (const person of dataset.people) {
    if (person.certified_date) {
      const joinMs = Date.parse(person.join_date);
      const certMs = Date.parse(person.certified_date);
      if (!Number.isNaN(joinMs) && !Number.isNaN(certMs) && certMs >= joinMs) {
        certDurations.push((certMs - joinMs) / (1000 * 60 * 60 * 24));
      }
    }
  }
  let l08: KpiResult;
  if (certDurations.length === 0) {
    l08 = evaluateStandardKpi(
      getDef('L08'),
      null,
      null,
      0,
      rules,
      'Missing or zero denominator: no certified staff dates available.'
    );
  } else {
    const totalDays = certDurations.reduce((acc, d) => acc + d, 0);
    const avgDays = totalDays / certDurations.length;
    l08 = evaluateStandardKpi(
      getDef('L08'),
      avgDays,
      round2(totalDays),
      certDurations.length,
      rules,
      null
    );
  }

  // L09 Internal fill rate = roles filled internally / roles filled
  const internalFills = dataset.vacancies.filter((v) => v.internal).length;
  const totalFills = dataset.vacancies.length;
  const l09 = calculateRatioKpi(getDef('L09'), internalFills, totalFills, rules, true);

  // L10 Successor readiness = critical roles with ready successor / critical roles
  const readySuccessors = dataset.critical_roles.filter(
    (c) => c.ready_successor
  ).length;
  const totalCritical = dataset.critical_roles.length;
  const l10 = calculateRatioKpi(
    getDef('L10'),
    readySuccessors,
    totalCritical,
    rules,
    true
  );

  // L11 Learning hours = summed hours / summed headcount (monthly average per person)
  const sumHours = dataset.learning_hours.reduce((acc, lh) => acc + lh.hours, 0);
  const sumHeadcount = dataset.learning_hours.reduce(
    (acc, lh) => acc + lh.headcount,
    0
  );
  const l11 = calculateRatioKpi(getDef('L11'), sumHours, sumHeadcount, rules, false);

  // L12 Budget use = summed actual / summed planned spend to date (band 95-105%)
  const sumActualSpend = dataset.budgets.reduce((acc, b) => acc + b.actual, 0);
  const sumPlannedSpend = dataset.budgets.reduce((acc, b) => acc + b.planned, 0);
  const l12 = calculateRatioKpi(
    getDef('L12'),
    sumActualSpend,
    sumPlannedSpend,
    rules,
    true
  );

  const kpis: KpiResult[] = [
    l01,
    l02,
    l03,
    l04,
    l05,
    l06,
    l07,
    l08,
    l09,
    l10,
    l11,
    l12,
  ];

  const statusCounts: Record<RagStatus, number> = {
    green: 0,
    amber: 0,
    red: 0,
    blocked: 0,
  };
  for (const k of kpis) {
    statusCounts[k.status] += 1;
  }

  const programmes = dataset.programmes.map((p) => calculateProgrammeFinance(p));
  const gaps = dataset.gaps
    .map((g) => calculateGapPriority(g))
    .sort((a, b) => (b.priority_score ?? -1) - (a.priority_score ?? -1));

  const validation = validateOperationalDataset(dataset);

  // Step 15: Deterministic 6-month trends, overdue compliance, and budget use summary (all S2)
  const trends: DashboardMonthlyTrendPoint[] = dataset.months.map((month) => {
    const budget = dataset.budgets.find((b) => b.month === month);
    const lh = dataset.learning_hours.find((item) => item.month === month);
    const monthSessions = dataset.sessions.filter((s) =>
      s.date.startsWith(month)
    );

    const budgetPlanned = budget?.planned ?? 0;
    const budgetActual = budget?.actual ?? 0;
    const budgetUsePct =
      budgetPlanned > 0 ? round2((budgetActual / budgetPlanned) * 100) : null;
    const budgetRag: RagStatus =
      budgetUsePct !== null ? evaluateL12BudgetRag(budgetUsePct, rules) : 'blocked';

    const lhTotal = lh?.hours ?? 0;
    const headcount = lh?.headcount ?? 0;
    const lhPerPerson = headcount > 0 ? round2(lhTotal / headcount) : null;

    const sessPlanned = monthSessions.reduce((acc, s) => acc + s.planned, 0);
    const sessDelivered = monthSessions.reduce((acc, s) => acc + s.delivered, 0);
    const sessNominees = monthSessions.reduce((acc, s) => acc + s.nominees, 0);
    const sessAttendees = monthSessions.reduce((acc, s) => acc + s.attendees, 0);

    return {
      month,
      budget_planned: round2(budgetPlanned),
      budget_actual: round2(budgetActual),
      budget_use_pct: budgetUsePct,
      budget_rag: budgetRag,
      learning_hours_total: round2(lhTotal),
      headcount,
      learning_hours_per_person: lhPerPerson,
      sessions_planned: sessPlanned,
      sessions_delivered: sessDelivered,
      plan_delivery_pct:
        sessPlanned > 0 ? round2((sessDelivered / sessPlanned) * 100) : null,
      attendance_pct:
        sessNominees > 0 ? round2((sessAttendees / sessNominees) * 100) : null,
    };
  });

  const overdueItems = dataset.mandatory
    .filter((m) => m.status === 'overdue')
    .map((m) => ({
      person_id: m.person_id,
      course_id: m.course_id,
      due_date: m.due_date,
      expiry_date: m.expiry_date,
      status: 'overdue' as const,
    }));
  const expiringSoonCount = dataset.mandatory.filter(
    (m) => m.status === 'expiring_soon'
  ).length;

  const overdueCompliance: OverdueComplianceSummary = {
    total_mandatory: mandatoryDue,
    compliant_count: mandatoryCompliant,
    overdue_count: overdueItems.length,
    expiring_soon_count: expiringSoonCount,
    compliance_rate_pct: l04.actual,
    l04_status: l04.status,
    overdue_items: overdueItems,
  };

  const budgetSummary: BudgetUseSummary = {
    total_planned: round2(sumPlannedSpend),
    total_actual: round2(sumActualSpend),
    variance_amount: round2(sumActualSpend - sumPlannedSpend),
    budget_use_pct: l12.actual,
    l12_status: l12.status,
    green_band_min: rules.l12GreenMinPct,
    green_band_max: rules.l12GreenMaxPct,
  };

  return {
    dataLabel: dataset.data_label,
    organisationSetting: dataset.organisation_setting,
    noCombinedScorePolicy: true,
    calculatedAt: new Date().toISOString(),
    seedCounts: {
      sites: dataset.sites.length,
      people: dataset.people.length,
      programmes: dataset.programmes.length,
      months: dataset.months.length,
      sessions: dataset.sessions.length,
      enrolments: dataset.enrolments.length,
      surveys: dataset.surveys.length,
      observations: dataset.observations.length,
      mandatory: dataset.mandatory.length,
      critical_roles: dataset.critical_roles.length,
      vacancies: dataset.vacancies.length,
      gaps: dataset.gaps.length,
    },
    kpis,
    statusCounts,
    programmes,
    gaps,
    validation,
    rules,
    trends,
    overdueCompliance,
    budgetSummary,
  };
}
