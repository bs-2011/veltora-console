"use client";

import { useMemo, useState } from "react";
import { useSnapshot } from "../../components/useSnapshot";
import { Card, Chip, Skeleton, TableView, type Sev } from "../../components/ui";
import { LineChart } from "../../components/charts";
import { ambientC, CITIES } from "../../lib/state";
import { holtWinters } from "../../lib/models/anomaly";

const HOUR = 3_600_000, DAY = 86_400_000;
const fmtDate = (t: number) => new Date(t).toLocaleDateString("en-IN", { day: "2-digit", month: "short" });

export default function ThermalPage() {
  const snap = useSnapshot();
  const [city, setCity] = useState("MUM");

  const fc = useMemo(() => {
    if (!snap) return null;
    // 21 days of 3-hourly ambient history -> Holt-Winters (season = 8 steps/day) -> 14-day fan
    const step = 3 * HOUR;
    const hist: { t: number; v: number }[] = [];
    for (let t = snap.asOf - 21 * DAY; t <= snap.asOf; t += step) hist.push({ t, v: ambientC(city, t) });
    const hw = holtWinters(hist.map((p) => p.v), 8, 14 * 8);
    const fanPts = hw.forecast.map((f, i) => ({ x: snap.asOf + (i + 1) * step, lo: f.p10, hi: f.p90 }));
    const p50 = hw.forecast.map((f, i) => ({ x: snap.asOf + (i + 1) * step, y: f.p50 }));
    return { hist, fanPts, p50, sigma: hw.sigma };
  }, [snap, city]);

  if (!snap || !fc) return <Skeleton />;

  const sevOf = (p: number): Sev => (p >= 0.5 ? "serious" : p >= 0.25 ? "warning" : "good");
  const totalWater = snap.thermal.reduce((a, t) => a + t.waterMLd, 0);

  return (
    <>
      <div className="kpis">
        {snap.thermal.map((t) => (
          <div className="kpi" key={t.siteId}>
            <span className="label mono">{t.siteId} · approach margin</span>
            <span className="value">{t.marginC.toFixed(1)}<small> °C</small></span>
            <span className="note">excursion 14 d: {(t.excursionP14 * 100).toFixed(0)}% · wet-bulb {t.wetBulbC.toFixed(1)} °C</span>
          </div>
        ))}
        <div className="kpi">
          <span className="label mono">Fleet cooling water</span>
          <span className="value">{totalWater.toFixed(1)}<small> ML/day</small></span>
          <span className="note">tropical duty · water-stress weighted</span>
        </div>
      </div>

      <Card
        title={`Ambient forecast — ${CITIES[city].name}`}
        hint={`HOLT-WINTERS (SEASON 8×3 H) · RESIDUAL σ ${fc.sigma.toFixed(2)} °C`}
        right={
          <span className="chiprow">
            {Object.values(CITIES).map((c) => (
              <button key={c.id} className={`fchip${c.id === city ? " on" : ""}`} onClick={() => setCity(c.id)}>{c.id}</button>
            ))}
          </span>
        }
      >
        <LineChart
          height={260}
          series={[
            { name: "Observed (21 d)", color: "var(--s1)", pts: fc.hist.map((p) => ({ x: p.t, y: p.v })) },
            { name: "Forecast P50 (14 d)", color: "var(--s2)", pts: fc.p50, dash: "5 4" },
          ]}
          bands={[{ color: "var(--s2)", pts: fc.fanPts, name: "P10–P90" }]}
          yFmt={(v) => `${v.toFixed(0)}°`}
          xFmt={fmtDate}
          refX={[{ v: snap.asOf, label: "now" }]}
          tooltipHead={(x) => new Date(x).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", hour12: false })}
        />
        <TableView
          head={["Day", "P10 °C", "P50 °C", "P90 °C"]}
          rows={Array.from({ length: 14 }, (_, d) => {
            const i = d * 8 + 4;
            const f = fc.p50[i]; const b = fc.fanPts[i];
            return [fmtDate(f.x), b.lo.toFixed(1), f.y.toFixed(1), b.hi.toFixed(1)];
          })}
        />
      </Card>

      <Card title="Site thermal position" hint="CHILLER APPROACH VS ALARM · NEXT-FORTNIGHT EXCURSION RISK">
        <div className="tbl-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th>Site</th><th>City</th><th className="num">Ambient</th><th className="num">Wet-bulb</th>
                <th className="num">Approach</th><th className="num">Alarm</th><th className="num">Margin</th>
                <th className="num">Water (ML/d)</th><th>Excursion, 14 d</th>
              </tr>
            </thead>
            <tbody>
              {[...snap.thermal].sort((a, b) => b.excursionP14 - a.excursionP14).map((t) => (
                <tr key={t.siteId}>
                  <td><b>{t.siteId}</b></td>
                  <td>{CITIES[t.cityId].name}</td>
                  <td className="num">{t.ambientC.toFixed(1)} °C</td>
                  <td className="num">{t.wetBulbC.toFixed(1)} °C</td>
                  <td className="num">{t.approachC.toFixed(1)} °C</td>
                  <td className="num">6.5 °C</td>
                  <td className="num"><b>{t.marginC.toFixed(1)} °C</b></td>
                  <td className="num">{t.waterMLd.toFixed(1)}</td>
                  <td><Chip sev={sevOf(t.excursionP14)}>{(t.excursionP14 * 100).toFixed(0)}% · {sevOf(t.excursionP14)}</Chip></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="footnote" style={{ marginTop: 10 }}>
          Excursion probability = logistic distance between the forecast 14-day peak approach temperature (ambient-coupled +
          fouling drift) and the 6.5 °C alarm. Mumbai and Chennai carry the monsoon wet-bulb penalty; water use is weighted
          by each city&apos;s stress index.
        </p>
      </Card>
    </>
  );
}
