// The town's server: hands out the game, keeps the rooms, remembers what people make, and opens the door for their agents.
import { createServer } from 'node:http';
import type { IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { Duplex } from 'node:stream';
import { WebSocket, WebSocketServer } from 'ws';
import type { ToYou } from '../shared/protocol.ts';
import { Allowance, RULES, Room, ledgerOf } from '../shared/room.ts';
import { Agents, CODE_LETTERS, newCode } from './agents.ts';
import { fileServer } from './files.ts';
import { sqliteStore } from './store.ts';

const root = resolve(import.meta.dirname, '..');
const HEAVIEST = 450_000, TOWN = 'town';
/** A new copy of the town opens when every copy has this many people. */
const COMFORTABLE = 16;

export interface Settings {
  port: number; host: string; dataDir: string;
  /** The address people use, for example https://nearly.example. Without it, whatever address the browser used. */
  publicOrigin: string | null;
  dist?: string;
  /** A town file to start from when there is no database yet. */
  seed?: string;
  perAddress?: number;
  waitMs?: number; spaceMs?: number;
}
export interface Running { port: number; url: string; close(): Promise<void> }

interface Line { id: string; socket: WebSocket; address: string; origin: string; room: Room | null; alive: boolean; allow: Allowance; hellos: Allowance; said: boolean }

/** Who is calling. Behind a proxy on this same machine, whoever the proxy says; an IPv6 home counts as one address. */
export function addressOf(req: IncomingMessage): string {
  const direct = req.socket.remoteAddress ?? 'unknown', local = /^(::1|127\.|::ffff:127\.)/.test(direct), passed = String(req.headers['x-forwarded-for'] ?? '').split(',').at(-1)!.trim();
  const address = (local && passed ? passed : direct).replace(/^::ffff:/, '');
  return address.includes(':') ? address.split(':').slice(0, 4).join(':') : address;
}

export async function open(settings: Settings): Promise<Running> {
  const { port, host, dataDir, publicOrigin, perAddress = 24 } = settings, now = Date.now;
  const seedFile = settings.seed ?? join(root, 'world/town.json');
  const store = sqliteStore(join(dataDir, 'town.db'), existsSync(seedFile) ? JSON.parse(readFileSync(seedFile, 'utf8')) : undefined);
  const ledger = ledgerOf(store, now()), files = fileServer(settings.dist ?? join(root, 'dist')), started = now();
  const lines = new Map<string, Line>(), rooms = new Map<string, Room>(), knocks = new Map<string, Allowance>();
  const agents = new Agents({ ledger, now, origin: (client) => lines.get(client)?.origin ?? '', ...(settings.waitMs ? { waitMs: settings.waitMs } : {}), ...(settings.spaceMs ? { spaceMs: settings.spaceMs } : {}) });
  let nextLine = 0, closing = false;

  // The same message usually goes to everyone in a room, so it is only written out once.
  const written = new WeakMap<ToYou, string>();
  function send(to: string, message: ToYou): void {
    const socket = lines.get(to)?.socket;
    if (!socket || socket.readyState !== WebSocket.OPEN) return;
    // A slow reader misses steps, not events. One that has stopped reading is let go.
    if (message.t === 'moves' && socket.bufferedAmount > 64_000) return;
    if (socket.bufferedAmount > 4_000_000) { socket.terminate(); return; }
    let text = written.get(message);
    if (!text) written.set(message, (text = JSON.stringify(message)));
    socket.send(text);
  }

  function room(id: string, friends: boolean): Room {
    let r = rooms.get(id);
    if (!r) rooms.set(id, (r = new Room({ id, friends, store, now, send, door: agents })));
    return r;
  }
  room(TOWN, false);
  /** `asked` is a friends code, 'new' for a fresh one, or null for the town. Null back means it is not a code at all. */
  function seat(asked: unknown): Room | null {
    if (asked === 'new') return room(newCode(), true);
    const code = typeof asked === 'string' ? asked.toUpperCase().replace(/[\s-]/g, '') : '';
    if (code.length === 6 && [...code].every((c) => CODE_LETTERS.includes(c))) return room(code, true);
    if (asked !== null && asked !== undefined && !/^town(-\d+)?$/.test(String(asked))) return null;
    // A link to one copy of the town leads to that copy, so the two of you really meet.
    const named = typeof asked === 'string' ? rooms.get(asked) : undefined;
    if (named && named.people.size < RULES.people) return named;
    const copies = [...rooms.values()].filter((r) => !r.friends);
    // The busiest copy that is still comfortable, so nobody stands in an empty town beside a full one.
    const best = copies.filter((r) => r.people.size < COMFORTABLE).sort((a, b) => b.people.size - a.people.size)[0];
    if (best) return best;
    let n = 2;
    while (rooms.has(`${TOWN}-${n}`)) n++;
    return room(`${TOWN}-${n}`, false);
  }
  const depart = (line: Line) => {
    const r = line.room;
    line.room = null;
    r?.leave(line.id);
    if (r && r.id !== TOWN && !r.people.size && ![...lines.values()].some((l) => l.room === r)) { r.close(); rooms.delete(r.id); }
  };

  const originOf = (req: IncomingMessage): string => publicOrigin ?? `${String(req.headers['x-forwarded-proto'] ?? 'http').split(',')[0]}://${req.headers.host ?? `${host}:${port}`}`;
  /** Browsers say which page is calling. Only our own pages may. Programs that are not browsers say nothing. */
  function mayCall(req: IncomingMessage): boolean {
    const { origin, host: name } = req.headers;
    if (origin === undefined) return true;
    if (publicOrigin && origin === publicOrigin) return true;
    try { return new URL(origin).host === name; } catch { return false; }
  }

  const http = createServer({ requestTimeout: 20_000, headersTimeout: 10_000, keepAliveTimeout: 8_000 }, (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Content-Security-Policy', "object-src 'none'; base-uri 'self'; frame-ancestors 'self'");
    const url = URL.canParse(req.url ?? '/', 'http://town') ? new URL(req.url ?? '/', 'http://town') : null, path = url?.pathname ?? '';
    const answer = (status: number, body: unknown) => { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(`${JSON.stringify(body)}\n`); };
    const failed = (error: unknown) => { console.error(error); if (!res.headersSent) answer(500, { why: 'Something broke on our side.' }); else res.end(); };
    if (!url) { answer(400, { why: 'That address makes no sense.' }); return; }
    if (path === '/a' || path.startsWith('/a/') || path === '/mcp') {
      if (!mayCall(req)) { answer(403, { why: 'Web pages may not use this door. Agents may.' }); return; }
      agents.http(req, res, url, addressOf(req), originOf(req)).catch(failed);
      return;
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, { Allow: 'GET, HEAD' }); res.end(); return; }
    if (path === '/health') { answer(200, { ok: !closing, people: [...rooms.values()].reduce((n, r) => n + r.people.size, 0), rooms: rooms.size, ring: ledger.world.ring, logs: ledger.world.rim.length, upSeconds: Math.round((now() - started) / 1000) }); return; }
    const isle = /^\/world\/isles\/([a-z0-9]{4,24})\.json$/.exec(path)?.[1], found = isle ? ledger.isle(isle) : null;
    if (found) { answer(200, found); return; }
    files(req, res, path).catch(failed);
  });

  http.maxConnections = 4000;
  const sockets = new WebSocketServer({ noServer: true, maxPayload: HEAVIEST, perMessageDeflate: { threshold: 2048, serverNoContextTakeover: true, clientNoContextTakeover: true, concurrencyLimit: 4 } });
  const turnAway = (socket: Duplex, status: string) => { socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`); };
  http.on('upgrade', (req, socket, head) => {
    socket.on('error', () => socket.destroy());
    const address = addressOf(req);
    let knock = knocks.get(address);
    if (!knock) knocks.set(address, (knock = new Allowance(40, 1)));
    if (closing || (req.url ?? '').split('?')[0] !== '/live') return turnAway(socket, '404 Not Found');
    if (!mayCall(req)) return turnAway(socket, '403 Forbidden');
    if (!knock.take(now()) || [...lines.values()].filter((l) => l.address === address).length >= perAddress) return turnAway(socket, '429 Too Many Requests');
    sockets.handleUpgrade(req, socket, head, (ws) => welcome(ws, address, originOf(req)));
  });

  function welcome(socket: WebSocket, address: string, origin: string): void {
    const line: Line = { id: `c${++nextLine}`, socket, address, origin, room: null, alive: true, allow: new Allowance(200, 80), hellos: new Allowance(5, 0.2), said: false };
    lines.set(line.id, line);
    const late = setTimeout(() => { if (!line.said) socket.close(4000, 'No hello'); }, 10_000);
    socket.on('pong', () => { line.alive = true; });
    socket.on('error', () => socket.terminate());
    socket.on('close', () => { clearTimeout(late); depart(line); lines.delete(line.id); });
    socket.on('message', (data, binary) => {
      line.alive = true;
      if (closing || !line.allow.take(now())) return;
      const text = binary ? '' : String(data);
      let message: unknown = null;
      try { message = JSON.parse(text); } catch { /* answered below, like anything else that makes no sense */ }
      try { hear(line, message, text.length); } catch (error) { console.error(error); }
    });
  }
  function hear(line: Line, message: unknown, size: number): void {
    const m = message as { t?: unknown; room?: unknown } | null, t = m && typeof m === 'object' ? m.t : null;
    if (size > 20_000 && t !== 'isle-save' && t !== 'isle-act') { send(line.id, { t: 'no', what: typeof t === 'string' ? t.slice(0, 20) : 'message', why: 'That is too big to carry.' }); return; }
    if (t !== 'hello') {
      // Once somebody has come in elsewhere with the same key, this line has nobody on it.
      if (line.room?.people.has(line.id)) line.room.handle(line.id, message);
      else if (!line.said) send(line.id, { t: 'no', what: 'hello', why: 'Say hello first.' });
      return;
    }
    line.said = true;
    if (!line.hellos.take(now())) { send(line.id, { t: 'no', what: 'hello', why: 'That was a little quick. Give it a moment and try again.' }); return; }
    depart(line);
    const r = seat(m!.room);
    if (!r) { send(line.id, { t: 'no', what: 'hello', why: 'A friend’s room has a code of six letters. That was not one.' }); return; }
    line.room = r;
    if (!r.join(line.id, message)) depart(line);
  }

  const ticking = setInterval(() => { for (const r of rooms.values()) r.tick(); }, 40);
  const caring = setInterval(() => agents.tick(), 500);
  const beating = setInterval(() => {
    for (const line of lines.values()) { if (!line.alive) { line.socket.terminate(); continue; } line.alive = false; line.socket.ping(); }
    if (knocks.size > 5000) knocks.clear();
  }, 20_000);

  await new Promise<void>((ok, no) => { http.once('error', no); http.listen(port, host, () => { http.off('error', no); ok(); }); });
  const at = (http.address() as AddressInfo).port;

  return {
    port: at, url: `http://${host.includes(':') ? `[${host}]` : host}:${at}`,
    async close() {
      if (closing) return;
      closing = true;
      clearInterval(ticking); clearInterval(caring); clearInterval(beating);
      agents.close();
      for (const line of lines.values()) { depart(line); line.socket.close(1001, 'The town is restarting'); }
      for (const r of [...rooms.values()]) r.close();
      ledger.close(now());
      store.close();
      setTimeout(() => { for (const line of lines.values()) line.socket.terminate(); }, 500).unref();
      await new Promise<void>((ok) => { http.close(() => ok()); http.closeIdleConnections(); setTimeout(() => http.closeAllConnections(), 700).unref(); });
    },
  };
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(import.meta.filename)) {
  const { PORT = '4173', HOST = '127.0.0.1', DATA_DIR = join(root, 'data'), PUBLIC_ORIGIN } = process.env;
  const running = await open({ port: Number(PORT), host: HOST, dataDir: resolve(DATA_DIR), publicOrigin: PUBLIC_ORIGIN ? new URL(PUBLIC_ORIGIN).origin : null });
  console.log(`Nearly is open at ${running.url}`);
  const stop = () => { running.close().then(() => process.exit(0), (error: unknown) => { console.error(error); process.exit(1); }); };
  process.on('SIGINT', stop); process.on('SIGTERM', stop);
}
