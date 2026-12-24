// Many beavers in one big valley: who hears about whom, how often, how fast anybody may go, and links that bring a friend.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import { liveTown } from '../server/live.ts';
import { landingBeside } from '../shared/meet.ts';
import { cellGap, cellOf, NEAR, paceFor, SEND } from '../shared/near.ts';
import { rng } from '../shared/noise.ts';
import { groundHeight, inWorld } from '../shared/plan.ts';
import { MODES, PROTOCOL } from '../shared/protocol.ts';
import type { Mode, ToYou } from '../shared/protocol.ts';
import { square } from '../shared/pulse.ts';
import { MemoryStore, Room } from '../shared/room.ts';
import type { Store } from '../shared/room.ts';
import { slopeOf } from '../shared/slope.ts';
import { throwAt, THROWS } from '../shared/slings.ts';
import { waterAt } from '../shared/valley.ts';
import { spotOf } from '../shared/where.ts';
import { COLUMNS } from '../shared/wind.ts';

type Of<T extends ToYou['t']> = Extract<ToYou, { t: T }>;
const HELLO = { t: 'hello', v: PROTOCOL, key: null, name: null, coat: { fur: 0, scarf: '#3c4a86', hat: null }, room: null };
class Valley {
  ms = 1_800_000_000_000;
  readonly heard = new Map<string, ToYou[]>();
  readonly raw = new Map<string, ToYou[]>();
  readonly room = new Room({ id: 'town', friends: false, store: new MemoryStore(), now: () => this.ms, random: () => 0.4, send: (to, m) => { (this.heard.get(to) ?? this.heard.set(to, []).get(to)!).push(structuredClone(m)); (this.raw.get(to) ?? this.raw.set(to, []).get(to)!).push(m); } });
  come(client: string, x: number, z: number, y = groundHeight(x, z)): string { this.room.join(client, HELLO); this.step(client, x, y, z); return this.all(client, 'welcome')[0]!.you.id; }
  step(client: string, x: number, y: number, z: number, mode: Mode = 'run', vy = 0): string | null { return this.room.handle(client, { t: 'move', at: [x, y, z], yaw: 0, mode, vy, pitch: 0 }); }
  all<T extends ToYou['t']>(client: string, t: T): Of<T>[] { return (this.heard.get(client) ?? []).filter((m): m is Of<T> => m.t === t); }
  pass(ms: number, each?: (at: number) => void): void { for (const end = this.ms + ms; this.ms < end;) { this.ms = Math.min(end, this.ms + 40); each?.(this.ms); this.room.tick(); } }
  quiet(): void { this.heard.clear(); this.raw.clear(); }
}
/** How many times `who` is told a step of `about`. */
const told = (v: Valley, who: string, about: string) => v.all(who, 'moves').filter(({ m }) => m.some(([id]) => id === about)).length;

test('steps go at once to whoever is near, now and then to the middle distance, seldom to the far end, and the last one always arrives', () => {
  const v = new Valley(), run = v.come('run', 0, 170);
  v.come('beside', 6, 176); v.come('over-there', 0, 290); v.come('far', -217, 505);
  v.pass(2200); v.quiet();
  let z = 170; v.pass(8000, (at) => { if (at % 80 === 0) v.step('run', 0, 0, (z = 170 + ((at / 80) % 7) * 0.3)); });
  const [near, middle, far] = ['beside', 'over-there', 'far'].map((c) => told(v, c, run)) as [number, number, number];
  assert.ok(near > 85 && near <= 101, `${near} beside`); assert.ok(middle >= 23 && middle <= 27, `${middle} at 120 m`); assert.ok(far >= 3 && far <= 5, `${far} at 400 m`);
  v.pass(2200);
  for (const c of ['beside', 'over-there', 'far']) { const last = v.all(c, 'moves').flatMap(({ m }) => m).filter(([id]) => id === run).at(-1)!; assert.equal(last[3], Math.round(z * 100) / 100, `${c} knows where it stopped`); }
  v.quiet(); v.pass(4000); assert.equal(v.all('beside', 'moves').length, 0, 'nobody moved, nothing said');
});

