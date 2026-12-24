import { Vector3, type Object3D } from 'three';
import { CAPS, CROSSING, OPEN_BRIDGE, Repair } from '../../../shared/far-solids.ts';
import { TOYS, answer, type Paw, type Trigger } from '../../../shared/far-toys.ts';
import type { Me } from '../../play/me.ts';
import type { Walk } from '../../../shared/walk.ts';

// One instance per valley. Quest state can be replayed before any of the drawings arrive.
export class Places {
  readonly at=new Vector3();
  readonly dam=new Repair();
  lit=false;
  private open=false;
  get door(){return this.open;}
  setDoor(walk:Walk,open:boolean){
    if(this.open===open) return;
    this.open=open;
    walk.remove(open?[CROSSING]:OPEN_BRIDGE);
    walk.add(open?OPEN_BRIDGE:[CROSSING]);
  }
  fill=0;
  readonly moods=new Map<string,'waiting'|'talking'|'pleased'>();
  readonly props=new Map<string,Object3D>();
  readonly pulse=new Map<string,number>();
  private still=0;
  private contact='';
  private spring=-1;
  mend(walk:Walk,fraction:number){this.dam.set(walk,fraction);}
  respond(id:string,power:number){this.pulse.set(id,power);}
  step(me:Me,dt:number,others:Iterable<{at:Paw}>,note?:(at:Paw,power:number)=>void){
    this.at.copy(me.at);
    for(const [id,p] of this.pulse) if(p<=dt) this.pulse.delete(id); else this.pulse.set(id,p-dt);
    if(me.state!=='free'||me.at.z<65) return;
    const {x,y,z}=me.at;
    const cap=CAPS.findIndex(c=>Math.abs(c.y-y)<.13 && Math.hypot(c.x-x,c.z-z)<c.r);
    if(cap>=0 && !me.inAir && !me.inWater && (cap!==this.spring || cap!==4)){
      this.respond('spores',1);
      this.spring=cap;
      if(cap!==4) me.hop(15.4);
    }
    if(cap<0 && !me.inAir) this.spring=-1;
    this.still=me.speed<.15 && !me.inAir ? this.still+dt : 0;
    const action:Trigger=me.inWater?'swim':me.mode==='slap'?'slap':me.inAir?'jump':this.still>.9?'still':'pass';
    let contact='';
    for(const toy of TOYS){
      if(toy.on!==action || (action==='pass' && me.speed<1)) continue;
      const strength=answer(toy,me.at,action,company(others));
      if(!strength) continue;
      contact=toy.id;
      if(this.contact===contact || this.pulse.has(contact)) continue;
      this.respond(contact,strength);
      if(toy.kind==='drum'||toy.kind==='bell') note?.(me.at,strength);
      if(toy.kind==='drum' && !me.inAir) me.hop(9+strength*2);
    }
    this.contact=contact;
  }
}
function* company(others:Iterable<{at:Paw}>){for(const o of others) yield o.at;}
