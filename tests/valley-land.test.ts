import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DataUtils, Vector3 } from 'three';
import { FAR_PLACES, GREENS, LOTS } from '../shared/far-places.ts';
import { groundHeight, outskirts } from '../shared/plan.ts';
import { auroraAt, brink, forest, lakeLevel, OLD_LAKE, reserved, roadDistance, RUNS, TRAILS, wildWater, WORLD, zoneAt, ZONES } from '../shared/wilds.ts';
import { sculptValley, TILE } from '../src/wilds/relief.ts';
import { river } from '../src/wilds/river.ts';
import { Walk } from '../shared/walk.ts';

test('the northern lights share one date and fade into the neighbouring valleys', () => {
  const day=86400000;
  assert.equal(auroraAt(-217,505,3*day),1);
  assert.equal(auroraAt(-217,505,4*day-1),1);
  assert.equal(auroraAt(-217,505,4*day),0);
  assert.equal(auroraAt(0,220,3*day),0);
  assert.equal(auroraAt(-120,500,3*day),.5);
});

test('all seven roads have a gentle continuous grade, including the fords and the joins', () => {
  for (const line of TRAILS) {
    let count = 0, gentle = 0;
    for (let i = 1; i < line.length; i++) {
      const [x,z] = line[i-1], [a,b] = line[i];
      const d = Math.hypot(a-x,b-z), n = Math.ceil(5*d);
      const y = (t: number) => groundHeight(x+(a-x)*t/n,z+(b-z)*t/n);
      for(let j=1; j<=n; j++) {
        const grade = Math.abs(y(j)-y(j-1))*n/d;
        assert.ok(grade <= .6, `steep grade ${grade} near ${x},${z}`);
        if (grade < .4) gentle++;
        count++;
      }
    }
    assert.ok(gentle/count>.95);
  }
});

test('every home site stays dry and usable across its rotated footprint', () => {
  for (const p of LOTS) {
    const y = groundHeight(p.x,p.z), c = Math.cos(p.yaw), s = Math.sin(p.yaw);
    for(let u=-8; u<=8; u++) for(let v=-6; v<=6; v++) {
      const x=p.x+u*c+v*s, z=p.z+v*c-u*s, h=groundHeight(x,z);
      assert.equal(wildWater(x,z,h,true),null);
      // Two corners near town are inside the existing blend between town and valley heights.
      assert.ok(Math.abs(h-y)<.25,p.id);
    }
  }
});

test('the water level rises continuously from the puddle and the river ends at its carved lip', () => {
  const {x,z,puddle,full}=OLD_LAKE;
  for (const t of [0,.25,.5,.75,1]) {
    const h=wildWater(x,z,groundHeight(x,z),t);
    assert.equal(h,lakeLevel(t));
    assert.ok(Math.abs(h!-(puddle*(1-t)+full*t))<1e-6);
  }
  assert.equal(wildWater(x,z,0,false),null);
  assert.equal(wildWater(x,z,0,true),null);
  assert.equal(full,-3.2);
  assert.equal(wildWater(-2,282,groundHeight(-2,282),1),full);
  assert.equal(wildWater(-8,206,groundHeight(-8,206),1),null);
  for (const line of RUNS) for(const [a,b,y] of line) {
    if(b>brink(a)) continue;
    assert.ok(groundHeight(a,b)<y-.08,`dry river at ${a},${b}`);
    assert.notEqual(wildWater(a,b,groundHeight(a,b)),null);
  }
  for (let x=-10; x<=14; x++) {
    const z=brink(x)+5;
    assert.equal(groundHeight(x,z),WORLD.below);
    assert.equal(wildWater(x,z,WORLD.below),null);
  }
});

