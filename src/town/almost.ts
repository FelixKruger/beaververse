import { finish } from '../engine/slices.ts';
// The Almost. Beavers chewed the biggest tree in the world nearly through, stopped, and have propped it up ever since.
// Everything here is measured from the foot of the trunk: x east, y up from the town's ground, z south.
import { ready } from '../engine/ready.ts';
import { BufferAttribute, BufferGeometry, Color, CustomBlending, DataTexture, DoubleSide, Group, InstancedBufferAttribute, InstancedBufferGeometry, InstancedMesh, LinearFilter, Matrix4, Mesh, OneFactor, OneMinusSrcAlphaFactor, Quaternion, RedFormat, ShaderMaterial, Vector3 } from 'three';
import type { Material, MeshLambertMaterial } from 'three';
import type { Part, Solid } from '../contract.ts';
import { RINGS } from '../../shared/log.ts';
import { EMBER, TREE, groundHeight, trunkRadius } from '../../shared/plan.ts';
import { SLOTS } from '../../shared/pond.ts';
import type { Band } from '../../shared/protocol.ts';
import { canopy, crownGeometrySteps } from '../engine/foliage.ts';
import type { Shake, Spray } from '../engine/foliage.ts';
import { AMBER, Kit, curve, hex, mixHex } from '../engine/kit.ts';
import type { Look } from '../engine/kit.ts';
import { clamp, noise3, rng, smoothstep } from '../engine/noise.ts';
import { Kind, makePaint } from '../engine/paint.ts';
import { quality, tier } from '../engine/quality.ts';
import { ball, limb, meshSdf, smax, smin } from '../engine/sdf.ts';
import type { Sdf, V3 } from '../engine/sdf.ts';
import type { Lamp } from '../engine/stage.ts';
import { GLSL_WORLD, U } from '../engine/uniforms.ts';

const TAU = Math.PI * 2;
const FLOOR = TREE.biteLow, CEILING = TREE.biteHigh;
const mix3 = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
/** A place on or around the trunk. Angle 0 faces the pond, positive is east. */
const around = (a: number, r: number, y: number): V3 => [Math.sin(a) * r, y, Math.cos(a) * r];
const turn = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

// ---------------------------------------------------------------- shape

/** Above the waist the tree tips east, which is why the props stand there. */
const lean = (y: number) => 0.058 * Math.max(0, y - 16);
/** The waist sits a little east of centre: the west side was bitten deepest, and the flume runs through it. */
const WAIST_X = 0.3;
const DOOR = { a: -0.07, r: 6.3 };

const girth = (y: number) => {
  const lip = 0.26 * Math.exp(-(((y - FLOOR + 0.35) / 0.42) ** 2)) + 0.32 * Math.exp(-(((y - CEILING - 0.45) / 0.5) ** 2));
  if (y < 5) return 6.5 - 0.9 * smoothstep(0, 5, y);
  if (y < FLOOR) return trunkRadius(y) + lip;
  if (y < CEILING) return 5.1 - 0.2 * ((y - FLOOR) / (CEILING - FLOOR)) + lip;
  return trunkRadius(y) + lip;
};

interface Root { a: number; long: number; high: number; thick: number; bend: number; arch?: number; fork?: number }
const ROOTS: Root[] = [
  { a: 0.33, long: 10.6, high: 4.6, thick: 1.0, bend: 0.12, fork: 0.4 },
  { a: 0.72, long: 10.4, high: 5.2, thick: 1.25, bend: 0.1 },
  { a: 1.14, long: 13.4, high: 4.4, thick: 1.0, bend: 0.2, fork: -0.34 },
  { a: 1.72, long: 12.8, high: 4.6, thick: 0.92, bend: -0.16, arch: 1.7 },
  { a: 2.3, long: 12.2, high: 5.2, thick: 1.1, bend: 0.14, fork: 0.4 },
  { a: 2.92, long: 11.4, high: 4.4, thick: 1.0, bend: -0.1 },
  { a: -2.68, long: 12.4, high: 5, thick: 1.05, bend: 0.12, fork: 0.36 },
  { a: -2.05, long: 12.2, high: 4.2, thick: 0.95, bend: -0.14 },
  { a: -1.42, long: 13, high: 4.8, thick: 0.95, bend: 0.16, arch: 1.9 },
  { a: -0.68, long: 14, high: 5.4, thick: 1.2, bend: 0.12, fork: -0.42 },
];
/** Where each root runs, so moss, solids and pebbles can follow it. */
function rootLine(root: Root): Knot[] {
  const { a, long, high, thick, bend, arch = 0 } = root, at = (t: number, r: number, y: number) => around(a + bend * t * t, r, y);
  return [
    { p: at(0, 4.4, high), r: thick * 1.25 },
    { p: at(0.3, 6.5, high * 0.52 + arch * 0.55), r: thick * 1.08 },
    { p: at(0.55, 6.5 + (long - 6.5) * 0.36, 0.95 + arch), r: thick * 0.86 },
    { p: at(0.8, 6.5 + (long - 6.5) * 0.7, 0.34 + arch * 0.5), r: thick * 0.64 },
    { p: at(1, long, -0.34), r: thick * 0.36 },
  ];
}

const LIMBS: { path: V3[]; from: number; to: number }[] = [
  { path: [[-0.2, 22.6, 0.2], [-3.9, 24.7, 1.6], [-8.2, 25.6, 2.9], [-12.4, 28.0, 3.2]], from: 1.75, to: 0.5 },
  { path: [[0.8, 24.0, 0.2], [4.8, 26.6, 1.3], [9.4, 28.2, 1.5], [13.4, 31.2, 0.6]], from: 1.7, to: 0.45 },
  { path: [[0.7, 27.5, 0.4], [0.8, 30.6, 3.2], [-0.6, 33.6, 6.2]], from: 1.35, to: 0.45 },
  { path: [[0.6, 27.0, -0.2], [-3.2, 31.0, -3.2], [-5.4, 36, -4.6]], from: 1.45, to: 0.45 },
  { path: [[0.9, 28.0, -0.2], [4.6, 32.6, -3.6], [7.6, 36.2, -4.6]], from: 1.35, to: 0.45 },
  { path: [[0.8, 30, 0], [1.3, 35, -0.4], [1.9, 39.5, -0.6]], from: 1.9, to: 0.5 },
];

/** Shapes that belong together, inside one ball, so a far-away question can skip them all at once. */
interface Bough { c: V3; r: number; parts: Sdf[] }
interface Knot { p: V3; r: number }
function bough(...lines: Knot[][]): Bough {
  const knots = lines.flat(), c = [0, 1, 2].map((k) => (Math.min(...knots.map((q) => q.p[k]!)) + Math.max(...knots.map((q) => q.p[k]!))) / 2) as V3;
  return { c, r: Math.max(...knots.map((q) => Math.hypot(q.p[0] - c[0], q.p[1] - c[1], q.p[2] - c[2]) + q.r)), parts: lines.flatMap((line) => line.slice(1).map((q, i) => limb(line[i]!.p, q.p, line[i]!.r, q.r))) };
}
function join(d: number, boughs: Bough[], k: number, x: number, y: number, z: number): number {
  for (const b of boughs) {
    if (Math.hypot(x - b.c[0], y - b.c[1], z - b.c[2]) - b.r > d + k) continue;
    for (const part of b.parts) d = smin(d, part(x, y, z), k);
  }
  return d;
}

const rootBoughs = ROOTS.map((root) => {
  const line = rootLine(root);
  if (!root.fork) return bough(line);
  const from = line[2]!, to = line[4]!, reach = Math.hypot(to.p[0], to.p[2]) * 0.95;
  return bough(line, [{ p: from.p, r: from.r * 0.78 }, { p: around(root.a + root.fork * 0.5, reach * 0.86, 0.3), r: 0.42 }, { p: around(root.a + root.fork * 0.92, reach, -0.3), r: 0.24 }]);
});
const limbBoughs = LIMBS.map(({ path, from, to }) => bough(path.map((p, i) => ({ p, r: from + (to - from) * Math.pow(i / (path.length - 1), 0.8) }))));
const burls: Sdf[] = [[1.0, 5.1, 9.0, 0.95], [-1.9, 5.0, 7.2, 1.05], [0.62, 4.5, 23.4, 0.85], [-0.75, 3.9, 25.4, 0.7], [2.6, 5.2, 10, 1.1]].map(([a, r, y, s]) => ball(...around(a!, r!, y!), s!));
/** The knuckle of root that somebody could live in. */
const knuckle = ball(...around(0.73, 8.9, 0.55), 1.75), knuckleHole = limb(around(0.73, 9.0, 0.45), around(0.73, 12, 0.35), 0.85, 0.95);

/** Deep cords of bark that wind slowly round the tree and run on down the roots. 0 in a furrow, 1 on a ridge. */
function cords(x: number, y: number, z: number): number {
  const a = Math.atan2(x - lean(y), z) + y * 0.032, s = Math.sin(a), c = Math.cos(a);
  const big = Math.abs(2 * noise3(s * 2.5 + 7, y * 0.075, c * 2.5 + 3) - 1), small = Math.abs(2 * noise3(s * 6.4 + 2, y * 0.17 + 9, c * 6.4) - 1);
  return Math.min(1, Math.pow(big * 2.3, 0.6)) * 0.62 + Math.min(1, small * 1.9) * 0.38;
}

/** The whole tree as if nobody had bitten it. */
function uncut(x: number, y: number, z: number, rough = true): number {
  const px = x - lean(y), r = Math.hypot(px, z);
  let d = y < 38 ? (r - girth(y)) * 0.96 : 9;
  if (y > 33) d = smax(d, y - 34.5, 1.2);
  if (y < 7.5) d = join(d, rootBoughs, 1.25, x, y, z);
  if (y < 4) d = smin(d, knuckle(x, y, z), 0.9);
  if (y > 20.4) d = join(d, limbBoughs, 1.5, x, y, z);
  if (y > 5 && y < 28) for (const b of burls) d = smin(d, b(x, y, z), 1.1);
  if (!rough || Math.abs(d) > 1.6) return d;
  const strong = y < 20 ? 1 - 0.55 * smoothstep(7.5, 11, r) : 1 - 0.8 * smoothstep(4.5, 9, r);
  return (d - (cords(x, y, z) - 0.68) * 0.86 * strong) * 0.82;
}

