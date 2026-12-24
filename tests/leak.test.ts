// One Leak Too Many: the rules of the dam, with the real room and a pretend clock.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fits, HOLES, inFront, LEAK, PLUG, shotFrom, thickness, tooFat, toPlace } from '../shared/leak.ts';
import type { Deed } from '../shared/leak.ts';
import type { LeakNews, LeakView } from '../shared/leak-room.ts';
import { bite, plainLog, SCALE } from '../shared/log.ts';
import type { LogShape } from '../shared/log.ts';
import { inTown } from '../shared/plan.ts';
import type { P3 } from '../shared/plan.ts';
import { inPond, stumpAt } from '../shared/pond.ts';
import { PROTOCOL } from '../shared/protocol.ts';
import type { Mode, ToYou } from '../shared/protocol.ts';
import { rng } from '../shared/noise.ts';
import { KeyValueStore, MemoryStore, Room } from '../shared/room.ts';
import type { Store } from '../shared/room.ts';
import { throwAt } from '../shared/slings.ts';
import { sqliteStore } from '../server/store.ts';
import { cloudStore } from '../cloud/store.ts';
import { chordOf } from '../src/play/leak-sound.ts';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const HELLO = { t: 'hello', v: PROTOCOL, key: null, name: null, coat: { fur: 0, scarf: '#3c4a86', hat: null as string | null }, room: null };
/** Two hours before the Dusk Bell. */
const NOON = Date.UTC(2027, 1, 3, 18);
const BEAT = 600;
const slim = (bites: number): LogShape => { let log = plainLog(0); for (let i = 0; i < bites; i++) log = bite(log, 0.15 + ((i * 0.37) % 0.7), 12, 3); return log; };

class Town {
  ms = NOON;
  store: Store;
  room: Room;
  id = 'town';
  readonly keys = new Map<string, string>();
  readonly ids = new Map<string, string>();
  heard = new Map<string, ToYou[]>();
  deeds: Deed[] = [];
  news: LeakNews | null = null;
  constructor(store: Store = new MemoryStore()) { this.store = store; this.room = this.open(); }
  private open(): Room {
    return new Room({ id: this.id, friends: false, store: this.store, now: () => this.ms, random: () => 0.4, send: (to, m) => {
      const list = this.heard.get(to) ?? this.heard.set(to, []).get(to)!; list.push(structuredClone(m)); if (list.length > 400) list.shift();
      if (m.t === 'leak' && to === [...this.room.people.keys()][0]) { this.news = structuredClone(m); this.deeds.push(...(m.did ?? [])); }
    } });
  }
  come(name: string, at: P3 = [0, 0, 14], hat: string | null = null): string {
    assert.ok(this.room.join(name, { ...HELLO, key: this.keys.get(name) ?? null, coat: { ...HELLO.coat, hat } }), JSON.stringify(this.heard.get(name)?.at(-1)));
    const w = this.heard.get(name)!.filter((m) => m.t === 'welcome').at(-1)!;
    this.keys.set(name, w.t === 'welcome' ? w.key : ''); this.ids.set(name, w.t === 'welcome' ? w.you.id : '');
    this.put(name, at);
    return this.ids.get(name)!;
  }
  put(name: string, at: P3, mode: Mode = 'stand'): void { const p = this.room.people.get(name)!; p.reach = Infinity; this.room.handle(name, { t: 'move', at, yaw: 0, mode, vy: 0 }); }
  do(name: string, what: string, p?: number, log?: LogShape): string | null { return this.room.handle(name, { t: 'leak', do: what, ...(p === undefined ? {} : { p }), ...(log ? { log } : {}) }); }
  sit(name: string, p: number): string | null { this.put(name, HOLES[p]!.stand); const why = this.do(name, 'sit', p); if (why === null) this.put(name, HOLES[p]!.seat, 'plug'); return why; }
  up(name: string, at?: P3): void { const p = HOLES[this.view().holes.find((h) => h.by === this.ids.get(name))?.p ?? 0]!; this.do(name, 'up'); this.put(name, at ?? p.stand); }
  pass(beats: number, each?: () => void): void { for (const end = this.ms + beats * BEAT; this.ms < end;) { this.ms = Math.min(end, this.ms + 40); this.room.tick(); each?.(); } }
  until(what: () => boolean, beats: number, each?: () => void): number { const from = this.ms; while (!what()) { assert.ok(this.ms - from < beats * BEAT, `waited ${beats} beats: ${JSON.stringify(this.news?.on)}`); this.pass(0.2, each); } return (this.ms - from) / BEAT; }
  view(): LeakView { assert.ok(this.news?.on, 'it is running'); return this.news.on; }
  get free(): number[] { return this.view().holes.filter((h) => !h.k && this.view().stretches.find((s) => s.id === HOLES[h.p]!.stretch)?.done === undefined).map((h) => h.p); }
  saw(d: Deed['d']): Deed[] { return this.deeds.filter((q) => q.d === d); }
  pull(name: string): string | null { this.put(name, PLUG.stand); return this.do(name, 'pull'); }
  /** The machine stops without a word, and comes back a little later. */
  crash(away: number): void { this.room.ledger.rooms.delete(this.room); this.ms += away; this.room = this.open(); this.news = null; }
}
const FAR: P3 = [0, 0, 14];

