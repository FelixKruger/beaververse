import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { after, test } from 'node:test';
import { brotliDecompressSync, gunzipSync } from 'node:zlib';
import { WebSocket } from 'ws';
import { plainLog } from '../shared/log.ts';
import { PROTOCOL } from '../shared/protocol.ts';
import type { ToYou } from '../shared/protocol.ts';
import { NIGHT, ledgerOf } from '../shared/room.ts';
import type { Thing } from '../shared/thing.ts';
import { townText } from '../server/export.ts';
import { open } from '../server/main.ts';
import type { Running, Settings } from '../server/main.ts';
import { sqliteStore } from '../server/store.ts';

const scratch = mkdtempSync(join(tmpdir(), 'nearly-')), open_: Running[] = [];
let made = 0;
const folder = () => { const f = join(scratch, `d${++made}`); mkdirSync(f, { recursive: true }); return f; };
async function town(more: Partial<Settings> = {}): Promise<Running> { const r = await open({ port: 0, host: '127.0.0.1', dataDir: folder(), publicOrigin: null, seed: 'none', ...more }); open_.push(r); return r; }
after(async () => { for (const r of open_) await r.close(); rmSync(scratch, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); });

const LOG = plainLog(0), stool: Thing = { v: 1, kind: 'thing', name: 'A stool', parts: [{ s: 'rod', p: [0, 0.25, 0], z: [0.4, 0.5, 0.4], c: '#c9803a' }], habits: [] };
type Of<T extends ToYou['t']> = Extract<ToYou, { t: T }>;
class Client {
  readonly heard: ToYou[] = [];
  readonly socket: WebSocket;
  private wake: (() => void)[] = [];
  constructor(url: string, headers: Record<string, string> = {}) {
    this.socket = new WebSocket(`${url.replace('http', 'ws')}/live`, { headers });
    this.socket.on('message', (d) => { this.heard.push(JSON.parse(String(d)) as ToYou); for (const w of this.wake.splice(0)) w(); });
    this.socket.on('error', () => {});
  }
  say(m: unknown): void { this.socket.send(typeof m === 'string' ? m : JSON.stringify(m)); }
  async hear<T extends ToYou['t']>(t: T, ok: (m: Of<T>) => boolean = () => true, ms = 4000): Promise<Of<T>> {
    for (const end = Date.now() + ms; ;) {
      const at = this.heard.findIndex((m) => m.t === t && ok(m as Of<T>));
      if (at >= 0) return this.heard.splice(at, 1)[0] as Of<T>;
      if (Date.now() > end) throw new Error(`Never heard "${t}". Heard: ${this.heard.map((m) => m.t).join(', ')}`);
      await new Promise<void>((done) => { this.wake.push(done); setTimeout(done, 100); });
    }
  }
}
async function come(url: string, more: object = {}, headers: Record<string, string> = {}): Promise<[Client, Of<'welcome'>]> {
  const c = new Client(url, headers);
  await once(c.socket, 'open');
  c.say({ t: 'hello', v: PROTOCOL, key: null, name: null, coat: { fur: 1, scarf: '#3c4a86', hat: null }, room: null, ...more });
  return [c, await c.hear('welcome')];
}
/** fetch tidies paths before sending them; this does not. */
const raw = (url: string, path: string, headers: Record<string, string> = {}, method = 'GET') => new Promise<{ status: number; headers: Record<string, string | string[] | undefined>; body: Buffer }>((done, failed) => {
  const r = request(url, { path, headers, method }, (res) => { const parts: Buffer[] = []; res.on('data', (d: Buffer) => parts.push(d)); res.on('end', () => done({ status: res.statusCode!, headers: res.headers, body: Buffer.concat(parts) })); });
  r.on('error', failed); r.end();
});

