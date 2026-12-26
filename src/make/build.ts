// Turns a Thing into something you would want to pick up: soft carved shapes in one mesh, moving on the beat.
import { BackSide, Bone, BufferAttribute, DetachedBindMode, Euler, Group, Matrix4, Mesh, Quaternion, ShaderMaterial, Skeleton, SkinnedMesh, Sphere, Vector3 } from 'three';
import type { BufferGeometry, Material, MeshLambertMaterial } from 'three';
import { Kit, WOOD, curve, hex } from '../engine/kit.ts';
import type { Look } from '../engine/kit.ts';
import { clamp, hashString, lerp, noise3, rng, smoothstep } from '../engine/noise.ts';
import { makePaint, paint } from '../engine/paint.ts';
import type { KindName } from '../engine/paint.ts';
import { quality, tier } from '../engine/quality.ts';
import { egg, meshSdf, slab, smin } from '../engine/sdf.ts';
import type { Sdf, V3 } from '../engine/sdf.ts';
import type { Lamp } from '../engine/stage.ts';
import { GLSL_WORLD, U } from '../engine/uniforms.ts';
import type { Habit, Hears, Part, Shape, Stuff, Thing } from '../../shared/thing.ts';

export interface ThingView {
  group: Group;
  /** How far it reaches sideways from its middle, in metres. */
  radius: number;
  height: number;
  /** How far it reaches below its own middle: 0, unless it hangs. */
  low: number;
  /** Real lights for its glowing parts, kept in world space by `update`. Put them in `stage.lamps` and take them out on dispose. */
  lamps: Lamp[];
  hear(on: Hears, beat: number, strength?: number): void;
  update(dt: number, beat: number): void;
  /** Ghosts only: 0 is chalk, 1 is real. Colour climbs from the ground. */
  fill(amount: number): void;
  onNote?: (midi: number, beat: number) => void;
  onSpit?: (at: Vector3, way: Vector3) => void;
  dispose(): void;
}

const DETAIL = tier === 'low' ? 0.76 : tier === 'mid' ? 0.85 : 1;
/** Longest we let the sculpting of round bodies take before falling back to plain shapes. */
const CLAY_MS = 70;
/** Melting shapes together is the slow part. A whole town or island shares this much of it, and it comes back slowly. */
const purse = { left: 1200, at: 0 };
function mayMelt(now: number): boolean { purse.left = Math.min(1200, purse.left + Math.max(0, now - purse.at) * 0.06); purse.at = now; return purse.left > 0; }
const CHALK = '#e9f1e4';

/* ---------- shapes ---------- */

interface Form { pos: number[]; nrm: number[]; uv: number[]; idx: number[]; wear: number[] }

/** A closed skin over a grid: `at(i, j)` runs from the bottom pole to the top one, and around. */
function skin(rows: number, cols: number, at: (i: number, j: number) => V3, donut = false): Form {
  const w = cols + 1, pos: number[] = [], idx: number[] = [], uv: number[] = [];
  for (let i = 0; i <= rows; i++) for (let j = 0; j <= cols; j++) pos.push(...at(donut ? i % rows : i, j % cols));
  for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) { const o = i * w + j; idx.push(o, o + w, o + 1, o + 1, o + w, o + w + 1); }
  for (let i = 0; i < pos.length; i += 3) uv.push(pos[i + 1]!, Math.atan2(pos[i + 2]!, pos[i]!) * Math.max(0.08, Math.hypot(pos[i]!, pos[i + 2]!)));
  const n = pos.length / 3, nrm = new Array<number>(pos.length).fill(0);
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t]! * 3, b = idx[t + 1]! * 3, c = idx[t + 2]! * 3;
    const ux = pos[b]! - pos[a]!, uy = pos[b + 1]! - pos[a + 1]!, uz = pos[b + 2]! - pos[a + 2]!, vx = pos[c]! - pos[a]!, vy = pos[c + 1]! - pos[a + 1]!, vz = pos[c + 2]! - pos[a + 2]!;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    for (const o of [a, b, c]) { nrm[o]! += nx; nrm[o + 1]! += ny; nrm[o + 2]! += nz; }
  }
  const join = (list: number[]) => { const s = [0, 0, 0]; for (const i of list) for (let k = 0; k < 3; k++) s[k]! += nrm[i * 3 + k]!; for (const i of list) for (let k = 0; k < 3; k++) nrm[i * 3 + k] = s[k]!; };
  if (donut) for (let j = 0; j <= cols; j++) join([j, rows * w + j]);
  else { join(Array.from({ length: w }, (_, j) => j)); join(Array.from({ length: w }, (_, j) => rows * w + j)); }
  for (let i = 0; i <= rows; i++) join([i * w, i * w + cols]);
  for (let i = 0; i < nrm.length; i += 3) { const l = Math.hypot(nrm[i]!, nrm[i + 1]!, nrm[i + 2]!); if (l < 1e-12) { nrm[i] = 0; nrm[i + 1] = 1; nrm[i + 2] = 0; } else { nrm[i]! /= l; nrm[i + 1]! /= l; nrm[i + 2]! /= l; } }
  // How far each point sticks out past its neighbours: worn edges show pale, creases stay dark.
  const wear = new Array<number>(n).fill(0);
  for (let i = 0; i <= rows; i++) for (let j = 0; j <= cols; j++) {
    const o = i * w + j, near = [i > 0 ? o - w : donut ? (rows - 1) * w + j : o, i < rows ? o + w : donut ? w + j : o, j > 0 ? o - 1 : o + cols - 1, j < cols ? o + 1 : o - cols + 1];
    let dot = 0, len = 1e-6;
    for (const q of near) { const x = pos[q * 3]! - pos[o * 3]!, y = pos[q * 3 + 1]! - pos[o * 3 + 1]!, z = pos[q * 3 + 2]! - pos[o * 3 + 2]!; dot -= x * nrm[o * 3]! + y * nrm[o * 3 + 1]! + z * nrm[o * 3 + 2]!; len += Math.hypot(x, y, z); }
    wear[o] = dot / len;
  }
  return { pos, nrm, uv, idx, wear };
}

type Profile = [r: number, y: number][];
const turned = (profile: Profile, h: V3, cols: number): Form => skin(profile.length - 1, cols, (i, j) => { const a = (j / cols) * Math.PI * 2, [r, y] = profile[i]!; return [Math.cos(a) * r * h[0], y * h[1], Math.sin(a) * r * h[2]]; });

const even = (n: number, fn: (t: number) => [number, number]): Profile => Array.from({ length: n + 1 }, (_, i) => fn(i / n));
const CUP: Profile = [[0, -1], [0.55, -1], [0.66, -0.97], [0.72, -0.86], [0.8, -0.5], [0.89, 0.05], [0.955, 0.6], [1, 0.9], [0.995, 0.97], [0.965, 1], [0.925, 0.98], [0.9, 0.86], [0.86, 0.5], [0.79, 0], [0.7, -0.5], [0.52, -0.72], [0, -0.78]];

function boxForm(h: V3, bevel: number, bend: (p: V3) => V3): Form {
  const e = Math.min(bevel, h[0] * 0.92, h[1] * 0.92, h[2] * 0.92);
  const rows: [inset: number, y: number][] = [[-1, -h[1]], [e * 2, -h[1]], [e, -h[1]], [e * 0.29, -h[1] + e * 0.29], [0, -h[1] + e], [0, -h[1] + Math.min(e * 2, h[1])], [0, 0], [0, h[1] - Math.min(e * 2, h[1])], [0, h[1] - e], [e * 0.29, h[1] - e * 0.29], [e, h[1]], [e * 2, h[1]], [-1, h[1]]];
  const around: [number, number, number, number][] = [];
  for (const [sx, sz, a0] of [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]] as const) {
    for (const t of [0, 0.5, 1]) { const a = (a0 + t) * Math.PI * 0.5; around.push([sx, sz, Math.cos(a), Math.sin(a)]); }
    around.push(a0 % 2 ? [-1, 0, -1, 0] : [0, 1, 0, 1]);
    if (a0 % 2) { const last = around[around.length - 1]!; last[0] = a0 === 1 ? -1 : 1; last[2] = last[0]; }
    else { const last = around[around.length - 1]!; last[1] = a0 === 0 ? 1 : -1; last[3] = last[1]; }
  }
  return skin(rows.length - 1, around.length, (i, j) => {
    const [inset, y] = rows[i]!;
    if (inset < 0) return bend([0, y, 0]);
    const [sx, sz, cx, cz] = around[j]!, k = Math.min(inset, h[0] * 0.8, h[2] * 0.8), rc = Math.max(e - k, e * 0.12);
    return bend([sx * (h[0] - k - rc) + cx * rc, y, sz * (h[2] - k - rc) + cz * rc]);
  });
}

