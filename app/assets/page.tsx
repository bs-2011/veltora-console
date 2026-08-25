"use client";

import { useMemo, useState } from "react";
import { useSnapshot } from "../../components/useSnapshot";
import { Card, Chip, Skeleton, TableView, type Sev } from "../../components/ui";
import { HBars, LineChart } from "../../components/charts";
import { CLASS_ORDER, CLASS_SPECS, ewmaBands, sensorSeries, type AssetClass } from "../../lib/state";
import { buildAssets } from "../../lib/sim/facilities";
import { weibullSurvival } from "../../lib/models/survival";

const RAW_ASSETS = buildAssets();

const sevOf = (p90: number): Sev => (p90 >= 0.35 ? "critical" : p90 >= 0.2 ? "serious" : p90 >= 0.1 ? "warning" : "good");
const fmtDate = (t: number) => new Date(t).toLocaleDateString("en-IN", { day: "2-digit", month: "short" });

export default function AssetsPage() {
  const snap = useSnapshot();
  const [cls, setCls] = useState<AssetClass>("chiller");
  const [sel, setSel] = useState<string | null>("MUM-01-CH-2");

  const rows = useMemo(
    () => (snap ? snap.assets.filter((a) => a.cls === cls).sort((a, b) => b.p90 - a.p90) : []),
    [snap, cls]
  );

  if (!snap) return <Skeleton />;
  const spec = CLASS_SPECS[cls];
  const fit = snap.fits[cls];
  const km = snap.km[cls];

  const kmMax = km[km.length - 1]?.t ?? 4000;
  const weibullPts = Array.from({ length: 80 }, (_, i) => {
    const t = (i / 79) * kmMax;
    return { x: t, y: weibullSurvival(t, fit) };
  });

  const selected = sel ? snap.assets.find((a) => a.id === sel && a.cls === cls) ?? rows[0] : rows[0];
  const rawSel = selected ? RAW_ASSETS.find((r) => r.id === selected.id) : undefined;
  const series = rawSel ? sensorSeries(rawSel, snap.asOf, 90, 3) : [];
  const bands = series.length ? ewmaBands(series) : [];
  const anomalies = bands.filter((b) => b.anomaly);

  return (
    <>
      <div className="chiprow">
        {CLASS_ORDER.map((c) => (
          <button key={c} className={`fchip${c === cls ? " on" : ""}`} onClick={() => { setCls(c); setSel(null); }}>
            {CLASS_SPECS[c].label} ({snap.assets.filter((a) => a.cls === c).length})
          </button>
        ))}
      </div>

      <div className="grid2">
        <Card
          title={`${spec.label} survival — fleet history fit`}
          hint={`WEIBULL MLE: k=${fit.k.toFixed(2)} · λ=${(fit.lambda / 365).toFixed(1)} y · ${fit.events} FAILURES / ${fit.n} UNITS`}
        >
          <LineChart
            height={260}
            series={[
              { name: "Kaplan–Meier (observed)", color: "var(--s1)", pts: km.map((p) => ({ x: p.t, y: p.s })), step: true },
              { name: "Weibull fit", color: "var(--s2)", pts: weibullPts, dash: "5 4" },
            ]}
            bands={[{ color: "var(--s1)", pts: km.map((p) => ({ x: p.t, lo: p.lo, hi: p.hi })), name: "95% band (Greenwood)" }]}
            yMin={0} yMax={1}
            yFmt={(v) => `${Math.round(v * 100)}%`}
            xFmt={(v) => `${(v / 365).toFixed(0)}y`}
            tooltipHead={(x) => `${(x / 365).toFixed(1)} years`}
          />
          <TableView
            head={["Years", "KM survival", "Weibull fit"]}
            rows={Array.from({ length: 9 }, (_, i) => {
              const t = ((i + 1) / 9) * kmMax;
              const kmPt = [...km].reverse().find((p) => p.t <= t);
              return [(t / 365).toFixed(1), `${((kmPt?.s ?? 1) * 100).toFixed(1)}%`, `${(weibullSurvival(t, fit) * 100).toFixed(1)}%`];
            })}
          />
        </Card>

        <Card title={`Highest hazard — ${spec.label.toLowerCase()}s`} hint="P(FAIL, 90 D) · STRESS-ACCELERATED">
          <HBars
            rows={rows.slice(0, 10).map((a) => ({
              label: a.id, value: a.p90 * 100, sev: sevOf(a.p90) === "good" ? undefined : (sevOf(a.p90) as "critical" | "serious" | "warning"),
              note: `${a.metric}: ${a.value.toFixed(1)} ${a.unit}`,
            }))}
            fmt={(v) => `${v.toFixed(0)}%`}
            maxV={Math.max(40, rows[0] ? rows[0].p90 * 100 : 40)}
          />
          <p className="footnote" style={{ marginTop: 12 }}>
            Conditional on survival to current effective age (AFT stress acceleration: heat, humidity, load, water stress).
          </p>
        </Card>
      </div>

      {selected && (
        <Card
          title={`${selected.id} — ${spec.metric}`}
          hint={`AGE ${(selected.ageDays / 365).toFixed(1)} Y · STRESS ×${selected.af.toFixed(2)} · MEDIAN RESIDUAL LIFE ${Math.round(selected.mrl)} D`}
        >
          <div className="grid2">
            <div>
              <LineChart
                height={200}
                series={[{ name: spec.metric, color: "var(--s1)", pts: series.map((p) => ({ x: p.t, y: p.v })) }]}
                bands={[{ color: "var(--s3)", pts: bands.map((b) => ({ x: b.t, lo: b.lo, hi: b.hi })), name: "EWMA 3σ band" }]}
                dots={anomalies.map((a) => ({ x: a.t, y: a.v, color: "var(--serious)" }))}
                refY={[{ v: spec.alarmAt, label: `alarm ${spec.alarmAt} ${spec.unit}` }]}
                yFmt={(v) => v.toFixed(1)}
                xFmt={fmtDate}
                tooltipHead={(x) => new Date(x).toLocaleDateString("en-IN", { day: "2-digit", month: "short" })}
              />
              <p className="footnote">90-day trace, 3-hour samples. Orange dots are EWMA 3σ anomalies with a labelled band above.</p>
            </div>
            <div style={{ display: "grid", gap: 10, alignContent: "start" }}>
              <div className="kpis" style={{ gridTemplateColumns: "repeat(3, 1fr)" }}>
                <div className="kpi"><span className="label mono">P(fail, 30 d)</span><span className="value">{(selected.p30 * 100).toFixed(0)}<small>%</small></span></div>
                <div className="kpi"><span className="label mono">P(fail, 60 d)</span><span className="value">{(selected.p60 * 100).toFixed(0)}<small>%</small></span></div>
                <div className="kpi"><span className="label mono">P(fail, 90 d)</span><span className="value">{(selected.p90 * 100).toFixed(0)}<small>%</small></span></div>
              </div>
              {selected.note && <p style={{ color: "var(--dim)", fontSize: ".85rem" }}><b style={{ color: "var(--amber)" }}>Storyline:</b> {selected.note}</p>}
              {(() => {
                const act = snap.actions.find((a) => a.id === `act-surv-${selected.id}`);
                return act ? (
                  <div className="stagecard">
                    <span className="mono" style={{ color: "var(--amber)" }}>Agent recommendation</span>
                    <p style={{ marginTop: 6 }}>{act.title}. {act.detail}</p>
                    {act.effect && <p style={{ color: "var(--amber)", fontFamily: "var(--font-mono)", fontSize: ".64rem", marginTop: 6 }}>{act.effect}</p>}
                  </div>
                ) : (
                  <p className="footnote">No open agent action — hazard below intervention threshold.</p>
                );
              })()}
            </div>
          </div>
        </Card>
      )}

      <Card title={`Fleet — ${spec.label.toLowerCase()}s`} hint="CLICK A ROW FOR DETAIL">
        <div className="tbl-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th>Asset</th><th>Site</th><th className="num">{spec.metric} ({spec.unit})</th><th className="num">Alarm</th>
                <th className="num">Age (y)</th><th className="num">Stress ×</th>
                <th className="num">P30</th><th className="num">P60</th><th className="num">P90</th>
                <th className="num">Median residual (d)</th><th>Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((a) => (
                <tr key={a.id} className={`rowbtn${selected?.id === a.id ? " sel" : ""}`} onClick={() => setSel(a.id)}>
                  <td><b>{a.id}</b></td>
                  <td>{a.siteId}</td>
                  <td className="num">{a.value.toFixed(1)}</td>
                  <td className="num">{a.alarmAt}</td>
                  <td className="num">{(a.ageDays / 365).toFixed(1)}</td>
                  <td className="num">{a.af.toFixed(2)}</td>
                  <td className="num">{(a.p30 * 100).toFixed(0)}%</td>
                  <td className="num">{(a.p60 * 100).toFixed(0)}%</td>
                  <td className="num"><b>{(a.p90 * 100).toFixed(0)}%</b></td>
                  <td className="num">{Math.round(a.mrl)}</td>
                  <td><Chip sev={sevOf(a.p90)}>{sevOf(a.p90)}</Chip></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}
