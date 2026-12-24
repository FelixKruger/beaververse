// node tools/play.ts hill [--phone] [--tag=take] or hill-pair
import type { Page } from 'playwright-core';
import type { Game } from '../src/game/game.ts';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { back, hillAt, local, world } from '../shared/hill.ts';
import { groundHeight } from '../shared/plan.ts';
import assert from 'node:assert/strict';

type Point=[number,number,number];
interface Shot { name:string; time:number; from:Point; to:Point; zoom:number; hour:number }
function shots(phone:boolean) {
  const list:Shot[]=[];
  for(const [name,times] of Object.entries({
    crossroads:[2206,2213,2219,2226,2254,2310], dam:[2210,2220,2232,2290,2350,42],
    ride:[826,850,877,904,936,966], foot:[2278,2280,2282,2283,2283.6,2285],
    portrait:[2256], pond:[2289], sleep:[2180], door:[2290], root:[2290], nose:[2291], far:[850],
  })) for(const [i,time] of times.entries()) {
    const h=hillAt(time*1000), p=(x:number,y:number,z:number):Point=>{const q=world(h,x,z);return [q.x,h.y+y,q.z];};
    const shot=(from:Point,to:Point,zoom=1,hour=.12)=>list.push({name:name+'-'+i,time,from,to,zoom,hour});
    switch(name) {
      case 'crossroads':shot([-16,groundHeight(-16,206)+6.7,206],[-36,16,309],phone?1.04:2.15,time/2400); break;
      case 'dam':shot([15,19,-30],[-18,13,310],phone?2:4.4,time/2400); break;
      case 'ride':shot(p(1,26.4,-1.7),p(31,20,9),phone?.6:.8,.32); break;
      case 'foot':{
        const f=hillAt(2281000).feet[2];
        shot([f.x+2,groundHeight(f.x+2,f.z+14)+1.65,f.z+14],[f.x,f.y+3.8,f.z],phone?.56:.96,.22);
        break;
      }
      case 'portrait':shot(p(-37,12,43),p(0,14,5),phone?.5:1);break;
      case 'pond':shot(p(-3,28,8),p(1,23,-1),phone?.67:1);break;
      case 'sleep':shot(p(41,16,29),p(0,20,0),phone?.55:1,.49);break;
      case 'door':shot(p(-21,10,3),p(-15,10,-1),phone?.67:1,.52);break;
      case 'root':shot(p(31,4,4),p(14,11,0),phone?.65:.8);break;
      case 'nose':shot(p(13,5,33),p(2,9,21),phone?.64:1);break;
      case 'far':shot([-339,68,44],[h.x,h.y+19,h.z],1,.31);break;
    }
  }
  return list;
}

