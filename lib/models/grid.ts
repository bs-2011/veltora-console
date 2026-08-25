// Power intelligence: 36-month substation headroom outlook per state cluster,
// with commissioning-delay risk shifting the P50/P90 energisation window.

import { u } from "../sim/rng";

export interface StateGrid {
  state: string; cluster: string;
  headroomNowMW: number;
  demandGrowthMWpm: number;                     // committed DC demand growth per month
  additions: { month: number; mw: number; delayRisk: number }[]; // planned supply steps
}

export const STATE_GRIDS: StateGrid[] = [
  { state: "Maharashtra", cluster: "Navi Mumbai / Kalwa ring", headroomNowMW: 150, demandGrowthMWpm: 16, additions: [{ month: 10, mw: 180, delayRisk: 0.6 }, { month: 24, mw: 260, delayRisk: 0.55 }] },
  { state: "Tamil Nadu", cluster: "Siruseri / Kelambakkam", headroomNowMW: 170, demandGrowthMWpm: 9, additions: [{ month: 8, mw: 120, delayRisk: 0.35 }, { month: 22, mw: 200, delayRisk: 0.45 }] },
  { state: "Telangana", cluster: "Chandanvelly corridor", headroomNowMW: 320, demandGrowthMWpm: 12, additions: [{ month: 14, mw: 300, delayRisk: 0.3 }, { month: 30, mw: 250, delayRisk: 0.4 }] },
  { state: "Uttar Pradesh", cluster: "Greater Noida / Jewar", headroomNowMW: 110, demandGrowthMWpm: 12, additions: [{ month: 12, mw: 150, delayRisk: 0.55 }, { month: 28, mw: 220, delayRisk: 0.5 }] },
  { state: "Andhra Pradesh", cluster: "Visakhapatnam coastal", headroomNowMW: 260, demandGrowthMWpm: 16, additions: [{ month: 9, mw: 240, delayRisk: 0.4 }, { month: 20, mw: 400, delayRisk: 0.45 }] },
];

export interface HeadroomPt { month: number; p50: number; p10: number; p90: number }

/** Headroom trajectory with delay-risk uncertainty band (36 months). */
export function headroomOutlook(g: StateGrid): HeadroomPt[] {
  const out: HeadroomPt[] = [];
  for (let m = 0; m <= 36; m++) {
    let base = g.headroomNowMW - g.demandGrowthMWpm * m;
    let optimistic = base, pessimistic = base;
    for (const add of g.additions) {
      const meanDelay = 6 * add.delayRisk;                    // months of expected slip
      if (m >= add.month + meanDelay) base += add.mw;
      if (m >= add.month) optimistic += add.mw;               // on-time case
      if (m >= add.month + meanDelay * 2.2) pessimistic += add.mw; // slipped case
    }
    out.push({ month: m, p50: base, p10: pessimistic, p90: optimistic });
  }
  return out;
}

export interface EnergisationAsk {
  id: string; site: string; state: string; askMW: number; targetMonth: number;
}

export const ENERGISATION_ASKS: EnergisationAsk[] = [
  { id: "EN-01", site: "VSK-01 Phase 1", state: "Andhra Pradesh", askMW: 32, targetMonth: 9 },
  { id: "EN-02", site: "HYD-01 Phase 2", state: "Telangana", askMW: 24, targetMonth: 12 },
  { id: "EN-03", site: "MUM-01 Phase 3", state: "Maharashtra", askMW: 20, targetMonth: 15 },
  { id: "EN-04", site: "NCR-01 Phase 2", state: "Uttar Pradesh", askMW: 16, targetMonth: 18 },
];

export interface EnergisationCall {
  ask: EnergisationAsk;
  p50Month: number; p90Month: number; slipMonths: number; confidence: "high" | "medium" | "low";
}

/** First month the cluster can carry the ask, on P50 and pessimistic paths. */
export function energisationCall(ask: EnergisationAsk): EnergisationCall {
  const g = STATE_GRIDS.find((s) => s.state === ask.state)!;
  const path = headroomOutlook(g);
  // earliest month >= target where the cluster still has room for the ask
  const firstOk = (sel: (p: HeadroomPt) => number) => {
    for (const p of path) if (p.month >= ask.targetMonth && sel(p) >= ask.askMW) return p.month;
    return 37;
  };
  const p50 = firstOk((p) => p.p50);
  const p90 = firstOk((p) => p.p10);
  const slip = p90 - ask.targetMonth;
  const jitter = u("grid:" + ask.id, 0); // deterministic tiebreak for confidence text
  const confidence = slip <= 0 ? "high" : slip <= 4 ? (jitter > 0.5 ? "medium" : "medium") : "low";
  return { ask, p50Month: p50, p90Month: p90, slipMonths: Math.max(0, slip), confidence };
}
