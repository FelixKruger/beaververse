import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { cloudStore } from '../cloud/store.ts';
import { MemoryStore, ledgerOf, Room } from '../shared/room.ts';
import { PROTOCOL } from '../shared/protocol.ts';
import { plainIsle } from '../shared/isle.ts';
import { linkedKey, serverOrigin } from '../src/net/town.ts';
import { publicTown } from '../server/town.ts';
import { plain, summary } from '../tools/town-diary.ts';

test('Cloud store loads a 6 MB town, then later facts, with atomic small-row snapshots', () => {
  const db = new DatabaseSync(':memory:'); let fail = false;
  const storage = { sql: { exec(query: string,...args:(string|number)[]) {
    for(const a of args) if(typeof a === 'string') assert.ok(Buffer.byteLength(a) < 2_000_000);
    if(fail && query.startsWith('INSERT INTO picture') && args[0] === 2) throw new Error('lost power');
    return db.prepare(query).all(...args);
  } }, transactionSync<T>(run:()=>T):T { db.exec('BEGIN'); try { const value=run(); db.exec('COMMIT'); return value; } catch(e) { db.exec('ROLLBACK'); throw e; } } };
  const store = cloudStore(storage), world = ledgerOf(new MemoryStore()).world;
  // A large history fixture with Unicode straddling the chunk boundary.
  world.news.fixture = [{kind:'built',at:1,text:String.fromCodePoint(0x1f332).repeat(1_600_000)}];
  assert.ok(Buffer.byteLength(JSON.stringify(world)) > 6_000_000);
  store.snapshot(world); assert.deepEqual(cloudStore(storage).load().base,world);
  fail = true; assert.throws(()=>store.snapshot({...world,ring:19})); fail = false;
  assert.equal(cloudStore(storage).load().base!.ring,world.ring);
  store.append({k:'seen',at:2,by:'somebody'});
  assert.deepEqual(cloudStore(storage).load().facts,[{k:'seen',at:2,by:'somebody'}]); db.close();
});
test('the Cloud SQL adapter keeps a gathered bed once, including more than one wire packet', () => {
  const db = new DatabaseSync(':memory:');
  const storage = { sql: { exec: (sql: string, ...args: (string | number)[]) => db.prepare(sql).all(...args) }, transactionSync: <T>(run: () => T) => run() };
  const store = cloudStore(storage);
  let now = 10000;
  const room = new Room({ id: 'mud', friends: false, store, now: () => now, send() {} });
  room.join('a', { t: 'hello', v: PROTOCOL, key: null, name: null, coat: null, room: null });
  assert.equal(room.handle('a', { t: 'isle-act', action: 'new', isle: plainIsle(1) }), null);
  const { id } = Object.values(room.ledger.world.isles)[0]!;
  room.handle('a', { t: 'place', where: id });
  for (let i = 0; i < 2; i++) {
    const cells = Array.from({length: 200}, (_, k) => [k + i * 200, -14]);
    assert.equal(room.handle('a', { t: 'isle-earth', id, patch: { cells } }), null);
    now += 125;
  }
  assert.equal(store.load().facts.filter(f => f.k === 'isle-earth').length, 0);
  room.leave('a');
  const facts = store.load().facts.filter(f => f.k === 'isle-earth');
  assert.equal(facts.length, 1); assert.equal(facts[0]!.patch.cells.length, 400);
  assert.deepEqual(ledgerOf(cloudStore(storage)).world.isles, room.ledger.world.isles);
  db.close();
});

test('a server link cannot take another town key, including fragment and canonical-origin tricks', () => {
  const page='https://page.example/', usual='https://town.example', key='private-key-123456789';
  assert.equal(serverOrigin(page,usual),usual);
  assert.equal(serverOrigin(page+'?server=https://evil.example',usual),'https://evil.example');
  assert.equal(linkedKey(`${page}?server=https://evil.example#beaver=${key}`,'https://evil.example',usual),null);
  assert.equal(linkedKey(`${page}#beaver=${key}&town=${encodeURIComponent(usual)}`,usual,usual),key);
  assert.equal(linkedKey(`${page}#beaver=${key}&town=${encodeURIComponent(usual)}`,'https://evil.example',usual),null);
  assert.equal(serverOrigin(page+'?server=javascript:alert(1)',usual),null);
  assert.equal(serverOrigin(page+'?server=https://evil.example@town.example/path',usual),usual);
});
test('public export never contains private friends pieces, wishes, identity hashes or private islands', () => {
  const world=ledgerOf(new MemoryStore()).world;
  world.isles.private={id:'secret-isle',at:1,isle:plainIsle(1)};
  world.pieces.meadow=[{id:'private-piece',spot:'meadow',by:'owner',mark:1,at:1,rings:[],state:'shown',room:'SECRET',thing:{v:1,kind:'thing',name:'private name',parts:[],habits:[]}}];
  const text=JSON.stringify(publicTown(world,1));
  for(const privateText of ['private-piece','private name','SECRET','secret-isle','hash','people','news','reports']) assert.ok(!text.includes(privateText),privateText);
});
test('diary treats markdown, mentions and workflow syntax as plain names', () => {
  const name='[click](https://bad.example) @everyone ${{ secrets.TOKEN }}';
  assert.ok(!/[@\[\](){}$:.]/.test(plain(name)));
  const body=summary({}, {rim:[{id:'log',by:'a'}],makers:{a:name}});
  assert.match(body,/1 logs/); assert.ok(!body.includes('@everyone') && !body.includes('https:'));
});

test('a visitor who kept nothing resumes after restart without a stored visitor record', () => {
  const visit=(key:string|null)=>{const store=new MemoryStore();let welcome:any;const room=new Room({id:'town',friends:false,store,now:Date.now,send:(_to,m)=>{if(m.t==='welcome')welcome=m;}});room.join('a',{t:'hello',v:PROTOCOL,key,name:null,coat:null,room:null});return {welcome,world:ledgerOf(store).world};};
  // Use the protocol constant rather than assuming its current value.
  const first=visit(null),next=visit(first.welcome.key);
  assert.equal(next.welcome.you.id,first.welcome.you.id);assert.deepEqual(Object.keys(first.world.people),[]);
});
