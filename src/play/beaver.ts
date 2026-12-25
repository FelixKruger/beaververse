// The hero. One smooth skinned body sculpted in code, painted per vertex, and moved by hand-written poses.
// Model space: feet at the origin, facing +z, its left is +x.
import { Bone as Joint, BufferAttribute, BufferGeometry, Color, Group, Matrix4, Mesh, MeshLambertMaterial, Object3D, Quaternion, Skeleton, SkinnedMesh, Sphere, Vector3 } from 'three';
import { hex, Kit } from '../engine/kit.ts';
import { clamp, fbm, lerp, noise3, rng, smoothstep } from '../engine/noise.ts';
import { Kind, makePaint, paint } from '../engine/paint.ts';
import { tier } from '../engine/quality.ts';
import { addWeights, ball, blend, egg, limb, meshSdf, smax, smin } from '../engine/sdf.ts';
import type { Bone, Sdf, V3 } from '../engine/sdf.ts';
import type { Mode } from '../../shared/protocol.ts';

export interface BeaverLook { fur: number; scarf: string; wooden?: boolean; /** A coat nobody can pick. */ coat?: Omit<Fur, 'name'> }
export interface Fur { name: string; coat: string; dark: string; belly: string }
export const FURS: readonly Fur[] = [
  { name: 'Chestnut', coat: '#875a3f', dark: '#4c3024', belly: '#d6bd98' },
  { name: 'Hazel', coat: '#a07a52', dark: '#5f452f', belly: '#e2d2b2' },
  { name: 'Russet', coat: '#a4532f', dark: '#5c2a1b', belly: '#e6c8a2' },
  { name: 'Bramble', coat: '#5d4336', dark: '#30231f', belly: '#b99f80' },
  { name: 'Barley', coat: '#bf9d6e', dark: '#7d6142', belly: '#eee2c6' },
  { name: 'Driftwood', coat: '#92806c', dark: '#5b4c42', belly: '#dccfb8' },
  { name: 'Slate', coat: '#6c6a70', dark: '#3b3a43', belly: '#c6c0b8' },
  { name: 'Birch', coat: '#dccbae', dark: '#a48c6c', belly: '#fbf2de' },
];

export interface Pose {
  mode: Mode;
  /** Metres a second along the ground. */
  speed: number;
  vy: number;
  /** 0 to 1 while rearing for a slap. Up to 1.4 is over-rearing and wobbling. */
  charge: number;
  /** -1 to 1. Positive leans to the beaver's own right (-x), like a stick pushed right. A positive `turn` goes left. */
  lean: number;
  turn: number;
  wet: number;
  digging?: boolean;
  /** World point the head turns to. */
  look?: Vector3 | null;
  /** Somersault in radians about the middle of the body. Positive tips forward. Leave it out and a long flail turns its own. */
  flip?: number;
  shake?: number;
  /** World point the right paw reaches for, while leaning or fishing. */
  paw?: Vector3 | null;
  /** For the big one with its paw held out: what the small one is doing. */
  does?: { wave: number; gasp: number };
  /** A breath: up to 1 is cheeks filling, below 0 is letting it go. */
  breath?: number;
}

/** Where the world has to meet the body, in model space. */
export const FIT = {
  /** While swimming, the water surface is this far above the origin. */
  waterline: 0.62,
  /** While riding, a log runs along z under the beaver: centre height and radius. The beaver brings its own. */
  saddle: { y: 0.13, radius: 0.15 },
  /** While holding, the log runs along x here. Full strain pushes it `give` further away. */
  brace: { y: 0.5, z: 0.56, radius: 0.143, give: [0.035, 0.2] },
  /** Radius of a log being chewed or carried. */
  log: 0.2,
  /** While shoving, the paws push flat against something this far ahead. */
  shove: 0.47,
} as const;

const TAU = Math.PI * 2, RAD = Math.PI / 180;
const X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1);

// ---------------------------------------------------------------- skeleton

type Side = 'L' | 'R';
const SIDES = [['L', 1], ['R', -1]] as const;
/** The arms are sculpted held out, clear of the hips, so nothing webs together when they lift. */
const ARM = { shoulder: [0.158, 0.602, -0.005], elbow: [0.302, 0.533, -0.014], wrist: [0.432, 0.478, 0.012] } as const;
const LEG = { hip: [0.13, 0.235, 0.015], knee: [0.168, 0.15, 0.065], ankle: [0.165, 0.062, -0.012], ball: [0.176, 0.03, 0.085] } as const;
const EYE: V3 = [0.111, 0.909, 0.155];
const EYE_OUT = new Vector3(0.44, 0.1, 0.89).normalize();
const TAIL = { root: [0, 0.232, -0.235] as V3, up: 0.262, length: 0.62, parts: 4 } as const;
const KNOT: V3 = [-0.148, 0.692, -0.172];
const SCARF_DIR = new Vector3(-0.2, -0.93, -0.32).normalize();
const SCARF_LINK = 0.125;

/** The palm in rest pose: fingers point along F, the palm looks along N, the thumb sticks out along S. */
const palmFrame = (x: number) => {
  const F = new Vector3(0.92 * x, -0.385, 0.1).normalize(), N = new Vector3(-0.38 * x, -0.92, 0.02);
  N.addScaledVector(F, -N.dot(F)).normalize();
  return { F, N, S: new Vector3().crossVectors(F, N).multiplyScalar(-x) };
};
const PALM = { L: palmFrame(1), R: palmFrame(-1) };
/** Paws are drawn a little larger than life, because everybody looks at them. */
const PAW = 1.16;
const onPalm = (side: Side, x: number, along: number, out: number): V3 => { const { F, S } = PALM[side], w = ARM.wrist, f = along * PAW, s = out * PAW; return [w[0] * x + F.x * f + S.x * s, w[1] + F.y * f + S.y * s, w[2] + F.z * f + S.z * s]; };

const JOINTS: { name: string; parent: string | null; at: V3 }[] = [
  { name: 'root', parent: null, at: [0, 0.5, 0] },
  { name: 'hips', parent: 'root', at: [0, 0.3, -0.02] },
  { name: 'spine', parent: 'hips', at: [0, 0.43, -0.015] },
  { name: 'chest', parent: 'spine', at: [0, 0.565, -0.01] },
  { name: 'neck', parent: 'chest', at: [0, 0.695, -0.005] },
  { name: 'head', parent: 'neck', at: [0, 0.76, 0] },
  { name: 'snout', parent: 'head', at: [0, 0.86, 0.17] },
  { name: 'jaw', parent: 'head', at: [0, 0.825, 0.1] },
];
for (const [s, x] of SIDES) {
  const m = (p: readonly number[]): V3 => [p[0]! * x, p[1]!, p[2]!];
  JOINTS.push(
    { name: `ear${s}`, parent: 'head', at: [0.168 * x, 1.0, -0.035] },
    { name: `eye${s}`, parent: 'head', at: m(EYE) },
    { name: `lid${s}`, parent: `eye${s}`, at: m(EYE) },
    { name: `brow${s}`, parent: 'head', at: [0.098 * x, 0.972, 0.17] },
    { name: `arm${s}`, parent: 'chest', at: m(ARM.shoulder) },
    { name: `fore${s}`, parent: `arm${s}`, at: m(ARM.elbow) },
    { name: `hand${s}`, parent: `fore${s}`, at: m(ARM.wrist) },
    { name: `finger${s}`, parent: `hand${s}`, at: onPalm(s, x, 0.062, 0) },
    { name: `tip${s}`, parent: `finger${s}`, at: onPalm(s, x, 0.09, 0) },
    { name: `thumb${s}`, parent: `hand${s}`, at: onPalm(s, x, 0.022, 0.034) },
    { name: `thigh${s}`, parent: 'hips', at: m(LEG.hip) },
    { name: `shin${s}`, parent: `thigh${s}`, at: m(LEG.knee) },
    { name: `foot${s}`, parent: `shin${s}`, at: m(LEG.ankle) },
    { name: `toes${s}`, parent: `foot${s}`, at: m(LEG.ball) },
  );
}
const tailPoint = (t: number): V3 => [0, TAIL.root[1] + Math.sin(TAIL.up) * TAIL.length * t, TAIL.root[2] - Math.cos(TAIL.up) * TAIL.length * t];
for (let i = 0; i < TAIL.parts; i++) JOINTS.push({ name: `tail${i}`, parent: i ? `tail${i - 1}` : 'hips', at: tailPoint(i / TAIL.parts) });
for (let i = 0; i < 3; i++) JOINTS.push({ name: `scarf${i}`, parent: i ? `scarf${i - 1}` : 'chest', at: [KNOT[0] + SCARF_DIR.x * SCARF_LINK * i, KNOT[1] + SCARF_DIR.y * SCARF_LINK * i, KNOT[2] + SCARF_DIR.z * SCARF_LINK * i] });

const J = new Map(JOINTS.map((j, i) => [j.name, i]));
const joint = (name: string): number => J.get(name)!;
const at = (name: string): Vector3 => new Vector3(...JOINTS[joint(name)]!.at);

// ---------------------------------------------------------------- sculpture (pure: no DOM, bake at will)

export type Detail = 'low' | 'high';
/** Kinds only this creature has. The body shader below knows them; the rest go to the shared paint. */
const OWN = { eye: 12, scale: 13, scarf: 14 } as const;
/** Up to four bones and weights: b0, w0, b1, w1, ... */
type Bind = number[];
type Weigh = (p: V3) => Bind;

const mirror = (p: readonly number[], x: number): V3 => [p[0]! * x, p[1]!, p[2]!];

const torso: Sdf = blend(0.15,
  egg(0, 0.312, -0.012, 0.298, 0.222, 0.262),
  egg(0, 0.5, -0.012, 0.214, 0.21, 0.19),
  egg(0, 0.655, -0.004, 0.156, 0.1, 0.145));
const legs: Sdf = (() => {
  const parts: Sdf[] = [];
  for (const [, x] of SIDES) parts.push(egg(0.162 * x, 0.212, 0.02, 0.134, 0.135, 0.156), limb(mirror(LEG.knee, x), mirror([0.166, 0.078, -0.012], x), 0.085, 0.056));
  return blend(0.07, ...parts);
})();
const arms: Sdf = (() => {
  const parts: Sdf[] = [];
  for (const [s, x] of SIDES) parts.push(limb(mirror(ARM.shoulder, x), mirror(ARM.elbow, x), 0.086, 0.068), limb(mirror(ARM.elbow, x), onPalm(s, x, -0.01, 0), 0.066, 0.042));
  return blend(0.05, ...parts);
})();
const tailRoot = limb([0, 0.25, -0.14], tailPoint(0.09), 0.115, 0.05);
const neckStub = limb([0, 0.62, -0.004], [0, 0.82, 0], 0.145, 0.165);

const body: Sdf = (x, y, z) => smin(smin(smin(smin(torso(x, y, z), legs(x, y, z), 0.09), arms(x, y, z), 0.075), tailRoot(x, y, z), 0.07), neckStub(x, y, z), 0.09);

/** Muzzle, cheek pads and chin, before the smile is cut into them. */
const mouthless: Sdf = blend(0.028, egg(0, 0.855, 0.178, 0.1, 0.07, 0.085), ball(0.043, 0.846, 0.238, 0.053), ball(-0.043, 0.846, 0.238, 0.053), egg(0, 0.782, 0.19, 0.062, 0.03, 0.062));
const skull: Sdf = (() => {
  const base = blend(0.1, egg(0, 0.925, -0.012, 0.222, 0.188, 0.205), egg(0.118, 0.838, 0.03, 0.124, 0.098, 0.125), egg(-0.118, 0.838, 0.03, 0.124, 0.098, 0.125));
  const bridge = limb([0, 0.93, 0.15], [0, 0.893, 0.245], 0.058, 0.04);
  // An open little smile: the corners turn up into the cheeks.
  const mouth = blend(0.014, egg(0, 0.8, 0.238, 0.034, 0.0125, 0.05), limb([0.03, 0.8, 0.245], [0.066, 0.833, 0.2], 0.0085, 0.006), limb([-0.03, 0.8, 0.245], [-0.066, 0.833, 0.2], 0.0085, 0.006));
  const cleft = limb([0, 0.81, 0.3], [0, 0.866, 0.303], 0.007, 0.004);
  const sockets = [1, -1].map((x) => ball(EYE[0] * x, EYE[1], EYE[2], 0.0485));
  return (x, y, z) => {
    let d = smin(base(x, y, z), smin(mouthless(x, y, z), bridge(x, y, z), 0.05), 0.055);
    d = smax(d, -mouth(x, y, z), 0.012);
    d = smax(d, -cleft(x, y, z), 0.012);
    for (const s of sockets) d = smax(d, -s(x, y, z), 0.016);
    return d;
  };
})();
const upper: Sdf = (x, y, z) => smin(skull(x, y, z), body(x, y, z), 0.07);

const paw = (side: Side, x: number): Sdf => {
  const { F, N, S } = PALM[side], w = mirror(ARM.wrist, x);
  // Hand space: f along the fingers, s towards the thumb, n out of the palm.
  const tips = [[-0.0385, -0.42], [-0.0135, -0.14], [0.0125, 0.12], [0.0375, 0.38]] as const;
  const fingers = tips.map(([s, fan], i) => {
    const len = [0.05, 0.06, 0.06, 0.054][i]!;
    return limb([0.058, 0, s], [0.058 + len * Math.cos(fan), 0.004, s + len * Math.sin(fan)], 0.0148, 0.0136);
  });
  const palm = blend(0.02, egg(0.034, 0.001, 0, 0.05, 0.025, 0.046), egg(0.052, 0.012, 0, 0.026, 0.017, 0.038));
  const thumb = limb([0.02, 0.004, 0.034], [0.054, 0.012, 0.066], 0.0165, 0.0142);
  const cuff = limb([-0.08, 0, 0], [0.012, 0, 0], 0.05, 0.036);
  const hand: Sdf = (f, n, s) => {
    let d = smin(palm(f, n, s), cuff(f, n, s), 0.03);
    let g = fingers[0]!(f, n, s);
    for (let i = 1; i < 4; i++) g = Math.min(g, fingers[i]!(f, n, s));
    d = smin(d, g, 0.012);
    return smin(d, thumb(f, n, s), 0.016);
  };
  return (px, py, pz) => {
    const a = px - w[0], b = py - w[1], c = pz - w[2];
    return hand((a * F.x + b * F.y + c * F.z) / PAW, (a * N.x + b * N.y + c * N.z) / PAW, (a * S.x + b * S.y + c * S.z) / PAW) * PAW;
  };
};

const foot = (x: number): Sdf => {
  const cx = LEG.ankle[0] * x;
  const toes = [-2, -1, 0, 1, 2].map((i) => {
    const fan = i * 0.2 + 0.1 * x, len = 0.092 - Math.abs(i) * 0.011;
    return limb([cx + i * 0.014, 0.022, 0.052], [cx + i * 0.017 + Math.sin(fan) * len, 0.0165, 0.052 + Math.cos(fan) * len], 0.018, 0.0155);
  });
  const sole = blend(0.03, egg(cx, 0.028, -0.03, 0.046, 0.034, 0.05), egg(cx, 0.024, 0.03, 0.05, 0.026, 0.055));
  const web = egg(cx + 0.008 * x, 0.012, 0.075, 0.07, 0.0105, 0.066);
  const ankle = limb([cx, 0.14, -0.012], [cx, 0.05, -0.014], 0.064, 0.05);
  return (px, py, pz) => {
    let d = smin(sole(px, py, pz), ankle(px, py, pz), 0.04);
    let t = toes[0]!(px, py, pz);
    for (let i = 1; i < 5; i++) t = Math.min(t, toes[i]!(px, py, pz));
    d = smin(d, t, 0.016);
    return smax(smin(d, web(px, py, pz), 0.01), -py + 0.001, 0.008);
  };
};

/** Fur colour is written as a recipe: shade, cream, dark. The shader mixes the coat, so any beaver can share the shape. */
function bodyTone(x: number, y: number, z: number, _nx: number, ny: number, nz: number): V3 {
  const patch = fbm(x * 5 + 7, y * 4, z * 5, 3) - 0.5;
  const front = Math.hypot(x / 0.185, (y - 0.43) / 0.285) + patch * 0.5;
  const cream = smoothstep(1.02, 0.72, front) * smoothstep(-0.05, 0.35, nz) * smoothstep(0.02, 0.1, z);
  const arm = smoothstep(0.27, 0.42, Math.abs(x)) * smoothstep(0.36, 0.42, y);
  const spine = smoothstep(0.16, 0.0, Math.abs(x) + patch * 0.1) * smoothstep(0.1, -0.4, nz);
  const under = smoothstep(0.24, 0.07, y);
  const dark = clamp(arm * 0.95 + spine * 0.42 + under * 0.62 + patch * 0.55);
  return [1 + 0.07 * ny, cream, dark];
}
function headTone(x: number, y: number, z: number, nx: number, ny: number, nz: number): V3 {
  if (y < 0.728) return bodyTone(x, y, z, nx, ny, nz);
  const patch = fbm(x * 6 + 3, y * 6, z * 6, 3) - 0.5, ax = Math.abs(x);
  const muzzle = smoothstep(0.128, 0.088, Math.hypot(x * 0.92, (y - 0.842) * 1.12, (z - 0.24) * 0.9) + patch * 0.03);
  const cheek = smoothstep(0.135, 0.05, Math.hypot(ax - 0.125, (y - 0.815) * 1.1, (z - 0.135) * 0.8) + patch * 0.05) * 0.72;
  const spot = smoothstep(0.03, 0.012, Math.hypot(ax - 0.092, y - 0.968, (z - 0.17) * 0.5)) * 0.3;
  const cap = smoothstep(0.96, 1.09, y + patch * 0.09) * 0.36;
  const mask = smoothstep(0.075, 0.045, Math.hypot(ax - EYE[0], (y - EYE[1]) * 1.1, (z - EYE[2]) * 0.8)) * 0.62;
  const nose = smoothstep(0.045, 0.015, ax) * smoothstep(0.9, 0.93, y) * smoothstep(0.1, 0.18, z) * 0.35;
  // Deep inside the smile it is dark.
  const deep = ax < 0.07 && y > 0.775 && y < 0.835 && z > 0.17 ? smoothstep(-0.003, 0.012, -mouthless(x, y, z)) : 0;
  const cream = clamp(Math.max(muzzle, cheek, spot) - mask * 0.4) * (1 - deep);
  return [(1 + 0.08 * ny) * (1 - 0.8 * deep), cream, clamp(Math.max(cap, mask, nose, deep) + patch * 0.4 + (z < -0.05 ? 0.16 : 0))];
}

const SKIN: { bone: string; from: V3; to: V3; r: number }[] = [
  { bone: 'hips', from: [0, 0.24, -0.02], to: [0, 0.38, -0.015], r: 0.2 },
  { bone: 'spine', from: [0, 0.44, -0.01], to: [0, 0.52, -0.01], r: 0.17 },
  { bone: 'chest', from: [0, 0.58, 0], to: [0, 0.66, 0], r: 0.14 },
  { bone: 'neck', from: [0, 0.70, 0], to: [0, 0.74, 0], r: 0.11 },
  { bone: 'head', from: [0, 0.84, 0.03], to: [0, 0.98, 0], r: 0.19 },
  { bone: 'tail0', from: tailPoint(0.02), to: tailPoint(0.2), r: 0.055 },
];
for (const [s, x] of SIDES) SKIN.push(
  { bone: `arm${s}`, from: mirror([0.2, 0.582, -0.008], x), to: mirror(ARM.elbow, x), r: 0.064 },
  { bone: `fore${s}`, from: mirror(ARM.elbow, x), to: mirror(ARM.wrist, x), r: 0.05 },
  { bone: `hand${s}`, from: mirror(ARM.wrist, x), to: onPalm(s, x, 0.11, 0), r: 0.045 },
  { bone: `thigh${s}`, from: mirror([0.15, 0.2, 0.03], x), to: mirror(LEG.knee, x), r: 0.1 },
  { bone: `shin${s}`, from: mirror(LEG.knee, x), to: mirror(LEG.ankle, x), r: 0.06 },
  { bone: `foot${s}`, from: mirror(LEG.ankle, x), to: mirror([0.176, 0.02, 0.14], x), r: 0.05 },
);
const SKIN_BONES: Bone[] = SKIN.map((b) => ({ name: b.bone, parent: -1, head: b.from, tail: b.to, radius: b.r }));

/** 1 on the arm, 0 on the flank beside it. Without this a raised arm lifts the chest like a flying squirrel. */
const armShare = (p: V3): number => smoothstep(-0.03, 0.035, torso(...p) - arms(...p));

/** Share a whole-limb weight out to its smaller joints: head to jaw and snout, hand to fingers, foot to toes. */
function finer(bone: string, p: V3): [string, number][] {
  if (bone === 'head') {
    const jaw = smoothstep(0.814, 0.8, p[1]) * smoothstep(0.12, 0.17, p[2]) * smoothstep(0.1, 0.05, Math.abs(p[0]));
    const snout = smoothstep(0.808, 0.822, p[1]) * smoothstep(0.17, 0.24, p[2]) * smoothstep(0.95, 0.9, p[1]) * 0.9;
    return [['head', 1 - jaw - snout * (1 - jaw)], ['jaw', jaw], ['snout', snout * (1 - jaw)]];
  }
  const side = bone.slice(-1) as Side, x = side === 'L' ? 1 : -1;
  if (bone.startsWith('hand')) {
    const { F, S } = PALM[side], w = mirror(ARM.wrist, x), d = [p[0] - w[0], p[1] - w[1], p[2] - w[2]] as const;
    const f = (d[0] * F.x + d[1] * F.y + d[2] * F.z) / PAW, s = (d[0] * S.x + d[1] * S.y + d[2] * S.z) / PAW;
    const thumb = smoothstep(0.034, 0.046, s - Math.max(0, f - 0.056) * 1.6) * smoothstep(0.012, 0.022, f);
    const a = smoothstep(0.054, 0.074, f) * (1 - thumb), b = smoothstep(0.084, 0.1, f) * (1 - thumb);
    return [[bone, 1 - a - thumb], [`finger${side}`, a - b], [`tip${side}`, b], [`thumb${side}`, thumb]];
  }
  if (bone.startsWith('foot')) { const t = smoothstep(0.06, 0.11, p[2]); return [[bone, 1 - t], [`toes${side}`, t]]; }
  return [[bone, 1]];
}
function pack(list: [number, number][]): Bind {
  const sum = new Map<number, number>();
  for (const [b, w] of list) if (w > 0.001) sum.set(b, (sum.get(b) ?? 0) + w);
  const top = [...sum].sort((a, b) => b[1] - a[1]).slice(0, 4), total = top.reduce((a, t) => a + t[1], 0) || 1;
  const out: Bind = [];
  for (let i = 0; i < 4; i++) out.push(top[i]?.[0] ?? 0, (top[i]?.[1] ?? 0) / total);
  return out;
}

