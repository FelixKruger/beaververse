// The wild with the real buildings in it, to see how the parts sit together.
import { makeBench, ready } from './_bench.ts';
import { U } from '../src/engine/uniforms.ts';
import { buildTree } from '../src/town/almost.ts';
import { buildDam } from '../src/town/dam.ts';
import { buildFlume } from '../src/town/flume.ts';
import { buildPond } from '../src/town/pond.ts';
import { buildVillage } from '../src/town/village.ts';
import { buildWild } from '../src/town/wild.ts';
import { SPOTS } from '../shared/plan.ts';

const stage = makeBench({
  pondNorth: { from: [0, 3.4, 12.6], to: [0, 3.2, 0], hour: 0.5 },
  pondSouth: { from: [0, 3.4, -1], to: [0, 2.2, 14], hour: 0.5 },
  creek: { from: [-2.6, 3.0, 17.5], to: [3.4, 0.4, 28], hour: 0.5 },
  crest: { from: [-9, 17.4, -36], to: [6, 4, 20], hour: 0.5 },
  crestNorth: { from: [6, 17.4, -34], to: [0, 15, -80], hour: 0.5 },
  square: { from: [-3, 3.4, 13], to: [-13, 1.2, 2], hour: 0.5 },
  bridge: { from: [4.4, 3.2, 11.6], to: [11.5, 0, 17.5], hour: 0.5 },
  bite: { from: [2, 14.6, -18], to: [0, 5, 14], hour: 0.5 },
  west: { from: [-12, 3.2, 9], to: [-27, 4, 17], hour: 0.5 },
  back: { from: [-6, 3.2, 36], to: [0, 9, 0], hour: 0.5 },
  valley: { from: [0.5, 3.4, 47], to: [2, 1.6, 70], hour: 0.5 },
  deep: { from: [-14, 3.6, 34], to: [-32, 4.5, 38], hour: 0.5 },
  east: { from: [15, 3.2, 14], to: [30, 3.6, 22], hour: 0.5 },
  overflow: { from: [4.4, 3.2, 13.5], to: [9.5, 0.4, 4], hour: 0.5 },
  hem: { from: [-17, 3.2, -10], to: [-27, 1.6, -21], hour: 0.5 },
  ride: { from: [-3, 9.6, -13], to: [2, 3, 20], hour: 0.5 },
  wall: { from: [22, 3, 4], to: [36, 3, -10], hour: 0.5 },
});
const parts = [buildFlume(), buildPond(), buildTree(), buildDam(), buildVillage()], t0 = performance.now(), wild = buildWild();
Object.assign(window, { buildMs: Math.round(performance.now() - t0), wildGroup: wild.group, wildSolids: wild.solids, spots: SPOTS, others: parts.flatMap((p) => p.solids ?? []), decks: parts.flatMap((p) => p.decks ?? []) });
for (const p of [...parts, wild]) { stage.scene.add(p.group); if (p.lamps) stage.lamps.push(...p.lamps); if (p.tick) stage.onTick(p.tick); }
stage.before.push(() => wild.drawWater(stage.gl, stage.scene, stage.camera));
U.uPlayer.value.set(0, 0.95, 7);
ready(stage, 'pondNorth');
