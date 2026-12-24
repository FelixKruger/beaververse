// What a body throws up out in the valley: snow, red leaves, blades of grass, dust, and the cloud that carries it home. One draw for all of it.
import { BufferAttribute, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, ShaderMaterial } from 'three';
import { quality, tier } from '../engine/quality.ts';
import { rng } from '../engine/noise.ts';
import { GLSL_WORLD, U } from '../engine/uniforms.ts';
import type { Stuff } from '../../shared/slope.ts';

/** lump: a clod with a round light side. puff: soft and slow. leaf and blade: flat, and they tumble. cloud: big and bright. lamp: the small light of somebody far away. ring: lies flat on water and opens. */
const KIND = { lump: 0, puff: 1, leaf: 2, blade: 3, cloud: 4, lamp: 5, ring: 6 } as const;
type Kind = keyof typeof KIND;
type C3 = readonly [number, number, number];
const MOST = { low: 150, mid: 320, high: 620 }[tier], MANY = { low: 0.4, mid: 0.7, high: 1 }[tier];
const SNOW: C3 = [0.86, 0.91, 1], REDS: C3[] = [[0.5, 0.1, 0.03], [0.68, 0.24, 0.05], [0.78, 0.42, 0.08]], GRASS: C3[] = [[0.2, 0.3, 0.06], [0.42, 0.42, 0.12]];

interface Bit { x: number; y: number; z: number; vx: number; vy: number; vz: number; size: number; grow: number; kind: number; age: number; life: number; seed: number; fall: number; drag: number; c: C3 }

export class Flurry {
  readonly mesh: Mesh;
  private readonly bits: Bit[] = [];
  private readonly rand = rng(303);
  private readonly geo = new InstancedBufferGeometry();
  private lamps: { x: number; y: number; z: number; near: number; c: C3 }[] = [];
  private readonly ground: (x: number, z: number) => number;

