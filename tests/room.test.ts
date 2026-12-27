import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { beaverReports, Gestures } from '../shared/meet.ts';
import { judge } from '../shared/flop.ts';
import { plainIsle } from '../shared/isle.ts';
import { plainLog } from '../shared/log.ts';
import { SPOTS } from '../shared/plan.ts';
import { CROSS, POND, SLOTS, facing, msOf, stumpAt } from '../shared/pond.ts';
import { MODES, PHRASES, PROTOCOL } from '../shared/protocol.ts';
import type { ToYou } from '../shared/protocol.ts';
import { KeyValueStore, Ledger, MemoryStore, NIGHT, Room, RULES, ledgerOf, looksFine, newId, ownIsles, readTown, sha256, thingSize, tooBig, writeTown } from '../shared/room.ts';
import type { KeyValue, Store } from '../shared/room.ts';
import type { Thing } from '../shared/thing.ts';
import { friendlyName, hasBadWords, isFriendlyName, readLine, readName, withoutLinks } from '../shared/words.ts';

const COAT = { fur: 2, scarf: '#c4473a', hat: null };
const HELLO = { t: 'hello', v: PROTOCOL, key: null, name: null, coat: COAT, room: null };
const LOG = plainLog(0);
const stool = (name = 'A stool', more: Partial<Thing> = {}): Thing => ({ v: 1, kind: 'thing', name, parts: [{ s: 'rod', p: [0, 0.25, 0], z: [0.4, 0.5, 0.4], c: '#c9803a' }], habits: [], ...more });
const hat = (name = 'A teapot'): Thing => stool(name, { kind: 'hat' });

type Of<T extends ToYou['t']> = Extract<ToYou, { t: T }>;
/** A town on a pretend clock. `heard` keeps what each client was told. */
class Town {
  ms = 1_800_000_000_000;
  readonly heard = new Map<string, ToYou[]>();
  readonly store: Store;
  readonly rooms: Room[] = [];
  constructor(store: Store = new MemoryStore()) { this.store = store; }
  room(id = 'town', friends = false): Room {
    const r = new Room({ id, friends, store: this.store, now: () => this.ms, send: (to, m) => { const list = this.heard.get(to) ?? []; list.push(structuredClone(m)); this.heard.set(to, list); }, random: () => 0.37 });
    this.rooms.push(r);
    return r;
  }
  come(r: Room, client: string, more: object = {}): Of<'welcome'> { assert.ok(r.join(client, { ...HELLO, ...more }), JSON.stringify(this.heard.get(client))); return this.last(client, 'welcome'); }
  all<T extends ToYou['t']>(client: string, t: T): Of<T>[] { return (this.heard.get(client) ?? []).filter((m): m is Of<T> => m.t === t); }
  last<T extends ToYou['t']>(client: string, t: T): Of<T> { const found = this.all(client, t).at(-1); assert.ok(found, `${client} never heard "${t}"`); return found; }
  pass(ms: number): void { for (const end = this.ms + ms; this.ms < end;) { this.ms = Math.min(end, this.ms + 40); for (const r of this.rooms) r.tick(); } }
  /** Puts somebody somewhere, past the speed limit, the way a first step does. */
  put(r: Room, client: string, x: number, y: number, z: number, mode = 'stand'): void { const p = [...r.people.values()].find((q) => q.client === client)!; p.reach = Infinity; r.handle(client, { t: 'move', at: [x, y, z], yaw: 0, mode, vy: 0 }); }
}
const onStump = (t: Town, r: Room, client: string, stump: 'A' | 'B') => { const [x, z] = stumpAt(stump); t.put(r, client, x, POND.rim, z); };
const quietly = async (work: () => unknown) => { const was = console.error; console.error = () => {}; try { await work(); } finally { console.error = was; } };

test('presence counts joins, drops and returns and rounds a departure to an hour', () => {
  const t = new Town(), r = t.room(), a = t.come(r, 'a');
  assert.equal(t.last('a', 'presence').count, 1);
  const b = t.come(r, 'b');
  assert.equal(t.last('a', 'presence').count, 2);
  r.leave('b');
  assert.deepEqual(t.last('a', 'presence'), { t: 'presence', count: 1, lastLeft: Math.floor(t.ms / 3_600_000) * 3_600_000 });
  assert.equal(t.come(r, 'back', { key: b.key }).you.id, b.you.id);
  assert.equal(t.last('a', 'presence').count, 2);
  t.come(r, 'replaced', { key: a.key });
  assert.equal(t.last('replaced', 'presence').count, 2);
});

test('go finds a nearby landing and checks the live island door', () => {
  const t = new Town(), r = t.room(), a = t.come(r, 'a'), b = t.come(r, 'b');
  t.put(r, 'a', -2.6, 0, 12.4); t.put(r, 'b', -5, 0, 14);
  assert.equal(r.handle('a', { t: 'meet-go', to: b.you.id }), null);
  const trip = t.last('a', 'meet-trip');
  assert.ok(Math.hypot(trip.at[0] + 5, trip.at[2] - 14) < 4);
  assert.equal(t.last('b', 'meet-coming').by, a.you.id);
  assert.equal(r.handle('b', { t: 'isle-act', action: 'new', isle: plainIsle(1) }), null);
  const id = ownIsles(r.ledger.world, b.you.id)[0]!.id;
  r.handle('b', { t: 'place', where: id });
  assert.match(r.handle('a', { t: 'meet-go', to: b.you.id })!, /door is closed/);
  assert.equal(t.all('a', 'meet-trip').length, 1);
});

test('a mutual paw gives both beavers a private line until either lets go or leaves', () => {
  const t = new Town(), r = t.room(), a = t.come(r, 'a').you.id, b = t.come(r, 'b').you.id;
  t.come(r, 'c');
  assert.ok(r.handle('a', { t: 'say', to: b, text: 'Hello' }));
  assert.ok(r.handle('b', { t: 'paw', to: a, yes: true }));
  assert.equal(r.handle('a', { t: 'paw', to: b }), null);
  assert.equal(r.handle('b', { t: 'paw', to: a, yes: true }), null);
  assert.equal(r.handle('a', { t: 'say', to: b, text: 'Look at the pond.' }), null);
  assert.equal(r.handle('b', { t: 'say', to: a, text: 'The pond!' }), null);
  assert.equal(t.last('a', 'said').text, 'The pond!');
  assert.equal(t.last('b', 'said').by, b);
  assert.equal(t.all('c', 'said').length, 0);
  assert.ok(r.handle('a', { t: 'say', to: b, text: 'https://example.test' }));
  assert.equal(r.handle('a', { t: 'paw', to: b, letGo: true }), null);
  assert.ok(r.handle('b', { t: 'say', to: a, text: 'Still there?' }));
});

test('hiding drops words on the server and a report contains only identifiers and time', () => {
  const t = new Town(), r = t.room('FRIENDS', true), a = t.come(r, 'a'), b = t.come(r, 'b');
  r.handle('a', { t: 'meet-hide', id: b.you.id });
  r.handle('b', { t: 'phrase', n: 0 });
  r.handle('b', { t: 'say', text: 'It is quiet.' });
  r.aloud(b.you.id, 'A companion speaks.');
  assert.equal(t.all('a', 'said').length, 0);
  assert.ok(t.all('b', 'said').length);
  r.leave('a');
  assert.equal(t.come(r, 'back', { key: a.key, hidden: [b.you.id] }).people.length, 0);
  r.handle('back', { t: 'meet-report', id: b.you.id });
  assert.deepEqual(beaverReports(t.store), [{ at: t.ms, by: a.you.id, id: b.you.id, room: r.id }]);
});

