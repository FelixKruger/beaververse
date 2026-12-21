// The proving ground: river, bank, stones, timber, lamps and trees under the real light.
import { Matrix4, Mesh, Quaternion, Vector3 } from 'three';
import { makeBench, ready } from './_bench.ts';
import { Kit, WOOD, curve, sag } from '../src/engine/kit.ts';
import { canopy, canopyGeometry } from '../src/engine/foliage.ts';
import { makeGrass, makeLand } from '../src/engine/land.ts';
import { makeRidges } from '../src/engine/sky.ts';
import { Water, makeFall } from '../src/engine/water.ts';
import { paint } from '../src/engine/paint.ts';
import { fbm, rng, smoothstep } from '../src/engine/noise.ts';
import { U } from '../src/engine/uniforms.ts';

const stage = makeBench({
  bank: { from: [-9, 3.2, 14], to: [2, 1.6, -4], hour: 0.3 },
  low: { from: [-2, 1.1, 9], to: [5, 1.4, -10], hour: 0.3 },
  dusk: { from: [-9, 3.2, 14], to: [2, 1.6, -4], hour: 0.5 },
  night: { from: [-9, 3.2, 14], to: [2, 1.6, -4], hour: 0.72 },
  detail: { from: [-5.4, 1.7, 5.2], to: [-2.2, 0.8, 1.2], hour: 0.3 },
});
const river = (z: number) => Math.sin(z * 0.045) * 9 + 6;
const height = (x: number, z: number) => {
  const d = Math.abs(x - river(z)), hill = fbm(x * 0.03 + 9, z * 0.03, 2, 4);
  return -1.9 + smoothstep(3.5, 9.5, d) * 2.5 + smoothstep(9, 60, d) * hill * 13 + fbm(x * 0.2, z * 0.2, 7, 3) * 0.35 * smoothstep(6, 10, d);
};
const land = makeLand({ half: 90, height, cover: (x, z, y) => {
  const path = 1 - smoothstep(0.6, 2.0, Math.abs(x - river(z) + 11 + Math.sin(z * 0.2) * 0.8)), shore = smoothstep(0.55, 0.05, y);
  return [Math.max(0, 1 - path * 1.3 - shore) * smoothstep(0.1, 0.5, y), path, 0, shore];
} });
stage.scene.add(land.mesh, makeGrass(), makeRidges([{ radius: 210, height: 46, seed: 3, color: '#4f7a4c' }, { radius: 330, height: 92, seed: 8, color: '#5a7f7a' }, { radius: 520, height: 170, seed: 21, color: '#6f8fa8' }]));
const water = new Water({ level: 0, half: 90, flow: (x, z) => { const s = 1.3; return [Math.cos(z * 0.045) * 0.4 * s, s, Math.abs(z + 14) < 2 ? 0.8 : 0.05]; } });
stage.scene.add(water.mesh);
stage.before.push(() => water.drawMirror(stage.gl, stage.scene, stage.camera));

