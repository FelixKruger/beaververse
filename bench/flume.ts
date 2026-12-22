// The ride, end to end, with plain stand-ins for the tree, the dam and the rider.
import { CircleGeometry, Mesh, MeshBasicMaterial } from 'three';
import { makeBench, ready } from './_bench.ts';
import type { View } from './_bench.ts';
import { Kit, WOOD } from '../src/engine/kit.ts';
import { canopy, canopyGeometry } from '../src/engine/foliage.ts';
import { makeGrass, makeLand } from '../src/engine/land.ts';
import { makeRidges } from '../src/engine/sky.ts';
import { Water } from '../src/engine/water.ts';
import { ball, blend, egg, limb, meshSdf } from '../src/engine/sdf.ts';
import type { V3 } from '../src/engine/sdf.ts';
import { paint } from '../src/engine/paint.ts';
import { fbm, noise3, smoothstep } from '../src/engine/noise.ts';
import { bankAt, buildFlume, gloomAt } from '../src/town/flume.ts';
import { DAM, GATE, RIDE_LENGTH, TREE, creekDistance, damPoint, groundHeight, rideAt, trunkRadius } from '../shared/plan.ts';
import { POND } from '../shared/pond.ts';

const rider = (s: number, up = 0.9, ahead = 7, down = 0.5): View => { const a = rideAt(s).at, b = rideAt(s + ahead).at; return { from: [a[0], a[1] + up, a[2]], to: [b[0], b[1] + up - down, b[2]], hour: 0.5 }; };
const chase = (s: number): View => { const a = rideAt(s).at, d = rideAt(s).dir; return { from: [a[0] - d[0] * 3, a[1] + 1.75, a[2] - d[2] * 3], to: [a[0] + d[0] * 3, a[1] + 0.6 + d[1] * 3, a[2] + d[2] * 3], hour: 0.5 }; };
const first: View = { from: [GATE.x, GATE.y + 1.3, GATE.z - 3], to: [GATE.x, GATE.y + 0.66, GATE.z + 1.2], hour: 0.5 };
const views: Record<string, View> = {
  first, strain: first, open: first, rush: first,
  tunnel: rider(5.5, 1.5, 6, 0.4), mouth: rider(10.4, 1.3, 7, 0.3), burst: rider(18.5, 1.2, 8, 1.4),
  coil1: rider(31), coil2: rider(60), coil3: rider(92), chase: chase(34), approach: rider(112, 0.9, 9, 0.2), sign: rider(107.5, 1.1, 4, 0.1), hat: rider(29.5, 1.1, 4, 0.1),
  wave: { from: [11.6, 13.4, -26.5], to: [10.2, 12.2, -22.6], hour: 0.5 }, wavefront: { from: [9.6, 13.0, -26.6], to: [10.3, 12.2, -22.4], hour: 0.5 }, above: { from: [-1.7, 19, -20], to: [-1.7, 13, -23.4], hour: 0.5 },
  launch: { from: [2.6, 2.2, 1.5], to: [-1.4, 4.6, -9.4], hour: 0.5 }, jump: { from: [2.6, 1.5, 1.5], to: [-2.4, 5.2, -12.4], hour: 0.5 }, lip: { from: [-6.5, 7.2, -7.5], to: [-3.0, 6.2, -13.5], hour: 0.5 },
  pond: { from: [0, 3.4, 12.6], to: [0.4, 7.6, -23], hour: 0.5 }, wide: { from: [-13, 3.4, -3.5], to: [-0.5, 9.4, -25], hour: 0.5 },
  house: { from: [-9.6, 16.4, -33.6], to: [-2.2, 15.9, -39.2], hour: 0.5 }, lake: { from: [-10, 15.6, -49], to: [-1.7, 15.6, -40], hour: 0.5 }, east: { from: [9, 17.5, -35], to: [-1.7, 15.2, -36], hour: 0.5 },
  walk: { from: [-6.5, 16.6, -31.5], to: [-1.5, 13.6, -24], hour: 0.5 }, inside: { from: [GATE.x + 2, 16.3, -38.3], to: [GATE.x - 1.6, 15.3, -42], hour: 0.5 },
  boom: { from: [3.4, 14.6, -9.6], to: [0.4, 13, -16.4], hour: 0.5 }, bell: { from: [2.0, 6.9, -6.0], to: [0, 7.4, -8.2], hour: 0.5 }, under: { from: [-13, 1.6, -8], to: [-4.6, 7.5, -21], hour: 0.5 }, face: { from: [3.2, 6.4, -4.4], to: [-3.4, 7.2, -16.5], hour: 0.5 },
};
const stage = makeBench(views);

