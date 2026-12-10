import type { ComponentChildren } from 'preact';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { App as McpApp, applyDocumentTheme, applyHostStyleVariables } from '@modelcontextprotocol/ext-apps';
import { z } from 'zod';
import { ChartCard } from './ChartCard';
import {
  IconActivity,
  IconAlert,
  IconArrowDown,
  IconArrowUp,
  IconChart,
  IconCheck,
  IconChevronDown,
  IconChevronLeft,
  IconChevronRight,
  IconColumns,
  IconCopy,
  IconCrown,
  IconExternalLink,
  IconFile,
  IconFolder,
  IconGlobe,
  IconHardDrive,
  IconHelp,
  IconImages,
  IconLayers,
  IconLogo,
  IconMinus,
  IconPaperclip,
  IconPin,
  IconRefresh,
  IconSearch,
  IconSliders,
  IconSparkles,
  IconTable,
  IconTerminal,
  IconTrash,
  IconX,
} from './Icons';
import { MESSAGES, resolveLocale } from '@shared/i18n';
import type {
  ArtifactInfo,
  BoardStatePayload,
  ExperimentRun,
  LocaleMode,
  MetricCatalogEntry,
  RootPreferences,
  RunSeriesData,
  RunStatus,
  SelectionPreset,
  XAxisMode,
} from '@shared/types';

const PALETTE = [
  '#10b981', // emerald
  '#38bdf8', // sky
  '#f59e0b', // amber
  '#ec4899', // pink
  '#a78bfa', // violet
  '#2dd4bf', // teal
  '#fb7185', // rose
  '#84cc16', // lime
];

type OpenMenu = 'none' | 'root' | 'help' | 'preset' | 'metrics' | 'tableCols' | 'chartRuns' | 'copy';
type SortState = { key: string; dir: 'asc' | 'desc' } | null;
type OverlayPhase = 'closed' | 'entering' | 'open' | 'closing';
type ToastTone = 'success' | 'info' | 'error';

interface FileViewerPayload {
  absPath: string;
  name: string;
  relPath: string;
  ext: string;
  sizeBytes: number;
  lineCount: number;
  truncated: 'none' | 'head' | 'tail';
  content: string;
}

function toFileUri(absPath: string): string {
  const norm = absPath.replace(/\\/g, '/');
  const encoded = norm
    .split('/')
    .map((seg, idx) => (idx === 0 && /^[a-zA-Z]:$/.test(seg) ? seg : encodeURIComponent(seg)))
    .join('/');
  return encoded.startsWith('/') ? `file://${encoded}` : `file:///${encoded}`;
}

