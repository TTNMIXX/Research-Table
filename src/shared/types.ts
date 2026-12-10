export type RunStatus = 'running' | 'succeeded' | 'failed' | 'stopped' | 'completed';

export type SourceFormat =
  | 'colab-runner'
  | 'csv'
  | 'yolo'
  | 'hf-trainer'
  | 'jsonl'
  | 'mmengine'
  | 'tensorboard';

export type MetricDirection = 'min' | 'max';

export interface MetricSummary {
  key: string;
  direction: MetricDirection;
  last: number;
  best: number;
  bestStep: number;
  bestEpoch: number | null;
  min: number;
  max: number;
  count: number;
  hasAnomaly: boolean;
  sparkline: number[];
}

export interface ArtifactInfo {
  name: string;
  relPath: string;
  absPath: string;
  kind: 'image' | 'checkpoint' | 'config' | 'log';
  sizeBytes: number;
  mtimeMs: number;
  isKeepCandidate?: boolean;
}

export interface AnomalyEvent {
  metric: string;
  step: number;
  epoch: number | null;
  kind: 'nan_or_inf' | 'loss_spike';
  value?: number | null;
  message: string;
}

export type ScalarPrimitive = string | number | boolean | null;

export interface ExperimentRun {
  id: string;
  name: string;
  relDir: string;
  absDir: string;
  singleFilePath?: string;
  formats: SourceFormat[];
  status: RunStatus;
  exitCode?: number | null;
  startedAt?: string | null;
  updatedAt: string;
  updatedAtMs: number;
  durationSec?: number | null;
  command?: string | null;
  notes?: string | null;
  hparams: Record<string, ScalarPrimitive>;
  metrics: Record<string, MetricSummary>;
  totalSteps: number;
  maxEpoch: number | null;
  availableAxes: {
    step: boolean;
    epoch: boolean;
    time: boolean;
  };
  anomalies: AnomalyEvent[];
  images: ArtifactInfo[];
  checkpoints: ArtifactInfo[];
  configFiles: ArtifactInfo[];
  logFile?: ArtifactInfo | null;
  totalCheckpointBytes: number;
  reclaimableCheckpointBytes: number;
}

export interface SeriesPoint {
  step: number;
  epoch: number | null;
  wallTimeSec: number | null;
  values: Record<string, number | null>;
  nonFinite?: string[];
}

export interface RunSeriesData {
  runId: string;
  points: SeriesPoint[];
  totalRawPoints: number;
  downsampled: boolean;
  logTail?: string;
}

export type XAxisMode = 'step' | 'epoch' | 'time';
export type LocaleMode = 'auto' | 'zh' | 'en';
export type SelectionPreset = 'smart' | 'top5' | 'anomalies' | 'all' | 'custom';

export interface RootPreferences {
  baselineRunId?: string | null;
  pinnedMetrics?: string[];
  tableMetrics?: string[];
  hiddenRunIds?: string[];
  selectionPreset?: SelectionPreset;
  smoothing?: number;
  xAxis?: XAxisMode;
  logScale?: boolean;
  diffOnly?: boolean;
  localeOverride?: LocaleMode;
  runColors?: Record<string, string>;
}

export interface BoardPreferencesFile {
  lastRootDir?: string;
  recentRoots: string[];
  localeOverride?: LocaleMode;
  perRoot: Record<string, RootPreferences>;
}

export interface MetricCatalogEntry {
  key: string;
  direction: MetricDirection;
  runCount: number;
  isSeries: boolean;
}

export interface BoardStatePayload {
  mode: 'board' | 'compare';
  rootDir: string;
  rootExists: boolean;
  demoRootDir: string;
  isDemoRoot: boolean;
  scannedAt: string;
  runs: ExperimentRun[];
  metricCatalog: MetricCatalogEntry[];
  hparamKeys: string[];
  diffHparamKeys: string[];
  preferences: RootPreferences;
  recentRoots: string[];
  selectedRunIds?: string[];
  focusMetrics?: string[];
  totalCheckpointBytes: number;
  totalReclaimableBytes: number;
}
