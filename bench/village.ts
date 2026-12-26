// The village under the real light, with plain stand-ins for the tree, the dam and the pond so the framing is honest.
import { Mesh } from 'three';
import { makeBench, ready } from './_bench.ts';
import type { View } from './_bench.ts';
import { Kit, WOOD } from '../src/engine/kit.ts';
import { makeRidges } from '../src/engine/sky.ts';
import { paint } from '../src/engine/paint.ts';
import { U } from '../src/engine/uniforms.ts';
import { buildVillage } from '../src/town/village.ts';
import { buildWild } from '../src/town/wild.ts';
import { DAM, damPoint, groundHeight, PLACES, TREE, trunkRadius } from '../shared/plan.ts';
import { POND } from '../shared/pond.ts';
import { Beaver } from '../src/play/beaver.ts';
import type { Part } from '../src/contract.ts';

const views: Record<string, View> = {
  northwest: { from: [0, 3.4, 12.6], to: [-14, 2.6, -1.5], hour: 0.5 },
  north: { from: [0, 3.4, 12.6], to: [-3, 3.0, -8], hour: 0.5 },
  walk: { from: [-6.2, 1.9, 5.2], to: [-17.5, 2.2, -1.2], hour: 0.5 },
  porch: { from: [-10.6, 1.8, -1.6], to: [-18, 2.5, -2.6], hour: 0.5 },
  inside: { from: [-13.0, 1.75, 2.7], to: [-20.6, 1.35, 1.6], hour: 0.5 },
  roof: { from: [-9.5, 8.5, 9.5], to: [-19.5, 4.2, -1.4], hour: 0.3 },
  back: { from: [-31, 5, -12], to: [-20, 3, -1.5], hour: 0.3 },
  fire: { from: [-7.4, 1.7, 7.6], to: [-12.6, 0.8, 3.8], hour: 0.72 },
  bridge: { from: [4.2, 1.9, 21.5], to: [9.6, 0.5, 15.2], hour: 0.5 },
  steward: { from: [-12.35, 1.75, 9.75], to: [-14.6, 1.45, 9.75], hour: 0.5, fov: 40 },
  bramble: { from: [-13.5, 2.05, 9.6], to: [-14.6, 1.93, 9.8], hour: 0.5, fov: 34 },
  bench: { from: [-15.2, 1.5, 2.3], to: [-19.4, 0.75, 1.4], hour: 0.5, fov: 40 },
  wish: { from: [7.0, 1.9, -1.2], to: [12.8, 2.3, -6.6], hour: 0.5 },
  sign: { from: [5.2, 1.7, 14.2], to: [5.7, 1.2, 8.6], hour: 0.5 },
  perch: { from: [-5.0, 1.5, 11.4], to: [-6.8, 1.0, 9.4], hour: 0.5 },
  west: { from: [-14, 2.2, 6], to: [-27.5, 6.5, 17], hour: 0.5 },
  east: { from: [13, 2.2, 8], to: [29, 6.5, 15.5], hour: 0.5 },
  over: { from: [14, 9, 30], to: [-8, 1.5, 0], hour: 0.5 },
  square: { from: [-2.6, 6.2, 3.0], to: [-12, 0, -0.5], hour: 0.3 },
};
for (const v of Object.values(views)) v.fov ??= innerWidth < innerHeight ? 66 : 52;
const stage = makeBench(views);

const wild = buildWild();
stage.scene.add(wild.group, makeRidges([{ radius: 210, height: 46, seed: 3, color: '#4f7a4c' }, { radius: 330, height: 92, seed: 8, color: '#5a7f7a' }, { radius: 520, height: 170, seed: 21, color: '#6f8fa8' }]));
stage.before.push(() => wild.drawWater(stage.gl, stage.scene, stage.camera));
stage.onTick((dt, time) => wild.tick?.(dt, time));

// `--query town` swaps the stand-ins for the other builders' real work.
const whole = new URLSearchParams(location.search).has('town');
if (whole) {
  const [{ buildDam }, { buildPond }, { buildTree }, { buildFlume }] = await Promise.all([import('../src/town/dam.ts'), import('../src/town/pond.ts'), import('../src/town/almost.ts'), import('../src/town/flume.ts')]);
  for (const part of [buildDam(), buildPond(), buildTree(), buildFlume()] as Part[]) { stage.scene.add(part.group); stage.lamps.push(...(part.lamps ?? [])); stage.onTick((dt, time) => part.tick?.(dt, time)); }
}
const stand = new Kit(3), bark = { color: '#6e4c37', kind: 'bark' as const, moss: 0.3 };
stand.tube(Array.from({ length: 24 }, (_, i): [number, number, number] => [TREE.x, i * 1.9 - 1, TREE.z]), (t, a) => trunkRadius(t * 43.7) * (1 + 0.08 * Math.sin(a * 7)), bark, 30, false);
for (let i = 0; i < 120; i++) { const a = DAM.west + (i / 119) * (DAM.east - DAM.west); stand.log(damPoint(a, DAM.inner + 0.6, -1), damPoint(a + 0.01, DAM.inner + 0.9, DAM.crest + (i % 3) * 0.3), 0.62, 0.5, { color: i % 4 ? WOOD.dark : WOOD.oak, kind: 'bark', moss: 0.35 }, 8); }
for (let i = 0; i < 40; i++) { const a = (i / 40) * Math.PI * 2; stand.log([Math.sin(a) * POND.b, -0.4, Math.cos(a) * POND.a], [Math.sin(a) * POND.b, POND.rim, Math.cos(a) * POND.a], 0.3, 0.28, bark, 8); }
stand.turned([[0, 0], [1, 0]], { color: '#1d4d58', kind: 'wet' }, 30);
const solid = new Mesh(stand.build(), paint());
solid.castShadow = solid.receiveShadow = true;
if (!whole) stage.scene.add(solid);

// Real townsfolk, for scale and company.
for (const [x, y, z, yaw, fur, scarf] of [[-10.1, 0.2, 1.5, -2.2, 0, '#c8553d'], [-17.6, 0.13, 1.7, 1.4, 3, '#3c4a86'], [8.1, 1.05, 15.5, 1.5, 5, '#d98a3c'], [-12.4, 0.5, 6.7, Math.PI, 1, '#5d7a3a']] as const) {
  const b = new Beaver({ fur, scarf });
  b.group.position.set(x, groundHeight(x, z) * (y > 1 ? 0 : 1) + y - (x === -10.1 ? 0.2 : 0), z); b.group.rotation.y = yaw;
  stage.scene.add(b.group);
  stage.onTick((dt) => b.update(dt, { mode: 'stand', speed: 0, vy: 0, charge: 0, lean: 0, turn: 0, wet: 0 }));
}

const t0 = performance.now();
const village = buildVillage();
const built = Math.round(performance.now() - t0);
village.wishTags(26);
stage.scene.add(village.group);
stage.lamps.push(...(village.lamps ?? []));
stage.onTick((dt, t) => village.tick?.(dt, t));

let tris = 0, calls = 0;
village.group.traverse((o) => { const m = o as Mesh; if (m.isMesh) { calls++; const r = m.geometry.drawRange, n = m.geometry.index?.count ?? 0; tris += Math.min(n, r.count) / 3; } });
Object.assign(window, { village, U, report: { built, tris: Math.round(tris), calls, parts: village.group.children.map((c) => `${c.name}:${Math.round(((c as Mesh).geometry?.index?.count ?? 0) / 3)}`) } });
U.uPlayer.value.set(PLACES.fire.x + 5, 0, PLACES.fire.z);
ready(stage, 'northwest');
