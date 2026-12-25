// Where everything in Nearly stands. Metres. x is east, y is up, z is south, so the tree is ahead of you at -z.
// Pure numbers: the browser builds from this, the server checks spots against it.
import { rng } from './noise.ts';
import { POND } from './pond.ts';
import { FAR_PLACES, GREENS, SLINGS } from './far-places.ts';
import { bankAt, inWilds, reserved, roadDistance, WAYS, wildHeight, wildWater, zoneAt } from './wilds.ts';
import type { ValleyTree } from './wilds.ts';

export type P3 = [number, number, number];
const TAU = Math.PI * 2;
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const ease = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

/** The Almost: chewed nearly through between `biteLow` and `biteHigh`, 44 m tall. */
export const TREE = { x: 2.2, z: -23, height: 44, flare: 8, waist: 2.3, biteLow: 12.6, biteHigh: 20, crownLow: 24, crown: 17 } as const;
/** Trunk radius at a height, before roots and tooth marks. */
export function trunkRadius(y: number): number {
  if (y < 5) return mix(TREE.flare, 5.6, ease(0, 5, y));
  if (y < TREE.biteLow) return mix(5.6, 5.1, (y - 5) / (TREE.biteLow - 5));
  if (y < TREE.biteHigh) { const t = (y - TREE.biteLow) / (TREE.biteHigh - TREE.biteLow); return mix(TREE.waist, 5.0, Math.pow(Math.abs(t - 0.46) * 1.96, 1.7)); }
  return mix(4.9, 2.6, ease(TREE.biteHigh, 34, y));
}

/** The dam: a curved wall of logs behind the town, with a lake at its top. Angle 0 is due north, positive is east. */
export const DAM = { x: 0, z: 6, foot: 39.4, inner: 41, outer: 44.6, crest: 14.2, lake: 13.4, west: -1.62, east: 1.62 } as const;
export const damPoint = (angle: number, radius: number, y = 0): P3 => [DAM.x + Math.sin(angle) * radius, y, DAM.z - Math.cos(angle) * radius];
export const LAKE = { level: DAM.lake, floor: 9 } as const;

/** The bell hangs off the end of the boom, over the far stump. */
export const BELL = { x: 0, lip: POND.water + 6, z: -8.2, radius: 0.56, rope: 13.0 } as const;
/** A springy plank out of the bite. The bell hangs from its end and beavers jump off it. */
export const BOOM = { from: [2.2, 18.0, -16.6] as P3, to: [0, 18.0, -6.0] as P3, width: 1.1 } as const;
export const EMBER = { x: TREE.x + 0.4, y: 16.3, z: TREE.z + 3.7, radius: 0.95 } as const;

/** The gatehouse on the crest where every ride begins. */
export const GATE = { x: -1.7, y: 14.9, z: -38.4, yaw: 0 } as const;

export interface RidePoint { at: P3; dir: P3 }
const COIL = 7.8, TURNS = 1.75;