test('the rendered river meets the shared water height across the curved lip', () => {
  const mesh = river(), p = mesh.geometry.getAttribute('position'), flow = mesh.geometry.getAttribute('course');
  let wet = 0;
  for (let i=0; i<p.count; i++) {
    if (flow.getW(i)!==0 || p.getZ(i)<600) continue;
    const x = p.getX(i), z = brink(x);
    if (Math.abs(z-p.getZ(i))>.001) continue;
    const y = wildWater(x,z,WORLD.below);
    if (y===null) continue;
    assert.ok(Math.abs(y-p.getY(i))<.01);
    wet++;
  }
  assert.ok(wet>=60);
  mesh.geometry.dispose();
  mesh.material.dispose();
});

test('the same forest on every machine, with room for people and homes', () => {
  const all=[...forest()];
  assert.deepEqual(all,[...forest()]);
  assert.ok(all.length>2000);
  assert.equal(new Set(all.map(t => t.species)).size,5);
  for(const {id} of ZONES) assert.ok(all.some(t=>t.zone===id));
  for (const [x,z,r] of [[40,206,7],[-226,494,5]]) {
    assert.ok(reserved(x+r-.01,z));
    assert.ok(all.every(t => Math.hypot(x-t.x,z-t.z) >= r+t.solid.r));
  }
  for (const t of all) {
    const {x,z,solid}=t;
    assert.equal(groundHeight(x,z),t.y);
    assert.ok(roadDistance(x,z)-solid.r>=4);
    assert.ok(GREENS.every(([a,b])=>Math.hypot(x-a,z-b)>45));
    assert.ok(FAR_PLACES.every(p=>Math.hypot(x-p.x,z-p.z)>p.r+solid.r));
  }
  const walk = new Walk(groundHeight), {x,y,z,solid}=all[0];
  walk.add([],[solid]);
  assert.notDeepEqual(walk.slide(x,z,y),[x,z]);
  walk.remove([],[solid]);
  assert.deepEqual(walk.slide(x,z,y),[x,z]);
});

test('the wood at the edge of town stands on the ground too', () => {
  const all=[...outskirts()];
  assert.ok(all.length>60);
  for(const t of all) {
    assert.equal(groundHeight(t.x,t.z),t.y);
    assert.ok(roadDistance(t.x,t.z)-t.solid.r>=4);
    assert.ok(Math.max(Math.abs(t.x),Math.abs(t.z))>=97.5);
    assert.ok(FAR_PLACES.every(p=>Math.hypot(t.x-p.x,t.z-p.z)>p.r+t.solid.r));
  }
});

test('at least a third of each part is open even counting the spread of crowns', () => {
  const shade = new Set<number>();
  const spread = { pine:3, maple:3.6, birch:3.6, oak:5.5, snag:3.3 };
  for(const t of forest()) {
    const r=t.size*spread[t.species];
    for(let x=Math.ceil((t.x-r)/4); x<=(t.x+r)/4; x++) for(let z=Math.ceil((t.z-r)/4); z<=(t.z+r)/4; z++) {
      if(Math.hypot(x*4-t.x,z*4-t.z)<=r) shade.add(x*1024+z);
    }
  }
  const areas = new Map(ZONES.map(({id})=>[id,{total:0,open:0}]));
  for(let x=-75; x<=75; x++) for(let z=25; z<160; z++) {
    const part=areas.get(zoneAt(x*4,z*4)!)!;
    part.total++;
    if(!shade.has(x*1024+z)) part.open++;
  }
  for(const [id,{total,open}] of areas) assert.ok(open*3>total,id+' '+open+'/'+total);
});

test('neighbouring worker tiles have the same height, slope and cover at their seam', () => {
  const a=sculptValley(-TILE,192), b=sculptValley(0,192);
  for(let j=0;j<=TILE;j++) {
    const i=j*(TILE+1);
    for(const channel of ['relief','dye']) {
      const read=(g: typeof a, k: number) => new Vector3().fromBufferAttribute(g.getAttribute(channel),k).toArray().concat(g.getAttribute(channel).getW(k));
      assert.deepEqual(read(a,i+TILE),read(b,i));
    }
    const h=DataUtils.fromHalfFloat(b.getAttribute('relief').getX(i));
    assert.ok(Math.abs(h-groundHeight(0,192+j))<.02);
  }
});
