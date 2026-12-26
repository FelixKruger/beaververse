// A plain stand-in for the town, made from the same plan: ground, pond, creek, dam, trunk and a few lamps in the right
// places. It exists so that the night can still take honest pictures on a day when the town itself does not build.
import { Matrix4, Mesh, Quaternion, Vector3 } from 'three';
import { ready } from './_bench.ts';
import { openSpot } from './_night.ts';
import { CREEK_LEVEL, DAM, PLACES, SPOTS, TREE, creekDistance, damPoint, groundHeight, trunkRadius } from '../shared/plan.ts';
import { POND, inPond } from '../shared/pond.ts';
import { Kit, WOOD, curve } from '../src/engine/kit.ts';
import { canopy, canopyGeometry } from '../src/engine/foliage.ts';
import { makeGrass, makeLand } from '../src/engine/land.ts';
import { makeRidges } from '../src/engine/sky.ts';
import { Water } from '../src/engine/water.ts';
import { paint } from '../src/engine/paint.ts';
import { rng, smoothstep } from '../src/engine/noise.ts';
import { U } from '../src/engine/uniforms.ts';

const { stage, spot } = openSpot((x, z, y) => (y > 1 ? y : groundHeight(x, z))), kit = new Kit(7), rand = rng(5);
const land = makeLand({ half: 96, height: groundHeight, cover: (x, z, y) => {
  const bare = Math.min(...SPOTS.map((s) => Math.hypot(x - s.at[0], z - s.at[2]) / (0.8 + s.size * 0.42))), path = 1 - smoothstep(0.7, 1.5, bare), shore = 1 - smoothstep(0.8, 2.4, creekDistance(x, z));
  return [inPond(x, z, 1.2) ? 0 : Math.max(0, 1 - path - shore), path, 0, shore];
} }, 512, CREEK_LEVEL);
const creek = new Water({ level: CREEK_LEVEL, half: 96, flow: () => [0.1, 0.8, 0.1] }), pond = new Water({ level: POND.water, half: 9, flow: () => [0, 0.05, 0] });
pond.mesh.visible = Math.hypot(spot.at[0], spot.at[2]) < 24;
stage.scene.add(land.mesh, makeGrass(), creek.mesh, makeRidges([{ radius: 230, height: 50, seed: 3, color: '#4f7a4c' }, { radius: 420, height: 110, seed: 8, color: '#5a7f7a' }]));
stage.before.push(() => creek.drawMirror(stage.gl, stage.scene, stage.camera));

const bark = { color: '#7a5a43', kind: 'bark', moss: 0.35 } as const, honey = { color: WOOD.honey, kind: 'wood', moss: 0.2, vary: 0.2 } as const;
kit.turned(Array.from({ length: 30 }, (_, i) => { const y = (i / 29) * 38; return [trunkRadius(y), y] as [number, number]; }), bark, 28, TREE.x, 0, TREE.z);
for (let a = DAM.west; a < DAM.east; a += 0.021) { const p = damPoint(a, DAM.inner), lean = damPoint(a, DAM.inner + 1.4, DAM.crest); kit.log([p[0], -0.6, p[2]], lean, 0.46, 0.38, { ...bark, vary: 0.25 }, 7); }
for (let i = 0; i < 46; i++) { const a = (i / 46) * Math.PI * 2, x = Math.cos(a) * (POND.b + 0.3), z = Math.sin(a) * (POND.a + 0.3); kit.log([x, -0.3, z], [x, POND.rim + rand() * 0.15, z], 0.3, 0.27, honey, 8); }
const trees: Matrix4[] = [];
for (let n = 0; n < 60; n++) {
  const a = 1.75 + rand() * 2.8, d = 36 + rand() * 42, x = DAM.x + Math.sin(a) * d, z = DAM.z - Math.cos(a) * d, s = 0.9 + rand() * 0.7, y = groundHeight(x, z);
  if (creekDistance(x, z) < 5 || SPOTS.some((q) => Math.hypot(q.at[0] - x, q.at[2] - z) < 9)) continue;
  trees.push(new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), rand() * 6.28), new Vector3(s, s, s)));
  kit.tube(curve([[x, y - 0.5, z], [x + 0.1, y + 3 * s, z], [x, y + 7 * s, z]], 4), (t) => s * (0.42 - 0.26 * t), bark, 8, false);
}
const puffs = Array.from({ length: 8 }, (_, i) => ({ c: [i ? Math.cos(i) * 2.1 : 0, 6.4 + rand() * 2, i ? Math.sin(i) * 2.1 : 0] as [number, number, number], r: 1.7 + rand() * 0.8 }));
stage.scene.add(canopy(canopyGeometry(puffs, { leaf: 'broad', dark: '#234a2a', mid: '#4f8a34', light: '#b7c94a', size: 1.15, density: 1.5 }), 'broad', trees));

/** What a high or hanging spot is attached to. */
const [x, y, z] = spot.at;
if (spot.hangs) { kit.log([x - 0.5, 0, z - 2.6], [x - 0.3, y + 1.4, z - 1.9], 0.3, 0.2, bark); kit.log([x - 0.3, y + 1.1, z - 2], [x + 0.03, y + 0.05, z + 0.12], 0.14, 0.09, bark); }
else if (y > 1) kit.block(x, y - 0.16, z, spot.size * 1.6, 0.3, spot.size * 1.6, honey);
// One lamp by the thing, as every spot in town has, and the fire.
const side = spot.yaw + 1.5, lamp: [number, number] = [x + Math.sin(side) * (spot.size * 0.7 + 0.9), z + Math.cos(side) * (spot.size * 0.7 + 0.9)], foot = y > 1 ? y : groundHeight(...lamp);
if (!spot.hangs) { kit.log([lamp[0], foot - 0.3, lamp[1]], [lamp[0], foot + 2.2, lamp[1]], 0.09, 0.07, bark, 7); kit.lantern(lamp[0], foot + 2.5, lamp[1], 0.9, 0.1); }
stage.lamps.push({ x: lamp[0], y: foot + 2.2, z: lamp[1], radius: 8, color: [1.5, 0.78, 0.28], phase: 0 }, { x: PLACES.fire.x, y: 1, z: PLACES.fire.z, radius: 11, color: [1.8, 0.7, 0.2], phase: 0 });

const solid = new Mesh(kit.build(), paint());
solid.castShadow = solid.receiveShadow = true;
stage.scene.add(solid, pond.mesh);
U.uPlayer.value.set(x, -99, z);
ready(stage, 'here');
