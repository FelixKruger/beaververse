import { ready } from '../engine/ready.ts';
import { finish } from '../engine/slices.ts';
// Everything that grows, the creek, and the far distance.
import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, DoubleSide, Group, InstancedBufferAttribute, InstancedBufferGeometry, InstancedMesh, Matrix4, Mesh, Points, Quaternion, ShaderMaterial, Vector3 } from 'three';
import type { Object3D, PerspectiveCamera, Scene, WebGLRenderer } from 'three';
import type { Part, Solid } from '../contract.ts';
import { canopy, canopyGeometry } from '../engine/foliage.ts';
import type { CanopyLook, Puff } from '../engine/foliage.ts';
import { curve, hex, Kit } from '../engine/kit.ts';
import { bakeLandSteps, frondGeometry, makeFronds, makeGrass, makeLandSteps, makeTufts, plantSteps } from '../engine/land.ts';
import { Plant } from '../engine/land.ts';
import type { Land, PlantName, Tuft } from '../engine/land.ts';
import { clamp, fbm, lerp, noise3, rng, smoothstep } from '../engine/noise.ts';
import { paint } from '../engine/paint.ts';
import { quality, tier } from '../engine/quality.ts';
import type { V3 } from '../engine/sdf.ts';
import { GLSL_WORLD, U } from '../engine/uniforms.ts';
import { Water } from '../engine/water.ts';
import { CREEK, CREEK_LEVEL, creekDistance, DAM, damPoint, FALLS, groundHeight, PLACES, SPOTS, STAIR, stairPoint, TREE } from '../../shared/plan.ts';
import { POND } from '../../shared/pond.ts';
import { squareAt } from './village.ts';

const HALF = 96;
const lite = tier === 'low';
const flat = (p: V3): [number, number] => [p[0], p[2]];
const polar = (x: number, z: number) => ({ r: Math.hypot(x - DAM.x, z - DAM.z), a: Math.abs(Math.atan2(x - DAM.x, -(z - DAM.z))) });

/** Metres from the pond's edge. Negative in the water. */
function pondDistance(x: number, z: number): number {
  const k = Math.hypot(x / POND.b, z / POND.a);
  return k < 0.01 ? -POND.b : (k * (k - 1)) / Math.hypot(x / POND.b ** 2, z / POND.a ** 2);
}
/** Where the middle of the creek is, this far south. */
function creekX(z: number): number {
  for (let i = 1; i < CREEK.length; i++) { const [ax, az] = CREEK[i - 1]!, [bx, bz] = CREEK[i]!; if (z <= bz) return ax + (bx - ax) * clamp((z - az) / (bz - az)); }
  return CREEK[CREEK.length - 1]![0];
}

// ---- The ground ----

const door: [number, number] = [TREE.x, TREE.z + TREE.flare + 0.6], foot = stairPoint(0), nook = damPoint(PLACES.nook.angle, DAM.foot - 1);
/** Trodden ways between the places people want to be: points, then half-width. */
const WAYS: { points: [number, number][]; half: number }[] = [
  { half: 1.25, points: [[-0.6, 13], [-1.4, 19], [-2.2, 25], [-5.0, 31.5], [-7.4, 39], [-6.2, 47], [-9.5, 54.5], [-15.5, 62], [-19, 74], [-19, 96]] },
  { half: 1.1, points: [[2.5, 13], [4.2, 14.6], [6.8, 15.6], [9.5, 15.5], [12.6, 15.4], [18, 14.2], [24.5, 11], [31, 4], [foot[0] - 1, foot[2] + 0.5]] },
  { half: 0.85, points: [[12.6, 15.4], [13.6, 19.5], [13.2, 25.5]] },
  { half: 1.1, points: [[10, -3], [13, -4], [20, -5.4], [28, -5.6], [foot[0] - 1, foot[2]]] },
  { half: 1.2, points: [[0, -13], [door[0], door[1]]] },
  { half: 1.2, points: [[-10, 0.6], [-14, 0.2]] },
  { half: 0.95, points: [[-9, -7], [-13, -11.5], [-18.5, -16.5], [nook[0], nook[2]]] },
  { half: 0.95, points: [[-10, 6.5], [-14.4, 11.2], [-19.5, 12.8], [-25, 15.6]] },
  { half: 0.9, points: [[-3.4, 14], [-9.6, 13.2], [-14.4, 11.2]] },
];
const trod = WAYS.map((w) => {
  const points = curve(w.points.map(([x, z]) => [x, 0, z] as V3), 5), xs = points.map((p) => p[0]), zs = points.map((p) => p[2]);
  return { half: w.half, points, box: [Math.min(...xs) - 6, Math.max(...xs) + 6, Math.min(...zs) - 6, Math.max(...zs) + 6] as const };
});

/** Metres from the edge of the nearest way, or 40 when none is close. */
function wayDistance(x: number, z: number): number {
  let best = 40;
  for (const w of trod) if (x > w.box[0] && x < w.box[1] && z > w.box[2] && z < w.box[3]) for (let i = 1; i < w.points.length; i++) {
    const a = w.points[i - 1]!, b = w.points[i]!, dx = b[0] - a[0], dz = b[2] - a[2];
    if (Math.abs(x - a[0]) > 11 || Math.abs(z - a[2]) > 11) continue;
    const t = clamp(((x - a[0]) * dx + (z - a[2]) * dz) / (dx * dx + dz * dz));
    best = Math.min(best, Math.hypot(x - a[0] - dx * t, z - a[2] - dz * t) - w.half);
  }
  return best;
}

const shop = PLACES.workshop, shopFront: [number, number] = [shop.x + Math.sin(shop.yaw) * 6, shop.z + Math.cos(shop.yaw) * 6];
/** Paved yards besides the square: centre and radius. */
const YARDS: [number, number, number][] = [[shopFront[0], shopFront[1], 4.6], [PLACES.fire.x, PLACES.fire.z, 3.4], [door[0], door[1], 3.0], [foot[0] - 1, foot[2], 2.6]];

function cover(x: number, z: number, y: number): [number, number, number, number] {
  const { r, a } = polar(x, z);
  // The bed of the lake, behind the dam.
  if (a < 1.36 && r > DAM.outer + 2) return [0, 0, 0, 0];
  const pond = pondDistance(x, z), wob = (fbm(x * 0.28 + 7, z * 0.28, 3, 2) - 0.5) * 3.4, creek = z > 0 && z < HALF && Math.abs(x - 4) < 22 ? creekDistance(x, z) : 40;
  let stone = 1 - smoothstep(5.4, 8.0, pond + wob);
  for (const [cx, cz, cr] of YARDS) stone = Math.max(stone, 1 - smoothstep(cr * 0.72, cr * 1.15, Math.hypot(x - cx, z - cz) + wob * 0.4));
  stone *= smoothstep(2.5, 3.5, creek);
  const way = r < 100 ? wayDistance(x, z) : 40, path = (1 - smoothstep(-0.35, 0.45, way + wob * 0.12)) * smoothstep(2.6, 3.4, creek) * (1 - stone);
  const shore = smoothstep(-0.25, -0.47, y) * (creek < 4.4 || r > 48 ? 1 : 0);
  // Lawn near people, meadow beyond, thin grass and leaf litter under the trees.
  let grass = lerp(0.34, 1, smoothstep(0.1, 3.4, way)) * lerp(0.42, 1, smoothstep(7, 13, pond));
  const wood = woods(x, z), litter = wood * smoothstep(0.50, 0.68, fbm(x * 0.16, z * 0.16, 5, 2));
  grass *= 1 - 0.55 * wood;
  grass *= (1 - smoothstep(0.08, 0.45, stone)) * (1 - smoothstep(0.1, 0.6, path)) * (1 - shore) * (1 - litter);
  // Nothing sprouts through the pond, the trunk, the workshop, the fire, the stair or the dam.
  grass *= smoothstep(1.4, 2.4, pond) * smoothstep(TREE.flare - 0.4, TREE.flare + 0.8, Math.hypot(x - TREE.x, z - TREE.z)) * smoothstep(1.2, 2.2, Math.hypot(x - PLACES.fire.x, z - PLACES.fire.z));
  const dx = x - shop.x, dz = z - shop.z, u = dx * Math.cos(shop.yaw) - dz * Math.sin(shop.yaw), v = dx * Math.sin(shop.yaw) + dz * Math.cos(shop.yaw);
  grass *= smoothstep(-0.1, 0.5, Math.max(Math.abs(u) - shop.w / 2, Math.abs(v) - shop.d / 2));
  if (a < DAM.east + 0.05) grass *= 1 - smoothstep(DAM.foot - 0.9, DAM.foot - 0.1, r) * (1 - smoothstep(1.58, DAM.east + 0.05, a) * smoothstep(DAM.outer + 1, DAM.outer + 2, r));
  if (a > STAIR.to - 0.02 && a < STAIR.from + 0.03 && x > 0) grass *= 1 - smoothstep(STAIR.radius - STAIR.width * 0.8, STAIR.radius - STAIR.width * 0.4, r);
  // Nor through the pools under the falls.
  if (r > 34 && r < DAM.foot) for (const f of FALLS) grass *= smoothstep(0, 0.6, Math.abs(Math.atan2(x - DAM.x, -(z - DAM.z)) - f.angle) * r - f.width / 2 - 1.1 + 2.5 * smoothstep(1.6, 3.6, Math.abs(r - 36.8)));
  // The village lays real flags in its square. Both channels full tells the ground to paint only the bed they lie in.
  const flags = r < 40 ? squareAt(x, z) : 0, bed = smoothstep(0.1, 0.5, flags);
  return [grass * (1 - smoothstep(0.04, 0.3, flags)), lerp(path, 1, bed), lerp(stone, 1, bed), shore];
}

