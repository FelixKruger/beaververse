import assert from 'node:assert/strict';
import { once } from 'node:events';
import type { Page } from 'playwright-core';
import { WebSocket } from 'ws';
import { PROTOCOL } from '../shared/protocol.ts';
import { DESK_FIXTURE_KEY } from './desk-scene.ts';
import { FOLK_WORDS } from '../shared/folk-words.ts';
import { CHAT } from '../src/ui/words.ts';

export async function chatScene(a: Page, b: Page, url: string, phone: boolean, quiet: (p: Page) => Promise<void>, snap: (p: Page, name: string) => Promise<void>) {
  const press = async (p: Page, name: string) => {
    const button = p.getByRole('button', { name, exact: true });
    if (phone) await button.tap(); else await button.click();
  };
  const open = async (p: Page) => {
    if (phone) await p.locator('.pegs .say').tap(); else await p.keyboard.press('Enter');
    await p.getByRole('dialog', { name: CHAT.title }).waitFor();
    await p.waitForTimeout(400);
  };
  const write = async (p: Page, line: string) => {
    const field = p.getByLabel(CHAT.field);
    await field.fill(line);
    if (phone) await press(p, CHAT.send); else await field.press('Enter');
  };
  const log = (p: Page, text: string) => p.locator('.chat-row').filter({ hasText: text });
  await Promise.all([a,b].map(async (p, i) => {
    await p.waitForFunction('window.beaver?.town.built', undefined, { timeout: 60000 });
    await quiet(p);
    await p.evaluate('beaver.me.place(' + (-2.6 + i * 2) + ',0,12.4,Math.PI)');
    await p.waitForFunction('beaver.ui.chat.live && beaver.phase === "town"');
  }));
  await open(a); await snap(a, 'first-note'); await press(a, CHAT.agree);
  await a.waitForTimeout(15_200);
  const first = 'Can you see the bridge?', second = 'Yes, I am beside the pond.';
  await press(a, 'Hello!');
  await log(a, 'Hello!').waitFor();
  await write(a, first);
  await b.locator('.chat-latest').filter({ hasText: first }).waitFor({ timeout: 8000 });
  await b.waitForTimeout(350);
  assert.ok(await b.evaluate(() => {
    const t = document.querySelector('.chat-latest')!.getBoundingClientRect();
    return t.width > 0 && [...document.querySelectorAll('button')].every(el => {
      const r = el.getBoundingClientRect();
      return !r.width || r.left >= t.right || r.right <= t.left || r.top >= t.bottom || r.bottom <= t.top;
    });
  }), 'latest line must clear every visible button');
  await snap(b, 'outside');
  await open(b); await press(b, CHAT.agree);
  const field = a.getByLabel(CHAT.field);
  const position = () => a.evaluate<number[]>('beaver.me.at.toArray()');
  const before = await position();
  await field.focus(); await a.keyboard.type('wasd', { delay: 80 });
  assert.deepEqual(await position(), before);
  await write(b, second); await log(a, second).waitFor();
  assert.equal(await field.inputValue(), 'wasd');
  assert.ok(await field.evaluate(el => el === document.activeElement));
  await write(a, 'how old are you?');
  await a.getByText(CHAT.personal, { exact: true }).waitFor();
  assert.equal(await log(b, 'how old are you?').count(), 0);
  await snap(a, 'refusal');
  await write(a, 'I might hurt myself');
  await a.getByText(FOLK_WORDS.care, { exact: true }).waitFor();
  assert.equal(await log(b, 'hurt myself').count(), 0);
  await b.keyboard.press('Escape'); await open(b);
  await b.getByLabel(CHAT.field).waitFor();
  await log(b, first).locator('summary').click();
  await snap(b, 'report-menu');
  await press(b, CHAT.report);
  await b.getByText(CHAT.reported).waitFor();
  assert.equal(await log(b, first).count(), 0);
  assert.equal(await log(a, first).count(), 1);
  // A third visitor, behind a second simulated loopback proxy address, reports the delivered line by id.
  const visitor = new WebSocket(url.replace('http', 'ws') + '/live', { headers: { 'X-Forwarded-For': '192.0.2.8' } });
  try {
    await once(visitor, 'open');
    visitor.on('message', bytes => {
      const m = JSON.parse(bytes.toString());
      if (m.t === 'chat-start') visitor.send(JSON.stringify({ t: 'chat-report', id: m.lines.find((l: { text: string }) => l.text === first)?.id }));
    });
    visitor.send(JSON.stringify({ t: 'hello', v: PROTOCOL, room: null, key: null, name: null, coat: null }));
    await log(a, first).waitFor({ state: 'detached' });
    await write(a, 'Can I type?');
    await a.locator('.chat-note').filter({ hasText: 'Typing is paused' }).waitFor();
    const desk = await b.context().newPage();
    await desk.goto(url + '/desk');
    await desk.getByLabel('Owner key').fill(DESK_FIXTURE_KEY);
    await press(desk, 'Open the desk');
    const card = desk.getByRole('article').filter({ hasText: first });
    await card.waitFor();
    assert.match(await card.innerText(), /Hello!/);
    await card.scrollIntoViewIfNeeded();
    await snap(desk, 'desk-card');
    await press(desk, CHAT.allow);
    await card.waitFor({ state: 'detached' });
    const toggle = desk.getByRole('switch', { name: CHAT.title });
    await toggle.click();
    await a.getByText(CHAT.rest).waitFor();
    await b.getByText(CHAT.rest).waitFor();
    await snap(desk, 'desk-switch');
    await snap(a, 'resting');
    await press(b, 'Again!');
    await log(a, 'Again!').waitFor();
    await toggle.click();
    await a.getByLabel(CHAT.field).waitFor();
    await a.keyboard.press('Escape');
    await press(a, 'Pockets'); await press(a, 'Settings');
    const setting = a.getByRole('switch', { name: /Show town chat/ });
    await setting.click();
    await a.waitForFunction(() => document.querySelector('[data-k="Show town chat"]')?.getAttribute('aria-checked') === 'false');
    await snap(a, 'setting');
    await a.keyboard.press('Escape'); await open(a);
    await a.getByText(CHAT.off).waitFor();
    await write(b, 'The sun is out.');
    await log(b, 'The sun is out.').waitFor();
    await press(b, 'Nice one'); await log(a, 'Nice one').waitFor();
    assert.equal(await log(a, 'The sun is out.').count(), 0);
    await desk.close();
  } finally { visitor.close(); }
}
