import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Sailing } from '../src/game/sailing.ts';
import type { Game } from '../src/game/game.ts';
import { plainIsle } from '../shared/isle.ts';
import type { EarthPatch } from '../shared/earth.ts';
import type { ToRoom } from '../shared/protocol.ts';

test('a held paw sends every patch but keeps the browser save only on the clock and at rest', () => {
  const isle = plainIsle(41), queue: EarthPatch[] = [], sent: ToRoom[] = [];
  let saves = 0;
  const paws = { working: true, tick() {} };
  const game = { save: { islands: [{ id: 'island', isle }] }, keep() { saves++; }, link: { send: (m: ToRoom) => sent.push(m) } };
  const sailing = Object.assign(Object.create(Sailing.prototype), {
    game, where: 'island', isle, paws, earthQueue: queue, earthClock: 0, sinceKeep: 0,
  }) as Sailing;
  for (let i = 0; i < 25; i++) {
    queue.push({ cells: [[100, -i]] });
    sailing.tick(0.125);
    assert.equal(sent.length, i + 1);
    assert.equal(saves, i < 23 ? 0 : 1);
  }
  paws.working = false;
  sailing.tick(0.016);
  assert.equal(saves, 2);
  sailing.tick(0.016);
  assert.equal(saves, 2);
});

test('paced earth writes coalesce overlap and drain bounded patches before sailing away', async () => {
  const isle = plainIsle(41), sent: ToRoom[] = [], queue: EarthPatch[] = [
    { cells: [[100, 10], [101, 20]] }, { cells: [[100, 30]], springs: [{ cell: 100, rate: 1.6 }] },
    { cells: Array.from({ length: 256 }, (_, i) => [1000 + i, -25]) },
  ];
  let saves = 0;
  const game = { save: { islands: [{ id: 'island', isle }] }, keep() { saves++; }, link: { send: (m: ToRoom) => sent.push(m) } } as unknown as Game;
  const sailing = Object.assign(Object.create(Sailing.prototype), { game, where: 'island', isle, earthQueue: queue, paws: { close() {} } }) as { drainEarth(): Promise<void> };
  await sailing.drainEarth();
  assert.equal(saves, 1);
  assert.equal(queue.length, 0); assert.equal(sent.length, 2);
  assert.equal(sent[0]!.t, 'isle-earth');
  if (sent[0]!.t === 'isle-earth') { assert.deepEqual(sent[0]!.patch.cells, [[100, 30], [101, 20]]); assert.equal(sent[0]!.patch.springs?.length, 1); }
  for (const m of sent) { assert.equal(m.t, 'isle-earth'); assert.ok(!('isle' in m)); if (m.t === 'isle-earth') assert.ok(m.patch.cells.length <= 256); }
});