const kit = new Kit(4), rand = rng(9);
for (let i = 0; i < 46; i++) { const z = -44 + i * 1.9, side = rand() < 0.5 ? -1 : 1, x = river(z) + side * (5.2 + rand() * 3), r = 0.35 + rand() * rand() * 1.7; kit.rock(x, height(x, z) + r * 0.12, z, r * 1.2, r * 0.85, r, { color: '#8d8c88', kind: 'stone', moss: 0.75 }); }
// A small footbridge, enough to judge timber, rope and lantern together.
const A = -4.6, B = 11.4, deck = curve([[A, 0.75, 0], [0, 1.35, 0], [river(0), 1.75, 0], [B - 1.5, 1.2, 0], [B + 2.4, 0.85, 0]], 9);
for (let i = 0; i < deck.length; i++) { const p = deck[i]!; kit.at(p[0], p[1], p[2], (kit.r() - 0.5) * 0.06, () => kit.block(0, 0, 0, 0.36, 0.09, 2.3 + kit.r() * 0.2, { color: kit.r() < 0.3 ? WOOD.pale : WOOD.honey, kind: 'wood', moss: 0.15, vary: 0.2 }), 0, Math.atan2((deck[Math.min(deck.length - 1, i + 1)]![1] - deck[Math.max(0, i - 1)]![1]), 0.95)); }
for (const s of [-1, 1]) {
  const posts = [0, 9, 18, 27, 35].map((i) => deck[i]!);
  posts.forEach((p, i) => { kit.log([p[0], p[1] - 1.9, s * 1.12], [p[0], p[1] + 1.05, s * 1.12], 0.13, 0.11, { color: WOOD.dark, kind: 'bark', moss: 0.3 }); if (i) kit.tube(sag([posts[i - 1]![0], posts[i - 1]![1] + 0.86, s * 1.12], [p[0], p[1] + 0.86, s * 1.12], 0.24), 0.035, { color: '#c8a86b', kind: 'cloth' }, 6); });
  const end = posts[s < 0 ? 0 : 4]!;
  kit.beam([end[0], end[1] + 0.9, s * 1.12], [end[0], end[1] + 2.5, s * 1.12], 0.17, 0.17, { color: WOOD.oak, kind: 'wood' });
  kit.beam([end[0], end[1] + 2.4, s * 1.2], [end[0], end[1] + 2.4, s * 0.3], 0.12, 0.12, { color: WOOD.oak, kind: 'wood' });
  kit.lantern(end[0], end[1] + 2.22, s * 0.42, 0.95, 0.1);
  stage.lamps.push({ x: end[0], y: end[1] + 2.0, z: s * 0.42, radius: 9, color: [1.5, 0.78, 0.28], phase: 0 });
}
const solid = new Mesh(kit.build(), paint());
solid.castShadow = solid.receiveShadow = true;
stage.scene.add(solid, makeFall([[river(-40), 9, -46], [river(-40), 8.6, -44.6], [river(-40), 5, -44], [river(-40), 0, -43.6]], 5, [1, 0, 0]));

const trunks = new Kit(12);
const puffs = (seed: number) => { const r = rng(seed), out = [{ c: [0, 7.6, 0] as [number, number, number], r: 2.5 }]; for (let i = 0; i < 7; i++) { const a = i * 0.9 + r(), d = 1.6 + r() * 1.3; out.push({ c: [Math.cos(a) * d, 6 + r() * 2.6, Math.sin(a) * d], r: 1.35 + r() * 0.75 }); } return out; };
const kinds = [
  { leaf: 'broad' as const, dark: '#234a2a', mid: '#4f8a34', light: '#b7c94a', size: 1.15 },
  { leaf: 'broad' as const, dark: '#5c3a1c', mid: '#c07a2a', light: '#f3c14e', size: 1.1 },
  { leaf: 'broad' as const, dark: '#1f4438', mid: '#3c7a4e', light: '#8fbb55', size: 1.25 },
];
kinds.forEach((k, i) => {
  const at: Matrix4[] = [];
  for (let n = 0; n < 42; n++) {
    const z = -70 + rand() * 120, x = river(z) + (rand() < 0.5 ? -1 : 1) * (12 + rand() * 44), s = 0.85 + rand() * 0.8;
    if (Math.hypot(x + 9, z - 14) < 8 || Math.abs(x - river(z) + 11) < 3) continue;
    const y = height(x, z);
    at.push(new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), rand() * 6.28), new Vector3(s, s * (0.9 + rand() * 0.3), s)));
    trunks.tube(curve([[x, y - 0.5, z], [x + 0.1, y + 1.5 * s, z], [x - 0.15 * s, y + 4 * s, z + 0.1], [x, y + 7 * s, z]], 4), (t, a) => s * (0.42 - 0.26 * t + Math.max(0, 0.16 - t) * 2.2 * (0.6 + 0.4 * Math.sin(a * 5))), { color: '#7a5a43', kind: 'bark', moss: 0.35 }, 10, false);
  }
  stage.scene.add(canopy(canopyGeometry(puffs(20 + i), { ...k, density: 1.5, seed: i }), k.leaf, at));
});
const wood = new Mesh(trunks.build(), paint());
wood.castShadow = wood.receiveShadow = true;
stage.scene.add(wood);
U.uPlayer.value.set(-6, height(-6, 6), 6);
ready(stage, 'bank');
