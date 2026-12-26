import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { test } from 'node:test';
import { MemoryStore, isUp, ledgerOf } from '../shared/room.ts';
import type { KeptWish, Piece } from '../shared/room.ts';
import { DAY, effect, quietDay, respectsPrivacy, utcDay } from '../shared/pulse.ts';
import type { PulseBatch } from '../shared/pulse.ts';
import { PAWS_TO_BUILD, REASONS } from '../shared/ruling.ts';
import { wishFor } from '../shared/town-decisions.ts';
import { PROTOCOL } from '../shared/protocol.ts';
import { Architect } from '../server/architect.ts';
import { BeaverReviews } from '../server/beaver-reviews.ts';
import { Desk } from '../server/desk.ts';
import { addressGroup, liveTown } from '../server/live.ts';
import { Pulse, PULSE_ROW } from '../server/pulse.ts';
import { sqliteStore } from '../server/store.ts';
import { remoteSource } from '../tools/night/source.ts';
import { choose } from '../tools/night/run.ts';

const midnight = Date.UTC(2026, 11, 22);
const batch = (n: number, more: Partial<PulseBatch> = {}): PulseBatch => ({
  t: 'pulse', visit: n.toString(16).padStart(32, '0'), age: 0, start: true, phone: true, returning: false,
  steps: [['came', 0]], words: [], hidden: false, end: false, ...more,
});
const pond = { room: 'a-room-that-must-not-be-kept', at: [8.23, 0, -0.01] as [number, number, number] };
const piece = (id: string, more: Partial<Piece> = {}): Piece => ({
  id, room: null, state: 'waiting', by: 'test-builder', rings: [], mark: 0, at: midnight, spot: 'fire-side',
  thing: { v: 1, kind: 'thing', name: 'A little stool', parts: [{ s: 'rod', p: [0, .25, 0], z: [.4, .5, .4], c: '#c9803a' }], habits: [] }, ...more,
});
const wish = (id: string, more: Partial<KeptWish> = {}): KeptWish =>
  ({ id, room: null, state: 'waiting', by: 'test-builder', at: midnight, spot: 'meadow', text: 'A bench for frogs', ...more });
const turn = async () => { await new Promise<void>(ok => setImmediate(ok)); };

test('pulse accepts only fixed data, counts a step once and keeps words only on their third visit', () => {
  const dir = mkdtempSync(join(tmpdir(), 'nearly-pulse-'));
  const path = join(dir, 'town.db'), store = sqliteStore(path);
  try {
    const pulse = new Pulse(store, () => midnight);
    pulse.hear('private-line', 'private-address', { ...batch(1), key: 'UNIQUE-PRIVATE-TEST-KEY', name: 'Unique Test Name', text: 'A private line never meant for town', words: ['pergola', 'TestName', 'uniquestestname', 'secrettext'] }, pond);
    pulse.hear('private-line', 'private-address', batch(1, { steps: [['came', 0], ['came', 0]], words: ['pergola'] }), pond);
    pulse.hear('another-line', 'another-address', batch(2, { words: ['pergola'], returning: true }), pond);
    pulse.tick();
    assert.doesNotMatch(store.privateGet!(PULSE_ROW)!, /pergola/);
    pulse.hear('third-line', 'third-address', batch(3, { words: ['pergola'] }), pond);
    pulse.hear('fourth', 'third-address', batch(4, { steps: [['private-action' as never, 0]] }), pond);
    pulse.hear('private-line', 'private-address', batch(1, { start: false, age: 120, end: true }), pond);
    const daily = pulse.totals.days[utcDay(midnight)]!;
    assert.equal(daily.visits, 3); assert.equal(daily.returning, 1); assert.equal(daily.steps.came, 3);
    assert.equal(daily.peak, 3); assert.equal(daily.together, 3);
    assert.equal(daily.left['1,-1'], 1); assert.equal(daily.minutes[1], 1);
    assert.deepEqual(pulse.totals.words, { pergola: 3 });
    pulse.tick();
    assert.doesNotMatch(store.privateGet!(PULSE_ROW)!, /pergola/);
    pulse.tick(true);
    assert.match(store.privateGet!(PULSE_ROW)!, /pergola/);
  } finally {
    store.close();
    const raw = readFileSync(path);
    for (const forbidden of ['UNIQUE-PRIVATE-TEST-KEY', 'Unique Test Name', 'A private line never meant for town', 'private-address', 'private-line', pond.room, batch(1).visit, '8.23', 'secrettext']) assert.equal(raw.includes(Buffer.from(forbidden)), false, forbidden);
    rmSync(dir, { recursive: true, force: true });
  }
});

