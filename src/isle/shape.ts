// The lie of an island: pure numbers from its file, so tests, the lake's silhouettes and the real ground all agree.
import type { Isle } from '../../shared/isle.ts';
import { fbm, lerp, noise3, rng, smoothstep as ease } from '../engine/noise.ts';

export type P2 = [x: number, z: number];
export type P3 = [x: number, y: number, z: number];

/** A piece of floating land. */
export interface Chunk { x: number; z: number; r: number; y: number; deep: number; rim(angle: number): number }
export interface Fall { path: P3[]; width: number; across: P3 }

export interface Shape {
  /** Half-width of the square this land needs. */
  half: number;
  height(x: number, z: number): number;
  /** Surface of a pool that sits above the lake, or null. */
  pool(x: number, z: number): number | null;
  /** Worn ways, each a line on the ground. */
  paths: P2[][];
  /** Where a boat comes in: a point on the water and the way inland. */
  approach: { from: P2; dir: P2 };
  /** Where the one big tree stands. */
  heart: P2;
  /** Trees may stand in water this deep. */
  wade: number;
  /** Kept clear for boats. */
  lane(x: number, z: number): boolean;
  /** Left without trees, so there is something to see through. */
  open(x: number, z: number): boolean;
  falls: Fall[];
  chunks: Chunk[];
  /** Loose sea stacks and headlands: x, z, radius, height. */
  stacks: [number, number, number, number][];
  /** A rock arch over the way in. */
  arch: { x: number; z: number; span: number; rise: number } | null;
}

export const DEEP = -6;
const TAU = Math.PI * 2;
const none = () => null;
const never = () => false;

