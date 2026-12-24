import { finish } from '../engine/slices.ts';
// The wall that holds a lake above the town: chewed timber, the people who live in it, the stair, the crest,
// three falls with a dry nook behind one of them, and the lake itself.
import { AdditiveBlending, BufferAttribute, BufferGeometry, DoubleSide, FrontSide, Group, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, ShaderMaterial } from 'three';
import type { Deck, Part, Solid } from '../contract.ts';
import type { Lamp } from '../engine/stage.ts';
import type { V3 } from '../engine/sdf.ts';
import { canopy, canopyGeometry } from '../engine/foliage.ts';
import type { Puff } from '../engine/foliage.ts';
import { Kit, curve, hex, sag } from '../engine/kit.ts';
import { makePaint, paint } from '../engine/paint.ts';
import type { KindName } from '../engine/paint.ts';
import { clamp, fbm, rng, smoothstep } from '../engine/noise.ts';
import { quality, tier } from '../engine/quality.ts';
import { GLSL_WORLD, U } from '../engine/uniforms.ts';
import { Water, fallMaterial } from '../engine/water.ts';
import { DAM, FALLS, GATE, PLACES, STAIR, damPoint, dockPoint, groundHeight, stairPoint } from '../../shared/plan.ts';

const LOW = tier === 'low';
/** How much of the wall's detail to keep. */
const RICH = { low: 0.34, mid: 0.7, high: 1 }[tier];
const TAU = Math.PI * 2;
const TOP = DAM.crest;
/** Metres along the wall are measured at this radius, so `s = angle * ARC`. */
const ARC = 40;

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const tone = (c: V3, k: number): V3 => [c[0] * k, c[1] * k, c[2] * k];
const blend = (a: V3, b: V3, t: number): V3 => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
const plus = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const line = (a: V3, b: V3, steps: number): V3[] => Array.from({ length: steps + 1 }, (_, i) => blend(a, b, i / steps));

// Fresh tooth marks. Nothing else in the wall may use this colour.
const PALE = hex('#f6c983'), HONEY = hex('#e3a35c'), GROOVE = hex('#b5652f'), OLD_CUT = hex('#b48a58');
const CHIPS = ['#80603f', '#9a6c43', '#a29683', '#86583c', '#ad7d4c', '#6d5a44'].map((c) => hex(c));
const TIMBER = hex('#875b38'), DARK = hex('#523827'), STONE = hex('#8f8d86'), MUD = hex('#3a3426'), MOSS = hex('#4c5c2c'), ROPE = hex('#c4a368');
const INDIGO = hex('#465590'), CREAM = hex('#f2e2be');

/** Front of the wall at a height: thick at the foot, leaning back to the crest. */
const face = (y: number) => mix(DAM.foot, DAM.inner - 0.05, Math.pow(clamp(y / TOP), 0.85));
const onWall = (s: number, y: number, out = 0): V3 => damPoint(s / ARC, face(y) - out, y);
const inward = (a: number): V3 => [-Math.sin(a), 0, Math.cos(a)];
const swell = (s: number, y: number) => (0.2 * Math.sin(s * 0.19 + 1) + 0.16 * Math.sin(s * 0.47 + y * 0.35)) * (1 - 0.6 * (y / TOP));
const stairT = (a: number) => (STAIR.from - a) / (STAIR.from - STAIR.to);
const stairY = (a: number) => stairT(a) * TOP;
/** True where logs would block the stair. */
const nearStair = (s: number, y: number) => { const t = stairT(s / ARC); return t > -0.05 && t < 1.05 && y > t * TOP - 0.9 && y < t * TOP + 2.3; };

interface LogLook {
  tone: V3; shade?: number; moss?: number; sides?: number; kind?: KindName;
  /** Only the side facing this way is made; the rest is buried. */
  shell?: V3;
  /** Length of the chewed point at each end, in radii. 0 leaves the end open because it is buried. */
  tipA?: number; tipB?: number;
  /** 0 is an old grey cut, 1 was chewed this morning. */
  fresh?: number;
}

/** A log with tooth-marked ends, along any line of points. */
function log(k: Kit, pts: V3[], radius: (t: number) => number, o: LogLook): void {
  const n = pts.length, sides = o.sides ?? 7, shade = o.shade ?? 1, span = o.shell ? 3.9 : TAU, row = sides + 1;
  const wob = Array.from({ length: row }, () => k.r(0.93, 1.07));
  if (!o.shell) wob[sides] = wob[0]!;
  const P: number[] = [], N: number[] = [], T: number[] = [], C: number[] = [], I: number[] = [], seed = k.r(0, 40);
  const lit = blend(o.tone, tone(o.tone, 1.18), 0.5), low: V3 = [o.tone[0] * 0.56, o.tone[1] * 0.60, o.tone[2] * 0.74];
  let run = 0;
  const frame = (i: number): [V3, V3, V3] => {
    const d = unit(plus(pts[Math.min(n - 1, i + 1)]!, pts[Math.max(0, i - 1)]!, -1));
    const want: V3 = o.shell ?? (Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]);
    const f = unit(plus(want, d, -dot(want, d)));
    return [d, f, cross(d, f)];
  };
  for (let i = 0; i < n; i++) {
    const [, f, s] = frame(i), t = i / (n - 1), r = radius(t);
    if (i) run += Math.hypot(...plus(pts[i]!, pts[i - 1]!, -1));
    for (let j = 0; j < row; j++) {
      const a = (j / sides - (o.shell ? 0.5 : 0)) * span, c = Math.cos(a), q = Math.sin(a);
      const nn: V3 = [f[0] * c + s[0] * q, f[1] * c + s[1] * q, f[2] * c + s[2] * q], p = plus(pts[i]!, nn, r * wob[j]!);
      P.push(...p); N.push(...nn); T.push(run + seed, a * r + seed * 0.3);
      C.push(...tone(blend(low, lit, nn[1] * 0.5 + 0.5), shade));
    }
  }
  for (let i = 0; i < n - 1; i++) for (let j = 0; j < sides; j++) { const b = i * row + j; I.push(b, b + 1, b + row, b + 1, b + row + 1, b + row); }
  k.tris(P, N, T, I, { color: o.tone, kind: o.kind ?? 'wood', moss: o.moss ?? 0 }, C);
  if (o.tipA) bitten(k, pts[0]!, tone(frame(0)[0], -1), radius(0), o.tipA, o.fresh ?? 0.6, shade, sides);
  if (o.tipB) bitten(k, pts[n - 1]!, frame(n - 1)[0], radius(1), o.tipB, o.fresh ?? 0.6, shade, sides);
}

/** The chewed end: a blunt point of overlapping scoops. */
function bitten(k: Kit, at: V3, d: V3, r: number, tip: number, fresh: number, shade = 1, sides = 7): void {
  const f = unit(plus(Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], d, -(Math.abs(d[1]) > 0.9 ? d[0] : d[1]))), s = cross(d, f), n = Math.max(5, Math.min(sides, 8));
  const ring = (a: number, rr: number, h: number): V3 => plus(plus(plus(at, f, Math.cos(a) * rr), s, Math.sin(a) * rr), d, h);
  const outer: V3[] = [], inner: V3[] = [], P: number[] = [], N: number[] = [], C: number[] = [];
  for (let j = 0; j < n; j++) {
    outer.push(ring((j / n) * TAU, r * 0.985, -0.01));
    inner.push(ring(((j + 0.5) / n) * TAU, r * k.r(0.44, 0.66), r * tip * k.r(0.38, 0.62)));
  }
  const apex = ring(k.r(0, TAU), r * k.r(0, 0.2), r * tip * k.r(0.72, 0.86));
  shade *= 1.18;
  const pale = tone(blend(OLD_CUT, PALE, fresh), shade), mid = tone(blend(tone(OLD_CUT, 0.8), HONEY, fresh), shade), edge = tone(blend(tone(OLD_CUT, 0.55), GROOVE, fresh), shade);
  const tri = (a: V3, b: V3, c: V3, ca: V3, cb: V3, cc: V3) => { const nn = unit(plus(unit(cross(plus(b, a, -1), plus(c, a, -1))), d, 0.15)); P.push(...a, ...b, ...c); N.push(...nn, ...nn, ...nn); C.push(...ca, ...cb, ...cc); };
  for (let j = 0; j < n; j++) {
    const m = (j + 1) % n, light = k.r() < 0.5 ? pale : mid;
    if (LOW) { tri(outer[j]!, outer[m]!, apex, edge, edge, light); continue; }
    tri(outer[j]!, outer[m]!, inner[j]!, edge, edge, light);
    tri(outer[m]!, inner[m]!, inner[j]!, edge, mid, light);
    tri(inner[j]!, inner[m]!, apex, mid, light, pale);
  }
  const I = Array.from({ length: P.length / 3 }, (_, i) => i);
  k.tris(P, N, I.flatMap((i) => [P[i * 3]! + P[i * 3 + 2]!, P[i * 3 + 1]! * 0.9]), I, { color: PALE, kind: 'wood' }, C);
}

/** A straight round pole with a slight bow. */
const pole = (k: Kit, a: V3, b: V3, ra: number, rb: number, o: LogLook): void => {
  const mid = blend(a, b, 0.5), len = Math.hypot(...plus(b, a, -1)), w = len * 0.018;
  if (LOW && ra < 0.075) o = { ...o, sides: 3, tipA: 0, tipB: 0 };
  log(k, len > (LOW ? 4 : 1.2) ? [a, plus(mid, [k.r(-w, w), k.r(-w, w), k.r(-w, w)]), b] : [a, b], (t) => mix(ra, rb, t), { sides: LOW ? 4 : ra < 0.1 ? 5 : 6, tipA: 0.7, tipB: 0.7, ...o });
};

/** A plank from a to b with pale sawn-by-teeth ends. `w` lies flat, `h` is its thickness. */
function plank(k: Kit, a: V3, b: V3, w: number, h: number, c: V3, moss = 0, up: V3 = [0, 1, 0], kind: KindName = 'wood'): void {
  const d = unit(plus(b, a, -1)), x = unit(Math.abs(dot(up, d)) > 0.97 ? cross([1, 0, 0], d) : cross(up, d)), y = cross(d, x);
  const cc = tone(c, k.r(0.84, 1.14)), P: number[] = [], N: number[] = [], C: number[] = [], T: number[] = [], I: number[] = [], seed = k.r(0, 50), len = Math.hypot(...plus(b, a, -1));
  const side = (n: V3, u: V3, hu: number, v: V3 | null, hn: number, shade: number, col: V3) => {
    const o = P.length / 3;
    for (const [p, q] of [[-1, 0], [1, 0], [1, 1], [-1, 1]] as const) {
      const at = v ? plus(plus(plus(q ? b : a, n, hn), u, p * hu), v, 0) : plus(q ? b : a, u, p * hu);
      P.push(...at); N.push(...unit(plus(n, u, p * 0.3))); C.push(...tone(col, shade * (q ? 1 : 0.94))); T.push(q * len + seed, p * hu + seed * 0.3);
    }
    I.push(o, o + 1, o + 2, o, o + 2, o + 3);
  };
  side(y, tone(x, -1), w / 2, d, h / 2, 1.08, cc);
  side(tone(y, -1), x, w / 2, d, h / 2, 0.55, cc);
  side(x, y, h / 2, d, w / 2, 0.86, cc);
  side(tone(x, -1), tone(y, -1), h / 2, d, w / 2, 0.86, cc);
  const cut = kind === 'wood' ? blend(OLD_CUT, HONEY, k.r(0.35, 1)) : cc;
  for (const [end, dir] of [[a, -1], [b, 1]] as const) {
    const o = P.length / 3;
    for (const [p, q] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) { P.push(...plus(plus(end, x, p * dir * w / 2), y, q * h / 2)); N.push(...tone(d, dir)); C.push(...tone(cut, q > 0 ? 1.1 : 0.8)); T.push(p * w, q * h); }
    I.push(o, o + 1, o + 2, o, o + 2, o + 3);
  }
  k.tris(P, N, T, I, { color: c, kind, moss }, C);
}

const rope = (k: Kit, a: V3, b: V3, drop: number, r = 0.03) => k.tube(sag(a, b, drop, LOW ? 4 : 7), r, { color: ROPE, kind: 'cloth', vary: 0.05 }, 4, false);
const boulder = (k: Kit, p: V3, r: number, squash = 0.8, moss = 0.8) => k.rock(p[0], p[1], p[2], r * k.r(1, 1.25), r * squash, r * k.r(0.85, 1.1), { color: tone(STONE, k.r(0.72, 1.02)), kind: 'stone', moss, vary: 0.05 }, LOW ? 3 : r > 0.95 ? 6 : r > 0.42 ? 4 : 3);

type Shape = 'round' | 'arch' | 'square' | 'tall' | 'half';
/** Outline of a window, counter-clockwise, centred on x with its foot at y = 0. */
function outline(shape: Shape, w: number, h: number): [number, number][] {
  const n = LOW ? 5 : 11, dome = (y0: number, ry: number) => Array.from({ length: n + 1 }, (_, i) => { const a = (i / n) * Math.PI; return [Math.cos(a) * w / 2, y0 + Math.sin(a) * ry] as [number, number]; });
  if (shape === 'round') return Array.from({ length: LOW ? 7 : 14 }, (_, i) => { const a = (i / (LOW ? 7 : 14)) * TAU; return [Math.cos(a) * w / 2, h / 2 + Math.sin(a) * h / 2]; });
  if (shape === 'half') return dome(0, h);
  if (shape === 'arch') return [[-w / 2, 0], [w / 2, 0], ...dome(h - w * 0.5, w * 0.5)];
  return [[-w / 2, 0], [w / 2, 0], [w * 0.48, h], [-w * 0.48, h * 0.98]];
}

/** A lit pane with a deep frame and glazing bars, facing +z. */
function pane(k: Kit, x: number, y: number, z: number, shape: Shape, w: number, h: number, phase: number, wood: V3, o: { deep?: number; glow?: number; sill?: boolean; guest?: boolean } = {}): void {
  const pts = outline(shape, w, h), n = pts.length, cy = h * 0.46, P: number[] = [x, y + cy, z], who = Math.floor(k.r(0, 2.99)), C: number[] = [...hex(['#ffdc96', '#ffc163', '#ffe8b4'][who]!)], I: number[] = [], rim = hex(['#f0892a', '#e2661c', '#f3a548'][who]!);
  for (const [px, py] of pts) { P.push(x + px, y + py, z); C.push(...tone(rim, 0.8 + 0.2 * (py / h))); }
  for (let i = 0; i < n; i++) I.push(0, i + 1, ((i + 1) % n) + 1);
  k.tris(P, P.map((_, i) => (i % 3 === 2 ? 1 : 0)), P.flatMap((v, i) => (i % 3 === 0 ? [v, P[i + 1]!] : [])), I, { color: PALE, kind: 'glow', glow: o.glow ?? k.r(1.9, 2.8), phase }, C);
  // Frame: a face, an outer edge that runs back into the wall, and a shadowed reveal.
  const f = 0.075 + Math.min(w, h) * 0.05, z1 = z + 0.09, deep = o.deep ?? 0.35, fp: number[] = [], fn: number[] = [], fc: number[] = [], fi: number[] = [], bright = tone(wood, 1.12), dim = tone(wood, 0.5);
  const quad = (a: V3, b: V3, c: V3, d: V3, nn: V3, ca: V3, cb: V3) => { const b0 = fp.length / 3; fp.push(...a, ...b, ...c, ...d); for (let q = 0; q < 4; q++) fn.push(...nn); fc.push(...ca, ...ca, ...cb, ...cb); fi.push(b0, b0 + 1, b0 + 2, b0, b0 + 2, b0 + 3); };
  const wide = pts.map(([px, py]) => { const l = Math.hypot(px, py - cy) || 1; return [px + (px / l) * f * 1.25, py + ((py - cy) / l) * f * 1.25] as [number, number]; });
  for (let i = 0; i < n; i++) {
    const a = pts[i]!, b = pts[(i + 1) % n]!, c = wide[(i + 1) % n]!, d = wide[i]!, out = unit([b[1] - a[1], a[0] - b[0], 0]), v = (p: [number, number], zz: number): V3 => [x + p[0], y + p[1], zz];
    quad(v(d, z1), v(c, z1), v(b, z1), v(a, z1), unit([out[0] * 0.3, out[1] * 0.3 + 0.15, 1]), wood, bright);
    quad(v(d, z - deep), v(c, z - deep), v(c, z1), v(d, z1), out, dim, wood);
    if (!LOW) quad(v(a, z1), v(b, z1), v(b, z), v(a, z), tone(out, -1), tone(wood, 0.7), dim);
  }
  const bar = (x0: number, y0: number, x1: number, y1: number) => { const t = 0.022 + w * 0.012, up = Math.abs(y1 - y0) > Math.abs(x1 - x0); quad([x + x0 - (up ? t : 0), y + y0 - (up ? 0 : t), z + 0.03], [x + x1 + (up ? t : 0), y + (up ? y0 : y1 - t), z + 0.03], [x + x1 + (up ? t : 0), y + y1 + (up ? 0 : t), z + 0.03], [x + x0 - (up ? t : 0), y + (up ? y1 : y0 + t), z + 0.03], [0, 0, 1], dim, tone(wood, 0.7)); };
  const tall = shape === 'round' ? h : h * (shape === 'square' || shape === 'tall' ? 0.99 : 0.97);
  if (w > 0.95) { bar(-w / 6, h * 0.02, -w / 6, tall * 0.97); bar(w / 6, h * 0.02, w / 6, tall * 0.97); } else bar(0, 0, 0, tall);
  bar(-w * 0.49, h * 0.48, w * 0.49, h * 0.48);
  k.tris(fp, fn, fp.flatMap((v, i) => (i % 3 === 0 ? [v + fp[i + 1]!, fp[i + 1]! - v] : [])), fi, { color: wood, kind: 'wood', moss: 0.1 }, fc);
  if (o.sill) plank(k, [x - w * 0.66, y - 0.06, z + 0.14], [x + w * 0.66, y - 0.05, z + 0.14], 0.3, 0.08, tone(wood, 1.05));
  // Somebody is home: ears and shoulders against the light.
  if (o.guest && !LOW) {
    const s = h * 0.34, gx = x - w * 0.12, g: number[] = [], gi: number[] = [];
    for (const [ox, oy, r] of [[0, 0.62, 0.42], [-0.34, 1.0, 0.15], [0.34, 1.0, 0.15], [0, 0.0, 0.62]] as const) { const b0 = g.length / 3; g.push(gx + ox * s, y + oy * s + 0.02, z + 0.012); for (let i = 0; i <= 8; i++) { const a = (i / 8) * TAU; g.push(gx + (ox + Math.cos(a) * r) * s, Math.max(y, y + (oy + Math.sin(a) * r) * s), z + 0.012); if (i) gi.push(b0, b0 + i, b0 + i + 1); } }
    k.tris(g, g.map((_, i) => (i % 3 === 2 ? 1 : 0)), g.flatMap((v, i) => (i % 3 === 0 ? [v, v] : [])), gi, { color: hex('#3a1d10'), vary: 0 });
  }
}

/** A round-topped plank door with a small lit eye. Faces +z. */
function door(k: Kit, x: number, y: number, z: number, w: number, h: number, phase: number, c: V3): void {
  const n = LOW ? 2 : 4;
  for (let i = 0; i < n; i++) { const px = x + ((i + 0.5) / n - 0.5) * w, top = h - w * 0.5 + Math.sqrt(Math.max(0, (w / 2) ** 2 - (px - x) ** 2)); plank(k, [px, y, z], [px, y + top, z], w / n * 0.96, 0.07, c, 0, [0, 0, 1]); }
  for (const s of [-1, 1]) pole(k, [x + s * (w / 2 + 0.07), y - 0.05, z + 0.03], [x + s * (w / 2 + 0.05), y + h - w * 0.35, z + 0.03], 0.085, 0.07, { tone: TIMBER });
  const arch = Array.from({ length: 6 }, (_, i): V3 => { const a = Math.PI * (1 - i / 5); return [x + Math.cos(a) * (w / 2 + 0.06), y + h - w * 0.5 + Math.sin(a) * (w / 2 + 0.08), z + 0.04]; });
  log(k, LOW ? [arch[0]!, arch[2]!, arch[3]!, arch[5]!] : arch, () => 0.075, { tone: TIMBER, sides: LOW ? 3 : 5 });
  pane(k, x, y + h * 0.58, z + 0.045, 'round', w * 0.3, w * 0.3, phase, DARK, { deep: 0 });
}

