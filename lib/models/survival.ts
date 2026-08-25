// Survival analysis: Kaplan-Meier estimator and Weibull MLE with right-censoring.
// The fit uses the profile likelihood: for a given shape k the scale has the
// closed form lambda = (sum t_i^k / r)^(1/k); k solves the score equation
//   g(k) = sum(t_i^k ln t_i)/sum(t_i^k) - 1/k - (1/r) sum_{events} ln t_i = 0,
// which is monotone in k, so bisection is exact enough and never diverges.

export interface Obs { time: number; event: 0 | 1 }

export interface WeibullFit { k: number; lambda: number; events: number; n: number }

export function weibullFit(data: Obs[]): WeibullFit {
  const t = data.map((d) => Math.max(d.time, 1e-6));
  const ev = data.map((d) => d.event);
  const r = ev.reduce<number>((a, b) => a + b, 0);
  if (r < 3) return { k: 1, lambda: 3650, events: r, n: data.length };
  const sumLnEv = t.reduce((a, ti, i) => a + (ev[i] ? Math.log(ti) : 0), 0);

  const g = (k: number) => {
    let sTk = 0, sTkLn = 0;
    for (const ti of t) {
      const tk = Math.pow(ti, k);
      sTk += tk; sTkLn += tk * Math.log(ti);
    }
    return sTkLn / sTk - 1 / k - sumLnEv / r;
  };

  let lo = 0.05, hi = 20;
  // g is increasing; expand guards just in case
  if (g(lo) > 0) lo = 0.01;
  if (g(hi) < 0) hi = 60;
  for (let i = 0; i < 80; i++) {
    const mid = (lo + hi) / 2;
    if (g(mid) > 0) hi = mid; else lo = mid;
  }
  const k = (lo + hi) / 2;
  const sTk = t.reduce((a, ti) => a + Math.pow(ti, k), 0);
  const lambda = Math.pow(sTk / r, 1 / k);
  return { k, lambda, events: r, n: data.length };
}

export function weibullSurvival(tDays: number, fit: { k: number; lambda: number }): number {
  if (tDays <= 0) return 1;
  return Math.exp(-Math.pow(tDays / fit.lambda, fit.k));
}

/**
 * Probability the asset fails within `horizon` days, given it has survived to
 * effective age `effAge` (accelerated-failure-time convention: pass effective ages).
 */
export function condFailProb(effAge: number, horizonDays: number, af: number, fit: { k: number; lambda: number }): number {
  const a = Math.max(1, effAge);
  const s0 = weibullSurvival(a, fit);
  const s1 = weibullSurvival(a + horizonDays * af, fit);
  if (s0 <= 1e-12) return 1;
  return Math.min(1, Math.max(0, 1 - s1 / s0));
}

/** Median residual life in calendar days at effective age `effAge`. */
export function medianResidualLife(effAge: number, af: number, fit: { k: number; lambda: number }): number {
  const a = Math.max(1, effAge);
  const target = Math.pow(a / fit.lambda, fit.k) + Math.LN2;
  const tStar = fit.lambda * Math.pow(target, 1 / fit.k); // effective age at median
  return Math.max(0, (tStar - a) / af);
}

export interface KMPoint { t: number; s: number; lo: number; hi: number; atRisk: number }

/** Kaplan-Meier estimator with Greenwood confidence band. */
export function kaplanMeier(data: Obs[]): KMPoint[] {
  const sorted = [...data].sort((a, b) => a.time - b.time);
  const pts: KMPoint[] = [{ t: 0, s: 1, lo: 1, hi: 1, atRisk: sorted.length }];
  let s = 1, varAcc = 0, i = 0, n = sorted.length;
  while (i < n) {
    const t = sorted[i].time;
    let d = 0, c = 0;
    while (i < n && sorted[i].time === t) {
      if (sorted[i].event) d++; else c++;
      i++;
    }
    const risk = pts[pts.length - 1].atRisk; // at-risk just before this time
    if (d > 0 && risk > 0) {
      s *= 1 - d / risk;
      if (risk - d > 0) varAcc += d / (risk * (risk - d));
      const se = s * Math.sqrt(varAcc);
      pts.push({ t, s, lo: Math.max(0, s - 1.96 * se), hi: Math.min(1, s + 1.96 * se), atRisk: risk - d - c });
    } else {
      pts.push({ t, s, lo: pts[pts.length - 1].lo, hi: pts[pts.length - 1].hi, atRisk: risk - d - c });
    }
  }
  return pts;
}
