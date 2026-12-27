// One stubborn visitor, a page that has been changed, and somebody who just leaves: none of them may spoil it for the others.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { questFiles } from '../server/quest-files.ts';
import { LOG_END, LOG_TOP, SOONEST } from '../shared/long-log.ts';
import { LANDING } from '../shared/nest.ts';
import { groundHeight, SPOTS } from '../shared/plan.ts';
import type { P3 } from '../shared/plan.ts';
import { PROPS } from '../shared/prop-list.ts';
import { PROTOCOL } from '../shared/protocol.ts';
import type { ToYou } from '../shared/protocol.ts';
import { LOGS_A_HOUSE, openBook } from '../shared/quest-room.ts';
import type { QuestNews } from '../shared/quest-room.ts';
import { here } from '../shared/quest.ts';
import { MemoryStore, Room, RULES, writeTown } from '../shared/room.ts';

openBook(questFiles());
const HELLO = { t: 'hello', v: PROTOCOL, key: null, name: null, coat: { fur: 2, scarf: '#c4473a', hat: null } };
const land = (x: number, z: number): P3 => [x, groundHeight(x, z), z];

/** A town on a pretend clock that starts now, because the day's paper is counted by the real one. */
class Town {
  ms = Date.now();
  rows: string[] = [];
  readonly store = new MemoryStore();
  readonly heard = new Map<string, ToYou[]>();
  readonly house = new Map<string, string>();
  readonly rooms: Room[] = [];
  constructor() { const set = this.store.privateSet.bind(this.store); this.store.privateSet = (k, v) => { this.rows.push(k); set(k, v); }; }
  room(id = 'town', friends = false): Room {
    const r = new Room({ id, friends, store: this.store, now: () => this.ms, household: (c) => this.house.get(c) ?? '', send: (to, m) => { (this.heard.get(to) ?? this.heard.set(to, []).get(to)!).push(structuredClone(m)); }, random: () => 0.37 });
    this.rooms.push(r); return r;
  }
  come(r: Room, c: string, more: object = {}) { assert.ok(r.join(c, { ...HELLO, ...more })); return r.people.get(c)!; }
  go(r: Room, c: string, at: Readonly<P3>, mode = 'stand'): void { r.people.get(c)!.reach = Infinity; this.ms += 100; r.handle(c, { t: 'move', at: [...at], yaw: 0, mode, vy: 0 }); }
  pass(ms: number): void { for (let t = 0; t < ms; t += 100) { this.ms += 100; for (const r of this.rooms) r.tick(); } }
  /** The jetty on the hill, from the first beat to the last: sit and fish, then look along the trunks. */
  fish(r: Room, c: string): void {
    const at = here('hill-jetty/land'), to = here('hill-jetty/look'); this.go(r, c, at); r.handle(c, { t: 'quest', do: 'hello' }); r.handle(c, { t: 'quest', do: 'accept', id: 'hill-jetty' }); this.go(r, c, at, 'sit'); this.pass(16 * 600);
    r.handle(c, { t: 'quest', do: 'look', yaw: Math.atan2(to[0] - at[0], to[2] - at[2]), pitch: 0 }); this.pass(2500);
  }
  quest(c: string): QuestNews[] { return (this.heard.get(c) ?? []).flatMap((m) => (m.t === 'quest' ? [m as unknown as QuestNews] : [])); }
}
const reach = (x: number, z: number, y?: number) => ({ t: 'reach', x, z, press: 0, puff: 0, lean: 0.5, ...(y === undefined ? {} : { y }) });

test('taking a quest on and dropping it all day long writes one page a minute, not the whole day’s paper', () => {
  const t = new Town(), r = t.room(); t.come(r, 'a'); t.go(r, 'a', here('town-fire')); r.handle('a', { t: 'quest', do: 'hello' }); t.rows = [];
  for (let i = 0; i < 10 * 60 * 10; i++) { t.ms += 100; r.handle('a', { t: 'quest', do: i % 2 ? 'accept' : 'drop', id: 'one-match' }); if (i % 5 === 0) r.tick(); }
  const pages = t.rows.filter((k) => k.startsWith('quest')).length;
  assert.ok(pages > 0 && pages <= 22, `${pages} pages in ten minutes`);
});

