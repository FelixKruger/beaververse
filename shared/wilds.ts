// The far valley: everything outside town, as pure numbers. The browser grows its land from this, the server and the tests stand on it.
// Metres. x is east, y is up, z is south. Town sits at the top of the map around (0, 0); the river leaves it and runs south to the Drop.
import { FAR_PLACES, GREENS, LOTS, SLINGS } from './far-places.ts';
import { clamp, fbm, lerp, noise3, rng, smoothstep as ease } from './noise.ts';

/** Everything a beaver can reach outside town fits in this box. */
export const WORLD = { west: -340, east: 340, north: -70, south: 690, drop: 652, below: -96 } as const;

/** Each part of the valley keeps its own colour, weather, tune and folk. `x`, `z`, `r` is where it is most itself. */
export const ZONES = [
  { id: 'longgrass', x: 0, z: 168, r: 118 },
  { id: 'sogwood', x: -205, z: 232, r: 118 },
  { id: 'redleaf', x: 212, z: 214, r: 122 },
  { id: 'olddam', x: 0, z: 392, r: 104 },
  { id: 'whitetooth', x: -212, z: 510, r: 156 },
  { id: 'windysteps', x: 214, z: 500, r: 142 },
  { id: 'drop', x: 0, z: 610, r: 96 },
] as const;
export type ZoneId = (typeof ZONES)[number]['id'];

/** How much of each zone is in the air here, adding up to 1. Town itself is none of them. */
export function zonesAt(x: number, z: number): Record<ZoneId, number> {
  const out = {} as Record<ZoneId, number>;
  let sum = 0;
  const wx = x + (noise3(x * 0.02, z * 0.02, 5) - 0.5) * 36, wz = z + (noise3(x * 0.02, z * 0.02, 9) - 0.5) * 36;
  for (const q of ZONES) { const d = Math.hypot(wx - q.x, wz - q.z) / q.r, w = Math.exp(-d * d * 2.6); out[q.id] = w; sum += w; }
  for (const q of ZONES) out[q.id] /= sum;
  return out;
}
/** The one zone a beaver would say they are in, or null in town. */
export function zoneAt(x: number, z: number): ZoneId | null {
  if (Math.hypot(x, z - 6) < 66) return null;
  const w = zonesAt(x, z);
  return ZONES.reduce((a, b) => (w[b.id] > w[a.id] ? b : a)).id;
}

// ---- lines on the map: water and worn ways -------------------------------------------------------------------------

/** x, z, height, half-width. */
export type LinePoint = readonly [x: number, z: number, y: number, w: number];
export interface Near { d: number; y: number; w: number; t: number; line: number }

/** Smooth a rough line into short straight pieces. */
function bend(points: readonly LinePoint[], cuts = 7): LinePoint[] {
  const out: LinePoint[] = [];
  for (let i = 0; i + 1 < points.length; i++) {
    const a = points[Math.max(0, i - 1)]!, b = points[i]!, c = points[i + 1]!, d = points[Math.min(points.length - 1, i + 2)]!;
    for (let j = 0; j < cuts; j++) {
      const t = j / cuts, s = (k: 0 | 1) => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t ** 3);
      out.push([s(0), s(1), lerp(b[2], c[2], t), lerp(b[3], c[3], t)]);
    }
  }
  out.push(points[points.length - 1]!);
  return out;
}

/** Many lines, with a coarse grid over them so that one question looks at a handful of pieces. */
class Lines {
  readonly lines: LinePoint[][];
  private readonly cells = new Map<number, [line: number, i: number][]>();
  private readonly reach: number;
  constructor(rough: readonly (readonly LinePoint[])[], reach: number, cuts = 7) {
    this.reach = reach;
    this.lines = rough.map((l) => bend(l, cuts));
    this.lines.forEach((l, n) => {
      for (let i = 1; i < l.length; i++) {
        const a = l[i - 1]!, b = l[i]!;
        for (let cx = Math.floor((Math.min(a[0], b[0]) - reach) / 24); cx <= Math.floor((Math.max(a[0], b[0]) + reach) / 24); cx++)
          for (let cz = Math.floor((Math.min(a[1], b[1]) - reach) / 24); cz <= Math.floor((Math.max(a[1], b[1]) + reach) / 24); cz++) {
            const k = cx * 4096 + cz, list = this.cells.get(k);
            if (list) list.push([n, i]); else this.cells.set(k, [[n, i]]);
          }
      }
    });
  }
  near(x: number, z: number): Near | null {
    const links = this.cells.get(Math.floor(x / 24) * 4096 + Math.floor(z / 24));
    if (!links) return null;
    let best = this.reach ** 2, line = -1, index = 0, at = 0;
    for (const [n, i] of links) {
      const l = this.lines[n]!, a = l[i - 1]!, b = l[i]!, dx = b[0] - a[0], dz = b[1] - a[1], t = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1e-6));
      const d = (x - a[0] - dx*t)**2 + (z - a[1] - dz*t)**2;
      if (d < best || (line < 0 && d === best)) { best = d; line = n; index = i; at = t; }
    }
    if (line < 0) return null;
    const a = this.lines[line][index-1], b = this.lines[line][index];
    return { d: Math.sqrt(best), y: lerp(a[2], b[2], at), w: lerp(a[3], b[3], at), t: index - 1 + at, line };
  }
}

