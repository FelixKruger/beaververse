// The belly slide, as arithmetic: how a wet animal on its front speeds up, turns, brakes and leaves the ground. No clocks, no drawing.
import { clamp, smoothstep } from './noise.ts';
import { GRAVITY } from './pond.ts';
import { ROADS, roadAt } from './wilds.ts';
import type { Slope, Stuff } from './slope.ts';

/** How hard each kind of ground holds on, and how much it eats of a fast one. */
export const GRIP: Record<Stuff, { rub: number; drag: number }> = {
  ice: { rub: 0.012, drag: 0.0078 }, snow: { rub: 0.05, drag: 0.0062 }, leaves: { rub: 0.13, drag: 0.0095 }, mud: { rub: 0.12, drag: 0.012 }, turf: { rub: 0.17, drag: 0.011 },
  rock: { rub: 0.26, drag: 0.012 }, dust: { rub: 0.34, drag: 0.02 }, road: { rub: 0.4, drag: 0.02 }, sand: { rub: 0.5, drag: 0.03 },
};
/** Metres a second. Nothing on its belly goes faster. */
export const SLIDE_TOP = 30;
/** Below this it is not a slide any more, it is lying down. */
export const SLIDE_END = 1.5;
/** Fast enough to skip off water instead of falling into it. */
export const SKIM = 6.5;
/** What the first shove with the back feet is worth. */
export const SHOVE = 2.6;

export interface Gliding { vx: number; vz: number }
/** One step on the ground. `side` is -1 to 1, to its own left or right as it goes; `back` is how hard it leans back; `tail` is the brake. */
export function slideStep(v: Gliding, dt: number, slope: Slope, on: Stuff, side: number, back: number, tail: boolean, groove: { x: number; z: number } | null): Gliding {
  let { vx, vz } = v;
  const speed = Math.hypot(vx, vz), { rub, drag } = GRIP[on];
  let carve = 0;
  // Downhill, along the ground.
  const pull = (GRAVITY * slope.s) / (1 + slope.s * slope.s);
  vx -= slope.x * pull * dt; vz -= slope.z * pull * dt;
  if (speed > 0.05) {
    const fx = v.vx / speed, fz = v.vz / speed;
    // Leaning turns it, without making it faster. Faster means wider.
    const turn = side * (6.5 + speed * 0.42) * smoothstep(0, 4, speed) * (on === 'ice' ? 0.92 : 1);
    vx += -fz * turn * dt; vz += fx * turn * dt;
    if (groove) {
      const off = fx * groove.z - fz * groove.x, hold = clamp(off * 7, -1, 1) * (5 + speed * 0.75) * (1 - 0.75 * Math.abs(side));
      vx += -fz * hold * dt; vz += fx * hold * dt;
      // A tight bend costs speed, like the edge of a sledge.
      carve = Math.max(0, Math.abs(off) - 0.16) * speed * 1.5 * (1 - Math.abs(side));
    }
    const now = Math.hypot(vx, vz) || 1, lose = (rub * GRAVITY / Math.sqrt(1 + slope.s * slope.s) + drag * now * now + back * 3.2 + (tail ? 9.5 : 0) + carve) * dt, k = Math.max(0, now - lose) / now;
    vx *= k; vz *= k;
  }
  const top = Math.hypot(vx, vz);
  if (top > SLIDE_TOP) { vx *= SLIDE_TOP / top; vz *= SLIDE_TOP / top; }
  return { vx, vz };
}
/** A trodden road in the snow is a groove: it takes hold of a slider who goes more or less its way, and shows where it wants to go. */
export function grooveAt(x: number, z: number, vx: number, vz: number): { x: number; z: number } | null {
  const r = roadAt(x, z);
  if (!r || r.d > r.w + 1.6) return null;
  const l = ROADS[r.line]!, i = Math.min(l.length - 2, Math.floor(r.t)), a = l[i]!, b = l[i + 1]!, dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz) || 1, speed = Math.hypot(vx, vz) || 1;
  const along = (dx * vx + dz * vz) / (len * speed);
  if (Math.abs(along) < 0.55) return null;
  // Look a little ahead along the road, further when fast, and aim there.
  const way = Math.sign(along), t = r.t + (way * clamp(speed * 0.42, 2, 9)) / len, k = clamp(Math.floor(t), 0, l.length - 2), u = clamp(t - k), p = l[k]!, q = l[k + 1]!;
  const gx = p[0] + (q[0] - p[0]) * u - x, gz = p[1] + (q[1] - p[1]) * u - z, far = Math.hypot(gx, gz);
  return far < 0.5 ? null : { x: gx / far, z: gz / far };
}
