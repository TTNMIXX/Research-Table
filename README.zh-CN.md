<div align="center">
  <img src="./assets/logo.png" width="96" height="96" alt="Research-Table Logo" />
  <h1>Research-Table</h1>
  <p><strong>专为 Google Antigravity 打造的极简本地深度学习实验看板、超参 Diff 矩阵与 AI 调参工作台</strong></p>
  <p>
    <a href="./README.md">English README</a> ·
    <a href="#核心特性">核心特性</a> ·
    <a href="#快速安装">快速安装</a> ·
    <a href="#支持的日志格式">支持格式</a>
  </p>
</div>

---

**`Research-Table`** 基于 Antigravity 官方原生 **MCP Apps (`@modelcontextprotocol/ext-apps`)** 协议构建，无需启动笨重的 TensorBoard 端口，无需配置云端账号，也不用修改现有训练代码。

只需指向项目的 `./outputs` 或 `./runs` 目录（同时兼容独立实验子文件夹与同目录平铺多 CSV），即可在右侧辅助面板、左侧全屏页或聊天对话流中秒开多实验曲线对比，并一键将异常实验的超参差异与报错日志挂载给 AI 诊断调参。

## ✨ 核心特性

- **零代码侵入、全布局全格式嗅探**：同时支持**每实验独立子目录**与**同目录平铺多个独立命名 CSV/TSV**。自动解析 CSV/TSV（兼容 UTF-8 BOM）、YOLO `results.csv`、HuggingFace `trainer_state.json`（含 `checkpoint-*`）、`*.jsonl`、OpenMMLab `scalars.json`、工程常见 `history.json` / 多阶段 `training_summary.json` / `validation.json`、`metadata.json` 等 YAML/JSON 配置，以及**纯 JS 版 TensorBoard `events.out.tfevents.*` 标量解码器（免装 Python 与 TensorFlow）**。
- **可排序对比表、自定义指标列、详情抽屉 & 文件预览弹框**：点击任意表头按指标最优方向 / 步数 / 耗时 / 超参排序，自由勾选要展示的**指标列**、切换**仅已选**筛选，点击实验名称弹出全量超参数与多维度统计抽屉；配置/摘要/日志支持直接在内置毛玻璃**文件预览弹框**查看（JSON/YAML/日志语法高亮、实时搜索跳转、仅看匹配行、外部打开兜底与一键复制路径），并配合**智能精选 / Top 5 / 仅异常 / 全部**与**仅差异超参**折叠相同参数列。
- **无抖动 `uPlot` 曲线画布 + 单点汇总排行柱状图**：时序指标使用 60fps 毛玻璃浮动 Tooltip（支持 **EMA 平滑 + 原始噪声阴影**、**Log 对数轴安全提示**、**诚实 Step / Epoch / 耗时横轴自动单位**、框选放大及 **`NaN`/`Inf` / Loss 突增告警**）；单点验证指标（如多模型 `MAE` / `R2`）自动切换为横向排行对比条并标注相对基准的涨跌幅。
- **样本并排对比 & 权重安全清理透视**：并排预览验证集可视化图（支持灯箱放大），统计 `.pt` / `.pth` / `.safetensors` / `.ckpt` / `.npz` / `.onnx` / `.h5` / `.joblib` 磁盘占用与保留/可清理比例条（绝不误伤最新权重），支持按选中/全部范围**一键复制安全清理脚本**。
- **论文级 LaTeX / MD 导出 & 实时 AI 副驾驶**：底部 Dock 支持复制 **Markdown 对比表** 或自动加粗最优值的 **`booktabs` LaTeX 论文表格**；一键**挂载对话 / AI 诊断 / 推荐超参**，支持顶栏**实时 10 秒自动刷新**与跟随宿主的双语界面。

## 🚀 快速安装

仓库已预置单文件构建产物（`dist/mcp-server.cjs` 与 `dist/ui.html`），克隆后**无需执行 `npm install` 编译**即可秒装即用：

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

安装后无需重启 Antigravity：可直接在右侧面板点击 `+` 选择 **「Research-Table」**（首次打开自带 4 组仿真对照演示数据：基线组 / ConvNeXt 涨点组 / Swin 过拟合组 / FP16 溢出 NaN 崩溃组），或在对话中直接对 AI 说：
- *“打开 Research-Table，对比当前项目 `./outputs` 下的各组训练实验”*
- *“在对话里内联对比演示实验中涨点组与基线组的超参差异和收敛曲线”*
- *“帮我汇总实验目录中的 NaN 异常告警和可清理的中间权重空间”*

## 📂 支持的日志格式

| 框架 / 训练器 | 自动识别的指标文件 | 自动提取的超参 / 状态文件 |
| :--- | :--- | :--- |
| **通用 PyTorch / CSV** | `metrics.csv`, `log.csv`, `history.csv`, `log.tsv` 或平铺 `*.csv` | `config.yaml`, `hparams.yaml`, `config.json`, `metadata.json`, `<同名>.yaml` |
| **多阶段 / 验证 JSON 工程** | `history.json`, `training_history.json`, `training_summary.json`, `validation.json` | 嵌套超参配置与 `.pt` / `.npz` / `.onnx` / `.joblib` 权重 |
| **Colab 自动训练套件** | `metrics.csv`, `summary.json` | `status.json`（含命令行 `--key val`、耗时、退出码）, `train.log`, `plots/*` |
| **Ultralytics YOLO** | `results.csv` | `args.yaml`, 验证集可视化图 |
| **HuggingFace / LLaMA-Factory** | `trainer_state.json`（含 `checkpoint-*` 子目录）, `trainer_log.jsonl` | `training_args.json`, `all_results.json` |
| **OpenMMLab / MMEngine** | `vis_data/scalars.json` | 同级 `.yaml` / `.json` 配置 |
| **TensorBoard 标量** | `events.out.tfevents.*`（兼容 PyTorch `SummaryWriter` 与 TF2） | 同目录 YAML / JSON 配置 |

## 🛠 本地二次开发

```bash
npm install
node scripts/generate-demo.mjs
npm run build
npm test
```

## 🤝 生态联动推荐

可与 **[agy-colab-panel（Colab 算力面板）](https://github.com/cyscjl/agy-colab-panel)** 搭配使用：在 Colab 抢占 GPU 跑完训练并将 `outputs/` 同步回本地后，直接用 `Research-Table` 对比各轮实验指标并驱动下一轮自动调参。

## 📄 开源协议

基于 [MIT License](./LICENSE) 开源发布。
