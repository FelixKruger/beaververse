import { BufferAttribute, BufferGeometry, DataTexture, DoubleSide, Frustum, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, Matrix4, Mesh, Object3D, PerspectiveCamera, Plane, PlaneGeometry, RepeatWrapping, RGBAFormat, Scene, ShaderMaterial, Sphere, Vector2, Vector3, Vector4, WebGLRenderer, WebGLRenderTarget } from 'three';
import { GLSL_WORLD, U } from './uniforms.ts';
import { landUniforms } from './land.ts';
import { quality } from './quality.ts';
import { fbm } from './noise.ts';
import { ready } from './ready.ts';
import { finish } from './slices.ts';
import { POND } from '../../shared/pond.ts';
import { DAM, EMBER, TREE } from '../../shared/plan.ts';

let ripple: DataTexture | null = null;
/** Tiling ripples: RG slope, B height, A foam lace. */
/** The slow half, which a worker can do. */
export function sculptRipple(size = 256): BufferGeometry {
  const h = new Float32Array(size * size), d = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size, v = y / size, r = (n: number, s: number) => 1 - Math.abs(fbm(u * n, v * n, s, 3, n) * 2 - 1);
    h[y * size + x] = 0.6 * r(5, 2) + 0.4 * r(11, 9);
  }
  const at = (x: number, y: number) => h[((y + size) % size) * size + ((x + size) % size)]!;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const o = (y * size + x) * 4, u = x / size, v = y / size;
    d[o] = 127.5 + Math.max(-1, Math.min(1, (at(x - 1, y) - at(x + 1, y)) * 5)) * 127;
    d[o + 1] = 127.5 + Math.max(-1, Math.min(1, (at(x, y - 1) - at(x, y + 1)) * 5)) * 127;
    d[o + 2] = at(x, y) * 255;
    d[o + 3] = Math.pow(1 - Math.abs(fbm(u * 9, v * 9, 31, 3, 9) * 2 - 1), 3) * 255;
  }
  return new BufferGeometry().setAttribute('ripple', new BufferAttribute(d, 4));
}
export function rippleTexture(size = 256): DataTexture {
  if (ripple) return ripple;
  const d = ready('ripple', () => sculptRipple(size)).getAttribute('ripple').array as Uint8Array<ArrayBuffer>;
  ripple = new DataTexture(d, size, size, RGBAFormat);
  ripple.wrapS = ripple.wrapT = RepeatWrapping; ripple.magFilter = LinearFilter; ripple.minFilter = LinearMipmapLinearFilter;
  ripple.generateMipmaps = true; ripple.anisotropy = 8; ripple.needsUpdate = true;
  return ripple;
}

export interface WaterOptions {
  level: number;
  half: number;
  /** Flow in metres per second, plus 0 to 1 churn, sampled across the land. */
  flow: (x: number, z: number) => [vx: number, vz: number, churn: number];
  mirror?: boolean;
  /** Metres across, when the water should reach past the land. */
  span?: number;
  /** Moves the sheet, for a lake that starts behind a dam. */
  offset?: [number, number];
}

/** The world drawn upside down from under a level sheet of water, for that water to look up. */
export class Mirror {
  readonly target = new WebGLRenderTarget(16, 16, { type: HalfFloatType, samples: 0 });
  /** World position to a place in `target`. */
  readonly matrix = new Matrix4();
  private readonly eye = new PerspectiveCamera();
  private readonly level: number;
  private seen = false;
  constructor(level: number) { this.level = level; }

  draw(gl: WebGLRenderer, scene: Scene, camera: PerspectiveCamera, hide: Object3D[]): void {
    // The first frame has no shadow map yet, and drawing without one breaks the shaders.
    if (!this.seen) { this.seen = true; return; }
    if (camera.position.y < this.level) return;
    const size = gl.getDrawingBufferSize(new Vector2()), w = Math.floor(size.x * 0.5), h = Math.floor(size.y * 0.5);
    if (this.target.width !== w || this.target.height !== h) this.target.setSize(w, h);
    const e = this.eye, L = this.level;
    e.copy(camera, false);
    e.position.set(camera.position.x, 2 * L - camera.position.y, camera.position.z);
    const dir = camera.getWorldDirection(new Vector3());
    e.up.set(0, -1, 0);
    e.lookAt(e.position.x + dir.x, e.position.y - dir.y, e.position.z + dir.z);
    e.updateMatrixWorld();
    e.projectionMatrix.copy(camera.projectionMatrix);
    this.matrix.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(e.projectionMatrix).multiply(e.matrixWorldInverse);
    // Tilt the near plane onto the water so nothing under the surface shows in it.
    const plane = new Plane(new Vector3(0, 1, 0), -L + 0.03).applyMatrix4(e.matrixWorldInverse);
    const c = new Vector4(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant), m = e.projectionMatrix.elements;
    // At the opposite corner the far clip plane is z=0 for reverse depth, z=w otherwise.
    const reverse = camera.reversedDepth;
    const q = new Vector4(Math.sign(c.x), Math.sign(c.y), reverse ? 0 : 1, 1).applyMatrix4(camera.projectionMatrixInverse);
    c.multiplyScalar((reverse ? -1 : 2) / c.dot(q));
    m[2] = c.x; m[6] = c.y; m[10] = c.z + (reverse ? -1 : 1); m[14] = c.w;
    const shown = hide.filter((x) => x.visible), auto = gl.shadowMap.autoUpdate;
    shown.forEach((x) => { x.visible = false; });
    gl.shadowMap.autoUpdate = false;
    gl.setRenderTarget(this.target);
    gl.clear();
    gl.render(scene, e);
    gl.setRenderTarget(null);
    gl.shadowMap.autoUpdate = auto;
    shown.forEach((x) => { x.visible = true; });
  }
}

const RINGS = 12;

/** The river: depth colour from the baked land, flowing ripples, lace at the banks, lamps stretched across it. */
export class Water {
  readonly mesh: Mesh;
  private readonly mat: ShaderMaterial;
  private readonly glass: Mirror;
  private readonly rings: Vector4[] = Array.from({ length: RINGS }, () => new Vector4(0, 0, -99, 0));
  private ring = 0;
  /** Hidden while drawing the mirror: grass, sparks, anything too small to notice. */
  readonly unmirrored: Object3D[] = [];
  private readonly mirror: boolean;

