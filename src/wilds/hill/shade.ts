import { InstancedMesh, Mesh, PlaneGeometry, ShaderMaterial, Vector4 } from 'three';
import { VALLEY_GLSL, valleyMaps } from '../../engine/land.ts';
import type { Hill } from '../../../shared/hill.ts';

// A penumbra on the same one-metre grid as the earth. The sun paints
// the moving silhouette separately. A dark ring spreads with each landing.
export function shade() {
  const centre=new Vector4(), paws=Array.from({length:4},()=>new Vector4());
  const mat=new ShaderMaterial({
    transparent:true, depthWrite:false,
    uniforms:{...valleyMaps,centre:{value:centre},paws:{value:paws}},
    vertexShader:`
      ${VALLEY_GLSL}
      varying vec2 p;
      void main(){
        p=(modelMatrix*vec4(position,1.)).xz;
        float y=texture2D(uRelief,valleyUv(p)).x;
        gl_Position=projectionMatrix*viewMatrix*vec4(p.x,y+.057,p.y,1.);
      }`,
    fragmentShader:`
      uniform vec4 centre,paws[4];
      varying vec2 p;
      void main(){
        vec2 d=p-centre.xy;
        vec2 q=vec2(dot(d,centre.wz*vec2(1.,-1.)),dot(d,centre.zw));
        float a=.37*(1.-smoothstep(.3,1.1,length(q/vec2(18.,24.))));
        a+=.23*(1.-smoothstep(.2,1.,length(q-vec2(0.,21.))/10.));
        for(int i=0;i<4;i++){
          float r=distance(p,paws[i].xy), age=paws[i].w;
          a+=.42*(1.-smoothstep(2.9,5.6,r))*(1.-smoothstep(.0,2.7,paws[i].z));
          a+=.22*(1.-smoothstep(0.,.7,abs(r-3.3-age*3.)))*(1.-smoothstep(.0,1.2,age));
        }
        gl_FragColor=vec4(.019,.014,.035,min(a,.72));
      }`,
  });
  const mesh=new Mesh(new PlaneGeometry(64,64,64,64).rotateX(-Math.PI/2),mat);
  // Only one foot lands at a time. The ring of dust rolls out along
  // the slope, thins, then vanishes long before the next step.
  const fall=new Vector4();
  const dust=new InstancedMesh(new PlaneGeometry(2,2),new ShaderMaterial({
    transparent:true,depthWrite:false,uniforms:{...valleyMaps,fall:{value:fall}},
    vertexShader:`
      ${VALLEY_GLSL}
      uniform vec4 fall;
      varying vec2 q;
      varying float alpha;
      void main(){
        float i=float(gl_InstanceID), a=2.4*i, v=fract(i*.317), t=fall.w;
        vec2 p=fall.xz+vec2(cos(a),sin(a))*(3.34+(1.+v)*sqrt(t));
        float y=texture2D(uRelief,valleyUv(p)).x+.17+t*(.4+.46*v);
        vec4 centre=viewMatrix*vec4(p.x,y,p.y,1.);
        q=position.xy;
        centre.xy+=q*vec2(1.,.58)*(.58+v*.63+t*.55);
        alpha=.42*smoothstep(0.,.16,t)*(1.-smoothstep(.3,2.45,t));
        gl_Position=projectionMatrix*centre;
      }`,
    fragmentShader:`
      varying vec2 q;
      varying float alpha;
      void main(){ gl_FragColor=vec4(.72,.54,.33,alpha*(1.-smoothstep(.05,1.,dot(q,q)))); }`,
  }),24);
  dust.frustumCulled=false;
  function step(h:Hill,distance:number) {
    mesh.visible=distance<80;
    mesh.position.set(Math.round(h.x),0,Math.round(h.z));
    centre.set(h.x,h.z,Math.sin(h.yaw),Math.cos(h.yaw));
    h.feet.forEach((f,i)=>paws[i].set(f.x,f.z,f.lift,h.walking?f.age:5));
    const landed=h.walking && distance<74 && h.feet.find(f=>f.age<2.45);
    dust.visible=!!landed;
    if(landed) fall.set(landed.x,landed.y,landed.z,landed.age);
  }
  return {mesh,dust,step};
}
