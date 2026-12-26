// The one thing the whole town makes together: who counts, who chooses, and that nobody can finish it alone.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Desk } from '../server/desk.ts';
import { liveTown } from '../server/live.ts';
import { gate } from '../shared/gates.ts';
import { PROTOCOL } from '../shared/protocol.ts';
import type { ToYou } from '../shared/protocol.ts';
import { Ledger, MemoryStore, newKey } from '../shared/room.ts';
import type { Fact, KeptWish, World } from '../shared/room.ts';
import { sketch } from '../shared/sketch.ts';
import { SPOTS } from '../shared/plan.ts';
import type { Thing } from '../shared/thing.ts';
import { brought, choose, EACH, fits, ideasLeft, NEED, readyForNext, sketchSpot, themeCalled, THEMES, wanted } from '../shared/together.ts';

const named = (name: string, habits: Thing['habits'] = []): Thing => ({ v: 1, kind: 'thing', name, parts: [{ s: 'ball', p: [0, 0.3, 0], z: [0.6, 0.6, 0.6], c: '#8a5d36' }], habits });
const wish = (id: string, text: string, by: string, paws: string[] = [], more: Partial<KeptWish> = {}): KeptWish => ({ id, text, by, at: 1, spot: null, state: 'waiting', room: null, offered: true, sharing: 'small', votes: paws.map((p) => ({ by: p, group: p })), ...more });
const clock = { now: Date.UTC(2026, 11, 22, 12) };
function town(store = new MemoryStore()) {
  const live = liveTown(store, { now: () => clock.now }), heard: Record<string, ToYou[]> = {};
  const come = (name: string, room: string | null = null) => {
    heard[name] = [];
    const line = live.connect({ readyState: 1, bufferedAmount: 0, send: (s) => heard[name]!.push(JSON.parse(s)), terminate() {}, close() {} }, name, 'https://town.example');
    live.hear(line, { t: 'hello', v: PROTOCOL, key: newKey(), name: null, coat: null, room }, 100);
    return (spot: string, thing: Thing) => { clock.now += 90_000; const w = live.ledger.world, from = w.pieces[spot]?.at(-1)?.id; live.hear(line, { t: 'thing', spot, thing, ...(from ? { from } : {}) }, 900); return heard[name]!.findLast((m) => m.t === 'no' || m.t === 'kept'); };
  };
  const last = (name: string) => heard[name]!.findLast((m) => m.t === 'together') as Extract<ToYou, { t: 'together' }>;
  return { live, heard, come, last, world: live.ledger.world };
}

test('Make one skips the hanging spot and knows when the ground is full', () => {
  assert.equal(sketchSpot(['wish-branch', 'west-lawn']), 'west-lawn');
  assert.equal(sketchSpot(['wish-branch']), undefined);
  assert.equal(sketchSpot([]), undefined);
});

test('every idea the town gives you can be drawn from its words, and counts', () => {
  assert.equal(new Set(THEMES.map((t) => t.id)).size, THEMES.length);
  for (const t of THEMES) for (const idea of t.ideas) {
    const s = sketch(idea, { kind: 'thing', size: 1.6, seed: 7 });
    assert.ok(s && !s.missed.length, `${idea}: ${s?.missed}`);
    assert.ok(fits(t, s.thing), `${t.id}: ${s.thing.name}`);
    assert.deepEqual(gate(s.thing, SPOTS[0]!, []).why, [], idea);
  }
  const seats = themeCalled('seats')!, homes = themeCalled('houses')!, near = themeCalled('neighbours')!;
  for (const no of ['A visitor', 'Nestor', 'Catalogue', 'Householder']) assert.ok(![seats, homes, near].some((t) => fits(t, named(no))), no);
  assert.ok(fits(themeCalled('sounds')!, named('Odd post', [{ on: 'touch', do: 'note', n: 62 }])), 'what it does counts as well as what it is called');
});

