// Whole quests, played by beavers without a browser: alone, with company, out of order, with somebody in the way, and over a restart.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { groundHeight } from '../shared/plan.ts';
import type { P3 } from '../shared/plan.ts';
import { gustAt } from '../shared/props.ts';
import { FIRES, PROPS } from '../shared/prop-list.ts';
import { here } from '../shared/quest.ts';
import { hopLog, LOG_END, LOG_TOP, newRide, rideStep, runAt, RUN_LENGTH, SOONEST, STONES } from '../shared/long-log.ts';
import { DAM_LOGS, lakeFill, LAKE_RISE, LOGS_A_DAY } from '../shared/quest-room.ts';
import { hillAt, local, ROUND } from '../shared/hill.ts';
import { SPRINGS } from '../shared/prop-list.ts';
import { waterAt } from '../shared/valley.ts';
import { land, Valley } from './fixtures/valley.ts';
import type { Beaver } from './fixtures/valley.ts';

const top: P3 = [-217, 112.35, 508];
const calm = (v: Valley, y = 60, x = -214, z = 508, want: 'calm' | 'blows' = 'calm') => { while ((gustAt(v.now, y, x, z) === 'blows') !== (want === 'blows')) v.wait(50); };

test('the door in the bridge, from knock to knock, alone; the next beaver hears yours', () => {
  const v = new Valley(), q = 'door-in-the-bridge', a = v.beaver('a', here('crossroads-bridge/giver'));
  a.do({ do: 'accept', id: q }); v.wait(3000);
  a.beat([0, 2, 3]); assert.deepEqual(a.said(q).slice(-1), ['missed first']); v.wait(4000);
  a.beat([0, 1, 3]); assert.equal(a.step(q), 1); assert.ok(v.quests.view().door > v.now);
  a.go([13.4, -0.94, 188.4], 3, 'air'); assert.equal(a.step(q), 2); v.wait(120_000); assert.ok(v.quests.view().door > v.now, 'never shut on anybody');
  a.beat([0, 0.5, 1, 2.5], 0); v.wait(2500); assert.equal(a.step(q), 99); assert.deepEqual(v.quests.view().knock, { beats: [0, 0.5, 1, 2.5], name: 'Name a' });
  const b = v.beaver('b', here('crossroads-bridge/giver')); b.do({ do: 'accept', id: q }); b.beat([0, 1, 2, 3], 0); assert.equal(b.step(q), 0, 'the old one is gone'); v.wait(4000); b.beat([0, 0.5, 1, 2.5], 0); assert.equal(b.step(q), 1);
  a.be(here('crossroads')); b.be(here('crossroads')); v.wait(200_000); assert.equal(v.quests.view().door, 0, 'and it shuts again');
});

const send = (v: Valley, who: Beaver, id: string, power = 0.8) => { const at = v.quests.at(v.quests.props.get(id)!, v.now); who.be([at[0], groundHeight(at[0], at[2] + 1.3), at[2] + 1.3]); return who.slap(power, id, Math.atan2(150 - at[0], 187.1 - at[2])); };
test('dinner: three guests, a miss that comes back by itself, and somebody else who lends a tail', () => {
  const v = new Valley(), q = 'upside-down-dinner', a = v.beaver('a', land(148.4, 191.4)), b = v.beaver('b', land(152, 191.6));
  a.do({ do: 'accept', id: q }); b.do({ do: 'accept', id: q });
  send(v, a, 'agnes', 0.3); v.wait(4000); assert.equal(a.step(q), 0); assert.ok(a.said(q).includes('missed first')); v.wait(9000); assert.ok(Math.abs(v.quests.at(v.quests.props.get('agnes')!, v.now)[0] - 148) < 0.6, 'she hops back');
  send(v, b, 'agnes'); v.wait(3500); assert.equal(a.step(q), 1, 'it counts for both'); assert.equal(b.step(q), 1); assert.ok(v.quests.props.get('agnes')!.inside);
  send(v, a, 'nibs'); v.wait(3500); send(v, a, 'otis'); v.wait(1500); assert.equal(a.step(q), 2, 'he is still up there'); v.wait(6500); assert.equal(a.step(q), 99); assert.equal(b.step(q), 99); assert.ok(v.quests.view().marks[q]!.name.startsWith('Name'));
  v.wait(40_000); assert.ok(!v.quests.props.get('nibs')!.inside, 'after dinner they come out again');
});
test('a guest who is inside already does not stop the next one: everybody comes out for a new dinner', () => {
  const v = new Valley(), a = v.beaver('a', land(150, 192)); v.quests.props.get('agnes')!.inside = true;
  a.do({ do: 'accept', id: 'upside-down-dinner' }); v.wait(3000); assert.equal(a.step('upside-down-dinner'), 0); assert.ok(!v.quests.props.get('agnes')!.inside);
});

