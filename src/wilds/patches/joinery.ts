import { Group, Mesh, type BufferGeometry, type Object3D } from 'three';
import type { Part } from '../../contract.ts';
import { Kit, type Look } from '../../engine/kit.ts';
import { takeCarving } from '../../engine/ready.ts';
import { paint } from '../../engine/paint.ts';
import { tier } from '../../engine/quality.ts';
import { groundHeight as h, type P3 } from '../../../shared/plan.ts';
import { FOOTING, here, type Ribbon } from '../../../shared/far-solids.ts';
import type { Patch } from '../patch.ts';
import type { Places } from './places.ts';

export const wood:Look={color:'#ac6338',kind:'wood'}, cut:Look={color:'#edb971',kind:'wood'},
  dark:Look={color:'#5a3428',kind:'bark'}, rope:Look={color:'#d69e58',kind:'cloth'},
  moss:Look={color:'#74943c',kind:'leaf'}, iron:Look={color:'#394155',kind:'brass'},
  white:Look={color:'#f9edd0'}, gold:Look={color:'#f7ac32',kind:'brass'},
  stone:Look={color:'#786672',kind:'stone',moss:.42}, fire:Look={color:'#ffad44',kind:'glow',glow:3};
export const tau=Math.PI*2;
export const sides=[-1,1];
export const lite=tier==='low';

// A small smooth ellipsoid. Unlike a rock it has a known bottom, front and back.
export function egg(k:Kit,x:number,y:number,z:number,w:number,t:number,d:number,look:Look|string,n=6) {
  const p:number[]=[], normals:number[]=[], uv:number[]=[], indices:number[]=[];
  const rings=Math.ceil(n*.55);
  for(let i=0;i<=rings;i++) for(let j=0;j<=n;j++){
    const a=j*tau/n,b=i*Math.PI/rings, u=Math.cos(a)*Math.sin(b), v=-Math.cos(b), q=Math.sin(a)*Math.sin(b);
    p.push(x+w*u,y+t*v,z+d*q); normals.push(u/w,v/t,q/d); uv.push(i*t,j*w);
    if(i&&j){const m=p.length/3-1; indices.push(m-n-2,m-1,m-n-1,m-n-1,m-1,m);}
  }
  k.tris(p,normals,uv,indices,typeof look==='string'?{color:look,vary:.04}:look);
}
export function ring(k:Kit,x:number,y:number,z:number,r:number,thick:number,look:Look) {
  k.turned([[r-thick,y-thick],[r+thick,y-thick],[r+thick,y+thick],[r-thick,y+thick],[r-thick,y-thick]],look,16,x,0,z);
}
export function post(k:Kit,x:number,y:number,z:number,r=.2,top=1) {
  k.log([x,Math.min(y-.5,h(x,z)-.42),z],[x,y+top,z],r*1.25,r,dark,7);
  if(top>0) {
    k.log([x,y+top-.01,z],[x,y+top+.035,z],r,r*.96,cut,7);
    ring(k,x,y+top-.2,z,r,.035,rope);
  }
}
export function* boards(k:Kit,deck:Ribbon,style:'bridge'|'rope'|'stair'|'coil'|'ladder'='bridge',omit?:P3) {
  const {points,width:w}=deck, span=style==='rope', coil=style==='coil', ladder=style==='ladder';
  for(let i=1;i<points.length;i++) {
    const [x,y,z]=points[i-1],[u,v,b]=points[i],len=Math.hypot(u-x,b-z), yaw=Math.atan2(u-x,b-z);
    const count=Math.ceil(Math.hypot(len,v-y)/(ladder?.41:coil?.65:.54));
    for(let j=0;j<count;j++){
      const t=(j+.5)/count;
      if(omit && Math.abs(x+(u-x)*t-omit[0])<.78 && Math.abs(z+(b-z)*t-omit[2])<.78) continue;
      k.at(x+(u-x)*t,y+(v-y)*t-.096,z+(b-z)*t,yaw,()=>{
        k.board(0,0,0,w+k.r(-.08,.09),.18,ladder?.17:len/count*(coil?1.15:.98),j%5===0?cut:wood);
      });
      if(j%8===7) yield;
    }
    for(const s of sides) {
      const dx=s*w*.43*Math.cos(yaw),dz=-s*w*.43*Math.sin(yaw);
      k.tube([[x+dx,y-.23,z+dz],[u+dx,v-.23,b+dz]],span?.109:.145,span?rope:dark,5);
      if(ladder||coil) continue;
      if(!span||i===1) post(k,x+dx,y,z+dz);
      if(i===points.length-1) post(k,u+dx,v,b+dz);
      if(span) k.tube([[u+dx,v-.22,b+dz],[u+dx,v+.91,b+dz]],.048,rope,5);
      k.tube([[x+dx,y+.84,z+dz],[(x+u)/2+dx,(y+v)/2+.7,(z+b)/2+dz],[u+dx,v+.84,b+dz]],.07,rope,5);
    }
    yield;
  }
}
type Update=(dt:number,time:number)=>void;
export class Yard {
  readonly group=new Group();
  readonly k=new Kit(327);
  readonly updates:Update[]=[];
  readonly play:Places;
  constructor(play:Places){this.play=play;}
  piece(k:Kit|BufferGeometry,at:P3,name:string,range=Infinity) {
    const m=new Mesh(k instanceof Kit?k.build():k,paint());
    m.position.set(...at); m.name=name; m.receiveShadow=true; m.castShadow=!lite;
    this.add(m,range);
    return m;
  }
  add(m:Object3D,range:number){
    this.group.add(m);
    if(Number.isFinite(range)) this.updates.push(()=>{
      const {x,z}=this.play.at;
      m.visible=Math.hypot(m.position.x-x,m.position.z-z)<range;
    });
  }
}
type Builder=(yard:Yard)=>Generator<void>;
/** Large fixed pieces can be carved by the two hands already shaping the land. Moving parts stay here. */
export function site(play:Places,id:string,build:Builder|{fixed:Builder; moving?:Builder; pose?:(yard:Yard,m:Mesh)=>void},sight=lite?64:86,r=9,at=here(id)):Patch {
  return {id,x:at[0],z:at[2],sight,r,...FOOTING[id],
    carve:typeof build==='function'?undefined:()=>{
      const yard=new Yard(play);
      for(const _ of build.fixed(yard)) { /* no frame to wait for in the worker */ }
      return yard.k.build();
    },
    *build():Generator<void,Part>{
      const yard=new Yard(play);
      if(typeof build==='function') {
        yield* build(yard);
        yield;
        if(yard.k.size) yard.piece(yard.k,[0,0,0],id);
      } else {
        const carved=takeCarving('place/'+id);
        if(!carved) yield* build.fixed(yard);
        const m=yard.piece(carved??yard.k,[0,0,0],id);
        build.pose?.(yard,m);
        yield;
        if(build.moving) yield* build.moving(yard);
      }
      yard.group.name=id;
      return {group:yard.group,tick(dt,time){for(const update of yard.updates) update(dt,time);}};
    },
  };
}
