import { OLD_DAM as D, oldDamPoint as dam } from '../../../shared/wilds.ts';
import { MENDS, PLANK, STAIRS, here } from '../../../shared/far-solids.ts';
import { Kit } from '../../engine/kit.ts';
import { boards, cut, dark, egg, fire, gold, moss, ring, rope, sides, site, white, wood, type Yard } from './joinery.ts';
import type { Places } from './places.ts';

function* wall({k}:Yard) {
  const bone={...wood,color:'#c29870',moss:.47}, grey={...dark,color:'#926345',moss:.66};
  for(const [start,end,n] of [[D.from,D.gap[0],15],[D.gap[1],D.to,8]]){
    for(let i=0;i<n;i++){
      const a=start+(end-start)*i/n,b=a+(end-start)/n,c=(a+b)/2;
      for(const s of sides){
        const face=D.radius+s*4;
        for(let row=0;row<21;row++){
          const y=D.foot+.55+row*1.21;
          // Both skins leave the same five slots. Cross braces show through them.
          if(row%3===0 && row>=6) continue;
          const r=face+s*(.45-row*.018);
          k.tube([dam(a-.004,r,y),dam(b+.004,r,y+k.r(-.1,.1))],.69,row>15?bone:grey,7);
          if(row%4===1) yield;
        }
        k.log(dam(a,face+s*1.6,-11),dam(a,face,15.8+k.r(-.6,1.9)),1.1,.63,grey,8);
        k.log(dam(a,face+s*2,-7),dam(b,face+s*.72,11),.54,.49,bone,6);
        if(i%2===0) k.log(dam(a,face+s*6,-7),dam(a,face+s*.34,13.6),.9,.54,grey,7);
        yield;
      }
      for(let j=0;j<7;j++){
        const radius=100.1+1.3*j;
        k.tube([dam(a-.001,radius,14.34),dam(b+.001,radius,14.34)],.71,bone,8);
        if(j%2===0) k.log(dam(c,98,1+j*2),dam(c,110,1+j*2),.37,.4,wood,6);
      }
      yield;
      const [x,y,z]=dam(c);
      k.at(x,y,z,c,()=>{
        k.board(0,-.07,0,6.94,.18,5.2,wood);
        for(const s of sides) {
          k.tube([[-3.6,.79,s*4.2],[0,.46,s*4.2],[3.6,.79,s*4.2]],.09,rope,5);
          for(let j=0;j<4;j++) egg(k,k.r(-2.5,2.5),-.2,s*4.4,k.r(.5,1.4),.53,.84,moss);
        }
        if(i%4===1) {
          // A watch room hangs beyond the outer rail, leaving the crest free.
          k.board(0,.08,5,5,.34,4.2,grey);
          for(const s of sides){
            k.board(s*2,1.5,5,.24,3,3.2,bone);
            k.at(s*1.2,3.65,5,0,()=>k.board(0,0,0,3.2,.36,4.9,dark),0,-s*.48);
          }
          k.board(0,1.5,6.6,4,3,.2,grey); k.board(0,1.6,6.72,2.1,1,.1,fire);
          k.board(0,1.6,6.81,.15,1.2,.15,dark);
          k.lantern(-1.7,2.6,3,.88,0);
        }
      });
      yield;
    }
  }
  for(const s of sides) for(let j=0;j<29;j++){
    const a=D.gap[s===1?0:1], y=k.r(-10,14), r=k.r(99.5,108.5);
    k.log(dam(a-s*.04,r,y),dam(a+s*k.r(.006,.045),r+k.r(-1,1),y+k.r(-2,1)),.52,.035,cut,6);
    if(j%3===0) {
      k.tube([dam(a,r,14),dam(a+s*.015,r+.36,11),dam(a+s*.011,r,8),dam(a+s*.02,r-1,k.r(-3,7))],t=>.24-.21*t,moss,5);
      yield;
    }
  }
  k.tube(PLANK.points.map(([x,y,z])=>[x,y-.42,z]),.52,dark,8);
  k.at(...PLANK.points[0],Math.PI/2+.155,()=>k.board(0,-.08,8.31,1.93,.22,16.7,cut));
  yield* boards(k,STAIRS,'stair');
}

function* repairs(y:Yard){
  const q=new Kit(15);
  for(const {a,b} of MENDS){
    for(let j=-2;j<=2;j++) q.tube([[a[0],a[1],a[2]+j],[b[0],b[1],b[2]+j]],.52,wood,7);
    yield;
  }
  // Each capped two-point tube has the same number of indices.
  const mesh=y.piece(q,[0,0,0],'new-logs'), geo=mesh.geometry;
  const per=geo.index!.count/MENDS.length;
  y.updates.push(()=>geo.setDrawRange(0,per*y.play.dam.count));
}
function* bath(y:Yard){
  const {k}=y;
  k.at(...here('old-bath'),0,()=>{
    for(const s of sides) for(const t of sides) egg(k,s*.89,.14,t*.56,.18,.38,.18,gold);
    for(let i=0;i<22;i++) {
      const a=i*Math.PI/11;
      k.at(Math.sin(a)*1.49,.53,Math.cos(a)*.91,a,()=>k.board(0,0,0,.5,.66,.16,white),.18);
      egg(k,Math.sin(a)*1.56,.88,Math.cos(a)*.96,.31,.086,.21,white);
    }
    k.tube([[1.84,-.28,0],[1.84,1.35,0],[1.33,1.35,0],[1.33,1.14,0]],.088,gold);
    k.log([-1.6,.24,.04],[-1.6,1.7,.34],.034,.034,wood);
    egg(k,-1.6,1.7,.34,.2,.25,.21,rope);
  });
}
function* bathWater(y:Yard){
  const q=new Kit(); egg(q,0,.68,0,1.45,.12,.84,'#72c7dc');
  const water=y.piece(q,here('old-bath'),'bath-water');
  y.updates.push(()=>{water.visible=y.play.fill>=.99;});
}
function* clay({k}:Yard){
  k.at(...here('wet-clay'),0,()=>{
    egg(k,0,0,0,2.45,.23,1.84,{color:'#c16840',kind:'wet'},12);
    for(const s of sides) k.board(s*.17,.216,0,.26,.02,.64,dark);
    for(let i=0;i<8;i++) egg(k,Math.sin(i)*2,.21,Math.cos(i)*1.45,.19,.16,.27,cut);
    k.log([2,-.5,0],[2,2.3,0],.19,.11,dark);
    ring(k,2,1.9,0,.2,.066,rope);
  });
}
export function oldDam(p:Places){return [
  site(p,'dam-gap',{fixed:wall},500,94,dam(0)),
  site(p,'repairs',repairs,500,14,dam(.23)),site(p,'old-bath',{fixed:bath,moving:bathWater}),site(p,'wet-clay',{fixed:clay}),
];}