/** The town's small lantern. Hangs from y. */
function lantern(k: Kit, x: number, y: number, z: number, s: number, phase: number, glow = 4.5): void {
  k.turned([[0.25 * s, 0], [0.13 * s, 0.10 * s], [0.02 * s, 0.2 * s]], { color: DARK, kind: 'wood' }, LOW ? 4 : 6, x, y - 0.12 * s, z);
  k.board(x, y - 0.52 * s, z, 0.36 * s, 0.05 * s, 0.36 * s, { color: DARK, kind: 'wood' });
  k.board(x, y - 0.31 * s, z, 0.25 * s, 0.36 * s, 0.25 * s, { color: '#ffb347', kind: 'glow', glow, phase, vary: 0.03 });
  if (!LOW) for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const) k.board(x + a * 0.15 * s, y - 0.31 * s, z + b * 0.15 * s, 0.035 * s, 0.4 * s, 0.035 * s, { color: DARK, kind: 'wood' });
}

/** Everything being gathered while the dam goes up. */
class Yard {
  readonly kits = [new Kit(11), new Kit(12), new Kit(13)];
  /** Everything standing in or over the lake. Apart from the wall, so the lake's mirror need not draw the wall. */
  readonly shore = new Kit(15);
  readonly leaves = new Kit(14);
  readonly lamps: Lamp[] = [];
  readonly solids: Solid[] = [];
  readonly decks: Deck[] = [];
  readonly halos: number[] = [];
  readonly mist: number[] = [];
  readonly wash: { from: V3; to: V3; sag: number; count: number; big: number }[] = [];
  readonly ivy: Puff[] = [];
  readonly crowns: Puff[] = [];
  readonly rand = rng(77);
  r(lo = 0, hi = 1): number { return lo + (hi - lo) * this.rand(); }
  /** Solid timber is split in three so the parts behind you are skipped. */
  kit(a: number): Kit { return this.kits[a < -0.55 ? 0 : a < 0.38 ? 1 : 2]!; }

  /** Draw in a frame hung on the wall: +x runs east along it, +z points at the town. */
  hang(a: number, y: number, out: number, fn: (k: Kit, world: (x: number, y: number, z: number) => V3) => void): void {
    const o = damPoint(a, face(y) - out, y), k = this.kit(a), c = Math.cos(a), s = Math.sin(a);
    k.at(o[0], o[1], o[2], -a, () => fn(k, (x, yy, z) => [o[0] + x * c - z * s, o[1] + yy, o[2] + x * s + z * c]));
  }
  glow(p: V3, size: number, phase: number, power = 1): void { this.halos.push(p[0], p[1], p[2], size, phase, power); }
  lamp(p: V3, radius: number, phase: number, power = 1): void {
    this.lamps.push({ x: p[0], y: p[1], z: p[2], radius, color: [1.5 * power, 0.78 * power, 0.28 * power], phase });
    this.glow(p, 1.5 + radius * 0.16, phase, power);
  }
  puff(p: V3, half: [number, number], rise: number, phase: number, pace: number, alpha: number): void { this.mist.push(...p, half[0], half[1], rise, phase, pace, alpha); }
  drop(p: V3, fall: number, phase: number): void { this.mist.push(...p, 0.022, 0.05, -fall, phase, 0.9 / Math.sqrt(fall), 0.9); }
  /** A washing line; the cloth is hung later. */
  line(k: Kit, from: V3, to: V3, drop: number, count: number, big = 1): void { rope(k, from, to, drop, 0.022); this.wash.push({ from, to, sag: drop, count, big }); }

  fern(p: V3, size: number): void {
    const n = LOW ? 4 : 6, turn = this.r(0, TAU), P: number[] = [], N: number[] = [], C: number[] = [], I: number[] = [], dark = hex('#2f5a2b'), light = hex('#86ab42');
    for (let i = 0; i < n; i++) {
      const a = turn + (i / n) * TAU + this.r(-0.25, 0.25), d: V3 = [Math.cos(a), 0, Math.sin(a)], side: V3 = [-d[2], 0, d[0]], reach = size * this.r(0.75, 1.1), steps = LOW ? 2 : 6, o = P.length / 3;
      for (let j = 0; j <= steps; j++) { const t = j / steps, q = plus(plus(p, d, reach * t), [0, size * (1.15 * t - 0.95 * t * t), 0]), w = size * (j % 2 ? 0.17 : 0.07) * Math.sin(Math.min(1, t * 1.05 + 0.12) * Math.PI) + 0.008, c = blend(dark, light, t * 0.8 + this.r(0, 0.2)); for (const e of [-1, 1]) { P.push(...plus(plus(q, side, e * w), [0, -w * 0.35, 0])); N.push(...unit([d[0] * 0.3 + side[0] * e * 0.3, 1, d[2] * 0.3 + side[2] * e * 0.3])); C.push(...tone(c, e > 0 ? 1.12 : 0.88)); } if (j) { const m = o + j * 2; I.push(m - 2, m - 1, m, m - 1, m + 1, m); } }
    }
    this.leaves.tris(P, N, P.flatMap((v, i) => (i % 3 === 0 ? [v, P[i + 2]!] : [])), I, { color: dark, kind: 'leaf' }, C);
  }
  flowers(p: V3, spread: number, count: number): void {
    const P: number[] = [], N: number[] = [], C: number[] = [], I: number[] = [], hue = hex(['#f7ead0', '#d98fb0', '#7c8fe0', '#f2c14e'][Math.floor(this.r(0, 3.99))]!), eye = hex('#f0a63a'), green = hex('#4c7d33');
    for (let i = 0; i < count; i++) {
      const x = p[0] + this.r(-1, 1) * spread, z = p[2] + this.r(-1, 1) * spread, h = this.r(0.14, 0.34), r = this.r(0.05, 0.085), o = P.length / 3, lean = this.r(-0.06, 0.06), top: V3 = [x + lean, p[1] + h, z + lean];
      P.push(x - 0.012, p[1] - 0.03, z, x + 0.012, p[1] - 0.03, z, ...top); I.push(o, o + 1, o + 2);
      const b = this.r(0, TAU), l = h * 0.75; P.push(x - 0.02, p[1] - 0.02, z, x + 0.02, p[1] - 0.02, z, x + Math.cos(b) * l * 0.7, p[1] + l * 0.55, z + Math.sin(b) * l * 0.7); I.push(o + 3, o + 4, o + 5);
      for (let j = 0; j < 6; j++) { N.push(0, 1, 0); C.push(...green); }
      P.push(...plus(top, [0, 0.012, 0.012])); N.push(0, 1, 0); C.push(...eye);
      const petals = LOW ? 5 : 10;
      for (let j = 0; j < petals; j++) { const a = (j / petals) * TAU, q = j % 2 && !LOW ? r * 0.68 : r; P.push(top[0] + Math.cos(a) * q, top[1] + Math.sin(a) * q * 0.7, top[2] + Math.sin(a) * q * 0.7 + 0.01); N.push(0, 0.8, 0.6); C.push(...tone(hue, j % 2 ? 0.8 : 1.05)); I.push(o + 6, o + 7 + j, o + 7 + ((j + 1) % petals)); }
    }
    this.leaves.tris(P, N, P.flatMap((v, i) => (i % 3 === 0 ? [v, P[i + 1]!] : [])), I, { color: hue, kind: 'plain' }, C);
  }
  /** Ivy hanging from a point. */
  trail(p: V3, w: number, long: number): void { const n = Math.max(2, Math.round(long / 0.32)); for (let i = 0; i < n; i++) this.ivy.push({ c: [p[0] + this.r(-0.12, 0.12), p[1] - (i / n) * long, p[2] + this.r(-0.12, 0.12)], r: w * mix(1, 0.45, i / n) * this.r(0.8, 1.15), squash: 1.1 }); }
  /** A wind-shaped crown: flat clouds of leaves, each on its own bent branch. */
  crown(k: Kit, top: V3, size: number): void {
    const n = 4, turn = this.r(0, TAU);
    this.crowns.push({ c: plus(top, [0, size * 0.35, 0]), r: size * 0.62, squash: 0.5 });
    for (let i = 0; i < n; i++) {
      const a = turn + (i / n) * TAU + this.r(-0.4, 0.4), out = size * this.r(0.7, 1.15), c = plus(top, [Math.cos(a) * out, size * (0.15 - i * 0.27), Math.sin(a) * out]), r = size * this.r(0.42, 0.6);
      this.crowns.push({ c, r, squash: 0.42 }, { c: plus(c, [Math.cos(a + 1.3) * r * 0.8, r * 0.12, Math.sin(a + 1.3) * r * 0.8]), r: r * 0.62, squash: 0.45 });
      k.tube([plus(top, [0, -size * (0.35 + i * 0.27), 0]), plus(blend(top, c, 0.55), [0, -size * 0.32, 0]), plus(c, [0, -r * 0.2, 0])], (t) => size * mix(0.05, 0.02, t), { color: tone(CHIPS[5]!, 0.85), kind: 'wood' }, 4, false);
    }
  }
  pad(p: V3, r: number, flower: boolean): void {
    const n = LOW ? 6 : 9, turn = this.r(0, TAU), P: number[] = [...p], N: number[] = [0, 1, 0], C: number[] = [], I: number[] = [], c = blend(hex('#3f7040'), hex('#8fae4a'), this.r());
    C.push(...tone(c, 1.15));
    for (let i = 0; i <= n; i++) { const a = turn + (i / n) * (TAU - 0.5); P.push(p[0] + Math.cos(a) * r, p[1] + (i % 3 === 0 ? 0.03 : 0.006) * r * 4, p[2] + Math.sin(a) * r); N.push(Math.cos(a) * 0.2, 1, Math.sin(a) * 0.2); C.push(...tone(c, 0.8)); if (i) I.push(0, i + 1, i); }
    this.leaves.tris(P, N, P.flatMap((v, i) => (i % 3 === 0 ? [v, P[i + 2]!] : [])), I, { color: c, kind: 'leaf' }, C);
    if (!flower) return;
    const Q: number[] = [], M: number[] = [], K: number[] = [], J: number[] = [];
    for (let ring = 0; ring < 2; ring++) for (let i = 0; i < 6; i++) { const a = (i + ring * 0.5) * (TAU / 6), o = Q.length / 3, out = ring ? 0.07 : 0.15, up = ring ? 0.17 : 0.1; for (const [w, s] of [[-0.3, 0.5], [0.3, 0.5], [0, 1]] as const) { Q.push(p[0] + Math.cos(a + w) * out * s, p[1] + 0.03 + up * s, p[2] + Math.sin(a + w) * out * s); M.push(Math.cos(a) * 0.5, 0.8, Math.sin(a) * 0.5); K.push(...tone(hex(s < 1 ? '#f3c7d2' : '#fff1e4'), 1)); } J.push(o, o + 1, o + 2); }
    this.leaves.tris(Q, M, Q.flatMap((v, i) => (i % 3 === 0 ? [v, Q[i + 2]!] : [])), J, { color: c, kind: 'plain' }, K);
  }
  reed(p: V3, h: number): void { const a = this.r(0, TAU), l = this.r(0.1, 0.4) * h, w = 0.024, c = blend(hex('#4d6b34'), hex('#b3a552'), this.r()), t: V3 = [p[0] + Math.cos(a) * l, p[1] + h, p[2] + Math.sin(a) * l], m = plus(blend(p, t, 0.55), [0, h * 0.1, 0]); this.leaves.tris([p[0] - w, p[1], p[2], p[0] + w, p[1], p[2], m[0] - w, m[1], m[2], m[0] + w, m[1], m[2], ...t], Array.from({ length: 5 }, () => [0, 0.7, 0.7]).flat(), [0, 0, 1, 0, 0, 1, 1, 1, 0, 2], [0, 1, 2, 1, 3, 2, 2, 3, 4], { color: c, kind: 'leaf' }); }
  /** A thick arc nobody walks through. */
  bar(a0: number, a1: number, r0: number, r1: number, y0: number, y1: number): void {
    const n = Math.max(1, Math.ceil(((a1 - a0) * ARC) / 4)), step = (a1 - a0) / n;
    for (let i = 0; i < n; i++) { const a = a0 + (i + 0.5) * step, p = damPoint(a, (r0 + r1) / 2); this.solids.push({ x: p[0], z: p[2], y0, y1, r: 2.4, hw: (step / 2) * r1 + 0.03, hd: (r1 - r0) / 2, yaw: -a }); }
  }
}

const NOOK_S = PLACES.nook.angle * ARC, NOOK_HALF = 2.7, NOOK_TOP = 3.1;
const inNook = (s: number, h: number, pad = 0) => Math.abs(s - NOOK_S) < NOOK_HALF + pad && h < NOOK_TOP + pad;
const inSlot = (s: number, h: number, pad = 0.25) => h > TOP - 1.7 && FALLS.some((f) => Math.abs(s - f.angle * ARC) < f.width / 2 + pad);
const underFall = (s: number, pad = 0.6) => FALLS.some((f) => Math.abs(s - f.angle * ARC) < f.width / 2 + pad);

/** Where logs are stacked end-on, like firewood. Metres along the wall, height, half-sizes. */
const CORDS = [{ s: -37.6, h: 8.4, w: 3.0, t: 1.7 }, { s: -6.4, h: 3.0, w: 3.0, t: 1.8 }, { s: 3.5, h: 10.2, w: 2.8, t: 1.5 }, { s: 16.8, h: 6.6, w: 1.9, t: 2.2 }, { s: 48, h: 10.4, w: 3.0, t: 1.7 }];
const inCord = (s: number, h: number, k = 0.62) => CORDS.some((c) => ((s - c.s) / c.w) ** 2 + ((h - c.h) / c.t) ** 2 < k);

// ---- Who lives here. `s` is metres along the wall from due north, `h` the height of the floor.
/** A plank house on brackets. `gable` turns its pointed end to the town, `eaves` its long roof. */
interface House { kind: 'gable' | 'eaves'; s: number; h: number; w: number; t: number; d: number; rise: number; phase: number; balcony?: boolean; chimney?: number; front: ('door' | Shape)[] }
interface Barrel { kind: 'barrel'; s: number; h: number; r: number; d: number; phase: number; door?: boolean; guest?: boolean }
interface Hole { kind: 'hole'; s: number; h: number; w: number; t: number; shape: Shape; phase: number; guest?: boolean; flowers?: boolean }
interface Porch { kind: 'door'; s: number; h: number; phase: number }
type Home = House | Barrel | Hole | Porch;

const HOMES: Home[] = [
  // West of the tree: the big crooked family.
  { kind: 'gable', s: -20.6, h: 5.3, w: 3.5, t: 2.3, d: 1.7, rise: 2.0, phase: 0.42, balcony: true, chimney: 1, front: ['arch', 'door'] },
  { kind: 'barrel', s: -15.4, h: 2.0, r: 1.45, d: 1.9, phase: 0.39, door: true },
  { kind: 'eaves', s: -13.0, h: 7.5, w: 4.0, t: 2.0, d: 1.3, rise: 1.5, phase: 0.47, chimney: -1, front: ['square', 'square', 'door'] },
  { kind: 'gable', s: -23.6, h: 10.0, w: 2.3, t: 1.8, d: 1.1, rise: 1.5, phase: 0.55, front: ['arch'] },
  { kind: 'barrel', s: -17.4, h: 10.1, r: 1.0, d: 1.3, phase: 0.5, guest: true },
  { kind: 'door', s: -20.4, h: 0.05, phase: 0.37 },
  { kind: 'hole', s: -18.7, h: 0.95, w: 0.9, t: 0.95, shape: 'square', phase: 0.38, flowers: true },
  { kind: 'hole', s: -22.4, h: 3.0, w: 0.75, t: 0.75, shape: 'round', phase: 0.41 },
  { kind: 'hole', s: -11.6, h: 4.7, w: 1.05, t: 1.15, shape: 'arch', phase: 0.44, flowers: true },
  { kind: 'hole', s: -9.9, h: 6.9, w: 0.6, t: 0.6, shape: 'round', phase: 0.52 },
  { kind: 'hole', s: -14.6, h: 11.5, w: 1.3, t: 0.66, shape: 'half', phase: 0.57 },
  { kind: 'hole', s: -10.6, h: 11.2, w: 0.62, t: 1.15, shape: 'tall', phase: 0.6 },
  // East: homes above and below the stair, so you climb through the neighbourhood.
  { kind: 'gable', s: 22.4, h: 5.0, w: 3.2, t: 2.2, d: 1.5, rise: 1.9, phase: 0.5, balcony: true, front: ['door', 'square'] },
  { kind: 'barrel', s: 27.6, h: 2.3, r: 1.35, d: 1.7, phase: 0.46, door: true },
  { kind: 'eaves', s: 32.0, h: 2.4, w: 3.0, t: 1.9, d: 1.2, rise: 1.3, phase: 0.53, front: ['arch', 'round'] },
  { kind: 'eaves', s: 33.2, h: 10.4, w: 3.1, t: 1.8, d: 1.3, rise: 1.3, phase: 0.62, chimney: 1, front: ['square', 'arch'] },
  { kind: 'barrel', s: 37.6, h: 8.6, r: 1.0, d: 1.2, phase: 0.66, guest: true },
  { kind: 'barrel', s: 28.7, h: 11.7, r: 0.85, d: 1.1, phase: 0.64 },
  { kind: 'door', s: 35.4, h: stairY(35.4 / ARC) + 0.02, phase: 0.58 },
  { kind: 'door', s: 26.4, h: stairY(26.4 / ARC) + 0.02, phase: 0.63 },
  { kind: 'hole', s: 24.6, h: 1.3, w: 0.9, t: 0.95, shape: 'square', phase: 0.45, flowers: true },
  { kind: 'hole', s: 19.4, h: 3.0, w: 0.7, t: 0.7, shape: 'round', phase: 0.48 },
  { kind: 'hole', s: 18.9, h: 8.9, w: 1.0, t: 1.1, shape: 'arch', phase: 0.56, flowers: true },
  { kind: 'hole', s: 26.8, h: 6.9, w: 1.2, t: 0.62, shape: 'half', phase: 0.55 },
  { kind: 'hole', s: 30.2, h: 5.9, w: 0.6, t: 1.1, shape: 'tall', phase: 0.57 },
  // Far west: early risers, low down by the hill.
  { kind: 'gable', s: -45.0, h: 2.6, w: 3.0, t: 2.1, d: 1.6, rise: 1.8, phase: 0.72, balcony: true, front: ['door', 'round'] },
  { kind: 'barrel', s: -50.4, h: 4.3, r: 1.3, d: 1.6, phase: 0.76, door: true },
  { kind: 'eaves', s: -47.4, h: 8.3, w: 3.4, t: 1.9, d: 1.2, rise: 1.3, phase: 0.8, chimney: 1, front: ['square', 'arch', 'square'] },
  { kind: 'hole', s: -41.8, h: 5.4, w: 0.8, t: 0.8, shape: 'round', phase: 0.74 },
  { kind: 'hole', s: -42.6, h: 1.1, w: 0.95, t: 0.95, shape: 'square', phase: 0.7, flowers: true },
  { kind: 'hole', s: -53.2, h: 9.2, w: 0.95, t: 1.05, shape: 'arch', phase: 0.84 },
  { kind: 'hole', s: -43.0, h: 10.2, w: 0.62, t: 0.62, shape: 'round', phase: 0.82 },
  // Two night owls who like it quiet.
  { kind: 'hole', s: 54.6, h: 7.6, w: 0.95, t: 1.05, shape: 'arch', phase: 0.92 },
  { kind: 'hole', s: 5.8, h: 5.4, w: 0.7, t: 0.7, shape: 'round', phase: 0.35 },
];
const size = (o: Home): [half: number, y0: number, y1: number] => (o.kind === 'barrel' ? [o.r, o.h - 0.1, o.h + o.r * 2] : o.kind === 'door' ? [0.7, o.h, o.h + 1.9] : o.kind === 'hole' ? [o.w / 2 + 0.1, o.h - 0.1, o.h + o.t + 0.1] : [o.w / 2, o.h - 0.2, o.h + o.t + o.rise]);
/** True where a home needs the wall kept clear. */
const inHome = (s: number, h: number, pad = 0.2) => HOMES.some((o) => { const [w, a, b] = size(o); return Math.abs(s - o.s) < w + pad && h > a - pad && h < b + pad; });

