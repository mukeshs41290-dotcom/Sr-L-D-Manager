import type {
  AgentRecord,
  AnalyticsSnapshot,
  ApprovalLevel,
  DemoRoleId,
  OperationalDataset,
  ReportPackDetail,
  ReportPackSummary,
  RunRecord,
  SystemSettings,
  WorkerActivityRecord,
} from '../../shared/types.ts';
import { appendAuditLog, canRoleApproveLevel } from './s3ApprovalAudit.ts';

/**
 * Computes real per-worker status, last run metadata, and latest persisted output
 * across M0 and W01–W11 from persisted server state.
 */
export function buildWorkerActivityMap(
  agents: AgentRecord[],
  dataset: OperationalDataset,
  settings: SystemSettings
): Record<string, WorkerActivityRecord> {
  const result: Record<string, WorkerActivityRecord> = {};

  for (const agent of agents) {
    if (agent.kind === 'service') continue;
    const id = agent.id;
    const isSystemPaused = Boolean(settings.systemPaused);
    const isWorkerPaused = Boolean(settings.pausedWorkers?.[id]);
    const status: WorkerActivityRecord['status'] = isSystemPaused
      ? 'system_paused'
      : isWorkerPaused
        ? 'paused'
        : 'active';

    const matchingOutputs = dataset.agent_outputs.filter(
      (o) => o.worker_id === id
    );
    const latestOut = matchingOutputs[0] ?? null;

    let lastRunAt: string | null = null;
    let lastRunId: string | null = null;
    let lastTrigger: string | null = null;
    let lastStatus: string | null = null;
    let totalRuns = 0;

    if (id === 'M0') {
      totalRuns = dataset.runs.length;
      const latestRun = dataset.runs[0] ?? null;
      if (latestRun) {
        lastRunAt = latestRun.completed_at;
        lastRunId = latestRun.run_id;
        lastTrigger = latestRun.trigger_label;
        lastStatus = latestRun.pack.l3_halted_action ? 'L3 Halt' : 'Complete';
      }
    } else {
      for (const run of dataset.runs) {
        const trace = run.traces.find((t) => t.worker_id === id);
        if (trace) {
          totalRuns += 1;
          if (!lastRunAt) {
            lastRunAt = run.completed_at;
            lastRunId = run.run_id;
            lastTrigger = run.trigger_label;
            lastStatus = trace.final_status;
          }
        }
      }
      // Also account for direct workbench runs logged as outputs even without an M0 run
      if (latestOut && (!lastRunAt || latestOut.created_at > lastRunAt)) {
        lastRunAt = latestOut.created_at;
        lastRunId = latestOut.run_id;
        lastTrigger = `${id} Workbench`;
        lastStatus = latestOut.payload.status;
      }
      if (totalRuns === 0 && matchingOutputs.length > 0) {
        totalRuns = matchingOutputs.length;
      }
    }

    result[id] = {
      worker_id: id,
      status,
      last_run_at: lastRunAt,
      last_run_id: lastRunId,
      last_trigger: lastTrigger,
      last_status: lastStatus,
      total_runs: totalRuns,
      total_outputs: matchingOutputs.length,
      latest_output: latestOut
        ? {
            output_id: latestOut.output_id,
            title: latestOut.title,
            duty_id: latestOut.duty_id,
            version: latestOut.version,
            status: latestOut.status,
            quality_status: latestOut.quality_status,
            created_at: latestOut.created_at,
            payload: latestOut.payload,
          }
        : null,
    };
  }

  return result;
}

function requiredLevelForRunPack(run: RunRecord): ApprovalLevel {
  if (run.trigger === 'annual' || run.trigger === 'quarterly') {
    return 'L2';
  }
  return 'L1';
}

