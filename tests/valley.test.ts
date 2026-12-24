// Real feet in the real valley, without a browser: every road both ways, every cliff from every side, slides, leaves, slings, water and clouds.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Me } from '../src/play/me.ts';
import type { Ground, MeEvents } from '../src/play/me.ts';
import { FOLK_DECKS, FOLK_SOLIDS } from '../shared/folk-map.ts';
import { FAR_PLACES, LOTS } from '../shared/far-places.ts';
import { CLOUDS, driftHome, nearestRoad } from '../shared/rescue.ts';
import { rng } from '../shared/noise.ts';
import { groundHeight, inTown, inWorld } from '../shared/plan.ts';
import { inPond, POND } from '../shared/pond.ts';
import { onThrow, slingNear, throwAt, throwSpeed, THROWS, WIND_UP } from '../shared/slings.ts';
import { slopeOf } from '../shared/slope.ts';
import { VALLEY, waterAt } from '../shared/valley.ts';
import { Walk } from '../shared/walk.ts';
import type { Deck, Solid } from '../shared/walk.ts';
import { currentAt, OLD_DAM, PEAK, RIVERS, roadAt, ROADS, STEPS, WORLD } from '../shared/wilds.ts';
import { COLUMNS, liftAt } from '../shared/wind.ts';

const STEP = 1 / 60, walk = new Walk(groundHeight), still = { x: 0, y: 0 }, on = { x: 0, y: 1 };
const valley: Ground = { walk, gravity: 1, inside: inWorld, water: waterAt, springs: true, out: VALLEY };
/** The same land on a day without wind. */
const calm: Ground = { ...valley, out: { ...VALLEY, lift: () => null } };
function beaver(more: Partial<MeEvents> = {}): Me { const quiet = () => undefined; return new Me({ splash: quiet, land: quiet, slap: quiet, hop: quiet, launch: quiet, ...more }); }
const put = (me: Me, x: number, z: number, yaw = 0) => me.place(x, groundHeight(x, z), z, yaw);
const to = (me: Me, x: number, z: number) => Math.atan2(x - me.at.x, z - me.at.z);
const where = (me: Me) => `${me.at.x.toFixed(1)}, ${me.at.y.toFixed(1)}, ${me.at.z.toFixed(1)} (${me.mode})`;

test('every road can be walked both ways, and is never slower than a stroll', () => {
  ROADS.forEach((road, n) => {
    for (const line of [road, [...road].reverse()]) {
      const me = beaver();
      put(me, line[0]![0], line[0]![1]);
      let next = 1, since = 0;
      while (next < line.length) {
        const [x, z] = line[next]!;
        if (Math.hypot(x - me.at.x, z - me.at.z) < 1.3) { next++; since = 0; continue; }
        me.step(STEP, on, to(me, x, z), valley); since += STEP;
        assert.ok(since < 9, `road ${n}${line === road ? '' : ' back'}: stuck at ${where(me)} on the way to ${x.toFixed(0)}, ${z.toFixed(0)}`);
        assert.ok(!['slip', 'slide', 'flail'].includes(me.mode), `road ${n}: ${me.mode} at ${where(me)}`);
      }
    }
  });
});

/** Everything a stubborn player tries: walking, hopping, slapping, weaving. Returns the highest point reached. */
function storm(from: readonly [number, number], goal: readonly [number, number], seconds: number, way: number): { top: number; at: string } {
  const me = beaver();
  put(me, from[0], from[1]);
  let top = -Infinity, at = '';
  for (let i = 0; i < seconds * 60; i++) {
    if (way > 0 && i % (22 + way * 9) === 3) me.jump();
    if (way > 0 && i % (22 + way * 9) === 15) me.jumpRelease();
    if (way === 2 && i % 50 === 0) me.press();
    if (way === 2 && i % 50 === 20) me.release();
    me.step(STEP, on, to(me, ...goal) + (way === 3 ? Math.sin(i / 60) * 1.35 : 0), calm);
    if (me.at.y > top) { top = me.at.y; at = where(me); }
  }
  return { top, at };
}

