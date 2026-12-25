import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { HOME, PIECES, applyHomeSteps, readHomeStep, type Piece } from '../shared/home.ts';
import type { HomePlot, HomeStep } from '../shared/home.ts';
import { GREENS, LOTS } from '../shared/far-places.ts';
import { LODGES, roofPatch, starter } from '../shared/home-starters.ts';
import type { Lodge } from '../shared/home-starters.ts';

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const look = (page: Page, name: string, phone: boolean) => {
  const b = page.getByRole('button', { name, exact: true });
  return phone ? b.tap() : b.click();
};
export function fullRow(): HomePlot[] {
  return LOTS.map((l, i) => {
    const style = i % LODGES.length as Lodge;
    const steps: HomeStep[] = [...starter(style), { do: 'place', part: roofPatch(style) }];
    const owner = 'fixture-' + i;
    const made = applyHomeSteps([], steps, owner);
    assert.equal(made.refused.length, 0, JSON.stringify(made.refused));
    return { owner, name: LODGES[style], row: 0, lot: l.id, rev: 1, parts: made.parts };
  });
}

// Keep every lodge, then use every remaining socket allowance including all
// three carvings. Put the rare catalogue pieces along the first plot's edge.
export function packedRow(row: HomePlot[]) {
  return row.map((plot,i)=>{
    const steps: HomeStep[] = [], all = Object.keys(PIECES).filter(p=>p!=='ornament') as Piece[];
    for (const z of [-13,...Array.from({length:15},(_,j)=>j*2-14),13]) for (let x=-14; x<=14; x+=2) {
      if (steps.length+plot.parts.length>=HOME.pieces || plot.parts.some(p=>p.at[0]===x && p.at[2]===z)) continue;
      const j = steps.length;
      const part = { id:'extra-'+j, at:[x,0,z], turn:0, piece: j<3 ? 'ornament' : (!i && all[j-3]) || ['stump','lantern','post','sign'][j%4] };
      const thing = {v:1,kind:'thing',name:'Stool',spot:'fire-side',parts:[{s:'rod',p:[0,.31,0],z:[.74,.62,.74],c:'#b57a42',m:'wood'}],habits:[]};
      const checked = readHomeStep({do:'place',part:j<3 ? {...part,thing} : part});
      assert.ok(checked);
      steps.push(checked);
    }
    const made = applyHomeSteps(plot.parts,steps,plot.owner);
    assert.deepEqual(made.refused,[]);
    assert.equal(made.parts.length,HOME.pieces);
    return {...plot,parts:made.parts};
  });
}

async function filmMinute(page: Page, start: number) {
  const folder = join(import.meta.dirname,'../artifacts/play/homes-phone/first-minute');
  mkdirSync(folder,{recursive:true});
  const times: number[] = [];
  for (let i=0;i<120;i++) {
    await wait(Math.max(0,start+i*500-performance.now()));
    times.push(Math.round(performance.now()-start));
    await page.screenshot({scale:'css',type:'jpeg',quality:95,path:join(folder,String(i).padStart(3,'0')+'.jpg')});
  }
  writeFileSync(join(folder,'times.json'),JSON.stringify(times));
  console.log('Phone minute',times.length,'frames. Maximum scheduling slip in ms',Math.max(...times.map((t,i)=>t-i*500)));
}

