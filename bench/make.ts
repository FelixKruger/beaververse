// Everything the word engine can draw, on shelves, under the town's light.
//   node tools/shot.ts bench/make --views island,shore --query "dream=a pond, a chair, nothing else"
//   node tools/shot.ts bench/make --views sheet,hats,ghosts,close1,close2 [--query "set=animals"] [--query "say=a teapot with legs|an owl lighthouse"]
import { Group, Mesh } from 'three';
import { makeBench, ready } from './_bench.ts';
import type { View } from './_bench.ts';
import { Kit, WOOD } from '../src/engine/kit.ts';
import { paint } from '../src/engine/paint.ts';
import { U } from '../src/engine/uniforms.ts';
import { buildThing } from '../src/make/build.ts';
import type { ThingView } from '../src/make/build.ts';
import { SHELF, STARTERS, sketch, tweak } from '../shared/sketch.ts';
import { dream } from '../shared/isle-words.ts';
import type { Thing } from '../shared/thing.ts';

const ask = new URLSearchParams(location.search), island = ask.get('dream') ? dream(ask.get('dream')!, Number(ask.get('seed') ?? 4)) : null;
const seed = Number(ask.get('seed') ?? 4), set = ask.get('set') ?? 'sheet', from = Number(ask.get('from') ?? 0);
const SHEET = [
  'a teapot with legs', 'an owl lighthouse', 'a drum that wakes a duck', 'a crooked tower of cups', 'a sleepy bear', 'a snail with a house on its back',
  'a red sailing boat', 'a grumpy mushroom', 'a grandfather clock', 'a fox with a blue scarf', 'a hot air balloon', 'an elephant',
  'a cactus with a moustache', 'a birthday cake', 'a windmill', 'an octopus', 'a rocking horse', 'a frog wearing a crown',
  'a gramophone', 'a steam train', 'a robot holding a flower', 'a wishing well', 'a proud peacock', 'a telescope',
];
const HATS = ['a top hat', 'a wizard hat', 'a crown', 'a bobble hat', 'a straw hat', 'a flower crown', 'a propeller hat', 'a pirate hat', 'a teapot', 'a sleepy cat', 'a birthday cake', 'a small house with a chimney'];
const words = island ? [] : ask.get('say')?.split('|') ?? (set === 'sheet' ? SHEET : set === 'hats' ? HATS : set === 'starters' ? STARTERS.slice(from, from + 24).map((s) => s.words) : SHELF.slice(from, from + 24).map((w) => `a ${w}`));
const kindOf = (w: string): 'thing' | 'hat' => (set === 'hats' ? 'hat' : (STARTERS.find((s) => s.words === w && set === 'starters')?.kind ?? 'thing'));

const tall = innerWidth < innerHeight, cols = tall ? 4 : Math.min(6, Math.max(2, words.length)), rows = Math.ceil(words.length / cols), wide = 2.15, step = 2.05, deep = 1.7, SIZE = 1.62;
const at = (i: number): [number, number, number] => { const r = rows - 1 - Math.floor(i / cols); return [(i % cols - (cols - 1) / 2) * wide, r * step, -r * deep]; };
const back = 21, mid = (rows * step) / 2 - 0.45, lens = (Math.atan(Math.max((rows * step) / 2 + 0.5, (cols * wide + 0.9) / 2 / (innerWidth / innerHeight)) / (back - 1)) * 360) / Math.PI;
const whole: View = { from: [0, mid + 2.6, back], to: [0, mid, (-(rows - 1) * deep) / 2], hour: 0.3, fov: lens }, views: Record<string, View> = { sheet: whole, dusk: { ...whole, hour: 0.5 }, night: { ...whole, hour: 0.72 } };
words.forEach((_, i) => { const [x, y, z] = at(i); views[`n${i}`] = { from: [x + 1.0, y + 1.5, z + 3.6], to: [x, y + 0.72, z], hour: 0.3, fov: 34 }; views[`d${i}`] = { ...views[`n${i}`]!, hour: 0.5 }; });
for (let r = 0; r < rows; r++) { const [, y, z] = at(r * cols); views[`row${r}`] = { from: [0, y + 1.9, z + 11], to: [0, y + 0.66, z], hour: 0.3, fov: tall ? 40 : 23 }; }
if (island) { const { land: { size: S, height: H }, sky, things } = island.isle, t = things[0]?.at ?? [0, 0, S * 0.5]; views.island = { from: [S * 0.5, 9 + H * 0.5, S * 1.9], to: [0, 3 + H * 0.25, 0], hour: sky.hour, fov: 46 }; views.shore = { from: [t[0] + 3.4, 4.6, t[2] + 7], to: [t[0], 2, t[2]], hour: sky.hour, fov: 46 }; }
const stage = makeBench(views);

