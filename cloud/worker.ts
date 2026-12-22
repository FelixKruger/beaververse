// One shared town, with an optional owner-enabled small brain.
import { DurableObject } from 'cloudflare:workers';
import { timingSafeEqual } from 'node:crypto';
import { liveTown, SECURITY, HEAVIEST, addressGroup, mayCall } from '../server/live.ts';
import { pieceById } from '../shared/room.ts';
import { townText } from '../server/town.ts';
import { cloudStore } from './store.ts';
import { agentFetch } from './http.ts';
import { oauthPath } from '../server/oauth.ts';
import seed from './seed.json';
interface Env { AI?: { run(model: string, request: import('../server/talk.ts').ModelRequest): Promise<unknown> }; FOLK_BRAIN?: string; FOLK_DAILY?: string; TOWN: DurableObjectNamespace<Town>; ASSETS: Fetcher; ALLOWED_ORIGINS?: string; OWNER_KEY?: string; LOCAL?: string }
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...SECURITY, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const path = new URL(request.url).pathname;
    const dynamic = oauthPath(path) || path === '/mcp/invite' || path === '/live' || path === '/health' || path === '/town.json' || path === '/owner' || path === '/a' || path.startsWith('/a/') || path === '/mcp' || path.startsWith('/world/isles/');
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
  private timer: ReturnType<typeof setInterval> | null = null;
  private heartbeat = Date.now() + 20_000;
  private exported = ''; private exportAt = 0;
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env); this.town = liveTown(cloudStore(ctx.storage, seed), { cimd: false, talk: {provider: env.FOLK_BRAIN === 'cloudflare' ? 'cloudflare' : 'none', binding:env.AI, daily:Number(env.FOLK_DAILY ?? 100)} });
    this.town.oauth.erased=()=>{this.exported='';this.exportAt=0;};
  }
  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url), path = url.pathname, origin = request.headers.get('Origin');
    if (!mayCall(origin, url.origin, (this.env.ALLOWED_ORIGINS ?? '').split(',').map(s => s.trim()).filter(Boolean))) return json({ why: 'That page may not call this town.' }, 403);
    // Only the Cloudflare edge supplies this header in production. Local dev has one shared address.
    const address = addressGroup(request.cf && this.env.LOCAL !== 'true' ? request.headers.get('CF-Connecting-IP') ?? 'unknown' : 'local');
    if (oauthPath(path)) return this.town.oauth.handle(request,address);
    if (path === '/owner') return this.owner(request);
    if (path === '/live') {
      if (request.method !== 'GET' || request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return json({ why: 'Use a socket.' },426);
      if (!this.town.admit(address)) return json({ why: 'Too many visitors from that address.' },429);
      const pair = new WebSocketPair(), [client, socket] = Object.values(pair);
      socket.accept();
      const line = this.town.connect({ get readyState() { return socket.readyState; }, bufferedAmount: 0, send: text => socket.send(text), close: (code,why) => socket.close(code,why), terminate: () => socket.close(4000,'Line closed') }, address, url.origin);
      const late = setTimeout(() => { if (!line.said) socket.close(4000,'No hello'); }, 10_000);
      socket.addEventListener('message', event => {
        line.alive = true;
        if (!this.town.mayHear(line)) return;
        if (typeof event.data !== 'string' || new TextEncoder().encode(event.data).length > HEAVIEST) { socket.close(1009,'Too big'); return; }
        let message: unknown; try { message = JSON.parse(event.data); } catch { message = null; }
        try { this.town.hear(line, message, event.data.length); } catch (error) { console.error(error); socket.close(1011,'Please return'); }
      });
      let gone = false;
      const leave = () => { if (gone) return; gone = true; clearTimeout(late); this.town.disconnect(line); if (!this.town.lines.size) { if (this.timer) clearInterval(this.timer); this.timer = null; this.town.ledger.close(Date.now()); } };
      socket.addEventListener('close', leave); socket.addEventListener('error', leave);
      if (!this.timer) this.timer = setInterval(() => { this.town.tick(); if (Date.now() >= this.heartbeat) { this.heartbeat = Date.now()+20_000; for (const line of this.town.lines.values()) { if (!line.alive) line.socket.terminate(); line.alive = false; } } },40);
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
  private async owner(request: Request): Promise<Response> {
    const key = this.env.OWNER_KEY, sent = request.headers.get('Authorization')?.replace(/^Bearer /,'');
    // A short password could be guessed from outside, so it opens nothing at all.
    if (!key || key.length < 24 || !sent || Buffer.byteLength(key) !== Buffer.byteLength(sent) || !timingSafeEqual(Buffer.from(key),Buffer.from(sent))) return json({ why: 'Owner only.' },401);
    if (request.method === 'GET') return json(Object.values(this.town.ledger.world.pieces).flat());
    if (request.method !== 'POST') return json({ why: 'Use POST.' },405);
    const reader = request.body?.getReader(); let text = '', size = 0;
    if (reader) for (;;) { const {done,value} = await reader.read(); if (done) break; size += value.length; if (size > 4096) { await reader.cancel(); return json({why:'Too big.'},413); } text += new TextDecoder().decode(value); }
    let body; try { body = JSON.parse(text); if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error(); } catch { return json({why:'Send JSON.'},400); }
    if (body.action === 'restore') {
      const time = Date.parse(body.time);
      if (!Number.isFinite(time) || time > Date.now() || time < Date.now()-29*86400_000) return json({why:'Choose an ISO date within the last 29 days.'},400);
      try {
        const bookmark = await this.ctx.storage.getBookmarkForTime(time);
        const undo = await this.ctx.storage.onNextSessionRestoreBookmark(bookmark);
        setTimeout(() => this.ctx.abort('Owner restored the town'),100);
        return json({ok:true,undo,why:'The town will restart at that time. Newer changes will be absent.'});
      } catch { return json({why:'Recovery is unavailable here. Local development does not support it.'},503); }
    }
    if (!pieceById(this.town.ledger.world, body.id) || !['hide','ok','back'].includes(body.action)) return json({why:'Use hide, ok or back with a piece id.'},400);
    this.town.ledger.record(body.action === 'back' ? { k:'back',at:Date.now(),id:body.id } : { k:'review',at:Date.now(),id:body.id,ok:body.action === 'ok' });
    this.exportAt = 0; return json({ok:true});
  }
}