  /** How the water runs, looked up across the whole land. Slow enough to be worth doing in steps. */
  static *currents(o: Pick<WaterOptions, 'half' | 'flow'>): Generator<void, Uint8Array<ArrayBuffer>> {
    const n = 192, flow = new Uint8Array(n * n * 4);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      if (!i && j % 6 === 5) yield;
      const [vx, vz, churn] = o.flow(-o.half + ((i + 0.5) / n) * 2 * o.half, -o.half + ((j + 0.5) / n) * 2 * o.half);
      flow.set([127.5 + Math.max(-1, Math.min(1, vx / 4)) * 127, 127.5 + Math.max(-1, Math.min(1, vz / 4)) * 127, Math.min(1, churn) * 255, 255], (j * n + i) * 4);
    }
    return flow;
  }

  constructor(o: WaterOptions, flow = finish(Water.currents(o))) {
    this.glass = new Mirror(o.level);
    this.mirror = (o.mirror ?? true) && quality.mirror;
    const n = 192;
    const flowTex = new DataTexture(flow, n, n, RGBAFormat);
    flowTex.magFilter = flowTex.minFilter = LinearFilter; flowTex.needsUpdate = true;
    this.mat = new ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { ...U, ...landUniforms, uRipple: { value: rippleTexture() }, uFlow: { value: flowTex }, uMirror: { value: this.glass.target.texture }, uMirrorM: { value: this.glass.matrix }, uRings: { value: this.rings } },
      defines: { LAMPS: quality.lamps, LAND_N: 513, RINGS, ...(this.mirror ? { MIRROR: '' } : {}) },
      vertexShader: `varying vec3 vW; varying vec4 vM; uniform mat4 uMirrorM; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vM = uMirrorM * w; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `varying vec3 vW; varying vec4 vM; ${GLSL_WORLD}
        uniform sampler2D uLandMap, uRipple, uFlow, uMirror; uniform float uLandHalf; uniform vec4 uRings[RINGS];
        vec2 landUv(vec2 xz) { float n = float(LAND_N); return ((xz + uLandHalf) / (2.0 * uLandHalf) * (n - 1.0) + 0.5) / n; }
        void main() {
          vec2 p = vW.xz;
          float depth = vW.y - texture2D(uLandMap, landUv(p)).x;
          if (abs(p.x) > uLandHalf - 1.0 || abs(p.y) > uLandHalf - 1.0) depth = 4.0;
          if (depth < -0.05) discard;
          vec4 fl = texture2D(uFlow, p / (2.0 * uLandHalf) + 0.5);
          vec2 v = (fl.xy * 2.0 - 1.0) * 4.0; float speed = length(v), churn = fl.z;
          // Two copies of the ripples, drifting and cross-fading, so the current runs without stretching.
          float t = uTime * 0.42, a = fract(t), b = fract(t + 0.5), w = abs(a * 2.0 - 1.0);
          vec2 q = p * 0.115;
          vec4 r1 = texture2D(uRipple, q - v * a * 0.27), r2 = texture2D(uRipple, q + 0.41 - v * b * 0.27);
          vec4 r = mix(r1, r2, w);
          vec4 s = mix(texture2D(uRipple, q * 3.1 - v * a * 0.8), texture2D(uRipple, q * 3.1 + 0.27 - v * b * 0.8), w);
          vec2 slope = (r.xy * 2.0 - 1.0) * (0.10 + 0.10 * min(speed, 2.0)) + (s.xy * 2.0 - 1.0) * (0.06 + 0.09 * min(speed, 2.0));
          float lift = 0.0;
          for (int i = 0; i < RINGS; i++) {
            vec4 g = uRings[i]; float age = uTime - g.z; if (age > 3.0 || age < 0.0) continue;
            vec2 d = p - g.xy; float l = length(d), k = (l - age * 1.9) * 5.5;
            float e = exp(-k * k * 0.35) * g.w * (1.0 - age / 3.0) / (1.0 + l * 0.35);
            slope += d / max(l, 0.05) * sin(k * 2.2) * e * 0.9; lift += e;
          }
          vec3 toCam = cameraPosition - vW; float dist = length(toCam); toCam /= dist;
          slope *= 1.0 / (1.0 + dist * 0.018);
          vec3 n = normalize(vec3(slope.x, 1.0, slope.y));
          float fres = 0.035 + 0.965 * pow(1.0 - max(dot(n, toCam), 0.0), 4.2);
          vec3 R = reflect(-toCam, n); R.y = abs(R.y);
          #ifdef MIRROR
            vec2 muv = vM.xy / vM.w + slope * vec2(0.16, 0.22);
            vec3 refl = mix(texture2D(uMirror, clamp(muv, 0.002, 0.998)).rgb, skyColor(R), smoothstep(65.0, 95.0, length(vW-cameraPosition)));
          #else
            vec3 refl = skyColor(R);
            float wood = smoothstep(0.34, 0.10, R.y + (texture2D(uDetail, R.xz * 0.9).r - 0.5) * 0.22);
            refl = mix(refl, (uSkyMid * 0.10 + uSunCol * 0.018) * vec3(0.55, 0.9, 0.6), wood * 0.72);
          #endif
          vec3 light = uSunCol * 0.20 + uSkyMid * 0.42;
          vec3 shallow = vec3(0.135, 0.56, 0.50), deep = vec3(0.012, 0.115, 0.165);
          vec3 body = mix(shallow, deep, 1.0 - exp(-max(depth, 0.0) * 0.72)) * light;
          // Light coming through the crest of a ripple.
          body += shallow * uSunCol * 0.10 * smoothstep(0.55, 0.95, r.z) * exp(-depth * 0.5);
          float clear = 1.0 - exp(-max(depth, 0.0) * 1.75);
          vec3 c = mix(body, refl, clamp(fres, 0.0, 1.0));
          float alpha = clamp(max(clear * 0.94, fres), 0.0, 1.0) * smoothstep(-0.03, 0.05, depth);
          vec3 H = normalize(uSunDir + toCam);
          c += uSunCol * (pow(max(dot(n, H), 0.0), 420.0) * 1.7 + pow(max(dot(n, H), 0.0), 60.0) * 0.05);
          for (int i = 0; i < LAMPS; i++) {
            vec3 L = uLamp[i].xyz - vW; float far = length(L), reach = uLamp[i].w * 4.0; if (far > reach) continue;
            float m = max(dot(normalize(R * vec3(1.0, 0.30, 1.0)), normalize(L * vec3(1.0, 0.30, 1.0))), 0.0);
            c += uLampCol[i] * uLampPower * (pow(m, 260.0) * 0.85 + pow(m, 26.0) * 0.035) * (1.0 - far / reach);
          }
          c += body * lampLight(vW, vec3(0.0, 1.0, 0.0)) * 1.4;
          float lace = mix(texture2D(uRipple, p * 0.21 - v * a * 0.5).a, texture2D(uRipple, p * 0.21 + 0.33 - v * b * 0.5).a, w);
          float bank = smoothstep(0.34, 0.02, depth + (lace - 0.4) * 0.22 + sin(uTime * 0.8 + p.x * 0.7 + p.y * 0.5) * 0.03);
          float foam = max(bank * smoothstep(0.18, 0.55, lace + 0.12), churn * smoothstep(0.62 - churn * 0.55, 0.92 - churn * 0.4, lace + r.z * 0.25));
          foam = max(foam, smoothstep(0.12, 0.6, lift) * 0.55 * lace * 1.6);
          vec3 fc = uSunCol * 0.24 + uSkyMid * 0.50 + lampLight(vW, vec3(0.0, 1.0, 0.0)) * 0.5;
          c = mix(c, fc, clamp(foam, 0.0, 0.92)); alpha = max(alpha, foam * 0.9);
          gl_FragColor = vec4(air(c, vW, cameraPosition), alpha);
        }`,
    });
    this.mesh = new Mesh(new PlaneGeometry(o.span ?? o.half * 2, o.span ?? o.half * 2, 1, 1).rotateX(-Math.PI / 2), this.mat);
    this.mesh.position.set(o.offset?.[0] ?? 0, o.level, o.offset?.[1] ?? 0);
    this.mesh.renderOrder = 5;
    this.mesh.name = 'river';
  }

  /** A ring spreading from a splash. Strength around 1 for a jump, 0.25 for a paddle. */
  splash(x: number, z: number, strength = 1): void {
    this.rings[this.ring]!.set(x, z, U.uTime.value, strength);
    this.ring = (this.ring + 1) % RINGS;
  }

  drawMirror(gl: WebGLRenderer, scene: Scene, camera: PerspectiveCamera): void {
    if (this.mirror) this.glass.draw(gl, scene, camera, [this.mesh, ...this.unmirrored]);
  }
}

let fall: ShaderMaterial | null = null;
/** Falling water. uv.y runs 0 at the lip to 1 at the foot, uv.x across. */
export function fallMaterial(): ShaderMaterial {
  return (fall ??= new ShaderMaterial({
    transparent: true, depthWrite: false, side: DoubleSide, uniforms: { ...U, uRipple: { value: rippleTexture() } }, defines: { LAMPS: quality.lamps },
    vertexShader: `attribute float aRun; varying vec3 vW, vN; varying vec2 vUv2; varying float vRun; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal); vUv2 = uv; vRun = aRun; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `varying vec3 vW, vN; varying vec2 vUv2; varying float vRun; ${GLSL_WORLD} uniform sampler2D uRipple;
      void main() {
        float run = vRun, fast = uTime * (1.5 + 0.5 * vUv2.y);
        float a = texture2D(uDetail, vec2(run * 0.050 - fast * 0.20, vUv2.x * 0.55)).g;
        float b = texture2D(uDetail, vec2(run * 0.11 - fast * 0.46, vUv2.x * 1.4 + 0.3)).g;
        float c0 = texture2D(uRipple, vec2(vUv2.x * 1.3, run * 0.16 - fast * 0.62)).a;
        float strand = a * 0.55 + b * 0.45;
        float side = smoothstep(0.0, 0.16, vUv2.x) * smoothstep(1.0, 0.84, vUv2.x);
        float fray = smoothstep(0.30, 0.62, strand + side * 0.55 - vUv2.y * 0.10);
        float white = smoothstep(0.46, 0.74, strand + c0 * 0.22 + vUv2.y * 0.14);
        vec3 light = uSunCol * 0.24 + uSkyMid * 0.46;
        vec3 v = normalize(cameraPosition - vW);
        vec3 body = vec3(0.10, 0.40, 0.42) * light, foam = vec3(0.92, 0.98, 1.0) * light;
        vec3 c = mix(body, foam, white);
        c += uSunCol * pow(max(dot(-v, uSunDir), 0.0), 5.0) * 0.32 * (0.3 + strand);
        c += (vec3(0.4) + c) * lampLight(vW, normalize(vN + v)) * 0.55;
        float alpha = fray * side * mix(0.62, 0.96, white);
        gl_FragColor = vec4(air(c, vW, cameraPosition), alpha);
      }`,
  }));
}

