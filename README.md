# Sanket Console

Predictive-intelligence console for data-centre infrastructure, tuned for Indian
operating conditions. An AI agent sweeps four model engines — survival analysis,
anomaly detection, forecasting and Monte Carlo schedule risk — and turns them
into prioritised, quantified actions on a live dashboard.

**Demo estate.** Six Indian sites, ~170 assets, simulated telemetry shaped by
real conditions (45 °C pre-monsoon ambients, monsoon humidity, water stress,
128-week transformer lead times, transmission-commissioning delays). The model
implementations are real; only the telemetry is synthetic. The whole world is a
pure function of time — no database, identical output in every deployment.

## What's inside

| Layer | Implementation |
|---|---|
| Survival | Weibull MLE with right-censoring (profile likelihood), Kaplan–Meier + Greenwood bands, conditional 30/60/90-day failure probabilities, median residual life, AFT stress acceleration (heat/humidity/load/water) |
| Anomaly | EWMA mean/variance control bands (3σ), spike-robust update |
| Forecast | Additive Holt-Winters (level/trend/season) with empirical P10–P90 fans |
| Supply chain | 2,000-draw deterministic Monte Carlo: vendor slip (lognormal) × port-congestion events × customs dwell → arrival CDF, P(miss need-by) |
| Power/grid | 36-month substation headroom outlook with commissioning-delay bands; energisation P50/P90 calls per expansion ask |
| Agent | Perceive → reason → act loop over all model output; playbook rules; quantified expected effect (e.g. P(fail, 90 d) 22% → 8% after overhaul); deterministic situation brief; optional LLM rewrite (Anthropic API, server mode) — the LLM never produces numbers |
| Dashboard | Overview (risk map + agent feed), Assets/Survival, Thermal, Power/Grid, Supply Chain, and a Journey page with the start-to-end flow diagram |

Verify the maths: `npm run check` — 9 self-checks (parameter recovery,
hand-computed estimators, invariants, determinism).

## Run it

**Local dev**

```bash
npm install
npm run dev            # http://localhost:3000
```

**Cloud / server (full agent mode)**

```bash
npm run build && npm start
# optional LLM brief:
export ANTHROPIC_API_KEY=sk-ant-...
```

**On-prem (Docker, air-gap friendly)**

```bash
docker compose up -d   # http://localhost:3000
```

Operational data never leaves the facility — the deployment DPDP/RBI-conscious
tenants ask for.

**Static demo (runs entirely in the browser)**

```bash
npm run build:static   # exports ./out — serve from any static host
```

## Connecting real telemetry

The simulator sits behind the same interface the models consume
(`lib/sim/engine.ts`): replace `sensorValue`/`sensorSeries`/`fleetHistory` with
your BMS/DCIM feed and history, and everything downstream — models, agent,
dashboard — is unchanged.

---

Part of Sanket (संकेत — the signal) — predictive intelligence for critical infrastructure.
Marketing site: https://bs-2011.github.io/sanket-india/