  constructor(ground: (x: number, z: number) => number) {
    this.ground = ground;
    const g = this.geo;
    g.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    for (const [name, size] of [['aAt', 4], ['aGo', 4], ['aLook', 4]] as const) { const a = new InstancedBufferAttribute(new Float32Array((MOST + 40) * size), size); a.setUsage(DynamicDrawUsage); g.setAttribute(name, a); }
    g.instanceCount = 0;
    this.mesh = new Mesh(g, new ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { ...U }, defines: { LAMPS: quality.lamps },
      vertexShader: `attribute vec4 aAt, aGo, aLook; varying vec2 vQ; varying vec3 vW, vR, vU, vF, vC; varying vec3 vL;
        void main() {
          vec3 f = normalize(cameraPosition - aAt.xyz), r = normalize(cross(vec3(0.0, 1.0, 0.0), f)), u = cross(f, r); float s = aAt.w, kind = floor(aLook.w), seed = fract(aLook.w);
          vec2 q = position.xy;
          if (kind > 1.5 && kind < 3.5) { float a = seed * 40.0 + aGo.w * (6.0 + seed * 9.0), b = abs(cos(aGo.w * (5.0 + seed * 7.0) + seed * 9.0)); q.y *= 0.25 + 0.75 * b; q = vec2(q.x * cos(a) - q.y * sin(a), q.x * sin(a) + q.y * cos(a)); }
          // Somebody's lantern stays a point you can see, however far away they are.
          if (kind > 5.5) { r = vec3(1.0, 0.0, 0.0); u = vec3(0.0, 0.0, -1.0); f = vec3(0.0, 1.0, 0.0); }
          else if (kind > 4.5) s *= max(1.0, length(cameraPosition - aAt.xyz) * 0.026);
          vQ = position.xy; vR = r; vU = u; vF = f; vC = aLook.rgb; vL = vec3(kind, seed, aGo.x);
          vW = aAt.xyz + (r * q.x + u * q.y) * s; gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0);
        }`,
      fragmentShader: `${GLSL_WORLD} varying vec2 vQ; varying vec3 vW, vR, vU, vF, vC; varying vec3 vL;
        void main() {
          float l = length(vQ), a = 1.0, age = vL.z; vec3 n = normalize(vR * vQ.x + vU * vQ.y + vF * sqrt(max(0.0, 1.0 - min(l * l, 1.0))));
          vec3 light = uSkyMid * (0.5 + 0.35 * n.y) + uSunCol * (0.12 + 0.5 * paintRamp(dot(n, uSunDir))) + lampLight(vW, n), c;
          if (vL.x > 5.5) { float d = texture2D(uDetail, vW.xz * 0.35).r * 0.12; a = (smoothstep(0.12, 0.0, abs(l + d - 0.92)) + 0.5 * smoothstep(0.1, 0.0, abs(l + d - 0.6))) * (1.0 - age) * (1.0 - age) * 0.75; if (a < 0.01) discard; gl_FragColor = vec4(air(skyColor(vec3(0.2, 0.7, 0.3)) * 0.9 + uSunCol * 0.16 + 0.06, vW, cameraPosition), a); return; }
          if (vL.x > 4.5) { float core = smoothstep(0.42, 0.12, l), halo = smoothstep(1.0, 0.0, l); a = max(core, halo * halo * 0.5) * age; gl_FragColor = vec4(mix(vC, vec3(1.0, 0.94, 0.8), core) * (1.2 + core), a); return; }
          float w = texture2D(uDetail, vQ * 0.21 + vL.y * 7.0 + age * 0.06).r;
          if (vL.x < 0.5) { l += (w - 0.5) * 0.5; if (l > 0.92) discard; c = vC * light; a = 1.0 - smoothstep(0.7, 1.0, age); }
          else if (vL.x < 1.5) { a = smoothstep(1.0, 0.05, l + (w - 0.5) * 0.9) * 0.55 * smoothstep(0.0, 0.08, age) * (1.0 - age) * (1.0 - age); c = vC * light * 1.05; }
          else if (vL.x < 2.5) { float k = atan(vQ.x, vQ.y); if (l > 0.5 + 0.42 * pow(abs(cos(k * 2.5)), 0.7)) discard; c = vC * (light + 0.1) * (0.8 + 0.4 * w); a = 1.0 - smoothstep(0.85, 1.0, age); }
          else if (vL.x < 3.5) { if (abs(vQ.x) > 0.16 * (1.0 - vQ.y * vQ.y)) discard; c = vC * (light + 0.05); }
          else { a = smoothstep(1.0, 0.12, l + (w - 0.5) * 0.85) * 0.7 * smoothstep(0.0, 0.14, age) * (1.0 - smoothstep(0.55, 1.0, age)); c = mix(vC * light, uGlowCol * 0.75 + 0.12, 0.28 + 0.3 * smoothstep(0.4, -0.8, vQ.y)); }
          if (a < 0.01) discard;
          gl_FragColor = vec4(air(c, vW, cameraPosition), a);
        }`,
    }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 8; this.mesh.visible = false; this.mesh.name = 'flurry';
  }

  private r(a: number, b: number): number { return a + (b - a) * this.rand(); }
  private toss(kind: Kind, x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, life: number, c: C3): void {
    if (this.bits.length >= MOST) this.bits.splice(Math.floor(this.rand() * this.bits.length), 1);
    const flat = kind === 'leaf' || kind === 'blade', soft = kind === 'puff' || kind === 'cloud';
    this.bits.push({ x, y, z, vx, vy, vz, size, grow: soft ? (kind === 'cloud' ? 0.35 : 1.5) : 0, kind: KIND[kind], age: 0, life, seed: this.r(0.02, 0.97), fall: soft ? 0.5 : flat ? 4.5 : 11, drag: soft ? 2.4 : flat ? 2.6 : 0.5, c });
  }
  private some(n: number): number { const want = n * MANY; return Math.floor(want) + (this.rand() < want % 1 ? 1 : 0); }

