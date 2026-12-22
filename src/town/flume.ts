import { finish } from '../engine/slices.ts';
// The way in: a dark gatehouse on the dam, a covered aqueduct, a flume twice round the tree, and the boom with its bell.
// Distances along the ride are metres from the gate. `u` is metres to the rider's right, `v` metres above the water.
import { AdditiveBlending, BufferAttribute, BufferGeometry, DataTexture, DoubleSide, DynamicDrawUsage, Group, LinearFilter, LinearMipmapLinearFilter, Mesh, RGBAFormat, ShaderMaterial } from 'three';
import type { Deck, Part, Solid } from '../contract.ts';
import { BELL, BOOM, GATE, RIDE_LENGTH, TREE, groundHeight, rideAt } from '../../shared/plan.ts';
import { GRAVITY, POND } from '../../shared/pond.ts';
import { Kit, curve, hex, sag } from '../engine/kit.ts';
import { clamp, lerp, noise3, rng, smoothstep } from '../engine/noise.ts';
import { Kind, paint } from '../engine/paint.ts';
import type { KindName } from '../engine/paint.ts';
import { quality, tier } from '../engine/quality.ts';
import type { V3 } from '../engine/sdf.ts';
import type { Lamp } from '../engine/stage.ts';
import { GLSL_WORLD, U } from '../engine/uniforms.ts';
import { fallMaterial } from '../engine/water.ts';

const LOW = tier === 'low', TAU = Math.PI * 2;

// ---------------------------------------------------------------- vectors

const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const sub = (a: V3, b: V3): V3 => add(a, b, -1);
const times = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 => times(a, 1 / (Math.hypot(...a) || 1));
const mix = (a: V3, b: V3, t: number): V3 => add(times(a, 1 - t), b, t);
const far = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

// ---------------------------------------------------------------- the line

const END = RIDE_LENGTH;
/** Where the channel starts, behind the gate. */
const BACK = -4.5;

/** Past the lip, water and waves fly the arc a thrown bucket would. */
const flight = (() => {
  const from = rideAt(END), v = times(from.dir, 5.7), out: { at: V3; dir: V3; s: number }[] = [];
  let s = END, last: V3 = from.at;
  for (let t = 0; t < 2; t += 0.04) {
    const at: V3 = [from.at[0] + v[0] * t, from.at[1] + v[1] * t - (GRAVITY / 2) * t * t, from.at[2] + v[2] * t];
    s += far(at, last); last = at;
    out.push({ at, dir: unit([v[0], v[1] - GRAVITY * t, v[2]]), s });
    if (at[1] < POND.water) break;
  }
  return out;
})();
const SPOUT = flight[flight.length - 1];

function line(s: number): { at: V3; dir: V3 } {
  if (s < 0) { const { at } = rideAt(0); return { at: [at[0], at[1], at[2] + s], dir: [0, 0, 1] }; }
  if (s <= END) return rideAt(s);
  const i = Math.max(1, flight.findIndex((p) => p.s >= s)), b = s >= SPOUT.s ? SPOUT : flight[i], a = s >= SPOUT.s ? SPOUT : flight[i - 1];
  const t = clamp((s - a.s) / (b.s - a.s || 1));
  return { at: mix(a.at, b.at, t), dir: unit(mix(a.dir, b.dir, t)) };
}

const banks = (() => {
  const heading = (s: number) => { const { dir } = line(clamp(s, 0, END - 0.4)); return Math.atan2(dir[0], dir[2]); };
  const raw = Array.from({ length: Math.ceil(END * 2) + 1 }, (_, i) => { const d = heading(i / 2 + 1.2) - heading(i / 2 - 1.2); return clamp((Math.atan2(Math.sin(d), Math.cos(d)) / 2.4) * 2.1, -0.3, 0.3); });
  return raw.map((_, i) => { let sum = 0; for (let k = -3; k <= 3; k++) sum += raw[clamp(i + k, 0, raw.length - 1)]; return sum / 7; });
})();
/** How far the trough leans into the turn here, in radians. Positive lifts the rider's right. */
export function bankAt(s: number): number {
  const i = clamp(s, 0, END - 0.01) * 2, k = Math.floor(i);
  return s > END ? 0 : lerp(banks[k], banks[Math.min(banks.length - 1, k + 1)], i - k);
}
/** 1 in the shut gatehouse, about 0.6 in the tunnel, 0 once the bite opens. For dimming the sky on whoever is inside. */
export const gloomAt = (s: number): number => 1 - 0.4 * smoothstep(1, 4, s) - 0.6 * smoothstep(9.5, 14, s);

interface Frame { at: V3; f: V3; r: V3; u: V3 }
function frame(s: number): Frame {
  const { at, dir } = line(s), side = unit([-dir[2], 0, dir[0]]), top = cross(side, dir), a = bankAt(s), c = Math.cos(a), q = Math.sin(a);
  return { at, f: dir, r: add(times(side, c), top, q), u: add(times(top, c), side, -q) };
}
const on = (g: Frame, u: number, v: number): V3 => add(add(g.at, g.r, u), g.u, v);
const spot = (s: number, u: number, v: number): V3 => on(frame(s), u, v);

/** Half the width of the trough. It narrows from the head race behind the doors. */
const half = (s: number) => lerp(1.45, 0.7, smoothstep(3.0, 5.6, s));

// ---------------------------------------------------------------- timber

const FRESH = { pale: hex('#f6c983'), honey: hex('#e3a35c'), groove: hex('#b5652f') };
const TAR = ['#3d2c23', '#33261f', '#4a372a', '#3a2d29'], OAK = ['#8a5a34', '#7a4e30', '#9c6b3e', '#6f5140', '#86603f'], BARK = ['#6b4c38', '#5c4234', '#7a5a43'];
const ROPE = '#c8a86b';
const pick = (kit: Kit, from: string[]) => from[Math.floor(kit.r(0, from.length - 0.001))];

interface Wood {
  color: string;
  /** The chip it drifts towards in patches. */
  alt?: string;
  kind?: KindName;
  moss?: number;
  /** Number of sides, for a round log. Left out, the piece is hewn square. */
  round?: number;
  /** What happens at each end: 0 hidden, -1 a flat pale cut, above 0 a chewed point this long. */
  ends?: [number, number];
}
interface Ring { p: V3; r: V3; u: V3; w: number; h: number; bite?: number }

/** Lighter and warmer on top, darker and cooler underneath. */
const form = (c: V3, ny: number, k = 1): V3 => ny > 0 ? [c[0] * k * (0.86 + 0.3 * ny), c[1] * k * (0.85 + 0.26 * ny), c[2] * k * (0.87 + 0.15 * ny)] : [c[0] * k * (0.86 + 0.30 * ny), c[1] * k * (0.85 + 0.30 * ny), c[2] * k * (0.87 + 0.20 * ny)];

/** A piece of timber swept through rings. Everything wooden here is one of these. */
function sweep(kit: Kit, rings: Ring[], wood: Wood): void {
  const pos: number[] = [], nrm: number[] = [], uv: number[] = [], col: number[] = [], idx: number[] = [];
  const seed = kit.r(0, 60), k = kit.r(0.88, 1.13), base = hex(wood.color), other = hex(wood.alt ?? wood.color), sides = wood.round ?? (LOW ? 4 : 8);
  const flip = dot(cross(rings[0].r, rings[0].u), sub(rings[1].p, rings[0].p)) < 0;
  let run = 0;
  rings.forEach((g, i) => {
    if (i) run += far(g.p, rings[i - 1].p);
    const patch = smoothstep(0.4, 0.62, noise3(run * 0.8 + seed, seed, 3)), hw = g.w / 2, hh = g.h / 2, b = Math.min(0.035, hw * 0.55, hh * 0.55);
    let round = 0, last: [number, number] | null = null;
    for (let j = 0; j <= sides; j++) {
      let x: number, y: number, nx: number, ny: number;
      if (wood.round) {
        const a = (j / sides) * TAU, lump = 0.95 + 0.12 * noise3(Math.cos(a) * 1.3 + seed, Math.sin(a) * 1.3, run * 0.7);
        nx = Math.cos(a); ny = Math.sin(a); x = nx * hw * lump; y = ny * hh * lump;
      } else if (LOW) {
        // Four corners whose normals side with the broad face.
        const q = j % 4, l = Math.hypot(hw, hh), sx = q === 0 || q === 3 ? 1 : -1, sy = q < 2 ? 1 : -1;
        x = sx * hw; y = sy * hh; nx = (sx * hh) / l; ny = (sy * hw) / l;
      } else {
        // Eight corners with bent normals: soft edges for sixteen triangles a step.
        const q = j % 8, sx = q < 2 || q === 7 ? 1 : q === 2 || q === 6 ? (q === 2 ? -1 : 1) : -1, sy = q < 4 ? 1 : -1, flat = q === 1 || q === 2 || q === 5 || q === 6;
        x = sx * (flat ? hw - b : hw); y = sy * (flat ? hh : hh - b); nx = sx * (flat ? 0.38 : 0.925); ny = sy * (flat ? 0.925 : 0.38);
      }
      if (last) round += Math.hypot(x - last[0], y - last[1]);
      last = [x, y];
      const n = unit(add(times(g.r, nx), g.u, ny)), p = add(add(g.p, g.r, x), g.u, y);
      let c = mix(base, other, patch);
      if (g.bite && ny > 0.3) c = mix(c, FRESH.honey, g.bite);
      pos.push(...p); nrm.push(...n); uv.push(run + seed, round + seed * 0.3); col.push(...form(c, n[1], k));
      if (i && j) { const o = i * (sides + 1) + j, a = o - sides - 2, d = o - sides - 1; if (flip) idx.push(a, o - 1, d, d, o - 1, o); else idx.push(a, d, o - 1, d, o, o - 1); }
    }
  });
  kit.tris(pos, nrm, uv, idx, { color: '#fff', kind: wood.kind ?? (wood.round ? 'bark' : 'wood'), moss: wood.moss ?? 0 }, col);
  for (const e of [0, 1]) {
    const end = wood.ends?.[e] ?? 0, g = rings[e ? rings.length - 1 : 0], next = rings[e ? rings.length - 2 : 1], dir = unit(sub(g.p, next.p));
    if (end > 0) scoops(kit, g.p, dir, g.r, g.u, g.w / 2, g.h / 2, end, !wood.round);
    else if (end < 0) scoops(kit, g.p, dir, g.r, g.u, g.w / 2, g.h / 2, 0.012, !wood.round, 1);
  }
}

const EDGE = mix(FRESH.groove, FRESH.honey, 0.35), RIDGE = mix(FRESH.honey, FRESH.pale, 0.3);
/** Tooth marks. Each is a few corners round a sunken middle: dark where the tooth went in, pale where the wood tore. */
class Bites {
  private readonly pos: number[] = []; private readonly nrm: number[] = []; private readonly uv: number[] = []; private readonly col: number[] = []; private readonly idx: number[] = [];
  /** `inside` is any point in the wood behind this mark. */
  mark(corners: V3[], centre: V3, tint: V3[], mid: V3, inside: V3): void {
    const o = this.pos.length / 3, all = [...corners, centre], sum: V3[] = all.map(() => [0, 0, 0]), m = corners.length, faces = corners.map((p, j) => cross(sub(corners[(j + 1) % m], p), sub(centre, p)));
    const good = dot(faces.reduce((a, b) => add(a, b)), sub(centre, inside)) > 0;
    faces.forEach((face, j) => {
      const q = (j + 1) % m;
      this.idx.push(...(good ? [o + j, o + q, o + m] : [o + q, o + j, o + m]));
      for (const v of [j, q, m]) sum[v] = add(sum[v], face, good ? 1 : -1);
    });
    all.forEach((p, j) => { const v = unit(sum[j]); this.pos.push(...p); this.nrm.push(...v); this.uv.push(p[0] + p[2], p[1]); this.col.push(...form(j < m ? tint[j] : mid, v[1] * 0.7, 1.04)); });
  }
  into(kit: Kit): void { kit.tris(this.pos, this.nrm, this.uv, this.idx, { color: '#fff' }, this.col); }
}

/** The chewed end: overlapping scoops of fresh wood. Every loose end in town gets one. */
function scoops(kit: Kit, at: V3, dir: V3, r: V3, u: V3, hw: number, hh: number, len: number, square: boolean, flat = 0): void {
  if (LOW && hw + hh < 0.16) { len = Math.min(len, 0.03); flat = 1; }
  const rows = flat ? 0 : LOW || hw + hh < 0.13 ? 1 : 2, n = clamp(Math.round((hw + hh) * 20), 5, LOW ? 5 : 8), spin = kit.r(0, TAU), twist = kit.r(0.25, 0.5) / n, deep = ((hw + hh) / 2) * 0.24;
  const size = rows === 2 ? [1, 0.7, 0.34] : [1, 0.42], out = rows === 2 ? [0, 0.5, 1] : [0, 1];
  const rim = out.slice(0, rows + 1).map((o, k) => Array.from({ length: n }, (_, j) => {
    const a = (j / n + twist * k) * TAU + spin, c = Math.cos(a), s = Math.sin(a), e = square && k === 0 ? 0.45 : 1, m = size[k] * (k ? kit.r(0.88, 1.12) : 1);
    return add(add(add(at, r, Math.sign(c) * Math.abs(c) ** e * hw * m), u, Math.sign(s) * Math.abs(s) ** e * hh * m), dir, len * o * (k ? kit.r(0.9, 1.1) : 1));
  }));
  const bites = new Bites(), behind = add(at, dir, -Math.max(len, hw + hh));
  for (let k = 0; k < rows; k++) for (let j = 0; j < n; j++) {
    const q = (j + 1) % n, corners = [rim[k][j], rim[k][q], rim[k + 1][q], rim[k + 1][j]], mid = times(corners.reduce((a, b) => add(a, b)), 0.25);
    const inward = unit(sub(add(at, dir, len * (out[k] + out[k + 1]) * 0.5), mid));
    bites.mark(corners, add(mid, inward, deep * kit.r(0.6, 1.2)), [EDGE, EDGE, RIDGE, RIDGE], kit.r() < 0.5 ? FRESH.pale : mix(FRESH.pale, FRESH.honey, 0.4), behind);
  }
  const top = rim[rows], mid = times(top.reduce((a, b) => add(a, b)), 1 / n);
  bites.mark(top, add(mid, dir, flat ? 0.004 : -deep * 0.7), top.map(() => (flat ? mix(FRESH.honey, FRESH.groove, 0.4) : RIDGE)), flat ? FRESH.honey : FRESH.pale, behind);
  bites.into(kit);
}

