// Water in the air: splash crowns, thrown sheets, falling drops, mist, and the fist that throws beavers.
import { BufferAttribute, BufferGeometry, DynamicDrawUsage, Group, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, Object3D, ShaderMaterial, DoubleSide, Vector3 } from 'three';
import { GLSL_WORLD, U } from '../engine/uniforms.ts';
import { GLSL_SPLASH } from '../engine/water.ts';
import { quality, tier } from '../engine/quality.ts';
import { rng, smoothstep } from '../engine/noise.ts';
import { blend, limb, meshSdf, slab } from '../engine/sdf.ts';
import type { V3 } from '../engine/sdf.ts';
import { launchSpeed } from '../../shared/pond.ts';

export interface Burst {
  /** crown: a splash straight down. sheet: thrown to one side. fist: the pond throws somebody. drips: a few drops. mist: a soft cloud. chips: fresh wood flying off somebody's teeth. */
  kind: 'crown' | 'sheet' | 'fist' | 'drips' | 'mist' | 'chips';
  /** Metres: how wide a crown opens, how high the fist throws, how far drips fly. */
  size?: number;
  /** Which way a sheet or drips are thrown, x and z. */
  dir?: [number, number];
  /** Light carried in the water, linear colour. */
  glow?: V3;
}
/** Where drops land. */
export interface SprayWorld {
  water(x: number, z: number): number | null;
  ground(x: number, z: number): number;
  ring(x: number, z: number, strength: number): void;
}

const DROPS = { low: 170, mid: 340, high: 680 }[tier], CROWNS = 10, FISTS = 2;
const FALL = 12, DARK: V3 = [0, 0, 0];
const STUFF = { drop: 0, foam: 1, mist: 2, chip: 3 } as const;

interface Drop { x: number; y: number; z: number; vx: number; vy: number; vz: number; size: number; kind: number; age: number; life: number; seed: number; glow: V3 }
interface Crown { x: number; y: number; z: number; size: number; age: number; life: number; seed: number; dir: [number, number]; glow: V3 }
interface Fist { x: number; y: number; z: number; top: number; up: number; age: number; size: number; opened: boolean; glow: V3 }

/** A forearm and fist, 1 m of arm below a fist about 0.75 m tall, fingers to the south. */
export function sculptFist(cell: number): BufferGeometry {
  const parts = [limb([0, -0.05, 0], [0, 0.72, 0], 0.36, 0.25), limb([0, 0.72, 0], [0, 1.02, 0], 0.25, 0.27), slab(0, 1.34, -0.02, 0.36, 0.30, 0.25, 0.17)];
  const palm = blend(0.16, ...parts);
  const fingers = [-0.265, -0.09, 0.085, 0.255].map((x, i) => {
    const h = [0, 0.05, 0.035, -0.02][i]!, r = 0.108 - Math.abs(i - 1.4) * 0.005;
    return blend(0.05, limb([x, 1.60 + h, -0.10], [x, 1.62 + h, 0.22], r, r), limb([x, 1.62 + h, 0.22], [x, 1.33, 0.33], r, r * 0.96), limb([x, 1.33, 0.33], [x, 1.22, 0.16], r * 0.96, r * 0.8));
  });
  const thumb = blend(0.06, limb([0.39, 1.12, 0.05], [0.34, 1.20, 0.36], 0.12, 0.115), limb([0.34, 1.20, 0.36], [0.02, 1.30, 0.47], 0.115, 0.095));
  const shape = blend(0.045, palm, ...fingers, thumb);
  return meshSdf(shape, { min: [-0.7, -0.5, -0.6], max: [0.7, 1.95, 0.75], cell, color: () => [1, 1, 1] });
}

const live = (geo: BufferGeometry, name: string, count: number, size: number) => {
  const a = new InstancedBufferAttribute(new Float32Array(count * size), size);
  a.setUsage(DynamicDrawUsage);
  geo.setAttribute(name, a);
  return a;
};
function instanced(from: BufferGeometry): InstancedBufferGeometry {
  const g = new InstancedBufferGeometry();
  g.setAttribute('position', from.getAttribute('position'));
  if (from.getAttribute('normal')) g.setAttribute('normal', from.getAttribute('normal'));
  g.setIndex(from.index);
  g.instanceCount = 0;
  return g;
}
const material = (vertexShader: string, fragmentShader: string) => new ShaderMaterial({
  transparent: true, depthWrite: false, side: DoubleSide, uniforms: { ...U }, defines: { LAMPS: quality.lamps },
  vertexShader: `uniform float uTime; ${vertexShader}`, fragmentShader: `${GLSL_WORLD} ${GLSL_SPLASH} ${fragmentShader}`,
});

