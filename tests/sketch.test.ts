import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LIMITS, readThing } from '../shared/thing.ts';
import type { Thing } from '../shared/thing.ts';
import { SPOTS } from '../shared/plan.ts';
import { readIsle } from '../shared/isle.ts';
import type { Isle } from '../shared/isle.ts';
import { SHELF, STARTERS, TWEAKS, dice, measure, sketch, tweak, vary } from '../shared/sketch.ts';
import { ISLE_IDEAS, ISLE_STARTERS, dream } from '../shared/isle-words.ts';

/** The room measures the corners of the box around each part, turned as it is, from the middle of the spot. */
const roomy = (t: Thing) => Math.max(...t.parts.map((p) => { const { min, max } = measure({ parts: [{ ...p, s: 'block' }] }); return Math.max(-min[0], max[0], -min[2], max[2]); })) * 2;
const span = (t: Thing) => { const { min, max } = measure(t); return Math.max(...max.map((v, k) => v - min[k]!)); };
function sound(t: Thing, size: number, words: string): void {
  const r = readThing(JSON.parse(JSON.stringify(t)));
  assert.ok(r.ok, `${words}: ${r.ok ? '' : r.why}`);
  assert.deepEqual(r.thing, t, `${words}: reading it back changes nothing`);
  assert.ok(span(t) <= size * 1.001, `${words}: ${span(t).toFixed(3)} m is more than ${size} m`);
  if (t.kind === 'thing') assert.ok(roomy(t) <= size * 1.1, `${words}: the server would find it ${roomy(t).toFixed(2)} m wide in a ${size.toFixed(2)} m spot`);
  if (t.kind === 'thing') assert.ok(Math.abs(measure(t).min[1]) < 0.012, `${words}: stands on the ground, not at ${measure(t).min[1]}`);
}

test('three hundred odd combinations can all be read and all fit', () => {
  const r = dice(20261104), one = <T>(list: readonly T[]) => list[Math.floor(r() * list.length)]!;
  const how = ['', '', 'tiny', 'huge', 'crooked', 'red', 'wooden', 'mossy', 'grumpy', 'sleepy', 'proud', 'shy', 'old', 'broken', 'rainbow', 'stone', 'spotty', 'half finished', 'tall', 'fat', 'pale blue', 'golden', 'glowing', 'singing', 'spiky', 'rusty'];
  const more = ['', '', 'with six legs', 'with wings', 'with one eye', 'with a moustache', 'with a green door and two windows', 'on wheels', 'with a red sail', 'without legs', 'that hums when someone slaps', 'that spits water', 'that glows at night', 'that opens when you come near', 'made of cheese', 'full of apples'];
  const links = ['', '', '', 'on', 'in', 'under', 'holding', 'wearing', 'beside', 'with', 'and', 'of', 'that wakes', 'shaped like'];
  for (let i = 0; i < 300; i++) {
    const link = one(links), kind = r() < 0.25 ? 'hat' : 'thing', size = kind === 'hat' ? 0.3 + r() * 0.6 : 0.6 + r() * 2.6;
    const words = `${one(['a', 'two', 'a tower of', 'the', 'five'])} ${one(how)} ${one(SHELF)} ${one(more)} ${link ? `${link} a ${one(how)} ${one(SHELF)}` : ''}`.replace(/\s+/g, ' ').trim();
    const s = sketch(words, { kind, size, seed: i });
    assert.ok(s, words);
    sound(s.thing, size, words);
    assert.equal(s.thing.kind, kind);
  }
});

test('every word on the shelf draws something, as a thing and as a hat', () => {
  assert.ok(SHELF.length >= 90);
  for (const w of SHELF) for (const kind of ['thing', 'hat'] as const) {
    const s = sketch(`a ${w}`, { kind, size: 0.9, seed: 3 });
    assert.ok(s, w);
    assert.deepEqual(s.missed, [], w);
    assert.ok(s.thing.parts.length >= 2, w);
    assert.ok(s.thing.parts.filter((p) => p.m === 'glow').length < 10, `${w} has too many lights for the town`);
    assert.ok(s.thing.habits.length >= 1, `${w} does nothing`);
    sound(s.thing, 0.9, w);
  }
});