/** Timber along points. `up` is any direction the flat of the wood should face. */
function along(kit: Kit, pts: V3[], w: number, h: number, wood: Wood, up: V3 = [0, 1, 0], shape: (t: number) => number = () => 1): void {
  sweep(kit, pts.map((p, i) => {
    const dir = unit(sub(pts[Math.min(pts.length - 1, i + 1)], pts[Math.max(0, i - 1)])), r = unit(cross(Math.abs(dot(dir, up)) > 0.985 ? [0.3, 0, 1] : up, dir)), k = shape(i / (pts.length - 1));
    return { p, r, u: cross(dir, r), w: w * k, h: h * k };
  }), wood);
}
interface Spar extends Wood { steps?: number; bow?: number; taper?: number; up?: V3 }
/** One timber from a to b. Never quite straight, never quite even. */
function spar(kit: Kit, a: V3, b: V3, w: number, h: number, o: Spar): void {
  const n = o.steps ?? 2, dir = unit(sub(b, a)), side = unit(cross(Math.abs(dir[1]) > 0.97 ? [1, 0, 0] : [0, 1, 0], dir)), turn = kit.r(0, TAU), push = add(times(side, Math.cos(turn)), cross(dir, side), Math.sin(turn) * 0.7), bow = far(a, b) * (o.bow ?? 0.012) * kit.r(0.6, 1.5);
  along(kit, Array.from({ length: n + 1 }, (_, i) => add(mix(a, b, i / n), push, bow * 4 * (i / n) * (1 - i / n))), w, h, o, o.up, (t) => 1 - (o.taper ?? 0.1) * t);
}
/** Rope wound round something. */
function lash(kit: Kit, at: V3, axis: V3, radius: number, turns = 3, thick = 0.02, fine = false): void {
  const side = unit(cross(Math.abs(axis[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], axis)), other = cross(axis, side), n = LOW ? 5 : fine ? 11 : 6, count = Math.max(1, LOW ? 1 : turns) * n;
  kit.tube(Array.from({ length: count + 1 }, (_, i) => { const a = (i / n) * TAU; return add(add(add(at, side, Math.cos(a) * radius), other, Math.sin(a) * radius), axis, (i / count - 0.5) * turns * thick * 1.9); }), LOW ? thick * turns * 0.8 : thick, { color: ROPE, kind: 'cloth', vary: 0.1 }, fine && !LOW ? 4 : 3, false);
}
/** A lumpy dome of moss that thins to nothing at its hem. */
function cushion(kit: Kit, at: V3, r: number, tall = 0.45): void {
  const pos: number[] = [], nrm: number[] = [], uv: number[] = [], idx: number[] = [], n = LOW ? 5 : 8, rows = 2, seed = kit.r(0, 90), long = kit.r(0.75, 1.35);
  for (let i = 0; i <= rows; i++) for (let j = 0; j <= n; j++) {
    const v = i / rows, a = (j / n) * TAU, c = Math.cos(a), s = Math.sin(a), d = Math.cos(v * 1.5) * (0.72 + 0.56 * noise3(c * 1.6 + seed, s * 1.6, v * 2)), y = Math.sin(v * 1.57) * tall * (0.75 + 0.5 * noise3(c * 2.4, s * 2.4 + seed, v * 3));
    pos.push(at[0] + c * d * r * long, at[1] + (y - 0.14) * r, at[2] + (s * d * r) / long); nrm.push(...unit([c * (1 - v), 0.6 + v, s * (1 - v)])); uv.push(a, v);
    if (i && j) { const o = i * (n + 1) + j; idx.push(o - n - 2, o - 1, o - n - 1, o - n - 1, o - 1, o); }
  }
  // The shared surface grows its own moss over this, so roofs, logs and cushions all match.
  kit.tris(pos, nrm, uv, idx, { color: '#46562a', moss: 1, vary: 0.2 });
}
/** Moss hanging off an underside in strands. */
function beard(kit: Kit, at: V3, long: number): void {
  if (LOW) return;
  for (let i = 0; i < 4; i++) { const p = add(at, [kit.r(-0.16, 0.16), 0, kit.r(-0.16, 0.16)]), l = long * kit.r(0.5, 1.1); kit.tube([p, add(p, [kit.r(-0.03, 0.03), -l * 0.5, 0.01]), add(p, [kit.r(-0.05, 0.05), -l, 0])], (t) => 0.03 * (1 - t * 0.9), { color: '#5f7d2f', kind: 'leaf', vary: 0.3 }, 3, false); }
}

const LAMP: [number, number, number] = [1.5, 0.78, 0.28];
/** A small caged lantern hung by its top. Lighter than the town's big ones, same family. */
function lantern(kit: Kit, lamps: Lamp[], at: V3, s: number, phase: number, radius: number): void {
  const [x, y, z] = at, dark = { color: '#4a2f1f', kind: 'wood' as const };
  kit.turned([[0.2 * s, -0.09 * s], [0.12 * s, 0], [0.03 * s, 0.07 * s], [0, 0.08 * s]], dark, 6, x, y, z);
  kit.board(x, y - 0.42 * s, z, 0.32 * s, 0.05 * s, 0.32 * s, dark);
  if (!LOW) for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) kit.board(x + a * 0.13 * s, y - 0.24 * s, z + b * 0.13 * s, 0.03 * s, 0.34 * s, 0.03 * s, dark);
  kit.turned([[0.08 * s, -0.40 * s], [0.125 * s, -0.33 * s], [0.13 * s, -0.17 * s], [0.08 * s, -0.09 * s]], { color: '#ffb347', kind: 'glow', glow: 5, phase, vary: 0.04 }, LOW ? 5 : 8, x, y, z);
  lamps.push({ x, y: y - 0.25 * s, z, radius, color: LAMP, phase });
}

// ---------------------------------------------------------------- the gatehouse

const WALL = 2.55, FRONT = -37.1, REAR = -43.1, LEDGE = 14.6, HINGE = 1.47, DOOR_LOW = 14.74, DOOR_HIGH = 17.36;
const X = (x: number) => GATE.x + x;
/** The roof sags in the middle, as a roof should. `x` is measured from the ridge. */
const roof = (x: number, z: number) => 18.86 - 0.24 * (1 - ((z + 40.1) / 3.7) ** 2) - 2.1 * Math.pow(Math.abs(x) / 3.25, 0.86);
const TIP: V3 = [0, 0, 1];

function house(kit: Kit, lamps: Lamp[]): void {
  const tar = (moss = 0): Wood => ({ color: pick(kit, TAR), alt: pick(kit, TAR), moss });
  const log = (o: Partial<Spar> = {}): Spar => ({ color: pick(kit, BARK), alt: '#4c3830', round: LOW ? 5 : 8, moss: 0.35, ...o });
  // It stands half on the crest and half on piles in the lake.
  for (const x of [-2.4, 2.4]) {
    for (const z of [-42.9, -40.9, -39.1]) spar(kit, [X(x * 1.1), 10.6, z - 0.12], [X(x), 14.4, z], 0.42, 0.42, log({ moss: 0.6 }));
    spar(kit, [X(x), 14.3, REAR - 0.6], [X(x), 14.3, FRONT + 0.35], 0.3, 0.32, { ...log({ round: undefined, kind: 'wood' }), ends: [0.24, 0.2] });
    spar(kit, [X(x * 1.06), 11.6, -42.7], [X(x), 14.0, -40.9], 0.2, 0.2, log());
  }
  for (const z of [-42.6, -40.6, -38.6]) spar(kit, [X(-3.05), 14.06, z], [X(3.05), 14.06, z], 0.24, 0.24, { ...log(), ends: [0.22, 0.22] });
  for (const side of [-1, 1]) {
    for (let k = 0; k < 3; k++) spar(kit, [X(side * (1.72 + k * 0.32)), LEDGE - 0.045, REAR + 0.1], [X(side * (1.72 + k * 0.32)), LEDGE - 0.045 + kit.r(-0.01, 0.01), FRONT - 0.03], 0.305, 0.09, { ...tar(), color: '#54402f', bow: 0.002 });
    // Lapped boards. The bottom edge of each stands proud of the one below.
    for (let row = 0; row < 9; row++) {
      const y = 14.44 + row * 0.315, open = y < 16.4;
      const cut = kit.r(-41.6, -39);
      for (const [a, b] of open ? [[REAR, -40.78], [-39.22, FRONT]] : [[REAR, cut], [cut, FRONT]]) {
        const pale = row === 5 && side < 0 && b === FRONT;
        const p = (z: number): V3 => [X(side * (WALL + 0.05)), y + kit.r(-0.012, 0.012), z];
        const wood: Wood = pale ? { color: '#c99c63', alt: '#b5854c', ends: [-1, -1] } : { ...tar(0.25), ends: [open ? -1 : 0, 0] };
        sweep(kit, [a, (a + b) / 2, b].map((z) => ({ p: p(z), r: unit([1, side * 0.13, 0]), u: unit([-side * 0.13, 1, 0]), w: 0.065, h: 0.37 })), wood);
      }
    }
    for (const z of [REAR, -40.78, -39.22, FRONT]) spar(kit, [X(side * (WALL + 0.1)), 14.2, z], [X(side * (WALL + 0.04)), roof(WALL, z) + (z === REAR || z === FRONT ? 0.1 : -0.1), z], 0.27, 0.27, { ...log({ moss: 0.25 }) });
    // Doorway: lintel with chewed ends and half a curtain.
    spar(kit, [X(side * (WALL + 0.12)), 16.5, -41.05], [X(side * (WALL + 0.12)), 16.54, -38.95], 0.26, 0.24, { ...log({ round: undefined, kind: 'wood', color: '#6f5140' }), ends: [0.16, 0.16] });
    curtain(kit, X(side * (WALL + 0.06)), 16.4, -40.62, -39.38, 0.78, side < 0 ? '#3c4a86' : '#f2e2be');
    // A landing of odd planks out to the crest.
    for (let z = -41.15; z < -38.3; z += 0.31) spar(kit, [X(side * 2.62), 14.36, z], [X(side * kit.r(4.15, 4.4)), 14.36 + kit.r(-0.02, 0.02), z + kit.r(-0.03, 0.03)], 0.285, 0.08, { color: pick(kit, OAK), alt: '#8b8078', moss: 0.3, ends: [0, LOW ? -1 : 0.08], steps: 1, up: [0, 1, 0] });
    for (const z of [-41.0, -38.7]) spar(kit, [X(side * 4.0), z < -40 ? 10.8 : 13.6, z], [X(side * 3.95), z < -40 ? 15.3 : 14.3, z], 0.24, 0.24, { ...log(), ends: [0, z < -40 ? 0.14 : 0] });
    if (!LOW) { spar(kit, [X(side * 3.95), 15.2, -41.0], [X(side * 3.95), 15.2, -41.02], 0.26, 0.26, log()); kit.tube(sag([X(side * 3.95), 15.15, -41], [X(side * 2.7), 15.2, -41.0], 0.16, 7), 0.03, { color: ROPE, kind: 'cloth' }, 5, false); }
    spar(kit, [X(side * 2.6), 16.42, -38.55], [X(side * 3.75), 16.62, -38.5], 0.1, 0.1, { ...log({ round: 5 }), ends: [0, 0.12] });
    lantern(kit, lamps, [X(side * 3.62), 16.54, -38.51], 0.95, 0.02, 7.5);
  }
  // End walls. The front one is mostly door.
  for (const z of [REAR, FRONT]) for (let x = -2.42; x < 2.5; x += 0.302) {
    const high = roof(Math.max(Math.abs(x) - 0.1, 0), z) - 0.05, low = z === FRONT && Math.abs(x) < 1.72 ? DOOR_HIGH + 0.18 : 14.2;
    if (high > low) spar(kit, [X(x), low, z + kit.r(-0.012, 0.012)], [X(x + kit.r(-0.015, 0.015)), high, z], 0.345, 0.07, { ...tar(0.2), up: TIP, steps: 1 });
  }
  roofing(kit);
  // Door frame.
  for (const side of [-1, 1]) spar(kit, [X(side * 1.65), 14.2, FRONT], [X(side * 1.65), 17.4, FRONT - 0.02], 0.36, 0.36, { ...log({ round: undefined, kind: 'wood', color: '#4f3a2b', moss: 0.1 }) });
  spar(kit, [X(-1.8), 17.46, FRONT - 0.06], [X(1.78), 17.5, FRONT - 0.04], 0.34, 0.3, { color: '#5a4130', alt: '#47342a', ends: [0.14, 0.14], bow: 0.01 });
  spar(kit, [X(-1.6), 14.58, FRONT], [X(1.6), 14.58, FRONT], 0.24, 0.2, tar());
  for (const z of [-38.95, -40.95]) {
    spar(kit, [X(-2.4), 16.98, z], [X(2.4), 17.02, z], 0.2, 0.24, { ...tar(), color: '#4a372a', bow: 0.014 });
    for (const side of [-1, 1]) {
      along(kit, [2.5, 1.7, 0.8, 0].map((x) => [X(side * x), roof(x, z) - 0.2, z] as V3), 0.16, 0.18, tar());
      spar(kit, [X(side * 2.5), 16.2, z], [X(side * 1.85), 16.92, z], 0.13, 0.15, tar());
    }
  }
  // The plank you brace on, worn pale by everyone who did it before you.
  for (const [z, w] of [[-0.34, 0.29], [-0.03, 0.31], [0.26, 0.24]]) spar(kit, [X(-1.47), GATE.y - 0.022, GATE.z + z], [X(1.47), GATE.y - 0.022 + kit.r(-0.003, 0.003), GATE.z + z + kit.r(-0.02, 0.02)], w, 0.08, { color: z === -0.03 ? '#c08a52' : '#7a5a3c', alt: z === -0.03 ? '#8a5a34' : '#54402f', bow: 0.004, steps: LOW ? 2 : 6 });
  // Two forked posts carry the gate-log.
  for (const side of [-1, 1]) {
    spar(kit, [X(side * 1.63), 14.3, GRIP[2]], [X(side * 1.63), GRIP[1] - 0.2, GRIP[2]], 0.24, 0.26, log({ moss: 0.1, color: '#5c4234' }));
    for (const k of [-1, 1]) spar(kit, [X(side * 1.63), GRIP[1] - 0.24, GRIP[2] + k * 0.03], [X(side * 1.64), GRIP[1] + 0.2, GRIP[2] + k * 0.24], 0.13, 0.13, { ...log({ moss: 0, round: 6 }), ends: [0, 0.1] });
  }
  keepsakes(kit, lamps);
}

/** What the paws hold. The gate-log rests here. */
const GRIP: V3 = [GATE.x, GATE.y + 0.5, GATE.z + 0.56];

function curtain(kit: Kit, x: number, y: number, z0: number, z1: number, drop: number, color: string): void {
  const cols = LOW ? 6 : 12, pos: number[] = [], nrm: number[] = [], uv: number[] = [], idx: number[] = [];
  for (const face of [1, -1]) for (let i = 0; i <= cols; i++) for (const v of [0, 0.5, 1]) {
    const t = i / cols, fold = Math.sin(t * 23) * 0.035 * (0.3 + v), slope = Math.cos(t * 23) * 0.6;
    pos.push(x + fold + face * 0.004, y - v * drop * (1 + 0.05 * Math.sin(t * 9)), lerp(z0, z1, t));
    nrm.push(...unit([face, 0, -face * slope])); uv.push(t, v);
    const o = pos.length / 3 - 1;
    if (i && v) { const q = [o - 4, o - 1, o - 3, o - 3, o - 1, o]; idx.push(...(face < 0 ? q : [q[0], q[2], q[1], q[3], q[5], q[4]])); }
  }
  kit.tris(pos, nrm, uv, idx, { color, kind: 'cloth', vary: 0.05 });
}

function roofing(kit: Kit): void {
  const z0 = REAR - 0.65, z1 = FRONT + 0.62;
  for (const side of [-1, 1]) {
    const at = (u: number, v: number, lift = 0): V3 => [X(side * 3.25 * (1 - v)), roof(3.25 * (1 - v), lerp(z0, z1, u)) + lift, lerp(z0, z1, u)];
    for (const under of [true, false]) {
      const pos: number[] = [], nrm: number[] = [], uv: number[] = [], idx: number[] = [], nu = LOW ? 3 : 6, nv = LOW ? 4 : 7;
      for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) {
        const p = at(i / nu, j / nv, under ? -0.13 : 0), n = unit(cross(sub(at(i / nu, Math.min(1, j / nv + 0.02)), at(i / nu, Math.max(0, j / nv - 0.02))), [0, 0, 1])), sign = (n[1] > 0) !== under ? 1 : -1;
        pos.push(...p); nrm.push(...times(n, sign)); uv.push(p[2], p[0]);
        if (i && j) { const o = i * (nv + 1) + j, q = [o - nv - 2, o - nv - 1, o - 1, o - nv - 1, o, o - 1]; idx.push(...(side > 0 === under ? [q[0], q[2], q[1], q[3], q[5], q[4]] : q)); }
      }
      kit.tris(pos, nrm, uv, idx, { color: under ? '#33261f' : '#3b3128', kind: 'wood' });
    }
    kit.shingles((u, v) => at(u, v, 0.02), 7.3, 3.9, { color: '#5f4b43', kind: 'shingle', moss: 0.85, vary: 0.34 }, LOW ? 1.4 : 0.62);
    for (let z = REAR + 0.25; z < FRONT; z += LOW ? 1.4 : 0.72) spar(kit, [X(side * 2.5), roof(2.5, z) - 0.16, z], [X(side * 3.3), roof(3.3, z) - 0.14, z], 0.12, 0.14, { color: pick(kit, TAR), alt: '#5a4130', ends: [0, 0.1], steps: 1 });
    // Bargeboards run past each other at the ridge like a pair of teeth.
    for (const z of [z0 - 0.04, z1 + 0.04]) {
      const pts: V3[] = Array.from({ length: LOW ? 5 : 9 }, (_, i) => { const x = lerp(3.4, -0.42, i / (LOW ? 4 : 8)); return [X(side * x), (x >= 0 ? roof(x, z) : roof(0, z) - x * 0.9) + 0.02, z + side * 0.05]; });
      along(kit, pts, 0.3, 0.1, { color: '#8a5a34', alt: '#6f5140', moss: 0.3, ends: [0.14, 0.2] }, TIP);
    }
  }
  along(kit, [0, 0.25, 0.5, 0.75, 1].map((t) => { const z = lerp(z0 - 0.2, z1 + 0.2, t); return [X(0), roof(0, z) + 0.12, z] as V3; }), 0.34, 0.3, { color: '#5c4234', alt: '#6b4c38', round: LOW ? 5 : 8, moss: 0.95, ends: [0.24, 0.24] });
  for (let i = 0; i < (LOW ? 8 : 24); i++) { const x = kit.r(-1, 1) * kit.r(0.2, 3.1), z = kit.r(z0, z1); cushion(kit, [X(x), roof(x, z) + 0.05, z], kit.r(0.14, 0.42), 0.42); }
  for (let i = 0; i < 9; i++) beard(kit, [X((i % 2 ? 1 : -1) * 3.25), roof(3.25, -40), kit.r(z0, z1)], 0.5);
}