test('forty places, each its own note of one scale, each fifth of them a chord', () => {
  assert.equal(HOLES.length, 40);
  HOLES.forEach((p, i) => { assert.equal(p.id, i); assert.ok((SCALE as readonly number[]).includes(p.note), `${p.note} is not in the scale`); });
  for (let s = 0; s < 5; s++) { const own = HOLES.filter((p) => p.stretch === s); assert.equal(own.length, 8); assert.equal(new Set(own.map((p) => p.note)).size, 8, 'no note twice'); assert.ok(new Set(own.map((p) => p.size)).size >= 2, 'wide and slim ones'); }
  for (const p of HOLES) for (const q of HOLES) if (p.id < q.id) assert.ok(Math.hypot(p.at[0] - q.at[0], p.at[1] - q.at[1], p.at[2] - q.at[2]) > 1.4, `${p.id} and ${q.id} are on top of each other`);
});

test('every shot comes down in the pond, not on a stump, and nobody lands on anybody', () => {
  for (const p of HOLES) { const to = Array.from({ length: 5 }, (_, i) => shotFrom(p, 5 + i)); for (const q of to) { assert.ok(inPond(q.to[0], q.to[2], -0.6)); for (const s of ['A', 'B'] as const) assert.ok(Math.hypot(q.to[0] - stumpAt(s)[0], q.to[2] - stumpAt(s)[1]) > 1.2); for (let t = 0.2; t < q.time; t += 0.1) { const at = throwAt(q, t); assert.ok(inTown(at[0], at[2]) || p.stretch === 3); } } }
});

test('alone: two holes, Old Plonk in one, yours held for eight beats, he flies and then you do', () => {
  const t = new Town(); t.come('a');
  assert.match(t.do('a', 'pull')!, /plug/, 'not from across the square');
  assert.equal(t.pull('a'), null);
  t.until(() => t.view().holes.length === 2, 8);
  const began = t.ms;
  t.until(() => t.view().holes.some((h) => h.k === 'plonk'), 8);
  const mine = t.free[0]!;
  assert.equal(t.sit('a', mine), null);
  t.until(() => t.saw('chord').length === 1, 20);
  assert.ok((t.ms - began) / 1000 < 14, `${(t.ms - began) / 1000} s from the first hole to the chord`);
  t.until(() => t.saw('shot').length === 1, 6);
  const [shot] = t.saw('shot') as Extract<Deed, { d: 'shot' }>[];
  assert.equal(shot!.plonk, true); assert.deepEqual(shot!.who, []);
  // Your turn: stand in front of it.
  t.put('a', HOLES[shot!.p]!.stand);
  t.until(() => t.saw('shot').length === 2, 10);
  const again = t.saw('shot')[1] as Extract<Deed, { d: 'shot' }>;
  assert.deepEqual(again.who, [t.ids.get('a')]);
  // The room lets them fly exactly that way, and no other.
  const q = shotFrom(HOLES[again.p]!, again.n * 5), p = t.room.people.get('a')!; p.reach = 0;
  for (let s = 0.2; s < q.time; s += 0.2) { t.pass(1 / 3); const at = throwAt(q, s); t.room.handle('a', { t: 'move', at, yaw: 0, mode: 'fling', vy: 0 }); assert.ok(Math.hypot(p.me.at[0] - at[0], p.me.at[1] - at[1], p.me.at[2] - at[2]) < 0.1, `held back at ${s.toFixed(1)} s`); }
  t.put('a', FAR);
  t.until(() => t.news?.on === null, LEAK.funMost + 10);
  assert.equal(t.news!.end, 'open'); assert.equal(t.news!.left!.p, shot!.p); assert.equal(t.news!.left!.plonk, true); assert.equal(t.news!.left!.names.length, 1); assert.equal(t.news!.flood, 0);
});

