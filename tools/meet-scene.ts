import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { actor } from './crowd.ts';

export async function meetScene(page: Page, url: string, phone: boolean, quiet: () => Promise<void>, snap: (p: Page, name: string) => Promise<void>): Promise<void> {
  await quiet();
  const readyToType = Date.now() + 15_100;
  const press = async (label: string | RegExp) => {
    const button = page.getByRole('button', { name: label, exact: typeof label === 'string' });
    if (phone) await button.tap(); else await button.click();
  };
  /** Under More, once for each beaver. It stays open while the sheet is drawn again. */
  const unfold = async () => { const more = page.locator('.people-more').first(); if (!(await more.evaluate((d) => (d as HTMLDetailsElement).open))) await more.locator('summary').click(); };
  await press('People \u00b7 1');
  await page.getByText('It\u2019s quiet. Only you.', { exact: true }).waitFor();
  await page.waitForTimeout(350);
  await snap(page, 'quiet-town');
  await press('Watch for a visitor');
  await page.evaluate(() => Object.defineProperty(document, 'hidden', { configurable: true, value: true }));

  const b = await actor(url, 'Sedge', null);
  try {
    b.move(-4, 0, 9.6, 1, 'stand');
    await page.waitForFunction('document.title === "Somebody came to Nearly"');
    await page.evaluate(() => { Reflect.deleteProperty(document, 'hidden'); document.dispatchEvent(new Event('visibilitychange')); });
    await page.getByText('Sedge', { exact: true }).last().waitFor();
    await page.getByText('at the pond', { exact: true }).waitFor();
    await page.waitForTimeout(350);
    await snap(page, 'people-together');
    const wave = page.getByRole('dialog', { name: 'People' }).getByRole('button', { name: /^Wave: / });
    if (phone) await wave.tap(); else await wave.click();
    await waitFor(() => b.heard.some(m => m.t === 'meet-wave'));
    const waved = b.heard.find(m => m.t === 'meet-wave');
    assert.ok(waved && waved.t === 'meet-wave');
    b.say({ t: 'meet-wave', to: waved.by });
    await waitFor(() => b.heard.some(m => m.t === 'meet-wave' && m.returned));
    await press(/^Go: /);
    await page.waitForFunction('beaver.me.at.distanceTo(beaver.others.all.values().next().value.at) < 5');
    await page.waitForTimeout(700);
    await snap(page, 'landed-beside');

    await press('People \u00b7 2');
    await unfold(); await press('Hold out a paw');
    await waitFor(() => b.heard.some(m => m.t === 'paw'));
    b.say({ t: 'paw', to: waved.by, yes: true });
    await press('People \u00b7 2');
    await page.getByRole('button', { name: 'I understand' }).click();
    await page.waitForTimeout(Math.max(0, readyToType - Date.now()));
    await page.getByRole('textbox', { name: 'A line only for them' }).fill('The pond has good timber.');
    await press('Send');
    await waitFor(() => b.heard.some(m => m.t === 'said' && m.text === 'The pond has good timber.'));
    await press('Let go');
    await page.getByRole('textbox', { name: 'A line only for them' }).waitFor({ state: 'detached' });
    await unfold(); await press('Report');
    await press('Hide this beaver');
    await page.getByRole('button', { name: 'Hide this beaver' }).waitFor({ state: 'detached' });
    await press('Close');
    await press('Pockets');
    await press('Back to the landing');
    await page.waitForFunction('Math.hypot(beaver.me.at.x + 2.6, beaver.me.at.z - 12.4) < 1');
    await press('Pockets');
    await press('What people made here');
    await page.getByRole('heading', { name: 'Your turn' }).waitFor();
    assert.equal((await page.request.get(url + '/card.jpg')).status(), 200);
    assert.match(await page.content(), /property="og:image" content="https?:\/\//);
    await page.waitForTimeout(450);
    await snap(page, 'build-board');
    await press('Back to Pockets');
    await press('Invite a friend');
    await page.getByRole('img', { name: 'Scan to join Nearly' }).waitFor();
    await page.waitForTimeout(450);
    await snap(page, 'invitation');
    const invitation = await page.getByRole('textbox', { name: 'Invite link' }).inputValue();
    await arriveByLink(page, invitation, phone, snap);
  } finally { b.socket.close(); }
}

async function waitFor(ready: () => boolean): Promise<void> {
  for (let i = 0; i < 80; i++) {
    if (ready()) return;
    await new Promise(done => setTimeout(done, 50));
  }
  assert.fail('The test actor did not receive the gesture.');
}

async function arriveByLink(host: Page, link: string, phone: boolean, snap: (p: Page, name: string) => Promise<void>): Promise<void> {
  const browser = host.context().browser();
  assert.ok(browser);
  const ctx = await browser.newContext(phone ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true } : { viewport: { width: 1280, height: 720 } });
  try {
    const guest = await ctx.newPage();
    await guest.goto(link);
    await guest.getByText(/is waiting in Nearly/).waitFor();
    await snap(guest, 'friend-waits');
    await guest.waitForFunction('window.beaver?.arrival.ready', undefined, { timeout: 60000 });
    await host.getByRole('button', { name: 'Close', exact: true }).click();
    await host.evaluate('beaver.me.place(-4,0,9.6,0)');
    await guest.evaluate('beaver.go()');
    await guest.waitForFunction('beaver.phase === "ride"');
    await host.getByText(/is coming down/).waitFor({ timeout: 60000 });
    await guest.waitForFunction('beaver.phase === "town" && beaver.me.at.distanceTo(beaver.others.all.values().next().value.at) < 5', undefined, { timeout: 15000 });
    await guest.getByText(/You found/).waitFor();
    await guest.waitForTimeout(400);
    await snap(guest, 'ride-met-friend');
  } finally { await ctx.close(); }
}