test('reciprocal waves and close-time slaps count in pairs, and a spectator gets one card', () => {
  const t = new Town(), r = t.room(), a = t.come(r, 'a').you, b = t.come(r, 'b').you;
  a.at = [-3, 0, 9]; b.at = [-4, 0, 9]; a.mode = b.mode = 'stand';
  const g = new Gestures(), now = t.ms;
  assert.deepEqual(g.wave(a.id, b.id, now), { t: 'meet-wave', by: a.id, to: b.id, returned: false });
  assert.deepEqual(g.wave(b.id, a.id, now + 4000), { t: 'meet-wave', by: b.id, to: a.id, returned: true });
  assert.equal(g.slap(a, [a, b], now), null);
  assert.equal(g.slap(b, [a, b], now + 200)?.t, 'meet-high');
  assert.equal(g.slap(b, [a, b], now + 250), null);
  const facts = { height: 12, flat: 1, turns: 1, x: 0, z: 0, bell: false, plonk: false, together: false };
  const dive = { ...facts, ...judge(facts), id: 1, at: now, by: a.id, name: a.name };
  g.flop(dive, now);
  assert.equal(g.card(a, 1, 10, now + 100), null);
  assert.equal(g.card(b, 1, 10, now + 100)?.t, 'meet-card');
  assert.equal(g.card(b, 1, 1, now + 150), null);
  assert.equal(dive.score, judge(facts).score);
});

test('the maker\u2019s sheet gets its own complete wish and private build state', () => {
  const t = new Town(), r = t.room(), a = t.come(r, 'a');
  t.come(r, 'b');
  assert.ok(t.last('a', 'made').empty.includes('fire-side'));
  r.handle('a', { t: 'thing', spot: 'fire-side', thing: stool() });
  t.pass(1);
  r.handle('a', { t: 'wish', spot: 'meadow', text: 'A clock that floats' });
  const list = t.last('a', 'made');
  assert.equal(list.entries[0]?.label, 'A clock that floats');
  assert.ok(list.entries.some(x => x.label === 'A stool'));
  assert.equal(t.last('b', 'made').entries.length, 0);
  r.leave('a');
  t.come(r, 'back', { key: a.key });
  assert.deepEqual(t.last('back', 'made').entries, list.entries);
});

test('earth patches are owner-gated, bounded, sent live, replayed and sent to a late friend once', () => {
  const t = new Town(), r = t.room('mud', true), a = t.come(r, 'a'); t.come(r, 'b');
  r.handle('a', { t: 'isle-act', action: 'new', isle: { ...plainIsle(41), door: 'link' } });
  const i = ownIsles(r.ledger.world, a.you.id)[0]!;
  r.handle('a', { t: 'place', where: i.id, isle: i.isle }); r.handle('b', { t: 'place', where: i.id });
  const patch = { cells: [[1000, -80]], springs: [{ cell: 1000, rate: 1.6 }] };
  assert.notEqual(r.handle('b', { t: 'isle-earth', id: i.id, patch }), null);
  assert.notEqual(r.handle('a', { t: 'isle-earth', id: i.id, patch: { cells: [[999999, 4]] } }), null);
  assert.equal(r.handle('a', { t: 'isle-earth', id: i.id, patch }), null);
  assert.deepEqual(t.last('b', 'isle-earth').patch, patch);
  assert.ok(JSON.stringify(t.last('b', 'isle-earth')).length < 250);
  r.handle('b', { t: 'place', where: i.id, isle: plainIsle(999) });
  assert.equal(t.last('a', 'place').isle?.seed, 41, 'an arrival uses the saved island, not a visitor-supplied replacement');
  assert.equal(t.all('a', 'isles').length, 1, 'strokes do not rebroadcast whole islands');
  t.come(r, 'late'); const arrived = t.all('late', 'place').find(p => p.id === a.you.id)!;
  assert.equal(arrived.isle!.earth!.dig.slice(4000, 4004), 'ffb0');
  t.pass(400);
  const replay = new Ledger(t.store, t.ms, () => 0.37);
  assert.deepEqual(ownIsles(replay.world, a.you.id)[0]!.isle.earth, arrived.isle!.earth);
});

test('a minute at eight strokes per second reaches a friend 480 times and disk 20 times', () => {
  const t = new Town(), r = t.room('bank', true), a = t.come(r, 'a'); t.come(r, 'b');
  r.handle('a', { t: 'isle-act', action: 'new', isle: { ...plainIsle(41), door: 'link' } });
  const id = ownIsles(r.ledger.world, a.you.id)[0]!.id;
  for (const who of ['a', 'b']) r.handle(who, { t: 'place', where: id });
  const writes = () => t.store.load().facts.filter(f => f.k === 'isle-earth');
  for (let i = 0; i < 480; i++) {
    assert.equal(r.handle('a', { t: 'isle-earth', id, patch: { cells: [[1000, -i], [2000 + i, i]] } }), null);
    assert.equal(t.all('b', 'isle-earth').length, i + 1);
    t.pass(125);
  }
  t.pass(500);
  assert.equal(writes().length, 20);
  assert.equal(t.all('b', 'isle-earth').length, 480);
  assert.deepEqual(writes().at(-1)!.patch.cells[0], [1000, -479]);
  assert.deepEqual(new Ledger(t.store, t.ms, () => 0.37).world.isles, r.ledger.world.isles);
});

test('a queued island rename cannot overwrite a newer dig on disconnect', () => {
  const t = new Town(), r = t.room(), a = t.come(r, 'a');
  r.handle('a', { t: 'isle-act', action: 'new', isle: plainIsle(41) });
  const id = ownIsles(r.ledger.world, a.you.id)[0]!.id;
  r.handle('a', { t: 'place', where: id });
  for (let i = 0; i < 7; i++) assert.equal(r.handle('a', { t: 'isle-save', id, isle: { ...plainIsle(41), name: `Bank ${i}` } }), null);
  assert.equal(ownIsles(r.ledger.world, a.you.id)[0]!.isle.name, 'Bank 5');
  assert.equal(r.handle('a', { t: 'isle-earth', id, patch: { cells: [[5, -42]] } }), null);
  r.leave('a');
  const kept = ownIsles(new Ledger(t.store, t.ms, () => 0.37).world, a.you.id)[0]!.isle;
  assert.equal(kept.name, 'Bank 6');
  assert.equal(kept.earth?.dig.slice(20, 24), 'ffd6');
});

for (const stop of ['idle', 'sail', 'disconnect', 'replace']) test(`gathered earth survives ${stop}, including undo, dam and spring removal`, () => {
  const t = new Town(), r = t.room(), a = t.come(r, 'a');
  r.handle('a', { t: 'isle-act', action: 'new', isle: plainIsle(41) });
  const id = ownIsles(r.ledger.world, a.you.id)[0]!.id;
  r.handle('a', { t: 'place', where: id });
  const stroke = (patch: object) => assert.equal(r.handle('a', { t: 'isle-earth', id, patch }), null);
  stroke({ cells: [[5, -42]], springs: [{ cell: 5, rate: 1 }], dams: [{ cell: 9, axis: 0 }] });
  stroke({ cells: [[5, 0]], springs: [], dams: [] });
  const writes = () => t.store.load().facts.filter(f => f.k === 'isle-earth');
  assert.equal(writes().length, 0);
  if (stop === 'idle') t.pass(400);
  if (stop === 'sail') r.handle('a', { t: 'place', where: null });
  if (stop === 'disconnect') r.leave('a');
  if (stop === 'replace') r.handle('a', { t: 'isle-save', id, isle: plainIsle(42) });
  assert.equal(writes().length, 1);
  assert.deepEqual(writes()[0]!.patch, { cells: [[5, 0]], springs: [], dams: [] });
  assert.deepEqual(new Ledger(t.store, t.ms, () => 0.37).world.isles, r.ledger.world.isles);
});

test('SHA-256 agrees with the real one at every length that matters', () => {
  for (let n = 0; n < 200; n++) { const s = 'é'.repeat(n % 7) + 'x'.repeat(n); assert.equal(sha256(s), createHash('sha256').update(s).digest('hex')); }
});

test('you arrive with a name, a key and the four logs that came with the tree', () => {
  const t = new Town(), r = t.room(), w = t.come(r, 'a');
  assert.ok(isFriendlyName(w.you.name));
  assert.match(w.key, /^[\w-]{22}$/);
  assert.deepEqual(w.rim.map((l) => l.slot).sort((a, b) => a - b), [1, 3, 9, 12]);
  assert.ok(w.rim.every((l) => l.by === 'river' && l.maker === 'the river'));
  assert.equal(w.logs, 4);
  assert.equal(w.zero, r.zero);
});

