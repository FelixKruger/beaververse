// The Returning Pond on its own, driven by the real rules: slap, crossing, throw. Stand-ins for the tree and the dam give the mirror something to hold.
import { Matrix4, Mesh } from 'three';
import { makeBench, ready } from './_bench.ts';
import { Kit } from '../src/engine/kit.ts';
import { canopy, canopyGeometry } from '../src/engine/foliage.ts';
import { makeGrass, makeLand } from '../src/engine/land.ts';
import { makeRidges } from '../src/engine/sky.ts';
import { paint } from '../src/engine/paint.ts';
import { Water, makeFall } from '../src/engine/water.ts';
import { rng, smoothstep } from '../src/engine/noise.ts';
import { U } from '../src/engine/uniforms.ts';
import { buildPond } from '../src/town/pond.ts';
import { CROSS, PondSim, POND, SLOTS } from '../shared/pond.ts';
import { bite, plainLog } from '../shared/log.ts';
import type { RimLog } from '../shared/protocol.ts';
import { CREEK_LEVEL, DAM, EMBER, TREE, RIDE_LENGTH, creekDistance, damPoint, groundHeight, rideAt, trunkRadius } from '../shared/plan.ts';

const PLAY = { from: [0, 3.35, 12.7] as [number, number, number], to: [0.7, 5, -20] as [number, number, number], hour: 0.5 };
const low = { from: [0, 3.4, 12.6] as [number, number, number], to: [0, 1.6, -6] as [number, number, number], hour: 0.5 };
const stage = makeBench({
  rest: PLAY, b1: low, b3: low, b5: low, b7: low, b78: low, throw: low, throw2: PLAY, back: low,
  top: { from: [0, 17, 3], to: [0, 0.7, -0.2], hour: 0.5 },
  log: { from: [0.9, 1.9, 2.2], to: [3.5, 1.05, 0.4], hour: 0.5 },
  gap: { from: [-7.6, 1.9, 2.4], to: [-3.6, 0.8, -0.8], hour: 0.5 },
  shapes: { from: [0.2, 1.75, -0.4], to: [-3.6, 1.0, -1.6], hour: 0.5 },
  yours: { from: [0.5, 2.0, 1.2], to: [-3.7, 1.0, -0.8], hour: 0.5 },
  steps: { from: [3.6, 2.4, 13.6], to: [0, 0.7, 8.2], hour: 0.5 },
  spill: { from: [8.4, 1.8, 6.6], to: [4.2, 0.4, 3.4], hour: 0.5 },
  fist1: { from: [3.4, 2.6, -2.2], to: [0, 2.0, -7], hour: 0.5 }, fist2: { from: [3.4, 2.6, -2.2], to: [0, 2.4, -7], hour: 0.5 }, fist3: { from: [3.4, 2.6, -2.2], to: [0, 2.4, -7], hour: 0.5 }, slap: { from: [-3.2, 2.6, 11.2], to: [0, 0.9, 6.4], hour: 0.5 }, closing: { from: [3.4, 2.6, -2.2], to: [0, 0.9, -7], hour: 0.5 }, dome: { from: [3.4, 2.6, -2.2], to: [0, 0.9, -7], hour: 0.5 },
  seat1: { from: [-1.2, 2.2, -2.6], to: [-3.9, 1.0, 0], hour: 0.5 }, seat2: { from: [-1.2, 2.2, -2.6], to: [-3.9, 1.0, 0], hour: 0.5 },
  stump: { from: [1.7, 2.1, 9.0], to: [0, 0.8, 6.7], hour: 0.5 },
  square: { from: [-9.5, 2.3, 10.5], to: [0, 1.2, 0.5], hour: 0.5 },
  east: { from: [10.5, 3.0, -4.5], to: [0, 1.0, 0], hour: 0.5 },
  wet1: low, wet2: { from: [-10, 3.2, 11], to: [0, 1.4, 0], hour: 0.5 }, wet3: { from: [-10, 3.2, 11], to: [0, 1.4, 0], hour: 0.5 }, glass: low,
  phone: { from: [0, 3.35, 14.6], to: [0.7, 5, -20], hour: 0.5, fov: 66 }, phone7: { from: [0, 3.35, 14.6], to: [0.7, 5, -20], hour: 0.5, fov: 66 },
});

