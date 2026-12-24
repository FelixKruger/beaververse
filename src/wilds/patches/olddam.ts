import { OLD_DAM as D, oldDamPoint as dam } from '../../../shared/wilds.ts';
import { OLD_SHORE } from '../../../shared/far-places.ts';
import { MENDS, PLANK, STAIRS, here } from '../../../shared/far-solids.ts';
import { makePaint } from '../../engine/paint.ts';
import { Kit } from '../../engine/kit.ts';
import { boards, cut, dark, egg, gold, moss, ring, rope, sides, site, white, wood, type Yard } from './joinery.ts';
import type { Places } from './places.ts';

const bone={...wood,color:'#d5a473',moss:.38}, grey={...dark,color:'#a47456',moss:.45};
const wet={...grey,color:'#563c3a',kind:'wet' as const}, clayBank={...grey,color:'#94604c',kind:'stone' as const};
const salt={color:'#ffedbb',kind:'stone' as const}, foliage={...moss,color:'#aec449'};

function sapling(k:Kit, height:number) {
  const lean=k.r(-1.1,1.1);
  k.tube([[0,-.6,0],[lean*.3,height*.57,0],[lean,height,0]],t=>.34-.28*t,grey,7);
  for (const s of sides) {
    k.tube([[lean*.3,height*.44,0],[lean+s*1.3,height*.78,.14]],.138,bone,5);
    egg(k,lean+s*1.3,height*.8,.14,1.57,1.68,1.33,moss,7);
    k.tube([[0,0,0],[s*.81,.04,.65],[s*1.29,-.52,1.16],[s*1.9,-2.9,1.47],[s*1.4,-4.2,1.75]],t=>.26-.22*t,grey,6);
  }
  egg(k,lean,height+.5,0,1.79,2.34,1.79,foliage,8);
}

function ruin(k:Kit) {
  // A room hanging out from the face. The lost half of its roof exposes the rafters.
  k.board(0,-.17,0,6.5,.42,4.3,grey);
  for (const s of sides) {
    for (let j=0;j<6;j++) {
      const y=.32+j*.58;
      k.tube([[s*1.2,y,1.71],[s*2.94,y,1.71]],.31,j%2?bone:grey,7);
      if (s===1 || j<3) k.tube([[s*2.63,y,-2],[s*2.63,y,2]],.31,grey,7);
    }
    k.tube([[s*1.13,0,1.92],[s*1.13,2.3,1.92],[s*.79,3,1.92],[0,3.14,1.92]],.18,cut,7);
    k.tube([[s*2.55,-3.83,-2],[s*2.55,-.3,2.06]],.36,dark,7);
    for (let j=0;j<4;j++) k.tube([[0,4.37,j-1.38],[s*(j===2?1.45:3.18),3.24,j-1.26]],.18,bone,6);
  }
  k.board(0,1.5,-.95,4.8,3.4,.21,dark);
  k.at(1.6,3.94,0,0,()=>k.board(0,0,0,3.8,.23,4.65,clayBank),0,-.34);
  k.lantern(-1.79,1.84,2.28,1.85,0);
  for(let i=0;i<8;i++) k.board(-.1+i*.43,-.16-i*.35,2.48,1.71,.28,.8,wood);
}