test('everybody in one square is sent the very same message, so thirty cost little more than one', () => {
  const v = new Valley();
  for (let i = 0; i < 30; i++) v.come(`c${i}`, 1 + (i % 6) * 2, 1 + Math.floor(i / 6) * 3);
  v.quiet(); v.pass(80, () => { for (let i = 0; i < 30; i++) v.step(`c${i}`, 1.2 + (i % 6) * 2, 0, 1 + Math.floor(i / 6) * 3); });
  const messages = new Set([...v.raw.values()].flat().filter((m) => m.t === 'moves'));
  assert.ok(messages.size <= 2, `${messages.size} different messages for one square`);
});

test('thirty beavers all over the valley hear about a tenth of what they used to', () => {
  const v = new Valley(), roll = rng(4), at: [number, number][] = [];
  while (at.length < 30) { const x = -280 + roll() * 560, z = 80 + roll() * 550; if (inWorld(x, z)) at.push([x, z]); }
  at.forEach(([x, z], i) => v.come(`c${i}`, x, z));
  v.pass(3000); v.quiet();
  v.pass(10_000, (ms) => { if (ms % 80 === 0) at.forEach(([x, z], i) => v.step(`c${i}`, x + ((ms / 80) % 5) * 0.2, groundHeight(x, z), z)); });
  let rows = 0; for (const list of v.heard.values()) for (const m of list) if (m.t === 'moves') rows += m.m.length;
  const before = 30 * 30 * 12.5 * 10;
  assert.ok(rows < before * 0.2, `${(100 * rows / before).toFixed(0)} % of before`);
});

test('a browser is told to send often beside others and at the pond, and once a second when it is alone', () => {
  const v = new Valley(); v.come('a', 0, 170); v.pass(400);
  assert.equal(v.all('a', 'pace').at(-1)?.every, SEND.alone);
  v.come('b', 0, 290); v.pass(400); assert.equal(v.all('a', 'pace').at(-1)?.every, SEND.middling);
  v.come('c', 10, 180); v.pass(400); assert.equal(v.all('a', 'pace').at(-1)?.every, SEND.close); assert.equal(v.all('b', 'pace').at(-1)?.every, SEND.middling);
  assert.equal(paceFor(0, 9, Infinity), SEND.close, 'the pond is always exact');
  assert.equal(paceFor(0, 200, NEAR.close + 4, SEND.close), SEND.close, 'no flickering at the edge'); assert.equal(paceFor(0, 200, NEAR.close + 4, SEND.alone), SEND.middling);
});

test('four steps in one message are four steps: each is judged at its own moment', () => {
  const v = new Valley(), id = v.come('a', 0, 170); v.pass(2000);
  const path = (gap: number) => ({ t: 'path', p: [3, 2, 1, 0].map((k) => [k * 80, 0.4 * (4 - k) * gap, 0, 170, 0, 'run', 0, 0]) });
  assert.equal(v.room.handle('a', path(1)), null); assert.deepEqual(v.room.person(id)!.me.at, [1.6, 0, 170]);
  // The same four steps, claimed to be forty metres each.
  v.pass(320); v.room.handle('a', path(100)); assert.ok(v.room.person(id)!.me.at[0] < 1.6 + 12 * 1.4, 'no faster for being sent together');
  for (const bad of [{ t: 'path', p: [] }, { t: 'path', p: Array(40).fill([0, 0, 0, 0, 0, 'run', 0, 0]) }, { t: 'path', p: [[-5, 0, 0, 0, 0, 'run', 0, 0]] }, { t: 'path', p: ['x'] }, { t: 'path' }]) assert.ok(v.room.handle('a', bad), JSON.stringify(bad).slice(0, 60));
});

test('the townsfolk only call on people who are near town', () => {
  const v = new Valley(); v.come('home', 3, 14); v.come('away', 0, 300); v.pass(500); v.quiet(); v.pass(3000);
  assert.ok(v.all('home', 'folk').length > 6); assert.equal(v.all('away', 'folk').length, 0);
});

