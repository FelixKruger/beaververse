// Muted, headless, disposable server. Records raw frame intervals and long tasks.
// node tools/loading.ts before|after [--profile]
// `script` is the first frame with window.beaver exposed, not the module's evaluation start.
// `ready` and `open` are navigation-relative milliseconds. First-paint filtering excludes pre-paint stalls.
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { bundle } from './build.ts';
const root = resolve(import.meta.dirname, '..'), label = process.argv[2] ?? 'after';
const out = join(root, 'artifacts/loading'); mkdirSync(out, {recursive:true});
await bundle();
const data = mkdtempSync(join(tmpdir(), 'nearly-timing-')), port = 4900 + process.pid % 100;
const server = spawn(process.execPath, ['server/main.ts'], {cwd:root, env:{...process.env, PORT:String(port), DATA_DIR:data}, stdio:'ignore'});
const browser = await chromium.launch({channel:'chrome', headless:true, args:['--mute-audio','--use-angle=d3d11','--enable-gpu','--ignore-gpu-blocklist','--autoplay-policy=user-gesture-required']});
const results = [];
try {
for(let i=0;i<60;i++){try{if((await fetch(`http://127.0.0.1:${port}/health`)).ok)break;}catch{} await new Promise(r=>setTimeout(r,100));}
for(const rate of [1,4]) {
 const context = await browser.newContext({viewport:{width:1280,height:720}}), page=await context.newPage();
 const cdp=await context.newCDPSession(page); await cdp.send('Emulation.setCPUThrottlingRate',{rate});
 await page.addInitScript(() => {
 const w=window as any; w.timing={frames:[],tasks:[],ready:0,open:0,script:0};
 new PerformanceObserver(list=>{for(const e of list.getEntries())w.timing.tasks.push({at:e.startTime,ms:e.duration});}).observe({type:'longtask',buffered:true});
 let last=0;
 function frame(now:number){const t=w.timing,g=w.beaver;if(last)t.frames.push({at:last,ms:now-last});last=now;
 if(g&&!t.script)t.script=now;if((g?.arrival ? g.arrival.ready : g?.town.built)&&!t.ready){t.ready=now;g.press();g.release();}if(g?.phase==='ride'&&!t.open)t.open=now;
 if(!t.open||now<t.open+2100)requestAnimationFrame(frame);else t.done=true;
 }requestAnimationFrame(frame);
 });
 page.on('pageerror',e=>console.log('pageerror',e.message));
 if(process.argv.includes('--profile') && rate===4) { await cdp.send('Profiler.enable');await cdp.send('Profiler.start'); }
 await page.goto(`http://127.0.0.1:${port}`);
 await page.waitForFunction('window.timing.done',undefined,{timeout:120000});
 const result=await page.evaluate(()=>{const t=(window as any).timing;const paint=performance.getEntriesByName('first-paint')[0]?.startTime??0;const frames=t.frames.filter((x:any)=>x.at>=paint);return {rate:0,paint,script:t.script,ready:t.ready,readyFromScript:t.ready-t.script,open:t.open,maxLoadingGap:Math.max(...frames.filter((x:any)=>x.at<t.open).map((x:any)=>x.ms)),maxRideGap:Math.max(...frames.filter((x:any)=>x.at>=t.open).map((x:any)=>x.ms)),tasks:t.tasks.filter((x:any)=>x.at>=paint),frames,marks:performance.getEntriesByType('measure').map(x=>({name:x.name,ms:x.duration}))};});
 if(process.argv.includes('--profile') && rate===4) {
   const {profile}=await cdp.send('Profiler.stop');
   writeFileSync(join(out,`${label}.cpuprofile`),JSON.stringify(profile));
   console.log('CPU hot spots', profile.nodes.filter(n=>n.hitCount).sort((a,b)=>(b.hitCount??0)-(a.hitCount??0)).slice(0,12).map(n=>({name:n.callFrame.functionName,line:n.callFrame.lineNumber,hits:n.hitCount,url:n.callFrame.url.split('/').pop()})));
 }
 result.rate=rate;results.push(result);console.log(JSON.stringify({...result,frames:undefined,tasks:result.tasks.map((x:any)=>Math.round(x.ms))}));await context.close();
}
 writeFileSync(join(out,`${label}.json`),JSON.stringify(results,null,2));
}finally{await browser.close();server.kill();try{rmSync(data,{recursive:true,force:true});}catch{}}
