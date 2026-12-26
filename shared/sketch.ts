// Words in, something you can touch out. No model and no network: a small grammar, a shelf of body plans and a seed.
import { SCALE } from './log.ts';
import { LIMITS, readThing } from './thing.ts';
import type { Does, Habit, Hears, Part, Shape, Stuff, Thing, ThingKind } from './thing.ts';

export interface Sketch {
  thing: Thing;
  /** Words it understood, in the order they were written. */
  got: string[];
  /** Words it left out. Say so. */
  missed: string[];
  from?: { words: string; kind: ThingKind; size: number; seed: number };
}

/* ---------- small sums ---------- */

export type V = [number, number, number];
type Turn = [x: number, y: number, z: number, w: number];
const NONE: Turn = [0, 0, 0, 1];
const mul = (a: Turn, b: Turn): Turn => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
const undo = (q: Turn): Turn => [-q[0], -q[1], -q[2], q[3]];
function spin(q: Turn, v: V): V {
  const [x, y, z, w] = q, tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0]);
  return [v[0] + w * tx + y * tz - z * ty, v[1] + w * ty + z * tx - x * tz, v[2] + w * tz + x * ty - y * tx];
}
/** Degrees, x then y then z, the same order the builder uses. */
function turnOf(r: V): Turn {
  const [a, b, c] = r.map((d) => (d * Math.PI) / 360) as V, s1 = Math.sin(a), c1 = Math.cos(a), s2 = Math.sin(b), c2 = Math.cos(b), s3 = Math.sin(c), c3 = Math.cos(c);
  return [s1 * c2 * c3 + c1 * s2 * s3, c1 * s2 * c3 - s1 * c2 * s3, c1 * c2 * s3 + s1 * s2 * c3, c1 * c2 * c3 - s1 * s2 * s3];
}
function degreesOf([x, y, z, w]: Turn): V {
  const D = 180 / Math.PI, s = Math.min(1, Math.max(-1, 2 * (x * z + w * y)));
  return Math.abs(s) < 0.99999
    ? [Math.atan2(-2 * (y * z - w * x), 1 - 2 * (x * x + y * y)) * D, Math.asin(s) * D, Math.atan2(-2 * (x * y - w * z), 1 - 2 * (y * y + z * z)) * D]
    : [Math.atan2(2 * (y * z + w * x), 1 - 2 * (x * x + z * z)) * D, Math.asin(s) * D, 0];
}
const add = (a: V, b: V, k = 1): V => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const mid = (a: number, b: number, t: number) => a + (b - a) * t;
const within = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** The same seed always rolls the same numbers. */
export function dice(seed: number): () => number {
  let s = (seed >>> 0) ^ 0x9e3779b9;
  return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const hashOf = (text: string): number => { let h = 2166136261; for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619); return h >>> 0; };

/* ---------- colour ---------- */

type HSL = [h: number, s: number, l: number];
function toHsl(hex: string): HSL {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as V, hi = Math.max(r, g, b), lo = Math.min(r, g, b), d = hi - lo, l = (hi + lo) / 2;
  if (!d) return [0, 0, l];
  const h = hi === r ? ((g - b) / d + 6) % 6 : hi === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h / 6, d / (1 - Math.abs(2 * l - 1)), l];
}
function fromHsl([h, s, l]: HSL): string {
  const f = (n: number) => { const k = (n + (((h % 1) + 1) % 1) * 12) % 12; return Math.round((l - within(s, 0, 1) * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1))) * 255).toString(16).padStart(2, '0'); };
  return `#${f(0)}${f(8)}${f(4)}`;
}
/** Turn the hue, and scale how strong and how light a colour is. */
export const shift = (hex: string, h: number, s = 1, l = 1): string => { const c = toHsl(hex); return fromHsl([c[0] + h, c[1] * s, within(c[2] * l, 0.03, 0.96)]); };
const blendHex = (a: string, b: string, t: number): string => `#${[1, 3, 5].map((i) => Math.round(mid(parseInt(a.slice(i, i + 2), 16), parseInt(b.slice(i, i + 2), 16), t)).toString(16).padStart(2, '0')).join('')}`;

const EYE = '#17110e', CREAM = '#efe2c4', AMBER = '#ffb347', PALE = '#d9b27c', OAK = '#9a6438', DARK = '#5a3a26', ROPE = '#c9a86c', BRASS = '#d9a441', IRON = '#5d6468', LEAF = '#5f9238', FERN = '#3f7440', RED = '#c0452f', BLUE = '#3f6d9e', PINK = '#e29a9a', BEAK = '#e8a035', STONE = '#96948c', WATER = '#4fb3bd', STRAW = '#dcb866', NAVY = '#2f4470', PLUM = '#7c4a78', BERRY = '#a8324a', TEAL = '#2f8480', GOLD = '#e3b341';
/** Colours that sit well together in lamplight. Painted things pick from these. */
const PAINTS = ['#c0452f', '#d9772e', '#e3b341', '#7d9b3f', '#3f7a55', '#2f8480', '#3f6d9e', '#4d4f86', '#7c4a78', '#c46a7c', '#e8dcc0', '#8a4b32'];

/* ---------- clay ---------- */

interface Tone { c: string; m: Stuff }
type Look = 0 | 1 | 2 | string;
interface Bit { s: Shape; p: V; z: V; q: Turn; c: string; m: Stuff; limb: string; rank: number; tone: number }
type Eyes = 'bead' | 'big' | 'owl' | 'glow' | 'none';
interface Face { p: V; q: Turn; r: number; limb: string; eyes: Eyes; mouth: boolean; lid: string; gap: number; drawn: boolean }
interface Mark { p: V; w: number }
interface Opt { r?: V; l?: string; m?: Stuff; k?: number }
interface Box { min: V; max: V }

const toneOf = (look: string, stuff: Stuff = 'clay'): Tone => { const [a, b] = look.split(' '); return b ? { m: a as Stuff, c: b } : { m: stuff, c: a }; };
const halfOf = (b: { s: Shape; z: V; q: Turn }): V => {
  const ax = spin(b.q, [b.z[0] / 2, 0, 0]), ay = spin(b.q, [0, b.z[1] / 2, 0]), az = spin(b.q, [0, 0, b.z[2] / 2]), square = b.s === 'block' || b.s === 'wedge' || b.s === 'rod' || b.s === 'cloth' || b.s === 'cup' || b.s === 'cone';
  return [0, 1, 2].map((k) => (square ? Math.abs(ax[k]) + Math.abs(ay[k]) + Math.abs(az[k]) : Math.hypot(ax[k], ay[k], az[k]))) as V;
};

/** A model being made: soft shapes, named limbs, and the few places other things may be fixed to. */
class Clay {
  bits: Bit[] = [];
  face: Face | null = null;
  /** Named places: `top` to stand things on, `spout`, `hold`, `inside`. `w` is how wide a thing fits there. */
  marks: Record<string, Mark> = {};
  skin: Tone[];
  readonly r: () => number;
  /** 0 draws everything, 1 leaves out the trimmings, for crowds and small companions. */
  readonly plain: number;
  private frame: { p: V; q: Turn; k: number } = { p: [0, 0, 0], q: NONE, k: 1 };
  private limb = '';
  constructor(skin: Tone[], r: () => number, plain = 0) { this.skin = skin; this.r = r; this.plain = plain; }

  one<T>(list: readonly T[]): T { return list[Math.floor(this.r() * list.length) % list.length]; }
  /** A number near `v`, a little different for every seed. */
  about(v: number, by = 0.1): number { return v * (1 + (this.r() - 0.5) * 2 * by); }
  tone(look: Look, m?: Stuff): Tone { const t = typeof look === 'number' ? this.skin[look] ?? this.skin[0] : toneOf(look); return m ? { c: t.c, m } : t; }
  spot(p: V): V { return add(this.frame.p, spin(this.frame.q, p.map((v) => v * this.frame.k) as V)); }

  private lay(s: Shape, p: V, z: V, q: Turn, look: Look, o: Opt): this {
    const rank = o.k ?? 0;
    if (rank > 1 && this.plain) return this;
    const f = this.frame, t = this.tone(look, o.m);
    this.bits.push({ s, p: this.spot(p), z: z.map((v) => Math.max(0.004, Math.abs(v) * f.k)) as V, q: mul(f.q, q), c: t.c, m: t.m, limb: o.l ?? this.limb, rank, tone: typeof look === 'number' ? look : -1 });
    return this;
  }
  put(s: Shape, p: V, z: V, look: Look = 0, o: Opt = {}): this { return this.lay(s, p, z, o.r ? turnOf(o.r) : NONE, look, o); }
  /** The same on both sides. */
  two(s: Shape, p: V, z: V, look: Look = 0, o: Opt = {}): this {
    const q = o.r ? turnOf(o.r) : NONE;
    return this.lay(s, p, z, q, look, o).lay(s, [-p[0], p[1], p[2]], z, [q[0], -q[1], -q[2], q[3]], look, o);
  }
  /** A rod, or any upright shape, from one place to another. */
  bar(a: V, b: V, t: number, look: Look = 0, o: Opt = {}, s: Shape = 'rod'): this {
    const d = add(b, a, -1), l = Math.hypot(...d) || 0.001, n = d.map((v) => v / l) as V;
    const q: Turn = n[1] < -0.9999 ? [1, 0, 0, 0] : ((): Turn => { const w = 1 + n[1], m = Math.hypot(n[2], n[0], w); return [n[2] / m, 0, -n[0] / m, w / m]; })();
    return this.lay(s, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], [t, l, t], q, look, o);
  }
  /** Growing out from `p`: `a` is which way round, `tilt` how far it leans from upright, in degrees. */
  out(s: Shape, p: V, len: number, w: number, d: number, a: number, tilt: number, look: Look = 0, o: Opt = {}): this {
    const t = (tilt * Math.PI) / 180, way: V = [Math.cos(a) * Math.sin(t), Math.cos(t), Math.sin(a) * Math.sin(t)];
    return this.lay(s, add(p, way, len / 2), [w, len, d], mul(turnOf([0, 90 - (a * 180) / Math.PI, 0]), turnOf([tilt, 0, 0])), look, o);
  }
  bars(points: V[], t0: number, t1: number, look: Look = 0, o: Opt = {}): this { for (let i = 1; i < points.length; i++) { const t = mid(t0, t1, points.length > 2 ? (i - 1) / (points.length - 2) : 0); this.bar(points[i - 1], points[i], t, look, o); } return this; }
  around(n: number, fn: (angle: number, i: number) => void, from = 0): this { for (let i = 0; i < n; i++) fn(from + (i / n) * Math.PI * 2, i); return this; }
  at(p: V, r: V, k: number, fn: () => void): this {
    const old = this.frame;
    this.frame = { p: this.spot(p), q: mul(old.q, turnOf(r)), k: old.k * k };
    fn();
    this.frame = old;
    return this;
  }
  as(limb: string, fn: () => void): this { const old = this.limb; this.limb = limb; fn(); this.limb = old; return this; }
  mark(name: string, p: V, w = 0.5): this { this.marks[name] = { p: this.spot(p), w: w * this.frame.k }; return this; }
  /** Say where a face belongs. It is drawn last, once we know the mood. */
  look(p: V, r: number, o: { eyes?: Eyes; mouth?: boolean; lid?: Look; gap?: number; drawn?: boolean } = {}): this {
    this.face = { p: this.spot(p), q: this.frame.q, r: r * this.frame.k, limb: this.limb, eyes: o.eyes ?? 'bead', mouth: o.mouth ?? true, lid: this.tone(o.lid ?? 0).c, gap: o.gap ?? 0.46, drawn: o.drawn ?? true };
    return this;
  }

  box(list = this.bits): Box {
    const min: V = [99, 99, 99], max: V = [-99, -99, -99];
    for (const b of list) { const h = halfOf(b); for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], b.p[k] - h[k]); max[k] = Math.max(max[k], b.p[k] + h[k]); } }
    return { min, max };
  }
  /** Distance along a straight line to the first surface. */
  ray(from: V, way: V, list = this.bits): number | null {
    let best: number | null = null;
    for (const b of list) {
      if (b.rank > 1 || b.limb === 'jet' || b.limb === 'flame' || b.limb === 'rain') continue;
      const q = undo(b.q), o = spin(q, add(from, b.p, -1)), d = spin(q, way), h = b.z.map((v) => v / 2) as V;
      let t: number | null = null;
      if (b.s === 'cone') {
        // x² + z² = (0.48 (1 - y))² between the base and the tip.
        const O = o.map((v, k) => v / h[k]), D = d.map((v, k) => v / h[k]), g = 0.2304, A = D[0] ** 2 + D[2] ** 2 - g * D[1] ** 2, B = O[0] * D[0] + O[2] * D[2] + g * (1 - O[1]) * D[1], C = O[0] ** 2 + O[2] ** 2 - g * (1 - O[1]) ** 2, e = B * B - A * C;
        if (e >= 0 && Math.abs(A) > 1e-9) for (const q of [(-B - Math.sqrt(e)) / A, (-B + Math.sqrt(e)) / A]) { const y = O[1] + D[1] * q; if (q > 0 && y >= -1 && y <= 1 && (t === null || q < t)) t = q; }
        if (Math.abs(D[1]) > 1e-9) { const q = (-1 - O[1]) / D[1], x = O[0] + D[0] * q, z = O[2] + D[2] * q; if (q > 0 && x * x + z * z < 0.92 && (t === null || q < t)) t = q; }
      } else if (b.s === 'block' || b.s === 'rod' || b.s === 'cup' || b.s === 'wedge' || b.s === 'cloth') {
        let lo = -1e9, hi = 1e9;
        for (let k = 0; k < 3; k++) { if (Math.abs(d[k]) < 1e-6) { if (Math.abs(o[k]) > h[k]) lo = 1e9; } else { const p = (-h[k] - o[k]) / d[k], r = (h[k] - o[k]) / d[k]; lo = Math.max(lo, Math.min(p, r)); hi = Math.min(hi, Math.max(p, r)); } }
        if (lo <= hi) t = lo;
      } else {
        const O = o.map((v, k) => v / h[k]), D = d.map((v, k) => v / h[k]), A = D[0] ** 2 + D[1] ** 2 + D[2] ** 2, B = O[0] * D[0] + O[1] * D[1] + O[2] * D[2], C = O[0] ** 2 + O[1] ** 2 + O[2] ** 2 - 1, e = B * B - A * C;
        if (e >= 0) t = (-B - Math.sqrt(e)) / A;
      }
      if (t !== null && t > 0 && (best === null || t < best)) best = t;
    }
    return best;
  }
  /** Nearest z towards you at this place, or the front of the box if there is nothing there. */
  front(x: number, y: number): number { const t = this.ray([x, y, 20], [0, 0, -1]); return t === null ? this.box().max[2] : 20 - t; }
  above(x: number, z: number): number { const t = this.ray([x, 20, z], [0, -1, 0]); return t === null ? this.box().max[1] : 20 - t; }
  side(y: number, z: number, way: number): number { const t = this.ray([20 * way, y, z], [-way, 0, 0]); return t === null ? (way > 0 ? this.box().max[0] : this.box().min[0]) : way * (20 - t); }

  /** Move, turn and scale everything made so far. */
  shift(d: V): this { for (const b of this.bits) b.p = add(b.p, d); if (this.face) this.face.p = add(this.face.p, d); for (const m of Object.values(this.marks)) m.p = add(m.p, d); return this; }
  rotate(r: V, at: V = [0, 0, 0], list = this.bits): this {
    const q = turnOf(r), go = (p: V) => add(at, spin(q, add(p, at, -1)));
    for (const b of list) { b.p = go(b.p); b.q = mul(q, b.q); }
    if (this.face && (list === this.bits || list.some((b) => b.limb === this.face!.limb))) { this.face.p = go(this.face.p); this.face.q = mul(q, this.face.q); }
    if (list === this.bits) for (const m of Object.values(this.marks)) m.p = go(m.p);
    return this;
  }
  stretch(k: V): this {
    const go = (p: V): V => [p[0] * k[0], p[1] * k[1], p[2] * k[2]];
    for (const b of this.bits) { b.p = go(b.p); b.z = b.z.map((v, i) => { const a = spin(b.q, [i === 0 ? 1 : 0, i === 1 ? 1 : 0, i === 2 ? 1 : 0]); return v * Math.hypot(a[0] * k[0], a[1] * k[1], a[2] * k[2]); }) as V; }
    const flat = (k[0] + k[2]) / 2;
    if (this.face) { this.face.p = go(this.face.p); this.face.r *= Math.sqrt(flat * k[1]); }
    for (const m of Object.values(this.marks)) { m.p = go(m.p); m.w *= flat; }
    return this;
  }
  grow(k: number): this { return this.stretch([k, k, k]); }
  /** Stand it on the ground, in the middle. */
  stand(centre = true): this { const b = this.box(); return this.shift([centre ? -(b.min[0] + b.max[0]) / 2 : 0, -b.min[1], centre ? -(b.min[2] + b.max[2]) / 2 : 0]); }
  /** Take in another model. With `limb` it moves as one piece. */
  take(o: Clay, limb?: string): this { for (const b of o.bits) this.bits.push({ ...b, limb: limb ?? b.limb, tone: b.tone >= 0 ? b.tone + 3 : -1 }); return this; }
}

/* ---------- faces and moods ---------- */

interface Mood { brow?: number; lids?: number; shut?: boolean; look?: [number, number]; mouth: 'smile' | 'frown' | 'oh' | 'flat' | 'smirk'; cheeks?: boolean; eye?: number; lean: V; build: V; tear?: boolean }
const MOODS: Record<string, Mood> = {
  plain: { mouth: 'smile', lean: [0, 0, 0], build: [1, 1, 1] },
  grumpy: { brow: 24, lids: 0.34, mouth: 'frown', lean: [7, 0, 0], build: [1.05, 0.93, 1.05] },
  sleepy: { shut: true, mouth: 'oh', eye: 1.1, lean: [5, 0, -11], build: [1.05, 0.92, 1.05] },
  proud: { brow: -8, lids: 0.2, look: [0, 0.2], mouth: 'smile', lean: [-10, 0, 0], build: [0.97, 1.09, 1] },
  shy: { brow: -20, look: [0.5, -0.45], cheeks: true, mouth: 'flat', lean: [5, -16, 9], build: [0.95, 0.94, 0.95] },
  happy: { brow: -10, cheeks: true, eye: 1.08, mouth: 'smile', lean: [-3, 0, 4], build: [1, 1.02, 1] },
  sad: { brow: -24, look: [0, -0.4], mouth: 'frown', tear: true, lean: [9, 0, 4], build: [1, 0.94, 1] },
  surprised: { brow: -12, eye: 1.32, mouth: 'oh', lean: [-7, 0, 0], build: [0.97, 1.06, 0.97] },
  scared: { brow: -26, eye: 1.25, look: [-0.4, 0.1], mouth: 'oh', lean: [-9, 14, 0], build: [0.92, 1.03, 0.92] },
  cheeky: { brow: -16, look: [0.42, 0.1], mouth: 'smirk', lean: [0, 0, -8], build: [1, 1, 1] },
};

function drawFace(c: Clay, mood: Mood): void {
  const f = c.face;
  if (!f || !f.drawn || f.eyes === 'none') return;
  const r = f.r, R = r * 1.22, back = (x: number, y: number) => R - Math.sqrt(Math.max(0.02 * R * R, R * R - x * x - y * y)), e = mood.eye ?? 1, lid = shift(f.lid, 0, 1, 0.82), dark = '#33211a';
  const before = [...c.bits];
  /** How far behind the face plane the surface really is here: flat on a robot, round on a bear. */
  const sink = (x: number, y: number): number => { const t = c.ray(add(f.p, spin(f.q, [x, y, r * 2])), spin(f.q, [0, 0, -1]), before), z = t === null ? 9 : r * 2 - t; return z < 0.5 * r && z > -1.3 * r ? z : -back(x, y); };
  const go = () => {
    for (const s of [-1, 1]) {
      const x = s * f.gap * r, y = 0.06 * r, z = sink(x, y), big = f.eyes === 'big' || f.eyes === 'owl', size = (f.eyes === 'owl' ? 0.78 : big ? 0.62 : 0.3) * e * r, look = mood.look ?? [0, 0];
      if (mood.shut) {
        if (big) c.put('ball', [x, y, z + 0.02 * r], [size, size, size * 0.62], lid);
        const w = (big ? size * 0.7 : size * 1.5) / 2;
        c.bar([x - w, y - 0.02 * r + s * -0.02 * r, z + size * 0.32 + 0.02 * r], [x, y - 0.13 * r, z + size * 0.36 + 0.03 * r], 0.075 * r, dark).bar([x, y - 0.13 * r, z + size * 0.36 + 0.03 * r], [x + w, y - 0.02 * r + s * 0.02 * r, z + size * 0.32 + 0.02 * r], 0.075 * r, dark);
      } else if (f.eyes === 'glow') c.put('ball', [x, y, z], [size * 1.15, size * 1.25, size * 0.7], 'glow #ffd27a');
      else {
        if (big) c.put('ball', [x, y, z], [size, size * 1.05, size * 0.66], f.eyes === 'owl' ? '#f3c65a' : '#f6efe0');
        const p = big ? size * (f.eyes === 'owl' ? 0.52 : 0.56) : size;
        c.put('ball', [x + look[0] * size * 0.24 * (big ? 1 : 0.5), y + look[1] * size * 0.24 * (big ? 1 : 0.5), z + (big ? size * 0.21 : 0.03 * r)], [p, p * 1.12, p * 0.62], EYE);
        if (mood.lids && big) c.put('ball', [x, y + size * (0.5 - mood.lids * 0.5), z + size * 0.07], [size * 1.12, size * (0.5 + mood.lids * 0.5), size * 0.72], lid, { k: 1 });
      }
      if (mood.brow !== undefined && !mood.shut) c.put('rod', [x, y + size * (big ? 0.62 : 0.95) + 0.1 * r, z + 0.15 * r + (big ? size * 0.12 : 0)], [0.44 * r, 0.12 * r, 0.12 * r], dark, { r: [0, 0, s * mood.brow] });
      if (mood.cheeks) c.put('ball', [s * (f.gap + 0.2) * r, -0.3 * r, sink(s * (f.gap + 0.2) * r, -0.3 * r) - 0.01 * r], [0.32 * r, 0.2 * r, 0.12 * r], '#e8897f', { k: 1 });
    }
    if (mood.tear) c.put('drop', [f.gap * r * 1.15, -0.34 * r, sink(f.gap * r, -0.3 * r) + 0.05 * r], [0.17 * r, 0.28 * r, 0.15 * r], WATER, { k: 1 });
    if (!f.mouth) return;
    const y = -0.42 * r, z = sink(0.1 * r, y) + 0.02 * r, t = 0.075 * r;
    if (mood.mouth === 'oh') c.put('ball', [0, y, z], [0.2 * r, 0.24 * r, 0.12 * r], '#7a3029');
    else if (mood.mouth === 'flat') c.bar([-0.11 * r, y, z], [0.11 * r, y + 0.01 * r, z], t, dark);
    else { const up = mood.mouth === 'frown' ? -0.1 * r : 0.1 * r, w = 0.24 * r, one = mood.mouth === 'smirk'; if (!one) c.bar([-w, y + up, z - 0.02 * r], [-0.01 * r, y, z], t, dark); c.bar([one ? -w * 0.5 : 0.01 * r, y, z], [w, y + up * (one ? 1.2 : 1), z - 0.02 * r], t, dark); }
  };
  const start = c.bits.length;
  go();
  // `go` drew at the origin. Put it where the face is.
  for (const b of c.bits.slice(start)) { b.p = add(f.p, spin(f.q, b.p)); b.q = mul(f.q, b.q); b.limb = f.limb; b.rank = Math.min(b.rank, 1); }
}

/** Somewhere sensible for a face on something that never had one. */
function findFace(c: Clay): Face {
  if (c.face) return c.face;
  const b = c.box(), w = b.max[0] - b.min[0], h = b.max[1] - b.min[1], y = b.min[1] + h * 0.55, x = (b.min[0] + b.max[0]) / 2, r = Math.min(w * 0.36, h * 0.24);
  c.face = { p: [x, y, c.front(x, y)], q: NONE, r, limb: '', eyes: 'big', mouth: true, lid: c.skin[0].c, gap: 0.5, drawn: true };
  return c.face;
}

/* ---------- animal parts, shared by whole animals and by things that only borrow a bit of one ---------- */

type Ear = 'round' | 'point' | 'long' | 'flop' | 'big' | 'side' | 'tuft' | 'feelers';
type Nose = 'button' | 'snout' | 'pig' | 'trunk' | 'bill' | 'beak' | 'hook' | 'long beak' | 'teeth';
type Horn = 'antler' | 'curl' | 'spike' | 'one' | 'moose';
type Tail = 'curl' | 'bushy' | 'thin' | 'stub' | 'cotton' | 'flat' | 'tuft' | 'hang' | 'sweep' | 'rudder' | 'fan' | 'scale';
interface Kin { ear?: Ear; earSize?: number; nose?: Nose; horn?: Horn; tail?: Tail; wings?: 'feather' | 'bug' | 'bat'; eyes?: Eyes; whiskers?: boolean; mouth?: boolean; gap?: number }

/** `top(x)` is the height ears should grow from at that distance from the middle. */
function ears(c: Clay, kind: Ear, z: number, R: number, top: (x: number) => number, size = 1, inner: Look = 2): void {
  const k = R * size;
  if (kind === 'round') c.two('ball', [0.68 * R, top(0.68 * R) + 0.12 * k, z], [0.62 * k, 0.62 * k, 0.34 * k], 0).two('ball', [0.68 * R, top(0.68 * R) + 0.11 * k, z + 0.13 * k], [0.36 * k, 0.36 * k, 0.18 * k], inner, { k: 1 });
  if (kind === 'point') c.two('drop', [0.56 * R, top(0.56 * R) + 0.2 * k, z], [0.6 * k, 0.95 * k, 0.34 * k], 0, { r: [0, 0, -15] }).two('drop', [0.56 * R, top(0.56 * R) + 0.17 * k, z + 0.11 * k], [0.34 * k, 0.62 * k, 0.2 * k], inner, { r: [0, 0, -15], k: 1 });
  if (kind === 'long') c.two('egg', [0.36 * R, top(0.36 * R) + 0.62 * k, z], [0.42 * k, 1.55 * k, 0.28 * k], 0, { r: [-6, 0, -10] }).two('egg', [0.36 * R, top(0.36 * R) + 0.62 * k, z + 0.09 * k], [0.22 * k, 1.15 * k, 0.16 * k], inner, { r: [-6, 0, -10], k: 1 });
  if (kind === 'flop') c.two('egg', [0.98 * R, top(0) - 0.85 * R, z + 0.08 * R], [0.34 * k, 1.05 * k, 0.6 * k], 1, { r: [0, 0, 13] });
  if (kind === 'big') c.two('ball', [1.22 * R, top(0) - 0.75 * R, z - 0.2 * R], [1.25 * k, 1.45 * k, 0.22 * k], 0, { r: [0, -18, 0] }).two('ball', [1.2 * R, top(0) - 0.78 * R, z - 0.12 * R], [0.85 * k, 1.05 * k, 0.16 * k], inner, { r: [0, -18, 0], k: 1 });
  if (kind === 'side') c.two('drop', [1.06 * R, top(0) - 0.55 * R, z], [0.42 * k, 0.85 * k, 0.24 * k], 0, { r: [0, 0, -78] });
  if (kind === 'tuft') c.two('cone', [0.62 * R, top(0.62 * R) + 0.16 * k, z], [0.4 * k, 0.72 * k, 0.34 * k], 0, { r: [0, 0, -24] });
  if (kind === 'feelers') { for (const s of [-1, 1]) c.bars([[s * 0.22 * R, top(0.2 * R) - 0.04 * R, z], [s * 0.42 * R, top(0) + 0.42 * k, z + 0.1 * k], [s * 0.72 * R, top(0) + 0.68 * k, z + 0.2 * k]], 0.09 * k, 0.07 * k, '#3a2a24'); c.two('ball', [0.74 * R, top(0) + 0.7 * k, z + 0.2 * k], [0.2 * k, 0.2 * k, 0.2 * k], inner); }
}

function horns(c: Clay, kind: Horn, z: number, R: number, top: (x: number) => number): void {
  const t = top(0.4 * R);
  for (const s of [-1, 1]) {
    if (kind === 'antler') c.bars([[s * 0.34 * R, t - 0.05 * R, z], [s * 0.62 * R, t + 0.55 * R, z - 0.1 * R], [s * 1.0 * R, t + 1.0 * R, z], [s * 0.92 * R, t + 1.5 * R, z + 0.1 * R]], 0.16 * R, 0.1 * R, 'wood #d8bd92').bar([s * 0.62 * R, t + 0.55 * R, z - 0.1 * R], [s * 0.42 * R, t + 1.1 * R, z], 0.1 * R, 'wood #d8bd92').bar([s * 1.0 * R, t + 1.0 * R, z], [s * 1.42 * R, t + 1.3 * R, z], 0.09 * R, 'wood #d8bd92', { k: 1 });
    if (kind === 'moose') c.bar([s * 0.3 * R, t - 0.1 * R, z], [s * 0.95 * R, t + 0.25 * R, z], 0.18 * R, 'wood #c9a877').put('ball', [s * 1.45 * R, t + 0.55 * R, z], [1.0 * R, 0.62 * R, 0.16 * R], 'wood #c9a877', { r: [0, 0, s * 38] }).bar([s * 1.2 * R, t + 0.7 * R, z], [s * 1.1 * R, t + 1.15 * R, z], 0.13 * R, 'wood #c9a877').bar([s * 1.55 * R, t + 0.85 * R, z], [s * 1.55 * R, t + 1.3 * R, z], 0.13 * R, 'wood #c9a877').bar([s * 1.8 * R, t + 0.85 * R, z], [s * 1.98 * R, t + 1.22 * R, z], 0.12 * R, 'wood #c9a877', { k: 1 });
    if (kind === 'curl') c.bars([[s * 0.36 * R, t, z - 0.05 * R], [s * 0.6 * R, t + 0.42 * R, z - 0.3 * R], [s * 0.86 * R, t + 0.36 * R, z - 0.62 * R]], 0.26 * R, 0.17 * R, '#cdbb96');
    if (kind === 'spike') c.bar([s * 0.42 * R, t - 0.04 * R, z], [s * 0.78 * R, t + 0.5 * R, z], 0.26 * R, '#efe2c4', {}, 'cone');
  }
  if (kind === 'one') c.bar([0, top(0) - 0.08 * R, z + 0.35 * R], [0, top(0) + 1.35 * R, z + 0.95 * R], 0.34 * R, `brass ${GOLD}`, {}, 'cone');
}

/** Drawn around the face point `p`, on a face of radius `r`. */
function nose(c: Clay, kind: Nose, p: V, r: number): void {
  const [x, y, z] = p;
  if (kind === 'button' || kind === 'teeth') c.put('ball', [x, y - 0.3 * r, z - 0.05 * r], [0.95 * r, 0.62 * r, 0.6 * r], 1).put('ball', [x, y - 0.14 * r, z + 0.22 * r], [0.3 * r, 0.21 * r, 0.2 * r], EYE);
  if (kind === 'teeth') c.two('block', [x + 0.095 * r, y - 0.66 * r, z + 0.12 * r], [0.18 * r, 0.3 * r, 0.08 * r], '#f7edd2');
  if (kind === 'snout') c.put('egg', [x, y - 0.3 * r, z + 0.2 * r], [0.6 * r, 1.15 * r, 0.52 * r], 1, { r: [80, 0, 0] }).put('ball', [x, y - 0.2 * r, z + 0.74 * r], [0.3 * r, 0.24 * r, 0.22 * r], EYE);
  if (kind === 'pig') c.put('rod', [x, y - 0.24 * r, z + 0.12 * r], [0.66 * r, 0.54 * r, 0.36 * r], 1).two('ball', [x + 0.13 * r, y - 0.24 * r, z + 0.3 * r], [0.12 * r, 0.18 * r, 0.06 * r], '#8a4650');
  if (kind === 'trunk') c.bars([[x, y - 0.12 * r, z - 0.05 * r], [x, y - 0.6 * r, z + 0.42 * r], [x + 0.04 * r, y - 1.2 * r, z + 0.5 * r], [x + 0.14 * r, y - 1.55 * r, z + 0.78 * r]], 0.46 * r, 0.28 * r, 0).two('cone', [x + 0.42 * r, y - 0.62 * r, z + 0.26 * r], [0.16 * r, 0.55 * r, 0.16 * r], '#f7edd2', { r: [118, 0, 0] });
  if (kind === 'bill') c.put('ball', [x, y - 0.26 * r, z + 0.32 * r], [0.78 * r, 0.24 * r, 0.95 * r], `clay ${BEAK}`, { r: [-8, 0, 0] }).put('ball', [x, y - 0.38 * r, z + 0.24 * r], [0.6 * r, 0.16 * r, 0.7 * r], '#c9792a', { r: [10, 0, 0] });
  if (kind === 'beak') c.put('cone', [x, y - 0.22 * r, z + 0.2 * r], [0.42 * r, 0.62 * r, 0.36 * r], BEAK, { r: [96, 0, 0] });
  if (kind === 'hook') c.put('drop', [x, y - 0.26 * r, z + 0.13 * r], [0.34 * r, 0.6 * r, 0.42 * r], BEAK, { r: [152, 0, 0] });
  if (kind === 'long beak') c.put('cone', [x, y - 0.22 * r, z + 0.75 * r], [0.3 * r, 1.8 * r, 0.26 * r], BEAK, { r: [100, 0, 0] });
}
const whiskers = (c: Clay, p: V, r: number) => { for (const s of [-1, 1]) for (const a of [-1, 1]) c.bar([p[0] + s * 0.3 * r, p[1] - 0.3 * r, p[2] + 0.1 * r], [p[0] + s * 1.15 * r, p[1] - (0.3 - a * 0.13) * r, p[2] + 0.05 * r], 0.03 * r, '#f3e9d4', { k: 2 }); };

/** `p` is where it joins, and it always comes round to the right so you can see it from the front. */
function tail(c: Clay, kind: Tail, p: V, R: number): void {
  const [x, y, z] = p;
  c.as('tail', () => {
    if (kind === 'curl') c.bars([[x, y, z], [x + 0.6 * R, y + 0.02 * R, z - 0.15 * R], [x + 0.98 * R, y + 0.45 * R, z - 0.1 * R], [x + 0.9 * R, y + 1.0 * R, z], [x + 1.12 * R, y + 1.35 * R, z]], 0.26 * R, 0.2 * R, 0);
    if (kind === 'thin') c.bars([[x, y, z], [x + 0.7 * R, y - 0.12 * R, z - 0.1 * R], [x + 1.15 * R, y + 0.25 * R, z], [x + 1.55 * R, y + 0.2 * R, z + 0.1 * R]], 0.13 * R, 0.07 * R, 2);
    if (kind === 'bushy') c.put('ball', [x + 0.45 * R, y + 0.1 * R, z - 0.1 * R], [0.75 * R, 0.62 * R, 0.6 * R], 0).put('egg', [x + 1.0 * R, y + 0.6 * R, z - 0.05 * R], [0.82 * R, 1.35 * R, 0.72 * R], 0, { r: [0, 0, -16] }).put('drop', [x + 1.2 * R, y + 1.35 * R, z], [0.62 * R, 0.85 * R, 0.55 * R], 1, { r: [0, 0, -6] });
    if (kind === 'stub') c.put('ball', [x + 0.1 * R, y, z], [0.42 * R, 0.42 * R, 0.42 * R], 0);
    if (kind === 'cotton') c.put('ball', [x + 0.55 * R, y - 0.05 * R, z + 0.05 * R], [0.55 * R, 0.55 * R, 0.55 * R], 1);
    if (kind === 'flat') c.put('ball', [x + 0.85 * R, y - 0.1 * R, z - 0.1 * R], [1.35 * R, 0.24 * R, 0.85 * R], 'clay #4b3228', { r: [0, 18, 22] });
    if (kind === 'tuft') c.bars([[x, y, z], [x + 0.6 * R, y - 0.05 * R, z], [x + 0.95 * R, y + 0.35 * R, z], [x + 0.9 * R, y + 0.75 * R, z]], 0.16 * R, 0.12 * R, 0).put('drop', [x + 0.9 * R, y + 1.0 * R, z], [0.4 * R, 0.62 * R, 0.4 * R], 'fur #a3542a');
    if (kind === 'hang') c.bars([[x, y, z], [x + 0.35 * R, y + 0.05 * R, z], [x + 0.55 * R, y - 0.6 * R, z]], 0.17 * R, 0.12 * R, 0).put('drop', [x + 0.56 * R, y - 0.95 * R, z], [0.36 * R, 0.62 * R, 0.36 * R], 2, { r: [180, 0, 0] });
    if (kind === 'sweep') c.put('egg', [x + 0.35 * R, y - 0.1 * R, z], [0.62 * R, 0.7 * R, 0.5 * R], 1, { r: [0, 0, 40] }).put('drop', [x + 0.68 * R, y - 0.95 * R, z], [0.62 * R, 1.7 * R, 0.5 * R], 1, { r: [0, 0, 190] });
    if (kind === 'rudder') c.bars([[x, y, z], [x + 0.75 * R, y - 0.16 * R, z - 0.05 * R], [x + 1.4 * R, y + 0.02 * R, z + 0.1 * R], [x + 1.95 * R, y + 0.36 * R, z + 0.1 * R]], 0.42 * R, 0.14 * R, 0);
    if (kind === 'fan') for (const a of [-52, -26, 0, 26, 52]) c.put('leaf', [x + Math.sin((a * Math.PI) / 180) * 1.0 * R, y + Math.cos((a * Math.PI) / 180) * 1.0 * R, z - 0.1 * R], [0.52 * R, 1.7 * R, 0.12 * R], a % 52 ? 0 : 1, { r: [0, 0, -a] });
    if (kind === 'scale') c.bars([[x, y, z], [x + 0.75 * R, y - 0.2 * R, z - 0.05 * R], [x + 1.4 * R, y + 0.05 * R, z + 0.1 * R], [x + 1.75 * R, y + 0.5 * R, z + 0.1 * R]], 0.44 * R, 0.2 * R, 0).put('drop', [x + 1.85 * R, y + 0.78 * R, z + 0.1 * R], [0.42 * R, 0.55 * R, 0.16 * R], 1);
  });
}

/** Open wings, fixed at `x` either side. */
function wings(c: Clay, kind: 'feather' | 'bug' | 'bat', x: number, y: number, z: number, R: number, look: Look = 1): void {
  c.as('wings', () => {
    if (kind === 'feather') for (const [a, l, k] of [[-38, 1.35, 0], [-66, 1.15, 0], [-94, 0.9, 0]] as const) c.two('leaf', [x + Math.sin((-a * Math.PI) / 180) * l * 0.46 * R, y + Math.cos((a * Math.PI) / 180) * l * 0.46 * R, z], [0.5 * R, l * R, 0.1 * R], look, { r: [0, -8, a], k });
    if (kind === 'bug') c.two('leaf', [x + 0.5 * R, y + 0.42 * R, z], [0.78 * R, 1.35 * R, 0.08 * R], 'clay #cfe8ea', { r: [0, -14, -52] }).two('leaf', [x + 0.42 * R, y - 0.12 * R, z], [0.56 * R, 0.95 * R, 0.08 * R], 'clay #b9dcdf', { r: [0, -14, -96] });
    if (kind === 'bat') { c.two('leaf', [x + 0.5 * R, y + 0.42 * R, z], [0.85 * R, 1.35 * R, 0.1 * R], look, { r: [0, -10, -48] }).two('leaf', [x + 0.52 * R, y - 0.02 * R, z], [0.7 * R, 1.15 * R, 0.1 * R], look, { r: [0, -10, -86] }); for (const s of [-1, 1]) c.bar([s * x, y, z + 0.05 * R], [s * (x + 1.05 * R), y + 0.92 * R, z + 0.05 * R], 0.1 * R, 0, { k: 1 }); }
  });
}

/** Give something that is not an animal the parts that make it this animal. */
function borrow(c: Clay, kin: Kin, coat: Tone[]): void {
  const f = findFace(c), old = c.skin, b = c.box();
  c.skin = coat;
  f.drawn = true; f.eyes = kin.eyes ?? 'big'; f.mouth = kin.mouth ?? (!kin.nose || kin.nose === 'button'); f.gap = kin.gap ?? 0.5; f.lid = coat[0].c;
  const cx = f.p[0], R = f.r * 1.25, near = c.above(cx, 0), top = (x: number) => { const h = c.above(cx + x, (b.min[2] + b.max[2]) / 2); return h > f.p[1] ? Math.min(h, near) : f.p[1] + R * 0.8; };
  c.as(f.limb, () => { if (kin.nose) nose(c, kin.nose, f.p, f.r); if (kin.whiskers) whiskers(c, f.p, f.r); if (kin.ear) { const z = (b.min[2] + b.max[2]) / 2; c.at([cx, 0, 0], [0, 0, 0], 1, () => ears(c, kin.ear!, z, R, top, kin.earSize ?? 1)); } if (kin.horn) horns(c, kin.horn, (b.min[2] + b.max[2]) / 2, R, top); });
  const wide = c.side(f.p[1] - R * 0.6, (b.min[2] + b.max[2]) / 2, 1);
  if (kin.wings) wings(c, kin.wings, Math.max(0.05, wide * 0.92), f.p[1] - R * 0.7, (b.min[2] + b.max[2]) / 2, R * 1.35, 0);
  else if (kin.tail) { const y = b.min[1] + (b.max[1] - b.min[1]) * 0.18; tail(c, kin.tail, [c.side(y, (b.min[2] + b.max[2]) / 2, 1) * 0.9, y, (b.min[2] + b.max[2]) / 2 - 0.02], R * 0.95); }
  c.skin = old;
}

/* ---------- the shelf: animals ---------- */

type Act = [on: Hears, does: Does, limb?: string, n?: number];
type Sort = 'beast' | 'plant' | 'food' | 'box' | 'house' | 'ride' | 'play' | 'tool' | 'sky' | 'hat' | 'folk' | 'part';
interface Noun {
  key: string; plan: (c: Clay) => void; coat: string[]; /** Rough height in metres, so a snail is small beside a house. */ real: number; sort: Sort;
  kin?: Kin; /** What it gives a thing it is only describing, as in `owl lighthouse`. */ lend?: (c: Clay, coat: Tone[]) => void;
  acts?: Act[]; /** Main colour is paint, so another seed may choose another. */ paint?: 0 | 1 | 2; holds?: boolean; heap?: Heap;
}
type Heap = (c: Clay, make: (i: number, k: number) => Clay, n: number) => void;
const NOUNS = new Map<string, Noun>(), NAMES = new Map<string, string>();
function noun(words: string, coat: string, real: number, sort: Sort, plan: (c: Clay) => void, more: Partial<Noun> = {}): void {
  const list = words.split(', '), key = list[0];
  NOUNS.set(key, { key, plan, coat: coat.split(', '), real, sort, ...more });
  for (const w of list) NAMES.set(w, key);
}
const STAND = 'stand';

interface Sit { fat?: number; tall?: number; head?: number; paws?: Look; belly?: boolean; stripes?: Look; patch?: Look }
/** Sits up and looks at you: round body, big head, small paws. */
function sitter(c: Clay, kin: Kin, o: Sit = {}): void {
  const f = c.about(o.fat ?? 1, 0.07), t = c.about(o.tall ?? 1, 0.06), R = c.about((o.head ?? 1) * 0.275, 0.05), hy = 0.6 * t + R * 0.84, paws = o.paws ?? 0;
  c.put('egg', [0, 0.36 * t, 0], [0.62 * f, 0.76 * t, 0.54 * f], 0).put('ball', [0, 0.13, -0.02], [0.7 * f, 0.26, 0.56 * f], 0);
  if (o.belly !== false) c.put('ball', [0, 0.35 * t, 0.145 * f], [0.42 * f, 0.54 * t, 0.3 * f], 1);
  c.two('egg', [0.225 * f, 0.4 * t, 0.17 * f], [0.17, 0.4 * t, 0.19], 0, { r: [-26, 0, 16] }).two('ball', [0.155 * f, 0.26 * t, 0.285 * f], [0.15, 0.13, 0.15], paws, { k: 1 });
  c.two('ball', [0.21 * f, 0.065, 0.27 * f], [0.21, 0.13, 0.3], paws);
  if (kin.tail) tail(c, kin.tail, [0.2 * f, 0.14, -0.1], R);
  c.as('head', () => {
    c.put('ball', [0, hy, 0.05], [2.12 * R, 1.88 * R, 1.88 * R], 0);
    const top = (x: number) => hy + Math.sqrt(Math.max(0, 1 - (x / (1.06 * R)) ** 2)) * 0.94 * R, p: V = [0, hy + 0.02 * R, 0.05 + 0.92 * R];
    if (kin.ear) ears(c, kin.ear, 0.03, R, top, kin.earSize ?? 1);
    if (kin.horn) horns(c, kin.horn, 0.05, R, top);
    if (kin.nose) nose(c, kin.nose, p, R * 0.86);
    if (kin.whiskers) whiskers(c, p, R * 0.86);
    if (o.patch !== undefined) c.put('ball', [0.4 * R, hy + 0.12 * R, 0.05 + 0.62 * R], [0.8 * R, 0.86 * R, 0.62 * R], o.patch);
    if (o.stripes !== undefined) for (const x of [-0.24, 0, 0.24]) c.put('ball', [x * R, hy + 0.72 * R, 0.05 + 0.5 * R], [0.13 * R, 0.5 * R, 0.4 * R], o.stripes, { k: 2, r: [-36, 0, 0] });
    c.look(p, R * 0.86, { eyes: kin.eyes ?? 'bead', mouth: kin.mouth ?? !(kin.nose && ['pig', 'trunk', 'beak', 'bill', 'hook', 'long beak', 'teeth'].includes(kin.nose)), gap: kin.gap ?? 0.48 });
  });
  if (o.stripes !== undefined) for (const y of [0.3, 0.46, 0.6]) c.two('ball', [0.27 * f, y * t, -0.02], [0.12, 0.07, 0.34], o.stripes, { k: 2, r: [0, 0, 20] });
  c.mark('top', [0, hy + 0.9 * R, 0.03], 1.5 * R).mark('hold', [0, 0.3 * t, 0.42 * f], 0.42).mark('back', [0, 0.5 * t, -0.25 * f], 0.5);
}

interface Walk { leg?: number; girth?: number; len?: number; neck?: [up: number, out: number]; head?: number; long?: number; mane?: Look; hoof?: Look; spots?: Look; woolly?: boolean; thin?: number }
/** Stands on four legs, turned half towards you so you see all of it. */
function walker(c: Clay, kin: Kin, o: Walk = {}): void {
  const L = c.about(o.leg ?? 0.34, 0.06), G = c.about(o.girth ?? 0.42, 0.06), N = o.len ?? 0.74, Y = L + G * 0.42, R = c.about(o.head ?? 0.21, 0.05), [up, out] = o.neck ?? [0.24, 0.12], hide: Look = o.woolly ? 1 : 0;
  let neck: V = [0, 0, 0], root: V = [0, 0, 0];
  c.at([0, 0, 0], [0, 52, 0], 1, () => {
    if (o.woolly) { c.put('ball', [0, Y, 0], [G * 1.1, G * 1.1, N], 0); for (const [x, y, z] of [[0.2, 0.18, 0.24], [-0.2, 0.18, 0.24], [0.24, 0.02, 0], [-0.24, 0.02, 0], [0.2, 0.18, -0.24], [-0.2, 0.18, -0.24], [0, 0.26, 0.02], [0, 0.22, -0.34], [0, 0.2, 0.32]] as const) c.put('ball', [x * G * 2.1, Y + y * G * 1.5, z * N * 1.3], [G * 0.72, G * 0.7, G * 0.72], 0, { k: 1 }); }
    else c.put('ball', [0, Y, 0], [G, G, N], 0).put('ball', [0, Y + G * 0.05, N * 0.26], [G * 0.98, G * 1.04, G * 1.0], 0).put('ball', [0, Y + G * 0.03, -N * 0.27], [G * 1.03, G * 1.03, G * 0.96], 0);
    const w = G * (o.thin ?? 0.31);
    for (const z of [0.33, -0.33]) { c.as('legs', () => c.two('rod', [G * 0.29, (L + G * 0.2) / 2, z * N], [w, L + G * 0.2, w], hide)); c.two('rod', [G * 0.29, L * 0.13, z * N], [w * 1.12, L * 0.26, w * 1.16], o.hoof ?? 2, { k: 1 }); }
    if (o.spots !== undefined) for (const [x, y, z, s] of [[-0.42, 0.14, 0.1, 0.5], [-0.42, -0.1, -0.24, 0.5], [-0.26, 0.4, -0.12, 0.42], [-0.3, 0.32, 0.34, 0.4], [-0.44, -0.16, 0.28, 0.3], [0.38, 0.2, 0, 0.5]] as const) c.put('ball', [x * G, Y + y * G, z * N], [G * s, G * s, G * s * 1.2], o.spots, { k: 1 });
    root = c.spot([0, Y + G * 0.24, N * 0.36]); neck = c.spot([0, Y + up, N * 0.42 + out]);
    if (kin.tail) c.at([0, Y + G * 0.24, -N * 0.5], [0, 90, 0], 1, () => tail(c, kin.tail!, [0, 0, 0], R));
    if (o.mane !== undefined && up > 0.3) for (let i = 0; i < 4; i++) { const t = i / 3; c.put('ball', [0, mid(Y + G * 0.5, Y + up + R * 0.7, t), mid(N * 0.22, N * 0.36 + out * 0.6, t)], [0.12, 0.2, 0.16], o.mane, { k: 1 }); }
  });
  c.bar(root, add(neck, [0, -R * 0.1, 0]), Math.max(R * 1.15, G * 0.5), hide);
  if (o.spots !== undefined && up > 0.6) for (const t of [0.35, 0.62, 0.86]) c.put('ball', [mid(root[0], neck[0], t), mid(root[1], neck[1], t), mid(root[2], neck[2], t) + R * 0.42], [R * 0.6, R * 0.7, R * 0.5], o.spots, { k: 1 });
  c.as('head', () => c.at(neck, [0, (o.long ?? 1) > 1.2 ? 30 : 14, 0], 1, () => {
    const k = o.long ?? 1;
    c.put('ball', [0, 0, 0], [2.0 * R, 1.9 * R, 1.95 * R], hide);
    const top = (x: number) => Math.sqrt(Math.max(0, 1 - (x / R) ** 2)) * 0.95 * R;
    if (kin.ear) ears(c, kin.ear, -0.1 * R, R, top, kin.earSize ?? 1);
    if (kin.horn) horns(c, kin.horn, -0.05 * R, R, top);
    if (k > 1) c.put('egg', [0, -0.42 * R, 0.72 * R], [1.25 * R, 1.75 * R * (k - 0.35), 1.15 * R], hide, { r: [62, 0, 0] }).two('ball', [0.26 * R, (-0.22 - 0.41 * (k - 0.35)) * R, (0.76 + 0.72 * (k - 0.35)) * R], [0.15 * R, 0.17 * R, 0.13 * R], '#2c1c17', { k: 1 });
    const p: V = [0, 0.1 * R, 0.93 * R];
    if (kin.nose) nose(c, kin.nose, [0, 0.02 * R, 0.93 * R], R * 0.95);
    if (o.mane !== undefined && up <= 0.3) c.around(9, (a) => c.put('ball', [Math.cos(a) * R * 1.08, Math.sin(a) * R * 1.08, -0.25 * R], [0.8 * R, 0.8 * R, 0.6 * R], o.mane!));
    else if (o.mane !== undefined) c.put('ball', [0, R * 0.88, 0.25 * R], [0.5 * R, 0.62 * R, 0.6 * R], o.mane);
    c.look(p, R * 0.92, { eyes: kin.eyes ?? 'bead', mouth: kin.mouth ?? !kin.nose, gap: k > 1 ? 0.62 : 0.5, lid: hide });
    c.mark('top', [0, R * 0.92, 0], 1.4 * R);
  }));
  const b = c.spot([0, Y + G * 0.5, -0.04]);
  c.marks.back = { p: b, w: G * 1.1 };
}

interface Fly { upright?: boolean; neck?: number; leg?: number; head?: number; tail?: 'up' | 'long' | 'fan' | 'cock'; crest?: Look; wing?: Look; breast?: boolean; fat?: number; bend?: boolean }
function bird(c: Clay, kin: Kin, o: Fly = {}): void {
  const f = c.about(o.fat ?? 1, 0.07), leg = o.leg ?? 0.1, R = c.about((o.head ?? 1) * 0.19, 0.05);
  let hp: V;
  if (o.upright) {
    c.put('egg', [0, 0.44, 0], [0.62 * f, 0.84, 0.54 * f], 0);
    if (o.breast !== false) c.put('egg', [0, 0.39, 0.165 * f], [0.47 * f, 0.66, 0.32], 1);
    c.as('wings', () => c.two('drop', [0.3 * f, 0.4, 0.0], [0.17, 0.62, 0.36], o.wing ?? 0, { r: [180, 0, -10] }));
    c.two('ball', [0.13, 0.04, 0.24], [0.19, 0.1, 0.24], BEAK);
    c.put('leaf', [0, 0.1, -0.28], [0.3, 0.42, 0.06], o.wing ?? 0, { r: [120, 0, 0], k: 1 });
    hp = [0, 0.86, 0.03];
  } else {
    let up: V = [0, 0, 0], base: V = [0, 0, 0];
    c.at([0, leg, 0], [0, 50, 0], 1, () => {
      c.put('egg', [0, 0.27, 0], [0.46 * f, 0.68, 0.46 * f], 0, { r: [72, 0, 0] });
      if (o.breast !== false) c.put('ball', [0, 0.25, 0.17], [0.36 * f, 0.36, 0.3], 1);
      c.as('wings', () => c.two('drop', [0.215 * f, 0.31, -0.06], [0.12, 0.56, 0.34], o.wing ?? 0, { r: [-104, 0, 0] }));
      const T = o.tail ?? 'up';
      if (T === 'up') c.put('cone', [0, 0.38, -0.36], [0.24, 0.3, 0.13], o.wing ?? 0, { r: [-58, 0, 0] });
      if (T === 'long') c.put('leaf', [0, 0.2, -0.56], [0.2, 0.62, 0.05], o.wing ?? 0, { r: [-104, 0, 0] });
      if (T === 'cock') for (const a of [-8, 18, 44]) c.put('leaf', [0, 0.42 + Math.cos((a * Math.PI) / 180) * 0.2, -0.32 - Math.sin((a * Math.PI) / 180) * 0.24], [0.16, 0.52, 0.06], a === 18 ? 2 : o.wing ?? 0, { r: [-a - 8, 0, 0] });
      if (leg > 0.05) c.as('legs', () => c.two('rod', [0.09, -leg / 2 + 0.06, 0.02], [0.045, leg + 0.12, 0.045], BEAK));
      c.two('ball', [0.09, -leg + 0.02, 0.07], [0.13, 0.045, 0.18], BEAK);
      base = c.spot([0, 0.4, 0.2]); up = c.spot([0, 0.5 + (o.neck ?? 0), 0.27]);
    });
    if ((o.neck ?? 0) > 0.12) { if (o.bend) { const m = add(add(base, up, 1).map((v) => v / 2) as V, [0.14, 0, 0]); c.bars([base, m, up], 0.17, 0.13, 0); } else c.bar(base, up, 0.19, 0); }
    hp = up;
  }
  if (o.tail === 'fan') c.as('tail', () => { for (let i = 0; i < 9; i++) { const a = -72 + i * 18, q = (a * Math.PI) / 180; c.put('leaf', [Math.sin(q) * 0.52, 0.3 + Math.cos(q) * 0.52, -0.16], [0.27, 0.86, 0.05], 2, { r: [0, 0, -a] }).put('ball', [Math.sin(q) * 0.78, 0.3 + Math.cos(q) * 0.78, -0.11], [0.12, 0.15, 0.05], `clay ${GOLD}`, { k: 1 }); } });
  c.as('head', () => c.at(hp, [0, o.upright ? 0 : 20, 0], 1, () => {
    const k = o.upright ? 1.32 : 1, S = R * k;
    c.put('ball', [0, 0, 0], [2.08 * S, 1.9 * S, 1.9 * S], 0);
    const top = (x: number) => Math.sqrt(Math.max(0, 1 - (x / S) ** 2)) * 0.95 * S, p: V = [0, 0.05 * S, 0.93 * S];
    if (kin.ear) ears(c, kin.ear, 0, S, top, kin.earSize ?? 1);
    if (kin.nose) nose(c, kin.nose, p, S * 0.9);
    if (o.crest !== undefined) for (const [y, z, s] of [[1.0, 0.42, 0.42], [1.16, 0.05, 0.5], [1.0, -0.36, 0.42]] as const) c.put('ball', [0, y * S, z * S], [0.2 * S, s * S, s * S], o.crest);
    c.look(p, S * 0.9, { eyes: kin.eyes ?? 'bead', mouth: false, gap: kin.gap ?? 0.5 });
    c.mark('top', [0, 0.93 * S, 0], 1.4 * S);
  }));
  c.mark('hold', [0, 0.3 + leg, 0.42], 0.4).mark('back', [0, 0.5 + leg, -0.08], 0.4);
}

const beast = (words: string, coat: string, real: number, kin: Kin, plan: (c: Clay, kin: Kin) => void, acts: Act[] = [], more: Partial<Noun> = {}) =>
  noun(words, coat, real, 'beast', (c) => plan(c, kin), { kin, acts: acts.length ? acts : [['near', 'sway', 'head'], ['wave', 'hop']], ...more });

beast('beaver', 'fur #8a5533, fur #c99a6b, #d98a7c', 0.5, { ear: 'round', earSize: 0.72, nose: 'teeth', tail: 'flat' }, (c, k) => sitter(c, k, { fat: 1.12, paws: 'fur #4d3226' }), [['slap', 'sway', 'tail'], ['wave', 'hop']]);
beast('cat, kitten, kitty, tabby, tomcat', 'fur #d08a48, fur #f1e2c6, #e09a92', 0.4, { ear: 'point', nose: 'button', tail: 'curl', whiskers: true }, (c, k) => sitter(c, k, { stripes: 'fur #a35f2b' }), [['always', 'sway', 'tail', 0.5], ['near', 'sway', 'head']]);
beast('dog, puppy, hound, pup', 'fur #c79358, fur #8a5a35, #e09a92', 0.6, { ear: 'flop', nose: 'snout', tail: 'curl' }, (c, k) => { sitter(c, k, { patch: 1, belly: false }); c.put('ball', [0, 0.36, 0.15], [0.4, 0.5, 0.3], 'fur #f0e1c8'); c.put('ring', [0, 0.63, 0.04], [0.44, 0.09, 0.42], RED); }, [['near', 'sway', 'tail'], ['wave', 'hop']]);
beast('fox, vixen', 'fur #c96a36, fur #f3e6d0, #3a2620', 0.5, { ear: 'point', earSize: 1.25, nose: 'snout', tail: 'bushy' }, (c, k) => sitter(c, k, { paws: 'fur #3a2620', fat: 0.92 }), [['near', 'sway', 'tail'], ['slap', 'hop']]);
beast('wolf', 'fur #7d8590, fur #dfe0dc, #4a4f58', 0.8, { ear: 'point', earSize: 1.1, nose: 'snout', tail: 'bushy' }, (c, k) => sitter(c, k, {}), [['night', 'note', undefined, 57], ['near', 'sway', 'tail']]);
beast('bear, grizzly', 'fur #7d5435, fur #c79a6c, #d3a27a', 1.6, { ear: 'round', earSize: 0.9, nose: 'button', tail: 'stub' }, (c, k) => sitter(c, k, { fat: 1.2 }), [['near', 'sway', 'head'], ['wave', 'hop']]);
beast('teddy, teddy bear, teddybear', 'cloth #c08a4e, cloth #ead0a0, #a35f3b', 0.4, { ear: 'round', nose: 'button', tail: 'stub' }, (c, k) => { sitter(c, k, { fat: 1.1, paws: 1 }); c.two('ball', [0.1, 0.6, 0.27], [0.18, 0.13, 0.08], RED).put('ball', [0, 0.6, 0.29], [0.08, 0.08, 0.08], RED); }, [['touch', 'hop'], ['near', 'sway', 'head']]);
beast('rabbit, bunny, hare', 'fur #b9a085, fur #f3e8d6, #e2a49c', 0.4, { ear: 'long', nose: 'button', tail: 'cotton', whiskers: true }, (c, k) => sitter(c, k, { head: 0.95 }), [['wave', 'hop'], ['near', 'sway', 'head']]);
beast('mouse, rat, dormouse', 'fur #a89c93, fur #e8ddd0, #e6a8a0', 0.1, { ear: 'round', earSize: 1.45, nose: 'snout', tail: 'thin', whiskers: true }, (c, k) => sitter(c, k, { fat: 0.94, tall: 0.86 }), [['near', 'hop'], ['always', 'sway', 'tail', 0.4]]);
beast('hamster, guinea pig, gerbil', 'fur #d9a25f, fur #f6ead4, #e6a8a0', 0.12, { ear: 'round', earSize: 0.8, nose: 'button', tail: 'stub', whiskers: true }, (c, k) => { sitter(c, k, { fat: 1.18, tall: 0.78 }); c.as('head', () => c.two('ball', [0.2, 0.63, 0.18], [0.24, 0.22, 0.24], 1)); }, [['slap', 'spin'], ['near', 'hop']]);
beast('squirrel, chipmunk', 'fur #b85f2e, fur #f0dcbc, #4a2c1e', 0.25, { ear: 'point', nose: 'button' }, (c, k) => { sitter(c, k, { fat: 0.86, tall: 0.92 }); c.as('tail', () => c.put('egg', [0.32, 0.3, -0.2], [0.42, 0.62, 0.34], 0, { r: [0, 0, -20] }).put('egg', [0.44, 0.74, -0.2], [0.46, 0.66, 0.36], 0, { r: [0, 0, 6] }).put('ball', [0.32, 1.06, -0.16], [0.42, 0.36, 0.34], 0)); c.put('egg', [0, 0.34, 0.36], [0.15, 0.19, 0.15], '#c78b45').put('ball', [0, 0.42, 0.36], [0.17, 0.1, 0.17], '#7a4d2a'); }, [['near', 'sway', 'tail'], ['slap', 'hop']]);
beast('otter', 'fur #6f4a34, fur #d3b28a, #3a2620', 0.6, { ear: 'round', earSize: 0.55, nose: 'button', tail: 'rudder', whiskers: true }, (c, k) => sitter(c, k, { fat: 0.9, tall: 1.12, head: 0.94 }), [['wave', 'hop'], ['near', 'sway', 'head']]);
beast('badger', 'fur #6d6b69, fur #f3ead8, #2c2624', 0.5, { ear: 'round', earSize: 0.6, nose: 'snout', tail: 'stub' }, (c, k) => { sitter(c, k, { fat: 1.12, paws: 'fur #2c2624' }); c.as('head', () => { c.put('ball', [0, 0.95, 0.19], [0.17, 0.36, 0.28], 1).two('ball', [0.12, 0.88, 0.21], [0.12, 0.38, 0.24], 'fur #2c2624'); }); }, [['near', 'sway', 'head'], ['slap', 'hop']]);
beast('hedgehog, porcupine', 'fur #cda478, fur #efdcb8, #3a2620', 0.2, { ear: 'round', earSize: 0.6, nose: 'snout' }, (c, k) => { sitter(c, k, { fat: 1.08, tall: 0.8, head: 0.9 }); c.put('ball', [0, 0.44, -0.16], [0.92, 0.96, 0.62], 'bark #5b4030'); for (let i = 0; i < 15; i++) { const a = -0.5 + (i / 14) * (Math.PI + 1), lift = i % 2 ? 0.12 : -0.02, d: V = [Math.cos(a), Math.sin(a), lift - 0.1], p: V = [d[0] * 0.4, 0.45 + d[1] * 0.42, -0.14 + lift]; c.bar(p, add(p, d, i % 2 ? 0.28 : 0.24), 0.15, i % 2 ? 'wood #c79c68' : 'wood #7a5236', {}, 'cone'); } for (const x of [-0.13, 0, 0.13]) c.bar([x, 0.88, 0.08], [x * 1.7, 1.12, 0.04], 0.12, 'wood #a87a4c', { l: 'head' }, 'cone'); }, [['touch', 'puff'], ['near', 'sway', 'head']]);
beast('pig, piglet, hog', 'fur #e7a69b, #f2bdb0, #c97f78', 0.8, { ear: 'point', earSize: 0.8, nose: 'pig', tail: 'thin' }, (c, k) => walker(c, k, { leg: 0.2, girth: 0.54, len: 0.78, neck: [0.16, 0.18], head: 0.26 }), [['near', 'hop'], ['wave', 'note', undefined, 50]]);
beast('sheep, lamb', 'cloth #f1e6cf, fur #3f332d, #2b2320', 0.9, { ear: 'side', earSize: 0.85, tail: 'cotton', eyes: 'big' }, (c, k) => walker(c, k, { woolly: true, leg: 0.24, girth: 0.5, neck: [0.2, 0.22], head: 0.2, long: 1.15 }), [['wave', 'note', undefined, 57], ['near', 'hop']]);
beast('cow, bull, ox', 'fur #f0e4cf, #e8a79c, #4a3a32', 1.5, { ear: 'side', horn: 'spike', tail: 'hang' }, (c, k) => { walker(c, k, { girth: 0.5, len: 0.8, neck: [0.24, 0.16], head: 0.2, long: 1.25, spots: 'fur #4d3528' }); }, [['near', 'sway', 'head'], ['wave', 'note', undefined, 45]]);
beast('horse, pony, foal', 'fur #9c6238, fur #4a2c1e, #3a2620', 1.7, { ear: 'point', earSize: 0.7, tail: 'sweep' }, (c, k) => walker(c, k, { leg: 0.44, girth: 0.4, len: 0.8, neck: [0.56, 0.18], head: 0.19, long: 1.5, mane: 1 }), [['near', 'sway', 'head'], ['wave', 'hop']]);
beast('unicorn', `fur #f3ebe0, fur #d99bb5, ${GOLD}`, 1.8, { ear: 'point', earSize: 0.7, horn: 'one', tail: 'sweep' }, (c, k) => walker(c, k, { leg: 0.44, girth: 0.4, len: 0.8, neck: [0.56, 0.18], head: 0.19, long: 1.45, mane: 1 }), [['near', 'sway', 'head'], ['night', 'glow']]);
beast('donkey, mule', 'fur #8f8781, fur #4a423e, #3a332f', 1.3, { ear: 'long', earSize: 0.9, tail: 'hang' }, (c, k) => walker(c, k, { leg: 0.36, girth: 0.44, neck: [0.42, 0.16], head: 0.2, long: 1.45, mane: 1 }), [['slap', 'note', undefined, 52], ['near', 'sway', 'head']]);
beast('goat, billy goat', 'fur #e6dcc8, fur #a98f74, #4a3a32', 0.9, { ear: 'side', horn: 'curl', tail: 'stub' }, (c, k) => { walker(c, k, { leg: 0.38, girth: 0.4, neck: [0.4, 0.14], head: 0.17, long: 1.25 }); }, [['slap', 'hop'], ['near', 'sway', 'head']]);
beast('deer, stag, reindeer, fawn', 'fur #b57a45, fur #f0dfc0, #4a3226', 1.4, { ear: 'side', horn: 'antler', tail: 'cotton' }, (c, k) => walker(c, k, { leg: 0.46, girth: 0.36, len: 0.68, thin: 0.23, neck: [0.5, 0.14], head: 0.175, long: 1.35 }), [['near', 'sway', 'head'], ['wave', 'hop']]);
beast('moose, elk', 'fur #6b4731, fur #8f6a4c, #3a2620', 2, { ear: 'side', horn: 'moose', tail: 'stub' }, (c, k) => walker(c, k, { leg: 0.5, girth: 0.46, len: 0.76, neck: [0.4, 0.2], head: 0.2, long: 1.6 }), [['wave', 'note', undefined, 40], ['near', 'sway', 'head']]);
beast('elephant', 'clay #8d97a3, #d8aca6, #dfd6c4', 2.6, { ear: 'big', nose: 'trunk', tail: 'thin' }, (c, k) => walker(c, k, { leg: 0.3, girth: 0.56, len: 0.76, thin: 0.36, neck: [0.24, 0.12], head: 0.25 }), [['slap', 'spit', 'head'], ['near', 'sway', 'head']]);
beast('giraffe', 'fur #e6b45c, fur #a86a35, #6b4326', 3.6, { ear: 'side', earSize: 0.8, horn: 'spike', tail: 'hang' }, (c, k) => walker(c, k, { leg: 0.46, girth: 0.38, len: 0.6, thin: 0.27, neck: [0.86, 0.16], head: 0.18, long: 1.4, spots: 1 }), [['near', 'sway', 'head'], ['always', 'sway', 'tail', 0.3]]);
beast('lion', 'fur #dda04c, fur #f2d9a8, #4a2c1e', 1.2, { ear: 'round', earSize: 0.6, nose: 'button', tail: 'tuft', whiskers: true }, (c, k) => { sitter(c, k, { fat: 1.0 }); c.as('head', () => c.around(11, (a) => c.put('ball', [Math.cos(a) * 0.3, 0.84 + Math.sin(a) * 0.29, -0.06], [0.26, 0.26, 0.24], 'fur #a3542a'))); }, [['slap', 'note', undefined, 38], ['near', 'sway', 'head']]);
beast('tiger', 'fur #d9772e, fur #f6e8cf, #33211a', 1.1, { ear: 'round', earSize: 0.8, nose: 'button', tail: 'curl', whiskers: true }, (c, k) => sitter(c, k, { stripes: 'fur #33211a' }), [['near', 'sway', 'tail'], ['slap', 'hop']]);
beast('monkey, ape, chimp', 'fur #7a5136, #e2b68c, #c98a6a', 0.7, { ear: 'round', earSize: 1.0, nose: 'button', tail: 'curl' }, (c, k) => { sitter(c, k, { fat: 0.9 }); c.as('head', () => c.put('ball', [0, 0.83, 0.13], [0.42, 0.42, 0.36], 1)); }, [['slap', 'hop'], ['wave', 'sway', 'tail']]);
beast('bat', 'fur #6a5566, fur #a88a92, #e2a49c', 0.2, { ear: 'point', earSize: 1.5, wings: 'bat', eyes: 'big' }, (c, k) => { sitter(c, { ...k, wings: undefined }, { tall: 0.74, fat: 0.8 }); wings(c, 'bat', 0.2, 0.42, -0.06, 0.62, 'cloth #4a3a4c'); }, [['night', 'sway', 'wings'], ['slap', 'hop']]);

beast('owl, owlet', 'fur #8c6642, fur #e9d3a6, #5b3f2a', 0.4, { ear: 'tuft', nose: 'hook', wings: 'feather', eyes: 'owl', gap: 0.44 }, (c, k) => bird(c, k, { upright: true, wing: 'fur #6b4a30', head: 1.12, fat: 1.08 }), [['near', 'spin', 'head'], ['night', 'note', undefined, 57]]);
beast('penguin', 'fur #2f3a4d, fur #f6eedd, #e8a035', 0.7, { nose: 'beak', eyes: 'big' }, (c, k) => bird(c, k, { upright: true, head: 0.95 }), [['wave', 'sway'], ['near', 'sway', 'wings']]);
beast('duck, duckling, mallard', `fur #e9bd3f, fur #f5dc86, ${BEAK}`, 0.35, { nose: 'bill', wings: 'feather' }, (c, k) => bird(c, k, { leg: 0.05, neck: 0.06, head: 1.12, wing: 'fur #d9a52e' }), [['wave', 'hop'], ['near', 'note', undefined, 64]]);
beast('goose', 'fur #f1eadb, fur #fbf6ea, #e8a035', 0.8, { nose: 'bill', wings: 'feather' }, (c, k) => bird(c, k, { leg: 0.12, neck: 0.42, head: 0.8, wing: 'fur #cfc7b6' }), [['near', 'note', undefined, 57], ['slap', 'sway', 'wings']]);
beast('swan', 'fur #f6f1e6, fur #fdf9ef, #d9772e', 1.1, { nose: 'bill', wings: 'feather' }, (c, k) => bird(c, k, { leg: 0.02, neck: 0.6, head: 0.68, bend: true, wing: 'fur #e6dfd0' }), [['near', 'sway', 'wings'], ['wave', 'sway']]);
beast('chicken, hen', 'fur #c9793e, fur #e3b06a, #8a4a28', 0.4, { nose: 'beak', wings: 'feather' }, (c, k) => { bird(c, k, { leg: 0.12, neck: 0.16, tail: 'cock', crest: RED, head: 0.86 }); }, [['near', 'hop'], ['slap', 'sway', 'wings']]);
beast('rooster, cockerel, cock', 'fur #b8502c, fur #e3a04a, #2f6b5c', 0.5, { nose: 'beak', wings: 'feather' }, (c, k) => bird(c, k, { leg: 0.16, neck: 0.26, tail: 'cock', crest: RED, head: 0.86, wing: 'fur #2f5b52' }), [['wave', 'note', undefined, 69], ['near', 'sway', 'wings']]);
beast('bird, sparrow, songbird, wren, finch, nightingale', 'fur #a8764a, fur #efdcb8, #5b3f2a', 0.12, { nose: 'beak', wings: 'feather' }, (c, k) => bird(c, k, { leg: 0.12, head: 1.05, wing: 'fur #6f4a30' }), [['wave', 'note', undefined, 76], ['slap', 'sway', 'wings']]);
beast('robin', 'fur #7a5c42, fur #d5562b, #5b3f2a', 0.12, { nose: 'beak', wings: 'feather' }, (c, k) => bird(c, k, { leg: 0.12, head: 1.05, wing: 'fur #5f4632', fat: 1.06 }), [['wave', 'note', undefined, 74], ['near', 'hop']]);
beast('crow, raven, blackbird, magpie, jackdaw', 'fur #2e3140, fur #3d4254, #23242e', 0.4, { nose: 'long beak', wings: 'feather', eyes: 'big' }, (c, k) => bird(c, k, { leg: 0.12, neck: 0.04, tail: 'long', wing: 'fur #23262f' }), [['near', 'note', undefined, 50], ['slap', 'sway', 'wings']]);
beast('pigeon, dove', 'fur #8f9bab, fur #b7a5b8, #5f6b7c', 0.3, { nose: 'beak', wings: 'feather' }, (c, k) => bird(c, k, { leg: 0.09, head: 0.84, wing: 'fur #6f7c8f' }), [['near', 'sway', 'head'], ['slap', 'sway', 'wings']]);
beast('parrot, macaw, budgie', 'fur #cf4630, fur #e8b83a, #3f7fb0', 0.4, { nose: 'hook', wings: 'feather', eyes: 'big' }, (c, k) => bird(c, k, { leg: 0.08, tail: 'long', wing: 'fur #3a78a8', crest: GOLD, neck: 0.03 }), [['near', 'note', undefined, 71], ['slap', 'sway', 'wings']]);
beast('peacock', 'fur #2f6fa0, fur #3f8f9a, leaf #3f8a5c', 1, { nose: 'beak', wings: 'feather' }, (c, k) => bird(c, k, { leg: 0.12, neck: 0.3, head: 0.72, tail: 'fan', wing: 'fur #2c5c86', crest: GOLD }), [['near', 'open', 'tail'], ['wave', 'sway', 'tail']]);
beast('heron, stork, crane bird, flamingo', 'fur #e79a9a, fur #f2bdb4, #d9772e', 1.2, { nose: 'long beak', wings: 'feather' }, (c, k) => bird(c, k, { leg: 0.62, neck: 0.5, head: 0.66, bend: true, wing: 'fur #d67f86', fat: 0.86 }), [['near', 'sway', 'head'], ['wave', 'hop']]);
beast('puffin, toucan', `fur #2c3040, fur #f4ecdc, ${BEAK}`, 0.3, { eyes: 'big' }, (c, k) => { bird(c, k, { upright: true, head: 1.0 }); c.as('head', () => c.put('ball', [0, 0.84, 0.2], [0.42, 0.36, 0.26], 1).put('cone', [0, 0.8, 0.42], [0.28, 0.4, 0.17], '#dc5a2c', { r: [92, 0, 0] }).put('ball', [0, 0.8, 0.35], [0.26, 0.24, 0.06], GOLD)); c.look([0, 0.9, 0.32], 0.22, { eyes: 'bead', mouth: false, gap: 0.62 }); }, [['wave', 'hop'], ['near', 'sway', 'wings']]);
beast('turkey', 'fur #7a4a30, fur #b98a5c, #c0452f', 0.8, { nose: 'beak', wings: 'feather', tail: 'fan' }, (c, k) => { c.skin[2] = toneOf('fur #a8623a'); bird(c, k, { leg: 0.1, neck: 0.2, head: 0.76, tail: 'fan' }); }, [['near', 'open', 'tail'], ['slap', 'note', undefined, 59]]);

/** Swims left to right on a turned stand, like something won at a fair. */
function fish(c: Clay, o: { fat?: number; fin?: Look; long?: number; teeth?: boolean } = {}): void {
  const f = c.about(o.fat ?? 1, 0.08), L = o.long ?? 1;
  c.at([0, 0.52, 0], [0, -24, 0], 1, () => {
    c.put('ball', [0, 0, 0], [0.86 * L, 0.56 * f, 0.38 * f], 0).put('ball', [0.02, -0.08 * f, 0], [0.74 * L, 0.42 * f, 0.36 * f], 1);
    c.as('tail', () => c.put('leaf', [-0.56 * L, 0.15, 0], [0.24, 0.42, 0.06], o.fin ?? 2, { r: [0, 0, 48] }).put('leaf', [-0.56 * L, -0.15, 0], [0.24, 0.42, 0.06], o.fin ?? 2, { r: [0, 0, 132] }).put('ball', [-0.42 * L, 0, 0], [0.22, 0.2, 0.14], 0));
    if (o.teeth) c.put('cone', [-0.06, 0.38 * f, 0], [0.3, 0.42, 0.09], o.fin ?? 2, { r: [0, 0, 22] }); else c.put('leaf', [-0.02, 0.31 * f, 0], [0.3, 0.34, 0.06], o.fin ?? 2, { r: [0, 0, 32] });
    c.as('wings', () => c.put('leaf', [0.06, -0.06, 0.2 * f], [0.17, 0.3, 0.05], o.fin ?? 2, { r: [20, 0, 118] }));
    c.look([0.23 * L, 0.05, 0.17 * f], 0.2, { eyes: 'big', gap: 0, mouth: false });
    if (o.teeth) { c.bars([[0.4 * L, -0.06, 0.07], [0.3 * L, -0.12, 0.13 * f], [0.16 * L, -0.08, 0.175 * f]], 0.035, 0.03, '#5b2622'); for (const t of [0.36, 0.29, 0.22]) c.put('cone', [t * L, -0.125, 0.15 * f], [0.045, 0.08, 0.03], CREAM, { r: [180, 0, 0] }); }
    else c.bars([[0.41 * L, -0.06, 0.06], [0.33 * L, -0.1, 0.12 * f], [0.24 * L, -0.07, 0.16 * f]], 0.026, 0.02, '#6b2f2a');
  });
  c.as(STAND, () => c.put('rod', [0, 0.16, 0], [0.05, 0.3, 0.05], `brass ${BRASS}`).put('rod', [0, 0.03, 0], [0.36, 0.07, 0.36], `wood ${OAK}`));
}
beast('fish, trout, goldfish, carp, salmon, herring', '#e2853a, #f4cf8a, #d2592c', 0.3, { tail: 'fan', eyes: 'big' }, (c) => { fish(c); }, [['always', 'sway', 'tail', 0.5], ['slap', 'spit']]);
beast('shark', '#6d8496, #eef0ea, #5a6f80', 2, { eyes: 'big' }, (c) => { fish(c, { fat: 0.86, long: 1.25, fin: 0, teeth: true }); }, [['always', 'sway', 'tail', 0.5], ['near', 'hop']]);
beast('whale, orca, narwhal', '#5b7f9c, #dfe7e2, #4a6b86', 6, { tail: 'fan', eyes: 'bead' }, (c) => {
  // Side on, head to the right, tail up: the shape everybody draws.
  c.at([0, 0, 0], [0, -20, 0], 1, () => { c.put('ball', [0.12, 0.34, 0], [1.0, 0.66, 0.74], 0).put('ball', [-0.32, 0.27, 0], [0.7, 0.4, 0.46], 0).put('ball', [0.16, 0.2, 0.03], [0.9, 0.38, 0.7], 1); c.as('tail', () => { c.bars([[-0.5, 0.26, 0], [-0.72, 0.42, 0], [-0.78, 0.66, 0]], 0.24, 0.15, 0); for (const s of [-1, 1]) c.put('leaf', [-0.78 + s * 0.17, 0.8, s * 0.04], [0.26, 0.5, 0.09], 0, { r: [0, 0, s * -58] }); }); c.put('leaf', [0.1, 0.12, 0.37], [0.22, 0.42, 0.07], 2, { r: [28, 0, 128] }); c.look([0.36, 0.36, 0.3], 0.2, { eyes: 'bead', gap: 0, mouth: false }); c.bars([[0.6, 0.27, 0.12], [0.48, 0.2, 0.26], [0.32, 0.22, 0.345]], 0.026, 0.022, '#2f4456'); });
  c.as('jet', () => { const p = c.spot([0.16, 0.66, 0]); c.put('drop', [p[0], p[1] + 0.14, p[2]], [0.09, 0.3, 0.09], WATER, { r: [180, 0, 0] }); for (const s of [-1, 1]) c.bars([[p[0], p[1] + 0.26, p[2]], [p[0] + s * 0.1, p[1] + 0.36, p[2]], [p[0] + s * 0.2, p[1] + 0.24, p[2]]], 0.075, 0.05, WATER); });
  c.mark('spout', [0.15, 0.72, 0], 0.3).mark('top', [0.1, 0.67, 0], 0.5);
}, [['wave', 'spit'], ['always', 'sway', 'tail', 0.4]]);
beast('octopus, squid, kraken', '#c4596a, #e8a3a0, #9c3f55', 1, { eyes: 'big' }, (c) => {
  c.as('head', () => { c.put('egg', [0, 0.62, 0], [0.62, 0.72, 0.56], 0, { r: [-8, 0, 0] }); c.look([0, 0.5, 0.27], 0.27, { eyes: 'big' }); });
  c.around(8, (a, i) => { const s = Math.sin(a), q = Math.cos(a), k = i % 2 ? 1 : 1.14; c.bars([[s * 0.16, 0.32, q * 0.15], [s * 0.36 * k, 0.1, q * 0.34 * k], [s * 0.56 * k, 0.07, q * 0.5 * k], [s * 0.62 * k, 0.2, q * 0.56 * k]], 0.17, 0.08, 0); }, 0.39);
  c.mark('top', [0, 0.96, 0], 0.4).mark('hold', [0, 0.1, 0.56], 0.44);
}, [['always', 'sway', 'head', 0.3], ['slap', 'spit']]);
beast('jellyfish', 'glow #f0a6c4, glow #ffd9e4, #e88fb0', 0.5, { eyes: 'big' }, (c) => { c.put('ball', [0, 0.84, 0], [0.74, 0.5, 0.74], 0).put('ring', [0, 0.76, 0], [0.78, 0.12, 0.78], '#d9789c'); c.look([0, 0.84, 0.35], 0.2); c.as('legs', () => c.around(6, (a, i) => c.bars([[Math.cos(a) * 0.22, 0.7, Math.sin(a) * 0.22], [Math.cos(a) * 0.28, 0.44, Math.sin(a) * 0.26], [Math.cos(a) * 0.18, i % 2 ? 0.16 : 0.24, Math.sin(a) * 0.2]], 0.07, 0.05, 2))); c.as(STAND, () => c.put('rod', [0, 0.38, 0], [0.04, 0.7, 0.04], `brass ${BRASS}`).put('rod', [0, 0.03, 0], [0.34, 0.06, 0.34], `wood ${OAK}`)); }, [['night', 'glow'], ['always', 'sway', 'legs', 0.4]]);
beast('crab, lobster', '#d2512f, #f0b089, #a83a24', 0.2, { eyes: 'big' }, (c) => { c.put('ball', [0, 0.3, 0], [0.8, 0.42, 0.56], 0).put('ball', [0, 0.23, 0.05], [0.7, 0.28, 0.48], 1); for (const s of [-1, 1]) { c.as('arms', () => c.bars([[s * 0.36, 0.3, 0.12], [s * 0.58, 0.36, 0.24], [s * 0.6, 0.56, 0.28]], 0.11, 0.1, 0).put('ball', [s * 0.62, 0.7, 0.28], [0.3, 0.34, 0.18], 0, { r: [0, 0, s * -14] }).put('cone', [s * 0.54, 0.92, 0.28], [0.12, 0.26, 0.12], 0, { r: [0, 0, s * -20] }).put('cone', [s * 0.72, 0.9, 0.28], [0.1, 0.24, 0.1], 0, { r: [0, 0, s * 16] })); for (const [i, z] of [0.12, -0.04, -0.2].entries()) c.bars([[s * 0.34, 0.22, z], [s * (0.56 + i * 0.03), 0.26, z], [s * (0.68 + i * 0.03), 0.02, z]], 0.07, 0.05, 2, { k: 1 }); c.bar([s * 0.13, 0.46, 0.14], [s * 0.15, 0.6, 0.16], 0.06, 0); } c.look([0, 0.64, 0.16], 0.3, { eyes: 'big', gap: 0.5, mouth: false }); c.mark('top', [0, 0.5, -0.05], 0.5); }, [['near', 'sway', 'arms'], ['wave', 'hop']]);
beast('turtle, tortoise, terrapin', '#7c9a4e, #c9b26a, #5b6b38', 0.3, { eyes: 'bead', tail: 'stub' }, (c) => {
  let p: V = [0, 0, 0];
  c.at([0, 0, 0], [0, 44, 0], 1, () => { c.put('ball', [0, 0.3, 0], [0.78, 0.6, 0.88], '#8a6b3c').put('rod', [0, 0.23, 0], [0.86, 0.1, 0.96], '#c9a865'); c.around(6, (a) => c.put('ball', [Math.cos(a) * 0.27, 0.42, Math.sin(a) * 0.3], [0.24, 0.16, 0.26], 2, { k: 1 })).put('ball', [0, 0.56, 0], [0.32, 0.12, 0.34], 2); for (const z of [0.3, -0.3]) c.two('ball', [0.32, 0.09, z], [0.24, 0.2, 0.28], 0); p = c.spot([0, 0.4, 0.62]); c.bar([0, 0.24, 0.36], [0, 0.4, 0.6], 0.2, 0); });
  c.as('head', () => c.at(p, [0, 16, 0], 1, () => { c.put('ball', [0, 0, 0], [0.36, 0.34, 0.36], 0); c.look([0, 0.02, 0.17], 0.17); }));
  c.mark('top', [0, 0.6, 0], 0.62).mark('back', [0, 0.6, 0], 0.62);
}, [['near', 'sway', 'head'], ['slap', 'hop']]);
beast('frog, tree frog, bullfrog', '#6fa044, #e6dfa0, #4c7a35', 0.12, { eyes: 'big', gap: 0.62 }, (c) => frog(c, 0), [['wave', 'hop'], ['slap', 'note', undefined, 45]]);
beast('toad', '#8a7a4c, #d8c795, #6b5c38', 0.14, { eyes: 'big', gap: 0.62 }, (c) => { frog(c, 1); for (const [x, y, z] of [[0.2, 0.5, 0.05], [-0.22, 0.46, 0], [0.06, 0.56, -0.12], [-0.1, 0.52, -0.05], [0.28, 0.34, 0.1]]) c.put('ball', [x, y, z], [0.09, 0.07, 0.09], 2, { k: 1 }); }, [['wave', 'note', undefined, 42], ['slap', 'hop']]);
function frog(c: Clay, squat: number): void {
  const h = 1 - squat * 0.12;
  c.put('egg', [0, 0.3 * h, -0.04], [0.74, 0.56 * h, 0.66], 0).put('ball', [0, 0.23, 0.12], [0.6, 0.38, 0.46], 1);
  c.as('head', () => { c.put('ball', [0, 0.52 * h, 0.1], [0.72, 0.42, 0.54], 0).two('ball', [0.2, 0.74 * h, 0.12], [0.26, 0.26, 0.25], 0); c.look([0, 0.74 * h, 0.24], 0.34, { eyes: 'big', gap: 0.6, mouth: false }); c.bars([[-0.24, 0.55 * h, 0.27], [-0.1, 0.5 * h, 0.355], [0.1, 0.5 * h, 0.355], [0.24, 0.55 * h, 0.27]], 0.028, 0.028, '#33471f'); });
  c.two('ball', [0.36, 0.16, -0.06], [0.3, 0.3, 0.46], 0, { r: [0, 20, 0] }).two('ball', [0.4, 0.03, 0.16], [0.26, 0.07, 0.26], 2).two('egg', [0.21, 0.13, 0.28], [0.13, 0.28, 0.14], 0, { r: [-12, 0, 8] }).two('ball', [0.23, 0.03, 0.36], [0.2, 0.06, 0.18], 2);
  c.mark('top', [0, 0.78 * h, 0.02], 0.42).mark('hold', [0, 0.24, 0.5], 0.36);
}
beast('snail, slug', '#d9b48a, #b8693c, #e8cf9f', 0.05, { eyes: 'bead' }, (c) => {
  c.at([0, 0, 0], [0, -24, 0], 1, () => { c.put('ball', [0.05, 0.1, 0], [1.06, 0.2, 0.34], 0).put('ball', [-0.52, 0.06, 0], [0.4, 0.12, 0.2], 0); c.as('shell', () => { c.put('ball', [-0.06, 0.5, 0], [0.74, 0.74, 0.42], 1); for (const [s, x, y] of [[0.62, -0.05, 0.5], [0.4, -0.02, 0.52], [0.2, 0.02, 0.54]] as const) c.put('ring', [x, y, 0.13 + (0.62 - s) * 0.16], [s, s, 0.08], 2); }); });
  c.as('head', () => { c.bars([[0.34, 0.12, 0.12], [0.55, 0.26, 0.2], [0.6, 0.42, 0.22]], 0.24, 0.24, 0).put('ball', [0.6, 0.46, 0.24], [0.3, 0.28, 0.28], 0); for (const s of [-1, 1]) c.bar([0.6 + s * 0.07, 0.56, 0.24], [0.6 + s * 0.14, 0.82, 0.24], 0.05, 0); c.at([0.6, 0.84, 0.24], [0, 0, 0], 1, () => c.look([0, 0, 0.03], 0.25, { eyes: 'big', gap: 0.56, mouth: false })); c.bars([[0.52, 0.42, 0.37], [0.6, 0.39, 0.385], [0.68, 0.42, 0.37]], 0.022, 0.022, '#6b4326', { k: 1 }); });
  c.mark('top', [-0.06, 0.86, 0], 0.5).mark('back', [-0.06, 0.86, 0], 0.5);
}, [['always', 'sway', 'head', 0.4], ['slap', 'hop']], { real: 0.05 });
beast('snake, worm, eel, adder, serpent', '#7c9a4e, #e3cf86, #c0452f', 0.4, { eyes: 'bead' }, (c) => { for (const [y, s] of [[0.09, 0.86], [0.24, 0.68], [0.38, 0.5]] as const) c.put('ring', [0, y, 0], [s, 0.19, s * 0.94], y === 0.24 ? 1 : 0); c.as('head', () => { c.bars([[0.12, 0.42, 0.06], [0.14, 0.62, 0.1], [0.02, 0.84, 0.12]], 0.17, 0.16, 0).put('ball', [0, 0.92, 0.17], [0.32, 0.24, 0.36], 0); c.look([0, 0.95, 0.33], 0.16, { gap: 0.6, mouth: false }); c.bar([0, 0.88, 0.34], [0, 0.85, 0.48], 0.022, RED).two('rod', [0.02, 0.845, 0.51], [0.018, 0.07, 0.018], RED, { r: [70, 24, 0], k: 1 }); }); c.mark('top', [0, 1.03, 0.14], 0.26); }, [['near', 'sway', 'head'], ['always', 'sway', 'head', 0.3]]);
beast('dragon, wyvern', '#4f8a5c, #e6c46c, #b8502c', 3, { ear: 'side', earSize: 0.7, horn: 'spike', nose: 'snout', tail: 'scale', wings: 'bat', eyes: 'big' }, (c, k) => { c.skin[1] = toneOf('#e6c46c'); sitter(c, { ...k, nose: undefined }, { fat: 1.05 }); c.as('head', () => c.put('ball', [0, 0.72, 0.36], [0.36, 0.24, 0.36], 0).two('ball', [0.08, 0.78, 0.52], [0.05, 0.05, 0.04], EYE, { k: 1 })); c.as('wings', () => wings(c, 'bat', 0.2, 0.52, -0.14, 0.66, 2)); for (const [y, z] of [[1.1, -0.08], [0.9, -0.24], [0.62, -0.28], [0.38, -0.3]]) c.put('cone', [0, y, z], [0.1, 0.2, 0.16], 2, { r: [-50, 0, 0], k: 1 }); c.mark('spout', [0, 0.72, 0.56], 0.2); }, [['slap', 'puff', 'head'], ['near', 'sway', 'wings']]);
beast('dinosaur, dino, t rex', '#8a9a4c, #e6dba0, #6b4a86', 4, { nose: 'snout', tail: 'scale', eyes: 'big' }, (c, k) => { sitter(c, { ...k, nose: undefined }, { fat: 1.0, tall: 1.1, head: 1.1 }); c.as('head', () => { c.put('ball', [0, 0.82, 0.32], [0.46, 0.3, 0.44], 0).two('ball', [0.09, 0.9, 0.52], [0.05, 0.05, 0.04], EYE, { k: 1 }); for (const x of [-0.13, -0.045, 0.045, 0.13]) c.put('cone', [x, 0.7, 0.45 - Math.abs(x) * 0.6], [0.05, 0.09, 0.05], CREAM, { r: [180, 0, 0], k: 1 }); c.look([0, 1.06, 0.24], 0.24, { eyes: 'big', mouth: false }); }); for (const [y, z] of [[1.24, 0.08], [1.18, -0.14], [0.86, -0.28], [0.5, -0.32]]) c.put('cone', [0, y, z], [0.1, 0.24, 0.22], 2, { r: [z < 0 ? -36 : 0, 0, 0] }); }, [['wave', 'hop'], ['slap', 'note', undefined, 38]]);
beast('bee, bumblebee, wasp, hornet', 'fur #e9b233, fur #3a2a22, #3a2a22', 0.03, { ear: 'feelers', wings: 'bug', eyes: 'big' }, (c) => {
  c.at([0, 0.68, 0], [0, -34, 0], 1, () => { c.put('ball', [-0.06, 0, 0], [0.72, 0.5, 0.5], 0); for (const x of [-0.27, -0.06]) c.put('ball', [x, 0, 0], [0.12, x < -0.1 ? 0.45 : 0.53, x < -0.1 ? 0.45 : 0.53], 1); c.put('cone', [-0.44, -0.02, 0], [0.1, 0.16, 0.1], 1, { r: [0, 0, 90] }); });
  c.as('head', () => c.at([0.32, 0.72, 0.2], [0, 6, 0], 1, () => { c.put('ball', [0, 0, 0], [0.4, 0.38, 0.36], 1); ears(c, 'feelers', 0, 0.19, () => 0.17); c.look([0, 0.02, 0.17], 0.19, { eyes: 'big', mouth: false, lid: 1 }); }));
  c.as('wings', () => c.two('leaf', [0.24, 1.04, -0.06], [0.36, 0.62, 0.05], 'clay #d7ecec', { r: [-12, 0, -36] }));
  c.as(STAND, () => c.bar([-0.05, 0.03, 0], [-0.05, 0.5, 0], 0.035, 'leaf #5f9238').put('rod', [-0.05, 0.03, 0], [0.34, 0.06, 0.34], `wood ${OAK}`)); c.mark('top', [-0.1, 0.92, 0], 0.3);
}, [['always', 'sway', 'wings', 0.9], ['near', 'note', undefined, 47]]);
beast('ladybird, ladybug, beetle, bug', '#cf3f2c, #2c211e, #2c211e', 0.02, { ear: 'feelers', eyes: 'big' }, (c) => { c.put('ball', [0, 0.3, -0.06], [0.8, 0.62, 0.86], 0).put('ball', [0, 0.16, -0.04], [0.78, 0.3, 0.82], 1); for (const [x, y, z] of [[0.24, 0.5, 0.06], [0.3, 0.38, -0.16], [0.14, 0.58, -0.12]] as const) c.two('ball', [x, y, z], [0.16, 0.14, 0.18], 1); c.bar([0, 0.605, 0.2], [0, 0.6, -0.3], 0.03, 1); for (const z of [0.2, -0.04, -0.26]) for (const s of [-1, 1]) c.bar([s * 0.34, 0.16, z], [s * 0.52, 0.02, z + 0.04], 0.07, 1, { k: 1 }); c.as('head', () => { c.put('ball', [0, 0.3, 0.38], [0.46, 0.4, 0.36], 1); ears(c, 'feelers', 0.4, 0.2, () => 0.48); c.look([0, 0.33, 0.53], 0.21, { eyes: 'big', mouth: false, lid: 1 }); }); c.mark('top', [0, 0.61, -0.08], 0.5); }, [['near', 'sway', 'head'], ['slap', 'hop']]);
beast('butterfly, moth', '#e08a3a, #3a2a26, #f3d27a', 0.06, { ear: 'feelers', wings: 'bug' }, (c) => { c.at([0, 0.62, 0], [0, 0, 0], 1, () => { c.put('egg', [0, 0, 0], [0.15, 0.62, 0.15], 1).put('ball', [0, 0.36, 0.02], [0.22, 0.21, 0.2], 1); ears(c, 'feelers', 0.02, 0.13, () => 0.44); c.look([0, 0.37, 0.1], 0.12, { eyes: 'big', mouth: false, lid: 1 }); c.as('wings', () => { c.two('ball', [0.36, 0.2, -0.03], [0.62, 0.62, 0.08], 0, { r: [0, -12, 24] }).two('ball', [0.28, -0.22, -0.03], [0.44, 0.44, 0.08], 0, { r: [0, -12, 0] }).two('ball', [0.4, 0.23, 0.02], [0.34, 0.36, 0.06], 2, { r: [0, -12, 24] }).two('ball', [0.3, -0.22, 0.02], [0.22, 0.22, 0.06], 2, { r: [0, -12, 0] }).two('ball', [0.58, 0.4, 0.02], [0.13, 0.13, 0.06], CREAM, { k: 1 }); }); }); c.as(STAND, () => c.bar([0, 0.03, 0], [0, 0.4, 0], 0.035, 'leaf #5f9238').put('rod', [0, 0.03, 0], [0.32, 0.06, 0.32], `wood ${OAK}`)); }, [['always', 'sway', 'wings', 0.6], ['wave', 'hop']], { paint: 1 });
beast('firefly, glow worm, glowworm', 'fur #4a3a34, glow #ffd25e, #cfe8ea', 0.03, { ear: 'feelers', wings: 'bug', eyes: 'big' }, (c) => { c.put('ball', [0, 0.72, 0], [0.36, 0.42, 0.34], 0).put('egg', [0, 0.42, -0.04], [0.42, 0.5, 0.4], 1); c.as('head', () => { c.put('ball', [0, 1.0, 0.06], [0.4, 0.36, 0.36], 0); ears(c, 'feelers', 0.06, 0.19, () => 1.17); c.look([0, 1.02, 0.23], 0.19, { eyes: 'big' }); }); wings(c, 'bug', 0.1, 0.78, -0.12, 0.5); c.as(STAND, () => c.put('rod', [0, 0.1, -0.04], [0.04, 0.2, 0.04], `wood ${OAK}`).put('rod', [0, 0.03, -0.04], [0.32, 0.06, 0.32], `wood ${OAK}`)); }, [['night', 'glow'], ['always', 'sway', 'wings', 0.7]]);
beast('spider', '#4a3f52, #7d6a86, #2c2430', 0.05, { eyes: 'big' }, (c) => { c.put('ball', [0, 0.46, -0.18], [0.64, 0.56, 0.64], 0).put('star', [0, 0.72, -0.12], [0.22, 0.22, 0.08], GOLD, { r: [-66, 0, 0] }); c.as('head', () => { c.put('ball', [0, 0.4, 0.22], [0.44, 0.38, 0.38], 1); c.look([0, 0.44, 0.38], 0.22, { eyes: 'big' }); }); for (const s of [-1, 1]) for (const [i, z] of [0.26, 0.1, -0.06, -0.22].entries()) { const o = [0.24, 0.08, -0.08, -0.26][i]; c.bars([[s * 0.18, 0.4, z * 0.7], [s * 0.5, 0.72, z + o * 0.6], [s * 0.76, 0.02, z + o * 1.4]], 0.065, 0.045, 2); } c.mark('top', [0, 0.74, -0.15], 0.4); }, [['near', 'hop'], ['always', 'sway', 'head', 0.2]]);
beast('caterpillar, centipede', '#8fb046, #e9c94a, #c0452f', 0.05, { ear: 'feelers', eyes: 'big' }, (c) => { for (let i = 0; i < 5; i++) { const x = -0.62 + i * 0.27, y = 0.2 + Math.sin(i * 1.5 + 0.4) * 0.09 + (i === 2 ? 0.12 : 0); c.put('ball', [x, y, -0.02 * i], [0.38, 0.38, 0.38], i % 2 ? 1 : 0); c.bar([x, y - 0.12, 0.12], [x, 0.02, 0.15], 0.07, 2, { k: 1 }); } c.as('head', () => { c.put('ball', [0.62, 0.4, 0.06], [0.48, 0.46, 0.44], 0); c.at([0.62, 0, 0], [0, 0, 0], 1, () => ears(c, 'feelers', 0.06, 0.23, () => 0.61)); c.look([0.62, 0.42, 0.27], 0.24, { eyes: 'big' }); }); c.mark('top', [0.62, 0.63, 0.05], 0.36).mark('back', [-0.05, 0.5, 0], 0.4); }, [['always', 'sway', 'head', 0.4], ['wave', 'hop']]);

beast('panda', 'fur #f1ebdd, fur #f6f0e2, #2b2524', 1.2, { ear: 'round', earSize: 0.95, nose: 'button', tail: 'stub' }, (c, k) => { sitter(c, { ...k, ear: undefined }, { fat: 1.2, paws: 'fur #2b2624', belly: false }); c.two('egg', [0.27, 0.42, 0.17], [0.2, 0.44, 0.22], 'fur #2b2624', { r: [-26, 0, 16] }); c.as('head', () => { c.two('ball', [0.2, 1.06, 0.02], [0.18, 0.18, 0.12], 'fur #2b2624').two('ball', [0.125, 0.85, 0.245], [0.15, 0.19, 0.1], 'fur #2b2624', { r: [0, 0, 24] }); }); }, [['near', 'sway', 'head'], ['touch', 'hop']]);
beast('raccoon, racoon, red panda', 'fur #8a8580, fur #efe6d4, #2c2624', 0.5, { ear: 'point', earSize: 0.85, nose: 'button', whiskers: true }, (c, k) => { sitter(c, k, { fat: 1.04, paws: 'fur #2c2624' }); c.as('head', () => c.two('ball', [0.13, 0.86, 0.22], [0.22, 0.13, 0.12], 'fur #2c2624', { r: [0, 0, -14] })); c.as('tail', () => { for (let i = 0; i < 6; i++) c.put('ball', [0.3 + i * 0.075, 0.13 + i * i * 0.022, -0.08], [0.2, 0.22, 0.2], i % 2 ? 'fur #2c2624' : 0); }); }, [['near', 'sway', 'tail'], ['slap', 'hop']]);
beast('zebra', 'fur #f1eadb, fur #2c2624, #2c2624', 1.5, { ear: 'point', earSize: 0.7, tail: 'hang' }, (c, k) => { walker(c, k, { leg: 0.42, girth: 0.42, len: 0.8, neck: [0.5, 0.18], head: 0.19, long: 1.45, mane: 1 }); c.at([0, 0, 0], [0, 52, 0], 1, () => { for (const z of [-0.3, -0.15, 0, 0.15, 0.3]) c.put('ring', [0, 0.605, z], [z ? 0.475 : 0.45, z ? 0.475 : 0.45, 0.06], 1); }); }, [['near', 'sway', 'head'], ['wave', 'hop']]);
beast('llama, alpaca, camel', 'cloth #ead2ab, fur #d9b98c, #6b4a35', 1.6, { ear: 'long', earSize: 0.55, tail: 'cotton' }, (c, k) => { walker(c, k, { leg: 0.38, girth: 0.46, len: 0.7, neck: [0.62, 0.14], head: 0.175, long: 1.2 }); const b = c.marks.back; c.put('cloth', [b.p[0], b.p[1] + 0.04, b.p[2]], [0.62, 0.16, 0.42], `cloth ${RED}`, { r: [0, 52, 0] }).put('ring', [0.17, 0.98, 0.2], [0.24, 0.08, 0.24], `cloth ${GOLD}`); }, [['touch', 'spit', 'head'], ['near', 'sway', 'head']]);
beast('koala', 'fur #9a9ca3, fur #e9e4da, #2c2624', 0.6, { ear: 'round', earSize: 1.7, tail: 'stub' }, (c, k) => { sitter(c, k, { fat: 1.05, tall: 0.9 }); c.as('head', () => c.put('egg', [0, 0.72, 0.31], [0.13, 0.2, 0.12], '#2c2624')); }, [['always', 'sway', undefined, 0.15], ['touch', 'hop']]);
beast('crocodile, alligator, lizard, gecko, newt, salamander', '#6f8f45, #dcd08f, #4f6b32', 0.9, { tail: 'scale', eyes: 'big' }, (c) => { c.at([0, 0, 0], [0, 40, 0], 1, () => { c.put('ball', [0, 0.24, -0.05], [0.46, 0.34, 0.9], 0).put('ball', [0, 0.17, -0.02], [0.4, 0.24, 0.84], 1); c.as('tail', () => c.bars([[0, 0.24, -0.4], [0.06, 0.2, -0.68], [0.2, 0.17, -0.9], [0.4, 0.2, -1.0]], 0.3, 0.1, 0)); for (const z of [-0.36, -0.14, 0.08]) c.put('cone', [0, 0.43, z], [0.12, 0.17, 0.16], 2); for (const z of [0.24, -0.34]) c.two('egg', [0.25, 0.12, z], [0.15, 0.25, 0.17], 0, { r: [0, 0, 30] }).two('ball', [0.33, 0.03, z + 0.06], [0.18, 0.07, 0.2], 0); }); const p: V = [0.36, 0.33, 0.44]; c.as('head', () => c.at(p, [0, 22, 0], 1, () => { c.put('ball', [0, 0, 0], [0.4, 0.3, 0.4], 0).put('ball', [0, -0.02, 0.32], [0.3, 0.16, 0.56], 0).put('ball', [0, -0.1, 0.27], [0.27, 0.11, 0.52], 1).two('ball', [0.11, 0.14, 0.06], [0.17, 0.17, 0.16], 0).two('ball', [0.05, 0.07, 0.53], [0.05, 0.05, 0.05], EYE); for (const z of [0.28, 0.4, 0.5]) c.two('cone', [0.115 - (z - 0.28) * 0.16, -0.08, z], [0.04, 0.08, 0.04], CREAM, { r: [180, 0, 0], k: 1 }); c.look([0, 0.15, 0.15], 0.2, { eyes: 'big', mouth: false, gap: 0.58 }); })); c.mark('top', [0.34, 0.5, 0.4], 0.3).mark('back', [0, 0.42, 0], 0.4); }, [['near', 'sway', 'head'], ['always', 'sway', 'tail', 0.3], ['slap', 'hop']]);
beast('seal, walrus, sea lion', '#7f8a98, #cfd3d4, #4a5460', 1.2, { whiskers: true, eyes: 'bead' }, (c) => { c.at([0, 0, 0], [0, -24, 0], 1, () => { c.put('egg', [0.12, 0.38, 0.02], [0.5, 0.78, 0.48], 0, { r: [0, 0, 16] }).put('ball', [-0.16, 0.2, 0], [0.74, 0.36, 0.42], 0).put('ball', [-0.5, 0.16, 0], [0.4, 0.2, 0.26], 0); c.as('tail', () => { for (const s of [-1, 1]) c.put('leaf', [-0.76, 0.14, s * 0.12], [0.24, 0.42, 0.07], 0, { r: [90, 0, 90 + s * 26] }); }); c.as('arms', () => { for (const s of [-1, 1]) c.put('leaf', [0.22, 0.12, s * 0.3], [0.2, 0.42, 0.07], 0, { r: [s * 66, 0, 170] }); }); }); c.as('head', () => { c.put('ball', [0.04, 0.84, 0.06], [0.44, 0.4, 0.42], 0).two('ball', [0.07, 0.77, 0.24], [0.17, 0.14, 0.14], 1); c.put('ball', [0.04, 0.83, 0.28], [0.09, 0.07, 0.07], EYE); whiskers(c, [0.04, 0.83, 0.25], 0.2); c.look([0.04, 0.88, 0.25], 0.19, { mouth: false }); }); c.mark('top', [0.04, 1.02, 0.05], 0.34); }, [['slap', 'sway', 'arms'], ['near', 'sway', 'head'], ['wave', 'note', undefined, 54]]);
beast('hippo, hippopotamus, rhino, rhinoceros', '#8f8590, #d9a7a4, #5f5662', 1.6, { ear: 'round', earSize: 0.5, tail: 'stub', eyes: 'bead' }, (c, k) => { walker(c, { ...k, nose: undefined, mouth: false }, { leg: 0.18, girth: 0.6, len: 0.84, thin: 0.36, neck: [0.18, 0.2], head: 0.25 }); const f = c.face!; c.as('head', () => c.at(f.p, degreesOf(f.q), f.r, () => { c.put('ball', [0, -0.62, 0.22], [2.0, 1.15, 1.25], 0).two('ball', [0.5, -0.24, 0.72], [0.2, 0.24, 0.16], '#4d434e').bars([[-0.8, -0.86, 0.5], [0, -0.96, 0.84], [0.8, -0.86, 0.5]], 0.07, 0.07, '#4d434e').two('block', [0.42, -0.98, 0.74], [0.2, 0.22, 0.12], CREAM); })); }, [['near', 'sway', 'head'], ['wave', 'note', undefined, 40]]);
beast('cricket, grasshopper, locust', '#7da03f, #c9cf6a, #4f6b2c', 0.04, { ear: 'feelers', eyes: 'big' }, (c) => { c.at([0, 0, 0], [0, -22, 0], 1, () => { c.put('egg', [-0.06, 0.38, 0], [0.32, 0.92, 0.34], 0, { r: [0, 0, 74] }).put('ball', [-0.06, 0.32, 0.02], [0.8, 0.22, 0.3], 1); c.as('wings', () => { for (const s of [-1, 1]) c.put('leaf', [-0.24, 0.5, s * 0.1], [0.2, 0.8, 0.05], 2, { r: [s * 14, 0, 82] }); }); for (const s of [-1, 1]) { c.as('legs', () => c.bars([[-0.12, 0.38, s * 0.18], [-0.44, 0.88, s * 0.3], [-0.62, 0.02, s * 0.36]], 0.11, 0.05, 0)); for (const x of [0.12, 0.3]) c.bars([[x, 0.3, s * 0.12], [x + 0.06, 0.24, s * 0.3], [x + 0.08, 0.02, s * 0.34]], 0.05, 0.04, 2, { k: 1 }); } }); c.as('head', () => { c.put('ball', [0.42, 0.52, 0.18], [0.4, 0.4, 0.36], 0); c.at([0.42, 0, 0], [0, 0, 0], 1, () => ears(c, 'feelers', 0.18, 0.2, () => 0.7, 1.4)); c.look([0.42, 0.54, 0.35], 0.21, { eyes: 'big' }); }); c.mark('top', [0.42, 0.72, 0.16], 0.3); }, [['night', 'note', undefined, 78], ['slap', 'hop'], ['near', 'sway', 'head']]);
beast('dragonfly, mosquito', '#2f8a94, #7fc4c9, #1f4a5c', 0.08, { ear: 'feelers', wings: 'bug', eyes: 'big' }, (c) => { c.at([0, 0.74, 0], [0, -30, 8], 1, () => { c.put('ball', [0.12, 0, 0], [0.34, 0.26, 0.26], 0); for (let i = 0; i < 5; i++) c.put('ball', [-0.12 - i * 0.16, -0.01 * i, 0], [0.21, 0.13 - i * 0.008, 0.13 - i * 0.008], i % 2 ? 0 : 1); c.as('wings', () => { for (const s of [-1, 1]) for (const [x, a] of [[0.18, 14], [0.02, -16]] as const) c.put('leaf', [x + a * 0.006, 0.36, s * 0.3], [0.26, 0.9, 0.05], 'clay #cfe9ea', { r: [s * 40, 0, -a * 1.4] }); }); }); c.as('head', () => { c.put('ball', [0.3, 0.8, 0.18], [0.32, 0.3, 0.3], 0); c.look([0.3, 0.82, 0.31], 0.19, { eyes: 'big' }); }); c.as(STAND, () => c.bars([[0.06, 0.03, 0], [0.12, 0.36, 0.02], [0.08, 0.66, 0.02]], 0.05, 0.035, `leaf ${LEAF}`).put('ball', [0.06, 0.03, 0], [0.4, 0.1, 0.36], 'moss #6d9a3a')); }, [['always', 'sway', 'wings', 0.9], ['near', 'hop']]);
beast('ant, termite, louse', '#8a4a2c, #6b3520, #3a2218', 0.01, { ear: 'feelers', eyes: 'big' }, (c) => { c.at([0, 0, 0], [0, -26, 0], 1, () => { c.put('ball', [-0.42, 0.36, 0], [0.56, 0.44, 0.44], 0).put('ball', [0, 0.32, 0], [0.34, 0.27, 0.27], 0); for (const s of [-1, 1]) for (const [x, o] of [[0.1, 0.2], [0, 0], [-0.1, -0.2]] as const) c.bars([[x, 0.32, s * 0.1], [x + o * 0.7, 0.46, s * 0.3], [x + o * 1.3, 0.02, s * 0.44]], 0.06, 0.045, 2); }); c.as('head', () => { c.put('ball', [0.36, 0.44, 0.18], [0.44, 0.42, 0.4], 0); c.at([0.36, 0, 0], [0, 0, 0], 1, () => ears(c, 'feelers', 0.18, 0.21, () => 0.63)); c.look([0.36, 0.46, 0.37], 0.22, { eyes: 'big' }); }); c.mark('top', [-0.2, 0.56, 0], 0.5); }, [['near', 'sway', 'head'], ['wave', 'hop']]);
beast('seahorse, sea horse', '#e0a03f, #f3d99a, #b8703a', 0.2, { eyes: 'big' }, (c) => { c.as('body', () => c.bars([[0.02, 0.3, 0], [0.12, 0.52, 0], [0.04, 0.78, 0], [0.0, 0.98, 0]], 0.24, 0.24, 0).bars([[0.02, 0.3, 0], [0.1, 0.12, 0], [0.26, 0.12, 0], [0.24, 0.26, 0]], 0.17, 0.08, 0)); c.put('ball', [0.1, 0.56, 0], [0.36, 0.42, 0.32], 0).put('ball', [0.12, 0.54, 0.09], [0.24, 0.34, 0.2], 1); c.as('head', () => { c.put('ball', [0.02, 1.08, 0.02], [0.34, 0.32, 0.32], 0).bar([0.1, 1.05, 0.08], [0.36, 0.98, 0.18], 0.12, 0); for (const [x, y] of [[-0.03, 1.27], [-0.12, 1.2], [-0.17, 1.08]] as const) c.put('cone', [x, y, 0], [0.09, 0.15, 0.09], 2, { r: [0, 0, (0.02 - x) * 280] }); c.look([0.05, 1.12, 0.17], 0.17, { eyes: 'big', gap: 0, mouth: false }); }); c.as('wings', () => c.put('leaf', [-0.14, 0.62, 0], [0.24, 0.32, 0.05], 2, { r: [0, 0, 78] })); c.as(STAND, () => c.bar([0.12, 0.02, -0.06], [0.1, 0.4, -0.06], 0.04, `brass ${BRASS}`).put('rod', [0.12, 0.03, 0], [0.36, 0.06, 0.34], `wood ${OAK}`)); }, [['always', 'sway', 'wings', 0.7], ['wave', 'hop']]);

/* ---------- the shelf: people of a sort ---------- */

const folk = (words: string, coat: string, real: number, plan: (c: Clay) => void, acts: Act[] = [['near', 'sway', 'head'], ['wave', 'hop']], more: Partial<Noun> = {}) => noun(words, coat, real, 'folk', plan, { acts, ...more });
interface Dress { hat?: 'point' | 'wide' | 'crown' | 'none'; beard?: Look; apron?: Look; hair?: Look }
/** A small round person: a coat, a big nose and something on its head. */
function person(c: Clay, o: Dress = {}): void {
  c.put('cone', [0, 0.36, 0], [0.72, 1.0, 0.62], 0).two('egg', [0.27, 0.42, 0.06], [0.16, 0.42, 0.18], 0, { r: [0, 0, 26] }).two('ball', [0.36, 0.24, 0.1], [0.15, 0.15, 0.15], '#e6b48c').two('ball', [0.15, 0.03, 0.22], [0.22, 0.13, 0.32], `clay ${DARK}`);
  if (o.apron !== undefined) c.put('ball', [0, 0.28, 0.17], [0.42, 0.5, 0.22], o.apron);
  c.as('head', () => {
    c.put('ball', [0, 0.78, 0.03], [0.46, 0.42, 0.42], '#e6b48c').put('ball', [0, 0.75, 0.26], [0.14, 0.13, 0.14], '#dc9676');
    if (o.beard !== undefined) c.put('drop', [0, 0.55, 0.16], [0.44, 0.56, 0.24], o.beard, { r: [172, 0, 0] }).two('ball', [0.08, 0.68, 0.24], [0.19, 0.1, 0.12], o.beard);
    if (o.hair !== undefined) c.put('ball', [0, 0.84, -0.05], [0.54, 0.44, 0.42], o.hair);
    if (o.hat === 'point') c.put('cone', [0.02, 1.16, 0], [0.5, 0.74, 0.48], 1, { r: [0, 0, -6] }).put('ring', [0, 0.92, 0.01], [0.52, 0.12, 0.5], 1);
    if (o.hat === 'wide') c.put('rod', [0, 0.95, 0], [0.92, 0.05, 0.88], 1).put('cone', [0.03, 1.24, 0], [0.48, 0.68, 0.46], 1, { r: [0, 0, -10] }).put('ring', [0.01, 1.0, 0], [0.48, 0.09, 0.46], 2);
    if (o.hat === 'crown') { c.put('cup', [0, 1.02, 0], [0.42, 0.16, 0.4], `brass ${GOLD}`); c.around(6, (a) => c.put('cone', [Math.cos(a) * 0.18, 1.14, Math.sin(a) * 0.17], [0.09, 0.14, 0.09], `brass ${GOLD}`, { k: 1 })); }
    c.look([0, 0.81, 0.225], 0.2, { mouth: o.beard === undefined, lid: '#dba67c' });
  });
  c.mark('top', [0, 0.98, 0], 0.4).mark('hold', [0, 0.32, 0.36], 0.4);
}
folk('gnome, dwarf, garden gnome, pixie, elf', 'cloth #3f6d9e, cloth #c0452f, cloth #f3ead6', 0.4, (c) => person(c, { hat: 'point', beard: 2 }), undefined, { paint: 0 });
folk('wizard, witch, sorcerer, mage', 'cloth #4a4583, cloth #4a4583, cloth #f3ead6', 1.6, (c) => { person(c, { hat: 'wide', beard: 2 }); c.bar([0.42, 0.02, 0.16], [0.42, 0.98, 0.16], 0.06, `wood ${OAK}`).put('ball', [0.42, 1.05, 0.16], [0.17, 0.17, 0.17], 'glow #9fe0ff'); }, [['wave', 'glow'], ['near', 'sway', 'head']]);
folk('king, queen, prince, princess', `cloth #8a2f4a, fur #f3ead6, brass ${GOLD}`, 1.7, (c) => { person(c, { hat: 'crown', beard: 1 }); c.put('ring', [0, 0.57, 0], [0.5, 0.15, 0.46], 1); });
const hatted = (c: Clay, hat: string) => { const h = sculpt(NOUNS.get(hat)!, c.r, 1); h.skin = c.skin; wear(c, h); };
folk('knight, guard, soldier, sentry, watchman', 'brass #8f9aa0, cloth #a8324a, wood #9a6438', 1.7, (c) => { person(c, { apron: 1 }); hatted(c, 'helmet'); c.bar([0.42, 0.02, 0.14], [0.42, 1.24, 0.14], 0.05, 2).put('cone', [0.42, 1.32, 0.14], [0.13, 0.24, 0.07], 'brass #c8d0cf'); }, [['near', 'sway'], ['slap', 'note', undefined, 69]]);
folk('pirate, captain, sailor', 'cloth #7a2f3a, cloth #33313a, fur #3a2620', 1.7, (c) => { person(c, { beard: 2 }); hatted(c, 'pirate hat'); }, [['near', 'sway', 'head'], ['slap', 'hop']]);
folk('chef, cook, baker, butcher', 'cloth #f0ebe0, cloth #c0452f, fur #6b4326', 1.7, (c) => { person(c, { apron: 1 }); hatted(c, 'chef hat'); }, [['near', 'sway', 'head'], ['wave', 'hop']]);
folk('robot, android, automaton', `brass #8fa3a8, ${RED}, glow #7fe0d0`, 1.2, (c) => {
  c.put('block', [0, 0.45, 0], [0.56, 0.5, 0.42], 0).put('block', [0, 0.47, 0.215], [0.3, 0.22, 0.03], CREAM).put('ball', [-0.07, 0.49, 0.235], [0.07, 0.07, 0.04], 1).put('ball', [0.06, 0.49, 0.235], [0.07, 0.07, 0.04], GOLD).put('rod', [0, 0.73, 0], [0.16, 0.08, 0.16], IRON);
  c.two('rod', [0.15, 0.12, 0], [0.12, 0.2, 0.12], IRON).two('block', [0.15, 0.045, 0.04], [0.21, 0.09, 0.3], 1);
  c.as('arms', () => { for (const s of [-1, 1]) c.bars([[s * 0.3, 0.6, 0], [s * 0.45, 0.42, 0.04], [s * 0.42, 0.26, 0.14]], 0.09, 0.09, IRON).put('ball', [s * 0.42, 0.22, 0.16], [0.17, 0.16, 0.17], 1); });
  c.as('head', () => { c.put('block', [0, 0.96, 0], [0.56, 0.4, 0.44], 0).two('rod', [0.3, 0.96, 0], [0.08, 0.17, 0.17], 1).bar([0, 1.15, 0], [0, 1.32, 0], 0.035, IRON).put('ball', [0, 1.35, 0], [0.12, 0.12, 0.12], 2); c.look([0, 0.99, 0.2], 0.26, { eyes: 'glow', mouth: false, gap: 0.5 }); c.put('block', [0, 0.86, 0.22], [0.24, 0.05, 0.03], '#33211a'); });
  c.mark('top', [0, 1.16, 0], 0.5).mark('hold', [0, 0.3, 0.36], 0.4);
}, [['near', 'sway', 'head'], ['wave', 'sway', 'arms'], ['slap', 'hop']], { lend: (c) => { const f = findFace(c); f.eyes = 'glow'; f.drawn = true; f.mouth = false; const b = c.box(), y = c.above(0, 0); c.bar([0, y - 0.02, 0], [0, y + (b.max[1] - b.min[1]) * 0.16, 0], 0.035, IRON).put('ball', [0, y + (b.max[1] - b.min[1]) * 0.18, 0], [0.12, 0.12, 0.12], 'glow #7fe0d0'); FEATURES.arms(c, 2); } });
folk('snowman, snow man', `clay #f0f2f0, cloth #c0452f, #d9772e`, 1.4, (c) => { c.put('ball', [0, 0.3, 0], [0.74, 0.64, 0.7], 0).put('ball', [0, 0.73, 0], [0.54, 0.48, 0.5], 0); for (const y of [0.64, 0.78]) c.put('ball', [0, y, 0.24], [0.06, 0.06, 0.05], EYE); c.put('ring', [0, 0.95, 0], [0.42, 0.13, 0.4], 1).put('cloth', [0.15, 0.78, 0.25], [0.13, 0.34, 0.06], 1, { r: [0, 0, 8] }); for (const s of [-1, 1]) c.bars([[s * 0.24, 0.8, 0], [s * 0.48, 0.94, 0.04], [s * 0.6, 1.12, 0.04]], 0.045, 0.03, `bark ${DARK}`).bar([s * 0.48, 0.94, 0.04], [s * 0.64, 0.95, 0.04], 0.03, `bark ${DARK}`, { k: 1 }); c.as('head', () => { c.put('ball', [0, 1.14, 0], [0.42, 0.4, 0.4], 0).put('cone', [0, 1.12, 0.28], [0.08, 0.26, 0.08], 2, { r: [92, 0, 0] }).put('rod', [0, 1.32, 0], [0.5, 0.045, 0.48], '#33302f').put('rod', [0, 1.45, 0], [0.32, 0.26, 0.31], '#33302f').put('rod', [0, 1.37, 0], [0.335, 0.06, 0.325], 1); c.look([0, 1.17, 0.19], 0.18); }); c.mark('top', [0, 1.58, 0], 0.3); }, [['wave', 'hop'], ['near', 'sway', 'head']]);
folk('ghost, spook, phantom, spirit', 'cloth #eef0ea, #e89a94, #eef0ea', 1, (c) => { c.put('egg', [0, 0.66, 0], [0.62, 0.78, 0.54], 0).put('rod', [0, 0.42, 0], [0.6, 0.44, 0.52], 0); c.around(7, (a) => c.put('ball', [Math.cos(a) * 0.23, 0.19, Math.sin(a) * 0.19], [0.24, 0.22, 0.22], 0)); c.as('arms', () => c.two('egg', [0.34, 0.6, 0.12], [0.18, 0.32, 0.18], 0, { r: [-30, 0, 44] })); c.look([0, 0.74, 0.25], 0.26, { eyes: 'bead', gap: 0.42 }); c.mark('top', [0, 1.04, 0], 0.4); }, [['night', 'glow'], ['near', 'hop']]);
folk('monster, creature, beast, troll, yeti, bigfoot', 'fur #6f8fb0, #e8cf9f, #c46a7c', 1.5, (c) => { const horned = c.r() < 0.6; c.put('egg', [0, 0.5, 0], [0.86, 0.96, 0.66], 0).put('ball', [0, 0.36, 0.17], [0.54, 0.56, 0.38], 1).two('egg', [0.44, 0.44, 0.06], [0.2, 0.56, 0.24], 0, { r: [0, 0, 20] }).two('ball', [0.22, 0.06, 0.16], [0.32, 0.16, 0.36], 0); if (horned) horns(c, 'spike', 0, 0.36, (x) => 0.94 - x * x); else ears(c, 'round', 0, 0.36, () => 0.9); c.look([0, 0.74, 0.31], 0.3, { eyes: 'big' }); c.two('cone', [0.09, 0.56, 0.35], [0.07, 0.11, 0.05], CREAM); c.mark('top', [0, 0.97, 0], 0.5).mark('hold', [0, 0.3, 0.42], 0.4); }, [['slap', 'hop'], ['near', 'sway']], { paint: 0 });
folk('scarecrow', `cloth #8a6a3c, cloth ${RED}, cloth #e6d0a0`, 1.7, (c) => { c.bar([0, 0, 0], [0, 1.1, 0], 0.07, `wood ${OAK}`).bar([-0.62, 0.78, 0], [0.62, 0.78, 0], 0.07, `wood ${OAK}`).put('cone', [0, 0.62, 0], [0.62, 0.78, 0.36], 1).two('rod', [0.34, 0.77, 0], [0.4, 0.17, 0.17], 1); for (const s of [-1, 1]) for (const a of [-24, 0, 24]) c.bar([s * 0.54, 0.77, 0], [s * 0.74, 0.77 + a * 0.004, 0.02], 0.03, `cloth ${STRAW}`, { k: 1 }); c.as('head', () => { c.put('ball', [0, 1.15, 0], [0.36, 0.38, 0.34], 2).put('rod', [0, 1.3, 0], [0.7, 0.045, 0.66], `cloth ${STRAW}`).put('cone', [0.02, 1.45, 0], [0.38, 0.38, 0.36], `cloth ${STRAW}`, { r: [0, 0, -8] }); c.look([0, 1.15, 0.165], 0.17); }); c.mark('top', [0, 1.5, 0], 0.3); }, [['always', 'sway', 'head', 0.3], ['near', 'sway']]);
folk('doll, puppet, rag doll, marionette', `cloth #c46a7c, cloth #e9c37e, cloth #f0d4b4`, 0.4, (c) => { c.put('cone', [0, 0.4, 0], [0.62, 0.64, 0.44], 0).two('rod', [0.13, 0.12, 0.04], [0.12, 0.24, 0.12], 2).two('ball', [0.13, 0.03, 0.09], [0.16, 0.1, 0.22], `clay ${DARK}`).two('egg', [0.26, 0.48, 0.04], [0.12, 0.34, 0.12], 2, { r: [0, 0, 32] }); c.as('head', () => { c.put('ball', [0, 0.86, 0], [0.46, 0.44, 0.42], 2).put('ball', [0, 0.95, -0.05], [0.52, 0.38, 0.42], 1).two('ball', [0.29, 0.82, -0.04], [0.2, 0.3, 0.2], 1).two('ball', [0.29, 0.99, 0.0], [0.13, 0.1, 0.1], RED); c.look([0, 0.84, 0.2], 0.2); }); c.mark('top', [0, 1.12, 0], 0.34); }, undefined, { paint: 0 });
folk('fairy, angel', 'cloth #e8b7c8, #f0d4b4, glow #ffe6a0', 0.3, (c) => { person(c, { hat: 'none', hair: `fur ${GOLD}` }); wings(c, 'bug', 0.12, 0.6, -0.16, 0.62); c.put('ring', [0, 1.14, 0], [0.36, 0.05, 0.36], 2); }, [['night', 'glow'], ['always', 'sway', 'wings', 0.7]]);
folk('thing, something, somebody, someone, blob, lump, critter, friend, pet, statue', 'clay #c98f5c, #f0dcb4, #7d9b3f', 0.6, (c) => { c.put('egg', [0, 0.42, 0], [0.78, 0.84, 0.66], 0).put('ball', [c.about(0.12, 0.9), 0.82, 0], [0.34, 0.3, 0.32], 0).two('ball', [0.2, 0.05, 0.18], [0.26, 0.14, 0.3], 0).two('egg', [0.4, 0.36, 0.08], [0.15, 0.34, 0.17], 0, { r: [0, 0, 28] }); c.put('leaf', [0.06, 1.12, 0], [0.2, 0.36, 0.05], 2, { r: [0, 0, -18] }); c.look([0, 0.54, 0.31], 0.26, { eyes: 'big' }); c.mark('top', [0, 0.95, 0], 0.4).mark('hold', [0, 0.26, 0.4], 0.36); }, undefined, { paint: 0 });

/* ---------- the shelf: pots, seats and boxes ---------- */

const box = (words: string, coat: string, real: number, plan: (c: Clay) => void, more: Partial<Noun> = {}) => noun(words, coat, real, 'box', plan, { paint: 0, ...more });

box('teapot, tea pot', '#3f7f8c, #efe2c4, #c0452f', 0.25, (c) => {
  c.put('ball', [0, 0.37, 0], [0.84, 0.66, 0.78], 0).put('rod', [0, 0.05, 0], [0.44, 0.1, 0.42], 0).put('ring', [0, 0.37, 0], [0.86, 0.09, 0.8], 1, { k: 1 });
  c.bars([[0.34, 0.26, 0.04], [0.56, 0.38, 0.04], [0.68, 0.6, 0.04]], 0.2, 0.13, 0).put('ring', [-0.47, 0.4, 0], [0.4, 0.46, 0.1], 0);
  c.as('lid', () => c.put('ball', [0, 0.66, 0], [0.46, 0.19, 0.44], 1).put('ball', [0, 0.79, 0], [0.14, 0.14, 0.14], 2));
  c.look([0, 0.42, 0.38], 0.24, { eyes: 'big', drawn: false }).mark('spout', [0.71, 0.68, 0.04], 0.2).mark('top', [0, 0.76, 0], 0.42).mark('inside', [0, 0.62, 0], 0.4);
}, { acts: [['wave', 'puff', 'lid'], ['slap', 'open', 'lid']], holds: true });
box('kettle', `brass #b8683f, brass ${BRASS}, #33302f`, 0.3, (c) => { c.put('ball', [0, 0.34, 0], [0.86, 0.6, 0.8], 0).put('rod', [0, 0.08, 0], [0.76, 0.16, 0.7], 0).bars([[0.34, 0.3, 0.04], [0.56, 0.4, 0.04], [0.68, 0.56, 0.04]], 0.18, 0.11, 0).put('ring', [0, 0.72, 0], [0.66, 0.62, 0.075], 2); c.as('lid', () => c.put('ball', [0, 0.62, 0], [0.42, 0.14, 0.4], 0).put('ball', [0, 0.72, 0], [0.12, 0.12, 0.12], 2)); c.look([0, 0.38, 0.39], 0.22, { eyes: 'big', drawn: false }).mark('spout', [0.71, 0.62, 0.04], 0.2).mark('top', [0, 1.02, 0], 0.3).mark('inside', [0, 0.6, 0], 0.4); }, { acts: [['wave', 'puff', 'lid'], ['wave', 'note', undefined, 78]], paint: undefined, holds: true });
box('cup, mug, teacup, tea cup, coffee cup, beaker', '#c9593f, #efe2c4, #6b3a22', 0.12, (c) => { c.put('cup', [0, 0.38, 0], [0.72, 0.7, 0.72], 0).put('ring', [0.42, 0.42, 0], [0.38, 0.42, 0.1], 0).put('ring', [0, 0.52, 0], [0.73, 0.07, 0.73], 1, { k: 1 }).put('rod', [0, 0.6, 0], [0.62, 0.06, 0.62], '#7a4526').put('rod', [0, 0.02, 0], [0.86, 0.05, 0.86], 1, { k: 1 }); c.look([-0.02, 0.36, 0.33], 0.2, { eyes: 'big', drawn: false }).mark('inside', [0, 0.62, 0], 0.56).mark('top', [0, 0.72, 0], 0.62); }, { acts: [['wave', 'puff'], ['slap', 'hop']], holds: true });
box('jug, pitcher, ewer', '#d9a45a, #7a4a30, #efe2c4', 0.3, (c) => { c.put('egg', [0, 0.36, 0], [0.66, 0.72, 0.62], 0).put('cup', [0, 0.78, 0], [0.44, 0.36, 0.42], 0).put('cone', [0.24, 0.9, 0], [0.18, 0.2, 0.2], 0, { r: [0, 0, -58] }).put('ring', [-0.34, 0.62, 0], [0.36, 0.52, 0.1], 1).put('ring', [0, 0.36, 0], [0.68, 0.09, 0.64], 1, { k: 1 }); c.look([0, 0.42, 0.3], 0.22, { eyes: 'big', drawn: false }).mark('inside', [0, 0.92, 0], 0.36).mark('spout', [0.34, 0.96, 0], 0.2); }, { acts: [['wave', 'spit'], ['near', 'sway']], holds: true });
box('vase, urn', '#4d6f9e, #efe2c4, #c0452f', 0.5, (c) => { c.put('egg', [0, 0.38, 0], [0.62, 0.74, 0.6], 0).put('rod', [0, 0.76, 0], [0.26, 0.2, 0.26], 0).put('cup', [0, 0.92, 0], [0.4, 0.16, 0.4], 0).put('ring', [0, 0.52, 0], [0.61, 0.07, 0.59], 1, { k: 1 }).put('ring', [0, 0.3, 0], [0.62, 0.07, 0.6], 1, { k: 1 }).put('rod', [0, 0.03, 0], [0.38, 0.07, 0.38], 0); c.look([0, 0.42, 0.29], 0.2, { eyes: 'big', drawn: false }).mark('inside', [0, 0.95, 0], 0.32); }, { acts: [['near', 'sway'], ['wave', 'note', undefined, 62]], holds: true });
box('jar, honey pot, honeypot, jam jar, cookie jar', '#d9943a, #efe2c4, #8a4b32', 0.2, (c) => { c.put('egg', [0, 0.36, 0], [0.76, 0.74, 0.72], 0).put('rod', [0, 0.68, 0], [0.56, 0.12, 0.54], 0).put('ball', [0, 0.38, 0.27], [0.46, 0.28, 0.2], 1, { k: 1 }); c.as('lid', () => c.put('cloth', [0, 0.77, 0], [0.76, 0.14, 0.74], 1).put('ring', [0, 0.72, 0], [0.6, 0.06, 0.58], 2)); c.look([0, 0.42, 0.36], 0.24, { eyes: 'big', drawn: false }).mark('inside', [0, 0.76, 0], 0.5); }, { acts: [['near', 'open', 'lid'], ['slap', 'hop']], holds: true });
box('bottle, flask, potion', '#4f8a6c, #efe2c4, #b57a42', 0.3, (c) => { c.put('rod', [0, 0.34, 0], [0.5, 0.66, 0.48], 0).put('ball', [0, 0.66, 0], [0.5, 0.34, 0.48], 0).put('rod', [0, 0.88, 0], [0.18, 0.32, 0.18], 0).put('ring', [0, 1.0, 0], [0.24, 0.07, 0.24], 0).put('rod', [0, 1.1, 0], [0.14, 0.16, 0.14], `bark ${PALE}`).put('block', [0, 0.36, 0.225], [0.34, 0.3, 0.05], 1); c.look([0, 0.4, 0.25], 0.15, { eyes: 'big', drawn: false }).mark('spout', [0, 1.16, 0], 0.1); }, { acts: [['wave', 'note', undefined, 57], ['slap', 'spit']], holds: true });
box('barrel, cask, keg', `wood ${OAK}, brass #6b7074, wood ${DARK}`, 0.9, (c) => { c.put('rod', [0, 0.45, 0], [0.62, 0.88, 0.62], 0).put('ball', [0, 0.45, 0], [0.74, 1.12, 0.74], 0, { k: 0 }).put('rod', [0, 0.93, 0], [0.56, 0.06, 0.56], 2); c.bits[1].z = [0.76, 0.98, 0.76]; for (const y of [0.16, 0.74]) c.put('ring', [0, y, 0], [0.7, 0.08, 0.7], 1); c.put('ring', [0, 0.45, 0], [0.79, 0.07, 0.79], 1, { k: 1 }).bar([0, 0.24, 0.34], [0, 0.24, 0.5], 0.07, `brass ${BRASS}`); c.look([0, 0.56, 0.37], 0.24, { eyes: 'big', drawn: false }).mark('inside', [0, 0.95, 0], 0.52).mark('top', [0, 0.96, 0], 0.6).mark('spout', [0, 0.24, 0.52], 0.1); }, { acts: [['slap', 'note', undefined, 45], ['wave', 'hop']], paint: undefined, holds: true });
box('bucket, pail', `wood ${OAK}, brass #7d8387, #cfd6d4`, 0.35, (c) => { c.put('cup', [0, 0.36, 0], [0.76, 0.72, 0.76], 0); for (const [y, s] of [[0.16, 0.62], [0.56, 0.74]] as const) c.put('ring', [0, y, 0], [s, 0.06, s], 1); c.as('handle', () => c.put('ring', [0, 0.72, 0], [0.76, 0.78, 0.05], 1)); c.put('rod', [0, 0.6, 0], [0.64, 0.05, 0.64], WATER, { l: 'fill' }); c.look([0, 0.36, 0.34], 0.2, { eyes: 'big', drawn: false }).mark('inside', [0, 0.64, 0], 0.56); }, { acts: [['wave', 'spit'], ['near', 'sway', 'handle']], paint: undefined, holds: true });
box('bathtub, bath, tub, bath tub', `#eef0ea, brass ${GOLD}, #cfe6e4`, 0.7, (c) => { c.at([0, 0, 0], [0, -16, 0], 1, () => { c.put('cup', [0, 0.42, 0], [1.24, 0.56, 0.72], 0).put('ring', [0, 0.67, 0], [1.32, 0.1, 0.8], 0).put('rod', [0, 0.6, 0], [1.08, 0.05, 0.6], WATER, { l: 'fill' }); for (const z of [0.2, -0.2]) c.two('ball', [0.36, 0.09, z], [0.15, 0.18, 0.17], 1); c.bars([[-0.62, 0.66, 0], [-0.62, 0.9, 0], [-0.46, 0.92, 0], [-0.44, 0.82, 0]], 0.07, 0.07, 1); for (const [x, z, s] of [[-0.24, 0.14, 0.17], [-0.1, 0.2, 0.13], [0.3, 0.18, 0.15], [0.4, 0.04, 0.12]] as const) c.put('ball', [x, 0.66, z], [s, s, s], '#f4f6f3', { l: 'fill' }); c.look([0, 0.42, 0.34], 0.2, { eyes: 'big', drawn: false }).mark('inside', [0.04, 0.64, 0], 0.62).mark('top', [0, 0.72, 0], 0.7); }); }, { acts: [['wave', 'spit'], ['near', 'hop']], holds: true });
box('bowl, dish, basin', '#c9793e, #efe2c4, #7a4a30', 0.15, (c) => { c.put('cup', [0, 0.24, 0], [0.96, 0.46, 0.96], 0).put('rod', [0, 0.03, 0], [0.44, 0.08, 0.44], 0).put('ring', [0, 0.34, 0], [0.94, 0.06, 0.94], 1, { k: 1 }); c.look([0, 0.24, 0.42], 0.18, { eyes: 'big', drawn: false }).mark('inside', [0, 0.4, 0], 0.74); }, { acts: [['wave', 'note', undefined, 69], ['near', 'sway']], holds: true });
box('basket, hamper, picnic basket', 'cloth #c9964f, cloth #a8743a, cloth #c0452f', 0.4, (c) => { c.put('cup', [0, 0.28, 0], [0.92, 0.54, 0.74], 0).put('ring', [0, 0.53, 0], [0.96, 0.1, 0.78], 1).put('ring', [0, 0.28, 0], [0.86, 0.07, 0.69], 1, { k: 1 }).put('ring', [0, 0.06, 0], [0.68, 0.09, 0.56], 1, { k: 1 }); c.as('handle', () => c.put('ring', [0, 0.54, 0], [0.86, 0.94, 0.08], 1)); c.look([0, 0.3, 0.34], 0.18, { eyes: 'big', drawn: false }).mark('inside', [0, 0.5, 0], 0.64); }, { acts: [['near', 'sway'], ['slap', 'hop']], paint: undefined, holds: true });
box('cauldron, pot, cooking pot, stew pot', `brass #3d4246, ${BRASS}, glow #a8e05a`, 0.6, (c) => { c.put('ball', [0, 0.42, 0], [0.92, 0.72, 0.9], 0).put('ring', [0, 0.74, 0], [0.76, 0.11, 0.74], 0).put('ball', [0, 0.73, 0], [0.6, 0.12, 0.58], 2); for (const a of [0.5, 2.6, 4.7]) c.bar([Math.cos(a) * 0.26, 0.16, Math.sin(a) * 0.26], [Math.cos(a) * 0.36, 0, Math.sin(a) * 0.36], 0.09, 0); for (const [x, z, s] of [[-0.12, 0.08, 0.17], [0.14, -0.02, 0.13], [0.02, 0.16, 0.1]] as const) c.put('ball', [x, 0.8, z], [s, s, s], 2, { k: 1 }); c.two('ring', [0.47, 0.6, 0], [0.18, 0.2, 0.06], 0); c.look([0, 0.44, 0.44], 0.25, { eyes: 'big', drawn: false }).mark('inside', [0, 0.78, 0], 0.54).mark('top', [0, 0.8, 0], 0.6); }, { acts: [['wave', 'puff'], ['night', 'glow']], paint: undefined, holds: true });
box('flowerpot, flower pot, plant pot, planter', '#c46a42, #8a4b32, leaf #5f9238', 0.3, (c) => { c.put('cup', [0, 0.26, 0], [0.62, 0.5, 0.62], 0).put('ring', [0, 0.46, 0], [0.68, 0.13, 0.68], 0).put('rod', [0, 0.42, 0], [0.52, 0.08, 0.52], '#4a3226'); c.as('fill', () => { for (const [a, l] of [[-34, 0.52], [0, 0.66], [34, 0.5]] as const) c.put('leaf', [Math.sin((a * Math.PI) / 180) * l * 0.5, 0.46 + Math.cos((a * Math.PI) / 180) * l * 0.5, 0.02], [0.2, l, 0.07], 2, { r: [0, 0, -a] }); }); c.look([0, 0.26, 0.29], 0.17, { eyes: 'big', drawn: false }).mark('inside', [0, 0.46, 0], 0.5); }, { acts: [['near', 'sway', 'fill'], ['slap', 'hop']], holds: true });

box('chair, armless chair', `wood ${OAK}, cloth #c0452f, wood ${PALE}`, 0.9, (c) => { c.at([0, 0, 0], [0, -24, 0], 1, () => { for (const z of [0.23, -0.23]) c.two('rod', [0.25, 0.22, z], [0.08, 0.44, 0.08], 0, { l: 'legs' }); c.put('block', [0, 0.47, 0], [0.62, 0.09, 0.6], 0).put('ball', [0, 0.54, 0.01], [0.54, 0.13, 0.52], 1).two('rod', [0.25, 0.82, -0.25], [0.08, 0.72, 0.08], 0, { r: [-6, 0, 0] }); for (const y of [0.76, 0.93, 1.1]) c.put('block', [0, y, -0.25 - (y - 0.8) * 0.1], [0.5, 0.1, 0.05], 2, { r: [-6, 0, 0] }); c.two('ball', [0.25, 1.2, -0.29], [0.12, 0.12, 0.12], 2, { k: 1 }); c.look([0, 0.94, -0.22], 0.2, { eyes: 'big', drawn: false }).mark('top', [0, 0.6, 0.04], 0.5).mark('inside', [0, 0.6, 0.02], 0.5); }); }, { acts: [['touch', 'note', undefined, 50], ['wave', 'hop']], paint: 1 });
box('armchair, sofa, couch, settee', `cloth #7c4a78, cloth #c99a5a, wood ${DARK}`, 0.9, (c) => { c.at([0, 0, 0], [0, -18, 0], 1, () => { c.two('rod', [0.36, 0.06, 0.26], [0.09, 0.13, 0.09], 2, { l: 'legs' }).two('rod', [0.36, 0.06, -0.24], [0.09, 0.13, 0.09], 2, { l: 'legs' }).put('block', [0, 0.27, 0], [0.86, 0.3, 0.68], 0).put('ball', [0, 0.48, 0.05], [0.6, 0.2, 0.6], 1).put('ball', [0, 0.72, -0.26], [0.88, 0.86, 0.3], 0).two('ball', [0.42, 0.48, 0.03], [0.25, 0.32, 0.72], 0).put('ball', [0.08, 0.68, -0.04], [0.32, 0.3, 0.15], 1, { r: [-14, 0, 14], k: 1 }); c.look([0, 0.88, -0.11], 0.24, { eyes: 'big', drawn: false }).mark('top', [0, 0.57, 0.08], 0.5).mark('inside', [0, 0.57, 0.08], 0.5); }); }, { acts: [['touch', 'puff'], ['wave', 'hop']] });
box('throne', `wood #6b3a52, cloth #b3324a, brass ${GOLD}`, 1.6, (c) => { c.put('block', [0, 0.06, 0.04], [1.0, 0.12, 0.8], `stone ${STONE}`).put('block', [0, 0.32, 0], [0.7, 0.4, 0.56], 0).put('ball', [0, 0.54, 0.03], [0.58, 0.14, 0.5], 1).put('block', [0, 0.96, -0.24], [0.68, 1.0, 0.12], 0).put('ball', [0, 0.92, -0.18], [0.5, 0.76, 0.12], 1).two('block', [0.36, 0.64, 0.02], [0.1, 0.09, 0.52], 0).two('ball', [0.36, 0.66, 0.28], [0.15, 0.15, 0.15], 2).two('cone', [0.32, 1.58, -0.24], [0.14, 0.3, 0.14], 2).put('star', [0, 1.6, -0.24], [0.34, 0.34, 0.1], 2); c.look([0, 1.0, -0.12], 0.2, { eyes: 'big', drawn: false }).mark('top', [0, 0.62, 0.06], 0.5).mark('inside', [0, 0.62, 0.06], 0.5); }, { acts: [['touch', 'note', undefined, 62], ['near', 'glow']], paint: 1 });
box('stool, tuffet, footstool, milking stool', `wood ${OAK}, cloth #3f7a55, wood ${PALE}`, 0.45, (c) => { c.around(3, (a) => c.bar([Math.cos(a) * 0.2, 0.52, Math.sin(a) * 0.2], [Math.cos(a) * 0.36, 0, Math.sin(a) * 0.36], 0.09, 0, { l: 'legs' }), 0.5).put('rod', [0, 0.56, 0], [0.78, 0.12, 0.78], 0).put('ball', [0, 0.64, 0], [0.68, 0.16, 0.68], 1); c.look([0, 0.56, 0.4], 0.16, { eyes: 'big', drawn: false }).mark('top', [0, 0.71, 0], 0.62); }, { acts: [['touch', 'note', undefined, 54], ['wave', 'hop']], paint: 1 });
box('bench, pew, park bench, seat', `wood ${OAK}, wood ${PALE}, stone ${STONE}`, 0.8, (c) => { c.at([0, 0, 0], [0, -16, 0], 1, () => { c.two('block', [0.48, 0.2, 0], [0.13, 0.4, 0.42], 2, { l: 'legs' }); for (const z of [-0.14, 0.02, 0.18]) c.put('block', [0, 0.44, z], [1.28, 0.08, 0.145], 0); c.two('block', [0.48, 0.66, -0.24], [0.08, 0.5, 0.07], 0, { r: [-10, 0, 0] }); for (const y of [0.66, 0.84]) c.put('block', [0, y, -0.22 - (y - 0.6) * 0.16], [1.28, 0.13, 0.055], 1, { r: [-10, 0, 0] }); c.mark('top', [0, 0.49, 0.03], 0.9).mark('inside', [0, 0.49, 0.03], 0.9); }); }, { acts: [['touch', 'note', undefined, 50], ['wave', 'hop']], paint: undefined });
box('table, desk, picnic table', `wood ${OAK}, cloth #c0452f, wood ${PALE}`, 0.75, (c) => { c.at([0, 0, 0], [0, -20, 0], 1, () => { for (const z of [0.24, -0.24]) c.two('rod', [0.42, 0.29, z], [0.1, 0.58, 0.1], 0, { l: 'legs' }); c.put('block', [0, 0.62, 0], [1.12, 0.1, 0.74], 0).put('cloth', [0, 0.69, 0], [0.5, 0.05, 0.82], 1); c.look([0, 0.62, 0.37], 0.12, { eyes: 'big', drawn: false }).mark('top', [0, 0.72, 0], 0.76); }); }, { acts: [['slap', 'hop'], ['touch', 'note', undefined, 52]], paint: 1 });
box('bed, cot, cradle, bunk', `wood ${OAK}, cloth #3f6d9e, cloth #f3ead6`, 0.8, (c) => { c.at([0, 0, 0], [0, -34, 0], 1, () => { c.put('block', [0, 0.2, 0], [0.74, 0.16, 1.16], 0); for (const z of [0.56, -0.56]) c.two('rod', [0.34, z > 0 ? 0.24 : 0.42, z], [0.1, z > 0 ? 0.48 : 0.84, 0.1], 0).two('ball', [0.34, z > 0 ? 0.52 : 0.88, z], [0.14, 0.14, 0.14], 0, { k: 1 }); c.put('block', [0, 0.52, -0.56], [0.62, 0.44, 0.07], 0).put('block', [0, 0.34, 0.56], [0.62, 0.2, 0.07], 0).put('ball', [0, 0.34, 0], [0.7, 0.24, 1.08], 2).put('ball', [0, 0.38, 0.12], [0.76, 0.26, 0.84], 1).put('ball', [0, 0.48, -0.38], [0.5, 0.2, 0.28], 2); c.look([0, 0.6, -0.51], 0.18, { eyes: 'big', drawn: false }).mark('top', [0, 0.52, 0.06], 0.6).mark('inside', [0, 0.52, 0], 0.6); }); }, { acts: [['touch', 'puff'], ['always', 'sway', undefined, 0.15]], paint: 1 });
box('chest, treasure chest, trunk, treasure, crate, box, toolbox', `wood ${OAK}, brass ${BRASS}, glow #ffd05a`, 0.6, (c) => { c.at([0, 0, 0], [0, -14, 0], 1, () => { c.put('block', [0, 0.26, 0], [0.96, 0.5, 0.62], 0).two('block', [0.36, 0.27, 0], [0.1, 0.52, 0.65], 1); c.put('ball', [0, 0.47, 0.02], [0.8, 0.22, 0.48], 2); c.as('lid', () => c.at([0, 0.52, -0.3], [-13, 0, 0], 1, () => { c.put('rod', [0, 0.0, 0.3], [0.97, 0.52, 0.62], 0).two('rod', [0.36, 0.0, 0.3], [0.1, 0.55, 0.66], 1).put('block', [0, -0.04, 0.63], [0.18, 0.2, 0.06], 1); })); c.look([0, 0.27, 0.31], 0.2, { eyes: 'big', drawn: false }).mark('inside', [0, 0.52, 0.06], 0.7).mark('top', [0, 0.94, 0.02], 0.7); }); }, { acts: [['near', 'open', 'lid'], ['night', 'glow']], paint: undefined, holds: true });
box('bookshelf, bookcase, shelf, cupboard, wardrobe, cabinet, dresser', `wood ${OAK}, #c0452f, #3f6d9e`, 1.6, (c) => { c.at([0, 0, 0], [0, -16, 0], 1, () => { c.put('block', [0, 0.62, -0.15], [0.86, 1.22, 0.06], 0).two('block', [0.42, 0.62, 0], [0.08, 1.24, 0.36], 0); for (const y of [0.04, 0.44, 0.82, 1.22]) c.put('block', [0, y, 0], [0.88, 0.07, 0.38], 0); const P = [RED, NAVY, GOLD, TEAL, PLUM, CREAM]; for (const [i, y] of [0.44, 0.82].entries()) for (let k = 0; k < 5; k++) c.put('block', [-0.3 + k * 0.125, y + 0.17 + (k % 2) * 0.02, 0.02], [0.1, 0.26 + (k % 3) * 0.03, 0.24], P[(k + i * 2) % 6], { r: [0, 0, k === 4 ? 13 : 0], k: k % 2 }); c.put('ball', [-0.2, 0.18, 0.02], [0.24, 0.22, 0.22], '#4d8a8a').put('block', [0.16, 0.16, 0.02], [0.3, 0.17, 0.24], GOLD); c.mark('top', [0, 1.26, 0], 0.7); }); }, { acts: [['near', 'sway'], ['slap', 'puff']], paint: undefined });
box('mirror, looking glass, picture frame, portrait, painting', `brass ${GOLD}, #a8cfd6, wood ${DARK}`, 1, (c) => { c.put('ring', [0, 0.62, 0], [0.8, 1.02, 0.13], 0).put('ball', [0, 0.62, -0.01], [0.64, 0.86, 0.07], 1).put('leaf', [-0.12, 0.76, 0.03], [0.06, 0.34, 0.02], '#e6f4f4', { r: [0, 0, -32] }).put('drop', [0, 1.2, 0], [0.22, 0.26, 0.12], 0).two('ball', [0.13, 1.13, 0], [0.15, 0.15, 0.11], 0).two('block', [0.24, 0.05, 0], [0.24, 0.1, 0.4], 2); c.look([0, 0.64, 0.03], 0.24, { eyes: 'big', drawn: false }).mark('top', [0, 1.3, 0], 0.3); }, { acts: [['near', 'sway'], ['wave', 'glow']], paint: undefined });
box('pillow, cushion, beanbag', 'cloth #c46a7c, cloth #f0dcb4, cloth #7c4a78', 0.2, (c) => { c.put('ball', [0, 0.2, 0], [0.9, 0.36, 0.74], 0).two('ball', [0.36, 0.2, 0.28], [0.22, 0.17, 0.2], 0).two('ball', [0.36, 0.2, -0.28], [0.22, 0.17, 0.2], 0).put('ball', [0, 0.37, 0], [0.1, 0.05, 0.1], 1).two('cone', [0.5, 0.2, 0.36], [0.09, 0.16, 0.09], 1, { r: [90, 45, 0] }); c.look([0, 0.22, 0.36], 0.17, { eyes: 'big', drawn: false }).mark('top', [0, 0.38, 0], 0.6); }, { acts: [['touch', 'puff'], ['slap', 'hop']] });
box('book, tome, storybook, diary, notebook', '#a8324a, #f3ead6, #e3b341', 0.25, (c) => { if (c.plain) { c.put('block', [0, 0.14, 0], [1.0, 0.28, 0.74], 0).put('block', [0.04, 0.14, 0.03], [0.98, 0.19, 0.74], 1).put('rod', [-0.5, 0.14, 0], [0.12, 0.28, 0.74], 0).put('block', [0.1, 0.14, 0.375], [0.07, 0.29, 0.02], 2, { k: 1 }).mark('top', [0, 0.28, 0], 0.8); return; } c.at([0, 0.34, 0], [-38, -14, 0], 1, () => { c.put('block', [0, -0.03, 0], [1.1, 0.8, 0.05], 0).two('ball', [0.27, 0, 0.045], [0.52, 0.74, 0.13], 1); for (const y of [0.18, 0.06, -0.06, -0.18]) c.two('rod', [0.28, y, 0.108], [0.32, 0.024, 0.024], '#6b5a4c', { k: 1 }); c.put('cloth', [0.05, -0.44, 0.06], [0.07, 0.2, 0.03], 2); c.look([0, 0.06, 0.1], 0.22, { eyes: 'big', drawn: false, gap: 1.1 }); }); c.put('wedge', [0, 0.1, -0.12], [0.5, 0.36, 0.3], `wood ${OAK}`, { r: [0, 180, 0] }).mark('top', [0, 0.64, -0.12], 0.6); }, { acts: [['near', 'open'], ['wave', 'glow']], lend: (c) => pages(c) });
function pages(c: Clay): void { const b = c.box(), y = b.min[1] + 0.05; c.shift([0, 0.14, 0]); c.put('block', [0, y + 0.04, 0], [(b.max[0] - b.min[0]) * 0.86, 0.12, (b.max[2] - b.min[2]) * 0.9], '#a8324a').put('block', [0.03, y + 0.04, 0.02], [(b.max[0] - b.min[0]) * 0.84, 0.07, (b.max[2] - b.min[2]) * 0.9], CREAM); }
box('candle, candlestick', `clay #f3e8cf, brass ${BRASS}, glow #ffc45a`, 0.3, (c) => { c.put('rod', [0, 0.5, 0], [0.24, 0.62, 0.24], 0).two('drop', [0.11, 0.7, 0.05], [0.08, 0.22, 0.08], 0, { r: [180, 0, 0], k: 1 }).put('cup', [0, 0.2, 0], [0.34, 0.14, 0.34], 1).put('rod', [0, 0.06, 0], [0.6, 0.08, 0.6], 1).put('ring', [0.36, 0.12, 0], [0.24, 0.24, 0.06], 1).bar([0, 0.8, 0], [0, 0.87, 0], 0.025, '#33211a').put('drop', [0, 0.98, 0], [0.15, 0.32, 0.15], 2, { l: 'flame' }); c.look([0, 0.55, 0.12], 0.13, { eyes: 'big', drawn: false }).mark('top', [0, 0.84, 0], 0.2); }, { acts: [['always', 'sway', 'flame', 0.2], ['slap', 'puff']], paint: undefined, lend: (c) => { FEATURES.candles(c, 1); } });
box('lantern, oil lamp, storm lantern', `wood ${DARK}, glow ${AMBER}, brass ${BRASS}`, 0.4, (c) => { c.put('block', [0, 0.05, 0], [0.62, 0.1, 0.62], 0).put('block', [0, 0.42, 0], [0.42, 0.56, 0.42], 1); for (const z of [0.23, -0.23]) c.two('block', [0.23, 0.42, z], [0.06, 0.66, 0.06], 0); c.put('block', [0, 0.76, 0], [0.66, 0.08, 0.66], 0).put('cone', [0, 0.93, 0], [0.56, 0.3, 0.56], 0).put('ring', [0, 1.13, 0], [0.26, 0.28, 0.05], 2); c.put('leaf', [0, 0.42, 0.225], [0.15, 0.32, 0.02], 0, { k: 1 }); c.look([0, 0.44, 0.21], 0.18, { eyes: 'bead', drawn: false }).mark('top', [0, 1.1, 0], 0.3); }, { acts: [['night', 'glow'], ['wave', 'sway']], paint: undefined, lend: (c) => { FEATURES.lantern(c, 1); } });
box('lamp, light, night light, streetlamp, street lamp, lamppost, lamp post, lightbulb, light bulb', `brass ${BRASS}, cloth #e8c37a, glow #ffc870`, 0.8, (c) => { c.put('rod', [0, 0.04, 0], [0.5, 0.09, 0.5], 0).put('ball', [0, 0.12, 0], [0.26, 0.16, 0.26], 0).put('rod', [0, 0.45, 0], [0.07, 0.64, 0.07], 0).put('ball', [0, 0.42, 0], [0.13, 0.15, 0.13], 0).put('ball', [0, 0.84, 0], [0.32, 0.34, 0.32], 2).put('cone', [0, 1.02, 0], [0.84, 0.58, 0.84], 1).put('ball', [0, 1.3, 0], [0.12, 0.12, 0.12], 0).put('ring', [0, 0.76, 0], [0.86, 0.06, 0.86], 0, { k: 1 }); c.look([0, 0.94, 0.33], 0.16, { eyes: 'big', drawn: false }).mark('top', [0, 1.3, 0], 0.24); }, { acts: [['night', 'glow'], ['slap', 'glow'], ['near', 'sway']], paint: 1, lend: (c) => { FEATURES.lantern(c, 1); } });
box('bag, backpack, rucksack, satchel, purse, sack', `cloth #b07a42, cloth #7a4a30, brass ${BRASS}`, 0.4, (c) => { c.put('ball', [0, 0.36, 0], [0.74, 0.74, 0.5], 0).put('block', [0, 0.24, 0], [0.66, 0.42, 0.42], 0).put('block', [0, 0.24, 0.26], [0.46, 0.28, 0.14], 1); c.as('lid', () => c.put('ball', [0, 0.6, 0.06], [0.7, 0.34, 0.54], 1)); c.two('block', [0.16, 0.45, 0.31], [0.07, 0.26, 0.03], 2).put('rod', [0, 0.82, -0.02], [0.72, 0.2, 0.2], 'cloth #5f7f8c').put('ring', [0, 0.82, 0], [0.2, 0.26, 0.05], 1); c.look([0, 0.36, 0.33], 0.2, { eyes: 'big', drawn: false }).mark('inside', [0, 0.72, 0], 0.5); }, { acts: [['near', 'open', 'lid'], ['slap', 'hop']], paint: undefined, holds: true });
box('gift, present, parcel, package', 'cloth #3f7a55, cloth #e3b341, cloth #c0452f', 0.3, (c) => { c.at([0, 0, 0], [0, -22, 0], 1, () => { c.put('block', [0, 0.3, 0], [0.72, 0.58, 0.72], 0); c.as('lid', () => c.put('block', [0, 0.62, 0], [0.8, 0.14, 0.8], 0).put('block', [0, 0.625, 0], [0.16, 0.15, 0.82], 1).put('block', [0, 0.625, 0], [0.82, 0.15, 0.16], 1).two('ring', [0.15, 0.78, 0], [0.3, 0.22, 0.1], 1, { r: [0, 0, 26] }).put('ball', [0, 0.72, 0], [0.12, 0.12, 0.12], 1)); c.put('block', [0, 0.28, 0.365], [0.15, 0.54, 0.02], 1).put('block', [0.365, 0.28, 0], [0.02, 0.54, 0.15], 1); c.look([0, 0.3, 0.38], 0.2, { eyes: 'big', drawn: false }).mark('inside', [0, 0.6, 0], 0.6); }); }, { acts: [['near', 'open', 'lid'], ['slap', 'hop']], holds: true });
box('boot, shoe, wellington, welly, slipper, clog', '#b8502c, #efe2c4, #5a3a26', 0.3, (c) => { c.at([0, 0, 0], [0, 42, 0], 1, () => { c.put('ball', [0, 0.2, 0.26], [0.42, 0.34, 0.56], 0).put('ball', [0, 0.19, -0.04], [0.42, 0.34, 0.48], 0).put('egg', [0, 0.36, -0.12], [0.42, 0.62, 0.44], 0).put('cup', [0, 0.68, -0.13], [0.5, 0.46, 0.5], 0).put('ring', [0, 0.86, -0.13], [0.53, 0.12, 0.53], 1).put('rod', [0, 0.04, 0.12], [0.48, 0.08, 0.86], 2).put('block', [0, 0.05, -0.2], [0.36, 0.12, 0.24], 2); for (const y of [0.42, 0.55]) c.put('rod', [0, y, 0.12], [0.24, 0.035, 0.035], 1, { k: 1 }); c.look([0, 0.24, 0.52], 0.18, { eyes: 'big', drawn: false }).mark('inside', [0, 0.86, -0.13], 0.4).mark('top', [0, 0.92, -0.13], 0.46); }); }, { acts: [['wave', 'hop'], ['slap', 'note', undefined, 45]], holds: true });
box('umbrella, parasol, brolly', `cloth #c0452f, cloth #f0dcb4, wood ${OAK}`, 0.9, (c) => { canopy(c, 0, 0.78, 0, 1.24, 0, 1); c.put('cone', [0, 1.32, 0], [0.08, 0.18, 0.08], 2).put('rod', [0, 0.52, 0], [0.06, 0.94, 0.06], 2).bars([[0, 0.08, 0], [0.05, 0.02, 0], [0.14, 0.02, 0], [0.18, 0.1, 0]], 0.07, 0.07, 2); c.mark('top', [0, 1.22, 0], 0.5); c.look([0, 0.98, 0.58], 0.2, { eyes: 'big', drawn: false }); }, { acts: [['wave', 'spin'], ['near', 'sway']], lend: (c) => { FEATURES.umbrella(c, 1); } });
/** The cloth part of an umbrella: a dome with ribs, hollow underneath. */
function canopy(c: Clay, x: number, y: number, z: number, w: number, look: Look, rib: Look): void { c.put('cup', [x, y + w * 0.13, z], [w, w * 0.26, w], look, { r: [180, 0, 0] }).put('ball', [x, y + w * 0.23, z], [w * 0.75, w * 0.36, w * 0.75], look); c.around(8, (a) => { const X = Math.cos(a), Z = Math.sin(a), m: V = [x + X * w * 0.3, y + w * 0.31, z + Z * w * 0.3]; c.bars([[x, y + w * 0.41, z], m, [x + X * w * 0.505, y + w * 0.02, z + Z * w * 0.505]], w * 0.035, w * 0.03, rib, { k: 1 }); }, 0.2); }

/* ---------- the shelf: things that make a noise ---------- */

const instrument = (words: string, coat: string, real: number, plan: (c: Clay) => void, acts: Act[], more: Partial<Noun> = {}) => noun(words, coat, real, 'box', plan, { acts, ...more });
instrument('drum, tambour, bongo', `wood #b8432c, #f3ead2, brass ${GOLD}`, 0.5, (c) => { c.put('rod', [0, 0.33, 0], [0.84, 0.56, 0.84], 0).put('rod', [0, 0.62, 0], [0.86, 0.06, 0.86], 1).put('ring', [0, 0.6, 0], [0.94, 0.08, 0.94], 2).put('ring', [0, 0.08, 0], [0.94, 0.08, 0.94], 2); for (let i = 0; i < 5; i++) { const a = 0.35 + i * 0.6, b = a + 0.3, at = (q: number, y: number): V => [Math.cos(q) * 0.45, y, Math.sin(q) * 0.45]; c.bar(at(a, 0.58), at(b, 0.11), 0.035, 1).bar(at(b, 0.11), at(b + 0.3, 0.58), 0.035, 1); } c.as('sticks', () => { for (const s of [-1, 1]) c.bar([s * 0.46, 0.86, 0.2], [s * -0.08, 0.7, 0.08], 0.05, `wood ${PALE}`).put('ball', [s * -0.09, 0.7, 0.08], [0.11, 0.1, 0.11], `wood ${PALE}`); }); c.look([0, 0.33, 0.42], 0.24, { eyes: 'big', drawn: false }).mark('top', [0, 0.65, -0.04], 0.7); }, [['slap', 'note', undefined, 45], ['wave', 'hop', 'sticks']], { paint: 0 });
instrument('bell, church bell, dinner bell', `brass ${GOLD}, wood ${OAK}, brass #a8743a`, 0.5, (c) => { c.two('block', [0.52, 0.6, 0], [0.11, 1.2, 0.13], 1).put('block', [0, 1.2, 0], [1.28, 0.13, 0.16], 1).two('block', [0.52, 0.05, 0], [0.18, 0.1, 0.52], 1).two('block', [0.38, 1.03, 0], [0.32, 0.07, 0.09], 1, { r: [0, 0, 45], k: 1 }); c.as('bell', () => c.put('ball', [0, 0.84, 0], [0.5, 0.46, 0.5], 0).put('cone', [0, 0.72, 0], [0.86, 0.94, 0.86], 0).put('ring', [0, 0.31, 0], [0.92, 0.12, 0.92], 0).put('ball', [0, 0.24, 0], [0.2, 0.22, 0.2], 2).put('ring', [0, 1.1, 0], [0.18, 0.2, 0.06], 2)); c.look([0, 0.6, 0.3], 0.18, { eyes: 'big', drawn: false }).mark('top', [0, 1.27, 0], 0.7); }, [['wave', 'note', undefined, 62], ['wave', 'sway', 'bell'], ['slap', 'sway', 'bell']], { lend: (c) => { FEATURES.bell(c, 1); } });
instrument('harp, lyre', `wood #c98a3e, ${CREAM}, brass ${GOLD}`, 1.4, (c) => { c.at([0, 0, 0], [0, -16, 0], 1, () => { c.bar([-0.4, 0.06, 0], [-0.4, 1.36, 0], 0.11, 0).bars([[-0.42, 1.34, 0], [-0.14, 1.42, 0], [0.12, 1.22, 0], [0.4, 1.24, 0]], 0.15, 0.12, 0).bar([-0.38, 0.12, 0], [0.42, 1.2, 0], 0.2, 0).put('ring', [-0.44, 1.42, 0], [0.24, 0.24, 0.12], 0).put('block', [-0.32, 0.05, 0], [0.42, 0.1, 0.34], 0); c.as('strings', () => { for (let i = 0; i < 6; i++) { const x = -0.28 + i * 0.105; c.bar([x, 0.24 + (x + 0.3) * 1.28, 0], [x, 1.34 - Math.max(0, x + 0.1) * 0.35, 0], 0.018, i % 3 ? 1 : 2); } }); c.look([-0.4, 0.8, 0.055], 0.14, { eyes: 'big', drawn: false }).mark('top', [-0.1, 1.46, 0], 0.4); }); }, [['wave', 'note', undefined, 66], ['touch', 'note', undefined, 71]]);
instrument('guitar, ukulele, lute, banjo, fiddle, violin, cello', `wood #c9803a, wood ${DARK}, ${CREAM}`, 0.9, (c) => { c.at([0, 0.06, 0], [-9, -10, 9], 1, () => { c.put('ball', [0, 0.3, 0], [0.7, 0.6, 0.2], 0).put('ball', [0, 0.62, 0], [0.52, 0.46, 0.19], 0).put('rod', [0, 0.54, 0.085], [0.2, 0.2, 0.04], 1).put('block', [0, 0.98, 0.06], [0.11, 0.66, 0.08], 1).put('block', [0, 1.36, 0.05], [0.18, 0.22, 0.07], 1).put('block', [0, 0.24, 0.11], [0.26, 0.06, 0.05], 1); c.as('strings', () => { for (const x of [-0.03, 0, 0.03]) c.bar([x, 0.24, 0.13], [x, 1.32, 0.11], 0.012, 2); }); for (const y of [1.31, 1.41]) c.two('ball', [0.12, y, 0.05], [0.07, 0.06, 0.06], `brass ${GOLD}`, { k: 1 }); c.look([0, 0.34, 0.1], 0.2, { eyes: 'big', drawn: false }); }); c.as(STAND, () => c.bar([-0.3, 0.02, 0.16], [0, 0.5, -0.16], 0.05, `wood ${OAK}`).bar([0.26, 0.02, 0.16], [0, 0.5, -0.16], 0.05, `wood ${OAK}`)); c.mark('top', [-0.2, 1.5, 0], 0.2); }, [['slap', 'note', undefined, 57], ['wave', 'note', undefined, 64], ['near', 'sway']], { paint: 0 });
instrument('trumpet, horn, bugle, trombone, tuba, saxophone', `brass ${GOLD}, brass #c98f34, ${RED}`, 0.4, (c) => { c.at([0, 0.62, 0], [0, 20, 10], 1, () => { c.bar([-0.72, 0, 0], [0.34, 0, 0], 0.09, 0).put('cone', [0.4, 0, 0], [0.56, 0.62, 0.56], 0, { r: [0, 0, 90] }).put('ring', [0.7, 0, 0], [0.09, 0.62, 0.62], 1).put('ball', [0.67, 0, 0], [0.06, 0.48, 0.48], '#7a4a1e').put('ring', [-0.12, -0.13, 0], [0.62, 0.34, 0.08], 0).put('cone', [-0.76, 0, 0], [0.13, 0.14, 0.13], 1, { r: [0, 0, 90] }); for (const x of [-0.24, -0.12, 0]) c.put('rod', [x, 0.12, 0], [0.075, 0.22, 0.075], 1).put('ball', [x, 0.25, 0], [0.1, 0.06, 0.1], 2, { k: 1 }); c.mark('spout', [0.74, 0, 0.02], 0.4); }); c.as(STAND, () => c.put('rod', [-0.1, 0.24, 0], [0.06, 0.46, 0.06], `wood ${OAK}`).put('rod', [-0.1, 0.03, 0], [0.42, 0.07, 0.42], `wood ${OAK}`)); c.look([0.7, 0.72, 0.14], 0.14, { eyes: 'big', drawn: false }); }, [['wave', 'note', undefined, 69], ['slap', 'puff'], ['near', 'hop']]);
instrument('gramophone, phonograph, record player, megaphone', `wood ${OAK}, brass ${GOLD}, #2f2a2c`, 0.5, (c) => { c.put('block', [0, 0.15, 0], [0.76, 0.28, 0.62], 0).put('rod', [0, 0.32, 0.04], [0.56, 0.05, 0.5], 2, { l: 'disc' }).put('rod', [0, 0.35, 0.04], [0.15, 0.03, 0.15], RED, { l: 'disc' }).bars([[-0.26, 0.3, -0.2], [-0.26, 0.62, -0.18], [-0.12, 0.72, -0.08]], 0.09, 0.1, 1); c.as('horn', () => { const p = (t: number): V => [-0.16 + 0.46 * t, 0.68 + 0.3 * t, -0.14 + 0.52 * t]; c.bar(p(1), p(-0.06), 0.84, 1, {}, 'cone').bar(p(0.95), p(1.04), 0.9, 1, {}, 'ring').bar(p(0.95), p(1.03), 0.72, '#5b3318', {}, 'ball').bar(p(0.98), p(1.05), 0.26, '#33201a', {}, 'ball'); }); c.bars([[0.4, 0.16, 0], [0.52, 0.16, 0], [0.52, 0.26, 0]], 0.04, 0.05, 1); c.look([0, 0.15, 0.31], 0.14, { eyes: 'big', drawn: false }).mark('spout', [0.3, 1.0, 0.4], 0.5); }, [['wave', 'note', undefined, 62], ['near', 'note', undefined, 66], ['always', 'spin', 'disc', 0.4]]);
instrument('flute, pan pipes, panpipes, whistle, pipes, recorder', `wood ${PALE}, cloth ${RED}, wood ${DARK}`, 0.3, (c) => { for (let i = 0; i < 6; i++) { const h = 1.0 - i * 0.12; c.put('rod', [-0.38 + i * 0.152, 0.26 + 0.98 - h / 2, 0], [0.15, h, 0.15], 0).put('rod', [-0.38 + i * 0.152, 1.245, 0], [0.09, 0.02, 0.09], 2, { k: 1 }); } c.put('block', [0, 0.98, 0], [1.0, 0.12, 0.2], 1).put('block', [-0.06, 0.74, 0], [0.88, 0.07, 0.19], 1); c.as(STAND, () => c.put('block', [-0.05, 0.05, 0], [0.8, 0.1, 0.4], `wood ${OAK}`).two('rod', [0.3, 0.2, -0.02], [0.05, 0.3, 0.05], `wood ${OAK}`)); c.look([0, 1.0, 0.1], 0.16, { eyes: 'big', drawn: false }); }, [['wave', 'note', undefined, 74], ['touch', 'note', undefined, 78], ['near', 'sway']]);
instrument('xylophone, marimba, glockenspiel', `wood ${OAK}, #c0452f, ${PALE}`, 0.5, (c) => { c.at([0, 0, 0], [16, -8, 0], 1, () => { c.bar([-0.66, 0.42, -0.24], [0.66, 0.42, -0.13], 0.09, 0).bar([-0.66, 0.42, 0.24], [0.66, 0.42, 0.13], 0.09, 0); const P = ['#c0452f', '#d9772e', '#e3b341', '#7d9b3f', '#2f8480', '#3f6d9e', '#7c4a78']; for (let i = 0; i < 7; i++) c.put('block', [-0.57 + i * 0.19, 0.5, 0], [0.155, 0.07, 0.72 - i * 0.055], P[i], { l: `bar${i}` }); }); for (const x of [-0.56, 0.56]) for (const z of [-0.18, 0.2]) c.bar([x, 0.4, z], [x * 1.08, 0, z * 1.3], 0.07, 0); c.as('sticks', () => { for (const s of [-1, 1]) c.bar([s * 0.5, 0.94, 0.34], [s * 0.14, 0.66, 0.02], 0.04, 2).put('ball', [s * 0.14, 0.66, 0.02], [0.13, 0.13, 0.13], RED); }); c.mark('top', [0, 0.56, 0], 0.8); }, [['wave', 'note', undefined, 66], ['wave', 'hop', 'sticks'], ['slap', 'note', undefined, 71]]);
instrument('piano, organ, harpsichord, keyboard', `wood #5b3a2c, #f6efe0, #2a2322`, 1.2, (c) => { c.at([0, 0, 0], [0, -20, 0], 1, () => { c.put('block', [0, 0.6, -0.16], [1.16, 1.16, 0.36], 0).put('block', [0, 0.56, 0.18], [1.16, 0.15, 0.4], 0).two('block', [0.52, 0.26, 0.28], [0.1, 0.52, 0.12], 0).put('block', [0, 0.655, 0.23], [1.0, 0.05, 0.26], 1); for (const x of [-0.4, -0.28, -0.1, 0.02, 0.14, 0.32, 0.44]) c.put('block', [x, 0.695, 0.18], [0.06, 0.05, 0.15], 2); c.put('block', [0, 1.2, -0.15], [1.24, 0.08, 0.44], 0).put('block', [0, 0.94, 0.04], [0.5, 0.32, 0.03], 1, { r: [-12, 0, 0] }).two('ball', [0.42, 1.32, -0.12], [0.1, 0.16, 0.1], 'glow #ffc45a').two('rod', [0.42, 1.25, -0.12], [0.1, 0.07, 0.1], `brass ${GOLD}`); c.look([0, 0.98, 0.07], 0.2, { eyes: 'big', drawn: false }).mark('top', [0, 1.24, -0.12], 0.8); }); }, [['wave', 'note', undefined, 50], ['touch', 'note', undefined, 62], ['slap', 'note', undefined, 57]]);
instrument('accordion, concertina, squeezebox', `#b3324a, cloth #f0dcb4, brass ${GOLD}`, 0.4, (c) => { c.at([0, 0, 0], [0, -8, 0], 1, () => { c.two('block', [0.5, 0.42, 0], [0.24, 0.8, 0.44], 0, { r: [0, 0, 8] }); for (let i = 0; i < 6; i++) { const t = i / 5 - 0.5; c.put('block', [t * 0.72, 0.42 + 0.07 * (1 - 4 * t * t), 0], [0.085, 0.72, 0.4], i % 2 ? 0 : 1, { r: [0, 0, -t * 16] }); } for (const y of [0.2, 0.36, 0.52, 0.68]) c.put('block', [0.62, y, 0.12], [0.07, 0.1, 0.18], '#f6efe0', { k: 1 }).put('ball', [-0.62, y, 0.1], [0.06, 0.07, 0.07], 2, { k: 1 }); c.look([0, 0.5, 0.2], 0.18, { eyes: 'big', drawn: false }).mark('top', [0, 0.86, 0], 0.5); }); }, [['wave', 'note', undefined, 57], ['wave', 'open'], ['near', 'sway']], { paint: 0 });
instrument('music box, musicbox, jewellery box', `wood #6b4a86, brass ${GOLD}, cloth #e8b7c8`, 0.2, (c) => { c.put('block', [0, 0.2, 0], [0.8, 0.38, 0.6], 0).put('block', [0, 0.4, 0], [0.7, 0.03, 0.5], 2).put('block', [0, 0.72, -0.3], [0.8, 0.62, 0.08], 0, { r: [-8, 0, 0], l: 'lid' }).put('block', [0, 0.72, -0.255], [0.64, 0.46, 0.03], '#a8cfd6', { r: [-8, 0, 0], l: 'lid' }); c.as('dancer', () => c.put('cone', [0, 0.54, 0.02], [0.34, 0.26, 0.34], 2).bar([0, 0.6, 0.02], [0, 0.78, 0.02], 0.07, '#f0d4b4').put('ball', [0, 0.86, 0.02], [0.14, 0.15, 0.14], '#f0d4b4').two('rod', [0.07, 0.84, 0.02], [0.03, 0.26, 0.03], '#f0d4b4', { r: [0, 0, 24] })); c.bars([[0.4, 0.2, 0.02], [0.54, 0.2, 0.02], [0.54, 0.33, 0.02]], 0.045, 0.05, 1).put('ball', [0.56, 0.37, 0.02], [0.1, 0.1, 0.1], 1).put('star', [0, 0.2, 0.31], [0.2, 0.2, 0.04], 1); }, [['always', 'spin', 'dancer', 0.3], ['wave', 'note', undefined, 78], ['near', 'note', undefined, 74]], { paint: 0 });
instrument('gong, cymbal', `brass #d99a35, wood ${RED}, brass #a8743a`, 1.2, (c) => { c.two('rod', [0.62, 0.62, 0], [0.12, 1.24, 0.12], 1).put('block', [0, 1.26, 0], [1.5, 0.12, 0.16], 1).two('block', [0.62, 0.05, 0], [0.16, 0.1, 0.56], 1); c.as('gong', () => c.put('rod', [0, 0.64, 0], [0.96, 0.96, 0.09], 0).put('ring', [0, 0.64, 0.01], [1.0, 1.0, 0.12], 2).put('ball', [0, 0.64, 0.05], [0.34, 0.34, 0.12], 2).two('rod', [0.24, 1.14, 0], [0.03, 0.2, 0.03], ROPE)); c.bar([0.5, 0.04, 0.34], [0.36, 0.5, 0.2], 0.05, `wood ${PALE}`).put('ball', [0.35, 0.54, 0.19], [0.2, 0.18, 0.18], 'cloth #f0dcb4'); c.look([0, 0.7, 0.06], 0.26, { eyes: 'big', drawn: false }).mark('top', [0, 1.34, 0], 0.6); }, [['slap', 'note', undefined, 38], ['slap', 'sway', 'gong'], ['wave', 'sway', 'gong']]);
instrument('wind chime, windchime, wind chimes, chime, chimes, mobile', `brass #8fa9a8, wood ${OAK}, ${GOLD}`, 0.5, (c) => { c.bars([[-0.56, 0.03, -0.1], [-0.52, 0.9, -0.08], [-0.34, 1.32, -0.04], [0, 1.42, 0]], 0.09, 0.06, 1).put('rod', [-0.56, 0.03, -0.1], [0.5, 0.07, 0.42], 1).bar([0, 1.4, 0], [0, 1.1, 0], 0.02, ROPE).put('rod', [0, 1.1, 0], [0.56, 0.07, 0.56], 1); c.as('chimes', () => { c.around(6, (a, i) => { const h = 0.44 + ((i * 2) % 6) * 0.055; c.put('rod', [Math.cos(a) * 0.21, 1.04 - h / 2, Math.sin(a) * 0.21], [0.075, h, 0.075], 0); }).put('ball', [0, 0.78, 0], [0.16, 0.12, 0.16], 1).bar([0, 0.8, 0], [0, 0.32, 0], 0.018, ROPE).put('leaf', [0, 0.28, 0], [0.17, 0.26, 0.04], 2); }); }, [['wave', 'note', undefined, 76], ['wave', 'sway', 'chimes'], ['always', 'sway', 'chimes', 0.15]], { lend: (c) => { FEATURES.chimes(c, 1); } });
instrument('tambourine, rattle, maraca', `wood ${OAK}, ${CREAM}, brass ${GOLD}`, 0.25, (c) => { c.at([0, 0.52, 0], [0, 0, 14], 1, () => { c.put('ring', [0, 0, 0], [0.96, 0.96, 0.18], 0).put('rod', [0, 0, 0.02], [0.8, 0.8, 0.05], 1); c.around(7, (a) => c.put('rod', [Math.cos(a) * 0.45, Math.sin(a) * 0.45, 0.02], [0.17, 0.17, 0.07], 2), 0.3); c.put('cloth', [-0.5, -0.2, 0], [0.09, 0.44, 0.05], RED, { r: [0, 0, -14] }); c.look([0, 0.04, 0.05], 0.26, { eyes: 'big', drawn: false }); }); }, [['slap', 'note', undefined, 81], ['wave', 'sway']]);

/* ---------- the shelf: machines ---------- */

const machine = (words: string, coat: string, real: number, plan: (c: Clay) => void, acts: Act[], more: Partial<Noun> = {}) => noun(words, coat, real, 'box', plan, { acts, ...more });
function clockFace(c: Clay, p: V, d: number, rim: Look): void { const [x, y, z] = p; c.put('rod', [x, y, z], [d, d, d * 0.12], CREAM).put('ring', [x, y, z + 0.01], [d * 1.12, d * 1.12, d * 0.17], rim); c.around(4, (a) => c.put('ball', [x + Math.cos(a) * d * 0.38, y + Math.sin(a) * d * 0.38, z + d * 0.065], [d * 0.08, d * 0.08, d * 0.03], '#4a3226', { k: 1 })); c.as('hands', () => c.bar([x, y, z + d * 0.09], [x - d * 0.15, y + d * 0.17, z + d * 0.09], d * 0.06, '#33211a').bar([x, y, z + d * 0.095], [x + d * 0.24, y + d * 0.18, z + d * 0.095], d * 0.045, '#33211a').put('ball', [x, y, z + d * 0.1], [d * 0.1, d * 0.1, d * 0.05], `brass ${GOLD}`)); }
machine('clock, alarm clock, watch', `#c0452f, brass ${GOLD}, wood ${OAK}`, 0.4, (c) => { c.put('rod', [0, 0.52, -0.03], [0.88, 0.88, 0.34], 0); clockFace(c, [0, 0.52, 0.13], 0.7, 1); c.two('ball', [0.26, 1.02, -0.03], [0.36, 0.26, 0.32], 1, { r: [0, 0, -28] }).put('ring', [0, 1.15, -0.03], [0.26, 0.2, 0.06], 1).two('rod', [0.26, 0.09, -0.03], [0.1, 0.24, 0.1], 1, { r: [0, 0, 24], l: 'legs' }); c.look([0, 0.56, 0.18], 0.24, { eyes: 'big', drawn: false }).mark('top', [0, 1.12, -0.03], 0.5); }, [['always', 'spin', 'hands', 0.12], ['wave', 'hop'], ['wave', 'note', undefined, 74]], { paint: 0, lend: (c) => { FEATURES.clock(c, 1); } });
machine('grandfather clock, cuckoo clock, clock tower', `wood #7a4a2e, brass ${GOLD}, ${CREAM}`, 2, (c) => { c.put('block', [0, 0.1, 0], [0.62, 0.2, 0.42], 0).put('block', [0, 0.66, 0], [0.46, 1.0, 0.32], 0).put('block', [0, 1.38, 0], [0.64, 0.6, 0.4], 0).put('block', [0, 0.66, 0.165], [0.28, 0.76, 0.02], '#33211a'); c.two('block', [0.2, 1.76, 0], [0.5, 0.09, 0.48], 0, { r: [0, 0, -32] }); clockFace(c, [0, 1.38, 0.2], 0.44, 1); c.as('pendulum', () => c.bar([0, 1.0, 0.19], [0, 0.5, 0.19], 0.025, 1).put('rod', [0, 0.44, 0.19], [0.19, 0.19, 0.04], 1)); c.look([0, 1.42, 0.24], 0.16, { eyes: 'big', drawn: false }).mark('top', [0, 1.84, 0], 0.3); }, [['always', 'sway', 'pendulum', 0.6], ['wave', 'note', undefined, 50]], { lend: (c) => { FEATURES.clock(c, 1); } });
machine('windmill, wind mill, wind turbine', `#f0e4cc, ${RED}, wood ${OAK}`, 8, (c) => { c.put('cone', [0, 0.72, 0], [0.88, 1.7, 0.86], 0).put('ball', [0, 1.14, 0], [0.5, 0.42, 0.5], 1).put('rod', [0, 1.05, 0], [0.5, 0.08, 0.5], 2); c.as('wheel', () => { c.put('ball', [0, 1.12, 0.38], [0.15, 0.15, 0.16], 2); for (let i = 0; i < 4; i++) { const a = 20 + i * 90, q = (a * Math.PI) / 180, d: V = [Math.sin(q), Math.cos(q), 0]; c.bar([0, 1.12, 0.36], [d[0] * 0.72, 1.12 + d[1] * 0.72, 0.36], 0.05, 2).put('block', [d[0] * 0.46 + d[1] * 0.07, 1.12 + d[1] * 0.46 - d[0] * 0.07, 0.37], [0.18, 0.5, 0.025], 'cloth #f3e6c6', { r: [0, 0, -a] }); } }); c.put('block', [0, 0.17, 0.4], [0.24, 0.36, 0.06], 1).put('ball', [0, 0.35, 0.39], [0.24, 0.16, 0.06], 1, { k: 1 }).put('block', [0, 0.66, 0.27], [0.13, 0.17, 0.05], `glow ${AMBER}`); c.look([0, 0.6, 0.3], 0.18, { eyes: 'big', drawn: false }).mark('top', [0, 1.34, 0], 0.3); }, [['always', 'spin', 'wheel', 0.4], ['night', 'glow']], { sort: 'house', lend: (c) => { FEATURES.sails(c, 1); } });
machine('waterwheel, water wheel, watermill, water mill, mill wheel, mill', `wood ${OAK}, wood ${DARK}, ${WATER}`, 3, (c) => { c.at([0, 0, 0], [0, -24, 0], 1, () => { c.as('wheel', () => { for (const z of [0.16, -0.16]) c.put('ring', [0, 0.72, z], [1.3, 1.3, 0.08], 0); c.put('rod', [0, 0.72, 0], [0.18, 0.18, 0.56], 1); for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2 + 0.2; c.put('block', [Math.cos(a) * 0.58, 0.72 + Math.sin(a) * 0.58, 0], [0.2, 0.045, 0.32], 1, { r: [0, 0, (a * 180) / Math.PI] }); if (i < 4) c.bar([Math.cos(a) * 0.6, 0.72 + Math.sin(a) * 0.6, 0.17], [-Math.cos(a) * 0.6, 0.72 - Math.sin(a) * 0.6, 0.17], 0.05, 0); } }); for (const z of [0.33, -0.33]) c.bar([-0.26, 0, z], [0, 0.8, z], 0.09, 1).bar([0.26, 0, z], [0, 0.8, z], 0.09, 1); }); }, [['always', 'spin', 'wheel', 0.3], ['wave', 'spit'], ['wave', 'note', undefined, 45]], { lend: (c) => { FEATURES.wheels(c, 2); } });
machine('telescope, spyglass, binoculars, camera', `brass ${GOLD}, #7a3a2c, wood ${OAK}`, 1.3, (c) => { c.around(3, (a) => c.bar([Math.cos(a) * 0.06, 0.66, Math.sin(a) * 0.06], [Math.cos(a) * 0.42, 0, Math.sin(a) * 0.42], 0.07, 2, { l: 'legs' }), 0.52).put('ball', [0, 0.7, 0], [0.18, 0.18, 0.18], 0); c.as('tube', () => { const A: V = [-0.44, 0.52, -0.18], B: V = [0.52, 1.2, 0.24], p = (t: number): V => [mid(A[0], B[0], t), mid(A[1], B[1], t), mid(A[2], B[2], t)]; c.bar(p(0), p(0.36), 0.15, 0).bar(p(0.3), p(0.68), 0.22, 1).bar(p(0.62), p(1), 0.3, 0).bar(p(0.95), p(1.02), 0.35, 0).bar(p(1.0), p(1.03), 0.27, '#bfe4ea').bar(p(-0.05), p(0.02), 0.19, 0); }); c.look([0.52, 1.2, 0.36], 0.16, { eyes: 'big', drawn: false }).mark('top', [0.1, 1.1, 0], 0.2); }, [['near', 'sway', 'tube'], ['night', 'sway', 'tube', 0.2]]);
machine('gear, cog, cogwheel, gearwheel', `brass ${BRASS}, brass #a8673a, ${IRON}`, 0.3, (c) => { c.at([0, 0.56, 0], [0, -20, 0], 1, () => c.as('wheel', () => { c.put('ring', [0, 0, 0], [0.9, 0.9, 0.2], 0).put('rod', [0, 0, 0], [0.26, 0.26, 0.24], 1); for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI * 2; c.put('block', [Math.cos(a) * 0.47, Math.sin(a) * 0.47, 0], [0.18, 0.17, 0.19], 0, { r: [0, 0, (a * 180) / Math.PI] }); if (i < 3) c.bar([Math.cos(a) * 0.4, Math.sin(a) * 0.4, 0], [0, 0, 0], 0.11, 0); if (i > 5) c.bar([Math.cos(a) * 0.4, Math.sin(a) * 0.4, 0], [0, 0, 0], 0.11, 0, { k: 1 }); } })); c.as(STAND, () => c.put('block', [0, 0.05, 0], [0.62, 0.1, 0.44], `wood ${OAK}`).put('block', [0, 0.32, -0.17], [0.12, 0.54, 0.07], `wood ${OAK}`)); c.look([0, 0.62, 0.1], 0.24, { eyes: 'big', drawn: false }); }, [['always', 'spin', 'wheel', 0.3], ['wave', 'note', undefined, 57]], { lend: (c) => { FEATURES.gears(c, 2); } });
machine('machine, contraption, engine, gizmo, gadget, device, invention, factory, computer', `brass #7a8f86, brass ${BRASS}, ${RED}`, 1, (c) => { c.put('block', [0, 0.42, 0], [0.82, 0.58, 0.56], 0).two('block', [0.3, 0.08, 0], [0.16, 0.18, 0.5], `wood ${DARK}`, { l: 'legs' }).put('cone', [-0.2, 0.86, 0], [0.44, 0.38, 0.4], 1, { r: [180, 0, 0] }).bars([[0.24, 0.7, 0], [0.24, 1.0, 0], [0.42, 1.12, 0], [0.44, 1.3, 0]], 0.13, 0.15, 1); c.as('gear', () => { c.put('ring', [0.2, 0.42, 0.33], [0.36, 0.36, 0.09], 1); c.around(6, (a) => c.put('block', [0.2 + Math.cos(a) * 0.19, 0.42 + Math.sin(a) * 0.19, 0.33], [0.09, 0.08, 0.08], 1, { r: [0, 0, (a * 180) / Math.PI], k: 1 })).put('rod', [0.2, 0.42, 0.33], [0.12, 0.12, 0.1], 2); }); c.put('rod', [-0.2, 0.5, 0.29], [0.28, 0.28, 0.05], CREAM).bar([-0.2, 0.5, 0.33], [-0.12, 0.57, 0.33], 0.025, 2).put('ball', [-0.3, 0.26, 0.29], [0.08, 0.08, 0.06], 2).put('ball', [-0.18, 0.26, 0.29], [0.08, 0.08, 0.06], `glow ${AMBER}`).bars([[0.42, 0.4, 0], [0.56, 0.4, 0], [0.56, 0.56, 0]], 0.05, 0.05, IRON).put('ball', [0.57, 0.6, 0], [0.12, 0.12, 0.12], 2); c.look([-0.05, 0.5, 0.29], 0.26, { eyes: 'big', drawn: false }).mark('top', [-0.2, 1.05, 0], 0.4).mark('spout', [0.44, 1.38, 0], 0.15); }, [['always', 'spin', 'gear', 0.4], ['wave', 'puff'], ['slap', 'note', undefined, 45]], { paint: 0, lend: (c) => { FEATURES.gears(c, 2); FEATURES.chimney(c, 1); } });
machine('weathervane, weather vane, weathercock', `brass #4f8f86, brass ${GOLD}, ${IRON}`, 1.2, (c) => { c.put('rod', [0, 0.42, 0], [0.06, 0.84, 0.06], 2).put('rod', [0, 0.03, 0], [0.4, 0.07, 0.4], `wood ${OAK}`).put('ball', [0, 0.5, 0], [0.13, 0.13, 0.13], 1).bar([-0.34, 0.6, 0], [0.34, 0.6, 0], 0.035, 2).bar([0, 0.6, -0.34], [0, 0.6, 0.34], 0.035, 2, { k: 1 }).two('ball', [0.36, 0.6, 0], [0.1, 0.1, 0.1], 1); c.as('wheel', () => { c.bar([-0.52, 0.88, 0], [0.5, 0.88, 0], 0.045, 1).put('cone', [0.56, 0.88, 0], [0.2, 0.2, 0.08], 1, { r: [0, 0, -90] }).put('wedge', [-0.5, 0.88, 0], [0.05, 0.24, 0.24], 1, { r: [0, -90, 0] }).put('ball', [0.02, 1.08, 0], [0.42, 0.3, 0.13], 0).put('egg', [0.17, 1.24, 0], [0.18, 0.34, 0.12], 0, { r: [0, 0, -16] }).put('cone', [0.32, 1.32, 0], [0.08, 0.14, 0.07], 1, { r: [0, 0, -96] }).put('ball', [0.2, 1.44, 0], [0.16, 0.1, 0.07], RED); for (const a of [20, 48, 76]) c.put('leaf', [-0.2 - Math.sin((a * Math.PI) / 180) * 0.1, 1.12 + Math.cos((a * Math.PI) / 180) * 0.14, 0], [0.13, 0.36, 0.05], 0, { r: [0, 0, a] }); }); c.mark('top', [0.2, 1.48, 0], 0.2); }, [['always', 'sway', 'wheel', 0.5], ['wave', 'spin', 'wheel']]);
machine('crane, hoist, pulley, catapult', `wood ${OAK}, ${RED}, ${ROPE}`, 4, (c) => { c.put('block', [0, 0.08, 0], [0.7, 0.16, 0.54], 0).bar([0, 0.1, 0], [0, 1.0, 0], 0.13, 0).bar([-0.36, 0.86, 0], [0.7, 1.32, 0], 0.11, 0).bar([0, 0.5, 0], [0.34, 1.12, 0], 0.07, 0).put('block', [-0.36, 0.8, 0], [0.26, 0.26, 0.3], `stone ${STONE}`); c.as('hook', () => c.bar([0.66, 1.3, 0], [0.66, 0.6, 0], 0.025, 2).put('ring', [0.66, 0.54, 0], [0.15, 0.17, 0.05], IRON).put('block', [0.66, 0.34, 0], [0.28, 0.26, 0.28], 1)); c.put('ring', [0.68, 1.33, 0], [0.2, 0.2, 0.08], 1); c.mark('top', [0, 1.05, 0], 0.3); }, [['wave', 'sway', 'hook'], ['always', 'sway', 'hook', 0.2]]);
machine('fountain, spring, water feature', `stone #a8a69c, #7cc6cc, stone #8a877f`, 1.5, (c) => { c.put('cup', [0, 0.16, 0], [1.2, 0.32, 1.2], 0).put('ring', [0, 0.29, 0], [1.24, 0.1, 1.24], 0).put('rod', [0, 0.24, 0], [1.06, 0.05, 1.06], 1).put('rod', [0, 0.42, 0], [0.18, 0.46, 0.18], 2).put('cup', [0, 0.68, 0], [0.66, 0.18, 0.66], 0).put('rod', [0, 0.74, 0], [0.56, 0.04, 0.56], 1).put('rod', [0, 0.84, 0], [0.09, 0.2, 0.09], 2); c.as('jet', () => { c.put('drop', [0, 1.1, 0], [0.13, 0.42, 0.13], 1); c.around(6, (a) => { const X = Math.cos(a), Z = Math.sin(a); c.bars([[X * 0.02, 0.94, Z * 0.02], [X * 0.15, 1.12, Z * 0.15], [X * 0.33, 1.02, Z * 0.33], [X * 0.44, 0.34, Z * 0.44]], 0.06, 0.045, 1); }, 0.5); }); c.look([0, 0.17, 0.56], 0.15, { eyes: 'big', drawn: false }).mark('spout', [0, 1.3, 0], 0.2).mark('top', [0, 0.9, 0], 0.4); }, [['wave', 'spit'], ['always', 'sway', 'jet', 0.15], ['wave', 'note', undefined, 69]], { lend: (c) => { FEATURES.jet(c, 1); } });
machine('hourglass, egg timer, sundial', `wood ${OAK}, #cfe6e4, ${STRAW}`, 0.4, (c) => { for (const y of [0.05, 1.1]) c.put('rod', [0, y, 0], [0.72, 0.1, 0.72], 0); c.around(3, (a) => c.put('rod', [Math.cos(a) * 0.3, 0.57, Math.sin(a) * 0.3], [0.06, 1.0, 0.06], 0), 0.52).put('drop', [0, 0.32, 0], [0.5, 0.56, 0.5], 2).put('drop', [0, 0.84, 0], [0.5, 0.56, 0.5], 1, { r: [180, 0, 0] }).put('ball', [0, 0.92, 0], [0.42, 0.18, 0.42], 2, { k: 1 }); c.look([0, 0.34, 0.24], 0.16, { eyes: 'big', drawn: false }).mark('top', [0, 1.16, 0], 0.6); }, [['wave', 'spin'], ['near', 'sway']]);

/* ---------- the shelf: things that grow, and things to eat ---------- */

const plant = (words: string, coat: string, real: number, plan: (c: Clay) => void, acts: Act[] = [['always', 'sway', 'crown', 0.25], ['wave', 'sway', 'crown']], more: Partial<Noun> = {}) => noun(words, coat, real, 'plant', plan, { acts, ...more });
function crown(c: Clay, at: V, R: number, look: Look = 0): void { const [x, y, z] = at; for (const [dx, dy, dz, s] of [[0, 0.4, 0, 1.02], [0.56, 0.02, 0.12, 0.84], [-0.55, 0.06, 0.05, 0.88], [0.05, -0.1, 0.48, 0.78], [-0.02, 0, -0.5, 0.8]] as const) c.put('ball', [x + dx * R, y + dy * R, z + dz * R], [s * R * c.about(1.3, 0.07), s * R * 1.12, s * R * 1.25], look); }
plant('tree, oak, oak tree, maple, birch, sapling, elm', 'leaf #6d9a3a, bark #7a5638, #c0452f', 6, (c) => { c.bars([[0, 0, 0], [0.03, 0.26, 0], [-0.02, 0.62, 0]], 0.26, 0.19, 1).bar([0, 0.48, 0], [0.3, 0.8, 0.04], 0.1, 1).bar([0, 0.42, 0], [-0.3, 0.76, 0], 0.1, 1); c.around(4, (a) => c.bar([0, 0.13, 0], [Math.cos(a) * 0.25, 0.01, Math.sin(a) * 0.25], 0.12, 1, { k: 1 }), 0.6); c.as('crown', () => crown(c, [0, 1.02, 0], 0.5)); c.look([0, 0.36, 0.1], 0.15, { eyes: 'big', drawn: false }).mark('top', [0, 1.56, 0], 0.4).mark('branch', [0.42, 0.78, 0.2], 0.3); }, undefined, { lend: (c) => { FEATURES.leaves(c, 3); FEATURES.roots(c, 4); } });
plant('pine, pine tree, fir, fir tree, spruce, christmas tree, conifer', `leaf #3f7a4e, bark #7a5638, ${GOLD}`, 7, (c) => { c.put('rod', [0, 0.16, 0], [0.18, 0.34, 0.18], 1); c.as('crown', () => { for (const [y, s, h] of [[0.5, 0.92, 0.58], [0.84, 0.72, 0.54], [1.16, 0.5, 0.54]] as const) c.put('cone', [0, y, 0], [s, h, s], 0); }); c.look([0, 0.5, 0.34], 0.2, { eyes: 'big', drawn: false }).mark('top', [0, 1.4, 0], 0.2); });
plant('palm, palm tree, coconut tree', 'leaf #5f9a3c, bark #a8794a, #6b4326', 6, (c) => { c.bars([[0, 0, 0], [0.05, 0.36, 0], [0.13, 0.72, 0], [0.25, 1.08, 0]], 0.2, 0.14, 1); c.as('crown', () => { c.around(8, (a, i) => c.out('leaf', [0.25, 1.08, 0], i % 2 ? 0.74 : 0.84, 0.27, 0.13, a, i % 2 ? 62 : 98, 0)).put('leaf', [0.25, 1.34, 0], [0.22, 0.56, 0.1], 0); c.put('ball', [0.32, 1.02, 0.1], [0.16, 0.16, 0.16], 2).put('ball', [0.2, 1.01, 0.12], [0.15, 0.15, 0.15], 2); }); c.mark('top', [0.25, 1.2, 0], 0.3); });
plant('willow, willow tree, weeping willow', 'leaf #8fae4a, bark #7a5a40, #6b8a35', 6, (c) => { c.bars([[0, 0, 0], [0.04, 0.34, 0], [0, 0.78, 0]], 0.24, 0.18, 1); c.as('crown', () => { c.put('ball', [0, 1.06, 0], [1.0, 0.54, 0.96], 0); c.around(9, (a, i) => c.put('egg', [Math.cos(a) * 0.48, 0.72 - (i % 2) * 0.05, Math.sin(a) * 0.46], [0.24, 0.72 + (i % 3) * 0.08, 0.2], i % 2 ? 0 : 'leaf #7a9a3c')); }); c.mark('top', [0, 1.32, 0], 0.5); });
plant('flower, daisy, sunflower, daffodil, poppy, blossom', '#f2b632, #6b3f24, leaf #5f9238', 0.4, (c) => { c.bars([[0, 0, 0], [0.03, 0.34, 0.01], [-0.01, 0.72, 0.02]], 0.075, 0.065, 2).put('leaf', [0.18, 0.28, 0.03], [0.2, 0.42, 0.07], 2, { r: [0, 0, -58] }).put('leaf', [-0.17, 0.42, 0.03], [0.18, 0.38, 0.07], 2, { r: [0, 0, 56] }); c.as('crown', () => c.at([0, 0.88, 0.06], [-14, 0, 0], 1, () => { c.around(11, (a) => c.put('leaf', [Math.cos(a) * 0.3, Math.sin(a) * 0.3, 0], [0.2, 0.4, 0.09], 0, { r: [0, 0, (a * 180) / Math.PI - 90] })); c.put('ball', [0, 0, 0.04], [0.42, 0.42, 0.18], 1); c.look([0, 0, 0.13], 0.17, { eyes: 'big', drawn: false, lid: 1 }); })); c.mark('top', [0, 1.3, 0.02], 0.2); }, undefined, { paint: 0, lend: (c) => { FEATURES.flowers(c, 4); } });
plant('tulip', '#c9485a, #e8a0a8, leaf #6a9a4a', 0.4, (c) => { c.bars([[0, 0, 0], [0.02, 0.4, 0], [0, 0.74, 0]], 0.08, 0.07, 2).put('leaf', [0.16, 0.36, 0.02], [0.17, 0.74, 0.08], 2, { r: [0, 0, -17] }).put('leaf', [-0.17, 0.3, 0.02], [0.16, 0.62, 0.08], 2, { r: [0, 0, 20] }); c.as('crown', () => { c.put('egg', [0, 0.92, 0], [0.42, 0.46, 0.4], 0); c.around(5, (a, i) => c.put('drop', [Math.cos(a) * 0.12, 1.02, Math.sin(a) * 0.12], [0.24, 0.46, 0.16], i % 2 ? 1 : 0, { r: [Math.sin(a) * 9, -(a * 180) / Math.PI + 90, -Math.cos(a) * 9] })); }); c.look([0, 0.92, 0.2], 0.16, { eyes: 'big', drawn: false }).mark('top', [0, 1.2, 0], 0.2); }, undefined, { paint: 0, lend: (c) => { FEATURES.flowers(c, 4); } });
plant('rose, rosebush, rose bush', '#b3324a, #d9647a, leaf #3f7a45', 0.6, (c) => { c.as('crown', () => crown(c, [0, 0.42, 0], 0.46, 2)); for (const [x, y, z] of [[0.05, 0.86, 0.12], [0.36, 0.56, 0.3], [-0.34, 0.6, 0.3], [0.02, 0.44, 0.5], [-0.2, 0.86, -0.1], [0.44, 0.74, -0.02], [-0.5, 0.36, 0.2]] as const) { c.put('ball', [x, y, z], [0.24, 0.22, 0.22], 0).put('ball', [x, y + 0.01, z + 0.09], [0.13, 0.13, 0.1], 1, { k: 1 }); } c.mark('top', [0, 0.92, 0], 0.4); c.look([0, 0.6, 0.46], 0.2, { eyes: 'big', drawn: false }); }, undefined, { paint: 0, lend: (c) => { FEATURES.flowers(c, 5); } });
plant('mushroom, toadstool, fungus', '#c23b2c, #f1e4c8, #fbf3e0', 0.3, (c) => { c.put('egg', [0, 0.28, 0], [0.4, 0.62, 0.4], 1).put('ring', [0, 0.44, 0], [0.42, 0.08, 0.42], 2); c.as('crown', () => { c.put('ball', [0, 0.66, 0], [1.06, 0.68, 1.06], 0).put('rod', [0, 0.54, 0], [0.9, 0.09, 0.9], '#e0cda6'); for (const [a, h, s] of [[0.5, 0.42, 0.2], [1.5, 0.62, 0.16], [2.5, 0.36, 0.2], [1.3, 0.2, 0.17], [2.2, 0.8, 0.13], [3.6, 0.5, 0.18], [5.4, 0.5, 0.18], [0.1, 0.18, 0.13]] as const) { const e = h * 1.3, r = Math.cos(e) * 0.52; c.put('ball', [Math.cos(a) * r, 0.66 + Math.sin(e) * 0.33, Math.sin(a) * r], [s, s * 0.62, s], 2); } }); c.look([0, 0.32, 0.19], 0.17, { eyes: 'big', drawn: false }).mark('top', [0, 1.0, 0], 0.6); }, [['near', 'sway', 'crown'], ['wave', 'hop'], ['slap', 'puff', 'crown']], { paint: 0, lend: (c) => { FEATURES.cap(c, 1); } });
plant('cactus, cacti', 'clay #5c9a5a, #c46a42, #e2708a', 0.4, (c) => { c.put('cup', [0, 0.19, 0], [0.62, 0.38, 0.62], 1).put('ring', [0, 0.35, 0], [0.68, 0.1, 0.68], 1); c.as('crown', () => { c.put('ball', [0, 0.82, 0], [0.42, 1.12, 0.42], 0); c.bars([[0.16, 0.74, 0], [0.4, 0.78, 0], [0.42, 1.02, 0]], 0.19, 0.18, 0).put('ball', [0.42, 1.1, 0], [0.19, 0.2, 0.19], 0).put('ball', [0.36, 0.76, 0], [0.22, 0.2, 0.2], 0).bars([[-0.16, 0.6, 0], [-0.36, 0.64, 0], [-0.38, 0.84, 0]], 0.17, 0.16, 0).put('ball', [-0.38, 0.92, 0], [0.17, 0.18, 0.17], 0).put('ball', [-0.33, 0.62, 0], [0.2, 0.18, 0.18], 0); for (let i = 0; i < 12; i++) { const a = i * 2.4, y = 0.5 + (i / 12) * 0.76, r = 0.2 * Math.sqrt(Math.max(0.1, 1 - ((y - 0.82) / 0.56) ** 2)); c.put('cone', [Math.cos(a) * r, y, Math.sin(a) * r], [0.035, 0.11, 0.035], '#f6efd6', { r: [Math.sin(a) * 90, 0, -Math.cos(a) * 90], k: 1 }); } c.put('star', [0.02, 1.4, 0.02], [0.24, 0.24, 0.1], 2, { r: [-70, 0, 0] }); }); c.look([0, 0.9, 0.2], 0.17, { eyes: 'big', drawn: false }).mark('top', [0, 1.38, 0], 0.2); }, [['touch', 'hop'], ['near', 'sway', 'crown'], ['wave', 'sway', 'crown']], { lend: (c) => { FEATURES.spikes(c, 10); } });
plant('bush, shrub, hedge, topiary', 'leaf #5c8f3e, bark #7a5638, #e2708a', 1, (c) => { c.as('crown', () => crown(c, [0, 0.42, 0], 0.5)); c.look([0, 0.5, 0.5], 0.22, { eyes: 'big', drawn: false }).mark('top', [0, 0.92, 0], 0.5); }, undefined, { lend: (c) => { FEATURES.leaves(c, 5); } });
plant('fern, bracken, grass, reed, reeds, bulrush, cattail', 'leaf #4f8f4a, leaf #6fa84f, #7a4a2c', 0.6, (c) => { c.as('crown', () => c.around(9, (a, i) => { c.out('leaf', [0, 0.02, 0], 0.66 + (i % 3) * 0.13, 0.21, 0.1, a, 34 + (i % 2) * 24, i % 2 ? 1 : 0); })); c.mark('top', [0, 0.6, 0], 0.4); });
plant('pumpkin, squash, gourd, jack o lantern', '#d9772e, #6a7f35, #e0853a', 0.3, (c) => { c.put('ball', [0, 0.35, 0], [0.7, 0.56, 0.68], 0); c.around(10, (a, i) => c.put('ball', [Math.cos(a) * 0.27, 0.35, Math.sin(a) * 0.25], [0.42, 0.68, 0.4], i % 2 ? 0 : 2)); c.bars([[0, 0.62, 0], [0.02, 0.78, 0], [0.1, 0.87, 0.02]], 0.12, 0.09, 1).put('leaf', [-0.16, 0.71, 0.08], [0.26, 0.34, 0.06], 1, { r: [-60, 0, 60] }); c.look([0, 0.4, 0.46], 0.27, { eyes: 'big', drawn: false }).mark('top', [0, 0.7, 0], 0.4); }, [['near', 'hop'], ['night', 'glow']]);
plant('acorn, nut, conker, chestnut, hazelnut', '#c08a45, wood #7a5230, leaf #6d9a3a', 0.05, (c) => { c.put('egg', [0, 0.42, 0], [0.68, 0.72, 0.68], 0, { r: [180, 0, 0] }).put('cone', [0, 0.05, 0], [0.16, 0.14, 0.16], 0, { r: [180, 0, 0] }).put('ball', [0, 0.68, 0], [0.78, 0.42, 0.78], 1).put('ring', [0, 0.6, 0], [0.8, 0.13, 0.8], 1).bar([0, 0.86, 0], [0.05, 1.04, 0], 0.09, 1).put('leaf', [0.22, 1.0, 0], [0.22, 0.38, 0.06], 2, { r: [0, 0, -68] }); c.look([0, 0.4, 0.31], 0.23, { eyes: 'big', drawn: false }).mark('top', [0, 0.9, 0], 0.4); }, [['wave', 'hop'], ['near', 'sway']]);
plant('leaf, seedling, sprout, seed, clover, lily pad, lilypad', 'leaf #7aa83f, #8a5a38, leaf #5f9238', 0.1, (c) => { c.put('ball', [0, 0.07, 0], [0.6, 0.22, 0.56], '#5b3f2c'); c.as('crown', () => { c.bars([[0, 0.1, 0], [0.02, 0.4, 0], [0, 0.66, 0]], 0.08, 0.06, 2).put('leaf', [0.24, 0.84, 0.02], [0.36, 0.62, 0.1], 0, { r: [0, 0, -50] }).put('leaf', [-0.22, 0.78, 0.02], [0.3, 0.52, 0.1], 0, { r: [0, 0, 54] }); }); c.mark('top', [0, 0.8, 0], 0.2); });

const food = (words: string, coat: string, real: number, plan: (c: Clay) => void, acts: Act[] = [['near', 'hop'], ['wave', 'sway']], more: Partial<Noun> = {}) => noun(words, coat, real, 'food', plan, { acts, ...more });
food('cake, birthday cake, wedding cake, gateau', '#f3dfc0, #d9647a, glow #ffc45a', 0.3, (c) => { c.put('rod', [0, 0.04, 0], [1.1, 0.05, 1.1], '#cfd9d8').put('rod', [0, 0.22, 0], [0.9, 0.34, 0.9], 0).put('ball', [0, 0.4, 0], [0.94, 0.16, 0.94], 1).put('rod', [0, 0.54, 0], [0.56, 0.28, 0.56], 0).put('ball', [0, 0.69, 0], [0.6, 0.14, 0.6], 1); c.around(8, (a) => c.put('drop', [Math.cos(a) * 0.44, 0.33, Math.sin(a) * 0.44], [0.13, 0.2, 0.1], 1, { k: 1, r: [180, 0, 0] })); for (const [x, z] of [[0, 0.13], [-0.15, -0.05], [0.15, -0.05]] as const) c.put('rod', [x, 0.84, z], [0.05, 0.22, 0.05], '#f3ead6').put('drop', [x, 1.0, z], [0.07, 0.13, 0.07], 2, { l: 'flame' }); c.look([0, 0.22, 0.45], 0.16, { eyes: 'big', drawn: false }).mark('top', [0, 0.77, 0], 0.4); }, [['always', 'sway', 'flame', 0.2], ['slap', 'puff'], ['wave', 'hop']], { paint: 1 });
food('cupcake, muffin, bun, fairy cake', '#e8a6b4, #b8683f, #c0452f', 0.1, (c) => { c.put('cup', [0, 0.24, 0], [0.74, 0.46, 0.74], 1); c.around(9, (a) => c.bar([Math.cos(a) * 0.27, 0.03, Math.sin(a) * 0.27], [Math.cos(a) * 0.37, 0.44, Math.sin(a) * 0.37], 0.05, '#d98f5c', { k: 1 })).put('ball', [0, 0.52, 0], [0.86, 0.34, 0.86], 0).put('ball', [0.02, 0.7, 0], [0.62, 0.3, 0.62], 0).put('ball', [-0.01, 0.86, 0], [0.38, 0.26, 0.38], 0).put('ball', [0.02, 1.03, 0], [0.18, 0.18, 0.18], 2); c.look([0, 0.52, 0.42], 0.2, { eyes: 'big', drawn: false }).mark('top', [0, 1.0, 0], 0.2); }, undefined, { paint: 0 });
food('pie, tart, quiche, pizza', '#d9a45a, #8a2f3f, #c98f45', 0.15, (c) => { c.at([0, 0.12, 0], [24, 0, 0], 1, () => { c.put('cup', [0, 0.18, 0], [1.1, 0.34, 1.1], '#8fa3a8').put('rod', [0, 0.34, 0], [0.98, 0.1, 0.98], 1); for (const x of [-0.27, 0, 0.27]) { const w = Math.sqrt(1 - (x / 0.5) ** 2) * 0.96; c.put('block', [x, 0.41, 0], [0.11, 0.06, w], 0).put('block', [0, 0.425, x], [w, 0.06, 0.11], 0); } c.put('ring', [0, 0.38, 0], [1.16, 0.15, 1.16], 0); }); c.put('wedge', [0, 0.1, -0.34], [0.5, 0.36, 0.3], `wood ${OAK}`, { r: [0, 180, 0], l: STAND }); c.mark('top', [0, 0.44, 0], 0.7).mark('spout', [0, 0.44, 0], 0.2); }, [['wave', 'puff'], ['slap', 'open'], ['near', 'hop']]);
food('cheese, cheddar', '#ecb93c, #d99a2a, #d99a2a', 0.15, (c) => { c.at([0, 0, 0], [0, 58, 0], 1, () => { c.put('wedge', [0, 0.3, 0], [0.6, 0.6, 1.0], 0); for (const [y, z, s] of [[0.36, -0.28, 0.2], [0.18, -0.06, 0.15], [0.13, 0.2, 0.11], [0.5, -0.4, 0.1], [0.16, -0.38, 0.12]] as const) c.two('ball', [0.3, y, z], [0.05, s, s], 1); for (const [x, z, s] of [[0.1, -0.2, 0.15], [-0.12, 0.05, 0.12], [0.04, 0.26, 0.09]] as const) c.put('ball', [x, 0.31 - z * 0.54, z], [s, 0.06, s], 1, { r: [28, 0, 0], k: 1 }); }); c.look([0.2, 0.28, 0.4], 0.16, { eyes: 'big', drawn: false }).mark('top', [-0.2, 0.5, 0], 0.3); });
food('apple, crab apple', '#c43a2e, wood #6b4326, leaf #6d9a3a', 0.08, (c) => { c.put('egg', [0, 0.38, 0], [0.82, 0.74, 0.78], 0, { r: [180, 0, 0] }).two('ball', [0.17, 0.52, 0], [0.46, 0.44, 0.6], 0).bar([0, 0.66, 0], [0.05, 0.94, 0], 0.06, 1).put('leaf', [0.2, 0.9, 0], [0.2, 0.36, 0.06], 2, { r: [0, 0, -62] }); c.look([0, 0.42, 0.37], 0.24, { eyes: 'big', drawn: false }).mark('top', [0, 0.72, 0], 0.4); });
food('banana, bananas', '#e8c23f, #8a6a2f, #f3e6b0', 0.15, (c) => { for (const [i, s] of [-1, 0, 1].entries()) c.bars([[s * 0.05, 1.0, -0.02 * i], [s * 0.2 - 0.12, 0.74, 0.06 + i * 0.05], [s * 0.26 - 0.12, 0.42, 0.1 + i * 0.06], [s * 0.24 + 0.04, 0.12, 0.08 + i * 0.05]], 0.2, 0.2, 0); c.put('rod', [0, 1.04, -0.02], [0.16, 0.18, 0.16], 1); c.look([-0.1, 0.5, 0.24], 0.15, { eyes: 'big', drawn: false }).mark('top', [0, 1.12, 0], 0.2); });
food('lemon, lime, orange fruit, peach fruit', '#ebc83f, leaf #6d9a3a, #b8902a', 0.08, (c) => { c.at([0, 0.36, 0], [0, 0, 14], 1, () => c.put('ball', [0, 0, 0], [0.92, 0.7, 0.68], 0).two('drop', [0.44, 0, 0], [0.24, 0.26, 0.24], 0, { r: [0, 0, -90] })); c.put('leaf', [-0.34, 0.62, 0], [0.2, 0.4, 0.06], 1, { r: [0, 0, 44] }); c.look([0, 0.38, 0.33], 0.22, { eyes: 'big', drawn: false }).mark('top', [0, 0.7, 0], 0.4); });
food('pear, avocado', '#b9b545, wood #6b4326, leaf #6d9a3a', 0.1, (c) => { c.put('ball', [0, 0.32, 0], [0.74, 0.64, 0.7], 0).put('ball', [0.02, 0.68, 0], [0.42, 0.52, 0.42], 0).bar([0.03, 0.9, 0], [0.08, 1.1, 0], 0.055, 1).put('leaf', [0.22, 1.05, 0], [0.18, 0.34, 0.06], 2, { r: [0, 0, -66] }); c.look([0, 0.4, 0.34], 0.22, { eyes: 'big', drawn: false }).mark('top', [0, 0.92, 0], 0.2); });
food('strawberry, raspberry, berry, blackberry', '#cf3b34, #f3d06a, leaf #5f9238', 0.04, (c) => { c.put('ball', [0, 0.54, 0], [0.8, 0.6, 0.76], 0).put('ball', [0, 0.3, 0], [0.5, 0.58, 0.48], 0); for (let i = 0; i < 14; i++) { const a = i * 2.4, t = (i + 0.5) / 14, y = 0.16 + t * 0.52, r = 0.395 * Math.sin(Math.min(1, t * 0.8 + 0.34) * 1.62); c.put('drop', [Math.cos(a) * r, y, Math.sin(a) * r * 0.95], [0.05, 0.08, 0.05], 1, { k: 1 }); } c.around(7, (a) => c.out('leaf', [0, 0.82, 0], 0.4, 0.2, 0.07, a, 104, 2)).bar([0, 0.82, 0], [0.04, 1.0, 0], 0.055, 2); c.look([0, 0.5, 0.35], 0.22, { eyes: 'big', drawn: false }).mark('top', [0, 0.86, 0], 0.4); });
food('cherry, cherries', '#b3263a, wood #6b4326, leaf #6d9a3a', 0.05, (c) => { c.put('ball', [-0.27, 0.24, 0.05], [0.48, 0.46, 0.46], 0).put('ball', [0.28, 0.22, -0.02], [0.46, 0.44, 0.44], 0).bars([[-0.26, 0.42, 0.05], [-0.16, 0.76, 0.02], [0.06, 1.02, 0]], 0.045, 0.045, 1).bars([[0.27, 0.4, -0.02], [0.2, 0.74, 0], [0.06, 1.02, 0]], 0.045, 0.045, 1).put('leaf', [0.28, 1.04, 0], [0.24, 0.46, 0.07], 2, { r: [0, 0, -84] }); c.look([-0.27, 0.26, 0.27], 0.15, { eyes: 'big', drawn: false }).mark('top', [0.05, 1.02, 0], 0.2); });
food('carrot, radish, turnip, beetroot, onion', '#e07b2c, leaf #5f9a3c, #b85c1e', 0.2, (c) => { c.at([0, 0.02, 0], [0, 0, 8], 1, () => { c.put('cone', [0, 0.46, 0], [0.42, 0.92, 0.42], 0, { r: [180, 0, 0] }).put('ball', [0, 0.86, 0], [0.42, 0.2, 0.42], 0); for (const [y, s] of [[0.68, 0.33], [0.5, 0.25], [0.34, 0.17]] as const) c.put('ring', [0, y, 0], [s * 1.14, 0.03, s * 1.14], 2, { k: 1 }); for (const a of [-26, 0, 24]) c.put('leaf', [Math.sin((a * Math.PI) / 180) * 0.24, 0.92 + Math.cos((a * Math.PI) / 180) * 0.24, 0], [0.19, 0.52, 0.08], 1, { r: [0, 0, -a] }); }); c.put('ball', [0, 0.05, 0], [0.5, 0.16, 0.46], '#5b3f2c').look([0, 0.66, 0.17], 0.15, { eyes: 'big', drawn: false }).mark('top', [-0.08, 1.2, 0], 0.2); });
food('bread, loaf, bap, baguette, toast', '#d6954a, #f0d9a8, #b87434', 0.2, (c) => { c.at([0, 0, 0], [0, -22, 0], 1, () => { c.put('block', [0, 0.2, 0], [1.1, 0.4, 0.56], 0).put('ball', [0, 0.38, 0], [1.16, 0.42, 0.62], 0); for (const x of [-0.32, 0, 0.32]) c.put('ball', [x, 0.55, 0], [0.09, 0.1, 0.42], 1, { r: [0, 24, 0] }); c.look([0, 0.28, 0.3], 0.19, { eyes: 'big', drawn: false }).mark('top', [0, 0.58, 0], 0.7); }); }, [['wave', 'puff'], ['near', 'hop']]);
food('ice cream, icecream, ice cream cone, sorbet', '#e8a6b4, #d9a45a, #8a4b32', 0.2, (c) => { c.put('cone', [0, 0.36, 0], [0.5, 0.74, 0.5], 1, { r: [180, 0, 0] }).put('ring', [0, 0.7, 0], [0.54, 0.09, 0.54], 1); for (let i = 0; i < 3; i++) c.put('ring', [0, 0.28 + i * 0.13, 0], [0.24 + i * 0.09, 0.025, 0.24 + i * 0.09], '#b87434', { k: 1 }); c.as('top', () => c.put('ball', [-0.12, 0.88, 0], [0.5, 0.46, 0.48], 0).put('ball', [0.17, 0.92, 0], [0.46, 0.44, 0.44], '#f3e6c6').put('ball', [0.02, 1.2, 0], [0.46, 0.42, 0.44], 2).put('ball', [0.04, 1.45, 0], [0.16, 0.16, 0.16], RED)); c.as(STAND, () => c.put('ring', [0, 0.2, 0], [0.36, 0.06, 0.36], `brass ${BRASS}`).put('rod', [0, 0.03, 0], [0.5, 0.06, 0.5], `brass ${BRASS}`).two('rod', [0.15, 0.11, 0], [0.04, 0.2, 0.04], `brass ${BRASS}`)); c.look([-0.02, 0.9, 0.25], 0.2, { eyes: 'big', drawn: false }).mark('top', [0.02, 1.4, 0], 0.2); }, [['slap', 'sway', 'top'], ['near', 'hop']], { paint: 0 });
food('pancake, pancakes, waffle', '#dda052, #f2cf7a, #b8651f', 0.1, (c) => { c.put('rod', [0, 0.03, 0], [1.2, 0.05, 1.2], '#dfe6e2'); for (let i = 0; i < 5; i++) c.put('rod', [c.about(0, 0) + (i % 2 ? 0.03 : -0.02), 0.12 + i * 0.115, i % 3 ? 0.02 : -0.02], [0.92 - i * 0.02, 0.13, 0.92 - i * 0.02], 0); c.put('ball', [0, 0.67, 0], [0.66, 0.08, 0.62], 2).two('drop', [0.32, 0.5, 0.3], [0.14, 0.36, 0.1], 2, { r: [180, 0, 0] }).put('block', [0.02, 0.74, 0.02], [0.24, 0.11, 0.22], 1, { r: [0, 24, 0] }); c.look([0, 0.36, 0.46], 0.18, { eyes: 'big', drawn: false }).mark('top', [0, 0.7, 0], 0.5); }, [['wave', 'hop'], ['near', 'sway']]);
food('doughnut, donut, bagel', '#d9a052, #e2708a, #f3ead6', 0.1, (c) => { c.at([0, 0.53, 0], [-14, 0, 0], 1, () => { c.put('ring', [0, 0, 0], [1.0, 1.0, 0.36], 0).put('ring', [0, 0, 0.055], [0.95, 0.95, 0.3], 1); const P = [GOLD, CREAM, TEAL, BLUE]; for (let i = 0; i < 12; i++) { const a = i * 2.4 + 0.3, r = 0.3 + (i % 3) * 0.045; c.put('rod', [Math.cos(a) * r, Math.sin(a) * r, 0.205], [0.035, 0.1, 0.035], P[i % 4], { r: [0, 0, i * 47], k: 1 }); } }); c.look([0, 0.8, 0.16], 0.13, { eyes: 'big', drawn: false }).mark('top', [0, 1.0, 0], 0.3); }, [['wave', 'spin'], ['near', 'hop']], { paint: 1 });
food('sandwich, burger, hamburger', '#e0b268, #7d9b3f, #c0452f', 0.12, (c) => { c.put('rod', [0, 0.13, 0], [0.94, 0.22, 0.94], 0).put('rod', [0, 0.29, 0], [0.98, 0.12, 0.98], '#7a4a2c').put('block', [0, 0.37, 0], [0.92, 0.05, 0.92], GOLD, { r: [0, 45, 0] }).put('rod', [0, 0.43, 0], [0.9, 0.08, 0.9], 2); c.around(8, (a) => c.put('ball', [Math.cos(a) * 0.42, 0.49, Math.sin(a) * 0.42], [0.32, 0.09, 0.3], 1)).put('ball', [0, 0.62, 0], [1.0, 0.48, 1.0], 0); for (let i = 0; i < 9; i++) { const a = i * 2.4, r = 0.1 + i * 0.03; c.put('drop', [Math.cos(a) * r, 0.86 - r * r * 0.75, Math.sin(a) * r], [0.045, 0.07, 0.03], CREAM, { r: [80, 0, 0], k: 1 }); } c.look([0, 0.62, 0.48], 0.2, { eyes: 'big', drawn: false }).mark('top', [0, 0.85, 0], 0.5); }, [['near', 'open'], ['wave', 'hop']]);
food('egg, easter egg, eggcup, egg cup, boiled egg', '#f3e4c8, #3f6d9e, #d9772e', 0.07, (c) => { c.put('cup', [0, 0.36, 0], [0.66, 0.38, 0.66], 1).put('rod', [0, 0.13, 0], [0.16, 0.2, 0.16], 1).put('rod', [0, 0.03, 0], [0.5, 0.07, 0.5], 1); c.as('egg', () => c.put('egg', [0, 0.7, 0], [0.62, 0.84, 0.62], 0)); c.look([0, 0.76, 0.3], 0.21, { eyes: 'big', drawn: false }).mark('top', [0, 1.1, 0], 0.3); }, [['near', 'sway', 'egg'], ['wave', 'hop', 'egg']], { paint: 1 });
food('lollipop, sweet, candy, lolly', '#c0452f, #f3e6c6, wood #efe2c4', 0.2, (c) => { c.put('rod', [0, 0.36, 0], [0.065, 0.72, 0.065], 2).put('ball', [0, 0.04, 0], [0.4, 0.1, 0.4], `wood ${OAK}`); c.as('crown', () => { c.put('rod', [0, 0.98, 0], [0.74, 0.74, 0.17], 1); for (const s of [0.72, 0.46, 0.22]) c.put('ring', [0, 0.98, 0], [s, s, 0.22], 0); }); c.look([0, 1.0, 0.11], 0.2, { eyes: 'big', drawn: false }).mark('top', [0, 1.35, 0], 0.2); }, [['wave', 'spin', 'crown'], ['near', 'sway', 'crown']], { paint: 0 });
food('soup, stew, porridge, tea, coffee, honey, jam', '#c9593f, #efe2c4, #d9943a', 0.12, (c) => { c.put('cup', [0, 0.26, 0], [1.0, 0.5, 1.0], 0).put('rod', [0, 0.4, 0], [0.86, 0.05, 0.86], 2).put('ring', [0, 0.36, 0], [0.98, 0.06, 0.98], 1, { k: 1 }); for (const [x, z, s] of [[0.14, 0.12, 0.14], [-0.16, 0.05, 0.12], [0.02, -0.18, 0.13]] as const) c.put('ball', [x, 0.43, z], [s, 0.08, s], '#7d9b3f'); c.bar([0.2, 0.44, -0.1], [0.62, 0.86, -0.24], 0.06, `wood ${PALE}`); c.look([0, 0.25, 0.44], 0.18, { eyes: 'big', drawn: false }).mark('top', [0, 0.45, 0], 0.7); }, [['wave', 'puff'], ['near', 'hop']], { paint: 0 });

/* ---------- the shelf: things that go ---------- */

const ride = (words: string, coat: string, real: number, plan: (c: Clay) => void, acts: Act[], more: Partial<Noun> = {}) => noun(words, coat, real, 'ride', plan, { acts, ...more });
/** A small clinker hull along x, open at the top. */
function hull(c: Clay, y: number, L: number, w: number): void { c.put('cup', [0, y, 0], [L * 0.86, 0.36, w], 0).put('drop', [L * 0.36, y + 0.03, 0], [0.34, L * 0.46, w * 0.72], 0, { r: [0, 0, -72] }).put('drop', [-L * 0.36, y + 0.02, 0], [0.34, L * 0.38, w * 0.72], 0, { r: [0, 0, 74] }).put('ring', [0, y + 0.15, 0], [L * 0.94, 0.07, w * 1.02], 1).put('ring', [0, y + 0.02, 0], [L * 0.84, 0.05, w * 0.94], 1, { k: 1 }).put('rod', [0, y + 0.07, 0], [L * 0.76, 0.05, w * 0.8], `wood ${PALE}`, { k: 1 }); }
ride('boat, sailboat, sailing boat, ship, yacht, dinghy', `wood #a85c34, wood ${PALE}, cloth #f3ead6`, 2.4, (c) => { c.at([0, 0, 0], [0, -20, 0], 1, () => { hull(c, 0.2, 1.3, 0.54); c.put('rod', [0, 0.84, 0], [0.06, 1.2, 0.06], 1); c.as('sail', () => { c.put('cloth', [0.02, 0.92, 0.06], [0.74, 0.74, 0.2], 2).bar([-0.42, 1.28, 0.03], [0.44, 1.28, 0.03], 0.05, 1).bar([-0.42, 0.54, 0.03], [0.44, 0.54, 0.03], 0.05, 1, { k: 1 }); }); c.put('wedge', [-0.14, 1.42, 0], [0.03, 0.17, 0.26], RED, { r: [0, -90, 0] }); c.look([0.02, 0.92, 0.14], 0.22, { eyes: 'big', drawn: false }).mark('inside', [0.3, 0.32, 0.06], 0.4).mark('top', [0.36, 0.34, 0.1], 0.42); }); }, [['wave', 'sway'], ['always', 'sway', undefined, 0.2], ['near', 'sway', 'sail']], { paint: 2, holds: true, lend: (c) => { afloat(c); } });
/** Set something in a hull of its own. */
function afloat(c: Clay): void { const b = c.box(), w = Math.max(b.max[0] - b.min[0], b.max[2] - b.min[2]); const s = c.skin; c.skin = [toneOf('wood #a85c34'), toneOf(`wood ${PALE}`)]; c.at([0, b.min[1] - w * 0.12, 0], [0, 0, 0], w * 1.05, () => hull(c, 0.1, 1.5, 0.95)); c.skin = s; }
ride('raft, float', `wood ${OAK}, cloth #f0dcb4, ${ROPE}`, 2, (c) => { c.at([0, 0, 0], [0, -22, 0], 1, () => { for (let i = 0; i < 6; i++) c.bar([-0.56 - (i % 2) * 0.05, 0.11, -0.37 + i * 0.148], [0.56 + ((i + 1) % 2) * 0.05, 0.11, -0.37 + i * 0.148], 0.155, i % 2 ? 'bark #8a5f3c' : 'bark #7a5236'); for (const x of [-0.36, 0.36]) c.put('block', [x, 0.2, 0], [0.09, 0.05, 0.94], 2); c.put('rod', [-0.1, 0.72, 0], [0.055, 1.1, 0.055], 0); c.as('sail', () => c.put('cloth', [-0.06, 0.9, 0.05], [0.66, 0.56, 0.17], 1)); c.mark('top', [0.3, 0.21, 0.08], 0.5).mark('inside', [0.3, 0.21, 0.08], 0.5); }); }, [['always', 'sway', undefined, 0.2], ['wave', 'hop']], { holds: true });
ride('cart, wagon, wheelbarrow, carriage, trolley', `wood ${OAK}, wood ${RED}, ${GOLD}`, 1.2, (c) => { c.at([0, 0, 0], [0, -24, 0], 1, () => { c.put('block', [0, 0.42, 0], [0.98, 0.1, 0.6], 0); for (const z of [0.29, -0.29]) c.put('block', [0, 0.56, z], [1.02, 0.24, 0.06], 0); for (const x of [-0.48, 0.48]) c.put('block', [x, 0.56, 0], [0.06, 0.24, 0.56], 0); c.as('wheel', () => { for (const [x, z] of [[-0.3, 0.39], [0.3, 0.39], [-0.3, -0.39], [0.3, -0.39]] as const) { c.put('ring', [x, 0.24, z], [0.48, 0.48, 0.09], 1).put('rod', [x, 0.24, z], [0.13, 0.13, 0.13], 2); if (z > 0) c.put('rod', [x, 0.24, z], [0.4, 0.045, 0.045], 1).put('rod', [x, 0.24, z], [0.045, 0.4, 0.045], 1); } }); c.bar([0.5, 0.4, 0.12], [1.0, 0.56, 0.12], 0.05, 0).bar([0.5, 0.4, -0.12], [1.0, 0.56, -0.12], 0.05, 0); c.look([0, 0.56, 0.32], 0.14, { eyes: 'big', drawn: false }).mark('inside', [0, 0.52, 0], 0.7).mark('top', [0, 0.5, 0], 0.74); }); }, [['wave', 'spin', 'wheel'], ['near', 'hop']], { paint: 1, holds: true, lend: (c) => { FEATURES.wheels(c, 4); } });
ride('car, automobile, taxi, van, bus, truck, lorry, tractor', `#c0452f, #a8cfd6, ${GOLD}`, 1.6, (c) => { c.at([0, 0, 0], [0, -30, 0], 1, () => { c.put('block', [0, 0.36, 0], [1.2, 0.3, 0.56], 0).two('ball', [0.44, 0.4, 0], [0.42, 0.36, 0.56], 0).put('block', [-0.06, 0.62, 0], [0.62, 0.34, 0.5], 0).put('ball', [-0.06, 0.78, 0], [0.7, 0.16, 0.56], 0).put('block', [-0.06, 0.64, 0], [0.5, 0.2, 0.53], 1).put('block', [-0.06, 0.64, 0], [0.65, 0.2, 0.4], 1).put('rod', [-0.06, 0.64, 0.262], [0.05, 0.24, 0.03], 0); c.as('wheel', () => { for (const [x, z] of [[-0.36, 0.28], [0.36, 0.28], [-0.36, -0.28], [0.36, -0.28]] as const) c.put('ring', [x, 0.18, z], [0.36, 0.36, 0.14], '#33302f').put('rod', [x, 0.18, z], [0.18, 0.18, 0.12], 2); }); for (const z of [0.16, -0.16]) c.put('ball', [0.62, 0.4, z], [0.12, 0.14, 0.14], 'glow #ffe0a0'); c.look([0.6, 0.4, 0], 0.18, { eyes: 'big', drawn: false }).mark('top', [-0.06, 0.86, 0], 0.5); }); }, [['wave', 'spin', 'wheel'], ['near', 'note', undefined, 57], ['slap', 'hop']], { paint: 0, lend: (c) => { FEATURES.wheels(c, 4); } });
ride('train, steam train, locomotive, steam engine, tram', `#2f6a52, brass ${GOLD}, #33302f`, 3, (c) => { c.at([0, 0, 0], [0, -28, 0], 1, () => { c.put('rod', [0.22, 0.52, 0], [0.86, 0.46, 0.46], 0).put('block', [-0.38, 0.62, 0], [0.42, 0.7, 0.56], 0).put('block', [-0.38, 1.0, 0], [0.54, 0.07, 0.66], 2).put('block', [-0.38, 0.72, 0], [0.24, 0.24, 0.585], 'glow #ffc870').put('block', [0.02, 0.27, 0], [1.24, 0.12, 0.5], 2); for (const x of [0.06, 0.4]) c.put('rod', [x, 0.52, 0], [0.05, 0.49, 0.49], 1); c.put('rod', [0.64, 0.52, 0], [0.05, 0.42, 0.42], 2).put('cup', [0.48, 0.9, 0], [0.26, 0.38, 0.26], 2).put('ball', [0.12, 0.8, 0], [0.22, 0.2, 0.22], 1).put('wedge', [0.72, 0.14, 0], [0.5, 0.2, 0.2], RED, { r: [0, 90, 0] }).put('ball', [0.68, 0.74, 0], [0.12, 0.13, 0.13], 'glow #ffe0a0'); c.as('wheel', () => { for (const z of [0.27, -0.27]) { c.put('ring', [-0.38, 0.2, z], [0.42, 0.42, 0.08], RED); for (const x of [0.06, 0.4]) c.put('ring', [x, 0.16, z], [0.32, 0.32, 0.08], RED); } }); c.look([0.67, 0.54, 0.02], 0.2, { eyes: 'big', drawn: false }).mark('top', [-0.38, 1.04, 0], 0.5).mark('spout', [0.48, 1.12, 0], 0.2); }); }, [['wave', 'puff'], ['wave', 'spin', 'wheel'], ['near', 'note', undefined, 69]], { paint: 0, lend: (c) => { FEATURES.wheels(c, 4); FEATURES.chimney(c, 1); } });
ride('hot air balloon, airship, zeppelin, blimp', `cloth #c0452f, cloth #f3e3c0, cloth #b07a42`, 5, (c) => { c.as('bag', () => { c.put('egg', [0, 1.06, 0], [0.7, 1.04, 0.7], 0, { r: [180, 0, 0] }); c.around(8, (a, i) => c.put('egg', [Math.cos(a) * 0.27, 1.08, Math.sin(a) * 0.27], [0.44, 0.98, 0.44], i % 2 ? 0 : 1, { r: [180, 0, 0] }), 0.3); c.put('ring', [0, 0.6, 0], [0.4, 0.09, 0.4], 0); }); c.around(4, (a) => c.bar([Math.cos(a) * 0.17, 0.58, Math.sin(a) * 0.17], [Math.cos(a) * 0.15, 0.28, Math.sin(a) * 0.15], 0.022, ROPE), 0.78).put('cup', [0, 0.16, 0], [0.42, 0.3, 0.42], 2).put('ring', [0, 0.3, 0], [0.45, 0.07, 0.45], `cloth ${DARK}`).put('drop', [0, 0.48, 0], [0.1, 0.18, 0.1], `glow ${AMBER}`); c.look([0, 1.12, 0.49], 0.26, { eyes: 'big', drawn: false }).mark('top', [0, 1.6, 0], 0.4).mark('inside', [0, 0.3, 0], 0.3); }, [['always', 'sway', undefined, 0.2], ['night', 'glow'], ['wave', 'hop']], { paint: 0, holds: true, lend: (c) => { FEATURES.balloons(c, 3); } });
ride('rocket, spaceship, space ship, spacecraft', `#ece4d2, #c0452f, ${GOLD}`, 6, (c) => { c.put('egg', [0, 0.76, 0], [0.56, 1.1, 0.56], 0).put('rod', [0, 0.42, 0], [0.5, 0.3, 0.5], 0).put('cone', [0, 1.36, 0], [0.36, 0.42, 0.36], 1).put('ring', [0, 0.36, 0], [0.55, 0.1, 0.55], 2).put('rod', [0, 0.86, 0.24], [0.28, 0.28, 0.1], '#8fc4cf').put('ring', [0, 0.86, 0.26], [0.34, 0.34, 0.1], 2); c.around(3, (a) => c.put('wedge', [Math.cos(a) * 0.33, 0.32, Math.sin(a) * 0.33], [0.07, 0.6, 0.36], 1, { r: [0, 90 - (a * 180) / Math.PI, 0] }), -Math.PI / 6 + 0.02); c.as('flame', () => c.put('drop', [0, 0.14, 0], [0.3, 0.42, 0.3], `glow ${AMBER}`, { r: [180, 0, 0] })); c.look([0, 0.62, 0.27], 0.15, { eyes: 'big', drawn: false }).mark('top', [0, 1.5, 0], 0.2).mark('spout', [0, 0.05, 0], 0.2); }, [['slap', 'hop'], ['wave', 'puff', 'flame'], ['night', 'glow']], { paint: 1, lend: (c) => { FEATURES.fins(c, 3); } });
ride('plane, aeroplane, airplane, biplane, helicopter, glider', `#d9772e, #f3e3c0, wood ${OAK}`, 3, (c) => { c.at([0, 0.62, 0], [0, 28, -6], 1, () => { c.put('egg', [0, 0, 0], [0.38, 1.1, 0.38], 0, { r: [90, 0, 0] }).put('block', [0, 0.23, 0.1], [1.5, 0.05, 0.32], 1).put('block', [0, -0.13, 0.1], [1.4, 0.05, 0.32], 1).two('rod', [0.52, 0.05, 0.12], [0.03, 0.36, 0.03], 2).put('block', [0, 0.05, -0.5], [0.54, 0.04, 0.2], 1).put('wedge', [0, 0.18, -0.5], [0.05, 0.3, 0.24], 0); c.as('prop', () => c.put('ball', [0, 0, 0.58], [0.14, 0.14, 0.14], 2).put('leaf', [0, 0.2, 0.6], [0.12, 0.42, 0.04], 2).put('leaf', [0, -0.2, 0.6], [0.12, 0.42, 0.04], 2, { r: [0, 0, 180] })); c.put('ball', [0, 0.15, -0.12], [0.24, 0.2, 0.28], '#8fc4cf').two('ring', [0.16, -0.3, 0.24], [0.06, 0.2, 0.2], '#33302f'); c.look([0, 0.04, 0.5], 0.14, { eyes: 'big', drawn: false }); }); c.as(STAND, () => c.put('rod', [0, 0.26, 0], [0.05, 0.5, 0.05], `brass ${BRASS}`).put('rod', [0, 0.03, 0], [0.44, 0.07, 0.44], `wood ${OAK}`)); c.mark('top', [0, 0.9, 0], 0.4); }, [['always', 'spin', 'prop', 1], ['wave', 'sway'], ['near', 'puff']], { paint: 0, lend: (c) => { FEATURES.propeller(c, 1); } });
ride('submarine, sub', `#e3b341, brass #b8683f, ${RED}`, 3, (c) => { c.at([0, 0, 0], [0, -26, 0], 1, () => { c.put('ball', [0, 0.38, 0], [1.24, 0.6, 0.56], 0).put('rod', [-0.04, 0.72, 0], [0.32, 0.26, 0.28], 0).bars([[0.02, 0.8, 0], [0.02, 1.08, 0], [0.18, 1.1, 0]], 0.075, 0.09, 1); for (const x of [-0.24, 0.06, 0.36]) c.put('ring', [x, 0.42, 0.26 - Math.abs(x) * 0.08], [0.22, 0.22, 0.09], 1).put('ball', [x, 0.42, 0.255 - Math.abs(x) * 0.08], [0.15, 0.15, 0.06], '#8fc4cf'); c.as('prop', () => c.put('ball', [-0.66, 0.38, 0], [0.12, 0.12, 0.12], 1).put('leaf', [-0.68, 0.54, 0], [0.06, 0.3, 0.17], 2).put('leaf', [-0.68, 0.22, 0], [0.06, 0.3, 0.17], 2, { r: [180, 0, 0] })); c.put('wedge', [-0.46, 0.64, 0], [0.05, 0.24, 0.24], 2, { r: [0, 90, 0] }).two('block', [0, 0.06, 0.16], [0.7, 0.06, 0.08], 1).look([0.5, 0.42, 0.18], 0.16, { eyes: 'big', drawn: false }).mark('top', [-0.04, 0.86, 0], 0.3); }); }, [['always', 'spin', 'prop', 0.7], ['wave', 'spit'], ['near', 'hop']], { paint: 0 });
ride('bicycle, bike, tricycle, unicycle, scooter', `#2f8480, #33302f, ${GOLD}`, 1.1, (c) => { c.at([0, 0, 0], [0, -20, 0], 1, () => { c.as('wheel', () => { for (const x of [-0.46, 0.46]) { c.put('ring', [x, 0.34, 0], [0.68, 0.68, 0.075], 1); for (const a of [20, 80, 140]) c.put('rod', [x, 0.34, 0], [0.02, 0.6, 0.02], '#c8d0cf', { r: [0, 0, a] }); c.put('rod', [x, 0.34, 0], [0.1, 0.1, 0.12], 2); } }); c.bar([-0.46, 0.34, 0], [-0.14, 0.76, 0], 0.055, 0).bar([-0.46, 0.34, 0], [-0.02, 0.32, 0], 0.05, 0).bar([-0.02, 0.32, 0], [-0.16, 0.82, 0], 0.06, 0).bar([-0.02, 0.32, 0], [0.32, 0.74, 0], 0.06, 0).bar([-0.14, 0.72, 0], [0.32, 0.76, 0], 0.055, 0).bar([0.46, 0.34, 0], [0.3, 0.94, 0], 0.055, 0).bar([0.3, 0.94, -0.2], [0.3, 0.94, 0.2], 0.05, 1).put('ball', [-0.18, 0.88, 0], [0.32, 0.1, 0.18], `cloth ${OAK}`).put('ball', [0.36, 0.86, 0], [0.13, 0.13, 0.13], 'glow #ffe0a0').put('cup', [0.46, 1.02, 0], [0.26, 0.2, 0.28], 'cloth #c9964f'); c.mark('top', [-0.18, 0.92, 0], 0.26); }); }, [['wave', 'spin', 'wheel'], ['near', 'note', undefined, 81]], { paint: 0, lend: (c) => { FEATURES.wheels(c, 2); } });
ride('sledge, sleigh, sled, skateboard, skates', `wood ${OAK}, ${RED}, brass ${GOLD}`, 0.8, (c) => { c.at([0, 0, 0], [0, -28, 0], 1, () => { for (const z of [-0.24, 0.24]) c.bars([[-0.58, 0.04, z], [0.4, 0.04, z], [0.62, 0.14, z], [0.66, 0.34, z], [0.52, 0.42, z]], 0.07, 0.06, 1); for (const x of [-0.4, 0, 0.36]) c.bar([x, 0.05, 0.24], [x, 0.26, 0.2], 0.05, 1).bar([x, 0.05, -0.24], [x, 0.26, -0.2], 0.05, 1); for (const z of [-0.19, -0.065, 0.065, 0.19]) c.put('block', [-0.04, 0.3, z], [1.06, 0.06, 0.11], 0); c.bars([[0.58, 0.36, 0], [0.8, 0.2, 0.06], [0.92, 0.32, 0.12]], 0.025, 0.025, ROPE, { k: 1 }); c.mark('top', [-0.04, 0.34, 0], 0.7).mark('inside', [-0.04, 0.34, 0], 0.7); }); }, [['wave', 'hop'], ['touch', 'sway']], { paint: 1, holds: true });

/* ---------- the shelf: places ---------- */

const house = (words: string, coat: string, real: number, plan: (c: Clay) => void, acts: Act[] = [['night', 'glow'], ['near', 'open', 'door'], ['wave', 'puff']], more: Partial<Noun> = {}) => noun(words, coat, real, 'house', plan, { acts, ...more });
const WINDOW = 'glow #ffc566';
function window(c: Clay, p: V, w: number, h: number, frame: Look): void { const [x, y, z] = p; c.put('block', [x, y, z], [w, h, 0.05], WINDOW).put('block', [x, y - h * 0.56, z + 0.02], [w * 1.35, h * 0.14, 0.09], frame).put('block', [x, y, z + 0.022], [w * 0.1, h, 0.04], frame).put('block', [x, y, z + 0.022], [w, h * 0.09, 0.04], frame); }
function door(c: Clay, p: V, w: number, h: number, look: Look): void { const [x, y, z] = p; c.as('door', () => c.put('block', [x, y + h * 0.42, z], [w, h * 0.84, 0.05], look).put('rod', [x, y + h * 0.8, z], [w, w, 0.05], look).put('ball', [x + w * 0.3, y + h * 0.45, z + 0.04], [w * 0.16, w * 0.16, w * 0.16], `brass ${GOLD}`)); }
function gable(c: Clay, y: number, w: number, d: number, rise: number, look: Look): void { const a = (Math.atan2(rise, w / 2) * 180) / Math.PI, l = Math.hypot(rise, w / 2) * 1.16; c.two('block', [w * 0.26, y + rise * 0.48, 0], [l, 0.09, d], look, { r: [0, 0, -a] }).put('rod', [0, y + rise * 1.02, 0], [0.1, 0.1, d * 1.03], look); }
house('house, cottage, cabin, hut, home, lodge, barn, shed, inn, pub, school, bakery', `clay #ecd9b4, wood #a8482f, wood ${DARK}`, 5, (c) => { c.at([0, 0, 0], [0, -18, 0], 1, () => { c.put('block', [0, 0.34, 0], [0.88, 0.68, 0.72], 0).put('wedge', [0.215, 0.82, 0], [0.7, 0.34, 0.45], 0, { r: [0, 90, 0] }).put('wedge', [-0.215, 0.82, 0], [0.7, 0.34, 0.45], 0, { r: [0, -90, 0] }); gable(c, 0.66, 0.92, 0.94, 0.42, 1); c.put('block', [0.26, 1.08, -0.12], [0.17, 0.42, 0.19], `stone ${STONE}`).put('block', [0.26, 1.29, -0.12], [0.23, 0.07, 0.25], `stone ${STONE}`); door(c, [-0.2, 0, 0.37], 0.24, 0.48, 2); window(c, [0.2, 0.36, 0.365], 0.22, 0.24, 2); window(c, [0, 0.82, 0.35], 0.16, 0.16, 2); c.put('block', [0, 0.03, 0.04], [0.98, 0.07, 0.86], `stone ${STONE}`); c.look([0, 0.58, 0.37], 0.2, { eyes: 'big', drawn: false }).mark('top', [0, 1.12, 0.05], 0.3).mark('spout', [0.26, 1.34, -0.12], 0.15); }); }, undefined, { paint: 1, lend: (c) => { FEATURES.house(c, 1); } });
house('lighthouse, light house, beacon', `#f3ead6, ${RED}, glow #ffd27a`, 12, (c) => { c.put('rod', [0, 0.05, 0], [0.8, 0.12, 0.8], `stone ${STONE}`); const W = [0.58, 0.525, 0.47, 0.415, 0.36]; W.forEach((w, i) => c.put('rod', [0, 0.2 + i * 0.205, 0], [w, 0.215, w], i % 2 ? 1 : 0)); c.put('rod', [0, 1.16, 0], [0.54, 0.07, 0.54], `wood ${DARK}`).put('ring', [0, 1.3, 0], [0.54, 0.035, 0.54], `wood ${DARK}`); c.around(8, (a) => c.put('rod', [Math.cos(a) * 0.255, 1.24, Math.sin(a) * 0.255], [0.03, 0.13, 0.03], `wood ${DARK}`, { k: 1 })); c.as('lamp', () => c.put('rod', [0, 1.35, 0], [0.3, 0.3, 0.3], 2)); c.put('cone', [0, 1.62, 0], [0.46, 0.28, 0.46], 1).put('ball', [0, 1.77, 0], [0.09, 0.09, 0.09], `brass ${GOLD}`); door(c, [0, 0.1, 0.29], 0.19, 0.3, `wood ${DARK}`); c.put('block', [0, 0.64, 0.235], [0.1, 0.14, 0.04], WINDOW); c.look([0, 0.84, 0.21], 0.25, { eyes: 'big', drawn: false }).mark('top', [0, 1.8, 0], 0.2); }, [['night', 'glow', 'lamp', 1], ['wave', 'glow', 'lamp', 1], ['near', 'open', 'door']], { paint: 1, lend: (c) => { FEATURES.lantern(c, 1); } });
house('castle, palace, fort, fortress, keep', `stone #b3aea2, #3f6d9e, wood ${DARK}`, 9, (c) => { c.put('block', [0, 0.32, 0], [0.96, 0.62, 0.7], 0); for (const x of [-0.36, -0.12, 0.12, 0.36]) c.put('block', [x, 0.68, 0.3], [0.13, 0.13, 0.11], 0); for (const [x, z] of [[-0.5, 0.34], [0.5, 0.34], [-0.46, -0.32], [0.46, -0.32]] as const) c.put('rod', [x, z > 0 ? 0.46 : 0.6, z], [0.32, z > 0 ? 0.92 : 1.2, 0.32], 0).put('cone', [x, z > 0 ? 1.12 : 1.4, z], [0.44, 0.44, 0.44], 1); c.put('rod', [0, 0.72, -0.1], [0.36, 1.0, 0.36], 0).put('cone', [0, 1.46, -0.1], [0.48, 0.54, 0.48], 1).bar([0, 1.66, -0.1], [0, 1.96, -0.1], 0.03, 2); c.as('flag', () => c.put('cloth', [0.14, 1.88, -0.1], [0.26, 0.15, 0.06], `cloth ${RED}`)); c.as('door', () => c.put('block', [0, 0.19, 0.36], [0.27, 0.36, 0.05], 2).put('rod', [0, 0.37, 0.36], [0.27, 0.27, 0.05], 2)); for (const x of [-0.5, 0.5]) c.put('block', [x, 0.62, 0.5], [0.08, 0.17, 0.04], WINDOW); c.put('block', [0, 1.0, 0.08], [0.09, 0.18, 0.04], WINDOW); c.look([0, 0.52, 0.36], 0.18, { eyes: 'big', drawn: false }).mark('top', [0, 1.7, -0.1], 0.2); }, [['night', 'glow'], ['near', 'open', 'door'], ['always', 'sway', 'flag', 0.5]], { paint: 1, lend: (c) => { FEATURES.battlements(c, 6); FEATURES.flag(c, 1); } });
house('turret, tower, watchtower, watch tower, bell tower, belfry', `stone #b3a894, #a8482f, wood ${DARK}`, 8, (c) => { c.put('rod', [0, 0.58, 0], [0.54, 1.16, 0.54], 0).put('rod', [0, 1.18, 0], [0.7, 0.22, 0.7], 0).put('cone', [0, 1.58, 0], [0.8, 0.62, 0.8], 1).put('ball', [0, 1.9, 0], [0.08, 0.08, 0.08], `brass ${GOLD}`); door(c, [0, 0, 0.265], 0.22, 0.36, 2); for (const [x, y] of [[0, 0.76], [-0.18, 1.18], [0.18, 1.18]] as const) c.put('block', [x, y, y > 1 ? 0.31 : 0.265], [0.11, 0.18, 0.05], WINDOW); c.look([0, 0.8, 0.27], 0.2, { eyes: 'big', drawn: false }).mark('top', [0, 1.86, 0], 0.2); }, undefined, { paint: 1, lend: (c) => { FEATURES.battlements(c, 6); } });
house('tent, tipi, teepee, wigwam, marquee, yurt, circus', `cloth #e6cf9f, cloth ${RED}, wood ${OAK}`, 2.2, (c) => { c.put('cone', [0, 0.62, 0], [1.24, 1.24, 1.2], 0).put('ring', [0, 0.36, 0], [1.08, 0.09, 1.05], 1).put('ring', [0, 0.62, 0], [0.82, 0.08, 0.8], 1); for (const [a, b] of [[-0.12, 0.05], [0.12, -0.04], [0.01, 0.12]] as const) c.bar([-a * 0.4, 1.1, -b * 0.4], [a * 1.3, 1.48, b * 1.3], 0.045, 2); c.as('door', () => c.two('cloth', [0.15, 0.32, 0.55], [0.17, 0.56, 0.08], 1, { r: [-20, 0, 16] })); c.put('cone', [0, 0.28, 0.42], [0.34, 0.6, 0.34], 'glow #d98a3a'); c.look([0, 0.76, 0.27], 0.16, { eyes: 'big', drawn: false }).mark('top', [0, 1.3, 0], 0.2); }, [['night', 'glow'], ['near', 'sway', 'door'], ['wave', 'puff']], { paint: 1 });
house('well, wishing well', `stone #a5a198, #a8482f, wood ${OAK}`, 1.8, (c) => { c.put('rod', [0, 0.24, 0], [0.84, 0.48, 0.84], 0).put('ring', [0, 0.48, 0], [0.92, 0.17, 0.92], 0).put('rod', [0, 0.5, 0], [0.56, 0.08, 0.56], '#1f3a40'); c.two('rod', [0.37, 0.86, 0], [0.08, 0.82, 0.08], 2); gable(c, 1.16, 0.88, 0.66, 0.32, 1); c.as('wheel', () => c.put('rod', [0, 0.98, 0], [0.8, 0.1, 0.1], 2).bars([[0.42, 0.98, 0], [0.54, 0.98, 0], [0.54, 0.84, 0]], 0.045, 0.045, `brass ${BRASS}`)); c.bar([0, 0.98, 0], [0, 0.74, 0], 0.03, ROPE).put('cup', [0, 0.64, 0], [0.22, 0.22, 0.22], 2); c.look([0, 0.26, 0.42], 0.2, { eyes: 'big', drawn: false }).mark('top', [0, 1.5, 0], 0.4).mark('inside', [0, 0.52, 0], 0.5); }, [['wave', 'spin', 'wheel'], ['slap', 'spit'], ['touch', 'note', undefined, 50]], { paint: 1, holds: true });
house('bridge, footbridge, arch', `stone #a5a198, wood ${OAK}, ${GOLD}`, 3, (c) => { c.at([0, 0, 0], [0, -20, 0], 1, () => { for (let i = 0; i < 9; i++) { const t = (i / 8) * 2 - 1, y = 0.42 * (1 - t * t) + 0.08; c.put('block', [t * 0.82, y, 0], [0.27, 0.2, 0.54], i % 2 ? 0 : 'stone #979389', { r: [0, 0, (-Math.atan(1.02 * t) * 180) / Math.PI] }); if (i % 2 === 0) for (const z of [0.22, -0.22]) c.put('rod', [t * 0.82, y + 0.25, z], [0.06, 0.38, 0.06], 1); } for (const z of [0.22, -0.22]) for (let i = 0; i < 4; i++) { const p = (t: number): V => [t * 0.82, 0.42 * (1 - t * t) + 0.48, z]; c.bar(p(i / 2 - 1), p((i + 1) / 2 - 1), 0.05, 1); } c.mark('top', [0, 0.6, 0], 0.5); }); }, [['wave', 'hop'], ['touch', 'note', undefined, 47]]);
house('birdhouse, bird house, nest box, birdbox, bird box, dovecote', `wood ${OAK}, #a8482f, wood ${DARK}`, 0.4, (c) => { c.put('rod', [0, 0.3, -0.04], [0.09, 0.62, 0.09], 2).put('ball', [0, 0.04, -0.04], [0.42, 0.12, 0.4], 'moss #6d9a3a').put('block', [0, 0.82, 0], [0.52, 0.5, 0.44], 0).put('wedge', [0.128, 1.14, 0], [0.42, 0.2, 0.26], 0, { r: [0, 90, 0] }).put('wedge', [-0.128, 1.14, 0], [0.42, 0.2, 0.26], 0, { r: [0, -90, 0] }); gable(c, 1.04, 0.58, 0.62, 0.28, 1); c.put('rod', [0, 0.88, 0.215], [0.2, 0.2, 0.03], '#241a14').put('ring', [0, 0.88, 0.225], [0.26, 0.26, 0.05], 0).bar([0, 0.68, 0.2], [0, 0.68, 0.38], 0.045, 2); c.look([0, 0.9, 0.23], 0.16, { eyes: 'big', drawn: false }).mark('top', [0, 1.36, 0], 0.3).mark('hold', [0, 0.72, 0.36], 0.2); }, [['wave', 'note', undefined, 78], ['near', 'sway'], ['slap', 'hop']], { paint: 1 });
house('door, gate, doorway, portal', `#3f7a72, wood ${OAK}, brass ${GOLD}`, 2.1, (c) => { c.at([0, 0, 0], [0, -20, 0], 1, () => { c.two('block', [0.42, 0.62, 0], [0.13, 1.24, 0.2], 1); c.around(1, () => { for (let i = 0; i < 5; i++) { const a = ((i + 0.5) / 5) * Math.PI; c.put('block', [Math.cos(a) * 0.42, 1.2 + Math.sin(a) * 0.4, 0], [0.28, 0.14, 0.2], 1, { r: [0, 0, (a * 180) / Math.PI - 90] }); } }); c.as('door', () => c.put('block', [0, 0.62, 0], [0.74, 1.2, 0.09], 0).put('rod', [0, 1.2, 0], [0.74, 0.74, 0.09], 0).put('ball', [0.26, 0.66, 0.08], [0.1, 0.1, 0.1], 2).put('rod', [0, 1.1, 0.045], [0.26, 0.26, 0.04], WINDOW).two('block', [0.1, 0.42, 0.05], [0.015, 0.7, 0.03], `wood ${DARK}`, { k: 1 })); c.put('block', [0, 0.03, 0.08], [1.0, 0.07, 0.44], `stone ${STONE}`); c.look([0, 0.86, 0.05], 0.24, { eyes: 'big', drawn: false }).mark('top', [0, 1.7, 0], 0.4); }); }, [['near', 'open', 'door'], ['slap', 'note', undefined, 45], ['night', 'glow']], { paint: 0, lend: (c) => { FEATURES.door(c, 1); } });
house('flag, banner, pennant, flagpole', `cloth ${RED}, wood ${OAK}, brass ${GOLD}`, 2.4, (c) => { c.put('rod', [-0.3, 0.76, 0], [0.075, 1.5, 0.075], 1).put('ball', [-0.3, 1.54, 0], [0.13, 0.13, 0.13], 2).put('ball', [-0.3, 0.04, 0], [0.5, 0.16, 0.46], `stone ${STONE}`); c.as('flag', () => c.put('cloth', [0.1, 1.2, 0], [0.76, 0.52, 0.2], 0).put('star', [0.1, 1.2, 0.09], [0.26, 0.26, 0.05], `clay ${CREAM}`)); c.mark('top', [-0.3, 1.6, 0], 0.1); }, [['always', 'sway', 'flag', 0.5], ['wave', 'sway', 'flag']], { paint: 0, lend: (c) => { FEATURES.flag(c, 1); } });
house('signpost, sign post, sign, fence', `wood ${OAK}, wood ${PALE}, wood ${DARK}`, 1.8, (c) => { c.put('rod', [0, 0.72, 0], [0.12, 1.44, 0.12], 'bark #7a5236').put('cone', [0, 1.5, 0], [0.17, 0.18, 0.17], 2); for (const [y, s, t] of [[1.24, 1, 5], [0.96, -1, -4], [0.7, 1, -7]] as const) c.at([s * 0.16, y, 0.09], [0, s * -8, t], 1, () => { c.put('block', [s * 0.12, 0, 0], [0.62, 0.2, 0.06], s > 0 ? 0 : 1).put('wedge', [s * 0.5, 0, 0], [0.06, 0.16, 0.17], s > 0 ? 0 : 1, { k: 2 }); c.bar([s * -0.1, 0.02, 0.04], [s * 0.34, 0.02, 0.04], 0.03, 2, { k: 1 }); c.put('drop', [s * 0.48, 0, 0], [0.2, 0.24, 0.055], s > 0 ? 0 : 1, { r: [0, 0, s * -90] }); }); c.put('ball', [0, 0.03, 0], [0.5, 0.15, 0.46], 'moss #6d9a3a'); c.mark('top', [0, 1.56, 0], 0.2).look([0, 1.24, 0.14], 0.12, { eyes: 'big', drawn: false }); }, [['wave', 'sway'], ['near', 'sway']]);
house('mailbox, letterbox, post box, postbox, letter box', `#b8382c, brass ${GOLD}, wood ${OAK}`, 1.1, (c) => { c.at([0, 0, 0], [0, -26, 0], 1, () => { c.put('block', [0, 0.36, 0], [0.12, 0.72, 0.12], 2).put('block', [0, 0.84, 0], [0.44, 0.28, 0.72], 0).put('rod', [0, 0.97, 0], [0.44, 0.44, 0.72], 0); c.as('door', () => c.put('rod', [0, 0.97, 0.37], [0.4, 0.4, 0.04], 0).put('block', [0, 0.84, 0.37], [0.4, 0.26, 0.04], 0).put('ball', [0, 1.06, 0.41], [0.07, 0.07, 0.06], 1)); c.put('block', [0, 0.95, 0.4], [0.24, 0.035, 0.03], '#33211a'); c.as('flag', () => c.bar([0.25, 0.86, -0.1], [0.25, 1.22, -0.1], 0.035, 1).put('block', [0.25, 1.2, 0], [0.03, 0.13, 0.2], GOLD)); c.look([0, 0.98, 0.39], 0.18, { eyes: 'big', drawn: false }).mark('top', [0, 1.2, 0], 0.4).mark('inside', [0, 0.9, 0.3], 0.3); }); c.put('ball', [0, 0.03, 0], [0.44, 0.13, 0.4], 'moss #6d9a3a'); }, [['near', 'open', 'door'], ['wave', 'hop', 'flag'], ['slap', 'hop']], { paint: 0 });
house('nest, bird nest', 'bark #a8794a, bark #8a5f38, #a8d4cf', 0.2, (c) => { c.put('cup', [0, 0.22, 0], [0.98, 0.42, 0.98], 0); for (const [y, s, t] of [[0.1, 0.8, 4], [0.22, 0.98, -5], [0.34, 1.08, 3], [0.4, 1.02, -6]] as const) c.put('ring', [0, y, 0], [s, 0.13, s], y > 0.3 ? 1 : 0, { r: [t, 0, t] }); for (let i = 0; i < 8; i++) { const a = i * 2.4; c.bar([Math.cos(a) * 0.5, 0.3, Math.sin(a) * 0.5], [Math.cos(a + 0.8) * 0.6, 0.48, Math.sin(a + 0.8) * 0.58], 0.035, 1, { k: 1 }); } c.as('fill', () => { for (const [x, z, r] of [[-0.16, 0.08, 12], [0.16, 0.1, -16], [0.0, -0.14, 4]] as const) c.put('egg', [x, 0.42, z], [0.27, 0.36, 0.27], 2, { r: [0, 0, r] }); }); c.look([0, 0.26, 0.52], 0.16, { eyes: 'big', drawn: false }).mark('inside', [0, 0.36, 0], 0.62).mark('top', [0, 0.5, 0], 0.62); }, [['near', 'hop', 'fill'], ['wave', 'note', undefined, 81]], { holds: true });
house('igloo, snow house', '#e9f0f1, #c9dadf, #bcd0d6', 2, (c) => { c.at([0, 0, 0], [0, -24, 0], 1, () => { c.put('ball', [0, 0.4, 0], [1.3, 0.8, 1.24], 0).put('rod', [0, 0.2, 0], [1.28, 0.4, 1.22], 0).put('rod', [0, 0.26, 0.56], [0.52, 0.5, 0.5], 0).put('rod', [0, 0.26, 0.81], [0.34, 0.34, 0.05], '#2f4a5c').put('ring', [0, 0.26, 0.8], [0.56, 0.52, 0.12], 1).put('block', [0, 0.05, 0.7], [0.5, 0.1, 0.34], 0); for (const [y, s] of [[0.2, 1.31], [0.46, 1.3], [0.64, 1.06]] as const) c.put('ring', [0, y, 0], [s, 0.04, s * 0.96], 2); c.look([0, 0.62, 0.42], 0.17, { eyes: 'big', drawn: false }).mark('top', [0, 0.79, 0], 0.5); }); }, [['near', 'puff'], ['wave', 'hop']]);
house('merry go round, carousel, roundabout, bandstand', `cloth ${RED}, cloth #f3e3c0, brass ${GOLD}`, 3.4, (c) => { c.put('rod', [0, 0.06, 0], [1.4, 0.12, 1.4], `wood ${OAK}`); c.as('wheel', () => { c.put('rod', [0, 0.6, 0], [0.13, 1.0, 0.13], 2).put('cone', [0, 1.36, 0], [1.5, 0.52, 1.5], 0).put('rod', [0, 1.12, 0], [1.42, 0.12, 1.42], 1); c.around(5, (a, i) => { const x = Math.cos(a) * 0.52, z = Math.sin(a) * 0.52, y = i % 2 ? 0.46 : 0.62, L = ['#f3ead6', '#9c6238', '#6d6f86', '#c98a4a', '#d9b9a0'][i]; c.put('rod', [x, 0.6, z], [0.035, 1.0, 0.035], 2); c.at([x, y, z], [0, -(a * 180) / Math.PI, 0], 1.25, () => { c.put('ball', [0, 0, 0], [0.15, 0.17, 0.34], L).put('egg', [0, 0.13, 0.16], [0.1, 0.24, 0.11], L, { r: [26, 0, 0] }).put('ball', [0, 0.22, 0.25], [0.09, 0.1, 0.19], L).put('drop', [0, 0.0, -0.19], [0.06, 0.18, 0.06], 0, { r: [200, 0, 0], k: 1 }); }); }, 1.2); }); c.put('ball', [0, 1.64, 0], [0.12, 0.12, 0.12], 2); c.mark('top', [0, 1.68, 0], 0.2); }, [['always', 'spin', 'wheel', 0.2], ['wave', 'note', undefined, 74], ['near', 'note', undefined, 71]], { paint: 0 });
house('beehive, hive, bee hive, skep', 'cloth #dcae52, #4a3020, wood #9a6438', 0.6, (c) => { c.put('block', [0, 0.1, 0], [0.96, 0.09, 0.8], 2).two('rod', [0.34, 0.05, 0.24], [0.09, 0.14, 0.09], 2).two('rod', [0.34, 0.05, -0.24], [0.09, 0.14, 0.09], 2); for (const [y, s] of [[0.24, 0.8], [0.4, 0.84], [0.56, 0.78], [0.71, 0.64], [0.84, 0.44]] as const) c.put('ring', [0, y, 0], [s, 0.21, s], 0).put('rod', [0, y, 0], [s * 0.7, 0.17, s * 0.7], 0); c.put('ball', [0, 0.95, 0], [0.24, 0.18, 0.24], 0).put('ball', [0, 0.27, 0.36], [0.2, 0.2, 0.12], 1); c.as('bees', () => { for (const [x, y, z] of [[0.52, 0.72, 0.24], [-0.5, 0.5, 0.34], [0.2, 1.12, 0.2]] as const) c.put('ball', [x, y, z], [0.13, 0.1, 0.1], GOLD).put('ball', [x + 0.05, y, z], [0.06, 0.1, 0.1], '#33211a').put('leaf', [x, y + 0.08, z], [0.08, 0.12, 0.02], 'clay #d7ecec', { r: [0, 0, 24], k: 1 }); }); c.look([0, 0.56, 0.38], 0.2, { eyes: 'big', drawn: false }).mark('top', [0, 1.04, 0], 0.3); }, [['always', 'spin', 'bees', 0.2], ['near', 'note', undefined, 45], ['slap', 'hop', 'bees']]);
house('treehouse, tree house', 'leaf #6d9a3a, bark #7a5638, wood #b57a42', 6, (c) => { c.bars([[0, 0, 0], [0.03, 0.4, -0.02], [0, 0.9, -0.06]], 0.3, 0.22, 1).bar([0, 0.5, 0], [0.34, 0.72, 0.1], 0.1, 1).bar([0, 0.5, 0], [-0.34, 0.72, 0.1], 0.1, 1); c.as('crown', () => crown(c, [0, 1.36, -0.12], 0.46)); c.put('block', [0, 0.74, 0.12], [0.9, 0.07, 0.62], 2).put('block', [0, 0.98, 0.14], [0.52, 0.44, 0.42], 'wood #cf9a5c'); gable(c, 1.18, 0.6, 0.54, 0.24, `wood ${RED}`); door(c, [-0.1, 0.78, 0.36], 0.17, 0.32, `wood ${DARK}`); window(c, [0.14, 1.0, 0.355], 0.13, 0.15, `wood ${DARK}`); for (const s of [-1, 1]) c.bar([0.36 + s * 0.07, 0, 0.5], [0.34 + s * 0.07, 0.8, 0.4], 0.035, `wood ${PALE}`); for (let i = 1; i < 5; i++) c.bar([0.29, i * 0.16, 0.5 - i * 0.02], [0.43, i * 0.16, 0.5 - i * 0.02], 0.03, `wood ${PALE}`); c.mark('top', [0, 1.8, 0], 0.3); });
box('birdbath, bird bath', 'stone #a8a69c, #7cc6cc, #c9793e', 0.9, (c) => { c.put('rod', [0, 0.06, 0], [0.54, 0.12, 0.54], 0).put('egg', [0, 0.36, 0], [0.26, 0.62, 0.26], 0).put('cup', [0, 0.74, 0], [0.96, 0.24, 0.96], 0).put('rod', [0, 0.8, 0], [0.82, 0.04, 0.82], 1); const b = bare(sculpt(NOUNS.get('robin')!, c.r, 1)); trimTo(b, 12); if (b.face) drawFace(b, MOODS.plain); setAt(b, [0.32, 0.86, 0.05], 0.4, 0.36); c.take(b, 'bird'); c.look([0, 0.74, 0.46], 0.14, { eyes: 'big', drawn: false }).mark('top', [0, 0.86, 0], 0.6).mark('inside', [0, 0.84, 0], 0.6); }, { acts: [['wave', 'spit'], ['near', 'hop', 'bird'], ['wave', 'note', undefined, 78]], paint: undefined });
box('snow globe, snowglobe', '#3f6d9e, #cfe6ea, #f3f1ea', 0.15, (c) => { c.put('rod', [0, 0.12, 0], [0.86, 0.24, 0.86], 0).put('ring', [0, 0.24, 0], [0.84, 0.1, 0.84], `brass ${GOLD}`).put('ball', [0, 0.3, 0], [0.76, 0.3, 0.76], 2).put('cone', [0.12, 0.62, 0.02], [0.32, 0.46, 0.32], `leaf ${FERN}`).put('cone', [0.12, 0.8, 0.02], [0.24, 0.32, 0.24], `leaf ${FERN}`).put('block', [-0.16, 0.5, 0.06], [0.22, 0.2, 0.2], 'clay #ecd9b4').put('cone', [-0.16, 0.68, 0.06], [0.32, 0.2, 0.3], RED); c.as('snow', () => { for (const [x, y, z] of [[-0.28, 0.86, 0.1], [0, 0.98, 0.16], [0.3, 0.9, 0.08], [-0.1, 0.8, 0.28], [0.32, 0.62, 0.22], [-0.34, 0.6, 0.16]] as const) c.put('ball', [x, y, z], [0.05, 0.05, 0.05], 2); }); for (const r of [0, 60, 120]) c.put('ring', [0, 0.64, 0], [0.92, 0.92, 0.03], `brass ${GOLD}`, { r: [0, r, 0], k: r ? 1 : 0 }); c.mark('top', [0, 1.1, 0], 0.3); }, { acts: [['slap', 'spin', 'snow'], ['near', 'sway']] });
box('radio, wireless, television, tv, telly', `wood ${OAK}, ${CREAM}, brass ${GOLD}`, 0.4, (c) => { c.put('block', [0, 0.4, 0], [1.0, 0.66, 0.42], 0).put('rod', [-0.2, 0.42, 0.21], [0.44, 0.44, 0.05], 1).put('ring', [-0.2, 0.42, 0.22], [0.48, 0.48, 0.07], 2); for (const y of [0.32, 0.42, 0.52]) c.put('rod', [-0.2, y, 0.25], [0.32, 0.03, 0.03], `wood ${DARK}`); c.put('block', [0.27, 0.54, 0.215], [0.3, 0.14, 0.04], 'glow #ffc566').put('rod', [0.18, 0.3, 0.23], [0.13, 0.13, 0.07], 2).put('rod', [0.37, 0.3, 0.23], [0.13, 0.13, 0.07], 2).two('ball', [0.36, 0.05, 0], [0.13, 0.11, 0.3], `wood ${DARK}`).bar([0.38, 0.72, -0.1], [0.6, 1.2, -0.12], 0.025, 2).put('ball', [0.61, 1.22, -0.12], [0.07, 0.07, 0.07], 2); c.look([0.04, 0.44, 0.24], 0.2, { eyes: 'big', drawn: false }).mark('top', [0, 0.74, 0], 0.7); }, { acts: [['near', 'note', undefined, 62], ['wave', 'note', undefined, 66], ['night', 'glow']], paint: undefined });

/* ---------- the shelf: sky ---------- */

const sky = (words: string, coat: string, real: number, plan: (c: Clay) => void, acts: Act[], more: Partial<Noun> = {}) => noun(words, coat, real, 'sky', plan, { acts, ...more });
function puffs(c: Clay, y: number, k: number, look: Look = 0): void { for (const [x, dy, z, s] of [[0, 0.1, 0, 0.62], [0.34, 0, 0.02, 0.46], [-0.34, 0.01, 0.02, 0.48], [0.16, 0.02, 0.17, 0.42], [-0.15, 0.0, 0.17, 0.42], [0.58, -0.06, 0, 0.28], [-0.58, -0.06, 0, 0.3]] as const) c.put('ball', [x * k, y + dy * k, z * k], [s * k * 1.08, s * k * 0.94, s * k], look); }
sky('cloud, raincloud, rain cloud, rain, storm, thundercloud, fog, mist, weather', `cloth #dfe6ea, ${WATER}, glow #ffd25e`, 3, (c) => { c.as('cloud', () => puffs(c, 1.0, 0.9)); c.as('rain', () => { for (const [x, y, z] of [[-0.3, 0.56, 0.04], [-0.06, 0.42, 0.1], [0.2, 0.58, 0], [0.36, 0.36, 0.06], [-0.2, 0.24, 0.02], [0.08, 0.16, 0.04]] as const) c.put('drop', [x, y, z], [0.1, 0.2, 0.1], 1); }); c.as(STAND, () => c.bar([0, 0.04, -0.14], [0, 0.86, -0.1], 0.045, `brass ${BRASS}`).put('ball', [0, 0.03, -0.06], [0.72, 0.08, 0.5], WATER)); c.look([0, 1.04, 0.32], 0.22, { eyes: 'big', drawn: false }).mark('top', [0, 1.34, 0], 0.5).mark('spout', [0, 0.7, 0], 0.4); }, [['wave', 'spit'], ['always', 'sway', 'cloud', 0.2], ['slap', 'note', undefined, 40]], { lend: (c) => { FEATURES.cloud(c, 1); } });
sky('sun, sunshine, sunrise', `glow #ffc53d, glow #ff9a3a, brass ${BRASS}`, 4, (c) => { c.at([0, 0.72, 0], [0, 0, 0], 1, () => { c.as('rays', () => c.around(10, (a, i) => c.put('cone', [Math.cos(a) * 0.47, Math.sin(a) * 0.47, -0.02], [0.2, i % 2 ? 0.22 : 0.32, 0.14], '#e8892e', { r: [0, 0, (a * 180) / Math.PI - 90] }))); c.put('ball', [0, 0, 0], [0.76, 0.76, 0.42], 0); c.look([0, 0, 0.2], 0.27, { eyes: 'bead', lid: '#f0a62e' }); }); c.as(STAND, () => c.put('rod', [0, 0.16, -0.06], [0.06, 0.32, 0.06], 2).put('rod', [0, 0.03, -0.04], [0.4, 0.07, 0.36], `wood ${OAK}`)); c.mark('top', [0, 1.1, 0], 0.4); }, [['always', 'spin', 'rays', 0.1], ['wave', 'glow'], ['near', 'hop']], { lend: (c) => { FEATURES.rays(c, 10); } });
sky('moon, crescent moon, crescent', 'glow #ffe9b0, #d9c48a, brass #a8b0b3', 3, (c) => { c.at([0, 0.78, 0], [0, 0, 0], 1, () => { for (let i = 0; i < 8; i++) { const t = i / 7, a = (-122 + (t - Math.sin(t * Math.PI * 2) * 0.045) * 244) * (Math.PI / 180), s = 0.2 + 0.26 * Math.pow(Math.sin(t * Math.PI), 0.8); c.put('ball', [0.14 - Math.cos(a) * (0.5 - s * 0.24), Math.sin(a) * (0.6 - s * 0.24), 0], [s, s, 0.12 + s * 0.4], 0); } c.look([-0.18, 0.05, 0.14], 0.14, { eyes: 'bead', gap: 0.3, drawn: false }); c.as('star', () => c.bar([0.2, 0.5, 0], [0.24, 0.1, 0], 0.015, 2).put('star', [0.25, -0.02, 0.02], [0.27, 0.27, 0.09], 'glow #ffd25e')); }); c.as(STAND, () => c.put('rod', [0.0, 0.1, 0], [0.05, 0.2, 0.05], 2).put('rod', [0, 0.03, 0], [0.4, 0.07, 0.36], `wood ${OAK}`)); c.mark('top', [0, 1.35, 0], 0.2); }, [['night', 'glow'], ['always', 'sway', 'star', 0.4], ['wave', 'note', undefined, 69]], { lend: (c) => { FEATURES.star(c, 1); } });
sky('star, shooting star, comet, starfish', `glow #ffd25e, #e8892e, brass ${BRASS}`, 1, (c) => { c.as('star', () => c.put('star', [0, 0.72, 0], [1.02, 1.02, 0.34], 0)); c.as(STAND, () => c.put('rod', [0, 0.14, -0.04], [0.06, 0.3, 0.06], 2).put('rod', [0, 0.03, -0.02], [0.42, 0.07, 0.38], `wood ${OAK}`)); c.look([0, 0.72, 0.16], 0.2, { eyes: 'bead' }).mark('top', [0, 1.22, 0], 0.2); }, [['wave', 'spin', 'star'], ['night', 'glow'], ['slap', 'hop']], { lend: (c) => { FEATURES.star(c, 1); } });
sky('rainbow', '#c0452f, #e3b341, #3f7fa0', 5, (c) => { const P = ['#c9483a', '#e39a3a', '#e8cf5a', '#5f9a5a', '#4a7fb0']; P.forEach((p, k) => { const R = 0.86 - k * 0.105, n = k > 2 ? 5 : 6; for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI, b = ((i + 1) / n) * Math.PI; c.bar([Math.cos(a) * R, 0.12 + Math.sin(a) * R, 0], [Math.cos(b) * R, 0.12 + Math.sin(b) * R, 0], 0.125, p); } }); for (const s of [-1, 1]) for (const [x, y, z, d] of [[0.68, 0.16, 0.04, 0.44], [0.92, 0.13, 0, 0.32], [0.46, 0.12, 0.04, 0.3]] as const) c.put('ball', [s * x, y, z], [d, d * 0.8, d * 0.9], 'cloth #eef1f0'); c.mark('top', [0, 1.04, 0], 0.4); c.look([0, 0.98, 0.07], 0.1, { eyes: 'big', drawn: false }); }, [['wave', 'glow'], ['near', 'sway'], ['wave', 'note', undefined, 66]]);
sky('planet, saturn, globe, world, earth, asteroid', `#d9945a, brass ${GOLD}, #e8c79a`, 5, (c) => { c.at([0, 0.78, 0], [0, 0, 18], 1, () => { c.as('planet', () => c.put('ball', [0, 0, 0], [0.8, 0.8, 0.8], 0).put('ball', [0, 0.1, 0], [0.8, 0.15, 0.8], 2).put('ball', [0, -0.15, 0], [0.77, 0.1, 0.77], '#b8683f')); c.as('ring', () => c.put('ring', [0, 0, 0], [1.44, 0.045, 1.44], 1).put('ring', [0, 0, 0], [1.22, 0.04, 1.22], '#c9b48a')); }); c.as(STAND, () => c.put('rod', [0, 0.2, 0], [0.06, 0.4, 0.06], `brass ${BRASS}`).put('rod', [0, 0.03, 0], [0.44, 0.07, 0.44], `wood ${OAK}`)); c.look([0, 0.84, 0.39], 0.22, { eyes: 'big', drawn: false }).mark('top', [0, 1.2, 0], 0.4); }, [['always', 'spin', 'planet', 0.2], ['wave', 'sway', 'ring'], ['near', 'hop']], { paint: 0 });
sky('lightning, thunderbolt, thunder, bolt', 'glow #ffd640, cloth #6d7a8c, #33302f', 3, (c) => { c.as('cloud', () => puffs(c, 1.22, 0.8, 1)); c.as('bolt', () => c.bar([0.14, 1.06, 0.08], [-0.12, 0.66, 0.08], 0.17, 0).bar([-0.14, 0.68, 0.08], [0.16, 0.6, 0.08], 0.13, 0).bar([0.14, 0.62, 0.08], [-0.1, 0.06, 0.08], 0.2, 0, {}, 'cone')); c.look([0, 1.26, 0.3], 0.2, { eyes: 'big', drawn: false }).mark('top', [0, 1.54, 0], 0.4); }, [['slap', 'glow', undefined, 1], ['wave', 'hop'], ['slap', 'note', undefined, 38]]);
sky('snowflake, snow, ice, icicle, frost', '#d9ecf2, #a8cfe0, brass #a8b0b3', 0.5, (c) => { c.at([0, 0.72, 0], [0, 0, 0], 1, () => c.as('star', () => { for (const a of [0, 60, 120]) { c.put('rod', [0, 0, 0], [0.09, 1.1, 0.09], 0, { r: [0, 0, a] }); for (const s of [-1, 1]) { const q = (a * Math.PI) / 180, p: V = [-Math.sin(q) * 0.34 * s, Math.cos(q) * 0.34 * s, 0]; for (const t of [-1, 1]) { const e = q + (s > 0 ? 0 : Math.PI) + t * 0.85; c.bar(p, [p[0] - Math.sin(e) * 0.22, p[1] + Math.cos(e) * 0.22, 0], 0.06, 1); } } } c.put('star', [0, 0, 0], [0.3, 0.3, 0.14], 0); })); c.as(STAND, () => c.put('rod', [0, 0.1, 0], [0.05, 0.2, 0.05], 2).put('rod', [0, 0.03, 0], [0.38, 0.07, 0.34], `wood ${OAK}`)); c.mark('top', [0, 1.26, 0], 0.2).look([0, 0.72, 0.08], 0.13, { eyes: 'big', drawn: false }); }, [['wave', 'spin', 'star'], ['wave', 'note', undefined, 81]]);

/* ---------- the shelf: toys and tools ---------- */

const toy = (words: string, coat: string, real: number, plan: (c: Clay) => void, acts: Act[], more: Partial<Noun> = {}) => noun(words, coat, real, 'play', plan, { paint: 0, acts, ...more });
toy('kite', 'cloth #c0452f, cloth #e3b341, cloth #3f6d9e', 0.9, (c) => { c.at([0.06, 0.98, 0], [-8, -10, -14], 1, () => { c.as('kite', () => { for (const [x, y, l] of [[0, 0.27, 0], [0.27, 0, 1], [-0.27, 0, 1], [0, -0.27, 0]] as const) c.put('block', [x, y, 0], [0.385, 0.385, 0.04], l, { r: [0, 0, 45] }); c.bar([0, 0.56, 0.035], [0, -0.58, 0.035], 0.035, `wood ${OAK}`).bar([-0.55, 0, 0.035], [0.55, 0, 0.035], 0.035, `wood ${OAK}`); c.look([0, 0.04, 0.03], 0.2, { eyes: 'big', drawn: false }); }); }); c.as('tail', () => { const p: V[] = [[-0.08, 0.42, 0], [0.14, 0.3, 0.02], [-0.1, 0.18, 0.03], [0.16, 0.08, 0.05]]; c.bars(p, 0.025, 0.02, ROPE); for (const [i, q] of p.slice(1).entries()) c.put('cone', [q[0] + 0.07, q[1], q[2]], [0.09, 0.14, 0.05], i % 2 ? 1 : 2, { r: [0, 0, 90] }).put('cone', [q[0] - 0.07, q[1], q[2]], [0.09, 0.14, 0.05], i % 2 ? 1 : 2, { r: [0, 0, -90] }); }); c.as(STAND, () => c.put('rod', [0.12, 0.03, 0], [0.34, 0.06, 0.34], `wood ${OAK}`).bar([0.12, 0.05, -0.05], [0.08, 0.8, -0.04], 0.035, `wood ${OAK}`)); c.mark('top', [0.1, 1.4, 0], 0.2); }, [['always', 'sway', 'tail', 0.5], ['wave', 'sway', 'kite'], ['near', 'hop']]);
toy('ball, beach ball, football, marble, balls', '#c0452f, #f3e3c0, #3f6d9e', 0.3, (c) => { c.put('ball', [0, 0.5, 0], [1.0, 1.0, 1.0], 1); c.around(3, (a, i) => c.put('ball', [Math.cos(a) * 0.17, 0.5, Math.sin(a) * 0.17], [0.7, 0.99, 0.7], i ? (i === 1 ? 2 : GOLD) : 0), 1.2); c.put('ball', [0, 0.99, 0], [0.2, 0.06, 0.2], 1); c.look([0, 0.56, 0.5], 0.26, { eyes: 'big', drawn: false }).mark('top', [0, 1.0, 0], 0.5); }, [['wave', 'hop'], ['touch', 'hop'], ['near', 'spin']]);
toy('spinning top, spinner, top toy', `#c0452f, #e3b341, wood ${PALE}`, 0.15, (c) => { c.at([0, 0, 0], [0, 0, 9], 1, () => { c.put('cone', [0, 0.32, 0], [0.92, 0.64, 0.92], 0, { r: [180, 0, 0] }).put('rod', [0, 0.66, 0], [0.96, 0.12, 0.96], 1).put('ball', [0, 0.73, 0], [0.86, 0.3, 0.86], 0).put('ring', [0, 0.4, 0], [0.66, 0.08, 0.66], 1).put('rod', [0, 0.98, 0], [0.11, 0.34, 0.11], 2).put('ball', [0, 1.16, 0], [0.18, 0.15, 0.18], 2); c.look([0, 0.66, 0.47], 0.17, { eyes: 'big', drawn: false }).mark('top', [0, 1.2, 0], 0.2); }); }, [['always', 'spin', undefined, 0.7], ['wave', 'hop'], ['near', 'note', undefined, 69]]);
toy('rocking horse, rockinghorse, hobby horse', `wood #c98a4a, ${RED}, wood ${DARK}`, 0.9, (c) => { c.at([0, 0, 0], [0, 58, 0], 1, () => { for (const x of [-0.18, 0.18]) c.bars([[x, 0.24, -0.62], [x, 0.07, -0.34], [x, 0.03, 0], [x, 0.07, 0.34], [x, 0.24, 0.62]], 0.075, 0.075, 1); for (const z of [0.24, -0.24]) c.two('rod', [0.15, 0.3, z], [0.1, 0.5, 0.1], 0, { r: [z > 0 ? -8 : 8, 0, 0] }); c.put('ball', [0, 0.62, 0], [0.4, 0.4, 0.78], 0).put('ball', [0, 0.8, -0.02], [0.32, 0.12, 0.36], 1).bar([0, 0.66, 0.26], [0, 1.06, 0.42], 0.24, 0).put('egg', [0, 1.1, 0.54], [0.22, 0.46, 0.22], 0, { r: [68, 0, 0] }).two('cone', [0.07, 1.3, 0.4], [0.09, 0.17, 0.07], 0); for (const [y, z] of [[1.2, 0.32], [1.04, 0.22], [0.88, 0.15]] as const) c.put('ball', [0, y, z], [0.12, 0.22, 0.16], 2); c.put('drop', [0, 0.6, -0.46], [0.16, 0.46, 0.16], 2, { r: [196, 0, 0] }).two('ball', [0.105, 1.14, 0.54], [0.05, 0.06, 0.06], EYE); c.mark('top', [0, 0.86, -0.02], 0.4); }); }, [['always', 'sway', undefined, 0.5], ['touch', 'sway'], ['near', 'note', undefined, 57]], { paint: 1 });
toy('seesaw, see saw, teeter totter', `#c0452f, wood ${OAK}, ${GOLD}`, 0.7, (c) => { c.at([0, 0, 0], [0, -20, 0], 1, () => { c.put('cone', [0, 0.24, 0], [0.4, 0.52, 0.44], 1).put('rod', [0, 0.42, 0], [0.12, 0.12, 0.46], 2); c.as('plank', () => c.at([0, 0.5, 0], [0, 0, 11], 1, () => { c.put('block', [0, 0, 0], [1.6, 0.085, 0.32], 0); for (const s of [-1, 1]) c.bar([s * 0.5, 0.02, 0], [s * 0.5, 0.26, 0], 0.045, 2).bar([s * 0.5, 0.26, -0.12], [s * 0.5, 0.26, 0.12], 0.045, 2).put('ball', [s * 0.68, 0.06, 0], [0.24, 0.09, 0.28], 'cloth #f3e3c0'); })); c.mark('top', [0.66, 0.72, 0], 0.3); }); }, [['always', 'sway', 'plank', 0.35], ['touch', 'sway', 'plank'], ['slap', 'hop']]);
toy('swing, rope swing, hammock', `wood ${OAK}, #c0452f, ${ROPE}`, 2.2, (c) => { c.at([0, 0, 0], [0, -20, 0], 1, () => { for (const x of [-0.62, 0.62]) c.bar([x, 1.3, 0], [x * 1.12, 0, 0.34], 0.09, 'bark #7a5236').bar([x, 1.3, 0], [x * 1.12, 0, -0.34], 0.09, 'bark #7a5236'); c.bar([-0.76, 1.3, 0], [0.76, 1.3, 0], 0.1, 'bark #7a5236'); c.as('seat', () => c.bar([-0.24, 1.3, 0], [-0.24, 0.42, 0], 0.03, 2).bar([0.24, 1.3, 0], [0.24, 0.42, 0], 0.03, 2).put('block', [0, 0.4, 0], [0.64, 0.07, 0.26], 1)); c.mark('top', [0, 0.44, 0], 0.44).mark('inside', [0, 0.44, 0], 0.44); }); }, [['always', 'sway', 'seat', 0.3], ['touch', 'sway', 'seat'], ['wave', 'sway', 'seat']], { paint: 1 });
toy('slide, helter skelter', `#e3b341, wood ${OAK}, ${RED}`, 2, (c) => { c.at([0, 0, 0], [0, -34, 0], 1, () => { for (const z of [-0.17, 0.17]) c.bar([-0.56, 0, z], [-0.4, 1.02, z], 0.07, 1); for (let i = 0; i < 5; i++) c.bar([-0.54 + i * 0.03, 0.16 + i * 0.19, -0.17], [-0.54 + i * 0.03, 0.16 + i * 0.19, 0.17], 0.045, 2); c.put('block', [-0.32, 1.0, 0], [0.3, 0.06, 0.42], 1); const A = -48; c.put('block', [0.14, 0.58, 0], [1.08, 0.05, 0.36], 0, { r: [0, 0, A] }).put('block', [0.66, 0.13, 0], [0.42, 0.05, 0.36], 0, { r: [0, 0, -7] }); for (const z of [-0.19, 0.19]) c.put('block', [0.16, 0.63, z], [1.1, 0.14, 0.045], 2, { r: [0, 0, A] }).put('block', [0.68, 0.17, z], [0.42, 0.12, 0.045], 2, { r: [0, 0, -7] }); for (const z of [-0.19, 0.19]) c.bar([-0.44, 1.0, z], [-0.44, 1.32, z], 0.05, 1).bar([-0.44, 1.3, z], [-0.18, 1.18, z], 0.05, 1); c.mark('top', [-0.32, 1.04, 0], 0.34); }); }, [['touch', 'note', undefined, 69], ['wave', 'hop'], ['near', 'sway']]);
toy('dice, die, blocks, building blocks, puzzle', '#f3ead6, #33211a, #c0452f', 0.05, (c) => { c.at([0, 0, 0], [0, -28, 0], 1, () => { c.put('block', [0, 0.36, 0], [0.7, 0.7, 0.7], 0); for (const [x, y] of [[-0.17, 0.53], [0.17, 0.53], [0, 0.36], [-0.17, 0.19], [0.17, 0.19]] as const) c.put('ball', [x, y, 0.35], [0.13, 0.13, 0.05], 1); for (const [x, z] of [[-0.16, 0.16], [0.16, -0.16], [0, 0]] as const) c.put('ball', [x, 0.71, z], [0.13, 0.05, 0.13], 2); for (const [y, z] of [[0.52, -0.16], [0.2, 0.16]] as const) c.put('ball', [0.35, y, z], [0.05, 0.13, 0.13], 1); c.look([0, 0.4, 0.36], 0.22, { eyes: 'big', drawn: false }).mark('top', [0, 0.72, 0], 0.6); }); }, [['slap', 'hop'], ['wave', 'spin']], { paint: undefined });
toy('jack in the box, jack in a box, jester', `#3f7a72, #c0452f, ${GOLD}`, 0.4, (c) => { c.at([0, 0, 0], [0, -14, 0], 1, () => { c.put('block', [0, 0.27, 0], [0.66, 0.52, 0.62], 0).put('star', [0, 0.27, 0.32], [0.34, 0.34, 0.05], 2).put('block', [0, 0.74, -0.34], [0.66, 0.44, 0.06], 0, { r: [-14, 0, 0] }).bars([[0.34, 0.3, 0], [0.46, 0.3, 0], [0.46, 0.42, 0]], 0.045, 0.045, 2).put('ball', [0.47, 0.46, 0], [0.1, 0.1, 0.1], 1); c.as('jack', () => { for (let i = 0; i < 4; i++) c.put('ring', [i % 2 ? 0.02 : -0.02, 0.57 + i * 0.09, 0], [0.25, 0.055, 0.25], '#c9d0cf', { r: [i % 2 ? 9 : -9, 0, 0] }); c.put('ball', [0, 1.06, 0.02], [0.4, 0.38, 0.38], '#f0d4b4').put('ball', [0, 1.02, 0.22], [0.1, 0.1, 0.1], RED).put('cone', [0.18, 1.3, 0], [0.24, 0.42, 0.24], 1, { r: [0, 0, -42] }).put('cone', [-0.18, 1.3, 0], [0.24, 0.42, 0.24], 0, { r: [0, 0, 42] }).put('ball', [0.33, 1.42, 0], [0.11, 0.11, 0.11], 2).put('ball', [-0.33, 1.42, 0], [0.11, 0.11, 0.11], 2).put('ring', [0, 0.9, 0], [0.42, 0.12, 0.4], 2); c.look([0, 1.09, 0.2], 0.18); }); c.mark('top', [0, 1.3, 0], 0.3); }); }, [['wave', 'hop', 'jack'], ['near', 'sway', 'jack'], ['slap', 'note', undefined, 71]]);
toy('pinwheel, pin wheel, whirligig', `#c0452f, #e3b341, wood ${PALE}`, 0.4, (c) => { c.put('rod', [0, 0.36, 0], [0.055, 0.74, 0.055], 2).put('ball', [0, 0.04, 0], [0.36, 0.1, 0.36], 'moss #6d9a3a'); c.as('wheel', () => { for (let i = 0; i < 6; i++) { const a = i * 60, q = (a * Math.PI) / 180; c.put('leaf', [Math.sin(q) * 0.26, 0.86 + Math.cos(q) * 0.26, 0.08], [0.3, 0.5, 0.15], i % 2 ? 1 : 0, { r: [0, 26, -a - 14] }); } c.put('ball', [0, 0.86, 0.14], [0.13, 0.13, 0.1], `brass ${GOLD}`); }); c.mark('top', [0, 1.3, 0], 0.2); }, [['always', 'spin', 'wheel', 0.5], ['wave', 'spin', 'wheel']], { lend: (c) => { FEATURES.propeller(c, 1); } });
toy('balloon, party balloon, toy balloon', `#c0452f, #f3e3c0, stone ${STONE}`, 0.8, (c) => { c.as('balloons', () => { c.bars([[0, 0.08, 0], [0.04, 0.3, 0], [-0.03, 0.52, 0], [0, 0.78, 0]], 0.022, 0.022, ROPE).put('cone', [0, 0.8, 0], [0.11, 0.1, 0.11], 0).put('egg', [0, 1.14, 0], [0.62, 0.74, 0.62], 0, { r: [180, 0, 0] }); c.look([0, 1.16, 0.3], 0.2, { eyes: 'big', drawn: false }); }); c.as(STAND, () => c.put('ball', [0, 0.06, 0], [0.26, 0.14, 0.22], 2)); c.mark('top', [0, 1.48, 0], 0.2); }, [['always', 'sway', 'balloons', 0.4], ['touch', 'hop'], ['wave', 'sway', 'balloons']]);

const tool = (words: string, coat: string, real: number, plan: (c: Clay) => void, acts: Act[] = [['wave', 'hop'], ['near', 'sway']], more: Partial<Noun> = {}) => noun(words, coat, real, 'tool', plan, { acts, ...more });
const stump = (c: Clay, w = 0.6): void => { c.as(STAND, () => c.put('rod', [0, 0.12, 0], [w, 0.24, w * 0.94], 'bark #7a5236')); };
tool('hammer, mallet', `wood ${PALE}, brass #7d8387, wood ${DARK}`, 0.4, (c) => { stump(c); c.at([0, 0.22, 0], [0, -16, 14], 1, () => { c.put('rod', [0, 0.42, 0], [0.12, 0.92, 0.12], 0).put('block', [-0.02, 0.94, 0], [0.5, 0.26, 0.26], 1).put('rod', [0.28, 0.94, 0], [0.13, 0.33, 0.33], 1).put('wedge', [-0.36, 0.95, 0], [0.24, 0.22, 0.26], 1, { r: [0, -90, 0] }).put('ring', [0, 0.16, 0], [0.16, 0.2, 0.16], 2); c.look([0, 0.94, 0.14], 0.12, { eyes: 'big', drawn: false }).mark('top', [0, 1.08, 0], 0.4); }); }, [['slap', 'note', undefined, 57], ['wave', 'hop']]);
tool('axe, hatchet', `wood ${PALE}, brass #8b9296, ${RED}`, 0.6, (c) => { stump(c, 0.66); c.at([0.05, 0.24, 0], [0, -14, -16], 1, () => { c.put('rod', [0, 0.46, 0], [0.11, 1.0, 0.11], 0).put('block', [0.02, 0.86, 0], [0.24, 0.2, 0.17], 2).put('cone', [0.27, 0.86, 0], [0.5, 0.38, 0.12], 1, { r: [0, 0, 90] }).put('ball', [0.42, 0.86, 0], [0.09, 0.52, 0.05], '#c8d0cf'); c.mark('top', [0, 1.0, 0], 0.3); }); }, [['slap', 'note', undefined, 47], ['wave', 'sway']]);
tool('saw, handsaw', `brass #9aa3a6, wood ${OAK}, ${RED}`, 0.5, (c) => { stump(c, 0.7); c.at([0, 0.44, 0], [0, -14, 26], 1, () => { c.put('block', [0.14, 0.04, 0], [0.96, 0.27, 0.035], 0); for (let i = 0; i < 9; i++) c.put('cone', [-0.28 + i * 0.105, -0.12, 0], [0.095, 0.12, 0.03], 0, { r: [180, 0, 0] }); c.put('ring', [-0.46, 0.06, 0], [0.36, 0.44, 0.1], 1).put('block', [-0.32, 0.06, 0], [0.1, 0.36, 0.1], 1); c.mark('top', [0.1, 0.2, 0], 0.4); }); }, [['wave', 'note', undefined, 74], ['near', 'sway']]);
tool('spade, shovel, trowel, rake', `wood ${PALE}, brass #7d8387, ${RED}`, 0.9, (c) => { c.put('ball', [0, 0.06, 0], [0.8, 0.28, 0.7], '#5b3f2c').put('ball', [0.26, 0.1, 0.16], [0.34, 0.24, 0.3], '#5b3f2c'); c.at([0, 0, 0], [0, -14, 12], 1, () => { c.put('block', [0, 0.3, 0], [0.36, 0.4, 0.07], 1).put('drop', [0, 0.14, 0], [0.36, 0.44, 0.08], 1, { r: [180, 0, 0] }).put('rod', [0, 0.86, 0], [0.08, 0.86, 0.08], 0).put('ring', [0, 1.36, 0], [0.32, 0.24, 0.07], 2); c.mark('top', [0, 1.48, 0], 0.2); }); });
tool('watering can, wateringcan', `#4f8a72, brass ${BRASS}, ${WATER}`, 0.4, (c) => { c.put('rod', [-0.08, 0.3, 0], [0.62, 0.58, 0.54], 0).put('ring', [-0.08, 0.57, 0], [0.64, 0.07, 0.56], 1).put('ring', [-0.08, 0.08, 0], [0.64, 0.07, 0.56], 1, { k: 1 }).bar([0.2, 0.18, 0], [0.66, 0.72, 0], 0.11, 0).put('cone', [0.7, 0.76, 0], [0.32, 0.22, 0.32], 1, { r: [0, 0, 138] }).put('ring', [-0.4, 0.48, 0], [0.44, 0.54, 0.075], 0).put('ring', [-0.06, 0.64, 0], [0.5, 0.42, 0.07], 0); c.look([-0.08, 0.34, 0.27], 0.2, { eyes: 'big', drawn: false }).mark('spout', [0.78, 0.84, 0], 0.2).mark('top', [-0.08, 0.86, 0], 0.3).mark('inside', [-0.08, 0.58, 0], 0.4); }, [['wave', 'spit'], ['near', 'sway'], ['slap', 'hop']], { paint: 0, holds: true });
tool('broom, broomstick, brush, mop', `wood ${PALE}, cloth ${STRAW}, ${RED}`, 1.2, (c) => { c.at([0, 0, 0], [0, 0, -9], 1, () => { c.put('rod', [0, 1.0, 0], [0.075, 1.1, 0.075], 0).put('ball', [0, 0.46, 0], [0.26, 0.3, 0.22], 1); for (let i = 0; i < 7; i++) { const t = i / 6 - 0.5; c.bar([t * 0.16, 0.48, 0], [t * 0.62, 0.02, (i % 2) * 0.06 - 0.03], 0.13, 1); } for (const y of [0.42, 0.5]) c.put('ring', [0, y, 0], [0.29, 0.05, 0.24], 2); c.look([0, 0.26, 0.09], 0.15, { eyes: 'big', drawn: false }).mark('top', [0, 1.56, 0], 0.1); }); }, [['wave', 'sway'], ['near', 'hop']]);
tool('ladder, steps, stairs, staircase', `wood ${PALE}, wood ${OAK}, ${RED}`, 2, (c) => { c.at([0, 0, 0], [0, -24, 0], 1, () => { for (const s of [-1, 1]) c.bar([s * 0.28, 0, 0.26], [s * 0.2, 1.42, -0.1], 0.08, 0).bar([s * 0.28, 0, -0.42], [s * 0.2, 1.36, -0.12], 0.06, 1); for (let i = 0; i < 5; i++) { const t = (i + 0.8) / 6; c.bar([-0.29 + 0.08 * t, 1.42 * t, 0.26 - 0.36 * t], [0.29 - 0.08 * t, 1.42 * t, 0.26 - 0.36 * t], 0.065, i === 4 ? 2 : 0); } c.put('block', [0, 1.42, -0.1], [0.5, 0.06, 0.2], 1).mark('top', [0, 1.46, -0.1], 0.4); }); }, [['wave', 'note', undefined, 66], ['touch', 'note', undefined, 71], ['near', 'sway']]);
tool('key, padlock, lock', `brass ${GOLD}, brass #a8743a, ${RED}`, 0.1, (c) => { c.at([0, 0.68, 0], [0, -14, -20], 1, () => { c.put('ring', [0, 0.38, 0], [0.5, 0.46, 0.12], 0).put('ball', [0, 0.65, 0], [0.13, 0.13, 0.12], 0).two('ball', [0.26, 0.42, 0], [0.13, 0.13, 0.12], 0).put('rod', [0, -0.14, 0], [0.11, 0.66, 0.11], 0).put('ring', [0, 0.12, 0], [0.18, 0.08, 0.18], 1).put('block', [0.13, -0.36, 0], [0.2, 0.1, 0.09], 0).put('block', [0.11, -0.2, 0], [0.15, 0.09, 0.09], 0); c.mark('top', [0, 0.7, 0], 0.1); }); c.as(STAND, () => c.put('ball', [-0.12, 0.08, 0], [0.62, 0.2, 0.5], 'cloth #7c4a78')); }, [['wave', 'spin'], ['near', 'glow'], ['slap', 'note', undefined, 81]]);
tool('anchor', `brass #56666e, ${ROPE}, brass #7d8387`, 1, (c) => { c.at([0, 0.03, 0], [0, -14, 8], 1, () => { c.put('rod', [0, 0.62, 0], [0.12, 0.96, 0.12], 0).put('ring', [0, 1.2, 0], [0.28, 0.3, 0.08], 2).put('rod', [0, 0.94, 0], [0.56, 0.09, 0.09], 0).two('ball', [0.29, 0.94, 0], [0.12, 0.12, 0.12], 0); for (const s of [-1, 1]) c.bars([[0, 0.12, 0], [s * 0.26, 0.17, 0], [s * 0.44, 0.38, 0]], 0.14, 0.11, 0).put('cone', [s * 0.46, 0.5, 0], [0.24, 0.32, 0.12], 0, { r: [0, 0, s * -14] }); c.bars([[0, 1.32, 0.02], [0.16, 1.02, 0.08], [-0.1, 0.72, 0.1], [0.14, 0.42, 0.1], [0.34, 0.06, 0.14]], 0.05, 0.05, 1); }); c.mark('top', [0, 1.34, 0], 0.2); }, [['wave', 'sway'], ['slap', 'note', undefined, 45]]);
tool('wheel, cartwheel, tyre, tire, hoop', `wood ${OAK}, brass ${BRASS}, wood ${DARK}`, 0.8, (c) => { c.at([0, 0.58, 0], [0, -26, 0], 1, () => c.as('wheel', () => { c.put('ring', [0, 0, 0], [1.14, 1.14, 0.14], 0).put('rod', [0, 0, 0], [0.24, 0.24, 0.24], 1); for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; c.bar([Math.cos(a) * 0.08, Math.sin(a) * 0.08, 0], [Math.cos(a) * 0.48, Math.sin(a) * 0.48, 0], 0.07, 0); } })); c.as(STAND, () => c.two('wedge', [0.3, 0.09, 0], [0.3, 0.18, 0.26], 2, { r: [0, -90, 0] })); c.mark('top', [0, 1.16, 0], 0.2); }, [['wave', 'spin', 'wheel'], ['near', 'sway']], { lend: (c) => { FEATURES.wheels(c, 2); } });
tool('spoon, ladle, fork, knife, chopsticks', `wood ${PALE}, wood ${OAK}, ${RED}`, 0.2, (c) => { stump(c, 0.5); c.at([0, 0.2, 0], [0, 0, -8], 1, () => { c.put('rod', [0, 0.44, 0], [0.1, 0.84, 0.08], 0).put('ball', [0, 1.02, 0], [0.42, 0.56, 0.17], 0).put('ball', [0, 1.03, 0.07], [0.29, 0.4, 0.08], 1).put('ring', [0, 0.36, 0], [0.13, 0.12, 0.11], 2); c.look([0, 1.05, 0.1], 0.15, { eyes: 'big', drawn: false }).mark('top', [0, 1.3, 0], 0.2); }); }, [['wave', 'note', undefined, 71], ['near', 'sway']]);
tool('pencil, pen, paintbrush, crayon, paint brush, quill', `#e3b341, wood ${PALE}, ${PINK}`, 0.15, (c) => { stump(c, 0.5); c.at([0, 0.2, 0], [0, 0, -11], 1, () => { c.put('rod', [0, 0.46, 0], [0.24, 0.84, 0.24], 0).put('cone', [0, 1.04, 0], [0.24, 0.36, 0.24], 1).put('cone', [0, 1.17, 0], [0.085, 0.13, 0.085], '#33211a').put('rod', [0, 0.1, 0], [0.255, 0.13, 0.255], `brass ${BRASS}`).put('ball', [0, 0.02, 0], [0.25, 0.16, 0.25], 2); c.look([0, 0.62, 0.12], 0.13, { eyes: 'big', drawn: false }).mark('top', [0, 1.22, 0], 0.1); }); }, [['wave', 'hop'], ['near', 'sway']], { paint: 0 });
tool('magnifying glass, glasses, spectacles, lens', `brass ${GOLD}, #bfe0e4, wood ${DARK}`, 0.2, (c) => { stump(c, 0.5); c.at([0, 0.2, 0], [0, -10, -16], 1, () => { c.put('rod', [0, 0.28, 0], [0.13, 0.52, 0.13], 2).put('rod', [0, 0.56, 0], [0.11, 0.1, 0.11], 0).put('ring', [0, 0.94, 0], [0.72, 0.72, 0.12], 0).put('ball', [0, 0.94, 0], [0.6, 0.6, 0.07], 1).put('leaf', [-0.12, 1.04, 0.04], [0.05, 0.24, 0.02], '#f4fbfb', { r: [0, 0, -34] }); c.look([0, 0.94, 0.05], 0.2, { eyes: 'big', drawn: false }).mark('top', [0, 1.3, 0], 0.2); }); });
tool('sock, mitten, glove, stocking', `cloth #c46a7c, cloth #f3e3c0, cloth #3f6d9e`, 0.2, (c) => { c.as(STAND, () => c.bar([-0.42, 1.24, 0], [0.42, 1.24, 0], 0.035, ROPE).two('rod', [0.42, 0.63, 0], [0.07, 1.26, 0.07], `wood ${OAK}`).two('rod', [0.42, 0.03, 0], [0.2, 0.06, 0.4], `wood ${OAK}`)); c.as('sock', () => { c.put('ball', [0, 0.78, 0], [0.34, 0.66, 0.26], 0).put('ball', [0.02, 0.46, 0], [0.38, 0.38, 0.28], 0).put('ball', [0.2, 0.42, 0], [0.5, 0.28, 0.27], 0).put('ball', [0.38, 0.42, 0], [0.2, 0.25, 0.25], 2).put('ring', [0, 1.05, 0], [0.38, 0.15, 0.3], 1).put('ring', [0, 0.8, 0], [0.37, 0.09, 0.29], 1).put('block', [0, 1.2, 0.03], [0.07, 0.17, 0.06], `wood ${PALE}`); c.look([0.06, 0.52, 0.13], 0.15, { eyes: 'big', drawn: false }); }); c.mark('top', [0, 1.26, 0], 0.4); }, [['always', 'sway', 'sock', 0.4], ['wave', 'sway', 'sock']], { paint: 0 });

/* ---------- the shelf: hats. The head is a ball under y = 0, about one across. ---------- */

const hat = (words: string, coat: string, plan: (c: Clay) => void, acts: Act[] = [['wave', 'hop'], ['near', 'sway']], more: Partial<Noun> = {}) => noun(words, coat, 0.35, 'hat', plan, { paint: 0, acts, ...more });
hat('hat, top hat, tophat, bowler, bowler hat', '#33313a, #a8324a, leaf #d9a441', (c) => { const h = c.about(0.92, 0.12); c.put('rod', [0, 0.0, 0], [1.56, 0.09, 1.44], 0).put('rod', [0, h / 2, 0], [1.0, h, 0.95], 0).put('ring', [0, h - 0.02, 0], [1.06, 0.09, 1.01], 0).put('rod', [0, 0.15, 0], [1.04, 0.2, 0.99], 1).put('leaf', [0.46, 0.42, 0.26], [0.22, 0.72, 0.07], 2, { r: [0, 24, -16] }); c.look([0, h * 0.56, 0.49], 0.27, { eyes: 'big', drawn: false }).mark('top', [0, h + 0.02, 0], 0.8).mark('inside', [0, h, 0], 0.7); }, [['wave', 'hop'], ['near', 'open']]);
hat('crown, tiara, diadem, coronet', `brass ${GOLD}, #b3324a, #3f8fa0`, (c) => { c.put('ball', [0, 0.16, 0], [0.92, 0.66, 0.9], 'cloth #8a2f4a').put('rod', [0, 0.08, 0], [1.08, 0.24, 1.06], 0).put('ring', [0, -0.03, 0], [1.14, 0.1, 1.12], 0).put('ring', [0, 0.19, 0], [1.14, 0.08, 1.12], 0); c.around(7, (a, i) => c.put('cone', [Math.cos(a) * 0.5, 0.42, Math.sin(a) * 0.49], [0.44, 0.56, 0.15], 0, { r: [0, 90 - (a * 180) / Math.PI, 0] }).put('ball', [Math.cos(a) * 0.51, 0.71, Math.sin(a) * 0.5], [0.13, 0.13, 0.13], 0).put('ball', [Math.cos(a) * 0.55, 0.08, Math.sin(a) * 0.54], [0.12, 0.13, 0.12], i % 2 ? 2 : 1), Math.PI / 2); c.look([0, 0.12, 0.56], 0.17, { eyes: 'big', drawn: false }).mark('top', [0, 0.5, 0], 0.6); }, [['near', 'glow'], ['wave', 'hop']], { paint: undefined, lend: (c) => { FEATURES.crown(c, 7); } });
hat('beanie, bobble hat, bobblehat, woolly hat, wooly hat, tea cosy, tea cozy', 'cloth #c0452f, cloth #f3e3c0, fur #f6eedd', (c) => { c.put('ball', [0, 0.14, 0], [1.14, 1.02, 1.1], 0).put('ring', [0, 0.02, 0], [1.24, 0.3, 1.2], 1); for (const [y, s] of [[0.32, 1.1], [0.48, 0.9]] as const) c.put('ring', [0, y, 0], [s, 0.08, s * 0.96], 1); c.as('bobble', () => c.put('ball', [0, 0.78, 0], [0.42, 0.4, 0.42], 2)); c.look([0, 0.3, 0.52], 0.22, { eyes: 'big', drawn: false }).mark('top', [0, 0.95, 0], 0.4); }, [['wave', 'sway', 'bobble'], ['near', 'sway', 'bobble']]);
hat('wizard hat, witch hat, witches hat, pointy hat, magic hat, magician hat', `cloth #45427f, cloth ${GOLD}, glow #ffd25e`, (c) => { c.put('rod', [0, 0, 0], [1.76, 0.07, 1.66], 0).put('cone', [0, 0.44, 0], [1.08, 1.02, 1.04], 0); c.as('tip', () => c.put('cone', [0.09, 0.96, 0], [0.62, 0.78, 0.58], 0, { r: [0, 0, -14] }).put('cone', [0.3, 1.32, 0], [0.32, 0.6, 0.3], 0, { r: [0, 0, -46] })); c.put('ring', [0, 0.1, 0], [1.08, 0.17, 1.04], 1).put('star', [-0.17, 0.42, 0.37], [0.27, 0.27, 0.07], 2, { r: [-24, -20, 8] }).put('star', [0.22, 0.62, 0.28], [0.17, 0.17, 0.05], 2, { r: [-24, 24, -14] }).put('star', [0.02, 0.86, 0.23], [0.13, 0.13, 0.05], 2, { r: [-20, 0, 0] }); c.look([0, 0.32, 0.42], 0.22, { eyes: 'big', drawn: false }).mark('top', [0.1, 1.2, 0], 0.3); }, [['wave', 'glow'], ['near', 'sway', 'tip'], ['slap', 'sway', 'tip']]);
hat('beret, flat cap, cap, baseball cap', 'cloth #7c3f5c, cloth #5a2c42, cloth #e3b341', (c) => { c.put('ball', [0.1, 0.18, 0], [1.42, 0.5, 1.34], 0, { r: [0, 0, -9] }).put('ring', [0, 0.02, 0], [1.08, 0.16, 1.04], 1).bar([0.14, 0.4, 0], [0.17, 0.56, 0], 0.08, 1); c.look([0, 0.18, 0.62], 0.2, { eyes: 'big', drawn: false }).mark('top', [0.12, 0.42, 0], 0.6); });
hat('straw hat, sunhat, sun hat, boater, bonnet, sombrero, cowboy hat', `cloth ${STRAW}, cloth #3f6d9e, #e2708a`, (c) => { c.put('rod', [0, 0.0, 0], [1.9, 0.07, 1.8], 0).put('ring', [0, 0.01, 0], [1.96, 0.09, 1.86], 'cloth #c99a45').put('ball', [0, 0.18, 0], [1.06, 0.84, 1.0], 0).put('ring', [0, 0.13, 0], [1.12, 0.17, 1.06], 1); c.put('leaf', [0.5, 0.14, 0.34], [0.16, 0.34, 0.06], `leaf ${LEAF}`, { r: [0, 30, -70] }); c.around(5, (a) => c.put('ball', [0.36 + Math.cos(a) * 0.1, 0.2 + Math.sin(a) * 0.1, 0.42], [0.13, 0.13, 0.08], 2, { r: [0, 36, 0] })).put('ball', [0.38, 0.2, 0.46], [0.1, 0.1, 0.08], GOLD); c.look([0, 0.34, 0.45], 0.2, { eyes: 'big', drawn: false }).mark('top', [0, 0.6, 0], 0.6); }, undefined, { paint: 1 });
hat('flower crown, flowercrown, garland, wreath, daisy chain', `leaf ${LEAF}, #f3e6c6, #e2708a`, (c) => { c.put('ring', [0, 0.04, 0], [1.18, 0.17, 1.14], 0); const P = [2, 1, `${GOLD}`, '#c0452f', 1, 2, '#b99ad0'] as Look[]; c.around(6, (a, i) => { const x = Math.cos(a) * 0.54, z = Math.sin(a) * 0.52; c.at([x, 0.12, z], [-22, 90 - (a * 180) / Math.PI, 0], 1, () => { c.around(5, (b) => c.put('ball', [Math.cos(b) * 0.11, Math.sin(b) * 0.11, 0.06], [0.16, 0.16, 0.08], P[i])).put('ball', [0, 0, 0.1], [0.11, 0.11, 0.08], i === 2 ? '#8a4b32' : GOLD); }); }, Math.PI / 2); c.mark('top', [0, 0.2, 0], 0.5); }, [['near', 'sway'], ['wave', 'hop']], { paint: undefined });
hat('helmet, knight helmet, viking helmet, hard hat, hardhat', `brass #8f9aa0, brass ${GOLD}, #efe2c4`, (c) => { c.put('ball', [0, 0.12, 0], [1.14, 1.08, 1.12], 0).put('ring', [0, 0.02, 0], [1.2, 0.17, 1.18], 1); for (const s of [-1, 1]) c.bars([[s * 0.5, 0.22, 0], [s * 0.76, 0.34, 0]], 0.24, 0.22, 2).bar([s * 0.74, 0.3, 0], [s * 0.94, 0.86, 0], 0.23, 2, {}, 'cone').put('ring', [s * 0.54, 0.24, 0], [0.12, 0.3, 0.3], 1); c.around(4, (a) => c.put('ball', [Math.cos(a) * 0.59, 0.03, Math.sin(a) * 0.58], [0.09, 0.09, 0.09], 0, { k: 1 }), 0.78); c.put('ball', [0, 0.67, 0], [0.16, 0.12, 0.16], 1); c.look([0, 0.28, 0.52], 0.22, { eyes: 'big', drawn: false }).mark('top', [0, 0.68, 0], 0.4); }, [['slap', 'note', undefined, 69], ['wave', 'hop']], { paint: undefined });
hat('propeller hat, propeller cap, beanie with propeller, spinner hat', `cloth #c0452f, cloth ${GOLD}, cloth #3f6d9e`, (c) => { c.put('ball', [0, 0.1, 0], [1.12, 0.92, 1.08], 0); c.around(3, (a, i) => c.put('ball', [Math.cos(a) * 0.17, 0.12, Math.sin(a) * 0.17], [0.8, 0.9, 0.76], (i + 1) % 3 ? 1 : 2), 0.4); c.put('ring', [0, 0.02, 0], [1.16, 0.13, 1.12], 2).put('ball', [0, 0.0, 0.62], [0.78, 0.09, 0.6], 2).put('rod', [0, 0.64, 0], [0.06, 0.22, 0.06], `brass ${GOLD}`); c.as('prop', () => c.two('leaf', [0.3, 0.76, 0], [0.2, 0.6, 0.07], RED, { r: [0, 40, -90] }).put('ball', [0, 0.77, 0], [0.13, 0.11, 0.13], `brass ${GOLD}`)); c.look([0, 0.3, 0.5], 0.2, { eyes: 'big', drawn: false }).mark('top', [0, 0.86, 0], 0.3); }, [['always', 'spin', 'prop', 0.7], ['wave', 'hop']]);
hat('party hat, birthday hat, dunce hat', '#3f8f8a, #f3e3c0, #e2708a', (c) => { c.at([0, 0, 0], [0, 0, -7], 1, () => { c.put('cone', [0, 0.52, 0], [0.96, 1.16, 0.96], 0); for (const [y, s] of [[0.24, 0.8], [0.54, 0.54], [0.8, 0.31]] as const) c.put('ring', [0, y, 0], [s, 0.1, s], y === 0.54 ? 2 : 1); c.as('bobble', () => c.around(6, (a) => c.put('leaf', [Math.cos(a) * 0.1, 1.14, Math.sin(a) * 0.1], [0.1, 0.28, 0.04], 2, { r: [Math.sin(a) * 50, 0, -Math.cos(a) * 50] })).put('ball', [0, 1.08, 0], [0.17, 0.17, 0.17], 2)); c.put('ring', [0, 0.0, 0], [1.02, 0.12, 1.02], 1); c.look([0, 0.36, 0.38], 0.2, { eyes: 'big', drawn: false }).mark('top', [0, 1.1, 0], 0.2); }); }, [['wave', 'sway', 'bobble'], ['near', 'hop']]);
hat('nightcap, night cap, sleeping cap, stocking cap, santa hat', 'cloth #5f7fae, cloth #f3ead6, cloth #f3ead6', (c) => { c.put('ball', [0, 0.14, 0], [1.1, 0.92, 1.06], 0).put('ring', [0, 0.0, 0], [1.2, 0.26, 1.16], 1); c.as('bobble', () => { c.put('ball', [0.26, 0.5, 0], [0.8, 0.56, 0.72], 0, { r: [0, 0, -24] }).put('ball', [0.58, 0.42, 0.02], [0.56, 0.42, 0.46], 0, { r: [0, 0, -46] }).put('ball', [0.76, 0.18, 0.04], [0.34, 0.44, 0.3], 0, { r: [0, 0, -12] }).put('ball', [0.8, -0.08, 0.04], [0.29, 0.28, 0.28], 2); }); c.look([-0.05, 0.28, 0.5], 0.2, { eyes: 'big', drawn: false }).mark('top', [0, 0.62, 0], 0.4); }, [['always', 'sway', 'bobble', 0.25], ['night', 'puff']]);
hat('pirate hat, tricorn, admiral hat', '#33313a, #e3b341, #f3ead6', (c) => { c.put('ball', [0, 0.16, 0], [1.04, 0.8, 0.98], 0).put('ball', [0, 0.36, 0.45], [1.8, 0.92, 0.17], 1, { r: [-9, 0, 0] }).put('ball', [0, 0.35, 0.48], [1.64, 0.76, 0.2], 0, { r: [-9, 0, 0] }).put('ball', [0, 0.34, -0.42], [1.5, 0.74, 0.18], 0, { r: [11, 0, 0] }); for (const s of [-1, 1]) c.bar([-0.26 * s, 0.17, 0.59], [0.26 * s, 0.33, 0.575], 0.055, 2); c.put('ball', [0, 0.42, 0.585], [0.3, 0.28, 0.12], 2).put('block', [0, 0.29, 0.6], [0.16, 0.12, 0.09], 2).two('ball', [0.065, 0.42, 0.645], [0.08, 0.09, 0.04], '#17110f'); c.look([0, 0.2, 0.6], 0.2, { eyes: 'big', drawn: false }).mark('top', [0, 0.6, 0], 0.4); }, undefined, { paint: undefined });
hat('chef hat, chefs hat, baker hat, cook hat', 'cloth #f3eee2, cloth #dcd3c0, cloth #c0452f', (c) => { c.put('rod', [0, 0.16, 0], [1.02, 0.42, 0.98], 0).put('ring', [0, 0.02, 0], [1.06, 0.11, 1.02], 1); c.as('bobble', () => { c.around(6, (a) => c.put('ball', [Math.cos(a) * 0.36, 0.62, Math.sin(a) * 0.35], [0.66, 0.6, 0.64], 0)).put('ball', [0, 0.78, 0], [0.86, 0.5, 0.84], 0); }); c.look([0, 0.2, 0.49], 0.17, { eyes: 'big', drawn: false }).mark('top', [0, 1.0, 0], 0.6); }, [['wave', 'puff'], ['near', 'sway', 'bobble']], { paint: undefined });

/* ---------- parts you can ask for, and the bits one thing lends another ---------- */

interface Span { b: Box; w: number; h: number; d: number; x: number; z: number; y: number }
const span = (c: Clay): Span => { const b = c.box(); return { b, w: b.max[0] - b.min[0], h: b.max[1] - b.min[1], d: b.max[2] - b.min[2], x: (b.min[0] + b.max[0]) / 2, z: (b.min[2] + b.max[2]) / 2, y: b.min[1] }; };
const under = (c: Clay, x: number, z: number, y: number) => { const t = c.ray([x, -20, z], [0, 1, 0]); return t === null ? y : t - 20; };
/** The middle of the top, or wherever this model says things should stand. */
const peak = (c: Clay): Mark => { const s = span(c), m = c.marks.top; const y = m ? c.above(m.p[0], m.p[2]) - 0.02 : 0; return m ? { p: [m.p[0], y > m.p[1] && y - m.p[1] < s.h * 0.12 ? y : m.p[1], m.p[2]], w: m.w } : { p: [s.x, c.above(s.x, s.z), s.z], w: Math.min(s.w, s.d) * 0.6 }; };
/** A spot on the front, `u` across and `v` up, each 0 to 1. */
const onFront = (c: Clay, s: Span, u: number, v: number): V => { const x = s.b.min[0] + s.w * u, y = s.y + s.h * v; return [x, y, c.front(x, y)]; };

type Feature = (c: Clay, n: number, look?: Look) => void;
const FEATURES: Record<string, Feature> = {
  eyes: (c, n) => { const f = findFace(c); f.drawn = true; if (f.eyes === 'none') f.eyes = 'big'; if (n === 1) { f.gap = 0; f.eyes = 'big'; f.r *= 1.35; } if (n > 2) { f.eyes = 'big'; const p = add(f.p, [0, f.r * 0.75, -f.r * 0.12]); c.put('ball', p, [f.r * 0.6, f.r * 0.62, f.r * 0.4], '#f6efe0').put('ball', add(p, [0, 0, f.r * 0.16]), [f.r * 0.32, f.r * 0.36, f.r * 0.2], EYE); } },
  legs: (c, n, look) => {
    bare(c);
    // New legs replace the old feet.
    const was = span(c), flat = c.bits.filter((b) => b.p[1] + halfOf(b)[1] < was.y + was.h * 0.075);
    if (flat.length < c.bits.length) c.bits = c.bits.filter((b) => !flat.includes(b));
    const s = span(c), k = n > 4 ? 0.3 : 0.4, L = Math.max(s.h, s.w * 0.6) * k, t = Math.max(Math.min(s.w, s.h) * (n > 4 ? 0.07 : 0.1), s.w * 0.062), skin: Look = look ?? shift(c.skin[0].c, 0, 0.9, 0.62), shoe: Look = c.skin[2] && c.skin[2].m !== 'glow' ? 2 : `clay ${DARK}`;
    const foot = (a: V, b: V) => { const m: V = [(a[0] + b[0]) / 2 + (b[0] - a[0]) * 0.3, (a[1] + b[1]) / 2 + L * 0.06, (a[2] + b[2]) / 2 + t * 0.6]; c.as('legs', () => c.bars([a, m, b], t, t * 0.92, skin).put('ball', add(b, [0, t * 0.05, t * 0.75]), [t * 1.9, t * 1.15, t * 3.1], n > 4 ? skin : shoe)); };
    if (n <= 2) for (const i of n === 1 ? [0] : [-1, 1]) { const x = s.x + i * s.w * 0.17; foot([x, under(c, x, s.z, s.y) + s.h * 0.08, s.z], [s.x + i * s.w * 0.22, s.y - L, s.z + s.d * 0.04]); }
    else for (let i = 0; i < n; i++) { const a = ((i + 0.5) / n) * Math.PI * 2, x = s.x + Math.cos(a) * s.w * 0.27, z = s.z + Math.sin(a) * s.d * 0.27; foot([x, under(c, x, z, s.y) + s.h * 0.08, z], [s.x + Math.cos(a) * s.w * (n > 4 ? 0.62 : 0.4), s.y - L, s.z + Math.sin(a) * s.d * (n > 4 ? 0.62 : 0.36)]); }
  },
  tentacles: (c, n, look) => { const s = span(c); c.as('legs', () => c.around(Math.min(8, n < 3 ? 6 : n), (a) => { const x = Math.cos(a), z = Math.sin(a), y = s.y, w = s.w * 0.5; c.bars([[s.x + x * w * 0.4, y + s.h * 0.1, s.z + z * w * 0.4], [s.x + x * w * 0.9, y - s.h * 0.12, s.z + z * w * 0.8], [s.x + x * w * 1.3, y - s.h * 0.1, s.z + z * w * 1.15], [s.x + x * w * 1.45, y + s.h * 0.08, s.z + z * w * 1.25]], s.w * 0.15, s.w * 0.07, look ?? '#c4596a'); }, 0.4)); },
  arms: (c, n, look) => { const s = span(c), y = s.y + s.h * 0.5, skin: Look = look ?? shift(c.skin[0].c, 0, 0.9, 0.7); c.as('arms', () => { for (let i = 0; i < Math.max(2, Math.min(6, n)); i++) { const way = i % 2 ? -1 : 1, q = y - Math.floor(i / 2) * s.h * 0.14, x = c.side(q, s.z, way), t = Math.min(s.w, s.h) * 0.09; c.bars([[x - way * t * 0.4, q, s.z], [x + way * s.w * 0.17, q - s.h * 0.1, s.z + s.d * 0.1], [x + way * s.w * 0.2, q + s.h * (i < 2 ? 0.1 : -0.12), s.z + s.d * 0.28]], t, t, skin).put('ball', [x + way * s.w * 0.2, q + s.h * (i < 2 ? 0.14 : -0.15), s.z + s.d * 0.3], [t * 1.7, t * 1.7, t * 1.7], c.skin[1] ? 1 : skin); } }); },
  wings: (c, _n, look) => { const s = span(c), y = s.y + s.h * 0.52, x = Math.abs(c.side(y, s.z, 1) - s.x); c.at([s.x, 0, 0], [0, 0, 0], 1, () => wings(c, 'feather', x * 0.94, y, s.z - s.d * 0.06, Math.min(0.62, Math.max(0.36, s.h * 0.48)), look ?? 'cloth #f3ead6')); },
  ears: (c) => { const f = findFace(c), s = span(c); ears(c, 'round', s.z, f.r * 1.2, (x) => c.above(f.p[0] + x, s.z)); },
  tail: (c) => { const s = span(c), y = s.y + s.h * 0.2; tail(c, 'curl', [c.side(y, s.z, 1) * 0.92, y, s.z - 0.02], s.h * 0.24); },
  horns: (c, _n) => { const f = findFace(c), s = span(c); horns(c, 'spike', s.z, f.r * 1.25, (x) => c.above(f.p[0] + x, s.z)); },
  antlers: (c) => { const f = findFace(c), s = span(c); horns(c, 'antler', s.z, Math.max(f.r * 1.2, s.h * 0.16), (x) => c.above(f.p[0] + x, s.z)); },
  beak: (c) => { const f = findFace(c); f.drawn = true; f.mouth = false; nose(c, 'beak', f.p, f.r); },
  nose: (c, _n, look) => { const f = findFace(c); f.drawn = true; c.put('ball', add(f.p, [0, -0.16 * f.r, 0.22 * f.r]), [0.5 * f.r, 0.44 * f.r, 0.5 * f.r], look ?? '#c9593f'); },
  teeth: (c) => { const f = findFace(c); f.drawn = true; for (const s of [-1, 1]) c.put('block', add(f.p, [s * 0.1 * f.r, -0.62 * f.r, 0.04 * f.r]), [0.18 * f.r, 0.28 * f.r, 0.1 * f.r], '#f7edd2'); },
  tongue: (c) => { const f = findFace(c); f.drawn = true; c.put('ball', add(f.p, [0.04 * f.r, -0.66 * f.r, 0.12 * f.r]), [0.26 * f.r, 0.46 * f.r, 0.12 * f.r], '#d9647a'); },
  moustache: (c, _n, look) => { const f = findFace(c); f.drawn = true; f.mouth = false; for (const s of [-1, 1]) c.put('drop', add(f.p, [s * 0.36 * f.r, -0.36 * f.r, 0.1 * f.r]), [0.34 * f.r, 0.86 * f.r, 0.26 * f.r], look ?? 'fur #4a2f22', { r: [0, 0, s * -68] }); c.put('ball', add(f.p, [0, -0.2 * f.r, 0.14 * f.r]), [0.26 * f.r, 0.22 * f.r, 0.24 * f.r], '#d98a72'); },
  beard: (c, _n, look) => { const f = findFace(c); f.drawn = true; c.put('drop', add(f.p, [0, -0.98 * f.r, 0.02 * f.r]), [1.25 * f.r, 1.5 * f.r, 0.5 * f.r], look ?? 'fur #f0e8d8', { r: [180, 0, 0] }); },
  hair: (c, _n, look) => { const s = span(c), p = peak(c); c.as('crown', () => c.around(7, (a, i) => c.put('drop', [p.p[0] + Math.cos(a) * p.w * 0.2, p.p[1] + s.h * 0.06, p.p[2] + Math.sin(a) * p.w * 0.2], [s.w * 0.1, s.h * (0.24 + (i % 3) * 0.04), s.w * 0.1], look ?? 'fur #b8502c', { r: [Math.sin(a) * 32, 0, -Math.cos(a) * 32] }))); },
  glasses: (c, _n, look) => { const f = findFace(c); f.drawn = true; for (const s of [-1, 1]) c.put('ring', add(f.p, [s * f.gap * f.r, 0.06 * f.r, 0.2 * f.r]), [0.82 * f.r, 0.82 * f.r, 0.09 * f.r], look ?? `brass ${GOLD}`); c.put('rod', add(f.p, [0, 0.1 * f.r, 0.24 * f.r]), [0.3 * f.r, 0.07 * f.r, 0.07 * f.r], look ?? `brass ${GOLD}`); },
  scarf: (c, _n, look) => { const f = c.face, s = span(c), y = f ? f.p[1] - f.r * 1.22 : s.y + s.h * 0.55, w = Math.max(0.12, (c.side(y, s.z, 1) - c.side(y, s.z, -1)) * 1.06), x = (c.side(y, s.z, 1) + c.side(y, s.z, -1)) / 2, z = c.front(x, y), t = s.h * 0.11; c.put('ring', [x, y, z - w * 0.42], [w * 1.1, t * 1.2, w * 1.05], look ?? `cloth ${RED}`).put('cloth', [x + w * 0.26, y - t * 1.5, z + t * 0.4], [t * 1.3, t * 3, t * 0.5], look ?? `cloth ${RED}`, { r: [0, 0, 8] }); },
  bow: (c, _n, look) => { const f = c.face, s = span(c), y = f ? f.p[1] - f.r * 1.15 : s.y + s.h * 0.5, x = f ? f.p[0] : s.x, z = c.front(x, y) + 0.01, k = s.h * 0.1; for (const q of [-1, 1]) c.put('cone', [x + q * k * 0.75, y, z + k * 0.2], [k * 1.3, k * 1.5, k * 0.6], look ?? `cloth ${RED}`, { r: [0, 0, q * 90] }); c.put('ball', [x, y, z + k * 0.24], [k * 0.7, k * 0.7, k * 0.7], look ?? `cloth ${RED}`); },
  buttons: (c, n, look) => { const s = span(c); for (let i = 0; i < Math.max(3, Math.min(5, n)); i++) { const p = onFront(c, s, 0.5, 0.2 + i * 0.13); c.put('ball', p, [s.w * 0.09, s.w * 0.09, s.w * 0.05], look ?? `brass ${GOLD}`); } },
  hat: (c) => { wear(c, sculpt(NOUNS.get('hat')!, c.r, 1)); },
  crown: (c) => { wear(c, sculpt(NOUNS.get('crown')!, c.r, 1)); },

  wheels: (c, n, look) => { const s = span(c), k = Math.min(s.h * 0.44, s.w * 0.42), many = n >= 3, z0 = Math.max(s.d * 0.5, k * 0.2); c.as('rollers', () => { for (const x of many ? [-1, 1] : [0]) for (const z of [-1, 1]) { const p: V = [s.x + x * s.w * 0.33, s.y + k * 0.12, s.z + z * (z0 + k * 0.1)]; c.put('ring', p, [k, k, k * 0.18], look ?? `wood ${DARK}`).put('rod', p, [k * 0.26, k * 0.26, k * 0.26], `brass ${GOLD}`); if (z > 0) for (const a of [0, 90]) c.put('rod', p, [k * 0.09, k * 0.86, k * 0.09], look ?? `wood ${OAK}`, { r: [0, 0, a], k: 1 }); } }); },
  propeller: (c, _n, look) => { const s = span(c), p = peak(c), k = Math.max(s.w * 0.36, 0.2), y = p.p[1]; c.put('rod', [p.p[0], y + k * 0.18, p.p[2]], [k * 0.14, k * 0.46, k * 0.14], `brass ${GOLD}`); c.as('prop', () => c.put('leaf', [p.p[0] + k * 0.5, y + k * 0.42, p.p[2]], [k * 0.36, k * 1.02, k * 0.13], look ?? RED, { r: [0, 40, -90] }).put('leaf', [p.p[0] - k * 0.5, y + k * 0.42, p.p[2]], [k * 0.36, k * 1.02, k * 0.13], look ?? RED, { r: [0, -40, 90] }).put('ball', [p.p[0], y + k * 0.44, p.p[2]], [k * 0.26, k * 0.22, k * 0.26], `brass ${GOLD}`)); },
  sails: (c, _n, look) => { const s = span(c), y = s.y + s.h * 0.78, z = c.front(s.x, y) + s.d * 0.12, k = Math.max(s.w, s.h * 0.7) * 0.62; c.as('wheel', () => { c.put('ball', [s.x, y, z + 0.02], [k * 0.2, k * 0.2, k * 0.2], `brass ${GOLD}`); for (let i = 0; i < 4; i++) { const a = 24 + i * 90, q = (a * Math.PI) / 180, X = Math.sin(q), Y = Math.cos(q); c.bar([s.x, y, z], [s.x + X * k, y + Y * k, z], k * 0.07, `wood ${OAK}`).put('block', [s.x + X * k * 0.64 + Y * k * 0.1, y + Y * k * 0.64 - X * k * 0.1, z + 0.01], [k * 0.25, k * 0.66, k * 0.035], look ?? 'cloth #f3e6c6', { r: [0, 0, -a] }); } }); },
  sail: (c, _n, look) => { const s = span(c), p = peak(c), h = Math.max(s.h, s.w * 0.6) * 0.95, w = s.w * 0.56; c.put('rod', [p.p[0], p.p[1] + h * 0.45, p.p[2]], [w * 0.09, h, w * 0.09], `wood ${OAK}`); c.as('sail', () => c.put('cloth', [p.p[0], p.p[1] + h * 0.55, p.p[2] + w * 0.09], [w, h * 0.68, w * 0.28], look ?? 'cloth #f3ead6').put('rod', [p.p[0], p.p[1] + h * 0.89, p.p[2] + w * 0.05], [w * 1.12, w * 0.07, w * 0.07], `wood ${OAK}`)); },
  flag: (c, _n, look) => { const s = span(c), p = peak(c), h = s.h * 0.36; c.put('rod', [p.p[0], p.p[1] + h * 0.45, p.p[2]], [h * 0.09, h, h * 0.09], `wood ${OAK}`); c.as('flag', () => c.put('cloth', [p.p[0] + h * 0.36, p.p[1] + h * 0.72, p.p[2]], [h * 0.66, h * 0.4, h * 0.14], look ?? `cloth ${RED}`)); },
  handle: (c, _n, look) => { const s = span(c), y = s.y + s.h * 0.55; c.put('ring', [c.side(y, s.z, -1) - s.w * 0.08, y, s.z], [s.w * 0.4, s.h * 0.5, s.w * 0.11], look ?? 0); },
  lid: (c, _n, look) => { const s = span(c), y = c.above(s.x, s.z); c.as('lid', () => c.put('ball', [s.x, y + s.h * 0.02, s.z], [s.w * 0.66, s.h * 0.22, s.d * 0.66], look ?? 1).put('ball', [s.x, y + s.h * 0.16, s.z], [s.w * 0.15, s.w * 0.15, s.w * 0.15], 2)); },
  spout: (c, _n, look) => { const s = span(c), y = s.y + s.h * 0.4, x = c.side(y, s.z, 1); c.bars([[x - s.w * 0.06, y, s.z], [x + s.w * 0.16, y + s.h * 0.1, s.z], [x + s.w * 0.24, y + s.h * 0.34, s.z]], s.w * 0.2, s.w * 0.13, look ?? 0).mark('spout', [x + s.w * 0.26, y + s.h * 0.4, s.z], 0.2); },
  strings: (c, n) => { const s = span(c); c.as('strings', () => { for (let i = 0; i < Math.max(4, Math.min(6, n)); i++) { const x = s.x + (i - 1.5) * s.w * 0.06; c.bar([x, s.y + s.h * 0.2, c.front(x, s.y + s.h * 0.3) + 0.03], [x, s.y + s.h * 0.95, c.front(x, s.y + s.h * 0.85) + 0.03], s.w * 0.016, CREAM); } }); },

  door: (c, _n, look) => { const s = span(c), h = s.h * 0.34, w = Math.min(h * 0.62, s.w * 0.34), z = c.front(s.x, s.y + h * 0.4); door(c, [s.x, s.y, z], w, h, look ?? `wood ${DARK}`); },
  windows: (c, n) => { const s = span(c), spots: [number, number][] = n === 1 ? [[0.5, 0.62]] : [[0.32, 0.52], [0.68, 0.52], [0.5, 0.78], [0.32, 0.3], [0.68, 0.3]]; for (const [u, v] of spots.slice(0, Math.max(1, Math.min(5, n)))) window(c, onFront(c, s, u, v), Math.min(s.w, s.h) * 0.13, Math.min(s.w, s.h) * 0.16, `wood ${DARK}`); },
  chimney: (c, _n, look) => { const s = span(c), z = s.z - s.d * 0.08, x = [0.2, -0.2, 0].map((u) => s.x + s.w * u).reduce((a, b) => (c.above(b, z) > c.above(a, z) + s.h * 0.12 ? b : a)), y = c.above(x, z), k = Math.min(s.w, s.h) * 0.15; c.put('block', [x, y + k * 0.7, z], [k, k * 2.2, k], look ?? `stone ${STONE}`).put('block', [x, y + k * 1.8, z], [k * 1.35, k * 0.34, k * 1.35], look ?? `stone ${STONE}`).mark('spout', [x, y + k * 2, z], 0.2); },
  house: (c) => { FEATURES.door(c, 1); FEATURES.windows(c, 2); FEATURES.chimney(c, 1); },
  roof: (c, _n, look) => { const s = span(c), y = s.b.max[1]; c.put('cone', [s.x, y + s.h * 0.16, s.z], [s.w * 1.14, s.h * 0.46, s.d * 1.14], look ?? 'wood #a8482f').mark('top', [s.x, y + s.h * 0.38, s.z], 0.2); },
  battlements: (c, n, look) => { const s = span(c), y = c.above(s.x, s.z), R = Math.min(s.w, s.d) * 0.36, k = R * 0.5; c.around(Math.max(5, Math.min(8, n)), (a) => c.put('block', [s.x + Math.cos(a) * R, y + k * 0.3, s.z + Math.sin(a) * R], [k * 0.8, k, k * 0.8], look ?? `stone ${STONE}`, { r: [0, -(a * 180) / Math.PI, 0] })); },
  ladder: (c, _n, look) => { const s = span(c), h = s.h * 0.7, x = s.x + s.w * 0.12, z = c.front(x, s.y + h * 0.6); for (const q of [-1, 1]) c.bar([x + q * s.w * 0.07, s.y, z + s.d * 0.26], [x + q * s.w * 0.07, s.y + h, z + 0.02], s.w * 0.035, look ?? `wood ${PALE}`); for (let i = 1; i < 5; i++) c.bar([x - s.w * 0.07, s.y + (h * i) / 5, z + s.d * 0.26 * (1 - i / 5) + 0.01], [x + s.w * 0.07, s.y + (h * i) / 5, z + s.d * 0.26 * (1 - i / 5) + 0.01], s.w * 0.03, look ?? `wood ${PALE}`); },

  bell: (c, _n, look) => { const s = span(c), p = peak(c), k = Math.min(s.w, s.h) * 0.3; if (s.h > s.w * 1.4 || p.w < k * 0.7) { const x = c.side(s.y + s.h * 0.7, s.z, 1); c.bar([x - 0.02, s.y + s.h * 0.78, s.z], [x + k * 0.9, s.y + s.h * 0.78, s.z], k * 0.15, `wood ${OAK}`); hang([x + k * 0.72, s.y + s.h * 0.76, s.z]); } else { for (const q of [-1, 1]) c.put('rod', [p.p[0] + q * k * 0.8, p.p[1] + k * 0.7, p.p[2]], [k * 0.14, k * 1.5, k * 0.14], `wood ${OAK}`); c.put('rod', [p.p[0], p.p[1] + k * 1.42, p.p[2]], [k * 2, k * 0.16, k * 0.16], `wood ${OAK}`); hang([p.p[0], p.p[1] + k * 1.36, p.p[2]]); }
    function hang(q: V): void { c.as('bell', () => c.put('cone', [q[0], q[1] - k * 0.5, q[2]], [k * 0.98, k * 1.06, k * 0.98], look ?? `brass ${GOLD}`).put('ring', [q[0], q[1] - k * 0.94, q[2]], [k * 1.06, k * 0.16, k * 1.06], look ?? `brass ${GOLD}`).put('ball', [q[0], q[1] - k * 1.02, q[2]], [k * 0.26, k * 0.28, k * 0.26], 'brass #a8743a')); } },
  lantern: (c, _n, look) => { const s = span(c), k = Math.min(s.w, s.h) * 0.26, y = s.y + s.h * 0.72, x = c.side(y, s.z, 1); c.bar([x - 0.02, y + k * 0.9, s.z], [x + k * 0.9, y + k * 1.1, s.z], k * 0.14, `wood ${OAK}`); c.as('lamp', () => c.put('block', [x + k * 0.74, y + k * 0.28, s.z], [k * 0.72, k * 0.86, k * 0.72], look ?? `glow ${AMBER}`).put('cone', [x + k * 0.74, y + k * 0.84, s.z], [k * 1.05, k * 0.42, k * 1.05], `wood ${DARK}`).put('block', [x + k * 0.74, y - k * 0.2, s.z], [k * 0.9, k * 0.14, k * 0.9], `wood ${DARK}`)); },
  candles: (c, n) => { const s = span(c), p = peak(c), k = Math.min(s.w, s.h) * 0.12, m = Math.max(1, Math.min(6, n)), R = m > 1 ? p.w * 0.32 : 0; for (let i = 0; i < m; i++) { const a = (i / m) * Math.PI * 2 + 0.5, x = p.p[0] + Math.cos(a) * R, z = p.p[2] + Math.sin(a) * R, y = c.above(x, z); c.put('rod', [x, y + k * 0.85, z], [k * 0.8, k * 1.9, k * 0.8], '#f3e8cf').put('drop', [x, y + k * 2.4, z], [k * 0.66, k * 1.3, k * 0.66], 'glow #ffc45a', { l: 'flame' }); } },
  chimes: (c, n) => { const s = span(c), y = s.y + s.h * 0.74, m = Math.max(4, Math.min(6, n)); c.as('chimes', () => { for (let i = 0; i < m; i++) { const x = s.b.min[0] + s.w * (0.22 + (0.56 * i) / (m - 1)), h = s.h * (0.3 - Math.abs(i - (m - 1) / 2) * 0.03), z = c.front(x, y) + s.d * 0.06; c.put('rod', [x, y - h * 0.5, z], [s.w * 0.05, h, s.w * 0.05], 'brass #8fa9a8'); } }); },
  clock: (c) => { const s = span(c), k = Math.min(s.w, s.h) * 0.42, y = s.y + s.h * 0.62; clockFace(c, [s.x, y, Math.max(c.front(s.x, y), c.front(s.x, y - k * 0.3)) + k * 0.05], k, `brass ${GOLD}`); if (c.face) c.face.drawn = false; },
  gears: (c, n) => { const s = span(c); c.as('gear', () => { for (let i = 0; i < Math.max(1, Math.min(3, n)); i++) { const p = onFront(c, s, 0.34 + i * 0.27, 0.42 + (i % 2) * 0.2), k = Math.min(s.w, s.h) * (0.3 - i * 0.05); c.put('ring', add(p, [0, 0, k * 0.1]), [k, k, k * 0.24], i % 2 ? 'brass #a8673a' : `brass ${BRASS}`).put('rod', add(p, [0, 0, k * 0.08]), [k * 0.34, k * 0.34, k * 0.26], 'brass #a8673a'); c.around(6, (a) => c.put('block', add(p, [Math.cos(a) * k * 0.53, Math.sin(a) * k * 0.53, k * 0.1]), [k * 0.22, k * 0.2, k * 0.2], i % 2 ? 'brass #a8673a' : `brass ${BRASS}`, { r: [0, 0, (a * 180) / Math.PI], k: 1 })); } }); },
  key: (c, _n, look) => { const s = span(c), y = s.y + s.h * 0.45, x = c.side(y, s.z, 1), k = s.h * 0.13; c.as('gear', () => c.put('rod', [x + k * 0.5, y, s.z], [k * 1.3, k * 0.22, k * 0.22], look ?? `brass ${GOLD}`).put('ring', [x + k * 1.3, y + k * 0.42, s.z], [k * 0.86, k * 0.86, k * 0.2], look ?? `brass ${GOLD}`).put('ring', [x + k * 1.3, y - k * 0.42, s.z], [k * 0.86, k * 0.86, k * 0.2], look ?? `brass ${GOLD}`)); },
  jet: (c) => { const s = span(c), p = c.marks.spout?.p ?? peak(c).p, k = s.h * 0.14; c.as('jet', () => { c.put('drop', add(p, [0, k * 1.1, 0]), [k * 0.6, k * 2, k * 0.6], WATER); c.around(4, (a) => c.put('drop', add(p, [Math.cos(a) * k * 0.8, k * 1.0, Math.sin(a) * k * 0.8]), [k * 0.42, k * 1.3, k * 0.42], WATER, { r: [Math.sin(a) * 46, 0, -Math.cos(a) * 46] }), 0.5); }); c.mark('spout', add(p, [0, k * 1.6, 0]), 0.2); },
  cloud: (c) => { const s = span(c), p = peak(c), k = Math.max(0.5, s.w) * 0.9; c.as('cloud', () => c.at([p.p[0], p.p[1] + k * 0.52, p.p[2]], [0, 0, 0], k, () => puffs(c, 0, 0.72, 'cloth #dfe6ea'))); for (const [x, y] of [[-0.24, 0.2], [0.02, 0.1], [0.26, 0.22]] as const) c.put('drop', [p.p[0] + x * k, p.p[1] + y * k, p.p[2] + k * 0.12], [k * 0.08, k * 0.17, k * 0.08], WATER, { k: 1 }); },
  rays: (c, n) => { const s = span(c), y = s.y + s.h * 0.6, R = Math.max(s.w, s.h) * 0.5; c.as('rays', () => c.around(Math.max(7, Math.min(11, n)), (a) => c.put('cone', [s.x + Math.cos(a) * R * 1.05, y + Math.sin(a) * R * 1.05, s.z - s.d * 0.12], [R * 0.24, R * 0.44, R * 0.14], 'glow #f2a63a', { r: [0, 0, (a * 180) / Math.PI - 90] }))); },
  star: (c, n, look) => { const s = span(c), p = peak(c), k = Math.min(s.w, s.h) * 0.3; if (n > 1) { for (let i = 0; i < Math.min(5, n); i++) { const q = onFront(c, s, 0.28 + ((i * 0.37) % 0.5), 0.3 + ((i * 0.23) % 0.55)); c.put('star', add(q, [0, 0, k * 0.08]), [k * 0.62, k * 0.62, k * 0.22], look ?? 'glow #ffd25e'); } } else c.as('star', () => c.put('star', [p.p[0], p.p[1] + k * 0.5, p.p[2]], [k, k, k * 0.34], look ?? 'glow #ffd25e')); },
  balloons: (c, n, look) => { const s = span(c), p = peak(c), k = Math.max(s.w, s.h) * 0.24, m = Math.max(1, Math.min(6, n)), P = [RED, GOLD, BLUE, '#5f9a5a', '#c46a7c', PLUM]; c.as('balloons', () => { for (let i = 0; i < m; i++) { const a = (i / m) * Math.PI * 2 + 0.6, r = m > 1 ? k * (m > 3 ? 1.0 : 0.72) : 0, q: V = [p.p[0] + Math.cos(a) * r, p.p[1] + s.h * 0.62 + (i % 2) * k * 0.7, p.p[2] + Math.sin(a) * r * 0.8]; c.bar(add(p.p, [0, -0.02, 0]), add(q, [0, -k * 0.6, 0]), k * 0.045, ROPE).put('egg', q, [k, k * 1.22, k], look ?? P[i], { r: [180, 0, 0] }).put('cone', add(q, [0, -k * 0.64, 0]), [k * 0.2, k * 0.16, k * 0.2], look ?? P[i], { k: 1 }); } }); },
  umbrella: (c, _n, look) => { const s = span(c), p = peak(c), k = Math.max(s.w, 0.4) * 1.0, x = p.p[0] + s.w * 0.16; c.put('rod', [x, p.p[1] + k * 0.3, p.p[2]], [k * 0.05, k * 0.72, k * 0.05], `wood ${OAK}`); canopy(c, x, p.p[1] + k * 0.5, p.p[2], k * 1.1, look ?? `cloth ${RED}`, `cloth ${CREAM}`); },

  roots: (c, n) => { const s = span(c); c.around(Math.max(4, Math.min(7, n)), (a) => c.bars([[s.x + Math.cos(a) * s.w * 0.3, s.y + s.h * 0.12, s.z + Math.sin(a) * s.d * 0.3], [s.x + Math.cos(a) * s.w * 0.52, s.y + 0.02, s.z + Math.sin(a) * s.d * 0.52], [s.x + Math.cos(a + 0.2) * s.w * 0.72, s.y, s.z + Math.sin(a + 0.2) * s.d * 0.7]], s.w * 0.12, s.w * 0.06, `bark #7a5638`), 0.4); },
  branches: (c, n) => { const s = span(c), p = peak(c); c.as('crown', () => { for (let i = 0; i < Math.max(2, Math.min(4, n)); i++) { const w = i % 2 ? -1 : 1, q: V = [p.p[0] + w * s.w * 0.3, p.p[1] + s.h * (0.24 + 0.08 * i), p.p[2]]; c.bar([p.p[0] + w * s.w * 0.05, p.p[1] - s.h * 0.04, p.p[2]], q, s.w * 0.08, 'bark #7a5638').put('leaf', add(q, [w * s.w * 0.07, s.h * 0.08, 0]), [s.w * 0.15, s.h * 0.24, s.w * 0.05], `leaf ${LEAF}`, { r: [0, 0, w * -50] }); } }); },
  leaves: (c, n, look) => { const s = span(c), p = peak(c); c.as('crown', () => { for (let i = 0; i < Math.max(2, Math.min(7, n)); i++) { const a = (i / n) * Math.PI * 2 + 0.3; c.put('leaf', [p.p[0] + Math.cos(a) * s.w * 0.12, p.p[1] + s.h * 0.1, p.p[2] + Math.sin(a) * s.w * 0.12], [s.w * 0.16, s.h * 0.3, s.w * 0.05], look ?? `leaf ${LEAF}`, { r: [Math.sin(a) * 42, 0, -Math.cos(a) * 42] }); } }); },
  flowers: (c, n, look) => { const s = span(c), k = Math.min(s.w, s.h) * 0.13, P = ['#e2708a', '#f3e6c6', GOLD, '#b99ad0', RED]; for (let i = 0; i < Math.max(1, Math.min(4, n)); i++) { const u = 0.5 + ((i % 2 ? 1 : -1) * (0.1 + 0.09 * i)), x = s.b.min[0] + s.w * u, z = s.z + s.d * (i % 2 ? 0.12 : -0.02), y = c.above(x, z) + k * 0.4; c.at([x, y, z + k * 0.2], [-34, 0, 0], 1, () => c.around(5, (a) => c.put('ball', [Math.cos(a) * k * 0.62, Math.sin(a) * k * 0.62, 0], [k * 0.86, k * 0.86, k * 0.4], look ?? P[i], { k: i > 1 ? 1 : 0 })).put('ball', [0, 0, k * 0.16], [k * 0.62, k * 0.62, k * 0.4], look === GOLD || i === 2 ? '#8a4b32' : GOLD)); } },
  moss: (c, n) => { const s = span(c); for (let i = 0; i < Math.max(2, Math.min(5, n)); i++) { const x = s.x + (c.r() - 0.5) * s.w * 0.7, z = s.z + (c.r() - 0.5) * s.d * 0.6, y = c.above(x, z), k = s.w * (0.2 + c.r() * 0.14); c.put('ball', [x, y - k * 0.06, z], [k * 1.3, k * 0.42, k * 1.2], 'moss #6d9a3a', { k: 1 }); } },
  spikes: (c, n, look) => { const s = span(c), m = Math.max(5, Math.min(14, n)); for (let i = 0; i < m; i++) { const a = i * 2.4, v = 0.3 + (i / m) * 0.6, y = s.y + s.h * v, x = c.side(y, s.z, Math.cos(a) > 0 ? 1 : -1) * Math.abs(Math.cos(a)), z = s.z + Math.sin(a) * s.d * 0.46 * Math.sqrt(Math.max(0.1, 1 - (v - 0.5) ** 2)); c.bar([x * 0.96, y, z], [x * 0.96 + Math.cos(a) * s.w * 0.14, y + s.h * 0.05, z + Math.sin(a) * s.w * 0.14], s.w * 0.07, look ?? '#f3ead2', { k: 1 }, 'cone'); } },
  spots: (c, n, look) => { const s = span(c), tone = look ?? shift(c.skin[1]?.c ?? CREAM, 0, 1, 1), f = c.face; let left = Math.max(5, Math.min(9, n)); for (let i = 0; i < 26 && left; i++) { const a = i * 2.4, v = 0.16 + ((i * 0.618) % 1) * 0.72, y = s.y + s.h * v, d: V = [Math.sin(a), 0, Math.abs(Math.cos(a)) + 0.12], from: V = [s.x + d[0] * 9, y, s.z + d[2] * 9], t = c.ray(from, [-d[0], 0, -d[2]]); if (t === null) continue; const p = add(from, [-d[0], 0, -d[2]], t), k = Math.min(s.w, s.h) * (0.1 + ((i * 0.37) % 1) * 0.08); if (f?.drawn && Math.hypot(p[0] - f.p[0], p[1] - f.p[1], p[2] - f.p[2]) < f.r * 1.05) continue; if (Math.hypot(p[0] - s.x, p[2] - s.z) < Math.min(s.w, s.d) * 0.14) continue; c.put('ball', p, [k, k, k], tone, { k: 1 }); left--; } },
  stripes: (c, n, look) => {
    // Round the biggest part only, or a teapot's stripes would reach for its spout.
    const core = [c.bits.reduce((a, b) => (b.z[0] * b.z[1] * b.z[2] > a.z[0] * a.z[1] * a.z[2] ? b : a))], b = c.box(core), h = b.max[1] - b.min[1], x = core[0].p[0], z = core[0].p[2], m = Math.max(3, Math.min(4, n));
    for (let i = 0; i < m; i++) { const y = b.min[1] + h * (0.22 + (0.62 * i) / m), a = c.ray([x + 20, y, z], [-1, 0, 0], core), f = c.ray([x, y, z + 20], [0, 0, -1], core); if (a === null || f === null) continue; c.put('ring', [x, y, z], [(20 - a) * 2.06, h * 0.085, (20 - f) * 2.06], look ?? c.skin[1]?.c ?? CREAM, { k: 1 }); }
  },
  patches: (c, n) => { const s = span(c), P = ['cloth #c46a7c', 'cloth #3f7a72', `cloth ${GOLD}`]; for (let i = 0; i < Math.max(2, Math.min(3, n)); i++) { const p = onFront(c, s, 0.3 + ((i * 0.43) % 0.46), 0.26 + i * 0.17), k = Math.min(s.w, s.h) * 0.17; c.put('block', p, [k, k, k * 0.16], P[i], { r: [0, (p[0] - s.x) * 60, i * 17 - 12], k: 1 }); } },
  bites: (c, n) => { const s = span(c); for (let i = 0; i < Math.max(2, Math.min(4, n)); i++) { const y = s.y + s.h * (0.26 + 0.2 * i), w = i % 2 ? -1 : 1, x = c.side(y, s.z, w); c.put('ball', [x - w * s.w * 0.035, y, s.z + s.d * 0.12], [s.w * 0.085, s.h * 0.085, s.w * 0.15], `wood #ecd0a0`, { k: 1 }).put('ball', [x - w * s.w * 0.035, y + s.h * 0.062, s.z + s.d * 0.12], [s.w * 0.08, s.h * 0.07, s.w * 0.13], `wood #ecd0a0`, { k: 1 }); } },
  cap: (c, _n, look) => { const s = span(c), y = s.b.max[1] - s.h * 0.06, k = Math.max(s.w, s.d) * 1.16; c.as('crown', () => { c.put('ball', [s.x, y, s.z], [k, k * 0.58, k], look ?? '#c23b2c'); for (const [a, h, q] of [[0.7, 0.5, 0.16], [1.7, 0.7, 0.14], [2.6, 0.4, 0.17], [1.4, 0.25, 0.14], [3.8, 0.6, 0.15], [5.4, 0.55, 0.16]] as const) c.put('ball', [s.x + Math.cos(a) * Math.cos(h) * k * 0.49, y + Math.sin(h) * k * 0.28, s.z + Math.sin(a) * Math.cos(h) * k * 0.49], [q * k, q * k * 0.6, q * k], '#fbf3e0'); }); c.mark('top', [s.x, y + k * 0.28, s.z], k * 0.5); },
  shell: (c, _n, look) => { const s = span(c), k = Math.max(s.h, s.d) * 0.72, p: V = [s.x - s.w * 0.06, s.y + s.h * 0.52, s.b.min[2] + k * 0.02]; c.as('shell', () => { c.put('ball', p, [k, k, k * 0.6], look ?? '#b8693c'); for (const q of [0.76, 0.46]) c.put('ring', add(p, [k * 0.1, k * 0.04, -k * 0.2]), [k * q, k * q, k * 0.14], '#e8cf9f'); }); },
  fins: (c, n, look) => { const s = span(c), m = Math.max(3, Math.min(4, n)); c.around(m, (a) => c.put('wedge', [s.x + Math.cos(a) * s.w * 0.54, s.y + s.h * 0.2, s.z + Math.sin(a) * s.d * 0.54], [s.w * 0.08, s.h * 0.4, s.w * 0.3], look ?? RED, { r: [0, 90 - (a * 180) / Math.PI, 0] }), 0.52); },
  ribbons: (c, n, look) => { const s = span(c); for (let i = 0; i < Math.max(2, Math.min(4, n)); i++) { const p = onFront(c, s, 0.3 + i * 0.14, 0.6); c.put('cloth', add(p, [0, -s.h * 0.18, s.d * 0.04]), [s.w * 0.08, s.h * 0.42, s.w * 0.07], look ?? [RED, GOLD, BLUE, PINK].map((q) => `cloth ${q}`)[i]); } },
  basket: (c) => { const s = span(c), k = s.w * 0.62; c.put('cup', [s.x, s.y - k * 0.3, s.z], [k, k * 0.5, k], 'cloth #b07a42').put('ring', [s.x, s.y - k * 0.08, s.z], [k * 1.06, k * 0.13, k * 1.06], 'cloth #8a5f38'); },
};
/** The few of those that an animal wears instead of carrying. */
const WORN = new Set(['hat', 'crown', 'flower crown', 'umbrella', 'balloon', 'pinwheel', 'wheel', 'bicycle', 'cloud', 'leaf', 'fern', 'basket']);
/** Nouns that do better fixed on as a part than standing beside. */
const FIXED: Record<string, string> = { bell: 'bell', lantern: 'lantern', lamp: 'lantern', candle: 'candles', clock: 'clock', 'grandfather clock': 'clock', 'wind chime': 'chimes', gear: 'gears', key: 'key', wheel: 'wheels', bicycle: 'wheels', cloud: 'cloud', star: 'star', sun: 'rays', balloon: 'balloons', umbrella: 'umbrella', door: 'door', window: 'windows', ladder: 'ladder', flower: 'flowers', tulip: 'flowers', rose: 'flowers', leaf: 'leaves', fern: 'leaves', tree: 'branches', crown: 'crown', hat: 'hat', pinwheel: 'propeller', windmill: 'sails', mushroom: 'cap', house: 'house', fountain: 'jet', basket: 'basket', moon: 'star', 'flower crown': 'flowers' };
const PARTS: Record<string, string> = {
  eye: 'eyes', face: 'eyes', smile: 'eyes', leg: 'legs', foot: 'legs', paw: 'legs', toe: 'legs', shoe: 'legs', boot: 'legs', tentacle: 'tentacles', arm: 'arms', hand: 'arms', claw: 'arms', pincer: 'arms', wing: 'wings', feather: 'wings', ear: 'ears', tail: 'tail', horn: 'horns', antler: 'antlers', beak: 'beak', nose: 'nose', tooth: 'teeth', fang: 'teeth', tongue: 'tongue', moustache: 'moustache', mustache: 'moustache', beard: 'beard', hair: 'hair', mane: 'hair', glasses: 'glasses', spectacle: 'glasses', scarf: 'scarf', bow: 'bow', 'bow tie': 'bow', bowtie: 'bow', button: 'buttons',
  wheel: 'wheels', propeller: 'propeller', rotor: 'propeller', sail: 'sail', mast: 'sail', flag: 'flag', banner: 'flag', bunting: 'ribbons', handle: 'handle', lid: 'lid', spout: 'spout', string: 'strings', door: 'door', window: 'windows', chimney: 'chimney', roof: 'roof', battlement: 'battlements', turret: 'battlements', ladder: 'ladder', stair: 'ladder', cog: 'gears', cogwheel: 'gears', gear: 'gears', pipe: 'chimney', funnel: 'chimney', root: 'roots', branch: 'branches', twig: 'branches', leaf: 'leaves', flower: 'flowers', petal: 'flowers', moss: 'moss', spike: 'spikes', spine: 'spikes', thorn: 'spikes', spot: 'spots', dot: 'spots', stripe: 'stripes', patch: 'patches', bite: 'bites', 'tooth mark': 'bites', shell: 'shell', fin: 'fins', ribbon: 'ribbons', ray: 'rays', chime: 'chimes', lamp: 'lantern', light: 'lantern', lantern: 'lantern', candle: 'candles', balloon: 'balloons', star: 'star', bell: 'bell', clock: 'clock', key: 'key', umbrella: 'umbrella', parasol: 'umbrella',
};
const COUNTED: Record<string, number> = { legs: 2, eyes: 2, wheels: 4, windows: 2, tentacles: 8, arms: 2, candles: 1, balloons: 3, star: 1, leaves: 4, flowers: 3, roots: 5, spots: 7, stripes: 4, spikes: 10, gears: 2, branches: 3, buttons: 3, patches: 3, chimes: 5, strings: 4, rays: 9, bites: 3, ribbons: 3, battlements: 6, fins: 3, moss: 4 };
/** Which limb a part belongs to, so `without wings` can take it off again. */
const LIMB_OF: Record<string, string> = { legs: 'legs', wings: 'wings', tail: 'tail', arms: 'arms', wheels: 'wheel', sail: 'sail', flag: 'flag', lid: 'lid', door: 'door', handle: 'handle' };

/* ---------- words ---------- */

const list = (text: string) => text.split(' ');
export const COLOURS: Readonly<Record<string, string>> = {
  red: '#c0402e', scarlet: '#cf3a2c', crimson: '#a62a3a', maroon: '#7c2f38', orange: '#d9772e', amber: '#e09a34', yellow: '#e8bb3a', gold: '#e3b341', golden: '#e3b341', mustard: '#c99a2e', green: '#6a9a3f', lime: '#a3bf45', olive: '#83883f', emerald: '#2f8a5c', mint: '#9fcfae', teal: '#2f8480', turquoise: '#46a8a2', aqua: '#5fb8bf', blue: '#3f6fa6', navy: '#2f4470', indigo: '#46458a', purple: '#775293', violet: '#8a62a8', lilac: '#b39ad0', lavender: '#b3a6d6', plum: '#7c4a78', pink: '#e08a9e', rose: '#d3687c', magenta: '#b8407c', peach: '#eab08a', coral: '#e2745a', white: '#f1eadb', cream: '#efe2c4', ivory: '#f0e6cf', black: '#322c2e', grey: '#8f8d88', gray: '#8f8d88', silver: '#b4bcbf', brown: '#7d5233', tan: '#c49a6c', beige: '#d9c4a0', copper: '#b8683f', bronze: '#a9743a', ginger: '#cf7430', blonde: '#e3c27a',
};
const RAINBOW = new Set(list('rainbow colourful colorful multicoloured multicolored colours colors'));
const TINTS: Record<string, [s: number, l: number]> = { dark: [1, 0.66], deep: [1.1, 0.75], pale: [0.7, 1.28], light: [0.9, 1.2], bright: [1.25, 1.1], pastel: [0.62, 1.3], dusty: [0.6, 0.96], faded: [0.5, 1.1] };
const STUFFS: Record<string, [Stuff, string?]> = {
  wooden: ['wood', '#a8703f'], wood: ['wood', '#a8703f'], timber: ['wood', '#a8703f'], driftwood: ['wood', '#b3a48f'], twig: ['bark', '#8a5f3c'], stick: ['bark', '#8a5f3c'], log: ['bark', '#8a5f3c'], bark: ['bark', '#7a5638'], stone: ['stone', '#9f9c93'], rock: ['stone', '#8f8c85'], granite: ['stone', '#87868a'], marble: ['stone', '#dad6cc'], brick: ['stone', '#a8553a'], slate: ['stone', '#5f6872'], pebble: ['stone', '#a5a198'], mossy: ['moss', '#6d9a3a'], moss: ['moss', '#6d9a3a'], cloth: ['cloth', undefined], fabric: ['cloth', undefined], felt: ['cloth', undefined], velvet: ['cloth', undefined], silk: ['cloth', undefined], canvas: ['cloth', '#e0cfa6'], paper: ['cloth', '#f0e6cf'], cardboard: ['cloth', '#c49a62'], knitted: ['cloth', undefined], woollen: ['cloth', undefined], woolen: ['cloth', undefined], wool: ['cloth', '#efe2c8'], woolly: ['cloth', '#efe2c8'], quilted: ['cloth', undefined], straw: ['cloth', '#dcb866'], wicker: ['cloth', '#c9964f'], brass: ['brass', '#d9a441'], metal: ['brass', '#8f9a9c'], iron: ['brass', '#5d6468'], steel: ['brass', '#9aa6aa'], tin: ['brass', '#a8b0b0'], bronze: ['brass', '#a9743a'], copper: ['brass', '#b8683f'], golden: ['brass', '#e3b341'], gold: ['brass', '#e3b341'], silver: ['brass', '#bcc4c6'], furry: ['fur', undefined], fluffy: ['fur', undefined], hairy: ['fur', undefined], fuzzy: ['fur', undefined], fur: ['fur', '#9a6a44'], leafy: ['leaf', '#5f9238'], ivy: ['leaf', '#4a7a3a'], clay: ['clay', undefined], ceramic: ['clay', undefined], porcelain: ['clay', '#eef0ec'], china: ['clay', '#eef0ec'], terracotta: ['clay', '#c46a42'], mud: ['clay', '#7a5638'], muddy: ['clay', '#7a5638'], glass: ['clay', '#a9d6d6'], crystal: ['clay', '#b9d3ea'], ice: ['clay', '#cfe6ee'], icy: ['clay', '#cfe6ee'], bone: ['clay', '#eadfc6'], wax: ['clay', '#f0dfb4'], snow: ['clay', '#eef2f2'],
};
const SIZES: Record<string, [k: number, build: V]> = {};
const sized = (words: string, k: number, build: V = [1, 1, 1]) => { for (const w of list(words)) SIZES[w] = [k, build]; };
sized('tiny wee teeny minute miniature microscopic', 0.42); sized('small little mini baby', 0.62); sized('big large great', 1.16); sized('huge giant enormous gigantic massive colossal', 1.3); sized('tall high towering', 1.12, [0.88, 1.36, 0.88]); sized('long stretched', 1.1, [1.36, 0.96, 1]); sized('short squat stumpy stubby', 0.86, [1.12, 0.72, 1.12]); sized('wide broad', 1.05, [1.32, 0.92, 1.1]); sized('fat chubby plump round tubby chunky rotund', 1, [1.2, 0.94, 1.2]); sized('thin skinny slim slender narrow lanky', 0.96, [0.74, 1.16, 0.74]); sized('flat squashed', 0.96, [1.16, 0.56, 1.16]);
const WONKY = new Set(list('crooked wonky wobbly leaning bent tilted lopsided twisted wobbling teetering curly slanted askew precarious drunken'));
const FEELS: Record<string, string> = {};
const feels = (mood: string, words: string) => { for (const w of list(words)) FEELS[w] = mood; };
feels('grumpy', 'grumpy cross angry mad furious grouchy cranky moody fierce stern stubborn annoyed grumbling scowling'); feels('sleepy', 'sleepy sleeping tired dozy snoozing drowsy asleep lazy dreamy dozing napping yawny'); feels('proud', 'proud smug posh fancy grand brave heroic noble regal royal pompous important elegant'); feels('shy', 'quiet shy bashful timid nervous blushing modest gentle embarrassed'); feels('happy', 'patient happy cheerful jolly merry smiling friendly glad excited silly kind loving joyful cheery warm welcoming lovely nice'); feels('sad', 'sad lonely gloomy miserable homesick melancholy crying mournful sorry weepy lost'); feels('surprised', 'surprised startled shocked astonished amazed curious'); feels('scared', 'scared frightened worried anxious terrified spooked jumpy panicky'); feels('cheeky', 'cheeky mischievous naughty sly sneaky clever nosy playful wily suspicious');
const WEARS: Record<string, string> = {};
for (const [w, words] of [['old', 'old ancient weathered dusty worn antique tatty shabby forgotten abandoned rickety'], ['rusty', 'rusty rusted corroded'], ['broken', 'broken cracked ruined smashed wrecked half-broken'], ['chewed', 'chewed gnawed nibbled bitten chewy half-eaten'], ['patched', 'patched patchwork mended stitched repaired sewn'], ['half', 'unfinished finished half'], ['mossy', 'mossy overgrown ivy-covered'], ['shiny', 'shiny polished new gleaming sparkling glossy'], ['spotty', 'spotty spotted dotty polka freckled speckled'], ['stripy', 'stripy striped stripey'], ['spiky', 'spiky prickly thorny'], ['flowery', 'flowery blooming floral blossoming'], ['burnt', 'burnt charred sooty']] as const) for (const q of list(words)) WEARS[q] = w;
const COUNTS: Record<string, number> = { one: 1, single: 1, two: 2, couple: 2, pair: 2, double: 2, three: 3, triple: 3, few: 3, some: 3, four: 4, several: 4, five: 5, six: 6, many: 6, seven: 7, lots: 7, eight: 8, nine: 9, ten: 10, twelve: 12, dozen: 12 };

interface Verb { do: Does; on: Hears; pitch?: number; limb?: string; also?: Does }
const VERBS: Record<string, Verb> = {};
const verb = (words: string, v: Verb) => { for (const w of list(words)) VERBS[w] = v; };
verb('hum sing', { do: 'note', on: 'wave', pitch: 62 }); verb('purr growl grumble rumble mumble mutter murmur drone', { do: 'note', on: 'near', pitch: 42 }); verb('chime ring tinkle jingle ding tick', { do: 'note', on: 'wave', pitch: 76 }); verb('play', { do: 'note', on: 'wave', pitch: 66 }); verb('toot hoot honk boom roar howl moo bellow thud thump croak clang bong snort', { do: 'note', on: 'wave', pitch: 45 }); verb('quack bark baa beep buzz laugh giggle chuckle talk speak whisper answer call yodel cluck crow caw chatter say tell greet cackle', { do: 'note', on: 'near', pitch: 59 }); verb('squeak whistle chirp tweet squeal peep twitter', { do: 'note', on: 'wave', pitch: 78 }); verb('drum', { do: 'note', on: 'slap', pitch: 45 });
verb('glow shine light gleam shimmer burn', { do: 'glow', on: 'night' }); verb('flash flicker blink twinkle sparkle glitter wink', { do: 'glow', on: 'wave' });
verb('hop jump bounce leap skip bob jiggle bound', { do: 'hop', on: 'wave' }); verb('dance boogie', { do: 'sway', on: 'wave', also: 'hop' }); verb('spin turn twirl whirl rotate revolve orbit pirouette swivel roll', { do: 'spin', on: 'always' });
verb('sway swing rock wobble float drift', { do: 'sway', on: 'always' }); verb('wave', { do: 'sway', on: 'near', limb: 'arms' }); verb('nod', { do: 'sway', on: 'near', limb: 'head' }); verb('wag', { do: 'sway', on: 'near', limb: 'tail' }); verb('flap flutter fly', { do: 'sway', on: 'wave', limb: 'wings' }); verb('shake shiver tremble shudder jiggle waddle wiggle wriggle bow curtsy', { do: 'sway', on: 'near' });
verb('spit rain squirt spout spray drip pour cry sprinkle splash gush dribble leak weep water', { do: 'spit', on: 'wave' }); verb('puff smoke steam blow breathe sigh cough exhale snore', { do: 'puff', on: 'always' }); verb('sneeze burp hiccup', { do: 'puff', on: 'near', also: 'hop' }); verb('open yawn bloom unfold gape clap unfurl hatch pop', { do: 'open', on: 'near' });
/** Verbs that need somebody to do them to, and where that puts the somebody. */
type How = 'of' | 'on' | 'in' | 'under' | 'beside' | 'wear' | 'hold' | 'with' | 'full' | 'for' | 'made' | 'like' | 'without';
const DEEDS: Record<string, How> = {};
for (const [how, words] of [['hold', 'hold share carry hug bring offer give read eat drink cradle balance guard keep sell mend fix bake cook'], ['on', 'ride'], ['wear', 'wear'], ['beside', 'wake chase follow feed watch love meet teach scare tickle visit miss befriend marry fight'], ['under', 'lift'], ['in', 'live hide sleep'], ['like', 'resemble']] as const) for (const w of list(words)) DEEDS[w] = how;
const RELATIONS: Record<string, How> = { on: 'on', upon: 'on', onto: 'on', atop: 'on', 'on top of': 'on', above: 'on', over: 'on', riding: 'on', 'sitting on': 'on', 'standing on': 'on', 'sleeping on': 'on', 'balanced on': 'on', 'balancing on': 'on', 'sat on': 'on', in: 'in', inside: 'in', into: 'in', within: 'in', 'living in': 'in', 'hiding in': 'in', 'sleeping in': 'in', 'sitting in': 'in', under: 'under', below: 'under', beneath: 'under', underneath: 'under', beside: 'beside', near: 'beside', 'next to': 'beside', by: 'beside', against: 'beside', of: 'of', with: 'with', has: 'with', having: 'with', 'full of': 'full', 'filled with': 'full', 'covered in': 'with', 'covered with': 'with', wearing: 'wear', holding: 'hold', carrying: 'hold', reading: 'hold', eating: 'hold', hugging: 'hold', playing: 'hold', for: 'for', 'made of': 'made', 'made from': 'made', 'made out of': 'made', 'built from': 'made', 'built of': 'made', without: 'without', no: 'without', 'shaped like': 'like', 'that looks like': 'like', 'looks like': 'like', 'looking like': 'like', like: 'like' };
const HUSH = new Set(list('a an the my your our his her its it they them their this these those is are was be been being am very really quite so just too also both each every all any other another whole bit kind sort type lot of to at from as if then than or and but who which that what when where while there here you i we me us he she him will would could should can may might must do does did done not only even still again own out up down off away note notes tune song songs music sound sounds loud soft noise low deep bass shrill squeaky time valley back around round about through across along along-side get gets got go goes going come comes let lets make makes made want wants please maybe perhaps something-like someone person people everyone everybody anybody anyone beaver beavers visitor visitors stranger strangers friend-of somewhere place places ever always-on once twice sitting standing looking waiting place looks look seems feels goes near nearby itself themselves yourself good best perfect proper real little-bit slightly rather extremely lovely beautiful pretty cute wonderful funny strange weird odd curious magic magical special favourite favorite certain simple plain ordinary part side top middle front bottom end edge kind-of called named sits stands lives likes like knows thinks remembers forgets waits asks lands says once upon time full build draw show give new day morning world town pond lake river water-side sleep how why more most much less into sort-of inside-of'));

/** Phrases that say when. They come out before the words are read one by one. */
const who = '(?:you|we|i|it|its|he|she|they|people|a|an|the|some|any|every|other|another|someone|somebody|anyone|anybody|everyone|beavers?|persons?|strangers?|visitors?|friends?|passers?|one|is|are|gets?|been|being|big|next|full)';
const whenever = `(?:when(?:ever)?|if|every time|each time|as soon as|once|while)(?: ${who}){0,4}`;
const TRIGGERS: [RegExp, Hears][] = [
  [new RegExp(`\\b${whenever} (?:waves?|ripples?|rings?|pond|water|music|beat)(?: (?:arrives?|comes?|comes in|lands?|hits?|closes?|reaches it|cross(?:es)?|passes(?: by| under)?|goes by|gets there|rings?|plays|starts|sings))?(?: (?:the|a) (?:pond|rim|water))?\\b`, 'g'), 'wave'],
  [/\b(?:on|to|with|in) (?:the |every |each )?(?:beat|music|rhythm|time|waves?|ripples?)\b/g, 'wave'],
  [new RegExp(`\\b${whenever} (?:slaps?|slapped|thumps?|whacks?|hits?|smacks?|bangs?|stomps?|splash(?:es)?|tail slaps?|tails?)(?: (?:it|its|his|her|their|your|a|the|comes?|goes|down|nearby|close|by|on|tail|water|pond|ground|stump))*\\b`, 'g'), 'slap'],
  [new RegExp(`\\b${whenever} (?:dark|night|dusk|sunset|lamps?|sun goes down|sun sets|night comes|asleep|sleeping|moon)(?: (?:falls?|comes?|sets?|goes|down|rises|come|on|out|are|lit))*\\b`, 'g'), 'night'],
  [/\b(?:at|in the|after|by|through the|all|during the|only at|every) (?:night|nights|dark|dusk|evening|midnight|nighttime|bedtime|sunset|moonlight|night time)\b/g, 'night'],
  [new RegExp(`\\b${whenever} (?:touch(?:es|ed)?|pat(?:s|ted)?|pokes?|poked|sits?|push(?:es|ed)?|press(?:es|ed)?|taps?|tapped|knocks?|strokes?|stroked|tickles?|tickled|hugs?|hugged|squeezes?|squeezed|climbs?|jumps?|steps?|stands?|pulls?|pulled|lifts?|shakes?|bumps?|rubs?|leans?|lands?|opens?)(?: (?:it|on|onto|into|in|its|him|her|them|down|the|a|nose|head|belly|tummy|tail|against|over))*\\b`, 'g'), 'touch'],
  [new RegExp(`\\b${whenever} (?:comes?|walks?|gets?|goes|go|pass(?:es)?|arrives?|visits?|approach(?:es)?|looks?|swims?|says?|waves?|talks?|near|close|nearby|smiles?|runs?|stops?)(?: (?:near|close|by|past|up|over|in|home|at|to|it|hello|hi|the|too|along|you|visit|under|through|here|is|are|and))*\\b`, 'g'), 'near'],
  [/\b(?:for|to|at) (?:every |any |all )?(?:visitors?|strangers?|passers by|newcomers|everyone who (?:lands|comes|passes)|whoever (?:lands|comes|passes)|people who pass)(?: by)?\b|\bas (?:you|they|people) (?:pass|come|walk)(?: by| past| near)?\b/g, 'near'],
  [/\b(?:always|all day long|all day|all the time|forever|constantly|never stops?|nonstop|non stop|day and night|endlessly|slowly|gently|softly|quietly)\b/g, 'always'],
];

const ODD: Record<string, string> = { mice: 'mouse', geese: 'goose', teeth: 'tooth', feet: 'foot', wolves: 'wolf', leaves: 'leaf', knives: 'knife', shelves: 'shelf', loaves: 'loaf', cherries: 'cherry', fairies: 'fairy', ponies: 'pony', puppies: 'puppy', people: 'people', oxen: 'ox', scarves: 'scarf', dwarves: 'dwarf', elves: 'elf', thieves: 'thief', candies: 'candy', berries: 'berry', daisies: 'daisy', butterflies: 'butterfly', fireflies: 'firefly', cacti: 'cactus', glasses: 'glasses', ladies: 'lady', spat: 'spit', lit: 'light', sung: 'sing', singing: 'sing', swung: 'swing', cries: 'cry', flies: 'fly', die: 'dice', scissors: 'scissors', moustaches: 'moustache', octopi: 'octopus', bookcases: 'bookcase' };
/** The word as it might be written in one of the lists above. */
function roots(w: string): string[] {
  const out = [w];
  if (ODD[w]) out.push(ODD[w]);
  if (w.endsWith('ies') && w.length > 4) out.push(`${w.slice(0, -3)}y`);
  if (/(?:ches|shes|sses|xes|zes|oes)$/.test(w)) out.push(w.slice(0, -2));
  if (w.endsWith('s') && !w.endsWith('ss') && w.length > 3) out.push(w.slice(0, -1));
  for (const end of ['ing', 'ed']) if (w.endsWith(end) && w.length > end.length + 2) { const s = w.slice(0, -end.length); out.push(s, `${s}e`); if (s.length > 2 && s[s.length - 1] === s[s.length - 2]) out.push(s.slice(0, -1)); }
  if (w.endsWith('y') && w.length > 4) out.push(w.slice(0, -1));
  return out;
}
const find = <T>(table: Record<string, T>, w: string): [T, string] | null => { for (const r of roots(w)) if (Object.hasOwn(table, r)) return [table[r], r]; return null; };

/* ---------- reading a sentence ---------- */

interface Fix { part: string; n: number; tone?: string }
interface Phrase { noun: Noun | null; as: Noun[]; n: number; tones: string[]; tint: [number, number] | null; rainbow: boolean; stuff: [Stuff, string?] | null; like: Noun | null; size: number; build: V; mood: string | null; wear: Set<string>; wonk: boolean; fixes: Fix[]; off: string[]; links: { how: How; to: Phrase; where?: 'back' | 'head' | 'hold' }[]; heap: string | null; acts: { v: Verb; on: Hears | null; word: string }[] }
const blank = (): Phrase => ({ noun: null, as: [], n: 1, tones: [], tint: null, rainbow: false, stuff: null, like: null, size: 1, build: [1, 1, 1], mood: null, wear: new Set(), wonk: false, fixes: [], off: [], links: [], heap: null, acts: [] });

/** Words that arrange other things: `a tower of cups`. */
const HEAPS: Record<string, string> = { tower: 'tower', stack: 'tower', pile: 'pile', heap: 'pile', mound: 'pile', mountain: 'pile', ring: 'ring', circle: 'ring', row: 'row', line: 'row', queue: 'row', parade: 'row', string: 'string', garland: 'string', chain: 'string', bunting: 'string', bunch: 'bunch', bouquet: 'bunch', posy: 'bunch', family: 'pile', group: 'pile', gang: 'pile', crowd: 'pile', choir: 'row', band: 'row', herd: 'pile', flock: 'pile', pack: 'pile', pyramid: 'pile', totem: 'tower', column: 'tower' };

interface Reading { root: Phrase; got: string[]; missed: string[] }
function read(words: string): Reading {
  let text = ` ${words.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/['\u2019](?=s\b)/g, ' ').replace(/['\u2019]/g, '').replace(/[^a-z0-9<>]+/g, ' ').trim()} `;
  const got: string[] = [], missed: string[] = [];
  text = text.replace(/\b(?:in|by|near|at|over|across|to|into|towards|beside) the (?:water|pond|creek|lake|river|rain|sea|grass|garden|fire|sun|moonlight)\b/g, ' ').replace(/\bhalf an? \b/g, 'unfinished ');
  text = text.replace(/\b(?:strapped |tied |stuck |up |sitting |perched )?(on|in|round|around) (?:its|his|her|their|the) (back|head|nose|top|tail|shoulders?|paws?|hands?|arms?|mouth|beak|tummy|lap)\b/g, (_, _on, place: string) => ` <where|${/back|shoulder|tail/.test(place) ? 'back' : /head|top|nose/.test(place) ? 'head' : 'hold'}> `);
  for (const [re, on] of TRIGGERS) text = text.replace(re, (m) => (m.includes('<') ? m : ` <${on}|${m.trim().replace(/ /g, '_')}> `));
  text = text.replace(/\b(?:in|when|with|by|likes|catches|feels) the (?:wind|breeze)(?: (?:blows?|comes?|gets up))?\b/g, ' <always|in_the_wind> ');
  const t = text.trim().split(/\s+/).filter(Boolean), root = blank();
  let cur = root, how: How | null = null, fresh = blank(), verbs = false, loose: { v: Verb; on: Hears | null; word: string }[] = [], held: Hears | null = null, lastNoun = false, count = 0, partOf: Phrase = root, lastFix: Fix | null = null;
  const note = (w: string) => { if (!got.includes(w)) got.push(w); };
  const settle = (p: Phrase) => { // Adjectives gathered so far belong to this phrase.
    p.tones.push(...fresh.tones); p.tint ??= fresh.tint; p.rainbow ||= fresh.rainbow; p.stuff ??= fresh.stuff; p.mood ??= fresh.mood; p.size *= fresh.size; p.build = p.build.map((v, i) => v * fresh.build[i]) as V; p.wonk ||= fresh.wonk; for (const w of fresh.wear) p.wear.add(w); p.fixes.push(...fresh.fixes); if (count) p.n = count; fresh = blank(); count = 0;
  };
  for (let i = 0; i < t.length; i++) {
    const tag = /^<(\w+)\|(.+)>$/.exec(t[i]);
    if (tag && tag[1] === 'where') { const last = partOf.links[partOf.links.length - 1]; if (last) last.where = tag[2] as 'back'; continue; }
    if (tag) {
      const on = tag[1] as Hears, waiting = loose.filter((a) => !a.on);
      if (waiting.length) for (const a of waiting) a.on = on; else held = on;
      note(tag[2].replace(/_/g, ' ')); verbs = true; lastNoun = false; continue;
    }
    // Longest match first: `hot air balloon` before `balloon`.
    let done = false;
    for (let len = Math.min(4, t.length - i); len >= 1 && !done; len--) {
      const raw = t.slice(i, i + len).join(' ');
      if (raw.includes('<')) continue;
      const names = len > 1 ? [raw, ...roots(t[i + len - 1]).map((r) => [...t.slice(i, i + len - 1), r].join(' '))] : roots(raw), last = names.find((n) => NAMES.has(n)), rel = RELATIONS[raw], next = t[i + len];
      const isVerb = len === 1 ? find(VERBS, raw) : null, deed = len === 1 ? find(DEEDS, raw) : null, heap = len === 1 ? names.find((n) => HEAPS[n]) : undefined;
      const act = isVerb && (verbs || !last || (lastNoun && raw.endsWith('s') && !NAMES.has(raw) && raw !== isVerb[1])) && !(raw.endsWith('ing') && last === raw);
      if (rel && !(raw === 'by' && !cur.noun) && !(rel === 'like' && raw === 'like' && verbs) && (cur.noun || how === null)) {
        // `no legs`, `without legs`
        if (cur.noun || rel === 'without') { if (cur.noun) settle(cur); how = rel; verbs = false; lastNoun = false; lastFix = null; }
        i += len - 1; done = true; break;
      }
      if (heap && next === 'of' && t.length > i + len + 1 && !cur.noun) { fresh.heap = HEAPS[heap]; settle(cur); cur.heap = HEAPS[heap]; note(heap); i += len; lastNoun = false; how = null; verbs = false; done = true; break; }
      if (act) {
        const a = { v: isVerb[0], on: held, word: isVerb[1] };
        if (raw.endsWith('ing') && !cur.noun && !verbs) { a.on ??= 'always'; } // `a singing kettle`
        held = null; loose.push(a); (cur.noun ? cur : partOf).acts.push(a); note(raw); verbs = true; lastNoun = false; done = true; break;
      }
      if (deed && (verbs || !last) && cur.noun) { settle(cur); how = deed[0]; note(raw); verbs = false; lastNoun = false; done = true; break; }
      if (len === 1) {
        const [w] = names, tone = COLOURS[w], tinted = /^(\w+?)(?:ish|y)$/.exec(w)?.[1], stuff = STUFFS[w], mood = FEELS[w], size = SIZES[w], wear = WEARS[w] ?? (w === 'half' ? 'half' : undefined);
        const adjective = !(last && lastNounWanted(t, i));
        if (tone && !(last && isEnd(t, i) && !lastNoun)) { fresh.tones.push(tone); if (stuff && stuff[0] === 'brass') fresh.stuff = stuff; note(w); done = true; break; }
        if (tinted && COLOURS[tinted]) { fresh.tones.push(COLOURS[tinted]); note(w); done = true; break; }
        if (TINTS[w] && next && (COLOURS[next] || w !== 'light')) { fresh.tint = TINTS[w]; note(w); done = true; break; }
        if (RAINBOW.has(w) && adjective) { fresh.rainbow = true; note(w); done = true; break; }
        if (how === 'made' && stuff) { cur.stuff = stuff; how = null; note(w); done = true; break; }
        if (stuff && adjective) { fresh.stuff = stuff; if (stuff[0] === 'moss') fresh.wear.add('mossy'); note(w); done = true; break; }
        if (mood && adjective) { fresh.mood = mood; note(w); done = true; break; }
        if (size && adjective) { fresh.size *= size[0]; fresh.build = fresh.build.map((v, k) => v * size[1][k]) as V; note(w); done = true; break; }
        if (WONKY.has(w)) { fresh.wonk = true; note(w); done = true; break; }
        if (wear && adjective && !(wear === 'half' && w === 'half' && next !== 'finished')) { if (w !== 'half') { fresh.wear.add(wear); note(w); } done = true; break; }
        const number = COUNTS[w] ?? (/^\d+$/.test(w) ? Math.min(12, Number(w)) : 0);
        if (number > 1 && how === 'for' && isEnd(t, i)) { cur.build = [cur.build[0] * (1.12 + number * 0.06), cur.build[1], cur.build[2]]; how = null; note(w); done = true; break; }
        if (number) { if (next === 'half') { done = true; break; } count = number; note(w); done = true; break; }
        // `three legged`, `winged`
        const limbed = /^(\w+)ed$/.exec(w), part = limbed && [limbed[1], `${limbed[1]}e`, limbed[1].slice(0, -1)].map((q) => PARTS[ODD[q] ?? q]).find(Boolean);
        if (part && !last) { fresh.fixes.push({ part, n: count || COUNTED[part] || 1 }); count = 0; note(w); done = true; break; }
      }
      const part = names.map((n) => PARTS[n]).find(Boolean);
      if (part && how === 'without') { cur.off.push(part); note(raw); done = true; i += len - 1; break; }
      if (part && (((how === 'with' || (how === 'wear' && !last) || (how === 'on' && (part === 'wheels' || part === 'legs'))) && cur.noun) || (!last && cur.noun && !lastNoun))) {
        const tones = fresh.tones.splice(0), one = !raw.endsWith('s') && !/^(?:teeth|feet)$/.test(raw);
        lastFix = { part, n: count || (one && raw !== 'hair' ? 1 : COUNTED[part] || 2), ...(tones.length ? { tone: `${part === 'sail' || part === 'flag' || part === 'scarf' || part === 'bow' || part === 'ribbons' ? 'cloth' : part === 'horns' ? 'clay' : fresh.stuff?.[0] ?? 'clay'} ${tones[0]}` } : {}) };
        fresh = blank(); cur.fixes.push(lastFix); count = 0; note(raw); lastNoun = false; verbs = false; i += len - 1; done = true; break;
      }
      if (last) {
        const noun = NOUNS.get(NAMES.get(last)!)!;
        i += len - 1; note(raw); done = true;
        if (how === 'made' && cur.noun) { cur.like = noun; settle(cur); how = null; break; }
        if (how === 'like' && cur.noun) { cur.as.push(cur.noun); cur.noun = noun; settle(cur); how = null; lastNoun = true; break; }
        if (how && cur.noun) { const p = blank(); p.noun = noun; settle(p); cur.links.push({ how, to: p }); partOf = cur; cur = p; how = null; lastNoun = true; verbs = false; break; }
        if (cur.noun && lastNoun) { cur.as.push(cur.noun); cur.noun = noun; settle(cur); break; }
        if (cur.noun) { const p = blank(), busy = verbs && loose.length > 0; p.noun = noun; settle(p); (busy ? cur : root).links.push({ how: busy ? 'with' : 'beside', to: p }); cur = p; lastNoun = true; verbs = false; break; }
        cur.noun = noun; settle(cur); lastNoun = true; verbs = false; break;
      }
      if (len === 1 && part && !cur.noun) { cur.fixes.push({ part, n: count || COUNTED[part] || 1 }); count = 0; note(raw); done = true; break; }
      if (len === 1) {
        if (raw === 'that' || raw === 'which' || raw === 'who' || raw === 'it') { verbs = true; lastNoun = false; how = null; settle(cur); }
        else if (raw === 'and') { if (lastFix) how = 'with'; if (loose.length && lastNoun === false && !lastFix) verbs = true; lastNoun = false; }
        else if (!HUSH.has(raw) && !roots(raw).some((r) => HUSH.has(r)) && raw.length > 1) { missed.push(raw); lastNoun = false; }
        else if (raw === 'to') verbs = true;
      }
    }
  }
  settle(cur);
  for (const a of [...root.acts, ...root.links.flatMap((l) => l.to.acts)]) if (a.v.do === 'note') { const d = /\b(?:low|deep|bass)\b/.test(text) ? -12 : /\b(?:high|shrill|squeaky)\b/.test(text) ? 12 : 0; if (d) a.v = { ...a.v, pitch: within((a.v.pitch ?? 62) + d, 38, 81) }; }
  // Triggers that never met a verb: `it likes the night`.
  if (held && !loose.length) root.acts.push({ v: { do: held === 'night' ? 'glow' : 'hop', on: held }, on: held, word: held });
  return { root, got, missed };
}
/** A word that could be a colour or stuff but ends the phrase is meant as the thing itself: `a rose`. */
const isEnd = (t: string[], i: number): boolean => { const n = t[i + 1]; return !n || n.startsWith('<') || !!RELATIONS[n] || n === 'that' || n === 'which' || n === 'who' || n === 'and'; };
const lastNounWanted = (t: string[], i: number): boolean => isEnd(t, i);

/* ---------- making it ---------- */

function dye(noun: Noun, p: Phrase, r: () => number): Tone[] {
  const skin = noun.coat.map((c) => toneOf(c)), main = noun.paint ?? 0, tint = (c: string) => (p.tint ? shift(c, 0, p.tint[0], p.tint[1]) : c);
  if (p.tones.length) { skin[main] = { c: tint(p.tones[0]), m: skin[main].m }; const next = main === 0 ? 1 : 0; if (p.tones[1] && skin[next]) skin[next] = { c: tint(p.tones[1]), m: skin[next].m }; }
  else if (noun.paint !== undefined && r() < 0.62) {
    // Try a few tins until one shows up against its neighbours.
    const clear = (c: string) => skin.every((t, i) => { if (i === main) return true; const a = toHsl(c), b = toHsl(t.c), turn = Math.abs(((a[0] - b[0] + 1.5) % 1) - 0.5); return Math.abs(a[2] - b[2]) > 0.16 || (turn > 0.09 && Math.min(a[1], b[1]) > 0.2); });
    let pick = skin[main].c;
    for (let i = 0; i < 6; i++) { const c = PAINTS[Math.floor(r() * PAINTS.length)]; if (clear(c) && !(noun.sort === 'plant' && toHsl(c)[0] > 0.18 && toHsl(c)[0] < 0.52)) { pick = c; break; } }
    skin[main] = { c: tint(pick), m: skin[main].m };
  }
  else { const h = (r() - 0.5) * 0.035, l = 1 + (r() - 0.5) * 0.16; for (const t of skin) t.c = tint(shift(t.c, h, 1, l)); }
  return skin;
}
function sculpt(noun: Noun, r: () => number, plain = 0, p: Phrase = blank()): Clay {
  const c = new Clay(dye(noun, p, r), r, plain);
  noun.plan(c);
  return c;
}

const isEye = (b: Bit) => b.c === EYE || b.c === '#f6efe0' || b.c === '#33211a' || b.c === '#f3c65a';
/** Turn a whole thing into one material, keeping its light and dark. */
function recast(c: Clay, [m, colour]: [Stuff, string?], keepColour: boolean): void {
  const light = toHsl(c.skin[0].c)[2] || 0.5;
  for (const b of c.bits) {
    if (isEye(b) || (b.m === 'glow' && m !== 'glow') || b.limb === STAND) continue;
    if (colour && !(keepColour && b.tone === 0)) b.c = shift(colour, 0, 1, within(1 + (toHsl(b.c)[2] - light) * 0.75, 0.6, 1.35));
    b.m = m;
  }
}

/** Keep the parts that matter when there are too many. */
function trimTo(c: Clay, most: number): void {
  if (c.bits.length <= most) return;
  // Eyes go last of all, and heads matter more than their size.
  const size = (b: Bit) => b.z[0] * b.z[1] * b.z[2] * (isEye(b) ? 1e6 : b.limb !== 'head' ? 1 : b.s === 'drop' || b.s === 'cone' ? 40 : 5), rank = (b: Bit) => (isEye(b) ? -1 : b.rank), order = [...c.bits].sort((a, b) => rank(b) - rank(a) || size(a) - size(b)), drop = new Set(order.slice(0, c.bits.length - most));
  c.bits = c.bits.filter((b) => !drop.has(b));
}
const bare = (c: Clay): Clay => { if (c.bits.some((b) => b.limb !== STAND)) c.bits = c.bits.filter((b) => b.limb !== STAND); return c; };
/** Scale and place one model by another's leave: feet at `p`, no wider than `w` nor taller than `h`. */
function setAt(c: Clay, p: V, w: number, h: number): Clay { c.stand(); const s = span(c), k = Math.min(w / Math.max(s.w, s.d * 0.8), h / s.h); return c.grow(k).shift(p); }

function wear(c: Clay, h: Clay): void {
  const p = peak(c), w = within(p.w, 0.12, 1.2);
  trimTo(h, 9);
  h.grow(w * 0.94).shift([p.p[0], p.p[1] - w * 0.1, p.p[2]]);
  c.take(h, c.face?.limb || undefined);
  const s = span(h);
  c.mark('top', [p.p[0], s.b.max[1], p.p[2]], w * 0.7);
}

let serial = 0;
function heapUp(kind: string, make: (i: number, plain: number, room: number) => Clay, n: number, r: () => number, wonk: number): Clay {
  const all = new Clay([toneOf(CREAM)], r), room = Math.floor((kind === 'string' ? 32 : 39) / n), items = Array.from({ length: n }, (_, i) => { const c = bare(make(i, 1, room)); trimTo(c, room); return c; });
  const put = (c: Clay, i: number) => all.take(c, `item${i % 7}`);
  if (kind === 'tower') {
    let y = 0, x = 0, z = 0;
    items.forEach((c, i) => { const k = 1 - i * 0.055; c.rotate([0, (r() - 0.5) * 150, 0]); setAt(c, [0, 0, 0], 0.62 * k, 0.6 * k); const top = peak(c), tall = Math.min(top.p[1], span(c).h); const lean = (r() - 0.5) * (7 + wonk * 14) + wonk * 5 * Math.sin(i * 1.3); c.rotate([0, 0, lean]).shift([x, y, z]); put(c, i); y += tall * 0.97; x += (r() - 0.5) * (0.05 + wonk * 0.13) - Math.sin((lean * Math.PI) / 180) * tall * 0.5; z += (r() - 0.5) * 0.05; });
    all.mark('top', [x, y, z], 0.4);
  } else if (kind === 'pile') {
    // Three layers, each resting on whatever height the one below came to.
    const spots: V[] = n < 4 ? [[-0.34, 0, 0], [0.34, 0, 0.06], [0, 1, 0]] : n < 6 ? [[-0.36, 0, 0], [0.36, 0, 0.04], [0, 0, 0.4], [0.02, 1, 0.1], [0, 0, -0.4]] : [[-0.5, 0, 0.1], [0.5, 0, 0.06], [0, 0, 0.36], [0, 0, -0.34], [-0.24, 1, 0.06], [0.26, 1, 0.02], [0, 2, 0.02], [0.6, 0, -0.4], [-0.6, 0, -0.4]], tops = [0, 0, 0, 0];
    items.forEach((c, i) => { const [x, layer, z] = spots[i % spots.length], at: V = [x + (r() - 0.5) * 0.06, tops[layer] * 0.9, z + (r() - 0.5) * 0.06]; c.rotate([0, (r() - 0.5) * 70, 0]); setAt(c, at, 0.62, 0.62); const h = span(c).h; tops[layer + 1] = Math.max(tops[layer + 1], at[1] + h); if (layer) c.rotate([0, 0, (r() - 0.5) * Math.min(26, h * 50)], at); put(c, i); });
  } else if (kind === 'ring') items.forEach((c, i) => { const a = (i / n) * Math.PI * 2 + Math.PI / 2; setAt(c, [Math.cos(a) * 0.8, 0, Math.sin(a) * 0.8], 0.52, 0.56); put(c, i); });
  else if (kind === 'row') items.forEach((c, i) => { setAt(c, [(i - (n - 1) / 2) * 0.5, 0, (i % 2) * 0.1], 0.5, 0.72 * (1 - 0.1 * ((i * 7) % 3))); put(c, i); });
  else if (kind === 'string') {
    const at = (t: number): V => [mid(-0.92, 0.92, t), 1.16 - 0.34 * 4 * t * (1 - t), 0];
    for (const x of [-0.92, 0.92]) all.put('rod', [x, 0.6, 0], [0.08, 1.2, 0.08], `bark #7a5236`);
    for (let i = 0; i < 5; i++) all.bar(at(i / 5), at((i + 1) / 5), 0.025, ROPE);
    items.forEach((c, i) => { const p = at((i + 0.5) / n); setAt(c, [0, 0, 0], 0.3, 0.34); c.shift([p[0], p[1] - span(c).h - 0.02, 0.01]); put(c, i); });
  } else {
    items.forEach((c, i) => { const a = i * 2.4, q = i ? 0.24 : 0; c.stand(); setAt(c, [0, 0, 0], 0.5, 0.92); c.rotate([Math.sin(a) * q * 90, 0, -Math.cos(a) * q * 90]).shift([Math.cos(a) * q * 0.2, 0, Math.sin(a) * q * 0.2]); put(c, i); });
    all.put('cone', [0, 0.2, 0], [0.42, 0.5, 0.42], 'cloth #e6d3b0', { r: [180, 0, 0] }).put('ring', [0, 0.3, 0], [0.34, 0.09, 0.34], `cloth ${RED}`);
  }
  return all;
}

const MATE: Partial<Record<Sort, How>> = { hat: 'wear' };
interface Made { c: Clay; acts: Act[]; noun: Noun }

function make(p: Phrase, r: () => number, kind: ThingKind, plain = 0): Made {
  let noun = p.noun ?? NOUNS.get('thing')!, as = [...p.as];
  const main = noun;
  // `teapot cat` is a teapot that thinks it is a cat: keep the pot, borrow the cat.
  if (as.length && noun.kin && ['box', 'food', 'house', 'plant', 'ride', 'tool', 'play', 'sky'].includes(as[as.length - 1].sort)) { const body = as.pop()!; as.push(noun); noun = body; }
  let c: Clay;
  const acts: Act[] = [];
  if (p.heap || (p.n > 1 && p.noun)) {
    const kindOf = p.heap ?? (p.n > 4 ? 'pile' : 'row'), n = p.heap ? within(p.n > 1 ? p.n : { tower: noun.sort === 'beast' || noun.sort === 'folk' ? 3 : 5, pile: noun.sort === 'beast' || noun.sort === 'folk' ? 4 : 6, ring: 7, row: 4, string: 5, bunch: 6 }[kindOf]!, 2, 8) : Math.min(p.n, 9);
    c = heapUp(kindOf, (_, plainer) => { const k = sculpt(noun, r, plainer, p); face(k); return k; }, n, r, p.wonk ? 1 : 0.15);
    for (let i = 0; i < Math.min(n, 3); i++) acts.push(['wave', noun.sort === 'beast' ? 'hop' : 'sway', `item${i}`]);
  } else {
    // A thing described by an animal takes its coat, unless the words chose a colour.
    const coat = as.find((m) => m.kin)?.coat[0].split(' ').pop();
    c = sculpt(noun, r, plain, coat && !p.tones.length && noun.paint !== undefined ? { ...p, tones: [coat] } : p);
    for (const a of noun.acts ?? []) acts.push(a);
  }
  if (p.like) { const coat = p.like.coat.map((q) => toneOf(q)); for (const b of c.bits) if (b.tone >= 0 && !isEye(b)) { const t = coat[b.tone % coat.length]; b.c = t.c; b.m = t.m === 'glow' ? 'glow' : t.m; } const s = span(c); for (let i = 0; i < 3; i++) { const q = bare(sculpt(p.like, r, 1)); trimTo(q, 5); const at = onFront(c, s, 0.24 + i * 0.26, 0.3 + ((i * 0.31) % 0.45)); setAt(q, [0, 0, 0], s.w * 0.22, s.h * 0.2).shift(add(at, [0, -s.h * 0.08, 0.01])); c.take(q); } }

  for (const m of as) {
    const coat = m.coat.map((q) => toneOf(q));
    if (m.key === 'ghost') { recast(c, ['cloth', '#eef0ea'], false); if (c.face) c.face.drawn = true; else findFace(c); }
    else if (m.key === 'snowman') recast(c, ['clay', '#f0f2f0'], false);
    else if (m.key === 'robot') { recast(c, ['brass', '#8fa3a8'], false); m.lend!(c, coat); }
    else if (m.key === 'wizard' || m.key === 'king' || m.key === 'gnome') wear(c, sculpt(NOUNS.get(m.key === 'king' ? 'crown' : 'wizard hat')!, r, 1));
    else if (['octopus', 'jellyfish'].includes(m.key)) { FEATURES.tentacles(c, 7, `clay ${coat[0].c}`); findFace(c); }
    else if (m.key === 'snail') { FEATURES.shell(c, 1); findFace(c); }
    else if (m.key === 'whale' || m.key === 'fish') { findFace(c); FEATURES.jet(c, 1); }
    else if (m.kin) { borrow(c, m.kin, coat); for (const a of m.acts ?? []) if (a[2] && ['tail', 'wings'].includes(a[2])) acts.unshift(a); }
    else if (m.sort === 'beast' || m.sort === 'folk') { findFace(c); }
    else if (m.sort === 'hat') wear(c, sculpt(m, r, 1));
    else if (m.key === 'lamp') { lightUp(c); acts.unshift(['night', 'glow', undefined, 1]); }
    else if (m.lend) { m.lend(c, coat); }
    else { const s = span(c), top = peak(c), q = bare(sculpt(m, r, 1)); trimTo(q, 10); setAt(q, [top.p[0], top.p[1] - s.h * 0.02, top.p[2]], Math.max(top.w, s.w * 0.4), s.h * 0.44); c.take(q, 'rider'); acts.unshift(['wave', 'hop', 'rider']); }
  }

  for (const f of p.fixes) { const limb = LIMB_OF[f.part]; if (limb && f.part === 'legs' && noun.sort !== 'beast' && noun.sort !== 'folk') c.bits = c.bits.filter((b) => b.limb !== limb); FEATURES[f.part](c, f.n, f.tone); if (f.part === 'wings') acts.unshift(['wave', 'sway', 'wings']); if (f.part === 'wheels') acts.unshift(['wave', 'spin', 'rollers']); if (f.part === 'propeller') acts.unshift(['always', 'spin', 'prop', 0.8]); if (f.part === 'sails') acts.unshift(['always', 'spin', 'wheel', 0.4]); if (f.part === 'bell') acts.unshift(['wave', 'sway', 'bell'], ['wave', 'note', undefined, 74]); if (f.part === 'lantern' || f.part === 'candles') acts.unshift(['night', 'glow']); if (f.part === 'flag') acts.push(['always', 'sway', 'flag', 0.5]); if (f.part === 'balloons') acts.push(['always', 'sway', 'balloons', 0.3]); if (f.part === 'legs') acts.push(['near', 'hop']); }
  for (const o of p.off) { const limb = LIMB_OF[o]; if (limb && c.bits.some((b) => b.limb !== limb)) { c.bits = c.bits.filter((b) => b.limb !== limb); c.stand(false); } if (o === 'eyes' && c.face) c.face.drawn = false; }

  // Company, in the places the words put it.
  for (const l of p.links) join(c, noun, l.how, l.to, acts, r, kind, l.where);

  if (p.wear.has('mossy') && p.stuff?.[0] !== 'moss') FEATURES.moss(c, 4);
  if (p.wear.has('old')) { for (const b of c.bits) if (!isEye(b) && b.m !== 'glow') b.c = shift(b.c, 0, 0.72, 0.9); FEATURES.moss(c, 3); p.wonk ||= r() < 0.5; }
  if (p.wear.has('rusty')) for (const b of c.bits) if (!isEye(b) && b.m !== 'glow') { b.c = blendHex(b.c, r() < 0.4 ? '#8a4a26' : '#b8683a', 0.72); b.m = 'clay'; }
  if (p.wear.has('burnt')) for (const b of c.bits) if (!isEye(b) && b.m !== 'glow') b.c = blendHex(b.c, '#2b2523', 0.68);
  if (p.wear.has('shiny')) for (const b of c.bits) if (!isEye(b) && b.tone === 0 && b.m !== 'glow') { b.m = 'brass'; b.c = shift(b.c, 0, 1.1, 1.08); }
  if (p.stuff) { recast(c, p.stuff, p.tones.length > 0 && !(p.stuff[1] === p.tones[0])); }
  if (p.tones.length && noun.sort === 'beast' && !p.stuff) { const from = toHsl(noun.coat[0].split(' ').pop()!)[2]; for (const b of c.bits) if (b.tone === -1 && b.m === 'fur') b.c = shift(c.skin[0].c, 0, 1, within(toHsl(b.c)[2] / from, 0.45, 1.3)); }
  if (p.rainbow) { let i = Math.floor(r() * 6); const P = ['#c9483a', '#e08a3a', '#e8c84a', '#6a9f55', '#4a86b0', '#8a5fa0']; for (const b of c.bits) if (b.tone === 0 && !isEye(b) && b.m !== 'glow') b.c = P[i++ % 6]; if (i < 9) FEATURES.stripes(c, 4, P[(i + 2) % 6]); }
  if (p.wear.has('spotty')) FEATURES.spots(c, 8);
  if (p.wear.has('stripy') && !['cat', 'tiger', 'bee'].includes(noun.key)) FEATURES.stripes(c, 4);
  if (p.wear.has('spiky')) FEATURES.spikes(c, 11);
  if (p.wear.has('flowery')) FEATURES.flowers(c, 4);
  if (p.wear.has('patched')) FEATURES.patches(c, 3);
  if (p.wear.has('chewed')) FEATURES.bites(c, 3);
  if (p.wear.has('broken')) { const s = span(c), loose = [...c.bits].filter((b) => b.limb !== STAND && !isEye(b)).sort((a, b) => b.p[1] - a.p[1])[Math.floor(r() * 2)]; if (loose && c.bits.length > 3) { loose.q = mul(turnOf([0, 0, 34]), loose.q); loose.p = add(loose.p, [s.w * 0.07, -s.h * 0.03, 0]); } const y = s.y + s.h * 0.5, x = s.x + s.w * 0.14, z = c.front(x, y) + 0.004; c.bars([[x - s.w * 0.06, y + s.h * 0.16, z - s.d * 0.02], [x + s.w * 0.03, y + s.h * 0.06, z], [x - s.w * 0.03, y - s.h * 0.02, z], [x + s.w * 0.05, y - s.h * 0.14, z]], s.w * 0.022, s.w * 0.018, '#2b201b'); }
  if (p.wear.has('half')) { const s = span(c), y = s.y + s.h * 0.66; const kept = c.bits.filter((b) => b.p[1] < y || b.limb === (c.face?.limb || '-')); if (kept.length > 1) c.bits = kept; for (const x of [-1, 1]) c.put('rod', [s.x + x * s.w * 0.56, s.y + s.h * 0.52, s.z], [s.w * 0.045, s.h * 1.04, s.w * 0.045], 'bark #8a5f3c'); for (const v of [0.42, 0.86]) c.put('block', [s.x, s.y + s.h * v, s.b.max[2] * 0.9], [s.w * 1.26, s.h * 0.035, s.w * 0.12], 'wood #dcb47e'); c.put('block', [s.x + s.w * 0.1, s.y + s.h * 0.92, s.z], [s.w * 0.34, s.h * 0.05, s.w * 0.1], 'wood #dcb47e', { r: [0, 20, 6] }); }
  if (p.build.some((v) => v !== 1)) { c.stand(false); c.stretch(p.build); }
  face(c);
  // The words get the last say about what it does.
  const said: Act[] = [];
  for (const a of p.acts) { const v = a.v; said.push([a.on ?? v.on, v.do, limbFor(c, v, main), v.pitch]); if (v.also) said.push([a.on ?? v.on, v.also]); if (v.do === 'glow') lightUp(c); if (v.do === 'spit' && !c.marks.spout) c.marks.spout = peak(c); if (a.word === 'fly' || a.word === 'flap' || a.word === 'flutter') if (!c.bits.some((b) => b.limb === 'wings')) FEATURES.wings(c, 2); if (a.word === 'snore') said.push(['always', 'note', undefined, 40]); }
  return { c, acts: [...said, ...acts.filter((d) => !said.some((s) => s[1] === d[1] && (s[1] !== 'sway' || s[2] === d[2])))], noun: main };

  function face(k: Clay): void {
    const mood = MOODS[p.mood ?? 'plain'];
    if (p.mood) { const f = findFace(k); f.drawn = true; if (f.eyes === 'none') f.eyes = 'big'; if (f.eyes === 'bead' && noun.sort !== 'beast' && noun.sort !== 'folk') f.eyes = 'big'; }
    if (!k.face?.drawn) return;
    drawFace(k, mood);
    k.face.drawn = false;
    if (!p.mood) return;
    const head = k.face.limb, base = k.box().min[1], own = k.bits.filter((b) => b.limb === head && head);
    if (own.length) k.rotate(mood.lean, [k.face.p[0], k.face.p[1] - k.face.r * 1.2, k.face.p[2] - k.face.r], own);
    else k.rotate([mood.lean[0] * 0.7, mood.lean[1] * 0.6, mood.lean[2] * 0.7], [0, base, 0]);
    k.stand(false).stretch(mood.build);
  }
}

/** Something must be able to shine if the words say it shines. */
function lightUp(c: Clay): void {
  if (c.bits.some((b) => b.m === 'glow')) return;
  const own = c.bits.filter((b) => b.tone >= 0 && b.limb !== STAND && !isEye(b)), size = (b: Bit) => b.z[0] * b.z[1] * b.z[2], order = own.sort((a, b) => size(b) - size(a));
  // The second largest part, so the shape still reads by its shadowed side.
  const pick = order.find((b, i) => i > 0 && size(b) < size(order[0]) * 0.7) ?? order[0];
  if (!pick) return;
  for (const b of c.bits) if (b.c === pick.c && b.m === pick.m && b.tone === pick.tone) { b.m = 'glow'; const h = toHsl(b.c); b.c = fromHsl([h[0], Math.max(0.55, h[1]), within(h[2], 0.6, 0.78)]); }
}
function limbFor(c: Clay, v: Verb, noun: Noun): string | undefined {
  const has = (l: string) => c.bits.some((b) => b.limb === l);
  if (v.limb) return has(v.limb) ? v.limb : v.limb === 'wings' ? 'wings' : has('head') ? 'head' : undefined;
  const known = noun.acts?.find((a) => a[1] === v.do && a[2] && has(a[2]));
  if (known) return known[2];
  const guess: Partial<Record<Does, string[]>> = { spin: ['wheel', 'rollers', 'prop', 'gear', 'rays', 'star', 'disc', 'hands'], open: ['lid', 'door', 'shell'], spit: ['jet'], sway: ['bell', 'chimes', 'sail', 'seat', 'crown'] };
  return guess[v.do]?.find(has);
}

function join(c: Clay, noun: Noun, how: How, to: Phrase, acts: Act[], r: () => number, kind: ThingKind, where?: 'back' | 'head' | 'hold'): void {
  const target = to.noun!, s = span(c), living = noun.sort === 'beast' || noun.sort === 'folk', other = target.sort === 'beast' || target.sort === 'folk';
  let place = how === 'with' ? MATE[target.sort] ?? how : how;
  if (target.key === 'soup' && (noun.holds || place === 'of')) { const at = c.marks.inside ?? peak(c), t = toneOf(to.tones[0] ?? target.coat[2]); c.put('rod', [at.p[0], at.p[1] - 0.03, at.p[2]], [at.w * 1.04, 0.05, at.w * 1.04], t.c); acts.unshift(['always', 'puff']); return; }
  if (place === 'of') {
    const f = FIXED[target.key];
    if (noun.holds) place = 'full';
    else if (noun.sort === 'hat') {
      // A ring for the head, with a crowd of them standing on it.
      c.bits = []; c.face = null; c.put('ring', [0, 0.02, 0], [1.16, 0.18, 1.12], 0).put('ring', [0, 0.02, 0], [1.2, 0.07, 1.16], 1);
      const n = 6; for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2 + Math.PI / 2, one = bare(sculpt(target, r, 1, to)); if (one.face?.drawn) { drawFace(one, MOODS.plain); one.face.drawn = false; } trimTo(one, 6); setAt(one, [Math.cos(a) * 0.5, 0.06, Math.sin(a) * 0.49], 0.46, 0.52); c.take(one, i % 2 ? 'ridersA' : 'ridersB'); }
      c.mark('top', [0, 0.3, 0], 0.5); acts.unshift(['wave', 'hop', 'ridersA'], ['wave', 'hop', 'ridersB']); if (c.bits.some((b) => b.m === 'glow')) acts.unshift(['night', 'glow']); return;
    }
    else if (f && f !== 'house') { FEATURES[f](c, Math.max(6, to.n), to.tones[0]); if (f === 'candles' || f === 'lantern') acts.unshift(['night', 'glow']); return; }
    else { const top = peak(c), n = 5; for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2 + Math.PI / 2, q = bare(sculpt(target, r, 1, to)); if (q.face?.drawn) { drawFace(q, MOODS.plain); q.face.drawn = false; } trimTo(q, Math.max(4, Math.floor((38 - c.bits.length) / (n - i)))); const x = top.p[0] + Math.cos(a) * s.w * 0.33, z = top.p[2] + Math.sin(a) * s.d * 0.33; setAt(q, [x, c.above(x, z) - s.h * 0.03, z], s.w * 0.34, s.h * 0.42); c.take(q, 'riders'); } acts.unshift(['wave', 'hop', 'riders']); return; }
  }
  if (place === 'without') { const f = PARTS[target.key]; if (f && LIMB_OF[f]) c.bits = c.bits.filter((b) => b.limb !== LIMB_OF[f]); return; }
  if (place === 'hold' && ['balloon', 'umbrella'].includes(target.key)) place = 'with';
  if (place === 'under') { if (['umbrella', 'cloud', 'star', 'moon', 'sun'].includes(target.key)) place = 'with'; else place = 'on'; }
  if (place === 'with' && !where && to.n === 1 && FIXED[target.key] && !to.mood && (!living || WORN.has(target.key))) { FEATURES[FIXED[target.key]](c, ['balloon', 'candle', 'star', 'moon'].includes(target.key) ? 1 : COUNTED[FIXED[target.key]] ?? 1, to.tones[0] ? `${target.key === 'balloon' || target.key === 'umbrella' ? 'cloth' : toneOf(target.coat[0]).m} ${to.tones[0]}` : undefined); if (['lantern', 'lamp', 'candle'].includes(target.key)) acts.unshift(['night', 'glow']); if (target.key === 'bell') acts.unshift(['wave', 'note', undefined, 74], ['wave', 'sway', 'bell']); return; }
  if (where) place = where === 'hold' ? 'hold' : 'on';
  if (place === 'with' && living && target.sort === 'house') place = 'on';
  if (place === 'with') place = living && (!other || target.key === 'fish') ? 'hold' : noun.holds && !['house', 'ride'].includes(target.sort) ? 'full' : 'on';
  if (place === 'for') place = other && to.n <= 2 ? 'on' : 'beside';
  if (place === 'hold' && !living) place = 'on';
  // Two of them on a boat is company; five is ballast.
  const room = 38 - Math.min(26, c.bits.length), m = make(to, r, kind, 1), q = bare(m.c), id = `g${serial = (serial + 1) % 997}`;
  // Ratio of real sizes, squeezed so that a snail can still carry a house.
  const ratio = within(Math.pow(target.real / noun.real, 0.33), 0.42, 1.15);
  if (place === 'wear') { if (['boot', 'sock'].includes(target.key)) { FEATURES.legs(c, 2, undefined); return; } if (target.sort === 'hat') { wear(c, q); return; } place = 'on'; }
  if (place === 'on' || place === 'in') {
    // `a cat on a boat`: the cat is the subject, but the boat goes underneath.
    if (!where && (how === 'on' || how === 'in')) {
      const lower = q, upper = bare(c);
      lower.stand();
      const L = span(lower), up = lower.marks.inside && (place === 'in' || target.sort === 'ride') ? lower.marks.inside : peak(lower), k = within(1 / ratio, 0.36, 1.05), U = span(upper), sink = place === 'in' && target.sort !== 'ride' ? (lower.marks.inside ? 0.12 : 0.3) : 0.04;
      const w = Math.max(up.w * (place === 'in' ? 1.02 : 1.15), L.w * k * 0.62), h = Math.max(L.h, L.w * 0.7) * k;
      const f = Math.min(w / Math.max(U.w, U.d * 0.8), h / U.h);
      upper.stand().grow(f).shift([up.p[0], up.p[1] - span(upper).h * sink, up.p[2]]);
      if (place === 'in' && !lower.marks.inside && lower.marks.top) upper.shift([0, span(upper).h * 0.22, 0]);
      trimTo(q, Math.max(12, 39 - c.bits.length));
      const top = c.marks.top; c.take(q, `${id}`); if (top) c.marks.top = top;
      if (m.acts[0]) acts.push([m.acts[0][0], m.acts[0][1] === 'note' ? 'note' : 'sway', m.acts[0][1] === 'note' ? undefined : id, m.acts[0][3]]);
      return;
    }
    trimTo(q, Math.max(10, room));
    const back = where !== 'head' && (where === 'back' || target.sort === 'house') ? c.marks.back : undefined, top = back ? { p: [back.p[0], c.above(back.p[0], back.p[2]), back.p[2]] as V, w: back.w * 1.25 } : peak(c);
    setAt(q, [top.p[0], top.p[1] - s.h * (back ? 0.05 : 0.015), top.p[2]], Math.max(top.w * 1.05, s.w * 0.42) * Math.min(1, ratio + 0.2), s.h * within(ratio * 0.72, 0.34, back ? 1 : 0.8));
    c.take(q, id); acts.push(...lively(m.acts, id));
    return;
  }
  if (place === 'full') {
    const at = c.marks.inside ?? peak(c), n = to.n > 1 ? 1 : other || target.sort === 'house' ? 1 : 3;
    c.bits = c.bits.filter((b) => b.limb !== 'fill' && b.limb !== 'lid');
    if (n === 1) { trimTo(q, Math.max(10, 38 - c.bits.length)); setAt(q, [0, 0, 0], at.w * 1.0, s.h * 0.85); q.shift([at.p[0], at.p[1] - span(q).h * 0.22, at.p[2]]); c.take(q, id); }
    else { const most = Math.max(4, Math.floor((37 - c.bits.length) / 4)); for (let i = 0; i < 4; i++) { const one = i ? bare(sculpt(target, r, 1, to)) : q; if (i) { if (one.face?.drawn && other) drawFace(one, MOODS.plain); } trimTo(one, most); setAt(one, [0, 0, 0], at.w * 0.54, s.h * 0.46); const a = i * 2.2 + 0.6, d = i ? at.w * 0.22 : 0; one.rotate([(r() - 0.5) * 24, r() * 80 - 40, (r() - 0.5) * 34]).shift([at.p[0] + Math.cos(a) * d, at.p[1] - span(one).h * (i ? 0.28 : -0.02), at.p[2] + Math.sin(a) * d]); c.take(one, id); } }
    acts.push(...lively(m.acts, id));
    return;
  }
  if (place === 'hold') {
    const at = c.marks.hold ?? { p: [s.x, s.y + s.h * 0.34, c.front(s.x, s.y + s.h * 0.34)] as V, w: s.w * 0.4 };
    trimTo(q, Math.max(9, room));
    setAt(q, [0, 0, 0], at.w * 1.02, s.h * 0.4); const z = span(q); q.shift([at.p[0], Math.max(s.y + 0.01, at.p[1] - z.h * 0.5), at.p[2] + z.d * 0.42]); c.take(q, id); acts.push(...lively(m.acts, id));
    return;
  }
  // Beside, and a little in front, looking the same way.
  trimTo(q, Math.max(11, room));
  const h = within(ratio, 0.4, 0.95) * Math.max(s.h, s.w * 0.7); setAt(q, [0, 0, 0], Math.max(s.w * 0.7, h), h); const z = span(q);
  q.shift([s.b.max[0] + z.w * 0.52 + s.w * 0.02, s.y, s.z + s.d * 0.12]); c.take(q, id); acts.push(...lively(m.acts, id));
}
/** What a passenger still does when it is only a passenger. */
const lively = (acts: Act[], limb: string): Act[] => acts.slice(0, 2).map(([on, does, , n]): Act => (does === 'note' ? [on, does, undefined, n] : [on, does === 'glow' ? 'hop' : does, limb, n]));

/* ---------- finishing ---------- */

const pitchNear = (n: number): number => SCALE.reduce((a: number, b) => (Math.abs(b - n) < Math.abs(a - n) ? b : a), SCALE[0]);

function habitsOf(c: Clay, acts: Act[], size: number, r: () => number): Habit[] {
  const out: Habit[] = [], limbs = new Map<string, number>(), seen = new Set<string>(), drop = Math.round(within(Math.log2(1.2 / size) * 3, -5, 5));
  for (const [on, does, limb, n] of acts) {
    const key = `${on}${does}${limb ?? ''}`;
    if (out.length >= 5 || seen.has(key) || (does === 'glow' && !c.bits.some((b) => b.m === 'glow') && on === 'night')) continue;
    seen.add(key);
    let l = limb && c.bits.some((b) => b.limb === limb) ? limb : undefined;
    if (limb && !l && does !== 'note' && does !== 'glow' && does !== 'spit' && does !== 'puff' && ['tail', 'wings', 'head', 'arms', 'lid', 'door'].includes(limb) && out.length) continue;
    // Water and smoke need somewhere to come out.
    if ((does === 'spit' || does === 'puff') && !l && c.marks.spout) { const s = c.marks.spout.p, near = c.bits.filter((b) => !isEye(b)).sort((a, b) => Math.hypot(a.p[0] - s[0], a.p[1] - s[1], a.p[2] - s[2]) - Math.hypot(b.p[0] - s[0], b.p[1] - s[1], b.p[2] - s[2]))[0]; if (near) { if (!near.limb || !limbs.has(near.limb)) { const long = (b: Bit) => Math.max(...b.z); for (const b of c.bits) if (b === near || (b.s === 'rod' && near.s === 'rod' && b.c === near.c && b.limb === near.limb && Math.hypot(b.p[0] - near.p[0], b.p[1] - near.p[1], b.p[2] - near.p[2]) < (long(b) + long(near)) * 0.56)) b.limb = 'spout'; } l = near.limb; } }
    if (l && !limbs.has(l)) { if (limbs.size >= 8) l = undefined; else limbs.set(l, limbs.size); }
    const h: Habit = { on, do: does };
    if (does === 'note') h.n = pitchNear(within((n ?? 62) + drop, 38, 81)); else if (n !== undefined && n <= 1) h.n = n; else h.n = Math.round((0.55 + r() * 0.3) * 100) / 100;
    // A second note answers the first a beat later instead of landing on top of it.
    const same = out.filter((o) => o.on === on && o.do === does).length;
    if (same && (does === 'note' || does === 'hop' || does === 'sway')) h.wait = Math.min(16, same * (does === 'note' ? 1 : 0.5));
    if (l) h.limb = limbs.get(l)!;
    out.push(h);
  }
  for (const b of c.bits) if (!limbs.has(b.limb)) b.limb = '';
  for (const b of c.bits) b.limb = b.limb ? String(limbs.get(b.limb)) : '';
  return out;
}

const SMALL = new Set(['a', 'an', 'the', 'some', 'my', 'one']);
function nameFrom(words: string, noun: Noun): string {
  const w = words.replace(/[<>{}\\"]/g, '').trim().split(/\s+/).filter(Boolean);
  while (w.length > 1 && SMALL.has(w[0].toLowerCase())) w.shift();
  const stop = w.findIndex((q, i) => i > 0 && /^(?:that|which|who|when|whenever|if|and|for|,|made|would|could|should|can|will|is|are)$/i.test(q)), take = stop > 0 ? w.slice(0, stop) : w;
  let s = '';
  for (const q of take) { const next = s ? `${s} ${q}` : q; if (next.length > LIMITS.name) break; s = next; }
  s = s.replace(/[\s,.;:!?-]+$/, '').replace(/\s+(?:of|on|in|with|a|an|the|to|under|at|as|its|by)$/i, '') || noun.key;
  return s[0].toUpperCase() + s.slice(1).slice(0, LIMITS.name - 1);
}

function wonkIt(c: Clay, k: number, r: () => number): void {
  const s = span(c), way = r() < 0.5 ? -1 : 1, bend = 0.17 * k * way;
  for (const b of c.bits) { const t = (b.p[1] - s.y) / Math.max(0.01, s.h), dx = s.h * bend * (t * t * 1.25 - 0.35 * Math.sin(t * Math.PI)), slope = bend * (2.6 * t - 0.35 * Math.PI * Math.cos(t * Math.PI)); b.p = add(b.p, [dx, 0, 0]); b.q = mul(turnOf([0, 0, (-Math.atan(slope) * 180) / Math.PI]), b.q); }
}

/** Any model can be worn, given something to sit on. */
function asHat(c: Clay, r: () => number): Clay {
  bare(c).stand();
  const s = span(c), base = new Clay([toneOf(`cloth ${PAINTS[Math.floor(r() * PAINTS.length)]}`), toneOf('cloth #f3e3c0')], r), pick = Math.floor(r() * 3), k = Math.min(1.12 / Math.max(s.w, s.d), 1.2 / s.h);
  if (pick === 0) base.put('rod', [0, 0, 0], [1.56, 0.075, 1.5], 0).put('ball', [0, 0.05, 0], [1.02, 0.5, 0.98], 0).put('ring', [0, 0.07, 0], [1.1, 0.13, 1.06], 1);
  else if (pick === 1) base.put('ball', [0, 0.02, 0], [1.12, 0.66, 1.08], 0).put('ring', [0, -0.02, 0], [1.2, 0.24, 1.16], 1);
  else base.put('ring', [0, 0.0, 0], [1.16, 0.2, 1.12], 'bark #a8794a').put('ring', [0, 0.1, 0], [1.08, 0.17, 1.04], 'bark #8a5f38', { r: [4, 0, 5] }).put('ball', [0, 0.03, 0], [0.98, 0.34, 0.94], `leaf ${LEAF}`);
  trimTo(c, 36);
  c.grow(k).shift([0, [0.22, 0.27, 0.13][pick], 0]);
  c.take(base);
  return c;
}

/** The space a thing takes up, corner to corner. */
export function measure(thing: Pick<Thing, 'parts'>): { min: V; max: V } {
  const min: V = [99, 99, 99], max: V = [-99, -99, -99];
  for (const p of thing.parts) { const h = halfOf({ s: p.s, z: p.z, q: p.r ? turnOf(p.r) : NONE }); for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], p.p[k] - h[k]); max[k] = Math.max(max[k], p.p[k] + h[k]); } }
  return { min, max };
}

/** Adding nothing turns minus zero into zero, which JSON cannot tell apart. */
const round3 = (v: number) => Math.round(v * 1000) / 1000 + 0;
function toThing(c: Clay, kind: ThingKind, name: string, habits: Habit[]): Thing | null {
  const parts = c.bits.map((b): Part => {
    const r = degreesOf(b.q).map((v) => Math.round(v * 10) / 10) as V, part: Part = { s: b.s, p: b.p.map(round3) as V, z: b.z.map((v) => Math.max(0.01, round3(v))) as V, c: b.c, m: b.m };
    if (r.some((v) => Math.abs(v) > 0.05)) part.r = r.map((v) => v + 0) as V;
    if (b.limb !== '') part.limb = Number(b.limb);
    return part;
  });
  const t = readThing({ v: 1, kind, name, parts, habits });
  return t.ok ? t.thing : null;
}

/**
 * Turn words into a thing. `size` is the most room it may take, in metres. A hat is always half its `size` across the
 * opening, so every hat fits the same head, and sits with y = 0 at the crown of that head.
 * Returns null when it recognises nothing, so nobody has to pretend.
 */
export function sketch(words: string, options: { kind: ThingKind; size: number; seed: number }): Sketch | null {
  const said = words.slice(0, 240), { root, got, missed } = read(said), size = within(options.size, 0.12, options.kind === 'hat' ? 1.2 : LIMITS.thing);
  if (!got.length) return null;
  const r = dice(options.seed ^ hashOf(got.join(' '))), noun = root.noun ?? NOUNS.get('thing')!, big = root.size;
  const { c, acts } = make(root, r, options.kind);
  if (options.kind === 'hat') {
    if (noun.sort !== 'hat' || root.n > 1 || root.heap) asHat(c, r); else trimTo(c, LIMITS.parts);
    if (root.wonk) wonkIt(c, 0.8, r);
    trimTo(c, LIMITS.parts);
    let k = size * 0.5;
    const b = c.box(), most = Math.max(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]) * k;
    if (most > size * 0.99) k *= (size * 0.99) / most;
    c.grow(Math.min(k, (LIMITS.hat * 0.98) / Math.max(...b.min.map(Math.abs), ...b.max.map(Math.abs))));
  } else {
    if (noun.sort === 'hat' && !root.links.length) onPeg(c);
    trimTo(c, LIMITS.parts);
    if (root.wonk) wonkIt(c, 1, r);
    c.stand();
    const s = span(c), k = (size * within(0.86 * big, 0.36, 0.995)) / Math.max(s.w, s.h, s.d);
    c.grow(k).stand();
    // The town measures the box round every part, corners and all, so a slanted one counts for more than it looks.
    const wide = 2 * Math.max(...c.bits.map((b) => { const h = halfOf({ s: 'block', z: b.z, q: b.q }); return Math.max(Math.abs(b.p[0]) + h[0], Math.abs(b.p[2]) + h[2]); }));
    if (wide > size * 1.08) c.grow((size * 1.08) / wide);
  }
  // The town looks twice at anything with more than ten lights, so the smallest ones past nine stay unlit.
  for (const b of c.bits.filter((q) => q.m === 'glow').sort((a, q) => q.z[0] * q.z[1] * q.z[2] - a.z[0] * a.z[1] * a.z[2]).slice(9)) b.m = 'clay';
  const habits = habitsOf(c, acts, size, r), thing = toThing(c, options.kind, nameFrom(said, noun), habits);
  return thing ? { thing, got, missed, from: { words: said, kind: options.kind, size: options.size, seed: options.seed } } : null;
}
/** A hat with nobody under it waits on a turned wooden head. */
function onPeg(c: Clay): void { c.put('ball', [0, -0.42, 0], [0.96, 1.0, 0.94], 'wood #d2a56c', { k: 1 }).put('rod', [0, -1.02, 0], [0.24, 0.5, 0.24], `wood ${OAK}`).put('rod', [0, -1.26, 0], [0.86, 0.13, 0.86], `wood ${OAK}`); }

/** The main thing these words name and how tall a real one is, or null if they name none. */
export function meant(words: string): { key: string; tall: number } | null { const n = read(words).root.noun; return n ? { key: n.key, tall: n.real } : null; }

/** Another like this: the same words, thrown again. */
export function vary(s: Sketch, seed: number): Sketch {
  if (s.from) { const again = sketch(s.from.words, { ...s.from, seed }); if (again) return again; }
  const r = dice(seed), hue = (r() - 0.5) * 0.3, wide = 0.9 + r() * 0.2, tall = 0.9 + r() * 0.2, was = measure(s.thing), room = Math.max(...was.max.map((v, k) => v - was.min[k]));
  const thing = rework(s.thing, (p) => ({ ...p, c: dark(p.c) ? p.c : shift(p.c, hue), p: [p.p[0] * wide, p.p[1] * tall, p.p[2] * wide], z: [p.z[0] * wide, p.z[1] * tall, p.z[2] * wide] }), room);
  return { thing, got: s.got, missed: s.missed };
}

/* ---------- changing something that exists, whoever made it ---------- */

export const TWEAKS = ['bigger', 'smaller', 'rounder', 'taller', 'wonkier', 'sleepier', 'add glow', 'add note', 'other colours', 'fewer parts'] as const;
export type Tweak = (typeof TWEAKS)[number];

const dark = (c: string) => toHsl(c)[2] < 0.16;
/** Change every part, then make sure it still stands on the ground and fits. */
function rework(t: Thing, fn: (p: Part, i: number) => Part | null, room?: number, habits = t.habits, name = t.name): Thing {
  let parts = t.parts.map(fn).filter((p): p is Part => p !== null);
  if (!parts.length) return t;
  const reach = t.kind === 'hat' ? LIMITS.hat : LIMITS.thing, before = measure(t), b = measure({ parts }), wide = Math.max(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]);
  const far = Math.max(...b.min.map(Math.abs), ...b.max.map(Math.abs)), k = Math.min(1, (reach * 0.98) / far, room ? room / wide : 1), lift = t.kind === 'thing' ? before.min[1] - b.min[1] * k : 0;
  parts = parts.map((p) => ({ ...p, p: [round3(p.p[0] * k), round3(p.p[1] * k + lift), round3(p.p[2] * k)] as V, z: p.z.map((v) => within(round3(v * k), 0.01, reach * 1.5)) as V }));
  const out = readThing({ ...t, name, parts, habits });
  return out.ok ? out.thing : t;
}

export function tweak(thing: Thing, how: Tweak, seed = 1): Thing {
  const r = dice(seed + hashOf(how)), b = measure(thing), w = Math.max(b.max[0] - b.min[0], b.max[2] - b.min[2]), h = Math.max(0.01, b.max[1] - b.min[1]), y0 = b.min[1];
  const scale = (x: number, y: number, z = x) => (p: Part): Part => { const q = p.r ? turnOf(p.r) : NONE; return { ...p, p: [p.p[0] * x, p.p[1] * y, p.p[2] * z], z: p.z.map((v, i) => { const a = spin(q, [i === 0 ? 1 : 0, i === 1 ? 1 : 0, i === 2 ? 1 : 0]); return v * Math.hypot(a[0] * x, a[1] * y, a[2] * z); }) as V }; };
  const eyeish = (p: Part) => dark(p.c) && Math.max(...p.z) < Math.max(w, h) * 0.13 && (p.s === 'ball' || p.s === 'egg');
  switch (how) {
    case 'bigger': return rework(thing, scale(1.25, 1.25));
    case 'smaller': return rework(thing, scale(0.8, 0.8));
    case 'taller': return rework(thing, scale(0.95, 1.28));
    case 'rounder': return rework(thing, (p) => {
      const q = scale(1.1, 0.96)(p), lo = Math.min(...p.z), hi = Math.max(...p.z), chunky = lo / hi > 0.42;
      return { ...q, z: chunky ? (q.z.map((v) => v * 1.06) as V) : q.z, s: p.s === 'block' && chunky ? 'ball' : p.s === 'cone' ? 'drop' : p.s === 'wedge' ? 'egg' : p.s === 'rod' && chunky ? 'egg' : p.s };
    });
    case 'wonkier': { const way = r() < 0.5 ? -1 : 1, bend = 0.2 * way; return rework(thing, (p) => { const t = (p.p[1] - y0) / h, slope = bend * 2 * t, q = mul(turnOf([(r() - 0.5) * 5, (r() - 0.5) * 8, (-Math.atan(slope) * 180) / Math.PI + (eyeish(p) ? 0 : (r() - 0.5) * 7)]), p.r ? turnOf(p.r) : NONE); return { ...p, p: [p.p[0] + h * bend * t * t, p.p[1], p.p[2]], r: degreesOf(q).map((v) => Math.round(v * 10) / 10) as V }; }); }
    case 'sleepier': {
      // Eyes close to a line, everything sinks a little, and it stops hopping.
      const eyes = thing.parts.filter(eyeish), habits = thing.habits.map((q): Habit => (q.do === 'hop' || q.do === 'spin' ? { ...q, do: 'sway', n: 0.4 } : q.do === 'note' ? { ...q, n: pitchNear(Math.max(38, (q.n ?? 62) - 12)) } : q));
      if (habits.length < LIMITS.habits && !habits.some((q) => q.do === 'puff')) habits.push({ on: 'always', do: 'puff', n: 0.4 });
      const seen = new Set<string>(), tidy = habits.filter((q) => { const k = JSON.stringify([q.on, q.do, q.limb]); if (seen.has(k)) return false; seen.add(k); return true; });
      return rework(thing, (p) => { const q = scale(1.05, 0.9)(p); return eyes.includes(p) ? { ...q, z: [q.z[0] * 1.5, Math.max(0.01, q.z[1] * 0.24), q.z[2]] } : q; }, undefined, tidy);
    }
    case 'add glow': {
      const free = thing.parts.map((p, i) => ({ p, i, v: p.z[0] * p.z[1] * p.z[2] })).filter((q) => q.p.m !== 'glow' && !eyeish(q.p) && !dark(q.p.c)).sort((a, c) => c.v - a.v), biggest = free[0]?.v ?? 0, pick = (free.find((q, i) => i > 0 && q.v < biggest * 0.6) ?? free[0])?.p;
      const habits = thing.habits.some((q) => q.do === 'glow') || thing.habits.length >= LIMITS.habits ? thing.habits : [...thing.habits, { on: 'night', do: 'glow', n: 0.7 } as Habit];
      return rework(thing, (p) => { if (!pick || p.c !== pick.c || p.m !== pick.m || eyeish(p)) return p; const c = toHsl(p.c); return { ...p, m: 'glow', c: fromHsl([c[1] < 0.12 ? 0.11 : c[0], Math.max(0.6, c[1]), within(c[2], 0.6, 0.76)]) }; }, undefined, habits);
    }
    case 'add note': {
      const notes = thing.habits.filter((q) => q.do === 'note'), base = notes.length ? notes[notes.length - 1].n ?? 62 : pitchNear(within(62 + Math.log2(1.2 / Math.max(0.2, h)) * 5, 45, 78)), i = SCALE.indexOf(pitchNear(base) as (typeof SCALE)[number]);
      const add2: Habit = { on: 'wave', do: 'note', n: notes.length ? SCALE[(i + 2 + Math.floor(r() * 2)) % SCALE.length] : base, ...(notes.length ? { wait: Math.min(16, notes.length) } : {}) }, habits = thing.habits.length < LIMITS.habits ? [...thing.habits, add2] : [...thing.habits.filter((q) => q !== [...thing.habits].reverse().find((p) => p.do !== 'note')).slice(0, LIMITS.habits - 1), add2];
      return rework(thing, (p) => p, undefined, habits);
    }
    case 'other colours': {
      // Each colour moves together, so what matched still matches.
      const map = new Map<string, string>(), start = Math.floor(r() * PAINTS.length), size = new Map<string, number>();
      for (const p of thing.parts) size.set(p.c, (size.get(p.c) ?? 0) + p.z[0] * p.z[1] * p.z[2]);
      [...size].sort((a, c) => c[1] - a[1]).forEach(([c], i) => { const o = toHsl(c), n = toHsl(PAINTS[(start + i * 5) % PAINTS.length]); map.set(c, dark(c) || o[2] > 0.86 ? c : fromHsl([n[0], mid(o[1], n[1], 0.7), mid(o[2], n[2], 0.45)])); });
      return rework(thing, (p) => (eyeish(p) ? p : { ...p, c: map.get(p.c) ?? p.c }));
    }
    default: {
      const n = Math.max(3, Math.ceil(thing.parts.length * 0.62)), order = thing.parts.map((p) => ({ p, v: p.z[0] * p.z[1] * p.z[2] * (eyeish(p) ? 1e5 : 1) })).sort((a, c) => c.v - a.v), keep = new Set(order.slice(0, n).map((q) => q.p));
      return rework(thing, (p) => (keep.has(p) ? p : null));
    }
  }
}

export type Lean = 'carving' | 'sound' | 'water' | 'how' | 'far' | 'company';
export interface Starter { words: string; kind: ThingKind; lean: Lean }
const set = (lean: Lean, kind: ThingKind, words: string): Starter[] => words.split('|').map((w) => ({ words: w, kind, lean }));
export const STARTERS: Starter[] = [
  ...set('carving', 'thing', 'a chair with only one leg|a crooked tower of cups|a chewed rocking horse|a throne for a mouse|a half finished boat|an old mossy stone frog|a wooden bear with a fish'),
  ...set('sound', 'thing', 'a drum that wakes a duck|a bell that hums at night|an octopus playing the piano|a fox with an accordion|a snail that plays one low note|five bottles that whistle in the wind|a very proud rooster'),
  ...set('water', 'thing', 'a whale that spits when someone slaps|an elephant in a bath|a frog in a teacup|a fish with legs|a snail under an umbrella|a teapot that rains a little|a sad cloud'),
  ...set('how', 'thing', 'a teapot with legs|a machine that spins a brass cog|a clock with wings|a lamp shaped like a mushroom|a chest that opens when you come near|a windmill on wheels|a snail with a propeller'),
  ...set('far', 'thing', 'an owl lighthouse|a house on a snail|a hot air balloon with a flag|a tall crooked house|a tower of snails|a rocket made of cheese|a moon that glows when somebody slaps'),
  ...set('company', 'thing', 'a bench for two|a bear hugging a lantern|two ducks under an umbrella|a chair with a cat asleep on it|a very shy monster|a hedgehog holding a balloon|a small ghost with a candle|a grumpy teapot'),
  ...set('carving', 'hat', 'a hat with antlers|a crown of acorns|a stack of books'),
  ...set('sound', 'hat', 'a hat with a bell|a sleepy gramophone|a robin that sings when a ring comes in'),
  ...set('water', 'hat', 'a duck in a nest|a boat with a red sail|a surprised fish'),
  ...set('how', 'hat', 'a propeller hat|a windmill|a cuckoo clock'),
  ...set('far', 'hat', 'a lighthouse that glows at night|a wizard hat with a bird on it'),
  ...set('company', 'hat', 'a sleepy cat|a birthday cake|a small house with a chimney'),
];
/** One word for everything on the shelf. */
export const SHELF: readonly string[] = [...NOUNS.keys()];
