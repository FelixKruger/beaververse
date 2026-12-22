// Holds a muted beaver in a running town and invites a real agent. Prints the invitation, lets the agent in, and reports what it did.
//   node tools/agent-host.ts http://127.0.0.1:4173 [seconds]
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';
const [base = 'http://127.0.0.1:4173', secs = '150'] = process.argv.slice(2), out = 'artifacts/play/real-agent';
mkdirSync(out, { recursive: true });
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] }), p = await (await b.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
const run = (js: string) => p.evaluate(js) as Promise<never>, wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
await p.goto(base); await p.waitForFunction('window.beaver?.town.built', undefined, { timeout: 40000 });
await run('beaver.save.done.push("looks");beaver.slipIn(); beaver.me.place(-2.6,0,12.4,Math.PI)'); await wait(1200);
await run('beaver.agentAsk("invite")'); await wait(800);
writeFileSync(`${out}/invitation.txt`, await run('beaver.agent.invitation'));
let was = '', said = '', offers = 0, asked = false;
for (const end = Date.now() + Number(secs) * 1000; Date.now() < end; await wait(500)) {
  const s = JSON.parse(await run('JSON.stringify({s:beaver.agent.state,m:beaver.agent.match,n:beaver.agent.name,t:beaver.lightSays?.text,o:!!beaver.offer,w:beaver.making.active})')) as { s: string; m?: string; n?: string; t?: string; o: boolean; w: boolean };
  if (s.s !== was) { console.log(new Date().toISOString().slice(11, 19), 'state', s.s, s.n ?? '', s.m ?? ''); was = s.s; if (s.s === 'knocking') { await wait(1500); await run('beaver.agentAsk("mine"); beaver.open(null)'); } }
  if (s.t && s.t !== said) { said = s.t; console.log(new Date().toISOString().slice(11, 19), 'SAYS', s.t); if (s.s === 'here' && !asked) { asked = true; await wait(2500); await run('beaver.tell("What should sit by the fire? Offer me one small thing for the spot fire-side.")'); console.log('ASKED it for something by the fire'); } }
  if (s.o) { offers++; console.log(new Date().toISOString().slice(11, 19), 'OFFER', await run('JSON.stringify({name:beaver.offer.thing?.name,why:beaver.offer.why,parts:beaver.offer.thing?.parts.length})')); await wait(1500); await p.screenshot({ path: `${out}/offer.png` }); await run('beaver.making.choose("thing","keep")'); await wait(1500); await p.screenshot({ path: `${out}/kept.png` }); console.log('town', await run('JSON.stringify(beaver.things.map(t=>[t.spot,t.thing.name,t.state]))')); await run('beaver.agentAsk("home")'); await wait(800); break; }
}
console.log('done; offers', offers);
await b.close();