test('your key brings you back, and only its hash is kept', () => {
  const store = new MemoryStore(), t = new Town(store), r = t.room(), w = t.come(r, 'a', { name: 'Ana Lena' });
  r.handle('a', { t: 'log', slot: 0, log: LOG });
  r.leave('a');
  assert.ok(!JSON.stringify(store.load()).includes(w.key));
  assert.ok(JSON.stringify(store.load()).includes(sha256(w.key)));
  const again = t.come(r, 'b', { key: w.key });
  assert.equal(again.you.id, w.you.id);
  assert.equal(again.you.name, 'Ana Lena');
  assert.notEqual(t.come(r, 'c', { key: `${w.key.slice(0, 21)}${w.key.endsWith('A') ? 'Q' : 'A'}` }).you.id, w.you.id);
});
test('a visitor who only looked leaves nothing behind, and a dropped line still finds them again', () => {
  const store = new MemoryStore(), t = new Town(store), r = t.room(), w = t.come(r, 'a');
  r.leave('a');
  assert.ok(!store.load().facts.some((f) => f.k === 'person'));
  t.pass(5000);
  assert.equal(t.come(r, 'b', { key: w.key }).you.id, w.you.id);
});
test('one person is in one place: a second window takes over from the first', () => {
  const t = new Town(), r = t.room(), other = t.room('town-2'), w = t.come(r, 'a');
  t.come(other, 'b', { key: w.key });
  assert.equal(r.people.size, 0);
  assert.match(t.last('a', 'no').why, /somewhere else/);
});
test('saying hello again on the same line comes back in by the front door', () => {
  const t = new Town(), r = t.room(), w = t.come(r, 'a');
  assert.equal(r.handle('a', { ...HELLO, key: w.key }), null);
  assert.equal(t.all('a', 'welcome').length, 2);
  assert.equal(t.last('a', 'welcome').you.id, w.you.id);
  assert.equal(r.people.size, 1);
});
test('a room holds a whole valley and tells the next one why', () => {
  const t = new Town(), r = t.room();
  for (let i = 0; i < RULES.people; i++) t.come(r, `p${i}`);
  assert.ok(RULES.people >= 32);
  assert.equal(r.join('late', HELLO), false);
  assert.match(t.last('late', 'no').why, /full/);
  assert.equal(r.join('old', { ...HELLO, v: 0 }), false);
  assert.match(t.last('old', 'no').why, /Reload/);
});

test('names are screened, and innocent ones are not', () => {
  for (const ok of ['Ana', 'Dickens', 'Jānis', 'Cockatoo', "O'Brien", 'Assam', '小林', 'Anna-Lena']) assert.ok(readName(ok).ok, ok);
  for (const bad of ['', 'a', 'x'.repeat(21), 'sh1t', 'f u c k', 'fuuuck', 'Fück', 'Admin', 'Old Plonk', 'go evil.com', '123', '<b>hi</b>', null, 7, {}]) assert.ok(!readName(bad).ok, String(bad));
  for (let i = 0; i < 500; i++) { const n = friendlyName(); assert.ok(readName(n).ok && !hasBadWords(n), n); }
  // One letter held down, a cut in the middle, or letters that only look the part.
  for (const bad of ['fuuck', 'fuckk', 'fu ck', 'f uck', 'fu-ck', "sh'it", 'ꜰᴜᴄᴋ', 'fυck', 'fuсk', 'fückk', 'Adm in', 'Nearly Team', 'Support', 'The town', 'Tansy', 'Pip Too', 'Architect']) assert.ok(!readName(bad).ok, bad);
  for (const ok of ['Niger', 'Nigeria', 'Trappist', 'Bramble Otter', 'Tansy Reed', 'Pippa', 'Felix', 'Shi Tao', 'Shi Ting', 'Shi T.', 'Ana L.', 'Anna L.', 'Bass Player', 'Asa', 'Al As', 'Ann Al Hadi', 'Modest Pip', 'Classic', 'Hancock Dale', 'Wickham']) assert.ok(readName(ok).ok, ok);
  for (const ok of ['Wash it by the pond', 'As soon as it is dark', 'A con man of a frog', 'It is as big as a boat', 'Push it in', 'Put it up, cap it', 'Put a duck on it', 'The pen is mine', 'A swing for Ana L.', 'A sign that says Shh it is sleeping', 'A little blue tit in a nest', 'A garden with a hoe and rake', 'It’s hit the water', "it's hit the pond"]) assert.ok(!hasBadWords(ok), ok);
  // Nothing that cannot be seen, and no towers of marks.
  for (const blank of ['\u3164\u3164', '\uffa0\u115f\u1160', '\u2800\u2800\u2800', '\u200b\u200d']) { assert.equal(readLine(blank, 20), null); assert.ok(!readName(blank).ok); }
  assert.equal(readLine('A' + '\u0301'.repeat(18), 20)!.normalize('NFD').length, 5);
  for (const line of ['Ti\u3164ny', 'Việt Nam', 'שָׁלוֹם', 'e\u200b\u0301t', '\u{1d160}'.repeat(5)]) { const once = readLine(line, 40)!; assert.equal(readLine(once, 40), once, line); }
  assert.equal(withoutLinks('see https://a.b/c and evil.com/x. ok'), 'see [link] and [link] ok');
  const t = new Town(), r = t.room();
  t.come(r, 'a', { name: 'f u c k' });
  assert.ok(isFriendlyName(t.last('a', 'welcome').you.name));
  assert.equal(t.last('a', 'no').what, 'coat');
});

test('slaps are pulled to within 0.6 beats of the town clock', () => {
  const t = new Town(), r = t.room();
  t.come(r, 'a'); onStump(t, r, 'a', 'A');
  t.pass(6000);
  const now = r.beat();
  r.handle('a', { t: 'slap', stump: 'A', x: 0, z: 7, beat: now + 500, hold: 0.9, off: 0 });
  assert.ok(Math.abs(t.last('a', 'wave').wave.at - now) <= 0.75);
});
test('your first slap ever is full strength, however clumsy, and only the first', () => {
  const t = new Town(), r = t.room(), w = t.come(r, 'a'), clumsy = () => ({ t: 'slap', stump: 'A', x: 0, z: 7, beat: r.beat(), hold: 0, off: 0.6 });
  onStump(t, r, 'a', 'A');
  r.handle('a', clumsy());
  assert.equal(t.last('a', 'wave').wave.q, 1);
  t.pass(1500);
  r.handle('a', clumsy());
  assert.ok(t.last('a', 'wave').wave.q < 0.5);
  r.leave('a');
  t.come(r, 'b', { key: w.key }); onStump(t, r, 'b', 'A');
  r.handle('b', clumsy());
  assert.ok(t.last('b', 'wave').wave.q < 0.5, 'and coming back does not make it new again');
});
test('an arrival says who was standing on the stump when it landed', () => {
  const t = new Town(), r = t.room();
  t.come(r, 'a'); onStump(t, r, 'a', 'A');
  const b = t.come(r, 'b').you.id, c = t.come(r, 'c').you.id, d = t.come(r, 'd').you.id;
  onStump(t, r, 'b', 'B'); t.put(r, 'c', 0.7, POND.rim, -POND.f); t.put(r, 'd', 0.8, POND.rim, -POND.f);
  r.handle('a', { t: 'slap', stump: 'A', x: 0, z: 7, beat: r.beat(), hold: 0.9, off: 0 });
  t.pass(msOf(CROSS) + 60);
  assert.equal(t.all('a', 'arrive').length, 0, 'the water swells for a moment first');
  t.put(r, 'b', 0, POND.rim, 0);
  t.pass(400);
  const { a, who } = t.last('a', 'arrive');
  assert.equal(a.stump, 'B');
  assert.deepEqual(who.sort(), [b, c].sort(), 'stepping off after it landed does not help');
  assert.ok(!who.includes(d));
});
test('someone who joins mid-wave gets the wave, and lands with everyone else', () => {
  const t = new Town(), r = t.room();
  t.come(r, 'a'); onStump(t, r, 'a', 'A');
  r.handle('a', { t: 'slap', stump: 'A', x: 0, z: 7, beat: r.beat(), hold: 0.9, off: 0 });
  const { wave } = t.last('a', 'wave');
  t.pass(2000);
  const late = t.come(r, 'late');
  assert.deepEqual(late.waves, [wave]);
  const beat = ((late.now - late.zero) / 60000) * 100;
  assert.ok(beat > wave.at + 3 && beat < wave.at + 4, 'and can tell where it has got to');
  t.pass(3500);
  assert.deepEqual(t.last('late', 'arrive').a, t.last('a', 'arrive').a);
});
test('a slap needs water, or a stump you are near', () => {
  const t = new Town(), r = t.room();
  t.come(r, 'a'); t.put(r, 'a', 20, 0, 20);
  assert.match(r.handle('a', { t: 'slap', stump: 'A', x: 0, z: 7, beat: 0, hold: 1, off: 0 })!, /too far/);
  assert.match(r.handle('a', { t: 'slap', stump: null, x: 20, z: 20, beat: 0, hold: 1, off: 0 })!, /water/);
  t.put(r, 'a', 0, 0.7, 2);
  assert.equal(r.handle('a', { t: 'slap', stump: null, x: 0, z: 2, beat: 0, hold: 1, off: 0 }), null);
  assert.ok(t.last('a', 'ripple').ripple.q > 0.5);
});