// The bite, seen from the side: distance out from the waist, and height.
const PROFILE: [number, number][] = [[3.3, FLOOR], [8.5, FLOOR - 0.12], [8.5, 21.8], [5.05, 20.25], [4.35, 19.5], [3.45, 18.5], [2.7, 17.55], [2.2, 16.75], [2.04, 16.2], [2.16, 15.4], [2.5, 14.4], [2.95, 13.3]];
/** Negative inside the bitten-out space. */
function bitten(r: number, y: number): number {
  let best = Infinity, inside = false;
  for (let i = 0, j = PROFILE.length - 1; i < PROFILE.length; j = i++) {
    const [ax, ay] = PROFILE[j]!, [bx, by] = PROFILE[i]!, ex = bx - ax, ey = by - ay, wx = r - ax, wy = y - ay;
    const t = clamp((wx * ex + wy * ey) / (ex * ex + ey * ey));
    best = Math.min(best, (wx - ex * t) ** 2 + (wy - ey * t) ** 2);
    if (ay > y !== by > y && r < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
  }
  return inside ? -Math.sqrt(best) : Math.sqrt(best);
}

/** One scoop left by one front tooth. They come in pairs, as wide together as a beaver. */
interface Tooth { c: V3; t: V3; l: V3; n: V3; long: number; wide: number; deep: number; tint: number }
const TEETH: Tooth[] = [];
const tooth = (o: Tooth, x: number, y: number, z: number): number => {
  const px = x - o.c[0], py = y - o.c[1], pz = z - o.c[2];
  const u = (px * o.t[0] + py * o.t[1] + pz * o.t[2]) / o.long, v = (px * o.l[0] + py * o.l[1] + pz * o.l[2]) / o.wide, w = (px * o.n[0] + py * o.n[1] + pz * o.n[2]) / o.deep;
  const k = Math.hypot(u, v, w);
  return (k * (k - 1)) / (Math.hypot(u / o.long, v / o.wide, w / o.deep) || 1e-3);
};
const CELL = 1.1, cellKey = (x: number, y: number, z: number) => Math.floor(x / CELL) + 32 + 64 * (Math.floor(y / CELL) + 64 * (Math.floor(z / CELL) + 32));
const toothCells = new Map<number, Tooth[]>();

{
  const rand = rng(41);
  // [distance out, height, the way the scoop runs (out, up), half its length, how deep it digs]
  const rows: [number, number, number, number, number, number][] = [];
  const up = PROFILE.slice(3, 9).reverse(), down = [PROFILE[8]!, PROFILE[9]!, PROFILE[10]!, PROFILE[11]!, PROFILE[0]!];
  const walk = (path: [number, number][], stops: number[], long: number, dig: number) => {
    for (const stop of stops) {
      let left = stop;
      for (let i = 1; i < path.length; i++) {
        const [ar, ay] = path[i - 1]!, [br, by] = path[i]!, l = Math.hypot(br - ar, by - ay);
        if (left <= l || i === path.length - 1) { rows.push([ar + ((br - ar) * left) / l, ay + ((by - ay) * left) / l, (br - ar) / l, (by - ay) / l, long, dig]); break; }
        left -= l;
      }
    }
  };
  walk(up, [0.35, 1.5, 2.75, 4.05, 4.95], 1.18, 0.29);
  walk(down, [0.55, 1.6, 2.65], 1.0, 0.24);
  rows.push([5.25, FLOOR - 0.12, 0.8, -0.6, 0.85, 0.27], [4.35, FLOOR, 1, 0, 0.9, 0.05]);
  rows.forEach(([r, y, tr, ty, long, dig], row) => {
    const upper = y > 16.2, n = Math.max(7, Math.round((TAU * r) / 1.5));
    for (let i = 0; i < n; i++) {
      const a = ((i + (row % 2) * 0.5 + (rand() - 0.5) * 0.34) / n) * TAU, e: V3 = [Math.sin(a), 0, Math.cos(a)], l: V3 = [Math.cos(a), 0, -Math.sin(a)];
      const nr = upper ? ty : -ty, ny = upper ? -tr : tr, n3: V3 = [e[0] * nr, ny, e[2] * nr], t3: V3 = [e[0] * tr, ty, e[2] * tr];
      const spin = (rand() - 0.5) * 0.5, cs = Math.cos(spin), sn = Math.sin(spin), size = 0.86 + rand() * 0.32, slide = (rand() - 0.5) * 0.4, tint = rand();
      const t: V3 = [0, 1, 2].map((k) => t3[k]! * cs + l[k]! * sn) as V3, side: V3 = [0, 1, 2].map((k) => l[k]! * cs - t3[k]! * sn) as V3;
      // Tip each scoop so it slides in shallow and stops short, the way a chisel does.
      const dip = 0.13, tt: V3 = [0, 1, 2].map((k) => t[k]! * Math.cos(dip) + n3[k]! * Math.sin(dip)) as V3, nn: V3 = [0, 1, 2].map((k) => n3[k]! * Math.cos(dip) - t[k]! * Math.sin(dip)) as V3;
      for (const s of [-1, 1]) {
        const wide = 0.5 * size, deep = 0.42 * size, off = deep - dig * (0.85 + rand() * 0.35);
        const c: V3 = [0, 1, 2].map((k) => (k === 1 ? y : e[k]! * r) + n3[k]! * off + side[k]! * s * wide * 0.8 + t[k]! * slide) as V3;
        c[0] += WAIST_X;
        TEETH.push({ c, t: tt, l: side, n: nn, long: long * size, wide, deep, tint });
      }
    }
  });
  for (const o of TEETH) {
    const reach = o.long + 0.3, seen = new Set<number>();
    for (let x = -reach; x <= reach + CELL; x += CELL) for (let y = -reach; y <= reach + CELL; y += CELL) for (let z = -reach; z <= reach + CELL; z += CELL) {
      const key = cellKey(o.c[0] + Math.min(x, reach), o.c[1] + Math.min(y, reach), o.c[2] + Math.min(z, reach));
      if (seen.has(key)) continue;
      seen.add(key);
      const list = toothCells.get(key);
      if (list) list.push(o); else toothCells.set(key, [o]);
    }
  }
}

function chewed(x: number, y: number, z: number, marks = true): number {
  let d = bitten(Math.hypot(x - WAIST_X, z), y);
  if (marks) for (const o of toothCells.get(cellKey(x, y, z)) ?? []) d = Math.min(d, tooth(o, x, y, z));
  return d;
}

/** Angle, height, size and when it lights. */
const WINDOWS: [number, number, number, number][] = [
  [0.6, 7.7, 0.5, 0.3], [-1.3, 6.9, 0.42, 0.33], [0.2, 5.6, 0.44, 0.37], [-0.88, 5.5, 0.46, 0.38], [1.12, 6.0, 0.38, 0.35], [1.75, 8.6, 0.4, 0.3], [-1.9, 8.9, 0.42, 0.3],
  [-0.36, 23.3, 0.5, 0.14], [0.45, 24.9, 0.42, 0.13], [-1.1, 22.6, 0.34, 0.15], [1.35, 23.0, 0.4, 0.15], [0.02, 28.9, 0.6, 0.12],
];
/** Each window is let into the bark: how far out its frame stands. */
const SEATS = WINDOWS.map(([a, y, r]) => { const w = r / 5.4, near = [barkAt(a, y), barkAt(a - w, y), barkAt(a + w, y), barkAt(a, y - r), barkAt(a, y + r)].sort((p, q) => p - q); return near[3]!; });

/** Where the balcony's room is let into the trunk. */
const BALCONY = { from: -1.1, to: 0.33, floor: 9.92, wall: 5.06, rail: 6.42 };

/** Hollows cut into the tree: a doorway, one empty home between the roots, and the balcony's back room. */
function hollows(x: number, y: number, z: number): number {
  if (y > 8.5) { const r = Math.hypot(x, z), a = Math.atan2(x, z), mid = (BALCONY.from + BALCONY.to) / 2; return Math.max((Math.abs(turn(a - mid)) - (BALCONY.to - BALCONY.from) / 2 - 0.02) * r, Math.abs(y - BALCONY.floor - 1.13) - 1.23, BALCONY.wall - 0.06 - r); }
  if (y > 4.5) return 9;
  const s = Math.sin(DOOR.a), c = Math.cos(DOOR.a), across = x * c - z * s, out = x * s + z * c;
  const door = Math.max(Math.hypot(across, Math.max(y - 1.35, 0)) - 1.12, DOOR.r - out);
  return Math.min(door, knuckleHole(x, y, z));
}

function tree(x: number, y: number, z: number): number {
  let d = uncut(x, y, z);
  if (y < 5 || (y > 8.6 && y < 13)) d = smax(d, -hollows(x, y, z), 0.22);
  if (y > 4 && y < 30) WINDOWS.forEach(([a, wy, r], i) => {
    if (Math.abs(y - wy) > r * 2) return;
    const s = Math.sin(a), c = Math.cos(a), px = x - lean(wy), out = px * s + z * c;
    if (out > 0) d = smax(d, -Math.max(Math.hypot(px * c - z * s, y - wy) - r * 1.42, SEATS[i]! - 0.12 - out), 0.2);
  });
  if (y > 11 && y < 22.5) d = Math.max(d, -chewed(x, y, z));
  return d;
}
/** Smooth and quick, for asking what a lamp can see. */
const plainTree = (x: number, y: number, z: number): number => {
  const d = uncut(x, y, z, false);
  return y > 11 && y < 22.5 ? Math.max(d, -chewed(x, y, z, false)) : d;
};

// ---------------------------------------------------------------- colour

const BARK = { deep: hex('#3d3136'), shade: hex('#6a5445'), body: hex('#917459'), warm: hex('#b08f67'), rim: hex('#cbaa80'), moss: hex('#66812f'), lichen: hex('#94a07c') };
const FRESH = { pale: hex('#f9d596'), honey: hex('#e3a35c'), groove: hex('#a5551f'), heart: hex('#d98a44'), skin: hex('#7a3f27') };

function barkColor(x: number, y: number, z: number, nx: number, ny: number, nz: number): V3 {
  const ridge = cords(x, y, z), patch = noise3(x * 0.16 + 5, y * 0.12, z * 0.16), patch2 = noise3(x * 0.4, y * 0.3 + 40, z * 0.4);
  let c = ridge < 0.5 ? mix3(BARK.deep, BARK.shade, ridge * 2) : mix3(BARK.shade, BARK.body, ridge * 2 - 1);
  c = mix3(c, BARK.warm, smoothstep(0.62, 0.95, ridge) * (0.35 + 0.65 * smoothstep(0.35, 0.6, patch)));
  c = mix3(c, BARK.rim, smoothstep(0.84, 1, ridge) * smoothstep(0.52, 0.7, patch2) * 0.6);
  const north = smoothstep(0.1, -0.8, nz) * 0.75, top = smoothstep(0.25, 0.85, ny), low = 1 - smoothstep(0.1, 2.6, y);
  const fuzz = patch2 * 0.5 + patch * 0.5 + (ridge - 0.6) * 0.25;
  c = mix3(c, BARK.moss, clamp(smoothstep(0.62, 0.95, fuzz * 0.55 + top * 0.62 + north * 0.42 + low * 0.2)) * 0.85);
  c = mix3(c, BARK.lichen, smoothstep(0.66, 0.78, noise3(x * 0.7, y * 0.55, z * 0.7 + 60)) * smoothstep(0.4, 0.8, ridge) * 0.4);
  const foot = 0.62 + 0.38 * smoothstep(-0.1, 1.5, y), inside = y < 4.5 && hollows(x, y, z) < 0.12 ? 0.34 : 1, warmth = 1 + 0.05 * nx;
  return [c[0] * foot * inside * warmth, c[1] * foot * inside, c[2] * foot * inside / warmth];
}

function freshColor(x: number, y: number, z: number, cell: number): V3 {
  let first = 9, second = 9, best: Tooth | null = null;
  for (const o of toothCells.get(cellKey(x, y, z)) ?? []) {
    const d = tooth(o, x, y, z);
    if (d < first) { second = first; first = d; best = o; } else if (d < second) second = d;
  }
  const r = Math.hypot(x - WAIST_X, z), patch = noise3(x * 0.55, y * 0.35, z * 0.55 + 8);
  let c = mix3(FRESH.honey, FRESH.pale, 0.35 + 0.5 * smoothstep(0.3, 0.7, patch));
  if (best && first < 0.08) {
    const along = ((x - best.c[0]) * best.t[0] + (y - best.c[1]) * best.t[1] + (z - best.c[2]) * best.t[2]) / best.long;
    const across = Math.abs((x - best.c[0]) * best.l[0] + (y - best.c[1]) * best.l[1] + (z - best.c[2]) * best.l[2]) / best.wide;
    c = mix3(c, FRESH.honey, smoothstep(0.25, -0.5, along) * 0.8 * (0.7 + 0.6 * best.tint));
    c = mix3(c, FRESH.groove, smoothstep(0.0, -0.78, along) * smoothstep(1.1, 0.35, across) * 0.9);
    c = mix3(c, FRESH.pale, smoothstep(Math.max(0.1, cell * 0.8), 0.02, second - first) * 0.85);
    const k = 0.93 + 0.14 * best.tint;
    c = [c[0] * k, c[1] * k, c[2] * k];
  }
  c = mix3(c, FRESH.heart, smoothstep(2.9, 2.0, r) * 0.32);
  // A dark skin of inner bark draws the line between chewed and whole.
  const rind = -uncut(x, y, z);
  c = mix3(FRESH.skin, c, smoothstep(0.2, 0.27, rind));
  if (y < FLOOR + 0.1) { const worn = 0.82 + 0.18 * patch; c = [c[0] * worn, c[1] * worn * 0.97, c[2] * worn * 0.92]; }
  return c;
}

const isFresh = (x: number, y: number, z: number) => y > 11 && y < 22.5 && uncut(x, y, z) < -0.035 && chewed(x, y, z) < 0.06;

/** Metres of grain in a radian round the tree, chosen so twenty metres go exactly round. */
const GRAIN = 20 / TAU;

function carve(min: V3, max: V3, cell: number, shade: number): BufferGeometry {
  const geo = meshSdf(tree, {
    min, max, cell, shade,
    color: (x, y, z, nx, ny, nz) => (isFresh(x, y, z) ? freshColor(x, y, z, cell) : barkColor(x, y, z, nx, ny, nz)),
    surf: (x, y, z, _nx, _ny, nz) => (isFresh(x, y, z) ? [Kind.wood, 0, 0, 0] : [Kind.bark, clamp(0.42 + 0.4 * smoothstep(0.2, -0.7, nz) + 0.35 * smoothstep(7, 11, Math.hypot(x, z)) * (y < 8 ? 1 : 0)), 0, 0]),
  });
  // Grain runs with the tooth marks: out from the waist, and round it.
  const p = geo.getAttribute('position'), uv = geo.getAttribute('uv') as BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) - WAIST_X, z = p.getZ(i);
    uv.setXY(i, Math.hypot(x, z) * 0.8 + p.getY(i), Math.atan2(x, z) * GRAIN);
  }
  return closeSeam(geo);
}

/** Where the grain wraps round behind the tree, triangles would smear the whole pattern. Give them corners of their own. */
function closeSeam(geo: BufferGeometry): BufferGeometry {
  const idx = [...geo.index!.array], uv = geo.getAttribute('uv'), again = new Map<number, number>(), extra: number[] = [];
  for (let t = 0; t < idx.length; t += 3) {
    const v = [0, 1, 2].map((k) => uv.getY(idx[t + k]!));
    if (Math.max(...v) - Math.min(...v) < 10) continue;
    for (const k of [0, 1, 2]) if (v[k]! < 0) { const i = idx[t + k]!; if (!again.has(i)) { again.set(i, uv.count + extra.length); extra.push(i); } idx[t + k] = again.get(i)!; }
  }
  for (const name of ['position', 'normal', 'color', 'aSurf', 'uv']) {
    const a = geo.getAttribute(name) as BufferAttribute, n = a.itemSize, longer = new Float32Array((a.count + extra.length) * n);
    longer.set(a.array);
    extra.forEach((from, i) => { for (let k = 0; k < n; k++) longer[(a.count + i) * n + k] = a.array[from * n + k]! + (name === 'uv' && k === 1 ? 20 : 0); });
    geo.setAttribute(name, new BufferAttribute(longer, n));
  }
  geo.setIndex(idx);
  return geo;
}

/** Trunk, roots, limbs and tooth marks as one geometry. Slow and pure, so it can be baked ahead of time. */
export const TRUNK_CELLS: [number, number] = tier === 'high' ? [0.3, 0.145] : tier === 'mid' ? [0.38, 0.175] : [0.72, 0.26];
export function sculptTrunk(cell: number, biteCell = cell * 0.5): BufferGeometry {
  const kit = new Kit(1);
  // Each piece reaches a little way into its neighbour; both sit on the same true surface, so no seam shows.
  // The side nobody walks past is coarser, and so is whatever the leaves will cover.
  const back = cell * 1.5, limbs = cell * 1.25, high = cell * 1.9, lap = 1.6;
  kit.add(carve([-14.6, -0.7, -1.2], [14.8, FLOOR - 0.75, 14.4], cell, 1.5));
  kit.add(carve([-14.6, -0.7, -13.6], [14.8, FLOOR - 0.75, lap * cell - 1.2], back, 1.5));
  kit.add(carve([-6.4, FLOOR - 0.75 - lap * biteCell, -6.4], [6.8, CEILING + 1.2 + lap * limbs, 6.4], biteCell, 0.8));
  kit.add(carve([-13.6, CEILING + 1.2, -8], [15, 28.4 + lap * high, 8.6], limbs, 1.3));
  kit.add(carve([-13.6, 28.4, -8], [15, 40.4, 8.6], high, 1.3));
  return kit.build();
}

// ---------------------------------------------------------------- lamplight