/** 0 in the open, 1 deep under the trees. */
function woods(x: number, z: number): number {
  const { r, a } = polar(x, z);
  if (a < 1.42) return 0;
  const gap = Math.abs(x - creekX(z) + 1) - 9 - Math.max(0, z - 26) * 0.13;
  return smoothstep(39, 50, r + (fbm(x * 0.05, z * 0.05, 9, 2) - 0.5) * 12) * smoothstep(0, 9, gap) * smoothstep(1.42, 1.6, a);
}

// ---- The creek ----

/** Places where stones crowd the creek and the water breaks white. */
const NARROWS: [number, number, number][] = [[8.5, 9.0, 1.5], [6.6, 22.0, 1.7], [2.8, 27.6, 1.8], [-1.6, 37.2, 1.6], [2.2, 51.4, 2]];

function flow(x: number, z: number): [number, number, number] {
  let best = Infinity, vx = 0, vz = 1;
  for (let i = 1; i < CREEK.length; i++) {
    const [ax, az] = CREEK[i - 1]!, [bx, bz] = CREEK[i]!, dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz), t = clamp(((x - ax) * dx + (z - az) * dz) / (l * l)), d = Math.hypot(x - ax - dx * t, z - az - dz * t);
    if (d < best) { best = d; vx = dx / l; vz = dz / l; }
  }
  const lively = NARROWS.reduce((s, [nx, nz, nr]) => Math.max(s, 1 - smoothstep(nr * 0.5, nr * 1.6, Math.hypot(x - nx, z - nz))), 0), speed = (0.55 + 1.1 * lively) * (1 - 0.6 * smoothstep(60, 80, z));
  return [vx * speed, vz * speed, 0.03 + 0.62 * lively];
}

// ---- Trees ----

const TINTS = { fresh: '#86a83e', oak: '#5b9442', deep: '#3a7850', gold: '#e0a033', rust: '#c4602c', wine: '#a8463a', pine: '#3d7a42', blue: '#478058' };
/** Neutral light and shade. Each tree's own colour multiplies it. */
const SHADED: Omit<CanopyLook, 'size'> = { leaf: 'broad', dark: '#7d8f96', mid: '#cfd0c4', light: '#fffbe2' };

export const OAK: Puff[] = [
  { c: [0.2, 8.4, 0], r: 2.35 }, { c: [2.5, 7.0, 0.7], r: 2.05 }, { c: [-2.3, 7.4, 1.0], r: 1.95 }, { c: [0.3, 7.1, 2.6], r: 1.8 }, { c: [-0.5, 7.3, -2.5], r: 1.9 },
  { c: [3.9, 5.5, -0.9], r: 1.35 }, { c: [-3.9, 5.8, -0.5], r: 1.45 }, { c: [1.6, 5.3, 3.3], r: 1.15 }, { c: [-2.0, 5.2, 3.0], r: 1.1 }, { c: [1.6, 5.4, -3.2], r: 1.2 },
  { c: [4.7, 6.7, 1.7], r: 0.8 }, { c: [-1.3, 10.2, 0.5], r: 1.1 }, { c: [1.7, 9.8, -0.8], r: 1.0 }, { c: [-4.4, 7.1, 1.5], r: 0.75 },
].map((p) => ({ ...p, squash: 0.76 }) as Puff);
export const MAPLE: Puff[] = [
  { c: [0, 6.0, 0], r: 2.1 }, { c: [0.3, 8.6, 0.2], r: 1.9 }, { c: [-0.1, 10.7, -0.1], r: 1.35 }, { c: [1.8, 6.6, 0.8], r: 1.35 }, { c: [-1.7, 7.1, 0.7], r: 1.4 }, { c: [0.3, 5.1, -1.8], r: 1.25 },
  { c: [-0.6, 4.6, 1.9], r: 1.1 }, { c: [1.3, 9.1, -1.0], r: 1.05 }, { c: [-1.0, 9.5, 0.9], r: 0.95 }, { c: [0.4, 12.0, 0.2], r: 0.7 }, { c: [2.4, 5.0, -0.4], r: 0.75 },
].map((p) => ({ ...p, squash: 0.95 }) as Puff);

/** A fir: skirts of drooping boughs, each a bent strip painted with needles. */
function firGeometry(tiers: number, boughs: number, steps: number, cols: 2 | 3): BufferGeometry {
  const P: number[] = [], N: number[] = [], T: number[] = [], K: number[] = [], I: number[] = [], rand = rng(tiers * 13);
  const strip = (yaw: number, y: number, len: number, wide: number, up: number, drop: number) => {
    const c = Math.cos(yaw), s = Math.sin(yaw), us = cols === 3 ? [-1, 0, 1] : [-1, 1];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps, r = len * t, h = y + len * (up * t - drop * t * t), o = P.length / 3;
      for (const u of us) { const w = u * wide * 0.5; P.push(c * r - s * w, h - Math.abs(u) * wide * (cols === 3 ? 0.16 : 0), s * r + c * w); N.push(c * 0.72 - s * u * 0.42, 0.62, s * 0.72 + c * u * 0.42); T.push(u * 0.5 + 0.5, t); K.push(Plant.bough); }
      if (i) for (let k = 0; k < cols - 1; k++) { const a = o - cols + k, b = o + k; I.push(a, a + 1, b, a + 1, b + 1, b); }
    }
  };
  for (let i = 0; i < tiers; i++) {
    const t = i / (tiers - 1), y = lerp(1.6, 11.0, Math.pow(t, 0.94)), len = 0.32 + 2.55 * Math.pow(1 - t, 0.86), n = Math.max(4, Math.round(boughs * (1 - 0.42 * t))), turn = rand() * 6.28;
    for (let k = 0; k < n; k++) strip(turn + (k / n) * 6.2832 + (rand() - 0.5) * 0.35, y + (rand() - 0.5) * 0.35, len * (0.84 + 0.34 * rand()), len * 0.56 + 0.30, 0.16, 0.52 + 0.22 * rand());
  }
  for (let k = 0; k < 4; k++) strip(k * 1.571, 10.5 + k * 0.08, 0.05, 0.36, 24, 0);
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(P), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(N), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(T), 2)); g.setAttribute('aCell', new BufferAttribute(new Float32Array(K), 1)); g.setIndex(I);
  return g;
}

/** Trunk with forks and roots that grip the ground, up to where the leaves hide it. */
export function trunkGeometry(kind: 'oak' | 'maple' | 'pine'): BufferGeometry {
  const kit = new Kit(kind === 'oak' ? 31 : kind === 'maple' ? 32 : 33), sides = lite || kind === 'pine' ? 5 : 9, bark = { color: kind === 'oak' ? '#80604a' : kind === 'maple' ? '#8f7663' : '#6f4f3e', kind: 'bark', moss: 0.42, vary: 0.04 } as const;
  const thick = kind === 'oak' ? 0.52 : kind === 'maple' ? 0.34 : 0.32, top = kind === 'oak' ? 5.4 : kind === 'maple' ? 7.5 : 11.6, bow = kind === 'pine' ? 0.05 : 0.3;
  kit.tube(curve([[0, -0.4, 0], [bow * 0.5, top * 0.2, 0.05], [bow, top * 0.5, -0.1], [bow * 0.2, top, 0]], lite || kind === 'pine' ? 1 : 3), (t, q) => thick * (1 - (kind === 'pine' ? 0.93 : 0.55) * t + Math.max(0, 0.2 - t) * 3.4 * (0.55 + 0.45 * Math.sin(q * 5 + 1))) * (0.95 + 0.1 * Math.sin(q * 3 + t * 6)), bark, sides, false);
  const roots = kind === 'pine' ? 3 : lite ? 3 : 6;
  for (let i = 0; i < roots; i++) { const q = (i / roots) * 6.28 + kit.r(-0.3, 0.3), l = thick * kit.r(3.2, 5.2), c = Math.cos(q), s = Math.sin(q), side = kit.r(-0.5, 0.5); kit.tube([[c * thick * 0.7, thick * 1.5, s * thick * 0.7], [c * l * 0.42 - s * side * 0.2, thick * 0.42, s * l * 0.42 + c * side * 0.2], [c * l * 0.75 - s * side * 0.6, 0.05, s * l * 0.75 + c * side * 0.6], [c * l, -0.3, s * l]], (t) => thick * (0.44 - 0.30 * t), bark, lite || kind === 'pine' ? 4 : 6, false); }
  if (kind !== 'pine') for (const [x, y, z, w] of kind === 'oak' && !lite ? [[2.3, 6.6, 0.6, 0.27], [-2.2, 7.0, 0.8, 0.25], [0.3, 6.8, 2.3, 0.2], [-0.4, 7.0, -2.2, 0.22], [3.6, 5.3, -0.8, 0.13], [-3.6, 5.6, -0.4, 0.14]] as const : [[1.6, 6.4, 0.7, 0.14], [-1.5, 6.9, 0.6, 0.14]] as const) { const from = top * (0.52 + 0.1 * kit.r()); kit.tube(curve([[bow * 0.8, from, 0], [x * 0.45, lerp(from, y, 0.35), z * 0.45], [x, y, z]], 3), (t) => w * (1.15 - 0.6 * t), bark, lite ? 4 : 6, false); }
  return kit.build();
}

interface Planted { x: number; z: number; s: number; yaw: number; tint: string; tall: number }

/** Let one shape of tree come in many colours. */
function tinted(mesh: Mesh, at: Planted[]): Mesh {
  const m = mesh.material as ShaderMaterial, own = m.clone(), c = new Color(), rand = rng(at.length + 3), many = mesh as InstancedMesh;
  own.uniforms = m.uniforms;
  // After sunset gold and rust would turn to mud, so leaves drift towards teal the way eyes do.
  own.vertexShader = m.vertexShader.replace('vC = color;', 'vC = color * instanceColor; vC = mix(vC, (dot(vC, vec3(0.4, 0.5, 0.1)) * vec3(0.40, 0.72, 0.62) + vC * 0.9) * 1.25, uNight * 0.75);');
  mesh.material = own;
  at.forEach((t, i) => { const [r, g, b] = hex(t.tint), k = 0.85 + rand() * 0.34, w = 0.93 + rand() * 0.14; many.setColorAt(i, c.setRGB(r * k * w, g * k, (b * k) / w)); });
  return mesh;
}
const stood = (t: Planted, sink = 0) => new Matrix4().compose(new Vector3(t.x, groundHeight(t.x, t.z) - sink, t.z), new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), t.yaw), new Vector3(t.s, t.s * t.tall, t.s));