test('there is always one more hole than beavers, and it opens in front of whoever comes', () => {
  const t = new Town(); t.come('p'); t.pull('p'); t.put('p', FAR); t.pass(7);
  for (let i = 0; i < 6; i++) {
    t.come(`b${i}`);
    const near = HOLES[[3, 4, 5, 6, 7, 2][i]!]!, was = new Set(t.view().holes.map((h) => h.p));
    t.put(`b${i}`, near.stand); t.pass(0.5);
    if (i === 0) assert.equal(t.view().holes.length, 2);
    else { const fresh = t.view().holes.filter((h) => !was.has(h.p)); assert.equal(fresh.length, 1, `beaver ${i + 1}`); if (!was.has(near.id)) assert.equal(fresh[0]!.p, near.id, 'right in front'); }
    assert.equal(t.view().holes.length, i + 2);
  }
});

test('whoever only stands about is not counted for long, and cannot walk up and down to hold everybody up', () => {
  const t = new Town(); for (const n of ['a', 'b', 'troll']) t.come(n);
  t.pull('a'); t.pass(7); t.sit('a', 0); t.put('troll', HOLES[4]!.stand); t.pass(0.4); t.put('b', HOLES[1]!.stand); t.pass(0.4);
  assert.equal(t.view().holes.length, 4);
  let side = 0; t.pass(LEAK.touch + LEAK.look * 2, () => { if (++side % 20 === 0) t.put('troll', side % 40 ? HOLES[4]!.stand : FAR); if (t.free.includes(1)) t.sit('b', 1); });
  // Two who play, three holes, and the two of them finish it whatever the third one does.
  assert.ok(t.saw('chord').length === 1, JSON.stringify(t.view()));
});

test('getting up costs a lamp a beat, never all of them', () => {
  const t = new Town(); t.come('a'); t.come('b'); t.pull('a'); t.pass(7); t.sit('a', 0); t.put('b', HOLES[1]!.stand); t.pass(0.4); t.sit('b', 1);
  t.until(() => t.view().stretches[0]!.lit === 6, 30);
  t.up('b'); t.pass(2.2); const { lit } = t.view().stretches[0]!; assert.ok(lit >= 3 && lit <= 5, `${lit}`);
  t.sit('b', 1); t.until(() => t.saw('chord').length === 1, 8);
});

test('leaving in the middle: a cork goes in with a squeak and the count goes on', () => {
  const t = new Town(); for (const n of ['a', 'b', 'c']) t.come(n);
  t.pull('a'); t.pass(7); t.sit('a', 0); t.sit('b', 1); t.pass(0.4); const third = t.free[0]!; t.sit('c', third); t.pass(0.4);
  assert.equal(t.view().holes.length, 4);
  t.until(() => t.view().stretches[0]!.lit === 4, 30);
  t.room.leave('c'); t.pass(1.2);
  assert.equal(t.view().holes.length, 3); assert.ok(t.saw('cork').some((d) => d.p === third));
  assert.ok(t.view().stretches[0]!.lit >= 4, 'nobody loses a beat by it');
  t.until(() => t.saw('chord').length === 1, 5);
});

