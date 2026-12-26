// Every kind of island, from a boat and from the ground. Query: shape, seed, tree, falls, way, amount, hour, size, height, land, leaf, water, tint, stars, gravity, wind, mist, level, count, or file=<name in world/isles>.
import { Mesh, Vector3 } from 'three';
import { makeBench, ready } from './_bench.ts';
import { buildIsle } from '../src/isle/build.ts';
import { makeFarIsles } from '../src/isle/far.ts';
import { plainIsle, readIsle } from '../shared/isle.ts';
import type { Isle } from '../shared/isle.ts';
import { U } from '../src/engine/uniforms.ts';
import { Walk } from '../src/engine/walk.ts';
import { DAM } from '../shared/plan.ts';

const q = new URLSearchParams(location.search), num = (k: string, d: number) => (q.has(k) ? Number(q.get(k)) : d);
const base = plainIsle(num('seed', 3)), file = q.get('file');
const asked: Isle = {
  ...base, name: q.get('name') ?? 'Somewhere else',
  land: { shape: (q.get('shape') ?? 'round') as Isle['land']['shape'], size: num('size', 34), height: num('height', 6), color: q.has('land') ? `#${q.get('land')}` : base.land.color },
  sky: { hour: num('hour', 0.5), tint: q.has('tint') ? `#${q.get('tint')}` : '#ffffff', stars: num('stars', 0.5) },
  air: { gravity: num('gravity', 1), wind: num('wind', 0.5), mist: num('mist', 0.4) },
  falls: { what: (q.get('falls') ?? 'nothing') as Isle['falls']['what'], way: (q.get('way') ?? 'down') as Isle['falls']['way'], amount: num('amount', 0.6) },
  water: { level: num('level', 0), color: q.has('water') ? `#${q.get('water')}` : base.water.color },
  trees: { kind: (q.get('tree') ?? 'broad') as Isle['trees']['kind'], color: q.has('leaf') ? `#${q.get('leaf')}` : base.trees.color, count: num('count', 14) },
};
const isle = file ? readIsle(await (await fetch(`/world/isles/${file}.json`)).json())! : asked;

