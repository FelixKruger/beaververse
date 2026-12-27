import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BEDS, ROUND, back, breeze, hillAt, hillFloor, local, ride, world } from '../shared/hill.ts';
import { LOTS, SLINGS } from '../shared/far-places.ts';
import { DAM_SOLIDS, SOCKETS, PEOPLE, SOUTH, WEST } from '../shared/far-solids.ts';
import { forest, OLD_DAM, oldDamPoint, roadDistance } from '../shared/wilds.ts';
import { groundHeight, inWorld } from '../shared/plan.ts';
import { VALLEY, waterAt } from '../shared/valley.ts';
import { nearHill } from '../shared/where.ts';
import { THROWS } from '../shared/slings.ts';
import { carrySleeper, HillWalk, Whiskers } from '../src/wilds/hill/ride.ts';
import { Me } from '../src/play/me.ts';

const close=(a:number,b:number,tol=1e-7)=>assert.ok(Math.abs(a-b)<tol,`${a} vs ${b}`);
const quiet=()=>{};
const beaver=()=>new Me({hop:quiet,land:quiet,launch:quiet,slap:quiet,splash:quiet});
const ground=()=>({walk:new HillWalk(),out:VALLEY,gravity:1,inside:inWorld,water:waterAt});

test('one day, three beds, 132 footfalls, exactly stationary through every stance and nap',()=>{
  let prev=hillAt(0), sleep=0, steps=0;
  const beds=new Set<number>();
  for(let ms=125;ms<=ROUND;ms+=125) {
    const h=hillAt(ms);
    if(ms%30000===0) assert.deepEqual(h,hillAt(17429*ROUND+ms));
    if(h.awake===0) { sleep+=.125; beds.add(h.bed); }
    assert.ok(Math.hypot(h.x-prev.x,h.z-prev.z)<.042);
    assert.ok(Math.abs(h.y-prev.y)<.18);
    h.feet.forEach((f,i)=>{
      const p=prev.feet[i], y=groundHeight(f.x,f.z);
      if(f.lift===0) {
        close(f.y,y);
        if(!p.lift) { close(f.x,p.x); close(f.z,p.z); close(f.y,p.y); close(Math.sin(f.yaw),Math.sin(p.yaw)); }
        else steps++;
      } else assert.ok(f.y>=y+f.lift-1e-8);
      for(const other of h.feet) if(f!==other) assert.ok(Math.hypot(f.x-other.x,f.z-other.z)>8);
    });
    prev=h;
  }
  assert.equal(sleep,1224.375);
  assert.equal(beds.size,3);
  assert.equal(steps,132);
  assert.deepEqual(prev,hillAt(0));
});

test('swept body, root and toes clear trees, plots, quests, slings, road and Old Dam',()=>{
  const fixed=[
    ...Array.from(forest(),p=>p.solid),
    ...LOTS.map(p=>({...p,r:Math.SQRT2*8})),
    ...Object.values(SOCKETS).flatMap(s=>Object.values(s)).concat(Object.values(PEOPLE),SOUTH.points).map(([x,,z])=>({x,z,r:1})),
    ...SLINGS.map(({from:[x,z]})=>({x,z,r:2})), ...DAM_SOLIDS.map(s=>({...s,r:Math.hypot(s.hw!,s.hd!)})),
  ].filter(p=>Math.abs(p.x)<100 && p.z>250 && p.z<450);
  for(let ms=0;ms<ROUND;ms+=500) {
    const h=hillAt(ms);
    assert.ok(roadDistance(h.x,h.z)>4);
    for(const f of h.feet) assert.ok(roadDistance(f.x,f.z)>6);
    for(const p of fixed) {
      const {x,z}=local(h,p), r=p.r+.2;
      const why=()=>JSON.stringify({x:p.x,z:p.z,ms});
      if(Math.hypot(x/15,z/19)<1+r/15 || Math.hypot(x,z-20)<8+r ||
        Math.hypot(x-Math.min(24,Math.max(8,x)),z)<1.6+r) assert.fail(why());
      for(const f of h.feet) if(Math.hypot(f.x-p.x,f.z-p.z)<4.15+r) assert.fail(why());
    }
  }
});

