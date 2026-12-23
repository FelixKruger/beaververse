// What strangers, housemates and people who left may not see, keep or use up. Most of these began as findings in a review before the town opened.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { cloudStore } from '../cloud/store.ts';
import { agentFetch } from '../cloud/http.ts';
import { Agents, agentName } from '../server/agents.ts';
import { liveTown } from '../server/live.ts';
import { OAuth } from '../server/oauth.ts';
import { decent, ISLE_PARTS, plainIsle, readIsle, tooBusy } from '../shared/isle.ts';
import { editNotebook, emptyNotebook } from '../shared/notes.ts';
import { SLOTS } from '../shared/pond.ts';
import { plainLog } from '../shared/log.ts';
import { PROTOCOL } from '../shared/protocol.ts';
import type { ToYou } from '../shared/protocol.ts';
import { AWAY, MemoryStore, RULES, Room, ledgerOf, newKey, ownIsles, paced, Allowance } from '../shared/room.ts';
import type { Store } from '../shared/room.ts';
import { readThing } from '../shared/thing.ts';
import { Notes } from '../src/game/notebook.ts';
import { Sailing } from '../src/game/sailing.ts';
import { keepSave, loadSave } from '../src/game/save.ts';
import { Link } from '../src/net/link.ts';
import { saveKey } from '../src/net/town.ts';

const hello = { t: 'hello', v: PROTOCOL, key: null, name: null, coat: null, room: null };
const seat = { v: 1, kind: 'thing', name: 'A blue seat', parts: [{ s: 'ball', p: [0, 0.2, 0], z: [0.4, 0.4, 0.4], c: '#334477' }], habits: [] };
type Told = ToYou & { to: string };
function fixture(store: Store = new MemoryStore()) {
  const heard: Told[] = [], clock = { now: Date.now() };
  const room = (friends: boolean) => new Room({ friends, id: friends ? 'GARDEN' : 'town', store, now: () => clock.now, send: (to, m) => { heard.push({ ...structuredClone(m), to } as Told); } });
  const town = room(false), garden = room(true), ledger = ledgerOf(store);
  const join = (r: Room, client: string, more = {}) => { assert.ok(r.join(client, { ...hello, ...more })); return heard.findLast((m) => m.to === client && m.t === 'welcome') as Extract<ToYou, { t: 'welcome' }>; };
  const to = (client: string) => JSON.stringify(heard.filter((m) => m.to === client));
  const places = (client: string) => heard.filter((m) => m.to === client && m.t === 'place') as (Extract<ToYou, { t: 'place' }> & { to: string })[];
  return { store, heard, clock, town, garden, ledger, join, to, places };
}
type Door = 'me' | 'link' | 'open';
function island(f: ReturnType<typeof fixture>, room: Room, client: string, owner: string, door: Door): string {
  assert.equal(room.handle(client, { t: 'isle-act', action: 'new', isle: { ...plainIsle(12345), name: 'Quiet Island', door } }), null);
  return ownIsles(f.ledger.world, owner)[0]!.id;
}

test('an island that is just for you is just for you, among friends too, early or late', () => {
  const f = fixture(), a = f.join(f.garden, 'a');
  f.join(f.garden, 'b');
  const id = island(f, f.garden, 'a', a.you.id, 'me');
  assert.equal(f.garden.handle('a', { t: 'place', where: id }), null);
  f.join(f.garden, 'late');
  for (const who of ['b', 'late']) assert.ok(!f.to(who).includes('Quiet Island') && !f.to(who).includes(id), who);
  assert.equal(f.places('b')[0]!.where, AWAY);
});
test('strangers are not told the address of an island kept for people with a link, unless they are on it too', () => {
  const f = fixture(), a = f.join(f.town, 'a');
  f.join(f.town, 'b');
  const id = island(f, f.town, 'a', a.you.id, 'link');
  f.town.handle('a', { t: 'place', where: id });
  assert.ok(!f.to('b').includes(id));
  assert.equal(f.join(f.town, 'c').people.find((p) => p.id === a.you.id)?.place, AWAY);
  // Somebody gave b the link.
  assert.equal(f.town.handle('b', { t: 'place', where: id }), null);
  assert.equal(f.places('b').at(-1)!.where, id, 'now b can see who is there');
  assert.equal(f.places('a').at(-1)!.where, id);
  assert.ok(!f.to('c').includes(id));
  f.town.handle('b', { t: 'place', where: null });
  assert.equal(f.places('b').at(-1)!.where, AWAY);
});
test('closing the door sends visitors home and stops the digging reaching them', () => {
  const f = fixture(), a = f.join(f.garden, 'a');
  f.join(f.garden, 'b');
  const id = island(f, f.garden, 'a', a.you.id, 'link');
  for (const who of ['a', 'b']) assert.equal(f.garden.handle(who, { t: 'place', where: id }), null);
  f.garden.handle('a', { t: 'isle-act', action: 'door', id, door: 'me' });
  assert.ok(f.heard.some((m) => m.to === 'b' && m.t === 'isle-home'));
  assert.equal(f.garden.handle('a', { t: 'isle-earth', id, patch: { cells: [[42, 1]] } }), null);
  assert.ok(!f.heard.some((m) => m.to === 'b' && m.t === 'isle-earth'));
  assert.notEqual(f.garden.handle('b', { t: 'place', where: id }), null);
});

