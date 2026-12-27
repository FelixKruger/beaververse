// The nest: in the top of the great tree lies a nest, and in the nest lies the valley, the same valley that the tree stands in.
// It is one place seen from two sides. Whoever stands at the nest is SCALE times as big as everybody in the valley, always at the same moment.
// Metres everywhere. "Valley" is the space the whole game uses. "Nest" is the same space near the treetop, read as if the small valley were real.
import { clamp, lerp, smoothstep } from './noise.ts';
import { groundHeight, TREE } from './plan.ts';
import type { P3 } from './plan.ts';
import { POND } from './pond.ts';
import { WORLD } from './wilds.ts';

export const SCALE = 400;
/** This point of the valley lies at `NEST` in the treetop. */
export const HEART: P3 = [0, 0, 310];
export const NEST: P3 = [TREE.x, 47, TREE.z];

/** Where something at the nest is, for somebody in the valley. */
export const asGiant = (p: Readonly<P3>): P3 => [HEART[0] + (p[0] - NEST[0]) * SCALE, HEART[1] + (p[1] - NEST[1]) * SCALE, HEART[2] + (p[2] - NEST[2]) * SCALE];
/** Where a place in the valley lies in the nest. */
export const asSmall = (p: Readonly<P3>): P3 => [NEST[0] + (p[0] - HEART[0]) / SCALE, NEST[1] + (p[1] - HEART[1]) / SCALE, NEST[2] + (p[2] - HEART[2]) / SCALE];

/** The hollow the valley lies in, just wide enough for its corners. The lip is moss, and behind the lip runs a perch you can walk round on. */
export const HOLLOW = 560 / SCALE;
export const LIP = { r: HOLLOW + 0.09, y: 0.05 } as const;
export const PERCH = { from: HOLLOW + 0.17, to: HOLLOW + 1.2, y: -0.2 } as const;
export const PERCH_Y = NEST[1] + PERCH.y;
/** Metres from the middle of the nest, as seen from above. */
export const fromNest = (x: number, z: number): number => Math.hypot(x - NEST[0], z - NEST[2]);
/** Angle round the nest: 0 looks south from the middle, positive is east. */
export const nestAngle = (x: number, z: number): number => Math.atan2(x - NEST[0], z - NEST[2]);
export const nestPoint = (a: number, r: number, y = 0): P3 => [NEST[0] + Math.sin(a) * r, NEST[1] + y, NEST[2] + Math.cos(a) * r];
export const atNest = (x: number, y: number, z: number): boolean => y > NEST[1] - 2.2 && y < NEST[1] + 7 && fromNest(x, z) < PERCH.to + 0.9;
/** High over everything, where only those are who go up the thread or fall in from above. */
export const ALOFT = 60;

/** She sits on the north side, a little to the west, because from there you see the pond. New arrivals stand beside her. */
export const NAN = { a: Math.PI + 0.3, r: HOLLOW + 0.55, tall: 0.78, stool: 0.05 } as const;
export const NAN_AT: P3 = nestPoint(NAN.a, NAN.r, PERCH.y);
export const LANDING: P3 = nestPoint(Math.PI - 0.2, HOLLOW + 0.44, PERCH.y);

// ---- the thread ----------------------------------------------------------------------------------------------------

/** It hangs over the pond, because that is where one fishes. */
export const THREAD = { x: -1.9, z: 2.6, y: POND.water + 0.62, bite: 1.7 } as const;
/** The tip of her rod, seen from the pond: straight above it, higher than any cloud. */
export const ROD_TIP: P3 = asSmall([THREAD.x, 236, THREAD.z]);
/** Seconds: the tug, the way up, and how high it goes before the cloud closes. */
export const REEL = { tug: 0.85, up: 5.4, high: 158, /** Into the cloud, out of it in front of her nose, and there it hangs. */ swing: 1.1, look: 2.7 } as const;
export const REEL_TIME = REEL.tug + REEL.up + REEL.swing + REEL.look;
export function reelAt(t: number, from: number): number {
  const u = clamp((t - REEL.tug) / REEL.up);
  // Slowly at first, so that you see your own feet leave the water, then as fast as an old arm can turn a reel.
  return lerp(from, REEL.high, 0.22 * u * u + 0.78 * u * u * u * (u * (u * 6 - 15) + 10));
}

// ---- reaching in ---------------------------------------------------------------------------------------------------

/** The land that can be touched: all of it, up to the edge of the world. */
export const inReach = (x: number, z: number): boolean => x > WORLD.west + 12 && x < WORLD.east - 12 && z > -70 && z < WORLD.drop - 6;
/** Somebody at the nest who has a paw in the valley. `x` and `z` are where, in the valley. `press` 0 is hovering, 1 is lying on the land. `puff` is a breath being held. */
export interface Reach { x: number; z: number; press: number; puff: number; /** How far it leans over the edge for that, 0 to 1. */ lean: number; /** Held out open for somebody, with its palm this high. */ y?: number }
export const PAW_WIDE = 30;
/** The paw's height over the land for this much press, in the valley's metres. */
export const pawHeight = (x: number, z: number, press: number): number => Math.max(groundHeight(x, z), -12) + lerp(64, 5, smoothstep(0, 1, press));

/** How far somebody who stands at this side of the nest has to lean over for that, 0 to 1. */
export function standFor(x: number, z: number, side: number): number {
  const [nx, , nz] = asSmall([x, 0, z]), along = LIP.r - ((nx - NEST[0]) * Math.sin(side) + (nz - NEST[2]) * Math.cos(side));
  return clamp((along - 0.3) / 1.35);
}

// ---- falling in ----------------------------------------------------------------------------------------------------

/** How high above the land somebody comes out who has jumped in. */
export const FALL_FROM = 168;
export const fallPoint = (x: number, z: number): P3 => [clamp(x, WORLD.west + 24, WORLD.east - 24), FALL_FROM, clamp(z, -40, WORLD.drop - 14)];

// ---- a breath ------------------------------------------------------------------------------------------------------

/** Metres a second its front runs through the valley, and how long it can still be felt after that. */
export const BREATH = { speed: 185, lasts: 3.6, lift: 11 } as const;
/** Somebody up there has blown: from `x`, `z`, this way, `t` seconds ago, with this much in the cheeks. */
export interface Breath { x: number; z: number; a: number; t: number; power: number }
/** How fast it carries up whoever hangs under a leaf at this place. */
export function breathLift(b: Breath, x: number, z: number): number {
  const l = Math.hypot(x - b.x, z - b.z), aim = ((x - b.x) * Math.sin(b.a) + (z - b.z) * Math.cos(b.a)) / Math.max(1, l), front = b.t * BREATH.speed;
  return smoothstep(0.62, 0.86, aim) * smoothstep(front + 30, front - 40, l) * smoothstep(BREATH.lasts, 1.2, b.t - l / BREATH.speed) * BREATH.lift * (0.4 + 0.6 * b.power);
}