/** A ribbon of falling water along a path, `width` metres across. */
export function makeFall(path: [number, number, number][], width: number, across: [number, number, number]): Mesh {
  const P: number[] = [], N: number[] = [], T: number[] = [], R: number[] = [], I: number[] = [];
  const cols = 6, ax = new Vector3(...across).normalize();
  let run = 0;
  path.forEach((p, i) => {
    const a = new Vector3(...path[Math.max(0, i - 1)]!), b = new Vector3(...path[Math.min(path.length - 1, i + 1)]!), d = b.sub(a).normalize();
    const n = new Vector3().crossVectors(ax, d).normalize();
    if (i) run += Math.hypot(p[0] - path[i - 1]![0], p[1] - path[i - 1]![1], p[2] - path[i - 1]![2]);
    const v = i / (path.length - 1), w = width * (1 - 0.22 * Math.sin(v * Math.PI) + 0.12 * v);
    for (let j = 0; j <= cols; j++) {
      const u = j / cols, o = (u - 0.5) * w, bow = Math.cos((u - 0.5) * Math.PI) * width * 0.10;
      P.push(p[0] + ax.x * o + n.x * bow, p[1] + ax.y * o + n.y * bow, p[2] + ax.z * o + n.z * bow);
      N.push(n.x + ax.x * (u - 0.5), n.y, n.z + ax.z * (u - 0.5)); T.push(u, v); R.push(run);
      if (i && j) { const k = i * (cols + 1) + j; I.push(k - cols - 2, k - 1, k - cols - 1, k - cols - 1, k - 1, k); }
    }
  });
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(P), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(N), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(T), 2));
  g.setAttribute('aRun', new BufferAttribute(new Float32Array(R), 1));
  g.setIndex(I);
  const m = new Mesh(g, fallMaterial());
  m.renderOrder = 6;
  return m;
}