test('the sofa stays where it is left, over a restart, with the names of everybody who helped', () => {
  const v = new Valley(), sofa = () => v.quests.props.get('the-sofa')!, a = v.beaver('a', land(-127, 422.4)); a.yaw = 0.4;
  assert.equal(a.do({ do: 'take', what: 'the-sofa' }), null); a.go(land(-118, 416), 2, 'carry', true); a.do({ do: 'put' }); v.wait(2500);
  const where = v.quests.at(sofa(), v.now); assert.ok(Math.hypot(where[0] + 128, where[2] - 424) > 6); assert.deepEqual(sofa().helped.map((h) => h.name), ['Name a']);
  v.wait(5000); v.now += 5 * 3_600_000; v.wait(1000); assert.deepEqual(v.quests.at(sofa(), v.now), where, 'nobody tidies it away');
  v.restart(); const b = v.beaver('b', land(where[0] + 1.6, where[2])); assert.deepEqual(v.quests.at(sofa(), v.now), where);
  b.slap(1, 'the-sofa', 2); v.wait(6000); const now = v.quests.at(sofa(), v.now); assert.ok(Math.hypot(now[0] - where[0], now[2] - where[2]) > 3); assert.deepEqual(sofa().helped.map((h) => h.id), ['a', 'b']);
  v.quests.forget('a'); assert.deepEqual(sofa().helped.map((h) => h.id), ['b']); assert.ok(!v.store.privateGet('quests:world')!.includes('Name a')); assert.equal(v.store.privateGet('quest:a'), null);
});
test('two on the sofa, one at each end; too far apart and it is on the ground', () => {
  const v = new Valley(), a = v.beaver('a', land(-128, 422)), b = v.beaver('b', land(-128, 426)), sofa = v.quests.props.get('the-sofa')!, held = () => sofa.now as { by: string; two?: string };
  b.yaw = Math.PI; b.be(b.at); a.do({ do: 'take', what: 'the-sofa' }); b.do({ do: 'take', what: 'the-sofa' }); assert.equal(held().two, 'b');
  a.do({ do: 'put' }); assert.equal(held().by, 'b', 'the other one still has it'); a.do({ do: 'take', what: 'the-sofa' });
  a.go(land(-120, 410), 5.6, 'carry', true); assert.notEqual(sofa.now.s, 'held'); assert.ok(a.heard.some((n) => n.k === 'oops' && n.what === 'far'));
  v.wait(3000); b.be(land(...([v.quests.at(sofa, v.now)[0] + 1, v.quests.at(sofa, v.now)[2]] as const))); b.do({ do: 'take', what: 'the-sofa' }); assert.equal(sofa.now.s, 'held'); v.quests.leave('b', v.now); v.wait(3000); assert.equal(sofa.now.s, 'rest', 'whoever goes leaves it behind');
});
test('the whole sofa: up, sit, look, ride down, and it can start again', () => {
  const v = new Valley(), q = 'the-sofa', a = v.beaver('a', land(-127, 422)), sofa = v.quests.props.get(q)!;
  a.do({ do: 'accept', id: q }); v.quests.rest(sofa, [-216, 112.35, 508.5], 0, 'a', v.now); a.be([-215, 112.35, 508]); v.wait(1500); assert.equal(a.step(q), 1);
  a.do({ do: 'sit', what: q }); a.be(v.quests.at(sofa, v.now), 'lounge'); v.wait(7000); assert.equal(a.step(q), 2); assert.equal(a.do({ do: 'ride', what: q }), null); assert.equal(sofa.now.s, 'go');
  v.wait(75_000, () => { if (sofa.now.s === 'go') a.be(v.quests.at(sofa, v.now), 'lounge'); }); assert.equal(a.step(q), 99); assert.ok(v.quests.at(sofa, v.now)[1] < 24); assert.equal(sofa.riders.length, 0);
});
test('a sofa in the nest of a sling goes where slings go', () => {
  const v = new Valley(); v.beaver('a', land(-106, 394)); const sofa = v.quests.props.get('the-sofa')!; v.quests.rest(sofa, land(-106, 396), 0, 'a', v.now);
  assert.equal((sofa.now as { how: string }).how, 'sling'); v.wait(9000); const e = v.quests.at(sofa, v.now); assert.ok(Math.hypot(e[0] + 126, e[2] - 486) < 14, e.join());
});

