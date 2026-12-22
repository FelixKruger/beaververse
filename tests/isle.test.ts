import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, test } from 'node:test';
import { ISLE_BYTES, LANDS, plainIsle, readIsle } from '../shared/isle.ts';
import type { Isle } from '../shared/isle.ts';
import { fetchIsle, HELP, isleFile, isleReadme, nameOf, openIsle, parseRepo, rawUrl } from '../src/isle/github.ts';
import { landingAt, makeShape, plant } from '../src/isle/shape.ts';

const dir = join(import.meta.dirname, '../world/isles');
const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });
const answer = (body: string, init?: ResponseInit) => { const asked: { url: string; init: RequestInit | undefined }[] = []; globalThis.fetch = (async (url: string, i?: RequestInit) => { asked.push({ url: String(url), init: i }); return new Response(body, init); }) as typeof fetch; return asked; };

test('a repository can be named in every way people paste it', () => {
  const url = (t: string) => { const a = parseRepo(t); return a && rawUrl(a); }, base = 'https://raw.githubusercontent.com/ada/pond-life';
  assert.equal(url('ada/pond-life'), `${base}/HEAD/beaververse.json`);
  assert.equal(url('  ada/pond-life@winter '), `${base}/winter/beaververse.json`);
  assert.equal(url('ada/pond-life@feature/snow'), `${base}/feature/snow/beaververse.json`);
  assert.equal(url('https://github.com/ada/pond-life'), `${base}/HEAD/beaververse.json`);
  assert.equal(url('github.com/ada/pond-life.git'), `${base}/HEAD/beaververse.json`);
  assert.equal(url('https://github.com/ada/pond-life/tree/winter'), `${base}/winter/beaververse.json`);
  assert.equal(url('https://github.com/ada/pond-life/blob/main/worlds/frog.json#L4'), `${base}/main/worlds/frog.json`);
  assert.equal(url(`${base}/main/beaververse.json?token=abc`), `${base}/main/beaververse.json`);
  assert.equal(url(`${base}/refs/heads/main/beaververse.json`), `${base}/main/beaververse.json`);
});

test('anything that is not a repository is refused', () => {
  for (const t of ['', 'ada', 'ada/', '/pond', 'ada/pond/life', '../../etc', 'ada/..', 'ada/pond@../../x', 'ada/pond@a/../../b', 'https://evil.example/ada/pond', 'https://github.com.evil.example/ada/pond', 'http://localhost/ada/pond', 'javascript:alert(1)', 'https://github.com/ada', 'https://github.com/%E0%A4%A/x', '-ada/pond', 'ada/po nd']) assert.equal(parseRepo(t), null, t);
});

test('the short name leads back to the same file', () => {
  for (const t of ['ada/pond', 'ada/pond@winter', 'ada/pond@feature/snow', 'https://github.com/ada/pond/blob/main/worlds/frog.json']) { const a = parseRepo(t)!; assert.deepEqual(parseRepo(nameOf(a)), a, t); }
});

test('only GitHub raw files are asked for, without credentials', async () => {
  const asked = answer(isleFile(plainIsle(4)));
  const r = await fetchIsle('ada/pond@winter');
  assert.ok(r.ok);
  assert.equal(r.from, 'ada/pond@winter');
  assert.equal(r.isle.seed, 4);
  assert.equal(asked.length, 1);
  assert.equal(new URL(asked[0]!.url).hostname, 'raw.githubusercontent.com');
  assert.equal(asked[0]!.init?.credentials, 'omit');
  assert.equal(asked[0]!.init?.headers, undefined);
});

test('problems are explained in plain words', async () => {
  const why = async (body: string, init?: ResponseInit) => { answer(body, init); const r = await fetchIsle('ada/pond'); assert.ok(!r.ok); return r.why; };
  assert.match(await why('', { status: 404 }), /no beaververse\.json yet/);
  assert.match(await why('', { status: 429 }), /slow down/);
  assert.match(await why('', { status: 500 }), /trouble \(500\)/);
  assert.match(await why('{ "v": 1,, }'), /not tidy JSON/);
  assert.match(await why('[]'), /not an island/);
  assert.match(await why('{ "v": 9 }'), /do not know/);
  assert.match(await why('x'.repeat(ISLE_BYTES + 1)), /over 400 KB/);
  globalThis.fetch = (async () => { throw new TypeError('offline'); }) as typeof fetch;
  const r = await fetchIsle('ada/pond');
  assert.ok(!r.ok && /could not reach GitHub/.test(r.why));
  assert.ok(!(await fetchIsle('nonsense')).ok);
});

test('a file that never ends is dropped once it is too big', async () => {
  let sent = 0;
  globalThis.fetch = (async () => new Response(new ReadableStream({ pull(c) { sent += 65536; c.enqueue(new Uint8Array(65536).fill(32)); } }))) as typeof fetch;
  const r = await fetchIsle('ada/pond');
  assert.ok(!r.ok && /over 400 KB/.test(r.why));
  assert.ok(sent < ISLE_BYTES * 2);
});

test('a saved island opens as the same island, with help inside', () => {
  const isle = readIsle(JSON.parse(readFileSync(join(dir, 'no-ducks-here.json'), 'utf8')))!, text = isleFile(isle), back = openIsle(text);
  assert.ok(back.ok);
  assert.deepEqual(back.isle, isle);
  assert.deepEqual(JSON.parse(text).help, HELP);
  assert.ok(text.split('\n').every((l) => l.length < 1200));
  // Moving one thing should be a one-line diff.
  const moved = structuredClone(isle); moved.things[0]!.at = [1, 0, 2];
  const a = text.split('\n'), b = isleFile(moved).split('\n');
  assert.equal(a.filter((l, i) => l !== b[i]).length, 1);
});