const paved = (x: number, z: number) => smoothstep(3.4, 0.4, Math.abs(Math.hypot(x / (POND.b + 3.4), z / (POND.a + 3.4)) - 1) * 6);
const land = makeLand({ half: 70, height: groundHeight, cover: (x, z, y) => { const shore = smoothstep(0.2, -0.25, y), stone = Math.max(paved(x, z), smoothstep(1.6, 0.8, Math.abs(x + 0.4 + Math.sin(z * 0.3))) * smoothstep(8, 10, z)); return [Math.max(0, 1 - stone * 1.2 - shore) * smoothstep(0.98, 1.2, Math.hypot(x / (POND.b + 1.9), z / (POND.a + 1.9))), stone * 0.5, stone, shore]; } }, 512, CREEK_LEVEL);
stage.scene.add(land.mesh, makeGrass(), makeRidges([{ radius: 210, height: 46, seed: 3, color: '#4f7a4c' }, { radius: 330, height: 92, seed: 8, color: '#5a7f7a' }]));
const creek = new Water({ level: CREEK_LEVEL, half: 70, flow: (x, z) => [0.3, 1.1, creekDistance(x, z) < 1 && z < 5.5 ? 0.5 : 0.05], mirror: false });
stage.scene.add(creek.mesh);

// Stand-ins, kept rough on purpose.
const k = new Kit(3), rand = rng(5);
const trunk: [number, number][] = [];
for (let y = 0; y <= 34; y += 0.8) trunk.push([trunkRadius(y), y]);
k.turned(trunk, { color: '#7a5239', kind: 'bark', moss: 0.2 }, 40, TREE.x, 0, TREE.z);
k.turned([[2.6, 14], [2.35, 15.6], [2.7, 17.5]], { color: '#e3a35c', kind: 'wood' }, 30, TREE.x, 0, TREE.z);
k.rock(EMBER.x, EMBER.y, EMBER.z, 0.95, 0.95, 0.95, { color: '#ffa040', kind: 'glow', glow: 6, phase: 0.1 });
for (let i = 0; i < 120; i++) { const a = -1.5 + (i / 119) * 3, p = damPoint(a, DAM.inner), h = DAM.crest + rand() * 0.8; k.log([p[0], -1, p[2]], [p[0] * 1.01, h, p[2]], 0.6, 0.55, { color: ['#6b4a33', '#7d5a3e', '#59402e'][i % 3]!, kind: 'bark', moss: 0.3 }, 7); }
for (let i = 0; i < 26; i++) { const a = rand() * 6.28, y = 3 + rand() * 9, r = trunkRadius(y) + 0.3; const x = TREE.x + Math.sin(a) * r, z = TREE.z + Math.cos(a) * r; k.lantern(x, y, z, 1.4, 0.2 + rand() * 0.3); }
for (const [x, y, z] of [[-4, 3.4, -17], [7, 4.2, -17.5], [1, 6.4, -16.8]] as const) { k.lantern(x, y, z, 1.6, 0.2); stage.lamps.push({ x, y: y - 0.3, z, radius: 9, color: [1.5, 0.78, 0.28], phase: 0.2 }); }
stage.lamps.push({ x: EMBER.x, y: EMBER.y, z: EMBER.z, radius: 11, color: [1.8, 0.86, 0.26], phase: 0.1 });
for (const [x, z] of [[-12, 4], [-8, -10], [10, -9], [9, 9]] as const) { k.beam([x, 0, z], [x + 0.1, 2.6, z], 0.16, 0.16, { color: '#6a4a35', kind: 'wood' }); k.lantern(x + 0.1, 2.5, z + 0.25, 1, 0.5); stage.lamps.push({ x: x + 0.1, y: 2.2, z: z + 0.25, radius: 8, color: [1.5, 0.78, 0.28], phase: 0.5 }); }
const solid = new Mesh(k.build(), paint());
solid.castShadow = solid.receiveShadow = true;
const puffs = Array.from({ length: 18 }, (_, i) => { const a = i * 2.4, d = 3 + (i / 18) * 11; return { c: [TREE.x + Math.cos(a) * d, 29 + rand() * 9, TREE.z + Math.sin(a) * d] as [number, number, number], r: 4.5 + rand() * 2 }; });
const crown = canopy(canopyGeometry(puffs, { leaf: 'broad', dark: '#4a3a1c', mid: '#b5752a', light: '#f3c14e', size: 2.4, density: 1.2 }), 'broad', [new Matrix4()]);
crown.customDepthMaterial = undefined; crown.castShadow = false;
const lip = rideAt(RIDE_LENGTH);
stage.scene.add(solid, crown, makeFall(Array.from({ length: 14 }, (_, i) => { const t = (i / 13) * 1.13; return [lip.at[0] + lip.dir[0] * 5.7 * t, lip.at[1] + lip.dir[1] * 5.7 * t - 6 * t * t, lip.at[2] + lip.dir[2] * 5.7 * t] as [number, number, number]; }), 1.5, [1, 0, -0.28]));
const t0 = performance.now();
const pond = buildPond();
const built = performance.now() - t0;
stage.scene.add(pond.group);
stage.lamps.push(...pond.lamps!);
stage.before.push(() => pond.drawMirror(stage.gl, stage.scene, stage.camera));