function form(s: Shape, h: V3, detail: number, seed: number, flat: boolean): Form {
  const cols = Math.max(7, Math.round(22 * detail)), rows = Math.max(5, Math.round(13 * detail));
  switch (s) {
    case 'ball': return turned(even(rows, (t) => [Math.sin(t * Math.PI), -Math.cos(t * Math.PI)]), h, cols);
    case 'egg': return turned(even(rows, (t) => { const y = -Math.cos(t * Math.PI); return [Math.sin(t * Math.PI) * (1 - 0.17 * y) * 0.985, y]; }), h, cols);
    case 'drop': return turned(even(rows + 2, (t) => { const a = Math.PI * (1 - t); return [(Math.sin(a) * Math.pow(Math.sin(a / 2), 1.5)) / 0.705, Math.cos(a)]; }), h, cols);
    case 'rod': {
      const e = Math.min(0.3, (Math.min(h[1] * 0.45, Math.min(h[0], h[2]) * 0.3)) / Math.min(h[0], h[2])), f = Math.min(0.45, (e * Math.min(h[0], h[2])) / h[1]);
      const mid = [0.5, 0, -0.5].map((y): [number, number] => [1.012, -y * (1 - f)]);
      return turned([[0, -1], [1 - e * 1.7, -1], [1 - e, -1], [1 - e * 0.3, -1 + f * 0.3], [1, -1 + f], ...mid, [1, 1 - f], [1 - e * 0.3, 1 - f * 0.3], [1 - e, 1], [1 - e * 1.7, 1], [0, 1]], h, cols);
    }
    case 'cone': return turned([[0, -1], [0.86, -1], [0.965, -0.985], [1, -0.94], [0.97, -0.86], [0.8, -0.56], [0.6, -0.18], [0.41, 0.2], [0.24, 0.56], [0.135, 0.8], [0.095, 0.92], [0.055, 0.98], [0, 1]], h, cols);
    case 'cup': return turned(CUP, h, Math.max(9, cols));
    case 'ring': {
      const r = Math.min(h[0], h[2]), t = Math.min(h[1], r * 0.46), n = Math.max(6, Math.round(10 * detail));
      return skin(n, Math.max(12, Math.round(28 * detail)), (i, j) => { const f = (i / n) * Math.PI * 2, a = (j / Math.max(12, Math.round(28 * detail))) * Math.PI * 2, q = r - t + Math.cos(f) * t; return [(Math.cos(a) * q * h[0]) / r, (Math.sin(f) * t * h[1]) / t, (Math.sin(a) * q * h[2]) / r]; }, true);
    }
    case 'star': {
      const c = 30, prof: Profile = [[0, -1], [0.45, -0.86], [0.8, -0.58], [0.95, -0.3], [1, 0], [0.95, 0.3], [0.8, 0.58], [0.45, 0.86], [0, 1]];
      return skin(prof.length - 1, c, (i, j) => { const a = (j / c) * Math.PI * 2 - Math.PI / 2, k = ((j / c) * 5) % 1, d = Math.min(k, 1 - k) * 2, R = lerp(1, 0.5, Math.pow(d, 0.86)) * (d < 0.05 ? 0.96 : 1), [r, y] = prof[i]!, q = lerp(r, r * R, 1); return [Math.cos(a) * q * h[0], y * h[1], Math.sin(a) * q * h[2]]; });
    }
    case 'leaf': {
      const n = Math.max(6, Math.round(11 * detail)), c = 12, th = Math.min(h[2], h[0] * 0.16);
      return skin(n, c, (i, j) => {
        const t = i / n, a = (j / c) * Math.PI * 2, wide = Math.pow(Math.sin(Math.PI * Math.pow(t, 0.82)), 0.85) * h[0], x = Math.cos(a) * wide;
        return [x, (t * 2 - 1) * h[1], Math.sin(a) * th * (0.3 + 0.7 * Math.sin(Math.PI * t)) + (h[2] - th) * (Math.abs(x) / h[0]) * 1.1 - (h[2] - th) * 0.5 + (t - 0.35) * (t - 0.35) * Math.min(h[1] * 0.34, h[0] * 0.9)];
      });
    }
    case 'cloth': {
      const n = Math.max(6, Math.round(12 * detail)), side = Math.max(6, Math.round(12 * detail)), c = side * 2, th = Math.min(h[2] * 0.45, 0.012 + h[0] * 0.02), folds = 2.2 + noise3(seed, 1, 2) * 1.6, room = Math.max(h[2] - th, 0.02 * h[0]);
      return skin(n + 2, c, (i, j) => {
        const t = clamp((i - 1) / n), front = j < side, u = (front ? j / side : 2 - j / side) * 2 - 1, k = i === 0 || i === n + 2 ? 0 : 1, x = u * h[0], hang = 1 - t;
        if (flat) return [x, (t * 2 - 1) * h[1], (front ? 1 : -1) * th * k + room * (1 - 1.5 * Math.pow(Math.max(Math.abs(u), Math.abs(t * 2 - 1)), 3)) + Math.sin(u * folds * 2 + seed) * room * 0.16];
        const wave = Math.sin(u * folds * Math.PI + seed) * (0.35 + 0.65 * hang) + Math.sin(u * folds * 1.7 + seed * 2) * 0.35 * hang;
        return [x * (0.94 + 0.06 * hang), (t * 2 - 1) * h[1] - Math.cos(u * folds * Math.PI + seed) * h[1] * 0.035 * hang, (front ? 1 : -1) * th * k + wave * room * 0.8];
      });
    }
    case 'wedge': return boxForm(h, Math.min(h[0], h[1], h[2]) * 0.3, ([x, y, z]) => [x, -h[1] + (y + h[1]) * lerp(1, 0.1, clamp((z + h[2]) / (2 * h[2]))), z]);
    default: return boxForm(h, Math.min(h[0], h[1], h[2]) * (flat ? 0.5 : 0.34) + 0.004, (p) => p);
  }
}

/* ---------- pieces ---------- */

interface Piece { part: Part; half: V3; put: Matrix4; back: number[]; tone: V3; reach: number; solid: Sdf; flat: boolean; seed: number; big: number }

const Q = new Quaternion(), E = new Euler();
/** Each shape is modelled one way up. This says which way round the asked-for size wants it. */
function settle(s: Shape, z: V3): { half: V3; turn: Matrix4; flat: boolean } {
  const [a, b, c] = z.map((v) => v / 2) as V3, turn = new Matrix4(), thin = b <= a && b <= c ? 1 : c <= a ? 2 : 0;
  const toX = () => { turn.makeRotationZ(-Math.PI / 2); return [b, a, c] as V3; }, toZ = () => { turn.makeRotationX(Math.PI / 2); return [a, c, b] as V3; };
  if (s === 'rod') {
    const odd = [Math.abs(Math.log(b / c)), Math.abs(Math.log(a / c)) - 0.05, Math.abs(Math.log(a / b))], axis = odd.indexOf(Math.min(...odd));
    return { half: axis === 0 ? toX() : axis === 2 ? toZ() : [a, b, c], turn, flat: false };
  }
  if (s === 'ring' || s === 'star') {
    const axis = s === 'star' && thin === 1 && b > c * 0.98 ? 2 : thin;
    return { half: axis === 0 ? toX() : axis === 2 ? toZ() : [a, b, c], turn, flat: false };
  }
  if (s === 'leaf' || s === 'cloth') {
    if (thin === 1) { turn.makeBasis(new Vector3(-1, 0, 0), new Vector3(0, 0, 1), new Vector3(0, 1, 0)); return { half: [a, c, b], turn, flat: true }; }
    if (thin === 0) { turn.makeBasis(new Vector3(0, 0, -1), new Vector3(0, 1, 0), new Vector3(1, 0, 0)); return { half: [c, b, a], turn, flat: false }; }
  }
  return { half: [a, b, c], turn, flat: false };
}

function outline(s: Shape, h: V3): Sdf {
  const [a, b, c] = h, r = Math.min(a, c);
  if (s === 'ball') return egg(0, 0, 0, a, b, c);
  if (s === 'egg') { const e = egg(0, 0, 0, a, b, c); return (x, y, z) => { const k = 1 / (1 - 0.17 * clamp(y / b, -1, 1)); return e(x * k, y, z * k); }; }
  if (s === 'drop') return egg(0, -b * 0.2, 0, a * 0.95, b * 0.8, c * 0.95);
  if (s === 'ring') { const t = Math.min(b, r * 0.46); return (x, y, z) => Math.hypot(Math.hypot((x * r) / a, (z * r) / c) - (r - t), (y * t) / b) - t; }
  if (s === 'rod' || s === 'cone' || s === 'cup') return (x, y, z) => {
    const q = Math.hypot(x / a, z / c), up = clamp((y / b + 1) / 2), wide = s === 'cone' ? 1 - up * 0.92 : s === 'cup' ? 0.7 + 0.3 * up : 1;
    const wall = Math.max((q - wide) * r, Math.abs(y) - b);
    return s === 'cup' && y > -b * 0.76 ? Math.max(wall, (wide * 0.88 - q) * r) : wall;
  };
  if (s === 'star') return slab(0, 0, 0, a * 0.66, b * 0.7, c * 0.66, b * 0.4);
  if (s === 'leaf') return slab(0, 0, 0, a * 0.7, b * 0.85, c * 0.6, 0.004);
  if (s === 'wedge') { const box = slab(0, 0, 0, a, b, c, Math.min(a, b, c) * 0.3), l = Math.hypot(b, c); return (x, y, z) => Math.max(box(x, y, z), (y * c + z * b) / l); }
  return slab(0, 0, 0, a, b, c, Math.min(a, b, c) * 0.34);
}

/** Paint straight from the tin is too loud for this light. */
const soften = (c: V3): V3 => { const l = c[0] * 0.3 + c[1] * 0.6 + c[2] * 0.1, k = 1 - 0.24 * smoothstep(0.45, 0.95, l); return [lerp(c[0], l * 1.06, 0.1) * k, lerp(c[1], l, 0.1) * k, lerp(c[2], l * 0.94, 0.1) * k]; };
function pieceOf(part: Part, i: number): Piece {
  const { half, turn, flat } = settle(part.s, part.z), r = part.r ?? [0, 0, 0];
  const put = new Matrix4().makeRotationFromQuaternion(Q.setFromEuler(E.set(...(r.map((d) => (d * Math.PI) / 180) as V3)))).multiply(turn).setPosition(...part.p);
  const m = put.clone().invert().elements, f = outline(part.s, half);
  return {
    part, half, put, back: m, tone: part.m === 'glow' ? hex(part.c) : soften(hex(part.c)), reach: Math.hypot(...half) * (part.s === 'block' || part.s === 'wedge' ? 1 : 0.8), flat, seed: 7 + i * 13.7, big: Math.max(...half),
    solid: (x, y, z) => f(m[0]! * x + m[4]! * y + m[8]! * z + m[12]!, m[1]! * x + m[5]! * y + m[9]! * z + m[13]!, m[2]! * x + m[6]! * y + m[10]! * z + m[14]!),
  };
}

