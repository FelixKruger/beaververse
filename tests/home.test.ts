import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { PROTOCOL } from '../shared/protocol.ts';
import type { ToYou } from '../shared/protocol.ts';
import { KeyValueStore, MemoryStore, Room } from '../shared/room.ts';
import type { Store } from '../shared/room.ts';
import { HOME, applyHomeSteps, readHomeStep, showPlot } from '../shared/home.ts';
import type { Cell, HomeStep, Piece } from '../shared/home.ts';
import { LODGES, STARTERS, roofPatch, sketchLodge, starter, type Lodge } from '../shared/home-starters.ts';
import { cloudStore } from '../cloud/store.ts';
import { sqliteStore } from '../server/store.ts';

const put = (id: string, at: Cell = [0, 0, 8], piece: Piece = 'stump'): HomeStep => ({ do: 'place', part: { id, at, piece, turn: 0 } });
const DAY = 86_400_000;
function town(store: Store = new MemoryStore()) {
  let clock = DAY;
  const inbox: { client: string; m: ToYou }[] = [], household = new Map<string, string>();
  const room = new Room({ id: 'test', friends: false, store, now: () => clock, household: c => household.get(c) ?? '', send: (client, m) => inbox.push({ client, m }) });
  const send = (client: string, action: string, other: object = {}) => room.handle(client, { t: 'home', action, ...other });
  const see = (client: string, other: object = {}) => assert.equal(send(client, 'open', other), null);
  const join = (client: string, key: string | null = null) => {
    assert.ok(room.join(client, { t: 'hello', v: PROTOCOL, key, coat: null, name: null, room: null }));
    const m = inbox.findLast(n => n.client === client && n.m.t === 'welcome')?.m;
    assert.ok(m?.t === 'welcome');
    return { id: m.you.id, key: m.key };
  };
  const advance = (ms: number) => { clock += ms; room.tick(); };
  const first = (client: string) => { see(client); assert.equal(send(client, 'starter', { style: 0 }), null); advance(6100); };
  return { room, homes: room.ledger.homes, inbox, household, fork: () => town(store), send, see, join, first, advance, now: () => clock };
}

test('six starters and four more sketches stand in six seconds and leave one valid roof piece', () => {
  assert.equal(STARTERS, 6);
  assert.equal(LODGES.length, 10);
  for (const [index, name] of LODGES.entries()) {
    const style = index as Lodge;
    assert.equal(sketchLodge(name), style, name);
    const t = town(), a = t.join('a');
    t.see('a');
    assert.equal(t.send('a', 'starter', {style}), null);
    assert.ok(t.homes.own(a.id)?.work);
    t.advance(6010);
    assert.equal(t.homes.own(a.id)?.work, undefined);
    const steps = starter(style);
    assert.ok(steps.length + 1 <= HOME.job);
    assert.ok(steps.every(s=>readHomeStep(s)));
    const trial = applyHomeSteps([], steps, 'owner');
    assert.equal(t.homes.own(a.id)?.parts.length, steps.length);
    assert.deepEqual(trial.refused, []);
    assert.ok(trial.parts.some(p => p.piece === 'chimney'));
    const patch = applyHomeSteps(trial.parts, [{ do: 'place', part: roofPatch(style) }], 'owner');
    assert.equal(patch.parts.length, trial.parts.length + 1);
  }
});

test('a bad starter index cannot claim a plot', () => {
  const t = town(), a = t.join('a');
  t.see('a');
  for (const style of [-1, 1.5, LODGES.length]) assert.ok(t.send('a','starter',{style}));
  assert.equal(t.homes.own(a.id), null);
});

test('stilts hold a wall at deck level, even when cut for a door, but the last support must stay', () => {
  const built = applyHomeSteps([], [put('deck',[2,4,2],'deck'),put('wood',[2,4,4],'bark-wall'),put('door',[2,4,4],'round-door')], 'paw');
  assert.deepEqual(built.refused, []);
  assert.deepEqual(built.parts.map(p=>p.id), ['deck','door']);
  assert.ok(applyHomeSteps(built.parts,[{do:'remove',id:'deck'}],'paw').refused.length);
  assert.ok(applyHomeSteps(built.parts,[put('far',[2,4,6],'bark-wall')],'paw').refused.length);
  assert.deepEqual(applyHomeSteps([], [put('bridge',[2,4,2],'bridge')], 'paw').refused, []);
});