const land = makeLand({ half: 120, height: groundHeight, cover: (x, z, y) => {
  const shore = smoothstep(2.5, 1.2, creekDistance(x, z)), path = smoothstep(0.5, 0.62, fbm(x * 0.07, z * 0.07, 3, 3)) * smoothstep(26, 12, Math.hypot(x, z));
  return [Math.max(0, 1 - path * 1.4 - shore) * smoothstep(-0.4, 0, y), path, 0, shore];
} });
stage.scene.add(land.mesh, makeGrass(), makeRidges([{ radius: 260, height: 52, seed: 3, color: '#4f7a4c', base: 6 }, { radius: 420, height: 105, seed: 8, color: '#5a7f7a', base: 6 }, { radius: 640, height: 180, seed: 21, color: '#6f8fa8', base: 6 }]));
const lake = new Water({ level: DAM.lake, half: 120, flow: () => [0.05, 0.02, 0], span: 90, offset: [0, -84.2], mirror: false });
stage.scene.add(lake.mesh);

// ---- stand-ins
const k = new Kit(5);
const rows: [number, number][] = [];
for (let y = -0.4; y < 40; y += 0.5) rows.push([y > 0 && y < 5 ? 6.5 - 0.18 * y : y >= 5 && y < TREE.biteLow ? 5.2 : y < TREE.biteLow ? 6.5 : y < TREE.biteHigh ? trunkRadius(y) : trunkRadius(y), y]);
const lathe = (from: number, to: number, color: string, kind: 'bark' | 'wood') => {
  const pts = rows.filter(([, y]) => y >= from && y <= to), pos: number[] = [], nrm: number[] = [], uv: number[] = [], idx: number[] = [], n = 40;
  if (from === TREE.biteLow) { pts.unshift([5.2, TREE.biteLow], [3.3, TREE.biteLow]); pts.push([4.9, TREE.biteHigh]); }
  pts.forEach(([r, y], i) => { const a = pts[Math.max(0, i - 1)]!, b = pts[Math.min(pts.length - 1, i + 1)]!, l = Math.hypot(b[1] - a[1], b[0] - a[0]) || 1; for (let j = 0; j <= n; j++) { const q = (j / n) * 6.2832, bump = 1 + 0.05 * noise3(Math.cos(q) * 3, y * 0.4, Math.sin(q) * 3); pos.push(TREE.x + Math.sin(q) * r * bump, y, TREE.z + Math.cos(q) * r * bump); nrm.push(Math.sin(q) * (b[1] - a[1]) / l, -(b[0] - a[0]) / l, Math.cos(q) * (b[1] - a[1]) / l); uv.push(y, q * 4); if (i && j) { const o = i * (n + 1) + j; idx.push(o - n - 2, o - n - 1, o - 1, o - n - 1, o, o - 1); } } });
  k.tris(pos, nrm, uv, idx, { color, kind, moss: kind === 'bark' ? 0.4 : 0, vary: 0 });
};
lathe(-0.5, TREE.biteLow, '#7a5a43', 'bark'); lathe(TREE.biteLow, TREE.biteHigh, '#dca05c', 'wood'); lathe(TREE.biteHigh, 40, '#7a5a43', 'bark');
// Dam: a leaning wall of logs, with a cap to stand on.
for (let a = -1.3; a < 1.3; a += 0.021) { const [x, , z] = damPoint(a, DAM.foot), [u, , w] = damPoint(a, DAM.inner); k.log([x, -0.4, z], [u, DAM.crest - 0.1, w], 0.45, 0.4, { color: k.r() < 0.4 ? '#6b4c38' : '#5c4234', kind: 'bark', moss: 0.5 }, 6); }
for (let a = -1.3; a < 1.3; a += 0.021) { const [x, , z] = damPoint(a, DAM.inner - 0.3), [u, , w] = damPoint(a, DAM.outer); k.beam([x, DAM.crest - 0.06, z], [u, DAM.crest - 0.06, w], 0.86, 0.12, { color: WOOD.oak, kind: 'wood', moss: 0.3 }); }
for (let a = -1.3; a < 1.3; a += 0.05) { const [x, , z] = damPoint(a, DAM.outer); k.rock(x, DAM.crest - 0.9, z, 1.4, 1.0, 1.1, { color: '#8d8c88', kind: 'stone', moss: 0.5 }, 5); }
// Pond rim and the two stumps.
for (let i = 0; i < 40; i++) { const a = (i / 40) * 6.2832; k.rock(Math.sin(a) * (POND.b + 0.35), 0.62, Math.cos(a) * (POND.a + 0.35), 0.6, 0.55, 0.6, { color: '#8d8c88', kind: 'stone', moss: 0.6 }, 6); }
for (const z of [-7, 7]) k.log([0, -0.3, z], [0, 0.95, z], 0.78, 0.74, { color: '#6b4c38', kind: 'bark' }, 12);
const solid = new Mesh(k.build(), paint());
solid.castShadow = solid.receiveShadow = true;
stage.scene.add(solid);
const pond = new Mesh(new CircleGeometry(1, 48).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: '#16414f' }));
pond.scale.set(POND.b, 1, POND.a); pond.position.y = POND.water;
stage.scene.add(pond);
stage.scene.add(canopy(canopyGeometry(Array.from({ length: 16 }, (_, i) => { const a = i * 2.4, d = 3 + (i % 4) * 3.2; return { c: [TREE.x + Math.sin(a) * d, 28 + (i % 5) * 2.6, TREE.z + Math.cos(a) * d] as V3, r: 4.2 }; }), { leaf: 'broad', dark: '#234a2a', mid: '#4f8a34', light: '#b7c94a', size: 1.7, density: 1.5 }), 'broad'));

