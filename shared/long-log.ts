// The way of a log from the top of Red Creek to the hole in the Old Dam: down the creek, along the river, through the old lake. One line, and how a ride on it goes.
import { CREEK } from './far-solids.ts';
import { clamp, lerp } from './noise.ts';
import type { P3 } from './plan.ts';
import { RUNS } from './wilds.ts';
import type { LinePoint } from './wilds.ts';

const creek = RUNS[2]!, river = RUNS[0]!, below = RUNS[1]!;
const meets = river.reduce((best, p, i) => (Math.hypot(p[0] - 34, p[1] - 218) < Math.hypot(river[best]![0] - 34, river[best]![1] - 218) ? i : best), 0);
/** x, z, height of the water, half the width. */
/** The log lies just below the footbridge over Red Creek, so that everybody comes to it with dry feet. */
const bridge = CREEK.points[CREEK.points.length >> 1]!, under = creek.reduce((best, p, i) => (Math.hypot(p[0] - bridge[0], p[1] - bridge[2]) < Math.hypot(creek[best]![0] - bridge[0], creek[best]![1] - bridge[2]) ? i : best), 0);
export const RUN: readonly LinePoint[] = [...creek.slice(under + 2, -4), ...river.slice(meets + 6), ...below.filter((p) => p[1] < 424)];
const far: number[] = RUN.reduce<number[]>((all, p, i) => { all.push(i ? all[i - 1]! + Math.hypot(p[0] - RUN[i - 1]![0], p[1] - RUN[i - 1]![1]) : 0); return all; }, []);
export const RUN_LENGTH = far[far.length - 1]!;
export const LOG_TOP: P3 = [RUN[0]![0], RUN[0]![2], RUN[0]![1]];
export const LOG_END: P3 = [RUN[RUN.length - 1]![0], RUN[RUN.length - 1]![2], RUN[RUN.length - 1]![1]];

export interface OnRun { x: number; y: number; z: number; yaw: number; wide: number; /** Metres down for a metre along. */ steep: number }
/** Where the middle of the water is after `s` metres, or `side` of the way (-1 to 1) towards a bank. */
export function runAt(s: number, side = 0): OnRun {
  const k = clamp(s, 0, RUN_LENGTH); let lo = 0, hi = far.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (far[m]! <= k) lo = m; else hi = m; }
  const a = RUN[lo]!, b = RUN[hi]!, len = Math.max(1e-3, far[hi]! - far[lo]!), u = (k - far[lo]!) / len, dx = (b[0] - a[0]) / len, dz = (b[1] - a[1]) / len, w = lerp(a[3], b[3], u) * 0.62;
  return { x: lerp(a[0], b[0], u) - dz * w * side, y: lerp(a[2], b[2], u), z: lerp(a[1], b[1], u) + dx * w * side, yaw: Math.atan2(dx, dz), wide: w, steep: (a[2] - b[2]) / len };
}
/** Stones in the water: how far along, and how far to a side. None in the first stretch, so that everybody has time to sit up. */
export const STONES: readonly { s: number; side: number }[] = Array.from({ length: 24 }, (_, i) => ({ s: 38 + i * ((RUN_LENGTH - 70) / 24) + ((i * 7) % 5), side: [-0.55, 0.5, 0, 0.62, -0.3, 0.2][i % 6]! }));

export interface LogRide { s: number; side: number; v: number; /** How much it wobbles, 0 to 1. At 1 you are in the water. */ wobble: number; up: number; vy: number; hit: number }
export const newRide = (s = 0): LogRide => ({ s, side: 0, v: 2.5, wobble: 0, up: 0, vy: 0, hit: -1 });
/** One moment of it. `steer` is -1 to 1, towards the right bank as you go. */
export function rideStep(r: LogRide, dt: number, steer: number): 'bump' | 'off' | 'end' | null {
  const p = runAt(r.s, r.side), ahead = runAt(r.s + 6), bend = Math.atan2(Math.sin(ahead.yaw - p.yaw), Math.cos(ahead.yaw - p.yaw));
  r.v += (clamp(6.2 + p.steep * 15, 5.4, 13) - r.v) * (1 - Math.exp(-1.6 * dt));
  // Leaning turns it. A bend carries it to the outside.
  r.side = clamp(r.side + (steer * 1.15 + bend * 0.5) * dt, -1.08, 1.08);
  if (Math.abs(r.side) > 1) { r.wobble += dt * 0.45; r.side = clamp(r.side, -1, 1); }
  r.wobble = Math.max(0, r.wobble - dt * 0.09);
  if (r.up > 0 || r.vy > 0) { r.vy -= 12 * dt; r.up = Math.max(0, r.up + r.vy * dt); if (!r.up) r.vy = 0; }
  r.s = Math.min(RUN_LENGTH, r.s + r.v * dt);
  if (r.s >= RUN_LENGTH) return 'end';
  const i = STONES.findIndex((q) => Math.abs(q.s - r.s) < 0.9), q = STONES[i];
  if (q && i !== r.hit && r.up < 0.35 && Math.abs(q.side - r.side) * p.wide < 1.05) { r.hit = i; r.v = 1.6; r.wobble += 0.42; r.side = clamp(r.side + (r.side >= q.side ? 0.35 : -0.35), -1, 1); if (r.wobble < 1) return 'bump'; }
  if (r.wobble >= 1) { r.wobble = 0; return 'off'; }
  return null;
}
export const hopLog = (r: LogRide): boolean => { if (r.up > 0) return false; r.up = 0.01; r.vy = 5.4; return true; };
/** Nobody can honestly be down there sooner than this. */
export const SOONEST = (RUN_LENGTH / 13) * 1000 * 0.9;
