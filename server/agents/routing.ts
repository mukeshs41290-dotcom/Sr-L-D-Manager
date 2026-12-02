import type { TriggerDefinition, TriggerId } from '../../shared/types.ts';

export const DAILY_HOURLY_PLAN: Array<{ time: string; block: string }> = [
  { time: '08:30', block: 'Dashboard check' },
  { time: '09:00', block: 'Stand-up' },
  { time: '09:30', block: 'Stakeholder meeting' },
  { time: '10:30', block: 'Design work' },
  { time: '12:30', block: 'Reviews' },
  { time: '13:00', block: 'Break' },
  { time: '14:00', block: 'Delivery or observation' },
  { time: '15:00', block: 'Coaching' },
  { time: '15:45', block: 'Data' },
  { time: '16:30', block: 'Platform, vendors, budget' },
  { time: '17:15', block: 'Day close' },
];

export const WEEKLY_DAY_FOCUS: Array<{ slot: string; focus: string }> = [
  { slot: 'Mon', focus: 'Plan' },
  { slot: 'Tue', focus: 'Business partnering' },
  { slot: 'Wed', focus: 'Design' },
  { slot: 'Thu', focus: 'Delivery and field' },
  { slot: 'Fri', focus: 'Measure' },
];

export const MONTHLY_WEEK_FOCUS: Array<{ slot: string; focus: string }> = [
  { slot: 'Week 1', focus: 'Data, compliance, budget' },
  { slot: 'Week 2', focus: 'Stakeholders' },
  { slot: 'Week 3', focus: 'Quality and LMS clean-up' },
  { slot: 'Week 4', focus: 'One-to-ones, vendors, next calendar' },
];

export const TRIGGER_DEFINITIONS: TriggerDefinition[] = [
  // Scheduled Triggers (manual run buttons)
  {
    id: 'daily_open',
    category: 'scheduled',
    label: 'Daily Open',
    description:
      'S2 check; W05 alerts, W10 overdue training, W04 sessions, W08 stand-up. M0 builds the hourly plan.',
    workers: ['W05', 'W10', 'W04', 'W08'],
    parallelGroups: [['W05', 'W10', 'W04', 'W08']],
    maxPriorities: 3,
  },
  {
    id: 'daily_close',
    category: 'scheduled',
    label: 'Daily Close',
    description:
      "Log decisions and risks, open items, and tomorrow's top three.",
    workers: ['W08', 'W01'],
    parallelGroups: [['W08', 'W01']],
    maxPriorities: 3,
  },
  {
    id: 'weekly',
    category: 'scheduled',
    label: 'Weekly Review',
    description:
      'W01, W04, W05, W06, W08, W09, W10 -> one-page weekly update (progress, risks, next actions) and Mon–Fri focus.',
    workers: ['W04', 'W05', 'W06', 'W08', 'W09', 'W10', 'W01'],
    parallelGroups: [['W04', 'W05', 'W06', 'W08', 'W09', 'W10'], ['W01']],
    maxPriorities: 5,
  },
  {
    id: 'monthly',
    category: 'scheduled',
    label: 'Monthly Cycle',
    description:
      'S2 scorecard -> W04–W10 -> W01 monthly dashboard and calendar with Weeks 1–4 focus.',
    workers: ['W04', 'W05', 'W06', 'W07', 'W08', 'W09', 'W10', 'W01'],
    parallelGroups: [['W04', 'W05', 'W06', 'W07', 'W08', 'W09', 'W10'], ['W01']],
    maxPriorities: 5,
  },
  {
    id: 'quarterly',
    category: 'scheduled',
    label: 'Quarterly Business Review',
    description:
      'W06 behaviour and results, W02 refresh needs, W07 talent review, W03 content audit, W05 access/integration review, W10 privacy -> W01 business review.',
    workers: ['W06', 'W02', 'W07', 'W03', 'W05', 'W10', 'W01'],
    parallelGroups: [['W06', 'W02', 'W07', 'W03', 'W05', 'W10'], ['W01']],
    maxPriorities: 5,
  },
  {
    id: 'annual',
    category: 'scheduled',
    label: 'Annual Plan',
    description:
      'W02 organisation needs -> W01 strategy and plan -> W09 budget, W05 technology, W08 headcount, W10 calendar -> W01 business case -> L2 approval.',
    workers: ['W02', 'W01', 'W09', 'W05', 'W08', 'W10'],
    parallelGroups: [['W02'], ['W01'], ['W09', 'W05', 'W08', 'W10']],
    maxPriorities: 5,
  },

  // Event Triggers
  {
    id: 'training_request',
    category: 'event',
    label: 'Training Request',
    description: 'Routes to W02 (W01 support).',
    workers: ['W02', 'W01'],
    parallelGroups: [['W02', 'W01']],
    maxPriorities: 3,
  },
  {
    id: 'approved_needs_analysis',
    category: 'event',
    label: 'Approved Needs Analysis',
    description: 'Routes to W03 for objectives and design.',
    workers: ['W03'],
    parallelGroups: [['W03']],
    maxPriorities: 3,
  },
  {
    id: 'course_approved_for_launch',
    category: 'event',
    label: 'Course Approved for Launch',
    description: 'Routes in parallel to W05, W04, W10.',
    workers: ['W05', 'W04', 'W10'],
    parallelGroups: [['W05', 'W04', 'W10']],
    maxPriorities: 3,
  },
  {
    id: 'lms_error',
    category: 'event',
    label: 'LMS Error',
    description: 'Routes to W05 for platform diagnosis and data quality.',
    workers: ['W05'],
    parallelGroups: [['W05']],
    maxPriorities: 3,
  },
  {
    id: 'pilot_or_session_results',
    category: 'event',
    label: 'Pilot or Session Results',
    description: 'Routes to W06 evaluation and W03 revision.',
    workers: ['W06', 'W03'],
    parallelGroups: [['W06'], ['W03']],
    maxPriorities: 3,
  },
  {
    id: 'new_leader_or_successor_need',
    category: 'event',
    label: 'New Leader or Successor Need',
    description: 'Routes to W07 for pipeline and succession evidence.',
    workers: ['W07'],
    parallelGroups: [['W07']],
    maxPriorities: 3,
  },
  {
    id: 'vendor_quote_or_renewal',
    category: 'event',
    label: 'Vendor Quote or Renewal',
    description: 'Routes to W09 for budget and vendor contract review.',
    workers: ['W09'],
    parallelGroups: [['W09']],
    maxPriorities: 3,
  },
  {
    id: 'team_workload_issue',
    category: 'event',
    label: 'Team Workload Issue',
    description: 'Routes to W08 for team work allocation and stand-up plan.',
    workers: ['W08'],
    parallelGroups: [['W08']],
    maxPriorities: 3,
  },
  {
    id: 'content_review_due',
    category: 'event',
    label: 'Content Review Due',
    description: 'Routes to W10 governance (W03 support).',
    workers: ['W10', 'W03'],
    parallelGroups: [['W10', 'W03']],
    maxPriorities: 3,
  },
  {
    id: 'l3_alert',
    category: 'event',
    label: 'L3 Escalation Alert',
    description:
      'Privacy breach, unmet legal or safety training, grievance, misconduct, or material overspend -> Alert human first, agent takes NO action.',
    workers: [],
    parallelGroups: [],
    isL3: true,
    maxPriorities: 3,
  },

  // New Programme Workflow (5 stages)
  {
    id: 'new_programme_stage_1',
    category: 'workflow',
    label: 'New Programme · Stage 1 (Gate 1)',
    description:
      'W02 needs analysis -> W11 -> GATE 1 (L1): sponsor problem confirmed. If cause is not knowledge or skill, name the owner and stop.',
    workers: ['W02'],
    parallelGroups: [['W02']],
    gateLabel: 'GATE 1 (L1): Sponsor problem confirmed',
    maxPriorities: 3,
  },
  {
    id: 'new_programme_stage_2',
    category: 'workflow',
    label: 'New Programme · Stage 2 (Gate 2)',
    description: 'W03 design document -> W11 -> GATE 2 (L1): design sign-off.',
    workers: ['W03'],
    parallelGroups: [['W03']],
    gateLabel: 'GATE 2 (L1): Design sign-off',
    maxPriorities: 3,
  },
  {
    id: 'new_programme_stage_3',
    category: 'workflow',
    label: 'New Programme · Stage 3 (Build Pack)',
    description:
      'W03 materials and assessments; then W04 delivery kit, W05 LMS sheet, W09 cost, W10 compliance in parallel -> W11.',
    workers: ['W03', 'W04', 'W05', 'W09', 'W10'],
    parallelGroups: [['W03'], ['W04', 'W05', 'W09', 'W10']],
    maxPriorities: 3,
  },
  {
    id: 'new_programme_stage_4',
    category: 'workflow',
    label: 'New Programme · Stage 4 (Pilot & Gate 3)',
    description:
      'W03 pilot plan; human enters pilot results -> fixes -> GATE 3 (L1, or L2 for mandatory change): launch.',
    workers: ['W03'],
    parallelGroups: [['W03']],
    gateLabel: 'GATE 3 (L1, or L2 for mandatory change): Launch',
    maxPriorities: 3,
  },
  {
    id: 'new_programme_stage_5',
    category: 'workflow',
    label: 'New Programme · Stage 5 (Post-Launch Evaluation)',
    description:
      'W06 evaluates at end, day 30–90 and day 90–180 -> W01 updates the plan.',
    workers: ['W06', 'W01'],
    parallelGroups: [['W06'], ['W01']],
    maxPriorities: 3,
  },
];