interface Loft {
  kind: number;
  color: V3 | ((p: V3, u: number, v: number) => V3);
  weigh: Weigh;
  uv?: (u: number, v: number, p: V3) => [number, number];
  /** 0 to 1: how little the brush strokes of the coat show. For small fur pieces. */
  smooth?: number;
}

/** Collects every piece of the beaver into one skinned geometry. */
class Clay {
  readonly P: number[] = []; readonly N: number[] = []; readonly C: number[] = []; readonly S: number[] = []; readonly T: number[] = [];
  readonly B: number[] = []; readonly W: number[] = []; readonly I: number[] = [];
  /** Triangles already wound outwards. The rest are turned to agree with their normals at the end. */
  readonly K: number[] = [];

  vertex(p: V3, n: V3, c: V3, kind: number, uv: readonly [number, number], bind: Bind, smooth = 0): number {
    this.P.push(...p); this.N.push(...n); this.C.push(...c); this.S.push(kind, smooth, 0, 0); this.T.push(uv[0], uv[1]);
    for (let i = 0; i < 4; i++) { this.B.push(bind[i * 2] ?? 0); this.W.push(bind[i * 2 + 1] ?? 0); }
    return this.P.length / 3 - 1;
  }

  /** Bring in a sculpted shape and bind it to the body. */
  skin(geo: BufferGeometry): void {
    addWeights(geo, SKIN_BONES);
    const g = (k: string) => geo.getAttribute(k), p = g('position'), n = g('normal'), c = g('color'), s = g('aSurf'), b = g('skinIndex'), w = g('skinWeight'), base = this.P.length / 3;
    for (let i = 0; i < p.count; i++) {
      const at: V3 = [p.getX(i), p.getY(i), p.getZ(i)], list: [number, number][] = [], arm = armShare(at);
      for (let k = 0; k < 4; k++) { const bone = SKIN[b.getComponent(i, k)]!.bone, part = w.getComponent(i, k) * (/^(arm|fore|hand)/.test(bone) ? arm : /^(hips|spine|chest|neck|thigh)/.test(bone) ? 1.001 - arm : 1); for (const [name, share] of finer(bone, at)) list.push([joint(name), share * part]); }
      this.vertex(at, [n.getX(i), n.getY(i), n.getZ(i)], [c.getX(i), c.getY(i), c.getZ(i)], s.getX(i), [at[0], at[1]], pack(list));
    }
    for (let i = 0; i < geo.index!.count; i++) this.I.push(base + geo.index!.getX(i));
  }

  /** Rings of points: u runs from ring to ring, v wraps round each one. */
  loft(rows: number, cols: number, shape: (u: number, v: number) => V3, look: Loft): void {
    const base = this.P.length / 3, e = 0.004, points: V3[] = [], normals: Vector3[] = [];
    let outward = 0;
    for (let i = 0; i <= rows; i++) {
      const ring = Array.from({ length: cols + 1 }, (_, j) => shape(i / rows, j / cols)), mid = [0, 1, 2].map((k) => ring.slice(1).reduce((a, p) => a + p[k]!, 0) / cols);
      ring.forEach((p, j) => {
        const u = clamp(i / rows, 0.012, 0.988), v = j / cols, a = shape(u + e, v), b = shape(u - e, v), c = shape(u, v + e), d = shape(u, v - e);
        const n = new Vector3(a[0] - b[0], a[1] - b[1], a[2] - b[2]).cross(new Vector3(c[0] - d[0], c[1] - d[1], c[2] - d[2])).normalize();
        outward += n.x * (p[0] - mid[0]!) + n.y * (p[1] - mid[1]!) + n.z * (p[2] - mid[2]!);
        points.push(p); normals.push(n);
      });
    }
    const row = cols + 1;
    points.forEach((p, i) => {
      const n = normals[i]!.multiplyScalar(outward < 0 ? -1 : 1), u = Math.floor(i / row) / rows, v = (i % row) / cols;
      this.vertex(p, [n.x, n.y, n.z], typeof look.color === 'function' ? look.color(p, u, v) : look.color, look.kind, look.uv ? look.uv(u, v, p) : [p[0] + p[2], p[1]], look.weigh(p), look.smooth);
    });
    for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) { const o = base + i * row + j; if (outward < 0) this.K.push(o, o + 1, o + row, o + 1, o + row + 1, o + row); else this.K.push(o, o + row, o + 1, o + 1, o + row, o + row + 1); }
  }

  build(): BufferGeometry {
    const v = (i: number, from: number[]) => new Vector3(from[i * 3]!, from[i * 3 + 1]!, from[i * 3 + 2]!);
    for (let t = 0; t < this.I.length; t += 3) {
      const [a, b, c] = [this.I[t]!, this.I[t + 1]!, this.I[t + 2]!], A = v(a, this.P), face = v(b, this.P).sub(A).cross(v(c, this.P).sub(A));
      if (face.dot(v(a, this.N).add(v(b, this.N)).add(v(c, this.N))) < 0) { this.I[t + 1] = c; this.I[t + 2] = b; }
    }
    this.I.push(...this.K);
    const g = new BufferGeometry(), f = (a: number[], n: number) => new BufferAttribute(new Float32Array(a), n);
    g.setAttribute('position', f(this.P, 3)); g.setAttribute('normal', f(this.N, 3)); g.setAttribute('color', f(this.C, 3));
    g.setAttribute('aSurf', f(this.S, 4)); g.setAttribute('uv', f(this.T, 2));
    g.setAttribute('skinIndex', new BufferAttribute(new Uint16Array(this.B), 4)); g.setAttribute('skinWeight', f(this.W, 4));
    g.setIndex(new BufferAttribute(this.P.length / 3 > 65535 ? new Uint32Array(this.I) : new Uint16Array(this.I), 1));
    return g;
  }
}

const bendy = (v: number, k: number) => Math.sign(v) * Math.pow(Math.abs(v), k);
/** A ball, or with a low `box` a soft-cornered block. `frame` places it. */
const lump = (c: V3, r: V3, box = 1, warp?: (p: Vector3) => void) => (u: number, v: number): V3 => {
  const a = u * Math.PI, b = v * Math.PI * 2;
  const p = new Vector3(bendy(Math.sin(a), box) * bendy(Math.cos(b), box) * r[0], bendy(Math.cos(a), box) * r[1], bendy(Math.sin(a), box) * bendy(Math.sin(b), box) * r[2]);
  warp?.(p);
  return [p.x + c[0], p.y + c[1], p.z + c[2]];
};
const rigid = (...pairs: [string, number][]): Weigh => { const b = pack(pairs.map(([n, w]) => [joint(n), w])); return () => b; };

/** A little wedge of clumped hair, rooted in the surface and lying along the coat. */
function tuft(clay: Clay, p: V3, n: Vector3, flow: Vector3, long: number, lift: number, tone: V3, bind: Bind, fancy: boolean, smooth = 0): void {
  const dir = flow.clone().multiplyScalar(Math.cos(lift)).addScaledVector(n, Math.sin(lift)).normalize();
  const side = new Vector3().crossVectors(flow, n).normalize(), w = long * 0.34, root = new Vector3(...p).addScaledVector(n, -long * 0.1).addScaledVector(flow, -long * 0.18);
  const tip: V3 = [tone[0] * 1.12, tone[1], tone[2]], low: V3 = [tone[0] * 0.94, tone[1], tone[2]];
  const ring = (at: Vector3, s: number, c: V3, up: number) => [[1, 0], [0, up], [-1, 0]].map(([a, h]) => {
    const q = at.clone().addScaledVector(side, a! * w * s).addScaledVector(n, h! * w * s);
    const m = n.clone().addScaledVector(side, a! * 0.45).normalize();
    return clay.vertex([q.x, q.y, q.z], [m.x, m.y, m.z], c, Kind.fur, [0, 0], bind, smooth);
  });
  const base = ring(root, 1, low, 0.75), end = root.clone().addScaledVector(dir, long).addScaledVector(flow, fancy ? long * 0.18 : 0), m = n.clone().addScaledVector(dir, 0.5).normalize();
  const put = (i: number) => new Vector3(clay.P[i * 3]!, clay.P[i * 3 + 1]!, clay.P[i * 3 + 2]!), heart = root.clone().lerp(end, 0.4).addScaledVector(n, w * 0.15);
  const face = (a: number, b: number, c: number) => { const A = put(a), out = put(b).sub(A).cross(put(c).sub(A)).dot(A.sub(heart)) > 0; clay.K.push(a, out ? b : c, out ? c : b); };
  const close = (r: number[]) => { const t = clay.vertex([end.x, end.y, end.z], [m.x, m.y, m.z], tip, Kind.fur, [0, 0], bind, smooth); for (let i = 0; i < 3; i++) face(r[i]!, r[(i + 1) % 3]!, t); };
  if (!fancy) { close(base); return; }
  const mid = ring(root.clone().addScaledVector(dir, long * 0.55), 0.74, tone, 0.6);
  for (let i = 0; i < 3; i++) { const j = (i + 1) % 3; face(base[i]!, base[j]!, mid[i]!); face(base[j]!, mid[j]!, mid[i]!); }
  close(mid);
}

/** How the coat stands at a point: length, lift, spacing, and whether it deserves a curved tuft. Null where it lies flat. */
function coatAt(x: number, y: number, z: number, n: Vector3): [number, number, number, boolean] | null {
  const ax = Math.abs(x);
  if (Math.hypot(ax - EYE[0], y - EYE[1], z - EYE[2]) < 0.075 || (z > 0.2 && y > 0.74) || (ax < 0.09 && y > 0.74 && z > 0.12)) return null;
  if (y > 0.665 && y < 0.76 && ax < 0.2) return null;
  if (y > 1.085 && ax < 0.07 && Math.abs(z + 0.01) < 0.08) return [0.058, 0.42, 0.046, true];
  if (y > 0.755 && y < 0.9 && ax > 0.165) return [0.058, 0.32, 0.037, true];
  if (y > 0.755 && y < 0.88 && z < -0.08) return [0.052, 0.34, 0.045, true];
  if (y > 0.755) return [0.038, 0.2, 0.082, false];
  if (Math.hypot(x, y - 0.25, z + 0.24) < 0.135) return [0.068, 0.42, 0.042, true];
  if (Math.hypot(ax - ARM.elbow[0], y - ARM.elbow[1], z - ARM.elbow[2]) < 0.085 && n.x * Math.sign(x) - n.z > 0.45) return [0.05, 0.36, 0.036, true];
  if (ax > 0.42) return null;
  if (ax > 0.33) return [0.036, 0.26, 0.03, false];
  if (y > 0.52 && z > 0.09 && ax < 0.12) return [0.05, 0.34, 0.055, false];
  if (y < 0.07) return null;
  if (y < 0.12) return [0.034, 0.22, 0.04, false];
  if (y < 0.36 && ax > 0.17) return [0.056, 0.3, 0.06, false];
  return [0.044, 0.2, 0.09, false];
}
function flowAt(x: number, y: number, z: number, n: Vector3): Vector3 {
  const f = y > 0.96 ? new Vector3(x * 1.4, -0.3, -1) : new Vector3(0, -1, -0.32);
  if (y < 0.96 && y > 0.75) f.set(x * 2.2, -1, -0.55);
  if (Math.abs(x) > 0.23 && y > 0.4) f.set(Math.sign(x) * 0.9, -0.42, -0.12);
  if (z < -0.17 && y < 0.36) f.set(x * 1.5, 0.1, -1);
  return f.addScaledVector(n, -f.dot(n)).normalize();
}

