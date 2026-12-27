// The things that stand about in the valley and can be moved, and the fires on the way up Whitetooth. Numbers only.
import { farPlace } from './far-places.ts';
import { HULL, here as near, SOCKETS } from './far-solids.ts';
import { groundHeight, PLACES } from './plan.ts';
import type { P3 } from './plan.ts';
import type { PropRule } from './props.ts';
import type { OwnProp, Quest } from './quest.ts';
import { here } from './quest.ts';
import { ROADS } from './wilds.ts';

const guest = (x: number, name: Partial<PropRule>): PropRule => ({ kind: 'guest', home: near('upside-down', x, 4), yaw: Math.PI, reach: 2.1, weight: 0.2, slap: { least: [0.6, 6], most: [2.2, 17] }, backMs: 6500, range: 40, ...name });
/** The door on the roof, and how near counts. */
export const ROOF_DOOR = { at: [150, 21, 187.1] as P3, r: 1.5 };

export const PROPS: Readonly<Record<string, PropRule>> = {
  'the-sofa': { kind: 'sofa', home: near('sofa'), yaw: 0.6, reach: 2.7, weight: 3, seats: 3, carry: { how: 'push', pace: 2.1, two: 3.6 }, slap: { least: [2.4, 2.6], most: [11, 8.5] } },
  'fish-bowl': { kind: 'bowl', home: SOCKETS['fish-bowl']!.giver, yaw: 0, reach: 2.4, weight: 0.4, carry: { how: 'arms', pace: 2.9 }, trouble: 'slops', backMs: 10 * 60_000 },
  'oar-1': { kind: 'oar', home: near('boat-tree', 5, 4), yaw: 0.7, reach: 2, weight: 0.3, carry: { how: 'arms', pace: 3.6 }, backMs: 3 * 60_000 },
  'oar-2': { kind: 'oar', home: near('boat-tree', -5, 5.5), yaw: 2.3, reach: 2, weight: 0.3, carry: { how: 'arms', pace: 3.6 }, backMs: 3 * 60_000 },
  agnes: guest(-2, {}), nibs: guest(0, {}),
  // The snail takes four times as long to fall. She says it is the best part.
  otis: guest(2, { slap: { least: [0.6, 6], most: [2.2, 17], light: 5 } }),
  'peg-table': { kind: 'table', home: [222, 19.5, 199], yaw: 0, reach: 5.5, weight: 2, backMs: 45_000 },
  'the-bees': { kind: 'bees', home: [66, groundHeight(66, 171), 171], yaw: 0, reach: 4.5, weight: 0, carry: { how: 'follow' }, trouble: 'race', backMs: 60_000 },
};
/** Made for one beaver when they ask for it: a stick from the fire, a lump of clay with their teeth in it. */
export const OWN: Readonly<Record<string, Omit<PropRule, 'home' | 'yaw'>>> = {
  torch: { kind: 'torch', reach: 1.6, weight: 0.1, carry: { how: 'mouth' }, trouble: 'burns', own: true, backMs: 20_000 },
  clay: { kind: 'clay', reach: 1.6, weight: 0.1, carry: { how: 'mouth' }, trouble: 'melts', own: true, backMs: 60_000 },
};
export const OARS_AT: P3 = [HULL.points[0]![0] + 2.2, HULL.points[0]![1], HULL.points[0]![2]];

/** The rule for something a quest file brings along. */
export function ownRule(p: OwnProp): PropRule {
  const w = p.weight ?? 0.5;
  return { kind: 'thing', home: here(p.at), yaw: p.yaw ?? 0, reach: 2.2, weight: w, carry: { how: 'arms', pace: w > 1.4 ? 1.7 : w > 0.8 ? 2.4 : 3.6 }, ...(p.slap ? { slap: { least: [1.5, 3] as const, most: [6, 11] as const } } : {}), backMs: 5 * 60_000 };
}
export const ownPropId = (quest: string, name: string): string => `${quest}:${name}`;
/** What a file calls "pudding" is "my-quest:pudding" in the world, so that two quests can both have one. */
export const nameOfProp = (quest: Quest, what: string, me: string): string => (quest.props?.[what] ? ownPropId(quest.id, what) : OWN[what] ? `${what}-${me}` : what);

// ---------------------------------------------------------------- fires

export interface Fire { at: P3; /** Burns whatever happens. */ always?: true }
const beside = (road: number, i: number, side: number): Fire => {
  const l = ROADS[road]!, k = Math.min(l.length - 2, i), a = l[k]!, b = l[k + 1]!, dx = b[0] - a[0], dz = b[1] - a[1], d = Math.hypot(dx, dz) || 1, x = a[0] + (dz / d) * side, z = a[1] - (dx / d) * side;
  return { at: [x, groundHeight(x, z), z] };
};
/** From the town's own fire along the long road and up Whitetooth. Whoever comes by with a flame lights the next one, and it burns for everybody until dawn. */
export const FIRES: readonly Fire[] = [
  { at: [PLACES.fire.x, 0, PLACES.fire.z], always: true },
  beside(0, 3, 2.9), beside(0, 14, 2.9), beside(0, 28, -3), beside(0, 40, 3), beside(0, 52, -2.8), beside(0, 63, -2.8), beside(0, 74, 3.2),
  beside(4, 12, -2.9), beside(4, 23, 2.8), beside(4, 33, -2.7), beside(4, 43, 2.7), beside(4, 53, -2.6), beside(4, 62, 2.6), beside(4, 71, -2.6), beside(4, 80, 2.6),
];
export const LAMP: P3 = [farPlace('peak').x, SOCKETS.peak!.land[1], farPlace('peak').z];
/** Forty minutes are a day here. The lamp and every fire on the way burn until the next dawn, and never for less than a quarter of an hour. */
const DAY = 40 * 60_000, DAWN = 0.92;
export function nextDawn(now: number): number { let d = Math.floor(now / DAY) * DAY + DAWN * DAY; while (d - now < 15 * 60_000) d += DAY; return d; }

/** Springs on the way up the Windy Steps, where a bowl can be filled again. */
export const SPRINGS: readonly P3[] = ([[163, 458], [164, 428], [210, 450], [249, 465], [258, 506]] as const).map(([x, z]) => [x, groundHeight(x, z), z]);
