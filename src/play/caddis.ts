// The small light at your shoulder: a caddisfly, a river insect whose young build houses out of twigs and pebbles.
// Every caddis in view is drawn by the same three meshes, posed from one small table of numbers, so a crowd costs
// three draw calls. Inside this file lengths are in decimetres, because the animal is that small.
import { AdditiveBlending, BufferAttribute, BufferGeometry, CanvasTexture, Color, DataTexture, DoubleSide, FloatType, Group, InstancedBufferGeometry, LinearMipmapLinearFilter, Mesh, NearestFilter, Quaternion, RGBAFormat, ShaderMaterial, Vector3 } from 'three';
import type { IUniform, Object3D, Scene } from 'three';
import { Kit, WOOD, curve, hex } from '../engine/kit.ts';
import type { Look } from '../engine/kit.ts';
import { clamp, rng } from '../engine/noise.ts';
import { Kind } from '../engine/paint.ts';
import { quality, tier } from '../engine/quality.ts';
import type { V3 } from '../engine/sdf.ts';
import type { Lamp } from '../engine/stage.ts';
import { GLSL_WORLD, U } from '../engine/uniforms.ts';

export type CaddisMood = 'rest' | 'curious' | 'lead' | 'think' | 'talk' | 'glad' | 'sleep';
export interface CaddisLook { wings: number; hue: number; beat: number; live: boolean }
/** `home` is the air beside the shoulder. `look` is a point on the thing it is asked about, where it will land. World metres. */
export interface CaddisState { home: Vector3; look: Vector3 | null; mood: CaddisMood }
/** What can hang on its house, one fixed place each: a chewed log, a bell, a shell, a cog, a feather, a knot. */
export const CHARMS = ['carving', 'sound', 'water', 'how', 'far', 'company'] as const;
export type Charm = (typeof CHARMS)[number];

const ROWS = 32, COLS = 36, TRAIL = 14, MOTES = 8;
/** Columns of the table. */
const AT = 0, TURN = 1, WING = 2, TINT = 3, HANG = 4, HEAD = 5, FEEL = 6, BEAD = 8, PATH = 14, DUST = PATH + TRAIL;
const PART = { body: 0, head: 1, left: 2, right: 3, belly: 4, house: 5, leg: 6 } as const;
const MARK = 20;
const light = tier === 'low';
const TAU = Math.PI * 2;

// ---- The animal ----

interface Piece { geo: BufferGeometry; part: number; /** Radius of a thin part, or which charm this is. */ extra?: number; /** Vertices in each ring of a tube, to know how far along it we are. */ ring?: number; /** The same shape in its other pose. */ alt?: BufferGeometry; kind?: number }

function gather(pieces: Piece[]): BufferGeometry {
  let count = 0, tris = 0;
  for (const p of pieces) { count += p.geo.getAttribute('position').count; tris += p.geo.index!.count; }
  const pos = new Float32Array(count * 3), nrm = new Float32Array(count * 3), col = new Float32Array(count * 3), bit = new Float32Array(count * 4), alt = new Float32Array(count * 3), idx = new Uint16Array(tris);
  let v = 0, t = 0;
  for (const p of pieces) {
    const g = (k: string) => p.geo.getAttribute(k), n = g('position').count, rows = p.ring ? n / p.ring - 1 : 1;
    pos.set(g('position').array, v * 3); nrm.set(g('normal').array, v * 3); col.set(g('color').array, v * 3);
    for (let i = 0; i < n; i++) {
      bit.set([p.kind ?? g('aSurf').getX(i), p.part, p.ring ? Math.floor(i / p.ring) / rows : 0, p.extra ?? 0], (v + i) * 4);
      if (p.alt) for (let k = 0; k < 3; k++) alt[(v + i) * 3 + k] = p.alt.getAttribute('position').array[i * 3 + k]! - pos[(v + i) * 3 + k]!;
    }
    for (let i = 0; i < p.geo.index!.count; i++) idx[t + i] = p.geo.index!.getX(i) + v;
    v += n; t += p.geo.index!.count;
  }
  const out = new BufferGeometry();
  for (const [name, data, size] of [['position', pos, 3], ['normal', nrm, 3], ['color', col, 3], ['aBit', bit, 4], ['aAlt', alt, 3]] as const) out.setAttribute(name, new BufferAttribute(data, size));
  out.setIndex(new BufferAttribute(idx, 1));
  return out;
}

const made = (seed: number, fn: (k: Kit) => void): BufferGeometry => { const k = new Kit(seed); fn(k); return k.build(); };

function egg(k: Kit, c: V3, r: V3, look: Look, detail = 8): void {
  const pos: number[] = [], nrm: number[] = [], uv: number[] = [], idx: number[] = [], row = detail * 2 + 1;
  for (let i = 0; i <= detail; i++) for (let j = 0; j < row; j++) {
    const a = (i / detail) * Math.PI, b = (j / (row - 1)) * TAU, d: V3 = [Math.sin(a) * Math.cos(b), Math.cos(a), Math.sin(a) * Math.sin(b)];
    const n = d.map((q, m) => q / r[m]!), l = Math.hypot(...n);
    pos.push(c[0] + d[0] * r[0], c[1] + d[1] * r[1], c[2] + d[2] * r[2]); nrm.push(n[0]! / l, n[1]! / l, n[2]! / l); uv.push(j / row, i / detail);
  }
  for (let i = 0; i < detail; i++) for (let j = 0; j < row - 1; j++) { const o = i * row + j; idx.push(o, o + 1, o + row, o + 1, o + row + 1, o + row); }
  k.tris(pos, nrm, uv, idx, look);
}

/** One tuft of fluff. It borrows the normal of the skin under it, which is what makes it read as soft. */
function tuft(k: Kit, at: V3, out: V3, tip: V3, wide: number, root: V3, end: V3): void {
  const o = new Vector3(...out), a = new Vector3(-out[1], out[0], 0.01).normalize(), b = new Vector3().crossVectors(o, a).normalize();
  const pos: number[] = [], nrm: number[] = [], col: number[] = [];
  for (let i = 0; i < 3; i++) { const g = (i / 3) * TAU, q = new Vector3(...at).addScaledVector(a, Math.cos(g) * wide).addScaledVector(b, Math.sin(g) * wide); pos.push(q.x, q.y, q.z); nrm.push(...out); col.push(...root); }
  pos.push(at[0] + tip[0], at[1] + tip[1], at[2] + tip[2]); nrm.push(...out); col.push(...end);
  k.tris(pos, nrm, [0, 0, 0, 0, 0, 0, 0, 0], [0, 1, 3, 1, 2, 3, 2, 0, 3], { color: '#fff', kind: 'fur' }, col);
}

/** Fluff over an egg, combed backwards. `keep` leaves some skin bare. */
function fluff(k: Kit, c: V3, r: V3, n: number, len: number, comb: V3, root: V3, end: V3, keep: (d: V3) => boolean): void {
  for (let i = 0; i < n; i++) {
    const y = 1 - 2 * ((i + 0.5) / n), a = i * 2.39996, s = Math.sqrt(1 - y * y), d: V3 = [s * Math.cos(a), y, s * Math.sin(a)];
    if (!keep(d)) continue;
    const l = len * k.r(0.75, 1.25), dark = k.r(0.86, 1.1);
    tuft(k, [c[0] + d[0] * r[0] * 0.97, c[1] + d[1] * r[1] * 0.97, c[2] + d[2] * r[2] * 0.97], d, [d[0] * l + comb[0] * len, d[1] * l + comb[1] * len, d[2] * l + comb[2] * len], len * (light ? 0.46 : 0.34), root.map((q) => q * dark) as V3, end.map((q) => q * dark) as V3);
  }
}

const HOUSE = { from: -0.6, to: -1.42 };
const houseR = (z: number) => 0.3 - 0.11 * ((HOUSE.from - z) / (HOUSE.from - HOUSE.to));
const houseY = (z: number) => -0.06 - 0.13 * Math.max(0, (HOUSE.from - z) / (HOUSE.from - HOUSE.to)) ** 2;
/** Where each charm sits: the angle round the house from its back, and how far down it. */
const SEATS: [angle: number, z: number][] = [[-0.62, -0.8], [0.66, -0.76], [0.02, -1.06], [-1.4, -1.02], [1.3, -1.08], [-0.5, -1.3]];
const onHouse = (k: Kit, angle: number, z: number, lift: number, fn: () => void, yaw = 0) => {
  const r = houseR(z) + lift;
  k.at(Math.sin(angle) * r, houseY(z) + Math.cos(angle) * r, z, 0, () => { k.at(0, 0, 0, yaw, fn); }, 0, -angle);
};