/** Metres somebody gets in a second when they claim far too many. */
function reachOf(mode: Mode, from: [number, number, number], way: [number, number, number], far = 60): number {
  const v = new Valley(), id = v.come('a', from[0], from[2], from[1]); v.step('a', ...from, mode); v.pass(1100);
  for (let i = 0; i < 10; i++) { v.pass(80); v.step('a', from[0] + way[0] * far, from[1] + way[1] * far, from[2] + way[2] * far, mode); }
  const at = v.room.person(id)!.me.at; return Math.hypot(...at.map((q, i) => q - from[i]!));
}
test('each way of moving has its own honest speed', () => {
  assert.ok(reachOf('run', [0, 0, 170], [1, 0, 0]) < 24); assert.ok(reachOf('slide', [0, 0, 170], [1, 0, 0]) > 40);
  assert.ok(reachOf('air', [0, 100, 170], [0, -1, 0]) > 55, 'a long fall is not cut short');
  assert.ok(reachOf('glide', [0, 40, 170], [0, 1, 0]) < 4, 'a leaf does not rise');
  const c = COLUMNS[0]!; assert.ok(reachOf('glide', [c.x, 8, c.z], [0, 1, 0], 16) > 9, 'except in the wind');
  const v = new Valley(), id = v.come('a', 0, 170, 100); assert.equal(v.step('a', 0, 60, 170, 'flail', -150), null, 'falling fast is not an error'); assert.ok(v.room.person(id)!.vy >= -64);
});

test('a sling may throw you, but only along its own arc, and only if you sat in it', () => {
  const q = THROWS.find((t) => t.sling.id === 'to-olddam')!, v = new Valley(), [x, z] = q.sling.from, id = v.come('a', x, z), b = v.come('b', x + 1.5, z);
  const fly = (client: string, who: string, to: readonly [number, number, number]) => { v.step(client, ...(to as [number, number, number]), 'fling', 10); const at = v.room.person(who)!.me.at; return Math.hypot(at[0] - to[0], at[1] - to[1], at[2] - to[2]) < 0.1; };
  assert.ok(!fly('b', b, throwAt(q, q.time * 0.7)), 'b never sat down');
  v.step('a', x, q.from[1], z, 'nest'); v.pass(1600, () => v.step('a', x, q.from[1], z, 'nest'));
  for (let t = 0.2; t <= q.time; t += 0.4) { v.pass(400); assert.ok(fly('a', id, throwAt(q, t)), `lost it after ${t.toFixed(1)} s`); }
  v.step('a', q.to[0], q.to[1], q.to[2], 'flop'); assert.ok(Math.hypot(v.room.person(id)!.me.at[0] - q.to[0], v.room.person(id)!.me.at[2] - q.to[2]) < 1, 'and lands');
  // Sitting in one does not open the sky.
  const w = new Valley(), c = w.come('a', x, z); w.step('a', x, q.from[1], z, 'nest'); w.pass(200); w.step('a', x - 90, 60, z + 20, 'fling'); assert.ok(Math.hypot(w.room.person(c)!.me.at[0] - x, w.room.person(c)!.me.at[2] - z) < 14);
  w.step('a', ...throwAt(q, q.time * 0.95), 'fling'); assert.ok(Math.hypot(w.room.person(c)!.me.at[0] - x, w.room.person(c)!.me.at[2] - z) < 60, 'nor does the arc take less time than it takes');
});