/** The characterful ones, placed by hand where they frame a view. */
const HEROES: Planted[] = [
  { x: -15.5, z: 31.5, s: 1.32, yaw: 0.4, tint: TINTS.gold, tall: 0.98 },
  { x: 21.5, z: 27.5, s: 1.4, yaw: 2.2, tint: TINTS.fresh, tall: 0.95 },
  { x: -16.8, z: 44, s: 1.2, yaw: 4.0, tint: TINTS.oak, tall: 1.05 },
  { x: 15.5, z: 41.5, s: 1.12, yaw: 5.2, tint: TINTS.rust, tall: 1.0 },
  { x: -36.5, z: 26, s: 1.35, yaw: 1.2, tint: TINTS.oak, tall: 1.0 },
  { x: 36, z: 27.5, s: 1.25, yaw: 3.3, tint: TINTS.gold, tall: 1.02 },
];

function plantTrees(solids: Solid[]): { oak: Planted[]; maple: Planted[]; pine: Planted[]; far: Tuft[] } {
  const rand = rng(1207), out = { oak: [] as Planted[], maple: [] as Planted[], pine: [] as Planted[], far: [] as Tuft[] }, all: { x: number; z: number; r: number }[] = HEROES.map((h) => ({ x: h.x, z: h.z, r: 5.4 }));
  all.push({ x: PLACES.westElder.x, z: PLACES.westElder.z, r: 8 }, { x: PLACES.eastElder.x, z: PLACES.eastElder.z, r: 8 }, { x: WILLOW.x, z: WILLOW.z, r: 5 });
  const wanted = lite ? 50 : 128;
  for (let i = 0, n = 0; i < 9000 && n < wanted; i++) {
    const a = 1.5 + rand() * (Math.PI * 2 - 3), r = 40 + Math.pow(rand(), 1.2) * 48, x = DAM.x + Math.sin(a) * r, z = DAM.z - Math.cos(a) * r, w = woods(x, z), way = wayDistance(x, z);
    if (rand() > w || way < 2.6 || Math.max(Math.abs(x), Math.abs(z)) > 91 || creekDistance(x, z) < 5 || groundHeight(x, z) < 0.25) continue;
    // Pines stand together, and so do the ones that turn gold first.
    const grove = fbm(x * 0.035 + 4, z * 0.035, 2, 2), pine = grove > 0.56 || (rand() < 0.16 && r > 46), oak = !pine && rand() < 0.62, s = (oak ? 0.82 : 0.9) + rand() * 0.42, own = pine ? 2.5 : oak ? 3.9 : 2.7;
    if (all.some((t) => Math.hypot(t.x - x, t.z - z) < (t.r + own) * 0.72)) continue;
    const warm = fbm(x * 0.045 + 31, z * 0.045, 6, 2) + (rand() - 0.5) * 0.12;
    const tint = pine ? (rand() < 0.5 ? TINTS.pine : TINTS.blue) : warm > 0.57 ? (rand() < 0.5 ? TINTS.rust : TINTS.wine) : warm > 0.50 ? TINTS.gold : warm > 0.44 ? TINTS.fresh : rand() < 0.5 ? TINTS.oak : TINTS.deep;
    all.push({ x, z, r: own }); n++;
    out[pine ? 'pine' : oak ? 'oak' : 'maple'].push({ x, z, s, yaw: rand() * 6.28, tint, tall: 0.92 + rand() * 0.26 });
    if (r < 62) solids.push({ x, z, y0: -4, y1: 40, r: 0.62 * s });
  }
  for (const h of HEROES) solids.push({ x: h.x, z: h.z, y0: -4, y1: 40, r: 0.72 * h.s });
  const distant = lite ? 800 : 2600;
  for (let i = 0, n = 0; i < 20000 && n < distant; i++) {
    const a = rand() * 6.2832, r = 66 + Math.pow(rand(), 1.1) * 262, x = DAM.x + Math.sin(a) * r, z = DAM.z - Math.cos(a) * r, inside = Math.max(Math.abs(x), Math.abs(z)) < HALF - 1, y = farHeight(x, z);
    // Painted trees keep their distance from anywhere people can walk.
    if (Math.min(r - 45, Math.hypot(x - 2, z - 34) - 26) < 27) continue;
    if (inside ? rand() > woods(x, z) : y < 14.4 && Math.abs(polar(x, z).a) < 1.6 || y < 0.6) continue;
    if (inside && all.some((t) => Math.hypot(t.x - x, t.z - z) < t.r + 1.5)) continue;
    const pine = fbm(x * 0.02 + 4, z * 0.02, 2, 2) > 0.49, warm = fbm(x * 0.03 + 31, z * 0.03, 6, 2) + (rand() - 0.5) * 0.14, s = 0.9 + rand() * 0.7 + r * 0.0016;
    const tall = (pine ? 13.5 : 11) * s * (0.85 + rand() * 0.35), tint = hex(pine ? (rand() < 0.5 ? TINTS.pine : TINTS.blue) : warm > 0.56 ? TINTS.rust : warm > 0.5 ? TINTS.gold : warm > 0.45 ? TINTS.fresh : rand() < 0.5 ? TINTS.oak : TINTS.deep), k = (pine ? 2.2 : warm > 0.56 ? 1.25 : 1.8) * (0.8 + rand() * 0.4);
    out.far.push({ x, y: y - 0.9, z, plant: pine ? 'fir' : 'crown', wide: tall * (pine ? 0.92 : 1.12), tall, tint: tint.map((v) => v * k) as V3 });
    n++;
  }
  return out;
}

const WILLOW = { x: 17.6, z: 23.4 };
/** One old willow trailing its hair over the bank, for the spot that asks for somewhere quiet. */
function willow(kit: Kit): Mesh[] {
  const rand = rng(88), y = groundHeight(WILLOW.x, WILLOW.z), puffs: Puff[] = [{ c: [0, 6.9, 0], r: 1.8 }, { c: [-1.8, 6.3, 0.4], r: 1.35 }, { c: [1.7, 6.4, -0.5], r: 1.3 }, { c: [0.1, 6.1, 1.8], r: 1.25 }, { c: [-0.2, 6.2, -1.7], r: 1.2 }];
  const bark = { color: '#7b6550', kind: 'bark', moss: 0.5 } as const;
  kit.at(WILLOW.x, y, WILLOW.z, 0, () => {
    kit.tube(curve([[0, -0.4, 0], [-0.3, 1.3, 0.1], [0.1, 3.0, 0.1], [-0.2, 5.8, 0]], 4), (t, q) => 0.62 * (1 - 0.5 * t + Math.max(0, 0.2 - t) * 3 * (0.55 + 0.45 * Math.sin(q * 5))), bark, 10, false);
    for (const [x, h, z] of [[-1.9, 6.2, 0.4], [1.7, 6.3, -0.5], [0.1, 6.0, 1.7]] as const) kit.tube(curve([[0, 3.0, 0.1], [x * 0.5, 4.8, z * 0.5], [x, h, z]], 3), (t) => 0.27 - 0.17 * t, bark, 6, false);
    for (let i = 0; i < 6; i++) { const q = i * 1.05 + 0.3, l = 1.7 + rand(); kit.tube([[Math.cos(q) * 0.5, 0.8, Math.sin(q) * 0.5], [Math.cos(q) * l * 0.5, 0.2, Math.sin(q) * l * 0.5], [Math.cos(q) * l, -0.3, Math.sin(q) * l]], (t) => 0.28 - 0.18 * t, bark, 6, false); }
  });
  const P: number[] = [], N: number[] = [], T: number[] = [], K: number[] = [], I: number[] = [], strands = lite ? 44 : 120, steps = lite ? 3 : 5;
  for (let i = 0; i < strands; i++) {
    const a = i * 2.39996, d = 0.9 + 2.0 * Math.sqrt(rand()), top = 7.0 - d * 0.42 + rand() * 0.4, low = 0.8 + rand() * 2.2, c = Math.cos(a), s = Math.sin(a), wide = 0.62 + rand() * 0.4, turn = (rand() - 0.5) * 1.2, wx = Math.cos(a + 1.571 + turn), wz = Math.sin(a + 1.571 + turn);
    for (let j = 0; j <= steps; j++) { const t = j / steps, out = d + 0.95 * Math.sin(Math.min(1, t * 1.6) * 1.571), h = lerp(top, low, Math.pow(t, 1.25)), o = P.length / 3; for (const u of [-0.5, 0.5]) { P.push(c * out + wx * wide * u, h, s * out + wz * wide * u); N.push(c * 0.8 + wx * u * 0.5, 0.5, s * 0.8 + wz * u * 0.5); T.push(u + 0.5, t); K.push(Plant.strand); } if (j) I.push(o - 2, o - 1, o, o - 1, o + 1, o); }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(P), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(N), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(T), 2)); g.setAttribute('aCell', new BufferAttribute(new Float32Array(K), 1)); g.setIndex(I);
  const at = [{ x: WILLOW.x, z: WILLOW.z, s: 1.12, yaw: 0, tint: '#8fae50', tall: 1 }], hair = makeFronds(g, at.map((t) => stood(t)), [hex('#a4c062').map((v) => v * 2.1) as V3]);
  hair.castShadow = true;
  return [hair, tinted(canopy(canopyGeometry(puffs, { ...SHADED, size: lite ? 1.0 : 0.6, density: 1.3, seed: 9 }), 'broad', at.map((t) => stood(t)), 0.2), at)];
}

// ---- Undergrowth ----

