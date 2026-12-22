// The Almost on its own, with stand-ins for whatever other people are building round it.
import { Color, Mesh, MeshBasicMaterial, ShaderMaterial } from 'three';
import type { Material } from 'three';
import { makeBench, ready } from './_bench.ts';
import type { View } from './_bench.ts';
import { Kit, WOOD } from '../src/engine/kit.ts';
import { makeGrass, makeLand } from '../src/engine/land.ts';
import { paint } from '../src/engine/paint.ts';
import { makeRidges } from '../src/engine/sky.ts';
import { rng, smoothstep } from '../src/engine/noise.ts';
import { U } from '../src/engine/uniforms.ts';
import { buildTree } from '../src/town/almost.ts';
import { BELL, BOOM, DAM, RIDE_LENGTH, TREE, damPoint, groundHeight, rideAt } from '../shared/plan.ts';
import type { P3 } from '../shared/plan.ts';
import { bite, plainLog } from '../shared/log.ts';
import { POND, SLOTS } from '../shared/pond.ts';
import type { Band } from '../shared/protocol.ts';

const query = new URLSearchParams(location.search);
// What a rider sees going past the balcony: the game's own ride camera.
const eye = rideAt(63.5).at, ahead = rideAt(73.1).at;
const views: Record<string, View> = {
  pond: { from: [0, 3.4, 12.6], to: [1, 9, -23], hour: 0.5 },
  play: { from: [0, 3.35, 12.7], to: [0.7, 5.0, -20], hour: 0.5 },
  far: { from: [0, 6, 60], to: [1, 20, -23], hour: 0.5 },
  bite: { from: [-1.5, 13.6, -5.5], to: [2.6, 16.4, -23], hour: 0.5 },
  ledge: { from: [8.4, 15.2, -15.6], to: [2.9, 14.5, -21.4], hour: 0.5 },
  back: { from: [-3.6, 15.6, -30.6], to: [2.2, 15.6, -22.4], hour: 0.5 },
  root: { from: [-5.4, 1.9, -10.6], to: [-1.2, 1.4, -17], hour: 0.5 },
  balcony: { from: [eye[0], eye[1] + 1.75, eye[2]], to: [ahead[0] * 0.8, (ahead[1] + 0.65) * 0.8 + 0.6, ahead[2] * 0.8 + 1.2], fov: 72, hour: 0.5 },
  porch: { from: [-3.4, 9.6, -7.2], to: [0.6, 9.9, -17.5], hour: 0.5 },
  foot: { from: [-1.5, 1.7, -8.2], to: [2.2, 2.9, -20], hour: 0.5 },
  hollow: { from: [13.6, 2.2, -8.4], to: [8.6, 1.4, -16], hour: 0.5 },
  up: { from: [-3.4, 1.7, -9.5], to: [2.6, 21, -22], hour: 0.5 },
  crest: { from: [-14, 16.4, -33.5], to: [3, 17.5, -22], hour: 0.5 },
  crown: { from: [-30, 24, 14], to: [2, 31, -23], hour: 0.3 },
};
for (const v of Object.values(views)) v.fov ??= innerWidth < innerHeight ? 66 : 52;
const stage = makeBench(views);

const land = makeLand({ half: 90, height: groundHeight, cover: (x, z) => {
  const path = 1 - smoothstep(1.2, 2.6, Math.abs(x - 0.9 + Math.sin(z * 0.3) * 0.6) + (z < -16 || z > 30 ? 9 : 0)), pond = smoothstep(1.5, 1.2, Math.hypot(x / (POND.b + 1.4), z / (POND.a + 1.4)));
  return [Math.max(0, 1 - path * 1.3 - pond), path, pond, 0];
} });
stage.scene.add(land.mesh, makeGrass(), makeRidges([{ radius: 210, height: 46, seed: 3, color: '#4f7a4c' }, { radius: 330, height: 92, seed: 8, color: '#5a7f7a' }, { radius: 520, height: 170, seed: 21, color: '#6f8fa8' }]));

