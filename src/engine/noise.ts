// Deterministic noise. Everything in the world is grown from seeds, so the same seed always gives the same tree.

export function rng(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashString(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

function hash3(x: number, y: number, z: number): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const clamp = (v: number, lo = 0, hi = 1) => (v < lo ? lo : v > hi ? hi : v);
export const smoothstep = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** Value noise in [0, 1]. `period` makes it tile, which the detail texture needs. */
export function noise3(x: number, y: number, z: number, period = 0): number {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const u = fade(x - xi), v = fade(y - yi), w = fade(z - zi);
  const p = (n: number) => (period ? ((n % period) + period) % period : n);
  const x0 = p(xi), x1 = p(xi + 1), y0 = p(yi), y1 = p(yi + 1), z0 = p(zi), z1 = p(zi + 1);
  return lerp(
    lerp(lerp(hash3(x0, y0, z0), hash3(x1, y0, z0), u), lerp(hash3(x0, y1, z0), hash3(x1, y1, z0), u), v),
    lerp(lerp(hash3(x0, y0, z1), hash3(x1, y0, z1), u), lerp(hash3(x0, y1, z1), hash3(x1, y1, z1), u), v),
    w,
  );
}

export function fbm(x: number, y: number, z: number, octaves = 4, period = 0): number {
  let sum = 0, amp = 0.5, total = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * noise3(x, y, z + i * 17, period);
    total += amp;
    amp *= 0.5;
    x *= 2; y *= 2; z *= 2;
    period *= 2;
  }
  return sum / total;
}
