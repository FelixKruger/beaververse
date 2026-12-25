import assert from 'node:assert/strict';
import test from 'node:test';
import { doubled, dyed, DYES, fitted, movedBy, pieceAt, sizedBy, without } from '../shared/hand.ts';
import { tooBig } from '../shared/small.ts';
import { readThing } from '../shared/thing.ts';
import type { Thing } from '../shared/thing.ts';

const made = readThing({ v: 1, kind: 'thing', name: 'Two and a hat', parts: [
  { s: 'ball', p: [0, 0.4, 0], z: [0.6, 0.6, 0.6], c: '#c0452f' }, { s: 'ball', p: [0.4, 0.4, 0], z: [0.4, 0.4, 0.4], c: '#c0452f' },
  { s: 'rod', p: [0, 1.0, 0], z: [0.1, 0.8, 0.1], r: [0, 0, 90], c: '#3f6fa6' },
], habits: [] }), t = (made as { thing: Thing }).thing;

test('a finger finds the piece in front, and nothing beside it', () => {
  assert.equal(pieceAt(t, [0, 0.4, 5], [0, 0, -1]), 0);
  assert.equal(pieceAt(t, [0.55, 0.4, 5], [0, 0, -1]), 1);
  assert.equal(pieceAt(t, [3, 3, 5], [0, 0, -1]), null);
  assert.equal(pieceAt(t, [0, 0.4, 5], [0, 0, 1]), null, 'not what lies behind you');
});
test('a piece that is turned is found where it really is', () => {
  assert.equal(pieceAt(t, [0.35, 1.0, 5], [0, 0, -1]), 2, 'the rod lies on its side');
  assert.equal(pieceAt(t, [0, 1.35, 5], [0, 0, -1]), null, 'and does not stand up any more');
});
test('colour goes to everything that is one body, and to nothing else', () => {
  const q = dyed(t, 0, DYES[5])!;
  assert.deepEqual(q.parts.map((p) => p.c), [DYES[5], DYES[5], '#3f6fa6'].map((c, i) => (i < 2 ? DYES[5] : '#3f6fa6')));
  assert.equal(dyed(t, 9, DYES[0]), null); assert.equal(dyed(t, 0, 'red'), null);
});
test('bigger, moved, copied, taken away, and never outside what a thing may be', () => {
  assert.ok(sizedBy(t, 0, 1.18)!.parts[0]!.z[0] > 0.7); assert.equal(sizedBy(t, 0, 1.18)!.parts[1]!.z[0], 0.4);
  assert.deepEqual(movedBy(t, 1, [0.1, -9, 0])!.parts[1]!.p, [0.5, 0.02, 0], 'not under the ground');
  assert.equal(doubled(t, 2)!.parts.length, 4); assert.equal(without(t, 2)!.parts.length, 2);
  let many: Thing | null = t; for (let i = 0; i < 60 && many; i++) { const more: Thing | null = doubled(many, 0); if (!more) break; many = more; } assert.equal(many!.parts.length, 40);
  assert.equal(without({ ...t, parts: [t.parts[0]!] }, 0), null, 'something has to be left');
});

test('what was dragged too far out still fits in the end', () => {
  const wide = movedBy(t, 1, [1.4, 0, 0])!; assert.ok(tooBig(wide, 'road-1'));
  const fits = fitted(wide, (q) => tooBig(q, 'road-1')); assert.equal(tooBig(fits, 'road-1'), null); assert.equal(fits.parts.length, wide.parts.length);
  assert.equal(fitted(t, (q) => tooBig(q, 'road-1')), t, 'and what fits is left alone');
});