test('nobody walks faster than a beaver can', () => {
  const t = new Town(), r = t.room(), a = t.come(r, 'a').you.id;
  t.come(r, 'b');
  r.handle('a', { t: 'move', at: [10, 0, 10], yaw: 1, mode: 'walk', vy: 0 });
  assert.deepEqual(r.person(a)!.me.at, [10, 0, 10], 'the first step says where you are');
  for (let i = 0; i < 10; i++) { t.pass(100); r.handle('a', { t: 'move', at: [100, 0, 10], yaw: 1, mode: 'walk', vy: 0 }); }
  const x = r.person(a)!.me.at[0];
  assert.ok(x > 20 && x < 35, `went ${x - 10} m in a second`);
});
test('steps are sent in batches about twelve times a second, and nobody standing still is in them', () => {
  const t = new Town(), r = t.room(), a = t.come(r, 'a').you.id;
  t.come(r, 'b');
  for (let i = 0; i < 40; i++) { r.handle('a', { t: 'move', at: [i * 0.1, 0, 10], yaw: 0, mode: 'walk', vy: 1.5 }); t.pass(25); }
  const batches = t.all('b', 'moves');
  assert.ok(batches.length >= 7 && batches.length <= 14, `${batches.length} batches in a second`);
  assert.ok(batches.every(({ m }) => m.length === 1 && m[0]![0] === a && m[0]![5] === MODES.indexOf('walk') && m[0]![6] === 1.5));
  t.pass(300);
  const before = t.all('b', 'moves').length;
  t.pass(2000);
  assert.equal(t.all('b', 'moves').length, before);
});

test('two logs each, and never the one that sounds with yours', () => {
  const t = new Town(), r = t.room(), a = t.come(r, 'a').you.id;
  t.come(r, 'b');
  assert.equal(r.handle('a', { t: 'log', slot: 0, log: LOG }), null);
  const kept = t.last('a', 'kept');
  assert.equal(t.last('b', 'rim').log.id, kept.id);
  assert.equal(t.last('b', 'rim').log.by, a);
  assert.equal(r.handle('a', { t: 'log', slot: facing(0), log: LOG }), 'That one sounds with yours. Someone else has to fill it.');
  assert.equal(r.handle('b', { t: 'log', slot: facing(0), log: LOG }), null);
  assert.match(t.last('a', 'news').news[0]!.text, /sound together/);
  assert.match(r.handle('b', { t: 'log', slot: 0, log: LOG })!, /still in your paws/);
  assert.equal(r.handle('a', { t: 'log', slot: 2, log: LOG }), null);
  t.pass(3000);
  assert.match(r.handle('a', { t: 'log', slot: 4, log: LOG })!, /two logs/);
  assert.equal(r.sim.logs, 7);
});
test('two people racing for one slot, a hundred times: always one winner, and the other is told', () => {
  for (let i = 0; i < 100; i++) {
    const t = new Town(), r = t.room(), far = t.room('ABCDEF', true);
    t.come(r, 'a'); t.come(far, 'b');
    const go = [() => r.handle('a', { t: 'log', slot: 5, log: LOG }), () => far.handle('b', { t: 'log', slot: 5, log: LOG })];
    if (i % 2) go.reverse();
    const said = go.map((f) => f());
    assert.equal(said.filter((w) => w === null).length, 1);
    assert.equal(t.all('a', 'kept').length + t.all('b', 'kept').length, 1);
    assert.match([...t.all('a', 'no'), ...t.all('b', 'no')][0]!.why, /still in your paws/);
    assert.equal(ledgerOf(t.store).world.rim.filter((l) => l.slot === 5).length, 1);
    assert.equal(t.last('a', 'rim').log.id, t.last('b', 'rim').log.id, 'both copies of the town show the same log');
  }
});
function fill(t: Town, r: Room): string[] {
  const makers: string[] = [], open = () => [...Array(SLOTS).keys()].filter((s) => !ledgerOf(t.store).world.rim.some((l) => l.slot === s));
  for (let i = 0; open().length; i++) { const c = `f${makers.length}-${t.ms}`; t.come(r, c); makers.push(c); for (const s of open()) { r.handle(c, { t: 'log', slot: s, log: LOG }); } if (i > 20) throw new Error('never filled'); }
  return makers;
}
test('a full ring goes up the tree after six seconds and a fresh one opens with two river logs', () => {
  const t = new Town(), r = t.room(), other = t.room('ABCDEF', true);
  t.come(other, 'friend');
  const makers = fill(t, r);
  assert.match(r.logRule('anyone', 0)!, /about to go up/);
  t.pass(5500);
  assert.equal(t.all('friend', 'raise').length, 0);
  t.pass(700);
  const { band, rim } = t.last('friend', 'raise');
  assert.equal(band.n, 1);
  assert.equal(band.logs.length, SLOTS);
  assert.equal(rim.length, 2);
  assert.ok(rim.every((l) => l.by === 'river'));
  assert.notEqual(facing(rim[0]!.slot), rim[1]!.slot);
  assert.ok(t.all(makers[0]!, 'news').some((n) => n.news[0]!.kind === 'raised'));
  assert.equal(t.come(r, 'later').bands.length, 1);
  assert.equal(t.last('later', 'welcome').logs, 16);
});

test('you can take back your own latest piece, for ten minutes', () => {
  const t = new Town(), r = t.room();
  t.come(r, 'a'); t.come(r, 'b');
  r.handle('a', { t: 'log', slot: 0, log: LOG }); const first = t.last('a', 'kept').id;
  t.pass(1000);
  r.handle('a', { t: 'thing', spot: 'fire-side', thing: stool() }); const second = t.last('a', 'kept').id;
  assert.match(r.handle('b', { t: 'undo', id: second })!, /made yourself/);
  assert.match(r.handle('a', { t: 'undo', id: first })!, /last thing/);
  assert.equal(r.handle('a', { t: 'undo', id: second }), null);
  assert.equal(t.last('b', 'gone').id, second);
  assert.equal(r.handle('a', { t: 'undo', id: first }), null);
  assert.equal(t.last('b', 'gone').id, first);
  assert.equal(r.handle('b', { t: 'log', slot: 0, log: LOG }), null, 'the slot is open again');
  t.pass(11 * 60_000);
  assert.match(r.handle('b', { t: 'undo', id: t.last('b', 'kept').id })!, /ten minutes/);
});