const FRESH: V3[] = [hex('#f6c983'), hex('#e3a35c'), hex('#b5652f')];
/** A beaver's work: a stub of wood gnawed to a blunt point in overlapping scoops. Points along +y from the origin. */
function chewed(kit: Kit, r: number, tall: number, flat = 0.24): void {
  const rows = lite ? 6 : 12, sides = lite ? 18 : 30, bites = 3, teeth = 6, seed = kit.r(0, 60), P: number[] = [], N: number[] = [], C: number[] = [], T: number[] = [], I: number[] = [];
  const bite = (t: number, q: number) => {
    const s = t * bites + (noise3(Math.cos(q) * 1.2 + seed, Math.sin(q) * 1.2, 2) - 0.5) * 0.7, ring = Math.floor(s), v = s - ring, u = (((q / 6.2832) * teeth + ring * 0.5 + noise3(ring, seed, 4) + 20) % 1) - 0.5;
    return { far: Math.min(1.2, u * u * 3.6 + (v - 0.42) ** 2 * 3.2), v };
  };
  const at = (raw: number, q: number) => { const t = Math.max(0, raw), w = r * (lerp(1, flat, Math.pow(t, 0.72)) - 0.19 * (1 - Math.min(1, bite(t, q).far)) * (1 - 0.5 * t)); return new Vector3(Math.cos(q) * w, t * tall, Math.sin(q) * w); };
  for (let i = 0; i <= rows; i++) for (let j = 0; j <= sides; j++) {
    const t = i / rows, q = (j / sides) * 6.2832, p = at(t, q), n = at(t + 0.03, q).sub(at(t - 0.03, q)).cross(at(t, q + 0.08).sub(at(t, q - 0.08))).normalize(), { far, v } = bite(t, q), ridge = smoothstep(0.66, 0.92, far);
    P.push(p.x, p.y, p.z); N.push(n.x, n.y, n.z); T.push(t * tall, q * r);
    C.push(...FRESH[0]!.map((c, k) => lerp(lerp(c, FRESH[1]![k]!, smoothstep(0.7, 0.1, v) * 0.8), FRESH[2]![k]!, ridge * 0.85) * 1.22));
    if (i < rows && j < sides) { const o = i * (sides + 1) + j; I.push(o, o + sides + 1, o + 1, o + 1, o + sides + 1, o + sides + 2); }
  }
  const o = P.length / 3; P.push(0, tall * 1.03, 0); N.push(0, 1, 0); T.push(0, 0); C.push(...FRESH[0]!);
  for (let j = 0; j < sides; j++) I.push(rows * (sides + 1) + j, o, rows * (sides + 1) + j + 1);
  kit.tris(P, N, T, I, { color: '#ffffff', kind: 'plain' }, C);
}

const ICO: { points: Vector3[]; faces: number[][] }[] = [];
/** A sphere of triangles, split `level` times. */
function ico(level: number): { points: Vector3[]; faces: number[][] } {
  const hit = ICO[level];
  if (hit) return hit;
  if (!level) {
    const t = (1 + Math.sqrt(5)) / 2, points = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map((p) => new Vector3(...(p as V3)).normalize());
    return (ICO[0] = { points, faces: [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]] });
  }
  const from = ico(level - 1), points = [...from.points], seen = new Map<string, number>(), faces: number[][] = [];
  const mid = (a: number, b: number) => { const key = a < b ? `${a} ${b}` : `${b} ${a}`; let i = seen.get(key); if (i === undefined) { i = points.push(points[a]!.clone().add(points[b]!).normalize()) - 1; seen.set(key, i); } return i; };
  for (const [a, b, c] of from.faces as [number, number, number][]) { const p = mid(a, b), q = mid(b, c), s = mid(c, a); faces.push([a, p, s], [b, q, p], [c, s, q], [p, q, s]); }
  return (ICO[level] = { points, faces });
}
/** A stone split along a dozen planes with worn edges: flat faces, soft corners, light along every ridge. */
function boulder(kit: Kit, x: number, y: number, z: number, size: V3, color: string, moss: number, level: number): void {
  const { points, faces } = ico(level), planes: { n: Vector3; d: number }[] = [], P: number[] = [], N: number[] = [], T: number[] = [], C: number[] = [], base = hex(color), tone = kit.r(0.88, 1.1), yaw = kit.r(0, 6.28);
  for (let i = 0; i < 13; i++) { const h = 1 - 2 * ((i + 0.5) / 13), a = i * 2.39996 + kit.r(-0.5, 0.5), s = Math.sqrt(1 - h * h); planes.push({ n: new Vector3(Math.cos(a) * s, h + kit.r(-0.2, 0.2), Math.sin(a) * s).normalize(), d: kit.r(0.72, 1.0) }); }
  const n = new Vector3(), sharp = 15;
  for (const p of points) {
    let sum = 0, top = 0; n.set(0, 0, 0);
    for (const q of planes) { const w = Math.exp(sharp * (p.dot(q.n) / q.d)); sum += w; top = Math.max(top, w); n.addScaledVector(q.n, w); }
    const k = sharp / Math.log(sum), ridge = smoothstep(0.95, 0.5, top / sum), low = smoothstep(-0.55, 0.35, p.y * k);
    P.push(p.x * k * size[0], p.y * k * size[1], p.z * k * size[2]); n.set(n.x / size[0], n.y / size[1], n.z / size[2]).normalize(); N.push(n.x, n.y, n.z); T.push(p.x, p.y);
    const lit = tone * (0.62 + 0.38 * low) * (1 + 0.20 * ridge); C.push(base[0] * lit * (1 + 0.05 * ridge), base[1] * lit, base[2] * lit * (1.05 - 0.09 * ridge));
  }
  kit.at(x, y, z, yaw, () => kit.tris(P, N, T, faces.flat(), { color, kind: 'stone', moss }, C));
}

const GREEN: V3 = [0.30, 0.56, 0.16], FERNS: V3[] = [hex('#8fc04e'), hex('#6fae4e'), hex('#a9c455'), hex('#4f9a56')];
type Frond = { at: Matrix4; tint: V3 };

/** Gathers undergrowth: solid things into one kit, painted plants into one list, ferns and docks into instances. */
class Thicket {
  readonly kit = new Kit(77);
  readonly tufts: Tuft[] = [];
  readonly ferns: Frond[] = [];
  readonly docks: Frond[] = [];
  readonly bushes: Planted[] = [];
  readonly solids: Solid[];
  readonly rand = rng(404);
  constructor(solids: Solid[]) { this.solids = solids; }

