// The dam on its own, with plain stand-ins for the tree and a beaver so its size can be judged.
import { Mesh } from 'three';
import { makeBench, ready } from './_bench.ts';
import { Kit, WOOD } from '../src/engine/kit.ts';
import { canopy, canopyGeometry } from '../src/engine/foliage.ts';
import { makeGrass, makeLand } from '../src/engine/land.ts';
import { makeRidges } from '../src/engine/sky.ts';
import { paint } from '../src/engine/paint.ts';
import { fbm, smoothstep } from '../src/engine/noise.ts';
import { U } from '../src/engine/uniforms.ts';
import { POOLS, buildDam } from '../src/town/dam.ts';
import { Walk } from '../src/engine/walk.ts';
import { DAM, PLACES, TREE, creekDistance, damPoint, groundHeight, stairPoint, trunkRadius } from '../shared/plan.ts';
import type { P3 } from '../shared/plan.ts';

const up = (p: P3, y: number): P3 => [p[0], p[1] + y, p[2]];
const nook = PLACES.nook.angle;
const stage = makeBench({
  pond: { from: [0, 3.4, 12.6], to: [1, 7.6, -23], hour: 0.5 },
  square: { from: [-9, 1.7, -8], to: [-20, 7.2, -30], hour: 0.5 },
  east: { from: [9, 1.9, -10], to: [27, 7, -25], hour: 0.5 },
  stair: { from: up(stairPoint(0.2), 2.3), to: up(stairPoint(0.42), 1.4), hour: 0.5 },
  behind: { from: up(stairPoint(0.25), 1.9), to: up(stairPoint(0.36), 1.1), hour: 0.5 },
  north: { from: damPoint(0.36, 41.6, DAM.crest + 1.9), to: damPoint(-0.12, 80, DAM.crest - 2.2), hour: 0.5 },
  south: { from: damPoint(0.42, 44.2, DAM.crest + 2.4), to: [2, 4, 2], hour: 0.5 },
  jetty: { from: damPoint(-0.36, 43.4, DAM.crest + 2), to: damPoint(-0.62, 66, DAM.crest - 1), hour: 0.5 },
  crest: { from: damPoint(-0.98, 42.6, DAM.crest + 2.2), to: damPoint(-0.5, 42.4, DAM.crest + 0.4), hour: 0.5 },
  nook: { from: damPoint(nook - 0.02, 41.0, 1.9), to: damPoint(nook + 0.06, 30, 2.2), hour: 0.5 },
  nookside: { from: damPoint(nook + 0.17, 36.2, 1.9), to: damPoint(nook, 39.8, 1.5), hour: 0.5 },
  nookin: { from: damPoint(nook + 0.03, 38.7, 1.75), to: damPoint(nook - 0.012, 41.2, 1.15), hour: 0.5 },
  westend: { from: [-20, 3, 14], to: damPoint(-1.5, 42, 8), hour: 0.5 },
  fall: { from: damPoint(-0.62, 29, 2.0), to: damPoint(-0.76, 40, 5.6), hour: 0.5 },
  mid: { from: damPoint(0.27, 26, 1.9), to: damPoint(0.345, 40, 6.6), hour: 0.5 },
  close: { from: damPoint(-0.42, 33.5, 1.7), to: damPoint(-0.42, 40, 4.6), hour: 0.5 },
  gatespot: { from: damPoint(0.14, 42.4, DAM.crest + 2.2), to: damPoint(-0.12, 42.6, DAM.crest + 0.6), hour: 0.5 },
  towerdoor: { from: damPoint(-1.33, 42.4, DAM.crest + 2.2), to: damPoint(-1.56, 42.9, DAM.crest + 1.4), hour: 0.5 },
  landing: { from: damPoint(0.93, 36.4, 8.4), to: damPoint(0.80, 39.4, 8.2), hour: 0.5 },
  seep: { from: damPoint(-0.16, 32, 1.8), to: damPoint(-0.21, 40, 5.4), hour: 0.5 },
  arrive: { from: damPoint(0.47, 39.2, 15.0), to: damPoint(0.2, 52, 13.8), hour: 0.5 },
  above: { from: [0, 46, 36], to: [0, 6, -26], hour: 0.3 },
});

const land = makeLand({ half: 120, height: groundHeight, cover: (x, z, y) => {
  const r = Math.hypot(x, z - 6), path = 1 - smoothstep(1.2, 2.6, Math.abs(r - 33)), shore = smoothstep(2.5, 1.2, creekDistance(x, z));
  const wet = POOLS.some((p) => { const q = damPoint(p.angle, p.r + 1.2); return Math.hypot(x - q[0], z - q[2]) < p.half + 1.1; });
  return [wet ? 0 : clamp01(1 - path * 1.4 - shore) * smoothstep(-0.3, 0, y), path * 0.9 + fbm(x * 0.1, z * 0.1, 3, 2) * 0.2, 0, shore];
} });
function clamp01(v: number): number { return Math.min(1, Math.max(0, v)); }
stage.scene.add(land.mesh, makeGrass(), makeRidges([{ radius: 260, height: 52, seed: 3, color: '#4f7a4c', base: 6 }, { radius: 420, height: 105, seed: 8, color: '#5a7f7a', base: 6 }, { radius: 640, height: 180, seed: 21, color: '#6f8fa8', base: 6 }]));