/** Running water. The first is the river itself, which is the town's creek grown up. */
export const RIVERS: readonly (readonly LinePoint[])[] = [
  [[8, 62, -0.55, 2.4], [6, 90, -0.7, 3], [-14, 118, -0.95, 3.8], [-20, 150, -1.25, 4.6], [2, 184, -1.6, 5], [30, 214, -2, 5.6], [27, 250, -2.6, 6], [-2, 282, -3.4, 6.4], [-14, 308, -4.6, 6.4], [-8, 334, -8.6, 6], [-4, 355, -10.6, 4.4]],
  // Out through the hole in the Old Dam and on to the Drop.
  [[1, 375, -10.6, 3], [10, 404, -10.8, 5], [20, 432, -11, 5], [16, 462, -13.6, 6], [-8, 500, -14.6, 7], [-20, 545, -15.4, 8.5], [2, 590, -16.2, 11], [2, 630, -17, 16], [2, 652, -17.4, 20]],
  // Red Creek steps down out of Redleaf.
  [[304, 150, 27, 2.6], [268, 172, 26, 3], [240, 190, 20, 3], [204, 206, 19, 3.4], [170, 212, 12.6, 3.4], [132, 224, 11.6, 3.6], [98, 224, 3, 3.8], [66, 222, -1.2, 4], [34, 218, -2, 4.4]],
  // The slow way out of Sogwood.
  [[-150, 250, -1.55, 4], [-112, 272, -1.7, 3.6], [-76, 281, -2.1, 3.4], [-40, 284, -3, 3.6], [-6, 292, -3.8, 4]],
];
const water = new Lines(RIVERS, 40, 16);
/** Most of the fall of Red Creek is in three short runs over ledges. Both the bed and the surface use these points. */
export const RUNS: readonly (readonly LinePoint[])[] = water.lines;
water.lines[2] = water.lines[2].map(([x,z,y,w],i) => {
  const j = Math.floor(i/16), a = RIVERS[2][j], b = RIVERS[2][j+1];
  if (!b || a[2]-b[2] < 5) return [x,z,y,w];
  const t = (i%16)/16;
  return [x,z,lerp(a[2],b[2],.10*t+.90*ease(.44,.56,t)),w];
});

/** The lake behind the Old Dam: a big dry bowl with a puddle in it, until somebody mends the hole. Even mended it is only filled part of the way, because the town now stands in the rest of it. */
export const OLD_LAKE = { x: -4, z: 366, r: 58, puddle: -10.6, full: -3.2, bed: -11.6 } as const;
/** The Old Dam itself: a curved wall far bigger than ours, broken near the middle. */
export const OLD_DAM = { x: -4, z: 330, radius: 104, from: -0.86, to: 0.86, thick: 11, crest: 15, foot: -11, gap: [0.13, 0.34] } as const;
/** A point on the Old Dam. Angle 0 is its middle, positive is east. */
export const oldDamPoint = (a: number, r: number = OLD_DAM.radius, y: number = OLD_DAM.crest): [number, number, number] => [OLD_DAM.x + Math.sin(a) * r, y, OLD_DAM.z + Math.cos(a) * r];

