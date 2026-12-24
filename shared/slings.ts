// Bent young trees with a nest of moss at the tip. Where the nest hangs, the one arc each of them throws, and whether somebody is on it.
// The browser flies along these numbers, and the room uses the same ones to know that nobody made the arc up.
import { SLINGS } from './far-places.ts';
import type { Sling } from './far-places.ts';
import { clamp, lerp } from './noise.ts';
import { groundHeight } from './plan.ts';
import type { P3 } from './plan.ts';
import { inPond, POND } from './pond.ts';

export type { Sling };
/** Seconds from sitting down to being gone: the tree bends, creaks, thinks about it, and lets go. */
export const WIND_UP = 1.5;
/** How high you sit in the nest before it goes down, and how low it goes. */
export const NEST = { up: 1.3, down: 0.72 } as const;
/** How close you must be to climb in, and how far from the arc somebody can seem to be on a slow line. */
export const REACH = 2.4, STRAY = 5;

export interface Throw { sling: Sling; from: P3; to: P3; /** Seconds in the air. */ time: number; /** Metres the arc rises above the straight line. */ high: number; yaw: number; pond: boolean }
export const THROWS: readonly Throw[] = SLINGS.map((sling) => {
  const [x, z] = sling.from, [a, b] = sling.to, far = Math.hypot(a - x, b - z), pond = inPond(a, b);
  return { sling, from: [x, groundHeight(x, z) + NEST.down, z], to: [a, pond ? POND.water : groundHeight(a, b), b], time: clamp(far / 31, 4, 7), high: clamp(far * 0.27, 24, 56), yaw: Math.atan2(a - x, b - z), pond };
});
/** Where the throw has you after `t` seconds. */
export function throwAt(q: Throw, t: number): P3 {
  const u = clamp(t / q.time);
  return [lerp(q.from[0], q.to[0], u), lerp(q.from[1], q.to[1], u) + 4 * q.high * u * (1 - u), lerp(q.from[2], q.to[2], u)];
}
/** Metres a second at that moment. */
export function throwSpeed(q: Throw, t: number): P3 {
  const u = clamp(t / q.time);
  return [(q.to[0] - q.from[0]) / q.time, (q.to[1] - q.from[1] + 4 * q.high * (1 - 2 * u)) / q.time, (q.to[2] - q.from[2]) / q.time];
}
/** The sling whose nest is within reach, if there is one. */
export function slingNear(x: number, z: number, reach = REACH): Throw | null {
  let best: Throw | null = null, near = reach;
  for (const q of THROWS) { const d = Math.hypot(q.from[0] - x, q.from[2] - z); if (d < near) { near = d; best = q; } }
  return best;
}
/** Is this place on the arc of that sling? It is asked about people on slow lines, so it is generous. */
export function onThrow(q: Throw, at: readonly [number, number, number], stray = STRAY): boolean {
  const dx = q.to[0] - q.from[0], dz = q.to[2] - q.from[2], u = clamp(((at[0] - q.from[0]) * dx + (at[2] - q.from[2]) * dz) / (dx * dx + dz * dz)), p = throwAt(q, u * q.time);
  return Math.hypot(p[0] - at[0], p[2] - at[2]) < stray && Math.abs(p[1] - at[1]) < stray * 1.6;
}
