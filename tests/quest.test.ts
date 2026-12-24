// The format, every kind of step, the notebook and the things that move, as plain functions.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { groundHeight } from '../shared/plan.ts';
import type { P3 } from '../shared/plan.ts';
import { asBeats, blank, BEAT, here, judge, lightUp, lively, newLog, accept, drop, further, fogCell, readLogRow, readQuest, sameBeat, seenIn, STEP_KINDS } from '../shared/quest.ts';
import type { Body, Memory, Seen, Step } from '../shared/quest.ts';
import { questFiles } from '../server/quest-files.ts';
import { arc, BARE, flight, gustAt, GUST, hops, propAt, settle, slapSpeed, slosh, sofaRide, swing, wayAt, wayLength } from '../shared/props.ts';
import { FIRES, nextDawn, PROPS, ROOF_DOOR } from '../shared/prop-list.ts';
import { BOOK } from '../shared/quest-room.ts';
import { checkQuest, checkWorld } from '../tools/night/check.ts';
import { land } from './fixtures/valley.ts';

const see = (now: number, at: P3, more: Partial<Seen> = {}, mode: Body['mode'] = 'stand', still = 9999): Seen => ({ now, me: { at, mode, still }, ...more });
const at: P3 = here('still-pool');

// ---------------------------------------------------------------- files

test('every quest in the world reads', () => {
  for (const raw of questFiles()) { const r = readQuest(raw); assert.ok(r.ok, r.ok ? '' : `${(raw as { id: string }).id}: ${r.why.join(' ')}`); }
  for (const id of ['door-in-the-bridge', 'everybodys-secret', 'footprints', 'scarecrow', 'worst-singer', 'boat-in-the-tree', 'upside-down-dinner', 'hill-jetty', 'tooth-marks', 'one-match', 'the-sofa', 'fish-and-stars', 'ear-to-the-tree', 'count-to-eight']) assert.ok(BOOK.has(id), id);
});
test('a file that would be no fun is turned away in plain words', () => {
  const good = questFiles().find((q) => (q as { id: string }).id === 'footprints') as Record<string, unknown>;
  const no = (change: Record<string, unknown>, says: RegExp) => { const r = readQuest({ ...good, ...change }); assert.ok(!r.ok && r.why.some((w) => says.test(w)), `${JSON.stringify(change).slice(0, 80)} ${r.ok ? 'was fine' : r.why.join(' | ')}`); };
  const s = { do: 'hush', at: 'still-pool', r: 3, beats: 8, say: 'Sit.' };
  no({ steps: [] }, /1 to 5 steps/); no({ steps: [s, s, s, s] }, /more than 3 times/); no({ steps: [{ ...s, beats: 900 }] }, /1 to 40/); no({ steps: [{ ...s, at: 'atlantis' }] }, /named place/);
  no({ steps: [{ do: 'kill', what: 'boar' }] }, /"do" is one of/); no({ steps: [{ do: 'carry', what: 'boar', to: 'peak', r: 3, say: 'Bring it.' }] }, /nothing is called that/);
  no({ missed: undefined }, /goes wrong/); no({ do: 'x'.repeat(200) }, /letters/); no({ who: 'nobody-here' }, /lives here/); no({ id: 'Bad Name' }, /file name/); no({ gives: {} }, /souvenir/); no({ collect: 20 }, /ignored/);
  no({ props: { pie: { at: 'still-pool' } } }, /no "look"/); no({ ask: ['see www.example.com now'] }, /would not say/);
  assert.ok(!readQuest('x').ok); assert.ok(!readQuest(null).ok);
});

