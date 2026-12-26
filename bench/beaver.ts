// The hero under the real light: from behind at the play camera, up close, in every mode, and frozen mid-gag.
import { Mesh, MeshBasicMaterial, PlaneGeometry, Vector3 } from 'three';
import { makeBench, ready } from './_bench.ts';
import type { View } from './_bench.ts';
import { Kit, WOOD } from '../src/engine/kit.ts';
import { makeGrass, makeLand } from '../src/engine/land.ts';
import { makeRidges } from '../src/engine/sky.ts';
import { paint } from '../src/engine/paint.ts';
import { smoothstep } from '../src/engine/noise.ts';
import { Beaver, FIT, FURS } from '../src/play/beaver.ts';
import type { Pose } from '../src/play/beaver.ts';
import { makePlonk } from '../src/play/plonk.ts';
import type { PlonkState } from '../src/play/plonk.ts';
import { MODES } from '../shared/protocol.ts';
import type { Mode } from '../shared/protocol.ts';

const row = (i: number, z: number, gap = 1.3): [number, number, number] => [(i - 4) * gap, 0, z];
const views: Record<string, View> = {
  play: { from: [0, 2.0, -4.5], to: [0, 0.85, 1.6], hour: 0.5 },
  side: { from: [-2.1, 1.35, -2.6], to: [0.1, 0.55, 0.1], hour: 0.3 },
  back: { from: [1.0, 1.25, -2.1], to: [0, 0.6, 0], hour: 0.3 },
  front: { from: [0.55, 1.05, 2.0], to: [0, 0.72, 0], hour: 0.3 },
  face: { from: [0.3, 0.98, 1.05], to: [0, 0.86, 0.1], hour: 0.3 },
  paws: { from: [1.0, 1.2, -10.35], to: [0.3, 0.52, -9.4], hour: 0.3 },
  gate: { from: [0.35, 1.75, -13.4], to: [0, 0.5, -9.6], hour: 0.5 },
  under: { from: [0.55, 0.12, -1.6], to: [0.05, 0.3, -0.1], hour: 0.3, fov: 34 },
  feet: { from: [0.55, 0.42, 0.75], to: [0.1, 0.12, 0.05], hour: 0.3 },
  tail: { from: [0.5, 0.75, -1.5], to: [0, 0.3, -0.5], hour: 0.3 },
  modesA: { from: [-1.2, 2.0, -27.2], to: [0, 0.62, -20], hour: 0.3 },
  modesB: { from: [-1.2, 2.0, -38.2], to: [0, 0.62, -31], hour: 0.3 },
  modesC: { from: [1.2, 1.7, -13.0], to: [0, 0.62, -20], hour: 0.3 },
  modesD: { from: [1.2, 1.7, -24.0], to: [0, 0.62, -31], hour: 0.3 },
  slap: { from: [-0.01, 1.7, 46.2], to: [0, 0.6, 40], hour: 0.3 },
  walk: { from: [-0.01, 1.2, 55.4], to: [0, 0.5, 50], hour: 0.3 },
  flop: { from: [-0.01, 1.8, 66.6], to: [0, 0.6, 60], hour: 0.3 },
  shake: { from: [-0.01, 1.8, 76.5], to: [0, 0.6, 70], hour: 0.3 },
  gallop: { from: [-0.01, 1.4, 86.8], to: [0, 0.5, 80], hour: 0.3 },
  waddle: { from: [0.01, 1.9, -53.6], to: [0, 0.55, -60], hour: 0.5 },
  tumble: { from: [-0.01, 2.6, -62.6], to: [0, 1.7, -70], hour: 0.5 },
  flying: { from: [27.5, 2.2, -4.2], to: [30, 3.4, 0], hour: 0.5 },
  ride: { from: [-0.9, 2.0, -34.6], to: [0, 0.6, -30.2], hour: 0.5 },
  water: { from: [51.2, 2.1, -3.6], to: [50, 0.7, 0.2], hour: 0.5 },
  parting: { from: [-0.01, 1.7, -84], to: [0, 0.5, -90], hour: 0.3 },
  plonk: { from: [-39.2, 1.15, 2.6], to: [-40, 0.62, 0], hour: 0.3 },
  plonkBack: { from: [-41.2, 1.2, -2.3], to: [-40, 0.6, 0], hour: 0.3 },
  wooden: { from: [-37.2, 1.1, 2.3], to: [-37.6, 0.62, 0], hour: 0.3 },
  plonks: { from: [-42.6, 2.2, 6.2], to: [-42.6, 0.95, 0], hour: 0.5 },
  furs: { from: [0, 1.5, 106.2], to: [0, 0.6, 100], hour: 0.3 },
  fursBack: { from: [0, 1.7, 93.8], to: [0, 0.6, 100], hour: 0.3 },
};
const stage = makeBench(views);
stage.scene.add(makeLand({ half: 120, height: () => 0, cover: (x, z) => { const p = 1 - 0.35 * smoothstep(0.3, 0.7, Math.sin(x * 1.3) * Math.sin(z * 0.9)); return [0, p, 0, 0]; } }).mesh, makeGrass(), makeRidges([{ radius: 210, height: 46, seed: 3, color: '#4f7a4c' }, { radius: 330, height: 92, seed: 8, color: '#5a7f7a' }]));

