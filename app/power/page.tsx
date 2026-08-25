"use client";

import { useState } from "react";
import { useSnapshot } from "../../components/useSnapshot";
import { Card, Chip, Skeleton, TableView, type Sev } from "../../components/ui";
import { LineChart } from "../../components/charts";

export default function PowerPage() {
  const snap = useSnapshot();
  const [stateSel, setStateSel] = useState("Maharashtra");

  if (!snap) return <Skeleton />;
  const outlook = snap.gridOutlooks.find((o) => o.grid.state === stateSel) ?? snap.gridOutlooks[0];
  const asks = snap.gridCalls.filter((c) => c.ask.state === stateSel);

  const confSev = (c: string): Sev => (c === "high" ? "good" : c === "medium" ? "warning" : "serious");

  return (
    <>
      <div className="kpis">
        {snap.gridOutlooks.map(({ grid, path }) => {
          const zero = path.find((p) => p.p50 <= 0);
          return (
            <div className="kpi" key={grid.state}>
              <span className="label mono">{grid.state}</span>
              <span className="value">{path[0].p50.toFixed(0)}<small> MW</small></span>
              <span className="note">
                {grid.cluster} · {zero ? `P50 headroom exhausts month ${zero.month}` : "headroom holds 36 mo (P50)"}
              </span>
            </div>
          );
        })}
      </div>

      <Card
        title={`Substation headroom — ${outlook.grid.state}`}
        hint={`${outlook.grid.cluster.toUpperCase()} · 36-MONTH OUTLOOK`}
        right={
          <span className="chiprow">
            {snap.gridOutlooks.map(({ grid }) => (
              <button key={grid.state} className={`fchip${grid.state === stateSel ? " on" : ""}`} onClick={() => setStateSel(grid.state)}>
                {grid.state.split(" ")[0]}
              </button>
            ))}
          </span>
        }
      >
        <LineChart
          height={270}
          series={[{ name: "Headroom P50", color: "var(--s1)", pts: outlook.path.map((p) => ({ x: p.month, y: p.p50 })) }]}
          bands={[{ color: "var(--s1)", pts: outlook.path.map((p) => ({ x: p.month, lo: p.p10, hi: p.p90 })), name: "Commissioning-delay band (P10–P90)" }]}
          refY={[
            { v: 0, label: "0 MW" },
            ...asks.map((a) => ({ v: a.ask.askMW, label: `${a.ask.site} ask ${a.ask.askMW} MW` })),
          ]}
          refX={asks.map((a) => ({ v: a.ask.targetMonth, label: `target m${a.ask.targetMonth}` }))}
          yFmt={(v) => `${v.toFixed(0)}`}
          xFmt={(v) => `m${v.toFixed(0)}`}
          tooltipHead={(x) => `Month ${Math.round(x)}`}
        />
        <TableView
          head={["Month", "P10 MW", "P50 MW", "P90 MW"]}
          rows={outlook.path.filter((p) => p.month % 6 === 0).map((p) => [`m${p.month}`, p.p10.toFixed(0), p.p50.toFixed(0), p.p90.toFixed(0)])}
        />
        <p className="footnote" style={{ marginTop: 8 }}>
          Band width comes from transmission-commissioning delay risk on each planned addition (India runs 1-in-4 major
          schemes 12+ months late). P10 assumes slips at 2.2× expected; P90 assumes on-time energisation.
        </p>
      </Card>

      <Card title="Energisation calls" hint="WHEN THE GRID CAN ACTUALLY CARRY EACH ASK">
        <div className="tbl-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th>Expansion</th><th>State</th><th className="num">Ask</th>
                <th className="num">Target</th><th className="num">P50 ready</th><th className="num">P90 ready</th>
                <th className="num">Slip (P90)</th><th>Confidence</th>
              </tr>
            </thead>
            <tbody>
              {snap.gridCalls.map((c) => (
                <tr key={c.ask.id}>
                  <td><b>{c.ask.site}</b></td>
                  <td>{c.ask.state}</td>
                  <td className="num">{c.ask.askMW} MW</td>
                  <td className="num">m{c.ask.targetMonth}</td>
                  <td className="num">m{c.p50Month}</td>
                  <td className="num">m{c.p90Month}</td>
                  <td className="num"><b>{c.slipMonths > 0 ? `+${c.slipMonths} mo` : "on time"}</b></td>
                  <td><Chip sev={confSev(c.confidence)}>{c.confidence}</Chip></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}