test('an anonymous visit keeps its starting UTC day through midnight and a restart', () => {
  const store = new MemoryStore(), day = utcDay(midnight);
  let now = midnight - 1000;
  let pulse = new Pulse(store, () => now);
  pulse.hear('a', 'home', batch(1), pond);
  pulse.tick();
  now += 22_000;
  pulse = new Pulse(store, () => now);
  pulse.hear('b', 'home', batch(1, { start: false, age: 22, steps: [['first-slap', 21]] }), pond);
  pulse.hear('c', 'home', batch(2), pond);
  assert.equal(pulse.totals.days[day - 1]!.steps['first-slap'], 1);
  assert.equal(pulse.totals.days[day - 1]!.visits, 1);
  assert.equal(pulse.totals.days[day]!.visits, 1);
  now = midnight + 14 * DAY + 1;
  pulse.tick();
  assert.equal(new Pulse(store, () => now).totals.recent.length, 0);
  assert.equal(pulse.totals.days[day - 1]!.visits, 1);
});

test('ten thousand visits stay bounded and the minute flush only writes changes', t => {
  let now = midnight, writes = 0;
  const store = new MemoryStore();
  Object.assign(store, { privateBatch(rows: [string, string][]) { writes++; for (const [key, value] of rows) store.privateSet(key, value); } });
  const pulse = new Pulse(store, () => now), start = performance.now();
  for (let i = 0; i < 10000; i++) {
    pulse.hear(`line${i}`, `home${Math.floor(i / 8)}`, batch(i), pond);
    pulse.depart(`line${i}`);
  }
  pulse.tick();
  const ms = performance.now() - start;
  pulse.tick();
  now += 61_000; pulse.tick();
  const bytes = Buffer.byteLength(store.privateGet(PULSE_ROW)!) + Buffer.byteLength(store.privateGet('pulse:month:2026-12')!);
  assert.equal(writes, 1);
  assert.equal(pulse.totals.days[utcDay(now)]!.visits, 10000);
  assert.equal(pulse.totals.recent.length, 200);
  assert.ok(ms < 3000 && bytes < 24000);
  t.diagnostic(`10,000 visits in ${Math.round(ms)} ms, ${bytes} durable bytes, one transaction, 200 sampled visits`);
});

test('privacy signals and friends rooms never send a batch to the pulse', () => {
  assert.equal(respectsPrivacy(new Headers({ DNT: '1' })), true);
  assert.equal(respectsPrivacy(new Headers({ 'Sec-GPC': '1' })), true);
  const town = liveTown(new MemoryStore(), { now: () => midnight });
  const send = (room: string | null, dnt: boolean, n: number) => {
    const line = town.connect({ readyState: 1, bufferedAmount: 0, send() {}, close() {}, terminate() {} }, 'home', 'https://town.example', dnt);
    town.hear(line, { t: 'hello', v: PROTOCOL, room }, 50);
    town.hear(line, batch(n), 150);
  };
  send(null, true, 1); send('new', false, 2);
  assert.deepEqual(town.pulse.totals.days, {});
  send(null, false, 3);
  assert.equal(town.pulse.totals.days[utcDay(midnight)]!.visits, 1);
  town.architect.setSwitch('pulse', false);
  send(null, false, 4);
  assert.equal(town.pulse.totals.days[utcDay(midnight)]!.visits, 1);
  town.close();
});

