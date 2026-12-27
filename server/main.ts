// The town's server: hands out the game, keeps the rooms, remembers what people make, and opens the door for their agents.
import { createServer } from 'node:http';
import type { IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { Duplex } from 'node:stream';
import { Readable } from 'node:stream';
import { oauthPath } from './oauth.ts';
import { WebSocket, WebSocketServer } from 'ws';
import { liveTown, HEAVIEST, SECURITY, mayCall as originAllowed, addressGroup } from './live.ts';
import { townText } from './town.ts';
import { fileServer } from './files.ts';
import { sqliteStore } from './store.ts';
import { questFiles } from './quest-files.ts';
import { openBook } from '../shared/quest-room.ts';
import { Desk, deskPath } from './desk.ts';
import type { ArchitectSettings } from './architect.ts';
import { respectsPrivacy } from '../shared/pulse.ts';

const root = resolve(import.meta.dirname, '..');
export interface Settings {
  talk?: import('./talk.ts').TalkSettings;
  architect?: ArchitectSettings;
  readBeaverReports?: import('./beaver-reviews.ts').ReadBeaverReports;
  ownerKey?: string;
  port: number; host: string; dataDir: string;
  /** The address people use, for example https://nearly.example. Without it, whatever address the browser used. */
  publicOrigin: string | null;
  dist?: string;
  /** A town file to start from when there is no database yet. */
  seed?: string;
  perAddress?: number;
  allowedOrigins?: string[];
  waitMs?: number; spaceMs?: number;
}
export interface Running { port: number; url: string; close(): Promise<void> }

/** Who is calling. Behind a proxy on this same machine, whoever the proxy says; an IPv6 home counts as one address. */
export function addressOf(req: IncomingMessage): string {
  const direct = req.socket.remoteAddress ?? 'unknown', local = /^(::1|127\.|::ffff:127\.)/.test(direct), passed = String(req.headers['x-forwarded-for'] ?? '').split(',').at(-1)!.trim();
  const address = (local && passed ? passed : direct).replace(/^::ffff:/, '');
  return addressGroup(address);
}

export async function open(settings: Settings): Promise<Running> {
  const { port, host, dataDir, publicOrigin, perAddress = 40 } = settings, now = Date.now;
  const seedFile = settings.seed ?? join(root, 'world/town.json');
  const store = sqliteStore(join(dataDir, 'town.db'), existsSync(seedFile) ? JSON.parse(readFileSync(seedFile, 'utf8')) : undefined);
  for (const why of openBook(questFiles())) console.error(`A quest was left out: ${why}`);
  const live = liveTown(store, {
    ...settings,
    talk: settings.talk ?? { provider: process.env.FOLK_BRAIN === 'openai' ? 'openai' : 'none', url: process.env.FOLK_MODEL_URL, model: process.env.FOLK_MODEL, key: process.env.FOLK_MODEL_KEY, daily: Number(process.env.FOLK_DAILY ?? 100) },
    architect: { charter: readFileSync(join(root, 'world/charter.md'), 'utf8'), ...(settings.architect ?? {
      provider: process.env.ARCHITECT_BRAIN === 'openai' ? 'openai' : 'none', url: process.env.ARCHITECT_MODEL_URL, model: process.env.ARCHITECT_MODEL, key: process.env.ARCHITECT_MODEL_KEY, daily: Number(process.env.ARCHITECT_DAILY ?? 30),
    }) },
  }), { ledger, agents, lines } = live;
  const desk = new Desk(live, store, settings.ownerKey ?? process.env.OWNER_KEY);
  const files = fileServer(settings.dist ?? join(root, 'dist'));
  let closing = false, exported = '', exportAt = 0;
  live.oauth.erased=owner=>{live.beaverReviews.forget(owner);exported='';exportAt=0;};
  const originOf = (req: IncomingMessage): string => publicOrigin ?? `${String(req.headers['x-forwarded-proto'] ?? 'http').split(',')[0]}://${req.headers.host ?? `${host}:${port}`}`;
  /** A town on your own computer answers to your own computer only. Otherwise a web page could give itself this address and walk in. */
  const knownHost = (req: IncomingMessage): boolean => {
    const name = String(req.headers.host ?? '');
    if (!/^[\w.:[\]-]{1,255}$/.test(name) || !URL.canParse(`http://${name}`)) return false;
    return !!publicOrigin || !['127.0.0.1', 'localhost', '::1'].includes(host) || !!req.headers['x-forwarded-for'] || ['127.0.0.1', 'localhost', '[::1]'].includes(new URL(`http://${name}`).hostname);
  };
  /** Browsers say which page is calling. Only our own pages may. Programs that are not browsers say nothing. */
  function mayCall(req: IncomingMessage): boolean {
    return originAllowed(req.headers.origin, `http://${req.headers.host}`, [...(settings.allowedOrigins ?? []), ...(publicOrigin ? [publicOrigin] : [])]);
  }

  const http = createServer({ requestTimeout: 20_000, headersTimeout: 10_000, keepAliveTimeout: 8_000 }, (req, res) => {
    for (const [key, value] of Object.entries(SECURITY)) res.setHeader(key, value);
    const url = URL.canParse(req.url ?? '/', 'http://town') ? new URL(req.url ?? '/', 'http://town') : null, path = url?.pathname ?? '';
    const answer = (status: number, body: unknown) => { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(`${JSON.stringify(body)}\n`); };
    const failed = (error: unknown) => { console.error(error); if (!res.headersSent) answer(500, { why: 'Something broke on our side.' }); else res.end(); };
    if (!url) { answer(400, { why: 'That address makes no sense.' }); return; }
    if (!['GET', 'HEAD', 'POST', 'DELETE', 'OPTIONS'].includes(req.method ?? '')) { answer(405, { why: 'This town does not do that.' }); return; }
    if (!knownHost(req)) { answer(421, { why: 'This town answers to another name.' }); return; }
    if (oauthPath(path) || deskPath(path)) {
      const init: RequestInit & {duplex?: string} = { method:req.method, headers:Object.entries(req.headers).flatMap(([k,v]) => typeof v === 'string' ? [[k,v]] : []), ...(req.method === 'GET' || req.method === 'HEAD' ? {} : { body:Readable.toWeb(req) as ReadableStream<Uint8Array>, duplex:'half' }) };
      let request: Request;
      try { request = new Request(originOf(req)+(req.url ?? '/'),init); } catch { answer(400, { why: 'That address makes no sense.' }); return; }
      const work = deskPath(path) ? desk.handle(request, addressOf(req)) : live.oauth.handle(request, addressOf(req));
      void work.then(async out => { res.writeHead(out.status,Object.fromEntries(out.headers)); if(out.body) for await(const chunk of out.body) res.write(chunk); res.end(); }).catch(() => { if(!res.headersSent) answer(500,{why:'The town could not answer.'}); else res.end(); });
      return;
    }
    if (path === '/a' || path.startsWith('/a/') || path === '/mcp' || path === '/mcp/invite') {
      if (!mayCall(req)) { answer(403, { why: 'Web pages may not use this door. Agents may.' }); return; }
      agents.http(req, res, url, addressOf(req), originOf(req)).catch(failed);
      return;
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, { Allow: 'GET, HEAD' }); res.end(); return; }
    if (path === '/health') { answer(200, { ...live.health(), ok: !closing }); return; }
    if (path === '/town.json') { if (now() >= exportAt) { exported = townText(ledger.world, now()); exportAt = now() + 60_000; } res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=60' }); res.end(req.method === 'HEAD' ? undefined : exported); return; }
    if (path.startsWith('/world/isles/')) { if (!mayCall(req)) { answer(403, { why: 'That page may not read islands.' }); return; } if (req.headers.origin) res.setHeader('Access-Control-Allow-Origin', req.headers.origin); res.setHeader('Vary', 'Origin'); }
    const isle = /^\/world\/isles\/([a-z0-9]{4,24})\.json$/.exec(path)?.[1], found = isle ? ledger.isle(isle) : null;
    if (found) { answer(200, found); return; }
    files(req, res, path === '/desk' || path === '/desk/' ? '/desk.html' : path === '/bring' || path === '/bring/' ? '/bring.html' : path).catch(failed);
  });

  http.maxConnections = 4000;
  const sockets = new WebSocketServer({ noServer: true, maxPayload: HEAVIEST, perMessageDeflate: { threshold: 2048, serverNoContextTakeover: true, clientNoContextTakeover: true, concurrencyLimit: 4 } });
  const turnAway = (socket: Duplex, status: string) => { socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`); };
  http.on('upgrade', (req, socket, head) => {
    socket.on('error', () => socket.destroy());
    const address = addressOf(req);
    if (closing || (req.url ?? '').split('?')[0] !== '/live') return turnAway(socket, '404 Not Found');
    if (!knownHost(req) || !mayCall(req)) return turnAway(socket, '403 Forbidden');
    if (!live.admit(address, perAddress)) return turnAway(socket, '429 Too Many Requests');
    const headers = new Headers(Object.entries(req.headers).flatMap(([k,v]) => typeof v === 'string' ? [[k,v]] : []));
    sockets.handleUpgrade(req, socket, head, (ws) => welcome(ws, address, originOf(req), respectsPrivacy(headers)));
  });

  function welcome(socket: WebSocket, address: string, origin: string, noTracking: boolean): void {
    const line = live.connect(socket, address, origin, noTracking);
    const late = setTimeout(() => { if (!line.said) socket.close(4000, 'No hello'); }, 10_000);
    socket.on('pong', () => { line.alive = true; });
    socket.on('error', () => socket.terminate());
    socket.on('close', () => { clearTimeout(late); live.disconnect(line); });
    socket.on('message', (data, binary) => {
      line.alive = true;
      if (closing || !live.mayHear(line)) return;
      const text = binary ? '' : String(data);
      let message: unknown = null;
      try { message = JSON.parse(text); } catch { /* answered below, like anything else that makes no sense */ }
      try { live.hear(line, message, text.length); } catch (error) { console.error(error); }
    });
  }
  const ticking = setInterval(() => { live.tick(); }, 40);
  const beating = setInterval(() => {
    for (const line of lines.values()) { if (!line.alive) { line.socket.terminate(); continue; } line.alive = false; (line.socket as WebSocket).ping(); }
  }, 20_000);

  await new Promise<void>((ok, no) => { http.once('error', no); http.listen(port, host, () => { http.off('error', no); ok(); }); });
  const at = (http.address() as AddressInfo).port;

  return {
    port: at, url: `http://${host.includes(':') ? `[${host}]` : host}:${at}`,
    async close() {
      if (closing) return;
      closing = true;
      clearInterval(ticking); clearInterval(beating);
      live.close();
      store.close();
      setTimeout(() => { for (const line of lines.values()) line.socket.terminate(); }, 500).unref();
      await new Promise<void>((ok) => { http.close(() => ok()); http.closeIdleConnections(); setTimeout(() => http.closeAllConnections(), 700).unref(); });
    },
  };
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(import.meta.filename)) {
  const { PORT = '4173', HOST = '127.0.0.1', DATA_DIR = join(root, 'data'), PUBLIC_ORIGIN, ALLOWED_ORIGINS } = process.env;
  const running = await open({ port: Number(PORT), host: HOST, dataDir: resolve(DATA_DIR), allowedOrigins: ALLOWED_ORIGINS?.split(',').map(s => new URL(s.trim()).origin), publicOrigin: PUBLIC_ORIGIN ? new URL(PUBLIC_ORIGIN).origin : null });
  console.log(`Nearly is open at ${running.url}`);
  const stop = () => { running.close().then(() => process.exit(0), (error: unknown) => { console.error(error); process.exit(1); }); };
  process.on('SIGINT', stop); process.on('SIGTERM', stop);
}