function charm(k: Kit, which: number): void {
  const white: Look = { color: '#ffffff', kind: 'wood', vary: 0.03 }, brass: Look = { color: '#ffffff', kind: 'brass', vary: 0.02 };
  if (which === 0) k.at(0, 0.05, 0, 0.5, () => { k.at(0, 0, 0, 0, () => k.turned([[0, -0.17], [0.085, -0.165], [0.088, -0.1], [0.045, -0.02], [0.04, 0.03], [0.086, 0.11], [0.082, 0.165], [0, 0.17]], white, 7), Math.PI / 2); });
  if (which === 1) k.at(0, 0.03, 0, 0, () => { k.turned([[0.125, -0.1], [0.1, -0.05], [0.082, 0.02], [0.06, 0.08], [0, 0.1]], brass, 9); egg(k, [0, -0.1, 0], [0.035, 0.035, 0.035], brass, 3); }, Math.PI / 2 - 0.35);
  if (which === 2) k.tube(Array.from({ length: 15 }, (_, i) => { const a = i * 0.72, r = 0.018 + i * 0.0085; return [Math.cos(a) * r, 0.1 - i * 0.004, Math.sin(a) * r] as V3; }), (t) => 0.014 + t * 0.055, { color: '#ffffff', kind: 'stone', vary: 0.03 }, 6);
  if (which === 3) { k.turned([[0.045, 0.05], [0.115, 0.055], [0.115, 0.005], [0.045, 0]], brass, 10); for (let i = 0; i < 7; i++) k.at(0, 0.028, 0, (i / 7) * TAU, () => k.board(0, 0, 0.135, 0.055, 0.045, 0.06, brass)); }
  if (which === 4) k.at(0, 0, 0, Math.PI / 2, () => {
    const quill = (t: number): V3 => [0.03 * Math.sin(t * 2), 0.02 + t * 0.34, -0.2 * t * t], pos: number[] = [], nrm: number[] = [], uv: number[] = [], idx: number[] = [], n = 7;
    for (let i = 0; i <= n; i++) { const t = i / n, q = quill(t), w = 0.085 * Math.sin(Math.PI * Math.min(1, 0.1 + t * 0.88)) ** 0.7; for (const s of [-1, 0, 1]) { pos.push(q[0] + s * w, q[1] - Math.abs(s) * 0.05, q[2] + Math.abs(s) * 0.035); nrm.push(s * 0.5, 0.2, 0.84); uv.push(s, t); } }
    for (let i = 0; i < n; i++) for (const j of [0, 1]) { const o = i * 3 + j; idx.push(o, o + 1, o + 3, o + 1, o + 4, o + 3); }
    k.tris(pos, nrm, uv, idx, { color: '#ffffff', kind: 'leaf', vary: 0.02 });
    k.tube([0, 0.3, 0.6, 1].map(quill), 0.012, white, 4);
  });
  if (which === 5) {
    const string: Look = { color: '#ffffff', kind: 'cloth', vary: 0.04 };
    for (const s of [-1, 1]) {
      k.tube(curve([[0, 0.05, 0], [s * 0.12, 0.1, -0.07], [s * 0.19, 0.07, 0.01], [s * 0.1, 0.05, 0.07], [0, 0.06, 0]], 3), 0.027, string, 5);
      k.tube(curve([[0, 0.05, 0], [s * 0.05, 0.05, 0.11], [s * 0.13, 0.03, 0.2]], 3), 0.021, string, 5);
    }
    egg(k, [0, 0.06, 0.005], [0.048, 0.042, 0.048], string, 4);
  }
}

function animal(): BufferGeometry {
  const out: Piece[] = [], brown = hex('#754a2a'), honey = hex('#a9763f'), cream = hex('#a67c4a'), snow = hex('#dcb67e');
  const add = (part: number, geo: BufferGeometry, more: Partial<Piece> = {}) => { out.push({ part, geo, ...more }); };
  const fine = light ? 6 : 9;
  add(PART.body, made(2, (k) => {
    egg(k, [0, 0, 0], [0.235, 0.23, 0.28], { color: '#6b4427', kind: 'fur', vary: 0 }, fine);
    fluff(k, [0, 0, 0], [0.235, 0.23, 0.28], light ? 90 : 300, 0.07, [0, 0.12, -1.35], brown, honey, (d) => d[2] < 0.75);
    // A thick pale collar, the first thing you know it by from behind.
    const round = light ? 14 : 36;
    for (let row = 0; row < 4; row++) for (let i = 0; i < round; i++) {
      const a = ((i + row * 0.37 + k.r(-0.3, 0.3)) / round) * TAU, d: V3 = [Math.cos(a), Math.sin(a), 0], l = 0.165 * k.r(0.7, 1.25) * (1 - row * 0.1), z = 0.1 + row * 0.05, r = 0.205 - row * 0.012;
      tuft(k, [d[0] * r, 0.03 + d[1] * r, z], [d[0] * 0.88, d[1] * 0.88, 0.47], [d[0] * l - d[1] * l * k.r(-0.4, 0.4), d[1] * l + d[0] * l * k.r(-0.4, 0.4), -0.12 + row * 0.07], light ? 0.05 : 0.031, cream, snow);
    }
  }));
  add(PART.head, made(3, (k) => {
    egg(k, [0, 0.1, 0.4], [0.195, 0.18, 0.17], { color: '#7a4f2d', kind: 'fur', vary: 0 }, fine);
    fluff(k, [0, 0.1, 0.4], [0.195, 0.18, 0.17], light ? 40 : 130, 0.042, [0, 0.7, -1.2], brown, honey, (d) => d[2] < 0.55 && Math.hypot(Math.abs(d[0]) - 0.7, d[1] - 0.2, d[2] - 0.6) > 0.5);
    // One lick of hair that will not lie down.
    for (const x of [-0.02, 0.015, 0.045]) tuft(k, [x, 0.265, 0.4], [x, 0.9, 0.2], [x * 2.4 + 0.03, 0.12 - Math.abs(x) * 1.1, 0.09], 0.03, brown, honey);
  }));
  for (const s of [-1, 1]) add(PART.head, made(4, (k) => egg(k, [s * 0.128, 0.135, 0.482], [0.092, 0.1, 0.088], { color: '#0d0807', kind: 'skin', vary: 0 }, light ? 5 : 8)));
  // Feelers, up and forward awake, laid back along the body asleep.
  for (const s of [-1, 1]) {
    const awake: V3[] = [[0.06, 0.24, 0.48], [0.17, 0.5, 0.82], [0.4, 0.68, 1.2], [0.74, 0.66, 1.52]], asleep: V3[] = [[0.06, 0.24, 0.48], [0.17, 0.4, 0.34], [0.3, 0.38, -0.1], [0.42, 0.16, -0.62]];
    const tube = (pts: V3[]) => made(5, (k) => k.tube(curve(pts.map((p) => [p[0] * s, p[1], p[2]] as V3), light ? 4 : 6), (t) => (t > 0.99 ? 0.006 : t > 0.9 ? 0.029 : 0.026 - 0.014 * t), { color: '#ffffff', kind: 'plain', vary: 0 }, 5, false));
    const geo = tube(awake), c = geo.getAttribute('color'), rows = c.count / 6;
    for (let i = 0; i < c.count; i++) { const t = Math.floor(i / 6) / (rows - 1), q = t > 0.95 ? snow : Math.floor(t * 11) % 2 ? hex('#3b2417') : hex('#e2bd86'); c.setXYZ(i, q[0], q[1], q[2]); }
    add(s < 0 ? PART.left : PART.right, geo, { alt: tube(asleep), ring: 6, extra: 0.02 });
  }
  // Legs as they stand, and as they hang while it flies. The front pair is held together, like someone about to say something.
  for (const s of [-1, 1]) [[0.16, 0.2], [0.02, 0.02], [-0.12, -0.2]].forEach(([z, reach], i) => {
    const tube = (pts: V3[]) => made(6, (k) => k.tube(curve(pts.map((p) => [p[0] * s, p[1], p[2]] as V3), 2), (t) => 0.03 - 0.014 * t, { color: '#4a2c1a', kind: 'plain', vary: 0 }, 4, false));
    const stand = tube([[0.12, -0.14, z!], [0.36, 0.0, z! + reach! * 0.8], [0.5, -0.34, z! + reach! * 1.5], [0.56, -0.35, z! + reach! * 1.7]]);
    const hang = tube(i === 0 ? [[0.12, -0.14, z!], [0.24, -0.26, z! + 0.14], [0.09, -0.3, z! + 0.3], [0.03, -0.26, z! + 0.36]] : [[0.12, -0.14, z!], [0.27, -0.3, z! - 0.02], [0.2, -0.52, z! - 0.1], [0.16, -0.58, z! - 0.18]]);
    add(PART.leg, stand, { alt: hang, ring: 5, extra: 0.022 });
  });
  add(PART.belly, made(7, (k) => egg(k, [0, -0.06, -0.62], [0.225, 0.22, 0.47], { color: '#ffffff', kind: 'glow', vary: 0 }, light ? 8 : 12)));
  add(PART.house, made(8, (k) => {
    const stones = ['#8f8a7e', '#b89a66', '#66767c', '#a5644a', '#cdb88e', '#59684f'], woods = [WOOD.oak, WOOD.honey, WOOD.dark, WOOD.pale];
    // Twigs laid crosswise in courses with their ends left sticking out, and a row of pebbles now and then. Beavers would approve.
    const step = light ? 0.125 : 0.09, clear = (a: number, z: number, room: number) => !SEATS.some(([sa, sz]) => Math.hypot(Math.atan2(Math.sin(sa - a), Math.cos(sa - a)) * 0.27, sz - z) < room);
    for (let z = HOUSE.from - 0.09, row = 0; z > HOUSE.to + 0.01; z -= step, row++) {
      const r = houseR(z), stony = row % 3 === 2, n = stony ? (light ? 7 : 10) : row % 2 ? 5 : 6;
      for (let i = 0; i < n; i++) {
        const a = ((i + (row % 2) * 0.5 + row * 0.13) / n) * TAU + k.r(-0.1, 0.1), at = z + k.r(-0.018, 0.018);
        if (stony) { if (clear(a, at, 0.07)) onHouse(k, a, at, 0.012, () => k.rock(0, 0, 0, k.r(0.075, 0.1), k.r(0.045, 0.06), k.r(0.055, 0.07), { color: stones[Math.floor(k.r(0, 6))]!, kind: 'stone', vary: 0.16 }, light ? 3 : 4), k.r(-0.3, 0.3)); continue; }
        const half = r * Math.tan(Math.PI / n) * k.r(1.05, 1.5), w = k.r(0.036, 0.05);
        onHouse(k, a, at, -0.012, () => k.tube([[-half, 0.012, 0], [-half * 0.86, 0.006, 0], [half * 0.86, 0.004, 0.004], [half * k.r(1, 1.2), 0.01, 0]], (t) => w * (t < 0.01 || t > 0.99 ? 0.4 : 1) * (1.05 - 0.2 * t), { color: woods[Math.floor(k.r(0, 4))]!, kind: 'wood', vary: 0.2 }, light ? 4 : 6, false), k.r(-0.16, 0.16));
      }
    }
    // Real ones really do this: a couple of twigs far too long for the job.
    k.tube([[-0.33, -0.06, -0.74], [-0.3, -0.13, -1.2], [-0.29, -0.2, -1.66]], (t) => 0.032 - 0.012 * t, { color: WOOD.dark, kind: 'wood' }, 5);
    k.tube([[0.2, 0.12, -0.92], [0.17, -0.02, -1.3], [0.2, -0.1, -1.56]], (t) => 0.028 - 0.01 * t, { color: WOOD.oak, kind: 'wood' }, 5);
    k.rock(0, houseY(HOUSE.to), HOUSE.to - 0.01, 0.14, 0.13, 0.07, { color: '#7d7a70', kind: 'stone' }, 4);
    // Silk round the doorway.
    for (const [r, z, w] of [[0.3, -0.585, 0.036], [0.31, -0.64, 0.024]] as const) k.tube(Array.from({ length: 15 }, (_, i) => { const a = (i / 14) * TAU; return [Math.cos(a) * r, -0.06 + Math.sin(a) * r, z + 0.012 * Math.sin(a * 3)] as V3; }), w, { color: '#eadfc6', kind: 'cloth', vary: 0 }, 5, false);
    // And one leaf it has not got round to using.
    k.at(-0.29, -0.2, -1.62, 0.5, () => {
      const pos: number[] = [], nrm: number[] = [], uv: number[] = [], idx: number[] = [];
      for (let i = 0; i <= 5; i++) { const t = i / 5, w = 0.125 * Math.sin(Math.PI * Math.min(0.99, t * 0.92 + 0.06)); for (const s of [-1, 0, 1]) { pos.push(s * w, 0.05 * Math.sin(t * 3) + Math.abs(s) * 0.03, -t * 0.4); nrm.push(s * -0.3, 0.95, 0); uv.push(s, t); } }
      for (let i = 0; i < 5; i++) for (const j of [0, 1]) { const o = i * 3 + j; idx.push(o, o + 1, o + 3, o + 1, o + 4, o + 3); }
      k.tris(pos, nrm, uv, idx, { color: '#9fb23e', kind: 'leaf', vary: 0 });
    }, 0.5);
  }));
  SEATS.forEach(([a, z], i) => {
    add(PART.house, made(20 + i, (k) => onHouse(k, a, z, 0.035, () => egg(k, [0, 0, 0], [0.075, 0.075, 0.075], { color: '#ffffff', kind: 'brass', vary: 0 }, light ? 4 : 6))), { extra: i + 1 });
    add(PART.house, made(30 + i, (k) => onHouse(k, a, z, 0.03, () => charm(k, i))), { extra: i + 11 });
  });
  // The mark of a real agent: a small pair of open wings, alight, on its back.
  add(PART.body, made(9, (k) => {
    const pos: number[] = [], nrm: number[] = [], uv: number[] = [], idx: number[] = [];
    for (const s of [-1, 1]) for (const [ang, len] of [[0.5, 0.2], [-0.45, 0.14]] as const) {
      const o = pos.length / 3;
      for (let i = 0; i <= 5; i++) { const t = i / 5, w = 0.05 * Math.sin(Math.PI * (0.08 + t * 0.88)); for (const q of [-1, 1]) { const x = 0.02 + t * len, z = q * w; pos.push(s * (x * Math.cos(ang) - z * Math.sin(ang)), 0.315 - x * 0.35, x * Math.sin(ang) + z * Math.cos(ang) - 0.05); nrm.push(0, 1, 0); uv.push(0, 0); } }
      for (let i = 0; i < 5; i++) { const j = o + i * 2; idx.push(j, j + 1, j + 2, j + 1, j + 3, j + 2); }
    }
    k.tris(pos, nrm, uv, idx, { color: '#ffffff', vary: 0 });
  }), { kind: MARK });
  return gather(out);
}