test('the plain gate rules immediately, private pieces stay out, and owner undo is bounded', () => {
  let now = midnight;
  const store = new MemoryStore(), ledger = ledgerOf(store, now), a = new Architect(ledger, store, {}, () => now);
  ledger.record({ k: 'piece', at: now, piece: piece('good') });
  assert.equal(a.latest('piece', 'good')!.because, REASONS.fits);
  assert.equal(isUp(ledger.world, ledger.world.pieces['fire-side']![0]!), true);
  assert.ok(store.load().facts.some(f => f.k === 'ruling' && f.ruling.id === 'good'));
  const waiting = piece('remix', { from: 'good', by: 'bsomebodyel' });
  ledger.record({ k: 'piece', at: now, piece: waiting });
  assert.equal(a.latest('piece', 'remix')!.choice, 'ask');
  ledger.record({ k: 'piece', at: now, piece: piece('private', { room: 'FAMILY' }) });
  assert.equal(a.latest('piece', 'private'), undefined);
  assert.equal(a.owner('piece', 'private', 'yes'), null);
  const first = a.owner('piece', 'remix', 'yes')!;
  assert.equal(a.undo(first.stamp, true)?.choice, 'restore');
  assert.equal(a.undo(first.stamp, true), null);
  const second = a.owner('piece', 'remix', 'no')!;
  now += 10001;
  assert.equal(a.undo(second.stamp, true), null);
  assert.equal(a.undo(a.latest('piece', 'good')!.stamp, false)?.choice, 'restore');
});

test('carrying on goes up by itself after a while, a few an hour, and your own at once', () => {
  let now = midnight;
  const store = new MemoryStore(), ledger = ledgerOf(store, now), a = new Architect(ledger, store, {}, () => now);
  const put = (id: string, more: object) => { ledger.record({ k: 'piece', at: now, piece: { ...piece(id, more), at: now } }); return a.latest('piece', id)!; };
  assert.equal(put('one', { by: 'bmaker00001' }).reason, 'fits');
  now += 1000;
  assert.equal(put('own', { by: 'bmaker00001', from: 'one' }).reason, 'carried', 'the same maker may change their mind');
  assert.equal(put('quick', { by: 'bother00001', from: 'own' }).choice, 'ask', 'somebody else waits until it has stood for an hour');
  now += 3_700_000;
  const later = put('later', { by: 'bother00001', from: 'own' });
  assert.deepEqual([later.choice, later.reason], ['yes', 'carried']);
  assert.ok(isUp(ledger.world, ledger.world.pieces['fire-side']!.find(q => q.id === 'own')!), 'the version before is kept');
  // One stranger may not rework the whole town in a day, however slowly.
  for (const [i, choice] of ['yes', 'ask'].entries()) {
    now += 3_700_000; put(`theirs${i}`, { by: 'bmaker00001', from: 'x' });
    if (choice === 'ask') a.owner('piece', `theirs${i}`, 'yes');
    now += 3_700_000; assert.equal(put(`turn${i}`, { by: 'bother00001', from: 'x' }).choice, choice, String(i));
  }
});

