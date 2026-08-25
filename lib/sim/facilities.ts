// The demo estate: six Indian sites, ~170 assets, with climate + reliability truths.
// All figures are simulated but shaped by real Indian conditions (45 C pre-monsoon
// ambients, coastal humidity, monsoon windows, water stress).

export type AssetClass = "chiller" | "coolingTower" | "crah" | "ups" | "dg" | "tx" | "pump";

export interface City {
  id: string; name: string; state: string;
  tBase: number; tAmp: number; tPeakDoy: number;   // annual temperature curve
  rhBase: number; rhAmp: number;                    // relative humidity
  monsoon: [number, number];                        // day-of-year window
  waterStress: number;                              // 0..1
  lat: number; lon: number;
}

export const CITIES: Record<string, City> = {
  MUM: { id: "MUM", name: "Mumbai", state: "Maharashtra", tBase: 28.5, tAmp: 4.5, tPeakDoy: 135, rhBase: 74, rhAmp: 14, monsoon: [160, 273], waterStress: 0.55, lat: 19.08, lon: 72.88 },
  CHN: { id: "CHN", name: "Chennai", state: "Tamil Nadu", tBase: 29.5, tAmp: 5.0, tPeakDoy: 150, rhBase: 70, rhAmp: 12, monsoon: [288, 350], waterStress: 0.75, lat: 13.08, lon: 80.27 },
  HYD: { id: "HYD", name: "Hyderabad", state: "Telangana", tBase: 27.5, tAmp: 7.5, tPeakDoy: 130, rhBase: 55, rhAmp: 18, monsoon: [165, 270], waterStress: 0.6, lat: 17.39, lon: 78.49 },
  NCR: { id: "NCR", name: "Greater Noida", state: "Uttar Pradesh", tBase: 25.5, tAmp: 12.0, tPeakDoy: 152, rhBase: 55, rhAmp: 22, monsoon: [175, 262], waterStress: 0.5, lat: 28.47, lon: 77.5 },
  VSK: { id: "VSK", name: "Visakhapatnam", state: "Andhra Pradesh", tBase: 28.5, tAmp: 4.8, tPeakDoy: 140, rhBase: 72, rhAmp: 10, monsoon: [160, 280], waterStress: 0.45, lat: 17.69, lon: 83.22 },
};

export interface Site {
  id: string; name: string; cityId: string; itMW: number;
  status: "operational" | "construction";
  commissionedDaysAgo: number; // vs demo "now"
  designApproachC: number;     // chiller design approach temp
}

export const SITES: Site[] = [
  { id: "MUM-01", name: "Navi Mumbai Campus", cityId: "MUM", itMW: 24, status: "operational", commissionedDaysAgo: 2500, designApproachC: 4.0 },
  { id: "MUM-02", name: "Chandivali", cityId: "MUM", itMW: 12, status: "operational", commissionedDaysAgo: 1300, designApproachC: 3.5 },
  { id: "CHN-01", name: "Siruseri", cityId: "CHN", itMW: 18, status: "operational", commissionedDaysAgo: 1700, designApproachC: 3.5 },
  { id: "HYD-01", name: "Chandanvelly", cityId: "HYD", itMW: 30, status: "operational", commissionedDaysAgo: 900, designApproachC: 3.5 },
  { id: "NCR-01", name: "Greater Noida", cityId: "NCR", itMW: 16, status: "operational", commissionedDaysAgo: 2100, designApproachC: 4.0 },
  { id: "VSK-01", name: "Vizag Phase 1 (build)", cityId: "VSK", itMW: 24, status: "construction", commissionedDaysAgo: -240, designApproachC: 3.5 },
];

export interface ClassSpec {
  cls: AssetClass; label: string; unit: string; metric: string;
  k: number; lambda: number;         // true Weibull (days, at reference stress)
  base: number; noiseSd: number;     // primary sensor baseline
  degrSpan: number;                  // sensor units added at end of life
  seasonalCoupling: number;          // how much ambient drives the sensor
  alarmAt: number;                   // engineering alarm threshold
  perSite: [number, number];         // min,max count on an operational site
}

