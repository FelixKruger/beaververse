// The far valley: everything outside town, as pure numbers. The browser grows its land from this, the server and the tests stand on it.
// Metres. x is east, y is up, z is south. Town sits at the top of the map around (0, 0); the river leaves it and runs south to the Drop.
import { GREENS, LOTS } from './far-places.ts';
import { clamp, fbm, lerp, noise3, smoothstep as ease } from './noise.ts';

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
  constructor(rough: readonly (readonly LinePoint[])[], reach: number) {
    this.reach = reach;
    this.lines = rough.map((l) => bend(l));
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
    let best: Near | null = null;
    for (const [n, i] of this.cells.get(Math.floor(x / 24) * 4096 + Math.floor(z / 24)) ?? []) {
      const l = this.lines[n]!, a = l[i - 1]!, b = l[i]!, dx = b[0] - a[0], dz = b[1] - a[1], t = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1e-6));
      const d = Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t);
      if (d <= this.reach && (!best || d < best.d)) best = { d, y: lerp(a[2], b[2], t), w: lerp(a[3], b[3], t), t: i - 1 + t, line: n };
    }
    return best;
  }
}

/** Running water. The first is the river itself, which is the town's creek grown up. */
export const RIVERS: readonly (readonly LinePoint[])[] = [
  [[8, 62, -0.55, 2.4], [6, 90, -0.7, 3], [-14, 118, -0.95, 3.8], [-20, 150, -1.25, 4.6], [2, 184, -1.6, 5], [30, 214, -2, 5.6], [27, 250, -2.6, 6], [-2, 282, -3.4, 6.4], [-14, 308, -4.6, 6.4], [-8, 334, -8.6, 6]],
  // Out through the hole in the Old Dam and on to the Drop.
  [[10, 404, -9, 5], [20, 432, -9.6, 5], [16, 462, -13.6, 6], [-8, 500, -14.6, 7], [-20, 545, -15.4, 8.5], [2, 590, -16.2, 11], [2, 630, -17, 16], [2, 660, -17.4, 22]],
  // Red Creek steps down out of Redleaf.
  [[304, 150, 27, 2.6], [268, 172, 26, 3], [240, 190, 20, 3], [204, 206, 19, 3.4], [170, 212, 12.6, 3.4], [132, 224, 11.6, 3.6], [98, 224, 3, 3.8], [66, 222, -1.2, 4], [34, 218, -2, 4.4]],
  // The slow way out of Sogwood.
  [[-150, 250, -1.55, 4], [-112, 268, -1.7, 3.6], [-76, 270, -2.1, 3.4], [-40, 284, -3, 3.6], [-6, 292, -3.8, 4]],
];
const water = new Lines(RIVERS, 40);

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
  [[-2, 56, _, 1.9], [-10, 84, _, 1.9], [-34, 112, _, 2], [-42, 146, _, 2], [-22, 176, _, 2.1], [-6, 206, _, 2], [-20, 240, _, 2], [-44, 272, _, 1.9], [-62, 306, 1, 1.9], [-78, 344, 8, 1.8], [-88, 378, 14, 1.8], [-84, 396, 15, 2]],
  // East bank of Lodge Lane, back to the crossroads bridge.
  [[14, 70, _, 1.7], [24, 100, _, 1.8], [18, 138, _, 1.8], [26, 172, _, 1.8], [-6, 206, _, 1.8]],
  // Into Sogwood.
  [[-22, 176, _, 1.9], [-66, 186, _, 1.8], [-108, 204, _, 1.7], [-150, 214, -0.7, 1.6], [-196, 226, -0.7, 1.6], [-236, 214, -0.7, 1.5], [-268, 240, -0.7, 1.5]],
  // Up through Redleaf by its steps.
  [[26, 172, _, 1.9], [72, 176, _, 1.9], [112, 178, 6, 1.8], [146, 170, 12, 1.8], [182, 164, 17, 1.7], [210, 146, 22, 1.7], [246, 142, 27, 1.7], [272, 172, 31, 1.7], [266, 214, 33, 1.7], [232, 244, 33, 1.7]],
  // From the west end of the Old Dam up Whitetooth, twice round.
  [[-84, 396, 15, 1.9], [-112, 412, 15, 1.8], [-138, 446, 19, 1.7], [-134, 494, 27, 1.7], [-154, 540, 36, 1.7], [-202, 566, 45, 1.6], [-250, 548, 54, 1.6], [-268, 500, 63, 1.6], [-240, 462, 72, 1.5], [-200, 462, 80, 1.5], [-180, 494, 88, 1.5], [-194, 522, 97, 1.5], [-220, 520, 106, 1.5], [-218, 504, 112, 1.5]],
  // From the east end of the Old Dam to the Windy Steps.
  [[76, 396, 15, 1.9], [104, 412, 12, 1.8], [136, 440, 7, 1.8], [170, 470, 4, 1.8], [206, 500, 4, 1.8], [222, 546, 4, 1.7], [190, 584, 2, 1.7]],
  // Along the lower river to the Drop.
  [[-84, 396, 15, 1.8], [-96, 428, 8, 1.8], [-84, 462, -2, 1.8], [-58, 496, -10, 1.8], [-52, 540, -12.6, 1.8], [-38, 592, -13.4, 1.8], [-34, 640, -13.6, 2.2]],
];
const ways = new Lines(WAYS, 16);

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
  const r = water.near(x, z), inBowl = ld < OLD_LAKE.r;
  if (r && !inBowl) {
    const bank = r.y + 0.75 + Math.max(0, r.d - r.w - 2) * (r.line === 2 ? 0.9 : 0.16);
    if (y > bank) y = lerp(bank, y, ease(r.w + 3, r.line === 2 ? 22 : 38, r.d));
    else if (r.line !== 3) y = lerp(Math.max(y, r.y + 0.55), y, ease(r.w + 2, r.w + 14, r.d));
    y = lerp(r.y - 1.35, y, ease(r.w * 0.55, r.w + 2.2, r.d));
  }
  // Worn ways are the one place where the climb is always kind to short legs.
  const p = ways.near(x, z);
  if (p && !Number.isNaN(p.y) && (!r || r.d > r.w + 2)) y = lerp(p.y, y, ease(p.w + 0.8, p.w + 7.5, p.d));

  // Building land is level: each plot has its own floor, each green a softer one.
  for (let i = 0; i < GREENS.length; i++) {
    const [gx, gz] = GREENS[i]!, gd = Math.hypot(x - gx, z - gz);
    if (gd > 56) continue;
    y = lerp(GREEN_FLOOR[i]! + bump * 0.5, y, ease(18, 50, gd));
    for (const l of LOTS) if (l.green === i) { const d = Math.hypot(x - l.x, z - l.z); if (d < 19) y = lerp(GREEN_FLOOR[i]! + 0.25, y, ease(11.8, 18.5, d)); }
  }

  // The valley's walls. Nobody climbs those.
  const wall = ease(278, 336, ax + (fbm(z * 0.012 + (x > 0 ? 40 : 0), 2.5, 6, 3) - 0.5) * 105);
  y += wall * (0.35 + 0.65 * wall) * (70 + roll * 70 + bump * 14);
  // And its end: the river runs out over nothing at all.
  return lerp(y, WORLD.below, ease(WORLD.drop, WORLD.drop + 5, z + (fbm(x * 0.02, 7.5, 2, 3) - 0.5) * 60 * ease(24, 70, ax)));
}

/** Water standing or running outside town, or null. `full` is whether the Old Lake has been filled. */
export function wildWater(x: number, z: number, ground: number, full = false): number | null {
  const lake = full ? OLD_LAKE.full : OLD_LAKE.puddle;
  if (Math.hypot((x - OLD_LAKE.x) * 0.86, z - OLD_LAKE.z) < OLD_LAKE.r * 1.3 && z < 440 && ground < lake - 0.1) return lake;
  const r = water.near(x, z);
  if (r && r.d < r.w + 2.4 && ground < r.y - 0.08) return r.y;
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
