<div align="center">
  <img src="assets/logo.svg" width="72" height="72" alt="Research-Table Logo" />
  <h1>Research-Table</h1>
  <p><strong>Local experiment tracking workbench for Antigravity 2.0</strong></p>
  <p>Zero-config log discovery, sortable hyperparameter diff matrix, jitter-free uPlot metrics canvas, visual samples, checkpoint storage breakdown, and in-app file inspector</p>
  <!-- plugin-badges:start -->
  <p>
    <a href="https://github.com/TTNMIXX/Research-Table/releases"><img src="https://img.shields.io/github/v/release/TTNMIXX/Research-Table?label=Release&color=2563eb" height="20" alt="Release" /></a>
    <a href="https://github.com/TTNMIXX/Research-Table/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/TTNMIXX/Research-Table/ci.yml?label=CI" height="20" alt="CI" /></a>
    <a href="LICENSE"><img src="https://img.shields.io/github/license/TTNMIXX/Research-Table?label=License&color=16a34a" height="20" alt="MIT License" /></a>
    <img src="https://img.shields.io/badge/Antigravity-MCP_Apps-0f172a" height="20" alt="Antigravity MCP Apps" />
    <img src="https://img.shields.io/badge/Node.js-%3E%3D18-339933" height="20" alt="Node.js >= 18" />
    <img src="https://img.shields.io/badge/Platform-Windows%20%7C%20macOS%20%7C%20Linux-475569" height="20" alt="Platform" />
  </p>
  <!-- plugin-badges:end -->
  <p><a href="README.md">简体中文</a> | <strong>English</strong></p>
  <p>
    <a href="#screenshots">Screenshots</a> |
    <a href="#features">Features</a> |
    <a href="#installation">Installation</a> |
    <a href="#supported-formats">Supported Formats</a> |
    <a href="#changelog">Changelog</a>
  </p>
</div>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/preview-overview-dark.png" />
    <source media="(prefers-color-scheme: light)" srcset="assets/preview-overview-light.png" />
    <img src="assets/preview-overview-dark.png" alt="Research-Table workspace" width="100%" />
  </picture>
</p>

> Runs inside Antigravity via the official MCP Apps protocol in read-only mode against local `outputs/` or `runs/` directories—no TensorBoard server, training script edits, or external uploads required.

---

## Screenshots

<table>
  <tr>
    <th width="50%">Comparison Matrix (Light)</th>
    <th width="50%">Comparison Matrix (Dark)</th>
  </tr>
  <tr>
    <td>
      <img src="assets/preview-overview-light.png" alt="Comparison matrix in light theme" width="100%" />
      <p>Follows the host light theme automatically with pinned baseline comparison, relative delta pills, inline sparklines, and a Diff Only toggle.</p>
    </td>
    <td>
      <img src="assets/preview-overview-dark.png" alt="Comparison matrix in dark theme" width="100%" />
      <p>Highlights global best metrics, anomaly warnings, and the floating AI dock in dark mode, with sorting across metrics, steps, duration, and hyperparameters.</p>
    </td>
  </tr>
  <tr>
    <th>Time-Series Curves &amp; Anomaly Detection</th>
    <th>Visual Samples &amp; Checkpoint Inspector</th>
  </tr>
  <tr>
    <td>
      <img src="assets/preview-charts-dark.png" alt="Time-series curves and anomaly detection" width="100%" />
      <p>Smooth 60fps <code>uPlot</code> curves featuring EMA smoothing with raw signal shadow, honest Step/Epoch/Wall-time X-axis detection, zoom, and automatic <code>NaN</code>/spike alerts.</p>
    </td>
    <td>
      <img src="assets/preview-artifacts-dark.png" alt="Visual samples and checkpoint storage inspector" width="100%" />
      <p>Compare sample plots side-by-side with a zoom lightbox and inspect kept vs. reclaimable checkpoint sizes to copy a safe cleanup script.</p>
    </td>
  </tr>
  <tr>
    <th>Slide-Over Run Detail Drawer</th>
    <th>Built-In File Inspector Modal</th>
  </tr>
  <tr>
    <td>
      <img src="assets/preview-drawer-en.png" alt="Slide-over run detail drawer" width="100%" />
      <p>Click any run name to open the detail drawer for full hyperparameters (with diff tags), best epoch/step metrics, range summaries, and associated files.</p>
    </td>
    <td>
      <img src="assets/preview-inspector-en.png" alt="Built-in file inspector modal" width="100%" />
      <p>Inspect YAML/JSON configs and training logs inside a frosted modal with syntax highlighting, live search jump, matches-only filtering, and path copy.</p>
    </td>
  </tr>