const KIND: Record<Stuff, KindName> = { wood: 'wood', bark: 'bark', stone: 'stone', moss: 'leaf', cloth: 'cloth', glow: 'glow', brass: 'brass', fur: 'fur', leaf: 'leaf', clay: 'skin' };
const LUMPS: Record<Stuff, number> = { wood: 0.03, bark: 0.075, stone: 0.075, moss: 0.09, cloth: 0.035, glow: 0.006, brass: 0.006, fur: 0.035, leaf: 0.06, clay: 0.022 };
const lum = (c: V3) => c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;
const round = (p: Piece) => p.part.s === 'ball' || p.part.s === 'egg';

/** Round parts of one colour that touch become one body. */
function gather(pieces: Piece[], cellOf: (big: number) => number): Piece[][] {
  const home = pieces.map((_, i) => i), find = (i: number): number => (home[i] === i ? i : (home[i] = find(home[i]!)));
  for (let i = 0; i < pieces.length; i++) for (let j = 0; j < i; j++) {
    const a = pieces[i]!, b = pieces[j]!;
    if (!round(a) || !round(b) || a.part.c !== b.part.c || a.part.m !== b.part.m || a.part.limb !== b.part.limb) continue;
    if (Math.min(...a.half, ...b.half) < cellOf(Math.max(a.big, b.big)) * 1.15) continue;
    const [ax, ay, az] = a.part.p, [bx, by, bz] = b.part.p;
    for (let t = 0; t <= 1; t += 0.1) { const x = lerp(ax, bx, t), y = lerp(ay, by, t), z = lerp(az, bz, t); if (Math.max(a.solid(x, y, z), b.solid(x, y, z)) < 0.01 * Math.min(a.big, b.big)) { home[find(i)] = find(j); break; } }
  }
  const out = new Map<number, Piece[]>();
  pieces.forEach((p, i) => { const k = find(i); if (!out.has(k)) out.set(k, []); out.get(k)!.push(p); });
  return [...out.values()];
}

/** Rods laid end to end become one bent limb: a spout, a tentacle, a horn. */
function chains(pieces: Piece[]): Map<Piece, { run: Piece[]; path: V3[]; thick: number[] }> {
  const ends = new Map<Piece, [V3, V3]>(), out = new Map<Piece, { run: Piece[]; path: V3[]; thick: number[] }>();
  for (const p of pieces) if (p.part.s === 'rod' && p.half[1] > Math.max(p.half[0], p.half[2]) * 0.55) { const e = p.put.elements, end = (s: number): V3 => [e[12]! + e[4]! * p.half[1] * s, e[13]! + e[5]! * p.half[1] * s, e[14]! + e[6]! * p.half[1] * s]; ends.set(p, [end(-1), end(1)]); }
  const thick = (p: Piece) => (p.half[0] + p.half[2]) / 2, gap = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const next = (p: Piece, at: V3, used: Set<Piece>): [Piece, 0 | 1] | null => {
    let hit: [Piece, 0 | 1] | null = null, n = 0;
    for (const [q, e] of ends) { if (q === p || q.part.c !== p.part.c || q.part.m !== p.part.m || q.part.limb !== p.part.limb || thick(q) / thick(p) > 1.9 || thick(p) / thick(q) > 1.9) continue; for (const i of [0, 1] as const) if (gap(e[i], at) < Math.min(thick(p), thick(q)) * 0.5) { n++; if (!used.has(q)) hit = [q, i]; } }
    return n === 1 ? hit : null;
  };
  const used = new Set<Piece>();
  for (const [p, e] of ends) {
    if (used.has(p) || (next(p, e[0], used) && next(p, e[1], used))) continue;
    const first = next(p, e[1], used) ? 0 : 1, run = [p], path: V3[] = [e[first]], thicks = [thick(p)];
    used.add(p);
    let at = e[first ? 0 : 1], cur = p;
    for (;;) { const n = next(cur, at, used); if (!n) break; path.push(at); used.add(n[0]); run.push(n[0]); thicks.push((thick(cur) + thick(n[0])) / 2); at = ends.get(n[0])![n[1] ? 0 : 1]; cur = n[0]; }
    path.push(at); thicks.push(thick(cur));
    if (run.length > 1) for (const q of run) out.set(q, { run, path, thick: thicks });
  }
  return out;
}

/** A tube with round ends along a smoothed path. */
function bent(path: V3[], thick: number[], detail: number, blunt: boolean): Form {
  const pts = curve(path, 5), n = pts.length, cols = Math.max(7, Math.round(13 * detail)), cap = blunt ? [[0, 0], [0.86, 0], [1, 0.12]] : [[0, -0.72], [0.5, -0.6], [0.84, -0.34], [1, 0]], rows = n + cap.length * 2;
  const V = pts.map((p) => new Vector3(...p)), dirs = V.map((_, i) => V[Math.min(n - 1, i + 1)]!.clone().sub(V[Math.max(0, i - 1)]!).normalize());
  const side = Math.abs(dirs[0]!.y) > 0.9 ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0).cross(dirs[0]!).normalize(), sides = dirs.map((d) => side.sub(d.clone().multiplyScalar(side.dot(d))).normalize().clone());
  const rad = (i: number) => { const t = (i / (n - 1)) * (thick.length - 1), k = Math.min(thick.length - 2, Math.floor(t)); return lerp(thick[k]!, thick[k + 1]!, t - k); };
  return skin(rows - 1, cols, (r, j) => {
    const start = r < cap.length, end = r >= rows - cap.length, i = start ? 0 : end ? n - 1 : r - cap.length, [wide, push] = start ? cap[r]! : end ? cap[rows - 1 - r]! : [1, 0], R = rad(i), a = (j / cols) * Math.PI * 2, d = dirs[i]!, s = sides[i]!, u = new Vector3().crossVectors(s, d);
    const c = Math.cos(a) * wide! * R, q = Math.sin(a) * wide! * R, along = push! * R * (end ? -1 : 1);
    return [V[i]!.x + s.x * c + u.x * q + d.x * along, V[i]!.y + s.y * c + u.y * q + d.y * along, V[i]!.z + s.z * c + u.z * q + d.z * along];
  });
}

/* ---------- joints ---------- */

interface Joint { limb: number; parent: number; at: V3; /** Side it hangs on: mirrored pairs flap together. */ side: number; tilt: 'x' | 'y' | 'z'; axle: Vector3; lid: { at: V3; axis: 'x' | 'y'; sign: number }; blink?: boolean; tip: V3; out: V3 }
interface Carving { geo: BufferGeometry; joints: Joint[]; radius: number; height: number; low: number; glows: { at: V3; tone: V3; big: number; joint: number; limb: number }[]; eyes: boolean; uses: number }

const mean = (list: V3[]): V3 => { const s: V3 = [0, 0, 0]; for (const p of list) for (let k = 0; k < 3; k++) s[k]! += p[k]! / list.length; return s; };
function boxOf(list: Piece[]): { min: V3; max: V3 } {
  const min: V3 = [9, 9, 9], max: V3 = [-9, -9, -9];
  for (const p of list) { const e = p.put.elements; for (let k = 0; k < 3; k++) { const h = Math.hypot(e[k]! * p.half[0], e[k + 4]! * p.half[1], e[k + 8]! * p.half[2]) * (p.part.s === 'block' ? 1.15 : 1), c = p.part.p[k]!; min[k] = Math.min(min[k]!, c - h); max[k] = Math.max(max[k]!, c + h); } }
  return { min, max };
}

/** Where a limb meets the rest of the thing, which way it points, and what turning or opening should mean for it. */
function jointFor(limb: number, own: Piece[], rest: Piece[], all: Piece[]): Joint {
  const box = boxOf(own), mid = mean([box.min, box.max]), whole = boxOf(all), centre = mean([whole.min, whole.max]), size = box.max.map((v, k) => v - box.min[k]!) as V3;
  let at: V3 = [mid[0], box.min[1], mid[2]];
  if (rest.length) {
    let sum = 0; const p = new Vector3(), acc: V3 = [0, 0, 0], reach = Math.max(...size) * 0.12 + 0.01;
    for (const o of own) for (const [x, y, z] of [[0, 0, 0], [0.8, 0, 0], [-0.8, 0, 0], [0, 0.8, 0], [0, -0.8, 0], [0, 0, 0.8], [0, 0, -0.8], [0.4, 0.4, 0], [-0.4, 0.4, 0], [0.4, -0.4, 0], [-0.4, -0.4, 0]] as const) {
      p.set(x * o.half[0], y * o.half[1], z * o.half[2]).applyMatrix4(o.put);
      let d = 9; for (const r of rest) d = Math.min(d, r.solid(p.x, p.y, p.z));
      const w = Math.exp(-Math.max(d, -reach) / reach); sum += w; acc[0] += p.x * w; acc[1] += p.y * w; acc[2] += p.z * w;
    }
    at = acc.map((v) => v / sum) as V3;
  }
  const way = mid.map((v, k) => v - at[k]!) as V3, l = Math.hypot(...way) || 1, n = way.map((v) => v / l) as V3;
  const wheel = [...own].filter((o) => (o.part.s === 'ring' || o.part.s === 'rod' || o.part.s === 'star') && o.half[1] < Math.min(o.half[0], o.half[2]) * 0.6).sort((a, b) => b.big - a.big)[0];
  const thin = size.indexOf(Math.min(...size)), other = [...size].sort((a, b) => a - b)[1]!;
  const axle = wheel ? new Vector3(wheel.put.elements[4], wheel.put.elements[5], wheel.put.elements[6]).normalize() : size[thin]! < other * 0.62 ? new Vector3(...([0, 1, 2].map((k) => (k === thin ? 1 : 0)) as V3)) : new Vector3(0, 1, 0);
  if (axle.x + axle.y + axle.z < 0) axle.negate();
  const door = thin === 2 && mid[2] > centre[2] && size[1] > size[0] * 0.8, above = mid[1] > centre[1] - 0.05 * (whole.max[1] - whole.min[1]);
  const lid = door ? { at: [box.min[0], mid[1], mid[2]] as V3, axis: 'y' as const, sign: -1 } : { at: [mid[0], above ? box.min[1] : box.max[1], Math.max(box.min[2], mid[2] - size[2] * 0.42)] as V3, axis: 'x' as const, sign: above ? -1 : 1 };
  const out = mid.map((v, k) => v - (k === 1 ? lerp(centre[1], whole.min[1], 0.3) : centre[k]!)) as V3, ol = Math.hypot(...out) || 1;
  const tip = [...own].map((o) => o.part.p).sort((p, q) => Math.hypot(q[0] - at[0], q[1] - at[1], q[2] - at[2]) - Math.hypot(p[0] - at[0], p[1] - at[1], p[2] - at[2]))[0]!;
  return { limb, parent: 0, at, side: Math.abs(n[0]) > 0.35 ? Math.sign(n[0]) : 1, tilt: Math.abs(n[2]) > 0.72 ? 'y' : 'z', axle, lid, tip: [tip[0], tip[1], tip[2]], out: out.map((v) => v / ol) as V3 };
}

