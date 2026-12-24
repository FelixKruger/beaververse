// Every way of getting about in the far valley, frozen into strips: slide, slip, roll, leaf, nest, throw and cloud.
import { Vector3 } from 'three';
import { makeBench, ready } from './_bench.ts';
import type { View } from './_bench.ts';
import { makeLand } from '../src/engine/land.ts';
import { makeRidges } from '../src/engine/sky.ts';
import { Beaver } from '../src/play/beaver.ts';
import type { Pose } from '../src/play/beaver.ts';
import { Leaves, Lie } from '../src/play/leaf.ts';

const N = 8, still: Pose = { mode: 'stand', speed: 0, vy: 0, charge: 0, lean: 0, turn: 0, wet: 0 };
const strip = (z: number, y = 0.5, far = 8.2): View => ({ from: [0, y + 1.5, z + far], to: [0, y, z], hour: 0.3 });
const views: Record<string, View> = {
  slide: strip(0, 0.4), slideBack: { from: [0.6, 1.9, -5.6], to: [0, 0.5, 1], hour: 0.3 }, slideClose: { from: [-1.9, 1.1, 4.6], to: [-3.1, 0.35, 0], hour: 0.3 }, turn: strip(-20, 0.4), brake: strip(-40, 0.4), slip: strip(-60, 0.5), roll: strip(-80, 0.6),
  glide: strip(-100, 1.4), glideBack: { from: [0, 2.6, -107.5], to: [0, 1.3, -100], hour: 0.3 }, glideClose: { from: [1.2, 1.5, -96.8], to: [0.7, 1.35, -100], hour: 0.3 }, nest: strip(-120, 0.7), fling: strip(-140, 1), drift: strip(-160, 0.6), driftClose: { from: [1.6, 1.4, -157.4], to: [0.8, 0.5, -160], hour: 0.3 },
};
const stage = makeBench(views);
stage.scene.add(makeLand({ half: 200, height: () => 0, cover: () => [0, 0.55, 0, 0] }).mesh, makeRidges([{ radius: 230, height: 46, seed: 3, color: '#4f7a4c' }]));
const leaves = new Leaves(); stage.scene.add(leaves.mesh);
function freeze(i: number, z: number, from: Partial<Pose>, to: (t: number) => Partial<Pose>, t: number, yaw = Math.PI / 2, y = 0, gap = 1.75): void {
  const b = new Beaver({ fur: i, scarf: ['#2f6f8f', '#c9493b', '#4f8a4a', '#d9a13a'][i % 4]! }), lie = new Lie(), at = new Vector3((i - (N - 1) / 2) * gap, y, z);
  stage.scene.add(b.group); b.group.position.copy(at); b.group.rotation.y = yaw;
  for (let k = 0; k < 60; k++) { b.group.updateMatrixWorld(true); b.update(1 / 60, { ...still, ...from }); }
  for (let s = 0; s < t; s += 1 / 120) { const p = { ...still, ...to(s) }; lie.pose(b.group, at, yaw, p.mode, p.speed, p.vy, p.lean, 1 / 120); b.group.updateMatrixWorld(true); b.update(1 / 120, p); }
  if (to(t).mode === 'glide') for (let k = 0; k < 40; k++) { leaves.begin(1 / 60, k / 60); held.forEach((h) => leaves.hold(...h)); }
  if (to(t).mode === 'glide') held.push([`b${i}${z}`, true, b.group, to(t).lean ?? 0, to(t).speed ?? 0, to(t).vy ?? 0]);
}
const held: Parameters<Leaves['hold']>[] = [];
for (let i = 0; i < N; i++) {
  freeze(i, 0, { mode: 'run', speed: 5 }, () => ({ mode: 'slide', speed: 3 + i * 2, vy: -1 - i * 0.3 }), [0.04, 0.1, 0.2, 0.5, 0.8, 1.1, 1.4, 1.7][i]!);
  freeze(i, -20, { mode: 'slide', speed: 12 }, () => ({ mode: 'slide', speed: 12, vy: -3, lean: -1 + (i / (N - 1)) * 2 }), 0.7, 0);
  freeze(i, -40, { mode: 'slide', speed: 12 }, (t) => ({ mode: 'slide', speed: 12 - t * 9, vy: -2, charge: 1 }), 0.05 + i * 0.1);
  freeze(i, -60, { mode: 'run', speed: 5 }, () => ({ mode: 'slip', speed: 2, vy: -2 }), 0.3 + i * 0.05);
  freeze(i, -80, { mode: 'slide', speed: 3 }, (t) => (t < 0.7 ? { mode: 'roll', speed: 2.4 } : { mode: 'shake' }), 0.05 + i * 0.11);
  freeze(i, -100, { mode: 'air', vy: -8 }, () => ({ mode: 'glide', speed: 3 + i, vy: i === 7 ? 5 : -2, lean: [0, 0, 0, -0.5, -1, 1, 0.5, 0][i]! }), [0.06, 0.16, 0.5, 1, 1.4, 1.8, 2.2, 2.6][i]!, i < 3 ? Math.PI / 2 : i < 6 ? 0.2 : 2.6, 0.7, 2.3);
  freeze(i, -120, { mode: 'stand' }, () => ({ mode: 'nest' }), 0.15 + i * 0.19, Math.PI / 3);
  freeze(i, -140, { mode: 'nest' }, () => ({ mode: 'fling', speed: 28, vy: 20 - i * 5 }), 0.05 + i * 0.22, Math.PI / 2, 0.6);
  freeze(i, -160, { mode: 'flail', vy: -20 }, () => ({ mode: 'drift', speed: 2 }), 0.1 + i * 0.4, Math.PI / 2, 0.3);
}
let time = 0;
stage.onTick((dt) => { time += dt; leaves.begin(dt, time); for (const h of held) leaves.hold(...h); leaves.end(); });
ready(stage, 'slide');
