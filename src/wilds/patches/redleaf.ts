import { BRANCH, CREEK, CROWN, INNER, JETTY, LADDER, OUTER, ROOF_STEPS, here } from '../../../shared/far-solids.ts';
import { OLD_SHORE } from '../../../shared/far-places.ts';
import { groundHeight as h } from '../../../shared/plan.ts';
import { Kit } from '../../engine/kit.ts';
import { boards, cut, dark, egg, fire, iron, moss, ring, rope, sides, site, stone, tau, white, wood, type Yard } from './joinery.ts';
import type { Places } from './places.ts';

function* maple(y:Yard) {
  const {k}=y,[x,b,z]=here('great-maple');
  for(let i=1;i<16;i++){
    const a=i*tau/16,dx=Math.sin(a),dz=Math.cos(a);
    // The roots on the side of the road stay under it.
    k.tube([[x+dx*9,h(x+dx*9,z+dz*9)-(i>4&&i<8?1.7:.6),z+dz*9],[x+dx*3,b-1,z+dz*3],
      [x+dx*3,b+8,z+dz*3],[x+dx*3,b+19,z+dz*3],[x+dx*6,b+25,z+dz*6],[x+dx*11,b+27,z+dz*11]],
      t=>.83-.26*t+.096*Math.sin(a*7),i%3?dark:wood,8);
    if(i%3===0) k.lantern(x+dx*3.6,b+3+i,z+dz*3.6,.99,0);
    yield;
  }
  yield* boards(k,INNER,'coil'); yield* boards(k,OUTER,'coil');
  yield* boards(k,CROWN,'coil');
  // Flattened flame-shaped clusters overlap in tiers, with the low branches showing underneath.
  for(let i=0;i<50;i++) {
    const a=i*2.4, r=i<33?k.r(8,12.3):k.r(1,7), s=k.r(3.8,6.8), t=b+34-r*.56+k.r(-1,1);
    const ink=i%4===0?'#f5881e':i%3?'#cd321d':'#941935';
    const u=x+Math.sin(a)*r,v=z+Math.cos(a)*r;
    k.rock(u,t,v,s,3.55,s,{color:ink,kind:'leaf'},4);
    for(let j=0;j<4;j++) egg(k,u+k.r(-4,4),t+k.r(-2,2),v+k.r(-4,4),2.15,1.51,2.15,ink);
    yield;
  }
  k.tube([[x,b+17,z],[x-6,b+9,z+3],[x-11,b+8,z+4]],t=>1-.68*t,dark);
  // The first branch, over the road: this is where the bees want to live.
  k.tube(BRANCH.map(q=>[...q]),t=>.46-.36*t,dark);
  for(let i=0;i<16;i++){const u=.3+i*.05,q=BRANCH[2]!,o=BRANCH[1]!,s=i%2?1:-1,w=.35+.5*((i*.37)%1);k.at(o[0]+(q[0]-o[0])*u+s*w,o[1]+(q[1]-o[1])*u+.2+.25*((i*.61)%1),o[2]+(q[2]-o[2])*u+s*w,i*1.7,()=>egg(k,0,0,0,.52,.09,.34,i%3?'#cd321d':'#f5881e',7),.35*s,.3);}
}
function* swinging(y:Yard){
  const [x,b,z]=here('great-maple'), q=new Kit();
  for(const s of sides) q.tube([[s*.81,0,0],[s*.81,-8.9,0]],.052,rope);
  q.board(0,-8.9,0,2.05,.17,.79,cut);
  const swing=y.piece(q,[x-9,b+8.4,z+3.6],'swing');
  y.updates.push((dt,t)=>{swing.rotation.x=Math.sin(t*1.1)*(y.play.at.distanceTo(swing.position)<10?.48:.09);});
}
function* upside(y:Yard){
  const {k}=y;
  k.at(...here('upside-down'),0,()=>{
    k.board(0,.64,0,1.6,2.8,1.6,stone);
    for(const s of sides) {
      for(let j=0;j<9;j++) k.at(s*(.26+j*.415),1.1+j*.35,0,0,()=>{
        k.board(0,0,0,.68,.21,6.28,j%2?{color:'#ac3521'}:{color:'#cd5420'});
      },0,s*.69);
      k.board(s*3.1,5.58,0,.24,3.13,5.35,wood);
      k.board(s*2.95,5.63,2.6,.36,3.3,.36,dark);
      k.board(s*1.7,6.56,1.35,.98,.09,.84,cut);
      for(const u of sides) k.board(s*1.7+u*.37,6.78,1.35,.13,.52,.14,wood);
      k.board(s*1.7,6.19,1.35,.34,.67,.42,dark);
      k.board(s*1.72,5.88,1.35,.99,.16,.86,cut);
    }
    k.board(0,5.56,-2.6,6.32,3.28,.28,wood);
    k.board(0,4.06,0,7.56,.27,6.12,cut);
    k.board(0,6.89,0,6.94,.28,5.86,dark);
    k.board(0,7.71,1,1.72,2.48,.19,cut);
    k.board(0,7.68,1.15,1.36,2.08,.21,{color:'#348b76'});
    egg(k,.48,7.59,1.32,.12,.12,.13,fire);
    k.board(0,6.72,-.1,2.2,.17,1.4,cut);
    for(const s of sides) k.lantern(s*2.9,4.72,2.8,.74,0);
    k.board(0,5.43,-2.41,2,1.6,.15,fire);
    k.board(0,5.43,-2.29,.17,1.6,.12,wood);
  });
  yield;
  yield* boards(k,ROOF_STEPS,'ladder');
}
function* smoke(y:Yard){
  const q=new Kit();
  for(let i=0;i<7;i++) egg(q,Math.cos(i)*.18,i*.23,Math.sin(i)*.18,.32,.33,.33,'#c7bbae');
  const puff=y.piece(q,here('upside-down',.74,1),'smoke');
  y.updates.push((_,t)=>{puff.position.y=14.41-(t%2)*.72;puff.rotation.y=t;puff.scale.setScalar(Math.sin(t%2*1.57));});
}
function* jetty({k}:Yard){
  yield* boards(k,JETTY);
  k.tube([[177,15.4,253],[178,18,254],[178,18.7,256],[178,18.45,258]],t=>.09-.07*t,wood);
  k.tube([[178,18.45,258],[178,h(178,258),258]],.016,rope,4);
  for(const [x,z] of [[182,257],[170,255],[184,249],[174,260]]) {
    k.log([x,h(x,z)-1,z],[x,21,z],.5,.27,dark);
    ring(k,x,OLD_SHORE,z,.52,.057,white);
    for(let i=0;i<8;i++) egg(k,x+.5*Math.sin(i),OLD_SHORE+.1,z+.5*Math.cos(i),.17,.21,.086,white);
    yield;
  }
}
function* painter({k}:Yard){
  yield* boards(k,LADDER,'ladder');
  k.log([215,22,151],[215,34,151],.56,.22,dark);
  for(let i=0;i<8;i++){
    const x=212+i*.87;
    k.tube([[215,32,151],[x,30,150]],.085,dark);
    egg(k,x,30,150,.42,.59,.09,i>4?moss:'#e3411d');
  }
  ring(k,212,23.59,148,.36,.056,iron);
  k.log([212,22.82,148],[212,23.57,148],.28,.36,{color:'#e3411d'});
}
export function redleaf(p:Places){return [
  site(p,'great-maple',{fixed:maple,moving:swinging},530,19),
  site(p,'hill-jetty',{fixed:jetty}),site(p,'upside-down',{fixed:upside,moving:smoke},145),
  site(p,'badger-ladder',{fixed:painter}),site(p,'red-creek',{fixed:function*({k}){yield* boards(k,CREEK);}},95,18,CREEK.points[2]),
];}