const lake = q.has('lake'), views: Parameters<typeof makeBench>[0] = {};
const stage = makeBench(views);
const start = performance.now();
if (lake) {
  const cards = Array.from({ length: num('cards', 7) }, (_, i) => ({ id: `bench-${i}`, name: `Bench ${i}`, by: 'bench', hue: (i * 47) % 360, seed: i * 31 + 5, what: '', door: 'open' as const }));
  const far = makeFarIsles(cards); stage.scene.add(far.group); stage.lamps.push(...(far.lamps ?? []));
  const { Water } = await import('../src/engine/water.ts'), { makeRidges } = await import('../src/engine/sky.ts');
  const water = new Water({ level: DAM.lake, half: 60, span: 1400, flow: () => [0.05, 0.05, 0] }); stage.scene.add(water.mesh, makeRidges([{ radius: 330, height: 60, seed: 8, color: '#5a7f7a', base: DAM.lake }, { radius: 520, height: 130, seed: 21, color: '#6f8fa8', base: DAM.lake }]));
  stage.before.push(() => water.drawMirror(stage.gl, stage.scene, stage.camera)); stage.onTick((dt, t) => far.tick?.(dt, t));
  views.crest = { from: [0, DAM.lake + 4, -40], to: [0, DAM.lake + 3, -140], hour: num('hour', 0.5) };
  Object.assign((window as unknown as { bench: object }).bench, { far });
} else {
  const view = buildIsle(isle, stage), built = performance.now() - start;
  stage.scene.add(view.group); stage.lamps.push(...view.lamps);
  stage.onTick((dt, t) => view.tick(dt, t));
  stage.before.push(() => view.drawMirror(stage.gl, stage.scene, stage.camera));
  const S = isle.land.size, L = isle.water.level, [x, y, z] = view.spawn.at, dir = new Vector3(Math.sin(view.spawn.yaw), 0, Math.cos(view.spawn.yaw)), side = new Vector3(dir.z, 0, -dir.x), cloud = isle.land.shape === 'cloud' ? 5 : 0;
  Object.assign(views, {
    boat: { from: [8, L + 2.6 + cloud, S + 60], to: [0, L + 5 + cloud * 1.3 + isle.land.height * 0.25, 0] },
    side: { from: [S + 52, L + 3.2 + cloud, S * 0.5], to: [0, L + 5 + cloud * 1.3 + isle.land.height * 0.25, 0] },
    high: { from: [S * 0.9, L + 30 + isle.land.height + cloud * 2, S * 1.7], to: [0, L + 3 + cloud, 0] },
    shore: { from: [x - dir.x * 5 - side.x * 0.9, y + 2.1, z - dir.z * 5 - side.z * 0.9], to: [x + dir.x * 14, y + 2.6 + isle.land.height * 0.16, z + dir.z * 14] },
    back: { from: [x + dir.x * 13 - side.x * 2, view.floor(x + dir.x * 13 - side.x * 2, z + dir.z * 13 - side.z * 2) + 2.6, z + dir.z * 13 - side.z * 2], to: [x - dir.x * 8, y + 1, z - dir.z * 8] },
    dock: { from: [view.boat.position.x + Math.sin(view.boat.rotation.y + 0.75) * 5.4, L + 2.3, view.boat.position.z + Math.cos(view.boat.rotation.y + 0.75) * 5.4], to: [view.boat.position.x, L + 1.2, view.boat.position.z] },
    aboard: { from: [view.boat.position.x - Math.sin(view.boat.rotation.y) * 5, L + 3, view.boat.position.z - Math.cos(view.boat.rotation.y) * 5], to: [view.boat.position.x, L + 1.3, view.boat.position.z] },
    lane: { from: [Math.sin(S * 0.55 * 0.075 + (isle.seed % 9973) * 1.37 + 3) * S * 0.2 + S * 0.16, L + 1.9, S * 0.62], to: [S * 0.05, L + 4.5, -S * 0.2] },
  } satisfies typeof views);
  // The same look six times over, to photograph a change as it happens.
  if (q.has('film')) for (let i = 1; i < 7; i++) views[`film${i}`] = views[q.get('film') || 'boat']!;
  const tree = [...view.trees].sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z))[0];
  if (tree) { const ty = view.floor(tree.x, tree.z), a = Math.atan2(z - tree.z, x - tree.x) + 0.3, fx = tree.x + Math.cos(a) * 10.5, fz = tree.z + Math.sin(a) * 10.5; views.tree = { from: [fx, Math.max(ty, view.floor(fx, fz), L) + 2, fz], to: [tree.x, ty + 3.6, tree.z] }; }
  isle.things.slice(0, 40).forEach((t, i) => { const ty = Math.max(view.floor(t.at[0], t.at[2]), view.water(t.at[0], t.at[2]) ?? -99, t.at[1]), r = 2.2 + t.size * 2.4; views[`thing${i}`] = { from: [t.at[0] + Math.sin(t.yaw + 0.3) * r, ty + 1.2 + t.size * 0.5, t.at[2] + Math.cos(t.yaw + 0.3) * r], to: [t.at[0], ty + t.size * 0.55, t.at[2]] }; });
  const own = (mirrored = false) => { let n = 0; view.group.traverseVisible((o) => { if (o instanceof Mesh) { const g = o.geometry, c = g.index ? g.index.count : g.getAttribute('position').count, k = 'isInstancedMesh' in o ? (o as unknown as { count: number }).count : 'instanceCount' in g ? (g as { instanceCount: number }).instanceCount : 1; if (!mirrored || !view.unmirrored.includes(o)) n += (c / 3) * k; } }); return Math.round(n); };
  /** Walk from the jetty along every deck and path the way a beaver would, and report the biggest step. */
  const stroll = () => {
    const walk = new Walk(view.floor); walk.add(view.decks, view.solids);
    const [sx, sy, sz] = view.spawn.at, start = walk.floor(sx, sz, sy + 0.1);
    const lines = view.decks.flatMap((d) => (d.kind === 'ribbon' && d.points.length > 1 ? [d.points] : [])), out = lines.map((p) => { let y = p[0]![1], worst = 0, bumped = 0; for (let i = 1; i < p.length; i++) for (let k = 0; k < 6; k++) { const t = k / 6, wx = p[i - 1]![0] + (p[i]![0] - p[i - 1]![0]) * t, wz = p[i - 1]![2] + (p[i]![2] - p[i - 1]![2]) * t, f = walk.floor(wx, wz, y).y, [px, pz] = walk.slide(wx, wz, f); worst = Math.max(worst, Math.abs(f - y)); bumped = Math.max(bumped, Math.hypot(px - wx, pz - wz)); y = f; } return { step: +worst.toFixed(2), bumped: +bumped.toFixed(2), end: +(y - view.floor(p[p.length - 1]![0], p[p.length - 1]![2])).toFixed(2) }; });
    const b = view.boat.position;
    return { spawn: +(sy - start.y).toFixed(2), on: start.on, afloat: +((view.water(b.x, b.z) ?? NaN) - view.floor(b.x, b.z)).toFixed(2), lines: out, solids: view.solids.filter((s) => s.r > 0).length, lamps: view.lamps.filter((l) => l.y > -900).length, trees: view.trees.length };
  };
  /** Build and throw away a few islands, to see that nothing is left behind. */
  const cycle = (n: number) => { const seen: unknown[] = []; for (let i = 0; i < n; i++) { const v = buildIsle(isle, stage); stage.scene.add(v.group); v.tick(0.016, 1); stage.gl.render(stage.scene, stage.camera); v.dispose(); seen.push({ ...stage.gl.info.memory, programs: stage.gl.info.programs?.length }); } return seen; };
  const old = (window as unknown as { bench: { stats(): object } }).bench.stats;
  Object.assign((window as unknown as { bench: object }).bench, { view, isle, stats: () => ({ ...old(), built: Math.round(built), island: own() }), own, stroll, cycle, patch: (change: (i: Isle) => void) => { const next = structuredClone(isle); change(next); Object.assign(isle, next); view.patch(next); } });
  // The bench has no player, so grass and nearness follow the picture.
  stage.onTick(() => { U.uPlayer.value.set(0, -999, 0); });
}
ready(stage, Object.keys(views)[0]!);
