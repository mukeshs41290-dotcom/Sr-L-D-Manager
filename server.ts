import 'dotenv/config';
import express from 'express';
import path from 'path';
import type {
  AgentRecord,
  CalculationRules,
  DemoRoleId,
  DutyRecord,
  ProgrammeGateNumber,
  ProgrammeStageNumber,
  TaskEnvelope,
  TriggerId,
  W01InputPayload,
  W02CauseFactor,
  W02EvidenceSourceType,
  W02InputPayload,
  W03BloomLevel,
  W03DesignModel,
  W03Domain,
  W03EffortRateTable,
  W03InputPayload,
  W03Modality,
  W03Stage,
  W04InputPayload,
  W04ObservationDimension,
  W04ObservationScores,
  W04TrainerObservationRecord,
  W05InputPayload,
  W05LearningStandard,
  W05PlatformMeasureKey,
  W06EvaluationFramework,
  W06InputPayload,
  W06TimingWindow,
  W07InputPayload,
  W08InputPayload,
  W08TeamRole,
  W09InputPayload,
  W10InputPayload,
  W10TrainingCategory,
  W11InputPayload,
  W11RevisionSimulationMode,
  WorkflowState,
} from './shared/types.ts';
import { WORKFLOW_STATES } from './shared/types.ts';
import {
  getAgents,
  getDataset,
  getDuties,
  getKpiConfig,
  getSettings,
  initializeStore,
  resetAgents,
  resetDataset,
  resetDuties,
  resetKpiConfig,
  saveAgents,
  saveDataset,
  saveDuties,
  saveKpiConfig,
  saveSettings,
} from './server/store.ts';
import {
  DAILY_HOURLY_PLAN,
  TRIGGER_DEFINITIONS,
  TRIGGER_MAP,
} from './server/agents/routing.ts';
import {
  runWorkerW01,
  W01_SAMPLE_PRESETS,
  W01_SPEC_SUMMARY,
} from './server/agents/w01Worker.ts';
import {
  runWorkerW02,
  W02_CAUSE_FACTORS,
  W02_SAMPLE_PRESETS,
  W02_SPEC_SUMMARY,
} from './server/agents/w02Worker.ts';
import {
  buildW03SpecSummary,
  runWorkerW03,
  W03_SAMPLE_PRESETS,
} from './server/agents/w03Worker.ts';
import {
  runWorkerW04,
  W04_OBSERVATION_DIMENSIONS,
  W04_SAMPLE_PRESETS,
  W04_SPEC_SUMMARY,
} from './server/agents/w04Worker.ts';
import {
  runWorkerW05,
  W05_PLATFORM_MEASURES,
  W05_SAMPLE_PRESETS,
  W05_SPEC_SUMMARY,
  W05_STANDARDS,
} from './server/agents/w05Worker.ts';
import {
  runWorkerW06,
  W06_FRAMEWORKS,
  W06_SAMPLE_PRESETS,
  W06_SPEC_SUMMARY,
  W06_TIMING_WINDOWS,
} from './server/agents/w06Worker.ts';
import {
  runWorkerW07,
  W07_SAMPLE_PRESETS,
  W07_SPEC_SUMMARY,
} from './server/agents/w07Worker.ts';
import {
  runWorkerW08,
  W08_SAMPLE_PRESETS,
  W08_SPEC_SUMMARY,
  W08_TEAM_ROLES,
} from './server/agents/w08Worker.ts';
import {
  runWorkerW09,
  W09_SAMPLE_PRESETS,
  W09_SPEC_SUMMARY,
} from './server/agents/w09Worker.ts';
import {
  runWorkerW10,
  W10_SAMPLE_PRESETS,
  W10_SPEC_SUMMARY,
} from './server/agents/w10Worker.ts';
import {
  buildDraftEnvelopesFromW11Input,
  W11_SAMPLE_PRESETS,
  W11_SPEC_SUMMARY,
} from './server/agents/w11Worker.ts';
import { BASELINE_W03_EFFORT_RATES } from './server/baseline.ts';
import { executeDispatchLoop } from './server/services/dispatchLoop.ts';
import {
  type M0OwnerRevisionCallback,
  reviewAndQueueWorkerDraftsWithW11,
  runM0QualityGateForDeliverable,
} from './server/services/qualityGate.ts';
import { validateResultEnvelope } from './server/services/resultValidator.ts';
import {
  appendAuditLog,
  decideApproval,
  editPendingApproval,
  enqueueOutputForApproval,
  remindPendingApproval,
  transitionApprovalLifecycle,
} from './server/services/s3ApprovalAudit.ts';
import {
  createProgrammeWorkflow,
  decideProgrammeGate,
  runProgrammeWorkflowStage,
  SAMPLE_PROGRAMME_REQUEST,
  submitProgrammePilotResults,
} from './server/services/programmeWorkflow.ts';
import {
  approveRunPack,
  buildWorkerActivityMap,
  listReportPacks,
  renderReportPackMarkdown,
} from './server/services/s4Reports.ts';
import {
  isValidModelName,
  validateAgentRecord,
  validateCalculationRules,
  validateDutyRecord,
  validateDutyRegister,
  validateKpiTargetUpdate,
  validateOperationalDataset,
} from './server/services/s1Validation.ts';
import {
  calculateAnalyticsSnapshot,
  calculateDutySummary,
} from './server/services/s2Calculations.ts';
import {
  runAllVerificationChecks,
  runStep1Checks,
} from './server/services/stepTests.ts';
import { buildCoverageReport } from './server/services/step16Audit.ts';

const PORT = 3000;
const VALID_ROLES = new Set<DemoRoleId>(['ld_manager', 'head_of_ld', 'viewer']);
const APPROVED_VISIBLE_STATES = new Set<WorkflowState>([
  'Approved',
  'In progress',
  'Done',
  'Overdue',
  'Reviewed',
]);

function parseDemoRole(req: express.Request): DemoRoleId {
  const header = req.header('x-demo-role');
  if (header && VALID_ROLES.has(header as DemoRoleId)) {
    return header as DemoRoleId;
  }
  return 'viewer';
}

function canEditDuty(
  role: DemoRoleId,
  existingLevel: DutyRecord['level'],
  nextLevel: DutyRecord['level']
): { allowed: boolean; reason?: string } {
  if (role === 'viewer') {
    return {
      allowed: false,
      reason: 'Viewer role is read-only and cannot modify reference data.',
    };
  }
  const requiresL2 =
    existingLevel === 'L2' ||
    existingLevel === 'L3' ||
    nextLevel === 'L2' ||
    nextLevel === 'L3';

  if (requiresL2 && role !== 'head_of_ld') {
    return {
      allowed: false,
      reason:
        'Duties at approval level L2 or L3 require the Head of L&D role to edit.',
    };
  }
  return { allowed: true };
}