// ---- Wings, painted once with canvas strokes: red is vein, green is mottling, blue is shape ----

function wingTexture(): CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const W = 512, H = 192, c = document.createElement('canvas'), rand = rng(41);
  c.width = W; c.height = H * 2;
  const g = c.getContext('2d')!;
  g.fillStyle = '#000'; g.fillRect(0, 0, W, H * 2);
  g.globalCompositeOperation = 'lighter';
  for (const hind of [0, 1]) {
    const up = (u: number) => (hind ? 0.44 : 0.36) * u ** (hind ? 0.5 : 0.62) * Math.sqrt(Math.max(0, 1 - u ** 4.5));
    const low = (u: number) => (hind ? 0.47 : 0.45) * u ** (hind ? 0.34 : 0.46) * Math.sqrt(Math.max(0, 1 - u ** (hind ? 2.2 : 3)));
    const pt = (u: number, f: number): [number, number] => [6 + u * (W - 12), hind * H + H * (0.5 + (-up(u) * (1 - f) + low(u) * f) * 0.96)];
    const line = (from: number, to: number, f: (u: number) => number, wide: number, red: number) => {
      const steps = 26;
      for (let i = 0; i < steps; i++) { const a = from + ((to - from) * i) / steps, b = from + ((to - from) * (i + 1)) / steps; g.strokeStyle = `rgb(${red},0,0)`; g.lineWidth = wide * (1.25 - 0.75 * a); g.lineCap = 'round'; g.beginPath(); g.moveTo(...pt(a, f(a))); g.lineTo(...pt(b, f(b))); g.stroke(); }
    };
    g.save();
    g.beginPath();
    for (let i = 0; i <= 80; i++) g.lineTo(...pt(i / 80, 0));
    for (let i = 80; i >= 0; i--) g.lineTo(...pt(i / 80, 1));
    g.closePath();
    g.fillStyle = 'rgb(0,60,255)'; g.fill(); g.clip();
    const veins = hind ? 7 : 6, at = (i: number, u: number) => (i + 0.35 * Math.sin(u * 3 + i)) / veins;
    // Panes of slightly different glass between the veins.
    for (let i = 0; i < veins; i++) for (let j = 0; j < 9; j++) {
      const a = 0.05 + j * 0.105, b = a + 0.105, v = Math.floor(rand() * 130);
      g.fillStyle = `rgb(0,${v},0)`; g.beginPath(); g.moveTo(...pt(a, at(i, a))); g.lineTo(...pt(b, at(i, b))); g.lineTo(...pt(b, at(i + 1, b))); g.lineTo(...pt(a, at(i + 1, a))); g.fill();
      if (i > 0 || j % 2) { const u = a + rand() * 0.05; g.strokeStyle = 'rgb(150,0,0)'; g.lineWidth = 2; g.beginPath(); g.moveTo(...pt(u, at(i, u))); g.lineTo(...pt(u + 0.02, at(i + 1, u))); g.stroke(); }
    }
    for (let i = 0; i <= veins; i++) line(0.01, 1, (u) => clamp(at(i, u)), 5.2, 220);
    for (let i = 0; i < veins; i++) line(0.6 + rand() * 0.08, 1, (u) => clamp(at(i + 0.5, u)), 3.2, 180);
    g.restore();
    g.strokeStyle = 'rgb(255,0,0)'; g.lineWidth = 5; g.beginPath(); for (let i = 0; i <= 80; i++) g.lineTo(...pt(i / 80, 0)); g.stroke();
    g.lineWidth = 3; g.beginPath(); for (let i = 0; i <= 80; i++) g.lineTo(...pt(i / 80, 1)); g.stroke();
  }
  const t = new CanvasTexture(c);
  t.generateMipmaps = true; t.minFilter = LinearMipmapLinearFilter; t.anisotropy = 4; t.flipY = false;
  return t;
}

function wings(): BufferGeometry {
  const pos: number[] = [], wing: number[] = [], idx: number[] = [], U1 = light ? 6 : 9, V1 = 3, ghosts = light ? 1 : 3;
  // The faded copies behind each wing are where it was a moment ago, so a quick beat smears instead of strobing.
  for (let ghost = ghosts - 1; ghost >= 0; ghost--) for (let n = 5; n >= 0; n--) {
    const o = pos.length / 3;
    for (let i = 0; i <= U1; i++) for (let j = 0; j <= V1; j++) { pos.push(i / U1, j / V1, 0); wing.push(n, ghost); }
    for (let i = 0; i < U1; i++) for (let j = 0; j < V1; j++) { const a = o + i * (V1 + 1) + j; idx.push(a, a + 1, a + V1 + 1, a + 1, a + V1 + 2, a + V1 + 1); }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('aWing', new BufferAttribute(new Float32Array(wing), 2));
  g.setIndex(idx);
  return g;
}

/** The halo, the trail and the dust, all one additive mesh. */
function glints(): BufferGeometry {
  const pos: number[] = [], what: number[] = [], idx: number[] = [];
  for (let i = 0; i < TRAIL; i++) { for (const s of [-1, 1]) { pos.push(i, s, 0); what.push(0); } if (i) { const o = i * 2; idx.push(o - 2, o - 1, o, o - 1, o + 1, o); } }
  for (let i = 0; i <= MOTES; i++) { const o = pos.length / 3; for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) { pos.push(x, y, i); what.push(i === MOTES ? 2 : 1); } idx.push(o, o + 1, o + 2, o, o + 2, o + 3); }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('aWhat', new BufferAttribute(new Float32Array(what), 1));
  g.setIndex(idx);
  return g;
}

