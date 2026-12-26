// A jam faces down the channel along local +Z. Only the middle spar comes out whole.
import { BufferAttribute, BufferGeometry, DoubleSide, Group, Mesh, PlaneGeometry, Points, ShaderMaterial, Vector4 } from 'three';
import type { Dam, EarthField } from '../../shared/earth.ts';
import type { Flow } from '../../shared/flow.ts';
import { Kit, WOOD } from '../engine/kit.ts';
import { clamp } from '../engine/noise.ts';
import { paint } from '../engine/paint.ts';
import { quality } from '../engine/quality.ts';
import { GLSL_WORLD, U } from '../engine/uniforms.ts';
import type { V3 } from '../engine/sdf.ts';
import { CELLS } from './ground.ts';
import type { IsleUniforms } from './ground.ts';
import type { Lamp } from '../engine/stage.ts';

const bark = { color: '#754129', kind: 'bark' } as const;
const cut = { color: WOOD.cut, kind: 'wood' } as const;
function stick(k: Kit, a: V3, b: V3, r: number): void {
  k.log(a, b, r, r * 0.82, { ...bark, color: k.r() > 0.45 ? WOOD.oak : WOOD.dark, moss: 0.38 }, 7);
  const l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  for (const [p, q] of [[a, b], [b, a]] as const) {
    const tip = p.map((v, i) => v + (v - q[i]!) * r / l + k.r(-0.24, 0.24) * r) as V3;
    k.tube([p, tip], (t, angle) => r * (0.83 - t * 0.55 + 0.09 * Math.sin(angle * 3)), cut, 7);
  }
}

function weave() {
  const k = new Kit(521);
  for (let j = 0; j < 4; j++) {
    const y = 0.15 + j * 0.34;
    for (let i = -3; i <= 3; i++) {
      const x = i * 0.46, z = k.r(-0.09, 0.09);
      k.rock(x, y, z, 0.43, 0.32, 0.45 - 0.04 * j, { color: j ? '#65422a' : '#615044', kind: 'stone', moss: j === 3 ? 0.9 : 0.15 }, 6);
    }
    for (const side of [-1, 1]) {
      const z = side * (0.44 - j * 0.06);
      if (j !== 3) stick(k, [-1.65, y + k.r(-0.15, 0.15), z], [1.58, y + k.r(-0.13, 0.16), z + 0.04], k.r(0.14, 0.2));
      for (let i = 0; i < 3; i++) {
        const x = k.r(-1.65, 0.55);
        stick(k, [x, y + k.r(-0.28, 0.32), z * 1.43], [x + k.r(0.55, 1.16), y + k.r(-0.32, 0.42), z * 1.35], k.r(0.036, 0.08));
      }
    }
  }
  for (const side of [-1, 1]) for (const x of [-1.28, -0.61, 0.85, 1.45]) {
    stick(k, [x, -0.1, side * 0.74], [x + k.r(-0.45, 0.4), k.r(1.28, 1.93), side * 0.29], k.r(0.085, 0.145));
    for (let i = 0; i < 3; i++) k.rock(x + k.r(-0.21, 0.21), k.r(1.24, 1.4), side * 0.32, 0.18, k.r(0.045, 0.13), 0.145, { color: '#788334', kind: 'leaf' }, 5);
  }
  return k.build();
}

function spar() {
  const k = new Kit(17);
  stick(k, [-1.54, -0.07, 0], [1.6, 0.08, 0], 0.208);
  stick(k, [0.61, 0, 0], [0.89, 0.36, 0.12], 0.087);
  return k.build();
}

function beacon() {
  const k = new Kit(3);
  k.log([1.46, 0, 0], [1.54, 2.59, 0], 0.11, 0.073, bark);
  stick(k, [1.68, 2.43, 0], [0.74, 2.65, -0.22], 0.065);
  k.lantern(0.89, 2.45, -0.18, 1.06, 0);
  return k.build();
}

