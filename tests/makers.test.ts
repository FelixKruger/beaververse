import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { madeFiles } from '../server/made-files.ts';
import { groundHeight, onRoad, SPOTS, STUMP, stumps } from '../shared/plan.ts';
import { ago } from '../src/game/ago.ts';

test('every thing in the folder gets a place on the road, with its maker', () => {
  const all = madeFiles();
  assert.ok(all.length >= 5);
  for (const m of all) { assert.match(m.file, /^[a-z0-9-]+$/); assert.ok(m.by); }
});

test('what cannot be read stays out, and a name is only a name', () => {
  const dir = mkdtempSync(join(tmpdir(), 'made-')), good = { v: 1, kind: 'thing', name: 'A stool', parts: [{ s: 'rod', p: [0, 0.3, 0], z: [0.4, 0.6, 0.4], c: '#b57a42', m: 'wood' }], habits: [], by: '<b>Mira</b> \u202e(and her AI)' };
  writeFileSync(join(dir, 'a-stool.json'), JSON.stringify(good)); writeFileSync(join(dir, 'broken.json'), JSON.stringify({ v: 1, parts: 'none' })); writeFileSync(join(dir, 'notes.md'), 'no');
  const all = madeFiles(dir);
  assert.deepEqual(all.map((m) => m.file), ['a-stool']);
  assert.equal(all[0]!.by, 'bMirab (and her AI)');
});

test('how long ago is said the way one says it', () => {
  const now = 1e12, h = 3_600_000;
  assert.equal(ago(now - 1000, now), 'just now'); assert.equal(ago(now - h, now), 'an hour ago'); assert.equal(ago(now - 26 * h, now), 'yesterday'); assert.equal(ago(now - 21 * 24 * h, now), '3 weeks ago');
});

test('the stumps for people are places like any other, dry and apart', () => {
  const road = SPOTS.filter((s) => onRoad(s.id));
  assert.equal(road.length, STUMP.people);
  assert.equal(new Set(road.map((s) => s.id)).size, road.length);
  for (const s of road) { assert.ok(Math.abs(s.at[1] - groundHeight(s.at[0], s.at[2]) - STUMP.tall) < 0.02); for (const q of road) assert.ok(q === s || Math.hypot(q.at[0] - s.at[0], q.at[2] - s.at[2]) > 4); }
  assert.ok([...stumps()].filter((s) => s.left).length >= 12);
});
