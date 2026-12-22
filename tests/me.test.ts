import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Walk } from '../src/engine/walk.ts';
import { Me } from '../src/play/me.ts';
import type { Ground, MeEvents } from '../src/play/me.ts';
import { groundHeight, inTown, RIDE_SPLASH } from '../shared/plan.ts';
import { inPond, POND, stumpAt, throwHeight } from '../shared/pond.ts';
import type { P3 } from '../shared/plan.ts';

const STEP = 1 / 60;

function world(): { ground: Ground; walk: Walk } {
  const walk = new Walk(groundHeight), rim: P3[] = [];
  for (let i = 0; i <= 48; i++) { const a = (i / 48) * Math.PI * 2; rim.push([Math.sin(a) * (POND.b + 0.45), POND.rim, Math.cos(a) * (POND.a + 0.45)]); }
  walk.add([{ kind: 'ribbon', points: rim, width: 0.8 }, ...(['A', 'B'] as const).map((s) => ({ kind: 'disc' as const, x: stumpAt(s)[0], z: stumpAt(s)[1], y: 0.95, r: 0.6 }))]);
  return { walk, ground: { walk, gravity: 1, inside: inTown, water: (x, z) => (inPond(x, z, -0.05) ? POND.water : null) } };
}
function beaver(on: Partial<MeEvents> = {}): Me {
  const quiet = () => undefined;
  return new Me({ splash: quiet, land: quiet, slap: quiet, hop: quiet, launch: quiet, ...on });
}
const run = (me: Me, ground: Ground, seconds: number, axis = { x: 0, y: 0 }, cam = Math.PI, until?: () => boolean) => { for (let t = 0; t < seconds; t += STEP) { me.step(STEP, axis, cam, ground); if (until?.()) return t; } return seconds; };

test('the ride drops you beside the near stump', () => {
  const { ground } = world();
  let hit: { x: number; z: number; fall: number } | null = null;
  const me = beaver({ splash: (at, fall) => { hit ??= { x: at.x, z: at.z, fall }; } });
  me.startRide();
  const t = run(me, ground, 30, undefined, undefined, () => hit !== null);
  assert.ok(hit, 'never reached the water');
  const { x, z, fall } = hit as { x: number; z: number; fall: number };
  assert.ok(Math.hypot(x - RIDE_SPLASH[0], z - RIDE_SPLASH[2]) < 0.6, `landed at ${x.toFixed(2)}, ${z.toFixed(2)}`);
  assert.ok(fall > 5, `only fell ${fall.toFixed(1)} m`);
  assert.ok(t > 13 && t < 19, `took ${t.toFixed(1)} s`);
});

test('after the splash it finds its own way onto the stump', () => {
  const { ground } = world(), me = beaver();
  me.startRide();
  run(me, ground, 30, undefined, undefined, () => me.inWater);
  me.climbOnto('A');
  const t = run(me, ground, 8, undefined, undefined, () => me.stump === 'A' && !me.inWater && me.speed < 0.3);
  assert.equal(me.stump, 'A', `ended at ${me.at.x.toFixed(2)}, ${me.at.y.toFixed(2)}, ${me.at.z.toFixed(2)} ${me.mode}`);
  assert.ok(t < 5, `took ${t.toFixed(1)} s`);
});

test('a throw goes as high as the law says and comes back down near the stump', () => {
  const { ground } = world();
  for (const q of [0.4, 1, 1.6]) {
    const me = beaver();
    me.place(0, 0.95, 7, Math.PI);
    const want = throwHeight(q);
    me.thrown(want);
    let top = 0;
    run(me, ground, 6, undefined, undefined, () => { top = Math.max(top, me.at.y); return !me.inAir; });
    assert.ok(Math.abs(top - 0.95 - want) < 0.15, `q ${q}: rose ${(top - 0.95).toFixed(2)}, wanted ${want.toFixed(2)}`);
    assert.ok(Math.hypot(me.at.x, me.at.z - 7) < 2.2, 'drifted off');
  }
});

test('you can swim to the edge and climb out, then hop back over the rim', () => {
  const { ground } = world(), me = beaver();
  me.place(0, 0.1, 0, Math.PI / 2);
  run(me, ground, 0.5);
  assert.ok(me.inWater, 'should float');
  const east = { x: 1, y: 0 };
  run(me, ground, 6, east, Math.PI, () => me.at.x > POND.b + 1.4);
  assert.ok(me.at.x > POND.b + 1, `stuck in the pond at x ${me.at.x.toFixed(2)} y ${me.at.y.toFixed(2)} ${me.mode}`);
  run(me, ground, 1);
  assert.ok(me.at.y < 0.3, `standing on air at ${me.at.y.toFixed(2)}`);
  const west = { x: -1, y: 0 };
  run(me, ground, 1.2, west);
  assert.ok(me.at.x > POND.b, 'walked through the rim');
  me.press(); me.release();
  run(me, ground, 1.4, west);
  assert.ok(me.at.x < POND.b + 0.8, `could not hop the rim, x ${me.at.x.toFixed(2)} y ${me.at.y.toFixed(2)}`);
});

test('holding the button slaps, tapping hops, and a carried log does neither', () => {
  const { ground } = world(), said: string[] = [];
  const me = beaver({ slap: (h) => said.push(`slap ${h.toFixed(1)}`), hop: () => said.push('hop') });
  me.place(-2, 0, 14, 0);
  me.press(); run(me, ground, 0.05); me.release(); run(me, ground, 1.5);
  me.press(); run(me, ground, 0.8); assert.equal(me.mode, 'rear'); me.release(); run(me, ground, 1);
  me.carrying = true; me.press(); run(me, ground, 0.05); me.release();
  assert.deepEqual(said, ['hop', 'slap 0.8']);
});