test('coming late in a count opens nothing until it is over', () => {
  const t = new Town(); for (const n of ['a', 'b', 'late']) t.come(n);
  t.pull('a'); t.pass(7); t.sit('a', 0); t.put('b', HOLES[1]!.stand); t.pass(0.4); t.sit('b', 1); t.until(() => t.view().stretches[0]!.lit === LEAK.sure, 30);
  t.put('late', HOLES[4]!.stand); t.pass(1); assert.equal(t.view().holes.length, 3);
  t.until(() => t.saw('chord').length === 1, 6);
});

test('a log goes in if its size fits, and a wrong one flies out', () => {
  const t = new Town(); t.come('a'); t.come('b'); t.pull('a'); t.pass(7);
  const fat = plainLog(0), thin = slim(60), middling = slim(14);
  assert.ok(fits(2, fat) && !fits(1, fat) && !fits(0, fat)); assert.ok(fits(0, thin) && !fits(2, thin)); assert.ok(fits(1, middling), `${thickness(middling)}`); assert.ok(tooFat(0, fat) && !tooFat(2, thin));
  assert.equal(HOLES[0]!.size, 1); t.put('a', HOLES[0]!.stand);
  assert.equal(t.do('a', 'log', 0, fat), null); const [wrong] = t.saw('wrong') as Extract<Deed, { d: 'wrong' }>[]; assert.equal(wrong!.fat, true); assert.ok(t.free.includes(0));
  assert.equal(t.do('a', 'log', 0, middling), null); assert.equal(t.view().holes.find((h) => h.p === 0)!.k, 'log');
  assert.match(t.sit('b', 0)!, /already/);
  assert.equal(t.do('a', 'log', 0, { nonsense: true } as never), 'That is not a log.');
  // One log in, one beaver on another: the third beaver-less hole is in front of whoever is free.
  t.pass(1); const open = t.free; t.sit('b', open[0]!); t.pass(0.4); t.put('a', HOLES[t.free[0]!]!.stand); t.until(() => t.saw('shot').length === 1, 40);
  assert.deepEqual((t.saw('shot')[0] as Extract<Deed, { d: 'shot' }>).who, [t.ids.get('a')], 'the one who chewed a log is free to fly first');
});

test('a hat holds four beats, needs a head to come from, and a rest', () => {
  const t = new Town(); t.come('a', FAR, 'propeller'); t.come('b'); t.pull('a'); t.pass(7);
  t.put('b', HOLES[1]!.stand); assert.match(t.do('b', 'hat', 1)!, /hat on your head/);
  t.put('a', HOLES[0]!.stand); assert.equal(t.do('a', 'hat', 0), null); assert.equal(t.view().holes.find((h) => h.p === 0)!.k, 'hat');
  t.pass(3); assert.equal(t.view().holes.find((h) => h.p === 0)!.k, 'hat'); t.pass(2); assert.equal(t.view().holes.find((h) => h.p === 0)!.k, undefined); assert.equal(t.saw('hat-off').length, 1);
  assert.match(t.do('a', 'hat', 0)!, /dry/); t.pass(LEAK.hatRest); assert.equal(t.do('a', 'hat', 0), null);
});

test('the room believes its own eyes: no sitting from afar, on a taken hole, or while walking away', () => {
  const t = new Town(); t.come('a'); t.come('b'); assert.match(t.do('a', 'sit', 0)!, /not leaking/); t.pull('a'); t.pass(7);
  t.put('b', FAR); assert.match(t.do('b', 'sit', 0)!, /too far/); assert.match(t.do('b', 'sit', 39)!, /closed/); assert.match(t.do('b', 'sit', 1.5)!, /closed/);
  t.sit('a', 0); assert.match(t.sit('b', 0)!, /already/);
  t.pass(2.5); assert.equal(t.view().holes.find((h) => h.p === 0)!.k, 'sit'); t.put('a', FAR); t.pass(1.5); assert.equal(t.view().holes.find((h) => h.p === 0)!.k, undefined);
  // A slow line: the word that they sat down is quicker than the step onto the seat.
  t.put('a', HOLES[0]!.stand); t.do('a', 'sit', 0); t.pass(1); assert.equal(t.view().holes.find((h) => h.p === 0)!.k, 'sit');
});

