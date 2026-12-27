// Every small story of the valley, played from start to end in a real browser by keys or by thumb. The clock of the town is real; only the way from place to place is cut short.
//   node tools/play.ts quests [--phone] [name ...]     names are the files in world/quests; "ui" is the book, the map and the banner; "two" is two browsers
import assert from 'node:assert/strict';
import type { CDPSession, Page } from 'playwright-core';
import { groundHeight } from '../shared/plan.ts';
import type { P3 } from '../shared/plan.ts';
import { grown, stand } from './feet-scene.ts';
import { PLAYS } from './quest-plays.ts';

export const run = <T>(p: Page, js: string) => p.evaluate(js) as Promise<T>;
export interface Hand {
  p: Page; phone: boolean;
  snap(name: string): Promise<void>;
  wait(ms: number): Promise<void>;
  /** Be somewhere at once, looking some way. */
  at(x: number, z: number, yaw?: number, up?: number, y?: number): Promise<void>;
  /** The first, or a named, answer on the paper in front of you. */
  answer(label?: string): Promise<void>;
  /** The round button, down for so many milliseconds. */
  tail(ms?: number): Promise<void>;
  hold(down: boolean): Promise<void>;
  jump(): Promise<void>;
  /** Push the stick or the keys towards a place until we are there. */
  walk(x: number, z: number, near?: number, most?: number): Promise<boolean>;
  keys(k: string, ms: number): Promise<void>;
  step(id: string): Promise<number>;
  until(js: string, ms?: number, what?: string): Promise<void>;
  /** Seconds since the quest began until now, said once: the first funny moment. */
  funny(id: string): void;
  began: number;
}
export const jokes = new Map<string, number>();
export function handOf(p: Page, phone: boolean, snap: (p: Page, name: string) => Promise<void>, label: () => string): Hand {
  let cdp: CDPSession | null = null, finger = false;
  const wait = (ms: number) => p.waitForTimeout(ms), until = async (js: string, ms = 9000, what = js) => { await p.waitForFunction(js, undefined, { timeout: ms, polling: 60 }).catch(async () => { await snap(p, `${label()}-stuck`); throw new Error(`${label()}: waited in vain for ${what}. ${await run<string>(p, `JSON.stringify({at:beaver.me.at.toArray().map(v=>+v.toFixed(1)),mode:beaver.me.mode,state:beaver.me.state,on:beaver.quests?.log.on,current:beaver.current?.id,line:document.querySelector('.line')?.textContent})`)}`); }); };
  const h: Hand = {
    p, phone, began: Date.now(), wait, until,
    snap: (name) => snap(p, `${label()}-${name}`),
    async at(x, z, yaw = 0, up = 0, y) { await turn(); await stand(p, x, z, yaw, 0); if (y !== undefined) await run(p, `beaver.me.place(${x},beaver.town.walk.floor(${x},${z},${y + 0.6}).y+${up},${z},${yaw})`); else if (up) await run(p, `beaver.me.at.y+=${up}`); await run(p, 'beaver.dismissed.clear();beaver.me.sitting=false');
      // The room lets nobody jump up twenty metres, so it needs a moment to believe a place high above the ground.
      await wait(y === undefined || up ? 350 : 1300); },
    async answer(label_) {
      const b = label_ ? p.locator('.note:not(.gone) button', { hasText: label_ }).first() : p.locator('.note:not(.gone) .peg').first();
      await b.waitFor({ state: 'visible', timeout: 7000 }).catch(async () => { await snap(p, `${label()}-no-answer`); throw new Error(`${label()}: nothing to answer${label_ ? ` called ${label_}` : ''}; ${await run<string>(p, 'JSON.stringify([beaver.current?.id,beaver.me.at.toArray(),beaver.quests.log.on])')}`); });
      if (phone) await b.tap({ force: true }); else if (label_) await b.click({ force: true }); else await p.keyboard.press('KeyE'); await wait(250);
    },
    async hold(down) { if (phone) { if (!down && !finger) return; finger = down; cdp ??= await p.context().newCDPSession(p); const b = await p.locator('#grip').boundingBox(); if (!b) throw new Error('no round button'); await cdp.send('Input.dispatchTouchEvent', down ? { type: 'touchStart', touchPoints: [{ x: b.x + b.width / 2, y: b.y + b.height / 2 }] } : { type: 'touchEnd', touchPoints: [] }); } else if (down) await p.keyboard.down('KeyF'); else await p.keyboard.up('KeyF'); },
    async tail(ms = 60) { await h.hold(true); await wait(ms); await h.hold(false); },
    async jump() { if (phone) await p.locator('.jump').tap({ force: true }); else { await p.keyboard.down('Space'); await wait(60); await p.keyboard.up('Space'); } },
    async keys(k, ms) { await p.keyboard.down(k); await wait(ms); await p.keyboard.up(k); },
    async walk(x, z, near = 1.2, most = 20_000) {
      // The same axis the stick and the keys feed, turned towards the place every frame.
      await run(p, `(()=>{const g=beaver;clearInterval(window.walking);const i=g.input;if(!window.axisWas)window.axisWas=Object.getOwnPropertyDescriptor(Object.getPrototypeOf(i),'axis');window.goal=[${x},${z},${near}];Object.defineProperty(i,'axis',{configurable:true,get(){const q=window.goal;if(!q)return{x:0,y:0};const dx=q[0]-g.me.at.x,dz=q[1]-g.me.at.z,d=Math.hypot(dx,dz);if(d<q[2]){window.goal=null;return{x:0,y:0};}const a=Math.atan2(dx,dz)-g.eye.heading;return{x:-Math.sin(a),y:Math.cos(a)};}});})()`);
      const ok = await p.waitForFunction('!window.goal', undefined, { timeout: most, polling: 50 }).then(() => true, () => false); await run(p, 'window.goal=null;delete beaver.input.axis'); return ok;
    },
    step: (id) => run<number>(p, `(()=>{const l=beaver.quests.log;return l.on[${JSON.stringify(id)}]?.s??(l.done[${JSON.stringify(id)}]?99:-1)})()`),
    funny(id) { if (!jokes.has(id)) { jokes.set(id, (Date.now() - h.began) / 1000); console.log(`${id}: first funny moment after ${((Date.now() - h.began) / 1000).toFixed(1)} s`); } },
  };
  return h;
}
export const land = (x: number, z: number): P3 => [x, groundHeight(x, z), z];
/** Going somewhere at once is a message with an allowance of its own: eight, then one in two seconds. */
let left = 7, then = Date.now();
export async function turn(): Promise<void> { left = Math.min(7, left + (Date.now() - then) / 2000); then = Date.now(); if (left < 1) { await new Promise((ok) => setTimeout(ok, (1 - left) * 2000 + 50)); left = 1; then = Date.now(); } left--; }
export async function settleValley(p: Page, quiet: () => Promise<void>): Promise<void> {
  if (process.env.SILENT) await run(p, 'beaver.ears.wake=()=>{}'); await quiet(); await run(p, `beaver.save.done.push('looks','log','light','jump-key','tail-key','intro-1','valley-shown');beaver.askAt=1e9;beaver.taught=true;beaver.save.settings.sound=false`);
  await grown(p); await p.waitForFunction('beaver.quests?.ready && beaver.quests.props.all.size>5', undefined, { timeout: 60_000 }); await p.evaluate('beaver.nudges.next=()=>null');
}
export async function questScene(a: Page, out: string, phone: boolean, flags: string[], quiet: () => Promise<void>, join_: (name: string, query?: string) => Promise<Page>, snap: (p: Page, name: string) => Promise<void>): Promise<void> {
  await settleValley(a, quiet);
  const only = flags.filter((f) => !f.startsWith('--')); let now = '';
  const h = handOf(a, phone, snap, () => now), failed: string[] = [];
  for (const [id, play] of Object.entries(PLAYS)) {
    if (only.length ? !only.includes(id) : id === 'two' && phone) continue;
    now = id; h.began = Date.now();
    try { await play(h, () => join_('b', phone ? 'q=low' : ''), out); console.log(`ok ${id} in ${((Date.now() - h.began) / 1000).toFixed(0)} s`); }
    catch (error) { failed.push(id); console.log(`FAILED ${id}: ${(error as Error).message}`); await snap(a, `${id}-failed`).catch(() => undefined); }
    await h.hold(false); await run(a, `(()=>{window.goal=null;delete beaver.input.axis;const q=beaver.quests;for(const k of Object.keys(q.log.on))q.send({do:'drop',id:k});q.send({do:'put'});q.send({do:'up'});q.watching=null;q.stare=null})()`); await a.waitForTimeout(300);
  }
  console.log('seconds to the first funny moment', JSON.stringify(Object.fromEntries([...jokes].map(([k, v]) => [k, +v.toFixed(1)]))));
  assert.deepEqual(failed, []);
}
