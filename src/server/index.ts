import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { ExperimentScanner } from './scanner';
import { PreferencesStore } from './store';
import type { BoardStatePayload, ExperimentRun, RootPreferences } from '../shared/types';

const APP_URI = 'ui://research-table/app.html';
const APP_MIME_TYPE = 'text/html;profile=mcp-app';

function parseCliFlag(flagName: string): string | undefined {
  const prefix = `--${flagName}=`;
  for (let i = 2; i < process.argv.length; i++) {
    const arg = process.argv[i];
    if (arg.startsWith(prefix)) {
      return arg.slice(prefix.length);
    }
    if (arg === `--${flagName}` && i + 1 < process.argv.length) {
      return process.argv[i + 1];
    }
  }
  return undefined;
}

function resolvePluginRoot(): string {
  if (process.env.RESEARCH_TABLE_ROOT) {
    return path.resolve(process.env.RESEARCH_TABLE_ROOT);
  }
  // When bundled to `<plugin>/dist/mcp-server.cjs`, `__dirname` is `<plugin>/dist`
  const fromDist = path.resolve(__dirname, '..');
  if (fs.existsSync(path.join(fromDist, 'plugin.json')) || fs.existsSync(path.join(fromDist, 'package.json'))) {
    return fromDist;
  }
  return process.cwd();
}

const PLUGIN_ROOT = resolvePluginRoot();
const DEMO_ROOT_DIR = path.join(PLUGIN_ROOT, 'examples', 'demo_runs');
const DATA_DIR =
  parseCliFlag('data_dir') ||
  process.env.PLUGIN_DATA ||
  path.join(os.homedir(), '.gemini', 'antigravity', 'plugin_data', 'research-table');

const store = new PreferencesStore(DATA_DIR);
const scanner = new ExperimentScanner();

function readUiHtml(): string {
  const candidates = [
    process.env.RESEARCH_TABLE_UI_HTML,
    path.join(__dirname, 'ui.html'),
    path.join(PLUGIN_ROOT, 'dist', 'ui.html'),
  ].filter((p): p is string => Boolean(p));

  for (const p of candidates) {
    if (fs.existsSync(p)) {
      return fs.readFileSync(p, 'utf8');
    }
  }
  return '<!doctype html><html><body><p>Research-Table UI bundle not found. Run npm run build.</p></body></html>';
}