  tuft(x: number, z: number, plant: PlantName, wide: number, tall: number, tint?: V3, y = groundHeight(x, z)): void {
    const k = 0.85 + this.rand() * 0.35;
    this.tufts.push({ x, y, z, plant, wide: wide * k, tall: tall * k, ...(tint ? { tint: tint.map((v) => v * (0.8 + 0.4 * this.rand())) as V3 } : {}) });
  }
  private frond(list: Frond[], x: number, z: number, s: number): void {
    const lean = new Quaternion().setFromAxisAngle(new Vector3(Math.cos(x * 9), 0, Math.sin(x * 9)), 0.12), turn = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), this.rand() * 6.28);
    list.push({ at: new Matrix4().compose(new Vector3(x, groundHeight(x, z) - 0.03, z), lean.multiply(turn), new Vector3(s, s, s)), tint: FERNS[Math.floor(this.rand() * 4)]!.map((v) => v * 1.75) as V3 });
  }
  fern(x: number, z: number, s = 1): void { this.frond(this.ferns, x, z, s * (0.85 + 0.3 * this.rand())); }
  dock(x: number, z: number, s = 1): void { this.frond(this.docks, x, z, s * (0.85 + 0.3 * this.rand())); }
  bush(x: number, z: number, s = 1, tint: string = TINTS.oak): void { this.bushes.push({ x, z, s, yaw: this.rand() * 6.28, tint, tall: 0.85 + this.rand() * 0.3 }); }

  /** A boulder bedded in, with its skirt. */
  rock(x: number, z: number, r: number, skirt = true, y = groundHeight(x, z)): void {
    // Leave room where someone will build.
    if (r > 0.3 && SPOTS.some((q) => q.at[1] < 1 && Math.hypot(q.at[0] - x, q.at[2] - z) < q.size / 2 + r + 0.3)) return;
    const tone = this.rand();
    boulder(this.kit, x, y + r * 0.22, z, [r * (1.08 + 0.3 * this.rand()), r * (0.70 + 0.24 * this.rand()), r * (0.88 + 0.25 * this.rand())], tone < 0.4 ? '#9aa1a8' : tone < 0.75 ? '#aeaca4' : '#b8a994', r > 0.35 ? 0.62 : 0.3, r > 0.55 ? (lite ? 1 : 2) : r > 0.2 ? 1 : 0);
    if (r > 0.5) this.solids.push({ x, z, y0: y - 1, y1: y + r * 0.8, r: r * 0.9 });
    if (!skirt) return;
    const n = Math.round(4 + r * 6);
    for (let i = 0; i < n; i++) { const q = (i / n) * 6.28 + this.rand() * 0.6, d = r * (1.02 + 0.22 * this.rand()), k = this.rand(); this.tuft(x + Math.cos(q) * d, z + Math.sin(q) * d, k < 0.5 ? 'lawn' : k < 0.8 ? 'arching' : 'clover', 0.44, 0.24 + 0.1 * r, GREEN); }
  }
  pebbles(x: number, z: number, reach: number, n: number): void {
    for (let i = 0; i < n; i++) { const q = this.rand() * 6.28, d = reach * Math.sqrt(this.rand()); this.rock(x + Math.cos(q) * d, z + Math.sin(q) * d, 0.06 + 0.15 * this.rand() ** 2, false); }
  }
  ring(x: number, z: number, r: number, n: number, fn: (x: number, z: number, i: number) => void): void { for (let i = 0; i < n; i++) { const q = (i / n) * 6.28 + this.rand() * 0.8, d = r * (0.7 + 0.5 * this.rand()); fn(x + Math.cos(q) * d, z + Math.sin(q) * d, i); } }

  mushrooms(x: number, z: number, n: number, glow: boolean): void {
    for (let i = 0; i < (lite ? n * 0.5 : n); i++) {
      const q = this.rand() * 6.28, d = 0.10 + 0.13 * i, X = x + Math.cos(q) * d, Z = z + Math.sin(q) * d, s = 0.75 + this.rand() * 0.95, y = groundHeight(X, Z) - 0.02, tilt = (this.rand() - 0.5) * 0.4;
      this.kit.at(X, y, Z, this.rand() * 6, () => {
        this.kit.turned([[0.026, 0], [0.016, 0.07], [0.014, 0.19]], { color: '#efe2c4', kind: 'skin' }, 6);
        if (glow) this.kit.turned([[0.014, 0.176], [0.052, 0.160], [0.066, 0.166]], { color: '#8fe6d6', kind: 'glow', glow: 0.95, phase: 0.86 + 0.1 * this.rand(), vary: 0.1 }, lite ? 5 : 9);
        if (glow) this.kit.turned([[0.066, 0.165], [0.071, 0.172], [0.065, 0.192]], { color: '#7fd6c8', kind: 'glow', glow: 0.7, phase: 0.9, vary: 0.1 }, lite ? 5 : 9);
        this.kit.turned([[glow ? 0.062 : 0.015, 0.160], [0.069, 0.168], [0.060, 0.202], [0.038, 0.236], [0.014, 0.258], [0, 0.262]], { color: glow ? '#8fc7bd' : this.rand() < 0.5 ? '#b5522e' : '#c98a45', kind: 'skin' }, lite ? 5 : 9);
      }, tilt, 0, s);
    }
  }
  /** A felled log lying in the grass, one end gnawed. */
  log(x: number, z: number, yaw: number, len: number, r: number): void {
    const c = Math.sin(yaw), s = Math.cos(yaw), h = (t: number) => groundHeight(x + c * t, z + s * t) + r * 0.62, a = h(-len / 2), b = h(len / 2);
    this.kit.at(x, (a + b) / 2, z, yaw, () => {
      this.kit.tube([[0, 0, -len / 2], [0.04, 0.03, -len / 6], [-0.03, 0.02, len / 6], [0, 0, len / 2]], (t, q) => r * (1 - 0.14 * t) * (0.95 + 0.07 * Math.sin(q * 3 + t * 5)), { color: '#76563f', kind: 'bark', moss: 0.85 }, lite ? 8 : 12);
      this.kit.at(0, 0, len / 2, 0, () => chewed(this.kit, r * 0.86, r * 1.5), Math.PI / 2);
      this.kit.tube([[0.1, r * 0.7, -len * 0.1], [0.3, r * 1.6, -len * 0.05], [0.36, r * 2.1, 0.02]], (t) => r * (0.24 - 0.10 * t), { color: '#76563f', kind: 'bark' }, 6);
    }, -Math.atan2(b - a, len));
    for (const t of [-0.32, 0, 0.32]) this.solids.push({ x: x + c * len * t, z: z + s * len * t, y0: a - 1, y1: Math.max(a, b) + r * 0.8, r: r * 1.05 });
    for (let i = 0; i < len * 5; i++) { const t = (i / (len * 5) - 0.5) * len, side = i % 2 ? 1 : -1; this.tuft(x + c * t + s * side * r * 1.02, z + s * t - c * side * r * 1.02, i % 5 === 4 ? 'clover' : i % 3 ? 'lawn' : 'arching', 0.42, 0.27, GREEN); }
    this.mushrooms(x + s * r * 1.2 - c * len * 0.2, z - c * r * 1.2 - s * len * 0.2, 3, false);
  }
  stump(x: number, z: number, r: number, tall: number): void {
    const y = groundHeight(x, z);
    this.kit.at(x, y, z, this.rand() * 6, () => {
      this.kit.tube([[0, -0.2, 0], [0, tall * 0.35, 0], [0.02, tall * 0.62, 0]], (t, q) => r * (1.12 - 0.14 * t + Math.max(0, 0.5 - t) * 0.9 * (0.5 + 0.5 * Math.sin(q * 5))), { color: '#7d5b43', kind: 'bark', moss: 0.6 }, lite ? 9 : 15, false);
      this.kit.at(0.02, tall * 0.60, 0, 0, () => chewed(this.kit, r * 1.0, tall * 0.62, 0.3));
    });
    this.solids.push({ x, z, y0: y - 1, y1: y + tall, r: r * 1.1 });
    this.ring(x, z, r * 1.7, 8, (X, Z, i) => this.tuft(X, Z, i % 3 ? 'lawn' : 'clover', 0.42, 0.24, GREEN));
  }
}

/** Ten places arranged by hand, each a boulder or a log with a small garden round it. */
function clumps(t: Thicket): void {
  // By the overflow, where the creek leaves the square.
  t.rock(10.0, 3.6, 0.95); t.rock(11.1, 4.5, 0.55); t.rock(9.0, 2.4, 0.42); t.fern(11.0, 2.9, 1.1); t.fern(9.7, 2.3, 0.8); t.dock(12.0, 4.0, 0.9);
  for (const [x, z] of [[10.6, 2.2], [11.6, 2.6], [12.1, 3.2]] as const) t.tuft(x, z, 'foxglove', 0.62, 1.25); for (let i = 0; i < 5; i++) t.tuft(9.0 + i * 0.5, 1.7 - i * 0.12, 'daisy', 0.44, 0.38);
  // West of the pond, on the way to the big roots.
  t.rock(-8.4, -10.4, 1.05); t.rock(-9.7, -9.8, 0.6); t.fern(-9.5, -11.4, 1.2); t.fern(-7.6, -11.5, 0.9); t.mushrooms(-7.4, -9.7, 5, true); t.dock(-10.4, -10.8, 1);
  for (let i = 0; i < 4; i++) t.tuft(-9.0 + i * 0.45, -11.8 - (i % 2) * 0.4, 'foxglove', 0.6, 1.2); for (let i = 0; i < 6; i++) t.tuft(-8.7 + i * 0.4, -9.1 + (i % 2) * 0.24, 'daisy', 0.44, 0.38);
  // The south-west corner of the square, just behind whoever stands at the near stump.
  t.rock(-10.2, 17.0, 1.15); t.rock(-8.7, 17.6, 0.62); t.rock(-11.5, 16.2, 0.5); t.fern(-11.4, 18.0, 1.25); t.fern(-9.2, 18.6, 1.0); t.bush(-12.9, 17.8, 1.1, TINTS.fresh); t.mushrooms(-8.2, 16.7, 4, true);
  for (let i = 0; i < 5; i++) t.tuft(-10.9 + i * 0.5, 18.5 + (i % 2) * 0.45, 'foxglove', 0.62, 1.3); for (let i = 0; i < 9; i++) t.tuft(-11.6 + i * 0.44, 15.6 + (i % 3) * 0.2, i % 4 === 3 ? 'bluebell' : 'daisy', 0.46, 0.4);
  // East bank by the bridge.
  t.rock(14.3, 12.6, 1.0); t.rock(13.2, 12.2, 0.55); t.rock(15.4, 13.0, 0.42); t.fern(15.2, 11.8, 1.1); t.dock(13.8, 11.4, 1.0); for (let i = 0; i < 6; i++) t.tuft(12.8 + i * 0.5, 13.3 + (i % 2) * 0.2, i % 3 ? 'daisy' : 'buttercup', 0.44, 0.38);
  for (let i = 0; i < 3; i++) t.tuft(14.6 + i * 0.5, 11.3, 'foxglove', 0.6, 1.2);
  // West bank below the bridge: someone started a log and stopped for lunch.
  t.log(1.4, 20.6, 1.2, 3.0, 0.34); t.stump(3.7, 19.6, 0.44, 0.95); t.fern(0.2, 21.8, 0.95); t.mushrooms(2.9, 20.0, 6, true); for (let i = 0; i < 6; i++) t.tuft(0.6 + i * 0.42, 21.7 + (i % 2) * 0.3, i % 3 ? 'bluebell' : 'daisy', 0.42, 0.42);
  // Deep meadow.
  t.rock(-11.4, 25.4, 1.3); t.rock(-9.9, 26.2, 0.7); t.rock(-12.4, 26.8, 0.55); t.fern(-10.4, 27.3, 1.2); t.fern(-12.8, 24.6, 1.0); t.bush(-13.6, 26.4, 1.25, TINTS.deep); for (let i = 0; i < 6; i++) t.tuft(-11.8 + i * 0.5, 27.6 - (i % 2) * 0.4, 'foxglove', 0.64, 1.35); for (let i = 0; i < 8; i++) t.tuft(-12.4 + i * 0.46, 23.9 + (i % 3) * 0.2, i % 3 ? 'daisy' : 'bluebell', 0.46, 0.4);
  // Where the path passes under the golden oak.
  t.log(-10.8, 35.6, 0.5, 4.2, 0.46); t.fern(-12.2, 34.2, 1.3); t.fern(-9.6, 38.2, 1.1); t.fern(-12.0, 37.4, 1.0); t.mushrooms(-9.9, 34.4, 7, true); t.rock(-13.2, 36.2, 0.9); t.dock(-10.4, 33.2, 1.1);
  // Beside the way to the west elder.
  t.rock(-20.6, 9.6, 1.0); t.rock(-21.8, 10.0, 0.6); t.fern(-21.6, 8.8, 1.2); t.fern(-19.6, 8.8, 0.9); t.bush(-23.0, 9.0, 1.1, TINTS.gold); for (let i = 0; i < 4; i++) t.tuft(-21.2 + i * 0.5, 8.1, 'foxglove', 0.62, 1.25); for (let i = 0; i < 6; i++) t.tuft(-21.6 + i * 0.44, 11.0 + (i % 2) * 0.24, 'daisy', 0.44, 0.38);
  // Below the stair.
  t.rock(23.4, -9.6, 1.2); t.rock(24.9, -9.0, 0.7); t.fern(22.0, -10.4, 1.2); t.fern(24.4, -10.8, 1.1); t.bush(26.4, -11.2, 1.2, TINTS.rust); t.stump(21.2, -8.4, 0.38, 0.8); t.mushrooms(22.4, -8.5, 5, true); for (let i = 0; i < 5; i++) t.tuft(22.6 + i * 0.5, -11.6, 'foxglove', 0.62, 1.25);
  // In the spray of the west fall.
  t.rock(-21.2, -15.2, 1.1); t.rock(-20.0, -14.2, 0.6); t.fern(-22.4, -15.0, 1.3); t.fern(-20.4, -16.4, 1.2); t.fern(-22.0, -16.8, 1.0); t.dock(-19.2, -15.0, 1.1); t.mushrooms(-20.6, -13.6, 6, true);
}

