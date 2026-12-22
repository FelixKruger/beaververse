import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bounceSpeed, FlopBook, judge, MUSHROOMS } from '../shared/flop.ts';
import { BOOM, DAM, RIDE_LENGTH, rideAt } from '../shared/plan.ts';
import { Room, MemoryStore } from '../shared/room.ts';
import { PROTOCOL } from '../shared/protocol.ts';
import type { ToYou } from '../shared/protocol.ts';
import { Me } from '../src/play/me.ts';
import { PondSim, PACE, stumpAt } from '../shared/pond.ts';
import { Walk } from '../src/engine/walk.ts';

test('judges reward height, whole turns, flatness and centre, with their own limits', () => {
  const f = { height: 24, turns: 3, flat: 1, x: 0, z: 0, bell: false, plonk: false, together: false };
  assert.deepEqual(judge(f).cards, ['9.0', '10', '4']);
  assert.deepEqual(judge({ ...f, bell: true }).cards, ['B flat', '10', 'LOUD']);
  assert.deepEqual(judge({ ...f, height: 0, turns: 0, flat: 0, z: 8 }).cards, ['0.4', '2', 'NO']);
  assert.ok(+judge({ ...f, plonk: true, together: true }).cards[0] < 10);
  for (const field of ['height', 'turns', 'flat'] as const) assert.ok(judge({ ...f, [field]: 0 }).score < judge(f).score);
  assert.ok(judge({ ...f, x: 3 }).score < judge(f).score);
});

function dive(book: FlopBook, by: string, start = 100000, pitch = Math.PI / 2): void {
  book.observe(by, by, [BOOM.to[0], 18, -6], 'stand', 0, start);
  book.observe(by, by, [0, 18, -6], 'stand', 0, start + 400);
  book.observe(by, by, [0, 18.2, -5.8], 'air', 0, start + 500);
  for (let i = 1; i <= 22; i++) {
    const t = i / 10;
    book.observe(by, by, [0, 18.2 + 3 * t - 6 * t * t, -5.8 + 2 * t], i > 10 ? 'flop' : 'air', Math.min(pitch, t * 5), start + 500 + i * 100);
  }
}
test('night board starts empty, reveals after surfacing, keeps three and resets at noon UTC', () => {
  const b = new FlopBook(); assert.equal(b.best.length, 0);
  for (let i = 0; i < 5; i++) { dive(b, `beaver ${i}`, 100000 + i * 10000); b.step(109000 + i * 10000); }
  assert.equal(b.best.length, 3); assert.ok(b.best.every(f => f.name.startsWith('beaver ')));
  assert.ok(b.last.size === 5); b.step(86400000); assert.deepEqual(b.best, []);
});
test('Dusk Bell keeps a separate board and opens a fresh one at its second ring', () => {
  const b = new FlopBook(), first = Date.UTC(2026, 11, 22, 20);
  dive(b, 'early', first - 10000); b.step(first - 4000);
  assert.equal(b.atBell(first - 1), null);
  assert.deepEqual(b.atBell(first), []);
  dive(b, 'at the bell', first + 5000); b.step(first + 12000);
  assert.deepEqual(b.atBell(first + 12000)?.map(f => f.by), ['at the bell']);
  assert.equal(b.atBell(first + 600000), null);
  assert.deepEqual(b.atBell(first + 12 * 3600000), []);
});