test('the Architect counts beavers, not wishes, and never gives the same thing twice running', () => {
  const w = { ...town().world, wishes: [], finished: [], together: null } as unknown as World;
  assert.match(choose(w).because, /none when we started/);
  w.wishes.push(...Array.from({ length: 6 }, (_, i) => wish(`a${i}`, 'a bench please', 'one')), wish('b', 'A bell by the bridge', 'two', ['three', 'four']));
  assert.equal(wanted(w).get('seats'), 1, 'six wishes from one beaver are one beaver');
  assert.deepEqual(choose(w), { theme: 'sounds', because: 'Because 3 beavers wanted something like it.' });
  w.wishes.push(...Array.from({ length: 9 }, (_, i) => wish(`p${i}`, 'a tiny house', `h${i}`, [], i % 2 ? { room: 'GARDEN' } : { offered: undefined, sharing: undefined })));
  assert.equal(wanted(w).get('houses'), undefined, 'wishes kept to yourself or to friends say nothing here');
  w.together = { theme: 'sounds', at: 1, because: '', who: 'architect' };
  assert.notEqual(choose(w).theme, 'sounds');
});

test('four things from at least two beavers finish it, everybody hears, and the next one follows by itself', () => {
  const store = new MemoryStore(), t = town(store), ada = t.come('ada'), start = t.world.together!;
  assert.ok(start && t.last('ada').theme === start.theme && t.last('ada').have === 0);
  const name = (n: number) => sketch(themeCalled(start.theme)!.ideas[n]!, { kind: 'thing', size: 1.4, seed: n })!.thing, spots = SPOTS.filter((s) => !s.hangs && s.size >= 1.6).map((s) => s.id);
  ada(spots[0]!, name(0)); ada(spots[1]!, name(1)); ada(spots[2]!, name(2));
  assert.equal(brought(t.world).length, EACH, 'one beaver can bring only so many');
  assert.equal(t.world.together!.theme, start.theme);
  const bo = t.come('bo'), friend = t.come('cy', 'new');
  void friend;
  assert.deepEqual([t.last('bo').have, t.last('bo').makers], [EACH, 1]);
  bo(spots[3]!, name(3)); assert.equal(t.last('ada').have, EACH + 1);
  bo(spots[4]!, name(4));
  assert.equal(t.world.finished.length, 1);
  assert.deepEqual([t.world.finished[0]!.pieces.length, t.world.finished[0]!.makers], [NEED, 2]);
  assert.notEqual(t.world.together!.theme, start.theme);
  const left = ideasLeft(themeCalled(start.theme)!, Object.values(t.world.pieces).flat().map((p) => p.thing));
  assert.ok(left.length > 0 && left.length < 6, 'what stands there is not suggested again');
  for (const who of ['ada', 'bo', 'cy']) assert.equal((t.heard[who]!.filter((m) => m.t === 'together' && m.done) as unknown[]).length, 1, `${who} hears it once`);
  assert.equal(t.last('bo').finished, 1);
  assert.ok(t.heard.ada!.some((m) => m.t === 'news' ) || Object.values(t.world.news).flat().some((n) => /whole town finished/.test(n.text)));
  assert.ok(!JSON.stringify([t.world.finished, t.world.together]).includes(t.world.pieces[spots[0]!]![0]!.by), 'the record names nobody');
  // A restart tells the same story.
  const again = town(store).world;
  assert.deepEqual([again.finished, again.together], [t.world.finished, t.world.together]);
});

