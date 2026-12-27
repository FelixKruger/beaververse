// Muted, headless, disposable server. Records raw frame intervals and long tasks.
// node tools/loading.ts before|after [--profile] [--walks|--walks-only] [--built]
// `script` is the first frame with window.beaver exposed, not the module's evaluation start.
// `ready` and `open` are navigation-relative milliseconds. First-paint filtering excludes pre-paint stalls.
import { chromium } from 'playwright-core';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { bundle } from './build.ts';
import { open } from '../server/main.ts';
import { gzipSync } from 'node:zlib';
import type { Game } from '../src/game/game.ts';
import { PLUG } from '../shared/leak.ts';
import { LOTS } from '../shared/far-places.ts';
import { starter } from '../shared/home-starters.ts';
const root = resolve(import.meta.dirname, '..'), label = process.argv[2] ?? 'after';
const out = join(root, 'artifacts/loading'); mkdirSync(out, {recursive:true});
if (!process.argv.includes('--built')) await bundle();
const data = mkdtempSync(join(tmpdir(), 'nearly-timing-'));
const server = await open({ host:'127.0.0.1', port:0, dataDir:data, publicOrigin:null });
const browser = await chromium.launch({channel:'chrome', headless:true, args:['--mute-audio','--use-angle=d3d11','--enable-gpu','--ignore-gpu-blocklist','--autoplay-policy=user-gesture-required']});
const results = [];
try {
for(const rate of process.argv.includes('--walks-only') ? [] : [1,4]) {
 const phone = rate === 4;
 const context = await browser.newContext(phone ? {viewport:{width:390,height:844},deviceScaleFactor:2,hasTouch:true,isMobile:true} : {viewport:{width:1920,height:1080}}), page=await context.newPage();
 const cdp=await context.newCDPSession(page); await cdp.send('Emulation.setCPUThrottlingRate',{rate});
 await page.addInitScript(() => {
 const w=window as any; w.timing={frames:[],tasks:[],ready:0,open:0,script:0,files:[]};
 new PerformanceObserver(list=>{for(const e of list.getEntries())w.timing.tasks.push({at:e.startTime,ms:e.duration});}).observe({type:'longtask',buffered:true});
 let last=0;
 function frame(now:number){const t=w.timing,g=w.beaver;if(last)t.frames.push({at:last,ms:now-last});last=now;
 if(g&&!t.script)t.script=now;if((g?.arrival ? g.arrival.ready : g?.town.built)&&!t.ready){t.ready=now;t.files=[...new Set(performance.getEntriesByType('resource').map(e=>new URL(e.name).pathname).filter(p=>p.endsWith('.js')))];g.press();g.release();}if(g?.phase==='ride'&&!t.open)t.open=now;
 if(!t.open||now<t.open+2100)requestAnimationFrame(frame);else t.done=true;
 }requestAnimationFrame(frame);
 });
 page.on('pageerror',e=>console.log('pageerror',e.message));
 if(process.argv.includes('--profile') && rate===4) { await cdp.send('Profiler.enable');await cdp.send('Profiler.start'); }
 await page.goto(`${server.url}/?q=${phone ? 'low' : 'high'}`);
 await page.waitForFunction('window.timing.done',undefined,{timeout:120000});
 const result=await page.evaluate(()=>{const t=(window as any).timing;const paint=performance.getEntriesByName('first-paint')[0]?.startTime??0;const frames=t.frames.filter((x:any)=>x.at>=paint);return {rate:0,paint,script:t.script,ready:t.ready,readyFromScript:t.ready-t.script,open:t.open,maxLoadingGap:Math.max(...frames.filter((x:any)=>x.at<t.open).map((x:any)=>x.ms)),maxRideGap:Math.max(...frames.filter((x:any)=>x.at>=t.open).map((x:any)=>x.ms)),tasks:t.tasks.filter((x:any)=>x.at>=paint),frames,files:t.files as string[],marks:performance.getEntriesByType('measure').map(x=>({name:x.name,ms:x.duration}))};});
 const sizes = result.files.map(file => { const body=readFileSync(join(root,'dist',file)); return {file,raw:body.length,gzip:gzipSync(body).length}; });
 if(process.argv.includes('--profile') && rate===4) {
   const {profile}=await cdp.send('Profiler.stop');
   writeFileSync(join(out,`${label}.cpuprofile`),JSON.stringify(profile));
   console.log('CPU hot spots', profile.nodes.filter(n=>n.hitCount).sort((a,b)=>(b.hitCount??0)-(a.hitCount??0)).slice(0,12).map(n=>({name:n.callFrame.functionName,line:n.callFrame.lineNumber,hits:n.hitCount,url:n.callFrame.url.split('/').pop()})));
 }
 result.rate=rate;results.push({...result,sizes});console.log(JSON.stringify({...result,files:undefined,frames:undefined,raw:sizes.reduce((n,b)=>n+b.raw,0),gzip:sizes.reduce((n,b)=>n+b.gzip,0),tasks:result.tasks.map((x:any)=>Math.round(x.ms))}));await context.close();
}
 if (results.length) writeFileSync(join(out,`${label}.json`),JSON.stringify(results,null,2));
 if (process.argv.includes('--walks') || process.argv.includes('--walks-only')) {
   const walks = [];
   for (const mode of ['first', 'growing', 'homes', 'leak'] as const) {
     const only = process.argv.find(arg => arg.startsWith('--walk='));
     if (only && only.slice(7) !== mode) continue;
     const context = await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:2,hasTouch:true,isMobile:true});
     const page = await context.newPage(), cdp = await context.newCDPSession(page);
     await cdp.send('Emulation.setCPUThrottlingRate', {rate:4});
     await page.addInitScript(() => {
       // Attribute main-thread work even when it runs between animation callbacks.
       const wrap = (owner: object, key: string, label: (...args: unknown[]) => string, threshold = 2) => {
         const target = owner as Record<string, (...args: unknown[]) => unknown>, original = target[key]!;
         target[key] = function (...args) {
           const start = performance.now();
           try { return original.apply(this,args); }
           finally {
             const end = performance.now();
             if (end - start >= threshold) performance.measure(label(...args),{start,end});
           }
         };
       };
       Object.defineProperty(window,'beaver',{ configurable:true, set(g: Game) {
         Object.defineProperty(window,'beaver',{configurable:true,writable:true,value:g});
         wrap(g.stage,'prepare',part => `compile ${((part as {name?: string})?.name || 'unnamed scene')}`);
         wrap(g.homes.view,'rebuild',() => 'rebuild homes');
         wrap(g.stage,'resize',() => 'resize render targets');
         wrap(g.stage.picture,'render',() => 'submit picture',20);
         wrap(g,'tick',() => 'update town',20);
       } });
     });
     const errors: string[] = [];
     page.on('pageerror', e => errors.push(e.message));
     await page.goto(`${server.url}/?q=low`);
     await page.waitForFunction('window.beaver?.arrival.ready', undefined, {timeout:120000});
     const plots = LOTS.slice(0, 6).map((lot, i) => ({owner:`test-${i}`,lot:lot.id,name:`Lodge ${i + 1}`,row:0,rev:1,parts:starter(0).flatMap(s => s.do === 'place' ? [{...s.part,by:`test-${i}`}] : [])}));
     if (mode === 'leak') {
       await page.waitForFunction('beaver.town.wilds?.built && beaver.leak.state.built');
       const from = await page.evaluate(() => {
         const g = (window as unknown as {beaver:Game}).beaver;
         g.straightIn();
         return g.me.at.toArray();
       });
       const at = PLUG.stand, hops = Math.max(1,Math.ceil(Math.hypot(at[0]-from[0],at[1]-from[1],at[2]-from[2])/9));
       for (let i = 1; i <= hops; i++) {
         await page.evaluate(([x,y,z,yaw]) => (window as unknown as {beaver:Game}).beaver.me.place(x,y,z,yaw), [
           from[0]+(at[0]-from[0])*i/hops, from[1]+(at[1]-from[1])*i/hops, from[2]+(at[2]-from[2])*i/hops, PLUG.yaw+Math.PI,
         ] as [number,number,number,number]);
         await page.waitForTimeout(850);
       }
       await page.evaluate(() => {
         const g = (window as unknown as {beaver:Game}).beaver;
         g.link.send({t:'leak',do:'pull'});
       });
       await page.waitForFunction('beaver.leak.state.on');
     }
     if (mode === 'growing') await page.waitForTimeout(700);
     if (mode === 'homes') await page.waitForFunction('beaver.town.wilds?.built');
     const result = await page.evaluate(async ({mode, plots}) => {
       const g = (window as unknown as {beaver:Game}).beaver, s = g.stage, gl = s.gl;
       g.straightIn();
       if (mode === 'homes') g.homes.view.plots(plots, '', '');
       // Repeat the same walking-speed rail independently of collision, network pacing and input.
       const through: [number,number][] = mode === 'homes' ? [[-2,8],[-16,54],[-63,114],[-8,206]] : [[-2,8],[-10,55],[-12,125],[-8,206]];
       const route = [...through, ...through.slice(0,-1).reverse()];
       const lengths = route.slice(1).map(([x,z],i)=>Math.hypot(x-route[i]![0],z-route[i]![1]));
       const metres = lengths.reduce((sum,n)=>sum+n,0), first = performance.now();
       const tasks: [number,number][] = [], frames = [];
       const observer = new PerformanceObserver(list=>{for(const e of list.getEntries())tasks.push([e.startTime,e.duration]);});
       observer.observe({type:'longtask'});
       type Script = PerformanceEntry & {invoker:string; sourceFunctionName:string; sourceURL:string};
       type LongFrame = PerformanceEntry & {scripts: Script[]; renderStart:number; styleAndLayoutStart:number};
       const longFrames: LongFrame[] = [];
       const longFrameObserver = new PerformanceObserver(list => longFrames.push(...list.getEntries() as LongFrame[]));
       if (PerformanceObserver.supportedEntryTypes.includes('long-animation-frame')) longFrameObserver.observe({type:'long-animation-frame'});
       let previous = first, submit = 0, calls = 0;
       const step = s.step.bind(s);
       gl.info.autoReset = false;
       s.step = dt => {
         const start = performance.now();
         gl.info.reset(); step(dt);
         submit = performance.now() - start; calls = gl.info.render.calls;
       };
       for (;;) {
         const now = await new Promise<number>(ok => requestAnimationFrame(ok));
         let left = Math.min(metres,(now-first)*.012), i = 0;
         while (i < lengths.length - 1 && left > lengths[i]!) left -= lengths[i++]!;
         const [x0,z0] = route[i]!, [x1,z1] = route[i+1]!, k = left / lengths[i]!;
         const x = x0+(x1-x0)*k, z = z0+(z1-z0)*k, yaw = Math.atan2(x1-x0,z1-z0);
         frames.push({at:now,gap:now-previous,submit,calls,x,z,valley:!!g.town.wilds?.built,leak:!!g.leak.news?.on});
         previous = now;
         g.me.place(x,g.town.walk.hill(x,z),z,yaw);
         g.eye.yaw = yaw;
         if (now - first >= metres / .012) break;
       }
       observer.disconnect();
       longFrameObserver.disconnect();
       const marks = performance.getEntriesByType('measure').filter(m=>m.startTime+m.duration >= first).map(m=>({name:m.name,start:m.startTime,ms:m.duration}));
       const worst = [...frames].sort((a,b)=>b.gap-a.gap).slice(0,5).map(f=>{
         const overlaps = (at:number, ms:number) => at < f.at && at + ms > f.at-f.gap;
         return {...f,tasks:tasks.filter(([at,ms])=>overlaps(at,ms)),marks:marks.filter(m=>overlaps(m.start,m.ms)).map(m=>m.name),
           longFrames:longFrames.filter(e=>overlaps(e.startTime,e.duration)).map(e=>({
             at:e.startTime,ms:e.duration,render:e.renderStart,layout:e.styleAndLayoutStart,
             scripts:e.scripts.map(s=>({ms:s.duration,invoker:s.invoker,fn:s.sourceFunctionName,file:s.sourceURL.split('/').at(-1)})),
           })),
         };
       });
       return {mode,frames,worst,marks};
     }, {mode, plots});
     walks.push(result);
     writeFileSync(join(out,`${label}-walks.json`),JSON.stringify(walks,null,2));
     console.log(result.mode, result.frames.length, 'frames', JSON.stringify(result.worst));
     await context.close();
     if (errors.length) throw new Error(errors.join('\n'));
   }
 }
}finally{await browser.close();await server.close();try{rmSync(data,{recursive:true,force:true});}catch{}}