function normalizeRootCompare(p: string): string {
  const cleaned = p.trim().replace(/^["']+|["']+$/g, '').trim().replace(/\\/g, '/').replace(/\/+$/, '');
  return /^[a-zA-Z]:/.test(cleaned) ? cleaned.toLowerCase() : cleaned;
}

function getRunInspectableFiles(run: ExperimentRun): ArtifactInfo[] {
  return [...run.configFiles, ...(run.logFile ? [run.logFile] : [])];
}

function renderSearchHighlightedText(text: string, query: string): ComponentChildren {
  if (!query) return text;
  const lowerText = text.toLowerCase();
  const lowerQuery = query.toLowerCase();
  const parts: ComponentChildren[] = [];
  let cursor = 0;
  let idx = lowerText.indexOf(lowerQuery, cursor);
  while (idx !== -1) {
    if (idx > cursor) parts.push(text.slice(cursor, idx));
    parts.push(<mark className="rt-code-mark">{text.slice(idx, idx + query.length)}</mark>);
    cursor = idx + query.length;
    idx = lowerText.indexOf(lowerQuery, cursor);
  }
  if (cursor < text.length) parts.push(text.slice(cursor));
  return parts.length > 0 ? parts : text;
}

function renderHighlightedCodeLine(line: string, ext: string, query: string): ComponentChildren {
  if (!line) return ' ';
  if (query && line.toLowerCase().includes(query.toLowerCase())) {
    return renderSearchHighlightedText(line, query);
  }
  if (ext === '.json') {
    const kvMatch = line.match(/^(\s*)"([^"]+)"(\s*:\s*)(.*)$/);
    if (kvMatch) {
      const [, indent, keyName, colon, rest] = kvMatch;
      let valClass = '';
      if (/^(true|false|null)\b/.test(rest)) valClass = 'rt-tok-kw';
      else if (/^-?\d/.test(rest)) valClass = 'rt-tok-num';
      else if (rest.startsWith('"')) valClass = 'rt-tok-str';
      return (
        <>
          {indent}
          <span className="rt-tok-key">"{keyName}"</span>
          <span className="rt-tok-punc">{colon}</span>
          {valClass ? <span className={valClass}>{rest}</span> : rest}
        </>
      );
    }
    const trimmed = line.trim();
    if (trimmed.startsWith('"')) {
      const indentLen = line.indexOf('"');
      return (
        <>
          {line.slice(0, indentLen)}
          <span className="rt-tok-str">{line.slice(indentLen)}</span>
        </>
      );
    }
    if (/^-?\d/.test(trimmed)) {
      const indentLen = line.length - line.trimStart().length;
      return (
        <>
          {line.slice(0, indentLen)}
          <span className="rt-tok-num">{line.slice(indentLen)}</span>
        </>
      );
    }
  } else if (ext === '.yaml' || ext === '.yml') {
    if (/^\s*#/.test(line)) {
      return <span className="rt-tok-comment">{line}</span>;
    }
    const yamlMatch = line.match(/^(\s*-?\s*)([A-Za-z0-9_.-]+)(\s*:\s*)(.*)$/);
    if (yamlMatch) {
      const [, indent, keyName, colon, rest] = yamlMatch;
      return (
        <>
          {indent}
          <span className="rt-tok-key">{keyName}</span>
          <span className="rt-tok-punc">{colon}</span>
          <span>{rest}</span>
        </>
      );
    }
  }
  return line;
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const idx = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  return `${(bytes / Math.pow(1024, idx)).toFixed(idx >= 2 ? 2 : 1)} ${units[idx]}`;
}

function formatDuration(sec?: number | null): string {
  if (sec === null || sec === undefined || !Number.isFinite(sec)) return '—';
  if (sec < 60) return `${Math.round(sec)}s`;
  if (sec < 3600) return `${Math.floor(sec / 60)}m ${Math.round(sec % 60)}s`;
  const h = Math.floor(sec / 3600);
  const m = Math.round((sec % 3600) / 60);
  return `${h}h ${m}m`;
}

function formatNum(val: number): string {
  if (!Number.isFinite(val)) return 'NaN';
  const abs = Math.abs(val);
  if (abs === 0) return '0';
  if (abs < 0.001 || abs >= 100000) return val.toExponential(2);
  return Number(val.toPrecision(4)).toString();
}

function escapeLatex(text: string): string {
  return text
    .replace(/\\/g, '\\textbackslash{}')
    .replace(/([&%$#_{}])/g, '\\$1')
    .replace(/~/g, '\\textasciitilde{}')
    .replace(/\^/g, '\\textasciicircum{}');
}

function buildSafeCleanupCommand(items: Array<{ runName: string; ck: ArtifactInfo }>, totalBytes: number): string {
  const isWin = items.some((it) => /^[a-zA-Z]:/.test(it.ck.absPath) || it.ck.absPath.includes('\\'));
  const lines = [
    `# Research-Table safe cleanup script (${items.length} intermediate checkpoints, ~${formatBytes(totalBytes)})`,
    `# Review the file paths carefully before running in your terminal.`,
  ];
  for (const { runName, ck } of items) {
    if (isWin) {
      const winPath = ck.absPath.replace(/\//g, '\\').replace(/'/g, "''");
      lines.push(`Remove-Item -LiteralPath '${winPath}' # [${runName}] ${formatBytes(ck.sizeBytes)}`);
    } else {
      const posixPath = ck.absPath.replace(/'/g, "'\\''");
      lines.push(`rm -f '${posixPath}' # [${runName}] ${formatBytes(ck.sizeBytes)}`);
    }
  }
  return lines.join('\n');
}

async function copyTextSafe(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback to execCommand below
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

function pickBestDefaultAxis(runs: ExperimentRun[], saved?: XAxisMode): XAxisMode {
  const has = {
    step: runs.some((r) => r.availableAxes?.step),
    epoch: runs.some((r) => r.availableAxes?.epoch),
    time: runs.some((r) => r.availableAxes?.time),
  };
  if (saved && has[saved]) return saved;
  if (has.epoch && !has.step) return 'epoch';
  if (has.step) return 'step';
  if (has.epoch) return 'epoch';
  if (has.time) return 'time';
  return 'step';
}

function computePresetSelection(
  runs: ExperimentRun[],
  metricCatalog: MetricCatalogEntry[],
  baselineId: string | null,
  preset: SelectionPreset,
): Set<string> {
  if (runs.length === 0) return new Set();

  const primary = metricCatalog[0];
  const sortByPrimary = (list: ExperimentRun[]): ExperimentRun[] => {
    if (!primary) return list;
    return [...list].sort((a, b) => {
      const ma = a.metrics[primary.key];
      const mb = b.metrics[primary.key];
      if (!ma && !mb) return 0;
      if (!ma) return 1;
      if (!mb) return -1;
      return primary.direction === 'min' ? ma.best - mb.best : mb.best - ma.best;
    });
  };

  if (preset === 'all') {
    return new Set(runs.map((r) => r.id));
  }

  if (preset === 'anomalies') {
    return new Set(runs.filter((r) => r.status === 'failed' || r.anomalies.length > 0).map((r) => r.id));
  }

  if (preset === 'top5') {
    return new Set(sortByPrimary(runs).slice(0, 5).map((r) => r.id));
  }

  if (runs.length <= 6) {
    return new Set(runs.map((r) => r.id));
  }

  const picked = new Set<string>();
  const addId = (id: string) => {
    if (picked.size < 6) picked.add(id);
  };

  if (baselineId && runs.some((r) => r.id === baselineId)) {
    addId(baselineId);
  }
  for (const r of runs) {
    if (r.status === 'running') addId(r.id);
  }

  const viable = runs.filter((r) => !(r.totalSteps < 3 && r.status !== 'running' && r.anomalies.length === 0));
  for (const r of sortByPrimary(viable).slice(0, 3)) {
    addId(r.id);
  }

  const latestFailed = [...runs]
    .filter((r) => r.status === 'failed' || r.anomalies.length > 0)
    .sort((a, b) => b.updatedAtMs - a.updatedAtMs)[0];
  if (latestFailed) {
    addId(latestFailed.id);
  }

  if (picked.size === 0) {
    for (const r of runs.slice(0, 5)) picked.add(r.id);
  }
  return picked;
}

function Sparkline({ points, color }: { points: number[]; color: string }) {
  if (!points || points.length < 2) return null;
  let min = Infinity;
  let max = -Infinity;
  for (const v of points) {
    if (v < min) min = v;
    if (v > max) max = v;
  }
  const span = max - min || 1;
  const w = 44;
  const h = 14;
  const coords = points
    .map((v, i) => {
      const x = (i / (points.length - 1)) * w;
      const y = h - 2 - ((v - min) / span) * (h - 4);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <svg width={w} height={h} style={{ verticalAlign: 'middle', marginLeft: 7, opacity: 0.9, flexShrink: 0 }}>
      <polyline
        fill="none"
        stroke={color}
        stroke-width="1.65"
        stroke-linecap="round"
        stroke-linejoin="round"
        points={coords}
      />
    </svg>
  );
}

const STATUS_RANK: Record<RunStatus, number> = {
  running: 0,
  failed: 1,
  stopped: 2,
  succeeded: 3,
  completed: 4,
};

interface Props {
  mcpApp: McpApp;
}

export function ResearchTableView({ mcpApp }: Props) {
  const [board, setBoard] = useState<BoardStatePayload | null>(null);
  const [rootInput, setRootInput] = useState('');
  const [openMenu, setOpenMenu] = useState<OpenMenu>('none');
  const shellRef = useRef<HTMLDivElement>(null);
  const rootInputRef = useRef<HTMLInputElement>(null);
  const fileCodeRef = useRef<HTMLDivElement>(null);
  const mountedRef = useRef<boolean>(true);
  const hasReceivedToolResultRef = useRef<boolean>(false);
  const hasHostThemeRef = useRef<boolean>(false);
  const lastRootRef = useRef<string>('');
  const preserveSelectionRef = useRef<boolean>(false);
  const scanRequestIdRef = useRef<number>(0);
  const refreshDoneTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const toastExitTimerRef = useRef<number | null>(null);
  const toastRafRef = useRef<number | null>(null);
  const drawerCloseTimerRef = useRef<number | null>(null);
  const drawerRafRef = useRef<number | null>(null);
  const fileCloseTimerRef = useRef<number | null>(null);
  const fileRafRef = useRef<number | null>(null);
  const fileViewerReqIdRef = useRef<number>(0);
  const lightboxCloseTimerRef = useRef<number | null>(null);
  const lightboxRafRef = useRef<number | null>(null);
  const fetchedSeriesRef = useRef<Set<string>>(new Set());
  const lastScanKeyRef = useRef<string>('');
  const fetchingImagesRef = useRef<Set<string>>(new Set());
  const prevSelectedCountRef = useRef<number | null>(null);
  const tabsListRef = useRef<HTMLElement>(null);
  const tabRefs = useRef<Record<'overview' | 'charts' | 'artifacts', HTMLButtonElement | null>>({
    overview: null,
    charts: null,
    artifacts: null,
  });
  const tabsMeasuredRef = useRef<boolean>(false);
  const [tabInk, setTabInk] = useState<{ left: number; width: number; ready: boolean }>({
    left: 0,
    width: 0,
    ready: false,
  });

  const [loading, setLoading] = useState(true);
  const [showSkeleton, setShowSkeleton] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [liveRefresh, setLiveRefresh] = useState(false);
  const [activeTab, setActiveTab] = useState<'overview' | 'charts' | 'artifacts'>('overview');
  const [tabSwitchCount, setTabSwitchCount] = useState(0);
  const [dockFadeIn, setDockFadeIn] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [preset, setPreset] = useState<SelectionPreset>('smart');
  const [activeMetrics, setActiveMetrics] = useState<string[]>([]);
  const [tableMetricKeys, setTableMetricKeys] = useState<string[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedOnlyTable, setSelectedOnlyTable] = useState(false);
  const [sortState, setSortState] = useState<SortState>(null);
  const [inspectedRunId, setInspectedRunId] = useState<string | null>(null);
  const [drawerRun, setDrawerRun] = useState<ExperimentRun | null>(null);
  const [drawerPhase, setDrawerPhase] = useState<OverlayPhase>('closed');
  const [ckptScope, setCkptScope] = useState<'selected' | 'all'>('selected');

  // File Inspector Modal state
  const [fileViewerPhase, setFileViewerPhase] = useState<OverlayPhase>('closed');
  const [fileViewerTabs, setFileViewerTabs] = useState<ArtifactInfo[]>([]);
  const [fileViewerActive, setFileViewerActive] = useState<ArtifactInfo | null>(null);
  const [fileViewerData, setFileViewerData] = useState<FileViewerPayload | null>(null);
  const [fileViewerLoading, setFileViewerLoading] = useState(false);
  const [fileViewerError, setFileViewerError] = useState<string | null>(null);
  const [fileViewerQuery, setFileViewerQuery] = useState('');
  const [fileViewerMatchesOnly, setFileViewerMatchesOnly] = useState(false);
  const [fileViewerMatchPos, setFileViewerMatchPos] = useState(0);
  const [fileViewerShowAll, setFileViewerShowAll] = useState(false);

  // Preferences
  const [diffOnly, setDiffOnly] = useState(true);
  const [baselineId, setBaselineId] = useState<string | null>(null);
  const [smoothing, setSmoothing] = useState(0.5);
  const [logScale, setLogScale] = useState(false);
  const [xAxis, setXAxis] = useState<XAxisMode>('step');
  const [localeOverride, setLocaleOverride] = useState<LocaleMode>('auto');

  // Host capabilities & theme
  const [theme, setTheme] = useState<'light' | 'dark'>(() =>
    typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: light)').matches ? 'light' : 'dark',
  );
  const [hostLocale, setHostLocale] = useState<string>('zh-CN');
  const [canMessage, setCanMessage] = useState(false);
  const [canUpdateContext, setCanUpdateContext] = useState(false);

  // Series, images, logs
  const [seriesMap, setSeriesMap] = useState<Record<string, RunSeriesData>>({});
  const [imageCache, setImageCache] = useState<Record<string, string>>({});
  const [imageErrors, setImageErrors] = useState<Record<string, boolean>>({});
  const imageCacheRef = useRef<Record<string, string>>({});
  imageCacheRef.current = imageCache;
  const [selectedImageName, setSelectedImageName] = useState<string>('');
  const [selectedLogRunId, setSelectedLogRunId] = useState<string>('');
  const [lightboxSrc, setLightboxSrc] = useState<string | null>(null);
  const [lightboxPhase, setLightboxPhase] = useState<OverlayPhase>('closed');
  const [toast, setToast] = useState<{ msg: string; tone: ToastTone } | null>(null);
  const [toastVisible, setToastVisible] = useState(false);

  const locale = useMemo(() => resolveLocale(localeOverride, hostLocale), [localeOverride, hostLocale]);
  const t = MESSAGES[locale];

  const showToast = useCallback((msg: string, tone: ToastTone = 'success') => {
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    if (toastExitTimerRef.current !== null) window.clearTimeout(toastExitTimerRef.current);
    if (toastRafRef.current !== null) cancelAnimationFrame(toastRafRef.current);
    setToast({ msg, tone });
    setToastVisible(false);
    toastRafRef.current = requestAnimationFrame(() => {
      toastRafRef.current = requestAnimationFrame(() => {
        setToastVisible(true);
        toastRafRef.current = null;
      });
    });
    toastTimerRef.current = window.setTimeout(() => {
      setToastVisible(false);
      toastTimerRef.current = null;
      toastExitTimerRef.current = window.setTimeout(() => {
        setToast(null);
        toastExitTimerRef.current = null;
      }, 240);
    }, 2450);
  }, []);

  const switchTab = useCallback((nextTab: 'overview' | 'charts' | 'artifacts') => {
    setActiveTab((prev) => {
      if (prev === nextTab) return prev;
      setTabSwitchCount((c) => c + 1);
      return nextTab;
    });
  }, []);

  const openRunDrawer = useCallback(
    (runId: string) => {
      if (!board) return;
      const run = board.runs.find((r) => r.id === runId);
      if (!run) return;
      if (drawerCloseTimerRef.current !== null) {
        window.clearTimeout(drawerCloseTimerRef.current);
        drawerCloseTimerRef.current = null;
      }
      if (drawerRafRef.current !== null) {
        cancelAnimationFrame(drawerRafRef.current);
        drawerRafRef.current = null;
      }
      setInspectedRunId(runId);
      setDrawerRun(run);
      if (drawerPhase === 'open') {
        return;
      }
      setDrawerPhase('entering');
      drawerRafRef.current = requestAnimationFrame(() => {
        drawerRafRef.current = requestAnimationFrame(() => {
          setDrawerPhase('open');
          drawerRafRef.current = null;
        });
      });
    },
    [board, drawerPhase],
  );

  const closeRunDrawer = useCallback(() => {
    setInspectedRunId(null);
    if (drawerRafRef.current !== null) {
      cancelAnimationFrame(drawerRafRef.current);
      drawerRafRef.current = null;
    }
    if (drawerCloseTimerRef.current !== null) {
      window.clearTimeout(drawerCloseTimerRef.current);
      drawerCloseTimerRef.current = null;
    }
    setDrawerPhase((prev) => {
      if (prev === 'closed') return 'closed';
      drawerCloseTimerRef.current = window.setTimeout(() => {
        setDrawerPhase('closed');
        setDrawerRun(null);
        drawerCloseTimerRef.current = null;
      }, 250);
      return 'closing';
    });
  }, []);

  const openLightbox = useCallback((src: string) => {
    if (lightboxCloseTimerRef.current !== null) {
      window.clearTimeout(lightboxCloseTimerRef.current);
      lightboxCloseTimerRef.current = null;
    }
    if (lightboxRafRef.current !== null) {
      cancelAnimationFrame(lightboxRafRef.current);
      lightboxRafRef.current = null;
    }
    setLightboxSrc(src);
    setLightboxPhase('entering');
    lightboxRafRef.current = requestAnimationFrame(() => {
      lightboxRafRef.current = requestAnimationFrame(() => {
        setLightboxPhase('open');
        lightboxRafRef.current = null;
      });
    });
  }, []);

  const closeLightbox = useCallback(() => {
    if (lightboxRafRef.current !== null) {
      cancelAnimationFrame(lightboxRafRef.current);
      lightboxRafRef.current = null;
    }
    if (lightboxCloseTimerRef.current !== null) {
      window.clearTimeout(lightboxCloseTimerRef.current);
      lightboxCloseTimerRef.current = null;
    }
    setLightboxPhase((prev) => {
      if (prev === 'closed') return 'closed';
      lightboxCloseTimerRef.current = window.setTimeout(() => {
        setLightboxPhase('closed');
        setLightboxSrc(null);
        lightboxCloseTimerRef.current = null;
      }, 220);
      return 'closing';
    });
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (refreshDoneTimerRef.current !== null) window.clearTimeout(refreshDoneTimerRef.current);
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
      if (toastExitTimerRef.current !== null) window.clearTimeout(toastExitTimerRef.current);
      if (toastRafRef.current !== null) cancelAnimationFrame(toastRafRef.current);
      if (drawerCloseTimerRef.current !== null) window.clearTimeout(drawerCloseTimerRef.current);
      if (drawerRafRef.current !== null) cancelAnimationFrame(drawerRafRef.current);
      if (fileCloseTimerRef.current !== null) window.clearTimeout(fileCloseTimerRef.current);
      if (fileRafRef.current !== null) cancelAnimationFrame(fileRafRef.current);
      if (lightboxCloseTimerRef.current !== null) window.clearTimeout(lightboxCloseTimerRef.current);
      if (lightboxRafRef.current !== null) cancelAnimationFrame(lightboxRafRef.current);
      document.body.style.overflow = '';
    };
  }, []);

  // Sync system light/dark preference before hostContext arrives to prevent dark flash on light hosts
  useLayoutEffect(() => {
    if (!hasHostThemeRef.current) {
      document.documentElement.setAttribute('data-theme', theme);
    }
  }, [theme]);

  // Delay initial skeleton by 280ms so typical fast loads paint in one calm frame with zero flash
  useEffect(() => {
    if (board || !loading) {
      setShowSkeleton(false);
      return;
    }
    const timer = window.setTimeout(() => {
      setShowSkeleton(true);
    }, 280);
    return () => window.clearTimeout(timer);
  }, [board, loading]);

  // Lock background page scroll while any modal overlay is visible
  useEffect(() => {
    document.body.style.overflow =
      drawerPhase !== 'closed' || fileViewerPhase !== 'closed' || lightboxPhase !== 'closed' ? 'hidden' : '';
  }, [drawerPhase, fileViewerPhase, lightboxPhase]);

  // Keep open drawer data synced on background/manual refresh
  useEffect(() => {
    if (!inspectedRunId || !board) return;
    const updated = board.runs.find((r) => r.id === inspectedRunId);
    if (updated) {
      setDrawerRun(updated);
    } else {
      closeRunDrawer();
    }
  }, [board, inspectedRunId, closeRunDrawer]);

  // Dismiss menus on click outside `[data-menu-container]`
  useEffect(() => {
    if (openMenu === 'none') return;
    const onDown = (ev: MouseEvent) => {
      const target = ev.target as HTMLElement | null;
      if (!target || !target.closest('[data-menu-container]')) {
        setOpenMenu('none');
      }
    };
    window.addEventListener('pointerdown', onDown);
    return () => window.removeEventListener('pointerdown', onDown);
  }, [openMenu]);

  const hydrateBoard = useCallback((payload: BoardStatePayload) => {
    hasReceivedToolResultRef.current = true;
    const isRootSwitch = lastRootRef.current !== '' && lastRootRef.current !== payload.rootDir;
    const isSameRoot = lastRootRef.current === payload.rootDir;
    const preserveSelection = isSameRoot && preserveSelectionRef.current;
    preserveSelectionRef.current = false;
    lastRootRef.current = payload.rootDir;

    if (isRootSwitch) {
      setSeriesMap({});
      setImageCache({});
      setImageErrors({});
      fetchingImagesRef.current.clear();
      fetchedSeriesRef.current.clear();
      lastScanKeyRef.current = '';
      setSelectedImageName('');
      setSelectedLogRunId('');
      setInspectedRunId(null);
      setDrawerPhase('closed');
      setDrawerRun(null);
      setFileViewerPhase('closed');
      setFileViewerData(null);
      setFileViewerActive(null);
      setFileViewerError(null);
      setSortState(null);
      setSelectedOnlyTable(false);
      setSearchQuery('');
      setLiveRefresh(false);
    }

    setBoard(payload);
    setRootInput(payload.rootDir);
    setLoading(false);

    if (preserveSelection) {
      setInspectedRunId((prev) => (prev && payload.runs.some((r) => r.id === prev) ? prev : null));
    }

    const prefs = payload.preferences || {};
    const nextBase = prefs.baselineRunId ?? null;
    const nextPreset: SelectionPreset =
      payload.selectedRunIds && payload.selectedRunIds.length > 0
        ? 'custom'
        : prefs.selectionPreset && prefs.selectionPreset !== 'custom'
          ? prefs.selectionPreset
          : 'smart';

    if (!preserveSelection) {
      setDiffOnly(prefs.diffOnly ?? true);
      setBaselineId(nextBase);
      setPreset(nextPreset);
      setSmoothing(prefs.smoothing ?? 0.5);
      setLogScale(prefs.logScale ?? false);
      if (prefs.localeOverride) {
        setLocaleOverride(prefs.localeOverride);
      }
    }

    let resolvedSelected: Set<string>;
    if (preserveSelection) {
      resolvedSelected = computePresetSelection(payload.runs, payload.metricCatalog, nextBase, nextPreset);
      setSelectedIds((prev) => {
        const validIds = new Set(payload.runs.map((r) => r.id));
        const kept = new Set(Array.from(prev).filter((id) => validIds.has(id)));
        if (kept.size === 0 && payload.runs.length > 0) {
          return resolvedSelected;
        }
        return kept;
      });
    } else {
      resolvedSelected =
        payload.selectedRunIds && payload.selectedRunIds.length > 0
          ? new Set(payload.selectedRunIds)
          : computePresetSelection(payload.runs, payload.metricCatalog, nextBase, nextPreset);
      setSelectedIds(resolvedSelected);
    }

    const chosenRuns = payload.runs.filter((r) => resolvedSelected.has(r.id));
    setXAxis((prevAxis) =>
      preserveSelection
        ? pickBestDefaultAxis(chosenRuns.length > 0 ? chosenRuns : payload.runs, prevAxis)
        : pickBestDefaultAxis(chosenRuns.length > 0 ? chosenRuns : payload.runs, prefs.xAxis),
    );

    // Prioritize real multi-point time-series metrics for the Curves view
    const seriesKeys = payload.metricCatalog.filter((c) => c.isSeries).map((c) => c.key);
    const fallbackKeys = payload.metricCatalog.map((c) => c.key);
    let defaultMetrics: string[] = [];

    if (payload.focusMetrics && payload.focusMetrics.length > 0) {
      defaultMetrics = payload.focusMetrics;
    } else if (prefs.pinnedMetrics && prefs.pinnedMetrics.length > 0) {
      defaultMetrics = prefs.pinnedMetrics.filter((m) => payload.metricCatalog.some((c) => c.key === m));
    }
    if (defaultMetrics.length === 0) {
      defaultMetrics = (seriesKeys.length > 0 ? seriesKeys : fallbackKeys).slice(0, 3);
    }
    if (!preserveSelection) {
      setActiveMetrics(defaultMetrics);
    }

    // Initialize customizable table metric columns
    if (!preserveSelection || isRootSwitch) {
      const savedTableCols = prefs.tableMetrics?.filter((m) => payload.metricCatalog.some((c) => c.key === m));
      if (savedTableCols && savedTableCols.length > 0) {
        setTableMetricKeys(savedTableCols);
      } else {
        setTableMetricKeys(payload.metricCatalog.slice(0, 5).map((c) => c.key));
      }
      const selectedHasCkpt = chosenRuns.some((r) => r.checkpoints.length > 0);
      setCkptScope(selectedHasCkpt ? 'selected' : 'all');
    }

    if (payload.mode === 'compare') {
      setActiveTab('charts');
    }

    const failedRun = payload.runs.find((r) => r.status === 'failed' && r.logFile);
    const firstWithLog = failedRun || payload.runs.find((r) => r.logFile);
    if (firstWithLog) {
      setSelectedLogRunId((prev) =>
        preserveSelection && prev && payload.runs.some((r) => r.id === prev && r.logFile) ? prev : firstWithLog.id,
      );
    }
  }, []);

  useEffect(() => {
    let fallbackTimer: number | null = null;
    const syncHostContext = (ctx?: {
      theme?: string;
      locale?: string;
      styles?: { variables?: Record<string, string> };
    }) => {
      if (!ctx) return;
      if (ctx.theme === 'light' || ctx.theme === 'dark') {
        hasHostThemeRef.current = true;
        applyDocumentTheme(ctx.theme);
        document.documentElement.setAttribute('data-theme', ctx.theme);
        setTheme(ctx.theme);
      }
      if (ctx.styles?.variables) {
        applyHostStyleVariables(ctx.styles.variables as Parameters<typeof applyHostStyleVariables>[0]);
      }
      if (ctx.locale) {
        setHostLocale(ctx.locale);
      }
    };

    mcpApp.ontoolinput = () => {
      if (!hasReceivedToolResultRef.current) {
        setLoading(true);
      }
    };
    mcpApp.ontoolresult = (result) => {
      hasReceivedToolResultRef.current = true;
      const sc = result.structuredContent as unknown as BoardStatePayload | undefined;
      if (sc && Array.isArray(sc.runs)) hydrateBoard(sc);
      else setLoading(false);
    };
    mcpApp.onhostcontextchanged = (ctx) => {
      syncHostContext(ctx as unknown as Parameters<typeof syncHostContext>[0]);
    };

    mcpApp
      .connect()
      .then(() => {
        if (!mountedRef.current) return;
        const ctx = mcpApp.getHostContext();
        syncHostContext(ctx as unknown as Parameters<typeof syncHostContext>[0]);
        const caps = mcpApp.getHostCapabilities();
        setCanMessage(Boolean(caps?.message));
        setCanUpdateContext(Boolean(caps?.updateModelContext));

        fallbackTimer = window.setTimeout(() => {
          if (!mountedRef.current || hasReceivedToolResultRef.current || !caps?.serverTools) return;
          mcpApp
            .callServerTool({ name: 'app_scan_board', arguments: {} })
            .then((res) => {
              if (!mountedRef.current || hasReceivedToolResultRef.current) return;
              const sc = res.structuredContent as unknown as BoardStatePayload | undefined;
              if (sc && Array.isArray(sc.runs)) hydrateBoard(sc);
              else setLoading(false);
            })
            .catch(() => {
              if (mountedRef.current) setLoading(false);
            });
        }, 450);
      })
      .catch(() => {
        if (mountedRef.current) setLoading(false);
      });

    return () => {
      if (fallbackTimer !== null) window.clearTimeout(fallbackTimer);
    };
  }, [mcpApp, hydrateBoard]);

  const runColors = useMemo(() => {
    const map: Record<string, string> = {};
    if (!board) return map;
    board.runs.forEach((r, idx) => {
      map[r.id] = PALETTE[idx % PALETTE.length];
    });
    return map;
  }, [board]);

  // Unified initial + on-demand series loader without duplicate RPC loops or cross-root stale updates
  useEffect(() => {
    if (!board || board.runs.length === 0) return;
    const reqRoot = board.rootDir;
    const scanKey = `${reqRoot}::${board.scannedAt}`;
    const isNewScan = lastScanKeyRef.current !== scanKey;

    if (isNewScan) {
      lastScanKeyRef.current = scanKey;
      fetchedSeriesRef.current.clear();

      const prioritySet = new Set<string>(selectedIds);
      if (selectedLogRunId) prioritySet.add(selectedLogRunId);
      const orderedIds = [
        ...board.runs.filter((r) => prioritySet.has(r.id)).map((r) => r.id),
        ...board.runs.filter((r) => !prioritySet.has(r.id)).map((r) => r.id),
      ].slice(0, 64);

      if (orderedIds.length === 0) return;
      for (const id of orderedIds) fetchedSeriesRef.current.add(id);

      mcpApp
        .callServerTool({
          name: 'app_fetch_series',
          arguments: {
            rootDir: reqRoot,
            runIds: orderedIds,
            maxPoints: 1500,
            tailLines: 60,
          },
        })
        .then((res) => {
          if (lastRootRef.current !== reqRoot) return;
          const sc = res.structuredContent as { seriesMap?: Record<string, RunSeriesData> } | undefined;
          if (sc?.seriesMap) setSeriesMap(sc.seriesMap);
        })
        .catch(() => {
          if (lastRootRef.current === reqRoot) {
            for (const id of orderedIds) fetchedSeriesRef.current.delete(id);
          }
        });
      return;
    }

    const missing: string[] = [];
    for (const id of selectedIds) {
      if (!fetchedSeriesRef.current.has(id) && board.runs.some((r) => r.id === id)) {
        missing.push(id);
      }
    }
    if (
      selectedLogRunId &&
      !fetchedSeriesRef.current.has(selectedLogRunId) &&
      board.runs.some((r) => r.id === selectedLogRunId) &&
      !missing.includes(selectedLogRunId)
    ) {
      missing.push(selectedLogRunId);
    }
    if (missing.length === 0) return;

    for (const id of missing) fetchedSeriesRef.current.add(id);
    mcpApp
      .callServerTool({
        name: 'app_fetch_series',
        arguments: {
          rootDir: reqRoot,
          runIds: missing.slice(0, 64),
          maxPoints: 1500,
          tailLines: 60,
        },
      })
      .then((res) => {
        if (lastRootRef.current !== reqRoot) return;
        const sc = res.structuredContent as { seriesMap?: Record<string, RunSeriesData> } | undefined;
        if (sc?.seriesMap) {
          setSeriesMap((prev) => ({ ...prev, ...sc.seriesMap }));
        }
      })
      .catch(() => {
        if (lastRootRef.current === reqRoot) {
          for (const id of missing) fetchedSeriesRef.current.delete(id);
        }
      });
  }, [mcpApp, board, selectedIds, selectedLogRunId]);

  // Recover cleanly if user clears selection while "Selected only" filter is active
  useEffect(() => {
    if (selectedIds.size === 0 && selectedOnlyTable) {
      setSelectedOnlyTable(false);
    }
  }, [selectedIds.size, selectedOnlyTable]);

  const allImageNames = useMemo(() => {
    if (!board) return [];
    const names = new Set<string>();
    for (const r of board.runs) {
      if (!selectedIds.has(r.id)) continue;
      for (const img of r.images) names.add(img.relPath);
    }
    return Array.from(names).sort();
  }, [board, selectedIds]);

  useEffect(() => {
    if (allImageNames.length > 0 && (!selectedImageName || !allImageNames.includes(selectedImageName))) {
      const preferred = allImageNames.find((n) => /sample|vis|pred|val/i.test(n)) || allImageNames[0];
      setSelectedImageName(preferred);
    }
  }, [allImageNames, selectedImageName]);

  useEffect(() => {
    if (!board || activeTab !== 'artifacts' || !selectedImageName) return;
    const reqRoot = board.rootDir;
    for (const r of board.runs) {
      if (!selectedIds.has(r.id)) continue;
      const art = r.images.find((i) => i.relPath === selectedImageName);
      if (!art || imageCacheRef.current[art.absPath] || fetchingImagesRef.current.has(art.absPath)) continue;
      fetchingImagesRef.current.add(art.absPath);
      mcpApp
        .callServerTool({
          name: 'app_fetch_artifact',
          arguments: { rootDir: reqRoot, absPath: art.absPath },
        })
        .then((res) => {
          if (lastRootRef.current !== reqRoot) return;
          const sc = res.structuredContent as { absPath?: string; dataUri?: string } | undefined;
          if (!res.isError && sc?.absPath && sc.dataUri) {
            setImageCache((prev) => ({ ...prev, [sc.absPath!]: sc.dataUri! }));
          } else {
            setImageErrors((prev) => ({ ...prev, [art.absPath]: true }));
          }
        })
        .catch(() => {
          if (lastRootRef.current === reqRoot) {
            setImageErrors((prev) => ({ ...prev, [art.absPath]: true }));
          }
        })
        .finally(() => {
          fetchingImagesRef.current.delete(art.absPath);
        });
    }
  }, [mcpApp, board, activeTab, selectedImageName, selectedIds]);

  const persistPref = useCallback(
    (patch: Partial<RootPreferences>) => {
      if (!board || !board.rootExists) return;
      mcpApp
        .callServerTool({
          name: 'app_save_preferences',
          arguments: { rootDir: board.rootDir, patch },
        })
        .catch(() => {});
    },
    [mcpApp, board],
  );

  const handleScanRoot = useCallback(
    async (targetRoot?: string, fromRefreshBtn = false, silent = false) => {
      const raw = targetRoot ?? rootInput;
      const dir = raw.trim().replace(/^["']+|["']+$/g, '').trim();
      if (!silent && targetRoot === undefined && !dir) {
        rootInputRef.current?.focus();
        showToast(t.emptyRootInputToast, 'info');
        return;
      }
      if (!silent) {
        setOpenMenu('none');
      }
      const isSameRoot = Boolean(board && dir && normalizeRootCompare(dir) === normalizeRootCompare(board.rootDir));
      if (fromRefreshBtn || silent || isSameRoot) {
        preserveSelectionRef.current = true;
      }
      if (!silent && !fromRefreshBtn && !isSameRoot) {
        setLoading(true);
      }
      const reqId = ++scanRequestIdRef.current;
      const t0 = Date.now();
      const shouldSpin = !silent;
      if (shouldSpin) setIsRefreshing(true);

      let scannedPayload: BoardStatePayload | null = null;
      let failed = false;
      try {
        const res = await mcpApp.callServerTool({
          name: 'app_scan_board',
          arguments: {
            rootDir: dir || undefined,
            mode: board?.mode || 'board',
            forceRefresh: true,
          },
        });
        if (reqId !== scanRequestIdRef.current) return;
        const sc = res.structuredContent as unknown as BoardStatePayload | undefined;
        if (sc && Array.isArray(sc.runs)) {
          scannedPayload = sc;
          hydrateBoard(sc);
        } else {
          setLoading(false);
        }
      } catch {
        failed = true;
        if (reqId === scanRequestIdRef.current) {
          setLoading(false);
          if (!silent) {
            showToast(t.scanFailedToast, 'error');
          }
        }
      } finally {
        if (shouldSpin) {
          const minSpin = fromRefreshBtn ? 520 : 380;
          const remain = Math.max(0, minSpin - (Date.now() - t0));
          if (refreshDoneTimerRef.current !== null) window.clearTimeout(refreshDoneTimerRef.current);
          refreshDoneTimerRef.current = window.setTimeout(() => {
            refreshDoneTimerRef.current = null;
            if (!mountedRef.current || reqId !== scanRequestIdRef.current) return;
            setIsRefreshing(false);
            if (!failed && scannedPayload) {
              if (!scannedPayload.rootExists) {
                showToast(t.invalidRootToast, 'error');
              } else if (targetRoot === '__DEMO__' && scannedPayload.isDemoRoot) {
                showToast(t.loadedDemoToast(scannedPayload.runs.length), 'success');
              } else if (fromRefreshBtn || isSameRoot) {
                showToast(t.refreshedToast(scannedPayload.runs.length), 'success');
              } else {
                const parts = scannedPayload.rootDir.split('/').filter(Boolean);
                const shortLabel = parts.length >= 2 ? parts.slice(-2).join('/') : scannedPayload.rootDir;
                if (scannedPayload.runs.length > 0) {
                  showToast(t.switchedRootToast(shortLabel, scannedPayload.runs.length), 'success');
                } else {
                  showToast(t.switchedRootEmptyToast(shortLabel), 'info');
                }
              }
            }
          }, remain);
        }
      }
    },
    [mcpApp, rootInput, board, hydrateBoard, showToast, t],
  );

  // Live 10s background auto-refresh when toggled on
  useEffect(() => {
    if (!liveRefresh || !board?.rootDir || !board.rootExists) return;
    const timer = window.setInterval(() => {
      handleScanRoot(board.rootDir, false, true);
    }, 10_000);
    return () => window.clearInterval(timer);
  }, [liveRefresh, board?.rootDir, board?.rootExists, handleScanRoot]);

  const closeFileViewer = useCallback(() => {
    fileViewerReqIdRef.current++;
    if (fileRafRef.current !== null) {
      cancelAnimationFrame(fileRafRef.current);
      fileRafRef.current = null;
    }
    if (fileCloseTimerRef.current !== null) {
      window.clearTimeout(fileCloseTimerRef.current);
      fileCloseTimerRef.current = null;
    }
    setFileViewerPhase((prev) => {
      if (prev === 'closed') return 'closed';
      fileCloseTimerRef.current = window.setTimeout(() => {
        setFileViewerPhase('closed');
        setFileViewerActive(null);
        setFileViewerData(null);
        setFileViewerError(null);
        setFileViewerLoading(false);
        setFileViewerMatchesOnly(false);
        setFileViewerMatchPos(0);
        setFileViewerShowAll(false);
        fileCloseTimerRef.current = null;
      }, 215);
      return 'closing';
    });
  }, []);

  const openFileViewer = useCallback(
    async (target: ArtifactInfo, siblings?: ArtifactInfo[]) => {
      const rootDir = board?.rootDir || lastRootRef.current;
      if (!rootDir) return;
      if (fileCloseTimerRef.current !== null) {
        window.clearTimeout(fileCloseTimerRef.current);
        fileCloseTimerRef.current = null;
      }
      if (fileRafRef.current !== null) {
        cancelAnimationFrame(fileRafRef.current);
        fileRafRef.current = null;
      }
      const tabs = siblings && siblings.length > 0 ? siblings : [target];
      setFileViewerTabs(tabs);
      setFileViewerActive(target);
      setFileViewerData(null);
      setFileViewerError(null);
      setFileViewerLoading(true);
      setFileViewerQuery('');
      setFileViewerMatchesOnly(false);
      setFileViewerMatchPos(0);
      setFileViewerShowAll(false);

      if (fileViewerPhase === 'closed' || fileViewerPhase === 'closing') {
        setFileViewerPhase('entering');
        fileRafRef.current = requestAnimationFrame(() => {
          fileRafRef.current = requestAnimationFrame(() => {
            setFileViewerPhase('open');
            fileRafRef.current = null;
          });
        });
      }

      const reqId = ++fileViewerReqIdRef.current;
      try {
        const res = await mcpApp.callServerTool({
          name: 'app_read_file',
          arguments: { rootDir, absPath: target.absPath },
        });
        if (reqId !== fileViewerReqIdRef.current || !mountedRef.current) return;
        const sc = res.structuredContent as unknown as FileViewerPayload | undefined;
        if (!res.isError && sc && typeof sc.content === 'string') {
          setFileViewerData(sc);
        } else {
          const errText =
            Array.isArray(res.content) && res.content[0] && 'text' in res.content[0]
              ? String(res.content[0].text)
              : t.fileViewer.loadFailed;
          setFileViewerError(errText);
        }
      } catch {
        if (reqId === fileViewerReqIdRef.current && mountedRef.current) {
          setFileViewerError(t.fileViewer.loadFailed);
        }
      } finally {
        if (reqId === fileViewerReqIdRef.current && mountedRef.current) {
          setFileViewerLoading(false);
        }
      }
    },
    [board?.rootDir, fileViewerPhase, mcpApp, t.fileViewer.loadFailed],
  );

  const handleOpenExternalFile = useCallback(
    async (absPath: string) => {
      try {
        const res = await mcpApp.request(
          {
            method: 'com.google.antigravity/toggle-aux-pane',
            params: { tabType: 'fileView', uri: toFileUri(absPath) },
          },
          z.object({ isError: z.boolean().optional() }).passthrough(),
        );
        if (res?.isError) {
          showToast(t.fileViewer.openExternalFallbackToast, 'info');
        }
      } catch {
        showToast(t.fileViewer.openExternalFallbackToast, 'info');
      }
    },
    [mcpApp, showToast, t.fileViewer.openExternalFallbackToast],
  );

  const applyPreset = useCallback(
    (nextPreset: SelectionPreset) => {
      if (!board) return;
      setPreset(nextPreset);
      setOpenMenu('none');
      const nextSet = computePresetSelection(board.runs, board.metricCatalog, baselineId, nextPreset);
      setSelectedIds(nextSet);
      persistPref({ selectionPreset: nextPreset });
    },
    [board, baselineId, persistPref],
  );

  const tableMetricCols = useMemo(() => {
    if (!board) return [];
    const byKey = new Map(board.metricCatalog.map((m) => [m.key, m]));
    const resolved = tableMetricKeys.map((k) => byKey.get(k)).filter((m): m is MetricCatalogEntry => Boolean(m));
    return resolved.length > 0 ? resolved : board.metricCatalog.slice(0, 5);
  }, [board, tableMetricKeys]);

  const filteredRuns = useMemo(() => {
    if (!board) return [];
    let list = board.runs;
    if (selectedOnlyTable) {
      list = list.filter((r) => selectedIds.has(r.id));
    }
    const q = searchQuery.trim().toLowerCase();
    if (!q) return list;
    return list.filter((r) => {
      if (r.name.toLowerCase().includes(q) || r.status.toLowerCase().includes(q)) return true;
      return Object.entries(r.hparams).some(
        ([k, v]) => k.toLowerCase().includes(q) || String(v).toLowerCase().includes(q),
      );
    });
  }, [board, searchQuery, selectedOnlyTable, selectedIds]);

  const sortedRuns = useMemo(() => {
    if (!sortState) return filteredRuns;
    const { key, dir } = sortState;
    const mul = dir === 'asc' ? 1 : -1;

    return [...filteredRuns].sort((a, b) => {
      if (key === '__run') {
        return mul * a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
      }
      if (key === '__status') {
        return mul * ((STATUS_RANK[a.status] ?? 9) - (STATUS_RANK[b.status] ?? 9));
      }
      if (key === '__steps') {
        return mul * (a.totalSteps - b.totalSteps);
      }
      if (key === '__duration') {
        const da = a.durationSec;
        const db = b.durationSec;
        if (da == null && db == null) return 0;
        if (da == null) return 1;
        if (db == null) return -1;
        return mul * (da - db);
      }
      if (key.startsWith('hp:')) {
        const hk = key.slice(3);
        const va = a.hparams[hk];
        const vb = b.hparams[hk];
        if (va == null && vb == null) return 0;
        if (va == null) return 1;
        if (vb == null) return -1;
        if (typeof va === 'number' && typeof vb === 'number') {
          return mul * (va - vb);
        }
        return mul * String(va).localeCompare(String(vb), undefined, { numeric: true, sensitivity: 'base' });
      }
      if (key.startsWith('m:')) {
        const mk = key.slice(2);
        const ma = a.metrics[mk];
        const mb = b.metrics[mk];
        if (!ma && !mb) return 0;
        if (!ma) return 1;
        if (!mb) return -1;
        return mul * (ma.best - mb.best);
      }
      return 0;
    });
  }, [filteredRuns, sortState]);

  const cycleSort = (key: string, defaultDir: 'asc' | 'desc' = 'asc') => {
    setSortState((prev) => {
      if (!prev || prev.key !== key) return { key, dir: defaultDir };
      if (prev.dir === defaultDir) return { key, dir: defaultDir === 'asc' ? 'desc' : 'asc' };
      return null;
    });
  };

  const renderSortIcon = (key: string) => {
    if (!sortState || sortState.key !== key) return null;
    return sortState.dir === 'asc' ? <IconArrowUp size={10} /> : <IconArrowDown size={10} />;
  };

  const selectedRuns = useMemo(() => {
    if (!board) return [];
    return board.runs.filter((r) => selectedIds.has(r.id));
  }, [board, selectedIds]);

  const bestByMetric = useMemo(() => {
    const map = new Map<string, number>();
    if (!board || board.runs.length < 2) return map;
    for (const mc of tableMetricCols) {
      let best: number | null = null;
      for (const r of board.runs) {
        const ms = r.metrics[mc.key];
        if (!ms) continue;
        if (best === null || (mc.direction === 'min' ? ms.best < best : ms.best > best)) {
          best = ms.best;
        }
      }
      if (best !== null) map.set(mc.key, best);
    }
    return map;
  }, [board, tableMetricCols]);

  const axesAvail = useMemo(() => {
    const source = selectedRuns.length > 0 ? selectedRuns : board?.runs || [];
    return {
      step: source.some((r) => r.availableAxes?.step),
      epoch: source.some((r) => r.availableAxes?.epoch),
      time: source.some((r) => r.availableAxes?.time),
    };
  }, [selectedRuns, board]);

  // Smoothly recover if current xAxis has no data in newly selected subset
  useEffect(() => {
    if (!board) return;
    if (axesAvail[xAxis]) return;
    const fallback = pickBestDefaultAxis(selectedRuns.length > 0 ? selectedRuns : board.runs);
    if (fallback !== xAxis && axesAvail[fallback]) {
      setXAxis(fallback);
    }
  }, [axesAvail, xAxis, selectedRuns, board]);

  const baselineRun: ExperimentRun | undefined = useMemo(() => {
    if (!board || !baselineId) return undefined;
    return board.runs.find((r) => r.id === baselineId);
  }, [board, baselineId]);

  const displayedHparamKeys = useMemo(() => {
    if (!board) return [];
    return diffOnly ? board.diffHparamKeys : board.hparamKeys;
  }, [board, diffOnly]);

  const primaryKpi = useMemo(() => {
    if (!board || board.runs.length === 0) return null;
    const primary = board.metricCatalog[0];
    if (!primary) return { count: board.runs.length, key: '', best: '' };
    let bestVal: number | null = null;
    for (const r of board.runs) {
      const ms = r.metrics[primary.key];
      if (!ms) continue;
      if (bestVal === null || (primary.direction === 'min' ? ms.best < bestVal : ms.best > bestVal)) {
        bestVal = ms.best;
      }
    }
    return {
      count: board.runs.length,
      key: primary.key,
      best: bestVal !== null ? formatNum(bestVal) : '',
    };
  }, [board]);

  const buildComparisonMarkdown = useCallback((): string => {
    if (!board) return '';
    const targets = selectedRuns.length > 0 ? selectedRuns : board.runs;
    const hpCols = board.diffHparamKeys.slice(0, 6);
    const mCols = tableMetricCols;

    const lines: string[] = [];
    lines.push(`### Research-Table Diagnostic Context`);
    lines.push(`- **Root**: \`${board.rootDir}\``);
    if (baselineRun) {
      lines.push(`- **Baseline**: \`${baselineRun.name}\``);
    }
    lines.push('');

    const headers = [
      'Run',
      'Status',
      'Steps',
      ...hpCols.map((h) => `hp:${h}`),
      ...mCols.map((m) => `${m.key} (best)`),
    ];
    lines.push(`| ${headers.join(' | ')} |`);
    lines.push(`| ${headers.map(() => '---').join(' | ')} |`);

    for (const r of targets) {
      const cells = [
        r.id === baselineId ? `**${r.name}** *(base)*` : `**${r.name}**`,
        r.status,
        String(r.totalSteps),
        ...hpCols.map((h) => (r.hparams[h] !== undefined ? String(r.hparams[h]) : '—')),
        ...mCols.map((m) => {
          const ms = r.metrics[m.key];
          if (!ms) return '—';
          let txt = formatNum(ms.best);
          const baseMs = baselineRun?.metrics[m.key];
          if (baselineRun && r.id !== baselineRun.id && baseMs && Math.abs(baseMs.best) > 1e-9) {
            const pct = ((ms.best - baseMs.best) / Math.abs(baseMs.best)) * 100;
            const sign = pct >= 0 ? '+' : '';
            txt += ` (${sign}${pct.toFixed(1)}%)`;
          }
          return txt;
        }),
      ];
      lines.push(`| ${cells.join(' | ')} |`);
    }

    const allAnomalies = targets.flatMap((r) => r.anomalies.map((a) => `- **${r.name}**: ${a.message}`));
    if (allAnomalies.length > 0) {
      lines.push('');
      lines.push(`#### Detected Anomalies`);
      lines.push(...allAnomalies);
    }

    for (const r of targets) {
      if ((r.status === 'failed' || r.anomalies.length > 0) && seriesMap[r.id]?.logTail) {
        const tailLines = seriesMap[r.id].logTail!.split('\n').slice(-30).join('\n');
        lines.push('');
        lines.push(`#### Log Tail: \`${r.name}\``);
        lines.push('```text');
        lines.push(tailLines);
        lines.push('```');
      }
    }

    return lines.join('\n');
  }, [board, selectedRuns, tableMetricCols, baselineRun, baselineId, seriesMap]);

  const buildComparisonLatex = useCallback((): string => {
    if (!board) return '';
    const targets = selectedRuns.length > 0 ? selectedRuns : board.runs;
    const hpCols = board.diffHparamKeys.slice(0, 4);
    const mCols = tableMetricCols;

    const bestPerMetric = new Map<string, number>();
    for (const m of mCols) {
      let best: number | null = null;
      for (const r of targets) {
        const v = r.metrics[m.key]?.best;
        if (v === undefined) continue;
        if (best === null || (m.direction === 'min' ? v < best : v > best)) {
          best = v;
        }
      }
      if (best !== null) bestPerMetric.set(m.key, best);
    }

    const colSpec = `l${'r'.repeat(hpCols.length + mCols.length)}`;
    const headerCells = [
      '\\textbf{Run}',
      ...hpCols.map((h) => `\\textbf{${escapeLatex(h)}}`),
      ...mCols.map((m) => `\\textbf{${escapeLatex(m.key)}} \\, $${m.direction === 'min' ? '\\downarrow' : '\\uparrow'}$`),
    ];

    const rows = targets.map((r) => {
      const cells = [
        escapeLatex(r.name),
        ...hpCols.map((h) => (r.hparams[h] !== undefined && r.hparams[h] !== null ? escapeLatex(String(r.hparams[h])) : '--')),
        ...mCols.map((m) => {
          const ms = r.metrics[m.key];
          if (!ms) return '--';
          const numStr = formatNum(ms.best);
          const bestVal = bestPerMetric.get(m.key);
          const isBest = bestVal !== undefined && Math.abs(ms.best - bestVal) <= 1e-12;
          return isBest ? `\\textbf{${numStr}}` : numStr;
        }),
      ];
      return `    ${cells.join(' & ')} \\\\`;
    });

    return [
      '% Generated by Research-Table (requires \\usepackage{booktabs})',
      '\\begin{table}[t]',
      '  \\centering',
      `  \\begin{tabular}{${colSpec}}`,
      '    \\toprule',
      `    ${headerCells.join(' & ')} \\\\`,
      '    \\midrule',
      ...rows,
      '    \\bottomrule',
      '  \\end{tabular}',
      '  \\caption{Experiment comparison results.}',
      '\\end{table}',
    ].join('\n');
  }, [board, selectedRuns, tableMetricCols]);

  const handleAttachContext = useCallback(async () => {
    const md = buildComparisonMarkdown();
    if (!md) return;
    try {
      await mcpApp.updateModelContext({ content: [{ type: 'text', text: md }] });
      showToast(t.ai.attachedToast);
    } catch {
      const copied = await copyTextSafe(md);
      showToast(copied ? t.ai.copiedToast : t.copyFailedToast, copied ? 'info' : 'error');
    }
  }, [mcpApp, buildComparisonMarkdown, showToast, t]);

  const handleAskAi = useCallback(
    async (kind: 'diagnose' | 'suggest') => {
      const md = buildComparisonMarkdown();
      const names = (selectedRuns.length > 0 ? selectedRuns : board?.runs || []).map((r) => r.name);
      if (names.length === 0) return;
      try {
        if (canUpdateContext && md) {
          await mcpApp.updateModelContext({ content: [{ type: 'text', text: md }] });
        }
        const promptText =
          kind === 'diagnose' ? t.prompts.diagnoseSelected(names) : t.prompts.suggestNextRun(names);
        await mcpApp.sendMessage({ role: 'user', content: [{ type: 'text', text: promptText }] });
        showToast(t.ai.sentToChatToast);
      } catch {
        const copied = md ? await copyTextSafe(md) : false;
        showToast(copied ? t.ai.sendFailedFallbackToast : t.copyFailedToast, copied ? 'info' : 'error');
      }
    },
    [mcpApp, canUpdateContext, buildComparisonMarkdown, selectedRuns, board, t, showToast],
  );

  const handleCopyMarkdown = useCallback(async () => {
    const md = buildComparisonMarkdown();
    if (!md) return;
    setOpenMenu('none');
    const copied = await copyTextSafe(md);
    showToast(copied ? t.ai.copiedToast : t.copyFailedToast, copied ? 'success' : 'error');
  }, [buildComparisonMarkdown, showToast, t]);

  const handleCopyLatex = useCallback(async () => {
    const tex = buildComparisonLatex();
    if (!tex) return;
    setOpenMenu('none');
    const copied = await copyTextSafe(tex);
    showToast(copied ? t.ai.copiedLatexToast : t.copyFailedToast, copied ? 'success' : 'error');
  }, [buildComparisonLatex, showToast, t]);

  const toggleRunSelection = (id: string) => {
    setPreset('custom');
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleAllFilteredRuns = () => {
    if (sortedRuns.length === 0) return;
    setPreset('custom');
    const allFilteredSelected = sortedRuns.every((r) => selectedIds.has(r.id));
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allFilteredSelected) {
        for (const r of sortedRuns) next.delete(r.id);
      } else {
        for (const r of sortedRuns) next.add(r.id);
      }
      return next;
    });
  };

  const toggleMetric = (key: string) => {
    setActiveMetrics((prev) => {
      const next = prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key];
      persistPref({ pinnedMetrics: next });
      return next;
    });
  };

  const toggleTableMetricCol = (key: string) => {
    setTableMetricKeys((prev) => {
      const next = prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key];
      if (next.length === 0) return prev;
      persistPref({ tableMetrics: next });
      return next;
    });
  };

  const cycleLocale = () => {
    const next: LocaleMode = locale === 'zh' ? 'en' : 'zh';
    setLocaleOverride(next);
    persistPref({ localeOverride: next });
  };

  const isInlineCompare = board?.mode === 'compare';
  const pathParts = board ? board.rootDir.split('/').filter(Boolean) : [];
  const readableRootLabel =
    pathParts.length >= 2 ? `${pathParts[pathParts.length - 2]}/${pathParts[pathParts.length - 1]}` : board?.rootDir || '...';
  const rootInputMatchesCurrent = Boolean(
    board && rootInput.trim() && normalizeRootCompare(rootInput) === normalizeRootCompare(board.rootDir),
  );

  const seriesCatalog = useMemo(() => board?.metricCatalog.filter((m) => m.isSeries) || [], [board]);
  const summaryCatalog = useMemo(() => board?.metricCatalog.filter((m) => !m.isSeries) || [], [board]);

  const drawerNavList = useMemo(() => {
    if (!board) return [];
    if (drawerRun && sortedRuns.some((r) => r.id === drawerRun.id)) return sortedRuns;
    return board.runs;
  }, [board, sortedRuns, drawerRun]);

  const drawerNavIdx = useMemo(
    () => (drawerRun ? drawerNavList.findIndex((r) => r.id === drawerRun.id) : -1),
    [drawerNavList, drawerRun],
  );

  const stepDrawerRun = useCallback(
    (delta: -1 | 1) => {
      if (drawerNavList.length <= 1 || drawerNavIdx < 0) return;
      const nextIdx = (drawerNavIdx + delta + drawerNavList.length) % drawerNavList.length;
      openRunDrawer(drawerNavList[nextIdx].id);
    },
    [drawerNavList, drawerNavIdx, openRunDrawer],
  );

  // Keyboard shortcuts: Escape closes topmost overlay; Left/Right arrows cycle drawer runs
  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        if (lightboxPhase === 'open' || lightboxPhase === 'entering') {
          closeLightbox();
        } else if (fileViewerPhase === 'open' || fileViewerPhase === 'entering') {
          closeFileViewer();
        } else if (drawerPhase === 'open' || drawerPhase === 'entering') {
          closeRunDrawer();
        } else if (openMenu !== 'none') {
          setOpenMenu('none');
        }
        return;
      }

      if ((drawerPhase === 'open' || drawerPhase === 'entering') && fileViewerPhase === 'closed') {
        const tag = (document.activeElement?.tagName || '').toUpperCase();
        if (tag === 'INPUT' || tag === 'TEXTAREA') return;
        if (ev.key === 'ArrowLeft') {
          ev.preventDefault();
          stepDrawerRun(-1);
        } else if (ev.key === 'ArrowRight') {
          ev.preventDefault();
          stepDrawerRun(1);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [openMenu, lightboxPhase, fileViewerPhase, drawerPhase, closeLightbox, closeFileViewer, closeRunDrawer, stepDrawerRun]);

  // Only animate the floating dock when revealed dynamically after initial load (zero mount jump)
  useEffect(() => {
    if (!board || !board.rootExists || isInlineCompare) {
      prevSelectedCountRef.current = null;
      setDockFadeIn(false);
      return;
    }
    const count = selectedRuns.length;
    if (prevSelectedCountRef.current === null) {
      prevSelectedCountRef.current = count;
      setDockFadeIn(false);
      return;
    }
    if (prevSelectedCountRef.current === 0 && count > 0) {
      setDockFadeIn(true);
    } else if (count === 0) {
      setDockFadeIn(false);
    }
    prevSelectedCountRef.current = count;
  }, [board, isInlineCompare, selectedRuns.length]);

  // Clamp open popovers inside viewport to prevent edge clipping on narrow side panes
  useLayoutEffect(() => {
    if (openMenu === 'none' || !shellRef.current) return;
    const pops = shellRef.current.querySelectorAll<HTMLElement>('.rt-popover, .rt-metric-popover');
    pops.forEach((pop) => {
      pop.style.setProperty('--pop-shift-x', '0px');
      const rect = pop.getBoundingClientRect();
      const margin = 10;
      let shift = 0;
      if (rect.right > window.innerWidth - margin) {
        shift = window.innerWidth - margin - rect.right;
      }
      if (rect.left + shift < margin) {
        shift += margin - (rect.left + shift);
      }
      if (Math.abs(shift) > 0.5) {
        pop.style.setProperty('--pop-shift-x', `${Math.round(shift)}px`);
      }
    });
  }, [openMenu]);

  // Scoped artifacts computations
  const hasAnyImages = useMemo(() => Boolean(board?.runs.some((r) => r.images.length > 0)), [board]);
  const hasAnyCheckpoints = Boolean(board && board.totalCheckpointBytes > 0);
  const hasAnyLogs = useMemo(() => Boolean(board?.runs.some((r) => Boolean(r.logFile))), [board]);

  const ckptScopedRuns = useMemo(() => {
    if (!board) return [];
    if (ckptScope === 'selected' && selectedRuns.length > 0) {
      return selectedRuns;
    }
    return board.runs;
  }, [board, ckptScope, selectedRuns]);

  const ckptRows = useMemo(
    () =>
      ckptScopedRuns.flatMap((r) =>
        r.checkpoints.map((ck) => ({
          runId: r.id,
          runName: r.name,
          color: runColors[r.id] || '#38bdf8',
          ck,
        })),
      ),
    [ckptScopedRuns, runColors],
  );

  const scopedTotalBytes = useMemo(() => ckptRows.reduce((acc, row) => acc + row.ck.sizeBytes, 0), [ckptRows]);
  const scopedReclaimItems = useMemo(() => ckptRows.filter((row) => !row.ck.isKeepCandidate), [ckptRows]);
  const scopedReclaimBytes = useMemo(
    () => scopedReclaimItems.reduce((acc, row) => acc + row.ck.sizeBytes, 0),
    [scopedReclaimItems],
  );
  const scopedKeepBytes = Math.max(0, scopedTotalBytes - scopedReclaimBytes);
  const keepRatioPct = scopedTotalBytes > 0 ? (scopedKeepBytes / scopedTotalBytes) * 100 : 0;
  const reclaimRatioPct = scopedTotalBytes > 0 ? (scopedReclaimBytes / scopedTotalBytes) * 100 : 0;

  const missingArtifactLabels = useMemo(() => {
    const missing: string[] = [];
    if (!hasAnyImages) missing.push(t.artifacts.imageCompareTitle);
    if (!hasAnyCheckpoints) missing.push(t.artifacts.checkpointTitle);
    if (!hasAnyLogs) missing.push(t.artifacts.logPreviewTitle);
    return missing;
  }, [hasAnyImages, hasAnyCheckpoints, hasAnyLogs, t]);

  const totalArtifactCount = useMemo(() => {
    if (!board) return 0;
    let total = 0;
    for (const r of board.runs) {
      total += r.images.length + r.checkpoints.length + (r.logFile ? 1 : 0);
    }
    return total;
  }, [board]);

  const allFilteredSelected = sortedRuns.length > 0 && sortedRuns.every((r) => selectedIds.has(r.id));
  const someFilteredSelected =
    sortedRuns.length > 0 && sortedRuns.some((r) => selectedIds.has(r.id)) && !allFilteredSelected;
  const selectedHaveSeries = useMemo(
    () => selectedRuns.some((r) => seriesCatalog.some((sc) => (r.metrics[sc.key]?.count || 0) >= 2)),
    [selectedRuns, seriesCatalog],
  );

  // Measure and animate GPU-accelerated sliding tab indicator
  useLayoutEffect(() => {
    const listEl = tabsListRef.current;
    const activeBtn = tabRefs.current[activeTab];
    if (!listEl || !activeBtn || !board || !board.rootExists) {
      tabsMeasuredRef.current = false;
      return;
    }

    let rafId: number | null = null;
    const measure = () => {
      const btn = tabRefs.current[activeTab];
      if (!btn) return;
      const left = btn.offsetLeft;
      const width = btn.offsetWidth;
      if (width <= 0) return;

      if (!tabsMeasuredRef.current) {
        setTabInk({ left, width, ready: false });
        if (rafId !== null) cancelAnimationFrame(rafId);
        rafId = requestAnimationFrame(() => {
          tabsMeasuredRef.current = true;
          setTabInk((prev) => (prev.width > 0 ? { ...prev, ready: true } : prev));
          rafId = null;
        });
      } else {
        setTabInk({ left, width, ready: true });
      }
    };

    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(listEl);
    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [activeTab, locale, board?.runs.length, activeMetrics.length, totalArtifactCount, isInlineCompare, board?.rootExists]);

  const isViewReady = Boolean(board) || showSkeleton || !loading;

  const fileViewerLines = useMemo(
    () => (fileViewerData ? fileViewerData.content.split(/\r?\n/) : []),
    [fileViewerData],
  );
  const fileViewerQueryTrim = fileViewerQuery.trim();
  const fileViewerMatchIndices = useMemo(() => {
    if (!fileViewerQueryTrim) return [];
    const qLower = fileViewerQueryTrim.toLowerCase();
    const out: number[] = [];
    for (let i = 0; i < fileViewerLines.length; i++) {
      if (fileViewerLines[i].toLowerCase().includes(qLower)) {
        out.push(i);
      }
    }
    return out;
  }, [fileViewerLines, fileViewerQueryTrim]);

  useEffect(() => {
    setFileViewerMatchPos(0);
    if (!fileViewerQueryTrim) {
      setFileViewerMatchesOnly(false);
    }
  }, [fileViewerQueryTrim]);

  const activeMatchLineIdx =
    fileViewerMatchIndices.length > 0
      ? fileViewerMatchIndices[Math.min(fileViewerMatchPos, fileViewerMatchIndices.length - 1)]
      : -1;

  const stepFileMatch = useCallback(
    (delta: -1 | 1) => {
      if (fileViewerMatchIndices.length === 0) return;
      setFileViewerMatchPos((prev) => {
        const n = fileViewerMatchIndices.length;
        const next = (prev + delta + n) % n;
        const targetLine = fileViewerMatchIndices[next];
        if (targetLine >= 2000) setFileViewerShowAll(true);
        return next;
      });
    },
    [fileViewerMatchIndices],
  );

  useEffect(() => {
    if (activeMatchLineIdx < 0 || fileViewerPhase === 'closed' || !fileCodeRef.current) return;
    const raf = requestAnimationFrame(() => {
      const el = fileCodeRef.current?.querySelector<HTMLElement>(`[data-line-idx="${activeMatchLineIdx}"]`);
      el?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    });
    return () => cancelAnimationFrame(raf);
  }, [activeMatchLineIdx, fileViewerPhase, fileViewerMatchesOnly, fileViewerShowAll]);

  // Auto-focus & select path input when opening root switcher popover
  useEffect(() => {
    if (openMenu !== 'root') return;
    const raf = requestAnimationFrame(() => {
      rootInputRef.current?.focus();
      rootInputRef.current?.select();
    });
    return () => cancelAnimationFrame(raf);
  }, [openMenu]);

  return (
    <div ref={shellRef} className={`rt-shell ${isInlineCompare ? 'rt-inline' : ''} ${isViewReady ? 'is-ready' : 'is-booting'}`}>
      {/* Unified Full-Bleed Sticky Navigation Bar */}
      <header className="rt-topbar">
        <div className="rt-header">
          <div className="rt-header-left">
            <span className="rt-brand-badge">
              <IconLogo size={24} />
            </span>
            <span className="rt-title">{t.appTitle}</span>

            {!isInlineCompare && board && (
              <>
                <span className="rt-vdiv" aria-hidden={true} />
                <div className="rt-menu-anchor" data-menu-container>
                  <button
                    className={`rt-root-btn ${openMenu === 'root' ? 'is-open' : ''}`}
                    onClick={() => {
                      const willOpen = openMenu !== 'root';
                      if (willOpen && board.rootDir) {
                        setRootInput(board.rootDir);
                      }
                      setOpenMenu(willOpen ? 'root' : 'none');
                    }}
                    title={board.rootDir}
                  >
                    <IconFolder size={13} />
                    <span className="rt-root-path-text">{readableRootLabel}</span>
                    <IconChevronDown size={11} className="rt-chevron" />
                  </button>

                  {openMenu === 'root' && (
                    <div className="rt-popover left rt-root-popover">
                      <div className="rt-popover-head">
                        <span className="rt-popover-title">{t.switchRootTitle}</span>
                        {board.rootDir && (
                          <button
                            className="rt-ghost-btn"
                            onClick={async () => {
                              const ok = await copyTextSafe(board.rootDir);
                              showToast(ok ? t.copiedRootPathToast : t.copyFailedToast, ok ? 'success' : 'error');
                            }}
                          >
                            <IconCopy size={11} />
                            <span>{t.copyCurrentPath}</span>
                          </button>
                        )}
                      </div>
                      <div className="rt-popover-hint">{t.enterPathHint}</div>
                      <div className="rt-popover-row">
                        <div className="rt-input-wrap">
                          <input
                            ref={rootInputRef}
                            className={`rt-input mono ${rootInput ? 'has-clear' : ''}`}
                            type="text"
                            value={rootInput}
                            placeholder={t.rootPathPlaceholder}
                            onInput={(e) => setRootInput((e.target as HTMLInputElement).value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') handleScanRoot();
                            }}
                          />
                          {rootInput && (
                            <button
                              className="rt-input-clear"
                              onClick={() => {
                                setRootInput('');
                                rootInputRef.current?.focus();
                              }}
                              aria-label="Clear path"
                            >
                              <IconX size={11} />
                            </button>
                          )}
                        </div>
                        <button
                          className="rt-btn rt-btn-primary"
                          onClick={() => handleScanRoot()}
                          disabled={loading || isRefreshing}
                        >
                          {rootInputMatchesCurrent ? t.rescanBtn : t.switchScanBtn}
                        </button>
                      </div>

                      {board.recentRoots.length > 0 && (
                        <>
                          <div className="rt-popover-section-label">{t.recentRoots}</div>
                          <div className="rt-recent-list">
                            {board.recentRoots.map((rr) => {
                              const isCurrent = normalizeRootCompare(rr) === normalizeRootCompare(board.rootDir);
                              return (
                                <button
                                  key={rr}
                                  className={`rt-recent-item ${isCurrent ? 'active' : ''}`}
                                  title={rr}
                                  onClick={() => handleScanRoot(rr)}
                                >
                                  <IconFolder size={12} className="rt-recent-icon" />
                                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1 }}>
                                    {rr}
                                  </span>
                                  {isCurrent && <IconCheck size={12} />}
                                </button>
                              );
                            })}
                          </div>
                        </>
                      )}

                      {!board.isDemoRoot && (
                        <button className="rt-btn rt-btn-xs rt-popover-demo-btn" onClick={() => handleScanRoot('__DEMO__')}>
                          <IconSparkles size={12} />
                          <span>{t.demoDataset}</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
                {board.isDemoRoot && <span className="rt-demo-tag">{t.demoBadge}</span>}
              </>
            )}
          </div>

          <div className="rt-action-cluster">
            {!isInlineCompare && board?.rootExists && (
              <button
                className={`rt-ghost-btn rt-live-btn ${liveRefresh ? 'active' : ''}`}
                onClick={() => setLiveRefresh((v) => !v)}
                title={liveRefresh ? t.liveTooltipOn : t.liveTooltipOff}
              >
                {liveRefresh ? <span className="rt-status-dot running" /> : <IconActivity size={13} />}
                <span className="rt-live-label">{t.liveBtn}</span>
              </button>
            )}

            <button
              className="rt-ghost-btn"
              onClick={() => handleScanRoot(board?.rootDir, true)}
              disabled={loading || isRefreshing}
              title={t.refreshBtn}
            >
              <IconRefresh size={13} className={isRefreshing ? 'rt-spin' : undefined} />
            </button>

            <span className="rt-cluster-sep" aria-hidden={true} />

            <button className="rt-ghost-btn rt-locale-btn" onClick={cycleLocale} title="EN / 中文">
              <IconGlobe size={13} />
              <span>{locale === 'zh' ? 'EN' : '中'}</span>
            </button>

            {!isInlineCompare && (
              <div className="rt-menu-anchor" data-menu-container>
                <button
                  className={`rt-ghost-btn ${openMenu === 'help' ? 'is-open' : ''}`}
                  onClick={() => setOpenMenu((m) => (m === 'help' ? 'none' : 'help'))}
                  title={t.guideBtnTitle}
                >
                  <IconHelp size={13} />
                </button>

                {openMenu === 'help' && (
                  <div className="rt-popover">
                    <div style={{ fontWeight: 700, fontSize: 12, color: 'var(--rt-text)' }}>{t.guideTitle}</div>
                    {t.guideSteps.map((stepText, idx) => (
                      <div key={idx} className="rt-guide-step">
                        <span className="rt-guide-num">{idx + 1}</span>
                        <span>{stepText}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Navigation Tabs Row with Sliding Liquid Glass Indicator */}
        {board && board.rootExists && (
          <div className="rt-tabbar">
            <nav className="rt-tabs-list" ref={tabsListRef} aria-label="Workspace Views">
              {tabInk.width > 0 && (
                <span
                  className={`rt-tab-slider ${tabInk.ready ? 'ready' : ''}`}
                  style={{
                    transform: `translate3d(${tabInk.left}px, 0, 0)`,
                    width: `${tabInk.width}px`,
                  }}
                  aria-hidden={true}
                />
              )}
              <button
                ref={(el) => {
                  tabRefs.current.overview = el;
                }}
                className={`rt-tab-link ${activeTab === 'overview' ? 'active' : ''}`}
                onClick={() => switchTab('overview')}
              >
                <IconTable size={13} />
                <span>{t.tabs.overview}</span>
                {board.runs.length > 0 && <span className="rt-tab-count rt-num">{board.runs.length}</span>}
              </button>
              <button
                ref={(el) => {
                  tabRefs.current.charts = el;
                }}
                className={`rt-tab-link ${activeTab === 'charts' ? 'active' : ''}`}
                onClick={() => switchTab('charts')}
              >
                <IconChart size={13} />
                <span>{t.tabs.charts}</span>
                {activeMetrics.length > 0 && <span className="rt-tab-count rt-num">{activeMetrics.length}</span>}
              </button>
              {!isInlineCompare && (
                <button
                  ref={(el) => {
                    tabRefs.current.artifacts = el;
                  }}
                  className={`rt-tab-link ${activeTab === 'artifacts' ? 'active' : ''}`}
                  onClick={() => switchTab('artifacts')}
                >
                  <IconHardDrive size={13} />
                  <span>{t.tabs.artifacts}</span>
                  {totalArtifactCount > 0 && <span className="rt-tab-count rt-num">{totalArtifactCount}</span>}
                </button>
              )}
            </nav>

            {board.runs.length > 0 && (
              <div className="rt-tab-meta">
                {!isInlineCompare && primaryKpi && (
                  <span className="rt-kpi-pill rt-num">
                    <span className="rt-kpi-dot" />
                    <span>{t.summaryLine(primaryKpi.count)}</span>
                    {primaryKpi.key && primaryKpi.best && (
                      <>
                        <span className="rt-kpi-sep">·</span>
                        <span className="rt-kpi-key">{primaryKpi.key}</span>
                        <strong className="rt-kpi-val">{primaryKpi.best}</strong>
                      </>
                    )}
                  </span>
                )}

                <div className="rt-menu-anchor" data-menu-container>
                  <button
                    className={`rt-pill-select ${openMenu === 'preset' ? 'is-open' : ''}`}
                    onClick={() => setOpenMenu((m) => (m === 'preset' ? 'none' : 'preset'))}
                  >
                    <span>{t.presets[preset]}</span>
                    <IconChevronDown size={11} className="rt-chevron" />
                  </button>

                  {openMenu === 'preset' && (
                    <div className="rt-popover narrow">
                      {(['smart', 'top5', 'anomalies', 'all'] as const).map((pk) => (
                        <button
                          key={pk}
                          className={`rt-menu-item ${preset === pk ? 'active' : ''}`}
                          onClick={() => applyPreset(pk)}
                        >
                          <span>{t.presets[pk]}</span>
                          {preset === pk && <IconCheck size={12} />}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </header>

      <main className="rt-main">
        {/* Delayed Loading Skeleton (only appears if initial scan > 280ms) */}
        {!board && loading && showSkeleton && (
          <div className="rt-skeleton-card">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--rt-text-muted)', fontSize: 12 }}>
              <IconRefresh size={13} className="rt-spin" />
              <span>{t.scanningRuns}</span>
            </div>
            <div className="rt-skeleton-line" style={{ width: '78%' }} />
            <div className="rt-skeleton-line" style={{ width: '56%' }} />
            <div className="rt-skeleton-line" style={{ width: '66%' }} />
          </div>
        )}

        {/* Missing / Invalid Directory Banner */}
        {board && !board.rootExists && (
          <div className="rt-error-banner">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 600, color: 'var(--rt-bad)', fontSize: 12.5 }}>
              <IconAlert size={14} />
              <span>{t.invalidRootTitle}</span>
            </div>
            <div style={{ fontSize: 11.5, color: 'var(--rt-text-muted)' }}>{t.invalidRootDesc(board.rootDir)}</div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 2 }}>
              <button className="rt-btn rt-btn-xs rt-btn-primary" onClick={() => handleScanRoot('__DEMO__')}>
                <IconSparkles size={11} />
                <span>{t.backToDemoBtn}</span>
              </button>
              {board.recentRoots[0] && (
                <button className="rt-btn rt-btn-xs" onClick={() => handleScanRoot(board.recentRoots[0])}>
                  <IconFolder size={11} />
                  <span className="rt-num">{board.recentRoots[0].split('/').slice(-2).join('/')}</span>
                </button>
              )}
            </div>
          </div>
        )}

      {/* TAB 1: Sortable & Customizable Matrix Table */}
      {activeTab === 'overview' && board && board.rootExists && (
        <div className={`rt-panel-view ${tabSwitchCount > 0 ? 'is-tab-switch' : ''}`}>
          <div className="rt-toolbar">
            <div className="rt-input-wrap" style={{ maxWidth: 230, minWidth: 160 }}>
              <span className="rt-input-icon">
                <IconSearch size={13} />
              </span>
              <input
                className={`rt-input has-icon ${searchQuery ? 'has-clear' : ''}`}
                type="text"
                value={searchQuery}
                placeholder={t.controls.searchRuns}
                onInput={(e) => setSearchQuery((e.target as HTMLInputElement).value)}
              />
              {searchQuery && (
                <button className="rt-input-clear" onClick={() => setSearchQuery('')} aria-label="Clear search">
                  <IconX size={11} />
                </button>
              )}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <button
                type="button"
                role="switch"
                aria-checked={diffOnly}
                className={`rt-switch-btn ${diffOnly ? 'on' : ''}`}
                onClick={() => {
                  const next = !diffOnly;
                  setDiffOnly(next);
                  persistPref({ diffOnly: next });
                }}
              >
                <span className="rt-switch" aria-hidden={true}>
                  <span className="rt-switch-thumb" />
                </span>
                <span className="rt-switch-text">{t.controls.diffOnly}</span>
              </button>

              {board.runs.length > 0 && (selectedOnlyTable || (selectedIds.size > 0 && selectedIds.size < board.runs.length)) && (
                <button
                  type="button"
                  role="switch"
                  aria-checked={selectedOnlyTable}
                  className={`rt-switch-btn ${selectedOnlyTable ? 'on' : ''}`}
                  onClick={() => setSelectedOnlyTable((v) => !v)}
                >
                  <span className="rt-switch" aria-hidden={true}>
                    <span className="rt-switch-thumb" />
                  </span>
                  <span className="rt-switch-text">{t.controls.selectedOnly}</span>
                </button>
              )}

              {board.metricCatalog.length > 0 && (
                <div className="rt-menu-anchor" data-menu-container>
                  <button
                    className={`rt-btn rt-btn-xs ${openMenu === 'tableCols' ? 'is-open' : ''}`}
                    onClick={() => setOpenMenu((m) => (m === 'tableCols' ? 'none' : 'tableCols'))}
                  >
                    <IconColumns size={12} />
                    <span className="rt-num">{t.controls.columnsBtn(tableMetricCols.length, board.metricCatalog.length)}</span>
                    <IconChevronDown size={11} className="rt-chevron" />
                  </button>

                  {openMenu === 'tableCols' && (
                    <div className="rt-metric-popover right">
                      <div className="rt-popover-actions">
                        <button
                          className="rt-ghost-btn"
                          style={{ height: 22, fontSize: 11 }}
                          onClick={() => {
                            const next = board.metricCatalog.slice(0, 5).map((m) => m.key);
                            setTableMetricKeys(next);
                            persistPref({ tableMetrics: next });
                          }}
                        >
                          {t.controls.resetCols}
                        </button>
                        <button
                          className="rt-ghost-btn"
                          style={{ height: 22, fontSize: 11 }}
                          onClick={() => {
                            const next = board.metricCatalog.map((m) => m.key);
                            setTableMetricKeys(next);
                            persistPref({ tableMetrics: next });
                          }}
                        >
                          {t.presets.all}
                        </button>
                      </div>

                      {seriesCatalog.length > 0 && (
                        <div className="rt-metric-group">
                          <div className="rt-metric-group-title">{t.charts.seriesMetricsGroup}</div>
                          {seriesCatalog.map((mc) => {
                            const checked = tableMetricCols.some((c) => c.key === mc.key);
                            return (
                              <button
                                key={mc.key}
                                className={`rt-metric-option ${checked ? 'is-checked' : ''}`}
                                onClick={() => toggleTableMetricCol(mc.key)}
                              >
                                <span className="rt-option-lead">
                                  <span className={`rt-checkbox ${checked ? 'checked' : ''}`}>
                                    <IconCheck size={10.5} />
                                  </span>
                                  <span className="rt-num rt-option-label">{mc.key}</span>
                                </span>
                                <span className="rt-option-dir">{mc.direction === 'min' ? '↓' : '↑'}</span>
                              </button>
                            );
                          })}
                        </div>
                      )}

                      {summaryCatalog.length > 0 && (
                        <div className="rt-metric-group">
                          <div className="rt-metric-group-title">{t.charts.summaryMetricsGroup}</div>
                          {summaryCatalog.map((mc) => {
                            const checked = tableMetricCols.some((c) => c.key === mc.key);
                            return (
                              <button
                                key={mc.key}
                                className={`rt-metric-option ${checked ? 'is-checked' : ''}`}
                                onClick={() => toggleTableMetricCol(mc.key)}
                              >
                                <span className="rt-option-lead">
                                  <span className={`rt-checkbox ${checked ? 'checked' : ''}`}>
                                    <IconCheck size={10.5} />
                                  </span>
                                  <span className="rt-num rt-option-label">{mc.key}</span>
                                </span>
                                <span className="rt-option-dir">{mc.direction === 'min' ? '↓' : '↑'}</span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {sortedRuns.length === 0 ? (
            <div className="rt-card" style={{ color: 'var(--rt-text-muted)', padding: 26, textAlign: 'center' }}>
              {t.table.emptyRuns}
            </div>
          ) : (
            <div className="rt-table-wrap">
              <table className="rt-table">
                <thead>
                  <tr>
                    <th className="rt-sticky-col">
                      <div className="rt-sticky-head-inner">
                        <span
                          className={`rt-checkbox ${allFilteredSelected ? 'checked' : someFilteredSelected ? 'indeterminate' : ''}`}
                          title={t.controls.selectAllFiltered}
                          onClick={toggleAllFilteredRuns}
                        >
                          {someFilteredSelected ? <IconMinus size={10.5} /> : <IconCheck size={10.5} />}
                        </span>
                        <button
                          className={`rt-th-sort ${sortState?.key === '__run' ? 'active' : ''}`}
                          onClick={() => cycleSort('__run', 'asc')}
                        >
                          <span>{t.table.run}</span>
                          {renderSortIcon('__run')}
                        </button>
                      </div>
                    </th>
                    <th>
                      <button
                        className={`rt-th-sort ${sortState?.key === '__status' ? 'active' : ''}`}
                        onClick={() => cycleSort('__status', 'asc')}
                      >
                        <span>{t.table.status}</span>
                        {renderSortIcon('__status')}
                      </button>
                    </th>
                    <th className="rt-num">
                      <button
                        className={`rt-th-sort ${sortState?.key === '__steps' ? 'active' : ''}`}
                        onClick={() => cycleSort('__steps', 'desc')}
                      >
                        <span>{t.table.steps}</span>
                        {renderSortIcon('__steps')}
                      </button>
                    </th>
                    <th className="rt-num">
                      <button
                        className={`rt-th-sort ${sortState?.key === '__duration' ? 'active' : ''}`}
                        onClick={() => cycleSort('__duration', 'desc')}
                      >
                        <span>{t.table.duration}</span>
                        {renderSortIcon('__duration')}
                      </button>
                    </th>
                    {displayedHparamKeys.map((hk) => {
                      const sortKey = `hp:${hk}`;
                      return (
                        <th key={`hp-${hk}`} className="rt-num">
                          <button
                            className={`rt-th-sort ${sortState?.key === sortKey ? 'active' : ''}`}
                            onClick={() => cycleSort(sortKey, 'asc')}
                          >
                            <span>{hk}</span>
                            {renderSortIcon(sortKey)}
                          </button>
                        </th>
                      );
                    })}
                    {tableMetricCols.map((mc, idx) => {
                      const sortKey = `m:${mc.key}`;
                      const defaultSortDir = mc.direction === 'min' ? 'asc' : 'desc';
                      return (
                        <th key={`m-${mc.key}`} className={`rt-num ${idx === 0 ? 'rt-metric-col-start' : ''}`}>
                          <button
                            className={`rt-th-sort ${sortState?.key === sortKey ? 'active' : ''}`}
                            onClick={() => cycleSort(sortKey, defaultSortDir)}
                            title={`${mc.key} (${mc.direction === 'min' ? '↓' : '↑'})`}
                          >
                            <span>{mc.key}</span>
                            <span className="rt-th-dir">{mc.direction === 'min' ? '↓' : '↑'}</span>
                            {renderSortIcon(sortKey)}
                          </button>
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody>
                  {sortedRuns.map((run) => {
                    const checked = selectedIds.has(run.id);
                    const isBase = baselineId === run.id;
                    const isInspected = inspectedRunId === run.id && drawerPhase !== 'closed';
                    const color = runColors[run.id] || '#38bdf8';
                    const inspectFiles = getRunInspectableFiles(run);

                    return (
                      <tr
                        key={run.id}
                        className={`${checked ? '' : 'rt-row-unselected'} ${isBase ? 'rt-row-baseline' : ''} ${isInspected ? 'rt-row-inspected' : ''}`}
                      >
                        <td className="rt-sticky-col">
                          <div className="rt-run-row-main">
                            <div className="rt-run-ident">
                              <span
                                className={`rt-checkbox ${checked ? 'checked' : ''}`}
                                onClick={() => toggleRunSelection(run.id)}
                              >
                                <IconCheck size={10} />
                              </span>
                              <span className="rt-swatch" style={{ background: color }} />
                              <button
                                className="rt-run-name-btn"
                                title={`${run.name} · ${t.table.clickForDetails}`}
                                onClick={() => openRunDrawer(run.id)}
                              >
                                {run.name}
                              </button>
                              {isBase && <span className="rt-base-tag">{t.controls.baseline}</span>}
                              {run.anomalies.length > 0 && (
                                <span
                                  style={{ color: 'var(--rt-bad)', display: 'inline-flex', alignItems: 'center', gap: 2 }}
                                  title={run.anomalies.map((a) => a.message).join('\n')}
                                >
                                  <IconAlert size={12} />
                                </span>
                              )}
                            </div>

                            <div className={`rt-row-hover-actions ${isBase ? 'pinned' : ''}`}>
                              <button
                                className={`rt-icon-act ${isBase ? 'active' : ''}`}
                                title={isBase ? t.controls.clearBaseline : t.controls.setBaseline}
                                onClick={() => {
                                  const next = isBase ? null : run.id;
                                  setBaselineId(next);
                                  persistPref({ baselineRunId: next });
                                }}
                              >
                                <IconPin size={12} />
                              </button>
                              {run.configFiles[0] && (
                                <button
                                  className="rt-icon-act"
                                  title={`${t.table.openConfig}: ${run.configFiles[0].name}`}
                                  onClick={() => openFileViewer(run.configFiles[0], inspectFiles)}
                                >
                                  <IconFile size={12} />
                                </button>
                              )}
                              {run.logFile && (
                                <button
                                  className="rt-icon-act"
                                  title={`${t.table.openLog}: ${run.logFile.name}`}
                                  onClick={() => openFileViewer(run.logFile!, inspectFiles)}
                                >
                                  <IconTerminal size={12} />
                                </button>
                              )}
                            </div>
                          </div>
                        </td>

                        <td>
                          <span className="rt-status-inline">
                            <span className={`rt-status-dot ${run.status}`} />
                            <span>{t.status[run.status] || run.status}</span>
                          </span>
                        </td>

                        <td className="rt-num">
                          {run.totalSteps}
                          {run.maxEpoch !== null ? ` / ep ${run.maxEpoch}` : ''}
                        </td>

                        <td className="rt-num" style={{ color: 'var(--rt-text-muted)' }}>
                          {formatDuration(run.durationSec)}
                        </td>

                        {displayedHparamKeys.map((hk) => {
                          const val = run.hparams[hk];
                          const textVal = val === undefined || val === null ? '—' : String(val);
                          return (
                            <td
                              key={`cell-${run.id}-${hk}`}
                              className="rt-num rt-hp-cell"
                              title={val === undefined || val === null ? undefined : textVal}
                            >
                              {textVal}
                            </td>
                          );
                        })}

                        {tableMetricCols.map((mc, idx) => {
                          const ms = run.metrics[mc.key];
                          if (!ms) {
                            return (
                              <td
                                key={`mcell-${run.id}-${mc.key}`}
                                className={`rt-num ${idx === 0 ? 'rt-metric-col-start' : ''}`}
                                style={{ color: 'var(--rt-text-subtle)' }}
                              >
                                —
                              </td>
                            );
                          }

                          const bestVal = bestByMetric.get(mc.key);
                          const isGlobalBest = bestVal !== undefined && Math.abs(ms.best - bestVal) <= 1e-12;

                          let deltaNode = null;
                          const baseMs = baselineRun?.metrics[mc.key];
                          if (baselineRun && run.id !== baselineRun.id && baseMs && Math.abs(baseMs.best) > 1e-9) {
                            const pct = ((ms.best - baseMs.best) / Math.abs(baseMs.best)) * 100;
                            if (Math.abs(pct) >= 0.05) {
                              const improved = mc.direction === 'min' ? pct < 0 : pct > 0;
                              const sign = pct > 0 ? '+' : '';
                              deltaNode = (
                                <span className={improved ? 'rt-delta-good' : 'rt-delta-bad'}>
                                  {sign}
                                  {pct.toFixed(1)}%
                                </span>
                              );
                            }
                          }

                          return (
                            <td key={`mcell-${run.id}-${mc.key}`} className={`rt-num ${idx === 0 ? 'rt-metric-col-start' : ''}`}>
                              <div style={{ display: 'inline-flex', alignItems: 'center' }}>
                                {isGlobalBest && (
                                  <span className="rt-crown">
                                    <IconCrown size={11} />
                                  </span>
                                )}
                                <strong className={isGlobalBest ? 'rt-best-val' : undefined} style={{ fontWeight: isGlobalBest ? 700 : 500 }}>
                                  {formatNum(ms.best)}
                                </strong>
                                {deltaNode}
                                <Sparkline points={ms.sparkline} color={ms.hasAnomaly ? '#f43f5e' : color} />
                              </div>
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: Spacious Jitter-Free Charts + Quick Run Switcher + Grouped Metric Picker */}
      {activeTab === 'charts' && board && board.rootExists && (
        <div className={`rt-panel-view ${tabSwitchCount > 0 ? 'is-tab-switch' : ''}`}>
          <div className="rt-charts-controls">
            <div className="rt-charts-controls-group">
              {/* Quick Runs Switcher */}
              {!isInlineCompare && board.runs.length > 0 && (
                <div className="rt-menu-anchor" data-menu-container>
                  <button
                    className={`rt-btn rt-btn-xs ${openMenu === 'chartRuns' ? 'is-open' : ''}`}
                    onClick={() => setOpenMenu((m) => (m === 'chartRuns' ? 'none' : 'chartRuns'))}
                  >
                    <IconLayers size={11} />
                    <span className="rt-num">{t.charts.runsPickerBtn(selectedRuns.length, board.runs.length)}</span>
                    <IconChevronDown size={11} className="rt-chevron" />
                  </button>

                  {openMenu === 'chartRuns' && (
                    <div className="rt-metric-popover">
                      <div className="rt-popover-actions">
                        <button className="rt-ghost-btn" style={{ height: 22, fontSize: 11 }} onClick={() => applyPreset('all')}>
                          {t.presets.all}
                        </button>
                        <button
                          className="rt-ghost-btn"
                          style={{ height: 22, fontSize: 11 }}
                          onClick={() => {
                            setPreset('custom');
                            setSelectedIds(new Set());
                          }}
                        >
                          {t.controls.clearSelection}
                        </button>
                      </div>
                      <div className="rt-metric-group">
                        {board.runs.map((r) => {
                          const checked = selectedIds.has(r.id);
                          const color = runColors[r.id] || '#38bdf8';
                          return (
                            <button
                              key={r.id}
                              className={`rt-metric-option ${checked ? 'is-checked' : ''}`}
                              onClick={() => toggleRunSelection(r.id)}
                            >
                              <span className="rt-option-lead">
                                <span className={`rt-checkbox ${checked ? 'checked' : ''}`}>
                                  <IconCheck size={10.5} />
                                </span>
                                <span className="rt-option-run-ident">
                                  <span className="rt-swatch" style={{ background: color }} />
                                  <span className="rt-num rt-option-label">{r.name}</span>
                                </span>
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Grouped Metric Selector Dropdown */}
              <div className="rt-menu-anchor" data-menu-container>
                <button
                  className={`rt-btn rt-btn-xs ${openMenu === 'metrics' ? 'is-open' : ''}`}
                  onClick={() => setOpenMenu((m) => (m === 'metrics' ? 'none' : 'metrics'))}
                >
                  <span className="rt-num">{t.charts.metricPickerBtn(activeMetrics.length, board.metricCatalog.length)}</span>
                  <IconChevronDown size={11} className="rt-chevron" />
                </button>

                {openMenu === 'metrics' && (
                  <div className="rt-metric-popover">
                    <div className="rt-popover-actions">
                      <button
                        className="rt-ghost-btn"
                        style={{ height: 22, fontSize: 11 }}
                        onClick={() => {
                          const next = (seriesCatalog.length > 0 ? seriesCatalog : board.metricCatalog)
                            .slice(0, 4)
                            .map((m) => m.key);
                          setActiveMetrics(next);
                          persistPref({ pinnedMetrics: next });
                        }}
                      >
                        {t.charts.onlySeriesAction}
                      </button>
                      <button
                        className="rt-ghost-btn"
                        style={{ height: 22, fontSize: 11 }}
                        onClick={() => {
                          setActiveMetrics([]);
                          persistPref({ pinnedMetrics: [] });
                        }}
                      >
                        {t.charts.clearMetricsAction}
                      </button>
                    </div>

                    {seriesCatalog.length > 0 && (
                      <div className="rt-metric-group">
                        <div className="rt-metric-group-title">{t.charts.seriesMetricsGroup}</div>
                        {seriesCatalog.map((mc) => {
                          const checked = activeMetrics.includes(mc.key);
                          return (
                            <button
                              key={mc.key}
                              className={`rt-metric-option ${checked ? 'is-checked' : ''}`}
                              onClick={() => toggleMetric(mc.key)}
                            >
                              <span className="rt-option-lead">
                                <span className={`rt-checkbox ${checked ? 'checked' : ''}`}>
                                  <IconCheck size={10.5} />
                                </span>
                                <span className="rt-num rt-option-label">{mc.key}</span>
                              </span>
                              <span className="rt-option-dir">{mc.direction === 'min' ? '↓' : '↑'}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {summaryCatalog.length > 0 && (
                      <div className="rt-metric-group">
                        <div className="rt-metric-group-title">{t.charts.summaryMetricsGroup}</div>
                        {summaryCatalog.map((mc) => {
                          const checked = activeMetrics.includes(mc.key);
                          return (
                            <button
                              key={mc.key}
                              className={`rt-metric-option ${checked ? 'is-checked' : ''}`}
                              onClick={() => toggleMetric(mc.key)}
                            >
                              <span className="rt-option-lead">
                                <span className={`rt-checkbox ${checked ? 'checked' : ''}`}>
                                  <IconCheck size={10.5} />
                                </span>
                                <span className="rt-num rt-option-label">{mc.key}</span>
                              </span>
                              <span className="rt-option-dir">{mc.direction === 'min' ? '↓' : '↑'}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Honest X-Axis Switcher */}
              <div className="rt-axis-seg">
                {(
                  [
                    { key: 'epoch' as XAxisMode, label: t.controls.xEpoch, ok: axesAvail.epoch },
                    { key: 'step' as XAxisMode, label: t.controls.xStep, ok: axesAvail.step },
                    { key: 'time' as XAxisMode, label: t.controls.xTimeAuto, ok: axesAvail.time },
                  ] as const
                ).map((ax) => (
                  <button
                    key={ax.key}
                    className={`rt-axis-btn ${xAxis === ax.key ? 'active' : ''}`}
                    disabled={!ax.ok}
                    title={ax.ok ? ax.label : t.controls.xAxisUnavailable(ax.label)}
                    onClick={() => {
                      if (!ax.ok) return;
                      setXAxis(ax.key);
                      persistPref({ xAxis: ax.key });
                    }}
                  >
                    {ax.label}
                  </button>
                ))}
              </div>

              <label className="rt-slider-group">
                <span>{t.controls.smoothing}</span>
                <input
                  className="rt-slider"
                  type="range"
                  min="0"
                  max="0.95"
                  step="0.05"
                  value={smoothing}
                  style={{ '--val-pct': `${(smoothing / 0.95) * 100}%` } as Record<string, string>}
                  onInput={(e) => setSmoothing(Number((e.target as HTMLInputElement).value))}
                  onChange={(e) => persistPref({ smoothing: Number((e.target as HTMLInputElement).value) })}
                />
                <span className="rt-num rt-slider-val">
                  {smoothing.toFixed(2)}
                </span>
              </label>

              <button
                type="button"
                role="switch"
                aria-checked={logScale}
                className={`rt-switch-btn ${logScale ? 'on' : ''}`}
                onClick={() => {
                  const next = !logScale;
                  setLogScale(next);
                  persistPref({ logScale: next });
                }}
              >
                <span className="rt-switch" aria-hidden={true}>
                  <span className="rt-switch-thumb" />
                </span>
                <span className="rt-switch-text">{t.controls.logScale}</span>
              </button>
            </div>

            {!isInlineCompare && (
              <span style={{ fontSize: 11, color: 'var(--rt-text-subtle)' }}>{t.charts.zoomHint}</span>
            )}
          </div>

          {seriesCatalog.length > 0 && selectedRuns.length > 0 && !selectedHaveSeries && (
            <div className="rt-artifacts-footnote" style={{ justifyContent: 'space-between', padding: '7px 12px' }}>
              <span>{t.charts.selectSeriesRunsHint}</span>
              <button
                className="rt-btn rt-btn-xs"
                onClick={() => {
                  const seriesRuns = board.runs
                    .filter((r) => seriesCatalog.some((sc) => (r.metrics[sc.key]?.count || 0) >= 2))
                    .map((r) => r.id);
                  setPreset('custom');
                  setSelectedIds(new Set([...selectedIds, ...seriesRuns]));
                }}
              >
                {t.charts.addSeriesRunsAction}
              </button>
            </div>
          )}

          {selectedRuns.some((r) => r.anomalies.length > 0) && (
            <div
              className="rt-card"
              style={{
                borderColor: 'rgba(244, 63, 94, 0.35)',
                background: 'var(--rt-bad-soft)',
                padding: '9px 14px',
                gap: 4,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600, color: 'var(--rt-bad)', fontSize: 12 }}>
                <IconAlert size={13} />
                <span>{t.charts.anomaliesTitle}</span>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 2, fontSize: 11.5 }}>
                {selectedRuns.flatMap((r) =>
                  r.anomalies.map((a, idx) => (
                    <div key={`${r.id}-anom-${idx}`} className="rt-num">
                      <strong>[{r.name}]</strong> {a.message}
                    </div>
                  )),
                )}
              </div>
            </div>
          )}

          {selectedRuns.length === 0 || activeMetrics.length === 0 ? (
            <div className="rt-card" style={{ textAlign: 'center', padding: 28, color: 'var(--rt-text-muted)' }}>
              {t.charts.noData}
            </div>
          ) : (
            <div className="rt-charts-grid">
              {activeMetrics.map((mKey, idx) => {
                const entry = board.metricCatalog.find((c) => c.key === mKey);
                return (
                  <ChartCard
                    key={mKey}
                    cardIndex={idx}
                    metricKey={mKey}
                    direction={entry?.direction || 'max'}
                    runs={selectedRuns}
                    seriesMap={seriesMap}
                    runColors={runColors}
                    baselineRun={baselineRun}
                    smoothing={smoothing}
                    logScale={logScale}
                    xAxis={xAxis}
                    theme={theme}
                    noPointsText={t.charts.noPointsOnAxis}
                    noMetricText={t.charts.noMetricInSelected}
                    logEmptyText={t.charts.logNonPositive}
                    resetZoomText={t.charts.resetZoom}
                    legendHint={t.charts.legendIsolateHint}
                    onInspectRun={openRunDrawer}
                  />
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: Refined Non-Overlapping Artifacts, Storage Bar & Smart Empty States */}
      {activeTab === 'artifacts' && board && board.rootExists && (
        <div className={`rt-panel-view ${tabSwitchCount > 0 ? 'is-tab-switch' : ''}`}>
          {!hasAnyImages && !hasAnyCheckpoints && !hasAnyLogs ? (
            <div className="rt-card" style={{ textAlign: 'center', padding: 28, color: 'var(--rt-text-muted)' }}>
              {t.artifacts.allArtifactsEmpty}
            </div>
          ) : (
            <>
              {hasAnyImages && (
                <div className="rt-card">
                  <div className="rt-toolbar">
                    <span className="rt-card-title">
                      <IconImages size={14} />
                      <span>{t.artifacts.imageCompareTitle}</span>
                    </span>
                    {allImageNames.length > 0 && (
                      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                        {allImageNames.map((imgName) => (
                          <button
                            key={imgName}
                            className={`rt-legend-item rt-num ${selectedImageName === imgName ? 'active' : ''}`}
                            onClick={() => setSelectedImageName(imgName)}
                          >
                            {imgName}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {allImageNames.length === 0 ? (
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', color: 'var(--rt-text-muted)', fontSize: 12 }}>
                      <span>{t.artifacts.noImagesInSelected}</span>
                      <button className="rt-btn rt-btn-xs" onClick={() => applyPreset('all')}>
                        {t.artifacts.viewAllRunsAction}
                      </button>
                    </div>
                  ) : (
                    <div className="rt-image-grid">
                      {selectedRuns.map((r) => {
                        const art = r.images.find((i) => i.relPath === selectedImageName);
                        if (!art) return null;
                        const uri = imageCache[art.absPath];
                        return (
                          <div key={`${r.id}-${art.relPath}`} className="rt-img-box">
                            <div
                              style={{
                                padding: '6px 10px',
                                borderBottom: '1px solid var(--rt-border)',
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                fontSize: 11.5,
                                fontWeight: 600,
                              }}
                            >
                              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                                <span className="rt-swatch" style={{ background: runColors[r.id] }} />
                                <span>{r.name}</span>
                              </span>
                              <span className="rt-num" style={{ fontSize: 10.5, color: 'var(--rt-text-muted)' }}>
                                {formatBytes(art.sizeBytes)}
                              </span>
                            </div>
                            {uri ? (
                              <img src={uri} alt={`${r.name} - ${art.name}`} onClick={() => openLightbox(uri)} />
                            ) : (
                              <div className="rt-img-placeholder">
                                {imageErrors[art.absPath] ? t.artifacts.imageLoadError : t.artifacts.loadingImage}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {hasAnyCheckpoints && (
                <div className="rt-card">
                  <div className="rt-toolbar">
                    <span className="rt-card-title">
                      <IconHardDrive size={14} />
                      <span>{t.artifacts.checkpointTitle}</span>
                    </span>
                    {selectedRuns.length > 0 && selectedRuns.length < board.runs.length && (
                      <div className="rt-axis-seg">
                        <button
                          className={`rt-axis-btn ${ckptScope === 'selected' ? 'active' : ''}`}
                          onClick={() => setCkptScope('selected')}
                        >
                          {t.artifacts.scopeSelected} ({selectedRuns.length})
                        </button>
                        <button
                          className={`rt-axis-btn ${ckptScope === 'all' ? 'active' : ''}`}
                          onClick={() => setCkptScope('all')}
                        >
                          {t.artifacts.scopeAll} ({board.runs.length})
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Clean Non-Overlapping KPI Stat Strip + Cleanup Button */}
                  <div className="rt-ckpt-stats">
                    <div className="rt-ckpt-metrics">
                      <div className="rt-ckpt-stat">
                        <span className="rt-ckpt-stat-label">{t.artifacts.totalCkpt}</span>
                        <span className="rt-ckpt-stat-val rt-num">{formatBytes(scopedTotalBytes)}</span>
                      </div>
                      <div className="rt-ckpt-stat">
                        <span className="rt-ckpt-stat-label">{t.artifacts.keepCkpt}</span>
                        <span className="rt-ckpt-stat-val rt-num" style={{ color: 'var(--rt-good)' }}>
                          {formatBytes(scopedKeepBytes)}
                        </span>
                      </div>
                      {scopedReclaimBytes > 0 && (
                        <div className="rt-ckpt-stat">
                          <span className="rt-ckpt-stat-label">{t.artifacts.reclaimableCkpt}</span>
                          <span className="rt-ckpt-stat-val rt-num" style={{ color: 'var(--rt-warn)' }}>
                            {formatBytes(scopedReclaimBytes)}
                          </span>
                        </div>
                      )}
                    </div>

                    {scopedReclaimItems.length > 0 && (
                      <button
                        className="rt-btn rt-btn-xs"
                        onClick={async () => {
                          const cmd = buildSafeCleanupCommand(
                            scopedReclaimItems.map((row) => ({ runName: row.runName, ck: row.ck })),
                            scopedReclaimBytes,
                          );
                          const copied = await copyTextSafe(cmd);
                          showToast(copied ? t.artifacts.cleanupCmdCopiedToast : t.copyFailedToast, copied ? 'success' : 'error');
                        }}
                      >
                        <IconTrash size={11} />
                        <span>{t.artifacts.copyCleanupCmd}</span>
                      </button>
                    )}
                  </div>

                  {scopedTotalBytes > 0 && (
                    <div className="rt-storage-bar" aria-hidden={true}>
                      {keepRatioPct > 0 && <div className="rt-storage-keep" style={{ width: `${keepRatioPct.toFixed(2)}%` }} />}
                      {reclaimRatioPct > 0 && (
                        <div className="rt-storage-reclaim" style={{ width: `${reclaimRatioPct.toFixed(2)}%` }} />
                      )}
                    </div>
                  )}

                  {ckptRows.length === 0 ? (
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', color: 'var(--rt-text-muted)', fontSize: 12 }}>
                      <span>{t.artifacts.noCheckpoints}</span>
                      {ckptScope === 'selected' && board.totalCheckpointBytes > 0 && (
                        <button className="rt-btn rt-btn-xs" onClick={() => setCkptScope('all')}>
                          {t.artifacts.scopeAll} ({board.runs.length})
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="rt-table-wrap">
                      <table className="rt-table">
                        <thead>
                          <tr>
                            <th>{t.artifacts.ckptColRun}</th>
                            <th>{t.artifacts.ckptColFile}</th>
                            <th className="rt-num">{t.artifacts.ckptColSize}</th>
                            <th>{t.artifacts.ckptColRole}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {ckptRows.map((row) => (
                            <tr key={row.ck.absPath}>
                              <td style={{ fontWeight: 600 }}>
                                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                                  <span className="rt-swatch" style={{ background: row.color }} />
                                  <span>{row.runName}</span>
                                </span>
                              </td>
                              <td className="rt-num" title={row.ck.absPath}>
                                {row.ck.relPath}
                              </td>
                              <td className="rt-num">{formatBytes(row.ck.sizeBytes)}</td>
                              <td>
                                <span className="rt-status-inline">
                                  <span className={`rt-status-dot ${row.ck.isKeepCandidate ? 'succeeded' : 'stopped'}`} />
                                  <span>{row.ck.isKeepCandidate ? t.artifacts.keepBadge : t.artifacts.redundantBadge}</span>
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {hasAnyLogs && (
                <div className="rt-card">
                  <div className="rt-toolbar">
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                      <span className="rt-card-title">
                        <IconTerminal size={14} />
                        <span>{t.artifacts.logPreviewTitle}</span>
                      </span>
                      {(() => {
                        const logRun = board.runs.find((r) => r.id === selectedLogRunId);
                        if (!logRun?.logFile) return null;
                        return (
                          <button
                            className="rt-icon-act"
                            title={`${t.table.openLog}: ${logRun.logFile.name}`}
                            onClick={() => openFileViewer(logRun.logFile!, getRunInspectableFiles(logRun))}
                          >
                            <IconTerminal size={12} />
                          </button>
                        );
                      })()}
                    </div>
                    <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                      {board.runs
                        .filter((r) => r.logFile)
                        .map((r) => (
                          <button
                            key={r.id}
                            className={`rt-legend-item ${selectedLogRunId === r.id ? 'active' : ''}`}
                            onClick={() => setSelectedLogRunId(r.id)}
                          >
                            <span className="rt-swatch" style={{ background: runColors[r.id] || '#38bdf8' }} />
                            <span>{r.name}</span>
                          </button>
                        ))}
                    </div>
                  </div>
                  <pre className="rt-log-pre">
                    {(seriesMap[selectedLogRunId]?.logTail || '')
                      .split('\n')
                      .map((line, idx) => {
                        const isErr = /(error|exception|traceback|nan|inf|cuda out of memory|failed)/i.test(line);
                        return (
                          <div key={idx} className={isErr ? 'rt-log-err' : undefined}>
                            {line}
                          </div>
                        );
                      })}
                  </pre>
                </div>
              )}

              {missingArtifactLabels.length > 0 && (
                <div className="rt-artifacts-footnote">
                  <span>{t.artifacts.emptyArtifactsFooter(missingArtifactLabels)}</span>
                </div>
              )}
            </>
          )}
        </div>
      )}
      </main>

      {/* Slim Floating AI Co-Pilot Pill Dock */}
      {!isInlineCompare && board && board.rootExists && selectedRuns.length > 0 && (
        <div className={`rt-dock ${dockFadeIn ? 'is-fade-in' : 'is-static'}`}>
          <span className="rt-dock-count rt-num">
            <span className="rt-dock-dot" />
            <span>{t.ai.dockSyncHint(selectedRuns.length, board.runs.length)}</span>
          </span>
          <span className="rt-vdiv" aria-hidden={true} />
          {canUpdateContext && (
            <button className="rt-btn rt-btn-xs rt-btn-good rt-pill-btn" onClick={handleAttachContext}>
              <IconPaperclip size={12} />
              <span>{t.ai.attachContext}</span>
            </button>
          )}
          {canMessage && (
            <>
              <button className="rt-btn rt-btn-xs rt-btn-primary rt-pill-btn" onClick={() => handleAskAi('diagnose')}>
                <IconSparkles size={12} />
                <span>{t.ai.askAiDiagnose}</span>
              </button>
              <button className="rt-btn rt-btn-xs rt-pill-btn" onClick={() => handleAskAi('suggest')}>
                <span>{t.ai.suggestNext}</span>
              </button>
            </>
          )}

          <div className="rt-menu-anchor" data-menu-container>
            <button
              className={`rt-btn rt-btn-xs rt-pill-btn ${openMenu === 'copy' ? 'is-open' : ''}`}
              onClick={() => setOpenMenu((m) => (m === 'copy' ? 'none' : 'copy'))}
            >
              <IconCopy size={12} />
              <span>{t.ai.copyMenuBtn}</span>
              <IconChevronDown size={10} className="rt-chevron" />
            </button>

            {openMenu === 'copy' && (
              <div className="rt-popover up narrow">
                <button className="rt-menu-item" onClick={handleCopyMarkdown}>
                  <span>{t.ai.copyMarkdown}</span>
                </button>
                <button className="rt-menu-item" onClick={handleCopyLatex}>
                  <span>{t.ai.copyLatex}</span>
                </button>
              </div>
            )}
          </div>

          <button
            className="rt-icon-act rt-dock-close"
            title={t.controls.clearSelection}
            onClick={() => {
              setPreset('custom');
              setSelectedIds(new Set());
            }}
          >
            <IconX size={13} />
          </button>
        </div>
      )}

      {/* Run Quick-Detail Smooth Slide-Over Floating Sheet */}
      {drawerPhase !== 'closed' && drawerRun && board && (
        <div
          className={`rt-drawer-backdrop ${drawerPhase === 'open' ? 'is-open' : drawerPhase === 'closing' ? 'is-closing' : ''}`}
          onClick={closeRunDrawer}
        >
          <aside className="rt-drawer" aria-label={t.detail.title} onClick={(e) => e.stopPropagation()}>
            <div className="rt-drawer-head">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, flex: 1 }}>
                <span className="rt-swatch" style={{ background: runColors[drawerRun.id] || '#38bdf8' }} />
                <span
                  style={{ fontWeight: 700, fontSize: 13.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                  title={drawerRun.name}
                >
                  {drawerRun.name}
                </span>
                <span className="rt-status-inline">
                  <span className={`rt-status-dot ${drawerRun.status}`} />
                  <span>{t.status[drawerRun.status] || drawerRun.status}</span>
                </span>
              </div>

              <div className="rt-drawer-head-actions">
                {drawerNavList.length > 1 && drawerNavIdx >= 0 && (
                  <div className="rt-drawer-pager">
                    <button className="rt-icon-act" title={t.detail.prevRun} onClick={() => stepDrawerRun(-1)}>
                      <IconChevronLeft size={12} />
                    </button>
                    <span className="rt-num" style={{ fontSize: 10.5, padding: '0 4px', color: 'var(--rt-text-muted)' }}>
                      {drawerNavIdx + 1}/{drawerNavList.length}
                    </span>
                    <button className="rt-icon-act" title={t.detail.nextRun} onClick={() => stepDrawerRun(1)}>
                      <IconChevronRight size={12} />
                    </button>
                  </div>
                )}

                <span className="rt-drawer-check-slot">
                  <span
                    className={`rt-checkbox ${selectedIds.has(drawerRun.id) ? 'checked' : ''}`}
                    title={t.detail.selectedToggle}
                    onClick={() => toggleRunSelection(drawerRun.id)}
                  >
                    <IconCheck size={10.5} />
                  </span>
                </span>

                <button
                  className={`rt-icon-act ${baselineId === drawerRun.id ? 'active' : ''}`}
                  title={baselineId === drawerRun.id ? t.controls.clearBaseline : t.controls.setBaseline}
                  onClick={() => {
                    const next = baselineId === drawerRun.id ? null : drawerRun.id;
                    setBaselineId(next);
                    persistPref({ baselineRunId: next });
                  }}
                >
                  <IconPin size={13} />
                </button>

                {drawerRun.configFiles[0] && (
                  <button
                    className="rt-icon-act"
                    title={`${t.table.openConfig}: ${drawerRun.configFiles[0].name}`}
                    onClick={() => openFileViewer(drawerRun.configFiles[0], getRunInspectableFiles(drawerRun))}
                  >
                    <IconFile size={13} />
                  </button>
                )}
                {drawerRun.logFile && (
                  <button
                    className="rt-icon-act"
                    title={`${t.table.openLog}: ${drawerRun.logFile.name}`}
                    onClick={() => openFileViewer(drawerRun.logFile!, getRunInspectableFiles(drawerRun))}
                  >
                    <IconTerminal size={13} />
                  </button>
                )}
                <button className="rt-icon-act" title={t.detail.close} onClick={closeRunDrawer}>
                  <IconX size={13} />
                </button>
              </div>
            </div>

            <div className="rt-drawer-body">
              <div key={drawerRun.id} className="rt-drawer-content-swap">
                {/* Metadata Summary */}
                <div className="rt-drawer-meta-grid">
                  <div>
                    <span className="rt-ckpt-stat-label">{t.table.steps}</span>
                    <div className="rt-num" style={{ fontWeight: 600 }}>
                      {drawerRun.totalSteps}
                      {drawerRun.maxEpoch !== null ? ` / ep ${drawerRun.maxEpoch}` : ''}
                    </div>
                  </div>
                  <div>
                    <span className="rt-ckpt-stat-label">{t.table.duration}</span>
                    <div className="rt-num" style={{ fontWeight: 600 }}>
                      {formatDuration(drawerRun.durationSec)}
                    </div>
                  </div>
                  <div>
                    <span className="rt-ckpt-stat-label">{t.artifacts.checkpointTitle}</span>
                    <div className="rt-num" style={{ fontWeight: 600 }}>
                      {formatBytes(drawerRun.totalCheckpointBytes)}
                    </div>
                  </div>
                </div>

                {drawerRun.anomalies.length > 0 && (
                  <div className="rt-error-banner" style={{ padding: '10px 12px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600, color: 'var(--rt-bad)', fontSize: 11.5 }}>
                      <IconAlert size={13} />
                      <span>{t.detail.anomalies}</span>
                    </div>
                    {drawerRun.anomalies.map((a, idx) => (
                      <div key={idx} className="rt-num" style={{ fontSize: 11, color: 'var(--rt-text)' }}>
                        {a.message}
                      </div>
                    ))}
                  </div>
                )}

                {drawerRun.notes && (
                  <div style={{ fontSize: 11.5, color: 'var(--rt-text-muted)' }}>
                    <strong>{t.detail.notes}: </strong>
                    {drawerRun.notes}
                  </div>
                )}

                {drawerRun.command && (
                  <div className="rt-drawer-cmd-wrap">
                    <div className="rt-drawer-cmd rt-num">{drawerRun.command}</div>
                    <button
                      className="rt-icon-act rt-drawer-cmd-copy"
                      title={t.detail.copyCmd}
                      onClick={async () => {
                        const copied = await copyTextSafe(drawerRun.command!);
                        showToast(copied ? t.detail.cmdCopiedToast : t.copyFailedToast, copied ? 'success' : 'error');
                      }}
                    >
                      <IconCopy size={12} />
                    </button>
                  </div>
                )}

                {(() => {
                  const drawerFiles = getRunInspectableFiles(drawerRun);
                  if (drawerFiles.length === 0) return null;
                  return (
                    <div>
                      <div className="rt-drawer-section-title">
                        <IconFile size={12} />
                        <span>{t.detail.files}</span>
                      </div>
                      <div className="rt-drawer-files">
                        {drawerFiles.map((f) => (
                          <button
                            key={f.absPath}
                            className="rt-file-chip"
                            title={f.relPath}
                            onClick={() => openFileViewer(f, drawerFiles)}
                          >
                            {f.kind === 'log' ? <IconTerminal size={11} /> : <IconFile size={11} />}
                            <span className="rt-num">{f.name}</span>
                            <span className="rt-file-chip-size rt-num">{formatBytes(f.sizeBytes)}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })()}

                {/* All Hyperparameters */}
                <div>
                  <div className="rt-drawer-section-title">
                    <IconSliders size={12} />
                    <span>{t.detail.hparams}</span>
                  </div>
                  {Object.keys(drawerRun.hparams).length === 0 ? (
                    <div style={{ fontSize: 11.5, color: 'var(--rt-text-muted)' }}>{t.detail.noHparams}</div>
                  ) : (
                    <div className="rt-hp-grid">
                      {Object.entries(drawerRun.hparams)
                        .sort(([a], [b]) => a.localeCompare(b))
                        .map(([k, v]) => {
                          const isDiff = board.diffHparamKeys.includes(k);
                          return (
                            <div key={k} className={`rt-hp-item ${isDiff ? 'diff' : ''}`}>
                              <span className="rt-hp-key rt-num">
                                {k}
                                {isDiff && <span className="rt-diff-chip">{t.detail.diffBadge}</span>}
                              </span>
                              <span className="rt-hp-val rt-num">{v === null ? 'null' : String(v)}</span>
                            </div>
                          );
                        })}
                    </div>
                  )}
                </div>

                {/* All Metrics */}
                <div>
                  <div className="rt-drawer-section-title">
                    <IconChart size={12} />
                    <span>{t.detail.metrics}</span>
                  </div>
                  <div className="rt-table-wrap">
                    <table className="rt-table">
                      <thead>
                        <tr>
                          <th>{t.detail.metricCol}</th>
                          <th className="rt-num">{t.detail.bestVal}</th>
                          <th className="rt-num">{t.detail.lastVal}</th>
                          <th className="rt-num">{t.detail.rangeVal}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {board.metricCatalog
                          .filter((mc) => drawerRun.metrics[mc.key])
                          .map((mc) => {
                            const ms = drawerRun.metrics[mc.key];
                            return (
                              <tr key={mc.key}>
                                <td className="rt-num" style={{ fontWeight: 500 }}>
                                  {mc.key} <span style={{ opacity: 0.5 }}>{mc.direction === 'min' ? '↓' : '↑'}</span>
                                </td>
                                <td className="rt-num" style={{ fontWeight: 700, color: 'var(--rt-good)' }}>
                                  {formatNum(ms.best)}
                                  <span style={{ fontSize: 10, fontWeight: 400, color: 'var(--rt-text-muted)', marginLeft: 4 }}>
                                    @{ms.bestEpoch !== null ? `ep${ms.bestEpoch}` : ms.bestStep}
                                  </span>
                                </td>
                                <td className="rt-num">{formatNum(ms.last)}</td>
                                <td className="rt-num" style={{ color: 'var(--rt-text-muted)' }}>
                                  {formatNum(ms.min)}–{formatNum(ms.max)}
                                </td>
                              </tr>
                            );
                          })}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* Liquid Glass In-App Config / Log / Summary File Inspector Modal */}
      {fileViewerPhase !== 'closed' && fileViewerActive && (
        <div
          className={`rt-file-backdrop ${fileViewerPhase === 'open' ? 'is-open' : fileViewerPhase === 'closing' ? 'is-closing' : ''}`}
          onClick={closeFileViewer}
        >
          <section
            className="rt-file-modal"
            role="dialog"
            aria-modal="true"
            aria-label={t.fileViewer.title}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="rt-file-head">
              <div className="rt-file-head-title">
                <span className="rt-file-icon-badge">
                  {fileViewerActive.kind === 'log' ? <IconTerminal size={13} /> : <IconFile size={13} />}
                </span>
                <div style={{ minWidth: 0 }}>
                  <div className="rt-file-name rt-num" title={fileViewerActive.absPath}>
                    {fileViewerActive.name}
                  </div>
                  <div className="rt-file-sub rt-num">
                    <span>{fileViewerData?.relPath || fileViewerActive.relPath}</span>
                    <span>·</span>
                    <span>{formatBytes(fileViewerData?.sizeBytes ?? fileViewerActive.sizeBytes)}</span>
                    {fileViewerData && (
                      <>
                        <span>·</span>
                        <span>{t.fileViewer.linesLabel(fileViewerData.lineCount)}</span>
                      </>
                    )}
                  </div>
                </div>
              </div>

              <div className="rt-file-actions">
                <button
                  className="rt-btn rt-btn-xs"
                  title={fileViewerActive.absPath}
                  onClick={async () => {
                    const copied = await copyTextSafe(fileViewerActive.absPath);
                    showToast(copied ? t.fileViewer.copiedPathToast : t.copyFailedToast, copied ? 'success' : 'error');
                  }}
                >
                  <IconFolder size={11} />
                  <span>{t.fileViewer.copyPath}</span>
                </button>
                <button
                  className="rt-btn rt-btn-xs"
                  disabled={!fileViewerData?.content}
                  onClick={async () => {
                    if (!fileViewerData?.content) return;
                    const copied = await copyTextSafe(fileViewerData.content);
                    showToast(copied ? t.fileViewer.copiedContentToast : t.copyFailedToast, copied ? 'success' : 'error');
                  }}
                >
                  <IconCopy size={11} />
                  <span>{t.fileViewer.copyContent}</span>
                </button>
                <button
                  className="rt-btn rt-btn-xs rt-btn-primary"
                  onClick={() => handleOpenExternalFile(fileViewerActive.absPath)}
                >
                  <IconExternalLink size={11} />
                  <span>{t.fileViewer.openInEditor}</span>
                </button>
                <button className="rt-icon-act" title={t.detail.close} onClick={closeFileViewer}>
                  <IconX size={13} />
                </button>
              </div>
            </div>

            <div className="rt-file-subbar">
              {fileViewerTabs.length > 1 && (
                <div className="rt-file-tabs">
                  {fileViewerTabs.map((tf) => {
                    const active = tf.absPath === fileViewerActive.absPath;
                    return (
                      <button
                        key={tf.absPath}
                        className={`rt-file-tab ${active ? 'active' : ''}`}
                        onClick={() => {
                          if (!active) openFileViewer(tf, fileViewerTabs);
                        }}
                      >
                        {tf.kind === 'log' ? <IconTerminal size={11} /> : <IconFile size={11} />}
                        <span className="rt-num">{tf.name}</span>
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="rt-file-search-row">
                <div className="rt-input-wrap" style={{ maxWidth: 250, minWidth: 145 }}>
                  <span className="rt-input-icon">
                    <IconSearch size={12} />
                  </span>
                  <input
                    className={`rt-input has-icon ${fileViewerQuery ? 'has-clear' : ''}`}
                    style={{ height: 25, fontSize: 11.5 }}
                    type="text"
                    value={fileViewerQuery}
                    placeholder={t.fileViewer.searchPlaceholder}
                    onInput={(e) => setFileViewerQuery((e.target as HTMLInputElement).value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && fileViewerMatchIndices.length > 0) {
                        e.preventDefault();
                        stepFileMatch(e.shiftKey ? -1 : 1);
                      }
                    }}
                  />
                  {fileViewerQuery && (
                    <button className="rt-input-clear" onClick={() => setFileViewerQuery('')} aria-label="Clear">
                      <IconX size={10} />
                    </button>
                  )}
                </div>
                {fileViewerQueryTrim && (
                  <div className="rt-file-match-nav">
                    <span
                      className="rt-num"
                      style={{
                        fontSize: 11,
                        color: fileViewerMatchIndices.length > 0 ? 'var(--rt-accent)' : 'var(--rt-text-subtle)',
                      }}
                    >
                      {fileViewerMatchIndices.length > 0
                        ? `${Math.min(fileViewerMatchPos + 1, fileViewerMatchIndices.length)}/${fileViewerMatchIndices.length}`
                        : t.fileViewer.matchCount(0)}
                    </span>
                    {fileViewerMatchIndices.length > 0 && (
                      <>
                        <button
                          className="rt-icon-act"
                          style={{ width: 20, height: 20 }}
                          title={t.fileViewer.prevMatch}
                          onClick={() => stepFileMatch(-1)}
                        >
                          <IconChevronLeft size={11} />
                        </button>
                        <button
                          className="rt-icon-act"
                          style={{ width: 20, height: 20 }}
                          title={t.fileViewer.nextMatch}
                          onClick={() => stepFileMatch(1)}
                        >
                          <IconChevronRight size={11} />
                        </button>
                        <button
                          className={`rt-file-tab ${fileViewerMatchesOnly ? 'active' : ''}`}
                          style={{ height: 22, padding: '0 7px', fontSize: 10.5 }}
                          onClick={() => setFileViewerMatchesOnly((v) => !v)}
                        >
                          {t.fileViewer.matchesOnly}
                        </button>
                      </>
                    )}
                  </div>
                )}
              </div>
            </div>

            {fileViewerData && fileViewerData.truncated !== 'none' && (
              <div className="rt-file-trunc-banner">
                <IconAlert size={12} />
                <span>
                  {fileViewerData.truncated === 'head'
                    ? t.fileViewer.truncatedHead(formatBytes(200 * 1024))
                    : t.fileViewer.truncatedTail(formatBytes(200 * 1024))}
                </span>
              </div>
            )}

            <div className="rt-file-body">
              {fileViewerLoading ? (
                <div className="rt-file-empty">
                  <IconRefresh size={14} className="rt-spin" />
                  <span>{t.fileViewer.loading}</span>
                </div>
              ) : fileViewerError ? (
                <div className="rt-file-empty" style={{ color: 'var(--rt-bad)' }}>
                  <IconAlert size={14} />
                  <span>{fileViewerError}</span>
                </div>
              ) : fileViewerData ? (
                (() => {
                  const filterMatches = Boolean(fileViewerQueryTrim && fileViewerMatchesOnly);
                  const visibleIndices = filterMatches
                    ? fileViewerMatchIndices
                    : fileViewerLines
                        .slice(0, fileViewerShowAll ? fileViewerLines.length : 2000)
                        .map((_, i) => i);
                  const remainingCount = !filterMatches && !fileViewerShowAll ? Math.max(0, fileViewerLines.length - 2000) : 0;
                  return (
                    <div ref={fileCodeRef} className="rt-code-view">
                      {visibleIndices.map((idx) => {
                        const line = fileViewerLines[idx];
                        const isActiveMatch = idx === activeMatchLineIdx;
                        const isMatch = Boolean(fileViewerQueryTrim && line.toLowerCase().includes(fileViewerQueryTrim.toLowerCase()));
                        const isErr =
                          fileViewerData.ext === '.log' &&
                          /(error|exception|traceback|nan|inf|cuda out of memory|failed)/i.test(line);
                        return (
                          <div
                            key={idx}
                            data-line-idx={idx}
                            className={`rt-code-line ${isActiveMatch ? 'is-active-match' : isMatch ? 'is-match' : ''} ${isErr ? 'is-err' : ''}`}
                          >
                            <span className="rt-code-ln rt-num">{idx + 1}</span>
                            <span className="rt-code-txt rt-num">
                              {renderHighlightedCodeLine(line, fileViewerData.ext, fileViewerQueryTrim)}
                            </span>
                          </div>
                        );
                      })}
                      {remainingCount > 0 && (
                        <div className="rt-file-more-bar">
                          <button className="rt-btn rt-btn-xs" onClick={() => setFileViewerShowAll(true)}>
                            {t.fileViewer.showAllLines(remainingCount)}
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })()
              ) : null}
            </div>
          </section>
        </div>
      )}

      {lightboxPhase !== 'closed' && lightboxSrc && (
        <div
          className={`rt-lightbox ${lightboxPhase === 'open' ? 'is-open' : lightboxPhase === 'closing' ? 'is-closing' : ''}`}
          onClick={closeLightbox}
        >
          <img src={lightboxSrc} alt="Sample preview" />
        </div>
      )}

      {toast && (
        <div className={`rt-toast rt-${toast.tone} ${toastVisible ? 'is-visible' : ''}`}>
          <span className="rt-toast-icon">
            {toast.tone === 'error' ? <IconAlert size={11} /> : <IconCheck size={11} />}
          </span>
          <span>{toast.msg}</span>
        </div>
      )}
    </div>
  );
}