const BRIDGE: V3[] = [[X(-2.3), LEDGE + 0.04, -42.35], [X(-1.7), 15.26, -42.35], [X(0), 15.36, -42.35], [X(1.7), 15.26, -42.35], [X(2.3), LEDGE + 0.04, -42.35]];

/** The small human things: a lamp, a count of days, rope, and a bucket nobody has emptied. */
function keepsakes(kit: Kit, lamps: Lamp[]): void {
  const wall = FRONT - 0.075;
  // Seen from inside, the rider's right is west.
  spar(kit, [X(-2.12), 16.62, wall], [X(-2.12), 16.68, wall - 0.3], 0.05, 0.05, { color: '#8a5a34', ends: [0, 0.05], steps: 1 });
  lantern(kit, lamps, [X(-2.12), 16.62, wall - 0.24], 0.5, -0.05, 2.9);
  // Tallies, chewed in fives.
  for (let g = 0; g < 7; g++) for (let i = 0; i < (g === 6 ? 2 : 5); i++) {
    const left = -2.42 + (g % 2) * 0.34, y = 16.02 - Math.floor(g / 2) * 0.27 + kit.r(-0.01, 0.01);
    if (i < 4) nick(kit, [X(left + i * 0.066), y, wall], [kit.r(-0.012, 0.012), kit.r(0.085, 0.105), 0], 0.015); else nick(kit, [X(left + 0.1), y, wall - 0.01], [0.15, 0.06, 0], 0.014);
  }
  for (let i = 0; i < 3; i++) {
    const x = 1.96 + i * 0.22;
    spar(kit, [X(x), 16.5 + i * 0.05, wall], [X(x), 16.55 + i * 0.05, wall - 0.2], 0.045, 0.045, { color: '#9c6b3e', ends: [0, 0.05], steps: 1 });
  }
  for (let k = 0; k < (LOW ? 1 : 4); k++) kit.tube(Array.from({ length: 15 }, (_, i) => { const a = (i / 14) * TAU; return [X(2.0 + Math.sin(a) * (0.13 + k * 0.012)), 16.28 + Math.cos(a) * (0.24 + k * 0.015), wall - 0.1 - k * 0.026] as V3; }), 0.02, { color: ROPE, kind: 'cloth', vary: 0.15 }, 4, false);
  kit.tube(sag([X(2.4), 16.58, wall - 0.12], [X(2.42), 15.2, wall - 0.14], 0, 4), 0.018, { color: ROPE, kind: 'cloth' }, 4, false);
  kit.turned([[0, 0], [0.17, 0], [0.21, 0.32], [0.225, 0.33], [0.2, 0.33], [0.17, 0.06]], { color: '#8a5a34', kind: 'wood' }, LOW ? 6 : 10, X(2.08), LEDGE, -37.72);
  // A round window at the back, for whoever is out on the lake.
  const pane = Array.from({ length: 12 }, (_, i) => { const a = (i / 12) * TAU; return [X(Math.sin(a) * 0.3), 17.0 + Math.cos(a) * 0.3, REAR - 0.1] as V3; });
  kit.tris(pane.flat(), pane.flatMap(() => [0, 0, -1]), pane.flatMap((p) => [p[0], p[1]]), Array.from({ length: 10 }, (_, i) => [0, i + 1, i + 2]).flat(), { color: '#ffb347', kind: 'glow', glow: 3, phase: 0.02 });
  kit.tube([...pane, pane[0], pane[1]].map((p) => add([X(0), 17.0, p[2]], sub(p, [X(0), 17.0, p[2]]), 1.12)), 0.075, { color: '#8a5a34', kind: 'wood' }, LOW ? 3 : 6, false);
  spar(kit, [X(0), 16.7, REAR - 0.13], [X(0.01), 17.3, REAR - 0.13], 0.045, 0.05, { color: '#5a4130', steps: 1 });
  spar(kit, [X(-0.3), 17.02, REAR - 0.135], [X(0.3), 16.99, REAR - 0.135], 0.05, 0.045, { color: '#5a4130', steps: 1 });
  // Planks over the channel, so you can walk in one side and out the other.
  for (const z of [-0.29, 0, 0.29]) along(kit, BRIDGE.map((p) => add(p, [0, -0.05, z])), 0.27, 0.09, { color: pick(kit, OAK), alt: '#5a4130', ends: [0.06, 0.06] });
}
/** One bite taken with one tooth. */
function nick(kit: Kit, at: V3, half: V3, wide: number): void {
  const side = unit(cross(half, [0, 0, 1])), a = sub(at, half), b = add(at, half), p = [a, add(at, side, wide), b, add(at, side, -wide), add(at, [0, 0, 0.01])];
  const n: V3[] = [[0, -0.5, -1], add([0, 0, -1], side, -0.8), [0, 0.5, -1], add([0, 0, -1], side, 0.8), [0, 0, -1]], tint = [FRESH.groove, FRESH.honey, FRESH.pale, FRESH.honey, FRESH.pale];
  kit.tris(p.flat(), n.flatMap((q) => unit(q)), p.flatMap((q) => [q[0], q[1]]), [1, 0, 4, 2, 1, 4, 3, 2, 4, 0, 3, 4], { color: '#fff' }, tint.flat());
}

// ---------------------------------------------------------------- the doors

/** Slits between the door planks: centre, width, and which bites were taken out of the edges. */
const SLITS: { x: number; w: number }[] = [{ x: -1.445, w: 0.016 }, { x: -1.07, w: 0.026 }, { x: -0.70, w: 0.05 }, { x: -0.36, w: 0.016 }, { x: 0, w: 0.045 }, { x: 0.34, w: 0.03 }, { x: 0.74, w: 0.018 }, { x: 1.08, w: 0.044 }, { x: 1.445, w: 0.014 }];
const HOLES: { slit: number; side: number; y: number; r: number; deep: number }[] = [
  { slit: 2, side: -1, y: 16.62, r: 0.13, deep: 0.085 }, { slit: 5, side: 1, y: 15.86, r: 0.11, deep: 0.075 }, { slit: 7, side: -1, y: 16.95, r: 0.1, deep: 0.07 },
  { slit: 1, side: 1, y: 15.62, r: 0.1, deep: 0.06 }, { slit: 4, side: 1, y: 16.86, r: 0.12, deep: 0.07 }, { slit: 6, side: 1, y: 16.42, r: 0.08, deep: 0.05 }, { slit: 4, side: -1, y: 15.0, r: 0.1, deep: 0.06 },
];
const nibble = (slit: number, side: number, y: number) => HOLES.reduce((d, q) => (q.slit === slit && q.side === side ? Math.max(d, q.deep * (1 - ((y - q.y) / q.r) ** 2)) : d), 0);
const slitEdge = (slit: number, side: number, y: number) => SLITS[slit].x + side * (SLITS[slit].w * (0.05 + 0.95 * noise3(y * 2.3 + slit * 7, slit, side)) + nibble(slit, side, y));
const plankTop = (k: number) => DOOR_HIGH - 0.012 - 0.05 * noise3(k * 3.7, 1, 2), plankFoot = (k: number) => DOOR_LOW + 0.0 + 0.07 * noise3(k * 5.1, 4, 2);
const BATTENS = [15.18, 16.98];

/** What light gets through the shut doors. The haze, the glare and the gleam on the water all read this one picture. */
function doorLight(): DataTexture {
  const w = 256, h = 128, d = new Uint8Array(w * h * 4);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const x = -1.6 + (i + 0.5) * (3.2 / w), y = 14.6 + (j + 0.5) * (2.9 / h);
    let open = 0;
    SLITS.forEach((_, k) => { open = Math.max(open, smoothstep(0.014, -0.004, Math.max(slitEdge(k, -1, y) - x, x - slitEdge(k, 1, y)))); });
    const k = SLITS.findIndex((q) => q.x > x) - 1;
    if (k >= 0) open = Math.max(open, smoothstep(-0.01, 0.02, y - plankTop(k)), smoothstep(0.01, -0.02, y - plankFoot(k)) * 0.7);
    if (Math.abs(x) > 1.46 || y > DOOR_HIGH || y < DOOR_LOW - 0.06) open = 0;
    if (BATTENS.some((b) => Math.abs(y - b) < 0.09)) open *= 0.08;
    const blue = smoothstep(0.36, 0.66, noise3(x * 1.4 + 3, y * 0.6, 5) * 0.55 + clamp((y - 15.2) / 2.4) * 0.5), c = mix([1, 0.50, 0.15], [0.24, 0.44, 1], blue);
    d.set([c[0] * open * 255, c[1] * open * 255, c[2] * open * 255, 255], (j * w + i) * 4);
  }
  const t = new DataTexture(d, w, h, RGBAFormat);
  t.magFilter = LinearFilter; t.minFilter = LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}

/** One leaf, measured from its hinge. `side` 1 hangs on the east. */
function doorLeaf(side: 1 | -1): Kit {
  const kit = new Kit(side > 0 ? 31 : 32), hinge = X(side * HINGE), local = (x: number, y: number, z: number): V3 => [X(x) - hinge, y, z];
  for (let k = side > 0 ? 4 : 0, end = k + 4; k < end; k++) {
    const y0 = plankFoot(k), y1 = plankTop(k), n = LOW ? 10 : 20, z = kit.r(-0.012, 0.012);
    sweep(kit, Array.from({ length: n + 1 }, (_, i) => {
      const y = lerp(y0, y1, i / n), a = slitEdge(k, 1, y), b = slitEdge(k + 1, -1, y), bit = Math.max(nibble(k, 1, y), nibble(k + 1, -1, y));
      return { p: local((a + b) / 2, y, z), r: [-1, 0, 0] as V3, u: [0, 0, 1] as V3, w: b - a, h: 0.085, bite: bit > 0.02 ? 0.9 : 0 };
    }), { color: pick(kit, ['#5a4231', '#4c382b', '#64492f']), alt: '#3d2c23', ends: [-1, -1] });
  }
  for (const y of BATTENS) spar(kit, local(side * 0.07, y, -0.085), local(side * 1.4, y + side * 0.02, -0.085), 0.09, 0.17, { color: '#6f5140', alt: '#5a4231', ends: [0.05, 0.05] });
  spar(kit, local(side * 1.3, BATTENS[0] + 0.1, -0.08), local(side * 0.16, BATTENS[1] - 0.1, -0.08), 0.07, 0.15, { color: '#5f4634', alt: '#4c382b' });
  for (const y of BATTENS) lash(kit, local(side * 1.36, y, -0.04), [1, 0, 0], 0.11, 3, 0.02, true);
  return kit;
}

/** The gate-log: bark at the ends, worn to honey where every newcomer has held on. */
function gateLog(): BufferGeometry {
  const kit = new Kit(33), n = LOW ? 14 : 28, reach = 1.78;
  const rings: Ring[] = Array.from({ length: n + 1 }, (_, i) => { const x = lerp(-reach, reach, i / n), worn = smoothstep(0.75, 0.35, Math.abs(x)); return { p: [x, 0, 0], r: [0, 0, -1], u: [0, 1, 0], w: 0.36 - 0.075 * worn, h: 0.36 - 0.075 * worn }; });
  sweep(kit, rings, { color: '#6b4c38', alt: '#7a5a43', round: LOW ? 7 : 12, ends: [0.2, 0.2] });
  for (const s of [-1, 1]) lash(kit, [s * 1.42, 0, 0], [1, 0, 0], 0.187, 5, 0.021, true);
  const g = kit.build(), p = g.getAttribute('position'), c = g.getAttribute('color'), a = g.getAttribute('aSurf'), bent = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), worn = smoothstep(0.72, 0.4, Math.abs(x) + 0.12 * noise3(x * 6, p.getY(i) * 9, p.getZ(i) * 9)), scoop = mix(FRESH.honey, FRESH.pale, noise3(x * 9, p.getY(i) * 7, 2));
    if (worn > 0) { c.setXYZ(i, lerp(c.getX(i), scoop[0], worn), lerp(c.getY(i), scoop[1], worn), lerp(c.getZ(i), scoop[2], worn)); if (worn > 0.5) a.setX(i, Kind.wood); }
    // Pulled out of true by everything behind the doors.
    const k = 1 - (x / reach) ** 2;
    bent.set([x, p.getY(i) + 0.035 * k, p.getZ(i) + 0.19 * k * k], i * 3);
  }
  g.morphAttributes.position = [new BufferAttribute(bent, 3)];
  return g;
}

// ---------------------------------------------------------------- the aqueduct

const TUNNEL = 12.4;
const inside = (s: number) => lerp(1.74, 1.26, smoothstep(3.0, 5.6, s));

