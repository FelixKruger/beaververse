// Things that anybody can move and that stay where they were left: a sofa, a fish in a bowl, a guest who has to go up through a roof.
// A thing is one small record. While it flies, slides or floats it carries its whole way with it, worked out once by the room, so nothing is sent
// while it moves and everybody sees the same. The browser asks the same functions where a slap would send it, and draws that as a row of dots.
import { clamp, lerp } from './noise.ts';
import { groundHeight } from './plan.ts';
import type { P3 } from './plan.ts';
import { nearestRoad } from './rescue.ts';
import { slopeOf, stuffAt, wildAt } from './slope.ts';
import { waterAt } from './valley.ts';
import { currentAt, ROADS } from './wilds.ts';
import type { Walk } from './walk.ts';

export type PropKind = 'sofa' | 'bowl' | 'oar' | 'guest' | 'clay' | 'torch' | 'log' | 'table' | 'bees' | 'rope' | 'hat' | 'thing';
/** What goes wrong when you carry it. */
export type Trouble = 'slops' | 'burns' | 'melts' | 'race';
/** One moment on a way: milliseconds since it began, and where. */
export type Mark = [ms: number, x: number, y: number, z: number];

export interface PropRule {
  kind: PropKind;
  home: P3; yaw: number;
  /** How near you must be to touch it, in metres from its middle. */
  reach: number;
  /** In beavers. */
  weight: number;
  /** How it goes along with you. `pace` is metres a second, or nothing when it does not slow you down. `two`: with somebody at the other end. */
  carry?: { how: 'arms' | 'push' | 'mouth' | 'follow'; pace?: number; two?: number };
  /** What a tail does to it: metres a second along and up, for the softest and the hardest slap. */
  slap?: { least: readonly [number, number]; most: readonly [number, number]; /** The same arc, but it takes its time: 4 is twice as slow. */ light?: number };
  trouble?: Trouble;
  /** Goes back by itself this long after anybody touched it last. Nothing means that it stays for good. */
  backMs?: number;
  /** Metres from home it may be left at. Further out it goes back after ten minutes alone. */
  range?: number;
  /** How many can sit on it. */
  seats?: number;
  /** Made for one beaver and gone when they put it down for good. */
  own?: true;
}

export type PropState =
  | { s: 'rest'; at: P3; yaw: number; since: number }
  | { s: 'held'; by: string; two?: string; at: P3; yaw: number; since: number }
  | { s: 'go'; how: 'fly' | 'slide' | 'float' | 'sling' | 'ride' | 'back'; t0: number; way: Mark[]; yaw: number; by: string; since: number };

/** Somebody who had a paw in it. `room`: they did it in a friends' room, and only that room may read their name. */
export interface Helper { id: string; name: string; room?: string }
export interface Prop {
  id: string;
  rule: PropRule;
  now: PropState;
  /** Water in the bowl, or how well the flame burns, 0 to 1. */
  level: number;
  /** Behind a door, and nobody can touch it. */
  inside?: true;
  riders: string[];
  /** Names of everybody who moved it, the newest last. */
  helped: Helper[];
  touched: number;
  by?: string;
}

/** What crosses the wire. */
export interface PropView { id: string; kind: PropKind; now: PropState; level: number; inside?: true; riders: string[]; helped: string[]; gone?: true }

export const AT_HOME = (rule: PropRule, now: number): PropState => ({ s: 'rest', at: [...rule.home], yaw: rule.yaw, since: now });
export const freshProp = (id: string, rule: PropRule, now: number): Prop => ({ id, rule, now: AT_HOME(rule, now), level: 1, riders: [], helped: [], touched: now });
export const viewOf = (p: Prop): PropView => ({ id: p.id, kind: p.rule.kind, now: p.now, level: Math.round(p.level * 100) / 100, ...(p.inside ? { inside: true as const } : {}), riders: p.riders, helped: p.helped.map((h) => h.name) });