test('an AI friend and somebody asleep are no beavers', () => {
  const t = new Town(); t.come('a'); t.come('naps'); t.pull('a'); t.pass(7); t.sit('naps', 1); t.pass(1);
  t.room.nap('naps'); t.pass(1); assert.notEqual(t.view().holes.find((h) => h.p === 1)?.k, 'sit');
  t.pass(LEAK.look); assert.equal(t.view().beavers, 1);
});

test('nobody can start it over and over, and not from an island', () => {
  const t = new Town(); t.come('a'); t.come('b'); assert.equal(t.pull('a'), null); assert.match(t.pull('b')!, /already/);
  t.put('a', FAR); t.put('b', FAR); t.until(() => t.news?.on === null, LEAK.nobody + 20);
  assert.equal(t.news!.end, 'quiet', 'nobody came, so nothing is flooded and nothing is lost'); assert.equal(t.news!.flood, 0);
  assert.match(t.pull('b')!, /needs a rest/); t.ms += LEAK.restMs; t.pass(1); assert.equal(t.pull('b'), null);
});

test('giving up floods the square for an hour, and the next chord dries it', () => {
  const t = new Town(); t.come('a'); t.pull('a'); t.pass(9); t.sit('a', t.free[0]!); t.pass(2); t.up('a', FAR);
  t.until(() => t.news?.on === null, LEAK.gone + 30); assert.equal(t.news!.end, 'flood'); assert.ok(t.news!.flood > t.ms + 59 * 60_000); assert.equal(t.news!.left, null);
  t.come('late'); assert.ok(t.heard.get('late')!.some((m) => m.t === 'leak' && m.flood > 0), 'whoever comes later is told');
  t.ms += LEAK.floodMs; t.pass(1); assert.equal(t.news!.flood, 0);
});

test('at the Dusk Bell it starts by itself, once, for whoever is about', () => {
  const t = new Town(); t.come('a'); t.ms = Date.UTC(2027, 1, 3, 20) - 3000; t.pass(4); assert.equal(t.news?.on ?? null, null); t.pass(3); assert.equal(t.view().why, 'bell');
  t.until(() => t.news?.on === null, LEAK.nobody + 20); t.pass(100); assert.equal(t.news!.on, null, 'once');
  const empty = new Town(); empty.ms = Date.UTC(2027, 1, 3, 20) - 3000; empty.pass(30); empty.come('b'); empty.pass(1); assert.equal(empty.view().why, 'bell', 'half a minute late is not too late');
  const late = new Town(); late.ms = Date.UTC(2027, 1, 3, 20) + 5000; late.room = new Room({ id: 'late', friends: false, store: new MemoryStore(), now: () => late.ms, send: () => {} }); late.pass(20); assert.equal(late.room.leak.running, false, 'a town that opens after the bell has missed it');
});