// ---- The Returning Pond ----------------------------------------------------------------------------------------

export const WAVES = 4, RIPPLES = 12, DROPS = 10, MOUTHS = 15;
const vec4s = (n: number, w = 0) => Array.from({ length: n }, () => new Vector4(0, 0, 0, w));

/** The live state of the pond's surface. One set of numbers drives the film, the bed and everything afloat. */
export const SEA = {
  uDive: { value: new Vector3(0, -1, 0) },
  /** z of the stump it left, metres run, dome over the stump it closes on, brightness of the closing ring */
  uWave: { value: vec4s(WAVES) },
  /** crest height going out, crest height coming in, steepness coming in, brightness going out */
  uAmp: { value: vec4s(WAVES) },
  uWaveCol: { value: Array.from({ length: WAVES }, () => new Vector3()) },
  /** x, z, radius, height */
  uRip: { value: vec4s(RIPPLES) },
  /** x, z, birth time, strength: the tiny rings of falling drops */
  uDrop: { value: vec4s(DROPS) },
  /** glassy stillness, heave of the Big Wet */
  uMood: { value: new Vector2() },
  /** x, z, how open, spare: holes in the rim that the water runs to */
  uMouth: { value: vec4s(MOUTHS) },
  /** x, z, strength: where the flume pours in */
  uPour: { value: new Vector3() },
};
const CREST = 0.34;

/** `Sea sea(vec2 xz)`: height, slope, bend, foam and glow of the pond at a point, straight from the wave records. */
export const GLSL_SEA = /* glsl */ `
uniform vec4 uWave[${WAVES}], uAmp[${WAVES}], uRip[${RIPPLES}];
uniform vec3 uWaveCol[${WAVES}];
uniform vec2 uMood;
struct Sea { float h; vec2 g; float bend; float foam; vec3 glow; float near; };
// A dip, a crest, then a smaller follower. u grows behind the front.
vec3 crest(float u, float steep) {
  float k = u < 0.0 ? 1.0 + steep : 1.0; u *= k;
  float a = exp(-u * u), b = 0.24 * exp(-1.1 * (u + 1.8) * (u + 1.8)), c = 0.30 * exp(-1.3 * (u - 2.3) * (u - 2.3));
  return vec3(a - b + c, (-2.0 * u * a + 2.2 * (u + 1.8) * b - 2.6 * (u - 2.3) * c) * k, (4.0 * u * u - 2.0) * a * k * k);
}
void ring(inout Sea s, vec2 p, vec2 c, float r, float way, float amp, float wide, float steep, vec3 col, float lace) {
  vec2 d = p - c; float l = max(length(d), 0.03), u = (r - l) * way / wide;
  if (amp < 0.001 || u > 5.0 || u < -4.0) return;
  vec3 k = crest(u, steep);
  s.h += k.x * amp;
  s.g -= d / l * way / wide * k.y * amp;
  s.bend -= k.z * amp / wide;
  s.foam += lace * (smoothstep(0.45, 0.98, k.x) + 0.42 * smoothstep(0.0, 0.8, u) * exp(-u * 0.75));
  s.glow += col * (exp(-u * u * 0.8) + 0.30 * smoothstep(0.0, 0.6, u) * exp(-u * 0.8));
}
Sea sea(vec2 p) {
  Sea s; s.h = 0.0; s.g = vec2(0.0); s.bend = 0.0; s.foam = 0.0; s.glow = vec3(0.0); s.near = 0.0;
  for (int i = 0; i < ${WAVES}; i++) {
    vec4 w = uWave[i], a = uAmp[i]; if (a.x + a.y + abs(w.z) < 0.001) continue;
    vec2 from = vec2(0.0, w.x), to = -from; float rem = ${(2 * POND.a).toFixed(1)} - w.y;
    ring(s, p, from, w.y, 1.0, a.x, ${CREST}, 0.35, uWaveCol[i] * a.w, a.x * 2.6);
    if (rem > 0.02) ring(s, p, to, rem, -1.0, a.y, ${CREST}, a.z, uWaveCol[i] * w.w, a.y * 2.8);
    // The dome that is about to throw somebody, and the shiver in the water before it.
    vec2 d = p - to; float l = max(length(d), 0.03), e = w.z * exp(-l * l / 0.85);
    s.h += e; s.g -= d * e * 2.0 / 0.85;
    float shiver = smoothstep(4.2, 0.6, rem) * step(0.0, rem) * exp(-l * 0.9) * min(1.0, a.y * 5.0);
    s.g += d / l * sin(l * 21.0 + uTime * 30.0) * 0.17 * shiver;
    s.near = max(s.near, shiver); s.glow += uWaveCol[i] * w.w * shiver * 0.5 * exp(-l * l * 0.5);
  }
  for (int i = 0; i < ${RIPPLES}; i++) { vec4 r = uRip[i]; if (r.w < 0.001) continue; ring(s, p, r.xy, r.z, 1.0, r.w, 0.21, 0.2, vec3(0.0), r.w * 2.2); }
  if (uMood.y > 0.001) {
    vec2 q = p / vec2(${POND.b.toFixed(4)}, ${POND.a.toFixed(1)}); float rho = dot(q, q), chop = sin(p.x * 2.6 + uTime * 9.0) * sin(p.y * 2.1 - uTime * 7.0);
    s.h += uMood.y * (0.10 + 0.62 * rho + 0.12 * chop); s.g += uMood.y * (1.24 * q / vec2(${POND.b.toFixed(4)}, ${POND.a.toFixed(1)}) + 0.25 * vec2(cos(p.x * 2.6 + uTime * 9.0), cos(p.y * 2.1 - uTime * 7.0)));
    s.foam += uMood.y * (0.35 + 0.8 * rho);
  }
  return s;
}
`;

