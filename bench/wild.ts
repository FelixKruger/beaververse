// The growing half of the world, with plain stand-ins for the dam, the tree and the pond so the pictures can be judged whole.
import { DoubleSide, Mesh, MeshLambertMaterial, SphereGeometry } from 'three';
import { makeBench, ready } from './_bench.ts';
import { Kit, WOOD } from '../src/engine/kit.ts';
import { makeTufts, Plant } from '../src/engine/land.ts';
import type { PlantName } from '../src/engine/land.ts';
import { paint } from '../src/engine/paint.ts';
import { U } from '../src/engine/uniforms.ts';
import { Water } from '../src/engine/water.ts';
import { buildWild } from '../src/town/wild.ts';
import { DAM, damPoint, LAKE, PLACES, TREE, trunkRadius } from '../shared/plan.ts';
import { POND } from '../shared/pond.ts';

const stage = makeBench({
  pondNorth: { from: [0, 3.4, 12.6], to: [0, 2.6, 0], hour: 0.5 },
  pondSouth: { from: [0, 3.4, -1], to: [0, 2.2, 14], hour: 0.5 },
  creek: { from: [-2.6, 3.0, 17.5], to: [3.4, 0.4, 28], hour: 0.5 },
  woods: { from: [-6.5, 2.6, 27], to: [-15, 2.6, 40], hour: 0.5 },
  low: { from: [-5.5, 0.75, 20.5], to: [-1.5, 0.9, 32], hour: 0.5 },
  crest: { from: [0, 16, -36], to: [0, 6, 20], hour: 0.5 },
  crestNorth: { from: [0, 16.4, -36], to: [0, 16, -80], hour: 0.5 },
  square: { from: [-9.5, 2.8, 11.5], to: [-13, 0.6, 2], hour: 0.5 },
  bridge: { from: [4.4, 2.8, 12.2], to: [11.5, 0, 17.5], hour: 0.5 },
  west: { from: [-14, 3, 18], to: [-30, 2.4, 24], hour: 0.5 },
  clump: { from: [-7.2, 1.7, 13.4], to: [-10.4, 0.7, 17.2], hour: 0.5 },
  stump: { from: [5.7, 1.5, 22.0], to: [3.3, 0.4, 19.4], hour: 0.5 },
  mush: { from: [-8.7, 0.95, 14.7], to: [-8.2, 0.12, 16.7], hour: 0.5 },
  fern: { from: [-9.0, 1.4, 21.4], to: [-10.6, 0.5, 18.4], hour: 0.3 },
  plants: { from: [0, 62.2, 7.5], to: [0, 62.2, 0], hour: 0.3 },
  above: { from: [0, 70, 52], to: [0, 0, 14], hour: 0.3 },
});
const t0 = performance.now(), wild = buildWild();
Object.assign(window, { buildMs: Math.round(performance.now() - t0), wildGroup: wild.group });
stage.scene.add(wild.group);

const kit = new Kit(2), rows = 20;
for (let i = 0; i <= 64; i++) {
  const a = DAM.west + (i / 64) * (DAM.east - DAM.west);
  for (let j = 0; j < rows; j++) { const p = damPoint(a, DAM.foot + 0.6 + (j / rows) * 1.2, (j + 0.5) * (DAM.crest / rows)); kit.at(p[0], p[1], p[2], -a, () => kit.block(0, 0, 0, 2.3, 0.72, 0.8, { color: j % 3 ? WOOD.oak : WOOD.dark, kind: 'bark', moss: 0.5, vary: 0.2 })); }
  const top = damPoint(a, 42.6, DAM.crest - 0.15); kit.at(top[0], top[1], top[2], -a, () => kit.block(0, 0, 0, 2.3, 0.3, 4, { color: WOOD.honey, kind: 'wood', vary: 0.2 }));
}
kit.at(TREE.x, 0, TREE.z, 0, () => kit.turned(Array.from({ length: 30 }, (_, i) => [trunkRadius((i / 29) * 34), (i / 29) * 34] as [number, number]), { color: '#7a5a43', kind: 'bark', moss: 0.3 }, 40));
for (let i = 0; i < 40; i++) { const a = (i / 40) * 6.283, x = Math.cos(a) * (POND.b + 0.25), z = Math.sin(a) * (POND.a + 0.25); kit.log([x, -0.3, z], [x, POND.rim, z], 0.32, 0.3, { color: WOOD.oak, kind: 'bark' }); }
kit.at(PLACES.workshop.x, 1.8, PLACES.workshop.z, PLACES.workshop.yaw, () => kit.block(0, 0, 0, PLACES.workshop.w, 3.6, PLACES.workshop.d, { color: WOOD.oak, kind: 'wood' }));
for (const e of [PLACES.westElder, PLACES.eastElder]) kit.log([e.x, -0.5, e.z], [e.x, 9, e.z], 1.5, 0.9, { color: '#7a5a43', kind: 'bark', moss: 0.4 });
for (const [x, y, z, phase] of [[-5.6, 2.6, 12.6, 0.5], [6.2, 2.4, 13.4, 0.5], [-12.4, 2.7, 1.4, 0.55], [12.9, 2.2, 17.0, 0.6], [-9.2, 2.3, 32.5, 0.8], [11, 2.6, -4.4, 0.6], [-1.6, 2.4, 25, 0.7]] as const) {
  kit.log([x + 0.45, -0.4, z], [x + 0.4, y + 0.5, z], 0.11, 0.09, { color: WOOD.dark, kind: 'bark' }); kit.lantern(x, y + 0.2, z, 0.9, phase);
  stage.lamps.push({ x, y, z, radius: 8, color: [1.5, 0.78, 0.28], phase });
}
const solid = new Mesh(kit.build(), paint());
solid.castShadow = solid.receiveShadow = true;
const crown = new Mesh(new SphereGeometry(TREE.crown, 24, 12).scale(1, 0.55, 1).translate(TREE.x, 33, TREE.z), new MeshLambertMaterial({ color: '#3f6b33', side: DoubleSide }));
crown.castShadow = true;
const pond = new Water({ level: POND.water, half: 96, span: 16, flow: () => [0, 0, 0], mirror: false }), lake = new Water({ level: LAKE.level, half: 96, flow: () => [0.1, 0, 0], span: 420, offset: [0, -245], mirror: false });
pond.mesh.scale.set((POND.b / 8) * 0.98, 1, 0.98);
stage.scene.add(solid, crown, pond.mesh, lake.mesh);
stage.before.push(() => wild.drawWater(stage.gl, stage.scene, stage.camera));
// Every painted plant side by side, high in the sky, to judge the brushwork.
stage.scene.add(makeTufts((Object.keys(Plant) as PlantName[]).map((plant, i) => ({ x: ((i % 8) - 3.5) * 1.55, y: 62.2 + (i < 8 ? 0.2 : -1.6), z: 0, plant, wide: 1.45, tall: 1.45, tint: Plant[plant] > 3 && Plant[plant] !== 7 && Plant[plant] !== 9 && Plant[plant] < 12 ? [1, 1, 1] : [0.2, 0.55, 0.15] }))));
U.uPlayer.value.set(0, 0.95, POND.f);
ready(stage, 'pondNorth');
