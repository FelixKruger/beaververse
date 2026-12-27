import { BufferAttribute, BufferGeometry, Camera, Color, DepthTexture, FloatType, HalfFloatType, LinearFilter, Mesh, NoToneMapping, OrthographicCamera, PerspectiveCamera, Scene, ShaderMaterial, UnsignedIntType, Vector2, Vector3, WebGLRenderer, WebGLRenderTarget } from 'three';
import type { IUniform, Material } from 'three';
import { quality } from './quality.ts';
import { U } from './uniforms.ts';

const VERT = `varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const WHITE = new Color(1, 1, 1);
class Pass {
  readonly mat: ShaderMaterial;
  private readonly scene = new Scene();
  private static readonly cam = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  constructor(fragmentShader: string, uniforms: Record<string, IUniform>) {
    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.mat = new ShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false });
    const mesh = new Mesh(geo, this.mat);
    mesh.frustumCulled = false;
    this.scene.add(mesh);
  }
  compile(gl: WebGLRenderer): Set<Material> { return gl.compile(this.scene, Pass.cam); }
  run(gl: WebGLRenderer, target: WebGLRenderTarget | null): void {

    gl.setRenderTarget(target);
    gl.render(this.scene, Pass.cam);
  }
}

const half = (w: number, h: number) => new WebGLRenderTarget(Math.max(1, w | 0), Math.max(1, h | 0), { type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false });

/** Scene to screen: glow, shafts of light, contact shade, then a filmic grade that keeps colour in the shadows. */
export class Picture {
  readonly grade = { exposure: 1, shadowTint: new Color('#2a5573'), lightTint: new Color('#ffe9c4'), bloom: 0.62, rays: 0.55, vignette: 0.34, saturation: 1.12, fade: 0, /** Inside a cloud: 1 is nothing but white. */ cloud: 0 };
  /** Whatever else belongs into the same picture, drawn right after the scene and against the same depths. */
  also: ((gl: WebGLRenderer, scene: Scene, camera: PerspectiveCamera) => void) | null = null;
  private main!: WebGLRenderTarget;
  private mips: WebGLRenderTarget[] = [];
  private ups: WebGLRenderTarget[] = [];
  private rayA!: WebGLRenderTarget;
  private rayB!: WebGLRenderTarget;
  private aoA!: WebGLRenderTarget;
  private aoB!: WebGLRenderTarget;
  private readonly down: Pass;
  private readonly up: Pass;
  private readonly mask: Pass;
  private readonly rays: Pass;
  private readonly ao: Pass;
  private readonly aoBlur: Pass;
  private readonly final: Pass;
  private readonly gl: WebGLRenderer;

  constructor(gl: WebGLRenderer) {
    this.gl = gl;
    gl.toneMapping = NoToneMapping;
    const tex = () => ({ value: null as unknown });
    this.down = new Pass(`varying vec2 vUv; uniform sampler2D t; uniform vec2 px; uniform float first;
      vec3 s(vec2 o) { vec3 c = texture2D(t, vUv + o * px).rgb; return min(c, vec3(24.0)); }
      void main() {
        vec3 c = s(vec2(0.0)) * 0.25 + (s(vec2(-1.0)) + s(vec2(1.0)) + s(vec2(1.0, -1.0)) + s(vec2(-1.0, 1.0))) * 0.125
          + (s(vec2(-2.0, 0.0)) + s(vec2(2.0, 0.0)) + s(vec2(0.0, -2.0)) + s(vec2(0.0, 2.0))) * 0.0625;
        if (first > 0.5) { float l = max(c.r, max(c.g, c.b)); c *= smoothstep(0.75, 2.1, l); }
        gl_FragColor = vec4(c, 1.0);
      }`, { t: tex(), px: { value: new Vector2() }, first: { value: 0 } });
    this.up = new Pass(`varying vec2 vUv; uniform sampler2D t, b; uniform vec2 px;
      void main() {
        vec3 c = vec3(0.0);
        for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) c += texture2D(t, vUv + vec2(i, j) * px).rgb * (i == 0 ? 2.0 : 1.0) * (j == 0 ? 2.0 : 1.0);
        gl_FragColor = vec4(c / 16.0 * 0.86 + texture2D(b, vUv).rgb, 1.0);
      }`, { t: tex(), b: tex(), px: { value: new Vector2() } });
    this.mask = new Pass(`varying vec2 vUv; uniform sampler2D t, d; void main() {
        float sky =
        #ifdef USE_REVERSED_DEPTH_BUFFER
          step(texture2D(d, vUv).r, 0.000001)
        #else
          step(0.99999, texture2D(d, vUv).r)
        #endif
        ;
        vec3 c = min(texture2D(t, vUv).rgb, vec3(3.0));
        gl_FragColor = vec4(c * sky, 1.0); }`, { t: tex(), d: tex() });
    this.rays = new Pass(`varying vec2 vUv; uniform sampler2D t; uniform vec2 sun; uniform float len;
      void main() {
        vec2 st = (sun - vUv) * len; vec3 c = vec3(0.0); float w = 1.0, sum = 0.0; vec2 p = vUv;
        for (int i = 0; i < 8; i++) { c += texture2D(t, clamp(p, 0.001, 0.999)).rgb * w; sum += w; w *= 0.93; p += st; }
        gl_FragColor = vec4(c / sum, 1.0); }`, { t: tex(), sun: { value: new Vector2() }, len: { value: 0.1 } });
    this.ao = new Pass(`varying vec2 vUv; uniform sampler2D d; uniform vec2 px; uniform vec3 cam; // near, far, tan(fov/2)
      uniform float aspect;
      float lin(vec2 uv) { float z = texture2D(d, uv).r * 2.0 - 1.0;
        #ifdef USE_REVERSED_DEPTH_BUFFER
          z = -z;
        #endif
        return 2.0 * cam.x * cam.y / (cam.y + cam.x - z * (cam.y - cam.x)); }
      vec3 vp(vec2 uv) { float z = lin(uv); vec2 n = (uv * 2.0 - 1.0) * vec2(aspect, 1.0) * cam.z; return vec3(n * z, -z); }
      void main() {
        vec3 p = vp(vUv);
        if (-p.z > 140.0) { gl_FragColor = vec4(1.0, 140.0, 0.0, 1.0); return; }
        vec3 r = vp(vUv + vec2(px.x, 0.0)) - p, l = p - vp(vUv - vec2(px.x, 0.0));
        vec3 t = vp(vUv + vec2(0.0, px.y)) - p, b = p - vp(vUv - vec2(0.0, px.y));
        vec3 n = normalize(cross(abs(r.z) < abs(l.z) ? r : l, abs(t.z) < abs(b.z) ? t : b));
        float a0 = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2831;
        float occ = 0.0;
        for (int i = 0; i < 12; i++) {
          float k = (float(i) + 0.5) / 12.0, a = a0 + float(i) * 2.39996;
          float rad = mix(0.12, 1.5, k * k);
          vec2 o = vec2(cos(a) / aspect, sin(a)) * rad / (cam.z * -p.z) * 0.5;
          vec3 v = vp(vUv + o) - p; float len = length(v);
          occ += max(dot(n, v / max(len, 0.001)) - 0.12, 0.0) * smoothstep(2.2, 0.2, len);
        }
        gl_FragColor = vec4(clamp(1.0 - occ / 12.0 * 2.1, 0.0, 1.0), -p.z, 0.0, 1.0);
      }`, { d: tex(), px: { value: new Vector2() }, cam: { value: new Vector3() }, aspect: { value: 1 } });
    this.aoBlur = new Pass(`varying vec2 vUv; uniform sampler2D t; uniform vec2 px; void main() {
        vec2 c = texture2D(t, vUv).rg; float s = 0.0, w = 0.0;
        for (int i = -2; i <= 2; i++) for (int j = -2; j <= 2; j++) { vec2 q = texture2D(t, vUv + vec2(i, j) * px).rg; float k = exp(-abs(q.g - c.g) * 3.0 / max(c.g * 0.06, 0.05)); s += q.r * k; w += k; }
        gl_FragColor = vec4(s / w, c.g, 0.0, 1.0); }`, { t: tex(), px: { value: new Vector2() } });
    this.final = new Pass(`varying vec2 vUv; uniform sampler2D t, glow, shafts, occ;
      uniform float exposure, bloom, rays, vignette, saturation, fade, cloud, useAo, time; uniform vec3 cloudCol; uniform vec3 shadowTint, lightTint, shaftCol; uniform vec2 res;
      vec3 film(vec3 x) { // Uchimura curve: soft toe, straight middle, gentle shoulder
        const float P = 1.0, a = 1.02, m = 0.24, l = 0.42, c = 1.28;
        float l0 = ((P - m) * l) / a, S0 = m + l0, S1 = m + a * l0, C2 = (a * P) / (P - S1), CP = -C2 / P;
        vec3 w0 = 1.0 - smoothstep(vec3(0.0), vec3(m), x), w2 = step(vec3(m + l0), x), w1 = 1.0 - w0 - w2;
        return m * pow(x / m, vec3(c)) * w0 + (m + a * (x - m)) * w1 + (P - (P - S1) * exp(CP * (x - S0))) * w2;
      }
      void main() {
        vec3 c = texture2D(t, vUv).rgb;
        if (useAo > 0.5) { vec2 o = texture2D(occ, vUv).rg; float k = mix(o.r, 1.0, smoothstep(35.0, 120.0, o.g)); c *= mix(vec3(0.42, 0.40, 0.52), vec3(1.0), k); }
        c += texture2D(glow, vUv).rgb * bloom * 0.34;
        c += texture2D(shafts, vUv).rgb * shaftCol * rays;
        c = film(max(c * exposure, 0.0));
        float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
        c = mix(vec3(lum), c, saturation);
        c = mix(c, c * mix(shadowTint * 2.3, vec3(1.0), 0.45) + shadowTint * 0.028, (1.0 - smoothstep(0.0, 0.42, lum)) * 0.55);
        c = mix(c, c * lightTint * 1.03, smoothstep(0.45, 1.0, lum) * 0.6);
        vec2 q = vUv - 0.5; c *= 1.0 - vignette * smoothstep(0.18, 0.82, dot(q, q) * 2.1);
        c = pow(max(c, 0.0), vec3(1.0 / 2.2));
        float g = fract(52.9829189 * fract(dot(gl_FragCoord.xy + fract(time) * 61.0, vec2(0.06711056, 0.00583715)))) - 0.5;
        c += g * 0.012;
        float puff = cloud * (0.82 + 0.36 * sin(vUv.x * 5.0 + time * 1.3) * sin(vUv.y * 4.0 - time * 0.9) + 0.4 * dot(q, q));
        c = mix(c, cloudCol, clamp(puff * 1.25 * cloud, 0.0, 1.0));
        gl_FragColor = vec4(c * (1.0 - fade), 1.0);
      }`, { cloud: { value: 0 }, cloudCol: { value: new Color() }, t: tex(), glow: tex(), shafts: tex(), occ: tex(), exposure: { value: 1 }, bloom: { value: 1 }, rays: { value: 0 }, vignette: { value: 0 }, saturation: { value: 1 }, fade: { value: 0 }, useAo: { value: 0 }, time: { value: 0 }, shadowTint: { value: new Color() }, lightTint: { value: new Color() }, shaftCol: { value: new Color() }, res: { value: new Vector2() } });
  }

  get target(): WebGLRenderTarget { return this.main; }
  /** Ask for the shaders of every pass this device will use, on the kind of target each one draws to. */
  compile(): Set<Material> {
    const { gl } = this, asked = new Set<Material>(), was = gl.getRenderTarget();
    for (const [pass, to] of [[this.down, this.mips[0]!], [this.up, this.ups[0]!], ...(quality.rays ? [[this.mask, this.rayA], [this.rays, this.rayB]] : []), ...(quality.ao ? [[this.ao, this.aoA], [this.aoBlur, this.aoB]] : []), [this.final, null]] as [Pass, WebGLRenderTarget | null][]) {
      gl.setRenderTarget(to);
      for (const m of pass.compile(gl)) asked.add(m);
    }
    gl.setRenderTarget(was);
    return asked;
  }

  resize(w: number, h: number): void {
    for (const t of [this.main, this.rayA, this.rayB, this.aoA, this.aoB, ...this.mips, ...this.ups]) t?.dispose();
    this.main = new WebGLRenderTarget(w, h, { type: HalfFloatType, samples: quality.samples });
    this.main.depthTexture = new DepthTexture(w, h, this.gl.capabilities.reversedDepthBuffer ? FloatType : UnsignedIntType);
    this.mips = []; this.ups = [];
    for (let i = 0, a = w / 2, b = h / 2; i < 6 && Math.min(a, b) > 8; i++, a /= 2, b /= 2) { this.mips.push(half(a, b)); this.ups.push(half(a, b)); }
    this.rayA = half(w / 4, h / 4); this.rayB = half(w / 4, h / 4);
    this.aoA = half(w / 2, h / 2); this.aoB = half(w / 2, h / 2);
    U.uRes.value.set(w, h);
  }

  render(scene: Scene, camera: PerspectiveCamera, output: WebGLRenderTarget | null = null): void {
    const { gl, grade } = this;
    const u = (p: Pass) => p.mat.uniforms;
    gl.setRenderTarget(this.main);
    gl.clear();
    gl.render(scene, camera as Camera);
    this.also?.(gl, scene, camera);

    let src = this.main;
    this.mips.forEach((m, i) => {
      u(this.down).t!.value = src.texture;
      (u(this.down).px!.value as Vector2).set(1 / src.width, 1 / src.height);
      u(this.down).first!.value = i === 0 ? 1 : 0;
      this.down.run(gl, m);
      src = m;
    });
    let prev = this.mips[this.mips.length - 1]!;
    for (let i = this.mips.length - 2; i >= 0; i--) {
      u(this.up).t!.value = prev.texture;
      u(this.up).b!.value = this.mips[i]!.texture;
      (u(this.up).px!.value as Vector2).set(1 / prev.width, 1 / prev.height);
      this.up.run(gl, this.ups[i]!);
      prev = this.ups[i]!;
    }

    // Shafts only when the sun is in front of the camera.
    const s = U.uSunDir.value.clone().multiplyScalar(500).add(camera.position).project(camera);
    const facing = (camera.reversedDepth ? s.z > 0 : s.z < 1) ? Math.max(0, 1 - Math.max(Math.abs(s.x), Math.abs(s.y)) / 1.7) : 0;
    if (quality.rays && facing > 0) {
      u(this.mask).t!.value = this.main.texture;
      u(this.mask).d!.value = this.main.depthTexture;
      this.mask.run(gl, this.rayA);
      (u(this.rays).sun!.value as Vector2).set(s.x * 0.5 + 0.5, s.y * 0.5 + 0.5);
      for (const [len, a, b] of [[0.11, this.rayA, this.rayB], [0.034, this.rayB, this.rayA], [0.011, this.rayA, this.rayB]] as const) {
        u(this.rays).t!.value = a.texture;
        u(this.rays).len!.value = len;
        this.rays.run(gl, b);
      }
    }
    if (quality.ao) {
      u(this.ao).d!.value = this.main.depthTexture;
      (u(this.ao).px!.value as Vector2).set(1 / this.main.width, 1 / this.main.height);
      (u(this.ao).cam!.value as Vector3).set(camera.near, camera.far, Math.tan((camera.fov * Math.PI) / 360));
      u(this.ao).aspect!.value = camera.aspect;
      this.ao.run(gl, this.aoA);
      u(this.aoBlur).t!.value = this.aoA.texture;
      (u(this.aoBlur).px!.value as Vector2).set(1 / this.aoA.width, 1 / this.aoA.height);
      this.aoBlur.run(gl, this.aoB);
    }
    const f = u(this.final);
    f.t!.value = this.main.texture;
    f.glow!.value = prev.texture;
    f.shafts!.value = this.rayB.texture;
    f.occ!.value = this.aoB.texture;
    f.useAo!.value = quality.ao ? 1 : 0;
    f.rays!.value = quality.rays ? grade.rays * facing * (1 - 0.6 * U.uNight.value) : 0;
    (f.shaftCol!.value as Color).copy(U.uGlowCol.value);
    for (const k of ['exposure', 'bloom', 'vignette', 'saturation', 'fade', 'cloud'] as const) f[k]!.value = grade[k];
    if (grade.cloud > 0) { const c = f.cloudCol!.value as Color; c.copy(U.uSkyMid.value).lerp(U.uSkyLow.value, 0.45).lerp(WHITE, 0.34 * (1 - 0.6 * U.uNight.value)); c.r = Math.pow(c.r, 1 / 2.2); c.g = Math.pow(c.g, 1 / 2.2); c.b = Math.pow(c.b, 1 / 2.2); }
    (f.shadowTint!.value as Color).copy(grade.shadowTint);
    (f.lightTint!.value as Color).copy(grade.lightTint);
    f.time!.value = U.uTime.value;
    this.final.run(gl, output);
  }
}