function growUndergrowth(t: Thicket): void {
  const { rand } = t, spots = SPOTS.filter((s) => s.at[1] < 1);
  const open = (x: number, z: number, room: number) => {
    const { r, a } = polar(x, z), dx = x - shop.x, dz = z - shop.z, u = Math.abs(dx * Math.cos(shop.yaw) - dz * Math.sin(shop.yaw)), v = Math.abs(dx * Math.sin(shop.yaw) + dz * Math.cos(shop.yaw));
    return groundHeight(x, z) > CREEK_LEVEL + 0.2 && pondDistance(x, z) > 7 + room && wayDistance(x, z) > room && creekDistance(x, z) > 2.7 + room && Math.hypot(x - TREE.x, z - TREE.z) > TREE.flare + 2.5 + room && (u > shop.w / 2 + 1 + room || v > shop.d / 2 + 1 + room)
      && !YARDS.some(([cx, cz, cr]) => Math.hypot(x - cx, z - cz) < cr + room) && !spots.some((s) => Math.hypot(s.at[0] - x, s.at[2] - z) < s.size + room) && (a > 1.45 || r < DAM.foot - 1.5 - room) && !(x > 0 && a < STAIR.from + 0.05 && r > STAIR.radius - 3);
  };
  const scatter = (n: number, room: number, wish: (x: number, z: number) => number, fn: (x: number, z: number) => void, reach = 66) => {
    for (let i = 0, made = 0; i < n * 40 && made < n; i++) { const a = rand() * 6.28, d = reach * Math.sqrt(rand()), x = DAM.x + Math.sin(a) * d, z = DAM.z + 6 - Math.cos(a) * d; if (rand() < wish(x, z) && open(x, z, room)) { fn(x, z); made++; } }
  };
  clumps(t);
  const k = lite ? 0.36 : 1;
  scatter(58 * k, 0.7, (x, z) => woods(x, z) * 0.9 + 0.03, (x, z) => { t.fern(x, z, 1.15); if (rand() < 0.6) t.fern(x + 0.9, z + 0.5, 0.9); });
  scatter(26 * k, 0.8, (x, z) => 0.15 + woods(x, z) * 0.5, (x, z) => { t.rock(x, z, 0.4 + rand() * 0.8); if (rand() < 0.5) t.rock(x + 0.9, z + 0.6, 0.3); if (rand() < 0.5) t.fern(x - 0.9, z - 0.4, 0.9); });
  scatter(30 * k, 1.2, (x, z) => { const w = woods(x, z); return w > 0.05 && w < 0.85 ? 1 : 0.01; }, (x, z) => t.bush(x, z, 0.9 + rand() * 0.8, [TINTS.oak, TINTS.fresh, TINTS.deep, TINTS.gold, TINTS.rust][Math.floor(rand() * 5)]));
  scatter(7 * k, 1.6, (x, z) => (woods(x, z) > 0.2 ? 1 : 0), (x, z) => t.stump(x, z, 0.3 + rand() * 0.2, 0.7 + rand() * 0.4), 52);
  scatter(4, 2.4, (x, z) => (woods(x, z) > 0.4 ? 1 : 0), (x, z) => t.log(x, z, rand() * 6, 3 + rand() * 2, 0.34 + rand() * 0.14), 54);
  scatter(lite ? 3 : 18, 0.5, (x, z) => (woods(x, z) > 0.3 ? 1 : 0), (x, z) => t.mushrooms(x, z, 5, rand() < 0.75), 50);
  scatter(60 * k, 0.4, (x, z) => 0.3 + woods(x, z) * 0.7, (x, z) => { const n = rand() < 0.4 ? 1 : 3; for (let i = 0; i < n; i++) t.tuft(x + (rand() - 0.5) * 1.3, z + (rand() - 0.5) * 1.3, 'foxglove', 0.6, 1.15); }, 56);
  scatter(30 * k, 0.4, (x, z) => (woods(x, z) > 0.1 ? 1 : 0.06), (x, z) => t.dock(x, z, 0.9), 54);

  // The creek's banks: stones where it narrows, reeds in the slack water, lilies on it.
  for (const [x, z, r] of NARROWS) {
    const [vx, vz] = flow(x, z), l = Math.hypot(vx, vz), nx = -vz / l, nz = vx / l;
    for (const [s, along, size] of [[1.75, 0, 0.62], [-1.8, 0.4, 0.7], [1.15, 1.1, 0.34], [-1.0, -0.7, 0.3], [2.5, 1.0, 0.45], [-2.6, 1.3, 0.5], [0.15, 0.4, 0.26]] as const) t.rock(x + nx * s * r * 0.62 + (vx / l) * along, z + nz * s * r * 0.62 + (vz / l) * along, size * (0.9 + rand() * 0.3), Math.abs(s) > 2);
  }
  for (let i = 0; i < (lite ? 40 : 96); i++) {
    const z = 6 + Math.pow(rand(), 1.1) * 58, x = creekX(z), side = rand() < 0.5 ? -1 : 1, d = 1.9 + rand() * 0.7, X = x + side * d * 1.12, near = NARROWS.some(([nx, nz]) => Math.hypot(nx - X, nz - z) < 2.2), c = creekDistance(X, z), bridge = Math.abs(z - PLACES.footbridge.z) < 2.4;
    if (c < 1.5 || c > 3 || bridge) continue;
    if (!near && fbm(X * 0.3, z * 0.3, 8, 2) > 0.47) for (let k2 = 0; k2 < 3; k2++) t.tuft(X + (rand() - 0.5) * 0.9, z + (rand() - 0.5) * 0.9, 'reed', 0.62, 1.05 + rand() * 0.5);
    else if (rand() < 0.35) t.rock(X, z, 0.16 + rand() * 0.34, false); else t.pebbles(X, z, 0.7, 5);
  }
  // The creek opens into the valley water here. Reeds and stones break the line.
  for (let i = 0; i < (lite ? 16 : 40); i++) {
    const a = Math.PI + (rand() - 0.4) * 0.52;
    let far = 46;
    while (far < 72 && groundHeight(...flat(damPoint(a, far))) > CREEK_LEVEL - 0.06) far += 0.4;
    const [x, z] = flat(damPoint(a, far + rand() * 1.6 - 0.5));
    if (far > 71) continue;
    if (rand() < 0.62) for (let k2 = 0; k2 < 3; k2++) t.tuft(x + (rand() - 0.5) * 1.1, z + (rand() - 0.5) * 0.8, 'reed', 0.64, 1.1 + rand() * 0.5); else t.rock(x, z, 0.25 + rand() * 0.5, false);
  }
  for (const [z, side] of [[10.6, 1], [12.6, -1], [22.6, 1], [31.6, -1], [33.4, 1], [42, 1], [45.6, -1]] as const) for (let i = 0; i < 7; i++) lily(t.kit, creekX(z) + side * (0.7 + rand() * 0.7), z + (rand() - 0.5) * 2.4, 0.14 + rand() * 0.14, rand() < 0.22, rand);

  // Where the hills come down to the dam's two ends, the join is all fern and boulder.
  for (const s of [-1, 1]) for (let i = 0; i < (lite ? 12 : 26); i++) {
    const a = s * (1.44 + rand() * 0.34), r = DAM.foot - 0.4 - rand() * 2.8, [x, , z] = damPoint(a, r);
    if (s > 0 && Math.abs(a) < STAIR.from + 0.14) continue;
    const q = rand(); if (q < 0.42) t.fern(x, z, 1.2); else if (q < 0.62) t.rock(x, z, 0.4 + rand() * 0.7); else if (q < 0.8) t.dock(x, z, 1.1); else t.bush(x, z, 0.8 + rand() * 0.5, TINTS.deep);
  }
  // A thin hem of plants along the foot of the wall, thickest beside the falls.
  for (let i = 0; i < (lite ? 40 : 110); i++) {
    const a = -1.4 + rand() * 2.8, wet = FALLS.some((f) => Math.abs(f.angle - a) < 0.13), [x, , z] = damPoint(a, DAM.foot - 0.35 - rand() * 0.9);
    if ((a > STAIR.to - 0.1 && a < STAIR.from + 0.06) || Math.abs(a - PLACES.nook.angle) < 0.05 || (!wet && rand() < 0.4)) continue;
    const q = rand(); if (q < 0.3) t.fern(x, z, 0.95); else if (q < 0.45) t.dock(x, z, 0.9); else t.tuft(x, z, q < 0.75 ? 'arching' : 'clover', 0.5, 0.34, GREEN);
  }
}

