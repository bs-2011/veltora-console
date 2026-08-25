// The agent loop: perceive (model outputs) -> reason (playbook rules, ranking,
// expected-effect math) -> act (prioritised actions + a written brief).
// Deterministic by construction; an optional LLM (server mode with
// ANTHROPIC_API_KEY) rewrites the brief, never the numbers.

import type { Snapshot, AssetRisk } from "../state";
import { condFailProb } from "../models/survival";

export type Severity = "critical" | "serious" | "warning" | "info";

export interface Action {
  id: string;
  severity: Severity;
  module: "thermal" | "survival" | "supply" | "power" | "anomaly";
  siteId: string;
  title: string;
  detail: string;
  effect?: string;    // quantified expected effect
  dueDays: number;
}

export interface LogEntry { t: number; text: string; kind: "scan" | "action" | "model" }

const sevRank: Record<Severity, number> = { critical: 0, serious: 1, warning: 2, info: 3 };

export function deriveActions(s: Snapshot): Action[] {
  const out: Action[] = [];

  // 1. Survival: any asset with high 90-day failure probability
  for (const a of s.assets) {
    if (a.p90 < 0.12) continue;
    const sev: Severity = a.p90 >= 0.35 ? "critical" : a.p90 >= 0.2 ? "serious" : "warning";
    // expected effect of an overhaul: stress acceleration drops ~45%
    const after = condFailProb(a.effAge, 90, a.af * 0.55, s.fits[a.cls]);
    out.push({
      id: `act-surv-${a.id}`,
      severity: sev,
      module: "survival",
      siteId: a.siteId,
      title: `Overhaul ${a.id} (${a.clsLabel})`,
      detail: `${a.metric} at ${a.value.toFixed(1)} ${a.unit} vs alarm ${a.alarmAt} ${a.unit}; median residual life ${Math.round(a.mrl)} d.`,
      effect: `P(fail, 90 d): ${(a.p90 * 100).toFixed(0)}% → ${(after * 100).toFixed(0)}% after intervention`,
      dueDays: a.p90 >= 0.35 ? 7 : a.p90 >= 0.2 ? 14 : 30,
    });
  }

  // 2. Fresh anomalies
  for (const an of s.anomalies.slice(0, 6)) {
    out.push({
      id: `act-anom-${an.assetId}-${an.t}`,
      severity: "warning",
      module: "anomaly",
      siteId: an.siteId,
      title: `Inspect ${an.assetId} — sensor excursion`,
      detail: an.msg,
      dueDays: 3,
    });
  }

  // 3. Thermal: sites with high 14-day excursion probability
  for (const th of s.thermal) {
    if (th.excursionP14 < 0.25) continue;
    out.push({
      id: `act-th-${th.siteId}`,
      severity: th.excursionP14 >= 0.5 ? "serious" : "warning",
      module: "thermal",
      siteId: th.siteId,
      title: `Pre-stage cooling headroom at ${th.siteId}`,
      detail: `P(approach-temp excursion within 14 d) = ${(th.excursionP14 * 100).toFixed(0)}%; margin ${th.marginC.toFixed(1)} °C. Clean condenser circuits, verify tower fill, brief night shift.`,
      dueDays: 7,
    });
  }

  // 4. Supply: P90 arrival past need-by
  for (const sc of s.supply) {
    if (sc.mc.pLate < 0.3) continue;
    out.push({
      id: `act-sup-${sc.item.id}`,
      severity: sc.mc.pLate >= 0.6 ? "critical" : "serious",
      module: "supply",
      siteId: sc.item.project.split(" ")[0],
      title: `Re-plan ${sc.item.item}`,
      detail: `P(miss need-by) ${(sc.mc.pLate * 100).toFixed(0)}%; P90 lands ${Math.max(0, Math.round(sc.mc.slipP90Days))} d late (${sc.item.vendor}, ${sc.item.origin}). Trigger alternates / advance QC slot / book vessel space.`,
      dueDays: 10,
    });
  }

  // 5. Power: energisation slips
  for (const call of s.gridCalls) {
    if (call.slipMonths <= 0) continue;
    out.push({
      id: `act-pow-${call.ask.id}`,
      severity: call.slipMonths >= 5 ? "serious" : "warning",
      module: "power",
      siteId: call.ask.site.split(" ")[0],
      title: `Energisation risk: ${call.ask.site}`,
      detail: `${call.ask.askMW} MW ask in ${call.ask.state}: P90 window slips ${call.slipMonths} mo past target (month ${call.ask.targetMonth} → ${call.p90Month}). Escalate with transco; evaluate interim open-access.`,
      dueDays: 21,
    });
  }

  out.sort((a, b) => sevRank[a.severity] - sevRank[b.severity] || a.dueDays - b.dueDays);
  return out;
}