test('the shared reader bounds coordinates, materials and piece kinds and the rule stops blocking a socket or making it float', () => {
  assert.equal(readHomeStep(put('bad', [17, 0, 0])), null);
  assert.equal(readHomeStep(put('bad', [0, NaN, 0])), null);
  assert.equal(readHomeStep({ do: 'paint', id: 'a', paint: 24 }), null);
  assert.equal(readHomeStep({ do: 'place', part: { piece: '__proto__', id: 'a', at: [0, 0, 0], turn: 0 } }), null);
  assert.match(applyHomeSteps([], [put('top', [0, 4, 0], 'stick-dome')], 'paw').refused[0]!.why, /hang on/);
  assert.match(applyHomeSteps([], [put('a'), put('b')], 'paw').refused[0]!.why, /socket/);
  const parts = Array.from({ length: HOME.pieces }, (_, i) => ({ id: 'n-' + i, at: [0, 0, 4] as Cell, piece: 'stump' as const, turn: 0, by: 'paw' }));
  assert.match(applyHomeSteps(parts, [put('limit', [0, 0, 12])], 'paw').refused[0]!.why, /woodpile/);
});

test('land is free until the first piece, allotted once per keeper and grouped in private rows', () => {
  const t = town(), ids: string[] = [];
  for (let i = 0; i < 19; i++) {
    const p = t.join('c' + i);
    ids.push(p.id);
    t.see('c' + i);
    assert.equal(t.homes.own(p.id), null);
    assert.equal(t.send('c' + i, 'starter', { style: i % 3 }), null);
  }
  assert.equal(t.homes.own(ids[17]!)?.row, 0);
  assert.equal(t.homes.own(ids[18]!)?.row, 1);
  assert.equal(t.inbox.some(n => n.client === 'c0' && n.m.t === 'home-plot' && n.m.owner === ids[18]), false);
  assert.match(t.send('c18', 'starter', { style: 1 })!, /already/);
  t.see('c0', { visit: ids[18] });
  assert.ok(t.inbox.some(n => n.client === 'c0' && n.m.t === 'home-row' && n.m.row === 1));
});

test('owners grant, revoke and undo work; a visitor cannot overwrite paw steps or replay a stale base', () => {
  const t = town(), a = t.join('a'), b = t.join('b'), c = t.join('c');
  t.first('a'); t.see('b', { visit: a.id }); t.see('c', { visit: a.id });
  const rev = t.homes.own(a.id)!.rev;
  const edit = (who: string, base: number, steps: HomeStep[]) => t.send(who, 'edit', { plot: a.id, base, steps });
  assert.match(edit('b', rev, [{ do: 'remove', id: 'lodge-0' }])!, /owner and friends/);
  assert.match(t.send('b', 'friend', { plot: a.id, friend: b.id, yes: true })!, /owner/);
  assert.equal(t.send('a', 'friend', { plot: a.id, friend: b.id, yes: true }), null);
  assert.equal(edit('b', rev, [put('friend-piece')]), null);
  assert.equal(t.homes.own(a.id)?.parts.find(p => p.id === 'friend-piece')?.by, b.id);
  assert.match(edit('a', rev, [put('late')])!, /changed/);
  assert.match(t.send('b', 'undo', { plot: a.id })!, /owner/);
  assert.equal(t.send('a', 'undo', { plot: a.id }), null);
  assert.ok(!t.homes.own(a.id)?.parts.some(p => p.id === 'friend-piece'));
  assert.equal(t.send('a', 'redo', { plot: a.id }), null);
  assert.ok(t.homes.own(a.id)?.parts.some(p => p.id === 'friend-piece'));
  assert.equal(t.send('a', 'friend', { plot: a.id, friend: b.id, yes: false }), null);
  assert.match(edit('b', t.homes.own(a.id)!.rev, [put('other')])!, /owner and friends/);
  assert.equal(t.send('a', 'gap', { plot: a.id, at: [6, 0, 8] }), null);
  assert.match(t.send('c', 'fill', { plot: a.id, step: put('wrong-gap') })!, /no open gap/);
  assert.equal(t.send('c', 'fill', { plot: a.id, step: put('gift-gap', [6, 0, 8]) }), null);
  assert.match(t.send('c', 'fill', { plot: a.id, step: put('another', [6, 0, 8]) })!, /no open gap/);
  assert.equal(t.send('c', 'gift', { plot: a.id, step: put('gift') }), null);
  assert.match(t.send('c', 'gift', { plot: a.id, step: put('other-gift') })!, /already a gift/);
});

