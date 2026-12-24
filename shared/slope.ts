// How steep the land is under a pair of short legs, and what it is made of. One rule for the browser, the room and the tests.
import { inTown } from './plan.ts';
import { smoothstep as ease } from './noise.ts';
import { roadAt, zonesAt } from './wilds.ts';

/** Rise over run. Steeper than this and a beaver cannot walk up: it slips back down. About 45 degrees. */
export const STEEP = 1;
/** Snow lets go sooner. */
export const STEEP_SNOW = 0.86;
/** A slope is felt over a beaver's own length, so a stone is not a cliff and a crack is not a stair. */
const FEEL = 0.7;

export interface Slope { /** Rise over run, straight up the hill. */ s: number; /** Which way is up, a unit arrow. */ x: number; z: number }
const FLAT: Slope = { s: 0, x: 0, z: 0 };
/** The slope of any ground. */
export function slopeOf(hill: (x: number, z: number) => number, x: number, z: number, e = FEEL): Slope {
  const gx = (hill(x + e, z) - hill(x - e, z)) / (2 * e), gz = (hill(x, z + e) - hill(x, z - e)) / (2 * e), s = Math.hypot(gx, gz);
  return s < 1e-6 ? FLAT : { s, x: gx / s, z: gz / s };
}
/** Town keeps its own old rules. The slope rule begins outside. */
export const wildAt = (x: number, z: number): boolean => z > 40 && !inTown(x, z);

export type Stuff = 'snow' | 'leaves' | 'turf' | 'mud' | 'dust' | 'rock' | 'sand' | 'road' | 'ice';
/** What lies on the ground out here. Snow has a soft edge, so the last of it is slush. */
export function stuffAt(x: number, z: number, steep = 0): { on: Stuff; snow: number } {
  const w = zonesAt(x, z), snow = ease(0.35, 0.6, w.whitetooth), road = roadAt(x, z);
  if (snow > 0.5) return { on: road && road.d < road.w + 0.4 ? 'ice' : 'snow', snow };
  if (road && road.d < road.w) return { on: 'road', snow };
  if (steep > 1.3) return { on: 'rock', snow };
  const top = Math.max(w.longgrass, w.sogwood, w.redleaf, w.olddam, w.windysteps, w.drop);
  return { on: top === w.redleaf ? 'leaves' : top === w.sogwood ? 'mud' : top === w.olddam ? 'dust' : top === w.drop ? 'sand' : 'turf', snow };
}