test('one match: water, a fall and a gust put it out, any fire lights it again, and every fire you pass burns for everybody', () => {
  const v = new Valley(), q = 'one-match', a = v.beaver('a', [-10, 0, 4]), lit = () => v.quests.props.get('torch-a')?.level;
  a.do({ do: 'accept', id: q }); v.wait(200); assert.equal(a.step(q), 1); assert.equal(a.do({ do: 'take', what: 'torch' }), null); assert.equal(lit(), 1);
  a.go([-2, 0, 0], 3, 'swim'); assert.equal(lit(), 0); assert.ok(!v.quests.view().fires[1]); a.go([-11, 0, 6]); assert.equal(lit(), 1, 'the town fire does not mind');
  a.go(FIRES[1]!.at, 5.6, 'run', true); assert.ok(v.quests.view().fires[1]! > v.now + 14 * 60_000);
  const f = FIRES[11]!, out = land(f.at[0] + 9, f.at[2]); calm(v, f.at[1], out[0], out[2]);
  a.be([out[0], out[1] + 9, out[2]], 'air'); a.be(out, 'stand'); assert.equal(lit(), 0, 'a long fall');
  v.quests.world.fires[11] = v.now + 1e7; a.be(f.at); assert.equal(lit(), 1);
  a.be(out); calm(v, f.at[1], out[0], out[2], 'blows'); v.wait(1200, () => a.be(out, 'rear')); assert.equal(lit(), 1, 'shielded');
  calm(v, f.at[1], out[0], out[2]); calm(v, f.at[1], out[0], out[2], 'blows'); v.wait(1200, () => a.be(out, 'run')); assert.equal(lit(), 0, 'not shielded');
  calm(v, f.at[1], out[0], out[2]); const b = v.beaver('b', [-10, 0, 4]); b.do({ do: 'take', what: 'torch' }); b.be([out[0] + 1, out[1], out[2]]); a.be(out); assert.equal(lit(), 1, 'a friend’s flame is a flame');
  calm(v, 112, top[0], top[2]); a.be(top); v.wait(200); assert.equal(a.step(q), 99); assert.equal(v.quests.view().lamp!.name, 'Name a');
  v.now = v.quests.view().lamp!.until + 1000; v.wait(300); assert.equal(v.quests.view().lamp, null, 'until dawn');
});
test('Mina: slopped, filled at a spring, set down at the top, and back on her rock later', () => {
  const v = new Valley(), q = 'fish-and-stars', a = v.beaver('a', land(158, 463.2)), bowl = v.quests.props.get('fish-bowl')!;
  a.do({ do: 'accept', id: q }); a.do({ do: 'take', what: 'fish-bowl' }); a.go(land(180, 480), 2.9, 'carry', true); assert.ok(bowl.level < 1); assert.ok(a.heard.some((n) => n.k === 'oops' && n.what === 'spill'));
  a.go(land(163, 459), 2.9, 'carry', true); v.wait(4000, () => a.be(a.at)); assert.equal(bowl.level, 1);
  a.go([246, 57, 553], 60, 'glide'); a.do({ do: 'put' }); v.wait(1500); assert.equal(a.step(q), 1); a.still(10, 'sit'); assert.equal(a.step(q), 99); v.wait(610_000); assert.deepEqual(v.quests.at(bowl, v.now), PROPS['fish-bowl']!.home);
});