/** Shading for water thrown in the air: teal where thick, white where torn. `torn` runs 0 to 1. */
export const GLSL_SPLASH = /* glsl */ `
vec4 thrownWater(vec3 w, vec3 n, float torn, vec3 glow, vec3 cam) {
  vec3 v = normalize(cam - w); if (dot(n, v) < 0.0) n = -n;
  vec3 day = uSunCol * 0.24 + uSkyMid * 0.46 + uSkyTop * 0.16; day = mix(day, vec3(dot(day, vec3(0.3, 0.5, 0.2))) * vec3(0.90, 1.05, 1.08), 0.6);
  float edge = pow(1.0 - max(dot(n, v), 0.0), 2.2), lit = 0.62 + 0.38 * dot(n, uSunDir), over = n.y * 0.5 + 0.5;
  vec3 teal = mix(vec3(0.025, 0.24, 0.29), vec3(0.16, 0.66, 0.62), over * 0.75 + edge * 0.25) * day * lit;
  teal += vec3(0.02, 0.10, 0.11) * (0.35 + uNight * 0.5);
  teal = mix(teal, skyColor(reflect(-v, n)), 0.10 + 0.5 * edge);
  vec3 white = vec3(0.90, 0.97, 1.0) * day * (0.72 + 0.42 * lit * over) + vec3(0.02, 0.035, 0.05) * uNight;
  vec3 c = mix(teal, white, torn);
  c += (c * 0.8 + 0.10) * lampLight(w, n) * 1.25;
  c += uSunCol * pow(max(dot(n, normalize(uSunDir + v)), 0.0), 60.0) * 0.55 * (1.0 - torn);
  c += uSunCol * pow(max(dot(-v, uSunDir), 0.0), 4.0) * 0.22 * (0.3 + edge);
  c += glow * (0.35 + edge + torn * 0.4);
  return vec4(air(c, w, cam), mix(0.66 + 0.3 * edge, 0.97, torn));
}`;

/** How far the real bed lies under the surface. */
const BED = 0.74;
const f1 = (v: number) => v.toFixed(3);
const HALF_XZ = `vec2(${POND.b.toFixed(4)}, ${POND.a.toFixed(1)})`;
/** What a phone sees in the water instead of a true mirror: the tree, the bite with its fire, and the dam. */
const FAR_VIEW = /* glsl */ `
vec3 farView(vec3 P, vec3 R) {
  vec3 c = skyColor(R), shade = uSkyMid * 0.13 + uSunCol * 0.03;
  float flat_ = max(length(R.xz), 0.05); vec2 d = R.xz / flat_; float rise = R.y / flat_;
  vec2 q = P.xz - vec2(${f1(DAM.x)}, ${f1(DAM.z)}); float b = dot(q, d), far = -b + sqrt(max(b * b - dot(q, q) + ${f1(DAM.inner ** 2)}, 0.0));
  float dam = P.y + rise * far; c = mix(c, shade * vec3(1.0, 0.70, 0.46), smoothstep(${f1(DAM.crest + 0.5)}, ${f1(DAM.crest - 0.6)}, dam) * smoothstep(4.0, -6.0, P.z + d.y * far - ${f1(DAM.z)}));
  vec2 t = vec2(${f1(TREE.x)}, ${f1(TREE.z)}) - P.xz; float run = dot(t, d), miss = abs(t.x * d.y - t.y * d.x), y = P.y + rise * run;
  float bite = abs((y - ${f1(TREE.biteLow)}) / ${f1(TREE.biteHigh - TREE.biteLow)} - 0.46) * 1.96;
  float wide = y < 5.0 ? mix(${f1(TREE.flare)}, 5.6, smoothstep(0.0, 5.0, y)) : y < ${f1(TREE.biteLow)} || y > ${f1(TREE.biteHigh)} ? 5.1 : mix(${f1(TREE.waist)}, 5.0, pow(min(bite, 1.0), 1.7));
  float ahead = step(0.0, run), cut = smoothstep(1.1, 0.5, bite) * smoothstep(${f1(TREE.biteLow - 0.4)}, ${f1(TREE.biteLow + 0.4)}, y);
  c = mix(c, shade * mix(vec3(0.95, 0.62, 0.42), vec3(2.3, 1.45, 0.75), cut), smoothstep(0.7, -0.4, miss - wide) * ahead);
  vec2 crown = vec2(miss / ${f1(TREE.crown)}, (y - ${f1(TREE.crownLow + 9)}) / 11.0); float leaf = texture2D(uDetail, vec2(miss, y) * 0.035).r;
  c = mix(c, mix(uFogCol * 0.20 + uSkyTop * 0.08, uGlowCol * 0.42, leaf * 0.5 + 0.18 * crown.y) * vec3(1.0, 0.92, 0.62), smoothstep(1.12, 0.86, length(crown) + (leaf - 0.5) * 0.5) * ahead);
  c += vec3(1.9, 0.86, 0.26) * uLampPower * smoothstep(2.6, 0.2, length(vec2(miss, y - ${f1(EMBER.y)}))) * smoothstep(0.2, 0.35, uIgnite) * ahead;
  return c;
}`;

/** A sheet of water shaped exactly to the pond, and the stones you can see through it. */
export class PondWater {
  readonly film: Mesh;
  readonly bed: Mesh;
  private readonly glass = new Mirror(POND.water);
  private readonly seen = new Frustum();
  private readonly view = new Matrix4();
  private readonly reach = new Sphere(new Vector3(0, POND.water, 0), POND.a + 0.4);
  private drop = 0;

