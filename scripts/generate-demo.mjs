import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const demoRoot = path.resolve(__dirname, '..', 'examples', 'demo_runs');

fs.rmSync(demoRoot, { recursive: true, force: true });
fs.mkdirSync(demoRoot, { recursive: true });

// Deterministic pseudo-random helper
let seed = 42;
function rand() {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return seed / 4294967296 - 0.5;
}

// Helper to encode a real TensorBoard TFRecord + Event Protobuf buffer
function encodeVarint(num) {
  let n = BigInt(num);
  if (n < 0n) n = BigInt.asUintN(64, n);
  const bytes = [];
  while (n >= 0x80n) {
    bytes.push(Number(n & 0x7fn) | 0x80);
    n >>= 7n;
  }
  bytes.push(Number(n));
  return Buffer.from(bytes);
}

function buildTfScalarRecord(wallTime, step, tag, floatVal) {
  const tagBytes = Buffer.from(tag, 'utf8');
  const floatBuf = Buffer.alloc(4);
  floatBuf.writeFloatLE(floatVal, 0);

  // Summary.Value: field 1 (tag, wire 2) + field 2 (simple_value, wire 5)
  const sumVal = Buffer.concat([
    Buffer.from([0x0a]),
    encodeVarint(tagBytes.length),
    tagBytes,
    Buffer.from([0x15]),
    floatBuf,
  ]);

  // Summary: field 1 (value, wire 2)
  const summary = Buffer.concat([
    Buffer.from([0x0a]),
    encodeVarint(sumVal.length),
    sumVal,
  ]);

  // Event: field 1 (wall_time, wire 1 double) + field 2 (step, wire 0) + field 5 (summary, wire 2)
  const wallBuf = Buffer.alloc(8);
  wallBuf.writeDoubleLE(wallTime, 0);

  const event = Buffer.concat([
    Buffer.from([0x09]),
    wallBuf,
    Buffer.from([0x10]),
    encodeVarint(step),
    Buffer.from([0x2a]),
    encodeVarint(summary.length),
    summary,
  ]);

  // TFRecord frame: uint64 length + uint32 crc(0) + data + uint32 crc(0)
  const header = Buffer.alloc(12);
  header.writeUInt32LE(event.length, 0);
  header.writeUInt32LE(0, 4);
  header.writeUInt32LE(0, 8);
  const footer = Buffer.alloc(4);
  return Buffer.concat([header, event, footer]);
}

function makeSampleSvg(title, subtitle, accentColor, qualityScore) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="360" height="180" viewBox="0 0 360 180">
  <rect width="360" height="180" fill="#0f172a"/>
  <text x="14" y="24" fill="#f8fafc" font-family="monospace" font-size="12" font-weight="bold">${title}</text>
  <text x="14" y="40" fill="#94a3b8" font-family="monospace" font-size="10">${subtitle}</text>
  <!-- Ground Truth tile -->
  <rect x="14" y="52" width="158" height="112" rx="6" fill="#1e293b" stroke="#334155"/>
  <text x="22" y="68" fill="#cbd5e1" font-family="monospace" font-size="10">Ground Truth Mask</text>
  <circle cx="68" cy="115" r="28" fill="#10b981" opacity="0.85"/>
  <rect x="108" y="88" width="44" height="52" rx="4" fill="#38bdf8" opacity="0.85"/>
  <!-- Prediction tile -->
  <rect x="188" y="52" width="158" height="112" rx="6" fill="#1e293b" stroke="${accentColor}"/>
  <text x="196" y="68" fill="${accentColor}" font-family="monospace" font-size="10">Pred (${qualityScore})</text>
  <circle cx="242" cy="115" r="${accentColor === '#10b981' ? 28 : 23}" fill="${accentColor}" opacity="0.82"/>
  <rect x="282" y="${accentColor === '#10b981' ? 88 : 94}" width="${accentColor === '#10b981' ? 44 : 38}" height="50" rx="4" fill="#38bdf8" opacity="0.78"/>