/** Worn ways. A height of NaN means "lie on the land"; a number cuts or banks the land to meet it. */
const _ = Number.NaN;
export const WAYS: readonly (readonly LinePoint[])[] = [
  // The long road: town gate, Lodge Lane, the crossroads, down the west bank to the Old Dam.
  [[-2, 56, _, 1.9], [-10, 84, _, 1.9], [-34, 112, _, 2], [-42, 146, _, 2], [-22, 176, _, 2.1], [-6, 206, _, 2], [-20, 240, .8, 2], [-44, 272, -1.3, 1.9], [-62, 306, 1, 1.9], [-78, 344, 8, 1.8], [-88, 378, 14, 1.8], [-84, 396, 15, 2]],
  // East bank of Lodge Lane, back to the crossroads bridge.
  [[14, 70, _, 1.7], [24, 100, _, 1.8], [18, 138, _, 1.8], [26, 172, .8, 1.8], [-6, 206, .6, 1.8]],
  // Into Sogwood.
  [[-22, 176, _, 1.9], [-66, 186, _, 1.8], [-108, 204, -.4, 1.7], [-150, 214, -0.7, 1.6], [-196, 226, -0.7, 1.6], [-236, 214, -0.7, 1.5], [-268, 240, -0.7, 1.5]],
  // Up through Redleaf by its steps.
  [[26, 172, _, 1.9], [72, 176, .6, 1.9], [112, 178, 6, 1.8], [146, 170, 12, 1.8], [182, 164, 17, 1.7], [210, 146, 22, 1.7], [246, 142, 27, 1.7], [272, 172, 24.8, 1.7], [266, 214, 33, 1.7], [232, 244, 33, 1.7]],
  // From the west end of the Old Dam up Whitetooth, twice round.
  [[-84, 396, 15, 1.9], [-112, 412, 15, 1.8], [-138, 446, 19, 1.7], [-134, 494, 27, 1.7], [-154, 540, 36, 1.7], [-202, 566, 45, 1.6], [-250, 548, 54, 1.6], [-268, 500, 63, 1.6], [-240, 462, 72, 1.5], [-200, 462, 80, 1.5], [-180, 494, 88, 1.5], [-194, 522, 97, 1.5], [-220, 520, 106, 1.5], [-218, 504, 112, 1.5]],
  // From the east end of the Old Dam to the Windy Steps.
  [[76, 396, 15, 1.9], [104, 412, 12, 1.8], [136, 440, 7, 1.8], [170, 470, 4, 1.8], [206, 500, 4, 1.8], [222, 534, 4, 1.7], [224, 560, 4, 1.7], [213, 587, 3, 1.7], [188, 590, 2, 1.7]],
  // Along the lower river to the Drop.
  [[-84, 396, 15, 1.8], [-96, 428, 8, 1.8], [-84, 462, -2, 1.8], [-58, 496, -10, 1.8], [-52, 540, -12.6, 1.8], [-38, 592, -13.4, 1.8], [-34, 640, -13.6, 2.2]],
];
const ways = new Lines(WAYS, 16);
export const TRAILS: readonly (readonly LinePoint[])[] = ways.lines;
export function roadDistance(x: number, z: number): number { return ways.near(x,z)?.d ?? Infinity; }

/** Flat-topped pillars in the Windy Steps, each a landing for the next: x, z, radius, height of the top. */
export const STEPS: readonly (readonly [number, number, number, number])[] = [
  [168, 432, 13, 15], [206, 446, 12, 24], [244, 468, 14, 34], [262, 510, 13, 45], [246, 552, 15, 57], [204, 566, 11, 40], [164, 538, 14, 28], [152, 494, 9, 18], [286, 448, 10, 27], [214, 612, 12, 20],
];

/** The peak you can see from town. */
export const PEAK = { x: -214, z: 508, height: 118, r: 158 } as const;

/** How high each green lies. */
const GREEN_FLOOR = [1.6, 1.7, 0.6, 1.4] as const;

// ---- the land ------------------------------------------------------------------------------------------------------

