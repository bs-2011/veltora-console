"use client";

// Hand-rolled SVG charts following the dataviz method: 2px lines, hairline solid
// grid, 10%-opacity band washes, >=8px markers with a 2px surface ring, legends
// for >=2 series, crosshair + tooltip hover layer, text always in ink tokens.

import { useMemo, useRef, useState } from "react";

export interface XY { x: number; y: number }
export interface Series {
  name: string; color: string; pts: XY[];
  step?: boolean; dash?: string;
}
export interface Band { color: string; pts: { x: number; lo: number; hi: number }[]; name?: string }
export interface RefLine { v: number; label: string }
export interface Dot { x: number; y: number; color: string; label?: string }

const M = { l: 46, r: 14, t: 12, b: 26 };

function niceTicks(min: number, max: number, n = 4): number[] {
  if (!isFinite(min) || !isFinite(max) || min === max) return [min];
  const span = max - min;
  const step0 = span / n;
  const mag = Math.pow(10, Math.floor(Math.log10(step0)));
  const norm = step0 / mag;
  const step = (norm >= 5 ? 5 : norm >= 2 ? 2 : 1) * mag;
  const t0 = Math.ceil(min / step) * step;
  const out: number[] = [];
  for (let t = t0; t <= max + 1e-9; t += step) out.push(t);
  return out;
}