function aqueduct(kit: Kit, lamps: Lamp[]): void {
  const dark = (moss = 0): Wood => ({ color: pick(kit, TAR), alt: pick(kit, OAK), moss });
  for (const s of [1.85, 3.5, 5.2, 6.9, 8.6, 10.3]) {
    const g = frame(s), w = inside(s);
    spar(kit, on(g, -w - 0.55, -0.72), on(g, w + 0.55, -0.72), 0.22, 0.24, { color: pick(kit, BARK), round: LOW ? 5 : 7, moss: 0.4, ends: [0.2, 0.2] });
    for (const side of [-1, 1]) {
      spar(kit, on(g, side * (w + 0.13), -0.95), on(g, side * (w + 0.05), 2.12), 0.19, 0.21, { ...dark(0.2), up: TIP });
      spar(kit, on(g, side * (w + 0.3), 2.0), on(g, 0, 3.05), 0.14, 0.16, { ...dark(), up: TIP });
      if (!LOW) spar(kit, on(g, side * (w + 0.02), 1.6), on(g, side * (w - 0.42), 2.32), 0.1, 0.12, { ...dark(), up: TIP });
    }
  }
  for (const side of [-1, 1]) {
    along(kit, Array.from({ length: 7 }, (_, i) => { const s = lerp(1.35, 12.9, i / 6); return spot(s, side * (inside(s) + 0.12), -0.5 + kit.r(-0.02, 0.02)); }), 0.2, 0.28, { color: '#5c4234', alt: '#4c3830', moss: 0.5, ends: [0, 0.22] });
    // Upright boards with gaps for the light. Every so often one is missing.
    for (let s = 1.5, i = 0; s < TUNNEL - 0.6; i++) {
      const wide = kit.r(0.3, 0.52), g = frame(s + wide / 2), w = inside(s + wide / 2) + 0.23;
      if ((i + (side > 0 ? 3 : 0)) % 7 !== 5) spar(kit, on(g, side * (w + 0.02), kit.r(-0.62, -0.3)), on(g, side * w, kit.r(2.02, 2.14)), 0.05, wide, { ...dark(0.3), color: kit.r() < 0.12 ? '#9c6b3e' : pick(kit, TAR), up: TIP, ends: [-1, 0], steps: LOW ? 1 : 2 });
      s += wide + kit.r(0.07, 0.15);
    }
    for (let s = 1.0; s < TUNNEL + 0.3;) {
      const wide = kit.r(0.36, 0.56), g = frame(s + wide / 2), w = inside(s + wide / 2);
      spar(kit, on(g, side * (w + 0.62 + kit.r(-0.05, 0.07)), 2.0), on(g, side * kit.r(-0.03, 0.05), 3.3), 0.055, wide, { color: pick(kit, TAR), alt: '#6f5140', moss: 0.75, up: TIP, ends: [-1, 0], steps: 1 });
      s += wide + kit.r(0.05, 0.12);
    }
  }
  along(kit, Array.from({ length: 5 }, (_, i) => spot(lerp(0.75, 12.95, i / 4), 0, 3.3 + kit.r(-0.03, 0.03))), 0.24, 0.22, { color: '#5c4234', round: LOW ? 5 : 7, moss: 0.9, ends: [0, 0.24] });
  for (let i = 0; i < (LOW ? 5 : 16); i++) { const s = kit.r(1.6, 12.2), u = kit.r(-1.4, 1.4); cushion(kit, spot(s, u, 3.36 - Math.abs(u) * 0.66), kit.r(0.12, 0.26), 0.5); }
  // The mouth: one bent trunk, gnawed bare the whole way round.
  const g = frame(TUNNEL), arch = curve([on(g, -1.62, -1.0), on(g, -1.52, 0.8), on(g, -1.36, 2.05), on(g, -0.78, 2.98), on(g, 0, 3.28), on(g, 0.78, 2.98), on(g, 1.36, 2.05), on(g, 1.52, 0.8), on(g, 1.62, -1.0)], LOW ? 2 : 8);
  gnawed(kit, arch, 0.4);
  lantern(kit, lamps, on(g, 0.0, 2.98), 0.7, 0.05, 6);
  legs(kit);
  catwalk(kit, lamps);
}

/** A trunk with every scrap of bark chewed off, row after row of tooth marks. */
function gnawed(kit: Kit, pts: V3[], thick: number): void {
  const n = LOW ? 6 : 11, bites = new Bites();
  const rings = pts.map((p, i) => {
    const dir = unit(sub(pts[Math.min(pts.length - 1, i + 1)], pts[Math.max(0, i - 1)])), r = unit(cross(TIP, dir)), u = cross(dir, r), fat = (thick / 2) * kit.r(0.92, 1.1);
    return { p, rim: Array.from({ length: n }, (_, j) => { const a = ((j + (i % 2) * 0.5) / n) * TAU + kit.r(-0.1, 0.1); return add(add(add(p, r, Math.cos(a) * fat), u, Math.sin(a) * fat), dir, kit.r(-0.05, 0.05)); }) };
  });
  for (let i = 1; i < rings.length; i++) for (let j = 0; j < n; j++) {
    // Rows are staggered by half a mark, so each one is a leaning diamond.
    const a = rings[i - 1], b = rings[i], q = (j + 1) % n, shift = i % 2 ? 0 : -1, corners = [a.rim[j], a.rim[q], b.rim[(q + shift + n) % n], b.rim[(j + shift + n) % n]], mid = times(corners.reduce((x, y) => add(x, y)), 0.25), core = mix(a.p, b.p, 0.5);
    bites.mark(corners, add(mid, unit(sub(core, mid)), thick * kit.r(0.04, 0.09)), [EDGE, EDGE, FRESH.pale, FRESH.pale], mix(FRESH.pale, FRESH.honey, kit.r(0, 0.9)), core);
  }
  bites.into(kit);
}

/** Tall crossed trestles where there is ground to stand on, and knees off the trunk where there is not. */
function legs(kit: Kit): void {
  const pole = (): Spar => ({ color: pick(kit, BARK), alt: '#4c3830', round: LOW ? 5 : 7, moss: 0.4, steps: LOW ? 2 : 4 });
  for (const [z, lean] of [[-33.0, -0.35], [-32.0, 0.3]]) {
    const foot = (x: number): V3 => [X(x), groundHeight(X(x), z + lean) - 0.3, z + lean], top = (x: number): V3 => [X(x), 13.85, z];
    const at = (side: number, y: number) => mix(foot(side * 3.0), top(side * 1.15), clamp((y + 0.3) / 14));
    for (const side of [-1, 1]) spar(kit, foot(side * 3.0), top(side * 1.15), 0.4, 0.4, { ...pole(), taper: 0.3, bow: 0.008 });
    spar(kit, add(top(-1.15), [-0.75, 0.05, 0]), add(top(1.15), [0.75, 0.05, 0]), 0.28, 0.26, { ...pole(), ends: [0.2, 0.2] });
    [[0.6, 5.4], [5.0, 9.6], [9.2, 13.2]].forEach(([a, b], i) => {
      for (const side of [-1, 1]) spar(kit, add(at(-side, a), [0, 0, side * 0.12]), add(at(side, b), [0, 0, side * 0.12]), 0.19, 0.19, { ...pole(), ends: [0.12, 0.12] });
      if (i) spar(kit, add(at(-1, a), [-0.4, 0.15, 0.14]), add(at(1, a), [0.4, 0.15, 0.14]), 0.2, 0.2, { ...pole(), ends: [0.14, 0.14] });
      if (!LOW) for (const side of [-1, 1]) lash(kit, at(side, b), [0, 1, 0], 0.22, 3, 0.026);
    });
  }
  for (const side of [-1, 1]) spar(kit, [X(1.1), 10.9, -26.1], [X(side * 1.2), 13.3, -27.8 - side * 0.2], 0.26, 0.26, { ...pole(), ends: [0, 0.16] });
}

/** Walkers' way: along the outside of the tunnel to a gap in the trough wall. */
const CATWALK: V3[] = curve([[X(-2.42), 14.24, -36.0], [X(-2.42), 14.02, -32.6], [X(-2.4), 13.72, -29], [X(-2.32), 13.55, -26.6], [X(-1.95), 13.5, -25.2], [X(-0.9), 13.48, -24.1]], 6);
function catwalk(kit: Kit, lamps: Lamp[]): void {
  let left = 0;
  for (let i = 1; i < CATWALK.length; i++) {
    const a = CATWALK[i - 1], b = CATWALK[i], l = far(a, b), dir = unit(sub(b, a)), side: V3 = unit([dir[2], 0, -dir[0]]);
    for (; left < l; left += LOW ? 0.5 : 0.33) {
      const p = add(a, dir, left);
      if (p[0] > X(-1.02)) break;
      spar(kit, add(p, side, -0.56 - kit.r(0, 0.08)), add(p, side, 0.56 + kit.r(0, 0.05)), LOW ? 0.44 : 0.28, 0.07, { color: pick(kit, OAK), alt: '#8b8078', moss: 0.3, steps: 1, ends: [-1, 0] });
    }
    left -= l;
  }
  const edge = CATWALK.slice(0, -5);
  for (const k of [-0.42, 0.4]) along(kit, edge.filter((_, i) => i % 3 === 0 || i === edge.length - 1).map((p) => add(p, [k, -0.13, 0])), 0.13, 0.17, { color: '#5c4234', moss: 0.4 });
  const posts = [0, 5, 10, 15, 20].map((i) => add(CATWALK[i], [-0.58, 0, 0]));
  posts.forEach((p, i) => {
    spar(kit, add(p, [0, -0.3, 0]), add(p, [kit.r(-0.05, 0.03), 0.9, 0]), 0.13, 0.13, { color: pick(kit, BARK), round: LOW ? 5 : 6, moss: 0.3, ends: [0, 0.12] });
    spar(kit, add(p, [0.1, -0.22, 0]), add(p, [1.45, -0.62, 0]), 0.13, 0.15, { color: '#5c4234', moss: 0.3, ends: [0.1, 0] });
    if (i) kit.tube(sag(add(posts[i - 1], [0, 0.78, 0]), add(p, [0, 0.78, 0]), 0.15, LOW ? 4 : 8), 0.028, { color: ROPE, kind: 'cloth' }, LOW ? 3 : 5, false);
  });
  lantern(kit, lamps, add(posts[2], [0.02, 1.4, 0]), 0.8, 0.07, 6.5);
  spar(kit, add(posts[2], [0, 0.7, 0]), add(posts[2], [0.02, 1.5, 0]), 0.08, 0.08, { color: '#5c4234', round: 5 });
}

// ---------------------------------------------------------------- the flume

/** Where the boom passes through the trough, and where the catwalk joins it. The walls are bitten down here. */
const FORD = 24.1, STEP_IN = 14.3;
const cutDown = (s: number, side: number) => Math.abs(s - FORD) < 0.85 || (side > 0 && Math.abs(s - STEP_IN) < 0.6);

/** A plank that follows the ride. */
function strake(kit: Kit, s0: number, s1: number, step: number, u: (s: number) => number, v: number, w: number, h: number, lean: number, wood: Wood, nibbled = 0): void {
  const n = Math.max(1, Math.round((s1 - s0) / step)), sag = kit.r(-0.012, 0.012);
  sweep(kit, Array.from({ length: n + 1 }, (_, i) => {
    const s = lerp(s0, s1, i / n), g = frame(s), bite = kit.r() < nibbled ? kit.r(0.35, 1) : 0, c = Math.cos(lean), q = Math.sin(lean);
    return { p: on(g, u(s), v - bite * 0.03 + sag + kit.r(-0.007, 0.007)), r: add(times(g.r, c), g.u, -q), u: add(times(g.u, c), g.r, q), w, h: h - bite * 0.06, bite: bite * 0.85 };
  }), wood);
}

function trough(kit: Kit, from: number, to: number): void {
  const mend = ['#c99c63', '#8f4a2e', '#56618f', '#cfa36c'];
  for (const side of [-1, 1]) for (const level of [0, 1]) {
    for (let s = from, i = level; s < to; i++) {
      const len = kit.r(2.1, 3.7);
      let end = Math.min(to, s + len);
      if (to - end < 1) end = to;
      const patched = level === 1 && s > 10 && i % 5 === (side > 0 ? 1 : 3), color = s < 5 ? pick(kit, TAR) : patched ? pick(kit, mend) : pick(kit, OAK), lap = i % 2 ? 0.02 : -0.012;
      const wood: Wood = { color, alt: patched ? color : pick(kit, OAK), moss: level ? 0.22 : 0.4, ends: s < 5 ? [0, 0] : LOW ? [-1, -1] : [0.06, 0.09] };
      const lay = (a: number, b: number) => { if (b - a > 0.3) strake(kit, a, b, LOW ? 1.9 : level ? 0.88 : 1.5, (q) => side * (half(q) + (level ? 0.105 : 0.05) + lap), level ? 0.19 : -0.13, 0.07, level ? 0.33 : 0.34, side * 0.14, wood, level && s > 5 ? 0.36 : 0); };
      // The upper planks stop short where people cross.
      const gap = level ? [FORD - 0.85, FORD + 0.85, STEP_IN - 0.6, STEP_IN + 0.6].filter((q) => q > s && q < end) : [];
      let a = s;
      for (const q of [...gap, end]) { if (!level || !cutDown((a + q) / 2, side)) lay(a - 0.06, q + 0.06); a = q; }
      s = end;
    }
  }
  // Split logs make the bed. From the town you mostly see their bark.
  for (const u of LOW ? [-0.42, 0.42] : [-0.5, 0, 0.5]) for (let s = Math.max(from, 1.4); s < to;) {
    const end = to - s < 5 ? to : s + kit.r(2.8, 4.4);
    if (!(s < FORD && end > FORD)) strake(kit, s, end + 0.05, LOW ? 2.5 : 1.7, (q) => u * (half(q) / 0.7), -0.31, LOW ? 0.92 : 0.56, 0.24, 0, { color: pick(kit, BARK), alt: '#4c3830', round: LOW ? 5 : 6, moss: 0.25, ends: [0, 0] });
    else for (const [a, b] of [[s, FORD - 0.7], [FORD + 0.7, end]]) strake(kit, a, b, LOW ? 2.5 : 1.7, () => u, -0.31, LOW ? 0.92 : 0.56, 0.24, 0, { color: pick(kit, BARK), alt: '#4c3830', round: LOW ? 5 : 6, moss: 0.25, ends: [0.05, 0.05] });
    s = end;
  }
}

/** Cross-logs, stakes and bent hoops that hold the planks together. */
function ribs(kit: Kit): void {
  for (let s = 13.2, i = 0; s < END - 3.2; i++, s += kit.r(2.25, 3.0) * (LOW ? 1.8 : 1)) {
    if (Math.abs(s - FORD) < 1 || Math.abs(s - STEP_IN) < 0.8) continue;
    const g = frame(s), w = half(s);
    if (i % 3 === 1) {
      // A withy bent green round the outside and tied at the rim.
      along(kit, Array.from({ length: LOW ? 7 : 11 }, (_, k) => { const a = lerp(-0.12, Math.PI + 0.12, k / (LOW ? 6 : 10)); return on(g, Math.cos(a) * (w + 0.2) * (1 + 0.05 * Math.sin(a * 2) ** 2), 0.4 - Math.pow(Math.abs(Math.sin(a)), 0.55) * 0.9 * Math.sign(Math.sin(a))); }), 0.075, 0.055, { color: '#7d6a3c', alt: '#6d5a34', round: LOW ? 4 : 5, ends: [0.05, 0.05] }, g.f);
      for (const side of [-1, 1]) lash(kit, on(g, side * (w + 0.17), 0.3), g.u, 0.06, 2, 0.02);
    } else {
      spar(kit, on(g, -w - kit.r(0.3, 0.42), -0.5), on(g, w + kit.r(0.3, 0.46), -0.5), 0.2, 0.2, { color: pick(kit, BARK), alt: '#5c4234', round: LOW ? 5 : 6, moss: 0.4, ends: [0.13, 0.13], steps: LOW ? 1 : 2 });
      for (const side of [-1, 1]) {
        spar(kit, on(g, side * (w + 0.22), -0.62), on(g, side * (w + 0.27 + kit.r(0, 0.04)), kit.r(0.38, 0.56)), 0.09, 0.1, { color: pick(kit, OAK), alt: '#6b4c38', moss: 0.15, ends: [0.08, 0.1], steps: 1, up: g.f });
        if (!LOW && side > 0) lash(kit, on(g, side * (w + 0.24), -0.46), g.f, 0.12, 2, 0.022);
      }
    }
    if (i % 4 === 0) beard(kit, on(g, kit.r(-0.5, 0.5), -0.44), kit.r(0.35, 0.9));
    if (i % 2 === 0) cushion(kit, on(g, (i % 4 ? 1 : -1) * (w + 0.13), 0.34), kit.r(0.09, 0.17), 0.45);
  }
}

/** Stretches of the ride with a window, the banner or the balcony's back room behind them. No bracket goes there. */
const KEEP_CLEAR: [number, number][] = [[26, 28.7], [59.7, 61.8], [73.5, 77], [78.7, 80.5], [82.5, 84.5]];