/** The land outside town. `plan.ts` joins this to the town's own ground, so ask `groundHeight` there unless you know you are far out. */
export function wildHeight(x: number, z: number): number {
  const w = zonesAt(x, z), ax = Math.abs(x);
  const roll = fbm(x * 0.011, z * 0.011, 3, 4) - 0.5, bump = fbm(x * 0.045, z * 0.045, 8, 3) - 0.5;
  // The whole valley leans south, with a long step down below the Old Dam.
  let y = 1.6 - 1.4 * ease(120, 330, z) - 13 * ease(424, 500, z) * (1 - ease(120, 190, ax)) - 2 * ease(520, 640, z);
  y += roll * 9 * (0.35 + 0.65 * ease(20, 90, ax)) + bump * 1.8;

  // Sogwood lies as low as its own water: hummocks, pools and nothing dry for long.
  y = lerp(y, -1.15 + bump * 4.6 + roll * 1.2, ease(0.3, 0.72, w.sogwood));
  // Redleaf climbs in broad steps with short steep faces.
  const red = ease(0.18, 0.7, w.redleaf);
  if (red > 0) {
    const climb = 34 * ease(70, 262, x + roll * 60) + roll * 10, tall = 7, n = climb / tall, f = n - Math.floor(n);
    y = lerp(y, (Math.floor(n) + ease(0.62, 0.94, f)) * tall + bump * 1.1, red);
  }
  // Windy Steps: soft downs, and tall stone pillars left standing in them.
  const windy = ease(0.25, 0.7, w.windysteps);
  y = lerp(y, 3 + roll * 8 + bump, windy);
  for (const [sx, sz, r, top] of STEPS) {
    const d = Math.hypot(x - sx, z - sz) + bump * 5;
    if (d < r + 9) y = Math.max(y, lerp(lerp(top, y, ease(r - 0.5, r + 8.5, d) ** 0.45), top, 1 - ease(r - 1.5, r, d)));
  }
  // Whitetooth: ridges running down from one leaning tip.
  const pd = Math.hypot(x - PEAK.x, z - PEAK.z), pa = Math.atan2(x - PEAK.x, z - PEAK.z);
  if (pd < PEAK.r) {
    const k = 1 - pd / PEAK.r, ridge = Math.abs(((pa * 5 + roll * 9) / Math.PI + 40) % 2 - 1);
    const cone = PEAK.height * Math.pow(k, 1.55) * (0.86 + 0.26 * ridge * ease(0, 0.4, pd / PEAK.r)) + bump * 5 * k;
    y = Math.max(y, lerp(y, cone, ease(0, 0.16, k)));
  }
  // The bowl of the old lake, and the shoulders that the Old Dam leans on.
  const ld = Math.hypot((x - OLD_LAKE.x) * 0.86, z - OLD_LAKE.z) + roll * 26 * (1 - ease(384, 410, z));
  y = lerp(y, OLD_LAKE.bed + 3.4 * ease(6, OLD_LAKE.r * 0.8, ld) + bump * 2.4, 1 - ease(OLD_LAKE.r * 0.62, OLD_LAKE.r * 1.24, ld));
  const arm = ease(66, 92, ax) * (1 - ease(118, 170, ax)) * (1 - ease(18, 46, Math.abs(z - 396)));
  y = lerp(y, 15.5 + bump, arm);

  // Water cuts in. A wide soft valley first, then the bed.
  const r = water.near(x, z);
  if (r) {
    const bank = r.y + 0.75 + Math.max(0, r.d - r.w - 2) * (r.line === 2 ? 0.9 : 0.16);
    if (y > bank) y = lerp(bank, y, ease(r.w + 3, r.line === 2 ? 22 : 38, r.d));
    else if (r.line !== 3 && ld > OLD_LAKE.r) y = lerp(Math.max(y, r.y + 0.55), y, ease(r.w + 2, r.w + 14, r.d));
    y = lerp(r.y - 1.35, y, ease(r.w * 0.55, r.w + 2.2, r.d));
  }

  // Building land is level: each plot has its own floor, each green a softer one.
  let building = 0;
  for (let i = 0; i < GREENS.length; i++) {
    const [gx, gz] = GREENS[i]!, gd = Math.hypot(x - gx, z - gz);
    if (gd > 56) continue;
    y = lerp(GREEN_FLOOR[i]! + bump * 0.5, y, ease(18, 50, gd));
    for (const l of LOTS) if (l.green === i) { const d = Math.hypot(x - l.x, z - l.z); if (d < 19) {
      const open = ease(11.8,18.5,d);
      building = Math.max(building,1-open);
      y = lerp(GREEN_FLOOR[i]!+.25,y,open);
    } }
  }

  // The valley's walls. Nobody climbs those.
  const wall = ease(278, 336, ax + (fbm(z * 0.012 + (x > 0 ? 40 : 0), 2.5, 6, 3) - 0.5) * 105);
  y += wall * (0.35 + 0.65 * wall) * (70 + roll * 70 + bump * 14);
  // Cut a clean throat through the wall and leave no dry gaps where a green slopes down to the stream.
  if (r && r.d < r.w+2.2) y = Math.min(y, r.y-1.35 + 2.35*ease(r.w*.55,r.w+2.2,r.d));
  // Cut through escarpments too. At the fords the road dips gently below water.
  const p = ways.near(x,z);
  if (p && Number.isFinite(p.y)) {
    let grade = p.y;
    if (p.line === 1) grade = lerp(-3.1,grade,ease(1,18,Math.hypot(x-9,z-191)));
    if (p.line === 0) grade = lerp(-3.85,grade,ease(1,15,Math.hypot(x+50,z-281)));
    y = lerp(grade,y,Math.max(building,ease(p.w+1,p.w+8,p.d)));
  }
  // And its end: the river runs out over nothing at all.
  if (z < 600) return y;
  const lip = brink(x);
  return lerp(y, WORLD.below, ease(lip, lip+4, z));
}