test('it is kept how a thing was made, and nobody can write an AI under it by hand', () => {
  const t = new Town(), r = t.room(); t.come(r, 'a'); t.come(r, 'b');
  assert.equal(r.handle('a', { t: 'thing', spot: 'road-1', thing: stool('One'), how: 'words' }), null);
  assert.deepEqual([t.last('b', 'thing').thing.how, t.last('b', 'thing').thing.spot], ['words', 'road-1']);
  assert.equal(r.handle('b', { t: 'thing', spot: 'road-2', thing: stool('Two'), how: 'magic', ai: 'Somebody famous' } as never), null);
  assert.deepEqual([t.last('a', 'thing').thing.how, t.last('a', 'thing').thing.ai], [undefined, undefined]);
  t.pass(60_000);
  assert.equal(r.helped('Wren', 'a', { t: 'thing', spot: 'road-3', thing: stool('Three') }), null);
  assert.deepEqual([t.last('b', 'thing').thing.how, t.last('b', 'thing').thing.ai], ['ai', 'Wren']);
  t.pass(60_000);
  assert.equal(r.handle('b', { t: 'thing', spot: 'road-4', thing: stool('Four') }), null);
  assert.equal(t.last('a', 'thing').thing.ai, undefined, 'the name goes on one thing only');
});

test('one thing to a spot; changing it keeps every maker, and taking it back brings the old one out again', () => {
  const t = new Town(), r = t.room(), a = t.come(r, 'a').you.id, b = t.come(r, 'b').you.id;
  t.come(r, 'c');
  assert.equal(r.handle('a', { t: 'thing', spot: 'fire-side', thing: stool('One') }), null);
  const one = t.last('c', 'thing').thing;
  assert.match(r.handle('b', { t: 'thing', spot: 'fire-side', thing: stool('Two') })!, /stands there already/);
  t.pass(1000);
  assert.equal(r.handle('b', { t: 'thing', spot: 'fire-side', thing: stool('Two'), from: one.id }), null);
  const two = t.last('c', 'thing').thing;
  assert.deepEqual(two.rings.map((q) => q.by), [a]);
  assert.equal(two.from, one.id);
  assert.match(t.last('a', 'news').news[0]!.text, /carried on with your "One"/);
  assert.match(r.handle('c', { t: 'thing', spot: 'fire-side', thing: stool('Three'), from: one.id })!, /while you were working/);
  r.handle('c', { t: 'thing', spot: 'fire-side', thing: stool('Three'), from: two.id });
  assert.deepEqual(t.last('a', 'thing').thing.rings.map((q) => q.by), [a, b]);
  t.pass(1000);
  assert.equal(r.handle('c', { t: 'undo', id: t.last('c', 'kept').id }), null);
  assert.equal(t.last('a', 'thing').thing.id, two.id);
  ledgerOf(t.store).record({ k: 'back', at: t.ms, id: one.id });
  assert.equal(t.last('a', 'thing').thing.id, one.id, 'and any older version can be brought back');
});
test('things must fit their spot, turned the way they stand', () => {
  const rod = (len: number, r?: [number, number, number]) => stool('Rod', { parts: [{ s: 'rod', p: [0, len / 2, 0], z: [0.1, len, 0.1], c: '#c9803a', ...(r ? { r } : {}) }] });
  assert.equal(tooBig(rod(2), 'fire-side'), null);
  assert.match(tooBig(rod(2, [0, 0, 90]), 'fire-side')!, /across/);
  assert.match(tooBig(rod(3), 'fire-side')!, /tall/);
  const { wide, tall } = thingSize(rod(2, [0, 0, 30]));
  assert.ok(Math.abs(wide - (2 * Math.sin(Math.PI / 6) + 0.1 * Math.cos(Math.PI / 6))) < 1e-9 && Math.abs(tall - (2 * Math.cos(Math.PI / 6) + 0.1 * Math.sin(Math.PI / 6))) < 1e-9);
  const t = new Town(), r = t.room();
  t.come(r, 'a');
  assert.match(r.handle('a', { t: 'thing', spot: 'nowhere', thing: stool() })!, /no such spot/);
  assert.match(r.handle('a', { t: 'thing', spot: 'meadow', thing: hat() })!, /Hats go on heads/);
  for (const s of SPOTS) assert.equal(tooBig(stool(), s.id), null, `${s.id} is too small for a stool`);
});
test('in public a doubtful thing waits for a look; among friends it shows at once', () => {
  const t = new Town(), town = t.room(), friends = t.room('ABCDEF', true), rude = stool('Shit stool'), glary = stool('Lamp', { parts: Array.from({ length: 11 }, () => ({ s: 'ball', p: [0, 0.2, 0], z: [0.1, 0.1, 0.1], c: '#ffffff', m: 'glow' }) as const) });
  assert.ok(looksFine(stool()) && !looksFine(rude) && !looksFine(glary) && !looksFine(stool('buy at evil.com')));
  t.come(town, 'maker'); t.come(town, 'stranger'); t.come(friends, 'friend'); t.come(friends, 'host');
  town.handle('maker', { t: 'thing', spot: 'meadow', thing: rude });
  assert.equal(t.last('maker', 'thing').thing.state, 'waiting');
  assert.equal(t.all('stranger', 'thing').length + t.all('friend', 'thing').length, 0);
  friends.handle('host', { t: 'thing', spot: 'east-lawn', thing: glary });
  assert.equal(t.last('friend', 'thing').thing.state, 'shown');
  assert.equal(t.all('stranger', 'thing').length, 0);
  ledgerOf(t.store).record({ k: 'review', at: t.ms, id: t.last('maker', 'kept').id, ok: true });
  assert.equal(t.last('stranger', 'thing').thing.state, 'shown');
  assert.equal(t.last('maker', 'news').news[0]!.kind, 'hung');
});
test('a report hides a piece for you at once, and for everyone after two people', () => {
  const t = new Town(), r = t.room();
  for (const c of ['a', 'b', 'c', 'd']) t.come(r, c);
  r.handle('a', { t: 'thing', spot: 'meadow', thing: stool('Old') }); const old = t.last('a', 'kept').id;
  t.pass(1000);
  r.handle('b', { t: 'thing', spot: 'meadow', thing: stool('New'), from: old }); const { id } = t.last('b', 'kept');
  assert.match(r.handle('b', { t: 'report', id })!, /yours/);
  assert.equal(r.handle('c', { t: 'report', id }), null);
  assert.equal(t.last('c', 'thing').thing.id, old, 'you see what stood there before');
  assert.equal(t.all('d', 'gone').filter((g) => g.id === id).length, 0);
  assert.match(r.handle('c', { t: 'report', id })!, /already/);
  assert.equal(t.last('d', 'thing').thing.id, id);
  assert.equal(r.handle('a', { t: 'report', id }), null);
  assert.equal(t.last('d', 'thing').thing.id, old);
  r.handle('a', { t: 'log', slot: 0, log: { ...LOG, cut: LOG.cut.map((_, i) => (i > 10 && i < 20 ? 40 : 100)) } }); const log = t.last('a', 'kept').id;
  r.handle('c', { t: 'report', id: log });
  assert.equal(t.last('c', 'rim').log.plain, true);
  assert.ok(t.last('c', 'rim').log.log.cut.every((d) => d === 100));
  assert.equal(t.last('d', 'rim').log.plain, undefined);
  assert.match(r.handle('d', { t: 'report', id: t.last('d', 'welcome').rim[0]!.id })!, /river/);
});
test('Old Plonk wears the newest hat, and its maker hears how often it flew', () => {
  const t = new Town(), r = t.room(), w = t.come(r, 'a');
  t.come(r, 'b');
  assert.match(r.handle('a', { t: 'plonk-hat', thing: stool() })!, /only wears hats/);
  assert.equal(r.handle('a', { t: 'plonk-hat', thing: hat() }), null);
  assert.equal(t.last('b', 'hat').hat.thing.name, 'A teapot');
  r.leave('a');
  onStump(t, r, 'b', 'A');
  r.handle('b', { t: 'slap', stump: 'A', x: 0, z: 7, beat: r.beat(), hold: 0.9, off: 0 });
  t.pass(65_000);
  const [n] = t.come(r, 'c', { key: w.key }).news;
  assert.equal(n!.kind, 'thrown');
  assert.match(n!.text, /^Old Plonk was thrown at the bell (once|\d+ times) in your hat\.$/);
  assert.equal(t.last('c', 'welcome').hat!.thing.name, 'A teapot');
  r.leave('c');
  t.pass(1000);
  assert.equal(t.come(r, 'd', { key: w.key }).news.length, 0, 'news is told once');
});