function resolveDefaultRootDir(requestedRoot?: string): { rootDir: string; isDemoRoot: boolean } {
  const cleaned = requestedRoot ? requestedRoot.trim().replace(/^["']+|["']+$/g, '').trim() : '';
  if (cleaned) {
    if (cleaned === '__DEMO__') {
      return { rootDir: DEMO_ROOT_DIR, isDemoRoot: true };
    }
    const resolved = path.resolve(cleaned);
    const normDemo = path.resolve(DEMO_ROOT_DIR);
    return { rootDir: resolved, isDemoRoot: resolved.toLowerCase() === normDemo.toLowerCase() };
  }

  // 1. Check persisted last visited non-demo root
  const lastRoot = store.getLastRootDir();
  if (lastRoot && fs.existsSync(lastRoot)) {
    const normDemo = path.resolve(DEMO_ROOT_DIR);
    return {
      rootDir: path.resolve(lastRoot),
      isDemoRoot: path.resolve(lastRoot).toLowerCase() === normDemo.toLowerCase(),
    };
  }

  // 2. Check common output subdirectories in current working directory
  const cwd = process.cwd();
  if (path.resolve(cwd).toLowerCase() !== path.resolve(PLUGIN_ROOT).toLowerCase()) {
    for (const sub of ['outputs', 'runs', 'experiments', 'lightning_logs', 'work_dirs', '.']) {
      const candidate = path.resolve(cwd, sub);
      if (fs.existsSync(candidate)) {
        const probe = scanner.scanWorkspace(candidate, 3);
        if (probe.runs.length > 0) {
          return { rootDir: candidate, isDemoRoot: false };
        }
      }
    }
  }

  // 3. Fallback to built-in demo experiments for instant out-of-the-box experience
  if (fs.existsSync(DEMO_ROOT_DIR)) {
    return { rootDir: DEMO_ROOT_DIR, isDemoRoot: true };
  }

  return { rootDir: cwd, isDemoRoot: false };
}

function buildBoardPayload(options: {
  mode: 'board' | 'compare';
  requestedRoot?: string;
  baselineRunId?: string;
  selectedRunIds?: string[];
  focusMetrics?: string[];
  forceRefresh?: boolean;
}): BoardStatePayload {
  const { rootDir, isDemoRoot } = resolveDefaultRootDir(options.requestedRoot);
  let rootExists = false;
  try {
    rootExists = fs.existsSync(rootDir) && fs.statSync(rootDir).isDirectory();
  } catch {
    rootExists = false;
  }

  if (rootExists) {
    store.recordRootVisit(rootDir, isDemoRoot);
  }

  if (rootExists && options.baselineRunId !== undefined) {
    store.updateRootPreferences(rootDir, { baselineRunId: options.baselineRunId });
  }

  const scan = scanner.scanWorkspace(rootDir, 4, Boolean(options.forceRefresh));
  const preferences = store.getRootPreferences(rootDir);

  // Auto-assign sensible default baseline if none saved and demo/multiple runs exist
  if (preferences.baselineRunId === undefined && scan.runs.length >= 2) {
    const baselineCandidate = scan.runs.find((r) => /baseline|base|exp1|v0/i.test(r.name)) || scan.runs[0];
    preferences.baselineRunId = baselineCandidate.id;
  }

  const selectedRunIds =
    options.selectedRunIds && options.selectedRunIds.length > 0
      ? options.selectedRunIds.filter((id) => scan.runs.some((r) => r.id === id || r.name === id))
      : undefined;

  const recentRoots = store.getRecentRoots().filter((r) => {
    try {
      return fs.existsSync(r);
    } catch {
      return false;
    }
  });

  return {
    mode: options.mode,
    rootDir: rootDir.replace(/\\/g, '/'),
    rootExists,
    demoRootDir: DEMO_ROOT_DIR.replace(/\\/g, '/'),
    isDemoRoot,
    scannedAt: new Date().toISOString(),
    runs: scan.runs,
    metricCatalog: scan.metricCatalog,
    hparamKeys: scan.hparamKeys,
    diffHparamKeys: scan.diffHparamKeys,
    preferences,
    recentRoots,
    selectedRunIds,
    focusMetrics: options.focusMetrics,
    totalCheckpointBytes: scan.totalCheckpointBytes,
    totalReclaimableBytes: scan.totalReclaimableBytes,
  };
}

function formatBytes(bytes: number): string {
  if (bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const idx = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  return `${(bytes / Math.pow(1024, idx)).toFixed(idx >= 2 ? 2 : 1)} ${units[idx]}`;
}

function formatModelSummaryText(payload: BoardStatePayload, filterRunIds?: string[]): string {
  const runs: ExperimentRun[] =
    filterRunIds && filterRunIds.length > 0
      ? payload.runs.filter((r) => filterRunIds.includes(r.id) || filterRunIds.includes(r.name))
      : payload.runs;

  const lines: string[] = [];
  lines.push(`# Research-Table Summary`);
  lines.push(`- Root: \`${payload.rootDir}\`${payload.isDemoRoot ? ' *(built-in demo dataset)*' : ''}`);
  lines.push(`- Runs discovered: **${runs.length}** (Total checkpoints: ${formatBytes(payload.totalCheckpointBytes)}, reclaimable intermediate: ${formatBytes(payload.totalReclaimableBytes)})`);

  if (!payload.rootExists) {
    lines.push(`- Status: Directory does not exist or cannot be accessed.`);
    return lines.join('\n');
  }
  if (runs.length === 0) {
    lines.push(`- Status: No experiment logs detected under this folder.`);
    return lines.join('\n');
  }

  const topMetrics = payload.metricCatalog.slice(0, 4);
  if (payload.diffHparamKeys.length > 0) {
    lines.push(`- Varying Hyperparameters: ${payload.diffHparamKeys.slice(0, 8).map((k) => `\`${k}\``).join(', ')}`);
  }

  lines.push('');
  lines.push('## Runs Overview');
  for (const r of runs.slice(0, 15)) {
    const metricSnippets = topMetrics
      .filter((m) => r.metrics[m.key])
      .map((m) => {
        const ms = r.metrics[m.key];
        return `${m.key}: best=${Number(ms.best.toPrecision(4))} (last=${Number(ms.last.toPrecision(4))})`;
      })
      .join(' | ');
    const diffHp = payload.diffHparamKeys
      .slice(0, 5)
      .filter((k) => r.hparams[k] !== undefined)
      .map((k) => `${k}=${r.hparams[k]}`)
      .join(', ');
    const anom = r.anomalies.length > 0 ? ` [ANOMALIES: ${r.anomalies.map((a) => a.message).join('; ')}]` : '';
    lines.push(
      `- **${r.name}** (\`${r.status}\`, steps=${r.totalSteps}${r.maxEpoch !== null ? `, epoch=${r.maxEpoch}` : ''})${diffHp ? ` — {${diffHp}}` : ''}${metricSnippets ? ` -> ${metricSnippets}` : ''}${anom}`,
    );
  }

  return lines.join('\n');
}

const server = new McpServer({
  name: 'research-table',
  version: '1.0.0',
});

// 1. Register UI HTML Resource
server.registerResource(
  'Research-Table App',
  APP_URI,
  {
    description: 'Interactive local ML experiment tracker, hyperparameter diff matrix, and jitter-free uPlot metrics canvas.',
    mimeType: APP_MIME_TYPE,
    _meta: {
      ui: {
        prefersBorder: false,
      },
    },
  },
  async () => ({
    contents: [
      {
        uri: APP_URI,
        mimeType: APP_MIME_TYPE,
        text: readUiHtml(),
        _meta: {
          ui: {
            prefersBorder: false,
          },
        },
      },
    ],
  }),
);

// 2. Primary Side-Pane & Global Entrypoint Tool
server.registerTool(
  'open_research_table',
  {
    title: 'Research-Table',
    description:
      'Open or refresh Research-Table in the side pane to inspect ML training runs, compare varying hyperparameters, plot smoothed metric curves, preview validation images, and check checkpoint disk usage. All arguments are optional.',
    inputSchema: {
      rootDir: z
        .string()
        .optional()
        .describe('Absolute path to the experiments root folder (e.g. D:/project/outputs). Omit to open the most recent workspace or built-in demo.'),
      baselineRunId: z.string().optional().describe('Optional run ID to pin as comparison baseline.'),
      selectedRunIds: z.array(z.string()).optional().describe('Optional subset of run IDs to highlight.'),
      focusMetrics: z.array(z.string()).optional().describe('Optional metric names to plot first (e.g. ["val/mIoU", "train/loss"]).'),
    },
    _meta: {
      ui: {
        resourceUri: APP_URI,
        visibility: ['model', 'app'],
      },
      'com.google.antigravity/ui': {
        entrypoints: [
          { type: 'aux_pane', title: 'Research-Table' },
          { type: 'global', title: 'Research-Table' },
        ],
      },
    },
  },
  async (args) => {
    const payload = buildBoardPayload({
      mode: 'board',
      requestedRoot: args?.rootDir,
      baselineRunId: args?.baselineRunId,
      selectedRunIds: args?.selectedRunIds,
      focusMetrics: args?.focusMetrics,
    });
    return {
      content: [{ type: 'text', text: formatModelSummaryText(payload, args?.selectedRunIds) }],
      structuredContent: payload as unknown as Record<string, unknown>,
    };
  },
);

// 3. Inline Conversation Comparison Card Tool
server.registerTool(
  'compare_experiments',
  {
    title: 'Compare Experiments Inline',
    description:
      'Render an interactive inline comparison chart and hyperparameter diff card directly in the chat message for 2 or more training runs.',
    inputSchema: {
      rootDir: z.string().optional().describe('Path to experiment root directory.'),
      runIds: z.array(z.string()).optional().describe('Run IDs or names to compare.'),
      metrics: z.array(z.string()).optional().describe('Specific metric keys to plot in the comparison card.'),
      baselineRunId: z.string().optional().describe('Optional baseline run ID for relative delta badges.'),
    },
    _meta: {
      ui: {
        resourceUri: APP_URI,
        visibility: ['model', 'app'],
      },
    },
  },
  async (args) => {
    const payload = buildBoardPayload({
      mode: 'compare',
      requestedRoot: args?.rootDir,
      baselineRunId: args?.baselineRunId,
      selectedRunIds: args?.runIds,
      focusMetrics: args?.metrics,
    });
    return {
      content: [{ type: 'text', text: formatModelSummaryText(payload, args?.runIds) }],
      structuredContent: payload as unknown as Record<string, unknown>,
    };
  },
);

// 4. Silent Model-Only Query Tool (no UI popup)
server.registerTool(
  'summarize_experiments',
  {
    title: 'Summarize Experiments Data',
    description:
      'Query local training runs, hyperparameter differences, best metrics, checkpoint sizes, and NaN/spike anomalies as structured text without opening a UI view.',
    inputSchema: {
      rootDir: z.string().optional().describe('Absolute path to the experiments directory.'),
      includeLogTailRunId: z.string().optional().describe('Optional run ID to include the last 50 lines of train.log for debugging.'),
    },
    _meta: {
      ui: {
        visibility: ['model'],
      },
    },
  },
  async (args) => {
    const payload = buildBoardPayload({
      mode: 'board',
      requestedRoot: args?.rootDir,
    });
    let text = formatModelSummaryText(payload);
    if (args?.includeLogTailRunId) {
      const series = scanner.getRunSeries(payload.rootDir, args.includeLogTailRunId, 100, 50);
      if (series?.logTail) {
        text += `\n\n## Log Tail (${args.includeLogTailRunId})\n\`\`\`text\n${series.logTail}\n\`\`\``;
      }
    }
    return {
      content: [{ type: 'text', text }],
    };
  },
);

// 5. App-Only Tool: Switch/Refresh Root Directory
server.registerTool(
  'app_scan_board',
  {
    title: 'Scan Workspace Board',
    description: 'App-only: scan a target root folder (or "__DEMO__") and return updated board metadata.',
    inputSchema: {
      rootDir: z.string().optional(),
      mode: z.enum(['board', 'compare']).optional(),
      forceRefresh: z.boolean().optional(),
    },
    _meta: {
      ui: {
        visibility: ['app'],
      },
    },
  },
  async (args) => {
    const payload = buildBoardPayload({
      mode: args?.mode || 'board',
      requestedRoot: args?.rootDir,
      forceRefresh: args?.forceRefresh,
    });
    return {
      content: [{ type: 'text', text: 'ok' }],
      structuredContent: payload as unknown as Record<string, unknown>,
    };
  },
);

// 6. App-Only Tool: Fetch Full/Downsampled Time-Series & Log Tails
server.registerTool(
  'app_fetch_series',
  {
    title: 'Fetch Run Time-Series',
    description: 'App-only: load full or downsampled scalar curves and recent log lines for selected runs.',
    inputSchema: {
      rootDir: z.string(),
      runIds: z.array(z.string()),
      maxPoints: z.number().int().min(100).max(5000).optional(),
      tailLines: z.number().int().min(0).max(200).optional(),
    },
    _meta: {
      ui: {
        visibility: ['app'],
      },
    },
  },
  async (args) => {
    const maxPts = args.maxPoints ?? 1500;
    const tail = args.tailLines ?? 50;
    const seriesMap: Record<string, unknown> = {};
    for (const id of args.runIds.slice(0, 64)) {
      const s = scanner.getRunSeries(args.rootDir, id, maxPts, tail);
      if (s) {
        seriesMap[id] = s;
      }
    }
    return {
      content: [{ type: 'text', text: `Loaded series for ${Object.keys(seriesMap).length} runs` }],
      structuredContent: { seriesMap },
    };
  },
);

const TEXT_VIEW_EXTS = new Set([
  '.json',
  '.yaml',
  '.yml',
  '.toml',
  '.log',
  '.txt',
  '.csv',
  '.tsv',
  '.md',
  '.ini',
  '.cfg',
  '.py',
  '.sh',
  '.ps1',
]);

function resolveSafePathInRoot(
  rootDir: string,
  absPath: string,
): { ok: true; resolvedRoot: string; resolvedFile: string; relPath: string; stat: fs.Stats } | { ok: false; error: string } {
  try {
    const resolvedRoot = path.resolve(rootDir);
    const resolvedFile = path.resolve(absPath);
    if (!fs.existsSync(resolvedRoot) || !fs.existsSync(resolvedFile)) {
      return { ok: false, error: 'Artifact outside workspace root or not found.' };
    }
    const realRoot = fs.realpathSync(resolvedRoot);
    const realFile = fs.realpathSync(resolvedFile);
    const normRoot = process.platform === 'win32' ? realRoot.toLowerCase() : realRoot;
    const normFile = process.platform === 'win32' ? realFile.toLowerCase() : realFile;
    const relCheck = path.relative(normRoot, normFile);
    if (!relCheck || relCheck.startsWith('..') || path.isAbsolute(relCheck)) {
      return { ok: false, error: 'Artifact outside workspace root or not found.' };
    }
    const stat = fs.statSync(realFile);
    if (!stat.isFile()) {
      return { ok: false, error: 'Target is not a regular file.' };
    }
    const relPath = path.relative(realRoot, realFile);
    return { ok: true, resolvedRoot: realRoot, resolvedFile: realFile, relPath, stat };
  } catch {
    return { ok: false, error: 'Artifact outside workspace root or not found.' };
  }
}

// 7. App-Only Tool: Fetch Local Image Artifact as Data URI
server.registerTool(
  'app_fetch_artifact',
  {
    title: 'Fetch Image Artifact',
    description: 'App-only: safely read an image inside rootDir and return a data URI for preview.',
    inputSchema: {
      rootDir: z.string(),
      absPath: z.string(),
    },
    _meta: {
      ui: {
        visibility: ['app'],
      },
    },
  },
  async (args) => {
    const safe = resolveSafePathInRoot(args.rootDir, args.absPath);
    if (!safe.ok) {
      return {
        isError: true,
        content: [{ type: 'text', text: safe.error }],
      };
    }

    const { resolvedFile, stat } = safe;
    if (stat.size > 8 * 1024 * 1024) {
      return {
        isError: true,
        content: [{ type: 'text', text: 'Image exceeds 8 MiB preview limit.' }],
      };
    }

    const ext = path.extname(resolvedFile).toLowerCase();
    const mimeMap: Record<string, string> = {
      '.png': 'image/png',
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.webp': 'image/webp',
      '.svg': 'image/svg+xml',
    };
    const mimeType = mimeMap[ext];
    if (!mimeType) {
      return {
        isError: true,
        content: [{ type: 'text', text: 'Unsupported image format.' }],
      };
    }

    const b64 = fs.readFileSync(resolvedFile).toString('base64');
    return {
      content: [{ type: 'text', text: 'ok' }],
      structuredContent: {
        absPath: resolvedFile,
        name: path.basename(resolvedFile),
        mimeType,
        sizeBytes: stat.size,
        dataUri: `data:${mimeType};base64,${b64}`,
      },
    };
  },
);

// 8. App-Only Tool: Safely Inspect Config / Log / Summary Text File Inside rootDir
server.registerTool(
  'app_read_file',
  {
    title: 'Read Config or Log File',
    description: 'App-only: safely inspect a config, summary, or log text file inside rootDir for in-app preview.',
    inputSchema: {
      rootDir: z.string(),
      absPath: z.string(),
      maxBytes: z.number().int().min(4096).max(512 * 1024).optional(),
    },
    _meta: {
      ui: {
        visibility: ['app'],
      },
    },
  },
  async (args) => {
    const safe = resolveSafePathInRoot(args.rootDir, args.absPath);
    if (!safe.ok) {
      return {
        isError: true,
        content: [{ type: 'text', text: safe.error }],
      };
    }

    const { resolvedFile, relPath, stat } = safe;
    const ext = path.extname(resolvedFile).toLowerCase();
    if (!TEXT_VIEW_EXTS.has(ext)) {
      return {
        isError: true,
        content: [{ type: 'text', text: 'Unsupported binary or non-text file format.' }],
      };
    }

    const limit = args.maxBytes ?? 200 * 1024;
    let content = '';
    let truncated: 'none' | 'head' | 'tail' = 'none';

    if (stat.size <= limit) {
      content = fs.readFileSync(resolvedFile, 'utf8').replace(/^\uFEFF/, '');
      if (ext === '.json') {
        try {
          content = JSON.stringify(JSON.parse(content), null, 2);
        } catch {
          // Keep original text if invalid JSON
        }
      }
    } else if (ext === '.log' || ext === '.txt') {
      const fd = fs.openSync(resolvedFile, 'r');
      try {
        const buf = Buffer.alloc(limit);
        const start = Math.max(0, stat.size - limit);
        const bytesRead = fs.readSync(fd, buf, 0, limit, start);
        let raw = buf.toString('utf8', 0, bytesRead).replace(/^\uFEFF/, '');
        if (start > 0) {
          const nlIdx = raw.indexOf('\n');
          if (nlIdx >= 0 && nlIdx < raw.length - 1) {
            raw = raw.slice(nlIdx + 1);
          }
        }
        content = raw;
        truncated = 'head';
      } finally {
        fs.closeSync(fd);
      }
    } else {
      const fd = fs.openSync(resolvedFile, 'r');
      try {
        const buf = Buffer.alloc(limit);
        const bytesRead = fs.readSync(fd, buf, 0, limit, 0);
        content = buf.toString('utf8', 0, bytesRead).replace(/^\uFEFF/, '');
        truncated = 'tail';
      } finally {
        fs.closeSync(fd);
      }
    }

    const lineCount = content ? content.split(/\r?\n/).length : 0;
    return {
      content: [{ type: 'text', text: 'ok' }],
      structuredContent: {
        absPath: resolvedFile,
        name: path.basename(resolvedFile),
        relPath: relPath.replace(/\\/g, '/'),
        ext,
        sizeBytes: stat.size,
        lineCount,
        truncated,
        content,
      },
    };
  },
);

// 8. App-Only Tool: Save User Preferences Eagerly
server.registerTool(
  'app_save_preferences',
  {
    title: 'Save Board Preferences',
    description: 'App-only: eagerly persist UI preferences for the active root directory.',
    inputSchema: {
      rootDir: z.string(),
      patch: z.object({
        baselineRunId: z.string().nullable().optional(),
        pinnedMetrics: z.array(z.string()).optional(),
        tableMetrics: z.array(z.string()).optional(),
        hiddenRunIds: z.array(z.string()).optional(),
        selectionPreset: z.enum(['smart', 'top5', 'anomalies', 'all', 'custom']).optional(),
        smoothing: z.number().min(0).max(0.99).optional(),
        xAxis: z.enum(['step', 'epoch', 'time']).optional(),
        logScale: z.boolean().optional(),
        diffOnly: z.boolean().optional(),
        localeOverride: z.enum(['auto', 'zh', 'en']).optional(),
      }),
    },
    _meta: {
      ui: {
        visibility: ['app'],
      },
    },
  },
  async (args) => {
    const updated: RootPreferences = store.updateRootPreferences(args.rootDir, args.patch);
    return {
      content: [{ type: 'text', text: 'saved' }],
      structuredContent: { preferences: updated },
    };
  },
);

async function main(): Promise<void> {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  process.stderr.write(`[research-table] Fatal error: ${err instanceof Error ? err.stack : String(err)}\n`);
  process.exit(1);
});
