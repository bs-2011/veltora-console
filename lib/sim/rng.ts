// Deterministic randomness: every number in the demo derives from (key, index),
// so server, client and static builds all compute the identical world.

export function hashStr(s: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Uniform in [0,1), stable for a given key+index. */
export function u(key: string, i: number): number {
  return mulberry32(hashStr(key) ^ Math.imul(i + 1, 2654435761))();
}

/** Standard normal via Box-Muller, stable for key+index. */
export function gauss(key: string, i: number): number {
  const a = Math.max(u(key + ":a", i), 1e-12);
  const b = u(key + ":b", i);
  return Math.sqrt(-2 * Math.log(a)) * Math.cos(2 * Math.PI * b);
}

/** Smooth 1D value noise in [-1,1] with period `period` steps. */
export function smoothNoise(key: string, t: number, period: number): number {
  const x = t / period;
  const i0 = Math.floor(x), f = x - i0;
  const s = f * f * (3 - 2 * f);
  const a = u(key, i0) * 2 - 1;
  const b = u(key, i0 + 1) * 2 - 1;
  return a + (b - a) * s;
}