// ---------------------------------------------------------------- where it is

export const wayLength = (way: readonly Mark[]): number => way[way.length - 1]?.[0] ?? 0;
/** Where a way has it after so many milliseconds. */
export function wayAt(way: readonly Mark[], ms: number): P3 {
  let i = 1;
  while (i < way.length - 1 && way[i]![0] < ms) i++;
  const a = way[i - 1]!, b = way[i] ?? a, t = clamp((ms - a[0]) / Math.max(1, b[0] - a[0]));
  return [lerp(a[1], b[1], t), lerp(a[2], b[2], t), lerp(a[3], b[3], t)];
}
/** Where it is now. A held thing is wherever its beaver was when somebody last heard, unless `holder` says better. */
export function propAt(now: PropState, ms: number, holder?: (id: string) => { at: P3; yaw: number } | null): P3 {
  if (now.s === 'rest') return now.at;
  if (now.s === 'go') return wayAt(now.way, ms - now.t0);
  const a = holder?.(now.by), b = now.two ? holder?.(now.two) : null;
  if (a && b) return [(a.at[0] + b.at[0]) / 2, Math.max(a.at[1], b.at[1]), (a.at[2] + b.at[2]) / 2];
  return a ? a.at : now.at;
}
/** The middle of a pushed thing, in front of whoever pushes. */
export const PUSH = 1.45;
export const ahead = (at: P3, yaw: number, metres = PUSH): P3 => [at[0] + Math.sin(yaw) * metres, at[1], at[2] + Math.cos(yaw) * metres];
/** Two beavers further apart than this have let go of it. */
export const ARMS = 5.2;

// ---------------------------------------------------------------- how it moves by itself

export interface Under { floor(x: number, z: number, y: number): number; water(x: number, z: number): number | null; push?(x: number, z: number, y: number): [number, number] }
export const under = (walk: Walk): Under => ({ floor: (x, z, y) => walk.floor(x, z, y, 0.5).y, water: waterAt, push: (x, z, y) => walk.slide(x, z, y, 0.45, 0.8) });
export const BARE: Under = { floor: groundHeight, water: waterAt };

export interface Goal { at: P3; r: number }
const G = 12, STEP = 1 / 40, round = (v: number) => Math.round(v * 100) / 100;
export const POWER = { least: 0.12, most: 1 } as const;
/** While you wait with your tail up at something, the strength goes up and down by itself. Let go when the dots are where you want them. */
export const SWING = 1700;
export const swing = (ms: number): number => { const u = ((ms + 60) % SWING) / SWING; return POWER.least + (POWER.most - POWER.least) * (u < 0.5 ? u * 2 : 2 - u * 2); };

/** The speed a slap gives. A goal close to where it would have come down anyway pulls it in: aiming should feel fair. */
export function slapSpeed(rule: PropRule, from: P3, yaw: number, power: number, goal?: Goal | null): P3 {
  const s = rule.slap ?? { least: [2, 2], most: [4, 4] }, light = rule.slap?.light ?? 1, k = clamp(power), slow = 1 / Math.sqrt(light), along = lerp(s.least[0], s.most[0], k) * slow, up = lerp(s.least[1], s.most[1], k) * slow, g = G / light;
  let v: P3 = [Math.sin(yaw) * along, up, Math.cos(yaw) * along];
  if (!goal) return v;
  const rise = goal.at[1] - from[1], under = up * up - 2 * g * rise;
  if (under <= 0) return v;
  const t = (up + Math.sqrt(under)) / g, x = from[0] + v[0] * t, z = from[2] + v[2] * t;
  if (Math.hypot(x - goal.at[0], z - goal.at[2]) < goal.r * 1.5) v = [(goal.at[0] - from[0]) / t, up, (goal.at[2] - from[2]) / t];
  return v;
}

