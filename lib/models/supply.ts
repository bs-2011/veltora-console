// Supply-chain schedule risk: Monte Carlo over vendor slip, port congestion and
// customs dwell for long-lead imported equipment (2,000 deterministic draws).

import { gauss, u } from "../sim/rng";
import { DAY } from "../sim/engine";

export interface POItem {
  id: string; project: string; item: string; vendor: string; origin: string;
  baseLeadWk: number;        // vendor-quoted lead time
  orderedDaysAgo: number;
  needByDays: number;        // days from now the equipment must land on site
  vendorRisk: number;        // 0..1
  portRisk: number;          // 0..1
}

export const PO_ITEMS: POItem[] = [
  { id: "PO-4411", project: "VSK-01", item: "132 kV power transformer #1", vendor: "HD Hyosung", origin: "Korea", baseLeadWk: 118, orderedDaysAgo: 460, needByDays: 240, vendorRisk: 0.55, portRisk: 0.5 },
  { id: "PO-4412", project: "VSK-01", item: "132 kV power transformer #2", vendor: "HD Hyosung", origin: "Korea", baseLeadWk: 118, orderedDaysAgo: 380, needByDays: 300, vendorRisk: 0.55, portRisk: 0.5 },
  { id: "PO-4438", project: "VSK-01", item: "3.2 MW HSD gensets (x4)", vendor: "Cummins", origin: "India/US", baseLeadWk: 88, orderedDaysAgo: 300, needByDays: 330, vendorRisk: 0.7, portRisk: 0.2 },
  { id: "PO-4457", project: "VSK-01", item: "Water-cooled chillers (x6)", vendor: "Carrier", origin: "Malaysia", baseLeadWk: 46, orderedDaysAgo: 120, needByDays: 260, vendorRisk: 0.35, portRisk: 0.4 },
  { id: "PO-4462", project: "VSK-01", item: "GIS switchgear 33 kV", vendor: "Siemens", origin: "Germany", baseLeadWk: 72, orderedDaysAgo: 210, needByDays: 290, vendorRisk: 0.45, portRisk: 0.45 },
  { id: "PO-4479", project: "HYD-01 Ph2", item: "UPS modules 1.2 MW (x8)", vendor: "Vertiv", origin: "India", baseLeadWk: 30, orderedDaysAgo: 70, needByDays: 205, vendorRisk: 0.2, portRisk: 0.05 },
  { id: "PO-4483", project: "MUM-01 Ph3", item: "CRAH fleet (x24)", vendor: "Stulz", origin: "India", baseLeadWk: 24, orderedDaysAgo: 55, needByDays: 175, vendorRisk: 0.15, portRisk: 0.05 },
  { id: "PO-4491", project: "VSK-01", item: "CRGO transformer steel lot", vendor: "JFE", origin: "Japan", baseLeadWk: 40, orderedDaysAgo: 90, needByDays: 160, vendorRisk: 0.5, portRisk: 0.55 },
];

export interface MCResult {
  daysToSite: { p10: number; p50: number; p90: number };
  pLate: number;             // P(arrival > needBy)
  cdf: { d: number; p: number }[];
  hist: { d0: number; d1: number; n: number }[];
  slipP90Days: number;       // P90 arrival minus needBy (positive = late)
}

/** Deterministic Monte Carlo of remaining days-to-site for one PO. */
export function monteCarlo(item: POItem, asOf: number, n = 2000): MCResult {
  const key = `mc:${item.id}:${Math.floor(asOf / (7 * DAY))}`; // stable within a week
  const elapsed = item.orderedDaysAgo;
  const base = item.baseLeadWk * 7;
  const draws: number[] = [];
  for (let i = 0; i < n; i++) {
    // vendor slip: lognormal, sigma scales with vendor risk
    const slip = Math.exp(gauss(key + ":v", i) * (0.10 + 0.28 * item.vendorRisk));
    let lead = base * slip;
    // port congestion: chance of a queue event adding 1-6 weeks
    if (u(key + ":p", i) < 0.18 + 0.35 * item.portRisk) {
      lead += 7 + 35 * u(key + ":pd", i);
    }
    // customs + inland transit dwell
    lead += 6 + 18 * u(key + ":c", i);
    draws.push(Math.max(0, lead - elapsed));
  }
  draws.sort((a, b) => a - b);
  const q = (p: number) => draws[Math.min(n - 1, Math.floor(p * n))];
  const pLate = draws.filter((d) => d > item.needByDays).length / n;

  const min = draws[0], max = draws[n - 1];
  const bins = 24, w = Math.max(1, (max - min) / bins);
  const hist = Array.from({ length: bins }, (_, i) => ({ d0: min + i * w, d1: min + (i + 1) * w, n: 0 }));
  for (const d of draws) hist[Math.min(bins - 1, Math.floor((d - min) / w))].n++;
  const cdf = Array.from({ length: 49 }, (_, i) => {
    const d = min + ((max - min) * i) / 48;
    return { d, p: draws.filter((x) => x <= d).length / n };
  });
  return {
    daysToSite: { p10: q(0.1), p50: q(0.5), p90: q(0.9) },
    pLate,
    cdf,
    hist,
    slipP90Days: q(0.9) - item.needByDays,
  };
}