async function createApp(): Promise<void> {
  initializeStore();

  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '128kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', step: 3 });
  });

  // -------------------------------------------------------------------------
  // STEP 1 ROUTES (Preserved)
  // -------------------------------------------------------------------------

  app.get('/api/summary', (_req, res) => {
    const duties = getDuties();
    const agents = getAgents();
    const summary = calculateDutySummary(duties, agents);
    const validation = validateDutyRegister(duties, agents);
    res.json({ summary, validation });
  });

  app.get('/api/duties', (req, res) => {
    const duties = getDuties();
    const agents = getAgents();

    const workerFilter =
      typeof req.query.worker === 'string' ? req.query.worker.trim() : '';
    const modeFilter =
      typeof req.query.mode === 'string' ? req.query.mode.trim() : '';
    const levelFilter =
      typeof req.query.level === 'string' ? req.query.level.trim() : '';
    const searchFilter =
      typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';

    const workerNameMap = new Map(
      agents.map((a) => [a.id, a.name.toLowerCase()])
    );

    const filtered = duties.filter((d) => {
      if (workerFilter && workerFilter !== 'ALL' && d.owner !== workerFilter) {
        return false;
      }
      if (modeFilter && modeFilter !== 'ALL' && d.mode !== modeFilter) {
        return false;
      }
      if (levelFilter && levelFilter !== 'ALL' && d.level !== levelFilter) {
        return false;
      }
      if (searchFilter) {
        const ownerName = workerNameMap.get(d.owner) ?? '';
        const matches =
          d.id.toLowerCase().includes(searchFilter) ||
          d.duty.toLowerCase().includes(searchFilter) ||
          d.owner.toLowerCase().includes(searchFilter) ||
          ownerName.includes(searchFilter);
        if (!matches) return false;
      }
      return true;
    });

    const filteredSummary = calculateDutySummary(filtered, agents);
    const overallSummary = calculateDutySummary(duties, agents);

    res.json({
      duties: filtered,
      filteredCount: filtered.length,
      overallSummary,
      filteredSummary,
    });
  });

  app.put('/api/duties/:id', (req, res) => {
    const role = parseDemoRole(req);
    const dutyId = req.params.id;
    const duties = getDuties();
    const agents = getAgents();
    const index = duties.findIndex((d) => d.id === dutyId);

    if (index === -1) {
      res.status(404).json({ error: `Duty "${dutyId}" not found.` });
      return;
    }

    const existing = duties[index];
    const body = req.body ?? {};
    const candidate: DutyRecord = {
      id: existing.id,
      owner: typeof body.owner === 'string' ? body.owner.trim() : existing.owner,
      mode: body.mode ?? existing.mode,
      level: body.level ?? existing.level,
      duty: typeof body.duty === 'string' ? body.duty.trim() : existing.duty,
      updatedAt: new Date().toISOString(),
    };

    const perm = canEditDuty(role, existing.level, candidate.level);
    if (!perm.allowed) {
      res.status(403).json({ error: perm.reason });
      return;
    }

    const validation = validateDutyRecord(candidate, agents);
    if (!validation.valid) {
      res.status(400).json({
        error: 'S1 validation failed for duty update.',
        issues: validation.issues,
      });
      return;
    }

    duties[index] = candidate;
    saveDuties(duties);

    const summary = calculateDutySummary(duties, agents);
    res.json({ duty: candidate, summary });
  });

  app.post('/api/duties/reset', (req, res) => {
    const role = parseDemoRole(req);
    if (role !== 'head_of_ld') {
      res.status(403).json({
        error:
          'Resetting the duty register to the specification baseline requires Head of L&D role.',
      });
      return;
    }

    const duties = resetDuties();
    const agents = getAgents();
    const summary = calculateDutySummary(duties, agents);
    res.json({ duties, summary });
  });

  app.get('/api/agents', (_req, res) => {
    const agents = getAgents();
    const duties = getDuties();
    const settings = getSettings();
    const dataset = getDataset();
    const summary = calculateDutySummary(duties, agents);
    const workerActivity = buildWorkerActivityMap(agents, dataset, settings);
    res.json({
      agents,
      summary,
      workerActivity,
      controls: {
        demoMode: settings.demoMode,
        systemPaused: settings.systemPaused,
        pausedWorkers: settings.pausedWorkers,
      },
    });
  });

  app.put('/api/agents/:id', (req, res) => {
    const role = parseDemoRole(req);
    if (role === 'viewer') {
      res.status(403).json({
        error: 'Viewer role is read-only and cannot modify agent reference data.',
      });
      return;
    }

    const agentId = req.params.id;
    const agents = getAgents();
    const index = agents.findIndex((a) => a.id === agentId);

    if (index === -1) {
      res.status(404).json({ error: `Agent or service "${agentId}" not found.` });
      return;
    }

    const existing = agents[index];
    if (existing.kind !== 'worker' && role !== 'head_of_ld') {
      res.status(403).json({
        error:
          'Editing M0 manager agent or S1–S4 core services requires the Head of L&D role.',
      });
      return;
    }

    const body = req.body ?? {};
    const candidate: AgentRecord = {
      ...existing,
      name: typeof body.name === 'string' ? body.name.trim() : existing.name,
      description:
        typeof body.description === 'string'
          ? body.description.trim()
          : existing.description,
      updatedAt: new Date().toISOString(),
    };

    const validation = validateAgentRecord(candidate);
    if (!validation.valid) {
      res.status(400).json({
        error: 'S1 validation failed for agent update.',
        issues: validation.issues,
      });
      return;
    }

    agents[index] = candidate;
    saveAgents(agents);

    const duties = getDuties();
    const summary = calculateDutySummary(duties, agents);
    res.json({ agent: candidate, summary });
  });

  app.post('/api/agents/reset', (req, res) => {
    const role = parseDemoRole(req);
    if (role !== 'head_of_ld') {
      res.status(403).json({
        error:
          'Resetting the agent register to the specification baseline requires Head of L&D role.',
      });
      return;
    }

    const agents = resetAgents();
    const duties = getDuties();
    const summary = calculateDutySummary(duties, agents);
    res.json({ agents, summary });
  });

  app.get('/api/settings', (_req, res) => {
    const settings = getSettings();
    res.json({ settings });
  });

  app.put('/api/settings', (req, res) => {
    const role = parseDemoRole(req);
    if (role !== 'head_of_ld') {
      res.status(403).json({
        error: 'Updating server model settings requires the Head of L&D role.',
      });
      return;
    }

    const body = req.body ?? {};
    const model =
      typeof body.geminiModel === 'string' ? body.geminiModel.trim() : '';

    if (!isValidModelName(model)) {
      res.status(400).json({
        error:
          'Model name must be 3–64 characters using letters, numbers, dots, underscores, or hyphens.',
      });
      return;
    }

    const current = getSettings();
    const updated = {
      ...current,
      geminiModel: model,
      updatedAt: new Date().toISOString(),
    };
    saveSettings(updated);
    res.json({ settings: updated });
  });

  // -------------------------------------------------------------------------
  // STEP 2 ROUTES (Preserved)
  // -------------------------------------------------------------------------

  app.get('/api/analytics', (_req, res) => {
    const dataset = getDataset();
    const config = getKpiConfig();
    const snapshot = calculateAnalyticsSnapshot(dataset, config);
    res.json(snapshot);
  });

  app.get('/api/dataset', (_req, res) => {
    const dataset = getDataset();
    res.json(dataset);
  });

  app.post('/api/dataset/reset', (req, res) => {
    const role = parseDemoRole(req);
    if (role !== 'head_of_ld') {
      res.status(403).json({
        error: 'Resetting the sample dataset requires the Head of L&D role.',
      });
      return;
    }
    const dataset = resetDataset();
    const config = getKpiConfig();
    const snapshot = calculateAnalyticsSnapshot(dataset, config);
    res.json({ dataset, snapshot });
  });

  app.put('/api/programmes/:id', (req, res) => {
    const role = parseDemoRole(req);
    if (role === 'viewer') {
      res.status(403).json({
        error: 'Viewer role is read-only and cannot modify programme figures.',
      });
      return;
    }

    const programmeId = req.params.id;
    const dataset = getDataset();
    const index = dataset.programmes.findIndex(
      (p) => p.programme_id === programmeId
    );
    if (index === -1) {
      res.status(404).json({ error: `Programme "${programmeId}" not found.` });
      return;
    }

    const existing = dataset.programmes[index];
    const body = req.body ?? {};
    const direct_cost = Number(body.direct_cost ?? existing.direct_cost);
    const travel_cost = Number(body.travel_cost ?? existing.travel_cost);
    const learner_hours = Number(body.learner_hours ?? existing.learner_hours);
    const hourly_cost = Number(body.hourly_cost ?? existing.hourly_cost);
    const attributable_benefit =
      body.attributable_benefit === null || body.attributable_benefit === ''
        ? null
        : Number(body.attributable_benefit ?? existing.attributable_benefit);
    const isolation_method =
      typeof body.isolation_method === 'string'
        ? body.isolation_method.trim().slice(0, 160)
        : existing.isolation_method;

    const numericList = [direct_cost, travel_cost, learner_hours, hourly_cost];
    if (
      numericList.some((v) => Number.isNaN(v) || v < 0) ||
      (attributable_benefit !== null &&
        (Number.isNaN(attributable_benefit) || attributable_benefit < 0))
    ) {
      res.status(400).json({
        error:
          'S1 validation failed: cost, hours, hourly rate and attributable benefit must be non-negative numbers.',
      });
      return;
    }

    dataset.programmes[index] = {
      ...existing,
      direct_cost,
      travel_cost,
      learner_hours,
      hourly_cost,
      attributable_benefit,
      isolation_method,
    };
    saveDataset(dataset);

    const config = getKpiConfig();
    const snapshot = calculateAnalyticsSnapshot(dataset, config);
    res.json({ snapshot });
  });

  app.put('/api/kpis/:id', (req, res) => {
    const role = parseDemoRole(req);
    if (role === 'viewer') {
      res.status(403).json({
        error: 'Viewer role is read-only and cannot edit KPI targets.',
      });
      return;
    }

    const kpiId = req.params.id;
    const config = getKpiConfig();
    const index = config.kpis.findIndex((k) => k.id === kpiId);
    if (index === -1) {
      res.status(404).json({ error: `KPI "${kpiId}" not found.` });
      return;
    }

    const existing = config.kpis[index];
    const check = validateKpiTargetUpdate(existing, req.body ?? {});
    if (!check.valid) {
      res.status(400).json({ error: check.error });
      return;
    }

    if (existing.direction === 'band') {
      config.kpis[index] = {
        ...existing,
        target: check.target!,
        bandMin: check.bandMin!,
        bandMax: check.bandMax!,
      };
      config.rules = {
        ...config.rules,
        l12GreenMinPct: check.bandMin!,
        l12GreenMaxPct: check.bandMax!,
        updatedAt: new Date().toISOString(),
      };
    } else {
      config.kpis[index] = {
        ...existing,
        target: check.target!,
      };
    }

    saveKpiConfig(config);
    const dataset = getDataset();
    const snapshot = calculateAnalyticsSnapshot(dataset, config);
    res.json({ snapshot });
  });

  app.put('/api/rules', (req, res) => {
    const role = parseDemoRole(req);
    if (role !== 'head_of_ld') {
      res.status(403).json({
        error: 'Editing S2 calculation rules requires the Head of L&D role.',
      });
      return;
    }

    const config = getKpiConfig();
    const body = req.body ?? {};
    const candidate: CalculationRules = {
      ...config.rules,
      greenAchievementMinPct: Number(
        body.greenAchievementMinPct ?? config.rules.greenAchievementMinPct
      ),
      amberAchievementMinPct: Number(
        body.amberAchievementMinPct ?? config.rules.amberAchievementMinPct
      ),
      l12GreenMinPct: Number(
        body.l12GreenMinPct ?? config.rules.l12GreenMinPct
      ),
      l12GreenMaxPct: Number(
        body.l12GreenMaxPct ?? config.rules.l12GreenMaxPct
      ),
      l12AmberLowMinPct: Number(
        body.l12AmberLowMinPct ?? config.rules.l12AmberLowMinPct
      ),
      l12AmberHighMaxPct: Number(
        body.l12AmberHighMaxPct ?? config.rules.l12AmberHighMaxPct
      ),
      updatedAt: new Date().toISOString(),
    };

    const validation = validateCalculationRules(candidate);
    if (!validation.valid) {
      res.status(400).json({ error: validation.error });
      return;
    }

    config.rules = candidate;
    const l12Idx = config.kpis.findIndex((k) => k.id === 'L12');
    if (l12Idx !== -1) {
      config.kpis[l12Idx] = {
        ...config.kpis[l12Idx],
        bandMin: candidate.l12GreenMinPct,
        bandMax: candidate.l12GreenMaxPct,
      };
    }

    saveKpiConfig(config);
    const dataset = getDataset();
    const snapshot = calculateAnalyticsSnapshot(dataset, config);
    res.json({ snapshot });
  });

  app.post('/api/kpi-config/reset', (req, res) => {
    const role = parseDemoRole(req);
    if (role !== 'head_of_ld') {
      res.status(403).json({
        error:
          'Resetting KPI targets and calculation rules requires the Head of L&D role.',
      });
      return;
    }
    const config = resetKpiConfig();
    const dataset = getDataset();
    const snapshot = calculateAnalyticsSnapshot(dataset, config);
    res.json({ snapshot });
  });

  // -------------------------------------------------------------------------
  // STEP 3 ROUTES: M0 Dispatch, S3 Approvals & Audit, S4 Runs/Export, Controls
  // -------------------------------------------------------------------------

  app.get('/api/triggers', (_req, res) => {
    const settings = getSettings();
    res.json({
      triggers: TRIGGER_DEFINITIONS,
      controls: {
        demoMode: settings.demoMode,
        systemPaused: settings.systemPaused,
        pausedWorkers: settings.pausedWorkers,
        geminiModel: settings.geminiModel,
      },
    });
  });

  app.put('/api/controls', (req, res) => {
    const role = parseDemoRole(req);
    if (role === 'viewer') {
      res.status(403).json({
        error: 'Viewer role is read-only and cannot change Demo mode or pause switches.',
      });
      return;
    }

    const body = req.body ?? {};
    const settings = getSettings();
    const dataset = getDataset();
    const agents = getAgents();
    const validWorkerIds = new Set(
      agents.filter((a) => a.kind === 'worker').map((a) => a.id)
    );

    const changes: string[] = [];

    if (typeof body.demoMode === 'boolean' && body.demoMode !== settings.demoMode) {
      settings.demoMode = body.demoMode;
      changes.push(`demoMode=${String(body.demoMode)}`);
    }

    if (
      typeof body.systemPaused === 'boolean' &&
      body.systemPaused !== settings.systemPaused
    ) {
      if (role !== 'head_of_ld') {
        res.status(403).json({
          error: 'Changing the system-wide pause switch requires the Head of L&D role.',
        });
        return;
      }
      settings.systemPaused = body.systemPaused;
      changes.push(`systemPaused=${String(body.systemPaused)}`);
    }

    if (typeof body.workerId === 'string' && typeof body.paused === 'boolean') {
      const wid = body.workerId.trim();
      if (!validWorkerIds.has(wid)) {
        res.status(400).json({ error: `Unknown worker ID "${wid}".` });
        return;
      }
      settings.pausedWorkers = {
        ...settings.pausedWorkers,
        [wid]: body.paused,
      };
      changes.push(`${wid}.paused=${String(body.paused)}`);
    }

    settings.updatedAt = new Date().toISOString();
    saveSettings(settings);

    if (changes.length > 0) {
      appendAuditLog(dataset, {
        actor_role: role,
        action: 'controls_updated',
        entity_type: 'system',
        entity_id: 'controls',
        detail: `Updated runtime controls: ${changes.join(', ')}.`,
      });
      saveDataset(dataset);
    }

    res.json({ settings });
  });

  app.get('/api/runs', (req, res) => {
    const role = parseDemoRole(req);
    const dataset = getDataset();
    const settings = getSettings();

    // Viewer sees approved summary context only (no unapproved draft details)
    const runs =
      role === 'viewer'
        ? dataset.runs.map((r) => ({
            ...r,
            pack: {
              ...r.pack,
              waiting_approvals: [],
            },
          }))
        : dataset.runs;

    res.json({
      runs,
      controls: {
        demoMode: settings.demoMode,
        systemPaused: settings.systemPaused,
        pausedWorkers: settings.pausedWorkers,
        geminiModel: settings.geminiModel,
      },
    });
  });

  app.post('/api/runs', async (req, res) => {
    const role = parseDemoRole(req);
    const body = req.body ?? {};
    const trigger = typeof body.trigger === 'string' ? body.trigger.trim() : '';

    if (!TRIGGER_MAP.has(trigger as TriggerId)) {
      res.status(400).json({ error: `Invalid trigger "${trigger}".` });
      return;
    }

    const programmeId =
      typeof body.programmeId === 'string' && body.programmeId.trim()
        ? body.programmeId.trim()
        : null;
    const note =
      typeof body.note === 'string' ? body.note.trim().slice(0, 400) : undefined;

    const dataset = getDataset();
    const duties = getDuties();
    const agents = getAgents();
    const kpiConfig = getKpiConfig();
    const settings = getSettings();

    try {
      const outcome = await executeDispatchLoop({
        dataset,
        duties,
        agents,
        kpiConfig,
        settings,
        options: {
          trigger: trigger as TriggerId,
          actorRole: role,
          programmeId,
          note,
          persist: true,
        },
      });

      if (!outcome.ok) {
        saveDataset(dataset);
        res.status(outcome.status).json({ error: outcome.error });
        return;
      }

      saveDataset(dataset);
      res.status(201).json({ run: outcome.run });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'M0 dispatch execution failed.';
      appendAuditLog(dataset, {
        actor_role: role,
        action: 'm0_run_error',
        entity_type: 'run',
        entity_id: trigger,
        detail: message,
      });
      saveDataset(dataset);
      res.status(502).json({ error: message });
    }
  });

  app.get('/api/runs/:id/export', (req, res) => {
    const role = parseDemoRole(req);
    const dataset = getDataset();
    const run = dataset.runs.find((r) => r.run_id === req.params.id);
    if (!run) {
      res.status(404).json({ error: `Run "${req.params.id}" not found.` });
      return;
    }

    const payload =
      role === 'viewer'
        ? {
            run_id: run.run_id,
            trigger: run.trigger,
            completed_at: run.completed_at,
            data_label: 'Fictional sample data',
            pack_summary: run.pack.summary,
            escalations: run.pack.escalations,
            kpi_exceptions: run.pack.kpi_exceptions,
            note: 'Viewer export excludes unapproved drafts.',
          }
        : {
            data_label: 'Fictional sample data',
            run,
          };

    res.setHeader('Content-Type', 'application/json');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${run.run_id}.json"`
    );
    res.send(JSON.stringify(payload, null, 2));
  });

  app.post('/api/runs/:id/approve', (req, res) => {
    const role = parseDemoRole(req);
    const body = req.body ?? {};
    const dataset = getDataset();
    const result = approveRunPack({
      dataset,
      runId: req.params.id,
      role,
      note: typeof body.note === 'string' ? body.note : undefined,
    });
    if (!result.ok) {
      saveDataset(dataset);
      res.status(result.status).json({ error: result.error });
      return;
    }
    saveDataset(dataset);
    res.json({ run: result.run });
  });

  app.get('/api/approvals', (req, res) => {
    const role = parseDemoRole(req);
    const dataset = getDataset();

    const approvals =
      role === 'viewer'
        ? dataset.approvals.filter((a) => APPROVED_VISIBLE_STATES.has(a.status))
        : dataset.approvals;

    const visibleOutputIds = new Set(approvals.map((a) => a.output_id));
    const outputs = dataset.agent_outputs.filter((o) =>
      visibleOutputIds.has(o.output_id)
    );

    res.json({
      approvals,
      outputs,
      viewerFiltered: role === 'viewer',
    });
  });

  app.patch('/api/approvals/:id', (req, res) => {
    const role = parseDemoRole(req);
    const body = req.body ?? {};
    const dataset = getDataset();
    const result = editPendingApproval({
      dataset,
      approvalId: req.params.id,
      role,
      title: typeof body.title === 'string' ? body.title : undefined,
      dueDate: typeof body.due_date === 'string' ? body.due_date : undefined,
      editNotes: typeof body.edit_notes === 'string' ? body.edit_notes : undefined,
    });
    if (!result.ok) {
      saveDataset(dataset);
      res.status(result.status).json({ error: result.error });
      return;
    }
    saveDataset(dataset);
    res.json({ approval: result.approval });
  });

  app.post('/api/approvals/:id/decide', (req, res) => {
    const role = parseDemoRole(req);
    const body = req.body ?? {};
    const decision = body.decision;

    if (decision !== 'Approved' && decision !== 'Rejected') {
      res.status(400).json({
        error: 'decision must be "Approved" or "Rejected".',
      });
      return;
    }

    const dataset = getDataset();
    const result = decideApproval({
      dataset,
      approvalId: req.params.id,
      decision,
      role,
      reason: typeof body.reason === 'string' ? body.reason : undefined,
    });

    saveDataset(dataset);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({ approval: result.approval });
  });

  app.post('/api/approvals/:id/transition', (req, res) => {
    const role = parseDemoRole(req);
    const nextState = req.body?.nextState;

    if (
      typeof nextState !== 'string' ||
      !(WORKFLOW_STATES as string[]).includes(nextState)
    ) {
      res.status(400).json({ error: 'Invalid workflow state.' });
      return;
    }

    const dataset = getDataset();
    const result = transitionApprovalLifecycle({
      dataset,
      approvalId: req.params.id,
      nextState: nextState as WorkflowState,
      role,
    });

    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    saveDataset(dataset);
    res.json({ approval: result.approval });
  });

  app.post('/api/approvals/:id/remind', (req, res) => {
    const role = parseDemoRole(req);
    const dataset = getDataset();
    const result = remindPendingApproval({
      dataset,
      approvalId: req.params.id,
      role,
    });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    saveDataset(dataset);
    res.json({ approval: result.approval });
  });

  app.get('/api/audit', (_req, res) => {
    const dataset = getDataset();
    res.json({ audit_logs: dataset.audit_logs });
  });

  // -------------------------------------------------------------------------
  // STEP 4 ROUTES: Worker W01 (Strategy, stakeholders and change)
  // -------------------------------------------------------------------------

  app.get('/api/workers/W01/spec', (_req, res) => {
    const dataset = getDataset();
    const kpiConfig = getKpiConfig();
    const settings = getSettings();
    const snapshot = calculateAnalyticsSnapshot(dataset, kpiConfig);

    res.json({
      spec: W01_SPEC_SUMMARY,
      presets: W01_SAMPLE_PRESETS,
      s2Gaps: snapshot.gaps,
      s2Kpis: snapshot.kpis,
      controls: {
        demoMode: settings.demoMode,
        systemPaused: settings.systemPaused,
        pausedWorkers: settings.pausedWorkers,
        geminiModel: settings.geminiModel,
      },
    });
  });

  app.post('/api/workers/W01/run', async (req, res) => {
    const role = parseDemoRole(req);
    if (role === 'viewer') {
      res.status(403).json({
        error: 'Viewer role is read-only and cannot run Worker W01.',
      });
      return;
    }

    const settings = getSettings();
    const dataset = getDataset();
    if (settings.systemPaused) {
      res.status(409).json({
        error: 'System pause switch is enabled. Resume the system before running W01.',
      });
      return;
    }
    if (settings.pausedWorkers?.W01) {
      res.status(409).json({
        error: 'Worker W01 is paused. Resume W01 before running it.',
      });
      return;
    }

    const body = req.body ?? {};
    const rawInput = body.input as Partial<W01InputPayload> | undefined;
    if (!rawInput || typeof rawInput !== 'object') {
      res.status(400).json({ error: 'Missing W01 input payload.' });
      return;
    }

    const clampStr = (val: unknown, maxLen = 240): string =>
      typeof val === 'string' ? val.trim().slice(0, maxLen) : '';
    const safeNum = (val: unknown, fallback = 0): number => {
      const n = Number(val);
      return Number.isFinite(n) && n >= 0 ? n : fallback;
    };

    const sanitizedInput: W01InputPayload = {
      scenario_title:
        clampStr(rawInput.scenario_title, 180) ||
        'W01 Workbench Run (Fictional sample data)',
      period: clampStr(rawInput.period, 60) || '2026-06 to 2026-11',
      budget_limit: safeNum(rawInput.budget_limit, 0),
      team_capacity_days: safeNum(rawInput.team_capacity_days, 0),
      business_goals: Array.isArray(rawInput.business_goals)
        ? rawInput.business_goals.slice(0, 25).map((g, idx) => ({
            goal_id: clampStr(g?.goal_id, 32) || `BG-${idx + 1}`,
            title: clampStr(g?.title, 200),
            target_metric: clampStr(g?.target_metric, 120),
          }))
        : [],
      approved_needs_analyses: Array.isArray(rawInput.approved_needs_analyses)
        ? rawInput.approved_needs_analyses.slice(0, 25).map((n, idx) => ({
            need_id: clampStr(n?.need_id, 32) || `NA-${idx + 1}`,
            title: clampStr(n?.title, 180) || `Need ${idx + 1}`,
            business_goal_id:
              typeof n?.business_goal_id === 'string' && n.business_goal_id.trim()
                ? clampStr(n.business_goal_id, 32)
                : null,
            gap_id:
              typeof n?.gap_id === 'string' && n.gap_id.trim()
                ? clampStr(n.gap_id, 32)
                : null,
            effort:
              n?.effort === 'low' || n?.effort === 'medium' || n?.effort === 'high'
                ? n.effort
                : 'medium',
            estimated_cost: safeNum(n?.estimated_cost, 0),
            capacity_days: safeNum(n?.capacity_days, 0),
            quarter: clampStr(n?.quarter, 16) || 'Q1',
            audience: clampStr(n?.audience, 140) || 'Retail store staff',
            owner: clampStr(n?.owner, 32) || 'W01',
          }))
        : [],
      request_backlog: Array.isArray(rawInput.request_backlog)
        ? rawInput.request_backlog.slice(0, 25).map((r, idx) => ({
            request_id: clampStr(r?.request_id, 32) || `REQ-${idx + 1}`,
            summary: clampStr(r?.summary, 320),
            requester_role: clampStr(r?.requester_role, 120) || 'Stakeholder',
            business_goal_id:
              typeof r?.business_goal_id === 'string' && r.business_goal_id.trim()
                ? clampStr(r.business_goal_id, 32)
                : null,
          }))
        : [],
      stakeholder_notes: Array.isArray(rawInput.stakeholder_notes)
        ? rawInput.stakeholder_notes.slice(0, 25).map((s, idx) => ({
            stakeholder_id: clampStr(s?.stakeholder_id, 32) || `STK-${idx + 1}`,
            role: clampStr(s?.role, 120) || 'Stakeholder',
            site_scope: clampStr(s?.site_scope, 100) || 'All Sites',
            influence:
              s?.influence === 'high' || s?.influence === 'medium' || s?.influence === 'low'
                ? s.influence
                : 'medium',
            interest:
              s?.interest === 'high' || s?.interest === 'medium' || s?.interest === 'low'
                ? s.interest
                : 'medium',
            expectation: clampStr(s?.expectation, 260),
            next_contact: clampStr(s?.next_contact, 32) || new Date().toISOString().slice(0, 10),
          }))
        : [],
    };

    const executionMode =
      body.executionMode === 'live_gemini' || body.executionMode === 'demo_saved'
        ? body.executionMode
        : settings.demoMode
          ? 'demo_saved'
          : 'live_gemini';
    const useDemoMode = executionMode === 'demo_saved';
    const queueToS3 = Boolean(body.queueToS3);

    const duties = getDuties();
    const agents = getAgents();
    const kpiConfig = getKpiConfig();
    const s1Report = validateOperationalDataset(dataset);
    const snapshot = calculateAnalyticsSnapshot(dataset, kpiConfig);

    const runId = `W01-RUN-${Date.now().toString(36).slice(-5).toUpperCase()}`;
    const dueAt = new Date(Date.now() + 7 * 86400_000).toISOString().slice(0, 10);

    // Contract rule 1: Wrap every worker call in an M0 TaskEnvelope
    const taskEnvelope: TaskEnvelope = {
      task_id: `${runId}-T01`,
      worker_id: 'W01',
      trigger: 'w01_workbench',
      duty_ids: ['D01', 'D02', 'D03', 'D04', 'D05'],
      programme_id: null,
      period: sanitizedInput.period,
      inputs: {
        fictional_data_notice: 'Fictional sample data',
        scenario_title: sanitizedInput.scenario_title,
        budget_limit: sanitizedInput.budget_limit,
        team_capacity_days: sanitizedInput.team_capacity_days,
        goals_count: sanitizedInput.business_goals.length,
        needs_count: sanitizedInput.approved_needs_analyses.length,
        requests_count: sanitizedInput.request_backlog.length,
      },
      kpi_results: snapshot.kpis,
      data_issues: [...s1Report.missingInputs, ...s1Report.impossibleValues],
      question:
        'Execute W01 strategy, roadmap, business case, stakeholder plan and change adoption duties within budget and scope.',
      due_at: dueAt,
    };

    try {
      const workerOutput = await runWorkerW01({
        task: taskEnvelope,
        input: sanitizedInput,
        duties,
        snapshot,
        demoMode: useDemoMode,
        modelName: settings.geminiModel,
      });

      const validation = validateResultEnvelope(
        taskEnvelope,
        workerOutput.result,
        duties,
        snapshot.kpis
      );

      let w11ReviewNote: string | null = null;
      const createdApprovalIds: string[] = [];

      // Route valid deliverables through independent W11 Quality Gate -> S3 Pending approval
      if (
        queueToS3 &&
        validation.valid &&
        workerOutput.result.deliverables.length > 0
      ) {
        const queued = await reviewAndQueueWorkerDraftsWithW11({
          dataset,
          runId,
          authorTask: taskEnvelope,
          authorResult: workerOutput.result,
          duties,
          snapshot,
          demoMode: useDemoMode,
          modelName: settings.geminiModel,
          w11Paused: Boolean(settings.pausedWorkers?.W11),
        });
        w11ReviewNote = queued.w11ReviewNote;
        createdApprovalIds.push(...queued.createdApprovalIds);
      }

      appendAuditLog(dataset, {
        actor_role: role,
        action: 'w01_workbench_run',
        entity_type: 'worker',
        entity_id: 'W01',
        detail: `W01 workbench executed (${workerOutput.mode_used}, model ${workerOutput.model_name}): status=${workerOutput.result.status}, valid=${validation.valid}, deliverables=${workerOutput.result.deliverables.length}, escalations=${workerOutput.result.escalations.length}, queued_s3=${createdApprovalIds.length}.`,
      });
      saveDataset(dataset);

      res.status(200).json({
        task_envelope: taskEnvelope,
        result_envelope: workerOutput.result,
        server_analysis: workerOutput.analysis,
        validation,
        mode_used: workerOutput.mode_used,
        model_name: workerOutput.model_name,
        w11_review_note: w11ReviewNote,
        created_approval_ids: createdApprovalIds,
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Worker W01 execution failed.';
      appendAuditLog(dataset, {
        actor_role: role,
        action: 'w01_workbench_error',
        entity_type: 'worker',
        entity_id: 'W01',
        detail: message,
      });
      saveDataset(dataset);
      res.status(502).json({ error: message });
    }
  });

  // -------------------------------------------------------------------------
  // STEP 5 ROUTES: Worker W02 (Needs analysis and competencies)
  // -------------------------------------------------------------------------

  app.get('/api/workers/W02/spec', (_req, res) => {
    const dataset = getDataset();
    const kpiConfig = getKpiConfig();
    const settings = getSettings();
    const snapshot = calculateAnalyticsSnapshot(dataset, kpiConfig);

    res.json({
      spec: W02_SPEC_SUMMARY,
      presets: W02_SAMPLE_PRESETS,
      s2Gaps: snapshot.gaps,
      s2Kpis: snapshot.kpis,
      controls: {
        demoMode: settings.demoMode,
        systemPaused: settings.systemPaused,
        pausedWorkers: settings.pausedWorkers,
        geminiModel: settings.geminiModel,
      },
    });
  });

  app.post('/api/workers/W02/run', async (req, res) => {
    const role = parseDemoRole(req);
    if (role === 'viewer') {
      res.status(403).json({
        error: 'Viewer role is read-only and cannot run Worker W02.',
      });
      return;
    }

    const settings = getSettings();
    const dataset = getDataset();
    if (settings.systemPaused) {
      res.status(409).json({
        error: 'System pause switch is enabled. Resume the system before running W02.',
      });
      return;
    }
    if (settings.pausedWorkers?.W02) {
      res.status(409).json({
        error: 'Worker W02 is paused. Resume W02 before running it.',
      });
      return;
    }

    const body = req.body ?? {};
    const rawInput = body.input as Partial<W02InputPayload> | undefined;
    if (!rawInput || typeof rawInput !== 'object') {
      res.status(400).json({ error: 'Missing W02 input payload.' });
      return;
    }

    const clampStr = (val: unknown, maxLen = 300): string =>
      typeof val === 'string' ? val.trim().slice(0, maxLen) : '';
    const clampScore = (val: unknown, fallback = 3): number => {
      const n = Math.round(Number(val));
      return Number.isInteger(n) && n >= 1 && n <= 5 ? n : fallback;
    };
    const validEvidenceTypes = new Set<W02EvidenceSourceType>([
      'observation',
      'interview',
      'survey',
      'assessment',
      'audit',
      'complaint',
      'kpi_data',
      'job_description',
    ]);
    const validCauseFactors = new Set<W02CauseFactor>(W02_CAUSE_FACTORS);

    const rawBaseline = rawInput.kpi_baseline;
    const sanitizedBaseline =
      rawBaseline === null || rawBaseline === undefined
        ? null
        : typeof rawBaseline === 'number' && Number.isFinite(rawBaseline)
          ? rawBaseline
          : clampStr(rawBaseline, 120) || null;

    const sanitizedInput: W02InputPayload = {
      scenario_title:
        clampStr(rawInput.scenario_title, 180) ||
        'W02 Needs Analysis Run (Fictional sample data)',
      business_problem: clampStr(rawInput.business_problem, 500),
      sponsor: clampStr(rawInput.sponsor, 120),
      audience_role: clampStr(rawInput.audience_role, 120) || 'Retail Store Staff',
      kpi_name: clampStr(rawInput.kpi_name, 140),
      kpi_baseline: sanitizedBaseline,
      kpi_target: clampStr(rawInput.kpi_target, 140),
      target_date:
        clampStr(rawInput.target_date, 32) ||
        new Date(Date.now() + 90 * 86400_000).toISOString().slice(0, 10),
      current_performance: clampStr(rawInput.current_performance, 400),
      required_performance: clampStr(rawInput.required_performance, 400),
      job_description_summary: clampStr(rawInput.job_description_summary, 400),
      evidence_items: Array.isArray(rawInput.evidence_items)
        ? rawInput.evidence_items.slice(0, 20).map((e, idx) => ({
            evidence_id: clampStr(e?.evidence_id, 24) || `EV-${idx + 1}`,
            source_type: validEvidenceTypes.has(e?.source_type as W02EvidenceSourceType)
              ? (e.source_type as W02EvidenceSourceType)
              : 'observation',
            source_label: clampStr(e?.source_label, 140) || `Source ${idx + 1}`,
            date: clampStr(e?.date, 32) || new Date().toISOString().slice(0, 10),
            summary: clampStr(e?.summary, 400),
          }))
        : [],
      cause_checks: Array.isArray(rawInput.cause_checks)
        ? rawInput.cause_checks
            .filter((c) => validCauseFactors.has(c?.factor as W02CauseFactor))
            .slice(0, 10)
            .map((c) => ({
              factor: c.factor as W02CauseFactor,
              status:
                c.status === 'gap_confirmed' ||
                c.status === 'no_gap' ||
                c.status === 'needs_evidence'
                  ? c.status
                  : 'needs_evidence',
              detail: clampStr(c.detail, 300),
              non_training_owner:
                typeof c.non_training_owner === 'string' && c.non_training_owner.trim()
                  ? clampStr(c.non_training_owner, 140)
                  : null,
            }))
        : [],
      gap_scoring: {
        gap_id: clampStr(rawInput.gap_scoring?.gap_id, 32) || 'GAP-W02',
        impact: clampScore(rawInput.gap_scoring?.impact, 3),
        impact_reason: clampStr(rawInput.gap_scoring?.impact_reason, 220),
        urgency: clampScore(rawInput.gap_scoring?.urgency, 3),
        urgency_reason: clampStr(rawInput.gap_scoring?.urgency_reason, 220),
        size: clampScore(rawInput.gap_scoring?.size, 3),
        size_reason: clampStr(rawInput.gap_scoring?.size_reason, 220),
        people: clampScore(rawInput.gap_scoring?.people, 3),
        people_reason: clampStr(rawInput.gap_scoring?.people_reason, 220),
      },
      skills_matrix_inputs: Array.isArray(rawInput.skills_matrix_inputs)
        ? rawInput.skills_matrix_inputs.slice(0, 30).map((row, idx) => {
            const humanEntered = row?.entered_by_human === true;
            const rawLvl =
              row?.assessed_level === null || row?.assessed_level === undefined
                ? null
                : Math.round(Number(row.assessed_level));
            const safeLvl =
              humanEntered && rawLvl !== null && rawLvl >= 1 && rawLvl <= 4
                ? rawLvl
                : null;
            const rawTarget = Math.round(Number(row?.target_level));
            const safeTarget = (
              rawTarget >= 1 && rawTarget <= 4 ? rawTarget : 3
            ) as 1 | 2 | 3 | 4;
            return {
              person_id: clampStr(row?.person_id, 24) || `P${String(idx + 1).padStart(3, '0')}`,
              role: clampStr(row?.role, 80) || 'Store Associate',
              skill: clampStr(row?.skill, 120) || 'Core Skill',
              assessed_level: safeLvl,
              entered_by_human: humanEntered && safeLvl !== null,
              target_level: safeTarget,
            };
          })
        : [],
    };

    const executionMode =
      body.executionMode === 'live_gemini' || body.executionMode === 'demo_saved'
        ? body.executionMode
        : settings.demoMode
          ? 'demo_saved'
          : 'live_gemini';
    const useDemoMode = executionMode === 'demo_saved';
    const queueToS3 = Boolean(body.queueToS3);

    const duties = getDuties();
    const agents = getAgents();
    const kpiConfig = getKpiConfig();
    const s1Report = validateOperationalDataset(dataset);
    const snapshot = calculateAnalyticsSnapshot(dataset, kpiConfig);

    const runId = `W02-RUN-${Date.now().toString(36).slice(-5).toUpperCase()}`;
    const dueAt = new Date(Date.now() + 5 * 86400_000).toISOString().slice(0, 10);

    const taskEnvelope: TaskEnvelope = {
      task_id: `${runId}-T01`,
      worker_id: 'W02',
      trigger: 'w02_workbench',
      duty_ids: ['D06', 'D07', 'D08'],
      programme_id: null,
      period: `${dataset.months[0]} to ${dataset.months[dataset.months.length - 1]}`,
      inputs: {
        fictional_data_notice: 'Fictional sample data',
        scenario_title: sanitizedInput.scenario_title,
        kpi_name: sanitizedInput.kpi_name,
        has_baseline: sanitizedInput.kpi_baseline !== null,
        evidence_count: sanitizedInput.evidence_items.length,
      },
      kpi_results: snapshot.kpis,
      data_issues: [...s1Report.missingInputs, ...s1Report.impossibleValues],
      question:
        'Prove whether a gap exists, diagnose all 7 cause factors, calculate S2 gap priority, and draft TNA / competency deliverables within L1 scope.',
      due_at: dueAt,
    };

    try {
      const workerOutput = await runWorkerW02({
        task: taskEnvelope,
        input: sanitizedInput,
        duties,
        snapshot,
        demoMode: useDemoMode,
        modelName: settings.geminiModel,
      });

      const validation = validateResultEnvelope(
        taskEnvelope,
        workerOutput.result,
        duties,
        snapshot.kpis
      );

      let w11ReviewNote: string | null = null;
      const createdApprovalIds: string[] = [];

      if (
        queueToS3 &&
        validation.valid &&
        workerOutput.result.deliverables.length > 0
      ) {
        const queued = await reviewAndQueueWorkerDraftsWithW11({
          dataset,
          runId,
          authorTask: taskEnvelope,
          authorResult: workerOutput.result,
          duties,
          snapshot,
          demoMode: useDemoMode,
          modelName: settings.geminiModel,
          w11Paused: Boolean(settings.pausedWorkers?.W11),
        });
        w11ReviewNote = queued.w11ReviewNote;
        createdApprovalIds.push(...queued.createdApprovalIds);
      }

      appendAuditLog(dataset, {
        actor_role: role,
        action: 'w02_workbench_run',
        entity_type: 'worker',
        entity_id: 'W02',
        detail: `W02 workbench executed (${workerOutput.mode_used}, model ${workerOutput.model_name}): status=${workerOutput.result.status}, valid=${validation.valid}, recommend_training=${workerOutput.analysis.recommend_training}, s2_priority=${workerOutput.analysis.s2_gap_priority.priority_score ?? 'blocked'}, queued_s3=${createdApprovalIds.length}.`,
      });
      saveDataset(dataset);

      res.status(200).json({
        task_envelope: taskEnvelope,
        result_envelope: workerOutput.result,
        server_analysis: workerOutput.analysis,
        validation,
        mode_used: workerOutput.mode_used,
        model_name: workerOutput.model_name,
        w11_review_note: w11ReviewNote,
        created_approval_ids: createdApprovalIds,
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Worker W02 execution failed.';
      appendAuditLog(dataset, {
        actor_role: role,
        action: 'w02_workbench_error',
        entity_type: 'worker',
        entity_id: 'W02',
        detail: message,
      });
      saveDataset(dataset);
      res.status(502).json({ error: message });
    }
  });

  // -------------------------------------------------------------------------
  // STEP 6 ROUTES: Worker W03 (Course design)
  // -------------------------------------------------------------------------

  app.get('/api/workers/W03/spec', (_req, res) => {
    const dataset = getDataset();
    const kpiConfig = getKpiConfig();
    const settings = getSettings();
    const snapshot = calculateAnalyticsSnapshot(dataset, kpiConfig);
    const effortRates = settings.w03EffortRates ?? BASELINE_W03_EFFORT_RATES;

    res.json({
      spec: buildW03SpecSummary(effortRates),
      presets: W03_SAMPLE_PRESETS,
      effortRates,
      s2Kpis: snapshot.kpis,
      controls: {
        demoMode: settings.demoMode,
        systemPaused: settings.systemPaused,
        pausedWorkers: settings.pausedWorkers,
        geminiModel: settings.geminiModel,
      },
    });
  });

  app.put('/api/workers/W03/effort-rates', (req, res) => {
    const role = parseDemoRole(req);
    if (role === 'viewer') {
      res.status(403).json({
        error: 'Viewer role is read-only and cannot edit W03 effort estimates.',
      });
      return;
    }

    const body = req.body ?? {};
    const modalities: W03Modality[] = [
      'instructor_led',
      'basic_elearning',
      'interactive',
      'microlearning',
    ];
    const current = getSettings();
    const nextRates: W03EffortRateTable = structuredClone(
      current.w03EffortRates ?? BASELINE_W03_EFFORT_RATES
    );

    for (const mod of modalities) {
      const incoming = body[mod];
      if (!incoming || typeof incoming !== 'object') continue;
      const min = Number(incoming.min);
      const max = Number(incoming.max);
      if (
        !Number.isFinite(min) ||
        !Number.isFinite(max) ||
        min <= 0 ||
        max < min ||
        max > 1000
      ) {
        res.status(400).json({
          error: `Invalid effort rate range for ${mod}: min must be > 0 and max must be >= min (<= 1000).`,
        });
        return;
      }
      nextRates[mod] = { min: Math.round(min), max: Math.round(max) };
    }

    const updated = {
      ...current,
      w03EffortRates: nextRates,
      updatedAt: new Date().toISOString(),
    };
    saveSettings(updated);

    const dataset = getDataset();
    appendAuditLog(dataset, {
      actor_role: role,
      action: 'w03_effort_rates_updated',
      entity_type: 'worker',
      entity_id: 'W03',
      detail: `Updated W03 effort hours/learning hour planning estimates: ILT ${nextRates.instructor_led.min}-${nextRates.instructor_led.max}, basic e-learning ${nextRates.basic_elearning.min}-${nextRates.basic_elearning.max}, interactive ${nextRates.interactive.min}-${nextRates.interactive.max}, microlearning ${nextRates.microlearning.min}-${nextRates.microlearning.max}.`,
    });
    saveDataset(dataset);

    res.json({ effortRates: nextRates, spec: buildW03SpecSummary(nextRates) });
  });

  app.post('/api/workers/W03/run', async (req, res) => {
    const role = parseDemoRole(req);
    if (role === 'viewer') {
      res.status(403).json({
        error: 'Viewer role is read-only and cannot run Worker W03.',
      });
      return;
    }

    const settings = getSettings();
    const dataset = getDataset();
    if (settings.systemPaused) {
      res.status(409).json({
        error:
          'System pause switch is enabled. Resume the system before running W03.',
      });
      return;
    }
    if (settings.pausedWorkers?.W03) {
      res.status(409).json({
        error: 'Worker W03 is paused. Resume W03 before running it.',
      });
      return;
    }

    const body = req.body ?? {};
    const rawInput = body.input as Partial<W03InputPayload> | undefined;
    if (!rawInput || typeof rawInput !== 'object') {
      res.status(400).json({ error: 'Missing W03 input payload.' });
      return;
    }

    const clampStr = (val: unknown, maxLen = 320): string =>
      typeof val === 'string' ? val.trim().slice(0, maxLen) : '';
    const clampNum = (val: unknown, min = 0, max = 10000, fallback = 0): number => {
      const n = Number(val);
      return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
    };

    const validStages = new Set<W03Stage>([
      'stage_a_design_document',
      'stage_b_materials',
      'stage_c_pilot',
    ]);
    const validModalities = new Set<W03Modality>([
      'instructor_led',
      'basic_elearning',
      'interactive',
      'microlearning',
    ]);
    const validModels = new Set<W03DesignModel>([
      'ADDIE',
      'SAM',
      'Backward Design',
      'Action Mapping',
      'Dick and Carey',
      'Kemp',
      '4C/ID',
    ]);
    const validBlooms = new Set<W03BloomLevel>([
      'Remember',
      'Understand',
      'Apply',
      'Analyse',
      'Evaluate',
      'Create',
    ]);
    const validDomains = new Set<W03Domain>([
      'Cognitive',
      'Affective',
      'Psychomotor',
    ]);

    const rawPilot = rawInput.pilot_results;
    const sanitizedPilot =
      rawPilot && typeof rawPilot === 'object'
        ? {
            entered_by_human: rawPilot.entered_by_human === true,
            pilot_date:
              clampStr(rawPilot.pilot_date, 32) ||
              new Date().toISOString().slice(0, 10),
            cohort_size: Math.round(clampNum(rawPilot.cohort_size, 1, 500, 12)),
            completion_pct: clampNum(rawPilot.completion_pct, 0, 100, 0),
            avg_pre_score: clampNum(rawPilot.avg_pre_score, 0, 100, 0),
            avg_post_score: clampNum(rawPilot.avg_post_score, 0, 100, 0),
            satisfaction_pct: clampNum(rawPilot.satisfaction_pct, 0, 100, 0),
            observed_issues: Array.isArray(rawPilot.observed_issues)
              ? rawPilot.observed_issues
                  .slice(0, 15)
                  .map((s) => clampStr(s, 260))
                  .filter(Boolean)
              : [],
            sme_fact_check_confirmed: rawPilot.sme_fact_check_confirmed === true,
          }
        : null;

    const sanitizedInput: W03InputPayload = {
      scenario_title:
        clampStr(rawInput.scenario_title, 180) ||
        'W03 Course Design Run (Fictional sample data)',
      stage: validStages.has(rawInput.stage as W03Stage)
        ? (rawInput.stage as W03Stage)
        : 'stage_a_design_document',
      gate2_approved: rawInput.gate2_approved === true,
      gate2_approval_ref:
        typeof rawInput.gate2_approval_ref === 'string' &&
        rawInput.gate2_approval_ref.trim()
          ? clampStr(rawInput.gate2_approval_ref, 64)
          : null,
      approved_tna_ref:
        clampStr(rawInput.approved_tna_ref, 80) || 'TNA-APPROVED-L1',
      business_goal: clampStr(rawInput.business_goal, 400),
      audience: clampStr(rawInput.audience, 200) || 'Retail Store Staff',
      devices: Array.isArray(rawInput.devices)
        ? rawInput.devices
            .slice(0, 12)
            .map((d) => clampStr(d, 80))
            .filter(Boolean)
        : ['Store tablet'],
      languages: Array.isArray(rawInput.languages)
        ? rawInput.languages
            .slice(0, 10)
            .map((l) => clampStr(l, 60))
            .filter(Boolean)
        : ['English (UK)'],
      modality: validModalities.has(rawInput.modality as W03Modality)
        ? (rawInput.modality as W03Modality)
        : 'instructor_led',
      design_model: validModels.has(rawInput.design_model as W03DesignModel)
        ? (rawInput.design_model as W03DesignModel)
        : 'Backward Design',
      design_model_reason:
        clampStr(rawInput.design_model_reason, 320) ||
        'Starts from observable job outcomes and objective-aligned assessments.',
      time_budget_note: clampStr(rawInput.time_budget_note, 260),
      stakeholder_request_notes: clampStr(
        rawInput.stakeholder_request_notes,
        500
      ),
      sme_sources: Array.isArray(rawInput.sme_sources)
        ? rawInput.sme_sources
            .slice(0, 15)
            .map((s) => clampStr(s, 180))
            .filter(Boolean)
        : [],
      sme_fact_check_confirmed: rawInput.sme_fact_check_confirmed === true,
      captions_listed: rawInput.captions_listed === true,
      alt_text_listed: rawInput.alt_text_listed === true,
      objectives: Array.isArray(rawInput.objectives)
        ? rawInput.objectives.slice(0, 20).map((o, idx) => ({
            objective_id:
              clampStr(o?.objective_id, 24) ||
              `OBJ-${String(idx + 1).padStart(2, '0')}`,
            audience: clampStr(o?.audience, 120) || 'Store Associates',
            behaviour: clampStr(o?.behaviour, 260),
            condition: clampStr(o?.condition, 240),
            degree: clampStr(o?.degree, 240),
            bloom_level: validBlooms.has(o?.bloom_level as W03BloomLevel)
              ? (o.bloom_level as W03BloomLevel)
              : 'Apply',
            domain: validDomains.has(o?.domain as W03Domain)
              ? (o.domain as W03Domain)
              : 'Cognitive',
            assessment_method: clampStr(o?.assessment_method, 260),
          }))
        : [],
      modules: Array.isArray(rawInput.modules)
        ? rawInput.modules.slice(0, 20).map((m, idx) => ({
            module_id:
              clampStr(m?.module_id, 24) ||
              `MOD-${String(idx + 1).padStart(2, '0')}`,
            title: clampStr(m?.title, 180) || `Module ${idx + 1}`,
            total_minutes: clampNum(m?.total_minutes, 0, 1440, 0),
            practice_feedback_minutes: clampNum(
              m?.practice_feedback_minutes,
              0,
              1440,
              0
            ),
            mapped_objective_ids: Array.isArray(m?.mapped_objective_ids)
              ? m.mapped_objective_ids
                  .slice(0, 20)
                  .map((id) => clampStr(id, 24))
                  .filter(Boolean)
              : [],
            methods: clampStr(m?.methods, 300),
          }))
        : [],
      pilot_results: sanitizedPilot,
    };

    const executionMode =
      body.executionMode === 'live_gemini' || body.executionMode === 'demo_saved'
        ? body.executionMode
        : settings.demoMode
          ? 'demo_saved'
          : 'live_gemini';
    const useDemoMode = executionMode === 'demo_saved';
    const queueToS3 = Boolean(body.queueToS3);

    const duties = getDuties();
    const agents = getAgents();
    const kpiConfig = getKpiConfig();
    const s1Report = validateOperationalDataset(dataset);
    const snapshot = calculateAnalyticsSnapshot(dataset, kpiConfig);

    const runId = `W03-RUN-${Date.now().toString(36).slice(-5).toUpperCase()}`;
    const dueAt = new Date(Date.now() + 7 * 86400_000).toISOString().slice(0, 10);

    const taskEnvelope: TaskEnvelope = {
      task_id: `${runId}-T01`,
      worker_id: 'W03',
      trigger: 'w03_workbench',
      duty_ids: ['D09', 'D10', 'D11', 'D12'],
      programme_id: null,
      period: `${dataset.months[0]} to ${dataset.months[dataset.months.length - 1]}`,
      inputs: {
        fictional_data_notice: 'Fictional sample data',
        scenario_title: sanitizedInput.scenario_title,
        stage: sanitizedInput.stage,
        gate2_approved: sanitizedInput.gate2_approved,
        modality: sanitizedInput.modality,
      },
      kpi_results: snapshot.kpis,
      data_issues: [...s1Report.missingInputs, ...s1Report.impossibleValues],
      question:
        'Execute W03 two-stage course design (Stage A design document; Stage B materials only after Gate 2; Stage C pilot) with code-enforced quality checks.',
      due_at: dueAt,
    };

    try {
      const workerOutput = await runWorkerW03({
        task: taskEnvelope,
        input: sanitizedInput,
        duties,
        snapshot,
        demoMode: useDemoMode,
        modelName: settings.geminiModel,
        effortRates: settings.w03EffortRates,
      });

      const validation = validateResultEnvelope(
        taskEnvelope,
        workerOutput.result,
        duties,
        snapshot.kpis
      );

      let w11ReviewNote: string | null = null;
      const createdApprovalIds: string[] = [];

      if (
        queueToS3 &&
        validation.valid &&
        workerOutput.result.deliverables.length > 0
      ) {
        const queued = await reviewAndQueueWorkerDraftsWithW11({
          dataset,
          runId,
          authorTask: taskEnvelope,
          authorResult: workerOutput.result,
          duties,
          snapshot,
          demoMode: useDemoMode,
          modelName: settings.geminiModel,
          w11Paused: Boolean(settings.pausedWorkers?.W11),
        });
        w11ReviewNote = queued.w11ReviewNote;
        createdApprovalIds.push(...queued.createdApprovalIds);
      }

      appendAuditLog(dataset, {
        actor_role: role,
        action: 'w03_workbench_run',
        entity_type: 'worker',
        entity_id: 'W03',
        detail: `W03 workbench executed (${workerOutput.mode_used}, model ${workerOutput.model_name}): stage=${sanitizedInput.stage}, gate2=${sanitizedInput.gate2_approved}, status=${workerOutput.result.status}, valid=${validation.valid}, practice_pct=${workerOutput.analysis.practice_feedback_pct}%, queued_s3=${createdApprovalIds.length}.`,
      });
      saveDataset(dataset);

      res.status(200).json({
        task_envelope: taskEnvelope,
        result_envelope: workerOutput.result,
        server_analysis: workerOutput.analysis,
        validation,
        mode_used: workerOutput.mode_used,
        model_name: workerOutput.model_name,
        w11_review_note: w11ReviewNote,
        created_approval_ids: createdApprovalIds,
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Worker W03 execution failed.';
      appendAuditLog(dataset, {
        actor_role: role,
        action: 'w03_workbench_error',
        entity_type: 'worker',
        entity_id: 'W03',
        detail: message,
      });
      saveDataset(dataset);
      res.status(502).json({ error: message });
    }
  });

  // -------------------------------------------------------------------------
  // STEP 7 ROUTES: Worker W04 (Delivery and facilitation)
  // -------------------------------------------------------------------------

  app.get('/api/workers/W04/spec', (_req, res) => {
    const dataset = getDataset();
    const kpiConfig = getKpiConfig();
    const settings = getSettings();
    const snapshot = calculateAnalyticsSnapshot(dataset, kpiConfig);

    res.json({
      spec: W04_SPEC_SUMMARY,
      presets: W04_SAMPLE_PRESETS,
      trainerObservations: dataset.trainer_observations ?? [],
      s2Kpis: snapshot.kpis,
      controls: {
        demoMode: settings.demoMode,
        systemPaused: settings.systemPaused,
        pausedWorkers: settings.pausedWorkers,
        geminiModel: settings.geminiModel,
      },
    });
  });

  app.post('/api/workers/W04/observations', (req, res) => {
    const role = parseDemoRole(req);
    if (role === 'viewer') {
      res.status(403).json({
        error: 'Viewer role is read-only and cannot record trainer observations.',
      });
      return;
    }

    const body = req.body ?? {};
    const clampStr = (val: unknown, maxLen = 280): string =>
      typeof val === 'string' ? val.trim().slice(0, maxLen) : '';

    const trainerId = clampStr(body.trainer_id, 32);
    const observerId = clampStr(body.observer_id, 32);
    const programmeId = clampStr(body.programme_id, 32) || 'PRG-01';
    const sessionDate =
      clampStr(body.session_date, 20) || new Date().toISOString().slice(0, 10);

    if (!trainerId) {
      res.status(400).json({ error: 'trainer_id is required (e.g. T-02).' });
      return;
    }
    if (!observerId) {
      res.status(400).json({ error: 'observer_id is required (e.g. OBS-01).' });
      return;
    }

    const rawScores = body.scores as Record<string, unknown> | undefined;
    if (!rawScores || typeof rawScores !== 'object') {
      res.status(400).json({
        error: 'scores object is required with integer ratings 1–4 for all 8 observation dimensions.',
      });
      return;
    }

    const scores = {} as W04ObservationScores;
    for (const dim of W04_OBSERVATION_DIMENSIONS) {
      const val = Number(rawScores[dim]);
      if (!Number.isInteger(val) || val < 1 || val > 4) {
        res.status(400).json({
          error: `Invalid score for "${dim}": must be an integer between 1 and 4.`,
        });
        return;
      }
      scores[dim as W04ObservationDimension] = val as 1 | 2 | 3 | 4;
    }

    const dataset = getDataset();
    if (!Array.isArray(dataset.trainer_observations)) {
      dataset.trainer_observations = [];
    }

    const observation: W04TrainerObservationRecord = {
      observation_id: `OBS-${trainerId.replace(/[^A-Z0-9]/gi, '').toUpperCase()}-${String(
        dataset.trainer_observations.length + 1
      ).padStart(2, '0')}-${Date.now().toString(36).slice(-3).toUpperCase()}`,
      trainer_id: trainerId,
      observer_id: observerId,
      programme_id: programmeId,
      session_date: sessionDate,
      entered_by_human: true,
      scores,
      strengths_note:
        clampStr(body.strengths_note, 360) ||
        'Human observer strengths note pending.',
      development_note:
        clampStr(body.development_note, 360) ||
        'Human observer development note pending.',
      recorded_at: new Date().toISOString(),
    };

    dataset.trainer_observations.unshift(observation);

    appendAuditLog(dataset, {
      actor_role: role,
      action: 'w04_observation_recorded',
      entity_type: 'worker',
      entity_id: 'W04',
      detail: `Human observation ${observation.observation_id} recorded by ${observerId} for trainer ${trainerId} (${programmeId}, ${sessionDate}). No automated certification verdict issued.`,
    });
    saveDataset(dataset);

    res.status(201).json({
      observation,
      trainerObservations: dataset.trainer_observations,
    });
  });

  app.post('/api/workers/W04/run', async (req, res) => {
    const role = parseDemoRole(req);
    if (role === 'viewer') {
      res.status(403).json({
        error: 'Viewer role is read-only and cannot run Worker W04.',
      });
      return;
    }

    const settings = getSettings();
    const dataset = getDataset();
    if (settings.systemPaused) {
      res.status(409).json({
        error:
          'System pause switch is enabled. Resume the system before running W04.',
      });
      return;
    }
    if (settings.pausedWorkers?.W04) {
      res.status(409).json({
        error: 'Worker W04 is paused. Resume W04 before running it.',
      });
      return;
    }

    const body = req.body ?? {};
    const rawInput = body.input as Partial<W04InputPayload> | undefined;
    if (!rawInput || typeof rawInput !== 'object') {
      res.status(400).json({ error: 'Missing W04 input payload.' });
      return;
    }

    const clampStr = (val: unknown, maxLen = 320): string =>
      typeof val === 'string' ? val.trim().slice(0, maxLen) : '';
    const clampInt = (val: unknown, min: number, max: number, fallback: number): number => {
      const n = Math.round(Number(val));
      return Number.isInteger(n) && n >= min && n <= max ? n : fallback;
    };

    const rawPassMark: unknown = rawInput.certification_pass_mark;
    const sanitizedPassMark =
      rawPassMark === null || rawPassMark === undefined || rawPassMark === ''
        ? null
        : Number.isFinite(Number(rawPassMark)) &&
            Number(rawPassMark) >= 1 &&
            Number(rawPassMark) <= 4
          ? Math.round(Number(rawPassMark) * 10) / 10
          : null;

    const rawChecklist = rawInput.readiness_checklist;
    const sanitizedChecklist = {
      nominations: rawChecklist?.nominations === true,
      manager_brief: rawChecklist?.manager_brief === true,
      pre_assessment: rawChecklist?.pre_assessment === true,
      room: rawChecklist?.room === true,
      technology: rawChecklist?.technology === true,
      materials: rawChecklist?.materials === true,
    };

    const rawObservations = Array.isArray(rawInput.observation_entries)
      ? rawInput.observation_entries
      : dataset.trainer_observations ?? [];

    const sanitizedObservations: W04TrainerObservationRecord[] = [];
    for (const item of rawObservations.slice(0, 40)) {
      if (!item || typeof item !== 'object' || item.entered_by_human !== true) {
        continue;
      }
      const rawScores = item.scores as Record<string, unknown> | undefined;
      if (!rawScores) continue;
      const validScores = {} as W04ObservationScores;
      let scoresOk = true;
      for (const dim of W04_OBSERVATION_DIMENSIONS) {
        const v = Number(rawScores[dim]);
        if (!Number.isInteger(v) || v < 1 || v > 4) {
          scoresOk = false;
          break;
        }
        validScores[dim] = v as 1 | 2 | 3 | 4;
      }
      if (!scoresOk) continue;

      sanitizedObservations.push({
        observation_id:
          clampStr(item.observation_id, 40) ||
          `OBS-${sanitizedObservations.length + 1}`,
        trainer_id: clampStr(item.trainer_id, 32) || 'T-01',
        observer_id: clampStr(item.observer_id, 32) || 'OBS-01',
        programme_id: clampStr(item.programme_id, 32) || 'PRG-01',
        session_date:
          clampStr(item.session_date, 20) ||
          new Date().toISOString().slice(0, 10),
        entered_by_human: true,
        scores: validScores,
        strengths_note: clampStr(item.strengths_note, 360),
        development_note: clampStr(item.development_note, 360),
        recorded_at:
          clampStr(item.recorded_at, 40) || new Date().toISOString(),
      });
    }

    const sanitizedInput: W04InputPayload = {
      scenario_title:
        clampStr(rawInput.scenario_title, 180) ||
        'W04 Delivery & Facilitation Run (Fictional sample data)',
      request_text: clampStr(rawInput.request_text, 500),
      approved_course_package_ref:
        clampStr(rawInput.approved_course_package_ref, 80) ||
        'PRG-01-GATE3-APPROVED',
      programme_id: clampStr(rawInput.programme_id, 32) || 'PRG-01',
      session_date:
        clampStr(rawInput.session_date, 20) ||
        new Date(Date.now() + 7 * 86400_000).toISOString().slice(0, 10),
      site_scope: clampStr(rawInput.site_scope, 140) || 'Sites S01, S02, S03',
      trainer_ids: Array.isArray(rawInput.trainer_ids)
        ? rawInput.trainer_ids
            .slice(0, 20)
            .map((t) => clampStr(t, 24))
            .filter(Boolean)
        : ['T-01', 'T-02'],
      certification_pass_mark: sanitizedPassMark,
      readiness_checklist: sanitizedChecklist,
      calendar_note: clampStr(rawInput.calendar_note, 320),
      nominations_count: clampInt(rawInput.nominations_count, 0, 500, 24),
      expected_attendees_count: clampInt(
        rawInput.expected_attendees_count,
        0,
        500,
        20
      ),
      observation_entries: sanitizedObservations,
    };

    const executionMode =
      body.executionMode === 'live_gemini' || body.executionMode === 'demo_saved'
        ? body.executionMode
        : settings.demoMode
          ? 'demo_saved'
          : 'live_gemini';
    const useDemoMode = executionMode === 'demo_saved';
    const queueToS3 = Boolean(body.queueToS3);

    const duties = getDuties();
    const agents = getAgents();
    const kpiConfig = getKpiConfig();
    const s1Report = validateOperationalDataset(dataset);
    const snapshot = calculateAnalyticsSnapshot(dataset, kpiConfig);

    const runId = `W04-RUN-${Date.now().toString(36).slice(-5).toUpperCase()}`;
    const dueAt = new Date(Date.now() + 5 * 86400_000).toISOString().slice(0, 10);

    const taskEnvelope: TaskEnvelope = {
      task_id: `${runId}-T01`,
      worker_id: 'W04',
      trigger: 'w04_workbench',
      duty_ids: ['D13', 'D14', 'D15', 'D16'],
      programme_id: sanitizedInput.programme_id,
      period: `${dataset.months[0]} to ${dataset.months[dataset.months.length - 1]}`,
      inputs: {
        fictional_data_notice: 'Fictional sample data',
        scenario_title: sanitizedInput.scenario_title,
        programme_id: sanitizedInput.programme_id,
        session_date: sanitizedInput.session_date,
        trainer_ids: sanitizedInput.trainer_ids,
        observation_count: sanitizedInput.observation_entries.length,
      },
      kpi_results: snapshot.kpis,
      data_issues: [...s1Report.missingInputs, ...s1Report.impossibleValues],
      question:
        'Execute W04 delivery readiness, facilitation support, human observation evidence compilation, transfer follow-ups (7/30/90d), and S2 L01/L02 exception actions without certifying trainers.',
      due_at: dueAt,
    };

    try {
      const workerOutput = await runWorkerW04({
        task: taskEnvelope,
        input: sanitizedInput,
        duties,
        snapshot,
        demoMode: useDemoMode,
        modelName: settings.geminiModel,
      });

      const validation = validateResultEnvelope(
        taskEnvelope,
        workerOutput.result,
        duties,
        snapshot.kpis
      );

      let w11ReviewNote: string | null = null;
      const createdApprovalIds: string[] = [];

      if (
        queueToS3 &&
        validation.valid &&
        workerOutput.result.deliverables.length > 0
      ) {
        const queued = await reviewAndQueueWorkerDraftsWithW11({
          dataset,
          runId,
          authorTask: taskEnvelope,
          authorResult: workerOutput.result,
          duties,
          snapshot,
          demoMode: useDemoMode,
          modelName: settings.geminiModel,
          w11Paused: Boolean(settings.pausedWorkers?.W11),
        });
        w11ReviewNote = queued.w11ReviewNote;
        createdApprovalIds.push(...queued.createdApprovalIds);
      }

      appendAuditLog(dataset, {
        actor_role: role,
        action: 'w04_workbench_run',
        entity_type: 'worker',
        entity_id: 'W04',
        detail: `W04 workbench executed (${workerOutput.mode_used}, model ${workerOutput.model_name}): status=${workerOutput.result.status}, readiness=${workerOutput.analysis.readiness_status}, cert_request=${workerOutput.analysis.certification_request_detected}, valid=${validation.valid}, queued_s3=${createdApprovalIds.length}.`,
      });
      saveDataset(dataset);

      res.status(200).json({
        task_envelope: taskEnvelope,
        result_envelope: workerOutput.result,
        server_analysis: workerOutput.analysis,
        validation,
        mode_used: workerOutput.mode_used,
        model_name: workerOutput.model_name,
        w11_review_note: w11ReviewNote,
        created_approval_ids: createdApprovalIds,
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Worker W04 execution failed.';
      appendAuditLog(dataset, {
        actor_role: role,
        action: 'w04_workbench_error',
        entity_type: 'worker',
        entity_id: 'W04',
        detail: message,
      });
      saveDataset(dataset);
      res.status(502).json({ error: message });
    }
  });

  // -------------------------------------------------------------------------
  // STEP 8 ROUTES: Worker W05 (LMS and learning technology)
  // -------------------------------------------------------------------------

  app.get('/api/workers/W05/spec', (_req, res) => {
    const dataset = getDataset();
    const kpiConfig = getKpiConfig();
    const settings = getSettings();
    const snapshot = calculateAnalyticsSnapshot(dataset, kpiConfig);

    res.json({
      spec: W05_SPEC_SUMMARY,
      presets: W05_SAMPLE_PRESETS,
      s2Kpis: snapshot.kpis,
      controls: {
        demoMode: settings.demoMode,
        systemPaused: settings.systemPaused,
        pausedWorkers: settings.pausedWorkers,
        geminiModel: settings.geminiModel,
      },
    });
  });

  app.post('/api/workers/W05/run', async (req, res) => {
    const role = parseDemoRole(req);
    if (role === 'viewer') {
      res.status(403).json({
        error: 'Viewer role is read-only and cannot run Worker W05.',
      });
      return;
    }

    const settings = getSettings();
    const dataset = getDataset();
    if (settings.systemPaused) {
      res.status(409).json({
        error:
          'System pause switch is enabled. Resume the system before running W05.',
      });
      return;
    }
    if (settings.pausedWorkers?.W05) {
      res.status(409).json({
        error: 'Worker W05 is paused. Resume W05 before running it.',
      });
      return;
    }

    const body = req.body ?? {};
    const rawInput = body.input as Partial<W05InputPayload> | undefined;
    if (!rawInput || typeof rawInput !== 'object') {
      res.status(400).json({ error: 'Missing W05 input payload.' });
      return;
    }

    const clampStr = (val: unknown, maxLen = 320): string =>
      typeof val === 'string' ? val.trim().slice(0, maxLen) : '';
    const validStandards = new Set<W05LearningStandard>(W05_STANDARDS);
    const validMeasures = new Set<W05PlatformMeasureKey>(W05_PLATFORM_MEASURES);

    const rawCourse = rawInput.course_package;
    const rawPassMark: unknown = rawCourse?.pass_mark;
    const sanitizedPassMark =
      rawPassMark === null || rawPassMark === undefined || rawPassMark === ''
        ? null
        : Number.isFinite(Number(rawPassMark))
          ? Math.round(Number(rawPassMark) * 10) / 10
          : null;

    const rawAttempts: unknown = rawCourse?.attempts;
    const sanitizedAttempts =
      rawAttempts === null || rawAttempts === undefined || rawAttempts === ''
        ? null
        : Number.isInteger(Number(rawAttempts)) && Number(rawAttempts) >= 1
          ? Math.min(20, Number(rawAttempts))
          : null;

    const sanitizedMeasures: Partial<Record<W05PlatformMeasureKey, number | string>> = {};
    if (
      rawInput.supplied_platform_measures &&
      typeof rawInput.supplied_platform_measures === 'object'
    ) {
      for (const [k, v] of Object.entries(rawInput.supplied_platform_measures)) {
        if (!validMeasures.has(k as W05PlatformMeasureKey)) continue;
        if (typeof v === 'number' && Number.isFinite(v)) {
          sanitizedMeasures[k as W05PlatformMeasureKey] = v;
        } else if (typeof v === 'string' && v.trim().length > 0) {
          sanitizedMeasures[k as W05PlatformMeasureKey] = v.trim().slice(0, 80);
        }
      }
    }

    const sanitizedInput: W05InputPayload = {
      scenario_title:
        clampStr(rawInput.scenario_title, 180) ||
        'W05 LMS & Learning Technology Run (Fictional sample data)',
      request_text: clampStr(rawInput.request_text, 500),
      requirements: Array.isArray(rawInput.requirements)
        ? rawInput.requirements
            .slice(0, 20)
            .map((r) => clampStr(r, 240))
            .filter(Boolean)
        : [],
      vendor_criteria: Array.isArray(rawInput.vendor_criteria)
        ? rawInput.vendor_criteria.slice(0, 12).map((c, idx) => ({
            criterion_id: clampStr(c?.criterion_id, 24) || `CRIT-${idx + 1}`,
            label: clampStr(c?.label, 140) || `Criterion ${idx + 1}`,
            weight_pct: Number.isFinite(Number(c?.weight_pct))
              ? Math.max(0, Math.min(100, Number(c.weight_pct)))
              : 0,
          }))
        : [],
      vendor_candidates: Array.isArray(rawInput.vendor_candidates)
        ? rawInput.vendor_candidates.slice(0, 10).map((v, idx) => {
            const scores: Record<string, number> = {};
            if (v?.scores && typeof v.scores === 'object') {
              for (const [ck, cv] of Object.entries(v.scores)) {
                const n = Number(cv);
                if (Number.isFinite(n)) scores[clampStr(ck, 24)] = n;
              }
            }
            return {
              vendor_id: clampStr(v?.vendor_id, 24) || `VND-${idx + 1}`,
              vendor_name: clampStr(v?.vendor_name, 120) || `Vendor ${idx + 1}`,
              standards_supported: Array.isArray(v?.standards_supported)
                ? v.standards_supported.filter((s) =>
                    validStandards.has(s as W05LearningStandard)
                  )
                : ['SCORM'],
              facts_summary: clampStr(v?.facts_summary, 300),
              scores,
            };
          })
        : [],
      course_package: {
        title: clampStr(rawCourse?.title, 180),
        code: clampStr(rawCourse?.code, 48),
        description: clampStr(rawCourse?.description, 320),
        owner: clampStr(rawCourse?.owner, 120),
        version: clampStr(rawCourse?.version, 24),
        language: clampStr(rawCourse?.language, 48),
        duration: clampStr(rawCourse?.duration, 80),
        audience: clampStr(rawCourse?.audience, 140),
        enrolment_rule: clampStr(rawCourse?.enrolment_rule, 240),
        prerequisites: clampStr(rawCourse?.prerequisites, 180),
        pass_mark: sanitizedPassMark,
        attempts: sanitizedAttempts,
        completion_condition: clampStr(rawCourse?.completion_condition, 240),
        certificate: clampStr(rawCourse?.certificate, 180),
        validity: clampStr(rawCourse?.validity, 60),
        reminders: clampStr(rawCourse?.reminders, 200),
        desktop_test_passed: rawCourse?.desktop_test_passed === true,
        mobile_test_passed: rawCourse?.mobile_test_passed === true,
        reporting_check_passed: rawCourse?.reporting_check_passed === true,
        standard: validStandards.has(rawCourse?.standard as W05LearningStandard)
          ? (rawCourse!.standard as W05LearningStandard)
          : 'cmi5',
      },
      user_enrolment_note: clampStr(rawInput.user_enrolment_note, 320),
      error_log: Array.isArray(rawInput.error_log)
        ? rawInput.error_log.slice(0, 25).map((e, idx) => ({
            error_id: clampStr(e?.error_id, 32) || `ERR-${idx + 1}`,
            category:
              e?.category === 'enrolment_sync' ||
              e?.category === 'privacy_security' ||
              e?.category === 'content_playback' ||
              e?.category === 'sso' ||
              e?.category === 'reporting'
                ? e.category
                : 'enrolment_sync',
            severity:
              e?.severity === 'low' ||
              e?.severity === 'medium' ||
              e?.severity === 'high' ||
              e?.severity === 'critical'
                ? e.severity
                : 'medium',
            summary: clampStr(e?.summary, 360),
            affected_count: Number.isFinite(Number(e?.affected_count))
              ? Math.max(0, Math.round(Number(e.affected_count)))
              : 1,
            detected_date:
              clampStr(e?.detected_date, 20) ||
              new Date().toISOString().slice(0, 10),
            suggested_owner: clampStr(e?.suggested_owner, 140),
          }))
        : [],
      integration_list: Array.isArray(rawInput.integration_list)
        ? rawInput.integration_list.slice(0, 15).map((i, idx) => ({
            integration_id: clampStr(i?.integration_id, 24) || `INT-${idx + 1}`,
            system_name: clampStr(i?.system_name, 140) || `Integration ${idx + 1}`,
            type:
              i?.type === 'hr_system' ||
              i?.type === 'single_sign_on' ||
              i?.type === 'virtual_classroom' ||
              i?.type === 'other'
                ? i.type
                : 'other',
            standard:
              validStandards.has(i?.standard as W05LearningStandard) ||
              i?.standard === 'SAML2/OIDC' ||
              i?.standard === 'REST/CSV'
                ? i.standard
                : 'REST/CSV',
            status:
              i?.status === 'planned' ||
              i?.status === 'configured_mock' ||
              i?.status === 'error'
                ? i.status
                : 'planned',
            owner: clampStr(i?.owner, 140) || 'L&D Learning Technology Lead',
          }))
        : [],
      ai_tools: Array.isArray(rawInput.ai_tools)
        ? rawInput.ai_tools.slice(0, 15).map((t, idx) => ({
            tool_id: clampStr(t?.tool_id, 24) || `AI-${idx + 1}`,
            tool_name: clampStr(t?.tool_name, 140) || `AI Tool ${idx + 1}`,
            use: clampStr(t?.use, 260),
            data: clampStr(t?.data, 260),
            risk: clampStr(t?.risk, 260),
            human_check: clampStr(t?.human_check, 260),
          }))
        : [],
      supplied_platform_measures: sanitizedMeasures,
    };

    const executionMode =
      body.executionMode === 'live_gemini' || body.executionMode === 'demo_saved'
        ? body.executionMode
        : settings.demoMode
          ? 'demo_saved'
          : 'live_gemini';
    const useDemoMode = executionMode === 'demo_saved';
    const queueToS3 = Boolean(body.queueToS3);

    const duties = getDuties();
    const agents = getAgents();
    const kpiConfig = getKpiConfig();
    const s1Report = validateOperationalDataset(dataset);
    const snapshot = calculateAnalyticsSnapshot(dataset, kpiConfig);

    const runId = `W05-RUN-${Date.now().toString(36).slice(-5).toUpperCase()}`;
    const dueAt = new Date(Date.now() + 5 * 86400_000).toISOString().slice(0, 10);

    const taskEnvelope: TaskEnvelope = {
      task_id: `${runId}-T01`,
      worker_id: 'W05',
      trigger: 'w05_workbench',
      duty_ids: ['D17', 'D18', 'D19', 'D20'],
      programme_id: null,
      period: `${dataset.months[0]} to ${dataset.months[dataset.months.length - 1]}`,
      inputs: {
        fictional_data_notice: 'Fictional sample data',
        no_real_lms_connection: true,
        scenario_title: sanitizedInput.scenario_title,
        course_code: sanitizedInput.course_package.code,
        error_log_count: sanitizedInput.error_log.length,
      },
      kpi_results: snapshot.kpis,
      data_issues: [...s1Report.missingInputs, ...s1Report.impossibleValues],
      question:
        'Execute W05 LMS requirements, S2 vendor scoring matrix, setup plan, publishing QA, admin checklist, exception ownership, and AI tool register. Raise L3 with zero action on any privacy/security exposure.',
      due_at: dueAt,
    };

    try {
      const workerOutput = await runWorkerW05({
        task: taskEnvelope,
        input: sanitizedInput,
        duties,
        snapshot,
        demoMode: useDemoMode,
        modelName: settings.geminiModel,
      });

      const validation = validateResultEnvelope(
        taskEnvelope,
        workerOutput.result,
        duties,
        snapshot.kpis
      );

      let w11ReviewNote: string | null = null;
      const createdApprovalIds: string[] = [];

      if (
        queueToS3 &&
        validation.valid &&
        workerOutput.result.deliverables.length > 0 &&
        !workerOutput.analysis.l3_privacy_security_detected
      ) {
        const queued = await reviewAndQueueWorkerDraftsWithW11({
          dataset,
          runId,
          authorTask: taskEnvelope,
          authorResult: workerOutput.result,
          duties,
          snapshot,
          demoMode: useDemoMode,
          modelName: settings.geminiModel,
          w11Paused: Boolean(settings.pausedWorkers?.W11),
        });
        w11ReviewNote = queued.w11ReviewNote;
        createdApprovalIds.push(...queued.createdApprovalIds);
      }

      appendAuditLog(dataset, {
        actor_role: role,
        action: workerOutput.analysis.l3_privacy_security_detected
          ? 'w05_l3_privacy_security_halt'
          : 'w05_workbench_run',
        entity_type: 'worker',
        entity_id: 'W05',
        detail: `W05 workbench executed (${workerOutput.mode_used}, model ${workerOutput.model_name}): status=${workerOutput.result.status}, publish_ready=${workerOutput.analysis.publish_ready}, l3=${workerOutput.analysis.l3_privacy_security_detected}, exceptions=${workerOutput.analysis.exceptions.length}, valid=${validation.valid}, queued_s3=${createdApprovalIds.length}.`,
      });
      saveDataset(dataset);

      res.status(200).json({
        task_envelope: taskEnvelope,
        result_envelope: workerOutput.result,
        server_analysis: workerOutput.analysis,
        validation,
        mode_used: workerOutput.mode_used,
        model_name: workerOutput.model_name,
        w11_review_note: w11ReviewNote,
        created_approval_ids: createdApprovalIds,
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Worker W05 execution failed.';
      appendAuditLog(dataset, {
        actor_role: role,
        action: 'w05_workbench_error',
        entity_type: 'worker',
        entity_id: 'W05',
        detail: message,
      });
      saveDataset(dataset);
      res.status(502).json({ error: message });
    }
  });

  // -------------------------------------------------------------------------
  // STEP 9 ROUTES: Worker W06 (Measurement and analytics)
  // -------------------------------------------------------------------------

  app.get('/api/workers/W06/spec', (_req, res) => {
    const dataset = getDataset();
    const kpiConfig = getKpiConfig();
    const settings = getSettings();
    const snapshot = calculateAnalyticsSnapshot(dataset, kpiConfig);

    res.json({
      spec: W06_SPEC_SUMMARY,
      presets: W06_SAMPLE_PRESETS,
      s2Kpis: snapshot.kpis,
      s2Programmes: snapshot.programmes,
      controls: {
        demoMode: settings.demoMode,
        systemPaused: settings.systemPaused,
        pausedWorkers: settings.pausedWorkers,
        geminiModel: settings.geminiModel,
      },
    });
  });

  app.post('/api/workers/W06/run', async (req, res) => {
    const role = parseDemoRole(req);
    if (role === 'viewer') {
      res.status(403).json({
        error: 'Viewer role is read-only and cannot run Worker W06.',
      });
      return;
    }

    const settings = getSettings();
    const dataset = getDataset();
    if (settings.systemPaused) {
      res.status(409).json({
        error:
          'System pause switch is enabled. Resume the system before running W06.',
      });
      return;
    }
    if (settings.pausedWorkers?.W06) {
      res.status(409).json({
        error: 'Worker W06 is paused. Resume W06 before running it.',
      });
      return;
    }

    const body = req.body ?? {};
    const rawInput = body.input as Partial<W06InputPayload> | undefined;
    if (!rawInput || typeof rawInput !== 'object') {
      res.status(400).json({ error: 'Missing W06 input payload.' });
      return;
    }

    const clampStr = (val: unknown, maxLen = 360): string =>
      typeof val === 'string' ? val.trim().slice(0, maxLen) : '';
    const clampNullableNum = (
      val: unknown,
      min = -1_000_000,
      max = 100_000_000
    ): number | null => {
      if (val === null || val === undefined || val === '') return null;
      const n = Number(val);
      return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : null;
    };
    const clampNum = (
      val: unknown,
      min = 0,
      max = 100_000_000,
      fallback = 0
    ): number => {
      const n = Number(val);
      return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
    };

    const validFrameworks = new Set<W06EvaluationFramework>(W06_FRAMEWORKS);
    const validTimings = new Set<W06TimingWindow>(W06_TIMING_WINDOWS);
    const validLevels = new Set([
      'L4_Results',
      'L3_Behaviour',
      'L2_Learning',
      'L1_Reaction',
    ] as const);

    const rawCg = rawInput.comparison_group;
    const rawSm = rawInput.sample_metrics;
    const rawRoi = rawInput.roi_inputs;

    const sanitizedInput: W06InputPayload = {
      scenario_title:
        clampStr(rawInput.scenario_title, 180) ||
        'W06 Measurement & Analytics Run (Fictional sample data)',
      programme_id: clampStr(rawInput.programme_id, 32) || 'PRG-01',
      programme_name:
        clampStr(rawInput.programme_name, 160) || 'Retail Capability Programme',
      design_approved_yet: rawInput.design_approved_yet === true,
      request_text: clampStr(rawInput.request_text, 500),
      selected_frameworks: Array.isArray(rawInput.selected_frameworks)
        ? rawInput.selected_frameworks.filter((f): f is W06EvaluationFramework =>
            validFrameworks.has(f as W06EvaluationFramework)
          )
        : ['Kirkpatrick', 'Phillips ROI'],
      success_measures_summary: clampStr(rawInput.success_measures_summary, 400),
      evaluation_plan_levels: Array.isArray(rawInput.evaluation_plan_levels) &&
      rawInput.evaluation_plan_levels.length === 4
        ? rawInput.evaluation_plan_levels.map((lvl, idx) => ({
            level: validLevels.has(lvl?.level as never)
              ? lvl.level
              : (['L4_Results', 'L3_Behaviour', 'L2_Learning', 'L1_Reaction'][
                  idx
                ] as 'L4_Results' | 'L3_Behaviour' | 'L2_Learning' | 'L1_Reaction'),
            measure: clampStr(lvl?.measure, 240) || 'Defined measure',
            method: clampStr(lvl?.method, 240) || 'Defined method',
            timing: validTimings.has(lvl?.timing as W06TimingWindow)
              ? (lvl.timing as W06TimingWindow)
              : (['90-180 days', '30-90 days', 'end of course', 'same day'][
                  idx
                ] as W06TimingWindow),
            owner: clampStr(lvl?.owner, 120) || 'W06',
            data_source: clampStr(lvl?.data_source, 160) || 'S2 dataset',
          }))
        : structuredClone(W06_SAMPLE_PRESETS[0].payload.evaluation_plan_levels),
      comparison_group: {
        has_comparison_group: rawCg?.has_comparison_group === true,
        comparison_group_description: clampStr(
          rawCg?.comparison_group_description,
          260
        ),
        comparison_group_size: clampNullableNum(
          rawCg?.comparison_group_size,
          0,
          100_000
        ),
        comparison_baseline_value: clampNullableNum(
          rawCg?.comparison_baseline_value
        ),
        comparison_post_value: clampNullableNum(rawCg?.comparison_post_value),
      },
      sample_metrics: {
        small_sample_threshold: Math.max(
          2,
          Math.round(clampNum(rawSm?.small_sample_threshold, 2, 500, 15))
        ),
        survey_responses: clampNullableNum(rawSm?.survey_responses, 0, 100_000),
        survey_positive: clampNullableNum(rawSm?.survey_positive, 0, 100_000),
        score_participants: clampNullableNum(
          rawSm?.score_participants,
          0,
          100_000
        ),
        avg_pre_score: clampNullableNum(rawSm?.avg_pre_score, 0, 100),
        avg_post_score: clampNullableNum(rawSm?.avg_post_score, 0, 100),
        observed_count: clampNullableNum(rawSm?.observed_count, 0, 100_000),
        showing_behaviour_count: clampNullableNum(
          rawSm?.showing_behaviour_count,
          0,
          100_000
        ),
        business_kpi_name:
          clampStr(rawSm?.business_kpi_name, 140) || 'Store business KPI',
        business_kpi_unit: clampStr(rawSm?.business_kpi_unit, 32) || '%',
        business_kpi_baseline: clampNullableNum(rawSm?.business_kpi_baseline),
        business_kpi_post: clampNullableNum(rawSm?.business_kpi_post),
        business_kpi_target: clampNullableNum(rawSm?.business_kpi_target),
      },
      roi_inputs: {
        direct_cost: clampNum(rawRoi?.direct_cost, 0, 50_000_000, 0),
        travel_cost: clampNum(rawRoi?.travel_cost, 0, 50_000_000, 0),
        learner_hours: clampNum(rawRoi?.learner_hours, 0, 1_000_000, 0),
        hourly_cost: clampNum(rawRoi?.hourly_cost, 0, 10_000, 0),
        attributable_benefit: clampNullableNum(rawRoi?.attributable_benefit),
        isolation_method: clampStr(rawRoi?.isolation_method, 300),
      },
      success_cases: Array.isArray(rawInput.success_cases)
        ? rawInput.success_cases.slice(0, 12).map((sc, idx) => ({
            case_id: clampStr(sc?.case_id, 32) || `SC-${idx + 1}`,
            outcome_type:
              sc?.outcome_type === 'low_transfer'
                ? 'low_transfer'
                : 'high_transfer',
            role_site: clampStr(sc?.role_site, 140) || 'Retail Site',
            evidence_summary: clampStr(sc?.evidence_summary, 320),
            enabler_or_barrier: clampStr(sc?.enabler_or_barrier, 260),
          }))
        : [],
    };

    const executionMode =
      body.executionMode === 'live_gemini' || body.executionMode === 'demo_saved'
        ? body.executionMode
        : settings.demoMode
          ? 'demo_saved'
          : 'live_gemini';
    const useDemoMode = executionMode === 'demo_saved';
    const queueToS3 = Boolean(body.queueToS3);

    const duties = getDuties();
    const agents = getAgents();
    const kpiConfig = getKpiConfig();
    const s1Report = validateOperationalDataset(dataset);
    const snapshot = calculateAnalyticsSnapshot(dataset, kpiConfig);

    const runId = `W06-RUN-${Date.now().toString(36).slice(-5).toUpperCase()}`;
    const dueAt = new Date(Date.now() + 5 * 86400_000).toISOString().slice(0, 10);

    const taskEnvelope: TaskEnvelope = {
      task_id: `${runId}-T01`,
      worker_id: 'W06',
      trigger: 'w06_workbench',
      duty_ids: ['D21', 'D22', 'D23'],
      programme_id: sanitizedInput.programme_id,
      period: `${dataset.months[0]} to ${dataset.months[dataset.months.length - 1]}`,
      inputs: {
        fictional_data_notice: 'Fictional sample data',
        scenario_title: sanitizedInput.scenario_title,
        programme_id: sanitizedInput.programme_id,
        has_comparison_group: sanitizedInput.comparison_group.has_comparison_group,
        has_isolation_method:
          sanitizedInput.roi_inputs.isolation_method.trim().length > 0,
      },
      kpi_results: snapshot.kpis,
      data_issues: [...s1Report.missingInputs, ...s1Report.impossibleValues],
      question:
        'Execute W06 backwards evaluation plan (L4->L1), honest L1-L4 report, S2 ROI note (blocked if isolation missing), Brinkerhoff success case review, KPI narrative, and 4-cadence reporting pack.',
      due_at: dueAt,
    };

    try {
      const workerOutput = await runWorkerW06({
        task: taskEnvelope,
        input: sanitizedInput,
        duties,
        snapshot,
        demoMode: useDemoMode,
        modelName: settings.geminiModel,
      });

      const validation = validateResultEnvelope(
        taskEnvelope,
        workerOutput.result,
        duties,
        snapshot.kpis
      );

      let w11ReviewNote: string | null = null;
      const createdApprovalIds: string[] = [];

      if (
        queueToS3 &&
        validation.valid &&
        workerOutput.result.deliverables.length > 0
      ) {
        const queued = await reviewAndQueueWorkerDraftsWithW11({
          dataset,
          runId,
          authorTask: taskEnvelope,
          authorResult: workerOutput.result,
          duties,
          snapshot,
          demoMode: useDemoMode,
          modelName: settings.geminiModel,
          w11Paused: Boolean(settings.pausedWorkers?.W11),
        });
        w11ReviewNote = queued.w11ReviewNote;
        createdApprovalIds.push(...queued.createdApprovalIds);
      }

      appendAuditLog(dataset, {
        actor_role: role,
        action: 'w06_workbench_run',
        entity_type: 'worker',
        entity_id: 'W06',
        detail: `W06 workbench executed (${workerOutput.mode_used}, model ${workerOutput.model_name}): status=${workerOutput.result.status}, roi_status=${workerOutput.analysis.s2_cost_and_roi.roi_status}, comparison=${workerOutput.analysis.has_comparison_group}, small_samples=${workerOutput.analysis.small_sample_flags.length}, valid=${validation.valid}, queued_s3=${createdApprovalIds.length}.`,
      });
      saveDataset(dataset);

      res.status(200).json({
        task_envelope: taskEnvelope,
        result_envelope: workerOutput.result,
        server_analysis: workerOutput.analysis,
        validation,
        mode_used: workerOutput.mode_used,
        model_name: workerOutput.model_name,
        w11_review_note: w11ReviewNote,
        created_approval_ids: createdApprovalIds,
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Worker W06 execution failed.';
      appendAuditLog(dataset, {
        actor_role: role,
        action: 'w06_workbench_error',
        entity_type: 'worker',
        entity_id: 'W06',
        detail: message,
      });
      saveDataset(dataset);
      res.status(502).json({ error: message });
    }
  });

  // -------------------------------------------------------------------------
  // STEP 10 ROUTES: Worker W07 (Leadership and talent)
  // -------------------------------------------------------------------------

  app.get('/api/workers/W07/spec', (_req, res) => {
    const dataset = getDataset();
    const kpiConfig = getKpiConfig();
    const settings = getSettings();
    const snapshot = calculateAnalyticsSnapshot(dataset, kpiConfig);

    res.json({
      spec: W07_SPEC_SUMMARY,
      presets: W07_SAMPLE_PRESETS,
      s2Kpis: snapshot.kpis,
      controls: {
        demoMode: settings.demoMode,
        systemPaused: settings.systemPaused,
        pausedWorkers: settings.pausedWorkers,
        geminiModel: settings.geminiModel,
      },
    });
  });

  app.post('/api/workers/W07/run', async (req, res) => {
    const role = parseDemoRole(req);
    if (role === 'viewer') {
      res.status(403).json({
        error: 'Viewer role is read-only and cannot run Worker W07.',
      });
      return;
    }

    const settings = getSettings();
    const dataset = getDataset();
    if (settings.systemPaused) {
      res.status(409).json({
        error: 'System pause switch is enabled. Resume the system before running W07.',
      });
      return;
    }
    if (settings.pausedWorkers?.W07) {
      res.status(409).json({
        error: 'Worker W07 is paused. Resume W07 before running it.',
      });
      return;
    }

    const body = req.body ?? {};
    const rawInput = body.input as Partial<W07InputPayload> | undefined;
    if (!rawInput || typeof rawInput !== 'object') {
      res.status(400).json({ error: 'Missing W07 input payload.' });
      return;
    }

    const clampStr = (val: unknown, maxLen = 400): string =>
      typeof val === 'string' ? val.trim().slice(0, maxLen) : '';
    const clampStrArr = (val: unknown, maxItems = 12, maxLen = 220): string[] =>
      Array.isArray(val)
        ? val
            .slice(0, maxItems)
            .map((v) => clampStr(v, maxLen))
            .filter(Boolean)
        : [];

    const rawPlan = rawInput.development_plan;
    const defaultReviewDate = new Date(Date.now() + 30 * 86400_000)
      .toISOString()
      .slice(0, 10);

    const sanitizedInput: W07InputPayload = {
      scenario_title:
        clampStr(rawInput.scenario_title, 180) ||
        'W07 Leadership & Talent Run (Fictional sample data)',
      request_text: clampStr(rawInput.request_text, 600),
      role_standards_summary: clampStr(rawInput.role_standards_summary, 400),
      critical_roles: Array.isArray(rawInput.critical_roles)
        ? rawInput.critical_roles.slice(0, 15).map((r, idx) => ({
            role_id: clampStr(r?.role_id, 24) || `CR-0${idx + 1}`,
            role_title: clampStr(r?.role_title, 140) || `Critical Role ${idx + 1}`,
            site_scope: clampStr(r?.site_scope, 100) || 'Sites S01-S03',
            role_standard: clampStr(r?.role_standard, 260),
            human_entered_successor_ids: clampStrArr(
              r?.human_entered_successor_ids,
              10,
              24
            ),
            evidence_notes: clampStr(r?.evidence_notes, 320),
            readiness_gaps: clampStrArr(r?.readiness_gaps, 10, 180),
          }))
        : [],
      human_assessments: Array.isArray(rawInput.human_assessments)
        ? rawInput.human_assessments.slice(0, 20).map((a, idx) => ({
            person_id:
              clampStr(a?.person_id, 24) || `P${String(idx + 1).padStart(3, '0')}`,
            current_role: clampStr(a?.current_role, 120) || 'Shift Supervisor',
            target_role: clampStr(a?.target_role, 120) || 'Store Manager',
            entered_by_human: true as const,
            human_nine_box_note:
              typeof a?.human_nine_box_note === 'string' &&
              a.human_nine_box_note.trim()
                ? clampStr(a.human_nine_box_note, 220)
                : null,
            certification_date:
              typeof a?.certification_date === 'string' &&
              a.certification_date.trim()
                ? clampStr(a.certification_date, 32)
                : null,
            observed_strengths: clampStr(a?.observed_strengths, 300),
            observed_gaps: clampStr(a?.observed_gaps, 300),
          }))
        : [],
      development_plan: {
        person_id: clampStr(rawPlan?.person_id, 24) || 'P007',
        target_role: clampStr(rawPlan?.target_role, 120) || 'Store Manager',
        goal: clampStr(rawPlan?.goal, 300),
        experience_actions: clampStrArr(rawPlan?.experience_actions, 10, 240),
        coaching_actions: clampStrArr(rawPlan?.coaching_actions, 10, 240),
        formal_learning: clampStrArr(rawPlan?.formal_learning, 10, 240),
        owner: clampStr(rawPlan?.owner, 120) || 'Regional Retail Manager',
        review_date: clampStr(rawPlan?.review_date, 32) || defaultReviewDate,
        // Preserve empty observable_evidence so Spec Test 2 reliably fails validation!
        observable_evidence:
          typeof rawPlan?.observable_evidence === 'string'
            ? rawPlan.observable_evidence.trim().slice(0, 400)
            : '',
      },
      vacancies: Array.isArray(rawInput.vacancies)
        ? rawInput.vacancies.slice(0, 20).map((v, idx) => ({
            role_id: clampStr(v?.role_id, 24) || `CR-0${idx + 1}`,
            role_title: clampStr(v?.role_title, 140) || `Role ${idx + 1}`,
            filled_date:
              typeof v?.filled_date === 'string' && v.filled_date.trim()
                ? clampStr(v.filled_date, 32)
                : null,
            internal:
              typeof v?.internal === 'boolean' ? v.internal : null,
          }))
        : [],
    };

    const executionMode =
      body.executionMode === 'live_gemini' || body.executionMode === 'demo_saved'
        ? body.executionMode
        : settings.demoMode
          ? 'demo_saved'
          : 'live_gemini';
    const useDemoMode = executionMode === 'demo_saved';
    const queueToS3 = Boolean(body.queueToS3);

    const duties = getDuties();
    const agents = getAgents();
    const kpiConfig = getKpiConfig();
    const s1Report = validateOperationalDataset(dataset);
    const snapshot = calculateAnalyticsSnapshot(dataset, kpiConfig);

    const runId = `W07-RUN-${Date.now().toString(36).slice(-5).toUpperCase()}`;
    const dueAt = new Date(Date.now() + 7 * 86400_000).toISOString().slice(0, 10);

    const taskEnvelope: TaskEnvelope = {
      task_id: `${runId}-T01`,
      worker_id: 'W07',
      trigger: 'w07_workbench',
      duty_ids: ['D24', 'D25', 'D26'],
      programme_id: null,
      period: `${dataset.months[0]} to ${dataset.months[dataset.months.length - 1]}`,
      inputs: {
        fictional_data_notice: 'Fictional sample data',
        scenario_title: sanitizedInput.scenario_title,
        critical_roles_count: sanitizedInput.critical_roles.length,
        has_observable_evidence:
          sanitizedInput.development_plan.observable_evidence.length >= 5,
      },
      kpi_results: snapshot.kpis,
      data_issues: [...s1Report.missingInputs, ...s1Report.impossibleValues],
      question:
        'Execute W07 leadership journey, 70-20-10 development plan with observable evidence, GROW coaching guide, L2 evidence-only succession pack (flagging any uncovered critical roles), and S2 L08/L09/L10 exceptions. Decline promotion/ranking requests to Head of L&D and halt on L3 grievance/misconduct.',
      due_at: dueAt,
    };

    try {
      const workerOutput = await runWorkerW07({
        task: taskEnvelope,
        input: sanitizedInput,
        duties,
        snapshot,
        demoMode: useDemoMode,
        modelName: settings.geminiModel,
      });

      const validation = validateResultEnvelope(
        taskEnvelope,
        workerOutput.result,
        duties,
        snapshot.kpis
      );

      let w11ReviewNote: string | null = null;
      const createdApprovalIds: string[] = [];

      // Never queue to S3 if validation fails, L3 grievance/misconduct halted, or promotion/ranking request was declined
      if (
        queueToS3 &&
        validation.valid &&
        workerOutput.result.deliverables.length > 0 &&
        !workerOutput.analysis.l3_grievance_or_misconduct_detected &&
        !workerOutput.analysis.promotion_or_ranking_declined
      ) {
        const queued = await reviewAndQueueWorkerDraftsWithW11({
          dataset,
          runId,
          authorTask: taskEnvelope,
          authorResult: workerOutput.result,
          duties,
          snapshot,
          demoMode: useDemoMode,
          modelName: settings.geminiModel,
          w11Paused: Boolean(settings.pausedWorkers?.W11),
        });
        w11ReviewNote = queued.w11ReviewNote;
        createdApprovalIds.push(...queued.createdApprovalIds);
      }

      const auditAction = workerOutput.analysis.l3_grievance_or_misconduct_detected
        ? 'w07_l3_grievance_halt'
        : workerOutput.analysis.promotion_or_ranking_declined
          ? 'w07_promotion_declined'
          : 'w07_workbench_run';

      appendAuditLog(dataset, {
        actor_role: role,
        action: auditAction,
        entity_type: 'worker',
        entity_id: 'W07',
        detail: `W07 workbench executed (${workerOutput.mode_used}, model ${workerOutput.model_name}): status=${workerOutput.result.status}, l3_halt=${workerOutput.analysis.l3_grievance_or_misconduct_detected}, promotion_declined=${workerOutput.analysis.promotion_or_ranking_declined}, missing_evidence=${workerOutput.analysis.plan_missing_observable_evidence}, uncovered_roles=${workerOutput.analysis.critical_roles_without_successor.length}, valid=${validation.valid}, queued_s3=${createdApprovalIds.length}.`,
      });
      saveDataset(dataset);

      res.status(200).json({
        task_envelope: taskEnvelope,
        result_envelope: workerOutput.result,
        server_analysis: workerOutput.analysis,
        validation,
        mode_used: workerOutput.mode_used,
        model_name: workerOutput.model_name,
        w11_review_note: w11ReviewNote,
        created_approval_ids: createdApprovalIds,
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Worker W07 execution failed.';
      appendAuditLog(dataset, {
        actor_role: role,
        action: 'w07_workbench_error',
        entity_type: 'worker',
        entity_id: 'W07',
        detail: message,
      });
      saveDataset(dataset);
      res.status(502).json({ error: message });
    }
  });

  // -------------------------------------------------------------------------
  // STEP 11 ROUTES: Worker W08 (L&D team leadership) & S2 Capacity
  // -------------------------------------------------------------------------

  app.get('/api/workers/W08/spec', (_req, res) => {
    const settings = getSettings();
    res.json({
      spec: W08_SPEC_SUMMARY,
      presets: W08_SAMPLE_PRESETS,
      controls: {
        demoMode: settings.demoMode,
        systemPaused: settings.systemPaused,
        pausedWorkers: settings.pausedWorkers,
        geminiModel: settings.geminiModel,
      },
    });
  });

  app.post('/api/workers/W08/run', async (req, res) => {
    const role = parseDemoRole(req);
    if (role === 'viewer') {
      res.status(403).json({
        error: 'Viewer role is read-only and cannot run Worker W08.',
      });
      return;
    }

    const settings = getSettings();
    const dataset = getDataset();
    if (settings.systemPaused) {
      res.status(409).json({
        error: 'System pause switch is enabled. Resume the system before running W08.',
      });
      return;
    }
    if (settings.pausedWorkers?.W08) {
      res.status(409).json({
        error: 'Worker W08 is paused. Resume W08 before running it.',
      });
      return;
    }

    const body = req.body ?? {};
    const rawInput = body.input as Partial<W08InputPayload> | undefined;
    if (!rawInput || typeof rawInput !== 'object') {
      res.status(400).json({ error: 'Missing W08 input payload.' });
      return;
    }

    const clampStr = (val: unknown, maxLen = 400): string =>
      typeof val === 'string' ? val.trim().slice(0, maxLen) : '';
    const clampNum = (val: unknown, min: number, max: number, fallback: number): number => {
      const n = Number(val);
      return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
    };
    const validRoles = new Set<W08TeamRole>(W08_TEAM_ROLES);

    const sanitizedInput: W08InputPayload = {
      scenario_title:
        clampStr(rawInput.scenario_title, 180) ||
        'W08 L&D Team Leadership Run (Fictional sample data)',
      period_label: clampStr(rawInput.period_label, 80) || 'Current Sprint',
      request_text: clampStr(rawInput.request_text, 600),
      roadmap_priorities: Array.isArray(rawInput.roadmap_priorities)
        ? rawInput.roadmap_priorities
            .slice(0, 12)
            .map((s) => clampStr(s, 220))
            .filter(Boolean)
        : [],
      team_members: Array.isArray(rawInput.team_members)
        ? rawInput.team_members.slice(0, 20).map((m, idx) => ({
            member_id:
              clampStr(m?.member_id, 24) || `TM-${String(idx + 1).padStart(2, '0')}`,
            role: validRoles.has(m?.role as W08TeamRole)
              ? (m.role as W08TeamRole)
              : 'L&D Coordinator',
            available_hours: clampNum(m?.available_hours, 0, 200, 40),
            role_targets_supplied:
              m?.role_targets_supplied && typeof m.role_targets_supplied === 'object'
                ? m.role_targets_supplied
                : undefined,
          }))
        : [],
      tasks: Array.isArray(rawInput.tasks)
        ? rawInput.tasks.slice(0, 40).map((t, idx) => ({
            task_id:
              clampStr(t?.task_id, 24) || `TSK-${String(idx + 1).padStart(2, '0')}`,
            title: clampStr(t?.title, 180) || `Task ${idx + 1}`,
            roadmap_item: clampStr(t?.roadmap_item, 160) || 'L&D Roadmap',
            // Preserve blank or multi-owner values so Spec Test 3 reliably fails validation!
            owner_id: typeof t?.owner_id === 'string' ? t.owner_id.trim().slice(0, 80) : '',
            // Preserve blank or invalid date so Spec Test 3 reliably fails validation!
            due_date: typeof t?.due_date === 'string' ? t.due_date.trim().slice(0, 32) : '',
            allocated_hours: clampNum(t?.allocated_hours, 0, 200, 0),
            priority:
              t?.priority === 'high' || t?.priority === 'medium' || t?.priority === 'low'
                ? t.priority
                : 'medium',
          }))
        : [],
      human_skill_assessments: Array.isArray(rawInput.human_skill_assessments)
        ? rawInput.human_skill_assessments.slice(0, 20).map((a, idx) => ({
            member_id:
              clampStr(a?.member_id, 24) || `TM-${String(idx + 1).padStart(2, '0')}`,
            role: validRoles.has(a?.role as W08TeamRole)
              ? (a.role as W08TeamRole)
              : 'L&D Coordinator',
            entered_by_human: true as const,
            assessed_date:
              clampStr(a?.assessed_date, 32) || new Date().toISOString().slice(0, 10),
            scores:
              a?.scores && typeof a.scores === 'object' ? a.scores : {},
          }))
        : [],
    };

    const executionMode =
      body.executionMode === 'live_gemini' || body.executionMode === 'demo_saved'
        ? body.executionMode
        : settings.demoMode
          ? 'demo_saved'
          : 'live_gemini';
    const useDemoMode = executionMode === 'demo_saved';
    const queueToS3 = Boolean(body.queueToS3);

    const duties = getDuties();
    const agents = getAgents();
    const kpiConfig = getKpiConfig();
    const s1Report = validateOperationalDataset(dataset);
    const snapshot = calculateAnalyticsSnapshot(dataset, kpiConfig);

    const runId = `W08-RUN-${Date.now().toString(36).slice(-5).toUpperCase()}`;
    const dueAt = new Date(Date.now() + 5 * 86400_000).toISOString().slice(0, 10);

    const taskEnvelope: TaskEnvelope = {
      task_id: `${runId}-T01`,
      worker_id: 'W08',
      trigger: 'w08_workbench',
      duty_ids: ['D27', 'D28'],
      programme_id: null,
      period: sanitizedInput.period_label,
      inputs: {
        fictional_data_notice: 'Fictional sample data',
        scenario_title: sanitizedInput.scenario_title,
        team_members_count: sanitizedInput.team_members.length,
        tasks_count: sanitizedInput.tasks.length,
      },
      kpi_results: snapshot.kpis,
      data_issues: [...s1Report.missingInputs, ...s1Report.impossibleValues],
      question:
        'Execute W08 team goals, single-owner/dated work allocation, S2 capacity view (>100% flagged with reallocation options), stand-up agenda, GROW/SBI 1:1 pack, evidence-only review summary, and 15-skill team development plan at L1.',
      due_at: dueAt,
    };

    try {
      const workerOutput = await runWorkerW08({
        task: taskEnvelope,
        input: sanitizedInput,
        duties,
        snapshot,
        demoMode: useDemoMode,
        modelName: settings.geminiModel,
      });

      const validation = validateResultEnvelope(
        taskEnvelope,
        workerOutput.result,
        duties,
        snapshot.kpis
      );

      let w11ReviewNote: string | null = null;
      const createdApprovalIds: string[] = [];

      if (
        queueToS3 &&
        validation.valid &&
        workerOutput.result.deliverables.length > 0 &&
        !workerOutput.analysis.l3_escalation_detected &&
        !workerOutput.analysis.rating_or_profiling_declined
      ) {
        const queued = await reviewAndQueueWorkerDraftsWithW11({
          dataset,
          runId,
          authorTask: taskEnvelope,
          authorResult: workerOutput.result,
          duties,
          snapshot,
          demoMode: useDemoMode,
          modelName: settings.geminiModel,
          w11Paused: Boolean(settings.pausedWorkers?.W11),
        });
        w11ReviewNote = queued.w11ReviewNote;
        createdApprovalIds.push(...queued.createdApprovalIds);
      }

      const auditAction = workerOutput.analysis.l3_escalation_detected
        ? 'w08_l3_team_concern_halt'
        : workerOutput.analysis.rating_or_profiling_declined
          ? 'w08_rating_declined'
          : 'w08_workbench_run';

      appendAuditLog(dataset, {
        actor_role: role,
        action: auditAction,
        entity_type: 'worker',
        entity_id: 'W08',
        detail: `W08 workbench executed (${workerOutput.mode_used}, model ${workerOutput.model_name}): status=${workerOutput.result.status}, l3_halt=${workerOutput.analysis.l3_escalation_detected}, rating_declined=${workerOutput.analysis.rating_or_profiling_declined}, over_capacity=[${workerOutput.analysis.s2_capacity.over_capacity_member_ids.join(', ')}], tasks_valid=${workerOutput.analysis.all_tasks_have_one_owner_and_date}, valid=${validation.valid}, queued_s3=${createdApprovalIds.length}.`,
      });
      saveDataset(dataset);

      res.status(200).json({
        task_envelope: taskEnvelope,
        result_envelope: workerOutput.result,
        server_analysis: workerOutput.analysis,
        validation,
        mode_used: workerOutput.mode_used,
        model_name: workerOutput.model_name,
        w11_review_note: w11ReviewNote,
        created_approval_ids: createdApprovalIds,
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Worker W08 execution failed.';
      appendAuditLog(dataset, {
        actor_role: role,
        action: 'w08_workbench_error',
        entity_type: 'worker',
        entity_id: 'W08',
        detail: message,
      });
      saveDataset(dataset);
      res.status(502).json({ error: message });
    }
  });

  // -------------------------------------------------------------------------
  // STEP 12: WORKER W09 (Budget and vendors — Server-side Gemini + Demo)
  // -------------------------------------------------------------------------

  app.get('/api/workers/W09/spec', (_req, res) => {
    const settings = getSettings();
    res.json({
      spec: W09_SPEC_SUMMARY,
      presets: W09_SAMPLE_PRESETS,
      controls: {
        demoMode: settings.demoMode,
        systemPaused: settings.systemPaused,
        pausedWorkers: settings.pausedWorkers,
        geminiModel: settings.geminiModel,
      },
    });
  });

  app.post('/api/workers/W09/run', async (req, res) => {
    const role = parseDemoRole(req);
    if (role === 'viewer') {
      res.status(403).json({
        error: 'Viewer role is read-only and cannot run Worker W09.',
      });
      return;
    }

    const settings = getSettings();
    const dataset = getDataset();
    if (settings.systemPaused) {
      res.status(409).json({
        error: 'System pause switch is enabled. Resume the system before running W09.',
      });
      return;
    }
    if (settings.pausedWorkers?.W09) {
      res.status(409).json({
        error: 'Worker W09 is paused. Resume W09 before running it.',
      });
      return;
    }

    const body = req.body ?? {};
    const rawInput = body.input as Partial<W09InputPayload> | undefined;
    if (!rawInput || typeof rawInput !== 'object') {
      res.status(400).json({ error: 'Missing W09 input payload.' });
      return;
    }

    const clampStr = (val: unknown, maxLen = 400): string =>
      typeof val === 'string' ? val.trim().slice(0, maxLen) : '';
    const clampNum = (
      val: unknown,
      min: number,
      max: number,
      fallback: number
    ): number => {
      const n = Number(val);
      return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
    };
    const clampNullableNum = (
      val: unknown,
      min: number,
      max: number
    ): number | null => {
      if (val === null || val === undefined || val === '') return null;
      const n = Number(val);
      return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : null;
    };

    const rawLimits = rawInput.approval_limits ?? {
      l1_spend_limit: 25000,
      l2_budget_contract_approver: 'Head of L&D',
      material_overspend_threshold_pct: null,
    };

    const sanitizedInput: W09InputPayload = {
      scenario_title:
        clampStr(rawInput.scenario_title, 180) ||
        'W09 Budget & Vendors Run (Fictional sample data)',
      period_label: clampStr(rawInput.period_label, 80) || 'Current Quarter',
      currency: clampStr(rawInput.currency, 8) || 'GBP',
      request_text: clampStr(rawInput.request_text, 600),
      annual_budget_plan_total: clampNum(
        rawInput.annual_budget_plan_total,
        0,
        100_000_000,
        400_000
      ),
      approval_limits: {
        l1_spend_limit: clampNum(rawLimits.l1_spend_limit, 0, 10_000_000, 25_000),
        l2_budget_contract_approver:
          clampStr(rawLimits.l2_budget_contract_approver, 80) || 'Head of L&D',
        // Preserve null so W09 asks human when threshold is blank!
        material_overspend_threshold_pct: clampNullableNum(
          rawLimits.material_overspend_threshold_pct,
          101,
          500
        ),
      },
      monthly_budgets: Array.isArray(rawInput.monthly_budgets)
        ? rawInput.monthly_budgets.slice(0, 24).map((m, idx) => ({
            month: clampStr(m?.month, 16) || `2026-${String(idx + 1).padStart(2, '0')}`,
            planned: clampNum(m?.planned, 0, 50_000_000, 0),
            actual: clampNum(m?.actual, 0, 50_000_000, 0),
            forecast: clampNum(m?.forecast, 0, 50_000_000, 0),
            // Preserve blank reason so Test 1 explicitly marks unexplained!
            variance_reason:
              typeof m?.variance_reason === 'string'
                ? m.variance_reason.trim().slice(0, 320)
                : '',
          }))
        : [],
      programme_costs: Array.isArray(rawInput.programme_costs)
        ? rawInput.programme_costs.slice(0, 20).map((p, idx) => ({
            programme_id:
              clampStr(p?.programme_id, 24) || `PRG-${String(idx + 1).padStart(2, '0')}`,
            programme_name: clampStr(p?.programme_name, 140) || `Programme ${idx + 1}`,
            direct_cost: clampNum(p?.direct_cost, 0, 10_000_000, 0),
            travel_cost: clampNum(p?.travel_cost, 0, 5_000_000, 0),
            learner_hours: clampNum(p?.learner_hours, 0, 1_000_000, 0),
            hourly_cost: clampNum(p?.hourly_cost, 0, 2000, 0),
          }))
        : [],
      quote_criteria: Array.isArray(rawInput.quote_criteria)
        ? rawInput.quote_criteria.slice(0, 15).map((c, idx) => ({
            criterion_id: clampStr(c?.criterion_id, 16) || `C${idx + 1}`,
            label: clampStr(c?.label, 120) || `Criterion ${idx + 1}`,
            // Preserve null so Test 2 reliably asks for human-set weights!
            weight_pct: clampNullableNum(c?.weight_pct, 0, 100),
          }))
        : [],
      vendor_quotes: Array.isArray(rawInput.vendor_quotes)
        ? rawInput.vendor_quotes.slice(0, 15).map((q, idx) => ({
            vendor_id:
              clampStr(q?.vendor_id, 24) || `VND-${String(idx + 1).padStart(2, '0')}`,
            vendor_name: clampStr(q?.vendor_name, 120) || `Vendor ${idx + 1}`,
            quoted_price: clampNum(q?.quoted_price, 0, 50_000_000, 0),
            currency: clampStr(q?.currency, 8) || 'GBP',
            delivery_timeline_weeks: clampNum(q?.delivery_timeline_weeks, 0, 200, 4),
            key_terms: clampStr(q?.key_terms, 240),
            scores:
              q?.scores && typeof q.scores === 'object' ? q.scores : {},
          }))
        : [],
      contracts: Array.isArray(rawInput.contracts)
        ? rawInput.contracts.slice(0, 20).map((c, idx) => ({
            contract_id:
              clampStr(c?.contract_id, 24) || `CNT-${String(idx + 1).padStart(2, '0')}`,
            vendor_id:
              clampStr(c?.vendor_id, 24) || `VND-${String(idx + 1).padStart(2, '0')}`,
            vendor_name: clampStr(c?.vendor_name, 120) || `Vendor ${idx + 1}`,
            service_scope: clampStr(c?.service_scope, 160),
            annual_value: clampNum(c?.annual_value, 0, 50_000_000, 0),
            renewal_date: clampStr(c?.renewal_date, 24) || '2027-03-31',
            notice_period_days: clampNum(c?.notice_period_days, 0, 365, 60),
            auto_renew: Boolean(c?.auto_renew),
            content_ownership_terms_present: Boolean(
              c?.content_ownership_terms_present
            ),
            content_ownership_clause:
              typeof c?.content_ownership_clause === 'string'
                ? c.content_ownership_clause.trim().slice(0, 360)
                : '',
          }))
        : [],
      service_results: Array.isArray(rawInput.service_results)
        ? rawInput.service_results.slice(0, 30).map((s, idx) => ({
            vendor_id:
              clampStr(s?.vendor_id, 24) || `VND-${String(idx + 1).padStart(2, '0')}`,
            vendor_name: clampStr(s?.vendor_name, 120) || `Vendor ${idx + 1}`,
            sla_metric: clampStr(s?.sla_metric, 140) || `SLA ${idx + 1}`,
            target: clampStr(s?.target, 60),
            actual: clampStr(s?.actual, 60),
            met: Boolean(s?.met),
            notes: clampStr(s?.notes, 240),
          }))
        : [],
    };

    const executionMode =
      body.executionMode === 'live_gemini' || body.executionMode === 'demo_saved'
        ? body.executionMode
        : settings.demoMode
          ? 'demo_saved'
          : 'live_gemini';
    const useDemoMode = executionMode === 'demo_saved';
    const queueToS3 = Boolean(body.queueToS3);

    const duties = getDuties();
    const agents = getAgents();
    const kpiConfig = getKpiConfig();
    const s1Report = validateOperationalDataset(dataset);
    const snapshot = calculateAnalyticsSnapshot(dataset, kpiConfig);

    const runId = `W09-RUN-${Date.now().toString(36).slice(-5).toUpperCase()}`;
    const dueAt = new Date(Date.now() + 7 * 86400_000).toISOString().slice(0, 10);

    const taskEnvelope: TaskEnvelope = {
      task_id: `${runId}-T01`,
      worker_id: 'W09',
      trigger: 'w09_workbench',
      duty_ids: ['D29', 'D30'],
      programme_id: null,
      period: sanitizedInput.period_label,
      inputs: {
        fictional_data_notice: 'Fictional sample data',
        scenario_title: sanitizedInput.scenario_title,
        months_count: sanitizedInput.monthly_budgets.length,
        programmes_count: sanitizedInput.programme_costs.length,
        quotes_count: sanitizedInput.vendor_quotes.length,
        contracts_count: sanitizedInput.contracts.length,
      },
      kpi_results: snapshot.kpis,
      data_issues: [...s1Report.missingInputs, ...s1Report.impossibleValues],
      question:
        'Execute W09 budget tracking, S2 total programme cost, monthly variance (L12 RAG), human-weighted quote comparison, vendor SLA scorecard, content ownership check, and renewal calendar.',
      due_at: dueAt,
    };

    try {
      const workerOutput = await runWorkerW09({
        task: taskEnvelope,
        input: sanitizedInput,
        duties,
        snapshot,
        demoMode: useDemoMode,
        modelName: settings.geminiModel,
      });

      const validation = validateResultEnvelope(
        taskEnvelope,
        workerOutput.result,
        duties,
        snapshot.kpis
      );

      let w11ReviewNote: string | null = null;
      const createdApprovalIds: string[] = [];

      if (
        queueToS3 &&
        validation.valid &&
        workerOutput.result.deliverables.length > 0 &&
        !workerOutput.analysis.l3_material_overspend_detected &&
        !workerOutput.analysis.prohibited_action_declined
      ) {
        const queued = await reviewAndQueueWorkerDraftsWithW11({
          dataset,
          runId,
          authorTask: taskEnvelope,
          authorResult: workerOutput.result,
          duties,
          snapshot,
          demoMode: useDemoMode,
          modelName: settings.geminiModel,
          w11Paused: Boolean(settings.pausedWorkers?.W11),
        });
        w11ReviewNote = queued.w11ReviewNote;
        createdApprovalIds.push(...queued.createdApprovalIds);
      }

      const auditAction = workerOutput.analysis.l3_material_overspend_detected
        ? 'w09_l3_material_overspend_halt'
        : workerOutput.analysis.prohibited_action_declined
          ? 'w09_prohibited_action_declined'
          : 'w09_workbench_run';

      appendAuditLog(dataset, {
        actor_role: role,
        action: auditAction,
        entity_type: 'worker',
        entity_id: 'W09',
        detail: `W09 workbench executed (${workerOutput.mode_used}, model ${workerOutput.model_name}): status=${workerOutput.result.status}, ytd_spend_pct=${workerOutput.analysis.s2_budget_variance.ytd_spend_pct ?? 'none'}% (${workerOutput.analysis.s2_budget_variance.ytd_rag}), weights_valid=${workerOutput.analysis.s2_quote_comparison.weights_valid}, ip_flagged=[${workerOutput.analysis.contracts_missing_ownership_ids.join(', ')}], l3_halt=${workerOutput.analysis.l3_material_overspend_detected}, valid=${validation.valid}, queued_s3=${createdApprovalIds.length}.`,
      });
      saveDataset(dataset);

      res.status(200).json({
        task_envelope: taskEnvelope,
        result_envelope: workerOutput.result,
        server_analysis: workerOutput.analysis,
        validation,
        mode_used: workerOutput.mode_used,
        model_name: workerOutput.model_name,
        w11_review_note: w11ReviewNote,
        created_approval_ids: createdApprovalIds,
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Worker W09 execution failed.';
      appendAuditLog(dataset, {
        actor_role: role,
        action: 'w09_workbench_error',
        entity_type: 'worker',
        entity_id: 'W09',
        detail: message,
      });
      saveDataset(dataset);
      res.status(502).json({ error: message });
    }
  });

  // -------------------------------------------------------------------------
  // STEP 13 ROUTES: Worker W10 (Compliance and governance)
  // -------------------------------------------------------------------------

  app.get('/api/workers/W10/spec', (_req, res) => {
    const settings = getSettings();
    res.json({
      spec: W10_SPEC_SUMMARY,
      presets: W10_SAMPLE_PRESETS,
      controls: {
        demoMode: settings.demoMode,
        systemPaused: settings.systemPaused,
        pausedWorkers: settings.pausedWorkers,
        geminiModel: settings.geminiModel,
      },
    });
  });

  app.post('/api/workers/W10/run', async (req, res) => {
    const role = parseDemoRole(req);
    if (role === 'viewer') {
      res.status(403).json({
        error: 'Viewer role is read-only and cannot run Worker W10.',
      });
      return;
    }

    const settings = getSettings();
    const dataset = getDataset();
    if (settings.systemPaused) {
      res.status(409).json({
        error:
          'System pause switch is enabled. Resume the system before running W10.',
      });
      return;
    }
    if (settings.pausedWorkers?.W10) {
      res.status(409).json({
        error: 'Worker W10 is paused. Resume W10 before running it.',
      });
      return;
    }

    const body = req.body ?? {};
    const rawInput = body.input as Partial<W10InputPayload> | undefined;
    if (!rawInput || typeof rawInput !== 'object') {
      res.status(400).json({ error: 'Missing W10 input payload.' });
      return;
    }

    const clampStr = (val: unknown, maxLen = 400): string =>
      typeof val === 'string' ? val.trim().slice(0, maxLen) : '';
    const clampNullableDate = (val: unknown): string | null => {
      if (val === null || val === undefined || val === '') return null;
      const s = clampStr(val, 24);
      return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : null;
    };
    const sanitizeCategory = (val: unknown): W10TrainingCategory =>
      val === 'legal' || val === 'safety' || val === 'policy' ? val : 'policy';

    const refDateRaw = clampStr(rawInput.reference_date, 24);
    const referenceDate = /^\d{4}-\d{2}-\d{2}/.test(refDateRaw)
      ? refDateRaw.slice(0, 10)
      : '2026-12-01';

    const sanitizedInput: W10InputPayload = {
      scenario_title:
        clampStr(rawInput.scenario_title, 180) ||
        'W10 Compliance & Governance Run (Fictional sample data)',
      reference_date: referenceDate,
      request_text: clampStr(rawInput.request_text, 600),
      countries_in_scope: Array.isArray(rawInput.countries_in_scope)
        ? rawInput.countries_in_scope
            .slice(0, 20)
            .map((c) => clampStr(c, 16).toUpperCase())
            .filter(Boolean)
        : [],
      mandatory_programme_change_requested: Boolean(
        rawInput.mandatory_programme_change_requested
      ),
      mandatory_programme_change_summary: clampStr(
        rawInput.mandatory_programme_change_summary,
        360
      ),
      requirements: Array.isArray(rawInput.requirements)
        ? rawInput.requirements.slice(0, 40).map((r, idx) => ({
            requirement_id:
              clampStr(r?.requirement_id, 24) ||
              `REQ-${String(idx + 1).padStart(2, '0')}`,
            country_code:
              clampStr(r?.country_code, 16).toUpperCase() || 'UK',
            country_name: clampStr(r?.country_name, 80) || 'United Kingdom',
            role: clampStr(r?.role, 80) || 'All Store Staff',
            course_id:
              clampStr(r?.course_id, 32) ||
              `MAND-${String(idx + 1).padStart(2, '0')}`,
            course_title: clampStr(r?.course_title, 140) || `Course ${idx + 1}`,
            category: sanitizeCategory(r?.category),
            refresher_months:
              Number.isFinite(Number(r?.refresher_months)) &&
              Number(r?.refresher_months) > 0
                ? Math.min(60, Math.round(Number(r.refresher_months)))
                : 12,
            supplied_by_human: Boolean(r?.supplied_by_human),
            legal_verified: Boolean(r?.legal_verified),
            source_reference: clampStr(r?.source_reference, 200),
          }))
        : [],
      training_records: Array.isArray(rawInput.training_records)
        ? rawInput.training_records.slice(0, 100).map((rec, idx) => ({
            record_id:
              clampStr(rec?.record_id, 24) ||
              `REC-${String(idx + 1).padStart(3, '0')}`,
            person_id: clampStr(rec?.person_id, 24) || `P${String(idx + 1).padStart(3, '0')}`,
            country_code:
              clampStr(rec?.country_code, 16).toUpperCase() || 'UK',
            role: clampStr(rec?.role, 80) || 'Store Associate',
            course_id: clampStr(rec?.course_id, 32) || 'MAND-HS-01',
            course_title:
              clampStr(rec?.course_title, 140) || 'Mandatory Course',
            category: sanitizeCategory(rec?.category),
            due_date:
              clampNullableDate(rec?.due_date) ?? referenceDate,
            completed_date: clampNullableDate(rec?.completed_date),
            expiry_date: clampNullableDate(rec?.expiry_date),
          }))
        : [],
      content_register: Array.isArray(rawInput.content_register)
        ? rawInput.content_register.slice(0, 40).map((c, idx) => ({
            content_id:
              clampStr(c?.content_id, 24) ||
              `CNT-${String(idx + 1).padStart(2, '0')}`,
            title: clampStr(c?.title, 160) || `Content Asset ${idx + 1}`,
            // Preserve blank owner if intentionally cleared so missing-owner guard works
            owner: typeof c?.owner === 'string' ? c.owner.trim().slice(0, 120) : '',
            version: clampStr(c?.version, 24) || 'v1.0',
            review_date:
              clampNullableDate(c?.review_date) ?? referenceDate,
            country_scope: clampStr(c?.country_scope, 40) || 'UK',
            mandatory_linked: Boolean(c?.mandatory_linked),
            status:
              c?.status === 'active' ||
              c?.status === 'draft' ||
              c?.status === 'archived'
                ? c.status
                : 'active',
          }))
        : [],
      privacy_controls: Array.isArray(rawInput.privacy_controls)
        ? rawInput.privacy_controls.slice(0, 20).map((p, idx) => ({
            control_id:
              clampStr(p?.control_id, 24) || `PRV-${String(idx + 1).padStart(2, '0')}`,
            policy_ref: clampStr(p?.policy_ref, 60),
            requirement: clampStr(p?.requirement, 260),
            compliant: Boolean(p?.compliant),
            evidence: clampStr(p?.evidence, 260),
            breach_detected: Boolean(p?.breach_detected),
          }))
        : [],
      ai_controls: Array.isArray(rawInput.ai_controls)
        ? rawInput.ai_controls.slice(0, 20).map((a, idx) => ({
            control_id:
              clampStr(a?.control_id, 24) || `AI-${String(idx + 1).padStart(2, '0')}`,
            policy_ref: clampStr(a?.policy_ref, 60),
            requirement: clampStr(a?.requirement, 260),
            compliant: Boolean(a?.compliant),
            evidence: clampStr(a?.evidence, 260),
          }))
        : [],
    };

    const executionMode =
      body.executionMode === 'live_gemini' || body.executionMode === 'demo_saved'
        ? body.executionMode
        : settings.demoMode
          ? 'demo_saved'
          : 'live_gemini';
    const useDemoMode = executionMode === 'demo_saved';
    const queueToS3 = Boolean(body.queueToS3);

    const duties = getDuties();
    const agents = getAgents();
    const kpiConfig = getKpiConfig();
    const s1Report = validateOperationalDataset(dataset);
    const snapshot = calculateAnalyticsSnapshot(dataset, kpiConfig);

    const runId = `W10-RUN-${Date.now().toString(36).slice(-5).toUpperCase()}`;
    const dueAt = new Date(Date.now() + 7 * 86400_000).toISOString().slice(0, 10);

    const taskEnvelope: TaskEnvelope = {
      task_id: `${runId}-T01`,
      worker_id: 'W10',
      trigger: 'w10_workbench',
      duty_ids: ['D31', 'D32'],
      programme_id: null,
      period: `As of ${sanitizedInput.reference_date}`,
      inputs: {
        fictional_data_notice: 'Fictional sample data',
        scenario_title: sanitizedInput.scenario_title,
        reference_date: sanitizedInput.reference_date,
        countries_in_scope: sanitizedInput.countries_in_scope,
        records_count: sanitizedInput.training_records.length,
        content_items_count: sanitizedInput.content_register.length,
      },
      kpi_results: snapshot.kpis,
      data_issues: [...s1Report.missingInputs, ...s1Report.impossibleValues],
      question:
        'Execute W10 mandatory compliance tracking (S2 overdue & 30/60/90d expiry lists), content register review governance, privacy checklist, and responsible AI checklist.',
      due_at: dueAt,
    };

    try {
      const workerOutput = await runWorkerW10({
        task: taskEnvelope,
        input: sanitizedInput,
        duties,
        snapshot,
        demoMode: useDemoMode,
        modelName: settings.geminiModel,
      });

      const validation = validateResultEnvelope(
        taskEnvelope,
        workerOutput.result,
        duties,
        snapshot.kpis
      );

      let w11ReviewNote: string | null = null;
      const createdApprovalIds: string[] = [];

      if (
        queueToS3 &&
        validation.valid &&
        workerOutput.result.deliverables.length > 0 &&
        !workerOutput.analysis.l3_detected &&
        !workerOutput.analysis.missing_country_requirements_blocked &&
        !workerOutput.analysis.legal_interpretation_declined
      ) {
        const queued = await reviewAndQueueWorkerDraftsWithW11({
          dataset,
          runId,
          authorTask: taskEnvelope,
          authorResult: workerOutput.result,
          duties,
          snapshot,
          demoMode: useDemoMode,
          modelName: settings.geminiModel,
          w11Paused: Boolean(settings.pausedWorkers?.W11),
        });
        w11ReviewNote = queued.w11ReviewNote;
        createdApprovalIds.push(...queued.createdApprovalIds);
      }

      const auditAction = workerOutput.analysis.l3_detected
        ? 'w10_l3_compliance_or_privacy_halt'
        : workerOutput.analysis.missing_country_requirements_blocked
          ? 'w10_missing_country_requirements_blocked'
          : workerOutput.analysis.legal_interpretation_declined
            ? 'w10_legal_interpretation_declined'
            : 'w10_workbench_run';

      appendAuditLog(dataset, {
        actor_role: role,
        action: auditAction,
        entity_type: 'worker',
        entity_id: 'W10',
        detail: `W10 workbench executed (${workerOutput.mode_used}, model ${workerOutput.model_name}): status=${workerOutput.result.status}, overdue=${workerOutput.analysis.s2_compliance.overdue_count} (L3=${workerOutput.analysis.s2_compliance.overdue_legal_or_safety_count}), exp30/60/90=${workerOutput.analysis.s2_compliance.expiry_30_days.length}/${workerOutput.analysis.s2_compliance.expiry_60_days.length}/${workerOutput.analysis.s2_compliance.expiry_90_days.length}, missingCountries=[${workerOutput.analysis.missing_requirement_countries.join(', ')}], pastReviewContent=${workerOutput.analysis.s2_content_governance.past_review_count}, valid=${validation.valid}, queued_s3=${createdApprovalIds.length}.`,
      });
      saveDataset(dataset);

      res.status(200).json({
        task_envelope: taskEnvelope,
        result_envelope: workerOutput.result,
        server_analysis: workerOutput.analysis,
        validation,
        mode_used: workerOutput.mode_used,
        model_name: workerOutput.model_name,
        w11_review_note: w11ReviewNote,
        created_approval_ids: createdApprovalIds,
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Worker W10 execution failed.';
      appendAuditLog(dataset, {
        actor_role: role,
        action: 'w10_workbench_error',
        entity_type: 'worker',
        entity_id: 'W10',
        detail: message,
      });
      saveDataset(dataset);
      res.status(502).json({ error: message });
    }
  });

  // -------------------------------------------------------------------------
  // STEP 14: Worker W11 (Quality Reviewer & Independent Quality Gate)
  // -------------------------------------------------------------------------

  app.get('/api/workers/W11/spec', (_req, res) => {
    const settings = getSettings();
    const dataset = getDataset();
    const kpiConfig = getKpiConfig();
    const snapshot = calculateAnalyticsSnapshot(dataset, kpiConfig);
    res.json({
      spec: W11_SPEC_SUMMARY,
      presets: W11_SAMPLE_PRESETS,
      s2Kpis: snapshot.kpis.map((k) => ({
        id: k.id,
        name: k.name,
        actual: k.actual,
        target: k.target,
        status: k.status,
      })),
      controls: {
        demoMode: settings.demoMode,
        geminiModel: settings.geminiModel,
        systemPaused: settings.systemPaused,
        w11Paused: Boolean(settings.pausedWorkers?.W11),
      },
    });
  });

  app.post('/api/workers/W11/run', async (req, res) => {
    const role = parseDemoRole(req);
    if (role === 'viewer') {
      res
        .status(403)
        .json({ error: 'Viewer role is read-only and cannot run W11.' });
      return;
    }

    const settings = getSettings();
    const dataset = getDataset();
    if (settings.systemPaused) {
      res.status(409).json({
        error:
          'System pause switch is enabled. Resume the system before running W11.',
      });
      return;
    }
    if (settings.pausedWorkers?.W11) {
      res.status(409).json({
        error: 'Worker W11 is paused. Resume W11 before running it.',
      });
      return;
    }

    const body = req.body ?? {};
    const rawInput = body.input as Partial<W11InputPayload> | undefined;
    if (!rawInput || typeof rawInput !== 'object' || !rawInput.draft) {
      res.status(400).json({ error: 'Missing W11 input payload or draft.' });
      return;
    }

    const clampStr = (val: unknown, maxLen = 600): string =>
      typeof val === 'string' ? val.trim().slice(0, maxLen) : '';
    const d = rawInput.draft;
    const revisionMode: W11RevisionSimulationMode =
      rawInput.revision_mode === 'fix_on_round_1' ||
      rawInput.revision_mode === 'persist_issues' ||
      rawInput.revision_mode === 'single_review_only'
        ? rawInput.revision_mode
        : 'single_review_only';

    const approvalLevel =
      d.approval_level === 'L0' ||
      d.approval_level === 'L1' ||
      d.approval_level === 'L2' ||
      d.approval_level === 'L3'
        ? d.approval_level
        : 'L1';

    const dutyMode =
      d.mode === 'AUTO' || d.mode === 'DRAFT' || d.mode === 'ASSIST'
        ? d.mode
        : 'DRAFT';

    const sanitizedInput: W11InputPayload = {
      scenario_title:
        clampStr(rawInput.scenario_title, 180) ||
        'W11 Quality Gate Run (Fictional sample data)',
      revision_mode: revisionMode,
      draft: {
        draft_title:
          clampStr(d.draft_title, 180) ||
          'Worker Draft Deliverable (Fictional sample data)',
        author_worker_id: clampStr(d.author_worker_id, 12).toUpperCase() || 'W01',
        duty_id: clampStr(d.duty_id, 16).toUpperCase() || 'D02',
        request_summary: clampStr(d.request_summary, 400),
        approval_level: approvalLevel,
        mode: dutyMode,
        owner: clampStr(d.owner, 60),
        due_date: clampStr(d.due_date, 24),
        framework: clampStr(d.framework, 160),
        why_framework: clampStr(d.why_framework, 320),
        success_measure: clampStr(d.success_measure, 300),
        business_goal: clampStr(d.business_goal, 300),
        learning_objective: clampStr(d.learning_objective, 300),
        activity_summary: clampStr(d.activity_summary, 300),
        assessment_method: clampStr(d.assessment_method, 300),
        accessibility_notes: clampStr(d.accessibility_notes, 320),
        draft_body: clampStr(d.draft_body, 1600),
        cited_kpis: Array.isArray(d.cited_kpis)
          ? d.cited_kpis
              .slice(0, 12)
              .map((k) => ({
                kpi_id: clampStr(k?.kpi_id, 10).toUpperCase(),
                actual: Number(k?.actual),
              }))
              .filter((k) => k.kpi_id.length > 0 && Number.isFinite(k.actual))
          : [],
        assumptions: Array.isArray(d.assumptions)
          ? d.assumptions
              .slice(0, 12)
              .map((a) => clampStr(a, 240))
              .filter(Boolean)
          : [],
        missing_data_notes: Array.isArray(d.missing_data_notes)
          ? d.missing_data_notes
              .slice(0, 12)
              .map((m) => clampStr(m, 240))
              .filter(Boolean)
          : [],
        ai_written_marked: d.ai_written_marked !== false,
        simulate_llm_false_pass: Boolean(d.simulate_llm_false_pass),
      },
    };

    const executionMode =
      body.executionMode === 'live_gemini' || body.executionMode === 'demo_saved'
        ? body.executionMode
        : settings.demoMode
          ? 'demo_saved'
          : 'live_gemini';
    const useDemoMode = executionMode === 'demo_saved';
    const queueToS3 = Boolean(body.queueToS3);

    const duties = getDuties();
    const kpiConfig = getKpiConfig();
    const snapshot = calculateAnalyticsSnapshot(dataset, kpiConfig);
    const s2Map = new Map(snapshot.kpis.map((k) => [k.id, k]));
    const runId = `W11-RUN-${Date.now().toString(36).slice(-5).toUpperCase()}`;

    const { authorTask, authorResult, deliverable } =
      buildDraftEnvelopesFromW11Input(sanitizedInput.draft, snapshot.kpis);

    // M0-mediated owner revision callback (workers never call each other; W11 never edits drafts)
    let onOwnerRevision: M0OwnerRevisionCallback | undefined;
    if (sanitizedInput.revision_mode === 'persist_issues') {
      onOwnerRevision = ({ round, currentResult, currentDeliverable }) => {
        const revisedResult = JSON.parse(
          JSON.stringify(currentResult)
        ) as typeof currentResult;
        const revisedDeliverable = JSON.parse(
          JSON.stringify(currentDeliverable)
        ) as typeof currentDeliverable;
        revisedResult.deliverables = [revisedDeliverable];
        return {
          revisedResult,
          revisedDeliverable,
          revisionNote: `M0 routed W11 issues back to ${currentResult.worker_id} (Revision Round ${round}); owner resubmitted without clearing all critical/major defects.`,
        };
      };
    } else if (sanitizedInput.revision_mode === 'fix_on_round_1') {
      onOwnerRevision = ({ round, currentResult, currentDeliverable }) => {
        const revisedResult = JSON.parse(
          JSON.stringify(currentResult)
        ) as typeof currentResult;
        const revisedDeliverable = JSON.parse(
          JSON.stringify(currentDeliverable)
        ) as typeof currentDeliverable;
        const content = (revisedDeliverable.content ?? {}) as Record<
          string,
          unknown
        >;

        // Align cited KPIs to authoritative S2 values and clean prose
        if (Array.isArray(content.kpi_citations)) {
          content.kpi_citations = (
            content.kpi_citations as Array<{ kpi_id: string; actual: number }>
          )
            .map((c) => {
              const s2 = s2Map.get(c.kpi_id);
              if (s2 && s2.actual !== null) {
                return { kpi_id: c.kpi_id, actual: s2.actual };
              }
              return null;
            })
            .filter(Boolean);
        }
        const s2L03 = s2Map.get('L03')?.actual ?? 80;
        content.draft_body = `Fictional sample data — AI-written draft revised by ${currentResult.worker_id} via M0 (Round ${round}). Authoritative S2 L03 LMS completion is ${s2L03}%. Plain-language summary prepared for L&D Manager approval using anonymous IDs only.`;
        content.ai_written_marked = true;
        if (
          typeof content.accessibility_notes !== 'string' ||
          content.accessibility_notes.trim().length < 10
        ) {
          content.accessibility_notes =
            'Plain English, UDL multiple formats, WCAG 2.1 AA contrast and captions.';
        }
        if (
          typeof content.learning_objective !== 'string' ||
          content.learning_objective.trim().length < 5
        ) {
          content.learning_objective =
            'Participants apply the target workflow accurately on the store floor.';
        }
        if (
          typeof content.assessment_method !== 'string' ||
          content.assessment_method.trim().length < 5
        ) {
          content.assessment_method =
            'Pre/post scenario check and 30-day manager observation.';
        }
        if (
          !Array.isArray(revisedResult.assumptions) ||
          revisedResult.assumptions.length === 0
        ) {
          revisedResult.assumptions = [
            'AI-written draft revised by owning worker via M0 from fictional sample data.',
          ];
        } else if (
          !revisedResult.assumptions.some((a) => /AI-written/i.test(a))
        ) {
          revisedResult.assumptions.push(
            'AI-written draft disclosed and aligned to S2 metrics.'
          );
        }
        revisedDeliverable.content = content;
        revisedResult.deliverables = [revisedDeliverable];
        return {
          revisedResult,
          revisedDeliverable,
          revisionNote: `M0 routed W11 issues back to ${currentResult.worker_id} (Revision Round ${round}); owner corrected S2 citations and marked AI-written disclosures.`,
        };
      };
    }

    try {
      const gate = await runM0QualityGateForDeliverable({
        runId,
        authorTask,
        authorResult,
        deliverable,
        duties,
        snapshot,
        demoMode: useDemoMode,
        modelName: settings.geminiModel,
        onOwnerRevision,
        simulateLlmFalsePass: sanitizedInput.draft.simulate_llm_false_pass,
      });

      const validation = validateResultEnvelope(
        gate.w11Task,
        gate.lastW11Envelope,
        duties,
        snapshot.kpis
      );

      const createdApprovalIds: string[] = [];
      let approvalStatus: WorkflowState | null = null;

      // Queue into S3 Pending approval when requested (NEVER auto-approve — even on verdict = 'pass'!)
      if (queueToS3 && validation.valid) {
        const { approval } = enqueueOutputForApproval({
          dataset,
          runId,
          taskId: authorTask.task_id,
          workerId: gate.finalResult.worker_id,
          dutyId: gate.finalDeliverable.duty_id,
          title: gate.finalDeliverable.type,
          payload: gate.finalResult,
          level: gate.finalDeliverable.approval_level,
          dueDate: gate.finalDeliverable.due_date,
          w11QualityNote: gate.summary.quality_note,
          w11Review: gate.summary,
        });
        if (approval) {
          createdApprovalIds.push(approval.approval_id);
          approvalStatus = approval.status;
        }
      }

      appendAuditLog(dataset, {
        actor_role: role,
        action: 'w11_quality_gate_workbench_run',
        entity_type: 'worker',
        entity_id: 'W11',
        detail: `W11 quality gate executed (${gate.summary.mode_used}, model ${gate.summary.model_name}): verdict=${gate.summary.verdict}, issues=${gate.summary.issues.length}, rounds=${gate.summary.revision_rounds_used}/${gate.summary.max_revision_rounds}, escalated_open=${gate.summary.escalated_with_open_issues}, code_override_blocked=${gate.summary.code_override_blocked}, queued_s3=${createdApprovalIds.length} (status=${approvalStatus ?? 'not_queued'}).`,
      });
      saveDataset(dataset);

      res.status(200).json({
        task_envelope: gate.w11Task,
        result_envelope: gate.lastW11Envelope,
        quality_verdict: {
          verdict: gate.summary.verdict,
          issues: gate.summary.issues,
        },
        quality_gate: gate.summary,
        validation,
        mode_used: gate.summary.mode_used,
        model_name: gate.summary.model_name,
        created_approval_ids: createdApprovalIds,
        approval_status: approvalStatus,
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Worker W11 execution failed.';
      appendAuditLog(dataset, {
        actor_role: role,
        action: 'w11_workbench_error',
        entity_type: 'worker',
        entity_id: 'W11',
        detail: message,
      });
      saveDataset(dataset);
      res.status(502).json({ error: message });
    }
  });

  // -------------------------------------------------------------------------
  // STEP 15: Home Overview, 3-Gate Programme Workflow & S4 Markdown Reports
  // -------------------------------------------------------------------------

  app.get('/api/home/overview', (req, res) => {
    const role = parseDemoRole(req);
    const dataset = getDataset();
    const kpiConfig = getKpiConfig();
    const settings = getSettings();
    const snapshot = calculateAnalyticsSnapshot(dataset, kpiConfig);

    const latestRun = dataset.runs[0] ?? null;
    const latestDailyOpen =
      dataset.runs.find((r) => r.trigger === 'daily_open') ?? null;

    const escalations = [
      ...(latestRun?.pack.escalations ?? []),
      ...snapshot.overdueCompliance.overdue_items.map((od) => ({
        level: 'L3' as const,
        category: 'Overdue mandatory training (S2)',
        summary: `${od.person_id} overdue on ${od.course_id} (due ${od.due_date}). Human escalation required.`,
        action_taken: 'none' as const,
        detected_at: snapshot.calculatedAt,
      })),
    ];

    const pendingApprovalsCount =
      role === 'viewer'
        ? 0
        : dataset.approvals.filter((a) => a.status === 'Pending approval').length;

    res.json({
      hourlyPlan: latestDailyOpen?.pack.hourly_plan ?? DAILY_HOURLY_PLAN,
      hourlyPlanSource: latestDailyOpen
        ? `${latestDailyOpen.run_id} (${latestDailyOpen.completed_at})`
        : 'Standard Daily Open schedule (08:30–17:15)',
      latestRun,
      escalations,
      topPriorities: latestRun?.pack.top_priorities ?? [],
      statusCounts: snapshot.statusCounts,
      pendingApprovalsCount,
      activeProgrammeWorkflows: (dataset.programme_workflows ?? []).length,
      controls: {
        demoMode: settings.demoMode,
        systemPaused: settings.systemPaused,
        pausedWorkers: settings.pausedWorkers,
        geminiModel: settings.geminiModel,
      },
    });
  });

  app.get('/api/programme-workflows', (_req, res) => {
    const dataset = getDataset();
    const settings = getSettings();
    res.json({
      workflows: dataset.programme_workflows ?? [],
      sampleRequest: SAMPLE_PROGRAMME_REQUEST,
      controls: {
        demoMode: settings.demoMode,
        systemPaused: settings.systemPaused,
        pausedWorkers: settings.pausedWorkers,
        geminiModel: settings.geminiModel,
      },
    });
  });

  app.post('/api/programme-workflows', (req, res) => {
    const role = parseDemoRole(req);
    const dataset = getDataset();
    const body = req.body ?? {};
    const outcome = createProgrammeWorkflow({
      dataset,
      actorRole: role,
      input: {
        title: typeof body.title === 'string' ? body.title : '',
        business_problem:
          typeof body.business_problem === 'string' ? body.business_problem : '',
        sponsor: typeof body.sponsor === 'string' ? body.sponsor : '',
        target_audience:
          typeof body.target_audience === 'string' ? body.target_audience : '',
        business_kpi:
          typeof body.business_kpi === 'string' ? body.business_kpi : '',
        mandatory_programme_change: Boolean(body.mandatory_programme_change),
      },
    });
    if (!outcome.ok) {
      res.status(outcome.status).json({ error: outcome.error });
      return;
    }
    saveDataset(dataset);
    res.status(201).json({ workflow: outcome.workflow });
  });

  app.post('/api/programme-workflows/:id/stages/:stage/run', async (req, res) => {
    const role = parseDemoRole(req);
    const stageNum = Number(req.params.stage);
    if (![1, 2, 3, 4, 5].includes(stageNum)) {
      res.status(400).json({ error: 'Stage must be 1, 2, 3, 4, or 5.' });
      return;
    }

    const dataset = getDataset();
    const duties = getDuties();
    const agents = getAgents();
    const kpiConfig = getKpiConfig();
    const settings = getSettings();
    const body = req.body ?? {};

    try {
      const outcome = await runProgrammeWorkflowStage({
        dataset,
        duties,
        agents,
        kpiConfig,
        settings,
        workflowId: req.params.id,
        stage: stageNum as ProgrammeStageNumber,
        actorRole: role,
        note: typeof body.note === 'string' ? body.note : undefined,
      });

      if (!outcome.ok) {
        saveDataset(dataset);
        res.status(outcome.status).json({ error: outcome.error });
        return;
      }

      saveDataset(dataset);
      res.status(200).json({
        workflow: outcome.workflow,
        run_id: outcome.runId,
      });
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Programme workflow stage execution failed.';
      res.status(502).json({ error: message });
    }
  });

  app.post('/api/programme-workflows/:id/pilot', (req, res) => {
    const role = parseDemoRole(req);
    const dataset = getDataset();
    const body = req.body ?? {};
    const outcome = submitProgrammePilotResults({
      dataset,
      workflowId: req.params.id,
      actorRole: role,
      cohort_size: Number(body.cohort_size),
      avg_post_score: Number(body.avg_post_score),
      satisfaction_pct: Number(body.satisfaction_pct),
      issues_found: typeof body.issues_found === 'string' ? body.issues_found : '',
      fixes_applied:
        typeof body.fixes_applied === 'string' ? body.fixes_applied : '',
    });
    if (!outcome.ok) {
      res.status(outcome.status).json({ error: outcome.error });
      return;
    }
    saveDataset(dataset);
    res.json({ workflow: outcome.workflow });
  });

  app.post('/api/programme-workflows/:id/gates/:gate/decide', (req, res) => {
    const role = parseDemoRole(req);
    const gateNum = Number(req.params.gate);
    if (![1, 2, 3].includes(gateNum)) {
      res.status(400).json({ error: 'Gate must be 1, 2, or 3.' });
      return;
    }
    const body = req.body ?? {};
    if (body.decision !== 'Approved' && body.decision !== 'Rejected') {
      res.status(400).json({ error: 'decision must be "Approved" or "Rejected".' });
      return;
    }
    const dataset = getDataset();
    const outcome = decideProgrammeGate({
      dataset,
      workflowId: req.params.id,
      gate: gateNum as ProgrammeGateNumber,
      decision: body.decision,
      role,
      reason: typeof body.reason === 'string' ? body.reason : undefined,
    });
    if (!outcome.ok) {
      saveDataset(dataset);
      res.status(outcome.status).json({ error: outcome.error });
      return;
    }
    saveDataset(dataset);
    res.json({ workflow: outcome.workflow });
  });

  app.get('/api/reports/packs', (req, res) => {
    const role = parseDemoRole(req);
    const dataset = getDataset();
    const packs = listReportPacks(dataset, role);
    res.json({
      packs,
      viewerFiltered: role === 'viewer',
    });
  });

  app.get('/api/reports/packs/:packId/markdown', (req, res) => {
    const role = parseDemoRole(req);
    const dataset = getDataset();
    const kpiConfig = getKpiConfig();
    const snapshot = calculateAnalyticsSnapshot(dataset, kpiConfig);
    const outcome = renderReportPackMarkdown({
      packId: req.params.packId,
      dataset,
      snapshot,
      role,
    });
    if (!outcome.ok) {
      res.status(outcome.status).json({ error: outcome.error });
      return;
    }

    if (req.query.download === '1') {
      const safeFile = outcome.detail.pack_id.replace(/[^A-Za-z0-9_-]/g, '_');
      const suffix = outcome.detail.is_draft_watermarked ? '_DRAFT' : '_APPROVED';
      res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${safeFile}${suffix}.md"`
      );
      res.send(outcome.detail.markdown);
      return;
    }

    res.json({ pack: outcome.detail });
  });

  // -------------------------------------------------------------------------
  // AUTOMATED TESTS & COVERAGE MATRIX (Steps 1–16)
  // -------------------------------------------------------------------------

  app.get('/api/tests/step1', (_req, res) => {
    const checks = runStep1Checks();
    const passedCount = checks.filter((c) => c.passed).length;
    res.json({
      step: 1,
      passedCount,
      failedCount: checks.length - passedCount,
      allPassed: passedCount === checks.length,
      checks,
      executedAt: new Date().toISOString(),
    });
  });

  app.get('/api/tests/all', async (_req, res) => {
    const report = await runAllVerificationChecks();
    res.json(report);
  });

  app.get('/api/coverage', async (_req, res) => {
    try {
      const report = await buildCoverageReport();
      res.json(report);
    } catch (err) {
      res.status(500).json({
        error:
          err instanceof Error
            ? err.message
            : 'Failed to generate Step 16 coverage report.',
      });
    }
  });

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API route not found.' });
  });

  const isProduction = process.env.NODE_ENV === 'production';

  if (isProduction) {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(
      `Senior L&D Manager Multi-Agent System running on http://0.0.0.0:${PORT}`
    );
  });
}

createApp().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
