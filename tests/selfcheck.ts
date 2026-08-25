// Runnable proof the analytics are right: parameter recovery, hand-checked
// estimators, ordering invariants, determinism. `npm run check`.

import assert from "node:assert";
import { weibullFit, kaplanMeier, condFailProb, medianResidualLife, weibullSurvival, type Obs } from "../lib/models/survival";
import { holtWinters, ewmaBands } from "../lib/models/anomaly";
import { monteCarlo, PO_ITEMS } from "../lib/models/supply";
import { headroomOutlook, STATE_GRIDS } from "../lib/models/grid";
import { buildSnapshot } from "../lib/state";
import { mulberry32 } from "../lib/sim/rng";

let passed = 0;
function ok(name: string, fn: () => void) {
  fn();
  passed++;
  console.log(`  ✓ ${name}`);
}

// 1. Weibull MLE recovers known parameters under 30% right-censoring
ok("weibull fit recovers k=2.5, lambda=2000 within 12%", () => {
  const rng = mulberry32(42);
  const K = 2.5, L = 2000;
  const data: Obs[] = [];
  for (let i = 0; i < 800; i++) {
    const t = L * Math.pow(-Math.log(1 - Math.max(1e-12, rng())), 1 / K);
    const cens = 400 + 3600 * rng();
    data.push(t <= cens ? { time: t, event: 1 } : { time: cens, event: 0 });
  }
  const fit = weibullFit(data);
  assert(Math.abs(fit.k - K) / K < 0.12, `k=${fit.k}`);
  assert(Math.abs(fit.lambda - L) / L < 0.12, `lambda=${fit.lambda}`);
});

// 2. Kaplan-Meier matches the hand-computed censored example
ok("kaplan-meier hand case", () => {
  const km = kaplanMeier([
    { time: 1, event: 1 }, { time: 2, event: 0 }, { time: 3, event: 1 },
  ]);
  const s1 = km.find((p) => p.t === 1)!.s;
  const s3 = km.find((p) => p.t === 3)!.s;
  assert(Math.abs(s1 - 2 / 3) < 1e-9, `S(1)=${s1}`);
  assert(Math.abs(s3 - 0) < 1e-9, `S(3)=${s3}`);
  // survival curve is non-increasing
  for (let i = 1; i < km.length; i++) assert(km[i].s <= km[i - 1].s + 1e-12);
});

// 3. Conditional failure probability: bounded, monotone in horizon and age
ok("conditional failure probability invariants", () => {
  const fit = { k: 2.5, lambda: 3000 };
  const p30 = condFailProb(1500, 30, 1, fit);
  const p90 = condFailProb(1500, 90, 1, fit);
  const p90old = condFailProb(2600, 90, 1, fit);
  assert(p30 > 0 && p30 < 1 && p90 > p30, `p30=${p30} p90=${p90}`);
  assert(p90old > p90, "hazard must rise with age for k>1");
});

// 4. Median residual life at age 0 equals the distribution median
ok("median residual life closed form", () => {
  const fit = { k: 2.0, lambda: 1000 };
  const mrl0 = medianResidualLife(0.0001, 1, fit);
  const trueMedian = fit.lambda * Math.pow(Math.LN2, 1 / fit.k);
  assert(Math.abs(mrl0 - trueMedian) / trueMedian < 0.01, `${mrl0} vs ${trueMedian}`);
  assert(Math.abs(weibullSurvival(trueMedian, fit) - 0.5) < 1e-9);
});

// 5. Holt-Winters tracks a seasonal series with trend
ok("holt-winters forecast error", () => {
  const vals = Array.from({ length: 24 * 8 }, (_, i) => 10 + 3 * Math.sin((2 * Math.PI * i) / 24) + 0.01 * i);
  const hw = holtWinters(vals, 24, 24);
  let err = 0;
  for (let h = 1; h <= 24; h++) {
    const i = vals.length + h - 1;
    const truth = 10 + 3 * Math.sin((2 * Math.PI * i) / 24) + 0.01 * i;
    err += Math.abs(hw.forecast[h - 1].p50 - truth);
  }
  assert(err / 24 < 1.0, `mean abs err ${err / 24}`);
  for (const f of hw.forecast) assert(f.p10 <= f.p50 && f.p50 <= f.p90);
});

// 6. EWMA bands flag an injected spike
ok("ewma flags a 6-sigma spike", () => {
  const series = Array.from({ length: 200 }, (_, i) => ({ t: i, v: 5 + Math.sin(i / 9) * 0.3 + ((i * 2654435761) % 97) / 970 }));
  series[180].v = 9.5;
  const bands = ewmaBands(series);
  assert(bands[180].anomaly, "spike not flagged");
  const falseRate = bands.slice(30, 170).filter((b) => b.anomaly).length / 140;
  assert(falseRate < 0.05, `false rate ${falseRate}`);
});

// 7. Monte Carlo: ordered percentiles, valid probability, deterministic
ok("monte carlo invariants + determinism", () => {
  const asOf = Date.UTC(2026, 7, 24);
  const a = monteCarlo(PO_ITEMS[0], asOf);
  const b = monteCarlo(PO_ITEMS[0], asOf);
  assert(a.daysToSite.p10 <= a.daysToSite.p50 && a.daysToSite.p50 <= a.daysToSite.p90);
  assert(a.pLate >= 0 && a.pLate <= 1);
  assert.deepStrictEqual(a.daysToSite, b.daysToSite);
});

// 8. Grid headroom band is ordered
ok("grid outlook band ordered", () => {
  for (const g of STATE_GRIDS) {
    for (const p of headroomOutlook(g)) assert(p.p10 <= p.p50 + 1e-9 && p.p50 <= p.p90 + 1e-9, `${g.state} m${p.month}`);
  }
});

// 9. Full snapshot: coherent, storyline surfaces, deterministic
ok("snapshot end-to-end", () => {
  const asOf = Date.UTC(2026, 7, 24, 12);
  const s = buildSnapshot(asOf);
  assert(s.assets.length > 100, `assets ${s.assets.length}`);
  assert(s.sites.length === 5);
  assert(s.actions.length >= 3, `actions ${s.actions.length}`);
  assert(s.brief.length >= 3);
  const ch2 = s.assets.find((a) => a.id === "MUM-01-CH-2")!;
  const classMed = s.assets.filter((a) => a.cls === "chiller").map((a) => a.p90).sort((x, y) => x - y);
  assert(ch2.p90 >= classMed[Math.floor(classMed.length / 2)], "storyline asset not elevated");
  const s2 = buildSnapshot(asOf);
  assert.strictEqual(s.actions[0].id, s2.actions[0].id, "snapshot not deterministic");
});

console.log(`\nAll ${passed} checks passed.`);
