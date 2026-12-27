// One Leak Too Many, played for real: alone with Old Plonk, two browsers in one event, thirty beavers of whom one is a browser, and the flood.
//   node tools/play.ts leak            all four. Name one to see only that: alone, two, many, flood. Add --phone, --low or --high.
import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { HOLES, LEAK, PLUG, toPlace } from '../shared/leak.ts';
import type { LeakNews } from '../shared/leak-room.ts';
import type { P3 } from '../shared/plan.ts';
import { actor } from './crowd.ts';

interface Kit { page: Page; url: string; phone: boolean; only: string | undefined; join(query?: string): Promise<Page>; quiet(p: Page): Promise<void>; snap(p: Page, name: string): Promise<void>; restart(): Promise<void> }
type State = { on: LeakNews['on']; left: LeakNews['left']; mine: number | null; wood: string | null; wet: number; built: boolean };

export async function leakScene(k: Kit): Promise<void> {
  const wait = (ms: number) => new Promise<void>((ok) => setTimeout(ok, ms)), run = <T>(p: Page, js: string) => p.evaluate(js) as Promise<T>;
  const state = (p: Page) => run<State>(p, 'beaver.leak.state'), until = (p: Page, js: string, ms = 30_000) => p.waitForFunction(js, undefined, { timeout: ms, polling: 50 });
  const calls = (p: Page) => run<number>(p, `new Promise(ok => { const gl = beaver.stage.gl; gl.info.autoReset = false; const was = beaver.stage.before.length; beaver.stage.before.push(() => {}); requestAnimationFrame(() => { gl.info.reset(); requestAnimationFrame(() => { const n = gl.info.render.calls; gl.info.autoReset = true; beaver.stage.before.length = was; ok(n); }); }); })`);
  /** What this event alone costs: the same picture with and without everything of it. */
  const cost = async (p: Page, name: string) => { const all = await calls(p); await run(p, 'beaver.leak.scene.group.visible = false'); const without = await calls(p); await run(p, 'beaver.leak.scene.group.visible = true'); console.log(`draws ${name}: ${all} in all, ${all - without} for the leak`); return all - without; };
  const ready = async (p: Page) => { await until(p, '"beaver" in window'); await k.quiet(p); await run(p, 'beaver.save.done.push("jump-key","tail-key","light","log"); beaver.taught = true'); await until(p, 'beaver.leak.state.built'); await wait(1500); };
  /** Set down somewhere. The town only believes twelve metres a second, so it goes there in hops. */
  const put = async (p: Page, at: P3, yaw = Math.PI) => {
    const from = await run<P3>(p, 'beaver.p3(beaver.me.at)'), n = Math.max(1, Math.ceil(Math.hypot(at[0] - from[0], at[1] - from[1], at[2] - from[2]) / 9));
    for (let i = 1; i <= n; i++) { await run(p, `beaver.me.place(${at.map((v, k) => from[k]! + ((v - from[k]!) * i) / n).join()},${yaw})`); await wait(850); }
  };
  /** Walk there with the stick, the way somebody would. */
  const walk = (p: Page, at: P3, stop = 1.2, ms = 20_000) => run<number>(p, `new Promise(ok => { const g = beaver, t0 = performance.now(), i = g.input, was = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(i), 'axis'); let d = 99;
    const back = () => { delete i.axis; ok((performance.now() - t0) / 1000); };
    Object.defineProperty(i, 'axis', { configurable: true, get() { const dx = ${at[0]} - g.me.at.x, dz = ${at[2]} - g.me.at.z; d = Math.hypot(dx, dz); if (d < ${stop} || performance.now() - t0 > ${ms} || g.me.state !== 'free') { queueMicrotask(back); return { x: 0, y: 0 }; } const a = Math.atan2(dx, dz) - g.eye.heading; return { x: -Math.sin(a), y: Math.cos(a) }; } }); })`);
  const press = async (p: Page) => { if (k.phone) await p.locator('#grip').first().tap({ force: true, timeout: 3000 }); else { await p.keyboard.down('KeyF'); await wait(60); await p.keyboard.up('KeyF'); } };
  const film = async (p: Page, name: string, times: number[]) => { const t0 = Date.now(); for (const t of times) { await wait(Math.max(0, t - (Date.now() - t0))); await k.snap(p, `${name}-${(t / 1000).toFixed(1)}`); } };

  const alone = async () => {
    const p = k.page;
    await ready(p);
    await put(p, [-3, 0, 2.5], Math.PI);
    await run(p, `beaver.eye.yaw = Math.PI + 0.5; beaver.eye.cut()`);
    await wait(500);
    // The bell, as it comes at eight in the evening.
    const t0 = Date.now(); await put(p, PLUG.stand, PLUG.yaw + Math.PI); await wait(900); await k.snap(p, 'plug');
    await run(p, 'beaver.link.send({t:"leak",do:"pull"})'); await until(p, 'beaver.leak.state.on'); const start = Date.now();
    await film(p, 'open', [300, 1400, 2700]);
    await until(p, 'beaver.leak.state.wood === "in"'); console.log('Old Plonk is on his way after', (Date.now() - start) / 1000, 's'); await film(p, 'plonk', [500, 1300, 2100, 2900]);
    const s = await state(p), mine = s.on!.holes.find((h) => !h.k)!.p, hole = HOLES[mine]!;
    await until(p, 'beaver.leak.state.wood === "stuck"'); await wait(400); await k.snap(p, 'stuck');
    await walk(p, hole.stand, 0.9); await wait(300); await k.snap(p, 'at-the-hole'); await press(p);
    await until(p, 'beaver.leak.state.mine !== null', 4000); console.log('sitting on it after', (Date.now() - start) / 1000, 's');
    // How loud it gets, by the numbers: nobody may lose an ear to a chord.
    await run(p, `(() => { const d = beaver.ears.desk; if (!d) return; const a = d.ctx.createAnalyser(), b = new Float32Array(2048); a.fftSize = 2048; d.mix.connect(a); window.loud = { peak: 0, rms: 0 }; setInterval(() => { a.getFloatTimeDomainData(b); let p = 0, s = 0; for (const v of b) { p = Math.max(p, Math.abs(v)); s += v * v; } loud.peak = Math.max(loud.peak, p); loud.rms = Math.max(loud.rms, Math.sqrt(s / b.length)); }, 30); })()`);
    await film(p, 'sit', [500, 1300, 2600, 3900, 5000]); console.log('loudest while sitting', await run(p, 'JSON.stringify(window.loud ?? null)')); await cost(p, 'while it runs, close');
    await until(p, 'beaver.leak.state.on.stretches[0].done !== undefined', 20_000); console.log('the chord after', (Date.now() - start) / 1000, 's'); await film(p, 'chord', [150, 900, 1900]);
    await until(p, 'beaver.leak.state.wood === "bell"', 6000); await film(p, 'shot', [80, 350, 800, 1400, 2000, 2700, 3200, 3600, 4100]);
    console.log('loudest with the chord and the shot', await run(p, 'JSON.stringify(window.loud ?? null)'), 'voices', await run(p, 'beaver.leak.sound.voices.size'));
    const last = (await state(p)).on!.stretches[0]!.last!; await put(p, HOLES[last]!.stand, HOLES[last]!.yaw); await wait(500); await k.snap(p, 'my-turn');
    await until(p, 'beaver.me.state === "slung"', 12_000); await film(p, 'fly', [60, 300, 600, 1000, 1700, 2400, 3000, 3300, 3900]);
    await until(p, 'beaver.me.state === "free" && Math.hypot(beaver.me.at.x, beaver.me.at.z) < 9', 5000);
    await until(p, '!beaver.leak.state.on', 60_000); await put(p, [HOLES[last]!.stand[0] - 0.6, HOLES[last]!.stand[1], HOLES[last]!.stand[2] + 2.6], HOLES[last]!.yaw + Math.PI); await run(p, `beaver.eye.yaw = ${HOLES[last]!.yaw + Math.PI - 0.3}; beaver.eye.cut()`); await wait(3500); await k.snap(p, 'waterfall');
    const after = await state(p); assert.equal(after.left!.p, last); assert.equal(after.left!.names.length, 1); assert.equal(after.left!.plonk, true); await cost(p, 'after');
    await put(p, [0, 1.1, 8.6]); await run(p, 'beaver.eye.yaw = Math.PI + 0.35; beaver.eye.cut()'); await wait(1200); await k.snap(p, 'from-the-pond'); void t0;
  };

  const two = async () => {
    const a = k.page, b = await k.join(); await Promise.all([ready(a), ready(b)]);
    await put(a, PLUG.stand); await put(b, [-6, 0, -20]); await wait(900);
    await run(a, 'beaver.link.send({t:"leak",do:"pull"})'); for (const p of [a, b]) await until(p, 'beaver.leak.state.on');
    const start = Date.now(); await until(a, 'beaver.leak.state.on.holes.length === 2');
    const goOn = async (p: Page) => { const free = (await state(p)).on!.holes.filter((h) => !h.k).map((h) => h.p), at = await run<P3>(p, 'beaver.p3(beaver.me.at)'), hole = HOLES[free.sort((x, y) => toPlace(at, HOLES[x]!) - toPlace(at, HOLES[y]!))[0]!]!; await walk(p, hole.stand, 0.9); await press(p); await until(p, 'beaver.leak.state.mine !== null', 5000); return hole.id; };
    const one = await goOn(a); const other = await goOn(b); assert.notEqual(one, other); await wait(700);
    for (const p of [a, b]) { const s = (await state(p)).on!; assert.equal(s.holes.length, 3, 'one more than beavers'); assert.equal(s.holes.filter((h) => h.k === 'sit').length, 2, 'both see both'); }
    console.log('both are sitting after', (Date.now() - start) / 1000, 's'); await k.snap(a, 'a-sits'); await k.snap(b, 'b-sits');
    await run(a, `beaver.look([-9,1.6,-24.5],[-12.4,1.7,-32],4)`); await wait(900); await k.snap(a, 'both');
    await until(a, 'beaver.leak.state.on.stretches[0].done !== undefined', 30_000); await wait(150);
    const last = (await state(a)).on!.stretches[0]!.last!;
    // One of them gets there in time for the first shot, the other one watches.
    await put(b, HOLES[last]!.stand, HOLES[last]!.yaw); await put(a, [HOLES[last]!.stand[0] + 5, 0, HOLES[last]!.stand[2] + 7], 2.6); await run(a, `beaver.look([${HOLES[last]!.stand[0] + 8},2.4,${HOLES[last]!.stand[2] + 11}],[${HOLES[last]!.stand[0]},4,${HOLES[last]!.stand[2]}],7)`);
    await until(b, 'beaver.me.state === "slung"', 9000); await wait(250); await k.snap(a, 'a-watches-b-go'); await wait(500); await k.snap(a, 'a-watches-b-fly'); await k.snap(b, 'b-flies'); await wait(3200); await k.snap(b, 'b-landed');
    assert.ok(await run(a, '[...beaver.others.all.values()].every(o => Math.hypot(o.at.x, o.at.z) < 11)'), 'the other one saw it all the way into the pond');
    // The machine goes down and comes back in the middle of it.
    await k.restart(); for (const p of [a, b]) await until(p, 'beaver.link.state === "live"', 30_000); await wait(1500);
    const back = await state(a); assert.ok(back.on ? back.on.stretches[0]!.last === last : back.left?.p === last, 'and nobody lost the hole by it'); console.log('after a restart:', back.on ? 'still going' : 'the waterfall is there');
    await until(a, '!beaver.leak.state.on', 90_000); const s = [await state(a), await state(b)]; assert.deepEqual(s[0]!.left, s[1]!.left); assert.equal(s[0]!.left!.names.length, 2); console.log('the plank says', s[0]!.left!.names.join(', '));
    await b.context().close();
  };

  /** Beavers without a browser, who run to the nearest loose hole and sit. */
  const many = async () => {
    const p = k.page; await ready(p); await put(p, PLUG.stand);
    const room = await run<string>(p, 'beaver.room'), crew: Awaited<ReturnType<typeof actor>>[] = [];
    for (let i = 0; i < 29; i++) crew.push(await actor(k.url, 'Test ' + String.fromCharCode(65 + (i % 26)) + (i > 25 ? 'b' : ''), room));
    const news = () => crew[0]!.heard.filter((m): m is LeakNews => m.t === 'leak').at(-1), body = crew.map((_, i) => ({ at: [-12 + (i % 10) * 2.4, 0, -14 + Math.floor(i / 10) * 2] as P3, sat: -1, mode: 'run' as const }));
    crew.forEach((c, i) => c.move(-2.6, 0, 12.4, 0, 'stand')); await wait(200);
    // They come in by the quiet stair and run from there, no faster than anybody.
    body.forEach((q, i) => { q.at = [-2.6 + (i % 6) * 0.6, 0, 12.4 + Math.floor(i / 6) * 0.6]; });
    let going = true, n = 0;
    const timer = setInterval(() => {
      const on = news()?.on; n++;
      crew.forEach((c, i) => {
        const q = body[i]!, id = c.welcome.you.id, held = on?.holes.find((h) => h.by === id && h.k === 'sit');
        if (held) { const s = HOLES[held.p]!; q.at = [...s.seat]; if (n % 12 === i % 12) c.move(...s.seat, s.yaw, 'plug' as never); return; }
        let goal: P3 = [-14 + i * 1.6, 0, -24], hole = -1;
        if (on) {
          const done = on.stretches.filter((s) => s.done !== undefined), loose = on.holes.filter((h) => !h.k && !done.some((s) => s.id === HOLES[h.p]!.stretch)).map((h) => HOLES[h.p]!).filter((h) => h.stretch !== 2 && h.stretch !== 3).sort((a, b) => toPlace(q.at, a) - toPlace(q.at, b));
          if (loose.length) { const h = loose[i % Math.min(3, loose.length)]!; goal = h.stand; hole = h.id; } else if (done.length) goal = HOLES[done[i % done.length]!.last!]!.stand; else goal = HOLES[(i * 5) % 16]!.stand;
        }
        const dx = goal[0] - q.at[0], dz = goal[2] - q.at[2], d = Math.hypot(dx, dz), v = Math.min(d, 0.56);
        if (d > 0.7) { q.at = [q.at[0] + (dx / d) * v, goal[1] * (d < 4 ? 1 : 0), q.at[2] + (dz / d) * v]; c.move(...q.at, Math.atan2(dx, dz), 'run'); } else if (hole >= 0 && n % 5 === i % 5) c.say({ t: 'leak', do: 'sit', p: hole }); else if (n % 20 === i % 20) c.move(...q.at, Math.atan2(dx, dz), 'stand');
      });
      if (!going) clearInterval(timer);
    }, 100);
    try {
      await run(p, 'beaver.link.send({t:"leak",do:"pull"})'); await until(p, 'beaver.leak.state.on'); const start = Date.now();
      await run(p, 'beaver.look([-6,6.5,-9],[-13,2.5,-32],600)');
      let top = 0, frames: number[] = [];
      for (let i = 0; i < 9; i++) { await wait(3000); const on = (await state(p)).on; if (!on) break; top = Math.max(top, on.holes.length); if (i === 3 || i === 5) await k.snap(p, `many-${i}`); if (i === 4) { await cost(p, 'with thirty'); frames = await run(p, 'new Promise(ok => { const f = []; let last = 0; const t = (now) => { if (last) f.push(now - last); last = now; f.length < 150 ? requestAnimationFrame(t) : ok(f); }; requestAnimationFrame(t); })'); } console.log(((Date.now() - start) / 1000).toFixed(0), 's', on.holes.length, 'holes', on.beavers, 'beavers', on.stretches.map((s) => `${s.id}:${s.done === undefined ? s.lit : 'done'}`).join(' ')); }
      frames.sort((x, y) => x - y); console.log('frame, middle and slowest twentieth:', frames[75]?.toFixed(1), frames[142]?.toFixed(1), 'ms');
      await run(p, 'beaver.look([0,16,8],[0,6,-34],600)'); await wait(1500); await k.snap(p, 'many-all');
      await until(p, 'beaver.leak.state.on === null || beaver.leak.state.on.stretches.filter(s => s.done !== undefined).length >= 2', 60_000); await wait(800); await k.snap(p, 'many-chords');
      await until(p, '!beaver.leak.state.on', LEAK.end * 600); const s = await state(p); assert.ok(s.left, 'a waterfall is left'); console.log('it took', ((Date.now() - start) / 1000).toFixed(0), 's, at most', top, 'holes,', s.left!.names.length + s.left!.more, 'names');
      const left = HOLES[s.left!.p]!; await run(p, `beaver.look([${left.stand[0] + Math.sin(left.yaw) * 3.4 + Math.cos(left.yaw) * 1.4},${left.stand[1] + 1.8},${left.stand[2] + Math.cos(left.yaw) * 3.4 - Math.sin(left.yaw) * 1.4}],[${left.at[0] + Math.cos(left.yaw) * 0.6},${left.stand[1] + 0.9},${left.at[2] - Math.sin(left.yaw) * 0.6}],20)`); await wait(2500); await k.snap(p, 'many-plank');
      assert.ok(top >= 20 && top <= LEAK.most);
    } finally { going = false; clearInterval(timer); for (const c of crew) c.socket.close(); }
  };

  const flood = async () => {
    const p = k.page; await ready(p); await put(p, PLUG.stand); await run(p, 'beaver.link.send({t:"leak",do:"pull"})'); await until(p, 'beaver.leak.state.on?.holes.length === 2');
    // Somebody sits down, gets up again and goes home. Some do this on purpose.
    const h = HOLES[(await state(p)).on!.holes[0]!.p]!; await put(p, h.stand); await press(p); await until(p, 'beaver.leak.state.mine !== null', 4000).catch(async (e) => { console.log(await run(p, 'JSON.stringify([beaver.leak.state, beaver.me.state, beaver.me.mode, beaver.p3(beaver.me.at), beaver.leak.button(), (() => { const r = document.querySelector("#grip").getBoundingClientRect(), e = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return [r.x, r.y, r.width, r.height, e?.id, e?.className, e?.textContent?.slice(0, 60)]; })()])')); throw e; }); await wait(1200); await press(p); await wait(500); await put(p, [-4, 0, 12]);
    await until(p, '!beaver.leak.state.on', (LEAK.gone + 30) * 600); await wait(6500); assert.ok((await state(p)).wet > 0.8, 'the square is wet');
    await run(p, 'beaver.look([-15.5,1.5,13.5],[-2,0.2,12],4)'); await wait(1200); await k.snap(p, 'flood'); await run(p, 'beaver.stare = null'); await put(p, [-9, 0, 12.5], 1.2); await run(p, 'beaver.eye.yaw = 1.2; beaver.eye.cut()'); await wait(300);
    void walk(p, [2, 0, 14.5], 1, 3000); await wait(900); await k.snap(p, 'wading'); await wait(700); await k.snap(p, 'ducks'); await wait(1600); await press(p); await wait(130); await k.snap(p, 'slap'); await cost(p, 'flooded');
    await run(p, '(() => { const f = beaver.leak.scene.flood, d = f.birds.slice().sort((a, b) => b.z - a.z)[1]; beaver.stare = { shot: () => ({ at: beaver.me.at.clone().set(d.x + 1.5, 1.0, d.z + 2.1), to: beaver.me.at.clone().set(d.x, 0.35, d.z), hold: 60 }), until: beaver.time + 3 }; })()'); await wait(1500); await k.snap(p, 'a-duck');
    await run(p, 'beaver.look([0,22,30],[0,0,-4],4)'); await wait(1200); await k.snap(p, 'flood-above');
  };
  /** All forty places at once, only on this screen, to see where they are. */
  const places = async () => {
    const p = k.page; await ready(p); await put(p, [-2.6, 0, 12.4]);
    await run(p, `beaver.leak.receive(${JSON.stringify({ t: 'leak', flood: 0, rest: 0, left: null, on: { id: 9, t0: 0, why: 'pull', holes: HOLES.map((h) => ({ p: h.id })), stretches: [0, 1, 2, 3, 4].map((id) => ({ id, lit: 5, shots: 0 })), beavers: 30 } })})`);
    for (const [name, from, to] of [['west', [-16, 3, -14], [-13, 2, -33]], ['east', [12, 3, -16], [23, 3, -26]], ['stair', [20, 9, -14], [29, 7, -21]], ['crest', [14, 19, -22], [24, 14.6, -28]], ['far-west', [-24, 3, -6], [-36, 2, -10]], ['legs', [-9.5, 2.6, -8.5], [-3, 1.4, -13.6]], ['square', [2, 5, 20], [2, 5, -20]]] as const) { await run(p, `beaver.look([${from}],[${to}],20)`); await wait(1500); await k.snap(p, name); }
    // And how it looks to sit on one of each kind.
    for (const n of [5, 9, 16, 24, 33]) { await run(p, `(() => { const g = beaver, q = g.leak.scene.shown.get(${n}).p; g.stare = null; g.leak.mine = { p: q, since: g.time, sure: true, from: g.me.at.clone().set(...q.seat) }; g.me.state = 'held'; g.me.mode = 'plug'; const on = g.leak.news.on; for (const h of on.holes) { delete h.k; delete h.by; if (h.p === ${n}) { h.k = 'sit'; h.by = g.myId; } } g.leak.scene.show(g.leak.news, 0); g.eye.cut(); })()`); await wait(1800); await k.snap(p, `sit-${n}`); }
  };
  const all = { alone, two, many, flood, places } as const, only = k.only as keyof typeof all | undefined;
  if (only) await all[only](); else { await alone(); console.log('Name two, many or flood for the other three. Each needs a fresh town.'); }
}