test('go to them works in the whole valley: on the ground beside them, never in the river, on a cliff or in the air', () => {
  for (const [x, z, high] of [[0, 168, 0], [-217, 505, 0], [-205, 232, 0], [212, 200, 0], [-20, 150, 0], [246, 552, 0], [-84, 396, 0], [-16, 640, 0], [120, 300, 40], [3, 620, 0], [-150, 470, 0]] as const) {
    const at: [number, number, number] = [x, groundHeight(x, z) + high, z], l = landingBeside({ at, yaw: 1 }, [], null);
    assert.ok(l, `nowhere beside ${x}, ${z}`); const [a, y, b] = l.at;
    assert.ok(inWorld(a, b) && waterAt(a, b) === null && Math.abs(y - groundHeight(a, b)) < 0.01, `beside ${x}, ${z}`); assert.ok(slopeOf(groundHeight, a, b).s < 1, `steep beside ${x}, ${z}`);
    if (!high && waterAt(x, z) === null) assert.ok(Math.hypot(a - x, b - z) < 18, `${Math.hypot(a - x, b - z).toFixed(0)} m from ${x}, ${z}`);
  }
  const v = new Valley(), a = v.come('a', -217, 505); v.come('b', 2, 14); v.pass(200);
  assert.equal(v.room.handle('b', { t: 'meet-go', to: a }), null); const trip = v.all('b', 'meet-trip')[0]!; assert.ok(Math.hypot(trip.at[0] + 217, trip.at[2] - 505) < 12);
});

// ---- come to me

const code = (n: number) => `c${'abcdefghjk'.slice(0, 9)}${n}`;
function town(store: Store = new MemoryStore(), clock = { now: 1_800_000_000_000 }) {
  const live = liveTown(store, { now: () => clock.now }), told: Record<string, ToYou[]> = {};
  const enter = (name: string, more: object = {}) => {
    const line = live.connect({ readyState: 1, bufferedAmount: 0, send: (t) => (told[name] ??= []).push(JSON.parse(t) as ToYou), terminate() {}, close() {} }, `10.0.0.${name.charCodeAt(0)}`, 'http://x');
    const say = (m: object) => live.hear(line, m, 200);
    say({ ...HELLO, ...more });
    const last = <T extends ToYou['t']>(t: T) => (told[name] ?? []).filter((m): m is Of<T> => m.t === t).at(-1);
    return { line, say, last, you: () => last('welcome')!.you.id, stand: (x: number, z: number) => { say({ t: 'place', where: null }); say({ t: 'move', at: [x, groundHeight(x, z), z], yaw: 0, mode: 'stand', vy: 0 }); } };
  };
  return { live, enter, told, clock, store };
}
test('a "Come to me" link puts a stranger down beside you, and where you stood once you have gone', () => {
  const t = town(), a = t.enter('a'); a.stand(-217, 505); a.say({ t: 'come-here', code: code(2) });
  assert.equal(a.last('kept')?.what, 'come-here');
  const b = t.enter('b', { come: code(2) }), to = b.last('come-to')!;
  assert.deepEqual([to.name, to.spot, to.here], [a.last('welcome')!.you.name, 'peak', true]);
  a.stand(-84, 396); b.say({ t: 'come-go' });
  assert.ok(Math.hypot(b.last('meet-trip')!.at[0] + 84, b.last('meet-trip')!.at[2] - 396) < 12, 'beside them, not where they were');
  t.live.disconnect(a.line);
  const c = t.enter('c', { come: code(2) }); assert.equal(c.last('come-to')!.here, false); c.say({ t: 'come-go' });
  assert.ok(Math.hypot(c.last('meet-trip')!.at[0] + 217, c.last('meet-trip')!.at[2] - 505) < 12, 'where they stood');
  const e = t.enter('e'), hid = e.you(); t.live.disconnect(e.line); const a2 = t.enter('a', { key: a.last('welcome')!.key, hidden: [hid] }); a2.stand(0, 170);
  assert.equal(t.enter('e', { key: e.last('welcome')!.key, come: code(2) }).last('come-to')!.here, false, 'whoever is hidden is not told where you are now'); assert.equal(e.last('come-to')!.spot, 'peak');
  c.say({ t: 'come-go' }); assert.equal(t.told.c!.filter((m) => m.t === 'meet-trip').length, 1, 'once');
  t.live.close();
});
test('the link leads into a friends’ room too, survives a restart, ends after a day, and gives no key away', () => {
  const store = new MemoryStore(), rows = new Map<string, string>(); Object.assign(store, { privateGet: (k: string) => rows.get(k) ?? null, privateSet: (k: string, v: string) => rows.set(k, v) });
  const t = town(store), a = t.enter('a', { room: 'new' }), room = a.last('welcome')!.room; a.stand(0, 170); a.say({ t: 'come-here', code: code(3) });
  assert.equal(t.enter('b', { come: code(3) }).last('welcome')!.room, room);
  assert.ok(!JSON.stringify([...rows.entries()].filter(([k]) => k === 'desk:comes')).includes(a.last('welcome')!.key));
  assert.ok(!JSON.stringify(t.told.b!.find((m) => m.t === 'come-to')).includes(a.you()), 'not even whose tag it is');
  t.live.close();
  const again = town(store, t.clock); assert.equal(again.enter('c', { come: code(3) }).last('welcome')!.room, room);
  again.clock.now += 86_400_001;
  const late = again.enter('d', { come: code(3) }); assert.equal(late.last('welcome')!.room, 'town'); assert.match(late.last('no')!.why, /ended/); again.live.close();
});
test('made-up codes, taken codes and too many of them are refused, and forgetting somebody closes their links', () => {
  const t = town(), a = t.enter('a'), b = t.enter('b'); a.stand(0, 170); b.stand(5, 170);
  for (const bad of ['', 'x', 'c123', `${code(2)}x`, 7, null]) { a.say({ t: 'come-here', code: bad }); assert.equal(a.last('no')?.what, 'come-here'); }
  a.say({ t: 'come-here', code: code(4) }); b.say({ t: 'come-here', code: code(4) }); assert.equal(b.last('no')?.what, 'come-here'); assert.equal(t.live.comes.find(code(4))!.by, a.you());
  for (let i = 5; i < 10; i++) { t.clock.now += 30_000; a.say({ t: 'come-here', code: code(i) }); }
  assert.equal(t.live.comes.find(code(4)), null, 'the oldest made room'); assert.ok(t.live.comes.find(code(9)));
  t.live.comes.forget(a.you()); assert.equal(t.live.comes.find(code(9)), null); t.live.close();
});