export function makeShape(isle: Isle): Shape {
  const s = (isle.seed % 9973) * 1.37 + 3, S = isle.land.size, H = isle.land.height;
  /** Slow noise round a circle, 0 to 1. */
  const around = (x: number, z: number, freq: number, salt: number) => { const r = Math.hypot(x, z) || 1; return fbm((x / r) * freq + s, (z / r) * freq, salt, 3); };
  const roll = (x: number, z: number) => fbm(x * 0.085 + s, z * 0.085, 7, 3) - 0.5;
  /** Metres in from the shore to a height: sand on one side, cliff on the other. */
  const beach = (e: number) => (e < 0 ? Math.max(DEEP, e * 0.34) : 1.25 * ease(0, 8, e) + 0.04 * Math.min(e, 8));
  const cliff = (e: number, tall: number) => (e < 0 ? Math.max(DEEP, e * 2.4) : tall * ease(0, 1.5, e) * (0.86 + 0.14 * ease(1.5, 7, e)));
  const base: Pick<Shape, 'pool' | 'lane' | 'open' | 'falls' | 'chunks' | 'stacks' | 'arch' | 'wade'> = { pool: none, lane: never, open: never, falls: [], chunks: [], stacks: [], arch: null, wade: 0 };
  const south = { from: [0, S * 1.5] as P2, dir: [0, -1] as P2 };
  const R = rng(isle.seed + 17);

  switch (isle.land.shape) {
    case 'round': {
      const hx = -S * 0.2, hz = -S * 0.26, tall = H * 1.25 + 1.2;
      const height = (x: number, z: number) => {
        const r = Math.hypot(x, z), e = S * (0.78 + 0.36 * around(x, z, 1.3, 1)) - r;
        const rocky = ease(0.42, 0.56, around(x, z, 1.8, 9)) * ease(0.3, 0.8, 1 - z / (r || 1));
        const low = lerp(beach(e), cliff(e, 2.4 + H * 0.16), rocky);
        const d = Math.hypot(x - hx, z - hz) / (S * 0.8), up = Math.pow(1 - ease(0, 1, d + (roll(x, z) * 0.35)), 1.35);
        return low + (tall * up + roll(x, z) * 1.5) * ease(1, 9, e);
      };
      return { ...base, half: S * 1.2 + 8, height, paths: [[[0, S * 0.98], [S * 0.12, S * 0.6], [S * 0.02, S * 0.24], [-S * 0.16, S * 0.02], [hx * 0.9, hz + 3]]], approach: south, heart: [hx, hz], stacks: ring(R, 4, S * 1.06, 1.4, 1.5 + H * 0.12) };
    }

    case 'ring': {
      const mid = S * 0.74, gap = 4.6, ix = -S * 0.13, iz = -S * 0.12, ir = Math.max(3.4, S * 0.15);
      const height = (x: number, z: number) => {
        const r = Math.hypot(x, z), w = S * (0.11 + 0.13 * around(x, z, 1.7, 4)) + S * 0.05 * ease(0.2, -0.6, z / S), e = w - Math.abs(r - mid - S * 0.12 * (around(x, z, 1.1, 2) - 0.5));
        const inside = r < mid, back = ease(-0.35, 0.95, -z / (r || 1));
        let y = e < 0 ? (inside ? Math.max(-2.3 + roll(x, z) * 0.7, e * 0.42) : Math.max(DEEP, e * 0.9)) : inside ? beach(e) : cliff(e, 1.6 + 1.6 * back);
        y += ease(0.5, w * 0.95, e) * (H * 1.5 * back * back * (0.5 + 1.0 * around(x, z, 3.1, 6)) + 0.5 + roll(x, z));
        const door = z > 0 ? 1 - ease(gap, gap + 2.6, Math.abs(x)) : 0;
        y = lerp(y, Math.min(y, -2.4), door);
        const f = ir * (0.85 + 0.3 * noise3(x * 0.3 + s, z * 0.3, 3)) - Math.hypot(x - ix, z - iz);
        return Math.max(y, f < 0 ? Math.max(-2.6, f * 0.55) : 1.5 * ease(0, ir * 0.7, f));
      };
      const east = Array.from({ length: 13 }, (_, i): P2 => { const a = 1.12 - i * 0.24; return [Math.cos(a) * mid, Math.sin(a) * mid]; });
      return { ...base, half: S * 1.2 + 8, height, paths: [east], approach: { from: [S * 0.1, S * 0.3], dir: norm(0.93, 0.36) }, heart: [ix, iz], lane: (x, z) => Math.abs(x) < 5 && z > S * 0.35, open: (_x, z) => z > S * 0.22, arch: { x: 0, z: mid, span: gap + 2.6, rise: 8.4 + H * 0.2 } };
    }

    case 'spire': {
      const wide = S * (0.42 + 0.0022 * H), neck = Math.max(2.8, S * 0.085), top = 15 + H * 0.95, run = wide - neck, flat = 0.6;
      const steep = 1.3, pitch = Math.min(11, Math.max(4.4, ((1.75 / flat) * steep * top) / run)), start = Math.PI / 2;
      // It leans as it climbs, so no two sides look the same.
      const lx = S * 0.17, lz = -S * 0.06, bz = -S * 0.1, cx = lx, cz = bz + lz, midX = (u: number) => lx * Math.pow(u / top, 1.6), midZ = (u: number) => bz + lz * Math.pow(u / top, 1.6);
      const cone = (r: number) => top * Math.pow(1 - Math.min(1, Math.max(0, (r - neck) / run)), steep);
      const height = (x: number, z: number) => {
        const r = Math.hypot(x, z), e = S * (0.8 + 0.34 * around(x, z, 1.5, 1)) - r;
        const ground = lerp(beach(e), cliff(e, 2.2), ease(0.5, 0.62, around(x, z, 2.2, 5)) * ease(0.3, 0.8, 1 - z / (r || 1))) + roll(x, z) * 0.9 * ease(2, 8, e);
        const rough = 1 + 0.16 * (fbm(x * 0.11 + s, z * 0.11, 12, 2) - 0.5);
        let u = cone(Math.hypot(x, z - bz) * rough), dx = 0, dz = 0;
        for (let i = 0; i < 3; i++) { dx = x - midX(u); dz = z - midZ(u); u = lerp(u, cone(Math.hypot(dx, dz) * rough), 0.8); }
        if (u <= 0.02) return ground;
        const turn = (((Math.atan2(dz, dx) - start) / TAU) % 1 + 1) % 1, f0 = u / pitch - turn, k = Math.floor(f0), f = f0 - k;
        const y = pitch * (k + turn + (f < flat ? f * 0.05 : lerp(flat * 0.05, 1, ease(flat, 1, f))));
        return Math.max(ground, Math.min(top + roll(x, z) * 0.3, y));
      };
      // The ledge a climber follows, found by walking the spiral outward to in.
      const climb: P2[] = [];
      for (let y = 0.6; y < top; y += pitch / 14) { const turn = (y / pitch) % 1, a = start + turn * TAU, u = Math.min(top, y + pitch * flat * 0.45), r = neck + run * (1 - Math.pow(u / top, 1 / steep)); climb.push([midX(u) + Math.cos(a) * r, midZ(u) + Math.sin(a) * r]); }
      return { ...base, half: S * 1.2 + 8, height, paths: [[[0, S], [0, bz + wide * 0.96]], climb], approach: south, heart: [cx, cz], stacks: ring(R, 5, S * 1.08, 1.6, 3 + H * 0.16) };
    }

    case 'scatter': {
      const lane = (z: number) => Math.sin(z * 0.075 + s) * S * 0.2 + S * 0.16, bits: [number, number, number, number][] = [[-S * 0.24, -S * 0.02, Math.max(5, S * 0.2), 1.5 + H * 0.45]];
      for (let i = 0; i < 260 && bits.length < 6 + S * 0.13; i++) {
        const a = R() * TAU, d = S * Math.sqrt(0.06 + 0.94 * R()), x = Math.cos(a) * d, z = Math.sin(a) * d, r = 2 + R() * R() * S * 0.15;
        if (Math.abs(x - lane(z)) < r + 4.4 || bits.some((b) => Math.hypot(b[0] - x, b[1] - z) < b[2] + r + 4.2)) continue;
        bits.push([x, z, r, 0.7 + R() * R() * H * 0.95]);
      }
      const pillars: Shape['stacks'] = [];
      for (let i = 0; i < 90 && pillars.length < 5; i++) { const a = R() * TAU, d = S * (0.55 + 0.55 * R()), x = Math.cos(a) * d, z = Math.sin(a) * d; if (Math.abs(x - lane(z)) > 6 && !bits.some((b) => Math.hypot(b[0] - x, b[1] - z) < b[2] + 3) && !pillars.some((p) => Math.hypot(p[0] - x, p[1] - z) < 9)) pillars.push([x, z, 1.3 + R() * 1.1, 3 + R() * (3 + H * 0.6)]); }
      const height = (x: number, z: number) => {
        const n = fbm(x * 0.16 + s, z * 0.16, 5, 3), out = Math.hypot(x, z) - S * 1.02;
        let y = -1.75 + (n - 0.5) * 1.5 - Math.max(0, out) * 0.35;
        for (const [bx, bz, r, tall] of bits) { const e = r * (0.78 + 0.5 * n) - Math.hypot(x - bx, z - bz); if (e > -3) y = Math.max(y, e < 0 ? Math.max(-2.4, e * 0.75) : 0.55 * ease(0, 1.4, e) + tall * ease(0.4, r * 0.62, e)); }
        return Math.max(DEEP, y);
      };
      const [bx, bz, br] = bits[0]!;
      return { ...base, half: S * 1.25 + 8, height, paths: [], approach: { from: [lane(S * 0.1), S * 0.1], dir: norm(bx - lane(S * 0.1), bz + br * 0.4 - S * 0.1) }, heart: [bx, bz], wade: 1.9, stacks: pillars, lane: (x, z) => Math.abs(x - lane(z)) < 3.6 };
    }

    case 'crescent': {
      const oz = -S * 0.02, iz = S * 0.44, ir = S * 0.84;
      const height = (x: number, z: number) => {
        const n = around(x, z - oz, 1.6, 3) - 0.5, outer = S * (1 + 0.16 * n) - Math.hypot(x, z - oz), inner = Math.hypot(x, z - iz) - ir * (1 + 0.1 * n), turn = Math.atan2(x, -(z - oz)) / Math.PI, north = Math.exp(-Math.pow((turn + 0.16) * (turn < -0.16 ? 3.0 : 1.9), 2)) * (0.86 + 0.5 * n);
        const e = Math.min(outer, inner);
        if (e < 0) return inner < outer ? Math.max(-3.2 - Math.max(0, -outer), inner * 0.2) : Math.max(DEEP, outer * 2.2);
        // It rises slowly from the cove and breaks at the back, like a wave.
        const rise = Math.pow(Math.min(1, Math.max(0, inner) / (S * 0.5)), 2.1);
        return beach(inner) + (rise * (H * 2.1 + 6) * (0.1 + 0.9 * north) + roll(x, z) * 1.3 * ease(3, 10, inner)) * ease(-0.2, 1.7, outer);
      };
      const tips: Shape['stacks'] = [];
      for (const side of [-1, 1]) for (let i = 0; i < 3; i++) { const a = Math.PI / 2 - side * (0.93 - i * 0.15), r = S * 0.99; tips.push([Math.cos(a) * r, oz + Math.sin(a) * r, 2.3 - i * 0.55, 1.7 - i * 0.5 + R() * 0.8]); }
      return { ...base, half: S * 1.2 + 8, height, paths: [[[0, -S * 0.41], [S * 0.3, -S * 0.42], [S * 0.56, -S * 0.36], [S * 0.68, -S * 0.46], [S * 0.6, -S * 0.62], [S * 0.36, -S * 0.78], [S * 0.06, -S * 0.86], [-S * 0.2, -S * 0.82], [-S * 0.32, -S * 0.7]]], approach: { from: [0, S * 0.7], dir: [0, -1] }, heart: [-S * 0.36, -S * 0.62], stacks: tips };
    }

    case 'terrace': {
      const steps = Math.round(Math.min(7, Math.max(3, S / 6.5))), T = Math.max(0.9, (H * 1.2 + 3) / steps), wall = 0.17, low = 1.05;
      const tier = (x: number, z: number) => { const r = Math.hypot(x, z + S * 0.06) / (S * (0.86 + 0.3 * around(x, z, 1.4, 1))); return (1 - r) * (steps + 0.6) + (fbm(x * 0.09 + s, z * 0.09, 4, 2) - 0.5) * 0.9; };
      const way = (z: number) => Math.sin(z * 0.16) * 1.6, ramp = (x: number, z: number) => (z > -S * 0.04 ? 1 - ease(1.1, 2.3, Math.abs(x - way(z))) : 0);
      const wet = (x: number, z: number, k: number) => ease(0.47, 0.52, noise3(x * 0.07 + s, z * 0.07, k * 3.1 + 5) + (Math.abs(x) > 4 ? 0.06 : -0.2));
      const height = (x: number, z: number) => {
        const q = tier(x, z);
        if (q < 0) return Math.max(DEEP, q * 6);
        const k = Math.floor(q), f = q - k, path = ramp(x, z);
        if (k === 0) return 0.05 + (low - 0.05) * ease(0, 0.8, f);
        if (k >= steps) return low + T * (steps - 1 + ease(0, wall, q - steps));
        const pool = wet(x, z, k), lip = Math.max(0, 1 - Math.abs(f - wall - 0.08) / 0.10), flat = low + T * (k - 1 + ease(0, wall, f)) + 0.32 * lip - 0.42 * pool * ease(wall + 0.13, wall + 0.24, f) * (1 - ease(0.92, 0.99, f));
        return lerp(flat, low + T * (q - 1), path);
      };
      const pool = (x: number, z: number) => {
        const q = tier(x, z), k = Math.floor(q), f = q - k;
        if (k < 1 || k >= steps || f < wall + 0.15 || f > 0.985 || ramp(x, z) > 0.02 || wet(x, z, k) < 0.5) return null;
        return low + T * k - 0.05;
      };
      const falls: Fall[] = [];
      for (let i = 0; i < 9; i++) {
        // Walk inward along a ray and spill wherever one pool meets the edge above another.
        const a = i * 2.39996 + 0.5, dx = Math.cos(a), dz = Math.sin(a);
        for (let r = S * 1.05, last = -9; r > S * 0.12; r -= 0.12) {
          const q = Math.floor(tier(dx * r, dz * r));
          if (q > last && last >= 0 && q >= 1 && q < steps) { const up = pool(dx * (r - 2.1), dz * (r - 2.1)); if (up !== null) { const y0 = up + 0.07, lo = Math.max(0, height(dx * (r + 0.9), dz * (r + 0.9)), pool(dx * (r + 1.4), dz * (r + 1.4)) ?? 0), edge = (k: number, y: number): P3 => [dx * (r + k), y, dz * (r + k)]; falls.push({ path: [edge(-1.9, y0), edge(-1.1, y0 + 0.14), edge(-0.35, y0 + 0.02), edge(0.05, lerp(y0, lo, 0.5)), edge(0.3, lo - 0.05)], width: 0.9 + (i % 3) * 0.5, across: [-dz, 0, dx] }); break; } }
          last = q;
        }
      }
      return { ...base, half: S * 1.2 + 8, height, pool, paths: [Array.from({ length: 9 }, (_, i): P2 => { const z = S * (0.98 - i * 0.125); return [way(z), z]; })], approach: south, heart: [0, -S * 0.08], falls };
    }

    case 'cloud': {
      const lift = 9 + H * 0.3, chunk = (x: number, z: number, r: number, y: number, deep: number, salt: number): Chunk => ({ x, z, r, y, deep, rim: (a) => r * (0.84 + 0.34 * around(Math.cos(a), Math.sin(a), 1.9, salt)) }), main = chunk(0, -S * 0.06, S * 0.52, lift, S * 0.42 + 4, 1), chunks = [main];
      for (let i = 0; i < 90 && chunks.length < 6 + S * 0.05; i++) {
        const a = -0.35 - R() * 3.3, r = S * (0.12 + 0.13 * R()), d = main.r + r + 3 + R() * S * 0.2, x = Math.cos(a) * d, z = main.z + Math.sin(a) * d;
        if (chunks.some((c) => Math.hypot(c.x - x, c.z - z) < c.r + r + 2.5)) continue;
        chunks.push(chunk(x, z, r, lift + (R() - 0.35) * (3 + H * 0.35), r * (1.3 + R()), i + 2));
      }
      const rim = (c: Chunk, x: number, z: number) => { const d = Math.hypot(x - c.x, z - c.z); return d > c.r * 1.2 ? c.r * 1.2 - d : c.rim(Math.atan2(z - c.z, x - c.x)) - d; };
      const spring: P2 = [main.r * 0.28, main.z + main.r * 0.18], mouth = 0.16, flow: P2 = [Math.cos(mouth), Math.sin(mouth)];
      const brook = (x: number, z: number) => { const dx = x - spring[0], dz = z - spring[1], t = Math.max(0, dx * flow[0] + dz * flow[1]), off = Math.hypot(dx - flow[0] * t, dz - flow[1] * t) + Math.sin(t * 0.7) * 0.25; return Math.max(1 - ease(1.6, 3.1, Math.hypot(dx, dz)), 1 - ease(0.7, 1.7, off)); };
      const top = (c: Chunk, x: number, z: number, e: number) => {
        const d = Math.hypot(x - c.x, z - c.z) / c.r, up = c === main ? H * 0.5 * Math.pow(1 - ease(0, 0.8, Math.hypot(x + c.r * 0.3, z - c.z + c.r * 0.35) / c.r), 1.3) : 0.6 * (1 - d * d);
        const y = c.y + up + roll(x, z) * 1.1 - 0.7 * (1 - ease(0, 1.6, e));
        return c === main ? lerp(y, c.y - 0.55, brook(x, z)) : y;
      };
      const height = (x: number, z: number) => { for (const c of chunks) { const e = rim(c, x, z); if (e > 0) return top(c, x, z, e); } return DEEP; };
      const pool = (x: number, z: number) => (rim(main, x, z) > 0 && brook(x, z) > 0.35 ? main.y - 0.12 : null);
      const falls: Fall[] = [];
      const drop = (c: Chunk, a: number, width: number, y0: number) => {
        const dx = Math.cos(a), dz = Math.sin(a);
        let r = c.r * 1.3;
        while (rim(c, c.x + dx * r, c.z + dz * r) < 0) r -= 0.1;
        const at = (out: number, y: number): P3 => [c.x + dx * (r + out), y, c.z + dz * (r + out)];
        falls.push({ path: [at(-1.6, y0), at(-0.2, y0 + 0.02), at(0.7, y0 - 0.5), at(1.3, y0 - 2.4), at(1.7, y0 - 5.5), at(1.9, y0 - 9.5), at(2, y0 - 14)], width, across: [-dz, 0, dx] });
      };
      // The brook leaves the main land where a ray from its centre meets the brook.
      let q: P2 = spring;
      while (rim(main, q[0], q[1]) > 0) q = [q[0] + flow[0] * 0.1, q[1] + flow[1] * 0.1];
      drop(main, Math.atan2(q[1] - main.z, q[0] - main.x), 2.4, main.y - 0.1);
      const half = Math.max(...chunks.map((c) => Math.max(Math.abs(c.x), Math.abs(c.z)) + c.r * 1.2)) + 9;
      return { ...base, half, height, pool, paths: [[[-main.r * 0.55, main.z + main.r * 0.8], [-main.r * 0.42, main.z + main.r * 0.4], [-main.r * 0.32, main.z]]], approach: { from: [-main.r * 0.75, main.z + main.r + 7], dir: [0, -1] }, heart: [-main.r * 0.3, main.z - main.r * 0.35], falls, chunks };
    }
  }
}

