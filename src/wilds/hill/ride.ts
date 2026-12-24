import { Walk, type Floor } from '../../../shared/walk.ts';
import { groundHeight } from '../../../shared/plan.ts';
import { back, hillFloor, local, ride, type Hill } from '../../../shared/hill.ts';
import { palmFloor, type PalmAt } from '../../../shared/palm.ts';
import type { Me } from '../../play/me.ts';
import type { Other } from '../../play/others.ts';

// A moving floor, outside the static grid. The ground beneath stays open.
export class HillWalk extends Walk {
  hillNow?: Hill;
  /** Paws held out open, by somebody at the nest. */
  paws: PalmAt[] = [];
  constructor() { super(groundHeight); }
  override floor(x:number,z:number,y:number,step=.55): Floor {
    let f = super.floor(x,z,y,step);
    const h = this.hillNow;
    for (const p of this.paws) {
      const top = palmFloor(p,x,z);
      if (top!==null && top>f.y-.2 && top<=y+(step===1.2 ? 9 : 3.4)) f={y:top,on:'wood'};
    }
    if (!h || Math.abs(x-h.x)>29 || Math.abs(z-h.z)>29) return f;
    const q = local(h,{x,z}), top = back(h,q.x,q.z);
    // A root is a little steeper than a stair. Also lift the following
    // camera when looking down the slope.
    if (top>f.y && top<=y+(step===1.2 ? 9 : Math.max(.82,step))) return {y:top,on:'wood'};
    return f;
  }

  override slide(x:number,z:number,y:number,r=.34,tall=1.1): [number,number] {
    const h = this.hillNow;
    if (h && h.awake>.25 && Math.abs(x-h.x)<25 && Math.abs(z-h.z)<25 && Math.abs(y-hillFloor(h,{x,z}))>.82) {
      for (const foot of h.feet) {
        if (y>foot.y+11) continue;
        const dx=x-foot.x, dz=z-foot.z, d=Math.hypot(dx,dz), safe=3.7+r;
        if (d<safe) {
          x=foot.x+safe*(d ? dx/d : 1);
          z=foot.z+safe*(d ? dz/d : 0);
        }
      }
    }
    return super.slide(x,z,y,r,tall);
  }
}

// A sleeping page sends no more steps. Move its last interpolation
// target along with the sleeper until the room hears from it again.
export function carrySleeper(from:Hill,to:Hill,o:Pick<Other,'seen'|'at'|'yaw'>):void {
  const last=o.seen.at(-1);
  if (!last) { o.yaw=ride(from,to,o.at,o.yaw); return; }
  const [x,y,z]=last.p, p={x,y,z};
  last.yaw=ride(from,to,p,last.yaw);
  last.p=[p.x,p.y,p.z];
}

// Slaps are already poses in the ordinary movement stream. Only the
// reaction needs a memory, never the animal's route, height or gait.
export class Whiskers {
  private down = new WeakSet<object>();
  private last = -Infinity;
  private count = 0;
  private sneeze = -Infinity;
  private fired = false;
  look = 0;
  side = 1;
  sniff = 0;
  step(now:number, h:Hill, me:Me, others:Iterable<Other>): boolean {
    const see = (body: Pick<Me,'mode'|'at'>) => {
      if (body.mode!=='slap') { this.down.delete(body); return; }
      if (this.down.has(body)) return;
      this.down.add(body);
      const q=local(h,body.at);
      if (q.z<14 || Math.abs(back(h,q.x,q.z)-body.at.y)>.85 || now<this.sneeze+2) return;
      this.side=q.x<0 ? -1 : 1;
      this.count=now-this.last<4 ? this.count+1 : 1;
      this.last=now;
      if (this.count>=3) { this.count=0; this.sneeze=now+1.25; this.fired=false; }
    };
    see(me);
    for (const o of others) if (!o.person.place) see(o);
    const age=now-this.last;
    this.look=Math.min(1,age*.72,Math.max(0,6-age));
    const t=now-this.sneeze;
    this.sniff=t<0 ? Math.max(0,1+t) : -Math.max(0,1-2*t);
    if (t<0 || this.fired || !Number.isFinite(t)) return false;
    const q=local(h,me.at);
    if (q.z>=20 && Math.abs(back(h,q.x,q.z)-me.at.y)<.65 && !me.inAir) {
      me.thrown(12);
      me.vel.x=12*Math.sin(h.yaw); me.vel.z=12*Math.cos(h.yaw);
    }
    this.fired=true;
    return true;
  }
}