const POSE = /* glsl */ `
precision highp sampler2D;
uniform sampler2D uFlock;
uniform vec2 uRes;
#define ROW(k) texelFetch(uFlock, ivec2(k, gl_InstanceID), 0)
const vec3 WAIST = vec3(0.0, -0.04, -0.20), NECK = vec3(0.0, 0.06, 0.24), LAMP = vec3(0.0, -0.06, -0.50);
vec3 turn(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
mat3 rx(float a) { float c = cos(a), s = sin(a); return mat3(1.0, 0.0, 0.0, 0.0, c, s, 0.0, -s, c); }
mat3 ry(float a) { float c = cos(a), s = sin(a); return mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c); }
mat3 rz(float a) { float c = cos(a), s = sin(a); return mat3(c, s, 0.0, -s, c, 0.0, 0.0, 0.0, 1.0); }
vec3 lampAt(vec4 at, vec4 q, vec4 hang) { return at.xyz + turn(q, WAIST + rx(hang.x) * ry(hang.y) * (LAMP - WAIST)) * at.w; }
const vec4 GONE = vec4(2.0, 2.0, 2.0, 1.0);
`;

/** Amber for a scripted one. A live one keeps the amber and lets its own colour in at the edges. */
const LANTERN = /* glsl */ `
vec3 lanternCore(vec4 tint) { return mix(vec3(1.0, 0.56, 0.145), tint.rgb * 0.6 + vec3(0.45, 0.32, 0.14), tint.w * 0.35); }
vec3 lanternEdge(vec4 tint) { return mix(vec3(1.0, 0.21, 0.02), tint.rgb, tint.w * 0.6); }
`;

function bodyMaterial(uniforms: Record<string, IUniform>): ShaderMaterial {
  return new ShaderMaterial({
    uniforms, defines: { LAMPS: quality.lamps }, side: DoubleSide, vertexColors: true,
    vertexShader: `${POSE}
attribute vec4 aBit; attribute vec3 aAlt;
varying vec3 vW, vN, vC, vP, vLamp; varying vec4 vTint; varying vec3 vMisc;
void main() {
  vec4 at = ROW(${AT}), q = ROW(${TURN}), hang = ROW(${HANG}), head = ROW(${HEAD}), tint = ROW(${TINT}), feelL = ROW(${FEEL}), feelR = ROW(${FEEL + 1});
  int part = int(aBit.y + 0.5);
  float t = aBit.z, tuck = hang.z, thin = 0.0;
  vec3 p = position, n = normal;
  vC = color; vP = position;
  if (part == ${PART.leg}) { p += aAlt * (1.0 - feelL.w); p = mix(p, vec3(0.0, 0.0, p.z), tuck); thin = aBit.w; }
  if (part == ${PART.left} || part == ${PART.right}) { p += aAlt * head.w + (part == ${PART.left} ? feelL.xyz : feelR.xyz) * t * t * (1.0 - head.w); thin = aBit.w; }
  if (part >= ${PART.head} && part <= ${PART.right}) { mat3 m = ry(head.x) * rx(head.y) * rz(head.z); p = NECK + m * (p - NECK); n = m * n; }
  if (part == ${PART.belly} || part == ${PART.house}) {
    if (part == ${PART.belly}) p.xy *= 1.0 - 0.45 * tuck;
    mat3 m = rx(hang.x) * ry(hang.y);
    p = WAIST + m * (p - WAIST); n = m * n;
  } else p.z -= 0.56 * tuck;
  if (part == ${PART.house} && aBit.w > 0.5) {
    int seat = int(mod(aBit.w - 1.0, 10.0) + 0.5), shape = aBit.w > 10.5 ? 2 : 1;
    vec4 bead = ROW(${BEAD} + seat);
    if (int(bead.w + 0.5) != shape) { gl_Position = GONE; return; }
    vC *= bead.rgb;
  }
  if (aBit.x > ${MARK - 0.5} && tint.w < 0.05) { gl_Position = GONE; return; }
  vW = at.xyz + turn(q, p) * at.w;
  vN = turn(q, n);
  if (thin > 0.0) {
    // Hair-thin parts never drop below about a pixel, or the feelers would flicker out at arm's length.
    float px = distance(cameraPosition, vW) * 2.0 / (projectionMatrix[1][1] * uRes.y);
    vW += normalize(vN) * max(0.0, px * 0.62 - thin * at.w);
  }
  vLamp = lampAt(at, q, hang); vTint = tint; vMisc = vec3(aBit.x, hang.w, at.w);
  gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0);
}`,
    fragmentShader: `${GLSL_WORLD}${LANTERN}
varying vec3 vW, vN, vC, vP, vLamp; varying vec4 vTint; varying vec3 vMisc;
void main() {
  vec3 n = normalize(vN), v = normalize(cameraPosition - vW);
  if (!gl_FrontFacing) n = -n;
  int kind = int(vMisc.x + 0.5);
  float glow = vMisc.y, power = 0.62 + 0.42 * uLampPower, ndv = clamp(dot(n, v), 0.0, 1.0);
  if (kind == ${Kind.glow}) {
    // Hot in the middle, ember at the edge, with the soft bars between segments. That is what gives light a shape.
    power *= 1.0 + 1.5 * smoothstep(1.6, 6.0, distance(cameraPosition, vW));
    float bars = smoothstep(0.0, 0.42, abs(fract(vP.z * 4.6 + 0.2) - 0.5) * 2.0), core = pow(ndv, 1.7);
    vec3 c = mix(lanternEdge(vTint) * 0.8, lanternCore(vTint) * 1.75, core) * (0.5 + 0.5 * bars) * glow * power;
    gl_FragColor = vec4(air(c, vW, cameraPosition), 1.0);
    return;
  }
  if (kind == ${MARK}) { gl_FragColor = vec4(mix(vTint.rgb, vec3(1.0), 0.55) * 3.4 * vTint.w * (0.8 + 0.2 * glow), 1.0); return; }
  vec4 d = texture2D(uDetail, vP.xz * 0.8 + vP.y * 0.55), f = texture2D(uDetail, vP.zy * vec2(0.9, 2.6) + vP.x);
  vec3 c = vC; float gloss = 0.0, soft = 0.0;
  if (kind == ${Kind.fur}) { c *= 0.82 + 0.36 * f.g; soft = 1.0; }
  else if (kind == ${Kind.wood}) { c *= 0.72 + 0.56 * f.g; gloss = 0.08; }
  else if (kind == ${Kind.stone}) { c *= 0.74 + 0.5 * d.r; gloss = 0.2; }
  else if (kind == ${Kind.brass}) { c *= 0.85 + 0.25 * d.r; gloss = 0.9; }
  else if (kind == ${Kind.skin}) gloss = 1.6;
  else if (kind == ${Kind.leaf}) c *= 0.8 + 0.4 * d.r;
  vec3 sky = mix(uSkyLow * 0.18 + uFogCol * 0.18, uSkyTop * 0.42 + uSkyMid * 0.26, n.y * 0.5 + 0.5);
  vec3 lit = c * (uSunCol * paintRamp(dot(n, uSunDir)) * 0.32 + sky + lampLight(vW, n));
  // Its own lamp lights its chest, its doorway and the cracks of its house.
  vec3 to = vLamp - vW; float r = length(to) / vMisc.z;
  lit += c * lanternCore(vTint) * glow * power * (dot(n, to / max(length(to), 0.0001)) * 0.5 + 0.5 + soft * 0.1) * 0.62 / (0.34 + 2.6 * r * r);
  vec3 h = normalize(uSunDir + v), up = normalize(vec3(0.25, 1.0, 0.1) + v);
  lit += gloss * (uSunCol * 0.10 * pow(max(dot(n, h), 0.0), 40.0) + (uSkyMid + uRimCol * 0.5) * 0.5 * pow(max(dot(n, up), 0.0), kind == ${Kind.skin} ? 90.0 : 26.0));
  lit += uRimCol * pow(1.0 - ndv, 3.0) * (0.35 + 0.65 * max(n.y, 0.0)) * (c * 0.7 + 0.04 * (1.0 - soft));
  gl_FragColor = vec4(air(lit, vW, cameraPosition), 1.0);
}`,
  });
}