/** Bark colour drifts along the wall in patches; the foot is darker and wetter. */
function bark(y: Yard, s: number, h: number): V3 {
  const pick = fbm(s * 0.085 + 4, h * 0.2, 6, 2) * 1.6 - 0.3 + y.r(-0.09, 0.09), c = CHIPS[Math.floor(clamp(pick, 0, 0.999) * CHIPS.length)]!;
  const plain = tone(blend(tone(c, 0.66), c, smoothstep(0, 4.5, h)), mix(0.9, 1.1, h / TOP));
  // Only a few lamps can shine at once, so the glow of each home is also painted into the logs beside it.
  let near = 0;
  for (const o of HOMES) { const [w, a, b] = size(o), dx = Math.max(0, Math.abs(s - o.s) - w), dy = Math.max(0, a - h, h - b); near = Math.max(near, Math.exp(-(dx * dx + dy * dy) / 1.5)); }
  return blend(plain, [plain[0] * 1.6 + 0.05, plain[1] * 1.25 + 0.015, plain[2] * 0.95], near * 0.75);
}

function* buildWall(y: Yard): Generator<void> {
  const S0 = DAM.west * ARC, S1 = DAM.east * ARC;
  // Mud and moss packed behind the timber, so no gap ever shows daylight.
  const cols = LOW ? 36 : 110, rows = LOW ? 5 : 10;
  for (let part = 0; part < 3; part++) {
    yield;
    const lo = [S0, -0.55 * ARC, 0.38 * ARC][part]!, hi = [-0.55 * ARC, 0.38 * ARC, S1][part]!, n = Math.round((cols * (hi - lo)) / (S1 - S0)), P: number[] = [], N: number[] = [], T: number[] = [], C: number[] = [], I: number[] = [];
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= n; i++) {
      const s = mix(lo, hi, i / n), h = mix(-0.6, TOP - 0.45, j / rows), p = onWall(s, h, -0.22 + swell(s, h) + fbm(s * 0.5, h * 0.5, 2, 2) * 0.3), a = s / ARC;
      P.push(...p); N.push(...unit(plus(inward(a), [0, 0.35, 0]))); T.push(s, h); C.push(...blend(MUD, MOSS, fbm(s * 0.2, h * 0.3, 9, 2) * 0.8));
      if (i < n && j < rows && !inNook(mix(lo, hi, (i + 0.5) / n), h + 0.6, -0.2)) { const o = j * (n + 1) + i; I.push(o, o + 1, o + n + 2, o, o + n + 2, o + n + 1); }
    }
    y.kits[part]!.tris(P, N, T, I, { color: MUD, kind: 'leaf', moss: 0.9 }, C);
  }

  // Stack timber the way it would really settle: each log lies on whatever is lowest.
  const cell = 0.4, pile = new Float32Array(Math.ceil((S1 - S0) / cell)).fill(-0.5), coarse = LOW ? 1.8 : tier === 'mid' ? 1.18 : 1;
  for (let guard = 0; guard < 4000; guard++) {
    yield;
    let low = 0;
    for (let i = 1; i < pile.length; i++) if (pile[i]! < pile[low]! - 0.02) low = i;
    const h = pile[low]!, up = clamp(h / TOP);
    if (h > TOP - 0.85) break;
    const big = y.r() < mix(0.2, 0.06, up), r = Math.min(TOP - 0.45 - h, (big ? y.r(0.38, 0.47) : mix(0.3, 0.2, up) * y.r(0.68, 1.32)) * coarse) , len = (big ? y.r(5, 9) : y.r(2.2, 5.4)) * (LOW ? 1.35 : 1);
    let i0 = low - Math.floor(y.r(0.1, 0.9) * (len / cell)), i1 = i0 + Math.round(len / cell);
    // Slide along until nothing taller stands in the way.
    while (i0 < low && pile[Math.max(0, i0)]! > h + r * 1.6) i0++;
    while (i1 > low + 1 && pile[Math.min(pile.length - 1, i1)]! > h + r * 1.6) i1--;
    i0 = Math.min(pile.length - 3, Math.max(0, i0)); i1 = Math.min(pile.length - 1, Math.max(i0 + 2, i1));
    const third = Math.max(1, Math.floor((i1 - i0) / 3)), top = (a: number, b: number) => { let m = -1; for (let i = a; i <= b; i++) m = Math.max(m, pile[i]!); return m; };
    let left = top(i0, i0 + third), right = top(i1 - third, i1); const mid = top(i0 + third, i1 - third);
    const slope = clamp((right - left) / ((i1 - i0) * cell), -0.24, 0.24) * (i1 - i0) * cell, centre = Math.max((left + right) / 2, mid - r * 0.4);
    // Nothing may rise past the deck: from the crest its hollow back would show.
    const roof = TOP - 0.45 - r;
    left = Math.min(roof, centre - slope / 2 + r * 0.88); right = Math.min(roof, centre + slope / 2 + r * 0.88);
    for (let i = i0; i <= i1; i++) pile[i] = Math.max(pile[i]!, mix(left, right, (i - i0) / (i1 - i0)) + r * 0.86);
    const hm = (left + right) / 2, from = S0 + i0 * cell + 0.06, to = S0 + i1 * cell + cell - 0.06;
    // Break round openings rather than leave a hole beside them.
    let runs: [number, number][] = [[from, to]];
    for (const [c, half] of [...(hm < NOOK_TOP + 0.35 ? [[NOOK_S, NOOK_HALF + 0.1]] : []), ...(hm > TOP - 1.9 ? FALLS.map((f) => [f.angle * ARC, f.width / 2 + 0.35]) : [])] as [number, number][]) runs = runs.flatMap(([p, q]) => (q < c - half || p > c + half ? [[p, q]] : [[p, c - half], [c + half, q]]) as [number, number][]);
    for (const [s0, s1] of runs) {
      const sm = (s0 + s1) / 2, a = sm / ARC, at = (s: number) => mix(left, right, (s - from) / (to - from));
      // Nobody sees what is behind a house.
      if (s1 - s0 < 0.6 || inCord(sm, hm, 0.5) || HOMES.some((o) => { const [w, lo, hi] = size(o); return o.kind !== 'hole' && o.kind !== 'door' && s0 > o.s - w && s1 < o.s + w && hm > lo && hm < hi - 0.6; })) continue;
      const homely = Array.from({ length: 13 }, (_, i) => mix(s0, s1, i / 12)).some((s) => inHome(s, at(s), Math.max(0.1, r * 0.6))), tight = nearStair(sm, hm), push = homely ? Math.min(-0.3, 0.1 - r) : (tight ? 0 : y.r(-0.12, 0.26)) + (big ? 0.1 : 0), roll = tight || homely ? 0.2 : 1, sag = y.r(-0.02, 0.012) * (s1 - s0);
      const wet = underFall(sm) ? 0.62 : 1, c = tone(bark(y, sm, hm), wet);
      log(y.kit(a), (LOW ? [[s0, at(s0)] as const, [s1, at(s1)] as const] : [[s0, at(s0)] as const, [sm, at(sm) + sag] as const, [s1, at(s1)] as const]).map(([s, h]) => onWall(s, h, push + swell(s, h) * roll)), (t) => r * mix(1.06, 0.92, t), {
        tone: c, shade: mix(0.74, 1.06, clamp((push + 0.3) / 0.55)), moss: clamp(mix(0.95, 0.2, up * 1.4) + (wet < 1 ? 0.4 : 0)), sides: LOW ? 3 : 5, shell: inward(a), tipA: y.r(0.6, 1.4), tipB: y.r(0.6, 1.4), fresh: mix(0.25, 1, smoothstep(0.35, 0.7, fbm(sm * 0.06, hm * 0.15, 21, 2))),
      });
    }
  }

  // Sheaves: bundles thrown on together, each with its own lean and colour. They are the wall's brushstrokes.
  const taken: [number, number, number][] = [];
  for (let i = 0; i < 260 && taken.length < (LOW ? 11 : 26); i++) {
    yield;
    const s = y.r(S0 + 3, S1 - 3), h = y.r(1.8, TOP - 2.4), reach = y.r(1.6, 2.8);
    if (taken.some(([q, v, w]) => Math.hypot(s - q, (h - v) * 1.4) < (w + reach) * 0.92) || Math.abs(s) < 6 && h > 5) continue;
    const lean = (y.r() < 0.5 ? -1 : 1) * y.r(0.28, 1.15), dx = Math.cos(lean), dy = Math.sin(lean), c = bark(y, s, h), n = Math.round(y.r(4, LOW ? 5 : 9)), fresh = y.r(0.6, 1);
    let across = -reach * 0.6, laid = 0;
    for (let j = 0; j < n; j++) {
      const r = y.r(0.1, 0.25) * (LOW ? 1.25 : 1), len = y.r(0.75, 1.2) * reach * 1.7, slip = y.r(-0.5, 0.5), tilt = y.r(-0.06, 0.06);
      across += r;
      const cs = s - dy * across + dx * slip, ch = h + dx * across + dy * slip, ex = (dx - dy * tilt) * len / 2, ey = (dy + dx * tilt) * len / 2, spots = [-1, -0.5, 0, 0.5, 1].map((q) => [cs + ex * q, ch + ey * q] as const);
      across += r * 0.96;
      if (spots.some(([q, v]) => v < 0.25 || v > TOP - 0.5 || inNook(q, v, 0.4) || inSlot(q, v + 0.6, 0.5) || inCord(q, v, 0.8) || nearStair(q, v) || inHome(q, v, 0.25) || underFall(q, 0.3))) continue;
      const out = 0.42 + r * 1.1 + y.r(0, 0.1);
      log(y.kit(s / ARC), (LOW ? [0, 4] : [0, 2, 4]).map((i) => { const [q, v] = spots[i]!; return onWall(q, v, out + swell(q, v)); }), (t) => r * mix(1.1, 0.84, t), { tone: tone(c, y.r(0.92, 1.24)), sides: LOW ? 3 : 5, moss: mix(0.55, 0.1, h / TOP), tipA: y.r(1, 1.9), tipB: y.r(1, 1.9), fresh });
      laid++;
    }
    if (laid) taken.push([s, h, reach]);
  }

  // Log ends pointing at you, alone and stacked.
  const end = (s: number, h: number, r: number, out: number, fresh: number) => {
    const a = s / ARC, from = onWall(s, h, -0.1), aim: V3 = plus(plus(inward(a), [0, y.r(-0.14, 0.2), 0]), [Math.cos(a), 0, Math.sin(a)], y.r(-0.2, 0.2));
    log(y.kit(a), [from, plus(from, unit(aim), out + 0.45 + swell(s, h))], () => r, { tone: bark(y, s, h), sides: LOW ? 4 : r > 0.2 ? 7 : 5, moss: mix(0.8, 0.2, h / TOP), tipB: y.r(0.45, 0.9), fresh });
  };
  for (const c of CORDS) {
    yield;
    const placed: [number, number, number][] = [];
    for (let i = 0; i < 900 * RICH; i++) {
      const s = c.s + y.r(-1, 1) * c.w, h = c.h + y.r(-1, 1) * c.t, r = y.r(0.15, i < 200 ? 0.46 : 0.27) * (LOW ? 1.3 : 1);
      if (((s - c.s) / c.w) ** 2 + ((h - c.h) / c.t) ** 2 > 1 || nearStair(s, h) || inHome(s, h) || placed.some(([q, v, w]) => Math.hypot(s - q, h - v) < (r + w) * 0.97)) continue;
      placed.push([s, h, r]);
      end(s, h, r, y.r(0.05, 0.4), y.r(0.6, 1));
    }
  }
  for (let i = 0; i < 116 * RICH; i++) {
    yield;
    const s = y.r(S0, S1), h = 0.6 + Math.pow(y.r(), 0.85) * (TOP - 1.6), r = y.r(0.1, 0.36);
    if (inNook(s, h, 0.6) || inSlot(s, h + 0.4) || nearStair(s, h) || inCord(s, h, 1) || inHome(s, h, r + 0.1)) continue;
    end(s, h, r, y.r(0.15, 0.8), y.r(0.65, 1));
  }
  // The crest is capped by one long line of heavy logs, broken only where water leaves and the stair arrives.
  const gaps = [...FALLS.map((f) => [f.angle * ARC - f.width / 2 - 0.45, f.angle * ARC + f.width / 2 + 0.45] as const), [0.348 * ARC, 0.468 * ARC] as const].sort((p, q) => p[0] - q[0]);
  let at = S0;
  for (const [from, to] of [...gaps, [S1, S1] as const]) {
    yield;
    const n = Math.round((from - at) / 5.2);
    for (let i = 0; i < n; i++) {
      const s = mix(at, from, i / n), t = mix(at, from, (i + 1) / n) - 0.12, mid = (s + t) / 2 + y.r(-0.4, 0.4);
      log(y.kit(mid / ARC), curve([onWall(s, TOP - 0.46, 0.05), onWall(mid, TOP - 0.42 + y.r(-0.05, 0.05), 0.14), onWall(t, TOP - 0.46, 0.05)], LOW ? 1 : 2), (v) => 0.4 * mix(1.08, 0.92, v), { tone: tone(CHIPS[y.r() < 0.5 ? 4 : 1]!, 1.02), sides: LOW ? 5 : 8, moss: 0.35, tipA: 0.8, tipB: 0.8, fresh: 0.8 });
    }
    at = to;
  }
}

/** Whole trunks: props leaning on the wall, and two that were built in roots and all. */
function* buildTrunks(y: Yard): Generator<void> {
  for (const [s, base, h, r, lean] of [[-57, 36.2, 9.4, 0.5, 1.2], [-39.4, 35.0, 10.6, 0.62, -1.6], [-33.2, 35.6, 8.2, 0.46, -1.1], [-7.6, 35.4, 11.8, 0.6, 1.5], [8.6, 35.8, 8.6, 0.48, -1.2], [16.6, 35.2, 11.4, 0.6, 0.8], [57.6, 36.4, 8.4, 0.5, -1.0]] as const) {
    yield;
    const foot = damPoint(s / ARC, base), g = groundHeight(foot[0], foot[2]), top = onWall(s + lean, h, 0.75 + r), k = y.kit(s / ARC), a = s / ARC;
    const pts = curve([[foot[0], g - 0.5, foot[2]], plus(blend([foot[0], g, foot[2]], top, 0.34), [Math.cos(a), 0, Math.sin(a)], y.r(-0.25, 0.25)), plus(blend([foot[0], g, foot[2]], top, 0.7), inward(a), 0.18), top], LOW ? 1 : 3);
    log(k, pts, (t) => r * (1 + 0.75 * Math.exp(-t * 11)) * mix(1.05, 0.72, t), { tone: tone(CHIPS[4]!, 0.92), sides: LOW ? 6 : 11, kind: 'bark', moss: 0.65, tipB: 1.5, fresh: 0.9 });
    // A forked branch at the top cradles the wall.
    for (const q of [-1, 1]) pole(k, plus(top, [0, -1.5, 0]), onWall(s + lean + q * 1.3, h + 0.5, 0.5), r * 0.5, r * 0.36, { tone: tone(CHIPS[4]!, 0.85), moss: 0.3, tipA: 0 });
    for (let i = 0; i < (LOW ? 3 : 6); i++) { const b = (i / 6) * TAU + y.r(0, 0.6), d = r * y.r(1.7, 2.3), x = foot[0] + Math.cos(b) * d, z = foot[2] + Math.sin(b) * d; boulder(k, [x, groundHeight(x, z) + 0.12, z], y.r(0.28, 0.6), 0.7, 0.9); }
    y.solids.push({ x: foot[0], z: foot[2], y0: g - 1, y1: g + 2.2, r: r * 1.9 });
    y.fern(plus(foot, inward(a), r * 2 + 0.5), 0.9);
  }
  for (const [s0, h0, s1, h1, r] of [[-1.5, 7.6, -29.0, 12.1, 0.62], [15.4, 2.2, 5.2, 7.4, 0.55], [57, 3.2, 43.4, 6.7, 0.6]] as const) {
    yield;
    const pts = curve([0, 0.33, 0.66, 1].map((t) => onWall(mix(s0, s1, t), mix(h0, h1, t) + Math.sin(t * Math.PI) * 0.5, 0.55 + swell(mix(s0, s1, t), h0))), LOW ? 1 : 4), k = y.kit((s0 + s1) / 2 / ARC);
    log(k, pts, (t) => r * mix(1.25, 0.68, Math.pow(t, 0.8)), { tone: tone(CHIPS[1]!, 0.95), sides: LOW ? 6 : 11, moss: 0.7, tipB: 1.6, fresh: 0.9 });
    // The root plate still holds stones.
    const at = pts[0]!, a = s0 / ARC, side: V3 = [Math.cos(a), 0, Math.sin(a)];
    for (let i = 0; i < (LOW ? 5 : 11); i++) {
      const b = (i / 11) * TAU * (LOW ? 2.2 : 1) + y.r(-0.2, 0.2), l = r * y.r(1.6, 2.5), dir = plus([0, Math.sin(b), 0], unit(plus(inward(a), side, Math.sign(s0 - s1) * 0.45)), Math.cos(b)), reach = plus(at, dir, l);
      if (dot(dir, inward(a)) < -0.55) continue;
      log(k, curve([plus(at, side, Math.sign(s1 - s0) * 0.5), plus(plus(at, dir, r * 0.9), side, Math.sign(s0 - s1) * 0.15), plus(plus(reach, side, Math.sign(s0 - s1) * y.r(0.1, 0.5)), [0, y.r(-0.3, 0.2), 0])], LOW ? 1 : 3), (t) => mix(r * 0.46, 0.08, t), { tone: tone(CHIPS[1]!, 1.0), sides: LOW ? 3 : 5, kind: 'bark', moss: 0.55 });
    }
    if (!LOW) for (let i = 0; i < 4; i++) boulder(k, plus(plus(at, inward(a), y.r(0, 0.5)), [y.r(-0.7, 0.7), y.r(-0.7, 0.7), 0]), y.r(0.14, 0.3), 0.8, 0.5);
  }
}

/** Boulders, stakes, moss and ferns, so the wall never meets bare ground. */
function* buildFoot(y: Yard): Generator<void> {
  const S0 = DAM.west * ARC + 2, S1 = DAM.east * ARC - 2;
  for (let s = S0; s < S1;) {
    yield;
    const big = Math.pow(y.r(), 2.2), r = 0.32 + big * 1.05, a = s / ARC, rad = DAM.foot - 0.42 - r * 0.25 + y.r(-0.15, 0.2), p = damPoint(a, rad), t = stairT(a);
    if (!inNook(s, 0, 1.0) && !(t > -0.06 && t < 0.24) && !HOMES.some((o) => o.h < 1 && Math.abs(o.s - s) < 1.2 + r) && y.r() < 0.86) boulder(y.kit(a), [p[0], groundHeight(p[0], p[2]) + r * 0.22, p[2]], r, y.r(0.62, 0.95), 0.95);
    s += r * y.r(0.9, 1.9) + (LOW ? 1.2 : 0);
  }
  // Banks of leaning logs driven in at the foot.
  for (const [s, n, lean] of [[-38.6, 7, 0.45], [-10.4, 8, -0.42], [10.6, 8, 0.46], [36.4, 5, 0.3], [-53.6, 6, 0.4]] as const) for (let i = 0; i < n; i++) {
    yield;
    const q = s + i * y.r(0.5, 0.62), r = y.r(0.17, 0.32), h = y.r(2.1, 4.2) * (1 - Math.abs(i - n / 2) * 0.06), foot = damPoint(q / ARC, DAM.foot - y.r(1.5, 1.9));
    if (nearStair(q + lean * h, h) || inHome(q + lean * h * 0.7, h * 0.7, 0.2)) continue;
    log(y.kit(q / ARC), [[foot[0], groundHeight(foot[0], foot[2]) - 0.3, foot[2]], plus(blend(foot, onWall(q + lean * h, h, 0.7 + r), 0.5), [0, y.r(-0.05, 0.1), 0]), onWall(q + lean * h, h, 0.62 + r)], (t) => r * mix(1.12, 0.94, t), { tone: tone(CHIPS[i % 2 ? 1 : 4]!, y.r(0.8, 1.05)), sides: LOW ? 5 : 8, moss: 0.55, tipB: 0.75, fresh: 1 });
  }
  for (let i = 0; i < 46 * (LOW ? 0.26 : RICH); i++) {
    yield;
    const s = y.r(S0, S1), p = damPoint(s / ARC, DAM.foot - y.r(0.9, 2.1)), t = stairT(s / ARC);
    if (inNook(s, 0, 0.6) || (t > -0.05 && t < 0.3) || underFall(s, 1.5)) continue;
    y.fern([p[0], groundHeight(p[0], p[2]), p[2]], y.r(0.55, 1.05));
  }
  // Green things that found a crack higher up.
  for (let i = 0; i < 80 * (LOW ? 0.2 : RICH); i++) {
    yield;
    const s = y.r(S0, S1), h = y.r(1.5, TOP - 1);
    if (nearStair(s, h) || inHome(s, h, 0.3) || inSlot(s, h, 0.4) || inNook(s, h, 0.5)) continue;
    const p = onWall(s, h, 0.55 + swell(s, h));
    if (i % 3 === 0) y.fern(p, y.r(0.35, 0.6)); else if (i % 3 === 1) y.flowers(p, 0.4, 5); else y.trail(p, y.r(0.5, 0.9), y.r(0.9, 2.6));
  }
}