/** The whole beaver in rest pose, ready to skin. Takes a few hundred milliseconds, so share it or bake it. */
export function sculptBeaver(detail: Detail): BufferGeometry {
  const fine = detail === 'high', clay = new Clay(), pick = (high: number, low: number) => (fine ? high : low);
  const fur = () => [Kind.fur, 0, 0, 0] as [number, number, number, number], hide = () => [Kind.skin, 0, 0, 0] as [number, number, number, number];
  // Sleeves and trouser legs are closed inside the paws, so no pose can show a hole.
  const NECK = 0.708, FACE = 0.105, WRIST = 0.408, ANKLE = 0.078;

  const cb = pick(0.0405, 0.062), ch = pick(0.0355, 0.054), cf = pick(0.0202, 0.0325);
  const torsoGeo = meshSdf(body, { min: [-0.5, 0.0, -0.36], max: [0.5, NECK, 0.32], cell: cb, color: bodyTone, surf: fur, shade: 0.1 });
  const back = meshSdf(upper, { min: [-0.3, NECK - ch * 0.5, -0.27], max: [0.3, 1.16, FACE], cell: ch, color: headTone, surf: fur, shade: 0.09 });
  const face = meshSdf(upper, { min: [-0.28, NECK - cf * 0.5, FACE - cf], max: [0.28, 1.12, 0.33], cell: cf, color: headTone, surf: fur, shade: 0.05 });
  for (const g of [torsoGeo, back, face]) clay.skin(g);

  const HIDE = hex('#54342a'), PAD = hex('#7d5242'), CLAW = hex('#241612');
  for (const [s, x] of SIDES) {
    const { F, N, S } = PALM[s], w = new Vector3(...mirror(ARM.wrist, x)), c = pick(0.0132, 0.0195), v = new Vector3();
    clay.skin(meshSdf(paw(s, x), {
      min: [x > 0 ? WRIST - c : -0.62, 0.33, -0.075], max: [x > 0 ? 0.62 : -WRIST + c, 0.56, 0.13], cell: c, shade: 0.03, surf: hide,
      color: (px, py, pz, nx, ny, nz) => { const pad = smoothstep(0.25, 0.8, nx * N.x + ny * N.y + nz * N.z), out = v.set(px, py, pz).sub(w).dot(F); return [0, 1, 2].map((k) => lerp(HIDE[k]!, PAD[k]!, pad) * (1 + 0.14 * smoothstep(0.05, 0.1, out))) as V3; },
    }));
    const cx = LEG.ankle[0] * x, k = pick(0.0202, 0.031);
    clay.skin(meshSdf(foot(x), { min: [cx - 0.115, -0.01, -0.1], max: [cx + 0.115, ANKLE + k * 0.6, 0.185], cell: k, shade: 0.035, surf: hide, color: (_x, y, z) => HIDE.map((q) => q * (0.86 + 0.3 * smoothstep(0.05, 0.13, z) + y * 2)) as V3 }));
    if (!fine) continue;
    const claw = (root: Vector3, dir: Vector3, len: number, r: number, bone: string) => {
      const a = new Vector3().crossVectors(dir, new Vector3(0, 1, 0.3)).normalize(), b = new Vector3().crossVectors(dir, a);
      clay.loft(1, 4, (u, q) => { const t = q * Math.PI * 2, p = root.clone().addScaledVector(dir, u * len).addScaledVector(a, Math.cos(t) * r * (1 - u * 0.9)).addScaledVector(b, Math.sin(t) * r * (1 - u * 0.9)); return [p.x, p.y, p.z]; }, { kind: Kind.skin, color: CLAW, weigh: rigid([bone, 1]) });
    };
    for (const [sd, fan, len] of [[-0.0385, -0.42, 0.05], [-0.0135, -0.14, 0.06], [0.0125, 0.12, 0.06], [0.0375, 0.38, 0.054]] as const) {
      const dir = F.clone().multiplyScalar(Math.cos(fan)).addScaledVector(S, Math.sin(fan));
      claw(w.clone().addScaledVector(F, 0.058 * PAW).addScaledVector(S, sd * PAW).addScaledVector(dir, (len + 0.004) * PAW).addScaledVector(N, -0.003), dir.clone().addScaledVector(N, 0.35).normalize(), 0.0185, 0.0082, `tip${s}`);
    }
    for (let i = -2; i <= 2; i++) { const fan = i * 0.2 + 0.1 * x, len = 0.092 - Math.abs(i) * 0.011; claw(new Vector3(cx + i * 0.017 + Math.sin(fan) * (len + 0.008), 0.02, 0.052 + Math.cos(fan) * (len + 0.008)), new Vector3(Math.sin(fan), -0.25, Math.cos(fan)).normalize(), 0.019, 0.0075, `toes${s}`); }
  }

  // Everything so far that is fur can grow tufts and lend its weights to things that lie on it.
  const grown = clay.P.length / 3, rand = rng(11), order = Array.from({ length: grown }, (_, i) => i).filter((i) => clay.S[i * 4] === Kind.fur);
  for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [order[i], order[j]] = [order[j]!, order[i]!]; }
  const trunk = order.filter((i) => armShare([clay.P[i * 3]!, clay.P[i * 3 + 1]!, clay.P[i * 3 + 2]!]) < 0.08);
  const nearest = (p: V3): number => { let best = 0, far = 9; for (const i of trunk) { const d = Math.hypot(clay.P[i * 3]! - p[0], clay.P[i * 3 + 1]! - p[1], clay.P[i * 3 + 2]! - p[2]); if (d < far) { far = d; best = i; } } return best; };
  const bindOf = (i: number): Bind => { const out: Bind = []; for (let k = 0; k < 4; k++) out.push(clay.B[i * 4 + k]!, clay.W[i * 4 + k]!); return out; };
  const lay = (p: V3): { p: Vector3; n: Vector3 } => {
    const q = new Vector3(...p), n = new Vector3(), e = 0.004;
    for (let i = 0; i < 6; i++) {
      n.set(body(q.x + e, q.y, q.z) - body(q.x - e, q.y, q.z), body(q.x, q.y + e, q.z) - body(q.x, q.y - e, q.z), body(q.x, q.y, q.z + e) - body(q.x, q.y, q.z - e)).normalize();
      q.addScaledVector(n, -body(q.x, q.y, q.z));
    }
    return { p: q, n };
  };
  const belts: Vector3[] = [], leather = hex('#59341f');
  for (const x of [1, -1]) {
    const path: V3[] = [[0.075 * x, 0.56, -0.19], [0.1 * x, 0.66, -0.12], [0.125 * x, 0.69, -0.01], [0.122 * x, 0.655, 0.1], [0.125 * x, 0.575, 0.16], [0.155 * x, 0.49, 0.15], [0.2 * x, 0.43, 0.07], [0.215 * x, 0.4, -0.05], [0.16 * x, 0.405, -0.17], [0.09 * x, 0.42, -0.215]];
    const n = pick(16, 8), pts = Array.from({ length: n + 1 }, (_, i) => { const q = (i / n) * (path.length - 1), j = Math.min(path.length - 2, Math.floor(q)), f = q - j; return lay([0, 1, 2].map((k) => lerp(path[j]![k]!, path[j + 1]![k]!, f)) as V3); });
    belts.push(...pts.map((q) => q.p));
    const binds = pts.map((q) => bindOf(nearest([q.p.x, q.p.y, q.p.z])));
    const frame = (i: number) => { const a = pts[Math.max(0, i - 1)]!.p, b = pts[Math.min(n, i + 1)]!.p; return new Vector3().crossVectors(b.clone().sub(a), pts[i]!.n).normalize(); };
    const rows = pts.map((q, i) => { const s = frame(i); return [[-1, -0.004, 0.5], [-0.74, 0.0165, 1], [0.74, 0.0165, 1], [1, -0.004, 0.5]].map(([a, h, k]) => { const v = q.p.clone().addScaledVector(s, a! * 0.0185).addScaledVector(q.n, h!), m = q.n.clone().addScaledVector(s, a! * 0.5).normalize(); return clay.vertex([v.x, v.y, v.z], [m.x, m.y, m.z], leather.map((c) => c * k!) as V3, Kind.skin, [i * 0.04, a! * 0.018], binds[i]!); }); });
    for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) { const [a, b, c, d] = [rows[i]![j]!, rows[i]![j + 1]!, rows[i + 1]![j]!, rows[i + 1]![j + 1]!]; clay.I.push(a, b, c, b, d, c); }
  }
  const planted: [number, number, number][] = [];
  for (const i of order) {
    const p: V3 = [clay.P[i * 3]!, clay.P[i * 3 + 1]!, clay.P[i * 3 + 2]!], n = new Vector3(clay.N[i * 3]!, clay.N[i * 3 + 1]!, clay.N[i * 3 + 2]!), coat = coatAt(...p, n);
    if (!coat || (!fine && (!coat[3] || p[1] > 1.0))) continue;
    if (belts.some((b) => Math.hypot(b.x - p[0], b.y - p[1], b.z - p[2]) < 0.04)) continue;
    const gap = coat[2] * pick(1, 1.9);
    if (planted.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]) < gap)) continue;
    planted.push(p);
    const tone: V3 = [clay.C[i * 3]!, clay.C[i * 3 + 1]!, clay.C[i * 3 + 2]!], k = Math.max(0.55, tone[0]);
    tuft(clay, p, n, flowAt(...p, n), coat[0] * (0.78 + rand() * 0.5) * pick(1, 1.25), coat[1] * (0.7 + rand() * 0.6), [k * 1.04, (tone[1] / tone[0]) * k, (tone[2] / tone[0]) * k], bindOf(i), fine && coat[3]);
  }

  // Tail: a leather paddle. The scales are pressed in by the shader.
  const wide = (t: number) => { const k = [0.052, 0.062, 0.088, 0.125, 0.158, 0.177, 0.18, 0.166], q = clamp(t) * 10, i = Math.min(6, Math.floor(q)); return t > 0.7 ? 0.166 * Math.pow(Math.max(0, 1 - ((t - 0.7) / 0.3) ** 2), 0.52) + 0.006 * Math.sin(((t - 0.7) / 0.3) * Math.PI) : lerp(k[i]!, k[i + 1]!, q - i); };
  const run = (u: number) => 1 - Math.pow(1 - u, 1.65);
  const along = new Vector3(0, Math.sin(TAIL.up), -Math.cos(TAIL.up)), lift = new Vector3(0, Math.cos(TAIL.up), Math.sin(TAIL.up)), top = hex('#74473a'), edge = hex('#4c2c24');
  clay.loft(pick(12, 7), pick(16, 8), (u, v) => {
    const t = run(u), a = v * Math.PI * 2, w = wide(t), thick = lerp(0.05, 0.02, smoothstep(0, 0.55, t)) * Math.pow(Math.max(0, 1 - Math.pow(t, 9)), 0.5), c = Math.cos(a);
    const p = new Vector3(...TAIL.root).addScaledVector(along, t * TAIL.length).addScaledVector(lift, bendy(Math.sin(a), 0.8) * thick * (1 - 0.3 * c * c) - 0.16 * w * c * c - 0.02 * t * t);
    p.x += c * w;
    return [p.x, p.y, p.z];
  }, {
    kind: OWN.scale, color: (_p, u, v) => { const t = run(u), e = Math.pow(Math.abs(Math.cos(v * Math.PI * 2)), 5), k = (Math.sin(v * Math.PI * 2) > 0 ? 1 : 0.72) * lerp(0.62, 1, smoothstep(0.02, 0.2, t)); return [0, 1, 2].map((i) => lerp(top[i]!, edge[i]!, e) * k) as V3; },
    uv: (u, _v, p) => [p[0], run(u) * TAIL.length],
    weigh: (p) => { const q = clamp((new Vector3(...p).sub(new Vector3(...TAIL.root)).dot(along) / TAIL.length) * TAIL.parts - 0.5, 0, TAIL.parts - 1), i = Math.min(TAIL.parts - 2, Math.floor(q)), f = smoothstep(0, 1, q - i); return pack([[joint(`tail${i}`), 1 - f], [joint(`tail${i + 1}`), f]]); },
  });

  // Face pieces that move on their own.
  const LEATHER = hex('#2b1814');
  clay.loft(pick(7, 4), pick(12, 8), lump([0, 0.889, 0.283], [0.05, 0.034, 0.03], 0.86, (p) => { p.x *= 1 + p.y * 9; p.z -= Math.abs(p.x) * 0.28; }), {
    kind: Kind.skin, weigh: rigid(['snout', 1]),
    color: (p) => { const hole = smoothstep(0.013, 0.006, Math.hypot(Math.abs(p[0]) - 0.021, (p[1] - 0.881) * 1.2)) * (p[2] > 0.29 ? 1 : 0), k = 1 - 0.85 * hole + smoothstep(0.895, 0.918, p[1]) * 0.9; return LEATHER.map((q) => q * k) as V3; },
  });
  const tooth = hex('#cb9560');
  for (const x of [1, -1]) clay.loft(pick(5, 3), pick(7, 4), lump([0.0122 * x, 0.792, 0.271], [0.0115, 0.0255, 0.0085], 0.55), { kind: Kind.skin, weigh: rigid(['snout', 1]), color: (p) => tooth.map((q) => q * lerp(0.75, 1.1, smoothstep(0.815, 0.785, p[1]))) as V3 });

  for (const [s, x] of SIDES) {
    const e = new Vector3(...mirror(EYE, x)), out = new Vector3(EYE_OUT.x * x, EYE_OUT.y, EYE_OUT.z), side = new Vector3().crossVectors(new Vector3(0, 1, 0), out).normalize(), up = new Vector3().crossVectors(out, side);
    const dome = (r: number, far: number) => (u: number, v: number): V3 => {
      const a = u * far, b = v * Math.PI * 2, p = e.clone().addScaledVector(out, Math.cos(a) * r).addScaledVector(side, Math.sin(a) * Math.cos(b) * r).addScaledVector(up, Math.sin(a) * Math.sin(b) * r);
      return [p.x, p.y, p.z];
    };
    clay.loft(pick(6, 4), pick(14, 9), dome(0.0425, 1.95), { kind: OWN.eye, color: [0.05, 0.02, 0.013], weigh: rigid([`eye${s}`, 1]), uv: (u, v) => [Math.sin(u * 1.95) * Math.cos(v * Math.PI * 2), Math.sin(u * 1.95) * Math.sin(v * Math.PI * 2)] });
    clay.loft(pick(5, 3), pick(12, 8), dome(0.0462, 1.5), { kind: Kind.fur, smooth: 0.6, color: (_p, u) => (u > 0.85 ? [0.18, 0, 0.18] : [0.9, 0.04, 0.52]), weigh: rigid([`lid${s}`, 1]) });

    // Ears: a soft cup, dark inside with a pale rim.
    const c = new Vector3(0.182 * x, 1.052, -0.045), ez = new Vector3(0.42 * x, 0.12, 0.9).normalize(), ex = new Vector3().crossVectors(new Vector3(0, 1, 0), ez).normalize(), ey = new Vector3().crossVectors(ez, ex);
    clay.loft(pick(7, 4), pick(12, 9), (u, v) => {
      const a = u * Math.PI, b = v * Math.PI * 2, r = 0.066 * Math.pow(Math.sin(a), 0.72), d = 0.012 - (a < Math.PI / 2 ? 0.024 : 0.046) * Math.abs(Math.cos(a));
      const p = c.clone().addScaledVector(ex, Math.cos(b) * r).addScaledVector(ey, Math.sin(b) * r * 0.96).addScaledVector(ez, d);
      return [p.x, p.y, p.z];
    }, { kind: Kind.fur, weigh: rigid([`ear${s}`, 1]), color: (_p, u) => (u < 0.4 ? [0.5 + u * 0.7, 0.16, 0.55] : [1.02, 0.05, 0.3]) });

    // Brows do most of the acting.
    const brow = rigid([`brow${s}`, 1])([0, 0, 0]);
    for (let i = 0; i < pick(4, 3); i++) {
      const t = i / pick(3, 2), p: V3 = [lerp(0.072, 0.128, t) * x, 0.974 + Math.sin((0.2 + t * 0.8) * Math.PI) * 0.016, lerp(0.176, 0.153, t)], n = new Vector3(p[0] * 0.9, 0.42, 1).normalize();
      const f = new Vector3(0.8 * x, 0.42 - t * 0.75, 0); f.addScaledVector(n, -f.dot(n)).normalize();
      tuft(clay, p, n, f, (0.036 - t * 0.006) * pick(1, 1.45), 0.3, [0.9, 0, 0.95], brow, true, 0.8);
    }
  }

  // Scarf: one fat wrap, a knot at the shoulder and a tail that streams.
  const loop = rigid(['chest', 0.55], ['neck', 0.45]);
  /** How far the neck reaches at this bearing, so the wrap sits on it and not in it. */
  const neckAt = (a: number, y: number) => { let r = 0.3; for (let i = 0; i < 24; i++) { const d = body(Math.sin(a) * r, y, Math.cos(a) * r - 0.006); if (d < 0.0005) break; r -= d * 0.8; } return r; };
  const seatY = (a: number) => 0.7 - 0.02 * Math.cos(a) + 0.008 * Math.sin(a * 3 + 1), girth = Array.from({ length: 33 }, (_, i) => neckAt((i / 32) * TAU, seatY((i / 32) * TAU)));
  clay.loft(pick(26, 13), pick(8, 5), (u, v) => {
    const q = (((u % 1) + 1) % 1) * 32, i = Math.floor(q), a = u * TAU, b = v * TAU, fold = 1 + 0.2 * Math.cos(3 * b + a + 0.6) + 0.06 * Math.sin(a * 5);
    const R = lerp(girth[i]!, girth[i + 1]!, q - i) + 0.016, r = 0.04 * fold * Math.cos(b), h = 0.052 * fold * Math.sin(b);
    return [Math.sin(a) * (R + r - h * 0.45), seatY(a) + h, Math.cos(a) * (R + r - h * 0.45) - 0.006];
  }, { kind: OWN.scarf, color: (_p, u, v) => { const a = u * TAU, b = v * TAU, k = 0.78 + 0.1 * Math.sin(b) * -Math.cos(a) + 0.26 * Math.cos(3 * b + a + 0.6); return [k, 0, 0]; }, weigh: loop, uv: (u, v) => [u * 1.15, v * 0.16] });
  clay.loft(pick(7, 4), pick(10, 6), lump(KNOT, [0.05, 0.052, 0.042], 0.9, (p) => { p.x *= 1 + 0.16 * Math.sin(p.y * 90); }), { kind: OWN.scarf, color: [0.95, 0, 0], weigh: rigid(['chest', 0.8], ['neck', 0.2]) });
  const back0 = new Vector3(-0.3, 0, -1), ribbon = (dir: Vector3, len: number, w0: number, w1: number, wave: number, bones: number) => {
    const nrm = back0.clone().addScaledVector(dir, -back0.dot(dir)).normalize(), side = new Vector3().crossVectors(dir, nrm).normalize(), root = new Vector3(...KNOT);
    const weigh: Weigh = (p) => { const q = clamp((new Vector3(...p).sub(root).dot(dir) / SCARF_LINK) - 0.5, 0, bones - 1), i = Math.min(bones - 1, Math.floor(q)), f = q - i; return pack([[joint(`scarf${i}`), 1 - f], [joint(`scarf${Math.min(2, i + 1)}`), f]]); };
    const put = (t: number, s: number, h: number) => { const w = lerp(w0, w1, smoothstep(0, 0.5, t)); return root.clone().addScaledVector(dir, t * len).addScaledVector(side, s * w).addScaledVector(nrm, h + wave * Math.sin(t * 8 + s * 2.4) * smoothstep(0, 0.3, t) + s * s * 0.01); };
    clay.loft(pick(9, 5), pick(6, 4), (u, v) => { const b = v * Math.PI * 2, p = put(u, bendy(Math.cos(b), 0.7), Math.sin(b) * 0.008); return [p.x, p.y, p.z]; }, {
      kind: OWN.scarf, weigh, uv: (u, v) => [u * len, Math.cos(v * Math.PI * 2) * 0.045],
      color: (_p, u, v) => { const band = (u > 0.66 && u < 0.78) || u > 0.9 ? 1 : 0, k = 0.86 + 0.16 * Math.sin(v * Math.PI * 2); return [k, band * k, 0]; },
    });
    if (fine) for (let i = 0; i < 6; i++) {
      const s = -0.85 + i * 0.34, a = put(0.985, s - 0.11, 0), b = put(0.985, s + 0.11, 0), c = put(1.0 + 0.032 / len + rand() * 0.03, s + (rand() - 0.5) * 0.2, 0.002), bind = weigh([c.x, c.y, c.z]);
      for (const f of [1, -1]) { const q = [a, b, c].map((p) => clay.vertex([p.x, p.y, p.z], [nrm.x * f, nrm.y * f, nrm.z * f], [0.95, 0.95, 0], OWN.scarf, [0, 0], bind)); if (f > 0) clay.I.push(q[0]!, q[2]!, q[1]!); else clay.I.push(q[0]!, q[1]!, q[2]!); }
    }
  };
  ribbon(SCARF_DIR, 0.36, 0.034, 0.052, 0.01, 3);
  ribbon(new Vector3(-0.5, -0.84, -0.2).normalize(), 0.2, 0.03, 0.046, 0.008, 2);

  // Satchel: canvas under a flap, one leather strap with a brass buckle, and a patch someone was proud of.
  const canvas = hex('#9c7446'), flap = hex('#b48a56'), strap = hex('#59341f'), brass = hex('#d0973c'), bag = rigid(['chest', 0.55], ['spine', 0.45]);
  const tilt = new Quaternion().setFromAxisAngle(X, 0.2), seat = new Vector3(0.042, 0.482, -0.27);
  const onBag = (c: V3, r: V3, box: number, warp?: (p: Vector3) => void) => { const o = new Vector3(...c).applyQuaternion(tilt).add(seat); return lump([o.x, o.y, o.z], r, box, (p) => { warp?.(p); p.applyQuaternion(tilt); }); };
  clay.loft(pick(7, 5), pick(16, 8), onBag([0, 0, 0], [0.126, 0.108, 0.056], 0.34, (p) => { p.x *= 1 - p.y * 0.55; p.z *= 1 - p.y * 1.5; }), {
    kind: Kind.cloth, weigh: bag, color: (p) => { const k = lerp(0.62, 1, smoothstep(0.37, 0.43, p[1])) * lerp(1, 0.6, smoothstep(0.435, 0.462, p[1])); return canvas.map((q) => q * k) as V3; },
  });
  /** A strip of cloth or leather laid over the bag: over the top, then down the outside. */
  const over = (path: [number, number][], half: (u: number) => number, thick: number, rise: number, look: Omit<Loft, 'weigh'>, rows: number, cols: number) => clay.loft(rows, cols, (u, v) => {
    const q = clamp(u) * (path.length - 1), i = Math.min(path.length - 2, Math.floor(q)), a = path[i]!, b = path[i + 1]!, t = q - i, d = Math.hypot(b[0] - a[0], b[1] - a[1]), n = [(b[1] - a[1]) / d, -(b[0] - a[0]) / d];
    const w = v * Math.PI * 2, x = bendy(Math.cos(w), 0.5), h = Math.sin(w) * thick + rise - 0.010 * x * x * (half(0) > 0.05 ? 1 : 0);
    const p = new Vector3(x * half(u), lerp(a[0], b[0], t) + n[0]! * h, lerp(a[1], b[1], t) + n[1]! * h).applyQuaternion(tilt).add(seat);
    return [p.x, p.y, p.z];
  }, { ...look, weigh: bag });
  const hem = (u: number) => Math.pow(Math.max(0, 1 - Math.pow(clamp((u - 0.72) / 0.28), 2.6)), 0.42);
  const crest: [number, number][] = [[0.085, 0.052], [0.113, 0.034], [0.121, 0], [0.114, -0.036], [0.088, -0.058], [0.045, -0.068], [0.0, -0.073], [-0.036, -0.074]];
  over(crest, (u) => 0.134 * lerp(0.6, 1, hem(u)) * (u > 0.995 ? 0.9 : 1), 0.0075, 0.006, { kind: Kind.cloth, color: (p, u, v) => { const trim = u > 0.93 ? 1 : smoothstep(0.9, 0.97, Math.abs(Math.cos(v * Math.PI * 2))) * 0.7, k = lerp(0.8, 1.06, smoothstep(0.42, 0.6, p[1])); return [0, 1, 2].map((i) => lerp(flap[i]! * k, strap[i]! * 1.5, trim)) as V3; } }, pick(12, 6), pick(10, 6));
  over([...crest.slice(2, 7), [-0.045, -0.076], [-0.082, -0.066]], () => 0.0185, 0.0055, 0.0165, { kind: Kind.skin, color: strap }, pick(8, 5), pick(6, 4));
  if (fine) {
    clay.loft(3, 8, onBag([0, -0.02, -0.0955], [0.029, 0.0235, 0.0065], 0.3), { kind: Kind.brass, color: brass, weigh: bag });
    clay.loft(3, 8, onBag([0, -0.02, -0.1], [0.0165, 0.0115, 0.0045], 0.3), { kind: Kind.skin, color: strap, weigh: bag });
    const turned = (p: Vector3) => { const a = 0.24, x = p.x; p.x = x * Math.cos(a) - p.y * Math.sin(a); p.y = x * Math.sin(a) + p.y * Math.cos(a); };
    clay.loft(3, 8, onBag([-0.074, 0.032, -0.0765], [0.034, 0.031, 0.005], 0.25, turned), { kind: Kind.cloth, color: hex('#e3d2aa'), weigh: bag });
    clay.loft(3, 8, onBag([-0.074, 0.032, -0.0785], [0.0275, 0.0245, 0.006], 0.25, turned), { kind: Kind.cloth, color: hex('#3c4a86'), weigh: bag });
    // A half-chewed stick, for later.
    const a = new Vector3(0.112, 0.44, -0.268), b = new Vector3(0.2, 0.668, -0.292), d = b.clone().sub(a), sx = new Vector3().crossVectors(d, Z).normalize(), sy = new Vector3().crossVectors(d, sx).normalize(), fresh = hex('#f6c983'), bark = hex('#6a4a36');
    clay.loft(9, 7, (u, v) => { const t = v * Math.PI * 2, r = u > 0.8 ? 0.0155 * Math.sqrt(Math.max(0, 1 - ((u - 0.8) / 0.2) ** 2)) * (0.9 + 0.14 * Math.sin(u * 60)) : 0.0165 + 0.002 * Math.sin(v * 13 + u * 9), p = a.clone().addScaledVector(d, u).addScaledVector(sx, Math.cos(t) * r).addScaledVector(sy, Math.sin(t) * r); return [p.x, p.y, p.z]; }, { kind: Kind.plain, color: (_p, u) => (u > 0.77 ? fresh : bark), weigh: bag });
  }
  return clay.build();
}

// ---------------------------------------------------------------- paint

const COAT_GLSL = /* glsl */ `
uniform vec3 uCoat, uCoatDark, uBelly, uScarf;
uniform float uWet, uWooden, uMud;
varying vec3 vRestN, vFlow;
// Brush strokes that run the way hair lies: down the sides, back over the top.
float strokes(vec3 p, vec3 w, vec2 k) {
  return texture2D(uDetail, vec2(p.y * k.x, p.z * k.y)).g * w.x + texture2D(uDetail, vec2(p.z * k.x, p.x * k.y)).g * w.y + texture2D(uDetail, vec2(p.y * k.x, p.x * k.y)).g * w.z;
}
float partings(vec3 p, vec3 w, vec2 k) {
  return (texture2D(uDetailN, vec2(p.y * k.x, p.z * k.y)).w * w.x + texture2D(uDetailN, vec2(p.z * k.x, p.x * k.y)).w * w.y + texture2D(uDetailN, vec2(p.y * k.x, p.x * k.y)).w * w.z) - 0.5;
}
vec3 beaverSurface(vec3 code) {
  int kind = int(vSurf.x + 0.5);
  if (kind != 6 && kind < 12) return paintSurface(code);
  vec3 n = normalize(vWNrm), p = vOPos, toCam = normalize(cameraPosition - vWPos);
  float near = 1.0 - smoothstep(7.0, 26.0, length(cameraPosition - vWPos));
  float shade = code.r, facing = max(dot(n, toCam), 0.0);
  vec3 w = pow(abs(normalize(vRestN)), vec3(4.0)); w /= w.x + w.y + w.z;
  vec3 low = mix(vec3(0.70, 0.68, 0.78), vec3(1.0), smoothstep(0.0, 0.40, p.y));
  if (kind == 6) {
    float cream = clamp(code.g / max(code.r, 0.02), 0.0, 1.0), dark = clamp(code.b / max(code.r, 0.02), 0.0, 1.0);
    vec3 warp = p + (tri(p * 1.3, normalize(vRestN)).rbr - 0.5) * 0.05;
    float clump = strokes(warp, w, vec2(2.3, 1.25)), hair = strokes(warp, w, vec2(6.4, 3.6));
    float h = mix(clump, hair, 0.48), plainness = 1.0 - 0.8 * vSurf.y;
    vec3 c = mix(mix(uCoat, uCoatDark, dark), uBelly, cream);
    if (uWooden > 0.5) {
      float grain = strokes(p, w, vec2(0.7, 1.5));
      c = mix(vec3(0.33, 0.17, 0.07), vec3(0.72, 0.46, 0.22), smoothstep(0.25, 0.75, grain)) * mix(1.0, 1.25, cream);
      paintGloss = 0.12;
      paintWorldN = normalize(n + normalize(cross(n, vFlow)) * partings(p, w, vec2(0.7, 1.5)) * 0.5);
      return c * shade * low;
    }
    float tone = smoothstep(0.26, 0.74, h);
    c *= mix(vec3(1.0), mix(vec3(0.66, 0.60, 0.62), vec3(1.30, 1.22, 1.08), tone), mix(0.45, 1.0, near) * mix(0.9, 0.55, cream) * plainness);
    c *= mix(1.0, mix(0.60, 0.84, smoothstep(0.36, 0.66, clump)), uWet);
    float dirt = max(1.0-smoothstep(0.12,0.42,p.y), smoothstep(0.28,0.42,abs(p.x)));
    c = mix(c, vec3(0.102,0.048,0.018)*(0.5+clump), uMud*smoothstep(0.22,0.79,dirt+clump-0.5));
    c *= shade * low * (1.0 + 0.10 * n.y);
    paintGloss = mix(0.05, 0.75, uWet);
    vec3 across = normalize(cross(n, vFlow));
    paintWorldN = normalize(n + across * (partings(warp, w, vec2(2.3, 1.25)) * 0.7 + partings(warp, w, vec2(6.4, 3.6)) * 0.5) * (0.35 + 0.65 * near) * plainness);
    // Light caught in the loose ends of the coat. It is what makes an edge read as soft.
    float loose = pow(1.0 - facing, 2.2) * (1.0 - 0.35 * uWet) * smoothstep(0.3, 0.7, shade);
    float behind = max(dot(-toCam, uSunDir), 0.0);
    paintGlow = c * loose * (uRimCol * 0.75 + uSunCol * (0.05 + 0.30 * behind * behind)) * (0.7 + 0.6 * hair);
    return c;
  }
  if (kind == 12) {
    // Dark glass, amber where light pools at the bottom, and two highlights that never leave the eye.
    vec3 right = normalize(vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0])), up = normalize(vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]));
    float r = length(vPUv), pool = smoothstep(0.05, -0.85, vPUv.y) * smoothstep(0.30, 0.62, r) * smoothstep(0.99, 0.80, r);
    vec3 c = mix(vec3(0.016, 0.008, 0.007), vec3(0.30, 0.115, 0.035), pool * 0.6);
    float big = smoothstep(0.955, 0.975, dot(n, normalize(toCam + up * 0.52 - right * 0.36))), small = smoothstep(0.984, 0.993, dot(n, normalize(toCam - up * 0.42 + right * 0.40)));
    vec3 sky = skyColor(reflect(-toCam, n));
    paintGlow = (sky * 0.5 + 0.5) * (big * 1.15 + small * 0.55) * mix(1.0, 0.8, uNight) + sky * pow(1.0 - facing, 3.0) * 0.35 + c * 0.18;
    paintWorldN = n; paintGloss = 0.9;
    return c;
  }
  if (kind == 13) {
    // Two families of crossing grooves press the scales in.
    vec2 q = vPUv * vec2(1.0, 0.8) / 0.043, d = vec2(q.x + q.y, q.x - q.y) * 0.7071;
    vec2 f = fract(d) - 0.5;
    float groove = max(smoothstep(0.33, 0.49, abs(f.x)), smoothstep(0.33, 0.49, abs(f.y)));
    float skirt = smoothstep(0.02, 0.10, vPUv.y);
    vec2 press = sign(f) * smoothstep(vec2(0.26), vec2(0.44), abs(f)) * (1.0 - smoothstep(vec2(0.46), vec2(0.5), abs(f)) * 0.6);
    vec2 g = vec2(press.x + press.y, press.x - press.y) * 0.7071;
    vec3 dx = dFdx(vWPos), dy = dFdy(vWPos); vec2 ux = dFdx(vPUv), uy = dFdy(vPUv);
    float det = ux.x * uy.y - uy.x * ux.y;
    vec3 T = vec3(0.0), B = vec3(0.0);
    if (abs(det) > 1e-14) { T = normalize((dx * uy.y - dy * ux.y) * sign(det)); B = normalize((dy * ux.x - dx * uy.x) * sign(det)); }
    paintWorldN = normalize(n + (T * g.x + B * g.y) * 0.55 * skirt);
    vec3 c = code * mix(1.0, 0.40, groove * skirt) * (0.86 + 0.30 * tri(p * 0.8, normalize(vRestN)).r);
    float worn = tri(p * 3.0 + floor(d.xyx) * 0.37, normalize(vRestN)).a;
    c *= 0.86 + 0.30 * worn;
    c = mix(c, vec3(0.42, 0.27, 0.12) * shade, uWooden);
    c *= mix(1.0, 0.62, uWet);
    paintGloss = mix(0.22, 0.95, uWet);
    return c;
  }
  // The scarf: thick knit in the owner's colour, cream bands near the end.
  float knit = 0.5 + 0.5 * sin(vPUv.x * 520.0 + sin(vPUv.y * 420.0) * 1.3), rib = 0.5 + 0.5 * sin(vPUv.y * 420.0);
  float band = clamp(code.g / max(code.r, 0.02), 0.0, 1.0);
  vec3 c = mix(uScarf, vec3(0.86, 0.74, 0.53), band) * shade;
  c *= mix(1.0, 0.84 + 0.20 * knit * 0.6 + 0.14 * rib, near);
  c *= mix(vec3(0.88, 0.88, 0.98), vec3(1.10, 1.06, 1.0), texture2D(uDetail, p.xy * 1.4 + p.z).r);
  c *= mix(1.0, 0.68, uWet);
  paintWorldN = normalize(n + normalize(cross(n, vec3(0.0, 1.0, 0.01))) * (knit - 0.5) * 0.12 * near);
  paintGlow = c * pow(1.0 - facing, 2.5) * uRimCol * 0.16;
  return c;
}
`;