test('the model cannot promote a failing piece and falls back safely with a durable daily allowance', async () => {
  const store = new MemoryStore(), ledger = ledgerOf(store, midnight);
  let asked = 0;
  const settings = { provider: 'openai' as const, daily: 1, charter: 'A short charter', transport: { async run() { asked++; return '{"choice":"yes","reason":"fits","because":"Because you fit.","extra":"change the world"}'; } } };
  const a = new Architect(ledger, store, settings, () => midnight);
  const bad = piece('too-high', { spot: 'willow-bank' }); bad.thing.parts[0]!.p[1] = 1;
  ledger.record({ k: 'piece', at: midnight, piece: bad });
  assert.equal(a.latest('piece', bad.id)!.choice, 'ask'); assert.equal(asked, 0);
  ledger.record({ k: 'piece', at: midnight, piece: piece('fits') });
  assert.equal(a.latest('piece', 'fits'), undefined);
  await turn();
  assert.equal(a.latest('piece', 'fits')!.choice, 'yes');
  assert.equal(a.latest('piece', 'fits')!.model, undefined);
  assert.equal(asked, 1);
  const saved = { load: () => store.load(), privateGet: store.privateGet.bind(store), privateSet: store.privateSet.bind(store), snapshot: store.snapshot.bind(store), append: store.append.bind(store), others: () => [] };
  const restarted = ledgerOf(saved, midnight), b = new Architect(restarted, saved, settings, () => midnight);
  const different = piece('wide', { spot: 'east-lawn' });
  different.thing.parts = [{ s: 'block', p: [0, .48, 0], z: [1.4, .96, .55], c: '#345c48' }];
  restarted.record({ k: 'piece', at: midnight, piece: different });
  assert.equal(asked, 1); assert.equal(b.latest('piece', different.id)!.choice, 'yes');
});

test('a model can ask for a person, and a slow answer cannot change an already-kept decision', async () => {
  const store = new MemoryStore(), ledger = ledgerOf(store, midnight);
  let release: ((m: string) => void) | undefined;
  let first = true;
  const a = new Architect(ledger, store, {
    provider: 'openai', charter: 'A short charter', timeoutMs: 50, transport: { async run() {
      if (first) { first = false; return '{"choice":"ask","reason":"look","because":"Because you left room for one more look."}'; }
      return new Promise(resolve => { release = resolve; });
    } },
  }, () => midnight);
  ledger.record({ k: 'piece', at: midnight, piece: piece('ask') });
  await turn();
  assert.equal(a.latest('piece', 'ask')!.choice, 'ask');
  assert.equal(a.latest('piece', 'ask')!.model, true);
  ledger.record({ k: 'piece', at: midnight, piece: piece('slow') });
  await new Promise(resolve => setTimeout(resolve, 80));
  assert.equal(a.latest('piece', 'slow')!.choice, 'yes');
  assert.equal(a.latest('piece', 'slow')!.model, undefined);
  release?.('{"choice":"no","reason":"look","because":"Because you made something doubtful."}');
  await turn();
  assert.equal(a.latest('piece', 'slow')!.choice, 'yes');
});

test('public wish consent, unique household paws, priority and erasure use lasting facts', () => {
  const store = new MemoryStore(), ledger = ledgerOf(store, midnight), a = new Architect(ledger, store, {}, () => midnight);
  for (const w of [wish('old'), wish('private', { room: 'FAMILY', offered: true }), wish('share', { offered: true }), wish('large', { offered: true, text: 'Rebuild the whole town' })]) ledger.record({ k: 'wish', at: midnight, wish: w });
  const [old, hidden, share, large] = ledger.world.wishes;
  assert.equal(wishFor(old!, 'outside', null).text, '');
  assert.equal(wishFor(hidden!, 'outside', null).text, '');
  assert.equal(wishFor(share!, 'outside', null).text, share!.text);
  assert.equal(large!.sharing, 'bigger');
  assert.equal(a.paw('old', 'v0', 'home'), false);
  for (let i = 0; i < PAWS_TO_BUILD; i++) assert.equal(a.paw('share', `v${i}`, `home${i}`), true);
  assert.equal(a.paw('share', 'another', 'home0'), false);
  assert.equal(a.paw('share', 'v0', 'other-home'), false);
  assert.equal(a.latest('priority', 'share')!.because, REASONS.backed);
  assert.equal(wishFor(share!, 'outside', null).paws, PAWS_TO_BUILD);
  assert.doesNotMatch(JSON.stringify(wishFor(share!, 'outside', null)), /home0|v0|"votes"/);
  ledger.forget('v0', false, 'discarded-visitor-key');
  assert.equal(ledger.world.wishes.find(w => w.id === 'share')!.votes!.length, PAWS_TO_BUILD - 1);
  assert.doesNotMatch(JSON.stringify(store.load()), /"v0"/);
  ledger.forget('test-builder', false, 'discarded-maker-key');
  assert.equal(ledger.world.rulings.length, 0);
  assert.doesNotMatch(JSON.stringify(store.load()), /test-builder/);
});