function dropMaterial(): ShaderMaterial {
  return material(`attribute vec4 aAt, aGo; attribute vec4 aLook; attribute vec3 aGlow; varying vec2 vQ; varying vec3 vW, vR, vU, vF, vGlow; varying vec4 vL;
    void main() {
      vec3 f = normalize(cameraPosition - aAt.xyz), go = aGo.xyz - f * dot(aGo.xyz, f); float fast = length(go);
      vec3 u = fast > 0.05 ? go / fast : vec3(0.0, 1.0, 0.0), r = normalize(cross(u, f)); u = cross(f, r);
      float pull = aGo.w < 0.5 ? 1.0 + min(fast * 0.11, 1.3) : 1.0;
      vQ = position.xy; vL = vec4(aLook.xyz, aGo.w); vR = r; vU = u; vF = f; vGlow = aGlow;
      vW = aAt.xyz + (r * position.x / sqrt(pull) + u * position.y * pull) * aAt.w;
      gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0);
    }`, `varying vec2 vQ; varying vec3 vW, vR, vU, vF, vGlow; varying vec4 vL;
    void main() {
      float l = length(vQ), torn = 0.0, a = 1.0;
      if (vL.w > 2.5) {
        float spin = vL.y * 40.0 + vL.x * 30.0 * (vL.y - 0.5); vec2 k = vec2(vQ.x * cos(spin) - vQ.y * sin(spin), vQ.x * sin(spin) + vQ.y * cos(spin)); k.y /= 0.25 + 0.35 * abs(sin(spin * 1.7));
        if (abs(k.x) + k.y * k.y * 1.4 > 0.86) discard;
        vec3 wood = mix(vec3(0.46, 0.13, 0.03), vec3(0.92, 0.58, 0.23), smoothstep(-0.7, 0.3, k.y + 0.4 * sin(k.x * 6.0)));
        wood *= uSunCol * 0.22 + uSkyMid * 0.45 + lampLight(vW, vF); gl_FragColor = vec4(air(wood, vW, cameraPosition), 1.0); return;
      }
      if (vL.w > 1.5) {
        float n = texture2D(uDetail, vQ * 0.18 + vL.y * 7.0 + vL.x * 0.05).r;
        a = smoothstep(1.0, 0.1, l + (n - 0.5) * 0.7) * 0.30 * smoothstep(0.0, 0.15, vL.x) * (1.0 - vL.x);
        vec3 m = uSkyMid * 0.62 + uSunCol * 0.12; gl_FragColor = vec4(air(m + m * lampLight(vW, vF) + vGlow * 0.3, vW, cameraPosition), a); return;
      }
      vec2 q = vQ;
      if (vL.w > 0.5) {
        float n = texture2D(uDetail, vQ * 0.16 + vL.y * 9.0).r, n2 = texture2D(uDetail, vQ * 0.42 + vL.y * 5.0).b;
        l += (n - 0.5) * 0.55; float gone = smoothstep(0.35, 1.0, vL.x);
        if (l > 0.96 || n2 * 0.55 + n * 0.5 < gone * 1.05) discard;
        torn = 1.0; a = 1.0;
      } else {
        // Fat at the front, thin at the tail.
        q.x *= 1.0 + 0.45 * smoothstep(0.1, -1.0, q.y); l = length(q); if (l > 0.97) discard;
        torn = 0.10 + 0.25 * smoothstep(0.55, 0.95, l);
      }
      l = min(l, 0.985); vec2 d = q / max(length(q), 0.001) * l;
      vec3 n = normalize(vR * d.x + vU * d.y + vF * sqrt(1.0 - l * l));
      vec4 c = thrownWater(vW, n, torn, vGlow * (vL.w > 0.5 ? 0.3 : 0.8), cameraPosition);
      if (vL.w < 0.5) { c.rgb += (uSkyMid * 0.35 + uSunCol * 0.3) * smoothstep(0.34, 0.16, length(q - vec2(-0.30, 0.34))); c.a = max(c.a, 0.86); }
      gl_FragColor = vec4(c.rgb, c.a * a);
    }`);
}