test('no pillar can be climbed from any side, however stubborn the beaver', () => {
  for (const [px, pz, r, top] of STEPS) for (let k = 0; k < 12; k++) {
    const a = (k / 12) * Math.PI * 2, x = px + Math.sin(a) * (r + 13), z = pz + Math.cos(a) * (r + 13), y = groundHeight(x, z);
    if (!inWorld(x, z) || y > top - 8) continue;
    for (const way of [0, 1, 2, 3]) {
      const best = storm([x, z], [px, pz], 9, way);
      assert.ok(best.top < top - 1.5, `the ${top} m pillar was climbed: ${best.at}`);
    }
  }
});

test('the walls of the valley stay walls, and so does the edge of the world', () => {
  for (const side of [-1, 1]) for (let z = 130; z < 640; z += 34) {
    // From the last ground that is still a slope, straight out.
    let x = 230; while (x < 318 && slopeOf(groundHeight, side * x, z).s < 0.7) x += 2;
    const from = side * (x - 4), rim = groundHeight(side * 336, z);
    if (rim - groundHeight(from, z) < 24) continue;
    for (const way of [0, 1, 3]) { const best = storm([from, z], [side * 360, z], 14, way); assert.ok(best.top < rim - 6, `over the wall at z ${z}: ${best.at}, rim ${rim.toFixed(0)}`); assert.ok(Math.abs(Number(best.at.split(',')[0])) < 323); }
  }
});

test('Whitetooth is climbed by its road, not by running at it', () => {
  let best = { top: 0, at: '' };
  for (let k = 0; k < 16; k++) {
    const a = (k / 16) * Math.PI * 2, x = PEAK.x + Math.sin(a) * 112, z = PEAK.z + Math.cos(a) * 112;
    if (!inWorld(x, z)) continue;
    for (const way of [0, 1]) { const got = storm([x, z], [PEAK.x, PEAK.z], 45, way); if (got.top > best.top) best = got; }
  }
  assert.ok(best.top < 104, `ran up to ${best.at}`);
});

test('a jump against a cliff ends at its foot, and nobody flies through rock', () => {
  const [px, pz, r, top] = STEPS[4]!, me = beaver();
  // Thrown hard at the side of the highest pillar.
  me.place(px, 30, pz + r + 22, Math.PI); me.jump();
  me.vel.set(0, 2, -30);
  for (let i = 0; i < 60 * 6; i++) { me.step(STEP, on, Math.PI, calm); assert.ok(me.at.y > groundHeight(me.at.x, me.at.z) - 0.6, `inside the hill at ${where(me)}`); assert.ok(me.at.y < 34, `carried up to ${where(me)}`); }
  assert.ok(me.at.y < top - 20);
});

test('town, islands and anything without a valley keep their old feet', () => {
  const plain: Ground = { walk, gravity: 1, inside: inWorld, water: waterAt, springs: true };
  for (const [x, z, yaw] of [[-2, 14, 0], [-20, 18, 1], [10, 30, 2], [-6, 40, 3], [3, 36, 4]] as const) {
    const a = beaver(), b = beaver();
    put(a, x, z, yaw); put(b, x, z, yaw);
    for (let i = 0; i < 260; i++) {
      for (const me of [a, b]) { if (i % 70 === 20) me.jump(); if (i % 70 === 34) me.jumpRelease(); if (i === 150) me.press(); if (i === 190) me.release(); }
      if (!inTown(b.at.x, b.at.z)) break;
      a.step(STEP, on, yaw, valley); b.step(STEP, on, yaw, plain);
      assert.deepEqual([a.at.toArray(), a.mode, a.yaw], [b.at.toArray(), b.mode, b.yaw]);
    }
  }
});

test('from the top of Whitetooth to its foot: about forty seconds on the belly, with no hands on the stick', () => {
  const road = [...ROADS[4]!].reverse(), said: string[] = [], me = beaver({ slide: (yes) => said.push(yes ? 'down' : 'up') });
  put(me, road[1]![0], road[1]![1], Math.atan2(road[2]![0] - road[1]![0], road[2]![1] - road[1]![1]));
  for (let i = 0; i < 200 && !me.sliding; i++) { me.step(STEP, on, to(me, road[3]![0], road[3]![1]), valley); if (me.slideReady) { me.press(); me.release(); } }
  assert.ok(me.sliding, 'never got down');
  let t = 0, fast = 0;
  while (me.sliding && t < 80) { me.step(STEP, still, me.yaw, valley); t += STEP; fast = Math.max(fast, me.speed); }
  assert.ok(t > 30 && t < 50, `took ${t.toFixed(1)} s`);
  assert.ok(fast > 14 && fast < 24, `went ${fast.toFixed(1)} m/s`);
  assert.ok(me.at.y < 17, `ended at ${where(me)}`);
  assert.equal(me.mode, 'roll'); for (let i = 0; i < 50; i++) me.step(STEP, still, 0, valley);
  assert.equal(me.mode, 'shake'); assert.deepEqual(said, ['down', 'up']);
});