test('reporting twice records a reversible hold for the public piece', () => {
  const store = new MemoryStore(), ledger = ledgerOf(store, midnight), a = new Architect(ledger, store, {}, () => midnight);
  const p = piece('target');
  ledger.record({ k: 'piece', at: midnight, piece: p });
  ledger.record({ k: 'report', at: midnight, id: p.id, by: 'one', desk: true });
  assert.equal(ledger.world.verdicts[p.id], 'cleared');
  ledger.record({ k: 'report', at: midnight, id: p.id, by: 'two', desk: true });
  const hold = a.latest('piece', p.id)!;
  assert.equal(hold.choice, 'no'); assert.equal(hold.reason, 'reported');
  assert.equal(ledger.world.verdicts[p.id], 'hidden');
  assert.equal(a.undo(hold.stamp, false)?.choice, 'restore');
  assert.equal(ledger.world.verdicts[p.id], 'cleared');
});

test('closed doors admit generated invitations, and IPv6 spelling cannot make another household', () => {
  const town = liveTown(new MemoryStore(), { now: () => midnight });
  const come = (room: string | null) => {
    const heard: { t: string; room?: string; why?: string }[] = [];
    const line = town.connect({ readyState: 1, bufferedAmount: 0, send: text => heard.push(JSON.parse(text)), close() {}, terminate() {} }, 'home', 'https://town.example');
    town.hear(line, { t: 'hello', v: PROTOCOL, room }, 100);
    return heard;
  };
  const code = come('new').find(m => m.t === 'welcome')?.room;
  assert.ok(code);
  town.architect.setSwitch('doors', false);
  for (const uninvited of [null, 'new', 'QYUFDS']) assert.match(come(uninvited).find(m => m.t === 'no')?.why ?? '', /resting/);
  assert.equal(come(code).find(m => m.t === 'welcome')?.room, code);
  assert.equal(addressGroup('2001:db8:0:0:ffff::1'), addressGroup('2001:0db8::ff:12:31:93'));
  town.close();
});

test('desk routes, cookie lifetime and strict origin survive a flood of wrong guesses', async () => {
  const store = new MemoryStore(), town = liveTown(store, { now: () => midnight });
  const good = 'fixture-owner-key-at-least-24';
  const desk = new Desk(town, store, good, () => midnight);
  const at = 'https://desk.example';
  const get = (path: string, cookie?: string) => desk.handle(new Request(at + '/desk/api/' + path, { headers: cookie ? { Cookie: cookie } : {} }), 'same-home');
  const post = (path: string, input: object, cookie = '', origin = at) => desk.handle(new Request(at + '/desk/api/' + path, { method: 'POST', headers: { Origin: origin, Cookie: cookie }, body: JSON.stringify(input) }), 'same-home');
  for (const path of ['state', 'history', 'answer', 'report', 'undo', 'take-back', 'night', 'switch', 'sign-out']) assert.equal((await get(path)).status, 401);
  assert.equal((await post('sign-in', { key: good }, '', 'https://elsewhere.example')).status, 403);
  const misses = await Promise.all(Array.from({ length: 12 }, () => post('sign-in', { key: 'bad' })));
  assert.ok(misses.some(r => r.status === 429));
  const yes = await post('sign-in', { key: good });
  assert.equal(yes.status, 200);
  const header = yes.headers.get('Set-Cookie')!, cookie = header.split(';')[0]!;
  assert.match(header, /HttpOnly; Secure; SameSite=Strict; Path=\/; Max-Age=2592000/);
  assert.equal(store.privateGet('desk:sessions')!.includes(cookie.slice(cookie.indexOf('=') + 1)), false);
  assert.equal((await get('state', cookie)).status, 200);
  assert.equal((await post('switch', { key: 'doors', yes: false }, cookie, 'https://wrong.example')).status, 403);
  assert.equal(town.architect.switches.doors, true);
  assert.equal((await post('sign-out', {}, cookie)).status, 200);
  assert.equal((await get('state', cookie)).status, 401);
  const short = new Desk(town, store, 'short', () => midnight);
  assert.equal((await short.handle(new Request(at + '/desk/api/state'), 'home')).status, 503);
  town.close();
});

