"use client";

import { useState } from "react";
import { useSnapshot } from "../../components/useSnapshot";
import { Card, Chip, Skeleton, TableView, type Sev } from "../../components/ui";
import { LineChart } from "../../components/charts";

const DAY = 86_400_000;

export default function SupplyPage() {
  const snap = useSnapshot();
  const [sel, setSel] = useState("PO-4411");

  if (!snap) return <Skeleton />;
  const rows = [...snap.supply].sort((a, b) => b.mc.pLate - a.mc.pLate);
  const cur = rows.find((r) => r.item.id === sel) ?? rows[0];
  const sevOf = (p: number): Sev => (p >= 0.6 ? "critical" : p >= 0.3 ? "serious" : p >= 0.12 ? "warning" : "good");
  const fmtDay = (d: number) =>
    new Date(snap.asOf + d * DAY).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "2-digit" });

  return (
    <>
      <div className="kpis">
        <div className="kpi">
          <span className="label mono">Open purchase orders</span>
          <span className="value">{snap.supply.length}</span>
          <span className="note">long-lead imports under watch</span>
        </div>
        <div className="kpi">
          <span className="label mono">At risk (P(late) ≥ 30%)</span>
          <span className="value">{rows.filter((r) => r.mc.pLate >= 0.3).length}</span>
          <span className="note">alternates / expediting queued</span>
        </div>
        <div className="kpi">
          <span className="label mono">Worst P90 slip</span>
          <span className="value">{Math.max(0, Math.round(rows[0].mc.slipP90Days))}<small> days</small></span>
          <span className="note">{rows[0].item.item.slice(0, 30)}</span>
        </div>
        <div className="kpi">
          <span className="label mono">Method</span>
          <span className="value">2,000<small> draws</small></span>
          <span className="note">Monte Carlo: vendor slip × port queue × customs dwell</span>
        </div>
      </div>

      <div className="grid2">
        <Card title="Purchase orders" hint="CLICK A ROW FOR ITS ARRIVAL DISTRIBUTION">
          <div className="tbl-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>PO</th><th>Item</th><th>Project</th>
                  <th className="num">Need by</th><th className="num">P50 arrival</th><th className="num">P90 arrival</th><th>P(late)</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ item, mc }) => (
                  <tr key={item.id} className={`rowbtn${cur.item.id === item.id ? " sel" : ""}`} onClick={() => setSel(item.id)}>
                    <td><b>{item.id}</b></td>
                    <td style={{ whiteSpace: "normal", minWidth: 170 }}>{item.item}<br /><span style={{ color: "var(--faint)", fontSize: ".72rem" }}>{item.vendor} · {item.origin}</span></td>
                    <td>{item.project}</td>
                    <td className="num">{fmtDay(item.needByDays)}</td>
                    <td className="num">{fmtDay(mc.daysToSite.p50)}</td>
                    <td className="num">{fmtDay(mc.daysToSite.p90)}</td>
                    <td><Chip sev={sevOf(mc.pLate)}>{(mc.pLate * 100).toFixed(0)}% · {sevOf(mc.pLate)}</Chip></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        <Card
          title={`Arrival distribution — ${cur.item.id}`}
          hint={`${cur.item.item.toUpperCase().slice(0, 40)} · P(MISS NEED-BY) ${(cur.mc.pLate * 100).toFixed(0)}%`}
        >
          <LineChart
            height={250}
            series={[{ name: "P(arrived by date)", color: "var(--s1)", pts: cur.mc.cdf.map((p) => ({ x: p.d, y: p.p })) }]}
            refX={[
              { v: cur.item.needByDays, label: `need-by ${fmtDay(cur.item.needByDays)}` },
              { v: cur.mc.daysToSite.p90, label: "P90" },
            ]}
            refY={[{ v: 0.5, label: "P50" }]}
            yMin={0} yMax={1}
            yFmt={(v) => `${Math.round(v * 100)}%`}
            xFmt={(v) => fmtDay(v)}
            tooltipHead={(x) => fmtDay(x)}
          />
          <TableView
            head={["Percentile", "Days from now", "Date"]}
            rows={[
              ["P10", Math.round(cur.mc.daysToSite.p10), fmtDay(cur.mc.daysToSite.p10)],
              ["P50", Math.round(cur.mc.daysToSite.p50), fmtDay(cur.mc.daysToSite.p50)],
              ["P90", Math.round(cur.mc.daysToSite.p90), fmtDay(cur.mc.daysToSite.p90)],
              ["Need-by", cur.item.needByDays, fmtDay(cur.item.needByDays)],
            ]}
          />
          <p className="footnote" style={{ marginTop: 8 }}>
            Each draw: vendor lead-time slip (lognormal, σ from vendor risk) + port-congestion event (probability rises
            with route risk, adds 1–6 weeks) + customs and inland dwell. Deterministic seed — the same PO gives the same
            distribution everywhere.
          </p>
        </Card>
      </div>
    </>
  );
}