/** Beavers with some sense: go to a loose hole of an unfinished stretch and sit, or stand in front of one that shoots. */
function play(t: Town, names: string[], roll: () => number, quit = 0): () => void {
  const next = new Map<string, number>();
  return () => {
    if (!t.news?.on) return;
    for (const n of names) {
      if (!t.room.people.has(n) || (next.get(n) ?? 0) > t.ms) continue;
      next.set(n, t.ms + 700 + roll() * 900);
      const v = t.view(), id = t.ids.get(n)!, mine = v.holes.find((h) => h.by === id && h.k === 'sit'), at = t.room.people.get(n)!.me.at;
      if (mine) { if (roll() < quit) t.up(n); continue; }
      const loose = t.free.sort((a, b) => toPlace(at, HOLES[a]!) - toPlace(at, HOLES[b]!)), blowing = v.stretches.find((s) => s.done !== undefined);
      if (loose.length) t.sit(n, loose[Math.floor(roll() * Math.min(2, loose.length))]!); else if (blowing) t.put(n, HOLES[blowing.last!]!.stand); else t.put(n, HOLES[Math.floor(roll() * 32)]!.stand);
    }
  };
}
const most = { holes: 0, bytes: 0 };
for (const [count, seed] of [[1, 1], [2, 2], [3, 3], [5, 4], [7, 5], [8, 6], [12, 7], [20, 8], [30, 9], [36, 10]] as const) test(`${count} ${count === 1 ? 'beaver plays' : 'beavers play'} it through`, () => {
  const t = new Town(), roll = rng(seed), names = Array.from({ length: count }, (_, i) => `b${i}`);
  for (const n of names) t.come(n);
  t.pull(names[0]!); t.pass(7);
  const go = play(t, names, roll, 0.01);
  let top = 0;
  const took = t.until(() => t.news?.on === null, LEAK.end + 5, () => {
    go();
    const v = t.news?.on; if (!v) return;
    top = Math.max(top, v.holes.length); most.holes = Math.max(most.holes, v.holes.length); most.bytes = Math.max(most.bytes, JSON.stringify(t.news).length);
    assert.ok(v.holes.length <= LEAK.most, `${v.holes.length} holes`);
    for (const s of v.stretches) assert.ok(v.holes.filter((h) => HOLES[h.p]!.stretch === s.id).length <= LEAK.stretch);
    assert.equal(new Set(v.holes.map((h) => h.p)).size, v.holes.length, 'no place twice');
  });
  assert.equal(t.news!.end, 'open', `after ${took} beats`); assert.ok(took * BEAT < 6 * 60_000, `${took} beats`);
  const chords = t.saw('chord').length;
  if (count <= 7) assert.equal(chords, 1); else assert.ok(chords >= 2, `${count} beavers, ${chords} stretch`);
  assert.ok(t.saw('shot').some((d) => d.d === 'shot' && d.who.length > 0), 'somebody flew');
  assert.equal(t.news!.left!.names.length + t.news!.left!.more, Math.min(count, t.news!.left!.names.length + t.news!.left!.more)); assert.ok(t.news!.left!.names.length >= Math.min(count, 1));
  if (count === 30) assert.ok(top >= 20, `${top} holes at the most`);
});
test('what is sent stays small', () => assert.ok(most.bytes < 4200 && most.holes > 20, JSON.stringify(most)));

test('thirty come, go, drop their line and fidget, and it still ends well', () => {
  const t = new Town(), roll = rng(77), names = Array.from({ length: 30 }, (_, i) => `b${i}`);
  for (const n of names) t.come(n);
  t.pull('b0'); t.pass(7);
  const go = play(t, names, roll, 0.06);
  let at = t.ms + 2000;
  t.until(() => t.news?.on === null, LEAK.end + 5, () => { go(); if (t.ms > at) { at = t.ms + 1500; const n = names[1 + Math.floor(roll() * 29)]!; if (t.room.people.has(n)) t.room.leave(n); else t.come(n); } });
  assert.equal(t.news!.end, 'open'); assert.ok(t.saw('chord').length >= 2, `${t.saw('chord').length}`);
});