const started = performance.now(), dam = buildDam(), buildMs = Math.round(performance.now() - started);
stage.scene.add(dam.group);
stage.lamps.push(...(dam.lamps ?? []));
stage.onTick((dt, t) => dam.tick?.(dt, t));
dam.lake.unmirrored.push(...(dam.unmirrored ?? []));
stage.before.push(() => dam.lake.drawMirror(stage.gl, stage.scene, stage.camera));
let tris = 0, draws = 0;
dam.group.traverse((o) => { const g = (o as Mesh).geometry; if (!g) return; draws++; const n = (g as unknown as { instanceCount?: number }).instanceCount; tris += ((g.index?.count ?? g.getAttribute('position').count) / 3) * (n && Number.isFinite(n) ? n : 1); });

/** Walks a body along each route with the game's own rules, and says how far it ended from where it was going. */
const walk = new Walk(groundHeight);
walk.add(dam.decks, dam.solids);
const nearNook = PLACES.nook.angle;
const LAND = (1.3 - 0.885) / 0.88;
const routes: Record<string, P3[]> = {
  stair: [damPoint(1.36, 37, 0), ...Array.from({ length: 41 }, (_, i) => stairPoint(i / 40)), damPoint(0.39, 42.8, DAM.crest)],
  crestWest: Array.from({ length: 40 }, (_, i) => damPoint(0.39 - i * 0.049, 42.8, DAM.crest)),
  crestEast: Array.from({ length: 24 }, (_, i) => damPoint(0.39 + i * 0.047, 42.8, DAM.crest)),
  jetty: [damPoint(PLACES.dock.angle, 42.8, DAM.crest), damPoint(PLACES.dock.angle, 47, DAM.crest), damPoint(PLACES.dock.angle, 53.4, DAM.crest)],
  nook: [damPoint(nearNook + 0.16, 35.4, 0), damPoint(nearNook + 0.12, 37.8, 0.1), damPoint(nearNook + 0.075, 38.6, 0.4), damPoint(nearNook + 0.02, 39.5, 0.5), damPoint(nearNook - 0.03, 39.6, 0.5)],
  throughWall: [damPoint(-0.3, 34, 0), damPoint(-0.3, 46, 0)],
  offStair: [stairPoint(0.3), damPoint(0.98, 33, 0)],
  landing: [stairPoint(LAND), damPoint(0.885, 35.6, 6.7)],
  offCrest: [damPoint(-0.3, 42.8, DAM.crest), damPoint(-0.3, 36, 0)],
};
const tryRoute = (route: P3[]) => {
  let [x, y, z] = route[0]!, worst = 0, stuck = 0;
  y = walk.floor(x, z, y + 0.3).y;
  for (const [tx, , tz] of route.slice(1)) for (let i = 0; i < 400; i++) {
    const dx = tx - x, dz = tz - z, d = Math.hypot(dx, dz);
    if (d < 0.12) break;
    const [nx, nz] = walk.slide(x + (dx / d) * 0.05, z + (dz / d) * 0.05, y), floor = walk.floor(nx, nz, y).y;
    worst = Math.min(worst, floor - y); if (Math.hypot(nx - x, nz - z) < 0.01) stuck++;
    x = nx; z = nz; y = floor;
  }
  const end = route[route.length - 1]!;
  return { miss: +Math.hypot(end[0] - x, end[2] - z).toFixed(2), y: +y.toFixed(2), drop: +worst.toFixed(2), stuck };
};
Object.assign(window, { ignite: (v: number) => { U.uIgnite.value = v; }, walkDam: () => Object.fromEntries(Object.entries(routes).map(([k, v]) => [k, tryRoute(v)])) });
Object.assign(window, { dam: { buildMs, tris, draws, solids: dam.solids?.length, lamps: dam.lamps?.length } });

// Stand-ins.
const k = new Kit(5);
k.tube(Array.from({ length: 24 }, (_, i) => [TREE.x, (i / 23) * TREE.height * 0.8 - 0.3, TREE.z] as P3), (t, a) => trunkRadius(t * TREE.height * 0.8) * (1 + 0.06 * Math.sin(a * 7)), { color: '#7a5a43', kind: 'bark', moss: 0.4 }, 22);
const beaver = (p: P3, yaw: number) => k.at(p[0], p[1], p[2], yaw, () => { k.turned([[0, 0], [0.3, 0.05], [0.36, 0.35], [0.27, 0.68], [0.24, 0.78], [0.27, 0.95], [0.17, 1.12], [0, 1.15]], { color: '#6d4428', kind: 'fur' }, 12); k.block(0, 0.45, 0.02, 0.6, 0.4, 0.62, { color: '#3c4a86', kind: 'cloth' }, 0.2); k.board(0, 0.12, -0.5, 0.36, 0.08, 0.6, { color: WOOD.dark, kind: 'skin' }); });
beaver(stairPoint(0.33), 2.6);
beaver(damPoint(0.37, 43.6, DAM.crest), Math.PI);
beaver([damPoint(nook, 40.2)[0], 0.5, damPoint(nook, 40.2)[2]], 0.6);
beaver([-14, groundHeight(-14, -20), -20], 2.4);
beaver([14, groundHeight(14, -18), -18], 3.4);
const solid = new Mesh(k.build(), paint());
solid.castShadow = solid.receiveShadow = true;
stage.scene.add(solid, canopy(canopyGeometry(Array.from({ length: 13 }, (_, i) => ({ c: [TREE.x + Math.cos(i * 2.4) * (3 + i * 0.8), 32 + Math.sin(i * 1.7) * 5, TREE.z + Math.sin(i * 2.4) * (3 + i * 0.8)] as P3, r: 5.4 })), { leaf: 'broad', dark: '#234a2a', mid: '#4f8a34', light: '#b7c94a', size: 1.6, density: 1 }), 'broad'));
U.uPlayer.value.set(-14, 0, -20);
ready(stage, 'pond');