test('a rider keeps the same local position and heading through the day and a clock wrap',()=>{
  for(const [x,z] of [[0,0],[4,3],[-1,-3],[.5,21]]) {
    let h=hillAt(0), yaw=h.yaw;
    const p={...world(h,x,z),y:back(h,x,z)};
    for(let ms=500;ms<=ROUND;ms+=500) {
      const next=hillAt(ms);
      yaw=ride(h,next,p,yaw); h=next;
      const q=local(h,p);
      close(q.x,x);close(q.z,z);close(p.y,back(h,x,z));close(Math.sin(h.yaw-yaw),0);
    }
  }
});

test('the last pose of a sleeping page still rides in the other browser',()=>{
  let h=hillAt(2180000);
  const me=beaver(), a=world(h,3,1);
  me.place(a.x,back(h,3,1),a.z,h.yaw);
  const last={p:me.at.toArray(),yaw:h.yaw,mode:'sit' as const,at:0,vy:0,pitch:0};
  const sleeper={at:me.at,yaw:h.yaw,seen:[last]};
  for(let t=2181;t<=4580;t++) {
    const next=hillAt(t*1000);
    carrySleeper(h,next,sleeper); h=next;
    const p=world(h,3,1);
    close(p.x,last.p[0]); close(p.z,last.p[2]); close(back(h,3,1),last.p[1]);
  }
});

test('walk up the sleeping flank without the root, and arrive from the Old Dam sling under a leaf',()=>{
  const dt=1/30;
  for(const t of [2180,525,1300,1700]) {
    let h=hillAt(t*1000);
    const g=ground(), me=beaver(), side=!h.walking, start=world(h,-16,3);
    if(side) me.place(start.x,groundHeight(start.x,start.z),start.z,h.yaw+Math.PI/2);
    else {
      const q=THROWS.find(q=>q.sling.id==='from-olddam')!;
      me.place(...q.from,q.yaw); me.sitIn(q);
    }
    let opened=false;
    for(let i=1;i<=(side?78:480);i++) {
      const next=hillAt((t+i*dt)*1000);
      g.walk.hillNow=next;
      me.carryOnHill(h,next,dt); h=next;
      const yaw=side?h.yaw+Math.PI/2:Math.atan2(h.x-me.at.x,h.z-me.at.z);
      me.step(dt,{x:0,y:1},yaw,g);
      if(me.state==='slung' && me.slung!.t>=1.1) {
        me.jump(); me.jumpRelease(); opened=me.leaf;
      }
      if(opened && !me.inAir) break;
    }
    assert.equal(opened,!side);
    close(me.at.y,hillFloor(h,me.at));
    assert.ok(me.at.y>h.y+22 && !me.inAir && !me.leaf);
  }
});

test('a running jump from the top of the Old Dam can catch the passing root',()=>{
  for(const dt of [1/20,1/60]) {
    const g=ground(), me=beaver(), t=909000;
    g.walk.add([WEST],DAM_SOLIDS);
    const target=world(hillAt(t+2800),23,0);
    const a=Math.atan2(target.x-OLD_DAM.x,target.z-OLD_DAM.z),yaw=Math.PI+a;
    me.place(...oldDamPoint(a,103.5),yaw);
    let h=hillAt(t),landed=false;
    for(let i=0;i<6/dt;i++) {
      if(i===Math.ceil(.67/dt)) { me.jump(); assert.ok(me.inAir); }
      const next=hillAt(t+(i+1)*dt*1000);
      g.walk.hillNow=next;
      me.carryOnHill(h,next,dt); h=next;
      me.step(dt,{x:0,y:1},landed?h.yaw-Math.PI/2:yaw,g);
      if(!landed && i*dt>.7 && !me.inAir) {
        close(me.at.y,hillFloor(h,me.at));
        landed=true;
      }
    }
    assert.ok(landed && me.at.y>h.y+22);
  }
});