type World = (x: number, y: number, z: number) => V3;
const pt = (s: number, h: number, out: number): V3 => onWall(s, h, out);

/** Shingles over a surface, on a dark sheet so no sky shows between them or from below. */
function thatch(k: Kit, surface: (u: number, v: number) => V3, across: number, up: number, color = hex(k.r() < 0.5 ? '#6d8745' : '#5c7a4a'), tile = LOW ? 0.85 : 0.45, cols = 1): void {
  const P: number[] = [], N: number[] = [], I: number[] = [], rows = 4;
  for (const face of [1, -1]) for (let i = 0; i <= rows; i++) for (let j = 0; j <= cols; j++) {
    P.push(...plus(surface(j / cols, i / rows), [0, -0.07, 0])); N.push(0, face, 0);
    if (i && j) { const o = P.length / 3 - 1, b = o - cols - 1; if (face > 0) I.push(b - 1, b, o, b - 1, o, o - 1); else I.push(b - 1, o, b, b - 1, o - 1, o); }
  }
  k.tris(P, N, P.flatMap((v, i) => (i % 3 === 0 ? [v, P[i + 1]!] : [])), I, { color: tone(color, LOW ? 0.55 : 0.4), kind: 'wood', moss: LOW ? 0.6 : 0, vary: 0.05 });
  tiles(k, surface, across, up, color, tile);
}
/** Overlapping green shingles: a face and a front edge each, since that is all anyone can see. */
function tiles(k: Kit, surface: (u: number, v: number) => V3, across: number, up: number, color: V3, tile: number): void {
  const rows = Math.max(3, Math.round(up / (tile * 0.62))), n = Math.max(3, Math.round(across / tile)), P: number[] = [], N: number[] = [], T: number[] = [], C: number[] = [], I: number[] = [];
  for (let r = 0; r < rows; r++) for (let i = 0; i <= n; i++) {
    const u = (i + (r % 2 ? 0 : 0.5) + k.r(-0.09, 0.09)) / n, v = r / rows;
    if (u < 0.002 || u > 0.998) continue;
    const p = surface(u, v), along = plus(surface(Math.min(1, u + 0.01), v), surface(Math.max(0, u - 0.01), v), -1), rise = unit(plus(surface(u, Math.min(1, v + 0.02)), surface(u, Math.max(0, v - 0.02)), -1));
    let nn = unit(cross(rise, along)); if (nn[1] < 0) nn = tone(nn, -1);
    const x = unit(plus(cross(nn, rise), rise, k.r(-0.08, 0.08))), w = (tile * k.r(0.86, 1.08)) / 2, l = tile * k.r(1.35, 1.7), lift = k.r(0.06, 0.1), low = plus(plus(p, rise, -l * 0.18), nn, lift + 0.03), high = plus(plus(p, rise, l * 0.82), nn, lift - l * 0.1), c = tone(color, k.r(0.76, 1.26)), o = P.length / 3, s = k.r(0, 30);
    for (const [q, e, m, k0] of [[low, 1, nn, 1.12], [low, -1, nn, 1.12], [high, -1, nn, 0.6], [high, 1, nn, 0.6]] as const) { P.push(...plus(q, x, e * w)); N.push(...unit(plus(m, x, e * 0.25))); C.push(...tone(c, k0)); T.push(q === low ? s : s + l, e * w + s); }
    for (const [e, d] of [[-1, 0], [1, 0], [1, 0.07], [-1, 0.07]] as const) { P.push(...plus(plus(low, x, e * w), nn, -d)); N.push(...tone(rise, -1)); C.push(...tone(c, d ? 0.4 : 0.85)); T.push(s + d, e * w + s); }
    I.push(o, o + 1, o + 2, o, o + 2, o + 3, o + 4, o + 5, o + 6, o + 4, o + 6, o + 7);
    // The bottom row hangs over the eave, so it needs an underside.
    if (r === 0) { const m = P.length / 3; for (const [q, e, d] of [[low, -1, 0.07], [low, 1, 0.07], [high, 1, 0], [high, -1, 0]] as const) { P.push(...plus(plus(q, x, e * w), nn, -d)); N.push(...tone(nn, -1)); C.push(...tone(c, 0.42)); T.push(s, e * w + s); } I.push(m, m + 1, m + 2, m, m + 2, m + 3); }
  }
  k.tris(P, N, T, I, { color, kind: 'shingle', moss: 0.75 }, C);
}

function rail(k: Kit, a: V3, b: V3, posts: number, tall: number, tail = true): void {
  for (let i = 0; i <= posts; i++) { const p = blend(a, b, i / posts); pole(k, plus(p, [0, -0.15, 0]), plus(p, [k.r(-0.04, 0.04), tall + k.r(-0.03, 0.1), k.r(-0.04, 0.04)]), 0.06, 0.05, { tone: TIMBER, sides: LOW ? 3 : 5, tipA: 0 }); }
  pole(k, plus(a, [0, tall * 0.92, 0]), plus(b, [0, tall * 0.92 + 0.03, 0]), 0.06, 0.05, { tone: tone(TIMBER, 1.15), sides: LOW ? 3 : 5 });
  if (tail) pole(k, plus(a, [0, tall * 0.5, 0]), plus(b, [0, tall * 0.46, 0]), 0.04, 0.035, { tone: tone(TIMBER, 0.95), sides: LOW ? 3 : 4 });
}

function ladder(k: Kit, a: V3, b: V3, side: V3): void {
  for (const q of [-0.24, 0.24]) pole(k, plus(a, side, q), plus(b, side, q * 0.86), 0.055, 0.045, { tone: tone(TIMBER, 1.1), sides: LOW ? 3 : 5 });
  const n = Math.round(Math.hypot(...plus(b, a, -1)) / 0.36);
  for (let i = 1; i < n; i++) { const p = blend(a, b, i / n); pole(k, plus(p, side, -0.31), plus(p, side, 0.31), 0.032, 0.03, { tone: tone(TIMBER, 1.25), sides: LOW ? 3 : 4, tipA: LOW ? 0 : 1, tipB: LOW ? 0 : 1 }); }
}

/** A lantern on a bracket, with real light. */
function bracket(y: Yard, k: Kit, world: World, x: number, h: number, z: number, phase: number, scale = 0.75, radius = 7): void {
  pole(k, [x, h + 0.02, z - 0.55], [x, h + 0.12, z + 0.1], 0.045, 0.035, { tone: DARK, sides: 4 });
  lantern(k, x, h + 0.04, z, scale, phase);
  y.lamp(world(x, h - 0.2 * scale, z + 0.12), radius, phase, 0.9);
}

function* buildHomes(y: Yard): Generator<void> {
  for (const o of HOMES) yield y.hang(o.s / ARC, o.h, 0, (k, world) => {
    const wood = tone(CHIPS[[1, 4, 0, 4][Math.abs(Math.round(o.s)) % 4]!]!, 1.05), seen = (x: number, h: number, z: number, shape: Shape, w: number, t: number, phase: number, extra: Parameters<typeof pane>[9] = {}) => { pane(k, x, h, z, shape, w, t, phase, tone(wood, 0.8), extra); y.glow(world(x, h + t / 2, z + 0.35), 0.7 + w * 1.5, phase, 0.6); };
    const pots = (x: number, h: number, z: number, w: number) => { plank(k, [x - w / 2, h - 0.12, z], [x + w / 2, h - 0.12, z], 0.24, 0.2, tone(TIMBER, 0.9)); for (let i = 0; i < 3; i++) y.flowers(world(x + (i / 2 - 0.5) * w * 0.8, h, z), 0.16, LOW ? 2 : 4); if (y.r() < 0.6) y.trail(world(x + w * 0.3, h - 0.1, z + 0.08), 0.26, 0.7); };
    if (o.kind === 'hole') {
      seen(0, 0, 0.42, o.shape, o.w, o.t, o.phase, { deep: 0.8, sill: !o.flowers && o.shape !== 'round', guest: o.guest });
      if (o.flowers) pots(0, -0.02, 0.66, o.w * 1.15);
      if (o.shape === 'square') for (const q of [-1, 1]) for (const e of [0, 1]) plank(k, [q * (o.w / 2 + 0.2 + e * 0.17), -0.04, 0.5 - e * 0.05], [q * (o.w / 2 + 0.2 + e * 0.17), o.t + 0.04, 0.5 - e * 0.05], 0.16, 0.05, tone(wood, 0.95), 0, [0, 0, 1]);
      return;
    }
    if (o.kind === 'door') {
      door(k, 0, 0, 0.45, 0.95, 1.65, o.phase, tone(wood, 1.1));
      y.glow(world(0, 1, 0.9), 0.9, o.phase, 0.5);
      thatch(k, (u, v) => [(u - 0.5) * 1.9, 1.86 + v * 0.55 + 0.1 * (2 * u - 1) ** 2, 1.25 - v * 1.0], 1.9, 1.1);
      for (const q of [-1, 1]) pole(k, [q * 0.78, 1.25, 0.3], [q * 0.78, 1.9, 1.05], 0.05, 0.045, { tone: TIMBER, sides: 4 });
      bracket(y, k, world, 0.98, 1.62, 0.75, o.phase, 0.62, 6);
      return;
    }
    if (o.kind === 'barrel') {
      // A hollow log, pushed out of the wall, with a front wall set back inside the bite.
      const n = LOW ? 9 : 16, R = o.r, cy = R, rag = Array.from({ length: n + 1 }, () => k.r(0.94, 1.05)), P: number[] = [], N: number[] = [], C: number[] = [], ring = (i: number, r: number, z: number): V3 => { const a = (i / n) * TAU, q = rag[i % n]!; return [Math.cos(a) * r * q, cy + Math.sin(a) * r * q, z]; };
      log(k, line([0, cy, -0.6], [0, cy, o.d], 3), () => R, { tone: tone(wood, 0.92), sides: n, moss: 0.75 });
      const tri = (a: V3, b: V3, c: V3, ca: V3, cb: V3, cc: V3) => { const nn = unit(cross(plus(b, a, -1), plus(c, a, -1))); P.push(...a, ...b, ...c); N.push(...nn, ...nn, ...nn); C.push(...ca, ...cb, ...cc); };
      for (let i = 0; i < n; i++) {
        const c1 = i % 3 ? PALE : HONEY, z1 = o.d + 0.1 + (i % 2) * 0.05, z2 = o.d + 0.1 + ((i + 1) % 2) * 0.05;
        const a = ring(i, R * 0.99, o.d), b = ring(i + 1, R * 0.99, o.d), c = ring(i, R * 0.87, z1), d = ring(i + 1, R * 0.87, z2), e = ring(i, R * 0.76, o.d - 0.02), f = ring(i + 1, R * 0.76, o.d - 0.02), g = ring(i, R * 0.75, o.d - 0.5), h = ring(i + 1, R * 0.75, o.d - 0.5);
        tri(a, b, c, GROOVE, GROOVE, c1); tri(b, d, c, GROOVE, HONEY, c1); tri(c, d, e, c1, HONEY, GROOVE); tri(d, f, e, HONEY, GROOVE, GROOVE); tri(e, f, g, GROOVE, GROOVE, DARK); tri(f, h, g, GROOVE, DARK, DARK);
      }
      k.tris(P, N, P.flatMap((v, i) => (i % 3 === 0 ? [v, P[i + 1]!] : [])), Array.from({ length: P.length / 3 }, (_, i) => i), { color: PALE, kind: 'wood' }, C);
      const m = LOW ? 4 : 7, zf = o.d - 0.34, rr = R * 0.8;
      for (let i = 0; i < m; i++) { const x = ((i + 0.5) / m - 0.5) * rr * 1.96, t = Math.sqrt(Math.max(0.02, rr * rr - x * x)); plank(k, [x, cy - t, zf], [x, cy + t, zf], (rr * 1.98) / m, 0.08, tone(wood, 1.1), 0, [0, 0, 1]); }
      if (o.door) {
        door(k, -R * 0.24, cy - R * 0.68, zf + 0.06, R * 0.62, R * 1.16, o.phase, tone(wood, 1.25));
        seen(R * 0.42, cy - R * 0.12, zf + 0.06, 'round', R * 0.4, R * 0.4, o.phase, { deep: 0.05 });
        plank(k, [-R * 0.85, cy - R * 0.74, o.d + 0.12], [R * 0.55, cy - R * 0.74, o.d + 0.12], 0.75, 0.1, tone(wood, 1.15), 0.2);
        bracket(y, k, world, R * 0.92, cy + R * 0.42, o.d + 0.42, o.phase, 0.66);
      } else seen(0, cy - R * 0.5, zf + 0.06, 'round', R * 1.02, R * 1.02, o.phase, { deep: 0.05, guest: o.guest });
      // Turf hat.
      const cap: number[] = [], cn: number[] = [], ci: number[] = [], cc: number[] = [], w = 7, seed = k.r(0, 30);
      for (let j = 0; j <= 3; j++) for (let i = 0; i <= w; i++) { const a = mix(0.36, Math.PI - 0.36, i / w), r = R * 1.05 + 0.16 * Math.sin((i / w) * Math.PI) + 0.12 * fbm(i * 0.9 + seed, j * 0.9, 2, 2), droop = j === 3 ? 0.12 : 0; cap.push(Math.cos(a) * r, cy + Math.sin(a) * r - droop, mix(-0.2, o.d + 0.14, j / 3) + 0.14 * fbm(i * 1.3 + seed, j, 5, 2)); cn.push(Math.cos(a), Math.sin(a), j === 3 ? 0.8 : 0.1); cc.push(...tone(MOSS, k.r(1.0, 1.5))); if (i && j) { const q = j * (w + 1) + i; ci.push(q, q - 1, q - w - 2, q, q - w - 2, q - w - 1); } }
      k.tris(cap, cn, cap.flatMap((v, i) => (i % 3 === 0 ? [v, cap[i + 2]!] : [])), ci.reverse(), { color: MOSS, kind: 'leaf', moss: 1 }, cc);
      for (let i = 0; i < (LOW ? 1 : 3); i++) y.flowers(world(k.r(-0.5, 0.5) * R, cy + R * 1.14, k.r(0.3, 0.9) * o.d), 0.3, 4);
      y.trail(world(-R * 0.86, cy + R * 0.5, o.d + 0.05), 0.34, R * 0.9);
      for (const q of [-1, 1]) pole(k, [q * R * 0.55, cy - R * 0.8, o.d * 0.72], [q * R * 0.5, cy - R * 0.8 - 1.25, 0.2], 0.12, 0.1, { tone: TIMBER });
      return;
    }
    // Plank houses on brackets.
    const { w, t, d, rise } = o, gable = o.kind === 'gable', nf = LOW ? 4 : Math.round(w / 0.3), crown = (x: number) => (gable ? t + rise * (1 - Math.abs(x) / (w / 2)) * 0.96 - 0.05 : t + 0.1), odd = Math.floor(k.r(0, nf));
    for (let i = 0; i < nf; i++) { const x = ((i + 0.5) / nf - 0.5) * w; plank(k, [x, -0.16 - k.r(0, 0.08), d - 0.04], [x + k.r(-0.02, 0.02), crown(x), d - 0.04], (w / nf) * 0.97, 0.08, i === odd ? tone(HONEY, 0.62) : wood, 0, [0, 0, 1]); }
    for (const q of [-1, 1]) {
      const m = LOW ? 1 : 4;
      for (let i = 0; i < m; i++) { const z = mix(-0.3, d, (i + 0.5) / m); plank(k, [q * w / 2, -0.15, z], [q * w / 2, gable ? t : t + rise * (1 - clamp(z / d)) * 0.9, z], (d + 0.3) / m, 0.08, tone(wood, 0.86), 0, [q, 0, 0]); }
      pole(k, [q * w / 2, -0.32, d], [q * w / 2 * 0.98, t + 0.12, d], 0.12, 0.1, { tone: TIMBER });
      pole(k, [q * w * 0.36, -0.2, d + (o.balcony ? 0.75 : -0.1)], [q * w * 0.33, -1.55, 0.25], 0.13, 0.11, { tone: tone(TIMBER, 0.92), moss: 0.3 });
    }
    for (const x of LOW ? [0] : [-0.32, 0.02, 0.34]) pole(k, [x * w, -0.2, -0.2], [x * w, -0.2, d + (o.balcony ? 1.05 : 0.32)], 0.1, 0.09, { tone: TIMBER });
    pole(k, [-w / 2 - 0.25, -0.05, d + 0.04], [w / 2 + 0.25, -0.02, d + 0.04], 0.12, 0.11, { tone: tone(TIMBER, 1.05) });
    pole(k, [-w / 2 - 0.2, t - 0.02, d + 0.03], [w / 2 + 0.2, t + 0.02, d + 0.03], 0.1, 0.1, { tone: tone(TIMBER, 1.05) });
    if (gable) {
      const eave = (q: number) => (u: number, v: number): V3 => [q * (w / 2 + 0.42) * (1 - v), t - 0.3 + (rise + 0.36) * v - 0.18 * Math.sin(Math.PI * v) + 0.06 * (2 * u - 1) ** 2, mix(-0.4, d + 0.55, q > 0 ? u : 1 - u)];
      for (const q of [-1, 1]) {
        thatch(k, eave(q), d + 0.95, Math.hypot(w / 2 + 0.42, rise));
        const e = eave(q), f = q > 0 ? 1 : 0;
        plank(k, plus(e(f, -0.06), [0, 0.02, 0.05]), plus(e(f, 0.5), [0, 0.02, 0.05]), 0.09, 0.24, tone(TIMBER, 1.15), 0, [0, 0, 1]);
        plank(k, plus(e(f, 0.48), [0, 0.02, 0.05]), plus(e(f, 1.1), [0, 0.02, 0.05 + q * 0.02]), 0.09, 0.22, tone(TIMBER, 1.15), 0, [0, 0, 1]);
      }
      pole(k, [0, t + rise + 0.02, -0.2], [0, t + rise + 0.08, d + 0.8], 0.09, 0.08, { tone: TIMBER });
      seen(0, t + rise * 0.2, d + 0.01, 'round', rise * 0.34, rise * 0.34, o.phase + 0.02, { deep: 0.02 });
    } else {
      thatch(k, (u, v) => [(u - 0.5) * (w + 0.8), t - 0.18 + (rise + 0.2) * v - 0.14 * Math.sin(Math.PI * v) + 0.14 * (2 * u - 1) ** 2, d + 0.5 - v * (d + 0.6)], w + 0.8, Math.hypot(d + 0.5, rise));
      pole(k, [-w / 2 - 0.5, t - 0.12, d + 0.44], [w / 2 + 0.5, t - 0.1, d + 0.44], 0.07, 0.06, { tone: tone(TIMBER, 1.1) });
    }
    const m = o.front.length;
    o.front.forEach((f, i) => {
      const x = m === 1 ? 0 : ((i + 0.5) / m - 0.5) * w * 0.94, phase = o.phase + i * 0.012;
      if (f === 'door') door(k, x, -0.06, d + 0.03, 0.86, 1.62, phase, tone(wood, 1.3));
      else { const ww = Math.min(0.98, (w / m) * 0.66), hh = f === 'round' ? ww : f === 'tall' ? 1.2 : ww * 1.12; seen(x, 0.62, d + 0.01, f, ww, hh, phase, { deep: 0.04, sill: m > 2 }); if (m <= 2 && f !== 'round') pots(x, 0.6, d + 0.24, ww * 1.1); }
    });
    if (o.balcony) {
      for (let i = 0; i < 3; i++) plank(k, [-w / 2 - 0.35 + k.r(-0.05, 0.05), -0.04, d + 0.2 + i * 0.31], [w / 2 + 0.35 + k.r(-0.05, 0.05), -0.04, d + 0.2 + i * 0.31], 0.29, 0.08, tone(wood, 1.12), 0.2);
      rail(k, [-w / 2 - 0.3, 0, d + 1.0], [w / 2 + 0.3, 0, d + 1.0], LOW ? 2 : 6, 0.72, !LOW);
      for (const q of [-1, 1]) rail(k, [q * (w / 2 + 0.3), 0, d + 0.15], [q * (w / 2 + 0.3), 0, d + 0.98], 1, 0.72, false);
    }
    bracket(y, k, world, (w / 2 + 0.28) * (o.s < 0 ? 1 : -1), t * 0.8, d + 0.42, o.phase, 0.7);
    if (o.chimney) {
      const x = o.chimney * w * 0.27, z = d * 0.3, y0 = gable ? t + rise * 0.3 : t + rise * 0.45;
      for (let i = 0; i < 5; i++) k.at(x + k.r(-0.03, 0.03), y0 + i * 0.33, z, k.r(-0.14, 0.14), () => k.board(0, 0.16, 0, 0.56 - i * 0.025, 0.34, 0.54 - i * 0.025, { color: tone(STONE, k.r(0.72, 1.0)), kind: 'stone', moss: i ? 0.25 : 0.7, vary: 0.04 }));
      k.board(x, y0 + 1.72, z, 0.68, 0.1, 0.66, { color: tone(STONE, 0.7), kind: 'stone', moss: 0.5 });
      const top = world(x, y0 + 1.9, z);
      for (let i = 0; i < (LOW ? 2 : 5); i++) y.puff(top, [0.42, 0.5], 3.4, i / 5, 0.12, 0.34);
    }
  });

  // How they visit each other.
  const west = y.kits[0]!, mid = y.kits[1]!, east = y.kits[2]!, along = (s: number): V3 => [Math.cos(s / ARC), 0, Math.sin(s / ARC)];
  const foot = (s: number, out: number): V3 => { const p = damPoint(s / ARC, DAM.foot - out); return [p[0], groundHeight(p[0], p[2]) - 0.1, p[2]]; };
  ladder(mid, foot(-15.7, 3.0), pt(-15.7, 2.6, 2.25), along(-15.7));
  ladder(mid, pt(-21.9, 5.3, 2.35), pt(-23.2, 10.2, 1.35), along(-22));
  ladder(west, foot(-50.7, 2.9), pt(-50.7, 4.8, 1.95), along(-50.7));
  ladder(west, pt(-46.2, 2.6, 2.3), pt(-46.7, 8.5, 1.5), along(-46));
  ladder(east, foot(27.2, 2.9), pt(27.2, 2.8, 2.05), along(27.2));
  const gang = (k: Kit, a: V3, b: V3) => { const n = Math.round(Math.hypot(...plus(b, a, -1)) / 0.34), side = unit(cross([0, 1, 0], unit(plus(b, a, -1)))); for (const q of [-0.42, 0.42]) pole(k, plus(plus(a, side, q), [0, -0.12, 0]), plus(plus(b, side, q), [0, -0.12, 0]), 0.07, 0.06, { tone: TIMBER }); for (let i = 0; i <= n; i++) { const p = blend(a, b, i / n); plank(k, plus(p, side, -0.5 - k.r(0, 0.1)), plus(p, side, 0.5 + k.r(0, 0.1)), 0.29, 0.06, tone(TIMBER, 1.35)); } for (const q of [0, 1]) { const p = blend(a, b, q); pole(k, plus(plus(p, side, 0.5), [0, -0.3, 0]), plus(plus(p, side, 0.5), [0, 0.95, 0]), 0.06, 0.05, { tone: TIMBER }); } rope(k, plus(plus(a, side, 0.5), [0, 0.85, 0]), plus(plus(b, side, 0.5), [0, 0.85, 0]), 0.16); };
  if (!LOW) gang(mid, pt(-18.3, 5.3, 2.2), pt(-14.9, 7.5, 1.75));
  y.line(mid, pt(-18.7, 7.5, 1.95), pt(-15.2, 9.3, 1.6), 0.34, 4);
  y.line(east, pt(24.4, 7.0, 1.9), pt(29.9, 7.5, 0.95), 0.42, 5);
  y.line(west, pt(-43.3, 4.6, 1.9), pt(-39.0, 5.4, 0.9), 0.36, 4);
}