/** Brackets off the trunk all the way round, and long leaning poles under the outside. */
function props(kit: Kit): void {
  const bark = (): Spar => ({ color: pick(kit, BARK), alt: '#4c3830', round: LOW ? 5 : 7, moss: 0.45 });
  const bracket = (s: number) => {
    const g = frame(s), out = unit([g.at[0] - TREE.x, 0, g.at[2] - TREE.z]), r = Math.hypot(g.at[0] - TREE.x, g.at[2] - TREE.z), y = g.at[1];
    const p = (d: number, h: number): V3 => [TREE.x + out[0] * d, h, TREE.z + out[2] * d], tilt = Math.sin(bankAt(s));
    spar(kit, p(4.5, y - 0.62 - tilt * 2), p(r + 0.95 + kit.r(0, 0.3), y - 0.62 + tilt * 1.1), 0.34, 0.34, { ...bark(), ends: [0, 0.24], taper: 0.2 });
    spar(kit, p(4.6, y - 2.75), p(r + 0.1, y - 0.76), 0.27, 0.27, { ...bark(), ends: [0, 0.13], bow: 0.03 });
    if (!LOW) lash(kit, p(r - 0.12, y - 0.74), out, 0.225, 4, 0.026);
  };
  for (let s = 28.8; s < 116; s += kit.r(4.4, 5.4) * (LOW ? 1.4 : 1)) { const taken = KEEP_CLEAR.find(([a, b]) => s > a && s < b); if (taken) s = taken[1]; bracket(s); }
  // [distance along the ride, how far the foot stands out, how far round it leans]
  for (const [s, out, round] of [[31, 2.6, 0.12], [38, 2.2, -0.1], [44, 2.5, 0.12], [62.5, 2.3, 0.12], [83, 1.7, -0.1], [89.5, 1.5, 0.12], [103.5, 1.6, 0.1], [111.5, 1.9, -0.06]]) {
    const g = frame(s), a = Math.atan2(g.at[0] - TREE.x, g.at[2] - TREE.z), r = Math.hypot(g.at[0] - TREE.x, g.at[2] - TREE.z);
    const x = TREE.x + Math.sin(a + round) * (r + out), z = TREE.z + Math.cos(a + round) * (r + out), y = groundHeight(x, z);
    const top: V3 = [TREE.x + Math.sin(a) * (r + 0.72), g.at[1] - 0.42, TREE.z + Math.cos(a) * (r + 0.72)];
    spar(kit, [x, y - 0.35, z], top, 0.36, 0.36, { ...bark(), steps: LOW ? 3 : 6, taper: 0.42, bow: 0.013, ends: [0, 0.16] });
    if (!LOW) lash(kit, add(top, [0, -0.35, 0]), [0, 1, 0], 0.15, 4, 0.028);
    skirt(kit, [x, y, z], 0.42);
  }
}
/** Nothing touches bare ground. */
function skirt(kit: Kit, at: V3, r: number): void {
  for (let i = 0; i < (LOW ? 3 : 7); i++) {
    const a = (i / (LOW ? 3 : 7)) * TAU + kit.r(-0.3, 0.3), d = r * kit.r(0.75, 1.3), p: V3 = [at[0] + Math.sin(a) * d, at[1] + 0.03, at[2] + Math.cos(a) * d];
    if (i % 3 === 0) kit.rock(p[0], p[1], p[2], kit.r(0.12, 0.24), kit.r(0.08, 0.15), kit.r(0.1, 0.2), { color: '#8d8c88', kind: 'stone', moss: 0.7 }, 3); else cushion(kit, p, kit.r(0.12, 0.24), 0.6);
  }
}

/** Little lanterns on hooked posts, lit in the order you pass them. */
function roadLights(kit: Kit, lamps: Lamp[]): void {
  for (let s = 20.6, i = 0; s < END - 6; i++, s += 8.3) {
    const g = frame(s), side = i % 4 === 3 ? -1 : 1, w = half(s) + 0.3, reach = 0.34 * side;
    const root = on(g, side * w, -0.55), top = add(on(g, side * (w + 0.05), 0), [0, 1.42, 0]), out = times(g.r, reach);
    along(kit, curve([root, add(mix(root, top, 0.55), out, 0.12), top, add(add(top, out, 0.6), [0, 0.1, 0]), add(add(top, out, 1.15), [0, 0.0, 0])], LOW ? 1 : 2), 0.085, 0.085, { color: '#6b4c38', alt: '#8a5a34', round: LOW ? 4 : 6, ends: [0.08, 0.05] }, g.f, (t) => 1 - 0.4 * t);
    lash(kit, on(g, side * (w + 0.0), 0.28), g.u, 0.075, 3, 0.018);
    lantern(kit, lamps, add(add(top, out, 1.1), [0, -0.1, 0]), 0.72, 0.1 + 0.35 * ((s - 18) / (END - 18)), 6.2);
  }
}

/** Things left behind by people in a hurry. */
function oddments(kit: Kit): void {
  // Somebody's hat, still on the stake that took it.
  const stake = spot(33.6, half(33) + 0.27, 0), brim = add(stake, [0, 0.72, 0]);
  spar(kit, spot(33.6, half(33) + 0.24, -0.6), brim, 0.09, 0.09, { color: '#6b4c38', round: 5, steps: 1 });
  kit.turned([[0.02, 0.0], [0.27, -0.045], [0.255, -0.01], [0.14, 0.03], [0.12, 0.13], [0.06, 0.27], [0.09, 0.36], [0, 0.39]], { color: '#3c4a86', kind: 'cloth', vary: 0.04 }, LOW ? 6 : 11, ...brim);
  kit.turned([[0.147, 0.03], [0.138, 0.085]], { color: '#f2e2be', kind: 'cloth', vary: 0.02 }, LOW ? 6 : 11, ...brim);
  // A warning before the jump, chewed by someone who had just been over it: water going up, and a beaver going down.
  const g = frame(111.4), foot = on(g, 1.06, -0.6), top = add(foot, [-0.05, 1.75, 0]), face = add(top, [-0.02, -0.28, -0.09]);
  spar(kit, foot, add(top, [0, 0.1, 0]), 0.12, 0.12, { color: '#6b4c38', alt: '#7a5a43', round: LOW ? 4 : 6, ends: [0, 0.1] });
  for (const [y, w, tilt, color] of [[0.13, 0.36, 0.03, '#8a5a34'], [-0.12, 0.4, -0.02, '#9c6b3e']] as const) spar(kit, add(face, [w, y + tilt, 0.02]), add(face, [-w, y - tilt, 0.02]), 0.05, 0.235, { color, alt: '#7a4e30', ends: [0.06, 0.07], steps: 1 });
  for (const [x, y, dx, dy, w] of [[-0.17, -0.13, -0.07, 0.07, 0.02], [-0.08, -0.08, -0.035, 0.1, 0.022], [0.02, -0.06, 0.005, 0.12, 0.022], [0.12, -0.08, 0.045, 0.1, 0.022], [0.2, -0.13, 0.075, 0.06, 0.02], [0.02, 0.14, 0.1, -0.045, 0.045], [0.14, 0.115, 0.03, 0.05, 0.03]]) nick(kit, add(face, [x, y, -0.03]), [dx, dy, 0], w);
}

/** The proud end: the sides sweep up like a sledge and the bed ends in five big bites. */
function skiJump(kit: Kit, lamps: Lamp[]): void {
  const from = END - 3.6;
  [-0.56, -0.28, 0, 0.28, 0.56].forEach((u, i) => {
    const over = [0.12, 0.3, 0.42, 0.26, 0.16][i];
    sweep(kit, Array.from({ length: LOW ? 5 : 9 }, (_, k) => { const s = lerp(from, END, k / (LOW ? 4 : 8)), g = frame(s), more = k === (LOW ? 4 : 8) ? over : 0; return { p: add(on(g, u, -0.3), g.f, more), r: g.r, u: g.u, w: 0.31, h: 0.3 }; }), { color: pick(kit, ['#a9713f', '#9c6b3e', '#b57a42']), alt: '#8a5a34', round: LOW ? 6 : 9, kind: 'wood', ends: [0, 0.3] });
  });
  for (const side of [-1, 1]) {
    // The runner: a whole trunk split and bent, rising into a horn.
    const steps = LOW ? 7 : 14, horn = (t: number): V3 => {
      const g = frame(lerp(END - 4.2, END, Math.min(1, t * 1.25))), past = Math.max(0, t - 0.8) / 0.2, rise = Math.max(0, (t - 0.5) / 0.5) ** 2.2;
      return add(on(g, side * (0.86 + 0.2 * rise), 0.16 + 0.26 * smoothstep(0.1, 0.8, t) + 0.95 * rise), g.f, past * 0.5);
    };
    along(kit, Array.from({ length: steps + 1 }, (_, k) => horn(k / steps)), 0.22, 0.3, { color: '#8a5a34', alt: '#a9713f', round: LOW ? 6 : 10, kind: 'wood', moss: 0.15, ends: [0.1, 0.34] }, [0, 1, 0], (t) => 1.08 - 0.42 * t * t);
    for (const t of [0.34, 0.62]) lash(kit, horn(t), unit(sub(horn(t + 0.03), horn(t - 0.03))), 0.15, 5, 0.024, true);
    const peg = add(horn(0.94), [0, -0.12, 0.1]);
    spar(kit, add(peg, [-0.29, 0.015, 0]), add(peg, [0.29, -0.015, 0]), 0.05, 0.05, { color: '#8a5a34', ends: [0.04, 0.04], steps: 1 });
    lash(kit, peg, [1, 0, 0], 0.05, 4, 0.014, true);
    pennant(kit, add(peg, [0, 0, -0.1]), side);
    // Crossed legs down to the bank.
    const g = frame(END - 1.5), top = on(g, side * 0.86, -0.52), foot: V3 = [g.at[0] - side * 1.35, 0, g.at[2] + side * 0.35];
    foot[1] = groundHeight(foot[0], foot[2]);
    spar(kit, add(foot, [0, -0.35, 0]), add(top, [side * 0.12, 0.3, 0]), 0.33, 0.33, { color: pick(kit, BARK), alt: '#4c3830', round: LOW ? 5 : 8, moss: 0.45, steps: LOW ? 2 : 5, taper: 0.25, ends: [0, 0.16] });
    skirt(kit, foot, 0.4);
    const rear = frame(END - 4.8), low: V3 = [rear.at[0] + side * 1.3, 0, rear.at[2] - 0.6];
    low[1] = groundHeight(low[0], low[2]);
    spar(kit, add(low, [0, -0.35, 0]), on(rear, -side * 0.92, -0.45), 0.3, 0.3, { color: pick(kit, BARK), alt: '#4c3830', round: LOW ? 5 : 7, moss: 0.45, steps: LOW ? 2 : 4, taper: 0.25, ends: [0, 0.14] });
    skirt(kit, low, 0.36);
  }
  for (const s of [END - 0.35, END - 1.5, END - 2.7]) { const g = frame(s); spar(kit, on(g, -1.18, -0.53), on(g, 1.2, -0.53), 0.23, 0.23, { color: pick(kit, BARK), round: LOW ? 5 : 8, moss: 0.35, ends: [0.17, 0.17], steps: 2 }); }
  const g = frame(END - 1.5), post = on(g, 1.12, 0);
  along(kit, curve([on(g, 1.05, -0.6), add(post, [0, 0.9, 0]), add(post, [-0.05, 1.75, 0]), add(post, [-0.36, 2.02, 0.1])], LOW ? 1 : 3), 0.1, 0.1, { color: '#6b4c38', round: 6, ends: [0.08, 0.06] }, TIP);
  lantern(kit, lamps, add(post, [-0.36, 1.95, 0.1]), 1, 0.44, 8.5);
}
function pennant(kit: Kit, at: V3, side: number): void {
  const pos: number[] = [], nrm: number[] = [], uv: number[] = [], idx: number[] = [];
  for (const face of [1, -1]) for (let i = 0; i <= 5; i++) for (const e of [-1, 1]) {
    const t = i / 5, wave = Math.sin(t * 5 + side) * 0.07 * t;
    pos.push(at[0] + e * 0.2 * (1 - 0.82 * t), at[1] - t * 0.95, at[2] + 0.1 + wave + face * 0.003); nrm.push(...unit([e * 0.25, 0.1 + Math.cos(t * 5 + side) * 0.3, face])); uv.push(t, e);
    const o = pos.length / 3 - 1;
    if (i && e > 0) { const q = [o - 3, o - 2, o - 1, o - 2, o, o - 1]; idx.push(...(face < 0 ? [q[0], q[2], q[1], q[3], q[5], q[4]] : q)); }
  }
  kit.tris(pos, nrm, uv, idx, { color: '#3c4a86', kind: 'cloth', vary: 0.04 });
}

// ---------------------------------------------------------------- the boom and the bell

/** Down through the ford at ankle depth, then out over the town. */
const BOOM_LINE: V3[] = curve([[...BOOM.from], [0.86, 12.88, -16.7], [0.66, 12.86, -14.6], [0.36, 13.06, -12], [BOOM.to[0], BOOM.to[1], BOOM.to[2]], [0, 13.45, -7.95]], 4);
function boom(kit: Kit): void {
  const pts = LOW ? BOOM_LINE.filter((_, i) => i % 2 === 0) : BOOM_LINE, girth = (t: number) => 1 - 0.34 * smoothstep(0.35, 1, t);
  // Three boards sprung from one trunk, the middle one longest.
  [-0.355, 0, 0.355].forEach((u, i) => {
    const cut = [1, 0, 2][i];
    along(kit, pts.slice(0, pts.length - (LOW ? Math.min(cut, 1) : cut)).map((p, k) => add(p, [u * girth(k / pts.length), -0.06 + (i === 1 ? 0.012 : 0), 0])), 0.35, 0.12, { color: ['#9c6b3e', '#b57a42', '#8a5a34'][i], alt: ['#86603f', '#a9713f', '#9c6b3e'][i], ends: [0.1, 0.26] }, [0, 1, 0], girth);
  });
  const spine = pts.filter((p) => p[2] > -17.6 && p[2] < -9.6);
  along(kit, spine.map((p) => add(p, [0, -0.26, 0])), 0.34, 0.32, { color: '#6b4c38', alt: '#5c4234', round: LOW ? 6 : 9, moss: 0.4, ends: [0, 0.4] }, [0, 1, 0], (t) => 1.1 - 0.62 * t);
  for (let i = 1; i < BOOM_LINE.length - 1; i += LOW ? 4 : 2) {
    const p = BOOM_LINE[i];
    if (p[2] > -16.4 && p[2] < -14.4) continue;
    const w = 0.62 * girth(i / BOOM_LINE.length);
    spar(kit, add(p, [-w, 0.01, 0]), add(p, [w, 0.01 + kit.r(-0.01, 0.01), kit.r(-0.05, 0.05)]), 0.12, 0.05, { color: '#9c6b3e', alt: '#86603f', ends: [0.05, 0.05], steps: 1, up: [0, 1, 0] });
  }
  // Rails for the first few steps only. After that you are on your own.
  for (const side of [-1, 1]) {
    const posts = [[-18.1, 0.95], [-16.9, 0.88], [-13.6, 0.8], [-12.1, 0.7]].map(([z, h]) => { const p = BOOM_LINE.reduce((a, b) => (Math.abs(b[2] - z) < Math.abs(a[2] - z) ? b : a)); return { p: add(p, [side * 0.6, -0.2, 0]), h }; });
    posts.forEach(({ p, h }, i) => {
      spar(kit, p, add(p, [side * 0.05, h + 0.2, 0]), 0.11, 0.11, { color: pick(kit, BARK), round: LOW ? 5 : 6, moss: 0.2, ends: [0, 0.12] });
      if (i % 2) kit.tube(sag(add(posts[i - 1].p, [side * 0.045, posts[i - 1].h, 0]), add(p, [side * 0.045, h, 0]), 0.12, LOW ? 4 : 8), 0.026, { color: ROPE, kind: 'cloth' }, LOW ? 3 : 5, false);
    });
  }
  // A coil of spare rope, one end trailing over the side.
  const c = add(BOOM_LINE[13], [-0.2, 0.05, 0]);
  kit.tube(Array.from({ length: LOW ? 20 : 46 }, (_, i) => { const a = i * (LOW ? 0.95 : 0.42), r = 0.2 + 0.028 * Math.sin(i * 0.7); return add(c, [Math.cos(a) * r, 0.02 + (i / (LOW ? 20 : 46)) * 0.17, Math.sin(a) * r]); }), 0.03, { color: ROPE, kind: 'cloth', vary: 0.08 }, LOW ? 3 : 5);
  kit.tube(curve([add(c, [-0.2, 0.05, 0.05]), add(c, [-0.36, 0.03, 0.2]), add(c, [-0.44, -0.35, 0.24]), add(c, [-0.42, -1.05, 0.22])], 3), 0.027, { color: ROPE, kind: 'cloth' }, LOW ? 3 : 5);
  // What keeps the tail of the plank down: a log across it, and stones.
  spar(kit, [0.72, 13.02, -18.27], [2.2, 13.0, -18.2], 0.24, 0.24, { color: '#7a5a43', alt: '#5c4234', round: LOW ? 5 : 8, moss: 0.4, ends: [0.14, 0.16] });
  for (const x of [0.8, 1.42]) lash(kit, [x, 12.99, -18.25], [1, 0, 0], 0.155, 3, 0.024);
  for (const [x, z, r] of [[1.86, -18.55, 0.3], [2.1, -17.95, 0.24], [1.68, -17.98, 0.17]]) kit.rock(x, 12.66 + r * 0.4, z, r, r * 0.8, r, { color: '#8d8c88', kind: 'stone', moss: 0.6 }, LOW ? 4 : 6);
  lash(kit, [0, 13.36, BELL.z], [0, 0, 1], 0.24, 6, 0.028, true);
}

