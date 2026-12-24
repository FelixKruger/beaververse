import { Mesh } from 'three';
import { BEDS, moss, pondRadius, world } from '../../../shared/hill.ts';
import { groundHeight } from '../../../shared/plan.ts';
import { Kit, type Look } from '../../engine/kit.ts';
import { paint } from '../../engine/paint.ts';
import { joint, type Skin } from './skin.ts';

const oak:Look={kind:'wood',color:'#9d572d'}, stick:Look={kind:'bark',color:'#70432a'};
const butter:Look={color:'#ffca4b',kind:'leaf'}, bark:Look={kind:'bark',color:'#634531',moss:.42};
const tau=2*Math.PI;

export function* wood(k:Skin,low:boolean) {
  const trees=[[-7,-5,9],[-3,-7,11],[2,-8,7],[6,-6,8],[-9,1,7],[-7,5,4],[5,8,4.5]];
  for(const [x,z,h] of trees) {
    const y=moss(x,z)-.54, lean=x*.14;
    k.tube([[x,y-1,z],[x+.26,y+2,z-.38],[x+lean,y+h*.84,z]],t=>.12+(1-t)*h*.059,bark,k.far?5:9);
    for(let j=0;j<(k.far?3:11);j++){
      const a=j*2.4, r=j?k.r(.14,.34)*h:0, u=x+lean+r*Math.sin(a), v=z+r*Math.cos(a), top=y+h-r*.7;
      if(!k.far) k.tube([[x+lean*.7,y+h*.4,z],[u,top-1,v],[u,top,v]],t=>.19*(1-t)+.045,bark,6);
      const size=h*k.r(.18,.32);
      k.oval(u,top,v,size,size*k.r(.8,1.2),size,{kind:'leaf',color:x===2?'#cf792f':j%3===0?'#91a639':j%3===1?'#426736':'#6e902d'},k.far?6:low?8:12,.15);
      if(!k.far&&!low) for(let l=0;l<8;l++) {
        const w=l*2.4, d=size*.96;
        k.oval(u+d*Math.sin(w),top+k.r(-.6,.62),v+d*Math.cos(w),.57,.39,.55,{kind:'leaf',color:'#859535'},5,.16);
      }
    }
    k.bind(joint.wood);
    yield;
  }
  if(k.far) return;
  // A shallow, tilted sheet. The level rim is part of the ground.
  k.oval(-2,23.73,1,3.52,.085,2.68,{kind:'wet',color:'#378e95'},40);
  for(let j=0;j<19;j++) {
    const x=k.r(-4.5,.3), z=k.r(-.7,2.8);
    if(pondRadius(x,z)>.84) continue;
    k.oval(x,23.822,z,k.r(.09,.47),.016,.037,{kind:'wet',color:'#a6dad0'},7);
  }
  k.bind(joint.water);
  for(let i=0;i<32;i++) {
    const a=i*2.4, x=-2+3.4*Math.sin(a), z=1+2.47*Math.cos(a);
    if(i%3) k.rock(x,23.8,z,.32,.23,.34,{kind:'stone',color:'#ae9d72',moss:.65},4);
    if(x< -3.5) for(let j=-1;j<=1;j++) k.tube([[x,23.65,z],[x+.22*j,k.r(24.3,24.9),z-.21]],t=>.068*(1-t)+.012,{kind:'leaf',color:'#858e35'},5);
  }
  // One end of the bench has sunk. The line is still in.
  k.at(2.75,24,-2.35,-.89,()=>{
    for(const s of [-1,1]) {
      k.log([s*1.32,-.32,0],[s*1.32,.53,0],.22,.16,stick);
      k.log([s*1.32,.12,-.27],[s*1.32,1.4,-.52],.094,.08,stick);
    }
    k.block(0,.54,0,3.58,.18,.84,oak,.063,.042);
    k.block(0,1.12,-.46,3.34,.37,.12,{kind:'wood',color:'#c98949'},.038);
    k.tube(Array.from({length:15},(_,i)=>{
      const t=i/14;
      return [-1.35+.35*t,-.12+4.6*t-2.16*t*t,.36+3.09*t*t];
    }),t=>.051-.039*t,stick,7);
    k.tube([[-1,2.32,3.45],[-1.11,-.26,3.45]],.009,{color:'#d4c994'},4);
    k.oval(-1.11,-.23,3.45,.071,.12,.07,{color:'#e15132'});
  },0,-.066);
  // A door let into the opposite flank. A bar, keyhole and light in the crack.
  k.at(-14.85,10.13,-1,-Math.PI/2,()=>{
    const light:Look={kind:'glow',color:'#ffbb5b',glow:2.4};
    k.block(0,0,.04,2.46,3.29,.58,stick,.25);
    k.block(0,.02,.36,1.94,2.81,.14,light);
    for(const s of [-1,1]) k.log([1.13*s,-1.62,.58],[1.13*s,1.63,.58],.19,.15,bark);
    k.log([-1.41,1.56,.58],[1.37,1.62,.58],.17,.19,bark);
    for(let j=-2;j<=2;j++) k.block(j*.38,0,.48,.374,2.78,.16,oak);
    for(let j=-1;j<=1;j++) k.block(j*.32,.72,.61,.24,.46,.1,light);
    k.beam([-1.21,-.28,.74],[1.23,-.07,.72],.21,.32,bark);
    k.block(.44,-.27,.92,.28,.38,.15,{kind:'brass',color:'#d19842'});
    k.oval(.44,-.26,1.01,.047,.08,.016,{color:'#201512'});
  });
  yield;
  for(let i=0;i<(low?560:1600);i++){
    const a=i*2.4, r=Math.sqrt(k.r(0,1)), x=14.8*r*Math.sin(a), z=18.8*r*Math.cos(a);
    if(pondRadius(x,z)<1.1 || (Math.abs(z)<1.6&&x>2) || (Math.abs(x)<1.7&&z>3)) continue;
    const y=moss(x,z)-.07, size=k.r(.14,.52);
    const leaf:Look={kind:'leaf',color:i%2?'#7e9434':'#b2bd49'};
    for(const j of [-1,1]) k.tube([[x,y,z],[x+.16*j,y+size,z+.1]],t=>.061-.059*t,leaf,3,false);
    if(i%8===0) k.oval(x+.16,y+size,z+.1,.11,.069,.1,i%3?butter:{color:'#fff3d4'},5);
    if(i%80===0) yield;
  }
  k.bind();
  for(let i=0;i<3;i++) {
    const x=4+i, z=13.5-i;
    k.oval(x,15,z,.19,.18,.34,{color:'#363344'});
    for(const s of [-1,1]) k.tube([[x,15,z],[x+.44*s,15.31,z],[x+.84*s,15.09,z]],t=>.115*(1-t)+.01,{color:'#40404b'},5);
    k.bind(joint.birds+i);
  }
}