test('files: right types, compressed, asked about once, and never from outside the folder', async () => {
  const dist = join(folder(), 'dist'), js = `// ${'chew '.repeat(2000)}`;
  mkdirSync(join(dist, 'chunks'), { recursive: true });
  writeFileSync(join(dist, 'index.html'), '<h1>Nearly</h1>'); writeFileSync(join(dist, 'main.js'), js); writeFileSync(join(dist, 'chunks/three-ABCD1234.js'), js); writeFileSync(join(dist, '.secret.json'), '{}'); writeFileSync(join(dist, '../outside.json'), '{}');
  const { url } = await town({ dist }), page = await raw(url, '/?room=ABCDEF');
  assert.equal(page.status, 200);
  assert.match(String(page.headers['content-type']), /^text\/html/);
  assert.equal(page.headers['x-content-type-options'], 'nosniff');
  const br = await raw(url, '/main.js', { 'Accept-Encoding': 'gzip, br' }), gz = await raw(url, '/main.js', { 'Accept-Encoding': 'gzip' }), plain = await raw(url, '/main.js');
  assert.equal(brotliDecompressSync(br.body).toString(), js);
  assert.equal(gunzipSync(gz.body).toString(), js);
  assert.equal(plain.body.toString(), js);
  assert.ok(br.body.length < js.length / 20);
  assert.equal((await raw(url, '/main.js', { 'Accept-Encoding': 'br', 'If-None-Match': String(br.headers.etag) })).status, 304);
  assert.equal((await raw(url, '/main.js', { 'If-None-Match': String(br.headers.etag) })).status, 200, 'a compressed copy is not the plain one');
  assert.match(String((await raw(url, '/chunks/three-ABCD1234.js')).headers['cache-control']), /immutable/);
  assert.equal(plain.headers['cache-control'], 'no-cache');
  const head = await raw(url, '/main.js', {}, 'HEAD');
  assert.deepEqual([head.status, head.body.length, Number(head.headers['content-length'])], [200, 0, js.length]);
  for (const path of ['/../outside.json', '/%2e%2e/outside.json', '/..%2foutside.json', '/..%5coutside.json', '/chunks/../../outside.json', '/.secret.json', '/chunks/', '/%00', '/%', '/C:/Windows/win.ini', '//etc/passwd', '/nothing.js', '/main']) assert.equal((await raw(url, path)).status, 404, path);
  assert.equal((await raw(url, '/', {}, 'POST')).status, 405);
  const health = JSON.parse((await raw(url, '/health')).body.toString()) as { ok: boolean; logs: number };
  assert.ok(health.ok && health.logs === 4);
});

test('two people over a real wire: one log, kept, and seen by the other', async () => {
  const { url } = await town(), [a, wa] = await come(url), [b] = await come(url);
  assert.equal((await a.hear('join')).person.id.length, 11);
  a.say({ t: 'log', slot: 0, log: LOG });
  const seen = await b.hear('rim'), kept = await a.hear('kept');
  assert.deepEqual([seen.log.id, seen.log.by], [kept.id, wa.you.id]);
  a.say({ t: 'move', at: [0, 1, 7], yaw: 0, mode: 'stand', vy: 0 });
  assert.equal((await b.hear('moves')).m[0]![0], wa.you.id);
  a.say({ t: 'ping', at: 5 });
  assert.equal((await a.hear('pong')).at, 5);
  a.socket.close();
  assert.equal((await b.hear('leave')).id, wa.you.id);
});

test('friends rooms: a fresh code, typing, and the same town underneath', async () => {
  const { url } = await town(), [host, w] = await come(url, { room: 'new' });
  assert.match(w.room, /^[A-HJKMNP-Z]{6}$/);
  assert.equal(w.friends, true);
  const [friend] = await come(url, { room: w.room.toLowerCase() }), [stranger, ws] = await come(url);
  assert.equal(ws.friends, false);
  host.say({ t: 'move', at: [0, 1, 7], yaw: 0, mode: 'stand', vy: 0 });
  await new Promise(done => setTimeout(done, 15_050));
  host.say({ t: 'say', text: 'over here' });
  assert.equal((await friend.hear('said')).text, 'over here');
  stranger.say({ t: 'say', text: 'me too' });
  assert.equal((await stranger.hear('chat-note')).why, 'wait');
  stranger.say({ t: 'log', slot: 6, log: LOG });
  assert.equal((await friend.hear('rim')).log.slot, 6);
  const lost = new Client(url);
  await once(lost.socket, 'open');
  lost.say({ t: 'hello', v: PROTOCOL, key: null, name: null, coat: null, room: 'what is this' });
  assert.match((await lost.hear('no')).why, /six letters/);
});

