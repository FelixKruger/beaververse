import { BufferAttribute, BufferGeometry, DataTexture, DoubleSide, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, Matrix4, Mesh, Object3D, PerspectiveCamera, Plane, PlaneGeometry, RepeatWrapping, RGBAFormat, Scene, ShaderMaterial, Vector3, Vector4, WebGLRenderer, WebGLRenderTarget } from 'three';
import { GLSL_WORLD, U } from './uniforms.ts';
import { landUniforms } from './land.ts';
import { quality } from './quality.ts';
import { fbm } from './noise.ts';

let ripple: DataTexture | null = null;
/** Tiling ripples: RG slope, B height, A foam lace. */
function rippleTexture(size = 256): DataTexture {
  if (ripple) return ripple;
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

const RINGS = 12;

/** The river: depth colour from the baked land, flowing ripples, lace at the banks, lamps stretched across it. */
export class Water {
  readonly mesh: Mesh;
  private readonly mat: ShaderMaterial;
  private readonly target = new WebGLRenderTarget(16, 16, { type: HalfFloatType, samples: 0 });
  private readonly eye = new PerspectiveCamera();
  private readonly matrix = new Matrix4();
  private readonly level: number;
  private readonly rings: Vector4[] = Array.from({ length: RINGS }, () => new Vector4(0, 0, -99, 0));
  private ring = 0;
  /** Hidden while drawing the mirror: grass, sparks, anything too small to notice. */
  readonly unmirrored: Object3D[] = [];
  private readonly mirror: boolean;
  private seen = false;

  constructor(o: WaterOptions) {
    this.level = o.level;
    this.mirror = (o.mirror ?? true) && quality.mirror;
    const n = 192, flow = new Uint8Array(n * n * 4);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const [vx, vz, churn] = o.flow(-o.half + ((i + 0.5) / n) * 2 * o.half, -o.half + ((j + 0.5) / n) * 2 * o.half);
      flow.set([127.5 + Math.max(-1, Math.min(1, vx / 4)) * 127, 127.5 + Math.max(-1, Math.min(1, vz / 4)) * 127, Math.min(1, churn) * 255, 255], (j * n + i) * 4);
    }
    const flowTex = new DataTexture(flow, n, n, RGBAFormat);
    flowTex.magFilter = flowTex.minFilter = LinearFilter; flowTex.needsUpdate = true;
    this.mat = new ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { ...U, ...landUniforms, uRipple: { value: rippleTexture() }, uFlow: { value: flowTex }, uMirror: { value: this.target.texture }, uMirrorM: { value: this.matrix }, uRings: { value: this.rings } },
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
            vec3 refl = texture2D(uMirror, clamp(muv, 0.002, 0.998)).rgb;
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
    // The first frame has no shadow map yet, and drawing without one breaks the shaders.
    if (!this.seen) { this.seen = true; return; }
    if (!this.mirror || camera.position.y < this.level) return;
    const size = gl.getDrawingBufferSize(new Vector4() as never) as unknown as { x: number; y: number };
    const w = Math.floor(size.x * 0.5), h = Math.floor(size.y * 0.5);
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
    const q = new Vector4((Math.sign(c.x) + m[8]!) / m[0]!, (Math.sign(c.y) + m[9]!) / m[5]!, -1, (1 + m[10]!) / m[14]!);
    c.multiplyScalar(2 / c.dot(q));
    m[2] = c.x; m[6] = c.y; m[10] = c.z + 1; m[14] = c.w;
    const shown = [this.mesh, ...this.unmirrored].filter((x) => x.visible), auto = gl.shadowMap.autoUpdate;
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