</table>

---

## Features

- **Multi-layout, zero-config scanner**: Discovers both nested run subdirectories and flat multi-CSV/TSV folders; parses CSV/TSV (UTF-8 BOM safe), Ultralytics YOLO `results.csv`, HuggingFace `trainer_state.json` (including `checkpoint-*`), JSONL / OpenMMLab `scalars.json`, multi-phase `training_summary.json` / `validation.json`, YAML/JSON configs, and binary TensorBoard `events.out.tfevents.*` scalars in pure TypeScript.
- **Sortable matrix and baseline diffing**: Sort by any metric, step, duration, or hyperparameter; customize visible metric columns; toggle `Diff Only` and `Selected` filters; pin any run as a baseline for relative delta pills; and open a slide-over Run Detail Drawer.
- **60fps curves and summary bars**: Renders multi-step metrics with `uPlot` (EMA smoothing + raw noise shadow, honest Step / Epoch / Wall-time X-axis detection, Log scale guard, legend isolation) and switches to ranked horizontal comparison bars for single-point evaluation metrics.
- **Visual samples and read-only checkpoint breakdown**: Inspect rendered validation samples side-by-side with lightbox zoom, and analyze `.pt`, `.pth`, `.safetensors`, `.ckpt`, `.npz`, `.onnx`, `.h5`, and `.joblib` storage while preserving newest checkpoints from cleanup candidates.
- **Built-in File Inspector**: Browse configs, summaries, and log tails directly in-app with line numbers, syntax highlighting, and search navigation without leaving the panel.
- **Academic export and chat integration**: Copy Markdown or LaTeX (`booktabs`) comparison tables with bolded best metrics, attach selected run diffs and anomalies to chat (`updateModelContext`), enable 10s live auto-refresh, and switch EN/ZH or light/dark automatically.

---

## Installation

> Requirements: Antigravity installed and launched at least once, plus Node.js `>= 18`. Pre-built single-file bundles (`dist/mcp-server.cjs` and `dist/ui.html`) are committed in the repository, so no `npm install` or admin privileges are required.

### Option 1: Send to Agent (Recommended)

Send the following prompt to Antigravity or any coding agent with local shell access:

> Please install the Research-Table plugin from https://github.com/TTNMIXX/Research-Table . Read its README and run `scripts/install.ps1` (Windows) or `scripts/install.sh` (macOS / Linux) while keeping existing plugins and settings intact. Once installed, refresh the MCP server or let me know so I can open Side Pane `+ -> Research-Table`.

### Option 2: Command Line