interface Glow { p: V3; reach: number; power: number; phase: number }
const LAMP: [number, number, number] = [1.5, 0.78, 0.28];
const EMBER_AT: V3 = [EMBER.x - TREE.x, EMBER.y, EMBER.z - TREE.z];
const EMBER_GLOW: Glow = { p: EMBER_AT, reach: 17, power: 1.15, phase: 0.1 };
const falloff = (d: number, reach: number) => { const k = d / reach; return k >= 1 ? 0 : (1 - k * k) ** 2 / (1 + 7 * k * k); };

/** How much of the Ember gets here past the waist and the lips of the bite. */
function emberReach(p: V3, n: V3): number {
  const d: V3 = [EMBER_AT[0] - p[0], EMBER_AT[1] - p[1], EMBER_AT[2] - p[2]], far = Math.hypot(...d);
  const fall = falloff(far, EMBER_GLOW.reach) * EMBER_GLOW.power;
  if (fall < 0.004) return 0;
  const facing = Math.max(0, (n[0] * d[0] + n[1] * d[1] + n[2] * d[2]) / (far || 1)) * 0.88 + 0.12;
  let open = 1;
  for (let t = 0.35, i = 0; i < 9 && t < far - 0.9; i++) {
    const s = t / far, gap = plainTree(p[0] + n[0] * 0.25 + d[0] * s, p[1] + n[1] * 0.25 + d[1] * s, p[2] + n[2] * 0.25 + d[2] * s);
    open = Math.min(open, 0.5 + (gap * 2.2) / t);
    if (open <= 0) return 0;
    t += Math.max(0.3, gap);
  }
  return fall * facing * clamp(open);
}

/** The many small lamps, summed, with the moment they light averaged by how much each matters. */
function smallLamps(lamps: Glow[], p: V3, n: V3): [number, number] {
  let sum = 0, when = 0;
  for (const l of lamps) {
    const dx = l.p[0] - p[0], dy = l.p[1] - p[1], dz = l.p[2] - p[2], d = Math.hypot(dx, dy, dz);
    if (d >= l.reach) continue;
    const k = falloff(d, l.reach) * l.power * Math.max(0, ((n[0] * dx + n[1] * dy + n[2] * dz) / (d || 1)) * 0.62 + 0.38);
    sum += k; when += k * l.phase;
  }
  return [sum, sum > 0 ? when / sum : 0];
}

/** Only a handful of lamps are live at once, and the tree is seen from everywhere, so its own light is baked in. */
function* bakeLamps(geo: BufferGeometry, lamps: Glow[]): Generator<void> {
  const p = geo.getAttribute('position'), n = geo.getAttribute('normal'), out = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    if(i % 512 === 0) yield;
    const at: V3 = [p.getX(i), p.getY(i), p.getZ(i)], facing: V3 = [n.getX(i), n.getY(i), n.getZ(i)];
    const [small, phase] = smallLamps(lamps, at, facing);
    out[i * 3] = emberReach(at, facing); out[i * 3 + 1] = small; out[i * 3 + 2] = phase;
  }
  geo.setAttribute('aWarm', new BufferAttribute(out, 3));
}

type Shader = Parameters<Material['onBeforeCompile']>[0];
/** Swap one piece of shader for another, and say so if the shared paint no longer has it. */
const swap = (code: string, from: string, to: string): string => { if (!code.includes(from)) console.warn(`almost.ts: the paint shader no longer has "${from}"`); return code.replace(from, () => to); };
/** Long cracks that follow the grain, crisp enough to stand next to. Moss swallows them and has a nap of its own. */
const BARK_GLSL = /* glsl */ `
if (kind == 1) c = mix(c, base, 0.45);
if (kind == 9) {
  float crack = texture2D(uDetail, vPUv * 0.15).g * 0.52 + texture2D(uDetail, vPUv * vec2(0.3, 0.45) + 0.2).g * 0.48;
  float fibre = texture2D(uDetail, vPUv * vec2(1.1, 1.65) + 0.6).g, green = smoothstep(0.0, 0.05, c.g - c.r);
  vec3 split = mix(vec3(0.44, 0.40, 0.48), vec3(1.22, 1.17, 1.08), smoothstep(0.36, 0.54, crack)) * mix(1.0, 0.62 + 0.80 * smoothstep(0.25, 0.75, fibre), near);
  float nap = mix(0.5, tri(dp * 1.25, n).a, near) * 0.7 + tri(dp * 0.55, n).r * 0.3;
  c *= mix(split, mix(vec3(0.34, 0.42, 0.40), vec3(1.55, 1.48, 0.95), smoothstep(0.24, 0.72, nap)), green);
  slope += (grainSlope(vPUv, vec2(0.15)) * 1.6 + grainSlope(vPUv, vec2(0.3, 0.45)) * 1.1) * (1.0 - green) + triSlope(dp * 1.25, n) * 1.8 * green;
}
`;
/** Vertex light from the tree's own lamps. The Ember steps back while the sun is up. */
const BAKED_GLSL = /* glsl */ `
vec3 bakedLamps() {
  float ember = vWarm.x * uFlare * mix(0.5, 1.0, smoothstep(0.1, 0.5, uNight)) * smoothstep(${EMBER_GLOW.phase.toFixed(3)}, ${(EMBER_GLOW.phase + 0.05).toFixed(3)}, uIgnite * 1.05);
  return vec3(${LAMP.join(', ')}) * uLampPower * (ember + vWarm.y * smoothstep(vWarm.z, vWarm.z + 0.035, uIgnite * 1.05));
}
`;

/** The shared paint, plus the baked lamplight and closer bark, plus whatever `more` changes. */
function litPaint(flare: { value: number }, name: string, more?: (s: Shader) => void): MeshLambertMaterial {
  const m = makePaint(), base = m.onBeforeCompile;
  m.onBeforeCompile = (s, gl) => {
    base.call(m, s, gl);
    s.uniforms.uFlare = flare;
    // The kind is `flat` here, because half-way between wood and bark there are other materials.
    s.vertexShader = swap(s.vertexShader, 'varying vec4 vSurf;', 'varying vec4 vSurf; attribute vec3 aWarm; varying vec3 vWarm; flat varying float vKind;');
    s.vertexShader = swap(s.vertexShader, 'vSurf = aSurf;', 'vSurf = aSurf; vWarm = aWarm; vKind = aSurf.x;');
    s.fragmentShader = swap(s.fragmentShader, 'varying vec4 vSurf;', `varying vec4 vSurf; varying vec3 vWarm; flat varying float vKind; uniform float uFlare;${BAKED_GLSL}`);
    s.fragmentShader = swap(s.fragmentShader, 'int(vSurf.x + 0.5)', 'int(vKind + 0.5)');
    s.fragmentShader = swap(s.fragmentShader, 'if (vSurf.y > 0.01) {', `${BARK_GLSL}if (vSurf.y > 0.01) {`);
    s.fragmentShader = swap(s.fragmentShader, 'lampLight(vWPos, paintWorldN)', 'max(lampLight(vWPos, paintWorldN), bakedLamps())');
    more?.(s);
  };
  m.customProgramCacheKey = () => `almost-${name}`;
  return m;
}

// ---------------------------------------------------------------- carpentry

const LOW = tier === 'low', FINE = tier === 'high' ? 1 : tier === 'mid' ? 0.8 : 0.5;
const sides = (n: number) => Math.max(5, Math.round(n * FINE));
const OAK = '#8a5a34', DARK = '#5a3a26', OLD = '#73503a', CREAM = '#f2e2be', INDIGO = '#3c4a86', ROPE = '#c3a06a';

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const step = (a: V3, d: V3, k: number): V3 => [a[0] + d[0] * k, a[1] + d[1] * k, a[2] + d[2] * k];

/** A smooth skin through rows of points. Columns run anticlockwise seen from the outside when rows climb. */
function skin(kit: Kit, rows: V3[][], look: Look, tint?: (row: number, col: number) => V3): void {
  const n = rows.length, m = rows[0]!.length, mid = rows[n >> 1]!, closed = Math.hypot(...sub(mid[0]!, mid[m - 1]!)) < 1e-4;
  const pos: number[] = [], nrm: number[] = [], uv: number[] = [], idx: number[] = [], col: number[] = [];
  const base = hex(look.color), k = 1 + (kit.r() - 0.5) * 2 * (look.vary ?? 0.1), seed = kit.r() * 30;
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) {
    const p = rows[i]![j]!, l = rows[i]![j > 0 ? j - 1 : closed ? m - 2 : 0]!, r = rows[i]![j < m - 1 ? j + 1 : closed ? 1 : m - 1]!;
    const c = tint ? tint(i, j) : base;
    const climb = sub(rows[Math.min(n - 1, i + 1)]![j]!, rows[Math.max(0, i - 1)]![j]!);
    // A row pinched to a point has no width of its own, so it borrows its neighbour's.
    let wide = sub(r, l);
    if (Math.hypot(...wide) < 1e-5) { const near = rows[i === 0 ? 1 : i - 1]!; wide = sub(near[Math.min(m - 1, j + 1)]!, near[Math.max(0, j - 1)]!); }
    pos.push(...p); nrm.push(...unit(cross(wide, climb))); col.push(c[0] * k, c[1] * k, c[2] * k);
    uv.push(p[1] + Math.hypot(p[0], p[2]) * 0.4 + seed, j * 0.26 + seed);
    if (i < n - 1 && j < m - 1) { const o = i * m + j; idx.push(o, o + 1, o + m, o + 1, o + m + 1, o + m); }
  }
  kit.tris(pos, nrm, uv, idx, look, col);
}

/** A bowed log whose ends have been gnawed to a blunt point. This is the brushstroke everything here is drawn with. */
function post(kit: Kit, a: V3, b: V3, ra: number, rb: number, look: Look, ends: [boolean, boolean] = [true, true], round = 10): void {
  const d = sub(b, a), len = Math.hypot(...d), dir = unit(d), side = unit(cross(Math.abs(dir[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], dir)), other = cross(dir, side);
  const cols = sides(round), seed = kit.r() * 80, bend = kit.r() * TAU, bow = len * kit.r(0.01, 0.024), steps = len > 2 ? (LOW ? 4 : 6) : LOW ? 2 : 3, rows = LOW ? 2 : 4;
  const centre = (t: number): V3 => step(step(step(a, dir, len * t), side, Math.cos(bend) * bow * Math.sin(Math.PI * t)), other, Math.sin(bend) * bow * Math.sin(Math.PI * t));
  const ring = (t: number, r: (ang: number) => number): V3[] => Array.from({ length: cols + 1 }, (_, j) => { const g = ((j % cols) / cols) * TAU, k = r(g); return step(step(centre(t), side, Math.cos(g) * k), other, Math.sin(g) * k); });
  const thick = (t: number) => ra + (rb - ra) * t, knob = (t: number, g: number) => noise3(Math.cos(g) * 1.3 + seed, Math.sin(g) * 1.3, t * len * 0.7 + seed);
  const cut = [ends[0] ? (ra * 1.5) / len : 0, ends[1] ? 1 - (rb * 1.5) / len : 1], at = (i: number) => cut[0]! + ((cut[1]! - cut[0]!) * i) / steps;
  const body = hex(look.color);
  skin(kit, Array.from({ length: steps + 1 }, (_, i) => ring(at(i), (g) => thick(at(i)) * (0.9 + 0.2 * knob(at(i), g)))), look, (i, j) => { const k = 0.72 + 0.56 * knob(at(i), ((j % cols) / cols) * TAU); return [body[0] * k * 1.04, body[1] * k, body[2] * k * 0.96]; });
  for (const e of [0, 1] as const) {
    const t0 = cut[e]!, r0 = thick(t0);
    const bite = (i: number, g: number) => Math.abs(Math.sin(g * 2.5 + i * 1.9 + seed));
    const shape = Array.from({ length: rows + 2 }, (_, i) => {
      const s = Math.min(1, i / rows);
      if (!ends[e]) return ring(e ? t0 + 0.002 : t0 - 0.002, (g) => (i ? 0.012 : r0 * (0.9 + 0.2 * knob(t0, g))));
      return ring(t0 + (e - t0) * s, (g) => (i > rows ? 0.012 : r0 * (0.98 - 0.66 * Math.pow(s, 0.85)) * (0.86 + 0.16 * bite(i, g) + (i ? 0 : 0.1))));
    });
    skin(kit, e ? shape : shape.reverse(), { ...look, color: '#f6c983', kind: 'wood', moss: 0 }, (i, j) => {
      const row = e ? i : rows + 1 - i, k = bite(row, ((j % cols) / cols) * TAU);
      return row === 0 ? FRESH.skin : mix3(mix3(FRESH.groove, FRESH.honey, smoothstep(0.05, 0.5, k)), FRESH.pale, smoothstep(0.4, 0.9, k));
    });
  }
}

/** A splitting wedge, thin end forward along +z. */
function wedge(kit: Kit, long: number, high: number, wide: number, color = '#e9b56f'): void {
  const w = wide / 2, h = high, l = long / 2, q = (p: V3[], n: V3) => kit.tris(p.flat(), [...n, ...n, ...n, ...n], [0, 0, long, 0, long, wide, 0, wide], [0, 1, 2, 0, 2, 3], { color, kind: 'wood' });
  const up = unit([0, long, h]);
  q([[-w, h, -l], [-w, 0.02, l], [w, 0.02, l], [w, h, -l]], up);
  q([[w, -0.02, -l], [w, -0.02, l], [-w, -0.02, l], [-w, -0.02, -l]], [0, -1, 0]);
  q([[w, 0, -l], [-w, 0, -l], [-w, h, -l], [w, h, -l]], [0, 0, -1]);
  q([[w, 0, l], [w, 0, -l], [w, h, -l], [w, 0.02, l]], [1, 0, 0]);
  q([[-w, 0, -l], [-w, 0, l], [-w, 0.02, l], [-w, h, -l]], [-1, 0, 0]);
}

/** A round amber window with a thick, uneven frame and a mossy brow. Faces +z from the wall at z = 0. */
function roundWindow(kit: Kit, r: number, phase: number, glow = 1.7, brow = true): void {
  const cols = sides(18), chunks = 9, seed = kit.r() * 40, oak = hex(OAK), old = hex(OLD);
  const ring = (rad: (g: number) => number, z: (g: number) => number): V3[] => Array.from({ length: cols + 1 }, (_, j) => { const g = ((j % cols) / cols) * TAU; return [Math.cos(g) * rad(g), Math.sin(g) * rad(g), z(g)]; });
  const chunk = (g: number) => noise3(Math.floor((g / TAU) * chunks) * 3.7 + seed, 1, 2);
  // Outer wall, face and inner wall of the frame.
  skin(kit, [ring((g) => r * 1.3 + chunk(g) * 0.05, () => -0.8), ring((g) => r * 1.28 + chunk(g) * 0.06, (g) => 0.09 + chunk(g) * 0.06), ring((g) => r * 1.2 + chunk(g) * 0.04, (g) => 0.15 + chunk(g) * 0.07), ring(() => r * 1.03, (g) => 0.14 + chunk(g) * 0.06), ring(() => r * 0.98, () => 0.02), ring(() => r * 0.97, () => -0.12)], { color: OAK, kind: 'wood', moss: 0.25 }, (i, j) => { const k = chunk(((j % cols) / cols) * TAU); return mix3(mix3(old, oak, k), [0.05, 0.03, 0.02], i > 3 ? 0.55 : i === 0 ? 0.4 : 0); });
  const { edge, mid, heart } = GLASS;
  skin(kit, [1, 0.72, 0.4, 0.02].map((k) => ring(() => r * k, () => -0.05 + (1 - k) * 0.05)), { color: AMBER, kind: 'glow', glow, phase, vary: 0.08 }, (i, j) => { const g = ((j % cols) / cols) * TAU, k = [0.15, 0.55, 0.9, 1][i]! * (0.8 + 0.2 * Math.cos(g + 1.6)); return k < 0.5 ? mix3(edge, mid, k * 2) : mix3(mid, heart, k * 2 - 1); });
  const bar: Look = { color: DARK, kind: 'wood' };
  kit.board(0, 0, 0.05, 0.055, r * 1.96, 0.07, bar);
  kit.board(0, r * 0.12, 0.05, r * 1.96, 0.05, 0.07, bar);
  if (brow) kit.tube(Array.from({ length: 7 }, (_, i) => { const g = 0.45 + (i / 6) * 2.25; return [Math.cos(g) * r * 1.42, Math.sin(g) * r * 1.42, 0.12] as V3; }), (t) => 0.12 * (0.55 + 0.6 * Math.sin(Math.PI * t)), { color: '#7a5a3f', kind: 'bark', moss: 1 }, sides(7));
  if (brow && !LOW) kit.at(0, -r * 1.32, 0.16, 0, () => post(kit, [-r * 1.15, 0, 0], [r * 1.2, 0.03, 0], 0.09, 0.075, { color: OLD, kind: 'bark', moss: 0.7 }, [true, true], 7));
}

/** Amber glass: deep at the rim, bright where the flame is. */
const GLASS = { edge: hex('#f0641a'), mid: hex('#ff9a34'), heart: hex('#ffc768') };

/** A little amber lamp for strings: cap, glass and drip. */
function bulb(kit: Kit, x: number, y: number, z: number, s: number, phase: number): void {
  const n = sides(8);
  const glass: [number, number][] = [[0.02, -0.52], [0.13, -0.46], [0.2, -0.3], [0.17, -0.12], [0.1, -0.04]], heat = [0.5, 0.95, 0.8, 0.25, 0];
  skin(kit, glass.map(([r, h]) => Array.from({ length: n + 1 }, (_, j) => { const g = -((j % n) / n) * TAU; return [x + Math.cos(g) * r * s, y + h * s, z + Math.sin(g) * r * s] as V3; })), { color: AMBER, kind: 'glow', glow: 1.9, phase, vary: 0.08 }, (i) => mix3(GLASS.edge, GLASS.heart, heat[i]!));
  kit.turned([[0.21 * s, -0.1 * s], [0.12 * s, -0.01 * s], [0.03 * s, 0.06 * s], [0.01, 0.12 * s]], { color: DARK, kind: 'wood' }, n, x, y, z);
}

/** A square lantern for a bracket. */
function lantern(kit: Kit, x: number, y: number, z: number, s: number, phase: number): void {
  const frame: Look = { color: '#4a2f1f', kind: 'wood' };
  kit.board(x, y - 0.42 * s, z, 0.4 * s, 0.06 * s, 0.4 * s, frame);
  kit.board(x, y - 0.03 * s, z, 0.46 * s, 0.05 * s, 0.46 * s, frame);
  kit.turned([[0.25 * s, 0], [0.13 * s, 0.11 * s], [0.03 * s, 0.18 * s]], frame, 6, x, y, z);
  for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const) kit.board(x + a * 0.165 * s, y - 0.22 * s, z + b * 0.165 * s, 0.04 * s, 0.36 * s, 0.04 * s, frame);
  kit.board(x, y - 0.22 * s, z, 0.26 * s, 0.34 * s, 0.26 * s, { color: '#ffa63a', kind: 'glow', glow: 2.4, phase, vary: 0.04 });
}