/** The way up: chewed steps on two long logs, a rope rail, and two landings where people stop to look. */
const LANDINGS = [stairT(35.4 / ARC), stairT(26.4 / ARC)];
const STAIR_TOP = 0.394;
function* buildStair(y: Yard): Generator<void> {
  const k = y.kits[2]!, n = LOW ? 56 : 80, rad = (t: number) => Math.hypot(stairPoint(t)[0] - DAM.x, stairPoint(t)[2] - DAM.z), ang = (t: number) => mix(STAIR.from, STAIR.to, t);
  const at = (t: number, dr: number, dy = 0): V3 => damPoint(ang(t), rad(t) + dr, t * TOP + dy);
  for (let i = 0; i < n; i++) {
    yield;
    const t = i / n, back = Math.max(1.12, face(t * TOP) - rad(t) - 0.12), patch = i === 23;
    plank(k, at(t, -1.14 - k.r(0, 0.12), -0.075 + k.r(-0.012, 0.012)), at(t + k.r(-0.0012, 0.0012), back, -0.075), LOW ? 0.64 : 0.47, 0.15, patch ? tone(HONEY, 0.8) : tone(CHIPS[i % 5 === 2 ? 2 : 4]!, 1.12), 0.18);
  }
  for (const dr of [-0.92, 0.85]) for (let i = 0; i < 6; i++) log(k, trace((q) => at(mix(i / 6, (i + 1.04) / 6, q), dr, -0.34 - 0.04 * (i % 2)), LOW ? 3 : 5), (t) => mix(0.2, 0.16, t), { tone: tone(TIMBER, 0.95), sides: LOW ? 4 : 7, moss: 0.4, tipA: 0.8, tipB: 0.8 });
  // Rail: chewed posts, no two alike, and a rope that sags between them.
  let last: V3 | null = null;
  for (let i = 0; i <= 15; i++) {
    yield;
    const t = i / 15 * 0.97 + 0.008, open = LANDINGS.some((q) => Math.abs(q - t) < 0.031), lamp = [1, 4, 9, 13].includes(i), high = lamp ? 2.35 : k.r(0.92, 1.12), p = at(t, -1.04);
    pole(k, plus(p, [0, -0.7, 0]), plus(p, [k.r(-0.05, 0.05), high, k.r(-0.05, 0.05)]), 0.115, 0.085, { tone: tone(TIMBER, k.r(0.9, 1.2)), moss: 0.25, tipA: 0.5, fresh: 0.95 });
    const tie = plus(p, [0, 0.84, 0]);
    if (last && !open) { rope(k, last, tie, 0.13, 0.034); if (!LOW) rope(k, plus(last, [0, -0.36, 0]), plus(tie, [0, -0.36, 0]), 0.12, 0.024); }
    last = open ? null : tie;
    if (lamp) { const arm = at(t, -0.5, 2.18); pole(k, plus(p, [0, 2.12, 0]), arm, 0.05, 0.04, { tone: DARK, sides: 4 }); lantern(k, arm[0], arm[1], arm[2], 0.74, 0.46 + t * 0.4); y.lamp(plus(arm, [0, -0.3, 0]), 7.5, 0.46 + t * 0.4); }
  }
  // What holds it up.
  for (let i = 0; i < 9; i++) {
    yield;
    const t = 0.08 + i * 0.1, top = at(t, -0.92, -0.45);
    if (t < 0.42) { const g = groundHeight(top[0], top[2]); if (top[1] - g > 0.6) { pole(k, [top[0], g - 0.3, top[2]], top, 0.21, 0.16, { tone: TIMBER, sides: LOW ? 5 : 7, moss: 0.6, tipA: 0 }); for (let j = 0; j < 3; j++) boulder(k, [top[0] + k.r(-0.4, 0.4), g + 0.08, top[2] + k.r(-0.4, 0.4)], k.r(0.2, 0.36), 0.7, 0.9); } }
    pole(k, plus(top, [0, 0.08, 0]), onWall(ang(t) * ARC + 0.4, Math.max(0.3, t * TOP - k.r(2.4, 3.2)), 0.35), 0.15, 0.13, { tone: tone(TIMBER, 0.95), moss: 0.4, tipA: 0.8 });
  }
  y.decks.push({ kind: 'ribbon', points: trace((q) => stairPoint(q), 48), width: STAIR.width });
  for (const t of LANDINGS) {
    yield;
    const h = t * TOP, a = ang(t), b = (x: number, r: number, dy = 0): V3 => damPoint(a + x / r, r, h + dy);
    for (let i = 0; i < 6; i++) { const r = 37.0 - i * 0.37; plank(k, b(-1.2 - k.r(0, 0.12), r, -0.08), b(1.2 + k.r(0, 0.12), r, -0.08), 0.36, 0.11, tone(CHIPS[4]!, 1.15), 0.15); }
    for (const q of [-1, 1]) { pole(k, b(q * 0.95, 34.9, -0.24), b(q * 0.95, 38.6, -0.24), 0.13, 0.12, { tone: TIMBER }); pole(k, b(q * 0.95, 35.2, -0.3), damPoint(a + q * 0.02, 39.7, h - 4.0), 0.16, 0.14, { tone: tone(TIMBER, 0.95), moss: 0.4 }); rail(k, b(q * 1.16, 36.9), b(q * 1.16, 35.0), 2, 0.85); }
    rail(k, b(-1.16, 35.0), b(1.16, 35.0), LOW ? 2 : 4, 0.85);
    plank(k, b(-0.7, 35.45, 0.4), b(0.7, 35.45, 0.4), 0.36, 0.1, tone(HONEY, 0.7)); for (const q of [-0.5, 0.5]) pole(k, b(q, 35.45), b(q, 35.45, 0.38), 0.12, 0.11, { tone: TIMBER, tipA: 0, tipB: 0 });
    y.flowers(b(0.95, 35.3, 0.1), 0.26, 6);
    y.decks.push({ kind: 'ribbon', points: [b(0, 37.4), b(0, 34.95)], width: 2.4 });
  }
  // The last step: a round porch onto the crest.
  for (let i = 0; i < 5; i++) { const r = 39.3 + i * 0.35, half = 1.15 + i * 0.09; plank(k, damPoint(STAIR_TOP - half / r, r, TOP - 0.075), damPoint(STAIR_TOP + (half - 0.1) / r, r, TOP - 0.075), 0.34, 0.12, tone(CHIPS[4]!, 1.1), 0.15); }
  plank(k, damPoint(STAIR_TOP - 0.05, 40.98, TOP - 0.04), damPoint(STAIR_TOP + 0.05, 40.98, TOP - 0.04), 0.3, 0.1, tone(HONEY, 0.78), 0);
  // Logs under the lip of the crest, so nobody looks down inside the dam.
  for (const h of [0.36, 0.76, 1.16]) log(k, trace((q) => damPoint(mix(0.345, 0.487, q), 41.12, TOP - h), LOW ? 1 : 3), () => 0.22, { tone: tone(CHIPS[h > 0.7 ? 0 : 4]!, 0.95), sides: LOW ? 4 : 7, moss: 0.5, tipA: 0.8, tipB: 0.8, fresh: 0.8 });
  const porch = damPoint(STAIR_TOP, 40.6, TOP);
  y.decks.push({ kind: 'disc', x: porch[0], y: TOP, z: porch[2], r: 1.55 });
  for (const q of [-0.9, 0.7]) pole(k, damPoint(STAIR_TOP + q / 40, 39.5, TOP - 0.2), damPoint(STAIR_TOP + q / 40, 40.8, TOP - 3), 0.16, 0.14, { tone: TIMBER });
}
function trace(f: (q: number) => V3, steps: number): V3[] { return Array.from({ length: steps + 1 }, (_, i) => f(i / steps)); }

const gateAngle = Math.atan2(GATE.x - DAM.x, DAM.z - GATE.z);
const atGate = (a: number) => Math.abs(a - gateAngle) < 0.078;
const atStairTop = (a: number) => a > 0.352 && a < 0.462;
const DOCK = PLACES.dock.angle;

function* buildCrest(y: Yard): Generator<void> {
  const A = 1.525;
  const board = LOW ? 0.0236 : 0.0132;
  for (let a = -A; a < A; a += board) { const k = y.kit(a); plank(k, damPoint(a, 40.95 + k.r(-0.12, 0.1), TOP - 0.06), damPoint(a + k.r(-0.001, 0.001), 44.62 + k.r(-0.12, 0.14), TOP - 0.06 + k.r(-0.01, 0.01)), board * 41.6, 0.12, tone(CHIPS[k.r() < 0.2 ? 2 : k.r() < 0.5 ? 1 : 4]!, 1.08), 0.22); }
  y.decks.push({ kind: 'ribbon', points: trace((q) => damPoint(mix(-A, A, q), (DAM.inner + DAM.outer) / 2, TOP), 74), width: DAM.outer - DAM.inner });
  // Town side: a crooked rail. Lake side: a low kerb, so the water is right there.
  let prev: number | null = null;
  for (let a = -A; a < A; a += y.r(0.058, 0.076)) {
    yield;
    const k = y.kit(a), clear = !atGate(a) && !atStairTop(a);
    if (clear) pole(k, damPoint(a, 41.12, TOP - 0.25), damPoint(a, 41.08, TOP + y.r(0.86, 1.12)), 0.1, 0.08, { tone: tone(TIMBER, y.r(0.9, 1.2)), sides: LOW ? 4 : 6, moss: 0.3, tipA: 0, fresh: 0.95 });
    if (clear && prev !== null && !(prev < gateAngle && a > gateAngle) && !(prev < 0.4 && a > 0.4)) for (const h of LOW ? [0.8] : [0.82, 0.44]) pole(k, damPoint(prev - 0.004, 41.0, TOP + h + y.r(-0.05, 0.05)), damPoint(a + 0.004, 41.0, TOP + h + y.r(-0.05, 0.05)), 0.066, 0.05, { tone: tone(TIMBER, y.r(1, 1.25)), sides: 5, tipA: y.r() < 0.3 ? 0.7 : 0 });
    prev = clear ? a : null;
  }
  for (let a = -A; a < A;) { const w = y.r(0.07, 0.12), m = a + w / 2; if (!atGate(m) && !atStairTop(m) && Math.abs(m - DOCK) > 0.085) log(y.kit(m), trace((q) => damPoint(a + w * q, 44.5, TOP + 0.08), 2), () => 0.17, { tone: tone(CHIPS[2]!, 0.9), sides: LOW ? 3 : 6, moss: 0.5, tipA: 0.8, tipB: LOW ? 0 : 0.8 }); a += w + 0.006; }
  // Lake side of the wall, down into the water.
  for (let a = -1.6; a < 1.6;) { const w = y.r(0.1, 0.17), m = a + w / 2; for (const [h, r] of LOW ? [[13.7, 0.44]] as const : [[13.85, 0.3], [13.3, 0.34]] as const) log(y.shore, trace((q) => damPoint(a + w * q, 44.62 + (h < 13.6 ? 0.18 : 0), h), 2), () => r, { tone: tone(bark(y, m * ARC, 8), h < 13.6 ? 0.7 : 0.95), sides: LOW ? 3 : 5, shell: tone(inward(m), -1), moss: 0.6, tipA: h > 13.6 ? 0.8 : 0 }); a += w; }

  const posts: [number, number][] = [[-1.44, 41.3], [-1.24, 44.3], [-1.05, 41.3], [-0.84, 41.3], [-0.61, 44.3], [-0.36, 44.2], [-0.21, 41.3], [0.13, 44.3], [0.29, 41.3], [0.5, 44.3], [0.66, 41.3], [0.86, 44.3], [1.1, 41.3], [1.3, 44.3], [1.47, 41.3]];
  posts.forEach(([a, r], i) => {
    const k = y.kit(a), dir = r < 43 ? 0.62 : -0.62, h = 2.5 + (i % 3) * 0.16, p = damPoint(a, r, TOP), arm = damPoint(a, r + dir, TOP + h - 0.08), phase = clamp(0.56 + Math.abs(a) * 0.24);
    pole(k, plus(p, [0, -0.2, 0]), plus(p, [y.r(-0.08, 0.08), h + 0.14, y.r(-0.08, 0.08)]), 0.115, 0.085, { tone: tone(TIMBER, 1.05), moss: 0.3, tipA: 0, fresh: 1 });
    pole(k, plus(p, [0, h - 0.1, 0]), arm, 0.05, 0.04, { tone: DARK, sides: 4 });
    pole(k, plus(p, [0, h - 0.62, 0]), blend(plus(p, [0, h - 0.08, 0]), arm, 0.62), 0.035, 0.03, { tone: DARK, sides: 3, tipA: 0, tipB: 0 });
    lantern(k, arm[0], arm[1], arm[2], 0.86, phase); y.lamp(plus(arm, [0, -0.3, 0]), 9, phase);
  });

  // Sluice gear over each spillway: a gate board, a wheel, and planks that carry on across.
  for (const f of FALLS) y.hang(f.angle, TOP, 0.12, (k) => {
    const w = f.width / 2 + 0.3;
    for (const q of [-1, 1]) { pole(k, [q * w, -1.6, 0.1], [q * w * 0.98, 2.15, 0.1], 0.19, 0.15, { tone: tone(TIMBER, 1.05), moss: 0.4, sides: LOW ? 5 : 8, fresh: 1 }); log(k, [[q * (w - 0.05), -1.0, -3.3], [q * (w - 0.05), -1.02, atStairTop(f.angle + (q * w) / DAM.inner) ? 0.2 : 1.2]], () => 0.3, { tone: tone(TIMBER, 0.7), sides: LOW ? 5 : 8, moss: 0.8, tipB: 0.9, fresh: 0.7 }); }
    pole(k, [-w - 0.5, 1.92, 0.1], [w + 0.5, 1.98, 0.1], 0.15, 0.13, { tone: tone(TIMBER, 1.1), sides: LOW ? 5 : 8 });
    for (let i = 0; i < 3; i++) plank(k, [-w + 0.24, 0.98 + i * 0.24, 0.12], [w - 0.24, 0.98 + i * 0.24, 0.12], 0.07, 0.23, tone(CHIPS[1]!, 1.05), 0.2);
    for (const q of [-0.5, 0.5]) rope(k, [q * w, 1.9, 0.12], [q * w, 1.5, 0.12], 0, 0.03);
    if (!LOW) k.at(w + 0.3, 1.15, 0.16, 0, () => { const n = 14, wheel = trace((q) => [Math.cos(q * TAU) * 0.46, Math.sin(q * TAU) * 0.46, 0], n); k.tube(wheel, 0.05, { color: tone(TIMBER, 1.2), kind: 'wood' }, 4, false); for (let i = 0; i < 3; i++) { const b = i * 1.047; pole(k, [Math.cos(b) * 0.6, Math.sin(b) * 0.6, 0.02], [-Math.cos(b) * 0.6, -Math.sin(b) * 0.6, 0.02], 0.035, 0.035, { tone: tone(TIMBER, 1.1), sides: 4 }); } });
    // The chute the water leaves by.
    for (let i = 0; i < 4; i++) plank(k, [((i + 0.5) / 4 - 0.5) * (f.width + 0.2), -1.32, -3.4], [((i + 0.5) / 4 - 0.5) * (f.width + 0.2), -1.42 - (i % 2) * 0.03, 0.75 + (i % 2) * 0.12], (f.width + 0.2) / 4, 0.14, tone(CHIPS[5]!, 0.7), 0.7);
  });

  // Things left lying about by people who live up here.
  const bench = (a: number, r: number, toLake: boolean) => { const k = y.kit(a), p = damPoint(a, r, TOP); k.at(p[0], p[1], p[2], -a + (toLake ? Math.PI : 0), () => { plank(k, [-0.85, 0.44, 0], [0.85, 0.45, 0], 0.44, 0.12, tone(HONEY, 0.72)); for (const q of [-0.55, 0.55]) pole(k, [q, -0.05, 0], [q, 0.4, 0], 0.16, 0.15, { tone: TIMBER, tipA: 0, tipB: 0 }); plank(k, [-0.8, 0.86, -0.26], [0.8, 0.9, -0.27], 0.07, 0.26, tone(CHIPS[4]!, 1.1)); for (const q of [-0.6, 0.6]) pole(k, [q, 0.35, -0.2], [q, 1.02, -0.3], 0.05, 0.045, { tone: TIMBER, sides: 4 }); }); y.solids.push({ x: p[0], z: p[2], y0: TOP - 0.5, y1: TOP + 0.5, r: 0.9, hw: 0.85, hd: 0.25, yaw: -a }); };
  bench(0.31, 43.7, true); bench(-0.78, 43.6, true); bench(1.02, 43.7, true);
  for (const [a, r, n] of [[-0.52, 41.7, 7], [0.58, 43.9, 9], [-1.12, 43.9, 8]].slice(0, LOW ? 1 : 3) as [number, number, number][]) { const k = y.kit(a); let row = Math.ceil(n / 2), i = 0, h = 0; while (row > 0) { for (let j = 0; j < row; j++, i++) { const o = damPoint(a + ((j - (row - 1) / 2) * 0.31) / r, r, TOP + 0.15 + h), q = inward(a); pole(k, plus(o, q, -0.45), plus(o, q, 0.45 + k.r(0, 0.1)), k.r(0.12, 0.16), 0.13, { tone: bark(y, a * ARC + i, 8), fresh: k.r(0.5, 1) }); } row--; h += 0.25; } const p = damPoint(a, r); y.solids.push({ x: p[0], z: p[2], y0: TOP - 0.3, y1: TOP + 0.7, r: 0.7 }); }
  for (const [a, r] of [[0.71, 44.0], [0.735, 43.6], [-1.3, 41.8], [-0.255, 43.9]] as const) { const p = damPoint(a, r, TOP), k = y.kit(a); k.turned([[0.24, 0], [0.31, 0.2], [0.33, 0.42], [0.3, 0.66], [0.26, 0.78], [0, 0.76]], { color: tone(CHIPS[4]!, 0.95), kind: 'wood' }, LOW ? 6 : 10, p[0], p[1], p[2]); for (const h of LOW ? [] : [0.16, 0.6]) k.tube(trace((q) => [p[0] + Math.cos(q * TAU) * 0.325, p[1] + h, p[2] + Math.sin(q * TAU) * 0.325], LOW ? 6 : 10), 0.025, { color: ROPE, kind: 'cloth' }, 3, false); y.solids.push({ x: p[0], z: p[2], y0: TOP - 0.3, y1: TOP + 0.8, r: 0.34 }); }
  // Young trees that took root in the wall. Nobody had the heart to pull them out.
  for (const [a, r, h] of [[-1.16, 41.2, 3.4], [-0.29, 44.7, 2.6], [0.795, 40.9, 3.9], [1.38, 41.1, 3.0]] as const) {
    yield;
    const p = damPoint(a, r, TOP - 0.6), k = y.kit(a), lean = plus(inward(a), [0, 0, 0], 1), top = plus(plus(p, [0, h, 0]), lean, 0.5);
    log(k, curve([p, plus(plus(p, [0, h * 0.4, 0]), lean, 0.35), top], LOW ? 1 : 4), (t) => mix(0.14, 0.05, t), { tone: tone(CHIPS[2]!, 0.8), sides: LOW ? 4 : 6, kind: 'bark', moss: 0.4 });
    y.crown(k, top, h * 0.36);
  }
  // Washing on the crest, where the wind is.
  const k0 = y.kits[0]!, w0 = damPoint(-0.985, 41.35, TOP), w1 = damPoint(-0.885, 41.35, TOP);
  pole(k0, w1, plus(w1, [0, 2.4, 0]), 0.09, 0.07, { tone: TIMBER });
  pole(k0, w0, plus(w0, [0, 2.3, 0]), 0.09, 0.07, { tone: TIMBER });
  y.line(k0, plus(w0, [0, 2.2, 0]), plus(w1, [0, 2.3, 0]), 0.16, 4, 1.15);
}