/** The river has bitten a horseshoe into the rim. From either shoulder you see it fall. */
export function brink(x: number): number {
  return WORLD.drop-24*(1-ease(5,20,Math.abs(x-2)))+Math.sin(x*.81)*.8
    - (fbm(x*.02,7.5,2,3)-.5)*60*ease(24,70,Math.abs(x));
}

export function lakeLevel(fill: number): number { return lerp(OLD_LAKE.puddle, OLD_LAKE.full, clamp(fill)); }

/** The north end runs up the inlet, the south end stops at the dam. Also used by the water shader. */
export function inLake(x: number, z: number): boolean {
  const dz = z - OLD_LAKE.z;
  return z < OLD_DAM.z + OLD_DAM.radius && Math.hypot((x - OLD_LAKE.x)*.86, dz < 0 ? dz*.78 : dz) < OLD_LAKE.r*1.3;
}

/** Water standing or running outside town. A fractional fill lets the shore move without steps. */
export function wildWater(x: number, z: number, ground: number, full: boolean | number = false): number | null {
  const lake = inLake(x,z) ? lakeLevel(Number(full)) : -Infinity;
  const r = water.near(x, z);
  // Past the edge of the world there is nothing for a river to lie on.
  if (r && (z < 600 || z <= brink(x) + 2.5) && r.d < r.w + 2.4 && ground < r.y - 0.08) return Math.max(r.y,lake);
  if (ground < lake - 0.1) return lake;
  if (ground < SOG && Math.hypot(x + 205, z - 232) < 128) return SOG;
  return null;
}
/** The level of every pool in Sogwood. */
export const SOG = -1.5;

/** How worn the ground is here, 0 to 1, for paths. */
export function wornAt(x: number, z: number): number { const p = ways.near(x, z); return p ? 1 - ease(p.w * 0.7, p.w + 1.1, p.d) : 0; }
/** How close running water is: metres from its edge, or Infinity. */
export function bankAt(x: number, z: number): number { const r = water.near(x, z); return r ? r.d - r.w : Infinity; }

/** Where beavers may go outside town. */
export function inWilds(x: number, z: number): boolean {
  return z > 40 && z < WORLD.drop + 26 && Math.abs(x) < 322 && Math.hypot(x, z - 6) > 40;
}

/** Everyone on the mountain has the same northern lights on the same UTC nights. */
export function auroraAt(x: number, z: number, now: number): number {
  return Math.floor(now / 86400000) % 3 === 0 ? ease(360,450,z) * ease(80,160,-x) : 0;
}

export type Species = 'oak' | 'maple' | 'pine' | 'snag' | 'birch';
export interface ValleyTree {
  x: number; z: number; y: number; size: number; yaw: number; species: Species; zone: ZoneId;
  tint: number; solid: { x: number; z: number; y0: number; y1: number; r: number };
}

// Keep the two sites clear even on builds whose place list predates them.
const clearings = [...FAR_PLACES, { id:'shell-bank', x:40, z:206, r:7 }, { id:'giant-carving', x:-226, z:494, r:5 }];
export function reserved(x: number, z: number, margin = 0): boolean {
  return clearings.some(p => (x-p.x)**2 + (z-p.z)**2 < (p.r+margin)**2);
}

