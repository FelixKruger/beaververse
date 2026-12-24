// What a body has to know about the far valley: where it begins, how steep and how slippery it is, where the water runs and the wind rises.
import { lerp } from './noise.ts';
import { CREEK_LEVEL, DAM, groundHeight } from './plan.ts';
import { inPond, POND } from './pond.ts';
import { grooveAt } from './slide.ts';
import { slopeOf, STEEP, STEEP_SNOW, stuffAt, wildAt } from './slope.ts';
import type { Slope, Stuff } from './slope.ts';
import { currentAt, wildWater } from './wilds.ts';
import { liftAt } from './wind.ts';
import type { Lift } from './wind.ts';

type Hill = (x: number, z: number) => number;
/** Town has none of this. Without it a body walks, jumps and dives by town's own rules. */
export interface Outside {
  here(x: number, z: number): boolean;
  slope(hill: Hill, x: number, z: number): Slope;
  stuff(x: number, z: number, steep: number): { on: Stuff; snow: number };
  current(x: number, z: number): [number, number] | null;
  lift(x: number, y: number, z: number): Lift | null;
  groove(x: number, z: number, vx: number, vz: number): { x: number; z: number } | null;
}
export const VALLEY: Outside = { here: wildAt, slope: slopeOf, stuff: stuffAt, current: currentAt, lift: liftAt, groove: grooveAt };

/** The steepest a beaver can walk up on this much snow. */
export const limitOn = (snow: number): number => lerp(STEEP, STEEP_SNOW, snow);
/** Standing on a face too steep to stand on: it goes on just as steep above and below. The brow of a cliff is a fine place to stand, and so is its foot. A crumb of a ledge halfway is not. */
export function tooSteep(hill: Hill, x: number, z: number, at: Slope, limit: number): boolean {
  if (at.s < limit * 0.5) return false;
  const y = hill(x, z), face = (e: number) => Math.min((hill(x + at.x * e, z + at.z * e) - y) / e, (y - hill(x - at.x * e, z - at.z * e)) / e);
  return face(0.6) > limit || face(2.2) > limit * 1.2;
}

/** Where water stands or runs, town and valley together, with the pond lying still. */
export function waterAt(x: number, z: number): number | null {
  if (inPond(x, z, -0.05)) return POND.water;
  const r = Math.hypot(x - DAM.x, z - DAM.z), ground = groundHeight(x, z);
  if (r > DAM.outer - 0.2 && Math.abs(Math.atan2(x - DAM.x, -(z - DAM.z))) < 1.5) return DAM.lake;
  return z > 60 ? wildWater(x, z, ground) : ground < CREEK_LEVEL - 0.12 ? CREEK_LEVEL : null;
}
