import type { Page } from 'playwright-core';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { MUSHROOMS, } from '../shared/flop.ts';
import { BOOM } from '../shared/plan.ts';

export async function flopScene(page: Page, out: string, snap: (p: Page, name: string) => Promise<void>): Promise<void> {
  const run = <T>(js: string) => page.evaluate(js) as Promise<T>;
  const wait = (ms: number) => new Promise(r=>setTimeout(r,ms));
  await run('beaver.slipIn()'); await page.waitForFunction("beaver.phase==='town'");
  await run(`beaver.me.place(${MUSHROOMS[0]!.at[0]},0,${MUSHROOMS[0]!.at[2]+2.1},Math.PI); beaver.open(null); beaver.flopBounces=[]; const bounce=beaver.me.on.bounce; beaver.me.on.bounce=(i)=>{beaver.flopBounces.push(i);bounce(i)};`);
  await wait(500);
  await run(page.viewportSize()!.width < 600 ? `beaver.look([8,10,8],[4,10,-21],3)` : `beaver.look([19,11,3],[2,11,-23],3)`); await wait(600); await snap(page,'climb');
  if(process.argv.includes('--overview')) return;
  await run('beaver.stare=null');
  let target=0, jumped=false, start=Date.now(), reached=false, lastLog=0;
  await page.keyboard.down('Space');
  for(let tries=0;tries<1000;tries++) {
    const s=await run<{at:number[];v:number[];air:boolean;water:boolean;hits:number[]}>(`({at:beaver.me.at.toArray(),v:beaver.me.vel.toArray(),air:beaver.me.inAir,water:beaver.me.inWater,hits:beaver.flopBounces.slice(-1)})`);
    if(s.hits.length) target=Math.max(target,s.hits[0]!+1);
    const resting=MUSHROOMS[target];
    if(resting?.rest&&!s.air&&Math.abs(s.at[1]!-resting.at[1])<0.25)target++;
    if(target>=MUSHROOMS.length) { reached=true;break; }
    const m=MUSHROOMS[target]!, prev=MUSHROOMS[target-1];
    if(prev?.rest&&!s.air&&Math.abs(s.at[1]!-prev.at[1])<0.3) {await page.keyboard.up('Space');await page.keyboard.down('Space');}
    if(target!==lastLog){console.log('mushroom',target,Math.round((Date.now()-start)/100)/10,s.at.map(n=>+n.toFixed(2)));lastLog=target;}
    const dx=m.at[0]-s.at[0]!, dz=m.at[2]-s.at[2]!;
    const ux=dx*2.8-s.v[0]!*1.6, uz=dz*2.8-s.v[2]!*1.6;
    await run(`beaver.eye.yaw=${Math.atan2(ux,uz)};beaver.input.sinceLook=0;`);
    if(Math.hypot(dx,dz)<0.35&&Math.hypot(s.v[0]!,s.v[2]!)<0.6) await page.keyboard.up('KeyW');else await page.keyboard.down('KeyW');
    if(!jumped){jumped=true;}
    if(tries%25===0)console.log('climbing',target,s.at.map(n=>+n.toFixed(1)),s.v.map(n=>+n.toFixed(1)));
    if(tries>50&&s.at[1]!<0.3)throw new Error(`climb fell before mushroom ${target}: ${JSON.stringify(s)}`);
    await wait(75);
  }
  await page.keyboard.up('Space'); await page.keyboard.up('KeyW');
  if(!reached)throw new Error('climb did not reach the board');
  const climbMs=Date.now()-start; console.log('climb by keys',climbMs,'ms');
  // Walk the connecting shelf and the plank, using the same camera-relative forward key.
  const walkTo=async (x:number,z:number)=>{
    for(let i=0;i<240;i++){
      const p=await run<number[]>('beaver.me.at.toArray()'), d=Math.hypot(x-p[0]!,z-p[2]!);if(d<0.35)break;
      await run(`beaver.eye.yaw=${Math.atan2(x-p[0]!,z-p[2]!)};beaver.input.sinceLook=0;`);await page.keyboard.down('ShiftLeft');await page.keyboard.down('KeyW');await wait(65);
    }await page.keyboard.up('KeyW');await page.keyboard.up('ShiftLeft');await wait(450);console.log('walked',x,z,await run('beaver.me.at.toArray()'));
  };
  await walkTo(BOOM.from[0], BOOM.from[2]+0.8); await walkTo(BOOM.to[0], BOOM.to[2]-0.6);
  if(!await run('beaver.me.at.y>17 && beaver.me.at.z>-8'))throw new Error('walk missed the board tip');
  await snap(page,'view');
  const metrics:number[]=[];
  await run(`window.flopFrames=[];let before=performance.now();const measure=(now)=>{if(beaver.me.diving)window.flopFrames.push(now-before);before=now;requestAnimationFrame(measure)};requestAnimationFrame(measure)`);
  for(const good of [true,false]) {
    if(!good) { // Second fixture starts on the board; the first proved the full climb.
      await run(`beaver.me.place(0,18,${BOOM.to[2]-0.6},0)`);await wait(6500);
    }
    await run('beaver.eye.yaw=0;beaver.input.sinceLook=0');await page.keyboard.down('KeyW');await page.keyboard.down('Space');await wait(250);await page.keyboard.up('Space');await wait(250);await page.keyboard.up('KeyW');
    if(good){await page.keyboard.down('KeyW');await wait(950);await page.keyboard.up('KeyW');await page.keyboard.press('KeyF');await wait(180);}
    await snap(page,good?'fall-flat':'fall-feet');
    for(let i=0;i<25;i++){metrics.push(await run<number>('beaver.stage.frameMs'));if(await run('beaver.me.inWater'))break;await wait(80);}
    await page.waitForFunction('beaver.me.inWater',undefined,{timeout:8000});
    await wait(5200); await snap(page,good?'cards-flat':'cards-feet');
    const f=await run('beaver.flopJudges.current');console.log('judged',JSON.stringify(f));if(!f)throw new Error('the room sent no cards');
    await wait(8500);
  }
  const raw=await run<number[]>('window.flopFrames');const sorted=[...raw].sort((a,b)=>a-b);
  const geometry=await run('({buildMs:performance.getEntriesByName("build-6").at(-1)?.duration})');
  const report={climbMs,geometry,rawFrames:raw,rawMeanMs:raw.reduce((a,b)=>a+b,0)/raw.length,rawP95Ms:sorted[Math.floor(sorted.length*.95)],fallFrames:metrics,meanMs:metrics.reduce((a,b)=>a+b,0)/metrics.length,maxMs:Math.max(...metrics)};
  writeFileSync(join(out,'measurements.json'),JSON.stringify(report,null,2));console.log(JSON.stringify({...report,rawFrames:undefined,fallFrames:undefined}));
}