test('six secrets in any order, over a restart, and nobody tells theirs twice', () => {
  const v = new Valley(), q = 'everybodys-secret', a = v.beaver('a', [0, 0, 19]);
  a.do({ do: 'accept', id: q }); a.still(8, 'sit'); assert.equal(a.log.on[q]!.n, 1); a.still(8, 'sit'); assert.equal(a.log.on[q]!.n, 1);
  a.go([8, 0, 19]); a.be(a.at, 'sit'); v.wait(2500); a.go([8, 0, 18.6]); assert.ok(a.said(q).includes('missed first')); a.still(8, 'sit'); assert.equal(a.log.on[q]!.n, 5);
  v.quests.leave('a', v.now); v.restart(); const b = v.beaver('a', [0, 0, 19]); assert.equal(b.log.on[q]!.n, 5);
  for (const x of [4, 12, 16, 20]) { b.go([x, 0, 19]); b.still(8, 'sit'); }
  assert.equal(b.step(q), 99); assert.deepEqual(b.log.know, ['secrets']);
});
test('the story opens with five clues in any order, and ends at the tree with whoever is there', () => {
  const v = new Valley(), a = v.beaver('a', here('shell-bank/land')), q = 'ear-to-the-tree'; assert.match(a.do({ do: 'accept', id: q })!, /0 of the 5/);
  a.do({ do: 'know', id: 'shells' }); a.do({ do: 'know', id: 'giant' }); assert.deepEqual(a.log.know, ['shells'], 'only where it is'); a.be(here('giant-carving/land')); a.do({ do: 'know', id: 'giant' }); a.log.know.push('boat', 'jetty', 'teeth');
  assert.equal(a.do({ do: 'accept', id: q }), null); a.be(here('great-tree')); const b = v.beaver('b', [2, 0, -10]), far = v.beaver('c', land(0, 200));
  a.still(11); assert.equal(a.step(q), 99); for (const w of [a, b]) assert.ok(w.heard.some((n) => n.k === 'scene' && n.what === 'ending')); assert.ok(!far.heard.some((n) => n.k === 'scene'));
});
test('on eight, something slaps back', () => {
  const v = new Valley(), a = v.beaver('a', here('last-stump/land')), q = 'count-to-eight'; a.do({ do: 'accept', id: q }); a.still(2); a.slap(0.8); v.wait(4000); assert.equal(a.step(q), 0); v.wait(1500); assert.equal(a.step(q), 99); assert.ok(a.heard.some((n) => n.k === 'scene' && n.what === 'below'));
});
test('clay in the water has to be pressed again, and nobody has to walk back for it', () => {
  const v = new Valley(), q = 'tooth-marks', a = v.beaver('a', here('wet-clay/giver')), clay = () => v.quests.props.get('clay-a')!;
  a.do({ do: 'accept', id: q }); a.do({ do: 'press' }); assert.equal(a.step(q), 1); a.go([-8, -10.6, 356], 4, 'swim'); assert.equal(clay().level, 0); a.be([2.2, 18, -17.9], 'stand'); v.wait(200); assert.equal(a.step(q), 1, 'an empty lump proves nothing');
  a.do({ do: 'press' }); v.wait(200); assert.equal(a.step(q), 2); a.do({ do: 'look', yaw: Math.PI, pitch: -0.3 }); v.wait(3000); assert.equal(a.step(q), 99); assert.ok(!v.quests.props.has('clay-a'));
});
test('both oars at once or one after the other; then look where Walter looks', () => {
  const v = new Valley(), q = 'boat-in-the-tree', a = v.beaver('a', PROPS['oar-1']!.home), up = here('boat-tree/land'), to = here('boat-tree/look');
  a.do({ do: 'accept', id: q }); a.do({ do: 'take', what: 'oar-1' }); a.go(PROPS['oar-2']!.home, 3, 'carry'); a.do({ do: 'take', what: 'oar-2' }); assert.equal(v.quests.people.get('a')!.hands.length, 2);
  a.be(up, 'carry'); v.wait(200); assert.equal(a.step(q), 1); a.do({ do: 'put' }); a.do({ do: 'look', yaw: Math.atan2(to[0] - up[0], to[2] - up[2]), pitch: 0 }); v.wait(3000); assert.equal(a.step(q), 99); assert.deepEqual(a.log.know, ['boat']);
});
test('footprints, scarecrow, jetty and the flat frog, each from start to end', () => {
  const v = new Valley(), p = here('footprints/land'), a = v.beaver('a', p); a.do({ do: 'accept', id: 'footprints' });
  a.be([p[0], p[1] + 0.9, p[2]], 'air'); a.be(p, 'stand'); assert.deepEqual(a.said('footprints'), ['open', 'missed first']); a.be([p[0] + 3, p[1] + 8, p[2]], 'air'); a.be([p[0] + 0.5, p[1] + 2, p[2]], 'glide'); a.be(p, 'stand'); assert.equal(a.step('footprints'), 99);
  a.be(here('scarecrow-field/land')); a.do({ do: 'accept', id: 'scarecrow' }); a.still(10); a.go([a.at[0] + 1, a.at[1], a.at[2]]); assert.ok(a.said('scarecrow').includes('missed first')); a.still(25); assert.equal(a.step('scarecrow'), 99);
  a.be(here('hill-jetty/land')); a.do({ do: 'accept', id: 'hill-jetty' }); a.still(15, 'sit'); assert.equal(a.step('hill-jetty'), 1); const j = here('hill-jetty/look'); a.do({ do: 'look', yaw: Math.atan2(j[0] - a.at[0], j[2] - a.at[2]), pitch: 0 }); v.wait(2500); assert.equal(a.step('hill-jetty'), 99);
  const b = v.beaver('b', here('flat-frog/land')); a.be(here('flat-frog/land')); for (const w of [a, b]) w.do({ do: 'accept', id: 'worst-singer' });
  const log = (deep: number) => ({ v: 1 as const, wood: 0, cut: Array.from({ length: 32 }, (_, i) => (i > 9 && i < 22 ? 100 - deep : 100)) }); let fits = 0; for (let d = 5; d < 80 && !fits; d += 3) { a.do({ do: 'fit', log: log(d) }); if (a.said('worst-singer').includes('nearly')) fits = d; }
  assert.ok(fits, 'some log hums like Burt'); assert.equal(b.log.on['worst-singer']!.n, 1, 'one log each: it is one chord'); b.do({ do: 'fit', log: log(fits) }); assert.equal(a.step('worst-singer'), 99); assert.equal(b.step('worst-singer'), 99); assert.ok(v.quests.view().marks['worst-singer']!.until! > v.now);
});

