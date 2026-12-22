// Climb by keys, time the first dive without screenshots, then photograph one from both banks.
import type { Page } from 'playwright-core';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { judge, MUSHROOMS } from '../shared/flop.ts';
import { BOOM } from '../shared/plan.ts';

export async function flopScene(page: Page, out: string, snap: (p: Page, name: string) => Promise<void>, joinBank: () => Promise<Page>): Promise<void> {
  const run = <T>(js: string) => page.evaluate(js) as Promise<T>;
  const wait = (ms: number) => new Promise(r=>setTimeout(r,ms));
  await run('beaver.save.done.push("jump-key","tail-key");beaver.save.done.push("looks");beaver.slipIn()'); await page.waitForFunction("beaver.phase==='town'");
  await run(`beaver.me.place(${MUSHROOMS[0]!.at[0]},0,${MUSHROOMS[0]!.at[2]+2.1},Math.PI); beaver.open(null); beaver.flopBounces=[];`);
  await wait(500);
  await run('beaver.look([0.25,3.7,6.15],[6.4,9.3,-20],3)');
  await wait(500); await snap(page,'climb');
  if(process.argv.includes('--overview')) return;
  await run('beaver.look([16.42,1.9,-14.3],[14.61,1.38,-19.39],2)');
  await wait(350); await snap(page,'sign');
  // Catch the fourth cap at peak compression, before a screenshot can eat the rebound.
  await run(`beaver.look([17.4,4.25,-23.4],[13,4.56,-24.18],6);
    const onHit=beaver.me.on.bounce;
    beaver.me.on.bounce=i=>{
      beaver.flopBounces.push(i); onHit(i);
      if(i===3 && !window.compressed) requestAnimationFrame(()=>requestAnimationFrame(()=>{
        beaver.stage.gl.setAnimationLoop(null);window.compressed=true;
      }));
    }`);
  let target=0, captured=false, start=Date.now(), reached=false, lastLog=0;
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
    if(!captured && s.hits.length && await run('window.compressed')) {
      captured=true; await snap(page, 'squash');
      await run('beaver.stare=null;beaver.stage.start()');
    }
    if(tries%25===0)console.log('climbing',target,s.at.map(n=>+n.toFixed(1)),s.v.map(n=>+n.toFixed(1)));
    if(tries>50&&s.at[1]!<0.3)throw new Error(`climb fell before mushroom ${target}: ${JSON.stringify(s)}`);
    await wait(75);
  }
  await page.keyboard.up('Space'); await page.keyboard.up('KeyW');
  if(!reached)throw new Error('climb did not reach the board');
  // Like a person: look somewhere, press forward, and go there. Nothing may turn the picture on its own up here.
  for (const [x, y, z] of [MUSHROOMS.at(-1)!.at, [BOOM.from[0] - 0.8, BOOM.from[1], BOOM.from[2] + 3.5]] as [number, number, number][]) for (const yaw of [0.2, 1.1, -1.1]) {
    await run(`beaver.me.place(${x},${y},${z},${yaw});beaver.eye.yaw=${yaw};beaver.input.sinceLook=0`); await wait(900);
    const seen = await run<number>(`(()=>{const e=beaver.stage.camera.matrixWorld.elements;return Math.atan2(-e[8],-e[10])})()`), from = await run<number[]>('beaver.me.at.toArray()');
    await page.keyboard.down('KeyW'); await wait(110); await page.keyboard.up('KeyW'); await wait(60);
    const to = await run<number[]>('beaver.me.at.toArray()'), went = Math.atan2(to[0]! - from[0]!, to[2]! - from[2]!), off = (v: number) => Math.abs(Math.atan2(Math.sin(v), Math.cos(v)));
    console.log('look', yaw, 'screen', seen.toFixed(2), 'went', went.toFixed(2));
    if (off(seen - yaw) > 0.12) throw new Error('something turned the picture at the top');
    if (Math.hypot(to[0]! - from[0]!, to[2]! - from[2]!) > 0.05 && off(went - seen) > 0.45) throw new Error('forward is not where the screen looks');
  }
  await run(`beaver.me.place(${MUSHROOMS.at(-1)!.at.join(',')},0)`); await wait(400);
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
  const dive = async (flat: boolean) => {
    await run('beaver.eye.yaw=0;beaver.input.sinceLook=0');
    await page.keyboard.down('KeyW'); await page.keyboard.down('Space');
    await wait(250); await page.keyboard.up('Space');
    await wait(flat ? 1170 : 1040); await page.keyboard.up('KeyW');
    if (flat) await page.keyboard.press('KeyF');
  };
  const water = () => page.waitForFunction('beaver.me.inWater', undefined, { timeout: 6000 });
  const ready = () => page.waitForFunction('beaver.flopJudges.current', undefined, { timeout: 6000 });
  const onBoard = async () => {
    await run(`beaver.me.place(0,18,${BOOM.to[2]-0.6},0)`);
    await wait(5100); // Let the room observe the position again, including its movement allowance.
  };
  await run(`window.framesInAir=[];let before=0;
    requestAnimationFrame(function measure(now){
      if(beaver.me.diving && before) framesInAir.push(now-before);
      before=now;
      if(!beaver.me.inWater) requestAnimationFrame(measure);
    })`);
  await dive(true); await water();
  const raw = await run<number[]>('framesInAir'), sorted = [...raw].sort((a,b)=>a-b);
  if (!raw.length || !captured) throw new Error('Missing flight or contact');
  const geometry = await run('({buildMs:performance.getEntriesByName("build-2").at(-1)?.duration})');
  const report = { climbMs, geometry, rawFrames:raw, rawMeanMs: raw.reduce((a,b)=>a+b,0)/raw.length, rawP95Ms:sorted[Math.floor(sorted.length*.95)], maxMs:sorted.at(-1) };
  writeFileSync(join(out,'measurements.json'),JSON.stringify(report,null,2));
  console.log(JSON.stringify({...report,rawFrames:undefined}));
  await ready();
  if (!await run('beaver.flopJudges.watching && beaver.flopJudges.current.by===beaver.myId')) throw new Error('No close-up for diver');
  await page.keyboard.down('KeyA'); await wait(200); await page.keyboard.up('KeyA');
  if (await run('beaver.flopJudges.watching')) throw new Error('Walking did not release the camera');

  const bank = await joinBank();
  await bank.waitForFunction('window.beaver?.arrival.ready', undefined, { timeout:60000 });
  await bank.evaluate('beaver.save.done.push("jump-key","tail-key");beaver.save.done.push("looks");beaver.slipIn();beaver.me.place(4.85,0,1.2,-2.2);beaver.open(null)');
  await onBoard();
  // The spectator turns to follow the dive, then stays put for the marks.
  await bank.evaluate('beaver.look([4.5,2.75,1],[0,15,-1.4],15)');
  await dive(true);
  await snap(bank,'bank-fall');
  await bank.evaluate('beaver.look([4.5,2.75,1],[0,1.3,1.9],15)');
  await page.waitForFunction('beaver.me.at.y<6.6');
  await snap(page,'fall-flat');
  await water(); await wait(215); await Promise.all([snap(page,'splash'),snap(bank,'bank-splash')]);
  await bank.evaluate('beaver.look([4.5,2.75,1],[0,1.4,-6],15)');
  await wait(590); await snap(page,'surface');
  await bank.evaluate('window.beforeCards=beaver.stage.camera.quaternion.clone()');
  if (!await bank.evaluate('beaver.time-beaver.flopJudges.called<2')) throw new Error('Bank missed the splash');
  await ready();
  for (const [i,name] of ['bramble','plonk','frog'].entries()) {
    await page.waitForFunction(`beaver.flopJudges.shown===${i} && beaver.time-beaver.flopJudges.began>${i*1.53+0.31}`);
    if (!await run(`beaver.flopJudges.watching && beaver.town.flop.jury.cards.every((c,j)=>c.group.visible===(j<=${i})) &&
      document.querySelector(".tag.town:not([hidden])")?.textContent.includes(beaver.flopJudges.current.lines[${i}])`)) throw new Error('Missing close-up or speech for '+name);
    await snap(page,name);
    if(i===1) {await page.waitForFunction('beaver.time-beaver.flopJudges.began>2.58');await snap(page,'looks-away');}
  }
  await bank.waitForFunction('beaver.flopJudges.shown===2',undefined,{timeout:4500});
  if (!await bank.evaluate('!beaver.flopJudges.watching && beaver.stage.camera.position.distanceTo({x:4.5,y:2.75,z:1})<0.01 && beaver.stage.camera.quaternion.angleTo(beforeCards)<0.01')) throw new Error('Spectator camera moved');
  await wait(260); await snap(bank,'bank-cards');
  await bank.context().close();
  await page.waitForFunction('!beaver.flopJudges.current && !beaver.flopJudges.watching');
  await onBoard(); await dive(false); await snap(page,'fall-feet'); await water(); await wait(220); await snap(page,'plip');
  await ready(); await wait(3640); await snap(page,'cards-feet');
  await page.waitForFunction('!beaver.flopJudges.current');
  // Art fixtures only. The real room controls the three attempts above. No synthetic results are sent.
  const marks = [true,false].map((high,i)=>{
    const f = {height: high?24:5, turns:high?3:0, flat:high?1:0, feet:!high, x:0,z:high?0:7.9, bell:false,plonk:high,together:false};
    return {...f,...judge(f),id:i+4,name:high?'Thimble':'Acorn',at:Date.now()};
  });
  for (const [i, mark] of marks.entries()) {
    await run('beaver.flopJudges.splash(beaver.time,true)');
    await wait(2350);
    await run(`beaver.flopJudges.receive({...${JSON.stringify(mark)},by:beaver.myId},[])`);
    await wait(3800); await snap(page,i?'terrible':'superb');
    await page.waitForFunction('!beaver.flopJudges.current');
  }
  await run(`beaver.me.place(0,1,7,Math.PI);beaver.eye.yaw=1.77;beaver.eye.pitch=0.04;beaver.input.sinceLook=0`);
  await wait(820); await snap(page,'board-empty');
  await run(`beaver.flopJudges.receive(null,[${JSON.stringify(marks[0])},{name:'Curious Maple',score:7.5},${JSON.stringify(marks[1])}])`);
  await wait(380); await snap(page,'board');
  await run(`beaver.me.place(${MUSHROOMS.at(-1)!.at.join(',')},0)`);
  await wait(950); await snap(page,'jump');
}