/** Through the air, one or two bumps, down a slope if it lands on one, and still. `inside` when it went through the goal. */
export function flight(from: P3, speed: P3, at: Under, light = 1, goal?: Goal | null, slippery = false): { way: Mark[]; inside: boolean; wet: boolean } {
  const way: Mark[] = [[0, ...from]], g = G / light, p: P3 = [...from], v: P3 = [...speed];
  let t = 0, next = 0.1, bumps = 0, ground = speed[1] <= 0.01, still = 0;
  const mark = () => way.push([Math.round(t * 1000), round(p[0]), round(p[1]), round(p[2])]);
  while (t < 14) {
    t += STEP;
    if (!ground) {
      const x = p[0] + v[0] * STEP, z = p[2] + v[2] * STEP, y = p[1] + v[1] * STEP - 0.5 * g * STEP * STEP;
      v[1] -= g * STEP;
      if (goal && v[1] < 0 && Math.hypot(x - goal.at[0], z - goal.at[2]) < goal.r && Math.abs(y - goal.at[1]) < 0.7) { p[0] = goal.at[0]; p[1] = goal.at[1]; p[2] = goal.at[2]; mark(); return { way, inside: true, wet: false }; }
      const floor = at.floor(x, z, Math.max(y, p[1])), water = at.water(x, z), wall = floor > Math.max(y, p[1]) + 0.35;
      if (wall) { v[0] *= -0.3; v[2] *= -0.3; continue; }
      const [sx, sz] = at.push?.(x, z, y) ?? [x, z];
      if (Math.abs(sx - x) + Math.abs(sz - z) > 0.03) { v[0] *= -0.35; v[2] *= -0.35; }
      p[0] = sx; p[2] = sz; p[1] = y;
      if (water !== null && y < water - 0.1 && floor < water - 0.4) { p[1] = water; mark(); return { way, inside: false, wet: true }; }
      if (y <= floor && v[1] < 0) {
        p[1] = floor;
        if (-v[1] > 2.4 && bumps < 2) { bumps++; v[1] *= -0.3; v[0] *= 0.55; v[2] *= 0.55; } else { ground = true; v[1] = 0; }
        mark(); next = t + 0.1; continue;
      }
    } else {
      // On the ground it goes on for a bit, and further where it is steep or snowy.
      const wild = wildAt(p[0], p[2]), land = wild ? slopeOf((x, z) => groundHeight(x, z), p[0], p[2]) : { s: 0, x: 0, z: 0 }, deck = at.floor(p[0], p[2], p[1] + 0.2) > groundHeight(p[0], p[2]) + 0.05;
      const s = deck ? 0 : land.s, snow = wild && !deck ? stuffAt(p[0], p[2], s).snow : 0, rub = slippery ? 0.42 : lerp(0.62, 0.4, snow), len = Math.sqrt(1 + s * s), fall = (G * s) / len, hold = (G * rub) / len;
      v[0] -= land.x * fall * STEP * (deck ? 0 : 1); v[2] -= land.z * fall * STEP * (deck ? 0 : 1);
      const speedNow = Math.hypot(v[0], v[2]), slow = Math.max(0, speedNow - hold * STEP), k = Math.min(slow, 9) / (speedNow || 1);
      v[0] *= k; v[2] *= k;
      if (slow < 0.12) { still += STEP; if (still > 0.1) break; } else still = 0;
      const x = p[0] + v[0] * STEP, z = p[2] + v[2] * STEP, [sx, sz] = at.push?.(x, z, p[1]) ?? [x, z];
      if (Math.abs(sx - x) + Math.abs(sz - z) > 0.03) { v[0] *= -0.2; v[2] *= -0.2; }
      const floor = at.floor(sx, sz, p[1] + 0.2), water = at.water(sx, sz);
      if (floor > p[1] + 0.5) { v[0] = v[2] = 0; continue; }
      if (floor < p[1] - 0.6) { ground = false; p[0] = sx; p[2] = sz; continue; }
      p[0] = sx; p[2] = sz; p[1] = floor;
      if (water !== null && floor < water - 0.5) { p[1] = water; mark(); return { way, inside: false, wet: true }; }
    }
    if (t >= next) { next += ground ? 0.2 : 0.1; mark(); }
  }
  mark();
  return { way, inside: false, wet: false };
}
/** Put down where it cannot stay, it slides until it can. */
export const settle = (at: P3, on: Under, slippery = false): { way: Mark[]; inside: boolean; wet: boolean } => flight([at[0], on.floor(at[0], at[2], at[1] + 0.6), at[2]], [0, 0, 0], on, 1, null, slippery);
export const moved = (way: readonly Mark[]): number => { const a = way[0]!, b = way[way.length - 1]!; return Math.hypot(a[1] - b[1], a[2] - b[2], a[3] - b[3]); };

