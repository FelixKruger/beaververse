// Water under pressure. Every jet in the dam is one instance of one tube, bent along the way water really falls, and all of the foam
// where they land is one more draw. The water carries its own pattern along, so it starts at the hole, runs out and stops there.
import { BufferAttribute, BufferGeometry, DoubleSide, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, ShaderMaterial } from 'three';
import { quality, tier } from '../engine/quality.ts';
import { GLSL_WORLD, U } from '../engine/uniforms.ts';
import { GLSL_SPLASH, rippleTexture } from '../engine/water.ts';
import type { P3 } from '../../shared/plan.ts';

export const FALL = 12;
export interface Jet {
  from: P3; dir: P3;
  /** Metres a second out of the hole, metres wide there, and how white and torn it is. */
  speed: number; wide: number; torn: number;
  /** Seconds it falls until it lands, and where the ground is there. */
  long: number; ground: number;
  /** 0 a jet, 1 somebody is sitting on it and it squirts out all round. */
  held: number;
  /** When the water began to run, and when it stopped, by the shader's clock. */
  born: number; gone: number; seed: number;
  /** How far the puddle may spread. A stair has no room for one. */
  pool: number;
}
/** How long water that leaves here takes to come down `drop` metres. */
export const fallTime = (up: number, drop: number): number => (up + Math.sqrt(Math.max(0, up * up + 2 * FALL * Math.max(0.05, drop)))) / FALL;

const LOW = tier === 'low';
const live = (geo: InstancedBufferGeometry, name: string, count: number, size: number, each = 1): InstancedBufferAttribute => {
  const a = new InstancedBufferAttribute(new Float32Array(count * size), size, false, each);
  a.setUsage(DynamicDrawUsage); geo.setAttribute(name, a);
  return a;
};
const LEAN = `
  uniform float uTime;
  attribute vec4 aFrom, aDir, aLook, aTime;
  vec3 at(float t) { return aFrom.xyz + aDir.xyz * aDir.w * t - vec3(0.0, ${(FALL / 2).toFixed(1)} * t * t, 0.0); }`;

function tube(): BufferGeometry {
  const around = LOW ? 8 : 14, along = LOW ? 11 : 22, P: number[] = [], I: number[] = [];
  for (let i = 0; i <= along; i++) for (let j = 0; j <= around; j++) { P.push((j / around) * Math.PI * 2, i / along, 0); if (i < along && j < around) { const o = i * (around + 1) + j; I.push(o, o + 1, o + around + 1, o + 1, o + around + 2, o + around + 1); } }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(P), 3)); g.setIndex(I);
  return g;
}

/** Puffs of foam and spray for each jet, and the rings round where it lands. */
const PUFFS = LOW ? 7 : 15;

export class LeakWater {
  readonly jets: Mesh; readonly foam: Mesh; readonly pools: Mesh;
  private readonly most: number;
  private readonly sets: InstancedBufferGeometry[];

  constructor(most: number) {
    this.most = most;
    const uniforms = { ...U, uRipple: { value: rippleTexture() } }, defines = { LAMPS: quality.lamps };
    const make = (from: BufferGeometry, each: number, vertexShader: string, fragmentShader: string, name: string, order: number) => {
      const g = new InstancedBufferGeometry();
      g.setAttribute('position', from.getAttribute('position')); g.setIndex(from.index); g.instanceCount = 0;
      for (const n of ['aFrom', 'aDir', 'aLook', 'aTime']) live(g, n, most, 4, each);
      if (each > 1) { const s = new Float32Array(most * each * 4); for (let i = 0; i < s.length; i++) s[i] = (Math.sin(i * 127.1 + 3.7) * 43758.5453) % 1; g.setAttribute('aDice', new InstancedBufferAttribute(s.map(Math.abs), 4)); }
      const m = new Mesh(g, new ShaderMaterial({ transparent: true, depthWrite: false, side: DoubleSide, uniforms, defines, vertexShader, fragmentShader: `${GLSL_WORLD} ${GLSL_SPLASH} uniform sampler2D uRipple; ${fragmentShader}` }));
      m.frustumCulled = false; m.renderOrder = order; m.name = name; m.visible = false;
      return m;
    };
    const quad = new BufferGeometry(); quad.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); quad.setIndex([0, 1, 2, 0, 2, 3]);