const kit = new Kit(3);
for (const [x, z] of [[-2.4, 1.9], [2.5, -1.2], [-2.6, -10.6], [-7.4, -22.5], [7.0, -18.5], [-7.4, -33.5], [7.0, -29.5], [31.6, 1.4], [-38.6, -0.8]] as const) {
  kit.log([x, 0, z], [x + 0.04, 2.3, z], 0.1, 0.08, { color: WOOD.dark, kind: 'bark', moss: 0.3 });
  kit.beam([x, 2.15, z], [x + 0.5, 2.2, z], 0.08, 0.08, { color: WOOD.oak, kind: 'wood' });
  kit.lantern(x + 0.45, 2.1, z, 0.8, 0.1);
  stage.lamps.push({ x: x + 0.45, y: 1.9, z, radius: 7, color: [1.5, 0.78, 0.28], phase: 0 });
}
const props = new Mesh(kit.build(), paint());
props.castShadow = props.receiveShadow = true;
stage.scene.add(props);

const still: Pose = { mode: 'stand', speed: 0, vy: 0, charge: 0, lean: 0, turn: 0, wet: 0 };
const cast: { beaver: Beaver; pose: Pose }[] = [];
function put(at: [number, number, number], yaw: number, pose: Partial<Pose>, fur = 0, scarf = '#2f6f8f', wooden = false): Beaver {
  const beaver = new Beaver({ fur, scarf, wooden });
  beaver.group.position.set(...at); beaver.group.rotation.y = yaw;
  stage.scene.add(beaver.group);
  cast.push({ beaver, pose: { ...still, ...pose } });
  return beaver;
}
/** Run one gag to an exact moment and leave it there. */
function freeze(at: [number, number, number], yaw: number, from: Partial<Pose>, to: (t: number) => Partial<Pose>, t: number): void {
  const beaver = put(at, yaw, {}), last = cast.pop()!;
  for (let i = 0; i < 70; i++) { beaver.group.updateMatrixWorld(true); last.beaver.update(1 / 60, { ...still, ...from }); }
  for (let s = 0; s < t; s += 1 / 120) { beaver.group.updateMatrixWorld(true); beaver.update(1 / 120, { ...still, ...to(s) }); }
}
function giveLog(b: Beaver, radius: number, long: number): void {
  const k = new Kit(9);
  k.log([-long / 2, 0, 0], [long / 2, 0, 0], radius, radius * 0.97, { color: '#8a5f42', kind: 'bark' }, 16);
  const m = new Mesh(k.build(), paint({ local: true }));
  m.castShadow = m.receiveShadow = true;
  b.grip.add(m);
}