test('snow is fast, turf slower, roads and sand slow, and the tail stops it', () => {
  // One even hill, six kinds of ground.
  const hill = new Walk((_x, z) => -z * 0.35), speed = (stuff: 'snow' | 'leaves' | 'turf' | 'road' | 'sand', tail = false) => {
    const g: Ground = { walk: hill, gravity: 1, inside: () => true, water: () => null, out: { ...VALLEY, here: () => true, stuff: () => ({ on: stuff, snow: stuff === 'snow' ? 1 : 0 }), groove: () => null } }, me = beaver();
    me.place(0, 0, 0, 0);
    for (let i = 0; i < 40; i++) me.step(STEP, on, 0, g);
    assert.ok(me.slideReady, 'running downhill, a press is a slide'); me.press(); me.release();
    for (let i = 0; i < 240; i++) me.step(STEP, still, 0, g);
    const was = me.speed;
    if (tail) { me.press(); for (let i = 0; i < 100; i++) me.step(STEP, still, 0, g); return me.speed / was; }
    return was;
  };
  const [snow, leaves, turf, road, sand] = (['snow', 'leaves', 'turf', 'road', 'sand'] as const).map((s) => speed(s)) as [number, number, number, number, number];
  assert.ok(snow > leaves && leaves > turf && turf > road + 3 && road >= sand - 0.5, [snow, leaves, turf, road, sand].map((v) => v.toFixed(1)).join(' '));
  assert.ok(speed('snow', true) < 0.35, 'the tail is a brake');
});

test('a slide turns with the stick, to the side it is pushed', () => {
  const flat = new Walk((_x, z) => -z * 0.3), g: Ground = { walk: flat, gravity: 1, inside: () => true, water: () => null, out: { ...VALLEY, here: () => true, stuff: () => ({ on: 'snow', snow: 1 }), groove: () => null } };
  for (const side of [-1, 1]) {
    const me = beaver(); me.place(0, 0, 0, 0);
    for (let i = 0; i < 40; i++) me.step(STEP, on, 0, g);
    me.press(); for (let i = 0; i < 90; i++) me.step(STEP, { x: side, y: 0.2 }, me.yaw, g);
    // Looking south, right is west.
    assert.ok(me.at.x * -side > 3, `pushed ${side}, went to x ${me.at.x.toFixed(1)}`);
  }
});

test('enough speed skips across water like a stone, and then there is a splash', () => {
  let skims = 0, wet = 0;
  const lake = new Walk((_x, z) => (z < 40 ? 6 - z * 0.15 : -3)), me = beaver({ skim: (_a, _s, n) => { skims = n; }, splash: () => wet++ });
  const g: Ground = { walk: lake, gravity: 1, inside: () => true, water: (_x, z) => (z >= 39 ? 0 : null), out: { ...VALLEY, here: () => true, stuff: () => ({ on: 'ice', snow: 1 }), groove: () => null } };
  me.place(0, 6, 0, 0); for (let i = 0; i < 40; i++) me.step(STEP, on, 0, g);
  me.press(); me.release(); me.vel.z = 17;
  for (let i = 0; i < 60 * 9 && !wet; i++) me.step(STEP, still, 0, g);
  assert.ok(skims >= 3 && skims <= 9, `${skims} skips`); assert.equal(wet, 1); assert.ok(me.inWater && me.at.z > 60, where(me));
});

