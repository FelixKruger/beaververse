// Play the real thing: a real server and one or two real browsers, driven by a small script. Muted, headless, tidy.
//   node tools/play.ts first        the opening, desktop, with pictures at every beat
//   node tools/play.ts first --phone
//   node tools/play.ts two          two people, one pond
//   node tools/play.ts leak         the dam leaks. Add alone, two, many or flood
//   node tools/play.ts door         bringing an AI, five ways. Add claude, chatgpt, code, borrow or nap for only one of them
import { giftScene } from './gift-scene.ts';
import { folkScene } from './folk-scene.ts';
import { flopScene } from './flop-scene.ts';
import { chromium } from 'playwright-core';
import type { Page } from 'playwright-core';
import { createInterface } from 'node:readline';
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { bundle } from './build.ts';
import { chatScene } from './chat-scene.ts';
import { meetScene } from './meet-scene.ts';
import { hiveScene } from './hive-scene.ts';
import { busyScene } from './busy-scene.ts';
import { damScene } from './dam.ts';
import { privateScene } from './private-scene.ts';
import { FEET, feetScene } from './feet-scene.ts';
import { deskScene, DESK_FIXTURE_KEY } from './desk-scene.ts';
import { doorScene } from './door-scene.ts';
import { homeScene } from './home-scene.ts';
import { questScene } from './quest-scene.ts';
import { leakScene } from './leak-scene.ts';

const root = resolve(import.meta.dirname, '..'), [scene = 'first', ...flags] = process.argv.slice(2), phone = flags.includes('--phone');
const out = join(root, 'artifacts/play', `${scene}${scene === 'leak' ? `-${flags.find((f) => !f.startsWith('--')) ?? 'alone'}` : ''}${phone ? '-phone' : ''}${flags.includes('--low') ? '-low' : flags.includes('--high') ? '-high' : ''}`), data = mkdtempSync(join(tmpdir(), 'beaver-play-'));
mkdirSync(out, { recursive: true });
await bundle();
const server = spawn(process.execPath, [scene === 'folk' ? 'tools/folk-server.ts' : 'server/main.ts'], { cwd: root, env: { ...process.env, ...(scene === 'desk' || scene === 'chat' || scene === 'homes' ? { FOLK_BRAIN: 'none', OWNER_KEY: DESK_FIXTURE_KEY, ARCHITECT_BRAIN: 'none' } : {}), HOST: '127.0.0.1', PORT: '0', DATA_DIR: data }, stdio: ['ignore', 'pipe', 'pipe'] });
server.stderr.on('data', (d) => process.stdout.write(`[server] ${d}`));
// Wait for this child to bind its own port. Another checkout may be running the same scene.
const port = await new Promise<number>((ok, fail) => {
  server.once('error', fail);
  server.once('exit', code => fail(new Error('Play server exited before starting: ' + code)));
  createInterface({ input: server.stdout }).on('line', line => {
    const match = /^Nearly is open at http:\/\/127\.0\.0\.1:(\d+)$/.exec(line);
    if (match) ok(Number(match[1]));
  });
});
const launch = () => chromium.launch({ channel: 'chrome', headless: true, args: ['--mute-audio', ...(scene === 'quests' ? ['--disable-audio-output'] : []), '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=user-gesture-required'] });
const browser = await launch();
let twoWave = false, twoArrival = false;
const problems: string[] = [], later: (() => void)[] = [];
async function join_(name: string, query = '', host = browser): Promise<Page> {
  const ctx = await host.newContext(phone ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true } : { viewport: { width: 1280, height: 720 } });
  const p = await ctx.newPage();
  if (scene === 'valley' && !phone) await p.setViewportSize({ width: 1920, height: 1080 });
  if (scene === 'valley' && flags.includes('--forward')) await p.addInitScript(() => {
    const proto = WebGL2RenderingContext.prototype, get = proto.getExtension;
    proto.getExtension = function (this: WebGL2RenderingContext, id: string) {
      return id === 'EXT_clip_control' ? null : Reflect.apply(get, this, [id]);
    } as typeof get;
  });
  if (scene === 'two') p.on('websocket', ws => ws.on('framereceived', event => {
    try { const m=JSON.parse(String(event.payload)); if(m.t==='wave')twoWave=true; if(m.t==='arrive' && m.who?.length)twoArrival=true; if(m.t==='no' && m.what==='slap')problems.push(`server refused slap: ${m.why}`); } catch { /* not a JSON room frame */ }
  }));
  if (scene === 'leak') p.on('websocket', ws => ws.on('framereceived', f => { const m = JSON.parse(String(f.payload)); if (m.t === 'no') console.log(name, 'refused', m.what, m.why); }));
  if (scene === 'dam') p.on('websocket', ws => { ws.on('framesent', f => { const m = JSON.parse(String(f.payload)); if (m.t === 'place') console.log(name, 'sent place', m.where); }); ws.on('framereceived', f => { const m = JSON.parse(String(f.payload)); if (m.t === 'no') console.log(name, 'refused', m.what, m.why); }); });
  p.on('pageerror', (e) => { problems.push(`${name}: ${e.message}`); console.log(`[${name} pageerror] ${(e.stack ?? e.message).slice(0, 900)}`); });
  p.on('console', (m) => { if (m.type() === 'error' && !((scene === 'log' || scene === 'leak') && /CONNECTION_REFUSED/.test(m.text()))) { problems.push(`${name}: ${m.text()}`); console.log(`[${name}] ${m.text().slice(0, 900)}`); } });
  await p.goto(`http://127.0.0.1:${port}/?${query}`);
  return p;
}
let n = 0;
const snap = async (p: Page, name: string) => { const f = join(out, `${String(n++).padStart(2, '0')}-${name}.png`); await p.screenshot({ path: f }); console.log(f); };
const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
const state = (p: Page) => p.evaluate(() => { const g = (window as never as { beaver: { phase: string; me: { mode: string; state: string; at: { x: number; y: number; z: number } }; rim: unknown[]; stage: { frameMs: number; gl: { info: { render: { calls: number; triangles: number } } } }; town: { built: boolean } } }).beaver; return { phase: g.phase, mode: g.me.mode, body: g.me.state, at: [g.me.at.x, g.me.at.y, g.me.at.z].map((v) => +v.toFixed(2)), rim: g.rim.length, built: g.town.built, ms: +g.stage.frameMs.toFixed(1) }; });
const built = (p: Page) => p.waitForFunction(() => (window as never as { beaver?: { town: { built: boolean } } }).beaver?.town.built, undefined, { timeout: 60000 });

