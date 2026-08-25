"use client";

import { useEffect, useState } from "react";
import { useSnapshot } from "../components/useSnapshot";
import { Card, Chip, KPI, Meter, Skeleton, type Sev } from "../components/ui";
import { IndiaMap } from "../components/IndiaMap";
import type { Snapshot } from "../lib/state";

const fmtIST = (t: number) =>
  new Date(t).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hour12: false });

function AgentBrief({ snap }: { snap: Snapshot }) {
  const [brief, setBrief] = useState<string[]>(snap.brief);
  const [mode, setMode] = useState<"deterministic" | "llm">("deterministic");
  useEffect(() => {
    setBrief(snap.brief);
    if (process.env.NEXT_PUBLIC_STATIC === "1") return;
    const base = process.env.NEXT_PUBLIC_BASE_PATH || "";
    fetch(`${base}/api/agent/brief`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        brief: snap.brief,
        actions: snap.actions.slice(0, 6).map((a) => ({ severity: a.severity, title: a.title, effect: a.effect, due: a.dueDays })),
      }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (j?.mode === "llm" && Array.isArray(j.brief) && j.brief.length) {
          setBrief(j.brief);
          setMode("llm");
        }
      })
      .catch(() => {});
  }, [snap]);
  return (
    <Card title="Agent brief" hint={mode === "llm" ? "WRITTEN BY LLM · NUMBERS FROM MODELS" : "DETERMINISTIC · FROM MODEL OUTPUT"}>
      <div className="brief">
        {brief.map((p, i) => <p key={i}>{p}</p>)}
      </div>
    </Card>
  );
}

export default function Overview() {
  const snap = useSnapshot();
  if (!snap) return <Skeleton />;

  const worstSite = [...snap.sites].sort((a, b) => b.index - a.index)[0];
  const worstAsset = [...snap.assets].sort((a, b) => b.p90 - a.p90)[0];
  const worstTh = [...snap.thermal].sort((a, b) => b.excursionP14 - a.excursionP14)[0];
  const worstSup = [...snap.supply].sort((a, b) => b.mc.pLate - a.mc.pLate)[0];
  const worstGrid = snap.gridCalls[0];
  const nCrit = snap.actions.filter((a) => a.severity === "critical").length;
  const nSer = snap.actions.filter((a) => a.severity === "serious").length;

  return (
    <>
      <div className="kpis">
        <KPI label="Fleet risk — worst site" value={`${worstSite.index}`} unit="/100" note={`${worstSite.siteId} · ${worstSite.delta30 >= 0 ? "+" : ""}${worstSite.delta30} vs 30 d ago`} />
        <KPI label="Open actions" value={`${snap.actions.length}`} note={`${nCrit} critical · ${nSer} serious`} />
        <KPI label="Highest asset hazard" value={`${(worstAsset.p90 * 100).toFixed(0)}`} unit="%" note={`${worstAsset.id} · P(fail, 90 d)`} />
        <KPI label="Thermal excursion, 14 d" value={`${(worstTh.excursionP14 * 100).toFixed(0)}`} unit="%" note={`${worstTh.siteId} · margin ${worstTh.marginC.toFixed(1)} °C`} />
        <KPI label="Supply — worst P(late)" value={`${(worstSup.mc.pLate * 100).toFixed(0)}`} unit="%" note={worstSup.item.item.slice(0, 26)} />
        <KPI label="Energisation slip (P90)" value={`${worstGrid?.slipMonths ?? 0}`} unit="mo" note={worstGrid ? worstGrid.ask.site : "all on target"} />
      </div>

      <div className="grid2">
        <Card title="Estate risk" hint="COMPOSITE INDEX · HIGHER = WORSE">
          <IndiaMap sites={snap.sites} extra={[{ cityId: "VSK", label: "VSK-01 build" }]} />
          <div className="tbl-wrap" style={{ marginTop: 12 }}>
            <table className="tbl">
              <thead>
                <tr><th>Site</th><th>Load</th><th style={{ minWidth: 160 }}>Risk index</th><th className="num">Δ30d</th><th>Drivers</th></tr>
              </thead>
              <tbody>
                {[...snap.sites].sort((a, b) => b.index - a.index).map((s) => (
                  <tr key={s.siteId}>
                    <td><b>{s.siteId}</b> <span style={{ color: "var(--faint)" }}>{s.name}</span></td>
                    <td className="num">{s.loadMW.toFixed(1)} MW</td>
                    <td><Meter value={s.index} sev={s.severity as Sev} /></td>
                    <td className="num">{s.delta30 >= 0 ? `+${s.delta30}` : s.delta30}</td>
                    <td style={{ whiteSpace: "normal", minWidth: 180 }}>{s.drivers.join(" · ")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        <div style={{ display: "grid", gap: 18 }}>
          <AgentBrief snap={snap} />
          <Card title="Agent activity" hint="LAST 24 H · 3-HOUR TICKS">
            <div className="log">
              {snap.log.map((l, i) => (
                <div className="log-row" key={i}>
                  <span className="t">{fmtIST(l.t)}</span>
                  <span className={`k ${l.kind}`} />
                  <span>{l.text}</span>
                </div>
              ))}
            </div>
          </Card>
        </div>
      </div>

      <Card title="Priority actions" hint="RANKED BY SEVERITY, THEN DUE DATE">
        <div className="actions">
          {snap.actions.slice(0, 9).map((a) => (
            <div className="action" key={a.id}>
              <Chip sev={a.severity as Sev}>{a.severity}</Chip>
              <div className="body">
                <h3>{a.title}</h3>
                <p>{a.detail}</p>
                {a.effect && <span className="fx">{a.effect}</span>}
              </div>
              <span className="due">{a.siteId} · DUE {a.dueDays} D</span>
            </div>
          ))}
        </div>
      </Card>

      <p className="footnote">
        Demo estate with simulated telemetry shaped by Indian operating conditions. Every number above is produced by the
        real model implementations (Weibull survival fits, EWMA anomaly bands, Holt-Winters forecasts, Monte Carlo). See
        the Journey page for the full pipeline.
      </p>
    </>
  );
}
