import { BOAT, CAPS, MARSH, PIER, here } from '../../../shared/far-solids.ts';
import { OLD_SHORE } from '../../../shared/far-places.ts';
import { groundHeight as h } from '../../../shared/plan.ts';
import { Kit } from '../../engine/kit.ts';
import { boards, cut, dark, egg, fire, moss, ring, rope, sides, site, tau, white, wood, type Yard } from './joinery.ts';
import type { Places } from './places.ts';

function* mushrooms(y:Yard) {
  const {k}=y;
  for(const [i,{x,y:top,z,r,rise}] of CAPS.entries()){
    const stalk={color:'#dfbfac',kind:'bark' as const,moss:.36}, light={color:'#7fffd1',kind:'glow' as const,glow:1.7};
    if(i) {
      k.tube([[x,top-rise-.5,z],[x+.51,top-rise*.66,z-.29],[x-.24,top-2,z],[x,top-.68,z]],t=>r*(.22+Math.pow(2*t-1,2)*.18),stalk,12);
      k.turned([[.18*r,-.94*r],[.45*r,-.84*r],[.25*r,-.76*r]],stalk,14,x,top,z);
    }
    const ink={color:['#fe8954','#e35b57','#ad5490','#cf3658','#a83b67','#f59155','#8550a0'][i],kind:'cloth' as const};
    k.turned([[.25*r,-.27*r],[.95*r,-.45*r],[r,-.4*r],[.93*r,-.21*r],[.66*r,-.047*r],[.36*r,.018],[0,.05]],ink,22,x,top,z);
    k.turned([[.1*r,-.34*r],[.75*r,-.52*r],[.96*r,-.46*r],[r,-.4*r]],light,22,x,top,z);
    yield;
    for(let j=0;j<24;j++){
      const a=j*tau/24,u=Math.sin(a)*r,v=Math.cos(a)*r;
      k.tube([[x+u*.24,top-r*.36,z+v*.24],[x+u*.72,top-r*.54,z+v*.72],[x+u*.98,top-r*.44,z+v*.98]],.055,white,4);
      if(j%2===0) {
        const t=j%4?.47:.76;
        egg(k,x+u*t,top-r*(j%4?.01:.105),z+v*t,r*.1,r*.052,r*.105,white);
      }
      if(j%8===7) yield;
    }
  }
}
function* sporesOnLanding(y:Yard){
  const cloud=new Kit();
  for(let i=0;i<52;i++) {
    const a=i*2.4,r=cloud.r(.4,3);
    egg(cloud,Math.cos(a)*r,cloud.r(-1,.8),Math.sin(a)*r,.044,.09,.044,fire,4);
  }
  const spores=y.piece(cloud,[0,0,0],'spores');
  let last=0, height=0;
  y.updates.push(()=>{
    const life=y.play.pulse.get('spores')??0;
    if(life>last){spores.position.copy(y.play.at);height=y.play.at.y;}
    spores.visible=life>0;spores.scale.setScalar(.56+.44*life);
    spores.position.y=height+life*4-3.67;spores.rotation.y=life;last=life;
  });
}
function* boat({k}:Yard) {
  const [x,y,z]=here('boat-tree');
  k.tube([[x,y-1,z],[x-.3,6,z+.15],[x,16,z],[x-1.8,22,z-.45]],t=>1.32-t*1.07,dark,11);
  for(const s of sides) {
    k.tube([[x,12,z],[x+3*s,14.6,z+2],[x+4*s,18,z+2.4]],t=>.5-.42*t,dark);
    k.log([x+.4*s,17,z],[x+4*s,20,z-2],.36,.06,dark);
    k.tube([[x,OLD_SHORE,z],[x+2.5*s,15.86,z+2],[x+3*s,14.6,z+2]],.066,rope);
    k.tube([[x+3*s,h(x+3*s,z+2),z+2],[x+3*s,2,z+2]],.058,cut);
    egg(k,x+3*s,1.94,z+2,.17,.53,.066,wood);
  }
  ring(k,x,OLD_SHORE,z,.79,.12,white);
  k.at(x,OLD_SHORE,z+2.2,0,()=>{
    k.board(0,-.13,0,5.4,.25,1.96,wood);
    for(const s of sides) for(let row=0;row<4;row++) {
      const r=.82+row*.14, b=row*.25-.32;
      k.tube([[-3.6,b+.5,0],[-2.2,b,s*r],[0,b-.08,s*r],[2.2,b,s*r],[3.6,b+.5,0]],.18,row===3?cut:wood,6);
    }
    k.board(1,.29,0,.56,.12,2.35,cut);
    k.lantern(2.45,.9,0,.74,0);
  });
  yield;
  yield* boards(k,BOAT,'coil');
}
function* marsh({k}:Yard){yield* boards(k,MARSH);}
function* frogs({k}:Yard){
  for(let i=0;i<12;i++) {
    const a=i*tau/12,[x,y,z]=here('flat-frog',Math.sin(a)*3.6,Math.cos(a)*3.6);
    egg(k,x,y,z,.75,.16,.74,moss);
    if(i%2===0){
      egg(k,x,y+.38,z,.44,.34,.43,'#95c64f');
      for(const s of sides) egg(k,x+s*.19,y+.61,z-(i>3&&i<9?-.27:.27),.087,.11,.086,dark);
    }
    yield;
  }
}
export function sogwood(p:Places){return [
  site(p,'toadstools',{fixed:mushrooms,moving:sporesOnLanding},415,20),
  site(p,'boat-tree',{fixed:boat},238),
  site(p,'moose-bridge',{fixed:marsh},74,91,here('moose-bridge',-72,15)),
  site(p,'flat-frog',{fixed:frogs}),site(p,'still-pool',{fixed:function*({k}){yield* boards(k,PIER);k.lantern(-189,.46,289,.74,0);}}),
];}
