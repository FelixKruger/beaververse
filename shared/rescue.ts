// Being brought back. Nobody stays at the bottom of the world, or wedged in a crack: a small cloud carries them to the nearest road.
import { clamp, lerp, smoothstep } from './noise.ts';
import { groundHeight } from './plan.ts';
import type { P3 } from './plan.ts';
import { ROADS, wildWater, brink } from './wilds.ts';

/** The river of cloud below the Drop. Whoever falls this deep has landed in it. */
export const CLOUDS = -44;
export const inClouds = (x: number, y: number, z: number): boolean => y < CLOUDS && z > brink(x) - 2;

/** The nearest dry place on a road, and which way the road goes there. */
export function nearestRoad(x: number, z: number): { at: P3; yaw: number } {
  let best = Infinity, at: P3 = [0, 0, 0], yaw = 0;
  for (const l of ROADS) for (let i = 1; i < l.length; i++) {
    const a = l[i - 1]!, b = l[i]!, d = Math.hypot(b[0] - x, b[1] - z);
    if (d >= best) continue;
    const y = groundHeight(b[0], b[1]);
    if (wildWater(b[0], b[1], y) !== null) continue;
    best = d; at = [b[0], y, b[1]]; yaw = Math.atan2(b[0] - a[0], b[1] - a[1]);
  }
  return { at, yaw };
}

/** One ride on the cloud: sink into it, be carried, rise, and be put down on your feet. */
export interface Drift { from: P3; to: P3; yaw: number; time: number; deep: boolean }
export function driftHome(at: P3): Drift {
  const deep = inClouds(...at), { at: to, yaw } = nearestRoad(at[0], at[2]), far = Math.hypot(to[0] - at[0], to[1] - at[1], to[2] - at[2]);
  return { from: at, to, yaw, time: deep ? 8.5 : clamp(2.2 + far / 9, 2.6, 7), deep };
}
export function driftAt(d: Drift, t: number): P3 {
  const u = clamp(t / d.time), k = smoothstep(0, 1, u);
  if (!d.deep) return [lerp(d.from[0], d.to[0], k), lerp(d.from[1], d.to[1], k) + Math.sin(Math.PI * u) * (2.5 + d.time * 0.9), lerp(d.from[2], d.to[2], k)];
  // Out over the open sky first, so that the whole edge of the world is in view, then up and back in over it.
  const sink = smoothstep(0, 0.16, u) * (1 - smoothstep(0.1, 0.34, u)) * 5, rise = smoothstep(0.2, 0.86, u), out = Math.sin(Math.PI * smoothstep(0, 0.94, u)) * 26;
  const over = Math.sin(Math.PI * smoothstep(0.5, 1, u)) * 5;
  return [lerp(d.from[0], d.to[0], smoothstep(0.2, 1, u)), lerp(d.from[1], d.to[1], rise) - sink + over, lerp(d.from[2], d.to[2], smoothstep(0.45, 1, u)) + out];
}