test('thirty fit in one town and its valley, and the next person opens a second copy, which closes when it is empty', async () => {
  const { url } = await town(), rooms: string[] = [];
  let last: Client | null = null;
  for (let i = 0; i < 31; i++) { const [c, w] = await come(url); rooms.push(w.room); last = c; }
  assert.deepEqual([...new Set(rooms)], ['town', 'town-2']);
  assert.equal(rooms.filter((r) => r === 'town').length, 30);
  const [invited, w] = await come(url, { room: 'town' });
  assert.equal(w.room, 'town', 'a friend’s link leads to the copy your friend is in');
  invited.socket.close();
  last!.socket.close();
  for (let i = 0; i < 40; i++) { if ((JSON.parse((await raw(url, '/health')).body.toString()) as { rooms: number }).rooms === 1) return; await new Promise((ok) => setTimeout(ok, 25)); }
  assert.fail('the empty copy never closed');
});

test('moving to a friends room keeps the line and the beaver', async () => {
  const { url } = await town(), [a, w] = await come(url), again = { t: 'hello', v: PROTOCOL, key: w.key, name: null, coat: null };
  a.say({ ...again, room: 'new' });
  const next = await a.hear('welcome');
  assert.deepEqual([next.friends, next.you.id], [true, w.you.id]);
  for (let i = 0; i < 30; i++) a.say({ ...again, room: null });
  assert.match((await a.hear('no')).why, /little quick/);
  await new Promise((ok) => setTimeout(ok, 100));
  assert.ok(a.heard.filter((m) => m.t === 'welcome').length <= 4);
});

test('only our own pages may open a line, and only so many from one address', async () => {
  const { url } = await town({ perAddress: 3, publicOrigin: 'https://nearly.example' }), status = async (headers: Record<string, string>, path = '/live') => { const s = new WebSocket(url.replace('http', 'ws') + path, { headers }); s.on('error', () => {}); const [, res] = (await Promise.race([once(s, 'unexpected-response'), once(s, 'open').then(() => [null, { statusCode: 101 }])])) as [unknown, { statusCode: number }]; return res.statusCode; };
  assert.equal(await status({ Origin: 'https://evil.example' }), 403);
  assert.equal(await status({ Origin: 'null' }), 403);
  assert.equal(await status({}, '/other'), 404);
  assert.equal(await status({ Origin: 'https://nearly.example' }), 101);
  assert.equal(await status({ Origin: url }), 101);
  assert.equal(await status({}), 101);
  assert.equal(await status({}), 429);
  assert.equal(await status({ 'X-Forwarded-For': '203.0.113.9' }), 101, 'someone else behind the same proxy is somebody else');
});

test('rubbish on the line is answered or ignored, and the town goes on', async () => {
  const { url } = await town(), [a] = await come(url), rude = new Client(url);
  await once(rude.socket, 'open');
  for (const m of ['', '{', 'null', '[]', '"hi"', '{"t":"slap"}', '{"t":{"a":1}}', '{"__proto__":{"polluted":1}}']) rude.say(m);
  rude.socket.send(Buffer.from([0, 255, 3]));
  assert.match((await rude.hear('no')).why, /hello/);
  a.say(JSON.stringify({ t: 'wish', spot: null, text: 'x'.repeat(30_000) }));
  assert.match((await a.hear('no')).why, /too big/);
  rude.say('x'.repeat(500_000));
  await once(rude.socket, 'close');
  a.say({ t: 'ping', at: 1 });
  assert.equal((await a.hear('pong')).at, 1);
  assert.equal(({} as { polluted?: number }).polluted, undefined);
});

test('"kept" means on disk: killed dead straight after it, the log is still there', async () => {
  const data = folder(), root = resolve(import.meta.dirname, '..');
  const start = async () => {
    const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/main.ts'], { cwd: root, env: { ...process.env, PORT: '0', HOST: '127.0.0.1', DATA_DIR: data }, stdio: ['ignore', 'pipe', 'inherit'] });
    const [line] = (await once(child.stdout, 'data')) as [Buffer];
    return { child, url: /http:\S+/.exec(String(line))![0] };
  };
  const slots = [0, 2, 4, 5], ids: string[] = [];
  for (const slot of slots) {
    const { child, url } = await start(), [c, w] = await come(url);
    for (const id of ids) assert.ok(w.rim.some((l) => l.id === id), 'a log was lost');
    c.say({ t: 'log', slot, log: LOG });
    ids.push((await c.hear('kept')).id);
    child.kill('SIGKILL');
    await once(child, 'exit');
  }
  const store = sqliteStore(join(data, 'town.db'));
  assert.deepEqual(ledgerOf(store).world.rim.map((l) => l.id).filter((id) => ids.includes(id)), ids);
  store.close();
});

