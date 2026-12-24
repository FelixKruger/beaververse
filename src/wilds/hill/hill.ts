import { BackSide, Group, Mesh } from 'three';
import { hillAt, type Hill } from '../../../shared/hill.ts';
import { tier } from '../../engine/quality.ts';
import type { Stage } from '../../engine/stage.ts';
import type { Me } from '../../play/me.ts';
import type { Other } from '../../play/others.ts';
import type { Sound } from '../../play/sound.ts';
import { face, leg, shell } from './animal.ts';
import { carrySleeper, HillWalk, Whiskers } from './ride.ts';
import { palette, pose, Skin } from './skin.ts';
import { flowers, wood } from './wood.ts';
import { shade } from './shade.ts';

function* build(far:boolean,bones:ReturnType<typeof palette>) {
  const k=new Skin(far);
  shell(k); yield;
  for(let i=0;i<4;i++){ leg(k,i); yield; }
  face(k); yield;
  yield* wood(k,tier==='low');
  return k.mesh(bones);
}

export function* growHill() {
  const bones=palette(), near=yield* build(false,bones), far=yield* build(true,bones);
  return new WalkingHill(near,far,bones,yield* flowers());
}

export class WalkingHill {
  readonly group=new Group();
  readonly body=new Group();
  private readonly shadow=shade();
  private readonly whiskers=new Whiskers();
  private readonly near:Mesh;
  private readonly far:Mesh;
  private readonly bones:ReturnType<typeof palette>;
  private readonly beds:{mesh:Mesh;open:(bed:number,since:number)=>void};
  current?:Hill;
  constructor(near:Mesh,far:Mesh,bones:ReturnType<typeof palette>,beds:WalkingHill['beds']) {
    this.near=near; this.far=far; this.bones=bones; this.beds=beds;
    this.body.add(near,far);
    this.group.add(this.body,beds.mesh,this.shadow.mesh,this.shadow.dust);
    this.group.name='Walking hill';
  }
  // compileAsync only sees colour materials. Include the bent depth
  // pass, then upload one mesh per frame. Submit two triangles beyond
  // the far plane so the driver also finishes linking the first draw.
  async prepare(stage:Stage):Promise<void> {
    const depth=this.near.customDepthMaterial!;
    depth.side=BackSide;
    const pass=new Mesh(this.near.geometry,depth);
    this.group.add(pass);
    await stage.prepare(this.group);
    this.group.remove(pass);
    const parts=[this.near,this.far,this.beds.mesh,this.shadow.mesh,this.shadow.dust];
    for(const part of parts) part.visible=false;
    this.group.position.x=10000;
    stage.scene.add(this.group);
    for(const part of parts) {
      const cull=part.frustumCulled;
      part.visible=true; part.frustumCulled=false;
      part.geometry.setDrawRange(0,6);
      await new Promise(requestAnimationFrame);
      part.geometry.setDrawRange(0,Infinity);
      part.frustumCulled=cull; part.visible=false;
    }
    this.group.removeFromParent();
    this.group.position.x=0;
    this.group.visible=false;
  }
  step(now:number,dt:number,walk:HillWalk,me:Me,others:ReadonlyMap<string,Other>,sound:Sound) {
    const h=hillAt(now), was=this.current ?? h;
    this.group.visible=true;
    walk.hillNow=this.current=h;
    me.carryOnHill(was,h,dt);
    const distance=Math.hypot(me.at.x-h.x,me.at.z-h.z);
    const close=distance<(tier==='low'?96:146)+(this.near.visible?8:0);
    this.near.visible=close; this.far.visible=!close;
    this.beds.mesh.visible=distance<170;
    this.shadow.step(h,distance);
    this.body.position.set(h.x,h.y,h.z);
    this.body.rotation.y=h.yaw;
    for(const o of others.values()) if(o.person.naps && !o.person.place) carrySleeper(was,h,o);
    const sneeze=this.whiskers.step(now/1000,h,me,others.values());
    pose(this.bones,h,this.whiskers);
    if(distance<170) this.beds.open(h.bed,h.since);
    if(distance>80) return;
    if(sneeze) sound.hill([h.x,h.y+9,h.z],'sneeze');
    if(h.awake===0 && h.time%16<was.time%16) sound.hill([h.x,h.y+15,h.z],'snore');
    if(h.walking) for(const [i,f] of h.feet.entries()) if(f.age<was.feet[i].age) sound.hill([f.x,f.y,f.z],'foot');
  }
}