test('the checker reads world/quests like everything else, and says what a person would mind', () => {
  const all = [...BOOK.values()], raw = () => questFiles().find((q) => (q as { id: string }).id === 'the-pillow') as Record<string, unknown>, says = (change: Record<string, unknown>, name = 'the-pillow') => checkQuest({ ...raw(), ...change }, name, all).join(' ');
  assert.deepEqual(checkWorld().filter((r) => r.what === 'quest' && r.problems.length), []); assert.equal(checkWorld().filter((r) => r.what === 'quest').length, questFiles().length); assert.equal(says({}), '');
  const page = readFileSync(new URL('../AGENTS.md', import.meta.url), 'utf8'), example = /```json\n(\{\n  "v": 1, "kind": "quest"[\s\S]*?)\n```/.exec(page)?.[1]; assert.ok(example, 'the page has an example'); assert.deepEqual(checkQuest(JSON.parse(example), 'cold-soup', all), [], 'and it passes');
  assert.match(says({}, 'other-name'), /same/); assert.match(says({ story: true }), /own story/); assert.match(says({ at: 'flat-frog' }), /asks less than/); assert.match(says({ body: undefined }), /nobody stands there/); assert.match(says({ at: [2, -2.95, 184] }), /under water|asks/); assert.match(says({ steps: [(raw().steps as unknown[])[1]] }), /Nobody does anything with the pillow/);
});

// ---------------------------------------------------------------- the kinds of step, one by one