test('out of order, twice, or for something that is not there: nothing happens and nothing breaks', () => {
  const v = new Valley(), a = v.beaver('a', land(0, 200));
  for (const m of [{ do: 'accept', id: 'nope' }, { do: 'take', what: 'nope' }, { do: 'take', what: 'the-sofa' }, { do: 'take', what: 'torch' }, { do: 'ride', what: 'the-sofa' }, { do: 'sit', what: 'agnes' }, { do: 'slap', what: 'the-sofa', yaw: 0, power: 1 }, { do: 'slap', yaw: NaN, power: 1 }, { do: 'wear', id: 'the-sofa' }, { do: 'know', id: 'teeth' }, { do: 'fit', log: { v: 1 } }, { do: '__proto__' }, {}]) a.do(m as never);
  assert.deepEqual(a.log.on, {}); assert.equal(v.quests.props.get('the-sofa')!.now.s, 'rest');
  v.quests.act('stranger', 'x', [0, 0, 0], 0, 'stand', { do: 'accept', id: 'the-sofa' }, v.now, { send: () => {}, folk: () => [], pause: () => {} }); assert.ok(!v.quests.has('stranger'));
});
test('walking about writes nothing; finishing a step writes one small row', () => {
  const v = new Valley(), a = v.beaver('a', land(0, 160)); v.writes = []; for (let i = 0; i < 12; i++) a.go(land(-30 + i * 6, 170 + i * 4), 5.6, 'run', true);
  assert.deepEqual(v.writes, []); v.quests.leave('a', v.now); assert.deepEqual(v.writes, ['quest:a'], 'once, on leaving'); assert.ok(v.store.privateGet('quest:a')!.length < 1200);
  const b = v.beaver('b', here('hill-jetty/land')); v.writes = []; b.do({ do: 'accept', id: 'hill-jetty' }); assert.deepEqual(v.writes, []); b.still(16, 'sit'); assert.deepEqual(v.writes, ['quest:b']);
});

// ---------------------------------------------------------------- the Long Log

