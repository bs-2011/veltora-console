// Snapshot assembly: one call computes the whole console state for a moment in
// time — asset hazards, thermal outlook, supply risk, grid calls, agent output.
// Pure function of asOf (memoised per minute), so server, Docker and static
// builds see the same world.

import { buildAssets, CLASS_SPECS, CLASS_ORDER, CITIES, SITES, INCIDENTS, type Asset, type AssetClass } from "./sim/facilities";
import { accelFactor, ambientC, DAY, effectiveAge, fleetHistory, HOUR, sensorSeries, sensorValue, siteLoadMW, wetBulbC } from "./sim/engine";
import { condFailProb, kaplanMeier, medianResidualLife, weibullFit, type KMPoint, type WeibullFit } from "./models/survival";
import { ewmaBands } from "./models/anomaly";
import { monteCarlo, PO_ITEMS, type MCResult, type POItem } from "./models/supply";
import { energisationCall, headroomOutlook, ENERGISATION_ASKS, STATE_GRIDS, type EnergisationCall, type HeadroomPt, type StateGrid } from "./models/grid";
import { deriveActions, writeBrief, agentLog, type Action, type LogEntry } from "./agent/engine";

export interface AssetRisk {
  id: string; siteId: string; cls: AssetClass; clsLabel: string;
  metric: string; unit: string; alarmAt: number;
  value: number; valueRatio: number;
  ageDays: number; effAge: number; af: number;
  p30: number; p60: number; p90: number; mrl: number;
  incident: boolean; note?: string;
}

export interface SiteRisk {
  siteId: string; name: string; cityId: string; itMW: number; loadMW: number;
  index: number; delta30: number; drivers: string[];
  severity: "critical" | "serious" | "warning" | "good";
}

export interface ThermalRow {
  siteId: string; cityId: string; ambientC: number; wetBulbC: number;
  approachC: number; marginC: number; excursionP14: number; waterMLd: number;
}

export interface AnomalyHit { assetId: string; siteId: string; t: number; msg: string }

export interface Snapshot {
  asOf: number;
  assets: AssetRisk[];
  fits: Record<AssetClass, WeibullFit>;
  km: Record<AssetClass, KMPoint[]>;
  sites: SiteRisk[];
  thermal: ThermalRow[];
  anomalies: AnomalyHit[];
  supply: { item: POItem; mc: MCResult }[];
  gridCalls: EnergisationCall[];
  gridOutlooks: { grid: StateGrid; path: HeadroomPt[] }[];
  actions: Action[];
  brief: string[];
  log: LogEntry[];
}

const ASSETS: Asset[] = buildAssets();

let fitCache: { fits: Record<AssetClass, WeibullFit>; km: Record<AssetClass, KMPoint[]> } | null = null;
function classFits() {
  if (fitCache) return fitCache;
  const fits = {} as Record<AssetClass, WeibullFit>;
  const km = {} as Record<AssetClass, KMPoint[]>;
  for (const cls of CLASS_ORDER) {
    const hist = fleetHistory(cls);
    fits[cls] = weibullFit(hist);
    km[cls] = kaplanMeier(hist);
  }
  fitCache = { fits, km };
  return fitCache;
}

function assetRisks(asOf: number, fits: Record<AssetClass, WeibullFit>): AssetRisk[] {
  return ASSETS.map((a) => {
    const spec = CLASS_SPECS[a.cls];
    const af = accelFactor(a, asOf);
    const eAge = effectiveAge(a, asOf, asOf);
    const fit = fits[a.cls];
    const value = sensorValue(a, asOf, asOf);
    // condition-adjusted acceleration: sensor exceedance vs alarm raises the
    // forward hazard (condition-based PoF adjustment on top of the AFT fit)
    const ratio = value / spec.alarmAt;
    const condBoost = 1 + Math.max(0, ratio - 0.7) * 1.6;
    const afC = af * condBoost;
    const eAgeC = eAge * (1 + Math.max(0, ratio - 0.7) * 0.9);
    return {
      id: a.id, siteId: a.siteId, cls: a.cls, clsLabel: spec.label,
      metric: spec.metric, unit: spec.unit, alarmAt: spec.alarmAt,
      value, valueRatio: ratio,
      ageDays: a.ageDays, effAge: eAgeC, af: afC,
      p30: condFailProb(eAgeC, 30, afC, fit),
      p60: condFailProb(eAgeC, 60, afC, fit),
      p90: condFailProb(eAgeC, 90, afC, fit),
      mrl: medianResidualLife(eAgeC, afC, fit),
      incident: a.incident, note: INCIDENTS[a.id],
    };
  });
}

function thermalRows(asOf: number, assets: AssetRisk[]): ThermalRow[] {
  return SITES.filter((s) => s.status === "operational").map((s) => {
    const city = CITIES[s.cityId];
    const chillers = assets.filter((a) => a.siteId === s.id && a.cls === "chiller");
    const approach = chillers.reduce((x, c) => x + c.value, 0) / Math.max(1, chillers.length);
    const alarm = CLASS_SPECS.chiller.alarmAt;
    const margin = alarm - approach;
    // forecast peak approach over 14 d: seasonal ambient delta + degradation slope
    let peakAmbDelta = 0;
    for (let d = 1; d <= 14; d++) {
      peakAmbDelta = Math.max(peakAmbDelta, ambientC(s.cityId, asOf + d * DAY + 9 * HOUR) - ambientC(s.cityId, asOf));
    }
    const drift = 0.012 * 14; // slow fouling drift over the window
    const peakApproach = approach + 0.28 * CLASS_SPECS.chiller.seasonalCoupling * peakAmbDelta + drift;
    const excursionP14 = 1 / (1 + Math.exp(-(peakApproach - alarm) / 0.55));
    const wb = wetBulbC(s.cityId, asOf);
    const load = siteLoadMW(s, asOf);
    const waterMLd = (load * (14 + 10 * city.waterStress) * (1 + Math.max(0, wb - 22) * 0.03)) / 1000;
    return { siteId: s.id, cityId: s.cityId, ambientC: ambientC(s.cityId, asOf), wetBulbC: wb, approachC: approach, marginC: margin, excursionP14, waterMLd };
  });
}

