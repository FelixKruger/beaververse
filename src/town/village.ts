import { finish } from '../engine/slices.ts';
// The lived-in heart of Nearly: the workshop, the fire, the square, and the small places people come back to.
import { ready } from '../engine/ready.ts';
import { Bone, BufferAttribute, BufferGeometry, Group, Mesh, ShaderMaterial, Skeleton, SkinnedMesh, Vector3 } from 'three';
import type { MeshLambertMaterial } from 'three';
import type { Deck, Part, Solid } from '../contract.ts';
import { creekDistance, groundHeight, PLACES } from '../../shared/plan.ts';
import { POND } from '../../shared/pond.ts';
import { canopy, canopyGeometry } from '../engine/foliage.ts';
import type { Puff } from '../engine/foliage.ts';
import { AMBER, curve, hex, Kit, sag } from '../engine/kit.ts';
import type { Look } from '../engine/kit.ts';
import { clamp, fbm, lerp, noise3, smoothstep } from '../engine/noise.ts';
import { Kind, makePaint, paint } from '../engine/paint.ts';
import { quality, tier } from '../engine/quality.ts';
import { addWeights, blend, egg, limb, meshSdf, smax } from '../engine/sdf.ts';
import type { Bone as Bone3, Sdf, V3 } from '../engine/sdf.ts';
import type { Lamp } from '../engine/stage.ts';
import { GLSL_WORLD, U } from '../engine/uniforms.ts';

const TAU = Math.PI * 2;
const low = tier === 'low';
/** A count or size for desktops, one for phones, and something between for the middle tier. */
const some = (hi: number, lo: number) => (tier === 'high' ? hi : tier === 'mid' ? (hi + lo) / 2 : lo);
const many = (hi: number, lo: number) => Math.round(some(hi, lo));

// ---------------------------------------------------------------- colour chips

const FRESH = hex('#F6C983'), WORN = hex('#E3A35C'), GROOVE = hex('#B5652F');
const TIMBER = ['#8d6a4a', '#785a3f', '#a17d57', '#6a4e39'], DEEP = ['#73593f', '#7e6349', '#665039'];
const SLATE = ['#5f6478', '#6f6a74', '#7b7168', '#525d6c', '#686070'], RIVER = ['#a59e91', '#8d9196', '#b5a78e', '#8a8694', '#9b9a8c'];
const INDIGO = '#3C4A86', CREAM = '#F2E2BE', MOSS = '#6b8a30', IRON = '#3b3a42', ROPE = '#c9a56a', LEAD = '#3a2a22';
const PETALS = ['#f7ecd2', '#f3b9a8', '#e8a23c', '#b9a5e0', '#f4d36a'];

// ---------------------------------------------------------------- small vector sums

const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const sub = (a: V3, b: V3): V3 => add(a, b, -1);
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const size = (a: V3) => Math.hypot(a[0], a[1], a[2]);
const unit = (a: V3): V3 => { const l = size(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const mix3 = (a: V3, b: V3, t: number): V3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const tone = (c: V3, k: number, warm = 0): V3 => [c[0] * k * (1 + warm), c[1] * k, c[2] * k * (1 - warm)];
/** From a place's own frame to the world. */
const from = (x: number, y: number, z: number, yaw: number) => (p: V3): V3 => [x + p[0] * Math.cos(yaw) + p[2] * Math.sin(yaw), y + p[1], z - p[0] * Math.sin(yaw) + p[2] * Math.cos(yaw)];
/** Colour that changes in patches, picked from chips. */
const patch = (k: Kit, chips: string[], at: V3, seed = 0): V3 => tone(hex(chips[Math.min(chips.length - 1, Math.floor(clamp(noise3(at[0] * 0.55 + seed, at[1] * 0.55, at[2] * 0.55) * 1.5 - 0.25 + k.r(-0.16, 0.16)) * chips.length))]!), k.r(0.9, 1.1), k.r(-0.05, 0.05));

// ---------------------------------------------------------------- shapes

/** A Kit whose ropes and branches lose sides on a phone. */
class LeanKit extends Kit {
  override tube(points: V3[], radius: number | ((t: number, angle: number) => number), look: Look, sides = 8, caps = true): this { return super.tube(points, radius, look, low ? Math.max(3, Math.ceil(sides * 0.55)) : sides, caps && !low); }
}

/** Triangles with their own normals and colours. Winding is worked out from the normals. */
class Facets {
  private readonly pos: number[] = [];
  private readonly nrm: number[] = [];
  private readonly col: number[] = [];
  private readonly uv: number[] = [];
  private readonly idx: number[] = [];
  vert(p: V3, n: V3, c: V3, u = 0, v = 0): number { this.pos.push(...p); this.nrm.push(...n); this.col.push(...c); this.uv.push(u, v); return this.pos.length / 3 - 1; }
  private point(a: number[], i: number): V3 { return [a[i * 3]!, a[i * 3 + 1]!, a[i * 3 + 2]!]; }
  tri(a: number, b: number, c: number): void {
    const A = this.point(this.pos, a), n = cross(sub(this.point(this.pos, b), A), sub(this.point(this.pos, c), A));
    if (size(n) < 1e-9) return;
    const facing = dot(n, this.point(this.nrm, a)) + dot(n, this.point(this.nrm, b)) + dot(n, this.point(this.nrm, c));
    if (facing >= 0) this.idx.push(a, b, c); else this.idx.push(a, c, b);
  }
  quad(a: number, b: number, c: number, d: number): void { this.tri(a, b, c); this.tri(a, c, d); }
  into(k: Kit, look: Omit<Look, 'color'>): void { k.tris(this.pos, this.nrm, this.uv, this.idx, { color: [1, 1, 1], ...look }, this.col); }
}

interface Sheet {
  color: V3 | string;
  look?: Omit<Look, 'color'>;
  /** Final colour at a point, given the base colour. */
  tint?: (c: V3, u: number, v: number, p: V3, n: V3) => V3;
  /** u runs all the way round. */
  wrap?: boolean;
  /** Which way the middle of the sheet should look. Without it the sheet looks along du x dv. */
  face?: V3;
  keep?: (p: V3) => boolean;
  /** Wood grain along u instead of v. */
  across?: boolean;
}
/** A grid of points smooth-shaded from its own shape: roofs, stones, cloth, barrels, hulls. */
function sheet(k: Kit, nu: number, nv: number, at: (u: number, v: number) => V3, o: Sheet): void {
  const f = new Facets(), w = nu + 1, P: V3[] = [], base = hex(o.color), seed = k.r(0, 40);
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) P.push(at(i / nu, j / nv));
  const wide = size(sub(P[Math.floor(nv / 2) * w + Math.floor(nu / 2)]!, P[Math.floor(nv / 2) * w]!)) * 2, long = size(sub(P[nv * w]!, P[0]!));
  const normals = P.map((_, o2): V3 => {
    const i = o2 % w, j = Math.floor(o2 / w), row = j * w;
    const l = P[row + (i > 0 ? i - 1 : o.wrap ? nu - 1 : 0)]!, r = P[row + (i < nu ? i + 1 : o.wrap ? 1 : nu)]!, d = P[Math.max(0, j - 1) * w + i]!, t = P[Math.min(nv, j + 1) * w + i]!;
    const n = cross(sub(r, l), sub(t, d));
    return size(n) < 1e-9 ? [0, j * 2 < nv ? -1 : 1, 0] : unit(n);
  });
  const flip = o.face && dot(normals[Math.floor(nv / 2) * w + Math.floor(nu / 2)]!, o.face) < 0 ? -1 : 1;
  P.forEach((p, q) => {
    const u = (q % w) / nu, v = Math.floor(q / w) / nv, n = tone(normals[q]!, flip);
    f.vert(p, n, o.tint ? o.tint(base, u, v, p, n) : base, (o.across ? u * wide : v * long) + seed, (o.across ? v * long : u * wide) + seed * 0.3);
  });
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const a = j * w + i, ring = [a, a + 1, a + w + 1, a + w];
    if (o.keep && !ring.every((q) => o.keep!(P[q]!))) continue;
    f.quad(ring[0]!, ring[1]!, ring[2]!, ring[3]!);
  }
  f.into(k, o.look ?? {});
}

/** Overlapping scoops of pale wood where teeth finished the job. The brushstroke of this whole world. */
function chew(k: Kit, c: V3, x: V3, y: V3, d: V3, hw: number, hh: number, len: number, square: boolean, tip = 0.42): void {
  const f = new Facets(), big = Math.max(hw, hh), n = low ? 4 : clamp(Math.round(3.2 + big * 13), 4, 8), rows = low || big < 0.09 ? 1 : len > big * 1.1 ? 3 : 2;
  const twist = k.r(0, TAU), seed = k.r(0, 99), hand = Math.sign(dot(cross(x, y), d));
  const spot = (row: number, half: number, sink: number): V3 => {
    const t = row / rows, h = half % (2 * n), a = twist + (h / n) * Math.PI, wob = row > 0 ? noise3(h * 7.3 + seed, row * 5.1, 0) - 0.5 : 0;
    const p = square ? lerp(7, 2.2, t) : 2, r = (Math.abs(Math.cos(a)) ** p + Math.abs(Math.sin(a)) ** p) ** (-1 / p);
    const s = (1 - (1 - tip) * t ** 1.3) * (1 + wob * 0.24) * (1 - sink) * r;
    return add(add(add(c, x, Math.cos(a) * hw * s), y, Math.sin(a) * hh * s), d, len * (t + (row < rows ? wob * 0.2 : 0)));
  };
  if (low) {
    for (let j = 0; j < n; j++) { const a = spot(0, 2 * j, 0), b = spot(0, 2 * j + 2, 0), p = spot(1, 2 * j, 0), q = spot(1, 2 * j + 2, 0), nn = tone(unit(cross(sub(b, a), sub(p, a))), hand), lit = k.r(0.88, 1.1); f.quad(f.vert(a, nn, tone(GROOVE, 1.15 * lit), seed), f.vert(b, nn, tone(WORN, lit), seed + 0.1), f.vert(q, nn, tone(FRESH, lit), seed + 0.1, 0.1), f.vert(p, nn, tone(FRESH, lit), seed, 0.1)); }
    const end = f.vert(add(c, d, len * 1.05), d, FRESH, seed), lip = Array.from({ length: n }, (_, j) => f.vert(spot(1, 2 * j, 0), d, WORN, seed, j * 0.05));
    if (big > 0.1) lip.forEach((a, j) => f.tri(end, a, lip[(j + 1) % n]!)); else if (n === 4) f.quad(lip[0]!, lip[1]!, lip[2]!, lip[3]!);
    f.into(k, { kind: 'wood' });
    return;
  }
  for (let i = 0; i < rows; i++) for (let j = 0; j < n; j++) {
    const q: V3[][] = [0, 1, 2].map((a) => [0, 1, 2].map((b) => spot(i + a / 2, 2 * j + (i % 2) + b, a === 1 && b === 1 ? 0.2 : 0)));
    const lit = k.r(0.9, 1.1);
    const v = [0, 1, 2].map((a) => [0, 1, 2].map((b) => {
      const nn = tone(unit(cross(sub(q[a]![Math.min(2, b + 1)]!, q[a]![Math.max(0, b - 1)]!), sub(q[Math.min(2, a + 1)]![b]!, q[Math.max(0, a - 1)]![b]!))), hand);
      const odd = (a === 1 ? 0 : 1) + (b === 1 ? 0 : 1);
      return f.vert(q[a]![b]!, nn, tone(odd === 0 ? FRESH : odd === 1 ? mix3(WORN, FRESH, 0.35) : mix3(GROOVE, WORN, 0.3), lit), a * 0.1 + seed, b * 0.05 + j * 0.2);
    }));
    for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) f.quad(v[a]![b]!, v[a]![b + 1]!, v[a + 1]![b + 1]!, v[a + 1]![b]!);
  }
  const middle = f.vert(add(c, d, len * 1.06), d, FRESH, seed, 0), rim = Array.from({ length: 2 * n }, (_, h) => { const p = spot(rows, h, 0), q = sub(p, add(c, d, len)); return f.vert(p, unit(add(d, unit(q), 0.4)), mix3(WORN, FRESH, h % 2 ? 0.5 : 0), seed + dot(q, x) * 0.6, dot(q, y) * 0.3); });
  rim.forEach((a, h) => f.tri(middle, a, rim[(h + 1) % rim.length]!));
  f.into(k, { kind: 'wood' });
}

interface Timber {
  /** Half-thickness across, and up if different. */
  r: number; h?: number;
  square?: boolean;
  /** How far the middle strays, as a share of the length. Positive sags. */
  bow?: number;
  /** Share of thickness lost by the far end. */
  taper?: number;
  /** Length of the chewed point at each end. 0 leaves it open, for ends nobody sees. */
  a?: number; b?: number;
  color?: string | V3; moss?: number; bark?: boolean; steps?: number; tip?: number;
  /** Fewer sides, for things seen from afar. */ plain?: boolean;
}
/** A hewn timber or a log swept along points. Edges lighter, undersides darker, never quite even. */
function sweep(k: Kit, pts: V3[], o: Timber): void {
  const n = pts.length, square = o.square ?? !o.bark, base = o.color ? hex(o.color) : patch(k, TIMBER, pts[0]!), seed = k.r(0, 99), f = new Facets();
  const angles = square ? (low ? [Math.PI / 4] : o.plain || o.r < 0.085 ? [0.61, 0.96] : [0, 0.61, 0.96]).flatMap((a) => [a]).flatMap((_, i, all) => (i ? [] : [0, 1, 2, 3].flatMap((q) => all.map((a) => a + (q * Math.PI) / 2)))) : Array.from({ length: low ? 5 : o.r < 0.06 ? 6 : 9 }, (_, i) => (i / (low ? 5 : o.r < 0.06 ? 6 : 9)) * TAU);
  let x: V3 = [1, 0, 0], y: V3 = [0, 1, 0], run = 0;
  const ends: { c: V3; x: V3; y: V3; d: V3; w: number; h: number }[] = [];
  const cols = angles.length + 1;
  pts.forEach((p, i) => {
    const d = unit(sub(pts[Math.min(n - 1, i + 1)]!, pts[Math.max(0, i - 1)]!)), t = i / (n - 1);
    if (i === 0) x = Math.abs(d[1]) > 0.93 ? [1, 0, 0] : unit(cross([0, 1, 0], d));
    x = unit(add(x, d, -dot(x, d))); y = cross(d, x);
    if (i) run += size(sub(p, pts[i - 1]!));
    const inner = i > 0 && i < n - 1, w = o.r * (1 - (o.taper ?? 0) * t) * (inner ? k.r(0.96, 1.05) : 1), h = (o.h ?? o.r) * (1 - (o.taper ?? 0) * t) * (inner ? k.r(0.96, 1.05) : 1);
    if (i === 0 || i === n - 1) ends.push({ c: p, x, y, d: tone(d, i ? 1 : -1), w, h });
    for (let j = 0; j < cols; j++) {
      const a = angles[j % angles.length]!, ca = Math.cos(a), sa = Math.sin(a), corner = Math.abs(Math.sin(2 * a)) > 0.5;
      const r = square ? (Math.abs(ca) ** 9 + Math.abs(sa) ** 9) ** (-1 / 9) : 1 + (inner ? (noise3(ca * 1.6 + seed, sa * 1.6, t * 4) - 0.5) * 0.26 : 0);
      const flat: V3 = square ? (Math.abs(ca) > Math.abs(sa) ? tone(x, Math.sign(ca)) : tone(y, Math.sign(sa))) : add(tone(x, ca), y, sa);
      const nn = square && corner ? unit(add(tone(flat, 1.5), add(tone(x, ca), y, sa))) : flat;
      const shade = (square ? (corner ? 1.16 : 0.92) : 0.94 + (r - 1) * 1.2) * (0.86 + 0.14 * smoothstep(-0.9, 0.5, nn[1])) * (0.93 + 0.14 * noise3(t * 6 + seed, j * 0.7, 1));
      f.vert(add(add(p, x, ca * r * w), y, sa * r * h), nn, tone(base, shade, corner ? 0.04 : 0), run + seed, (j / angles.length) * 6 * o.r + seed * 0.3);
    }
  });
  for (let i = 0; i < n - 1; i++) for (let j = 0; j < cols - 1; j++) { const q = i * cols + j; f.quad(q, q + 1, q + cols + 1, q + cols); }
  f.into(k, { kind: o.bark ? 'bark' : 'wood', moss: o.moss ?? 0 });
  const [p, q] = ends as [(typeof ends)[0], (typeof ends)[0]];
  if (o.a) chew(k, p.c, p.x, p.y, p.d, p.w, p.h, o.a, square, o.tip);
  if (o.b) chew(k, q.c, q.x, tone(q.y, 1), q.d, q.w, q.h, o.b, square, o.tip);
}
/** A straight-ish timber from a to b. */
function timber(k: Kit, a: V3, b: V3, o: Timber): void {
  const d = sub(b, a), len = size(d), steps = o.steps ?? (low ? (len > 2.2 ? 2 : 1) : len < 0.9 ? 2 : 3), up = Math.abs(d[1]) / len > 0.9, turn = k.r(0, TAU), bow = (o.bow ?? k.r(0.008, 0.02)) * len;
  const way: V3 = up ? [Math.cos(turn), 0, Math.sin(turn)] : [0, -1, 0];
  sweep(k, Array.from({ length: steps + 1 }, (_, i) => { const t = i / steps; return add(add(a, d, t), way, bow * 4 * t * (1 - t)); }), o);
}

/** A plank from a to b, `face` upwards or outwards. `nib` metres at both ends are gnawed thin and pale. */
function slat(k: Kit, a: V3, b: V3, face: V3, w: number, th: number, color: V3, o: { nib?: number; moss?: number; kind?: Look['kind'] } = {}): void {
  const f = new Facets(), len = size(sub(b, a)), d = unit(sub(b, a)), x = unit(cross(face, d)), n = cross(d, x), seed = k.r(0, 50), nib = o.nib && !low ? o.nib : 0;
  const box = (t0: number, t1: number, w0: number, w1: number, h0: number, h1: number, c0: V3, c1: V3) => {
    for (const [out, side, hw, hs] of ([[n, x, 1, 0], [tone(n, -1), x, 1, 0], [x, n, 0, 1], [tone(x, -1), n, 0, 1]] as [V3, V3, number, number][]).slice(0, low && w > th * 3 ? 2 : 4)) {
      const v = ([[t0, -1, w0, h0, c0], [t0, 1, w0, h0, c0], [t1, 1, w1, h1, c1], [t1, -1, w1, h1, c1]] as [number, number, number, number, V3][]).map(([t, s, ww, hh, c]) => {
        const half = hw ? hh / 2 : ww / 2, wide = hs ? hh / 2 : ww / 2;
        return f.vert(add(add(add(a, d, t), out, half), side, s * wide), unit(add(out, side, s * 0.24)), out === n ? c : tone(c, 0.82), t + seed, s * wide + seed * 0.3);
      });
      f.quad(v[0]!, v[1]!, v[2]!, v[3]!);
    }
  };
  const cap = (t: number, s: number, ww: number, hh: number, c: V3) => {
    const v = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([p, q]) => f.vert(add(add(add(a, d, t), x, (p! * ww) / 2), n, (q! * hh) / 2), tone(d, s), c));
    f.quad(v[0]!, v[1]!, v[2]!, v[3]!);
  };
  box(nib, len - nib, w, w * k.r(0.95, 1.03), th, th, color, tone(color, k.r(0.92, 1.08)));
  if (nib) { box(0, nib, w * 0.8, w, th * 0.4, th, FRESH, WORN); box(len - nib, len, w, w * 0.8, th, th * 0.4, WORN, FRESH); }
  cap(0, -1, nib ? w * 0.8 : w, nib ? th * 0.4 : th, nib ? FRESH : tone(color, 1.15));
  cap(len, 1, nib ? w * 0.8 : w, nib ? th * 0.4 : th, nib ? FRESH : tone(color, 1.15));
  f.into(k, { kind: o.kind ?? 'wood', moss: o.moss ?? 0 });
}

/** A river stone: a soft box with a thumbprint or two. */
function stone(k: Kit, c: V3, h: V3, o: { color?: V3; moss?: number; yaw?: number; round?: number; fine?: number } = {}): void {
  const e = o.round ?? 0.55, seed = k.r(0, 99), yaw = o.yaw ?? 0, cy = Math.cos(yaw), sy = Math.sin(yaw), base = o.color ?? patch(k, RIVER, c), pw = (v: number) => Math.sign(v) * Math.abs(v) ** e;
  const little = Math.max(...h) < 0.13, nu = low ? 5 : o.fine ?? (little ? 6 : 7), nv = low || little ? 3 : 4;
  sheet(k, nu, nv, (u, v) => {
    const a = (u + 0.5 / nu) * TAU, b = (v - 0.5) * Math.PI, ring = pw(Math.cos(b)), dx = pw(Math.sin(a)) * ring, dy = pw(Math.sin(b)), dz = pw(Math.cos(a)) * ring;
    const q = 1 + (noise3(dx * 1.3 + seed, dy * 1.3, dz * 1.3) - 0.5) * 0.34, X = dx * h[0] * q, Z = dz * h[2] * q;
    return [c[0] + X * cy + Z * sy, c[1] + dy * h[1] * q, c[2] - X * sy + Z * cy];
  }, { color: base, wrap: true, look: { kind: 'stone', moss: o.moss ?? 0.4 }, tint: (b, _u, _v, _p, n) => tone(b, 0.8 + 0.3 * smoothstep(-0.6, 0.9, n[1]), 0.05 * n[1]) });
}

/** A smooth bead: eyes, buttons, rivets. */
function bead(k: Kit, c: V3, r: V3 | number, color: V3 | string, look: Omit<Look, 'color'> = { kind: 'skin' }, n = 8): void {
  const [x, y, z] = typeof r === 'number' ? [r, r, r] : r;
  if (low) n = Math.min(n, 6);
  sheet(k, n, Math.max(3, n >> 1), (u, v) => { const a = u * TAU, b = (v - 0.5) * Math.PI; return [c[0] + Math.sin(a) * Math.cos(b) * x, c[1] + Math.sin(b) * y, c[2] + Math.cos(a) * Math.cos(b) * z]; }, { color, wrap: true, look });
}

/** Stones stacked in uneven courses round a square pillar or chimney. */
function masonry(k: Kit, cx: number, cz: number, y0: number, y1: number, half: (y: number) => [number, number], big: number, hidden?: (side: number, y: number) => boolean): void {
  if (low) big *= 2.1;
  let y = y0, course = 0;
  while (y < y1 - big * 0.2) {
    const tall = Math.min(big * k.r(0.66, 0.96), y1 - y), [hx, hz] = half(y + tall / 2);
    for (const [side, [ax, az, bx, bz]] of ([[-hx, hz, hx, hz], [hx, hz, hx, -hz], [hx, -hz, -hx, -hz], [-hx, -hz, -hx, hz]] as const).entries()) {
      if (hidden?.(side, y)) continue;
      const long = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round((long / big) * (low ? 1 : k.r(1.05, 1.5)))), yaw = Math.atan2(-(bz - az), bx - ax);
      for (let i = 0; i < n; i++) {
        const t = (i + (course % 2 ? 0.32 : 0.62) + k.r(-0.1, 0.1)) / n, deep = big * 0.34;
        stone(k, [cx + lerp(ax, bx, t) * (1 - deep * 0.4 / Math.max(hx, 0.3)), y + tall / 2 + k.r(-0.09, 0.09) * tall, cz + lerp(az, bz, t) * (1 - deep * 0.4 / Math.max(hz, 0.3))], [(long / n) * 0.56 * k.r(0.86, 1.14), tall * 0.56 * k.r(0.9, 1.12), deep * k.r(0.85, 1.15)], { yaw, moss: 0.25 + 0.5 * smoothstep(y1, y0, y) * k.r(), round: 0.5 });
      }
    }
    y += tall * 0.97; course++;
  }
  sheet(k, 4, 6, (u, v) => { const a = u * TAU + Math.PI / 4, y2 = lerp(y0, y1 - 0.05, v), [w, d] = half(y2); return [cx + Math.sin(a) * w * 1.24, y2, cz + Math.cos(a) * d * 1.24]; }, { color: '#4c443f', wrap: true, look: { kind: 'stone' } });
}

/** A soft hump of moss or turf. */
function moss(k: Kit, x: number, y: number, z: number, r: number, h: number, color = MOSS): void {
  const seed = k.r(0, 99);
  sheet(k, low ? 6 : 9, low ? 2 : 3, (u, v) => { const a = u * TAU, q = Math.cos(v * 1.57) * r * (0.8 + 0.45 * noise3(Math.cos(a) * 1.3 + seed, Math.sin(a) * 1.3, 0)); return [x + Math.sin(a) * q, y - 0.05 + Math.sin(v * 1.57) * (h + 0.05), z + Math.cos(a) * q]; }, {
    color, wrap: true, look: { kind: 'leaf', moss: 1 }, tint: (c, _u, v) => tone(c, 0.55 + 0.65 * v),
  });
}

/** A pad of moss that has crept over a slope. Returns its top and which way is out. */
function creep(k: Kit, at: (u: number, v: number) => V3, u0: number, v0: number, ru: number, rv: number, h: number, color = MOSS): { top: V3; out: V3 } {
  const near = (u: number, v: number) => at(clamp(u, 0.004, 0.996), clamp(v, 0.004, 0.996)), seed = k.r(0, 99);
  let out = unit(cross(sub(near(u0 + 0.02, v0), near(u0 - 0.02, v0)), sub(near(u0, v0 + 0.03), near(u0, v0 - 0.03)))); if (out[1] < 0) out = tone(out, -1);
  sheet(k, low ? 6 : 9, 2, (u, v) => { const a = u * TAU, q = Math.cos(v * 1.57) * (0.7 + 0.6 * noise3(Math.cos(a) * 1.4 + seed, Math.sin(a) * 1.4, 0)); return add(near(u0 + Math.sin(a) * q * ru, v0 + Math.cos(a) * q * rv), out, 0.05 + Math.sin(v * 1.57) * h); }, { color, wrap: true, face: out, look: { kind: 'leaf', moss: 1 }, tint: (c, _u, v) => tone(c, 0.62 + 0.55 * v) });
  return { top: add(near(u0, v0), out, h * 0.8 + 0.05), out };
}

// ---------------------------------------------------------------- soft things that move in the wind