const PIN: V3 = [BELL.x, 13.2, BELL.z], TALL = 1.16, YOKE = BELL.lip + TALL;
/** The bell, measured from the top of its yoke. Old brass gone green, bright where it has been bitten. */
function bellShape(): BufferGeometry {
  const kit = new Kit(41), sides = LOW ? 16 : 28, R = BELL.radius;
  const outer: [number, number][] = [[0.02, -0.17], [0.13, -0.175], [0.24, -0.22], [0.31, -0.31], [0.335, -0.42], [0.35, -0.435], [0.35, -0.475], [0.34, -0.49], [0.355, -0.66], [0.385, -0.82], [0.43, -0.95], [0.465, -0.98], [0.47, -1.02], [0.5, -1.05], [R, -1.13], [R + 0.005, -TALL], [R - 0.05, -TALL + 0.005]];
  const inner: [number, number][] = [[R - 0.05, -TALL + 0.005], [0.43, -1.0], [0.34, -0.7], [0.3, -0.4], [0, -0.25]];
  // Extra rows, so the verdigris can run down it in streaks.
  const skin = LOW ? outer : outer.flatMap(([r, y], i): [number, number][] => { const next = outer[i + 1]; if (!next) return [[r, y]]; const n = Math.max(1, Math.ceil((y - next[1]) / 0.07)); return Array.from({ length: n }, (_, k) => [lerp(r, next[0], k / n), lerp(y, next[1], k / n)]); });
  const green = hex('#7fa583'), bronze = hex('#b48440'), dark = hex('#4b4a35'), bright = hex('#f2c566');
  const bites = [0.4, 1.15, 2.7, 4.4, 5.3];
  for (const [shape, face] of [[skin, 1], [inner, -1]] as const) {
    const pos: number[] = [], nrm: number[] = [], uv: number[] = [], col: number[] = [], idx: number[] = [];
    shape.forEach(([r, y], i) => {
      const [r0, y0] = shape[Math.max(0, i - 1)], [r1, y1] = shape[Math.min(shape.length - 1, i + 1)], l = Math.hypot(r1 - r0, y1 - y0) || 1, nr = -(y1 - y0) / l, ny = (r1 - r0) / l;
      for (let j = 0; j <= sides; j++) {
        const a = (j / sides) * TAU, near = Math.min(...bites.map((b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))))), bit = clamp(1 - near / 0.17) * smoothstep(-0.98, -1.13, y);
        const dent = 1 + 0.02 * (noise3(Math.cos(a) * 1.5 + 4, y * 3, Math.sin(a) * 1.5) - 0.5), rr = r * dent - bit * 0.05, yy = y + bit * 0.075;
        pos.push(Math.sin(a) * rr, yy, Math.cos(a) * rr);
        nrm.push(...unit([Math.sin(a) * nr, ny, Math.cos(a) * nr]));
        uv.push(a, y);
        const age = smoothstep(0.50, 0.70, noise3(Math.cos(a) * 1.6 + 9, y * 1.8, Math.sin(a) * 1.6) * 0.5 + noise3(Math.cos(a) * 7, y * 2.2, Math.sin(a) * 7) * 0.5 + 0.10 * smoothstep(-0.6, -0.25, y) - 0.2 * smoothstep(-0.9, -1.12, y)), band = Math.abs(y + 0.455) < 0.03 || Math.abs(y + 1.0) < 0.025 ? 0.6 : 0;
        col.push(...(face < 0 ? times(dark, 0.6) : mix(mix(mix(bronze, green, age), bronze, band), bright, Math.max(bit, i === shape.length - 2 ? 0.45 : 0))));
        if (i && j) { const o = i * (sides + 1) + j, q = [o - sides - 2, o - 1, o - sides - 1, o - sides - 1, o - 1, o]; idx.push(...q); }
      }
    });
    kit.tris(pos, nrm, uv, idx, { color: '#fff', kind: 'brass' }, col);
  }
  // Wooden yoke, chewed at both ends, and the rope that goes over it.
  spar(kit, [-0.44, -0.07, 0], [0.44, -0.05, 0.01], 0.17, 0.19, { color: '#8a5a34', alt: '#9c6b3e', ends: [0.15, 0.15], bow: 0.03 });
  for (const x of [-0.13, 0.13]) lash(kit, [x, -0.1, 0], [1, 0, 0], 0.125, 4, 0.02, true);
  lash(kit, [0, -0.04, 0], [0, 0, 1], 0.12, 3, 0.03);
  spar(kit, [0, -0.3, 0], [0.01, -0.86, 0], 0.035, 0.035, { color: ROPE, round: 5, kind: 'cloth' });
  spar(kit, [0.01, -0.82, 0], [0.01, -1.2, 0.01], 0.15, 0.15, { color: '#9c6b3e', kind: 'wood', round: 7, ends: [0.05, 0.1] });
  return kit.build();
}

// ---------------------------------------------------------------- moving water

/** Uniforms only this ride uses. */
const G = {
  uDoorMap: { value: null as DataTexture | null },
  /** Light coming through the shut doors, 0 once they are open. */
  uDoor: { value: 1 },
  uStrain: { value: 0 },
  /** Extra depth behind the gate, in metres. */
  uHead: { value: 0 },
  /** How far the water behind the gate has run. */
  uPool: { value: 0 },
};
const DOOR_GLSL = /* glsl */ `
uniform sampler2D uDoorMap; uniform float uDoor, uStrain, uHead, uPool;
const vec3 DOOR = vec3(${GATE.x.toFixed(3)}, 16.2, ${FRONT.toFixed(3)});
vec3 doorAt(vec2 xy, float blur) {
  vec2 q = vec2((xy.x - DOOR.x + 1.6) / 3.2, (xy.y - 14.6) / 2.9);
  if (q.x < 0.0 || q.x > 1.0 || q.y < 0.0 || q.y > 1.0) return vec3(0.0);
  return textureLod(uDoorMap, q, blur).rgb;
}
float doorFlicker() { return uDoor * (1.0 + uStrain * (0.35 + 0.35 * sin(uTime * 23.0) * sin(uTime * 37.0 + 1.0)) + 0.06 * sin(uTime * 3.1)); }
`;

/** Fast water in a narrow place. uv.x runs across, aRun along in metres, aRush is how white and ragged it is. */
function rushMaterial(): ShaderMaterial {
  return new ShaderMaterial({
    transparent: true, depthWrite: false, side: DoubleSide, defines: { LAMPS: quality.lamps },
    uniforms: { ...U, ...G, uRipple: fallMaterial().uniforms.uRipple },
    vertexShader: /* glsl */ `
      attribute float aRun, aRush; attribute vec3 aDir;
      varying vec3 vW, vN, vD; varying vec2 vUv2; varying float vRun, vRush;
      uniform float uTime, uHead;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        float pool = 1.0 - smoothstep(${(FRONT - GATE.z - 0.15).toFixed(2)}, ${(FRONT - GATE.z).toFixed(2)}, aRun);
        w.y += pool * uHead + max(1.0 - aRush, 0.0) * sin(aRun * 2.3 - uTime * 9.0 * (1.0 - pool) - uTime * 1.3) * 0.018 * (0.4 + uv.x * uv.x);
        vW = w.xyz; vN = normal; vD = aDir; vUv2 = uv; vRun = aRun; vRush = aRush;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vW, vN, vD; varying vec2 vUv2; varying float vRun, vRush; uniform sampler2D uRipple;
      ${GLSL_WORLD} ${DOOR_GLSL}
      void main() {
        float pool = 1.0 - smoothstep(0.9, ${(FRONT - GATE.z).toFixed(2)}, vRun);
        float go = mix(vRun - uTime * 6.4, vRun * 0.8 - uPool, step(0.5, pool)), x = vUv2.x;
        vec4 a = texture2D(uRipple, vec2(go * 0.17, x * 0.45)), b = texture2D(uRipple, vec2(go * 0.36 + 0.3, x * 0.9 + uTime * 0.05));
        float streak = texture2D(uDetail, vec2(go * 0.045, x * 0.62)).g * 0.6 + texture2D(uDetail, vec2(go * 0.11, x * 1.7 + 0.4)).g * 0.4;
        vec3 T = normalize(vD), N = normalize(vN), B = cross(T, N);
        vec2 slope = (a.xy * 2.0 - 1.0) * 0.30 + (b.xy * 2.0 - 1.0) * 0.20;
        vec3 n = normalize(N + (T * slope.x + B * slope.y) * mix(1.0, 0.55, pool)), v = normalize(cameraPosition - vW);
        if (dot(n, v) < 0.0) n = reflect(n, v);
        float fres = 0.05 + 0.95 * pow(clamp(1.0 - dot(n, v), 0.0, 1.0), 3.6);
        vec3 R = reflect(-v, n); R.y = abs(R.y);
        // No sun or sky gets into the gatehouse until the doors go, whatever the hour.
        float dark = 1.0 - smoothstep(mix(-3.4, 0.9, uDoor), ${(FRONT - GATE.z).toFixed(2)}, vRun);
        vec3 light = mix(uSunCol * 0.17 + uSkyMid * 0.44, vec3(0.045, 0.06, 0.10), dark);
        // The trunk fills half the sky from the flume, so half the shine is bark.
        vec2 tree = vec2(${TREE.x.toFixed(2)}, ${TREE.z.toFixed(2)}) - vW.xz;
        float bark = smoothstep(-0.1, 0.55, dot(normalize(R.xz + 0.0001), normalize(tree))) * (1.0 - vRush) * smoothstep(11.5, 16.0, vRun);
        vec3 refl = mix(mix(skyColor(R), uSkyMid * vec3(0.20, 0.13, 0.09), bark * 0.8), vec3(0.012, 0.016, 0.03), dark);
        vec3 body = mix(vec3(0.03, 0.26, 0.30), vec3(0.16, 0.68, 0.62), smoothstep(0.30, 0.72, streak)) * light * 1.35;
        vec3 c = mix(body, refl, clamp(fres, 0.0, 1.0));
        c += uSunCol * pow(max(dot(n, normalize(uSunDir + v)), 0.0), 140.0) * 0.8 * (1.0 - pool);
        for (int i = 0; i < LAMPS; i++) {
          vec3 L = uLamp[i].xyz - vW; float d = length(L), reach = uLamp[i].w * 1.6; if (d > reach) continue;
          c += uLampCol[i] * uLampPower * pow(max(dot(R, L / d), 0.0), 70.0) * 0.45 * (1.0 - d / reach) * (1.0 - pool);
        }
        c += body * lampLight(vW, N) * 2.0;
        // Shut doors shine in the channel: follow the mirrored ray back to the planks.
        if (pool > 0.01 && R.z > 0.02) {
          float t = (DOOR.z - vW.z) / R.z;
          c += doorAt(vW.xy + R.xy * t, 1.2 + t * 0.35) * doorFlicker() * pool * (0.55 + 2.2 * fres);
        }
        float side = 1.0 - smoothstep(0.0, 0.13, min(x, 1.0 - x)), lace = a.a * 0.55 + b.a * 0.45;
        float foam = max(side * smoothstep(0.26, 0.52, lace + side * 0.10), smoothstep(0.62, 0.82, streak + lace * 0.16) * 0.8) * mix(1.0, 0.10, pool);
        foam = mix(foam, smoothstep(0.30, 0.62, streak + lace * 0.30), vRush);
        vec3 white = mix(uSunCol * 0.12 + uSkyMid * 0.54, light, dark) * (0.80 + 0.42 * lace) + lampLight(vW, normalize(N + v)) * 0.75;
        c = mix(c, white, clamp(foam, 0.0, 0.94));
        float edge = smoothstep(0.0, 0.14, x) * smoothstep(1.0, 0.86, x);
        float ragged = smoothstep(0.26, 0.56, streak + edge * 0.5 - max(vRush - 1.0, 0.0) * 0.9);
        float alpha = mix(0.93, mix(0.62, 0.97, foam) * ragged * edge, clamp(vRush, 0.0, 1.0));
        if (vRush > 1.95) { // the wave: lumps of foam with green light coming through where it is thin
          float bulk = (vRush - 2.0) * 2.5, big = texture2D(uRipple, vec2(vRun * 0.22, x * 0.42)).b, fine = texture2D(uRipple, vec2(vRun * 0.75, x * 1.3)).a;
          float thick = smoothstep(0.30, 0.72, bulk * 0.62 + big * 0.42 + fine * 0.26 - 0.12), low = max(dot(n, vec3(0.0, 1.0, 0.0)), 0.0);
          vec3 thin = mix(vec3(0.03, 0.30, 0.34), vec3(0.22, 0.86, 0.74), bulk) * light * 1.5;
          c = mix(thin + refl * fres * 0.5, white * (0.62 + 0.42 * low + 0.45 * (big - 0.4) + 0.25 * fine), thick);
          alpha = mix(0.80, 1.0, thick) * smoothstep(0.0, 0.16, vUv2.y - 0.10 * fine) * smoothstep(1.0, 0.93, vUv2.y + 0.10 * (fine - 0.5));
        }
        if (pool > 0.5 && vRush > 0.5 && vRush < 1.5) { // a trickle on a dark wall is only there where it catches the light
          float glint = smoothstep(0.42, 0.78, streak + lace * 0.2) * edge;
          c = lampLight(vW, normalize(N + v)) * 0.9 + vec3(0.02, 0.03, 0.05); alpha = glint * 0.4; }
        if (vRush > 2.5) { vec2 q = vUv2 * 2.0 - 1.0; alpha = smoothstep(1.0, 0.55, dot(q, q)); c = white; }
        gl_FragColor = vec4(air(c, vW, cameraPosition), alpha);
      }`,
  });
}

interface Strand { at: V3; n: V3; dir: V3; wide: number; run: number; rush: number }
/** Sheets of water, `cols` quads wide, gathered into one geometry. */
class Sheets {
  private readonly P: number[] = []; private readonly N: number[] = []; private readonly D: number[] = []; private readonly T: number[] = []; private readonly R: number[] = []; private readonly W: number[] = []; private readonly I: number[] = [];
  add(rows: Strand[], cols: number, bow = 0): void {
    const quads: number[][] = [];
    rows.forEach((q, i) => {
      const side = unit(cross(q.dir, q.n));
      for (let j = 0; j <= cols; j++) {
        const x = j / cols - 0.5, p = add(add(q.at, side, x * q.wide), q.n, Math.cos(x * Math.PI) * bow * q.wide * clamp(q.rush));
        this.P.push(...p); this.N.push(...q.n); this.D.push(...q.dir); this.T.push(j / cols, i / (rows.length - 1)); this.R.push(q.run); this.W.push(q.rush);
        if (i && j) { const o = this.R.length - 1, a = o - cols - 2; quads.push([a, a + 1, o - 1, a + 1, o, o - 1]); }
      }
    });
    // Last rows first: the lower turn of the flume has to be drawn before the one above it.
    for (const q of quads.reverse()) this.I.push(...q);
  }
  build(): BufferGeometry {
    const g = new BufferGeometry();
    for (const [name, data, size] of [['position', this.P, 3], ['normal', this.N, 3], ['aDir', this.D, 3], ['uv', this.T, 2], ['aRun', this.R, 1], ['aRush', this.W, 1]] as const) g.setAttribute(name, new BufferAttribute(new Float32Array(data), size));
    g.setIndex(this.I);
    return g;
  }
}