// All three beds share a draw. The flowers fold while the sleeper is
// there, then open again as it leaves. A late visitor sees the same flowers.
export function* flowers() {
  const k=new Kit(152), ranges:number[]=[0];
  for(const h of BEDS) {
    for(let i=0;i<106;i++) {
      const a=i*2.4, r=k.r(.65,1.16), {x,z}=world(h,14*r*Math.sin(a),18*r*Math.cos(a));
      const y=groundHeight(x,z), top=y+k.r(.32,.86);
      k.tube([[x,y-.18,z],[x+.13,top,z]],.031,{color:'#899031'},4);
      for(let j=0;j<5;j++) k.turned([[0,-.035],[.095,.025],[0,.06]],i%3?butter:{color:'#fff0cd'},5,
        x+.13+.116*Math.cos(j*tau/5),top,z+.116*Math.sin(j*tau/5));
      k.turned([[.072,-.014],[.08,.055],[0,.091]],{color:'#dd742c'},6,x+.13,top,z);
      if(i%30===0) yield;
    }
    ranges.push(k.size);
  }
  const g=k.build(), mesh=new Mesh(g,paint({local:true}));
  mesh.receiveShadow=true;
  const p=g.getAttribute('position'), rest=p.array.slice(), bloom=[-1,-1,-1];
  function open(bed:number,since:number) {
    for(let i=0;i<3;i++) {
      const age=(since+800*(bed-i)+2400)%2400, t=Math.min(1,Math.max(0,(age-22)/6),Math.max(0,(1970-age)/6));
      if(t===bloom[i]) continue;
      bloom[i]=t;
      for(let j=ranges[i];j<ranges[i+1];j++) p.setY(j,rest[3*j+1]-(1-t)*1.6);
      p.needsUpdate=true;
    }
  }
  return {mesh,open};
}