async function buildWithAgent(page: Page, phone: boolean, snap: (p: Page, label: string) => Promise<void>): Promise<void> {
  const base = new URL(page.url()).origin;
  await page.evaluate(`(() => {
    const g = beaver, hear = g.hear.bind(g);
    g.hear = (m) => {
      if (m.t === "agent" && m.code) window.homeFixtureCode = m.code;
      if (m.t === "agent" && m.state === "knocking") window.homeFixtureKnock = true;
      if (m.t === "agent" && m.state === "here") window.homeFixtureAgent = true;
      hear(m);
    };
    g.link.send({t:"agent-invite"});
  })()`);
  await page.waitForFunction('!!window.homeFixtureCode');
  const headers: Record<string, string> = { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' };
  let request = 0;
  const call = async (method: string, params: object) => {
    const res = await fetch(base + '/mcp/invite', { method: 'POST', headers, body: JSON.stringify({ jsonrpc: '2.0', id: ++request, method, params }) });
    assert.equal(res.status, 200);
    const s = res.headers.get('mcp-session-id');
    if (s) headers['Mcp-Session-Id'] = s;
    return await res.json() as { result: { isError?: boolean; content?: { text: string }[] } };
  };
  const tool = async (name: string, args: object) => {
    const r = await call('tools/call', { name, arguments: args });
    assert.ok(!r.result.isError, r.result.content?.[0]?.text);
    return JSON.parse(r.result.content![0]!.text);
  };
  await call('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'Homes fixture', version: '1' } });
  await tool('join', { code: await page.evaluate('window.homeFixtureCode'), name: 'Moth' });
  await page.waitForFunction('!!window.homeFixtureKnock');
  await page.evaluate('beaver.link.send({t:"agent-mine",yes:true})');
  await page.waitForFunction('!!window.homeFixtureAgent');
  const steps = [
    { do: 'place', piece: 'round-door', at: [6, 0, 7], id: 'work-door' },
    { do: 'place', piece: 'log-wall', at: [10, 0, 7], id: 'work-wall' },
    { do: 'place', piece: 'stump', beside: 'work-door', id: 'work-seat' },
    { do: 'place', piece: 'amber-window', at: [6, 0, 3], id: 'work-window' },
    { do: 'place', piece: 'log-wall', at: [4, 0, 5], turn: 6, id: 'work-west' },
    { do: 'place', piece: 'log-wall', at: [12, 0, 5], turn: 6, id: 'work-east' },
    { do: 'place', piece: 'stick-dome', at: [6, 4, 5], id: 'work-roof' },
    { do: 'place', piece: 'stick-dome', at: [10, 4, 5], id: 'work-roof-east' },
    { do: 'place', piece: 'planter', at: [8, 0, 10], id: 'work-planter' },
    { do: 'place', piece: 'lantern', on: 'work-seat', id: 'work-light' },
  ];
  for (const step of steps) if (step.at) { step.at[0]+=2; step.at[2]+=3; }
  const checked = await tool('plan', { steps });
  assert.equal(checked.fit, steps.length, JSON.stringify(checked));
  const asked = await tool('build', { name: 'A little lodge next door', steps: checked.steps });
  assert.equal(asked.waiting, true);
  await page.getByRole('button', { name: 'Build it', exact: true }).waitFor();
  await wait(450);
  await snap(page, 'ai-chalk');
  await look(page, 'Build it', phone);
  await page.waitForFunction('!!beaver.homes.current?.work');
  await wait(1950);
  await snap(page, 'ai-carrying');
  await look(page, 'Hold on', phone);
  await page.waitForFunction('!beaver.homes.current?.work');
  const standing = await page.evaluate('beaver.homes.current.parts.filter(p=>p.id.startsWith("work-")).length') as number;
  assert.ok(standing > 0 && standing < steps.length);
  await snap(page, 'ai-stopped');
  await look(page, 'Take back this job', phone);
  await page.waitForFunction('beaver.homes.current.parts.every(p=>!p.id.startsWith("work-"))');
  console.log('Scripted MCP job stopped with', standing, 'of', steps.length, 'pieces standing. One tap removed the whole job.');
}

export async function homeScene(page: Page, phone: boolean, snap: (p: Page, label: string) => Promise<void>): Promise<void> {
  await page.evaluate('beaver.save.done.push("looks","jump-key","tail-key","light"); beaver.save.settings.sound=false; beaver.keep(); beaver.straightIn()');
  await page.waitForFunction('beaver.phase === "town" && !!beaver.myId && beaver.town.wilds?.built', undefined, { timeout: 60000 });
  await page.evaluate('beaver.stage._hour=beaver.stage.setHour.bind(beaver.stage); beaver.stage.setHour=()=>beaver.stage._hour(.49)');
  // The way home is on the board: "Build a home" for somebody new, "Find my home" for whoever has one.
  const board = page.locator('.home-go'), home = page.locator('[data-k="home"], [data-k="my-home"]').first();
  await board.waitFor();
  await wait(250);
  assert.ok(await board.evaluate(b=>{
    const r = b.getBoundingClientRect();
    // The row of pegs may be two lines long, so each peg counts for itself.
    return [...document.querySelectorAll('.jump, #grip, .pegs > *, .lamp-peg')].every(e=>{
      const t = e.getBoundingClientRect();
      return t.top>=r.bottom || r.top>=t.bottom || t.left>=r.right || r.left>=t.right;
    });
  }));
  await snap(page,'home-peg');
  await page.locator('#ui .lamp-peg').click();
  await page.waitForSelector('#ui.reading');
  assert.equal(await board.isVisible(),false);
  await page.keyboard.press('Escape');
  await board.waitFor();
  const started = performance.now();
  const filming = phone && process.argv.includes('--film');
  const movie = filming ? filmMinute(page,started) : null;
  movie?.catch(()=>{}); // If another scene assertion fails the browser closes early.
  const pause = (ms=1160)=>wait(filming?ms:250);
  await look(page, 'What others made', phone);
  await home.waitFor(); await home.click();
  await page.waitForFunction('!!beaver.homes.lot');
  await wait(450);
  await snap(page, 'stake');
  await pause(); await look(page, 'Your stake', phone);
  await wait(630);
  await snap(page, 'chalk-choice');
  await pause(4200); await look(page, 'Bramble lodge', phone);
  await page.waitForFunction('!!beaver.homes.current?.work');
  await wait(2750);
  await snap(page, 'going-up');
  await page.getByRole('button', { name: 'Place here · Stick dome', exact: true }).waitFor();
  await snap(page, 'roof-hole'); await pause();
  await look(page, 'Place here · Stick dome', phone);
  await page.waitForFunction('beaver.homes.current?.parts.some(p=>p.id==="roof-patch")');
  await wait(750);
  await snap(page, 'first-hearth');
  console.log('Starter completed in scene after', Math.round(performance.now() - started), 'ms');
  await pause(2500); await look(page, 'Build', phone);
  await wait(650); await snap(page, 'shelf'); await pause();
  if (phone) await look(page, 'Undo', phone); else await page.keyboard.press('Control+z');
  await page.waitForFunction('!beaver.homes.current?.parts.some(p=>p.id==="roof-patch")');
  await pause();
  if (phone) await look(page, 'Redo', phone); else await page.keyboard.press('Control+y');
  await page.waitForFunction('beaver.homes.current?.parts.some(p=>p.id==="roof-patch")');

  // Real shelf taps and a held press. Every edit waits for the room's answer.
  const revision = () => page.evaluate('beaver.homes.current.rev') as Promise<number>;
  const edit = async (name: string) => {
    const rev = await revision();
    await pause();
    if (name==='chalk') {
      const t=page.locator('.home-chalk button:visible').first();
      if (phone) await t.tap(); else await t.click();
    } else await look(page,name,phone);
    await page.waitForFunction(rev=>(window as any).beaver.homes.current.rev>rev,rev,{timeout:4500});
  };
  await pause(); await look(page,'Planter',phone);
  await edit('chalk');
  await edit('Stain');
  await edit('Turn');
  await snap(page,'by-paw');
  await pause(); await look(page,'Copy',phone);
  await edit('chalk');
  await edit('Lift out');
  const before = await revision();
  const b = await page.getByRole('button',{name:'Undo',exact:true}).boundingBox();
  assert.ok(b);
  const x=b.x+b.width/2, y=b.y+b.height/2;
  const touch=phone?await page.context().newCDPSession(page):null;
  await pause(2100);
  if (touch) await touch.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
  else { await page.mouse.move(x,y); await page.mouse.down(); }
  await wait(815);
  if (touch) { await touch.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]}); await touch.detach(); }
  else await page.mouse.up();
  await wait(370);
  const rewound = (await revision())-before;
  assert.ok(rewound>=2 && rewound<=5,'Rewind steps '+rewound);
  await wait(340);
  assert.equal(await revision(),before+rewound);
  console.log('Held Undo rewound',rewound,'steps and stopped on release');
  for (let i=0;i<rewound;i++) await edit('Redo');
  for (const tray of ['Walls','Tops','Water','Home','Next']) {
    await pause();
    const button = page.locator('.home-tabs').getByRole('button',{name:tray,exact:true});
    if (phone) await button.tap(); else await button.click();
    assert.equal(await button.getAttribute('aria-pressed'),'true');
    assert.ok(await page.locator('.home-shelf canvas').count());
  }
  await pause(1800);
  await buildWithAgent(page, phone, snap);
  if (movie) {
    // The agent's arrival sheet can open a few seconds after its light flies in.
    await page.waitForFunction('beaver.panelOpen==="agent"',undefined,{timeout:6000}).catch(()=>{});
    if (await page.evaluate('beaver.panelOpen==="agent"')) await page.keyboard.press('Escape');
    await movie;
  }
  const row = fullRow();
  if (process.argv.includes('--patches')) {
    await wait(3900);
    if (await page.evaluate('beaver.panelOpen==="agent"')) await page.keyboard.press('Escape');
    for (const [style,plot] of row.slice(0,10).entries()) {
      await page.evaluate(({style,plot})=>{
        const g=(window as any).beaver, h=g.homes;
        h.open=h.editing=true;
        const lot=h.lot, owner=g.myId;
        const parts=plot.parts.filter(p=>p.id!=='roof-patch').map(p=>({...p,job:'starter-v2-'+style}));
        h.receive({t:'home-row',row:0,rows:1,plots:[{...plot,lot,owner,parts}],lot,yours:lot,cards:[],canEdit:[owner]});
        g.eye.cut();
      },{style,plot});
      await wait(520);
      const chalk = page.locator('.home-chalk button:visible');
      assert.equal(await chalk.count(),1,plot.name+' roof mark out of frame');
      assert.ok(await chalk.evaluate(b=>{
        const r=b.getBoundingClientRect();
        return document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)===b;
      }),plot.name+' roof mark covered');
    }
    console.log('All ten roof holes are in reach');
  }
  // Use the real lane, sky, lights and grass for portraits. Only the inhabitants are fixtures.
  const pose = async (style: number, hour: number, far = false) => {
    const lot = LOTS.find(l=>l.id==='g1-6')!;
    const plot = { ...row[style], lot: lot.id };
    await page.evaluate(({lot,plot,hour,phone,far,style})=>{
      const g = (window as unknown as {beaver:any}).beaver;
      g.homes.close();
      document.getElementById('ui')!.style.display = 'none';
      g.homes.panel.el.style.display='none';
      // Replace the half-built test plot as well, so its rain stops with its roof repair.
      g.homes.plots=[plot];
      g.homes.selected=plot.owner;
      g.homes.view.plots([plot],plot.owner,'');
      g.stage.setHour=()=>g.stage._hour(hour);
      const tall = [3,6,7].includes(style), wide = [1,2,5,8,9].includes(style);
      const reach = far ? 30 : phone ? (style===2 ? 26 : wide ? 23 : 16) : (style===3 ? 16 : tall ? 12 : wide ? 12.9 : 10.75);
      const angle = lot.yaw + (style===2 ? -.18 : style===8 ? .51 : style===1 ? -.34 : style===7 ? .47 : .31);
      const point = (x:number,y:number,z:number)=>g.me.at.clone().set(lot.x+x,1.85+y,lot.z+z);
      const at = point(reach*Math.sin(angle),tall ? 5.1 : style===8 ? 4.56 : 3.65,reach*Math.cos(angle)), to = point(0,style===3 ? 5.2 : tall ? 3.68 : 1.82,0);
      g.shot=()=>({at,to,hold:14});
      g.eye.cut();
    },{lot,plot,hour,phone,far,style});
    await wait(550);
  };
  for (const [name,hour] of [['gold',.26],['night',.72],['thirty',.5]] as const) {
    await pose(0,hour,name==='thirty'); await snap(page,name);
  }
  for (let i=0;i<10;i++) {
    await pose(i,.5);
    if (i===8) {
      assert.equal(await page.evaluate('beaver.homes.view.wheels.length'),0);
      await page.evaluate('beaver.homes.view.toggle(beaver.homes.view.lodges[0].parts.find(p=>p.piece==="gate").id)');
      await wait(350);
      const wheel = 'beaver.homes.view.wheels[0].mesh.instanceMatrix.array[0]';
      const first = await page.evaluate(wheel);
      await wait(200);
      assert.notEqual(await page.evaluate(wheel),first);
    }
    await snap(page,'dusk-'+LODGES[i].toLowerCase().replaceAll(' ','-'));
  }
  await page.evaluate(({centre:[x,z],phone})=>{
    const g=(window as any).beaver;
    g.shot=()=>({at:g.me.at.clone().set(x+1.5,phone?8.1:5.7,z+(phone?24:12)),to:g.me.at.clone().set(x,2.4,z),hold:14});
    g.eye.cut();
  },{centre:GREENS[0],phone});
  await wait(700); await snap(page,'green');
  const photo = async (plots: HomePlot[], grid: boolean) => {
    const data = plots;
    const cols = grid ? phone ? 4 : 6 : phone ? 3 : 5;
    const layout = plots.map((p, i) => ({ id: p.lot, x: (i % cols - (cols - 1) / 2) * 18, z: Math.floor(i / cols) * -18, yaw: .13 * ((i % 3) - 1), floor: 0, green: 0 }));
    await page.evaluate(({ data, grid, layout, phone }) => {
      const g = (window as unknown as { beaver: any }).beaver;
      g.homes.close();
      g.homes.view.detailAll = true;
      g.homes.view.plots(data, '', '', layout);
      const stage = g.stage;
      const scene = stage.scene;
      document.getElementById('ui')!.style.display = 'none';
      if (!g.originalScene) g.originalScene = scene.children.map((o: { visible: boolean }) => [o, o.visible]);
      for (const [o] of g.originalScene) o.visible = o.isLight || o === g.homes.view.group;
      scene.background = stage.hemi.groundColor.clone().set('#242b32');
      // The benchmark camera is above the green so all four groups fit in one frame.
      const desired = grid ? { at: [0, phone ? 80 : 39, phone ? 13 : 32], to: [0, 0, phone ? -22 : -13] } : { at: [0, phone ? 47 : 23, phone ? 29 : 31], to: [0, 0, phone ? -12 : -4] };
      g.me.place(0, 0, -8, 0);
      g.shot = () => ({
        at: g.me.at.clone().set(...desired.at).multiplyScalar(2), to: g.me.at.clone().set(...desired.to).multiplyScalar(2), hold: 12,
      });
      g.homes.panel.el.style.display = 'none';
    }, { data, grid, layout, phone });
    await wait(2100);
  };
  await photo(row.slice(0, 10), false);
  await snap(page, 'ten-lodges');
  await photo(row, true);
  await snap(page, 'full-row');
  await photo(packedRow(row),true);
  await snap(page,'packed');
  const stats = await page.evaluate(() => {
    const g = (window as unknown as { beaver: any }).beaver, stage = g.stage;
    let drawn = 0, shadowed = 0, total = 0;
    const restore: (()=>void)[] = [];
    const view = g.homes.view.group;
    view.traverse((mesh:any) => { if(!mesh.isMesh) return;
      const render=mesh.onBeforeRender, shadow=mesh.onBeforeShadow;
      restore.push(()=>{mesh.onBeforeRender=render;mesh.onBeforeShadow=shadow;});
      mesh.onBeforeRender = () => { drawn++; };
      mesh.onBeforeShadow = () => { shadowed++; };
    });
    const gl = stage.gl, render = gl.render;
    gl.render = function(scene: unknown, cam: unknown) {
      Reflect.apply(render, this, [scene, cam]);
      if (scene === stage.scene) total = gl.info.render.calls;
    };
    stage.picture.render(stage.scene, stage.camera);
    gl.render = render;
    for (const fn of restore) fn();
    const batch = g.homes.view.batches;
    return { lodges: 24, pieces: g.homes.view.lodges.reduce((n: number, p: HomePlot) => n + p.parts.length, 0),
      homeBatches: batch, homeDrawsIncludingShadows: drawn + shadowed, homeMainPassDraws: drawn, homeShadowDraws: shadowed,
      homeTriangles: g.homes.view.batchTriangles, wholeSceneCalls: total, meanFrameMs: Number(stage.frameMs.toFixed(1)) };
  });
  console.log('Homes benchmark', JSON.stringify(stats));
  assert.equal(stats.pieces,24*HOME.pieces);
  assert.ok(stats.homeDrawsIncludingShadows>0);
  assert.ok(stats.homeDrawsIncludingShadows <= (phone ? 40 : 100));
}