test('visit-only paws end on departure and the owner can wind back one friend’s strokes', () => {
  const t = town(), a = t.join('a'), b = t.join('b');
  t.first('a'); t.see('b', { visit: a.id });
  assert.equal(t.send('a', 'friend', { plot: a.id, friend: b.id, yes: true, visitOnly: true }), null);
  assert.equal(t.send('b', 'edit', { plot: a.id, base: t.homes.own(a.id)!.rev, steps: [put('helpful')] }), null);
  t.room.leave('b'); t.join('b', b.key); t.see('b', { visit: a.id });
  assert.match(t.send('b', 'edit', { plot: a.id, base: t.homes.own(a.id)!.rev, steps: [put('other')] })!, /owner and friends/);
  assert.equal(t.send('a', 'friend-back', { plot: a.id, friend: b.id }), null);
  assert.ok(!t.homes.own(a.id)?.parts.some(p => p.id === 'helpful'));
});

test('an opening replaces a solid wall by paw but an agent cannot cut into a paw wall', () => {
  const wall = applyHomeSteps([], [put('wall', [0, 0, 6], 'log-wall')], 'owner').parts;
  const opening = put('window', [0, 0, 6], 'amber-window');
  assert.equal(applyHomeSteps(wall, [opening], 'owner', 'Moth').refused.length, 1);
  assert.deepEqual(applyHomeSteps(wall, [opening], 'owner').parts.map(p => p.id), ['window']);
});

test('reports hide immediately for the reporter; young beavers and multiple tabs from a house do not count twice', () => {
  const t = town(), a = t.join('a'), b = t.join('b'), otherTab = t.join('tab'), c = t.join('c'), d = t.join('d'), e = t.join('e');
  for (const [client, address] of [['b', 'one'], ['tab', 'one'], ['c', 'two'], ['d', 'three'], ['e', 'four']] as const) t.household.set(client, address);
  for (const who of [b, otherTab, c, d]) t.homes.known(who.id, t.now());
  t.first('a'); t.advance(DAY);
  const report = (who: string) => { t.see(who, { visit: a.id }); assert.equal(t.send(who, 'report', { plot: a.id }), null); };
  const sees = (who: string) => { t.see(who, { visit: a.id }); const m = t.inbox.findLast(n => n.client === who && n.m.t === 'home-row')!.m; return m.t === 'home-row' && !m.plots.find(p => p.owner === a.id)?.hedge; };
  report('b'); assert.equal(sees('b'), false);
  report('tab'); report('c'); report('e');
  assert.equal(sees('d'), true, 'same address and unestablished reporter do not count');
  report('d');
  const bystander = t.join('new'); assert.ok(bystander.id);
  assert.equal(sees('new'), false);
  assert.equal(sees('a'), true);
  assert.ok(t.inbox.some(n => n.client === 'a' && n.m.t === 'home-line' && n.m.text.includes('hedge')));
  assert.equal(t.homes.rule(a.id, true, t.now()), true);
  assert.equal(sees('new'), true);
});

