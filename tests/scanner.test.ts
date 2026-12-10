import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ExperimentScanner } from '../src/server/scanner';
import { PreferencesStore } from '../src/server/store';

const demoRoot = path.resolve(__dirname, '..', 'examples', 'demo_runs');

describe('ExperimentScanner multi-format & tfevents integration', () => {
  it('discovers all 4 demo runs across CSV, JSONL, YAML, and binary TensorBoard tfevents', () => {
    const scanner = new ExperimentScanner();
    const res = scanner.scanWorkspace(demoRoot);

    expect(res.runs.length).toBe(4);
    const byName = Object.fromEntries(res.runs.map((r) => [r.name, r]));

    // 1. Baseline CSV run
    expect(byName.exp01_resnet50_baseline.status).toBe('succeeded');
    expect(byName.exp01_resnet50_baseline.hparams.backbone).toBe('resnet50');
    expect(byName.exp01_resnet50_baseline.metrics['val/mIoU'].direction).toBe('max');
    expect(byName.exp01_resnet50_baseline.metrics['train/loss'].direction).toBe('min');

    // 2. Best ConvNeXt run beats baseline mIoU
    expect(byName.exp02_convnext_cosine_best.metrics['val/mIoU'].best).toBeGreaterThan(
      byName.exp01_resnet50_baseline.metrics['val/mIoU'].best,
    );

    // 3. Binary TensorBoard tfevents run decoded without Python
    const tbRun = byName.exp03_swin_tfevents_overfit;
    expect(tbRun.formats).toContain('tensorboard');
    expect(tbRun.totalSteps).toBe(2000);
    expect(tbRun.metrics['val/mIoU'].count).toBe(40);
    expect(tbRun.anomalies.some((a) => a.kind === 'loss_spike')).toBe(true);

    // 4. JSONL NaN crash run detected with log tail
    const nanRun = byName.exp04_fp16_unscaled_nan;
    expect(nanRun.status).toBe('failed');
    expect(nanRun.anomalies.some((a) => a.kind === 'nan_or_inf')).toBe(true);
    const series = scanner.getRunSeries(demoRoot, nanRun.id);
    expect(series?.logTail).toContain('Non-finite loss nan');

    // 5. Varying hyperparameters diff includes backbone & lr
    expect(res.diffHparamKeys).toContain('backbone');
    expect(res.diffHparamKeys).toContain('lr');

    // 6. Reclaimable intermediate checkpoints calculated accurately
    expect(res.totalCheckpointBytes).toBeGreaterThan(0);
    expect(res.totalReclaimableBytes).toBeGreaterThan(0);
    expect(res.totalReclaimableBytes).toBeLessThan(res.totalCheckpointBytes);
  });

  it('discovers flat multi-CSV files in the same directory as independent runs', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rt-flat-csv-'));
    try {
      fs.writeFileSync(
        path.join(tmpDir, 'run_a.csv'),
        'step,epoch,train/loss,val/acc\n10,1,0.92,0.61\n20,2,0.54,0.78\n',
      );
      fs.writeFileSync(
        path.join(tmpDir, 'run_b.csv'),
        'step,epoch,train/loss,val/acc\n10,1,0.85,0.66\n20,2,0.41,0.84\n',
      );
      fs.writeFileSync(path.join(tmpDir, 'run_b.yaml'), 'lr: 0.0005\nbackbone: convnext\n');

      const scanner = new ExperimentScanner();
      const res = scanner.scanWorkspace(tmpDir);

      expect(res.runs.length).toBe(2);
      const byName = Object.fromEntries(res.runs.map((r) => [r.name, r]));
      expect(byName.run_a.id).toBe('file:run_a.csv');
      expect(byName.run_b.id).toBe('file:run_b.csv');
      expect(byName.run_b.hparams.backbone).toBe('convnext');
      expect(byName.run_b.metrics['val/acc'].best).toBeCloseTo(0.84, 4);

      const sA = scanner.getRunSeries(tmpDir, byName.run_a.id);
      const sB = scanner.getRunSeries(tmpDir, byName.run_b.id);
      expect(sA?.points.length).toBe(2);
      expect(sB?.points[1].values['val/acc']).toBeCloseTo(0.84, 4);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('parses history.json + metadata.json + validation.json + .npz checkpoints including empty history fallback', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rt-citrus-'));
    try {
      // Run A: iterative neural model with history.json + validation.json + metadata.json
      const runA = path.join(tmpDir, 'citrus_res_mlp');
      fs.mkdirSync(runA, { recursive: true });
      fs.writeFileSync(
        path.join(runA, 'metadata.json'),
        JSON.stringify({
          family: 'res_mlp',
          source_data_sha256: 'f2544c8e091da3119a7a459f2685232dde92e46163bba30b3b6664083e43eacd',
          options: { lr: 0.01, batch_size: 32 },
        }),
      );
      fs.writeFileSync(
        path.join(runA, 'history.json'),
        JSON.stringify([
          { epoch: 1, train_normalized_MSE: 0.735, validation_normalized_MSE: 1.13, lr: 0.01 },
          { epoch: 2, train_normalized_MSE: 0.701, validation_normalized_MSE: 1.09, lr: 0.008 },
        ]),
      );
      fs.writeFileSync(
        path.join(runA, 'validation.json'),
        JSON.stringify({
          family: 'res_mlp',
          feature_set: 'ratios_cal',
          validation_fruit_metrics: { n: 27, RMSE: 0.831, MAE: 0.641, R2: 0.039 },
        }),
      );
      fs.writeFileSync(path.join(runA, 'model.pt'), Buffer.alloc(2048));

      // Run B: traditional GBR/SVR model with empty history.json + validation.json + model.npz
      const runB = path.join(tmpDir, 'citrus_gbr_svr');
      fs.mkdirSync(runB, { recursive: true });
      fs.writeFileSync(path.join(runB, 'history.json'), '[]');
      fs.writeFileSync(
        path.join(runB, 'validation.json'),
        JSON.stringify({
          family: 'gbr_svr',
          feature_set: 'ratios_cal',
          regression_parameters: { C: 0.25, n_estimators: 200 },
          validation_fruit_metrics: { n: 27, RMSE: 0.807, MAE: 0.628, R2: 0.094 },
        }),
      );
      fs.writeFileSync(path.join(runB, 'model.npz'), Buffer.alloc(4096));

      const scanner = new ExperimentScanner();
      const res = scanner.scanWorkspace(tmpDir);
      expect(res.runs.length).toBe(2);

      const byName = Object.fromEntries(res.runs.map((r) => [r.name, r]));
      expect(byName.citrus_res_mlp.totalSteps).toBe(2);
      expect(byName.citrus_res_mlp.availableAxes).toEqual({ step: false, epoch: true, time: false });
      expect(byName.citrus_res_mlp.metrics['validation_normalized_MSE'].best).toBeCloseTo(1.09, 3);
      expect(byName.citrus_res_mlp.metrics['val_fruit/RMSE'].best).toBeCloseTo(0.831, 3);
      expect(byName.citrus_res_mlp.hparams.source_data_sha256).toBeUndefined();

      expect(byName.citrus_gbr_svr.availableAxes).toEqual({ step: false, epoch: false, time: false });
      expect(byName.citrus_gbr_svr.metrics['val_fruit/RMSE'].direction).toBe('min');
      expect(byName.citrus_gbr_svr.metrics['val_fruit/RMSE'].best).toBeCloseTo(0.807, 3);
      expect(byName.citrus_gbr_svr.metrics['val_fruit/R2'].direction).toBe('max');
      expect(byName.citrus_gbr_svr.totalCheckpointBytes).toBe(4096);

      const catByKey = Object.fromEntries(res.metricCatalog.map((m) => [m.key, m]));
      expect(catByKey['validation_normalized_MSE'].isSeries).toBe(true);
      expect(catByKey['val_fruit/RMSE'].isSeries).toBe(false);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('parses multi-phase training_summary.json without splitting training/evaluation subdirs', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rt-multispectral-'));
    try {
      const runDir = path.join(tmpDir, 'ASCmKAN_Native');
      fs.mkdirSync(path.join(runDir, 'training'), { recursive: true });
      fs.mkdirSync(path.join(runDir, 'evaluation', 'confirmation'), { recursive: true });

      fs.writeFileSync(path.join(runDir, 'status.json'), JSON.stringify({ phase: 'training_complete' }));
      fs.writeFileSync(path.join(runDir, 'training', 'status.json'), JSON.stringify({ step: 768 }));
      fs.writeFileSync(path.join(runDir, 'training', 'best_p1.pt'), Buffer.alloc(3000));
      fs.writeFileSync(path.join(runDir, 'evaluation', 'confirmation', 'summary.json'), JSON.stringify({ rows: 912 }));
      fs.writeFileSync(
        path.join(runDir, 'training_summary.json'),
        JSON.stringify({
          phase1: {
            elapsed_seconds: 1200,
            unique_train_rows: 74562,
            best_sha256: 'ea31fd783a139d4294c10ad670294366cd35a882b46abcee0cd73b376734c97c',
            history: [
              { step: 1000, epoch: 0.5, train_loss: 0.029, dev512_de00: 2.81, dev512_psnr: 42.7, seconds: 600 },
              { step: 2000, epoch: 1.0, train_loss: 0.019, dev512_de00: 2.44, dev512_psnr: 44.2, seconds: 1200 },
            ],
          },
          phase2: {
            mode: 'as',
            elapsed_seconds: 600,
            history: [
              { step: 200, mean_loss: 0.017, lr: 0.00018, seconds: 300 },
              { step: 400, mean_loss: 0.016, lr: 0.00001, seconds: 600 },
            ],
          },
        }),
      );

      const scanner = new ExperimentScanner();
      const res = scanner.scanWorkspace(tmpDir);
      // Subfolders training/ and evaluation/ must NOT be split into separate runs
      expect(res.runs.length).toBe(1);
      const run = res.runs[0];
      expect(run.name).toBe('ASCmKAN_Native');
      expect(run.status).toBe('succeeded');
      expect(run.durationSec).toBe(1800);
      expect(run.totalSteps).toBe(2400);
      expect(run.availableAxes).toEqual({ step: true, epoch: true, time: true });
      expect(run.metrics['dev512_de00'].direction).toBe('min');
      expect(run.metrics['dev512_de00'].best).toBeCloseTo(2.44, 3);
      expect(run.metrics['dev512_psnr'].direction).toBe('max');
      expect(run.totalCheckpointBytes).toBe(3000);

      const s = scanner.getRunSeries(tmpDir, run.id);
      expect(s?.points[2].wallTimeSec).toBe(1500);
      expect(s?.points[3].wallTimeSec).toBe(1800);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('strips UTF-8 BOM from CSV/JSONL headers and configs cleanly', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rt-bom-'));
    try {
      const runDir = path.join(tmpDir, 'bom_run');
      fs.mkdirSync(runDir, { recursive: true });
      fs.writeFileSync(path.join(runDir, 'metrics.csv'), '\uFEFFstep,epoch,train/loss,val/acc\n10,1,0.8,0.65\n20,2,0.4,0.82\n', 'utf8');
      fs.writeFileSync(path.join(runDir, 'config.json'), '\uFEFF{"lr": 0.001, "optimizer": "adamw"}', 'utf8');

      const scanner = new ExperimentScanner();
      const res = scanner.scanWorkspace(tmpDir);
      expect(res.runs.length).toBe(1);
      const run = res.runs[0];
      expect(run.totalSteps).toBe(20);
      expect(run.maxEpoch).toBe(2);
      expect(run.availableAxes.step).toBe(true);
      expect(run.metrics['val/acc'].best).toBeCloseTo(0.82, 4);
      expect(run.hparams.optimizer).toBe('adamw');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('keeps the newest checkpoint as safe fallback and recognizes .onnx/.h5/.joblib formats', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rt-ckpt-safe-'));
    try {
      const runDir = path.join(tmpDir, 'exp_ckpts');
      fs.mkdirSync(runDir, { recursive: true });
      fs.writeFileSync(path.join(runDir, 'summary.json'), JSON.stringify({ R2: 0.91 }));

      const oldCkpt = path.join(runDir, 'epoch_05.pt');
      const newCkpt = path.join(runDir, 'epoch_10.onnx');
      const sklearnCkpt = path.join(runDir, 'model.joblib');
      fs.writeFileSync(oldCkpt, Buffer.alloc(1000));
      fs.writeFileSync(newCkpt, Buffer.alloc(2000));
      fs.writeFileSync(sklearnCkpt, Buffer.alloc(500));

      const nowSec = Date.now() / 1000;
      fs.utimesSync(oldCkpt, nowSec - 120, nowSec - 120);
      fs.utimesSync(sklearnCkpt, nowSec - 60, nowSec - 60);
      fs.utimesSync(newCkpt, nowSec - 5, nowSec - 5);

      const scanner = new ExperimentScanner();
      const res = scanner.scanWorkspace(tmpDir);
      expect(res.runs.length).toBe(1);
      const run = res.runs[0];
      expect(run.checkpoints.length).toBe(3);
      expect(run.totalCheckpointBytes).toBe(3500);
      // Must preserve newest checkpoint (epoch_10.onnx = 2000 bytes) instead of marking all reclaimable
      const byName = Object.fromEntries(run.checkpoints.map((c) => [c.name, c]));
      expect(byName['epoch_10.onnx'].isKeepCandidate).toBe(true);
      expect(byName['epoch_05.pt'].isKeepCandidate).toBe(false);
      expect(run.reclaimableCheckpointBytes).toBe(1500);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('evicts cached entries on forceRefresh and tracks nested training/status.json updates', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rt-refresh-'));
    try {
      const runDir = path.join(tmpDir, 'run_nested');
      fs.mkdirSync(path.join(runDir, 'training'), { recursive: true });
      fs.writeFileSync(path.join(runDir, 'metrics.csv'), 'step,loss\n1,1.0\n2,0.8\n');
      fs.writeFileSync(path.join(runDir, 'training', 'status.json'), JSON.stringify({ step: 2 }));

      const scanner = new ExperimentScanner();
      const first = scanner.scanWorkspace(tmpDir);
      expect(first.runs[0].metrics.loss.best).toBeCloseTo(0.8, 4);

      fs.writeFileSync(path.join(runDir, 'metrics.csv'), 'step,loss\n1,1.0\n2,0.8\n3,0.45\n');
      const refreshed = scanner.scanWorkspace(tmpDir, 4, true);
      expect(refreshed.runs[0].totalSteps).toBe(3);
      expect(refreshed.runs[0].metrics.loss.best).toBeCloseTo(0.45, 4);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('strips UTF-8 BOM from status.json / validation.json and collects inspectable summary files in configFiles', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rt-bom-json-files-'));
    try {
      const runDir = path.join(tmpDir, 'citrus_bom');
      fs.mkdirSync(runDir, { recursive: true });
      fs.writeFileSync(
        path.join(runDir, 'metadata.json'),
        '\uFEFF' + JSON.stringify({ family: 'res_mlp', options: { lr: 0.005 } }),
        'utf8',
      );
      fs.writeFileSync(
        path.join(runDir, 'status.json'),
        '\uFEFF' + JSON.stringify({ status: 'succeeded', elapsed_sec: 42 }),
        'utf8',
      );
      fs.writeFileSync(
        path.join(runDir, 'validation.json'),
        '\uFEFF' + JSON.stringify({ validation_fruit_metrics: { RMSE: 0.79, R2: 0.21 } }),
        'utf8',
      );
      fs.writeFileSync(
        path.join(runDir, 'training_summary.json'),
        '\uFEFF' + JSON.stringify({ history: [{ epoch: 1, train_loss: 0.5 }, { epoch: 2, train_loss: 0.3 }] }),
        'utf8',
      );

      const scanner = new ExperimentScanner();
      const res = scanner.scanWorkspace(tmpDir);
      expect(res.runs.length).toBe(1);
      const run = res.runs[0];
      expect(run.status).toBe('succeeded');
      expect(run.durationSec).toBe(42);
      expect(run.metrics['val_fruit/RMSE'].best).toBeCloseTo(0.79, 4);
      expect(run.metrics['train_loss'].best).toBeCloseTo(0.3, 4);
      expect(run.configFiles.map((c) => c.name)).toEqual([
        'metadata.json',
        'validation.json',
        'training_summary.json',
        'status.json',
      ]);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('deduplicates recentRoots and shares perRoot preferences across Windows case variants', () => {
    const tmpData = fs.mkdtempSync(path.join(os.tmpdir(), 'rt-prefs-store-'));
    try {
      const store = new PreferencesStore(tmpData);
      const upperRoot = path.join(tmpData, 'Outputs_Exp');
      const altCaseRoot =
        process.platform === 'win32'
          ? upperRoot.toLowerCase()
          : upperRoot;

      store.recordRootVisit(upperRoot, false);
      store.updateRootPreferences(upperRoot, { baselineRunId: 'exp_base', smoothing: 0.75 });
      store.recordRootVisit(altCaseRoot, false);

      expect(store.getRecentRoots().length).toBe(1);
      const prefs = store.getRootPreferences(altCaseRoot);
      expect(prefs.baselineRunId).toBe('exp_base');
      expect(prefs.smoothing).toBeCloseTo(0.75, 4);
    } finally {
      fs.rmSync(tmpData, { recursive: true, force: true });
    }
  });
});
