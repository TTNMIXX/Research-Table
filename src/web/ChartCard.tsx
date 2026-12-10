import { useEffect, useRef, useState } from 'preact/hooks';
import uPlot from 'uplot';
import 'uplot/dist/uPlot.min.css';
import type { ExperimentRun, MetricDirection, RunSeriesData, XAxisMode } from '@shared/types';
import { IconCrown, IconRotateCcw } from './Icons';

export interface ChartCardProps {
  cardIndex?: number;
  metricKey: string;
  direction: MetricDirection;
  runs: ExperimentRun[];
  seriesMap: Record<string, RunSeriesData>;
  runColors: Record<string, string>;
  baselineRun?: ExperimentRun;
  smoothing: number;
  logScale: boolean;
  xAxis: XAxisMode;
  theme: 'light' | 'dark';
  noPointsText: string;
  noMetricText?: string;
  logEmptyText?: string;
  resetZoomText?: string;
  legendHint?: string;
  onInspectRun?: (runId: string) => void;
}

function applyEma(values: Array<number | null>, weight: number): Array<number | null> {
  if (weight <= 0.01) return values;
  const out: Array<number | null> = new Array(values.length).fill(null);
  let lastValid: number | null = null;
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (v === null || !Number.isFinite(v)) {
      out[i] = null;
      continue;
    }
    lastValid = lastValid === null ? v : weight * lastValid + (1 - weight) * v;
    out[i] = lastValid;
  }
  return out;
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return hex;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fmtNum(val: number): string {
  if (!Number.isFinite(val)) return 'NaN';
  const abs = Math.abs(val);
  if (abs === 0) return '0';
  if (abs < 0.001 || abs >= 100000) return val.toExponential(2);
  return Number(val.toPrecision(4)).toString();
}

function formatXAxisTick(val: number, xAxis: XAxisMode, maxX: number): string {
  if (!Number.isFinite(val)) return '';
  if (xAxis === 'time') {
    if (maxX < 180) return `${Math.round(val)}s`;
    if (maxX < 7200) return `${Number((val / 60).toFixed(1))}m`;
    return `${Number((val / 3600).toFixed(2))}h`;
  }
  if (xAxis === 'step' && Math.abs(val) >= 1000) {
    return `${Number((val / 1000).toFixed(1))}k`;
  }
  return Number.isInteger(val) ? String(val) : Number(val.toPrecision(3)).toString();
}

function formatXTooltipHeader(val: number, xAxis: XAxisMode, maxX: number): string {
  if (xAxis === 'time') {
    if (maxX < 180) return `${Math.round(val)}s`;
    if (maxX < 7200) return `${Number((val / 60).toFixed(1))} min`;
    return `${Number((val / 3600).toFixed(2))} h`;
  }
  if (xAxis === 'epoch') {
    return `Ep ${Number.isInteger(val) ? val : Number(val.toPrecision(3))}`;
  }
  return `Step ${Math.round(val).toLocaleString('en-US')}`;
}

