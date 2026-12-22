// A real pointer test on a deliberately graded test bank, isolated by tools/play's temporary database.
import type { Page } from 'playwright-core';
import { plainIsle } from '../shared/isle.ts';
import { EARTH_COUNT, EarthField } from '../shared/earth.ts';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

export async function damScene(a: Page, out: string, phone: boolean, joinFriend: (query: string) => Promise<Page>, snap: (p: Page, name: string) => Promise<void>): Promise<void> {
  const run = <T>(p: Page, js: string) => p.evaluate(js) as Promise<T>, wait = (ms: number) => new Promise(ok => setTimeout(ok, ms));
  const touch = await a.context().newCDPSession(a);
  const down = async (x: number, y: number) => { if (phone) await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1 }] }); else { await a.mouse.move(x, y); await a.mouse.down(); } };
  const move = async (x: number, y: number) => { if (phone) await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y, id: 1 }] }); else await a.mouse.move(x, y); };
  const up = async () => { if (phone) await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); else await a.mouse.up(); };
  const isle = plainIsle(41); isle.name = 'The test bank'; isle.land.size = 20; isle.land.height = 1.5; isle.trees.count = 0; isle.sky.hour = 0.38; isle.door = 'link';
  const field = new EarthField(isle), cells: [number, number][] = [];
  for (let i = 0; i < EARTH_COUNT; i++) { const [x, z] = field.point(i); if (x >= -13 && x <= -3 && z >= -11 && z <= 13) cells.push([i, Math.round((2.8 - (z + 10) * 0.04 - field.base[i]!) * 100)]); }
  for (let i = 0; i < cells.length; i += 256) field.apply({ cells: cells.slice(i, i + 256) }); isle.earth = field.earth;
  await run(a, 'beaver.slipIn();beaver.invite("Come")'); await wait(600);
  const id = await run<string>(a, `beaver.sailing.add(${JSON.stringify(isle)})`); await run(a, `beaver.sailing.sail(${JSON.stringify(id)})`); await wait(2000);
  const setup = async (p: Page) => { await run(p, 'beaver.me.place(-4.5,beaver.sailing.view.floor(-4.5,0),0,-1.5);beaver.look([-4,22,19],[-8,1.5,0],120)'); await wait(700); };
  await setup(a); await a.keyboard.press('KeyR');
  const point = (p: Page, x: number, z: number) => run<{ x: number; y: number }>(p, `(()=>{const g=beaver,v=g.me.at.clone().set(${x},g.sailing.view.floor(${x},${z}),${z}).project(g.stage.camera);return {x:(v.x+1)*innerWidth/2,y:(1-v.y)*innerHeight/2}})()`);
  const click = async (tool: string, x: number, z: number) => { await a.locator(`[data-paw=${tool}]`).click(); const p = await point(a, x, z); await down(p.x, p.y); await wait(90); await up(); await wait(300); };
  await click('spring', -8, -7); await wait(1800);
  await a.locator('[data-paw=dig]').click();
  for (let pass = 0; pass < 2; pass++) {
    const start = await point(a, -8, -7); await down(start.x, start.y);
    for (let i = 0; i <= 24; i++) { const p = await point(a, -8, -7 + i * 0.62); await move(p.x, p.y); await wait(130); } await up();
  }
  // Finish the outlet all the way to the lake; a closed downstream hollow cannot demonstrate a draining breach.
  await run(a, 'beaver.me.place(-4.5,beaver.sailing.view.floor(-4.5,13),13,-1.5);beaver.look([-4,22,30],[-8,1,11],120)'); await wait(700);
  for (let pass = 0; pass < 2; pass++) {
    const start = await point(a, -8, 6); await down(start.x, start.y);
    for (let i = 0; i <= 22; i++) { const p = await point(a, -8, 6 + i * 0.65); await move(p.x, p.y); await wait(130); } await up();
  }
  await setup(a);
  if (phone) {
    const p = await point(a, -9, 0), viewport = a.viewportSize()!; await down(p.x, p.y);
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: p.x, y: p.y, id: 1 }, { x: viewport.width * 0.88, y: viewport.height * 0.55, id: 2 }] });
    await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: p.x, y: p.y, id: 1 }, { x: viewport.width * 0.88 - 24, y: viewport.height * 0.55 - 18, id: 2 }] });
    await wait(200);
    if (!await run<boolean>(a, 'beaver.sailing.paws.working&&beaver.input.sinceLook<0.5')) throw new Error('The camera thumb did not work while the other paw was shaping'); await up();
  }
  await wait(4500); await snap(a, 'stream-arriving');
  console.log('stream', await run(a, 'JSON.stringify({where:beaver.sailing.where,mine:beaver.sailing.mine,own:beaver.save.islands.map(i=>i.id),springs:beaver.sailing.view.stream.earth.earth.springs.map(s=>[s.cell,beaver.sailing.view.stream.earth.bed[s.cell]]), volume:beaver.sailing.view.stream.flow.volume(),dams:beaver.sailing.view.stream.earth.earth.dams})'));
  const waterState = () => run<{ upstream: number; downstream: number; speed: number }>(a, '(()=>{const s=beaver.sailing.view.stream;let upstream=0,downstream=0,speed=0;for(let i=0;i<s.flow.n;i++){const [x,z]=s.earth.point(i);if(Math.abs(x+8)>2)continue;if(z<2)upstream+=s.flow.depth[i]*s.earth.step**2;else{downstream+=s.flow.depth[i]*s.earth.step**2;if(z<4.5)speed=Math.max(speed,Math.hypot(s.flow.vx[i],s.flow.vz[i]));}}return {upstream,downstream,speed}})()');
  const arriving = await waterState();
  await click('log', -8, 2); await wait(4000); await snap(a, 'pond-held'); const held = await waterState();
  await click('pull', -8, 2); await wait(550); await snap(a, 'breach-flood'); const breach = await waterState(); await wait(3000);
  if (held.upstream <= arriving.upstream || breach.downstream <= held.downstream || breach.upstream >= held.upstream || breach.speed < held.speed + 0.2) throw new Error(`Pond/breach did not move water: ${JSON.stringify({ arriving, held, breach })}`);
  await a.getByRole('button', { name: 'Undo', exact: true }).click(); await wait(2500); await snap(a, 'undo-dam');
  const room = await run<string>(a, 'beaver.room'), b = await joinFriend(`meet=${room}`);
  await b.waitForFunction('window.beaver?.arrival?.ready', undefined, { timeout: 60000 }); await run(b, 'beaver.slipIn()'); await wait(900);
  await run(b, `beaver.sailing.sail(${JSON.stringify(id)})`); await b.waitForFunction('window.beaver?.phase==="isle"', undefined, { timeout: 20000 }); await setup(b);
  await run(b, 'beaver.me.place(-5.2,beaver.sailing.view.floor(-5.2,4),4,-1.5)'); await wait(500);
  const same = () => Promise.all([a, b].map(p => run<string>(p, 'JSON.stringify(beaver.sailing.view.stream.earth.earth)'))).then(([x, y]) => x === y);
  if (!await same()) throw new Error('Late friend has different land');
  await click('pile', -9.5, 0); await wait(1200);
  if (!await same()) throw new Error('Live stroke did not reach friend'); await snap(b, 'friend-live-stroke');
  await a.getByRole('button', { name: 'Done', exact: true }).click();
  const before = await run<string>(a, 'JSON.stringify(beaver.sailing.view.stream.earth.earth)');
  await a.reload(); await a.waitForFunction('window.beaver?.town.built', undefined, { timeout: 60000 }); await run(a, 'beaver.slipIn()'); await wait(700); await run(a, `beaver.sailing.sail(${JSON.stringify(id)})`); await wait(1500); await setup(a);
  if (await run<string>(a, 'JSON.stringify(beaver.sailing.view.stream.earth.earth)') !== before) throw new Error('Reload changed the earth'); await snap(a, 'reloaded-land');
  const cdp = await a.context().newCDPSession(a), perf: unknown[] = [];
  for (const throttle of [1, 6]) {
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: throttle });
    for (const state of ['still', 'running', 'flooding']) {
      const result = await run(a, `(()=>{const s=beaver.sailing.view.stream,f=s.flow;const saved=f.depth.slice(),sources=[...f.sources],barriers=f.barrier.slice(); f.sources.clear();f.depth.fill(0);if('${state}'!=='still'){for(let i=0;i<f.n;i++)if(s.earth.bed[i]>1&&s.earth.bed[i]<3)f.depth[i]='${state}'==='flooding'?0.8:0.1;f.wake();}else{f.sleeping=true;}if('${state}'==='flooding')f.barrier.fill(-Infinity);const times=[];for(let i=0;i<120;i++){const t=performance.now();f.step();times.push(performance.now()-t);}f.depth.set(saved);f.barrier.set(barriers);for(const [i,r] of sources)f.sources.set(i,r);f.wake();times.sort((a,b)=>a-b);return {state:'${state}',mean:times.reduce((a,b)=>a+b,0)/times.length,p95:times[114],frameMs:beaver.stage.frameMs}})()`);
      perf.push({ throttle, ...result as object });
      const frames = await run(a, `(async()=>{const s=beaver.sailing.view.stream,f=s.flow;const saved={depth:f.depth.slice(),pipes:f.pipes.slice(),wet:f.wet.slice(),sources:[...f.sources],barrier:f.barrier.slice()};f.sources.clear();f.depth.fill(0);f.pipes.fill(0);if('${state}'==='still')f.sleeping=true;else{for(let i=0;i<f.n;i++)if(s.earth.bed[i]>1&&s.earth.bed[i]<3)f.depth[i]='${state}'==='flooding'?0.8:0.1;f.wake();if('${state}'==='flooding')f.barrier.fill(-Infinity);}const frames=[],water=[];let last=performance.now();for(let i=0;i<45;i++)await new Promise(ok=>requestAnimationFrame(t=>{if(i>4){frames.push(t-last);water.push(s.ms);}last=t;ok();}));f.depth.set(saved.depth);f.pipes.set(saved.pipes);f.wet.set(saved.wet);f.barrier.set(saved.barrier);for(const [i,r] of saved.sources)f.sources.set(i,r);f.wake();frames.sort((a,b)=>a-b);water.sort((a,b)=>a-b);return {frameMean:frames.reduce((a,b)=>a+b,0)/frames.length,frameP95:frames[38],waterMean:water.reduce((a,b)=>a+b,0)/water.length,waterP95:water[38]}})()`);
      Object.assign(perf.at(-1) as object, frames);
    }
  }
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  await run(a, 'beaver.sailing.isle.sky.hour=0.62;beaver.sailing.view.patch(beaver.sailing.isle)'); await wait(2000); await snap(a, 'night-water');
  await run(a, 'beaver.look([-3,4.8,10],[-8,1.6,1],120)'); await wait(1000); await snap(a, 'eye-height');
  const report = { perf, bytes: before.length, arriving, held, breach, landIdenticalAfterReload: true, friendJoinedAndSawLiveStroke: true };
  writeFileSync(join(out, 'measurements.json'), JSON.stringify(report, null, 2)); console.log(JSON.stringify(report));
}
