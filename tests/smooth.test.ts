// What keeps the game from freezing: slow work shares one allowance per picture, and nothing needed at the gate drags in what is not.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { join, resolve } from 'node:path';
import { build } from 'esbuild';
import { HAT_SHAPES } from '../shared/hat-shapes.ts';
import { HATS } from '../shared/hats.ts';
import { sketch } from '../shared/sketch.ts';
import { allowance, inTurn, sliced } from '../src/engine/slices.ts';

/** Keep the page busy for this many milliseconds. */
const busy = (ms: number) => { const t = performance.now(); while (performance.now() - t < ms); };

test('two builders at once take no more of a picture than one, and the first in line is done first', async () => {
  const was = { ...allowance }, pictures: number[] = [], done: string[] = [];
  Object.assign(allowance, { ms: 6, whole: 0 });
  // Measure from outside: how long does each turn hold everybody else up?
  const plain = globalThis.setTimeout, turns = (act: () => void) => plain(() => { const t = performance.now(); act(); void Promise.resolve().then(async () => { for (let i = 0; i < 200; i++) await null; pictures.push(performance.now() - t); }); }, 0);
  globalThis.setTimeout = ((act: () => void) => turns(act)) as typeof setTimeout;
  try {
    const builder = function* (name: string) { for (let i = 0; i < 12; i++) { busy(1); yield; } done.push(name); return name; };
    assert.deepEqual(await Promise.all([sliced(builder('one')), sliced(builder('two'))]), ['one', 'two']);
  } finally { globalThis.setTimeout = plain; Object.assign(allowance, was); }
  assert.deepEqual(done, ['one', 'two']);
  assert.ok(pictures.length >= 3, `24 ms of work went into ${pictures.length} turns`);
});

test('what is wanted soon goes first, a step that breaks tells only whoever asked, and the line goes on', async () => {
  const order: string[] = [];
  const slow = sliced((function* () { for (let i = 0; i < 3; i++) yield; order.push('slow'); })());
  const broken = sliced((function* (): Generator<void> { yield; throw new Error('a splinter'); })());
  const soon = inTurn(() => { order.push('soon'); return 7; }, true);
  await assert.rejects(broken, /a splinter/);
  assert.equal(await soon, 7);
  await slow;
  assert.deepEqual(order, ['soon', 'slow']);
});

test('the baked hats are the hats their words draw', () => {
  assert.deepEqual(Object.keys(HAT_SHAPES), HATS.map((h) => h.id));
  for (const h of HATS) assert.deepEqual(HAT_SHAPES[h.id], JSON.parse(JSON.stringify(sketch(h.words, { kind: 'hat', size: 0.55, seed: 11 })!.thing)), `${h.id}: run node tools/bake-hats.ts`);
});

test('the first download leaves out what a first minute does not need', async () => {
  const root = resolve(import.meta.dirname, '..');
  const { metafile } = await build({ entryPoints: { main: join(root, 'src/main.ts') }, absWorkingDir: root, outdir: 'out', bundle: true, format: 'esm', target: 'es2022', splitting: true, minify: true, write: false, metafile: true, define: { __DEV__: 'false' } });
  const seen = new Set<string>(), first = (file: string): void => { if (seen.has(file)) return; seen.add(file); for (const i of metafile.outputs[file]!.imports) if (i.kind === 'import-statement') first(i.path); };
  first('out/main.js');
  const sources = new Set([...seen].flatMap((file) => Object.keys(metafile.outputs[file]!.inputs)));
  for (const late of ['shared/sketch.ts', 'shared/isle-words.ts', 'shared/room.ts', 'shared/folk-graph.ts', 'src/town/leak.ts', 'src/wilds/wilds.ts', 'src/wilds/hill/hill.ts', 'src/desk/main.ts']) assert.ok(!sources.has(late), `${late} is fetched before the gate opens`);
});