/** How far out the bark is at a height. */
function barkAt(a: number, y: number): number {
  for (let r = 13; r > 1; r -= 0.07) if (uncut(Math.sin(a) * r + lean(y), y, Math.cos(a) * r) < 0) return r;
  return 1;
}
/** Draw against the bark, facing away from the tree. */
const onBark = (kit: Kit, a: number, y: number, fn: () => void, off = 0, pitch = 0): void => { const r = barkAt(a, y) + off; kit.at(Math.sin(a) * r + lean(y), y, Math.cos(a) * r, a, fn, pitch); };
const ceilingAt = (r: number): number => {
  for (let i = 4; i < 9; i++) { const [r1, y1] = PROFILE[i - 1]!, [r0, y0] = PROFILE[i]!; if (r >= r0) return y0 + ((y1 - y0) * (r - r0)) / (r1 - r0); }
  return 16;
};
/** Distance out to the waist at a height. */
const waistAt = (y: number): number => {
  const line = [...PROFILE.slice(3), PROFILE[0]!];
  for (let i = 1; i < line.length; i++) { const [r1, y1] = line[i - 1]!, [r0, y0] = line[i]!; if (y <= y1 && y >= y0) return r0 + ((r1 - r0) * (y - y0)) / (y1 - y0); }
  return 3.3;
};

// ---------------------------------------------------------------- the props

/** Angle and reach at the floor, the same at the ceiling, thickness. Clear of the flume, the boom, the shelf and the way in. */
const PROPS: [number, number, number, number, number][] = [
  [0.47, 4.75, 0.42, 4.3, 0.3], [-0.45, 4.7, -0.5, 4.35, 0.27],
  [1.36, 4.45, 1.3, 4.5, 0.44], [1.72, 4.6, 1.95, 4.25, 0.33], [2.14, 4.2, 2.0, 4.4, 0.38], [1.55, 4.9, 1.05, 4.7, 0.2],
  [2.62, 4.5, 2.7, 4.35, 0.36], [3.0, 4.2, 3.22, 4.4, 0.3], [-2.95, 4.55, -2.9, 4.3, 0.26],
];
function propUp(kit: Kit): void {
  const kinds = ['#7d5a40', '#8a6a4a', '#6f5140', '#94754f'];
  PROPS.forEach(([a, r, a2, r2, thick], i) => {
    const foot = around(a, r, FLOOR - 0.14), top = ceilingAt(r2 - 0.1) + 0.12, head = around(a2, r2, top - 0.2);
    foot[0] += WAIST_X; head[0] += WAIST_X;
    post(kit, foot, head, thick, thick * 0.86, { color: kinds[i % 4]!, kind: 'bark', moss: 0.35 }, [true, true], 11);
    // Fresh wedges, driven in where head meets ceiling and foot meets floor.
    for (const s of [-1, 1]) kit.at(head[0], top - 0.42, head[2], a2 + s * 1.5, () => wedge(kit, 0.85, 0.3, thick * 1.5), -0.5);
    for (const s of [-1, 1]) if (thick > 0.28) kit.at(foot[0] + Math.sin(a + s * 1.5) * thick * 1.1, FLOOR - 0.06, foot[2] + Math.cos(a + s * 1.5) * thick * 1.1, a - s * 1.6, () => wedge(kit, 0.62, 0.24, thick * 1.3, '#dda15a'));
  });
  // A crib of offcuts, because one prop was never quite long enough.
  const c = around(1.02, 4.55, 0);
  if (!LOW) for (let i = 0; i < 7; i++) kit.at(c[0] + 0.5, FLOOR + 0.02 + i * 0.2, c[2] - 1.7, 0.4 + (i % 2) * 1.57 + kit.r(-0.12, 0.12), () => { for (const s of [-0.26, 0.26]) post(kit, [s, 0.05, -0.55], [s, 0.05, 0.55], 0.115, 0.105, { color: kinds[i % 4]!, kind: 'bark' }, [true, true], 7); });
  // The repair somebody is proud of: a splint and an indigo bandage on the front prop.
  const [a, r, a2, r2] = PROPS[0]!, low = around(a, r, FLOOR), high = around(a2, r2, 18.4), at = (t: number): V3 => { const p = mix3(low, high, t); return [p[0] + WAIST_X, p[1], p[2]]; };
  post(kit, step(at(0.24), [0.8, 0, 0.6], 0.3), step(at(0.58), [0.8, 0, 0.6], 0.3), 0.1, 0.09, { color: '#b98a55', kind: 'wood' }, [true, true], 7);
  const wind = (from: number, turns: number, pitch: number, r: number, thick: number, look: Look) => {
    const steps = turns * (LOW ? 5 : 12);
    kit.tube(Array.from({ length: steps + 1 }, (_, i) => { const g = (i / steps) * turns * TAU, p = at(from + (i / steps) * turns * pitch); return [p[0] + Math.cos(g) * r, p[1] + 0.05 * Math.sin(g * 1.3), p[2] + Math.sin(g) * r] as V3; }), thick, look, 5);
  };
  wind(0.27, 5, 0.0135, 0.40, 0.055, { color: INDIGO, kind: 'cloth', vary: 0.05 });
  wind(0.5, 4, 0.01, 0.40, 0.038, { color: ROPE, kind: 'cloth' });
  kit.at(...step(at(0.3), [0.55, 0.0, 0.84], 0.46), 0.6, () => { for (const k of [-1, 1]) kit.tube([[0, 0, 0], [k * 0.13, 0.06, 0.05], [k * 0.2, -0.12, 0.06], [k * 0.16, -0.3, 0.03]], (t) => 0.05 - 0.02 * t, { color: INDIGO, kind: 'cloth' }, 5); });
}

// ---------------------------------------------------------------- the balcony

function balcony(kit: Kit, small: Glow[], lamps: Glow[], sprays: Spray[]): void {
  const { from, to, floor, wall, rail } = BALCONY, span = to - from, arc = (r: number, y: (t: number) => number, n = 16, over = 0): V3[] => Array.from({ length: n + 1 }, (_, i) => around(from - over + ((span + over * 2) * i) / n, r, y(i / n)));
  const wood: Look = { color: OAK, kind: 'wood', vary: 0.2 };
  for (let i = 0, n = 21; i < n; i++) { const a = from + (span * (i + 0.5)) / n; kit.at(...around(a, 5.75, floor - 0.05), a + kit.r(-0.012, 0.012), () => kit[LOW ? 'board' : 'block'](0, 0, 0, 0.415, 0.1, 1.62 + kit.r(-0.08, 0.1), i === 14 ? { color: '#d9a765', kind: 'wood' } : { ...wood, moss: 0.2 })); }
  kit.tube(arc(6.34, () => floor - 0.18, 16, 0.02), (t) => 0.13 * (0.9 + 0.2 * noise3(t * 9, 3, 1)), { color: OLD, kind: 'bark', moss: 0.45 }, sides(8));
  for (let i = 0; i < 6; i++) { const a = from + 0.08 + ((span - 0.16) * i) / 5; post(kit, around(a + kit.r(-0.04, 0.04), barkAt(a, 7.9) - 0.15, 7.9), around(a, 6.3, floor - 0.2), 0.17, 0.13, { color: OLD, kind: 'bark', moss: 0.3 }, [true, true], 8); }
  // Back wall: upright boards of uneven width, dark so the windows sing.
  for (let a = from + 0.02; a < to - 0.02;) { const w = kit.r(0.045, 0.08); kit.at(...around(a + w / 2, wall, floor + 1.18), a + w / 2, () => kit.board(0, 0, 0, w * wall * 0.97, 2.46, 0.1 + kit.r(0, 0.05), { color: kit.r() < 0.3 ? '#6a4630' : '#593a28', kind: 'wood' })); a += w; }
  const places = [-0.9, -0.58, 0.12], hung: V3[] = [];
  places.forEach((a, i) => kit.at(...around(a, wall + 0.2, floor + 1.12 + (i % 2) * 0.05), a, () => roundWindow(kit, 0.6, 0.24 + i * 0.02, 1.9, false)));
  for (const a of places) small.push({ p: around(a, wall + 0.75, floor + 1.05), reach: 4.6, power: 0.95, phase: 0.26 });
  kit.at(...around(-0.23, wall + 0.12, floor), -0.23, () => door(kit, 1.62, 0.98, 0.25));
  // Rail: forked sticks between posts, no two alike.
  const n = 8;
  for (let i = 0; i <= n; i++) {
    const a = from + (span * i) / n, tall = i % 3 === 1 ? 2.05 : 0.78;
    post(kit, around(a, rail, floor - 0.3), around(a + kit.r(-0.01, 0.01), rail - (tall > 1 ? 0.02 : 0), floor + tall), tall > 1 ? 0.115 : 0.085, 0.08, { color: tall > 1 ? OLD : '#7f5a3c', kind: 'bark', moss: 0.2 }, [false, true], 8);
    if (i === n) break;
    const b = from + (span * (i + 1)) / n, m = (a + b) / 2, stick: Look = { color: i % 2 ? '#93693f' : '#7d5638', kind: 'wood' };
    kit.tube([around(a, rail, floor + 0.08), around(m, rail + 0.02, floor + 0.3), around(b, rail, floor + 0.6)], 0.035, stick, 5, false);
    kit.tube([around(b, rail, floor + 0.08), around(m, rail - 0.02, floor + 0.36), around(a, rail, floor + 0.58)], 0.032, stick, 5, false);
  }
  kit.tube(arc(rail, (t) => floor + 0.68 + 0.03 * Math.sin(t * 9), 18, 0.03), (t) => 0.07 * (0.85 + 0.3 * noise3(t * 14, 1, 7)), { color: '#a87445', kind: 'wood' }, sides(7));
  // The roof sags like a hat brim.
  const roof = (u: number, v: number): V3 => around(from - 0.13 + (span + 0.26) * u, 6.86 - 1.85 * v + 0.05 * Math.sin(u * 17), floor + 2.02 + 0.4 * Math.pow(v, 0.8) + 0.05 * Math.sin(u * 11 + 2) - 0.08 * Math.sin(Math.PI * u));
  skin(kit, Array.from({ length: 5 }, (_, i) => Array.from({ length: 19 }, (_, j) => roof(j / 18, i / 4))), { color: '#4e4436', kind: 'wood' });
  skin(kit, Array.from({ length: 3 }, (_, i) => Array.from({ length: 19 }, (_, j) => step(roof(j / 18, 0.9 - i * 0.44), [0, 1, 0], -0.07))), { color: '#5b3f2b', kind: 'wood' });
  kit.shingles(roof, span * 6.6, 2.1, { color: '#6d6a4a', kind: 'shingle', moss: 0.9, vary: 0.22 }, LOW ? 0.6 : 0.34);
  kit.tube(arc(6.55, (t) => floor + 1.97 - 0.08 * Math.sin(Math.PI * t), 14, 0.08), 0.085, { color: OLD, kind: 'bark' }, sides(7));
  [-0.79, -0.42, -0.05, 0.27].forEach((a, i) => { const p = around(a, 6.2, floor + 1.94); hung.push(p); bulb(kit, ...p, 0.42, 0.25 + i * 0.015); });
  for (const p of hung) small.push({ p: [p[0], p[1] - 0.25, p[2]], reach: 4.2, power: 0.6, phase: 0.27 });
  lamps.push({ p: around(-0.55, 6.1, floor + 1.1), reach: 7, power: 0.9, phase: 0.26 });
  for (let i = 0; i < 46; i++) {
    const a = from + span * kit.r(), eave = kit.r() < 0.45, trail = kit.r();
    const p = eave ? around(a, 6.9, floor + 2.0 - trail * 0.3) : around(a, rail + 0.1, floor + 0.68 - trail * 0.55);
    sprays.push({ at: p, out: unit([Math.sin(a), 0.5, Math.cos(a)]), color: mixHex('#3f6b34', '#8fae48', kit.r()), size: kit.r(0.26, 0.44), spin: kit.r() * TAU, leaf: !eave && kit.r() < 0.35 ? 'blossom' : 'ivy' });
    const s = sprays[sprays.length - 1]!; if (s.leaf === 'blossom') { s.color = hex(kit.r() < 0.6 ? CREAM : '#e9a7a0'); s.size *= 0.7; }
  }
}