function river(): BufferGeometry {
  const sheets = new Sheets(), rows: Strand[] = [], stop = SPOUT.s;
  for (let s = BACK; s < stop; s += LOW ? 0.8 : 0.4) {
    const g = frame(s), fly = Math.max(0, s - END);
    rows.push({ at: on(g, 0, 0), n: g.u, dir: g.f, wide: fly ? lerp(1.3, 1.75, clamp(fly / 7)) : half(s) * 1.99, run: s, rush: clamp((s - END + 0.5) / 1.4) });
  }
  rows.push({ at: SPOUT.at, n: frame(stop).u, dir: SPOUT.dir, wide: 1.75, run: stop, rush: 1.05 });
  sheets.add(rows, LOW ? 4 : 6, 0.12);
  // The apron of foam where the spout lands.
  const flat: V3 = unit([SPOUT.dir[0], 0, SPOUT.dir[2]]);
  sheets.add([0, 1, 2, 3, 4, 5].map((i) => ({ at: add([SPOUT.at[0], POND.water + 0.03, SPOUT.at[2]], flat, i * 0.42 - 0.7), n: [0, 1, 0] as V3, dir: flat, wide: 1.5 + Math.sin((i / 5) * Math.PI) * 0.7, run: 160 + i * 0.3, rush: [1.7, 1.15, 0.95, 1.15, 1.45, 1.9][i] })), LOW ? 3 : 5);
  // Trickles down the front wall inside the gatehouse.
  for (const [x, wide, top] of [[-1.9, 0.05, 16.9], [1.9, 0.07, 17.1], [2.44, 0.05, 16.4]]) sheets.add([0, 1, 2, 3].map((i) => ({ at: [X(x + 0.02 * Math.sin(i * 2)), lerp(top, LEDGE, i / 3), FRONT - 0.1] as V3, n: [0, 0, -1] as V3, dir: [0, -1, 0] as V3, wide, run: -6 + i * 0.5, rush: 0.8 })), 2);
  return sheets.build();
}

const SURGE_ROWS = LOW ? 14 : 30, SURGE_COLS = LOW ? 6 : 14, SHARDS = LOW ? 24 : 90;
/** The wave that runs ahead of a newcomer. Rebuilt each frame from the line of the ride. */
class Surge {
  readonly mesh: Mesh;
  s: number | null = null;
  private readonly geo = new BufferGeometry();
  private readonly shards = Array.from({ length: SHARDS }, (_, i) => { const r = rng(i * 77 + 5); return { u: r() * 2 - 1, up: 1 + r() * 2.2, on: r(), back: r() * 1.8 - 0.4, rate: 1.4 + r() * 1.2, size: 0.014 + r() * r() * 0.05 }; });
  constructor(material: ShaderMaterial) {
    const count = (SURGE_ROWS + 1) * (SURGE_COLS + 1) + SHARDS * 4, idx: number[] = [], uv = new Float32Array(count * 2);
    for (const [name, size] of [['position', 3], ['normal', 3], ['aDir', 3], ['aRun', 1], ['aRush', 1]] as const) { const a = new BufferAttribute(new Float32Array(count * size), size); a.setUsage(DynamicDrawUsage); this.geo.setAttribute(name, a); }
    for (let i = 0; i <= SURGE_ROWS; i++) for (let j = 0; j <= SURGE_COLS; j++) { const o = i * (SURGE_COLS + 1) + j; uv.set([j / SURGE_COLS, i / SURGE_ROWS], o * 2); if (i && j) { const a = o - SURGE_COLS - 2; idx.push(a, a + 1, o - 1, a + 1, o, o - 1); } }
    for (let k = 0; k < SHARDS; k++) { const o = (SURGE_ROWS + 1) * (SURGE_COLS + 1) + k * 4; uv.set([0, 0, 1, 0, 1, 1, 0, 1], o * 2); idx.push(o, o + 1, o + 2, o, o + 2, o + 3); }
    this.geo.setAttribute('uv', new BufferAttribute(uv, 2));
    this.geo.setIndex(idx);
    this.mesh = new Mesh(this.geo, material);
    this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.renderOrder = 7;
  }
  tick(time: number): void {
    const s = this.s;
    this.mesh.visible = s !== null && s < SPOUT.s;
    if (s === null || !this.mesh.visible) return;
    const g = (k: string) => this.geo.getAttribute(k) as BufferAttribute, P = g('position'), N = g('normal'), D = g('aDir'), R = g('aRun'), W = g('aRush');
    let o = 0;
    for (let i = 0; i <= SURGE_ROWS; i++) {
      // Rows crowd towards the crest, where the shape is.
      const q = lerp(-4.8, 1, Math.pow(i / SURGE_ROWS, 0.68)), front = clamp(q);
      for (let j = 0; j <= SURGE_COLS; j++) {
        const x = (j / SURGE_COLS) * 2 - 1, at = s + (q > 0 ? q * (0.45 + 1.1 * noise3(x * 2.4 + 3, time * 3.1, 4)) : q), f = frame(clamp(at, BACK, SPOUT.s)), boil = noise3(x * 2.6 + 7, at * 1.6 - time * 7, time * 2.6), lumps = noise3(x * 6, at * 3.4 - time * 9, time * 4 + 9);
        const near = Math.exp(-((q / 0.75) ** 2)), tall = (0.5 + 0.42 * boil) * (0.86 + 0.5 * x * x - 0.75 * smoothstep(0.82, 1, Math.abs(x))) * (q < 0 ? Math.exp(q / 1.5) : Math.sqrt(Math.max(0, 1 - front * front))) + near * 0.16 * lumps;
        const p = add(on(f, x * half(at) * (0.96 + 0.16 * tall), 0.035 + tall), f.f, near * (0.3 * tall + 0.22 * (lumps - 0.5)));
        P.setXYZ(o, ...p); D.setXYZ(o, ...f.f); R.setX(o, 40 + at * 1.5 + time * 3.4); N.setXYZ(o, ...unit(add(add(times(f.u, 0.9), f.f, q < 0 ? -0.2 - 0.5 * near : 0.9), f.r, (lumps - 0.5) * 1.4)));
        // Whitest at the crest, clearing to nothing along the tail.
        W.setX(o, 2 + 0.4 * smoothstep(-3.6, 0.1, q)); o++;
      }
    }
    for (const k of this.shards) {
      const t = (time * k.rate + k.on) % 1, f = frame(clamp(s + 0.3 - k.back * t, BACK, SPOUT.s)), c = on(f, k.u * (half(s) + t * 0.4), 0.45 + k.up * t - 2.6 * t * t), z = k.size * (1 - t * 0.6);
      for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { P.setXYZ(o, ...add(add(c, f.r, a * z), f.u, b * z)); N.setXYZ(o, ...f.u); D.setXYZ(o, ...f.f); R.setX(o, 30); W.setX(o, 3); o++; }
    }
    for (const a of [P, N, D, R, W]) a.needsUpdate = true;
  }
}

/** Drops and jets. Each is a small streak on a throw it repeats for ever, so the CPU never sees them. */
function spray(): Mesh {
  const P: number[] = [], V: number[] = [], L: number[] = [], K: number[] = [], C: number[] = [], I: number[] = [], rand = rng(61), r = (a: number, b: number) => a + (b - a) * rand();
  /** gate -1 always; 0 to 1 only while the doors are shut and strained this far. */
  const drop = (at: V3, vel: V3, air: number, every: number, offset: number, size: number, soft = 0, gate = -1) => {
    const o = P.length / 3;
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { P.push(...at); V.push(...vel, air); L.push(every, offset, size, gate); K.push(soft); C.push(a, b); }
    I.push(o, o + 1, o + 2, o, o + 2, o + 3);
  };
  const thin = LOW ? 0.5 : 1;
  // Through the doors.
  const jets: [number, number, number][] = [[2, 16.62, -0.01], [5, 15.86, -0.01], [4, 15.0, -0.01], [7, 16.95, 0.12], [1, 15.62, 0.2], [4, 16.86, 0.3], [6, 16.42, 0.42], [3, 15.5, 0.5], [2, 15.45, 0.58], [5, 16.6, 0.66], [7, 15.6, 0.74], [1, 16.5, 0.82], [6, 15.3, 0.9]];
  for (const [slit, y, gate] of jets) {
    const at: V3 = [X(SLITS[slit].x), y, FRONT - 0.07], push = r(2.4, 3.8), vel: V3 = [r(0.35, 1.1) * (rand() < 0.5 ? -1 : 1), r(0.5, 1.7), -push], n = Math.round(24 * thin), air = 0.6;
    for (let i = 0; i < n; i++) drop(at, [vel[0] + r(-0.02, 0.02), vel[1] + r(-0.02, 0.02), vel[2] + r(-0.03, 0.03)], air, air, i / n, r(0.007, 0.010), 0, gate);
    for (let i = 0; i < n * 0.7; i++) drop(at, [vel[0] + r(-0.6, 0.6), vel[1] + r(-0.6, 0.6), vel[2] * r(0.4, 1)], air, air, rand(), r(0.004, 0.007), 0, gate);
  }
  for (let i = 0; i < 9; i++) { const every = r(0.9, 2.4); drop([X(r(-1.3, 1.3)), 17.3, r(-39.6, -37.6)], [0, 0, 0], 0.62, every, rand(), 0.011, 0, -0.01); }
  // Under the flume.
  for (let s = 13; s < END - 2; s += LOW ? 5 : 1.9) { const g = frame(s), side = rand() < 0.65 ? 1 : -1; for (let i = 0; i < 2; i++) drop(on(g, side * r(0.5, 0.85), -0.48), [r(-0.1, 0.1), 0, r(-0.1, 0.1)], 1.0, r(1.1, 2.6), rand(), r(0.012, 0.02)); }
  // Off the outside of the turns.
  for (let s = 21; s < 117; s += LOW ? 2.4 : 0.8) { const g = frame(s); drop(on(g, 0.72, 0.18), add(add(times(g.r, r(0.2, 0.9)), g.f, r(1, 3)), [0, r(0.8, 1.9), 0]), 0.9, r(1, 2.4), rand(), r(0.010, 0.020)); }
  // Where the spout lands, and the ford breaking up.
  const [lx, , lz] = SPOUT.at, mist = Math.round(64 * thin);
  for (let i = 0; i < mist; i++) { const a = r(0, TAU), out = r(0.3, 1.5); drop([lx + r(-0.5, 0.5), POND.water, lz + r(-0.3, 0.3)], [Math.cos(a) * out, r(1.8, 4.6), Math.sin(a) * out], 0.7, r(0.7, 1.0), rand(), r(0.018, 0.05)); }
  for (let i = 0; i < mist * 0.4; i++) drop([lx + r(-0.6, 0.6), POND.water + 0.15, lz + r(-0.4, 0.4)], [r(-0.4, 0.4), r(0.8, 1.7), r(-0.2, 0.5)], 0.9, r(0.9, 1.7), rand(), r(0.4, 0.85), 1);
  for (const side of [-1, 1]) { const g = frame(FORD); for (let i = 0; i < 18 * thin; i++) drop(on(g, side * 1.15, -0.4), add(times(g.r, side * r(0.8, 1.7)), [r(-0.3, 0.3), 0, r(-0.3, 0.3)]), 1.15, r(1.15, 1.6), rand(), r(0.012, 0.03)); }
  for (let i = 0; i < 26 * thin; i++) { const s = END + r(0.3, 5), g = frame(s); drop(on(g, r(-0.7, 0.7), 0), add(times(g.f, r(4, 6)), g.r, r(-0.8, 0.8)), 0.6, r(0.6, 1), rand(), r(0.012, 0.028)); }
  const geo = new BufferGeometry();
  for (const [name, data, size] of [['position', P, 3], ['aVel', V, 4], ['aLife', L, 4], ['aSoft', K, 1], ['aCorner', C, 2]] as const) geo.setAttribute(name, new BufferAttribute(new Float32Array(data), size));
  geo.setIndex(I);
  const mesh = new Mesh(geo, new ShaderMaterial({
    transparent: true, depthWrite: false, defines: { LAMPS: quality.lamps }, uniforms: { ...U, ...G },
    vertexShader: /* glsl */ `
      attribute vec4 aVel, aLife; attribute float aSoft; attribute vec2 aCorner;
      varying vec2 vC; varying vec3 vW; varying float vFade, vSoft, vIn;
      uniform float uTime, uStrain, uDoor;
      void main() {
        float t = fract(uTime / aLife.x + aLife.y) * aLife.x, k = t / aVel.w;
        float held = aLife.w < -0.5 ? 1.0 : step(aLife.w, uStrain) * step(0.5, uDoor);
        float g = mix(${GRAVITY.toFixed(1)}, 3.0, aSoft), push = aLife.w < -0.5 ? 1.0 : 1.0 + 0.35 * uStrain;
        vec3 p = position + aVel.xyz * push * t - vec3(0.0, 0.5 * g * t * t, 0.0), going = aVel.xyz * push - vec3(0.0, g * t, 0.0);
        vec4 a = viewMatrix * vec4(p, 1.0);
        vec2 way = (viewMatrix * vec4(going, 0.0)).xy; float speed = length(way); way = speed > 0.05 ? way / speed : vec2(0.0, 1.0);
        float size = aLife.z * (aSoft > 0.5 ? 0.5 + 1.2 * k : 1.0 - 0.35 * k) * held * step(k, 1.0);
        float reach = aSoft > 0.5 ? size : size + speed * 0.022 * held * step(k, 1.0);
        a.xy += way * aCorner.y * reach + vec2(way.y, -way.x) * aCorner.x * size;
        // Drops about to hit the lens fade out first.
        vC = aCorner; vW = p; vSoft = aSoft; vFade = smoothstep(0.0, 0.05, k) * (1.0 - smoothstep(0.75, 1.0, k)) * smoothstep(0.5, 1.5, -a.z); vIn = aLife.w < -0.5 ? 0.0 : 1.0;
        gl_Position = projectionMatrix * a;
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 vC; varying vec3 vW; varying float vFade, vSoft, vIn;
      ${GLSL_WORLD} ${DOOR_GLSL}
      void main() {
        float d = dot(vC, vC); if (d > 1.0) discard;
        vec3 v = normalize(cameraPosition - vW);
        vec3 c = mix(uSunCol * 0.18 + uSkyMid * 0.62, vec3(0.05, 0.06, 0.09), vIn) + lampLight(vW, v) * 1.2;
        // Lit from behind by the doors, every drop is a spark.
        c += vIn * doorFlicker() * mix(vec3(1.0, 0.52, 0.17), vec3(0.35, 0.55, 1.0), smoothstep(15.6, 16.9, vW.y)) * 1.7 * smoothstep(3.2, 0.0, DOOR.z - vW.z);
        float a = vSoft > 0.5 ? pow(1.0 - d, 2.0) * 0.20 : smoothstep(1.0, 0.4, d) * 0.85;
        gl_FragColor = vec4(air(c, vW, cameraPosition), a * vFade);
      }`,
  }));
  mesh.frustumCulled = false;
  mesh.renderOrder = 8;
  return mesh;
}

