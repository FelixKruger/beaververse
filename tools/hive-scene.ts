// Two people make the one thing the whole town is making: the panel, an empty spot, the ideas, the fourth thing, and the lantern it leaves.
import assert from 'node:assert/strict';
import type { Browser, Page } from 'playwright-core';
import { sketch } from '../shared/sketch.ts';
import { ideasLeft, themeCalled, THEMES } from '../shared/together.ts';

type Snap = (p: Page, name: string) => Promise<void>;
export async function hiveScene(browser: Browser, url: string, phone: boolean, snap: Snap): Promise<void> {
  const errors: string[] = [];
  const come = async () => {
    const ctx = await browser.newContext(phone ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true } : { viewport: { width: 1280, height: 720 } }), p = await ctx.newPage();
    p.on('pageerror', (e) => errors.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    await p.goto(url); await p.waitForFunction('window.beaver?.arrival.ready && beaver.contributions.data.together', undefined, { timeout: 90000 });
    await p.evaluate('beaver.save.done.push("looks");beaver.slipIn(); beaver.save.done.push("light")'); await p.waitForTimeout(900);
    return p;
  };
  const a = await come(), now = () => a.evaluate('beaver.contributions.data.together') as Promise<{ theme: string; have: number; makers: number; finished: number }>;
  const theme = themeCalled((await now()).theme)!, thing = (n: number) => sketch(theme.ideas[n]!, { kind: 'thing', size: 1.5, seed: n + 3 })!.thing;
  // The sign everybody lands in front of.
  const look = (p: Page, eye: number[], to: number[]) => p.evaluate(([e, t]) => { const g = (window as never as { beaver: { stare: unknown; time: number; eye: { cut(): void } } }).beaver; const V = (g as never as { me: { at: { constructor: new (...n: number[]) => unknown } } }).me.at.constructor; g.stare = { shot: () => ({ at: new V(...e!), to: new V(...t!), hold: 9 }), until: g.time + 6 }; g.eye.cut(); }, [eye, to]);
  await a.getByText(/Add one from Pockets/).waitFor({ timeout: 20000 }); await a.waitForTimeout(300); await snap(a, 'landed');
  await a.evaluate('beaver.open("build")'); await a.getByText(`The whole town is making ${theme.name}.`).first().waitFor();
  await a.waitForTimeout(500); await snap(a, 'panel');
  const make = a.getByRole('button', { name: 'Make one', exact: true }); if (phone) await make.tap(); else await make.click();
  await a.waitForTimeout(1200); await snap(a, 'ideas');
  await a.evaluate('beaver.making.close?.()'); await a.evaluate('beaver.open(null)');
  const put = (p: Page, spot: string, n: number) => p.evaluate(([s, t]) => { (window as never as { beaver: { link: { send(m: unknown): void } } }).beaver.link.send({ t: 'thing', spot: s, thing: t }); }, [spot, thing(n)] as const);
  await put(a, 'fire-side', 0); await a.waitForTimeout(500); await put(a, 'willow-bank', 1);
  await a.waitForFunction('beaver.contributions.data.together.have === 2');
  await a.evaluate('beaver.open("build")'); await a.getByText(/It takes at least two beavers/).waitFor(); await a.waitForTimeout(400); await snap(a, 'two-of-four');
  await a.evaluate('beaver.open(null)');
  const b = await come();
  await put(b, 'east-lawn', 2); await b.waitForTimeout(500); await put(b, 'big-root', 3);
  await a.waitForFunction('beaver.contributions.data.together.finished === 1', undefined, { timeout: 15000 });
  await a.getByText(/finished, by 2 beavers/).waitFor({ timeout: 15000 });
  await a.waitForTimeout(1400); await snap(a, 'finished');
  const next = await now();
  assert.notEqual(next.theme, theme.id); assert.equal(next.have, 0);
  if (phone) {
    await a.evaluate('beaver.open("build")');
    await a.waitForTimeout(500); await snap(a, 'finished-with-panel');
    const line = await a.locator('#ui .line:not(.gone)').boundingBox(), sheet = await a.locator('.sheet:has(.together)').boundingBox();
    assert.ok(line && sheet && line.y + line.height <= sheet.y, 'the Build sheet leaves the finish readable');
    await a.evaluate('beaver.open(null)');
  }
  await a.waitForTimeout(1500);
  await look(a, [4.6, 2.9, 5.2], [0, 0.8, -1]); await a.waitForTimeout(900); await snap(a, 'lantern');
  // Many finished things later, and a wave going by.
  await a.evaluate('beaver.town.floats.set(9)'); await a.waitForTimeout(2600);
  await look(a, [4.6, 2.9, 5.2], [0, 0.8, -1]); await a.waitForTimeout(900); await snap(a, 'nine-lanterns');
  const sign = await a.evaluate('beaver.town.village.group.userData.sign.at') as number[];
  await look(a, [sign[0]! - 0.6, sign[1]! + 0.3, sign[2]! + 4.2], sign); await a.waitForTimeout(700); await snap(a, 'sign');
  assert.ok(ideasLeft(THEMES[0]!, []).length > 3);
  console.log(errors.length ? `ERRORS ${errors.join(' | ')}` : 'no page errors');
  assert.deepEqual(errors, []);
}
