"use client";

import { useState } from "react";
import { Card } from "../../components/ui";

interface Stage {
  id: string; title: string; sub: string; desc: string; tech: string[];
}

const STAGES: Stage[] = [
  {
    id: "telemetry", title: "1 · Site telemetry", sub: "BMS · DCIM · WEATHER",
    desc: "The journey starts in the plant room. Existing BMS/DCIM points (chiller approach temps, UPS string resistance, transformer dissolved gas, vibration), utility meters and city weather feed the platform — no new sensors required on day one. In this demo the telemetry is simulated, shaped by real Indian conditions: 45 °C pre-monsoon ambients, coastal humidity, water stress.",
    tech: ["Modbus/BACnet via BMS", "DCIM export", "IMD weather", "demo: deterministic simulator"],
  },
  {
    id: "ingest", title: "2 · Ingest & features", sub: "NORMALISE · ENRICH",
    desc: "Raw points become model-ready features: each asset gets a stress-acceleration factor from heat, humidity, load and water quality (AFT convention), an effective age, EWMA-filtered sensor baselines, and fleet history joins. Everything is computed as a pure function of time — no fragile ETL state.",
    tech: ["stress acceleration (AFT)", "effective age", "EWMA baselines", "fleet history"],
  },
  {
    id: "models", title: "3 · Model layer", sub: "FOUR ENGINES",
    desc: "Survival: Weibull fits (censoring-aware MLE) + Kaplan-Meier give every asset a 30/60/90-day failure probability and median residual life. Anomaly: EWMA 3σ bands catch excursions early. Forecast: Holt-Winters projects ambient and load with P10–P90 fans. Schedule: 2,000-draw Monte Carlo turns vendor, port and customs risk into arrival distributions; the grid model turns commissioning-delay risk into 36-month headroom bands.",
    tech: ["Weibull MLE (censored)", "Kaplan–Meier + Greenwood", "EWMA control bands", "Holt-Winters", "Monte Carlo ×2000", "grid headroom model"],
  },
  {
    id: "agent", title: "4 · Agent loop", sub: "PERCEIVE → REASON → ACT",
    desc: "The agent runs the show: every tick it sweeps all model outputs, ranks risks across domains, and applies the operations playbook. For each intervention it computes the expected effect — e.g. P(fail, 90 d): 22% → 8% after overhaul — so every recommendation carries its own justification. With an API key configured, an LLM writes the situation brief; the numbers always come from the models, never the LLM.",
    tech: ["rule playbook", "cross-domain ranking", "quantified expected effect", "optional LLM brief (Claude)"],
  },
  {
    id: "actions", title: "5 · Actions & alerts", sub: "ORDERS · ESCALATION",
    desc: "Reasoning becomes work: overhaul orders with due dates, alternate-sourcing triggers for at-risk POs, transco escalations for energisation slips, pre-monsoon cooling prep. Each action names its site, severity, deadline and expected effect — ready to push into a CMMS or ticketing system.",
    tech: ["prioritised queue", "due dates", "CMMS/ITSM hand-off", "webhooks (roadmap)"],
  },
  {
    id: "human", title: "6 · Human approval", sub: "OPERATORS IN COMMAND",
    desc: "Nothing executes itself: operators approve, amend or reject. Outcomes — the overhaul done, the failure that did or didn't happen, the PO that landed — flow back into fleet history, so the survival fits and risk weights keep learning. That closed loop is the end of the journey and the start of the next one.",
    tech: ["approve/reject", "outcome capture", "model refit loop"],
  },
];

const NODE_W = 148, NODE_H = 66, GAP = 24, X0 = 8, Y0 = 30;

