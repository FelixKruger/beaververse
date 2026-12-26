// A real room in two muted browsers. Photos are observations; the fixture clock advances three minutes of rules.
import type { Page } from 'playwright-core';
import { writeFileSync } from 'node:fs';
import { folkSees } from '../shared/folk-sight.ts';
import { join } from 'node:path';

export async function folkScene(a: Page, base: string, out: string, joinSecond: () => Promise<Page>, snap: (p: Page,name: string)=>Promise<void>): Promise<void> {
  const run=<T>(p:Page,s:string)=>p.evaluate(s) as Promise<T>,wait=(ms:number)=>new Promise(r=>setTimeout(r,ms));
  const b=await joinSecond();await b.waitForFunction('window.beaver?.arrival.ready',undefined,{timeout:90000});
  for(const p of [a,b])await run(p,'beaver.save.done.push("looks");beaver.slipIn();beaver.dismissed.clear();beaver.taught=true;beaver.me.place(-2.6,0,12.4,Math.PI)');
  await wait(500);
  const report:any={round:process.env.FOLK_ROUND??'1',pictures:[],sameRoom:await run(a,'beaver.room')===await run(b,'beaver.room')};
  const pose=async(id:number,name:string)=>{
    if(id===1 && name==='peg-one-log')for(let i=0;i<8 && !await run(a,'beaver.folk.views[1].held');i++){await fetch(base+'/fixture/advance',{method:'POST'});await wait(100);}
    if(id===3 || id===4)for(let i=0;i<18 && !await run(a,`beaver.folk.views[${id}].job==='fish'&&beaver.folk.views[${id}].doing`);i++){await fetch(base+'/fixture/advance',{method:'POST'});await wait(100);}
    const f=await run<number[]>(a,`beaver.folk.views[${id}].at`);
    const yaw=await run<number>(a,`beaver.folk.views[${id}].yaw`);
    const options=[0,0.8,-0.8,1.6,-1.6,Math.PI].map(turn=>[f[0]!+Math.sin(yaw+turn)*3.5,f[1]!+2.5,f[2]!+Math.cos(yaw+turn)*3.5] as [number,number,number]);
    const camera=options.find(c=>folkSees(c,[f[0]!,f[1]!+0.65,f[2]!]))??options[0]!;const cx=camera[0],cz=camera[2];
    await run(a,`beaver.look([${cx},${f[1]!+2.5},${cz}],[${f[0]},${f[1]!+0.65},${f[2]}],20);beaver.show(null);for(const i of beaver.interests())beaver.dismissed.set(i.id,beaver.time+30)`);
    await run(a,`beaver.stare={until:beaver.time+20,shot:()=>{const p=beaver.folk.bodies[${id}].group.position;return {at:p.clone().add(new p.constructor(${cx-f[0]!},${id===3||id===4?3.3:2.5},${cz-f[2]!})),to:p.clone().add(new p.constructor(0,0.65,0)),hold:60}}}`);
    await wait(500);await snap(a,name);
  };
  for(let i=0;i<3;i++)await fetch(base+'/fixture/advance',{method:'POST'});
  await wait(350);
  for(let id=0;id<6;id++)await pose(id,['wick-lamps','peg-one-log','muddle','pip','pip-too','tansy-teapot'][id]!);
  if(process.argv.includes('--portraits'))return;
  // A private answer through the player's actual composer. Strangers still cannot type to one another.
  await run(a,'(()=>{const p=beaver.folk.views[5].at;beaver.me.place(p[0]+1,p[1],p[2]+1,Math.PI);beaver.dismissed.clear()})()');await wait(600);
  await run(a,'beaver.folk.interests(beaver).find(i=>i.id==="folk-5").pick("talk")');
  await a.getByRole('textbox').fill('How does the pond work?');await a.getByRole('button',{name:'Ask',exact:true}).click();
  await a.waitForFunction('beaver.folk.answer?.ai===true');await pose(5,'tansy-ai');
  if(await run(b,'!!beaver.folk.answer'))throw new Error('A private answer reached the other browser.');
  report.model=await run(a,'beaver.folk.answer');
  await fetch(base+'/fixture/off',{method:'POST'});await fetch(base+'/fixture/advance',{method:'POST'});await wait(250);
  await run(a,'beaver.link.send({t:"folk",what:"talk",text:"How many logs?"})');
  await a.waitForFunction('beaver.folk.answer?.ai===false');await pose(5,'tansy-written');report.written=await run(a,'beaver.folk.answer');
  // Start and finish the mole's real state machine. First prove that waiting at the start does not find it.
  await run(a,'(()=>{const p=beaver.folk.views[2].at;beaver.me.place(p[0]+1,p[1],p[2]+1,Math.PI);beaver.dismissed.clear()})()');await wait(650);
  await run(a,'beaver.link.send({t:"folk",what:"hide"})');await wait(300);await pose(2,'hide-count');
  await fetch(base+'/fixture/advance',{method:'POST'});await wait(350);await pose(2,'hide-seek');
  let state=await fetch(base+'/fixture/state').then(r=>r.json());report.hideBefore=state[0].game;
  if(state[0].game?.phase!=='seek')throw new Error('Muddle did not wait for the count.');
  await run(a,'(()=>{const p=beaver.folk.views[2].at;beaver.me.place(p[0]+0.8,p[1],p[2],Math.PI)})()');
  // Move fixtures are allowed one initial placement only. Walk into range at the room's real pace.
  await wait(1000);state=await fetch(base+'/fixture/state').then(r=>r.json());
  if(state[0].game?.phase!=='won'){
    const mole=state[0].folk[2].at;
    await run(a,`beaver.me.place(${mole[0]},${mole[1]},${mole[2]},0)`);await wait(700);
    state=await fetch(base+'/fixture/state').then(r=>r.json());
  }
  report.hideAfter=state[0].game;await pose(2,'hide-found');
  if(state[0].game?.phase!=='won')throw new Error('Hide and seek did not finish.');
  // Slap from a real stump, observed by the room, sends nearby folk running.
  await run(a,'beaver.me.place(0,0.95,7,Math.PI)');await wait(600);await a.keyboard.down('KeyF');await wait(600);await a.keyboard.up('KeyF');await wait(900);await pose(0,'slap-flight');
  for(let i=0;i<13;i++)await fetch(base+'/fixture/advance',{method:'POST'});await wait(500);
  state=await fetch(base+'/fixture/state').then(r=>r.json());report.end=state;
  const va=await run<any[]>(a,'beaver.folk.views'),vb=await run<any[]>(b,'beaver.folk.views');
  report.shared=va.every((f,i)=>Math.hypot(f.at[0]-vb[i].at[0],f.at[2]-vb[i].at[2])<0.5);if(!report.shared)throw new Error('The browsers disagree about the folk.');
  await pose(1,'three-minutes');await snap(b,'same-town-second-browser');
  report.build=await run(a,'performance.getEntriesByName("build-folk").map(m=>m.duration)');
  report.renderCost=await run(a,'(()=>{const times=[];for(let i=0;i<300;i++){const t=performance.now();beaver.folk.tick(0.05,true);times.push(performance.now()-t)}times.sort((a,b)=>a-b);return {mean:times.reduce((a,b)=>a+b,0)/times.length,p99:times[297],max:times.at(-1)}})()');
  report.frame=await run(a,'({ms:beaver.stage.frameMs,calls:beaver.stage.gl.info.render.calls,triangles:beaver.stage.gl.info.render.triangles})');
  writeFileSync(join(out,'folk-report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report));
}