test('the help tells the truth about ranges', () => {
  const wild = (v: number) => readIsle({ v: 1, land: { size: v, height: v }, air: { gravity: v, wind: v, mist: v }, water: { level: v }, trees: { count: v } })!, lo = wild(-1e6), hi = wild(1e6);
  assert.ok(HELP.land.includes(`${lo.land.size} to ${hi.land.size} metres`) && HELP.land.includes(`${lo.land.height} to ${hi.land.height}`));
  assert.ok(HELP.air.includes(`${lo.air.gravity} to ${hi.air.gravity}`) && HELP.air.includes(`wind: ${lo.air.wind} to ${hi.air.wind}`));
  assert.ok(HELP.water.includes(`${lo.water.level} to ${hi.water.level} metres`) && HELP.trees.includes(`${lo.trees.count} to ${hi.trees.count}`));
});

test('the readme names the repository and the file', () => {
  const t = isleReadme(plainIsle(1), 'https://github.com/ada/pond');
  assert.ok(t.includes('`ada/pond`') && t.includes('beaververse.json') && !t.includes('\u2014'));
});

const isleOf = (shape: Isle['land']['shape'], seed: number, size = 34, height = 6): Isle => { const i = plainIsle(seed); i.land = { ...i.land, shape, size, height }; return i; };

test('every land is solid ground somewhere, deep water at the edge, and reachable by boat', () => {
  for (const shape of LANDS) for (const [seed, size, height] of [[1, 34, 6], [77, 14, 1], [2 ** 31, 70, 40]] as const) {
    const isle = isleOf(shape, seed, size, height), s = makeShape(isle), at = (x: number, z: number) => { const y = s.height(x, z); assert.ok(Number.isFinite(y), `${shape} ${seed}`); return y; };
    let dry = 0;
    for (let x = -s.half; x <= s.half; x += s.half / 24) for (let z = -s.half; z <= s.half; z += s.half / 24) if (at(x, z) > 0.5) dry++;
    assert.ok(dry > 40, `${shape} ${size}: ${dry}`);
    for (let a = 0; a < 6.28; a += 0.2) assert.ok(at(Math.cos(a) * s.half, Math.sin(a) * s.half) < 0, `${shape} ${size} touches its edge`);
    const [x, z] = landingAt(s, s.height, 0);
    if (shape !== 'cloud') { assert.ok(at(x, z) > 0 && at(x, z) < 2.2, `${shape} ${size} landing at ${at(x, z)}`); assert.ok(at(x - s.approach.dir[0] * 3, z - s.approach.dir[1] * 3) < 0.2, `${shape} ${size} water at the jetty`); }
  }
});

test('the same file always grows the same island', () => {
  const a = makeShape(isleOf('spire', 9)), b = makeShape(isleOf('spire', 9)), c = makeShape(isleOf('spire', 10));
  assert.equal(a.height(3.3, -7.1), b.height(3.3, -7.1));
  assert.notEqual(a.height(3.3, -7.1), c.height(3.3, -7.1));
});

test('pools lie on the land that holds them', () => {
  const s = makeShape(isleOf('terrace', 3, 32, 9));
  let wet = 0;
  for (let x = -32; x < 32; x += 0.5) for (let z = -32; z < 32; z += 0.5) { const y = s.pool(x, z); if (y !== null) { wet++; assert.ok(Math.abs(y - s.height(x, z)) < 0.6); } }
  assert.ok(wet > 200);
});

test('a kept tree stays through any change, and more trees only add to those there', () => {
  const few = isleOf('round', 5); few.trees.count = 8;
  const shape = makeShape(few), before = plant(few, shape), more = { ...few, trees: { ...few.trees, count: 20 } }, after = plant(more, shape);
  assert.equal(before.length, 8);
  for (const t of before) assert.ok(after.some((q) => q.x === t.x && q.z === t.z && q.size === t.size));
  const t = before[3]!, kept: Isle = { ...few, keep: [[t.x, t.z]] }, same = plant(kept, shape).find((q) => q.kept)!;
  assert.deepEqual({ ...same, kept: false }, t);
  const moved: Isle = { ...kept, land: { ...kept.land, shape: 'crescent' }, trees: { ...kept.trees, kind: 'none', count: 0 } };
  assert.ok(plant(moved, makeShape(moved)).some((q) => q.kept && q.x === t.x && q.z === t.z));
});

test('the town\u2019s own islands are whole, honest and small enough', () => {
  const files = readdirSync(dir).filter((f) => f.endsWith('.json'));
  assert.ok(files.length >= 3);
  for (const f of files) {
    const text = readFileSync(join(dir, f), 'utf8'), raw = JSON.parse(text) as { things: { name?: string; by?: string; thing: { name: string } }[]; name: string }, r = openIsle(text);
    assert.ok(r.ok, f);
    assert.equal(r.isle.things.length, raw.things.length, `${f} lost something`);
    assert.equal(isleFile(r.isle), text, `${f} is not in its saved form`);
    assert.ok(raw.things.every((t) => t.by === 'the town'), f);
    assert.ok(![raw.name, ...raw.things.map((t) => t.thing.name)].join(' ').match(/[!\u2014]/), f);
  }
});
