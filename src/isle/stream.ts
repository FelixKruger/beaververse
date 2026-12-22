// The same CPU water the feet use, drawn as a clear painted skin. No GPU simulation or readback.
import { BufferAttribute, BufferGeometry, DataTexture, DoubleSide, Group, Mesh, MeshLambertMaterial, CylinderGeometry, RGBAFormat, ShaderMaterial, LinearFilter, Points, PointsMaterial, Vector4 } from 'three';
import { EarthField, EARTH_N, EARTH_COUNT } from '../../shared/earth.ts';
import type { Earth, EarthPatch } from '../../shared/earth.ts';
import type { Isle } from '../../shared/isle.ts';
import { Flow, FLOW_DT } from '../../shared/flow.ts';
import { GLSL_WORLD, U } from '../engine/uniforms.ts';
import { quality } from '../engine/quality.ts';
import type { IsleUniforms } from './ground.ts';

export class Stream {
  readonly group = new Group();
  readonly earth: EarthField;
  readonly flow: Flow;
  readonly mud: DataTexture;
  private readonly pixels = new Uint8Array(EARTH_COUNT * 4);
  private readonly geometry = new BufferGeometry();
  private readonly material: ShaderMaterial;
  private readonly logs = new Group();
  private readonly logGeometry = new CylinderGeometry(0.17, 0.22, 3.2, 9);
  private readonly logMaterial = new MeshLambertMaterial({ color: '#805334' });
  private readonly position = new Float32Array(EARTH_COUNT * 3);
  private readonly details = new Float32Array(EARTH_COUNT * 4);
  private clock = 0;
  private drawClock = 0;
  private readonly splashes = Array.from({ length: 4 }, () => new Vector4(0, 0, -999, 0));
  private splashIndex = 0;
  private readonly sprayGeometry = new BufferGeometry();
  private readonly sprayMaterial = new PointsMaterial({ color: '#d8e9db', size: 0.08, transparent: true, opacity: 0.65, depthWrite: false });
  private readonly spray: Points;
  private readonly drops = new Float32Array((quality.land < 130 ? 36 : 120) * 3);
  ms = 0;
  constructor(isle: Isle, u: IsleUniforms) {
    this.earth = new EarthField(isle); this.flow = new Flow(EARTH_N, this.earth.step, this.earth.bed, isle.water.level, 0.00002);
    this.mud = new DataTexture(this.pixels, EARTH_N, EARTH_N, RGBAFormat); this.mud.minFilter = this.mud.magFilter = LinearFilter; u.uMudMap.value = this.mud;
    this.sprayGeometry.setAttribute('position', new BufferAttribute(this.drops, 3)); this.spray = new Points(this.sprayGeometry, this.sprayMaterial); this.spray.frustumCulled = false;
    const indices: number[] = [];
    for (let j = 0; j < EARTH_N - 1; j++) for (let i = 0; i < EARTH_N - 1; i++) { const a = j * EARTH_N + i; indices.push(a, a + EARTH_N, a + 1, a + 1, a + EARTH_N, a + EARTH_N + 1); }
    this.geometry.setAttribute('position', new BufferAttribute(this.position, 3)); this.geometry.setAttribute('water', new BufferAttribute(this.details, 4)); this.geometry.setIndex(indices);
    this.material = new ShaderMaterial({ transparent: true, depthWrite: false, side: DoubleSide, defines: { LAMPS: quality.lamps }, uniforms: { ...U, ...u, uWade: { value: this.splashes } },
      vertexShader: `attribute vec4 water; varying vec4 vFlow; varying vec3 vW; void main(){ vFlow=water; vW=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
      fragmentShader: `${GLSL_WORLD}
        varying vec4 vFlow; varying vec3 vW; uniform vec3 uShallow, uDeepCol; uniform float uWaterY; uniform vec4 uWade[4];
        void main(){
          float depth=vFlow.x; if(depth<0.008 || vW.y<uWaterY+0.035) discard;
          float speed=length(vFlow.yz), phase=dot(vW.xz, normalize(vFlow.yz+vec2(0.001)))*7.0-uTime*(1.0+speed*3.0);
          float streak=pow(max(0.0,sin(phase+sin(vW.x*3.0+vW.z*2.0))),12.0);
          vec2 ripple=vec2(0.0); for(int i=0;i<4;i++){float age=uTime-uWade[i].z;float dist=distance(vW.xz,uWade[i].xy); float ring=dist-age*1.4; ripple+=normalize(vW.xz-uWade[i].xy+0.001)*sin(ring*18.0)*exp(-ring*ring*12.0)*exp(-max(0.0,age))*uWade[i].w*step(0.0,age);}
          vec3 n=normalize(vec3(sin(vW.x*1.7+vW.z*0.8-uTime*0.7)*0.012+ripple.x*0.2,1.0,cos(vW.z*1.4+vW.x*0.6+uTime*0.6)*0.012+ripple.y*0.2));
          vec3 light=uSkyMid*0.48+uSunCol*0.24+lampLight(vW,n);
          vec3 body=mix(uShallow,uDeepCol,1.0-exp(-depth*1.4))*light;
          vec3 eye=normalize(cameraPosition-vW); float fres=0.08+0.6*pow(1.0-max(dot(n,eye),0.0),4.0);
          body=mix(body,skyColor(reflect(-eye,n)),fres);
          float lace=texture2D(uDetail,vW.xz*0.9-vFlow.yz*uTime*0.05).g;
          float foam=clamp((speed-0.4)*0.28,0.0,0.7)*streak*lace;
          body=mix(body,light*1.15,foam); body+=uSunCol*pow(max(dot(n,normalize(uSunDir+eye)),0.0),100.0)*0.65;
          float alpha=clamp(0.12+depth*0.4+fres+foam,0.0,0.92)*smoothstep(0.008,0.07,depth);
          gl_FragColor=vec4(air(body,vW,cameraPosition),alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }` });
    const mesh = new Mesh(this.geometry, this.material); mesh.frustumCulled = false; mesh.renderOrder = 3; mesh.name = 'living water'; this.group.add(mesh, this.logs, this.spray);
    this.configure();
    // Water is not saved. A short fixed-step head start lets the first trickle greet its maker.
    for (let i = 0; i < 90 && this.flow.sources.size; i++) this.flow.step(); this.draw();
  }
  load(earth: Earth): void { this.earth.load(earth); this.configure(); this.draw(); }
  patch(p: EarthPatch): void { this.earth.apply(p); this.configure(); this.draw(); }
  private configure(): void {
    const { flow: f, earth: e } = this; f.sources.clear(); for (const s of e.earth.springs) f.sources.set(s.cell, s.rate); f.barrier.fill(-Infinity);
    this.logs.clear();
    for (const d of e.earth.dams) {
      const [x, z] = e.point(d.cell), y = e.bed[d.cell]!;
      const reach = Math.max(1, Math.round(1.6 / e.step));
      for (let k = -reach; k <= reach; k++) { const i = d.cell + k * (d.axis ? EARTH_N : 1); if (i >= 0 && i < EARTH_COUNT && (d.axis || Math.floor(i / EARTH_N) === Math.floor(d.cell / EARTH_N))) f.barrier[i] = Math.max(y + 1.55, e.bed[i]!); }
      for (let k = 0; k < 4; k++) { const log = new Mesh(this.logGeometry, this.logMaterial); log.rotation[d.axis ? 'x' : 'z'] = Math.PI / 2; log.position.set(x, y + 0.24 + k * 0.34, z); log.castShadow = true; this.logs.add(log); }
    }
    f.wake();
  }
  tick(dt: number): void {
    const t = performance.now(); this.clock += Math.min(dt, 0.15); this.drawClock += dt;
    while (this.clock >= FLOW_DT) { this.flow.step(); this.clock -= FLOW_DT; }
    if (this.drawClock > (quality.land < 130 ? 1 / 15 : 1 / 30)) { if (!this.flow.sleeping) this.draw(); this.drawClock = 0; }
    this.ms = performance.now() - t;
  }
  water(x: number, z: number): number | null { const d = this.earth.at(x, z, this.flow.depth); return d > 0.025 ? this.earth.at(x, z) + d : null; }
  current(x: number, z: number): [number, number] { return [this.earth.at(x, z, this.flow.vx), this.earth.at(x, z, this.flow.vz)]; }
  splash(x: number, z: number, strength: number): void { this.splashes[this.splashIndex++ % 4]!.set(x, z, U.uTime.value, strength); }
  private draw(): void {
    let drop = 0;
    for (let i = 0; i < EARTH_COUNT; i++) {
      const x = -this.earth.half + i % EARTH_N * this.earth.step, z = -this.earth.half + Math.floor(i / EARTH_N) * this.earth.step, d = this.flow.depth[i]!;
      this.position[i * 3] = x; this.position[i * 3 + 1] = this.earth.bed[i]! + d + 0.015; this.position[i * 3 + 2] = z;
      this.details[i * 4] = d; this.details[i * 4 + 1] = this.flow.vx[i]!; this.details[i * 4 + 2] = this.flow.vz[i]!; this.details[i * 4 + 3] = this.flow.wet[i]!;
      this.pixels[i * 4] = this.flow.wet[i]! * 255;
      if (d > 0.025 && this.flow.vx[i]! ** 2 + this.flow.vz[i]! ** 2 > 1.44 && drop < this.drops.length / 3) {
        const phase = (U.uTime.value * 1.7 + i * 0.618) % 1;
        this.drops[drop * 3] = x + this.flow.vx[i]! * phase * 0.1; this.drops[drop * 3 + 1] = this.position[i * 3 + 1]! + Math.sin(phase * Math.PI) * 0.28; this.drops[drop * 3 + 2] = z + this.flow.vz[i]! * phase * 0.1; drop++;
      }
    }
    this.geometry.getAttribute('position').needsUpdate = true; this.geometry.getAttribute('water').needsUpdate = true; this.mud.needsUpdate = true;
    this.sprayGeometry.setDrawRange(0, drop); this.sprayGeometry.getAttribute('position').needsUpdate = true;
  }
  dispose(): void { this.geometry.dispose(); this.material.dispose(); this.logGeometry.dispose(); this.logMaterial.dispose(); this.sprayGeometry.dispose(); this.sprayMaterial.dispose(); this.mud.dispose(); this.group.removeFromParent(); }
}