interface Dye { uCoat: { value: Color }; uCoatDark: { value: Color }; uBelly: { value: Color }; uScarf: { value: Color }; uWet: { value: number }; uMud: { value: number }; uWooden: { value: number }; /** 1 draws nothing but the right arm. */ uArm: { value: number } }

function coatMaterial(): { material: MeshLambertMaterial; dye: Dye } {
  const dye: Dye = { uCoat: { value: new Color() }, uCoatDark: { value: new Color() }, uBelly: { value: new Color() }, uScarf: { value: new Color() }, uWet: { value: 0 }, uMud: { value: 0 }, uWooden: { value: 0 }, uArm: { value: 0 } };
  const material = makePaint({ local: true, gobo: 0.45 }), shared = material.onBeforeCompile;
  material.onBeforeCompile = (s, gl) => {
    shared.call(material, s, gl);
    Object.assign(s.uniforms, dye);
    s.vertexShader = s.vertexShader
      .replace('void main() {', 'varying vec3 vRestN, vFlow; varying float vKeep; uniform float uArm;\nvoid main() {')
      .replace('#include <fog_vertex>', `#include <fog_vertex>
        #ifdef USE_SKINNING
          // Bent over the edge of the nest, it sees its own arm and not the back of its own head.
          vKeep = uArm > 0.5 && (skinIndex.x < ${joint('armR')}.0 - 0.5 || skinIndex.x > ${joint('thumbR')}.0 + 0.5) ? 0.0 : 1.0;
        #else
          vKeep = 1.0;
        #endif`)
      .replace('#include <skinnormal_vertex>', `#include <skinnormal_vertex>
        vRestN = normal;
        vec3 lie = vec3(position.x * 0.8, position.y > 0.96 ? -0.3 : -1.0, position.y > 0.96 ? -1.0 : -0.32);
        lie -= normal * dot(lie, normal);
        #ifdef USE_SKINNING
          lie = mat3(skinMatrix) * lie;
        #endif
        vFlow = mat3(modelMatrix) * lie;`);
    s.fragmentShader = s.fragmentShader
      .replace('void main() {', `${COAT_GLSL}\nvarying float vKeep;\nvoid main() { if (vKeep < 0.97) discard;`)
      .replace('diffuseColor.rgb = paintSurface(diffuseColor.rgb);', 'diffuseColor.rgb = beaverSurface(diffuseColor.rgb);');
  };
  material.customProgramCacheKey = () => 'beaver';
  return { material, dye };
}

// ---------------------------------------------------------------- poses

/** Every number an animation may move. Angles in radians, hands and feet as points in model space. */
const REST = {
  x: 0, y: 0, z: 0, pitch: 0, yaw: 0, roll: 0, stretch: 1,
  bend: 0, twist: 0, sideways: 0,
  headPitch: 0, headYaw: 0, headRoll: 0, gaze: 1,
  handXL: 0.215, handYL: 0.425, handZL: 0.175, aimXL: -0.4, aimYL: -0.6, aimZL: 0.7, palmXL: -0.7, palmYL: -0.3, palmZL: -0.6, curlL: 0.42, holdL: 0, elbowL: 0,
  handXR: -0.215, handYR: 0.425, handZR: 0.175, aimXR: 0.4, aimYR: -0.6, aimZR: 0.7, palmXR: 0.7, palmYR: -0.3, palmZR: -0.6, curlR: 0.42, holdR: 0, elbowR: 0,
  footXL: 0.165, footYL: 0.062, footZL: -0.012, footPitchL: 0, footOutL: 0.12, toeL: 0, looseL: 0,
  footXR: -0.165, footYR: 0.062, footZR: -0.012, footPitchR: 0, footOutR: 0.12, toeR: 0, looseR: 0,
  tail: 0, tailYaw: 0, tailCurl: 0, tailTwist: 0, tailHard: 0,
  jaw: 0, snout: 0, puff: 0, lidL: 0, lidR: 0, browUp: 0.15, browTilt: -0.12, wide: 0, ears: 0,
  gripX: 0, gripY: 0.55, gripZ: 0.36, gripRoll: 0, gripYaw: 0, gripTilt: 0,
};
type Figure = typeof REST;
const KEYS = Object.keys(REST) as (keyof Figure)[];

/** What an animation knows about the moment. */
interface Moment { t: number; clock: number; phase: number; speed: number; vy: number; charge: number; /** Positive to the left here, as angles are. */ lean: number; turn: number; girth: number; /** Still on the way down. */ falling: boolean; afloat: boolean; /** Where the right paw should be, in model space. */ paw: V3 | null; breath: number; wave: number; gasp: number }

const wave = (v: number) => Math.sin(v * TAU);
const bump = (a: number, b: number, v: number) => (v <= a || v >= b ? 0 : Math.sin(((v - a) / (b - a)) * Math.PI));
/** A knock that rings and dies away. */
const ring = (t: number, hz: number, fade: number) => (t < 0 ? 0 : Math.exp(-t * fade) * Math.cos(t * hz * TAU));

/** Put a paw somewhere. x, aim.x and palm.x count outward, so both sides read the same. */
function reach(f: Figure, side: Side, p: V3, aim: V3, palm: V3, curl: number, hold = 0, elbow = 0): void {
  const x = side === 'L' ? 1 : -1;
  f[`handX${side}`] = p[0] * x; f[`handY${side}`] = p[1]; f[`handZ${side}`] = p[2];
  f[`aimX${side}`] = aim[0] * x; f[`aimY${side}`] = aim[1]; f[`aimZ${side}`] = aim[2];
  f[`palmX${side}`] = palm[0] * x; f[`palmY${side}`] = palm[1]; f[`palmZ${side}`] = palm[2];
  f[`curl${side}`] = curl; f[`hold${side}`] = hold; f[`elbow${side}`] = elbow;
}
function step(f: Figure, side: Side, p: V3, pitch = 0, out = 0.12, toe = 0, loose = 0): void {
  f[`footX${side}`] = p[0] * (side === 'L' ? 1 : -1); f[`footY${side}`] = p[1]; f[`footZ${side}`] = p[2];
  f[`footPitch${side}`] = pitch; f[`footOut${side}`] = out; f[`toe${side}`] = toe; f[`loose${side}`] = loose;
}
/** Close both paws on the log at the grip. `round` is where the palm sits: 0 on top, positive over the far side, PI underneath. */
function grasp(f: Figure, m: Moment, apart: number, round: number, under = false, elbow = 0): void {
  const r = m.girth, c = Math.cos(f.gripYaw), s = Math.sin(f.gripYaw);
  for (const [side, x] of SIDES) {
    const cx = f.gripX + apart * x * c, cz = f.gripZ - apart * x * s, cy = f.gripY + apart * x * Math.sin(f.gripTilt);
    const out = [0, Math.cos(round), Math.sin(round)] as const, d = under ? -1 : 1, along = [0, -Math.sin(round) * d, Math.cos(round) * d] as const;
    const lift = r + (under ? 0.052 : 0.027), back = 0.046, tuck = under ? 0.3 : 0;
    reach(f, side, [(cx + 0.012 * x) * x, cy + out[1] * lift - along[1] * back, cz + out[2] * lift - along[2] * back], [-0.12, along[1] - out[1] * tuck, along[2] - out[2] * tuck], [0, -out[1] - along[1] * tuck, -out[2] - along[2] * tuck], clamp(0.06 / (r + 0.014), 0.15, 1.3), 1, elbow);
  }
}

const WALK_DUTY = 0.58, GALLOP = 3.6;
const stride = (speed: number) => clamp(0.11 + 0.17 * speed, 0.11, 0.4);
/** Cycles a second that keep a planted foot still on the ground. */
const paceOf = (speed: number) => (speed * WALK_DUTY) / stride(speed);
const boundOf = (speed: number) => (speed * 0.23) / 0.4;

/** One foot of a waddle at its own phase: planted and carried back, then a quick lift through. */
function waddleFoot(f: Figure, side: Side, phase: number, m: Moment, width = 0.15, ahead = 0, scale = 1): void {
  const p = ((phase % 1) + 1) % 1, T = stride(m.speed) * scale, high = 0.05 + 0.03 * smoothstep(0.5, 3, m.speed);
  if (p < WALK_DUTY) {
    const q = p / WALK_DUTY, heel = smoothstep(0.68, 1, q);
    step(f, side, [width, LEG.ankle[1], ahead + T * (0.5 - q) + LEG.ankle[2]], heel * 0.5 - (1 - smoothstep(0, 0.16, q)) * 0.3, 0.16, -heel * 0.5);
  } else {
    const q = (p - WALK_DUTY) / (1 - WALK_DUTY), e = q * q * (3 - 2 * q);
    step(f, side, [width + 0.02 * Math.sin(q * Math.PI), LEG.ankle[1] + 0.02 * (1 - q) + high * Math.sin(Math.PI * Math.pow(q, 0.8)), ahead + T * (e - 0.5) + LEG.ankle[2]], lerp(0.7, -0.32, e), 0.2, 0.25 * Math.sin(q * Math.PI));
  }
}

/** Hips and shoulders of the waddle, shared by walking, carrying and shoving. */
function waddle(f: Figure, m: Moment, amount = 1): void {
  const go = smoothstep(0.05, 1.1, m.speed) * amount, p = m.phase, brisk = smoothstep(1.6, 3.6, m.speed);
  const left = Math.cos((p - WALK_DUTY / 2) * TAU);
  f.x += 0.034 * left * go;
  f.roll += -8 * RAD * left * go * (1 - 0.35 * brisk) - m.lean * 7 * RAD * go;
  f.yaw += -9 * RAD * Math.cos(p * TAU) * go;
  f.twist += 13 * RAD * Math.cos(p * TAU) * go;
  f.sideways += 5 * RAD * left * go;
  f.y += (-0.016 - 0.013 * Math.cos((p - 0.04) * 2 * TAU) * (1 + brisk)) * go;
  f.stretch *= 1 - 0.018 * Math.cos((p - 0.09) * 2 * TAU) * go * (1 + brisk);
  f.pitch += (4 + 11 * brisk) * RAD * go;
  f.headRoll += 2.5 * RAD * left * go;
  f.headPitch += 1.6 * RAD * Math.cos((p - 0.12) * 2 * TAU) * go;
  f.tailYaw += 15 * RAD * Math.cos((p - 0.12) * TAU) * go;
  f.tail += 4 * RAD * Math.cos((p - 0.16) * 2 * TAU) * go;
  f.tailTwist += 9 * RAD * left * go;
  f.ears += 0.12 * go * Math.cos((p - 0.2) * 2 * TAU) - 0.25 * brisk;
}

type Act = (f: Figure, m: Moment) => void;

const stand: Act = (f, m) => {
  const breath = wave(m.clock * 0.27);
  f.stretch *= 1 + 0.011 * breath;
  f.bend += -0.02 * breath;
  // Weight drifts from foot to foot, slowly and never evenly.
  const drift = Math.sin(m.clock * 0.43) * 0.65 + Math.sin(m.clock * 0.71 + 2) * 0.35;
  f.x += 0.014 * drift; f.roll += -0.022 * drift; f.sideways += 0.02 * drift;
  // Look somewhere, stay a while, look somewhere else.
  const beat = m.clock / 2.7, n = Math.floor(beat), glance = (k: number) => noise3(k, 3, 9) * 2 - 1, e = smoothstep(0, 0.16, beat - n);
  f.headYaw += lerp(glance(n - 1), glance(n), e) * 0.62; f.headPitch += lerp(glance(n + 30), glance(n + 31), e) * 0.13; f.headRoll += lerp(glance(n + 60), glance(n + 61), e) * 0.13;
  f.twist += lerp(glance(n - 1), glance(n), smoothstep(0, 0.3, beat - n)) * 0.1;
  const sniff = noise3(n, 5, 2) > 0.45 ? bump(0.35, 0.8, beat - n) : 0;
  f.headPitch += -0.14 * sniff; f.snout += sniff * wave(m.clock * 6.5) * 0.16;
  f.handYL += 0.006 * breath; f.handYR += 0.006 * breath; f.tail += 0.03 * breath; f.tailYaw += 0.06 * Math.sin(m.clock * 0.9);
  // Turning on the spot takes little steps.
  const turning = smoothstep(0.3, 1.5, Math.abs(m.turn));
  for (const [side, x] of SIDES) { const p = bump(0, 0.5, (m.phase + (x > 0 ? 0 : 0.5)) % 1); f[`footY${side}`] += 0.045 * p * turning; f[`footPitch${side}`] += 0.2 * p * turning; f.roll += 0.05 * x * p * turning; }
};

const walk: Act = (f, m) => {
  const go = smoothstep(0.03, 0.4, m.speed), brisk = smoothstep(1.6, 3.6, m.speed);
  waddle(f, m);
  waddleFoot(f, 'L', m.phase, m); waddleFoot(f, 'R', m.phase + 0.5, m);
  for (const [side, x] of SIDES) {
    const s = Math.cos(m.phase * TAU) * x * go;
    reach(f, side, [0.262 - 0.012 * s + 0.03 * brisk, 0.425 + 0.02 * Math.abs(s) + 0.06 * brisk, 0.125 - (0.095 + 0.04 * brisk) * s], [-0.22, -0.72 + 0.5 * brisk, 0.66 - 0.35 * s], [-0.86, -0.1, -0.35], 0.45, 0, 0.1 + 0.2 * brisk);
  }
};

const gallop: Act = (f, m) => {
  const p = m.phase, arc = Math.cos((p - 0.86) * TAU), T = 0.4;
  f.pitch = (62 - 9 * Math.cos((p - 0.12) * TAU)) * RAD;
  f.bend = (8 + 20 * arc) * RAD;
  f.y = 0.005 + 0.05 * Math.cos((p - 0.37) * 2 * TAU);
  f.z = -0.2 + 0.03 * Math.cos((p - 0.3) * TAU);
  f.stretch = 1.02 - 0.05 * arc;
  f.roll = -m.lean * 14 * RAD - m.turn * 0.05;
  f.headPitch = (7 + 6 * Math.cos((p - 0.62) * TAU)) * RAD; f.gaze = 0.5;
  for (const [side, x] of SIDES) {
    const h = (((p - (x > 0 ? 0 : 0.06)) % 1) + 1) % 1, a = (((p - 0.44 - (x > 0 ? 0.07 : 0)) % 1) + 1) % 1;
    if (h < 0.23) step(f, side, [0.15, LEG.ankle[1] + 0.03 * smoothstep(0.12, 0.23, h), -0.05 + T * (0.5 - h / 0.23)], 0.5 * smoothstep(0.1, 0.23, h), 0.12, -0.4 * smoothstep(0.1, 0.23, h));
    else { const q = (h - 0.23) / 0.77, e = smoothstep(0.1, 0.95, q); step(f, side, [0.15 + 0.035 * Math.sin(q * Math.PI), LEG.ankle[1] + 0.03 * (1 - q) + 0.13 * Math.sin(Math.PI * Math.pow(q, 0.75)), -0.05 + T * (e - 0.5) - 0.1 * bump(0, 0.45, q)], lerp(1.1, -0.35, smoothstep(0, 0.8, q)), 0.14, 0.4 * Math.sin(q * Math.PI)); }
    if (a < 0.25) reach(f, side, [0.115, 0.068 + 0.03 * smoothstep(0.16, 0.25, a), 0.27 + 0.36 * (0.5 - a / 0.25)], [0.05, -0.2 - 0.8 * smoothstep(0.12, 0.25, a), 1], [0, -1, -0.1], 0.02, 1, 0.1);
    else { const q = (a - 0.25) / 0.75, e = smoothstep(0.1, 0.95, q); reach(f, side, [0.125, 0.098 + 0.17 * Math.sin(Math.PI * Math.pow(q, 0.8)), 0.27 + 0.36 * (e - 0.5) + 0.08 * bump(0.5, 1, q)], [0, -0.9 + 1.1 * smoothstep(0.2, 0.7, q), 1], [0, -1, -0.4], 0.35 * Math.sin(q * Math.PI), 1, 0.1); }
  }
  f.tail = (-14 + 26 * Math.cos((p - 0.5) * TAU)) * RAD; f.tailYaw = -m.lean * 0.35; f.tailCurl = 0.05;
  f.ears = -0.75; f.browTilt = 0.3; f.jaw = 0.12 + 0.1 * Math.cos((p - 0.6) * TAU);
};

const swim: Act = (f, m) => {
  const go = smoothstep(0.15, 1.3, m.speed), hz = 1.1 + 0.42 * m.speed, k = m.clock * hz;
  f.pitch = lerp(26, 77, go) * RAD; f.bend = lerp(4, -14, go) * RAD;
  f.y = lerp(-0.05, 0.12, go) + 0.018 * wave(k * 0.5) * (1.3 - go); f.z = -0.21 * go;
  f.roll = -m.lean * 0.28 - m.turn * 0.08 + 0.05 * wave(k); f.yaw = 0.07 * wave(k); f.twist = -0.11 * wave(k);
  f.headPitch = -9 * RAD * go; f.headRoll = -0.05 * wave(k); f.gaze = 0.8;
  for (const [side, x] of SIDES) {
    const s = wave(k + (x > 0 ? 0 : 0.5));
    step(f, side, [0.15 + 0.02 * (1 - go), lerp(0.09, 0.075, go) + 0.03 * wave(k + 0.25 + (x > 0 ? 0 : 0.5)), lerp(0.05, -0.02, go) + 0.12 * s], (lerp(24, 62, go) + 34 * -s) * RAD, 0.28, 0.35 * s, 1);
    const c = wave(m.clock * 1.35 + (x > 0 ? 0 : 0.5)), d = Math.cos((m.clock * 1.35 + (x > 0 ? 0 : 0.5)) * TAU);
    const tread: V3 = [0.3, 0.46 + 0.06 * c, 0.2 + 0.07 * d];
    reach(f, side, [lerp(tread[0], 0.085, go), lerp(tread[1], 0.505, go), lerp(tread[2], 0.205, go)], [lerp(0.3, -0.35, go), lerp(-0.2, 0.35, go), 0.8], [-0.5, -0.7, -0.4], lerp(0.12, 0.7, go), 0, 0.25 * (1 - go));
  }
  const s = m.clock * (0.85 + 0.38 * m.speed);
  f.tail = (-19 + lerp(9, 24, go) * wave(s)) * RAD; f.tailCurl = 0.13 * wave(s - 0.22) * go; f.tailYaw = -m.turn * 0.16 - m.lean * 0.3 + 0.1 * wave(k * 0.5);
  f.ears = -0.2; f.snout = 0.05 * wave(m.clock * 1.1);
};

