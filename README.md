<div align="center">
  <img src="assets/logo.svg" width="72" height="72" alt="Research-Table Logo" />
  <h1>Research-Table</h1>
  <p><strong>Antigravity 2.0 本地深度学习实验看板插件</strong></p>
  <p>零配置自动嗅探实验目录、可排序超参对比矩阵、无抖动 uPlot 曲线画布、样本对比与权重透视、内置文件预览及 AI 调参联动</p>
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
  <p><strong>简体中文</strong> | <a href="README_EN.md">English</a></p>
  <p>
    <a href="#界面预览">界面预览</a> |
    <a href="#主要功能">主要功能</a> |
    <a href="#安装与卸载">安装与卸载</a> |
    <a href="#支持的日志格式">支持的日志格式</a> |
    <a href="#更新日志">更新日志</a>
  </p>
</div>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/preview-overview-zh.png" />
    <source media="(prefers-color-scheme: light)" srcset="assets/preview-overview-light-zh.png" />
    <img src="assets/preview-overview-zh.png" alt="Research-Table 使用界面" width="100%" />
  </picture>
</p>

> 基于 Antigravity 官方 MCP Apps 协议在本地以只读方式解析训练目录（`outputs/`、`runs/` 等），无需启动 TensorBoard 端口、无需改动现有训练代码，也不上传任何实验数据。

---

## 界面预览

<table>
  <tr>
    <th width="50%">对比表概览（浅色）</th>
    <th width="50%">对比表概览（深色）</th>
  </tr>
  <tr>
    <td>
      <img src="assets/preview-overview-light-zh.png" alt="对比表浅色主题" width="100%" />
      <p>自动跟随客户端浅色主题，支持固定基准实验、计算相对涨跌徽章、内联趋势线与「仅差异超参」一键折叠。</p>
    </td>
    <td>
      <img src="assets/preview-overview-zh.png" alt="对比表深色主题" width="100%" />
      <p>深色主题下清晰突出最优指标皇冠、异常角标与底部悬浮 AI 协作者控制栏，支持按任意指标、步数或超参排序。</p>
    </td>
  </tr>
  <tr>
    <th>时序曲线与训练异常告警</th>
    <th>样本并排对比与权重占用透视</th>
  </tr>
  <tr>
    <td>
      <img src="assets/preview-charts-zh.png" alt="时序曲线与异常告警" width="100%" />
      <p>基于 <code>uPlot</code> 渲染 60fps 平滑曲线，支持 EMA 平滑阴影、Step/Epoch/耗时切换、框选缩放，以及 <code>NaN</code>/突增自动告警。</p>
    </td>
    <td>
      <img src="assets/preview-artifacts-zh.png" alt="样本对比与权重透视" width="100%" />
      <p>并排对比各组实验的可视化样本并支持灯箱放大，只读统计保留与中间权重磁盘占用，一键复制安全的清理脚本。</p>
    </td>
  </tr>
  <tr>
    <th>实验详情侧滑抽屉</th>
    <th>内置文件预览与语法高亮弹框</th>
  </tr>
  <tr>
    <td>
      <img src="assets/preview-drawer-zh.png" alt="实验详情侧滑抽屉" width="100%" />
      <p>点击任意实验名呼出详情抽屉，浏览完整超参、标注与其它实验存在差异的参数项、全指标最优轮次、范围统计及关联文件。</p>
    </td>
    <td>
      <img src="assets/preview-inspector-zh.png" alt="内置文件预览弹框" width="100%" />
      <p>点击配置或日志芯片直接弹窗预览（JSON/YAML 语法高亮、关键词实时搜索跳转、仅看匹配行、一键复制路径与外部打开兜底）。</p>
    </td>
  </tr>
</table>

---

## 主要功能

