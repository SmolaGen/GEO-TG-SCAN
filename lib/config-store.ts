import fs from 'fs';
import path from 'path';
import {
  DEFAULT_DETECTOR_CONFIG,
  DetectorConfig,
  EvaluatedGeoPoint,
} from './detector';

export interface DataGap {
  contact_id: string;
  gap_start_ts: number;
  gap_end_ts: number;
  reason: string;
}

const DATA_DIR = process.env.TG_GEO_DATA_DIR || path.join(process.cwd(), 'data');
const CONFIG_PATH = path.join(DATA_DIR, 'config.json');

let memoryConfig: DetectorConfig = { ...DEFAULT_DETECTOR_CONFIG };
const memoryHistory = new Map<string, EvaluatedGeoPoint[]>();
const memoryGaps = new Map<string, DataGap[]>();

export function getDetectorConfig(): DetectorConfig {
  try {
    if (fs.existsSync(CONFIG_PATH)) {
      const raw = fs.readFileSync(CONFIG_PATH, 'utf-8');
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        memoryConfig = { ...DEFAULT_DETECTOR_CONFIG, ...parsed };
      }
    }
  } catch {
    // Fallback to in-memory config
  }
  return { ...memoryConfig };
}

export function updateDetectorConfig(patch: Partial<DetectorConfig>): DetectorConfig {
  const current = getDetectorConfig();
  const next: DetectorConfig = { ...current };

  (Object.keys(patch) as (keyof DetectorConfig)[]).forEach((key) => {
    const val = patch[key];
    if (val !== undefined && val !== null && !Number.isNaN(val as number)) {
      (next[key] as unknown) = val;
    }
  });

  memoryConfig = next;

  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
    }
    const tmpPath = `${CONFIG_PATH}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(next, null, 2), { mode: 0o600 });
    fs.renameSync(tmpPath, CONFIG_PATH);
  } catch {
    // Safe fallback on read-only filesystem
  }

  return { ...next };
}

export function saveContactEvaluation(
  contactId: string,
  points: EvaluatedGeoPoint[],
  gaps: DataGap[]
): void {
  memoryHistory.set(contactId, points);
  memoryGaps.set(contactId, gaps);
}

export function getContactHistory(
  contactId: string,
  onlyAnomalies: boolean = false
): { points: EvaluatedGeoPoint[]; gaps: DataGap[] } {
  const pts = memoryHistory.get(contactId) || [];
  const gaps = memoryGaps.get(contactId) || [];
  const filtered = onlyAnomalies
    ? pts.filter((p) => (p.anomaly_score || 0) >= 20)
    : pts;
  return { points: filtered, gaps };
}

export function deleteContactHistory(contactId: string): number {
  const pts = memoryHistory.get(contactId) || [];
  const count = pts.length;
  memoryHistory.delete(contactId);
  memoryGaps.delete(contactId);
  return count;
}