test('the leaf opens in the air outside town, only ever falls, and lets go', () => {
  const said: string[] = [], me = beaver({ leaf: (open) => said.push(open ? 'open' : 'shut'), noWings: () => said.push('no wings') });
  me.place(0, 60, 170, 0); for (let i = 0; i < 9; i++) me.step(STEP, still, 0, valley);
  assert.equal(me.jumpWould, 'open'); me.jump(); me.jumpRelease(); assert.equal(me.jumpWould, 'let-go');
  let y = me.at.y; for (let i = 0; i < 60 * 8; i++) { me.step(STEP, { x: Math.sin(i / 40), y: Math.cos(i / 70) }, me.yaw, valley); assert.ok(me.at.y <= y + 1e-9, 'it rose'); y = me.at.y; }
  assert.ok(me.at.y > 60 - 8 * 3.8 && me.at.y < 60 - 8 * 1.6, `fell ${(60 - me.at.y).toFixed(1)} m in 8 s`);
  assert.equal(me.mode, 'glide'); me.jump(); assert.equal(me.leaf, false);
  for (let i = 0; i < 30; i++) me.step(STEP, still, 0, valley);
  assert.ok(me.vel.y < -4, 'and drops'); assert.deepEqual(said, ['open', 'shut']);
  const town = beaver({ leaf: () => said.push('open'), noWings: () => said.push('no wings') });
  town.place(-6, 12, 20, 0); for (let i = 0; i < 9; i++) town.step(STEP, still, 0, valley); town.jump(); assert.equal(town.leaf, false); assert.equal(said.at(-1), 'no wings');
});

/** Ride the column, then make for the pillar and let go over it. A patient thumb, not a clever one. */
function fly(from: number, link: (typeof COLUMNS)[number]): Me {
  const me = beaver(), [ax, az] = STEPS[from]!, [bx, bz, br, bh] = STEPS[link.to]!;
  put(me, ax, az);
  let phase = 0;
  for (let i = 0; i < 60 * 60 && phase < 4; i++) {
    const h = phase < 2 ? to(me, link.x, link.z) : to(me, bx, bz), d = Math.hypot(me.at.x - bx, me.at.z - bz);
    if (phase === 0 && me.inAir && me.leafReady) { me.jump(); me.jumpRelease(); phase = 1; }
    if (phase === 1 && me.at.y > bh + 6) phase = 2;
    if (phase === 2 && d < br * 0.45) { me.jump(); phase = 3; }
    if (phase === 3 && !me.inAir) phase = 4;
    const near = phase === 1 && Math.hypot(me.at.x - link.x, me.at.z - link.z) < 2.5;
    me.step(STEP, near ? { x: 0.5, y: -0.4 } : on, h, valley);
    if (phase > 0 && !me.inAir && phase < 3) break;
  }
  return me;
}
test('the whole ring of pillars can be flown, and the two that stand aside', () => {
  for (const c of COLUMNS) {
    const me = fly(c.from, c), top = STEPS[c.to]![3];
    assert.ok(Math.abs(me.at.y - top) < 2.5, `from pillar ${c.from} to ${c.to}: ended at ${where(me)}, wanted ${top}`);
  }
  // The first lift is caught from the grass.
  const c = COLUMNS[0]!, me = beaver(); put(me, c.x - 3, c.z); me.jump(); for (let i = 0; i < 20; i++) me.step(STEP, still, 0, valley);
  me.jump(); for (let i = 0; i < 60 * 7; i++) me.step(STEP, still, me.yaw, valley);
  assert.ok(me.at.y > 25, `the wind left it at ${where(me)}`);
  assert.equal(liftAt(0, 10, 200), null);
});