/** A floating pad with a notch, and sometimes a flower. */
function lily(kit: Kit, x: number, z: number, r: number, bloom: boolean, rand: () => number): void {
  if (groundHeight(x, z) > CREEK_LEVEL - 0.12) return;
  const P = [0, 0.004, 0], N = [0, 1, 0], T = [0, 0], I: number[] = [], n = 12, look = { color: rand() < 0.5 ? '#5f9448' : '#7fa94a', kind: 'leaf', vary: 0.16 } as const;
  for (let j = 0; j <= n; j++) { const a = 0.24 + (j / n) * 5.8, k = r * (0.96 + 0.06 * Math.sin(a * 3)); P.push(Math.cos(a) * k, 0.014, Math.sin(a) * k); N.push(Math.cos(a) * -0.25, 1, Math.sin(a) * -0.25); T.push(Math.cos(a) * r, Math.sin(a) * r); if (j) I.push(0, j + 1, j); }
  kit.at(x, CREEK_LEVEL + 0.012, z, rand() * 6.28, () => {
    kit.tris(P, N, T, I, look);
    if (bloom) for (let j = 0; j < 9; j++) { const a = j * 0.698, up = j % 2 ? 0.09 : 0.06, w = 0.028, c = Math.cos(a), s = Math.sin(a); kit.tris([c * 0.012, 0.03, s * 0.012, c * 0.06 - s * w, 0.03 + up * 0.6, s * 0.06 + c * w, c * 0.10, 0.03 + up, s * 0.10, c * 0.06 + s * w, 0.03 + up * 0.6, s * 0.06 - c * w], [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], [0, 0, 0, 0, 0, 0, 0, 0], [0, 1, 2, 0, 2, 3, 0, 2, 1, 0, 3, 2], { color: j % 2 ? '#fff4ee' : '#f3c6d4', kind: 'skin', vary: 0.03 }); }
  });
}

// ---- Far away ----

/** The land beyond the map: a lake shore to the north, hills east and west, and a long winding valley to the south. */
function farHeight(x: number, z: number): number {
  const near = groundHeight(x, z);
  if (Math.max(Math.abs(x), Math.abs(z)) < HALF) return near;
  const { r, a } = polar(x, z), rough = fbm(x * 0.013 + 3, z * 0.013, 7, 3), swell = smoothstep(0.30, 0.72, fbm(x * 0.0062 + 9, z * 0.0062 + 5, 3, 2)), away = smoothstep(HALF, 300, r);
  const shore = lerp(8, 13.2 + rough * 7 + smoothstep(150, 340, r) * (12 + 62 * swell), smoothstep(118, 150, r + rough * 50));
  // The floor winds, so one hillside always closes the view behind another.
  const mid = 6 - 52 * Math.sin((z - 92) * 0.0125) * smoothstep(92, 170, z), off = Math.max(0, Math.abs(x - mid) - 11 - 9 * rough), wall = (off * off) / (off * off + 2600);
  const south = lerp(near, -2.2 + wall * (15 + 9 * rough + away * (12 + 38 * swell)), smoothstep(HALF, HALF + 34, r));
  const flank = near + away * (8 + 44 * swell) + (rough - 0.5) * 8 * smoothstep(HALF, 130, r);
  return lerp(lerp(flank, south, smoothstep(1.85, 2.45, a)), shore, 1 - smoothstep(1.32, 1.62, a));
}

