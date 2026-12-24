// Getting about in the far valley, filmed: the clock is stopped and moved on by hand, so a picture every tenth of a second really is one.
//   node tools/play.ts slide | leaf | sling | skim | cloud [--phone]     strips of pictures
//   node tools/play.ts feet [--phone]                                      two browsers see each other slide, glide, fly, and come along by the paw
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import type { Page } from 'playwright-core';
import { groundHeight } from '../shared/plan.ts';
import { THROWS } from '../shared/slings.ts';
import { ROADS } from '../shared/wilds.ts';
import { COLUMNS } from '../shared/wind.ts';

export const FEET = ['slide', 'leaf', 'sling', 'skim', 'cloud', 'feet', 'come'];
/** A grassy bank in the south-east. */
const TURF = [114, 372, 3.11] as const;
const run = <T>(p: Page, js: string) => p.evaluate(js) as Promise<T>;
export const grown = (p: Page) => p.waitForFunction('beaver.town.wilds?.built', undefined, { timeout: 90_000 });
/** Stand somewhere, looking some way, with the camera behind. */
export async function stand(p: Page, x: number, z: number, yaw: number, up = 0): Promise<void> {
  await run(p, `(()=>{const b=beaver;b.link.send({t:'place',where:null});b.me.place(${x},b.town.walk.floor(${x},${z},${groundHeight(x, z) + 1}).y+${up},${z},${yaw});b.eye.yaw=${yaw};b.eye.pitch=0.2;b.eye.cut();b.show(null);})()`);
}
const stop = (p: Page) => run(p, 'beaver.stage.gl.setAnimationLoop(null)');
const go = (p: Page) => run(p, 'beaver.stage.start()');
/** Move the clock on, in even sixtieths. */
const on = (p: Page, seconds: number) => run(p, `(()=>{for(let i=0;i<${Math.round(seconds * 60)};i++)beaver.stage.step(1/60)})()`);
const facts = (p: Page) => run<{ mode: string; at: number[]; speed: number; above: number; label: string; jump: string }>(p, `({mode:beaver.me.mode,at:beaver.me.at.toArray().map(v=>+v.toFixed(1)),speed:+beaver.me.speed.toFixed(1),above:+beaver.me.above.toFixed(1),label:document.querySelector('#grip .name')?.textContent,jump:document.querySelector('.jump .now')?.textContent})`);

/** Whole frames counted, shadows included, at the crossroads and between the pillars. */
async function draws(p: Page): Promise<unknown> {
  const out: Record<string, number[]> = {};
  for (const [name, x, z] of [['crossroads', -8, 228], ['pillars', 205, 505]] as const) {
    await stand(p, x, z, Math.PI); await p.waitForTimeout(600);
    out[name] = await run(p, `(()=>{const g=beaver,i=g.stage.gl.info,all=[g.town.slings.group,g.town.wind.group,g.feet.flurry.mesh,g.feet.leaves.mesh],count=()=>{i.autoReset=false;i.reset();g.stage.step(1/60);const n=i.render.calls;i.autoReset=true;return n;};count();const on=count();const homes=all.map(o=>o.parent);all.forEach(o=>o.removeFromParent());const off=count();all.forEach((o,k)=>homes[k].add(o));return [on,off];})()`);
  }
  return out;
}

async function film(p: Page, out: string, name: string, shots: number, gap: number, cols: number, act: (i: number) => Promise<void> | void = () => {}): Promise<string[]> {
  const files: string[] = [], modes: string[] = [];
  for (let i = 0; i < shots; i++) {
    await act(i); await on(p, gap);
    const f = await facts(p), file = join(out, `${name}-${String(i).padStart(2, '0')}.png`);
    await p.screenshot({ path: file }); files.push(file); modes.push(f.mode);
    if (i % 4 === 0) console.log(name, i, JSON.stringify(f));
  }
  execFileSync(process.execPath, ['tools/sheet.ts', join(out, `${name}.png`), String(cols), ...files]);
  console.log(join(out, `${name}.png`));
  return modes;
}