const mark = (slot: number) => [38, 330, 285, 14, 88, 200, 52][slot % 7]!;
const rim: RimLog[] = [];
for (const slot of [0, 1, 2, 4, 5, 6, 7, 8, 11, 12, 13]) {
  let log = plainLog(slot % 6);
  const q = rng(slot * 31 + 7);
  for (let i = 0; i < 3 + (slot % 4) * 3; i++) log = bite(log, slot % 3 === 0 ? 0.5 + (q() - 0.5) * 0.3 : q(), 14 + q() * 20, 2.4);
  rim.push({ id: `l${slot}`, slot, log, by: `p${slot}`, mark: mark(slot), at: 0, plain: slot % 5 === 4 });
}
pond.setRim(rim);
for (let i = 0; i < SLOTS; i++) pond.gap(i, rim.some((l) => l.slot === i) ? 'none' : i === 3 ? 'not-yours' : i === 10 ? 'yours' : 'open', 42);

let sim = new PondSim(), beat = 100, frozen = -1;
const STEP = 1 / 60;
const tick = (dt: number) => {
  beat += (dt * 100) / 60;
  for (const a of sim.step(beat)) { pond.dropWave(a.wave.id); if (a.next) pond.wave(a.next); if (a.result !== 'returned') pond.column(a.stump, a.height); if (a.result === 'big-wet') pond.wet(); }
  pond.update(dt, beat);
};
stage.onTick((dt) => { if (frozen < 0) tick(dt); });
/** Start a clean slap at the near stump and run it to a moment, then hold still for the picture. */
const run = (beats: number, q = 1) => {
  sim = new PondSim(); sim.logs = rim.length; frozen = 1;
  for (let i = 0; i < 700; i++) tick(STEP);
  beat = Math.ceil(beat);
  const w = sim.slap({ by: 'me', stump: 'A', beat, hold: 0.9, off: 0 }, true)!;
  w.q = q;
  pond.wave(w);
  U.uPlayer.value.set(0, 0.95, 7);
  const n = Math.round((beats * 0.6) / STEP);
  for (let i = 0; i < n; i++) { U.uTime.value += STEP; tick(STEP); }
};
/** Someone fits a log into the hole on the west side. */
const seat = (seconds: number) => {
  run(0.1); pond.setRim(rim); pond.gap(10, 'yours', 42);
  for (let i = 0; i < 60; i++) tick(STEP);
  pond.addLog({ id: 'new', slot: 10, log: bite(bite(plainLog(3), 0.35, 40, 3), 0.7, 30, 3), by: 'me', mark: 150, at: 0 });
  for (let i = 0; i < Math.round(seconds / STEP); i++) { U.uTime.value += STEP; tick(STEP); }
};
const MOMENTS: Record<string, () => void> = {
  rest: () => { sim = new PondSim(); frozen = -1; }, b1: () => run(1), b3: () => run(3), b5: () => run(5), b7: () => run(7), b78: () => run(7.8), throw: () => run(8.42 + 0.35), throw2: () => run(8.42 + 1.1), back: () => run(13),
  fist1: () => run(8.42 + 0.3), fist2: () => run(8.42 + 0.9), fist3: () => run(8.42 + 1.5), slap: () => run(0.45), closing: () => run(7.0), dome: () => run(8.05),
  seat1: () => seat(0.14), seat2: () => seat(0.42),
  top: () => run(5), log: () => run(3.1), wet1: () => run(8.42 + 0.55, 2.4), wet2: () => run(8.42 + 1.0, 2.4), wet3: () => run(8.42 + 1.9, 2.4), glass: () => run(8.42 + 7, 2.4), phone7: () => run(7.2),
};
const bench = (window as unknown as { bench: { go(n: string, h?: number): void; stats(): object; pond?: unknown } }).bench, go = bench.go, stats = bench.stats;
bench.go = (name, hour) => { go(name, hour); if (!name.startsWith('seat')) pond.setRim(rim); (MOMENTS[name] ?? MOMENTS.rest!)(); };
bench.stats = () => {
  let tris = 0, calls = 0;
  pond.group.traverse((o) => { const m = o as Mesh; if (!m.isMesh || !m.visible) return; const g = m.geometry as Mesh['geometry'] & { instanceCount?: number }, n = Math.min(g.index?.count ?? 0, g.drawRange.count) / 3; if (!n) return; calls++; tris += n * ((m as { count?: number }).count ?? (Number.isFinite(g.instanceCount) ? g.instanceCount! : 1)); });
  return { ...stats(), pondTris: Math.round(tris), pondCalls: calls, builtMs: Math.round(built), cross: CROSS, waves: sim.waves.length };
};
bench.pond = pond;
ready(stage, 'rest');