/** Round watch-towers of upright logs that pin the wall to the hills, and the wing walls beyond them. */
function* buildEnds(y: Yard): Generator<void> {
  for (const q of [-1, 1]) {
    yield;
    const a0 = q * 1.605, c = damPoint(a0, 42.9), g = groundHeight(c[0], c[2]) - 1.5, k = y.kits[q < 0 ? 0 : 2]!, R = 3.1, n = LOW ? 10 : 22;
    for (let i = 0; i < n; i++) {
      const b = (i / n) * TAU, d: V3 = [Math.cos(b), 0, Math.sin(b)], foot: V3 = [c[0] + d[0] * (R + 0.45), g, c[2] + d[2] * (R + 0.45)], top: V3 = [c[0] + d[0] * R, 15.95 + k.r(-0.15, 0.1), c[2] + d[2] * R], r = (Math.PI * R) / n * 1.12 * k.r(0.88, 1.15);
      log(k, [foot, top], (t) => r * mix(1.15, 0.95, t), { tone: tone(bark(y, a0 * ARC + i, 9), 1.02), sides: LOW ? 4 : 6, shell: d, kind: 'bark', moss: 0.5, tipB: 0.4, fresh: 0.9 });
    }
    for (const [h, r] of [[8.4, R + 0.86], [12.4, R + 0.72]] as const) k.tube(trace((t) => [c[0] + Math.cos(t * TAU) * r, h + Math.sin(t * 12) * 0.05, c[2] + Math.sin(t * TAU) * r], LOW ? 12 : 26), 0.09, { color: ROPE, kind: 'cloth' }, 4, false);
    const peak = 20.4, cone = (from: number) => (u: number, v: number): V3 => { const b = from + u * (TAU / 3), r = (R + 0.95) * (1 - v) * (1 - 0.1 * Math.sin(v * Math.PI)); return [c[0] + Math.cos(b) * r, 16.2 + (peak - 16.2) * v, c[2] - Math.sin(b) * r]; };
    for (let i = 0; i < 3; i++) thatch(k, cone(i * (TAU / 3)), 6.4, 5.6, hex('#64824a'), LOW ? 1.3 : 0.72, LOW ? 3 : 6);
    pole(k, [c[0], 19.8, c[2]], [c[0] + 0.1, 21.7, c[2]], 0.12, 0.07, { tone: TIMBER, fresh: 1 });
    // Its windows look over the town, and its door opens on the crest.
    const phase = q < 0 ? 0.9 : 0.94;
    for (const [turn, h, w] of [[0.12, 9.9, 1.15], [0.72, 14.5, 0.95], [-0.72, 14.5, 0.95], [-q * 0.85, 11.0, 0.8], [0.35, 6.6, 0.75]] as const) k.at(c[0], h, c[2], -a0 + turn, () => { pane(k, 0, 0, R + 0.55 + (15 - h) * 0.045, 'arch', w, w * 1.25, phase, DARK, { deep: 0.8, sill: true }); const b = -a0 + turn; y.glow([c[0] + Math.sin(b) * (R + 0.9), h + w * 0.6, c[2] + Math.cos(b) * (R + 0.9)], 2.2, phase, 0.6); });
    k.at(c[0], 13.0, c[2], -a0, () => door(k, 0, 0, R + 0.42, 0.95, 1.7, phase, tone(CHIPS[4]!, 1.2)));
    const ring = (t: number, r: number, h: number): V3 => { const b = -a0 + mix(-1.35, 1.35, t); return [c[0] + Math.sin(b) * (R + r), 13 + h, c[2] + Math.cos(b) * (R + r)]; }, m = LOW ? 5 : 9;
    for (let i = 0; i < m; i++) {
      const t0 = i / m, t1 = (i + 1) / m;
      for (const r of LOW ? [0.9] : [0.62, 0.93, 1.24]) plank(k, ring(t0 - 0.006, r, -0.05), ring(t1 + 0.006, r, -0.05), LOW ? 1 : 0.31, 0.09, tone(CHIPS[4]!, 1.1), 0.2);
      for (const h of [0.42, 0.82]) pole(k, ring(t0 - 0.01, 1.36, h), ring(t1 + 0.01, 1.36, h + k.r(-0.03, 0.03)), 0.06, 0.055, { tone: tone(TIMBER, 1.1), sides: 4 });
    }
    for (let i = 0; i <= m; i++) { pole(k, ring(i / m, 1.36, -0.2), ring(i / m, 1.36, 0.98), 0.08, 0.065, { tone: TIMBER, sides: LOW ? 3 : 5, tipA: 0 }); pole(k, ring(i / m, 1.3, -0.2), ring(i / m, 0.2, -1.35), 0.11, 0.1, { tone: TIMBER, sides: LOW ? 3 : 5 }); }
    for (let i = 0; i < (LOW ? 5 : 12); i++) { const b = -a0 + mix(-1.5, 1.5, i / 11), r = y.r(0.4, 0.95), d = R + 0.7 + r * 0.4, x = c[0] + Math.sin(b) * d, z = c[2] + Math.cos(b) * d; boulder(k, [x, groundHeight(x, z) + r * 0.2, z], r, 0.8, 0.95); if (i % 3 === 0) y.fern([x + Math.sin(b) * r, groundHeight(x, z), z + Math.cos(b) * r], 0.9); }
    for (const [t, h, l] of [[0.05, -1.4, 3.2], [0.88, -3.4, 2.4], [0.62, 3.0, 0.9]] as const) y.trail(ring(t, 0.55, h), 0.5, l);
    const b = -a0 - q * Math.PI / 2, gx = c[0] + Math.sin(b) * (R + 0.55), gz = c[2] + Math.cos(b) * (R + 0.55);
    k.at(gx, TOP, gz, b, () => { door(k, 0, 0, 0.1, 1.0, 1.75, phase, tone(CHIPS[4]!, 1.2)); lantern(k, 0.85, 1.75, 0.35, 0.75, phase); });
    y.lamp([gx + Math.sin(b) * 0.6, TOP + 1.5, gz + Math.cos(b) * 0.6], 8, phase);
    y.solids.push({ x: c[0], z: c[2], y0: g, y1: 20, r: R + 0.4 });
    // The wing: lake one side, hillside the other.
    for (let h = 13.9; h > 3.6; h -= LOW ? 0.95 : 0.66) for (let r = 45.4; r < 64;) {
      const len = y.r(4, 7.5), p0 = damPoint(q * 1.62, r), p1 = damPoint(q * 1.62, r + len), ground = Math.min(groundHeight(p0[0], p0[2] + 1.4), groundHeight(p1[0], p1[2] + 1.4));
      if (h > ground - 0.5) log(k, [[p0[0], h + y.r(-0.07, 0.07), p0[2] + (13.9 - h) * 0.09], [p1[0], h + y.r(-0.07, 0.07), p1[2] + (13.9 - h) * 0.09]], () => (LOW ? 0.54 : y.r(0.36, 0.42)), { tone: bark(y, q * r, h * 0.8), sides: LOW ? 4 : 5, moss: 0.5, tipB: LOW ? 0 : 0.8, fresh: 0.6 });
      r += len;
    }
  }
}

/** Where each fall lands: angle, distance from the middle of town, and half-width of its pool. */
export const POOLS = FALLS.map((f, i) => ({ angle: f.angle, r: [36.9, 37.1, 35.5][i]!, half: f.width / 2 + 1.0, depth: 1.75, y: 0.17 }));
const POOL_EDGE = (u: number, half: number, deep: number, seed: number): [number, number] => { const k = 0.92 + 0.16 * Math.sin(u * 3 + seed) + 0.06 * Math.sin(u * 7 + seed * 2); return [Math.cos(u) * half * k, Math.sin(u) * deep * k]; };
/** From each pool a rill runs a few metres towards town and slips under a hollow log, on its way to the creek. */
const rill = (i: number): V3[] => { const p = POOLS[i]!, turn = [0.055, -0.05, -0.07][i]!; return curve([0, 0.35, 0.7, 1].map((t) => { const q = damPoint(p.angle + turn * t + 0.012 * Math.sin(t * 5), p.r - p.depth * 0.8 - t * 4.6); return [q[0], Math.max(groundHeight(q[0], q[2]) + 0.05, mix(p.y, 0.02, t)), q[2]] as V3; }), 4); };