test('wishes are kept, and strangers see only that one hangs there', () => {
  const t = new Town(), r = t.room(), w = t.come(r, 'a');
  t.come(r, 'b');
  assert.equal(r.handle('a', { t: 'wish', spot: 'meadow', text: '  a whale \n that hums ' }), null);
  assert.equal(t.last('a', 'wish').wish.text, 'a whale that hums');
  assert.equal(t.last('b', 'wish').wish.text, '');
  r.leave('a');
  ledgerOf(t.store).record({ k: 'wish-is', at: t.ms + 5, id: t.last('b', 'wish').wish.id, state: 'built', by: NIGHT });
  t.pass(1000);
  const back = t.come(r, 'c', { key: w.key });
  assert.equal(back.news[0]!.kind, 'built');
  assert.equal(back.wishes[0]!.state, 'built');
});
test('strangers have phrases; friends can type', () => {
  const t = new Town(), town = t.room(), friends = t.room('ABCDEF', true);
  t.come(town, 'a'); t.come(town, 'b'); t.come(friends, 'c'); t.come(friends, 'd');
  assert.match(town.handle('a', { t: 'say', text: 'hello' })!, /between friends/);
  assert.equal(town.handle('a', { t: 'phrase', n: 2 }), null);
  assert.equal(t.last('b', 'said').text, PHRASES[2]);
  assert.equal(friends.handle('c', { t: 'say', text: 'it is\u202e me' }), null);
  assert.equal(t.last('d', 'said').text, 'it is me');
  assert.equal(t.all('b', 'said').length, 1);
  assert.equal(town.handle('a', { t: 'paw', to: t.last('b', 'welcome').you.id }), null);
  assert.equal(t.last('b', 'paw').from, t.last('a', 'welcome').you.id);
});
test('islands: your own comes back, open ones are lights on the lake, and quick saves are gathered up', () => {
  const t = new Town(), r = t.room(), w = t.come(r, 'a');
  t.come(r, 'b');
  for (let i = 0; i < 12; i++) {
    assert.equal(r.handle('a', { t: 'isle-save', isle: { ...plainIsle(3), name: `Isle ${i}`, door: 'open' } }), null);
    if (i === 0) r.handle('a', { t: 'place', where: t.last('a', 'isles').own[0]!.id });
  }
  assert.equal(t.last('b', 'isles').isles[0]!.name, 'Isle 5');
  t.pass(100_000);
  const [card] = t.last('b', 'isles').isles;
  assert.equal(card!.name, 'Isle 11', 'the newest is written when there is room');
  assert.equal(card!.what, 'a round island');
  assert.equal(ledgerOf(t.store).isle(card!.id)!.name, 'Isle 11');
  assert.match(r.handle('b', { t: 'isle-link', repo: 'javascript:alert(1)' })!, /somebody\/some-repository/);
  assert.equal(r.handle('b', { t: 'isle-link', repo: 'some-body/my.island' }), null);
  assert.equal(t.last('a', 'isles').isles.find((c) => c.repo)!.repo, 'some-body/my.island');
  r.leave('a');
  assert.equal(t.come(r, 'c', { key: w.key }).isle!.name, 'Isle 11');
});
test('alone on your device, asking for an agent is answered honestly', () => {
  const t = new Town(), r = t.room('alone', true);
  t.come(r, 'me');
  assert.match(r.handle('me', { t: 'agent-invite' })!, /live town/);
  assert.equal(t.last('me', 'agent').state, 'none');
});

/** A pretend localStorage, with as little room as a real one. */
class Shelf implements KeyValue {
  readonly kept = new Map<string, string>();
  room = 5_000_000;
  get(k: string): string | null { return this.kept.get(k) ?? null; }
  set(k: string, v: string): void { let used = v.length; for (const [q, s] of this.kept) if (q !== k) used += q.length + s.length; if (used <= this.room) this.kept.set(k, v); }
  remove(k: string): void { this.kept.delete(k); }
}
test('solo: a town in a browser tab survives a reload', () => {
  const shelf = new Shelf(), t = new Town(new KeyValueStore(shelf, 'beaver.town')), r = t.room('alone', true), w = t.come(r, 'me');
  r.handle('me', { t: 'log', slot: 0, log: LOG });
  r.handle('me', { t: 'plonk-hat', thing: hat() });
  for (let i = 0; i < 450; i++) { t.pass(4000); r.handle('me', { t: 'coat', coat: { ...COAT, fur: i % 6 }, name: null }); }
  assert.ok(shelf.kept.size < 80, `${shelf.kept.size} keys: old facts are folded into a snapshot`);
  const next = new Town(new KeyValueStore(shelf, 'beaver.town'));
  next.ms = t.ms + 1000;
  const back = next.come(next.room('alone', true), 'me', { key: w.key, coat: null });
  assert.equal(back.you.id, w.you.id);
  assert.ok(back.rim.some((l) => l.by === w.you.id));
  assert.equal(back.hat!.thing.name, 'A teapot');
  assert.equal(back.you.coat.fur, 449 % 6);
});
test('solo: two tabs on one shelf never overwrite each other', () => {
  const shelf = new Shelf(), a = new Town(new KeyValueStore(shelf)), b = new Town(new KeyValueStore(shelf)), ra = a.room(), rb = b.room();
  a.come(ra, 'a'); b.come(rb, 'b');
  ra.handle('a', { t: 'log', slot: 0, log: LOG });
  rb.handle('b', { t: 'log', slot: 2, log: LOG });
  a.pass(2500); b.pass(2500);
  for (const store of [a.store, b.store, new KeyValueStore(shelf)]) assert.deepEqual(ledgerOf(store).world.rim.map((l) => l.slot).filter((s) => s === 0 || s === 2).sort(), [0, 2]);
});
test('solo: with no room left it says so, and with no shelf at all it plays on from memory', async () => {
  const shelf = new Shelf(), t = new Town(new KeyValueStore(shelf)), r = t.room();
  t.come(r, 'me');
  shelf.room = 0;
  await quietly(() => assert.match(r.handle('me', { t: 'log', slot: 0, log: LOG })!, /could not keep/));
  assert.equal(t.all('me', 'kept').length, 0, 'never "kept" when it was not');
  assert.ok(!ledgerOf(t.store).world.rim.some((l) => l.slot === 0));
  const none = new Town(new KeyValueStore({ get: () => null, set: () => {} })), rn = none.room();
  none.come(rn, 'me');
  assert.equal(rn.handle('me', { t: 'log', slot: 0, log: LOG }), null);
});

test('the town file holds no keys, no wish words and no names people did not choose, and a new town can start from it', () => {
  const t = new Town(), r = t.room(), a = t.come(r, 'a', { name: 'Ana' }), b = t.come(r, 'b');
  t.come(r, 'c', { name: 'Unseen' });
  r.handle('a', { t: 'log', slot: 0, log: LOG }); r.handle('b', { t: 'thing', spot: 'meadow', thing: stool('Hello') });
  r.handle('a', { t: 'thing', spot: 'east-lawn', thing: stool('Shit') });
  r.handle('a', { t: 'wish', spot: null, text: 'a secret about my cat' });
  fill(t, r); t.pass(7000);
  const { world } = ledgerOf(t.store), file = writeTown(world, t.ms), text = JSON.stringify(file);
  for (const secret of [a.key, b.key, sha256(a.key), 'secret about', b.you.name, 'Unseen', 'Shit']) assert.ok(!text.includes(secret), secret);
  assert.deepEqual(file.makers, { [a.you.id]: 'Ana' });
  assert.equal(file.wishes.waiting, 1);
  const fresh = new Town(new MemoryStore(JSON.parse(text))), w = fresh.come(fresh.room(), 'x');
  assert.equal(w.bands.length, 1);
  assert.equal(w.rim.length, 2);
  assert.equal(w.things[0]!.thing.name, 'Hello');
  assert.equal(w.bands[0]!.logs.find((l) => l.by === a.you.id)!.maker, 'Ana');
  assert.deepEqual(JSON.parse(JSON.stringify(writeTown(ledgerOf(fresh.store).world, t.ms))).bands, JSON.parse(text).bands);
});
test('a town file from a stranger is read with care', () => {
  assert.equal(readTown(null, 1), null);
  assert.equal(readTown({ v: 2 }, 1), null);
  const nasty = readTown({ v: 1, ring: -4, rim: [{ slot: 99 }, { id: '__proto__', slot: 1, log: LOG, by: 'x' }, null], bands: 'no', things: [{ id: 'taaa', by: 'baaa', spot: 'meadow', thing: { v: 1 } }, 7], makers: { __proto__: 'x', baaa: 'fuck' } }, 1)!;
  assert.deepEqual([nasty.ring, nasty.rim, nasty.bands, nasty.pieces, nasty.people], [1, [], [], [], []]);
});

