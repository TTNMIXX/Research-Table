---
name: research-table
description: >-
  Zero-config local ML/DL experiment tracker, hyperparameter diff matrix,
  jitter-free uPlot metrics canvas, visual sample comparator, and checkpoint
  disk inspector (Research-Table). Supports per-run subdirectories as well as
  flat multi-CSV/TSV files in a single folder, plus YAML/JSON configs, Colab
  Autonomous Training outputs, Ultralytics YOLO, HuggingFace Trainer,
  OpenMMLab, and binary TensorBoard events.out.tfevents scalar files. Use when
  the user asks to inspect, compare, plot, or diagnose local training runs,
  hyperparameters, loss curves, or checkpoint sizes.
---

# Research-Table

Interactive local ML experiment dashboard powered by the native MCP server (`research-table_table`). Zero server ports or Python dependencies required.

## When to Use Which Tool

1. **`open_research_table`** *(Side Pane / Global View)*:
   - Call when the user wants to open Research-Table, browse runs in a folder (`outputs/`, `runs/`, `experiments/`), inspect validation images, or check checkpoint disk footprint.
   - All arguments are optional: pass `rootDir` when comparing a specific project's output directory, or omit `rootDir` to open the last visited workspace (or the built-in 4-run demo showcase).
2. **`compare_experiments`** *(Inline Chat Widget)*:
   - Call when the user asks to directly compare 2+ specific runs or plot specific metrics right inside the chat conversation (`runIds`, `metrics`, `baselineRunId`).
3. **`summarize_experiments`** *(Silent Data Query)*:
   - Call when you need to inspect best metrics, varying hyperparameters, NaN/spike anomalies, or `train.log` tails (`includeLogTailRunId`) in the background to answer a question or recommend next hyperparameters without popping open a UI panel.

## Auto-Detected Experiment Layouts & Formats

No code changes are needed for existing projects. Research-Table automatically discovers experiments in two layouts:

1. **Per-Run Subdirectory Layout** *(standard)*: Each subdirectory under `rootDir` containing any of:
   - **CSV / TSV**: `metrics.csv`, `results.csv` (YOLO), `log.csv`, `train_log.csv`, `history.csv`, `log.tsv` (UTF-8 BOM supported)
   - **Custom JSON / Multi-Phase**: `history.json`, `training_history.json`, `training_summary.json`, `validation.json`
   - **Colab / Custom Runner**: `status.json` + `summary.json` + `train.log` + `plots/*.png`
   - **HuggingFace / LLaMA-Factory**: `trainer_state.json` (including nested `checkpoint-*/trainer_state.json`), `trainer_log.jsonl`, `training_args.json`
   - **OpenMMLab / MMEngine**: `vis_data/scalars.json`
   - **TensorBoard**: `events.out.tfevents.*` (decoded natively in pure JS — works for both PyTorch `SummaryWriter` and TensorFlow `tf.summary.scalar`)
   - **Hyperparameter Configs & Checkpoints**: `hparams.yaml`, `config.yaml`, `args.yaml`, `config.json`, `metadata.json`, CLI `--key value` flags inside `status.json`, and `.pt`/`.pth`/`.ckpt`/`.safetensors`/`.npz`/`.onnx`/`.h5`/`.joblib` weights.
2. **Flat Multi-CSV/TSV Layout**: If `rootDir` has no nested run subdirectories and contains multiple custom-named `.csv`/`.tsv` files (e.g., `exp1_baseline.csv`, `exp2_cosine.csv`), each valid numeric metric file is automatically loaded as an independent experiment run.

## Lightweight Logging Pattern for New PyTorch Scripts

When writing a new training script from scratch for the user, write `config.json` once at startup and append per-epoch/step rows to `metrics.csv` inside `outputs/<run_name>/` so Research-Table tracks curves in real time:

```python
import csv, json, time
from pathlib import Path

class RunLogger:
    def __init__(self, run_dir: str, hparams: dict):
        self.dir = Path(run_dir)
        self.dir.mkdir(parents=True, exist_ok=True)
        self.t0 = time.time()
        (self.dir / "config.json").write_text(json.dumps(hparams, indent=2), encoding="utf-8")
        self.csv_path = self.dir / "metrics.csv"
        self._fields = None

    def log(self, step: int, epoch: int, **metrics: float):
        row = {"step": step, "epoch": epoch, "elapsed_sec": round(time.time() - self.t0, 1), **metrics}
        if self._fields is None:
            self._fields = list(row.keys())
            with self.csv_path.open("w", newline="", encoding="utf-8") as f:
                csv.DictWriter(f, fieldnames=self._fields).writeheader()
        with self.csv_path.open("a", newline="", encoding="utf-8") as f:
            csv.DictWriter(f, fieldnames=self._fields).writerow(row)
```
