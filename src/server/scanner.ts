import fs from 'node:fs';
import path from 'node:path';
import YAML from 'yaml';
import { parseTfEventsFile } from './tfevents';
import type {
  AnomalyEvent,
  ArtifactInfo,
  ExperimentRun,
  MetricCatalogEntry,
  MetricDirection,
  MetricSummary,
  RunSeriesData,
  RunStatus,
  ScalarPrimitive,
  SeriesPoint,
  SourceFormat,
} from '../shared/types';

const IGNORED_DIRS = new Set([
  '.git',
  'node_modules',
  '__pycache__',
  '.venv',
  'venv',
  'env',
  '.tox',
  '.mypy_cache',
  '.pytest_cache',
  'dist',
  'build',
  'wandb',
]);

const CSV_METRIC_FILES = new Set([
  'metrics.csv',
  'results.csv',
  'log.csv',
  'train_log.csv',
  'history.csv',
  'metrics.tsv',
  'log.tsv',
]);

const CONFIG_FILENAMES = [
  'hparams.yaml',
  'hparams.yml',
  'config.yaml',
  'config.yml',
  'args.yaml',
  'args.yml',
  'params.yaml',
  'config.json',
  'training_args.json',
  'params.json',
  'metadata.json',
];

const SUB_ARTIFACT_DIRS = new Set([
  'vis_data',
  'plots',
  'images',
  'vis',
  'figures',
  'samples',
  'training',
  'evaluation',
  'calibration',
  'checkpoints',
  'weights',
]);

const IGNORED_HPARAM_KEYS = new Set([
  'output_dir',
  'logging_dir',
  'save_dir',
  'work_dir',
  'project',
  'name',
  'exist_ok',
  'local_rank',
  'gpu_ids',
  'device',
  'workers',
  'num_workers',
  'verbose',
  'plots',
  'save',
  'mode',
  'task',
  'format_version',
  'target_mean',
  'target_scale',
  'numeric_reload_max_error',
  'best_epoch',
  'epochs_run',
]);

const STEP_ALIASES = new Set(['step', 'global_step', 'iter', 'iteration', 'steps', 'current_steps']);
const EPOCH_ALIASES = new Set(['epoch', 'epochs']);
const TIME_ALIASES = new Set(['wall_time', 'time', 'elapsed', 'elapsed_sec', 'elapsed_seconds', 'time_sec', 'seconds', 'timestamp']);

const IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.svg']);
const CKPT_EXTS = new Set(['.pt', '.pth', '.ckpt', '.safetensors', '.npz', '.onnx', '.keras', '.h5', '.joblib']);

interface CachedRunEntry {
  fingerprint: string;
  run: ExperimentRun;
  points: SeriesPoint[];
}

export class ExperimentScanner {
  private cache = new Map<string, CachedRunEntry>();

