"use client";

import { useEffect, useState } from "react";
import { buildSnapshot, type Snapshot } from "../lib/state";

/**
 * Client-side snapshot: computed after mount (so server HTML and first client
 * paint agree), refreshed every 60 s. The world is a pure function of time.
 */
export function useSnapshot(): Snapshot | null {
  const [snap, setSnap] = useState<Snapshot | null>(null);
  useEffect(() => {
    const update = () => setSnap(buildSnapshot(Date.now()));
    update();
    const id = setInterval(update, 60_000);
    return () => clearInterval(id);
  }, []);
  return snap;
}

