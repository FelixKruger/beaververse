import type { Page } from 'playwright-core';

export async function giftScene(p: Page, phone: boolean, snap: (p: Page,name:string)=>Promise<void>) {
  const run = (code:string) => p.evaluate(code);
  const wait = (code:string) => p.waitForFunction(code,undefined,{timeout:60000});
  await wait('beaver.myId');
  const sent:string[]=[];
  p.on('websocket',ws=>ws.on('framesent',f=>{
    if(/Because |ring-log|morning|stitches|parcel|gift-tag/.test(String(f.payload))) sent.push('private detail');
  }));
  const tap = async (selector:string) => phone ? p.locator(selector).tap() : p.locator(selector).click();
  // Time travel only in this isolated context. Leave the animation and the server clock alone.
  await p.addInitScript(()=>{
    const real = Date.now, offset = Number(sessionStorage.getItem('days'))*86400000;
    Date.now = ()=>real()+offset;
  });
  for (const [i,sky] of ['timed','day','night','seventh'].entries()) {
    await run(`{
      const g=beaver;
      for (let i=0;i<4;i++) { g.taste.last.clear(); g.taste.saw('ring-log:wood:57'); }
      g.taste.saw('sit');
      if (${i}===3) g.save.morning.opened=6;
      g.save.done.push('jump-key','tail-key','log');
      g.keep();
      sessionStorage.setItem('days','${i+1}');
    }`);
    await p.reload();
    await wait('window.beaver?.arrival.ready && beaver.myId');
    await run(`beaver.save.done.push("looks");beaver.slipIn(); beaver.hourAt=1000; beaver.stage.setHour(${sky==='night'?.72:.28}); beaver.sky=beaver.stage.hemi.intensity`);
    if(!i) {
      await run("beaver.me.jump()");
      await wait('beaver.me.inAir && !beaver.morning.bag');
    }
    await wait('beaver.morning.age>2.25');
    if(i) await snap(p,sky+'-waiting');
    if(!i) await run(`{
      const frames=window.framesGift=[];
      const measure=t=>{ if(beaver.morning.revealing) frames.push(t); if(beaver.morning.t<3.87) requestAnimationFrame(measure); };
      requestAnimationFrame(measure);
    }`);
    const tag = await p.locator('.gift-tag').boundingBox();
    if(!tag || tag.x<0 || tag.x+tag.width>p.viewportSize()!.width || tag.height<44) throw Error('name tag out of reach');
    await tap('.gift-tag');
    if(i) for(const [t,name] of [[.29,'string'],[.77,'breath'],[1.32,'cloth'],[1.78,'chalk'],[2.41,'colour'],[3.19,'turn'],[3.76,'why']] as const) {
      await wait('beaver.morning.t>'+t);
      await snap(p,sky+'-'+name);
    }
    await wait('beaver.morning.t>4.2');
    if(!i) console.log('RAF ms',await run(`(()=>{
      const dt=framesGift.slice(1).map((t,i)=>t-framesGift[i]).sort((a,b)=>a-b);
      return {count:dt.length, mean:dt.reduce((a,b)=>a+b,0)/dt.length,p50:dt[Math.floor(dt.length*.5)],p95:dt[Math.floor(dt.length*.95)]};
    })()`));
    else await snap(p,sky+'-choice');
    if(!(await p.locator('.gift-tag').innerText()).includes('Because you rang the same log four times.')) throw Error('wrong tag');
    if (i===1) {
      await tap('.gift-choices button:nth-child(3)');
      await wait("beaver.save.morning.last==='town' && beaver.things.some(t=>t.thing.name==='The one-note organ')");
    } else if(i===2) {
      await tap('.gift-choices button:nth-child(2)');
      await wait("beaver.panel==='isle'");
      await run("beaver.sailing.ask('start','a little island with hills and flowers')");
      await wait("beaver.phase==='isle' && !beaver.sailing.going");
      await run("beaver.still=4;beaver.sailing.interests().find(i=>i.id==='ground').pick('put')");
      await wait("beaver.save.morning.last==='island' && beaver.save.islands.some(i=>i.isle.things.some(t=>t.thing.name==='The one-note organ'))");
    } else await tap('.gift-choices button:last-child');
    if(i===3) {
      await run("beaver.sailing.sail('room-for-one')");
      await wait('beaver.morning.resident');
      await snap(p,'ashore');
      await wait('beaver.morning.hatchTime>1.61');
      await snap(p,'first-hop');
      await wait('beaver.morning.hatchTime>2.3');
      await snap(p,'hatched');
      await run('beaver.sailing.home()');
      await run("beaver.sailing.sail('room-for-one')");
      await wait('beaver.morning.resident && !beaver.morning.shell');
      await snap(p,'home-again');
    }
  }
  await run("beaver.open('beads')");
  await p.getByText('Stop guessing',{exact:true}).click();
  await wait("!beaver.taste.on && !beaver.morning.resident");
  await p.reload();
  await wait("window.beaver?.arrival.ready && beaver.myId");
  await run("beaver.save.done.push(`looks`);beaver.slipIn(); beaver.open('beads')");
  await p.getByText('Start guessing again',{exact:true}).waitFor();
  await p.getByText('Clear all guesses',{exact:true}).click();
  await wait("!beaver.save.morning.opened && !beaver.save.morning.nest && !beaver.save.morning.pocket.length && !beaver.taste.on");
  console.log('Carry, town, own island, hatch, return, stop after reload and clear verified.');
  if(sent.length) throw Error('private details escaped');
  // Try a different history through the same controls. No log was played on this visit.
  await p.getByText('Start guessing again',{exact:true}).click();
  await run(`(async()=>{
    const g=beaver;
    g.open(null);
    g.sit();
    for(let i=0;i<3;i++) {
      g.me.place(15.6,0,22.8,0);
      await new Promise(resolve=>setTimeout(resolve,350));
      g.me.place(-2.6,0,12.4,Math.PI);
      await new Promise(resolve=>setTimeout(resolve,350));
    }
    g.keep(); sessionStorage.setItem('days','5');
  })()`);
  await p.reload();
  await wait('window.beaver?.arrival.ready && beaver.myId');
  await run('beaver.save.done.push("looks");beaver.slipIn(); beaver.hourAt=500; beaver.stage.setHour(.43); beaver.sky=beaver.stage.hemi.intensity');
  await wait('beaver.morning.age>2');
  await tap('.gift-tag');
  await wait('beaver.morning.t>4.2');
  if(!(await p.locator('.gift-tag').innerText()).includes('Because you visited the willow three times.')) throw Error('willow tag');
  await snap(p,'willow');
}