function rideLine(): P3[] {
  const pts: P3[] = [], { x, z } = TREE;
  for (let i = 0; i <= 14; i++) { const t = i / 14; pts.push([GATE.x, mix(GATE.y, 13.55, ease(0, 1, t)), mix(GATE.z, z + 3.6, t)]); }
  // Burst out of the bite and swing left onto the coil.
  const start: P3 = [GATE.x, 13.5, z + 3.6], join: P3 = [x, 12.85, z + COIL];
  for (let i = 1; i < 8; i++) {
    const t = i / 8, u = 1 - t, c: P3 = [GATE.x, 13.2, z + COIL];
    pts.push([u * u * start[0] + 2 * u * t * c[0] + t * t * join[0], u * u * start[1] + 2 * u * t * c[1] + t * t * join[1], u * u * start[2] + 2 * u * t * c[2] + t * t * join[2]]);
  }
  const n = 84;
  for (let i = 0; i <= n; i++) {
    const t = i / n, a = t * TURNS * TAU, r = COIL + Math.sin(t * Math.PI * 3) * 0.35;
    pts.push([x + Math.sin(a) * r, mix(12.85, 6.7, Math.pow(t, 0.96)) + Math.sin(t * Math.PI * 5) * 0.16, z + Math.cos(a) * r]);
  }
  // Off the coil on the west side, heading south, then a ski-jump.
  const off = pts[pts.length - 1]!;
  for (let i = 1; i <= 14; i++) {
    const t = i / 14, u = 1 - t, p1: P3 = [off[0], 6.1, off[2] + 4.5], p2: P3 = [-3.4, 5.15, -15.2], p3: P3 = [RIDE_LIP[0], RIDE_LIP[1], RIDE_LIP[2]];
    pts.push([0, 1, 2].map((k) => u ** 3 * off[k]! + 3 * u * u * t * p1[k]! + 3 * u * t * t * p2[k]! + t ** 3 * p3[k]!) as P3);
  }
  return pts;
}
export const RIDE_LIP: P3 = [-2.7, 6.3, -12.4];
/** Where the ride drops you: beside the near stump. */
export const RIDE_SPLASH: P3 = [1.15, POND.water, 5.4];
export const RIDE_AIR = 1.7;

const line = rideLine();
const reach: number[] = [0];
for (let i = 1; i < line.length; i++) reach.push(reach[i - 1]! + Math.hypot(line[i]![0] - line[i - 1]![0], line[i]![1] - line[i - 1]![1], line[i]![2] - line[i - 1]![2]));
export const RIDE_LENGTH = reach[reach.length - 1]!;
/** The flume, sampled at an even distance. `s` in metres from the gate. */
export function rideAt(s: number): RidePoint {
  const d = Math.min(RIDE_LENGTH - 0.001, Math.max(0, s));
  let lo = 0, hi = reach.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (reach[m]! <= d) lo = m; else hi = m; }
  const t = (d - reach[lo]!) / (reach[hi]! - reach[lo]!), a = line[lo]!, b = line[hi]!, p = line[Math.max(0, lo - 1)]!, q = line[Math.min(line.length - 1, hi + 1)]!;
  const d0 = [b[0] - p[0], b[1] - p[1], b[2] - p[2]], d1 = [q[0] - a[0], q[1] - a[1], q[2] - a[2]];
  const v = [0, 1, 2].map((k) => mix(d0[k]!, d1[k]!, t)), l = Math.hypot(v[0]!, v[1]!, v[2]!) || 1;
  return { at: [0, 1, 2].map((k) => mix(a[k]!, b[k]!, t)) as P3, dir: [v[0]! / l, v[1]! / l, v[2]! / l] };
}
/** Metres along the ride where the tunnel ends and the whole town opens up. */
export const RIDE_BURST = GATE.z * -1 + TREE.z + 5.6;

/** The stair up the inside of the dam, east side, from the square to the crest. */
export const STAIR = { from: 1.3, to: 0.42, width: 2.2, radius: 38.2 } as const;
export const stairPoint = (t: number): P3 => damPoint(mix(STAIR.from, STAIR.to, t), mix(STAIR.radius, 40.2, ease(0.86, 1, t)), mix(0, DAM.crest, t));

/** Water leaves the pond here and winds out of town. */
export const CREEK: [number, number][] = [[3.9, 2.4], [6.4, 5.6], [9.6, 11], [9.2, 18], [4.6, 25], [-0.6, 32], [-2.2, 40], [1.8, 50], [8, 62], [6, 90]];
export const CREEK_LEVEL = -0.55;
const BENDS: [number, number][] = CREEK.flatMap((b, i) => {
  const a = CREEK[i - 1] ?? b, c = CREEK[i + 1], d = CREEK[i + 2] ?? c;
  if (!c || !d) return [b];
  return [0, 0.2, 0.4, 0.6, 0.8].map((t) => [0, 1].map((k) => 0.5 * (2 * b[k]! + (c[k]! - a[k]!) * t + (2 * a[k]! - 5 * b[k]! + 4 * c[k]! - d[k]!) * t * t + (3 * b[k]! - a[k]! - 3 * c[k]! + d[k]!) * t ** 3)) as [number, number]);
});
export function creekDistance(x: number, z: number): number {
  let best = Infinity;
  for (let i = 1; i < BENDS.length; i++) {
    const [ax, az] = BENDS[i - 1]!, [bx, bz] = BENDS[i]!;
    if (Math.min(az, bz) - z > best || z - Math.max(az, bz) > best || Math.min(ax, bx) - x > best || x - Math.max(ax, bx) > best) continue;
    const dx = bx - ax, dz = bz - az, t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
    best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t));
  }
  return best;
}