Download the latest archive from [Releases](https://github.com/TTNMIXX/Research-Table/releases) or clone the repository, then run:

```powershell
# Windows (PowerShell)
git clone https://github.com/TTNMIXX/Research-Table.git
cd Research-Table
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\install.ps1
```

```bash
# macOS / Linux
git clone https://github.com/TTNMIXX/Research-Table.git
cd Research-Table
chmod +x ./scripts/install.sh && ./scripts/install.sh
```

After installation, open **Side Pane (`+`) -> Research-Table** (or open it full-screen from the left sidebar). The first launch loads 4 built-in demo runs (`examples/demo_runs`), or you can ask in chat:

- *"Open Research-Table and compare the runs in `./outputs`"*
- *"Compare `exp01` and `exp02` inline in chat"*
- *"Summarize training anomalies and reclaimable checkpoints"*

### Uninstall

Remove the installed plugin directory directly:

```powershell
# Windows (PowerShell)
Remove-Item -Recurse -Force "$env:USERPROFILE\.gemini\config\plugins\research-table"
```

```bash
# macOS / Linux
rm -rf ~/.gemini/config/plugins/research-table
```

---

## Supported Formats

| Ecosystem / Runner | Metric Files | Config &amp; Metadata Files |
| --- | --- | --- |
| **PyTorch / Custom CSV** | `metrics.csv`, `log.csv`, `history.csv`, `log.tsv`, flat `*.csv` | `config.yaml`, `hparams.yaml`, `config.json`, `metadata.json`, `<stem>.yaml` |
| **Multi-Phase / Eval JSON** | `history.json`, `training_history.json`, `training_summary.json`, `validation.json` | Run-level JSON / CLI flags, `.pt` / `.npz` / `.onnx` / `.joblib` |
| **Colab Autonomous Runner** | `metrics.csv`, `summary.json` | `status.json` (CLI `--flags`, duration, exit code), `train.log`, `plots/*` |
| **Ultralytics YOLO** | `results.csv` | `args.yaml`, validation plots |
| **HuggingFace / LLaMA-Factory** | `trainer_state.json` (root or `checkpoint-*`), `trainer_log.jsonl` | `training_args.json`, `all_results.json` |
| **OpenMMLab / MMEngine** | `vis_data/scalars.json` | Sibling `.yaml` / `.json` configs |
| **TensorBoard** | `events.out.tfevents.*` (PyTorch `SummaryWriter` &amp; TF2 `scalar`) | Sibling YAML / JSON configs |

<details>
<summary><strong>Expand to view MCP tools, data paths, FAQ, and development setup</strong></summary>

### Registered MCP Tools (`research-table_table`)

| Tool | Description |
| --- | --- |
| `open_research_table` | Scans a local experiment folder (or loads built-in demo runs) and renders the interactive workbench |
| `compare_experiments` | Compares selected runs inline inside the conversation |
| `summarize_experiments` | Returns a compact structured text summary without attaching the UI frame |

### Plugin &amp; Data Directories

| Path | Description |
| --- | --- |
| `~/.gemini/config/plugins/research-table/` | Plugin manifest, skill definition, and pre-built bundles |
| `~/.gemini/antigravity/plugin_data/research-table/` | Persisted recent roots, pinned metrics, baseline selection, and UI locale preferences |

### FAQ

- **Why does switching folders ask for a pasted path instead of an OS picker?**  
  MCP App views run inside a sandboxed iframe without native filesystem picker APIs. Paste an absolute path and click **Load &amp; Scan**, or pick from **Recent Roots**.
- **How are single-point evaluation metrics shown alongside multi-epoch runs?**  
  Multi-step metrics render as `uPlot` curves; single-point evaluation metrics render as ranked horizontal bars with relative delta pills against the pinned baseline.
- **Does checkpoint inspection delete files automatically?**  
  No. Everything is read-only, the newest checkpoint is always marked keep, and the button only copies a reviewable cleanup command to your clipboard.

### Development

```bash
npm install
node scripts/generate-demo.mjs
npx tsc --noEmit
npm run build
npm test
```

</details>

---

## Changelog

### v1.0.0

**Features**
- **scanner** Support both nested run folders and flat multi-CSV/TSV layouts across UTF-8 BOM CSV/TSV, YOLO, HuggingFace, JSONL/OpenMMLab, multi-phase JSON summaries, and pure-TypeScript TensorBoard `events.out.tfevents.*` decoding
- **matrix** Sortable hyperparameter diff matrix with pinned baseline relative deltas, inline sparklines, customizable metric columns, `Diff Only` / `Selected` toggles, selection presets, and slide-over Run Detail Drawer
- **charts** Jitter-free 60fps `uPlot` curves (EMA smoothing with raw shadow, honest Step/Epoch/Wall-time X-axis detection, Log guard, drag zoom, `NaN`/spike alerts) plus ranked horizontal bars for single-point metrics
- **artifacts** Side-by-side visual sample comparator with zoom lightbox, read-only checkpoint storage breakdown, and safe cleanup script generation
- **inspector** Frosted in-app File Inspector modal for configs, JSON/YAML summaries, and logs with syntax highlighting, live search jump, and matches-only filtering
- **export** One-click Markdown and LaTeX (`booktabs`) table export, chat context attachment (`updateModelContext`), 10s live auto-refresh, and automatic EN/ZH &amp; light/dark theme sync

See [CHANGELOG.md](CHANGELOG.md) for full details.

---

## License &amp; Links

- **License**: [MIT License](LICENSE)
- **Releases**: [GitHub Releases](https://github.com/TTNMIXX/Research-Table/releases)
- **Issues**: [GitHub Issues](https://github.com/TTNMIXX/Research-Table/issues) (please include OS, Antigravity version, and plugin version)