test('forgetting leaves nothing behind: not on the board, in other people’s news, in a waiting count or in a half-sent note', async () => {
  const f = fixture(), a = f.join(f.town, 'a', { name: 'Mira' }), oauth = new OAuth(f.store, f.ledger), origin = 'https://town.invalid';
  f.town.handle('a', { t: 'plonk-hat', thing: { ...seat, kind: 'hat' } });
  const hat = f.ledger.world.pieces.plonk![0]!.id, b = f.join(f.town, 'b');
  f.town.handle('b', { t: 'log', slot: 0, log: plainLog(0) });
  f.town.handle('a', { t: 'log', slot: 7, log: plainLog(0) });
  assert.ok(f.ledger.world.news[b.you.id]!.some((n) => n.text.includes('Mira')));
  f.town.handle('a', { t: 'coat', name: 'Moira', coat: a.you.coat });
  f.town.flops.best.push({ by: a.you.id, name: 'Moira', score: 9 } as never);
  f.ledger.plonkThrown(hat);
  const post = (path: string, body: BodyInit) => oauth.handle(new Request(`${origin}/me/${path}`, { method: 'POST', duplex: 'half', body, headers: { Origin: origin, Authorization: `Bearer ${a.key}`, 'Content-Type': 'application/json' } } as RequestInit), 'x');
  let finish = () => {};
  const slow = new ReadableStream({ start(c) { finish = () => { c.enqueue(new TextEncoder().encode(JSON.stringify({ action: 'put', id: 'p', title: 'Garden', text: 'A garden', base: 0 }))); c.close(); }; } });
  const saving = post('notebook', slow);
  assert.equal((await post('forget', JSON.stringify({ confirm: 'forget', take: true }))).status, 200);
  finish();
  assert.equal((await saving).status, 401);
  f.ledger.tick(Date.now() + 61_000);
  assert.equal(f.store.privateGet!(`notes:${a.you.id}`), null);
  const left = JSON.stringify([f.store.load(), f.town.flops.best]);
  for (const trace of ['Mira', 'Moira', a.you.id, hat]) assert.ok(!left.includes(trace), trace);
});

async function signIn(cimd = true) {
  const f = fixture(), base = 'https://town.example', verifier = 'a'.repeat(43), me = f.join(f.town, 'a');
  let calls = 0;
  const oauth = new OAuth(f.store, f.ledger, () => f.clock.now, (async () => { calls++; return Response.json({}); }) as typeof fetch, cimd);
  const call = (path: string, body?: unknown, headers: Record<string, string> = {}) => oauth.handle(new Request(base + path, { method: body === undefined ? 'GET' : 'POST', headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...headers }, ...(body === undefined ? {} : { body: typeof body === 'string' ? body : JSON.stringify(body) }) }), 'x');
  const client = await (await call('/oauth/register', { client_name: 'Test <agent>', redirect_uris: ['http://127.0.0.1/callback'] })).json() as { client_id: string };
  const back = 'http://127.0.0.1:9876/callback', ask = (id = client.client_id) => call('/oauth/authorize?' + new URLSearchParams({ client_id: id, redirect_uri: back, response_type: 'code', code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256', resource: `${base}/mcp`, state: 's' }));
  const page = async () => { const r = await ask(), html = await r.text(), m = /id:"([\w-]+)",csrf:"([\w-]+)"/.exec(html)!; return { html, id: m[1], csrf: m[2], cookie: r.headers.get('set-cookie')!.split(';')[0]! }; };
  const code = async () => { const p = await page(), r = await call('/oauth/approve', { id: p.id, csrf: p.csrf, yes: true }, { Origin: base, Cookie: p.cookie, Authorization: `Bearer ${me.key}` }); return new URL((await r.json() as { redirect: string }).redirect).searchParams.get('code')!; };
  const token = (more: Record<string, string>) => call('/oauth/token', new URLSearchParams({ client_id: client.client_id, redirect_uri: back, resource: `${base}/mcp`, ...more }).toString(), { 'Content-Type': 'application/x-www-form-urlencoded' });
  return { ...f, oauth, call, ask, page, code, client, back, calls: () => calls, swap: (c: string, more = {}) => token({ grant_type: 'authorization_code', code: c, code_verifier: verifier, ...more }), refresh: (t: string) => token({ grant_type: 'refresh_token', refresh_token: t }) };
}
test('the page that asks for your yes says exactly which program, and where the answer goes', async () => {
  const f = await signIn(), { html } = await f.page();
  assert.ok(html.includes(f.client.client_id) && html.includes(f.back) && html.includes('&lt;agent&gt;'));
});
test('a sign-in code works in one attempt, and a lost ticket is repeated once', async () => {
  const f = await signIn(), wasted = await f.code();
  assert.equal((await f.swap(wasted, { resource: 'https://town.example/other' })).status, 400);
  assert.equal((await f.swap(wasted)).status, 400, 'used up by the first try');
  const first = await (await f.swap(await f.code())).json() as { refresh_token: string };
  assert.equal((await f.refresh(first.refresh_token)).status, 200);
  assert.equal((await f.refresh(first.refresh_token)).status, 200, 'the answer may have been lost');
  assert.equal((await f.refresh(first.refresh_token)).status, 400, 'a third time it is somebody else');
});
test('where looking up programs is switched off, nothing is looked up', async () => {
  const f = await signIn(false);
  assert.equal((await f.ask('https://chatgpt.com/client.json')).status, 400);
  assert.equal(f.calls(), 0);
});
test('the last free place for a program goes to one program', async () => {
  const f = await signIn(), row = JSON.parse(f.store.privateGet!('oauth')!) as { clients: object[] };
  row.clients = Array.from({ length: 999 }, (_, i) => ({ ...row.clients[0], client_id: String(i), at: Date.now() }));
  f.store.privateSet!('oauth', JSON.stringify(row));
  const fresh = new OAuth(f.store, f.ledger), sign = () => fresh.handle(new Request('https://town.example/oauth/register', { method: 'POST', body: JSON.stringify({ redirect_uris: ['https://client.invalid/back'] }) }), 'x');
  assert.deepEqual((await Promise.all([sign(), sign()])).map((r) => r.status).sort(), [201, 429]);
});
test('an agent’s session ends by itself, ends with its grant, and there are only so many', async () => {
  const store = new MemoryStore(), ledger = ledgerOf(store), oauth = new OAuth(store, ledger), clock = { now: Date.now() };
  const agents = new Agents({ ledger, oauth, now: () => clock.now, origin: () => '' }), sessions = (agents as unknown as { sessions: Map<string, { grant: { owner: string } | null }> }).sessions;
  const call = (method: string, headers = {}, from = 'x') => agentFetch(agents, new Request('https://town.invalid/mcp/invite', { method: 'POST', headers, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params: {} }) }), from);
  const id = (await call('initialize')).headers.get('Mcp-Session-Id')!;
  assert.equal((await call('tools/list', { 'Mcp-Session-Id': id })).status, 200);
  clock.now += 2 * 3_600_000 + 1000;
  assert.equal((await call('tools/list', { 'Mcp-Session-Id': id })).status, 404);
  const { key, grant } = oauth.remember('somebody', 'Light');
  await call('initialize', { Authorization: `Bearer ${key}` });
  assert.ok([...sessions.values()].some((s) => s.grant?.owner === 'somebody'));
  oauth.remove('somebody', grant.id);
  assert.ok(![...sessions.values()].some((s) => s.grant?.owner === 'somebody'));
  for (let i = 0; i < 520; i++) { clock.now += 1000; await call('initialize', {}, `house ${i}`); }
  assert.equal(sessions.size, 500);
});