</svg>`;
}

// 1. Run 1: ResNet50 Baseline (CSV + YAML + status.json)
{
  const dir = path.join(demoRoot, 'exp01_resnet50_baseline');
  fs.mkdirSync(path.join(dir, 'plots'), { recursive: true });
  fs.writeFileSync(
    path.join(dir, 'config.yaml'),
    `backbone: resnet50\nlr: 0.001\noptimizer: AdamW\nscheduler: step\nbatch_size: 16\namp: bf16\nweight_decay: 0.01\n`,
  );
  fs.writeFileSync(
    path.join(dir, 'status.json'),
    JSON.stringify({ status: 'succeeded', exit_code: 0, elapsed_sec: 1420, started_at: '2026-12-06T10:00:00Z' }, null, 2),
  );
  const rows = ['step,epoch,elapsed_sec,train/loss,val/loss,val/mIoU,val/PSNR'];
  for (let ep = 1; ep <= 40; ep++) {
    const step = ep * 50;
    const t = ep / 40;
    const trLoss = 1.38 * Math.exp(-2.4 * t) + 0.24 + rand() * 0.035;
    const valLoss = 1.42 * Math.exp(-2.1 * t) + 0.29 + rand() * 0.03;
    const miou = 0.42 + 0.325 * (1 - Math.exp(-2.8 * t)) + rand() * 0.008;
    const psnr = 21.5 + 6.9 * (1 - Math.exp(-2.6 * t)) + rand() * 0.15;
    rows.push(`${step},${ep},${Math.round(ep * 35.5)},${trLoss.toFixed(4)},${valLoss.toFixed(4)},${miou.toFixed(4)},${psnr.toFixed(2)}`);
  }
  fs.writeFileSync(path.join(dir, 'metrics.csv'), rows.join('\n') + '\n');
  fs.writeFileSync(
    path.join(dir, 'plots', 'vis_samples.svg'),
    makeSampleSvg('exp01_resnet50_baseline', 'ResNet50 · StepLR · lr=1e-3', '#f59e0b', 'mIoU 0.745'),
  );
  fs.writeFileSync(path.join(dir, 'best.pt'), Buffer.alloc(4096, 1));
  fs.writeFileSync(path.join(dir, 'epoch_10.pt'), Buffer.alloc(4096, 2));
  fs.writeFileSync(path.join(dir, 'epoch_20.pt'), Buffer.alloc(4096, 3));
}

// 2. Run 2: ConvNeXt-Tiny + Cosine Annealing Best Run (CSV + YAML + status.json)
{
  const dir = path.join(demoRoot, 'exp02_convnext_cosine_best');
  fs.mkdirSync(path.join(dir, 'plots'), { recursive: true });
  fs.writeFileSync(
    path.join(dir, 'config.yaml'),
    `backbone: convnext_tiny\nlr: 0.0005\noptimizer: AdamW\nscheduler: cosine\nbatch_size: 16\namp: bf16\nweight_decay: 0.05\n`,
  );
  fs.writeFileSync(
    path.join(dir, 'status.json'),
    JSON.stringify({ status: 'succeeded', exit_code: 0, elapsed_sec: 1680, started_at: '2026-12-06T11:00:00Z' }, null, 2),
  );
  const rows = ['step,epoch,elapsed_sec,train/loss,val/loss,val/mIoU,val/PSNR'];
  for (let ep = 1; ep <= 40; ep++) {
    const step = ep * 50;
    const t = ep / 40;
    const trLoss = 1.32 * Math.exp(-3.1 * t) + 0.14 + rand() * 0.025;
    const valLoss = 1.35 * Math.exp(-2.9 * t) + 0.185 + rand() * 0.022;
    const miou = 0.45 + 0.372 * (1 - Math.exp(-3.3 * t)) + rand() * 0.006;
    const psnr = 22.2 + 9.15 * (1 - Math.exp(-3.1 * t)) + rand() * 0.12;
    rows.push(`${step},${ep},${Math.round(ep * 42)},${trLoss.toFixed(4)},${valLoss.toFixed(4)},${miou.toFixed(4)},${psnr.toFixed(2)}`);
  }
  fs.writeFileSync(path.join(dir, 'metrics.csv'), rows.join('\n') + '\n');
  fs.writeFileSync(
    path.join(dir, 'plots', 'vis_samples.svg'),
    makeSampleSvg('exp02_convnext_cosine_best', 'ConvNeXt-Tiny · Cosine · lr=5e-4', '#10b981', 'mIoU 0.822 ★'),
  );
  fs.writeFileSync(path.join(dir, 'best.pt'), Buffer.alloc(6144, 1));
  fs.writeFileSync(path.join(dir, 'last.pt'), Buffer.alloc(6144, 2));
}

// 3. Run 3: Swin-Tiny High LR Overfit + Spike (Native TensorBoard tfevents binary!)
{
  const dir = path.join(demoRoot, 'exp03_swin_tfevents_overfit');
  fs.mkdirSync(path.join(dir, 'plots'), { recursive: true });
  fs.writeFileSync(
    path.join(dir, 'hparams.yaml'),
    `backbone: swin_tiny\nlr: 0.003\noptimizer: SGD\nscheduler: poly\nbatch_size: 16\namp: bf16\nweight_decay: 0.0001\n`,
  );
  const t0 = 1765020000;
  const chunks = [];
  for (let ep = 1; ep <= 40; ep++) {
    const step = ep * 50;
    const wall = t0 + ep * 48;
    const t = ep / 40;
    const trLoss = 1.4 * Math.exp(-3.4 * t) + 0.11 + rand() * 0.03;
    // Overfitting after epoch 18 + loss spike at epoch 24
    let valLoss = 1.42 * Math.exp(-2.5 * Math.min(t, 0.45)) + 0.27 + (t > 0.45 ? (t - 0.45) * 0.65 : 0) + rand() * 0.03;
    if (ep === 24) valLoss = 2.85; // Spike!
    const miouPeak = 0.43 + 0.31 * (1 - Math.exp(-3.2 * Math.min(t, 0.45)));
    const miou = (t > 0.45 ? miouPeak - (t - 0.45) * 0.14 : miouPeak) + rand() * 0.009;
    const psnr = 21.8 + 6.4 * (1 - Math.exp(-2.8 * Math.min(t, 0.45))) - (t > 0.45 ? (t - 0.45) * 3.1 : 0);

    chunks.push(buildTfScalarRecord(wall, step, 'train/loss', trLoss));
    chunks.push(buildTfScalarRecord(wall, step, 'val/loss', valLoss));
    chunks.push(buildTfScalarRecord(wall, step, 'val/mIoU', miou));
    chunks.push(buildTfScalarRecord(wall, step, 'val/PSNR', psnr));
  }
  fs.writeFileSync(path.join(dir, 'events.out.tfevents.1765020000.demo'), Buffer.concat(chunks));
  fs.writeFileSync(
    path.join(dir, 'plots', 'vis_samples.svg'),
    makeSampleSvg('exp03_swin_tfevents_overfit', 'Swin-Tiny · TensorBoard · Overfit @ ep18', '#ec4899', 'mIoU 0.668'),
  );
  fs.writeFileSync(path.join(dir, 'epoch_05.pt'), Buffer.alloc(5120, 4));
  fs.writeFileSync(path.join(dir, 'epoch_15.pt'), Buffer.alloc(5120, 5));
  fs.writeFileSync(path.join(dir, 'best.pt'), Buffer.alloc(5120, 6));
}

// 4. Run 4: Unscaled FP16 NaN Crash at Epoch 14 (JSONL + status.json + train.log traceback)
{
  const dir = path.join(demoRoot, 'exp04_fp16_unscaled_nan');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(
    path.join(dir, 'config.yaml'),
    `backbone: convnext_tiny\nlr: 0.004\noptimizer: AdamW\nscheduler: cosine\nbatch_size: 32\namp: fp16_no_scaler\nweight_decay: 0.05\n`,
  );
  fs.writeFileSync(
    path.join(dir, 'status.json'),
    JSON.stringify({ status: 'failed', exit_code: 1, elapsed_sec: 510, started_at: '2026-12-06T12:30:00Z' }, null, 2),
  );
  const jlines = [];
  for (let ep = 1; ep <= 14; ep++) {
    const step = ep * 50;
    if (ep < 13) {
      const t = ep / 40;
      jlines.push(
        JSON.stringify({
          step,
          epoch: ep,
          'train/loss': Number((1.45 * Math.exp(-2.2 * t) + 0.3 + rand() * 0.06).toFixed(4)),
          'val/loss': Number((1.5 * Math.exp(-1.9 * t) + 0.36 + rand() * 0.05).toFixed(4)),
          'val/mIoU': Number((0.41 + 0.24 * (1 - Math.exp(-2.5 * t))).toFixed(4)),
        }),
      );
    } else if (ep === 13) {
      jlines.push(JSON.stringify({ step, epoch: ep, 'train/loss': 4.92, 'val/loss': 5.48, 'val/mIoU': 0.312 }));
    } else {
      jlines.push(`{"step": ${step}, "epoch": ${ep}, "train/loss": NaN, "val/loss": NaN, "val/mIoU": 0.105}`);
    }
  }
  fs.writeFileSync(path.join(dir, 'trainer_log.jsonl'), jlines.join('\n') + '\n');
  fs.writeFileSync(
    path.join(dir, 'train.log'),
    [
      '[2026-12-06 12:30:02] INFO Starting training job exp04_fp16_unscaled_nan on CUDA:0 (NVIDIA A100-SXM4-40GB)',
      '[2026-12-06 12:30:04] WARN Mixed precision fp16 enabled WITHOUT torch.cuda.amp.GradScaler (lr=4e-3, batch_size=32)',
      '[2026-12-06 12:35:10] INFO Epoch 10/40 | step=500 | train/loss=0.9812 | val/mIoU=0.5310',
      '[2026-12-06 12:37:48] WARN Epoch 13/40 | step=650 | grad_norm=65504.0 (FP16 overflow detected in ConvNeXt stage-3)',
      '[2026-12-06 12:38:30] ERROR Epoch 14/40 | step=700 | train/loss=nan | grad_norm=inf',
      'Traceback (most recent call last):',
      '  File "train.py", line 184, in train_one_epoch',
      '    assert torch.isfinite(loss), f"Non-finite loss {loss.item()} at step {step}"',
      'AssertionError: Non-finite loss nan at step 700. Hint: switch to bf16 or enable GradScaler and lower lr <= 1e-3.',
    ].join('\n') + '\n',
  );
}

console.log('[generate-demo] Generated 4 demo runs under examples/demo_runs');