function* wall({k}:Yard) {
  for(const [start,end,n] of [[D.from,D.gap[0],15],[D.gap[1],D.to,8]]){
    for(let i=0;i<n;i++){
      const a=start+(end-start)*i/n,b=a+(end-start)/n,c=(a+b)/2;
      // Alternating courses of giant ties and long trunks. Leave chinks through both faces.
      for(let row=0;row<9;row++){
        const y=D.foot+1.29+row*2.89, depth=4.07+(8-row)*.42;
        for(const s of sides) {
          const r=D.radius+s*depth, skin=row<3?wet:row<6?grey:bone;
          const span=row%2?.001:.006;
          k.tube([dam(a-span,r,y),dam(c,r+s*.24,y+k.r(-.28,.26)),dam(b+span,r,y+.02)],row===3 || row===6 ? 1.07 : 1.22,skin,10);
          // Clay and river stone pack the joints but light passes either side of each tie.
          k.at(...dam((i+row)%2?a+.011:b-.011,r,y+1.34),c,()=>{
            egg(k,0,0,0,k.r(.91,1.94),.84,1.45,row<5?clayBank:grey,6);
          });
          if(row===4 || row===7) {
            k.tube([dam(a,r+s*1.1,y+.44),dam(b,r+s*1.1,y+.26)],.18,wet,5);
            for(let j=0;j<4;j++) {
              const u=k.r(a,b);
              k.tube([dam(u,r+s*1.24,y+.31),dam(u,r+s*1.17,y-k.r(.1,.94))],.09,wet,4);
            }
          }
        }
        if((row+i)%3===0 || row===2) {
          k.tube([dam(c+.009,D.radius-depth-2.36,y),dam(c-.008,D.radius+depth+2.45,y+.23)],1.31,grey,10);
          for (const s of sides) {
            const r=D.radius+s*(depth+2.5), u=c-s*.009;
            k.tube([dam(u,r,y+.1),dam(u,r+s*.12,y+.1)],.96,clayBank,10);
            if ((row+i)%2===0) k.tube([dam(u,r+s*.12,y+.1),dam(u,r+s*.18,y+.1)],.61,cut,9);
            if (row===2) k.at(...dam(u,r,y+1.05),u,()=>egg(k,.5,0,0,2.1,.84,1.86,clayBank,6));
          }
        }
        yield;
      }
      for(const s of sides){
        const face=D.radius+s*4.8;
        k.log(dam(a,face+s*5.3,-11),dam(a,face,k.r(15.8,18.1)),1.53,.89,grey,9);
        if(i%4===0) k.log(dam(a,face+s*7,-8),dam(b,face+s*.74,11),1.04,.63,bone,7);
        k.tube([dam(a,face+s*1.45,OLD_SHORE),dam(b,face+s*1.45,OLD_SHORE)],.19,salt,6);
        k.at(...dam(a,face,OLD_SHORE),a,()=>{
          ring(k,0,0,0,.95,.17,salt);
          k.board(0,-.05,s*1.05,.42,.31,1.37,grey);
          for(let j=0;j<4;j++) {
            const x=k.r(-.61,.61);
            k.tube([[x,0,s*.91],[x-.11,-k.r(.4,1.18),s*1.01]],t=>.081-.07*t,salt,4);
          }
        });
        // The west stair climbs the inner face here. Keep the landings clear.
        if(s===-1 && a<-.18 && b>-.62) continue;
        const level= i%4===1 ? 7.61 : i%3===0 ? 13.12 : k.r(3.3,11.34);
        k.at(...dam(c,face+s*1.84,level),c+(s===1?0:Math.PI),()=>{
          k.board(0,-.22,0,7.06,.51,4.13,clayBank);
          for(const x of sides) {
            k.tube([[x*2.4,-3.52,-1.5],[x*2.4,-.4,1.87]],.33,bone,6);
            egg(k,x*2.33,.04,1.42,1.52,.56,1.14,moss);
          }
          if (i%4===1 || i===n-1) ruin(k);
          else if(i%3===0) sapling(k,k.r(4,8));
          else for(let j=0;j<4;j++) {
            const len=k.r(1,6);
            k.tube([[j-1,.2,1.7],[j-1.31,-len*.56,2.22],[j-1.86,-len,2.58]],t=>.23-.19*t,moss,5);
          }
        });
        yield;
      }
      for(let j=0;j<7;j++){
        const radius=100.1+1.3*j;
        k.tube([dam(a-.001,radius,14.34),dam(b+.001,radius,14.34)],.71,bone,8);
      }
      k.at(...dam(c),c,()=>{
        k.board(0,-.07,0,6.94,.18,5.2,wood);
        for(const s of sides) k.tube([[-3.6,.79,s*4.2],[0,.46,s*4.2],[3.6,.79,s*4.2]],.09,rope,5);
      });
      yield;
    }
  }
  // A pair of birches has taken root where the lip has started to peel away.
  for (const s of sides) {
    const a=D.gap[s===1?0:1];
    k.at(...dam(a-s*.019,98.52,14.5),a+Math.PI,()=>{
      egg(k,0,0,0,2.41,1.01,1.48,moss);
      sapling(k,s>0?6.83:4.31);
      for (let j=0;j<8;j++) {
        const x=k.r(-1.17,1.17), trail=k.r(4,14);
        k.tube([[x,.46,.3],[x+.62,-1,1.12],[x+.39,-3.4,1.79],[x-.66,-trail*.68,2.12],[x-1.2,-trail,3.46]],t=>.32-.29*t,j%3?grey:moss,6);
      }
    });
    yield;
  }
  // Splits splay out from both broken ends, away from the repair sockets in the middle.
  for(const s of sides) for(let j=0;j<42;j++){
    const a=D.gap[s===1?0:1], y=k.r(-10,13.72), r=104+(j%2?1:-1)*k.r(3.33,6.38);
    const length=k.r(.012,.085)*(.31+.69*Math.abs(y-4)/14);
    k.tube([dam(a-s*.04,r,y),dam(a,r,y+.36),dam(a+s*length,r+k.r(-.53,.53),y+k.r(-2.1,1.78))],t=>1.06-1.02*t,j%3?cut:bone,6);
    if(j%4===0) {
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
    for(let j=-2;j<=2;j++) {
      const x=Math.sign(b[0]-a[0])*(a[2]-b[2])/Math.hypot(b[0]-a[0],b[2]-a[2]);
      const z=Math.sqrt(1-x*x);
      q.tube([[a[0]+j*x,a[1],a[2]+j*z],[b[0]+j*x,b[1],b[2]+j*z]],.52,j===0?cut:wood,7);
    }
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
  site(p,'dam-gap',{fixed:wall,pose:(_,mesh)=>{
    const surface=makePaint({gobo:.22});
    surface.userData.flash.value=.16;
    mesh.material=surface;
  }},500,94,dam(0)),
  site(p,'repairs',repairs,500,14,dam(.23)),site(p,'old-bath',{fixed:bath,moving:bathWater}),site(p,'wet-clay',{fixed:clay}),
];}