function wingMaterial(uniforms: Record<string, IUniform>): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: { ...uniforms, uWing: { value: wingTexture() } }, defines: { LAMPS: quality.lamps }, side: DoubleSide, transparent: true, depthWrite: false, premultipliedAlpha: true,
    vertexShader: `${POSE}
attribute vec2 aWing;
varying vec3 vW, vN, vLamp; varying vec2 vUv2; varying vec4 vTint, vLook; varying float vCell;
void main() {
  vec4 at = ROW(${AT}), q = ROW(${TURN}), wing = ROW(${WING}), hang = ROW(${HANG}), tint = ROW(${TINT});
  float id = aWing.x, ghost = aWing.y, many = wing.w;
  if (id > many - 0.5 || (ghost > 0.5 && wing.z * wing.x < 0.12)) { gl_Position = GONE; return; }
  float open = wing.x, pair = floor(id * 0.5 + 0.01), pairs = floor(many * 0.5 + 0.01);
  // An odd wing out trails behind like a small sail.
  bool lone = mod(many, 2.0) > 0.5 && id > many - 1.5;
  float side = lone || mod(id, 2.0) < 0.5 ? 1.0 : -1.0, back = pairs > 1.5 ? pair / (pairs - 1.0) : 0.0;
  float sweep = lone ? -1.5708 : pairs > 1.5 ? mix(0.5, -0.72, back) : 0.12, size = lone ? 0.86 : pairs > 1.5 ? mix(1.0, 0.8, back) : 1.1;
  float u = position.x, v = position.y;
  float beat = sin(wing.y - u * 1.15 - pair * 0.55 - ghost * 0.42) * wing.z;
  vec3 span = mix(vec3(0.0 + 0.05 * pair, -0.12 - 0.05 * pair, -1.0), vec3(cos(sweep), 0.0, sin(sweep)), open);
  vec3 lead = mix(vec3(0.72, -0.69, 0.0), lone ? vec3(1.0, 0.0, 0.0) : vec3(-sin(sweep), 0.0, cos(sweep)), open);
  span = normalize(span); lead = normalize(lead - span * dot(lead, span));
  mat3 flap = lone ? rx(-beat * 0.35 - 0.12) : rz((beat + 0.30 * open));
  span = flap * span; lead = flap * lead;
  vec3 up = cross(lead, span);
  vec3 root = vec3(lone ? 0.0 : mix(0.03, 0.09, open), 0.235 - 0.025 * pair, 0.03 - 0.07 * pair);
  float wide = 0.52 * size;
  vec3 p = root + span * u * 1.32 * size + lead * ((0.5 - v) * wide + wide * 0.44 * (1.0 - open) * smoothstep(0.0, 0.6, u)) + up * (sin(v * 3.1416) * mix(0.09, 0.05, open) * u + u * u * 0.10 * open);
  p.x *= side; up.x *= side;
  // Asleep, they lie over the house like a coat pulled up.
  p.yz += vec2(0.17, -0.40) * hang.z;
  vW = at.xyz + turn(q, p) * at.w; vN = turn(q, up);
  vLamp = lampAt(at, q, hang);
  vUv2 = vec2(u, v); vCell = lone || pair > 0.5 ? 1.0 : 0.0; vTint = tint;
  vLook = vec4(ghost < 0.5 ? 1.0 : ghost < 1.5 ? 0.40 : 0.20, hang.w, at.w, open);
  gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0);
}`,
    fragmentShader: `${GLSL_WORLD}${LANTERN}
uniform sampler2D uWing;
varying vec3 vW, vN, vLamp; varying vec2 vUv2; varying vec4 vTint, vLook; varying float vCell;
void main() {
  vec4 t = texture2D(uWing, vec2(vUv2.x, (clamp(vUv2.y, 0.01, 0.99) + vCell) * 0.5));
  float a = smoothstep(0.42, 0.62, t.b);
  if (a < 0.02) discard;
  vec3 n = normalize(vN), v = normalize(cameraPosition - vW);
  float ndv = min(abs(dot(n, v)), 1.0), live = vTint.w;
  // Dragonfly glass: the colour slides as the wing turns.
  vec3 slide = 0.5 + 0.5 * cos(6.2832 * (vec3(0.0, 0.33, 0.67) + ndv * 0.9 + vUv2.x * 0.5 + t.g * 0.6));
  vec3 paper = vec3(0.62, 0.36, 0.15), own = mix(vTint.rgb, slide * (0.4 + 0.6 * vTint.rgb), 0.38);
  vec3 pane = mix(paper, own, live) * (0.5 + 1.1 * t.g), rib = mix(vec3(0.20, 0.10, 0.045), vTint.rgb * 0.85 + 0.12, live);
  vec3 sky = mix(uSkyLow * 0.18 + uFogCol * 0.2, uSkyTop * 0.4 + uSkyMid * 0.3, n.y * 0.5 + 0.5);
  float through = pow(max(dot(-v, uSunDir), 0.0), 3.0);
  vec3 base = mix(pane, rib, t.r);
  vec3 c = base * (uSunCol * (0.14 + 0.18 * abs(dot(n, uSunDir)) + through * 0.5) + sky * 1.15 + lampLight(vW, n * sign(dot(n, v))));
  // Lit from below by the lantern, like a paper shade.
  float r = distance(vLamp, vW) / vLook.z, power = 0.62 + 0.42 * uLampPower;
  c += mix(pane * 1.25, rib * 0.45, t.r) * lanternCore(vTint) * vLook.y * power * mix(1.15, 0.5, live) / (0.3 + 1.9 * r * r);
  c += vTint.rgb * live * power * (t.r * 0.5 + 0.16) * (0.75 + 0.35 * vUv2.x);
  // An eye near the tip, only on open wings.
  float eye = length((vUv2 - vec2(0.77, 0.44)) * vec2(2.4, 1.0));
  c += (vTint.rgb * 0.5 + 0.5) * live * vLook.w * power * (smoothstep(0.045, 0.02, abs(eye - 0.14)) * 0.7 + smoothstep(0.075, 0.03, eye) * 1.5);
  c += uRimCol * pow(1.0 - ndv, 3.0) * 0.25;
  a *= mix(mix(0.78, 0.58, live) + 0.14 * t.g, 0.95, t.r) * vLook.x;
  gl_FragColor = vec4(air(c, vW, cameraPosition) * a, a);
}`,
  });
}

function glintMaterial(uniforms: Record<string, IUniform>): ShaderMaterial {
  return new ShaderMaterial({
    uniforms, defines: { LAMPS: quality.lamps }, side: DoubleSide, transparent: true, depthWrite: false, blending: AdditiveBlending,
    vertexShader: `${POSE}
attribute float aWhat;
varying vec2 vQ; varying float vK, vHalo, vFar; varying vec4 vTint;
void main() {
  vec4 at = ROW(${AT}), q = ROW(${TURN}), hang = ROW(${HANG});
  vTint = ROW(${TINT}); vHalo = 0.0;
  vec3 w; vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  if (aWhat < 0.5) {
    int i = int(position.x + 0.5);
    vec4 p = ROW(${PATH} + i);
    vec3 dir = ROW(${PATH} + max(i - 1, 0)).xyz - ROW(${PATH} + min(i + 1, ${TRAIL - 1})).xyz, side = cross(dir + vec3(0.0, 1e-5, 0.0), cameraPosition - p.xyz);
    float t = position.x / ${(TRAIL - 1).toFixed(1)};
    vQ = vec2(0.0, position.y); vK = p.w * pow(max(1.0 - t, 0.0), 1.4) * 1.25;
    w = p.xyz + side / max(length(side), 1e-6) * position.y * at.w * mix(0.30, 0.05, t);
  } else if (aWhat < 1.5) {
    vec4 p = ROW(${DUST} + int(position.z + 0.5));
    vQ = position.xy; vK = p.w * p.w * 1.5 * (0.7 + 0.3 * sin(p.w * 19.0 + position.z));
    w = p.xyz + (right * position.x + up * position.y) * at.w * 0.085 * step(0.001, p.w);
  } else {
    vHalo = 1.0; vQ = position.xy; vK = 0.42 * hang.w;
    w = lampAt(at, q, hang) + (right * position.x + up * position.y) * at.w * 2.7;
  }
  vFar = distance(cameraPosition, w);
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
}`,
    fragmentShader: `${GLSL_WORLD}${LANTERN}
varying vec2 vQ; varying float vK, vHalo, vFar; varying vec4 vTint;
void main() {
  float r = dot(vQ, vQ), edge = 1.0 - smoothstep(0.75, 1.0, r);
  float k = vHalo > 0.5 ? (0.55 * exp(-r * 4.5) + smoothstep(1.6, 6.0, vFar) * 1.6 * exp(-r * 34.0)) * edge : exp(-r * 5.0) * edge;
  vec3 c = mix(lanternEdge(vTint), lanternCore(vTint), min(k, 1.0)) * k * vK * (0.55 + 0.4 * uLampPower);
  gl_FragColor = vec4(c * exp(-pow(vFar * uFog.x, 1.35)), 1.0);
}`,
  });
}

// ---- Everyone in view, drawn together ----

class Flock {
  readonly table = new Float32Array(ROWS * COLS * 4);
  /** Who moved last frame, for noticing each other. */
  seen: Caddis[] = [];
  private here: Caddis[] = [];
  private stamp = -1;
  readonly root = new Group();
  private readonly texture
 = new DataTexture(this.table, COLS, ROWS, RGBAFormat, FloatType);
  private readonly geos: InstancedBufferGeometry[] = [];

  constructor() {
    this.texture.minFilter = this.texture.magFilter = NearestFilter;
    const uniforms: Record<string, IUniform> = { ...U, uFlock: { value: this.texture } };
    [[animal(), bodyMaterial(uniforms), 0], [wings(), wingMaterial(uniforms), 8], [glints(), glintMaterial(uniforms), 9]].forEach(([geo, mat, order]) => {
      const g = new InstancedBufferGeometry();
      g.setIndex((geo as BufferGeometry).index);
      for (const [name, a] of Object.entries((geo as BufferGeometry).attributes)) g.setAttribute(name, a);
      const mesh = new Mesh(g, mat as ShaderMaterial);
      mesh.frustumCulled = false; mesh.renderOrder = order as number; mesh.matrixAutoUpdate = false;
      this.geos.push(g); this.root.add(mesh);
    });
    // It rides inside whichever caddis moved first this frame, but its numbers are already in world metres.
    this.root.name = 'caddis-flock';
    this.root.matrixAutoUpdate = this.root.matrixWorldAutoUpdate = false;
  }

