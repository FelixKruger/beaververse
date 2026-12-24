// One shared town, with an optional owner-enabled small brain.
import { DurableObject } from 'cloudflare:workers';
import { liveTown, SECURITY, HEAVIEST, addressGroup, mayCall } from '../server/live.ts';
import { townText } from '../server/town.ts';
import { Desk, deskPath } from '../server/desk.ts';
import { respectsPrivacy } from '../shared/pulse.ts';
import { cloudStore } from './store.ts';
import { agentFetch } from './http.ts';
import { oauthPath } from '../server/oauth.ts';
import seed from './seed.json';
import charter from './charter.json';
import quests from './quests.json';
import { openBook } from '../shared/quest-room.ts';
openBook(quests);
interface Env { AI?: { run(model: string, request: import('../server/talk.ts').ModelRequest): Promise<unknown> }; FOLK_BRAIN?: string; FOLK_DAILY?: string; ARCHITECT_BRAIN?: string; ARCHITECT_DAILY?: string; TOWN: DurableObjectNamespace<Town>; ASSETS: Fetcher; ALLOWED_ORIGINS?: string; OWNER_KEY?: string; LOCAL?: string }
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...SECURITY, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const path = new URL(request.url).pathname;
    const dynamic = oauthPath(path) || path === '/mcp/invite' || path === '/live' || path === '/health' || path === '/town.json' || deskPath(path) || path === '/a' || path.startsWith('/a/') || path === '/mcp' || path.startsWith('/world/isles/');
    const response = dynamic ? await env.TOWN.get(env.TOWN.idFromName('nearly')).fetch(request) : await env.ASSETS.fetch(request);
    if (response.status === 101) return response;
    // A link pasted into a chat shows a picture only from a full address, and only this town knows its own.
    const page = !dynamic && request.method === 'GET' && response.ok && response.headers.get('Content-Type')?.startsWith('text/html');
    const out = new Response(page ? (await response.text()).replace(/(property="og:image" content=")[^"]+/, (_all, before: string) => `${before}${new URL('/card.jpg', request.url).href}`) : response.body, response);
    if (page) { out.headers.delete('Content-Length'); out.headers.delete('ETag'); }
    for (const [k,v] of Object.entries(SECURITY)) if (!out.headers.has(k)) out.headers.set(k,v); return out;
  }
};
export class Town extends DurableObject<Env> {
  private town;
  private desk;
  private timer: ReturnType<typeof setInterval> | null = null;
  private heartbeat = Date.now() + 20_000;
  private exported = ''; private exportAt = 0;
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    const store = cloudStore(ctx.storage, seed);
    this.town = liveTown(store, {
      cimd: false, talk: { provider: env.FOLK_BRAIN === 'cloudflare' ? 'cloudflare' : 'none', binding: env.AI, daily: Number(env.FOLK_DAILY ?? 100) },
      architect: { charter, provider: env.ARCHITECT_BRAIN === 'cloudflare' ? 'cloudflare' : 'none', binding: env.AI, daily: Number(env.ARCHITECT_DAILY ?? 30) },
    });
    this.desk = new Desk(this.town, store, env.OWNER_KEY, Date.now, time => this.restore(time));
    this.town.oauth.erased=owner=>{this.town.beaverReviews.forget(owner);this.exported='';this.exportAt=0;};
  }
  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url), path = url.pathname, origin = request.headers.get('Origin');
    if (!mayCall(origin, url.origin, (this.env.ALLOWED_ORIGINS ?? '').split(',').map(s => s.trim()).filter(Boolean))) return json({ why: 'That page may not call this town.' }, 403);
    // Only the Cloudflare edge supplies this header in production. Local dev has one shared address.
    const address = addressGroup(request.cf && this.env.LOCAL !== 'true' ? request.headers.get('CF-Connecting-IP') ?? 'unknown' : 'local');
    if (oauthPath(path)) return this.town.oauth.handle(request,address);
    if (deskPath(path)) {
      const response = await this.desk.handle(request, address);
      if (path === '/desk/api/chat') this.ctx.waitUntil(this.pulseAlarm());
      return response;
    }
    if (path === '/live') {
      if (request.method !== 'GET' || request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return json({ why: 'Use a socket.' },426);
      if (!this.town.admit(address)) return json({ why: 'Too many visitors from that address.' },429);
      const pair = new WebSocketPair(), [client, socket] = Object.values(pair);
      socket.accept();
      const line = this.town.connect({ get readyState() { return socket.readyState; }, bufferedAmount: 0, send: text => socket.send(text), close: (code,why) => socket.close(code,why), terminate: () => socket.close(4000,'Line closed') }, address, url.origin, respectsPrivacy(request.headers));
      const late = setTimeout(() => { if (!line.said) socket.close(4000,'No hello'); }, 10_000);
      socket.addEventListener('message', event => {
        line.alive = true;
        if (!this.town.mayHear(line)) return;
        if (typeof event.data !== 'string' || new TextEncoder().encode(event.data).length > HEAVIEST) { socket.close(1009,'Too big'); return; }
        let message: unknown; try { message = JSON.parse(event.data); } catch { message = null; }
        try { this.town.hear(line, message, event.data.length); } catch (error) { console.error(error); socket.close(1011,'Please return'); }
      });
      let gone = false;
      const leave = () => { if (gone) return; gone = true; clearTimeout(late); this.town.disconnect(line); if (!this.town.lines.size) { if (this.town.napping) this.town.ledger.close(Date.now()); else this.quiet(); } };
      socket.addEventListener('close', leave); socket.addEventListener('error', leave);
      if (!this.timer) this.timer = setInterval(() => { this.town.tick(); if (!this.town.lines.size && !this.town.napping) { this.quiet(); return; } if (Date.now() >= this.heartbeat) { this.heartbeat = Date.now()+20_000; for (const line of this.town.lines.values()) { if (!line.alive) line.socket.terminate(); line.alive = false; } } },40);
      return new Response(null, { status: 101, webSocket: client, headers: SECURITY });
    }
    if (path === '/a' || path.startsWith('/a/') || path === '/mcp' || path === '/mcp/invite') return agentFetch(this.town.agents, request, address);
    if (request.method !== 'GET' && request.method !== 'HEAD') return json({ why: 'Use GET.' },405);
    if (path === '/health') return json(this.town.health());
    if (path === '/town.json') {
      if (Date.now() >= this.exportAt) { this.exported = townText(this.town.ledger.world,Date.now()); this.exportAt = Date.now()+60_000; }
      return new Response(request.method === 'HEAD' ? null : this.exported, { headers: { ...SECURITY, 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=60' } });
    }
    const id = /^\/world\/isles\/([a-z0-9-]{1,64})\.json$/.exec(path)?.[1], isle = id ? this.town.ledger.isle(id) : null;
    if (isle) { const res = json(isle); if (origin) res.headers.set('Access-Control-Allow-Origin',origin); res.headers.set('Vary','Origin'); return res; }
    if (id) { const res = await this.env.ASSETS.fetch(request); const out = new Response(res.body,res); if(origin) out.headers.set('Access-Control-Allow-Origin',origin); out.headers.set('Vary','Origin'); return out; }
    return json({ why: 'There is nothing here.' },404);
  }
  /** Nobody is here, not even asleep. */
  private quiet(): void { if (this.timer) clearInterval(this.timer); this.timer = null; this.town.chat.tick(true); this.town.ledger.close(Date.now()); this.ctx.waitUntil(this.pulseAlarm()); }
  private async pulseAlarm(): Promise<void> {
    const next = Math.min(this.town.pulse.nextAlarm() ?? Infinity, this.town.chat.nextAlarm());
    if (Number.isFinite(next) && next !== await this.ctx.storage.getAlarm()) await this.ctx.storage.setAlarm(next);
  }
  async alarm(): Promise<void> {
    this.town.chat.tick(true);
    this.town.pulse.tick();
    await this.pulseAlarm();
  }
  private async restore(time: number): Promise<Response> {
    if (!Number.isFinite(time) || time > Date.now() || time < Date.now()-29*86400_000) return json({why:'Choose an ISO date within the last 29 days.'},400);
    try {
      const bookmark = await this.ctx.storage.getBookmarkForTime(time);
      const undo = await this.ctx.storage.onNextSessionRestoreBookmark(bookmark);
      setTimeout(() => this.ctx.abort('Owner restored the town'),100);
      return json({ok:true,undo,why:'The town will restart at that time. Newer changes will be absent.'});
    } catch { return json({why:'Recovery is unavailable here. Local development does not support it.'},503); }
  }
}