const norm = (x: number, z: number): P2 => { const l = Math.hypot(x, z) || 1; return [x / l, z / l]; };

function ring(R: () => number, n: number, r: number, wide: number, tall: number): Shape['stacks'] {
  return Array.from({ length: n }, (_, i): [number, number, number, number] => {
    // Kept off the south, where boats come in.
    const a = Math.PI * 0.72 + ((i + 0.2 + R() * 0.6) / n) * Math.PI * 1.56, d = r * (0.98 + R() * 0.12), k = 0.6 + R() * 0.9;
    return [Math.cos(a) * d, Math.sin(a) * d, wide * k, tall * k];
  });
}

/** First ground above `level` on the way in, or a place to moor if everything is under water. */
export function landingAt(shape: Shape, height: (x: number, z: number) => number, level: number): P2 {
  const { from, dir } = shape.approach, reach = shape.half * 1.4;
  for (let d = 0; d < reach; d += 0.25) { const x = from[0] + dir[0] * d, z = from[1] + dir[1] * d; if (height(x, z) > level + 0.12) return [x, z]; }
  return [shape.heart[0] - dir[0] * 7, shape.heart[1] - dir[1] * 7];
}

export function pathDistance(paths: P2[][], x: number, z: number): number {
  let best = Infinity;
  for (const p of paths) for (let i = 1; i < p.length; i++) {
    const [ax, az] = p[i - 1]!, dx = p[i]![0] - ax, dz = p[i]![1] - az, t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t));
  }
  return best;
}

