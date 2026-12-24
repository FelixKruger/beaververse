import { STUMP } from '../../../shared/far-solids.ts';
import { Kit } from '../../engine/kit.ts';
import { cut, dark, egg, moss, ring, sides, site, wood, type Yard } from './joinery.ts';
import type { Places } from './places.ts';

function* stump(y:Yard) {
  const {k}=y,{x,y:b,z}=STUMP;
  k.log([x,b-2.76,z],[x,b-.04,z],2.5,2.08,dark,15);
  k.log([x,b-.1,z],[x,b,z],1.94,1.89,cut,15);
  for(let i=0;i<11;i++){
    const a=i*2.4;
    ring(k,x,b,z,.2+i*.148,.017,wood);
    k.log([x+Math.sin(a)*1.85,b-.31,z+Math.cos(a)*1.85],[x+Math.sin(a)*4,b-2.3,z+Math.cos(a)*4],.52,.18,dark);
    egg(k,x+Math.sin(a)*2,b-.13,z+Math.cos(a)*2,.37,.21,.48,moss);
    yield;
  }
  k.tube([[x+1,b-1,z],[x+1.78,b+1.73,z],[x+2.84,b+2.15,z]],t=>.34-.31*t,wood);
  egg(k,x+2.87,b+2.26,z,.44,.19,.12,moss);
}
function* bench({k}:Yard){
  k.at(-36,-13.12,638,0,()=>{
    for(const s of sides){
      k.board(s*1.38,-.17,0,.24,1.36,.74,dark);
      k.board(s*1.38,.57,-.48,.21,1.18,.18,wood);
    }
    for(let i=0;i<3;i++)k.board(0,-.075,-.38+i*.4,3.66,.15,.38,cut);
    k.board(0,.86,-.53,3.6,.57,.21,wood);
  });
}
function* whale(y:Yard){
  const q=new Kit(), skin='#424867';
  egg(q,0,0,0,18,5.1,5.4,skin,14);egg(q,6,-2.12,0,11,3.15,5.03,'#a0acae',10);
  q.tube([[-9,0,0],[-17,.47,0],[-21,4.7,0]],t=>4-2.66*t,{color:skin});
  for(const s of sides){
    egg(q,-21.6,4.6,4*s,3.7,1.13,5.26,skin);
    egg(q,1,-1.4,s*6,4.1,.84,3.27,skin);
    egg(q,10,.31,4.49*s,.34,.36,.36,dark);
  }
  const w=y.piece(q,[0,-44,704],'cloud-whale');
  y.updates.push((_,t)=>{
    const a=(t+9)%54;w.visible=a<27;
    w.position.set(a*6-96,-66+34*Math.sin(a*.116),699+8*Math.cos(a*.28));w.rotation.z=Math.cos(a*.116)*.42;
  });
}
export function drop(p:Places){return [
  site(p,'last-stump',stump,315),site(p,'drop-bench',bench),
  site(p,'whale',whale,118,32,[0,-44,704]),
];}