/** A flaring bowl of water with ragged fingers. `position` is (angle, height 0 to 1, 0). */
function crownGeometry(): BufferGeometry {
  const around = tier === 'low' ? 30 : 72, up = tier === 'low' ? 4 : 7, P: number[] = [], I: number[] = [];
  for (let i = 0; i <= up; i++) for (let j = 0; j <= around; j++) { P.push((j / around) * Math.PI * 2, i / up, 0); if (i < up && j < around) { const o = i * (around + 1) + j; I.push(o, o + 1, o + around + 1, o + 1, o + around + 2, o + around + 1); } }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(P), 3));
  g.setIndex(I);
  return g;
}
const crownMaterial = () => material(`attribute vec4 aAt, aLook; attribute vec3 aGlow; varying vec3 vW, vN, vGlow; varying vec3 vT; varying float vSeed;
    void main() {
      float t = aLook.x, seed = aLook.y, a = position.x, v = position.y, open = 1.0 - (1.0 - t) * (1.0 - t); vec2 d = vec2(sin(a), cos(a)), lean = aLook.zw; float side = length(lean);
      float finger = 0.92 + 0.16 * sin(a * 3.0 + seed * 17.0) + 0.10 * sin(a * 5.0 + seed * 5.0);
      float bias = mix(1.0, smoothstep(-0.55, 0.9, dot(d, lean / max(side, 0.001))) * 1.25, side);
      float high = aAt.w * 1.12 * finger * bias * 4.0 * min(t * 1.35 + 0.05, 1.0) * (1.0 - min(t * 1.35 + 0.05, 1.0) * 0.98) * (1.0 - smoothstep(0.72, 1.0, t));
      float r = aAt.w * (0.30 + 0.62 * open) + v * v * aAt.w * (0.16 + 0.52 * open) * (0.7 + 0.5 * finger);
      vec3 p = vec3(d.x * r, v * high - v * v * t * aAt.w * 0.25, d.y * r); p.xz += lean * aAt.w * (0.25 + 0.95 * open) * (0.35 + v);
      vW = aAt.xyz + p; vN = normalize(vec3(d.x, 0.55 - v * 0.9, d.y)); vT = vec3(a, v, t); vSeed = seed; vGlow = aGlow;
      gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0);
    }`, `varying vec3 vW, vN, vGlow; varying vec3 vT; varying float vSeed;
    void main() {
      // Round lobes with narrow splits between them, each its own height, like a drawn splash.
      float at = vT.x * 4.5 + vSeed * 6.0 + sin(vT.x * 2.0 + vSeed * 9.0) * 0.55, lobe = floor(at / 3.14159), tall = 0.66 + 0.34 * fract(sin((lobe + floor(vSeed * 50.0)) * 78.2) * 437.5);
      float brim = tall * (0.52 + 0.48 * pow(abs(sin(at)), 0.42)) - vT.y; if (brim < 0.0) discard;
      float n = texture2D(uDetail, vec2(vT.x * 0.32, vT.y * 0.22 - vT.z * 0.35)).r, s = texture2D(uDetail, vec2(vT.y * 0.12 - vT.z * 0.3, vT.x * 0.42)).g;
      float hole = n * 0.62 + s * 0.38, edge = vT.y * 0.42 + vT.z * 0.55 - 0.18;
      if (hole < edge * 0.92 - 0.06) discard;
      float torn = smoothstep(0.16, 0.0, hole - edge * 0.92 + 0.06) + smoothstep(0.42, 0.66, s) * 0.70 + smoothstep(0.15, 0.02, brim) * 0.9 + smoothstep(0.12, 0.0, vT.y) * 0.8;
      vec4 c = thrownWater(vW, normalize(vN), clamp(torn, 0.0, 1.0), vGlow, cameraPosition);
      gl_FragColor = vec4(c.rgb, c.a * (1.0 - smoothstep(0.86, 1.0, vT.z)));
    }`);