export async function hillScene(a:Page,b:Page|null,folder:string,phone:boolean,flags:string[]) {
  const tag=flags.find(f=>f.startsWith('--tag='))?.slice(6).replace(/[^a-z0-9-]/gi,'')||'latest';
  const out=join(folder,tag);
  mkdirSync(out,{recursive:true});
  for(const p of b?[a,b]:[a]) await p.waitForFunction('beaver.town.hill && beaver.phase==="town"',undefined,{timeout:90000});
  if(b) return pair(a,b,out);
  const session=await a.context().newCDPSession(a);
  const images=shots(phone);
  await a.evaluate(()=>{
    const g=(window as unknown as {beaver:Game}).beaver;
    g.stage.gl.setAnimationLoop(null);
    g.stage.gl.info.autoReset=false;
    g.stage.gl.debug.checkShaderErrors=true;
    let calls=0;
    g.town.hill!.group.traverse(o=>{o.onBeforeRender=()=>{calls++};o.onBeforeShadow=()=>{calls++};});
    Object.assign(window,{count:()=>{const n=calls;calls=0;return n;}});
  });
  if(!flags.includes('--draft')) {
    await session.send('Emulation.setCPUThrottlingRate',{rate:4});
    await entry(a,phone);
    await session.send('Emulation.setCPUThrottlingRate',{rate:1});
    if(flags.includes('--entry')) return;
  }
  const h=hillAt(2256000), start=world(h,25,0);
  await a.evaluate(({x,y,z,yaw})=>{
    const g=(window as unknown as {beaver:Game}).beaver;
    const start=performance.now();
    Object.defineProperty(g.link,'now',{configurable:true,get:()=>2256000+performance.now()-start});
    g.me.place(x,y,z,yaw);
    g.eye.yaw=yaw;g.eye.cut();
    g.stage.start();
  },{...start,y:groundHeight(start.x,start.z),yaw:h.yaw-Math.PI/2});
  await a.waitForTimeout(800);
  if(phone) {
    await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:78,y:653}]});
    await session.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:78,y:596}]});
  } else await a.keyboard.down('KeyW');
  await a.waitForTimeout(2450);
  await a.screenshot({path:join(out,'climb.png'),scale:'css'});
  await a.waitForTimeout(1600);
  if(phone) await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  else await a.keyboard.up('KeyW');
  await a.waitForTimeout(350);
  const climbed=await a.evaluate(()=> (window as unknown as {beaver:Game}).beaver.me.at.toArray());
  console.log('climb',climbed,phone?'thumb':'W');
  await a.screenshot({path:join(out,'top.png'),scale:'css'});
  assert.ok(climbed[1]>h.y+20,'did not climb');
  await a.evaluate(()=> (window as unknown as {beaver:Game}).beaver.stage.gl.setAnimationLoop(null));
  for(const shot of images) {
    if(flags.includes('--draft')&&/-[1245]$/.test(shot.name)) continue;
    const info=await a.evaluate(async (s)=>{
      const {beaver:g,count}=window as unknown as {beaver:Game;count:()=>number}, stage=g.stage, c=stage.camera, gl=stage.gl;
      const frame=()=>new Promise(ok=>requestAnimationFrame(ok));
      Object.defineProperty(g.link,'now',{configurable:true,get:()=>s.time*1000});
      const lock=()=>{c.position.set(...s.from); c.lookAt(...s.to);c.zoom=s.zoom;c.updateProjectionMatrix();c.updateMatrixWorld();};
      const old=stage.setHour;
      stage.setHour=()=>old.call(stage,s.hour); stage.setHour(s.hour);stage.before.unshift(lock);
      const p=c.position.clone().set(...s.from), v=c.position.clone().set(...s.to).sub(p).normalize();
      for(let j=0;j<200;j++) {
        await frame();
        g.me.place(p.x-v.x*2,p.y-1.6,p.z-v.z*2,0);stage.focus.copy(g.me.at);
        gl.info.reset(); count(); stage.step(1/60);
        if(j>8&&!g.town.wilds!.patches.growing) break;
      }
      const canvas=document.createElement('canvas');
      canvas.width=innerWidth;canvas.height=innerHeight;
      canvas.getContext('2d')!.drawImage(gl.domElement,0,0,innerWidth,innerHeight);
      stage.before.shift();stage.setHour=old;
      return {calls:count(),total:gl.info.render.calls,image:canvas.toDataURL('image/jpeg',.95)};
    },shot);
    console.log(shot.name,info.calls,'of',info.total);
    writeFileSync(join(out,shot.name+'.jpg'),Buffer.from(info.image.split(',')[1],'base64'));
    if(info.calls>(phone?6:14)) throw Error('Hill over draw budget');
  }
  console.log(out);
}

// Turn into view before visiting the hill or taking any pictures, then
// repeat the same turn with only the hill's draws switched off.
async function entry(a:Page,phone:boolean) {
  const measure=(visible:boolean)=>a.evaluate(async (visible)=>{
    const {beaver:g,count}=window as unknown as {beaver:Game;count:()=>number};
    const s=g.stage,c=s.camera,gl=s.gl,ms:number[]=[],gaps:number[]=[];
    let calls=0,last=0,angle=Math.PI,clock=2256000,entered=-1,show=false;
    const submit:number[]=[], slow:number[]=[];
    Object.defineProperty(g.link,'now',{configurable:true,get:()=>clock});
    const body=g.town.hill!.body.children[0], old=body.onBeforeRender;
    body.onBeforeRender=(...args)=>{old.apply(body,args);if(entered<0)entered=ms.length;};
    const lock=()=>{
      c.position.set(-27,7,252);c.zoom=1;c.lookAt(-27+60*Math.sin(angle),12,252+60*Math.cos(angle));
      c.updateProjectionMatrix();c.updateMatrixWorld();
      g.town.hill!.group.visible=show;
    };
    s.before.unshift(lock);
    const ctx=gl.getContext(), pixel=new Uint8Array(4);
    // Let the valley finish its own nearby patches while the hill is
    // still hidden. A camera turn should not also be a teleport.
    let loading=0;
    for(let i=-45;i<150;i++) {
      const t=await new Promise<number>(ok=>requestAnimationFrame(ok));
      angle=Math.PI*(1-Math.min(1,Math.max(0,i/75)));
      show=visible && i>=0;
      clock+=1000/60;
      g.me.place(-27,6,252,0);
      gl.info.reset();count();
      const start=performance.now();
      s.step(1/60);
      if(i===-10 && g.town.wilds!.patches.growing && loading++<400) i--;
      if(i>=0) submit.push(performance.now()-start);
      ctx.readPixels(0,0,1,1,ctx.RGBA,ctx.UNSIGNED_BYTE,pixel);
      if(i>=0) {
        ms.push(performance.now()-start);gaps.push(t-last);calls=Math.max(calls,count());
        if(ms[i]>50) slow.push(i);
      }
      last=t;
    }
    s.before.shift();
    body.onBeforeRender=old;
    return {calls,frames:ms.length,entered,entry:ms[entered],submitMax:Math.max(...submit),max:Math.max(...ms),
      p95:ms.sort((x,y)=>x-y)[142],gaps:Math.max(...gaps),over50:slow};
  },visible);
  for(const visible of [true,false]) {
    const perf=await measure(visible);
    console.log('4x, stage plus readback',visible?'visible':'hidden',perf);
    assert.ok(perf.calls<=(phone?6:14));
    if(visible) assert.ok(perf.entered>0 && perf.calls>0);
    else assert.equal(perf.calls,0);
  }
}