export async function feetScene(scene: string, a: Page, out: string, phone: boolean, quiet: (p: Page) => Promise<void>, join_: (name: string, query?: string) => Promise<Page>, snap: (p: Page, name: string) => Promise<void>): Promise<void> {
  const cols = phone ? 8 : 4, key = async (p: Page, k: string, down: boolean) => { if (down) await p.keyboard.down(k); else await p.keyboard.up(k); }, tap = async (p: Page, k: string) => { await p.keyboard.down(k); await p.keyboard.up(k); };
  await quiet(a);
  await run(a, `beaver.save.done.push('looks','log','light','jump-key','tail-key','intro-1');beaver.askAt=1e9;beaver.taught=true`);
  await grown(a);
  console.log('slings built in', await run(a, `+performance.getEntriesByName('build-slings')[0].duration.toFixed(1)`), 'ms; draws with everything of ours on and off:', JSON.stringify(await draws(a)));
  if (scene === 'slide') {
    const road = [...ROADS[4]!].reverse(), [x, z] = road[2]!, [nx, nz] = road[4]!;
    await stand(a, x, z, Math.atan2(nx - x, nz - z)); await stop(a); await on(a, 0.6);
    await key(a, 'KeyW', true); await on(a, 0.5);
    let modes = await film(a, out, 'start', 16, 0.1, cols, async (i) => { if (i === 1) await tap(a, 'KeyF'); });
    assert.ok(modes.includes('slide'), 'a press at the top is a slide'); await key(a, 'KeyW', false);
    await film(a, out, 'groove', 16, 1.1, cols);
    await on(a, 4); await film(a, out, 'close', 12, 0.1, cols, async (i) => { if (i === 3) await key(a, 'KeyA', true); if (i === 7) { await key(a, 'KeyA', false); await tap(a, 'Space'); } });
    // Straight down the west face, steering by hand, then the brake.
    await stand(a, -262, 512, -1.2); await on(a, 0.4); await tap(a, 'KeyF'); await on(a, 1.2);
    await film(a, out, 'face', 12, 0.2, cols, async (i) => { if (i === 4) await key(a, 'KeyD', true); if (i === 8) await key(a, 'KeyD', false); });
    await stand(a, -150, 446, 2); await on(a, 0.4); await key(a, 'KeyW', true); await on(a, 0.3); await tap(a, 'KeyF'); await key(a, 'KeyW', false); await on(a, 1.5);
    modes = await film(a, out, 'stop', 16, 0.1, cols, async (i) => { if (i === 1) await key(a, 'KeyF', true); });
    await key(a, 'KeyF', false); console.log(modes.join(' '));
    // The same thing on red leaves and on turf.
    for (const [name, sx, sz, yaw] of [['leaves', 236, 176, -1.6], ['turf', TURF[0], TURF[1], TURF[2]]] as const) { await stand(a, sx, sz, yaw); await on(a, 0.4); await key(a, 'KeyW', true); await on(a, 0.9); await tap(a, 'KeyF'); await key(a, 'KeyW', false); await on(a, 0.3); await film(a, out, name, 8, 0.2, cols); }
  }
  if (scene === 'leaf') {
    await stand(a, 246, 552, Math.PI * 1.25); await stop(a); await on(a, 0.5); await key(a, 'KeyW', true); await on(a, 2.35);
    let opened = false; const modes = await film(a, out, 'open', 16, 0.1, cols, async () => { if (!opened && (await facts(a)).jump) { opened = true; await tap(a, 'Space'); } });
    assert.ok(modes.includes('glide')); await key(a, 'KeyW', false);
    await film(a, out, 'steer', 12, 0.3, cols, async (i) => { if (i === 2) await key(a, 'KeyA', true); if (i === 6) { await key(a, 'KeyA', false); await key(a, 'KeyD', true); } if (i === 10) await key(a, 'KeyD', false); });
    const c = COLUMNS[2]!; await stand(a, c.x, c.z, 0.4, 7); await on(a, 0.3); await tap(a, 'Space'); await film(a, out, 'wind', 12, 0.6, cols);
    await tap(a, 'Space'); await film(a, out, 'let-go', 8, 0.2, cols);
    // In town it stays shut, and somebody says why.
    await stand(a, -6, 20, 0, 9); await on(a, 0.3); await tap(a, 'Space'); await on(a, 0.2); assert.equal(await run(a, 'beaver.me.leaf'), false); await snap(a, 'no-wings');
  }
  if (scene === 'sling') {
    const q = THROWS.find((t) => t.sling.id === 'to-olddam')!, [x, z] = q.sling.from;
    await stand(a, x - 1.6, z - 0.6, q.yaw); await go(a); await a.waitForFunction('beaver.current?.id==="sling-to-olddam"', undefined, { timeout: 8000 }); await a.waitForTimeout(500); await snap(a, 'offered');
    if (phone) await a.locator('.note:not(.gone) .peg').first().tap(); else await a.keyboard.press('KeyE');
    await stop(a); await film(a, out, 'nest', 16, 0.1, cols); await film(a, out, 'twang', 12, 0.1, cols); await film(a, out, 'flight', 16, 0.28, cols);
    const modes = await film(a, out, 'landing', 16, 0.1, cols); assert.ok(modes.includes('flop') || modes.includes('shake'), modes.join());
    const [ax, , az] = (await facts(a)).at as [number, number, number]; assert.ok(Math.hypot(ax - q.to[0], az - q.to[2]) < 4, 'landed in the heap');
    const t = THROWS.find((h) => h.pond)!; await stand(a, t.from[0], t.from[2], t.yaw); await run(a, `beaver.me.sitIn(${JSON.stringify(t)})`); await on(a, 1.5 + t.time - 1.1); await film(a, out, 'pond', 12, 0.15, cols);
  }
  if (scene === 'skim') {
    // Down the north side of Whitetooth into the pools of Sogwood, fast enough to skip.
    await stand(a, -237, 404, -3.04); await stop(a); await on(a, 0.2); await tap(a, 'KeyF');
    let first = -1; for (let i = 0; i < 160 && first < 0; i++) { await on(a, 0.1); if (await run(a, 'beaver.me.sliding?.skims>0')) first = i; }
    assert.ok(first >= 0, 'never skipped'); console.log('first skip after', first / 10, 's', JSON.stringify(await facts(a)));
    await film(a, out, 'skip', 24, 0.1, cols);
  }
  if (scene === 'cloud') {
    await stand(a, 6, 648, 0); await stop(a); await on(a, 0.3); await key(a, 'KeyW', true); await on(a, 1.2); await key(a, 'KeyW', false);
    await film(a, out, 'fall', 12, 0.25, cols); await film(a, out, 'carried', 20, 0.45, cols);
    await go(a); await a.waitForFunction('beaver.me.state==="free"', undefined, { timeout: 15000 }); await a.waitForTimeout(400); await snap(a, 'home');
  }
  if (scene === 'feet') await together(a, await join_('b', phone ? 'q=low' : ''), out, phone, quiet, snap);
  if (scene === 'come') await comeToMe(a, join_, phone, quiet, snap);
}