export function ChartCard({
  cardIndex,
  metricKey,
  direction,
  runs,
  seriesMap,
  runColors,
  baselineRun,
  smoothing,
  logScale,
  xAxis,
  theme,
  noPointsText,
  noMetricText,
  logEmptyText,
  resetZoomText,
  legendHint,
  onInspectRun,
}: ChartCardProps) {
  const cardStyle = { '--card-idx': Math.min(cardIndex ?? 0, 5) } as Record<string, number>;
  const stageRef = useRef<HTMLDivElement>(null);
  const chartMountRef = useRef<HTMLDivElement>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);
  const plotRef = useRef<uPlot | null>(null);
  const smoothingRef = useRef(smoothing);
  smoothingRef.current = smoothing;
  const rawCacheRef = useRef<{
    sortedX: number[];
    rawSeriesList: Array<Array<number | null>>;
    showRawShadow: boolean;
    minX: number;
    maxX: number;
    metricKey: string;
    xAxis: XAxisMode;
  } | null>(null);
  const [isolatedRunId, setIsolatedRunId] = useState<string | null>(null);
  const [emptyReason, setEmptyReason] = useState<'none' | 'axis' | 'log'>('none');
  const [isZoomed, setIsZoomed] = useState(false);

  const runsWithMetric = runs.filter((r) => Boolean(r.metrics[metricKey]));
  const hasTimeSeries = runsWithMetric.some((r) => (r.metrics[metricKey]?.count || 0) >= 2);
  const activeRuns = runsWithMetric.filter((r) => seriesMap[r.id]?.points?.length);
  const rawShadowOn = smoothing > 0.05;

  // Reset stale legend isolation when the selected runs subset changes
  useEffect(() => {
    if (isolatedRunId && !runs.some((r) => r.id === isolatedRunId)) {
      setIsolatedRunId(null);
    }
  }, [isolatedRunId, runs]);

  useEffect(() => {
    const prevCache = rawCacheRef.current;
    let prevZoomRange: { min: number; max: number } | null = null;
    if (
      prevCache &&
      prevCache.metricKey === metricKey &&
      prevCache.xAxis === xAxis &&
      plotRef.current &&
      prevCache.maxX > prevCache.minX
    ) {
      const sMin = plotRef.current.scales.x.min;
      const sMax = plotRef.current.scales.x.max;
      const span = prevCache.maxX - prevCache.minX;
      if (
        typeof sMin === 'number' &&
        typeof sMax === 'number' &&
        (Math.abs(sMin - prevCache.minX) > span * 0.002 || Math.abs(sMax - prevCache.maxX) > span * 0.002)
      ) {
        prevZoomRange = { min: sMin, max: sMax };
      }
    }

    if (!hasTimeSeries) {
      if (plotRef.current) {
        plotRef.current.destroy();
        plotRef.current = null;
      }
      rawCacheRef.current = null;
      setEmptyReason('none');
      setIsZoomed(false);
      return;
    }

    const mount = chartMountRef.current;
    const tip = tooltipRef.current;
    const stage = stageRef.current;
    if (!mount) return;

    const multiPointRuns = activeRuns.filter((r) => (r.metrics[metricKey]?.count || 0) >= 2);
    const xSet = new Set<number>();
    const runMaps = new Map<string, Map<number, number>>();
    let sawNonPositiveForLog = false;

    for (const run of multiPointRuns) {
      const pts = seriesMap[run.id]?.points || [];
      const valMap = new Map<number, number>();
      for (const p of pts) {
        const rawY = p.values[metricKey];
        if (rawY === null || rawY === undefined || !Number.isFinite(rawY)) continue;

        let xVal: number | null = null;
        if (xAxis === 'epoch') {
          if (p.epoch === null || !Number.isFinite(p.epoch)) continue;
          xVal = p.epoch;
        } else if (xAxis === 'time') {
          if (p.wallTimeSec === null || !Number.isFinite(p.wallTimeSec)) continue;
          xVal = p.wallTimeSec;
        } else {
          xVal = p.step;
        }

        if (logScale && rawY <= 0) {
          sawNonPositiveForLog = true;
          continue;
        }

        xSet.add(xVal);
        valMap.set(xVal, rawY);
      }
      if (valMap.size > 0) {
        runMaps.set(run.id, valMap);
      }
    }

    const sortedX = Array.from(xSet).sort((a, b) => a - b);
    if (sortedX.length < 2) {
      if (plotRef.current) {
        plotRef.current.destroy();
        plotRef.current = null;
      }
      rawCacheRef.current = null;
      mount.innerHTML = '';
      if (tip) tip.style.opacity = '0';
      setEmptyReason(sawNonPositiveForLog ? 'log' : 'axis');
      setIsZoomed(false);
      return;
    }
    setEmptyReason('none');

    const minX = sortedX[0];
    const maxX = sortedX[sortedX.length - 1];
    const data: uPlot.AlignedData = [sortedX];
    const seriesOpts: uPlot.Series[] = [{ label: xAxis }];
    const seriesRunMeta: Array<{ run: ExperimentRun; color: string; dataIdx: number }> = [];
    const rawSeriesList: Array<Array<number | null>> = [];

    const plottedRuns = multiPointRuns.filter((r) => runMaps.has(r.id));
    const showRawShadow = rawShadowOn && plottedRuns.length <= 6;
    const currentSmooth = smoothingRef.current;

    for (const run of plottedRuns) {
      const color = runColors[run.id] || '#38bdf8';
      const isDimmed = isolatedRunId !== null && isolatedRunId !== run.id;
      const valMap = runMaps.get(run.id)!;
      const rawSeries: Array<number | null> = sortedX.map((x) => {
        const v = valMap.get(x);
        return v !== undefined ? v : null;
      });
      rawSeriesList.push(rawSeries);

      if (showRawShadow) {
        data.push(rawSeries);
        seriesOpts.push({
          label: `${run.name} (raw)`,
          stroke: hexToRgba(color, isDimmed ? 0.04 : 0.18),
          width: 1,
          spanGaps: true,
          points: { show: false },
        });
      }

      const smoothed = applyEma(rawSeries, currentSmooth);
      const dataIdx = data.length;
      data.push(smoothed);
      seriesOpts.push({
        label: run.name,
        stroke: isDimmed ? hexToRgba(color, 0.18) : color,
        width: isolatedRunId === run.id ? 2.6 : 2.0,
        spanGaps: true,
        points: { show: sortedX.length <= 20, size: 4 },
      });
      seriesRunMeta.push({ run, color, dataIdx });
    }

    rawCacheRef.current = {
      sortedX,
      rawSeriesList,
      showRawShadow,
      minX,
      maxX,
      metricKey,
      xAxis,
    };

    const axisStroke = theme === 'light' ? '#64748b' : '#7b8597';
    const gridStroke = theme === 'light' ? 'rgba(15, 23, 42, 0.055)' : 'rgba(255, 255, 255, 0.05)';
    const width = Math.max(260, mount.clientWidth || 350);

    const opts: uPlot.Options = {
      width,
      height: 232,
      scales: {
        x: { time: false },
        y: logScale ? { distr: 3 } : { auto: true },
      },
      cursor: {
        drag: { x: true, y: false, setScale: true },
        points: {
          size: 7,
          width: 2,
          fill: theme === 'light' ? '#ffffff' : '#0b0d11',
        },
      },
      legend: {
        show: false,
      },
      axes: [
        {
          stroke: axisStroke,
          grid: { show: false },
          ticks: { show: false },
          font: '10.5px ui-monospace, monospace',
          size: 24,
          values: (_u, vals) => vals.map((v) => formatXAxisTick(v, xAxis, maxX)),
        },
        {
          stroke: axisStroke,
          grid: { stroke: gridStroke, width: 1 },
          ticks: { show: false },
          font: '10.5px ui-monospace, monospace',
          size: 56,
          values: (_u, vals) =>
            vals.map((v) => (v === null || v === undefined ? '' : fmtNum(v))),
        },
      ],
      series: seriesOpts,
      hooks: {
        setCursor: [
          (u) => {
            if (!tip || !stage) return;
            const idx = u.cursor.idx;
            const left = u.cursor.left;
            const top = u.cursor.top;

            if (idx === null || idx === undefined || left === undefined || left < 0 || top === undefined || top < 0) {
              tip.style.opacity = '0';
              return;
            }

            const xVal = u.data[0][idx];
            const items: Array<{ name: string; color: string; val: number }> = [];
            for (const meta of seriesRunMeta) {
              const val = u.data[meta.dataIdx]?.[idx];
              if (typeof val === 'number' && Number.isFinite(val)) {
                items.push({ name: meta.run.name, color: meta.color, val });
              }
            }

            if (items.length === 0) {
              tip.style.opacity = '0';
              return;
            }

            items.sort((a, b) => (direction === 'min' ? a.val - b.val : b.val - a.val));

            tip.innerHTML =
              `<div class="rt-tt-head">${escapeHtml(formatXTooltipHeader(xVal, xAxis, maxX))}</div>` +
              items
                .map(
                  (it) =>
                    `<div class="rt-tt-row">` +
                    `<span class="rt-tt-name"><span class="rt-swatch" style="background:${it.color}"></span>${escapeHtml(it.name)}</span>` +
                    `<span class="rt-tt-val">${escapeHtml(fmtNum(it.val))}</span>` +
                    `</div>`,
                )
                .join('');

            const plotLeft = u.bbox.left / devicePixelRatio;
            const plotTop = u.bbox.top / devicePixelRatio;
            const stageW = stage.clientWidth;
            const stageH = stage.clientHeight;
            const tipW = tip.offsetWidth || 170;
            const tipH = tip.offsetHeight || 80;

            const cursorX = plotLeft + left;
            const cursorY = plotTop + top;
            const xPos = cursorX + 14 + tipW > stageW ? Math.max(4, cursorX - tipW - 12) : cursorX + 14;
            const yPos = Math.max(4, Math.min(stageH - tipH - 4, cursorY - 12));

            tip.style.transform = `translate3d(${Math.round(xPos)}px, ${Math.round(yPos)}px, 0)`;
            tip.style.opacity = '1';
          },
        ],
        setScale: [
          (u, key) => {
            if (key !== 'x') return;
            const sMin = u.scales.x.min;
            const sMax = u.scales.x.max;
            if (typeof sMin === 'number' && typeof sMax === 'number' && maxX > minX) {
              const span = maxX - minX;
              const zoomed = Math.abs(sMin - minX) > span * 0.002 || Math.abs(sMax - maxX) > span * 0.002;
              setIsZoomed(zoomed);
            } else {
              setIsZoomed(false);
            }
          },
        ],
      },
    };

    if (plotRef.current) {
      plotRef.current.destroy();
    }
    mount.innerHTML = '';
    const u = new uPlot(opts, data, mount);
    plotRef.current = u;

    if (prevZoomRange) {
      const clampedMin = Math.max(minX, prevZoomRange.min);
      const clampedMax = Math.min(maxX, prevZoomRange.max);
      if (clampedMax > clampedMin && (clampedMin > minX || clampedMax < maxX)) {
        u.setScale('x', { min: clampedMin, max: clampedMax });
      } else {
        setIsZoomed(false);
      }
    } else {
      setIsZoomed(false);
    }

    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const nextW = Math.floor(entry.contentRect.width);
        if (nextW > 140 && plotRef.current) {
          plotRef.current.setSize({ width: nextW, height: 232 });
        }
      }
    });
    ro.observe(mount);

    return () => {
      ro.disconnect();
      if (tip) tip.style.opacity = '0';
      if (plotRef.current) {
        plotRef.current.destroy();
        plotRef.current = null;
      }
      rawCacheRef.current = null;
    };
  }, [hasTimeSeries, metricKey, direction, runs, seriesMap, runColors, rawShadowOn, logScale, xAxis, theme, isolatedRunId]);

  // 60fps partial update when dragging EMA smoothing slider (avoids plot destroy/rebuild)
  useEffect(() => {
    const cache = rawCacheRef.current;
    const u = plotRef.current;
    if (!cache || !u) return;
    const nextData: uPlot.AlignedData = [cache.sortedX];
    for (const rawSeries of cache.rawSeriesList) {
      if (cache.showRawShadow) {
        nextData.push(rawSeries);
      }
      nextData.push(applyEma(rawSeries, smoothing));
    }
    if (nextData.length === u.series.length) {
      u.setData(nextData, false);
    }
  }, [smoothing]);

  let bestRunName = '';
  let bestVal: number | null = null;
  for (const r of runsWithMetric) {
    const ms = r.metrics[metricKey];
    if (!ms) continue;
    if (bestVal === null || (direction === 'min' ? ms.best < bestVal : ms.best > bestVal)) {
      bestVal = ms.best;
      bestRunName = r.name;
    }
  }

  // Mode A: Single-point summary metric -> Ranked horizontal comparison bar chart
  if (!hasTimeSeries) {
    const ranked = [...runsWithMetric].sort((a, b) => {
      const va = a.metrics[metricKey].best;
      const vb = b.metrics[metricKey].best;
      return direction === 'min' ? va - vb : vb - va;
    });
    const vals = ranked.map((r) => r.metrics[metricKey].best);
    const minVal = vals.length > 0 ? Math.min(...vals) : 0;
    const maxVal = vals.length > 0 ? Math.max(...vals) : 1;
    const span = maxVal - minVal;

    return (
      <div className="rt-chart-card" style={cardStyle}>
        <div className="rt-chart-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
            <span className="rt-chart-title rt-num" title={metricKey}>
              {metricKey}
            </span>
            <span className="rt-dir-badge">
              {direction === 'min' ? '↓ min' : '↑ max'}
            </span>
          </div>
          {bestVal !== null && (
            <span className="rt-best-tag rt-num" title={bestRunName}>
              <IconCrown size={11} />
              <span>{fmtNum(bestVal)}</span>
            </span>
          )}
        </div>

        {ranked.length === 0 ? (
          <div className="rt-bar-empty">{noMetricText || noPointsText}</div>
        ) : (
        <div className="rt-bar-list">
          {ranked.map((r, idx) => {
            const val = r.metrics[metricKey].best;
            const c = runColors[r.id] || '#38bdf8';
            // Higher score = fuller bar; for min-direction metrics, lowest value gets fullest bar
            let pct = 74;
            if (span > 1e-12) {
              const norm = direction === 'min' ? (maxVal - val) / span : (val - minVal) / span;
              pct = 24 + norm * 76;
            }
            let deltaNode = null;
            const baseMs = baselineRun?.metrics[metricKey];
            if (baselineRun && r.id !== baselineRun.id && baseMs && Math.abs(baseMs.best) > 1e-9) {
              const pctDiff = ((val - baseMs.best) / Math.abs(baseMs.best)) * 100;
              if (Math.abs(pctDiff) >= 0.05) {
                const improved = direction === 'min' ? pctDiff < 0 : pctDiff > 0;
                const sign = pctDiff > 0 ? '+' : '';
                deltaNode = (
                  <span className={improved ? 'rt-delta-good' : 'rt-delta-bad'}>
                    {sign}
                    {pctDiff.toFixed(1)}%
                  </span>
                );
              }
            }

            return (
              <div
                key={r.id}
                className={`rt-bar-row ${onInspectRun ? 'clickable' : ''}`}
                onClick={onInspectRun ? () => onInspectRun(r.id) : undefined}
                title={r.name}
              >
                <div className="rt-bar-label" title={r.name}>
                  <span className={`rt-bar-rank rt-num ${idx === 0 ? 'top' : ''}`}>
                    {idx === 0 ? <IconCrown size={10} /> : `#${idx + 1}`}
                  </span>
                  <span className="rt-swatch" style={{ background: c }} />
                  <span style={{ fontWeight: idx === 0 ? 600 : 400 }}>{r.name}</span>
                </div>
                <div className="rt-bar-track">
                  <div
                    className="rt-bar-fill"
                    style={{
                      width: `${pct.toFixed(1)}%`,
                      background: `linear-gradient(90deg, ${hexToRgba(c, 0.38)}, ${hexToRgba(c, 0.88)})`,
                    }}
                  />
                </div>
                <span className="rt-bar-val rt-num" style={{ fontWeight: idx === 0 ? 700 : 500 }}>
                  {fmtNum(val)}
                  {deltaNode}
                </span>
              </div>
            );
          })}
        </div>
        )}
      </div>
    );
  }

  // Mode B: Multi-point time-series curve
  const legendRuns = activeRuns.filter((r) => (r.metrics[metricKey]?.count || 0) >= 2);

  return (
    <div className="rt-chart-card" style={cardStyle}>
      <div className="rt-chart-head">
        <div style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
          <span className="rt-chart-title rt-num" title={metricKey}>
            {metricKey}
          </span>
          <span className="rt-dir-badge">
            {direction === 'min' ? '↓ min' : '↑ max'}
          </span>
        </div>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
          {isZoomed && (
            <button
              className="rt-reset-zoom-btn"
              title={resetZoomText || 'Reset Zoom'}
              onClick={() => {
                const cache = rawCacheRef.current;
                if (plotRef.current && cache) {
                  plotRef.current.setScale('x', { min: cache.minX, max: cache.maxX });
                  setIsZoomed(false);
                }
              }}
            >
              <IconRotateCcw size={11} />
              <span>{resetZoomText || 'Reset Zoom'}</span>
            </button>
          )}
          {bestVal !== null && (
            <span className="rt-best-tag rt-num" title={bestRunName}>
              <IconCrown size={11} />
              <span>{fmtNum(bestVal)}</span>
            </span>
          )}
        </div>
      </div>

      {/* Borderless spacious horizontal legend */}
      <div className="rt-chart-legend">
        {legendRuns.map((r) => {
          const c = runColors[r.id] || '#38bdf8';
          const isIsolated = isolatedRunId === r.id;
          const isMuted = isolatedRunId !== null && !isIsolated;
          return (
            <button
              key={r.id}
              className={`rt-legend-item ${isIsolated ? 'active' : ''} ${isMuted ? 'muted' : ''}`}
              title={legendHint}
              onClick={() => setIsolatedRunId((prev) => (prev === r.id ? null : r.id))}
            >
              <span className="rt-swatch" style={{ background: c }} />
              <span>{r.name}</span>
            </button>
          );
        })}
      </div>

      <div
        ref={stageRef}
        className="rt-plot-stage"
        onMouseLeave={() => {
          if (tooltipRef.current) tooltipRef.current.style.opacity = '0';
        }}
      >
        <div ref={chartMountRef} style={{ width: '100%', height: '100%' }} />
        {emptyReason !== 'none' && (
          <div className="rt-plot-empty">
            {emptyReason === 'log' ? logEmptyText || noPointsText : noPointsText}
          </div>
        )}
        <div ref={tooltipRef} className="rt-tooltip" />
      </div>
    </div>
  );
}