const gap = (a: Piece[], b: Piece[]): number => Math.min(...a.flatMap((p) => b.map((q) => Math.hypot(p.part.p[0] - q.part.p[0], p.part.p[1] - q.part.p[1], p.part.p[2] - q.part.p[2]))));
/** A pair of wings or four wheels share a limb number but need a joint each. */
function split(own: Piece[], does: Set<string>): Piece[][] {
  // A door and its knob open together.
  if (does.has('open') || does.has('spit') || does.has('puff')) return [own];
  const spins = does.has('spin');
  const sets: Piece[][] = [];
  for (const p of own) {
    const hits = sets.filter((s) => s.some((q) => { const [ax, ay, az] = p.part.p, [bx, by, bz] = q.part.p; for (let t = 0; t <= 1; t += 0.125) { const x = lerp(ax, bx, t), y = lerp(ay, by, t), z = lerp(az, bz, t); if (Math.max(p.solid(x, y, z), q.solid(x, y, z)) < 0.02 * (p.big + q.big)) return true; } return false; }));
    const merged = [p, ...hits.flat()];
    for (const h of hits) sets.splice(sets.indexOf(h), 1);
    sets.push(merged);
  }
  // A crumb belongs to whatever big piece is nearest.
  const big = (s: Piece[]) => Math.max(...s.map((p) => p.big)), most = Math.max(...sets.map(big));
  for (const s of sets.filter((q) => big(q) < most * 0.3)) {
    const home = sets.filter((q) => q !== s && big(q) >= most * 0.3).sort((a, b) => gap(a, s) - gap(b, s))[0];
    if (home) { home.push(...s); sets.splice(sets.indexOf(s), 1); }
  }
  if (sets.length < 2 || sets.length > 6) return [own];
  // Many pieces on one hub, like a carousel, turn as one. Wheels each turn on their own axle.
  if (spins && !sets.every((s) => s.some((p) => (p.part.s === 'ring' || p.part.s === 'rod' || p.part.s === 'star') && p.half[1] < Math.min(p.half[0], p.half[2]) * 0.6 && Math.abs(p.put.elements[5]!) < 0.5))) return [own];
  return sets;
}

/* ---------- carving ---------- */

const carvings = new Map<string, Carving>();

