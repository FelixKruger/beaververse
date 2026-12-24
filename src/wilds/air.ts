import { Color, InstancedMesh, Matrix4, PlaneGeometry, ShaderMaterial, SphereGeometry, Vector4 } from 'three';
import type { Vector3 } from 'three';
import { rng, smoothstep } from '../../shared/noise.ts';
import { ZONES, zonesAt, type ZoneId } from '../../shared/wilds.ts';
import { quality, tier } from '../engine/quality.ts';
import { GLSL_WORLD, U } from '../engine/uniforms.ts';
import type { Stage } from '../engine/stage.ts';

// Density, floor, pooling, saturation, wind, then filters for mist, high sky and sun.
const script: Record<ZoneId,[number,number,number,number,number,string,string,string]> = {
  longgrass: [.78,0,.14,1.09,.48,'#ffe4b1','#9cdfff','#ffdc99'],
  sogwood: [1.55,-1,.60,1.14,.21,'#5bbcbf','#7876b2','#9bd9b2'],
  redleaf: [.95,6,.22,1.15,.52,'#ffc083','#9676a2','#ffad61'],
  olddam: [.84,-9,.21,1.04,.34,'#ffdda0','#c6deeb','#ffca80'],
  whitetooth: [.55,8,.34,1.08,.43,'#97cfff','#7287eb','#ffddb0'],
  windysteps: [.72,1,.10,1.13,.96,'#bfe8ff','#76d7eb','#fff4c9'],
  drop: [.66,-23,.32,1.12,.66,'#ffb6b9','#b590e9','#ffb385'],
};

export function mood(stage: Stage, at: Vector3) {
  const {x,z} = at, amount = smoothstep(57,110,Math.hypot(x,z-6)), w = zonesAt(x,z);
  const fog = new Color(0), blue = new Color(0), sun = new Color(0), tint = new Color();
  let density=0, floor=0, mist=0, saturation=0, wind=0;
  for(const {id} of ZONES) {
    const [d,h,m,s,v,f,b,l] = script[id], k=w[id];
    density+=d*k; floor+=h*k; mist+=m*k; saturation+=s*k; wind+=v*k;
    fog.add(tint.set(f).multiplyScalar(k)); blue.add(tint.set(b).multiplyScalar(k)); sun.add(tint.set(l).multiplyScalar(k));
  }
  const night=U.uNight.value, value=1-.82*night;
  U.uFog.value.x*=1+amount*(density-1);
  U.uFog.value.y=amount*floor;
  U.uFog.value.w+=(mist+.16*night-U.uFog.value.w)*amount;
  U.uWind.value.z=.5+amount*(wind-.5);
  U.uFogCol.value.lerp(fog.multiplyScalar(value),amount*.42);
  U.uSkyTop.value.lerp(blue.multiplyScalar(value*.48),amount*.36);
  U.uSkyLow.value.lerp(fog,amount*.44);
  U.uSunCol.value.lerp(sun.multiplyScalar(3.9),amount*.44*(1-night));
  stage.sun.color.copy(U.uSunCol.value);
  stage.hemi.color.lerp(blue.multiplyScalar(.94),amount*.25);
  stage.picture.grade.saturation=1.12+(saturation-1.12)*amount;
  stage.picture.grade.exposure*=1+amount*night*.18;
}