test('answer: the shape of a rhythm counts, not its speed, and one gap off is nearly', () => {
  const t = (...beats: number[]) => beats.map((b) => b * BEAT);
  assert.equal(sameBeat([0, 1, 3], t(0, 1, 3)), 'yes'); assert.equal(sameBeat([0, 1, 3], t(0, 0.7, 2.1)), 'yes'); assert.equal(sameBeat([0, 1, 3], t(0, 1.25, 2.9)), 'yes');
  assert.equal(sameBeat([0, 1, 3], t(0, 2, 3)), 'no'); assert.equal(sameBeat([0, 1, 3], t(0, 1.5, 3)), 'nearly'); assert.equal(sameBeat([0, 1, 3], t(0, 1)), 'no'); assert.equal(sameBeat([0, 1, 3], t(0, 0.2, 0.5)), 'no');
  const step: Step = { do: 'answer', at: 'still-pool', r: 3, beat: [0, 1, 3], say: '' }, m = blank(), slap = (b: number, where = at) => judge(step, see(b * BEAT, where, { did: { k: 'slap', at: b * BEAT, power: 0.5 } }), m);
  assert.deepEqual(slap(0), { n: 1 }); slap(1); assert.equal(slap(3).done, true);
  slap(20); slap(22); assert.equal(slap(23).missed, 'first'); slap(30); slap(30.2); assert.equal(slap(30.5).missed, 'second');
  slap(40); slap(41); assert.deepEqual(judge(step, see(48 * BEAT, at), m), { n: 0, missed: 'third' }, 'stopping halfway is noticed');
  assert.deepEqual(slap(60, [at[0] + 30, at[1], at[2]]), {}, 'not from over there');
});
test('answer with a count: one slap, then eight beats of nothing at all', () => {
  const step: Step = { do: 'answer', at: 'last-stump/land', r: 3, count: 8, say: '' }, p = here('last-stump/land'), m = blank();
  const slap = (b: number, power = 0.8) => judge(step, see(b * BEAT, p, { did: { k: 'slap', at: b * BEAT, power } }), m), look = (b: number, still = 9999) => judge(step, see(b * BEAT, p, {}, 'stand', still), m);
  assert.equal(slap(0, 0.1).missed, 'second', 'too soft'); assert.equal(m.since, null);
  slap(1); assert.equal(slap(4).missed, 'first', 'a second slap spoils it');
  slap(10); assert.equal(look(14).done, undefined); assert.equal(look(15, 10).missed, 'third', 'walking off');
  slap(20); assert.equal(look(27.2).nearly, true); assert.equal(look(28.1).done, true);
});
test('leave: three to five beats are a knock, and the echo wants a pause in it', () => {
  const m = blank(), knock: Step = { do: 'leave', at: 'still-pool', r: 3, what: 'knock', say: '' }, echo: Step = { do: 'leave', at: 'still-pool', r: 3, what: 'echo', say: '' };
  const slap = (s: Step, b: number) => judge(s, see(b * BEAT, at, { did: { k: 'slap', at: b * BEAT, power: 0.5 } }), m);
  slap(knock, 0); slap(knock, 1); slap(knock, 1.5); assert.deepEqual(judge(knock, see(3 * BEAT, at), m), {}); assert.deepEqual(judge(knock, see(5 * BEAT, at), m).left, [0, 1, 1.5]);
  slap(knock, 10); assert.equal(judge(knock, see(14 * BEAT, at), m).missed, 'first');
  for (const b of [20, 21, 22, 23]) slap(echo, b);
  assert.equal(judge(echo, see(27 * BEAT, at), m).missed, 'second');
  for (const b of [30, 31, 31.5]) slap(echo, b);
  assert.equal(judge(echo, see(35 * BEAT, at), m).missed, 'third');
  for (const b of [40, 41, 41.5, 43]) slap(echo, b);
  assert.deepEqual(slap(echo, 44).left, [0, 1, 1.5, 3, 4]);
  assert.deepEqual(asBeats([0, 590, 1490]), [0, 1, 2.5]); assert.ok(lively([0, 1, 3]) && !lively([0, 1, 2, 3]));
});
test('hush and pose: stillness is counted in beats, and a twitch starts it again', () => {
  const sit: Step = { do: 'hush', at: 'still-pool', r: 3, beats: 8, sit: true, say: '' }, m = blank(), look = (b: number, mode: Body['mode'] = 'sit', still = 9999) => judge(sit, see(b * BEAT, at, {}, mode, still), m);
  assert.deepEqual(look(0, 'stand'), {}, 'standing is not sitting'); look(1); assert.ok((look(3).n ?? 0) > 1.9); assert.deepEqual(look(5, 'sit', 10), { n: 0, missed: 'first' }); assert.deepEqual(look(5.1, 'sit', 10), {}, 'said once');
  look(6); assert.equal(look(12.5).nearly, true); assert.equal(look(14.1).done, true);
  const flat: Step = { do: 'pose', at: 'still-pool', r: 3, beats: 4, as: 'flat', say: '' }, n = blank(), lie = (b: number, mode: Body['mode']) => judge(flat, see(b * BEAT, at, {}, mode), n);
  assert.deepEqual(lie(0, 'stand'), {}); lie(1, 'lie'); assert.equal(lie(5.1, 'lie').done, true);
});
test('reach: walking there is one thing, coming down on it another', () => {
  const m = blank(), walk: Step = { do: 'reach', at: 'still-pool', r: 2, say: '' }, fall: Step = { ...walk, from: 3 }, fly: Step = { ...walk, flying: true };
  const down = (fell: number, off = 0) => judge(fall, see(1e6, [at[0] + off, at[1], at[2]], { did: { k: 'land', fell, flat: false } }), m);
  assert.equal(judge(walk, see(0, at), m).done, true); assert.deepEqual(judge(walk, see(0, [at[0], at[1] + 6, at[2]]), m), {}, 'not from another floor'); assert.deepEqual(judge(fall, see(0, at), m), {});
  assert.equal(down(0.8).missed, 'first'); assert.equal(down(6, 4).missed, 'second'); assert.equal(down(6, 12).missed, 'third'); assert.deepEqual(down(6, 60), {}); assert.equal(down(6).done, true);
  assert.deepEqual(judge(fly, see(0, at), m), {}); assert.equal(judge(fly, see(0, at, {}, 'glide'), m).done, true);
});
test('fit: near enough to the note, two of them, and teeth in clay', () => {
  const m = blank(), step: Step = { do: 'fit', at: 'still-pool', r: 4, note: 44.6, near: 0.9, times: 2, say: '' }, put = (hum: number) => judge(step, see(0, at, { did: { k: 'fit', hum } }), m);
  assert.equal(put(50).missed, 'first'); assert.equal(put(40).missed, 'second'); assert.equal(put(45.9).missed, 'third'); assert.deepEqual(put(45.1), { n: 1, nearly: true }); assert.deepEqual(put(44), { done: true, n: 2 });
  assert.equal(judge({ do: 'fit', at: 'still-pool', r: 4, press: true, say: '' }, see(0, at, { did: { k: 'press' } }), blank()).done, true);
});
test('carry, slap, float and lead: what counts is where the thing is and how it is', () => {
  const far: P3 = [at[0] + 20, at[1], at[2]], thing = (p: P3, more = {}) => () => ({ at: p, level: 1, inside: false, held: false, mine: false, resting: true, calm: true, ...more });
  const carry: Step = { do: 'carry', what: 'x', to: 'still-pool', r: 3, level: 0.4, say: '' }, go = (prop: Seen['prop'], where = at) => judge(carry, see(0, where, { prop }), blank());
  assert.equal(go(thing(at)).done, true); assert.equal(go(thing(at, { held: true, mine: true })).done, true); assert.ok(!go(thing(at, { held: true })).done, 'not while somebody else walks through with it');
  assert.ok(!go(thing(at, { level: 0.2 })).done, 'not with an empty bowl'); assert.ok(!go(thing(far)).done); assert.ok(!go(thing(at), [at[0] + 60, at[1], at[2]]).done, 'not from far away');
  assert.deepEqual(judge({ ...carry, what: ['a', 'b'] }, see(0, at, { prop: (k) => thing(k === 'a' ? at : far)() }), blank()), { n: 1 });
  for (const slap of [{ do: 'slap', what: 'x', to: 'still-pool', near: 1.5, say: '' }, { do: 'float', what: 'x', to: 'still-pool', r: 1.5, say: '' }] satisfies Step[]) {
    assert.equal(judge(slap, see(0, far, { prop: thing(far, { inside: true }) }), blank()).done, true); assert.ok(!judge(slap, see(0, at, { prop: thing(far) }), blank()).done);
    assert.ok(!judge(slap, see(0, at, { prop: thing(at, { resting: false }) }), blank()).done, 'not while it still flies through');
  }
  const lead: Step = { do: 'lead', what: 'x', to: 'still-pool', r: 3, say: '' };
  assert.equal(judge(lead, see(0, at, { prop: thing(at) }), blank()).done, true); assert.ok(!judge(lead, see(0, at, { prop: thing(at, { calm: false }) }), blank()).done);
});
test('flop: flat and from high up; several small ones add up; two on one beat count double', () => {
  const step: Step = { do: 'flop', at: 'ice-pond/land', r: 6, force: 6, say: '' }, p = here('ice-pond/land'), hit = (m: Memory, fell: number, flat = true, both = false) => judge(step, see(0, p, { did: { k: 'land', fell, flat, both } }), m);
  assert.equal(hit(blank(), 7).done, true); assert.equal(hit(blank(), 7, false).missed, 'first'); assert.equal(hit(blank(), 2).missed, 'second'); assert.equal(hit(blank(), 3.2, true, true).done, true, 'together');
  const m = blank(); assert.equal(hit(m, 3).nearly, true); hit(m, 3); assert.equal(hit(m, 3).done, true, 'a third small one does it');
});
test('lineup, show, prop and ride', () => {
  const look: Step = { do: 'lineup', at: 'boat-tree/land', r: 3, look: 'boat-tree/look', within: 15, beats: 3, say: '' }, p = here('boat-tree/land'), to = here('boat-tree/look'), yaw = Math.atan2(to[0] - p[0], to[2] - p[2]), m = blank();
  assert.deepEqual(judge(look, see(0, p, { look: [yaw + 1, 0] }), m), {}); judge(look, see(0, p, { look: [yaw, 0] }), m); assert.deepEqual(judge(look, see(BEAT, p, { look: [yaw + 1, 0] }), m), { n: 0 });
  judge(look, see(BEAT, p, { look: [yaw + 0.1, 0] }), m); assert.equal(judge(look, see(4.1 * BEAT, p, { look: [yaw, 0] }), m).done, true);
  const show: Step = { do: 'show', at: 'still-pool', r: 4, what: 'x', beats: 2, say: '' }, prop = () => ({ at, level: 1, inside: false, held: false, mine: false, resting: true, calm: true }), n = blank();
  judge(show, see(0, at, { prop }, 'lounge'), n); assert.equal(judge(show, see(2.1 * BEAT, at, { prop }, 'lounge'), n).done, true); assert.deepEqual(judge(show, see(0, at, { prop: () => null }, 'lounge'), blank()), {});
  const heavy: Step = { do: 'prop', at: 'still-pool', r: 3, weight: 3, beats: 2, say: '' }, w = blank();
  assert.deepEqual(judge(heavy, see(0, at, { weight: 2 }), w), {}); judge(heavy, see(0, at, { weight: 3 }), w); assert.equal(judge(heavy, see(2.1 * BEAT, at, { weight: 3.5 }), w).done, true);
  assert.equal(judge({ do: 'ride', what: 'x', say: '' }, see(0, at, { did: { k: 'rode', what: 'x' } }), blank()).done, true);
  assert.equal(STEP_KINDS.length, 15);
});

