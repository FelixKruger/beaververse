// How each story is played. One function each: what a person would press, and what has to be true afterwards.
import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import type { Hand } from './quest-scene.ts';
import { run, turn } from './quest-scene.ts';
import { stand } from './feet-scene.ts';
import { ROADS } from '../shared/wilds.ts';
import { BARE, flight, slapSpeed, SWING } from '../shared/props.ts';
import { FIRES, PROPS } from '../shared/prop-list.ts';
import { COLUMNS } from '../shared/wind.ts';
import { CREEK } from '../shared/far-solids.ts';
import { runAt, RUN_LENGTH, STONES } from '../shared/long-log.ts';

type Play = (h: Hand, second: () => Promise<Page>, out: string) => Promise<void>;
const done = async (h: Hand, id: string) => { await h.until(`!!beaver.quests.log.done[${JSON.stringify(id)}]`, 15_000, `${id} to be done`); };
const at = (h: Hand, id: string) => run<{ x: number; y: number; z: number; yaw: number }>(h.p, `(()=>{const d=beaver.quests.props.all.get(${JSON.stringify(id)});return{x:d.at.x,y:d.at.y,z:d.at.z,yaw:d.yaw}})()`);
/** A knock, in beats, from this moment. */
const knock = async (h: Hand, beats: readonly number[]) => { const from = Date.now(); for (const b of beats) { await h.wait(Math.max(0, from + b * 600 - Date.now())); await h.tail(50); } };