function* farLand(): Generator<void, Mesh> {
  const around = lite ? 120 : 260, rings = [94, 97, 102, 110, 120, 131, 144, 158, 174, 192, 212, 235, 262, 294, 332, 378, 430], P: number[] = [], N: number[] = [], C: number[] = [], I: number[] = [], row = around + 1;
  const green = ['#4f7f45', '#6f9440', '#3d6d50', '#a8964a', '#8d7a48'].map(hex), meadow = hex('#93a94e');
  for (const [k, s] of rings.entries()) {
    yield;
    for (let j = 0; j <= around; j++) {
      // The first rings are square, to meet the edge of the map, and grow round.
      const q = (j / around) * 6.2832, c = Math.cos(q), d = Math.sin(q), square = s / Math.max(Math.abs(c), Math.abs(d)), l = lerp(square, s * 1.18, smoothstep(1, 6, k)), x = c * l, z = d * l;
      const y = farHeight(x, z) - (k === 0 ? 0.6 : 0), e = 3, nx = farHeight(x - e, z) - farHeight(x + e, z), nz = farHeight(x, z - e) - farHeight(x, z + e), n = Math.hypot(nx, e * 2, nz);
      const h = fbm(x * 0.03 + 31, z * 0.03, 6, 2), p = fbm(x * 0.02 + 4, z * 0.02, 2, 2), wood = smoothstep(0.5, 4, y - (polar(x, z).a < 1.6 ? 13 : 0)) * (k ? 1 : 0.6);
      const tone = p > 0.49 ? green[2]! : h > 0.56 ? green[4]! : h > 0.5 ? green[3]! : h > 0.45 ? green[1]! : green[0]!;
      P.push(x, y, z); N.push(nx / n, (e * 2) / n, nz / n); C.push(...meadow.map((v, i) => lerp(v, tone[i]!, wood) * lerp(1, 0.8, wood)), wood);
      if (k && j) { const o = k * row + j; I.push(o - row - 1, o - row, o - 1, o - row, o, o - 1); }
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(P), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(N), 3)); g.setAttribute('aTone', new BufferAttribute(new Float32Array(C), 4)); g.setIndex(I);
  const mesh = new Mesh(g, new ShaderMaterial({
    side: DoubleSide, uniforms: { ...U }, defines: { LAMPS: quality.lamps },
    vertexShader: `attribute vec4 aTone; varying vec3 vW, vN; varying vec4 vC; void main() { vW = position; vN = normal; vC = aTone; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `varying vec3 vW, vN; varying vec4 vC; ${GLSL_WORLD}
      void main() {
        // Treetops from above: rounded crowns a few metres wide, dark where they meet.
        vec2 p = vW.xz + vW.y * vec2(0.4, 0.7); vec4 t = texture2D(uDetail, p * 0.0125), f = texture2D(uDetail, p * 0.041);
        float crown = smoothstep(0.0, 0.42, t.b) * 0.6 + smoothstep(0.0, 0.5, f.b) * 0.4;
        vec2 s = (texture2D(uDetailN, p * 0.0125).xy - 0.5) * 1.4;
        vec3 n = normalize(vN - vec3(s.x, 0.0, s.y) * vC.a);
        vec3 c = vC.rgb * mix(1.0, mix(0.42, 1.24, crown), vC.a) * (0.84 + 0.32 * t.r);
        c *= uSunCol * paintRamp(dot(n, uSunDir)) * 0.31 + (uSkyMid * 0.30 + uSkyTop * 0.24);
        gl_FragColor = vec4(air(c, vW, cameraPosition), 1.0);
      }`,
  }));
  mesh.frustumCulled = false; mesh.name = 'far';
  return mesh;
}

// ---- Small life ----

/** Fireflies, pollen and moths. One draw call, all of it moved by the graphics card. */
function smallLife(): Points {
  const rand = rng(61), seat: number[] = [], kind: number[] = [], flies = lite ? 130 : 560, pollen = lite ? 90 : 320, moths = Math.min(quality.lamps, 8) * 3;
  for (let i = 0, n = 0; n < flies && i < 9000; i++) {
    const a = rand() * 6.28, r = Math.sqrt(rand()) * 60, x = DAM.x + Math.sin(a) * r, z = DAM.z + 8 - Math.cos(a) * r, c = creekDistance(x, z), w = woods(x, z), p = polar(x, z);
    if (rand() > (c < 6 ? 0.8 : 0.12) + w * 0.8 || pondDistance(x, z) < 2 || (p.a < 1.5 && p.r > 37) || Math.hypot(x - TREE.x, z - TREE.z) < 9) continue;
    seat.push(x, Math.max(groundHeight(x, z), CREEK_LEVEL) + 0.35 + rand() * 1.7, z); kind.push(0, rand()); n++;
  }
  for (let i = 0; i < pollen; i++) { seat.push(rand() * 26, rand() * 9, rand() * 26); kind.push(1, rand()); }
  for (let i = 0; i < moths; i++) { seat.push(Math.floor(i / 3), 0, 0); kind.push(2, rand()); }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(seat), 3)); g.setAttribute('aKind', new BufferAttribute(new Float32Array(kind), 2));
  const pts = new Points(g, new ShaderMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending, uniforms: { ...U }, defines: { LAMPS: quality.lamps },
    vertexShader: `${GLSL_WORLD} uniform vec2 uRes; attribute vec2 aKind; varying vec3 vC;
      void main() {
        vec3 p = position; float q = aKind.y, t = uTime, size = 0.0, least = 0.0; vC = vec3(0.0);
        if (aKind.x < 0.5) {
          p += vec3(sin(t * 0.31 + q * 40.0) + 0.5 * sin(t * 0.83 + q * 70.0), 0.45 * sin(t * 0.47 + q * 90.0), cos(t * 0.27 + q * 50.0) + 0.5 * cos(t * 0.71 + q * 30.0)) * 0.9;
          float blink = pow(max(sin(t * (0.7 + 0.6 * q) + q * 60.0), 0.0), 2.0);
          vC = vec3(1.5, 1.12, 0.32) * blink * smoothstep(0.38, 0.62, uNight) * smoothstep(0.55, 1.0, uIgnite + q * 0.3); size = 0.15; least = 2.2;
        } else if (aKind.x < 1.5) {
          vec3 box = vec3(26.0, 9.0, 26.0), at = cameraPosition - vec3(viewMatrix[0][2], 0.0, viewMatrix[2][2]) * 11.0;
          p += vec3(uWind.x * t * 0.35 + sin(t * 0.5 + q * 30.0) * 0.5, t * 0.05 + sin(t * 0.4 + q * 50.0) * 0.4, uWind.y * t * 0.35);
          p = mod(p - at + box * 0.5, box) - box * 0.5 + at;
          vec3 d = normalize(p - cameraPosition);
          vC = uGlowCol * (0.05 + 0.85 * pow(max(dot(d, uSunDir), 0.0), 3.0)) * (1.0 - smoothstep(0.2, 0.5, uNight)) * smoothstep(1.2, 3.0, distance(p, cameraPosition)); size = 0.035 + 0.03 * q;
        } else if (aKind.x < 2.5) {
          int i = int(position.x + 0.5); vec4 l = vec4(0.0, -999.0, 0.0, 1.0); vec3 k = vec3(0.0);
          for (int j = 0; j < LAMPS; j++) if (j == i) { l = uLamp[j]; k = uLampCol[j]; }
          float a = t * (2.2 + q * 2.0) + q * 60.0; p = l.xyz + vec3(cos(a), 0.5 * sin(a * 1.7 + q * 9.0) + 0.1, sin(a * 1.13)) * (0.32 + 0.22 * sin(t * 1.9 + q * 20.0));
          vC = k * 0.55 * smoothstep(0.3, 0.55, uNight) * (0.55 + 0.45 * sin(t * 31.0 + q * 50.0)); size = 0.045;
        } else { vC = vec3(1.9, 1.05, 0.42) * smoothstep(0.15, 0.6, uNight) * smoothstep(0.86, 1.0, uIgnite) * (0.86 + 0.14 * sin(t * 1.3)); size = 1.6; least = 4.2; }
        vec4 e = viewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * e;
        gl_PointSize = clamp(size * uRes.y * projectionMatrix[1][1] * 0.5 / max(-e.z, 0.1), least * uRes.y / 900.0, 60.0);
        if (dot(vC, vC) < 0.0001) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      }`,
    fragmentShader: `varying vec3 vC; void main() { float d = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(vC * max(exp(-d * d * 5.0) - 0.0067, 0.0) * 1.6 + vC * smoothstep(0.35, 0.1, d), 1.0); }`,
  }));
  pts.frustumCulled = false; pts.renderOrder = 9; pts.name = 'fireflies';
  return pts;
}

/** A few birds turning above the lake and the valley, too far off to be anyone's. */
function birds(): Mesh {
  const g = new InstancedBufferGeometry(), rand = rng(15), seat: number[] = [], n = 11;
  g.setAttribute('position', new BufferAttribute(new Float32Array([0, 0, 0.28, 0, 0, -0.34, -0.55, 0, -0.02, -1.15, 0, -0.22, 0.55, 0, -0.02, 1.15, 0, -0.22]), 3));
  g.setIndex([0, 2, 1, 2, 3, 1, 0, 1, 4, 4, 1, 5]);
  for (let i = 0; i < n; i++) seat.push(i < 6 ? 24 + rand() * 10 : 17 + rand() * 6, rand() * 6.28, i < 6 ? 1 : -1, rand());
  g.setAttribute('aSeat', new InstancedBufferAttribute(new Float32Array(seat), 4)); g.instanceCount = n;
  const mesh = new Mesh(g, new ShaderMaterial({
    side: DoubleSide, uniforms: { ...U }, defines: { LAMPS: quality.lamps },
    vertexShader: `${GLSL_WORLD} attribute vec4 aSeat; varying vec3 vW;
      void main() {
        float a = aSeat.y + uTime * 0.16 * aSeat.z + aSeat.w * 0.7, r = aSeat.x, glide = smoothstep(-0.2, 0.5, sin(uTime * 0.4 + aSeat.w * 40.0));
        vec3 c = aSeat.z > 0.0 ? vec3(-34.0, 40.0, -78.0) : vec3(30.0, 27.0, 92.0);
        float flap = sin(uTime * 7.0 + aSeat.w * 30.0) * mix(0.75, 0.10, glide) + 0.16;
        vec3 p = position; p.y += abs(p.x) * flap; p.x *= 1.0 - 0.2 * abs(flap);
        vec2 f = vec2(-sin(a), cos(a)) * aSeat.z, s = vec2(f.y, -f.x); float bank = 0.35 * aSeat.z;
        vW = c + vec3(cos(a) * r, sin(uTime * 0.3 + aSeat.w * 20.0) * 2.0 + aSeat.w * 6.0, sin(a) * r) + vec3(f.x * p.z + s.x * p.x, p.y + p.x * bank, f.y * p.z + s.y * p.x);
        gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0);
      }`,
    fragmentShader: `varying vec3 vW; ${GLSL_WORLD} void main() { gl_FragColor = vec4(air(vec3(0.05, 0.05, 0.075) + uSkyMid * 0.06, vW, cameraPosition), 1.0); }`,
  }));
  mesh.frustumCulled = false; mesh.name = 'birds';
  return mesh;
}

export function sculptTownLand(): BufferGeometry { return finish(bakeLandSteps({half:HALF, height:groundHeight, cover}, 512)); }

/** `openSouth` takes down the painted hills once there is a real valley behind them. The far shore of the lake stays. */
export type Wild = Part & { grass: Mesh; land: Land; drawWater(gl: WebGLRenderer, scene: Scene, camera: PerspectiveCamera): void; openSouth(): void };
export function buildWild(): Wild { return finish(buildWildSteps()); }
export function* buildWildSteps(): Generator<void, Wild> {
  const group = new Group(), solids: Solid[] = [];
  group.name = 'wild';
  const land = yield* makeLandSteps({ half: HALF, height: groundHeight, cover }, 512, CREEK_LEVEL, ready('town-land', sculptTownLand));
  yield;
  yield* plantSteps();
  const grass = makeGrass();
  yield;
  const creek = new Water({ level: CREEK_LEVEL, half: HALF, flow, mirror: false, span: 136 }, yield* Water.currents({ half: HALF, flow }));
  const thicket = new Thicket(solids);
  yield;
  growUndergrowth(thicket);
  yield;
  const weeping = willow(thicket.kit);
  solids.push({ x: WILLOW.x, z: WILLOW.z, y0: -4, y1: 30, r: 0.75 });

  const trees = plantTrees(solids), leaf = lite ? 2.0 : 1.45;
  const stand = (puffs: Puff[], at: Planted[], look: Partial<CanopyLook> & { size: number }, shadow = true) => {
    const mesh = tinted(canopy(canopyGeometry(puffs, { ...SHADED, ...look }), look.leaf ?? 'broad', at.map((t) => stood(t))), at);
    mesh.castShadow = shadow;
    group.add(mesh);
  };
  yield;
  stand(OAK, HEROES, { size: lite ? 1.5 : 0.86, density: 1.9, seed: 3 });
  yield;
  stand(OAK, trees.oak, { size: leaf, density: 1.6, seed: 4 });
  yield;
  stand(MAPLE, trees.maple, { size: leaf * 0.9, density: 1.6, seed: 5 });
  const firs = (geo: BufferGeometry, at: Planted[]) => {
    const rand = rng(at.length), mesh = makeFronds(geo, at.map((t) => stood(t)), at.map((t) => { const k = 1.7 + rand() * 0.9; return hex(t.tint).map((v) => v * k) as V3; }));
    mesh.castShadow = true;
    group.add(mesh);
  };
  yield;
  firs(firGeometry(lite ? 6 : 9, lite ? 6 : 8, lite ? 1 : 2, 3), trees.pine);
  let farTrees = makeTufts(trees.far);
  group.add(farTrees);

  for (const [kind, at] of [['oak', [...HEROES, ...trees.oak]], ['maple', trees.maple], ['pine', trees.pine]] as const) {
    const mesh = new InstancedMesh(trunkGeometry(kind), paint({}, true), at.length);
    at.forEach((t, i) => mesh.setMatrixAt(i, stood(t, 0.12)));
    mesh.computeBoundingSphere();
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
  }
  const bushes: Puff[] = [{ c: [0, 0.55, 0], r: 0.62 }, { c: [0.55, 0.42, 0.15], r: 0.48 }, { c: [-0.5, 0.45, 0.2], r: 0.5 }, { c: [0.05, 0.38, 0.55], r: 0.44 }, { c: [0, 0.4, -0.5], r: 0.46 }];
  stand(bushes, thicket.bushes, { size: lite ? 0.7 : 0.42, density: 1.5, seed: 11 });

  yield;
  const solid = new Mesh(thicket.kit.build(), paint());
  solid.castShadow = solid.receiveShadow = true;
  const steps = lite ? 2 : 4;
  const ferns = makeFronds(frondGeometry([{ plant: 'frond', count: lite ? 6 : 9, length: 0.92, width: 0.30, rise: 0.8, steps }, { plant: 'frond', count: lite ? 2 : 4, length: 0.66, width: 0.24, rise: 1.05, steps }], 5), thicket.ferns.map((f) => f.at), thicket.ferns.map((f) => f.tint));
  const docks = makeFronds(frondGeometry([{ plant: 'leaf', count: lite ? 6 : 8, length: 0.62, width: 0.34, rise: 0.55, steps }, { plant: 'leaf', count: 3, length: 0.5, width: 0.26, rise: 0.95, steps }], 6), thicket.docks.map((f) => f.at), thicket.docks.map((f) => f.tint));
  yield;
  const tufts = makeTufts(thicket.tufts);
  yield;
  const life = smallLife(), flock = birds();
  const hills = yield* farLand();
  yield;
  group.add(land.mesh, grass, creek.mesh, solid, ...weeping, ferns, docks, tufts, hills, life, flock);
  const unmirrored: Object3D[] = [grass, tufts, life, ferns, docks, flock];
  const openSouth = () => {
    const at = hills.geometry.getAttribute('position'), from = hills.geometry.getIndex()!.array, keep: number[] = [];
    for (let i = 0; i < from.length; i += 3) if (at.getZ(from[i]!) < -20 && at.getZ(from[i + 1]!) < -20 && at.getZ(from[i + 2]!) < -20) keep.push(from[i]!, from[i + 1]!, from[i + 2]!);
    hills.geometry.setIndex(keep);
    farTrees.removeFromParent(); farTrees.geometry.dispose();
    farTrees = makeTufts(trees.far.filter((t) => t.z < -20 || (Math.max(Math.abs(t.x), Math.abs(t.z)) < HALF && t.z < 82))); group.add(farTrees);
  };
  return { group, solids, unmirrored, grass, land, openSouth, drawWater: (gl, scene, camera) => creek.drawMirror(gl, scene, camera) };
}