test('when the quests have used their share, whoever builds still can, and nobody loses their notebook', () => {
  const t = new Town(); t.store.privateSet('spent', JSON.stringify({ day: Math.floor(t.ms / 86_400_000), facts: RULES.questsADay, quests: RULES.questsADay }));
  const r = t.room(), a = t.come(r, 'a', { key: 'a'.repeat(22) }); t.rows = [];
  t.fish(r, 'a'); assert.ok(r.ledger.quests.logOf(a.me.id).done['hill-jetty'], 'it still counts');
  t.pass(120_000); r.leave('a'); assert.deepEqual(t.rows.filter((k) => k.startsWith('quest')), []);
  t.come(r, 'b', { key: 'a'.repeat(22) }); assert.ok(r.ledger.quests.logOf(a.me.id).done['hill-jetty'], 'and is there when they come back');
  assert.equal(r.handle('b', { t: 'wish', spot: null, text: 'a small bench' }), null);
});

test('whoever only passes through leaves nothing behind; whoever finishes something is remembered', () => {
  const t = new Town(), r = t.room();
  for (let i = 0; i < 30; i++) { const c = `c${i}`; t.come(r, c); t.go(r, c, here('footprints/land')); r.handle(c, { t: 'quest', do: 'hello' }); t.go(r, c, land(-57, 161)); r.leave(c); }
  assert.deepEqual(t.rows.filter((k) => k.startsWith('quest:')), []); assert.equal(Object.keys(r.ledger.world.people).length, 0);
  const p = t.come(r, 'z'); t.fish(r, 'z');
  assert.deepEqual(t.rows.filter((k) => k.startsWith('quest:')), [`quest:${p.me.id}`]); assert.ok(r.ledger.world.people[p.me.id]);
});

test('an open quest outlives a town that is switched off, for people the town knows, at one page in four minutes', () => {
  const t = new Town(), r = t.room(), p = t.come(r, 'z'); t.fish(r, 'z'); t.pass(70_000); t.rows = [];
  assert.equal(r.handle('z', { t: 'quest', do: 'accept', id: 'bees' } as never), null);
  t.pass(300_000); const written = t.rows.filter((k) => k === `quest:${p.me.id}`).length; assert.ok(written === 1 || written === 2, `${written} pages`);
  // Nobody left, nothing was closed: the power went.
  assert.ok(JSON.parse(t.store.privateGet(`quest:${p.me.id}`)!).on.bees, 'the bees are still in the book');
});

test('being forgotten takes the name of your AI along', () => {
  const t = new Town(), r = t.room(), key = 'a'.repeat(22), p = t.come(r, 'a', { key, name: 'Annabel' });
  const thing = { v: 1, kind: 'thing', name: 'A stool', parts: [{ s: 'rod', p: [0, 0.25, 0], z: [0.4, 0.5, 0.4], c: '#c9803a' }], habits: [] };
  assert.equal(r.helped('Annabels Helper', 'a', { t: 'thing', spot: SPOTS[0]!.id, thing } as never), null);
  const all = () => Object.values(r.ledger.world.pieces).flat(); assert.equal(all()[0]!.ai, 'Annabels Helper');
  r.ledger.forget(p.me.id, false, key); assert.equal(all().length, 1, 'the stool stays');
  assert.equal(all()[0]!.ai, undefined); assert.ok(!JSON.stringify(writeTown(r.ledger.world, t.ms)).includes('Annabels Helper'));
});