/** Two real browsers. One moves; the other writes down where it sees them, every frame, and nothing may jump. */
async function together(a: Page, b: Page, out: string, phone: boolean, quiet: (p: Page) => Promise<void>, snap: (p: Page, name: string) => Promise<void>): Promise<void> {
  await b.waitForFunction('window.beaver?.town.built', undefined, { timeout: 60_000 }); await quiet(b); await grown(b);
  for (const p of [a, b]) await run(p, `beaver.save.done.push('looks','log','light','jump-key','tail-key');beaver.askAt=1e9;beaver.taught=true`);
  const watch = `(()=>{const o=[...beaver.others.all.values()][0];const w=window.seenPath=[];let last=performance.now();const f=()=>{const n=performance.now();w.push([n-last,o.at.x,o.at.y,o.at.z,o.mode,o.shown,o.late]);last=n;window.watching=requestAnimationFrame(f)};f();})()`;
  const verdict = async (name: string, top: number): Promise<void> => {
    const r = await run<{ frames: number; worst: number; modes: string[]; late: number; far: number }>(b, `(()=>{cancelAnimationFrame(window.watching);const w=window.seenPath;let worst=0,far=0,when=null;for(let i=2;i<w.length;i++){const d=Math.hypot(w[i][1]-w[i-1][1],w[i][2]-w[i-1][2],w[i][3]-w[i-1][3]);far+=d;const v=d/(Math.max(w[i][0],14)/1000);if(v>worst){worst=v;when=w.slice(i-2,i+2).map(q=>q.map(n=>typeof n==='number'?+n.toFixed(1):n).join(' '));}}return {frames:w.length,worst:+worst.toFixed(1),far:+far.toFixed(0),modes:[...new Set(w.map(q=>q[4]))],late:+Math.max(...w.map(q=>q[6])).toFixed(2),when}})()`);
    console.log(name, 'as b sees it', JSON.stringify(r)); assert.ok(r.worst < top, `${name}: b saw a jump of ${r.worst} m/s`);
  };
  // A slide past somebody standing by the road.
  const road = [...ROADS[4]!].reverse(), [x, z] = road[60]!, [nx, nz] = road[61]!, [wx, wz] = road[66]!, [vx, vz] = road[67]!, side = Math.atan2(vx - wx, vz - wz) + Math.PI / 2;
  await stand(b, wx + Math.sin(side) * 3.4, wz + Math.cos(side) * 3.4, side + Math.PI + 0.7); await stand(a, x, z, Math.atan2(nx - x, nz - z)); await b.waitForTimeout(900); await run(b, watch);
  await a.keyboard.down('KeyW'); await a.waitForTimeout(500); await a.keyboard.press('KeyF'); await a.keyboard.up('KeyW');
  for (let i = 0; i < 6; i++) { await b.waitForTimeout(260); await snap(b, `b-sees-slide-${i}`); }
  await a.waitForTimeout(1200); assert.equal(await run(a, 'beaver.me.mode'), 'slide'); await verdict('slide', 45);
  // Under a leaf from the highest step.
  await stand(b, 232, 566, 0.6); await stand(a, 246, 552, 2.2); await b.waitForTimeout(1200);
  await run(a, `(()=>{beaver.me.place(246,beaver.town.walk.floor(246,552,60).y+8,552,-2.2);beaver.eye.yaw=-2.2})()`); await a.waitForTimeout(350); await run(b, watch); await a.keyboard.press('Space');
  for (let i = 0; i < 5; i++) { await b.waitForTimeout(350); await run(b, `(()=>{const o=[...beaver.others.all.values()][0];beaver.look([232,60,570],o.at.toArray(),2)})()`); await b.waitForTimeout(120); await snap(b, `b-sees-leaf-${i}`); }
  assert.equal(await run(a, 'beaver.me.mode'), 'glide'); await verdict('leaf', 40); assert.ok(await run(b, `window.seenPath.some(q=>q[4]==='glide')`));
  // A sling goes over their head.
  const q = THROWS.find((t) => t.sling.id === 'to-olddam')!; await stand(b, q.from[0] + 4.5, q.from[2] - 1.5, q.yaw + 0.5); await stand(a, q.from[0], q.from[2], q.yaw); await b.waitForTimeout(1200); await run(b, watch);
  await run(a, `beaver.me.sitIn(${JSON.stringify(q)})`); await b.waitForTimeout(1000); await snap(b, 'b-sees-nest');
  for (let i = 0; i < 7; i++) { await b.waitForTimeout(240); await run(b, `(()=>{const o=[...beaver.others.all.values()][0];const e=beaver.me.at;beaver.look([e.x,e.y+1.6,e.z],o.at.toArray(),2)})()`); await snap(b, `b-sees-sling-${i}`); }
  await a.waitForTimeout(3600); await verdict('sling', 110); assert.ok(await run(b, `window.seenPath.some(q=>q[4]==='fling')`));
  // Far away now: b does not draw them, only a light.
  await b.waitForTimeout(2500); const far = await run<{ shown: boolean; far: number; late: number; every: number }>(b, `(()=>{const o=[...beaver.others.all.values()][0];beaver.look([${q.from[0]},${q.from[1] + 14},${q.from[2]}],o.at.toArray(),3);return {shown:o.shown,far:+o.far.toFixed(0),late:+o.late.toFixed(2),every:beaver.link.every}})()`);
  await b.waitForTimeout(700); await snap(b, 'b-sees-a-lantern'); console.log('far away', JSON.stringify(far)); assert.ok(!far.shown && far.far > 150);
  // Go to them, take a paw, and be pulled along.
  await run(b, `beaver.link.send({t:'meet-go',to:[...beaver.others.all.keys()][0]})`); await b.waitForFunction('beaver.me.at.distanceTo([...beaver.others.all.values()][0].at)<9', undefined, { timeout: 8000 }); await snap(b, 'gone-to-them');
  await stand(a, x, z, Math.atan2(nx - x, nz - z)); await b.waitForTimeout(500); await run(b, `beaver.link.send({t:'meet-go',to:[...beaver.others.all.keys()][0]})`); await b.waitForTimeout(1500);
  await run(a, `beaver.holdOut([...beaver.others.all.keys()][0])`); await b.waitForFunction(`beaver.current?.kind==='paw'`, undefined, { timeout: 5000 }); await run(b, `beaver.pick('yes')`); await a.waitForFunction('!!beaver.paw', undefined, { timeout: 5000 });
  await a.keyboard.down('KeyW'); await a.waitForTimeout(500); await a.keyboard.press('KeyF'); await a.keyboard.up('KeyW'); await a.waitForTimeout(1600); await snap(a, 'a-pulls-b'); await snap(b, 'b-comes-along');
  const pair = await run<{ mode: string; gap: number }>(b, `({mode:beaver.me.mode,gap:+beaver.me.at.distanceTo([...beaver.others.all.values()][0].at).toFixed(2)})`); console.log('by the paw', JSON.stringify(pair)); assert.equal(pair.mode, 'slide'); assert.ok(pair.gap < 3);
  void out; void phone;
}

