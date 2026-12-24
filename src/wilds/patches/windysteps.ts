import { OLD_SHORE } from '../../../shared/far-places.ts';
import { roadDistance, STEPS } from '../../../shared/wilds.ts';
import { HUT, ROPES, RUNGS, here } from '../../../shared/far-solids.ts';
import { Kit } from '../../engine/kit.ts';
import { lite, boards, cut, dark, egg, fire, gold, moss, ring, rope, sides, site, stone, tau, white, wood, type Yard } from './joinery.ts';
import type { Places } from './places.ts';

// Split stone into courses. Joints drift and the lower stones step out into buttresses.
function* column({k}:Yard,i:number){
  const [x,z,r,top]=STEPS[i], n=Math.ceil((top-1)/4.6),wide=13;
  for(let row=0;row<n;row++){
    const y=top-(row+.5)*4.6;
    for(let j=0;j<wide;j++) {
      const a=(j+.32*(row%2))*tau/wide,d=r+row/n*5.5+k.r(-.72,.84);
      const color=row===0?'#927b62':row%3?'#877671':'#736165';
      const block={...stone,color};
      const u=x+d*Math.sin(a), v=z+d*Math.cos(a);
      if(i===5 && roadDistance(u,v)<8) continue;
      k.at(u,y,v,a,()=>{
        const w=d*.495;
        k.board(0,-.16,0,w,4.29,3.23,block);
        k.board(0,2,0,w*.93,.39,2.91,block);
        const ledge=(row*7+j*3+i)%5<2;
        if(ledge) {
          k.board(0,1.71,1.25,w*1.09,.76,3.87,{...stone,moss:.89});
          k.rock(.4,.27,1.5,w*.44,2.12,2.24,block,3);
        }
        if(Math.abs(y-OLD_SHORE)<2.3) {
          k.board(0,OLD_SHORE-y,1.654,w,.21,.14,cut);
          for(let s=0;s<6;s++) egg(k,k.r(-2,2),OLD_SHORE-y,1.77,.17,.21,.14,white);
        }
        if(j%3===0) k.tube([[-1,2,1.66],[.53,.46,1.66],[.21,.35,1.66],[1,-1.66,1.66]],.089,dark,4);
        if(row===0||ledge) {
          for(let c=0;c<4;c++) {
            const dx=k.r(-2,2);
            const lip=ledge?3.22:2.08;
            egg(k,dx,2.16,lip-.71,1.42,.51,1.44,moss);
            k.tube([[dx,2.26,lip],[dx+.24,1.54,lip+.3],[dx,k.r(-5,.57),lip+.36]],t=>.49*(1-t)+.04,moss,5);
          }
        }
      },k.r(-.06,.06),k.r(-.08,.08));
      if(j%3===0)yield;
    }
  }
}
function* bridges({k}:Yard){
  for(const span of ROPES) yield* boards(k,span,'rope');
  for(const ladder of RUNGS) yield* boards(k,ladder,'ladder');
  k.at(...HUT,1.21,()=>{
    k.board(0,-.24,0,5.1,.47,4.6,wood);
    for(const s of sides){
      k.at(s*1.8,1.84,0,0,()=>{
        k.board(0,0,0,.3,3.7,4.13,cut);
        k.board(-s*.06,0,2.01,.83,3.7,.23,wood);
        k.board(-s*.09,.2,2.17,.54,1,.14,fire);
        k.board(s*.18,2.14,0,.48,2,1.73,dark);
      },0,.13);
      k.at(s*1.37,4.53,0,0,()=>k.board(0,0,0,3.88,.43,5.55,{color:'#9b3321',kind:'shingle'}),0,-s*.64+.14);
      k.tube([[s*2.1,-.36,0],[s*2.7,4.06,0],[0,7,0]],.098,rope);
    }
    k.board(1.4,5.88,0,.83,2.52,.78,dark);
    for(const s of sides) {
      k.board(s*2.08,1.87,0,.24,1.49,1.79,dark);
      k.board(s*2.21,1.87,0,.08,1.22,1.52,fire);
      k.board(s*2.29,1.87,0,.12,.13,1.71,wood);
      k.board(s*2.29,1.87,0,.12,1.33,.12,wood);
    }
    k.lantern(0,3.24,2.32,.97,0);
  });
  for(const i of [0,2,4,7]){
    const [x,z,,h]=STEPS[i];
    for(let j=0;j<17;j++) k.at(x+4,h+.4,z,tau*j/17,()=>k.log([-1,.11,1.42],[1,.28,1.12],.15,.08,wood));
    for(const s of sides) egg(k,x+4+s*.38,h+.51,z,.36,.58,.41,white);
    yield;
  }
}
function* hats(y:Yard){
  const q=new Kit();
  for(let j=0;j<9;j++) {
    q.at(0,0,0,j*tau/9,()=>{
      const c=j%3===0?gold:j%3===1?wood:moss;
      q.turned([[0,0],[1,0],[.98,.13],[.55,.16],[.48,.8],[0,.86]],c,10,7,j%4*1.2,0);
      ring(q,7,j%4*1.2+.35,0,.54,.05,white);
    },.19,.27);
    yield;
  }
  const wind=y.piece(q,[246,60,552],'lost-hats');
  y.updates.push((_,t)=>{wind.rotation.y=t*.54;wind.position.y=61+.72*Math.sin(t);});
}
export function windySteps(p:Places){return [
  ...STEPS.map(([x,z,,h],i)=>site(p,'crag-'+i,{fixed:y=>column(y,i)},lite?93:178,21,[x,h,z])),
  site(p,'ropeways',{fixed:bridges},330,116,[219,4,497]),
  site(p,'hat-wind',hats),
  site(p,'fish-bowl',function*({k}){
    const [x,b,z]=here('fish-bowl');
    k.rock(x,b+.26,z,.98,.86,.93,stone,5);
  }),
];}
