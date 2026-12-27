import { BufferAttribute, BufferGeometry, DoubleSide, Mesh, ShaderMaterial } from 'three';
import { brink, OLD_LAKE, RUNS, SOG, wildWater, WORLD, type LinePoint } from '../../shared/wilds.ts';
import { valleyMaps, VALLEY_GLSL } from '../engine/land.ts';
import { GLSL_WORLD, U } from '../engine/uniforms.ts';
import { quality } from '../engine/quality.ts';
import { rippleTexture } from '../engine/water.ts';
import { finish } from '../engine/slices.ts';

/** Across, along and down: keep the stream's coordinates as it tips over each ledge. */
export const river = () => finish(riverSteps());
export function* riverSteps(): Generator<void, Mesh<BufferGeometry, ShaderMaterial>> {

  const pos: number[] = [], data: number[] = [], indices: number[] = [];
  const join = (a: number, n: number) => indices.push(a,a+n,a+1,a+1,a+n,a+n+1);
  for (const [which,source] of RUNS.entries()) {
    // Round each corner of the fast runs with a quadratic through the two midpoints.
    const line:LinePoint[]=[];
    source.forEach((p,i)=>{
      const a=source[i-1],b=source[i+1];
      if(which!==2 || !a || !b || a[2]-b[2]<.6) { line.push(p); return; }
      for(let j=0;j<6;j++){
        const t=j/6, u=(1-t)**2*.5, v=t*t*.5;
        const at=(k:number)=>a[k]*u+b[k]*v+p[k]*(1-u-v);
        line.push([at(0),at(1),at(2),at(3)]);
      }
    });
    let run = 0;
    const cols = which === 1 ? 64 : 12;
    const [endX,endZ,endY,endW]=line[line.length-1];
    // Meet the shared water level at each point of the horseshoe, not at the old straight end.
    const lip = which===1 ? Array.from({length:cols+1},(_,j) => {
      const across=(j/cols*2-1)*(endW+2.4), x=endX+across, z=brink(x);
      return { x,z,across,y:wildWater(x,z,WORLD.below) ?? endY };
    }) : [];
    yield;
    for (const [i,[x,z,y,w]] of line.entries()) {
      if (i%8===7) yield;
      const a = line[Math.max(0,i-1)], b = line[Math.min(line.length-1,i+1)];
      const dx = b[0]-a[0], dz = b[1]-a[1], len = Math.hypot(dx,dz);
      const speed = Math.min(1,(a[2]-b[2])/len*2.4);
      run += Math.hypot(x-a[0],z-a[1],y-a[2]);
      for (let j=0;j<=cols;j++) {
        const across = (j/cols*2-1)*(w+2.4), k = pos.length/3;
        const px=x+dz/len*across;
        if (which===1 && z>600) {
          const t=(z-600)/(endZ-600), edge=lip[j];
          pos.push(px, y+(edge.y-endY)*t, z-dx/len*across*(1-t)+(edge.z-endZ)*t);
        } else {
          const curl=which===2 ? speed*(.22+.24*Math.sin(across*3.2+run*.38)) : 0;
          pos.push(px+curl*dx/len,y+curl*.68,z-dx/len*across+curl*dz/len);
        }
        data.push(across,run,speed,0);
        if (i && j) join(k-cols-2,cols+1);
      }
    }
    if (which !== 1) continue;
    // A continuous turning lip. Split the curtain into longer and shorter veils below.
    for(let i=1;i<=30;i++) for(let j=0;j<=cols;j++) {
      const t=i/30, k=pos.length/3, {x,y,z,across}=lip[j];
      pos.push(x+across*.09*t*t, y-70*t*t, z+t*(14+2*Math.sin(j*13.2)));
      data.push(across,run+64*t*t+6*t,1,3);
      if(j) join(k-cols-2,cols+1);
    }
    yield;
  }
  for (const [x,z,y,r,type] of [[-205,232,SOG,128,1],[OLD_LAKE.x,OLD_LAKE.z,0,100,2]]) {
    const k = pos.length/3;
    for (const v of [-r,r]) for(const u of [-r,r]) {
      pos.push(x+u,y,z+v); data.push(u,v,0,type);
    }
    join(k,2);
  }
  const g = new BufferGeometry();
  g.setAttribute('position',new BufferAttribute(new Float32Array(pos),3));
  g.setAttribute('course',new BufferAttribute(new Float32Array(data),4));
  g.setIndex(indices);
  yield;

  const m = new ShaderMaterial({
    uniforms: { ...U, ...valleyMaps, ripple: { value: rippleTexture() } },
    defines: { LAMPS: quality.lamps }, side: DoubleSide,
    vertexShader: `attribute vec4 course; varying vec3 p; varying vec4 stream; uniform float uLake;
      void main() {
        stream=course; p=position;
        if(course.w==2.) p.y=uLake;
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
    fragmentShader: `${GLSL_WORLD}
      ${VALLEY_GLSL}
      varying vec3 p; varying vec4 stream; uniform sampler2D ripple;
      void main(){
        bool bog = stream.w==1. && p.z<500.;
        bool lake = stream.w==2. && p.z<500.;
        if(bog && length(stream.xy)>128.) discard;
        if(lake && !inLake(p.xz)) discard;
        if(!lake && !bog && p.z < 67.9) discard;
        float deep = max(0.,p.y-texture2D(uRelief,valleyUv(p.xz)).x);
        float lip=smoothstep(615.,644.,p.z);
        float fast=max(stream.z,lip);
        float t=uTime*(lake || bog ? .04 : 1.35);
        vec2 q=vec2(stream.x,stream.y-t);
        vec4 a=texture2D(ripple,q*vec2(.14,.095));
        vec4 b=texture2D(ripple,q*.24+vec2(.23,-.08*t));
        float lace=texture2D(uDetail,vec2(q.y*.055-t*.035,q.x*.20)).g;
        float foam=(1.-smoothstep(.08,.48,deep+.19*(a.a-.5)))*.84;
        foam=max(foam,fast*smoothstep(.31,.84,lace*.67+a.a*.51));
        float drop = (1.-smoothstep(-22.,-16.,p.y))*step(600.,p.z);
        if(p.z>620. && p.y < -17.6){
          float veil=texture2D(uDetail,vec2(q.y*.016,q.x*.31)).g;
          foam=mix(foam,smoothstep(.24,.78,veil*.6+a.a*.37+lace*.35),drop);
        }
        vec3 view=normalize(cameraPosition-p);
        vec3 n=normalize(vec3((a.xy+b.xy-1.)*(bog?.05:.18),1.).xzy);
        vec3 r=reflect(-view,n); r.y=abs(r.y);
        vec3 light=uSkyMid*.42+uSunCol*.21+vec3(.04,.08,.13);
        vec3 ink=bog ? vec3(.009,.076,.065) : mix(vec3(.13,.54,.44),vec3(.014,.20,.28),smoothstep(.05,1.6,deep));
        vec3 c=mix(ink*light,skyColor(r)*.77,(.07+.8*pow(1.-max(0.,dot(n,view)),4.))*(bog?.56:1.));
        c+=uSunCol*pow(max(0.,dot(r,uSunDir)),240.)*.72;
        c=mix(c,light*vec3(.86,1.,1.12),foam);
        // Long drawn threads catch more blue than the water lying flat.
        float streak=texture2D(uDetail,vec2(q.y*.009-t*.06,q.x*.064)).g;
        float glint=smoothstep(.40,.86,streak*.43+a.a*.27+lace*.45);
        vec3 veil=mix(vec3(.008,.17,.32),vec3(.33,.73,.80),smoothstep(.24,.74,streak));
        c=mix(c,veil*light+vec3(.74,.84,.87)*glint*(1.-.5*uNight),max(fast,drop)*.78);
        c+=lip*vec3(.05,.15,.21)*(.35+lace);
        c+=drop*vec3(.04,.08,.14);
        c*=1.-drop*.22*(1.-glint);
        c=mix(c,mix(vec3(2.,1.32,.88),vec3(.27,.52,1.),uNight),1.-smoothstep(-73.,-26.,p.y));
        c+=lampLight(p,n)*.55;
        gl_FragColor=vec4(air(c,p,cameraPosition),1.);
      }`,
  });
  const mesh = new Mesh(g,m); mesh.name='wild-water';
  return mesh;
}