test('slings throw 85 to 230 metres in 4 to 7 seconds, clear of everything, from flat dry ground to flat dry ground', () => {
  const flat = (x: number, z: number, r: number) => { const h = Array.from({ length: 16 }, (_, k) => groundHeight(x + Math.sin(k) * r, z + Math.cos(k) * r)); return Math.max(...h) - Math.min(...h); };
  for (const q of THROWS) {
    const { sling } = q, [x, z] = sling.from, [a, b] = sling.to, far = Math.hypot(a - x, b - z);
    assert.ok(far > 85 && far < 235 && q.time >= 4 && q.time <= 7, `${sling.id}: ${far.toFixed(0)} m in ${q.time.toFixed(1)} s`);
    assert.ok(flat(x, z, 2.5) < 0.7 && waterAt(x, z) === null, `${sling.id} stands crooked or wet`);
    if (q.pond) assert.ok(inPond(a, b)); else assert.ok(flat(a, b, 2.2) < (sling.id === 'to-whitetooth' ? 1.9 : 0.9) && waterAt(a, b) === null, `${sling.id} lands crooked or wet`);
    for (const [px, pz] of [[x, z], [a, b]] as const) {
      if (q.pond && px === a) continue;
      assert.ok(inWorld(px, pz)); assert.ok(!LOTS.some((l) => Math.hypot(l.x - px, l.z - pz) < 12), `${sling.id} on a plot`);
      assert.ok(!FAR_PLACES.some((p) => p.id !== 'crossroads' && Math.hypot(p.x - px, p.z - pz) < 5), `${sling.id} on top of a place`);
      const road = roadAt(px, pz); assert.ok(!road || road.d > road.w + 1, `${sling.id} on a road`);
    }
    for (let t = q.time * 0.06; t < q.time * 0.95; t += 0.05) { const [ex, ey, ez] = throwAt(q, t); assert.ok(ey > groundHeight(ex, ez) + 3.5, `${sling.id} scrapes the ground at ${ex.toFixed(0)}, ${ez.toFixed(0)}`); }
    assert.equal(slingNear(x + 1, z)?.sling.id, sling.id); assert.ok(onThrow(q, throwAt(q, 2.2))); const [mx, my, mz] = throwAt(q, q.time / 2); assert.ok(!onThrow(q, [mx, my + 20, mz]));
    // And the body really goes there.
    let heap = 0, splash = 0; const me = beaver({ heap: () => heap++, splash: () => splash++ });
    put(me, x + 1, z); me.sitIn(q); for (let i = 0; i < (WIND_UP + q.time + 0.4) * 60; i++) me.step(STEP, still, 0, valley);
    assert.ok(Math.hypot(me.at.x - a, me.at.z - b) < 2.5, `${sling.id} dropped it at ${where(me)}`); assert.deepEqual([heap, splash], q.pond ? [0, 1] : [1, 0]);
    if (q.pond) assert.ok(me.inWater && me.at.y < POND.water + 0.3);
    assert.ok(Math.hypot(...throwSpeed(q, 0)) < 62, 'the room allows no more');
  }
  for (const p of THROWS) for (const q of THROWS) assert.ok(p === q || Math.hypot(p.from[0] - q.from[0], p.from[2] - q.from[2]) > 6, `${p.sling.id} and ${q.sling.id} are in each other’s branches`);
});

test('the leaf can be opened halfway through a throw', () => {
  const q = THROWS.find((t) => t.sling.id === 'to-olddam')!, me = beaver(); put(me, ...q.sling.from); me.sitIn(q);
  for (let i = 0; i < (WIND_UP + 2.6) * 60; i++) me.step(STEP, still, 0, valley);
  assert.equal(me.jumpWould, 'open'); me.jump(); assert.ok(me.leaf); const y = me.at.y;
  for (let i = 0; i < 180; i++) me.step(STEP, still, me.yaw, valley);
  assert.ok(me.leaf && me.at.y < y && me.at.y > y - 14 && me.speed < 14, `${where(me)} at ${me.speed.toFixed(1)}`);
});

test('the river carries a swimmer down to the edge, over it, and the cloud brings it home', () => {
  assert.equal(currentAt(0, 170), null);
  const [vx, vz] = currentAt(-20, 150)!; assert.ok(vz > 0.4 && Math.hypot(vx, vz) < 6, 'south, and not too fast');
  const clouds: boolean[] = [], me = beaver({ cloud: (deep) => clouds.push(deep) }); me.place(2, -17.2, 618, 0);
  for (let i = 0; i < 60 * 40 && !clouds.length; i++) me.step(STEP, still, 0, valley);
  assert.deepEqual(clouds, [true], `never went over: ${where(me)}`); assert.ok(me.at.y < CLOUDS + 1);
  for (let i = 0; i < 60 * 9; i++) me.step(STEP, still, 0, valley);
  assert.equal(me.state, 'free'); assert.ok(roadAt(me.at.x, me.at.z)!.d < 2, `put down at ${where(me)}`); assert.ok(me.at.y > -20 && waterAt(me.at.x, me.at.z) === null);
});

test('a river can be left on foot, wherever it is', () => {
  for (const river of RIVERS) for (let i = 0; i + 1 < river.length; i++) {
    const x = (river[i]![0] + river[i + 1]![0]) / 2, z = (river[i]![1] + river[i + 1]![1]) / 2, y = waterAt(x, z);
    if (y === null || z < 62 || z > 640) continue;
    let out = false;
    for (const a of [Math.PI / 2, -Math.PI / 2, 0, Math.PI]) { const me = beaver(); me.place(x, y - 0.5, z, a); for (let k = 0; k < 60 * 14 && !out; k++) { me.step(STEP, on, a, valley); out = !me.inWater && !me.inAir && waterAt(me.at.x, me.at.z) === null; } if (out) break; }
    assert.ok(out, `no way out of the water at ${x.toFixed(0)}, ${z.toFixed(0)}`);
  }
});

