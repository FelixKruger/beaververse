// Disposable load test. This program creates its own town and takes no destination argument.
import { once } from 'node:events';
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright-core';
import { WebSocket } from 'ws';
import { PROTOCOL } from '../shared/protocol.ts';
import type { Mode, ToRoom, ToYou } from '../shared/protocol.ts';
import { POND } from '../shared/pond.ts';
import { open } from '../server/main.ts';
import { bundle } from './build.ts';
import { wander } from './wander.ts';

const ROOM = 'AMBERS';
const wait = (ms: number) => new Promise<void>(done => setTimeout(done, ms));
type Welcome = Extract<ToYou, { t: 'welcome' }>;

export async function actor(origin: string, name: string, room: string | null = ROOM) {
  const url = new URL(origin);
  if (url.protocol !== 'http:' || url.hostname !== '127.0.0.1' || !url.port || url.username || url.password) throw new Error('Actors only visit loopback test towns.');
  const socket = new WebSocket('ws://' + url.host + '/live');
  const heard: ToYou[] = [];
  let bytes = 0, sent = 0;
  socket.on('message', raw => { bytes += Buffer.byteLength(String(raw)); heard.push(JSON.parse(String(raw))); if (heard.length > 256) heard.shift(); });
  await once(socket, 'open');
  const say = (msg: ToRoom) => { const text = JSON.stringify(msg); sent += Buffer.byteLength(text); socket.send(text); };
  say({ t: 'hello', v: PROTOCOL, name, key: null, coat: { fur: name.length % 8, scarf: '#4d7f57', hat: null }, room });
  const until = Date.now() + 5000;
  let welcome: Welcome | undefined;
  while (!welcome && Date.now() < until) {
    await wait(15);
    welcome = heard.find((m): m is Welcome => m.t === 'welcome');
  }
  if (!welcome) { socket.terminate(); throw new Error('The test actor did not join: ' + JSON.stringify(heard.at(-1))); }
  const move = (x: number, y: number, z: number, yaw = 0, mode: Mode = 'walk', vy = 0, pitch = 0) =>
    say({ t: 'move', at: [x, y, z], yaw, mode, vy, pitch });
  return { socket, welcome, heard, say, move, bytes: () => ({ in: bytes, out: sent }) };
}