const air: Act = (f, m) => {
  const up = clamp(m.vy / 6), down = clamp(-m.vy / 7), top = 1 - Math.max(up, down);
  f.stretch = 1 + 0.10 * up + 0.05 * down; f.pitch = (10 * up - 12 * down) * RAD; f.bend = (-14 * up + 16 * top) * RAD;
  f.headPitch = (-22 * up + 24 * down) * RAD; f.roll = -m.lean * 0.3;
  const k = m.clock * 2.1;
  for (const [side, x] of SIDES) {
    const s = wave(k + (x > 0 ? 0 : 0.5));
    reach(f, side, [0.27 + 0.13 * down + 0.05 * top, lerp(lerp(0.52, 0.36, up), 0.80, down) + 0.03 * s, lerp(0.16, -0.08, up) - 0.05 * down], [0.55, -0.7 * up + 1.0 * down, 0.35 * (1 - up)], [-0.4, -0.75, -0.2], 0.1, 0, 0.3 + 0.5 * down);
    step(f, side, [0.165 + 0.02 * down, 0.045 + 0.10 * top + 0.03 * s * (1 - up), -0.05 * up + 0.10 * down + 0.04 * s], (48 * up - 26 * down) * RAD, 0.2, 0.35 * down, 1);
  }
  f.tail = (-46 * up + 42 * down + 6 * top) * RAD; f.tailCurl = 0.12 * down - 0.1 * up;
  f.ears = 0.5 * down - 0.6 * up; f.wide = 0.5 * down + 0.25 * up; f.browUp = 0.7 * down + 0.3; f.jaw = 0.25 * up + 0.35 * down;
};

const flail: Act = (f, m) => {
  const k = m.clock * 2.9, j = m.clock * 2.35;
  f.stretch = 1.02 + 0.03 * wave(k * 2); f.pitch = 0.12 * wave(j * 0.5); f.roll = 0.16 * wave(j * 0.5 + 0.2); f.twist = 0.24 * wave(j); f.sideways = -0.12 * wave(j * 0.5 + 0.3); f.bend = -0.12;
  f.headYaw = 0.16 * wave(j + 0.1); f.headPitch = 0.14 + 0.12 * wave(k); f.headRoll = 0.14 * wave(j * 0.5); f.gaze = 0.3;
  for (const [side, x] of SIDES) {
    const a = (k + (x > 0 ? 0 : 0.42)) * TAU;
    // A windmill: the paw goes right round the shoulder and the hand trails behind it.
    reach(f, side, [0.36 + 0.05 * Math.sin(a), 0.63 + 0.24 * Math.cos(a), 0.02 + 0.22 * Math.sin(a)], [0.6, Math.cos(a) * 0.7 + Math.sin(a) * 0.4, Math.sin(a) * 0.7 - Math.cos(a) * 0.4], [-0.35, -Math.sin(a), Math.cos(a)], 0.02, 0, 0.55);
    const b = (j * 1.25 + (x > 0 ? 0 : 0.5)) * TAU;
    step(f, side, [0.19, 0.085 + 0.075 * Math.cos(b), 0.05 + 0.15 * Math.sin(b)], 0.35 - 0.75 * Math.sin(b + 0.7), 0.35, 0.5 * Math.cos(b), 1);
  }
  f.tail = (16 + 32 * wave(k * 0.9)) * RAD; f.tailYaw = 34 * RAD * wave(k * 0.9 + 0.25); f.tailTwist = 0.4 * wave(k * 0.9 + 0.1);
  f.wide = 1; f.browUp = 1; f.browTilt = -0.5; f.jaw = 0.75 + 0.2 * wave(k); f.ears = 0.45 + 0.25 * wave(k);
};

const flop: Act = (f, m) => {
  if (m.falling) {
    f.pitch = 86 * RAD; f.bend = -20 * RAD; f.headPitch = 9 * RAD; f.roll = 0.07 * wave(m.clock * 1.3); f.stretch = 1.05; f.gaze = 0;
    for (const [side, x] of SIDES) {
      const s = wave(m.clock * 5 + x * 0.2);
      reach(f, side, [0.56, 0.69 + 0.02 * s, -0.02 + 0.03 * s], [1, 0.45, -0.3], [0, 0, 1], 0, 0, 0.8);
      step(f, side, [0.25, 0.05, -0.06 + 0.03 * s], 70 * RAD, 0.6, -0.3 + 0.2 * s, 1);
    }
    f.tail = 26 * RAD; f.tailTwist = 0.2 * wave(m.clock * 4); f.wide = 0.7; f.jaw = 0.8; f.browUp = 1; f.ears = -0.96 + 0.28 * wave(m.clock * 8);
    return;
  }
  const t = m.t, squash = ring(t - 0.02, 3.4, 7), h = 0.17 * bump(0.09, 0.47, t) + 0.05 * bump(0.47, 0.72, t);
  const loose = h / 0.17, down = 1 - smoothstep(0, 0.05, h);
  f.pitch = 90 * RAD - 7 * RAD * bump(0.1, 0.5, t); f.z = -0.24; f.y = -0.028 + h - 0.045 * clamp(squash) * down;
  f.stretch = 1 + 0.17 * squash * down - 0.05 * loose; f.bend = (-9 - 26 * loose) * RAD * (1 - 0.3 * smoothstep(0.7, 1.4, t));
  const spent = smoothstep(0.75, 1.3, t), breath = wave(m.clock * 0.5) * spent;
  f.y += 0.006 * breath; f.headPitch = (lerp(-4, 26, spent) + 22 * loose) * RAD; f.headYaw = 0.12 * spent; f.headRoll = 0.3 * spent; f.gaze = 0;
  for (const [side, x] of SIDES) {
    // Limbs arrive late: they droop while the belly is up and smack down after it.
    const w = 0.02 * ring(t - 0.5, 4, 6) * x;
    reach(f, side, [0.385 - 0.05 * loose, 0.655 + 0.05 * loose, 0.165 + 0.1 * loose + w], [1, 0.6, 0.05 + 0.5 * loose], [0, -0.12, 1], 0.05 + 0.25 * loose, 0, 0.75);
    step(f, side, [0.235 - 0.03 * loose, 0.055, 0.145 + 0.09 * loose - w], (72 - 40 * loose) * RAD, 0.55, 0.3 * loose, 1);
  }
  f.tail = (-13 + 48 * bump(0.02, 0.3, t) + 38 * bump(0.3, 0.62, t)) * RAD; f.tailCurl = 0.2 * loose; f.tailHard = 0.5 * (1 - smoothstep(0.6, 0.8, t));
  const shut = 1 - smoothstep(0.28, 0.4, t);
  f.lidL = Math.max(shut, 0.45 * spent); f.lidR = Math.max(shut, 0.72 * spent); f.wide = 0.8 * bump(0.3, 0.8, t); f.browUp = -0.6 * shut + 0.6 * loose; f.browTilt = -0.7 * spent;
  f.jaw = 0.7 * (1 - smoothstep(0.1, 0.6, t)) + 0.12 * spent; f.ears = -0.5 + 1.1 * loose;
};

const ride: Act = (f, m) => {
  const rattle = clamp(m.speed / 8), s = m.clock, shake = (Math.sin(s * 31) * 0.6 + Math.sin(s * 47.3) * 0.4) * rattle, l = m.lean;
  const seat = FIT.saddle.y + FIT.saddle.radius;
  f.y = seat - 0.115 + 0.008 * shake; f.pitch = (15 + 12 * rattle) * RAD; f.roll = -l * 27 * RAD + 0.02 * shake; f.yaw = l * 0.12; f.bend = (12 + 4 * wave(s * 0.8)) * RAD; f.sideways = l * 11 * RAD; f.x = l * 0.05;
  f.stretch = 1 - 0.02 * shake; f.headPitch = -2 * RAD + 0.02 * shake; f.headRoll = -l * 13 * RAD; f.headYaw = l * 0.32 + m.turn * 0.12;
  f.gripY = FIT.saddle.y; f.gripZ = 0.36; f.gripYaw = Math.PI / 2;
  const R = FIT.saddle.radius;
  for (const [side, x] of SIDES) {
    const a = 0.62 - 0.14 * l * x;
    reach(f, side, [Math.sin(a) * (R + 0.027) - Math.cos(a) * 0.032, FIT.saddle.y + Math.cos(a) * (R + 0.027) + Math.sin(a) * 0.032, 0.29 + 0.03 * l * x], [Math.cos(a), -Math.sin(a), 0.45], [-Math.sin(a), -Math.cos(a), 0], 0.34, 1, 0.55 + 0.3 * l * x);
    step(f, side, [0.235, 0.085 + 0.02 * wave(s * 1.3 + x * 0.2) * rattle, 0.135], (-16 + 10 * wave(s * 1.7 + x * 0.25)) * RAD, 0.35, 0.1);
  }
  f.tail = (22 - 12 * rattle + 5 * wave(s * 1.2)) * RAD + 0.05 * shake; f.tailYaw = -l * 0.62; f.tailTwist = l * 0.3;
  f.jaw = 0.3 + 0.35 * rattle; f.wide = 0.35 + 0.4 * rattle; f.browUp = 0.7; f.ears = -0.3 - 0.7 * rattle;
};

const hold: Act = (f, m) => {
  const strain = 0.65 + 0.35 * clamp(m.charge), s = m.clock, shiver = (Math.sin(s * 71) * 0.6 + Math.sin(s * 53.7) * 0.4) * strain, heave = wave(s * 0.42) * strain;
  const full = clamp(m.charge), push = FIT.brace.give[1] * full;
  f.pitch = (31 + 3 * heave) * RAD; f.z = 0.02 + push * 0.8 + 0.012 * heave; f.y = -0.045; f.bend = (13 - 5 * heave) * RAD; f.stretch = 0.985 + 0.012 * heave;
  f.x = 0.004 * shiver; f.roll = 0.03 * wave(s * 0.42 + 0.25) + 0.006 * shiver; f.twist = 0.05 * wave(s * 0.31);
  f.headPitch = (13 - 6 * heave) * RAD; f.headRoll = 0.13 * wave(s * 0.42 + 0.1) + 0.012 * shiver; f.gaze = 0.25;
  f.gripY = FIT.brace.y + FIT.brace.give[0] * full; f.gripZ = FIT.brace.z + push;
  // Palms on the near side, fingers up and over, so whoever stands behind can count them.
  grasp(f, m, 0.365, -1.05, false, 0.55);
  // The back foot loses its hold every so often and scrambles for it.
  const slip = (s * 0.31) % 1, slide = smoothstep(0.55, 0.86, slip) - smoothstep(0.9, 0.98, slip);
  step(f, 'L', [0.185, LEG.ankle[1] + 0.03, -0.17 - 0.05 * heave], 0.5, 0.3, -0.45);
  step(f, 'R', [0.18, LEG.ankle[1] + 0.022 + 0.05 * bump(0.88, 1, slip), -0.02 - 0.12 * slide], 0.36, 0.34, -0.33);
  f.tail = (-27 + 3 * heave) * RAD; f.tailCurl = 0.1; f.tailYaw = 0.05 * wave(s * 0.4);
  f.lidL = f.lidR = 0.34 + 0.4 * clamp(-heave); f.browUp = -0.5; f.browTilt = 0.9; f.jaw = 0.10; f.ears = -0.35 + 0.05 * shiver; f.snout = 0.04 * shiver;
};

const rear: Act = (f, m) => {
  const c = clamp(m.charge), up = c * c * (3 - 2 * c), over = clamp((m.charge - 1) / 0.4), s = m.clock, dip = bump(0, 0.16, m.t);
  const teeter = over * Math.sin(s * 9.5), quake = 0.012 * c * c * Math.sin(s * 66) * (1 - over);
  f.y = 0.062 * up - 0.05 * dip; f.stretch = 1 + 0.10 * up - 0.10 * dip; f.pitch = (-9 * up - 13 * over + 5 * dip) * RAD + 0.05 * over * Math.sin(s * 6.1); f.bend = (-10 * up) * RAD; f.roll = 0.17 * teeter; f.x = 0.05 * teeter;
  f.headPitch = (4 * up - 5 * over) * RAD; f.headRoll = -0.12 * teeter;
  for (const [side, x] of SIDES) {
    const a = (s * 2.6 + (x > 0 ? 0 : 0.5)) * TAU * over;
    reach(f, side, [lerp(0.215, 0.285, up) + 0.09 * over, lerp(0.43, 0.74, up) + 0.13 * over * Math.sin(a), lerp(0.175, 0.13, up) + 0.13 * over * (Math.cos(a) - 1)], [0.25 * up + 0.4 * over, lerp(-0.6, 1, up), lerp(0.7, 0.3, up)], [-0.2, -0.2 * (1 - up), lerp(-0.6, 1, up)], lerp(0.42, 0.12, up), 0, 0.5 * up + 0.3 * over);
    const foot = over * Math.max(0, x * Math.sin(s * 9.5));
    step(f, side, [0.165 + 0.02 * up, LEG.ankle[1] + 0.042 * up + 0.09 * foot, -0.012 + 0.03 * up], 0.52 * up - 0.5 * foot, 0.25, -0.5 * up);
  }
  f.tail = (68 * up - 14 * dip) * RAD + quake; f.tailCurl = 0.10 * up; f.tailYaw = 0.35 * teeter; f.tailHard = 0.25;
  f.wide = 0.35 * up + 0.65 * over; f.browUp = 0.35 * up + 0.6 * over; f.browTilt = 0.6 * up * (1 - over) - 0.6 * over; f.jaw = 0.1 * up + 0.6 * over; f.ears = 0.25 * up - 0.4 * over;
};

const slap: Act = (f, m) => {
  const t = m.t, hit = clamp(t / 0.06), after = t - 0.06, hop = bump(0.08, 0.34, t), calm = smoothstep(0.3, 0.75, t);
  f.y = lerp(0.06, -0.045, hit) * (1 - calm) + 0.085 * hop; f.stretch = 1 + (after < 0 ? lerp(0.10, -0.20, hit) : -0.20 * ring(after, 3.6, 7.5));
  f.pitch = (after < 0 ? lerp(-9, 21, hit) : 21 * ring(after, 2.1, 6)) * RAD; f.bend = (after < 0 ? lerp(-10, 16, hit) : 16 * ring(after, 2.4, 6.5)) * RAD;
  f.headPitch = (after < 0 ? lerp(12, -8, hit) : 26 * ring(after - 0.03, 3, 7)) * RAD;
  for (const [side, x] of SIDES) {
    const fling = bump(0.02, 0.42, t);
    reach(f, side, [0.24 + 0.15 * fling, 0.45 + 0.2 * fling + 0.12 * (1 - hit), 0.16 - 0.06 * fling], [0.2 + 0.6 * fling, -0.5 + 0.8 * fling, 0.6], [-0.5, -0.5, -0.4], 0.4 - 0.35 * fling, 0, 0.6 * fling);
    step(f, side, [0.17 + 0.05 * hop, LEG.ankle[1] + 0.095 * hop, -0.012 + 0.05 * hop * x], 0.5 * hop, 0.2 + 0.3 * hop, 0.4 * hop);
  }
  f.tail = (after < 0 ? lerp(68, -48, hit * hit) : -48 + (after > 0.05 ? 52 * Math.exp(-5.5 * (after - 0.05)) * Math.abs(Math.sin((after - 0.05) * 12)) : 0) + 38 * calm) * RAD;
  f.tailCurl = after < 0 ? lerp(0.1, -0.03, hit) : 0.07 * ring(after, 4, 7); f.tailHard = 1 - smoothstep(0.35, 0.6, t);
  const shut = smoothstep(0.02, 0.05, t) * (1 - smoothstep(0.17, 0.27, t));
  f.lidL = f.lidR = shut; f.wide = 0.8 * bump(0.18, 0.9, t); f.browUp = 0.8 * bump(0.15, 1, t) - 0.7 * shut; f.jaw = 0.5 * bump(0.03, 0.8, t); f.ears = 0.9 * ring(after, 3, 5);
};

/** Down on its own tail, folded under like a stool. */
const sit: Act = (f, m) => {
  const settle = ring(m.t - 0.12, 2.2, 6) * smoothstep(0, 0.15, m.t);
  stand(f, m);
  f.y += -0.052 - 0.012 * settle; f.stretch *= 0.975 - 0.02 * settle; f.pitch += -7 * RAD; f.bend += 5 * RAD; f.z += -0.03;
  for (const [side, x] of SIDES) {
    step(f, side, [0.178, 0.066, 0.125], (-38 + 7 * wave(m.clock * 0.31 + x * 0.2)) * RAD, 0.34, 0.1);
    reach(f, side, [0.135, 0.395 + 0.006 * wave(m.clock * 0.27), 0.232], [-0.75, -0.38, 0.4], [-0.25, -0.2, -0.95], 0.4, 0, 0.15);
  }
  f.tail += -112 * RAD; f.tailCurl += -0.34; f.tailYaw = 0; f.lidL += 0.12; f.lidR += 0.12;
};

const dig: Act = (f, m) => {
  const a = m.clock * TAU * 2.35, scoop = (1 + Math.sin(a)) / 2;
  f.y = -0.07 - 0.095 * scoop; f.pitch = (17 + 26 * scoop) * RAD;
  f.bend = (10 + 9 * scoop) * RAD; f.headPitch = 0.17 - 0.15 * scoop;
  f.tail = -0.18 + scoop * 0.35; f.ears = -0.24; f.browTilt = 0.85; f.jaw = 0.14 * scoop;
  for (const [side, x] of SIDES) {
    const r = a + x * 0.2, pull = Math.cos(r);
    reach(f, side, [0.19 - 0.065 * pull, 0.24 - 0.15 * Math.sin(r), 0.28 + 0.19 * pull],
      [0.1, -0.78, 0.6], [-0.43, -0.4, -0.7], 0.55 - pull * 0.34, 0, 0.44);
    step(f, side, [0.19, LEG.ankle[1], -0.07 + x * 0.06], 0.18);
  }
};

const chew: Act = (f, m) => {
  const s = m.clock, bite = wave(s * 5), nibble = Math.max(0, bite), along = Math.sin(s * 1.15);
  sit(f, m);
  f.headYaw = 0.16 * along; f.headPitch = (15 + 2.5 * bite) * RAD; f.headRoll = 0.05 * along; f.pitch -= 4 * RAD; f.gaze = 0; f.twist = -0.07 * along; f.bend += 4 * RAD;
  f.gripX = -0.05 * along; f.gripY = 0.675 - m.girth * 0.92 + 0.004 * bite; f.gripZ = 0.29 + m.girth * 0.55; f.gripRoll = -s * 1.7; f.gripTilt = 0.035 * along;
  grasp(f, m, 0.235, Math.PI * 0.72, true, 0.35);
  // Paws let go in turn to roll the log on.
  const turnL = bump(0, 0.3, (s * 0.9) % 1), turnR = bump(0.5, 0.8, (s * 0.9) % 1);
  f.curlL *= 1 - 0.7 * turnL; f.curlR *= 1 - 0.7 * turnR; f.handYL -= 0.022 * turnL; f.handYR -= 0.022 * turnR; f.handZL -= 0.02 * turnL; f.handZR -= 0.02 * turnR;
  f.jaw = 0.12 + 0.5 * nibble; f.snout = -0.13 * bite; f.lidL = f.lidR = 0.3; f.browUp = 0.15 + 0.12 * bite; f.browTilt = 0.15; f.ears += 0.07 * bite;
};

const carry: Act = (f, m) => {
  const go = smoothstep(0.03, 0.4, m.speed), peek = Math.sin(m.clock * 1.9), side = Math.sign(peek) * Math.pow(Math.abs(peek), 0.45), heft = wave(m.clock * 0.5);
  waddle(f, m, 1.15);
  if (go > 0.01) { waddleFoot(f, 'L', m.phase, m, 0.17, 0.03, 0.9); waddleFoot(f, 'R', m.phase + 0.5, m, 0.17, 0.03, 0.9); }
  else for (const s of ['L', 'R'] as const) step(f, s, [0.18, LEG.ankle[1], 0.02], 0, 0.25);
  f.pitch = (-11 + 1.4 * heft) * RAD; f.bend = -4 * RAD; f.z += -0.02; f.y += -0.014;
  f.gripY = 0.53 + f.y * 0.6 + 0.006 * heft; f.gripZ = 0.215 + m.girth; f.gripX = f.x * 0.7; f.gripTilt = 0.05 * peek + f.roll * 0.6;
  grasp(f, m, 0.2, Math.PI * 0.72, true, 0.25);
  f.headYaw = 0.34 * side; f.headRoll = -0.26 * side; f.headPitch = (6 - 3 * Math.abs(side)) * RAD; f.twist += 0.05 * side; f.gaze = 0.35;
  f.tail += 3 * RAD; f.browUp = 0.35; f.browTilt = -0.25; f.jaw = 0.06; f.lidL = f.lidR = 0.1;
};

