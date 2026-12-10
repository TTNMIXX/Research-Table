<div align="center">
  <img src="./assets/logo.png" width="84" height="84" alt="Research-Table" />
  <h1>Research-Table</h1>
  <p>运行在 Google Antigravity 内的本地实验对比表、指标曲线画布与权重检查工具。</p>
  <p>
    <a href="./README.md">English</a> &nbsp;|&nbsp; <strong>简体中文</strong>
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
    <source media="(prefers-color-scheme: dark)" srcset="./assets/preview-overview-zh.png" />
    <source media="(prefers-color-scheme: light)" srcset="./assets/preview-overview-light.png" />
    <img src="./assets/preview-overview-zh.png" width="100%" alt="Research-Table 对比表界面" />
  </picture>
</p>

Research-Table 是基于 **Google Antigravity** 原生 MCP Apps 协议实现的本地实验看板插件。无需启动 TensorBoard 服务、无需修改训练代码或上传日志，只需指向本地 `outputs/` 或 `runs/` 目录即可完成对比与分析。

- **多格式本地扫描器**：同时兼容独立实验子目录与平铺多 CSV/TSV 文件夹，内置纯 TypeScript TensorBoard `tfevents` 解码器。
- **对比表与详情抽屉**：支持按指标/超参/耗时排序、固定基准并计算相对涨跌徽章、迷你趋势线、自定义指标列与全量超参抽屉。
- **曲线画布与汇总排行**：60fps 无抖动 `uPlot` 曲线（EMA 平滑阴影、`NaN`/突增告警、Step/Epoch/耗时自动切换），单点评估指标自动转为排行柱状图。
- **样本图与权重检查**：并排对比验证图（支持灯箱放大）并统计保留与中间权重占用，仅生成只读可核对的清理命令。
- **内置文件预览弹框**：支持 YAML/JSON 配置、实验摘要与训练日志语法高亮查看及实时搜索跳转。
- **导出与对话上下文联动**：支持复制 Markdown 或 LaTeX (`booktabs`) 表格、挂载选中实验给 AI 诊断，并自动跟随宿主语言与深浅色主题。

## 界面预览

<table>
  <tr>
    <td width="50%" align="center">
      <strong>时序曲线与训练异常检测</strong>
      <br /><br />
      <img src="./assets/preview-charts-dark.png" width="100%" alt="曲线与异常告警视图" />
    </td>
    <td width="50%" align="center">
      <strong>样本对比与权重占用透视</strong>
      <br /><br />
      <img src="./assets/preview-artifacts-dark.png" width="100%" alt="样本图与权重清理视图" />
    </td>
  </tr>
</table>

<details>
  <summary>浅色主题截图</summary>
  <br />
  <img src="./assets/preview-overview-light.png" width="100%" alt="Research-Table 浅色主题" />
</details>

## 安装

仓库已预置单文件打包产物（`dist/mcp-server.cjs` 与 `dist/ui.html`），克隆后无需运行 `npm install` 即可直接安装使用。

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

## 使用

安装后在 Antigravity 右侧边栏点击 **`+` -> Research-Table**，或从左侧导航全屏打开即可使用。首次启动会自动加载内置的 4 组演示实验（`examples/demo_runs`），方便在切换自己的目录前先熟悉交互。

也可以在对话中直接唤起：

- *“打开 Research-Table，对比当前项目 `./outputs` 下的实验结果”*
- *“在对话里内联对比 `exp01` 和 `exp02` 的超参差异与曲线”*
- *“帮我汇总实验目录中的 NaN 告警与可清理的中间权重空间”*

## 支持的日志格式

| 框架 / 训练器 | 自动识别的指标文件 | 自动提取的配置 / 状态文件 |
| :--- | :--- | :--- |
| **PyTorch / 通用 CSV** | `metrics.csv`, `log.csv`, `history.csv`, `log.tsv`, 平铺 `*.csv` | `config.yaml`, `hparams.yaml`, `config.json`, `metadata.json`, `<同名>.yaml` |
| **多阶段 / 验证 JSON** | `history.json`, `training_history.json`, `training_summary.json`, `validation.json` | 实验级 JSON / CLI 参数、`.pt` / `.npz` / `.onnx` / `.joblib` 权重 |
| **Colab 自动训练套件** | `metrics.csv`, `summary.json` | `status.json`（CLI `--flags`、耗时、退出码）、`train.log`、`plots/*` |
| **Ultralytics YOLO** | `results.csv` | `args.yaml`、验证集可视化图 |
| **HuggingFace / LLaMA-Factory** | `trainer_state.json`（含 `checkpoint-*`）、`trainer_log.jsonl` | `training_args.json`、`all_results.json` |
| **OpenMMLab / MMEngine** | `vis_data/scalars.json` | 同级 `.yaml` / `.json` 配置 |
| **TensorBoard 标量** | `events.out.tfevents.*`（兼容 PyTorch 与 TF2） | 同目录 YAML / JSON 配置 |

## 常见问题

**为什么切换文件夹需要粘贴路径，而不能弹窗选目录？**  
MCP App 视图运行在受限的沙盒 iframe 中，无法直接调用系统原生文件夹选择框。在路径输入框粘贴绝对路径后点击「切换并扫描」，或从「最近扫描目录」点选即可。

**只有单点验证结果（没有每个 epoch 曲线）的实验怎么展示？**  
包含多步序列的指标会自动绘制为 `uPlot` 曲线；仅包含单次评估结果的指标会转为横向排行对比柱状图，并显示相对基准实验的涨跌幅度。

**权重清理工具会自动删除文件吗？**  
不会。插件只做只读大小统计，永远保留最新权重文件不被标记为中间产物，点击按钮也仅复制清理命令供你在终端核对后再执行。

## 本地开发

```bash
npm install
node scripts/generate-demo.mjs
npm run build
npm test
```

## 版本与开源协议

版本更新记录见 [CHANGELOG.md](./CHANGELOG.md) 与 [GitHub Releases](https://github.com/TTNMIXX/Research-Table/releases)。在 Google Colab 跑完训练同步回本地目录后，也可搭配 [agy-colab-panel](https://github.com/cyscjl/agy-colab-panel) 一同使用。

基于 [MIT License](./LICENSE) 开源发布。
