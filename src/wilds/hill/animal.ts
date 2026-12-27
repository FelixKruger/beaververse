import { HIPS, moss, rootTop } from '../../../shared/hill.ts';
import { smoothstep, lerp } from '../../../shared/noise.ts';
import { mixHex, type Look } from '../../engine/kit.ts';
import { joint, type Skin } from './skin.ts';

const hide:Look={kind:'fur', color:'#805b43'}, velvet:Look={kind:'fur',color:'#ba8856'};
const peat:Look={kind:'bark',color:'#523d36',moss:.36}, dark:Look={kind:'skin',color:'#342534'};
const grass:Look={kind:'leaf',color:'#84943d'}, bark:Look={kind:'bark',color:'#805131',moss:.46};
const tau=Math.PI*2;

export function shell(k:Skin):void {
  const n=k.far?28:96, rows=k.far?12:44;
  const p:number[]=[], ns:number[]=[], uv:number[]=[], idx:number[]=[], tint:number[]=[];
  for(let j=0;j<=rows;j++) for(let i=0;i<n;i++) {
    const a=i/n*tau, r=j/rows, x=15*r*Math.cos(a), z=19*r*Math.sin(a), y=moss(x,z);
    const u=moss(x-.1,z)-moss(x+.1,z), v=moss(x,z-.1)-moss(x,z+.1), l=Math.hypot(u,.2,v);
    p.push(x,y,z); ns.push(u/l,.2/l,v/l); uv.push(x,z);
    const sun=smoothstep(11,23,y+.7*Math.cos(a*9)+.7*Math.sin(x+z));
    const c=mixHex('#54422e','#a4af47',sun*.8+k.r(0,.2));
    tint.push(...c);
    if (j<rows) {
      const t=j*n+i, b=j*n+(i+1)%n;
      idx.push(t,b,t+n,b,b+n,t+n);
    }
  }
  k.tris(p,ns,uv,idx,{kind:'leaf',color:'#94a345'},tint);
  k.oval(0,10.7,0,15.15,5.2,19.1,peat,k.far?18:44,.018);
  // Broken shelves of turf, roots and folded hide below the turf line.
  for(let i=0;i<(k.far?28:114);i++){
    const a=i*2.4, r=k.r(.67,.99), x=14.7*r*Math.cos(a), z=18.8*r*Math.sin(a);
    if (Math.abs(z)<2 && x>0 || z>11 && Math.abs(x)<6) continue;
    const size=k.r(.7,2);
    k.oval(x,moss(x,z)-.65,z,size,k.r(.65,1.5),size*1.3,{kind:'leaf',color:i%3?'#6c8038':'#91a344'},k.far?5:9,.16);
    if (!k.far && r>.89) k.tube([[x*.97,moss(x,z),z*.97],[x*1.03,10,z*1.04],[x,7.6,z],[x*.88,k.r(5.1,7),z*.88]],t=>.45*(1-t)+.04,bark,6);
  }
  k.bind();
  if(k.far) {
    k.tube([[8,rootTop(8,0)-.7,0],[16,rootTop(16,0)-.7,0],[24,-.7,0]],1.04,bark,6);
    k.bind(joint.root);
    return;
  }
  for(let i=-1;i<=1;i++) {
    const z=i*.86;
    k.tube([7.9,8,10,12,14,17,20,22,24,24.5].map(x=>[x,rootTop(x,0)-.67,z+.38*Math.sin(x*.47)]),
      (t,a)=>.71+.07*Math.sin(a*4+5*t),bark,11);
  }
  for(let x=9;x<24;x+=.74) {
    const y=rootTop(x,0);
    k.oval(x,y-.12,.19*Math.sin(x*.47),.63,.17,1.48, x%2<1 ? grass : {kind:'wood',color:'#b98951'},8,.09);
    for(const s of [-1,1]) {
      const z=s*1.34+.31*Math.sin(x*.47);
      k.oval(x,y-.24,z,k.r(.3,.72),.43,.53,grass,7,.15);
      if(x<20 && x%2<1) k.tube([[x,y-.31,z],[x+.1,y-1,z*1.22],[x-.4,y-k.r(1.4,3.6),z]],t=>.116*(1-t)+.01,bark,6);
    }
  }
  k.bind(joint.root);
}