test('every place has a name, and the owner’s map reaches the whole valley', () => {
  assert.deepEqual([spotOf(0, 1, 2), spotOf(-12, 0, 4), spotOf(-217, 110, 505), spotOf(0, 0, 160), spotOf(0, 15, -38)], ['pond', 'town', 'peak', 'longgrass', 'dam']);
  assert.equal(square(4, 4), '0,0'); assert.equal(square(-217, 505), '-26,62'); assert.equal(square(900, 0), null);
  assert.equal(cellGap(cellOf(0, 100), cellOf(20, 100)), 0); assert.ok(cellGap(cellOf(0, 100), cellOf(200, 100)) > 150 && cellGap(cellOf(0, 100), cellOf(200, 100)) <= 200);
  assert.equal(MODES.indexOf('dizzy'), 17, 'old ways of moving keep their numbers');
});

test('nobody downloads the town’s memory or the folk’s walking map before they can play', () => {
  const root = resolve(import.meta.dirname, '..'), seen = new Set<string>();
  const walk = (file: string): void => { if (seen.has(file)) return; seen.add(file); for (const [, kind, from] of readFileSync(file, 'utf8').matchAll(/^(import|export)\b(?! type)[^;]*?from '(\.[^']+)'/gm)) if (kind && from!.endsWith('.ts')) walk(join(dirname(file), from!)); };
  walk(join(root, 'src/main.ts')); walk(join(root, 'src/engine/carver.ts'));
  const first = [...seen].map((f) => f.slice(root.length + 1).replaceAll('\\', '/'));
  assert.ok(first.includes('shared/small.ts') && first.length > 60);
  for (const heavy of ['shared/room.ts', 'shared/meet.ts', 'shared/folk-graph.ts', 'shared/folk-nav.ts']) assert.ok(!first.includes(heavy), `${heavy} is in the first download`);
  assert.ok(readdirSync(join(root, 'shared')).includes('room.ts'));
});