/** One tap makes a link. A stranger opens it and lands beside you. Then you go, and the next one lands where you stood. */
async function comeToMe(a: Page, join_: (name: string, query?: string) => Promise<Page>, phone: boolean, quiet: (p: Page) => Promise<void>, snap: (p: Page, name: string) => Promise<void>): Promise<void> {
  await stand(a, -216, 503, 2.4); await a.waitForTimeout(900);
  await run(a, `Object.defineProperty(navigator,'share',{value:undefined,configurable:true});Object.defineProperty(navigator,'clipboard',{value:{writeText:t=>{window.copied=t;return Promise.resolve()}},configurable:true})`);
  const people = a.locator('.people-peg'); if (phone) await people.tap(); else await people.click(); await a.waitForTimeout(500); await snap(a, 'paw-menu');
  const button = a.getByRole('button', { name: 'Come to me', exact: true }); if (phone) await button.tap(); else await button.click(); await a.waitForTimeout(600); await snap(a, 'link-made');
  const text = await run<string>(a, 'window.copied'); console.log(text); assert.match(text, /^Come to me at the top of Whitetooth in Nearly\. http/);
  const query = new URL(text.slice(text.indexOf('http'))).search.slice(1); assert.ok(!query.includes('key'));
  const b = await join_('b', query); await b.waitForFunction('window.beaver?.meeting.called', undefined, { timeout: 30_000 }); await b.waitForTimeout(600); await snap(b, 'called');
  await b.waitForFunction('window.beaver?.arrival.ready', undefined, { timeout: 60_000 }); await b.keyboard.press('Space');
  await b.waitForFunction('beaver.me.at.distanceTo([...beaver.others.all.values()][0].at)<9', undefined, { timeout: 60_000 }); await b.waitForTimeout(900); await snap(b, 'landed-beside');
  assert.ok(!(await run<string>(b, 'location.search')).includes('come'));
  await a.close(); const c = await join_('c', query); await c.waitForFunction('window.beaver?.arrival.ready', undefined, { timeout: 60_000 }); await quiet(c);
  await c.waitForFunction('Math.hypot(beaver.me.at.x+216,beaver.me.at.z-503)<12', undefined, { timeout: 60_000 }); await c.waitForTimeout(700); await snap(c, 'where-they-stood');
}