const fistMaterial = () => material(`attribute vec4 aAt, aLook; attribute vec3 aGlow; varying vec3 vW, vN, vO, vGlow; varying float vTorn, vUp;
    void main() {
      vec3 p = position; float arm = aLook.x, torn = aLook.y, y = p.y < 1.0 ? p.y * arm : arm + (p.y - 1.0) * aAt.w;
      float run = y * 2.2 - uTime * 9.0, skirt = 0.95 * exp(-max(y, 0.0) * 2.4);
      vec2 a = p.xz * aAt.w * (1.0 + skirt + torn * 0.42 + (p.y < 1.0 ? 0.10 * sin(run + p.x * 9.0) + 0.06 * sin(run * 1.7 + p.z * 11.0) : 0.0));
      vW = aAt.xyz + vec3(a.x, y, a.y); vN = normal; vO = vec3(p.x, y, p.z); vTorn = torn; vUp = p.y; vGlow = aGlow;
      gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0);
    }`, `varying vec3 vW, vN, vO, vGlow; varying float vTorn, vUp;
    void main() {
      if (vO.y < 0.12) discard;
      float a = atan(vO.x, vO.z), n = texture2D(uDetail, vec2(vO.y * 0.16 - uTime * 0.95, a * 0.42)).g, m = texture2D(uDetail, vec2(a * 0.24, vO.y * 0.28 - uTime * 0.7)).r;
      float hole = m * 0.6 + n * 0.4; if (hole < vTorn * 0.95 - 0.08) discard;
      vec3 k = normalize(vN);
      // Foam rides the knuckles and streams off the wrist.
      float torn = smoothstep(0.52, 0.80, n) * smoothstep(1.15, 0.65, vUp) * 0.85 + smoothstep(0.55, 0.95, k.y + (m - 0.5) * 0.9) * smoothstep(1.35, 1.6, vUp) * 0.95;
      torn += smoothstep(0.16, 0.0, hole - vTorn * 0.95 + 0.08) * step(0.02, vTorn) + smoothstep(0.35, 0.0, vO.y) * 0.8;
      vec4 c = thrownWater(vW, k, clamp(torn, 0.0, 1.0), vGlow, cameraPosition);
      gl_FragColor = vec4(c.rgb, max(c.a, 0.90) * smoothstep(0.10, 0.42, vO.y + (m - 0.5) * 0.2));
    }`);

export class Spray {
  readonly mesh: Object3D = new Group();
  private readonly world: SprayWorld;
  private readonly drops: Drop[] = [];
  private readonly crowns: Crown[] = [];
  private readonly fists: Fist[] = [];
  private readonly rand = rng(71);
  private readonly dropGeo: InstancedBufferGeometry;
  private readonly crownGeo: InstancedBufferGeometry;
  private readonly fistGeo: InstancedBufferGeometry;

  constructor(world: SprayWorld) {
    this.world = world;
    const quad = new BufferGeometry();
    quad.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    quad.setIndex([0, 1, 2, 0, 2, 3]);
    this.dropGeo = instanced(quad);
    this.crownGeo = instanced(crownGeometry());
    this.fistGeo = instanced(sculptFist(tier === 'low' ? 0.095 : 0.055));
    for (const [geo, n] of [[this.dropGeo, DROPS], [this.crownGeo, CROWNS], [this.fistGeo, FISTS]] as const) { live(geo, 'aAt', n, 4); live(geo, 'aLook', n, 4); live(geo, 'aGlow', n, 3); }
    live(this.dropGeo, 'aGo', DROPS, 4);
    [new Mesh(this.fistGeo, fistMaterial()), new Mesh(this.crownGeo, crownMaterial()), new Mesh(this.dropGeo, dropMaterial())].forEach((m, i) => { m.frustumCulled = false; m.renderOrder = 7 + i; m.visible = false; this.mesh.add(m); });
    this.mesh.name = 'spray';
  }

  private r(lo: number, hi: number): number { return lo + (hi - lo) * this.rand(); }
  private toss(kind: keyof typeof STUFF, x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, life: number, glow: V3): void {
    if (this.drops.length >= DROPS) this.drops.splice(Math.floor(this.rand() * this.drops.length), 1);
    this.drops.push({ x, y, z, vx, vy, vz, size, kind: STUFF[kind], age: 0, life, seed: this.rand(), glow });
  }

