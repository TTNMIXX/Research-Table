# Changelog

All notable changes to Research-Table will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.0.0] - 2026-12-10

### Added

- **Zero-config local experiment scanner**: Discovers both per-run subdirectories and flat multi-CSV/TSV folders; parses CSV/TSV (UTF-8 BOM safe), Ultralytics YOLO `results.csv`, HuggingFace `trainer_state.json`, JSONL / OpenMMLab `scalars.json`, multi-phase JSON summaries, YAML/JSON hyperparameters, and binary TensorBoard `events.out.tfevents.*` scalars in pure TypeScript.
- **Comparison matrix & Run Detail Drawer**: Sortable columns with baseline pinning, relative delta badges, inline sparklines, customizable metric columns, `Diff Only` / `Selected` switches, selection presets (`Smart Pick`, `Top 5`, `Anomalies`, `All`), and a slide-over detail drawer.
- **Time-series & summary visualization**: Jitter-free 60fps `uPlot` canvas supporting EMA smoothing with raw signal shadow, honest Step / Epoch / Wall-time X-axis detection, Log scale guard, drag-to-zoom, automatic `NaN`/`Inf` & loss spike detection, and ranked horizontal bars for single-point evaluation metrics.
- **Visual samples & checkpoint inspector**: Side-by-side image comparison with zoom lightbox plus read-only storage breakdown (Kept vs. Reclaimable) and one-click safe cleanup command generation without touching newest checkpoints.
- **In-app File Inspector**: Syntax-highlighted modal for viewing configs, JSON/YAML summaries, and logs with live search, match navigation, matches-only filter, and external editor fallback.
- **Export, live sync & localization**: Markdown and LaTeX (`booktabs`) table export, Antigravity chat context attachment (`updateModelContext`), 10s live auto-refresh, automatic English / Simplified Chinese switching, and light/dark host theme synchronization.

[1.0.0]: https://github.com/TTNMIXX/Research-Table/releases/tag/v1.0.0