test('a protected night source puts an approved public small wish first and carries a ruling', async () => {
  const store = new MemoryStore(), town = liveTown(store, { now: () => midnight }), key = 'fixture-owner-key-at-least-24';
  const desk = new Desk(town, store, key, () => midnight);
  const request = (async (url, init) => desk.handle(new Request(url, init), 'home')) as typeof fetch;
  const night = remoteSource('https://nearly.example', key, request);
  const { ledger } = town;
  for (const q of [wish('private'), wish('slow', { offered: true, by: 'b2', at: midnight - 1 }), wish('fast', { offered: true }), wish('big', { offered: true, text: 'Rebuild the whole island' })]) ledger.record({ k: 'wish', at: midnight, wish: q });
  for (let i = 0; i < PAWS_TO_BUILD; i++) town.architect.paw('fast', `maker${i}`, `address${i}`);
  const list = await night.waiting();
  assert.deepEqual(list.map(q => q.id), ['slow', 'fast']);
  assert.equal(choose(list, new Set(), 1)[0]!.wish.id, 'fast');
  const made = await night.place('fire-side', piece('seat').thing, 'fast');
  assert.equal(town.architect.latest('piece', made)!.because, REASONS.built);
  await night.settle('fast', 'built', 'A stool is there now.');
  assert.ok((await night.standing()).some(p => p.id === made));
  assert.equal(await night.takeBack(made), true);
  assert.ok(!(await night.standing()).some(p => p.id === made));
  assert.throws(() => remoteSource('http://nearly.example', key), /secure/);
  town.close();
});

test('a two-report card never uses chat, one action lasts a day, and its tag can be erased', () => {
  const store = new MemoryStore();
  let now = midnight;
  const reports = [
    { at: now - 4, by: 'one', id: 'subject', room: 'town' },
    { at: now - 3, by: 'one', id: 'subject', room: 'town' },
    { at: now - 2, by: 'two', id: 'subject', room: 'town-2' },
    { at: now - 1, by: 'three', id: 'subject', room: 'FRIEND' },
  ];
  const reviews = new BeaverReviews(store, () => reports, () => now);
  assert.deepEqual(reviews.waiting(), [{ id: 'subject', newest: midnight - 2, line: 'Two beavers asked you to look at somebody.' }]);
  assert.equal(reviews.decide('subject', midnight - 3, true), false);
  assert.equal(reviews.decide('subject', midnight - 2, true), true);
  assert.equal(reviews.hidden('subject'), true);
  now += DAY;
  assert.equal(reviews.hidden('subject'), false);
  assert.deepEqual(reviews.waiting(), []);
  reviews.forget('subject');
  assert.doesNotMatch(store.privateGet('desk:beaver-reviews')!, /subject/);
});

test('impact uses seven whole days on each side and needs thirty visits per side', () => {
  const day = utcDay(midnight), days: Record<number, ReturnType<typeof quietDay>> = {};
  for (let i = -7; i < 8; i++) days[day + i] = { ...quietDay(), visits: i === 0 ? 999 : 5, steps: { 'made-thing': i < 0 ? 1 : 2 } };
  assert.equal(effect(days, midnight, 'made-thing', midnight + 7 * DAY), null);
  assert.deepEqual(effect(days, midnight, 'made-thing', midnight + 8 * DAY), { before: { visits: 35, rate: 20 }, after: { visits: 35, rate: 40 } });
  days[day + 1]!.visits = days[day + 2]!.visits = 1;
  assert.equal(effect(days, midnight, 'made-thing', midnight + 8 * DAY), null);
});