/** A plank door with a rounded top, a lit porthole and one board that does not match. Sill at y = 0, facing +z. */
function door(kit: Kit, tall: number, wide: number, phase: number): void {
  const n = 5, w = wide / n, arch = (x: number) => tall - wide / 2 + Math.sqrt(Math.max(0, (wide / 2) ** 2 - x * x));
  for (let i = 0; i < n; i++) { const x = -wide / 2 + w * (i + 0.5), h = Math.max(arch(x - w * 0.3), arch(x + w * 0.3)) - 0.02; kit.board(x, h / 2, 0.02 + kit.r(0, 0.03), w * 0.95, h, 0.09, { color: i === 3 ? '#c79257' : i % 2 ? '#7b4a2c' : '#86532f', kind: 'wood' }); }
  for (const y of [tall * 0.24, tall * 0.66]) kit.board(0.02, y, 0.1, wide * 0.9, 0.09, 0.05, { color: DARK, kind: 'wood' });
  kit.at(0, tall * 0.7, 0.13, 0, () => { kit.turned([[0.15, 0], [0.13, 0.012], [0.005, 0.02]], { color: AMBER, kind: 'glow', glow: 2.2, phase }, 10); }, Math.PI / 2);
  kit.rock(wide * 0.3, tall * 0.44, 0.14, 0.05, 0.05, 0.05, { color: '#d9a441', kind: 'brass' }, 4);
  const frame: Look = { color: OLD, kind: 'bark', moss: 0.35 }, r = wide / 2 + 0.1;
  for (const s of [-1, 1]) post(kit, [s * (r + 0.06), -0.12, 0.08], [s * r, tall - wide / 2 + 0.1, 0.08], 0.14, 0.12, frame, [false, false], 8);
  kit.tube(Array.from({ length: 9 }, (_, i) => { const g = (i / 8) * Math.PI; return [Math.cos(g) * r, tall - wide / 2 + 0.06 + Math.sin(g) * r, 0.1] as V3; }), (t) => 0.13 * (0.92 + 0.25 * noise3(t * 6, 5, 5)), frame, sides(8));
}

// ---------------------------------------------------------------- the rest of the house

function homes(kit: Kit, small: Glow[], lamps: Glow[], sprays: Spray[]): void {
  for (const [i, [a, y, r, phase]] of WINDOWS.entries()) {
    const out = SEATS[i]!;
    kit.at(Math.sin(a) * out + lean(y), y, Math.cos(a) * out, a, () => roundWindow(kit, r, phase, 1.8));
    const p = around(a, out + 0.9, y); p[0] += lean(y);
    small.push({ p, reach: 4.4, power: 0.75, phase });
    for (let k = 0; k < 8; k++) { const s = kit.r(-1, 1) * r * 1.3, q = around(a + s / 6, out + 0.24, y - r * 1.4 - kit.r(0, 0.5)); q[0] += lean(y); sprays.push({ at: q, out: unit([Math.sin(a), 0.35, Math.cos(a)]), color: mixHex('#3c6a38', '#90ab45', kit.r()), size: kit.r(0.26, 0.42), spin: kit.r() * TAU, leaf: 'ivy' }); }
  }
  // Front door between the roots, two flat stones up to it.
  const foot = around(DOOR.a, DOOR.r + 0.06, 0.16);
  kit.at(...foot, DOOR.a, () => {
    door(kit, 1.8, 1.16, 0.44);
    kit.rock(0.02, -0.12, 0.75, 0.86, 0.2, 0.5, { color: '#8e8f88', kind: 'stone', moss: 0.5 }, 7);
    kit.rock(0.16, -0.2, 1.5, 0.78, 0.16, 0.46, { color: '#85877f', kind: 'stone', moss: 0.55 }, 7);
    for (const [x, z, q] of [[-1.05, 0.42, 1], [-1.38, 0.72, 0.72], [1.12, 0.5, 0.85]] as const) kit.turned([[0.02, -0.16], [0.15 * q, -0.16], [0.2 * q, 0.16 * q], [0.23 * q, 0.2 * q], [0.19 * q, 0.21 * q], [0.02, 0.17 * q]], { color: q === 1 ? '#a5593a' : q > 0.8 ? INDIGO : '#8a6a4a', vary: 0.1 }, sides(10), x, 0, z);
  });
  lamps.push({ p: around(DOOR.a + 0.19, barkAt(DOOR.a + 0.19, 2.3) + 0.6, 2.2), reach: 9, power: 1.3, phase: 0.43 });
  for (const [x, z, q, leaf] of [[-1.05, 0.42, 1, 'blossom'], [-1.38, 0.72, 0.72, 'ivy'], [1.12, 0.5, 0.85, 'blossom']] as const) for (let i = 0; i < 6; i++) {
    const c = Math.cos(DOOR.a), n = Math.sin(DOOR.a), px = x + kit.r(-0.14, 0.14), pz = z + kit.r(-0.14, 0.14);
    sprays.push({ at: [foot[0] + px * c + pz * n, foot[1] + 0.3 * q + kit.r(0, 0.16), foot[2] - px * n + pz * c], out: unit([kit.r(-0.4, 0.4), 1, 0.6]), color: i < 3 ? mixHex('#3c6a38', '#90ab45', kit.r()) : hex(leaf === 'ivy' ? '#a9bd5a' : i === 3 ? CREAM : '#e58f7c'), size: kit.r(0.24, 0.36) * q, spin: kit.r() * TAU, leaf: i < 3 ? 'ivy' : leaf, sky: 0.6 });
  }
  // Lanterns on brackets, climbing the way a beaver would carry them up.
  for (const [a, y, phase] of [[DOOR.a + 0.19, 2.3, 0.43], [0.42, 3.9, 0.41], [-0.62, 6.75, 0.35], [0.92, 7.0, 0.32], [0.86, 10.4, 0.24], [-1.32, 10.9, 0.24], [-0.7, 21.9, 0.15], [0.86, 22.3, 0.14], [0.2, 26.6, 0.13]] as const) {
    onBark(kit, a, y, () => { post(kit, [0, 0, -0.3], [0.03, 0.24, 0.85], 0.09, 0.07, { color: OLD, kind: 'bark', moss: 0.3 }, [false, true], 7); lantern(kit, 0.02, 0.1, 0.62, 0.85, phase); });
    const p = around(a, barkAt(a, y) + 0.55, y - 0.1); p[0] += lean(y);
    small.push({ p, reach: 5.2, power: 0.9, phase });
  }
  banner(kit);
}

/** Indigo cloth with a cream leaf, hung under the balcony where the flume cannot catch it. */
function banner(kit: Kit): void {
  kit.at(...around(-0.03, 6.5, 9.66), -0.03, () => {
    post(kit, [-0.92, 0.02, 0], [0.95, -0.02, 0], 0.07, 0.06, { color: OAK, kind: 'bark' }, [true, true], 7);
    const w = 0.74, long = 2.95, blue = hex(INDIGO), deep = hex('#2b3667'), cream = hex(CREAM), wave = (x: number, y: number) => 0.05 * Math.sin(y * 2.6 + x * 1.4) + 0.03 * Math.sin(x * 5);
    const edge = (x: number) => -long + 0.42 * (Math.abs(x) / w - 1) * -1 * -1 - 0.42 * (1 - Math.abs(x) / w);
    const sheet = (k: number, z: number, tint: (row: number, col: number) => V3) => skin(kit, Array.from({ length: 9 }, (_, i) => Array.from({ length: 9 }, (_, j) => { const x = (-1 + j / 4) * w * k, y = (edge(x / k) * k - 0.03) * (1 - i / 8); return [x, y - (1 - k) * 0.3, wave(x, y) + z] as V3; })), { color: INDIGO, kind: 'cloth', vary: 0.02 }, tint);
    sheet(1, 0, () => mix3(cream, [0.5, 0.35, 0.12], 0.25));
    sheet(0.9, 0.012, (i, j) => mix3(blue, deep, 0.5 + 0.5 * Math.sin(j * 1.9 + i * 0.4)));
    // The leaf.
    const at = (x: number, y: number): V3 => [x, y - 1.62, wave(x, y - 1.62) + 0.035], blade = (t: number) => 0.4 * Math.sin(Math.PI * Math.pow(t, 0.72)) * (1 - 0.12 * Math.abs(Math.sin(t * 13)));
    skin(kit, Array.from({ length: 11 }, (_, i) => [-1, -0.08].map((s) => at(s * blade(i / 10), -0.5 + i * 0.115))), { color: CREAM, kind: 'cloth' });
    skin(kit, Array.from({ length: 11 }, (_, i) => [0.08, 1].map((s) => at(s * blade(i / 10), -0.5 + i * 0.115))), { color: CREAM, kind: 'cloth' });
    kit.tube([at(0, -0.45), at(0.02, -0.68), at(0.08, -0.84)], 0.022, { color: CREAM, kind: 'cloth' }, 5);
  });
}

/** Moss, pebbles, chips and toadstools: nothing in this town stands on bare ground. */
function skirt(kit: Kit, sprays: Spray[]): void {
  const stones = ['#8d8c88', '#7d807f', '#9a9488'];
  for (const root of ROOTS) {
    const line = rootLine(root);
    for (let i = 1; i < line.length; i++) for (let k = 0, n = LOW ? 2 : 5; k < n; k++) {
      const t = kit.r(), p = mix3(line[i - 1]!.p, line[i]!.p, t), r = line[i - 1]!.r + (line[i]!.r - line[i - 1]!.r) * t, a = Math.atan2(p[0], p[2]), s = kit.r() < 0.5 ? -1 : 1;
      const off = r + kit.r(0.0, 0.5), x = p[0] + Math.cos(a) * off * s, z = p[2] - Math.sin(a) * off * s, y = groundHeight(TREE.x + x, TREE.z + z);
      if (uncut(x, y + 0.1, z, false) < -0.1 || Math.hypot(x - Math.sin(DOOR.a) * 8, z - Math.cos(DOOR.a) * 8) < 1.5) continue;
      if (k % 5 < (LOW ? 1 : 2)) { const q = kit.r(0.1, 0.3); kit.rock(x, y + q * 0.25, z, q * 1.25, q * 0.8, q, { color: stones[k % 3]!, kind: 'stone', moss: 0.6 }, LOW ? 3 : 4); }
      else sprays.push({ at: [x, y + 0.16, z], out: unit([Math.sin(a) * 0.3, 1, Math.cos(a) * 0.3]), color: mixHex('#33603a', '#84a544', kit.r()), size: kit.r(0.4, 0.8), spin: kit.r() * TAU, leaf: kit.r() < 0.5 ? 'broad' : 'ivy', shade: 0.85, sky: 0.45 });
    }
  }
  for (const root of ROOTS) for (let i = 0, line = rootLine(root); i < (LOW ? 6 : 22); i++) {
    const t = kit.r(0.8, 3.6), k = Math.floor(t), p = mix3(line[k]!.p, line[k + 1]!.p, t - k), r = line[k]!.r + (line[k + 1]!.r - line[k]!.r) * (t - k), a = Math.atan2(p[0], p[2]), over = kit.r(-0.8, 0.8);
    let y = p[1] + r * 1.5;
    const x = p[0] + Math.cos(a) * r * over, z = p[2] - Math.sin(a) * r * over;
    while (y > 0.1 && uncut(x, y, z) > 0) y -= 0.05;
    if (y > 0.15) sprays.push({ at: [x, y + 0.03, z], out: unit([Math.cos(a) * over * 0.5, 1, -Math.sin(a) * over * 0.5]), color: mixHex('#4c7030', '#93ad42', kit.r()), size: kit.r(0.2, 0.42), spin: kit.r() * TAU, leaf: kit.r() < 0.75 ? 'ivy' : 'broad', shade: 0.9, sky: 0.35 });
  }
  // Chips: a heap at the foot, a scatter on the ledge. Beavers never sweep.
  const chip = (p: V3) => kit.at(p[0], p[1], p[2], kit.r() * TAU, () => kit.board(0, 0, 0, kit.r(0.1, 0.24), 0.035, kit.r(0.16, 0.4), { color: ['#f6c983', '#e3a35c', '#eebd78'][Math.floor(kit.r() * 3)]!, kind: 'wood' }), kit.r(-0.5, 0.5), kit.r(-0.4, 0.4));
  for (let i = 0, n = LOW ? 26 : 70; i < n; i++) { const a = kit.r() * TAU, r = kit.r(3.5, 5.0), p = around(a, r, FLOOR + 0.03); p[0] += WAIST_X; chip(p); }
  for (const [a, r] of [[0.02, 9.2], [1.42, 9.6], [-1.05, 9.8]] as const) for (let i = 0, n = LOW ? 10 : 26; i < n; i++) { const d = Math.pow(kit.r(), 0.7) * 0.95, g = kit.r() * TAU, p = around(a, r, 0); p[0] += Math.cos(g) * d; p[2] += Math.sin(g) * d; p[1] = groundHeight(TREE.x + p[0], TREE.z + p[2]) + 0.04 + 0.28 * (1 - d); chip(p); }
  for (const [a, r, s] of [[-0.42, 8.6, 1], [-0.44, 8.9, 0.7], [0.5, 9.9, 0.9], [0.46, 10.2, 0.6], [0.95, 9.4, 1.1], [0.99, 9.1, 0.7], [-1.0, 9.9, 1]] as const) {
    const p = around(a, r, 0), y = groundHeight(TREE.x + p[0], TREE.z + p[2]);
    kit.turned([[0.05 * s, 0], [0.035 * s, 0.14 * s], [0.045 * s, 0.24 * s]], { color: CREAM }, 6, p[0], y, p[2]);
    kit.turned([[0.03 * s, 0.2 * s], [0.17 * s, 0.22 * s], [0.15 * s, 0.31 * s], [0.07 * s, 0.38 * s], [0.004, 0.4 * s]], { color: '#c2572f' }, 8, p[0], y, p[2]);
  }
}