function carve(thing: Thing): Carving {
  const key = JSON.stringify([thing.parts, thing.habits.map((h) => [h.do, h.limb])]), known = carvings.get(key);
  if (known) { known.uses++; return known; }
  const pieces = thing.parts.map(pieceOf), whole = boxOf(pieces), size = Math.max(...whole.max.map((v, k) => v - whole.min[k]!)), floor = thing.kind === 'thing' && whole.min[1] > -0.02 * size;
  const isEye = (p: Piece) => round(p) && (lum(p.tone) < 0.012 ? p.big < size * 0.13 : lum(p.tone) < 0.03 && p.big < size * 0.045) && p.part.p[2] > whole.min[2] + (whole.max[2] - whole.min[2]) * 0.3;
  const eyes = pieces.filter(isEye), kit = new Kit(hashString(key) % 9973), rand = rng(hashString(key));

  // Joints first: a limb only needs one if a habit moves it.
  const moved = new Set(thing.habits.filter((h) => h.limb !== undefined && h.do !== 'glow' && h.do !== 'note').map((h) => h.limb!));
  const joints: Joint[] = [{ limb: -1, parent: -1, at: [0, whole.min[1], 0], side: 1, tilt: 'z', axle: new Vector3(0, 1, 0), lid: { at: [0, whole.min[1], whole.min[2]], axis: 'x', sign: -1 }, tip: [0, whole.max[1], 0], out: [0, 1, 0] }];
  const jointOf = new Map<Piece, number>();
  for (const limb of moved) {
    const own = pieces.filter((p) => p.part.limb === limb), rest = pieces.filter((p) => p.part.limb !== limb);
    if (!own.length) continue;
    for (const set of split(own, new Set(thing.habits.filter((h) => h.limb === limb).map((h) => h.do)))) { for (const p of set) jointOf.set(p, joints.length); joints.push(jointFor(limb, set, rest, pieces)); }
  }
  // Eyes that match in height blink together.
  for (const e of eyes) {
    if (jointOf.has(e) && joints[jointOf.get(e)!]!.blink) continue;
    const parent = jointOf.get(e) ?? 0, pair = eyes.filter((q) => (jointOf.get(q) ?? 0) === parent && Math.abs(q.part.p[1] - e.part.p[1]) < e.half[1] * 0.6);
    if (joints.length >= 16) break;
    for (const q of pair) jointOf.set(q, joints.length);
    joints.push({ ...joints[0]!, limb: -2, parent, at: [0, mean(pair.map((q) => q.part.p))[1], e.part.p[2]], blink: true });
  }

  const bone: number[] = [], shine: number[] = [];
  const claim = (from: number, joint: number, limb: number) => { for (let i = from; i < kit.size; i++) { bone.push(joint); shine.push(limb); } };
  const reach = size * 0.075 + 0.012;

  /** Contact shade from neighbours, worn edges, a warm top and a cool foot. This is most of what makes a pile of shapes look like one object. */
  const colour = (own: Piece[], f: { pos: ArrayLike<number>; nrm: ArrayLike<number>; wear?: number[]; col?: ArrayLike<number> }): number[] => {
    const lead = own[0]!, stuff = lead.part.m, out: number[] = [], near = pieces.filter((q) => !own.includes(q) && own.some((o) => Math.hypot(q.part.p[0] - o.part.p[0], q.part.p[1] - o.part.p[1], q.part.p[2] - o.part.p[2]) < q.reach + o.reach + reach * 1.5));
    const t = lead.tone, tint = 1 + (noise3(lead.seed, 3, 1) - 0.5) * 0.1, bright = lum(t), pale: V3 = stuff === 'wood' || stuff === 'bark' ? mixTone(t, hex(WOOD.cut), 0.62) : mixTone(t, [1, 0.97, 0.9], stuff === 'stone' ? 0.3 : 0.16);
    const usual = f.wear ? f.wear.reduce((a, b) => a + Math.max(0, b), 0) / f.wear.length : 0;
    for (let i = 0; i < f.pos.length; i += 3) {
      const x = f.pos[i]!, y = f.pos[i + 1]!, z = f.pos[i + 2]!, nx = f.nrm[i]!, ny = f.nrm[i + 1]!, nz = f.nrm[i + 2]!;
      let occ = 0;
      for (const q of near) { const d = q.solid(x + nx * reach * 0.55, y + ny * reach * 0.55, z + nz * reach * 0.55); if (d < reach * 0.55) occ = Math.max(occ, clamp((reach * 0.55 - d) / (reach * 0.95))) * 0.8 + occ * 0.2; }
      if (floor) occ = Math.max(occ, clamp(1 - (y - whole.min[1]) / (reach * 1.5)) * (ny < 0.3 ? 0.62 : 0.2));
      const blot = noise3((x * 2.6) / size + lead.seed, (y * 2.6) / size, (z * 2.6) / size), lift = 0.9 + 0.13 * ny + 0.12 * (blot - 0.5) + 0.07 * ((y - whole.min[1]) / size);
      const w = f.wear ? smoothstep(usual + 0.07, usual + 0.36, f.wear[i / 3]!) * (stuff === 'cloth' || stuff === 'fur' || stuff === 'leaf' || stuff === 'moss' ? 0.35 : 0.85) : 0;
      const shade = (1 - 0.62 * occ) * lift * tint * (f.col ? f.col[i]! : 1);
      const c = w > 0 ? mixTone(t, pale, w * (0.6 + 0.5 * blot)) : t;
      // Shade drifts towards plum, never towards grey.
      out.push(c[0] * shade, c[1] * shade * (1 - 0.07 * occ), c[2] * shade * (1 + (bright > 0.05 ? 0.1 : 0) * occ));
    }
    return out;
  };

  const lookOf = (p: Piece): Look => {
    const m = p.part.m;
    if (m === 'glow') return { color: p.tone, kind: 'glow', glow: lerp(4.4, 1.7, smoothstep(0.03, 0.3, p.big)) / (0.55 + lum(p.tone)), phase: noise3(p.seed, 2, 2) * 0.3 };
    if (isEye(p)) return { color: p.tone, kind: 'brass' };
    return { color: p.tone, kind: m ? KIND[m] : 'skin', moss: m === 'moss' ? 1 : m === 'stone' ? 0.42 : m === 'bark' ? 0.3 : 0 };
  };

  const smooth = tier === 'low' ? 15 : tier === 'mid' ? 20 : 25, cellOf = (big: number) => (big * 2) / smooth, started = performance.now();
  const runs = chains(pieces), told = new Set<Piece>();
  for (const p of pieces) {
    const run = runs.get(p);
    if (!run || told.has(p)) continue;
    for (const q of run.run) told.add(q);
    const start = kit.size, m = p.part.m, f = bent(run.path, run.thick, clamp(0.5 + run.thick[0]! / (size * 0.12), 0.5, 1) * DETAIL, m === 'wood' || m === 'bark' || m === 'stone');
    rumple(f.pos, f.nrm, p, run.thick[0]! * LUMPS[m ?? 'clay']);
    kit.tris(f.pos, f.nrm, f.uv.map((v, i) => v + p.seed * (i % 2 ? 0.3 : 1)), f.idx, lookOf(p), colour(run.run, f));
    claim(start, jointOf.get(p) ?? 0, p.part.limb ?? 8);
  }
  for (const set of gather(pieces.filter((p) => !told.has(p)), cellOf)) {
    const lead = set.reduce((a, b) => (b.half[0] * b.half[1] * b.half[2] > a.half[0] * a.half[1] * a.half[2] ? b : a)), joint = jointOf.get(lead) ?? 0, limb = lead.part.limb ?? 8, from = kit.size;
    const before = performance.now();
    if (set.length > 1 && before - started < CLAY_MS && mayMelt(before)) {
      const order = [lead, ...set.filter((p) => p !== lead).sort((a, b) => b.big - a.big)], b = boxOf(set), cell = Math.max(...b.max.map((v, k) => v - b.min[k]!)) / (smooth * 1.12);
      // Flesh runs together. Wool, leaves and cloud keep their lumps.
      const melt = lead.part.m === 'cloth' ? 0.24 : lead.part.m === 'leaf' || lead.part.m === 'moss' ? 0.3 : 0.62, k = order.map((p) => Math.min(...p.half) * melt + cell * 0.2);
      const f: Sdf = (x, y, z) => { let d = order[0]!.solid(x, y, z); for (let i = 1; i < order.length; i++) d = smin(d, order[i]!.solid(x, y, z), k[i]!); return d; };
      const pad = cell * 2.2, g = meshSdf(f, { min: b.min.map((v) => v - pad) as V3, max: b.max.map((v) => v + pad) as V3, cell, shade: cell * 5, color: () => [1, 1, 1] });
      const P = g.getAttribute('position').array as Float32Array, N = g.getAttribute('normal').array as Float32Array, uv = g.getAttribute('uv').array as Float32Array;
      if (P.length) {
        rumple(P, N, lead, Math.min(...lead.half) * LUMPS[lead.part.m ?? 'clay'] * 0.8);
        kit.tris(P as unknown as number[], N as unknown as number[], uv as unknown as number[], g.index!.array as unknown as number[], lookOf(lead), colour(set, { pos: P, nrm: N, col: g.getAttribute('color').array as Float32Array }));
        claim(from, joint, limb);
        for (const p of set) trim(p, true);
        g.dispose();
        purse.left -= performance.now() - before;
        continue;
      }
    }
    for (const p of set) {
      const start = kit.size;
      const detail = clamp(0.36 + 0.72 * Math.sqrt(p.big / (size * 0.42)), 0.36, 1) * DETAIL, f = form(p.part.s, p.half, detail, p.seed, p.flat || p.part.m === 'glow');
      place(p, f, isEye(p) ? 0 : LUMPS[p.part.m ?? 'clay']);
      kit.tris(f.pos, f.nrm, f.uv, f.idx, lookOf(p), colour([p], f));
      claim(start, jointOf.get(p) ?? 0, p.part.limb ?? 8);
      trim(p, false);
    }
  }

  /** The small marks of having been made by hand: thread, sawn ends, leaves, a light in the eye. */
  function trim(p: Piece, blended: boolean): void {
    const start = kit.size, m = p.part.m, limb = p.part.limb ?? 8, joint = jointOf.get(p) ?? 0, h = p.half;
    const spot = (x: number, y: number, z: number): V3 => { const v = new Vector3(x, y, z).applyMatrix4(p.put); return [v.x, v.y, v.z]; };
    if (isEye(p)) {
      const way = new Vector3(-0.36, 0.5, 0.8).normalize(), e = p.put.elements;
      const reachOut = 1 / Math.hypot((way.x * e[0]! + way.y * e[1]! + way.z * e[2]!) / h[0], (way.x * e[4]! + way.y * e[5]! + way.z * e[6]!) / h[1], (way.x * e[8]! + way.y * e[9]! + way.z * e[10]!) / h[2]);
      const c = p.part.p, s = Math.min(...h) * 0.3, f = form('ball', [s, s, s * 0.8], 0.34, 1, false);
      for (let i = 0; i < f.pos.length; i += 3) { f.pos[i]! += c[0] + way.x * reachOut * 0.93; f.pos[i + 1]! += c[1] + way.y * reachOut * 0.93; f.pos[i + 2]! += c[2] + way.z * reachOut * 0.93; }
      kit.tris(f.pos, f.nrm, f.uv, f.idx, { color: '#fffaf0', kind: 'glow', glow: 0.75, vary: 0 });
      claim(start, joint, 9);
      return;
    }
    if (m === 'bark' && p.part.s === 'rod' && !blended) for (const end of [-1, 1]) {
      const f = turned([[0, -1], [0.86, -1], [0.9, 0], [0.84, 0.9], [0.5, 1], [0, 1]], [h[0] * 0.98, Math.min(h[1] * 0.1, 0.012 + h[0] * 0.05), h[2] * 0.98], Math.max(8, Math.round(16 * DETAIL)));
      const m4 = p.put.clone().multiply(new Matrix4().makeTranslation(0, end * h[1], 0)).multiply(new Matrix4().makeRotationX(end < 0 ? Math.PI : 0));
      move(f, m4);
      kit.tris(f.pos, f.nrm, f.uv.map((_, i) => (i % 2 ? Math.hypot(f.pos[(i >> 1) * 3]! - p.part.p[0], f.pos[(i >> 1) * 3 + 2]! - p.part.p[2]) * 5 : 0.3)), f.idx, { color: WOOD.cut, kind: 'wood' });
    }
    if (m === 'cloth' && p.big > size * 0.09) {
      const thread: Look = { color: lum(p.tone) > 0.24 ? mixTone(p.tone, [0.12, 0.07, 0.05], 0.55) : mixTone(p.tone, [1, 0.93, 0.78], 0.62), kind: 'cloth', vary: 0.05 }, r = clamp(p.big * 0.022, 0.003, 0.016);
      const path = seam(p);
      const lift = (q: V3, n: V3): V3 => spot(q[0] + n[0] * r * 0.5, q[1] + n[1] * r * 0.5, q[2] + n[2] * r * 0.5);
      for (const [a, b, n] of path) kit.tube([lift(a, n), lift(mean([a, b]).map((v, k) => v + n[k]! * r * 0.5) as V3, n), lift(b, n)], r, thread, 5, false);
    }
    if ((m === 'leaf' || m === 'moss' || m === 'fur') && p.big > size * 0.07 && (round(p) || p.part.s === 'ring' || p.part.s === 'cone' || p.part.s === 'drop')) tufts(p, m);
    if (kit.size > start) claim(start, joint, limb);
  }

  /** Overlapping leaves on a bush, stubble on moss, tufts of fur. */
  function tufts(p: Piece, stuff: 'leaf' | 'moss' | 'fur'): void {
    const moss = stuff === 'moss', fur = stuff === 'fur', h = p.half, mid = Math.cbrt(h[0] * h[1] * h[2]);
    const area = p.part.s === 'ring' ? 20 * h[0] * h[1] : (12 * (h[0] * h[1] + h[1] * h[2] + h[0] * h[2])) / 3, s = fur ? clamp(mid * 0.27, size * 0.02, size * 0.055) : clamp(mid * (moss ? 0.15 : 0.3), size * 0.02, size * 0.085);
    const n = Math.min(fur ? 190 : 210, Math.round((area / (s * s)) * (moss ? 0.5 : fur ? 0.7 : 0.62) * DETAIL * lerp(0.6, 1, quality.leaves)));
    const pos: number[] = [], nrm: number[] = [], uv: number[] = [], idx: number[] = [], col: number[] = [], v = new Vector3(), d = new Vector3(), up = new Vector3(), side = new Vector3(), along = new Vector3(), linear = p.put, others = pieces.filter((q) => q !== p);
    for (let i = 0; i < n; i++) {
      const y = 1 - (2 * (i + 0.5)) / n, a = i * 2.39996, r = Math.sqrt(1 - y * y);
      if (p.part.s === 'ring') { const u = rand() * 6.283, f = rand() * 6.283, R = Math.min(h[0], h[2]), t = Math.min(h[1], R * 0.46); d.set(Math.cos(f) * Math.cos(u), Math.sin(f), Math.cos(f) * Math.sin(u)); v.set((R - t) * Math.cos(u), 0, (R - t) * Math.sin(u)).addScaledVector(d, t); }
      else if (p.part.s === 'cone') { const t = Math.pow(rand(), 1.6), w = 1 - t * 0.93; d.set(Math.cos(a), 0.45, Math.sin(a)).normalize(); v.set(Math.cos(a) * w * h[0], (t * 2 - 1) * h[1], Math.sin(a) * w * h[2]); }
      else if (p.part.s === 'drop') { const t = Math.acos(y), w = (Math.sin(t) * Math.pow(Math.sin(t / 2), 1.5)) / 0.705; v.set(w * Math.cos(a) * h[0], y * h[1], w * Math.sin(a) * h[2]); d.set(Math.cos(a) / h[0], (y < 0 ? y * 1.4 : 0.35) / h[1], Math.sin(a) / h[2]).normalize(); }
      else { v.set(r * Math.cos(a) * h[0], y * h[1], r * Math.sin(a) * h[2]); d.set((r * Math.cos(a)) / h[0], y / h[1], (r * Math.sin(a)) / h[2]).normalize(); }
      v.applyMatrix4(linear); d.transformDirection(linear);
      if (others.some((q) => q.solid(v.x, v.y, v.z) < (fur ? s * 0.55 : -s * 0.1))) continue;
      // Leaves hang like roof tiles: tips down and a little outwards.
      up.set(0, 1, 0).addScaledVector(d, -d.y).normalize(); if (up.lengthSq() < 0.5) up.set(1, 0, 0);
      side.crossVectors(up, d).normalize(); const spin = (rand() - 0.5) * 1.5;
      along.copy(up).multiplyScalar(-Math.cos(spin)).addScaledVector(side, Math.sin(spin)).addScaledVector(d, moss ? 0.75 : fur ? 0.16 : 0.42).normalize(); side.crossVectors(d, along).normalize();
      const L = s * (0.75 + rand() * 0.55), W = L * (moss ? 0.3 : fur ? 0.27 : 0.46), o = pos.length / 3, k = fur ? 0.93 + rand() * 0.16 + 0.06 * d.y : 0.78 + rand() * 0.42 + 0.16 * d.y, warm = 1 + (rand() - 0.5) * (fur ? 0.1 : 0.24);
      const at = (q: number, w: number, lift: number) => pos.push(v.x + along.x * L * q + side.x * W * w + d.x * L * lift, v.y + along.y * L * q + side.y * W * w + d.y * L * lift, v.z + along.z * L * q + side.z * W * w + d.z * L * lift);
      at(-0.25, 0, 0.0); at(0.3, 1, 0.1); at(1, 0, 0.02); at(0.3, -1, 0.1); at(0.35, 0, 0.0);
      for (let q = 0; q < 5; q++) { const tilt = q === 1 ? 0.35 : q === 3 ? -0.35 : 0; const nx = d.x + side.x * tilt, ny = d.y + side.y * tilt, nz = d.z + side.z * tilt, l = Math.hypot(nx, ny, nz); nrm.push(nx / l, ny / l, nz / l); uv.push(0, 0); const b = k * (fur ? (q === 2 ? 1.1 : 0.98) : q === 2 ? 1.16 : q === 0 ? 0.72 : 1); col.push(p.tone[0] * b * warm, p.tone[1] * b, (p.tone[2] * b) / warm); }
      idx.push(o, o + 1, o + 4, o + 1, o + 2, o + 4, o + 2, o + 3, o + 4, o + 3, o, o + 4);
      // A second winding so the undersides show at the rim.
      idx.push(o, o + 4, o + 1, o + 1, o + 4, o + 2, o + 2, o + 4, o + 3, o + 3, o + 4, o);
    }
    if (idx.length) kit.tris(pos, nrm, uv, idx, { color: p.tone, kind: fur ? 'fur' : 'leaf' }, col);
  }

  const geo = kit.build(), four = new Uint16Array(bone.length * 4), weight = new Float32Array(bone.length * 4);
  for (let i = 0; i < bone.length; i++) { four[i * 4] = bone[i]!; weight[i * 4] = 1; }
  geo.setAttribute('skinIndex', new BufferAttribute(four, 4));
  geo.setAttribute('skinWeight', new BufferAttribute(weight, 4));
  geo.setAttribute('aLimb', new BufferAttribute(new Float32Array(shine), 1));
  const glows = pieces.filter((p) => p.part.m === 'glow').sort((a, b) => b.big - a.big).slice(0, 2).map((p) => ({ at: [...p.part.p] as V3, tone: p.tone, big: p.big, joint: jointOf.get(p) ?? 0, limb: p.part.limb ?? 8 }));
  const c: Carving = { geo, joints, radius: Math.max(-whole.min[0], whole.max[0], -whole.min[2], whole.max[2]), height: whole.max[1], low: Math.min(0, whole.min[1]), glows, eyes: eyes.length > 1, uses: 1 };
  geo.boundingSphere = new Sphere(new Vector3(0, (whole.min[1] + whole.max[1]) / 2, 0), size * 1.25);
  carvings.set(key, c);
  return c;
}

