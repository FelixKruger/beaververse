// node tools/play.ts valley --high   (or --phone --low [--walk]). --only=drop,redleaf --tag=before
// --input exercises the controls. --walk sweeps each region for 30 s, then takes an untimed strip.
// --fill=1 fills the lake. --aurora picks the last aurora date. --forward hides EXT_clip_control.
import type { Page } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import type { Game } from '../src/game/game.ts';

// Station x,z, eye above bare ground, look towards x,y,z.
const views = {
  crest: [13, -33, 0, 1, 7, 72],
  gate: [-10, 84, 3, -18, 1, 128],
  crossroads: [-8, 206, 3, 29, 2, 225],
  sogwood: [-112, 206, 3, -159, -1, 216],
  redleaf: [99, 217, 4, 129, 10, 232],
  olddam: [-84, 396, 4, -4, -4, 363],
  whitetooth: [-217, 505, 4, -26, 4, 109],
  windysteps: [206, 500, 3, 229, 13, 552],
  drop: [-17, 644, 4.4, 9, -23, 647],
};
const light = { gold: 0, dusk: 0.5, night: 0.72, dawn: 0.92 };
type Station = { name: string; pos: number[]; hour: number; seconds: number; fill: number };

export async function valley(page: Page, folder: string, phone: boolean, flags: string[], quiet: () => Promise<void>): Promise<void> {
  const arg = (key: string) => flags.find(f => f.startsWith('--' + key + '='))?.split('=')[1];
  const out = join(folder, arg('tag')?.replace(/[^a-z0-9-]/gi, '') || 'latest');
  mkdirSync(out, { recursive: true });
  await page.waitForFunction('beaver.town.wilds?.built', undefined, { timeout: 90000 });
  const ready = await page.evaluate(() => Math.round(performance.now()));
  const scripts = await page.evaluate(() => [...new Set(performance.getEntriesByType('resource').map(e => e.name).filter(s => s.endsWith('.js')))]);
  let raw = 0, gzip = 0;
  for (const src of scripts) {
    const body = await (await page.request.get(src)).body();
    raw += body.length; gzip += gzipSync(body).length;
  }
  await quiet();
  const rate = phone ? 4 : 1;
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate });
  await page.evaluate((aurora) => {
    const g = (window as unknown as { beaver: Game }).beaver;
    const entered: string[] = [];
    g.town.wilds!.onEnter = id => entered.push(id);
    Object.assign(window,{ entered });
    if (aurora) {
      const clock = g.link.now, start = performance.now();
      const date = clock - (Math.floor(clock / 86400000) % 3) * 86400000;
      Object.defineProperty(g.link, 'now', { get: () => date + performance.now() - start });
    }
  }, flags.includes('--aurora'));
  if (flags.includes('--input')) {
    await page.evaluate(() => {
      const g = (window as unknown as {beaver:Game}).beaver;
      g.me.place(-8,g.town.walk.hill(-8,201),201,0);
      g.eye.yaw=0; g.eye.cut();
    });
    if(phone) {
      await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:78,y:653}]});
      await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:78,y:596}]});
    } else await page.keyboard.down('KeyW');
    await page.waitForTimeout(1200);
    if(phone) await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    else await page.keyboard.up('KeyW');
    const moved=await page.evaluate(()=>{
      const {x,z}=(window as unknown as {beaver:Game}).beaver.me.at;
      return Math.hypot(x+8,z-201);
    });
    await page.screenshot({path:join(out,'walk.png'),scale:'css'});
    console.log(phone?'Thumb stick':'KeyW',moved,'metres');
    if(moved<1) throw Error('No movement');
  }
  const info = await page.evaluate(() => {
    const g = (window as unknown as { beaver: Game }).beaver, s = g.stage, gl = s.gl;
    gl.setAnimationLoop(null);
    gl.info.autoReset = false;
    gl.debug.checkShaderErrors = true;
    const ctx = gl.getContext(), ext = ctx.getExtension('WEBGL_debug_renderer_info');
    return { width: gl.domElement.width, height: gl.domElement.height, gpu: ext && ctx.getParameter(ext.UNMASKED_RENDERER_WEBGL), reversed: gl.capabilities.reversedDepthBuffer };
  });
  if (flags.includes('--forward') && info.reversed) throw Error('Forward depth override failed');
  const run = { ready, raw, gzip, rate, ...info };
  console.log(run);
  const results = [];
  for (const [name, pos] of Object.entries(views)) {
    if (arg('only') && !arg('only')!.split(',').includes(name)) continue;
    const walk = flags.includes('--walk') && name !== 'gate' && name !== 'crest';
    for (const [key, hour] of Object.entries(light)) {
      if ((phone && key !== 'gold' && key !== 'night') || (arg('hour') && key !== arg('hour'))) continue;
      const seconds = walk && key === 'gold' ? 30 : 0;
      const stats = await page.evaluate(async ({ name, pos, hour, seconds, fill }: Station) => {
        const g = (window as unknown as { beaver: Game }).beaver, s = g.stage, c = s.camera;
        const [x, z, up, tx, ty, tz] = pos;
        const wilds = g.town.wilds!;
        const lens = c.position.clone(), back = 2.2 / Math.hypot(tx-x,tz-z);
        wilds.setLake(fill);
        const frame = () => new Promise<number>(ok => requestAnimationFrame(ok));
        const times: number[] = [], gaps: number[] = [];
        let last = 0, calls = 0, triangles = 0;
        const draw = (t: number, metres: number, record = true) => {
          const px = x + (name === 'drop' ? -Math.abs(metres) : metres), pz = z + 0.22 * metres;
          const y = name === 'crest' ? 19 : g.town.walk.hill(px, pz) + up;
          lens.set(px,y,pz);
          // Stand just behind the lens so the shoulder light can't cover the view.
          g.me.place(px-(tx-x)*back, y-1.6, pz-(tz-z)*back, 0);
          s.focus.copy(g.me.at);
          const now = performance.now();
          s.gl.info.reset();
          s.step(last ? Math.min(0.05, (t - last) / 1000) : 1 / 60);
          if (!record) return;
          times.push(performance.now() - now);
          if (last) gaps.push(t - last);
          last = t;
          calls = Math.max(calls, s.gl.info.render.calls);
          triangles = Math.max(triangles, s.gl.info.render.triangles);
        };
        // Keep the game, lighting, shadow pass and mirrors running. Only lock the lens.
        const set = () => {
          c.position.copy(lens);
          c.lookAt(tx, ty, tz); c.zoom = 1; c.updateProjectionMatrix(); c.updateMatrixWorld();
        };
        const old = s.before.slice(), setHour=s.setHour.bind(s);
        s.setHour = () => setHour(hour);
        s.focus.set(x,0,z); s.setHour(hour);
        s.before.unshift(set);
        for (let i = 0; i < 16; i++) draw(await frame(), 0);
        const canvas=document.createElement('canvas');
        canvas.width=innerWidth; canvas.height=innerHeight;
        canvas.getContext('2d')!.drawImage(s.gl.domElement,0,0,canvas.width,canvas.height);
        const jpg=canvas.toDataURL('image/jpeg', .94);
        const total=s.gl.info.render.calls;
        wilds.group.visible=false;
        draw(await frame(),0);
        const valleyCalls=total-s.gl.info.render.calls;
        wilds.group.visible=true;
        draw(await frame(),0);
        times.length = gaps.length = calls = triangles = last = 0;
        const start = await frame();
        do {
          const t = await frame();
          draw(t, seconds ? 9 * Math.sin((t - start) * 0.00031) : 0);
        } while (times.length < 24 || last - start < seconds * 1000);
        let strip = '';
        if (seconds) {
          // Avoid forcing GPU readbacks during the timed walk.
          const w = Math.round(innerWidth/2), h = Math.round(innerHeight/2);
          canvas.width=w*5; canvas.height=h;
          for (let i=0; i<5; i++) {
            const metres = name === 'drop' ? -2*i : 4*i-8;
            for(let f=0; f<4; f++) draw(await frame(), metres, false);
            canvas.getContext('2d')!.drawImage(s.gl.domElement,w*i,0,w,h);
          }
          strip=canvas.toDataURL('image/jpeg',.92);
        }
        s.before.splice(0, s.before.length, ...old);
        s.setHour = setHour;
        const pct = (a: number[], k: number) => +a.sort((a,b) => a-b)[Math.floor((a.length-1)*k)].toFixed(2);
        return { jpg, strip, calls, valleyCalls, triangles, frames: times.length, submitMs: pct(times, .5), p95: pct(times, .95), worstMs: pct(times, 1), frameMs: pct(gaps, .5), gapMs: pct(gaps, 1) };
      }, { name, pos, hour, seconds, fill: Number(arg('fill') || 0) });
      const { jpg, strip, ...counts } = stats;
      if (strip) writeFileSync(join(out, name+'-walk.jpg'), Buffer.from(strip.split(',')[1], 'base64'));
      const file = name + '-' + key + '.jpg';
      writeFileSync(join(out, file), Buffer.from(jpg.split(',')[1], 'base64'));
      results.push({ file, seconds, ...counts });
      console.log(file, JSON.stringify(counts));
      writeFileSync(join(out, 'frames.json'), JSON.stringify({ run, results }, null, 2));
    }
  }
  const entered = await page.evaluate(() => (window as unknown as {entered:string[]}).entered);
  console.log('First entries', entered.join(', '));
  if (new Set(entered).size !== entered.length || (!arg('only') && entered.length !== 7)) throw Error('Unexpected first entry count');
  console.log(out);
}
