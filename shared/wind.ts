// Rising wind on the Windy Steps. A leaf held up in one of these columns goes up; anywhere else it only ever goes down.
import { clamp, smoothstep } from './noise.ts';
import { groundHeight } from './plan.ts';
import { STEPS } from './wilds.ts';

/** `top` is where the wind gives out: enough above the next pillar to float across to it. */
export interface Column { x: number; z: number; r: number; top: number; from: number; to: number }
/** From which pillar to which, as numbers in STEPS. The first eight go all the way round; the last ones reach the two that stand aside. */
const LINKS: readonly (readonly [from: number, to: number])[] = [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 7], [7, 0], [2, 8], [5, 9]];
export const COLUMNS: readonly Column[] = LINKS.map(([a, b]) => {
  const [ax, az, ar] = STEPS[a]!, [bx, bz, br, bh] = STEPS[b]!, d = Math.hypot(bx - ax, bz - az), u = (ar + (d - br - ar) * 0.5) / d;
  return { x: ax + (bx - ax) * u, z: az + (bz - az) * u, r: 6.2, top: Math.max(bh, STEPS[a]![3]) + 9, from: a, to: b };
});
/** Metres a second straight up in the middle of a column. */
export const RISE = 8.5;

export interface Lift { up: number; /** A soft pull towards the middle, so that thumbs can stay in it. */ x: number; z: number; column: Column }
/** The wind under a leaf here, or null where the air is still. */
export function liftAt(x: number, y: number, z: number): Lift | null {
  if (x < 130 || z < 410) return null;
  for (const c of COLUMNS) {
    const dx = c.x - x, dz = c.z - z, d = Math.hypot(dx, dz);
    if (d >= c.r || y > c.top + 2) continue;
    return { up: RISE * (1 - 0.5 * (d / c.r) ** 2) * (1 - smoothstep(c.top - 5, c.top + 2, y)), x: dx / c.r, z: dz / c.r, column: c };
  }
  return null;
}
/** The foot of a column, for whoever draws it. */
export const columnFoot = (c: Column): number => Math.min(...[0, 1, 2, 3].map((k) => groundHeight(c.x + Math.sin(k * 1.57) * c.r * 0.6, c.z + Math.cos(k * 1.57) * c.r * 0.6)));
/** How strongly the wind blows at a height above the foot, 0 to 1, for sound and for seeds in the air. */
export const breezeAt = (x: number, y: number, z: number): number => { const l = liftAt(x, y, z); return l ? clamp(l.up / RISE) : 0; };