export class Jam extends Group {
  readonly wall = new Mesh(weave(), paint());
  readonly bar = new Mesh(spar(), paint());
  readonly light = new Mesh(beacon(), paint());
  readonly dam: Dam;
  readonly drops = new Float32Array(32 * 3);
  readonly leak = mist(this.drops);
  head = 0;
  sign = 1;
  constructor(dam: Dam) {
    super(); this.dam = dam; this.rotation.y = dam.axis ? Math.PI / 2 : 0;
    this.add(this.wall, this.bar, this.light, this.leak);
    this.bar.position.y = 1.41; this.wall.castShadow = this.bar.castShadow = true;
  }
  seat(e: EarthField, span: number): void {
    const [x, z] = e.point(this.dam.cell), y = e.bed[this.dam.cell]!;
    this.position.set(x, y, z);
    const edge = (side: number) => {
      let d = 0.65;
      while (d < span && e.at(x + (this.dam.axis ? 0 : side * d), z + (this.dam.axis ? side * d : 0)) < y + 1.35) d += 0.12;
      return d;
    };
    const l = edge(-1), r = edge(1);
    this.scale.x = (l + r + 0.28) / 3.4;
    if (this.dam.axis) this.position.z += (r - l) / 2; else this.position.x += (r - l) / 2;
  }
  strain(e: EarthField, f: Flow, lamp?: Lamp): void {
    const [x, z] = e.point(this.dam.cell), dx = this.dam.axis ? e.step : 0, dz = this.dam.axis ? 0 : e.step;
    const a = e.at(x - dx, z - dz, f.depth), b = e.at(x + dx, z + dz, f.depth);
    this.head = Math.max(a, b); this.sign = a >= b ? 1 : -1;
    this.light.visible = !!lamp;
    if (lamp) {
      const u = this.scale.x * 0.89;
      lamp.x = this.position.x + (this.dam.axis ? -0.18 : u); lamp.y = this.position.y + 2.22; lamp.z = this.position.z + (this.dam.axis ? -u : -0.18);
    }
    const h = clamp(this.head / 1.4), t = U.uTime.value;
    this.bar.position.y = 1.45 - 0.09 * h;
    this.bar.rotation.z = -0.045 * h + Math.sin(t * 4) * 0.013 * h;
    this.wall.rotation.x = this.sign * h * 0.043;
    this.leak.visible = h > 0.04;
    if (!this.leak.visible) return;
    for (let i = 0; i < 32; i++) {
      const q = (i * 0.618 + t * 1.9) % 1;
      this.drops[i * 3] = (i % 4 === 0 ? -0.45 : 0.24) + 0.05 * Math.sin(i * 3 + t);
      this.drops[i * 3 + 1] = (1 - q * q) * (0.24 + h * 1.05);
      this.drops[i * 3 + 2] = this.sign * (0.44 + q * 0.55);
    }
    this.leak.geometry.getAttribute('position').needsUpdate = true;
  }
  dispose(): void {
    for (const o of [this.wall, this.bar, this.light, this.leak]) o.geometry.dispose();
    this.leak.material.dispose(); this.removeFromParent();
  }
}

export function mist(points: Float32Array, surge?: Vector4) {
  const g = new BufferGeometry().setAttribute('position', new BufferAttribute(points, 3));
  const p = new Points(g, new ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { uNight: U.uNight, surge: { value: surge } }, defines: surge ? { BURST: 1 } : {},
    vertexShader: `varying float v; uniform vec4 surge;
    void main(){
      float i=float(gl_VertexID);
      v=fract(i*0.618);
      vec3 at=position;
      float size=11.0+43.0*v*v;
      #ifdef BURST
        float u=fract(i*0.75488)*2.0-1.0, q=fract(surge.x*1.48+v);
        float side=u*(1.5+q*0.95), front=1.38-1.08*u*u;
        float along=front+q*(0.69+0.86*cos(i*7.2));
        float up=(1.0-u*u)*1.56+q*(2.85+1.82*sin(i*13.0))-q*q*4.3;
        if(mod(i,3.0)<1.5){
          float bubble=sin(i*53.1+surge.x*8.0);
          side=u*1.66+0.18*sin(i*4.3);
          along=front+0.2*bubble+0.23*sin(i*7.4);
          up=(1.0-u*u)*(1.45+0.25*sin(7.0*u+surge.x*4.8))+0.28*bubble+0.13*cos(i*0.24);
          if(mod(i,2.0)<1.0){ up=0.12+0.25*sin(q*3.14159); along+=0.35; }
          size=24.0+77.0*v;
        }
        at.xz=surge.zw*along+vec2(surge.w,-surge.z)*side;
        at.y=up*surge.y;
        size*=min(1.0,surge.y*1.4);
      #endif
      vec4 p=modelViewMatrix*vec4(at,1.0); gl_Position=projectionMatrix*p;
      gl_PointSize=clamp(size/-p.z,1.2,60.0);
    }`,
    fragmentShader: `varying float v; uniform float uNight; void main(){
      vec2 uv=gl_PointCoord-0.5;
      float d=length(uv); if(d>0.5)discard;
      #ifdef BURST
        uv.y*=0.81;
        d=length(uv)+0.045*sin(uv.x*13.0+v*17.0)*cos(uv.y*10.0);
      #endif
      gl_FragColor=vec4(mix(vec3(1.0,0.83,0.58),vec3(0.52,0.71,0.95),uNight), (1.0-smoothstep(0.045,0.5,d))*(0.25+0.54*v));
      #include <colorspace_fragment>
    }`
  }));
  p.frustumCulled = false; p.renderOrder = 6;
  return p;
}