/** Ribbons of moving water. Each point knows how long its water has been falling, so the pattern rides down with it and stretches as it gathers speed. */
class Ribbons {
  private readonly P: number[] = [];
  private readonly N: number[] = [];
  private readonly A: number[] = [];
  private readonly K: number[] = [];
  private readonly I: number[] = [];
  /** `seep` is 1 for a trickle that clings to the wall. */
  add(pts: V3[], times: number[], a: number, width: (v: number) => number, seep: number, cols: number): void {
    const x: V3 = [Math.cos(a), 0, Math.sin(a)], seed = Math.abs(pts[0]![0] * 7.3 + pts.length * 0.37 + width(0) * 3.1) % 5;
    let run = 0;
    pts.forEach((p, i) => {
      const d = unit(plus(pts[Math.min(pts.length - 1, i + 1)]!, pts[Math.max(0, i - 1)]!, -1)), n = unit(cross(d, x)), v = i / (pts.length - 1), w = width(v);
      if (i) run += Math.hypot(...plus(p, pts[i - 1]!, -1));
      for (let j = 0; j <= cols; j++) {
        const u = j / cols, o = (u - 0.5) * w, bow = w * (0.2 * Math.cos((u - 0.5) * Math.PI) + 0.022 * Math.sin(u * 17 + seed + v * 3) * Math.min(1, v * 4));
        this.P.push(...plus(plus(p, x, o), n, bow)); this.N.push(...unit(plus(n, x, (u - 0.5) * 1.3))); this.A.push(o, times[i]!, v, u); this.K.push(seep, seed, run);
        if (i && j) { const q = this.P.length / 3 - 1; this.I.push(q - cols - 2, q - 1, q - cols - 1, q - cols - 1, q - 1, q); }
      }
    });
  }
  build(): Mesh {
    const g = new BufferGeometry(), put = (k: string, v: number[], n: number) => g.setAttribute(k, new BufferAttribute(new Float32Array(v), n));
    put('position', this.P, 3); put('normal', this.N, 3); put('aRib', this.A, 4); put('aKind', this.K, 3); g.setIndex(this.I);
    const m = new Mesh(g, new ShaderMaterial({
      // It writes depth, or the contact shade of the logs behind would be drawn across it.
      transparent: true, side: DoubleSide, defines: { LAMPS: quality.lamps }, uniforms: { ...U },
      vertexShader: 'attribute vec4 aRib; attribute vec3 aKind; varying vec4 vR; varying vec3 vK; varying vec3 vW, vN; void main() { vR = aRib; vK = aKind; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vN = normal; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: `varying vec4 vR; varying vec3 vK; varying vec3 vW, vN; ${GLSL_WORLD}
        // Long tongues ride with the falling water; the froth on top tumbles at its own pace.
        float body(float x, float t, float run) {
          float tongue = texture2D(uDetail, vec2(t * 0.26 + vK.y, x * 0.024 + vK.y * 0.37)).g, streak = texture2D(uDetail, vec2(t * 0.8 + 0.3, x * 0.085 + vK.y * 0.11)).g;
          float froth = texture2D(uDetail, vec2(x * 0.24 + vK.y, run * 0.085)).r;
          return tongue * 0.40 + streak * 0.24 + froth * 0.36;
        }
        void main() {
          float t = vR.y - uTime * mix(1.0, 0.8, vK.x), run = vK.z - uTime * mix(6.5, 1.6, vK.x), x = vR.x, v = vR.z;
          float b = body(x, t, run), relief = (b - body(x + 0.07, t + 0.02, run + 0.10)) * 5.0;
          float edge = min(vR.w, 1.0 - vR.w), ragged = smoothstep(0.02, 0.12, edge + (b - 0.50) * 0.75);
          vec3 toCam = cameraPosition - vW; float far = length(toCam); toCam /= far;
          float front = smoothstep(-0.15, 0.25, dot(normalize(vN), toCam));
          ragged = mix(smoothstep(0.0, 0.42, edge + (b - 0.52) * 0.8), ragged, front);
          float early = smoothstep(0.0, 0.45, vR.y);
          float k = b + 0.10 * v + 0.05 * (1.0 - edge * 2.0) - 0.13 * (1.0 - early);
          float foam = smoothstep(0.455, 0.525, k), crown = smoothstep(0.525, 0.60, k + relief * 0.10);
          vec3 light = uSunCol * 0.26 + uSkyMid * 0.50; light = mix(light, vec3(dot(light, vec3(0.34))), 0.45) * vec3(0.96, 1.04, 1.10); light /= 1.0 + 0.45 * dot(light, vec3(0.34));
          vec3 deep = vec3(0.06, 0.29, 0.38), shade = vec3(0.34, 0.58, 0.82), lit = vec3(1.16, 1.20, 1.16);
          vec3 c = mix(deep, mix(shade, lit, clamp(crown * 0.85 + relief * 0.35 + 0.1, 0.0, 1.0)), foam) * light;
          c += uSunCol * pow(max(dot(-toCam, uSunDir), 0.0), 5.0) * 0.22 * (0.3 + b);
          c += (0.25 + foam * 0.55) * lampLight(vW, normalize(vN + toCam)) * 0.6;
          float a = ragged * mix(0.72, 0.98, foam) * smoothstep(-2.2, -1.7, vR.y);
          // From behind, the sheet thins to a moving window.
          a *= mix(mix(0.12, 0.52, foam * crown), 1.0, front);
          float thread = smoothstep(0.30, 0.0, abs(vR.w - 0.5 + 0.22 * sin(vK.z * 2.3 + vK.y))) + 0.35 * smoothstep(0.16, 0.0, abs(vR.w - 0.28 - 0.2 * sin(vK.z * 1.7 + 2.0)));
          a = mix(a, thread * smoothstep(0.40, 0.58, b) * 0.8 * smoothstep(1.0, 0.75, v) * smoothstep(0.0, 0.12, v), vK.x);
          a *= 1.0 - smoothstep(0.92, 1.0, v + (b - 0.5) * 0.2) * (1.0 - vK.x);
          if (a < 0.06) discard;
          gl_FragColor = vec4(air(c, vW, cameraPosition), a);
        }`,
    }));
    m.renderOrder = 6; m.name = 'falls';
    return m;
  }
}

const LIP = 40.15, SILL = TOP - 1.18, G = 9.8;
/** The middle fall breaks once on a shelf of old logs. */
const SHELF = { fall: 1, y: 7.1, r0: 39.0, r1: 38.2 };

function buildFalls(y: Yard): Mesh[] {
  const water = new Ribbons(), steps = LOW ? 7 : 14;
  const drop = (pts: V3[], times: number[], a: number, x: (h: number) => number, r0: number, y0: number, r1: number, y1: number) => {
    const T = Math.sqrt((2 * (y0 - y1)) / G), from = times[times.length - 1]!;
    for (let i = 1; i <= steps; i++) { const t = Math.pow(i / steps, 0.8) * T, h = y0 - (G / 2) * t * t, r = mix(r0, r1, t / T); pts.push(damPoint(a + x(h) / r, r, h)); times.push(from + t); }
  };
  const strand = (i: number, xo: number, w: number, throwOut: number, braid: number) => {
    const p = POOLS[i]!, a = p.angle, ph = xo * 3 + w * 5, x = (h: number) => xo + braid * (Math.sin(h * 0.62 + ph) - Math.sin(SILL * 0.62 + ph)), pts: V3[] = [], times: number[] = [];
    for (const [r, h, t] of [[45.4, DAM.lake + 0.01, -2.2], [43.4, DAM.lake - 0.06, -1.1], [41.6, SILL + 0.07, -0.42], [LIP, SILL, 0]] as const) { pts.push(damPoint(a + xo / r, r, h)); times.push(t); }
    if (i === SHELF.fall) {
      drop(pts, times, a, x, LIP, SILL, SHELF.r0 - throwOut, SHELF.y);
      const t = times[times.length - 1]!, q = x(SHELF.y); pts.push(damPoint(a + q / SHELF.r1, SHELF.r1, SHELF.y - 0.02)); times.push(t + 0.35);
      drop(pts, times, a, (h) => q * 1.15 + braid * (Math.sin(h * 0.8 + ph) - Math.sin(SHELF.y * 0.8 + ph)), SHELF.r1, SHELF.y, p.r - throwOut, p.y);
    } else drop(pts, times, a, x, LIP, SILL, p.r - throwOut, p.y);
    water.add(pts, times, a, (v) => w * (1 - 0.10 * Math.sin(Math.min(1, v * 1.6) * Math.PI) + 0.26 * v * v), 0, LOW ? 4 : 8);
  };
  FALLS.forEach((f, i) => {
    const p = POOLS[i]!, w = f.width;
    strand(i, 0, w * 0.98, 0, 0);
    for (const [x, ww, out, b] of [[-0.29, 0.44, 0.22, 0.13], [0.05, 0.36, 0.42, 0.2], [0.33, 0.4, 0.16, 0.12]] as const) strand(i, x * w, ww * w, out, b);
    // A boil of foam at the foot, spray above it, and a slow veil hanging over both.
    const boil = (r: number, h: number, wide: number, n: number) => { for (let j = 0; j < n; j++) y.puff(damPoint(p.angle + (y.r(-1, 1) * wide) / r, r + y.r(-0.35, 0.3), h), [y.r(0.24, 0.5), y.r(0.2, 0.42)], y.r(0.35, 0.95), y.r(), y.r(0.7, 1.3), 0.85); };
    boil(p.r, p.y + 0.12, w * 0.62, LOW ? 10 : 34);
    for (let j = 0; j < (LOW ? 4 : 11); j++) y.puff(damPoint(p.angle + (y.r(-1, 1) * w * 0.7) / p.r, p.r - y.r(-0.2, 0.7), p.y + 0.3), [y.r(0.9, 1.5), y.r(0.7, 1.2)], y.r(0.9, 2.2), y.r(), y.r(0.22, 0.4), 0.3);
    for (let j = 0; j < (LOW ? 1 : 4); j++) y.puff(damPoint(p.angle + (y.r(-1.4, 1.4) * w) / p.r, p.r - y.r(0, 1.6), 1.2), [2.8, 1.8], 1.6, y.r(), 0.07, 0.2);
    if (i !== SHELF.fall) return;
    boil(SHELF.r0, SHELF.y + 0.1, w * 0.55, LOW ? 5 : 16);
    const k = y.kit(f.angle);
    for (let j = 0; j < 6; j++) { const x = (j / 5 - 0.5) * (w + 1.5), r = k.r(0.2, 0.3); log(k, [damPoint(f.angle + x / 40, 40.9, SHELF.y - 0.34), damPoint(f.angle + (x + k.r(-0.1, 0.1)) / 38, 38.12 + Math.abs(x) * 0.12, SHELF.y - 0.3)], () => r, { tone: tone(CHIPS[j % 2 ? 1 : 5]!, 0.72), sides: LOW ? 5 : 8, moss: 0.8, tipB: 0.8, fresh: 0.85 }); }
    for (const q of [-1, 1]) pole(k, damPoint(f.angle + (q * 1.3) / 38, 38.9, SHELF.y - 0.6), damPoint(f.angle + (q * 1.1) / 40, 40.1, SHELF.y - 2.9), 0.2, 0.17, { tone: tone(TIMBER, 0.8), moss: 0.7 });
    log(k, [damPoint(f.angle - 1.9 / 39, 39.1, SHELF.y - 0.68), damPoint(f.angle + 1.9 / 39, 39.1, SHELF.y - 0.66)], () => 0.27, { tone: tone(CHIPS[1]!, 0.75), sides: LOW ? 5 : 8, moss: 0.8, tipA: 0.9, tipB: 0.9, fresh: 0.9 });
  });
  // Seams that never quite closed.
  for (const [s, h, fall, w] of [[-35.0, 6.2, 5.6, 0.3], [-26.2, 9.2, 3.2, 0.2], [-8.3, 8.4, 4.4, 0.24], [-3.2, 5.0, 4.6, 0.34], [7.2, 9.0, 5.2, 0.26], [11.2, 4.4, 4.1, 0.4], [17.4, 4.6, 4.3, 0.22], [44.6, 9.8, 4.0, 0.26], [51.4, 5.4, 4.0, 0.3], [-55.8, 6.6, 5.2, 0.3], [-40.0, 11.8, 3.4, 0.2], [1.8, 12.4, 3.0, 0.22]] as const) {
    const n = LOW ? 5 : 10, pts = trace((q) => { const v = h - fall * q; return onWall(s + Math.sin(q * 8 + s) * 0.14, v, 0.5 + swell(s, v) + 0.2 * Math.abs(Math.sin(q * 11 + s)) + 0.1 * q); }, n);
    water.add(pts, pts.map((_, i) => (i / n) * fall * 0.45), s / ARC, (v) => w * (1.0 + 1.3 * v), 1, 3);
    for (let j = 0; j < (LOW ? 1 : 3); j++) y.drop(plus(pts[n]!, [y.r(-0.1, 0.1), 0.1, y.r(-0.1, 0.1)]), Math.max(0.2, h - fall), y.r());
  }

  // Pools: a bed, a mossy rim, and one sheet of water for all three with their rills.
  const P: number[] = [], F: number[] = [], I: number[] = [];
  POOLS.forEach((p, i) => {
    const k = y.kit(p.angle), a = p.angle, c = Math.cos(a), s = Math.sin(a), o = damPoint(a, p.r - 0.35, p.y), at = (u: number, v: number, h = p.y): V3 => [o[0] + u * c - v * s, h, o[2] + u * s + v * c], rings = LOW ? 3 : 5, n = LOW ? 14 : 26;
    const bed: number[] = [], bi: number[] = [];
    for (let j = 0; j <= rings; j++) for (let q = 0; q < n; q++) {
      const [u, v] = POOL_EDGE((q / n) * TAU, p.half, p.depth, i * 2), t = j / rings, w = at(u * t, v * t);
      P.push(...w); F.push(u * t / (p.half - 1), v * t + 0.35, 1, 0);
      if (j) { const m = P.length / 3 - 1, x = q ? 0 : n; I.push(m, m - n, m - 1 + x, m - n, m - n - 1 + x, m - 1 + x); }
    }
    for (let q = 0; q < n; q++) { const [u, v] = POOL_EDGE((q / n) * TAU, p.half * 1.1, p.depth * 1.14, i * 2), g = at(u, v); bed.push(g[0], groundHeight(g[0], g[2]) + 0.03, g[2]); if (q > 1) bi.push(0, q, q - 1); }
    k.tris(bed, bed.map((_, q) => (q % 3 === 1 ? 1 : 0)), bed.flatMap((x, q) => (q % 3 === 0 ? [x, bed[q + 2]!] : [])), bi, { color: '#2a3328', kind: 'wet' });
    for (let q = 0; q < TAU;) { const [u, v] = POOL_EDGE(q, p.half * 1.12, p.depth * 1.18, i * 2), r = y.r(0.2, 0.52), g = at(u, v, 0), away = Math.abs(((q - Math.PI / 2 + Math.PI * 3) % TAU) - Math.PI); if (away > 0.24) { boulder(k, [g[0], groundHeight(g[0], g[2]) + r * 0.3, g[2]], r, 0.75, 0.95); } q += (r * 1.5) / Math.hypot(p.half, p.depth) * 1.35 * (LOW ? 2 : 1); }
    for (let q = 0; q < 3; q++) { const [u, v] = POOL_EDGE(0.5 + q * 0.95, p.half * 1.45, p.depth * 1.5, i), g = at(u, v, 0); y.fern([g[0], groundHeight(g[0], g[2]), g[2]], y.r(0.7, 1.1)); y.flowers([g[0] + 0.5, groundHeight(g[0], g[2]) + 0.05, g[2] + 0.2], 0.4, 6); }
    for (let q = 0; q < (LOW ? 2 : 4); q++) { const g = at(y.r(-0.4, 0.5) * p.half, p.depth * y.r(0.25, 0.6), 0); boulder(k, [g[0], p.y - 0.04, g[2]], y.r(0.2, 0.4), 0.7, 0.85); }
    const run = rill(i);
    run.forEach((q, j) => { const d = unit(plus(run[Math.min(run.length - 1, j + 1)]!, run[Math.max(0, j - 1)]!, -1)), sx: V3 = unit([-d[2], 0, d[0]]); for (const e of [-1, 1]) { P.push(...plus(q, sx, e * 0.36)); F.push(e, j * 0.36, 0, 1); if (j && e > 0) { const m = P.length / 3 - 1; I.push(m - 3, m - 2, m - 1, m - 2, m, m - 1); } if (j % (LOW ? 5 : 1) === 0) { const g = plus(q, sx, e * y.r(0.5, 0.62)); boulder(k, [g[0], groundHeight(g[0], g[2]) + 0.05, g[2]], y.r(0.13, 0.27), 0.7, 0.9); } } });
    const tail = run[run.length - 1]!, before = run[run.length - 3]!, d = unit(plus(tail, before, -1)), side: V3 = [-d[2], 0, d[0]];
    log(k, [plus(plus(tail, side, -0.95), [0, 0.42, 0]), plus(plus(tail, side, 0.95), [0, 0.45, 0])], () => 0.3, { tone: tone(CHIPS[1]!, 0.95), sides: LOW ? 6 : 9, moss: 0.95, tipA: 0.7, tipB: 0.7, fresh: 0.9 });
    k.tris([...plus(plus(tail, side, -0.4), d, -0.2), ...plus(plus(tail, side, 0.4), d, -0.2), ...plus(plus(tail, side, 0.4), plus([0, 0.3, 0], d, -0.2)), ...plus(plus(tail, side, -0.4), plus([0, 0.3, 0], d, -0.2))], Array.from({ length: 4 }, () => tone(d, -1)).flat(), [0, 0, 1, 0, 1, 1, 0, 1], [0, 1, 2, 0, 2, 3, 0, 2, 1, 0, 3, 2], { color: '#12120e', vary: 0 });
    for (const e of [-0.55, 0.55]) boulder(k, plus(plus(tail, side, e), [0, 0.02, 0]), 0.3, 0.8, 0.9);
  });
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(P), 3)); g.setAttribute('aFall', new BufferAttribute(new Float32Array(F), 4)); g.setIndex(I);
  const pools = new Mesh(g, new ShaderMaterial({
    transparent: true, depthWrite: false, side: DoubleSide, defines: { LAMPS: quality.lamps }, uniforms: { ...U, uRipple: fallMaterial().uniforms.uRipple! },
    vertexShader: 'attribute vec4 aFall; varying vec4 vF; varying vec3 vW; void main() { vF = aFall; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    // x across the fall, y metres from where it lands, z pool, w rill.
    fragmentShader: `varying vec4 vF; varying vec3 vW; ${GLSL_WORLD} uniform sampler2D uRipple;
      void main() {
        float d = length(vec2(max(abs(vF.x) - 0.8, 0.0) * 1.6, vF.y)), t = uTime;
        vec2 p = vW.xz * 0.23, flow = vF.w > 0.5 ? vec2(0.0) : normalize(vec2(vF.x, vF.y) + 0.001);
        vec4 a = texture2D(uRipple, p + vec2(t * 0.05, -t * 0.07)), b = texture2D(uRipple, p * 1.9 - vec2(t * 0.09, t * 0.04));
        if (vF.w > 0.5) { a = texture2D(uRipple, vec2(vF.x * 0.12, vF.y * 0.2 - t * 0.32)); b = texture2D(uRipple, vec2(vF.x * 0.2 + 0.4, vF.y * 0.33 - t * 0.5)); }
        vec2 slope = (a.xy + b.xy - 1.0) * 0.26;
        float ring = sin(d * 7.0 - t * 6.5 + a.b * 3.0) * exp(-d * 0.8);
        vec3 toCam = normalize(cameraPosition - vW), n = normalize(vec3(slope.x + flow.x * ring * 0.2, 1.0, slope.y + flow.y * ring * 0.2));
        float fres = 0.04 + 0.96 * pow(1.0 - max(dot(n, toCam), 0.0), 4.2);
        vec3 R = reflect(-toCam, n); R.y = abs(R.y);
        vec3 light = uSunCol * 0.20 + uSkyMid * 0.42, refl = mix(skyColor(R), uSkyMid * 0.13, smoothstep(0.5, 0.15, R.y));
        vec3 c = mix(mix(vec3(0.03, 0.21, 0.22), vec3(0.135, 0.52, 0.47), smoothstep(1.9, 0.2, d)) * light, refl, fres);
        float lace = a.a * 0.6 + b.a * 0.5;
        float foam = smoothstep(0.55, 0.80, lace * 0.78 + smoothstep(1.5, 0.0, d) * 0.55 + ring * 0.16 * smoothstep(3.0, 0.4, d)) * (1.0 - vF.w) + 0.55 * smoothstep(0.62, 0.9, lace) * vF.w;
        c = mix(c, uSunCol * 0.24 + uSkyMid * 0.5 + lampLight(vW, vec3(0.0, 1.0, 0.0)) * 0.5, clamp(foam, 0.0, 0.92));
        c += c * lampLight(vW, vec3(0.0, 1.0, 0.0)) * 1.2;
        gl_FragColor = vec4(air(c, vW, cameraPosition), vF.w > 0.5 ? 0.86 * smoothstep(1.0, 0.7, abs(vF.x)) + foam * 0.1 : 0.94);
      }`,
  }));
  pools.renderOrder = 4; pools.name = 'pools';
  return [water.build(), pools];
}

/** The dry ledge behind the west fall. A bench for two, one low lantern, and the town through moving water. */
function* buildNook(y: Yard): Generator<void> {
  const a = PLACES.nook.angle, h = PLACES.nook.y;
  y.hang(a, h, 0, (k, world) => {
    const W = NOOK_HALF, back = -1.78, dim = tone(TIMBER, 0.72);
    const wallQuad = (p: V3, q: V3, r: V3, s: V3, n: V3) => k.tris([...p, ...q, ...r, ...s], [...n, ...n, ...n, ...n], [0, 0, 3, 0, 3, 2, 0, 2], [0, 1, 2, 0, 2, 3], { color: MUD, kind: 'leaf', moss: 0.5 });
    wallQuad([-W, -0.2, back - 0.1], [W, -0.2, back - 0.1], [W, 2.9, back - 0.1], [-W, 2.9, back - 0.1], [0, 0, 1]);
    wallQuad([-W - 0.1, -0.2, 0.5], [-W - 0.1, -0.2, back - 0.1], [-W - 0.1, 2.9, back - 0.1], [-W - 0.1, 2.9, 0.5], [1, 0, 0]);
    wallQuad([W + 0.1, -0.2, back - 0.1], [W + 0.1, -0.2, 0.5], [W + 0.1, 2.9, 0.5], [W + 0.1, 2.9, back - 0.1], [-1, 0, 0]);
    wallQuad([-W, 2.75, back], [W, 2.75, back], [W, 2.75, 0.6], [-W, 2.75, 0.6], [0, -1, 0]);
    for (let v = 0.12; v < 2.6;) { const r = k.r(0.17, 0.3); log(k, [[-W, v + r, back + 0.05], [k.r(-0.4, 0.4), v + r + k.r(-0.04, 0.04), back + 0.1], [W, v + r + k.r(-0.06, 0.06), back + 0.05]], () => r, { tone: tone(CHIPS[k.r() < 0.5 ? 1 : 0]!, 0.85), sides: LOW ? 3 : 5, shell: [0, 0, 1], moss: 0.5 }); v += r * 1.85; }
    for (const q of [-1, 1]) for (let i = 0; i < 5; i++) pole(k, [q * (W + k.r(-0.05, 0.1)), -0.3, back + 0.2 + i * 0.44], [q * (W + k.r(-0.18, 0.05)), 2.85, back + 0.2 + i * 0.44], k.r(0.17, 0.25), k.r(0.15, 0.2), { tone: tone(CHIPS[i % 2 ? 0 : 4]!, 0.8), sides: LOW ? 4 : 7, moss: 0.5, tipA: 0, tipB: 0 });
    for (let i = 0; i < (LOW ? 5 : 9); i++) pole(k, [(i / (LOW ? 4 : 8) - 0.5) * W * 1.95, 2.66 + k.r(-0.05, 0.05), back], [(i / (LOW ? 4 : 8) - 0.5) * W * 1.95 + k.r(-0.1, 0.1), 2.62, k.r(0.6, 1.0)], 0.17, 0.15, { tone: dim, moss: 0.3, tipA: 0, fresh: 1 });
    log(k, [[-W - 0.9, 2.62, 0.5], [0, 2.86, 0.62], [W + 0.9, 2.58, 0.5]], (t) => mix(0.44, 0.36, t), { tone: tone(CHIPS[1]!, 0.95), sides: LOW ? 6 : 10, moss: 0.95, tipA: 0.9, tipB: 0.9, fresh: 0.9 });
    // Floor: river stones at the lip, then planks worn pale.
    for (let i = 0; i < (LOW ? 7 : 12); i++) { const w = (2 * W) / (LOW ? 7 : 12), x = -W + (i + 0.5) * w; plank(k, [x, -0.05, back], [x + k.r(-0.03, 0.03), -0.05, 0.92 + k.r(-0.12, 0.1)], w * 0.97, 0.1, tone(CHIPS[i % 4 === 1 ? 2 : 4]!, 0.95), 0.3); }
    for (let x = -W; x < W + 0.3;) { const r = k.r(0.24, 0.42); boulder(k, [x, -0.36, 1.05 + k.r(-0.08, 0.1)], r, 0.95, 0.95); x += r * 1.7; }
    // The bench. It has been sat on.
    plank(k, [-1.0, 0.44, -1.02], [1.0, 0.46, -1.0], 0.56, 0.16, tone(HONEY, 0.78), 0);
    for (const x of [-0.68, 0.66]) pole(k, [x, -0.05, -1.02], [x, 0.4, -1.02], 0.21, 0.19, { tone: dim, tipA: 0, tipB: 0, moss: 0.3 });
    for (const [v, t] of [[0.82, 0.2], [1.07, 0.18]] as const) plank(k, [-0.95, v, -1.38], [0.95, v + 0.02, -1.4], 0.07, t, tone(CHIPS[4]!, 1.05));
    for (const x of [-0.8, 0.8]) pole(k, [x, 0.3, -1.32], [x, 1.32, -1.46], 0.06, 0.05, { tone: TIMBER });
    if (!LOW) { k.at(-0.42, 0.6, -0.98, 0.1, () => k.block(0, 0, 0, 0.5, 0.15, 0.46, { color: INDIGO, kind: 'cloth' }, 0.07, 0)); k.at(0.44, 0.6, -1.0, -0.14, () => k.block(0, 0, 0, 0.5, 0.15, 0.46, { color: CREAM, kind: 'cloth' }, 0.07, 0)); }
    pole(k, [1.75, 2.62, -0.9], [1.75, 2.5, -0.25], 0.05, 0.045, { tone: DARK, sides: 4 });
    lantern(k, 1.75, 2.42, -0.3, 0.62, 0.4, 2.4);
    const l = world(1.6, 2.1, 0.0); y.lamps.push({ x: l[0], y: l[1], z: l[2], radius: 7, color: [1.25, 0.62, 0.22], phase: 0.4 }); y.glow(world(1.75, 2.2, -0.3), 1.3, 0.4, 0.45);
    for (const [x, z, q] of [[-2.35, 0.55, 0.7], [2.3, 0.6, 0.6], [-2.4, -1.4, 0.5]] as const) y.fern(world(x, 0, z), q);
    for (const [x, q] of [[-2.8, 1.6], [-2.35, 0.7], [3.9, 0.8]] as const) y.trail(world(x, 2.6, 0.85), 0.3, q);
    for (const x of [-1.9, 1.0]) y.flowers(world(x, 0.02, 0.85), 0.2, 4);
  });
  const s = NOOK_S, step = (q: number, r: number, v: number): V3 => damPoint(q / ARC, r, v);
  y.decks.push({ kind: 'ribbon', points: trace((q) => step(s + mix(-NOOK_HALF + 0.25, NOOK_HALF - 0.1, q), 39.75, h), 6), width: 2.7 });
  const way = [step(s + NOOK_HALF - 0.5, 38.75, h), step(s + NOOK_HALF + 0.7, 38.4, 0.38), step(s + NOOK_HALF + 2.0, 37.8, 0.1)];
  y.decks.push({ kind: 'ribbon', points: way, width: 1.3 });
  for (const [q, p] of curve(way, 2).entries()) if (q) y.kits[0]!.rock(p[0], p[1] - 0.17, p[2], 0.55, 0.2, 0.48, { color: tone(STONE, y.r(0.85, 1.05)), kind: 'stone', moss: 0.45 }, LOW ? 4 : 7);
  const b = damPoint(a, 40.55); y.solids.push({ x: b[0], z: b[2], y0: 0, y1: 1.0, r: 1, hw: 1.0, hd: 0.3, yaw: -a });
}

/** The lake side: a jetty with four berths, drowned trees, lilies, and a line of lanterns leading out. */
function* buildLakeSide(y: Yard): Generator<void> {
  const a = DOCK, k = y.shore, o = dockPoint(), c = Math.cos(a), s = Math.sin(a), at = (x: number, out: number, h = 0): V3 => [o[0] + x * c + out * s, TOP + h, o[2] + x * s - out * c];
  for (let i = 0; i < 7; i++) plank(k, at(-3.6 - k.r(0, 0.2), -1.5 + i * 0.37, -0.07), at(3.6 + k.r(0, 0.2), -1.5 + i * 0.37, -0.07), 0.36, 0.11, tone(CHIPS[i === 3 ? 2 : 4]!, 1.1), 0.2);
  for (let i = 0; i < 17; i++) plank(k, at(-0.85 - k.r(0, 0.12), 1.1 + i * 0.38, -0.1), at(0.85 + k.r(0, 0.12), 1.1 + i * 0.38, -0.1 + k.r(-0.01, 0.01)), 0.36, 0.1, tone(CHIPS[i % 6 === 2 ? 2 : 4]!, 1.1), 0.2);
  for (const [x, out, h] of [[-3.5, 1.1, 0.75], [3.5, 1.1, 0.8], [-0.95, 3.4, 0.62], [0.95, 3.5, 0.7], [-0.95, 7.3, 0.8], [0.95, 7.4, 2.5], [-3.5, -1.2, 2.4]] as const) {
    yield;
    const p = at(x, out); pole(k, [p[0], 9.4, p[2]], [p[0] + k.r(-0.08, 0.08), TOP + h, p[2] + k.r(-0.08, 0.08)], 0.17, 0.13, { tone: tone(TIMBER, 1.05), sides: LOW ? 5 : 8, moss: 0.4, tipA: 0, fresh: 1 });
    if (h < 1) for (let j = 0; j < 3; j++) k.tube(trace((q) => [p[0] + Math.cos(q * TAU) * 0.18, TOP + 0.32 + j * 0.06, p[2] + Math.sin(q * TAU) * 0.18], 7), 0.032, { color: ROPE, kind: 'cloth' }, 3, false);
    else { const arm = at(x * 0.62, out, h - 0.12); pole(k, [p[0], TOP + h - 0.12, p[2]], arm, 0.05, 0.04, { tone: DARK, sides: 4 }); lantern(k, arm[0], arm[1], arm[2], 0.8, 0.82); y.lamp(plus(arm, [0, -0.3, 0]), 9, 0.82); }
  }
  for (const x of [-0.7, 0.7]) pole(k, at(x, 0.9, -0.24), at(x, 7.5, -0.24), 0.13, 0.12, { tone: TIMBER });
  y.decks.push({ kind: 'ribbon', points: [at(-3.6, -0.35), at(3.6, -0.35)], width: 2.6 }, { kind: 'ribbon', points: [at(0, 0.8), at(0, 7.5)], width: 1.8 });

  // Lanterns on leaning posts, walking out into the mist.
  [[0.4, 13, -0.4], [2.6, 23, 0.35], [6.6, 37, -0.3], [13.5, 57, 0.4], [24, 86, -0.35], [41, 128, 0.3]].forEach(([x, out, tilt], i) => {
    const p = at(x!, out!), top: V3 = [p[0] + tilt!, 16.2, p[2]], m = i < 3 ? 1 : 1.35;
    pole(k, [p[0] - tilt! * 0.8, 8.5, p[2]], top, 0.16 * m, 0.11 * m, { tone: tone(TIMBER, 0.95), moss: 0.4, tipA: 0, fresh: 1 });
    if (!LOW && i < 4) pole(k, [p[0] + 0.9, 8.5, p[2] + 0.4], [p[0] + tilt! * 0.4, 14.9, p[2] + 0.05], 0.1, 0.09, { tone: tone(TIMBER, 0.85), moss: 0.4, tipA: 0 });
    const arm: V3 = [top[0] - Math.sign(tilt!) * 0.6, 15.95, top[2]];
    pole(k, plus(top, [0, -0.25, 0]), arm, 0.05, 0.04, { tone: DARK, sides: 4 });
    lantern(k, arm[0], arm[1], arm[2], 0.85 * m, 0.84 + i * 0.022, 5.5); y.lamp(plus(arm, [0, -0.3, 0]), 5.5, 0.84 + i * 0.022, 1.1); y.glow(plus(arm, [0, -0.3, 0]), 2.4 + i * 0.7, 0.84 + i * 0.022, 1);
  });

  // The wood that stood here before the lake did. It drowned in groves, and a few trees never noticed.
  const snag = (b: number, r: number, tall: number, green: boolean) => {
    const p = damPoint(b, r, 8.2), w = y.r(0.14, 0.3) + tall * 0.022, dx = y.r(-0.13, 0.13) * tall, dz = y.r(-0.13, 0.13) * tall, mid: V3 = [p[0] + dx * 0.3, DAM.lake + tall * 0.4, p[2] + dz * 0.1], top: V3 = [p[0] + dx, DAM.lake + tall, p[2] + dz], kk = y.shore;
    log(kk, curve([p, mid, top], LOW ? 1 : 2), (t) => w * mix(1.25, 0.36, t), { tone: tone(CHIPS[y.r() < 0.5 ? 2 : 5]!, 0.72), sides: LOW ? 4 : 6, kind: 'bark', moss: 0.35 });
    for (let j = 0; j < (LOW ? 2 : 4); j++) { const t = 0.25 + j * 0.17 + y.r(0, 0.1), base = blend(mid, top, t), q = y.r(0, TAU), l = tall * y.r(0.14, 0.34) * (1.25 - t); kk.tube([base, plus(base, [Math.cos(q) * l * 0.6, l * 0.22, Math.sin(q) * l * 0.6]), plus(base, [Math.cos(q) * l, l * 0.6, Math.sin(q) * l])], (v) => mix(w * 0.34, 0.03, v), { color: tone(CHIPS[2]!, 0.66), kind: 'wood' }, LOW ? 3 : 4, false); }
    if (green) y.crown(kk, top, tall * y.r(0.24, 0.34));
  };
  for (const [b, out, spread, n] of [[0.13, 27, 0.07, 6], [0.27, 52, 0.07, 6], [-0.24, 74, 0.05, 5], [-0.74, 20, 0.1, 6], [0.72, 17, 0.1, 5], [-1.12, 30, 0.12, 5], [1.15, 34, 0.12, 5]] as const) for (let i = 0; i < (LOW ? 2 : n); i++) snag(b + y.r(-spread, spread), DAM.outer + out * y.r(0.72, 1.4), y.r(2.2, 5) * (1 + out * 0.016), i % 3 === 0);
  for (const [b, out, tall] of [[0.5, 6, 2.4], [-0.66, 9, 3.2], [-0.95, 6, 1.5], [0.95, 8, 2.6], [0.24, 13, 1.2]] as const) snag(b, DAM.outer + out, tall, false);
  // Lily rafts, drawn together by whatever shelter there is.
  for (const [b, out, spread, n] of [[-0.36, 3.6, 1.9, 24], [-0.55, 5.5, 2.4, 26], [0.34, 3.4, 2.2, 30], [0.2, 7.5, 2.0, 16], [0.62, 3.0, 2.4, 22], [-0.9, 4.4, 2.6, 22], [-0.22, 11, 2.2, 14], [1.05, 4, 2.4, 16]] as const) for (let i = 0; i < n * (LOW ? 0.25 : 1); i++) {
    yield;
    const q = y.r(0, TAU), d = Math.sqrt(y.r()) * spread, p = damPoint(b + (Math.cos(q) * d * 1.5) / 47, DAM.outer + Math.max(0.7, out + Math.sin(q) * d), DAM.lake + 0.025 + y.r(0, 0.012));
    y.pad(p, y.r(0.17, 0.42), y.r() < 0.13);
  }
  for (const [b, out, n] of [[-0.31, 1.0, 12], [0.26, 1.1, 14], [0.46, 1.0, 10], [-0.68, 1.2, 12], [0.9, 1.1, 10]] as const) for (let i = 0; i < n * (LOW ? 0.5 : 1); i++) { const p = damPoint(b + y.r(-0.03, 0.03), DAM.outer + out + y.r(-0.4, 0.7), DAM.lake - 0.1); y.reed(p, y.r(0.8, 1.7)); }
}

/** Water from the wall to the far north, kept out of the town by its shape. */
function lakeSheet(): BufferGeometry {
  const P: number[] = [], N: number[] = [], T: number[] = [], I: number[] = [], n = LOW ? 22 : 64, rs = [44.5, 52, 64, 90, 140, 260, 900];
  for (const r of rs) for (let i = 0; i <= n; i++) { const p = damPoint(mix(-1.612, 1.612, i / n), r); P.push(p[0], 0, p[2]); N.push(0, 1, 0); T.push(0, 0); }
  for (let j = 0; j < rs.length - 1; j++) for (let i = 0; i < n; i++) { const o = j * (n + 1) + i; I.push(o, o + 1, o + n + 1, o + 1, o + n + 2, o + n + 1); }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(P), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(N), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(T), 2)); g.setIndex(I);
  return g;
}

const QUAD = new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]);
function sprites(rows: number[], width: number, name: string, material: ShaderMaterial, attributes: Record<string, [number, number]>): Mesh {
  const g = new InstancedBufferGeometry(), n = rows.length / width;
  g.setAttribute('position', new BufferAttribute(QUAD, 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  for (const [key, [from, len]] of Object.entries(attributes)) { const v = new Float32Array(n * len); for (let i = 0; i < n; i++) for (let j = 0; j < len; j++) v[i * len + j] = rows[i * width + from + j]!; g.setAttribute(key, new InstancedBufferAttribute(v, len)); }
  g.instanceCount = n;
  const m = new Mesh(g, material);
  m.frustumCulled = false; m.renderOrder = 7; m.name = name;
  return m;
}
/** Soft light around every window and lantern, so the wall looks lived in from across the town. */
const haloMaterial = () => new ShaderMaterial({
  transparent: true, depthWrite: false, blending: AdditiveBlending, defines: { LAMPS: quality.lamps }, uniforms: { ...U },
  vertexShader: `${GLSL_WORLD} attribute vec3 aAt; attribute vec3 aGlow; varying vec2 vQ; varying float vOn;
    void main() { vQ = position.xy; vec4 e = viewMatrix * vec4(aAt, 1.0); float far = length(e.xyz);
      vOn = smoothstep(aGlow.y, aGlow.y + 0.05, uIgnite * 1.05) * aGlow.z * uLampPower * (0.94 + 0.06 * sin(uTime * 2.3 + aGlow.y * 80.0)) * exp(-far * 0.007) * smoothstep(1.2, 5.0, far);
      e.xyz *= 1.0 - min(0.5, aGlow.x * 0.32) / max(far, 1.0); e.xy += position.xy * aGlow.x; gl_Position = projectionMatrix * e; }`,
  fragmentShader: `varying vec2 vQ; varying float vOn; uniform float uNight; void main() { float r = length(vQ); if (r > 1.0) discard; float k = pow(1.0 - r, 2.6); gl_FragColor = vec4(vec3(1.0, 0.46, 0.13) * k * vOn * mix(0.14, 0.42, uNight), 1.0); }`,
});
/** Spray, chimney smoke, falling drops and the long mist on the lake. */
const mistMaterial = () => new ShaderMaterial({
  transparent: true, depthWrite: false, defines: { LAMPS: quality.lamps }, uniforms: { ...U },
  vertexShader: `${GLSL_WORLD} attribute vec3 aAt; attribute vec4 aSize; attribute vec2 aPace; varying vec2 vQ; varying vec3 vW; varying float vA, vSeed;
    void main() { float age = aPace.x > 0.0 ? fract(uTime * aPace.x + aSize.w) : 0.5; vQ = position.xy; vSeed = aSize.w; vec3 p = aAt;
      p.y += aSize.z < 0.0 ? aSize.z * age * age : aSize.z * age;
      if (aSize.z > 0.0) p.xz += uWind.xy * uWind.z * age * age * aSize.z * 0.55;
      vA = aPace.y * (aPace.x > 0.0 ? (aSize.z < 0.0 ? 1.0 : smoothstep(0.0, 0.18, age) * (1.0 - age)) : 1.0);
      if (aPace.x == 0.0) p.x += sin(uTime * 0.03 + aSize.w * 6.0) * 6.0;
      float grow = aSize.z > 0.0 ? 0.55 + age * 0.9 : 1.0; vec4 e = viewMatrix * vec4(p, 1.0); vA *= smoothstep(0.8, 3.5, length(e.xyz)); e.xy += position.xy * aSize.xy * grow; vW = p; gl_Position = projectionMatrix * e; }`,
  fragmentShader: `varying vec2 vQ; varying vec3 vW; varying float vA, vSeed; ${GLSL_WORLD}
    void main() { float r = length(vQ); if (r > 1.0) discard; float n = texture2D(uDetail, vQ * 0.17 + vSeed * 3.1 + uTime * vec2(0.004, -0.011)).r;
      float a = vA * smoothstep(1.0, 0.0, r + (n - 0.5) * 0.7) * smoothstep(1.0, 0.7, r); vec3 c = uSunCol * 0.17 + uSkyMid * 0.42 + uFogCol * 0.12 + lampLight(vW, vec3(0.0, 1.0, 0.0)) * 0.3; gl_FragColor = vec4(air(c, vW, cameraPosition), a); }`,
});

/** Cloth on lines, stirred a little every frame. */
function buildWash(y: Yard): { mesh: Mesh; tick: (time: number) => void } {
  const k = new Kit(31), move: number[] = [], cols = LOW ? 2 : 4, rows = LOW ? 3 : 5;
  for (const w of y.wash) for (let n = 0; n < w.count; n++) {
    const t = (n + 0.7) / (w.count + 0.4), top = plus(blend(w.from, w.to, t), [0, -w.sag * 4 * t * (1 - t), 0]), d = unit(plus(w.to, w.from, -1)), out = unit(cross(d, [0, 1, 0])), kind = Math.floor(y.r(0, 3.99)), wide = w.big * [0.62, 0.78, 0.5, 0.34][kind]!, tall = w.big * [0.72, 0.56, 0.82, 0.5][kind]!, c = (n + kind) % 2 ? INDIGO : CREAM, trim = (n + kind) % 2 ? CREAM : INDIGO;
    const P: number[] = [], N: number[] = [], T: number[] = [], C: number[] = [], I: number[] = [];
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) {
      const v = j / rows, u = i / cols - 0.5, sleeve = kind === 2 && v < 0.3 ? 1.45 : 1, p = plus(plus(top, d, u * wide * sleeve * (1 - 0.06 * v)), [0, -v * tall + (j ? 0 : -0.03 * Math.cos(u * 12)) - Math.abs(u) * 0.05, 0]);
      P.push(...p); N.push(...out); T.push(u * wide, v * tall); C.push(...tone(kind === 1 && j === 4 || kind === 0 && j % 2 === 1 ? trim : c, 1.05 - 0.16 * Math.cos(u * 14 + n)));
      move.push(out[0], out[2], Math.pow(v, 1.4) * tall * 0.34, n * 1.7 + u * 2.2 + v * 1.5);
      if (i && j) { const q = j * (cols + 1) + i; I.push(q, q - 1, q - cols - 2, q, q - cols - 2, q - cols - 1); }
    }
    k.tris(P, N, T, I, { color: c, kind: 'cloth' }, C);
  }
  const mesh = new Mesh(k.build(), paint({ doubleSided: true })), at = mesh.geometry.getAttribute('position') as BufferAttribute, rest = (at.array as Float32Array).slice();
  mesh.castShadow = true; mesh.receiveShadow = true; mesh.name = 'washing';
  return { mesh, tick: (time) => {
    const p = at.array as Float32Array;
    for (let i = 0; i < at.count; i++) { const o = i * 4, a = move[o + 2]! * (0.35 + 0.65 * Math.sin(time * 1.5 + move[o + 3]!) + 0.25 * Math.sin(time * 3.7 + move[o + 3]! * 2)); p[i * 3] = rest[i * 3]! + move[o]! * a; p[i * 3 + 2] = rest[i * 3 + 2]! + move[o + 1]! * a; }
    at.needsUpdate = true;
  } };
}

function closeOff(y: Yard): void {
  const n = PLACES.nook.angle, w = NOOK_HALF / 39.5, A = 1.55;
  y.bar(-A, n - w, 39.0, 41.4, -2, 11.4); y.bar(n + w, 0.36, 39.0, 41.4, -2, 11.4); y.bar(0.36, 0.56, 39.3, 41.4, -2, 11.4); y.bar(0.56, A, 39.2, 41.4, -2, 11.4);
  y.bar(n - w, n + w, 39.0, 41.4, NOOK_TOP, 11.4); y.bar(n - w - 0.01, n + w + 0.01, 41.25, 42.2, -2, NOOK_TOP);
  y.bar(-A, 0.36, 40.4, 41.4, 11.4, TOP - 0.25); y.bar(0.56, A, 40.2, 41.4, 11.4, TOP - 0.25); y.bar(0.36, 0.56, 41.3, 42, 11.4, TOP - 0.25);
  // Rails on the crest, open at the stair, the gatehouse and the jetty.
  y.bar(-A, gateAngle - 0.075, 40.9, 41.12, TOP - 0.2, TOP + 0.95); y.bar(gateAngle + 0.075, 0.354, 40.9, 41.12, TOP - 0.2, TOP + 0.95); y.bar(0.462, A, 40.9, 41.12, TOP - 0.2, TOP + 0.95);
  y.bar(-A, DOCK - 0.082, 44.45, 44.8, TOP - 0.3, TOP + 0.55); y.bar(DOCK + 0.082, gateAngle - 0.075, 44.45, 44.8, TOP - 0.3, TOP + 0.55); y.bar(gateAngle + 0.075, A, 44.45, 44.8, TOP - 0.3, TOP + 0.55);
  for (let i = 0; i < 24; i++) { const t0 = i / 25, t1 = (i + 1) / 25; if (LANDINGS.every((q) => Math.abs((t0 + t1) / 2 - q) > 0.045)) y.bar(mix(STAIR.from, STAIR.to, t1), mix(STAIR.from, STAIR.to, t0), 36.9, 37.06, t0 * TOP - 0.4, t1 * TOP + 0.8); }
  for (const t of LANDINGS) { const a = mix(STAIR.from, STAIR.to, t), h = t * TOP; y.bar(a - 0.036, a + 0.036, 34.85, 35.02, h - 0.4, h + 0.85); for (const q of [-1, 1]) y.bar(a + q * 0.0345 - 0.0015, a + q * 0.0345 + 0.0015, 34.95, 36.8, h - 0.4, h + 0.85); }
  // Under the foot of the stair, where it is too low to duck.
  for (let i = 0; i < 7; i++) { const t = i * 0.024; y.bar(mix(STAIR.from, STAIR.to, t + 0.024), mix(STAIR.from, STAIR.to, t), 37.2, 39.2, -2, t * TOP - 0.02); }
}

export function buildDam(): Part & { lake: Water } { return finish(buildDamSteps()); }
export function* buildDamSteps(): Generator<void, Part & { lake: Water }> {
  const y = new Yard(), group = new Group();
  group.name = 'dam';
  yield* buildWall(y); yield* buildTrunks(y); yield* buildFoot(y); yield* buildHomes(y); yield* buildStair(y); yield* buildCrest(y); yield* buildEnds(y); yield* buildNook(y); yield* buildLakeSide(y);
  yield;
  const wet = buildFalls(y);
  yield;
  const wash = buildWash(y);
  yield;
  closeOff(y);
  for (let i = 0; i < (LOW ? 7 : 18); i++) { const b = y.r(-0.95, 0.95), r = y.r(95, 330), p = damPoint(b, r, DAM.lake + y.r(1, 3.4)); y.mist.push(p[0], p[1], p[2], r * y.r(0.2, 0.36), y.r(2.2, 5) * (1 + r / 260), 0, y.r(), 0, y.r(0.2, 0.42)); }

  // Shadows come from the faces the sun sees, because the buried backs of the logs were never made.
  const wood = makePaint(); wood.shadowSide = FrontSide;
  const solid = (g: BufferGeometry, m = wood) => { const mesh = new Mesh(g, m); mesh.castShadow = mesh.receiveShadow = true; group.add(mesh); return mesh; };
  const walls: Mesh[] = [];
  for(const k of y.kits) { walls.push(solid(k.build())); yield; }
  const leaves = solid(y.leaves.build(), paint({doubleSided:true}));
  yield;
  solid(y.shore.build());
  yield;
  group.add(canopy(canopyGeometry(y.ivy, { leaf: 'ivy', dark: '#22462c', mid: '#477a36', light: '#93b04c', size: 0.44, density: LOW ? 0.8 : 1.1, seed: 3 }), 'ivy', undefined, 0.05));
  yield;
  group.add(canopy(canopyGeometry(y.crowns, { leaf: 'broad', dark: '#2a4a2c', mid: '#6c8a36', light: '#d2b04a', size: 0.62, density: LOW ? 0.9 : 1.25, seed: 4 }), 'broad', undefined, 0.1));
  const halos = sprites(y.halos, 6, 'halos', haloMaterial(), { aAt: [0, 3], aGlow: [3, 3] }), mist = sprites(y.mist, 9, 'mist', mistMaterial(), { aAt: [0, 3], aSize: [3, 4], aPace: [7, 2] });
  group.add(wash.mesh, ...wet, halos, mist);

  const lake = new Water({ level: DAM.lake, half: 120, span: 1, flow: () => [0.05, 0.03, 0] });
  lake.mesh.geometry.dispose(); lake.mesh.geometry = lakeSheet(); lake.mesh.name = 'lake';
  group.add(lake.mesh);
  lake.unmirrored.push(...walls, leaves);
  return { group, lamps: y.lamps, solids: y.solids, decks: y.decks, lake, unmirrored: [mist, wash.mesh, ...wet], tick: (_, time) => wash.tick(time) };
}