test('a name is one tidy line, and an island is weighed as it will be kept', () => {
  const t = readThing({ ...seat, name: 'A\nblue\u0007 seat' });
  assert.ok(t.ok && t.thing.name === 'A blue seat');
  const f = fixture(), a = f.join(f.town, 'a'), heavy = { ...seat, parts: Array(40).fill(seat.parts[0]) };
  f.town.handle('a', { t: 'isle-act', action: 'new', isle: { ...plainIsle(1), things: Array.from({ length: 162 }, (_, i) => ({ id: String(i), thing: heavy })) } });
  assert.ok(ownIsles(f.ledger.world, a.you.id).every((i) => Buffer.byteLength(JSON.stringify(i.isle)) <= 400_000));
});
test('nobody can use the whole town up: wishes, versions, one day’s writing, one household', () => {
  const f = fixture(), a = f.join(f.town, 'a');
  for (let i = 0; i < RULES.wishesEach + 3; i++) { f.clock.now += 120_000; f.town.handle('a', { t: 'wish', spot: null, text: `wish number ${i}` }); }
  assert.equal(f.ledger.world.wishes.length, RULES.wishesEach);
  for (let i = 0; i < RULES.versions + 20; i++) { f.clock.now += 60_000; const from = f.town.standing('meadow', a.you.id)?.id; assert.equal(f.town.handle('a', { t: 'thing', spot: 'meadow', thing: { ...seat, name: `Seat ${i}` }, ...(from ? { from } : {}) }), null); }
  assert.equal(f.ledger.world.pieces.meadow!.length, RULES.versions);
  assert.equal(f.town.standing('meadow', '')!.thing.name, `Seat ${RULES.versions + 19}`, 'the newest is the one that stands');
  (f.ledger as unknown as { spent: object }).spent = { day: Math.floor(f.clock.now / 86_400_000), facts: RULES.factsADay };
  assert.match(f.town.handle('a', { t: 'log', slot: 3, log: plainLog(0) })!, /tomorrow|midnight/);
  assert.equal(f.town.handle('a', { t: 'phrase', n: 0 }), null, 'talking goes on');

  const live = liveTown(new MemoryStore()), told: string[] = [];
  const line = live.connect({ readyState: 1, bufferedAmount: 0, send: (s) => told.push(s), terminate() {}, close() {} }, 'one house', 'https://town.example');
  let refused = 0;
  for (let i = 0; i < 100; i++) { live.hear(line, hello, 50); line.hellos = new Allowance(5, 1); live.hear(line, { t: 'report', id: 'x' }, 50); if (told.at(-1)!.includes('catch its breath')) refused++; }
  assert.ok(refused >= 15 && refused <= 25, String(refused));
});
test('the oldest allowance makes room, and turning up with many names resets nobody', () => {
  const all = new Map<string, Allowance>(), mine = () => new Allowance(1, 0.0001);
  assert.ok(paced(all, 'me', mine).take(1000));
  for (let i = 0; i < 4000; i++) paced(all, `n${i}`, mine);
  assert.ok(!paced(all, 'me', mine).take(1001));
  for (let i = 0; i < 9000; i++) paced(all, `m${i}`, mine);
  assert.equal(all.size, 5000);
});