const inFolder = (run: (dir: string) => void) => { const dir = mkdtempSync(join(tmpdir(), 'leak-')); try { run(dir); } finally { rmSync(dir, { recursive: true, force: true }); } };
function restart(make: () => Store, id = 'town'): void {
  const t = new Town(make()); if (id !== 'town') { t.id = id; t.room.close(); t.room = new Room({ id, friends: true, store: t.store, now: () => t.ms, send: (to, m) => { (t.heard.get(to) ?? t.heard.set(to, []).get(to)!).push(structuredClone(m)); if (m.t === 'leak') { t.news = structuredClone(m); t.deeds.push(...(m.did ?? [])); } } }); }
  for (const n of ['a', 'b', 'c']) t.come(n);
  t.pull('a'); t.pass(7); t.sit('a', 0); t.sit('b', 1); t.pass(0.5); const third = t.free[0]!, size = HOLES[third]!.size; t.put('c', HOLES[third]!.stand); assert.equal(t.do('c', 'log', third, size === 2 ? plainLog(0) : size === 1 ? slim(14) : slim(60)), null);
  t.up('a'); t.pass(12); const before = t.view();
  assert.equal(before.holes.length, 4);
  t.store = make(); t.crash(9000);
  for (const n of ['a', 'b', 'c']) t.come(n, HOLES[0]!.stand);
  t.pass(1); const after = t.view();
  assert.equal(after.id, before.id); assert.deepEqual(after.holes.map((h) => h.p).sort(), before.holes.map((h) => h.p).sort(), 'the same holes'); assert.equal(after.holes.find((h) => h.p === third)!.k, 'log', 'and the log is still in');
  assert.ok(Math.abs((t.ms - after.t0) / BEAT - 16) < 11, `it goes on where it was: ${(t.ms - after.t0) / BEAT}`);
  t.sit('a', 0); t.sit('b', 1); t.until(() => t.saw('chord').length === 1, 30); t.put('a', FAR); t.until(() => t.news?.on === null, LEAK.funMost + 20);
  assert.equal(t.news!.end, 'open'); assert.equal(t.news!.left!.names.length, 3, 'with everybody who helped before and after');
  // And the waterfall is still there after the next one.
  const left = t.news!.left; t.store = make(); t.crash(3_600_000); t.come('new'); t.news = t.heard.get('new')!.find((m): m is LeakNews => m.t === 'leak')!; assert.deepEqual(t.news.left, left);
}
test('a restart in the middle, in one SQLite file', () => inFolder((dir) => { const open: ReturnType<typeof sqliteStore>[] = []; try { restart(() => { open.pop()?.close(); const s = sqliteStore(join(dir, 'town.db')); open.push(s); return s; }); } finally { open.pop()?.close(); } }));
test('a restart in the middle, in the cloud', () => { const db = new DatabaseSync(':memory:'); db.function('printf', { varargs: true }, (_f, n) => ' '.repeat(Number(n))); restart(() => cloudStore({ sql: { exec: (q, ...b) => { const s = db.prepare(q); return s.columns().length ? s.all(...b) as Record<string, unknown>[] : (s.run(...b), []); } }, transactionSync: (run) => run() })); });
test('a reload in the middle, alone in a tab', () => { const kv = new Map<string, string>(); restart(() => new KeyValueStore({ get: (k) => kv.get(k) ?? null, set: (k, v) => { kv.set(k, v); }, remove: (k) => { kv.delete(k); } }, 'x'), 'alone'); });

test('whoever is forgotten comes off the plank, in every room', () => {
  const t = new Town(); t.come('a'); const b = t.come('b'); t.pull('a'); t.pass(7); t.sit('a', 0); t.sit('b', 1); t.until(() => t.saw('chord').length === 1, 40); t.put('a', FAR); t.put('b', FAR); t.until(() => t.news?.on === null, 90);
  assert.equal(t.news!.left!.names.length, 2); const name = t.room.person(b)!.me.name;
  t.room.ledger.forget(b, true, t.keys.get('b')!);
  assert.equal(t.news!.left!.names.length, 1); assert.ok(!JSON.stringify(t.store.privateGet!('leaks')).includes(b)); assert.ok(name);
});

test('whatever was held, the dam comes home to one warm chord', () => {
  // Every note of every chord is in one five-note scale, there is ground under it, a third in it, and nothing rubs against its neighbour down where it would growl.
  for (let s = 0; s < 5; s++) for (let n = 2; n <= 8; n++) {
    const c = chordOf(HOLES.filter((p) => p.stretch === s).slice(0, n).map((p) => p.note));
    assert.ok(c.every((m) => (SCALE as readonly number[]).includes(m))); assert.equal(c[0], 38); assert.ok(c.includes(45) && c.some((m) => m % 12 === 6), 'a D, an A and an F sharp'); assert.ok(c.length >= 4 && c.length <= 12);
    for (let i = 1; i < c.length; i++) assert.ok(c[i]! - c[i - 1]! >= (c[i]! < 52 ? 2 : 1), c.join(' '));
  }
});

test('you are in front of a hole or you are not', () => {
  for (const p of HOLES) { assert.ok(inFront(p.stand, p), `${p.id}`); assert.ok(!inFront([p.stand[0], p.stand[1] + 4, p.stand[2]], p)); assert.ok(!inFront(FAR, p)); }
});