/** Two banks of solid, side-lit billows. At the brink you look down on their backs. */
export function clouds(below: boolean) {
  const lite=tier==='low', rnd=rng(below ? 15 : 42), count=below ? 104 : 40;
  const mat=new ShaderMaterial({
    uniforms: U, transparent:!below, depthWrite:below, defines:{LAMPS:quality.lamps, BELOW:below?1:0},
    vertexShader:`varying vec3 p,n; uniform float uTime;
      void main(){
        p=(instanceMatrix*vec4(position,1.)).xyz;
        n=normal;
        #if BELOW == 0
          n/=vec3(1.35,.78,1.);
          vec2 centre=instanceMatrix[3].xz;
          p.xz+=mod(centre+vec2(1.65,.54)*uTime-cameraPosition.xz+750.,1500.)-750.+cameraPosition.xz-centre;
        #else
          p.y+=sin(uTime*.19+p.x*.054+p.z*.083)*1.2;
        #endif
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
    fragmentShader:`${GLSL_WORLD} varying vec3 p,n;
      void main(){
        vec3 dir=normalize(p-cameraPosition), norm=normalize(n);
        vec2 uv=(p.xy+p.z*vec2(.32,.73))*.017-vec2(.012,.002)*uTime;
        float fluff=texture2D(uDetail,uv).r-.5;
        float light=smoothstep(-.6,.75,dot(norm,uSunDir)+fluff*.63);
        float rim=pow(1.-clamp(dot(-dir,norm),0.,1.),2.);
        float d=distance(p,cameraPosition);
        vec3 colour; float alpha=1.;
        #if BELOW == 1
          vec3 rose=mix(vec3(1.28,.54,.32),vec3(.34,.12,.40),uNight);
          vec3 cream=mix(vec3(1.72,1.30,.88),vec3(.30,.53,.95),uNight);
          colour=mix(uSkyMid*.73,rose,smoothstep(-.1,.75,norm.y+fluff));
          colour=mix(colour,cream,light*.62+rim*.36);
          colour+=cream*.40*pow(max(dot(dir,uSunDir),0.),5.);
          colour=mix(colour,uSkyLow,smoothstep(80.,420.,d));
        #else
          vec3 edge=mix(uSkyLow,uGlowCol,.47)*(1.36-.56*uNight);
          colour=mix(uSkyMid*.74+uSkyTop*.18,edge,light*.76+.21);
          colour+=.22*light*uGlowCol*pow(max(dot(dir,uSunDir),0.),6.);
          alpha=(1.-smoothstep(390.,615.,d))*smoothstep(.02,.67,dot(-dir,norm)+fluff*.14);
          if(alpha<.03) discard;
          colour=mix(colour,skyColor(dir),.11+.34*smoothstep(340.,600.,d));
        #endif
        gl_FragColor=vec4(colour,alpha);
      }`,
  });
  const mesh=new InstancedMesh(new SphereGeometry(1,lite?9:14,lite?6:9),mat,count*8), m=new Matrix4();
  for(let i=0;i<count;i++){
    const x=(rnd()-.5)*(below?650:1250), z=below?675+rnd()*288:1250*rnd();
    const y=below?-80+rnd()*17:168+rnd()*76, r=(below?18:40)+rnd()*(below?20:30);
    for(let j=0;j<8;j++){
      const t=(j-3.5)/3.5, s=r*(.22+.48*(1-t*t))*(.7+rnd()*.55);
      mesh.setMatrixAt(i*8+j,m.makeScale(s*1.35,s*(below?.60:.78),s).setPosition(x+t*r*1.66,y+s*.32,z+r*(rnd()-.5)));
    }
  }
  mesh.name=below?'cloud-sea':'clouds'; mesh.frustumCulled=false;
  return mesh;
}

/** A camera-sized volume of seeds, leaves, snow, spores or spray, and a few curling wind lines. */
export function weather() {
  const wind = new Vector4(), drift = new Vector4();
  const mat=new ShaderMaterial({
    transparent:true,depthWrite:false,uniforms:{...U,wind:{value:wind},drift:{value:drift}}, defines:{LAMPS:quality.lamps},
    vertexShader:`${GLSL_WORLD}
      uniform vec4 wind,drift; varying vec3 ink; varying float opacity; varying vec2 st;
      void main(){
        float id=float(gl_InstanceID), h=fract(id*.618034), t=uTime*(.62+.64*h);
        vec3 seed=fract(vec3(id*.3261,h,id*.9373))*vec3(44.,18.,44.);
        vec3 shift=vec3(t*(.35+wind.x*3.),t*(wind.y*.55-drift.x*1.16-drift.y*.84),t*.32);
        vec3 p=mod(seed+shift-cameraPosition+vec3(22.,9.,22.),vec3(44.,18.,44.))-vec3(22.,9.,22.);
        p.xz+=vec2(sin(t+id),cos(t*1.3+id))*(.39+.55*drift.x);
        float size=.047+.12*drift.x+.047*wind.z;
        st=uv*2.-1.;
        vec2 card=position.xy*size;
        card.x*=1.-drift.x*.86*sin(t*2.+id);
        opacity=(1.-smoothstep(10.,21.,length(p)))*smoothstep(.65,2.,length(p))*(1.-smoothstep(7.,9.,abs(p.y)));
        opacity*=.48*drift.z+drift.x+drift.y+.65*wind.x+wind.y+wind.z;
        ink=vec3(1.,.85,.51)*(.8-.52*uNight)+drift.y*vec3(.5,.72,1.);
        ink=mix(ink,vec3(1.28,.19+h*.38,.04),drift.x);
        ink=mix(ink,vec3(.41,2.6,2.25)*(1.+sin(t*3.+id)*.48),wind.y);
        ink+=wind.z*vec3(.63,.86,1.);
        if(id<7.){
          p.x+=position.x*7.; p.y+=.55*sin(position.x*5.+t)+position.y*.086;
          card=vec2(0.); opacity*=wind.x*.62;
        }
        vec4 v=viewMatrix*vec4(p+cameraPosition,1.); v.xy+=card;
        gl_Position=projectionMatrix*v;
      }`,
    fragmentShader:`varying vec3 ink; varying float opacity; varying vec2 st;
      void main(){gl_FragColor=vec4(ink,opacity*(1.-smoothstep(.13,1.,dot(st,st))));}`,
  });
  const mesh = new InstancedMesh(new PlaneGeometry(1,1,8),mat,tier==='low'?320:780);
  mesh.frustumCulled=false; mesh.renderOrder=9; mesh.name='weather';
  return {mesh,focus(at:Vector3){
    mesh.visible = at.z>66;
    if(!mesh.visible) return;
    const w=zonesAt(at.x,at.z);
    wind.set(w.windysteps,w.sogwood,w.drop,0);
    drift.set(w.redleaf,w.whitetooth,w.olddam+w.longgrass,0);
  }};
}
