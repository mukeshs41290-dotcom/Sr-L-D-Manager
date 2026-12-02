import type {
  AgentRecord,
  AnalyticsSnapshot,
  ApprovalLevel,
  DutyRecord,
  OperationalDataset,
  ResultDeliverable,
  ResultEnvelope,
  TaskEnvelope,
} from '../../shared/types.ts';
import { buildWorkerSystemInstruction } from './shared-contract.ts';
import { W01_SYSTEM_INSTRUCTION } from './w01Worker.ts';
import { W02_SYSTEM_INSTRUCTION } from './w02Worker.ts';
import { W03_SYSTEM_INSTRUCTION } from './w03Worker.ts';
import { W04_SYSTEM_INSTRUCTION } from './w04Worker.ts';
import { W05_SYSTEM_INSTRUCTION } from './w05Worker.ts';
import { W06_SYSTEM_INSTRUCTION } from './w06Worker.ts';
import { W07_SYSTEM_INSTRUCTION } from './w07Worker.ts';
import { W08_SYSTEM_INSTRUCTION } from './w08Worker.ts';
import { W09_SYSTEM_INSTRUCTION } from './w09Worker.ts';
import { W10_SYSTEM_INSTRUCTION } from './w10Worker.ts';
import { W11_SYSTEM_INSTRUCTION } from './w11Worker.ts';

export interface WorkerRuntimeOptions {
  /** Test hook: causes the first attempt for a worker to omit evidence so M0 rejects & retries once */
  simulateMissingEvidenceOnce?: boolean;
  /** Test hook: causes all attempts to omit evidence so M0 marks task partial after 1 retry */
  simulatePersistentInvalid?: boolean;
}

export interface PlaceholderWorkerDescriptor {
  id: string;
  systemInstruction: string;
}

export function getAllWorkerSystemInstructions(
  agents: AgentRecord[]
): PlaceholderWorkerDescriptor[] {
  return agents
    .filter((a) => a.kind === 'worker')
    .map((w) => ({
      id: w.id,
      systemInstruction:
        w.id === 'W01'
          ? W01_SYSTEM_INSTRUCTION
          : w.id === 'W02'
            ? W02_SYSTEM_INSTRUCTION
            : w.id === 'W03'
              ? W03_SYSTEM_INSTRUCTION
              : w.id === 'W04'
                ? W04_SYSTEM_INSTRUCTION
                : w.id === 'W05'
                  ? W05_SYSTEM_INSTRUCTION
                  : w.id === 'W06'
                    ? W06_SYSTEM_INSTRUCTION
                    : w.id === 'W07'
                      ? W07_SYSTEM_INSTRUCTION
                      : w.id === 'W08'
                        ? W08_SYSTEM_INSTRUCTION
                        : w.id === 'W09'
                          ? W09_SYSTEM_INSTRUCTION
                          : w.id === 'W10'
                            ? W10_SYSTEM_INSTRUCTION
                            : w.id === 'W11'
                              ? W11_SYSTEM_INSTRUCTION
                              : buildWorkerSystemInstruction(w.id, w.name, w.description),
    }));
}

function getDutyMeta(
  duties: DutyRecord[],
  dutyId: string,
  fallbackLevel: ApprovalLevel
): DutyRecord {
  const found = duties.find((d) => d.id === dutyId);
  if (found) return found;
  return {
    id: dutyId,
    owner: 'W01',
    mode: 'DRAFT',
    level: fallbackLevel,
    duty: 'Specified duty',
  };
}

function addDaysIso(days: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * Placeholder workers W01–W11 (Step 3).
 * Every worker embeds SHARED_WORKER_CONTRACT in its system instruction and returns a
 * structured ResultEnvelope using ONLY supplied S2 numbers and anonymous IDs.
 * W11 explicitly marks drafts 'Not yet quality reviewed'.
 */
export function runPlaceholderWorker(
  task: TaskEnvelope,
  context: {
    duties: DutyRecord[];
    agents: AgentRecord[];
    snapshot: AnalyticsSnapshot | null;
    dataset: OperationalDataset;
    attempt: number;
    options?: WorkerRuntimeOptions;
  }
): ResultEnvelope {
  const { duties, snapshot, dataset, attempt, options } = context;

  // Test hook to exercise M0's reject-and-retry-once code path
  if (
    options?.simulatePersistentInvalid ||
    (options?.simulateMissingEvidenceOnce && attempt === 1)
  ) {
    return {
      task_id: task.task_id,
      worker_id: task.worker_id,
      status: 'complete',
      findings: [
        {
          evidence: '', // Intentionally blank to trigger S1/M0 rejection
          likely_cause: 'Hypothesis pending evidence.',
          confidence: 'low',
        },
      ],
      deliverables: [],
      escalations: [],
      missing_data: [],
      assumptions: ['Placeholder test failure injected on attempt ' + attempt],
      questions: [],
    };
  }

  const kpiById = new Map((snapshot?.kpis ?? []).map((k) => [k.id, k]));
  const dueSoon = addDaysIso(5);
  const dueMonth = addDaysIso(14);

  const makeDeliverable = (
    dutyId: string,
    type: string,
    framework: string,
    whyFramework: string,
    content: Record<string, unknown>,
    successMeasure: string,
    overrideLevel?: ApprovalLevel
  ): ResultDeliverable => {
    const reg = getDutyMeta(duties, dutyId, overrideLevel ?? 'L1');
    return {
      duty_id: reg.id,
      type,
      content,
      framework,
      why_framework: whyFramework,
      mode: reg.mode,
      approval_level: overrideLevel ?? reg.level,
      owner: task.worker_id,
      due_date: task.due_at || dueSoon,
      success_measure: successMeasure,
    };
  };

  switch (task.worker_id) {
    // W01–W10 (Steps 4–13) are implemented in w01Worker.ts–w10Worker.ts
    case 'W11':
    default: {
      // W11 placeholder MUST mark drafts 'Not yet quality reviewed'
      return {
        task_id: task.task_id,
        worker_id: 'W11',
        status: 'complete',
        findings: [
          {
            evidence: `W11 placeholder inspected ${Array.isArray(task.inputs?.draft_ids) ? task.inputs.draft_ids.length : 0} draft output(s) routed via M0 before S3 human approval.`,
            likely_cause:
              'Hypothesis: full automated W11 rubric checks are scheduled for a later build step; drafts are marked explicitly so human approvers know full quality review has not run.',
            confidence: 'high',
          },
        ],
        deliverables: [
          {
            duty_id: 'W11-REVIEW',
            type: 'Quality Review Gate Note (Placeholder)',
            content: {
              placeholder: true,
              quality_status: 'Not yet quality reviewed',
              draft_ids: task.inputs?.draft_ids ?? [],
              note: 'Not yet quality reviewed',
            },
            framework: 'Independent Quality Gate (Placeholder)',
            why_framework:
              'Ensures every draft passes through W11 before S3 human approval while honestly flagging placeholder review status.',
            mode: 'DRAFT',
            approval_level: 'L0',
            owner: 'W11',
            due_date: dueMonth,
            success_measure: 'Human approver sees explicit quality status before deciding.',
          },
        ],
        escalations: [],
        missing_data: [],
        assumptions: ['W11 is a Step 3 placeholder and marks every draft "Not yet quality reviewed".'],
        questions: [],
      };
    }
  }
}