if (island) {
  const { buildIsle } = await import('../src/isle/build.ts'), view = buildIsle(island.isle, stage);
  stage.scene.add(view.group); stage.lamps.push(...(view.lamps ?? [])); stage.onTick((dt, t) => view.tick?.(dt, t));
  stage.before.push(() => view.drawMirror?.(stage.gl, stage.scene, stage.camera));
  if (view.floor && views.shore) { const y = view.floor(views.shore.to[0], views.shore.to[2]); views.shore.to[1] = y + 1; views.shore.from[1] = y + 3.4; }
  console.warn(`${island.isle.name}. ${island.surprise} Heard: ${island.got.join(', ')}.`);
}
const shelf = new Kit(3);
if (!island) for (let r = 0; r < rows; r++) {
  shelf.block(0, r * step - 0.11, -r * deep, cols * wide + 0.6, 0.22, deep * 0.98, { color: WOOD.dark, kind: 'wood', vary: 0.1 }, 0.05);
  shelf.block(0, r * step - 1.2, -r * deep - deep * 0.42, cols * wide + 0.6, 2.0, 0.16, { color: '#4b5a4a', kind: 'wood', vary: 0.1 }, 0.05);
}
if (!island) shelf.block(0, -1.3, 4, 60, 0.2, 40, { color: '#6d7a48', kind: 'leaf' });
if (!island) { const board = new Mesh(shelf.build(), paint()); board.castShadow = board.receiveShadow = true; stage.scene.add(board); }

const all: ThingView[] = [], room = new Group(), ghost = ask.get('ghost'), change = ask.get('tweak');
stage.scene.add(room);
const started = performance.now(), slow: [string, number, number][] = [];
words.forEach((w, i) => {
  const kind = kindOf(w), s = sketch(w, { kind, size: kind === 'hat' ? 0.86 : SIZE, seed: seed + i });
  if (!s) { console.warn(`Nothing for "${w}"`); return; }
  const thing: Thing = change ? tweak(s.thing, change as Parameters<typeof tweak>[1], 3) : s.thing, t0 = performance.now(), v = buildThing(thing, { ghost: !!ghost });
  slow.push([w, Math.round(performance.now() - t0), thing.parts.length]);
  const [x, y, z] = at(i);
  v.group.position.set(x, y, z);
  v.group.rotation.y = Number(ask.get('yaw') ?? 0);
  if (kind === 'hat') {
    // A plain stand with a beaver-sized head.
    const k = new Kit(9 + i); k.turned([[0, 0], [0.3, 0], [0.31, 0.03], [0.28, 0.05], [0.06, 0.08], [0.05, 0.42], [0.06, 0.46]], { color: WOOD.oak, kind: 'wood' }, 20).turned(Array.from({ length: 13 }, (_, n): [number, number] => { const a = (n / 12) * Math.PI; return [Math.sin(a) * 0.212, 0.65 - Math.cos(a) * 0.23]; }), { color: WOOD.pale, kind: 'wood' }, 24);
    const m = new Mesh(k.build(), paint({ local: true })); m.castShadow = m.receiveShadow = true; m.position.set(x, y, z); room.add(m);
    v.group.position.y += 0.86;
  }
  if (ghost) v.fill(Number(ghost) > 1 ? i / (words.length - 1) : Number(ghost) - 0.001);
  stage.lamps.push(...v.lamps);
  room.add(v.group);
  all.push(v);
});
const took = Math.round(performance.now() - started);
let beat = 0;
const hear = ask.get('hear');
const strip = ask.get('strip');
if (strip) {
  // The same thing over and over, each a little later after it noticed something: a flip book on a shelf.
  const late = Number(ask.get('every') ?? 0.3);
  all.forEach((v, i) => { v.update(0.02, 0); for (const on of strip.split(',')) v.hear(on as 'wave', 0.01); for (let b = 0; b <= i * late; b += 0.05) v.update(0.03, b); });
} else stage.onTick((dt) => { beat += (dt * 100) / 60; for (const v of all) v.update(dt, beat); });
if (hear) stage.onTick(() => { if (Math.floor(beat) % 4 === 0 && Math.floor(beat) !== Math.floor(beat - 0.03)) for (const v of all) v.hear(hear as 'wave', beat); });
Object.assign(window, { made: { took, slow: slow.sort((a, b) => b[1] - a[1]).slice(0, 8), all, time: U.uTime, tris: () => all.reduce((n, v) => { v.group.traverse((o) => { const m = o as Mesh; if (m.isMesh && m.visible) n += (m.geometry.index?.count ?? 0) / 3; }); return n; }, 0) } });
ready(stage, island ? 'island' : 'sheet');