const shove: Act = (f, m) => {
  const s = m.clock, push = wave(s * 0.7), k = s * 2.4;
  f.pitch = (43 + 3 * push) * RAD; f.z = -0.2 + 0.016 * push; f.y = -0.012; f.bend = 6 * RAD; f.stretch = 1.02 + 0.02 * push; f.roll = 0.05 * wave(k); f.twist = 0.08 * wave(k + 0.1);
  f.headPitch = (24 - 5 * push) * RAD; f.headRoll = 0.1 * wave(k * 0.5); f.gaze = 0;
  for (const [side, x] of SIDES) {
    reach(f, side, [0.15, 0.62 + 0.012 * push, FIT.shove - 0.03], [0.12, 1, 0.1], [0, 0.05, 1], 0.05, 1, 0.45);
    // Feet run on the spot: a long skid back, then a snatch forward.
    const p = (((k + (x > 0 ? 0 : 0.5)) % 1) + 1) % 1, skid = p < 0.66 ? p / 0.66 : 1 - (p - 0.66) / 0.34;
    step(f, side, [0.17 + 0.02 * wave(p), LEG.ankle[1] + 0.03 + 0.055 * bump(0.66, 1, p), -0.13 - 0.2 * skid], 0.35 + 0.4 * skid, 0.2, -0.3 - 0.3 * skid);
  }
  f.tail = (-8 + 14 * wave(k)) * RAD; f.tailYaw = 0.3 * wave(k * 0.5); f.lidL = f.lidR = 0.42 + 0.2 * push; f.browTilt = 0.9; f.browUp = -0.5; f.jaw = 0.1; f.ears = -0.4;
};

const greet: Act = (f, m) => {
  const e = smoothstep(0, 0.22, m.t), k = m.clock * 2.3, s = wave(k), late = wave(k - 0.14);
  stand(f, m);
  f.headYaw *= 0.25; f.headRoll = 0.13 * e + 0.03 * s; f.headPitch = -0.05; f.roll += -0.07 * e; f.sideways += -0.09 * e; f.x += 0.03 * e; f.y += 0.012 * Math.abs(s) * e; f.stretch *= 1 + 0.02 * e;
  reach(f, 'R', [0.35 + 0.05 * s, 0.86, 0.09], [0.18 + 0.5 * late, 1, 0.12], [0.05, -0.12, 1], 0.04, 0, 0.35);
  f.footYR += 0.03 * e; f.footPitchR = 0.34 * e; f.toeR = -0.3 * e;
  f.tail += (10 + 9 * wave(k)) * RAD; f.tailYaw += 0.2 * wave(k * 0.5); f.browUp = 0.9 * e; f.jaw = 0.38 * e; f.ears = 0.25 * e;
};

/** Nose to tail in 0.9 s: the same twist passes down the body, each part a little later. */
const shake: Act = (f, m) => {
  const t = m.t, twist = (start: number) => { const q = (t - start) / 0.52; return q <= 0 || q >= 1 ? 0 : Math.sin(q * Math.PI) * Math.sin((t - start) * 8.6 * TAU); };
  const brace = smoothstep(0, 0.08, t) * (1 - smoothstep(0.8, 1.05, t));
  f.y = -0.045 * brace; f.pitch = 24 * RAD * brace; f.stretch = 1 - 0.05 * brace; f.z = -0.05 * brace;
  f.headRoll = 0.95 * twist(0); f.headPitch = 0.16 * brace; f.sideways = 0.34 * twist(0.1); f.twist = 0.3 * twist(0.13); f.roll = 0.32 * twist(0.24); f.yaw = 0.16 * twist(0.26);
  f.tailYaw = 0.85 * twist(0.36); f.tailTwist = 1.1 * twist(0.38); f.tail = 12 * RAD * brace; f.tailHard = 0.5; f.gaze = 1 - brace;
  for (const [side, x] of SIDES) { const w = twist(0.16) * x; reach(f, side, [0.27 + 0.07 * w, 0.42 + 0.05 * w, 0.2], [0.1, -0.7, 0.6], [-0.7, -0.4, -0.4], 0.2, 0, 0.35); step(f, side, [0.195, LEG.ankle[1], 0.01], 0, 0.3); }
  f.ears = -0.3 * brace + 0.9 * twist(0.05); f.lidL = f.lidR = brace; f.snout = 0.3 * twist(0.02); f.jaw = 0.22 * brace; f.browUp = 0.5 * bump(0.85, 1.4, t);
};

const dizzy: Act = (f, m) => {
  const k = m.clock * 0.95, s = wave(k), c = Math.cos(k * TAU);
  f.x = 0.03 * s; f.roll = 0.09 * -s; f.pitch = 0.08 * c; f.bend = 0.05; f.twist = 0.12 * wave(k * 0.5); f.y = -0.02; f.sideways = 0.08 * s;
  f.headRoll = 0.36 * s; f.headPitch = 0.24 * c + 0.08; f.headYaw = 0.12 * wave(k + 0.1); f.gaze = 0;
  for (const [side, x] of SIDES) {
    reach(f, side, [0.33 + 0.03 * s * x, 0.47 + 0.05 * wave(k + 0.2 * x), 0.12 + 0.05 * c], [0.5, -0.7, 0.3], [-0.4, -0.7, -0.2], 0.25, 0, 0.45);
    const p = bump(0, 0.35, (k + (x > 0 ? 0.1 : 0.6)) % 1);
    step(f, side, [0.195 + 0.03 * p, LEG.ankle[1] + 0.045 * p, -0.012 + 0.04 * wave(k * 0.5) * x], 0.2 * p, 0.4);
  }
  f.tail = -10 * RAD; f.tailYaw = 0.3 * wave(k - 0.2); f.lidL = 0.52 + 0.2 * s; f.lidR = 0.28 - 0.2 * s; f.wide = 0.25; f.browUp = 0.5 * s; f.browTilt = -0.8; f.jaw = 0.3; f.ears = 0.3 * c - 0.2;
};

// ---- out in the valley

/** On its belly and very pleased about it: chin up, arms out, feet in the air, the tail for a rudder. With the brake on, everything goes down and digs in. */
const slide: Act = (f, m) => {
  const fast = smoothstep(2, 15, m.speed), s = m.clock, buzz = (Math.sin(s * 43) * 0.6 + Math.sin(s * 67.3) * 0.4) * (0.25 + 0.75 * fast), dig = clamp(m.charge), dive = 1 - smoothstep(0, 0.2, m.t), k = s * (1.6 + 1.2 * fast);
  f.pitch = (88 - 9 * dig + 1.6 * buzz) * RAD; f.bend = (-20 - 9 * fast - 8 * dig) * RAD; f.z = -0.24; f.y = -0.03 + 0.014 * buzz + 0.05 * dive; f.stretch = 1.03 + 0.05 * dive - 0.03 * dig;
  f.roll = m.lean * 30 * RAD + 0.02 * buzz; f.sideways = m.lean * 9 * RAD; f.twist = -0.1 * m.lean;
  f.headPitch = (-9 + 7 * dig + 2 * wave(k * 0.5)) * RAD; f.headRoll = -m.lean * 0.3 + 0.04 * buzz; f.headYaw = -m.lean * 0.34; f.gaze = 0.35;
  for (const [side, x] of SIDES) {
    // The arm on the inside of the turn drags like an oar. The other one is thrown up.
    const inside = clamp(m.lean * x), outside = clamp(-m.lean * x), flap = wave(k + (x > 0 ? 0 : 0.35)) * (0.35 + 0.65 * fast);
    reach(f, side, [0.5 - 0.06 * fast + 0.04 * outside - 0.2 * dig, 0.74 + 0.11 * fast + 0.2 * dig - 0.05 * inside + 0.4 * dive, -0.02 - 0.05 * flap - 0.2 * outside + 0.13 * inside + 0.16 * dig], [1 - 0.55 * dive - 0.5 * dig, 0.45 + 0.4 * fast + 0.6 * dive, -0.22 - 0.3 * outside + 0.35 * dig], [0, -0.1, 1], 0.02 + 0.3 * dig, 0, 0.7);
    const kick = wave(k * 1.15 + (x > 0 ? 0.25 : 0.75));
    step(f, side, [0.2 + 0.05 * fast, 0.085 + 0.03 * kick, -0.13 - 0.06 * kick - 0.05 * fast + 0.2 * dig], (82 + 22 * kick - 45 * dig) * RAD, 0.42 + 0.2 * dig, -0.3 + 0.35 * kick, 1);
  }
  f.tail = (2 + 7 * wave(k * 0.9) * (0.4 + fast) - 40 * dig) * RAD; f.tailYaw = -m.lean * 0.75; f.tailTwist = m.lean * 0.5 + 0.12 * wave(k * 1.3); f.tailCurl = 0.05 - 0.12 * dig; f.tailHard = 0.35 * dig;
  f.jaw = 0.34 + 0.42 * fast + 0.06 * buzz; f.wide = 0.35 + 0.5 * fast; f.browUp = 0.6 + 0.3 * fast; f.browTilt = -0.2 + 0.8 * dig; f.ears = -0.55 - 0.5 * fast + 0.1 * buzz; f.snout = 0.05 * buzz;
};

/** Going down a face it meant to go up: running as hard as it can, the wrong way. */
const slip: Act = (f, m) => {
  const k = m.clock * 4.4;
  f.pitch = (48 + 3 * wave(k)) * RAD; f.bend = (9 + 7 * wave(k * 2)) * RAD; f.z = -0.16; f.y = -0.03 + 0.012 * wave(k * 2); f.roll = 0.07 * wave(k); f.twist = 0.16 * wave(k + 0.25);
  f.headPitch = -14 * RAD; f.headRoll = 0.1 * wave(k * 0.5); f.gaze = 0.2;
  for (const [side, x] of SIDES) {
    const p = (((k + (x > 0 ? 0 : 0.5)) % 1) + 1) % 1, back = p < 0.6 ? p / 0.6 : 1 - (p - 0.6) / 0.4, up = bump(0.6, 1, p);
    reach(f, side, [0.17, 0.36 + 0.16 * (1 - back) + 0.1 * up, 0.46 - 0.12 * back], [0.1, 0.35, 1], [0, -0.9, 0.35], 0.75 * back, 1, 0.3);
    step(f, side, [0.18, LEG.ankle[1] + 0.02 + 0.08 * bump(0.1, 0.5, p), -0.06 - 0.24 * (1 - back)], 0.3 + 0.7 * (1 - back), 0.24, -0.3);
  }
  f.tail = (-6 + 18 * wave(k)) * RAD; f.tailYaw = 0.5 * wave(k * 0.5); f.wide = 0.7; f.browUp = 0.8; f.browTilt = -0.55; f.jaw = 0.4; f.ears = -0.5;
};

/** All of it tucked into one ball, over once, and up. */
const roll: Act = (f, m) => {
  const q = clamp(m.t / 0.64), ball = smoothstep(0, 0.14, m.t) * (1 - smoothstep(0.74, 1, q));
  f.pitch = 30 * RAD * ball; f.bend = 56 * RAD * ball; f.y = 0.05 * Math.sin(q * Math.PI) - 0.02 * ball; f.stretch = 1 - 0.13 * ball; f.headPitch = 64 * RAD * ball; f.gaze = 0;
  for (const [side] of SIDES) { reach(f, side, [0.2, 0.3, 0.27], [-0.5, -0.5, 0.6], [-0.4, 0.2, -0.9], 0.5, 0, 0.6); step(f, side, [0.16, lerp(LEG.ankle[1], 0.2, ball), 0.14 * ball], -20 * RAD * ball, 0.2, 0.2, ball); }
  f.tail = 64 * RAD * ball; f.tailCurl = 0.42 * ball; f.lidL = f.lidR = 0.92 * ball; f.jaw = 0.1; f.ears = -0.7 * ball; f.browTilt = 0.6 * ball;
};

/** Hanging from the stem of a leaf by both paws. The top half is brave. The bottom half is walking. */
const glide: Act = (f, m) => {
  const s = m.clock, sway = wave(s * 0.36), catching = 1 - smoothstep(0, 0.4, m.t), up = clamp(m.vy / 6), k = s * (0.75 + 0.9 * clamp(Math.abs(m.lean)) + 0.5 * up), fast = smoothstep(4, 10, m.speed);
  f.stretch = 1.05 + 0.1 * catching - 0.03 * up; f.pitch = (3 + 15 * fast + 3 * sway) * RAD; f.bend = (-7 - 8 * fast) * RAD; f.y = 0.02 - 0.05 * catching; f.roll = m.lean * 9 * RAD + 0.03 * sway; f.sideways = m.lean * 8 * RAD; f.twist = 0.07 * wave(s * 0.5);
  f.headPitch = (9 - 9 * fast - 12 * up) * RAD; f.headYaw = -m.lean * 0.4; f.headRoll = 0.07 * sway - 0.12 * m.lean; f.gaze = 0.6;
  for (const [side, x] of SIDES) {
    // One paw above the other round the stem.
    reach(f, side, [0.035, 1.1 + (x > 0 ? 0.045 : -0.03), 0.17], [-0.35, 0.93, 0.12], [-0.92, -0.2, -0.2], 1.05, 1, 0.5);
    const p = (((k + (x > 0 ? 0 : 0.5)) % 1) + 1) % 1, fwd = Math.cos(p * TAU);
    step(f, side, [0.155, 0.035 + 0.055 * clamp(Math.sin(p * TAU)) + 0.06 * catching, -0.03 - 0.07 * fast + 0.15 * fwd], (20 - 34 * fwd) * RAD, 0.22, 0.3 * fwd, 1);
  }
  f.tail = (-26 + 26 * fast + 9 * wave(s * 0.7) + 30 * up) * RAD; f.tailYaw = -m.lean * 0.8 + 0.12 * sway; f.tailTwist = m.lean * 0.4; f.tailCurl = 0.12;
  f.wide = 0.45 + 0.55 * catching + 0.3 * up; f.browUp = 0.65 + 0.35 * catching; f.browTilt = -0.25; f.jaw = 0.12 + 0.55 * catching + 0.3 * up; f.ears = 0.25 - 0.6 * fast + 0.5 * catching;
};

/** Sat down in a nest that is going down. It has begun to wonder. */
const nest: Act = (f, m) => {
  const down = smoothstep(0.1, 1.05, m.t), dread = smoothstep(0.75, 1.3, m.t), shiver = Math.sin(m.clock * 71) * 0.012 * dread;
  sit(f, m);
  f.headYaw = lerp(f.headYaw, 0.5 * wave(m.clock * 0.55), 1 - dread) * (1 - dread); f.headPitch = (-16 * down - 8 * dread) * RAD; f.headRoll = shiver * 3; f.pitch += -11 * down * RAD; f.y += -0.02 * down + shiver; f.gaze = 0;
  for (const [side, x] of SIDES) {
    reach(f, side, [0.33, 0.3 + shiver * x, 0.02], [0.35, -0.8, 0.3], [-0.5, -0.5, -0.4], 0.25 + 0.75 * dread, 0, 0.5);
    step(f, side, [0.2, 0.13 + 0.03 * down, 0.2], (-52 - 14 * down) * RAD, 0.4, 0.5 * dread);
  }
  f.wide = 0.9 * dread; f.browUp = 0.4 * down + 0.6 * dread; f.browTilt = -0.5 * dread; f.jaw = 0.1 + 0.16 * dread; f.ears = -0.85 * dread; f.lidL = f.lidR = 0.1 * (1 - down);
};

/** Gone. First like an arrow, with every hair pulled back, then like laundry. */
const fling: Act = (f, m) => {
  flail(f, m);
  const arrow = 1 - smoothstep(0.35, 0.95, m.t);
  if (arrow <= 0) { f.jaw = 0.6 + 0.35 * wave(m.clock * 1.6); return; }
  const s = m.clock * 5;
  f.pitch = lerp(f.pitch, 34 * RAD, arrow); f.stretch = lerp(f.stretch, 1.22, arrow); f.bend = lerp(f.bend, -0.2, arrow); f.headPitch = lerp(f.headPitch, -18 * RAD, arrow); f.roll *= 1 - arrow; f.sideways *= 1 - arrow; f.twist *= 1 - arrow; f.headYaw *= 1 - arrow;
  for (const [side, x] of SIDES) {
    const keep = { ...f };
    reach(f, side, [0.29, 0.28 + 0.02 * wave(s + x), -0.17], [0.25, -1, -0.25], [-0.6, -0.1, -0.7], 0.05, 0, 0.2);
    step(f, side, [0.13, 0.0, -0.13 + 0.02 * wave(s * 1.2 + x)], 78 * RAD, 0.15, -0.3, 1);
    for (const key of KEYS) if (key.endsWith(side)) f[key] = lerp(keep[key], f[key], arrow);
  }
  f.tail = lerp(f.tail, -34 * RAD, arrow); f.tailYaw *= 1 - arrow; f.ears = lerp(f.ears, -1.15, arrow); f.wide = 1; f.jaw = lerp(f.jaw, 0.95, arrow);
};

/** Flat on its back on a cloud, one foot over the other, as if this had been the plan. */
const drift: Act = (f, m) => {
  const e = smoothstep(0, 1.1, m.t), s = m.clock, bob = wave(s * 0.21);
  f.pitch = -74 * RAD * e; f.y = 0.05 * e + 0.02 * bob; f.z = 0.2 * e; f.bend = 13 * RAD * e; f.roll = 0.05 * bob; f.stretch = 1 + 0.012 * wave(s * 0.27);
  f.headPitch = -44 * RAD * e; f.headYaw = 0.25 * wave(s * 0.09) * e; f.headRoll = 0.06 * bob; f.gaze = 0.15;
  for (const [side, x] of SIDES) reach(f, side, [lerp(0.25, 0.2, e), lerp(0.45, 0.83, e), lerp(0.17, -0.2, e)], [-0.75 * e, 0.4, -0.3], [-0.2, 0.25, 0.9], 0.35, 0, 0.95);
  step(f, 'L', [0.06, 0.09, 0.05], -16 * RAD, 0.35, 0.1, e);
  step(f, 'R', [-0.02, 0.13, 0.19 + 0.02 * wave(s * 0.6)], (-34 + 9 * wave(s * 0.6)) * RAD, 0.5, 0.3, e);
  f.tail = (10 + 8 * wave(s * 0.3)) * RAD * e; f.tailYaw = 0.25 * wave(s * 0.17); f.tailCurl = 0.1;
  f.lidL = f.lidR = 0.42 * e; f.browUp = 0.35; f.jaw = 0.07; f.ears = 0.1 * bob; f.wide = 0;
};

/** Sitting on a hole in the dam with half a lake behind it. Cheeks full, tail flat, feet off the ground, and holding on. */
const plug: Act = (f, m) => {
  const s = m.clock, hard = Math.max(smoothstep(0.4, 5, m.t) * 0.75, m.charge), shiver = Math.sin(s * 67) * (0.007 + 0.017 * hard), sway = Math.sin(s * 23) * 0.03 * hard;
  // Every so often it nearly wins.
  const beat = s / 2.1, n = Math.floor(beat), hic = bump(0.08, 0.3, beat - n) * hard, land = ring(m.t - 0.08, 3.2, 6) * smoothstep(0, 0.08, m.t);
  f.y = 0.05 + 0.13 * hic + shiver * 0.6 - 0.05 * land; f.z = -0.02 + 0.1 * hic; f.x = shiver; f.pitch = (-17 - 9 * hic) * RAD; f.roll = sway; f.bend = (15 + 6 * hard) * RAD; f.stretch = 0.94 + 0.09 * hic + 0.05 * land - 0.03 * hard;
  f.headPitch = (-5 + 9 * hard - 22 * hic) * RAD; f.headRoll = sway * 2.4 + shiver * 3; f.headYaw = 0.35 * wave(s * 0.17) * (1 - 0.6 * hard); f.gaze = 0.5;
  for (const [side, x] of SIDES) {
    // Paws behind it on the rim, feet paddling in the air for something to push against.
    reach(f, side, [0.33, 0.27 + shiver * x, -0.13], [0.3, -0.75, -0.6], [-0.4, -0.5, 0.5], 0.8, 0, 0.55);
    const kick = wave(s * (0.5 + 1.1 * hard) + (x > 0 ? 0 : 0.5));
    step(f, side, [0.19 + 0.06 * hic, 0.17 + 0.05 * kick + 0.07 * hic, 0.31 + 0.03 * kick], (-46 + 16 * kick) * RAD, 0.42 + 0.2 * hic, 0.5 * hard, 1);
  }
  f.tail = (-96 + 5 * Math.sin(s * 58) * hard) * RAD; f.tailHard = 0.6;
  f.puff = 0.35 + 0.65 * hard - 0.5 * hic; f.jaw = 0.5 * hic; f.wide = 0.35 + 0.65 * hard; f.browUp = 0.5 + 0.4 * hic; f.browTilt = -0.45 * hard; f.ears = -0.35 * hard + 0.3 * hic; f.snout = shiver * 4; f.lidL = f.lidR = 0.05 + 0.35 * bump(0.45, 0.62, beat - n) * hard;
};

/** Hanging from a thread by two very good teeth. Everything else is along for the ride. */
const hook: Act = (f, m) => {
  const s = m.clock, tug = smoothstep(0, 0.7, m.t), sway = wave(s * 0.42), k = s * (1.5 - 0.7 * smoothstep(2, 6, m.t)), brave = smoothstep(2.4, 5, m.t);
  f.stretch = 1 + 0.17 * tug + 0.02 * wave(s * 0.8); f.pitch = (4 + 5 * sway) * RAD; f.roll = 0.09 * wave(s * 0.31); f.bend = (-9 + 4 * sway) * RAD; f.twist = 0.12 * wave(s * 0.27); f.sideways = 0.05 * sway;
  f.headPitch = (-62 + 3 * wave(s * 0.9)) * RAD; f.headRoll = 0.07 * sway; f.gaze = 0;
  for (const [side, x] of SIDES) {
    const flap = wave(s * 1.7 + (x > 0 ? 0 : 0.4)) * (1 - 0.75 * brave);
    reach(f, side, [lerp(0.42, 0.33, brave), 0.55 + 0.1 * flap - 0.1 * brave, 0.08 + 0.03 * flap], [1, 0.25 + 0.5 * flap, 0.2], [0, -0.4, 0.9], 0.1, 0, 0.75);
    const p = (((k + (x > 0 ? 0 : 0.5)) % 1) + 1) % 1, fwd = Math.cos(p * TAU);
    step(f, side, [0.15, 0.0 + 0.06 * clamp(Math.sin(p * TAU)), 0.02 + 0.11 * fwd], (30 - 30 * fwd) * RAD, 0.25, 0.3 * fwd, 1);
  }
  f.tail = (-46 + 10 * wave(s * 0.6)) * RAD; f.tailYaw = 0.3 * sway; f.tailCurl = 0.08;
  f.jaw = 0.1; f.puff = 0.22 * tug; f.wide = 0.95 - 0.35 * brave; f.browUp = 0.95; f.browTilt = -0.5 + 0.3 * brave; f.ears = -0.55 + 0.2 * sway;
};

