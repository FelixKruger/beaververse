import { makeBench, ready } from './_bench.ts';
import { makeRidges } from '../src/engine/sky.ts';

const stage = makeBench({
  north: { from: [0, 3.4, 12.6], to: [0.6, 14, -40] },
  sunward: { from: [0, 3.4, 0], to: [30, 16, 60] },
  up: { from: [0, 3.4, 0], to: [-20, 40, -40] },
});
stage.scene.add(makeRidges([{ radius: 260, height: 60, seed: 3, color: '#4f7a4c' }, { radius: 420, height: 120, seed: 8, color: '#5a7f7a' }]));
ready(stage, 'north');