// ---------------------------------------------------------------- the crown

const TONES = {
  green: { dark: hex('#1d4a40'), mid: hex('#64953a'), light: hex('#c8cc50') },
  deep: { dark: hex('#17403f'), mid: hex('#3f7a48'), light: hex('#97b64c') },
  gold: { dark: hex('#3a4a2c'), mid: hex('#a3963a'), light: hex('#f0cb50') },
};
type Tone = keyof typeof TONES;
const MASSES: [number, number, number, number, number, Tone][] = [
  // West bough
  [-12.2, 29.2, 2.6, 4.9, 0.62, 'green'], [-8.8, 30.6, 5.4, 2.9, 0.66, 'gold'], [-15.4, 27.4, 0.4, 2.6, 0.7, 'deep'], [-8.6, 28.3, -1.8, 2.8, 0.65, 'deep'], [-10.8, 32.6, -1.2, 3.4, 0.7, 'green'],
  // East bough
  [13.4, 32.4, 0.6, 4.7, 0.64, 'green'], [9.8, 31.0, 4.4, 2.7, 0.66, 'deep'], [16.8, 30.2, 1.6, 2.5, 0.7, 'gold'], [10.4, 35.6, -1.6, 3.6, 0.7, 'green'], [9.4, 30.0, -3.8, 2.7, 0.66, 'deep'],
  // Towards the pond
  [-0.8, 34.8, 6.0, 4.5, 0.66, 'green'], [3.8, 33.2, 7.2, 2.7, 0.7, 'gold'], [-4.6, 36.8, 3.8, 2.8, 0.7, 'deep'],
  // Behind
  [-5.6, 37.0, -4.8, 4.9, 0.7, 'green'], [7.8, 37.4, -4.8, 4.8, 0.7, 'green'], [1.0, 34.6, -8.4, 5.2, 0.7, 'deep'], [-11.2, 33.4, -6.6, 3.8, 0.7, 'deep'], [12.6, 34.0, -6.2, 3.5, 0.7, 'deep'],
  // Top
  [1.6, 40.6, -0.6, 5.0, 0.68, 'green'], [-3.6, 40.0, 0.4, 3.3, 0.7, 'gold'], [6.4, 40.2, 0.6, 3.2, 0.7, 'green'], [2.8, 43.0, -1.0, 2.5, 0.7, 'gold'], [3.2, 37.8, 4.2, 3.1, 0.7, 'green'],
  // Boughs that droop into the picture from below
  [-13.4, 24.9, 3.4, 1.9, 0.72, 'gold'], [14.6, 27.8, 1.4, 1.9, 0.72, 'deep'], [-6.4, 26.0, -5.4, 2.3, 0.7, 'deep'], [6.4, 27.4, -6.0, 2.4, 0.7, 'deep'], [-9.4, 23.9, 1.2, 1.7, 0.75, 'green'], [11.2, 25.0, 2.4, 1.8, 0.75, 'green'],
  [-12.6, 22.0, 4.0, 2.1, 0.74, 'green'], [-16.0, 23.6, 2.2, 2.4, 0.72, 'deep'], [14.0, 23.2, 3.2, 2.1, 0.74, 'gold'], [16.8, 25.6, 1.0, 2.3, 0.72, 'green'],
];

/** Branches from the nearest limb out to each mass, so the sky holes show wood and not nothing. */
function branches(kit: Kit): void {
  const joints = LIMBS.flatMap(({ path }) => path.slice(1));
  for (const [x, y, z, r] of MASSES) {
    const end: V3 = [x, y - r * 0.1, z], from = joints.reduce((best, p) => (Math.hypot(...sub(p, end)) < Math.hypot(...sub(best, end)) ? p : best)), far = Math.hypot(...sub(from, end));
    if (far < 1) continue;
    const mid = mix3(from, end, 0.45); mid[1] += far * (end[1] < from[1] ? 0.2 : -0.1); mid[0] += kit.r(-0.5, 0.5);
    kit.tube(curve([from, mid, end], LOW ? 2 : 3), (t) => (0.40 - 0.28 * t) * Math.min(1, 0.3 + r * 0.16), { color: '#6b4d3a', kind: 'bark', moss: 0.5 }, sides(7), false);
    if (!LOW) for (let i = 0; i < 3; i++) kit.tube([mix3(mid, end, 0.5), step(end, unit([kit.r(-1, 1), kit.r(-0.7, 0.4), kit.r(-1, 1)]), r * 0.95)], (t) => 0.13 - 0.09 * t, { color: '#5f4535', kind: 'bark' }, 5, false);
  }
}

/** Vines, hanging moss, and lanterns on ropes. */
function hangings(kit: Kit, small: Glow[], lamps: Glow[], sprays: Spray[]): void {
  const vine = (at: V3, long: number, leaf: 'ivy' | 'broad', tones: [string, string]) => {
    const n = Math.max(3, Math.round(long / (LOW ? 0.4 : 0.17))), drift = kit.r(-0.5, 0.5), line = Array.from({ length: 6 }, (_, i) => [at[0] + Math.sin(i * 1.1 + drift * 9) * 0.1 + drift * (i / 5), at[1] - (long * i) / 5, at[2]] as V3);
    if (!LOW) kit.tube(line, 0.022, { color: '#4d5a33', kind: 'leaf' }, 4, false);
    for (let i = 0; i < n; i++) { const t = i / n, p = line[Math.min(4, Math.floor(t * 5))]!, q = line[Math.min(5, Math.floor(t * 5) + 1)]!, a = kit.r() * TAU; sprays.push({ at: step(mix3(p, q, (t * 5) % 1), [Math.cos(a), 0, Math.sin(a)], 0.1), out: unit([Math.cos(a), 0.4, Math.sin(a)]), color: mixHex(tones[0], tones[1], kit.r()), size: kit.r(0.34, 0.6) * (1 - 0.5 * t), spin: kit.r() * TAU, leaf }); }
  };
  for (const { path } of LIMBS.slice(0, 2)) for (let i = 0; i < 9; i++) {
    const t = 0.35 + 0.65 * kit.r(), k = Math.min(path.length - 2, Math.floor(t * (path.length - 1))), p = mix3(path[k]!, path[k + 1]!, (t * (path.length - 1)) % 1);
    vine([p[0], p[1] - 0.5, p[2] + kit.r(-0.6, 0.6)], kit.r(1.2, 4.6), i % 3 ? 'ivy' : 'broad', i % 3 ? ['#2f5e3a', '#8ba844'] : ['#43683a', '#7f9c4c']);
  }
  for (let i = 0; i < 16; i++) { const a = i * 0.39 + kit.r(-0.1, 0.1); if (Math.abs(turn(a)) < 0.75) continue; const r = barkAt(a, CEILING + 0.45); vine([Math.sin(a) * r + lean(20), CEILING + 0.5, Math.cos(a) * r], kit.r(0.6, 2.2), 'ivy', ['#33603a', '#90a845']); }
  // Strings of lamps from bough to trunk, and one long swag across the front, above the bite.
  const string = (a: V3, b: V3, c: V3, n: number, phase: number) => {
    const line = curve([a, b, c], 8);
    kit.tube(line, 0.028, { color: '#5b4630', kind: 'cloth' }, 4, false);
    for (let i = 1; i <= n; i++) { const p = line[Math.round((i / (n + 1)) * 16)]!, q = phase + i * 0.006; bulb(kit, p[0], p[1] - 0.05, p[2], kit.r(0.85, 1.15), q); small.push({ p: [p[0], p[1] - 0.3, p[2]], reach: 5, power: 0.55, phase: q }); }
  };
  string([-11.6, 27.0, 3.4], [-7.4, 22.6, 4.2], [-3.6, 21.6, 4.2], 6, 0.17);
  string([12.2, 29.6, 1.2], [8.6, 24.0, 2.6], [4.9, 21.8, 2.9], 6, 0.17);
  string([-6.6, 25.0, 2.8], [0.6, 21.6, 6.4], [7.6, 27.2, 1.9], 8, 0.14);
  // The back of the bite never sees the Ember, so it has lamps of its own.
  for (const [a, reach, y] of [[2.42, 4.3, 17.5], [-2.5, 4.1, 17.3], [-1.75, 3.6, 18.2]] as const) {
    const p = around(a, reach, y), top = ceilingAt(reach);
    p[0] += WAIST_X;
    kit.tube([[p[0], top + 0.1, p[2]], [p[0], y + 0.05, p[2]]], 0.03, { color: ROPE, kind: 'cloth' }, 5, false);
    bulb(kit, ...p, 1.05, 0.12);
    small.push({ p: [p[0], y - 0.4, p[2]], reach: 7, power: 0.75, phase: 0.12 });
  }
  // Two big round lanterns on long ropes.
  for (const [x, y, z, top, s, phase] of [[-9.0, 19.9, 3.4, 25.4, 0.78, 0.19], [10.4, 20.8, 2.2, 28.2, 0.86, 0.2]] as const) {
    kit.tube([[x, top, z], [x, y + s * 1.2, z]], 0.035, { color: ROPE, kind: 'cloth' }, 5, false);
    globe(kit, x, y, z, s, phase);
    small.push({ p: [x, y, z], reach: 9, power: 1.1, phase });
    lamps.push({ p: [x, y, z], reach: 9, power: 1, phase });
  }
}

/** A round lantern with a leaf on it, big enough to be a landmark of its own. */
function globe(kit: Kit, x: number, y: number, z: number, s: number, phase: number): void {
  kit.at(x, y, z, 0, () => {
    const n = sides(14), hoop: Look = { color: DARK, kind: 'wood' };
    kit.turned(Array.from({ length: 8 }, (_, i) => { const f = 0.22 + (i / 7) * 2.7; return [Math.sin(f) * s, -Math.cos(f) * s] as [number, number]; }), { color: '#ffa438', kind: 'glow', glow: 1.5, phase, vary: 0.02 }, n);
    for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; kit.tube(Array.from({ length: 8 }, (_, k) => { const f = 0.2 + (k / 7) * 2.74; return [Math.sin(f) * s * 1.02 * Math.sin(a), -Math.cos(f) * s * 1.02, Math.sin(f) * s * 1.02 * Math.cos(a)] as V3; }), 0.035 * s, hoop, 5, false); }
    kit.turned([[0.36 * s, 0.9 * s], [0.4 * s, 0.98 * s], [0.2 * s, 1.14 * s], [0.03, 1.26 * s]], hoop, n);
    kit.turned([[0.01, -1.24 * s], [0.12 * s, -1.12 * s], [0.3 * s, -0.95 * s]], hoop, n);
    for (const a of [Math.PI / 6, -Math.PI / 6, Math.PI / 2, -Math.PI / 2, Math.PI * 5 / 6, -Math.PI * 5 / 6]) kit.at(0, 0, 0, a, () => {
      const leaf = (t: number, u: number): V3 => { const h = (-0.46 + 0.92 * t) * s, w = u * 0.24 * s * Math.sin(Math.PI * Math.pow(t, 0.75)); return [w, h, Math.sqrt(Math.max(0, (s * 1.03) ** 2 - w * w - h * h))]; };
      skin(kit, Array.from({ length: 6 }, (_, i) => [-1, 0, 1].map((u) => leaf(i / 5, u))), { color: '#7a3f1c', kind: 'wood' });
    });
  });
}

// ---------------------------------------------------------------- the Ember

