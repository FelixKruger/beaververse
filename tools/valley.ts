// node tools/play.ts valley --high   (or --phone --low [--walk]). --only=drop,redleaf --tag=before
// --town-light --hour=dusk measures ten town views and checks batched meshes against the originals.
// --input exercises the controls. --walk sweeps each region for 30 s, then takes an untimed strip.
// --places visits the story locations. --lit lights the beacon. --open lifts the hatch. --mend=1 repairs the dam.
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
const townViews = {
  square: [-2, 8, 2.2, 1, 3, -12],
  workshop: [-9, 11, 2, -14, 3, 1],
  pond: [5, 2, 1.7, -3, 0, -14],
  meadow: [20, 25, 2.2, -6, 3, 6],
  'dam-north': [13, -33, 0, 0, 13, -80],
  crest: views.crest,
  'bridge-end': [12, 18, 2.2, 2, 4, -1],
  'south-road': [-10, 53, 2.2, 2, 6, 2],
  gate: views.gate,
  crossroads: views.crossroads,
};
const places = {
  gatehouse: [27,-27,0,-217,118,505],
  hatch: [11,191,7,13.4,1,188.3],
  boat3: [-252,262,18,-246,16,264],
  summit: [-217,517,7,-217,117,505],
  sign: [-7,211,2,-4,2,205],
  roof: [157,193,7,150,19,186],
  steps2: [206,500,2,237,24,550],
  lamp2: [-208,506,11,-217,117,505],
  boat2: [-241,269,19,-246,16,264],
  maple2: [240,254,2,236,44,244],
  fromdam: [-83,399,3,-217,118,505],
  wall2: [-63,369,3,11,9,432],
  bridge: [2,187,3,14,1,188],
  marsh: [-194,224,2.1,-217,5,204],
  boat: [-241,268,10,-246,14,262],
  maple: [265,217,3,236,50,244],
  house: [150,199,2,150,18,186],
  hole: [15,381,3,11,4,431],
  wall: [-36,398,2,0,6,433],
  crestwalk: [-6,434,20,29,15,428],
  steps: [168,441,2,197,18,440],
  hats: [249,561,2,241,61,549],
  lamp: [-217,518,7,-217,117,505],
  cave: [-261,546,3,-262,58,540],
  ice: [-130,515,8.7,-128,41,520],
  bench: [-32,642,2,-36,-13,638],
  stump: [-23,638,2,-14,-16,642],
  falls: [178,212,2,187,16,209],
  sofa: [-128,431,2,-128,17.6,424],
  moose: [-106,208,2,-114,1.4,206],
  field: [46,154,2,46,2.6,146],
  bowl: [158,468,2,158,6,462],
  jetty: [180,257,3,176,16,250],
  bath: [44,476,3,44,-8.6,470],
  frogs: [-163,242,2,-164,-.7,236],
  race: [-10,212,2,-10,1,207],
  falls2: [105,228,2,115,8,225],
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
    const bites:[string,number][]=[];
    g.town.wilds!.patches.onBite=(id,ms)=>bites.push([id,ms]);
    Object.assign(window,{ entered,bites });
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
  if (flags.includes('--input') && flags.includes('--places')) {
    await page.evaluate(()=>{
      const g=(window as unknown as {beaver:Game}).beaver;
      g.me.place(-207,g.town.walk.hill(-207,218)+.38,218,0);
    });
    await page.waitForFunction('beaver.me.at.y>6',undefined,{timeout:5000});
    console.log('Launched from the first toadstool');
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
  await page.evaluate(({lit,door,mend})=>{
    const g=(window as unknown as {beaver:Game}).beaver, w=g.town.wilds!;
    w.places.lit=lit;
    w.places.setDoor(g.town.walk,door);
    w.places.mend(g.town.walk,mend);
  },{lit:flags.includes('--lit'),door:flags.includes('--open'),mend:Number(arg('mend')||0)});
  const results = [];
  const townLight = flags.includes('--town-light');
  for (const [name, pos] of Object.entries(townLight ? townViews : flags.includes('--places') ? places : views)) {
    if (arg('only') && !arg('only')!.split(',').includes(name)) continue;
    const walk = flags.includes('--walk') && name !== 'gate' && name !== 'crest';
    for (const [key, hour] of Object.entries(light)) {
      if ((phone && !arg('hour') && key !== 'gold' && key !== 'night') || (arg('hour') && key !== arg('hour'))) continue;
      const seconds = walk && key === 'gold' ? 30 : 0;
      const stats = await page.evaluate(async ({ name, pos, hour, seconds, fill, townLight }: Station & { townLight: boolean }) => {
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
          const y = name === 'crest' || name === 'dam-north' ? 19 : name === 'gatehouse' ? 16.2 : g.town.walk.hill(px, pz) + up;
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
        for (let i = 0; i < 240; i++) {
          draw(await frame(), 0);
          if (i>=15 && !wilds.patches.growing) break;
        }
        const canvas=document.createElement('canvas');
        canvas.width=innerWidth; canvas.height=innerHeight;
        canvas.getContext('2d')!.drawImage(s.gl.domElement,0,0,canvas.width,canvas.height);
        const jpg=townLight ? canvas.toDataURL('image/png') : canvas.toDataURL('image/jpeg', .94);
        const total=s.gl.info.render.calls;
        const breakdown: Record<string, number> = {};
        let paired = '', pixelDiff = null;
        if (townLight) {
          const batches = ['mushroom caps', 'townsfolk'].map(n => s.scene.getObjectByName(n)).filter(o => !!o?.parent);
          if (batches.length && name !== 'crossroads') {
            const ctx = canvas.getContext('2d')!, restore: (() => void)[] = [];
            const picture = () => {
              // Render twice from the same pose so the mirror uses the same shadow map as the main view.
              for (let i = 0; i < 2; i++) { g.town.mirror(c.position); s.picture.render(s.scene, c); }
              ctx.drawImage(s.gl.domElement,0,0,canvas.width,canvas.height);
              return ctx.getImageData(0,0,canvas.width,canvas.height).data;
            };
            const batched = picture();
            for (const batch of batches) {
              batch!.visible = false;
              restore.push(() => { batch!.visible = true; });
              batch!.parent!.traverse(o => {
                if (o.layers.mask !== 0) return;
                o.layers.enable(0);
                restore.push(() => o.layers.disableAll());
              });
            }
            const original = picture();
            paired = canvas.toDataURL('image/png');
            for (const fn of restore) fn();
            let overOne = 0, overEight = 0, total = 0, max = 0;
            for (let i = 0; i < original.length; i += 4) {
              const delta = Math.max(Math.abs(original[i]! - batched[i]!), Math.abs(original[i+1]! - batched[i+1]!), Math.abs(original[i+2]! - batched[i+2]!));
              if (delta > 1) overOne++;
              if (delta > 8) overEight++;
              total += delta;
              max = Math.max(max, delta);
            }
            pixelDiff = { overOne, overEight, max, mean: total / (original.length / 4), pixels: original.length / 4 };
          }
          const render = s.gl.renderBufferDirect, shadow = s.gl.shadowMap.render;
          let pass = '';
          s.gl.shadowMap.render = (...args) => { pass = ' shadow'; shadow.apply(s.gl.shadowMap, args); pass = ''; };
          s.gl.renderBufferDirect = function (...args) {
            const chain: string[] = [];
            for (let o: typeof args[4] | null = args[4]; o; o = o.parent) chain.unshift(o.name || `${o.type}[${o.parent?.children.indexOf(o) ?? 0}]`);
            const label = (chain.join('/') || args[4].type) + pass;
            breakdown[label] = (breakdown[label] ?? 0) + 1;
            render.apply(this, args);
          };
          draw(await frame(), 0, false);
          s.gl.renderBufferDirect = render; s.gl.shadowMap.render = shadow;
        }
        let damCalls=0;
        if (name==='hole' || name==='wall' || name==='crestwalk') {
          const pieces = ['dam-gap','repairs','old-bath','wet-clay'].map(n=>wilds.patches.group.getObjectByName(n)).filter(p=>!!p);
          if (!pieces.some(p=>p.name==='dam-gap')) throw Error('Missing Old Dam');
          const restore: (()=>void)[] = [];
          for (const part of pieces) part.traverse(o=>{
            const before=o.onBeforeRender, shadow=o.onBeforeShadow;
            o.onBeforeRender=()=>{damCalls++;};
            o.onBeforeShadow=()=>{damCalls++;};
            restore.push(()=>{o.onBeforeRender=before; o.onBeforeShadow=shadow;});
          });
          draw(await frame(),0);
          for (const fn of restore) fn();
          if (location.search.includes('q=low') && (damCalls<1 || damCalls>6)) throw Error('Old Dam draws: '+damCalls);
        }
        wilds.patches.group.visible=false;
        draw(await frame(),0);
        const patchCalls=total-s.gl.info.render.calls;
        wilds.patches.group.visible=true;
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
        return { jpg, strip, breakdown, paired, pixelDiff, calls, damCalls, patchCalls, valleyCalls, triangles, frames: times.length, submitMs: pct(times, .5), p95: pct(times, .95), worstMs: pct(times, 1), frameMs: pct(gaps, .5), gapMs: pct(gaps, 1) };
      }, { name, pos, hour, seconds, fill: Number(arg('fill') || 0), townLight });
      const { jpg, strip, breakdown, paired, ...counts } = stats;
      if (strip) writeFileSync(join(out, name+'-walk.jpg'), Buffer.from(strip.split(',')[1], 'base64'));
      const file = name + '-' + key + (townLight ? '.png' : '.jpg');
      writeFileSync(join(out, file), Buffer.from(jpg.split(',')[1], 'base64'));
      if (paired) writeFileSync(join(out, name+'-'+key+'-unbatched.png'), Buffer.from(paired.split(',')[1], 'base64'));
      if (counts.pixelDiff && counts.pixelDiff.overEight > counts.pixelDiff.pixels * 0.0001) throw Error('Batch changed the picture at '+file);
      if (counts.patchCalls>(phone?30:120)) throw Error('Patch budget exceeded at '+file);
      results.push({ file, seconds, ...counts, ...(townLight ? { breakdown } : {}) });
      console.log(file, JSON.stringify(counts));
      writeFileSync(join(out, 'frames.json'), JSON.stringify({ run, results }, null, 2));
    }
  }
  const entered = await page.evaluate(() => (window as unknown as {entered:string[]}).entered);
  const bites = await page.evaluate(() => (window as unknown as {bites:[string,number][]}).bites);
  bites.sort((a,b)=>b[1]-a[1]);
  writeFileSync(join(out,'growth.json'),JSON.stringify(bites));
  console.log('Growth slices',bites.length,'above 4 ms',bites.filter(b=>b[1]>=4).length,'slowest',bites.slice(0,8));
  console.log('First entries', entered.join(', '));
  if (new Set(entered).size !== entered.length || (!townLight && !arg('only') && !flags.includes('--places') && entered.length !== 7)) throw Error('Unexpected first entry count');
  console.log(out);
}