// The rider: only a dark shape, but the right size.
const fur = meshSdf(blend(0.16, egg(0, 0.42, -0.02, 0.33, 0.4, 0.3), egg(0, 0.88, 0.05, 0.25, 0.23, 0.25), egg(0, 0.82, 0.24, 0.14, 0.11, 0.13), ball(-0.18, 1.07, 0, 0.07), ball(0.18, 1.07, 0, 0.07), limb([-0.26, 0.56, 0.08], [-0.27, 0.42, 0.42], 0.1, 0.075), limb([0.26, 0.56, 0.08], [0.27, 0.42, 0.42], 0.1, 0.075), limb([-0.24, 0.2, 0], [-0.42, -0.05, 0.16], 0.14, 0.09), limb([0.24, 0.2, 0], [0.42, -0.05, 0.16], 0.14, 0.09)), { min: [-0.7, -0.3, -0.5], max: [0.7, 1.3, 0.7], cell: 0.035, color: () => [0.16, 0.075, 0.035], surf: () => [6, 0, 0, 0] });
const body = new Mesh(fur, paint({ local: true }));
const mount = new Kit(8);
mount.log([0, -0.02, -0.95], [0, 0.0, 0.85], 0.2, 0.18, { color: '#8a5a34', kind: 'bark' }, 12);
mount.board(0, 0.12, -0.62, 0.36, 0.07, 0.62, { color: '#3a241a', kind: 'skin' });
const seat = new Mesh(mount.build(), paint({ local: true }));
for (const m of [body, seat]) { m.castShadow = m.receiveShadow = true; stage.scene.add(m); }

// ---- the real thing
const t0 = performance.now(), flume = buildFlume(), buildMs = Math.round(performance.now() - t0);
stage.scene.add(flume.group);
stage.lamps.push(...(flume.lamps ?? []));
let tris = 0, draws = 0;
flume.group.traverse((o) => { const g = (o as Mesh).geometry; if (g) { draws++; tris += (g.index?.count ?? g.getAttribute('position').count) / 3; } });
Object.assign(window, { flume, info: { buildMs, tris, draws, lamps: flume.lamps?.length } });

let rideTo = 0;
stage.onTick((dt, t) => flume.tick?.(dt, t));
const bench = (window as unknown as { bench: { go(name: string, hour?: number): void } }).bench, go = bench.go;
bench.go = (name, hour) => {
  go(name, hour);
  flume.reset(); flume.surge(null); rideTo = 0;
  if (name === 'strain') flume.strain(1);
  if (name === 'open') setTimeout(() => flume.open(), 500);
  if (['tunnel', 'mouth'].includes(name)) flume.open();
  if (name === 'chase') { rideTo = 34; flume.surge(39); }
  if (name === 'coil2') flume.surge(67);
  if (name.startsWith('wave')) flume.surge(39);
  if (name === 'rush') { flume.open(); flume.surge(4.5); }
  if (name === 'launch') flume.surge(RIDE_LENGTH + 2.2);
  if (name === 'boom' || name === 'bell') flume.ring(1.2);
  const { at, dir } = rideAt(rideTo), inHouse = ['first', 'strain', 'open', 'rush', 'inside'].includes(name), s = inHouse ? 0 : name === 'tunnel' ? 5.5 : name === 'mouth' ? 10.4 : 99;
  for (const m of [body, seat]) { m.position.set(at[0], at[1] + 0.12, at[2]); m.rotation.set(0, Math.atan2(dir[0], dir[2]), -bankAt(rideTo)); m.visible = !['inside', 'tunnel'].includes(name); }
  // The game is asked to do the same: a shut room keeps out most of the sky.
  stage.hemi.intensity *= 1 - 0.8 * gloomAt(s);
  stage.focus.set(...(inHouse ? [GATE.x, GATE.y + 0.5, GATE.z] as V3 : name === 'pond' ? [0, 3, -4] as V3 : views[name]!.to));
};
ready(stage, 'first');