const mixTone = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

function move(f: Form, m: Matrix4): void {
  const v = new Vector3();
  for (let i = 0; i < f.pos.length; i += 3) {
    v.set(f.pos[i]!, f.pos[i + 1]!, f.pos[i + 2]!).applyMatrix4(m); f.pos[i] = v.x; f.pos[i + 1] = v.y; f.pos[i + 2] = v.z;
    v.set(f.nrm[i]!, f.nrm[i + 1]!, f.nrm[i + 2]!).transformDirection(m); f.nrm[i] = v.x; f.nrm[i + 1] = v.y; f.nrm[i + 2] = v.z;
  }
}

/** Lumps along the normal, as if a paw had been over it. */
function rumple(P: Float32Array | number[], N: ArrayLike<number>, p: Piece, amount: number): void {
  if (!amount) return;
  const f = 1.7 / Math.max(0.02, p.big), hard = p.part.m === 'stone' || p.part.m === 'wood' || p.part.m === 'bark';
  for (let i = 0; i < P.length; i += 3) {
    const x = P[i]! * f, y = P[i + 1]! * f, z = P[i + 2]! * f;
    let n = noise3(x + p.seed, y, z) * 0.68 + noise3(x * 2.3, y * 2.3 + p.seed, z * 2.3) * 0.32 - 0.5;
    // Teeth and chisels leave flats, not dimples.
    if (hard) n = Math.abs(n) * 1.5 - 0.28;
    for (let k = 0; k < 3; k++) P[i + k]! += N[i + k]! * n * amount * 2;
  }
}

function place(p: Piece, f: Form, lumps: number): void {
  // Nothing made by hand is quite straight.
  const lean = (noise3(p.seed, 9, 4) - 0.5) * 0.05 * (lumps > 0.01 ? 1 : 0), long = p.half[1] >= p.half[0] && p.half[1] >= p.half[2], [hx, , hz] = p.half, s = p.seed;
  if (!long && p.part.s !== 'rod' && p.part.s !== 'cone' && p.part.s !== 'cup') { const wide = hx >= hz; for (let i = 0; i < f.pos.length / 3; i++) { f.uv[i * 2] = f.pos[i * 3 + (wide ? 0 : 2)]! + s; f.uv[i * 2 + 1] = f.pos[i * 3 + 1]! + f.pos[i * 3 + (wide ? 2 : 0)]! * 0.7 + s * 0.3; } }
  else for (let i = 0; i < f.uv.length; i += 2) { f.uv[i]! += s; f.uv[i + 1]! += s * 0.3; }
  for (let i = 0; i < f.pos.length; i += 3) f.pos[i]! += f.pos[i + 1]! * lean;
  rumple(f.pos, f.nrm, p, Math.min(...p.half.filter((h) => h > p.big * 0.12)) * lumps);
  move(f, p.put);
}

/** Where a row of stitches would run on each shape: start, end and outward direction of every stitch. */
function seam(p: Piece): [V3, V3, V3][] {
  const [a, b, c] = p.half, out: [V3, V3, V3][] = [], s = p.part.s;
  const run = (n: number, at: (t: number) => [V3, V3]) => { for (let i = 0; i < n; i++) { const [q, m] = at((i + 0.22) / n), [r] = at((i + 0.72) / n); out.push([q, r, m]); } };
  const n = Math.round(clamp(9 + p.big * 6, 8, 15) * lerp(0.7, 1, quality.leaves));
  if (s === 'ball' || s === 'egg') run(n, (t) => { const th = lerp(0.16, 0.84, t) * Math.PI, az = 0.55, k = s === 'egg' ? 1 + 0.17 * Math.cos(th) : 1, d: V3 = [Math.sin(th) * Math.sin(az), -Math.cos(th), Math.sin(th) * Math.cos(az)]; return [[d[0] * a * k * 1.01, d[1] * b, d[2] * c * k * 1.01], d]; });
  else if (s === 'cone' || s === 'cup' || s === 'rod') run(n + 4, (t) => { const an = t * Math.PI * 2, y = s === 'cup' ? 0.72 : -0.74, k = s === 'cone' ? 0.9 : s === 'cup' ? 0.985 : 1.02, d: V3 = [Math.cos(an), 0, Math.sin(an)]; return [[d[0] * a * k, b * y, d[2] * c * k], d]; });
  else if (s === 'block') for (const y of [0.74, -0.74]) run(Math.round(n * 0.7), (t) => [[lerp(-0.86, 0.86, t) * a, y * b, c * 1.01], [0, 0, 1]]);
  return out;
}

/* ---------- materials ---------- */

const LIVING_VERT = `attribute float aLimb; varying float vShine; uniform float uShine[10];`;
/** The town's paint with two extras: each limb can be dimmed or lit, and it can be filled from the ground up. */
function livingPaint(): { mat: MeshLambertMaterial; shine: Float32Array; fill: { value: number } } {
  const mat = makePaint({ local: true }), base = mat.onBeforeCompile, shine = new Float32Array(10).fill(1), fill = { value: 1e3 };
  mat.onBeforeCompile = (s, gl) => {
    base.call(mat, s, gl);
    Object.assign(s.uniforms, { uShine: { value: shine }, uFill: fill });
    s.vertexShader = s.vertexShader.replace('#include <common>', `${LIVING_VERT}\n#include <common>`).replace('vSurf = aSurf;', 'vSurf = aSurf; vShine = uShine[int(aLimb + 0.5)];');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', 'varying float vShine; uniform float uFill;\n#include <common>')
      .replace('diffuseColor.rgb = paintSurface(diffuseColor.rgb);', `
        float fillEdge = uFill - vOPos.y + (texture2D(uDetail, vOPos.xz * 1.9 + vOPos.y * 0.7).r - 0.5) * 0.22;
        if (fillEdge < 0.0) discard;
        vec3 asleep = diffuseColor.rgb * 0.8;
        diffuseColor.rgb = paintSurface(diffuseColor.rgb);
        if (vSurf.x > 4.5 && vSurf.x < 5.5) diffuseColor.rgb = mix(asleep, diffuseColor.rgb, clamp(vShine, 0.0, 1.0));`)
      .replace('+ paintGlow + diffuseColor.rgb * uFlash;', '+ paintGlow * vShine + diffuseColor.rgb * max(vShine - 1.0, 0.0) * (vSurf.x > 4.5 && vSurf.x < 5.5 ? 0.0 : 0.85) + vec3(1.0, 0.86, 0.6) * (1.0 - smoothstep(0.0, 0.09, fillEdge)) * 1.6;');
  };
  mat.customProgramCacheKey = () => 'thing-living';
  return { mat, shine, fill };
}

