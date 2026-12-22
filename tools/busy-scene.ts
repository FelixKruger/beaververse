// Arrive in a town that is lived in: Plonk has a hat, spots are taken, and somebody slaps, builds and wishes while you are still loading.
import assert from 'node:assert/strict';
import type { Browser, Page } from 'playwright-core';
import { sketch } from '../shared/sketch.ts';
import { plainLog } from '../shared/log.ts';
import { actor } from './crowd.ts';

export async function busyScene(browser: Browser, url: string, phone: boolean, snap: (p: Page, name: string) => Promise<void>): Promise<void> {
  const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms)), errors: string[] = [];
  const host = await actor(url, 'Sedge', null), thing = (words: string, kind: 'thing' | 'hat' = 'thing') => sketch(words, { kind, size: kind === 'hat' ? 0.55 : 1.4, seed: 5 })!.thing;
  host.move(0, 0.95, -7, 0, 'stand'); await wait(300);
  host.say({ t: 'plonk-hat', thing: thing('a propeller hat', 'hat') } as never); await wait(400);
  host.say({ t: 'thing', spot: 'fire-side', thing: thing('a bench for two') } as never); await wait(400);
  const ctx = await browser.newContext(phone ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true } : { viewport: { width: 1280, height: 720 } }), p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await p.addInitScript(() => { const k = `beaver.save:${location.origin}`; localStorage.setItem(k, JSON.stringify({ coat: { fur: 2, scarf: '#d08a2e', hat: 'duck' } })); });
  const open = p.goto(url);
  // Everything a neighbour can do, while the newcomer still stands at the gate.
  let slot = 0, n = 0;
  const playing = setInterval(() => {
    host.say({ t: 'slap', stump: 'B', q: 1 } as never);
    if (n === 3) host.say({ t: 'log', slot: slot = 5, log: plainLog(1) } as never);
    if (n === 6) host.say({ t: 'wish', spot: null, text: 'A bell for the frog', share: true } as never);
    if (n === 9) host.say({ t: 'thing', spot: 'willow-bank', thing: thing('a small ghost with a candle') } as never);
    n++;
  }, 350);
  await open; await p.waitForFunction('window.beaver?.arrival.ready && !!beaver.myId', undefined, { timeout: 90000 });
  await p.evaluate('beaver.save.done.push("looks");beaver.slipIn()'); await wait(5200);
  clearInterval(playing);
  const got = await p.evaluate('({ hat: beaver.making.hatName, things: beaver.things.length, logs: beaver.rim.length, wishes: beaver.wishes.length, others: beaver.others.all.size, wears: beaver.beaver.crown.children.length })') as Record<string, unknown>;
  console.log(JSON.stringify(got), 'slot', slot);
  await snap(p, 'busy');
  assert.ok(got.hat && got.things === 2 && (got.logs as number) >= 5 && got.wishes === 1 && got.others === 1 && got.wears === 1, 'everything that happened on the way in is here');
  host.socket.terminate();
  console.log(errors.length ? `ERRORS ${errors.join(' | ')}` : 'no page errors'); assert.deepEqual(errors, []);
}