  /** A row in the table for this frame, or -1 when it is not on show or the town is full of them. */
  row(c: Caddis): number {
    if (U.uTime.value !== this.stamp) { this.stamp = U.uTime.value; this.seen = this.here; this.here = []; }
    let i = this.here.indexOf(c);
    if (i < 0) {
      if (this.here.length >= ROWS || !onShow(c.group)) return -1;
      i = this.here.push(c) - 1;
      if (i === 0 && this.root.parent !== c.group) c.group.add(this.root);
      for (const g of this.geos) g.instanceCount = this.here.length;
    }
    this.texture.needsUpdate = true;
    return i;
  }
}
function onShow(o: Group): boolean {
  for (let p: Object3D | null = o; p; p = p.parent) { if (!p.visible) return false; if ((p as Scene).isScene) return true; }
  return false;
}
let flock: Flock | null = null;
/** Shape them before the first one shows itself, so that nobody's landing waits for it. */
export function shapeCaddis(): Group { return (flock ??= new Flock()).root; }

// ---- How it behaves ----

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const ease = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);
/** Little bursts with gaps, like speech seen through a wall. */
const speech = (t: number) => (Math.sin(t * 1.7) + Math.sin(t * 2.9 + 1) > -0.6 ? Math.max(0, Math.sin(t * 11 + Math.sin(t * 3.1) * 2)) : 0);
const v1 = new Vector3(), v2 = new Vector3(), v3 = new Vector3(), qx = new Quaternion(), qy = new Quaternion(), qz = new Quaternion();
const X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1);
type Whim = 'drift' | 'house' | 'round' | 'preen' | 'loop';
interface Dance { a: Caddis; b: Caddis; from: number }
let born = 0;

export class Caddis {
  /** Add this straight to the scene. Its position is where the caddis is, so a name tag can follow it. */
  readonly group = new Group();
  /** Push this into `stage.lamps` for your own companion, and it lights what it flies past. */
  readonly lamp: Lamp = { x: 0, y: -999, z: 0, radius: 3.2, color: [1, 0.55, 0.2], phase: -1 };
  private readonly look: CaddisLook = { wings: 2, hue: 40, beat: 4, live: false };
  private readonly tint = new Color();
  private readonly at = this.group.position;
  private readonly vel = new Vector3();
  private readonly home = new Vector3();
  private readonly homeVel = new Vector3();
  private readonly want = new Vector3();
  private readonly face = new Vector3();
  private readonly gaze = new Vector3();
  private readonly belly = new Vector3();
  private readonly spot = new Vector3();
  private readonly turn = new Quaternion();
  private readonly rand: () => number;
  private readonly size: number;
  private readonly shift: number;
  private mood: CaddisMood = 'rest';
  private started = false;
  private clock = 0;
  private since = 0;
  private yaw = 0;
  private ahead = 0;
  private pitch = -0.6;
  private roll = 0;
  private flip = 0;
  private open = 0;
  private openV = 0;
  private live = 0;
  private phase = 0;
  private amp = 0;
  private hangX = -0.7;
  private hangXV = 0;
  private hangY = 0;
  private hangYV = 0;
  private tuck = 0;
  private curl = 0;
  private stand = 0;
  private glow = 1;
  private readonly head = new Vector3();
  private readonly feel = [new Vector3(), new Vector3()] as const;
  private readonly feelV = [new Vector3(), new Vector3()] as const;
  private readonly path = Array.from({ length: TRAIL }, () => ({ at: new Vector3(), k: 0 }));
  private pathTime = 0;
  private readonly dust = Array.from({ length: MOTES }, () => ({ at: new Vector3(), v: new Vector3(), life: 0 }));
  private dustNext = 0;
  private dustDue = 0;
  private readonly beading = new Float32Array(CHARMS.length * 4);
  private whim: Whim = 'drift';
  private whimEnds = 0;
  private whimFrom = 0;
  private dance: Dance | null = null;
  private readonly met = new WeakMap<Caddis, number>();

  constructor(look: CaddisLook) {
    this.rand = rng(977 + born * 131 + Math.round(look.hue));
    born++;
    this.shift = this.rand() * 40;
    this.size = 0.116 * (0.97 + this.rand() * 0.08);
    this.set(look);
    this.open = this.live = look.live ? 1 : 0;
  }

  set(look: CaddisLook): void {
    this.look.wings = Math.round(clamp(look.wings, 2, 6));
    this.look.beat = clamp(look.beat, 1, 9);
    this.look.hue = ((look.hue % 360) + 360) % 360;
    // The moment a real agent arrives behind it, the wings come open and throw sparks.
    if (look.live && !this.look.live && this.started) for (let i = 0; i < MOTES; i++) this.spark(0.7);
    this.look.live = look.live;
    this.tint.setHSL(this.look.hue / 360, 0.78, 0.6);
  }

  /** Colours for its house. Give `charms` too and each colour goes to that charm's own shape and place; without it they are plain glass beads. */
  beads(colors: string[], charms?: readonly string[]): void {
    this.beading.fill(0);
    colors.slice(0, CHARMS.length).forEach((c, i) => {
      const seat = charms ? CHARMS.indexOf(charms[i] as Charm) : i;
      if (seat >= 0) this.beading.set([...hex(c), charms ? 2 : 1], seat * 4);
    });
  }

