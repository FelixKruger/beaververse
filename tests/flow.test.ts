import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Flow } from '../shared/flow.ts';
import { EarthField, patchEarth, readEarth, EARTH_COUNT } from '../shared/earth.ts';
import { plainIsle, readIsle } from '../shared/isle.ts';
import { dream } from '../shared/isle-words.ts';

test('pipes conserve volume on a slope, remain finite and never negative', () => {
  const bed = Float64Array.from({ length: 24 ** 2 }, (_, i) => Math.floor(i / 24) * 0.1), f = new Flow(24, 0.7, bed);
  f.depth[300] = 50; const v = f.volume();
  for (let t = 0; t < 2000; t++) f.step();
  assert.ok(Math.abs(f.volume() - v) < 1e-9);
  assert.ok(f.depth.every(d => d >= 0 && Number.isFinite(d)));
});
test('level water stays still, then rests without doing further arithmetic', () => {
  const f = new Flow(12, 1, new Float64Array(144)); f.depth.fill(1);
  for (let i = 0; i < 60; i++) f.step();
  assert.ok(f.depth.every(v => v === 1)); assert.ok(f.sleeping);
  const steps = f.steps; f.step(); assert.equal(f.steps, steps);
});
test('dam holds a pond, breach empties it and accounts for lake drainage', () => {
  const n = 24, bed = new Float64Array(n * n).fill(4), f = new Flow(n, 0.5, bed, -0.1);
  for (let z = 1; z < n - 1; z++) for (let x = 10; x <= 12; x++) bed[z * n + x] = z < 13 ? 1 : z < 21 ? 0 : -1;
  for (let x = 10; x <= 12; x++) { f.barrier[13 * n + x] = 3; for (let z = 1; z < 13; z++) f.depth[z * n + x] = 1; }
  const start = f.volume(); for (let i = 0; i < 180; i++) f.step();
  assert.ok(f.volume() > start * 0.85, `pond retained ${f.volume() / start}`);
  f.barrier.fill(-Infinity); f.wake(); for (let i = 0; i < 900; i++) f.step();
  assert.ok(f.volume() < start * 0.2); assert.ok(Math.abs(f.volume() + f.drained - start) < 1e-8);
});
test('springs and drying have explicit budgets', () => {
  const f = new Flow(12, 1, new Float64Array(144), -Infinity, 0.0004); f.sources.set(60, 1);
  for (let i = 0; i < 300; i++) f.step();
  assert.ok(Math.abs(f.volume() + f.lost - f.added) < 1e-9);
});
test('same strokes and fixed water steps give identical arrays; packed file has a hard bound', () => {
  const isle = plainIsle(81), a = new EarthField(isle), b = new EarthField(isle);
  for (let i = 0; i < 3000; i++) { const x = Math.sin(i * 0.1) * 15, z = Math.cos(i * 0.07) * 15; a.apply(a.paw(i % 3 ? 'dig' : 'pile', x, z, 2)); b.apply(b.paw(i % 3 ? 'dig' : 'pile', x, z, 2)); }
  assert.deepEqual(a.bed, b.bed); assert.equal(a.earth.dig.length, EARTH_COUNT * 4);
  assert.ok(JSON.stringify(a.earth).length < 40000);
  const again = new EarthField(readIsle({ ...isle, earth: a.earth })!); assert.deepEqual(a.bed, again.bed);
  const fa = new Flow(97, a.step, a.bed), fb = new Flow(97, b.step, b.bed); fa.sources.set(4000, 1); fb.sources.set(4000, 1);
  for (let i = 0; i < 90; i++) { fa.step(); fb.step(); } assert.deepEqual(fa.depth, fb.depth);
});
test('invalid and overlarge earth and patches cannot enter island files', () => {
  assert.equal(readEarth({ v: 2, dig: '', springs: [], dams: [] }), null);
  assert.equal(readIsle({ ...plainIsle(), earth: { v: 1, dig: 'f'.repeat(99999), springs: [], dams: [] } }), null);
  assert.equal(readEarth({ v: 1, dig: '', springs: [{ cell: -1, rate: 1 }], dams: [] }), null);
  assert.equal(readEarth({ v: 1, dig: '7fff'.repeat(EARTH_COUNT), springs: [], dams: [] }), null);
  assert.equal(readIsle(plainIsle())?.earth, undefined);
  assert.equal(patchEarth(undefined, { cells: [] }).dig, '');
});
test('a new hill shows a running channel without a tool and later edits leave it alone', () => {
  const hill = dream('a grassy hill', 41).isle;
  assert.ok(hill.earth?.dig);
  const field = new EarthField(hill), source = hill.earth.springs[0]!;
  assert.equal(field.protected[source.cell], 0);
  const flow = new Flow(97, field.step, field.bed, field.lake);
  flow.sources.set(source.cell, source.rate);
  for (let i = 0; i < 90; i++) flow.step();
  assert.ok(flow.depth.filter(h => h > 0.025).length > 4);
  assert.deepEqual(dream('night', 42, hill).isle.earth, hill.earth);
});

test('water words put actual springs and beds in island files', () => {
  for (const words of ['a stream', 'a waterfall', 'a spring on the hill', 'a river through the middle']) {
    const d = dream(words, 24); assert.ok(d.got.length); assert.equal(d.isle.earth?.springs.length, 1); assert.ok(readIsle(d.isle));
    if (!words.includes('spring')) assert.ok(d.isle.earth!.dig.length);
  }
});
test('landing land stays fixed, digging never raises the existing deep bed, and twenty-four inverse strokes restore it', () => {
  const e = new EarthField(plainIsle(41)), before = e.delta.slice(), strokes: { cells: [number, number][] }[] = [];
  for (let i = 0; i < 24; i++) { const p = e.paw('dig', -8 + i % 3, -5 + i % 5, 2); strokes.push({ cells: p.cells.map(([cell]) => [cell, e.delta[cell]!]) }); e.apply(p); }
  for (const p of strokes.reverse()) e.apply(p); assert.deepEqual(e.delta, before);
  const protectedCell = e.protected.findIndex(v => v === 1), p = e.point(protectedCell); assert.deepEqual(e.paw('pile', p[0], p[1], 3).cells, []);
  const deep = e.base.findIndex((y, i) => y < -4 && !e.protected[i]), at = e.point(deep), y = e.bed[deep]!; e.apply(e.paw('dig', at[0], at[1], 2)); assert.ok(e.bed[deep]! <= y + 0.005);
});
test('paws can stop springs, pull logs, pile and soften a sharp edge', () => {
  const e = new EarthField(plainIsle(41)), cell = e.cell(-8, -5), [x, z] = e.point(cell);
  e.apply(e.paw('spring', x, z, 2)); assert.equal(e.earth.springs.length, 1);
  e.apply(e.paw('spring', x, z, 2)); assert.equal(e.earth.springs.length, 0);
  e.apply(e.paw('log', x, z, 2)); assert.equal(e.earth.dams.length, 1);
  e.apply(e.paw('pull', x, z, 2)); assert.equal(e.earth.dams.length, 0);
  const was = e.bed[cell]!; e.apply(e.paw('pile', x, z, 2)); assert.ok(e.bed[cell]! > was);
  e.apply({ cells: [[cell, -100], [cell + 1, 100]] }); const gap = Math.abs(e.bed[cell + 1]! - e.bed[cell]!);
  e.apply(e.paw('smooth', x, z, 2)); assert.ok(Math.abs(e.bed[cell + 1]! - e.bed[cell]!) < gap);
});
