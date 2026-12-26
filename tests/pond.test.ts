import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BIG_WET, CROSS, PondSim, SLOTS, facing, other, rippleBeat, slotAt, slotBeat, stumpAt } from '../shared/pond.ts';
import type { Arrival, Stump } from '../shared/pond.ts';

const slap = (sim: PondSim, stump: Stump, beat: number, hold = 0.9, off = 0, by = 'ana') => sim.slap({ by, stump, beat, hold, off });
/** Steps like a server does, a little late and never on the dot. */
function run(sim: PondSim, from: number, to: number, each?: (a: Arrival) => void): Arrival[] {
  const all: Arrival[] = [];
  for (let b = from; b <= to; b += 0.083) for (const a of sim.step(b)) { all.push(a); each?.(a); }
  return all;
}

test('a slap at one stump lands under the other exactly 8 beats later', () => {
  for (const from of ['A', 'B'] as const) {
    const sim = new PondSim(), wave = slap(sim, from, 100)!, [first, second] = run(sim, 100, 120);
    assert.equal(CROSS, 8);
    assert.equal(wave.at, 100);
    assert.equal(first!.stump, other(from));
    assert.equal(first!.next!.at, 108);
    assert.equal(second!.stump, from);
    assert.equal(second!.wave.at + CROSS, 116);
  }
});

test('every path off the rim is the same length, so the whole ring arrives at once', () => {
  const [ax, az] = stumpAt('A'), [bx, bz] = stumpAt('B');
  for (let slot = 0; slot < SLOTS; slot++) {
    const { x, z } = slotAt(slot), there = Math.hypot(x - ax, z - az), back = Math.hypot(x - bx, z - bz);
    assert.ok(Math.abs(there + back - 16) < 1e-9);
    assert.ok(Math.abs(there / 2 - slotBeat(slot, 'A')) < 1e-9, `slot ${slot} is not on a beat`);
    assert.equal(slotBeat(slot, 'A') + slotBeat(slot, 'B'), 8);
    assert.equal(slotBeat(slot, 'A'), slotBeat(facing(slot), 'A'), 'a pair sounds together');
    assert.ok(rippleBeat({ x: 0, z: 0 }, slot)! > 0);
  }
});

/** Two people trading one wave. Returns the arrival that drenched everyone, if it came. */
function rally(logs: number, hold: number, off: number, late: number): Arrival | null {
  const sim = new PondSim();
  let wet: Arrival | null = null, stump: Stump = 'A', beat = 0;
  sim.logs = logs;
  slap(sim, stump, beat, hold, off);
  for (let i = 0; i < 40 && !wet; i++) {
    beat += CROSS; stump = other(stump);
    const arriving = sim.waves[0]!;
    // Once it is this big, stand back and let it land.
    if (arriving.q < BIG_WET) slap(sim, stump, beat + late, hold, off);
    for (const a of run(sim, beat - 0.5, beat + 0.6)) if (a.result === 'big-wet') wet = a;
  }
  return wet;
}

test('a perfect rally on a full rim brings the Big Wet', () => {
  const wet = rally(SLOTS, 0.9, 0, 0);
  assert.ok(wet);
  assert.equal(wet.height, 11.5);
  assert.equal(wet.next, null, 'then the pond holds its breath');
  assert.equal(wet.wave.rally, 2, 'two perfect returns');
});
test('a good rally is enough on a full rim, and not on a gappy one', () => {
  const good = [0.6, 0.1, 0.12] as const;
  assert.equal(rally(4, ...good), null);
  assert.ok(rally(SLOTS, ...good), 'every log people add makes everybody fly higher');
});

test('an answer counts only within half a beat, and the closest one wins', () => {
  const sim = new PondSim();
  slap(sim, 'A', 0);
  assert.equal(slap(sim, 'B', 7.3, 0.9, 0, 'early'), null);
  assert.equal(run(sim, 0, 9)[0]!.result, 'thrown');
  const again = new PondSim();
  slap(again, 'A', 0);
  slap(again, 'B', 8.4, 0.9, 0, 'late'); slap(again, 'B', 7.9, 0.9, 0, 'close');
  const [a] = run(again, 8, 9);
  assert.equal(a!.result, 'returned');
  assert.deepEqual(a!.next!.by, ['ana', 'close']);
  assert.equal(a!.next!.at, 8, 'the return leaves on the beat, however sloppy the slap');
});
test('left alone, a wave comes back smaller each time and dies', () => {
  const sim = new PondSim();
  slap(sim, 'A', 0);
  const all = run(sim, 0, 200);
  assert.ok(all.length >= 3 && all.length <= 7, `${all.length} crossings`);
  for (let i = 1; i < all.length; i++) assert.ok(all[i]!.wave.q < all[i - 1]!.wave.q);
  assert.equal(sim.waves.length, 0);
});
test('held too long, you topple over and slap with your belly', () => {
  const sim = new PondSim();
  assert.equal(slap(sim, 'A', 0, 3)!.q, 0.4);
});