  update(dt: number, state: CaddisState): void {
    flock ??= new Flock();
    if (!this.started || this.home.distanceToSquared(state.home) > 16 && this.at.distanceToSquared(state.home) > 100) this.arrive(state.home);
    this.homeVel.lerp(v1.subVectors(state.home, this.home).divideScalar(Math.max(dt, 0.001)).clampLength(0, 14), ease(9, dt));
    this.home.copy(state.home);
    if (state.mood !== this.mood) { this.mood = state.mood; this.since = 0; this.whim = 'drift'; this.whimEnds = 0; }
    this.clock += dt; this.since += dt;
    if (Math.hypot(this.homeVel.x, this.homeVel.z) > 0.5) this.ahead = Math.atan2(this.homeVel.x, this.homeVel.z);

    const t = this.clock + this.shift, now = U.uTime.value;
    const plan = { firm: 24, damp: 5.6, perch: false, flip: 0, pitch: 0, roll: 0, turnRate: 7, hang: -0.72, glow: 1 + 0.06 * Math.sin(t * 1.7), beat: 1, amp: 0.62, tilt: 0 };
    this.face.set(this.home.x + Math.sin(this.ahead) * 3, 0, this.home.z + Math.cos(this.ahead) * 3);
    const feelL = v2.set(0.13 * Math.sin(t * 1.1), 0.12 * Math.sin(t * 1.43 + 1), 0.05 * Math.sin(t * 2.1)).clone(), feelR = v2.set(0.13 * Math.sin(t * 1.27 + 2), 0.12 * Math.sin(t * 1.31 + 4), 0.05 * Math.sin(t * 1.9)).clone();
    let gazeSet = false;
    const watch = (p: Vector3) => { this.gaze.copy(p); gazeSet = true; };
    const beside = (x: number, y: number, z: number) => this.want.set(this.home.x + x, this.home.y + y, this.home.z + z);
    // Never quite still: three slow waves that do not line up.
    const drift = (k: number) => { this.want.x += (Math.sin(t * 0.83) * 0.05 + Math.sin(t * 2.17 + 2) * 0.018) * k; this.want.y += (Math.sin(t * 1.31 + 1) * 0.045 + Math.sin(t * 2.9) * 0.012) * k; this.want.z += (Math.sin(t * 0.71 + 3) * 0.05 + Math.cos(t * 1.93) * 0.018) * k; };
    const landOn = (p: Vector3) => {
      // Shuffle round the thing now and then, the way a fly reads a table.
      const step = Math.floor(this.since / 1.7), a = step * 2.4 + this.shift, off = step ? 0.035 : 0;
      this.want.set(p.x + Math.cos(a) * off, p.y + 0.034, p.z + Math.sin(a) * off);
      plan.perch = this.at.distanceTo(this.want) < 0.16;
      plan.firm = 34; plan.damp = 10; plan.hang = plan.perch ? 0.07 : -0.6;
      this.face.set(this.at.x + Math.sin(a * 1.3), 0, this.at.z + Math.cos(a * 1.3));
      plan.turnRate = 3.5;
    };
    // A point down by somebody's feet is the bottom of a thing, or a beaver. It goes round that at a polite height and never lands inside it.
    const look = state.look, far = look ? look.distanceTo(this.home) : 0, low = !!look && look.y < this.home.y - 1.2;

    if (this.mood !== 'rest') this.dance = null;
    if (this.mood === 'rest') {
      this.partner(now);
      if (this.dance) {
        const d = this.dance, s = now - d.from, turnAt = s * 3.3 + (d.a === this ? 0 : Math.PI), other = d.a === this ? d.b : d.a, r = 0.16 + 0.1 * Math.cos(s * 1.4);
        this.want.addVectors(d.a.home, d.b.home).multiplyScalar(0.5);
        this.want.x += Math.cos(turnAt) * r; this.want.z += Math.sin(turnAt) * r; this.want.y += 0.12 + 0.09 * s + 0.05 * Math.sin(turnAt * 2);
        plan.firm = 60; plan.damp = 9; plan.glow = 1.35; plan.turnRate = 12;
        this.face.copy(other.at); watch(other.at);
        if (s > 4.4 || d.a.home.distanceTo(d.b.home) > 3.4) { this.dance = null; }
      } else this.idle(t, plan, feelL, feelR, beside, drift);
    } else if (this.mood === 'curious') {
      if (look) {
        watch(look);
        if (low && far < 7) { const a = t * 0.9; this.want.set(look.x + Math.cos(a) * 0.42, look.y + 1 + 0.05 * Math.sin(t * 2.1), look.z + Math.sin(a) * 0.42); this.face.copy(look); }
        else if (far < 7 && this.since > 0.75) landOn(look);
        else { v1.subVectors(look, this.home); this.want.copy(this.home).addScaledVector(v1.normalize(), Math.min(0.55, far * 0.4)); drift(0.6); this.face.copy(look); plan.hang = -0.95; }
      } else { beside(0, 0.08, 0); drift(1.4); this.face.set(this.home.x + Math.sin(this.ahead + 1.1 * Math.sin(t * 0.9)) * 3, 0, this.home.z + Math.cos(this.ahead + 1.1 * Math.sin(t * 0.9)) * 3); }
      plan.tilt = 0.45 * Math.sign(Math.sin(t * 2.3)); plan.glow = 1.18;
      for (const f of [feelL, feelR]) { f.y -= 0.3; f.z += 0.3; }
      feelL.y += 0.13 * Math.sin(t * 13); feelR.y -= 0.13 * Math.sin(t * 13);
    } else if (this.mood === 'lead') {
      // Go on ahead, look back, hop on the spot until you follow.
      const to = v1.subVectors(look ?? this.face, this.home), gap = Math.min(look ? far : 1.6, 2.3), waiting = (t * 0.42) % 1 > 0.62;
      this.want.copy(this.home).addScaledVector(to.normalize(), gap);
      this.want.y = Math.max(this.want.y, this.home.y - 0.35) + 0.12 + (waiting ? 0.09 * Math.abs(Math.sin(t * 7)) : 0.04 * Math.sin(t * 3));
      if (look && far < 1.8) { this.want.set(look.x + 0.2 * Math.cos(t * 2.4), look.y + 0.3 + 0.04 * Math.sin(t * 5), look.z + 0.2 * Math.sin(t * 2.4)); plan.turnRate = 9; }
      this.face.copy(waiting ? this.home : (look ?? this.face)); watch(waiting ? this.home : (look ?? this.face));
      plan.firm = 30; plan.damp = 6.6; plan.glow = 1.15 + 0.65 * Math.max(0, Math.sin(t * 5.2)) ** 3;
      for (const f of [feelL, feelR]) { f.y -= 0.15; f.z += 0.35; }
    } else if (this.mood === 'think') {
      // It holds its house up in front of itself and consults it.
      if (look && far < 7 && !low) { this.want.set(look.x, look.y + 0.3, look.z); this.face.copy(this.home); } else { beside(0, 0.05, 0); this.face.set(this.home.x + Math.sin(this.ahead + 0.8) * 3, 0, this.home.z + Math.cos(this.ahead + 0.8) * 3); }
      drift(0.45); plan.hang = -2.05 + 0.16 * Math.sin(t * 1.2); plan.pitch = 0.16;
      const wheel = t * 2.7;
      feelL.set(-0.1 + Math.cos(wheel) * 0.34, Math.sin(wheel) * 0.32, 0); feelR.set(0.1 - Math.cos(wheel + 1.9) * 0.34, Math.sin(wheel + 1.9) * 0.32, 0);
      const s = (t * 0.55) % 1; plan.glow = 0.62 + 0.75 * (s < 0.7 ? (s / 0.7) ** 2 : 1 - (s - 0.7) / 0.3);
      watch(this.belly); plan.beat = 0.7;
    } else if (this.mood === 'talk') {
      const say = speech(t);
      if (look && far < 7 && !low) { landOn(look); plan.perch = false; this.want.y += 0.16; plan.hang = -0.7; } else { beside(Math.sin(this.ahead) * 0.3, 0.06, Math.cos(this.ahead) * 0.3); drift(0.5); }
      const aside = look && !low && (t * 0.36) % 1 > 0.6;
      this.face.copy(aside ? look : this.home); watch(aside ? look : this.home);
      this.want.y += 0.03 * say; plan.glow = 0.8 + 0.75 * say; plan.tilt = 0.18 * Math.sin(t * 1.9); plan.turnRate = 6;
      feelL.y += 0.3 * say; feelR.y += 0.3 * speech(t + 0.09); feelL.x -= 0.15 * say; feelR.x += 0.15 * say;
    } else if (this.mood === 'glad') {
      const s = this.since % 2.1, a = Math.min(1, s / 0.95) * TAU, r = 0.21;
      const ease1 = a - Math.sin(a) * 0.35;
      beside(Math.sin(this.ahead) * Math.sin(ease1) * r, 0.04 + (1 - Math.cos(ease1)) * r, Math.cos(this.ahead) * Math.sin(ease1) * r);
      if (s < 0.95) { plan.flip = -ease1; plan.firm = 170; plan.damp = 21; } else { this.want.y += 0.07 * Math.abs(Math.sin((s - 0.95) * 11)); plan.roll = 0.34 * Math.sin((s - 0.95) * 19); plan.firm = 90; plan.damp = 13; }
      plan.glow = 1.6 + 0.3 * Math.sin(t * 14); plan.beat = 1.5; plan.amp = 0.8;
      const shake = 0.12 * Math.sin(t * 24);
      feelL.set(-0.36, 0.1 + shake, -0.1); feelR.set(0.36, 0.1 - shake, -0.1);
    } else {
      // Backed into its house with the wings pulled over, hung in the air like a lantern somebody forgot.
      if (look && far < 7 && !low) { this.want.set(look.x, look.y + 0.034, look.z); plan.perch = this.at.distanceTo(this.want) < 0.16; plan.firm = 34; plan.damp = 10; } else { beside(0, -0.05 + 0.022 * Math.sin(t * 1.35), 0); plan.damp = 8; }
      plan.hang = plan.perch ? 0.07 : 0; plan.glow = 0.3 + 0.2 * (0.5 + 0.5 * Math.sin(t * 1.35)) ** 2; plan.amp = 0; plan.turnRate = 1.2;
      this.face.set(this.at.x + Math.sin(this.yaw), 0, this.at.z + Math.cos(this.yaw));
    }

    this.move(dt, plan.firm, plan.damp);
    this.pose(dt, t, plan, feelL, feelR, gazeSet);
    this.shed(dt);
    this.write(flock.row(this));
  }

  /** What it does with itself when nobody needs it. */
  private idle(t: number, plan: { pitch: number; hang: number; flip: number; firm: number; damp: number; turnRate: number; glow: number; roll: number; tilt: number }, feelL: Vector3, feelR: Vector3, beside: (x: number, y: number, z: number) => Vector3, drift: (k: number) => void): void {
    const busy = this.homeVel.length() > 1.3;
    if (busy && this.whim !== 'drift') { this.whim = 'drift'; this.whimEnds = this.clock + 1.5; }
    if (this.clock > this.whimEnds) {
      const r = this.rand();
      this.whim = busy || this.clock < 2 || r < 0.5 ? 'drift' : r < 0.68 ? 'house' : r < 0.82 ? 'round' : r < 0.94 ? 'preen' : 'loop';
      this.whimFrom = this.clock;
      this.whimEnds = this.clock + { drift: 1.4 + this.rand() * 3, house: 3.4, round: 2.6, preen: 3, loop: 1 }[this.whim];
      const a = this.rand() * TAU, d = 0.04 + this.rand() * 0.12;
      this.spot.set(Math.cos(a) * d, (this.rand() - 0.35) * 0.16, Math.sin(a) * d);
    }
    const s = this.clock - this.whimFrom;
    beside(this.spot.x, this.spot.y, this.spot.z);
    drift(1);
    // A new idea starts with a dart, then it hangs there as if it had always been there.
    if (this.whim === 'drift' && s < 0.35 && !busy) { plan.firm = 95; plan.damp = 13; }
    if (this.whim === 'house') { plan.hang = -2.0; plan.pitch = 0.15; plan.tilt = 0.25 * Math.sin(s * 2.2); feelL.y -= 0.2; feelR.y -= 0.2; this.gaze.copy(this.belly); }
    if (this.whim === 'round') { const a = this.ahead + Math.PI * 0.8 * Math.sin((s / 2.6) * TAU); this.face.set(this.at.x + Math.sin(a), 0, this.at.z + Math.cos(a)); plan.turnRate = 9; }
    if (this.whim === 'preen') { const f = s < 1.5 ? feelL : feelR, pull = Math.sin(((s % 1.5) / 1.5) * Math.PI); f.set(f.x * (1 - pull) + (s < 1.5 ? 0.5 : -0.5) * pull, -1.0 * pull, -0.75 * pull); plan.tilt = (s < 1.5 ? -0.3 : 0.3) * pull; }
    if (this.whim === 'loop') { const a = Math.min(1, s / 0.95) * TAU; beside(Math.sin(this.ahead) * Math.sin(a) * 0.17, (1 - Math.cos(a)) * 0.17, Math.cos(this.ahead) * Math.sin(a) * 0.17); plan.flip = -a; plan.firm = 170; plan.damp = 21; plan.glow = 1.3; }
    plan.roll += 0.05 * Math.sin(t * 1.1);
  }