test('starters: sixty, every one understood', () => {
  assert.equal(STARTERS.length, 60);
  assert.equal(new Set(STARTERS.map((s) => s.words)).size, 60);
  for (const lean of ['carving', 'sound', 'water', 'how', 'far', 'company']) assert.ok(STARTERS.filter((s) => s.lean === lean).length >= 8, lean);
  for (const s of STARTERS) for (const seed of [1, 2, 3]) {
    const made = sketch(s.words, { kind: s.kind, size: 1.2, seed });
    assert.ok(made, s.words);
    assert.deepEqual(made.missed, [], s.words);
    sound(made.thing, 1.2, s.words);
  }
});

test('a sketch fits every open spot by the server\'s stricter ruler', () => {
  for (const spot of SPOTS) for (const w of ['a huge octopus', 'a crooked tower of cups', 'an owl lighthouse', 'a long snake', 'a giant snail with a ladder']) sound(sketch(w, { kind: 'thing', size: spot.size, seed: 9 })!.thing, spot.size, `${w} in ${spot.id}`);
});

test('the same seed is the same thing, and a new seed is a sibling', () => {
  for (const words of ['a teapot with legs', 'a crooked tower of cups', 'a mushroom']) {
    const a = sketch(words, { kind: 'thing', size: 1.4, seed: 5 })!, b = sketch(words, { kind: 'thing', size: 1.4, seed: 5 })!, c = vary(a, 6);
    assert.deepEqual(a, b);
    assert.notDeepEqual(a.thing.parts, c.thing.parts);
    assert.equal(a.thing.name, c.thing.name);
    sound(c.thing, 1.4, words);
  }
  assert.deepEqual(dream('a pond and a chair', 4), dream('a pond and a chair', 4));
});

test('it says what it heard and what it did not', () => {
  assert.equal(sketch('zxcv qwop', { kind: 'thing', size: 1, seed: 1 }), null);
  assert.equal(sketch('', { kind: 'thing', size: 1, seed: 1 }), null);
  const s = sketch('a flummoxed teapot that spits water when someone slaps', { kind: 'thing', size: 1, seed: 1 })!;
  assert.deepEqual(s.missed, ['flummoxed']);
  assert.ok(s.got.includes('teapot'));
  assert.ok(s.thing.habits.some((h) => h.on === 'slap' && h.do === 'spit'));
  const does = (words: string) => sketch(words, { kind: 'thing', size: 1, seed: 1 })!.thing.habits.map((h) => `${h.on} ${h.do}`);
  assert.ok(does('a lantern that glows at night').includes('night glow'));
  assert.ok(does('a bell that hums when a ring comes in').includes('wave note'));
  assert.ok(does('a door that opens when you come near').includes('near open'));
  assert.ok(does('a clock that spins').includes('always spin'));
  assert.ok(does('a drum that wakes a duck').some((h) => h.endsWith('hop')));
});

test('tweaks keep a thing readable, whoever made it', () => {
  const strange: Thing = { v: 1, kind: 'thing', name: 'Odd', parts: [{ s: 'block', p: [3.9, 0.2, -3.9], z: [0.4, 0.4, 0.4], c: '#808080' }, { s: 'star', p: [0, 3.8, 0], z: [6, 0.02, 1], r: [360, -360, 12], c: '#ffffff', m: 'glow', limb: 7 }], habits: Array.from({ length: LIMITS.habits }, () => ({ on: 'wave', do: 'hop' }) as const) };
  for (const from of [strange, ...['a sleepy bear holding a lantern', 'a robot', 'a house on a snail'].map((w) => sketch(w, { kind: 'thing', size: 2, seed: 2 })!.thing), sketch('a wizard hat', { kind: 'hat', size: 0.5, seed: 2 })!.thing]) {
    assert.ok(readThing(from).ok);
    for (const how of TWEAKS) {
      const t = tweak(from, how, 3);
      assert.ok(readThing(t).ok, `${from.name}, ${how}`);
      assert.notDeepEqual(t, from, `${from.name}, ${how} changed nothing`);
    }
  }
  const bear = sketch('a bear', { kind: 'thing', size: 1, seed: 2 })!.thing;
  assert.ok(span(tweak(bear, 'bigger')) > span(bear) * 1.2);
  assert.ok(span(tweak(bear, 'smaller')) < span(bear) * 0.85);
  assert.ok(tweak(bear, 'fewer parts').parts.length < bear.parts.length);
  assert.ok(tweak(bear, 'add glow').parts.some((p) => p.m === 'glow'));
  assert.ok(tweak(bear, 'add note').habits.some((h) => h.do === 'note'));
});