test('a thing taken back stops counting, and with the Architect off nothing moves until the owner says', async () => {
  const store = new MemoryStore(), t = town(store), ada = t.come('ada'), bo = t.come('bo'), theme = themeCalled(t.world.together!.theme)!;
  const make = (n: number) => sketch(theme.ideas[n % 3]!, { kind: 'thing', size: 1.4, seed: n })!.thing;
  ada('fire-side', make(0)); assert.equal(brought(t.world).length, 1);
  t.live.architect.owner('piece', t.world.pieces['fire-side']!.at(-1)!.id, 'no');
  assert.equal(brought(t.world).length, 0); assert.equal(t.last('bo').have, 0);
  t.live.architect.setSwitch('architect', false);
  bo('willow-bank', make(1));
  assert.equal(brought(t.world).length, 0, 'it waits for the owner like everything else');
  const key = 'fixture-owner-key-at-least-24', desk = new Desk(t.live, store, key, () => clock.now), at = 'https://town.example';
  const signIn = await desk.handle(new Request(`${at}/desk/api/sign-in`, { method: 'POST', headers: { Origin: at }, body: JSON.stringify({ key }) }), 'home');
  const cookie = signIn.headers.get('Set-Cookie')!.split(';')[0]!, ask = (body: object, headers = {}) => desk.handle(new Request(`${at}/desk/api/together`, { method: 'POST', headers: { Origin: at, ...headers }, body: JSON.stringify(body) }), 'home');
  const other = THEMES.find((q) => q.id !== theme.id)!.id;
  assert.equal((await ask({ theme: other })).status, 401);
  const answer = await ask({ theme: other }, { Cookie: cookie });
  assert.equal(answer.status, 200);
  const state = await answer.json() as { together: { theme: string; owner: boolean } };
  assert.deepEqual([state.together.theme, state.together.owner], [other, true]);
  assert.equal(t.last('ada').theme, other);
  assert.equal(t.world.finished.length, 0, 'changing your mind finishes nothing');
  assert.equal((await ask({ theme: 'free money' }, { Cookie: cookie })).status, 409);
});

test('only the standing version counts, and taking back a change can finish the theme', () => {
  const t = town(), ada = t.come('ada'), bo = t.come('bo');
  const bench = sketch('a bench for two', { kind: 'thing', size: 1.4, seed: 3 })!.thing;
  ada('fire-side', bench); ada('fire-side', bench);
  assert.equal(t.last('bo').have, 1);
  ada('fire-side', { ...bench, name: 'A table' });
  const table = t.world.pieces['fire-side']!.at(-1)!;
  assert.equal(t.last('bo').have, 0);
  const cy = t.come('cy');
  cy('willow-bank', bench); bo('east-lawn', bench); bo('big-root', bench);
  assert.equal(t.last('bo').have, 3);
  t.live.ledger.record({ k: 'undo', by: table.by, id: table.id, at: clock.now });
  assert.equal(t.world.finished.length, 1);
  assert.equal(t.last('bo').have, 0);
});

test('the night shift can finish a theme through the shared store without another visitor doing anything', () => {
  const store = new MemoryStore(), incoming: Fact[] = [];
  store.others = () => incoming.splice(0);
  const t = town(store), ada = t.come('ada'), bo = t.come('bo');
  const bench = sketch('a bench for two', { kind: 'thing', size: 1.4, seed: 3 })!.thing;
  ada('fire-side', bench); ada('willow-bank', bench); bo('east-lawn', bench);
  const at = ++clock.now;
  incoming.push({ k: 'piece', at, piece: { id: 'night-seat', by: 'night', at, room: null, state: 'shown', mark: 0, rings: [], spot: 'big-root', thing: bench } });
  t.live.ledger.catchUp();
  assert.equal(t.world.finished.length, 1);
  assert.equal(t.last('ada').have, 0);
  assert.equal(t.last('bo').done?.makers, 3);
});

test('forgetting a maker and their things updates the other windows too', () => {
  const t = town(), ada = t.come('ada');
  t.come('bo');
  ada('fire-side', sketch('a bench for two', { kind: 'thing', size: 1.4, seed: 3 })!.thing);
  assert.equal(t.last('bo').have, 1);
  const me = t.heard.ada!.find(m => m.t === 'welcome')!;
  t.live.ledger.forget(me.you.id, true, me.key);
  assert.equal(t.last('bo').have, 0);
});