export function leg(k:Skin,i:number):void {
  const [x,z]=HIPS[i];
  // Flared feet, creases at the knee, a pale cuff where the lake was.
  k.at(x,0,z,0,()=>{
    k.turned([[0,-.6],[2.6,-.56],[3.31,-.35],[3.65,.61],[3.43,1.86],[3,3.48],[3.34,5.8],[3.09,6.05],[3.65,7.9],[4.45,10.3],[4.45,13],[0,14]],{kind:'bark',color:'#77533d',moss:.65},k.far?10:28);
    if(k.far) return;
    for(let j=0;j<3;j++) k.oval((j-1)*1.88,.68,3.28-.54*Math.abs(j-1),1.01,.78,.8,{kind:'stone',color:'#b18c64'},10,.08);
    for(let j=0;j<13;j++) {
      const a=tau*j/13, u=Math.cos(a), v=Math.sin(a);
      k.oval(u*3.14,k.r(6.8,8.3),v*3.14,1.18,k.r(1.4,3.55),1.2,j%2?grass:{color:'#596732',kind:'leaf'},8,.19);
      k.tube([[u*3.58,.18,v*3.58],[u*3.49,1.4,v*3.49],[u*3.04,3.7,v*3.04],[u*3.28,5.2,v*3.28]],t=>.06+.18*t,peat,5);
    }
    for(const y of [2.05,2.42,2.55]) k.turned([[3.21,y-.21],[3.49,y],[3.22,y+.12]],{kind:'stone',color:y===2.05?'#d1bc87':'#9e8960'},24);
  });
  k.bind(joint.foot+i);
}

export function face(k:Skin):void {
  const n=k.far?12:32;
  k.oval(0,8.7,18,6.8,6.4,7.3,hide,n,.018);
  k.oval(0,5.6,21.6,5.05,3.24,5.2,hide,n,.024);
  k.oval(0,6.21,23.4,4.9,1.66,3.84,dark,n);
  k.oval(0,7.15,23,4.6,3.9,4.5,velvet,n);
  k.oval(0,13.58,17,5.15,1.7,5.33,grass,n,.06);
  for(let i=0;i<2;i++){
    const s=i?1:-1;
    k.oval(4.2*s,7.26,21.5,2.53,2.55,3.18,hide,n,.046);
    k.oval(s*2.59,6.74,24.36,2.54,1.96,2.58,velvet,n,.036);
    k.at(s*.78,4.94,26.45,0,()=>k.block(0,0,0,1.45,1.55,.68,{kind:'wet',color:'#e9973f'},.29),-.15,s*.055);
    k.oval(s*4.89,9.61,22.09,1.53,1.21,1.26,{kind:'fur',color:'#513932'},n);
    k.at(s*4.95,10.49,22.21,s*.68,()=>{
      k.oval(0,0,0,1.67,.63,1.07,velvet,n,.03);
      k.oval(0,.43,-.16,2.19,.71,1.36,{kind:'leaf',color:'#687738'},n,.13);
    },0,-.13*s);
    if(!k.far) {
      for(let j=0;j<8;j++) {
        const x=2.85+.21*j, y=7.22+.36*Math.sin(j*4), z=26.9-.13*j;
        k.oval(s*x,y,z,.087,.085,.11,hide,6);
        if(j%3===0) k.tube(Array.from({length:9},(_,l)=>[s*(x+l*.49),y+.36*Math.sin(l*.42)-l*j*.024,z+.61*Math.sin(l*.3)]),t=>lerp(.053,.009,t),{color:'#cfb384'},5);
      }
      for(let j=0;j<4;j++) k.oval(s*(5.24+.17*j),8.53-j*.23,22.9-.22*j,.24,.15,.55,velvet,7);
    }
    k.bind();
    k.at(s*5.28,9.53,22.67,s*.68,()=>{
      k.oval(0,0,0,1.29,.75,.85,{kind:'wet',color:'#191e29'},n);
      k.oval(0,-.11,.39,1.02,.56,.56,{kind:'wet',color:'#335153'},n);
      k.oval(0,.04,.64,.66,.52,.42,{kind:'wet',color:'#101425'},n);
      k.oval(-.27,.29,1,.149,.14,.08,{kind:'glow',color:'#fff6cb',glow:.9},8);
      k.oval(.29,.05,1.03,.069,.069,.052,{color:'#dae6db'},6);
    });
    k.bind(joint.eye+i);
    k.at(s*5.71,12.35,15.37,s*.44,()=>{
      k.oval(0,0,0,1.83,2.37,1.15,hide,n,.042);
      k.oval(0,.24,.62,1.4,1.88,.68,dark,n);
      k.oval(.09*s,.14,.84,1,1.36,.49,{kind:'fur',color:'#a67154'},n);
      if(i && !k.far){
        k.turned([[0,.03],[.68,.15],[.94,.54],[.72,.58],[.41,.23],[0,.23]],bark,13,0,1.2,-1);
        for(let j=0;j<3;j++) k.oval(j*.38-.38,1.73,-1,.22,.28,.22,{color:'#ccede0'},8);
      }
    },-.29,-s*.58);
    k.bind(joint.ear+i);
  }
  k.oval(0,7.81,26.72,2.68,1.83,1.58,dark,n,.045);
  for(const s of [-1,1]) k.oval(s*1.14,7.76,27.99,.54,.39,.37,{color:'#160f1a'},n);
  k.bind(joint.nose);
}
