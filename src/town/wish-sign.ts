// The board beside the wish tree. It says what the tree is for, so nobody has to guess.
import { Group } from 'three';
import type { Part } from '../contract.ts';
import { groundHeight, PLACES } from '../../shared/plan.ts';
import { lines } from '../game/lines.ts';
import { timber } from './flop-signs.ts';

export function buildWishSign(): Part {
  const group = new Group(), T = PLACES.wishTree, x = T.x - 2.7, z = T.z + 2.9, y = groundHeight(x, z);
  // Turned towards the landing and the pond, where people come from.
  group.add(timber([x, y + 1.55, z], -0.62, lines.wish.sign).group);
  return { group, solids: [{ x, z, r: 0.35, y0: y - 1, y1: y + 2.4 }], lamps: [{ x: x - 0.5, y: y + 2.6, z: z + 0.7, radius: 5.5, color: [1.6, 0.86, 0.36], phase: 0.5 }] };
}