- **多布局零配置日志嗅探**：同时支持按实验分子目录与同目录平铺多 CSV/TSV 文件；自动解析 CSV/TSV（兼容 UTF-8 BOM）、Ultralytics YOLO `results.csv`、HuggingFace `trainer_state.json`（含 `checkpoint-*`）、JSONL / OpenMMLab `scalars.json`、多阶段 `training_summary.json` / `validation.json`、YAML/JSON 配置，并在纯 TypeScript 中解码二进制 TensorBoard `events.out.tfevents.*`（免装 Python/TensorFlow）。
- **可排序对比表与基准差异追踪**：支持点击任意表头排序、自定义显示的指标列、切换「仅差异超参」与「仅已选」筛选、固定基准实验自动计算各指标涨跌幅度与趋势线，并内置「智能精选 / Top 5 / 仅异常 / 全部」预设与实验详情侧滑抽屉。
- **60fps 曲线画布与单点排行柱状图**：时序指标使用 `uPlot` 绘制平滑曲线与原始信号阴影，诚实检测可用的 Step / Epoch / 耗时横轴，内置 Log 安全保护与图例独显；仅有单点评估结果时自动转为横向排行对比柱状图。
- **验证样本对比与只读权重清理**：支持跨实验同图比对（点击灯箱放大）；统计 `.pt` / `.pth` / `.safetensors` / `.ckpt` / `.npz` / `.onnx` / `.h5` / `.joblib` 文件大小与比例，永不将最新权重划为中间冗余，仅复制清理命令供确认执行。
- **内置文件预览与诊断工具**：直接在插件内高亮浏览实验配置、摘要与训练日志尾部（支持大于 200KB 文件的安全裁剪提示与搜索高亮定位），不必反复跳转外部编辑器。
- **学术导出与对话联动**：底部悬浮 Dock 支持一键复制 Markdown 或自动加粗最优项的 LaTeX（`booktabs`）表格、将选中实验超参差异与异常上下文挂载至对话输入框，支持顶栏 10 秒实时自动刷新、随系统切换中英文与深浅色主题。

---

## 安装与卸载

> 环境要求：先安装并启动过一次 Antigravity，本机需要有 Node.js `>= 18`。仓库已预置单文件构建产物（`dist/mcp-server.cjs` 与 `dist/ui.html`），无需执行 `npm install` 编译，也不需要管理员权限。

### 方式一：发给 Agent 自动安装（推荐）

将下面这段提示发给 Antigravity 或其他可执行本地命令的 Agent：

> 请帮我安装 Research-Table 插件：https://github.com/TTNMIXX/Research-Table 。请读取仓库中的 README 和安装脚本，直接通过 `scripts/install.ps1`（Windows）或 `scripts/install.sh`（macOS / Linux）完成安装。保留其它已有插件和个人配置，安装完成后刷新 MCP 服务或提醒我打开右侧栏 `+ -> Research-Table` 进行验证。

### 方式二：命令行安装