function FlowDiagram({ sel, onSel }: { sel: string; onSel: (id: string) => void }) {
  const xs = STAGES.map((_, i) => X0 + i * (NODE_W + GAP));
  const midY = Y0 + NODE_H / 2;
  return (
    <div style={{ overflowX: "auto" }}>
      <svg viewBox={`0 0 ${X0 * 2 + STAGES.length * NODE_W + (STAGES.length - 1) * GAP} 190`} style={{ minWidth: 900, display: "block" }}>
        {/* forward edges with animated pulses */}
        {xs.slice(0, -1).map((x, i) => {
          const x1 = x + NODE_W, x2 = xs[i + 1];
          return (
            <g key={i}>
              <line className="flow-edge" x1={x1} y1={midY} x2={x2} y2={midY} />
              <line className="flow-pulse" x1={x1} y1={midY} x2={x2} y2={midY} style={{ animationDelay: `${i * 0.4}s` }} />
              <path d={`M${x2 - 5},${midY - 4} L${x2},${midY} L${x2 - 5},${midY + 4}`} fill="none" stroke="var(--faint)" strokeWidth={1.5} />
            </g>
          );
        })}
        {/* feedback edge: human -> models */}
        {(() => {
          const fromX = xs[5] + NODE_W / 2, toX = xs[2] + NODE_W / 2, y1 = Y0 + NODE_H, yLow = 165;
          const d = `M${fromX},${y1} V${yLow} H${toX} V${y1 + 6}`;
          return (
            <g>
              <path className="flow-edge flow-back" d={d} />
              <path className="flow-pulse" d={d} style={{ stroke: "var(--s3)", animationDelay: "1s" }} />
              <path d={`M${toX - 4},${y1 + 11} L${toX},${y1 + 5} L${toX + 4},${y1 + 11}`} fill="none" stroke="var(--s3)" strokeWidth={1.5} />
              <text x={(fromX + toX) / 2} y={yLow - 6} textAnchor="middle" fill="var(--s3)" fontSize={8} fontFamily="var(--font-mono)" letterSpacing={1}>
                OUTCOMES FEED BACK — MODELS KEEP LEARNING
              </text>
            </g>
          );
        })()}
        {/* nodes */}
        {STAGES.map((s, i) => (
          <g key={s.id} className={`flow-node${sel === s.id ? " on" : ""}`} onClick={() => onSel(s.id)}>
            <rect x={xs[i]} y={Y0} width={NODE_W} height={NODE_H} strokeWidth={sel === s.id ? 1.5 : 1} />
            <text x={xs[i] + 12} y={Y0 + 27}>{s.title}</text>
            <text className="sub" x={xs[i] + 12} y={Y0 + 46}>{s.sub}</text>
          </g>
        ))}
      </svg>
    </div>
  );
}

export default function JourneyPage() {
  const [sel, setSel] = useState("models");
  const stage = STAGES.find((s) => s.id === sel)!;
  return (
    <>
      <Card title="The journey — telemetry to approved action" hint="CLICK ANY STAGE">
        <FlowDiagram sel={sel} onSel={setSel} />
        <div className="stagecard" style={{ marginTop: 14 }}>
          <h3>{stage.title.replace(/^\d+ · /, "")}</h3>
          <p>{stage.desc}</p>
          <div className="tech">{stage.tech.map((t) => <span key={t}>{t}</span>)}</div>
        </div>
      </Card>

      <Card title="Run it your way" hint="SAME CODE, THREE DEPLOYMENTS">
        <div className="deploy-grid">
          <div className="deploy">
            <span className="mono">01 · Cloud</span>
            <h3>Managed SaaS</h3>
            <p>Node server on Vercel or any Node host. Full agent mode: set <b>ANTHROPIC_API_KEY</b> and the LLM writes the daily brief. Fastest path for pilots.</p>
            <code>{`npm install && npm run build
npm start   # :3000`}</code>
          </div>
          <div className="deploy">
            <span className="mono">02 · On-prem</span>
            <h3>Docker, inside your DC</h3>
            <p>One container, no external dependencies, air-gap friendly. Operational data never leaves the facility — the deployment DPDP/RBI-conscious tenants ask for.</p>
            <code>{`docker compose up -d
# http://localhost:3000`}</code>
          </div>
          <div className="deploy">
            <span className="mono">03 · Static demo</span>
            <h3>Runs in the browser</h3>
            <p>Because the demo world is a pure function of time, the entire model stack — survival fits, Monte Carlo, forecasts, agent — also runs fully client-side for evaluation, hosted from any static file server.</p>
            <code>{`npm run build:static
# serve ./out`}</code>
          </div>
        </div>
      </Card>

      <Card title="Methods, honestly stated" hint="WHAT IS REAL AND WHAT IS SIMULATED">
        <div className="brief">
          <p>
            The model implementations are real: censoring-aware Weibull maximum-likelihood fitting, Kaplan–Meier with
            Greenwood bands, conditional failure probabilities and median residual life, EWMA anomaly control bands,
            additive Holt-Winters with empirical fans, 2,000-draw Monte Carlo schedule risk, and a deterministic agent
            playbook with quantified expected effects. A self-check suite (parameter recovery, hand-computed cases,
            invariants, determinism) runs with <b>npm run check</b> — 9/9.
          </p>
          <p>
            The estate is a demo: six Indian sites and ~170 assets with simulated telemetry shaped by real operating
            conditions. Connecting a real BMS/DCIM feed replaces the simulator behind the same feature interface;
            everything downstream — models, agent, dashboard — is unchanged. No customer data, logos or live-plant claims
            are used anywhere.
          </p>
        </div>
      </Card>
    </>
  );
}