test('two landings in a second are both recognised before either card is sent', () => {
  const b = new FlopBook(); dive(b, 'one'); dive(b, 'two', 100500);
  const ready = b.step(110000); assert.equal(ready.length, 2); assert.ok(ready.every(f => f.together));
});
test('teleports and unobserved dives cannot become a result', () => {
  const b = new FlopBook(); b.observe('fake', 'fake', [0, 0, 0], 'flop', Math.PI / 2, 100000);
  b.observe('fake', 'fake', [0, 18, -6], 'stand', 0, 100100);
  b.observe('fake', 'fake', [0, 18.1, -6], 'air', 0, 100500);
  b.observe('fake', 'fake', [0, 0, 0], 'flop', 999, 100600);
  assert.deepEqual(b.step(110000), []);
});
test('room refuses a submitted score and derives a dive from accepted movements', () => {
  let now = 100000; const heard: ToYou[] = [];
  const room = new Room({ id: 'flop-test', friends: false, store: new MemoryStore(), now: () => now, send: (_, m) => heard.push(m) });
  room.join('a', { t: 'hello', v: PROTOCOL, key: null, name: 'Moss', coat: { fur: 0, scarf: '#aabbcc', hat: null }, room: null });
  assert.ok(room.handle('a', { t: 'flop', score: 10 }));
  const move = (at: number[], mode: string, pitch: number, ms: number) => { now = ms; room.handle('a', { t: 'move', at, mode, pitch, yaw: 0, vy: 0, score: 10 }); };
  move([0,18,-6], 'stand',0,100000); move([0,18,-6], 'stand',0,100400); move([0,18.2,-5.8],'air',0,100500);
  for (let i=1;i<=22;i++) {const t=i/10;move([0,18.2+3*t-6*t*t,-5.8+2*t],i>10?'flop':'air',Math.min(Math.PI/2,t*5),100500+i*100);}
  const impact = heard.find(m => m.t === 'ripple');
  assert.ok(impact && impact.t === 'ripple' && impact.flat !== undefined && impact.flat > 0.99);
  assert.ok(!heard.some(m => m.t === 'flops' && m.flop), 'the pond reacts before the marks');
  now=110000; room.tick();
  const result = heard.find(m=>m.t==='flops' && m.flop);
  assert.ok(result && result.t==='flops' && result.flop); assert.ok(result.flop.score<10); assert.equal(result.flop.name,'Moss');
  assert.equal(impact.flat, result.flop.flat);
});
test('a mushroom landing springs, a rest stays still, a timed jump goes higher', () => {
  const walk = new Walk(()=>-2);
  walk.add(MUSHROOMS.map(m=>({kind:'disc',x:m.at[0],y:m.at[1],z:m.at[2],r:m.r})));
  const ground={walk,gravity:1,springs:true,inside:()=>true,water:()=>null};
  const noop=()=>{};const me=new Me({splash:noop,land:noop,slap:noop,hop:noop,launch:noop});
  const pad=MUSHROOMS[0]!;me.place(...pad.at,0); me.thrown(0.1);
  let bounced=false;for(let i=0;i<60;i++){me.step(1/60,{x:0,y:0},0,ground);if(me.vel.y>7)bounced=true;}
  assert.ok(bounced); assert.ok(bounceSpeed(18,true)>bounceSpeed(1,false));
  const rest=MUSHROOMS[5]!;me.place(...rest.at,0);for(let i=0;i<30;i++)me.step(1/60,{x:0,y:0},0,ground);assert.equal(me.inAir,false);me.jump();assert.ok(me.vel.y>9);
});
test('fungus leaves the flume clear in all three dimensions', () => {
  for(const m of MUSHROOMS) for(let s=0;s<RIDE_LENGTH;s+=0.25) {const p=rideAt(s).at;assert.ok(Math.hypot(p[0]-m.at[0],p[1]-m.at[1],p[2]-m.at[2])>m.r+0.8);}
  for(const m of MUSHROOMS) assert.ok(Math.hypot(m.at[0]-DAM.x,m.at[2]-DAM.z)+m.r<DAM.foot,'a shelf must stay inside the dam face');
});

test('a strong flop ring throws each stump once at its own travel time', () => {
  const pond = new PondSim(); const r = pond.splash('real beaver', 0, 0, 10, 2);
  assert.deepEqual(pond.rippleArrivals(12), []);
  const at = r.at + Math.hypot(...stumpAt('B')) / PACE;
  const hits = pond.rippleArrivals(at);
  assert.equal(hits.length, 2); assert.ok(hits.every(h=>h.height>1 && h.next===null));
  assert.deepEqual(pond.rippleArrivals(at+0.1), []);
});

test('head-first entries never get the feet-first line', () => {
  const f = { height: 18, turns: 0, flat: 0, x: 0, z: 0, bell: false, plonk: false, together: false };
  assert.match(judge({...f,feet:true}).lines[0], /^Feet first/);
  assert.doesNotMatch(judge({...f,feet:false}).lines[0], /^Feet first/);
});

test('a dive over a low floating stump continues into water', () => {
  const walk=new Walk(()=>-2);walk.add([{kind:'disc',x:0,y:0.95,z:-6,r:2}]);
  const noop=()=>{};const me=new Me({splash:noop,land:noop,slap:noop,hop:noop,launch:noop});
  me.place(0,18,-6,0);me.jump();
  const ground={walk,gravity:1,springs:true,inside:()=>true,water:()=>0.7};
  for(let i=0;i<240&&!me.inWater;i++)me.step(1/60,{x:0,y:0},0,ground);
  assert.ok(me.inWater,'the dive must not end standing on the stump');
});