    this.jets = make(tube(), 1, `${LEAN} uniform sampler2D uDetail; varying vec3 vW, vN; varying vec4 vJ; varying vec3 vK;
      void main() {
        float a = position.x, v = position.y, held = aLook.y, seed = aLook.z, t = v * aTime.x;
        vec3 go = aDir.xyz * aDir.w - vec3(0.0, ${FALL.toFixed(1)} * t, 0.0), d = normalize(go);
        vec3 s = normalize(cross(abs(aDir.y) > 0.95 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0), aDir.xyz)), u = cross(aDir.xyz, s), n2 = normalize(cross(d, s));
        // Thick at the hole, pinched just after it, then opening out as air gets in.
        float shake = texture2D(uDetail, vec2(a * 0.16 + seed, (t - uTime) * 0.55 + seed * 3.0)).r - 0.5;
        float r = aFrom.w * (0.92 - 0.24 * smoothstep(0.0, 0.12, v) + 1.05 * v * v + 0.5 * v) * (1.0 + shake * (0.35 + 1.1 * v));
        vec3 round = s * cos(a) + n2 * sin(a), p = at(t) + round * r + s * sin((t - uTime) * 17.0 + seed * 9.0) * 0.05 * v;
        // Around whoever sits on it: thin fans in every direction, longer and shorter, never the same twice.
        float jag = texture2D(uDetail, vec2(a * 0.95493 + seed, uTime * 0.37 + seed)).g, burst = pow(jag, 2.6) * 3.4, l = v * (0.16 + burst * (0.40 + 1.0 * aLook.x));
        vec3 fan = s * cos(a) + u * sin(a), q = aFrom.xyz + fan * (aFrom.w * 1.05 + l) + aDir.xyz * (0.02 + l * 0.26) - vec3(0.0, l * l * 0.9, 0.0);
        vW = mix(p, q, held); vN = normalize(mix(round, aDir.xyz + fan * 0.4, held)); vJ = vec4(a, v, t, held); vK = vec3(aLook.x, seed, burst);
        // Water that has not left yet, or was the last to leave.
        float left = uTime - t; if (held < 0.5 && (left < aTime.z || left > aTime.w)) vJ.y = -1.0;
        gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0);
      }`, `varying vec3 vW, vN; varying vec4 vJ; varying vec3 vK;
      void main() {
        float a = vJ.x, v = vJ.y; if (v < 0.0) discard;
        float n, s2, alpha, torn;
        if (vJ.w > 0.5) {
          // Spokes: many thin lines from the middle outwards, running.
          n = texture2D(uDetail, vec2(v * 0.16 - uTime * 0.8, a * 1.9099 + vK.y)).g; s2 = texture2D(uDetail, vec2(v * 0.5 - uTime * 1.7, a * 4.7746)).r;
          float thin = v * (1.1 - 0.25 * min(vK.z, 2.0)); if (n * 0.72 + s2 * 0.28 < thin * 0.5 + 0.22) discard;
          torn = 0.55 + 0.45 * smoothstep(0.0, 0.6, v); alpha = (1.0 - smoothstep(0.45, 1.0, v)) * 0.8;
        } else {
          float run = vJ.z - uTime;
          n = texture2D(uDetail, vec2(run * 0.62 + vK.y, a * 0.32)).g; s2 = texture2D(uDetail, vec2(run * 1.35, a * 0.64 + vK.y)).r;
          float lace = texture2D(uRipple, vec2(a * 0.32, run * 0.9 + vK.y)).a, hole = n * 0.55 + s2 * 0.45, ragged = smoothstep(0.30, 1.0, v);
          if (hole < ragged * 0.50 - 0.05) discard;
          torn = clamp(smoothstep(0.50, 0.74, n + lace * 0.24 + v * 0.16) + vK.x * 0.35 + smoothstep(0.10, 0.0, hole - ragged * 0.50 + 0.05) * ragged, 0.0, 1.0);
          alpha = 1.0 - smoothstep(0.90, 1.0, v) * 0.7;
        }
        vec4 c = thrownWater(vW, normalize(vN), torn, vec3(0.0), cameraPosition);
        gl_FragColor = vec4(c.rgb, max(c.a, 0.80) * alpha);
      }`, 'leak jets', 7);

    this.foam = make(quad, PUFFS, `${LEAN} attribute vec4 aDice; varying vec2 vQ; varying vec3 vW, vL;
      void main() {
        float held = aLook.y, land = aTime.x, pace = 0.75 + aDice.x * 0.9, age = fract(uTime * pace + aDice.y * 7.0), began = uTime - age / pace;
        vec3 hit = vec3(at(land).xz, aTime.y).xzy; float a = aDice.z * 6.283, out_ = (0.25 + aDice.w * 1.1) * (0.35 + aLook.x * 0.8 + aFrom.w);
        vec3 p = hit + vec3(cos(a) * out_ * age, (1.1 + 2.6 * aDice.x) * (0.55 + aLook.x) * age * (1.15 - age), sin(a) * out_ * age) + vec3(aDir.x, 0.0, aDir.z) * age * 0.9;
        // Under somebody it drips and hisses round the hole itself.
        p = mix(p, aFrom.xyz + aDir.xyz * (0.2 + 0.5 * age) + vec3(cos(a) * (0.35 + age), sin(a) * 0.5 - age * age * 1.4, sin(a) * 0.4), held);
        float size = mix(0.13, 0.62, aDice.w * aDice.w) * (0.45 + age * 1.3) * (0.7 + aFrom.w) * mix(1.0, 0.45, held);
        if (held < 0.5 && (began - land < aTime.z || began - land > aTime.w)) size = 0.0;
        vec3 f = normalize(cameraPosition - p), r = normalize(cross(vec3(0.0, 1.0, 0.0), f)), u = cross(f, r);
        vQ = position.xy; vL = vec3(age, aDice.x, aDice.w); vW = p + (r * position.x + u * position.y) * size;
        gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0);
      }`, `varying vec2 vQ; varying vec3 vW, vL;
      void main() {
        float n = texture2D(uDetail, vQ * 0.17 + vL.y * 9.0).r, l = length(vQ) + (n - 0.5) * 0.6; if (l > 0.97) discard;
        vec3 day = uSkyMid * 0.62 + uSunCol * 0.20; vec3 c = day + day * lampLight(vW, normalize(cameraPosition - vW)) * 1.1;
        float solid = step(vL.z, 0.55), a = mix(smoothstep(1.0, 0.1, l) * 0.34, smoothstep(0.97, 0.7, l) * 0.9, solid);
        gl_FragColor = vec4(air(c, vW, cameraPosition), a * (1.0 - vL.x) * smoothstep(0.0, 0.08, vL.x));
      }`, 'leak foam', 8);