// ---------------------------------------------------------------- the notebook

test('three things at once: a fourth puts the oldest aside with everything done so far', () => {
  const log = newLog();
  accept(log, 'a', 1); log.on.a!.s = 2; accept(log, 'b', 2); accept(log, 'c', 3); assert.equal(accept(log, 'd', 4), 'a'); assert.ok(log.on.a!.aside); assert.equal(log.follow, 'd');
  assert.equal(accept(log, 'a', 5), 'b'); assert.deepEqual(log.on.a, { s: 2, at: 5 }); drop(log, 'a'); assert.equal(log.follow, 'd');
  const q = BOOK.get('hill-jetty')!; accept(log, q.id, 6); assert.equal(further(log, q, 7), false); assert.equal(further(log, q, 8), true);
  assert.deepEqual(log.know, ['jetty']); assert.equal(log.done[q.id], 8); assert.equal(log.saying, q.id); assert.equal(further(log, q, 9), false);
});
test('a notebook from the disk is read line by line', () => {
  for (const text of [null, '{"v":2}', 'rubbish', '[]', '7']) assert.deepEqual(readLogRow(text), newLog());
  const log = readLogRow(JSON.stringify({ v: 1, on: { good: { s: 1, at: 3 }, '<b>': { s: 1 }, bad: { s: 'x' }, none: null }, done: { a: 1, b: 'x' }, know: ['shells', 7], been: 'x', fog: 'zz', follow: 'good', saying: '<i>' }));
  assert.deepEqual(log, { ...newLog(), on: { good: { s: 1, at: 3 } }, done: { a: 1 }, know: ['shells'], follow: 'good' });
});
test('the fog lifts round your feet and stays lifted', () => {
  const fog = lightUp('', 0, 200), c = fogCell(0, 200)!; assert.ok(seenIn(fog, c) && !seenIn(fog, fogCell(200, 500)!));
  const more = lightUp(fog, 200, 500); assert.ok(seenIn(more, c) && seenIn(more, fogCell(200, 500)!)); assert.ok(more.length < 230); assert.equal(fogCell(9999, 0), null);
});