/** On tiptoe with its belly on the moss, one paw holding on and the other one in another world. The deeper it reaches, the more of it leaves the ground. */
const lean: Act = (f, m) => {
  const q = clamp(m.charge), s = m.clock, breath = m.breath, puff = clamp(breath), blow = clamp(-breath), careful = wave(s * 0.23) * 0.5, tremble = Math.sin(s * 9) * 0.004 * q;
  f.pitch = (20 + 25 * q - 7 * puff + 9 * blow) * RAD; f.bend = (8 + 10 * q - 8 * puff) * RAD; f.z = 0.05 + 0.1 * q; f.y = 0.02 + 0.07 * q + tremble; f.stretch = 1 + 0.07 * q + 0.03 * puff; f.twist = -0.12 - 0.1 * q; f.roll = 0.03 * careful;
  f.headPitch = (30 + 6 * q - 20 * puff + 2 * careful) * RAD; f.headYaw = -0.12; f.headRoll = 0.06 * careful; f.gaze = 0.35;
  reach(f, 'L', [0.27, 0.36 + 0.05 * q, 0.42 + 0.06 * q], [0.2, -0.2, 1], [0, -1, 0.15], 0.55, 1, 0.5);
  if (m.paw) {
    const [x, y, z] = m.paw, l = Math.hypot(x + 0.16, y - 0.6, z) || 1;
    // Fingers spread and pointing on, palm down on the treetops.
    reach(f, 'R', [-x + (0.075 * (x + 0.16)) / l, y + 0.055, z - (0.075 * z) / l], [-(x + 0.16) / l, -0.1, z / l], [0, -1, 0.1], -0.12, 1, 0.2);
  } else reach(f, 'R', [0.27, 0.36 + 0.05 * q, 0.42 + 0.06 * q], [0.2, -0.2, 1], [0, -1, 0.15], 0.55, 1, 0.5);
  for (const [side, x] of SIDES) { const kick = wave(s * 0.7 + (x > 0 ? 0 : 0.5)) * q; step(f, side, [0.17, 0.062 + 0.04 * q + 0.05 * clamp(kick), -0.03 - 0.12 * q], (22 + 38 * q) * RAD, 0.2, -0.3 * q, q > 0.55 ? smoothstep(0.55, 0.9, q) : 0); }
  f.tail = (6 + 26 * q + 6 * wave(s * 0.4)) * RAD; f.tailYaw = 0.2 * wave(s * 0.19);
  f.puff = 1.15 * puff; f.jaw = 0.62 * blow; f.snout = -0.12 * blow; f.lidL = f.lidR = 0.16 + 0.3 * puff + 0.25 * blow; f.wide = 0.25 * (1 - puff); f.browUp = 0.35 + 0.5 * puff; f.browTilt = 0.25 - 0.5 * puff; f.ears = 0.12 - 0.5 * blow;
};

/** Bent over the edge of the world with one paw held out open, and somebody in it. `paw` is where the wrist goes. The hand itself is drawn as big as it is, by whoever is close to it. */
const offer: Act = (f, m) => {
  const q = clamp(m.charge), s = m.clock, calm = wave(s * 0.16), breath = m.breath, puff = clamp(breath), blow = clamp(-breath);
  f.pitch = (17 + 24 * q - 7 * puff + 9 * blow) * RAD; f.bend = (10 + 12 * q) * RAD; f.z = 0.05 + 0.1 * q; f.y = 0.02 + 0.05 * q + 0.004 * calm; f.stretch = 1 + 0.05 * q; f.twist = 0.1; f.roll = 0.02 * calm;
  f.headPitch = (14 + 8 * q - 16 * puff) * RAD; f.headRoll = 0.07 + 0.03 * wave(s * 0.11); f.gaze = 1;
  reach(f, 'L', [0.3, 0.36 + 0.05 * q, 0.42 + 0.06 * q], [0.2, -0.2, 1], [0, -1, 0.15], 0.55, 1, 0.5);
  if (m.paw) { const [x, y, z] = m.paw, l = Math.hypot(x + 0.16, y - 0.6, z) || 1; reach(f, 'R', [-x, y, z], [-(x + 0.16) / l, (y - 0.6) / l, z / l], [0, 1, 0.1], 0, 1, 0.15); }
  for (const [side] of SIDES) step(f, side, [0.17, 0.062 + 0.04 * q, -0.03 - 0.12 * q], (22 + 34 * q) * RAD, 0.2, -0.3 * q, 0);
  f.tail = (8 + 22 * q + 5 * wave(s * 0.3)) * RAD; f.tailYaw = 0.18 * wave(s * 0.17);
  f.puff = 1.15 * puff; f.jaw = 0.1 + 0.5 * blow + 0.75 * m.gasp; f.lidL = f.lidR = 0.08 + 0.2 * puff; f.wide = 0.5 * (1 - puff) + 0.5 * m.gasp; f.browUp = 0.7 + 0.3 * m.gasp; f.browTilt = -0.18 - 0.3 * m.gasp; f.ears = 0.1 - 0.4 * m.gasp;
  if (m.wave > 0) reach(f, 'L', [0.42 + 0.075 * Math.sin(s * 11), 0.96, 0.24], [0.15, 1, 0.1], [0.05, -0.05, 1], 0.02, 0, 0.4);
};

/** Sat on a stool with a rod, for longer than anybody can remember. `charge` is how hard she is winding. */
const fish: Act = (f, m) => {
  const s = m.clock, wind = clamp(m.charge), nod = wave(s * 0.09), a = s * TAU * (0.4 + 1.5 * wind);
  sit(f, m);
  f.pitch += (5 + 5 * wind) * RAD; f.headPitch = (12 - 6 * wind + 2.5 * nod) * RAD; f.headRoll = 0.05 * nod; f.gaze = 1; f.y += 0.006 * wave(s * 0.5) * wind;
  reach(f, 'R', [0.13, 0.46, 0.27], [-0.1, 0.35, 1], [-0.5, -0.8, 0.1], 0.85, 1, 0.4);
  reach(f, 'L', [0.09 + 0.045 * Math.cos(a) * wind, 0.41 + 0.045 * Math.sin(a) * wind, 0.23], [-0.5, 0.1, 0.8], [-0.8, -0.3, -0.3], 0.95, 1, 0.5);
  f.lidL = f.lidR = 0.13 + 0.05 * nod * (1 - wind); f.browUp = 0.85; f.browTilt = -0.55 + 0.2 * wind; f.jaw = 0.13 + 0.1 * wind; f.puff = 0.2; f.ears = 0.12 + 0.05 * nod;
  // A real pose for a paw that has something else to do, such as waving or pushing up her glasses.
  if (m.paw) reach(f, 'L', [m.paw[0], m.paw[1], m.paw[2]], [0.1, 1, 0.2], [0.05, -0.1, 1], 0.05, 0, 0.35);
};

/** Reared up in open water: half out of it, legs beating underneath, so the tail still lands on the surface. */
function treadWater(f: Figure, clock: number): void {
  f.y += 0.32 + 0.02 * wave(clock * 0.8);
  for (const [side, x] of SIDES) { const s = wave(clock * 2.2 + (x > 0 ? 0 : 0.5)); step(f, side, [0.17, 0.05 + 0.02 * s, 0.05 + 0.1 * s], 0.5 - 0.5 * s, 0.3, 0.3 * s, 1); }
}

/** A run below galloping speed is a brisk walk, and a long stand becomes a sit. */
type Doing = Mode | 'gallop' | 'dig' | 'fish' | 'offer';
const ACTS: Record<Doing, Act> = { stand, walk, run: walk, gallop, swim, air, flail, flop, ride, hold, rear, slap, sit, dig, chew, carry, shove, wave: greet, shake, dizzy, slide, slip, roll, glide, nest, fling, drift, lie: slide, lounge: sit, plug, hook, lean, fish, offer };
/** Seconds to melt from the last pose into this one. */
/** Things that can be done in deep water without having left it. */
const AFLOAT: ReadonlySet<Mode> = new Set<Mode>(['swim', 'rear', 'slap', 'flop', 'dizzy']);
const MELT: Partial<Record<Doing, number>> = { slap: 0.02, flop: 0.035, rear: 0.09, flail: 0.09, air: 0.11, shake: 0.06, sit: 0.2, gallop: 0.1, stand: 0.14, slide: 0.08, slip: 0.09, roll: 0.05, glide: 0.08, nest: 0.2, fling: 0.03, drift: 0.4, lie: 0.16, lounge: 0.2 };

// ---------------------------------------------------------------- the living thing

/** A chain that follows its leader: each link is a spring, so a flick travels down to the tip. */
class Whip {
  readonly at: number[]; private readonly v: number[];
  constructor(links: number) { this.at = new Array<number>(links).fill(0); this.v = new Array<number>(links).fill(0); }
  step(dt: number, lead: number, hz: number, damp: number, hard: number): void {
    const n = Math.max(1, Math.ceil(dt / 0.006)), h = dt / n;
    for (let s = 0; s < n; s++) for (let i = 0; i < this.at.length; i++) {
      const goal = i ? this.at[i - 1]! : lead, w = hz * TAU * (i ? 1.75 : 1);
      this.v[i]! += ((goal - this.at[i]!) * w * w - this.v[i]! * 2 * damp * w) * h;
      this.at[i]! += this.v[i]! * h;
    }
    if (hard > 0) for (let i = 0; i < this.at.length; i++) { const next = lerp(this.at[i]!, lead, hard); this.v[i]! *= 1 - hard; this.at[i] = next; }
  }
}

/** The turn that takes one pair of (direction, side) to another. */
class Aim {
  private readonly rest: Quaternion;
  private static readonly m = new Matrix4(); private static readonly a = new Vector3(); private static readonly b = new Vector3(); private static readonly c = new Vector3();
  constructor(dir: Vector3, side: Vector3) { this.rest = Aim.frame(dir, side, new Quaternion()).invert(); }
  private static frame(dir: Vector3, side: Vector3, out: Quaternion): Quaternion {
    const a = Aim.a.copy(dir).normalize(), b = Aim.b.copy(side).addScaledVector(a, -side.dot(a)).normalize();
    return out.setFromRotationMatrix(Aim.m.makeBasis(a, b, Aim.c.crossVectors(a, b)));
  }
  to(dir: Vector3, side: Vector3, out: Quaternion): Quaternion { return Aim.frame(dir, side, out).multiply(this.rest); }
}

interface Limb { near: Vector3; upper: Vector3; lower: Vector3; aimUpper: Aim; aimLower: Aim }
const makeLimb = (a: Vector3, b: Vector3, c: Vector3, pole: Vector3): Limb => { const upper = b.clone().sub(a), lower = c.clone().sub(b); return { near: a, upper, lower, aimUpper: new Aim(upper, pole), aimLower: new Aim(lower, pole) }; };
const RIG = Object.fromEntries(SIDES.map(([s, x]) => [s, {
  arm: makeLimb(at(`arm${s}`), at(`fore${s}`), at(`hand${s}`), new Vector3(0.3 * x, -0.35, -0.9)),
  leg: makeLimb(at(`thigh${s}`), at(`shin${s}`), at(`foot${s}`), new Vector3(0.12 * x, 0.1, 1)),
  hand: new Aim(PALM[s].F, PALM[s].N),
  curl: new Vector3().crossVectors(PALM[s].F, PALM[s].N).normalize(),
  thumb: new Vector3().crossVectors(PALM[s].S, PALM[s].N).normalize(),
  lid: new Vector3().crossVectors(new Vector3(0, 1, 0), new Vector3(EYE_OUT.x * x, EYE_OUT.y, EYE_OUT.z)).normalize(),
}])) as unknown as Record<Side, { arm: Limb; leg: Limb; hand: Aim; curl: Vector3; thumb: Vector3; lid: Vector3 }>;
const SCARF_AIM = new Aim(SCARF_DIR, new Vector3(0, 0, -1));

const shapes = new Map<Detail, BufferGeometry>();
/** Hand in a body that was baked ahead of time, before the first beaver is made. */
export function useBeaverShape(detail: Detail, geo: BufferGeometry): void { shapes.set(detail, geo); }
function shapeOf(detail: Detail): BufferGeometry {
  let g = shapes.get(detail);
  if (!g) shapes.set(detail, (g = sculptBeaver(detail)));
  return g;
}
/** A beaver further off than this wears the simpler body. Nobody can tell. */
const FAR = 16;
let steed: BufferGeometry | null = null;
/** A log worth riding: bark, two chewed ends, and a stub of branch polished by other people's paws. */
function steedShape(): BufferGeometry {
  if (steed) return steed;
  const k = new Kit(17), r = FIT.saddle.radius, fine = tier !== 'low', sides = fine ? 16 : 9;
  const line = (a: number, b: number, n: number): V3[] => Array.from({ length: n + 1 }, (_, i) => { const z = lerp(a, b, i / n); return [0.012 * Math.sin(z * 3), 0.012 * Math.cos(z * 2.4) - 0.012, z]; });
  k.tube(line(-0.5, 0.56, fine ? 9 : 4), (t, a) => r * (0.95 + 0.1 * noise3(Math.cos(a) * 1.6, Math.sin(a) * 1.6, t * 3.2)), { color: '#7a5640', kind: 'bark', moss: 0.12 }, sides, false);
  for (const [a, b] of [[0.545, 0.7], [-0.485, -0.64]] as const) {
    k.tube(line(a, b, fine ? 7 : 3), (t, g) => r * 0.99 * Math.pow(1 - Math.min(0.985, t) ** 2.2, 0.62) * (1 - 0.13 * Math.abs(Math.sin(g * 3.5 + t * 7)) * Math.min(1, t * 4)), { color: '#eab876', kind: 'wood', vary: 0.03 }, sides, false);
  }
  k.tube([[0, 0.12, 0.44], [0.004, 0.2, 0.452], [0, 0.245, 0.47]], (t) => 0.03 - 0.007 * t, { color: '#7a5640', kind: 'bark' }, fine ? 9 : 6, false);
  k.tube([[0, 0.24, 0.468], [0, 0.262, 0.477], [0, 0.272, 0.48]], (t) => 0.024 * (1 - 0.8 * t), { color: '#f0c17f', kind: 'wood', vary: 0 }, fine ? 9 : 6, true);
  return (steed = k.build());
}
const INVERSE = JOINTS.map((j) => new Matrix4().makeTranslation(-j.at[0], -j.at[1], -j.at[2]));

const q0 = new Quaternion(), q1 = new Quaternion(), q2 = new Quaternion(), q3 = new Quaternion(), v0 = new Vector3(), v1 = new Vector3(), v2 = new Vector3(), v3 = new Vector3(), v4 = new Vector3(), m0 = new Matrix4(), m1 = new Matrix4();
let born = 0;

export class Beaver {
  /** Origin at the feet, facing +z. */
  readonly group = new Group();
  /** The right hand is somewhere else, much bigger. The arm ends at its wrist. */
  handless = false;
  /** Where a hat sits. */
  readonly crown = new Object3D();
  /** Centre of whatever the paws hold, long axis along x. */
  readonly grip = new Object3D();
  /** Between the front teeth, where a thread would go. */
  readonly mouth = new Object3D();
  /** Radius of what is held, so the paws close on it. Null takes the usual size for the pose. */
  gripRadius: number | null = null;
  onStep?: (foot: 'left' | 'right') => void;
  /** Seen from its own eyes: only the arm is drawn. Whoever looks with other eyes still sees all of it. */
  mine = false;

  private readonly mesh: SkinnedMesh;
  private readonly bones: Joint[];
  private readonly dye: Dye;
  private readonly goal: Figure = { ...REST };
  private readonly now: Figure = { ...REST };
  private readonly before: Figure = { ...REST };
  private readonly gap: Figure = { ...REST };
  private readonly gapV: Figure = { ...REST };
  private readonly speedOf: Figure = { ...REST };
  private doing: Doing = 'stand';
  private asked: Mode = 'stand';
  private t = 0;
  private stood = 0;
  private clock: number;
  private phase = 0;
  private melt = 0.14;
  private fresh = true;
  private readonly tailUp = new Whip(TAIL.parts);
  private readonly tailOut = new Whip(TAIL.parts);
  private readonly ear = new Whip(1);
  private readonly scarf = [0, 1, 2].map(() => ({ dir: new Vector3(0, -1, 0), v: new Vector3() }));
  private readonly gaze = { yaw: 0, pitch: 0 };
  private blinkIn: number;
  private blink = 0;
  private lastVy = 0;
  private falling = false;
  private afloat = false;
  /** A somersault under way: angle now, where it will end, and how long it takes. */
  private readonly spin = { angle: 0, goal: 0, t: 0, long: 1 };
  private steed: Mesh | null = null;
  private readonly bolt = { t: 9, side: 1 };
  private readonly rand: () => number;

  constructor(look: BeaverLook) {
    this.rand = rng(101 + born++ * 7919);
    this.clock = this.rand() * 40;
    this.blinkIn = 1 + this.rand() * 3;
    const { material, dye } = coatMaterial();
    this.dye = dye;
    this.bones = JOINTS.map((j) => { const b = new Joint(); b.name = j.name; return b; });
    JOINTS.forEach((j, i) => {
      const b = this.bones[i]!, up = j.parent ? JOINTS[joint(j.parent)]!.at : ([0, 0, 0] as const);
      b.position.set(j.at[0] - up[0], j.at[1] - up[1], j.at[2] - up[2]);
      if (j.parent) this.bones[joint(j.parent)]!.add(b);
    });
    const plain = shapeOf('low'), best = tier === 'high' ? shapeOf('high') : plain;
    this.mesh = new SkinnedMesh(best, material);
    this.mesh.onBeforeRender = (_gl, _scene, camera) => {
      this.dye.uArm.value = this.mine && !camera.userData.other ? 1 : 0;
      const e = this.mesh.matrixWorld.elements, c = camera.matrixWorld.elements, d = Math.hypot(e[12]! - c[12]!, e[13]! - c[13]!, e[14]! - c[14]!);
      if (d > FAR) this.mesh.geometry = plain; else if (d < FAR - 2.5) this.mesh.geometry = best;
    };
    this.mesh.add(this.bones[0]!);
    this.mesh.bind(new Skeleton(this.bones, INVERSE), new Matrix4());
    this.bone('tail0').matrixAutoUpdate = false;
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.mesh.boundingSphere = new Sphere(new Vector3(0, 0.55, 0), 1.35);
    this.group.add(this.mesh);
    this.bone('head').add(this.crown);
    this.crown.position.set(0, 0.345, -0.012);
    this.crown.rotation.x = -0.05;
    this.bones[0]!.add(this.grip);
    this.hang('snout', this.mouth, [0, 0.782, 0.276]);
    this.dress(look);
    this.update(0.016, { mode: 'stand', speed: 0, vy: 0, charge: 0, lean: 0, turn: 0, wet: 0 });
  }

  /** Let something move with a part of the body. It is drawn where it stands in the resting body, or put at `at` in it. */
  hang(bone: 'head' | 'chest' | 'snout' | 'neck', thing: Object3D, at: V3 = [0, 0, 0]): void {
    const j = JOINTS[joint(bone)]!.at;
    thing.position.set(at[0] - j[0], at[1] - j[1], at[2] - j[2]);
    this.bone(bone).add(thing);
  }

  jointAt(name: string): Matrix4 { return this.bone(name).matrixWorld; }
  /** Where a palm is, for whatever lies in it. */
  pawAt(side: Side): Matrix4 { return this.bone(`finger${side}`).matrixWorld; }

  dress(look: BeaverLook): void {
    const fur = look.coat ?? FURS[((look.fur % FURS.length) + FURS.length) % FURS.length]!;
    this.dye.uCoat.value.set(fur.coat); this.dye.uCoatDark.value.set(fur.dark); this.dye.uBelly.value.set(fur.belly);
    this.dye.uScarf.value.set(look.scarf); this.dye.uWooden.value = look.wooden ? 1 : 0;
  }

  dispose(): void { this.group.removeFromParent(); this.steed = null; this.mesh.skeleton.dispose(); (this.mesh.material as MeshLambertMaterial).dispose(); }

  private bone(name: string): Joint { return this.bones[joint(name)]!; }

  update(dt: number, pose: Pose): void {
    dt = Math.min(0.1, Math.max(0.0001, dt));
    this.clock += dt;
    this.t += dt;
    this.choose(pose, dt);
    // A belly-flop waits for the ground: a sudden check in the fall is the ground.
    if (this.fresh) this.falling = pose.vy < -1.5; else if (pose.vy > -1.5 || pose.vy - this.lastVy > 2.5) this.falling = false;
    if (this.doing === 'flop' && this.falling) this.t = 0;
    if (pose.mode === 'swim') this.afloat = true; else if (!AFLOAT.has(pose.mode)) this.afloat = false;
    const f = this.goal, moving = this.doing === 'gallop' ? boundOf(pose.speed) : pose.speed > 0.03 ? paceOf(pose.speed) : smoothstep(0.3, 1.5, Math.abs(pose.turn)) * 2.2;
    const was = this.phase;
    this.phase = (this.phase + moving * dt) % 1;
    Object.assign(f, REST);
    ACTS[this.doing](f, { t: this.t, clock: this.clock, phase: this.phase, speed: pose.speed, vy: pose.vy, charge: pose.charge, lean: -pose.lean, turn: pose.turn, girth: this.gripRadius ?? (this.doing === 'hold' ? FIT.brace.radius : FIT.log), falling: this.falling, afloat: this.afloat, paw: pose.paw ? this.within(pose.paw) : null, breath: pose.breath ?? 0, wave: pose.does?.wave ?? 0, gasp: pose.does?.gasp ?? 0 });
    if (this.afloat && (this.doing === 'rear' || this.doing === 'slap')) treadWater(f, this.clock);
    if (pose.shake) {
      f.headYaw += pose.shake * 1.15; f.headRoll += pose.shake * 0.44;
      f.lidL = f.lidR = 0.94; f.ears -= 0.61;
    }
    this.glance(dt, pose);
    this.settle(dt);
    this.footfalls(was, pose.speed);
    this.springs(dt, pose);
    this.dye.uMud.value = clamp(this.dye.uMud.value + dt * (pose.digging ? 2.8 : -0.055 - pose.wet * 0.65));
    // Sky bounce on a fast fall and a glint on wet fur as the head comes up.
    const fill = (this.mesh.material as MeshLambertMaterial).userData.flash;
    fill.value += (0.38 * smoothstep(-8, -18, pose.vy) + (pose.shake ? 0.32 : 0) - fill.value) * Math.min(1, dt * 12);
    this.dye.uWet.value += (pose.wet - this.dye.uWet.value) * Math.min(1, dt * 6);
    this.shapeUp(pose.flip ?? this.somersault(dt));
    this.mount(dt);
  }