/** Where to aim the sofa next, as somebody would who looks at the dots: far along the road, and not off it. */
function plan(p: [number, number, number]): { yaw: number; power: number } {
  const road = ROADS[4]!, rule = PROPS['the-sofa']!, near = (x: number, z: number) => road.reduce((best, q, i) => (Math.hypot(q[0] - x, q[1] - z) < Math.hypot(road[best]![0] - x, road[best]![1] - z) ? i : best), 0), i = near(p[0], p[2]);
  let best = { yaw: 0, power: 0.6 }, score = -Infinity;
  for (const lead of [2, 4, 7, 10, 13]) for (const power of [0.3, 0.45, 0.6, 0.8, 0.98]) {
    let k = i, far = 0; while (k < road.length - 1 && far < lead) { far += Math.hypot(road[k + 1]![0] - road[k]![0], road[k + 1]![1] - road[k]![1]); k++; }
    const yaw = Math.atan2(road[k]![0] - p[0], road[k]![1] - p[2]), e = flight([p[0], p[1] + 0.05, p[2]], slapSpeed(rule, p, yaw, power), BARE, 1, null, true).way.at(-1)!, j = near(e[1], e[3]), s = j - Math.hypot(road[j]![0] - e[1], road[j]![1] - e[3]) * 0.4;
    if (s > score) { score = s; best = { yaw, power }; }
  }
  return best;
}
export const PLAYS: Record<string, Play> = {
  /** Somebody who has been thrown by the pond once and then stands still. They follow the light, and nothing else. */
  async newcomer(h) {
    const { p } = h; await h.at(-6, 14, 2); await run(p, 'beaver.dismissed.clear();beaver.save.done=beaver.save.done.filter(d=>d!=="valley-shown");beaver.save.done.push("saw-made");beaver.flights=1;beaver.landedAt=beaver.time-9'); h.began = Date.now();
    await h.until('beaver.lightSays?.text.includes("south gate")', 30_000, 'the light to say so'); console.log('the light speaks after', ((Date.now() - h.began) / 1000).toFixed(1), 's'); await h.wait(500); await h.snap('says-so'); await h.wait(2500); await h.snap('flies-ahead'); const from = Date.now(); let gate = false;
    for (let i = 0; i < 60 && !await run(p, 'beaver.current?.id==="ask-door-in-the-bridge"'); i++) { const to = await run<{ x: number; z: number } | null>(p, 'beaver.lead?{x:beaver.lead.to.x,z:beaver.lead.to.z}:null'); if (!to) { await h.wait(400); continue; } await h.walk(to.x, to.z, 3, 6000); const z = await run<number>(p, 'beaver.me.at.z'); if (z > 60 && !gate) { gate = true; await h.snap('out-of-the-gate'); } }
    await h.wait(500); await h.snap('first-ask'); console.log('from the pond to the first ask in', Math.round((Date.now() - from) / 1000), 's'); assert.ok(await run(p, 'beaver.current?.id==="ask-door-in-the-bridge"'), 'nobody asked anything: ' + await run<string>(p, 'JSON.stringify([beaver.me.at.toArray(),beaver.current?.id,beaver.lead,beaver.stillFor,[...beaver.dismissed]])'));
  },
  async 'door-in-the-bridge'(h) {
    const { p } = h; await h.at(13.4, 187, 0.4, 0, 1.9); await h.wait(500); h.began = Date.now(); h.funny('door-in-the-bridge');
    await h.snap('ask'); await h.answer(); await h.until('beaver.quests.log.on["door-in-the-bridge"]'); await h.wait(1800); await h.snap('knocks');
    await knock(h, [0, 0.8, 1.2]); await h.wait(700); await h.snap('wrong'); await h.wait(3000);
    const beats = await run<number[]>(p, 'beaver.quests.world.knock.beats'); await knock(h, beats.slice(0, -1)); await h.wait(300); await h.snap('halfway'); await h.wait(4500); await knock(h, beats); await h.until('beaver.quests.log.on["door-in-the-bridge"]?.s===1', 4000); await h.wait(900); await h.snap('open');
    await h.walk(13.4, 188.6, 0.5, 5000); await h.until('beaver.quests.log.on["door-in-the-bridge"]?.s===2', 6000); await h.wait(1500); await h.snap('room');
    await knock(h, [0, 0.5, 1, 2.5]); await h.wait(300); await h.snap('mine'); await done(h, 'door-in-the-bridge'); await h.wait(700); await h.snap('out'); await h.wait(1500); await h.snap('end');
    assert.deepEqual(await run(p, 'beaver.quests.world.knock.beats'), [0, 0.5, 1, 2.5]);
  },
  async 'upside-down-dinner'(h) {
    const { p } = h; await h.at(153, 191.5, 2.9, 0, 14); await h.wait(900); await h.snap('ask'); await h.answer(); await h.until('beaver.quests.log.on["upside-down-dinner"]'); h.began = Date.now();
    // First too soft, on purpose.
    const send = async (id: string, wants: 'high' | 'low') => {
      const g = await at(h, id), yaw = Math.atan2(150 - g.x, 187.1 - g.z); await h.at(g.x - Math.sin(yaw) * 1.3, g.z - Math.cos(yaw) * 1.3, yaw, 0, 14); await run(p, `beaver.eye.yaw=${yaw}`); await h.wait(300); await h.hold(true);
      await h.wait(wants === 'low' ? 150 : 420); await h.snap(`aim-${id}-${wants}`); if (wants === 'high') await h.until('beaver.quests.aim?.good', 6000, `a good aim at ${id}`); await h.hold(false); await h.wait(500); h.funny('upside-down-dinner'); await h.snap(`fly-${id}-${wants}`);
    };
    await send('agnes', 'low'); await h.wait(1600); await h.snap('miss'); await h.until('beaver.quests.props.all.get("agnes").v.now.s==="rest" && Math.hypot(beaver.quests.props.all.get("agnes").at.x-148,beaver.quests.props.all.get("agnes").at.z-190)<.6', 16_000, 'agnes to hop back');
    await send('agnes', 'high'); await h.until('beaver.quests.log.on["upside-down-dinner"]?.s===1', 6000); await h.wait(500); await h.snap('agnes-in');
    await send('nibs', 'high'); await h.until('beaver.quests.log.on["upside-down-dinner"]?.s===2', 6000);
    await send('otis', 'high'); await h.wait(1500); await h.snap('otis-high'); await done(h, 'upside-down-dinner'); await h.wait(900); await h.snap('end');
  },
  async 'the-sofa'(h) {
    const { p } = h; await h.at(-126, 421.6, -0.7, 0); await h.wait(900); await h.snap('ask'); await h.answer(); await h.until('beaver.quests.log.on["the-sofa"]'); h.began = Date.now(); await h.wait(700); await h.snap('push');
    await h.until('beaver.quests.props.all.get("the-sofa").v.now.s==="held"', 3000); await h.walk(-133, 438, 1.5, 12_000); await h.snap('pushing'); await h.tail(60); await h.wait(900); await h.snap('left');
    const s = await at(h, 'the-sofa'); console.log('pushed', Math.hypot(s.x + 128, s.z - 424).toFixed(1), 'm'); assert.ok(Math.hypot(s.x + 128, s.z - 424) > 4);
    await h.at(s.x - 0.6, s.z - 2.1, 0.1); await run(p, 'beaver.eye.yaw=.05'); await h.hold(true); await h.wait(500); await h.snap('aim'); await h.until('beaver.quests.aim?.t>.7', 4000, 'a hard slap'); await h.hold(false); await h.wait(420); h.funny('the-sofa'); await h.snap('flying'); await h.until('beaver.quests.props.all.get("the-sofa").v.now.s==="rest"', 9000); await h.wait(500); await h.snap('landed');
    // Honestly, all the way up: a hard slap along the road, over and over. Only the walk round the sofa is cut short.
    const from = Date.now(); let slaps = 0;
    for (; slaps < 150; slaps++) {
      const q = await at(h, 'the-sofa'); if (Math.hypot(q.x + 217, q.z - 507.5) < 8 && q.y > 108) break;
      const { yaw, power } = plan([q.x, q.y, q.z]);
      await turn(); await stand(p, q.x - Math.sin(yaw) * 1.7, q.z - Math.cos(yaw) * 1.7, yaw); await h.wait(200); await h.hold(true); await h.wait(40); if (!await run(p, '!!beaver.quests.aim')) { await h.hold(false); await h.wait(200); continue; }
      await h.until(`beaver.quests.aim?.t>${(((power - 0.12) / 0.88 / 2) * SWING - 60) / 1000}`, 3000, 'the swing'); await h.hold(false); await h.wait(320);
      if (slaps === 22) { await h.wait(500); await h.snap('halfway-up'); } await h.until('beaver.quests.props.all.get("the-sofa").v.now.s==="rest" && !beaver.quests.aim', 12_000, 'the sofa to lie still');
    }
    console.log('slaps to the top', slaps, 'in', Math.round((Date.now() - from) / 1000), 's'); await h.until('beaver.quests.log.on["the-sofa"]?.s===1', 4000, 'the sofa to be at the top'); await h.wait(600); await h.snap('at-the-top');
    const t = await at(h, 'the-sofa'); await turn(); await stand(p, t.x + 1.2, t.z + 1.2, 0); await run(p, `beaver.me.at.y=${t.y}+.4;beaver.dismissed.clear()`); await h.answer('Sit on it'); await h.until('beaver.quests.seat'); await h.wait(3500); await h.snap('looking'); await h.until('beaver.quests.log.on["the-sofa"]?.s===2', 14_000); await h.wait(1200); await h.answer('Push off');
    for (let i = 0; i < 7; i++) { await h.wait(i ? 3600 : 2500); await h.snap(`ride-${i}`); } await h.until('!!beaver.quests.log.done["the-sofa"]', 60_000, 'the end of the ride'); await h.wait(900); await h.snap('end');
  },
};
Object.assign(PLAYS, {
  async footprints(h) {
    const { p } = h; await h.at(-55, 163, -2.4); await h.wait(900); await h.snap('ask'); await h.answer(); await h.until('beaver.quests.log.on.footprints'); h.began = Date.now();
    await h.walk(-58, 160, 0.6, 5000); await h.wait(400); await h.at(-37.5, 164.8, -1.6); await h.wait(500); await h.snap('stump');
    for (let i = 0; i < 6 && (await h.step('footprints')) !== 99; i++) {
      await h.at(-37.5, 164.7, -1.25); await h.walk(-41, 166, 0.2, 3000); await h.until('beaver.me.inAir && beaver.me.at.y>4', 3000, 'the stump to throw us'); h.funny('footprints'); if (!i) await h.snap('up'); await h.wait(500); await h.jump(); await h.wait(300);
      // Under the leaf, turn towards the print and let go above it.
      for (let k = 0; k < 60; k++) { const [x, z, y, yaw] = await run<number[]>(p, '[beaver.me.at.x,beaver.me.at.z,beaver.me.at.y,beaver.me.yaw]') as [number, number, number, number], far = Math.hypot(x + 58, z - 160); if (y < 1.6 || !await run(p, 'beaver.me.leaf')) break; if (far < 7 * Math.sqrt(Math.max(0, y - 0.4) / 6) + 0.4) { if (!i) await h.snap('over-it'); await h.jump(); break; } const off = Math.atan2(Math.sin(Math.atan2(-58 - x, 160 - z) - yaw), Math.cos(Math.atan2(-58 - x, 160 - z) - yaw)); await h.keys(off > 0 ? 'KeyA' : 'KeyD', Math.min(160, Math.abs(off) * 400 + 20)); }
      await h.wait(1400); if (!i) await h.snap('down');
    }
    await done(h, 'footprints'); await h.wait(600); await h.snap('end');
  },
  async scarecrow(h) {
    await h.at(46, 149.4, 3.1); await h.wait(900); await h.snap('ask'); await h.answer(); await h.until('beaver.quests.log.on.scarecrow'); h.began = Date.now(); await h.wait(500); await h.answer('bucket'); await h.wait(2500); await h.walk(46.6, 148.6, 0.2, 1500); await h.wait(600); await h.snap('twitched');
    await h.answer('bucket'); await h.wait(6800); h.funny('scarecrow'); await h.snap('one-crow'); await done(h, 'scarecrow'); await h.wait(500); await h.snap('end');
  },
  async 'worst-singer'(h) {
    const { p } = h; await h.at(-164, 239, 3.1); await h.wait(1200); h.funny('worst-singer'); await h.snap('ask'); await h.answer(); await h.until('beaver.quests.log.on["worst-singer"]');
    for (const n of [0, 1]) {
      await h.at(-159, 241.4, -0.6); await h.answer('Chew a log'); await h.until('!!beaver.chew'); await h.wait(500);
      const v = p.viewportSize()!, x = v.width / 2, y = v.height * 0.55, hum = () => run<number>(p, 'beaver.quests.props && (()=>{const m=document.querySelector(".guide .meter span i");return m?parseFloat(m.style.left):-1})()');
      if (!n) await h.snap('chewing');
      const rub = async (at: number, k: number) => { if (h.phone) { const c = await p.context().newCDPSession(p); await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: at, y }] }); for (let i = 0; i < k; i++) await c.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: at + (i % 2 ? 6 : -6), y: y + (i % 2) * 22 }] }); await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await c.detach(); } else { await p.mouse.move(at, y); await p.mouse.down(); for (let i = 0; i < k; i++) { await p.mouse.move(at + (i % 2 ? 6 : -6), y + (i % 2) * 22); await h.wait(8); } await p.mouse.up(); } };
      for (let i = 0; i < 60; i++) { const now = await hum(); if (now >= 0 && now < 51) break; await rub(x, now > 70 ? 6 : 3); await h.wait(60); }
      console.log('the mark sits at', await hum(), 'of 47'); if (!n) await h.snap('fits');
      if (h.phone) await p.locator('#grip').tap({ force: true }); else await p.keyboard.press('KeyF'); if (!await run(p, '!!beaver.carried')) await run(p, 'beaver.endChew()'); await h.at(n ? -162.5 : -165.5, 238.8, 3.1); await h.wait(300); await h.answer('Stand it'); await h.wait(1200); if (!n) await h.snap('one-stands');
    }
    await done(h, 'worst-singer'); await h.wait(2600); await h.snap('end');
  },
  async 'boat-in-the-tree'(h) {
    const { p } = h; await h.at(-242, 265.5, -2.6); await h.wait(900); h.funny('boat-in-the-tree'); await h.snap('ask'); await h.answer(); await h.until('beaver.quests.log.on["boat-in-the-tree"]');
    for (const o of ['oar-1', 'oar-2']) { const q = await at(h, o); await h.at(q.x + 1, q.z + 0.6, -2); await h.answer(o === 'oar-1' ? 'oar' : 'oar'); await h.until(`beaver.quests.props.all.get("${o}").v.now.s==="held"`, 4000); }
    await h.wait(300); await h.snap('two-oars'); await h.at(-244.1, 263, 0, 0, 9); await h.wait(500); await h.snap('stair'); await h.at(-245.2, 264.2, 2.4, 0, 15.5); await h.until('beaver.quests.log.on["boat-in-the-tree"]?.s===1', 6000); await h.wait(700); await h.snap('aboard'); await h.answer('Look'); await h.wait(2300); await h.snap('look'); await done(h, 'boat-in-the-tree'); await h.wait(600); await h.snap('end'); void p;
  },
  async 'hill-jetty'(h) {
    await h.at(176, 252.6, 0, 0, 15.5); await h.wait(900); h.funny('hill-jetty'); await h.snap('ask'); await h.answer(); await h.until('beaver.quests.log.on["hill-jetty"]'); await h.wait(300); await h.answer('fish'); await h.wait(3000); await h.snap('fishing'); await h.until('beaver.quests.log.on["hill-jetty"]?.s===1', 14_000); await h.wait(1500); await h.snap('shells'); await done(h, 'hill-jetty'); await h.wait(600); await h.snap('end');
  },
  async 'tooth-marks'(h) {
    const { p } = h; await h.at(-24, 374, -2.3); await h.wait(900); await h.snap('ask'); await h.answer(); await h.until('beaver.quests.log.on["tooth-marks"]'); h.began = Date.now(); await h.answer('Press'); h.funny('tooth-marks'); await h.until('beaver.quests.log.on["tooth-marks"]?.s===1', 4000); await h.wait(500); await h.snap('print');
    await h.at(8, 26, 0); await h.wait(300); await run(p, 'beaver.me.place(1,.2,0,0)'); await h.wait(900); await h.snap('wet'); await h.at(-6, 14, 2); await h.wait(500); await h.answer('Press'); await h.until('beaver.quests.hands.some(d=>d.v.kind==="clay"&&d.v.level>.5)', 4000);
    await h.at(2.2, -17.9, Math.PI, 0, 18); await h.until('beaver.quests.log.on["tooth-marks"]?.s===2', 6000); await h.wait(500); await h.answer('Hold it up'); await h.wait(1800); await h.snap('beside'); await done(h, 'tooth-marks'); await h.wait(500); await h.snap('end');
  },
  async 'one-match'(h) {
    const { p } = h; await h.at(-9.2, 5.6, -2); await h.wait(900); await h.snap('ask'); await h.answer(); await h.until('beaver.quests.log.on["one-match"]?.s===1', 5000); await h.wait(300); await h.answer('Light a stick'); await h.until('beaver.quests.hands.length===1', 4000); h.began = Date.now(); await h.wait(700); await h.snap('lit');
    await h.at(1, 0, 0); await h.wait(900); h.funny('one-match'); await h.snap('wet'); assert.equal(await run(p, 'beaver.quests.hands[0].v.level'), 0);
    await h.at(-10, 6.2, 0); await h.until('beaver.quests.hands[0]?.v.level===1', 5000, 'the town fire to light it again');
    // From fire to fire. Every one of them is lit on the way, and the snow wind is met once without and once with a shield.
    for (const [i, f] of FIRES.entries()) if (i) {
      if (i > 8) await h.until(`(()=>{const t=beaver.link.now%11000;return t>3700&&t<8500})()`, 12_000, 'the wind to rest');
      await h.at(f.at[0] + 1.6, f.at[2], 1.2); await h.until(`(beaver.quests.world.fires[${i}]??0)>beaver.link.now`, 14_000, `fire ${i} to burn`); if (i === 1) await h.snap('first-fire');
      if (i === 11) { await h.at(f.at[0] + 6, f.at[2] + 1, 1.2); await h.until('beaver.quests.hands[0]?.v.level===0', 25_000, 'the wind to take it'); await h.snap('blown-out'); await h.at(f.at[0] + 1.6, f.at[2], 1.2); await h.until('beaver.quests.hands[0]?.v.level===1', 25_000); await h.until('beaver.quests.shields', 14_000, 'a whistle'); await h.hold(true); await h.wait(1900); await h.snap('shielded'); await h.wait(1900); assert.equal(await run(p, 'beaver.quests.hands[0].v.level'), 1); await h.hold(false); }
    }
    await h.at(-216.2, 508.4, 2.9, 0, 112.4); await done(h, 'one-match'); await h.wait(1500); await h.snap('lamp'); await h.wait(2500); await h.at(-40, 250, -2.5); await h.wait(1600); await h.snap('seen-from-the-road');
  },
  async 'fish-and-stars'(h) {
    const { p } = h; await h.at(158, 463.8, 3.1); await h.wait(900); await h.snap('ask'); await h.answer(); await h.until('beaver.quests.log.on["fish-and-stars"]'); await h.wait(200); await h.answer('Pick up'); await h.until('beaver.quests.hands.length===1', 4000); h.began = Date.now();
    await h.walk(176, 476, 1, 6500); h.funny('fish-and-stars'); await h.wait(200); await h.snap('spilled'); assert.ok(await run<number>(p, 'beaver.quests.props.all.get("fish-bowl").v.level') < 1);
    await h.at(163.6, 459.4, 0); await h.until('beaver.quests.props.all.get("fish-bowl").v.level===1', 9000, 'the spring to fill it'); await h.snap('spring');
    // Up by wind: off the first step under the leaf, up in the column, over to the next.
    const c = COLUMNS[3]!; await h.at(c.x, c.z, 0, 8, 40); await h.jump(); await h.wait(1500); await h.snap('wind'); await h.at(246, 556, 2.6, 0, 57); await h.until('beaver.quests.log.on["fish-and-stars"]?.s===1', 6000); await h.wait(300); await h.tail(60); await h.wait(900); await h.snap('set-down'); await h.answer('Sit down'); await done(h, 'fish-and-stars'); await h.wait(2600); await h.snap('stars');
  },
  async 'everybodys-secret'(h) {
    const { p } = h; h.began = Date.now(); let tries = 0;
    for (let i = 0; i < 6; i++) {
      const w = await run<{ id: number; x: number; z: number }>(p, '(()=>{const t=beaver.quests.log.on["everybodys-secret"]?.n??0;const f=beaver.folk.views.filter(f=>!(t&(1<<f.id))&&f.at[1]<1&&Math.hypot(f.at[0],f.at[2])>9)[0]??beaver.folk.views.filter(f=>!(t&(1<<f.id)))[0];return{id:f.id,x:f.at[0],z:f.at[2]}})()');
      const r = Math.hypot(w.x, w.z), k = (r + 1.5) / r; await h.at(w.x * k, w.z * k, Math.atan2(w.x - w.x * k, w.z - w.z * k)); await h.wait(500); const i_ = `beaver.quests.interests().find(q=>q.id==='secret-${w.id}')`; if (!await run(p, `!!${i_}`)) { if (tries++ < 14) i--; continue; } await run(p, `beaver.show(${i_})`); if (!i) await h.snap('ask'); const told = await run<number>(p, 'beaver.quests.log.on["everybodys-secret"]?.n??0'); await run(p, `beaver.pick('sit')`);
      // Whoever is nearest tells. That may be somebody else, if the first one walks on.
      await h.until(`(beaver.quests.log.on["everybodys-secret"]?.n??0)>${told} || beaver.quests.log.done["everybodys-secret"]`, 12_000, `${w.id} or another to tell`); await h.wait(700); if (!i) h.funny('everybodys-secret'); if (i < 3) await h.snap(`told-${w.id}`); await run(p, 'beaver.me.sitting=false');
    }
    await done(h, 'everybodys-secret'); await h.wait(500); await h.snap('end');
  },
  async 'ear-to-the-tree'(h) {
    const { p } = h; for (const [id, x, z, y] of [['shells', 40, 207, 0], ['giant', -226, 496.5, 88]] as const) if (!await run(p, `beaver.quests.log.know.includes('${id}')`)) { await h.at(x, z, 3.1, 0, y || undefined); await h.answer('Look closer'); await h.until(`beaver.quests.log.know.includes('${id}')`, 4000); await h.wait(400); await h.snap(`clue-${id}`); }
    const n = await run<number>(p, `beaver.quests.log.know.filter(k=>k!=='ear'&&k!=='below').length`); console.log('clues', n); if (n < 5) { console.log('play the story quests first'); return; }
    await h.at(-1.6, -12.2, 2.9); await h.wait(900); await h.snap('ask'); await h.answer(); await h.until('beaver.quests.log.on["ear-to-the-tree"]'); await h.wait(200); await h.answer('ear'); await h.until('beaver.quests.ending.on', 12_000, 'the ending'); h.began = Date.now();
    await h.wait(5500); await h.snap('listen'); for (const [i, s] of [6500, 8200, 8200, 8200, 8200, 8200].entries()) { await h.wait(s); await h.snap(`line-${i}`); } await h.until('!beaver.quests.ending.on', 20_000, 'the end'); await h.wait(700); await h.snap('after');
  },
  async 'count-to-eight'(h) {
    await h.at(-16, 640, 0.1, 0, -15); await h.wait(900); await h.snap('ask'); await h.answer(); await h.until('beaver.quests.log.on["count-to-eight"]'); await h.wait(400); await h.tail(500); h.began = Date.now(); await h.wait(3200); await h.snap('four'); await done(h, 'count-to-eight'); h.funny('count-to-eight'); await h.wait(500); await h.snap('eight'); await h.wait(1300); await h.snap('rings');
  },
} satisfies Record<string, Play>);
Object.assign(PLAYS, {
  async ui(h) {
    const { p } = h; await h.at(-8, 212, 2.6); await h.wait(700); await run(p, `beaver.quests.send({do:'accept',id:'hill-jetty'})`); await h.wait(900); await h.snap('led');
    if (h.phone) await p.locator('.pegs .map').tap(); else await p.keyboard.press('KeyM'); await p.waitForFunction('!document.querySelector(".map-card")?.textContent.startsWith("Drawing")', undefined, { timeout: 30_000 }); await h.wait(700); await h.snap('map'); await run(p, `beaver.quests.map.zoomTo(1.1)`); await h.wait(200);
    const pin = p.locator('.pin.todo').first(); await pin.dispatchEvent('click'); await h.wait(300); await h.snap('map-pin'); await run(p, `(()=>{const m=beaver.quests.map;m.zoomTo(.01)})()`); await h.wait(300); await h.snap('map-whole'); await p.locator('.map-card .peg').dispatchEvent('click'); await h.wait(500); assert.ok(await run(p, '!!beaver.lead'));
    await run(p, 'beaver.open("journal")'); await h.wait(500); await h.snap('book'); for (const t of ['know', 'been', 'pocket']) { await p.locator(`[data-k=tab-${t}]`).dispatchEvent('click'); await h.wait(500); await h.snap(`book-${t}`); }
    const wear = p.locator('.pocket .peg').first(); if (await wear.count()) { await wear.dispatchEvent('click'); await h.wait(400); await run(p, 'beaver.open(null)'); await run(p, 'beaver.look([beaver.me.at.x-1.4,beaver.me.at.y+1.5,beaver.me.at.z+2.2],[beaver.me.at.x,beaver.me.at.y+1,beaver.me.at.z],3)'); await run(p, 'beaver.me.yaw=-.5'); await h.wait(900); await h.snap('worn'); }
    await run(p, 'beaver.open(null)');
  },
} satisfies Record<string, Play>);
Object.assign(PLAYS, {
  async 'the-long-log'(h) {
    const { p } = h, top = runAt(0), [x, y, z] = CREEK.points[CREEK.points.length >> 1]!; await h.at(x, z, Math.atan2(top.x - x, top.z - z), 0, y); await h.wait(1500); await h.snap('ask'); await h.answer('Climb on'); await h.until('!!beaver.quests.log.on["the-long-log"]'); h.began = Date.now(); await h.wait(1500); await h.snap('on-it');
    // Lean and hop like somebody who looks ahead, but walk into the first stone on purpose.
    await run(p, `(()=>{const g=beaver,a=g.quests.acts.find(q=>'ride' in q),S=${JSON.stringify(STONES)};window.leaning=setInterval(()=>{const r=a.ride;if(!r)return;const q=S.find(k=>k.s>r.s-1&&k.s<r.s+13);let x=0;if(q&&q!==S[0]){if(Math.abs(r.side-q.side)<.75)x=Math.sign(r.side-q.side||1);if(q.s-r.s<r.v*.42&&q.s>r.s)g.jump();}else x=q===S[0]?Math.max(-1,Math.min(1,(q.side-r.side)*3)):-r.side;if(Math.abs(r.side)>.85)x=-Math.sign(r.side);Object.defineProperty(g.input,'axis',{configurable:true,get:()=>({x,y:0})});},50)})()`);
    await h.until(`beaver.quests.acts.find(q=>'ride' in q).ride?.hit===0`, 20_000, 'the first stone'); h.funny('the-long-log'); await h.wait(150); await h.snap('bump');
    for (const [i, s] of [0.15, 0.27, 0.42, 0.6, 0.78, 0.94].map((k) => Math.round(k * RUN_LENGTH)).entries()) { await h.until(`(beaver.quests.acts.find(q=>'ride' in q).ride?.s??0)>${s}`, 60_000, `${s} metres`); await h.snap(`down-${i}`); }
    await done(h, 'the-long-log').catch(async () => { await h.until('!!beaver.quests.log.done["the-long-log"]', 40_000); }); await run(p, 'clearInterval(window.leaning);delete beaver.input.axis'); await h.wait(1700); await h.snap('in-the-dam'); assert.equal(await run(p, 'beaver.quests.world.dam.length'), 1);
    await h.at(6, 429.5, 2.6, 0, 15); await h.wait(1500); await h.snap('board');
    // What everybody will see on the evening the last one is in. Drawn here from a made-up count, never sent anywhere.
    await run(p, `beaver.quests.setWorld({...beaver.quests.world,dam:Array(52).fill('a beaver'),lake:beaver.link.now-1e7})`); await h.at(-60, 372, 1.6); await h.wait(700); await run(p, 'beaver.look([-70,22,320],[4,-3,420],4)'); await h.wait(2500); await h.snap('mended-and-full'); await run(p, 'beaver.quests.hello()'); await h.wait(600);
  },
} satisfies Record<string, Play>);
Object.assign(PLAYS, { async memory(h) { const { p } = h; p.on('crash', () => console.log('CRASH after', Math.round((Date.now() - h.began) / 1000))); await h.at(0.5, 201, -1, 0, -0.1); for (let i = 0; i < 9; i++) await h.walk(-2.76, 202.93, 0.5, 5000); console.log(await run(p, 'JSON.stringify([performance.now(),beaver.me.at.toArray()])')); } } satisfies Record<string, Play>);
/** Set B. */
Object.assign(PLAYS, {
  async 'the-race'(h) {
    await h.at(-8.4, 210.4, -2.7); await h.wait(900); await h.snap('ask'); await h.answer(); await h.until('beaver.quests.log.on["the-race"]'); h.began = Date.now(); await h.answer('Sit down').catch(() => undefined); await h.wait(6500); h.funny('the-race'); await h.snap('early'); await h.wait(9000); await h.snap('late'); await done(h, 'the-race'); await h.wait(500); await h.snap('end');
  },
  async 'after-you'(h) {
    await h.at(-108.6, 204.2, -1.9); await h.wait(900); h.funny('after-you'); await h.snap('ask'); await h.answer(); await h.until('beaver.quests.log.on["after-you"]'); await h.wait(200); await h.answer('Lie down'); await h.wait(3600); await h.snap('comes'); await h.wait(1700); await h.snap('over'); await done(h, 'after-you'); await h.wait(500); await h.snap('end');
  },
  async 'everybodys-hats'(h) {
    const { p } = h; await h.at(239, 556, 2, 0, 57); await h.wait(900); await h.snap('ask'); await h.answer(); await h.until('beaver.quests.log.on["everybodys-hats"]'); h.began = Date.now();
    const c = COLUMNS[3]!; await h.at(c.x, c.z, 0, 6, 50); await h.jump(); await h.wait(700); await h.snap('rising'); await h.until('beaver.me.at.y>62.5', 9000, 'the wind to lift us'); h.funny('everybodys-hats'); await h.walk(246, 552, 4, 9000); await done(h, 'everybodys-hats'); await h.wait(300); await h.snap('caught'); void p;
  },
  async 'ice-opinions'(h) {
    const { p } = h; await h.at(-127, 521, 2.6, 0, 41); await h.wait(900); await h.snap('ask'); await h.answer(); await h.until('beaver.quests.log.on["ice-opinions"]'); h.began = Date.now();
    for (let i = 0; i < 6 && (await h.step('ice-opinions')) !== 99; i++) {
      await h.at(-125, 519, 2.4, 0, 41); await h.walk(-123.6, 517.4, 0.3, 2500); await h.until('beaver.me.inAir', 3000, 'the stump'); await run(p, 'window.goal=null;beaver.me.vel.x=-1.6;beaver.me.vel.z=.9'); await h.until('beaver.me.vel.y<-4 && beaver.me.at.y<46.2', 5000, 'the way down'); await h.tail(60); if (!i) await h.snap('belly-first'); await h.wait(700); h.funny('ice-opinions'); await h.snap(`flop-${i}`); await h.wait(700);
    }
    await done(h, 'ice-opinions'); await run(p, 'beaver.look([-124,44,525],[-128,41.4,520],3)'); await h.wait(1100); await h.snap('end');
  },
  async 'bored-echo'(h) {
    const { p } = h; await h.at(286, 450.5, 3); await h.wait(900); await h.snap('ask'); await h.answer(); await h.until('beaver.quests.log.on["bored-echo"]'); await h.wait(1500); h.funny('bored-echo'); await h.snap('listens'); const beats = await run<number[]>(p, 'beaver.quests.world.echo.beats'); await knock(h, beats); await h.until('beaver.quests.log.on["bored-echo"]?.s===1', 5000); await h.wait(1500); await knock(h, [0, 1, 2, 3]); await h.wait(2200); await h.snap('too-even'); await h.wait(600); await knock(h, [0, 0.5, 1, 2.5, 3]); await done(h, 'bored-echo'); await h.wait(500); await h.snap('end'); assert.deepEqual(await run(p, 'beaver.quests.world.echo.beats'), [0, 0.5, 1, 2.5, 3]);
  },
  async 'big-snore'(h) {
    const { p } = h; await h.at(-255, 541, -Math.PI / 2); await h.wait(1200); await h.snap('ask'); await h.answer(); await h.until('beaver.quests.log.on["big-snore"]'); h.began = Date.now(); const calm = 'beaver.link.now%5200>2300', blows = 'beaver.link.now%5200<900';
    await h.until(blows); await h.wait(900); await h.snap('blown'); h.funny('big-snore');
    for (let i = 0; i < 9 && (await h.step('big-snore')) < 1; i++) { await h.until(calm + ' && beaver.link.now%5200<2900', 7000); await h.walk(-261, 540, 0.8, 2500); await h.hold(true); if (i === 1) await h.snap('holds-on'); await h.until(calm + ' && beaver.link.now%5200<2900', 7000); await h.hold(false); await h.wait(450); }
    // Whoever holds on long enough beside her does the rest in the same breath.
    await h.until('beaver.quests.log.on["big-snore"]?.s===1||!!beaver.quests.log.done["big-snore"]', 3000, 'the back of the cave'); await run(p, 'beaver.look([-257.2,58.6,541.2],[-262,57.4,539.9],3)'); await h.wait(1200); await h.snap('her-room'); if ((await h.step('big-snore')) !== 99) { await h.until(calm); await h.hold(true); await done(h, 'big-snore'); await h.hold(false); } await run(p, 'beaver.look([-259.4,58.2,540.8],[-262,57.2,539.9],3)'); await h.wait(1200); await h.snap('end');
  },
  async bees(h) {
    const { p } = h; await h.at(62, 170, 1.2); await h.wait(900); await h.snap('ask'); await h.answer(); await h.until('beaver.quests.log.on.bees'); h.began = Date.now(); await h.until('beaver.quests.hands.some(d=>d.v.kind==="bees")', 4000, 'the swarm to like us'); await h.wait(500); await h.snap('they-like-you');
    await h.walk(90, 178, 1.5, 9000); await h.snap('race'); h.funny('bees'); await h.until('beaver.quests.props.all.get("the-bees").v.now.s!=="go"', 6000);
    // Along the road at walking pace: a couple of seconds, a breath, on. If they fly off after all, we go and fetch them.
    const road = ROADS[3]!, from = Date.now(); let races = 0, was = [0, 0];
    for (let k = 0; k < 160 && (await h.step('bees')) !== 99; k++) {
      const w = await run<{ x: number; z: number; mine: boolean; bx: number; bz: number }>(p, '(()=>{const d=beaver.quests.props.all.get("the-bees"),s=d.v.now;return{x:beaver.me.at.x,z:beaver.me.at.z,mine:s.s==="held",bx:d.at.x,bz:d.at.z}})()');
      if (!w.mine) { races++; await h.walk(w.bx, w.bz, 2.5, 1500); await h.wait(500); continue; }
      let i = 0; for (let q = 0; q < road.length; q++) if (Math.hypot(road[q]![0] - w.x, road[q]![1] - w.z) < Math.hypot(road[i]![0] - w.x, road[i]![1] - w.z)) i = q;
      // Up against a railing: back to the middle of the road first, as anybody would.
      const stuck = Math.hypot(w.x - was[0]!, w.z - was[1]!) < 0.8; was = [w.x, w.z];
      const to = road[stuck ? i : Math.min(road.length - 1, i + 3)]!; await h.walk(to[0], to[1], 0.6, 2500); await h.wait(550); if (k === 14) await h.snap('along');
    }
    console.log('bees at the maple after', Math.round((Date.now() - from) / 1000), 's, fetched', races); await done(h, 'bees');
    // They let go of us, line up, go in one by one, and the hive lights up.
    await h.until('beaver.quests.props.all.get("the-bees").v.now.s==="rest"', 3000); await h.wait(1700); await h.snap('line-up'); await h.wait(1900); await h.snap('going-in'); await h.wait(3300); await h.snap('all-in'); await h.wait(3500); await h.snap('end');
  },
  async 'see-saw'(h) {
    const { p } = h; await h.at(3.4, 433.6, 1.5, 0, 15); await h.wait(900); h.funny('see-saw'); await h.snap('ask'); await h.answer(); await h.until('beaver.quests.log.on["see-saw"]');
    for (const s of ['round-stone', 'flat-stone']) { const q = await at(h, `see-saw:${s}`); await h.at(q.x + 1.3, q.z, -1.6, 0, 15); await h.answer('Pick it up'); await h.until(`beaver.quests.props.all.get("see-saw:${s}").v.now.s==="held"`, 4000); await h.at(s === 'round-stone' ? 6.6 : 7.4, 433.4, 1.5, 0, 15); await h.wait(400); await h.tail(60); await h.wait(500); if (s === 'round-stone') await h.snap('one-stone'); }
    await h.until('(beaver.quests.n.get("see-saw")??0)>1.5', 8000, 'the toad to rise'); await h.snap('rises'); await done(h, 'see-saw'); await h.wait(900); await h.snap('flung');
  },
} satisfies Record<string, Play>);