  constructor() {
    const uniforms = { ...U, ...SEA, uRipple: { value: rippleTexture() }, uMirror: { value: this.glass.target.texture }, uMirrorM: { value: this.glass.matrix } };
    const defines = { LAMPS: quality.lamps, ...(quality.mirror ? { MIRROR: '' } : {}) };
    const fine = quality.land > 200 ? 1 : quality.land > 120 ? 0.7 : 0.46;
    this.film = new Mesh(ovalSheet(Math.round(60 * fine), Math.round(126 * fine), 1.045), new ShaderMaterial({
      transparent: true, depthWrite: false, premultipliedAlpha: true, uniforms, defines,
      vertexShader: `varying vec3 vW; varying vec4 vM; uniform mat4 uMirrorM; uniform float uTime; ${GLSL_SEA}
        void main() { vec3 w = position + vec3(0.0, ${POND.water} + sea(position.xz).h, 0.0); vW = w; vM = uMirrorM * vec4(w.x, ${POND.water}, w.z, 1.0); gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0); }`,
      fragmentShader: `varying vec3 vW; varying vec4 vM; ${GLSL_WORLD} ${GLSL_SEA} ${quality.mirror ? '' : FAR_VIEW}
        uniform sampler2D uRipple, uMirror; uniform vec4 uDrop[${DROPS}], uMouth[${MOUTHS}]; uniform vec3 uPour, uDive;
        void main() {
          vec2 p = vW.xz; Sea s = sea(p);
          float rho = length(p / ${HALF_XZ}), wall = length(p) * (1.0 / max(rho, 0.01) - 1.0), awake = 1.0 - uMood.x;
          float t = uTime;
          vec4 a = texture2D(uRipple, p * 0.13 + t * vec2(0.012, 0.017)), b = texture2D(uRipple, vec2(-p.y, p.x) * 0.11 + t * vec2(-0.015, 0.009));
          vec4 f = texture2D(uRipple, p * 0.43 + t * vec2(-0.03, 0.041));
          vec2 slope = ((a.xy + b.xy) - 1.0) * 0.085 * awake + (f.xy - 0.5) * 0.075 * awake;
          float spark = 0.0;
          for (int i = 0; i < ${DROPS}; i++) {
            vec4 g = uDrop[i]; float age = t - g.z; if (g.w <= 0.0 || age > 1.5 || age < 0.0) continue;
            vec2 d = p - g.xy; float l = length(d), k = (l - 0.05 - age * 0.95) * 13.0, e = exp(-k * k * 0.30) * g.w * (1.0 - age / 1.5);
            slope += d / max(l, 0.03) * sin(k * 1.9) * e * 0.55; spark += e * 0.45;
          }
          // Water leans towards any hole in the rim.
          float draw_ = 0.0;
          if (wall < 1.5) for (int i = 0; i < ${MOUTHS}; i++) {
            vec4 m = uMouth[i]; if (m.z < 0.01) continue; vec2 d = p - m.xy; float l = length(d); if (l > 1.5) continue;
            float pull = m.z * smoothstep(1.5, 0.1, l), ang = atan(d.y, d.x);
            float line = textureLod(uRipple, vec2(ang * 0.75, l * 0.16 + t * 0.42), 1.0).a;
            draw_ = max(draw_, pull * smoothstep(0.30, 0.85, line + pull * 0.35)); slope += d / max(l, 0.05) * pull * 0.16;
          }
          // Where the flume comes down the water boils, and rings keep walking away from it.
          vec2 pd = p - uPour.xy; float pl = length(pd), boil = uPour.z * smoothstep(1.7, 0.2, pl + (texture2D(uRipple, p * 0.31 - t * 0.05).a - 0.4) * 1.3);
          slope += pd / max(pl, 0.05) * sin(pl * 9.5 - t * 9.0) * exp(-pl * 0.62) * 0.15 * uPour.z;
          vec3 toCam = cameraPosition - vW; float dist = length(toCam); toCam /= dist;
          vec3 n = normalize(vec3(slope.x - s.g.x, 1.0, slope.y - s.g.y));
          float fres = 0.03 + 0.97 * pow(1.0 - max(dot(n, toCam), 0.0), 4.0);
          vec3 R = reflect(-toCam, n); R.y = abs(R.y);
          #ifdef MIRROR
            vec3 refl = texture2D(uMirror, clamp(vM.xy / vM.w + n.xz * vec2(0.13, 0.19), 0.002, 0.998)).rgb;
          #else
            vec3 refl = farView(vW, R);
          #endif
          vec3 day = uSunCol * 0.20 + uSkyMid * 0.40 + uSkyTop * 0.16, own = vec3(0.004, 0.058, 0.062) * (0.4 + uNight);
          float lift = smoothstep(0.02, 0.26, s.h);
          // Thin where you look down, thick where you look across, and lit from inside where a crest stands up.
          float thick = mix(0.08, 0.50, pow(1.0 - max(toCam.y, 0.0), 1.9)); thick = mix(thick, 0.86, lift);
          vec3 body = mix(vec3(0.016, 0.275, 0.300), vec3(0.120, 0.700, 0.620), lift) * day + own;
          body += vec3(0.10, 0.62, 0.52) * uSunCol * 0.16 * lift * pow(max(dot(-toCam, uSunDir) * 0.5 + 0.5, 0.0), 3.0);
          body += body * lampLight(vW, n) * 1.6;
          vec3 c = refl * fres + body * thick * (1.0 - fres); float alpha = fres + thick * (1.0 - fres);
          vec3 H = normalize(uSunDir + toCam);
          c += uSunCol * (pow(max(dot(n, H), 0.0), 420.0) * 1.7 + pow(max(dot(n, H), 0.0), 60.0) * 0.05);
          for (int i = 0; i < LAMPS; i++) {
            vec3 L = uLamp[i].xyz - vW; float far = length(L), reach = uLamp[i].w * 4.0; if (far > reach) continue;
            float m = max(dot(normalize(R * vec3(1.0, 0.30, 1.0)), normalize(L * vec3(1.0, 0.30, 1.0))), 0.0);
            #ifdef MIRROR
              c += uLampCol[i] * uLampPower * pow(m, 900.0) * 0.16 * (1.0 - far / reach);
            #else
              c += uLampCol[i] * uLampPower * (pow(m, 420.0) * 0.5 + pow(m, 60.0) * 0.005) * (1.0 - far / reach);
            #endif
          }
          // Foam: lace on the crests, a thin hem where water meets wood and stone.
          float lace = texture2D(uRipple, p * 0.23 + t * vec2(0.006, -0.008)).a, fine = texture2D(uRipple, p * 0.61 - s.g * 0.05).a;
          float hem = smoothstep(0.26, 0.02, wall + (lace - 0.4) * 0.30 + sin(t * 0.9 + p.x * 1.3 + p.y) * 0.035);
          for (int i = 0; i < 2; i++) { float l = length(p - vec2(0.0, i == 0 ? ${f1(POND.f)} : -${f1(POND.f)})) - 0.60; hem = max(hem, smoothstep(0.15, 0.0, l + (lace - 0.4) * 0.16) * step(-0.12, l)); }
          float foam = hem * smoothstep(0.12, 0.42, lace + 0.16) * mix(0.75, 0.25, uMood.x);
          foam = max(foam, clamp(s.foam, 0.0, 1.0) * smoothstep(0.62 - s.foam * 0.42, 0.95 - s.foam * 0.40, lace * 0.6 + fine * 0.55 + 0.22));
          foam = max(foam, draw_ * 0.85); foam = max(foam, boil * smoothstep(0.30, 0.62, fine * 0.7 + lace * 0.3 + boil * 0.35)); foam = max(foam, uPour.z * smoothstep(0.55, 1.0, sin(pl * 9.5 - t * 9.0)) * exp(-pl * 0.9) * smoothstep(0.25, 0.6, lace) * 0.9); foam = max(foam, spark * 0.6 * (0.4 + fine));
          vec3 white = mix(day, vec3(dot(day, vec3(0.3, 0.5, 0.2))) * vec3(0.92, 1.05, 1.08), 0.6) * 1.35 + lampLight(vW, vec3(0.0, 1.0, 0.0)) * 0.5 + own * 1.4;
          foam = clamp(foam, 0.0, 0.94);
          float lit = min(1.0, dot(s.glow, vec3(0.6))); white *= mix(vec3(1.0), s.glow / max(max(s.glow.r, s.glow.g), max(s.glow.b, 0.01)), lit * 0.55);
          c = mix(c, white + s.glow * 0.25, foam); alpha = mix(alpha, 1.0, foam);
          c += s.glow * (0.20 + 0.62 * lift + 0.40 * fine);
          // The paddle tail catches up with the diver as the shadow tightens on the ripples.
          if (uDive.y > 0.0) {
            float high = clamp(uDive.y / 19.0, 0.0, 1.0);
            vec2 d = (p - uDive.xz + vec2(0.37, 0.055) * (uDive.y - 0.7) + slope * 0.4) / (1.0 - high * 0.49);
            float body = length((d - vec2(0., 0.25)) * vec2(1.84, 1.01));
            float tail = length((d + vec2(0., 1.1)) * vec2(3.12, 1.38));
            float arms = length(vec2(abs(d.x) - 0.45, d.y - 0.47) * vec2(2.6, 6.1));
            float shade = 1.0 - smoothstep(0.57, 1.27 + high, min(body, min(tail, arms)));
            // This film is premultiplied. Shade the stones showing through it too.
            float shadow = shade * (0.84 - 0.46 * high);
            c *= 1.0 - shadow; alpha = mix(alpha, 1.0, shadow);
          }
          vec3 fog = air(c / max(alpha, 0.05), vW, cameraPosition) * alpha;
          gl_FragColor = vec4(fog, alpha);
        }`,
    }));
    this.film.renderOrder = 5;
    this.film.frustumCulled = false;
    this.film.name = 'pond';

    this.bed = new Mesh(ovalSheet(10, 18, 1.02), new ShaderMaterial({
      uniforms, defines,
      vertexShader: `varying vec3 vW; void main() { vW = position + vec3(0.0, ${POND.water - BED}, 0.0); gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0); }`,
      fragmentShader: `varying vec3 vW; ${GLSL_WORLD} ${GLSL_SEA} uniform sampler2D uRipple;
        vec2 seat(vec2 c) { return fract(sin(vec2(dot(c, vec2(127.1, 311.7)), dot(c, vec2(269.5, 183.3)))) * 43758.5453); }
        float deep(vec2 q) { vec2 e = q / ${HALF_XZ}; return mix(1.95, ${f1(BED)}, smoothstep(0.10, 1.0, dot(e, e))); }
        void main() {
          // Bend the look through the surface, then walk it down to a bowl deeper than the real one.
          vec3 v = normalize(vW - cameraPosition); float k = (${POND.water} - cameraPosition.y) / v.y; vec2 top = cameraPosition.xz + v.xz * k;
          Sea s = sea(top);
          vec2 wob = (texture2D(uRipple, top * 0.13 + uTime * vec2(0.012, 0.017)).xy + texture2D(uRipple, vec2(-top.y, top.x) * 0.11 + uTime * vec2(-0.015, 0.009)).xy - 1.0) * 0.10 * (1.0 - uMood.x);
          vec3 r = refract(v, normalize(vec3(wob.x - s.g.x * 0.7, 1.0, wob.y - s.g.y * 0.7)), 0.80); r.y = min(r.y, -0.28);
          float run = deep(top) / -r.y; vec2 q = top + r.xz * run;
          run = deep(q) / -r.y; q = top + r.xz * run; run = deep(q) / -r.y; q = top + r.xz * run;
          // River stones: each its own colour, some furred with moss, a few of them amber.
          vec2 g = q * 1.45 + 7.0, id = floor(g), fr = fract(g), to = vec2(0.0), who = vec2(0.0); float near = 9.0, next = 9.0;
          for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
            vec2 c = vec2(float(i), float(j)), o = c + 0.12 + 0.76 * seat(id + c) - fr; o.x *= 1.0 + 0.35 * (seat(id + c + 9.0).x - 0.5); float l = dot(o, o);
            if (l < near) { next = near; near = l; to = o; who = id + c; } else if (l < next) next = l;
          }
          float gap = sqrt(next) - sqrt(near), face = smoothstep(0.03, 0.26, gap); vec2 h = seat(who + 31.0);
          vec4 soft = texture2D(uDetail, q * 0.17), grit = texture2D(uDetail, q * 0.71);
          vec3 stone = h.x < 0.34 ? vec3(0.235, 0.270, 0.245) : h.x < 0.62 ? vec3(0.130, 0.185, 0.175) : h.x < 0.84 ? vec3(0.400, 0.370, 0.265) : vec3(0.290, 0.215, 0.165);
          stone *= 0.72 + 0.62 * soft.r; vec3 n = normalize(vec3(-to.x, 0.62, -to.y));
          float moss = smoothstep(0.46, 0.66, soft.r * 0.7 + h.y * 0.42 + (1.0 - face) * 0.12);
          stone = mix(stone, mix(vec3(0.060, 0.140, 0.045), vec3(0.210, 0.330, 0.085), grit.r), moss * 0.85);
          vec3 silt = vec3(0.105, 0.110, 0.080) * (0.6 + 0.8 * smoothstep(0.02, 0.2, grit.b));
          vec3 c = mix(silt, stone, face);
          vec3 day = uSunCol * 0.24 * (0.45 + 0.75 * max(dot(n, uSunDir), 0.0)) + uSkyMid * (0.30 + 0.18 * n.y) + uSkyTop * 0.16;
          // Light gathers under a crest and thins either side of it.
          vec2 cq = q * 0.15 + (texture2D(uRipple, q * 0.09 + uTime * 0.008).xy - 0.5) * 0.075; float net = min(texture2D(uDetail, cq + uTime * 0.013).b, texture2D(uDetail, cq * 1.31 - uTime * 0.011).b);
          float beam = 1.0 + pow(smoothstep(0.26, 0.0, net), 1.7) * 0.95 * (1.0 - 0.5 * uMood.x) + clamp(s.bend * 0.62, -0.45, 2.2);
          c *= day * beam;
          c += c * lampLight(vec3(q.x, ${POND.water}, q.y), vec3(0.0, 1.0, 0.0)) * 3.0;
          float amber = step(0.875, h.y) * smoothstep(0.29, 0.25, sqrt(near) * (1.0 + 0.16 * sin(atan(to.y, to.x) * 3.0 + h.x * 20.0)));
          c += s.glow * (0.10 + 0.25 * face * (0.4 + stone * 2.0));
          // Shade under the stumps, along the wall, and the long blue of depth.
          vec2 lean = -uSunDir.xz * 0.35; float shade = 1.0;
          for (int i = 0; i < 2; i++) shade *= 1.0 - 0.62 * smoothstep(0.95, 0.35, length(q - lean - vec2(0.0, i == 0 ? ${f1(POND.f)} : -${f1(POND.f)})));
          float rho = length(q / ${HALF_XZ}); shade *= mix(0.42, 1.0, smoothstep(1.0, 0.80, rho));
          vec3 pass = exp(-run * vec3(0.80, 0.15, 0.15));
          c = c * shade * pass * 1.55 + (vec3(0.012, 0.150, 0.170) * (uSunCol * 0.18 + uSkyMid * 0.40 + uSkyTop * 0.2) + vec3(0.003, 0.030, 0.036) * uNight) * (1.0 - pass.g) * 1.5;
          // A few pebbles are amber. They hold a little lamplight and flare as a wave goes over.
          vec3 ember = vec3(1.0, 0.30, 0.012) * (0.16 + 0.85 * smoothstep(0.24, 0.02, length(to - vec2(0.05, 0.06)))) * (0.8 + 0.2 * sin(uTime * 0.9 + h.x * 40.0)) * (0.35 + 0.8 * uNight) + s.glow * 1.1;
          c = mix(c, ember * mix(1.0, shade, 0.5), amber);
          gl_FragColor = vec4(air(c, vW, cameraPosition), 1.0);
        }`,
    }));
    this.bed.frustumCulled = false;
    this.bed.name = 'pond bed';
  }