  /** The wake of a slide: `side` is which way it carves. Call it every frame while the belly is down. */
  wake(x: number, y: number, z: number, vx: number, vz: number, on: Stuff, side: number, brake: boolean, dt: number): void {
    const v = Math.hypot(vx, vz);
    if (v < 1.2) return;
    const fx = vx / v, fz = vz / v, much = Math.min(1.6, v / 13) * (1 + Math.abs(side) * 1.1 + (brake ? 1.8 : 0)), snowy = on === 'snow' || on === 'ice';
    for (let i = this.some(dt * 62 * much * (on === 'ice' ? 0.7 : 1)); i > 0; i--) {
      // Off both shoulders, but most of it off the outside of the turn.
      const s = this.rand() < 0.5 + side * 0.42 ? 1 : -1, out = this.r(0.6, 2.4) * (0.4 + 0.6 * much), up = this.r(0.8, 3) * (0.45 + 0.4 * much), bx = x - fx * this.r(-0.2, 0.5) - fz * s * 0.3, bz = z - fz * this.r(-0.2, 0.5) + fx * s * 0.3, ax = vx * 0.42 - fz * s * out, az = vz * 0.42 + fx * s * out;
      const clod = this.rand() < 0.45;
      if (snowy) this.toss(clod ? 'lump' : 'puff', bx, y + 0.06, bz, ax, up, az, clod ? this.r(0.025, 0.075) : this.r(0.15, 0.32), this.r(0.45, 0.95), SNOW);
      else if (on === 'leaves') this.toss('leaf', bx, y + 0.08, bz, ax, up * 1.25, az, this.r(0.09, 0.17), this.r(1, 2.2), REDS[i % 3]!);
      else if (on === 'turf' || on === 'mud') { if (this.rand() < 0.62) this.toss('blade', bx, y + 0.06, bz, ax, up * 1.1, az, this.r(0.08, 0.17), this.r(0.6, 1.3), GRASS[i % 2]!); else this.toss('lump', bx, y + 0.05, bz, ax, up * 0.8, az, this.r(0.02, 0.05), 0.8, on === 'mud' ? [0.09, 0.07, 0.045] : [0.17, 0.11, 0.05]); }
      else this.toss(clod ? 'lump' : 'puff', bx, y + 0.05, bz, ax * 0.8, up * 0.55, az * 0.8, clod ? this.r(0.02, 0.05) : this.r(0.16, 0.34), this.r(0.6, 1.2), on === 'sand' ? [0.72, 0.6, 0.42] : on === 'rock' ? [0.45, 0.42, 0.4] : [0.56, 0.44, 0.3]);
    }
  }
  /** One knock: landing, starting, running into something. */
  puff(x: number, y: number, z: number, on: Stuff, size: number): void {
    for (let i = this.some(9 + 16 * size); i > 0; i--) {
      const a = this.r(0, 6.283), v = this.r(0.8, 3.2) * (0.6 + 0.5 * size), up = this.r(0.6, 3) * (0.6 + 0.5 * size), px = x + Math.sin(a) * 0.3, pz = z + Math.cos(a) * 0.3;
      if (on === 'snow' || on === 'ice') this.toss(i % 3 ? 'puff' : 'lump', px, y + 0.1, pz, Math.sin(a) * v, up, Math.cos(a) * v, i % 3 ? this.r(0.2, 0.45) : this.r(0.04, 0.1), this.r(0.6, 1.2), SNOW);
      else if (on === 'leaves') this.toss('leaf', px, y + 0.1, pz, Math.sin(a) * v, up * 1.2, Math.cos(a) * v, this.r(0.1, 0.18), this.r(1.1, 2.4), REDS[i % 3]!);
      else if (on === 'turf' || on === 'mud') this.toss('blade', px, y + 0.1, pz, Math.sin(a) * v, up, Math.cos(a) * v, this.r(0.08, 0.17), this.r(0.6, 1.3), GRASS[i % 2]!);
      else this.toss('puff', px, y + 0.1, pz, Math.sin(a) * v, up * 0.5, Math.cos(a) * v, this.r(0.2, 0.4), this.r(0.6, 1.2), [0.56, 0.44, 0.3]);
    }
  }
  /** Straight into a heap of leaves, and most of the heap goes up. */
  heap(x: number, y: number, z: number): void {
    for (let i = this.some(120); i > 0; i--) { const a = this.r(0, 6.283), v = this.r(0.5, 4.4); this.toss('leaf', x + Math.sin(a) * this.r(0, 1.1), y + this.r(0.2, 0.9), z + Math.cos(a) * this.r(0, 1.1), Math.sin(a) * v, this.r(2, 7.5), Math.cos(a) * v, this.r(0.11, 0.2), this.r(1.6, 3.6), REDS[i % 3]!); }
  }
  /** The cloud under somebody: a handful of puffs that keep coming, fuller at the bottom of the world. */
  cloud(x: number, y: number, z: number, vx: number, vy: number, vz: number, dt: number): void {
    for (let i = this.some(dt * 34); i > 0; i--) { const a = this.r(0, 6.283), d = this.r(0.1, 1.15); this.toss('cloud', x + Math.sin(a) * d, y - this.r(0.3, 0.85), z + Math.cos(a) * d, vx * 0.96 + Math.sin(a) * 0.3, vy * 0.96 + 0.1, vz * 0.96 + Math.cos(a) * 0.3, this.r(0.4, 0.75), this.r(0.6, 1.1), [0.95, 0.93, 0.96]); }
  }
  /** Rings on running or standing water, one after the other. */
  rings(x: number, y: number, z: number, size: number): void {
    for (let i = 0; i < 3; i++) { const b = { x, y: y + 0.03, z, vx: 0, vy: 0, vz: 0, size: 0.25 + size * 0.3, grow: 0, kind: KIND.ring, age: -0.16 * i, life: 1.5 + size * 0.5, seed: this.r(0.1, 0.9), fall: 0, drag: 0, c: SNOW }; this.bits.push(b); }
  }
  /** People too far away to draw. `near` is 0 to 1. */
  lanterns(list: { x: number; y: number; z: number; near: number; c: C3 }[]): void { this.lamps = list; }

