import { AdditiveBlending, Group, InstancedMesh, Matrix4, PlaneGeometry, ShaderMaterial, Vector3 } from 'three';
import { groundHeight } from '../../shared/plan.ts';
import { bankAt, brink, reserved, roadDistance, RUNS, SOG } from '../../shared/wilds.ts';
import { rng } from '../../shared/noise.ts';
import { Kit } from '../engine/kit.ts';
import { paint } from '../engine/paint.ts';
import { U } from '../engine/uniforms.ts';
import { makeTufts, type Tuft } from '../engine/land.ts';

export function* banks() {
  const group = new Group(), rand = rng(175), m = new Matrix4(), size = new Vector3();
  const pads = new Kit(7), moss = {color:'#658545',moss:.45};
  for (let i = 0; i < 4; i++) {
    const x=Math.cos(i*2)*.47, z=Math.sin(i*2)*.47, r=.24+rand()*.19;
    pads.log([x,-.03,z],[x,.036,z],r,r,moss,9);
    if (i===0) for(let j=0;j<6;j++) pads.rock(x+.074*Math.cos(j),.118,z+.074*Math.sin(j),.06,.105,.048,
      {color:'#ebc5fa',kind:'glow',glow:.9},3);
  }
  const lilies = new InstancedMesh(pads.build(),paint({},true),360);
  lilies.count=0;
  const tufts: Tuft[]=[];
  for (let i=0;i<3100;i++) {
    if(i%40===0) yield;
    const x=-293+rand()*183, z=135+rand()*191, y=groundHeight(x,z);
    if (Math.hypot(x+205,z-232)>123 || bankAt(x,z)<0 || roadDistance(x,z)<6 || reserved(x,z,2)) continue;
    if (y<SOG-.16 && lilies.count<360) {
      lilies.setMatrixAt(lilies.count++,m.makeRotationY(rand()*6.28).scale(size.setScalar(.51+rand()*.68)).setPosition(x,SOG,z));
    }
    if (Math.abs(y-SOG)<.18) {
      for(let j=0;j<6;j++) {
        const a=x+rand()*1.6, b=z+rand();
        tufts.push({plant:'reed',x:a,y:groundHeight(a,b)-.12,z:b,wide:.68,tall:1.12+rand(),tint:[.43,.76,.51]});
      }
    }
  }
  group.add(lilies,makeTufts(tufts));
  const stone=new Kit(41);
  stone.rock(0,0,0,1,1,1,{color:'#786253',kind:'stone',moss:.35},5);
  const rocks = new InstancedMesh(stone.build(),paint({},true),1600);
  rocks.count=0;
  for (const line of RUNS) for (const [x,z,y,w] of line) {
    if (rand()<.14) yield;
    for (const side of [-1,1]) {
      if(rand()>.35) continue;
      for (let j=0;j<4;j++) {
        const a=x+side*w*(.72+rand()*.30), b=z+rand()*2;
        const h=groundHeight(a,b);
        if (h>y+.22 || h<y-1.6 || roadDistance(a,b)<5 || reserved(a,b,1.1)) continue;
        const s=.22+rand()*.59;
        rocks.setMatrixAt(rocks.count++,m.makeRotationY(rand()*6).scale(size.set(s*1.34,s+.17,s)).setPosition(a,h,b));
      }
    }
  }
  for(const x of [-14,-13,-5,8,9,17,18,19]) {
    const s=rand()*1.1+.84;
    rocks.setMatrixAt(rocks.count++,m.makeRotationY(x).scale(size.set(s*1.2,1.7,s*1.35)).setPosition(x,-18.4,brink(x)-1.6));
  }
  for(const i of [24,56,88]) for(const step of [-1,0,1]) {
    const [x,z,y,w]=RUNS[2][i+step], [a,b]=RUNS[2][i+step+1], angle=Math.atan2(a-x,b-z);
    for(const side of [-1,1]) for(let j=0;j<7;j++){
      const d=side*(w-.22+rand()*2.4), s=.52+rand()*1.23;
      const px=x+Math.cos(angle)*d+rand()-.5,pz=z-Math.sin(angle)*d+rand()-.5;
      rocks.setMatrixAt(rocks.count++,m.makeRotationY(rand()*6).scale(size.set(s,Math.max(s*1.5,y-groundHeight(px,pz)+.32),s))
        .setPosition(px,y-.84+rand()*.49,pz));
    }
    yield;
  }
  rocks.receiveShadow=true;
  group.add(rocks);
  return group;
}

/** Sunlit droplets lift in sheets from the plunge pools. */
export function spray() {
  const mat = new ShaderMaterial({
    uniforms: U, transparent:true,depthWrite:false,blending:AdditiveBlending,
    vertexShader:`uniform float uTime; varying vec2 st; varying float fade;
      void main(){
        float id=float(gl_InstanceID), life=fract(id*.534+uTime*.23);
        vec3 a=instanceMatrix[3].xyz;
        float scale=a.z>600.?4.:1.;
        vec4 p=viewMatrix*vec4(a+vec3(sin(id+life*3.),life*2.,life)*scale,1.);
        p.xy+=position.xy*(2.+life*3.)*scale;
        gl_Position=projectionMatrix*p;
        fade=sin(life*3.14159)*smoothstep(0.,3.,-p.z);
        st=uv*2.-1.;
      }`,
    fragmentShader:`uniform float uNight; uniform sampler2D uDetail; varying vec2 st; varying float fade;
      void main(){
        float soft=max(0.,1.-dot(st,st));
        gl_FragColor=vec4(mix(vec3(1.,.84,.63),vec3(.3,.56,1.),uNight),.20*fade*soft*soft*texture2D(uDetail,st*.25).r);
      }`,
  });
  const mist=new InstancedMesh(new PlaneGeometry(),mat,164), rand=rng(221);
  const m=new Matrix4();
  mist.count=0;
  for(let i=0;i<56;i++) {
    const x=-14+rand()*32;
    mist.setMatrixAt(mist.count++,m.makeTranslation(x,-23-rand()*18,brink(x)+rand()*9));
  }
  const creek=RUNS[2];
  for(const i of [25,57,89]) for(let j=0;j<36;j++) {
    const [x,z,y]=creek[i];
    mist.setMatrixAt(mist.count++,m.makeTranslation(x-rand()*2,y-.63,z+rand()*6-3));
  }
  mist.renderOrder=8;
  return mist;
}
