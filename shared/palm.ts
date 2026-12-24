// A paw held out open, as big as a village green: where its floor is, for feet, for the room and for whoever sculpts it.
// Metres of the valley. In its own space the middle of the palm is 0, the fingers point along +z, the wrist lies at -z and the thumb at -x.
import { clamp, lerp, smoothstep } from './noise.ts';

/** Where a paw is: the middle of its palm, and which way its fingers point. */
export interface PalmAt { x: number; y: number; z: number; yaw: number }

/** As far as you can walk in it. After that come the fingers, and air. */
export const PALM = { r: 15.4, bowl: 34, /** Where the sculpted paw ends and the sleeve of fur goes on, and where the arm takes over from that. */ wrist: -24, elbow: -54 } as const;

/** Soft pads: middle, half as wide, half as long, how high they stand up. The first three grow together into one. */
export const PADS = [
  { x: -5.4, z: 6.3, rx: 5.6, rz: 5.2, up: 1.6 }, { x: 5.4, z: 6.3, rx: 5.6, rz: 5.2, up: 1.6 }, { x: 0, z: 1.9, rx: 6.4, rz: 5.4, up: 1.7 },
  { x: -7.9, z: -8.6, rx: 4.7, rz: 5.0, up: 1.3 }, { x: 7.9, z: -8.6, rx: 4.7, rz: 5.0, up: 1.3 },
] as const;

/** How far onto a pad this is: 1 in the middle, 0 at its edge and beyond. */
export function padAt(u: number, v: number): number {
  let most = 0;
  for (const p of PADS) { const q = Math.hypot((u - p.x) / p.rx, (v - p.z) / p.rz); if (q < 1) most = Math.max(most, 1 - q); }
  return most;
}
/** The height of the palm at this place in its own space. It is a shallow bowl, so whoever is in it stays in it. */
export function palmTop(u: number, v: number): number {
  const r2 = Math.min(u * u + v * v, 30 * 30);
  let up = 0;
  // A pillow: steep at the seam, almost flat on top.
  for (const p of PADS) { const q = Math.hypot((u - p.x) / p.rx, (v - p.z) / p.rz); if (q < 1) up = Math.max(up, p.up * Math.sqrt(1 - q ** 3)); }
  return PALM.bowl - Math.sqrt(PALM.bowl ** 2 - r2) + up;
}

/** From the valley into the palm's own space. */
export function inPalm(p: PalmAt, x: number, z: number): [number, number] {
  const dx = x - p.x, dz = z - p.z, c = Math.cos(p.yaw), s = Math.sin(p.yaw);
  return [dx * c - dz * s, dx * s + dz * c];
}
/** And back. */
export function outOfPalm(p: PalmAt, u: number, v: number): [number, number] {
  const c = Math.cos(p.yaw), s = Math.sin(p.yaw);
  return [p.x + u * c + v * s, p.z - u * s + v * c];
}
/** The height of the paw under this place, or null beside it. */
export function palmFloor(p: PalmAt, x: number, z: number): number | null {
  const [u, v] = inPalm(p, x, z);
  return u * u + v * v < PALM.r ** 2 ? p.y + palmTop(u, v) : null;
}

// ---- how it moves --------------------------------------------------------------------------------------------------

/** Metres a second at most, metres over the ground on the way, and how high it can throw. */
export const FLIGHT = { fast: 19, over: 46, throwLow: 16, throwHigh: 118, wind: 1.05 } as const;
/** Walk towards the rim and your paw goes that way: how fast, for somebody this far from the middle. */
export const paceIn = (off: number): number => FLIGHT.fast * smoothstep(1.4, 9.5, off);
/** How high it throws after winding up for this long. */
export const throwFor = (held: number): number => lerp(FLIGHT.throwLow, FLIGHT.throwHigh, clamp(held / FLIGHT.wind) ** 1.35);
