// Compare the committed baseline and working tree without changing either, in disposable muted browsers.
import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, resolve } from 'node:path';
import { chromium } from 'playwright-core';
import { open } from '../server/main.ts';

const root=resolve('.'),temp=mkdtempSync(join(tmpdir(),'folk-loading-')),out=resolve('artifacts/folk');mkdirSync(out,{recursive:true});
const base=process.argv.find(a=>a.startsWith('--base='))?.slice(7)??'HEAD';
const changed=new Set(execFileSync('git',['diff','--name-only',base],{encoding:'utf8'}).trim().split(/\r?\n/));
const results:any[]=[];
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--mute-audio','--use-angle=d3d11','--enable-gpu','--ignore-gpu-blocklist','--autoplay-policy=user-gesture-required']});
try {
  for(const baseline of [true,false]){
    const dist=join(temp,baseline?'before':'after');mkdirSync(dist,{recursive:true});
    await build({entryPoints:{main:'src/main.ts',carver:'src/engine/carver.ts','chunks/carver':'src/engine/carver.ts'},outdir:dist,bundle:true,format:'esm',splitting:true,minify:true,target:'es2022',define:{__DEV__:'false'},plugins:baseline?[{name:'committed-baseline',setup(b){b.onLoad({filter:/\.ts$/},args=>{const path=relative(root,args.path).replaceAll('\\','/');if(!changed.has(path))return;return {contents:execFileSync('git',['show',`${base}:${path}`],{encoding:'utf8'}),loader:'ts'};});}}]:[]});
    cpSync('public',dist,{recursive:true});cpSync('world',join(dist,'world'),{recursive:true});
    const server=await open({port:0,host:'127.0.0.1',dataDir:join(temp,baseline?'data-before':'data-after'),publicOrigin:null,dist});
    try {for(let run=0;run<5;run++){
      const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true});const page=await context.newPage();
      await page.addInitScript(()=>{const w=window as any;w.folkTiming={script:0,ready:0,frames:[]};let last=0;const frame=(t:number)=>{if(last)w.folkTiming.frames.push(t-last);last=t;if(w.beaver&&!w.folkTiming.script)w.folkTiming.script=t;if(w.beaver?.arrival.ready&&!w.folkTiming.ready)w.folkTiming.ready=t;if(!w.folkTiming.ready)requestAnimationFrame(frame);};requestAnimationFrame(frame);});
      await page.goto(server.url+'/?q=low');await page.waitForFunction('(window as any).folkTiming.ready'.replace('(window as any)','window'),undefined,{timeout:90000});
      results.push(await page.evaluate(({baseline,run})=>{const w=window as any;return {baseline,run,...w.folkTiming,measures:performance.getEntriesByType('measure').map(m=>({name:m.name,ms:m.duration}))};},{baseline,run}));await context.close();
    }}finally{await server.close();}
  }
  writeFileSync(join(out,'loading.json'),JSON.stringify(results,null,2));
  const median=(a:number[])=>a.sort((x,y)=>x-y)[Math.floor(a.length/2)]!;
  const before=median(results.filter(r=>r.baseline).map(r=>r.ready-r.script)),after=median(results.filter(r=>!r.baseline).map(r=>r.ready-r.script));
  console.log(JSON.stringify({before,after,delta:after-before,folkBuild:results.filter(r=>!r.baseline).map(r=>r.measures.find((m:any)=>m.name==='build-folk')?.ms)}));
}finally{await browser.close();rmSync(temp,{recursive:true,force:true});}