/** Deterministic daily brief — the agent's situation report, written from the numbers. */
export function writeBrief(s: Snapshot, actions: Action[]): string[] {
  const critical = actions.filter((a) => a.severity === "critical");
  const serious = actions.filter((a) => a.severity === "serious");
  const worstSite = [...s.sites].sort((a, b) => b.index - a.index)[0];
  const bestSite = [...s.sites].sort((a, b) => a.index - b.index)[0];
  const topSupply = [...s.supply].sort((a, b) => b.mc.pLate - a.mc.pLate)[0];
  const worstTh = [...s.thermal].sort((a, b) => b.excursionP14 - a.excursionP14)[0];

  const p: string[] = [];
  p.push(
    `Fleet position: ${s.assets.length} assets across ${s.sites.length} sites; ` +
    `${critical.length} critical and ${serious.length} serious items on the board. ` +
    `${worstSite.siteId} carries the highest composite risk (${worstSite.index}/100, ${worstSite.delta30 >= 0 ? "up" : "down"} ${Math.abs(worstSite.delta30)} vs 30 d ago); ` +
    `${bestSite.siteId} is cleanest at ${bestSite.index}/100.`
  );
  if (critical.length + serious.length > 0) {
    const lead = critical[0] ?? serious[0];
    p.push(`Lead item: ${lead.title}. ${lead.detail}${lead.effect ? " " + lead.effect + "." : ""} Due inside ${lead.dueDays} days.`);
  }
  if (worstTh && worstTh.excursionP14 >= 0.25) {
    p.push(
      `Thermal: ${worstTh.siteId} runs ${worstTh.marginC.toFixed(1)} °C of approach margin with a ${(worstTh.excursionP14 * 100).toFixed(0)}% excursion probability in the next fortnight — pre-monsoon wet-bulb is the driver; pre-stage cooling maintenance before the window closes.`
    );
  }
  if (topSupply && topSupply.mc.pLate >= 0.3) {
    p.push(
      `Supply chain: ${topSupply.item.item} for ${topSupply.item.project} shows ${(topSupply.mc.pLate * 100).toFixed(0)}% probability of missing need-by; P90 arrival runs ${Math.max(0, Math.round(topSupply.mc.slipP90Days))} d late. Alternate sourcing and vessel rebooking are queued for approval.`
    );
  }
  const slipped = s.gridCalls.filter((c) => c.slipMonths > 0);
  if (slipped.length) {
    p.push(
      `Power: ${slipped.length} energisation ask${slipped.length > 1 ? "s" : ""} carry P90 slip — worst is ${slipped[0].ask.site} at +${slipped[0].slipMonths} mo. Transmission-commissioning delay remains the binding constraint; escalation drafted.`
    );
  }
  p.push(`All figures recomputed at ${new Date(s.asOf).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", hour12: false })} IST from live model runs. Demo estate; telemetry simulated.`);
  return p;
}

/** A rolling, deterministic activity log for the last 24 h of agent ticks. */
export function agentLog(s: Snapshot, actions: Action[]): LogEntry[] {
  const out: LogEntry[] = [];
  const HOUR = 3_600_000;
  const tick0 = Math.floor(s.asOf / (3 * HOUR)) * 3 * HOUR;
  for (let i = 0; i < 8; i++) {
    const t = tick0 - i * 3 * HOUR;
    const flags = Math.max(0, actions.length - i);
    out.push({ t, kind: "scan", text: `Swept ${s.assets.length} assets, ${s.supply.length} POs, ${s.gridCalls.length} grid asks — ${flags} open item${flags === 1 ? "" : "s"}` });
    if (i === 0 && actions[0]) out.push({ t: t + 8 * 60_000, kind: "action", text: `Raised: ${actions[0].title}` });
    if (i === 2 && actions[1]) out.push({ t: t + 22 * 60_000, kind: "action", text: `Raised: ${actions[1].title}` });
    if (i === 4) out.push({ t: t + 40 * 60_000, kind: "model", text: `Refit Weibull models on fleet history (${Object.keys(s.fits).length} classes) — parameters stable` });
  }
  return out.sort((a, b) => b.t - a.t).slice(0, 12);
}
