// Test entry point only. Never configured or deployed by wrangler.jsonc.
import worker from './worker.ts';
import { DurableObject } from 'cloudflare:workers';
import { cloudStore } from './store.ts';
import { MemoryStore, ledgerOf } from '../shared/room.ts';
export { Town } from './worker.ts';
export default { async fetch(request:Request,env:any) { if(new URL(request.url).pathname === '/__metadata'){try{const r=await fetch('https://chatgpt.com/oauth/codex/client.json',{redirect:'error',headers:{Accept:'application/json'},signal:AbortSignal.timeout(5000)});await r.body?.cancel();return Response.json({status:r.status});}catch{return Response.json({error:'Public metadata fetch failed'});}}return new URL(request.url).pathname === '/__probe' ? env.PROBE.get(env.PROBE.idFromName('size')).fetch(request) : worker.fetch(request,env); } };
export class Probe extends DurableObject {
  async fetch(request:Request) {
    const store=cloudStore(this.ctx.storage);
    if(request.method==='POST') { const world=ledgerOf(new MemoryStore()).world;world.news.fixture=[{kind:'built',at:1,text:String.fromCodePoint(0x1f332).repeat(1_600_000)}];store.snapshot(world); }
    const world=store.load().base;
    return Response.json({bytes:world ? new TextEncoder().encode(JSON.stringify(world)).length : 0,characters:world?.news.fixture[0].text.length});
  }
}
