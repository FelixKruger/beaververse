// The fingerpost by the dock, on a piece of the dam.
import { makeBench, ready } from './_bench.ts';
import { buildDam } from '../src/town/dam.ts';
import { buildFriends, POST } from '../src/town/friends.ts';
import type { P3 } from '../shared/plan.ts';

const near = (x: number, y: number, z: number): P3 => [POST[0] + x, POST[1] + y, POST[2] + z];
const stage = makeBench({
  front: { from: near(1.6, 2.1, 4.4), to: near(0, 2.05, 0), hour: 0.5 },
  walkup: { from: near(5.5, 2.6, 5.5), to: near(0, 1.7, 0), hour: 0.5 },
  boat: { from: near(-3.4, 2.4, -4), to: near(0, 2.1, 0), hour: 0.5 },
  night: { from: near(1.6, 2.1, 4.4), to: near(0, 2.05, 0), hour: 0.72 },
});
const dam = buildDam(), post = buildFriends();
stage.scene.add(dam.group, post.group);
if (dam.lamps) stage.lamps.push(...dam.lamps);
ready(stage, 'front');