async function pair(a:Page,b:Page,out:string) {
  // Only the epoch and starting places are fixtures. The two pages use
  // separate saves, live sockets, normal move packets and the room's pace.
  const pages=[a,b],start=Date.now(), h=hillAt(2240000);
  for(const [i,page] of pages.entries()) {
    const x=i?2:-2,z=4.4;
    await page.evaluate(({start,x,y,z,yaw,sit})=>{
      const g=(window as unknown as {beaver:Game}).beaver;
      Object.defineProperty(g.link,'now',{configurable:true,get:()=>2240000+Date.now()-start});
      g.me.place(x,y,z,yaw);g.eye.yaw=yaw;g.eye.cut();g.me.sitting=sit;
    },{start,...world(h,x,z),y:back(h,x,z),yaw:h.yaw+(i?1:-1)*2.73,sit:!!i});
  }
  for(const page of pages) await page.waitForFunction('beaver.link.state==="live" && [...beaver.others.all.values()].some(o=>o.at.distanceTo(beaver.me.at)<5)',undefined,{timeout:55000});
  await a.waitForTimeout(1500);
  const sample=async(p:Page)=>p.evaluate(()=>{
    const g=(window as unknown as {beaver:Game}).beaver, o=[...g.others.all.values()][0];
    return {time:g.town.hill!.current!.time,me:g.me.at.toArray(),other:o.at.toArray(),mode:o.mode,shown:o.shown};
  });
  const startAt=await sample(a);
  let error=0,observed=0;
  for(let i=0;i<45;i++) {
    await a.waitForTimeout(200);
    const readings=await Promise.all(pages.map(sample));
    for(const [j,r] of readings.entries()) {
      const now=hillAt(r.time*1000), q=local(now,{x:r.other[0],z:r.other[2]});
      assert.ok(r.shown);
      assert.equal(r.mode,j?'stand':'sit');
      error=Math.max(error,Math.hypot(q.x-(j?-2:2),q.z-4.4,r.other[1]-back(now,q.x,q.z)));
      observed++;
    }
    if(i===0||i===44) for(const [j,p] of pages.entries()) {
      await p.evaluate(()=>{
        const g=(window as unknown as {beaver:Game}).beaver;
        const from=g.town.hill!.body.localToWorld(g.me.at.clone().set(0,27.3,innerWidth<600?17:10));
        const to=g.town.hill!.body.localToWorld(g.me.at.clone().set(0,24.5,3));
        g.look(from.toArray(),to.toArray(),1);g.eye.cut();
      });
      await p.waitForTimeout(150);
      await p.screenshot({path:join(out,'rider-'+j+'-'+i+'.png'),scale:'css'});
    }
  }
  const end=await sample(a),distance=Math.hypot(end.me[0]-startAt.me[0],end.me[2]-startAt.me[2]);
  console.log('two riders',out,{observed,error,distance});
  assert.ok(distance>2 && error<.32);
  // The tail input is local. Both browsers must see it and throw their
  // own beaver without an extra hill message or an operator in the room.
  for(const [i,page] of pages.entries()) {
    const r=await sample(page), now=hillAt(r.time*1000), x=i?-1.35:1.35,z=22;
    await page.evaluate(({x,y,z,yaw})=>{
      const g=(window as unknown as {beaver:Game}).beaver;
      g.me.sitting=false;g.me.place(x,y,z,yaw);g.eye.yaw=yaw;g.eye.cut();
    },{...world(now,x,z),y:back(now,x,z),yaw:now.yaw});
  }
  await a.waitForTimeout(2800);
  for(const page of pages) await page.evaluate(()=>{
    const g=(window as unknown as {beaver:Game}).beaver;
    const from=g.town.hill!.body.localToWorld(g.me.at.clone().set(14,22,37));
    const to=g.town.hill!.body.localToWorld(g.me.at.clone().set(0,17,22));
    g.look(from.toArray(),to.toArray(),7);g.eye.cut();
  });
  for(let i=0;i<3;i++) {
    await a.keyboard.press('KeyF',{delay:110});
    await a.waitForTimeout(650);
  }
  await Promise.all(pages.map(p=>p.waitForFunction('beaver.me.inAir && beaver.me.vel.y>6',undefined,{timeout:3500})));
  const up=await Promise.all(pages.map(sample));
  console.log('shared sneeze',up.map(r=>r.me[1]));
  await a.waitForTimeout(430);
  for(const [j,p] of pages.entries()) await p.screenshot({path:join(out,'sneeze-'+j+'.png'),scale:'css'});
}