test('on Cloudflare the heavy steps behind an island go once the picture holds them, and nothing after them is lost', () => {
  const db = new DatabaseSync(':memory:'), storage = { sql: { exec: (q: string, ...v: (string | number)[]) => db.prepare(q).all(...v) as Iterable<Record<string, unknown>> }, transactionSync<T>(run: () => T): T { db.exec('BEGIN'); try { const r = run(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } } };
  const big = { ...plainIsle(3), things: Array.from({ length: 60 }, (_, i) => ({ id: String(i), thing: seat, at: [0, 0, 0], yaw: 0, size: 1 })) };
  const f = fixture(cloudStore(storage)), a = f.join(f.town, 'a');
  f.town.handle('a', { t: 'isle-act', action: 'new', isle: big });
  const { id } = ownIsles(f.ledger.world, a.you.id)[0]!;
  f.town.handle('a', { t: 'place', where: id });
  for (let i = 0; i < 5; i++) { f.clock.now += 100_000; f.town.handle('a', { t: 'isle-save', id, isle: { ...big, name: `Version ${i}` } }); }
  // The last thing written before the picture is a heavy one: the hardest case.
  f.ledger.close(f.clock.now);
  const heavy = () => Number((db.prepare('SELECT count(*) AS n FROM events WHERE length(body) > 4000').get() as { n: number }).n);
  assert.ok(heavy() <= 1, String(heavy()));
  f.town.handle('a', { t: 'log', slot: 5, log: plainLog(0) });
  f.town.handle('a', { t: 'isle-act', action: 'rename', id, name: 'After the picture' });
  const again = ledgerOf(cloudStore(storage));
  assert.ok(again.world.rim.some((l) => l.slot === 5), 'a fact written after the picture is still there');
  assert.equal(ownIsles(again.world, a.you.id)[0]!.isle.name, 'After the picture');
  const before = Number((db.prepare('SELECT total_changes() AS n').get() as { n: number }).n);
  again.close(Date.now()); again.close(Date.now());
  assert.ok(Number((db.prepare('SELECT total_changes() AS n').get() as { n: number }).n) - before < 20, 'nothing new, nothing written');
});

function browser(t: { after(f: () => void): void }): Map<string, string> {
  const kept = new Map<string, string>();
  const replace = (name: string, value: unknown) => { const old = Object.getOwnPropertyDescriptor(globalThis, name); Object.defineProperty(globalThis, name, { value, configurable: true }); t.after(() => { if (old) Object.defineProperty(globalThis, name, old); else Reflect.deleteProperty(globalThis, name); }); };
  replace('window', { addEventListener() {}, dispatchEvent() {} }); replace('navigator', { onLine: false }); replace('document', { querySelector: () => null }); replace('location', new URL('https://town.invalid/'));
  replace('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v); }, removeItem: (k: string) => { kept.delete(k); } });
  return kept;
}
test('two beavers in one browser each have their own notebook and their own islands', async (t) => {
  const kept = browser(t), one = newKey(), two = newKey(), as = (key: string) => kept.set(saveKey(), JSON.stringify({ key }));
  as(one);
  await new Notes().edit({ action: 'put', id: 'draft', title: 'Garden', text: 'Offline', base: 0 });
  as(two);
  const other = new Notes();
  assert.ok(!other.book.notes.length && !other.pending);
  as(one);
  assert.equal(new Notes().book.notes[0]!.title, 'Garden');
  new Notes().wipe();
  assert.ok(![...kept.values()].some((v) => v.includes('Garden')));

  const mine = { id: 'i1111111111', isle: plainIsle(1), at: 1 }, sent: { t: string }[] = [];
  const save: Record<string, unknown> = { islands: [mine], pendingIslands: [mine], removed: null, isle: mine.isle, isleOwner: 'one' };
  const sailing = Object.assign(Object.create(Sailing.prototype), { game: { keep() {}, refresh() {}, save, link: { send: (m: { t: string }) => sent.push(m) } }, mine: false, selected: null }) as Pick<Sailing, 'belongTo' | 'sync'>;
  sailing.belongTo('two'); sailing.sync([], null, true);
  assert.deepEqual([sent, save.islands], [[], []]);
  sailing.belongTo('one');
  assert.deepEqual(save.islands, [mine], 'and they come back with their beaver');
  sailing.sync([], null, true);
  assert.equal(sent.length, 1, 'a town that lost it gets it again from the one who made it');
});
test('an agent’s idea for your island is shown, and kept only when you say so', () => {
  const isle = plainIsle(1), said: string[] = [], shown: string[] = [];
  let choose: (c: string) => void = () => {};
  const game = { save: { islands: [{ id: 'home', isle, at: 1 }], pendingIslands: [] }, me: { at: null }, agentName: 'Fern', keep() {}, refresh() {}, lightTalk() {}, link: { send(m: { t: string }) { said.push(m.t); } }, making: { asideFor() { said.push('later'); } }, answerOffer(yes: boolean) { said.push(yes ? 'yes' : 'no'); }, putQuestion(q: { pick(c: string): void }) { choose = (c) => q.pick(c); } };
  const s = Object.assign(Object.create(Sailing.prototype), { game, mine: true, where: 'home', isle, view: { patch(i: { name: string }) { shown.push(i.name); } } }) as Pick<Sailing, 'offered'>;
  const idea = { what: 'isle' as const, id: 'a', island: 'home', isle: { name: 'New garden', door: 'open' as const }, why: 'A spare name' };
  s.offered(idea);
  assert.deepEqual([said, shown], [[], ['New garden']]);
  choose('no');
  assert.deepEqual([said, shown], [['no'], ['New garden', 'An island']]);
  s.offered(idea); choose('back');
  assert.deepEqual([said.slice(1), shown.at(-1)], [['later'], 'An island'], 'walking off is not a no: it waits');
  s.offered(idea); choose('keep');
  assert.deepEqual(said.slice(2), ['isle-save', 'place', 'yes']);
  assert.equal(game.save.islands[0]!.isle.name, 'New garden');
  assert.equal(game.save.islands[0]!.isle.door, 'me', 'an agent never opens your door');
});
test('something that never stops shouting is shown out, and its address with it for a while', () => {
  const live = liveTown(new MemoryStore()), closed: number[] = [];
  const line = live.connect({ readyState: 1, bufferedAmount: 0, send() {}, terminate() {}, close: (code) => closed.push(code) }, 'loud house', 'https://town.example');
  assert.ok(live.admit('loud house') && live.admit('next door'));
  for (let i = 0; i < 2000 && !closed.length; i++) live.mayHear(line);
  assert.deepEqual(closed, [4008]);
  assert.ok(!live.admit('loud house') && live.admit('next door'));
});

// ---- found by the second review, the evening before opening

test('an agent can never open your door, whatever it slips into a suggestion', async () => {
  const store = new MemoryStore(), ledger = ledgerOf(store), oauth = new OAuth(store, ledger), heard: Told[] = [];
  const agents = new Agents({ ledger, oauth, now: Date.now, origin: () => '' });
  const room = new Room({ id: 'town', friends: false, store, now: Date.now, door: agents, send: (to, m) => { heard.push({ ...structuredClone(m), to } as Told); } });
  assert.ok(room.join('a', hello));
  const me = (heard.find((m) => m.t === 'welcome') as Extract<ToYou, { t: 'welcome' }>).you.id;
  room.handle('a', { t: 'isle-act', action: 'new', isle: { ...plainIsle(3), door: 'me' } });
  const { id } = ownIsles(ledger.world, me)[0]!;
  room.handle('a', { t: 'place', where: id });
  const { key } = oauth.remember(me, 'Moth');
  const ask = async (method: string, path: string, body?: unknown) => (await agentFetch(agents, new Request('https://town.invalid' + path, { method, headers: { Authorization: `Bearer ${key}` }, ...(body ? { body: JSON.stringify(body) } : {}) }), 'x')).json() as Promise<{ id: string }>;
  await ask('GET', '/a/look');
  const offer = await ask('POST', '/a/offer', { what: 'isle', isle: { sky: { stars: 1 }, door: 'open' }, why: 'More stars' });
  assert.ok(!JSON.stringify(heard.filter((m) => m.t === 'offer')).includes('"door"'));
  assert.equal(room.handle('a', { t: 'offer-answer', id: offer.id, yes: true }), null);
  const kept = ownIsles(ledger.world, me)[0]!.isle;
  assert.deepEqual([kept.sky.stars, kept.door], [1, 'me']);
});
test('a full ring always goes up, also when somebody leaves town in that very moment', () => {
  const f = fixture(), who = Array.from({ length: 7 }, (_, i) => f.join(f.town, `p${i}`));
  let turn = 0;
  for (let slot = 0; slot < SLOTS; slot++) for (let k = 0; k < 7 && !f.ledger.world.rim.some((l) => l.slot === slot); k++) { f.clock.now += 5000; f.town.handle(`p${turn++ % 7}`, { t: 'log', slot, log: plainLog(0) }); }
  const bystander = f.join(f.town, 'by');
  assert.equal(f.ledger.world.rim.length, SLOTS);
  f.town.handle('by', { t: 'wish', spot: null, text: 'a place to go' });
  f.ledger.forget(bystander.you.id, true, bystander.key);
  assert.notEqual(f.ledger.world.full, null);
  f.ledger.tick(f.clock.now + 60_000);
  assert.equal(f.ledger.world.ring, 2);
  assert.ok(who.length);
});
test('what a program calls itself is screened before it hangs over a beaver', () => {
  assert.equal(agentName('Claude Code'), 'Claude Code');
  assert.equal(agentName('codex_mcp_client 0.9'), 'Codex');
  assert.equal(agentName('my_own_client 0.9'), 'my own client');
  for (const label of ['free coins at www.evil-example.com', 'Nearly', 'town owner', '!!!', 'x'.repeat(80) + ' official']) assert.ok(['An agent', 'x'.repeat(20)].includes(agentName(label)), label);
});
test('looking costs the town nothing, and saving counts against the household and the day', async () => {
  const f = fixture(), oauth = new OAuth(f.store, f.ledger, () => f.clock.now), base = 'https://town.example';
  const me = (key: string, body?: unknown) => oauth.handle(new Request(`${base}/me/${body ? 'notebook' : 'identity'}`, { method: body ? 'POST' : 'GET', headers: { Origin: base, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) }), 'one house');
  const people = () => Object.keys(f.ledger.world.people).length, before = people();
  const keys = Array.from({ length: 12 }, (_, i) => f.join(f.town, `k${i}`).key);
  for (const key of keys) assert.equal((await me(key)).status, 200);
  for (const c of [...f.town.people.keys()]) f.town.handle(c, { t: 'slap', stump: null, x: 0, z: 0, beat: 0, hold: 0.9, off: 0 });
  assert.equal(people(), before, 'nobody is written down for looking or slapping');
  // Coming and going in ever new clothes: one household, one known beaver.
  f.town.handle('k0', { t: 'wish', spot: null, text: 'a coat hook' });
  const spent = () => (f.ledger as unknown as { spent: { facts: number } }).spent.facts, start = spent();
  for (let i = 0; i < 300; i++) { f.town.leave('k0'); f.clock.now += 200; f.join(f.town, 'k0', { key: keys[0], coat: { fur: i % 5, scarf: '#112233', hat: null } }); }
  assert.ok(spent() - start < 8, String(spent() - start));
  let kept = 0, refused = 0;
  for (let i = 0; i < 90; i++) { const r = await me(keys[i % 12]!, { action: 'put', id: `n${i}`, title: `Note ${i}`, text: 'x', base: 0 }); if (r.status === 200) kept++; else refused++; }
  assert.ok(kept >= 55 && kept <= 65 && refused > 20, `${kept} kept, ${refused} refused`);
});
test('long registrations make room for sign-ins, and pestering the way out keeps nobody in', async () => {
  const f = await signIn(), far = 'https://c.example/' + 'x'.repeat(480), inside = await (await f.swap(await f.code())).json() as { refresh_token: string };
  for (let i = 0; i < 700; i++) { f.clock.now += 10_000; const r = await f.call('/oauth/register', { client_name: 'Long', redirect_uris: [`${far}1`, `${far}2`, `${far}3`, `${far}4`] }); assert.equal(r.status, 201, String(i)); }
  assert.ok(f.store.privateGet!('oauth')!.length < 1_200_000);
  assert.equal((await f.refresh(inside.refresh_token)).status, 200, 'an agent already let in carries on');
  assert.equal((await f.swap(await f.code())).status, 200, 'and may be let in again');
  const leaver = f.join(f.town, 'z', { name: 'Zed' }), way = (key: string, body: unknown, from: string) => f.oauth.handle(new Request('https://town.example/me/forget', { method: 'POST', headers: { Origin: 'https://town.example', Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }), from);
  const pest = f.join(f.town, 'y');
  for (let i = 0; i < 40; i++) await way(pest.key, { confirm: 'no' }, 'pest');
  assert.equal((await way(leaver.key, { confirm: 'forget', take: true }, 'home')).status, 200);
});
test('two renewals in the same moment both stay good', async () => {
  const f = await signIn(), first = await (await f.swap(await f.code())).json() as { refresh_token: string };
  const [a, b] = await Promise.all([f.refresh(first.refresh_token), f.refresh(first.refresh_token)]);
  const one = await a!.json() as { refresh_token: string };
  assert.equal(b!.status, 200);
  f.clock.now += 120_000;
  assert.equal((await f.refresh(one.refresh_token)).status, 200, 'the first answer’s ticket works too');
});
test('however often an agent rewrites a note, its person’s own words can be brought back', () => {
  let b = editNotebook(emptyNotebook(), { action: 'put', id: 'n', title: 'Six months', text: 'mine', base: 0 }, 'Ana', 1, 'c');
  for (let i = 0; i < 12; i++) b = editNotebook(b, { action: 'put', id: 'n', title: 'Six months', text: `agent ${i}`, base: b.notes[0]!.rev }, 'Moth', 2, 'c', true);
  let steps = 0;
  while (b.notes[0]!.text !== 'mine' && steps++ < 20) b = editNotebook(b, { action: 'undo', id: 'n', base: b.notes[0]!.rev }, 'Ana', 3, 'c');
  assert.equal(b.notes[0]!.text, 'mine');
  assert.ok(steps <= 9);
});
test('a step is told only to those in the same place', () => {
  const f = fixture(), a = f.join(f.town, 'a');
  f.join(f.town, 'b');
  const id = island(f, f.town, 'a', a.you.id, 'me');
  f.town.handle('a', { t: 'place', where: id });
  f.heard.length = 0;
  f.clock.now += 1000; f.town.handle('a', { t: 'move', at: [1, 1, 8], yaw: 0, mode: 'sit', vy: 0 }); f.town.tick();
  assert.ok(!f.heard.some((m) => m.t === 'moves' && m.to === 'b'));
  assert.ok(f.heard.some((m) => m.t === 'moves' && m.to === 'a'));
});
test('what you made says until when you may take it back, and only the last thing does', () => {
  const f = fixture();
  f.join(f.town, 'a');
  const made = () => (f.heard.findLast((m) => m.to === 'a' && m.t === 'made') as Extract<ToYou, { t: 'made' }>).entries;
  f.town.handle('a', { t: 'log', slot: 2, log: plainLog(0) });
  f.clock.now += 20_000;
  f.town.handle('a', { t: 'thing', spot: 'meadow', thing: seat });
  assert.deepEqual(made().map((e) => [e.state, !!e.until]), [['standing', true], ['rim', false]]);
  assert.equal(f.town.handle('a', { t: 'undo', id: made()[0]!.id }), null);
  assert.deepEqual(made().map((e) => [e.state, !!e.until]), [['removed', false], ['rim', true]]);
});

// ---- what a stranger's page, island or link may do to yours ----

test('two people can take an island off the lake, its maker keeps it, and visitors come home', () => {
  const f = fixture(), a = f.join(f.town, 'a');
  for (const c of ['b', 'c', 'd']) f.join(f.town, c);
  const id = island(f, f.town, 'a', a.you.id, 'open'), lake = (c: string) => (f.heard.findLast((m) => m.to === c && m.t === 'isles') as Extract<ToYou, { t: 'isles' }>).isles.map((i) => i.id);
  assert.ok(lake('d').includes(id));
  assert.match(f.town.handle('a', { t: 'report', id })!, /yours/);
  assert.equal(f.town.handle('d', { t: 'place', where: id }), null);
  assert.equal(f.town.handle('b', { t: 'report', id }), null);
  assert.match(f.town.handle('b', { t: 'report', id })!, /already/);
  assert.ok(lake('c').includes(id), 'one report is one opinion');
  assert.equal(f.town.handle('c', { t: 'report', id }), null);
  assert.ok(!lake('d').includes(id) && lake('a').includes(id));
  assert.equal(f.town.person((f.heard.find((m) => m.to === 'd' && m.t === 'welcome') as Extract<ToYou, { t: 'welcome' }>).you.id)!.me.place ?? null, null, 'nobody is left standing on it');
  assert.match(f.town.handle('d', { t: 'place', where: id })!, /off the lake/);
  assert.equal(f.ledger.isle(id), null, 'its address no longer opens it either');
  assert.equal(ownIsles(f.ledger.world, a.you.id)[0]!.id, id);
  assert.equal(f.town.handle('a', { t: 'place', where: id }), null);
  f.town.person(a.you.id)!.me.mode = 'stand';
  f.town.person(a.you.id)!.me.at = [0, 2, 0];
  assert.match(f.town.handle('d', { t: 'meet-go', to: a.you.id })!, /off the lake/);
  const visitor = f.join(f.town, 'visitor');
  f.ledger.forget(visitor.you.id, true, visitor.key);
  assert.equal(f.ledger.isle(id), null, 'another visitor leaving does not reopen it');
  // Whoever looks after the town can put it back, and then the count starts again.
  f.ledger.record({ k: 'review', at: f.clock.now, id, ok: true });
  assert.ok(lake('d').includes(id));
  f.town.handle('b', { t: 'report', id });
  assert.ok(lake('d').includes(id));
  f.town.handle('c', { t: 'report', id });
  assert.ok(!lake('d').includes(id), 'two new reports take it down again');
});

test('a flood of islands and links from one place leaves room on the lake for the others', () => {
  const f = fixture(), a = f.join(f.town, 'a'), honest = island(f, f.town, 'a', a.you.id, 'open');
  for (let i = 0; i < 90; i++) {
    f.clock.now += 1000; f.ledger.record({ k: 'isle-link', at: f.clock.now, by: `l${i}`, id: `r${String(i).padStart(10, '0')}`, repo: `a/b${i}` } as never);
  }
  for (let i = 0; i < 60; i++) f.ledger.record({ k: 'isle-put', at: ++f.clock.now, by: `m${Math.floor(i / 8)}`, id: `i${String(i).padStart(10, '0')}`, isle: { ...plainIsle(i), door: 'open' } });
  const seen = f.join(f.town, 'late').isles;
  assert.ok(seen.some((i) => i.id === honest), 'the first island is still there');
  assert.ok(seen.length <= 80 && seen.filter((i) => i.id.startsWith('r')).length <= 20);
  for (let i = 0; i < 8; i++) assert.ok(seen.filter((s) => s.by === `m${i}`).length <= 3);
});

test('an island is only as busy as a phone can carry, and speaks no words the town would not', () => {
  const part = seat.parts[0]!, thing = readThing({ ...seat, parts: Array(40).fill(part) }), wool = readThing({ ...seat, parts: Array(40).fill({ ...part, m: 'fur' }) });
  assert.ok(thing.ok && wool.ok);
  assert.equal(tooBusy(Array(30).fill({ thing: thing.thing })), null);
  assert.ok(tooBusy(Array(38).fill({ thing: thing.thing })) && tooBusy(Array(8).fill({ thing: wool.thing })));
  const read = readIsle({ ...plainIsle(1), things: Array.from({ length: 60 }, (_, i) => ({ id: String(i), thing: thing.thing, at: [0, 0, 0], yaw: 0, size: 1 })) })!;
  assert.ok(read.things.reduce((n, t) => n + t.thing.parts.length, 0) <= ISLE_PARTS && read.things.length > 30, 'a file from elsewhere opens as far as it fits');
  const said = decent({ ...plainIsle(1), name: 'Town moved to some-site.com', things: [{ id: 'x', thing: { ...thing.thing, name: 'Go to evil.com' }, at: [0, 0, 0], yaw: 0, size: 1 }] });
  assert.equal(said.name, 'An island'); assert.equal(said.things[0]!.thing.name, 'A thing');
});

test('one beaver leaves spots for the others', () => {
  const f = fixture(), a = f.join(f.town, 'a'), spots = ['meadow', 'fire-side', 'signpost', 'west-lawn', 'east-lawn'];
  const told = spots.map((spot, i) => { f.clock.now += 120_000; return f.town.handle('a', { t: 'thing', spot, thing: { ...seat, name: `Seat ${i}` } }); });
  assert.deepEqual(told.slice(0, RULES.thingsEach), Array(RULES.thingsEach).fill(null));
  assert.match(told[RULES.thingsEach]!, /somebody else/);
  f.clock.now += 120_000;
  assert.equal(f.town.handle('a', { t: 'thing', spot: 'meadow', from: f.town.standing('meadow', a.you.id)!.id, thing: { ...seat, name: 'Better seat' } }), null, 'changing one of them is fine');
});

test('a refused hello says what to do about it', () => {
  const live = liveTown(new MemoryStore()), told: Record<string, ToYou[]> = {};
  const come = (name: string, more = {}) => { told[name] = []; const line = live.connect({ readyState: 1, bufferedAmount: 0, send: (s) => told[name]!.push(JSON.parse(s)), terminate() {}, close() {} }, name, 'https://town.example'); live.hear(line, { ...hello, ...more }, 50); return line; };
  const out = (name: string) => (told[name]!.findLast((m) => m.t === 'no') as Extract<ToYou, { t: 'no' }> | undefined)?.out;
  come('cut', { room: 'ABC' }); assert.equal(out('cut'), 'room');
  come('old', { v: 1 }); assert.equal(out('old'), 'old');
  const key = newKey(); come('one', { key }); come('two', { key });
  assert.equal(out('one'), 'moved'); assert.equal(out('two'), undefined);
  live.architect.setSwitch('doors', false);
  come('late'); assert.equal(out('late'), 'shut');
});

/** A page with a browser's shelf that holds so many letters. */
function shelf<T>(href: string, room: number, kept: Record<string, string>, run: () => T): T {
  const names = ['matchMedia', 'localStorage', 'location', 'document'] as const, was = names.map((n) => Object.getOwnPropertyDescriptor(globalThis, n));
  const store: Record<string, unknown> = Object.assign(Object.create({
    getItem: (k: string) => kept[k] ?? null, removeItem: (k: string) => { delete kept[k]; delete store[k]; },
    setItem: (k: string, v: string) => { if (Object.entries(kept).reduce((n, [q, t]) => n + (q === k ? 0 : t.length), v.length) > room) throw new Error('full'); kept[k] = v; store[k] = v; },
  }), kept);
  const now = { matchMedia: () => ({ matches: false }), localStorage: store, location: new URL(href), document: { querySelector: () => null } };
  for (const n of names) Object.defineProperty(globalThis, n, { value: now[n], configurable: true, writable: true });
  try { return run(); } finally { names.forEach((n, i) => { if (was[i]) Object.defineProperty(globalThis, n, was[i]!); else Reflect.deleteProperty(globalThis, n); }); }
}
test('a town behind a link cannot fill the shelf, and a full shelf makes room or says so', () => {
  const kept: Record<string, string> = {}, home = 'https://home.example/', trap = 'https://home.example/?server=https://trap.example';
  const heavy = Array.from({ length: 8 }, (_, i) => ({ id: `i${i}`, at: 1, isle: { ...plainIsle(i), notes: 'x'.repeat(90_000) } }));
  shelf(trap, 5_000_000, kept, () => { assert.ok(keepSave({ ...loadSave(), key: 'k'.repeat(22), islands: heavy as never })); });
  assert.ok(kept['beaver.save:https://trap.example']!.length < 20_000);
  assert.equal(shelf(trap, 5_000_000, kept, loadSave).key, 'k'.repeat(22), 'still the same beaver there next time');
  shelf(trap, 5_000_000, {}, () => {
    const save = { ...loadSave(), isleOwner: 'one', islands: heavy, pendingIslands: heavy.slice(0, 1) };
    assert.ok(keepSave(save));
    const back = loadSave();
    assert.equal(back.isleOwner, 'one');
    assert.deepEqual(back.pendingIslands, save.pendingIslands);
    assert.deepEqual(back.islands, save.pendingIslands, 'the pending island is available for reconnect');
    assert.equal(keepSave({ ...save, pendingIslands: heavy }), false, 'cannot fit all pending work');
    assert.deepEqual(loadSave().pendingIslands, save.pendingIslands, 'the previous save survives');
  });
  kept['beaver.save:https://older.example'] = 'y'.repeat(9_000);
  shelf(home, 9_300, kept, () => { assert.ok(keepSave({ ...loadSave(), key: 'mine' })); });
  assert.ok(kept['beaver.save:https://home.example'] && !kept['beaver.save:https://older.example']);
  assert.equal(shelf(home, 100, {}, () => keepSave({ ...loadSave(), key: 'mine' })), false);
  // A guest town may never push the home town off.
  const mine = kept['beaver.save:https://home.example']!;
  shelf(trap, mine.length + 50, { 'beaver.save:https://home.example': mine }, () => { assert.equal(keepSave(loadSave()), false); assert.ok(localStorage.getItem('beaver.save:https://home.example')); });
});

test('a friends link that will not do leads to the open town, once', () => {
  const sent: { t: string; room?: string | null }[] = [], heard: ToYou[] = [];
  const link = Object.assign(Object.create(Link.prototype), { hello: { key: null, name: null, coat: null, room: 'BROKEN' }, hear: (m: ToYou) => heard.push(m), socket: { readyState: 1, send: (s: string) => sent.push(JSON.parse(s)), close() {} }, sent() {} }) as Link;
  const was = globalThis.WebSocket; Object.defineProperty(globalThis, 'WebSocket', { value: { OPEN: 1 }, configurable: true, writable: true });
  try {
    const take = (m: ToYou) => (link as unknown as { take(m: ToYou): void }).take(m), no = { t: 'no', what: 'hello', why: 'Full.', out: 'room' } as const;
    take(no); take(no);
    assert.deepEqual(sent.map((m) => [m.t, m.room]), [['hello', null]]);
    assert.equal(heard.length, 2, 'and the page is told both times');
    link.rest(); link.send({ t: 'ping', at: 0 });
    assert.equal(sent.length, 1, 'a window that let go stays quiet');
  } finally { Object.defineProperty(globalThis, 'WebSocket', { value: was, configurable: true, writable: true }); }
});
