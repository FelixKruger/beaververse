import assert from 'node:assert/strict';
import test from 'node:test';
import { inPalm, outOfPalm, PADS, PALM, paceIn, palmFloor, palmTop } from '../shared/palm.ts';
import { NestRoom } from '../shared/nest-room.ts';
import { LANDING, SCALE, asGiant, asSmall } from '../shared/nest.ts';
import type { ToYou } from '../shared/protocol.ts';
import type { P3 } from '../shared/plan.ts';

const room = () => { const said: ToYou[] = []; return { said, nest: new NestRoom((m) => { said.push(m); }) }; };
const who = (id: string, at: P3) => ({ id, at, mode: 'stand' as const });
const jumped = (nest: NestRoom, id: string, now: number) => nest.shortcut(id, now, LANDING, 'lean', [0, 160, 200], 'flail');

test('small and big are the same place', () => {
  for (const p of [[0, 0, 310], [120, 40, 88], [-300, 7, 600]] as P3[]) asGiant(asSmall(p)).forEach((v, i) => assert.ok(Math.abs(v - p[i]!) < 1e-6));
  assert.equal(SCALE, 400);
});

test('the palm is a bowl: whoever is in it is lower than its edge all round', () => {
  for (let a = 0; a < 6.3; a += 0.1) assert.ok(palmTop(Math.sin(a) * 15, Math.cos(a) * 15) > palmTop(Math.sin(a) * 1, Math.cos(a) * 1) + 0.8);
  for (const p of PADS) assert.ok(palmTop(p.x, p.z) > PALM.bowl - Math.sqrt(PALM.bowl ** 2 - p.x ** 2 - p.z ** 2) + 1);
});

test('there and back again, whichever way the paw is turned', () => {
  for (const yaw of [0, 1, -2.4]) { const p = { x: 12, y: 40, z: 200, yaw }, [x, z] = outOfPalm(p, 3, -7), [u, v] = inPalm(p, x, z); assert.ok(Math.abs(u - 3) < 1e-9 && Math.abs(v + 7) < 1e-9); }
  assert.equal(palmFloor({ x: 0, y: 40, z: 200, yaw: 0 }, 17, 200), null);
  assert.ok(palmFloor({ x: 0, y: 40, z: 200, yaw: 0 }, 3, 201)! >= 40);
});

test('it goes nowhere while you stand in the middle', () => { assert.equal(paceIn(0), 0); assert.equal(paceIn(1.4), 0); assert.ok(paceIn(9) > 15); });

test('only somebody who has jumped in is held by a paw of their own', () => {
  const { nest, said } = room(), at: P3 = [10, 60, 200], palm = { t: 'palm', x: 10, y: 58, z: 200, yaw: 0 };
  nest.palm(who('a', at), palm, 1000);
  assert.equal(nest.holds(at), false); assert.equal(said.length, 0);
  assert.ok(jumped(nest, 'a', 1000));
  nest.palm(who('a', at), palm, 2000);
  assert.equal(nest.holds(at), true); assert.equal(said.length, 1);
});

test('a paw stays near whoever it holds, close to the ground, and ends', () => {
  const { nest } = room(), at: P3 = [10, 60, 200];
  jumped(nest, 'a', 0);
  nest.palm(who('a', at), { x: 200, y: 58, z: 200, yaw: 0 }, 10); assert.equal(nest.holds([200, 60, 200]), false);
  nest.palm(who('a', at), { x: 10, y: 250, z: 200, yaw: 0 }, 10); assert.equal(nest.holds([10, 252, 200]), false);
  nest.palm(who('a', at), { x: 'here', y: NaN, z: 200, yaw: 0 }, 10); assert.equal(nest.holds(at), false);
  nest.palm(who('a', at), { x: 10, y: 58, z: 200, yaw: 0 }, 10); assert.equal(nest.holds(at), true);
  assert.equal(nest.holds([60, 60, 200]), false);
  nest.palm(who('a', at), {}, 20); assert.equal(nest.holds(at), false);
  nest.palm(who('a', at), { x: 10, y: 58, z: 200, yaw: 0 }, 21 * 60_000); assert.equal(nest.holds(at), false);
});

test('whoever leaves takes the paw along', () => {
  const { nest, said } = room(), at: P3 = [10, 60, 200];
  jumped(nest, 'a', 0); nest.palm(who('a', at), { x: 10, y: 58, z: 200, yaw: 0 }, 10); nest.forget('a');
  assert.equal(nest.holds(at), false); assert.deepEqual(said.at(-1), { t: 'palm', id: 'a' });
});

test('a paw held out from the nest carries, and is gone with whoever held it out', () => {
  const { nest, said } = room(), giant = who('g', LANDING), small: P3 = [12, 45, 205];
  nest.reach(giant, { x: 10, z: 200, press: 0, puff: 0, lean: 0.5, y: 44 }, 5000);
  assert.equal(nest.holds(small), true); assert.equal((said.at(-1) as { y?: number }).y, 44);
  nest.reach(giant, { x: 10, z: 200, press: 0, puff: 0, lean: 0.5 }, 10000); assert.equal(nest.holds(small), false, 'turned over again');
  nest.reach(giant, { x: 10, z: 200, press: 0, puff: 0, lean: 0.5, y: 250 }, 15000); assert.equal(nest.holds([10, 252, 200]), false, 'nobody has an arm that long');
  nest.reach(giant, { x: 10, z: 200, press: 0, puff: 0, lean: 0.5, y: Infinity }, 20000); assert.equal(nest.holds(small), false);
  nest.reach(who('far', [0, 0, 100]), { x: 10, z: 200, press: 0, puff: 0, lean: 0.5, y: 44 }, 25000); assert.equal(nest.holds(small), false, 'only from the nest');
  nest.reach(giant, { x: 10, z: 200, press: 0, puff: 0, lean: 0.5, y: 44 }, 30000); nest.leave('g'); assert.equal(nest.holds(small), false);
});