test('nowhere in the valley keeps you: from anywhere, a stubborn walker gets away or is fetched', () => {
  const roll = rng(77);
  for (let n = 0; n < 130; n++) {
    const x = -300 + roll() * 600, z = 90 + roll() * 556;
    if (!inWorld(x, z)) continue;
    const me = beaver(); put(me, x, z);
    let far = 0;
    // Every way in turn, twice round, as somebody would who is looking for the way out.
    for (let i = 0; i < 60 * 26 && far < 9; i++) { me.step(STEP, on, Math.floor(i / 150) * 1.7, valley); if (me.inAir && i % 40 === 0) me.jumpRelease(); far = Math.max(far, Math.hypot(me.at.x - x, me.at.z - z)); }
    assert.ok(far >= 9 || me.state === 'drift', `held fast at ${where(me)}`);
  }
});

test('the cloud always sets you down on a dry road', () => {
  const roll = rng(5);
  for (let n = 0; n < 60; n++) {
    const x = -310 + roll() * 620, z = 70 + roll() * 590, d = driftHome([x, groundHeight(x, z), z]), { at } = nearestRoad(x, z);
    assert.deepEqual(d.to, at); assert.equal(waterAt(at[0], at[2]), null); assert.ok(d.time < 9);
  }
  assert.ok(driftHome([10, CLOUDS - 2, WORLD.drop + 10]).deep);
});

test('a grid under the feet changes nothing but the cost', () => {
  // The old way: ask everything, everywhere.
  const slowFloor = (decks: Deck[], x: number, z: number, y: number, step: number) => {
    let best = groundHeight(x, z);
    for (const d of decks) {
      if (d.kind === 'disc') { const r = Math.hypot(x - d.x, z - d.z); if (r <= d.r && r >= (d.hole ?? 0) && d.y > best && d.y <= y + step) best = d.y; continue; }
      for (let i = 1; i < d.points.length; i++) { const a = d.points[i - 1]!, b = d.points[i]!, dx = b[0] - a[0], dz = b[2] - a[2], t = Math.min(1, Math.max(0, ((x - a[0]) * dx + (z - a[2]) * dz) / (dx * dx + dz * dz || 1e-6))), h = a[1] + (b[1] - a[1]) * t; if (Math.hypot(x - a[0] - dx * t, z - a[2] - dz * t) <= d.width / 2 && h > best && h <= y + step) best = h; }
    }
    return best;
  };
  const town = new Walk(groundHeight), roll = rng(9); town.add(FOLK_DECKS, FOLK_SOLIDS);
  for (let i = 0; i < 4000; i++) { const x = -46 + roll() * 92, z = -46 + roll() * 92, y = roll() * 20; assert.equal(town.floor(x, z, y).y, slowFloor(FOLK_DECKS, x, z, y, 0.55)); }
  // Three thousand trees cost no more than none.
  const trees: Solid[] = Array.from({ length: 3000 }, () => ({ x: -300 + roll() * 600, z: 80 + roll() * 560, r: 0.4, y0: -50, y1: 100 })), forest = new Walk(() => 0); forest.add([], trees);
  for (const t of trees.slice(0, 200)) { const [x, z] = forest.slide(t.x + 0.1, t.z, 0); assert.ok(Math.hypot(x - t.x, z - t.z) >= 0.7); }
  const began = performance.now(); for (let i = 0; i < 20_000; i++) forest.slide(-300 + (i % 600), 80 + (i % 560), 0);
  assert.ok((performance.now() - began) / 20 < 12, 'microseconds a question');
  forest.remove([], trees); assert.deepEqual(forest.slide(trees[0]!.x + 0.1, trees[0]!.z, 0), [trees[0]!.x + 0.1, trees[0]!.z]);
});

test('the Old Dam and the peak are where the roads say', () => { assert.ok(groundHeight(PEAK.x, PEAK.z) > 95); assert.ok(OLD_DAM.crest === 15 && Math.abs(groundHeight(-84, 396) - 15) < 0.6); });