export const TRIGGER_MAP = new Map<TriggerId, TriggerDefinition>(
  TRIGGER_DEFINITIONS.map((t) => [t.id, t])
);

const L3_KEYWORDS: Array<{ category: string; pattern: RegExp }> = [
  {
    category: 'Privacy or security breach',
    pattern: /\b(privacy breach|data breach|security breach|pii leak|unauthorised access)\b/i,
  },
  {
    category: 'Unmet legal or safety training',
    pattern: /\b(unmet legal|safety training breach|regulatory breach|illegal operation|safety violation)\b/i,
  },
  {
    category: 'Grievance or misconduct',
    pattern: /\b(grievance|misconduct|harassment|disciplinary|whistleblow)\b/i,
  },
  {
    category: 'Material overspend',
    pattern: /\b(material overspend|unauthorised spend|fraud|budget breach)\b/i,
  },
];

export function detectL3Matter(
  trigger: TriggerId,
  note?: string
): { isL3: boolean; category: string; summary: string } | null {
  if (trigger === 'l3_alert') {
    const cleanNote = note?.trim();
    return {
      isL3: true,
      category: 'L3 Escalation Event',
      summary:
        cleanNote ||
        'L3 trigger raised (privacy/security breach, unmet legal/safety training, grievance, misconduct, or material overspend). Agent takes no action.',
    };
  }
  if (note && note.trim().length > 0) {
    for (const rule of L3_KEYWORDS) {
      if (rule.pattern.test(note)) {
        return {
          isL3: true,
          category: rule.category,
          summary: `Input flagged potential L3 matter (${rule.category}): "${note.trim().slice(0, 160)}". Agent takes no action.`,
        };
      }
    }
  }
  return null;
}
