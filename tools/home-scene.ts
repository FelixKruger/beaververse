import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { applyHomeSteps } from '../shared/home.ts';
import type { HomePlot, HomeStep, Piece } from '../shared/home.ts';
import { LOTS } from '../shared/far-places.ts';
import { LODGES, roofPatch, starter } from '../shared/home-starters.ts';
import type { Lodge } from '../shared/home-starters.ts';

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const look = (page: Page, name: string, phone: boolean) => {
  const b = page.getByRole('button', { name, exact: true });
  return phone ? b.tap() : b.click();
};
export function fullRow(): HomePlot[] {
  const roofs: Piece[] = ['stick-dome', 'turf', 'shingle'];
  const walls: Piece[] = ['log-wall', 'woven-wall', 'stone-wall'];
  return LOTS.map((l, i) => {
    const style = i % 3 as Lodge, roof = roofs[Math.floor(i / 3) % roofs.length]!, wall = walls[Math.floor(i / 2) % walls.length]!;
    const steps: HomeStep[] = [...starter(style), { do: 'place' as const, part: roofPatch(style) }].map(s => {
      if (s.do !== 'place') return s;
      let piece = s.part.piece;
      if (piece === 'stick-dome') piece = roof;
      if (piece === 'log-wall') piece = wall;
      if (roof !== 'stick-dome' && piece === 'chimney') return { ...s, part: { ...s.part, piece: 'lantern', at: [5, 0, 7] } };
      return { ...s, part: { ...s.part, piece, paint: i % 6 } };
    });
    steps.sort((a, b) => (a.do === 'place' ? a.part.at[1] : 0) - (b.do === 'place' ? b.part.at[1] : 0));
    const owner = 'fixture-' + i;
    const made = applyHomeSteps([], steps, owner);
    assert.equal(made.refused.length, 0, JSON.stringify(made.refused));
    return { owner, name: LODGES[style], row: 0, lot: l.id, rev: 1, parts: made.parts };
  });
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
  const started = performance.now();
  await look(page, 'Find my home', phone);
  await page.waitForFunction('!!beaver.homes.lot');
  await wait(450);
  await snap(page, 'stake');
  await look(page, 'Your stake', phone);
  await wait(630);
  await snap(page, 'chalk-choice');
  await look(page, 'Bramble lodge', phone);
  await page.waitForFunction('!!beaver.homes.current?.work');
  await wait(2750);
  await snap(page, 'going-up');
  await page.getByRole('button', { name: 'Place here · Stick dome', exact: true }).waitFor();
  await snap(page, 'roof-hole');
  await look(page, 'Place here · Stick dome', phone);
  await page.waitForFunction('beaver.homes.current?.parts.some(p=>p.id==="roof-patch")');
  await wait(750);
  await snap(page, 'first-hearth');
  console.log('Starter completed in scene after', Math.round(performance.now() - started), 'ms');
  await look(page, 'Build', phone);
  if (phone) await look(page, 'Undo', phone); else await page.keyboard.press('Control+z');
  await page.waitForFunction('!beaver.homes.current?.parts.some(p=>p.id==="roof-patch")');
  if (phone) await look(page, 'Redo', phone); else await page.keyboard.press('Control+y');
  await page.waitForFunction('beaver.homes.current?.parts.some(p=>p.id==="roof-patch")');

  await buildWithAgent(page, phone, snap);
  const row = fullRow();
  const photo = async (plots: HomePlot[], grid: boolean) => {
    const data = plots;
    const cols = grid ? phone ? 4 : 6 : phone ? 3 : 5;
    const layout = plots.map((p, i) => ({ id: p.lot, x: (i % cols - (cols - 1) / 2) * 9, z: Math.floor(i / cols) * -9, yaw: .13 * ((i % 3) - 1), floor: 0, green: 0 }));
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
        at: g.me.at.clone().set(...desired.at), to: g.me.at.clone().set(...desired.to), hold: 12,
      });
      g.homes.panel.el.style.display = 'none';
    }, { data, grid, layout, phone });
    await wait(2100);
  };
  await photo(row.slice(0, 10), false);
  await snap(page, 'ten-lodges');
  await photo(row, true);
  await snap(page, 'full-row');
  const stats = await page.evaluate(() => {
    const g = (window as unknown as { beaver: any }).beaver, stage = g.stage;
    let drawn = 0, shadowed = 0, total = 0;
    const view = g.homes.view.group;
    for (const mesh of view.children) {
      mesh.onBeforeRender = () => { drawn++; };
      mesh.onBeforeShadow = () => { shadowed++; };
    }
    const gl = stage.gl, render = gl.render;
    gl.render = function(scene: unknown, cam: unknown) {
      Reflect.apply(render, this, [scene, cam]);
      if (scene === stage.scene) total = gl.info.render.calls;
    };
    stage.picture.render(stage.scene, stage.camera);
    gl.render = render;
    const batch = g.homes.view.batches;
    return { lodges: 24, pieces: g.homes.view.lodges.reduce((n: number, p: HomePlot) => n + p.parts.length, 0),
      homeBatches: batch, homeDrawsIncludingShadows: drawn + shadowed, homeMainPassDraws: drawn, homeShadowDraws: shadowed,
      homeTriangles: g.homes.view.batchTriangles, wholeSceneCalls: total, meanFrameMs: Number(stage.frameMs.toFixed(1)) };
  });
  console.log('Homes benchmark', JSON.stringify(stats));
  assert.ok(stats.homeDrawsIncludingShadows <= (phone ? 40 : 100));
}
