<div align="center">
  <img src="./assets/logo.png" width="84" height="84" alt="Research-Table" />
  <h1>Research-Table</h1>
  <p>Local experiment comparison, metrics plotting, and checkpoint inspection inside Google Antigravity.</p>
  <p>
    <strong>English</strong> &nbsp;|&nbsp; <a href="./README.zh-CN.md">简体中文</a>
  </p>
  <p>
    <a href="https://github.com/TTNMIXX/Research-Table/releases">
      <img src="https://img.shields.io/github/v/release/TTNMIXX/Research-Table?style=flat-square&color=0ea5e9" alt="Release" />
    </a>
    <a href="https://github.com/TTNMIXX/Research-Table/actions">
      <img src="https://img.shields.io/github/actions/workflow/status/TTNMIXX/Research-Table/ci.yml?branch=main&style=flat-square&label=CI" alt="CI" />
    </a>
    <a href="./LICENSE">
      <img src="https://img.shields.io/badge/License-MIT-10b981.svg?style=flat-square" alt="License: MIT" />
    </a>
    <a href="https://modelcontextprotocol.io">
      <img src="https://img.shields.io/badge/Protocol-MCP_Apps-6366f1?style=flat-square" alt="MCP Apps" />
    </a>
    <a href="./package.json">
      <img src="https://img.shields.io/badge/Node-%3E%3D18-339933?style=flat-square" alt="Node >= 18" />
    </a>
  </p>
</div>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./assets/preview-overview-dark.png" />
    <source media="(prefers-color-scheme: light)" srcset="./assets/preview-overview-light.png" />
    <img src="./assets/preview-overview-dark.png" width="100%" alt="Research-Table Comparison Matrix" />
  </picture>
</p>

Research-Table is an MCP App plugin for **Google Antigravity**. Point it at a local `outputs/` or `runs/` folder to compare training runs side-by-side without launching a TensorBoard server, modifying training scripts, or uploading logs.

- **Multi-format local scanner**: Reads nested run directories and flat multi-CSV/TSV folders, plus binary TensorBoard `tfevents` in pure TypeScript.
- **Comparison matrix**: Sortable metrics and hyperparameters, baseline pinning with relative delta pills, sparklines, customizable columns, and a Run Detail Drawer.
- **Curves and summary bars**: Smooth 60fps `uPlot` time-series charts with EMA smoothing and `NaN`/spike alerts, plus ranked horizontal bars for single-point metrics.
- **Artifacts and checkpoints**: Side-by-side validation image viewer and read-only checkpoint storage breakdown with safe cleanup commands.
- **Built-in file inspector**: Preview YAML/JSON configs, summaries, and training logs with syntax highlighting and live search.
- **Chat context and export**: Copy Markdown or LaTeX (`booktabs`) tables, attach selected runs to chat, and auto-follow host theme and language.

## Preview

<table>
  <tr>
    <td width="50%" align="center">
      <strong>Time-Series Curves & Anomaly Detection</strong>
      <br /><br />
      <img src="./assets/preview-charts-dark.png" width="100%" alt="Charts and anomaly detection" />
    </td>
    <td width="50%" align="center">
      <strong>Visual Samples & Checkpoint Storage</strong>
      <br /><br />
      <img src="./assets/preview-artifacts-dark.png" width="100%" alt="Visual samples and checkpoint inspector" />
    </td>
  </tr>
</table>

<details>
  <summary>Light theme screenshot</summary>
  <br />
  <img src="./assets/preview-overview-light.png" width="100%" alt="Research-Table Light Theme" />
</details>

## Install

Pre-built single-file bundles (`dist/mcp-server.cjs` and `dist/ui.html`) are committed in the repository, so no `npm install` or build step is required.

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

## Usage

After installing, open **Side Pane (`+`) -> Research-Table** (or open it full-screen from the sidebar). The first launch loads 4 built-in demo runs (`examples/demo_runs`) so you can explore the views before pointing it at your own directory.

You can also invoke it directly from chat:

- *"Open Research-Table and compare the runs in `./outputs`"*
- *"Compare `exp01` and `exp02` inline in chat"*
- *"Summarize training anomalies and reclaimable checkpoints"*

## Supported Formats

| Ecosystem / Runner | Metric Files | Config & Metadata Files |
| :--- | :--- | :--- |
| **PyTorch / Custom CSV** | `metrics.csv`, `log.csv`, `history.csv`, `log.tsv`, flat `*.csv` | `config.yaml`, `hparams.yaml`, `config.json`, `metadata.json`, `<stem>.yaml` |
| **Multi-Phase / Eval JSON** | `history.json`, `training_history.json`, `training_summary.json`, `validation.json` | Run-level JSON / CLI flags, `.pt` / `.npz` / `.onnx` / `.joblib` |
| **Colab Autonomous Runner** | `metrics.csv`, `summary.json` | `status.json` (CLI flags, duration, exit code), `train.log`, `plots/*` |
| **Ultralytics YOLO** | `results.csv` | `args.yaml`, validation plots |
| **HuggingFace / LLaMA-Factory** | `trainer_state.json` (root or `checkpoint-*`), `trainer_log.jsonl` | `training_args.json`, `all_results.json` |
| **OpenMMLab / MMEngine** | `vis_data/scalars.json` | Sibling `.yaml` / `.json` configs |
| **TensorBoard** | `events.out.tfevents.*` (PyTorch `SummaryWriter` & TF2 `scalar`) | Sibling YAML / JSON configs |

## FAQ

**Why does switching folders ask for a pasted path instead of opening an OS folder dialog?**  
MCP App views run inside a sandboxed iframe without native filesystem picker APIs. Paste or type an absolute local path and click **Load & Scan**, or pick an entry from **Recent Roots**.

**How are single-point evaluation runs displayed alongside multi-epoch runs?**  
Metrics with multiple steps render as `uPlot` curves. Metrics containing a single evaluation point render as ranked horizontal comparison bars with relative deltas against the pinned baseline.

**Does the checkpoint inspector delete weight files automatically?**  
No. It operates read-only, excludes the newest checkpoint from reclaimable candidates, and only copies a reviewable cleanup command to your clipboard.

## Development

```bash
npm install
node scripts/generate-demo.mjs
npm run build
npm test
```

## Releases & License

See [CHANGELOG.md](./CHANGELOG.md) and [GitHub Releases](https://github.com/TTNMIXX/Research-Table/releases) for version history.

Released under the [MIT License](./LICENSE).