try {
  if (scene === 'desk') await deskScene(browser, `http://127.0.0.1:${port}`, phone, snap);
  else if (scene === 'busy') await busyScene(browser, `http://127.0.0.1:${port}`, phone, snap);
  else if (scene === 'door') {
    const enter = async () => { const p = await join_('door', flags.includes('--low') ? 'q=low' : ''); await built(p); await p.waitForFunction('beaver.arrival.ready', undefined, { timeout: 60000 }); await p.evaluate('beaver.save.done.push("looks","jump-key","tail-key","light"); beaver.save.settings.sound=false; beaver.keep(); beaver.straightIn()'); await wait(700); return p; };
    await doorScene({ browser, base: `http://127.0.0.1:${port}`, phone, snap, only: flags.find((f) => !f.startsWith('--')), enter, restart: async () => {
      server.kill('SIGKILL'); await wait(600);
      const again = spawn(process.execPath, ['server/main.ts'], { cwd: root, env: { ...process.env, HOST: '127.0.0.1', PORT: String(port), DATA_DIR: data }, stdio: 'ignore' }); later.push(() => again.kill());
      for (let i = 0; i < 60 && !(await fetch(`http://127.0.0.1:${port}/health`).then((r) => r.ok, () => false)); i++) await wait(150);
    } });
  }
  else if (scene === 'hive') await hiveScene(browser, `http://127.0.0.1:${port}`, phone, snap);
  else {
  const t0 = performance.now(), a = await join_('a', (scene === 'valley' || scene === 'homes') ? 'shaders&q=' + (phone ? 'low' : 'high') : flags.includes('--low') ? 'q=low' : flags.includes('--high') ? 'q=high' : (scene === 'dam' || scene === 'hill' || scene === 'hill-pair') && phone ? 'q=low' : '');
  await a.waitForFunction(() => 'beaver' in window, undefined, { timeout: 30000 });
  console.log('first script running after', Math.round(performance.now() - t0), 'ms');
  await wait(500); await snap(a, 'gate');
  await built(a);
  await a.waitForFunction('beaver.arrival.ready', undefined, {timeout:60000});
  console.log('town built after', Math.round(performance.now() - t0), 'ms');
  if (scene === 'first') {
    await a.keyboard.down('Space'); await wait(1100); await snap(a, 'strain'); await a.keyboard.up('Space');
    for (const [ms, name] of [[250, 'open'], [1300, 'tunnel'], [1100, 'burst'], [1500, 'coil-1'], [2500, 'coil-2'], [3500, 'coil-3'], [3300, 'lip'], [900, 'air'], [900, 'splash'], [1300, 'surface'], [1400, 'ring'], [1700, 'plonk'], [1500, 'back'], [2400, 'thrown'], [2600, 'after']] as const) { await wait(ms); await snap(a, name); console.log(JSON.stringify(await state(a))); }
  }
  const quiet = async (p: Page) => { await p.waitForFunction('beaver.arrival.ready', undefined, {timeout:60000}); await p.keyboard.up('Space').catch(() => undefined); await p.evaluate(() => { const g = (window as never as { beaver: { slipIn(): void; phase: string } }).beaver; (g as unknown as { save: { done: string[] } }).save.done.push('looks'); if (g.phase === 'gate') g.slipIn(); }); await wait(600); };
  const run = <T>(p: Page, js: string) => p.evaluate(js) as Promise<T>;
  if (scene==='hill' || scene==='hill-pair') {
    await quiet(a);
    const second = scene === 'hill-pair' ? await launch() : null;
    try {
      const b = second ? await join_('b', phone ? 'q=low' : 'q=high', second) : null;
      if (b) { await built(b); await quiet(b); }
      await (await import('./hill-scene.ts')).hillScene(a,b,out,phone,flags);
    } finally { await second?.close(); }
  }
  if (scene === 'homes') await homeScene(a, phone, snap);
  if (scene === 'leak') await leakScene({ page: a, url: `http://127.0.0.1:${port}`, phone, only: flags.find((f) => !f.startsWith('--')), join: () => join_('b', flags.includes('--low') ? 'q=low' : ''), quiet, snap, restart: async () => {
    server.kill('SIGKILL'); await wait(600);
    const again = spawn(process.execPath, ['server/main.ts'], { cwd: root, env: { ...process.env, HOST: '127.0.0.1', PORT: String(port), DATA_DIR: data }, stdio: 'ignore' }); later.push(() => again.kill());
  } });
  if (scene === 'chat') await chatScene(a, await join_('b'), 'http://127.0.0.1:' + port, phone, quiet, snap);
  if (scene === 'meet') await meetScene(a, `http://127.0.0.1:${port}`, phone, () => quiet(a), snap);
  if (scene === 'valley') await (await import('./valley.ts')).valley(a, out, phone, flags, () => quiet(a));
  if (scene === 'gift') await giftScene(a,phone,snap);
  if (scene === 'flop') await flopScene(a, out, snap, () => join_('bank', phone ? 'q=low' : ''));
  if (scene === 'folk') await folkScene(a,`http://127.0.0.1:${port}`,out,()=>join_('b'),snap);
  if(scene==='notebook')await privateScene(a,`http://127.0.0.1:${port}`,scene,snap);
  if (scene === 'controls') {
    await quiet(a); await run(a, 'beaver.me.place(-2.6,0,12.4,Math.PI)'); await wait(800);
    const assert = (ok: unknown, message: string) => { if(!ok) throw new Error(message); };
    assert(await run(a,'beaver.light.group.visible'), 'light should be visible before a log');
    const target=a.locator('.light-target'); await target.hover({force:true}); await snap(a,'light-hover');
    if(phone) await target.tap({force:true}); else await target.click({force:true}); await wait(500); assert(await run(a,'beaver.current?.id==="my-light"'),'a click on the light asks what you would like'); await snap(a,'light-asks');
    const choose=(label:string)=>{const b=a.getByText(label,{exact:true});return phone?b.tap():b.click();};
    // A moving eyelet used to resize the paper and switch sides recursively.
    assert(await a.locator('.note.tied:not(.gone)').evaluate(tag => {
      const original = tag.getAttribute('data-side')!;
      const sizes = ['0', '1', '2', '3'].map(side => {
        tag.setAttribute('data-side', side);
        return [tag.clientWidth, tag.clientHeight].join('x');
      });
      tag.setAttribute('data-side', original);
      return new Set(sizes).size === 1;
    }), 'the note stays the same size on every side');
    await choose('Show me a place'); await wait(400); assert(await run(a,'!!beaver.lead && beaver.save.done.some(d=>d.startsWith("sight-"))'),'it leads the way'); await wait(1500); await snap(a,'light-leads');
    await a.keyboard.press('KeyQ'); await wait(300); await choose('Bring my AI'); await wait(300); assert(await run(a,'beaver.panel==="agent"'),'Q, then an invitation');
    await a.keyboard.press('Escape');
    await run(a,'beaver.lead=null'); await wait(1200); await target.waitFor({state:'visible'});
    // Fractional camera translations can put a 44px box a few millionths below 44.
    const size=await target.boundingBox();assert(size&&Math.min(size.width,size.height)>=(phone?44:36)-0.001,'fair target');
    const box=await target.boundingBox(); if(!box)throw new Error('light target missing');
    await a.mouse.move(box.x+box.width/2,box.y+box.height/2);await a.mouse.down();await a.mouse.move(box.x+100,box.y+80);await a.mouse.up();await wait(100);
    assert(await run(a,'beaver.panel===null'),'a drag must not open agent');
    await a.keyboard.down('Space');await wait(120);assert(await run(a,'beaver.me.inAir'),'Space jumps');await a.keyboard.up('Space');await wait(1100);
    await a.keyboard.down('KeyF');await wait(400);assert(await run(a,'beaver.me.holding>0.2'),'F charges');await a.keyboard.up('KeyF');await wait(700);
    if(phone) await a.locator('.jump').tap({force:true});
    await snap(a,'two-buttons');
    await a.keyboard.press('Escape'); await wait(300); await run(a,'beaver.open("menu")'); await wait(400); await run(a,'document.querySelector("#ui .tipjar").scrollIntoView({block:"end"})'); await wait(200); await snap(a,'pockets');
    assert(await a.locator('#ui .tipjar').getAttribute('href')==='https://ko-fi.com/felixthebuilder','the tip goes where it should');
    await run(a,'beaver.open("settings")'); await wait(400); await snap(a,'keys'); await run(a,'beaver.open(null)'); await wait(300);
    if(phone) { await a.setViewportSize({width:844,height:390});await wait(400);await snap(a,'landscape'); }
    for(const way of ['ride','quiet']) {
      const ctx=await browser.newContext({viewport:{width:1280,height:720},reducedMotion:'reduce'});const p=await ctx.newPage();
      p.on('pageerror',e=>problems.push(e.message));
      await p.addInitScript(() => {
        const w=window as unknown as {openingProgress:number[]};w.openingProgress=[];
        const watch=()=>{const ui=document.getElementById('ui'),button=document.getElementById('grip');if(ui?.classList.contains('door'))w.openingProgress.push(parseFloat(button?.style.getPropertyValue('--charge')??'0')||0);requestAnimationFrame(watch);};requestAnimationFrame(watch);
      });
      await p.route('**/main.js', async route=>{await wait(900);await route.continue();});
      await p.goto(`http://127.0.0.1:${port}`,{waitUntil:'commit'});
      await p.locator(way==='ride'?'#grip':'#quiet').click();
      assert(await p.locator(way==='ride'?'#grip .say':'#quiet').textContent()==='Almost ready','early press acknowledged immediately');
      await p.waitForFunction(way==='ride'?'window.beaver?.phase==="ride"':'window.beaver?.phase==="town"',undefined,{timeout:60000});
      assert(await p.evaluate(()=>{const values=(window as unknown as {openingProgress:number[]}).openingProgress;return values.every((v,i)=>i===0||v>=values[i-1]!);}), 'opening progress must not move backwards');
      await snap(p,`early-${way}`);await ctx.close();
    }
    console.log('controls, light target, early ride and quiet entry passed');
  }
  if (scene === 'agent-light') {
    await quiet(a); await run(a,'beaver.agentAsk("invite")');
    await a.waitForFunction('beaver.agent.state==="invited"');
    await a.keyboard.press('KeyQ');await wait(200);if(!await run(a,'beaver.panel==="agent"'))throw new Error('invited light should open panel');await a.keyboard.press('Escape');
    const code=await run<string>(a,'beaver.agent.code');
    const moth=await fetch(`http://127.0.0.1:${port}/a/hello`, {method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({code,name:'Moth',form:{wings:6,hue:190,beat:5}})}).then(r=>r.json()) as {key:string};
    await a.waitForFunction('beaver.agent.state==="knocking"');await a.keyboard.press('KeyQ');await wait(200);await snap(a,'knocking');
    await run(a,'beaver.agentAsk("mine");beaver.open(null)');await a.waitForFunction('beaver.agent.state==="here"');
    // An AI that waits on an open line is talked to right here. One that does not is written to where it lives.
    const look=(q='')=>fetch(`http://127.0.0.1:${port}/a/look${q}`,{headers:{authorization:`Bearer ${moth.key}`}});
    await a.waitForFunction('beaver.panel==="agent" && !beaver.bringing.arriving',undefined,{timeout:12000});await a.keyboard.press('Escape');await a.keyboard.press('KeyQ');await wait(300);if(!await run(a,'beaver.panel==="agent"'))throw new Error('an AI that does not listen here needs the paper that says where');await a.keyboard.press('Escape');
    await look();void look('?wait=1');await a.waitForFunction('beaver.agent.listens');
    await a.keyboard.press('KeyQ');await a.locator('textarea').waitFor({state:'visible'});if(await a.locator('textarea').inputValue())throw new Error('Q must not type into its newly opened line');await snap(a,'talk-to-moth');
    await a.keyboard.press('Escape');await run(a,'beaver.agentAsk("home")');
    console.log('invited, knocking and here light routes passed');
    await privateScene(a,`http://127.0.0.1:${port}`,scene,snap);
  }
  if (scene === 'quests') await questScene(a, out, phone, flags, () => quiet(a), join_, snap);
  if (FEET.includes(scene)) await feetScene(scene, a, out, phone, quiet, join_, snap);
  if (scene === 'dam') await damScene(a, out, phone, query => join_('b', query), snap);
  if (scene === 'log') {
    await run(a, 'beaver.flights=3'); await quiet(a);
    await run(a, 'beaver.me.place(-2.6,0,11.2,Math.PI)'); await wait(1500); await snap(a, 'offered');
    await a.keyboard.press('KeyE'); await wait(1200); await snap(a, 'chewing');
    if (!await run(a, 'beaver.pile.every(l=>!l.mesh.visible)')) throw new Error('Spare logs obscure the chewing close-up');
    const centre = a.viewportSize()!.width / 2;
    await a.mouse.move(centre - 80, 380); await a.mouse.down(); for (let i = 0; i < 60; i++) { await a.mouse.move(centre + Math.sin(i * 0.9) * 46, 380 + (i % 2) * 34); await wait(12); } await a.mouse.up();
    if (!await run(a, 'beaver.chew.bites > 0')) throw new Error('The log was left plain');
    await wait(400); await snap(a, 'bitten'); console.log('hum', await run(a, 'JSON.stringify({bites:beaver.chew?.bites, thin: Math.min(...beaver.chew.log.cut)})'));
    if (phone) await run(a, `document.querySelector('#ui').dataset.hand='touch'`);
    await a.keyboard.press('KeyE'); await wait(700); await snap(a, 'carrying');
    // Putting it down is one press, by key and by the button, and it can be picked up again as it was.
    const cut = await run<string>(a, 'JSON.stringify(beaver.carried.log.cut)');
    for (const way of ['key', 'button']) {
      if (way === 'key') await a.keyboard.press('KeyF'); else if (phone) await a.locator('#grip').tap(); else await a.locator('#grip').click();
      await wait(700); await snap(a, 'down-' + way);
      if (!await run(a, '!beaver.carried && !beaver.me.carrying && !!beaver.down.log && beaver.me.holding===null')) throw new Error('The log is still in the paws after the ' + way);
      await a.waitForFunction('beaver.current?.id==="my-log"', undefined, { timeout: 9000 }); await snap(a, 'my-log');
      await a.keyboard.press('KeyE'); await wait(500);
      if (await run<string>(a, 'JSON.stringify(beaver.carried?.log.cut)') !== cut) throw new Error('The log came back different');
    }
    // On a stump, in the water and high on the diving board it has to work as well.
    for (const [name, x, y, z] of [['stump', 0, 0.6, 6.9], ['water', 1, 0.2, 0], ['board', 1.8, 18, -15]] as const) {
      await run(a, `beaver.me.place(${x},${y},${z},0)`); await wait(900); await a.keyboard.press('KeyF'); await wait(700); await snap(a, 'down-' + name);
      console.log(name, await run(a, 'JSON.stringify([beaver.me.at.toArray(), beaver.down.log.group.position.toArray()].map(v=>v.map(n=>+n.toFixed(2))))'));
      if (!await run(a, '!beaver.carried && beaver.down.log.group.position.distanceTo(beaver.me.at) < 2.5')) throw new Error('No log beside you: ' + name);
      await a.waitForFunction('beaver.current?.id==="my-log"', undefined, { timeout: 9000 }); await a.keyboard.press('KeyE'); await wait(400);
    }
    const slot = await run<number>(a, 'beaver.gaps().find(g=>g.ok).slot'); console.log('gap', slot);
    await run(a, `(()=>{const p=beaver.town.pond.logPoint(${slot});const k=1+1.5/Math.hypot(p.x,p.z);beaver.me.place(p.x*k,0,p.z*k,Math.atan2(-p.x,-p.z));})()`); await wait(1200); await snap(a, 'at-gap');
    if (!await run(a, 'beaver.pile.every(l=>l.mesh.visible)')) throw new Error('Spare logs did not return');
    await a.keyboard.press('KeyE'); await wait(900); await snap(a, 'seated'); await wait(2600); await snap(a, 'kept');
    console.log('rim', await run(a, 'beaver.rim.length'), 'mine', await run(a, 'beaver.rim.filter(l=>l.by===beaver.myId).length'), 'gaps not mine to fill', await run(a, 'beaver.gaps().filter(g=>g.mine).length'));
    // Pull the plug, start again, and look for the log.
    const key = await run<string>(a, 'beaver.save.key'); server.kill('SIGKILL'); await wait(500);
    const again = spawn(process.execPath, ['server/main.ts'], { cwd: root, env: { ...process.env, PORT: String(port), DATA_DIR: data }, stdio: 'ignore' });
    later.push(() => again.kill());
    await a.waitForFunction(() => (window as never as { beaver: { link: { state: string } } }).beaver.link.state === 'live', undefined, { timeout: 20000 }); await wait(700);
    console.log('after SIGKILL and restart: rim', await run(a, 'beaver.rim.length'), 'mine', await run(a, 'beaver.rim.filter(l=>l.by===beaver.myId).length'), 'same person', key === await run<string>(a, 'beaver.save.key'));
  }
  if (scene === 'make') {
    await quiet(a); await run(a, 'beaver.me.place(-9.3,0,7.4,2.4)'); await wait(1300); await snap(a, 'spot');
    if (!await run(a, 'beaver.current?.id==="spot-fire-side"')) throw new Error('Expected the empty spot by the fire');
    await a.keyboard.press('KeyE'); await wait(900); await snap(a, 'composer');
    await a.keyboard.type('a grumpy teapot with legs that', { delay: 12 }); await wait(400); await snap(a, 'half-typed');
    await a.keyboard.press('Tab'); await wait(200); await a.keyboard.press('Enter'); await wait(1800); await snap(a, 'sketch');
    await a.getByText('Keep it', { exact: true }).first().click({ timeout: 5000 }); await wait(1500); await snap(a, 'kept');
    console.log('things', await run(a, 'JSON.stringify(beaver.things.map(t=>[t.spot,t.thing.name,t.state]))'));
    await run(a, 'beaver.me.place(-1.6,0.95,-9.6,0.2); beaver.dismissed.clear()'); await wait(900); await run(a, 'beaver.making.hat("a birthday cake with one candle")'); await wait(1900); await snap(a, 'hat');
    await a.getByText('Keep it', { exact: true }).first().click({ timeout: 5000 }); await wait(1200); console.log('hat', await run(a, 'beaver.making.hatName')); await snap(a, 'hat-on');
  }
  if (scene === 'newcomer') {
    // Nothing but the button and one key, the way a stranger would.
    await a.keyboard.down('Space'); await wait(700); await a.keyboard.up('Space'); await wait(17500);
    await a.keyboard.down('KeyF'); await wait(900); await a.keyboard.up('KeyF'); await wait(9500); await a.keyboard.down('KeyF'); await wait(900); await a.keyboard.up('KeyF'); await wait(5500);
    { const fine = a.getByText('Fine like this'); if (await fine.isVisible().catch(() => false)) { if (phone) await fine.tap(); else await fine.click(); await wait(2500); } }
    await snap(a, 'bump');
    if (phone) await a.locator('.note:not(.gone) .peg').tap(); else await a.keyboard.press('KeyE');
    await wait(1300);
    if (!await run(a, 'beaver.chew && !beaver.me.inWater')) throw new Error('First chewing close-up must be above the water');
    const x = a.viewportSize()!.width / 2;
    if (phone) {
      const touch = await a.context().newCDPSession(a);
      await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x - 65, y: 420 }] });
      for (let i = 0; i < 24; i++) await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x - 65 + i * 5, y: 420 + i % 2 * 24 }] });
      await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await touch.detach();
    } else {
      await a.mouse.move(x - 40, 380); await a.mouse.down(); for (let i = 0; i < 40; i++) { await a.mouse.move(x + Math.sin(i * 0.9) * 46, 380 + (i % 2) * 34); await wait(12); } await a.mouse.up();
    }
    await snap(a, 'chew-on-stump');
    if (!await run(a, 'beaver.chew.bites > 0')) throw new Error('Dragging the first log should leave a mark');
    console.log('prompt taken, chewing:', await run(a, '!!beaver.chew'), 'flights', await run(a, 'beaver.flights'));
  }
  if (scene === 'together') {
    await quiet(a); await run(a, 'beaver.invite("Come")'); await wait(900);
    const room = await run<string>(a, 'beaver.room'), b = await join_('b', `meet=${room}`); await built(b); await quiet(b); await wait(600);
    console.log('room', room, 'friends', await run(b, 'beaver.friends && beaver.room'), 'each sees', await run(a, 'beaver.others.all.size'), await run(b, 'beaver.others.all.size'));
    await run(a, 'beaver.link.send({t:"say",text:"come and see"})');
    await run(a, 'beaver.holdOut([...beaver.others.all.keys()][0])'); await wait(600); await b.keyboard.press('KeyE'); await wait(500); console.log('paw', await run(a, 'JSON.stringify(beaver.paw)'));
    await run(a, 'beaver.sailing.dream("a pond, a chair, nothing else")');
    await b.waitForFunction('beaver.phase==="isle"', undefined, { timeout: 20000 }); await wait(2200);
    await run(a, 'beaver.me.place(beaver.me.at.x+1.4,beaver.me.at.y,beaver.me.at.z,beaver.me.yaw)'); await wait(900);
    console.log('b is on', await run(b, 'beaver.sailing.title'), 'and sees', await run(b, '[...beaver.others.all.values()].filter(o=>o.beaver.group.visible).length'), 'beaver'); await snap(b, 'b-followed');
    await run(a, 'beaver.sailing.home()'); await wait(3200); console.log('home together', await run(a, 'beaver.phase'), await run(b, 'beaver.phase'));
  }
  if (scene === 'worlds') {
    await quiet(a);
    await run(a, 'beaver.sailing.ask("start", "a pond, a chair, nothing else")');
    await a.waitForFunction('beaver.save.islands.length===1 && beaver.phase==="isle"'); await wait(2200);
    const first = await run<string>(a, 'beaver.save.islands[0].id');
    await run(a, 'beaver.sailing.ask("start")'); await wait(400); await snap(a, 'new-from-island');
    await a.getByText('Willow bay', { exact: true }).click();
    await a.waitForFunction('beaver.save.islands.length===2'); await wait(2400);
    const second = await run<string>(a, 'beaver.sailing.where');
    if (first === second) throw new Error('New replaced the first island');
    await run(a, 'beaver.sailing.ask("list")'); await wait(400); await snap(a, 'two-islands');
    await run(a, `beaver.sailing.sail("${first}")`); await wait(2000);
    await run(a, `beaver.sailing.ask("select", "${first}");beaver.open("isle")`); await wait(400);
    await a.getByLabel('Its name', { exact: true }).fill('Quiet Harbour');
    await a.getByText('Rename it', { exact: true }).click();
    await a.waitForFunction('beaver.save.islands.some(i=>i.isle.name==="Quiet Harbour")'); await wait(400); await snap(a, 'renamed-tools');
    await a.getByText('Delete this island', { exact: true }).click(); await wait(400); await snap(a, 'delete-question');
    await a.getByText('Delete it', { exact: true }).click();
    await a.waitForFunction('beaver.phase==="town" && beaver.save.islands.length===1'); await wait(1000); await snap(a, 'removed-home');
    await a.reload(); await built(a); await quiet(a); await run(a, 'beaver.sailing.ask("list")'); await wait(500); await snap(a, 'restore-after-reload');
    await a.getByText('Bring it back', { exact: true }).click();
    await a.waitForFunction('beaver.save.islands.length===2 && beaver.save.removed===null');
    await a.reload(); await built(a); await quiet(a); await run(a, 'beaver.sailing.ask("list")'); await wait(600); await snap(a, 'restored-after-reload');
    const kept = await run<boolean>(a, `beaver.save.islands.some(i=>i.id==="${first}"&&i.isle.name==="Quiet Harbour")&&beaver.save.islands.some(i=>i.id==="${second}")`);
    if (!kept) throw new Error('Islands changed across reload');
  }
  if (scene === 'isle') {
    await quiet(a);
    await run(a, 'beaver.sailing.dream("an island where rain falls upwards and you sail between the trees")');
    await a.waitForFunction('beaver.phase==="isle"', undefined, { timeout: 15000 }); await wait(2600); await snap(a, 'rain-up'); console.log(await run(a, 'JSON.stringify({name:beaver.save.isle.name,falls:beaver.save.isle.falls,land:beaver.save.isle.land.shape,water:beaver.save.isle.water.level,at:beaver.me.at,mode:beaver.me.mode})'));
    await a.keyboard.down('KeyW'); await wait(1600); await a.keyboard.up('KeyW'); await wait(900); await snap(a, 'walked');
    await run(a, 'beaver.sailing.dream("make it night with glowing mushrooms")'); await wait(2600); await snap(a, 'changed');
    for (const id of ['rain-goes-home', 'room-for-one', 'no-ducks-here']) { await run(a, `beaver.sailing.sail("${id}")`); await wait(2600); await snap(a, id); }
    await run(a, 'beaver.sailing.home()'); await wait(2400); await snap(a, 'home'); console.log('back in', await run(a, 'beaver.phase'));
  }
  if (scene === 'town') {
    await quiet(a);
    for (const [name, from, to] of [['square', [-6, 2.2, 13], [-16, 2.4, 0]], ['fire', [-8.6, 1.8, 8.4], [-14, 1.4, 1]], ['stair', [30, 7, -4], [18, 12, -28]], ['lake', [6, 16.4, -34], [-6, 14.4, -80]], ['crest-down', [12, 17.5, -36], [-4, 2, 6]], ['boom', [2, 14.6, -17], [0, 9, 0]], ['nook', [-24.5, 2, -24], [-10, 3, 0]], ['bridge', [14, 2, 21], [6, 1.6, 9]], ['far', [-3, 3.4, 34], [1, 14, -23]]] as const) { await run(a, `beaver.look(${JSON.stringify(from)}, ${JSON.stringify(to)}, 9)`); await wait(750); await snap(a, name); }
  }
  if (scene === 'two') {
    const b = await join_('b');
    await built(b);
    for (const p of [a,b]) { await quiet(p); await run(p,'beaver.me.place(-2.6,0,12.4,Math.PI)'); await wait(200); }
    for (const [p, stump] of [[a, 'A'], [b, 'B']] as const) await p.evaluate((s) => { const g = (window as never as { beaver: { slipIn(): void; me: { place(x: number, y: number, z: number, yaw: number): void } } }).beaver; g.slipIn(); g.me.place(0, 0.95, s === 'A' ? 7 : -7, s === 'A' ? Math.PI : 0); }, stump);
    await wait(3000); await snap(a, 'facing');
    await a.keyboard.down('KeyF'); await wait(900); await a.keyboard.up('KeyF');
    for (const ms of [1200, 1800, 1900, 500, 500]) { await wait(ms); await snap(a, 'a-sees'); console.log('a', JSON.stringify(await state(a)), 'b', JSON.stringify(await state(b))); }
    await snap(b, 'b-sees');
    if ((await a.locator('body').innerText()).includes('too far from that stump')) throw new Error('server refused the two-person stump fixture');
    if (!twoWave || !twoArrival) throw new Error('two-player slap must start a real wave and throw an occupied stump');
  }
  }
  console.log(problems.length ? `PROBLEMS ${problems.length}\n${[...new Set(problems)].slice(0, 12).join('\n')}` : 'no page errors');
} finally {
  await browser.close();
  server.kill();
  for (const f of later) f();
  await wait(500);
  try { rmSync(data, { recursive: true, force: true }); } catch { /* the database file is still closing */ }
}
process.exit(problems.length ? 1 : 0);