/** Little hops, straight back to where it belongs. */
export function hops(from: P3, to: P3, on: Under, seconds = 0): Mark[] {
  const far = Math.hypot(to[0] - from[0], to[2] - from[2]), n = Math.max(1, Math.round(far / 1.6)), each = (seconds || Math.min(6, 0.5 + far * 0.22)) / n, way: Mark[] = [[0, ...from]];
  for (let i = 0; i < n; i++) for (const u of [0.25, 0.5, 0.75, 1]) {
    const k = (i + u) / n, x = lerp(from[0], to[0], k), z = lerp(from[2], to[2], k), y = k >= 1 ? to[1] : Math.max(on.floor(x, z, lerp(from[1], to[1], k) + 1), lerp(from[1], to[1], k) * (far < 14 ? 1 : 0) - 50 * (far < 14 ? 0 : 1));
    way.push([Math.round((i + u) * each * 1000), round(x), round(y + Math.sin(Math.PI * u) * 0.55), round(z)]);
  }
  return way;
}
/** High through the air in one go: slings, and a roof letting its guests out. */
export function arc(from: P3, to: P3, high: number, seconds: number): Mark[] {
  return Array.from({ length: 25 }, (_, i): Mark => { const u = i / 24; return [Math.round(u * seconds * 1000), round(lerp(from[0], to[0], u)), round(lerp(from[1], to[1], u) + 4 * high * u * (1 - u)), round(lerp(from[2], to[2], u))]; });
}

/** Down Whitetooth on the sofa: the whole winding road, faster and faster, with a hop wherever it bends or drops. */
export function sofaRide(from: P3): Mark[] {
  const road = [...ROADS[4]!].reverse().map(([x, z]): [number, number] => [x, z]);
  let start = road.reduce((best, p, i) => (Math.hypot(p[0] - from[0], p[1] - from[2]) < Math.hypot(road[best]![0] - from[0], road[best]![1] - from[2]) ? i : best), 0);
  const end = road.length - 12, way: Mark[] = [[0, ...from]];
  if (start >= end - 1) start = end - 1;
  let t = 0, v = 1.2, y = from[1], up = 0, x = from[0], z = from[2], ground = true;
  for (let i = start + 1; i <= end; i++) {
    const [ax, az] = [x, z], [bx, bz] = road[i]!, len = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(len / 1.6));
    for (let j = 1; j <= n; j++) {
      const u = j / n, nx = lerp(ax, bx, u), nz = lerp(az, bz, u), floor = groundHeight(nx, nz), d = len / n, drop = Math.max(-0.3, (groundHeight(x, z) - floor) / d), left = (end - i) / 6;
      v = clamp(v + (7.5 * drop + 0.9 - 0.012 * v * v) * (d / Math.max(1.5, v)), 2, Math.min(23, 5 + left * 6));
      const dt = d / v; t += dt; x = nx; z = nz;
      if (ground) { const lie = (floor - y) / dt; if (lie < up - 2.2 && v > 8) { ground = false; y += Math.max(up, 1.1) * dt; } else { up = lie; y = floor; } }
      if (!ground) { up = Math.max(up, -20) - G * dt; y += up * dt; if (y <= floor) { y = floor; ground = true; up = (floor - y) / dt; } }
      way.push([Math.round(t * 1000), round(x), round(y), round(z)]);
    }
  }
  return way;
}