  /** Two of them that drift close go round each other once, then remember they have met. */
  private partner(now: number): void {
    if (this.dance) { if (this.dance.a.dance !== this.dance || this.dance.b.dance !== this.dance) this.dance = null; return; }
    for (const o of flock!.seen) {
      if (o === this || o.dance || o.mood !== 'rest' || o.home.distanceToSquared(this.home) > 4.8 || Math.max(this.homeVel.length(), o.homeVel.length()) > 1 || (this.met.get(o) ?? -1) > now) continue;
      this.met.set(o, now + 45); o.met.set(this, now + 45);
      this.dance = o.dance = { a: this, b: o, from: now };
      return;
    }
  }

  private arrive(home: Vector3): void {
    // Somebody may have set it down somewhere on purpose before its first flight, such as on its perch.
    if (this.started || this.at.lengthSq() < 1e-6) this.at.copy(home).y += 0.45;
    this.home.copy(home);
    this.vel.set(0, 0, 0); this.homeVel.set(0, 0, 0);
    for (const p of this.path) { p.at.copy(this.at); p.k = 0; }
    this.started = true;
  }

  private move(dt: number, firm: number, damp: number): void {
    const a = v3.subVectors(this.want, this.at).multiplyScalar(firm);
    a.addScaledVector(v1.copy(this.vel).addScaledVector(this.homeVel, -0.8), -damp).clampLength(0, 90);
    this.vel.addScaledVector(a, dt).clampLength(0, 7 + this.homeVel.length());
    this.at.addScaledVector(this.vel, dt);
    // v3 still holds the push. In its own frame, that is what swings the house and lays the feelers back.
    const c = Math.cos(this.yaw), s = Math.sin(this.yaw), side = v3.x * c - v3.z * s, fore = v3.x * s + v3.z * c;
    v3.set(side, 0, fore);
  }

  private pose(dt: number, t: number, plan: { perch: boolean; flip: number; pitch: number; roll: number; turnRate: number; hang: number; glow: number; beat: number; amp: number; tilt: number }, feelL: Vector3, feelR: Vector3, gazeSet: boolean): void {
    const side = clamp(v3.x, -26, 26), fore = clamp(v3.z, -26, 26), asleep = this.mood === 'sleep', { look } = this;
    const dx = this.face.x - this.at.x, dz = this.face.z - this.at.z;
    if (dx * dx + dz * dz > 0.004) this.yaw += wrap(Math.atan2(dx, dz) - this.yaw) * ease(plan.turnRate, dt);
    const speed = this.vel.length(), along = this.vel.x * Math.sin(this.yaw) + this.vel.z * Math.cos(this.yaw);
    this.stand += ((plan.perch ? 1 : 0) - this.stand) * ease(12, dt);
    this.tuck += ((asleep ? 1 : 0) - this.tuck) * ease(3, dt);
    this.curl += ((asleep ? 1 : 0) - this.curl) * ease(3.4, dt);
    const upright = asleep && !plan.perch ? -1.42 : plan.perch ? -0.06 : -0.62 + clamp(along * 0.14, -0.3, 0.62) + plan.pitch;
    this.pitch += (upright - this.pitch) * ease(8, dt);
    this.roll += (clamp(-side * 0.022, -0.5, 0.5) * (plan.perch ? 0.2 : 1) + plan.roll - this.roll) * ease(plan.roll ? 26 : 8, dt);
    this.flip = plan.flip;
    this.turn.copy(qy.setFromAxisAngle(Y, this.yaw)).multiply(qx.setFromAxisAngle(X, this.pitch + this.flip)).multiply(qz.setFromAxisAngle(Z, this.roll));

    // The house swings like the weight it is.
    this.hangXV += ((plan.hang + clamp(fore * 0.026, -0.5, 0.5) - this.hangX) * 95 - this.hangXV * 8.5) * dt; this.hangX += this.hangXV * dt;
    this.hangYV += ((clamp(side * 0.03, -0.5, 0.5) - this.hangY) * 95 - this.hangYV * 7) * dt; this.hangY += this.hangYV * dt;
    this.belly.set(0, -0.02, -0.3).applyAxisAngle(Y, this.hangY).applyAxisAngle(X, this.hangX).add(v1.set(0, -0.04, -0.2)).multiplyScalar(this.size).applyQuaternion(this.turn).add(this.at);

    // Open wings are a promise that somebody is there, so a scripted one never opens them.
    const wide = !look.live || asleep ? 0 : plan.perch ? 0.52 + 0.4 * Math.sin(t * 1.5) : 1;
    this.openV += ((wide - this.open) * 70 - this.openV * 9.5) * dt; this.open = clamp(this.open + this.openV * dt, 0, 1.12);
    this.live += ((look.live ? 1 : 0) - this.live) * ease(4, dt);
    const amp = look.live ? (plan.perch ? 0.07 : plan.amp) : asleep || plan.perch ? 0 : 0.035 + Math.min(0.09, speed * 0.02);
    this.amp += (amp - this.amp) * ease(9, dt);
    this.phase += dt * TAU * (look.live ? (1.1 + look.beat * 0.82) * plan.beat * (1 + Math.min(0.5, speed * 0.08)) : 9);

    // Head and feelers work in the body's own frame.
    const back = qx.copy(this.turn).invert();
    if (gazeSet || this.whim === 'house' && this.mood === 'rest') v1.subVectors(this.gaze, this.at); else v1.set(this.face.x - this.at.x, Math.sin(t * 0.7) * 0.3, this.face.z - this.at.z);
    v1.applyQuaternion(back);
    const hy = clamp(Math.atan2(v1.x, Math.max(v1.z, 0.001)), -0.95, 0.95), hp = clamp(-Math.atan2(v1.y, Math.hypot(v1.x, v1.z)), -0.75, 0.95), k = ease(plan.tilt ? 13 : 9, dt), still = asleep ? 0 : 1;
    this.head.x += (hy * still - this.head.x) * k; this.head.y += (hp * still - this.head.y) * k; this.head.z += (plan.tilt * still - this.head.z) * k;
    const drag = v1.copy(this.vel).applyQuaternion(back).multiplyScalar(-0.13).clampLength(0, 0.62);
    [feelL, feelR].forEach((f, i) => { const s = this.feel[i]!, v = this.feelV[i]!; v.addScaledVector(v2.copy(f).add(drag).sub(s), 130 * dt).multiplyScalar(Math.exp(-8 * dt)); s.addScaledVector(v, dt); });

    this.glow += (plan.glow - this.glow) * ease(12, dt);
    const lamp = this.lamp, power = 1.05 * this.glow, mine = this.live * 0.3;
    lamp.x = this.belly.x; lamp.y = this.belly.y; lamp.z = this.belly.z;
    lamp.color[0] = power * (1 - mine + this.tint.r * mine); lamp.color[1] = power * (0.54 * (1 - mine) + this.tint.g * mine); lamp.color[2] = power * (0.18 * (1 - mine) + this.tint.b * mine);
  }

  private spark(push: number): void {
    const d = this.dust[this.dustNext]!;
    this.dustNext = (this.dustNext + 1) % MOTES;
    d.at.copy(this.belly); d.life = 1;
    d.v.copy(this.vel).multiplyScalar(0.25).add(v1.set(this.rand() - 0.5, this.rand() - 0.2, this.rand() - 0.5).multiplyScalar(push));
  }

  /** Leave some light behind when it hurries. */
  private shed(dt: number): void {
    const speed = this.vel.length(), k = clamp((speed - 0.45) / 1.8);
    this.pathTime += dt;
    if (this.pathTime > 1 / 36) { this.pathTime %= 1 / 36; const last = this.path.pop()!; last.at.copy(this.belly); last.k = k; this.path.unshift(last); }
    this.path[0]!.at.copy(this.belly); this.path[0]!.k = k;
    this.dustDue += dt * (this.mood === 'glad' ? 8 : speed > 1.3 ? 4 : 0.25);
    if (this.dustDue > 1) { this.dustDue = 0; if (this.mood !== 'sleep') this.spark(this.mood === 'glad' ? 0.8 : 0.22); }
    for (const d of this.dust) { if (d.life <= 0) continue; d.life = Math.max(0, d.life - dt * 0.85); d.v.multiplyScalar(Math.exp(-1.8 * dt)).y -= 0.3 * dt; d.at.addScaledVector(d.v, dt); }
  }

  private write(row: number): void {
    if (row < 0) return;
    const T = flock!.table, base = row * COLS * 4, put = (col: number, x: number, y: number, z: number, w: number) => { const o = base + col * 4; T[o] = x; T[o + 1] = y; T[o + 2] = z; T[o + 3] = w; };
    const { at, turn, head, feel } = this;
    put(AT, at.x, at.y, at.z, this.size);
    put(TURN, turn.x, turn.y, turn.z, turn.w);
    put(WING, this.open, this.phase % (TAU * 100), this.amp, this.look.wings);
    put(TINT, this.tint.r, this.tint.g, this.tint.b, this.live);
    put(HANG, this.hangX, this.hangY, this.tuck, this.glow);
    put(HEAD, head.x, head.y, head.z, this.curl);
    put(FEEL, feel[0].x, feel[0].y, feel[0].z, this.stand);
    put(FEEL + 1, feel[1].x, feel[1].y, feel[1].z, 0);
    T.set(this.beading, base + BEAD * 4);
    this.path.forEach((p, i) => put(PATH + i, p.at.x, p.at.y, p.at.z, p.k));
    this.dust.forEach((d, i) => put(DUST + i, d.at.x, d.at.y, d.at.z, d.life));
  }
}