/** Fixed places. `yaw` faces the way the front looks; 0 looks south. */
export const PLACES = {
  workshop: { x: -20, z: -1.5, yaw: Math.PI * 0.42, w: 11, d: 8 },
  fire: { x: -12.2, z: 4.2, r: 1.1 },
  sign: { x: 5.7, z: 8.6, yaw: 0.35 },
  perch: { x: -6.8, z: 9.4 },
  steward: { x: -14.6, z: 9.8, yaw: Math.PI * 0.65 },
  wishTree: { x: 12.8, z: -6.6 },
  westElder: { x: -27.5, z: 17, height: 21 },
  eastElder: { x: 29, z: 15.5, height: 19 },
  nook: { angle: -0.72, y: 0.5 },
  dock: { angle: -0.46 },
  footbridge: { x: 9.5, z: 15.5, yaw: 0.05 },
} as const;
/** Three falls down the face of the dam. The west one hides the nook. */
export const FALLS: { angle: number; width: number }[] = [{ angle: -0.72, width: 3.4 }, { angle: 0.33, width: 2.2 }, { angle: 1.02, width: 2.8 }];
/** Where the leaf boats wait, on the lake side of the crest. */
export const dockPoint = (): P3 => damPoint(PLACES.dock.angle, DAM.outer + 1.6, DAM.crest);

/** Open spots: a leak, a hook, a bare post. Each one asks for something. `size` is how big a Thing may grow there. */
export interface Spot { id: string; at: P3; yaw: number; size: number; asks: string; hangs?: boolean }
export const SPOTS: Spot[] = [
  { id: 'fire-side', at: [-9.3, 0, 7.4], yaw: 2.4, size: 1.6, asks: 'something to sit by the fire' },
  { id: 'signpost', at: [6.9, 0, 12.4], yaw: 0.5, size: 1.4, asks: 'something to greet whoever lands' },
  { id: 'creek-stone', at: [12.2, 0, 9.4], yaw: -0.9, size: 1.8, asks: 'something the creek could turn' },
  { id: 'footbridge-end', at: [6.6, 0, 17.4], yaw: 0.6, size: 2, asks: 'something to guard the bridge' },
  { id: 'root-hollow', at: [10.6, 0, -13.6], yaw: 0.6, size: 1.6, asks: 'someone to live in this hollow' },
  { id: 'big-root', at: [-7.2, 0, -14.8], yaw: -0.5, size: 2, asks: 'something that grows on roots' },
  { id: 'workshop-yard', at: [-15.2, 0, -8.6], yaw: 0.9, size: 2.4, asks: 'something half finished' },
  { id: 'wish-branch', at: [12.8, 3.3, -5.0], yaw: 0.4, size: 0.9, asks: 'something to hang from the wish tree', hangs: true },
  { id: 'west-lawn', at: [-19.5, 0, 14.5], yaw: 1.4, size: 3, asks: 'something big enough to climb' },
  { id: 'east-lawn', at: [20.5, 0, 6.0], yaw: -1.3, size: 3, asks: 'a game for two' },
  { id: 'meadow', at: [-5.5, 0, 24], yaw: 0, size: 3, asks: 'something you can hear from far away' },
  { id: 'willow-bank', at: [14, 0, 24.5], yaw: -0.6, size: 2.2, asks: 'a quiet place to look at the water' },
  { id: 'crest-rail', at: damPoint(0.2, 42.8, DAM.crest), yaw: 0.2, size: 1.4, asks: 'something that likes the wind' },
  { id: 'bite-shelf', at: [5.4, TREE.biteLow, -20.6], yaw: 0.8, size: 1.1, asks: 'something to keep the Ember company' },
];