const kit = new Kit(5);
for (let i = 0; i < 200; i++) { const a = -1.45 + (i / 199) * 2.9, p = damPoint(a, DAM.inner, 0); kit.log([p[0], -1, p[2]], [p[0], DAM.crest - 0.4 + kit.r(0, 1), p[2]], 0.36, 0.33, { color: i % 5 ? WOOD.dark : WOOD.oak, kind: 'bark', moss: 0.4 }, 7); }
const step = 0.8;
for (let s = 0; s + step < RIDE_LENGTH; s += step) {
  const p = rideAt(s + step / 2), yaw = Math.atan2(p.dir[0], p.dir[2]), pitch = -Math.asin(p.dir[1]);
  kit.at(...p.at, yaw, () => {
    kit.board(0, -0.32, 0, 1.1, 0.08, step * 1.04, { color: WOOD.oak, kind: 'wood' });
    for (const k of [-1, 1]) kit.at(k * 0.66, -0.05, 0, 0, () => kit.board(0, 0, 0, 0.09, 0.62, step * 1.04, { color: WOOD.oak, kind: 'wood' }), 0, -k * 0.35);
    kit.board(0, -0.2, 0, 0.95, 0.03, step * 1.04, { color: '#8fd4da', kind: 'glow', glow: 0.35 });
  }, pitch);
}
kit.beam(BOOM.from, BOOM.to, BOOM.width, 0.16, { color: WOOD.oak, kind: 'wood' });
kit.tube([[BELL.x, BELL.rope, BELL.z], [BELL.x, BELL.lip + 1, BELL.z]], 0.04, { color: WOOD.pale, kind: 'cloth' }, 6);
kit.turned([[0.56, 0], [0.48, 0.12], [0.36, 0.6], [0.16, 0.95], [0.02, 1.0]], { color: '#d9a441', kind: 'brass' }, 16, BELL.x, BELL.lip, BELL.z);
kit.turned([[POND.b, POND.water - 0.05], [0.01, POND.water - 0.04]], { color: '#1f6a78', kind: 'wet' }, 40);
const stand = new Mesh(kit.build(), paint());
stand.castShadow = stand.receiveShadow = true;
stage.scene.add(stand);

const began = performance.now(), tree = buildTree(), took = performance.now() - began;
stage.scene.add(tree.group);
stage.lamps.push(...(tree.lamps ?? []));
stage.onTick((dt, t) => tree.tick?.(dt, t));

const rand = rng(6);
const band = (n: number): Band => ({ n, at: 0, logs: Array.from({ length: SLOTS }, (_, slot) => {
  let log = plainLog(Math.floor(rand() * 6));
  for (let k = 0; k < 9; k++) log = bite(log, 0.15 + rand() * 0.7, 6 + rand() * 13);
  return { id: `${n}.${slot}`, slot, log, by: 'bench', mark: Math.floor(rand() * 360), at: 0 };
}) });
const bands = Number(query.get('bands') ?? 3);
tree.setBands(Array.from({ length: bands }, (_, n) => band(n)));

// Solid black, to judge the outline before the colour.
const blacken = (): void => stage.scene.traverse((o) => {
  const m = o as Mesh, mat = m.material as Material | undefined;
  if (!mat) return;
  if (o.name === 'sky') m.material = new ShaderMaterial({ side: 1, depthTest: false, depthWrite: false, vertexShader: 'void main() { gl_Position = (projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0)).xyww; }', fragmentShader: 'void main() { gl_FragColor = vec4(1.0); }' });
  else if (o.name === 'grass' || o.name === 'ridges' || o.parent?.name === 'ridges' || o.name === 'drift') o.visible = false;
  else if (mat instanceof ShaderMaterial) mat.fragmentShader = mat.fragmentShader.replace(/gl_FragColor = vec4\(air[^;]*;/, 'gl_FragColor = vec4(vec3(0.0), a);'), mat.needsUpdate = true;
  else m.material = new MeshBasicMaterial({ color: new Color(0, 0, 0) });
});
if (query.has('black')) { blacken(); stage.picture.grade.bloom = 0; stage.picture.grade.rays = 0; }

const triangles = (): Record<string, number> => {
  const out: Record<string, number> = {};
  tree.group.traverse((o) => { const m = o as Mesh & { count?: number }; if (m.geometry) out[m.name || `part${Object.keys(out).length}`] = Math.round(((m.geometry.index?.count ?? 0) / 3) * (m.count ?? (m.geometry as { instanceCount?: number }).instanceCount ?? 1)); });
  return out;
};
Object.assign((window as unknown as { bench: object }).bench, { tree, U, report: () => ({ took: Math.round(took), triangles: triangles() }) });
U.uPlayer.value.set(0, 0.7, 9);
ready(stage, 'pond');
