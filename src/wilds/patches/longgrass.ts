import { CROSSING, HATCH, ROOM, SOUTH, here } from '../../../shared/far-solids.ts';
import { Kit } from '../../engine/kit.ts';
import { boards, cut, dark, egg, fire, gold, iron, moss, ring, sides, site, white, wood, type Yard } from './joinery.ts';
import type { Places } from './places.ts';

function* crossing(y:Yard){
  const {k}=y;
  yield* boards(k,CROSSING,'bridge',HATCH);
  yield* boards(k,ROOM,'coil');
  const [x,top,z]=HATCH;
  k.at(x,top,z,.785,()=>{
    k.board(0,-2.8,0,3.65,.16,5.84,wood);
    k.board(1.74,-1.39,0,.18,2.76,5.84,dark);
    k.board(-1.74,-2.41,0,.18,.72,5.84,dark);
    for(const s of sides) {
      k.board(0,-1.4,s*2.84,3.68,2.8,.18,wood);
      k.board(0,-1.3,s*2.97,1.46,1,.12,fire);
      k.board(0,-1.3,s*3.06,.16,1,.1,dark);
      k.board(s*1.61,-1.4,0,.17,2.8,.19,dark);
      k.board(0,-.1,s*1.49,2.2,.18,1.28,wood);
      for(const t of sides) k.board(s*.31,-2.48,t*.27+1,.1,.52,.1,cut);
    }
    k.board(0,-2.23,1,.84,.13,.77,cut);k.board(0,-1.88,1.34,.84,.8,.13,cut);
    k.lantern(.97,-.79,.72,.77,0);
  });
}
function* hatchDoor(y:Yard){
  const [x,top,z]=HATCH;
  const q=new Kit();
  for(let i=0;i<3;i++) q.board(0,-.06,.325+i*.63,1.71,.14,.61,cut);
  ring(q,0,.055,1.49,.22,.04,gold);
  const hatch=y.piece(q,[x+.69,top+.05,z-.69],'third-plank');
  hatch.rotation.order='YXZ';hatch.rotation.y=-.785;
  y.updates.push(dt=>{hatch.rotation.x+=((y.play.door?-1.48:0)-hatch.rotation.x)*Math.min(1,dt*6);});
}
function* field({k}:Yard) {
  for(let i=0;i<72;i++){
    const a=i*.61,d=k.r(4.7,9.8), [x,y,z]=here('scarecrow-field',Math.sin(a)*d,Math.cos(a)*d);
    k.tube([[x,y-.2,z],[x,y+.89,z],[x+.12,y+1.12,z]],.038,moss,4);
    egg(k,x+.19,y+1.23,z,.175,.3,.16,gold);
    if(i%7===0) yield;
  }
  k.at(...here('scarecrow-field',2,1),0,()=>{
    k.log([0,-.5,0],[0,2,0],.15,.11,dark);
    k.log([-.9,1.3,0],[.9,1.3,0],.084,.078,wood);
    k.turned([[.38,2],[.33,2.52],[0,2.54]],iron,10);
    k.board(0,2.24,0,.85,.08,.78,cut);
  });
  for(const s of sides) k.at(...here('scarecrow-field',s*5,-3),s,()=>{
    k.turned([[1.76,-.5],[1.6,1],[.93,2.16],[.27,2.6],[0,2.67]],{color:'#e4a331',kind:'cloth'},10);
    ring(k,0,1,0,1.59,.083,dark);
    egg(k,0,2.86,0,.24,.31,.34,iron);
    egg(k,0,3.18,.19,.18,.18,.2,dark);
  });
}
export function longgrass(p:Places){return [
  site(p,'crossroads-bridge',{fixed:crossing,moving:hatchDoor},155,22),
  site(p,'ford',{fixed:function*({k}){yield* boards(k,SOUTH);}},93,15,SOUTH.points[3]),
  site(p,'scarecrow-field',{fixed:field}),
  site(p,'crossroads',function*({k}){
    for(const s of sides) k.at(...here('crossroads',-1.3+s*1.56,2.4),0,()=>{
      k.log([0,-.14,0],[0,1.34,0],.073,.043,dark);
      k.board(.2,1.13,0,.46,.31,.04,s>0?white:gold);
    });
    k.at(...here('crossroads',-1.3,2.4),0,()=>k.board(0,.05,0,3.13,.09,.1,cut));
  }),
  site(p,'footprints',function*({k}){
    for(let i=0;i<9;i++) {
      k.at(...here('footprints',(i%2)*.95,-i*1.23),-.2,()=>{
        egg(k,0,.012,0,.43,.057,.53,dark);
        for(let j=-1;j<=1;j++) egg(k,j*.28,.03,-.62+.09*Math.abs(j),.114,.044,.17,dark);
      });
      yield;
    }
  }),
  site(p,'shell-bank',function*({k}){
    for(let i=0;i<36;i++){
      k.at(...here('shell-bank',k.r(-2,3),k.r(-3,2)),k.r(0,6),()=>{
        egg(k,0,.07,0,.21,.19,.44,i%2?white:'#755078');
        egg(k,0,.15,.07,.14,.13,.27,'#e6a89e');
      });
      if(i%5===0) yield;
    }
  }),
];}
