// Streaming anomaly detection (EWMA control bands) and Holt-Winters
// triple-exponential forecasting with empirical residual quantiles.

export interface Pt { t: number; v: number }

export interface BandPt extends Pt { mean: number; lo: number; hi: number; anomaly: boolean }

/** EWMA mean/variance control bands; flags |x - mean| > z*sigma. */
export function ewmaBands(series: Pt[], alpha = 0.12, z = 3): BandPt[] {
  const out: BandPt[] = [];
  let mean = series[0]?.v ?? 0;
  let variance = 0;
  for (const p of series) {
    const dev = p.v - mean;
    const sigma = Math.sqrt(Math.max(variance, 1e-9));
    const anomaly = out.length > 20 && Math.abs(dev) > z * sigma;
    // anomalous points update the filter more slowly so the band doesn't chase spikes
    const a = anomaly ? alpha * 0.3 : alpha;
    mean += a * dev;
    variance = (1 - a) * (variance + a * dev * dev);
    const s = Math.sqrt(Math.max(variance, 1e-9));
    out.push({ ...p, mean, lo: mean - z * s, hi: mean + z * s, anomaly });
  }
  return out;
}

export interface HWForecast {
  fitted: number[];
  forecast: { h: number; p50: number; p10: number; p90: number }[];
  sigma: number;
}

/**
 * Additive Holt-Winters with season length m. Classic decomposition init,
 * one smoothing pass, empirical residual sigma for the fan.
 */
export function holtWinters(values: number[], m: number, hSteps: number, alpha = 0.25, beta = 0.03, gamma = 0.18): HWForecast {
  const n = values.length;
  if (n < 2 * m + 2) {
    const last = values[n - 1] ?? 0;
    return { fitted: [...values], sigma: 0, forecast: Array.from({ length: hSteps }, (_, i) => ({ h: i + 1, p50: last, p10: last, p90: last })) };
  }
  // init level/trend from first two seasons
  const s1 = values.slice(0, m), s2 = values.slice(m, 2 * m);
  const mean1 = s1.reduce((a, b) => a + b, 0) / m;
  const mean2 = s2.reduce((a, b) => a + b, 0) / m;
  let level = mean1;
  let trend = (mean2 - mean1) / m;
  const season: number[] = Array.from({ length: m }, (_, i) => (s1[i] - mean1 + s2[i] - mean2) / 2);

  const fitted: number[] = [];
  const resid: number[] = [];
  for (let i = 0; i < n; i++) {
    const si = i % m;
    const pred = level + trend + season[si];
    fitted.push(pred);
    if (i >= m) resid.push(values[i] - pred);
    const prevLevel = level;
    level = alpha * (values[i] - season[si]) + (1 - alpha) * (level + trend);
    trend = beta * (level - prevLevel) + (1 - beta) * trend;
    season[si] = gamma * (values[i] - level) + (1 - gamma) * season[si];
  }
  const sigma = Math.sqrt(resid.reduce((a, r) => a + r * r, 0) / Math.max(1, resid.length));
  const forecast = Array.from({ length: hSteps }, (_, i) => {
    const h = i + 1;
    const p50 = level + h * trend + season[(n + i) % m];
    const spread = 1.2816 * sigma * Math.sqrt(1 + 0.06 * h); // widening fan, documented approximation
    return { h, p50, p10: p50 - spread, p90: p50 + spread };
  });
  return { fitted, forecast, sigma };
}