export const POND_BED = -1.9;
/** Lie of the land, town and far valley together. Dam, tree and buildings stand on top of this. */
export function groundHeight(x: number, z: number): number {
  const r = Math.hypot(x - DAM.x, z - DAM.z), far = ease(64, 104, r) * ease(6, 44, z);
  return far <= 0 ? townHeight(x, z) : far >= 1 ? wildHeight(x, z) : mix(townHeight(x, z), wildHeight(x, z), far);
}
function townHeight(x: number, z: number): number {
  const dx = x - DAM.x, dz = z - DAM.z, r = Math.hypot(dx, dz), a = Math.atan2(dx, -dz);
  const soft = (Math.sin(x * 0.21 + 1.3) * Math.cos(z * 0.17) + Math.sin(x * 0.09 - z * 0.13)) * 0.16;
  let y = soft * ease(8, 16, Math.hypot(x / 0.8, z)) * (1 - ease(30, 38, r) * 0.5);
  const north = 1 - ease(1.38, 1.62, Math.abs(a));
  // Behind the wall is the bed of the lake.
  y = mix(y, LAKE.floor + 2.4 - 3.4 * ease(44, 60, r), north * ease(41.5, 43.5, r));
  // Either side of town the hills climb to meet the ends of the dam, then fall away to a valley in the south.
  const side = ease(1.3, 1.62, Math.abs(a)) * (1 - ease(1.95, 2.55, Math.abs(a)));
  const roll = 1 + 0.22 * Math.sin(x * 0.07 + 2) * Math.cos(z * 0.06);
  y += side * ease(34, 58, r) * 15.5 * roll;
  const south = ease(1.9, 2.6, Math.abs(a));
  y += south * ease(40, 75, r) * (5.5 * ease(8, 34, Math.abs(x - 3)) * roll - 1.4);
  const c = creekDistance(x, z);
  y = mix(CREEK_LEVEL - 0.85, y, ease(0.7, 3.4, c));
  if (c > 3.4) y = Math.max(y, mix(-0.35, -9, ease(42, 50, r)));
  // The pond stands in its own dish, deep enough to dive into from the boom.
  const p = Math.hypot(x / (POND.b + 1.4), z / (POND.a + 1.4));
  if (p < 0.86) return mix(POND_BED, -0.1, ease(0.5, 0.86, p));
  return p < 1.25 ? mix(-0.1, y, ease(0.98, 1.25, p)) : y;
}
/** Places a beaver may appear at without walking there: the gate, the quiet stair, and the dock when a boat comes home. */
export const SHORTCUTS: P3[] = [[GATE.x, GATE.y, GATE.z], [-2.6, 0, 12.4], damPoint(PLACES.dock.angle, 42.8, DAM.crest)];
/** Beavers may roam inside this without leaving town. */
export function inTown(x: number, z: number): boolean {
  const [jx, , jz] = damPoint(PLACES.dock.angle, 50);
  return Math.hypot(x - DAM.x, z - DAM.z) < 45 || (z > 0 && Math.hypot(x - 2, z - 34) < 26) || Math.hypot(x - jx, z - jz) < 7;
}
/** Town and the far valley: everywhere a beaver may go on foot. */
export const inWorld = (x: number, z: number): boolean => inTown(x, z) || inWilds(x, z);
/** The town's own wood thins out into the meadow. Seen from high above it must not end like a carpet. */
export function* outskirts(seed = 8904): Generator<ValleyTree> {
  const rand = rng(seed);
  for (let z0 = -58; z0 < 112; z0 += 6) for (let x0 = -198; x0 < 198; x0 += 6) {
    const x = x0 + rand() * 4.8, z = z0 + rand() * 4.8, luck = rand(), kind = rand(), grown = rand(), tint = rand(), yaw = rand() * Math.PI * 2;
    if (Math.max(Math.abs(x), Math.abs(z)) < 97.5 || luck > 0.62 * (1 - ease(96, 192, Math.hypot(x, z - 6))) + 0.04) continue;
    // North of the dam is the lake.
    if (Math.abs(Math.atan2(x - DAM.x, DAM.z - z)) < 1.7 || creekDistance(x, z) < 5 || roadDistance(x, z) < 5.3 || bankAt(x, z) < 3) continue;
    if (GREENS.some(([a, b]) => Math.hypot(x - a, z - b) < 46) || reserved(x, z, 4) || SLINGS.some((s) => [s.from, s.to].some(([a, b]) => Math.hypot(x - a, z - b) < 6))) continue;
    const y = groundHeight(x, z), zone = zoneAt(x, z);
    if (!zone || y > 60 || y < -2 || wildWater(x, z, y) !== null || Math.hypot(groundHeight(x + 1, z) - y, groundHeight(x, z + 1) - y) > 0.8) continue;
    const species = kind < 0.58 ? 'pine' : 'oak', size = 0.68 + grown * 0.62;
    yield { x, z, y, size, zone, species, tint, yaw, solid: { x, z, r: size * (species === 'oak' ? 0.52 : 0.34), y0: y - 1, y1: y + 6 * size } };
  }
}