export function approveRunPack(params: {
  dataset: OperationalDataset;
  runId: string;
  role: DemoRoleId;
  note?: string;
}):
  | { ok: true; run: RunRecord }
  | { ok: false; status: number; error: string } {
  const { dataset, runId, role, note } = params;
  const run = dataset.runs.find((r) => r.run_id === runId);
  if (!run) {
    return { ok: false, status: 404, error: `Run "${runId}" not found.` };
  }

  const level = requiredLevelForRunPack(run);
  const perm = canRoleApproveLevel(role, level);
  if (!perm.allowed) {
    appendAuditLog(dataset, {
      actor_role: role,
      action: 'report_pack_approval_denied',
      entity_type: 'run',
      entity_id: runId,
      detail: perm.reason ?? 'Forbidden.',
    });
    return { ok: false, status: 403, error: perm.reason ?? 'Forbidden.' };
  }

  const now = new Date().toISOString();
  run.pack_approval_status = 'Approved';
  run.pack_approved_by = role;
  run.pack_approved_at = now;
  run.pack_approval_note = note?.trim() || null;

  appendAuditLog(dataset, {
    actor_role: role,
    action: 'report_pack_approved',
    entity_type: 'run',
    entity_id: runId,
    detail: `Approved M0 pack ${run.pack.pack_id} (${run.trigger_label}, ${level}) for S4 Markdown export and distribution.`,
  });

  return { ok: true, run };
}

/**
 * Lists all S4 exportable packs (M0 Run Packs + S3 Deliverable Packs).
 * Viewer role sees Approved items ONLY.
 */
export function listReportPacks(
  dataset: OperationalDataset,
  role: DemoRoleId
): ReportPackSummary[] {
  const packs: ReportPackSummary[] = [];

  for (const run of dataset.runs) {
    const status: 'Draft' | 'Approved' =
      run.pack_approval_status === 'Approved' ? 'Approved' : 'Draft';
    if (role === 'viewer' && status !== 'Approved') continue;

    const level = requiredLevelForRunPack(run);
    const perm = canRoleApproveLevel(role, level);
    packs.push({
      pack_id: `RUNPACK-${run.run_id}`,
      source_type: 'm0_run',
      source_id: run.run_id,
      title: `M0 Manager Pack — ${run.trigger_label}`,
      subtitle: `${run.run_id} · Workers: ${run.dispatched_workers.join(', ') || 'None (L3 halt)'}`,
      status,
      approval_level: level,
      approved_by: run.pack_approved_by ?? null,
      approved_at: run.pack_approved_at ?? null,
      created_at: run.completed_at,
      w11_note: run.w11_review_note,
      mode_used: run.mode_used,
      is_draft_watermarked: status !== 'Approved',
      can_approve: status !== 'Approved' && perm.allowed,
    });
  }

  for (const approval of dataset.approvals) {
    const isApproved =
      approval.status === 'Approved' ||
      approval.status === 'In progress' ||
      approval.status === 'Done' ||
      approval.status === 'Reviewed';
    if (role === 'viewer' && !isApproved) continue;

    const status: 'Draft' | 'Approved' = isApproved ? 'Approved' : 'Draft';
    const perm = canRoleApproveLevel(role, approval.level);
    packs.push({
      pack_id: `APRPACK-${approval.approval_id}`,
      source_type: 's3_approval',
      source_id: approval.approval_id,
      title: `${approval.duty_id} · ${approval.title}`,
      subtitle: `${approval.approval_id} · Owner ${approval.worker_id} · v${approval.version ?? 1} · S3 state: ${approval.status}`,
      status,
      approval_level: approval.level,
      approved_by: isApproved ? approval.decided_by : null,
      approved_at: isApproved ? approval.decided_at : null,
      created_at: approval.created_at,
      w11_note: approval.quality_note,
      mode_used: 'demo_saved',
      is_draft_watermarked: !isApproved,
      can_approve: approval.status === 'Pending approval' && perm.allowed,
    });
  }

  return packs.sort((a, b) => b.created_at.localeCompare(a.created_at));
}

function formatKpiLine(
  id: string,
  name: string,
  actual: number | null,
  target: number,
  status: string,
  blockedReason: string | null
): string {
  const actualStr = actual !== null ? String(actual) : 'Blocked';
  const reason = blockedReason ? ` — ${blockedReason}` : '';
  return `- **${id} ${name}**: ${actualStr} (Target: ${target}) · Status: **${status.toUpperCase()}**${reason}`;
}

