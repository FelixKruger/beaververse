// What still freezes the game? Seven films of real play, frame by frame, and what stood behind every long one.
//   node tools/freezes.ts [name]     all of them on a phone tier with the processor slowed four times
//   --film=ride,growing,homes,leak,far,nest,makers   only these. --times=3 repeats each one and keeps every run.
//   --high       the wide screen instead, slowed by --rate (1 unless you say so)
//   --why        a second kind of run: samples the processor and names the functions. Slower, so never quote its numbers.
//   --quiet=45   wait until the machine is less busy than this, and film again what was filmed on a busier one. Other work makes freezes of its own.
//   --dist=path  measure another build. --built keeps the one in dist/.
// Muted, headless, with a server and a memory of its own. The numbers land in artifacts/freezes/.
// Only the page's own thread is slowed. Workers and the graphics driver run at the speed of this machine.
import { chromium } from 'playwright-core';
import type { CDPSession, Page } from 'playwright-core';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { constants, cpus, setPriority, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { bundle } from './build.ts';
import { open } from '../server/main.ts';
import { LOTS } from '../shared/far-places.ts';
import { hillAt } from '../shared/hill.ts';
import { starter } from '../shared/home-starters.ts';
import type { Lodge } from '../shared/home-starters.ts';
import { HOLES, PLUG } from '../shared/leak.ts';
import { SPOTS, onRoad } from '../shared/plan.ts';
import type { P3 } from '../shared/plan.ts';

const root = resolve(import.meta.dirname, '..'), flags = process.argv.slice(2), flag = (name: string) => flags.find((f) => f.startsWith(`--${name}=`))?.slice(name.length + 3);
const label = flags.find((f) => !f.startsWith('--')) ?? 'now', high = flags.includes('--high'), why = flags.includes('--why'), rate = Number(flag('rate') ?? (high ? 1 : 4)), times = Number(flag('times') ?? 1), quiet = Number(flag('quiet') ?? 101);
const FILMS = ['ride', 'growing', 'homes', 'leak', 'far', 'nest', 'makers'] as const;
type Film = (typeof FILMS)[number];
const wanted = (flag('film')?.split(',') ?? FILMS) as Film[];
/** A gap is a whole number of screen refreshes, so 50 ms is three of them and a hair. */
export const LONG = 50.5;
const out = join(root, 'artifacts/freezes'), dist = flag('dist') ? resolve(flag('dist')!) : join(root, 'dist');
mkdirSync(out, { recursive: true });
if (!flag('dist') && !flags.includes('--built')) await bundle({ plain: why });

interface Mark { name: string; at: number; ms: number }
interface Frame { at: number; gap: number }
interface Long extends Frame { marks: Mark[]; scripts: string[]; stack?: string[] }
interface Result { film: Film; run: number; frames: number; seconds: number; over: number; worst: number; load: number; p50: number; p99: number; long: Long[] }

/** Runs in the page before anything else. Every frame's gap, and whatever took more than a moment in between. */
function record(): void {
  const w = window as unknown as { tape: { frames: Frame[]; marks: Mark[] }; beaver?: unknown };
  w.tape = { frames: [], marks: [] };
  const seen = (name: string, at: number, ms: number) => { w.tape.marks.push({ name, at, ms }); };
  const wrap = (owner: object | undefined, key: string, name: (...a: never[]) => string, least = 4) => {
    const target = owner as Record<string, (...a: never[]) => unknown> | undefined, plain = target?.[key];
    if (!target || typeof plain !== 'function') return;
    target[key] = function (this: unknown, ...a: never[]) { const t = performance.now(); try { return plain.apply(this, a); } finally { const ms = performance.now() - t; if (ms >= least) seen(name(...a), t, ms); } };
  };
  // The calls that make a page wait for the graphics driver, or hand it something heavy.
  for (const key of ['getProgramParameter', 'getProgramInfoLog', 'getShaderParameter', 'getActiveUniform', 'linkProgram', 'bufferData', 'bufferSubData', 'texImage2D', 'texSubImage2D', 'texStorage2D', 'generateMipmap', 'readPixels', 'drawElements', 'drawElementsInstanced', 'drawArrays'])
    wrap(WebGL2RenderingContext.prototype, key, () => `gl ${key}`);
  wrap(AudioBuffer.prototype, 'copyToChannel', () => 'fill a sound', 2);
  let game: unknown;
  Object.defineProperty(window, 'beaver', { configurable: true, get: () => game, set(g: Record<string, Record<string, object>>) {
    game = g;
    wrap(g, 'tick', () => 'game tick', 12);
    for (const k of ['town', 'making', 'others', 'folk', 'leak', 'ui', 'ears', 'sailing', 'me', 'plonk', 'feet', 'morning', 'flopJudges', 'light', 'beaver']) for (const m of ['tick', 'update', 'beds', 'data', 'panel', 'setThings', 'receive', 'step', 'listen']) wrap(g[k], m, () => `${k}.${m}`);
    wrap(g.homes?.view, 'rebuild', () => 'homes rebuild'); wrap(g.homes?.view, 'tick', () => 'homes tick');
    wrap(g.stage?.picture, 'render', () => 'picture', 12);
    wrap(g.stage, 'prepare', (thing) => `prepare ${(thing as { name?: string })?.name || '?'}`); wrap(g.stage, 'resize', () => 'resize');
    wrap(g, 'hear', (m) => `hear ${(m as { t: string }).t}`); wrap(g, 'settleIn', () => 'settle in'); wrap(g, 'interests', () => 'interests'); wrap(g, 'refresh', () => 'refresh');
  } });
  new PerformanceObserver((list) => { for (const e of list.getEntries()) if (e.duration >= 4) seen(e.name, e.startTime, e.duration); }).observe({ type: 'measure', buffered: true });
  type Script = { duration: number; startTime: number; invoker: string; sourceFunctionName: string; sourceURL: string };
  if (PerformanceObserver.supportedEntryTypes.includes('long-animation-frame')) new PerformanceObserver((list) => {
    for (const e of list.getEntries() as unknown as (PerformanceEntry & { styleAndLayoutStart: number; scripts: Script[] })[]) {
      const drawn = e.startTime + e.duration - e.styleAndLayoutStart;
      if (e.styleAndLayoutStart && drawn >= 8) seen('style, layout and paint', e.styleAndLayoutStart, drawn);
      for (const s of e.scripts) if (s.duration >= 12) seen(`script ${s.invoker} ${s.sourceFunctionName}`.trim(), s.startTime, s.duration);
    }
  }).observe({ type: 'long-animation-frame', buffered: true });
  let last = 0;
  const frame = (now: number) => { if (last) w.tape.frames.push({ at: last, gap: now - last }); last = now; requestAnimationFrame(frame); };
  requestAnimationFrame(frame);
}

const wait = (ms: number) => new Promise<void>((ok) => setTimeout(ok, ms));
const run = <T>(p: Page, js: string) => p.evaluate(js) as Promise<T>;
const until = (p: Page, js: string, ms = 120_000) => p.waitForFunction(js, undefined, { timeout: ms, polling: 100 });
/** Along a rail at walking pace, whatever the frame rate, so that two builds see the same places at the same time. */
const rail = (p: Page, points: [number, number][], speed = 8) => p.evaluate(async ([points, speed]) => {
  const g = (window as unknown as { beaver: { me: { at: { x: number; z: number }; place(x: number, y: number, z: number, yaw: number): void }; eye: { yaw: number }; town: { walk: { hill?(x: number, z: number): number; ground(x: number, z: number): number } } } }).beaver;
  const way = [[g.me.at.x, g.me.at.z] as [number, number], ...points], long = way.slice(1).map(([x, z], i) => Math.hypot(x - way[i]![0], z - way[i]![1])), all = long.reduce((a, b) => a + b, 0), t0 = performance.now();
  let yaw = g.eye.yaw, last = t0;
  await new Promise<void>((ok) => {
    const step = (now: number) => {
      let left = Math.min(all, (Math.max(0, now - t0) / 1000) * speed), i = 0;
      while (i < long.length - 1 && left > long[i]!) left -= long[i++]!;
      const [a, b] = [way[i]!, way[i + 1]!], k = long[i] ? left / long[i]! : 1, x = a[0] + (b[0] - a[0]) * k, z = a[1] + (b[1] - a[1]) * k, want = Math.atan2(b[0] - a[0], b[1] - a[1]);
      // Turn the way somebody turns, not all at once.
      const off = Math.atan2(Math.sin(want - yaw), Math.cos(want - yaw)); yaw += off * (1 - Math.exp(-3 * Math.min(0.1, (now - last) / 1000))); last = now;
      g.me.place(x, g.town.walk.hill!(x, z), z, yaw); g.eye.yaw = yaw;
      if ((now - t0) / 1000 * speed >= all) ok(); else requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
}, [points, speed] as [[number, number][], number]);
/** On foot, with the stick, collisions, steps and all. */
const walk = (p: Page, at: readonly number[], stop = 1.2, ms = 9000) => run(p, `new Promise(ok => { const g = beaver, i = g.input, t0 = performance.now();
  Object.defineProperty(i, 'axis', { configurable: true, get() { const dx = ${at[0]} - g.me.at.x, dz = ${at.at(-1)} - g.me.at.z; if (Math.hypot(dx, dz) < ${stop} || performance.now() - t0 > ${ms} || !['free', 'swim'].includes(g.me.state)) { queueMicrotask(() => { delete i.axis; ok(); }); return { x: 0, y: 0 }; } const a = Math.atan2(dx, dz) - g.eye.heading; return { x: -Math.sin(a), y: Math.cos(a) }; } }); })`);
/** The town only believes twelve metres a second. */
const put = async (p: Page, at: P3, yaw = Math.PI) => {
  const from = await run<P3>(p, 'beaver.me.at.toArray()'), n = Math.max(1, Math.ceil(Math.hypot(...at.map((v, i) => v - from[i]!)) / 9));
  for (let i = 1; i <= n; i++) { await run(p, `beaver.me.place(${at.map((v, k) => from[k]! + ((v - from[k]!) * i) / n).join()},${yaw})`); await wait(850); }
};
const PLOTS = LOTS.map((lot, i) => ({ owner: `test-${i}`, lot: lot.id, name: `Lodge ${i + 1}`, row: 0, rev: 1, parts: starter((i % 6) as Lodge).flatMap((s) => (s.do === 'place' ? [{ ...s.part, by: `test-${i}` }] : [])) }));

/** Something of somebody's on every place along the road. */
const MADE = readdirSync(join(root, 'world/things')).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(readFileSync(join(root, 'world/things', f), 'utf8')) as { kind: string }).filter((t) => t.kind === 'thing');
const ALONG = SPOTS.filter((q) => onRoad(q.id)).map((q, i) => ({ id: `made-${i}`, spot: q.id, thing: MADE[i % MADE.length], by: `test-${i}`, mark: i, at: 1, rings: [], state: 'shown', maker: `Maker ${i + 1}`, how: 'words' }));

/** Everything a film shows. It returns when it started, so that what came before it does not count. */
const films: Record<Film, (p: Page, wake: () => Promise<void>) => Promise<number>> = {
  async ride(p, wake) {
    await wait(500);
    const from = await run<number>(p, 'performance.now()');
    await wake(); await run(p, 'beaver.press(); beaver.release()');
    await until(p, 'beaver.phase === "town"', 60_000);
    const end = Date.now() + 60_000;
    await wait(5000);
    for (const at of [[-3, 11], [-10, 9], [-13, 2], [-9, 12], [3, 14], [12, 12], [14, 2], [6, 11], [-2, 14], [-2, 24], [-3, 11]]) if (Date.now() < end) await walk(p, at);
    await wait(Math.max(0, end - Date.now()));
    return from;
  },
  async growing(p, wake) {
    const from = await run<number>(p, 'performance.now()');
    await wake(); await run(p, 'beaver.straightIn()');
    await rail(p, [[-2, 8], [-10, 55], [-12, 125], [-8, 206]]);
    // Stay until the last of it has come up, walking about in it.
    for (let i = 0; i < 8 && !(await run<boolean>(p, '!!beaver.town.hill && beaver.town.wilds?.built === true')); i++) await rail(p, [[-12, 125], [-8, 206]]);
    await rail(p, [[-10, 160], [-8, 206]]);
    return from;
  },
  async homes(p, wake) {
    await until(p, 'beaver.town.hill && beaver.leak.state.built'); await wake(); await run(p, 'beaver.straightIn()'); await rail(p, [[-4, 30]], 12); await wait(1500);
    const from = await run<number>(p, 'performance.now()');
    const row = (n: number) => run(p, `beaver.homes.receive(${JSON.stringify({ t: 'home-row', row: 0, rows: 1, lot: LOTS[0]!.id, plots: PLOTS.slice(0, n), yours: null, canEdit: [] })})`);
    await row(6);
    await rail(p, [[-16, 54], [-63, 114], [-88, 110], [-63, 114], [-30, 160]]);
    await row(24);
    await rail(p, [[-54, 226], [-70, 238], [-8, 206], [58, 258], [84, 252], [12, 194], [52, 114], [78, 120]]);
    return from;
  },
  async leak(p, wake) {
    await until(p, 'beaver.town.hill && beaver.leak.state.built'); await wake(); await run(p, 'beaver.straightIn()'); await run(p, 'beaver.save.done.push("jump-key","tail-key","light","log"); beaver.taught = true');
    await put(p, PLUG.stand, PLUG.yaw + Math.PI); await wait(1200);
    const from = await run<number>(p, 'performance.now()');
    await run(p, 'beaver.link.send({t:"leak",do:"pull"})'); await until(p, 'beaver.leak.state.on');
    await until(p, 'beaver.leak.state.wood === "stuck"', 30_000);
    const free = await run<number>(p, 'beaver.leak.state.on.holes.find(h => !h.k).p');
    await walk(p, HOLES[free]!.stand, 0.9, 20_000); await run(p, 'beaver.leak.press()');
    await until(p, 'beaver.leak.state.on === null || beaver.leak.state.on.stretches[0].done !== undefined', 40_000);
    const last = await run<number | null>(p, 'beaver.leak.state.on?.stretches[0]?.last ?? null');
    if (last !== null) { await until(p, 'beaver.leak.state.wood === "bell"', 12_000).catch(() => undefined); await put(p, HOLES[last]!.stand, HOLES[last]!.yaw); await until(p, 'beaver.me.state === "slung"', 15_000).catch(() => undefined); }
    await until(p, '!beaver.leak.state.on', 120_000); await wait(5000);
    return from;
  },
  async far(p, wake) {
    await until(p, 'beaver.town.hill && beaver.leak.state.built'); await wake(); await run(p, 'beaver.straightIn()'); await rail(p, [[-10, 55], [-8, 206]], 11.5); await wait(1000);
    const from = await run<number>(p, 'performance.now()');
    await rail(p, [[-112, 206], [-214, 206], [-240, 258], [-184, 282], [-112, 210], [-8, 206], [99, 217], [150, 192], [176, 248], [232, 238], [150, 230], [40, 215], [-8, 206]], 10);
    // The hill does not wait. Go up to where it is now, and round it.
    const h = hillAt(await run<number>(p, 'beaver.link.now'));
    await rail(p, [[h.x + 34, h.z - 34], [h.x + 30, h.z + 26], [h.x - 28, h.z + 30], [h.x - 6, h.z - 40]], 9);
    return from;
  },
  /** Up the wrong bite, a look over the edge at the whole valley, a paw through it, and back in under a leaf. */
  async nest(p, wake) {
    await until(p, 'beaver.town.hill && beaver.leak.state.built && !!beaver.nest'); await wake(); await run(p, 'beaver.straightIn()'); await run(p, 'beaver.save.done.push("jump-key","tail-key","light","log","looks","saw-myself"); beaver.taught = true'); await wait(1500);
    await run(p, 'beaver.me.place(-1.2, 0.7, 6.4, Math.PI); beaver.eye.yaw = Math.PI; beaver.eye.cut()'); await wait(900);
    const from = await run<number>(p, 'performance.now()');
    await p.keyboard.down('w'); await until(p, '!!beaver.nest.act', 15_000).catch(() => undefined); await p.keyboard.up('w');
    if (!(await run<boolean>(p, '!!beaver.nest.act'))) await run(p, 'beaver.press(); beaver.release()');
    await until(p, 'beaver.nest.act', 5000); await until(p, '!beaver.nest.act', 60_000); await wait(1500);
    await p.keyboard.press('f', { delay: 60 }); await until(p, 'beaver.nest.act?.do === "lean"', 6000); await wait(2500);
    await p.mouse.move(195, 520); await p.mouse.down(); for (const [x, y] of [[120, 430], [260, 400], [140, 360], [280, 470], [180, 420]] as const) await p.mouse.move(x, y, { steps: 40 }); await p.mouse.up(); await wait(2500);
    await run(p, 'Object.assign(beaver.nest.act, { tx: 40, tz: 170, x: 40, z: 170, aimed: false })'); await wait(700);
    await p.keyboard.press('Space', { delay: 60 }); await wait(3000); await p.keyboard.press('Space', { delay: 60 });
    await until(p, '!beaver.me.inAir && !beaver.me.leaf', 90_000); await wait(4000);
    return from;
  },
  /** Everybody's work along the road from the south gate: it arrives all at once, we walk past it, and jump from one to the next. */
  async makers(p, wake) {
    await until(p, 'beaver.town.hill && beaver.leak.state.built'); await wake(); await run(p, 'beaver.straightIn()'); await run(p, 'beaver.save.done.push("jump-key","tail-key","light","log","looks"); beaver.taught = true'); await rail(p, [[-4, 30]], 12); await wait(1500);
    const from = await run<number>(p, 'performance.now()');
    for (const thing of ALONG) await run(p, `beaver.hear(${JSON.stringify({ t: 'thing', thing })})`);
    await rail(p, [[-10, 55], [-12, 90], [-12, 125], [-9, 165], [-12, 125], [-10, 55], [-4, 30]], 6);
    for (const i of [0, 9, 20]) { await run(p, `beaver.makers.visit('made-${i}')`); await wait(6000); }
    return from;
  },
};

/** Which functions the time between two frames went into: down the heaviest branch, for as long as one branch holds most of it. */
function sampler(cdp: CDPSession, page: Page) {
  return {
    async start() { await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 500 }); await cdp.send('Profiler.start'); },
    async stop() {
      // A little dance both clocks can see, to lay one on top of the other.
      const mark = await page.evaluate(() => { const freezesClock = () => { const t = performance.now(); while (performance.now() - t < 40); return t; }; return freezesClock(); });
      const { profile } = await cdp.send('Profiler.stop');
      const nodes = new Map(profile.nodes.map((n) => [n.id, n])), parent = new Map<number, number>();
      for (const n of profile.nodes) for (const c of n.children ?? []) parent.set(c, n.id);
      let t = profile.startTime; const at = (profile.timeDeltas ?? []).map((d) => (t += d) / 1000), ids = profile.samples ?? [];
      const first = ids.findIndex((id) => nodes.get(id)!.callFrame.functionName === 'freezesClock'), shift = mark - at[first]!;
      return (from: number, to: number): string[] => {
        const total = new Map<number, number>(); let all = 0;
        for (let i = 1; i < ids.length; i++) { const when = at[i]! + shift; if (when < from || when > to) continue; const ms = at[i]! - at[i - 1]!; if (nodes.get(ids[i]!)!.callFrame.functionName === '(idle)') continue; all += ms; for (let id: number | undefined = ids[i]!; id !== undefined; id = parent.get(id)) total.set(id, (total.get(id) ?? 0) + ms); }
        const name = (id: number) => { const f = nodes.get(id)!.callFrame; return `${f.functionName || '(anon)'}:${f.lineNumber + 1}`; }, lines: string[] = [];
        const down = (id: number, trail: string, deep: number) => {
          const kids = [...(nodes.get(id)!.children ?? [])].filter((c) => (total.get(c) ?? 0) > Math.max(4, all * 0.1)).sort((a, b) => total.get(b)! - total.get(a)!), mine = total.get(id) ?? 0, own = mine - (nodes.get(id)!.children ?? []).reduce((s, c) => s + (total.get(c) ?? 0), 0);
          if (!kids.length || own > mine * 0.5 || deep > 24) { lines.push(`${Math.round(mine)} ms ${trail}`); return; }
          for (const c of kids) down(c, `${trail} > ${name(c)}`, deep + 1);
        };
        down(profile.nodes[0]!.id, '', 0);
        return [`busy ${Math.round(all)} of ${Math.round(to - from)} ms`, ...lines.slice(0, 6)];
      };
    },
  };
}

/** How busy the whole machine has been since the last time somebody asked, in hundredths. A busy one makes freezes of its own. */
let clocks = cpus();
function load(): number {
  const now = cpus(), sum = (list: typeof now, of: (t: (typeof now)[number]['times']) => number) => list.reduce((n, c) => n + of(c.times), 0), all = (t: (typeof now)[number]['times']) => t.user + t.nice + t.sys + t.idle + t.irq;
  const idle = sum(now, (t) => t.idle) - sum(clocks, (t) => t.idle), total = sum(now, all) - sum(clocks, all);
  clocks = now;
  return Math.round(100 * (1 - idle / Math.max(1, total)));
}

const results: Result[] = [];
for (let turn = 0; turn < times; turn++) for (const film of wanted) for (let tries = 0; tries < 6; tries++) {
  if (quiet < 100) { load(); for (let i = 0; i < 120; i++) { await wait(5000); if (load() < quiet) break; } }
  let busy = 0;
  const data = mkdtempSync(join(tmpdir(), 'nearly-freezes-')), server = await open({ host: '127.0.0.1', port: 0, dataDir: data, publicOrigin: null, dist });
  const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=user-gesture-required'] });
  try {
    // Only our own browser: other work on this machine should not count as a freeze.
    const own = await browser.newBrowserCDPSession(), hurry = async () => { for (const { id } of (await own.send('SystemInfo.getProcessInfo')).processInfo) try { setPriority(id, constants.priority.PRIORITY_HIGH); } catch { /* it has gone already */ } };
    const context = await browser.newContext(high ? { viewport: { width: 1920, height: 1080 } } : { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
    const page = await context.newPage(), cdp = await context.newCDPSession(page), errors: string[] = [];
    page.on('pageerror', (e) => { errors.push(e.message); console.log('page error', e.message); });
    await cdp.send('Emulation.setCPUThrottlingRate', { rate });
    await page.addInitScript(record);
    const sample = why ? sampler(cdp, page) : null;
    if (film === 'ride') await sample?.start();
    await page.goto(`${server.url}/?q=${high ? 'high' : 'low'}`); await hurry();
    await until(page, 'window.beaver?.arrival.ready');
    const ready = await run<number>(page, 'performance.now()');
    if (film !== 'ride') await sample?.start();
    const wake = async () => { await cdp.send('Runtime.evaluate', { expression: 'beaver.ears.wake()', userGesture: true }); };
    load();
    const from = await films[film](page, wake); busy = load(); const to = await run<number>(page, 'performance.now()'), stack = await sample?.stop();
    const tape = await run<{ frames: Frame[]; marks: Mark[] }>(page, 'window.tape');
    if (busy > quiet && tries < 5) { console.log(`${film}: the machine was ${busy}% busy, once more`); continue; }
    const add = (name: Film | 'gate', a: number, b: number) => {
      const frames = tape.frames.filter((f) => f.at >= a && f.at + f.gap <= b), gaps = frames.map((f) => f.gap).sort((x, y) => x - y), pick = (q: number) => gaps[Math.min(gaps.length - 1, Math.floor(gaps.length * q))] ?? 0;
      const long: Long[] = [...frames].sort((x, y) => y.gap - x.gap).slice(0, 12).filter((f) => f.gap > 34).map((f) => {
        const near = tape.marks.filter((m) => m.at < f.at + f.gap && m.at + m.ms > f.at).sort((x, y) => y.ms - x.ms);
        return { ...f, marks: near.filter((m) => !m.name.startsWith('script ')).slice(0, 9), scripts: near.filter((m) => m.name.startsWith('script ')).map((m) => `${m.name.slice(7)} ${Math.round(m.ms)} ms`), ...(stack ? { stack: stack(f.at, f.at + f.gap) } : {}) };
      });
      const r = { film: name as Film, run: turn, frames: frames.length, seconds: (b - a) / 1000, over: gaps.filter((g) => g > LONG).length, worst: gaps.at(-1) ?? 0, load: busy, p50: pick(0.5), p99: pick(0.99), long };
      results.push(r);
      console.log(`\n${name}${times > 1 ? ` #${turn + 1}` : ''}: ${r.frames} frames in ${r.seconds.toFixed(0)} s, ${r.over} over 50 ms, longest ${r.worst.toFixed(0)}, middle ${r.p50.toFixed(1)}, slowest hundredth ${r.p99.toFixed(0)}. The machine was ${busy}% busy.`);
      for (const f of long.slice(0, why ? 8 : 5)) { console.log(`  ${f.gap.toFixed(0).padStart(4)} ms at ${((f.at - a) / 1000).toFixed(1)} s  ${f.marks.map((m) => `${m.name} ${Math.round(m.ms)}`).join(', ') || f.scripts.join(', ') || 'nothing of ours: the browser, the driver or the machine'}`); for (const s of f.stack ?? []) console.log(`         ${s}`); }
    };
    if (film === 'ride') add('gate', await run<number>(page, "performance.getEntriesByName('first-paint')[0]?.startTime ?? 0"), ready);
    add(film, from, to);
    if (errors.length) throw new Error(errors.join('\n'));
  } finally { await browser.close(); await server.close(); try { rmSync(data, { recursive: true, force: true }); } catch { /* the database is still closing */ } }
  writeFileSync(join(out, `${label}-${high ? 'high' : 'low'}${why ? '-why' : ''}.json`), JSON.stringify(results, null, 1));
  break;
}
console.log(`\n${label}, ${high ? 'high' : 'low'}, processor slowed ${rate} times\n| film | frames over 50 ms | longest, ms | machine busy, % |\n|---|---|---|---|`);
for (const film of ['gate', ...FILMS]) { const r = results.filter((q) => q.film === film); if (r.length) console.log(`| ${film} | ${r.map((q) => q.over).join(' / ')} | ${r.map((q) => q.worst.toFixed(0)).join(' / ')} | ${r.map((q) => q.load).join(' / ')} |`); }