  update(dt: number): void {
    const { bits } = this;
    for (let i = bits.length - 1; i >= 0; i--) {
      const b = bits[i]!, k = Math.exp(-b.drag * dt);
      b.age += dt; b.vy -= b.fall * dt; b.vx *= k; b.vz *= k; if (b.drag > 1) b.vy *= k;
      b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; b.size += b.grow * dt * b.size; if (b.kind === KIND.ring && b.age > 0) b.size += (2.6 - b.age) * dt * 1.5;
      let gone = b.age > b.life;
      if (!gone && b.vy < 0 && b.kind !== KIND.cloud && (i + this.bits.length) % 2) { const g = this.ground(b.x, b.z); if (b.y < g + 0.02) { if (b.kind === KIND.leaf) { b.y = g + 0.03; b.vx = b.vz = 0; b.vy = 0; b.fall = 0; } else gone = true; } }
      if (gone) { bits[i] = bits[bits.length - 1]!; bits.pop(); }
    }
    const at = this.geo.getAttribute('aAt') as InstancedBufferAttribute, go = this.geo.getAttribute('aGo') as InstancedBufferAttribute, look = this.geo.getAttribute('aLook') as InstancedBufferAttribute;
    let n = 0;
    for (const b of bits) { at.setXYZW(n, b.x, b.y, b.z, b.size); go.setXYZW(n, b.age < 0 ? 1 : Math.min(1, b.age / b.life), 0, 0, b.fall ? b.age : b.life); look.setXYZW(n, ...b.c, b.kind + b.seed); n++; }
    for (const l of this.lamps.slice(0, 40)) { at.setXYZW(n, l.x, l.y, l.z, 0.4); go.setXYZW(n, l.near, 0, 0, 0); look.setXYZW(n, ...l.c, KIND.lamp + 0.5); n++; }
    this.geo.instanceCount = n; this.mesh.visible = n > 0;
    if (n) at.needsUpdate = go.needsUpdate = look.needsUpdate = true;
  }
}