export function renderReportPackMarkdown(params: {
  packId: string;
  dataset: OperationalDataset;
  snapshot: AnalyticsSnapshot;
  role: DemoRoleId;
}):
  | { ok: true; detail: ReportPackDetail }
  | { ok: false; status: number; error: string } {
  const { packId, dataset, snapshot, role } = params;
  const allPacks = listReportPacks(dataset, role);
  const summary = allPacks.find((p) => p.pack_id === packId);

  if (!summary) {
    // Check if it exists as a draft blocked from Viewer
    const headPacks = listReportPacks(dataset, 'head_of_ld');
    if (role === 'viewer' && headPacks.some((p) => p.pack_id === packId)) {
      return {
        ok: false,
        status: 403,
        error: 'Viewer role can only preview and export Approved packs.',
      };
    }
    return { ok: false, status: 404, error: `Report pack "${packId}" not found.` };
  }

  const lines: string[] = [];

  if (summary.is_draft_watermarked) {
    lines.push('> **DRAFT — NOT APPROVED FOR DISTRIBUTION**');
    lines.push(
      `> Watermark: This pack is in **Draft** state (${summary.approval_level} human approval required before release).`
    );
    lines.push('');
  } else {
    lines.push(
      `> **APPROVED PACK** · Approved by \`${summary.approved_by ?? 'human'}\` on \`${summary.approved_at ?? summary.created_at}\` (${summary.approval_level})`
    );
    lines.push('');
  }

  lines.push(`# ${summary.title}`);
  lines.push('');
  lines.push(`- **Data Notice:** ${dataset.data_label} (${dataset.organisation_setting})`);
  lines.push(`- **Pack ID:** \`${summary.pack_id}\``);
  lines.push(`- **Status:** ${summary.status} (${summary.approval_level})`);
  lines.push(`- **Generated:** ${summary.created_at}`);
  lines.push(`- **W11 Quality Gate:** ${summary.w11_note}`);
  lines.push('');

  if (summary.source_type === 'm0_run') {
    const run = dataset.runs.find((r) => r.run_id === summary.source_id)!;
    lines.push('## Executive Summary');
    lines.push('');
    lines.push(run.pack.summary);
    lines.push('');

    lines.push('## 1. Escalations (L3 First)');
    lines.push('');
    if (run.pack.escalations.length === 0) {
      lines.push('- None detected in this run.');
    } else {
      for (const esc of run.pack.escalations) {
        lines.push(
          `- **[${esc.level}] ${esc.category}** (Agent action taken: \`${esc.action_taken}\`): ${esc.summary}`
        );
      }
    }
    lines.push('');

    lines.push('## 2. KPI Exceptions (Authoritative S2 Figures)');
    lines.push('');
    if (!run.pack.s2_available) {
      lines.push('- S2 calculation engine was unavailable; no KPI scores shown.');
    } else if (run.pack.kpi_exceptions.length === 0) {
      lines.push('- No Red, Amber, or Blocked KPI exceptions.');
    } else {
      for (const kpi of run.pack.kpi_exceptions) {
        lines.push(
          formatKpiLine(
            kpi.id,
            kpi.name,
            kpi.actual,
            kpi.target,
            kpi.status,
            kpi.blockedReason
          )
        );
      }
    }
    lines.push('');

    lines.push('## 3. Top Priorities');
    lines.push('');
    if (run.pack.top_priorities.length === 0) {
      lines.push('- None listed.');
    } else {
      for (const p of run.pack.top_priorities) {
        lines.push(
          `${p.rank}. **${p.title}** — Owner: \`${p.owner}\` · Due: \`${p.due_date}\` · ${p.reason}`
        );
      }
    }
    lines.push('');

    lines.push('## 4. Waiting Approvals (S3)');
    lines.push('');
    if (run.pack.waiting_approvals.length === 0) {
      lines.push('- No pending approvals queued.');
    } else {
      for (const item of run.pack.waiting_approvals) {
        lines.push(
          `- \`${item.approval_id}\` **${item.duty_id} ${item.title}** (${item.level}, Owner ${item.worker_id}, Due ${item.due_date}) — W11: ${item.quality_note}`
        );
      }
    }
    lines.push('');

    lines.push('## 5. Overdue Items');
    lines.push('');
    if (run.pack.overdue.length === 0) {
      lines.push('- No overdue items.');
    } else {
      for (const od of run.pack.overdue) {
        lines.push(
          `- **${od.title}** (Owner \`${od.owner}\`, Due \`${od.due_date}\`)`
        );
      }
    }
    lines.push('');

    lines.push('## 6. Missing Data & Failed Tasks');
    lines.push('');
    if (run.pack.missing_data_and_failed_tasks.length === 0) {
      lines.push('- No missing data or failed tasks.');
    } else {
      for (const md of run.pack.missing_data_and_failed_tasks) {
        lines.push(`- **${md.source}** (Owner: ${md.data_owner}): ${md.detail}`);
      }
    }
    lines.push('');

    if (run.pack.hourly_plan && run.pack.hourly_plan.length > 0) {
      lines.push('## Daily Open Hourly Plan (08:30–17:15)');
      lines.push('');
      lines.push('| Time | Focus Block |');
      lines.push('| --- | --- |');
      for (const slot of run.pack.hourly_plan) {
        lines.push(`| ${slot.time} | ${slot.block} |`);
      }
      lines.push('');
    }
  } else {
    const approval = dataset.approvals.find(
      (a) => a.approval_id === summary.source_id
    )!;
    const output = dataset.agent_outputs.find(
      (o) => o.output_id === approval.output_id
    );

    lines.push('## Deliverable Details');
    lines.push('');
    lines.push(`- **Approval ID:** \`${approval.approval_id}\``);
    lines.push(`- **Owner Worker:** \`${approval.worker_id}\` · **Duty:** \`${approval.duty_id}\``);
    lines.push(`- **Version:** v${output?.version ?? approval.version ?? 1}`);
    lines.push(`- **Due Date:** ${approval.due_date}`);
    lines.push(`- **S3 Workflow State:** ${approval.status}`);
    if (approval.edit_notes) {
      lines.push(
        `- **Human Pre-Approval Edit (${approval.edited_by}):** ${approval.edit_notes}`
      );
    }
    if (approval.reason) {
      lines.push(`- **Decision Note (${approval.decided_by}):** ${approval.reason}`);
    }
    lines.push('');

    if (approval.w11_review) {
      lines.push('## W11 Quality Gate Summary');
      lines.push('');
      lines.push(
        `- **Verdict:** ${approval.w11_review.verdict.toUpperCase()} · **Revisions:** ${approval.w11_review.revision_rounds_used}/${approval.w11_review.max_revision_rounds}`
      );
      if (approval.w11_review.issues.length > 0) {
        for (const iss of approval.w11_review.issues) {
          lines.push(
            `- [Check #${iss.check} · ${iss.severity.toUpperCase()}] **${iss.location}:** ${iss.problem} (Fix: ${iss.required_fix})`
          );
        }
      } else {
        lines.push('- Zero open quality issues.');
      }
      lines.push('');
    }

    if (output) {
      lines.push('## Findings & Evidence');
      lines.push('');
      for (const f of output.payload.findings) {
        lines.push(
          `- **Evidence (${f.confidence} confidence):** ${f.evidence} — *Likely cause:* ${f.likely_cause}`
        );
      }
      lines.push('');

      lines.push('## Deliverables');
      lines.push('');
      for (const del of output.payload.deliverables) {
        lines.push(`### ${del.type} (${del.duty_id})`);
        lines.push(`- **Framework:** ${del.framework} — ${del.why_framework}`);
        lines.push(`- **Success Measure:** ${del.success_measure}`);
        lines.push(`- **Mode / Level:** ${del.mode} / ${del.approval_level}`);
        lines.push('');
      }

      if (output.payload.assumptions.length > 0) {
        lines.push('## Assumptions & AI Disclosure');
        lines.push('');
        for (const a of output.payload.assumptions) {
          lines.push(`- ${a}`);
        }
        lines.push('');
      }
    }
  }

  lines.push('## Current S2 KPI Snapshot (Server-Calculated)');
  lines.push('');
  lines.push('| KPI | Name | Actual | Target | Status |');
  lines.push('| --- | --- | ---: | ---: | --- |');
  for (const kpi of snapshot.kpis) {
    lines.push(
      `| ${kpi.id} | ${kpi.name} | ${kpi.actual !== null ? kpi.actual : 'Blocked'} | ${kpi.target} | ${kpi.status.toUpperCase()} |`
    );
  }
  lines.push('');

  if (summary.is_draft_watermarked) {
    lines.push('---');
    lines.push('**WATERMARK: DRAFT — NOT APPROVED FOR EXTERNAL OR INTERNAL RELEASE**');
  }

  return {
    ok: true,
    detail: {
      ...summary,
      markdown: lines.join('\n'),
    },
  };
}
