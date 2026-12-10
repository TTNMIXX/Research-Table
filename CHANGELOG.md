# Changelog

All notable changes to Research-Table will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.0.0] - 2026-12-10

### Added

- **scanner** Zero-config discovery for per-run subdirectories and flat multi-CSV/TSV folders; parses CSV/TSV (UTF-8 BOM safe), Ultralytics YOLO `results.csv`, HuggingFace `trainer_state.json` (including `checkpoint-*`), JSONL / OpenMMLab `scalars.json`, multi-phase JSON summaries (`history.json`, `training_summary.json`, `validation.json`), YAML/JSON configs, and binary TensorBoard `events.out.tfevents.*` scalars in pure TypeScript.
- **matrix** Sortable comparison table with baseline pinning, relative delta pills, inline sparklines, customizable metric columns, `Diff Only` / `Selected` toggles, selection presets (`Smart Pick`, `Top 5`, `Anomalies`, `All`), and a slide-over Run Detail Drawer.
- **charts** Jitter-free 60fps `uPlot` time-series canvas featuring EMA smoothing with raw shadow, honest Step / Epoch / Wall-time X-axis detection, Log scale guard, drag-to-zoom, automatic `NaN`/`Inf` & loss spike alerts, and ranked horizontal bars for single-point evaluation metrics.
- **artifacts** Side-by-side visual sample comparator with zoom lightbox and read-only checkpoint storage breakdown with safe cleanup script generation that preserves the newest checkpoint.
- **inspector** Built-in modal for viewing YAML/JSON configs, training summaries, and logs with syntax highlighting, live search with match jump and matches-only filtering, and external editor fallback.
- **export & i18n** Markdown and LaTeX (`booktabs`) table export, Antigravity chat context attachment (`updateModelContext`), 10s live auto-refresh, automatic English / Simplified Chinese localization, and light/dark host theme synchronization.

[1.0.0]: https://github.com/TTNMIXX/Research-Table/releases/tag/v1.0.0
