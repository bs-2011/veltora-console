"use client";

// Dot-matrix India with site risk nodes. Severity is never color-alone:
// every node carries its site id + index, and the legend names each state.

import type { SiteRisk } from "../lib/state";

const ROWS = [
  "......####............",
  ".....#####............",
  "....#######...........",
  "....########..........",
  "..###########.........",
  ".#############....##..",
  ".##############.#####.",
  "###############.######",
  "######################",
  ".####################.",
  ".#################....",
  "..###############.....",
  "..##############......",
  "...#############......",
  "....############......",
  "....###########.......",
  ".....##########.......",
  ".....#########........",
  "......########........",
  "......#######.........",
  ".......#####..........",
  ".......####...........",
  "........###...........",
  "........##............",
  ".........#............",
];

// grid coordinates per city, matching the landing-page map
const CITY_POS: Record<string, { c: number; r: number }> = {
  NCR: { c: 7, r: 5 }, MUM: { c: 3, r: 11 }, VSK: { c: 12, r: 12 },
  HYD: { c: 8, r: 14 }, CHN: { c: 10, r: 17 },
};

const SEV: Record<string, string> = {
  critical: "var(--critical)", serious: "var(--serious)", warning: "var(--warning)", good: "var(--good)",
};

const S = 16;

export function IndiaMap({ sites, extra }: { sites: SiteRisk[]; extra?: { cityId: string; label: string }[] }) {
  const dots: React.ReactNode[] = [];
  ROWS.forEach((row, r) => {
    [...row].forEach((ch, c) => {
      if (ch === "#") dots.push(<circle key={`${r}-${c}`} cx={c * S + 12} cy={r * S + 12} r={2} fill="#4a4138" />);
    });
  });

  // group sites per city so co-located sites fan out around the node
  const byCity = new Map<string, SiteRisk[]>();
  for (const s of sites) {
    byCity.set(s.cityId, [...(byCity.get(s.cityId) ?? []), s]);
  }

  const nodes: React.ReactNode[] = [];
  for (const [cityId, list] of byCity) {
    const pos = CITY_POS[cityId];
    if (!pos) continue;
    const x = pos.c * S + 12, y = pos.r * S + 12;
    list.forEach((site, i) => {
      const yy = y + i * 26;
      nodes.push(
        <g key={site.siteId}>
          <circle cx={x} cy={yy} r={5} fill={SEV[site.severity]} stroke="var(--surface)" strokeWidth={2} />
          <text x={x + 10} y={yy + 3} fill="var(--ink)" fontSize={8.5} fontFamily="var(--font-mono)" letterSpacing={0.5}>
            {site.siteId} · {site.index}
          </text>
        </g>
      );
    });
  }
  for (const e of extra ?? []) {
    const pos = CITY_POS[e.cityId];
    if (!pos) continue;
    const x = pos.c * S + 12, y = pos.r * S + 12;
    nodes.push(
      <g key={e.label}>
        <rect x={x - 4} y={y - 4} width={8} height={8} fill="none" stroke="var(--amber)" strokeWidth={1.5} transform={`rotate(45 ${x} ${y})`} />
        <text x={x + 10} y={y + 3} fill="var(--dim)" fontSize={8.5} fontFamily="var(--font-mono)" letterSpacing={0.5}>{e.label}</text>
      </g>
    );
  }

  return (
    <div>
      <svg viewBox="0 0 368 408" role="img" aria-label="Map of India with site risk indices" style={{ maxWidth: 380, display: "block", margin: "0 auto" }}>
        {dots}
        {nodes}
      </svg>
      <div className="legend" style={{ justifyContent: "center", paddingTop: 10 }}>
        {(["good", "warning", "serious", "critical"] as const).map((s) => (
          <span className="key" key={s}><span className="sw dot" style={{ background: SEV[s] }} />{s}</span>
        ))}
        <span className="key"><span className="sw dot" style={{ background: "none", border: "1.5px solid var(--amber)", transform: "rotate(45deg)", borderRadius: 0 }} />build project</span>
      </div>
    </div>
  );
}