export const CLASS_SPECS: Record<AssetClass, ClassSpec> = {
  chiller:      { cls: "chiller", label: "Chiller", metric: "Condenser approach", unit: "°C", k: 2.6, lambda: 3200, base: 3.4, noiseSd: 0.18, degrSpan: 4.5, seasonalCoupling: 0.9, alarmAt: 6.5, perSite: [4, 6] },
  coolingTower: { cls: "coolingTower", label: "Cooling tower", metric: "Approach to wet-bulb", unit: "°C", k: 2.2, lambda: 3800, base: 3.0, noiseSd: 0.22, degrSpan: 3.5, seasonalCoupling: 0.7, alarmAt: 5.5, perSite: [2, 4] },
  crah:         { cls: "crah", label: "CRAH unit", metric: "Fan vibration", unit: "mm/s", k: 2.0, lambda: 4200, base: 1.8, noiseSd: 0.12, degrSpan: 3.8, seasonalCoupling: 0.15, alarmAt: 4.5, perSite: [8, 12] },
  ups:          { cls: "ups", label: "UPS string", metric: "String resistance", unit: "mΩ", k: 1.8, lambda: 3000, base: 28, noiseSd: 0.5, degrSpan: 14, seasonalCoupling: 0.25, alarmAt: 38, perSite: [4, 6] },
  dg:           { cls: "dg", label: "Diesel genset", metric: "Crank battery sag", unit: "V drop", k: 2.4, lambda: 5200, base: 1.1, noiseSd: 0.06, degrSpan: 1.4, seasonalCoupling: 0.2, alarmAt: 2.2, perSite: [3, 5] },
  tx:           { cls: "tx", label: "Transformer", metric: "Dissolved gas (TDCG)", unit: "ppm", k: 3.0, lambda: 9000, base: 180, noiseSd: 6, degrSpan: 520, seasonalCoupling: 0.3, alarmAt: 720, perSite: [2, 3] },
  pump:         { cls: "pump", label: "CHW pump", metric: "Bearing vibration", unit: "mm/s", k: 1.9, lambda: 2600, base: 2.2, noiseSd: 0.15, degrSpan: 4.2, seasonalCoupling: 0.1, alarmAt: 5.8, perSite: [4, 6] },
};

export const CLASS_ORDER: AssetClass[] = ["chiller", "coolingTower", "crah", "ups", "dg", "tx", "pump"];

export interface Asset {
  id: string; siteId: string; cls: AssetClass; name: string;
  ageDays: number;           // physical age at demo "now"
  loadFactor: number;        // 0.4..1.0
  wearBias: number;          // unit-to-unit variation, ~1.0
  incident: boolean;         // seeded fast-degrader (demo storyline)
}

import { u } from "./rng";

/** A named set of storyline assets that are visibly degrading in the demo. */
export const INCIDENTS: Record<string, string> = {
  "MUM-01-CH-2": "Condenser fouling accelerating since pre-monsoon",
  "NCR-01-UPS-3": "String resistance rising after July heat event",
  "CHN-01-TX-1": "Dissolved-gas trend above caution band",
  "HYD-01-PMP-4": "Bearing vibration stepping up",
};

const PREFIX: Record<AssetClass, string> = {
  chiller: "CH", coolingTower: "CT", crah: "CRAH", ups: "UPS", dg: "DG", tx: "TX", pump: "PMP",
};

export function buildAssets(): Asset[] {
  const out: Asset[] = [];
  for (const site of SITES) {
    if (site.status !== "operational") continue;
    for (const cls of CLASS_ORDER) {
      const spec = CLASS_SPECS[cls];
      const n = spec.perSite[0] + Math.floor(u(`${site.id}:${cls}:count`, 0) * (spec.perSite[1] - spec.perSite[0] + 1));
      for (let i = 1; i <= n; i++) {
        const id = `${site.id}-${PREFIX[cls]}-${i}`;
        // install staggered across the site's life; some replaced units are younger
        const frac = 0.25 + 0.75 * u(id + ":age", 0);
        out.push({
          id, siteId: site.id, cls,
          name: `${PREFIX[cls]}-${i}`,
          ageDays: Math.round(site.commissionedDaysAgo * frac),
          loadFactor: 0.45 + 0.5 * u(id + ":load", 0),
          wearBias: 0.8 + 0.4 * u(id + ":wear", 0),
          incident: id in INCIDENTS,
        });
      }
    }
  }
  return out;
}