/** Red Creek with a table on it. The current has it; a slap on the water beside it sends it the other way, and the rocks do the rest. */
export interface Rock { x: number; z: number; r: number }
export function floatWay(from: P3, shove: readonly [number, number], rocks: readonly Rock[], seconds: number, end: (x: number, z: number) => boolean): { way: Mark[]; bump: Rock | null; bank: boolean; over: boolean } {
  let [x, , z] = from, [vx, vz] = shove, t = 0, next = 0.2;
  const way: Mark[] = [[0, ...from]], mark = () => way.push([Math.round(t * 1000), round(x), round(waterAt(x, z) ?? groundHeight(x, z)), round(z)]);
  while (t < seconds) {
    t += 0.05;
    const c = currentAt(x, z) ?? [0, 0];
    vx += (c[0] * 0.55 - vx) * 0.05 * 0.7; vz += (c[1] * 0.55 - vz) * 0.05 * 0.7;
    x += vx * 0.05; z += vz * 0.05;
    const rock = rocks.find((r) => Math.hypot(r.x - x, r.z - z) < r.r + 0.95) ?? null;
    if (rock) { const d = Math.hypot(x - rock.x, z - rock.z) || 1; x = rock.x + ((x - rock.x) / d) * (rock.r + 1); z = rock.z + ((z - rock.z) / d) * (rock.r + 1); mark(); return { way, bump: rock, bank: false, over: false }; }
    if (end(x, z)) { mark(); return { way, bump: null, bank: false, over: true }; }
    const y = waterAt(x, z);
    if (y === null || y - groundHeight(x, z) < 0.22) { mark(); return { way, bump: null, bank: true, over: false }; }
    if (t >= next) { next += 0.2; mark(); }
  }
  mark();
  return { way, bump: null, bank: false, over: false };
}

// ---------------------------------------------------------------- what goes wrong on the way

/** Water in a bowl starts to swing when you walk on and on, and calms down when you stand. Past the rim it slops. */
export interface Slosh { swing: number; level: number }
export function slosh(s: Slosh, dt: number, speed: number, drop: number, gentle: boolean): { slopped: boolean } {
  const was = s.level;
  s.swing = clamp(s.swing + (speed > 0.6 && !gentle ? dt * 0.26 * (speed / 2.9) : gentle ? -dt * 0.5 : -dt * 1.5), 0, 1.25);
  if (s.swing > 1) { s.level -= 0.14; s.swing = 0.55; }
  if (drop > 6) { s.level -= clamp((drop - 6) * 0.05, 0.08, 0.45); s.swing = 1; }
  s.level = clamp(s.level, 0.12, 1);
  return { slopped: s.level < was - 0.01 };
}
/** The gusts on Whitetooth come for everybody at the same moment. First it whistles, then it blows. */
export const GUST = { every: 11_000, warn: 1700, blow: 1900 } as const;
export function gustAt(ms: number, y: number, x: number, z: number): 'calm' | 'soon' | 'blows' {
  if (y < 24 || Math.hypot(x + 214, z - 508) > 150) return 'calm';
  const t = ((ms % GUST.every) + GUST.every) % GUST.every;
  return t < GUST.warn ? 'soon' : t < GUST.warn + GUST.blow ? 'blows' : 'calm';
}

/** Is this a place where something may be left, or will somebody have to fetch it? */
export function silly(at: P3, rule: PropRule): boolean {
  const water = waterAt(at[0], at[2]);
  return (water !== null && groundHeight(at[0], at[2]) < water - 0.4) || at[1] < -30 || (rule.range !== undefined && Math.hypot(at[0] - rule.home[0], at[2] - rule.home[2]) > rule.range);
}
export const roadBeside = (at: P3): P3 => nearestRoad(at[0], at[2]).at;