/** Chalk: a breathing outline with a breath of white inside, broken where the stick skipped. */
function chalk(line: boolean, uniforms: Record<string, { value: unknown }>): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: { ...U, ...uniforms }, defines: { LAMPS: quality.lamps }, transparent: true, depthWrite: false, side: line ? BackSide : 0,
    vertexShader: `varying vec3 vP, vN, vW; uniform vec2 uRes; uniform float uPx;
      void main() { vP = position; vN = normalize(mat3(modelMatrix) * normal); vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vec4 q = projectionMatrix * viewMatrix * w;
        ${line ? 'vec2 n = (projectionMatrix * viewMatrix * vec4(vN, 0.0)).xy; float l = length(n); if (l > 0.0001) q.xy += n / l * uPx * 2.0 / uRes * q.w; q.z += 0.0004 * q.w;' : 'q.z -= 0.00002 * q.w;'}
        gl_Position = q; }`,
    fragmentShader: `varying vec3 vP, vN, vW; uniform float uFill, uFaint; uniform vec3 uChalk; ${GLSL_WORLD}
      void main() {
        float edge = uFill - vP.y + (texture2D(uDetail, vP.xz * 1.9 + vP.y * 0.7).r - 0.5) * 0.22;
        if (edge > 0.0) discard;
        float grain = texture2D(uDetail, vP.xy * 2.3 + vP.z * 1.7).a, breath = 0.86 + 0.14 * sin(uTime * 1.9);
        ${line ? 'float a = smoothstep(0.24, 0.52, grain) * 0.95;' : 'vec3 v = normalize(cameraPosition - vW); float rim = pow(1.0 - abs(dot(normalize(vN), v)), 2.2); float a = 0.10 + 0.34 * rim + (grain - 0.5) * 0.12;'}
        vec3 c = uChalk * (0.62 + 0.5 * (1.0 - uNight * 0.45));
        gl_FragColor = vec4(c, a * breath * uFaint);
      }`,
  });
}

/* ---------- the living thing ---------- */

const back = (t: number) => { const c = 1.9, u = clamp(t) - 1; return 1 + (c + 1) * u * u * u + c * u * u; };
const bounce = (t: number) => Math.exp(-3.4 * t) * Math.cos(t * 9.5);
interface Pulse { at: number; force: number; told: boolean }
interface Mind { habit: Habit; pulses: Pulse[]; hold: number; joints: number[] }

const PUFFS = 7;
const puffPaint = () => paint({ local: true });