// A short-lived folding sheet rides the leading edge. Its foot follows the real bed.
export class Breach extends Group {
  private jam!: Jam;
  private readonly surge = new Vector4();
  age = -0.19;
  private readonly crest = new Mesh(new PlaneGeometry(1, 1, 44, 36), new ShaderMaterial({
    side: DoubleSide, transparent: true, depthWrite: false, uniforms: { ...U, life: { value: 0 }, surge: { value: this.surge } }, defines: { LAMPS: quality.lamps },
    vertexShader: `
      varying vec2 st; varying vec3 w;
      uniform vec4 surge;
      uniform sampler2D uLandMap;
      uniform float uLandHalf;
      void main(){
        // Reserve the first quarter for shallow water running out ahead of the curl.
        float u=uv.x*2.0-1.0, v=(uv.y-0.25)/0.75, age=surge.x, lift=surge.y;
        st=vec2(uv.x,v);
        float shoulder=1.0-u*u*(0.68+0.32*u*u);
        float wobble=0.12*sin(7.0*u+age*4.8)+0.065*sin(17.0*u-age*8.0)+0.03*cos(31.0*u+age*2.0);
        float width=1.64+0.14*sin(6.0*v+age*3.4)+0.14*age;
        float front=1.13-1.08*u*u+wobble;
        float apron=max(0.0,-v*3.0);
        float along=front+sin(max(v,0.0)*5.6)*0.83-v*v*4.8+sin(u*8.0+age*3.0)*v*0.38;
        along+=apron*(4.25+0.42*sin(u*7.0-age*4.0)+0.77*shoulder);
        vec2 f=surge.zw, side=vec2(f.y,-f.x);
        vec2 p=f*along+side*(u*width+0.07*sin(v*10.0+age*4.0));
        w=(modelMatrix*vec4(p.x,0.0,p.y,1.0)).xyz;
        float bed=texture2D(uLandMap,((w.xz+uLandHalf)/(2.0*uLandHalf)*${CELLS}.0+0.5)/${CELLS + 1}.0).r;
        float h=sin(pow(max(v,0.0),0.63)*3.14159)*shoulder;
        float base=min(bed+0.035,w.y+0.24);
        float rush=(0.32+0.10*sin(along*5.0-age*7.0+u*3.0)+0.085*sin(along*11.0-age*8.0+u*11.0)+wobble*0.26)*shoulder*(1.0-apron);
        w.y=mix(base+rush*lift,w.y,smoothstep(0.0,0.16,v)*smoothstep(0.0,0.55,shoulder));
        w.y+=h*lift*(1.62+wobble+sin(11.0*u+v*14.0-age*6.0)*0.073);
        gl_Position=projectionMatrix*viewMatrix*vec4(w,1.0);
      }`,
    fragmentShader: `${GLSL_WORLD}
      varying vec2 st; varying vec3 w; uniform float life;
      void main(){
        // The apron covers four metres in one quarter of the mesh. Keep the same grain size
        // there, and avoid cancelling its UV direction against the world-space current.
        vec2 q=vec2(st.x*1.05,st.y*1.93+min(st.y,0.0)*3.8+uTime*0.58);
        q+=w.xz*0.055+w.y*vec2(0.09,0.045);
        vec4 swirl=texture2D(uDetail,q*0.66);
        q+=vec2(0.17,0.12)*(swirl.rb-0.5);
        vec4 a=texture2D(uDetail,q), b=texture2D(uDetail,q.yx*2.3+0.18);
        vec4 froth=texture2D(uDetail,q*3.4+0.09*a.r);
        float edge=abs(st.x-0.5)*2.0;
        float cap=1.0-smoothstep(0.0,0.15,abs(st.y-0.32)+(a.r-0.5)*0.25);
        float toe=1.0-smoothstep(0.0,0.087,abs(st.y+0.02+0.19*(a.r-0.5)));
        float breaker=1.0-smoothstep(0.0,0.042,abs(st.y+0.22+0.16*(swirl.r-0.5)));
        float curls=0.42*a.r+0.27*b.r+0.16*froth.b+0.17*swirl.r;
        float foam=smoothstep(0.56,0.78,cap*0.31+curls+0.22*toe+0.09*edge+0.22*breaker);
        foam=max(foam,0.42*smoothstep(0.55,0.71,curls+0.09*(1.0-a.b)));
        vec3 n=normalize(cross(dFdx(w),dFdy(w)));
        vec3 eye=normalize(cameraPosition-w);
        float facing=abs(dot(n,eye));
        vec3 sun=uSkyMid*0.72+uSunCol*(0.1+0.24*max(0.0,dot(uSunDir,n)))+lampLight(w,vec3(0,1,0))*0.4;
        vec3 brown=mix(vec3(0.15,0.055,0.021),vec3(0.72,0.31,0.095),smoothstep(0.23,0.77,a.r*0.5+swirl.r*0.32+b.r*0.18+0.12*n.y));
        brown=mix(brown,vec3(0.051,0.21,0.22),smoothstep(0.24,0.98,st.y+0.38*(a.r-0.5)));
        vec3 c=mix(brown,vec3(1.27,0.95,0.63)*(0.54+froth.a*0.44+swirl.r*0.45),foam);
        c=c*(sun+0.14)+skyColor(reflect(-eye,n))*pow(1.0-facing,2.0)*0.45;
        float alpha=(1.0-smoothstep(0.52,0.97,edge+0.47*(a.r-0.5)))*(1.0-smoothstep(0.42,0.94,st.y+0.31*(b.r-0.5)))*smoothstep(-0.33,-0.18,st.y+0.13*(a.r-0.5));
        gl_FragColor=vec4(air(c,w,cameraPosition),life*min(1.0,alpha*(1.1+foam)));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  }));
  private readonly spray = mist(new Float32Array((quality.land < 130 ? 480 : 950) * 3), this.surge);
  private readonly chips: Mesh[] = [];
  private power = 0;
  private forward = 1;
  private dx = 0;
  private dz = 0;
  constructor(uniforms: IsleUniforms) {
    super();
    Object.assign(this.crest.material.uniforms, uniforms);
    this.crest.frustumCulled = false; this.crest.renderOrder = 5;
    this.add(this.crest, this.spray);
    this.crest.visible = this.spray.visible = false;
    for (let i = 0; i < (quality.land < 130 ? 3 : 6); i++) {
      const k = new Kit(42 + i);
      stick(k, [-0.12, 0, 0], [k.r(0.16, 0.52), 0.06, 0.03], k.r(0.032, 0.068));
      const chip = new Mesh(k.build(), paint()); this.chips.push(chip); this.add(chip); chip.visible = false;
    }
  }
  release(jam: Jam): void {
    this.jam = jam; this.position.copy(jam.position); jam.leak.visible = false;
    this.power = clamp(jam.head * 1.6); this.forward = jam.sign;
  }
  tick(dt: number, e: EarthField, f: Flow): boolean {
    this.age += dt;
    const t = this.age, { jam, power } = this, { bar } = jam;
    if (t < 0) { bar.rotation.z = Math.sin(t * 68) * 0.065; return true; }
    jam.wall.scale.y = jam.light.scale.y = clamp(1 - t * 4);
    jam.wall.visible = t < 0.25; jam.light.visible &&= jam.wall.visible;
    const fade = clamp((2.65 - t) * 0.82), size = power * fade;
    const sign = this.forward, ax = jam.dam.axis ? sign : 0, az = jam.dam.axis ? 0 : sign;
    const x = this.position.x + this.dx, z = this.position.z + this.dz;
    const vx = e.at(x, z, f.vx), vz = e.at(x, z, f.vz);
    const kick = 3.6 * Math.exp(-t * 0.89);
    this.dx += dt * size * (kick * ax + 0.75 * vx);
    this.dz += dt * size * (kick * az + 0.75 * vz);
    const y = e.at(x, z) + e.at(x, z, f.depth) - this.position.y;
    const lift = clamp(t * 5) * size;
    this.crest.visible = this.spray.visible = size > 0.01;
    if (this.crest.visible) {
      this.crest.material.uniforms.life!.value = clamp(size * 2.4);
      this.surge.set(t, lift, ax, az);
      this.crest.position.set(this.dx, y, this.dz);
      this.spray.position.copy(this.crest.position);
    }
    const arc = Math.max(0, t * (1.18 - t)) * 4.6;
    bar.position.set((jam.dam.axis ? -this.dz : this.dx) / jam.scale.x, 1.4 * (1 - clamp(t)) + (y + 0.12) * clamp(t) + arc * power, jam.dam.axis ? this.dx : this.dz);
    bar.rotation.set(4 * t, 0.63 * t, 0.67 * Math.sin(t * 4.2));
    bar.scale.setScalar(clamp((3 - t) * 2));
    this.chips.forEach((chip, i) => {
      chip.visible = true; const s = Math.sin(32 * i) * size;
      chip.position.set(this.dx + s * 1.22, y + (0.2 + arc * (0.5 + i * 0.2)) * size, this.dz + Math.cos(i) * size);
      chip.rotation.set(i + t * 4, t * 3, i + t); chip.scale.setScalar(fade);
    });
    return t < 3;
  }
  dispose(): void {
    this.jam?.dispose(); this.removeFromParent();
    for (const chip of this.chips) chip.geometry.dispose();
    this.crest.geometry.dispose(); this.crest.material.dispose(); this.spray.geometry.dispose(); this.spray.material.dispose();
  }
}