// ---- the Makers' Road ----------------------------------------------------------------------------------------------

/** Along the way from the south gate into the valley stand stumps, left and right in turn. What comes from the project's files stands on
 *  the left, as many as there are. What people make in the world stands on the right, and those places are spots like any other. */
export const STUMP = { tall: 0.46, first: 20, every: 7.5, aside: 3.5, people: 24 } as const;
export interface Stump { x: number; z: number; yaw: number; left: boolean }
export function* stumps(): Generator<Stump> {
  const road = WAYS[0]!, dry = (x: number, z: number): boolean => ([[0, 0], [1.4, 0], [-1.4, 0], [0, 1.4], [0, -1.4]] as const).every(([a, b]) => { const y = groundHeight(x + a, z + b); return y > CREEK_LEVEL + 0.1 && wildWater(x + a, z + b, y) === null; });
  let walked = 0, next: number = STUMP.first, left = true;
  for (let i = 1; i < road.length; i++) {
    const x0 = road[i - 1]![0], z0 = road[i - 1]![1], x1 = road[i]![0], z1 = road[i]![1], long = Math.hypot(x1 - x0, z1 - z0), ux = (x1 - x0) / long, uz = (z1 - z0) / long;
    for (; next < walked + long; next += STUMP.every / 2) {
      const t = next - walked, s = left ? 1 : -1, x = x0 + ux * t + uz * STUMP.aside * s, z = z0 + uz * t - ux * STUMP.aside * s;
      const taken = FAR_PLACES.some((p) => p.id !== 'south-gate' && Math.hypot(x - p.x, z - p.z) < p.r + 2) || SLINGS.some((q) => [q.from, q.to].some(([a, b]) => Math.hypot(x - a, z - b) < 5));
      if (dry(x, z) && !taken) yield { x, z, yaw: Math.atan2(-uz * s, ux * s), left };
      left = !left;
    }
    walked += long;
  }
}
/** Is this one of the places on the road? */
export const onRoad = (spot: string): boolean => spot.startsWith('road-');
for (const s of stumps()) {
  const n = SPOTS.filter((q) => onRoad(q.id)).length;
  if (n >= STUMP.people) break;
  if (!s.left) SPOTS.push({ id: `road-${n + 1}`, at: [Math.round(s.x * 100) / 100, Math.round((groundHeight(s.x, s.z) + STUMP.tall) * 100) / 100, Math.round(s.z * 100) / 100], yaw: Math.round(s.yaw * 100) / 100, size: 2.2, asks: 'anything you like' });
}