test('sailing away puts down what you held and frees your seat', () => {
  const t = new Town(), r = t.room(), bowl = PROPS['fish-bowl']!.home, sofa = PROPS['the-sofa']!.home;
  for (const c of ['a', 'b']) { t.come(r, c); t.go(r, c, bowl); r.handle(c, { t: 'quest', do: 'hello' }); }
  assert.equal(r.handle('a', { t: 'quest', do: 'take', what: 'fish-bowl' }), null); r.handle('a', { t: 'place', where: 'own:x' }); t.pass(3000);
  assert.equal(r.handle('b', { t: 'quest', do: 'take', what: 'fish-bowl' }), null); r.handle('b', { t: 'quest', do: 'put' });
  r.handle('a', { t: 'place', where: null }); for (const c of ['a', 'b']) t.go(r, c, sofa);
  assert.equal(r.handle('a', { t: 'quest', do: 'sit', what: 'the-sofa' }), null); assert.equal(r.ledger.quests.props.get('the-sofa')!.riders.length, 1);
  r.handle('a', { t: 'place', where: 'own:x' }); assert.equal(r.ledger.quests.props.get('the-sofa')!.riders.length, 0); assert.equal(r.handle('b', { t: 'quest', do: 'take', what: 'the-sofa' }), null);
});

test('a paw ends when its owner leaves the nest, sails away or falls asleep', () => {
  const t = new Town(), r = t.room(); t.come(r, 'g'); t.come(r, 'v'); const small: P3 = [10, 46, 200];
  const hold = () => { t.go(r, 'g', LANDING); t.ms += 2000; r.handle('g', reach(10, 200, 44)); assert.ok(r.nest.holds(small)); };
  hold(); t.go(r, 'g', land(-12, 10)); assert.ok(!r.nest.holds(small), 'walked off'); assert.deepEqual(t.heard.get('v')!.filter((m) => m.t === 'reach').at(-1), { t: 'reach', id: r.people.get('g')!.me.id });
  hold(); r.handle('g', { t: 'place', where: 'own:x' }); assert.ok(!r.nest.holds(small), 'sailed away'); r.handle('g', { t: 'place', where: null });
  hold(); r.nap('g'); assert.ok(!r.nest.holds(small), 'asleep');
});

test('nobody is carried faster than a paw goes, and two paws are no way across the valley', () => {
  const t = new Town(), r = t.room(); for (const c of ['g', 'h', 'v']) t.come(r, c);
  t.go(r, 'g', LANDING); t.go(r, 'h', LANDING); t.ms += 2000;
  const said = () => t.heard.get('v')!.filter((m) => m.t === 'reach').at(-1) as { x: number; z: number };
  r.handle('g', reach(-300, 300, groundHeight(-300, 300))); assert.equal(said().x, -300); t.ms += 77; r.handle('g', reach(300, 300, groundHeight(300, 300))); assert.ok(said().x < -290, `${said().x}`);
  r.handle('g', reach(-300, 300)); t.ms += 40; r.handle('g', reach(300, 300, groundHeight(300, 300))); assert.ok(said().x < -285, 'closing it for a moment does not help');
  // An honest one, thirteen times a second, is not held back.
  t.ms += 3000; r.handle('g', { t: 'reach' }); r.handle('g', reach(0, 200, 40)); for (let i = 1; i <= 20; i++) { t.ms += 77; r.handle('g', reach(i * 2, 200, 40)); } assert.equal(said().x, 40);
  t.ms += 3000; r.handle('g', { t: 'reach' });
  const from: P3 = [-200, groundHeight(-200, 500) + 20, 500]; t.go(r, 'v', from); r.handle('g', reach(-200, 500, from[1] - 10)); r.handle('h', reach(200, 150, 50)); const v = r.people.get('v')!; v.reach = 0; t.ms += 80;
  r.handle('v', { t: 'move', at: [200, 60, 150], yaw: 0, mode: 'air', vy: 0 }); assert.ok(Math.hypot(v.me.at[0] - from[0], v.me.at[2] - from[2]) < 12, `${v.me.at}`);
});

test('ever new beavers from one home cannot close the dam', () => {
  const t = new Town(), r = t.room(), dam = () => r.ledger.quests.world.dam.length, ride = (c: string) => { t.go(r, c, LOG_TOP); r.handle(c, { t: 'quest', do: 'log', end: false }); t.ms += SOONEST + 100; t.go(r, c, LOG_END); r.handle(c, { t: 'quest', do: 'log', end: true }); };
  for (let i = 0; i < 6; i++) { const c = `k${i}`; t.house.set(c, 'one home'); t.come(r, c); r.handle(c, { t: 'quest', do: 'hello' }); for (let j = 0; j < 3; j++) ride(c); r.leave(c); }
  const day = Math.floor(t.ms / 86_400_000), spent = Object.values(r.ledger.quests.world.today!.from); assert.ok(spent.every((n) => n <= LOGS_A_HOUSE)); if (day === Math.floor(Date.now() / 86_400_000)) assert.equal(dam(), LOGS_A_HOUSE);
  const before = dam(); t.house.set('n', 'the neighbours'); t.come(r, 'n'); r.handle('n', { t: 'quest', do: 'hello' }); ride('n'); assert.equal(dam(), before + 1);
});