async function crowd(total: number): Promise<void> {
  const data = mkdtempSync(join(tmpdir(), 'nearly-crowd-'));
  const photos = resolve('artifacts/crowd'); mkdirSync(photos, { recursive: true });
  await bundle();
  const town = await open({ host: '127.0.0.1', port: 0, dataDir: data, perAddress: 24, publicOrigin: null });
  const players: Awaited<ReturnType<typeof actor>>[] = [];
  let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
  let timer: ReturnType<typeof setInterval> | undefined;
  try {
    browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
    const p = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
    let received = 0, sent = 0;
    p.on('websocket', socket => {
      socket.on('framereceived', f => { received += Buffer.byteLength(f.payload); });
      socket.on('framesent', f => { sent += Buffer.byteLength(f.payload); });
    });
    await p.goto(town.url + '/?meet=' + ROOM);
    await p.waitForFunction('window.beaver?.arrival.ready', undefined, { timeout: 100000 });
    await p.evaluate('beaver.done("jump-key"); beaver.done("tail-key"); beaver.save.done.push("looks");beaver.slipIn(); beaver.look([0,8.5,16.5],[0,1,-0.5],120)');
    for (let i = 0; i < total - 1; i++) players.push(await actor(town.url, 'Test ' + String.fromCharCode(65 + i)));
    players[0]?.move(0, 18, -6.25, 0, 'stand');
    const epoch = Date.now();
    timer = setInterval(() => {
      const t = (Date.now() - epoch) / 1000, tick = Math.round(t * 10);
      players.forEach((b, i) => {
        if (!i && t < 2.4) {
          if (t < 0.42) b.move(0, 18, -6.25, 0, 'stand');
          else { const d = t - 0.42; b.move(0, Math.max(POND.water - 1, 18 - 5.6 * d * d), -6.25 + d * 2, 0, 'flop', -11.2 * d, Math.PI / 2); }
          return;
        }
        const angle = i * 2 * Math.PI / Math.max(1, players.length) + t * 0.19;
        b.move(Math.sin(angle) * 4.3, 1.1, Math.cos(angle) * 8.4, angle + 1.55);
        if ((tick + i * 7) % 61 === 0) b.say({ t: 'meet-wave', to: players[(i + 1) % players.length]!.welcome.you.id });
        if ((tick + i * 13) % 107 === 0) b.say({ t: 'slap', stump: null, x: 0, z: (i % 2 ? 1 : -1) * 2, beat: 0, hold: 0.35, off: 0 });
      });
    }, 100);
    await p.waitForFunction(n => document.querySelector('.people-peg')?.textContent?.endsWith(' ' + n), total);
    await p.waitForFunction('[...beaver.others.all.values()].every(o => Math.abs(o.at.z) < 10 && o.at.y < 3)', undefined, { timeout: 15000 });
    await p.screenshot({ path: join(photos, 'phone-pond.png') });
    const card = p.getByRole('button', { name: '7', exact: true });
    await card.waitFor({ timeout: 5000 });
    await p.screenshot({ path: join(photos, 'phone-card.png') });
    await card.tap({ timeout: 5000 });
    await p.waitForFunction('beaver.meeting.pose(beaver.time, "stand") === "carry"');
    await p.evaluate('beaver.look([-1,2.6,9.8],[-2.6,1,12.4],1.25)');
    await wait(350);
    await p.screenshot({ path: join(photos, 'phone-card-held.png') });
    await p.evaluate('beaver.look([0,8.5,16.5],[0,1,-0.5],120)');
    await wait(350);
    const before = { in: received, out: sent }, botsBefore = players.map(b => b.bytes()), started = performance.now();
    const frames = await p.evaluate(() => new Promise<number[]>(done => {
      const steps: number[] = []; let last = 0;
      const take = (now: number) => {
        if (last) steps.push(now - last);
        last = now;
        if (steps.reduce((a, b) => a + b, 0) < 7000) requestAnimationFrame(take); else done(steps);
      };
      requestAnimationFrame(take);
    }));
    const seconds = (performance.now() - started) / 1000;
    const tags = await p.locator('.tags .tag:not([hidden]) .who:not([hidden])').evaluateAll(nodes => nodes.map(n => {
      const r = n.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom };
    }));
    const overlap = tags.flatMap((a, i) => tags.slice(i + 1).filter(b => a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t)).length;
    const stats = {
      people: total, viewport: '390x844 @2x', frames: frames.length, fps: 1000 * frames.length / frames.reduce((a, b) => a + b, 0),
      p95FrameMs: [...frames].sort((a, b) => a - b)[Math.floor(frames.length * 0.95)],
      browserBytesPerSecond: { in: (received - before.in) / seconds, out: (sent - before.out) / seconds },
      actorBytesPerSecond: players.map((b, i) => ({ in: Math.round((b.bytes().in - botsBefore[i]!.in) / seconds), out: Math.round((b.bytes().out - botsBefore[i]!.out) / seconds) })),
      visibleTags: tags.length, overlappingTags: overlap, flops: players[0]?.heard.filter(m => m.t === 'flops' && m.flop).length ?? 0,
    };
    clearInterval(timer); timer = undefined;
    await p.locator('.people-peg').tap();
    await p.screenshot({ path: join(photos, 'phone-people.png') });
    players.at(-1)?.socket.close();
    if (players.length) await p.waitForFunction(n => document.querySelector('.people-peg')?.textContent?.endsWith(' ' + n), total - 1);
    console.log(JSON.stringify(stats, null, 2));
    console.log(photos);
  } finally {
    if (timer) clearInterval(timer);
    for (const p of players) p.socket.close();
    await browser?.close();
    await town.close();
    rmSync(data, { recursive: true, force: true });
  }
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(import.meta.filename)) {
  const arg = process.argv[2] ?? '24';
  if (process.argv.length > 3 || !/^(?:[2-9]|1\d|2[0-4]|--wander)$/.test(arg)) throw new Error('Use a count from 2 to 24, or --wander.');
  if (arg === '--wander') console.log(JSON.stringify(wander(), null, 2));
  else await crowd(Number(arg));
}