test('closing tidily folds everything into a snapshot, and people are who they were', async () => {
  const dataDir = folder(), first = await town({ dataDir }), [a, w] = await come(first.url, { name: 'Ana' });
  a.say({ t: 'thing', spot: 'meadow', thing: stool });
  await a.hear('kept');
  const bye = once(a.socket, 'close');
  await first.close();
  assert.equal((await bye)[0], 1001);
  const store = sqliteStore(join(dataDir, 'town.db')), { base, facts } = store.load();
  assert.ok(base && facts.length === 0);
  store.close();
  const [, again] = await come((await town({ dataDir })).url, { key: w.key });
  assert.deepEqual([again.you.id, again.you.name, again.things[0]!.thing.name], [w.you.id, 'Ana', 'A stool']);
});

test('another program can look after the same town while it is open', async () => {
  const dataDir = folder(), { url } = await town({ dataDir }), [a] = await come(url), [b] = await come(url);
  a.say({ t: 'thing', spot: 'meadow', thing: { ...stool, name: 'Shit' } });
  const { id } = await a.hear('kept'), store = sqliteStore(join(dataDir, 'town.db'));
  ledgerOf(store).record({ k: 'review', at: Date.now(), id, ok: true });
  assert.equal((await b.hear('thing')).thing.id, id);
  a.say({ t: 'log', slot: 0, log: LOG });
  await a.hear('kept');
  ledgerOf(store).catchUp();
  assert.ok(ledgerOf(store).world.rim.some((l) => l.slot === 0));
  ledgerOf(store).record({ k: 'undo', at: Date.now(), by: NIGHT, id });
  assert.equal((await b.hear('gone')).id, id);
  store.close();
});

test('an empty town can be started from a town file, and what it writes can be read by people', async () => {
  const dataDir = folder(), first = await town({ dataDir }), [a, w] = await come(first.url, { name: 'Ana' });
  a.say({ t: 'log', slot: 0, log: LOG });
  const { id } = await a.hear('kept');
  await first.close();
  const store = sqliteStore(join(dataDir, 'town.db')), text = townText(ledgerOf(store).world, 0), seed = join(folder(), 'town.json');
  store.close();
  assert.match(text, /"cut": \[100, 100,/);
  assert.ok(!text.includes(w.key));
  writeFileSync(seed, text);
  assert.deepEqual(JSON.parse(readFileSync(seed, 'utf8')).makers, { [w.you.id]: 'Ana' });
  const [, fresh] = await come((await town({ seed })).url);
  assert.equal(fresh.rim.find((l) => l.id === id)!.maker, 'Ana');
  assert.equal(fresh.rim.length, 5);
});

test('an open island can be fetched, a closed one cannot', async () => {
  const { url } = await town(), [a] = await come(url), isle = { v: 1, name: 'Tidepool', door: 'open' };
  a.say({ t: 'isle-save', isle });
  const [card] = (await a.hear('isles')).isles, got = await raw(url, `/world/isles/${card!.id}.json`);
  assert.equal((JSON.parse(got.body.toString()) as { name: string }).name, 'Tidepool');
  a.say({ t: 'place', where: card!.id });
  a.say({ t: 'isle-save', isle: { ...isle, door: 'me' } });
  await a.hear('kept'); await a.hear('kept');
  assert.equal((await raw(url, `/world/isles/${card!.id}.json`)).status, 404);
});


test('a database with the previous version snapshot and island fact opens with the same island, id and door', () => {
  const file = join(folder(), 'town.db'), store = sqliteStore(file), ledger = ledgerOf(store);
  const isle = JSON.parse(readFileSync(new URL('./fixtures/old-browser-save.json', import.meta.url), 'utf8')).isle;
  ledger.record({ k: 'isle', at: 1000, by: 'bprevious', id: 'iprevious', isle });
  // The old World had no removed field and kept one island under its owner's id.
  const old = JSON.parse(JSON.stringify(ledger.world)); delete old.removed;
  store.snapshot(old); store.close();
  const reopened = sqliteStore(file);
  try {
    const world = ledgerOf(reopened).world;
    assert.equal(world.isles.bprevious!.id, 'iprevious');
    assert.deepEqual(world.isles.bprevious!.isle, isle);
    assert.deepEqual(world.removed, {});
  } finally { reopened.close(); }
});