  /** A tiny ring where a drop lands. */
  plip(x: number, z: number, strength: number): void {
    SEA.uDrop.value[this.drop]!.set(x, z, U.uTime.value, strength);
    this.drop = (this.drop + 1) % DROPS;
  }

  drawMirror(gl: WebGLRenderer, scene: Scene, camera: PerspectiveCamera, hide: Object3D[]): void {
    if (!quality.mirror || camera.position.lengthSq() > 85 * 85) return;
    this.seen.setFromProjectionMatrix(this.view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem, camera.reversedDepth);
    if (this.seen.intersectsSphere(this.reach)) this.glass.draw(gl, scene, camera, hide);
  }
}
/** Surface height above rest at a point: the same sum the shaders do, for things that float. */
export function seaHeight(x: number, z: number): number {
  let h = 0;
  const crest = (u: number, steep: number) => { const v = u < 0 ? u * (1 + steep) : u; return v > 5 || v < -4 ? 0 : Math.exp(-v * v) - 0.24 * Math.exp(-1.1 * (v + 1.8) ** 2) + 0.3 * Math.exp(-1.3 * (v - 2.3) ** 2); };
  SEA.uWave.value.forEach((w, i) => {
    const a = SEA.uAmp.value[i]!, rem = 2 * POND.a - w.y;
    if (a.x > 0.001) h += a.x * crest((w.y - Math.hypot(x, z - w.x)) / CREST, 0.35);
    const l = Math.hypot(x, z + w.x);
    if (a.y > 0.001 && rem > 0.02) h += a.y * crest((l - rem) / CREST, a.z);
    h += w.z * Math.exp((-l * l) / 0.85);
  });
  for (const r of SEA.uRip.value) if (r.w > 0.001) h += r.w * crest((r.z - Math.hypot(x - r.x, z - r.y)) / 0.21, 0.2);
  return h + SEA.uMood.value.y * (0.1 + 0.62 * ((x / POND.b) ** 2 + (z / POND.a) ** 2));
}

/** An even grid pressed into the pond's oval, so triangles stay about the same size all over. */
function ovalSheet(nx: number, nz: number, grow: number): BufferGeometry {
  const P = new Float32Array((nx + 1) * (nz + 1) * 3), I: number[] = [];
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
    const u = (i / nx) * 2 - 1, v = (j / nz) * 2 - 1, o = j * (nx + 1) + i;
    P.set([u * Math.sqrt(1 - (v * v) / 2) * POND.b * grow, 0, v * Math.sqrt(1 - (u * u) / 2) * POND.a * grow], o * 3);
    if (i < nx && j < nz) I.push(o, o + nx + 1, o + 1, o + 1, o + nx + 1, o + nx + 2);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(P, 3));
  g.setIndex(I);
  return g;
}
