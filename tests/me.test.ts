import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Walk } from '../src/engine/walk.ts';
import { Me } from '../src/play/me.ts';
import type { Ground, MeEvents } from '../src/play/me.ts';
import { BOOM, groundHeight, inTown, RIDE_SPLASH } from '../shared/plan.ts';
import { MUSHROOMS } from '../shared/flop.ts';
import { Eye } from '../src/play/eye.ts';
import { PerspectiveCamera, Vector3 } from 'three';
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
  me.jump(); run(me, ground, 0.15, west); me.jumpRelease();
  run(me, ground, 1.4, west);
  assert.ok(me.at.x < POND.b + 0.8, `could not hop the rim, x ${me.at.x.toFixed(2)} y ${me.at.y.toFixed(2)}`);
});

test('Space jumps and F slaps, even a short tail press', () => {
  const {ground} = world(), said: string[] = [];
  const me = beaver({slap: h => said.push(`slap ${h.toFixed(1)}`), hop:()=>said.push('hop')});
  me.place(-2,0,14,0);
  me.jump(); run(me,ground,0.05); me.jumpRelease(); run(me,ground,1.5);
  me.press(); run(me,ground,0.05); me.release(); run(me,ground,1);
  me.press(); run(me,ground,0.8); assert.equal(me.mode,'rear'); me.release(); run(me,ground,1);
  me.carrying=true; me.press(); run(me,ground,0.1); me.release(); me.jump();
  assert.deepEqual(said,['hop','slap 0.1','slap 0.8','hop']);
  assert.equal(me.vel.y,4);
});

test('a held jump goes higher than a tap', () => {
 const {ground}=world();
 const height=(hold:number)=>{const me=beaver();me.place(-2,0,14,0);me.jump();run(me,ground,hold);me.jumpRelease();let top=0;run(me,ground,1,undefined,undefined,()=>{top=Math.max(top,me.at.y);return false;});return top;};
 assert.ok(height(0.2)>height(0.02)+0.5);
});

test('jump buffers a landing for 120 ms and forgives an edge for 100 ms', () => {
 const floor=new Walk(()=>0), ground:Ground={walk:floor,gravity:1,inside:()=>true,water:()=>null};
 const me=beaver(); me.place(0,0,0,0);me.thrown(0.4);run(me,ground,1,undefined,undefined,()=>me.vel.y<0&&me.at.y<0.15);me.jump();run(me,ground,0.1);
 assert.ok(me.vel.y>0,'buffered press should jump on landing');
 const ledge=new Walk((x)=>x>0?-5:0), edge={...ground,walk:ledge};
 const late=beaver();late.place(0.1,0,0,0);run(late,edge,0.06);late.jump();assert.ok(late.vel.y>0,'edge grace');
 const missed=beaver();missed.place(0.1,0,0,0);run(missed,edge,0.15);missed.jump();assert.ok(missed.vel.y<0,'grace expires');
});

test('tail charge on a stump and in water stays unchanged; Space leaps from water', () => {
 const {ground}=world(), holds:number[]=[]; const me=beaver({slap:h=>holds.push(h)});
 me.place(0,0.95,7,Math.PI);me.press();run(me,ground,0.9);me.release();assert.ok(Math.abs(holds[0]!-0.9)<0.03);assert.equal(me.stump,'A');
 me.place(0,0.1,0,0);run(me,ground,0.5);assert.ok(me.inWater);me.press();run(me,ground,0.6);me.release();assert.ok(Math.abs(holds[1]!-0.6)<0.03);
 me.jump();run(me,ground,0.15);assert.ok(me.inAir);assert.ok(me.at.y>POND.water);
});

test('a buffered jump expires before a late landing and F in the air flops without a tail wave',()=>{
 const {ground}=world();let slapped=0;
 const me=beaver({slap:()=>slapped++});me.place(-2,0,14,0);me.thrown(3);me.jump();me.press();me.release();run(me,ground,0.05);assert.equal(me.mode,'flop');assert.equal(slapped,0);run(me,ground,3);assert.equal(me.inAir,false);assert.equal(me.vel.y,0);
});

test('bouncing up the mushrooms is never a dive, and going over the end of the board always is', () => {
  const { ground, walk } = world();
  walk.add(MUSHROOMS.map((m) => ({ kind: 'disc' as const, x: m.at[0], y: m.at[1], z: m.at[2], r: m.r })));
  walk.add([{ kind: 'ribbon', points: [[...MUSHROOMS.at(-1)!.at], [...BOOM.from]], width: 2 }, { kind: 'ribbon', points: [[...BOOM.from], [...BOOM.to]], width: BOOM.width + 0.2 }]);
  const springs: Ground = { ...ground, springs: true };
  for (const i of [11, 12, 13, 14]) {
    const me = beaver(), [x, y, z] = MUSHROOMS[i]!.at;
    me.place(x, y, z, 0); me.jump();
    // Drifting out towards the pond while high up used to take the steering away.
    let dived = false; run(me, springs, 1.6, { x: 0, y: 1 }, 0, () => { dived ||= me.diving; return dived; });
    assert.ok(!dived, `mushroom ${i}`);
  }
  const me = beaver(); me.place(BOOM.to[0], BOOM.to[1], BOOM.to[2] - 2.5, 0);
  me.jump(); run(me, springs, 0.3); assert.ok(!me.diving, 'a hop on the board is only a hop');
  run(me, springs, 2); assert.ok(!me.inAir);
  run(me, springs, 4, { x: 0, y: 1 }, 0, () => me.diving);
  assert.ok(me.diving, 'over the end');
});

test('forward is always where the screen looks, also while the game frames the picture', () => {
  const eye = new Eye(new PerspectiveCamera()), body = new Vector3(0, 0, 0);
  eye.yaw = 1.2; eye.cut();
  eye.update(1 / 60, { at: new Vector3(5, 3, 0), to: new Vector3(0, 1, 0), hold: 9 }, 0);
  assert.ok(Math.abs(eye.heading + Math.PI / 2) < 0.01, String(eye.heading));
  eye.update(1 / 60, eye.follow(body, new Walk(() => 0)), 0);
  assert.equal(eye.heading, 1.2, 'and the player’s own view is theirs at once');
});