test('the root is walkable at each bed and at speed, with real feet, also at 20 Hz',()=>{
  for(const t of [2180,525,1300,2256,2293,912]) for(const dt of [1/60,1/20]) {
    const g=ground(), me=beaver();
    let h=hillAt(t*1000);
    const a=world(h,25,0);
    me.place(a.x,groundHeight(a.x,a.z),a.z,h.yaw-Math.PI/2);
    for(let i=1;i<=4.4/dt;i++) {
      const next=hillAt((t+i*dt)*1000);
      g.walk.hillNow=next;
      me.carryOnHill(h,next,dt); h=next;
      me.step(dt,{x:0,y:1},h.yaw-Math.PI/2,g);
    }
    assert.ok(me.at.y>h.y+22,`time ${t} at ${dt}: ${JSON.stringify(local(h,me.at))} height ${me.at.y-h.y}`);
    assert.ok(!me.inAir);
    me.sitting=true;
    for(let i=1;i<=80;i++) {
      const next=hillAt((t+4.4+i*dt)*1000);
      g.walk.hillNow=next;
      me.carryOnHill(h,next,dt);h=next;
      me.step(dt,{x:0,y:0},0,g);
      close(me.at.y,hillFloor(h,me.at),.01);
    }
    assert.equal(me.mode,'sit');
    me.jump(); assert.ok(me.inAir);
  }
});

test('the draught clears a visitor on the exact landing spot before the sole comes down',()=>{
  for(let i=0;i<132;i++) {
    const t=2228+Math.floor(i/44)*800+(i%44)*8, f=hillAt((t+4)*1000).feet[i%4];
    const p={x:f.target.x,z:f.target.z,y:0};
    for(let j=0;j<=120;j++) {
      const h=hillAt((t+j*.05)*1000);
      p.y=groundHeight(p.x,p.z);
      breeze(h,p,.05);
    }
    assert.ok(Math.hypot(f.target.x-p.x,f.target.z-p.z)>4,`step ${i}`);
  }
});

test('the belly can fold without catching a visitor underneath it at any bed',()=>{
  for(const start of [2580,3380,4180]) {
    const steps=Array.from({length:401},(_,i)=>hillAt(start*1000+i*50));
    for(const x of [-10,-4,0,4,10]) for(const z of [-14,-6,0,6,14]) {
      const me=beaver(),g=ground(),p=world(steps[0],x,z);
      me.place(p.x,groundHeight(p.x,p.z),p.z,0);
      for(let i=1;i<steps.length;i++) {
        const h=steps[i];g.walk.hillNow=h;
        me.carryOnHill(steps[i-1],h,.05);
        me.step(.05,{x:0,y:0},0,g);
        const q=local(h,me.at), r=Math.hypot(q.x/15,q.z/19);
        const belly=h.y+10.7-5.2*Math.sqrt(Math.max(0,1-r*r));
        assert.ok(r>=1 || me.at.y+1.1<belly || me.at.y>=hillFloor(h,me.at)-.1);
      }
    }
  }
});

test('only a slap on the head gets a look, three give one sneeze and throw a nose rider',()=>{
  const t=2260000,h=hillAt(t), me=beaver(), face=new Whiskers();
  const set=(x:number,z:number)=>{const a=world(h,x,z);me.place(a.x,back(h,x,z),a.z,0);};
  set(0,0); me.mode='slap'; face.step(0,h,me,[]);assert.equal(face.look,0);
  set(-1,22);
  for(let i=1;i<=3;i++) {
    me.mode='stand';face.step(i-.4,h,me,[]);
    me.mode='slap';face.step(i,h,me,[]);
    face.step(i+.32,h,me,[]);
    assert.equal(face.side,-1);assert.ok(face.look>0);assert.equal(me.inAir,false);
  }
  assert.ok(face.step(4.3,h,me,[]));assert.ok(me.inAir);assert.ok(me.vel.y>14);
  assert.ok(!face.step(4.4,h,me,[]));
  assert.ok(face.sniff<0); // The recoil lasts longer than one frame.
  assert.ok(nearHill(me.at.toArray(),t)?.includes('riding'));
  assert.ok(nearHill([BEDS[0].x+24,0,BEDS[0].z],2180000)?.includes('asleep'));
  assert.equal(nearHill([0,0,0],t),undefined);
});