const HOOK = 18.95;
/** The big leaded lantern, drawn below its hook so it can swing. */
function emberGeometry(): BufferGeometry {
  const kit = new Kit(77), R = EMBER.radius, cols = LOW ? 16 : 32, lead: Look = { color: '#22130c', kind: 'wood', vary: 0.05 };
  const shape: [number, number][] = [[0.46, -1.16], [0.78, -0.94], [0.97, -0.46], [1.0, 0.02], [0.92, 0.46], [0.7, 0.84], [0.5, 1.02]];
  const wide = (h: number) => { for (let i = 1; i < shape.length; i++) { const [r1, h1] = shape[i]!, [r0, h0] = shape[i - 1]!; if (h <= h1) return r0 + ((r1 - r0) * (h - h0)) / (h1 - h0); } return 0.5; };
  // Eight flat panes: the radius dips between ribs.
  const pane = (a: number) => { const k = ((a % (TAU / 8)) + TAU / 8) % (TAU / 8) - TAU / 16; return Math.cos(TAU / 16) / Math.cos(k); };
  const at = (a: number, h: number, off = 1.012): V3 => { const r = wide(h) * pane(a) * off * R; return [Math.sin(a) * r, h * R, Math.cos(a) * r]; };
  kit.at(0, EMBER.y - HOOK, 0, 0, () => {
    const hot = hex('#ffc25e'), mid = hex('#ff8f26'), rim = hex('#e24d10');
    skin(kit, shape.map(([, h]) => Array.from({ length: cols + 1 }, (_, j) => at(((j % cols) / cols) * TAU, h, 1))), { color: AMBER, kind: 'glow', glow: 2.3, phase: EMBER_GLOW.phase, vary: 0 }, (i, j) => {
      const u = Math.abs((((j / cols) * 8) % 1) * 2 - 1), h = shape[i]![1], k = clamp(1.05 - Math.hypot(u * 0.5, h * 0.8 + 0.12));
      return k < 0.5 ? mix3(rim, mid, k * 2) : mix3(mid, hot, k * 2 - 1);
    });
    for (let p = 0; p < 8; p++) {
      const a = (p / 8) * TAU, c = a + TAU / 16, along = (u: number, h: number) => at(c + u * (TAU / 16), h);
      kit.tube(shape.map(([, h]) => at(a, h)), 0.055 * R, lead, 5, false);
      // A leaf in every pane.
      const leaf = (s: number) => Array.from({ length: 7 }, (_, i) => { const t = i / 6; return along(s * 0.62 * Math.sin(Math.PI * Math.pow(t, 0.8)), -0.72 + 1.42 * t); });
      for (const s of [-1, 1]) {
        kit.tube(leaf(s), 0.026 * R, lead, 4, false);
        if (tier !== 'low') for (const h of [-0.32, 0.0, 0.3]) kit.tube([along(0, h - 0.12), along(s * 0.5 * (1 - Math.abs(h) * 0.6), h + 0.14)], 0.018 * R, lead, 4, false);
      }
      kit.tube([along(0, -0.98), along(0, -0.3), along(0, 0.3), along(0, 0.92)], 0.024 * R, lead, 4, false);
    }
    const n = sides(18), cap: Look = { color: '#6b452c', kind: 'wood', moss: 0.35, vary: 0.05 };
    kit.turned([[0.5, 0.98], [1.16, 1.0], [1.22, 1.08], [1.12, 1.14], [0.74, 1.34], [0.4, 1.62], [0.2, 1.84], [0.13, 2.02], [0.01, 2.06]].map(([r, h]) => [r! * R, h! * R]), cap, n);
    kit.turned([[0.01, -1.74], [0.12, -1.66], [0.1, -1.55], [0.3, -1.42], [0.62, -1.24], [0.66, -1.14], [0.45, -1.1]].map(([r, h]) => [r! * R, h! * R]), cap, n);
    kit.turned([[0.05, -1.9], [0.11, -1.82], [0.05, -1.72]].map(([r, h]) => [r! * R, h! * R]), { color: '#d9a441', kind: 'brass' }, 8);
  });
  // Chain.
  const top = EMBER.y - HOOK + 2.02 * R, links = 4, long = -top / links;
  for (let i = 0; i < links; i++) kit.at(0, top + long * (i + 0.5), 0, i * 1.57, () => kit.tube(Array.from({ length: 9 }, (_, k) => { const g = (k / 8) * TAU; return [Math.cos(g) * 0.085, Math.sin(g) * long * 0.62, 0] as V3; }), 0.03, { color: '#5d4a3a', kind: 'brass' }, 5, false));
  return kit.build();
}

// ---------------------------------------------------------------- leaves, dust, motes and the Ember's halo

/** Windows where a shadow sometimes crosses the light: angle, distance out, height, size of the glass. */
const HOME: [number, number, number, number][] = [[-0.58, BALCONY.wall + 0.225, BALCONY.floor + 1.17, 0.6], [0.12, BALCONY.wall + 0.225, BALCONY.floor + 1.12, 0.6], [WINDOWS[2]![0], SEATS[2]! + 0.03, WINDOWS[2]![1], WINDOWS[2]![2]]];

/** Everything that floats, in one draw call: slow leaves, the shower after a shiver, dust, sparks, a halo, and shadows in the windows. */
function drift(flare: { value: number }) {
  const many = tier === 'high' ? 1 : tier === 'mid' ? 0.6 : 0.35, counts = [80, 520, 110, 44, 1, HOME.length].map((n, kind) => (kind > 3 ? n : Math.round(n * many)));
  const total = counts.reduce((a, b) => a + b, 0), seed = new Float32Array(total * 4), kinds = new Float32Array(total), rand = rng(19);
  let o = 0;
  counts.forEach((n, kind) => { for (let i = 0; i < n; i++, o++) { seed.set(kind === 5 ? HOME[i]! : [rand(), rand(), rand(), rand()], o * 4); kinds[o] = kind; } });
  const geo = new InstancedBufferGeometry();
  geo.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
  geo.setIndex([0, 1, 2, 0, 2, 3]);
  geo.setAttribute('aSeed', new InstancedBufferAttribute(seed, 4));
  geo.setAttribute('aKind', new InstancedBufferAttribute(kinds, 1));
  geo.instanceCount = total;
  const since = { value: 99 }, power = { value: 0 };
  const mat = new ShaderMaterial({
    uniforms: { ...U, uFlare: flare, uSince: since, uShower: power }, defines: { LAMPS: quality.lamps }, side: DoubleSide, transparent: true, depthWrite: false,
    blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
    vertexShader: `${GLSL_WORLD}
      attribute vec4 aSeed; attribute float aKind; uniform float uFlare, uSince, uShower;
      varying vec2 vQ; varying vec3 vW, vTint; varying float vKind, vAlpha, vGlow;
      const vec3 EMBER = vec3(${EMBER_AT.map((v) => v.toFixed(3)).join(', ')});
      void main() {
        vQ = position.xy; vKind = aKind; vAlpha = 1.0; vGlow = 0.0;
        vec3 at; float size = 0.0; bool faces = true; vec3 X = vec3(0.0), Y = vec3(0.0);
        if (aKind < 1.5) {
          float ang = aSeed.x * 6.2832, rad = mix(5.8, 16.5, sqrt(aSeed.y)), top = mix(24.0, 34.0, aSeed.z), speed = mix(1.0, 1.9, aSeed.w), fallen;
          if (aKind < 0.5) fallen = fract(uTime * speed / top + aSeed.z * 7.0) * top;
          else { // Shaken loose: a rush at first, then they catch the air.
            top = mix(19.0, 31.0, aSeed.z); float age = max(uSince - aSeed.w * aSeed.w * 3.0, 0.0);
            fallen = age * speed * 1.15 + 3.4 * (1.0 - exp(-age * 1.3)); vAlpha = step(0.001, age) * step(fallen, top) * step(fract(aSeed.x * 31.0), uShower); }
          at = vec3(sin(ang) * rad, top - fallen, cos(ang) * rad);
          at.xz += vec2(sin(uTime * 0.8 + aSeed.y * 40.0), cos(uTime * 0.67 + aSeed.x * 30.0)) * 0.9 + uWind.xy * uWind.z * fallen * 0.14;
          float a = uTime * (0.8 + aSeed.w * 1.7) + aSeed.x * 50.0, b = 0.7 * sin(uTime * 1.9 + aSeed.y * 50.0);
          X = vec3(cos(a), 0.0, sin(a)); Y = vec3(-sin(a) * cos(b), sin(b), cos(a) * cos(b));
          size = mix(0.13, 0.24, aSeed.w) * (1.0 + 0.55 * step(0.5, aKind)) * smoothstep(0.0, 1.2, fallen) * smoothstep(top, top - 0.6, fallen);
          faces = false;
          vTint = mix(vec3(0.95, 0.42, 0.06), vec3(0.98, 0.72, 0.14), aSeed.y); vGlow = step(0.5, aKind) * exp(-uSince * 0.22);
        } else if (aKind < 2.5) {
          float age = uSince - aSeed.w * 0.9, life = age / mix(2.4, 5.0, aSeed.z), ang = aSeed.x * 6.2832, rad = mix(2.6, 5.6, aSeed.y);
          at = vec3(sin(ang) * rad, 20.2 - age * mix(0.5, 1.5, aSeed.z) - age * age * 0.12, cos(ang) * rad);
          size = mix(0.35, 1.5, clamp(life, 0.0, 1.0));
          vAlpha = step(0.0, age) * max(0.0, 1.0 - life) * smoothstep(0.0, 0.08, life) * 0.42 * uShower;
          vTint = vec3(0.86, 0.62, 0.40);
        } else if (aKind < 3.5) {
          float t = uTime * mix(0.1, 0.26, aSeed.w) + aSeed.x * 20.0;
          at = EMBER + vec3(sin(t + aSeed.y * 9.0) * mix(1.0, 4.4, aSeed.z), (fract(aSeed.y * 3.0 + uTime * 0.02 * (0.5 + aSeed.w)) - 0.5) * 5.6, cos(t * 1.2 + aSeed.x * 9.0) * mix(0.6, 2.4, aSeed.z) + 1.0);
          size = mix(0.03, 0.065, aSeed.w);
          vAlpha = 0.35 + 0.65 * sin(uTime * (1.0 + aSeed.z * 2.0) + aSeed.x * 60.0);
          vTint = vec3(2.2, 1.1, 0.34) * max(vAlpha, 0.0) * uLampPower;
        } else if (aKind > 4.5) {
          at = vec3(sin(aSeed.x) * aSeed.y, aSeed.z, cos(aSeed.x) * aSeed.y); size = aSeed.w; faces = false;
          X = vec3(cos(aSeed.x), 0.0, -sin(aSeed.x)) / 0.62; Y = vec3(0.0, 1.0, 0.0);
          vTint = vec3(sin(uTime * 0.23 + aSeed.x * 40.0) * 2.1, sin(uTime * 2.6 + aSeed.x * 9.0) * 0.03, sign(cos(uTime * 0.23 + aSeed.x * 40.0)));
        } else { at = EMBER; size = 5.2; vTint = vec3(1.3, 0.56, 0.16) * (0.10 + 0.16 * uNight) * uLampPower * uFlare; }
        if (aKind > 2.5 && aKind < 4.5) vTint *= smoothstep(${EMBER_GLOW.phase.toFixed(3)}, ${(EMBER_GLOW.phase + 0.08).toFixed(3)}, uIgnite * 1.05);
        if (!faces) at += (X * position.x * 0.62 + Y * position.y) * size;
        vec4 w = modelMatrix * vec4(at, 1.0); vW = w.xyz;
        vec4 e = viewMatrix * w;
        if (faces) { if (aKind > 3.5) e.xyz *= 1.0 - 1.5 / length(e.xyz); e.xy += position.xy * size; }
        gl_Position = vAlpha > 0.0 ? projectionMatrix * e : vec4(2.0, 2.0, 2.0, 1.0);
      }`,
    fragmentShader: `${GLSL_WORLD}
      varying vec2 vQ; varying vec3 vW, vTint; varying float vKind, vAlpha, vGlow;
      void main() {
        if (vKind < 1.5) {
          if (abs(vQ.x) > (1.0 - vQ.y * vQ.y) * (0.82 - 0.2 * vQ.y)) discard;
          vec3 c = vTint * (uSunCol * 0.26 + uSkyMid * 0.42 + uSkyTop * 0.2) * (0.8 + 0.25 * vQ.y) * (1.0 - 0.35 * smoothstep(0.10, 0.02, abs(vQ.x)));
          // Fresh from the shaking they still carry the Ember's light.
          c += vTint * (lampLight(vW, vec3(0.0, 1.0, 0.0)) * 0.7 + vec3(1.0, 0.72, 0.4) * 0.75 * vGlow * uLampPower);
          gl_FragColor = vec4(air(c, vW, cameraPosition), 1.0);
          return;
        }
        if (vKind > 4.5) { // A beaver going about its evening, in silhouette.
          vec2 q = vQ - vec2(vTint.x, vTint.y - 0.22); q.x *= vTint.z;
          float body = length((q - vec2(-0.12, -0.75)) / vec2(0.44, 0.62)) - 1.0, head = length((q - vec2(0.05, 0.05)) / vec2(0.32, 0.29)) - 1.0, nose = length((q - vec2(0.30, -0.04)) / vec2(0.17, 0.14)) - 1.0, ear = min(length(q - vec2(-0.14, 0.32)), length(q - vec2(0.10, 0.35))) / 0.09 - 1.0;
          float a = smoothstep(0.10, -0.06, min(min(body, head), min(nose, ear))) * step(length(vQ), 0.97) * 0.82;
          gl_FragColor = vec4(vec3(0.20, 0.07, 0.02) * a, a); return;
        }
        float d = length(vQ), soft = max(0.0, 1.0 - d);
        if (vKind < 2.5) { float a = soft * soft * (3.0 - 2.0 * soft) * vAlpha; gl_FragColor = vec4(vTint * (uSunCol * 0.2 + uSkyMid * 0.4 + 0.25 * uLampPower) * a, a); return; }
        gl_FragColor = vec4(vTint * (vKind > 3.5 ? pow(soft, 2.6) : soft * soft * 1.4), 0.0);
      }`,
  });
  const mesh = new Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  mesh.name = 'drift';
  return { mesh, since, power };
}

// ---------------------------------------------------------------- rings of logs

const RAISED = tier === 'high' ? 16 : tier === 'mid' ? 12 : 8;
const LOG_LONG = 1.2, LOG_THICK = 0.21;
const LOG_BARK = ['#7d4b34', '#d8c9b4', '#8a7a4f', '#7c3b32', '#7a5a3d', '#a09688'].map((c) => hex(c)), LOG_FRESH = ['#e8b36c', '#f3d9a6', '#e6c98a', '#d98f62', '#edc37e', '#cdb79a'].map((c) => hex(c));