export function LineChart({
  series, bands = [], dots = [], height = 240, width = 640,
  yFmt = (v) => v.toFixed(0), xFmt = (v) => v.toFixed(0),
  refX = [], refY = [], yMin, yMax, tooltipHead, compact = false,
}: {
  series: Series[]; bands?: Band[]; dots?: Dot[];
  height?: number; width?: number;
  yFmt?: (v: number) => string; xFmt?: (v: number) => string;
  refX?: RefLine[]; refY?: RefLine[];
  yMin?: number; yMax?: number;
  tooltipHead?: (x: number) => string;
  compact?: boolean;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<{ px: number; x: number; rows: { name: string; color: string; y: number }[] } | null>(null);

  const dom = useMemo(() => {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const s of series) for (const p of s.pts) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
    for (const b of bands) for (const p of b.pts) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.lo); y1 = Math.max(y1, p.hi); }
    for (const r of refY) { y0 = Math.min(y0, r.v); y1 = Math.max(y1, r.v); }
    for (const r of refX) { x0 = Math.min(x0, r.v); x1 = Math.max(x1, r.v); }
    if (yMin !== undefined) y0 = yMin;
    if (yMax !== undefined) y1 = yMax;
    if (y0 === y1) { y0 -= 1; y1 += 1; }
    const pad = (y1 - y0) * 0.06;
    return { x0, x1, y0: yMin !== undefined ? y0 : y0 - pad, y1: yMax !== undefined ? y1 : y1 + pad };
  }, [series, bands, refX, refY, yMin, yMax]);

  const ml = compact ? 8 : M.l, mb = compact ? 8 : M.b, mt = compact ? 6 : M.t, mr = compact ? 8 : M.r;
  const iw = width - ml - mr, ih = height - mt - mb;
  const sx = (x: number) => ml + ((x - dom.x0) / (dom.x1 - dom.x0 || 1)) * iw;
  const sy = (y: number) => mt + ih - ((y - dom.y0) / (dom.y1 - dom.y0 || 1)) * ih;

  const path = (pts: XY[], step?: boolean) => {
    if (!pts.length) return "";
    let d = `M${sx(pts[0].x).toFixed(1)},${sy(pts[0].y).toFixed(1)}`;
    for (let i = 1; i < pts.length; i++) {
      const X = sx(pts[i].x).toFixed(1), Y = sy(pts[i].y).toFixed(1);
      d += step ? `H${X}V${Y}` : `L${X},${Y}`;
    }
    return d;
  };
  const bandPath = (b: Band) => {
    if (!b.pts.length) return "";
    let d = `M${sx(b.pts[0].x).toFixed(1)},${sy(b.pts[0].hi).toFixed(1)}`;
    for (const p of b.pts) d += `L${sx(p.x).toFixed(1)},${sy(p.hi).toFixed(1)}`;
    for (let i = b.pts.length - 1; i >= 0; i--) d += `L${sx(b.pts[i].x).toFixed(1)},${sy(b.pts[i].lo).toFixed(1)}`;
    return d + "Z";
  };

  const yTicks = compact ? [] : niceTicks(dom.y0, dom.y1, 4);
  const xTicks = compact ? [] : niceTicks(dom.x0, dom.x1, 5);

  const onMove = (e: React.MouseEvent) => {
    const rect = wrapRef.current?.getBoundingClientRect();
    if (!rect) return;
    const fx = ((e.clientX - rect.left) / rect.width) * width;
    if (fx < ml || fx > width - mr) { setHover(null); return; }
    const xVal = dom.x0 + ((fx - ml) / iw) * (dom.x1 - dom.x0);
    const rows = series.map((s) => {
      let best = s.pts[0], bd = Infinity;
      for (const p of s.pts) { const d = Math.abs(p.x - xVal); if (d < bd) { bd = d; best = p; } }
      return { name: s.name, color: s.color, y: best?.y ?? NaN };
    }).filter((r) => isFinite(r.y));
    setHover({ px: (fx / width) * 100, x: xVal, rows });
  };

  return (
    <div className="chart" ref={wrapRef} onMouseMove={onMove} onMouseLeave={() => setHover(null)}>
      {series.length > 1 && !compact && (
        <div className="legend">
          {series.map((s) => (
            <span className="key" key={s.name}><span className="sw" style={{ background: s.color }} />{s.name}</span>
          ))}
          {bands.filter((b) => b.name).map((b) => (
            <span className="key" key={b.name}><span className="sw" style={{ background: b.color, opacity: 0.35, height: 8 }} />{b.name}</span>
          ))}
        </div>
      )}
      <svg viewBox={`0 0 ${width} ${height}`} role="img">
        {yTicks.map((t) => (
          <g key={`y${t}`}>
            <line x1={ml} x2={width - mr} y1={sy(t)} y2={sy(t)} stroke="var(--line-soft)" strokeWidth={1} />
            <text x={ml - 6} y={sy(t) + 3} textAnchor="end" fill="var(--faint)" fontSize={9} fontFamily="var(--font-mono)">{yFmt(t)}</text>
          </g>
        ))}
        {xTicks.map((t) => (
          <text key={`x${t}`} x={sx(t)} y={height - 8} textAnchor="middle" fill="var(--faint)" fontSize={9} fontFamily="var(--font-mono)">{xFmt(t)}</text>
        ))}
        {!compact && <line x1={ml} x2={width - mr} y1={mt + ih} y2={mt + ih} stroke="var(--line)" strokeWidth={1} />}

        {bands.map((b, i) => <path key={i} d={bandPath(b)} fill={b.color} opacity={0.12} />)}

        {refY.map((r) => (
          <g key={`ry${r.label}`}>
            <line x1={ml} x2={width - mr} y1={sy(r.v)} y2={sy(r.v)} stroke="var(--faint)" strokeWidth={1} />
            <text x={width - mr} y={sy(r.v) - 4} textAnchor="end" fill="var(--dim)" fontSize={8.5} fontFamily="var(--font-mono)">{r.label}</text>
          </g>
        ))}
        {refX.map((r) => (
          <g key={`rx${r.label}`}>
            <line x1={sx(r.v)} x2={sx(r.v)} y1={mt} y2={mt + ih} stroke="var(--faint)" strokeWidth={1} />
            <text x={sx(r.v) + 4} y={mt + 10} fill="var(--dim)" fontSize={8.5} fontFamily="var(--font-mono)">{r.label}</text>
          </g>
        ))}

        {series.map((s) => (
          <path key={s.name} d={path(s.pts, s.step)} fill="none" stroke={s.color} strokeWidth={2}
            strokeLinejoin="round" strokeLinecap="round" strokeDasharray={s.dash} />
        ))}

        {dots.map((d, i) => (
          <circle key={i} cx={sx(d.x)} cy={sy(d.y)} r={4} fill={d.color} stroke="var(--surface)" strokeWidth={2} />
        ))}

        {hover && (
          <line x1={sx(hover.x)} x2={sx(hover.x)} y1={mt} y2={mt + ih} stroke="var(--dim)" strokeWidth={1} />
        )}
      </svg>
      {hover && (
        <div className="tooltip" style={{ left: `${Math.max(12, Math.min(88, hover.px))}%`, top: 6 }}>
          <div className="t-head">{tooltipHead ? tooltipHead(hover.x) : xFmt(hover.x)}</div>
          {hover.rows.map((r) => (
            <div className="t-row" key={r.name}>
              <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <span className="t-sw" style={{ background: r.color }} />{r.name}
              </span>
              <b>{yFmt(r.y)}</b>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** Horizontal bars in HTML — label · track · value; hover via row highlight. */
export function HBars({ rows, fmt, maxV }: {
  rows: { label: string; value: number; sev?: "critical" | "serious" | "warning" | "good"; note?: string }[];
  fmt: (v: number) => string; maxV?: number;
}) {
  const max = maxV ?? Math.max(...rows.map((r) => r.value), 1e-9);
  const color = (s?: string) =>
    s === "critical" ? "var(--critical)" : s === "serious" ? "var(--serious)" : s === "warning" ? "var(--warning)" : "var(--s1)";
  return (
    <div style={{ display: "grid", gap: 7 }}>
      {rows.map((r) => (
        <div key={r.label} style={{ display: "grid", gridTemplateColumns: "150px 1fr 56px", gap: 10, alignItems: "center" }} title={r.note}>
          <span style={{ fontFamily: "var(--font-mono)", fontSize: ".62rem", color: "var(--dim)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.label}</span>
          <span style={{ height: 14, background: "var(--raised)", position: "relative" }}>
            <span style={{
              position: "absolute", insetBlock: 0, left: 0,
              width: `${Math.max(1.5, (r.value / max) * 100)}%`,
              background: color(r.sev), borderRadius: "0 3px 3px 0",
            }} />
          </span>
          <span style={{ fontFamily: "var(--font-mono)", fontSize: ".64rem", color: "var(--ink)", textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{fmt(r.value)}</span>
        </div>
      ))}
    </div>
  );
}