test('nonsense of every kind is refused with a reason, and nothing breaks', () => {
  const t = new Town(), r = t.room();
  t.come(r, 'a'); t.come(r, 'b');
  let seed = 7;
  const dice = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; }, pick = <T>(list: readonly T[]): T => list[Math.floor(dice() * list.length)]!;
  const words = ['hello', 'move', 'slap', 'log', 'thing', 'plonk-hat', 'undo', 'wish', 'phrase', 'say', 'paw', 'coat', 'report', 'agent-invite', 'agent-mine', 'agent-home', 'agent-tell', 'agent-allow', 'offer-answer', 'isle-save', 'isle-link', 'ping', 'constructor', '__proto__', 'toString', ''];
  const junk = (): unknown => pick([null, undefined, true, -1, 0, 1e308, NaN, Infinity, -0, 3.7, '', 'x'.repeat(5000), '\u0000', '__proto__', 'constructor', [], {}, [[[]]], [NaN, 1, 2], [1, 2, 3], { v: 1 }, { v: 1, cut: [], wood: 0 }, { v: 1, cut: Array(32).fill(NaN), wood: 0 }, stool(), hat(), LOG, 'meadow', 'A']);
  const keys = ['at', 'yaw', 'mode', 'vy', 'stump', 'x', 'z', 'beat', 'hold', 'off', 'slot', 'log', 'spot', 'thing', 'from', 'id', 'text', 'n', 'to', 'yes', 'coat', 'name', 'key', 'room', 'v', 'meet', 'pointing', 'isle', 'repo'];
  for (let i = 0; i < 20_000; i++) {
    const m: Record<string, unknown> = { t: pick(words) };
    for (let k = 0; k < 5; k++) m[pick(keys)] = junk();
    const why = r.handle('a', dice() < 0.02 ? junk() : m);
    assert.ok(why === null || (typeof why === 'string' && why.length > 8), String(why));
    t.ms += 700;
    if (i % 50 === 0) { r.tick(); if (!r.people.has('a')) t.come(r, 'a'); }
  }
  assert.ok(!t.all('a', 'no').some((n) => /could not keep/.test(n.why)), 'nothing threw');
  for (const p of r.people.values()) assert.ok(p.me.at.every(Number.isFinite) && Number.isFinite(p.me.yaw));
  assert.equal(Object.getPrototypeOf({}).polluted, undefined);
  assert.doesNotThrow(() => JSON.stringify(ledgerOf(t.store).world));
});
test('too much of anything is slowed down, not punished', () => {
  const t = new Town(), r = t.room();
  t.come(r, 'a'); t.come(r, 'b');
  let through = 0;
  for (let i = 0; i < 100; i++) if (r.handle('a', { t: 'phrase', n: 0 }) === null) through++;
  assert.equal(through, 4);
  assert.equal(t.all('a', 'no').length, 1, 'and it is not answered a hundred times');
  r.leave('a'); t.come(r, 'a', { key: t.last('a', 'welcome').key });
  assert.notEqual(r.handle('a', { t: 'phrase', n: 0 }), null, 'coming back in does not reset it');
  t.pass(4000);
  assert.equal(r.handle('a', { t: 'phrase', n: 0 }), null);
});
test('ids are short, plain and never repeat', () => {
  const seen = new Set(Array.from({ length: 20_000 }, () => newId('t')));
  assert.equal(seen.size, 20_000);
  assert.match([...seen][0]!, /^t[a-z2-9]{10}$/);
});


test('several islands: new never touches old, rename, copy, delete, restore and eight-island limit', () => {
  const t = new Town(), r = t.room('friends', true), a = t.come(r, 'a');
  const own = () => ownIsles(ledgerOf(t.store).world, a.you.id);
  const act = (action: string, more: object = {}) => { t.ms += 25000; return r.handle('a', { t: 'isle-act', action, ...more }); };
  assert.equal(act('new', { isle: plainIsle(1) }), null);
  const first = structuredClone(own()[0]!);
  assert.equal(act('new', { isle: plainIsle(2) }), null);
  assert.deepEqual(own()[0], first);
  assert.equal(act('rename', { id: first.id, name: 'Quiet Harbour' }), null);
  assert.equal(own()[0]!.isle.name, 'Quiet Harbour');
  assert.notEqual(act('rename', { id: first.id, name: 'x'.repeat(41) }), null);
  assert.equal(act('copy', { id: first.id }), null);
  assert.equal(own().length, 3);
  assert.notEqual(own()[2]!.id, first.id);
  assert.deepEqual(own()[2]!.isle, own()[0]!.isle);
  assert.equal(r.handle('a', { t: 'place', where: first.id, isle: own()[0]!.isle }), null);
  assert.equal(act('delete', { id: first.id }), null);
  assert.equal(r.person(a.you.id)!.me.place, null);
  assert.equal(own().length, 2);
  assert.equal(t.last('a', 'isles').removed!.id, first.id);
  assert.equal(act('restore', { id: first.id }), null);
  assert.equal(own().find((i) => i.id === first.id)!.isle.name, 'Quiet Harbour');
  while (own().length < 8) assert.equal(act('new', { isle: plainIsle(own().length + 1) }), null);
  assert.match(act('new', { isle: plainIsle(99) })!, /eight islands/);
  assert.match(act('copy', { id: first.id })!, /eight islands/);
  assert.equal(own().length, 8);
});

test('only the owner can save, rename, copy, delete, restore or link an island', () => {
  const t = new Town(), r = t.room(), a = t.come(r, 'a'); t.come(r, 'b');
  r.handle('a', { t: 'isle-act', action: 'new', isle: plainIsle(1) });
  const i = ownIsles(ledgerOf(t.store).world, a.you.id)[0]!;
  for (const action of ['rename', 'copy', 'delete', 'restore', 'door']) {
    assert.notEqual(r.handle('b', { t: 'isle-act', action, id: i.id, name: 'Stolen', door: 'open' }), null);
  }
  assert.notEqual(r.handle('b', { t: 'isle-save', id: i.id, isle: plainIsle(2) }), null);
  assert.notEqual(r.handle('b', { t: 'isle-link', id: i.id, repo: 'someone/else' }), null);
  assert.notEqual(r.handle('b', { t: 'isle-act', action: 'new', id: i.id, isle: plainIsle(2) }), null);
  assert.equal(ownIsles(ledgerOf(t.store).world, a.you.id)[0]!.isle.seed, 1);
});

test('friends on a deleted island go home; latest deletion survives reload and expires after thirty days', () => {
  const t = new Town(), r = t.room('friends', true), a = t.come(r, 'a'); t.come(r, 'b');
  r.handle('a', { t: 'isle-act', action: 'new', isle: { ...plainIsle(1), door: 'link' } });
  const id = ownIsles(ledgerOf(t.store).world, a.you.id)[0]!.id;
  for (const c of ['a', 'b']) r.handle(c, { t: 'place', where: id, isle: plainIsle(1) });
  r.handle('a', { t: 'isle-act', action: 'delete', id });
  for (const c of ['a', 'b']) assert.match(t.last(c, 'isle-home').why, /owner deleted/);
  assert.equal(ledgerOf(t.store).isle(id), null);
  assert.notEqual(r.handle('b', { t: 'place', where: id }), null);
  r.leave('a');
  assert.equal(t.come(r, 'c', { key: a.key }).removed!.id, id);
  t.ms += 30 * 86400000;
  assert.notEqual(r.handle('c', { t: 'isle-act', action: 'restore', id }), null);
});

