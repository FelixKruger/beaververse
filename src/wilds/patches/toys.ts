import { TOYS, type Toy } from '../../../shared/far-toys.ts';
import { Kit } from '../../engine/kit.ts';
import { lite, cut, dark, egg, fire, gold, moss, ring, sides, site, tau, white, wood, type Yard } from './joinery.ts';
import type { Places } from './places.ts';

function* make(y:Yard,toy:Toy) {
  const {k,play}=y,{kind,id,zone,at:[x,h,z]}=toy;
  const skin=zone==='whitetooth'?white:zone==='sogwood'?{color:'#72e1c4'}:zone==='redleaf'?{color:'#eb4821'}:gold;
  let pivot=0;
  k.at(x,h,z,0,()=>{
    if(kind==='bell'){
      pivot=2.85;
      for(const s of sides) k.log([s*1.4,-.65,0],[s*1.14,3,0],.21,.14,dark);
      k.log([-1.6,2.9,0],[1.6,2.9,0],.18,.13,wood);
    } else if(kind==='well'||kind==='drum'){
      pivot=1;
      k.turned([[.94,-.48],[.84,.06],[.88,.96],[.69,.96],[.6,.12],[0,.12]],wood,12);
      for(const b of [.23,.82]) ring(k,0,b,0,.88,.055,cut);
    } else if(kind==='balance'||kind==='fan'){
      pivot=kind==='fan'?2.65:.65;
      k.log([0,-.62,-.34],[0,pivot+.07,-.34],.42,.19,dark);
    } else for(let i=0;i<6;i++) egg(k,Math.sin(i)*.57,.15,Math.cos(i)*.57,.55,.48,.42,moss);
  });
  yield;
  const q=new Kit(92);
  if(kind==='balance') {
    q.log([-2.4,0,0],[2.4,0,0],.26,.24,wood);
    for(const s of sides) egg(q,s*2,.26,0,.44,.19,.45,skin);
  } else if(kind==='bell') {
    q.turned([[.06,0],[.38,-.3],[.5,-.93],[.7,-1.14],[.69,-1.23],[.58,-1.24],[.35,-.7]],gold);
    egg(q,0,-1.26,0,.19,.22,.19,fire);
  } else if(kind==='well'){
    for(let i=0;i<6;i++) egg(q,Math.cos(i)*.3,i*.12,Math.sin(i)*.3,.18,.18,.18,i%2?fire:skin);
  } else if(kind==='drum'){
    q.turned([[.92,-.12],[.96,.03],[.89,.1],[0,.19]],cut);
    ring(q,0,.13,0,.48,.04,skin);
  } else if(kind==='flock'){
    for(let i=0;i<8;i++){
      for(const s of sides) q.tube([[Math.cos(i),.48+i*.08,Math.sin(i)],[Math.cos(i)+s*.38,.71+i*.08,Math.sin(i)]],t=>.105-.095*t,skin,5);
      if(i%2===1) yield;
    }
  } else if(kind==='reed'){
    for(let i=0;i<9;i++) {
      const u=i*.25-1,b=q.r(1,2.3);
      q.tube([[u,0,0],[u,b,.13]],.07,moss,5);egg(q,u,b,.13,.13,.36,.13,skin);
    }
  } else {
    for(let i=0;i<7;i++) q.at(0,0,0,0,()=>egg(q,0,.86,0,.32,.78,.1,i%2?white:skin),0,i*tau/7);
    egg(q,0,0,.14,.4,.4,.25,fire);
  }
  const m=y.piece(q,[x,h+pivot,z],id);
  y.updates.push(()=>{
    const p=play.pulse.get(id)??0, a=Math.sin(Math.PI*p)*(p>1?1.55:1);
    if(kind==='well'||kind==='flock') {m.position.y=h+pivot+3*a;m.rotation.y=p*2*tau;}
    else if(kind==='bloom'){m.position.y=h+.72+a;m.scale.setScalar(.3+.7*a);m.rotation.z=p*tau;}
    else if(kind==='drum') m.scale.y=1+a*2;
    else if(kind==='reed') m.rotation.x=a*1.22;
    else m.rotation.z=kind==='fan'?p*tau*2:Math.sin(p*tau)*a*(kind==='bell'?1:.32);
  });
}
export function surprises(play:Places){return TOYS.map(t=>site(play,t.id,y=>make(y,t),lite?32:42,2,t.at));}