/** Light you can see: haze behind the shut doors, and the sun leaning in through the tunnel boards. */
function beams(): Mesh {
  const P: number[] = [], K: number[] = [], I: number[] = [], rand = rng(9), slices = LOW ? 6 : 13;
  const fan = (points: V3[], tag: (i: number) => number[]) => { const o = P.length / 3; points.forEach((p, i) => { P.push(...p); K.push(...tag(i)); }); for (let i = 2; i < points.length; i++) I.push(o, o + i - 1, o + i); };
  // The glare itself, just past the planks.
  fan([[X(-1.6), 14.82, FRONT + 0.14], [X(1.6), 14.82, FRONT + 0.14], [X(1.6), 17.5, FRONT + 0.14], [X(-1.6), 17.5, FRONT + 0.14]], () => [0, 0, 0]);
  for (let k = 0; k < slices; k++) {
    const out = 0.08 + Math.pow((k + 0.5) / slices, 1.2) * 2.6, z = FRONT - out;
    fan([[X(-2.5), 14.7, z], [X(2.5), 14.7, z], [X(2.5), 17.0, z], [X(0), 18.4, z], [X(-2.5), 17.0, z]], () => [1, out, 0]);
  }
  for (let s = 2.2; s < TUNNEL - 0.6; s += LOW ? 1.9 : 0.62) {
    const g = frame(s + rand() * 0.2), wide = 0.06 + rand() * 0.12, y0 = 0.5 + rand() * 0.8, y1 = 2.0 + rand() * 0.25, u = -(inside(s) + 0.16);
    const a = add(on(g, u, y0), g.f, -wide), b = add(on(g, u, y1), g.f, -wide), o = P.length / 3;
    const mid = mix(a, b, 0.5), tall: V3[] = [a, mid, b].map((p) => add(p, g.f, wide)), flat: V3[] = [0, 1, 2].map((q) => add(mid, g.f, wide * q));
    // Two crossed sheets of light from one gap, soft at every edge.
    for (const v of [0, 1]) [...tall, ...flat].forEach((p, i) => { P.push(...p); K.push(2, v, (i % 3) - 1); });
    for (const [i, j] of [[0, 1], [1, 2], [3, 4], [4, 5]]) I.push(o + i, o + j, o + i + 6, o + j, o + j + 6, o + i + 6);
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(new Float32Array(P), 3));
  geo.setAttribute('aBeam', new BufferAttribute(new Float32Array(K), 3));
  geo.setIndex(I);
  const mesh = new Mesh(geo, new ShaderMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide, defines: { LAMPS: quality.lamps, SHARE: (1 / slices).toFixed(4) }, uniforms: { ...U, ...G },
    vertexShader: /* glsl */ `
      attribute vec3 aBeam; varying vec3 vW, vB; uniform vec3 uSunDir;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        if (aBeam.x > 1.5) w.xyz -= uSunDir * vec3(1.0, 1.0, 0.45) * aBeam.y * 3.4;
        vW = w.xyz; vB = aBeam; gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vW, vB; ${GLSL_WORLD} ${DOOR_GLSL}
      void main() {
        vec3 c;
        if (vB.x < 1.5 && cameraPosition.z > DOOR.z) discard;
        if (vB.x < 0.5) {
          vec2 q = vW.xy - DOOR.xy;
          c = mix(vec3(1.0, 0.50, 0.14), vec3(0.26, 0.46, 1.0), smoothstep(0.35, 0.72, texture2D(uDetail, q * vec2(0.13, 0.05) + 0.2).r * 0.7 + (q.y + 1.0) * 0.17)) * (1.6 + texture2D(uDetail, q * 0.3 + uTime * 0.03).r * 2.2) * doorFlicker();
        } else if (vB.x < 1.5) {
          // Each slice shows the doors' slits, thrown wider and softer the further the light has come.
          float grow = 5.2 / (5.2 + vB.y);
          vec2 q = vec2(DOOR.x, 16.4) + (vW.xy - vec2(DOOR.x, 16.4)) * grow;
          float dust = texture2D(uDetail, vW.xy * 0.22 + vec2(vB.y * 0.37, uTime * 0.012)).r;
          vec3 look = normalize(vW - cameraPosition);
          c = doorAt(q, 1.2 + vB.y * 0.7) * SHARE * (2.2 + 1.2 * uStrain) * smoothstep(0.25, 0.75, dust) * doorFlicker() * look.z * look.z * (1.0 - vB.y / 2.7);
        } else {
          float dust = texture2D(uDetail, vec2(vW.x + vW.z, vW.y) * 0.4 + uTime * 0.01).r;
          c = uSunCol * 0.085 * (1.0 - vB.z * vB.z) * pow(clamp(1.0 - vB.y, 0.0, 1.0), 1.4) * smoothstep(0.0, 0.12, vB.y) * (0.4 + dust);
        }
        gl_FragColor = vec4(c, 1.0);
      }`,
  }));
  mesh.renderOrder = 9;
  mesh.name = 'gate light';
  return mesh;
}

// ---------------------------------------------------------------- together

/** Rooms without windows are dark. The sky's fill light does not know that, so it is painted in. */
function darken(geo: BufferGeometry): void {
  const p = geo.getAttribute('position'), n = geo.getAttribute('normal'), c = geo.getAttribute('color'), surf = geo.getAttribute('aSurf');
  for (let i = 0; i < p.count; i++) {
    if (surf.getX(i) === Kind.glow) continue;
    const x = p.getX(i) - GATE.x, y = p.getY(i), z = p.getZ(i), nx = n.getX(i), nz = n.getZ(i), s = z - GATE.z;
    let k = 1;
    if (z > REAR - 0.02 && z < FRONT + 0.02 && Math.abs(x) < WALL + 0.045 && y > 14.35 && y < roof(x, z) - 0.03) {
      const wall = Math.abs(x) > WALL - 0.04 ? -nx * Math.sign(x) : z > FRONT - 0.12 ? -nz : z < REAR + 0.1 ? nz : 1;
      if (wall > -0.2) k = 0.2;
    } else if (s > FRONT - GATE.z && s < TUNNEL + 0.1) {
      const w = inside(s) + 0.24, v = y - rideAt(s).at[1];
      if (Math.abs(x) < w && v > -0.4 && v < 3.3 - Math.abs(x) * 0.62 && (Math.abs(x) < w - 0.08 || nx * Math.sign(x) < 0.3)) k = lerp(0.3, 0.72, smoothstep(6, TUNNEL, s));
    }
    if (k < 1) c.setXYZ(i, c.getX(i) * k, c.getY(i) * k, c.getZ(i) * k);
  }
}

export type Flume = Part & {
  strain(amount: number): void;
  open(): void;
  reset(): void;
  ring(strength: number): void;
  bellPoint(): [number, number, number];
  surge(s: number | null): void;
};

export function buildFlume(): Flume { return finish(buildFlumeSteps()); }
export function* buildFlumeSteps(): Generator<void, Flume> {
  const group = new Group(), lamps: Lamp[] = [], solid = paint(), moving = paint({ local: true });
  group.name = 'flume';
  const show = <T extends Mesh>(mesh: T, at?: V3): T => { if (at) mesh.position.set(...at); mesh.castShadow = mesh.receiveShadow = true; group.add(mesh); return mesh; };

  const near = new Kit(21);
  house(near, lamps);
  yield;
  aqueduct(near, lamps);
  yield;
  trough(near, BACK, TUNNEL);
  yield;
  const nearGeo = near.build();
  darken(nearGeo);
  yield;
  show(new Mesh(nearGeo, solid)).name = 'gatehouse';
  yield;

  const coil = new Kit(22);
  trough(coil, TUNNEL, END - 3.4);
  yield;
  ribs(coil);
  yield;
  props(coil);
  yield;
  roadLights(coil, lamps);
  yield;
  oddments(coil);
  yield;
  skiJump(coil, lamps);
  yield;
  boom(coil);
  yield;
  show(new Mesh(coil.build(), solid)).name = 'coil';
  yield;

  const leaves = ([1, -1] as const).map((side) => { const g = doorLeaf(side).build(); return show(new Mesh(g, moving), [X(side * HINGE), 0, FRONT]); });
  const log = show(new Mesh(gateLog(), moving), GRIP);
  const bell = show(new Mesh(bellShape(), moving));
  const ROPE_STEPS = LOW ? 7 : 14, ropeGeo = new BufferGeometry(), ropeSides = 5;
  {
    const k = new Kit(43);
    k.tube(Array.from({ length: ROPE_STEPS + 1 }, (_, i) => [0, -i / ROPE_STEPS, 0] as V3), 0.034, { color: ROPE, kind: 'cloth' }, ropeSides, false);
    ropeGeo.copy(k.build());
  }
  const rope = show(new Mesh(ropeGeo, moving));
  rope.frustumCulled = false;

  G.uDoorMap.value = doorLight();
  const rush = rushMaterial(), water = new Mesh(river(), rush), surge = new Surge(rush), drops = spray(), light = beams();
  water.renderOrder = 6;
  water.name = 'flume water';
  group.add(water, surge.mesh, drops, light);

  // Two lamps stand in for the daylight behind the doors. They fade when there is a real view instead.
  const glow: Lamp[] = [{ x: X(-0.35), y: 15.75, z: FRONT - 0.35, radius: 4.2, color: [0, 0, 0], phase: -0.05 }, { x: X(0.8), y: 16.95, z: FRONT - 0.3, radius: 3.6, color: [0, 0, 0], phase: -0.05 }];
  lamps.push(...glow);

  let want = 0, strain = 0, opened: number | null = null, now = 0;
  // Rope swing and the bell's own rock on its yoke, east-west and north-south.
  const swing = { a: [0, 0], va: [0, 0], b: [0, 0], vb: [0, 0], wobble: 0, since: 0 };
  const LONG = PIN[1] - YOKE, bellAt: V3 = [BELL.x, YOKE, BELL.z];

  const doors = (time: number) => {
    const t = opened === null ? -1 : time - opened, shut = t < 0;
    const slam = shut ? 0 : t < 0.25 ? Math.pow(t / 0.25, 1.7) : 1 - 0.16 * Math.exp(-(t - 0.25) * 7) * Math.abs(Math.sin((t - 0.25) * 15));
    const shake = strain * (0.012 * Math.sin(time * 41) + 0.010 * Math.sin(time * 67 + 1));
    leaves.forEach((m, i) => { const side = i ? -1 : 1; m.rotation.y = side * (shut ? 0.05 * strain + shake * (i ? 1 : -0.8) : 1.52 * slam + 0.02 * Math.sin(time * 7) * Math.exp(-t)); });
    // Let go and the bar jumps to the rafters.
    const jump = shut ? 0 : Math.min(1, t / 0.18), settle = shut ? 0 : Math.exp(-t * 5) * Math.sin(t * 22);
    log.position.set(GRIP[0] + shake * 0.4, GRIP[1] + jump * 1.72 + settle * 0.07 + shake * 0.25, GRIP[2] + strain * (shut ? 0.03 : 0));
    log.rotation.z = settle * 0.09;
    if (log.morphTargetInfluences) log.morphTargetInfluences[0] = shut ? strain * (1 + 0.08 * Math.sin(time * 53)) : -0.5 * settle;
    G.uDoor.value = shut ? 1 : Math.max(0, 1 - t / 0.2) ;
    G.uStrain.value = shut ? strain : 0;
    G.uHead.value = shut ? 0.2 * strain : lerp(0.2, 0.07, Math.min(1, t / 0.5));
    const k = G.uDoor.value * (0.85 + 0.5 * strain * (0.7 + 0.3 * Math.sin(time * 23) * Math.sin(time * 37 + 1)));
    glow[0].color = [1.7 * k, 0.8 * k, 0.24 * k];
    glow[1].color = [0.30 * k, 0.5 * k, 1.15 * k];
  };

  const swinging = (dt: number, time: number) => {
    const { a, va, b, vb } = swing, breeze = 0.012 * Math.sin(time * 0.7) + 0.006 * Math.sin(time * 1.9);
    for (let left = dt; left > 0; left -= 1 / 120) {
      const h = Math.min(left, 1 / 120);
      for (const k of [0, 1]) {
        va[k] += (-(GRAVITY / (LONG + 0.7)) * (a[k] - (k ? 0.5 : 1) * breeze) - 0.16 * va[k] + 0.35 * (b[k] - a[k])) * h; a[k] += va[k] * h;
        vb[k] += (-(GRAVITY / 0.82) * (b[k] - a[k] * 0.9) - 0.5 * vb[k]) * h; b[k] += vb[k] * h;
      }
    }
    swing.wobble *= Math.exp(-0.95 * dt); swing.since += dt;
    const drop: V3 = unit([Math.sin(a[0]), -Math.cos(a[0]) * Math.cos(a[1]), Math.sin(a[1])]);
    const p = add(PIN, drop, LONG);
    bellAt[0] = p[0]; bellAt[1] = p[1]; bellAt[2] = p[2];
    bell.position.set(...p); bell.rotation.set(-b[1], 0, b[0]);
    const q = ropeGeo.getAttribute('position') as BufferAttribute, n = ropeGeo.getAttribute('normal');
    for (let i = 0, o = 0; i <= ROPE_STEPS; i++) {
      const t = i / ROPE_STEPS, off = swing.wobble * (Math.sin(t * Math.PI) * Math.sin(swing.since * 11) + 0.45 * Math.sin(t * TAU) * Math.sin(swing.since * 22)), c = add(PIN, drop, LONG * t);
      for (let j = 0; j <= ropeSides; j++, o++) q.setXYZ(o, c[0] + off + n.getX(o) * 0.034, c[1], c[2] + off * 0.6 + n.getZ(o) * 0.034);
    }
    q.needsUpdate = true;
  };

  const tick = (dt: number, time: number) => {
    now = time;
    strain += (want - strain) * (1 - Math.exp(-14 * dt));
    G.uPool.value += dt * (opened === null ? 0.15 + 0.5 * strain : 5.5 * Math.min(1, (time - opened) * 4));
    doors(time);
    swinging(dt, time);
    surge.tick(time);
  };
  tick(1e-3, 0);

  const west = CATWALK.length;
  const box = (x0: number, x1: number, z0: number, z1: number, y0: number, y1: number): Solid => ({ x: X((x0 + x1) / 2), z: (z0 + z1) / 2, y0, y1, r: 0, hw: Math.abs(x1 - x0) / 2, hd: Math.abs(z1 - z0) / 2 });
  const solids: Solid[] = [
    box(-2.7, 2.7, REAR - 0.1, REAR + 0.08, 13, 18.6),
    ...[-1, 1].flatMap((side) => [box(side * 2.48, side * 2.7, REAR, -40.8, 13, 17.2), box(side * 2.48, side * 2.7, -39.2, FRONT, 13, 17.2), box(side * 1.5, side * 2.7, FRONT - 0.18, FRONT + 0.18, 13, 17.4), box(side * 1.74, side * 2.0, FRONT, -26, 12.7, 17.2)]),
    box(-1.52, 1.52, REAR, FRONT, 13, 15.05),
  ];
  const decks: Deck[] = [
    ...[-1, 1].map((side): Deck => ({ kind: 'ribbon', points: [[X(side * 2.03), LEDGE, REAR + 0.1], [X(side * 2.03), LEDGE, FRONT]], width: 1.0 })),
    ...[-1, 1].map((side): Deck => ({ kind: 'ribbon', points: [[X(side * 2.0), 14.42, -39.6], [X(side * 4.35), 14.4, -39.6]], width: 3.3 })),
    { kind: 'ribbon', points: BRIDGE, width: 0.85 },
    { kind: 'ribbon', points: CATWALK.filter((_, i) => i % 2 === 0 || i === west - 1), width: 1.15 },
    { kind: 'ribbon', points: Array.from({ length: Math.floor(END - TUNNEL) + 1 }, (_, i) => spot(Math.min(END, TUNNEL + i), 0, -0.2)), width: 1.4 },
    { kind: 'ribbon', points: BOOM_LINE, width: BOOM.width },
  ];

  return {
    group, tick, lamps, solids, decks, unmirrored: [drops, light],
    strain(amount) { want = clamp(amount); },
    open() { if (opened === null) opened = now; },
    reset() { opened = null; want = 0; strain = 0; },
    ring(strength) {
      const push = clamp(strength, 0.1, 3), side = Math.sin(now * 5.3) < 0 ? -1 : 1;
      swing.va[0] += side * 0.16 * push; swing.va[1] -= 0.26 * push;
      swing.vb[0] += side * 1.5 * push; swing.vb[1] -= 2.4 * push;
      swing.wobble = Math.min(0.3, swing.wobble + 0.10 * push); swing.since = 0;
    },
    bellPoint() { const [a, b] = swing.b; return [bellAt[0] + Math.sin(a) * TALL, bellAt[1] - Math.cos(a) * Math.cos(b) * TALL, bellAt[2] + Math.sin(b) * TALL]; },
    surge(s) { surge.s = s; },
  };
}
