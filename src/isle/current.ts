import { DoubleSide, InstancedMesh, Matrix4, PlaneGeometry, ShaderMaterial } from 'three';
import type { Vector4 } from 'three';
import { GLSL_WORLD, U } from '../engine/uniforms.ts';
import { quality } from '../engine/quality.ts';
import { CELLS } from './ground.ts';
import type { IsleUniforms } from './ground.ts';

export function runningWater(u: IsleUniforms, rings: Vector4[]) {
  return new ShaderMaterial({
    transparent: true, depthWrite: false, side: DoubleSide, forceSinglePass: true,
    defines: { LAMPS: quality.lamps }, uniforms: { ...U, ...u, uWade: { value: rings } },
    vertexShader: `
      attribute vec4 water; varying vec4 vFlow; varying vec3 vW;
      void main(){
        vFlow=water; vW=position;
        vW.y+=smoothstep(0.2,2.0,length(water.yz))*min(0.055,water.x*0.25)*sin(dot(position.xz,vec2(5.0,8.0)));
        gl_Position=projectionMatrix*modelViewMatrix*vec4(vW,1.0);
      }`,
    fragmentShader: `${GLSL_WORLD}
      varying vec4 vFlow; varying vec3 vW;
      uniform vec3 uShallow, uDeepCol; uniform float uWaterY, uLandHalf;
      uniform sampler2D uLandMap;
      uniform vec4 uWade[4];
      // Two short journeys through the same texture. Reset each one while the other is visible.
      vec4 drift(vec2 p, vec2 v){
        float a=fract(uTime*0.72), b=fract(a+0.5);
        return mix(texture2D(uDetail,p-v*a),texture2D(uDetail,p-v*b+0.39),abs(a*2.0-1.0));
      }
      void main(){
        if(vFlow.x<0.012 || vW.y<uWaterY+0.025) discard;
        vec2 p=vW.xz, vel=vFlow.yz;
        vec2 uv=((p+uLandHalf)/(2.0*uLandHalf)*${CELLS}.0+0.5)/${CELLS+1}.0;
        float speed=length(vel), fast=smoothstep(0.26,1.85,speed);
        vec2 dir=vel/max(0.01,speed);
        vec4 grain=texture2D(uDetail,p*0.32), run=drift(p*0.35,vel*0.19);
        float depth=min(vFlow.x*1.4,vW.y-texture2D(uLandMap,uv).r+0.025)+(grain.r-0.52)*0.13;
        if(depth<0.002)discard;
        vec2 bevel=texture2D(uDetailN,p*vec2(0.092,0.19)+vec2(0.021,-0.038)*uTime).rg-0.5;
        bevel+=0.48*(texture2D(uDetailN,p*0.39-vec2(0.023,0.041)*uTime).rg-0.5);
        vec2 slope=bevel*(0.28+fast*0.34);
        for(int i=0;i<4;i++){
          float t=uTime-uWade[i].z; if(t>3.0 || t<0.0)continue;
          vec2 d=p-uWade[i].xy; float r=length(d)-t*1.4;
          slope+=normalize(d+0.001)*sin(r*22.0)*exp(-r*r*10.0-t)*uWade[i].w*0.34;
        }
        vec3 face=normalize(cross(dFdx(vW),dFdy(vW))); if(face.y<0.0)face=-face;
        float fall=smoothstep(0.12,0.46,1.0-face.y)*fast;
        float riffle=sin((p.y+0.4*p.x+grain.r*0.45)*15.0+run.g*3.2)*fast;
        vec3 n=normalize(vec3(slope.x,1.0,slope.y)+vec3(dir.x,0.0,dir.y)*riffle*0.1+face*fall);
        vec3 eye=normalize(cameraPosition-vW), R=reflect(-eye,n); R.y=abs(R.y);
        float fres=0.09+0.82*pow(1.0-max(dot(n,eye),0.0),3.5);
        vec3 light=uSkyMid*0.53+uSunCol*0.19+lampLight(vW,n);
        vec3 body=mix(uShallow*vec3(0.69,1.23,1.07),uDeepCol,1.0-exp(-depth*1.65))*light;
        vec3 c=mix(body,skyColor(R)*0.68,fres);
        float flash=pow(max(dot(n,normalize(uSunDir+eye)),0.0),210.0);
        c+=uSunCol*flash*1.1;
        for(int i=0;i<LAMPS;i++){
          vec3 d=uLamp[i].xyz-vW; float reach=length(d)/(uLamp[i].w*2.6); if(reach>1.0 || d.y<0.0)continue;
          vec3 stretch=vec3(1.0,0.27,1.0);
          float shine=max(0.0,dot(normalize(R*stretch),normalize(d*stretch)));
          c+=uLampCol[i]*uLampPower*(1.0-reach)*(1.8*pow(shine,520.0)+0.032*pow(shine,48.0));
        }
        float bank=(1.0-smoothstep(0.035,0.14,depth))*smoothstep(0.44,0.65,grain.r+run.b*0.33);
        float thread=drift(p*0.89-dir*dot(p,dir)*0.52,dir*0.78).g;
        float white=fast*smoothstep(0.58,0.84,run.r*0.64+thread*0.41+riffle*0.15+fall*0.29);
        float foam=clamp(bank*0.43+white+fall*0.37,0.0,0.94);
        c=mix(c,(light+0.19)*vec3(0.89,1.0,0.98),foam);
        float opacity=clamp(0.11+depth*0.65+fres+foam+fast*0.18,0.0,0.96)*smoothstep(0.014,0.095,depth)*smoothstep(0.012,0.044,vFlow.x);
        gl_FragColor=vec4(air(c,vW,cameraPosition),opacity);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
}

// One instanced draw for the steepest drops. The upper edge leaves the ledge
// horizontally, then gravity bends the sheet down to the next surface.
export class Lips extends InstancedMesh<PlaneGeometry, ShaderMaterial> {
  private readonly frame = new Matrix4();
  constructor() {
    super(new PlaneGeometry(1, 1, 4, 6), new ShaderMaterial({
      transparent: true, side: DoubleSide, depthWrite: false, forceSinglePass: true,
      uniforms: U, defines: { LAMPS: quality.lamps },
      vertexShader: `varying vec2 st; varying vec3 w;
        void main(){
          float t=1.0-uv.y;
          st=vec2(uv.x,t);
          w=(instanceMatrix*vec4(position.x*(1.0-0.17*t),-t*t,t,1.0)).xyz;
          gl_Position=projectionMatrix*viewMatrix*vec4(w,1.0);
        }`,
      fragmentShader: `${GLSL_WORLD}
        varying vec2 st; varying vec3 w;
        void main(){
          vec4 run=texture2D(uDetail,vec2(st.y*0.27-uTime*0.58,st.x*0.23));
          float white=smoothstep(0.34,0.85,run.g+0.21*run.r+0.27*st.y);
          vec3 c=mix(vec3(0.16,0.41,0.46),vec3(0.92,0.97,1.0),white);
          c*=uSkyMid*0.74+uSunCol*0.15+lampLight(w,vec3(0,1,0))+0.09;
          float alpha=smoothstep(0.0,0.27,min(st.x,1.0-st.x))*smoothstep(0.0,0.12,st.y);
          gl_FragColor=vec4(air(c,w,cameraPosition),alpha*(0.23+white*0.62));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`
    }), quality.land < 130 ? 28 : 64);
    this.frustumCulled = false; this.renderOrder = 4; this.count = 0;
  }
  pour(x: number, y: number, z: number, dx: number, dz: number, fall: number): void {
    if (this.count >= this.instanceMatrix.count) return;
    this.frame.set(dz*1.32,0,dx,x, 0,fall,0,y, -dx*1.32,0,dz,z, 0,0,0,1);
    this.setMatrixAt(this.count++, this.frame);
  }
}