export function buildThing(thing: Thing, options: { ghost?: boolean; size?: number } = {}): ThingView {
  const c = carve(thing), scale = options.size ?? 1, group = new Group(), body = new Group();
  body.scale.setScalar(scale);
  group.add(body);
  const lit = thing.habits.filter((h) => h.do === 'glow'), special = !!options.ghost || lit.length > 0;
  const living = special ? livingPaint() : null, mat: Material = living ? living.mat : paint({ local: true });
  const moves = c.joints.length > 1 || thing.habits.length > 0;

  let mesh: Mesh, bones: Float32Array | null = null, skeleton: Skeleton | null = null;
  if (moves) {
    const s = new SkinnedMesh(c.geo, mat);
    skeleton = new Skeleton(c.joints.map(() => new Bone()), c.joints.map(() => new Matrix4()));
    // Joints live in the thing's own space, so nothing is recomputed or uploaded unless it actually moves.
    skeleton.update = () => {};
    s.bindMode = DetachedBindMode;
    s.bind(skeleton, new Matrix4());
    skeleton.computeBoneTexture();
    bones = skeleton.boneMatrices as Float32Array;
    for (let i = 0; i < c.joints.length; i++) new Matrix4().toArray(bones, i * 16);
    s.boundingSphere = c.geo.boundingSphere!.clone();
    mesh = s;
  } else mesh = new Mesh(c.geo, mat);
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.name = thing.name;
  body.add(mesh);

  const minds: Mind[] = thing.habits.map((habit) => ({ habit, pulses: [], hold: 0, joints: habit.limb === undefined ? [0] : c.joints.map((j, i) => (j.limb === habit.limb ? i : -1)).filter((i) => i >= 0) }));
  for (const m of minds) if (!m.joints.length) m.joints.push(0);
  const calm = Math.max(4, ...thing.habits.filter((h) => h.on === 'always').map((h) => ((h.wait ?? 0) < 4 ? 4 : (h.wait ?? 0) < 8 ? 8 : 16)));
  const angles = c.joints.map(() => 0), lamps: Lamp[] = [], seed = hashString(thing.name) % 97;
  // One warm light per thing is plenty; the brightest part wins.
  const g0 = c.glows[0];
  if (g0) lamps.push({ x: 0, y: -999, z: 0, radius: clamp(2.2 + g0.big * scale * 14, 2.4, 9), color: [g0.tone[0] * 1.5, g0.tone[1] * 1.5, g0.tone[2] * 1.5], phase: 0 });

  let puffs: Mesh[] = [], smoke: { at: number; from: V3; way: V3; seed: number }[] = [], nearBeat = -99, nearFrom = -99, wasNight = false, lastBeat: number | null = null, still = false, nextBlink = 2 + seed * 0.05, clock = 0, amount = options.ghost ? 0 : 1;
  const chalks: Mesh[] = [];
  if (options.ghost && living) {
    const shared = { uFill: living.fill, uChalk: { value: new Vector3(...hex(CHALK)) }, uFaint: { value: 1 }, uPx: { value: tier === 'low' ? 1.3 : 2.1 } };
    const veil = new Mesh(c.geo, new ShaderMaterial({ colorWrite: false, uniforms: { uFill: living.fill }, vertexShader: 'varying float vY; void main() { vY = position.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'varying float vY; uniform float uFill; void main() { if (vY < uFill - 0.1) discard; gl_FragColor = vec4(0.0); }' }));
    const inside = new Mesh(c.geo, chalk(false, shared)), edge = new Mesh(c.geo, chalk(true, shared));
    veil.renderOrder = 20; inside.renderOrder = 21; edge.renderOrder = 22;
    (veil.material as ShaderMaterial).transparent = true;
    chalks.push(veil, inside, edge);
    body.add(...chalks);
    mesh.visible = false; mesh.castShadow = false;
  }

  const spot = new Vector3(), way = new Vector3(), M = new Matrix4(), T = new Matrix4(), quat = new Quaternion(), axis = new Vector3(), grow = new Vector3(), shift = new Vector3();
  const mouth = (m: Mind): { at: V3; way: V3 } => {
    const j = c.joints[m.joints[0]!]!;
    if (m.habit.limb !== undefined && j.limb >= 0) return { at: j.tip, way: [j.out[0], Math.max(0.35, j.out[1]), j.out[2]] };
    return { at: j.tip, way: [0, 1, 0.15] };
  };

  const view: ThingView = {
    group, radius: c.radius * scale, height: c.height * scale, low: c.low * scale, lamps,
    hear(on, beat, strength = 1) {
      if (amount < 1) return;
      // Nightfall is noticed in `update`. Being told as well must not ring everything twice.
      if (on === 'night') { if (wasNight) return; wasNight = true; }
      const fresh = on !== 'near' || beat - nearBeat > 2;
      if (on === 'near') { if (fresh) nearFrom = beat; nearBeat = beat; }
      if (!fresh) return;
      for (const m of minds) if (m.habit.on === on) begin(m, beat + (m.habit.wait ?? 0), strength, beat);
    },
    update(dt, beat) {
      clock += dt;
      if (amount < 1) { const k = 1 + Math.sin(U.uTime.value * 1.9) * 0.012; body.scale.setScalar(scale * k); return; }
      const night = U.uNight.value > 0.45, prev = lastBeat ?? beat;
      lastBeat = beat;
      if (night !== wasNight) { wasNight = night; if (night) for (const m of minds) if (m.habit.on === 'night') begin(m, beat + (m.habit.wait ?? 0), 1, beat); }
      let busy = false;
      for (const m of minds) {
        const { habit: h } = m, w = h.wait ?? 0;
        const want = h.on === 'always' ? 1 : h.on === 'night' ? smoothstep(0.2, 0.5, U.uNight.value) : h.on === 'near' && beat - nearBeat < 1.5 && beat - nearFrom >= w ? 1 : 0;
        m.hold += (want - m.hold) * Math.min(1, dt * 4);
        if (h.on === 'always' || (h.on === 'night' && night && (h.do === 'note' || h.do === 'hop' || h.do === 'puff'))) { const loop = h.on === 'night' || h.do === 'note' ? 16 : calm, n = Math.floor((beat + 0.6 - w) / loop); if (n !== Math.floor((prev + 0.6 - w) / loop)) begin(m, n * loop + w, h.do === 'note' ? 0.6 : 0.8, beat); }
        if (m.hold > 0.002 || m.pulses.length) busy = true;
      }
      const blinkAt = clock - nextBlink;
      if (blinkAt > 0.16) nextBlink = clock + 1.6 + noise3(clock, seed, 1) * 5;
      if (bones && (busy || !still || blinkAt > -0.05 || c.eyes)) pose(dt, beat, blinkAt > 0 ? 1 - 0.92 * Math.sin((blinkAt / 0.16) * Math.PI) : 1);
      still = !busy;
      if (living) shine(beat);
      if (lamps.length) { M.fromArray(bones ?? T.identity().elements, (g0!.joint) * 16 * (bones ? 1 : 0)); spot.set(...g0!.at).applyMatrix4(M).applyMatrix4(body.matrixWorld); const L = lamps[0]!, k = living ? living.shine[g0!.limb]! : 1; L.x = spot.x; L.y = k < 0.06 ? -999 : spot.y; L.z = spot.z; for (let i = 0; i < 3; i++) L.color[i] = g0!.tone[i]! * 1.5 * Math.min(k, 2.2); }
      if (smoke.length || puffs.length) drift(beat);
      for (const m of minds) m.pulses = m.pulses.filter((p) => beat - p.at < 7);
    },
    fill(a) {
      amount = clamp(a);
      if (!living || !chalks.length) return;
      living.fill.value = amount >= 1 ? 1e3 : lerp(c.low - 0.2, c.height + 0.25, amount);
      mesh.visible = amount > 0;
      if (amount >= 1) { for (const m of chalks) { body.remove(m); (m.material as Material).dispose(); } chalks.length = 0; mesh.castShadow = true; body.scale.setScalar(scale); }
    },
    dispose() {
      group.removeFromParent();
      living?.mat.dispose();
      for (const m of chalks) (m.material as Material).dispose();
      skeleton?.dispose();
      if (--c.uses <= 0) { c.geo.dispose(); for (const [k, v] of carvings) if (v === c) carvings.delete(k); }
    },
  };

  /** `now` lets a note be handed over as soon as it is due, so the sound can be booked right on its beat. */
  function begin(m: Mind, at: number, force: number, now: number): void {
    m.pulses.push({ at, force, told: false });
    if (m.pulses.length > 6) m.pulses.shift();
    tell(m, now);
  }
  function tell(m: Mind, beat: number): void {
    for (const p of m.pulses) if (!p.told && beat > p.at - 0.6) {
      if (m.habit.do === 'note') { p.told = true; view.onNote?.(m.habit.n ?? 62, p.at); }
      if (beat < p.at + 0.3) continue;
      if (m.habit.do === 'spit') { p.told = true; const from = mouth(m); spot.set(...from.at).applyMatrix4(body.matrixWorld); way.set(...from.way).transformDirection(body.matrixWorld); view.onSpit?.(spot.clone(), way.clone()); }
      if (m.habit.do === 'puff') { p.told = true; const from = mouth(m); for (let i = 0; i < 2; i++) smoke.push({ at: p.at + 0.3 + i * 0.5, from: from.at, way: from.way, seed: clock * 31 + i }); if (smoke.length > PUFFS) smoke = smoke.slice(-PUFFS); }
    }
  }

  function pose(dt: number, beat: number, lid: number): void {
    const n = c.joints.length, world: Matrix4[] = [], breath = c.eyes ? Math.sin(U.uTime.value * 1.7 + seed) * 0.009 : 0;
    for (let i = 0; i < n; i++) {
      const j = c.joints[i]!;
      let rise = 0, tall = i ? 1 : 1 + breath, swing = 0, turn = 0, gape = 0, big = 1;
      if (j.blink) tall *= lid;
      for (const m of minds) {
        if (!m.joints.includes(i)) continue;
        tell(m, beat);
        const { do: does, n: num } = m.habit, k = does === 'note' ? 0.5 : num ?? 0.6;
        for (const p of m.pulses) {
          const t = beat - p.at, f = p.force * (0.45 + 0.75 * k);
          if (t < 0) { if (does === 'hop' && t > -0.35) tall *= 1 - 0.16 * f * (t + 0.35) / 0.35; continue; }
          if (does === 'hop') { if (t < 1) { rise += f * (i ? 0.16 : 0.34) * c.height * 4 * t * (1 - t); tall *= 1 + 0.17 * f * Math.sin((1 - t) * Math.PI * 0.9) * (1 - t); } else tall *= 1 - 0.24 * f * bounce(t - 1); }
          if (does === 'sway') swing += f * 0.55 * Math.exp(-0.62 * t) * Math.sin(t * Math.PI);
          if (does === 'spin') turn += t < 2.4 ? Math.PI * 2 * back(t / 2.4) : 0;
          if (does === 'open') gape = Math.max(gape, t < 2.6 ? back(t / 0.7) : Math.max(0, 1 - (t - 2.6) / 0.5) + 0.08 * bounce(t - 2.6));
          if (does === 'spit' || does === 'puff') { tall *= 1 - 0.18 * f * Math.sin(clamp(t / 0.35) * Math.PI * 0.5) * (t < 0.35 ? 1 : 0) + (t >= 0.35 ? 0.2 * f * bounce(t - 0.35) : 0); }
          if (does === 'note') tall *= 1 - 0.055 * f * bounce(t * 0.9);
        }
        if (m.hold > 0.002) {
          if (does === 'sway') swing += m.hold * (0.12 + 0.3 * k) * Math.sin((beat * Math.PI) / 2 + i * 0.6 * (j.side === 1 ? 1 : 1));
          if (does === 'spin') { angles[i]! += dt * m.hold * (0.35 + 1.9 * k); }
          if (does === 'open' && m.habit.on !== 'always') gape = Math.max(gape, back(m.hold));
          if (does === 'hop' && m.habit.on === 'near') tall *= 1 + 0.03 * m.hold * Math.sin(beat * Math.PI * 2);
        }
      }
      turn += angles[i]!;
      const wide = 1 / Math.sqrt(Math.max(0.5, tall)) * big;
      if (j.blink) grow.set(1, tall, 1); else grow.set(wide, tall, wide);
      quat.identity();
      if (turn) quat.setFromAxisAngle(j.axle, turn);
      if (swing) quat.premultiply(Q.setFromAxisAngle(axis.set(0, j.tilt === 'y' ? 1 : 0, j.tilt === 'z' ? 1 : 0), swing * j.side * (i ? 1 : 0.42)));
      // A wheel turns about its middle, everything else about the place it is fixed.
      const pivot = turn && i ? centreOf(i) : j.at;
      M.compose(shift.set(pivot[0], pivot[1] + rise, pivot[2]), quat, grow).multiply(T.makeTranslation(-pivot[0], -pivot[1], -pivot[2]));
      if (gape > 0.001) { const a = gape * (j.lid.axis === 'y' ? 1.75 : 1.15), h = j.lid.at; if (i === 0) M.multiply(T.makeScale(1 + gape * 0.12, 1 + gape * 0.12, 1 + gape * 0.12)); else { const o = new Matrix4().makeTranslation(...h).multiply(j.lid.axis === 'x' ? new Matrix4().makeRotationX(a * j.lid.sign) : new Matrix4().makeRotationY(a * j.lid.sign)).multiply(new Matrix4().makeTranslation(-h[0], -h[1], -h[2])); M.multiply(o); } }
      const full = M.clone();
      if (j.parent >= 0) full.premultiply(world[j.parent]!);
      world.push(full);
      full.toArray(bones!, i * 16);
    }
    skeleton!.boneTexture!.needsUpdate = true;
  }
  const centres = new Map<number, V3>();
  function centreOf(i: number): V3 {
    const hit = centres.get(i);
    if (hit) return hit;
    const P = c.geo.getAttribute('position'), S = c.geo.getAttribute('skinIndex'), min: V3 = [9, 9, 9], max: V3 = [-9, -9, -9];
    for (let v = 0; v < P.count; v++) if (S.getX(v) === i) for (let k = 0; k < 3; k++) { const q = P.getComponent(v, k); min[k] = Math.min(min[k]!, q); max[k] = Math.max(max[k]!, q); }
    const m = mean([min, max]);
    centres.set(i, m);
    return m;
  }

  function shine(beat: number): void {
    const s = living!.shine, lit = new Set<number>();
    s.fill(1);
    for (const m of minds) {
      if (m.habit.do !== 'glow') continue;
      const k = m.habit.n ?? 0.7, limbs = m.habit.limb === undefined ? [0, 1, 2, 3, 4, 5, 6, 7, 8] : [m.habit.limb];
      let v = m.hold;
      for (const p of m.pulses) { const t = beat - p.at; if (t >= 0) v = Math.max(v, p.force * (t < 0.12 ? t / 0.12 : Math.exp(-0.55 * (t - 0.12)))); }
      // Asleep it keeps an ember, so you can tell that it could light.
      const rest = m.habit.on === 'night' ? 0.06 : 0.4;
      for (const l of limbs) s[l] = Math.max(lit.has(l) ? s[l]! : 0, rest + v * (0.6 + 1.0 * k)), lit.add(l);
    }
  }

  function drift(beat: number): void {
    if (!puffs.length) { const f = form('ball', [1, 0.92, 1], 0.5, 3, false), k = new Kit(5); rumple(f.pos, f.nrm, pieceOf({ s: 'ball', p: [0, 0, 0], z: [2, 2, 2], c: '#ffffff' }, 1), 0.12); k.tris(f.pos, f.nrm, f.uv, f.idx, { color: '#efe9dd', kind: 'plain', vary: 0 }); const g = k.build(); puffs = Array.from({ length: PUFFS }, () => { const m = new Mesh(g, puffPaint()); m.visible = false; body.add(m); return m; }); }
    puffs.forEach((m, i) => {
      const p = smoke[i], t = p ? (beat - p.at) / 3.2 : -1;
      m.visible = t > 0 && t < 1;
      if (!m.visible) return;
      const r = c.height * 0.085 * Math.sin(Math.min(1, t * 3.2) * Math.PI * 0.5) * (1 - smoothstep(0.45, 1, t));
      m.scale.setScalar(Math.max(0.0001, r * (0.8 + 0.6 * t)));
      m.position.set(p!.from[0] + p!.way[0] * t * c.height * 0.3 + Math.sin(t * 5 + p!.seed) * 0.05 * c.height + U.uWind.value.x * t * 0.12, p!.from[1] + (0.05 + t * 0.55) * c.height * Math.max(0.6, p!.way[1]), p!.from[2] + p!.way[2] * t * c.height * 0.3 + U.uWind.value.y * t * 0.12);
    });
    smoke = smoke.filter((p) => beat - p.at < 3.4);
    if (!smoke.length) { puffs.forEach((m) => { m.visible = false; }); }
  }
  return view;
}
