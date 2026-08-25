// Deterministic telemetry: every sensor value is a pure function of (asset, time).
// That is what lets the same code run serverless, in Docker, or fully in-browser
// with zero storage — and why the demo world is identical everywhere.

import { CITIES, CLASS_SPECS, SITES, type Asset, type Site } from "./facilities";
import { gauss, smoothNoise, u } from "./rng";

export const DAY = 86_400_000;
export const HOUR = 3_600_000;

export function doy(ms: number): number {
  const d = new Date(ms);
  const start = Date.UTC(d.getUTCFullYear(), 0, 0);
  return Math.floor((ms - start) / DAY);
}

/** City ambient dry-bulb (°C) at time ms — annual + diurnal + weather noise. */
export function ambientC(cityId: string, ms: number): number {
  const c = CITIES[cityId];
  const day = doy(ms);
  const annual = c.tBase + c.tAmp * Math.cos((2 * Math.PI * (day - c.tPeakDoy)) / 365);
  const hour = new Date(ms).getUTCHours() + 5.5; // IST
  const diurnal = 4.2 * Math.cos((2 * Math.PI * (hour - 15)) / 24);
  const inMonsoon = day >= c.monsoon[0] && day <= c.monsoon[1];
  const monsoonCooling = inMonsoon ? -2.2 : 0;
  const weather = 1.6 * smoothNoise(`${cityId}:wx`, Math.floor(ms / HOUR), 30);
  return annual + diurnal + monsoonCooling + weather;
}

/** Relative humidity (%) — rises hard in monsoon. */
export function humidityPct(cityId: string, ms: number): number {
  const c = CITIES[cityId];
  const day = doy(ms);
  const inMonsoon = day >= c.monsoon[0] && day <= c.monsoon[1];
  const seasonal = c.rhBase + (inMonsoon ? c.rhAmp : -0.35 * c.rhAmp);
  const wob = 5 * smoothNoise(`${cityId}:rh`, Math.floor(ms / HOUR), 40);
  return Math.min(98, Math.max(20, seasonal + wob));
}

/** Approximate wet-bulb (°C) via Stull-style compression of T and RH. */
export function wetBulbC(cityId: string, ms: number): number {
  const t = ambientC(cityId, ms);
  const rh = humidityPct(cityId, ms);
  return t * Math.atan(0.1515 * Math.sqrt(rh + 8.3136)) + Math.atan(t + rh) - Math.atan(rh - 1.6763) + 0.00391838 * Math.pow(rh, 1.5) * Math.atan(0.0231 * rh) - 4.686;
}

/**
 * Stress acceleration factor for an asset: how much faster than reference it ages.
 * AFT-style engineering acceleration from heat, humidity, load and water stress.
 */
export function accelFactor(a: Asset, ms: number): number {
  const site = SITES.find((s) => s.id === a.siteId)!;
  const city = CITIES[site.cityId];
  const heat = (city.tBase + 0.6 * city.tAmp - 26) / 10;       // ~0..0.9
  const humid = (city.rhBase - 50) / 100;                       // 0..0.3
  const load = (a.loadFactor - 0.6) * 0.6;
  const water = a.cls === "coolingTower" || a.cls === "chiller" ? city.waterStress * 0.25 : 0;
  const af = a.wearBias * (1 + Math.max(0, heat * 0.45 + humid * 0.5 + load + water));
  return Math.max(0.6, Math.min(2.2, af));
}

/** Effective (accelerated) age in days at time ms. */
export function effectiveAge(a: Asset, nowMs: number, refMs: number): number {
  const phys = a.ageDays + (nowMs - refMs) / DAY;
  return Math.max(1, phys * accelFactor(a, nowMs));
}

/** 0..1 wear position along the class's characteristic life. */
export function wearFraction(a: Asset, nowMs: number, refMs: number): number {
  const spec = CLASS_SPECS[a.cls];
  const eAge = effectiveAge(a, nowMs, refMs);
  return Math.pow(eAge / spec.lambda, spec.k);
}

/**
 * Primary health sensor for an asset at time ms.
 * baseline + ambient coupling + monotone degradation + storyline ramp + noise.
 */
export function sensorValue(a: Asset, ms: number, refMs: number): number {
  const spec = CLASS_SPECS[a.cls];
  const site = SITES.find((s) => s.id === a.siteId)!;
  const amb = ambientC(site.cityId, ms);
  const seasonal = spec.seasonalCoupling * (amb - 27) * 0.28;
  const wear = Math.min(1.6, wearFraction(a, ms, refMs));
  const degradation = spec.degrSpan * wear * 0.55;
  // storyline assets ramp visibly over the trailing 120 days
  let ramp = 0;
  if (a.incident) {
    const t = (ms - (refMs - 120 * DAY)) / (120 * DAY);
    ramp = spec.degrSpan * 0.5 * Math.max(0, Math.min(1, t)) ** 1.6;
  }
  const slow = spec.noiseSd * 1.6 * smoothNoise(a.id + ":drift", Math.floor(ms / DAY), 18);
  const fast = spec.noiseSd * gauss(a.id + ":n", Math.floor(ms / HOUR));
  return spec.base + seasonal + degradation + ramp + slow + fast;
}

/** Hourly series for the trailing `days` days, ending at asOf. */
export function sensorSeries(a: Asset, asOf: number, days: number, stepHours = 3): { t: number; v: number }[] {
  const out: { t: number; v: number }[] = [];
  const start = asOf - days * DAY;
  for (let t = start; t <= asOf; t += stepHours * HOUR) out.push({ t, v: sensorValue(a, t, asOf) });
  return out;
}

/** IT load (MW) for a site — diurnal + growth + noise. */
export function siteLoadMW(site: Site, ms: number): number {
  const hour = new Date(ms).getUTCHours() + 5.5;
  const diurnal = 0.06 * Math.cos((2 * Math.PI * (hour - 16)) / 24);
  const wob = 0.03 * smoothNoise(site.id + ":load", Math.floor(ms / HOUR), 20);
  const util = 0.72 + diurnal + wob;
  return site.itMW * Math.max(0.4, Math.min(0.97, util));
}

/** Historical fleet lifetimes for a class — the training set the survival model fits. */
export function fleetHistory(cls: keyof typeof CLASS_SPECS, n = 240): { time: number; event: 0 | 1 }[] {
  const spec = CLASS_SPECS[cls];
  const out: { time: number; event: 0 | 1 }[] = [];
  for (let i = 0; i < n; i++) {
    const af = 0.75 + 0.9 * u(`hist:${cls}:af`, i);
    const uu = Math.max(1e-9, u(`hist:${cls}:t`, i));
    const t = (spec.lambda / af) * Math.pow(-Math.log(1 - uu), 1 / spec.k); // inverse Weibull CDF
    const window = 365 * (2 + 8 * u(`hist:${cls}:w`, i));                   // observation window
    if (t <= window) out.push({ time: Math.round(t), event: 1 });
    else out.push({ time: Math.round(window), event: 0 });                  // right-censored
  }
  return out;
}
