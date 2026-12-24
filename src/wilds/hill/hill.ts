import { Group } from 'three';
import type { BufferGeometry, Mesh } from 'three';

import { hillAt, type Hill } from '../../../shared/hill.ts';
import { tier } from '../../engine/quality.ts';
import { carved } from '../../engine/ready.ts';
import { sliced } from '../../engine/slices.ts';
import type { Stage } from '../../engine/stage.ts';
import type { Me } from '../../play/me.ts';
import type { Other } from '../../play/others.ts';
import type { Sound } from '../../play/sound.ts';
import { face, leg, shell } from './animal.ts';
import { carrySleeper, HillWalk, Whiskers } from './ride.ts';
import { dressed, palette, pose, Skin } from './skin.ts';

import { flowers, wood } from './wood.ts';
import { shade } from './shade.ts';

/** One of its two skins. Pure numbers, so a pair of hands can carve it away from the page. */
export function* hillShape(far:boolean,low:boolean):Generator<void,BufferGeometry> {
  const k=new Skin(far);
  shell(k); yield;
  for(let i=0;i<4;i++){ leg(k,i); yield; }
  face(k); yield;
  yield* wood(k,low);
  return k.shape();
}

export async function growHill() {
  const low=tier==='low', [near,far]=await Promise.all([false,true].map(async far=>
    await carved({name:'hill/'+(far?'far':'near'),args:[low?1:0]}) ?? sliced(hillShape(far,low))));
  const bones=palette();
  return sliced((function*(){ return new WalkingHill(dressed(near,bones),dressed(far,bones),bones,yield* flowers()); })());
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
  async prepare(stage:Stage):Promise<void> {
    await stage.prepare(this.group);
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
