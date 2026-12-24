// Run after a Wrangler dry-run bundle. Isolated workerd, temporary SQLite, headless muted Chrome.
import { build } from '../node_modules/esbuild/lib/main.js';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { chromium } from '../node_modules/playwright-core/index.mjs';
import { WebSocket } from '../node_modules/ws/wrapper.mjs';
import { once } from 'node:events';
import { createInterface } from 'node:readline';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { PROTOCOL } from '../shared/protocol.ts';
import { plainLog } from '../shared/log.ts';
import { stumpAt } from '../shared/pond.ts';
import { privateScene } from '../tools/private-scene.ts';
import { authorizationAttacks, publicMetadataProbe } from '../tools/authorization-attacks.ts';
const persist = mkdtempSync(join(tmpdir(),'nearly-cloud-'));
let url = '', port = 0;
const out = resolve('artifacts/cloud'); mkdirSync(out,{recursive:true});
const start = async () => {
  const child=spawn(process.execPath,['cloud/fixture.ts',persist,String(port)],{stdio:['ignore','pipe','pipe'],detached:process.platform!=='win32'});
  child.stderr.on('data',d=>process.stderr.write(d));
  url = await new Promise<string>((ok,no)=>{createInterface({ input: child.stdout }).on('line', line=>{if(line.startsWith('READY '))ok(line.slice(6));});child.once('exit',code=>no(new Error(`Fixture exited ${code}`)));});
  port = Number(new URL(url).port);
  return { async dispose() { if(child.exitCode !== null)return; if(process.platform==='win32') spawnSync('taskkill',['/PID',String(child.pid),'/T','/F'],{stdio:'ignore'}); else process.kill(-child.pid!,'SIGKILL'); await once(child,'exit').catch(()=>{}); } };
};
await build({entryPoints:['cloud/probe.ts'],outfile:'cloud/artifacts/probe.js',bundle:true,format:'esm',platform:'neutral',external:['cloudflare:*','node:*']});
let mf=await start(), browser;
const sleep=(ms:number)=>new Promise(r=>setTimeout(r,ms));
{ const r = await fetch(url), html = await r.text(); assert.ok(html.includes(`property="og:image" content="${url}/card.jpg"`)); assert.equal((await fetch(url + '/card.jpg')).headers.get('Content-Type'), 'image/jpeg'); assert.ok(r.headers.get('Content-Security-Policy')); console.log('A pasted link shows the town\'s picture from its own address.'); }
const clients:WebSocket[]=[];
async function come(more={}) {
  const ws=new WebSocket(url.replace('http','ws')+'/live'), heard:any[]=[]; clients.push(ws); ws.on('message',d=>heard.push(JSON.parse(String(d)))); await once(ws,'open');
  const say=(m:unknown)=>ws.send(JSON.stringify(m));
  const hear=async(t:string,ok=(m:any)=>true,ms=7000)=>{const until=Date.now()+ms;do { const i=heard.findIndex(m=>m.t===t&&ok(m)); if(i>=0)return heard.splice(i,1)[0]; await sleep(10); }while(Date.now()<until);throw new Error(`Missing ${t}: ${JSON.stringify(heard).slice(0,400)}`);};
  say({t:'hello',v:PROTOCOL,key:null,name:null,coat:null,room:null,...more});return {ws,say,hear,welcome:await hear('welcome')};
}
const results:string[]=[];
try {
  if (process.argv.includes('--leak')) {
    // One Leak Too Many in the real thing: two at the dam, the process killed in the middle, and the plank afterwards.
    const { HOLES, PLUG } = await import('../shared/leak.ts');
    type Client = Awaited<ReturnType<typeof come>>;
    const stand = (c: Client, at: readonly number[], mode = 'stand') => c.say({ t: 'move', at, yaw: 0, mode, vy: 0, pitch: 0 });
    const sit = async (c: Client, p: number) => { const h = HOLES[p]!; stand(c, h.stand); c.say({ t: 'leak', do: 'sit', p }); await c.hear('leak', m => m.on?.holes.some((q: any) => q.p === p && q.by === c.welcome.you.id)); stand(c, h.seat, 'plug'); };
    let a = await come({ name: 'Cloud Plumber' }), b = await come({ name: 'Cloud Seat' });
    const id = b.welcome.you.id;
    stand(a, PLUG.stand); stand(b, HOLES[1]!.stand); a.say({ t: 'leak', do: 'pull' });
    const first = await a.hear('leak', m => m.on?.holes.length >= 2, 12000);
    await sit(a, 0); await sit(b, 1);
    const three = await a.hear('leak', m => m.on?.holes.length === 3 && m.on.holes.filter((h: any) => h.k === 'sit').length === 2);
    await sleep(6000);
    const keys = [a.welcome.key, b.welcome.key];
    a.ws.terminate(); b.ws.terminate(); await mf.dispose(); mf = await start();
    a = await come({ key: keys[0] }); const back = await a.hear('leak', m => !!m.on);
    assert.equal(back.on.id, first.on.id); assert.ok(back.on.holes.length >= 2, 'the holes are still there'); assert.ok(three.on.holes.length === 3);
    b = await come({ key: keys[1] }); const free = back.on.holes.map((h: any) => h.p); await sit(a, free[0]); await sit(b, free[1]);
    const chord = await a.hear('leak', m => m.did?.some((d: any) => d.d === 'chord'), 30000), last = chord.did.find((d: any) => d.d === 'chord').p;
    stand(b, HOLES[last]!.stand); const shot = await a.hear('leak', m => m.did?.some((d: any) => d.d === 'shot' && d.who.includes(id)), 15000); assert.ok(shot);
    stand(a, [0, 0, 14]); stand(b, [0, 0, 14]);
    const over = await a.hear('leak', m => m.on === null && !!m.end, 60000); assert.equal(over.end, 'open'); assert.deepEqual([...over.left.names].sort(), ['Cloud Plumber', 'Cloud Seat']);
    const forgot = await fetch(url + '/me/forget', { method: 'POST', headers: { Origin: url, Authorization: 'Bearer ' + keys[1], 'Content-Type': 'application/json' }, body: JSON.stringify({ confirm: 'forget', take: true }) }); assert.equal(forgot.status, 200);
    assert.deepEqual((await a.hear('leak', m => m.left?.names.length === 1)).left.names, ['Cloud Plumber']);
    a.ws.close(); await mf.dispose();
    for (const name of readdirSync(persist, { recursive: true }).filter((n): n is string => typeof n === 'string' && n.endsWith('.sqlite'))) assert.ok(!readFileSync(join(persist, name)).includes(Buffer.from('Cloud Seat')), 'the name is wiped');
    results.push('Workerd played One Leak Too Many through a killed process: same holes, a chord, a shot, both names on the plank, and one of them wiped on request.');
    console.log(results.join('\n'));
  } else if (process.argv.includes('--homes')) {
    const a = await come({ name: 'Cloud Builder' }), b = await come({ name: 'Cloud Neighbour' });
    const id = a.welcome.you.id, owned = { Origin: url, Authorization: 'Bearer ' + a.welcome.key, 'Content-Type': 'application/json' };
    a.say({ t: 'home', action: 'open' }); await a.hear('home-row');
    a.say({ t: 'home', action: 'starter', style: 1 }); await a.hear('home-plot', m => !!m.plot?.work);
    const kept = await a.hear('home-plot', m => !!m.plot && !m.plot.work, 9000);
    b.say({ t: 'home', action: 'open', visit: id }); await b.hear('home-row', m => m.plots.some((p: any) => p.owner === id));
    b.say({ t: 'home', action: 'edit', plot: id, base: kept.plot.rev, steps: [{ do: 'remove', id: 'lodge-0' }] });
    assert.match((await b.hear('no', m => m.what === 'home')).why, /owner and friends/);
    a.ws.close(); b.ws.close();
    await mf.dispose(); mf = await start();
    const back = await come({ key: a.welcome.key });
    back.say({ t: 'home', action: 'open' });
    const loaded = await back.hear('home-row', m => m.plots.some((p: any) => p.owner === id));
    assert.deepEqual(loaded.plots.find((p: any) => p.owner === id), kept.plot);
    const archive = await fetch(url + '/me/archive', { headers: owned });
    assert.equal(archive.status, 200);
    assert.ok((await archive.json() as any).home.versions.length >= 1);
    const forgot = await fetch(url + '/me/forget', { method: 'POST', headers: owned, body: JSON.stringify({ confirm: 'forget', take: true }) });
    assert.equal(forgot.status, 200);
    const visitor = await come();
    visitor.say({ t: 'home', action: 'open' }); assert.ok(!(await visitor.hear('home-row')).plots.some((p: any) => p.owner === id));
    visitor.ws.close(); back.ws.close(); await mf.dispose();
    const databases = readdirSync(persist, { recursive: true }).filter((n): n is string => typeof n === 'string' && n.endsWith('.sqlite'));
    assert.ok(databases.length);
    for (const name of databases) assert.ok(!readFileSync(join(persist, name)).includes(Buffer.from('homes:plot:' + id)));
    results.push('Workerd kept a full lodge across a process restart, refused visitor edits, exported its history and erased its row.');
    writeFileSync(join(out, 'homes-results.txt'), results.join('\n') + '\n'); console.log(results.join('\n'));
  } else {
  const health=await fetch(url+'/health'); if(!health.ok) throw new Error(await health.text());
  const island=await fetch(url+'/world/isles/room-for-one.json',{headers:{Origin:'https://page.example'}});assert.equal(island.status,200);assert.equal(island.headers.get('Access-Control-Allow-Origin'),'https://page.example');assert.equal((await fetch(url+'/world/isles/room-for-one.json',{headers:{Origin:'https://evil.example'}})).status,403);
  const big=await fetch(url+'/__probe',{method:'POST'}).then(r=>r.json()) as any;assert.ok(big.bytes>6_000_000);
  const a=await come(),b=await come(); assert.equal(a.welcome.room,b.welcome.room);
  assert.equal((await a.hear('presence', m => m.count === 2)).count, 2);
  a.say({ t: 'paw', to: b.welcome.you.id }); await b.hear('paw');
  b.say({ t: 'paw', to: a.welcome.you.id, yes: true }); await a.hear('meet-pair');
  // Nobody types before they have been here for a moment and taken a step.
  a.say({ t: 'say', text: 'Too soon.' }); assert.equal((await a.hear('chat-note')).why, 'wait');
  for (const [q, end] of [[a, 'A'], [b, 'B']] as const) { const [x, z] = stumpAt(end); for (const step of [0, 0.15, 0.3, 0.1]) { q.say({ t: 'move', at: [x + step, 1, z], yaw: 0, mode: 'walk', vy: 0 }); await sleep(120); } }
  await sleep(15_000);
  a.say({ t: 'say', to: b.welcome.you.id, text: 'The pond is quiet.' });
  assert.equal((await b.hear('said')).text, 'The pond is quiet.');
  b.say({ t: 'paw', to: a.welcome.you.id, letGo: true }); await a.hear('meet-pair', m => m.with === null);
  a.say({ t: 'say', to: b.welcome.you.id, text: 'More pond.' }); await a.hear('no', m => m.what === 'say');
  results.push('Presence and mutual-paw chat use the same rules in workerd.');
  a.say({ t: 'say', text: 'Hello, whole town.' });
  const line = await b.hear('said', m => m.text === 'Hello, whole town.'); assert.ok(line.line?.id);
  a.say({ t: 'say', text: 'Call me on 0176 1234567' }); assert.equal((await a.hear('chat-note', m => m.why !== 'wait')).why, 'contact');
  // Reporting also hides somebody, so a passer-by does it. They read the line because it was said just before they came.
  const passer = await come(); assert.ok((await passer.hear('chat-start')).lines.some((l: any) => l.id === line.line.id));
  passer.say({ t: 'chat-report', id: line.line.id }); assert.equal((await passer.hear('chat-note')).why, 'reported'); passer.ws.close(); await sleep(200);
  results.push('Town chat in workerd: too early waits, a line reaches the other, a phone number does not, a line can be reported.');
  a.say({t:'log',slot:0,log:plainLog(0)}); const kept=await a.hear('kept'); assert.equal((await b.hear('rim')).log.id,kept.id); results.push('Two players share a room; log is kept and broadcast.');
  const [ax,az]=stumpAt('A'),[bx,bz]=stumpAt('B');
  a.say({t:'move',at:[ax,1,az],yaw:0,mode:'stand',vy:0});b.say({t:'move',at:[bx,1,bz],yaw:0,mode:'stand',vy:0});await sleep(100);
  const beat=(Date.now()-a.welcome.zero)/1000*96/60;
  a.say({t:'slap',stump:'A',x:ax,z:az,beat,hold:0.2,off:0});await a.hear('wave');
  const arrival=await b.hear('arrive',m=>m.a.stump==='B',9000);assert.ok(arrival.who.includes(b.welcome.you.id));results.push('A slap reaches the other player on the far stump.');
  const friends=await come({room:'new'}),friend=await come({room:friends.welcome.room});assert.equal(friend.welcome.room,friends.welcome.room);results.push('Friends meet in the same coded room.');
  // The far valley, on the same rules: several steps in one message, and a link that brings a stranger to where somebody stands.
  const walker=await come();walker.say({t:'move',at:[0,1.6,170],yaw:0,mode:'stand',vy:0});await sleep(400);
  walker.say({t:'path',p:[[240,.4,1.6,170,0,'run',0,0],[160,.8,1.6,170,0,'run',0,0],[80,1.2,1.6,170,0,'run',0,0],[0,1.6,1.6,170,0,'run',0,0]]});
  walker.say({t:'come-here',code:'cabcdefgh22'});await walker.hear('kept',m=>m.what==='come-here');assert.ok((await walker.hear('pace')).every>=80);
  const guest=await come({come:'cabcdefgh22'});const called=await guest.hear('come-to');assert.deepEqual([called.spot,called.here],['longgrass',true]);
  guest.say({t:'come-go'});const trip=await guest.hear('meet-trip');assert.ok(Math.hypot(trip.at[0]-1.6,trip.at[2]-170)<12);
  assert.ok(!JSON.stringify(called).includes(walker.welcome.key));walker.ws.close();guest.ws.close();results.push('Several steps in one message, a pace from the town, and a Come to me link work in workerd.');
  a.say({t:'agent-invite'});const invite=await a.hear('agent',m=>m.state==='invited');
  const joined=await fetch(url+'/a/hello',{method:'POST',body:JSON.stringify({code:invite.code,name:'Moth',form:{wings:4,hue:45,beat:3}})}); assert.equal(joined.status,201);const agent:any=await joined.json();await a.hear('agent',m=>m.state==='knocking');
  const headers={Authorization:`Bearer ${agent.key}`};
  const wait=fetch(url+'/a/look?wait=1',{headers}).then(r=>r.json());await sleep(100);a.say({t:'agent-mine',yes:true});assert.equal((await wait as any).you.state,'here');
  const offered=await fetch(url+'/a/offer',{method:'POST',headers,body:JSON.stringify({what:'log',slot:2,log:plainLog(1),why:'A second voice.'})});assert.equal(offered.status,200);const offer=await a.hear('offer');a.say({t:'offer-answer',id:offer.offer.id,yes:true});await a.hear('kept');
  await fetch(url+'/a/look',{headers}).then(r=>r.text());
  if(!process.argv.includes('--private-only')){const began=Date.now(), pings=setInterval(()=>{for(const q of [a,b])q.say({t:'ping',at:Date.now()});},4000); const quiet=await fetch(url+'/a/look?wait=1',{headers}).then(r=>r.json()) as any; clearInterval(pings); assert.equal(quiet.you.state,'here'); assert.equal(quiet.nothingNew,true); assert.ok(Date.now()-began>=49_000);}
  results.push('Agent joins, waits for approval, offers a log; owner accepts.'+(process.argv.includes('--private-only')?' Legacy 50-second wait skipped in this private-only pass.':' A quiet wait streams for 50 seconds.'));
  {
    // A page that falls asleep, and one that finds everything again.
    const d=await come();d.say({t:'agent-invite'});const first=await d.hear('agent',m=>m.state==='invited');d.say({t:'agent-invite'});assert.equal((await d.hear('agent',m=>m.state==='invited')).code,first.code);
    const hi=await fetch(url+'/a/hello',{method:'POST',body:JSON.stringify({code:first.code,name:'Claude 4'})}).then(r=>r.json()) as any;assert.equal(hi.you,'Claude');await d.hear('agent',m=>m.state==='knocking');d.say({t:'agent-mine',yes:true});await d.hear('agent',m=>m.state==='here'&&m.fresh);
    const k={Authorization:`Bearer ${hi.key}`},ask=(path:string,body?:unknown)=>fetch(url+path,{headers:k,...(body?{method:'POST',body:JSON.stringify(body)}:{})}).then(r=>r.json()) as Promise<any>;
    d.ws.terminate();await b.hear('join',m=>m.person.id===d.welcome.you.id&&m.person.naps);
    assert.equal((await ask('/a/look')).person.doing,'napping');assert.match((await ask('/a/offer',{what:'thing',spot:'signpost',why:'For later.',thing:{v:1,kind:'thing',name:'A little stool',parts:[{s:'rod',p:[0,.25,0],z:[.4,.5,.4],c:'#c9803a'}],habits:[]}})).note,/asleep/);
    const back=await come({key:d.welcome.key});assert.equal((await back.hear('offer')).offer.why,'For later.');back.say({t:'agent-home'});await back.hear('agent',m=>m.state==='none');assert.equal((await fetch(url+'/a/look',{headers:k})).status,401);back.ws.close();
    const page=await fetch(url+'/mcp',{headers:{Accept:'text/html'},redirect:'manual'});assert.equal(page.headers.get('location'),'/bring');assert.match(await fetch(url+'/bring').then(r=>r.text()),/Which one do you talk to/);
    results.push('Letters stay the same when asked for twice; a dropped page naps, its AI carries on, a reload finds the suggestion, sending home ends it; /mcp in a browser leads to /bring.');
  }
  assert.equal((await fetch(url+'/a',{headers:{Origin:'https://evil.example'}})).status,403);
  assert.equal((await fetch(url+'/a',{headers:{Origin:'https://page.example'}})).status,200);
  assert.equal((await fetch(url+'/a/offer',{method:'POST',headers,body:'x'.repeat(430000)})).status,413);
  assert.equal((await fetch(url+'/owner')).status,401);
  assert.equal((await fetch(url+'/owner',{headers:{Authorization:'Bearer fixture-owner-key-for-tests-only'}})).status,200);
  assert.equal((await fetch(url+'/desk')).status,200);
  assert.equal((await fetch(url+'/desk/api/state')).status,401);
  assert.equal((await fetch(url+'/desk/api/night')).status,401);
  const deskKey = 'fixture-owner-key-for-tests-only', deskLogin = await fetch(url+'/desk/api/sign-in',{method:'POST',headers:{Origin:url},body:JSON.stringify({key:deskKey})});
  assert.equal(deskLogin.status,200);
  const deskCookie = deskLogin.headers.get('Set-Cookie')!.split(';')[0]!;
  const deskState = async () => await (await fetch(url+'/desk/api/state',{headers:{Cookie:deskCookie}})).json() as import('../shared/desk.ts').DeskState;
  const deskVisitor = await come();
  deskVisitor.say({t:'pulse',visit:'1'.repeat(32),age:3,start:true,phone:false,returning:false,steps:[['came',0],['first-slap',3]],words:[],hidden:false,end:false});
  deskVisitor.say({t:'wish',text:'A bench for frogs',spot:'fire-side',share:true}); await deskVisitor.hear('kept',m=>m.what==='wish');
  const wishes = await fetch(url+'/desk/api/night',{headers:{Authorization:`Bearer ${deskKey}`}}).then(r=>r.json()) as {waiting:{id:string;text:string}[]};
  assert.equal(wishes.waiting[0]?.text,'A bench for frogs');
  const make = await fetch(url+'/desk/api/night',{method:'POST',headers:{Origin:url,Authorization:`Bearer ${deskKey}`},body:JSON.stringify({action:'place',id:wishes.waiting[0]!.id,spot:'fire-side',thing:{v:1,kind:'thing',name:'A little stool',parts:[{s:'rod',p:[0,.25,0],z:[.4,.5,.4],c:'#c9803a'}],habits:[]}})});
  assert.equal(make.status,200);
  const d = await deskState();
  assert.equal(d.day.steps['first-slap'],1);
  assert.ok(d.decisions.some(decision=>decision.ruling.reason==='built'));
  results.push('Desk cookie protects state. Pulse counts a public step. The authenticated night shift places a screened wish with a durable because.');
  const mcp=await fetch(url+'/mcp/invite',{method:'POST',body:JSON.stringify({jsonrpc:'2.0',id:1,method:'initialize',params:{protocolVersion:'2025-06-18'}})}); assert.equal(mcp.status,200);assert.ok(mcp.headers.get('mcp-session-id'));results.push('MCP initializes; wrong origins, body limits and owner authentication enforced.');
  // Browser proof on desktop and phone. No existing desktop surfaces are captured.
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--mute-audio','--use-angle=d3d11','--enable-gpu','--ignore-gpu-blocklist','--autoplay-policy=user-gesture-required']});
  const errors:string[]=[];const pages=[];const oauthCredentials=[];
  for(const [i,viewport] of [{width:1280,height:720},{width:390,height:844}].entries()){
    const context=await browser.newContext({viewport,...(i?{isMobile:true,hasTouch:true}:{})});const page=await context.newPage();pages.push(page);page.on('pageerror',e=>errors.push(e.message));await page.goto(url);await page.waitForFunction(()=> (window as any).beaver?.link.state==='live',{},{timeout:60000});await page.waitForFunction(()=> (window as any).beaver?.town.built,{},{timeout:60000});await page.getByText('Skip the ride',{exact:true}).click();await page.waitForFunction(()=>(window as any).beaver?.phase==='town',{},{timeout:60000});await sleep(1200);await page.screenshot({path:join(out,i?'phone.png':'desktop.png')});
  }
  for(const [i,page] of pages.entries()){
    oauthCredentials.push((await privateScene(page,url,'agent-light',async(p,name)=>{await p.screenshot({path:join(out,`${i?'phone':'desktop'}-${name}.png`)});}))!);
  }
  const noteKey=await pages[0].evaluate(()=>(window as any).beaver.save.key);
  const privateHeaders={Origin:url,Authorization:'Bearer '+noteKey,'Content-Type':'application/json'};
  assert.equal((await fetch(url+'/me/notebook',{method:'POST',headers:privateHeaders,body:JSON.stringify({action:'put',id:'restart-note',title:'Cloud memory',text:'A real private memory.',base:0})})).status,200);
  assert.ok(!(await fetch(url+'/town.json').then(r=>r.text())).includes('A real private memory.'));
  results.push('OAuth approval by a real browser on desktop and phone; MCP look, notebook off, permission on, attributed writing and one-tap undo.');
  assert.equal(await pages[0].evaluate(()=> (window as any).beaver.room),await pages[1].evaluate(()=> (window as any).beaver.room));
  await pages[0].evaluate(()=> (window as any).beaver.link.send({t:'log',slot:4,log:{v:1,wood:0,cut:Array(32).fill(100)}})); await sleep(250);
  const secondId=await pages[1].evaluate(()=> (window as any).beaver.myId);await pages[0].waitForFunction(id=>(window as any).beaver.others.all.has(id),secondId);
  const browserId=await pages[0].evaluate(()=> (window as any).beaver.myId);
  // Kill the exact disposable process tree while people are still connected.
  await mf.dispose();mf=await start();
  assert.ok((await deskState()).decisions.some(decision=>decision.ruling.reason==='built'));
  const again=await come({key:a.welcome.key});assert.equal(again.welcome.you.id,a.welcome.you.id);assert.ok(again.welcome.rim.some((l:any)=>l.id===kept.id));
  assert.equal((await fetch(url+'/a/look',{headers})).status,401);
  const durable=oauthCredentials[0];assert.equal((await fetch(url+'/a/look',{headers:{Authorization:'Bearer '+durable.access}})).status,200);
  assert.ok((await fetch(url+'/me/notebook',{headers:privateHeaders}).then(r=>r.text())).includes('A real private memory.'));
  const rotate=(ticket:string)=>fetch(url+'/oauth/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'refresh_token',client_id:durable.client,refresh_token:ticket,resource:url+'/mcp'})});
  const turned=await rotate(durable.refresh).then(r=>r.json()) as any;assert.ok(turned.access_token);
  // An answer lost on the way: the same ticket again, at once, is an honest client. A ticket from two turns back is not.
  const rotated=await rotate(turned.refresh_token).then(r=>r.json()) as any;assert.ok(rotated.access_token);assert.equal((await rotate(durable.refresh)).status,400);assert.equal((await fetch(url+'/a/look',{headers:{Authorization:'Bearer '+rotated.access_token}})).status,401);
  const second=oauthCredentials[1],secondKey=await pages[1].evaluate(()=>(window as any).beaver.save.key),mineHeaders={Origin:url,Authorization:'Bearer '+secondKey,'Content-Type':'application/json'};
  const grants=await fetch(url+'/me/agents',{headers:mineHeaders}).then(r=>r.json()) as any[];assert.ok(grants.length);await fetch(url+'/me/agents',{method:'POST',headers:mineHeaders,body:JSON.stringify({id:grants[0].id})});assert.equal((await fetch(url+'/a/look',{headers:{Authorization:'Bearer '+second.access}})).status,401);
  results.push('OAuth grant and notebook survive abrupt workerd restart; refresh rotates; refresh replay revokes fresh access; owner removal is immediate.');
  const attacks=await authorizationAttacks(url,noteKey);results.push(...attacks.map(n=>'Attack refused: '+n));
  const metadataDiagnostic=await fetch(url+'/__metadata').then(r=>r.json()) as {status?:number;error?:string};
  if(metadataDiagnostic.status===403)results.push('NOT PROVEN: native workerd public CIMD fetch receives HTTP 403 from the metadata host on this machine. Node accepts both live public documents. DCR works in workerd.');
  else {assert.equal(metadataDiagnostic.status,200,'Public CIMD transport failed');await publicMetadataProbe(url);results.push('Public Codex and ChatGPT CIMD documents fetched and accepted with their exact published redirects; no product login.');}
  assert.deepEqual(await fetch(url+'/__probe').then(r=>r.json()),big);results.push('A 6.4 MB town snapshot loads intact from real Durable Object SQL after abrupt kill.');
  await pages[0].waitForFunction((id)=> (window as any).beaver?.link.state==='live' && (window as any).beaver.myId===id,browserId,{timeout:20000});
  const stolen:any[]=[];const context=pages[0].context();await context.routeWebSocket('ws://evil.test/live',ws=>ws.onMessage(m=>stolen.push(JSON.parse(String(m)))));
  const bad=await context.newPage();const key=await pages[0].evaluate(()=> (window as any).beaver.save.key);const requests:string[]=[];bad.on('request',r=>requests.push(r.url()));await bad.goto(url+'/?server=http://evil.test#beaver='+key);await bad.waitForFunction(()=> (window as any).beaver?.link.state==='live');assert.equal(stolen[0].key,null);assert.ok((await bad.locator('[role=status]').allTextContents()).some(t=>t.includes('evil.test')));assert.ok(requests.every(r=>!r.includes(key)));await bad.close();results.push('A malicious alternate-town link receives no existing key; its town label is visible; network request URLs contain no fragment key.');
  assert.deepEqual(errors,[]);results.push('Abrupt process-tree kill preserves kept log and identity; browser reconnects; expired agent gets 401. Desktop and phone share the town without page errors.');
  // Fill address allowance and verify the next socket is refused.
  for(let i=0;i<37;i++) await come();
  const denied=new WebSocket(url.replace('http','ws')+'/live');denied.on('error',()=>{});const [,response]=await once(denied,'unexpected-response');assert.equal(response.statusCode,429);denied.terminate();
  results.push('Per-address socket limit enforced.');
  const forgottenName=await pages[0].evaluate(()=>(window as any).beaver.name);
  assert.equal((await fetch(url+'/me/forget',{method:'POST',headers:privateHeaders,body:JSON.stringify({confirm:'forget',take:false})})).status,200);
  await browser.close();browser=undefined;await mf.dispose();
  const databases=readdirSync(persist,{recursive:true}).filter((name):name is string=>typeof name==='string'&&name.endsWith('.sqlite'));
  assert.ok(databases.length);
  for(const file of databases){const raw=readFileSync(join(persist,file));for(const text of ['A real private memory.','Cloud memory',forgottenName,noteKey])assert.ok(!raw.includes(Buffer.from(text)),'Erasure left private text in the raw workerd database.');}
  results.push('Forget me removes the beaver and private notebook; raw workerd SQLite files contain none of the erased private test text, name or key.');
  writeFileSync(join(out,'results.txt'),results.join('\n')+'\n'); console.log(results.join('\n'));
  }
} finally { for(const c of clients)c.terminate();await browser?.close();await mf.dispose();try{rmSync(persist,{recursive:true,force:true,maxRetries:10,retryDelay:200});}catch{/* Windows may still hold the file. It is in the temp folder. */} }
