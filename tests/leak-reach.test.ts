// Every place on the dam where a hole can open, tried with the real body on the real dam: walk up to it, sit in it, get off again, be seen, be shot.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HOLES, inFront, PLUG, shotFrom, SPARE } from '../shared/leak.ts';
import { DAM, damPoint, groundHeight, inTown, STAIR, stairPoint } from '../shared/plan.ts';
import type { P3 } from '../shared/plan.ts';
import { inPond, POND } from '../shared/pond.ts';
import { Walk } from '../src/engine/walk.ts';
import { Me } from '../src/play/me.ts';
import type { Ground } from '../src/play/me.ts';

/** The dam is built with a brush in its paw. For its floors and walls a blank canvas will do. */
const blank: unknown = new Proxy(function () { /* nothing to draw on */ }, { get: (_t, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'data' ? new Uint8ClampedArray(1 << 20) : blank), apply: () => blank, set: () => true });
(globalThis as unknown as { document: unknown }).document = { createElement: () => ({ width: 0, height: 0, getContext: () => blank }) };
const { buildDam } = await import('../src/town/dam.ts'), { buildFlume } = await import('../src/town/flume.ts');
const dam = buildDam(), flume = buildFlume(), walk = new Walk(groundHeight);
walk.add(dam.decks, dam.solids); walk.add(flume.decks, flume.solids);
const ground: Ground = { walk, gravity: 1, inside: inTown, water: (x, z) => (inPond(x, z, -0.05) ? POND.water : null) };
const beaver = () => { const quiet = () => undefined; return new Me({ splash: quiet, land: quiet, slap: quiet, hop: quiet, launch: quiet }); };
const STEP = 1 / 60;
/** On foot, through these points one after the other. Returns how far from the last one it ended. */
function go(me: Me, way: readonly P3[]): number {
  for (const [x, , z] of way) for (let t = 0; t < 14; t += STEP) { const dx = x - me.at.x, dz = z - me.at.z; if (Math.hypot(dx, dz) < 0.35) break; me.step(STEP, { x: 0, y: 1 }, Math.atan2(dx, dz), ground); }
  const end = way.at(-1)!;
  return Math.hypot(me.at.x - end[0], me.at.y - end[1], me.at.z - end[2]);
}
/** The way there from the path round the square. */
function wayTo(at: P3): { from: P3; way: P3[] } {
  const a = Math.atan2(at[0] - DAM.x, DAM.z - at[2]), r = Math.hypot(at[0] - DAM.x, at[2] - DAM.z), climb = (to: number) => Array.from({ length: 40 }, (_, i) => stairPoint((to * (i + 1)) / 40));
  if (at[1] < 1 && r > 30) { const from = damPoint(a, 31.5); return { from: [from[0], groundHeight(from[0], from[2]), from[2]], way: [at] }; }
  const foot = damPoint(1.36, 37);
  if (at[1] > 14) return { from: foot, way: [...climb(1), damPoint(0.39, 42.6, DAM.crest), ...Array.from({ length: 30 }, (_, i) => damPoint(0.39 + ((a - 0.39) * (i + 1)) / 30, 41.9, DAM.crest)), at] };
  if (at[1] > 1 || (r > 37.5 && a > 1)) return { from: foot, way: [...climb((STAIR.from - a) / (STAIR.from - STAIR.to)), at] };
  return { from: [at[0] - 2, groundHeight(at[0] - 2, at[2] + 6), at[2] + 6], way: [at] };
}

for (const p of HOLES) test(`hole ${p.id} can be walked to, sat in and left again`, () => {
  const { from, way } = wayTo(p.stand), me = beaver();
  me.place(...from, 0);
  assert.ok(go(me, way) < 0.8, `ended at ${me.at.toArray().map((v) => v.toFixed(1))}, not ${p.stand.map((v) => v.toFixed(1))}`);
  assert.ok(inFront([me.at.x, me.at.y, me.at.z], p), 'and that is where the water would hit it');
  // Room for a body: nothing solid where the seat is, and no floor above the feet.
  const [x, z] = walk.slide(p.seat[0], p.seat[2], p.seat[1] + 0.13, 0.2); assert.ok(Math.hypot(x - p.seat[0], z - p.seat[2]) < 0.35, `the wall is ${Math.hypot(x - p.seat[0], z - p.seat[2]).toFixed(2)} m into the seat`);
  assert.ok(walk.floor(p.seat[0], p.seat[2], p.seat[1] + 1).y <= p.seat[1] + 0.02, 'the feet hang free');
  // Off again, and still on its way anywhere.
  const f = p.pitch > 1 ? 0.9 : 0.45; me.place(p.seat[0] + Math.sin(p.yaw) * f, p.pitch > 1 ? p.stand[1] : p.seat[1], p.seat[2] + Math.cos(p.yaw) * f, p.yaw);
  for (let t = 0; t < 1; t += STEP) me.step(STEP, { x: 0, y: 0 }, 0, ground);
  assert.ok(Math.abs(me.at.y - p.stand[1]) < 1.1, `it drops to ${me.at.y.toFixed(1)}`); const was = me.at.clone(); go(me, [p.stand]); assert.ok(me.at.distanceTo(was) > 0.2 || was.distanceTo({ x: p.stand[0], y: p.stand[1], z: p.stand[2] } as never) < 0.6, 'it can walk');
});

test('each of them can be seen from somewhere on the square', () => {
  const eyes: P3[] = [[-2.6, 1.6, 12.4], [-9, 1.6, 7], [8, 1.6, 9], [0, 2.4, 8.6], [-14, 1.6, 10], [16, 1.6, 4], [-10, 1.6, -9], [9, 1.6, -9]];
  for (const p of HOLES) {
    const at: P3 = [p.seat[0], p.seat[1] + 0.8, p.seat[2]];
    const clear = eyes.some((e) => { for (let i = 1; i < 60; i++) { const t = i / 60, x = e[0] + (at[0] - e[0]) * t, y = e[1] + (at[1] - e[1]) * t, z = e[2] + (at[2] - e[2]) * t; if (Math.hypot(x - 2.2, z + 23) < 7.5 && y < 30) return false; if (y < groundHeight(x, z)) return false; const r = Math.hypot(x - DAM.x, z - DAM.z); if (r > DAM.inner && r < DAM.outer && y < DAM.crest) return false; } return true; });
    assert.ok(clear, `hole ${p.id}`);
  }
});

test('the body flies the arc the room knows, all the way into the pond', () => {
  for (const p of HOLES) {
    let fell = 0;
    const me = new Me({ splash: (_at, fall) => { fell = fall; }, land: () => assert.fail(`${p.id} lands on something`), slap() { /* no */ }, hop() { /* no */ }, launch() { /* no */ } });
    me.place(...p.stand, 0); me.shoot(shotFrom(p, 5));
    for (let t = 0; t < 4 && !me.inWater; t += STEP) me.step(STEP, { x: 0, y: 1 }, 0, ground);
    assert.ok(me.inWater && inPond(me.at.x, me.at.z), `${p.id} ends at ${me.at.toArray().map((v) => v.toFixed(1))}`); assert.ok(fell > 5);
  }
});

test('the plug and the spare logs stand where a beaver can get at them', () => {
  for (const at of [PLUG.stand, SPARE]) { const { from, way } = wayTo(at), me = beaver(); me.place(...from, 0); assert.ok(go(me, way) < 0.8); }
});