test('stale tabs and offline edits keep both versions instead of overwriting another island', () => {
  const t = new Town(), r = t.room(), a = t.come(r, 'a');
  r.handle('a', { t: 'isle-act', action: 'new', isle: plainIsle(1) });
  const first = ownIsles(ledgerOf(t.store).world, a.you.id)[0]!;
  t.ms += 100;
  r.handle('a', { t: 'isle-act', action: 'rename', id: first.id, name: 'From the other tab' });
  // This window has been away since before the rename, so what it holds is an older island with a newer change on it.
  t.come(r, 'late', { key: a.key });
  r.handle('late', { t: 'place', where: first.id });
  assert.equal(r.handle('late', { t: 'isle-save', id: first.id, base: first.at, isle: { ...first.isle, seed: 99 } }), null);
  const islands = ownIsles(ledgerOf(t.store).world, a.you.id);
  assert.equal(islands.length, 2);
  assert.equal(islands[0]!.isle.name, 'From the other tab');
  assert.equal(islands[1]!.isle.seed, 99);
  t.come(r, 'tab', { key: a.key });
  assert.equal(t.last('tab', 'welcome').own.length, 2);
  assert.notEqual(r.handle('tab', { t: 'isle-save', id: first.id, isle: plainIsle(88) }), null);
});

test('a crafted key never gets the tag, the islands or the things of somebody who is already here', () => {
  const t = new Town(), r = t.room(), key = 'craftedcraftedcrafted0', wished = t.come(r, 'probe', { key }).you.id;
  r.leave('probe');
  // The same town, but that tag already belongs to somebody with another key.
  const u = new Town(), q = u.room(), owner = u.come(q, 'owner'), mine = ledgerOf(u.store);
  mine.record({ k: 'person', at: u.ms, keeper: { ...mine.find(owner.key)!.keeper, id: wished } });
  mine.record({ k: 'isle-put', at: u.ms, by: wished, id: 'iownerisland', isle: plainIsle(4) });
  const thief = u.come(q, 'thief', { key });
  assert.notEqual(thief.you.id, wished);
  assert.equal(thief.own.length, 0);
  assert.notEqual(q.handle('thief', { t: 'isle-act', action: 'delete', id: 'iownerisland' }), null);
  // Somebody honest who has kept nothing is still the same beaver after the town restarts.
  const v = new Town();
  assert.equal(v.come(v.room(), 'x', { key }).you.id, wished);
});

test('quick changes from one window are one island, however slow the line is', () => {
  const t = new Town(), r = t.room(), a = t.come(r, 'a'), own = () => ownIsles(ledgerOf(t.store).world, a.you.id);
  r.handle('a', { t: 'isle-act', action: 'new', isle: plainIsle(1) });
  const first = own()[0]!;
  r.handle('a', { t: 'place', where: first.id });
  // Four changes sent before the answer to the first one has come back, so they all name the same old version.
  for (const seed of [2, 3, 4, 5]) { assert.equal(r.handle('a', { t: 'isle-save', id: first.id, base: first.at, isle: { ...first.isle, seed } }), null); t.ms += 30; }
  assert.deepEqual(own().map((i) => [i.id, i.isle.seed]), [[first.id, 5]]);
});

test('deleting one island leaves the GitHub link of another alone', () => {
  const t = new Town(), r = t.room(), a = t.come(r, 'a'), own = () => ownIsles(ledgerOf(t.store).world, a.you.id);
  ledgerOf(t.store).record({ k: 'isle', by: a.you.id, id: 'ifirstisland', isle: plainIsle(1), at: t.ms });
  assert.equal(r.handle('a', { t: 'isle-link', repo: 'somebody/harbour' }), null);
  assert.equal(r.handle('a', { t: 'isle-act', action: 'new', isle: plainIsle(2) }), null);
  const second = own().find((i) => i.isle.seed === 2)!;
  assert.equal(r.handle('a', { t: 'isle-act', action: 'delete', id: second.id }), null);
  assert.equal(own().find((i) => i.isle.seed === 1)!.repo, 'somebody/harbour');
});

test('old island facts replay the same id and door; open islands travel in the town file', () => {
  const t = new Town(), r = t.room(), a = t.come(r, 'a'), isle = { ...plainIsle(17), name: 'Old Harbour', door: 'link' as const };
  ledgerOf(t.store).record({ k: 'isle', by: a.you.id, id: 'ioldharbour', isle, at: t.ms });
  assert.deepEqual(ownIsles(ledgerOf(t.store).world, a.you.id)[0], { id: 'ioldharbour', isle, at: t.ms });
  ledgerOf(t.store).record({ k: 'isle', by: a.you.id, id: 'ioldharbour', isle: { ...isle, door: 'open' }, at: t.ms });
  const file = writeTown(ledgerOf(t.store).world, t.ms), store = new MemoryStore(file), restored = ledgerOf(store).world;
  assert.equal(restored.isles.ioldharbour!.id, 'ioldharbour');
  assert.equal(restored.isles.ioldharbour!.isle.door, 'open');
  assert.equal(restored.isles.ioldharbour!.isle.seed, 17);
});

test('island weight folds heavy facts into snapshots and bounds the whole collection', () => {
  class Counted extends MemoryStore {
    snapshots = 0;
    override snapshot(world: Parameters<MemoryStore['snapshot']>[0]): void { this.snapshots++; super.snapshot(world); }
  }
  const store = new Counted(), t = new Town(store), r = t.room(), a = t.come(r, 'a');
  const thing = stool(); thing.parts = Array.from({ length: 40 }, () => structuredClone(thing.parts[0]!));
  const isle = { ...plainIsle(1), things: Array.from({ length: 70 }, (_, n) => ({ id: `t${n}`, thing, at: [0, 0, 0] as [number, number, number], yaw: 0, size: 1 })) };
  assert.match(r.handle('a', { t: 'isle-act', action: 'new', isle })!, /small parts a visitor/, 'an island nobody’s phone could draw is not kept');
  // Islands from before there was such a limit still count towards what one person may keep.
  let refused: string | null = null;
  for (let n = 0; n < 7; n++) {
    t.ms += 25000; ledgerOf(store).record({ k: 'isle-put', by: a.you.id, id: `iheavyisl${n}a`, isle, at: t.ms });
    refused = r.handle('a', { t: 'isle-act', action: 'new', isle: plainIsle(n) }); if (refused) break;
    r.handle('a', { t: 'isle-act', action: 'delete', id: ownIsles(ledgerOf(store).world, a.you.id).find((i) => !i.id.startsWith('iheavy'))!.id });
  }
  assert.match(refused!, /heavy|room/);
  assert.ok(ownIsles(ledgerOf(store).world, a.you.id).length < 8);
  const id = ownIsles(ledgerOf(store).world, a.you.id)[0]!.id;
  for (let n = 0; n < 10; n++) ledgerOf(store).record({ k: 'isle-put', by: a.you.id, id, isle, at: t.ms + n });
  assert.ok(store.snapshots > 0, 'large isle-put facts count their real weight rather than 500 bytes');
});

test('two solo tabs keep the same person islands through independent shelves and compaction', () => {
  const shelf = new Shelf(), a = new Town(new KeyValueStore(shelf)), ra = a.room('alone', true), person = a.come(ra, 'a');
  ra.handle('a', { t: 'isle-act', action: 'new', isle: plainIsle(1) });
  const b = new Town(new KeyValueStore(shelf)), rb = b.room('alone', true); b.come(rb, 'b', { key: person.key });
  rb.handle('b', { t: 'isle-act', action: 'new', isle: plainIsle(2) });
  ra.handle('a', { t: 'isle-act', action: 'new', isle: plainIsle(3) });
  a.pass(2500); b.pass(2500);
  const reloaded = ledgerOf(new KeyValueStore(shelf)).world;
  assert.deepEqual(ownIsles(reloaded, person.you.id).map((i) => i.isle.seed).sort(), [1, 2, 3]);
});