  burst(at: Vector3, o: Burst): void {
    const size = o.size ?? 1, glow = o.glow ?? DARK, many = tier === 'low' ? 0.42 : tier === 'mid' ? 0.7 : 1, [dx, dz] = o.dir ?? [0, 0];
    if (o.kind === 'fist') {
      const v = launchSpeed(size), top = Math.min(4.6, 0.35 + size * 0.5);
      if (this.fists.length >= FISTS) this.fists.shift();
      this.fists.push({ x: at.x, y: at.y, z: at.z, top, up: (2 * top) / v, age: 0, size: Math.min(1.75, 1.10 + size * 0.055), opened: false, glow });
      this.burst(at, { kind: 'crown', size: 0.85 + size * 0.07, glow });
      return;
    }
    if (o.kind === 'mist') {
      for (let i = 0; i < 9 * many * Math.max(1, size); i++) { const a = this.r(0, 6.28), d = this.r(0, size); this.toss('mist', at.x + Math.cos(a) * d, at.y + this.r(0, 0.4 * size), at.z + Math.sin(a) * d, Math.cos(a) * 0.5 + dx, this.r(0.1, 0.7), Math.sin(a) * 0.5 + dz, this.r(0.5, 1.0) * Math.min(1.6, size), this.r(1.2, 2.4), glow); }
      return;
    }
    if (o.kind === 'chips') {
      for (let i = 0; i < 5 * Math.max(1, size); i++) { const a = this.r(0, 6.28), s = this.r(0.4, 1.5); this.toss('chip', at.x, at.y, at.z, Math.cos(a) * s + dx, this.r(1, 3.2), Math.sin(a) * s + dz, this.r(0.022, 0.05), 1.6, DARK); }
      return;
    }
    if (o.kind === 'drips') {
      const n = Math.max(2, Math.round(7 * size * many));
      for (let i = 0; i < n; i++) { const a = this.r(0, 6.28), s = this.r(0.3, 1.1); this.toss(i % 3 ? 'drop' : 'foam', at.x + Math.cos(a) * 0.12, at.y + 0.05, at.z + Math.sin(a) * 0.12, Math.cos(a) * s + dx * this.r(0.6, 1.3), this.r(1.6, 3.6) * Math.sqrt(size), Math.sin(a) * s + dz * this.r(0.6, 1.3), this.r(0.028, 0.062) * (0.8 + size * 0.25), 2, glow); }
      return;
    }
    if (this.crowns.length >= CROWNS) this.crowns.shift();
    const sheet = o.kind === 'sheet';
    this.crowns.push({ x: at.x, y: at.y, z: at.z, size, age: 0, life: 0.52 + Math.sqrt(size) * 0.26, seed: this.rand(), dir: sheet ? [dx, dz] : [0, 0], glow });
    const n = Math.round((16 + size * 20) * many), lift = Math.sqrt(2 * FALL * size * 1.25);
    for (let i = 0; i < n; i++) {
      const a = this.r(0, 6.28), out = this.r(0.35, 1) * 1.9 * Math.sqrt(size), up = this.r(0.45, 1.12) * lift, x = Math.cos(a), z = Math.sin(a), toward = sheet ? 0.35 : 1;
      this.toss(i % 5 < 3 ? 'drop' : 'foam', at.x + x * size * 0.45, at.y + 0.1, at.z + z * size * 0.45, x * out * toward + dx * out * 1.5, up, z * out * toward + dz * out * 1.5, this.r(0.03, 0.092) * (0.7 + size * 0.45), 3, glow);
    }
    for (let i = 0; i < 10 * many * size; i++) { const a = this.r(0, 6.28), d = size * this.r(0.35, 0.95); this.toss('foam', at.x + Math.cos(a) * d, at.y + 0.03, at.z + Math.sin(a) * d, Math.cos(a) * 1.1, this.r(0.2, 1.5), Math.sin(a) * 1.1, this.r(0.10, 0.22) * Math.sqrt(size), this.r(0.4, 0.8), glow); }
  }