test('the open town hears neither who is in a friends’ room nor what they are called', () => {
  const t = new Town(), town = t.room(), secret = t.room('BADGER', true), a = t.come(secret, 'a', { name: 'Private Pat' }), sofa = PROPS['the-sofa']!.home; t.come(secret, 'c', { name: 'Kit' }); const s = t.come(town, 's', { name: 'Stranger' });
  for (const [r, c] of [[secret, 'a'], [secret, 'c'], [town, 's']] as const) { t.go(r, c, sofa); r.handle(c, { t: 'quest', do: 'hello' }); }
  assert.equal(secret.handle('a', { t: 'quest', do: 'take', what: 'the-sofa' }), null); t.pass(300); t.go(secret, 'a', land(sofa[0] + 3, sofa[2])); secret.handle('a', { t: 'quest', do: 'put' }); t.pass(3000);
  secret.handle('a', { t: 'quest', do: 'sit', what: 'the-sofa' }); t.pass(300);
  // A torch carries the name of whoever holds it in its own.
  t.go(secret, 'a', here('town-fire')); t.go(town, 's', here('town-fire')); assert.equal(secret.handle('a', { t: 'quest', do: 'take', what: 'torch' }), null); t.pass(300);
  // The same quest in the same place, in two rooms: nobody sees the other, so nobody helps the other.
  t.go(town, 's', here('hill-jetty/land')); town.handle('s', { t: 'quest', do: 'accept', id: 'hill-jetty' }); t.fish(secret, 'a'); assert.ok(town.ledger.quests.logOf(s.me.id).on['hill-jetty'], 'theirs, not yours'); assert.ok(secret.ledger.quests.logOf(a.me.id).done['hill-jetty']);
  const heard = JSON.stringify(t.quest('s')), friend = JSON.stringify(t.quest('c')); assert.ok(!heard.includes('Private Pat'), 'no name'); assert.ok(!heard.includes(a.me.id), 'no tag');
  assert.ok(friend.includes('Private Pat') && friend.includes(a.me.id), 'and among friends all of it');
  assert.equal(town.ledger.quests.view().marks['hill-jetty']!.name, 'a beaver'); assert.equal(town.ledger.quests.view('BADGER').marks['hill-jetty']!.name, 'Private Pat');
});

test('she can be turned on her side by somebody who holds on through her breath', () => {
  const t = new Town(), r = t.room(), p = t.come(r, 'a'), bed = here('snore-vole'); t.go(r, 'a', bed); r.handle('a', { t: 'quest', do: 'hello' }); r.handle('a', { t: 'quest', do: 'accept', id: 'big-snore' }); t.pass(300);
  assert.equal(r.ledger.quests.logOf(p.me.id).on['big-snore']?.s, 1); t.go(r, 'a', bed, 'rear'); t.pass(4000); assert.ok(r.ledger.quests.logOf(p.me.id).done['big-snore']);
});

test('words that mean something to the machine are only words', () => {
  const t = new Town(), r = t.room(), p = t.come(r, 'a'); t.go(r, 'a', here('town-fire')); r.handle('a', { t: 'quest', do: 'hello' });
  for (const id of ['constructor', '__proto__', 'toString']) { for (const what of ['wear', 'saying', 'follow', 'know', 'accept', 'drop']) r.handle('a', { t: 'quest', do: what, id }); }
  const log = r.ledger.quests.logOf(p.me.id); assert.equal(log.wear ?? null, null); assert.equal(log.saying ?? null, null); assert.equal(log.follow ?? null, null);
});
