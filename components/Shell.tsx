"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

const NAV = [
  { href: "/", label: "Overview" },
  { href: "/assets", label: "Assets · Survival" },
  { href: "/thermal", label: "Thermal" },
  { href: "/power", label: "Power · Grid" },
  { href: "/supply", label: "Supply Chain" },
  { href: "/journey", label: "Journey" },
];

function ISTClock() {
  const [now, setNow] = useState<string>("");
  useEffect(() => {
    const f = () =>
      setNow(
        new Date().toLocaleString("en-IN", {
          timeZone: "Asia/Kolkata",
          hour: "2-digit", minute: "2-digit", second: "2-digit",
          day: "2-digit", month: "short", hour12: false,
        }) + " IST"
      );
    f();
    const id = setInterval(f, 1000);
    return () => clearInterval(id);
  }, []);
  return <span className="mono">{now}</span>;
}

export function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  return (
    <>
      <div className="topbar">
        <div className="wrap topbar-in">
          <Link className="wordmark" href="/">
            <b>VELTORA</b>
            <span className="sub">CONSOLE</span>
          </Link>
          <span className="badge-demo">DEMO ESTATE · SIMULATED TELEMETRY</span>
          <div className="status mono">
            <span><span className="dot" />AGENT LIVE</span>
            <ISTClock />
          </div>
        </div>
      </div>
      <nav className="navrow">
        <div className="wrap navrow-in">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} className={`navlink${path === n.href ? " active" : ""}`}>
              {n.label}
            </Link>
          ))}
        </div>
      </nav>
      <main className="wrap">{children}</main>
    </>
  );
}