test('pieces on either side of a theme change in the same millisecond belong to just one theme', () => {
  const store = new MemoryStore(), t = town(store), at = ++clock.now;
  t.come('watcher');
  const put = (spot: string, by: string) => t.live.ledger.record({ k: 'piece', at, piece: {
    id: spot, by, at, room: null, state: 'shown', mark: 0, rings: [], spot, thing: named('A bench with a lamp'),
  } });
  put('fire-side', 'ada');
  assert.ok(t.live.architect.ownerTurnsTo('lights'));
  put('east-lawn', 'bo'); put('west-lawn', 'bo');
  assert.deepEqual(brought(t.world).map(p => p.id), ['east-lawn', 'west-lawn']);
  assert.deepEqual(brought(new Ledger(store, at, Math.random).world), brought(t.world));
  put('willow-bank', 'ada'); put('big-root', 'ada');
  assert.equal(t.world.finished.length, 1);
  assert.equal(t.last('watcher').have, 0);
  assert.equal(t.heard.watcher!.filter(m => m.t === 'together' && m.done).length, 1);
});

test('a bench made among friends counts only when the whole town can see it', () => {
  const t = town(), friend = t.come('cy', 'new');
  t.come('ada');
  const bench = sketch('a bench for two', { kind: 'thing', size: 1.4, seed: 3 })!.thing;
  friend('fire-side', bench);
  assert.equal(t.last('ada').have, 1);
  friend('east-lawn', { ...bench, name: 'Bench at example.com' });
  assert.equal(t.world.pieces['east-lawn']!.at(-1)!.state, 'waiting');
  assert.equal(t.last('ada').have, 1);
  assert.equal(t.last('cy').have, 1);
});

test('two beavers who love the same bench may both have one, and nobody is asked', () => {
  const t = town(), ada = t.come('ada'), bo = t.come('bo'), bench = sketch('a bench for two', { kind: 'thing', size: 1.4, seed: 3 })!.thing;
  ada('fire-side', bench);
  const made = (name: string) => t.heard[name]!.findLast(m => m.t === 'made')!;
  assert.ok(!made('bo').empty.includes('fire-side'), 'Make one must not send Bo to the spot Ada just filled');
  assert.equal(made('ada').entries[0]!.state, 'standing');
  bo('willow-bank', bench);
  for (const spot of ['fire-side', 'willow-bank']) assert.equal(t.world.pieces[spot]!.at(-1)!.state, 'shown', spot);
  assert.ok(!t.world.rulings.some((r) => r.choice === 'ask'));
});

test('a goal nobody finishes makes room in the end, but only for something people want more', () => {
  const t = town(), ada = t.come('ada'), theme = themeCalled(t.world.together!.theme)!, day = 86_400_000;
  ada('fire-side', sketch(theme.ideas[0]!, { kind: 'thing', size: 1.4, seed: 1 })!.thing);
  assert.equal(brought(t.world).length, 1);
  assert.ok(!readyForNext(t.world, clock.now + 30 * day), 'nobody wants anything else, so it waits');
  const other = THEMES.find((q) => q.id !== theme.id)!;
  t.world.wishes.push(wish('w', other.ideas[0]!, 'bo', ['cy']));
  assert.ok(!readyForNext(t.world, clock.now + 5 * day), 'something is made already, so he is patient');
  assert.ok(readyForNext(t.world, clock.now + 13 * day));
});

test('switching the Architect back on clears what only waited for him', () => {
  const t = town(), ada = t.come('ada'), bench = sketch('a bench for two', { kind: 'thing', size: 1.4, seed: 3 })!.thing;
  t.live.architect.setSwitch('architect', false);
  ada('fire-side', bench);
  t.live.ledger.record({ k: 'wish', at: clock.now, wish: { ...wish('w', 'A bell for the frog', 'bo'), sharing: undefined, votes: undefined } });
  assert.equal(t.world.pieces['fire-side']!.at(-1)!.state, 'waiting');
  t.live.architect.setSwitch('architect', true);
  assert.equal(t.world.pieces['fire-side']!.at(-1)!.state, 'shown');
  assert.equal(t.world.wishes.find((w) => w.id === 'w')!.sharing, 'small');
  assert.ok(![...new Map(t.world.rulings.map((r) => [r.target + r.id, r])).values()].some((r) => r.choice === 'ask'));
});