/** Cloth, leaves and paper: one mesh, two-sided, each vertex knowing how loosely it hangs. */
class Soft {
  readonly kit: Kit;
  private readonly spans: { from: number; to: number; y: number; give: number }[] = [];
  private floor = 0;
  constructor(seed: number) { this.kit = new LeanKit(seed); }
  frame(x: number, y: number, z: number, yaw: number, fn: () => void): void { this.floor += y; this.kit.at(x, y, z, yaw, fn); this.floor -= y; }
  /** Everything drawn in `fn` moves more the further it is from height `y`. */
  loose(y: number, give: number, fn: () => void): void { const start = this.kit.size; fn(); this.spans.push({ from: start, to: this.kit.size, y: y + this.floor, give }); }
  build(): BufferGeometry {
    const g = this.kit.build(), p = g.getAttribute('position'), hang = new Float32Array(p.count);
    for (const s of this.spans) for (let i = s.from; i < s.to; i++) hang[i] = Math.abs(p.getY(i) - s.y) * s.give;
    g.setAttribute('aHang', new BufferAttribute(hang, 1));
    return g;
  }
}
let softMaterial: MeshLambertMaterial | null = null;
function softPaint(): MeshLambertMaterial {
  if (softMaterial) return softMaterial;
  const m = makePaint({ doubleSided: true, gobo: 0.5 }), inner = m.onBeforeCompile;
  m.onBeforeCompile = (s, gl) => {
    inner.call(m, s, gl);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aHang;').replace('#include <begin_vertex>', `#include <begin_vertex>
      float lull = sin(uTime * 0.8 + position.x * 0.13 + position.z * 0.17) * 0.5 + 0.5;
      float flap = sin(uTime * 2.6 + position.x * 2.1 + position.y * 1.7 + position.z * 1.9);
      transformed += vec3(uWind.x, 0.0, uWind.y) * uWind.z * aHang * (lull * 0.8 + flap * 0.28);
      transformed.y += aHang * uWind.z * flap * 0.12;`);
  };
  m.customProgramCacheKey = () => 'villageSoft';
  return (softMaterial = m);
}

const frame = (k: Kit, s: Soft, x: number, y: number, z: number, yaw: number, fn: () => void) => k.at(x, y, z, yaw, () => s.frame(x, y, z, yaw, fn));
const LEAFY = { kind: 'leaf' as const };

/** A clump of grass blades. */
function tuft(s: Soft, x: number, y: number, z: number, h: number, blades = many(6, 4), color = '#7d9c36'): void {
  const k = s.kit, base = tone(hex(color), k.r(0.85, 1.15), k.r(-0.1, 0.15)), f = new Facets();
  for (let i = 0; i < blades; i++) {
    const a = k.r(0, TAU), out: V3 = [Math.cos(a), 0, Math.sin(a)], side: V3 = [-out[2], 0, out[0]], tall = h * k.r(0.6, 1.1), w = 0.012 + h * 0.035, lean = k.r(0.15, 0.6), root = add([x, y, z], out, k.r(0, h * 0.35)), n = unit(add([0, 1, 0], out, 0.5));
    const mid = add(add(root, [0, 1, 0], tall * 0.6), out, lean * tall * 0.3), tip = add(add(root, [0, 1, 0], tall), out, lean * tall);
    const v = [f.vert(add(root, side, -w), n, tone(base, 0.45)), f.vert(add(root, side, w), n, tone(base, 0.45)), f.vert(add(mid, side, w * 0.8), n, base), f.vert(add(mid, side, -w * 0.8), n, base), f.vert(tip, n, tone(base, 1.5, 0.1))];
    f.quad(v[0]!, v[1]!, v[2]!, v[3]!); f.tri(v[3]!, v[2]!, v[4]!);
  }
  s.loose(y, 0.3, () => f.into(k, LEAFY));
}
/** Big arching leaves: ferns when `cut`, hostas when not. */
function fronds(s: Soft, x: number, y: number, z: number, r: number, n: number, cut: boolean, color = '#5f8d34'): void {
  const k = s.kit, f = new Facets(), spin = k.r(0, TAU), base = tone(hex(color), k.r(0.85, 1.15), k.r(-0.08, 0.1)), segs = low ? 3 : cut ? 7 : 4;
  if (low) n = Math.ceil(n * 0.7);
  for (let i = 0; i < n; i++) {
    const a = spin + (i / n) * TAU + k.r(-0.25, 0.25), out: V3 = [Math.cos(a), 0, Math.sin(a)], side: V3 = [-out[2], 0, out[0]], reach = r * k.r(0.75, 1.15), rise = r * k.r(0.65, 1.05);
    const along = (t: number): V3 => add(add([x, y, z], out, reach * t), [0, 1, 0], rise * Math.sin(t * 2.3) * 0.9);
    const n0 = unit(add([0, 1, 0], out, 0.35));
    const left: number[] = [], right: number[] = [], rib: number[] = [];
    for (let j = 0; j <= segs; j++) {
      const t = j / segs, w = (cut ? 0.2 : 0.3) * r * Math.sin(Math.min(1, t * 0.92 + 0.08) * Math.PI) ** 0.8, p = along(t), c = tone(base, 0.55 + 0.75 * t);
      rib.push(f.vert(p, n0, tone(c, 1.25)));
      const back = cut ? 0.55 * w : 0;
      left.push(f.vert(add(add(p, side, w), out, back), unit(add(n0, side, 0.4)), c)); right.push(f.vert(add(add(p, side, -w), out, back), unit(add(n0, side, -0.4)), tone(c, 0.86)));
    }
    for (let j = 0; j < segs; j++) {
      if (cut) { f.tri(rib[j]!, rib[j + 1]!, left[j]!); f.tri(rib[j]!, rib[j + 1]!, right[j]!); } else { f.quad(rib[j]!, rib[j + 1]!, left[j + 1]!, left[j]!); f.quad(rib[j]!, rib[j + 1]!, right[j + 1]!, right[j]!); }
    }
  }
  s.loose(y, 0.22, () => f.into(k, LEAFY));
}
/** Five petals round a gold eye. */
function bloom(s: Soft, p: V3, r: number, color: string, face: V3 = [0, 1, 0]): void {
  const k = s.kit, f = new Facets(), n = unit(add(face, [k.r(-0.4, 0.4), 0, k.r(-0.4, 0.4)])), x = unit(cross(n, [0.3, 0.2, 1])), y = cross(n, x), c = tone(hex(color), k.r(0.9, 1.1)), spin = k.r(0, TAU);
  const eye = f.vert(add(p, n, r * 0.12), n, hex('#e9a63a'));
  for (let i = 0; i < 5; i++) {
    const a = spin + (i / 5) * TAU, at = (b: number, q: number) => add(add(add(p, x, Math.cos(b) * q), y, Math.sin(b) * q), n, q * 0.25);
    if (low) { f.tri(eye, f.vert(at(a - 0.45, r), n, tone(c, 0.86)), f.vert(at(a + 0.45, r), n, tone(c, 1.1))); continue; }
    f.quad(eye, f.vert(at(a - 0.5, r * 0.75), n, tone(c, 0.86)), f.vert(at(a, r * 1.1), n, tone(c, 1.12)), f.vert(at(a + 0.5, r * 0.75), n, tone(c, 0.94)));
  }
  f.into(k, LEAFY);
}
function flowers(s: Soft, x: number, y: number, z: number, r: number, n: number, colors: string[], h = 0.3): void {
  const k = s.kit;
  s.loose(y, 0.25, () => {
    for (let i = 0; i < n; i++) {
      const a = k.r(0, TAU), d = Math.sqrt(k.r()) * r, tall = h * k.r(0.6, 1.2), px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d;
      const f = new Facets(), stem = hex('#567a2c'), n0: V3 = [0, 1, 0];
      f.tri(f.vert([px - 0.012, y, pz], n0, tone(stem, 0.6)), f.vert([px + 0.012, y, pz + 0.006], n0, tone(stem, 0.6)), f.vert([px, y + tall, pz], n0, stem));
      f.into(k, LEAFY);
      bloom(s, [px, y + tall, pz], k.r(0.055, 0.085), colors[Math.floor(k.r(0, colors.length))]!);
    }
  });
}
function mushroom(k: Kit, x: number, y: number, z: number, h: number, color = '#c0713a'): void {
  const lean = k.r(-0.25, 0.25) * h, r = h * k.r(0.42, 0.6), n = low ? 4 : 7;
  sheet(k, n, 1, (u, v) => { const a = u * TAU, q = h * lerp(0.2, 0.11, v); return [x + lean * v + Math.sin(a) * q, y - 0.03 + v * h * 0.9, z + Math.cos(a) * q]; }, { color: CREAM, wrap: true, tint: (c, _u, v) => tone(c, 0.65 + 0.3 * v) });
  sheet(k, n, low ? 2 : 4, (u, v) => { const a = u * TAU, t = v * 1.75 - 0.18, q = r * Math.cos(Math.max(0, t)) * (t < 0 ? 0.62 : 1); return [x + lean + Math.sin(a) * q, y + h * 0.72 + Math.sin(Math.max(0, t)) * r * 0.75 + (t < 0 ? 0.02 : 0), z + Math.cos(a) * q]; }, { color, wrap: true, look: { kind: 'skin' }, tint: (c, u, v) => tone(noise3(u * 9, v * 7, h * 50) > 0.72 ? hex(CREAM) : c, 0.72 + 0.4 * v) });
}
/** Nothing touches bare ground: moss, pebbles and grass gather round every foot. `y` is where the foot meets the earth. */
function skirt(k: Kit, s: Soft, x: number, y: number, z: number, r: number, lush = 1): void {
  sheet(k, low ? 6 : 10, low ? 1 : 2, (u, v) => { const a = u * TAU, q = r * 0.75 + (1 - v) * (0.16 + r * 0.3) * (0.7 + 0.7 * noise3(Math.cos(a) * 2 + x, Math.sin(a) * 2 + z, 3)); return [x + Math.sin(a) * q, y - 0.05 + 0.13 * v ** 0.7, z + Math.cos(a) * q]; }, { color: '#4b5a26', wrap: true, look: { kind: 'leaf', moss: 0.9 }, tint: (c, _u, v) => tone(c, 0.9 - 0.45 * v) });
  const round = (n: number, fn: (a: number, X: number, Z: number) => void, out: number) => { const spin = k.r(0, TAU); for (let i = 0; i < n; i++) { const a = spin + (i / n) * TAU + k.r(-0.5, 0.5), q = r + k.r(0.4, 1) * out; fn(a, x + Math.sin(a) * q, z + Math.cos(a) * q); } };
  round(Math.round(some(5, 1) * lush), (_a, X, Z) => { const q = k.r(0.04, 0.095); stone(k, [X, y + q * 0.3, Z], [q * 1.2, q * 0.75, q], { yaw: k.r(0, 6), fine: 6 }); }, 0.2 + r * 0.3);
  round(Math.round(some(6, 1) * lush), (_a, X, Z) => tuft(s, X, y - 0.02, Z, k.r(0.14, 0.3)), 0.12 + r * 0.25);
  if (k.r() < 0.35 * lush) flowers(s, x + r + 0.12, y - 0.02, z + 0.1, 0.16, 3, [PETALS[0]!, PETALS[1]!], 0.22);
}

// ---------------------------------------------------------------- things people made

/** A four-sided lantern with a leaf on every pane. `y` is the ring it hangs from. */
function lantern(k: Kit, x: number, y: number, z: number, s: number, phase: number): void {
  const wood: Look = { color: '#4d3a2c', kind: 'wood' }, w = 0.15 * s, tall = 0.33 * s, deep = hex('#df7a1f'), pale = hex('#ffd083'), foot = y - 0.6 * s, box = (cy: number, hw: number, h: number) => k.board(x, cy, z, hw * 2, h, hw * 2, wood);
  box(foot - 0.02 * s, w * 1.32, 0.05 * s); box(foot + tall + 0.02 * s, w * 1.36, 0.045 * s);
  for (const [r0, y0, r1, y1] of [[1.62, 0.38, 0.62, 0.5], [0.72, 0.49, 0.1, 0.59]] as const) sheet(k, 4, 1, (u, v) => { const a = u * TAU + Math.PI / 4, r = lerp(r0, r1, v) * w * Math.SQRT2; return [x + Math.sin(a) * r, foot + lerp(y0, y1, v) * s, z + Math.cos(a) * r]; }, { color: '#5b4433', wrap: true, face: [0, 1, 0], look: { kind: 'shingle', moss: 0.35 }, tint: (c, _u, v) => tone(c, 1.25 - v * 0.5) });
  for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const) k.board(x + a * w, foot + tall / 2, z + b * w, 0.035 * s, tall, 0.035 * s, wood);
  for (let side = 0; side < 4; side++) k.at(x, foot, z, (side * Math.PI) / 2, () => {
    sheet(k, low ? 1 : 2, low ? 2 : 3, (u, v) => [(u - 0.5) * 1.9 * w, v * tall, w * 0.92], { color: AMBER, face: [0, 0, 1], look: { kind: 'glow', glow: 2.3, phase }, tint: (_c, u, v) => mix3(pale, deep, clamp(Math.hypot((u - 0.5) * 1.5, (v - 0.42) * 1.6))) });
    const f = new Facets(), n: V3 = [0, 0, 1], shade = hex('#b5561a'), at = (px: number, py: number): V3 => [px * w, tall * 0.5 + py * tall, w * 0.96], leaf = [[0, 0.36], [0.3, 0.14], [0.36, -0.06], [0.2, -0.22], [0, -0.28], [-0.2, -0.22], [-0.36, -0.06], [-0.3, 0.14]].map(([a, b]) => f.vert(at(a!, b!), n, shade));
    for (let i = 1; i < 7; i++) f.tri(leaf[0]!, leaf[i]!, leaf[i + 1]!);
    const stem = [[-0.04, -0.4], [0.04, -0.4], [0.03, 0.2], [-0.03, 0.2]].map(([a, b]) => f.vert(add(at(a!, b!), n, 0.004), n, pale)); f.quad(stem[0]!, stem[1]!, stem[2]!, stem[3]!);
    f.into(k, { kind: 'glow', glow: 0.75, phase });
  });
}
/** A lantern hung from `p` on a short chain. Returns where its light sits. */
function hung(k: Kit, p: V3, drop: number, s: number, phase: number): V3 {
  k.tube([p, [p[0], p[1] - drop, p[2]]], 0.012, { color: IRON, kind: 'brass' }, 4, false);
  lantern(k, p[0], p[1] - drop, p[2], s, phase);
  return [p[0], p[1] - drop - 0.45 * s, p[2]];
}
const lampAt = (p: V3, radius: number, phase: number, power = 1): Lamp => ({ x: p[0], y: p[1], z: p[2], radius, color: [1.5 * power, 0.78 * power, 0.28 * power], phase });

type Shape = 'arch' | 'round' | 'square';
/** Amber glass behind lead, in a bent-wood frame. Stands on y = 0 and looks along +z. */
function glass(k: Kit, w: number, h: number, shape: Shape, phase: number, o: { bars?: [number, number]; frame?: number; glow?: number; sill?: boolean; things?: boolean; far?: boolean } = {}): void {
  const r = w / 2, spring = shape === 'round' ? r : shape === 'arch' ? h - r : h, deep = hex('#cf5f18'), pale = hex('#ffbd55'), fr = o.frame ?? 0.075;
  const halfAt = (y: number) => (shape === 'square' ? r : y > spring || shape === 'round' ? Math.sqrt(Math.max(0, r * r - (y - spring) ** 2)) : r);
  sheet(k, 4, low ? 4 : 7, (u, v) => [(u - 0.5) * 2 * halfAt(h * v), h * v, 0], { color: AMBER, face: [0, 0, 1], look: { kind: 'glow', glow: o.glow ?? 1.15, phase }, tint: (_c, u, v) => mix3(pale, deep, clamp(Math.hypot((u - 0.5) * 1.8, (v - 0.36) * 1.35)) ** 0.8) });
  if (o.things) for (let i = 0; i < 4; i++) { const x = lerp(-r * 0.75, r * 0.75, i / 3) + k.r(-0.05, 0.05), q = k.r(0.05, 0.09); stone(k, [x, q + 0.02, -0.0], [q, q * k.r(1, 2), 0.03], { color: tone(hex('#8a4a1c'), 0.6), moss: 0, fine: 6 }); }
  const [nx, ny] = o.bars ?? [2, 3], lead = tone(hex(LEAD), 1), th = 0.022 + w * 0.008;
  const cane = (a: V3, b: V3) => { if (!low) { slat(k, a, b, [0, 0, 1], th, 0.03, lead); return; } const F = new Facets(), s = tone(unit([a[1] - b[1], b[0] - a[0], 0]), th / 2), n0: V3 = [0, 0, 1]; F.quad(F.vert(add(a, s), n0, lead), F.vert(add(a, s, -1), n0, lead), F.vert(add(b, s, -1), n0, lead), F.vert(add(b, s), n0, lead)); F.into(k, { kind: 'wood' }); };
  for (let i = 1; i <= nx; i++) { const x = lerp(-r, r, i / (nx + 1)) + k.r(-0.01, 0.01), top = shape === 'square' ? h : spring + Math.sqrt(Math.max(0, r * r - x * x)), bottom = shape === 'round' ? r - Math.sqrt(Math.max(0, r * r - x * x)) : 0; cane([x, bottom, 0.03], [x + k.r(-0.015, 0.015), top, 0.03]); }
  for (let i = 1; i <= ny; i++) { const y = lerp(0, h, i / (ny + 1)) + k.r(-0.012, 0.012), q = halfAt(y); cane([-q, y, 0.032], [q, y + k.r(-0.015, 0.015), 0.032]); }
  const ring: V3[] = [], n = low ? 6 : o.far ? 8 : 12;
  if (shape === 'round') for (let i = 0; i <= n + 4; i++) { const a = (i / (n + 4)) * TAU; ring.push([Math.sin(a) * (r + fr * 0.4), r - Math.cos(a) * (r + fr * 0.4), 0.04]); }
  else if (shape === 'arch') { ring.push([-r - fr * 0.4, -0.04, 0.04]); for (let i = 0; i <= n; i++) { const a = Math.PI * (1 - i / n); ring.push([Math.cos(a) * (r + fr * 0.4), spring + Math.sin(a) * (r + fr * 0.4), 0.04]); } ring.push([r + fr * 0.4, -0.04, 0.04]); }
  if (shape === 'square') { for (const q of [-1, 1]) timber(k, [q * (r + fr * 0.4), -0.05, 0.04], [q * (r + fr * 0.4), h + 0.05, 0.04], { r: fr, h: fr }); timber(k, [-r - 0.16, h + fr * 0.6, 0.05], [r + 0.16, h + fr * 0.6, 0.05], { r: fr, a: 0.06, b: 0.06, bow: -0.02 }); }
  else sweep(k, ring, { r: fr * 0.8, h: fr, plain: o.far });
  if (o.sill ?? shape !== 'round') timber(k, [-r - fr * 2.2, -fr * 0.7, 0.08], [r + fr * 2.2, -fr * 0.7, 0.08], { r: fr * 1.2, h: fr * 0.8, a: o.far ? 0 : 0.07, b: o.far ? 0 : 0.07, bow: 0.01, moss: 0.3, plain: o.far, steps: o.far ? 1 : undefined });
}

/** The town cloth: indigo, cream-edged, with a chisel crossed over a tail. Hangs down from y = 0. */
function banner(s: Soft, x: number, y: number, z: number, w: number, h: number): void {
  const k = s.kit, cream = hex(CREAM), wave = (px: number, py: number) => z + Math.sin(px * 7 + py * 2.4) * 0.035 * Math.min(1, -py * 1.4);
  const cloth = (u: number, v: number): V3 => { const py = -h * v * (1 - 0.13 * (v > 0.82 ? ((v - 0.82) / 0.18) * (Math.abs(u - 0.5) * 2) ** 1.0 : 0)); return [x + (u - 0.5) * w, y + py, wave((u - 0.5) * w, py)]; };
  s.loose(y, 0.10, () => {
    sheet(k, 8, 11, cloth, { color: INDIGO, look: { kind: 'cloth' }, tint: (c, u, v) => tone(c, 0.92 + 0.22 * Math.sin(u * 9 + v * 3)) });
    for (const side of [1, -1]) {
      for (const q of [0.012, 0.922]) sheet(k, 1, 11, (u, v) => add(cloth(q + u * 0.066, v), [0, 0, side * 0.008]), { color: CREAM, face: [0, 0, side], look: { kind: 'cloth' } });
      sheet(k, 8, 1, (u, v) => add(cloth(u, 0.945 + v * 0.05), [0, 0, side * 0.01]), { color: CREAM, face: [0, 0, side], look: { kind: 'cloth' } });
    }
    // Same badge on both sides, a finger's width off the cloth.
    const cy = -h * 0.46, S = w * 0.56;
    const mark = (pts: [number, number][], turn: number, color: V3, off: number) => {
      const c = Math.cos(turn), q = Math.sin(turn);
      for (const side of [1, -1]) {
        const f = new Facets(), v = pts.map(([a, b]) => { const px = (a * c - b * q) * S, py = cy + (a * q + b * c) * S; return f.vert([x + px, y + py, wave(px, py) + side * off], [0, 0, side], color); });
        for (let i = 1; i < v.length - 1; i++) f.tri(v[0]!, v[i]!, v[i + 1]!);
        f.into(k, { kind: 'cloth' });
      }
    };
    const tail = Array.from({ length: 12 }, (_, i): [number, number] => { const a = (i / 12) * TAU; return [Math.sin(a) * 0.29 * (1 + 0.14 * Math.cos(a)), -0.36 - Math.cos(a) * 0.44]; });
    mark(tail, 0.72, cream, 0.014);
    mark([[-0.07, 0], [0.07, 0], [0.05, 0.72], [-0.05, 0.72]], 0.72, cream, 0.014);
    for (const t of [-0.22, -0.075, 0.075, 0.22]) for (const lean of [0.24, -0.24]) mark([[t - 0.013 - lean, -0.74], [t + 0.013 - lean, -0.74], [t + 0.013 + lean, 0.02], [t - 0.013 + lean, 0.02]], 0.72, hex(INDIGO), 0.02);
    mark([[-0.075, -0.74], [0.075, -0.74], [0.095, -0.5], [0.07, -0.16], [-0.07, -0.16], [-0.095, -0.5]], -0.72, hex('#d9a45c'), 0.024);
    mark([[-0.035, -0.16], [0.035, -0.16], [0.035, 0.1], [-0.035, 0.1]], -0.72, cream, 0.024);
    mark([[-0.09, 0.1], [0.09, 0.1], [0.1, 0.5], [0.1, 0.68], [-0.1, 0.54]], -0.72, cream, 0.026);
  });
}
/** Small flags on a line. */
function bunting(s: Soft, a: V3, b: V3, drop: number, n: number): void {
  const line = sag(a, b, drop, 12), k = s.kit, chips = [INDIGO, CREAM, '#8aa03c', '#d98a3c'];
  k.tube(line, 0.012, { color: ROPE, kind: 'cloth' }, 4, false);
  const at = (t: number): V3 => { const q = t * 12, i = Math.min(11, Math.floor(q)); return mix3(line[i]!, line[i + 1]!, q - i); };
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n, p = at(t - 0.33 / n), q = at(t + 0.33 / n), m = mix3(p, q, 0.5), h = size(sub(q, p)) * k.r(1.0, 1.3), nn = unit(cross(sub(q, p), [0, 1, 0]));
    s.loose(m[1], 0.35, () => { const f = new Facets(), c = tone(hex(chips[i % 4]!), k.r(0.9, 1.1)); f.tri(f.vert(p, nn, c), f.vert(q, nn, c), f.vert([m[0], m[1] - h, m[2]], nn, tone(c, 0.9))); f.into(k, { kind: 'cloth' }); });
  }
}
/** Thin pale curls that fell off somebody's chisel. */
function shavings(s: Soft, x: number, y: number, z: number, r: number, n: number): void {
  const k = s.kit;
  for (let i = 0; i < n; i++) {
    const a = k.r(0, TAU), d = Math.sqrt(k.r()) * r, px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d, q = k.r(0.025, 0.05), yaw = k.r(0, TAU), turns = k.r(3, 7), w = k.r(0.03, 0.06), c = Math.cos(yaw), t0 = Math.sin(yaw);
    sheet(k, 1, 6, (u, v) => { const b = v * turns, g = q * (1 - v * 0.45), X = Math.cos(b) * g + v * 0.05, Z = (u - 0.5) * w; return [px + X * c + Z * t0, y + q + Math.sin(b) * g, pz - X * t0 + Z * c]; }, { color: mix3(WORN, FRESH, k.r()), look: { kind: 'wood' } });
  }
}
function barrel(k: Kit, x: number, y: number, z: number, r: number, h: number, open = false): void {
  const c = patch(k, TIMBER, [x, y, z]), n = low ? 7 : 12, belly = (v: number) => r * (0.83 + 0.2 * Math.sin(v * Math.PI));
  sheet(k, n * (low ? 1 : 2), low ? 2 : 3, (u, v) => { const a = u * TAU; return [x + Math.sin(a) * belly(v), y + h * v, z + Math.cos(a) * belly(v)]; }, { color: c, wrap: true, look: { kind: 'wood', moss: 0.15 }, tint: (b, u, v) => tone(b, (low || Math.round(u * n * 2) % 2 ? 1.08 : 0.66) * (0.74 + 0.34 * v)) });
  for (const v of low ? [0.15, 0.78] : [0.13, 0.36, 0.8]) sheet(k, n, 1, (u, q) => { const a = u * TAU, w = v + q * 0.075; return [x + Math.sin(a) * (belly(w) + 0.014), y + h * w, z + Math.cos(a) * (belly(w) + 0.014)]; }, { color: IRON, wrap: true, look: { kind: 'brass' }, tint: (b, _u, q) => tone(b, 0.9 + q * 0.6) });
  if (!open) sheet(k, n, 1, (u, v) => { const a = u * TAU, q = belly(1) * (1 - v) * 0.97; return [x + Math.sin(a) * q, y + h - 0.04, z + Math.cos(a) * q]; }, { color: tone(c, 1.2), wrap: true, face: [0, 1, 0], look: { kind: 'wood' } });
}
function crate(k: Kit, x: number, y: number, z: number, w: number, yaw: number, open = false): void {
  k.at(x, y, z, yaw, () => {
    const h = w * 0.82, c = patch(k, [...TIMBER, '#b58e60'], [x, y, z]), q = w / 2;
    k.board(0, h * 0.42, 0, w * 0.9, h * 0.78, w * 0.9, { color: tone(c, 0.42), kind: 'wood' });
    const bands = low ? 2 : 3;
    for (let i = 0; i < bands; i++) for (let side = 0; side < 4; side++) k.at(0, 0, 0, (side * Math.PI) / 2, () => slat(k, [-q, h * (i + 0.5) / bands, q], [q, h * (i + 0.5) / bands + k.r(-0.01, 0.01), q], [0, 0, 1], (h * 0.87) / bands, 0.035, tone(c, k.r(0.85, 1.15)), { moss: 0.1 }));
    for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const) timber(k, [a * q, 0, b * q], [a * q, h + 0.02, b * q], { r: 0.035, steps: 1, color: tone(c, 0.9), b: 0.03 });
    if (!open) for (let i = 0; i < 4; i++) slat(k, [-q, h, lerp(-q, q, (i + 0.5) / 4)], [q, h, lerp(-q, q, (i + 0.5) / 4)], [0, 1, 0], w * 0.235, 0.035, tone(c, k.r(0.95, 1.2)), { nib: 0.03 });
  });
}
/** Half a barrel, overflowing. Returns where its leaves sit. */
function tub(k: Kit, s: Soft, x: number, y: number, z: number, r: number, colors: string[]): Puff[] {
  barrel(k, x, y, z, r, r * 1.35, true);
  sheet(k, 8, 1, (u, v) => { const a = u * TAU, q = r * 0.84 * (1 - v); return [x + Math.sin(a) * q, y + r * 1.22 + v * 0.05, z + Math.cos(a) * q]; }, { color: '#3d2a1e', wrap: true, face: [0, 1, 0] });
  fronds(s, x, y + r * 1.25, z, r * 1.15, 6, false, '#6a9a3c');
  flowers(s, x, y + r * 1.3, z, r * 0.95, many(16, 4), colors, r * 0.95);
  return [{ c: [x, y + r * 1.5, z], r: r * 0.72, squash: 0.7 }, { c: [x + r * 0.7, y + r * 1.15, z + r * 0.4], r: r * 0.42 }, { c: [x - r * 0.6, y + r * 1.1, z + r * 0.6], r: r * 0.4 }];
}
/** A stack of logs lying along z, chewed at both ends. */
function woodpile(k: Kit, x: number, y: number, z: number, wide: number, long: number, rows: number, r: number): void {
  if (low && rows > 2) { rows = Math.ceil(rows * 0.6); wide--; r *= 1.45; }
  for (let j = 0; j < rows; j++) for (let i = 0; i < wide - (j % 2); i++) {
    const q = r * k.r(0.8, 1.1), px = x + (i - (wide - 1) / 2 + (j % 2) * 0.5) * r * 2.02, py = y + r + j * r * 1.74, slip = k.r(-0.12, 0.12);
    timber(k, [px, py, z - long / 2 + slip], [px + k.r(-0.03, 0.03), py, z + long / 2 + slip], { r: q, bark: true, a: q * 0.8, b: q * 0.8, bow: 0, steps: 2, moss: j === rows - 1 ? 0.8 : 0.2, color: k.r() < 0.3 ? '#8a7360' : '#6a5446' });
  }
}

// ---------------------------------------------------------------- roofs

interface Slope { at: (u: number, v: number) => V3; across: number; up: number; keep?: (p: V3) => boolean; hide?: (p: V3) => boolean; moss: number; mended?: (u: number, v: number) => boolean; turf?: boolean; /** Tile size, for roofs too little for the usual ones. */ small?: number; /** Goes all the way round. */ round?: boolean }
/** Beaver-tail tiles over any curved slope, with boards beneath for whoever looks up. */
function roof(k: Kit, o: Slope): void {
  const nu = o.round ? many(20, 9) : o.small ? 4 : many(14, 6), nv = o.small ? 4 : o.round ? many(6, 4) : many(9, 5), tile = o.small ? o.small * some(1, 1.8) : some(0.46, 0.88), thin = o.small ? 0.5 : 1, rows = Math.round(o.up / (tile * 0.72)), cols = Math.round(o.across / tile);
  sheet(k, nu, nv, (u, v) => { const p = o.at(u, v); return [p[0], p[1] - 0.15 * thin, p[2]]; }, { color: '#775a42', face: [0, -1, 0], wrap: o.round, keep: o.keep, look: { kind: 'wood' }, tint: (c, u) => tone(c, 0.8 + 0.35 * noise3(u * 23, 0.5, 2)) });
  sheet(k, nu, nv, o.at, { color: o.turf ? '#4e6426' : '#3f4150', face: [0, 1, 0], wrap: o.round, keep: o.keep, look: { kind: o.turf ? 'leaf' : 'shingle', moss: o.turf ? 1 : 0.3 } });
  if (o.turf) return;
  for (let r = 0; r < rows; r++) for (let i = 0; i <= cols; i++) {
    const raw = (i + (r % 2 ? 0 : 0.5) + k.r(-0.08, 0.08)) / cols, v = Math.max(0, (r + k.r(-0.07, 0.07)) / rows), rim = (tile * 0.53 + (o.small ? 0 : 0.1)) / o.across;
    if (raw < 0 || raw > 1) continue;
    const u = o.round ? raw : clamp(raw, rim, 1 - rim);
    const p = o.at(u, v);
    if (o.hide?.(p)) continue;
    const dv = unit(sub(o.at(u, Math.min(1, v + 0.03)), o.at(u, Math.max(0, v - 0.03)))), du = unit(sub(o.at(Math.min(1, u + 0.01), v), o.at(Math.max(0, u - 0.01), v)));
    let n = unit(cross(du, dv)); if (n[1] < 0) n = tone(n, -1);
    const x = unit(add(cross(n, dv), dv, k.r(-0.06, 0.06))), w = tile * k.r(0.88, 1.06), l = tile * 1.45, up = (0.055 + k.r(0, 0.03)) * thin, th = 0.055 * thin;
    const mended = o.mended?.(u, v) ?? false, green = clamp(o.moss * (0.35 + 1.3 * noise3(p[0] * 0.7 + 7, p[1] * 0.7, p[2] * 0.7)) + (v < 0.07 || v > 0.93 ? 0.3 : 0)), c = mended ? tone(mix3(WORN, GROOVE, 0.35), k.r(0.85, 1.1)) : patch(k, SLATE, p, 40);
    const at = (a: number, b: number, h: number): V3 => add(add(add(p, x, a * w), dv, b * l), n, h);
    const f = new Facets(), edge: [number, number][] = low ? [[-0.5, 0.05], [0.5, 0.05]] : [[-0.5, 0.2], [-0.27, 0.035], [0.27, 0.035], [0.5, 0.2]];
    const top = edge.map(([a, b]) => f.vert(at(a, b, up + th), unit(add(add(n, x, a * 0.5), dv, -0.3)), tone(c, 1.14, 0.03))), far = [0.5, -0.5].map((a) => f.vert(at(a, 1, up * 0.3), unit(add(n, x, a * 0.4)), tone(c, 0.68)));
    const ring = [...top, ...far];
    for (let q = 1; q < ring.length - 1; q++) f.tri(ring[0]!, ring[q]!, ring[q + 1]!);
    for (let q = 0; q < edge.length - 1; q++) { const [a, b] = edge[q]!, [a1, b1] = edge[q + 1]!, out = unit(add(tone(dv, -1), x, (a + a1) * 0.9)); f.quad(f.vert(at(a, b, up + th), out, tone(c, 0.95)), f.vert(at(a1, b1, up + th), out, tone(c, 0.95)), f.vert(at(a1, b1, up - 0.03), out, tone(c, 0.5)), f.vert(at(a, b, up - 0.03), out, tone(c, 0.5))); }
    f.into(k, { kind: mended ? 'wood' : 'shingle', moss: mended ? 0 : green });
  }
}

// ---------------------------------------------------------------- the workshop

/** Somewhere to sit, and which way you look from it. */
export interface Seat { at: V3; yaw: number }
interface Yard { solid: Kit; soft: Soft; ivy: Puff[]; lamps: Lamp[]; solids: Solid[]; decks: Deck[] }

const HALL = { x: 2, half: 3, over: 0.95, eave: 2.5, ridge: 8.2, back: -4, front: 1.9 }, WING = { left: -5.6, right: -1, back: -3.6, front: 3.6, eave: 2.75, ridge: 5.6, spine: -1 };
const swoop = (v: number) => 0.4 * v + 0.6 * v ** 2.1;
const hallHeight = (u: number, v: number) => HALL.eave + (HALL.ridge - HALL.eave) * swoop(v) - v * 0.36 * Math.sin(Math.PI * u) + v * 0.55 * smoothstep(0.7, 1, u) + (1 - v) * 0.3 * (2 * u - 1) ** 2;
const hallEnds = (v: number): [number, number] => [-4.5 - v * 0.25, 4.15 + v * 0.95];
const hallSlope = (side: number) => (u: number, v: number): V3 => { const [a, b] = hallEnds(v); return [HALL.x + side * (HALL.half + HALL.over) * (1 - v), hallHeight(u, v), lerp(a, b, u)]; };
/** Height of the hall roof over a spot, or nothing if the spot is outside it. */
function hallRoof(x: number, z: number): number {
  const v = 1 - Math.abs(x - HALL.x) / (HALL.half + HALL.over);
  if (v < 0) return -Infinity;
  const [a, b] = hallEnds(v), u = (z - a) / (b - a);
  return u < 0 || u > 1 ? -Infinity : hallHeight(u, v);
}
const wingHeight = (u: number, v: number) => WING.eave + (WING.ridge - WING.eave) * (0.5 * v + 0.5 * v ** 1.8) - Math.sin(Math.PI * Math.min(1, u * 1.35)) * 0.2 + v * 0.4 * smoothstep(0.25, 0, u) + (1 - v) * 0.2 * smoothstep(0.25, 0, u);
const wingSpan = (v: number): [number, number] => [-6.35 - v * 0.45, 1.5];
const wingDepth = (front: boolean) => (front ? 4.35 : -4.45);
const valley = [true, false].map((front) => Array.from({ length: 41 }, (_, i) => { const v = i / 40, [a, b] = wingSpan(v), z = lerp(wingDepth(front), WING.spine, v); for (let x = -2.2; x < b; x += 0.02) if (hallRoof(x, Math.min(z, 4.1)) > wingHeight((x - a) / (b - a), v)) return x + 0.08; return b; }));
const wingSlope = (front: boolean) => (u: number, v: number): V3 => {
  const [a, b] = wingSpan(v), cut = valley[front ? 0 : 1]!, q = clamp(v) * 40, i = Math.min(39, Math.floor(q)), x = lerp(a, lerp(cut[i]!, cut[i + 1]!, q - i), u);
  return [x, wingHeight((x - a) / (b - a), v), lerp(wingDepth(front), WING.spine, v)];
};
function wingRoof(x: number, z: number): number {
  const v = 1 - (z - WING.spine) / (wingDepth(z > WING.spine) - WING.spine);
  if (v < 0) return -Infinity;
  const [a, b] = wingSpan(v), u = (x - a) / (b - a);
  return u < 0 || u > 1 ? -Infinity : wingHeight(u, v);
}

/** Upright boards between two points on a line, each cut to its own height. */
function boards(k: Kit, a: V3, b: V3, face: V3, top: (x: number, z: number) => number, o: { wide?: number; gap?: (x: number, z: number) => [number, number] | null; chips?: string[] } = {}): void {
  const long = Math.hypot(b[0] - a[0], b[2] - a[2]), n = Math.max(1, Math.round(long / (o.wide ?? some(0.3, 0.72))));
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n, x = lerp(a[0], b[0], t), z = lerp(a[2], b[2], t), c = tone(patch(k, o.chips ?? TIMBER, [x * 2, 0, z * 2], 9), 0.86), out = k.r(0, 0.03), hole = o.gap?.(x, z) ?? null, y1 = top(x, z);
    const run = (y0: number, y2: number) => { if (y2 - y0 > 0.05) slat(k, [x + face[0] * out, y0, z + face[2] * out], [x + face[0] * out + k.r(-0.01, 0.01), y2, z + face[2] * out], face, (long / n) * 1.0, 0.07, c); };
    if (hole) { run(a[1], hole[0]); run(hole[1], y1); } else run(a[1], y1);
  }
}

function* raiseWorkshop(yard: Yard): Generator<void> {
  const { solid: k, soft: s } = yard, W = PLACES.workshop, gy = groundHeight(W.x, W.z), out = from(W.x, gy, W.z, W.yaw), HX = HALL.x;
  const lamp = (p: V3, radius: number, phase: number, power = 1) => yard.lamps.push(lampAt(out(p), radius, phase, power));
  const block = (x: number, z: number, hw: number, hd: number, y0: number, y1: number) => { const p = out([x, 0, z]); yard.solids.push({ x: p[0], z: p[2], y0: gy + y0, y1: gy + y1, r: Math.hypot(hw, hd), hw, hd, yaw: W.yaw }); };
  const ribbon = (width: number, ...pts: V3[]) => yard.decks.push({ kind: 'ribbon', points: pts.map(out), width });
  const leaf = (p: V3, r: number, squash = 0.7) => yard.ivy.push({ c: out(p), r, squash });

  const under = (x: number, z: number) => hallRoof(x, z) - 0.12, doorX = 0.62, doorW = 1.12;

  // One piece at a time, so that nobody at the gate notices.
  frame(k, s, W.x, gy, W.z, W.yaw, () => {
    // Footings: river stones a beaver could roll.
    const footing = (a: V3, b: V3, h: number) => { const long = size(sub(b, a)), n = Math.round(long / some(0.62, 0.95)), yaw = Math.atan2(-(b[2] - a[2]), b[0] - a[0]); for (let row = low ? 1 : 0; row < 2; row++) for (let i = 0; i < n; i++) { const p = mix3(a, b, (i + (row ? 0.5 : 0.15)) / n); stone(k, [p[0], -0.12 + (row + 0.5) * h * 0.5, p[2]], [(long / n) * k.r(0.5, 0.62), h * k.r(0.27, 0.34), k.r(0.2, 0.28)], { yaw, moss: row ? 0.5 : 0.85 }); } };
    footing([5.05, 0, 1.9], [5.05, 0, -4], 0.95); footing([5, 0, -4.05], [-1, 0, -4.05], 0.95); footing([-1, 0, -3.65], [-5.6, 0, -3.65], 0.75); footing([-5.65, 0, -3.6], [-5.65, 0, 0.7], 0.75); footing([-1, 0, 4.02], [-0.55, 0, 4.02], 0.4); footing([1.9, 0, 4.02], [5, 0, 4.02], 0.4);

  });
  yield;
  frame(k, s, W.x, gy, W.z, W.yaw, () => {
    // The hall.
    boards(k, [-1, 0.3, 1.9], [5, 0.3, 1.9], [0, 0, 1], under, { gap: (x) => { const d = Math.abs(x - doorX); return d < doorW / 2 ? [0.3, 1.8 + Math.sqrt(Math.max(0, 0.56 ** 2 - d * d))] : null; } });
    boards(k, [5, 0.3, 1.9], [5, 0.3, -4], [1, 0, 0], under); boards(k, [5, 0.3, -4], [-1, 0.3, -4], [0, 0, -1], under); boards(k, [-1, 0.1, -4], [-1, 0.1, 1.9], [-1, 0, 0], under);
    for (const [x, z] of [[-1, 1.95], [5, 1.95], [5.02, -4], [-1, -4]] as const) timber(k, [x, 0.1, z], [x, under(x, z) + 0.05, z], { r: 0.17, bow: 0.008 });
    timber(k, [-1.05, 3.28, 2.0], [5.1, 3.3, 2.0], { r: 0.13, h: 0.16, bow: -0.006 });
    timber(k, [HX - 0.02, 5.75, 2.0], [HX + 0.02, 7.7, 2.0], { r: 0.12 });
    for (const q of [-1, 1]) { timber(k, [HX + q * 2.35, 3.35, 2.02], [HX + q * 0.35, 5.9, 2.02], { r: 0.1, h: 0.12, bow: 0.03 }); timber(k, [5.08, 1.5, -1 + q * 2.4], [5.08, 3.05, -1 + q * 1.1], { r: 0.1 }); }

    timber(k, [-1.1, 3.0, -4.1], [5.1, 3.04, -4.1], { r: 0.12, h: 0.14 }); for (const q of [-1, 1]) { timber(k, [HX + q * 2.7, 1.0, -4.1], [HX + q * 1.5, 2.95, -4.1], { r: 0.09 }); timber(k, [HX + q * 2.0, 3.1, -4.1], [HX + q * 0.3, 6.0, -4.1], { r: 0.09 }); }

  });
  yield;
  frame(k, s, W.x, gy, W.z, W.yaw, () => {
    // The front truss: two great posts, a tie beam that outruns them, and rafters that cross at the peak.
    for (const [x, lean] of [[-1, 0.05], [5, -0.04]] as const) {
      masonry(k, x, 3.72, -0.3, 0.98, () => [0.36, 0.36], 0.42);
      slat(k, [x - 0.4, 1.0, 3.72], [x + 0.4, 1.0, 3.72], [0, 1, 0], 0.8, 0.1, hex(RIVER[2]!), { kind: 'stone', moss: 0.6 });
      timber(k, [x, 1.02, 3.72], [x + lean, 3.2, 3.72], { r: 0.2, bow: 0.012 });
      const q = x < 0 ? 1 : -1;
      sweep(k, curve([[x + lean + q * 0.1, 1.95, 3.72], [x + q * 0.3, 2.6, 3.72], [x + q * 1.05, 3.22, 3.72]], 3), { r: 0.1, h: 0.12, a: 0.1 });
      block(x, 3.72, 0.4, 0.4, -0.5, 3.4);
    }
    timber(k, [-0.85, 3.34, 3.74], [5.95, 3.42, 3.74], { r: 0.17, h: 0.2, bow: -0.012, b: 0.3, moss: 0.3, steps: 6 });
    for (const q of [-1, 1]) {
      const bends = many(10, 6), line = Array.from({ length: bends }, (_, i) => { const v = -0.04 + (i / (bends - 1)) * 1.09, p = hallSlope(q)(0.985, clamp(v)); return [HX + q * (HALL.half + HALL.over) * (1 - v), p[1] + (v < 0 ? v * 2 : v > 1 ? (v - 1) * 7 : 0) - 0.06, p[2] + 0.02 + q * 0.03] as V3; });
      sweep(k, line, { r: 0.09, h: 0.2, a: 0.24, b: 0.26, moss: 0.35 });
      const back = Array.from({ length: 6 }, (_, i) => { const p = hallSlope(q)(0.012, i / 5); return [p[0], p[1] - 0.06, p[2]] as V3; });
      sweep(k, back, { r: 0.08, h: 0.17, a: 0.2, moss: 0.4 });
      const eave = Array.from({ length: 7 }, (_, i) => { const p = hallSlope(q)(i / 6, 0.02); return [p[0] - q * 0.12, p[1] - 0.2, p[2]] as V3; });
      if (q > 0) sweep(k, eave, { r: 0.09, h: 0.09, a: 0.1, b: 0.16 });
      for (const z of low ? [-2.3, 0.4, 3.05] : [-3.1, -1.6, -0.1, 1.4, 3.05]) { const tail = [0.04, 0.2, 0.4, 0.62].map((v) => { const p: V3 = [HX + q * (HALL.half + HALL.over) * (1 - v), 0, z]; return [p[0], hallRoof(p[0], z) - 0.25, z] as V3; }); if (q > 0 || z > 2) sweep(k, tail, { r: 0.07, h: 0.09, a: 0.12 }); }
    }
    timber(k, [HX - 1.5, 5.75, 3.9], [HX + 1.5, 5.72, 3.9], { r: 0.12, h: 0.15, bow: -0.02, a: 0.18, b: 0.18 });
    timber(k, [HX, 3.5, 3.85], [HX + 0.03, 7.9, 4.35], { r: 0.13, bow: 0.006, steps: 4 });
    const ridge = Array.from({ length: 8 }, (_, i) => { const u = i / 7, p = hallSlope(1)(u, 1); return [HX, p[1] + 0.05, p[2] + (u - 0.5) * 0.7] as V3; });
    sweep(k, ridge, { r: 0.17, bark: true, moss: 0.95, a: 0.2, b: 0.38, color: '#6a5446' });

  });
  yield;
  frame(k, s, W.x, gy, W.z, W.yaw, () => {
    const patchWork = (u: number, v: number) => Math.hypot((u - 0.74) * 9, (v - 0.4) * 7) < 0.8;
    roof(k, { at: hallSlope(1), across: 9, up: 7, moss: 0.62 });
    roof(k, { at: hallSlope(-1), across: 9, up: 7, moss: 0.62, mended: patchWork, keep: (p) => p[0] > -1.5 || p[1] > wingRoof(p[0], p[2]) - 0.3, hide: (p) => p[1] < wingRoof(p[0], p[2]) - 0.02 });

  });
  yield;
  frame(k, s, W.x, gy, W.z, W.yaw, () => {
    // The porch.
    for (let i = 0; i < 21; i++) { const x = lerp(-0.9, 4.95, (i + 0.5) / 21); slat(k, [x, 0.33 + k.r(-0.008, 0.008), 1.85], [x + k.r(-0.02, 0.02), 0.33, 4.12 + k.r(-0.05, 0.09)], [0, 1, 0], 0.275, 0.07, tone(patch(k, [...TIMBER, '#b58e60'], [x * 2, 0, 0], 3), 1.05), { nib: 0.09, moss: 0.12 }); }
    timber(k, [-0.7, 0.2, 3.98], [4.7, 0.2, 3.98], { r: 0.1, h: 0.09, bow: 0.003 });
    for (const [y, z, w] of [[0.18, 4.32, 1.35], [0.04, 4.72, 1.6]] as const) timber(k, [doorX + 0.25 - w, y - 0.08, z], [doorX + 0.25 + w, y - 0.08, z], { r: 0.13, h: 0.24, bow: 0, a: 0.14, b: 0.14, moss: 0.4, tip: 0.6 });
    ribbon(1.2, [-0.6, 0.37, 2.45], [4.6, 0.37, 2.45]); ribbon(1.1, [-0.35, 0.37, 3.55], [4.4, 0.37, 3.55]); ribbon(0.6, [-0.7, 0.2, 4.35], [2.2, 0.2, 4.35]);

  });
  yield;
  frame(k, s, W.x, gy, W.z, W.yaw, () => {
    // Behind the door: a room with a fire already lit.
    boards(k, [2.6, 0.3, -1.5], [-0.9, 0.3, -1.5], [0, 0, 1], () => 3.1, { chips: ['#a07a52', '#8d6a4a'] });
    boards(k, [-0.9, 0.3, 1.85], [-0.9, 0.3, -1.5], [1, 0, 0], () => 3.1, { chips: ['#a07a52', '#8d6a4a'] }); boards(k, [2.55, 0.3, -1.5], [2.55, 0.3, 1.85], [-1, 0, 0], () => 3.1);
    slat(k, [0.85, 0.32, -1.6], [0.85, 0.32, 1.9], [0, 1, 0], 3.6, 0.05, hex('#8c5a36')); slat(k, [0.85, 3.12, -1.6], [0.85, 3.12, 1.9], [0, -1, 0], 3.6, 0.05, hex('#4d3323'));
    masonry(k, 1.45, -1.3, 0.3, 1.05, () => [0.85, 0.16], 0.4); masonry(k, 0.8, -1.3, 1.05, 1.75, () => [0.2, 0.16], 0.4); masonry(k, 2.1, -1.3, 1.05, 1.75, () => [0.2, 0.16], 0.4);
    sheet(k, 8, 6, (u, v) => [lerp(-0.85, 2.5, u), lerp(0.4, 3.1, v), -1.43], { color: AMBER, face: [0, 0, 1], look: { kind: 'glow', glow: 0.62, phase: 0.5 }, tint: (_c, u, v) => mix3(hex('#ffae58'), hex('#6e3416'), clamp(Math.hypot((u - 0.68) * 1.6, (v - 0.42) * 1.35))) });
    timber(k, [0.4, 1.86, -1.2], [2.5, 1.86, -1.2], { r: 0.17, h: 0.1, a: 0.12, b: 0.12 });
    k.at(1.45, 1.02, -1.28, 0, () => glass(k, 0.9, 0.78, 'square', 0.5, { bars: [0, 0], glow: 2.6, frame: 0.02, sill: false })); for (const x of [1.2, 1.45, 1.68]) timber(k, [x - 0.12, 1.06, -1.16], [x + 0.1, 1.2, -1.2], { r: 0.05, bark: true, a: 0.04, b: 0.04, steps: 1 });
    for (const [x, q] of [[0.65, 0.1], [1.15, 0.07], [1.6, 0.12], [2.15, 0.08]] as const) stone(k, [x, 1.96 + q, -1.2], [q * 0.8, q, q * 0.8], { color: patch(k, [INDIGO, CREAM, '#b5652f'], [x * 9, 0, 0]), moss: 0, round: 0.8 });
    lamp([1.0, 1.7, 0.5], 6.5, 0.5, 0.9);
    hung(k, [0.2, 2.9, -0.2], 0.2, 0.7, 0.5);
    // Shelves by the fire: jars, a teapot nobody remembers buying, a scarf drying.
    for (const [y, n] of [[1.22, 4], [1.72, 5], [2.2, 3]] as const) { slat(k, [-0.84, y, -1.25], [0.32, y + 0.01, -1.25], [0, 1, 0], 0.26, 0.05, hex('#785a3f'), { nib: 0.04 }); for (let i = 0; i < n; i += low ? 2 : 1) { const q = k.r(0.055, 0.1), x = lerp(-0.7, 0.2, (i + 0.5) / n) + k.r(-0.03, 0.03); stone(k, [x, y + 0.025 + q * 1.1, -1.24], [q * 0.85, q * 1.1, q * 0.85], { color: patch(k, [INDIGO, CREAM, '#b5652f', '#6b8a30', '#8d6a4a'], [x * 7, y * 5, 0]), moss: 0, round: 0.8 }); } }
  });
  yield;
  frame(k, s, W.x, gy, W.z, W.yaw, () => {
    // A Dutch door: the lower half keeps the draught out, the upper half lets the talk in.
    for (let i = 0; i < 4; i++) { const x = doorX - 0.4 + i * 0.27; slat(k, [x, 0.37, 1.96], [x, 1.16 + k.r(0, 0.05), 1.96], [0, 0, 1], 0.262, 0.07, tone(hex('#9c7046'), k.r(0.85, 1.12)), { nib: 0.05 }); }
    slat(k, [doorX - 0.5, 0.56, 2.02], [doorX + 0.5, 1.02, 2.02], [0, 0, 1], 0.12, 0.05, hex('#785a3f')); slat(k, [doorX - 0.56, 1.2, 1.98], [doorX + 0.56, 1.2, 1.98], [0, 1, 0], 0.24, 0.06, tone(FRESH, 0.8), { nib: 0.05 });
    k.at(doorX - 0.6, 0, 2.02, -1.9, () => { for (let i = 0; i < 4; i++) { const x = 0.16 + i * 0.27, d = Math.abs(x - 0.56); slat(k, [x, 1.3, 0], [x, 1.78 + Math.sqrt(Math.max(0, 0.3 - d * d)), 0], [0, 0, 1], 0.262, 0.07, tone(hex('#9c7046'), k.r(0.85, 1.12)), { nib: 0.05 }); } });
    const arch: V3[] = [[doorX - 0.64, 0.3, 2.03], [doorX - 0.65, 1.75, 2.03]]; for (let i = 1; i < 9; i++) { const a = Math.PI * (1 - i / 9); arch.push([doorX + Math.cos(a) * 0.65, 1.78 + Math.sin(a) * 0.66, 2.03]); } arch.push([doorX + 0.65, 1.75, 2.03], [doorX + 0.64, 0.3, 2.03]);
    sweep(k, arch, { r: 0.11, h: 0.11, color: '#a07a52' });
    block(HX, 1.95, 3.1, 0.2, -0.5, 3.2); block(HX, -1.1, 3.1, 3, -0.5, 6); block(6.1, -1.4, 0.95, 0.85, -0.5, 9);

  });
  yield;
  frame(k, s, W.x, gy, W.z, W.yaw, () => {
    // Windows, and the balcony above the door.
    k.at(3.45, 0.98, 1.98, 0, () => glass(k, 2.0, 1.75, 'arch', 0.52, { bars: [5, 4], frame: 0.1, things: true }));
    k.at(HX, 3.62, 1.98, 0, () => glass(k, 1.55, 1.95, 'arch', 0.55, { bars: [3, 4], frame: 0.1, sill: false }));
    k.at(HX + 0.02, 6.25, 2.08, 0, () => glass(k, 0.72, 0.72, 'round', 0.57, { bars: [1, 1] }));
    k.at(5.08, 1.35, -0.9, Math.PI / 2, () => glass(k, 1.2, 1.3, 'arch', 0.53, { bars: [2, 3] }));
    k.at(1.2, 1.5, -4.08, Math.PI, () => glass(k, 1.3, 1.4, 'arch', 0.55, { bars: [3, 3] })); k.at(HX, 4.6, -4.08, Math.PI, () => glass(k, 1.0, 1.0, 'round', 0.57, { bars: [2, 2] }));
    for (let i = 0; i < 13; i++) { const x = lerp(0.1, 3.9, (i + 0.5) / 13); slat(k, [x, 3.6, 1.95], [x, 3.6, 4.0 + k.r(-0.03, 0.06)], [0, 1, 0], 0.285, 0.07, patch(k, TIMBER, [x * 2, 3, 0]), { nib: 0.07 }); }
    timber(k, [-0.05, 4.42, 3.98], [4.05, 4.46, 3.98], { r: 0.075, h: 0.065, a: 0.12, b: 0.12, bow: 0.012, steps: 5 });
    timber(k, [0.0, 3.86, 3.98], [4.0, 3.86, 3.98], { r: 0.05, bow: 0.004 });
    for (let i = 0; i < 9; i++) { const x = lerp(0.12, 3.88, i / 8) + k.r(-0.04, 0.04), big = i % 4 === 0; timber(k, [x, 3.6, 3.98], [x + k.r(-0.03, 0.03), big ? 4.62 : 4.4, 3.98], { r: big ? 0.075 : 0.042, b: big ? 0.12 : 0, steps: 2 }); }
    for (const q of [0.06, 3.94]) { timber(k, [q, 4.42, 2.0], [q, 4.42, 3.98], { r: 0.06 }); timber(k, [q, 3.86, 2.0], [q, 3.86, 3.98], { r: 0.045 }); }
    for (const [x, w] of [[0.72, 1.05], [3.25, 1.2]] as const) {
      for (const [y, z] of [[3.98, 4.34], [3.86, 4.22]] as const) slat(k, [x - w / 2, y, z], [x + w / 2, y, z], [0, 0.2, 1], 0.17, 0.05, patch(k, TIMBER, [x, y, 9]), { nib: 0.05 });
      for (let i = 0; i < 5; i++) { const px = x + lerp(-w / 2, w / 2, (i + 0.5) / 5); leaf([px, 4.12 + k.r(-0.03, 0.06), 4.24], k.r(0.2, 0.28)); if (i % 2 || k.r() < 0.5) leaf([px, 3.8 - k.r(0, 0.25), 4.36], k.r(0.13, 0.2), 1.2); }
      flowers(s, x, 4.12, 4.26, w * 0.42, many(22, 5), [PETALS[1]!, PETALS[0]!, PETALS[4]!], 0.3);
    }
    timber(k, [HX - 0.72, 4.56, 4.08], [HX + 0.72, 4.56, 4.08], { r: 0.035, bark: true, a: 0.05, b: 0.05 });
    banner(s, HX, 4.54, 4.16, 1.15, 2.05);
    bunting(s, [-1.0, 3.24, 3.96], [1.45, 3.62, 4.08], 0.3, 9); bunting(s, [2.65, 3.62, 4.08], [5.0, 3.2, 3.96], 0.3, 9);
    lamp(hung(k, [HX + 1.75, 3.2, 3.5], 0.16, 1.0, 0.53), 7.5, 0.53);
    lamp(add(hung(k, [HX, 5.62, 3.9], 0.12, 0.85, 0.56), [0.5, 0, 0.2]), 6.5, 0.56, 0.8);
    // Boots by the door, a broom, and a bench for taking them off.
    for (const x of [1.42, 1.66]) { stone(k, [x, 0.43, 2.28], [0.075, 0.07, 0.15], { color: hex('#6b3f28'), moss: 0, round: 0.8 }); stone(k, [x, 0.55, 2.2], [0.075, 0.14, 0.08], { color: hex('#7a4a2c'), moss: 0, round: 0.7 }); }
    slat(k, [2.55, 0.74, 2.38], [4.55, 0.72, 2.42], [0, 1, 0], 0.42, 0.08, patch(k, TIMBER, [3, 0, 3]), { nib: 0.12 }); for (const x of [2.8, 4.3]) timber(k, [x, 0.36, 2.4], [x + 0.04, 0.72, 2.4], { r: 0.09, h: 0.13 });
    stone(k, [3.0, 0.83, 2.4], [0.2, 0.08, 0.17], { color: hex(INDIGO), moss: 0, round: 0.7 }); stone(k, [3.45, 0.83, 2.38], [0.19, 0.07, 0.17], { color: hex(CREAM), moss: 0, round: 0.7 });

  });
  yield;
  frame(k, s, W.x, gy, W.z, W.yaw, () => {
    // The wing: open on two sides, so you can see what people are up to.
    for (let i = 0; i < 17; i++) { const x = lerp(-5.75, -1.05, (i + 0.5) / 17); slat(k, [x, 0.08 + k.r(-0.01, 0.01), -3.6], [x + k.r(-0.03, 0.03), 0.08, 3.98 + k.r(-0.12, 0.08)], [0, 1, 0], 0.27, 0.08, tone(patch(k, [...TIMBER, '#b58e60'], [x * 2, 0, 5], 3), 0.95), { nib: 0.1, moss: 0.12 }); }
    ribbon(2.4, [-4.45, 0.13, -2.6], [-4.45, 0.13, 2.9]); ribbon(2.4, [-2.25, 0.13, -2.6], [-2.25, 0.13, 2.9]);
    boards(k, [-1.05, 0.1, -3.55], [-5.6, 0.1, -3.55], [0, 0, 1], (x) => wingRoof(x, -3.55) - 0.12, { chips: DEEP }); boards(k, [-5.6, 0.1, -3.6], [-5.6, 0.1, 0.55], [1, 0, 0], (_x, z) => wingRoof(-5.6, z) - 0.12, { chips: DEEP });
    boards(k, [-5.72, 0.1, 0.55], [-5.72, 0.1, -3.6], [-1, 0, 0], (_x, z) => wingRoof(-5.6, z) - 0.12);
    boards(k, [-5.66, 3.2, 3.3], [-5.66, 3.2, 0.6], [-1, 0, 0], (_x, z) => wingRoof(-5.6, z) - 0.12);
    block(-3.3, -3.65, 2.4, 0.2, -0.5, 5); block(-5.65, -1.5, 0.2, 2.1, -0.5, 5);
    masonry(k, -5.55, 3.62, -0.3, 0.86, () => [0.35, 0.35], 0.4); slat(k, [-5.95, 0.9, 3.62], [-5.15, 0.9, 3.62], [0, 1, 0], 0.78, 0.1, hex(RIVER[0]!), { kind: 'stone', moss: 0.7 });
    timber(k, [-5.55, 0.92, 3.62], [-5.62, 2.86, 3.62], { r: 0.18, bow: 0.015 }); timber(k, [-5.6, 0.05, 0.6], [-5.62, 3.3, 0.6], { r: 0.15 });
    block(-5.55, 3.62, 0.4, 0.4, -0.5, 3); block(-5.6, 0.6, 0.16, 0.16, -0.5, 3);
    timber(k, [-6.6, 2.92, 3.62], [-0.8, 2.98, 3.62], { r: 0.16, h: 0.2, bow: 0.016, a: 0.28, moss: 0.3, steps: 6 });
    timber(k, [-5.62, 3.0, 4.1], [-5.62, 3.02, -4.2], { r: 0.13, h: 0.16, bow: 0.006, a: 0.2, b: 0.2, steps: 5 });
    sweep(k, curve([[-5.5, 1.75, 3.62], [-5.2, 2.4, 3.62], [-4.5, 2.84, 3.62]], 3), { r: 0.09, h: 0.11 }); sweep(k, curve([[-1.1, 1.85, 3.62], [-1.4, 2.45, 3.62], [-2.1, 2.86, 3.62]], 3), { r: 0.09, h: 0.11 });
    sweep(k, curve([[-5.62, 1.75, 3.5], [-5.62, 2.45, 3.2], [-5.62, 2.9, 2.5]], 3), { r: 0.09, h: 0.1 });
  });
  yield;
  frame(k, s, W.x, gy, W.z, W.yaw, () => {
    // Somebody's repair: the beam sagged, so a prop and a wedge went in, and stayed.
    timber(k, [-1.92, 0.1, 3.6], [-1.86, 2.68, 3.6], { r: 0.085, bark: true, color: '#8a7360', b: 0.12, a: 0.05, tip: 0.6 }); slat(k, [-2.1, 2.76, 3.6], [-1.64, 2.73, 3.6], [0, 1, 0], 0.26, 0.07, tone(FRESH, 0.9), { nib: 0.04 }); block(-1.9, 3.6, 0.1, 0.1, 0, 2.6);
    for (const front of [true, false]) {
      for (const x of low ? [-5.3, -2.5] : [-5.2, -4.1, -3.0, -1.9]) sweep(k, [0.02, 0.25, 0.5, 0.75, 1].map((v) => { const z = lerp(wingDepth(front), WING.spine, v); return [x, wingRoof(x, z) - 0.23, z] as V3; }), { r: 0.065, h: 0.09, a: front ? 0.09 : 0 });
      sweep(k, Array.from({ length: 8 }, (_, i) => { const v = -0.05 + i * 0.15, p = wingSlope(front)(0.004, clamp(v)); return [p[0], p[1] - 0.05 + (v > 1 ? 0.12 : 0), lerp(wingDepth(front), WING.spine, v)] as V3; }), { r: 0.08, h: 0.18, a: 0.2, b: 0.14, moss: 0.35 });
    }
    sweep(k, Array.from({ length: 6 }, (_, i) => { const p = wingSlope(true)(i / 7, 1); return [p[0] - (i ? 0 : 0.35), p[1] + 0.03, WING.spine] as V3; }), { r: 0.15, bark: true, moss: 0.95, a: 0.3, color: '#6a5446' });
    k.at(-5.76, 3.55, 0.2 + WING.spine, -Math.PI / 2, () => glass(k, 0.8, 0.8, 'round', 0.55, { bars: [1, 1] }));
    sweep(k, Array.from({ length: 6 }, (_, i) => add(wingSlope(true)(i / 5, 0.03), [0, -0.17, 0])), { r: 0.06, h: 0.085, a: 0.12 });
  });
  yield;
  frame(k, s, W.x, gy, W.z, W.yaw, () => {
    const intoHall = (p: V3) => p[1] < hallRoof(p[0], p[2]) - 0.02;
    roof(k, { at: wingSlope(true), across: 8, up: 6, moss: 0.7 }); roof(k, { at: wingSlope(false), across: 8, up: 4.6, moss: 0.8 });

    // An eyebrow window in the wing roof.
    const DX = -3.75, brow = (q: number) => (u: number, v: number): V3 => [DX + q * 1.25 * (1 - v), 3.55 + 1.5 * (0.35 * v + 0.65 * v ** 1.9) + v * 0.16 * u, lerp(-0.7, 2.72 + v * 0.3, u)];
    const covered = (p: V3) => p[1] < wingRoof(p[0], p[2]) + 0.02;
    for (const q of [-1, 1]) { roof(k, { at: brow(q), across: 3.4, up: 2, moss: 0.9, hide: covered }); sweep(k, Array.from({ length: 6 }, (_, i) => add(brow(q)(1, i / 5), [0, -0.05, 0])), { r: 0.06, h: 0.13, a: 0.13, b: 0.08, moss: 0.3 }); }
    boards(k, [DX - 0.98, 3.2, 2.3], [DX + 0.98, 3.2, 2.3], [0, 0, 1], (x) => brow(1)(0.9, 1 - Math.abs(x - DX) / 1.25)[1] - 0.1); k.at(DX, 3.66, 2.38, 0, () => glass(k, 1.0, 0.92, 'arch', 0.54, { bars: [2, 2], frame: 0.07 }));

    // The chimney leans on the hall and the hall leans back.
    masonry(k, 5.95, -1.4, -0.3, 9.6, (y) => [lerp(0.82, 0.46, smoothstep(1.5, 5, y)), lerp(0.72, 0.44, smoothstep(1.5, 5, y))], some(0.6, 0.8), (side, y) => side === 3 && y < 3.4);
    masonry(k, 5.95, -1.4, 9.5, 9.85, () => [0.58, 0.55], 0.42); for (const q of [-0.22, 0.22]) barrel(k, 5.95, 9.8, -1.4 + q, 0.17, 0.42, true);

    // Inside: the bench, the wall of tools, and everything half finished.
    timber(k, [-4.6, 0.82, 1.55], [-2.2, 0.84, 1.55], { r: 0.42, h: 0.075, bow: 0.003, a: 0.12, b: 0.12, color: '#b58e60', tip: 0.86 });
    for (const x of [-4.4, -2.35]) for (const z of [1.26, 1.84]) timber(k, [x, 0.1, z], [x + 0.04, 0.78, z], { r: 0.075, steps: 2 });
    timber(k, [-4.4, 0.3, 1.55], [-2.3, 0.3, 1.55], { r: 0.2, h: 0.035 }); crate(k, -3.9, 0.34, 1.55, 0.36, 0.2, true); block(-3.4, 1.55, 1.25, 0.36, 0, 0.95);
    shavings(s, -3.3, 0.9, 1.55, 0.6, many(12, 2)); shavings(s, -3.2, 0.13, 2.3, 1.1, many(26, 4));
    plonk(k, -2.72, 0.9, 1.6, 0.5, 0.75); plonk(k, -4.2, 2.62, -3.3, 0.42, 0.2); plonk(k, -3.6, 2.62, -3.3, 0.36, -0.3, true); plonk(k, -3.05, 2.62, -3.3, 0.44, 0.1);
    timber(k, [-3.75, 0.97, 1.3], [-3.42, 1.0, 1.55], { r: 0.022 }); timber(k, [-3.78, 0.98, 1.25], [-3.72, 0.98, 1.38], { r: 0.06, h: 0.05, steps: 1, a: 0.02, b: 0.02 });
    lantern(k, -4.45, 1.4, 1.55, 0.8, 0.5); lamp(hung(k, [-3.2, 3.5, 0.9], 0.55, 1.15, 0.5), 9.5, 0.5, 1.5);
    toolWall(k, -3.42);
    // On the bench: a birdhouse, a boat with one side planked, a clamp, and the plan everyone is ignoring.
    k.at(-4.0, 0.9, 1.48, 0.35, () => { slat(k, [0, 0.0, 0], [0, 0.26, 0], [0, 0, 1], 0.2, 0.18, hex('#c79a62')); for (const q of [-1, 1]) slat(k, [q * 0.16, 0.2, 0], [q * -0.01, 0.35, 0], [q * 0.66, 0.75, 0], 0.26, 0.022, hex('#8d6a4a'), { nib: 0.02 }); stone(k, [0, 0.15, 0.09], [0.036, 0.036, 0.012], { color: hex('#2b1d16'), moss: 0, fine: 8, round: 0.9 }); timber(k, [0, 0.08, 0.08], [0, 0.08, 0.16], { r: 0.01, steps: 1 }); });
    k.at(-3.02, 0.9, 1.7, 1.25, () => { for (const [q, h] of [[-1, 0], [-1, 1], [-1, 2], [1, 0]] as const) slat(k, [q * 0.05, 0.03 + h * 0.045, -0.24], [q * (0.05 + h * 0.018), 0.035 + h * 0.045, 0.2], [q, 0.35, 0], 0.05, 0.014, h === 2 ? FRESH : hex('#b58e60')); timber(k, [0, 0.03, -0.3], [0, 0.05, 0.3], { r: 0.022, b: 0.03, a: 0.03, steps: 2 }); for (const z of [-0.14, 0, 0.13]) timber(k, [-0.06, 0.03, z], [0.09, 0.15, z], { r: 0.009, steps: 1 }); });
    slat(k, [-3.62, 0.905, 1.24], [-3.3, 0.91, 1.36], [0, 1, 0], 0.3, 0.008, tone(hex(CREAM), 0.95), { kind: 'cloth' }); for (const q of [0, 1, 2]) slat(k, [-3.57 + q * 0.07, 0.916, 1.2 + q * 0.03], [-3.6 + q * 0.08, 0.916, 1.36 + q * 0.02], [0, 1, 0], 0.012, 0.002, hex(INDIGO));
    for (const [x, z, a] of [[-2.55, 1.28, 0.4], [-2.45, 1.34, 0.7], [-2.33, 1.3, 0.2]] as const) { const e: V3 = [x + Math.sin(a) * 0.14, 0.925, z + Math.cos(a) * 0.14]; timber(k, [x, 0.92, z], e, { r: 0.017, steps: 1, color: '#785a3f' }); slat(k, e, add(e, [Math.sin(a) * 0.15, 0, Math.cos(a) * 0.15]), [0, 1, 0], 0.036, 0.01, hex('#aab0bd'), { kind: 'brass' }); }
    // A wheel for something bigger, waiting for its last teeth.
    k.at(-1.75, 1.05, -3.05, 0, () => gear(k, 0.92, 9), -0.16); k.at(-5.2, 0.72, -2.2, Math.PI / 2, () => gear(k, 0.6, 7), -0.2);
    barrel(k, -1.6, 0.12, -1.6, 0.34, 0.8, true); for (let i = 0; i < 6; i++) timber(k, [-1.6 + k.r(-0.15, 0.15), 0.4, -1.6 + k.r(-0.15, 0.15)], [-1.6 + k.r(-0.4, 0.4), 1.5 + k.r(-0.2, 0.3), -1.6 + k.r(-0.4, 0.3)], { r: 0.035, bark: true, b: 0.05, steps: 1 }); block(-1.6, -1.6, 0.3, 0.3, 0, 1);

    // Outside the wing: logs, the grindstone, crates, tubs.
    woodpile(k, -6.35, -0.05, -1.7, 4, 2.6, 5, 0.17); block(-6.35, -1.7, 0.7, 1.45, -0.5, 1.5);
    grindstone(k, s, -6.75, 0.0, 2.3, 0.5); block(-6.75, 2.3, 0.45, 0.45, -0.5, 1);
    barrel(k, 5.75, -0.05, 3.4, 0.42, 1.0); crate(k, 6.4, -0.06, 2.6, 0.72, 0.3); crate(k, 6.42, 0.55, 2.66, 0.5, -0.25); block(6.0, 3.0, 0.75, 0.75, -0.5, 1.2);
    for (const [x, z, r, c] of [[-1.35, 4.62, 0.42, [PETALS[1]!, PETALS[0]!]], [3.15, 4.62, 0.36, [PETALS[4]!, PETALS[2]!]], [4.35, 4.78, 0.46, [PETALS[3]!, PETALS[0]!]]] as [number, number, number, string[]][]) { yard.ivy.push(...tub(k, s, x, -0.04, z, r, c).map((p) => ({ ...p, c: out(p.c) }))); block(x, z, r * 0.9, r * 0.9, -0.5, 0.6); }

    // Green things on the roof and at its feet.
    const grow = (at: (u: number, v: number) => V3, across: number, up: number, n: number, vs: [number, number], hide?: (p: V3) => boolean) => {
      for (let i = 0; i < n; i++) {
        const u = k.r(0.04, 0.96), v = k.r(vs[0], vs[1]), r = k.r(0.35, 0.8);
        if (hide?.(at(u, v))) continue;
        const { top, out: n0 } = creep(k, at, u, v, r / across, (r * 0.75) / up, r * 0.2, k.r() < 0.5 ? '#7a9434' : MOSS), spot = add(top, n0, -0.04);
        if (k.r() < 0.5) leaf(add(spot, n0, 0.06), r * 0.42, 0.6);
        if (k.r() < 0.65) flowers(s, spot[0], spot[1], spot[2], r * 0.45, many(6, 3), [PETALS[0]!, PETALS[4]!, PETALS[1]!], 0.26); else tuft(s, spot[0], spot[1], spot[2], 0.34, 9);
      }
    };
    grow(hallSlope(-1), 9, 7, many(12, 5), [0.45, 0.86], (p) => p[1] < wingRoof(p[0], p[2]) + 0.15); grow(hallSlope(1), 9, 7, many(14, 5), [0.03, 0.86]);
    grow(wingSlope(true), 8, 6, many(20, 6), [0.03, 0.88], (p) => intoHall(p) || Math.abs(p[0] - DX) < 1.3); grow(wingSlope(false), 8, 4.6, many(8, 3), [0.1, 0.95], intoHall);
    for (let i = 0; i < 15; i++) { const u = 0.02 + i * 0.052, p = wingSlope(true)(u, 0.02); if (intoHall(p)) continue; leaf([p[0], p[1] + 0.06, p[2] - 0.1], k.r(0.22, 0.36)); if (k.r() < 0.42) leaf([p[0], p[1] - k.r(0.12, 0.3), p[2] + 0.03], k.r(0.13, 0.21), 1.4); if (k.r() < 0.55) flowers(s, p[0], p[1] + 0.1, p[2] - 0.1, 0.25, 4, [PETALS[1]!, PETALS[0]!], 0.24); }
    for (let i = 0; i < 9; i++) leaf([5.2 + k.r(0, 0.25), 0.5 + i * 0.42, 1.55 - i * 0.18 + k.r(-0.3, 0.3)], k.r(0.28, 0.45), 1);
    for (const [x, z] of ([[-1.0, 4.2], [5.1, 4.2], [-5.6, 4.1], [-6.1, 3.7], [5.55, 1.2], [5.6, -3.4], [3.4, -4.4], [0.4, -4.4], [-3, -4], [-6.0, -3.9], [6.9, -0.9], [6.9, -2.1]] as const).slice(0, many(12, 6))) { skirt(k, s, x, 0, z, 0.3, 1.3); if (k.r() < 0.6) fronds(s, x + 0.2, 0, z + 0.25, k.r(0.4, 0.65), 7, k.r() < 0.6); }
  });
}

/** Old Plonk's rough drafts. One of them never got its head. */
function plonk(k: Kit, x: number, y: number, z: number, h: number, yaw: number, draft = false): void {
  k.at(x, y, z, yaw, () => {
    const c = mix3(WORN, GROOVE, 0.25), egg = (p: V3, r: V3, tint = c) => stone(k, p, r, { color: tint, moss: 0, round: 0.85 });
    egg([0, h * 0.33, 0], [h * 0.27, h * 0.33, h * 0.25]); slat(k, [0, h * 0.1, -h * 0.2], [0, h * 0.06, -h * 0.75], [0, 1, 0], h * 0.3, h * 0.07, tone(c, 0.8), { nib: h * 0.08 });
    if (draft) { chew(k, [0, h * 0.58, 0], [1, 0, 0], [0, 0, 1], [0, 1, 0], h * 0.18, h * 0.17, h * 0.2, false, 0.6); return; }
    egg([0, h * 0.8, h * 0.05], [h * 0.23, h * 0.21, h * 0.22]); egg([0, h * 0.75, h * 0.25], [h * 0.12, h * 0.09, h * 0.09], FRESH);
    for (const q of [-1, 1]) egg([q * h * 0.17, h * 0.98, 0], [h * 0.06, h * 0.06, h * 0.04]);
  });
}
function gear(k: Kit, r: number, teeth: number): void {
  const n = low ? 10 : 18, wood = patch(k, ['#b58e60', '#a07a52'], [r * 9, 0, 0]);
  sweep(k, Array.from({ length: n + 1 }, (_, i) => { const a = (i / n) * TAU; return [Math.sin(a) * r * 0.82, Math.cos(a) * r * 0.82, 0] as V3; }), { r: 0.07, h: r * 0.13, color: wood });
  for (let i = 0; i < teeth; i++) { if (i === 2 || i === 3) continue; const a = (i / teeth) * TAU; timber(k, [Math.sin(a) * r * 0.86, Math.cos(a) * r * 0.86, 0], [Math.sin(a) * r * 1.0, Math.cos(a) * r * 1.0, 0], { r: 0.06, h: r * 0.1, b: 0.07, steps: 1, tip: 0.7 }); }
  for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI + 0.3; timber(k, [Math.sin(a) * r * 0.8, Math.cos(a) * r * 0.8, 0], [-Math.sin(a) * r * 0.8, -Math.cos(a) * r * 0.8, 0], { r: 0.05, h: 0.055, steps: 2, bow: 0 }); }
}
function toolWall(k: Kit, z: number): void {
  for (const y of [1.35, 2.5]) timber(k, [-5.3, y, z], [-2.5, y + 0.02, z], { r: 0.05, h: 0.04, a: 0.05, b: 0.05 });
  slat(k, [-5.2, 2.56, z + 0.12], [-2.5, 2.58, z + 0.12], [0, 1, 0], 0.34, 0.05, hex('#8d6a4a'), { nib: 0.06 });
  const steel = hex('#9ba0ab');
  for (let i = 0; i < 9; i += low ? 2 : 1) {
    const x = -5.1 + i * 0.29, y = 2.3, handle = patch(k, ['#b58e60', '#9c7046', '#785a3f'], [i * 3, 0, 0]);
    if (i % 4 === 0) { timber(k, [x, y, z + 0.08], [x, y - 0.5, z + 0.08], { r: 0.024, color: handle, steps: 1 }); timber(k, [x - 0.13, y - 0.02, z + 0.08], [x + 0.13, y - 0.02, z + 0.08], { r: 0.06, h: 0.065, color: '#654d39', steps: 1, a: 0.02, b: 0.02 }); }
    else if (i % 4 === 2) { { const F = new Facets(), n0: V3 = [0, 0, 1], v = [[-0.09, -0.08], [0.09, -0.08], [0.13, -0.72], [0.07, -0.72]].map(([a, b]) => F.vert([x + a!, y + b!, z + 0.07], n0, tone(steel, 1 + b! * 0.3))); F.quad(v[0]!, v[1]!, v[2]!, v[3]!); if (!low) for (let q = 0; q < 9; q++) { const t0 = q / 9, at = (g: number, s: number): V3 => [x + lerp(-0.09, 0.07, g) - s, y + lerp(-0.08, -0.72, g), z + 0.07]; F.tri(F.vert(at(t0, 0), n0, steel), F.vert(at(t0 + 0.11, 0), n0, steel), F.vert(at(t0 + 0.055, 0.022), n0, steel)); } F.into(k, { kind: 'brass' }); } timber(k, [x - 0.1, y - 0.03, z + 0.07], [x + 0.08, y - 0.06, z + 0.07], { r: 0.035, h: 0.05, color: handle, steps: 1 }); }
    else { timber(k, [x, y, z + 0.07], [x, y - 0.2, z + 0.07], { r: 0.026, color: handle, steps: 1 }); slat(k, [x, y - 0.2, z + 0.07], [x, y - 0.48, z + 0.07], [0, 0, 1], 0.055 + (i % 3) * 0.02, 0.016, steel, { kind: 'brass' }); }
  }
  k.tube(Array.from({ length: 25 }, (_, i): V3 => { const a = i * 0.78; return [-2.75 + Math.sin(a) * (0.17 + i * 0.001), 1.95 + Math.cos(a) * 0.2, z + 0.05 + i * 0.004]; }), 0.018, { color: ROPE, kind: 'cloth' }, 5);
}
function grindstone(k: Kit, s: Soft, x: number, y: number, z: number, yaw: number): void {
  frame(k, s, x, y, z, yaw, () => {
    for (const q of [-1, 1]) for (const t of [-1, 1]) timber(k, [t * 0.36, 0, q * 0.17], [t * 0.05, 0.72, q * 0.15], { r: 0.05, h: 0.06, steps: 2, b: 0.05 });
    const n = low ? 10 : 18, wheel = tone(hex(RIVER[2]!), 1.05);
    sheet(k, n, 5, (u, v) => { const a = u * TAU, [r, w] = [[0, -0.075], [0.36, -0.075], [0.385, -0.05], [0.385, 0.05], [0.36, 0.075], [0, 0.075]][Math.round(v * 5)] as [number, number]; return [Math.sin(a) * r, 0.74 + Math.cos(a) * r, w]; }, { color: wheel, wrap: true, look: { kind: 'stone' }, face: [0, 1, 0] });
    timber(k, [0, 0.74, -0.24], [0, 0.74, 0.32], { r: 0.03, steps: 1 }); timber(k, [0, 0.74, 0.32], [0.16, 0.56, 0.32], { r: 0.024, steps: 1 }); timber(k, [0.16, 0.56, 0.3], [0.16, 0.56, 0.48], { r: 0.03, steps: 1, b: 0.03 });
    skirt(k, s, 0, 0, 0, 0.42);
  });
}

// ---------------------------------------------------------------- shade

/** Soft shade baked into the colours: tucked under, behind or close to the ground goes darker and cooler. */
function* settle(geo: BufferGeometry, cell: number, floor: (x: number, z: number) => number): Generator<void, BufferGeometry> {
  geo.computeBoundingBox();
  const { min, max } = geo.boundingBox!, P = geo.getAttribute('position').array, N = geo.getAttribute('normal').array, C = geo.getAttribute('color').array as Float32Array, S = geo.getAttribute('aSurf').array, I = geo.index!.array;
  const nx = Math.ceil((max.x - min.x) / cell) + 1, ny = Math.ceil((max.y - min.y) / cell) + 1, nz = Math.ceil((max.z - min.z) / cell) + 1, grid = new Uint8Array(nx * ny * nz), ground = new Float32Array(nx * nz);
  for (let j = 0; j < nz; j++) { if (j % 8 === 7) yield; for (let i = 0; i < nx; i++) ground[j * nx + i] = floor(min.x + i * cell, min.z + j * cell); }
  yield;
  for (let t = 0; t < I.length; t += 3) {
    if (t % 6000 === 5997) yield;
    const [a, b, c] = [I[t]! * 3, I[t + 1]! * 3, I[t + 2]! * 3];
    if (S[(a / 3) * 4] === Kind.glow) continue;
    const long = Math.max(Math.hypot(P[a]! - P[b]!, P[a + 1]! - P[b + 1]!, P[a + 2]! - P[b + 2]!), Math.hypot(P[a]! - P[c]!, P[a + 1]! - P[c + 1]!, P[a + 2]! - P[c + 2]!)), n = Math.max(1, Math.ceil(long / (cell * 0.8)));
    for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) {
      const u = i / n, v = j / n, w = 1 - u - v;
      const x = P[a]! * w + P[b]! * u + P[c]! * v, y = P[a + 1]! * w + P[b + 1]! * u + P[c + 1]! * v, z = P[a + 2]! * w + P[b + 2]! * u + P[c + 2]! * v;
      grid[Math.floor((x - min.x) / cell) + nx * (Math.floor((y - min.y) / cell) + ny * Math.floor((z - min.z) / cell))] = 1;
    }
  }
  const dirs: V3[] = Array.from({ length: 16 }, (_, i) => { const y = 1 - (2 * (i + 0.5)) / 16, a = i * 2.39996, r = Math.sqrt(1 - y * y); return [Math.cos(a) * r, y, Math.sin(a) * r]; }), steps = [1.1, 2.1, 3.3, 4.8, 6.8];
  for (let v = 0; v < P.length / 3; v++) {
    if (v % 1000 === 999) yield;
    if (S[v * 4] === Kind.glow) continue;
    const px = P[v * 3]! + N[v * 3]! * cell * 1.15 - min.x, py = P[v * 3 + 1]! + N[v * 3 + 1]! * cell * 1.15 - min.y, pz = P[v * 3 + 2]! + N[v * 3 + 2]! * cell * 1.15 - min.z;
    let open = 0, total = 0;
    for (const d of dirs) {
      const w = d[0] * N[v * 3]! + d[1] * N[v * 3 + 1]! + d[2] * N[v * 3 + 2]!;
      if (w < 0.08) continue;
      total += w;
      let free = 1;
      for (const q of steps) {
        const x = Math.floor((px + d[0] * cell * q) / cell), y = Math.floor((py + d[1] * cell * q) / cell), z = Math.floor((pz + d[2] * cell * q) / cell);
        if (x < 0 || z < 0 || x >= nx || z >= nz) break;
        if (py + min.y + d[1] * cell * q < ground[z * nx + x]!) { free = 0.35 + q * 0.06; break; }
        if (y >= 0 && y < ny && grid[x + nx * (y + ny * z)]) { free = q * 0.1; break; }
      }
      open += w * free;
    }
    const lit = smoothstep(0.04, 0.8, open / total);
    C[v * 3]! *= lerp(0.36, 1.05, lit); C[v * 3 + 1]! *= lerp(0.33, 1.03, lit); C[v * 3 + 2]! *= lerp(0.42, 1, lit);
  }
  return geo;
}


// ---------------------------------------------------------------- the square

function pondDistance(x: number, z: number): number {
  const k = Math.hypot(x / POND.b, z / POND.a);
  return k < 0.01 ? -POND.b : (k * (k - 1)) / Math.hypot(x / POND.b ** 2, z / POND.a ** 2);
}
const DOORSTEP = from(PLACES.workshop.x, 0, PLACES.workshop.z, PLACES.workshop.yaw)([-0.4, 0, 6.6]);
const YARDS: [number, number, number][] = [[DOORSTEP[0], DOORSTEP[2], 4.6], [PLACES.fire.x, PLACES.fire.z, 4.2]];
const LANES: [number, number, number, number, number][] = [[-9, 7, -13.4, 10.8, 1.0], [-4, 9, -6.6, 10.8, 1.0], [2.6, 12.5, 4.9, 15.2, 1.0], [8.5, -2.6, 11.6, -4.9, 0.95], [-1.6, -11, 1.4, -14.6, 1.3], [-9.6, 0.4, -5, 0.4, 1.8]];
/** 0 to 1: how much a spot belongs to the paved square. */
export function squareAt(x: number, z: number): number {
  const pond = pondDistance(x, z);
  if (pond < 1.95) return 0;
  const wob = (noise3(x * 0.3 + 7, z * 0.3, 3) - 0.5) * 2.4;
  let on = smoothstep(6.4, 4.2, pond + wob);
  for (const [cx, cz, r] of YARDS) on = Math.max(on, smoothstep(r * 1.15, r * 0.7, Math.hypot(x - cx, z - cz) + wob * 0.4));
  for (const [ax, az, bx, bz, half] of LANES) { const dx = bx - ax, dz = bz - az, t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)); on = Math.max(on, smoothstep(half * 1.3, half * 0.6, Math.hypot(x - ax - dx * t, z - az - dz * t) + wob * 0.12) * 0.9); }
  return on * smoothstep(2.9, 3.9, creekDistance(x, z));
}

type P2 = [number, number];
/** The part of a polygon on the near side of a line. */
function trim(poly: P2[], nx: number, nz: number, d: number): P2[] {
  const out: P2[] = [];
  poly.forEach((p, i) => {
    const q = poly[(i + 1) % poly.length]!, a = p[0] * nx + p[1] * nz - d, b = q[0] * nx + q[1] * nz - d;
    if (a <= 0) out.push(p);
    if (a * b < 0) { const t = a / (a - b); out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); }
  });
  return out;
}
/** Crazy paving: every flag is cut to fit its neighbours, worn on top, with moss in the joints. */
function pave(k: Kit, s: Soft): void {
  const step = some(1.0, 1.65), x0 = -21, z0 = -17, cols = Math.ceil(33 / step), rows = Math.ceil(35 / step), W = PLACES.workshop, spots: (P2 & { 2?: number })[] = [], keep: number[] = [];
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const x = x0 + (i + (j % 2) * 0.5 + k.r(-0.42, 0.42)) * step, z = z0 + (j + k.r(-0.42, 0.42)) * step, dx = x - W.x, dz = z - W.z, u = dx * Math.cos(W.yaw) - dz * Math.sin(W.yaw), v = dx * Math.sin(W.yaw) + dz * Math.cos(W.yaw), on = squareAt(x, z);
    spots.push([x, z]);
    const indoors = u > -7.1 && u < 6.9 && v > -4.4 && v < (Math.abs(u - 0.87) < 1.9 ? 5.1 : 4.4);
    keep.push(indoors || Math.hypot(x - PLACES.fire.x, z - PLACES.fire.z) < 1.35 || on < 0.3 + k.r(0, 0.45) ? 0 : on);
  }
  const f = new Facets();
  for (let j = 1; j < rows - 1; j++) for (let i = 1; i < cols - 1; i++) {
    const on = keep[j * cols + i]!, c = spots[j * cols + i]!;
    if (!on) continue;
    const b = step * 1.4, joint = lerp(0.11, 0.035, on) + k.r(0, 0.02);
    let poly: P2[] = [[-b, -b], [b, -b], [b, b], [-b, b]];
    for (let q = Math.max(0, j - 2); q <= Math.min(rows - 1, j + 2); q++) for (let p = Math.max(0, i - 2); p <= Math.min(cols - 1, i + 2); p++) {
      const o = spots[q * cols + p]!, dx = o[0] - c[0], dz = o[1] - c[1], l = Math.hypot(dx, dz);
      if (l > 0.01) poly = trim(poly, dx / l, dz / l, l / 2 - joint);
    }
    if (poly.length < 3) continue;
    // Corners rubbed off by feet.
    if (!low) poly = poly.flatMap((p, n) => { const q = poly[(n + 1) % poly.length]!; return [[lerp(p[0], q[0], 0.2), lerp(p[1], q[1], 0.2)], [lerp(p[0], q[0], 0.8), lerp(p[1], q[1], 0.8)]] as P2[]; });
    const y = groundHeight(c[0], c[1]), tip: V3 = unit([k.r(-0.05, 0.05), 1, k.r(-0.05, 0.05)]), base = tone(patch(k, RIVER, [c[0] * 1.7, 0, c[1] * 1.7], 3), lerp(0.6, 0.86, noise3(c[0] * 0.9, 4, c[1] * 0.9))), tall = 0.04 + k.r(0, 0.025);
    const lay = (p: P2, inset: number, h: number): V3 => { const x = p[0] * inset, z = p[1] * inset; return [c[0] + x, y + h - (x * tip[0] + z * tip[2]), c[1] + z]; };
    const middle = f.vert(lay([0, 0], 1, tall + 0.008), tip, tone(base, 1.12, 0.03)), top = poly.map((p) => f.vert(lay(p, 0.9, tall), unit(add(tip, [p[0], 0, p[1]], 0.22)), tone(base, k.r(0.96, 1.06), 0.02))), foot = poly.map((p) => f.vert(lay(p, 1, -0.02), unit([p[0], step * 0.45, p[1]]), tone(base, 0.55, -0.1)));
    top.forEach((a, n) => { const m = (n + 1) % top.length; f.tri(middle, a, top[m]!); f.quad(a, top[m]!, foot[m]!, foot[n]!); });
    if (k.r() < some(0.3, 0.1)) { const p = poly[0]!, g = 1.1; tuft(s, c[0] + p[0] * g, y - 0.01, c[1] + p[1] * g, k.r(0.09, 0.17), 5, '#86a03a'); }
    if (k.r() < 0.1) flowers(s, c[0] + poly[1]![0] * 1.08, y - 0.01, c[1] + poly[1]![1] * 1.08, 0.12, 3, [PETALS[0]!, PETALS[4]!], 0.12);
  }
  f.into(k, { kind: 'stone', moss: 0.3 });
}

/** Three makers, three ideas of a lantern post. All of them lean. */
function lanternPost(yard: Yard, x: number, z: number, yaw: number, kind: 'crook' | 'gallows' | 'stump', phase: number): void {
  const { solid: k, soft: s } = yard, y = groundHeight(x, z), out = from(x, y, z, yaw);
  yard.solids.push({ x, z, y0: y - 1, y1: y + 2.4, r: kind === 'stump' ? 0.3 : 0.16 });
  frame(k, s, x, y, z, yaw, () => {
    if (kind === 'crook') {
      sweep(k, curve([[0, -0.3, 0], [0.05, 1.0, 0.02], [-0.06, 2.1, 0], [0.06, 2.75, 0], [0.42, 3.08, 0.02], [0.82, 2.96, 0], [0.98, 2.66, 0]], low ? 1 : 2), { r: 0.115, taper: 0.55, bark: true, moss: 0.4, b: 0.09, color: '#756050' });
      timber(k, [-0.02, 1.95, 0], [-0.3, 2.3, 0.06], { r: 0.045, bark: true, b: 0.09, steps: 1 });
      yard.lamps.push(lampAt(out(hung(k, [0.94, 2.72, 0], 0.16, 1.15, phase)), 8, phase));
    } else if (kind === 'gallows') {
      timber(k, [0, -0.3, 0], [0.07, 2.95, 0.02], { r: 0.125, bow: 0.014, b: 0.2, moss: 0.25 });
      timber(k, [-0.86, 2.36, 0], [1.0, 2.6, 0], { r: 0.075, h: 0.085, a: 0.14, b: 0.14, bow: -0.02, moss: 0.4 });
      for (const q of [-1, 1]) sweep(k, curve([[q * 0.08, 1.75, 0], [q * 0.26, 2.15, 0], [q * 0.6, 2.46 + q * 0.07, 0]], 2), { r: 0.045 });
      hung(k, [-0.7, 2.32, 0], 0.1, 0.8, phase + 0.02); yard.lamps.push(lampAt(out(hung(k, [0.84, 2.5, 0], 0.2, 1.15, phase)), 8.5, phase));
      s.loose(2.3, 0.25, () => sheet(s.kit, 2, 4, (u, v) => [0.16 + u * 0.3, 2.42 - v * (0.75 - Math.abs(u - 0.5) * 0.3), 0.02], { color: INDIGO, look: { kind: 'cloth' }, tint: (c, _u, v) => (v > 0.9 ? hex(CREAM) : c) }));
    } else {
      timber(k, [0, -0.2, 0], [0.03, 0.92, 0], { r: 0.25, bark: true, b: 0.14, moss: 0.55, bow: 0, tip: 0.86 });
      lantern(k, 0.03, 1.86, 0, 1.4, phase);
      for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const) timber(k, [a * 0.2, 0.9, b * 0.2], [a * 0.24, 1.78, b * 0.24], { r: 0.026, bark: true, steps: 1 });
      for (const q of [-1, 1]) roof(k, { at: (u, v) => [q * 0.52 * (1 - v) + 0.03, 1.66 + 0.5 * swoop(v), (u - 0.5) * 0.95], across: 0.95, up: 0.72, moss: 0.8, small: 0.24 });
      yard.lamps.push(lampAt(out([0.03, 1.35, 0]), 7.5, phase));
    }
    skirt(k, s, 0, 0, 0, kind === 'stump' ? 0.3 : 0.15, 1.2);
    if (k.r() < 0.6) mushroom(k, 0.3, 0, 0.2, 0.16);
  });
}

/** A cart that brought logs in and never got emptied. */
function cart(yard: Yard, x: number, z: number, yaw: number): void {
  const { solid: k, soft: s } = yard, y = groundHeight(x, z);
  yard.solids.push({ x, z, y0: y - 1, y1: y + 1.4, r: 1.5, hw: 0.75, hd: 1.25, yaw });
  frame(k, s, x, y, z, yaw, () => {
    const n = low ? 8 : 14, R = 0.56, oak = '#785a3f';
    for (const q of [-1, 1]) {
      sweep(k, Array.from({ length: n + 1 }, (_, i) => { const a = (i / n) * TAU; return [q * 0.74, R + Math.cos(a) * R * 0.9, Math.sin(a) * R * 0.9] as V3; }), { r: 0.05, h: 0.05, square: true, color: oak });
      for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI + 0.2; timber(k, [q * 0.74, R + Math.cos(a) * R * 0.9, Math.sin(a) * R * 0.9], [q * 0.74, R - Math.cos(a) * R * 0.9, -Math.sin(a) * R * 0.9], { r: 0.03, bow: 0, steps: 1, color: '#8d6a4a' }); }
      timber(k, [q * 0.6, R, 0], [q * 0.88, R, 0], { r: 0.1, bark: true, a: 0.04, b: 0.04, steps: 1 });
      timber(k, [q * 0.5, 0.7, -1.15], [q * 0.4, 0.42, 2.0], { r: 0.055, h: 0.06, b: 0.1, a: 0.08 });
      for (const w of [-0.95, 0.75]) timber(k, [q * 0.56, 0.66, w], [q * 0.64, 1.28, w], { r: 0.045, b: 0.07, steps: 1 });
      timber(k, [q * 0.6, 1.02, -1.1], [q * 0.6, 1.0, 0.9], { r: 0.03, h: 0.07 });
    }
    timber(k, [-0.7, R, 0], [0.7, R, 0], { r: 0.05 });
    for (let i = 0; i < 6; i++) slat(k, [-0.62, 0.72, -0.95 + i * 0.34], [0.62, 0.72, -0.95 + i * 0.34], [0, 1, 0], 0.32, 0.05, patch(k, TIMBER, [i * 3, 0, 0]), { nib: 0.04 });
    woodpile(k, 0, 0.73, -0.1, 3, 1.9, 3, 0.17);
    k.tube(sag([-0.62, 1.05, 0.3], [0.62, 1.05, 0.3], -0.42, 8), 0.022, { color: ROPE, kind: 'cloth' }, 5, false);
    stone(k, [0, 0.16, 1.9], [0.5, 0.2, 0.2], { moss: 0.6 }); for (const q of [-0.7, 0.7]) skirt(k, s, q, 0, 0.1, 0.16, 1.1);
  });
}

/** Leaf boats, big enough for two if both breathe in. */
function leafBoat(k: Kit, long: number, color: string): void {
  sheet(k, low ? 4 : 8, low ? 7 : 14, (u, v) => { const t = v * 2 - 1, a = u * 2 - 1, full = Math.sin(Math.PI * v ** 0.8) ** 0.85, w = 0.27 * long * full * (Math.abs(a) > 0.9 ? 1 + 0.07 * (Math.round(v * 14) % 2 ? 1 : -1) : 1); return [a * w, 0.26 * long * Math.abs(a) ** 1.7 * full + 0.24 * long * Math.abs(t) ** 3, t * long * 0.52]; }, {
    color, look: { kind: 'leaf' }, tint: (c, u, v) => { const rib = Math.abs(u - 0.5); return rib < 0.07 ? tone(c, 1.7, 0.12) : tone(c, (Math.round(v * 14 - rib * 5) % 2 ? 1.1 : 0.84) * (0.72 + rib * 1.0), rib * 0.25); },
  });
  k.tube(curve([[0, 0.17 * long, -0.46 * long], [0, 0.32 * long, -0.58 * long], [0, 0.42 * long, -0.52 * long]], 3), 0.02, { color, kind: 'leaf' }, 4, false);
}
function boatRack(yard: Yard, x: number, z: number, yaw: number): void {
  const { solid: k, soft: s } = yard, y = groundHeight(x, z);
  yard.solids.push({ x, z, y0: y - 1, y1: y + 1.7, r: 1.8, hw: 1.75, hd: 0.45, yaw });
  frame(k, s, x, y, z, yaw, () => {
    for (const q of [-1.65, 0.05, 1.65]) { timber(k, [q, -0.2, -0.24], [q * 1.02, 1.72, -0.12], { r: 0.08, bark: true, b: 0.14, moss: 0.4 }); skirt(k, s, q, 0, -0.22, 0.12); }
    timber(k, [-1.95, 1.4, -0.06], [1.95, 1.46, -0.04], { r: 0.06, bark: true, a: 0.1, b: 0.1 }); timber(k, [-1.85, 0.3, 0.16], [1.85, 0.3, 0.18], { r: 0.065, bark: true, a: 0.1, b: 0.1 });
    ['#74923f', '#5c8450', '#b98a3e', '#8b9a45', '#567a4a'].forEach((c, i) => s.kit.at(-1.42 + i * 0.7 + (i > 2 ? 0.06 : 0), 0.98, 0.2, k.r(-0.12, 0.12), () => leafBoat(s.kit, 1.45, c), -1.36, k.r(-0.08, 0.08)));
    // Paddles, for those who will not simply use their tail.
    for (const q of [1.98, 2.12]) { timber(k, [q, 0.02, 0.2], [q - 0.1, 1.2, -0.02], { r: 0.022, steps: 1 }); slat(k, [q - 0.1, 1.16, -0.02], [q - 0.13, 1.6, -0.08], [0, 0, 1], 0.17, 0.03, hex('#b58e60'), { nib: 0.05 }); }
  });
}
function bench(yard: Yard, x: number, z: number, yaw: number): void {
  const { solid: k, soft: s } = yard, y = groundHeight(x, z);
  yard.solids.push({ x, z, y0: y - 1, y1: y + 0.95, r: 1, hw: 0.95, hd: 0.3, yaw });
  frame(k, s, x, y, z, yaw, () => {
    for (const q of [-0.62, 0.64]) { timber(k, [q, -0.1, 0], [q, 0.36, 0], { r: 0.15, bark: true, moss: 0.4, steps: 1, bow: 0 }); timber(k, [q, 0.3, -0.2], [q * 1.05, 0.98, -0.34], { r: 0.05, bark: true, b: 0.09 }); skirt(k, s, q, 0, 0, 0.17); }
    timber(k, [-1.0, 0.4, 0.02], [1.02, 0.41, 0], { r: 0.24, h: 0.07, a: 0.16, b: 0.16, color: '#a07a52', tip: 0.7, moss: 0.15 });
    timber(k, [-0.95, 0.74, -0.28], [0.95, 0.72, -0.28], { r: 0.035, h: 0.07, a: 0.08, b: 0.08, bow: -0.03 }); timber(k, [-0.9, 0.93, -0.33], [0.98, 0.95, -0.33], { r: 0.035, h: 0.08, a: 0.08, b: 0.08, bow: -0.03 });
    stone(k, [-0.55, 0.51, 0], [0.19, 0.07, 0.17], { color: hex(INDIGO), moss: 0, round: 0.7 });
  });
}

function setSquare(yard: Yard): void {
  const { solid: k, soft: s } = yard;
  pave(k, s);
  lanternPost(yard, -9.3, -1.2, -Math.PI / 2, 'crook', 0.5); lanternPost(yard, -8.6, -4.9, 0.9, 'gallows', 0.52); lanternPost(yard, -5.4, -10.4, 1.9, 'stump', 0.46); lanternPost(yard, 7.3, -4.4, 2.6, 'crook', 0.6); lanternPost(yard, -9.4, 11.8, 0.3, 'gallows', 0.62); lanternPost(yard, 3.0, 14.9, -0.3, 'stump', 0.64);
  cart(yard, -12.2, -6.9, 0.65); boatRack(yard, -8.2, -8.6, 0.72); bench(yard, -7.0, -2.7, 1.35); bench(yard, 6.6, 1.0 - 1.4, -1.5);
  const heap = (x: number, z: number, yaw: number, fn: () => void, r = 0.8) => { const y = groundHeight(x, z); yard.solids.push({ x, z, y0: y - 1, y1: y + 1, r }); frame(k, s, x, y, z, yaw, fn); };
  heap(-10.6, -2.9, 0.4, () => { barrel(k, 0, -0.03, 0, 0.36, 0.86); barrel(k, 0.7, -0.03, 0.25, 0.3, 0.7, true); crate(k, -0.62, -0.03, 0.3, 0.58, 0.3); crate(k, -0.55, 0.45, 0.26, 0.42, -0.3); for (const [x, z] of [[-0.6, 0.3], [0, 0], [0.7, 0.25]] as const) skirt(k, s, x, 0, z, 0.33); });
  heap(8.7, -1.0, -0.6, () => { crate(k, 0, -0.03, 0, 0.66, 0.2); barrel(k, 0.72, -0.03, -0.1, 0.33, 0.8); for (const x of [0, 0.72]) skirt(k, s, x, 0, 0, 0.36); });
  for (const [x, z, r, c] of [[-6.6, 5.6, 0.4, [PETALS[3]!, PETALS[0]!]], [-6.9, -4.3, 0.44, [PETALS[1]!, PETALS[4]!]], [5.6, -7.9, 0.4, [PETALS[2]!, PETALS[0]!]]] as [number, number, number, string[]][]) heap(x, z, 0, () => { yard.ivy.push(...tub(k, s, 0, -0.03, 0, r, c).map((p) => ({ ...p, c: from(x, groundHeight(x, z), z, 0)(p.c) }))); skirt(k, s, 0, 0, 0, r * 0.85); }, r);
  for (const [x, z, n] of [[-10.9, -2.2, 3], [-7.1, 6.3, 4], [-13.7, 7.2, 5], [7.6, -7.4, 4], [-9.0, 10.6, 3], [4.3, 15.6, 3]] as const) for (let i = 0; i < (low ? 2 : n); i++) { const px = x + k.r(-0.35, 0.35), pz = z + k.r(-0.35, 0.35); mushroom(k, px, groundHeight(px, pz), pz, k.r(0.12, 0.34), ['#c0713a', '#d99a4a', '#a9502f'][i % 3]!); }
}

// ---------------------------------------------------------------- the fire

const FIRE_PHASE = 0.47;
function layFire(yard: Yard): { at: V3; seats: Seat[] } {
  const { solid: k, soft: s } = yard, F = PLACES.fire, y = groundHeight(F.x, F.z), seats: Seat[] = [];
  yard.solids.push({ x: F.x, z: F.z, y0: y - 1, y1: y + 2, r: F.r });
  frame(k, s, F.x, y, F.z, 0, () => {
    const n = 13;
    for (let i = 0; i < n; i++) { const a = (i / n) * TAU + k.r(-0.06, 0.06), q = k.r(0.17, 0.25); stone(k, [Math.sin(a) * 0.95, q * 0.45, Math.cos(a) * 0.95], [q * 1.15, q * 0.85, q], { yaw: a, moss: 0.3 }); if (i % 3 === 0) stone(k, [Math.sin(a + 0.2) * 1.25, 0.06, Math.cos(a + 0.2) * 1.25], [0.12, 0.09, 0.1], { moss: 0.6, fine: 6 }); }
    sheet(k, 12, 2, (u, v) => { const a = u * TAU, r = 0.86 * (1 - v); return [Math.sin(a) * r, 0.05 + v * 0.13, Math.cos(a) * r]; }, { color: '#2a211f', wrap: true, face: [0, 1, 0], look: { kind: 'stone' } });
    sheet(k, 10, 2, (u, v) => { const a = u * TAU, r = 0.5 * (1 - v) * k.r(0.85, 1.1); return [Math.sin(a) * r, 0.13 + v * 0.1, Math.cos(a) * r]; }, { color: '#ff6a1e', wrap: true, face: [0, 1, 0], look: { kind: 'glow', glow: 2.2, phase: FIRE_PHASE } });
    for (let i = 0; i < 7; i++) { const a = (i / 7) * TAU + 0.3, top = k.r(-0.1, 0.1); timber(k, [Math.sin(a) * 0.62, 0.1, Math.cos(a) * 0.62], [Math.sin(a + 2.8) * 0.1 + top, 0.62 + k.r(-0.08, 0.1), Math.cos(a + 2.8) * 0.1], { r: k.r(0.06, 0.085), bark: true, a: 0.09, color: i % 3 ? '#3d2c25' : '#5c4334', steps: 2 }); }
    // The kettle, always nearly boiling.
    for (let i = 0; i < 3; i++) { const a = (i / 3) * TAU + 0.5; timber(k, [Math.sin(a) * 1.02, 0.02, Math.cos(a) * 1.02], [-Math.sin(a) * 0.13, 2.28, -Math.cos(a) * 0.13], { r: 0.045, bark: true, b: 0.1, steps: 3, color: '#6a5446' }); }
    k.tube(Array.from({ length: 13 }, (_, i): V3 => { const a = i * 1.1; return [Math.sin(a) * 0.07, 2.04 + (i % 4) * 0.025, Math.cos(a) * 0.07]; }), 0.02, { color: ROPE, kind: 'cloth' }, 5);
    k.tube([[0, 2.05, 0], [0, 1.52, 0]], 0.012, { color: IRON, kind: 'brass' }, 4, false);
    k.turned([[0, 0.98], [0.14, 0.98], [0.25, 1.06], [0.28, 1.17], [0.22, 1.29], [0.13, 1.34], [0.14, 1.36], [0.05, 1.41], [0.045, 1.45], [0, 1.47]], { color: '#4a4650', kind: 'brass' }, low ? 9 : 16);
    k.tube(curve([[-0.23, 1.27, 0], [-0.19, 1.5, 0], [0, 1.56, 0], [0.19, 1.5, 0], [0.23, 1.27, 0]], 3), 0.014, { color: IRON, kind: 'brass' }, 5, false); k.tube(curve([[0.24, 1.12, 0], [0.38, 1.18, 0], [0.45, 1.34, 0]], 3), (t) => 0.045 - 0.02 * t, { color: '#4a4650', kind: 'brass' }, 7, false);
    // Three logs for two, two stumps for one: eight round the fire.
    for (const [a, R] of [[0.05, 2.5], [2.45, 2.55], [-1.4, 2.6]] as const) {
      const X = Math.sin(a) * R, Z = Math.cos(a) * R;
      k.at(X, 0, Z, a, () => {
        timber(k, [-0.98, 0.25, 0], [0.98, 0.26, k.r(-0.05, 0.05)], { r: 0.24, h: 0.22, bark: true, a: 0.2, b: 0.2, moss: 0.35, bow: 0, color: '#756050' });
        slat(k, [-0.86, 0.46, 0], [0.86, 0.47, 0], [0, 1, 0], 0.34, 0.05, tone(hex('#b58e60'), 1.02), { nib: 0.07 });
        for (const q of [-0.7, 0.7]) for (const t of [-0.24, 0.24]) stone(k, [q, 0.05, t], [0.12, 0.1, 0.1], { moss: 0.7, fine: 6 });
        if (a < 0) stone(k, [0.4, 0.54, 0], [0.2, 0.07, 0.17], { color: hex(INDIGO), moss: 0, round: 0.7 }); if (a > 2) stone(k, [-0.42, 0.54, 0], [0.2, 0.07, 0.17], { color: hex(CREAM), moss: 0, round: 0.7 });
      });
      s.frame(X, 0, Z, a, () => { for (const q of [-1.1, -0.5, 0.2, 0.9]) tuft(s, q, -0.02, -0.28, k.r(0.16, 0.3)); });
      yard.solids.push({ x: F.x + X, z: F.z + Z, y0: y - 1, y1: y + 0.5, r: 1, hw: 1.0, hd: 0.22, yaw: a });
      for (const q of [-0.45, 0.45]) seats.push({ at: [F.x + X + Math.cos(a) * q, y + 0.5, F.z + Z - Math.sin(a) * q], yaw: a + Math.PI });
    }
    for (const a of [1.25, -2.65]) { const X = Math.sin(a) * 2.45, Z = Math.cos(a) * 2.45; timber(k, [X, -0.1, Z], [X, 0.38, Z], { r: 0.27, bark: true, bow: 0, steps: 2, moss: 0.3, color: '#756050', b: 0.07, tip: 0.84 }); skirt(k, s, X, 0, Z, 0.28); yard.solids.push({ x: F.x + X, z: F.z + Z, y0: y - 1, y1: y + 0.45, r: 0.27 }); seats.push({ at: [F.x + X, y + 0.45, F.z + Z], yaw: a + Math.PI }); }
    for (const [x, z] of [[0.72, 2.06], [-2.05, 1.0]] as const) { k.turned([[0, 0], [0.055, 0], [0.06, 0.12], [0.045, 0.12], [0.04, 0.03], [0, 0.03]], { color: x > 0 ? INDIGO : CREAM, kind: 'skin' }, 9, x, 0.02, z); }
    woodpile(k, 1.95, -0.04, -2.55, 3, 0.8, 2, 0.1);
  });
  return { at: [F.x, y, F.z], seats };
}

// ---------------------------------------------------------------- the sign, the perch, the wish tree, the bridge

const SIGN = { w: 1.9, h: 0.95, y: 1.5 };
function raiseSign(yard: Yard): V3 {
  const { solid: k, soft: s } = yard, S = PLACES.sign, out = from(S.x, 0, S.z, S.yaw);
  frame(k, s, S.x, 0, S.z, S.yaw, () => {
    for (const q of [-1, 1]) { timber(k, [q * 0.72, -1.2, -0.2], [q * 0.78, 2.28 + q * 0.06, -0.19], { r: 0.115, bark: true, b: 0.24, moss: 0.4, color: '#6a5446' }); k.tube(Array.from({ length: 15 }, (_, i): V3 => [q * 0.76 + Math.sin(i * 1.2) * 0.15, 2.06 + (i % 5) * 0.028, -0.19 + Math.cos(i * 1.2) * 0.15]), 0.02, { color: ROPE, kind: 'cloth' }, 5); }
    // One thick slab, gnawed all the way round.
    const hw = SIGN.w / 2, hh = SIGN.h / 2, th = 0.075, loop: P2[] = [], n = low ? 5 : 9, m = low ? 3 : 5;
    const edge = (ax: number, ay: number, bx: number, by: number, c: number) => { for (let i = 0; i < c; i++) loop.push([lerp(ax, bx, i / c), lerp(ay, by, i / c)]); };
    edge(-hw, hh, hw, hh, n * 2); edge(hw, hh, hw, -hh, m * 2); edge(hw, -hh, -hw, -hh, n * 2); edge(-hw, -hh, -hw, hh, m * 2);
    const f = new Facets(), seed = k.r(0, 99);
    const ring = (i: number, r: number, sink: number): V3 => { const p = loop[(i + loop.length) % loop.length]!, l = Math.hypot(p[0] / hw, p[1] / hh), grow = 0.115 * (0.7 + 0.7 * noise3((i % loop.length) * 1.9 + seed, 0, 0)) * Math.sin(r * Math.PI) - sink, nx = p[0] / hw / l, ny = p[1] / hh / l; return [p[0] + Math.sign(p[0]) * Math.max(0, Math.abs(nx) - 0.35) * grow * 1.5, SIGN.y + p[1] + Math.sign(p[1]) * Math.max(0, Math.abs(ny) - 0.35) * grow * 1.5, lerp(th, -th, r)]; };
    for (let i = 0; i < loop.length; i += 2) for (let r = 0; r < 2; r++) {
      const q = [0, 1, 2].map((a) => [0, 1, 2].map((b) => ring(i + b + (r ? 1 : 0), (r + a / 2) / 2, a === 1 && b === 1 ? 0.035 : 0)));
      const lit = k.r(0.9, 1.08), mid = loop[(i + 1) % loop.length]!, outward = unit([mid[0] / hw, mid[1] / hh, r ? -0.5 : 0.5]);
      const v = q.map((row, a) => row.map((p, b) => { let nn = unit(cross(sub(row[Math.min(2, b + 1)]!, row[Math.max(0, b - 1)]!), sub(q[Math.min(2, a + 1)]![b]!, q[Math.max(0, a - 1)]![b]!))); if (dot(nn, outward) < 0) nn = tone(nn, -1); const odd = (a === 1 ? 0 : 1) + (b === 1 ? 0 : 1); return f.vert(p, nn, tone(odd === 0 ? FRESH : odd === 1 ? mix3(WORN, FRESH, 0.35) : mix3(GROOVE, WORN, 0.3), lit), a * 0.1, b * 0.1 + i); }));
      for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) f.quad(v[a]![b]!, v[a]![b + 1]!, v[a + 1]![b + 1]!, v[a + 1]![b]!);
    }
    f.into(k, { kind: 'wood' });
    for (const q of [1, -1]) sheet(k, 8, 4, (u, v) => [(u - 0.5) * SIGN.w, SIGN.y + (v - 0.5) * SIGN.h, q * th], { color: '#694c37', face: [0, 0, q], across: true, look: { kind: 'wood' }, tint: (c, u, v) => tone(c, 0.9 + 0.22 * noise3(u * 2, v * 9, 4)) });
    // Its own small roof, and a lantern to read by.
    for (const q of [-0.78, 0.8]) k.tube([[q, 2.24, 0.02], [q * 1.02, SIGN.y + 0.46, 0.02]], 0.022, { color: ROPE, kind: 'cloth' }, 5, false);
    timber(k, [-1.32, 2.24, -0.02], [1.36, 2.36, -0.02], { r: 0.075, h: 0.07, a: 0.14, b: 0.14, moss: 0.4 });
    for (const q of [-1, 1]) roof(k, { at: (u, v) => [(u - 0.5) * 2.9, 2.28 + u * 0.1 + 0.3 * swoop(v), q * 0.42 * (1 - v) - 0.08], across: 2.9, up: 0.5, moss: 0.95, small: 0.26 });
    timber(k, [1.22, 2.24, -0.1], [1.28, 2.3, 0.62], { r: 0.045, b: 0.09, steps: 2 }); yard.lamps.push(lampAt(out(hung(k, [1.27, 2.26, 0.54], 0.08, 0.85, 0.66)), 6, 0.66));
    for (const [x, z, q] of [[-1.0, 0.1, 0.34], [-1.35, -0.2, 0.26], [1.05, 0.05, 0.36], [1.4, 0.3, 0.24], [-0.6, 0.35, 0.2], [0.7, -0.4, 0.28]] as const) stone(k, [x, groundHeight(out([x, 0, z])[0], out([x, 0, z])[2]) + q * 0.35, z], [q * 1.2, q * 0.85, q], { moss: 0.8, yaw: k.r(0, 6) });
    for (const x of [-1.25, -0.8]) tuft(s, x, -0.35, 0.3, 0.4, 9);
  });
  yard.solids.push({ x: S.x, z: S.z, y0: -2, y1: 2.6, r: 1.2, hw: 1.15, hd: 0.16, yaw: S.yaw });
  return out([0, SIGN.y, 0.079]);
}

/** A caddis at home: a tube of pebbles and twigs with somebody small asleep inside. */
function sleeper(k: Kit, p: V3, s: number, lit: boolean): void {
  k.tube([p, [p[0], p[1] - 0.09, p[2]]], 0.006, { color: ROPE, kind: 'cloth' }, 3, false);
  const y = p[1] - 0.09 - s * 0.5, girth = (v: number) => s * lerp(0.13, 0.25, v ** 0.7);
  sheet(k, 8, 4, (u, v) => { const a = u * TAU, r = girth(1 - v) * 0.95; return [p[0] + Math.sin(a) * r, y + s * (v - 0.5), p[2] + Math.cos(a) * r]; }, { color: '#b39468', wrap: true, look: { kind: 'stone' }, tint: (c, _u, v) => tone(c, 1.15 - 0.35 * v) });
  for (let i = 0; i < many(16, 3); i++) { const a = i * 2.4, v = (i + 0.5) / many(16, 3), r = girth(v), q = s * k.r(0.055, 0.085); stone(k, [p[0] + Math.sin(a) * r, y + s * (0.48 - v * 0.96), p[2] + Math.cos(a) * r], [q, q * 0.8, q * 0.6], { yaw: a, moss: 0.1, fine: 5, color: tone(hex(['#c9b896', '#a59e91', '#d9a45c', '#7f93b5', '#b5a78e', '#c98a5a'][i % 6]!), k.r(0.9, 1.2)) }); }
  for (let i = 0; i < 3; i++) { const a = i * 2.1 + 0.4; timber(k, [p[0] + Math.sin(a) * s * 0.15, y + s * 0.55, p[2] + Math.cos(a) * s * 0.15], [p[0] + Math.sin(a + 0.3) * s * 0.26, y - s * 0.5, p[2] + Math.cos(a + 0.3) * s * 0.26], { r: s * 0.03, bark: true, steps: 1, color: '#6a5446', plain: true }); }
  if (lit) for (const a of [0.6, 2.7, 4.7]) bead(k, [p[0] + Math.sin(a) * s * 0.2, y - s * 0.12, p[2] + Math.cos(a) * s * 0.2], s * 0.055, AMBER, { kind: 'glow', glow: 3.5, phase: 0.63 }, 7);
  if (lit) sheet(k, 8, 2, (u, v) => { const a = u * TAU, r = girth(1) * 0.8 * (1 - v); return [p[0] + Math.sin(a) * r, y - s * (0.47 + 0.1 * v), p[2] + Math.cos(a) * r]; }, { color: AMBER, wrap: true, face: [0, -1, 0], look: { kind: 'glow', glow: 3, phase: 0.63 } });
}
function raisePerch(yard: Yard): void {
  const { solid: k, soft: s } = yard, P = PLACES.perch, y = groundHeight(P.x, P.z), yaw = 2.5, out = from(P.x, y, P.z, yaw);
  yard.solids.push({ x: P.x, z: P.z, y0: y - 1, y1: y + 2, r: 0.26 });
  frame(k, s, P.x, y, P.z, yaw, () => {
    sweep(k, curve([[0, -0.3, 0], [0.03, 0.6, 0.02], [-0.04, 1.3, 0], [0.02, 1.85, 0.03]], low ? 1 : 3), { r: 0.145, taper: 0.25, bark: true, moss: 0.5, b: 0.18, color: '#756050' });
    // Each hook is a twig somebody bent while it was green.
    const hook = (a: number, h: number, long: number): V3 => { const q: V3 = [Math.sin(a), 0, Math.cos(a)], at = (r: number, d: number): V3 => [q[0] * r, h + d, q[2] * r]; k.tube(curve([at(0.08, 0), at(long * 0.6, 0.02), at(long, 0.1), at(long * 1.06, 0.2)], 2), (t) => 0.026 - 0.012 * t, { color: '#8a7360', kind: 'bark' }, 5); return at(long * 0.86, 0.05); };
    ([[0.2, 1.42, 0.36, 2], [1.15, 1.22, 0.32, 0], [-0.85, 1.3, 0.34, 1], [2.3, 1.45, 0.3, 0], [-1.9, 1.5, 0.34, 1], [0.5, 0.86, 0.3, 0], [-0.35, 0.95, 0.28, 0], [3.0, 1.1, 0.3, 1]] as const).forEach(([a, h, long, who]) => { const p = hook(a, h, long); if (who) sleeper(k, p, 0.31, who === 2); });
    sweep(k, curve([[0, 1.72, 0.02], [0.1, 2.1, 0.08], [0.36, 2.22, 0.2], [0.5, 2.05, 0.3]], 2), { r: 0.04, bark: true, taper: 0.4, b: 0.05 }); yard.lamps.push(lampAt(out(hung(k, [0.48, 2.08, 0.29], 0.06, 0.72, 0.62)), 5.5, 0.62));
    for (const q of [-1, 1]) roof(k, { at: (u, v) => [q * 0.3 * (1 - v), 1.92 + 0.24 * v, (u - 0.5) * 0.6 + 0.02], across: 0.6, up: 0.4, moss: 1, small: 0.18 });
    skirt(k, s, 0, 0, 0, 0.22, 1.6); fronds(s, 0.42, 0, 0.1, 0.42, 7, true); for (const [x, z, h] of [[-0.35, 0.25, 0.2], [-0.45, 0.12, 0.13], [0.28, 0.4, 0.15]] as const) mushroom(k, x, 0, z, h, '#d99a4a');
  });
}

const TAGS = 40;
/** An old blossom tree with two trunks that grew round each other. Returns where tags can hang. */
function growWishTree(yard: Yard, blossom: Puff[]): V3[] {
  const { solid: k, soft: s } = yard, T = PLACES.wishTree, y = groundHeight(T.x, T.z), out = from(T.x, y, T.z, 0), hooks: V3[] = [];
  yard.solids.push({ x: T.x, z: T.z, y0: y - 1, y1: y + 3, r: 0.5 });
  frame(k, s, T.x, y, T.z, 0, () => {
    const bark = { color: '#7d6358', kind: 'bark' as const, moss: 0.5 };
    moss(k, 0, 0.02, 0, 2.3, 0.3); moss(k, 0.7, 0.05, 0.5, 1.3, 0.34, '#7a9434');
    for (const side of [0, Math.PI]) {
      const line = Array.from({ length: 13 }, (_, i): V3 => { const t = i / 12, a = side + t * 4.4, r = 0.3 * (1 - t * 0.35) + 0.25 * (1 - t) ** 4; return [Math.sin(a) * r + t * 0.25, -0.2 + t * 2.75, Math.cos(a) * r + 0.1 * Math.sin(t * 5)]; });
      k.tube(line, (t, a) => (0.27 - 0.1 * t + 0.22 * (1 - t) ** 6) * (1 + 0.12 * Math.sin(a * 4 + t * 5)), bark, low ? 8 : 11);
    }
    for (let i = 0; i < (low ? 4 : 7); i++) { const a = i * 0.9 + 0.3; k.tube(curve([[Math.sin(a) * 0.3, 0.42, Math.cos(a) * 0.3], [Math.sin(a) * 0.75, 0.3, Math.cos(a) * 0.75], [Math.sin(a + 0.2) * 1.4, 0.16, Math.cos(a + 0.2) * 1.4]], 3), (t) => 0.13 * (1 - t * 0.8), bark, 7); }
    const limbs: V3[][] = ([[0.05, 1.9, 3.75], [1.05, 2.2, 3.45], [2.0, 2.0, 3.9], [2.95, 2.1, 3.4], [-2.35, 2.25, 3.75], [-1.5, 2.3, 3.3], [-0.7, 2.1, 3.65]] as const).map(([a, r, h]) => curve([[0.24, 2.35, 0], [Math.sin(a) * r * 0.45 + 0.1, lerp(2.35, h, 0.65), Math.cos(a) * r * 0.45], [Math.sin(a + 0.15) * r, h, Math.cos(a + 0.15) * r], [Math.sin(a + 0.1) * r * 1.35, h - 0.22, Math.cos(a + 0.1) * r * 1.35]], 4));
    for (const l of limbs) k.tube(l, (t) => 0.15 * (1 - t * 0.78), bark, 7);
    k.tube(curve([[0.24, 2.3, 0], [0.15, 3.3, 0.1], [-0.2, 4.4, 0]], 4), (t) => 0.18 * (1 - t * 0.7), bark, 7);
    for (let i = 0; i < TAGS; i++) { const l = limbs[i % 7]!, q = clamp(0.5 + 0.5 * ((i * 0.618) % 1) + k.r(-0.05, 0.05)) * (l.length - 1), a = Math.min(l.length - 2, Math.floor(q)); hooks.push(out(mix3(l[a]!, l[a + 1]!, q - a))); }
    const heads: [number, number, number, number][] = [[0, 4.9, 0, 1.5], [1.5, 4.4, 0.7, 1.25], [-1.5, 4.5, 0.5, 1.2], [0.5, 4.2, 1.75, 1.2], [-0.3, 4.4, -1.6, 1.25], [1.9, 3.95, -1.2, 0.95], [-2.3, 3.95, -0.9, 0.9], [2.55, 3.85, 0.6, 0.8], [-1.3, 3.95, 2.0, 0.9], [0.25, 3.75, 2.6, 0.7], [-2.7, 3.8, 0.7, 0.7], [0.7, 3.8, -2.6, 0.75], [0.1, 5.9, 0.2, 0.8]];
    for (const [x, h, z, r] of heads) blossom.push({ c: out([x, h, z]), r, squash: 0.72 });
    for (let i = 0; i < many(16, 3); i++) { const a = k.r(0, TAU), r = k.r(0.9, 1.9), h = 0.3 * (1 - (r / 2.35) ** 2) + 0.03; if (i % 3) tuft(s, Math.sin(a) * r, h, Math.cos(a) * r, k.r(0.1, 0.2), 5, '#8fa83c'); else flowers(s, Math.sin(a) * r, h, Math.cos(a) * r, 0.16, 3, [PETALS[0]!, PETALS[4]!], 0.13); }
    // Fallen petals, and a stump with blank tags for the next wish.
    s.loose(0, 0, () => { for (let i = 0; i < many(60, 8); i++) { const a = k.r(0, TAU), r = Math.sqrt(k.r()) * 3.6, x = Math.sin(a) * r, z = Math.cos(a) * r, f = new Facets(), q = k.r(0.03, 0.055), h = 0.05 + 0.3 * Math.max(0, 1 - (r / 2.1) ** 2), c = tone(hex(PETALS[1]!), k.r(0.95, 1.25)), n: V3 = [0, 1, 0], b = k.r(0, 6); f.tri(f.vert([x + Math.sin(b) * q, h, z + Math.cos(b) * q], n, c), f.vert([x + Math.sin(b + 2.1) * q, h, z + Math.cos(b + 2.1) * q], n, c), f.vert([x + Math.sin(b + 4.2) * q, h + 0.01, z + Math.cos(b + 4.2) * q], n, c)); f.into(s.kit, LEAFY); } });
    const sx = -2.0, sz = 1.75; timber(k, [sx, -0.1, sz], [sx, 0.58, sz], { r: 0.26, bark: true, bow: 0, moss: 0.5, steps: 2, b: 0.05, tip: 0.86 }); 
    for (let i = 0; i < 4; i++) k.at(sx - 0.04 + i * 0.012, 0.645 + i * 0.012, sz, 0.3 + i * 0.22, () => k.board(0, 0, 0, 0.16, 0.01, 0.26, { color: CREAM, kind: 'cloth' })); timber(k, [sx + 0.1, 0.65, sz + 0.12], [sx + 0.17, 0.66, sz - 0.12], { r: 0.012, steps: 1, color: INDIGO, b: 0.03 }); skirt(k, s, sx, 0, sz, 0.27, 1.4); yard.solids.push({ x: T.x + sx, z: T.z + sz, y0: y - 1, y1: y + 0.62, r: 0.28 });
    yard.lamps.push(lampAt(out(hung(k, [-1.52, 3.2, 1.35], 0.5, 0.95, 0.72)), 7.5, 0.72)); hung(k, [1.75, 3.3, 0.95], 0.35, 0.7, 0.75);
    timber(k, [1.35, 0.1, 1.55], [0.75, 2.75, 0.62], { r: 0.035, bark: true, b: 0.06 }); timber(k, [1.72, 0.1, 1.3], [1.12, 2.75, 0.36], { r: 0.035, bark: true, b: 0.06 }); for (let i = 1; i < 8; i++) { const t = i / 8; timber(k, [lerp(1.3, 0.72, t), lerp(0.1, 2.75, t), lerp(1.58, 0.65, t)], [lerp(1.77, 1.15, t), lerp(0.1, 2.75, t) + 0.02, lerp(1.27, 0.33, t)], { r: 0.024, steps: 1, a: 0.03, b: 0.03 }); }
    for (let i = 0; i < 11; i++) { const a = i * 0.571 + 0.2; stone(k, [Math.sin(a) * 2.45, 0.06, Math.cos(a) * 2.45], [k.r(0.16, 0.3), k.r(0.12, 0.18), k.r(0.15, 0.22)], { yaw: a, moss: 0.8 }); if (i % 2) flowers(s, Math.sin(a) * 2.1, 0.06, Math.cos(a) * 2.1, 0.3, 5, [PETALS[0]!, PETALS[3]!], 0.24); else tuft(s, Math.sin(a) * 2.6, 0, Math.cos(a) * 2.6, 0.26); }
  });
  return hooks;
}
/** Paper wishes on threads. Every tag costs the same, so showing fewer is only drawing less. */
function paperTags(hooks: V3[]): Soft {
  const s = new Soft(61), k = s.kit;
  hooks.forEach((p, i) => {
    const drop = k.r(0.35, 0.95), w = k.r(0.17, 0.22), h = w * 1.65, yaw = k.r(0, TAU), c = Math.cos(yaw), q = Math.sin(yaw), y = p[1] - drop, paper = tone(hex([CREAM, CREAM, '#f3c9b4', '#c9d0ea', '#f1dc9a'][i % 5]!), k.r(0.95, 1.1)), at = (a: number, b: number, d = 0): V3 => [p[0] + a * c + d * q, y - b, p[2] - a * q + d * c], curl = k.r(-0.05, 0.05);
    s.loose(p[1], 0.24, () => {
      const f = new Facets(), n: V3 = [q, 0.15, c], thread = hex(['#b5454a', INDIGO][i % 2]!);
      f.quad(f.vert([p[0] - 0.006, p[1], p[2]], n, thread), f.vert([p[0] + 0.006, p[1], p[2]], n, thread), f.vert(at(0.006, 0), n, thread), f.vert(at(-0.006, 0), n, thread));
      const grid = [0, 0.5, 1].map((v) => [-0.5, 0.5].map((u) => f.vert(at(u * w * (v === 0 ? 0.55 : 1), v * h, Math.sin(v * 3) * curl), n, tone(paper, 1 - v * 0.08))));
      for (let r = 0; r < 2; r++) f.quad(grid[r]![0]!, grid[r]![1]!, grid[r + 1]![1]!, grid[r + 1]![0]!);
      for (let r = 0; r < 3; r++) { const v = 0.32 + r * 0.2, l = 0.32 - (r === 2 ? 0.14 : 0), d = Math.sin(v * 3) * curl + 0.006, ink = hex('#5a5f86'); f.quad(f.vert(at(-0.32 * w, v * h, d), n, ink), f.vert(at(l * w, v * h + 0.004, d), n, ink), f.vert(at(l * w, v * h + 0.016, d), n, ink), f.vert(at(-0.32 * w, v * h + 0.012, d), n, ink)); }
      f.into(k, { kind: 'cloth' });
    });
  });
  return s;
}

function raiseBridge(yard: Yard): void {
  const { solid: k, soft: s } = yard, B = PLACES.footbridge, half = 4.5, out = from(B.x, 0, B.z, B.yaw), foot = (q: number) => { const p = out([q * half, 0, 0]); return groundHeight(p[0], p[2]); }, west = foot(-1), east = foot(1);
  const top = (x: number) => { const t = x / half; return lerp(west, east, (t + 1) / 2) + 0.05 + 1.12 * (1 - Math.abs(t) ** 2.3) + 0.05 * Math.sin(x * 1.7); }, sway = (x: number) => 0.14 * Math.sin(x * 0.55 + 0.4);
  yard.decks.push({ kind: 'ribbon', width: 1.9, points: Array.from({ length: 13 }, (_, i) => { const x = lerp(-half - 0.3, half + 0.3, i / 12); return out([x, x < -half ? west : x > half ? east : top(x), sway(x)]); }) });
  for (const q of [-1, 1]) { const p = out([0, 0, q * 1.08]); yard.solids.push({ x: p[0], z: p[2], y0: -2, y1: 2.1, r: 4, hw: half - 0.15, hd: 0.07, yaw: B.yaw }); }
  frame(k, s, B.x, 0, B.z, B.yaw, () => {
    const n = many(33, 17);
    for (let i = 0; i < n; i++) { const x = lerp(-half, half, (i + 0.5) / n), y = top(x), c = i === 21 ? tone(mix3(FRESH, WORN, 0.6), 1) : patch(k, [...TIMBER, '#a3937c', '#b58e60'], [x * 2.4, 0, 0]), z = sway(x), turn = k.r(-0.025, 0.025), w = ((half * 2) / n) * 0.97; slat(k, [x - turn, y - 0.03 + k.r(-0.012, 0.012), z - 1.0 - k.r(0, 0.12)], [x + turn, y - 0.03, z + 1.0 + k.r(0, 0.12)], unit([-(top(x + 0.1) - top(x - 0.1)) / 0.2, 1, 0]), w, 0.075, c, { nib: 0.1, moss: i === 21 ? 0 : 0.3 }); }
    for (const q of [-1, 1]) {
      const line = (from: number, to: number, count: number, h: number, z: number) => Array.from({ length: count }, (_, i): V3 => { const x = lerp(from, to, i / (count - 1)); return [x, top(x) + h, sway(x) + q * z]; });
      sweep(k, [[-half - 0.2, -1.1, q * 0.72], ...line(-3.9, 3.9, 8, -0.24, 0.72), [half + 0.2, -1.1, q * 0.72]], { r: 0.13, h: 0.15, bark: true, moss: 0.6, color: '#6a5446' });
      const posts = low ? [-4.3, -2.2, -0.1, 2.1, 4.35] : [-4.3, -2.75, -1.2, 0.35, 1.9, 3.3, 4.35];
      posts.forEach((x, i) => { const y = top(x), z = sway(x) + q * 1.08; timber(k, [x, y - 0.5, z], [x + k.r(-0.06, 0.06), y + 0.92 + k.r(-0.05, 0.12), z + q * k.r(0, 0.08)], { r: 0.085, bark: true, b: 0.15, moss: 0.35, steps: 2, color: i % 3 ? '#756050' : '#8a7360' }); if (!low) k.tube(Array.from({ length: 9 }, (_, j): V3 => [x + Math.sin(j * 1.4) * 0.1, y + 0.68 + j * 0.016, z + q * 0.03 + Math.cos(j * 1.4) * 0.1]), 0.018, { color: ROPE, kind: 'cloth' }, 4, false); });
      // The rail is a run of bent branches. One is newer than the rest and everybody knows who made it.
      for (let i = 0; i < posts.length - 1; i++) { const a = posts[i]!, b = posts[i + 1]!, fresh = q > 0 && i === 2; sweep(k, (low ? [0, 0.5, 1] : [0, 0.25, 0.5, 0.75, 1]).map((t): V3 => { const x = lerp(a - 0.12, b + 0.12, t); return [x, top(x) + 0.72 - 0.05 * Math.sin(t * Math.PI) + (i % 2) * 0.03, sway(x) + q * 1.1]; }), { r: 0.052, bark: !fresh, color: fresh ? tone(WORN, 0.95) : undefined, moss: fresh ? 0 : 0.45, a: 0.08, b: 0.08 }); if (i % 2 === (q > 0 ? 0 : 1)) k.tube(sag([a, top(a) + 0.34, sway(a) + q * 1.08], [b, top(b) + 0.34, sway(b) + q * 1.08], 0.1, 6), 0.024, { color: ROPE, kind: 'cloth' }, 5, false); }
      for (const x of [-1.55, 1.6]) timber(k, [x * 1.2, -1.7, q * 1.05], [x * 0.92, top(x) - 0.2, q * 0.55], { r: 0.105, bark: true, moss: 0.3, steps: 2, color: '#584a3f' });
      for (const x of [-4.55, 4.55]) for (const [dx, dz, r] of [[0, 0.35, 0.42], [Math.sign(x) * -0.55, 0.5, 0.34], [Math.sign(x) * 0.35, 0.75, 0.24]] as const) { const p: V3 = [x + dx, 0, q * (1.0 + dz)], w = out(p); stone(k, [p[0], groundHeight(w[0], w[2]) + r * 0.3, p[2]], [r * 1.15, r * 0.85, r], { moss: 0.85, yaw: k.r(0, 6) }); }
      for (let i = 0; i < 7; i++) { const x = k.r(-4.1, 4.1); moss(k, x, top(x) - 0.01, sway(x) + q * k.r(0.72, 0.98), k.r(0.13, 0.3), 0.06); if (k.r() < 0.6) tuft(s, x + 0.1, top(x), sway(x) + q * 0.95, 0.16); }
      for (const x of [-4.9, 4.95]) { fronds(s, x, x < 0 ? west : east, q * 1.75, 0.6, 7, q > 0); flowers(s, x + 0.4, x < 0 ? west : east, q * 1.6, 0.4, 7, q > 0 ? [PETALS[0]!, PETALS[4]!] : [PETALS[3]!, PETALS[1]!], 0.34); }
      for (const x of [-3.5, -3.1, 2.6]) yard.ivy.push({ c: out([x, top(x) + 0.7 - (x < -3.3 ? 0.3 : 0), q * 1.18]), r: k.r(0.2, 0.32), squash: 0.9 });
    }
    for (const x of [-1.55, 1.6]) timber(k, [x, top(x) - 0.42, -1.25], [x, top(x) - 0.4, 1.3], { r: 0.09, bark: true, a: 0.14, b: 0.14, moss: 0.5 });
    // Knots of cloth from people who met here.
    for (const [x, q, c] of [[-0.4, 1, INDIGO], [-0.15, 1, CREAM], [0.75, -1, '#d98a3c'], [0.95, -1, INDIGO], [1.2, -1, CREAM]] as const) s.loose(top(x) + 0.7, 0.4, () => sheet(s.kit, 1, 3, (u, v) => [x + (u - 0.5) * 0.08 + v * 0.05, top(x) + 0.76 - v * 0.46, sway(x) + q * 1.17 + v * 0.03 * q], { color: c, look: { kind: 'cloth' } }));
  });
  for (const [x, z, yaw] of [[-4.75, 1.45, 0.3], [4.8, -1.5, 2.6]] as const) { const p = out([x, 0, z]); lanternPost(yard, p[0], p[2], yaw + B.yaw, 'crook', x < 0 ? 0.68 : 0.74); }
}

// ---------------------------------------------------------------- the two elders

interface ElderPlan { x: number; z: number; yaw: number; seed: number; spine: [number, number, number, number][]; roots: number; limbs: [angle: number, from: number, reach: number, rise: number, r: number][] }
const facingPond = (x: number, z: number) => Math.atan2(-x, -z);
const ELDERS: Record<'west' | 'east', ElderPlan> = {
  west: { ...PLACES.westElder, yaw: facingPond(PLACES.westElder.x, PLACES.westElder.z), seed: 5, roots: 8, spine: [[0, -1, 0, 3.0], [0.1, 1.8, 0, 2.15], [-0.25, 6, 0.1, 1.62], [0.25, 10.6, -0.15, 1.35], [0.5, 16.2, 0, 0.6]], limbs: [[0.7, 9.6, 5.2, 4.4, 0.62], [-0.9, 10.2, 5.4, 4.6, 0.66], [2.3, 9.8, 4.6, 4.8, 0.6], [-2.4, 10.8, 4.6, 4.2, 0.56], [0.05, 12.4, 3.2, 4.4, 0.45]] },
  east: { ...PLACES.eastElder, yaw: facingPond(PLACES.eastElder.x, PLACES.eastElder.z), seed: 9, roots: 7, spine: [[0, -1, 0, 2.7], [-0.2, 1.8, 0.1, 1.9], [0.35, 5.2, 0, 1.45], [0.1, 9, 0.1, 1.2], [-0.4, 14.4, 0, 0.55]], limbs: [[1.0, 7.6, 4.4, 4.6, 0.58], [-1.15, 8.2, 4.8, 4.0, 0.58], [2.7, 8.6, 4.4, 4.4, 0.55], [-2.2, 9.6, 3.8, 3.8, 0.48], [0.2, 10.8, 2.8, 3.8, 0.4]] },
};
/** The living wood of an elder, before anybody moved in. Local frame, front to +z. No limb is thinner than `stout`, so a coarse mesh never drops one. */
function elderWood(which: 'west' | 'east', stout = 0): Sdf {
  const { spine, roots, limbs, seed } = ELDERS[which], parts: Sdf[] = [];
  for (let i = 1; i < spine.length; i++) { const a = spine[i - 1]!, b = spine[i]!; parts.push(limb([a[0], a[1], a[2]], [b[0], b[1], b[2]], a[3], b[3])); }
  for (let i = 0; i < roots; i++) { const a = 0.42 + (i / roots) * TAU + (noise3(i * 3.7, seed, 0) - 0.5) * 0.5, long = 4.2 + 1.6 * noise3(i * 5.1, seed, 4), c = Math.sin(a), d = Math.cos(a), c1 = Math.sin(a + 0.22), d1 = Math.cos(a + 0.22); parts.push(limb([c * 1.3, 1.9, d * 1.3], [c * long * 0.62, 0.25, d * long * 0.62], 0.85, 0.46), limb([c * long * 0.62, 0.25, d * long * 0.62], [c1 * long, -0.35, d1 * long], 0.46, 0.2)); }
  for (const [a, y, reach, rise, r] of limbs) { const c = Math.sin(a), d = Math.cos(a); parts.push(limb([c * 0.3, y, d * 0.3], [c * reach * 0.6, y + rise * 0.42, d * reach * 0.6], Math.max(stout, r), Math.max(stout, r * 0.72)), limb([c * reach * 0.6, y + rise * 0.42, d * reach * 0.6], [Math.sin(a + 0.2) * reach, y + rise, Math.cos(a + 0.2) * reach], Math.max(stout, r * 0.72), Math.max(stout * 0.8, r * 0.35))); }
  const wood = blend(0.85, ...parts), hollow = egg(0, 0.85, 2.55, 0.72, 1.15, 0.8);
  return (x, y, z) => {
    const d = wood(x, y, z);
    if (d > 1.2) return d;
    const a = Math.atan2(x, z), folds = 0.11 * Math.sin(a * 7 + y * 0.3 + seed) * smoothstep(9, 0.5, y) + 0.05 * Math.sin(a * 13 - y * 0.5);
    return smax(d - folds - (fbm(x * 0.8 + seed, y * 0.35, z * 0.8, 2) - 0.5) * 0.3, -hollow(x, y, z), 0.25);
  };
}
/** Heavy: worth baking ahead of time. */
export const ELDER_CELL = some(0.4, 0.86), HERON_CELL = some(0.036, 0.08);
export function sculptElder(which: 'west' | 'east', cell: number): BufferGeometry {
  const dark = hex('#4d4038'), mid = hex('#74604f'), light = hex('#9c8670');
  return meshSdf(elderWood(which, cell * 0.72), { min: [-6.6, -0.9, -6.6], max: [6.6, 19, 6.6], cell, shade: 1.1, surf: (_x, y) => [Kind.bark, y < 3 ? 0.75 : 0.35, 0, 0], color: (x, y, z) => { const a = Math.atan2(x, z), q = fbm(x * 0.7, y * 0.22, z * 0.7, 3) + 0.14 * Math.sin(a * 7 + y * 0.3 + ELDERS[which].seed); return tone(q < 0.5 ? mix3(dark, mid, clamp(q * 2)) : mix3(mid, light, clamp((q - 0.5) * 2.4)), 0.8 + 0.25 * smoothstep(0, 3, y)); } });
}
/** Distance from the middle of the trunk to its bark, looking out at an angle. */
function reachBark(f: Sdf, cx: number, cz: number, a: number, y: number): number { let r = 4.6; for (let i = 0; i < 24; i++) { const d = f(cx + Math.sin(a) * r, y, cz + Math.cos(a) * r); if (d < 0.02) break; r -= Math.max(0.04, d * 0.7); } return Math.max(0.2, r); }

interface House { x: number; z: number; y: number; r: number; tall: number; deck: number; roof: number; windows: number[]; w: number; phase: number; tiles?: boolean; /** Height of the limb it hangs from. Otherwise it is built round the trunk. */ hung?: number }
/** A round house grown round a trunk: staves, amber arches, a turf hat and a balcony with a rope rail. */
function treehouse(yard: Yard, out: (p: V3) => V3, f: Sdf, h: House): void {
  const { solid: k, soft: s } = yard, R = h.r + h.deck, ring = (a: number, r: number, y: number): V3 => [h.x + Math.sin(a) * r, h.y + y, h.z + Math.cos(a) * r], circle = (r: number, y: number, n = many(18, 12)) => Array.from({ length: n + 1 }, (_, i) => ring((i / n) * TAU, r, y));
  const staves = Math.round((TAU * h.r) / some(0.4, 1.05));
  for (let i = 0; i < staves; i++) { const a = (i / staves) * TAU; slat(k, ring(a, h.r + k.r(0, 0.03), 0), ring(a, h.r + k.r(0, 0.03), h.tall), [Math.sin(a), 0, Math.cos(a)], (TAU * h.r) / staves * 1.06, 0.08, tone(patch(k, TIMBER, ring(a, h.r * 2, 0), 5), 0.95)); }
  const planks = Math.round((TAU * R) / some(0.48, 1.25));
  if (h.deck > 0.3) for (let i = 0; i < planks; i++) { const a = (i / planks) * TAU + k.r(-0.01, 0.01); slat(k, ring(a, h.r - 0.05, -0.02), ring(a, R + k.r(-0.05, 0.1), -0.03), [0, 1, 0], (TAU * (R - h.deck * 0.35)) / planks * 0.96, 0.08, patch(k, TIMBER, ring(a, R, 0), 8), { nib: 0.09, moss: 0.25 }); }
  sweep(k, circle(R - 0.22, -0.16), { r: 0.08, h: 0.11, plain: true }); sweep(k, circle(h.r + 0.05, h.tall - 0.05), { r: 0.08, h: 0.1, plain: true }); if (!low) sweep(k, circle(h.r + 0.05, 0.38), { r: 0.05, h: 0.06, plain: true });
  if (h.hung) {
    sheet(k, many(18, 10), 4, (u, v) => { const a = u * TAU, r = (h.r + 0.1) * Math.cos((1 - v) * 1.45) ** 0.8; return ring(a, r, -1.15 * Math.sin((1 - v) * 1.45) ** 1.3 - 0.05); }, { color: TIMBER[1]!, wrap: true, look: { kind: 'wood', moss: 0.2 }, tint: (c, u, v) => tone(c, (Math.round(u * 18) % 2 ? 1.12 : 0.8) * (0.7 + 0.4 * v)) });
    timber(k, ring(0, 0, -1.1), ring(0, 0, -1.35), { r: 0.12, bark: true, b: 0.2, steps: 1, bow: 0 });
    for (const q of [-1, 1]) k.tube([ring(q * 1.57, 0.12, h.tall + 0.6), ring(q * 1.57, 0.2, h.hung - h.y)], 0.045, { color: ROPE, kind: 'cloth' }, 6, false);
  } else for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU + 0.2, inner = reachBark(f, h.x, h.z, a, h.y - 1.5) - 0.12; sweep(k, curve([ring(a, inner, -1.75), ring(a, lerp(inner, R, 0.42), -1.0), ring(a, R - 0.2, -0.24)], low ? 1 : 2), { r: 0.1, h: 0.12, moss: 0.3, plain: true }); }
  h.windows.forEach((a, i) => {
    k.at(...ring(a, h.r + 0.07, h.tall * 0.23), a, () => glass(k, h.w, h.tall * 0.62, 'arch', h.phase + i * 0.006, { bars: [2, 3], frame: 0.085, far: true }));
    const b = a + (h.windows[1]! - h.windows[0]!) / 2; if (i < h.windows.length - 1) timber(k, ring(b, h.r + 0.07, 0.02), ring(b, h.r + 0.07, h.tall), { r: 0.085 });
  });
  // The hat: a turf cone that sags between its rafters.
  const eave = h.roof, topR = h.hung ? 0.05 : h.r * 0.52, rise = h.roof * 0.62;
  const hat = (u: number, v: number): V3 => ring(u * TAU + Math.PI, lerp(eave, topR, v) + (1 - v) * 0.12 * Math.sin(u * TAU * 4 + h.phase * 40), h.tall - 0.28 + rise * swoop(v) + (1 - v) * 0.1 * Math.sin(u * TAU * 3 + 1));
  roof(k, { at: hat, across: TAU * eave * 0.72, up: Math.hypot(eave - topR, rise), moss: h.tiles ? 0.55 : 1, turf: !h.tiles, small: h.tiles && h.r < 1.4 ? 0.34 : undefined, round: true });
  const rafters = Math.round(eave * some(4.2, 2));
  for (let i = 0; i < rafters; i++) { const a = (i / rafters) * TAU + k.r(-0.08, 0.08); timber(k, ring(a, h.r - 0.1, h.tall + 0.02), ring(a, eave + k.r(-0.02, 0.14), h.tall - 0.34), { r: 0.05, h: 0.065, b: 0.09, steps: 1, bow: 0 }); }
  const lushness = Math.round(eave * some(7, 0.8));
  for (let i = 0; i < lushness; i++) {
    const u = k.r(), v = k.r() ** 1.5 * 0.85, r = k.r(0.3, 0.65), { top, out: n0 } = creep(k, hat, u, v, r / (TAU * eave), r / eave, r * 0.22, k.r() < 0.5 ? '#7a9434' : MOSS), p = add(top, n0, -0.03);
    if (k.r() < 0.55) flowers(s, p[0], p[1], p[2], r * 0.5, many(5, 2), [PETALS[0]!, PETALS[4]!, PETALS[3]!], 0.24); else tuft(s, p[0], p[1], p[2], 0.32, 7);
  }
  const drape = Math.round(eave * some(9, 5));
  for (let i = 0; i < drape; i++) { const p = hat(k.r(), 0.01); yard.ivy.push({ c: out(add(p, [0, k.r(-0.18, 0.04), 0])), r: k.r(0.2, 0.38), squash: k.r(0.7, 1.5) }); }
  if (h.deck > 0.8) {
    const n = Math.round(R * some(2.9, 1.8));
    let last: V3 | null = null, first: V3 | null = null;
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * TAU + 0.12, p = ring(a, R - 0.06, 0);
      if (i < n) timber(k, add(p, [0, -0.2, 0]), add(p, [Math.sin(a) * 0.04, 0.86 + k.r(-0.05, 0.1), Math.cos(a) * 0.04]), { r: 0.062, bark: true, b: 0.12, steps: 1, color: i % 3 ? '#756050' : '#8a7360' });
      if (last && i !== 2) for (const y of low ? [0.62] : [0.7, 0.36]) k.tube(sag(add(last, [0, y, 0]), add(i < n ? p : first!, [0, y, 0]), 0.1, low ? 2 : 4), 0.024, { color: ROPE, kind: 'cloth' }, low ? 3 : 4, false);
      first ??= p; last = p;
    }
    yard.decks.push({ kind: 'disc', x: out([h.x, 0, h.z])[0], y: out([0, h.y, 0])[1], z: out([h.x, 0, h.z])[2], r: R, hole: h.r });
    const w = out([h.x, h.y, h.z]); yard.solids.push({ x: w[0], z: w[2], y0: w[1], y1: w[1] + h.tall, r: h.r + 0.1 });
  }
}

function settleElder(yard: Yard, which: 'west' | 'east', crown: Puff[]): void {
  const { solid: k, soft: s } = yard, E = ELDERS[which], y = groundHeight(E.x, E.z), out = from(E.x, y, E.z, E.yaw), f = elderWood(which), base = which === 'west' ? 0.84 : 0.88;
  yard.solids.push({ x: E.x, z: E.z, y0: y - 1, y1: y + 5, r: 2.35 });
  frame(k, s, E.x, y, E.z, E.yaw, () => {
    k.add(ready(`elder-${which}`, () => sculptElder(which, ELDER_CELL)));
    // The door in the hollow between two roots.
    const z = 1.86;
    for (let i = 0; i < 5; i++) { const x = -0.44 + i * 0.22, top = 1.18 + Math.sqrt(Math.max(0, 0.3 - x * x)); slat(k, [x, 0.02, z], [x, top, z], [0, 0, 1], 0.215, 0.07, tone(hex('#9c7046'), k.r(0.85, 1.12))); }
    for (const q of [0.42, 1.1]) slat(k, [-0.48, q, z + 0.05], [0.48, q, z + 0.05], [0, 0, 1], 0.1, 0.04, hex(IRON), { kind: 'brass' }); stone(k, [0.34, 0.82, z + 0.09], [0.035, 0.035, 0.035], { color: hex('#e9a63a'), moss: 0, fine: 6 });
    const arch: V3[] = [[-0.62, -0.05, z + 0.1], [-0.62, 1.2, z + 0.1]]; for (let i = 1; i < 8; i++) { const a = Math.PI * (1 - i / 8); arch.push([Math.cos(a) * 0.62, 1.22 + Math.sin(a) * 0.62, z + 0.1]); } arch.push([0.62, 1.2, z + 0.1], [0.62, -0.05, z + 0.1]); sweep(k, arch, { r: 0.12, h: 0.14, color: '#a07a52', moss: 0.2 });
    k.at(0, 1.02, z + 0.045, 0, () => glass(k, 0.32, 0.32, 'round', base, { bars: [1, 1], frame: 0.04 }));
    for (const [d, w] of [[0.55, 0.9], [1.05, 1.15]] as const) timber(k, [-w, 0.04 - d * 0.05, z + d], [w, 0.03 - d * 0.05, z + d], { r: 0.2, h: 0.09, a: 0.12, b: 0.12, moss: 0.45, bow: 0, tip: 0.75 });
    yard.lamps.push(lampAt(out(hung(k, [0.95, 2.05, z + 0.75], 0.12, 1, base)), 7, base)); timber(k, [0.7, 1.75, z - 0.2], [1.0, 2.1, z + 0.85], { r: 0.05, bark: true, b: 0.09 });
    // Round windows where knots fell out.
    for (const [a, h, w] of which === 'west' ? [[-0.75, 3.1, 0.66], [0.9, 2.5, 0.56], [0.35, 11.4, 0.6]] : [[0.65, 2.7, 0.62], [-1.0, 2.2, 0.5]]) { const r = reachBark(f, 0, 0, a!, h! + w! / 2); k.at(Math.sin(a!) * (r + 0.02), h!, Math.cos(a!) * (r + 0.02), a!, () => glass(k, w!, w!, 'round', base + 0.03, { bars: [1, 1], frame: 0.09, far: true })); }
    if (which === 'west') {
      treehouse(yard, out, f, { x: -0.2, z: 0.1, y: 5.4, r: 2.45, tall: 2.35, deck: 1.35, roof: 3.75, windows: [-1.25, -0.625, 0, 0.625, 1.25], w: 0.92, phase: 0.86 });
      treehouse(yard, out, f, { x: -3.15, z: 2.5, y: 8.7, r: 0.98, tall: 1.6, deck: 0.22, roof: 1.6, windows: [-0.75, 0.1, 0.95], w: 0.6, phase: 0.92, tiles: true, hung: 12.4 });
    } else {
      treehouse(yard, out, f, { x: 0.3, z: 0, y: 4.1, r: 2.1, tall: 2.1, deck: 1.2, roof: 3.2, windows: [-1.0, -0.33, 0.33, 1.0], w: 0.82, phase: 0.89 });
      treehouse(yard, out, f, { x: 0.05, z: 0.1, y: 8.0, r: 1.65, tall: 1.75, deck: 0.45, roof: 2.45, windows: [-0.7, 0, 0.7], w: 0.68, phase: 0.94, tiles: true });
    }
    // Rope ladder, a little too short.
    const hangY = which === 'west' ? 5.4 : 4.1, la = which === 'west' ? 0.62 : -0.62, lr = which === 'west' ? 3.62 : 3.15, lx = (which === 'west' ? -0.2 : 0.3) + Math.sin(la) * lr, lz = Math.cos(la) * lr, sx = Math.cos(la) * 0.24, sz = -Math.sin(la) * 0.24, belly = (t: number) => 0.18 * Math.sin(t * Math.PI);
    for (const q of [-1, 1]) k.tube(Array.from({ length: 9 }, (_, i): V3 => { const t = i / 8; return [lx + q * sx + Math.sin(la) * belly(t), lerp(hangY, 0.45, t), lz + q * sz + Math.cos(la) * belly(t)]; }), 0.022, { color: ROPE, kind: 'cloth' }, 5, false);
    for (let h = 0.55; h < hangY - 0.2; h += 0.36) { const t = (hangY - h) / (hangY - 0.45), bx = lx + Math.sin(la) * belly(t), bz = lz + Math.cos(la) * belly(t); timber(k, [bx - sx * 1.35, h + k.r(-0.02, 0.02), bz - sz * 1.35], [bx + sx * 1.35, h + k.r(-0.02, 0.02), bz + sz * 1.35], { r: 0.03, bark: true, steps: 1 }); }
    const deckLamp = which === 'west' ? [[-0.95, 3.2], [0.95, 3.2]] : [[-0.7, 2.75], [1.25, 2.75]]; deckLamp.forEach(([a, r], i) => { const p: V3 = [Math.sin(a!) * r!, hangY + (which === 'west' ? 2.25 : 2.0), Math.cos(a!) * r!], q = hung(k, p, 0.18, 1.05, base + 0.04 + i * 0.02); if (!i) yard.lamps.push(lampAt(out([0, q[1], r! + 0.4]), 10, base + 0.04)); });
    for (let i = 0; i < many(9, 5); i++) { const a = i * 0.7 + 0.5; if (Math.abs(Math.sin(a / 2)) < 0.25) continue; const r = 3.1 + (i % 3) * 0.7, X = Math.sin(a) * r, Z = Math.cos(a) * r; if (i % 2) fronds(s, X, 0, Z, k.r(0.6, 0.95), 8, true); else { mushroom(k, X, 0, Z, k.r(0.2, 0.42), '#d99a4a'); mushroom(k, X + 0.25, 0, Z + 0.1, k.r(0.12, 0.2), '#c0713a'); } flowers(s, X * 1.1, 0, Z * 1.1, 0.5, many(8, 3), [PETALS[i % 5]!, PETALS[0]!], 0.34); }
  });
  const puffs: [number, number, number, number][] = which === 'west'
    ? [[0.4, 17.6, 0, 3.1], [3.6, 15.2, 3.2, 2.7], [-4.4, 15.4, 2.8, 2.7], [3.8, 15.6, -3.0, 2.6], [-3.6, 15.4, -3.4, 2.6], [0.2, 16.6, 3.6, 2.3], [0.2, 19.0, 0.6, 2.2], [5.6, 14.0, 1.2, 1.8], [-6.2, 14.2, 0.6, 1.9], [1.4, 14.0, 5.4, 1.5], [-2.6, 13.8, 5.0, 1.4], [6.2, 14.8, -1.6, 1.5], [-1.2, 15.0, -5.6, 1.9], [2.4, 18.0, -2.0, 1.9], [-2.2, 18.0, 1.6, 1.9], [-5.6, 12.9, 3.2, 1.1], [4.8, 12.9, 4.2, 1.1]]
    : [[-0.5, 15.6, 0, 2.8], [3.4, 13.4, 1.8, 2.4], [-4.2, 13.2, 2.2, 2.4], [1.8, 13.6, -3.6, 2.4], [-2.8, 14.0, -2.8, 2.2], [0.4, 14.6, 2.8, 2.0], [-0.4, 17.2, 0.4, 1.9], [4.9, 12.2, 0, 1.6], [-5.6, 12.0, 0.4, 1.7], [-1.8, 12.4, 4.2, 1.3], [2.6, 12.0, 3.8, 1.2], [4.0, 12.6, -2.6, 1.5], [1.6, 16.2, 1.2, 1.6], [-2.4, 16.0, -0.6, 1.6], [0.9, 13.0, 1.4, 1.7], [-1.7, 12.9, -0.6, 1.8], [1.2, 12.8, -1.5, 1.6]];
  for (const [x, h, z, r] of puffs) crown.push({ c: out([x, h, z]), r, squash: 0.74 });
}

/** Lamps on a line, lighting one after another like a held breath let go. */
function lampLine(k: Kit, a: V3, b: V3, drop: number, phase0: number, phase1: number): void {
  const long = size(sub(b, a)), n = Math.round(long / some(1.15, 1.9)), line = sag(a, b, drop, many(18, 9));
  k.tube(line, 0.018, { color: '#4a3a30', kind: 'cloth' }, low ? 3 : 4, false);
  for (let i = 1; i < n; i++) {
    const t = i / n, q = t * (line.length - 1), j = Math.min(line.length - 2, Math.floor(q)), p = mix3(line[j]!, line[j + 1]!, q - j), d = k.r(0.08, 0.22), g = k.r(0.85, 1.2);
    k.tube([p, add(p, [0, -d, 0])], 0.008, { color: '#4a3a30', kind: 'cloth' }, 3, false);
    if (!low) k.turned([[0, 0.02], [0.05 * g, 0], [0.045 * g, -0.03]], { color: '#4a2f1f', kind: 'wood' }, 6, p[0], p[1] - d, p[2]);
    k.turned(low ? [[0, -0.19 * g], [0.075 * g, -0.1 * g], [0, -0.02]] : [[0, -0.19 * g], [0.055 * g, -0.16 * g], [0.075 * g, -0.1 * g], [0.045 * g, -0.025]], { color: AMBER, kind: 'glow', glow: 4, phase: lerp(phase0, phase1, t) }, low ? 5 : 6, p[0], p[1] - d, p[2]);
  }
}

// ---------------------------------------------------------------- the steward

const FEATHER = { back: hex('#7487a3'), tip: hex('#3b4666'), pale: hex('#efe8da'), beak: hex('#d8923a') };
function heronShape() {
  const neck = curve([[0, 1.42, 0.08], [0, 1.56, 0.2], [0, 1.71, 0.215], [0, 1.86, 0.12], [0, 1.99, 0.11], [0, 2.07, 0.16]], 3), thick = (i: number) => { const v = i / (neck.length - 1); return 0.044 + 0.056 * (1 - v) ** 2.6 + 0.012 * v ** 6; };
  const throat = blend(0.03, ...neck.slice(1).map((p, i) => limb(neck[i]!, p, thick(i), thick(i + 1))));
  const trunk = blend(0.1, limb([0, 1.1, -0.1], [0, 1.4, 0.04], 0.175, 0.15), egg(0, 1.2, 0.03, 0.19, 0.2, 0.17), limb([0, 1.05, -0.2], [0, 0.9, -0.42], 0.09, 0.03), limb([0.03, 1.0, 0], [0.03, 0.84, 0], 0.085, 0.034), limb([-0.05, 1.0, 0.02], [-0.06, 0.86, 0.1], 0.07, 0.03));
  const wing = (q: number) => blend(0.04, egg(q * 0.19, 1.23, -0.08, 0.06, 0.2, 0.2), limb([q * 0.18, 1.12, -0.18], [q * 0.1, 0.84, -0.5], 0.06, 0.012));
  const head = egg(0, 2.115, 0.18, 0.074, 0.074, 0.11), crest = blend(0.03, limb([0, 2.17, 0.15], [0, 2.14, -0.06], 0.03, 0.022), limb([0, 2.14, -0.06], [0, 1.98, -0.3], 0.022, 0.004));
  const left = wing(-1), right = wing(1), wings: Sdf = (x, y, z) => Math.min(left(x, y, z), right(x, y, z));
  return { trunk, wings, crest, whole: blend(0.025, blend(0.07, trunk, throat), left, right, blend(0.035, head, crest)) };
}
/** Bramble, who has measured everything in town at least twice. Local frame, feet on her ledgers. */
export function sculptHeron(cell: number): BufferGeometry {
  const { wings, crest, whole } = heronShape();
  return meshSdf(whole, {
    min: [-0.34, 0.78, -0.6], max: [0.34, 2.28, 0.42], cell, shade: 0.12,
    surf: () => [Kind.fur, 0, 0, 0],
    color: (x, y, z) => {
      if (y > 1.98) return crest(x, y, z) < 0.014 || (Math.abs(x) > 0.03 && y > 2.1 && z < 0.2) ? FEATHER.tip : FEATHER.pale;
      if (wings(x, y, z) < 0.012) return mix3(mix3(FEATHER.back, tone(FEATHER.back, 1.35), (Math.sin(y * 46 + z * 20) * 0.5 + 0.5) * 0.6), FEATHER.tip, smoothstep(-0.18, -0.36, z));
      if (y > 1.2 && y < 1.46 && z > 0.06) return hex(CREAM);
      if (y > 1.4) return mix3(FEATHER.pale, FEATHER.back, smoothstep(0.03, -0.05, z - 0.12 + Math.abs(x) * -0.4));
      return tone(FEATHER.back, y < 1.0 ? 1.2 : 1);
    },
  });
}
const JOINTS: Bone3[] = [
  { name: 'stand', parent: -1, head: [0, 0, 0], tail: [0, 0.6, 0], radius: 0.05 }, { name: 'body', parent: 0, head: [0, 1.0, 0], tail: [0, 1.36, 0.02], radius: 0.17 }, { name: 'low neck', parent: 1, head: [0, 1.5, 0.12], tail: [0, 1.68, 0.2], radius: 0.05 },
  { name: 'high neck', parent: 2, head: [0, 1.76, 0.19], tail: [0, 1.96, 0.13], radius: 0.05 }, { name: 'head', parent: 3, head: [0, 2.04, 0.15], tail: [0, 2.06, 0.6], radius: 0.07 }, { name: 'lids', parent: 4, head: [0, 2.125, 0.228], tail: [0, 2.6, 2], radius: 0.001 },
];
interface Steward { mesh: SkinnedMesh; tick(dt: number, t: number): void; look(at: V3 | null): void }
function hatchSteward(yard: Yard): Steward {
  const P = PLACES.steward, y = groundHeight(P.x, P.z), k = new LeanKit(71), spans: [number, number, number][] = [], stand = 0.4;
  const on = (bone: number, fn: () => void) => { const a = k.size; fn(); spans.push([a, k.size, bone]); };
  const body = ready('heron', () => sculptHeron(HERON_CELL)), { trunk: chest, wings: flank } = heronShape();
  addWeights(body, JOINTS.slice(0, 5));
  k.add(body);
  const smooth = k.size, leg = { color: '#a8763f', kind: 'skin' as const }, brass = { color: '#d9a441', kind: 'brass' as const };
  on(0, () => {
    k.tube(curve([[0.03, stand + 0.02, 0.01], [0.035, stand + 0.27, -0.02], [0.03, 0.9, 0]], 4), (t) => 0.017 + 0.008 * Math.abs(Math.sin(t * 3.1)) + (Math.abs(t - 0.5) < 0.12 ? 0.008 : 0), leg, 7);
    for (const a of [-0.6, 0, 0.6, Math.PI]) k.tube(curve([[0.03, stand + 0.05, 0.01], [0.03 + Math.sin(a) * 0.07, stand + 0.03, 0.01 + Math.cos(a) * 0.07], [0.03 + Math.sin(a) * 0.15, stand + 0.012, 0.01 + Math.cos(a) * 0.15]], 2), (t) => 0.014 - 0.008 * t, leg, 5);
  });
  on(1, () => {
    k.tube(curve([[-0.06, 0.9, 0.09], [-0.07, 0.68, 0.17], [-0.06, 0.72, 0.2], [-0.045, 0.86, 0.17]], 3), 0.014, leg, 6); for (const a of [-0.4, 0, 0.4]) k.tube([[-0.045, 0.86, 0.17], [-0.045 + Math.sin(a) * 0.06, 0.93, 0.18 + Math.cos(a) * 0.03]], 0.008, leg, 5);
    // The waistcoat, cut to her and piped in cream.
    const fit = (a: number, h: number, ease = 0.013): V3 => { let r = 0.5; for (let i = 0; i < 14; i++) r -= chest(Math.sin(a) * r, h, Math.cos(a) * r - 0.02) * 0.85; return [Math.sin(a) * (r + ease), h, Math.cos(a) * (r + ease) - 0.02]; };
    const collar = (a: number) => (Math.abs(a) < 0.62 ? lerp(1.24, 1.43, Math.abs(a) / 0.62) : 1.43 - 0.07 * smoothstep(0.7, 1.9, Math.abs(a))), hem = (a: number) => 1.03 - 0.055 * Math.exp(-(((Math.abs(a) - 0.3) / 0.22) ** 2)) + 0.05 * smoothstep(0.8, 1.7, Math.abs(a));
    sheet(k, many(20, 10), 8, (u, v) => { const a = lerp(-2, 2, u); return fit(a, lerp(hem(a), collar(a), v)); }, { color: INDIGO, face: [0, 0, 1], look: { kind: 'cloth' }, tint: (c, _u, v, p) => tone(c, (Math.abs(p[0]) < 0.006 ? 0.5 : 1.05) * (0.8 + 0.3 * v)) });
    for (const edge of [collar, hem]) k.tube(Array.from({ length: many(23, 12) }, (_, i) => { const a = lerp(-2, 2, i / (many(23, 12) - 1)); return fit(a, edge(a), 0.014); }), 0.0055, { color: CREAM, kind: 'cloth' }, low ? 3 : 4, false);
    for (const h of [1.05, 1.115, 1.18]) stone(k, fit(0.05, h, 0.018), [0.013, 0.013, 0.009], { color: hex(brass.color), moss: 0, round: 0.9, fine: 7 });
    k.tube(sag(fit(0.05, 1.115, 0.024), fit(0.62, 1.16, 0.02), 0.045, 7), 0.0045, brass, 4, false); k.tube([fit(0.45, 1.165, 0.017), fit(0.85, 1.175, 0.017)], 0.006, { color: '#2b3666', kind: 'cloth' }, 4);
    // Old herons grow a beard of long breast feathers.
    for (let i = 0; i < 9; i += low ? 2 : 1) { const a = (i - 4) * 0.15, long = 0.2 + 0.09 * Math.cos(a * 2.2) + k.r(-0.03, 0.03), x0 = Math.sin(a) * 0.075; k.tube(curve([[x0, 1.52, 0.235], [x0 * 1.7, 1.52 - long * 0.45, 0.285], [x0 * 1.9 + k.r(-0.012, 0.012), 1.52 - long, 0.262 - Math.abs(a) * 0.05]], 3), (q) => 0.017 * Math.sin(Math.min(1, q * 0.85 + 0.15) * Math.PI) + 0.002, { color: i % 3 ? '#efe8da' : '#aab4c6', kind: 'fur' }, low ? 3 : 5, false); }
    // Wing feathers in three rows, the last long enough to sit on.
    for (const q of [-1, 1]) for (const [row, long, wide, n] of [[2, 0.3, 0.052, 6], [1, 0.17, 0.056, 6], [0, 0.13, 0.054, 5]] as const) for (let i = 0; i < n; i++) {
      const y0 = 1.37 - row * 0.085 - i * 0.012, z0 = 0.075 - i * 0.052 - row * 0.012, d = unit([0, -0.86, -0.34 - i * 0.12 - row * 0.1]), side = unit(cross(d, [q, 0, 0])), F = new Facets(), shade = tone(FEATHER.back, k.r(0.92, 1.12) * (1.18 - row * 0.12));
      const lie = (p: V3): V3 => { let x = 0.34; for (let s = 0; s < 9; s++) x -= Math.min(0.06, flank(q * x, Math.max(1.0, p[1]), Math.max(-0.27, p[2])) * 0.9); return [q * (x + 0.012 + (2 - row) * 0.006), p[1], p[2]]; };
      const v = ([[-0.45, 0], [0.45, 0], [-1, 0.45], [1, 0.45], [-0.7, 0.85], [0.7, 0.85], [0, 1]] as const).map(([a, b]) => F.vert(lie(add(add([0, y0, z0], d, long * b), side, a * wide * 0.5)), unit([q, 0.25 + a * 0.1, a * 0.45]), b > 0.8 ? mix3(shade, FEATHER.tip, 0.8) : a === 0 ? shade : tone(shade, 1 - 0.14 * Math.abs(a))));
      F.quad(v[0]!, v[1]!, v[3]!, v[2]!); F.quad(v[2]!, v[3]!, v[5]!, v[4]!); F.tri(v[4]!, v[5]!, v[6]!); F.into(k, { kind: 'fur' });
    }
    // The folding ruler, carried like a newspaper.
    const zig: V3[] = [[0.235, 1.02, -0.3], [0.25, 1.17, 0.26], [0.262, 1.1, -0.18], [0.274, 1.3, 0.34], [0.284, 1.44, 0.2]];
    for (let i = 0; i < 4; i++) { slat(k, zig[i]!, zig[i + 1]!, [1, 0, 0], 0.042, 0.008, tone(hex('#e2b45f'), i % 2 ? 1.05 : 0.92)); if (!low) for (let q = 1; q < 10; q++) { const p = mix3(zig[i]!, zig[i + 1]!, q / 10), d = unit(sub(zig[i + 1]!, zig[i]!)), side = unit(cross(d, [1, 0, 0])); slat(k, add(add(p, side, 0.018), [0.006, 0, 0]), add(add(p, side, q % 5 ? 0.004 : -0.012), [0.006, 0, 0]), [1, 0, 0], 0.005, 0.002, hex('#4a3020')); } stone(k, add(zig[i + 1]!, [0.008, 0, 0]), [0.012, 0.014, 0.014], { color: hex('#e0b050'), moss: 0, fine: 6, round: 0.9 }); }
  });
  const eye = (q: number): V3 => [q * 0.058, 2.125, 0.228];
  on(4, () => {
    for (const q of [-1, 1]) {
      const at = eye(q), look = unit([q * 0.62, 0.02, 0.8]);
      bead(k, at, 0.031, '#f2bd4a', { kind: 'skin' }, 12); bead(k, add(at, look, 0.0165), 0.0185, '#15121b', { kind: 'skin' }, 10); bead(k, add(add(at, look, 0.0325), [q * 0.003, 0.004, 0]), 0.0042, [2.2, 2.1, 1.9], { kind: 'plain' }, 5);
      // Spectacles halfway down the beak, for looking over.
      const c: V3 = [q * 0.071, 2.068, 0.318], ax = unit([1, 0, -q * 0.42]); k.tube(Array.from({ length: many(17, 9) }, (_, i): V3 => { const a = (i / (many(17, 9) - 1)) * TAU; return add(add(c, ax, Math.cos(a) * 0.046), [0, 1, 0.12], Math.sin(a) * 0.044); }), 0.0042, brass, low ? 3 : 4, false);
      k.tube([add(c, ax, q * 0.046), [q * 0.09, 2.12, 0.15]], 0.0032, brass, 4, false);
      for (let i = 0; i < (low ? 2 : 4); i++) k.tube(curve([[q * (0.03 + i * 0.012), 2.166 - i * 0.003, 0.245 - i * 0.018], [q * (0.07 + i * 0.008), 2.188, 0.225 - i * 0.022], [q * (0.108 + i * 0.006), 2.168 + i * 0.006, 0.185 - i * 0.03]], 2), (g) => 0.0075 * (1 - g * 0.8), { color: i % 2 ? '#dfe3ea' : '#fbf6ea', kind: 'fur' }, 5, false);
    }
    k.tube(curve([[-0.03, 2.082, 0.334], [0, 2.118, 0.33], [0.03, 2.082, 0.334]], 3), 0.0045, brass, 5, false);
    // The beak, with a line where it opens and a drip of ink on the end.
    sheet(k, 12, 7, (u, v) => { const a = u * TAU, r = 0.036 * (1 - v) ** 0.8 + 0.0015; return [Math.sin(a) * r, 2.098 - 0.05 * v + Math.cos(a) * r * 0.95 + 0.012 * v * (1 - v), 0.24 + 0.43 * v]; }, { color: FEATHER.beak, wrap: true, look: { kind: 'skin' }, face: [0, 1, 0], tint: (c, u, v) => mix3(tone(c, Math.abs(u - 0.29) < 0.05 || Math.abs(u - 0.71) < 0.05 ? 0.45 : u > 0.3 && u < 0.7 ? 1.12 : 0.92), hex('#3a2a2c'), smoothstep(0.72, 1, v)) });
    for (const [a, l] of [[0.16, 0.36], [-0.2, 0.3]] as const) k.tube(curve([[a * 0.1, 2.17, 0.06], [a * 0.45, 2.17, -0.12], [a * 0.8, 2.02, -l]], 3), (g) => 0.009 * (1 - g * 0.85), { color: '#3b4666', kind: 'fur' }, 5, false);
  });
  on(5, () => { for (const q of [-1, 1]) { const at = eye(q); sheet(k, 10, 3, (u, v) => { const a = u * TAU, b = v * 1.5; return [at[0] + Math.sin(a) * 0.0335 * Math.cos(b), at[1] + Math.sin(b) * 0.034, at[2] + Math.cos(a) * 0.0335 * Math.cos(b)]; }, { color: '#aeb9cb', wrap: true, look: { kind: 'fur' } }); } });
  const geo = k.build(), count = k.size, idx = new Uint16Array(count * 4), wgt = new Float32Array(count * 4);
  idx.set(body.getAttribute('skinIndex').array); wgt.set(body.getAttribute('skinWeight').array);
  for (let i = smooth; i < count; i++) { idx[i * 4] = spans.find((q) => i >= q[0] && i < q[1])![2]; wgt[i * 4] = 1; }
  geo.setAttribute('skinIndex', new BufferAttribute(idx, 4)); geo.setAttribute('skinWeight', new BufferAttribute(wgt, 4));
  const bones = JOINTS.map((j) => { const b = new Bone(), p = j.parent < 0 ? j.head : sub(j.head, JOINTS[j.parent]!.head); b.name = j.name; b.position.set(...p); return b; });
  JOINTS.forEach((j, i) => { if (j.parent >= 0) bones[j.parent]!.add(bones[i]!); });
  const mesh = new SkinnedMesh(geo, paint({ local: true, gobo: 0.4 }));
  mesh.add(bones[0]!); mesh.bind(new Skeleton(bones)); mesh.position.set(P.x, y, P.z); mesh.rotation.y = P.yaw; mesh.castShadow = mesh.receiveShadow = true;

  // Her corner: ledgers to stand on, a stump for a desk, and a pole that has measured every beaver in town.
  const { solid, soft } = yard, out = from(P.x, y, P.z, P.yaw);
  yard.solids.push({ x: P.x, z: P.z, y0: y - 1, y1: y + 2, r: 0.4 });
  frame(solid, soft, P.x, y, P.z, P.yaw, () => {
    [[0.62, 0.46, 0.1, INDIGO], [0.56, 0.44, 0.085, '#8a3f34'], [0.58, 0.4, 0.075, '#5d7a3a'], [0.5, 0.4, 0.07, INDIGO], [0.46, 0.36, 0.06, '#785a3f']].reduce((h, [w, d, t, c]) => { solid.at(solid.r(-0.02, 0.02), h + (t as number) / 2, solid.r(-0.02, 0.02), solid.r(-0.35, 0.35), () => { const W = w as number, D = d as number, T = t as number; solid.block(0, 0, 0.008, W * 0.95, T * 0.74, D * 0.95, { color: CREAM, kind: 'cloth' }, 0.01, 0.002); for (const q of [-1, 1]) solid.block(0, q * T * 0.42, 0, W, T * 0.16, D, { color: c as string, kind: 'cloth' }, 0.008, 0.003); solid.block(-W / 2, 0, 0, 0.025, T, D, { color: c as string, kind: 'cloth' }, 0.01, 0.003); }); return h + (t as number); }, 0.01);
    const dx = 0.86, dz = 0.12; timber(solid, [dx, -0.1, dz], [dx, 0.86, dz], { r: 0.2, bark: true, bow: 0, moss: 0.4, steps: 2, color: '#756050' }); slat(solid, [dx - 0.38, 0.9, dz], [dx + 0.38, 0.9, dz], [0, 1, 0.12], 0.52, 0.06, hex('#a07a52'), { nib: 0.08 });
    for (const q of [-1, 1]) sheet(solid, 4, 3, (u, v) => [dx + q * u * 0.23, 0.945 + 0.035 * Math.sin(u * 2.6) - (v - 0.5) * 0.03, dz + (v - 0.5) * 0.34], { color: CREAM, face: [0, 1, 0], look: { kind: 'cloth' }, tint: (c, u, v) => tone(c, u > 0.15 && u < 0.9 && Math.round(v * 3) === 1 ? 0.8 : 1) });
    solid.turned([[0, 0], [0.04, 0], [0.045, 0.05], [0.02, 0.06], [0.025, 0.08]], { color: INDIGO, kind: 'skin' }, 8, dx + 0.31, 0.93, dz - 0.14); timber(solid, [dx + 0.31, 0.98, dz - 0.14], [dx + 0.38, 1.28, dz - 0.24], { r: 0.012, color: CREAM, steps: 1 });
    lantern(solid, dx - 0.27, 1.4, dz - 0.2, 0.75, 0.64); yard.lamps.push(lampAt(out([dx - 0.35, 1.35, dz + 0.25]), 5.5, 0.64));
    timber(solid, [-0.72, -0.2, -0.3], [-0.7, 1.95, -0.32], { r: 0.06, h: 0.04, b: 0.12, moss: 0.25, color: '#8d6a4a' }); for (let i = 1; i < 18; i++) slat(solid, [-0.79, i * 0.1, -0.25], [i % 5 ? -0.74 : -0.65, i * 0.1, -0.25], [0, 0, 1], 0.014, 0.01, hex(i % 5 ? '#4a3020' : INDIGO)); slat(solid, [-0.84, 1.15, -0.23], [-0.5, 1.15, -0.23], [0, 0, 1], 0.05, 0.03, tone(FRESH, 1), { nib: 0.03 });
    skirt(solid, soft, dx, 0, dz, 0.24, 1.3); skirt(solid, soft, -0.7, 0, -0.3, 0.1); skirt(solid, soft, 0, 0, 0, 0.33, 0.8);
  });

  let aim: V3 | null = null, turn = 0, tilt = 0, blink = 2;
  return {
    mesh, look(at) { aim = at; },
    tick(dt, t) {
      let yaw = 0.55 * Math.sin(t * 0.23) * smoothstep(0.1, 0.7, Math.abs(Math.sin(t * 0.115))), pitch = 0.1 * Math.sin(t * 0.31);
      if (aim) { const dx = aim[0] - P.x, dz = aim[2] - P.z, a = Math.atan2(dx, dz) - P.yaw; yaw = clamp(Math.atan2(Math.sin(a), Math.cos(a)), -1.5, 1.5); pitch = clamp(Math.atan2(y + 2.05 - aim[1], Math.hypot(dx, dz)), -0.4, 0.75); }
      const ease = 1 - Math.exp(-dt * 2.6);
      turn += (yaw - turn) * ease; tilt += (pitch - tilt) * ease;
      blink -= dt; if (blink < -0.16) blink = 2.2 + 3.5 * Math.abs(Math.sin(t * 7.7));
      const breath = Math.sin(t * 1.1), [, trunk, lower, upper, head, lids] = bones as [Bone, Bone, Bone, Bone, Bone, Bone];
      trunk.rotation.set(0.014 * breath, turn * 0.08, 0.018 * Math.sin(t * 0.47)); trunk.scale.set(1 + 0.012 * breath, 1, 1 + 0.016 * breath);
      lower.rotation.set(tilt * 0.25 + 0.03 * Math.sin(t * 0.8), turn * 0.24, 0); upper.rotation.set(tilt * 0.25 - 0.035 * Math.sin(t * 0.8 + 0.6), turn * 0.28, 0);
      // She tips her head to one side when something does not add up.
      head.rotation.set(tilt * 0.5 + 0.03 * Math.sin(t * 0.63), turn * 0.4, 0.2 * smoothstep(0.55, 0.95, Math.sin(t * 0.37)) * (aim ? 1 : 0.6));
      lids.rotation.x = -0.34 + (blink < 0 ? 1.5 * Math.sin((-blink / 0.16) * Math.PI) : 0);
    },
  };
}

// ---------------------------------------------------------------- flame and smoke

const card = (n: number, seat: (i: number) => number[], extra: Record<string, [number, (i: number) => number[]]>): BufferGeometry => {
  const g = new BufferGeometry(), P: number[] = [], I: number[] = [], S: number[] = [], more: Record<string, number[]> = {};
  for (let i = 0; i < n; i++) { for (const [x, y] of [[-0.5, 0], [0.5, 0], [0.5, 1], [-0.5, 1]] as const) { P.push(x, y, 0); S.push(...seat(i)); for (const q in extra) (more[q] ??= []).push(...extra[q]![1](i)); } const o = i * 4; I.push(o, o + 1, o + 2, o, o + 2, o + 3); }
  g.setAttribute('position', new BufferAttribute(new Float32Array(P), 3)); g.setAttribute('aSeat', new BufferAttribute(new Float32Array(S), 4)); g.setIndex(I);
  for (const q in extra) g.setAttribute(q, new BufferAttribute(new Float32Array(more[q]!), extra[q]![0]));
  return g;
};
const BILLBOARD = `vec3 across = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), upward = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);`;

/** Tongues of flame cut like paper, and embers that remember being a tree. */
function makeFlame(at: V3): Mesh {
  const flames: [number, number, number][] = [[0, -0.16, 1.12], [-0.24, 0.02, 0.86], [0.25, -0.04, 0.92], [-0.08, 0.2, 0.7], [0.14, 0.24, 0.56], [-0.32, -0.18, 0.55], [0.34, 0.18, 0.5]], embers = many(34, 14);
  const geo = card(flames.length + embers, (i) => { const q = flames[i]; return q ? [q[0], q[1], q[2], (i * 0.377) % 1] : [((i * 0.618) % 1) * 0.7 - 0.35, ((i * 0.414) % 1) * 0.7 - 0.35, 0.02 + 0.02 * ((i * 0.73) % 1), (i * 0.271) % 1]; }, { aEmber: [1, (i) => [i < flames.length ? 0 : 1]] });
  const mat = new ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { ...U, uAt: { value: new Vector3(...at) } }, defines: { LAMPS: quality.lamps },
    vertexShader: `${GLSL_WORLD} attribute vec4 aSeat; attribute float aEmber; uniform vec3 uAt; varying vec2 vC; varying vec3 vW; varying float vSeed, vEmber, vLife;
      void main() {
        ${BILLBOARD}
        float on = smoothstep(${FIRE_PHASE}, ${FIRE_PHASE + 0.05}, uIgnite * 1.05), seed = aSeat.w;
        vec3 p = uAt + vec3(aSeat.x, 0.1, aSeat.y);
        vC = vec2(position.x * 2.0, position.y); vSeed = seed; vEmber = aEmber; vLife = 0.0;
        if (aEmber < 0.5) {
          float leap = 1.0 + 0.13 * sin(uTime * 4.1 + seed * 31.0) + 0.09 * sin(uTime * 7.3 + seed * 17.0);
          p += normalize(vec3(across.x, 0.0, across.z)) * position.x * aSeat.z * 1.05;
          p.y += position.y * aSeat.z * 1.55 * leap * on;
          p.xz += uWind.xy * uWind.z * position.y * position.y * 0.3 * aSeat.z;
        } else {
          float life = fract(uTime * (0.13 + 0.12 * fract(seed * 7.3)) + seed * 5.0), curl = uTime * 1.4 + seed * 40.0;
          vLife = life;
          p += vec3(sin(curl) * 0.3 * life, 0.4 + life * (1.9 + 2.6 * fract(seed * 3.1)), cos(curl * 0.8) * 0.3 * life);
          p.xz += uWind.xy * uWind.z * life * life * 1.9;
          float s = aSeat.z * on * smoothstep(0.0, 0.08, life) * (1.0 - life * 0.7);
          p += across * position.x * s * 2.0 + upward * (position.y - 0.5) * s * 2.0;
        }
        vW = p; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: `${GLSL_WORLD} varying vec2 vC; varying vec3 vW; varying float vSeed, vEmber, vLife;
      void main() {
        vec3 c; float a;
        if (vEmber > 0.5) {
          float d = length(vec2(vC.x, vC.y * 2.0 - 1.0));
          a = smoothstep(1.0, 0.35, d) * (1.0 - vLife * vLife) * (0.65 + 0.35 * sin(uTime * 9.0 + vSeed * 60.0));
          c = mix(vec3(3.4, 1.7, 0.5), vec3(2.2, 0.35, 0.06), vLife);
        } else {
          float t = uTime * 1.15 + vSeed * 19.0, y = vC.y;
          float slow = texture2D(uDetail, vec2(vC.x * 0.13 + vSeed, y * 0.17 - t * 0.27)).r, quick = texture2D(uDetail, vec2(vC.x * 0.3 - vSeed, y * 0.34 - t * 0.62)).r;
          float x = vC.x + (slow - 0.5) * 1.9 * y + (quick - 0.5) * 0.9 * y;
          float wide = 0.72 * pow(y + 0.015, 0.32) * pow(max(1.0 - y, 0.0), 0.95) + (quick - 0.52) * 0.5 * y;
          float f = wide - abs(x);
          float outer = smoothstep(0.0, 0.035, f), mid = smoothstep(0.14, 0.18, f + (slow - 0.5) * 0.12 - y * 0.06), core = smoothstep(0.33, 0.38, f - y * 0.22);
          c = mix(mix(vec3(1.25, 0.19, 0.03), vec3(1.75, 0.58, 0.06), mid), vec3(2.2, 1.35, 0.36), core);
          a = outer * mix(0.86, 1.0, mid) * smoothstep(0.0, 0.05, y);
        }
        if (a < 0.01) discard;
        gl_FragColor = vec4(air(c, vW, cameraPosition), a);
      }`,
  });
  const mesh = new Mesh(geo, mat);
  mesh.frustumCulled = false; mesh.renderOrder = 8;
  return mesh;
}

