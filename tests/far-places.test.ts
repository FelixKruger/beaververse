import test from 'node:test';
import assert from 'node:assert/strict';
import { FAR_PLACES, SLINGS } from '../shared/far-places.ts';
import { groundHeight as h, inWorld, type P3 } from '../shared/plan.ts';
import { oldDamPoint, wildWater } from '../shared/wilds.ts';
import { finish } from '../src/engine/slices.ts';
import { Mesh } from 'three';
import { Walk } from '../shared/walk.ts';
import * as land from '../shared/far-solids.ts';
import { answer, TOYS } from '../shared/far-toys.ts';
import { Me } from '../src/play/me.ts';
import { Places } from '../src/wilds/patches/places.ts';
import { allPatches } from '../src/wilds/patches/index.ts';
import { crossings, words } from '../src/wilds/patches/signs.ts';

function world() {
  const walk=new Walk(h), places=new Places();
  for(const patch of allPatches(places)) walk.add(patch.decks,patch.solids);
  const ground={walk,inside:inWorld,water:(x:number,z:number)=>wildWater(x,z,h(x,z)),springs:true,gravity:1};
  const noop=()=>{};
  const me=new Me({hop:noop,land:noop,launch:noop,slap:noop,splash:noop});
  function step(yaw:number,push:number){
    me.step(1/50,{x:0,y:push},yaw,ground);
    places.step(me,1/50,[]);
  }
  function follow(points:P3[]){
    for(const [x,y,z] of points){
      for(let i=0;i<800;i++){
        const dx=x-me.at.x,dz=z-me.at.z,d=Math.hypot(dx,dz);
        if(d<.22) break;
        step(Math.atan2(dx,dz),Math.min(.52,d*1.25));
      }
      assert.ok(Math.hypot(x-me.at.x,z-me.at.z)<.26 && Math.abs(y-me.at.y)<.64,
        'Wanted '+[x,y,z].map(Math.round)+' reached '+me.at.toArray().map(v=>v.toFixed(2)));
    }
  }
  return {walk,places,me,step,follow};
}
for(const name of ['CROSSING','MARSH','CREEK','SOUTH','PIER','WEST','EAST','STAIRS','OUTER','INNER','BOAT','JETTY','LADDER','ICE_RAMP','ROOF_STEPS'] as const) {
  test('Me can climb and return on '+name,()=>{
    const {me,follow}=world(),route=land[name].points;
    me.place(...route[0],0);
    follow(route); follow(route.slice().reverse());
  });
}
for(const [i,span] of [...land.ROPES,...land.RUNGS].entries()){
  test('Me crosses the windy span '+i,()=>{
    const {me,follow}=world();
    me.place(...span.points[0],0);follow(span.points);follow(span.points.slice().reverse());
  });
}
test('the repair follows the named logs, both ways, before drawing',()=>{
  const {me,places,walk,follow}=world();
  assert.equal(new Set(land.MENDS.map(m=>m.id)).size,52);
  const [x,,z]=oldDamPoint(.285);
  for(const count of [0,1,2,26,51,52,51,0]){
    places.mend(walk,count/52);
    assert.equal(places.dam.count,count);
    assert.equal(walk.floor(x,z,15).y>=14.9,count===52);
  }
  places.mend(walk,1);
  me.place(...land.WEST.points[0],0);
  follow([...land.WEST.points,oldDamPoint(.235),...land.EAST.points.slice().reverse()]);
});
test('the third plank lets Me down into the room and the river lets Me out',()=>{
  const {me,walk,places,step}=world(),[x,y,z]=land.HATCH;
  me.place(x,y,z,0);
  places.setDoor(walk,true);
  for(let i=0;i<90;i++) step(0,0);
  assert.equal(me.at.y,land.ROOM.points[0][1]);
  for(let i=0;i<190;i++) step(-Math.PI/4,1);
  assert.ok(Math.hypot(me.at.x-x,me.at.z-z)>5);
  places.setDoor(walk,false);
  assert.equal(walk.floor(x,z,y).y,y);
});
test('one flight to the top of the grove with only air steering',()=>{
  const {me,step}=world(),base=land.CAPS[0];
  me.place(base.x,base.y,base.z,0);
  for(const cap of land.CAPS.slice(1,5)) {
    let hit=false;
    for(let i=0;i<151&&!hit;i++){
      const dx=cap.x-me.at.x,dz=cap.z-me.at.z;
      const x=1.6*dx-me.vel.x,z=1.6*dz-me.vel.z;
      step(Math.atan2(x,z),Math.min(1,Math.hypot(x,z)));
      hit=Math.abs(me.at.y-cap.y)<.1&&Math.hypot(dx,dz)<cap.r&&(me.vel.y>14||!me.inAir);
    }
    assert.ok(hit,'missed cap '+cap.x);
  }
  assert.ok(!me.inAir);
});
test('the first cap throws a running Me and releases spores',()=>{
  const {me,step,places}=world(),c=land.CAPS[0];
  me.place(c.x,h(c.x,c.z+2.5),c.z+2.5,Math.PI);
  let top=-10,spores=false;
  for(let i=0;i<150;i++){
    step(Math.PI,.55); top=Math.max(top,me.at.y);
    spores ||= places.pulse.has('spores');
  }
  assert.ok(spores&&top>7,'height '+top);
});
for(const place of FAR_PLACES) {
  test('Me can approach and leave '+place.id,()=>{
    const {x,z,id,r}=place,{me,step,walk}=world();
    const socket=land.SOCKETS[id];
    for(const p of Object.values(socket)) assert.ok(p.every(Number.isFinite));
    const [a,b,c]=id==='ice-pond'?socket.land:id==='fish-bowl'?socket.start:socket.giver;
    assert.ok(Math.abs(walk.floor(a,c,b).y-b)<.08,'unsupported socket at '+id);
    // Approach the edge from the ground, through the normal collisions. Reverse direction to leave.
    let success=false;
    for(let i=0;i<8&&!success;i++){
      const a=i*Math.PI/4,u=x+Math.sin(a)*(r+2),v=z+Math.cos(a)*(r+2);
      const floor=walk.floor(u,v,h(u,v)).y;
      if(!inWorld(u,v)) continue;
      me.place(u,floor,v,a+Math.PI);
      for(let j=0;j<105;j++)step(a+Math.PI,.68);
      if(Math.hypot(x-me.at.x,z-me.at.z)>=r)continue;
      const was=me.at.clone();
      for(let j=0;j<130;j++)step(a,.73);
      success=me.at.distanceTo(was)>3 && Math.hypot(me.at.x-x,me.at.z-z)>r;
    }
    assert.ok(success);
  });
}
test('shared feet cover every patch, and every body can change mood in a single painted mesh',()=>{
  const play=new Places(), patches=allPatches(play);
  assert.equal(new Set(patches.map(p=>p.id)).size,patches.length);
  for(const [id,{decks,solids}] of Object.entries(land.FOOTING)) {
    const patch=patches.find(p=>p.id===id);
    assert.equal(patch?.decks,decks);
    assert.equal(patch?.solids,solids);
  }
  for(const [id,at] of Object.entries(land.PEOPLE)){
    const p=patches.find(p=>p.id==='folk-'+id)!;
    const part=finish(p.build()),m=play.props.get(id);
    assert.ok(m instanceof Mesh);
    assert.deepEqual(m.position.toArray(),at);
    assert.ok(m.geometry.index.count/3<3270,id);
    const poses=new Set();
    for(const mood of ['waiting','talking','pleased'] as const) {
      play.moods.set(id,mood);part.tick!(.02,.21);
      poses.add(m.scale.y);
    }
    assert.equal(poses.size,3,id);
  }
});
test('standing still rings a bell once, then stepping away rearms it',()=>{
  const {me,places}=world(),[x,y,z]=TOYS.find(t=>t.id==='cloud-bells')!.at;
  me.place(x,y,z,0);
  let notes=0;
  const wait=()=>{for(let i=0;i<180;i++)places.step(me,.02,[],()=>notes++);};
  wait();assert.equal(notes,1);
  me.at.x+=10;wait();me.at.x-=10;wait();assert.equal(notes,2);
});
test('one sign at every sling and a complete set of responding toys',()=>{
  for(const {from:[x,z]} of SLINGS)assert.ok(crossings.some(([a,b])=>Math.hypot(x-a,z-b)<2));
  for(const [,,...arrows] of crossings)for(const [id] of arrows)assert.ok(words[id]);
  assert.equal(new Set(TOYS.map(t=>t.id)).size,28);
  for(const toy of TOYS){
    assert.equal(TOYS.filter(t=>t.zone===toy.zone).length,4);
    const [x,y,z]=toy.at,me={x:x-1,y,z};
    assert.equal(h(x,z),y);
    assert.equal(answer(toy,me,toy.on,[]),1);
    assert.equal(answer(toy,me,toy.on,[{x:x+1,y,z}]),toy.pair?2:1);
    assert.equal(answer(toy,{x:x+9,y,z},toy.on,[]),0);
  }
});
