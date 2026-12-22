import assert from 'node:assert/strict';
import { once } from 'node:events';
import { WebSocket } from 'ws';
import type { Browser, Page } from 'playwright-core';
import { PROTOCOL } from '../shared/protocol.ts';
import { exampleDesk } from '../src/desk/example.ts';

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
export const DESK_FIXTURE_KEY = 'test-only-desk-key-for-local-scenes-01';

export async function deskScene(browser: Browser, url: string, phone: boolean, snap: (page: Page, name: string) => Promise<void>): Promise<void> {
  const context = await browser.newContext(phone ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } : { viewport: { width: 1280, height: 760 } });
  const page = await context.newPage(), errors: string[] = [];
  const play = (label: string) => phone ? page.getByRole('button', { name: label, exact: true }).tap() : page.getByRole('button', { name: label, exact: true }).press('Enter');
  page.on('pageerror', e => errors.push(e.message));
  const sockets: WebSocket[] = [];
  const come = async () => {
    const ws = new WebSocket(url.replace('http', 'ws') + '/live');
    sockets.push(ws);
    await once(ws, 'open');
    const send = (m: object) => ws.send(JSON.stringify(m));
    const welcome = once(ws, 'message');
    send({ t: 'hello', v: PROTOCOL, room: null, key: null, name: 'Copper Reed', coat: null });
    await welcome;
    return send;
  };
  try {
    await page.emulateMedia({ colorScheme: 'light' });
    const exampleCalls: string[] = [];
    page.on('request', r => { if (r.url().includes('/desk/api/')) exampleCalls.push(r.url()); });
    const start = performance.now();
    await page.goto(url + '/desk?example');
    await page.getByRole('button', { name: 'Yes', exact: true }).waitFor();
    const ready = Math.round(performance.now() - start);
    await page.locator('.card-preview canvas').waitFor();
    assert.equal(await page.locator('#example').isVisible(), true);
    assert.equal(exampleCalls.length, 0);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await snap(page, 'example-deck');
    await page.getByRole('heading', { name: 'What people do' }).evaluate(el => el.closest('section')?.scrollIntoView());
    await snap(page, 'example-pulse');
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.reload();
    await page.locator('.card-preview canvas').waitFor();
    await page.evaluate(() => window.scrollTo(0, 0));
    await snap(page, 'example-night');
    assert.equal((await page.request.get(url + '/desk/api/state')).status(), 401);
    await page.goto(url + '/desk');
    await page.getByLabel('Owner key').fill(DESK_FIXTURE_KEY);
    await play('Open the desk');
    await page.getByRole('heading', { name: 'Waiting for you' }).waitFor();
    const flip = page.getByRole('switch', { name: 'The Architect decides small things' });
    if (phone) await flip.tap(); else await flip.press('Space');
    await page.waitForFunction(() => document.querySelector('[data-key=architect]')?.getAttribute('aria-checked') === 'false');
    const send = await come(), thing = exampleDesk().waiting[0]!.thing!;
    send({ t: 'thing', spot: 'willow-bank', thing });
    send({ t: 'wish', spot: null, text: 'A little bridge for frogs', share: true });
    send({ t: 'pulse', visit: 'a'.repeat(32), age: 10, start: true, phone, returning: false, steps: [['came', 0], ['reached-pond', 7]], words: [], hidden: false, end: false });
    await wait(150);
    await page.reload();
    await page.locator('.card-preview canvas').waitFor();
    await play('Yes');
    await page.getByRole('heading', { name: 'A little bridge for frogs', exact: true }).waitFor();
    await page.getByRole('button', { name: 'Undo', exact: true }).waitFor();
    await page.waitForFunction(() => document.querySelector('[data-key=deck]')!.getBoundingClientRect().top >= document.querySelector('.mast')!.getBoundingClientRect().bottom);
    await snap(page, 'real-answer-next-card');
    await play('Undo');
    await page.locator('.deck').getByRole('heading', { name: thing.name, exact: true }).waitFor();
    await page.locator('.card-preview canvas').waitFor();
    const state = await (await page.request.get(url + '/desk/api/state')).json();
    assert.equal(state.day.visits, 1);
    assert.equal(state.waitingCount, 2);
    assert.equal(state.decisions[0].ruling.choice, 'restore');
    await page.getByRole('switch', { name: 'Help the town learn' }).scrollIntoViewIfNeeded();
    await page.waitForFunction(() => document.querySelector('[data-key=pulse]')!.getBoundingClientRect().bottom < innerHeight);
    await snap(page, 'real-switches');
    await play('Sign out everywhere');
    await page.getByLabel('Owner key').waitFor();
    assert.equal((await page.request.get(url + '/desk/api/state')).status(), 401);
    assert.deepEqual(errors, []);
    console.log(`Example controls ready in ${ready} ms. ${phone ? 'Touch' : 'Keyboard'} sign-in, switch, Yes, next card, Undo and global sign-out passed. No example API calls.`);
  } finally {
    for (const socket of sockets) socket.terminate();
    await context.close();
  }
}
