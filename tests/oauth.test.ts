import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { forgotten } from '../shared/forget.ts';
import { plainIsle } from '../shared/isle.ts';
import { MemoryStore, Room, ledgerOf } from '../shared/room.ts';
import { PROTOCOL } from '../shared/protocol.ts';
import { OAuth, sameRedirect } from '../server/oauth.ts';
import { sqliteStore } from '../server/store.ts';
import { cloudStore } from '../cloud/store.ts';
import { DatabaseSync } from 'node:sqlite';
const base='https://town.example',verifier='a'.repeat(43),challenge=createHash('sha256').update(verifier).digest('base64url');
async function fixture(store:MemoryStore|ReturnType<typeof sqliteStore>|ReturnType<typeof cloudStore>=new MemoryStore()) {
  let now=Date.now();const ledger=ledgerOf(store);let welcome:any;
  const room=new Room({id:'town',friends:false,store,now:()=>now,send:(_to,m)=>{if(m.t==='welcome')welcome=m;}});
  room.join('a',{t:'hello',v:PROTOCOL,key:null,name:'Otter',coat:null,room:null});
  const oauth=new OAuth(store,ledger,()=>now,async()=>Response.json({client_id:'https://claude.ai/test-metadata',client_name:'Claude fixture',redirect_uris:['https://client.example/callback']}));
  const call=(path:string,body?:unknown,headers:Record<string,string>={},method=body===undefined?'GET':'POST',from='fixture')=>oauth.handle(new Request(base+path,{method,headers:{...((body!==undefined)?{'Content-Type':'application/json'}:{}),...headers},...(body===undefined?{}:{body:typeof body==='string'?body:JSON.stringify(body)})}),from);
  const registered=await call('/oauth/register',{client_name:'Test agent',redirect_uris:['http://127.0.0.1/callback'],token_endpoint_auth_method:'none'});assert.equal(registered.status,201);const client=await registered.json() as any;
  const query=new URLSearchParams({client_id:client.client_id,redirect_uri:'http://127.0.0.1:9876/callback',response_type:'code',code_challenge:challenge,code_challenge_method:'S256',resource:base+'/mcp',state:'roundtrip'});
  async function page(q=query){const r=await call('/oauth/authorize?'+q),html=await r.text(),m=/id:"([\w-]+)",csrf:"([\w-]+)"/.exec(html);return {r,html,id:m?.[1],csrf:m?.[2],cookie:r.headers.get('set-cookie')?.split(';')[0]??''};}
  async function approve(q=query){const p=await page(q);assert.equal(p.r.status,200,p.html);const r=await call('/oauth/approve',{id:p.id,csrf:p.csrf,yes:true},{Origin:base,Cookie:p.cookie,Authorization:'Bearer '+welcome.key});assert.equal(r.status,200);const back=new URL((await r.json() as any).redirect);assert.equal(back.searchParams.get('state'),'roundtrip');return back.searchParams.get('code')!;}
  const exchange=(code:string,more:Record<string,string>={})=>call('/oauth/token',new URLSearchParams({grant_type:'authorization_code',client_id:client.client_id,code,redirect_uri:query.get('redirect_uri')!,code_verifier:verifier,resource:base+'/mcp',...more}).toString(),{'Content-Type':'application/x-www-form-urlencoded'});
  const me=(path:string,body?:unknown,key=welcome.key)=>call(path,body,{Origin:base,Authorization:'Bearer '+key});
  return {oauth,store,ledger,room,call,client,query,page,approve,exchange,me,welcome,advance:(ms:number)=>{now+=ms;}};
}
test('OAuth publishes resource and server metadata, public DCR and official CIMD',async()=>{
  const f=await fixture();assert.equal((await f.call('/.well-known/oauth-protected-resource/mcp').then(r=>r.json()) as any).resource,base+'/mcp');
  const meta=await f.call('/.well-known/oauth-authorization-server').then(r=>r.json()) as any;assert.deepEqual(meta.code_challenge_methods_supported,['S256']);
  const q=new URLSearchParams(f.query);q.set('client_id','https://claude.ai/test-metadata');q.set('redirect_uri','https://client.example/callback');assert.equal((await f.page(q)).r.status,200);
});
test('attack: HTTP redirect to a non-loopback host fails',async()=>{const f=await fixture();assert.equal((await f.call('/oauth/register',{redirect_uris:['http://evil.example/callback']})).status,400);});
test('attack: arbitrary remote metadata cannot fetch private services',async()=>{const f=await fixture();f.query.set('client_id','https://127.0.0.1/private');assert.equal((await f.page()).r.status,400);});
test('attack: redirect prefix, credentials, fragments and non-loopback port changes fail',()=>{for(const uri of ['https://ok.example/cb/evil','https://ok.example:8443/cb','https://user@ok.example/cb','https://ok.example/cb#evil'])assert.equal(sameRedirect('https://ok.example/cb',uri),false);assert.equal(sameRedirect('http://127.0.0.1/callback','http://127.0.0.1:2334/callback'),true);assert.equal(sameRedirect('http://127.0.0.1/callback','http://localhost:2334/callback'),false);});
test('attack: plain PKCE is refused',async()=>{const f=await fixture();f.query.set('code_challenge_method','plain');assert.equal((await f.page()).r.status,400);});
test('attack: missing resource binding is refused',async()=>{const f=await fixture();f.query.delete('resource');assert.equal((await f.page()).r.status,400);});
test('attack: duplicate authorization fields are refused',async()=>{const f=await fixture();f.query.append('resource',base+'/mcp');assert.equal((await f.page()).r.status,400);});
test('attack: approval from an evil origin fails',async()=>{const f=await fixture(),p=await f.page();assert.equal((await f.call('/oauth/approve',{id:p.id,csrf:p.csrf,yes:true},{Origin:'https://evil.example',Cookie:p.cookie,Authorization:'Bearer '+f.welcome.key})).status,403);});
test('attack: approval without its HttpOnly cookie fails',async()=>{const f=await fixture(),p=await f.page();assert.equal((await f.call('/oauth/approve',{id:p.id,csrf:p.csrf,yes:true},{Origin:base,Authorization:'Bearer '+f.welcome.key})).status,403);});
test('attack: forged anti-CSRF value fails',async()=>{const f=await fixture(),p=await f.page();assert.equal((await f.call('/oauth/approve',{id:p.id,csrf:'forged',yes:true},{Origin:base,Cookie:p.cookie,Authorization:'Bearer '+f.welcome.key})).status,403);});
test('attack: a stolen code without its PKCE verifier fails and is consumed',async()=>{const f=await fixture(),code=await f.approve();assert.equal((await f.exchange(code,{code_verifier:'b'.repeat(43)})).status,400);assert.equal((await f.exchange(code)).status,400);});
test('attack: an authorization code replay fails',async()=>{const f=await fixture(),code=await f.approve();assert.equal((await f.exchange(code)).status,200);assert.equal((await f.exchange(code)).status,400);});
test('attack: authorization code expires after one minute',async()=>{const f=await fixture(),code=await f.approve();f.advance(60001);assert.equal((await f.exchange(code)).status,400);});
test('attack: wrong client or resource cannot exchange a code',async()=>{const f=await fixture();assert.equal((await f.exchange(await f.approve(),{client_id:'other'})).status,400);assert.equal((await f.exchange(await f.approve(),{resource:'https://elsewhere.example/mcp'})).status,400);});
test('attack: refresh token reuse revokes the whole grant including fresh access',async()=>{
  const f=await fixture(),first=await f.exchange(await f.approve()).then(r=>r.json()) as any;
  const refresh=()=>f.call('/oauth/token',new URLSearchParams({grant_type:'refresh_token',client_id:f.client.client_id,refresh_token:first.refresh_token,resource:base+'/mcp'}).toString(),{'Content-Type':'application/x-www-form-urlencoded'});
  const next=await refresh().then(r=>r.json()) as any;assert.ok(f.oauth.authenticate(next.access_token));f.advance(61_000);assert.equal((await refresh()).status,400);assert.equal(f.oauth.authenticate(next.access_token),null);
});
const ticket = (f: Awaited<ReturnType<typeof fixture>>, refresh_token: string, from = 'fixture') => f.call('/oauth/token', new URLSearchParams({ grant_type: 'refresh_token', client_id: f.client.client_id, refresh_token, resource: base + '/mcp' }).toString(), { 'Content-Type': 'application/x-www-form-urlencoded' }, 'POST', from);
test('a lost answer does not cost an agent its place: the last ticket works again for a minute', async () => {
  const f = await fixture(), first = await f.exchange(await f.approve()).then((r) => r.json()) as any;
  assert.equal((await ticket(f, first.refresh_token)).status, 200);
  const second = await ticket(f, first.refresh_token).then((r) => r.json()) as any;
  assert.ok(f.oauth.authenticate(second.access_token));
  assert.equal((await ticket(f, second.refresh_token)).status, 200);
});
test('an agent keeps coming back for a year and leaves the same few digests behind', async () => {
  const f = await fixture(); let t = await f.exchange(await f.approve()).then((r) => r.json()) as any;
  const size = () => (f.store.privateGet?.('oauth') ?? '').length;
  for (let i = 0; i < 3; i++) { f.advance(3_600_000); t = await ticket(f, t.refresh_token).then((r) => r.json()) as any; }
  const before = size();
  for (let i = 0; i < 400; i++) { f.advance(3_600_000); t = await ticket(f, t.refresh_token).then((r) => r.json()) as any; }
  assert.ok(f.oauth.authenticate(t.access_token)); assert.ok(size() <= before + 10, `${before} grew to ${size()}`);
});
test('attack: a made-up ticket with somebody’s real id in it cannot send their agent home', async () => {
  const f = await fixture(), first = await f.exchange(await f.approve()).then((r) => r.json()) as any;
  assert.equal((await ticket(f, first.refresh_token.slice(0, 43) + 'x'.repeat(86))).status, 400);
  assert.ok(f.oauth.authenticate(first.access_token));
});
test('attack: a crowd signing up from everywhere cannot lock out an agent that is already in', async () => {
  const f = await fixture(), first = await f.exchange(await f.approve()).then((r) => r.json()) as any;
  let refused = 0;
  for (let i = 0; i < 1500; i++) if ((await f.call('/oauth/register', { client_name: 'x', redirect_uris: ['https://c.example/cb'] }, {}, 'POST', `crowd${i}`)).status !== 201) refused++;
  assert.ok(refused > 0);
  for (let i = 0; i < 700; i++) await f.call('/oauth/authorize?' + f.query, undefined, {}, 'GET', `crowd${i}`);
  assert.equal((await ticket(f, first.refresh_token)).status, 200);
  assert.equal((await f.page()).r.status, 200);
  // A day later there is room for new programs again, and the one that was let in is still known.
  f.advance(86_400_000);
  for (let i = 0; i < 300; i++) { f.advance(3000); await f.call('/oauth/register', { client_name: 'y', redirect_uris: ['https://d.example/cb'] }, {}, 'POST', `later${i}`); }
  assert.equal((await f.call('/oauth/register', { client_name: 'z', redirect_uris: ['https://e.example/cb'] }, {}, 'POST', 'newcomer')).status, 201);
  assert.equal((await f.page()).r.status, 200);
});
test('a yes that is never collected leaves nothing behind, and the same program let in twice is one agent', async () => {
  const f = await fixture(), mine = async () => await f.me('/me/agents').then((r) => r.json()) as unknown[];
  for (let i = 0; i < 9; i++) { await f.approve(); f.advance(1000); }
  assert.equal((await mine()).length, 0);
  await f.exchange(await f.approve()); f.advance(1000); await f.exchange(await f.approve());
  assert.equal((await mine()).length, 1);
});
test('forgetting one person leaves everybody else’s news alone', () => {
  const store = new MemoryStore(), ledger = ledgerOf(store), w = structuredClone(ledger.world), person = (id: string, name: string) => ({ id, hash: id, name, chosen: true, coat: { fur: 0, scarf: '#ffffff', hat: null }, mark: 1, slapped: true, seen: 0, logs: 0 });
  w.people = { ann: person('ann', 'Ann'), bob: person('bob', 'Bob') } as typeof w.people;
  w.news = { bob: [{ kind: 'changed', at: 1, text: 'Ann carried on with your "Stool". Your mark is still on it.' }, { kind: 'changed', at: 1, who: 'ann', text: 'Somebody carried on.' }, { kind: 'visited', at: 1, text: 'Ann is a word in this line.' }, { kind: 'raised', at: 2, text: 'Your log went up the tree.' }], ann: [{ kind: 'raised', at: 3, text: 'Up it went.' }] } as typeof w.news;
  const after = forgotten(w, 'ann', false);
  assert.deepEqual(after.news.bob!.map((n) => n.text), ['Ann is a word in this line.', 'Your log went up the tree.'], 'found by who it is about, not by a word');
  assert.equal(after.news.ann, undefined);
});
test('the diary writes true moments once, and changing an island is not a new one', async () => {
  const f = await fixture(), key = f.welcome.key, r = f.room;
  r.handle('a', { t: 'isle-act', action: 'new', isle: { ...plainIsle(3), name: 'Quiet Harbour' } });
  const id = Object.values(f.ledger.world.isles)[0]!.id;
  r.handle('a', { t: 'place', where: id });
  for (const seed of [4, 5, 6]) r.handle('a', { t: 'isle-save', id, isle: { ...plainIsle(seed), name: 'Quiet Harbour' } });
  const book = await f.me('/me/notebook', undefined, key).then((x) => x.json()) as any;
  assert.equal(book.notes.length, 1);
  assert.equal(book.notes[0].text, '- Started an island: Quiet Harbour.');
});
test('attack: oversized registration and too many registrations are bounded',async()=>{const f=await fixture();assert.equal((await f.call('/oauth/register',{client_name:'x'.repeat(17000),redirect_uris:['https://c.example/cb']})).status,400);let failed=false;for(let i=0;i<40;i++)if((await f.call('/oauth/register',{redirect_uris:['https://c.example/cb']})).status!==201)failed=true;assert.ok(failed);});
test('notebook permission off means off and another person’s agent never reads it',async()=>{
  const f=await fixture(),a=f.oauth.remember(f.welcome.you.id,'Moth');
  assert.throws(()=>f.oauth.agentNote(a.grant,'note_search',{}),/Off means off/);
  await f.me('/me/notebook',{action:'allow',yes:true});f.oauth.agentNote(a.grant,'note_write',{title:'Plans',text:'Keep a little room.',base:0});
  assert.equal((f.oauth.agentNote(a.grant,'note_search',{}) as any).notes.length,1);
  const b=f.oauth.remember('someone-else','Other');assert.throws(()=>f.oauth.agentNote(b.grant,'note_search',{}));
  await f.me('/me/notebook',{action:'allow',yes:false});assert.throws(()=>f.oauth.agentNote(a.grant,'note_read',{id:'x'}));
});
test('private notebook traffic is paced per owner',async()=>{const f=await fixture();for(let i=0;i<30;i++)assert.equal((await f.me('/me/notebook')).status,200);assert.equal((await f.me('/me/notebook')).status,429);f.advance(1000);assert.equal((await f.me('/me/notebook')).status,200);});
test('attack: a registration body that never finishes is cancelled within ten seconds',async()=>{const f=await fixture();let cancelled=false;const body=new ReadableStream<Uint8Array>({start(c){c.enqueue(new TextEncoder().encode('{'));},cancel(){cancelled=true;}}),init:RequestInit&{duplex:string}={method:'POST',body,duplex:'half'};const start=Date.now(),r=await f.oauth.handle(new Request(base+'/oauth/register',init),'slow-fixture');assert.equal(r.status,400);assert.ok(cancelled&&Date.now()-start<11_000);});
for(const kind of ['node','cloud'] as const)test(`${kind}: grants and private notes survive restart; erasure removes old facts and snapshots`,async()=>{
  const folder=mkdtempSync(join(tmpdir(),'nearly-private-')),file=join(folder,'town.db'),db=kind==='cloud'?new DatabaseSync(file):null;
  const sqlStore=()=>cloudStore({sql:{exec:(q,...args)=>db!.prepare(q).all(...args)},transactionSync<T>(run:()=>T):T{db!.exec('BEGIN');try{const v=run();db!.exec('COMMIT');return v;}catch(e){db!.exec('ROLLBACK');throw e;}}});
  let store=kind==='node'?sqliteStore(file):sqlStore();
  try{
    const f=await fixture(store),grant=f.oauth.remember(f.welcome.you.id,'Moth');await f.me('/me/notebook',{action:'put',id:'private',title:'Private phrase',text:'Unrepeatable diary words',base:0});
    f.ledger.close(Date.now());if('close' in store && typeof store.close === 'function')store.close();store=kind==='node'?sqliteStore(file):sqlStore();const ledger=ledgerOf(store),oauth=new OAuth(store,ledger);
    assert.ok(oauth.authenticate(grant.key));assert.equal(oauth.book(f.welcome.you.id).notes[0]!.text,'Unrepeatable diary words');
    const r=await oauth.handle(new Request(base+'/me/forget',{method:'POST',headers:{Origin:base,Authorization:'Bearer '+f.welcome.key,'Content-Type':'application/json'},body:JSON.stringify({confirm:'forget',take:false})}),'fixture');assert.equal(r.status,200);
    assert.equal(ledger.find(f.welcome.key),null);assert.equal(oauth.authenticate(grant.key),null);assert.equal(store.privateGet?.('notes:'+f.welcome.you.id),null);
    assert.ok(!JSON.stringify(store.load()).includes('Otter'));assert.ok(!JSON.stringify(store.load()).includes(f.welcome.you.id));
    if('close' in store && typeof store.close === 'function')store.close();db?.close();
    const raw=readFileSync(file);for(const text of ['Unrepeatable diary words','Private phrase','Otter',f.welcome.key,grant.key])assert.ok(!raw.includes(Buffer.from(text)),text);
  }finally{try{if('close' in store && typeof store.close === 'function')store.close();}catch{}try{db?.close();}catch{}rmSync(folder,{recursive:true,force:true,maxRetries:5,retryDelay:100});}
});
