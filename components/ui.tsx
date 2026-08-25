"use client";

import type { ReactNode } from "react";

export function Skeleton() {
  return <div className="skeleton card">Computing model snapshot…</div>;
}

export function Card({ title, hint, children, right }: { title: string; hint?: string; children: ReactNode; right?: ReactNode }) {
  return (
    <section className="card">
      <div className="card-h">
        <h2>{title}</h2>
        {right ?? (hint ? <span className="hint mono">{hint}</span> : null)}
      </div>
      <div className="card-b">{children}</div>
    </section>
  );
}

export function KPI({ label, value, unit, note }: { label: string; value: string; unit?: string; note?: string }) {
  return (
    <div className="kpi">
      <span className="label mono">{label}</span>
      <span className="value">
        {value}
        {unit ? <small> {unit}</small> : null}
      </span>
      {note ? <span className="note">{note}</span> : null}
    </div>
  );
}

export type Sev = "critical" | "serious" | "warning" | "good" | "info";

export function Chip({ sev, children }: { sev: Sev; children: ReactNode }) {
  return <span className={`chip ${sev}`}>{children}</span>;
}

const SEV_COLOR: Record<Sev, string> = {
  critical: "var(--critical)", serious: "var(--serious)", warning: "var(--warning)", good: "var(--good)", info: "var(--good)",
};

/** Severity meter: colored fill on a lighter track, value text always beside it. */
export function Meter({ value, max = 100, sev, fmt }: { value: number; max?: number; sev: Sev; fmt?: (v: number) => string }) {
  const pct = Math.max(0, Math.min(100, (value / max) * 100));
  return (
    <span className="meter">
      <span className="track">
        <span className="fill" style={{ width: `${pct}%`, background: SEV_COLOR[sev] }} />
      </span>
      <span className="val">{fmt ? fmt(value) : Math.round(value)}</span>
    </span>
  );
}

/** Accessible table twin for a chart. */
export function TableView({ head, rows }: { head: string[]; rows: (string | number)[][] }) {
  return (
    <details className="tblview">
      <summary>View as table</summary>
      <div className="tbl-wrap">
        <table className="tbl">
          <thead>
            <tr>{head.map((h, i) => <th key={i} className={i > 0 ? "num" : undefined}>{h}</th>)}</tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>{r.map((c, j) => <td key={j} className={j > 0 ? "num" : undefined}>{c}</td>)}</tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}
