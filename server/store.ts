import fs from 'fs';
import path from 'path';
import type {
  AgentRecord,
  DutyRecord,
  KpiConfigStore,
  OperationalDataset,
  SystemSettings,
} from '../shared/types.ts';
import {
  BASELINE_AGENTS,
  BASELINE_DUTIES,
  BASELINE_SETTINGS,
  BASELINE_W03_EFFORT_RATES,
} from './baseline.ts';
import { BASELINE_KPI_CONFIG } from './kpiBaseline.ts';
import { buildFictionalSeedDataset } from './seedDataset.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DUTIES_FILE = path.resolve(DATA_DIR, 'duties.json');
const AGENTS_FILE = path.resolve(DATA_DIR, 'agents.json');
const SETTINGS_FILE = path.resolve(DATA_DIR, 'settings.json');
const DATASET_FILE = path.resolve(DATA_DIR, 'dataset.json');
const KPI_CONFIG_FILE = path.resolve(DATA_DIR, 'kpi_config.json');

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function readJsonFile<T>(filePath: string, fallback: () => T): T {
  ensureDataDir();
  if (!fs.existsSync(filePath)) {
    const initial = fallback();
    fs.writeFileSync(filePath, JSON.stringify(initial, null, 2) + '\n', 'utf8');
    return structuredClone(initial);
  }
  const raw = fs.readFileSync(filePath, 'utf8');
  return JSON.parse(raw) as T;
}

function writeJsonFile<T>(filePath: string, data: T): void {
  ensureDataDir();
  const tempPath = `${filePath}.tmp`;
  fs.writeFileSync(tempPath, JSON.stringify(data, null, 2) + '\n', 'utf8');
  fs.renameSync(tempPath, filePath);
}

export function initializeStore(): void {
  readJsonFile<DutyRecord[]>(DUTIES_FILE, () => structuredClone(BASELINE_DUTIES));
  readJsonFile<AgentRecord[]>(AGENTS_FILE, () => structuredClone(BASELINE_AGENTS));
  readJsonFile<SystemSettings>(SETTINGS_FILE, () =>
    structuredClone(BASELINE_SETTINGS)
  );
  readJsonFile<OperationalDataset>(DATASET_FILE, () =>
    buildFictionalSeedDataset()
  );
  readJsonFile<KpiConfigStore>(KPI_CONFIG_FILE, () =>
    structuredClone(BASELINE_KPI_CONFIG)
  );
}

export function getDuties(): DutyRecord[] {
  return readJsonFile<DutyRecord[]>(DUTIES_FILE, () =>
    structuredClone(BASELINE_DUTIES)
  );
}

export function saveDuties(duties: DutyRecord[]): void {
  writeJsonFile(DUTIES_FILE, duties);
}

export function resetDuties(): DutyRecord[] {
  const baseline = structuredClone(BASELINE_DUTIES);
  writeJsonFile(DUTIES_FILE, baseline);
  return baseline;
}

export function getAgents(): AgentRecord[] {
  return readJsonFile<AgentRecord[]>(AGENTS_FILE, () =>
    structuredClone(BASELINE_AGENTS)
  );
}

export function saveAgents(agents: AgentRecord[]): void {
  writeJsonFile(AGENTS_FILE, agents);
}

export function resetAgents(): AgentRecord[] {
  const baseline = structuredClone(BASELINE_AGENTS);
  writeJsonFile(AGENTS_FILE, baseline);
  return baseline;
}

export function getSettings(): SystemSettings {
  const loaded = readJsonFile<Partial<SystemSettings>>(SETTINGS_FILE, () =>
    structuredClone(BASELINE_SETTINGS)
  );
  return {
    ...BASELINE_SETTINGS,
    ...loaded,
    pausedWorkers: { ...(loaded.pausedWorkers ?? {}) },
    w03EffortRates: {
      instructor_led: {
        ...BASELINE_W03_EFFORT_RATES.instructor_led,
        ...(loaded.w03EffortRates?.instructor_led ?? {}),
      },
      basic_elearning: {
        ...BASELINE_W03_EFFORT_RATES.basic_elearning,
        ...(loaded.w03EffortRates?.basic_elearning ?? {}),
      },
      interactive: {
        ...BASELINE_W03_EFFORT_RATES.interactive,
        ...(loaded.w03EffortRates?.interactive ?? {}),
      },
      microlearning: {
        ...BASELINE_W03_EFFORT_RATES.microlearning,
        ...(loaded.w03EffortRates?.microlearning ?? {}),
      },
    },
  };
}

export function saveSettings(settings: SystemSettings): void {
  writeJsonFile(SETTINGS_FILE, settings);
}

export function getDataset(): OperationalDataset {
  const loaded = readJsonFile<Partial<OperationalDataset>>(DATASET_FILE, () =>
    buildFictionalSeedDataset()
  );
  const seed = buildFictionalSeedDataset();
  return {
    ...seed,
    ...loaded,
    tasks: Array.isArray(loaded.tasks) ? loaded.tasks : [],
    agent_outputs: Array.isArray(loaded.agent_outputs) ? loaded.agent_outputs : [],
    approvals: Array.isArray(loaded.approvals) ? loaded.approvals : [],
    runs: Array.isArray(loaded.runs) ? loaded.runs : [],
    audit_logs: Array.isArray(loaded.audit_logs) ? loaded.audit_logs : [],
    trainer_observations: Array.isArray(loaded.trainer_observations)
      ? loaded.trainer_observations
      : (seed.trainer_observations ?? []),
    programme_workflows: Array.isArray(loaded.programme_workflows)
      ? loaded.programme_workflows
      : [],
  };
}

export function saveDataset(dataset: OperationalDataset): void {
  writeJsonFile(DATASET_FILE, dataset);
}

export function resetDataset(): OperationalDataset {
  const seed = buildFictionalSeedDataset();
  writeJsonFile(DATASET_FILE, seed);
  return seed;
}

export function getKpiConfig(): KpiConfigStore {
  const loaded = readJsonFile<KpiConfigStore>(KPI_CONFIG_FILE, () =>
    structuredClone(BASELINE_KPI_CONFIG)
  );
  const canonicalOwners = new Map(
    BASELINE_KPI_CONFIG.kpis.map((k) => [k.id, k.owner])
  );
  let migrated = false;
  const normalizedKpis = (loaded.kpis ?? []).map((kpi) => {
    const canonicalOwner = canonicalOwners.get(kpi.id);
    if (canonicalOwner && kpi.owner !== canonicalOwner) {
      migrated = true;
      return { ...kpi, owner: canonicalOwner };
    }
    return kpi;
  });
  const normalized: KpiConfigStore = {
    kpis: normalizedKpis.length > 0 ? normalizedKpis : structuredClone(BASELINE_KPI_CONFIG.kpis),
    rules: loaded.rules ?? structuredClone(BASELINE_KPI_CONFIG.rules),
  };
  if (migrated) {
    writeJsonFile(KPI_CONFIG_FILE, normalized);
  }
  return normalized;
}

export function saveKpiConfig(config: KpiConfigStore): void {
  writeJsonFile(KPI_CONFIG_FILE, config);
}

export function resetKpiConfig(): KpiConfigStore {
  const baseline = structuredClone(BASELINE_KPI_CONFIG);
  writeJsonFile(KPI_CONFIG_FILE, baseline);
  return baseline;
}