/** Where a raised log stands: rows climb from the floor of the bite, then fill the gaps, then start a second coat. */
function berth(band: number, slot: number): { foot: V3; head: V3; a: number; row: number; coat: number } {
  const row = band % 4, shift = Math.floor((band % 12) / 4), coat = Math.floor(band / 12), low = FLOOR + 0.03 + row * 1.23;
  let a = ((slot + shift / 3 + row * 0.5 + 0.12 * Math.sin(slot * 5.1 + band)) / SLOTS) * TAU;
  // The second coat leaves room for the Ember in front and the flume in the west.
  if (coat) { const u = (((a / TAU) % 1) + 1) % 1; a = u < 0.86 ? 0.44 + (u / 0.86) * 3.55 : -0.98 + ((u - 0.86) / 0.14) * 0.52; }
  const reach = (y: number) => waistAt(y) + LOG_THICK * 0.92 + coat * LOG_THICK * 2, at = (y: number): V3 => { const p = around(a, reach(y), y); return [p[0] + WAIST_X, y, p[2]]; };
  return { foot: at(low), head: at(low + LOG_LONG), a, row, coat };
}

function raisedLogs(flare: { value: number }) {
  const max = RAISED * SLOTS, rows = LOW ? 7 : 12, cols = LOW ? 6 : 9, unitLog = new Kit(2), white: V3 = [1, 1, 1], none: V3 = [0, 0, 0];
  const ring = (y: number, r: number) => Array.from({ length: cols + 1 }, (_, j) => { const g = -((j % cols) / cols) * TAU; return [Math.cos(g) * r, y, Math.sin(g) * r] as V3; });
  skin(unitLog, Array.from({ length: rows }, (_, i) => ring((i / (rows - 1)) * LOG_LONG, LOG_THICK)), { color: '#fff', kind: 'bark', vary: 0 }, () => none);
  skin(unitLog, [ring(LOG_LONG, LOG_THICK), ring(LOG_LONG + 0.03, LOG_THICK * 0.6), ring(LOG_LONG + 0.045, 0.004)], { color: '#fff', kind: 'wood', vary: 0 }, () => white);
  const geo = unitLog.build(), inst = (name: string, size: number) => { const a = new InstancedBufferAttribute(new Float32Array(max * size), size); geo.setAttribute(name, a); return a; };
  const bark = inst('aBark', 3), fresh = inst('aFresh', 3), mark = inst('aMark', 3), row = inst('aRow', 1), warm = inst('aWarm', 3);
  const cuts = new DataTexture(new Uint8Array(RINGS * max).fill(255), RINGS, max, RedFormat);
  cuts.magFilter = cuts.minFilter = LinearFilter; cuts.needsUpdate = true;
  const mat = litPaint(flare, 'logs', (s) => {
    s.uniforms.uCuts = { value: cuts };
    s.vertexShader = swap(s.vertexShader, 'varying vec4 vSurf;', 'varying vec4 vSurf; attribute vec3 aBark, aFresh, aMark; attribute float aRow; uniform sampler2D uCuts; varying vec4 vMark; varying float vRing; float cutAt(float t) { return texture2D(uCuts, vec2((clamp(t, 0.0, 1.0) * 31.0 + 0.5) / 32.0, aRow)).r; }');
    s.vertexShader = swap(s.vertexShader, '#include <begin_vertex>', `#include <begin_vertex>
      float along = position.y / ${LOG_LONG}, cut = cutAt(along), gone = max(step(0.5, color.r), smoothstep(0.985, 0.86, cut));
      transformed.xz *= cut * (1.0 - 0.07 * gone * abs(sin(atan(position.z, position.x) * 3.5 + along * 21.0)));
      objectNormal = normalize(vec3(objectNormal.x, objectNormal.y - (cutAt(along + 0.05) - cutAt(along - 0.05)) * ${(LOG_THICK / (LOG_LONG * 0.1)).toFixed(3)}, objectNormal.z));
      vColor.rgb = mix(aBark, aFresh, gone); vMark = vec4(aMark, gone); vRing = along;`);
    s.vertexShader = swap(s.vertexShader, 'vKind = aSurf.x;', 'vKind = gone > 0.5 ? 1.0 : 9.0;');
    s.fragmentShader = swap(s.fragmentShader, 'varying vec4 vSurf;', 'varying vec4 vSurf; varying vec4 vMark; varying float vRing;');
    // A painted ring near the top in its maker's colour, and a breath of the same in the bitten wood.
    s.fragmentShader = swap(s.fragmentShader, '+ paintGlow +', '+ paintGlow + vMark.rgb * (0.05 * vMark.a + 0.55 * smoothstep(0.05, 0.025, abs(vRing - 0.89))) * uLampPower * uFlare +');
  });
  const mesh = new InstancedMesh(geo, mat, max);
  mesh.count = 0; mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.name = 'raised logs';
  // One rope ring for each row, twice round.
  const loop = new Kit(3), turns = LOW ? 20 : 36;
  loop.tube(Array.from({ length: turns + 1 }, (_, i) => around((i / turns) * TAU, 1, 0.004 * Math.sin(i * 2.4))), 0.016, { color: ROPE, kind: 'cloth' }, 5, false);
  const loopGeo = loop.build(), ropeWarm = new InstancedBufferAttribute(new Float32Array(16 * 3).map((_, i) => [0.5, 0, 0][i % 3]!), 3);
  loopGeo.setAttribute('aWarm', ropeWarm);
  const ropes = new InstancedMesh(loopGeo, litPaint(flare, 'ropes'), 16);
  ropes.count = 0; ropes.frustumCulled = false; ropes.name = 'lashings';

  const set = (bands: Band[]): void => {
    const shown = bands.slice(-RAISED), first = bands.length - shown.length, colour = new Color(), up = new Vector3(0, 1, 0), dir = new Vector3(), q = new Quaternion(), m = new Matrix4(), one = new Vector3(1, 1, 1), rings = new Map<string, V3>();
    let n = 0;
    shown.forEach((band, b) => band.logs.slice(0, SLOTS).forEach((raised, i) => {
      // Older rings keep their berth; once the waist is full the newest take over the oldest places.
      const { foot, head, a, row: storey, coat } = berth((first + b) % 24, i);
      dir.set(...sub(head, foot)).normalize();
      m.compose(new Vector3(...foot), q.setFromUnitVectors(up, dir).multiply(new Quaternion().setFromAxisAngle(up, i * 2.4 + b)), one);
      mesh.setMatrixAt(n, m);
      const wood = raised.log.wood % LOG_BARK.length, mid: V3 = mix3(foot, head, 0.5), outward: V3 = [Math.sin(a), 0, Math.cos(a)];
      bark.setXYZ(n, ...LOG_BARK[wood]!); fresh.setXYZ(n, ...LOG_FRESH[wood]!);
      colour.setHSL((((raised.mark > 1 ? raised.mark / 360 : raised.mark) % 1) + 1) % 1, 0.8, 0.56); mark.setXYZ(n, colour.r, colour.g, colour.b);
      row.setX(n, (n + 0.5) / max);
      warm.setXYZ(n, emberReach(step(mid, outward, 0.25), outward), 0, 0);
      for (let k = 0; k < RINGS; k++) cuts.image.data![n * RINGS + k] = Math.round((clamp((raised.log.cut[k] ?? 100) / 100, 0.2, 1)) * 255);
      for (const t of [0.24, 0.77]) { const p = mix3(foot, head, t); rings.set(`${storey}.${coat}.${t}`, [WAIST_X, p[1], Math.hypot(p[0] - WAIST_X, p[2]) + LOG_THICK * 0.95]); }
      n++;
    }));
    mesh.count = n; mesh.instanceMatrix.needsUpdate = true; cuts.needsUpdate = true;
    for (const a of [bark, fresh, mark, row, warm]) a.needsUpdate = true;
    let k = 0;
    for (const [x, y, r] of [...rings.values()].slice(0, 16)) ropes.setMatrixAt(k++, m.makeScale(r, r, r).setPosition(x, y, 0));
    ropes.count = k; ropes.instanceMatrix.needsUpdate = true;
  };
  return { meshes: [mesh, ropes], set };
}

// ---------------------------------------------------------------- all together

const SUN: V3 = unit([0.36, 0.29, 0.885]);

export function buildTree(): Part & { setBands(bands: Band[]): void; shiver(strength: number): void } { return finish(buildTreeSteps()); }
export function* buildTreeSteps(): Generator<void, Part & { setBands(bands: Band[]): void; shiver(strength: number): void }> {
  const group = new Group(), flare = { value: 1 }, shake: Shake = { value: 0 }, kit = new Kit(21);
  group.name = 'the Almost';
  group.position.set(TREE.x, 0, TREE.z);
  const small: Glow[] = [], live: Glow[] = [], sprays: Spray[] = [];

  kit.add(ready('trunk', () => sculptTrunk(...TRUNK_CELLS)));
  propUp(kit);
  yield;
  balcony(kit, small, live, sprays);
  yield;
  homes(kit, small, live, sprays);
  yield;
  skirt(kit, sprays);
  yield;
  branches(kit);
  yield;
  hangings(kit, small, live, sprays);
  yield;
  post(kit, [EMBER_AT[0] - 0.05, HOOK - 0.06, 2.2], [EMBER_AT[0] + 0.05, HOOK + 0.1, 4.5], 0.2, 0.17, { color: OLD, kind: 'bark', moss: 0.2 });
  const solid = kit.build();
  yield* bakeLamps(solid, small);
  const wood = new Mesh(solid, litPaint(flare, 'tree'));
  wood.castShadow = wood.receiveShadow = true;

  const warm = (at: V3, out: V3): [number, number] => {
    const [some, phase] = smallLamps(small, at, out), ember = at[1] < 34 ? emberReach(at, out) : 0, sum = some + ember;
    return [sum * 1.5, sum > 0 ? (some * phase + ember * EMBER_GLOW.phase) / sum : 0];
  };
  const crown = canopy((yield* crownGeometrySteps(MASSES.map(([x, y, z, r, squash, tone]) => ({ c: [x, y, z], r, squash, ...TONES[tone], mixed: tone === 'gold' ? 0.4 : 0.14, other: tone === 'gold' ? TONES.green : TONES.gold })), {
    size: LOW ? 1.9 : tier === 'mid' ? 1.6 : 1.25, density: tier === 'high' ? 2.7 : tier === 'mid' ? 2 : 1.15, detail: LOW ? 5 : 9, seed: 8, sun: SUN, warm, extra: sprays,
  })), 'broad', undefined, 0.22, shake);

  const ember = new Mesh(emberGeometry(), makePaint({ gobo: 0 })), glass = (ember.material as MeshLambertMaterial).userData.flash as { value: number };
  ember.position.set(EMBER_AT[0], HOOK, EMBER_AT[2]);
  ember.castShadow = true;
  const floating = drift(flare), logs = raisedLogs(flare);
  group.add(wood, crown, ember, ...logs.meshes, floating.mesh);

  const lamp = (g: Glow): Lamp => ({ x: TREE.x + g.p[0], y: g.p[1], z: TREE.z + g.p[2], radius: g.reach, color: [LAMP[0] * g.power, LAMP[1] * g.power, LAMP[2] * g.power], phase: g.phase });
  const emberLamp = lamp({ ...EMBER_GLOW, reach: 11 }), calm = [...emberLamp.color] as [number, number, number];

  let age = 99, force = 0;
  return {
    group,
    lamps: [emberLamp, ...live.map(lamp)],
    unmirrored: [floating.mesh],
    decks: [{ kind: 'disc', x: TREE.x, y: FLOOR, z: TREE.z, r: 5.2, hole: 2.8 }],
    solids: solids(),
    tick(dt, time) {
      age += dt; floating.since.value += dt;
      const fade = force * Math.exp(-age * 0.85);
      shake.value = force * 0.16 * Math.exp(-age * 1.5);
      flare.value = 1 + 0.035 * Math.sin(time * 1.7) * Math.sin(time * 2.9) + fade * 1.5;
      glass.value = fade * 5;
      for (const k of [0, 1, 2] as const) emberLamp.color[k] = calm[k] * flare.value;
      ember.rotation.set(0.035 * Math.sin(time * 0.9) + fade * 0.16 * Math.sin(time * 3.1), 0.3 + 0.12 * Math.sin(time * 0.31), 0.03 * Math.sin(time * 0.73 + 1) + fade * 0.2 * Math.sin(time * 2.7));
    },
    setBands: logs.set,
    shiver(strength) {
      const s = clamp(strength);
      // A small knock never cuts a big one short.
      if (s < force * Math.exp(-age * 0.85)) return;
      force = s; age = 0;
      if (s > 0.25 || floating.since.value > 14) { floating.since.value = 0; floating.power.value = s; }
    },
  };
}

function solids(): Solid[] {
  const round = (p: V3, r: number, y0: number, y1: number): Solid => ({ x: TREE.x + p[0], z: TREE.z + p[2], y0, y1, r });
  const list = [
    round([0, 0, 0], 6.35, -1, 2.6), round([0, 0, 0], 5.7, 2.6, FLOOR - 0.6),
    round([WAIST_X, 0, 0], 3.2, FLOOR - 0.6, 14.4), round([WAIST_X, 0, 0], 2.5, 14.4, 17.5), round([lean(22), 0, 0], 4.9, 18.6, 34),
    round(around(0.73, 8.9, 0), 1.5, -1, 2.1),
    ...PROPS.map(([a, r, , , thick]) => round(step(around(a, r, 0), [1, 0, 0], WAIST_X), thick, FLOOR - 0.6, 17)),
  ];
  for (const root of ROOTS) {
    const line = rootLine(root);
    for (let i = 1; i < line.length; i++) for (const t of [0, 0.5]) {
      const a = line[i - 1]!, b = line[i]!, p = mix3(a.p, b.p, t), r = a.r + (b.r - a.r) * t;
      // Under an arched root there is room to walk.
      if (p[1] + r > 0.35) list.push(round(p, r * 0.92, p[1] - r > 1.2 ? p[1] - r : -1, p[1] + r));
    }
  }
  return list;
}