test('a job needs its owner’s yes, has a hard step limit, cannot change a paw piece and can be taken back in one action', () => {
  const t = town(), a = t.join('a'), b = t.join('b');
  t.first('a'); t.see('b', { visit: a.id });
  const r = t.homes.own(a.id)!, count = r.parts.length;
  assert.ok('why' in t.homes.plan(a.id, 'Moth', Array.from({ length: 61 }, () => put('bad')), t.now()));
  const personPiece = t.homes.plan(a.id, 'Moth', [{ do: 'paint', id: r.parts[0]!.id, paint: 1 }], t.now());
  assert.ok('refused' in personPiece && personPiece.refused?.[0]?.why.includes('paw'));
  const offer = t.homes.ask(a.id, 'Moth', [put('one', [-8, 0, 8]), put('two', [-4, 0, 8]), put('three'), put('four', [4, 0, 8])], 'Four stools', 'job', t.now());
  assert.equal(offer.waiting, true);
  assert.match(t.send('b', 'answer', { id: 'job', yes: true })!, /gone/);
  assert.equal(t.homes.own(a.id)!.work, undefined);
  assert.equal(t.send('a', 'answer', { id: 'job', yes: true }), null);
  assert.match(t.send('a', 'answer', { id: 'job', yes: true })!, /gone/);
  t.advance(1100);
  assert.equal(showPlot(t.homes.own(a.id)!, t.now()).length, count + 2);
  assert.equal(t.send('a', 'stop', { plot: a.id }), null);
  t.advance(60000);
  assert.equal(t.homes.own(a.id)!.parts.length, count + 2);
  assert.equal(t.send('a', 'take-back', { plot: a.id }), null);
  assert.equal(t.homes.own(a.id)!.parts.length, count);
});

test('a paw stroke during an AI job preserves the beat and taking back the job preserves the paw stroke', () => {
  const t = town(), a = t.join('a');
  t.first('a');
  const count = t.homes.own(a.id)!.parts.length;
  const steps = [put('one', [-8, 0, 8]), put('two', [-4, 0, 8]), put('three'), put('four', [4, 0, 8])];
  assert.ok(t.homes.ask(a.id, 'Moth', steps, 'Four stools', 'job', t.now()).waiting);
  assert.equal(t.send('a', 'answer', { id: 'job', yes: true }), null);
  t.advance(775);
  const rev = t.homes.own(a.id)!.rev;
  assert.equal(t.send('a', 'edit', { plot: a.id, base: rev, steps: [put('by-paw', [8, 0, 8])] }), null);
  t.advance(245);
  assert.equal(showPlot(t.homes.own(a.id)!, t.now()).length, count + 3);
  t.advance(1000);
  assert.equal(t.homes.own(a.id)!.work, undefined);
  assert.equal(t.send('a', 'take-back', { plot: a.id }), null);
  const parts = t.homes.own(a.id)!.parts;
  assert.equal(parts.length, count + 1);
  assert.ok(parts.some(p => p.id === 'by-paw'));
});

const mem = new Map<string, string>();
const browser = () => new KeyValueStore({ get: k => mem.get(k) ?? null, set: (k, v) => { mem.set(k, v); }, remove: k => { mem.delete(k); } }, 'home-test');
for (const kind of ['Node SQLite', 'Cloud SQL', 'browser store']) test('Forget me erases plot, versions and contributions from ' + kind, () => {
  const db = new DatabaseSync(':memory:');
  const local = kind === 'Node SQLite' ? sqliteStore(':memory:') : null;
  const store = local ?? (kind === 'Cloud SQL' ? cloudStore({
    sql: { exec: (query, ...args) => db.prepare(query).all(...args) },
    transactionSync(fn) { db.exec('BEGIN'); try { const v = fn(); db.exec('COMMIT'); return v; } catch (error) { db.exec('ROLLBACK'); throw error; } },
  }) : browser());
  try {
    const t = town(store), a = t.join('a'), b = t.join('b');
    t.first('a'); t.first('b'); t.see('a', { visit: b.id });
    t.send('a', 'gift', { plot: b.id, step: put('a-gift') });
    const rev = t.homes.own(a.id)!.rev;
    assert.ok(store.privateGet!('homes:plot:' + a.id));
    assert.ok(store.privateGet!('homes:version:' + a.id + ':' + rev));
    assert.ok(t.homes.archive(a.id));
    assert.ok(!JSON.stringify(store.load()).includes('lodge-0'));
    t.room.ledger.forget(a.id, true, a.key);
    assert.equal(t.homes.own(a.id), null);
    assert.equal(t.homes.own(b.id)?.present, undefined);
    assert.equal(store.privateGet!('homes:version:' + a.id + ':' + rev), null);
    assert.equal(store.privateGet!('homes:since:' + a.id), null);
    assert.ok(!JSON.stringify(store.load()).includes(a.id));
  } finally { local?.close(); db.close(); mem.clear(); }
});