  private readUtf8NoBom(filePath: string): string {
    return fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '');
  }

  public inferDirection(metricKey: string): MetricDirection {
    const lower = metricKey.toLowerCase();
    if (
      /(^|[/_.\-\s])(loss|err|error|mae|mse|rmse|nll|ppl|perplexity|fid|lpips|wer|cer|kl|bpc|ece|de00|deltae|deltae00|delta_e)([/_.\-\s]|$)/.test(
        lower,
      ) ||
      lower.includes('loss') ||
      lower.includes('de00') ||
      lower.includes('deltae') ||
      lower.endsWith('_err')
    ) {
      return 'min';
    }
    return 'max';
  }

  public scanWorkspace(rootDir: string, maxDepth = 4, forceRefresh = false): {
    runs: ExperimentRun[];
    metricCatalog: MetricCatalogEntry[];
    hparamKeys: string[];
    diffHparamKeys: string[];
    totalCheckpointBytes: number;
    totalReclaimableBytes: number;
  } {
    const resolvedRoot = path.resolve(rootDir);
    if (forceRefresh) {
      const prefix = process.platform === 'win32' ? resolvedRoot.toLowerCase() : resolvedRoot;
      for (const key of Array.from(this.cache.keys())) {
        const cleanKey = key.startsWith('single:') ? key.slice(7) : key;
        const normKey = process.platform === 'win32' ? cleanKey.toLowerCase() : cleanKey;
        if (normKey === prefix || normKey.startsWith(`${prefix}${path.sep}`)) {
          this.cache.delete(key);
        }
      }
    }
    if (!fs.existsSync(resolvedRoot)) {
      return {
        runs: [],
        metricCatalog: [],
        hparamKeys: [],
        diffHparamKeys: [],
        totalCheckpointBytes: 0,
        totalReclaimableBytes: 0,
      };
    }

    const candidateDirs = new Set<string>();
    this.discoverRunDirs(resolvedRoot, resolvedRoot, 0, maxDepth, candidateDirs);

    const runs: ExperimentRun[] = [];
    for (const absDir of candidateDirs) {
      const parsed = this.parseRunDir(resolvedRoot, absDir);
      if (parsed) {
        runs.push(parsed.run);
      }
    }

    // Flat multi-CSV/TSV compatibility: if no nested run subdirectories exist
    // (or zero directory-based runs were found), treat standalone *.csv/*.tsv files
    // in rootDir as independent runs (e.g. exp1.csv, exp2.csv).
    const hasNestedSubRunDirs = Array.from(candidateDirs).some((d) => path.resolve(d) !== resolvedRoot);
    if (runs.length === 0 || !hasNestedSubRunDirs) {
      try {
        const rootEntries = fs.readdirSync(resolvedRoot, { withFileTypes: true });
        const customDelimitedFiles = rootEntries.filter((e) => {
          if (!e.isFile()) return false;
          const lower = e.name.toLowerCase();
          return (lower.endsWith('.csv') || lower.endsWith('.tsv')) && !CSV_METRIC_FILES.has(lower);
        });
        if (runs.length === 0 || customDelimitedFiles.length >= 2) {
          for (const ent of customDelimitedFiles) {
            const parsed = this.parseSingleMetricFile(resolvedRoot, path.join(resolvedRoot, ent.name));
            if (parsed) {
              runs.push(parsed.run);
            }
          }
        }
      } catch {
        // ignore read error
      }
    }

    // Sort runs: running first, then by most recent activity or logical name
    runs.sort((a, b) => {
      if (a.status === 'running' && b.status !== 'running') return -1;
      if (b.status === 'running' && a.status !== 'running') return 1;
      return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
    });

    // Build metric catalog sorted by priority (val/eval metrics first, losses second, auxiliary last)
    const metricCounts = new Map<string, number>();
    const metricMaxPoints = new Map<string, number>();
    for (const r of runs) {
      for (const [k, ms] of Object.entries(r.metrics)) {
        metricCounts.set(k, (metricCounts.get(k) || 0) + 1);
        const prevMax = metricMaxPoints.get(k) || 0;
        if (ms.count > prevMax) metricMaxPoints.set(k, ms.count);
      }
    }

    const metricCatalog: MetricCatalogEntry[] = Array.from(metricCounts.entries())
      .map(([key, runCount]) => ({
        key,
        direction: this.inferDirection(key),
        runCount,
        isSeries: (metricMaxPoints.get(key) || 0) >= 2,
      }))
      .sort((a, b) => {
        const pa = this.metricPriority(a.key);
        const pb = this.metricPriority(b.key);
        if (pa !== pb) return pa - pb;
        if (b.runCount !== a.runCount) return b.runCount - a.runCount;
        return a.key.localeCompare(b.key);
      });

    // Build hyperparameter keys & diff keys
    const hparamKeySet = new Set<string>();
    for (const r of runs) {
      for (const k of Object.keys(r.hparams)) {
        hparamKeySet.add(k);
      }
    }
    const hparamKeys = Array.from(hparamKeySet).sort((a, b) => this.hparamPriority(a) - this.hparamPriority(b) || a.localeCompare(b));
    const diffHparamKeys = runs.length <= 1 ? hparamKeys : hparamKeys.filter((k) => this.hasHparamDiff(runs, k));

    let totalCheckpointBytes = 0;
    let totalReclaimableBytes = 0;
    for (const r of runs) {
      totalCheckpointBytes += r.totalCheckpointBytes;
      totalReclaimableBytes += r.reclaimableCheckpointBytes;
    }

    return {
      runs,
      metricCatalog,
      hparamKeys,
      diffHparamKeys,
      totalCheckpointBytes,
      totalReclaimableBytes,
    };
  }

  public getRunSeries(rootDir: string, runId: string, maxPoints = 1500, tailLines = 60): RunSeriesData | null {
    const resolvedRoot = path.resolve(rootDir);

    if (runId.startsWith('file:')) {
      const fileName = runId.slice(5);
      if (!fileName || fileName.includes('/') || fileName.includes('\\')) {
        return null;
      }
      const absFile = path.resolve(resolvedRoot, fileName);
      const rel = path.relative(resolvedRoot, absFile);
      if (rel.startsWith('..') || path.isAbsolute(rel)) {
        return null;
      }
      const parsed = this.parseSingleMetricFile(resolvedRoot, absFile);
      if (!parsed) return null;
      const rawPoints = parsed.points;
      const downsampled = rawPoints.length > maxPoints;
      const points = downsampled ? this.downsamplePoints(rawPoints, maxPoints) : rawPoints;
      return {
        runId: parsed.run.id,
        points,
        totalRawPoints: rawPoints.length,
        downsampled,
      };
    }

    const absDir = runId === '.' ? resolvedRoot : path.resolve(resolvedRoot, runId);
    // Security guard: ensure absDir is inside resolvedRoot
    const rel = path.relative(resolvedRoot, absDir);
    if (rel.startsWith('..') || path.isAbsolute(rel)) {
      return null;
    }
    const parsed = this.parseRunDir(resolvedRoot, absDir);
    if (!parsed) return null;

    const rawPoints = parsed.points;
    const downsampled = rawPoints.length > maxPoints;
    const points = downsampled ? this.downsamplePoints(rawPoints, maxPoints) : rawPoints;
    const logTail = parsed.run.logFile ? this.readLogTail(parsed.run.logFile.absPath, tailLines) : undefined;

    return {
      runId: parsed.run.id,
      points,
      totalRawPoints: rawPoints.length,
      downsampled,
      logTail,
    };
  }

  private metricPriority(key: string): number {
    const lower = key.toLowerCase();
    if (/^(lr|learning_rate|grad_norm|epoch|momentum|wd|weight_decay|temp|gpu_mem)/.test(lower)) return 40;
    if (/^(val_fruit|val_scan|validation|dev\d*)[/_.\-]/.test(lower) && !lower.includes('loss')) return 8;
    if (/(val|eval|test|valid|dev\d*)[/_.\-]/.test(lower) && !lower.includes('loss')) return 10;
    if (!lower.includes('loss') && /(miou|iou|psnr|ssim|acc|f1|map|ap|dice|auc|bleu|rouge|score|r2|rmse|mae|de00|deltae)/.test(lower)) return 15;
    if (/(val|eval|test|valid|dev\d*)[/_.\-]/.test(lower) && lower.includes('loss')) return 20;
    if (lower.includes('loss')) return 25;
    return 30;
  }

  private hparamPriority(key: string): number {
    const lower = key.toLowerCase();
    if (/(lr|learning_rate)/.test(lower)) return 1;
    if (/(model|arch|backbone|encoder)/.test(lower)) return 2;
    if (/(batch|bs|batch_size)/.test(lower)) return 3;
    if (/(opt|optimizer|sched|scheduler|wd|weight_decay)/.test(lower)) return 4;
    if (/(loss|criterion|dropout|aug|amp|dtype)/.test(lower)) return 5;
    if (/(epoch|steps|max_steps)/.test(lower)) return 6;
    if (/seed/.test(lower)) return 20;
    return 10;
  }

  private hasHparamDiff(runs: ExperimentRun[], key: string): boolean {
    let firstSeen: ScalarPrimitive | undefined;
    let initialized = false;
    for (const r of runs) {
      const val = r.hparams[key] ?? null;
      if (!initialized) {
        firstSeen = val;
        initialized = true;
        continue;
      }
      if (!this.scalarEquals(firstSeen ?? null, val)) {
        return true;
      }
    }
    return false;
  }

  private scalarEquals(a: ScalarPrimitive, b: ScalarPrimitive): boolean {
    if (a === b) return true;
    if (typeof a === 'number' && typeof b === 'number') {
      return Math.abs(a - b) <= 1e-12 * Math.max(1, Math.abs(a), Math.abs(b));
    }
    if ((typeof a === 'number' && typeof b === 'string') || (typeof a === 'string' && typeof b === 'number')) {
      const na = Number(a);
      const nb = Number(b);
      if (Number.isFinite(na) && Number.isFinite(nb)) {
        return Math.abs(na - nb) <= 1e-12 * Math.max(1, Math.abs(na), Math.abs(nb));
      }
    }
    return String(a) === String(b);
  }

  private discoverRunDirs(
    rootDir: string,
    currentDir: string,
    depth: number,
    maxDepth: number,
    out: Set<string>,
  ): void {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(currentDir, { withFileTypes: true });
    } catch {
      return;
    }

    const baseName = path.basename(currentDir);
    // Do not treat internal artifact/phase folders (checkpoint-*, vis_data, training, evaluation) as standalone runs
    const isSubArtifactFolder = /^checkpoint-\d+$/i.test(baseName) || SUB_ARTIFACT_DIRS.has(baseName.toLowerCase());

    if (!isSubArtifactFolder && this.looksLikeRunDir(currentDir, entries)) {
      out.add(currentDir);
      // Once a directory is identified as an experiment run, do not split its internal subfolders
      return;
    }

    if (depth >= maxDepth) return;

    for (const ent of entries) {
      if (!ent.isDirectory()) continue;
      if (IGNORED_DIRS.has(ent.name) || ent.name.startsWith('.')) continue;
      if (/^checkpoint-\d+$/i.test(ent.name) || SUB_ARTIFACT_DIRS.has(ent.name.toLowerCase())) {
        continue;
      }
      this.discoverRunDirs(rootDir, path.join(currentDir, ent.name), depth + 1, maxDepth, out);
    }
  }

  private looksLikeRunDir(dir: string, entries: fs.Dirent[]): boolean {
    for (const ent of entries) {
      if (ent.isFile()) {
        const lower = ent.name.toLowerCase();
        if (
          CSV_METRIC_FILES.has(lower) ||
          lower === 'trainer_state.json' ||
          lower === 'summary.json' ||
          lower === 'status.json' ||
          lower === 'history.json' ||
          lower === 'training_history.json' ||
          lower === 'training_summary.json' ||
          lower === 'validation.json' ||
          lower === 'trainer_log.jsonl' ||
          lower === 'scalars.json' ||
          lower.startsWith('events.out.tfevents.')
        ) {
          return true;
        }
        if (lower.endsWith('.jsonl') && (lower.includes('log') || lower.includes('metric') || lower.includes('scalar'))) {
          return true;
        }
      } else if (ent.isDirectory()) {
        if (/^checkpoint-\d+$/i.test(ent.name)) {
          if (fs.existsSync(path.join(dir, ent.name, 'trainer_state.json'))) return true;
        }
        if (ent.name === 'vis_data' && fs.existsSync(path.join(dir, 'vis_data', 'scalars.json'))) {
          return true;
        }
        if (ent.name === 'training' && fs.existsSync(path.join(dir, 'training', 'status.json'))) {
          return true;
        }
      }
    }
    return false;
  }

  private computeFingerprint(absDir: string): string {
    const stats: string[] = [];
    const pushStat = (p: string, label?: string) => {
      try {
        const st = fs.statSync(p);
        stats.push(`${label || path.basename(p)}:${st.size}:${Math.floor(st.mtimeMs)}`);
      } catch {
        // ignore
      }
    };
    try {
      let latestCkpt: { name: string; step: number } | null = null;
      for (const ent of fs.readdirSync(absDir, { withFileTypes: true })) {
        const full = path.join(absDir, ent.name);
        if (ent.isFile()) {
          pushStat(full);
        } else if (ent.isDirectory()) {
          if (SUB_ARTIFACT_DIRS.has(ent.name.toLowerCase())) {
            pushStat(full);
          } else if (/^checkpoint-(\d+)$/i.test(ent.name)) {
            pushStat(full);
            const stepNum = Number(ent.name.split('-')[1] || 0);
            if (!latestCkpt || stepNum > latestCkpt.step) {
              latestCkpt = { name: ent.name, step: stepNum };
            }
          }
        }
      }
      // Stat key nested files inside subdirs whose updates may not bump the subdir mtime on NTFS
      for (const nestedRel of ['vis_data/scalars.json', 'training/status.json', 'training/train.log']) {
        pushStat(path.join(absDir, nestedRel), nestedRel);
      }
      if (latestCkpt) {
        const nestedTrainer = `${latestCkpt.name}/trainer_state.json`;
        pushStat(path.join(absDir, nestedTrainer), nestedTrainer);
      }
    } catch {
      // ignore
    }
    return stats.sort().join('|');
  }

  private createPointMerger(
    pointMap: Map<number, SeriesPoint>,
    anomalies: AnomalyEvent[],
    nonFiniteRecorded: Set<string>,
  ) {
    return (
      step: number,
      epoch: number | null,
      wallTimeSec: number | null,
      values: Record<string, number | null>,
      nonFiniteKeys?: string[],
    ) => {
      const existing = pointMap.get(step) || {
        step,
        epoch: null,
        wallTimeSec: null,
        values: {},
      };
      if (epoch !== null && Number.isFinite(epoch)) existing.epoch = epoch;
      if (wallTimeSec !== null && Number.isFinite(wallTimeSec)) existing.wallTimeSec = wallTimeSec;
      for (const [k, v] of Object.entries(values)) {
        existing.values[k] = v;
      }
      if (nonFiniteKeys && nonFiniteKeys.length > 0) {
        existing.nonFinite = Array.from(new Set([...(existing.nonFinite || []), ...nonFiniteKeys]));
        for (const nfKey of nonFiniteKeys) {
          if (!nonFiniteRecorded.has(nfKey)) {
            nonFiniteRecorded.add(nfKey);
            anomalies.push({
              metric: nfKey,
              step,
              epoch: existing.epoch,
              kind: 'nan_or_inf',
              value: null,
              message: `${nfKey} became NaN/Inf at step ${step}${existing.epoch !== null ? ` (epoch ${existing.epoch})` : ''}`,
            });
          }
        }
      }
      pointMap.set(step, existing);
    };
  }

  private computeAvailableAxes(
    points: SeriesPoint[],
    hasExplicitStep: boolean,
  ): { step: boolean; epoch: boolean; time: boolean } {
    const uniqueSteps = new Set<number>();
    const uniqueEpochs = new Set<number>();
    const uniqueTimes = new Set<number>();
    let hasStepDiffFromEpoch = false;

    for (const p of points) {
      uniqueSteps.add(p.step);
      if (p.epoch !== null && Number.isFinite(p.epoch)) {
        uniqueEpochs.add(p.epoch);
        if (Math.abs(p.step - p.epoch) > 1e-9) {
          hasStepDiffFromEpoch = true;
        }
      } else {
        hasStepDiffFromEpoch = true;
      }
      if (p.wallTimeSec !== null && Number.isFinite(p.wallTimeSec)) {
        uniqueTimes.add(p.wallTimeSec);
      }
    }

    const epoch = uniqueEpochs.size >= 2;
    const time = uniqueTimes.size >= 2;
    const step = uniqueSteps.size >= 2 && (hasExplicitStep || !epoch || hasStepDiffFromEpoch);
    return { step, epoch, time };
  }

  private parseSingleMetricFile(rootDir: string, absFile: string): CachedRunEntry | null {
    const normFile = path.resolve(absFile);
    let stat: fs.Stats;
    try {
      stat = fs.statSync(normFile);
      if (!stat.isFile()) return null;
    } catch {
      return null;
    }

    const fingerprint = `file:${stat.size}:${Math.floor(stat.mtimeMs)}`;
    const cacheKey = `single:${normFile}`;
    const cached = this.cache.get(cacheKey);
    if (cached && cached.fingerprint === fingerprint) {
      return cached;
    }

    const fileName = path.basename(normFile);
    const stem = fileName.replace(/\.(csv|tsv)$/i, '');
    const pointMap = new Map<number, SeriesPoint>();
    const anomalies: AnomalyEvent[] = [];
    const nonFiniteRecorded = new Set<string>();
    const hparams: Record<string, ScalarPrimitive> = {};
    const configFiles: ArtifactInfo[] = [];

    // Check optional sidecar config with matching stem (e.g. run_a.yaml / run_a.json)
    for (const ext of ['.yaml', '.yml', '.json']) {
      const cfgPath = path.join(path.dirname(normFile), `${stem}${ext}`);
      if (fs.existsSync(cfgPath) && fs.statSync(cfgPath).isFile()) {
        const st = fs.statSync(cfgPath);
        configFiles.push({
          name: path.basename(cfgPath),
          relPath: path.basename(cfgPath),
          absPath: cfgPath,
          kind: 'config',
          sizeBytes: st.size,
          mtimeMs: st.mtimeMs,
        });
        this.extractConfigFile(cfgPath, hparams);
      }
    }

    const mergePoint = this.createPointMerger(pointMap, anomalies, nonFiniteRecorded);
    const delimiter = fileName.toLowerCase().endsWith('.tsv') ? '\t' : ',';
    const { durationSec, hasExplicitStep } = this.parseDelimitedMetrics(normFile, delimiter, mergePoint);

    const points = Array.from(pointMap.values()).sort((a, b) => a.step - b.step);
    const metrics = this.summarizeSeries(points, anomalies, nonFiniteRecorded);
    if (Object.keys(metrics).length === 0) {
      return null;
    }

    let status: RunStatus = 'completed';
    if (anomalies.some((a) => a.kind === 'nan_or_inf')) {
      const lastPoint = points[points.length - 1];
      if (lastPoint?.nonFinite && lastPoint.nonFinite.length > 0) {
        status = 'failed';
      }
    }

    let maxEpoch: number | null = null;
    for (const p of points) {
      if (p.epoch !== null && (maxEpoch === null || p.epoch > maxEpoch)) {
        maxEpoch = p.epoch;
      }
    }

    const run: ExperimentRun = {
      id: `file:${fileName}`,
      name: stem,
      relDir: path.relative(rootDir, path.dirname(normFile)).replace(/\\/g, '/') || '.',
      absDir: path.dirname(normFile),
      singleFilePath: normFile,
      formats: ['csv'],
      status,
      exitCode: null,
      startedAt: null,
      updatedAt: new Date(stat.mtimeMs).toISOString(),
      updatedAtMs: stat.mtimeMs,
      durationSec,
      command: null,
      notes: null,
      hparams,
      metrics,
      totalSteps: points.length > 0 ? points[points.length - 1].step : 0,
      maxEpoch,
      availableAxes: this.computeAvailableAxes(points, hasExplicitStep),
      anomalies,
      images: [],
      checkpoints: [],
      configFiles,
      logFile: null,
      totalCheckpointBytes: 0,
      reclaimableCheckpointBytes: 0,
    };

    const entry: CachedRunEntry = { fingerprint, run, points };
    this.cache.set(cacheKey, entry);
    return entry;
  }

  private parseRunDir(rootDir: string, absDir: string): CachedRunEntry | null {
    const normAbs = path.resolve(absDir);
    const fingerprint = this.computeFingerprint(normAbs);
    const cached = this.cache.get(normAbs);
    if (cached && cached.fingerprint === fingerprint) {
      return cached;
    }

    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(normAbs, { withFileTypes: true });
    } catch {
      return null;
    }

    const relRaw = path.relative(rootDir, normAbs).replace(/\\/g, '/');
    const id = relRaw || '.';
    const name = relRaw || path.basename(normAbs);

    const formats = new Set<SourceFormat>();
    const pointMap = new Map<number, SeriesPoint>();
    const hparams: Record<string, ScalarPrimitive> = {};
    const anomalies: AnomalyEvent[] = [];
    const nonFiniteRecorded = new Set<string>();

    let status: RunStatus = 'completed';
    let exitCode: number | null = null;
    let startedAt: string | null = null;
    let durationSec: number | null = null;
    let command: string | null = null;
    let notes: string | null = null;
    let latestMtimeMs = 0;
    let hasExplicitStep = false;

    const updateMtime = (filePath: string) => {
      try {
        const m = fs.statSync(filePath).mtimeMs;
        if (m > latestMtimeMs) latestMtimeMs = m;
      } catch {
        // ignore
      }
    };

    const mergePoint = this.createPointMerger(pointMap, anomalies, nonFiniteRecorded);

    // 1. Parse Config / Hyperparameter files first
    const configFiles: ArtifactInfo[] = [];
    for (const cfgName of CONFIG_FILENAMES) {
      const cfgPath = path.join(normAbs, cfgName);
      if (fs.existsSync(cfgPath) && fs.statSync(cfgPath).isFile()) {
        updateMtime(cfgPath);
        const st = fs.statSync(cfgPath);
        configFiles.push({
          name: cfgName,
          relPath: path.relative(normAbs, cfgPath).replace(/\\/g, '/'),
          absPath: cfgPath,
          kind: 'config',
          sizeBytes: st.size,
          mtimeMs: st.mtimeMs,
        });
        this.extractConfigFile(cfgPath, hparams);
      }
    }

    // 2. Parse status.json (Colab remote_runner.py, local runner, or phase tracker)
    const statusPath = path.join(normAbs, 'status.json');
    if (fs.existsSync(statusPath)) {
      updateMtime(statusPath);
      try {
        const raw = JSON.parse(this.readUtf8NoBom(statusPath));
        formats.add('colab-runner');
        if (typeof raw.status === 'string') {
          const s = raw.status.toLowerCase();
          if (s === 'running') status = 'running';
          else if (s === 'succeeded' || s === 'completed') status = 'succeeded';
          else if (s === 'failed' || s === 'error') status = 'failed';
          else if (s === 'stopped' || s === 'killed' || s === 'cancelled') status = 'stopped';
        } else if (typeof raw.phase === 'string') {
          if (/(complete|done|finished|success)/i.test(raw.phase)) {
            status = 'succeeded';
          } else if (/fail|error/i.test(raw.phase)) {
            status = 'failed';
          }
        }
        if (typeof raw.exit_code === 'number') {
          exitCode = raw.exit_code;
          if (exitCode !== 0 && status !== 'running') status = 'failed';
        }
        if (typeof raw.started_at === 'string') startedAt = raw.started_at;
        if (typeof raw.elapsed_sec === 'number') durationSec = raw.elapsed_sec;
        if (Array.isArray(raw.cmd)) {
          command = raw.cmd.join(' ');
          this.extractCliHparams(raw.cmd, hparams);
        } else if (typeof raw.cmd === 'string') {
          command = raw.cmd;
          this.extractCliHparams(raw.cmd.split(/\s+/), hparams);
        }
        if (typeof raw.notes === 'string') notes = raw.notes;
      } catch {
        // ignore invalid status.json
      }
    }

    // 3. Parse CSV / TSV metric files
    for (const ent of entries) {
      if (!ent.isFile()) continue;
      const lower = ent.name.toLowerCase();
      if (CSV_METRIC_FILES.has(lower)) {
        const csvPath = path.join(normAbs, ent.name);
        updateMtime(csvPath);
        if (lower === 'results.csv' && fs.existsSync(path.join(normAbs, 'args.yaml'))) {
          formats.add('yolo');
        } else {
          formats.add('csv');
        }
        const csvRes = this.parseDelimitedMetrics(csvPath, lower.endsWith('.tsv') ? '\t' : ',', mergePoint);
        if (csvRes.hasExplicitStep) hasExplicitStep = true;
        if (durationSec === null && csvRes.durationSec !== null) {
          durationSec = csvRes.durationSec;
        }
      }
    }

    // 4. Parse HuggingFace trainer_state.json (root or latest checkpoint-*)
    let trainerStatePath = path.join(normAbs, 'trainer_state.json');
    if (!fs.existsSync(trainerStatePath)) {
      const ckptDirs = entries
        .filter((e) => e.isDirectory() && /^checkpoint-\d+$/i.test(e.name))
        .map((e) => ({ name: e.name, step: Number(e.name.split('-')[1] || 0) }))
        .sort((a, b) => b.step - a.step);
      for (const c of ckptDirs) {
        const candidate = path.join(normAbs, c.name, 'trainer_state.json');
        if (fs.existsSync(candidate)) {
          trainerStatePath = candidate;
          break;
        }
      }
    }
    if (fs.existsSync(trainerStatePath)) {
      updateMtime(trainerStatePath);
      formats.add('hf-trainer');
      if (this.parseHfTrainerState(trainerStatePath, mergePoint, hparams)) {
        hasExplicitStep = true;
      }
    }

    // 5. Parse JSONL / MMEngine scalars.json
    const jsonlCandidates: Array<{ file: string; fmt: SourceFormat }> = [];
    for (const ent of entries) {
      if (ent.isFile()) {
        const lower = ent.name.toLowerCase();
        if (lower.endsWith('.jsonl') || lower === 'scalars.json') {
          jsonlCandidates.push({
            file: path.join(normAbs, ent.name),
            fmt: lower === 'scalars.json' ? 'mmengine' : 'jsonl',
          });
        }
      }
    }
    const mmScalars = path.join(normAbs, 'vis_data', 'scalars.json');
    if (fs.existsSync(mmScalars)) {
      jsonlCandidates.push({ file: mmScalars, fmt: 'mmengine' });
    }
    for (const item of jsonlCandidates) {
      updateMtime(item.file);
      formats.add(item.fmt);
      if (this.parseJsonLinesMetrics(item.file, mergePoint)) {
        hasExplicitStep = true;
      }
    }

    // 6. Parse TensorBoard events.out.tfevents.*
    for (const ent of entries) {
      if (ent.isFile() && ent.name.toLowerCase().startsWith('events.out.tfevents.')) {
        const tfPath = path.join(normAbs, ent.name);
        updateMtime(tfPath);
        try {
          const tfEvents = parseTfEventsFile(tfPath);
          if (tfEvents.length > 0) {
            formats.add('tensorboard');
            hasExplicitStep = true;
            const baseWall = tfEvents[0].wallTime;
            let maxWall = baseWall;
            for (const ev of tfEvents) {
              if (ev.wallTime > maxWall) maxWall = ev.wallTime;
              const relSec = ev.wallTime >= baseWall ? Math.round((ev.wallTime - baseWall) * 10) / 10 : null;
              if (Number.isFinite(ev.value)) {
                mergePoint(ev.step, null, relSec, { [ev.tag]: ev.value });
              } else {
                mergePoint(ev.step, null, relSec, { [ev.tag]: null }, [ev.tag]);
              }
            }
            if (durationSec === null && maxWall > baseWall) {
              durationSec = Math.round(maxWall - baseWall);
            }
          }
        } catch {
          // ignore corrupted tfevents
        }
      }
    }

    // 7. Parse summary.json / all_results.json (final summary scalars or standalone metrics)
    for (const sumName of ['summary.json', 'all_results.json']) {
      const sumPath = path.join(normAbs, sumName);
      if (fs.existsSync(sumPath)) {
        updateMtime(sumPath);
        try {
          const sumObj = JSON.parse(this.readUtf8NoBom(sumPath));
          if (sumObj && typeof sumObj === 'object' && !Array.isArray(sumObj)) {
            if (formats.size === 0) formats.add('colab-runner');
            if (typeof sumObj.notes === 'string' && !notes) notes = sumObj.notes;
            if (typeof sumObj.duration_sec === 'number' && durationSec === null) durationSec = sumObj.duration_sec;
            if (typeof sumObj.status === 'string' && !fs.existsSync(statusPath)) {
              const s = sumObj.status.toLowerCase();
              if (s === 'failed' || s === 'running' || s === 'succeeded' || s === 'stopped') {
                status = s as RunStatus;
              }
            }
            if (sumObj.hparams && typeof sumObj.hparams === 'object') {
              this.flattenHparams(sumObj.hparams, '', hparams);
            }
            if (sumObj.config && typeof sumObj.config === 'object') {
              this.flattenHparams(sumObj.config, '', hparams);
            }
            // If there were no time-series points at all, populate a single summary point
            const scalarSummary: Record<string, number> = {};
            const targetObj = sumObj.metrics && typeof sumObj.metrics === 'object' ? sumObj.metrics : sumObj;
            for (const [k, v] of Object.entries(targetObj)) {
              if (typeof v === 'number' && Number.isFinite(v) && !STEP_ALIASES.has(k.toLowerCase()) && !EPOCH_ALIASES.has(k.toLowerCase())) {
                scalarSummary[k] = v;
              }
            }
            if (pointMap.size === 0 && Object.keys(scalarSummary).length > 0) {
              const step = typeof sumObj.step === 'number' ? sumObj.step : typeof sumObj.epochs === 'number' ? sumObj.epochs : 1;
              const epoch = typeof sumObj.epoch === 'number' ? sumObj.epoch : null;
              mergePoint(step, epoch, durationSec, scalarSummary);
            }
          }
        } catch {
          // ignore
        }
      }
    }

    // 7B. Parse history.json / training_history.json (JSON array of per-epoch/step metrics)
    for (const histName of ['history.json', 'training_history.json']) {
      const histPath = path.join(normAbs, histName);
      if (fs.existsSync(histPath)) {
        updateMtime(histPath);
        try {
          const parsed = JSON.parse(this.readUtf8NoBom(histPath));
          if (Array.isArray(parsed) && parsed.length > 0) {
            formats.add('jsonl');
            const hRes = this.ingestObjectHistoryArray(parsed, 0, mergePoint);
            if (hRes.hasExplicitStep) hasExplicitStep = true;
          }
        } catch {
          // ignore empty or invalid history.json
        }
      }
    }

    // 7C. Parse training_summary.json (multi-phase nested training history + stats)
    const trainSumPath = path.join(normAbs, 'training_summary.json');
    if (fs.existsSync(trainSumPath)) {
      updateMtime(trainSumPath);
      try {
        const tsObj = JSON.parse(this.readUtf8NoBom(trainSumPath));
        if (tsObj && typeof tsObj === 'object' && !Array.isArray(tsObj)) {
          formats.add('jsonl');
          const sumRes = this.parseTrainingSummaryJson(tsObj as Record<string, unknown>, mergePoint, hparams);
          if (sumRes.hasExplicitStep) hasExplicitStep = true;
          if (durationSec === null && sumRes.durationSec !== null) {
            durationSec = sumRes.durationSec;
          }
        }
      } catch {
        // ignore invalid training_summary.json
      }
    }

    // 7D. Parse validation.json (nested validation & train metric summaries + hyperparameters)
    const valPath = path.join(normAbs, 'validation.json');
    if (fs.existsSync(valPath)) {
      updateMtime(valPath);
      try {
        const valObj = JSON.parse(this.readUtf8NoBom(valPath));
        if (valObj && typeof valObj === 'object' && !Array.isArray(valObj)) {
          if (formats.size === 0) formats.add('jsonl');
          this.parseValidationJson(valObj as Record<string, unknown>, pointMap, mergePoint, hparams);
        }
      } catch {
        // ignore invalid validation.json
      }
    }

    // 7E. Include supplementary run JSON summaries in inspectable configFiles without polluting hparams
    const seenConfigAbs = new Set(configFiles.map((c) => (process.platform === 'win32' ? c.absPath.toLowerCase() : c.absPath)));
    for (const extraName of ['validation.json', 'training_summary.json', 'status.json', 'summary.json']) {
      const extraPath = path.join(normAbs, extraName);
      const key = process.platform === 'win32' ? extraPath.toLowerCase() : extraPath;
      if (seenConfigAbs.has(key)) continue;
      try {
        if (fs.existsSync(extraPath)) {
          const st = fs.statSync(extraPath);
          if (st.isFile()) {
            seenConfigAbs.add(key);
            configFiles.push({
              name: extraName,
              relPath: extraName,
              absPath: extraPath,
              kind: 'config',
              sizeBytes: st.size,
              mtimeMs: st.mtimeMs,
            });
          }
        }
      } catch {
        // ignore
      }
    }

    // Sort time-series points ascending by step
    const points = Array.from(pointMap.values()).sort((a, b) => a.step - b.step);

    // 8. Scan artifacts: visual images, checkpoints, log file
    const images: ArtifactInfo[] = [];
    const checkpoints: ArtifactInfo[] = [];
    let logFile: ArtifactInfo | null = null;

    this.collectArtifacts(normAbs, normAbs, 0, images, checkpoints, (lf) => {
      if (!logFile || lf.name === 'train.log' || lf.sizeBytes > logFile.sizeBytes) {
        logFile = lf;
      }
    });

    if (points.length === 0 && Object.keys(hparams).length === 0 && images.length === 0 && checkpoints.length === 0 && !logFile) {
      return null;
    }

    // Mark keep candidates on checkpoints (best*, last*, final*, latest*, sole checkpoint, or newest by mtime)
    if (checkpoints.length === 1) {
      checkpoints[0].isKeepCandidate = true;
    } else if (checkpoints.length > 1) {
      for (const ck of checkpoints) {
        ck.isKeepCandidate = /(best|last|latest|final)/i.test(ck.name);
      }
      if (!checkpoints.some((c) => c.isKeepCandidate)) {
        let newest = checkpoints[0];
        for (const ck of checkpoints) {
          if (ck.mtimeMs > newest.mtimeMs) newest = ck;
        }
        newest.isKeepCandidate = true;
      }
    }

    const totalCheckpointBytes = checkpoints.reduce((acc, c) => acc + c.sizeBytes, 0);
    const reclaimableCheckpointBytes = checkpoints
      .filter((c) => !c.isKeepCandidate)
      .reduce((acc, c) => acc + c.sizeBytes, 0);

    // 9. Compute MetricSummary & detect loss spikes
    const metrics = this.summarizeSeries(points, anomalies, nonFiniteRecorded);

    // Infer failed status if any NaN/Inf occurred at the very end of training and status wasn't explicitly set
    if (status === 'completed' && anomalies.some((a) => a.kind === 'nan_or_inf')) {
      const lastPoint = points[points.length - 1];
      if (lastPoint?.nonFinite && lastPoint.nonFinite.length > 0) {
        status = 'failed';
      }
    }

    let maxEpoch: number | null = null;
    for (const p of points) {
      if (p.epoch !== null && (maxEpoch === null || p.epoch > maxEpoch)) {
        maxEpoch = p.epoch;
      }
    }
    const totalSteps = points.length > 0 ? points[points.length - 1].step : 0;

    if (latestMtimeMs === 0) {
      try {
        latestMtimeMs = fs.statSync(normAbs).mtimeMs;
      } catch {
        latestMtimeMs = Date.now();
      }
    }

    const run: ExperimentRun = {
      id,
      name,
      relDir: id,
      absDir: normAbs,
      formats: Array.from(formats),
      status,
      exitCode,
      startedAt,
      updatedAt: new Date(latestMtimeMs).toISOString(),
      updatedAtMs: latestMtimeMs,
      durationSec,
      command,
      notes,
      hparams,
      metrics,
      totalSteps,
      maxEpoch,
      availableAxes: this.computeAvailableAxes(points, hasExplicitStep),
      anomalies,
      images: images.slice(0, 24),
      checkpoints,
      configFiles,
      logFile,
      totalCheckpointBytes,
      reclaimableCheckpointBytes,
    };

    const entry: CachedRunEntry = { fingerprint, run, points };
    this.cache.set(normAbs, entry);
    return entry;
  }

  private summarizeSeries(
    points: SeriesPoint[],
    anomalies: AnomalyEvent[],
    nonFiniteSet: Set<string>,
  ): Record<string, MetricSummary> {
    const metricKeys = new Set<string>();
    for (const p of points) {
      for (const k of Object.keys(p.values)) {
        metricKeys.add(k);
      }
    }

    const out: Record<string, MetricSummary> = {};
    for (const key of metricKeys) {
      const direction = this.inferDirection(key);
      const valid: Array<{ step: number; epoch: number | null; val: number }> = [];
      for (const p of points) {
        const v = p.values[key];
        if (typeof v === 'number' && Number.isFinite(v)) {
          valid.push({ step: p.step, epoch: p.epoch, val: v });
        }
      }
      if (valid.length === 0) continue;

      let min = Infinity;
      let max = -Infinity;
      let best = direction === 'min' ? Infinity : -Infinity;
      let bestStep = valid[0].step;
      let bestEpoch = valid[0].epoch;

      // Spike detection for loss-like metrics
      let ema = valid[0].val;
      let spikeDetected = false;

      for (let i = 0; i < valid.length; i++) {
        const item = valid[i];
        if (item.val < min) min = item.val;
        if (item.val > max) max = item.val;
        const isBetter = direction === 'min' ? item.val < best : item.val > best;
        if (isBetter) {
          best = item.val;
          bestStep = item.step;
          bestEpoch = item.epoch;
        }

        if (direction === 'min' && i >= 4 && !spikeDetected) {
          const baselineMag = Math.max(Math.abs(ema), 1e-4);
          if (item.val > ema + Math.max(0.35, baselineMag * 1.8)) {
            spikeDetected = true;
            anomalies.push({
              metric: key,
              step: item.step,
              epoch: item.epoch,
              kind: 'loss_spike',
              value: Number(item.val.toPrecision(5)),
              message: `${key} spiked to ${item.val.toPrecision(4)} (vs ~${ema.toPrecision(3)}) at step ${item.step}`,
            });
          }
        }
        ema = 0.85 * ema + 0.15 * item.val;
      }

      const sparkCount = 24;
      const sparkline: number[] = [];
      if (valid.length <= sparkCount) {
        for (const v of valid) sparkline.push(Number(v.val.toPrecision(5)));
      } else {
        for (let i = 0; i < sparkCount; i++) {
          const idx = Math.min(valid.length - 1, Math.round((i * (valid.length - 1)) / (sparkCount - 1)));
          sparkline.push(Number(valid[idx].val.toPrecision(5)));
        }
      }

      out[key] = {
        key,
        direction,
        last: valid[valid.length - 1].val,
        best,
        bestStep,
        bestEpoch,
        min,
        max,
        count: valid.length,
        hasAnomaly: nonFiniteSet.has(key) || spikeDetected,
        sparkline,
      };
    }

    return out;
  }

  private parseDelimitedMetrics(
    filePath: string,
    delimiter: string,
    mergePoint: (
      step: number,
      epoch: number | null,
      wallTimeSec: number | null,
      values: Record<string, number | null>,
      nonFiniteKeys?: string[],
    ) => void,
  ): { durationSec: number | null; hasExplicitStep: boolean } {
    let content: string;
    try {
      content = this.readUtf8NoBom(filePath);
    } catch {
      return { durationSec: null, hasExplicitStep: false };
    }

    const lines = content
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length > 0 && !l.startsWith('#'));
    if (lines.length < 2) return { durationSec: null, hasExplicitStep: false };

    const headers = this.splitCsvLine(lines[0], delimiter).map((h) => h.trim());
    let stepIdx = -1;
    let epochIdx = -1;
    let timeIdx = -1;

    headers.forEach((h, idx) => {
      const lower = h.toLowerCase();
      if (stepIdx === -1 && STEP_ALIASES.has(lower)) stepIdx = idx;
      else if (epochIdx === -1 && EPOCH_ALIASES.has(lower)) epochIdx = idx;
      else if (timeIdx === -1 && TIME_ALIASES.has(lower)) timeIdx = idx;
    });

    const hasExplicitStep = stepIdx >= 0;
    let firstRawTime: number | null = null;
    let lastRelTime: number | null = null;

    for (let rowIdx = 1; rowIdx < lines.length; rowIdx++) {
      const cols = this.splitCsvLine(lines[rowIdx], delimiter);
      if (cols.length < 2) continue;

      let epoch: number | null = null;
      if (epochIdx >= 0 && epochIdx < cols.length) {
        const ep = Number(cols[epochIdx].trim());
        if (Number.isFinite(ep)) epoch = ep;
      }

      let step = rowIdx;
      if (stepIdx >= 0 && stepIdx < cols.length) {
        const st = Number(cols[stepIdx].trim());
        if (Number.isFinite(st)) step = st;
      } else if (epoch !== null) {
        step = epoch;
      }

      let wallTimeSec: number | null = null;
      if (timeIdx >= 0 && timeIdx < cols.length) {
        const rawT = Number(cols[timeIdx].trim());
        if (Number.isFinite(rawT)) {
          if (firstRawTime === null) firstRawTime = rawT;
          // Convert Unix epoch seconds to relative seconds
          wallTimeSec = rawT > 1_000_000_000 ? Math.max(0, rawT - firstRawTime) : rawT;
          lastRelTime = wallTimeSec;
        }
      }

      const values: Record<string, number | null> = {};
      const nonFinite: string[] = [];

      for (let c = 0; c < headers.length && c < cols.length; c++) {
        if (c === stepIdx || c === epochIdx || c === timeIdx) continue;
        const key = headers[c];
        if (!key) continue;
        const rawCell = cols[c].trim();
        if (!rawCell) continue;

        if (/^[+-]?(nan|inf|infinity)$/i.test(rawCell)) {
          values[key] = null;
          nonFinite.push(key);
        } else {
          const num = Number(rawCell);
          if (Number.isFinite(num)) {
            values[key] = num;
          }
        }
      }

      if (Object.keys(values).length > 0) {
        mergePoint(step, epoch, wallTimeSec, values, nonFinite);
      }
    }

    return { durationSec: lastRelTime, hasExplicitStep };
  }

  private splitCsvLine(line: string, delimiter: string): string[] {
    if (!line.includes('"')) {
      return line.split(delimiter);
    }
    const result: string[] = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        inQuotes = !inQuotes;
      } else if (ch === delimiter && !inQuotes) {
        result.push(current);
        current = '';
      } else {
        current += ch;
      }
    }
    result.push(current);
    return result;
  }

  private parseHfTrainerState(
    filePath: string,
    mergePoint: (
      step: number,
      epoch: number | null,
      wallTimeSec: number | null,
      values: Record<string, number | null>,
      nonFiniteKeys?: string[],
    ) => void,
    hparams: Record<string, ScalarPrimitive>,
  ): boolean {
    let hasExplicitStep = false;
    try {
      const state = JSON.parse(this.readUtf8NoBom(filePath));
      if (typeof state.train_batch_size === 'number' && hparams.batch_size === undefined) {
        hparams.batch_size = state.train_batch_size;
      }
      if (typeof state.num_train_epochs === 'number' && hparams.epochs === undefined) {
        hparams.epochs = state.num_train_epochs;
      }
      if (!Array.isArray(state.log_history)) return false;

      for (let i = 0; i < state.log_history.length; i++) {
        const entry = state.log_history[i];
        if (!entry || typeof entry !== 'object') continue;
        if (typeof entry.step === 'number') hasExplicitStep = true;
        const step = typeof entry.step === 'number' ? entry.step : i + 1;
        const epoch = typeof entry.epoch === 'number' ? Math.round(entry.epoch * 100) / 100 : null;
        const values: Record<string, number | null> = {};
        const nonFinite: string[] = [];
        for (const [k, v] of Object.entries(entry)) {
          if (k === 'step' || k === 'epoch' || k === 'total_flos') continue;
          if (typeof v === 'number') {
            if (Number.isFinite(v)) values[k] = v;
            else {
              values[k] = null;
              nonFinite.push(k);
            }
          } else if (typeof v === 'string' && /^[+-]?(nan|inf|infinity)$/i.test(v.trim())) {
            values[k] = null;
            nonFinite.push(k);
          }
        }
        if (Object.keys(values).length > 0) {
          mergePoint(step, epoch, null, values, nonFinite);
        }
      }
    } catch {
      // ignore
    }
    return hasExplicitStep;
  }

  private parseJsonLinesMetrics(
    filePath: string,
    mergePoint: (
      step: number,
      epoch: number | null,
      wallTimeSec: number | null,
      values: Record<string, number | null>,
      nonFiniteKeys?: string[],
    ) => void,
  ): boolean {
    let content: string;
    try {
      content = this.readUtf8NoBom(filePath);
    } catch {
      return false;
    }

    let hasExplicitStep = false;
    let firstRawTime: number | null = null;
    const lines = content.split(/\r?\n/).filter((l) => l.trim().startsWith('{'));
    for (let idx = 0; idx < lines.length; idx++) {
      try {
        // Support NaN/Infinity tokens often emitted by Python json.dumps
        const sanitized = lines[idx].replace(/:\s*(-?Infinity|NaN)\b/g, ': "$1"');
        const obj = JSON.parse(sanitized);
        if (!obj || typeof obj !== 'object') continue;

        let step = idx + 1;
        for (const alias of STEP_ALIASES) {
          if (typeof obj[alias] === 'number' && Number.isFinite(obj[alias])) {
            step = obj[alias];
            hasExplicitStep = true;
            break;
          }
        }
        let epoch: number | null = null;
        for (const alias of EPOCH_ALIASES) {
          if (typeof obj[alias] === 'number' && Number.isFinite(obj[alias])) {
            epoch = obj[alias];
            break;
          }
        }
        let wallTimeSec: number | null = null;
        for (const alias of TIME_ALIASES) {
          if (typeof obj[alias] === 'number' && Number.isFinite(obj[alias])) {
            const rawT = obj[alias] as number;
            if (firstRawTime === null) firstRawTime = rawT;
            wallTimeSec = rawT > 1_000_000_000 ? Math.max(0, rawT - firstRawTime) : rawT;
            break;
          }
        }

        const values: Record<string, number | null> = {};
        const nonFinite: string[] = [];
        for (const [k, v] of Object.entries(obj)) {
          const lower = k.toLowerCase();
          if (STEP_ALIASES.has(lower) || EPOCH_ALIASES.has(lower) || TIME_ALIASES.has(lower) || lower === 'mode') {
            continue;
          }
          if (typeof v === 'number') {
            if (Number.isFinite(v)) values[k] = v;
            else {
              values[k] = null;
              nonFinite.push(k);
            }
          } else if (typeof v === 'string' && /^[+-]?(nan|inf|infinity)$/i.test(v.trim())) {
            values[k] = null;
            nonFinite.push(k);
          }
        }

        if (Object.keys(values).length > 0) {
          mergePoint(step, epoch, wallTimeSec, values, nonFinite);
        }
      } catch {
        // skip malformed line
      }
    }
    return hasExplicitStep;
  }

  private extractConfigFile(filePath: string, out: Record<string, ScalarPrimitive>): void {
    try {
      const text = this.readUtf8NoBom(filePath);
      const parsed = filePath.endsWith('.json') ? JSON.parse(text) : YAML.parse(text);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        this.flattenHparams(parsed, '', out);
      }
    } catch {
      // ignore invalid config
    }
  }

  private ingestObjectHistoryArray(
    arr: unknown[],
    stepOffset: number,
    mergePoint: (
      step: number,
      epoch: number | null,
      wallTimeSec: number | null,
      values: Record<string, number | null>,
      nonFiniteKeys?: string[],
    ) => void,
    wallOffset = 0,
  ): { maxStep: number; maxWall: number | null; hasExplicitStep: boolean } {
    let maxStep = stepOffset;
    let maxWall: number | null = null;
    let hasExplicitStep = false;

    for (let idx = 0; idx < arr.length; idx++) {
      const row = arr[idx];
      if (!row || typeof row !== 'object' || Array.isArray(row)) continue;
      const obj = row as Record<string, unknown>;

      let epoch: number | null = null;
      for (const alias of EPOCH_ALIASES) {
        if (typeof obj[alias] === 'number' && Number.isFinite(obj[alias])) {
          epoch = obj[alias] as number;
          break;
        }
      }

      let rawStep: number | null = null;
      for (const alias of STEP_ALIASES) {
        if (typeof obj[alias] === 'number' && Number.isFinite(obj[alias])) {
          rawStep = obj[alias] as number;
          hasExplicitStep = true;
          break;
        }
      }

      const step = stepOffset + (rawStep !== null ? rawStep : epoch !== null ? epoch : idx + 1);
      if (step > maxStep) maxStep = step;

      let wallTimeSec: number | null = null;
      for (const alias of TIME_ALIASES) {
        if (typeof obj[alias] === 'number' && Number.isFinite(obj[alias])) {
          wallTimeSec = wallOffset + (obj[alias] as number);
          if (maxWall === null || wallTimeSec > maxWall) maxWall = wallTimeSec;
          break;
        }
      }

      const values: Record<string, number | null> = {};
      const nonFinite: string[] = [];
      for (const [k, v] of Object.entries(obj)) {
        const lower = k.toLowerCase();
        if (STEP_ALIASES.has(lower) || EPOCH_ALIASES.has(lower) || TIME_ALIASES.has(lower) || lower === 'mode') {
          continue;
        }
        if (typeof v === 'number') {
          if (Number.isFinite(v)) values[k] = v;
          else {
            values[k] = null;
            nonFinite.push(k);
          }
        } else if (typeof v === 'string' && /^[+-]?(nan|inf|infinity)$/i.test(v.trim())) {
          values[k] = null;
          nonFinite.push(k);
        }
      }

      if (Object.keys(values).length > 0) {
        mergePoint(step, epoch, wallTimeSec, values, nonFinite);
      }
    }

    return { maxStep, maxWall, hasExplicitStep };
  }

  private parseTrainingSummaryJson(
    tsObj: Record<string, unknown>,
    mergePoint: (
      step: number,
      epoch: number | null,
      wallTimeSec: number | null,
      values: Record<string, number | null>,
      nonFiniteKeys?: string[],
    ) => void,
    hparams: Record<string, ScalarPrimitive>,
  ): { durationSec: number | null; hasExplicitStep: boolean } {
    let totalDuration = 0;
    let hasDuration = false;
    let maxSeenStep = 0;
    let wallOffset = 0;
    let hasExplicitStep = false;

    if (Array.isArray(tsObj.history) && tsObj.history.length > 0) {
      const res = this.ingestObjectHistoryArray(tsObj.history, 0, mergePoint, 0);
      maxSeenStep = res.maxStep;
      if (res.hasExplicitStep) hasExplicitStep = true;
      if (res.maxWall !== null) wallOffset = res.maxWall;
    }

    for (const [phaseKey, phaseVal] of Object.entries(tsObj)) {
      if (!phaseVal || typeof phaseVal !== 'object' || Array.isArray(phaseVal)) continue;
      const pObj = phaseVal as Record<string, unknown>;

      if (typeof pObj.elapsed_seconds === 'number' && Number.isFinite(pObj.elapsed_seconds)) {
        totalDuration += pObj.elapsed_seconds;
        hasDuration = true;
      }

      // Extract compact phase hyperparameters (skip hashes and counters)
      for (const [pk, pv] of Object.entries(pObj)) {
        if (
          pk === 'history' ||
          pk === 'elapsed_seconds' ||
          pk === 'best_step' ||
          pk.startsWith('best_') ||
          pk.endsWith('sha256') ||
          pk.endsWith('_sha')
        ) {
          continue;
        }
        const fullKey = `${phaseKey}.${pk}`;
        if (hparams[fullKey] === undefined) {
          if (typeof pv === 'boolean' || typeof pv === 'number') {
            hparams[fullKey] = pv;
          } else if (typeof pv === 'string' && pv.length <= 48 && !/^[0-9a-f]{32,}$/i.test(pv)) {
            hparams[fullKey] = pv;
          }
        }
      }

      if (Array.isArray(pObj.history) && pObj.history.length > 0) {
        const firstRow = pObj.history[0];
        let firstRawStep = 1;
        if (firstRow && typeof firstRow === 'object' && !Array.isArray(firstRow)) {
          const fr = firstRow as Record<string, unknown>;
          for (const alias of STEP_ALIASES) {
            if (typeof fr[alias] === 'number' && Number.isFinite(fr[alias])) {
              firstRawStep = fr[alias] as number;
              break;
            }
          }
        }
        const offset = maxSeenStep > 0 && firstRawStep <= maxSeenStep ? maxSeenStep : 0;
        const res = this.ingestObjectHistoryArray(pObj.history, offset, mergePoint, wallOffset);
        if (res.hasExplicitStep) hasExplicitStep = true;
        if (res.maxStep > maxSeenStep) maxSeenStep = res.maxStep;
        if (typeof pObj.elapsed_seconds === 'number') {
          wallOffset += pObj.elapsed_seconds;
        } else if (res.maxWall !== null) {
          wallOffset = res.maxWall;
        }
      }
    }

    return { durationSec: hasDuration ? Math.round(totalDuration) : null, hasExplicitStep };
  }

  private parseValidationJson(
    valObj: Record<string, unknown>,
    pointMap: Map<number, SeriesPoint>,
    mergePoint: (
      step: number,
      epoch: number | null,
      wallTimeSec: number | null,
      values: Record<string, number | null>,
      nonFiniteKeys?: string[],
    ) => void,
    hparams: Record<string, ScalarPrimitive>,
  ): void {
    for (const key of ['family', 'feature_set']) {
      if (typeof valObj[key] === 'string' && hparams[key] === undefined) {
        hparams[key] = valObj[key] as string;
      }
    }
    for (const cfgKey of ['regression_parameters', 'model_config', 'options']) {
      const sub = valObj[cfgKey];
      if (sub && typeof sub === 'object' && !Array.isArray(sub)) {
        this.flattenHparams(sub as Record<string, unknown>, '', hparams);
      }
    }

    const summaryValues: Record<string, number> = {};
    for (const [k, v] of Object.entries(valObj)) {
      if (!k.toLowerCase().includes('metrics') || !v || typeof v !== 'object' || Array.isArray(v)) continue;
      const prefix = k.replace(/^validation_/, 'val_').replace(/_metrics$/i, '');
      for (const [mk, mv] of Object.entries(v as Record<string, unknown>)) {
        if (mk === 'n' || mk === 'count') continue;
        if (typeof mv === 'number' && Number.isFinite(mv)) {
          summaryValues[`${prefix}/${mk}`] = mv;
        }
      }
    }

    if (Object.keys(summaryValues).length > 0) {
      let targetStep = 1;
      let targetEpoch: number | null =
        typeof valObj.best_epoch === 'number'
          ? valObj.best_epoch
          : typeof valObj.epochs_run === 'number'
            ? valObj.epochs_run
            : null;
      let targetWall: number | null = null;

      if (pointMap.size > 0) {
        let maxPoint: SeriesPoint | null = null;
        for (const p of pointMap.values()) {
          if (!maxPoint || p.step > maxPoint.step) maxPoint = p;
        }
        if (maxPoint) {
          targetStep = maxPoint.step;
          targetEpoch = maxPoint.epoch ?? targetEpoch;
          targetWall = maxPoint.wallTimeSec;
        }
      }

      mergePoint(targetStep, targetEpoch, targetWall, summaryValues);
    }
  }

  private flattenHparams(obj: Record<string, unknown>, prefix: string, out: Record<string, ScalarPrimitive>, depth = 0): void {
    if (depth > 2) return;
    const keys = Object.keys(obj);
    if (keys.length > 80) return; // Skip giant label maps or vocab dicts

    for (const k of keys) {
      const lowerKey = k.toLowerCase();
      if (
        k.startsWith('_') ||
        IGNORED_HPARAM_KEYS.has(lowerKey) ||
        lowerKey.endsWith('sha256') ||
        lowerKey.endsWith('_sha')
      ) {
        continue;
      }
      const fullKey = prefix ? `${prefix}.${k}` : k;
      const val = obj[k];
      if (val === null || typeof val === 'boolean' || typeof val === 'number') {
        out[fullKey] = val;
      } else if (typeof val === 'string') {
        if (val.length <= 64 && !val.includes('/') && !val.includes('\\') && !/^[0-9a-f]{32,}$/i.test(val)) {
          out[fullKey] = val;
        }
      } else if (Array.isArray(val) && val.length <= 6 && val.every((x) => typeof x === 'number' || typeof x === 'string')) {
        out[fullKey] = `[${val.join(', ')}]`;
      } else if (val && typeof val === 'object' && !Array.isArray(val)) {
        this.flattenHparams(val as Record<string, unknown>, fullKey, out, depth + 1);
      }
    }
  }

  private extractCliHparams(tokens: string[], out: Record<string, ScalarPrimitive>): void {
    for (let i = 0; i < tokens.length; i++) {
      const tok = tokens[i];
      if (!tok.startsWith('--')) continue;
      const stripped = tok.slice(2);
      let key = stripped;
      let rawVal: string | boolean = true;

      if (stripped.includes('=')) {
        const eqIdx = stripped.indexOf('=');
        key = stripped.slice(0, eqIdx);
        rawVal = stripped.slice(eqIdx + 1);
      } else if (i + 1 < tokens.length && !tokens[i + 1].startsWith('-')) {
        rawVal = tokens[i + 1];
        i++;
      }

      const normKey = key.replace(/-/g, '_');
      if (IGNORED_HPARAM_KEYS.has(normKey.toLowerCase()) || out[normKey] !== undefined) continue;

      if (typeof rawVal === 'boolean') {
        out[normKey] = rawVal;
      } else if (rawVal === 'true' || rawVal === 'True') {
        out[normKey] = true;
      } else if (rawVal === 'false' || rawVal === 'False') {
        out[normKey] = false;
      } else {
        const num = Number(rawVal);
        if (rawVal.trim() !== '' && Number.isFinite(num)) {
          out[normKey] = num;
        } else if (rawVal.length <= 48 && !rawVal.includes('/') && !rawVal.includes('\\')) {
          out[normKey] = rawVal;
        }
      }
    }
  }

  private collectArtifacts(
    runRoot: string,
    dir: string,
    depth: number,
    images: ArtifactInfo[],
    checkpoints: ArtifactInfo[],
    onLog: (lf: ArtifactInfo) => void,
  ): void {
    if (depth > 2) return;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }

    for (const ent of entries) {
      const full = path.join(dir, ent.name);
      if (ent.isFile()) {
        const ext = path.extname(ent.name).toLowerCase();
        const lower = ent.name.toLowerCase();
        try {
          const st = fs.statSync(full);
          const relPath = path.relative(runRoot, full).replace(/\\/g, '/');
          if (IMAGE_EXTS.has(ext)) {
            images.push({
              name: ent.name,
              relPath,
              absPath: full,
              kind: 'image',
              sizeBytes: st.size,
              mtimeMs: st.mtimeMs,
            });
          } else if (CKPT_EXTS.has(ext) || (lower.endsWith('.bin') && lower.includes('model'))) {
            checkpoints.push({
              name: ent.name,
              relPath,
              absPath: full,
              kind: 'checkpoint',
              sizeBytes: st.size,
              mtimeMs: st.mtimeMs,
            });
          } else if (ext === '.log' || lower === 'output.txt' || lower === 'stdout.txt') {
            onLog({
              name: ent.name,
              relPath,
              absPath: full,
              kind: 'log',
              sizeBytes: st.size,
              mtimeMs: st.mtimeMs,
            });
          }
        } catch {
          // ignore
        }
      } else if (ent.isDirectory() && !IGNORED_DIRS.has(ent.name) && !ent.name.startsWith('.')) {
        if (
          ['plots', 'vis', 'figures', 'images', 'samples', 'checkpoints', 'weights', 'training'].includes(
            ent.name.toLowerCase(),
          ) ||
          /^checkpoint-\d+$/i.test(ent.name)
        ) {
          this.collectArtifacts(runRoot, full, depth + 1, images, checkpoints, onLog);
        }
      }
    }

    images.sort((a, b) => a.relPath.localeCompare(b.relPath));
    checkpoints.sort((a, b) => b.sizeBytes - a.sizeBytes);
  }

  private downsamplePoints(points: SeriesPoint[], maxPoints: number): SeriesPoint[] {
    if (points.length <= maxPoints) return points;
    const result: SeriesPoint[] = [points[0]];
    const bucketSize = (points.length - 2) / (maxPoints - 2);

    for (let i = 0; i < maxPoints - 2; i++) {
      const start = Math.floor(1 + i * bucketSize);
      const end = Math.min(points.length - 1, Math.floor(1 + (i + 1) * bucketSize));
      // Always prioritize keeping points with anomalies (NaN/Inf)
      let chosen = points[start];
      for (let j = start; j < end; j++) {
        if (points[j].nonFinite && points[j].nonFinite!.length > 0) {
          chosen = points[j];
          break;
        }
      }
      result.push(chosen);
    }

    result.push(points[points.length - 1]);
    return result;
  }

  private readLogTail(logPath: string, maxLines: number): string {
    try {
      const stat = fs.statSync(logPath);
      const readSize = Math.min(stat.size, 32 * 1024);
      const fd = fs.openSync(logPath, 'r');
      try {
        const buf = Buffer.allocUnsafe(readSize);
        fs.readSync(fd, buf, 0, readSize, Math.max(0, stat.size - readSize));
        const lines = buf.toString('utf8').split(/\r?\n/);
        return lines.slice(-maxLines).join('\n').trim();
      } finally {
        fs.closeSync(fd);
      }
    } catch {
      return '';
    }
  }
}