    this.pools = make(quad, 1, `${LEAN} varying vec2 vQ; varying vec3 vW; varying float vOn;
      void main() {
        float wide = (0.75 + aFrom.w * 2.1 + aLook.x * 0.35) * aLook.w, on = smoothstep(0.0, 1.2, uTime - aTime.z - aTime.x) * (1.0 - smoothstep(0.0, 2.5, uTime - aTime.w));
        vec3 hit = vec3(at(aTime.x).x, aTime.y + 0.05, at(aTime.x).z); vQ = position.xy * wide; vOn = on * (1.0 - aLook.y); vW = hit + vec3(position.x, 0.0, position.y) * wide * mix(0.4, 1.0, on);
        gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0);
      }`, `varying vec2 vQ; varying vec3 vW; varying float vOn;
      void main() {
        if (vOn < 0.02) discard;
        float n = texture2D(uDetail, vW.xz * 0.11).r, d = length(vQ), edge = d + (n - 0.5) * 0.9, wide = 1.45; if (edge > wide) discard;
        vec4 k = texture2D(uRipple, vW.xz * 0.3 + uTime * vec2(0.09, -0.06)), k2 = texture2D(uRipple, vW.xz * 0.55 - uTime * vec2(0.12, 0.05));
        float ring = sin(d * 9.0 - uTime * 13.0 + k.b * 3.0) * exp(-d * 1.1), foam = smoothstep(0.52, 0.80, k.a * 0.6 + k2.a * 0.4 + smoothstep(1.0, 0.0, d) * 0.55 + ring * 0.2);
        vec3 up = normalize(vec3((k.xy + k2.xy - 1.0).x * 0.3, 1.0, (k.xy + k2.xy - 1.0).y * 0.3)), v = normalize(cameraPosition - vW), R = reflect(-v, up); R.y = abs(R.y);
        vec3 light = uSunCol * 0.2 + uSkyMid * 0.42, c = mix(vec3(0.05, 0.24, 0.24) * light, skyColor(R), 0.08 + 0.7 * pow(1.0 - max(dot(up, v), 0.0), 4.0));
        c = mix(c, light * 1.25, foam * 0.9); c += (c + 0.05) * lampLight(vW, up);
        gl_FragColor = vec4(air(c, vW, cameraPosition), vOn * smoothstep(wide, wide - 0.35, edge) * mix(0.72, 0.95, foam));
      }`, 'leak pools', 5);
    this.sets = [this.jets, this.foam, this.pools].map((m) => m.geometry as InstancedBufferGeometry);
  }
  get meshes(): Mesh[] { return [this.pools, this.jets, this.foam]; }

  set(list: readonly Jet[]): void {
    const n = Math.min(this.most, list.length);
    for (const [k, g] of this.sets.entries()) {
      const a = ['aFrom', 'aDir', 'aLook', 'aTime'].map((name) => g.getAttribute(name) as InstancedBufferAttribute) as [InstancedBufferAttribute, InstancedBufferAttribute, InstancedBufferAttribute, InstancedBufferAttribute];
      for (let i = 0; i < n; i++) { const j = list[i]!; a[0].setXYZW(i, ...j.from, j.wide); a[1].setXYZW(i, ...j.dir, j.speed); a[2].setXYZW(i, j.torn, j.held, j.seed, j.pool); a[3].setXYZW(i, j.long, j.ground, j.born, j.gone); }
      for (const q of a) { q.clearUpdateRanges(); q.addUpdateRange(0, n * 4); q.needsUpdate = n > 0; }
      g.instanceCount = k === 1 ? n * PUFFS : n;
    }
    for (const m of this.meshes) m.visible = n > 0;
  }
}
