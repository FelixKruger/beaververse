// How fast each way of moving may honestly be. The room shortens a step that claims more.
import type { Mode } from './protocol.ts';
import type { P3 } from './plan.ts';
import { SLIDE_TOP } from './slide.ts';
import { liftAt } from './wind.ts';

/** Metres a second along the ground, up and down. */
export interface Pace { flat: number; up: number; down: number }
const WALK: Pace = { flat: 12, up: 12, down: 24 }, FLY: Pace = { flat: 36, up: 24, down: 64 };
const PACES: Partial<Record<Mode, Pace>> = {
  ride: { flat: 32, up: 32, down: 32 }, air: FLY, flail: FLY, flop: { ...FLY, flat: 24 }, roll: { flat: SLIDE_TOP + 4, up: 12, down: 40 },
  slide: { flat: SLIDE_TOP + 4, up: 18, down: 64 }, glide: { flat: 36, up: 1.5, down: 64 }, lounge: { flat: 34, up: 24, down: 64 },
  /** On the old one's thread. She has no idea how fast that is for something so small. */
  hook: { flat: 170, up: 90, down: 170 },
};
/** A leaf goes up only where the wind does. */
export const paceOf = (mode: Mode, at: P3): Pace => (mode === 'glide' && (liftAt(at[0], at[1] - 3, at[2]) || liftAt(at[0], at[1], at[2])) ? { flat: 36, up: 11, down: 64 } : PACES[mode] ?? WALK);
/** How many seconds a step costs at that pace. */
export const costOf = (from: P3, to: P3, p: Pace): number => { const dy = to[1] - from[1]; return Math.hypot(to[0] - from[0], (dy * p.flat) / (dy > 0 ? p.up : p.down), to[2] - from[2]) / p.flat; };