从 [Releases](https://github.com/TTNMIXX/Research-Table/releases) 下载最新压缩包解压，或克隆仓库后在项目目录运行：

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

安装完成后，在 Antigravity 右侧边栏点击 **`+` -> Research-Table**，或从左侧导航栏全屏打开即可使用。首次打开会自动加载内置演示集（`examples/demo_runs`），也可在对话里直接输入：

- *“打开 Research-Table，对比 `./outputs` 目录下的训练实验”*
- *“在对话里内联对比 `exp01` 和 `exp02` 的超参差异与指标曲线”*
- *“汇总当前实验目录的 NaN 异常告警以及可清理的中间权重空间”*

### 卸载

直接删除本地插件目录即可（可选清理配置持久化目录）：

```powershell
# Windows (PowerShell)
Remove-Item -Recurse -Force "$env:USERPROFILE\.gemini\config\plugins\research-table"
```

```bash
# macOS / Linux
rm -rf ~/.gemini/config/plugins/research-table
```

---

## 支持的日志格式

| 框架 / 训练器 | 自动识别的指标文件 | 自动提取的配置与关联文件 |
| --- | --- | --- |
| **PyTorch / 通用 CSV** | `metrics.csv`, `log.csv`, `history.csv`, `log.tsv`, 平铺 `*.csv` | `config.yaml`, `hparams.yaml`, `config.json`, `metadata.json`, `<同名>.yaml` |
| **多阶段 / 验证 JSON** | `history.json`, `training_history.json`, `training_summary.json`, `validation.json` | 实验级 JSON / CLI 参数、`.pt` / `.npz` / `.onnx` / `.joblib` 权重 |
| **Colab 自动训练套件** | `metrics.csv`, `summary.json` | `status.json`（CLI `--flags`、耗时、退出码）、`train.log`、`plots/*` |
| **Ultralytics YOLO** | `results.csv` | `args.yaml`、验证集可视化图 |
| **HuggingFace / LLaMA-Factory** | `trainer_state.json`（含 `checkpoint-*`）、`trainer_log.jsonl` | `training_args.json`、`all_results.json` |
| **OpenMMLab / MMEngine** | `vis_data/scalars.json` | 同级 `.yaml` / `.json` 配置 |
| **TensorBoard 标量** | `events.out.tfevents.*`（兼容 PyTorch 与 TF2） | 同目录 YAML / JSON 配置 |

<details>
<summary><strong>展开查看 MCP 工具清单、数据目录、常见问题与本地开发命令</strong></summary>

### 内置 MCP 工具（`research-table_table`）

| 工具名称 | 说明 |
| --- | --- |
| `open_research_table` | 扫描指定实验目录或加载演示集，并渲染交互式 Research-Table 面板 |
| `compare_experiments` | 在对话流内联对比指定几组实验的超参差异与最优指标 |
| `summarize_experiments` | 输出精简结构化实验总览（不挂载交互 UI 视图），便于直接由 AI 分析 |

### 安装目录与数据路径

| 路径 | 说明 |
| --- | --- |
| `~/.gemini/config/plugins/research-table/` | 插件清单、Skill 与单文件前后端运行产物目录 |
| `~/.gemini/antigravity/plugin_data/research-table/` | 最近扫描目录、基准实验、置顶指标与语言偏好持久化目录 |

### 常见问题

- **为什么切换目录弹窗提示输入路径，而不是直接打开系统文件夹选择器？**  
  MCP App 视图运行在沙盒 iframe 内，宿主机不向视图暴露系统原生文件选择对话框。将绝对路径粘贴到输入框后点击「切换并扫描」，或从「最近扫描目录」点选即可。
- **同时存在单点汇总指标和多步曲线指标的目录如何展示？**  
  包含多个 Step/Epoch 的指标自动进入 `uPlot` 时序曲线；仅有单次评估得分的指标自动切换为横向排行柱状图，并标出相对基准的涨跌幅。
- **权重清理会直接删除磁盘上的模型吗？**  
  不会。所有分析均以只读方式进行，最新权重永远标记为保留状态，按钮仅复制可审核的终端清理命令到剪贴板。

### 本地二次开发

```bash
npm install
node scripts/generate-demo.mjs
npx tsc --noEmit
npm run build
npm test
```

</details>

---

## 更新日志

### v1.0.0

**新功能**
- **scanner** 支持嵌套实验子目录与同目录平铺多 CSV/TSV 混合目录，自动兼容 UTF-8 BOM、YOLO、HuggingFace、JSONL/OpenMMLab、多阶段 JSON 摘要与纯 TypeScript TensorBoard `tfevents` 标量解码
- **matrix** 推出可排序超参 Diff 对比矩阵，支持基准实验固定与相对涨跌徽章、迷你趋势线、自定义指标列、「仅差异超参 / 仅已选」切换、智能预设及实验详情侧滑抽屉
- **charts** 集成无抖动 60fps `uPlot` 时序曲线画布（EMA 平滑与原始阴影、诚实横轴切换、Log 安全保护、框选缩放及 `NaN`/突增告警），并为单点指标自动渲染横向排行柱状图
- **artifacts** 实现样本图像并排比对与灯箱放大，提供 Checkpoint 保留/可清理空间比例透视及安全清理命令生成
- **inspector** 内置毛玻璃文件预览弹框，支持 YAML/JSON/日志语法高亮、关键词实时搜索跳转与仅看匹配行过滤
- **export** 支持 Markdown 与 LaTeX（`booktabs`）论文表格一键复制、Antigravity 对话上下文挂载、10 秒实时自动刷新与中英双语/深浅主题自适应

完整版本记录见 [CHANGELOG.md](CHANGELOG.md)。

---

## 协议与链接

- **开源协议**：[MIT License](LICENSE)
- **版本发布**：[GitHub Releases](https://github.com/TTNMIXX/Research-Table/releases)
- **问题反馈**：[GitHub Issues](https://github.com/TTNMIXX/Research-Table/issues)（反馈时请附上操作系统、Antigravity 版本与插件版本号）
- **配套扩展**：可在 Google Colab 跑完训练同步回本地后搭配 [agy-colab-panel](https://github.com/cyscjl/agy-colab-panel) 使用