/** Stream the same groves to the renderer and to anyone who needs their trunks. No player state. */
export function* forest(seed = 8903): Generator<ValleyTree> {
  const random = rng(seed);
  for (let z0 = 110; z0 < 636; z0 += 5) for (let x0 = -315; x0 < 315; x0 += 5) {
    const x = x0 + random()*3.8, z = z0 + random()*3.8;
    if (roadDistance(x,z) < 5.3 || bankAt(x,z) < 2 || inLake(x,z)) continue;
    if (GREENS.some(([a,b]) => Math.hypot(x-a,z-b) < 46)) continue;
    if (reserved(x,z,4)) continue;
    if (SLINGS.some(s => [s.from,s.to].some(([a,b]) => Math.hypot(x-a,z-b) < 6))) continue;
    const zone = zoneAt(x,z)!;
    const grove = noise3(x*.028,z*.028,seed) + random()*.24;
    const threshold = { longgrass:.77, sogwood:.45, redleaf:.46, olddam:.81, whitetooth:.57, windysteps:.81, drop:.88 };
    if (grove < threshold[zone]) continue;
    const y = wildHeight(x,z);
    if (y>54 || y < -16 || (zone === 'whitetooth' && y>38)) continue;
    if (Math.hypot(wildHeight(x+1,z)-y,wildHeight(x,z+1)-y) > .72) continue;
    const submerged = wildWater(x,z,y) !== null;
    if (submerged && zone !== 'sogwood') continue;
    const species = zone === 'whitetooth' || zone === 'windysteps' ? 'pine' :
      zone === 'sogwood' && (submerged || random()<.27) ? 'snag' :
      zone === 'redleaf' ? (random()<.78 ? 'maple' : 'birch') : 'oak';
    const size = (.61+random()*.75) * (zone === 'whitetooth' ? .63 : zone === 'sogwood' ? 1.25 : 1);
    const r = size * (species === 'snag' ? .63 : species === 'oak' ? .52 : .34);
    yield { x,z,y,size,zone,species,tint: random(),yaw:random()*Math.PI*2, solid:{ x,z,r,y0:y-1,y1:y+6*size } };
  }
  // The town's own wood thins out into the meadow. Seen from high above it must not end like a carpet.
  const edge = rng(seed + 1);
  for (let z0 = -58; z0 < 112; z0 += 6) for (let x0 = -198; x0 < 198; x0 += 6) {
    const x = x0 + edge()*4.8, z = z0 + edge()*4.8, luck = edge(), kind = edge(), grown = edge(), tint = edge(), yaw = edge()*Math.PI*2, far = Math.hypot(x, z - 6);
    if (Math.max(Math.abs(x), Math.abs(z)) < 97.5 || luck > .62*(1 - ease(96, 192, far)) + .04 || roadDistance(x,z) < 5.3 || bankAt(x,z) < 3) continue;
    if (GREENS.some(([a,b]) => Math.hypot(x-a,z-b) < 46) || reserved(x,z,4) || SLINGS.some(s => [s.from,s.to].some(([a,b]) => Math.hypot(x-a,z-b) < 6))) continue;
    const y = wildHeight(x,z), zone = zoneAt(x,z);
    if (!zone || y > 60 || y < -2 || wildWater(x,z,y) !== null || Math.hypot(wildHeight(x+1,z)-y,wildHeight(x,z+1)-y) > .8) continue;
    const species = kind < .58 ? 'pine' : 'oak', size = .68 + grown*.62;
    yield { x,z,y,size,zone,species,tint,yaw, solid:{ x,z,r:size*(species === 'oak' ? .52 : .34),y0:y-1,y1:y+6*size } };
  }
}

// ---- for feet ------------------------------------------------------------------------------------------------------

/** The worn ways as short straight pieces, and the piece nearest to a place, for walkers, sliders and whoever has to be brought back to a road. */
export const ROADS: readonly (readonly LinePoint[])[] = ways.lines;
export const roadAt = (x: number, z: number): Near | null => ways.near(x, z);
/** Which way and how fast running water carries a swimmer here, in metres a second. Fast where it falls, slow beside the banks, nothing in still water. */
export function currentAt(x: number, z: number): [number, number] | null {
  const r = water.near(x, z);
  if (!r || r.d > r.w + 1.5) return null;
  const l = water.lines[r.line]!, i = Math.min(l.length - 2, Math.floor(r.t)), a = l[i]!, b = l[i + 1]!, dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz) || 1;
  const v = Math.min(5.5, 0.9 + (18 * Math.max(0, a[2] - b[2])) / len) * (1 - 0.6 * ease(r.w * 0.3, r.w + 1.5, r.d));
  return [(dx / len) * v, (dz / len) * v];
}
