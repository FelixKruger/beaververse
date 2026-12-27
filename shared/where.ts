// Where somebody is, as an id both sides know. The words for it live with the other words.
import { FAR_PLACES } from './far-places.ts';
import { hillAt, hillFloor } from './hill.ts';
import { inTown } from './plan.ts';
import { zoneAt } from './wilds.ts';
import type { ZoneId } from './wilds.ts';

/** A named place, a part of the valley, the sky over it, or somewhere in town. */
export type Spot = (typeof FAR_PLACES)[number]['id'] | ZoneId | 'pond' | 'town' | 'dam';
export function spotOf(x: number, y: number, z: number): Spot {
  if (inTown(x, z) && z < 50) return Math.hypot(x, z) < 11 && y < 6 ? 'pond' : z < -30 && y > 8 ? 'dam' : 'town';
  let best: Spot | null = null, near = Infinity;
  for (const p of FAR_PLACES) { const d = Math.hypot(p.x - x, p.z - z); if (d < p.r + 3 && d < near) { near = d; best = p.id; } }
  return best ?? zoneAt(x, z) ?? 'town';
}
export const isSpot = (v: unknown): v is Spot => typeof v === 'string' && /^[a-z-]{3,24}$/.test(v);

export function nearHill([x,y,z]: readonly number[], now: number): string | undefined {
  const h = hillAt(now);
  if (Math.abs(hillFloor(h,{x,z})-y)<.5) return 'You are riding the walking hill.';
  if (Math.hypot(x-h.x,z-h.z)<36) return h.awake ? 'The walking hill is close by. Walk up its long root.' : 'The hill beside you is asleep. You can walk up its side.';
}