  blinkNow(): void { this.blink = 0.16; }
  /** A world point in the space of the body. */
  private within(p: Vector3): V3 { v0.copy(p); this.group.updateWorldMatrix(true, false); v0.applyMatrix4(m0.copy(this.group.matrixWorld).invert()); return [v0.x, v0.y, v0.z]; }

  /** Long throws go head over heels: forward off the flume, backward off the pond. It always comes round in time to land. */
  private somersault(dt: number): number {
    const s = this.spin;
    // Over once at the end of a slide. In a sling's throw it goes on for as long as the throw does.
    if (this.doing === 'roll') return (s.angle = TAU * smoothstep(0.04, 0.6, this.t));
    if (this.doing === 'fling') return (s.angle = -TAU * Math.max(0, this.t - 0.6) * 0.62);
    if (this.doing !== 'flail') { s.goal = 0; s.angle -= Math.round(s.angle / TAU) * TAU; s.angle *= Math.exp(-14 * dt); return s.angle; }
    s.t += dt;
    const q = clamp(s.t / s.long);
    return (s.angle = s.goal * (q - Math.sin(q * TAU) * 0.09));
  }

  /** The log it came in on. When the flume runs out, the log and the beaver part company. */
  /** Make the riding log before readiness, so its first shader and shadow are warm. */
  prepareRide(): Mesh {
    if (!this.steed) { this.steed = new Mesh(steedShape(), paint({ local: true })); this.steed.castShadow = this.steed.receiveShadow = true; this.steed.visible = false; this.group.add(this.steed); }
    return this.steed;
  }
  private mount(dt: number): void {
    const riding = this.doing === 'ride', b = this.bolt;
    if (riding) this.prepareRide();
    if (!this.steed) return;
    b.t = riding ? 0 : b.t + dt;
    const m = this.steed, t = b.t, f = this.now;
    m.visible = t < 1.1;
    m.scale.setScalar(riding ? 1 : clamp((1.1 - t) * 4));
    m.position.set(riding ? 0 : 0.5 * t, FIT.saddle.y - 1.9 * t * t, -0.7 * t);
    m.rotation.set(riding ? 0.012 * Math.sin(this.clock * 31) : 3.2 * t, 0.6 * t, riding ? f.roll * 0.45 : -2.4 * t);
  }

  private choose(pose: Pose, dt: number): void {
    this.stood = pose.mode === 'stand' && Math.abs(pose.turn) < 0.2 ? this.stood + dt : 0;
    const quick = pose.speed > (this.doing === 'gallop' ? GALLOP - 0.4 : GALLOP);
    const next: Doing = pose.digging ? 'dig' : (pose.mode === 'run' || pose.mode === 'walk') && quick ? 'gallop' : this.stood > 6 ? 'sit' : pose.mode;
    // A second slap or flop in a row starts again only when the game leaves the mode in between.
    if (next === this.doing && pose.mode === this.asked) return;
    const same = ACTS[next] === ACTS[this.doing];
    if (next === 'flail' && this.doing !== 'flail') { const off = this.doing === 'ride'; Object.assign(this.spin, { t: 0, goal: pose.vy > 6 ? (off ? 1 : pose.vy > 11.5 ? -2 : -1) * TAU : 0, long: Math.max(0.6, pose.vy / 6 + (off ? 0.35 : 0)) }); }
    this.asked = pose.mode;
    this.doing = next;
    if (same) return;
    this.t = 0;
    this.melt = MELT[next] ?? 0.13;
    this.fresh = true;
  }

  /** Turn the head to what matters, blink, and otherwise mind its own business. */
  private glance(dt: number, pose: Pose): void {
    const f = this.goal;
    let yaw = 0, pitch = 0;
    if (pose.look) {
      q0.setFromRotationMatrix(m0.extractRotation(this.group.matrixWorld)).invert();
      v0.setFromMatrixPosition(this.group.matrixWorld);
      v1.copy(pose.look).sub(v0); v1.y -= 0.9 * this.group.scale.y;
      v1.applyQuaternion(q0);
      yaw = clamp(Math.atan2(v1.x, v1.z), -1.25, 1.25);
      if (v1.z < 0 && Math.abs(v1.x) < 0.4) yaw *= 0.3;
      pitch = clamp(-Math.atan2(v1.y, Math.hypot(v1.x, v1.z)), -0.6, 0.55);
      f.headYaw *= 1 - 0.8 * f.gaze; f.headPitch *= 1 - 0.6 * f.gaze;
    }
    const k = 1 - Math.exp(-dt * 7);
    this.gaze.yaw += (yaw * f.gaze - this.gaze.yaw) * k; this.gaze.pitch += (pitch * f.gaze - this.gaze.pitch) * k;
    f.headYaw += this.gaze.yaw * 0.78; f.twist += this.gaze.yaw * 0.24; f.headPitch += this.gaze.pitch;
    this.blinkIn -= dt;
    if (this.blinkIn < 0) { this.blink = 0.16; this.blinkIn = this.rand() < 0.18 ? 0.26 : 1.6 + this.rand() * 3.6; }
    this.blink = Math.max(0, this.blink - dt);
  }

  /** Whatever the body was doing when the pose changed fades out like a spring, so nothing ever snaps unless it means to. */
  private settle(dt: number): void {
    const { goal, now, before, gap, gapV, speedOf } = this, w = 2.2 / Math.max(0.01, this.melt), e = Math.exp(-w * dt);
    for (const k of KEYS) {
      if (this.fresh) { gap[k] = now[k] - goal[k]; gapV[k] = clamp(speedOf[k], -8, 8); }
      if (gap[k] !== 0) { const a = gapV[k] + w * gap[k], x = (gap[k] + a * dt) * e; gapV[k] = (gapV[k] - w * a * dt) * e; gap[k] = Math.abs(x) < 1e-5 ? 0 : x; }
      before[k] = now[k];
      now[k] = goal[k] + gap[k];
      speedOf[k] = lerp(speedOf[k], (now[k] - before[k]) / dt, 0.5);
    }
    // The grip only ever turns the way it is told, so a melt never unwinds it.
    now.gripRoll = goal.gripRoll;
    // A foot that has to move while changing pose is picked up, not dragged.
    for (const s of ['L', 'R'] as const) now[`footY${s}`] += Math.min(0.045, Math.hypot(gap[`footX${s}`], gap[`footZ${s}`]) * 0.45);
    this.fresh = false;
  }

  private footfalls(was: number, speed: number): void {
    if (!this.onStep || speed < 0.1) return;
    const passed = (at: number) => (this.phase >= was ? was < at && this.phase >= at : was < at || this.phase >= at);
    if (this.doing === 'walk' || this.doing === 'run' || this.doing === 'carry') { if (passed(0.02)) this.onStep('left'); if (passed(0.52)) this.onStep('right'); }
    if (this.doing === 'gallop') { if (passed(0.03)) this.onStep('left'); if (passed(0.48)) this.onStep('right'); }
  }

  private springs(dt: number, pose: Pose): void {
    const f = this.now, heavy = pose.wet, jolt = clamp((pose.vy - this.lastVy) / dt / 60, -1.5, 1.5);
    this.lastVy = pose.vy;
    this.tailUp.step(dt, f.tail - 0.10 * heavy - (pose.mode === 'swim' ? 0 : clamp(pose.vy * 0.05, -0.5, 0.5)) - jolt * 0.2, lerp(2.2, 1.5, heavy), 0.32, f.tailHard);
    this.tailOut.step(dt, f.tailYaw - clamp(pose.turn * 0.17, -0.9, 0.9), lerp(2.0, 1.4, heavy), 0.34, f.tailHard);
    this.ear.step(dt, f.ears - clamp(pose.vy * 0.06, -0.6, 0.6), 4.5, 0.25, 0);
    // The scarf hangs by weight and streams with the wind of moving.
    const e = this.group.matrixWorld.elements, sway = this.clock * 2.4, wind = 0.24 * Math.min(8, pose.speed);
    const rush = smoothstep(-7, -19, pose.vy);
    v0.set(-e[8]! * wind, -1 - 0.13 * clamp(pose.vy, -9, 9) + 3 * rush, -e[10]! * wind);
    v0.x += rush * Math.sin(sway * 14) + 0.10 * Math.sin(sway) + 0.12 * wind * Math.sin(sway * 3.1); v0.y += 0.16 * wind * Math.sin(sway * 3.7 + 1); v0.z += 0.10 * Math.sin(sway * 0.8 + 2);
    const n = Math.max(1, Math.ceil(dt / 0.008)), h = dt / n;
    for (let s = 0; s < n; s++) this.scarf.forEach((l, i) => {
      const lead = i ? v1.copy(this.scarf[i - 1]!.dir).lerp(v0, 0.45) : v1.copy(v0), w = 11 - i * 2;
      l.v.addScaledVector(lead.normalize().sub(l.dir), w * w * h).multiplyScalar(Math.exp(-2 * 0.38 * w * h));
      l.dir.addScaledVector(l.v, h).normalize();
    });
  }

  /** Turn the numbers into joints. */
  private shapeUp(flip: number): void {
    const f = this.now, root = this.bones[0]!, hips = this.bone('hips'), spine = this.bone('spine'), chest = this.bone('chest');
    root.quaternion.setFromAxisAngle(X, flip);
    const rootAt = JOINTS[0]!.at, H = JOINTS[joint('hips')]!.at, wide = 1 / Math.sqrt(Math.max(0.4, f.stretch));
    hips.position.set(H[0] + f.x - rootAt[0], H[1] + f.y - rootAt[1], H[2] + f.z - rootAt[2]);
    hips.quaternion.setFromAxisAngle(Y, f.yaw).multiply(q0.setFromAxisAngle(X, f.pitch)).multiply(q0.setFromAxisAngle(Z, f.roll));
    hips.scale.set(wide, f.stretch, wide);
    spine.quaternion.setFromAxisAngle(Y, f.twist * 0.5).multiply(q0.setFromAxisAngle(X, f.bend * 0.5)).multiply(q0.setFromAxisAngle(Z, f.sideways * 0.5));
    chest.quaternion.copy(spine.quaternion);
    // Everything below works in root space, where hands and feet have been told to be.
    const hipsM = m0.compose(hips.position, hips.quaternion, hips.scale), chestM = m1.copy(hipsM);
    chestM.multiply(spineM.compose(spine.position, spine.quaternion, spine.scale)).multiply(spineM.compose(chest.position, chest.quaternion, chest.scale));
    chestQ.copy(hips.quaternion).multiply(spine.quaternion).multiply(chest.quaternion);
    hipsM0.copy(hipsM); hipsInv.copy(hipsM).invert(); chestInv.copy(chestM).invert(); hipsQI.copy(hips.quaternion).invert(); chestQI.copy(chestQ).invert();

    // Head: aims where told, whatever the body is up to. The neck takes a share.
    q0.setFromAxisAngle(Y, f.headYaw).multiply(q1.setFromAxisAngle(X, f.headPitch)).multiply(q1.setFromAxisAngle(Z, f.headRoll));
    q0.premultiply(chestQI);
    const neck = this.bone('neck').quaternion.identity().slerp(q0, 0.42);
    this.bone('head').quaternion.copy(neck).invert().multiply(q0);

    for (const [s, x] of SIDES) {
      const rig = RIG[s], C = JOINTS[joint('chest')]!.at, P = JOINTS[joint('hips')]!.at;
      // Paw: in chest space when free, in root space when it is holding on.
      const free = v0.set(f[`handX${s}`] - C[0], f[`handY${s}`] - C[1], f[`handZ${s}`] - C[2]);
      const held = v1.set(f[`handX${s}`] - rootAt[0], f[`handY${s}`] - rootAt[1], f[`handZ${s}`] - rootAt[2]).applyMatrix4(chestInv);
      const wrist = free.lerp(held, f[`hold${s}`]);
      const e = f[`elbow${s}`], pole = v2.set(x * (0.35 + 0.65 * e), -0.55 + 0.8 * e, -0.75 + 0.25 * e);
      this.bend(rig.arm, `arm${s}`, `fore${s}`, `hand${s}`, wrist, pole, C);
      rig.hand.to(v3.set(f[`aimX${s}`], f[`aimY${s}`], f[`aimZ${s}`]), v4.set(f[`palmX${s}`], f[`palmY${s}`], f[`palmZ${s}`]), q3);
      q1.copy(chestQI).multiply(q3);
      q3.slerp(q1, f[`hold${s}`]);
      this.bone(`hand${s}`).quaternion.copy(q2.invert()).multiply(q3);
      this.bone(`hand${s}`).scale.setScalar(this.handless && s === 'R' ? 0.02 : 1);
      const c = f[`curl${s}`];
      this.bone(`finger${s}`).quaternion.setFromAxisAngle(rig.curl, c * 0.95);
      this.bone(`tip${s}`).quaternion.setFromAxisAngle(rig.curl, c * 1.05);
      this.bone(`thumb${s}`).quaternion.setFromAxisAngle(rig.thumb, c * 0.8);

      // A planted foot rolls: heel first, then over the ball, and never through the floor.
      const pitch = f[`footPitch${s}`], loose = f[`loose${s}`], cp = Math.cos(pitch), sp = Math.sin(pitch), heel = pitch < 0;
      const least = heel ? 0.007 + 0.055 * cp - 0.045 * sp : 0.03 + 0.032 * cp + 0.097 * sp, roll = heel ? -0.045 + 0.055 * sp + 0.045 * cp : 0.097 * (1 - cp) + 0.032 * sp;
      const ankleY = lerp(Math.max(least, f[`footY${s}`]), f[`footY${s}`], loose), ankleZ = f[`footZ${s}`] + roll * (1 - loose);
      const down = (1 - loose) * smoothstep(0.05, 0.0, ankleY - least), toe = heel ? f[`toe${s}`] : lerp(f[`toe${s}`], -pitch, down);
      const ankleFree = v0.set(f[`footX${s}`] - P[0], ankleY - P[1], ankleZ - P[2]);
      const ankleHeld = v1.set(f[`footX${s}`] - rootAt[0], ankleY - rootAt[1], ankleZ - rootAt[2]).applyMatrix4(hipsInv);
      this.bend(rig.leg, `thigh${s}`, `shin${s}`, `foot${s}`, ankleFree.lerp(ankleHeld, 1 - loose), v2.set(x * 0.25, 0.1, 1), P);
      q3.setFromAxisAngle(Y, f[`footOut${s}`] * x).multiply(q1.setFromAxisAngle(X, pitch));
      q1.copy(hipsQI).multiply(q3);
      q3.slerp(q1, 1 - loose);
      this.bone(`foot${s}`).quaternion.copy(q2.invert()).multiply(q3);
      this.bone(`toes${s}`).quaternion.setFromAxisAngle(X, toe);

      const blink = this.blink > 0 ? Math.sin((1 - this.blink / 0.16) * Math.PI) : 0, lid = Math.max(f[`lid${s}`], blink * (1 - 0.3 * f.wide));
      this.bone(`lid${s}`).quaternion.setFromAxisAngle(rig.lid, lerp(-126 - 14 * f.wide, -31, clamp(lid)) * RAD);
      this.bone(`eye${s}`).scale.setScalar(1 + 0.15 * f.wide);
      const brow = this.bone(`brow${s}`), B = JOINTS[joint(`brow${s}`)]!.at, S = JOINTS[joint('head')]!.at;
      brow.position.set(B[0] - S[0], B[1] - S[1] + 0.02 * f.browUp, B[2] - S[2] - 0.004 * Math.abs(f.browUp));
      brow.quaternion.setFromAxisAngle(Z, f.browTilt * 0.42 * x);
      this.bone(`ear${s}`).quaternion.setFromAxisAngle(X, this.ear.at[0]! * 0.7).multiply(q1.setFromAxisAngle(Z, -0.3 * this.ear.at[0]! * x));
    }
    this.bone('jaw').quaternion.setFromAxisAngle(X, f.jaw * 0.46);
    this.bone('snout').quaternion.setFromAxisAngle(X, f.snout - f.jaw * 0.05);
    this.bone('snout').scale.set(1 + 0.62 * f.puff, 1 + 0.24 * f.puff, 1 + 0.1 * f.puff);

    // Tail: aims in root space and lags, so it swings against whatever the hips do. It lands on whatever is there: floor or water.
    const smack = this.afloat && (this.doing === 'rear' || this.doing === 'slap'), floor = smack ? FIT.waterline - 0.02 : 0.03;
    const link = TAIL.length / TAIL.parts, grounded = 1 - Math.max(f.looseL, f.looseR);
    const tailAt = v3.set(0, TAIL.root[1] - H[1], TAIL.root[2] - H[2]).applyMatrix4(hipsM0);
    let tailY = tailAt.y + rootAt[1];
    for (let i = 0; i < TAIL.parts; i++) {
      const arch = 0.42 + 0.4 * i + f.pitch + f.bend * 0.5, want = this.tailUp.at[i]! + f.tailCurl * i, out = this.tailOut.at[i]!;
      let up = want > arch ? arch + (want - arch) * 0.12 : want;
      if ((grounded > 0.5 || smack) && tailY + link * Math.sin(up + TAIL.up) < floor) { const flat = Math.asin(clamp((floor - tailY) / link, -1, 1)); up = (Math.cos(up + TAIL.up) >= 0 ? flat : -Math.PI - flat) - TAIL.up; }
      tailY += link * Math.sin(up + TAIL.up);
      q0.setFromAxisAngle(Y, out).multiply(q1.setFromAxisAngle(X, up)).multiply(q1.setFromAxisAngle(Z, f.tailTwist * (0.4 + 0.2 * i)));
      if (i) this.bone(`tail${i}`).quaternion.copy(q2).multiply(q0);
      // The first link undoes the squash of the body, or the tail would squash with it and miss the ground.
      else this.bone('tail0').matrix.compose(tailAt, q0, ONE).premultiply(hipsInv);
      q2.copy(q0).invert();
    }

    // Scarf tail, from world directions back into the chest, and never through the back.
    q0.setFromRotationMatrix(m0.extractRotation(this.group.matrixWorld)).multiply(root.quaternion).multiply(chestQ).invert();
    q2.identity();
    this.scarf.forEach((l, i) => {
      v0.copy(l.dir).applyQuaternion(q0);
      const flat = Math.hypot(v0.x, v0.y);
      if (flat < 0.6) { v0.y -= 0.6 - flat; v0.x -= 0.2; }
      v0.x = Math.min(v0.x, -0.12);
      // The back widens towards the hips, so the further down it hangs the further out it must go.
      v0.z = Math.min(v0.z, -0.06 - 0.32 * Math.max(0, -v0.y));
      SCARF_AIM.to(v0.normalize(), v1.set(0, 0, -1), q1);
      this.bone(`scarf${i}`).quaternion.copy(q2).multiply(q1);
      q2.copy(q1).invert();
    });

    this.grip.position.set(f.gripX - rootAt[0], f.gripY - rootAt[1], f.gripZ - rootAt[2]);
    this.grip.quaternion.setFromAxisAngle(Y, f.gripYaw).multiply(q1.setFromAxisAngle(Z, f.gripTilt)).multiply(q1.setFromAxisAngle(X, f.gripRoll));
  }

  /** Two-bone reach in the parent's space. Past full length the limb stretches like a cartoon. Leaves the lower bone's turn in q2. */
  private bend(l: Limb, upper: string, lower: string, end: string, goal: Vector3, pole: Vector3, parent: V3): void {
    const a = bendA.set(l.near.x - parent[0], l.near.y - parent[1], l.near.z - parent[2]), dir = bendD.copy(goal).sub(a), l1 = l.upper.length(), l2 = l.lower.length();
    const d = Math.max(0.02, dir.length()), grow = Math.max(1, d / ((l1 + l2) * 0.995)), s1 = l1 * grow, s2 = l2 * grow;
    dir.divideScalar(d);
    const x = clamp((s1 * s1 - s2 * s2 + d * d) / (2 * d), -s1, s1), h = Math.sqrt(Math.max(0, s1 * s1 - x * x));
    pole.addScaledVector(dir, -pole.dot(dir)).normalize();
    const first = bendE.copy(dir).multiplyScalar(x).addScaledVector(pole, h), second = bendF.copy(dir).multiplyScalar(d).sub(first);
    l.aimUpper.to(first, pole, q0); l.aimLower.to(second, pole, q2);
    this.bone(upper).quaternion.copy(q0);
    this.bone(lower).position.copy(l.upper).multiplyScalar(grow);
    this.bone(lower).quaternion.copy(q0.invert()).multiply(q2);
    this.bone(end).position.copy(l.lower).multiplyScalar(second.length() / l2);
  }
}
const ONE = new Vector3(1, 1, 1), spineM = new Matrix4(), hipsM0 = new Matrix4(), hipsInv = new Matrix4(), chestInv = new Matrix4(), chestQ = new Quaternion(), hipsQI = new Quaternion(), chestQI = new Quaternion();
const bendA = new Vector3(), bendD = new Vector3(), bendE = new Vector3(), bendF = new Vector3();