interface Plume { at: V3; size: number; rise: number; pace: number; warm: number; puffs: number }
/** Soft painted smoke from the chimney, steam from the kettle. */
function makeSmoke(plumes: Plume[]): Mesh {
  const all = plumes.flatMap((p) => Array.from({ length: p.puffs }, (_, i) => ({ p, i })));
  const geo = card(all.length, (n) => { const { p, i } = all[n]!; return [p.size, p.rise, p.pace, i / p.puffs + p.warm * 0.13]; }, { aFrom: [4, (n) => [...all[n]!.p.at, all[n]!.p.warm]] });
  const mat = new ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { ...U }, defines: { LAMPS: quality.lamps },
    vertexShader: `${GLSL_WORLD} attribute vec4 aSeat, aFrom; varying vec2 vC; varying vec3 vW; varying float vSeed, vLife, vWarm;
      void main() {
        ${BILLBOARD}
        float life = fract(uTime * aSeat.z + aSeat.w), seed = fract(aSeat.w * 7.77 + floor(uTime * aSeat.z + aSeat.w) * 0.37);
        vec3 p = aFrom.xyz + vec3(0.0, aSeat.y * pow(life, 0.8), 0.0);
        p.xz += uWind.xy * uWind.z * life * life * aSeat.y * 0.75 + vec2(sin(uTime * 0.6 + seed * 9.0), cos(uTime * 0.5 + seed * 7.0)) * 0.12 * life * aSeat.y * 0.3;
        float s = aSeat.x * (0.45 + 2.3 * life);
        p += (across * position.x + upward * (position.y - 0.5)) * s * 2.0;
        vC = vec2(position.x, position.y - 0.5) * 2.0; vSeed = seed; vLife = life; vWarm = aFrom.w; vW = p;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: `${GLSL_WORLD} varying vec2 vC; varying vec3 vW; varying float vSeed, vLife, vWarm;
      void main() {
        float turn = vSeed * 6.0 + uTime * 0.12, n = texture2D(uDetail, mat2(cos(turn), -sin(turn), sin(turn), cos(turn)) * vC * 0.16 + vSeed * 3.0).r;
        float d = length(vC) + (n - 0.5) * 0.95, a = smoothstep(0.92, 0.35, d) * smoothstep(0.0, 0.1, vLife) * pow(1.0 - vLife, 1.3) * mix(0.74, 0.2, vWarm);
        if (a < 0.01 || length(vC) > 0.99) discard;
        vec3 light = uSkyMid * 0.75 + uSkyLow * 0.35 + uSunCol * 0.09 * (0.6 + 0.4 * vC.y), c = vec3(0.86, 0.84, 0.88) * light * (0.78 + 0.3 * vC.y + (0.5 - d) * 0.25);
        c += vec3(1.0, 0.6, 0.3) * min(lampLight(vW, vec3(0.0, -1.0, 0.0)), vec3(0.8)) * 0.22;
        gl_FragColor = vec4(air(c, vW, cameraPosition), a * smoothstep(1.0, 0.8, length(vC)));
      }`,
  });
  const mesh = new Mesh(geo, mat);
  mesh.frustumCulled = false; mesh.renderOrder = 7;
  return mesh;
}

// ---------------------------------------------------------------- everything together

export function buildVillage(): Part & { wishTags(count: number): void; stewardLook(at: [number, number, number] | null): void } { return finish(buildVillageSteps()); }
export function* buildVillageSteps(): Generator<void, Part & { wishTags(count: number): void; stewardLook(at: [number, number, number] | null): void }> {
  const group = new Group(), lamps: Lamp[] = [], solids: Solid[] = [], decks: Deck[] = [], ivy: Puff[] = [], blossom: Puff[] = [], crown: Puff[] = [];
  group.name = 'village';
  const show = (name: string, mesh: Mesh) => { mesh.name = name; group.add(mesh); return mesh; };
  const yard = (seed: number): Yard => ({ solid: new LeanKit(seed), soft: new Soft(seed + 1), ivy, lamps, solids, decks });
  const plant = function* (name: string, y: Yard, cell: number): Generator<void, Mesh> {
    const built = y.solid.build();
    yield;
    const firm = show(name, new Mesh(yield* settle(built, cell, groundHeight), paint()));
    yield;
    const pliant = show(`${name} leaves`, new Mesh(y.soft.build(), softPaint()));
    for (const m of [firm, pliant]) m.castShadow = m.receiveShadow = true;
    return pliant;
  };

  const shop = yard(11), square = yard(21), trees = yard(31);
  yield* raiseWorkshop(shop);
  yield;
  setSquare(square);
  yield;
  const { at: fireAt, seats } = layFire(square), signAt = raiseSign(square);
  yield;
  const hooks = growWishTree(square, blossom);
  yield;
  raisePerch(square); yield; raiseBridge(square);
  yield;
  const bramble = hatchSteward(square);
  yield;
  settleElder(trees, 'west', crown); yield; settleElder(trees, 'east', crown); yield;
  const W = PLACES.workshop, eaves = from(W.x, groundHeight(W.x, W.z), W.z, W.yaw), west = ELDERS.west, east = ELDERS.east, atWest = from(west.x, 0, west.z, west.yaw), atEast = from(east.x, 0, east.z, east.yaw);
  lampLine(trees.solid, atWest([-1.6, 7.75, 3.3]), eaves([-6.7, 5.9, -1]), 1.5, 0.82, 0.62); lampLine(trees.solid, atWest([1.2, 7.7, 3.4]), [-9.95, 2.65 + groundHeight(-9.4, 11.8), 11.95], 1.3, 0.83, 0.64); lampLine(trees.solid, atEast([0.4, 6.15, 3.1]), [14.55, 3.0, 14.35], 1.4, 0.88, 0.75);

  yield* plant('workshop', shop, 0.2);
  yield;
  const softSquare = yield* plant('square', square, 0.24); yield;
  const softTrees = yield* plant('elders', trees, 0.34); yield;
  show('ivy', canopy(canopyGeometry(ivy, { leaf: 'ivy', dark: '#2f5526', mid: '#6c9632', light: '#c2cc52', size: some(0.34, 0.5), density: 1.5, seed: 4 }), 'ivy', undefined, 0.05));
  yield;
  show('blossom', canopy(canopyGeometry(blossom, { leaf: 'blossom', dark: '#b06a7e', mid: '#ecb0a8', light: '#fff0df', size: some(0.6, 0.85), density: 1.9, seed: 6 }), 'blossom', undefined, 0.1));
  yield;
  show('crowns', canopy(canopyGeometry(crown, { leaf: 'broad', dark: '#2c5230', mid: '#719a35', light: '#dcd257', size: some(1.0, 1.6), density: some(1.5, 2.1), seed: 8 }), 'broad', undefined, 0.22));
  yield;
  const paper = paperTags(hooks).build(), tags = show('wish tags', new Mesh(paper, softPaint())), perTag = paper.index!.count / TAGS;
  tags.castShadow = true;
  const flame = show('flame', makeFlame(fireAt)), smoke = show('smoke', makeSmoke([{ at: eaves([5.95, 10.2, -1.4]), size: 0.62, rise: 6.5, pace: 0.075, warm: 0, puffs: many(16, 8) }, { at: add(fireAt, [0.45, 1.38, 0]), size: 0.1, rise: 1.1, pace: 0.3, warm: 1, puffs: 6 }]));
  bramble.mesh.name = 'steward'; group.add(bramble.mesh);

  const fireLamp = lampAt(add(fireAt, [0, 0.95, 0]), 11, FIRE_PHASE, 1.7);
  lamps.unshift(fireLamp);
  group.userData.seats = seats;
  group.userData.sign = { at: signAt, yaw: PLACES.sign.yaw, w: SIGN.w, h: SIGN.h };
  const wishTags = (count: number) => paper.setDrawRange(0, clamp(Math.floor(count), 0, TAGS) * perTag);
  wishTags(0);
  return {
    group, lamps, solids, decks, unmirrored: [softSquare, softTrees, tags, smoke, flame], wishTags,
    stewardLook: bramble.look,
    tick(dt, t) {
      const flick = 1 + 0.10 * Math.sin(t * 9.1) * Math.sin(t * 5.3) + 0.07 * Math.sin(t * 14.7);
      fireLamp.color = [2.55 * flick, 1.2 * flick, 0.4 * flick]; fireLamp.x = fireAt[0] + 0.07 * Math.sin(t * 6.1); fireLamp.z = fireAt[2] + 0.07 * Math.sin(t * 7.7);
      bramble.tick(dt, t);
    },
  };
}