// ---------------------------------------------------------------- things that fly, slide and are carried

test('a slap is a shovel: harder is further, everybody works out the same way, and it ends on the ground', () => {
  const from = land(40, 160), way = (p: number) => flight(from, slapSpeed(PROPS['the-sofa']!, from, 1, p), BARE).way, far = (p: number) => { const e = way(p).at(-1)!; return Math.hypot(e[1] - from[0], e[3] - from[2]); };
  assert.ok(far(0.2) > 0.8 && far(1) > far(0.5) && far(0.5) > far(0.2) && far(1) < 24, [far(0.2), far(0.5), far(1)].join()); assert.deepEqual(way(0.7), way(0.7));
  const e = way(1).at(-1)!; assert.ok(Math.abs(e[2] - groundHeight(e[1], e[3])) < 0.15); assert.ok(way(1).length < 60, 'one short message');
  assert.ok(wayAt(way(1), 400)[1] > from[1] + 1); assert.deepEqual(wayAt(way(1), 1e9), [e[1], e[2], e[3]]);
});
test('every guest can be sent through the roof from where they stand, by an honest aim', () => {
  const go = (id: string, off: number, power: number) => { const r = PROPS[id]!, yaw = Math.atan2(ROOF_DOOR.at[0] - r.home[0], ROOF_DOOR.at[2] - r.home[2]); return flight(r.home, slapSpeed(r, r.home, yaw + off, power, ROOF_DOOR), BARE, r.slap!.light ?? 1, ROOF_DOOR); };
  for (const id of ['agnes', 'nibs', 'otis']) {
    const hits = Array.from({ length: 20 }, (_, i) => go(id, 0.12, i / 19)).filter((f) => f.inside).length;
    assert.ok(hits >= 4 && hits <= 13, `${id}: ${hits} of 20 strengths go in`); assert.ok(!go(id, 1.7, 0.8).inside, 'not backwards');
  }
  assert.ok(wayLength(go('otis', 0, 0.8).way) > 1.8 * wayLength(go('nibs', 0, 0.8).way), 'the snail takes his time');
});
test('left on a steep face it slides to where it can stay; on a road it stays', () => {
  const steep = settle(land(-180, 470), BARE), road = settle(land(-112, 412), BARE);
  assert.ok(wayLength(steep.way) > 300, 'slides'); assert.ok(steep.way.at(-1)![2] < steep.way[0]![2]); assert.ok(wayLength(road.way) < 500);
});
test('the sofa runs down the whole road, always on or over the snow', () => {
  const way = sofaRide(land(-217, 507.5)), end = way.at(-1)!;
  assert.ok(end[2] < 24, `ends at ${end[2]}`); assert.ok(wayLength(way) > 25_000 && wayLength(way) < 70_000, String(wayLength(way))); assert.ok(JSON.stringify(way).length < 16_000, `${JSON.stringify(way).length} letters`);
  for (const [i, m] of way.entries()) if (i > 2) {
    assert.ok(m[2] >= groundHeight(m[1], m[3]) - 0.6, `${i}: ${m[2]} under ${groundHeight(m[1], m[3])}`);
    const p = way[i - 1]!, v = (Math.hypot(m[1] - p[1], m[3] - p[3]) / Math.max(1, m[0] - p[0])) * 1000; assert.ok(v < 32, `${v} m/s`);
  }
});
test('hops and arcs arrive', () => {
  const w = hops(land(150, 195), PROPS.nibs!.home, BARE); assert.ok(Math.hypot(w.at(-1)![1] - 150, w.at(-1)![3] - 190) < 0.1);
  const a = arc([0, 0, 0], [10, 0, 0], 5, 2); assert.equal(a.at(-1)![0], 2000); assert.ok(Math.max(...a.map((m) => m[2])) > 4.8);
});
test('water swings when you walk on and on, and a short stop saves it', () => {
  const s = { swing: 0, level: 1 }; let spilled = 0;
  for (let t = 0; t < 12; t += 0.1) if (slosh(s, 0.1, 2.9, 0, false).slopped) spilled++;
  assert.ok(spilled >= 1 && s.level < 1);
  const c = { swing: 0, level: 1 }; for (let t = 0; t < 30; t += 0.1) slosh(c, 0.1, t % 3.6 < 3 ? 2.9 : 0, 0, false);
  assert.equal(c.level, 1, 'three seconds, half a breath, on'); slosh(c, 0.1, 2, 12, false); assert.ok(c.level < 0.8, 'a hard landing');
  for (let i = 0; i < 60; i++) slosh(c, 0.1, 2, 30, false);
  assert.ok(c.level >= 0.12, 'never dry');
});
test('gusts whistle first and only blow on the mountain; the strength of a waiting tail swings by itself; fires are never far apart', () => {
  assert.equal(gustAt(100, 60, -214, 508), 'soon'); assert.equal(gustAt(GUST.warn + 100, 60, -214, 508), 'blows'); assert.equal(gustAt(GUST.every - 100, 60, -214, 508), 'calm'); assert.equal(gustAt(GUST.warn + 100, 1, 0, 160), 'calm');
  const all = Array.from({ length: 40 }, (_, i) => swing(i * 50)); assert.ok(Math.min(...all) < 0.2 && Math.max(...all) > 0.95); assert.ok(nextDawn(1e12) > 1e12 + 14 * 60_000);
  for (const [i, f] of FIRES.entries()) if (i) assert.ok(Math.hypot(f.at[0] - FIRES[i - 1]!.at[0], f.at[2] - FIRES[i - 1]!.at[2]) < 115, `fire ${i} is too far from the last`);
  assert.deepEqual(propAt({ s: 'rest', at: [1, 2, 3], yaw: 0, since: 0 }, 5), [1, 2, 3]);
});