test('the way of the log is water all the way down, and a ride on it can be won, steered or fallen off', () => {
  for (let s = 0, y = Infinity; s <= RUN_LENGTH; s += 2) { const p = runAt(s); assert.ok(waterAt(p.x, p.z) !== null, `dry at ${s.toFixed(0)}: ${p.x.toFixed(0)}, ${p.z.toFixed(0)}`); assert.ok(p.y <= y + 0.05, 'never uphill'); y = p.y; }
  const go = (steer: (s: number, side: number) => number, hop = false) => { const r = newRide(); let t = 0, off = 0; for (; t < 400; t += 0.02) { const next = STONES.find((q) => q.s > r.s); if (hop && next && next.s - r.s < r.v * 0.42) hopLog(r); const said = rideStep(r, 0.02, steer(r.s, r.side)); if (said === 'off') off++; if (said === 'end') break; } return { t, off }; };
  const good = go((s, side) => { const q = STONES.find((k) => k.s > s - 1 && k.s < s + 13); return q ? Math.sign(side - q.side || 1) * (Math.abs(side - q.side) < 0.7 ? 1 : 0) + (Math.abs(side) > 0.85 ? -Math.sign(side) : 0) : -side; }, true), lazy = go(() => 0);
  assert.equal(good.off, 0); assert.ok(good.t * 1000 > SOONEST && good.t < 110, `${good.t} s`); assert.ok(lazy.off > 0 && lazy.t < 200, 'doing nothing gets you wet, and still there');
});
test('a log ridden to the end is in the dam for good; three a day each; the last one brings the lake back, once', () => {
  const v = new Valley(), ride = (id: string, ms = SOONEST + 1000) => { const b = all.get(id) ?? v.beaver(id, LOG_TOP); all.set(id, b); b.be(LOG_TOP, 'stand'); b.do({ do: 'log', end: false }); v.wait(ms); b.be(LOG_END, 'lounge'); b.do({ do: 'log', end: true }); return b; }, all = new Map<string, Beaver>(), n = () => v.quests.view().dam.length;
  const a = v.beaver('a', LOG_TOP); all.set('a', a); a.do({ do: 'accept', id: 'the-long-log' }); assert.equal(a.log.on['the-long-log']!.s, 0); ride('a', 5000); assert.equal(n(), 0, 'nobody is that fast'); a.be(LOG_END); a.do({ do: 'log', end: true }); assert.equal(n(), 0, 'not without a log');
  ride('a'); assert.deepEqual(v.quests.view().dam, ['Name a']); assert.equal(a.step('the-long-log'), 99); for (let i = 0; i < 4; i++) ride('a'); assert.equal(n(), LOGS_A_DAY); v.now += 86_400_000; ride('a'); assert.equal(n(), 4, 'tomorrow again');
  v.quests.forget('a'); assert.equal(n(), 4, 'the logs stay'); assert.ok(!JSON.stringify(v.quests.view().dam).includes('Name a'));
  for (let i = 0; n() < DAM_LOGS; i++) ride(`b${Math.floor(i / 3)}`); all.set('z', v.beaver('z', land(0, 200))); assert.ok(v.quests.view().lake); assert.equal(lakeFill(v.quests.view().lake, v.now + LAKE_RISE / 2) > 0.45, true); assert.equal(lakeFill(v.quests.view().lake, v.now + 2 * LAKE_RISE), 1);
  const since = v.quests.view().lake; ride('z'); assert.equal(n(), DAM_LOGS); assert.equal(v.quests.view().lake, since); v.restart(); v.beaver('y', land(0, 200)); assert.equal(v.quests.view().dam.length, DAM_LOGS); assert.equal(v.quests.view().lake, since);
});
test('the hill that walks never treads on anything that belongs to a quest', () => {
  const all = [...Object.values(PROPS).map((r) => r.home), ...FIRES.map((f) => f.at), ...SPRINGS];
  for (let ms = 0; ms < ROUND; ms += 2000) { const h = hillAt(ms); for (const [x, , z] of all) { const q = local(h, { x, z }); assert.ok(Math.hypot(q.x / 15, q.z / 19) > 1.06 && Math.hypot(q.x, q.z - 20) > 9 && h.feet.every((f) => Math.hypot(f.x - x, f.z - z) > 4.5), `${x}, ${z} at ${ms}`); } }
});