function anomalyScan(asOf: number): AnomalyHit[] {
  const hits: AnomalyHit[] = [];
  const watchlist = ASSETS.filter((a) => a.incident || (a.id.charCodeAt(a.id.length - 1) % 13 === 0)).slice(0, 16);
  for (const a of watchlist) {
    const series = sensorSeries(a, asOf, 45, 3);
    const bands = ewmaBands(series);
    const recent = bands.slice(-56).filter((b) => b.anomaly);
    if (recent.length) {
      const last = recent[recent.length - 1];
      hits.push({
        assetId: a.id, siteId: a.siteId, t: last.t,
        msg: `${CLASS_SPECS[a.cls].metric} broke the 3σ EWMA band (${last.v.toFixed(1)} ${CLASS_SPECS[a.cls].unit}, band ≤ ${last.hi.toFixed(1)}).`,
      });
    }
  }
  return hits.sort((a, b) => b.t - a.t);
}

function siteIndex(asOf: number, assets: AssetRisk[], thermal: ThermalRow[], supply: { item: POItem; mc: MCResult }[], gridCalls: EnergisationCall[]) {
  return SITES.filter((s) => s.status === "operational").map((s) => {
    const siteAssets = assets.filter((a) => a.siteId === s.id);
    const worst = siteAssets.reduce((m, a) => Math.max(m, a.p90), 0);
    const th = thermal.find((t) => t.siteId === s.id);
    const sup = supply.filter((x) => x.item.project.startsWith(s.id)).reduce((m, x) => Math.max(m, x.mc.pLate), 0);
    const grid = gridCalls.filter((c) => c.ask.site.startsWith(s.id)).reduce((m, c) => Math.max(m, Math.min(1, c.slipMonths / 6)), 0);
    const index = Math.round(100 * (0.42 * Math.min(1, worst * 2.2) + 0.25 * (th?.excursionP14 ?? 0) + 0.18 * sup + 0.15 * grid));
    const drivers: string[] = [];
    if (worst >= 0.15) drivers.push(`asset hazard ${(worst * 100).toFixed(0)}%/90 d`);
    if ((th?.excursionP14 ?? 0) >= 0.25) drivers.push(`thermal excursion ${(100 * (th?.excursionP14 ?? 0)).toFixed(0)}%`);
    if (sup >= 0.3) drivers.push(`supply P(late) ${(sup * 100).toFixed(0)}%`);
    if (grid > 0) drivers.push("energisation slip");
    if (!drivers.length) drivers.push("steady state");
    const severity = index >= 50 ? "critical" : index >= 32 ? "serious" : index >= 18 ? "warning" : "good";
    return { siteId: s.id, name: s.name, cityId: s.cityId, itMW: s.itMW, loadMW: siteLoadMW(s, asOf), index, delta30: 0, drivers, severity } as SiteRisk;
  });
}

const memo = new Map<number, Snapshot>();

export function buildSnapshot(asOfMs: number): Snapshot {
  const key = Math.floor(asOfMs / 60_000);
  const hit = memo.get(key);
  if (hit) return hit;

  const asOf = key * 60_000;
  const { fits, km } = classFits();
  const assets = assetRisks(asOf, fits);
  const thermal = thermalRows(asOf, assets);
  const supply = PO_ITEMS.map((item) => ({ item, mc: monteCarlo(item, asOf) }));
  const gridCalls = ENERGISATION_ASKS.map(energisationCall).sort((a, b) => b.slipMonths - a.slipMonths);
  const gridOutlooks = STATE_GRIDS.map((grid) => ({ grid, path: headroomOutlook(grid) }));
  const sites = siteIndex(asOf, assets, thermal, supply, gridCalls);

  // 30-day delta on the composite index (same math at t-30d)
  const assetsPrev = assetRisks(asOf - 30 * DAY, fits);
  const thermalPrev = thermalRows(asOf - 30 * DAY, assetsPrev);
  const supplyPrev = PO_ITEMS.map((item) => ({ item, mc: monteCarlo(item, asOf - 30 * DAY) }));
  const prev = siteIndex(asOf - 30 * DAY, assetsPrev, thermalPrev, supplyPrev, gridCalls);
  for (const srow of sites) {
    const p = prev.find((x) => x.siteId === srow.siteId);
    srow.delta30 = p ? srow.index - p.index : 0;
  }

  const anomalies = anomalyScan(asOf);
  const draft: Snapshot = {
    asOf, assets, fits, km, sites, thermal, anomalies, supply, gridCalls, gridOutlooks,
    actions: [], brief: [], log: [],
  };
  draft.actions = deriveActions(draft);
  draft.brief = writeBrief(draft, draft.actions);
  draft.log = agentLog(draft, draft.actions);

  memo.clear(); // keep the map tiny — one live snapshot is enough
  memo.set(key, draft);
  return draft;
}

export { sensorSeries, ewmaBands, SITES, CITIES, CLASS_SPECS, CLASS_ORDER, ambientC };
export type { Action, LogEntry, POItem, MCResult, EnergisationCall, HeadroomPt, StateGrid, WeibullFit, KMPoint, AssetClass };