const how = new URLSearchParams(location.search), solo = how.get('mode') as Mode | null;
const hero = put([0, 0, 0], 0, { mode: solo ?? 'stand', speed: Number(how.get('speed') ?? 0), charge: Number(how.get('charge') ?? 0), vy: Number(how.get('vy') ?? 0), lean: Number(how.get('lean') ?? 0), wet: Number(how.get('wet') ?? 0) });
if (solo && ['chew', 'carry', 'hold'].includes(solo)) giveLog(hero, solo === 'hold' ? FIT.brace.radius : FIT.log, 1.2);
giveLog(put([0, 0, -10], 0, { mode: 'hold', charge: 0.4, wet: 0.5 }), FIT.brace.radius, 3);
const speeds: Partial<Record<Mode, Partial<Pose>>> = { walk: { speed: 1.6 }, run: { speed: 5.2 }, swim: { speed: 2.4, wet: 1 }, air: { vy: 4 }, flail: { vy: -3 }, ride: { speed: 8, lean: 0.6 }, hold: { charge: 0.3 }, rear: { charge: 1 }, carry: { speed: 1.4 } };
for (const [x, z] of [[-5.4, -62], [5.2, -58], [-6.4, -72], [6.2, -72]] as const) stage.lamps.push({ x, y: 1.9, z, radius: 9, color: [1.5, 0.78, 0.28], phase: 0 });
MODES.forEach((mode, i) => {
  const b = put(row(i % 9, i < 9 ? -20 : -31), 0, { mode, ...speeds[mode] }, i % FURS.length, ['#2f6f8f', '#c9493b', '#4f8a4a', '#d9a13a', '#7a4f9a'][i % 5]!);
  if (mode === 'hold') giveLog(b, FIT.brace.radius, 1.4);
  if (mode === 'chew' || mode === 'carry') giveLog(b, FIT.log, 1.2);
  if (mode === 'air' || mode === 'flail') b.group.position.y = 0.6;
});
[0, 0.03, 0.06, 0.1, 0.16, 0.24, 0.36, 0.6, 1].forEach((t, i) => freeze(row(i, 40, 1.35), Math.PI / 2, { mode: 'rear', charge: 1 }, () => ({ mode: 'slap' }), t));
[0, 1, 2, 3, 4, 5, 6, 7, 8].forEach((i) => freeze(row(i, 50, 1.2), Math.PI / 2, { mode: 'walk', speed: 1.6 }, () => ({ mode: 'walk', speed: 1.6 }), 1 + i * 0.052));
[0, 0.04, 0.12, 0.2, 0.28, 0.38, 0.5, 0.65, 1.5].forEach((t, i) => freeze(row(i, 60, 1.5), Math.PI / 2, { mode: 'flail', vy: -8 }, () => ({ mode: 'flop' }), t));
[0.05, 0.15, 0.25, 0.35, 0.45, 0.55, 0.65, 0.8, 1.1].forEach((t, i) => freeze(row(i, 70, 1.35), Math.PI / 5, { mode: 'stand', wet: 1 }, () => ({ mode: 'shake', wet: 0.8 }), t));
[0, 1, 2, 3, 4, 5, 6, 7, 8].forEach((i) => freeze(row(i, 80, 1.55), Math.PI / 2, { mode: 'run', speed: 5.2 }, () => ({ mode: 'run', speed: 5.2 }), 1 + i * 0.042));
[0, 1, 2, 3, 4, 5, 6, 7].forEach((i) => freeze(row(i + 0.5, -60, 1.15), Math.PI, { mode: 'walk', speed: 1.6 }, () => ({ mode: 'walk', speed: 1.6 }), 1 + i * 0.054));
[0, 1, 2, 3, 4, 5, 6, 7].forEach((i) => { const t = 0.06 + i * 0.22, vy = 9 - 12 * t; freeze([(i - 3.5) * 1.5, 0.2 + 9 * t - 6 * t * t, -70], Math.PI * 0.8, { mode: 'stand', wet: 1 }, (s) => ({ mode: 'flail', vy: 9 - 12 * s, wet: 1 }), Math.max(0.01, (9 - vy) / 12)); });
// A sheet of water at the height the swimming pose expects.
const sheet = new Mesh(new PlaneGeometry(9, 7).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: '#1d5a74', transparent: true, opacity: 0.8 }));
sheet.position.set(50, FIT.waterline, 0);
stage.scene.add(sheet);
stage.lamps.push({ x: 50, y: 2.6, z: -1.5, radius: 9, color: [1.5, 0.78, 0.28], phase: 0 });
put([51.3, 0, 0], 0.3, { mode: 'swim', speed: 2.6, wet: 1 }, 0, '#c9493b');
put([50, 0, 0.2], 0.1, { mode: 'swim', wet: 1 }, 1);
freeze([48.8, 0, 0], 0, { mode: 'swim', wet: 1 }, (t) => (t < 0.7 ? { mode: 'rear', charge: t / 0.7, wet: 1 } : { mode: 'slap', wet: 1 }), 0.8);
[0.02, 0.15, 0.3, 0.5, 0.8].forEach((t, i) => freeze([(i - 2) * 1.9, 0.5, -90], Math.PI / 2, { mode: 'ride', speed: 8, wet: 1 }, (s) => ({ mode: 'flail', speed: 8, vy: 6.9 - 12 * s, wet: 1 }), t));
put([30, 2.8, 0], 0.6, { mode: 'flail', vy: 1, flip: Math.PI * 0.95 }, 2, '#d9a13a');
put([31.6, 3.4, 1.5], 2.6, { mode: 'air', vy: 5 }, 4, '#c9493b');
put([28.6, 3.9, 1.8], -0.6, { mode: 'air', vy: -6 }, 5, '#4f8a4a');
const hat = new Kit(5);
hat.turned([[0, 0.16], [0.09, 0.155], [0.125, 0.12], [0.135, 0.01], [0.14, 0], [0.25, -0.02], [0.255, -0.03], [0.13, -0.015], [0, -0.01]], { color: '#c9a35a', kind: 'cloth' }, 24);
const hatMesh = new Mesh(hat.build(), paint({ local: true, doubleSided: true }));
FURS.forEach((_, i) => { const b = put(row(i + 0.5, 100, 1.1), 0.25, { look: new Vector3(0, 1.4, 105) }, i, ['#2f6f8f', '#c9493b', '#4f8a4a', '#d9a13a', '#7a4f9a', '#d8773a', '#3c4a86', '#b03a5b'][i]!); if (i === 4) b.crown.add(hatMesh); });

const plonks: { p: ReturnType<typeof makePlonk>; s: PlonkState }[] = [[-40, 0, { flying: false, spin: 0, bob: 0 }], [-42, 1.1, { flying: true, spin: 0.4, bob: 0 }], [-45, 0.02, { flying: false, spin: 0, bob: 1 }]].map(([x, y, s]) => {
  const p = makePlonk();
  p.group.position.set(x as number, y as number, 0);
  stage.scene.add(p.group);
  return { p, s: s as PlonkState };
});
put([-41, 0, 0.1], -0.15, {}, 0, '#c9493b');
put([-37.6, 0, 0.1], -0.15, {}, 0, '#3c4a86', true);
stage.onTick((dt) => { for (const { p, s } of plonks) p.update(dt, s); });
stage.onTick((dt) => { for (const c of cast) c.beaver.update(dt, c.pose); });
ready(stage, 'play');
