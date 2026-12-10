<div align="center">
  <img src="./assets/logo.png" width="96" height="96" alt="Research-Table Logo" />
  <h1>Research-Table</h1>
  <p><strong>Zero-Config Local ML Experiment Tracker, Hyperparameter Diff Matrix & AI Tuning Co-Pilot for Google Antigravity</strong></p>
  <p>
    <a href="./README.zh-CN.md">简体中文文档</a> ·
    <a href="#features">Features</a> ·
    <a href="#quick-install">Quick Install</a> ·
    <a href="#supported-formats">Supported Formats</a>
  </p>
</div>

---

**`Research-Table`** brings a fast, port-free, minimalist deep learning experiment workbench directly inside **Google Antigravity** using the official **MCP Apps (`@modelcontextprotocol/ext-apps`)** standard.

No heavy TensorBoard servers, no cloud logins, and no code changes required. Point it at your `./outputs` or `./runs` folder to compare runs side-by-side and send structured anomaly diagnostics straight to your AI agent in one click.

## ✨ Features

- **Zero-Invasion Multi-Framework & Layout Sniffer**: Supports both **per-run subdirectories** (`outputs/exp1/`, `runs/train/exp2/`) and **flat multi-CSV/TSV files** in one folder (`run_a.csv`, `run_b.csv`). Parses CSV/TSV (UTF-8 BOM safe), Ultralytics YOLO `results.csv`, HuggingFace `trainer_state.json` (including `checkpoint-*`), `*.jsonl`, OpenMMLab `scalars.json`, custom `history.json` / multi-phase `training_summary.json` / `validation.json`, YAML/JSON hyperparameters (`metadata.json`, `config.yaml`, CLI `--flags`), and **binary TensorBoard `events.out.tfevents.*` scalars in pure JavaScript (no Python/TensorFlow install needed)**.
- **Sortable Diff Matrix, Custom Columns & Liquid Glass File Inspector**: Click any header to sort runs by metric/step/duration/hparam, customize displayed metric columns (`Columns`), filter to checked runs (`Selected`), click any run name for a full **Run Detail Drawer** (all hparams, best `@epoch/step`, ranges, CLI command), inspect configs/summaries/logs inside the built-in **Liquid Glass File Inspector** (syntax-highlighted JSON/YAML/logs, live search with match jump & matches-only filter, external editor fallback), or use `Smart Pick` / `Top 5` / `Anomalies` / `All` presets.
- **Jitter-Free 60fps `uPlot` Canvas + Ranked Summary Bars**: Automatically renders smoothed `uPlot` line charts for time-series metrics and **Ranked Horizontal Bar Charts** (with relative delta badges vs. baseline) for single-point evaluation metrics; features honest X-axis detection (Step / Epoch / Wall-time `s`/`m`/`h`), EMA smoothing with noise shadow, Log scale guard, quick in-tab Run Switcher, and automatic **`NaN`/`Inf` & loss-spike detection**.
- **Side-by-Side Visual Samples & Storage-Safe Checkpoint Inspector**: Compare validation predictions (`plots/*.png`, `*.jpg`, `*.svg`) with zoom lightbox, visualize Kept vs. Reclaimable storage ratios across `.pt`/`.pth`/`.safetensors`/`.ckpt`/`.npz`/`.onnx`/`.h5`/`.joblib` weights, and copy a ready-to-review **Safe Cleanup Script** (`Remove-Item` / `rm -f`) with one click.
- **Academic Export & Floating AI Co-Pilot Dock**: Copy results as **Markdown** or publication-ready **LaTeX (`booktabs` with auto-bolded best metrics)**, attach structured diffs/logs directly into chat (`updateModelContext`), trigger **AI Diagnose / Suggest Next**, toggle **10s Live Auto-Refresh**, and switch **English / Simplified Chinese** automatically.

## 🚀 Quick Install

Pre-built single-file bundles (`dist/mcp-server.cjs` and `dist/ui.html`) are included, so **no `npm install` or build step is needed** for normal usage:

### Windows (PowerShell)
```powershell
git clone https://github.com/TTNMIXX/Research-Table.git
cd Research-Table
.\scripts\install.ps1
```

### macOS / Linux
```bash
git clone https://github.com/TTNMIXX/Research-Table.git
cd Research-Table
chmod +x scripts/install.sh && ./scripts/install.sh
```

Once installed, open **Side Pane (`+`) -> Research-Table**, open it full-screen from the left sidebar, or ask Antigravity:
- *"Open Research-Table and compare the runs in `./outputs`"*
- *"Compare `exp01` and `exp02` inline in chat"*
- *"Summarize any NaN anomalies and reclaimable checkpoints"*

## 📂 Supported Formats

| Ecosystem / Runner | Metric Files | Config & Metadata Files |
| :--- | :--- | :--- |
| **PyTorch / Custom CSV** | `metrics.csv`, `log.csv`, `history.csv`, `log.tsv`, or flat `*.csv` | `config.yaml`, `hparams.yaml`, `config.json`, `metadata.json`, `<stem>.yaml` |
| **Multi-Phase & Eval JSON** | `history.json`, `training_history.json`, `training_summary.json`, `validation.json` | Run-level JSON / CLI flags, `.pt` / `.npz` / `.onnx` / `.joblib` |
| **Colab Autonomous Runner** | `metrics.csv`, `summary.json` | `status.json` (CLI `--flags`, exit code, duration), `train.log`, `plots/*` |
| **Ultralytics YOLO** | `results.csv` | `args.yaml`, validation plots |
| **HuggingFace / LLaMA-Factory** | `trainer_state.json` (root or `checkpoint-*`), `trainer_log.jsonl` | `training_args.json`, `all_results.json` |
| **OpenMMLab / MMEngine** | `vis_data/scalars.json` | Run-level `.yaml` / `.json` configs |
| **TensorBoard** | `events.out.tfevents.*` (PyTorch `SummaryWriter` & TF2 `scalar`) | Sibling YAML / JSON configs |

## 🛠 Development

```bash
npm install
node scripts/generate-demo.mjs
npm run build
npm test
```

## 📄 License

Released under the [MIT License](./LICENSE).