export interface Planted { x: number; z: number; kept: boolean; size: number; yaw: number; pick: number; heart: boolean }

/** Where the trees stand, always in the same order for a seed, so changing the number only adds or takes away at the end. */
export function plant(isle: Isle, shape: Shape): Planted[] {
  const R = rng(isle.seed + 401), out: Planted[] = [], { count, kind } = isle.trees, S = isle.land.size;
  const add = (x: number, z: number, size: number, kept: boolean, heart: boolean) => { out.push({ x, z, size, yaw: R() * TAU, pick: Math.floor(R() * 997), kept, heart }); };
  // A kept tree is usually one that would have grown here anyway. The rest are put back where they were.
  const keep = (): Planted[] => {
    const lost = isle.keep.filter(([x, z]) => { const t = out.find((q) => Math.hypot(q.x - x, q.z - z) < 0.6); if (t) t.kept = true; return !t && Math.abs(x) < shape.half - 2 && Math.abs(z) < shape.half - 2; });
    const rest = out.filter((t) => t.kept || !lost.some(([x, z]) => Math.hypot(t.x - x, t.z - z) < 2.4));
    return [...rest, ...lost.map(([x, z], i): Planted => ({ x, z, kept: true, size: 1.15, yaw: i * 2.4, pick: i, heart: false }))];
  };
  if (kind === 'none' || !count) return keep();
  const near = (x: number, z: number, gap: number) => out.some((t) => Math.hypot(t.x - x, t.z - z) < gap * (t.heart ? 1.5 : 1)) || isle.things.some((t) => Math.hypot(t.at[0] - x, t.at[2] - z) < 1.6 + t.size * 0.9);
  const small = Math.min(1, 0.55 + S / 60), [hx, hz] = shape.heart;
  if (!near(hx, hz, 2)) add(hx, hz, 1.85 * small, false, true);
  // The jetty needs elbow room, both where the shore is and where a raised lake has put it.
  const { dir } = shape.approach, jetties = [0, isle.water.level].map((y): P2[] => { const [x, z] = landingAt(shape, shape.height, y); return [[x + dir[0] * 2, z + dir[1] * 2], [x - dir[0] * 9, z - dir[1] * 9]]; }), gap = Math.max(2.6, Math.min(5.2, (S * 1.25) / Math.sqrt(count + 1)));
  for (let tries = 0; out.length < count && tries < count * 60; tries++) {
    const a = R() * TAU, d = shape.half * 0.94 * Math.sqrt(R()), x = Math.cos(a) * d, z = Math.sin(a) * d, y = shape.height(x, z), size = (0.72 + R() * 0.62) * small, grove = noise3(x * 0.07 + isle.seed % 97, z * 0.07, 8);
    const relax = tries / (count * 60);
    if (y < 0.7 ? y < -shape.wade || y > -0.7 : grove < 0.46 - relax * 0.4) continue;
    if (shape.lane(x, z) || shape.open(x, z) || shape.pool(x, z) !== null || pathDistance(shape.paths, x, z) < 2 || pathDistance(jetties, x, z) < 6.5 + Math.min(3, Math.max(0, isle.water.level) * 0.5) || near(x, z, gap * (1.2 - relax * 0.7))) continue;
    const slope = Math.hypot(shape.height(x + 0.7, z) - shape.height(x - 0.7, z), shape.height(x, z + 0.7) - shape.height(x, z - 0.7)) / 1.4;
    if (slope > 0.75) continue;
    add(x, z, size, false, false);
  }
  return keep();
}