const keys = (i: Isle) => ({ shape: i.land.shape, size: i.land.size, height: i.land.height, ground: i.land.color, sky: JSON.stringify(i.sky), air: JSON.stringify(i.air), falls: JSON.stringify(i.falls), water: JSON.stringify(i.water), trees: JSON.stringify(i.trees), things: i.things.length, name: i.name, seed: i.seed, door: i.door });
const changed = (a: Isle, b: Isle) => { const p = keys(a) as Record<string, unknown>, q = keys(b) as Record<string, unknown>; return Object.keys(p).filter((k) => p[k] !== q[k]); };

test('an island where rain falls upwards and you sail between the trees', () => {
  const { isle, missed, surprise } = dream('an island where rain falls upwards and you sail between the trees', 12);
  assert.deepEqual([isle.falls.what, isle.falls.way, isle.land.shape], ['rain', 'up', 'scatter']);
  assert.ok(isle.water.level > 2 && isle.trees.count >= 20);
  assert.deepEqual(missed, []);
  assert.ok(surprise.length > 8 && surprise.length < 90);
});

test('a pond, a chair, nothing else', () => {
  const { isle } = dream('a pond, a chair, nothing else', 5);
  assert.equal(isle.trees.count, 0);
  assert.equal(isle.falls.what, 'nothing');
  assert.deepEqual(isle.things.map((t) => t.thing.name), ['Chair']);
});

test('changing an island moves only what the words mention, and never a kept tree', () => {
  const from = { ...dream('a cove with a teapot, blossom trees and a little rain', 8).isle, keep: [[3, -4.5], [0.25, 7]] as [number, number][] };
  const asks: [string, string[]][] = [['make the sky green', ['sky']], ['more trees', ['trees']], ['no trees', ['trees']], ['a red sea', ['water']], ['make it snow', ['falls']], ['low gravity', ['air']], ['a taller hill', ['shape', 'height']], ['add a small red boat', ['things']], ['remove the teapot', ['things']], ['higher water', ['water']], ['bigger', ['size']], ['rain falls sideways', ['falls', 'air']], ['call it Grandmother', ['name']], ['qwop', []], ['a scattered ring of nothing', ['shape']]];
  for (const [words, may] of asks) {
    const before = JSON.stringify(from), d = dream(words, 31, from);
    assert.equal(JSON.stringify(from), before, `${words}: the island you hand in is left alone`);
    assert.deepEqual(d.isle.keep, from.keep, words);
    for (const k of changed(from, d.isle)) assert.ok(may.includes(k), `"${words}" also moved ${k}`);
    if (may.length) assert.ok(changed(from, d.isle).length > 0, `"${words}" moved nothing`);
    assert.ok(d.surprise, words);
  }
});

test('island ideas: at least eighty, all understood, all readable', () => {
  assert.ok(ISLE_IDEAS.length >= 80);
  assert.equal(ISLE_STARTERS.length, 24);
  for (const words of [...ISLE_IDEAS, ...ISLE_STARTERS]) for (const seed of [1, 77]) {
    const d = dream(words, seed);
    assert.ok(d.got.length, `${words}: nothing heard`);
    assert.deepEqual(d.missed, [], words);
    assert.deepEqual(readIsle(JSON.parse(JSON.stringify(d.isle))), d.isle, words);
    assert.ok(d.isle.name.length <= 40 && d.surprise.length < 90, `${d.isle.name} / ${d.surprise}`);
    assert.doesNotMatch(`${d.isle.name} ${d.surprise}`, /[\u2014!]/);
  }
});

test('the colour somebody names is on all of it, also when two words make one thing', () => {
  for (const words of ['tall blue mushroom house', 'a blue teapot house', 'a green pumpkin lamp']) {
    const s = sketch(words, { kind: 'thing', size: 2.2, seed: 1 })!, want = words.includes('blue') ? [0.52, 0.68] : [0.18, 0.42];
    const hue = (c: string) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255) as [number, number, number], hi = Math.max(r, g, b), lo = Math.min(r, g, b), d = hi - lo; if (d < 0.12) return -1; return (((hi === r ? (g - b) / d : hi === g ? 2 + (b - r) / d : 4 + (r - g) / d) / 6) + 1) % 1; };
    const big = (p: (typeof s.thing.parts)[number]) => p.z[0] * p.z[1] * p.z[2], all = s.thing.parts.reduce((n, p) => n + big(p), 0), ours = s.thing.parts.filter((p) => hue(p.c) >= want[0]! && hue(p.c) <= want[1]!).reduce((n, p) => n + big(p), 0);
    assert.ok(ours / all > 0.15, `${words}: only ${Math.round((ours / all) * 100)} percent of it`);
  }
});
