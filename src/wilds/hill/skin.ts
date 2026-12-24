import { BufferAttribute, Matrix4, Mesh, MeshDepthMaterial, RGBADepthPacking, Sphere, Vector3 } from 'three';
import type { BufferGeometry } from 'three';

import { Kit, type Look } from '../../engine/kit.ts';
import { makePaint } from '../../engine/paint.ts';
import { VALLEY_GLSL, valleyMaps } from '../../engine/land.ts';
import { HIPS, type Hill, local, rootTop } from '../../../shared/hill.ts';
import { smoothstep as ease } from '../../../shared/noise.ts';
import type { Whiskers } from './ride.ts';

// One painted skin and the same bends in the shadow pass. The sole is
// nailed to the land. The top of the leg belongs to the moving shoulder.
export const joint = { still:0, foot:1, root:5, eye:6, ear:8, nose:10, water:11, wood:12, birds:13 };
const bones = 16;
const bend = `
  int i = int(aJoint);
  mat4 m = uBone[i];
  float w = 1.;
  if (i>=1 && i<=4) w = 1.-smoothstep(2.7,14.,position.y);
  if (i==5) w = clamp((position.x-8.)/16.,0.,1.);
  if (i==12) w = smoothstep(21.,32.,position.y);
  transformed = mix(position, (m * vec4(position,1.)).xyz, w);
  if (i>=1 && i<=4 && position.y<1.8) {
    vec3 foot = (modelMatrix * vec4(transformed,1.)).xyz;
    float ground = bed(foot.xz,1.);
    // Soft sole follows the slope across its entire width. Keep the
    // centre at the exact footfall and let the toes curl on the lift.
    vec2 hip = vec2(i<=2?7.:-7.,i==1||i==3?-9.:8.);
    vec3 centre = (modelMatrix * m * vec4(hip.x,0.,hip.y,1.)).xyz;
    float level = bed(centre.xz,1.);
    float contact = 1.-smoothstep(.12,1.35,centre.y-level);
    transformed.y += clamp(ground-level,-1.9,1.9)*(1.-smoothstep(-.3,1.8,position.y))*contact;
  }
`;

export class Skin extends Kit {
  private readonly joints:number[]=[];
  readonly far:boolean;
  constructor(far:boolean) { super(231); this.far=far; }
  bind(id=joint.still): void { while (this.joints.length<this.size) this.joints.push(id); }

  // Radius in x, y, z. Rings shrink a little unevenly towards the crown.
  oval(x:number,y:number,z:number,rx:number,ry:number,rz:number,look:Look,n=8,rough=0):void {
    const p:number[]=[], ns:number[]=[], uv:number[]=[], idx:number[]=[];
    const rows = Math.max(3, Math.ceil(n*.64));
    for(let j=0;j<=rows;j++) for(let i=0;i<n;i++) {
      const a=i/n*Math.PI*2, b=j/rows*Math.PI;
      const u=Math.cos(a)*Math.sin(b), v=-Math.cos(b), w=Math.sin(a)*Math.sin(b);
      const k=1+rough*(.6*Math.sin(3*u+4*v)+.4*Math.sin(5*w-u+v));
      p.push(x+rx*u*k,y+ry*v*k,z+rz*w*k);
      const l=Math.hypot(u/rx,v/ry,w/rz);
      ns.push(u/rx/l,v/ry/l,w/rz/l); uv.push(a*rx,b*ry);
      if(j<rows) {
        const t=j*n+i, next=j*n+(i+1)%n;
        idx.push(t,t+n,next,next,t+n,next+n);
      }
    }
    this.tris(p,ns,uv,idx,look);
  }

  shape():BufferGeometry {
    this.bind();
    return this.build().setAttribute('aJoint',new BufferAttribute(new Uint8Array(this.joints),1));
  }
}

export function dressed(geo:BufferGeometry,palette:Matrix4[]):Mesh {
  const mat=makePaint({local:true}), depth=new MeshDepthMaterial({depthPacking:RGBADepthPacking});
  geo.boundingSphere=new Sphere(new Vector3(0,14,2),37);
  for(const m of [mat,depth]) {
    const paint=m.onBeforeCompile.bind(m);
    m.onBeforeCompile=(s,r)=>{
      paint(s,r);
      s.uniforms.uBone={value:palette};
      Object.assign(s.uniforms,valleyMaps);
      s.vertexShader=VALLEY_GLSL+'\nattribute float aJoint; uniform mat4 uBone['+bones+'];\n'+s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n'+bend);
      if(m===mat) {
        s.vertexShader=s.vertexShader.replace('vec3 paintN = objectNormal;', 'vec3 paintN = mix(objectNormal,mat3(m)*objectNormal,w);');
        s.fragmentShader=s.fragmentShader.replace('dist * uFog.x * reach','dist * uFog.x * reach * mix(1.,.52,smoothstep(120.,420.,dist))');
      }
    };
    m.customProgramCacheKey=()=>m===mat?'hill':'hill-depth';
  }
  const mesh=new Mesh(geo,mat);
  mesh.customDepthMaterial=depth;
  mesh.castShadow=mesh.receiveShadow=true;
  return mesh;
}

const move=new Matrix4();
const pivot=(m:Matrix4,x:number,y:number,z:number)=>m.premultiply(move.makeTranslation(x,y,z)).multiply(move.makeTranslation(-x,-y,-z));
export const palette=()=>Array.from({length:bones},()=>new Matrix4());
export function pose(b:Matrix4[], h:Hill, face:Whiskers):void {
  for(const [i,f] of h.feet.entries()) {
    const [x,z]=HIPS[i], q=local(h,f), step=h.walking ? 1-ease(0,1.3,f.age) : 0;
    const sole=b[joint.foot+i].makeRotationY(f.yaw-h.yaw);
    sole.elements[5]=.04+.96*h.awake;
    sole.setPosition(q.x,f.y-h.y-.14*step,q.z).multiply(move.makeTranslation(-x,0,-z));
  }
  b[joint.root].makeTranslation(0,h.root-h.y-rootTop(24,0),0);
  for(let i=0;i<2;i++) {
    const sign=i?1:-1, turn=sign===face.side?face.look:0, tick=Math.max(0,1-Math.abs(h.time%40-8));
    const shut=1-(1-h.blink)*ease(.34,.88,h.awake);
    pivot(b[joint.eye+i].makeScale(1,.03+(1-shut)*(1+.55*turn),1),sign*5.05,9.55,22.45)
      .premultiply(move.makeTranslation(0,turn*.24-shut*.2,-shut*.52));
    pivot(b[joint.ear+i].makeRotationZ(sign*(tick*.3+turn*.56-.26*face.sniff)),sign*5.3,12,16);
  }
  pivot(b[joint.nose].makeRotationX(face.sniff*.23+h.breath*.021),0,7.5,23);
  const walk=h.walking ? 1 : 0;
  pivot(b[joint.wood].makeRotationZ(walk*.045*Math.sin((h.beat-1.6)*Math.PI/4)),0,22,0);
  pivot(b[joint.water].makeRotationX(walk*.032*Math.sin((h.beat-.6)*Math.PI/2)),0,23.72,1);
  for(let i=0;i<3;i++) {
    const t=h.beat+i*.28, f=walk*Math.sin(Math.PI*Math.min(t/8,1))**2;
    b[joint.birds+i].makeTranslation(f*(i-1)*4, f*(6+i)+.38*f*Math.sin(t*13),-f*4);
  }
}