  update(dt: number): void {
    const { drops, crowns, fists, world } = this;
    for (let i = drops.length - 1; i >= 0; i--) {
      const d = drops[i]!, mist = d.kind === STUFF.mist, drag = Math.exp(-(mist ? 1.1 : d.kind === STUFF.foam ? 1.5 : 0.15) * dt);
      d.age += dt; d.vy -= (mist ? 0.25 : d.kind === STUFF.foam ? 7.5 : FALL) * dt; d.vx *= drag; d.vz *= drag;
      d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt;
      if (mist) d.size += dt * 0.55;
      let gone = d.age > d.life;
      if (!mist && d.vy < 0) {
        const w = world.water(d.x, d.z);
        if (w !== null && d.y < w) { gone = true; if (d.size > 0.05 && this.rand() < 0.4) world.ring(d.x, d.z, Math.min(1, d.size * 7)); }
        else if (w === null && d.y < world.ground(d.x, d.z)) gone = true;
      }
      if (gone) { drops[i] = drops[drops.length - 1]!; drops.pop(); }
    }
    for (let i = crowns.length - 1; i >= 0; i--) if ((crowns[i]!.age += dt / crowns[i]!.life) > 1) crowns.splice(i, 1);
    for (let i = fists.length - 1; i >= 0; i--) {
      const f = fists[i]!;
      f.age += dt;
      if (!f.opened && f.age > f.up * 0.92) {
        // It opens its hand and lets go.
        f.opened = true;
        for (let k = 0; k < (tier === 'low' ? 16 : 44); k++) { const a = this.r(0, 6.28), s = this.r(0.6, 2.6); this.toss(k % 3 ? 'drop' : 'foam', f.x + Math.cos(a) * 0.3, f.y + f.top + this.r(0, 0.7), f.z + Math.sin(a) * 0.3, Math.cos(a) * s, this.r(-0.5, 3.2), Math.sin(a) * s, this.r(0.05, 0.15), 3, f.glow); }
      } else if (!f.opened && this.rand() < dt * 60) { const a = this.r(0, 6.28); this.toss('foam', f.x + Math.cos(a) * 0.42, f.y + this.r(0.2, 1) * f.top * Math.min(1, f.age / f.up), f.z + Math.sin(a) * 0.42, Math.cos(a) * 1.1, this.r(1, 4), Math.sin(a) * 1.1, this.r(0.06, 0.14), 0.8, f.glow); }
      if (this.reach(f) < 0.05 && f.age > f.up) { this.burst(new Vector3(f.x, f.y, f.z), { kind: 'crown', size: 0.75, glow: f.glow }); fists.splice(i, 1); }
    }
    this.write();
  }

  /** Height of the wrist right now. */
  private reach(f: Fist): number {
    const t = f.age / f.up;
    return t < 1 ? f.top * (1 - (1 - t) ** 2) : f.top - 5.5 * (f.age - f.up) ** 2;
  }

  private write(): void {
    const [fistMesh, crownMesh, dropMesh] = this.mesh.children as [Mesh, Mesh, Mesh];
    const put = (geo: InstancedBufferGeometry, mesh: Mesh, n: number, fill: (i: number, at: InstancedBufferAttribute, look: InstancedBufferAttribute, glow: InstancedBufferAttribute) => void) => {
      const get = (k: string) => geo.getAttribute(k) as InstancedBufferAttribute, at = get('aAt'), look = get('aLook'), glow = get('aGlow');
      for (let i = 0; i < n; i++) fill(i, at, look, glow);
      geo.instanceCount = n; mesh.visible = n > 0;
      at.needsUpdate = look.needsUpdate = glow.needsUpdate = n > 0;
    };
    const go = this.dropGeo.getAttribute('aGo') as InstancedBufferAttribute;
    put(this.dropGeo, dropMesh, this.drops.length, (i, at, look, glow) => { const d = this.drops[i]!; at.setXYZW(i, d.x, d.y, d.z, d.size); go.setXYZW(i, d.vx, d.vy, d.vz, d.kind); look.setXYZW(i, Math.min(1, d.age / d.life), d.seed, 0, 0); glow.setXYZ(i, ...d.glow); });
    go.needsUpdate = this.drops.length > 0;
    put(this.crownGeo, crownMesh, this.crowns.length, (i, at, look, glow) => { const c = this.crowns[i]!; at.setXYZW(i, c.x, c.y, c.z, c.size); look.setXYZW(i, c.age, c.seed, ...c.dir); glow.setXYZ(i, ...c.glow); });
    put(this.fistGeo, fistMesh, this.fists.length, (i, at, look, glow) => { const f = this.fists[i]!, y = Math.max(0.02, this.reach(f)); at.setXYZW(i, f.x, f.y - 0.1, f.z, f.size); look.setXYZW(i, y, smoothstep(f.up * 1.05, f.up + 0.8, f.age), 0, 0); glow.setXYZ(i, ...f.glow); });
  }
}
