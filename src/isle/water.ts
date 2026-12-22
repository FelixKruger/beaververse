// The lake round an island, pools up on it, brooks running off it, and the sea of cloud under floating land.
import { BufferAttribute, BufferGeometry, DoubleSide, Mesh, PlaneGeometry, ShaderMaterial, Vector4 } from 'three';
import type { Object3D, PerspectiveCamera } from 'three';
import type { Stage } from '../engine/stage.ts';
import { quality } from '../engine/quality.ts';
import { GLSL_WORLD, U } from '../engine/uniforms.ts';
import { fallMaterial, makeFall, Mirror, rippleTexture } from '../engine/water.ts';
import { CELLS } from './ground.ts';
import type { IsleUniforms } from './ground.ts';
import { DEEP } from './shape.ts';
import type { Shape } from './shape.ts';
import { DROP_GLSL } from './weather.ts';

const SPLASHES = 12;
const REACH = 1800;

/** One clear sheet: colour by depth, slow swell, foam where it meets land, and rings that run either way. */
function waterMaterial(u: IsleUniforms, extra: Record<string, { value: unknown }>, defines: Record<string, string | number>): ShaderMaterial {
  return new ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { ...U, ...u, ...extra, uRipple: { value: rippleTexture() } }, defines: { LAMPS: quality.lamps, SPLASHES, ...defines },
    vertexShader: `varying vec3 vW; varying vec4 vM; uniform mat4 uMirrorM; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vM = uMirrorM * w; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `varying vec3 vW; varying vec4 vM; ${GLSL_WORLD} ${DROP_GLSL}
      uniform sampler2D uLandMap, uRipple, uMirror; uniform float uLandHalf; uniform vec3 uShallow, uDeepCol, uTone[4]; uniform vec4 uSplash[SPLASHES], uRings;
      void main() {
        vec2 p = vW.xz; float depth = 5.0;
        if (max(abs(p.x), abs(p.y)) < uLandHalf - 1.0) depth = vW.y - texture2D(uLandMap, ((p + uLandHalf) / (2.0 * uLandHalf) * ${CELLS.toFixed(1)} + 0.5) / ${(CELLS + 1).toFixed(1)}).x;
        #ifdef POOL
          if (depth < 0.02) discard;
        #endif
        if (depth < -0.05) discard;
        vec3 toCam = cameraPosition - vW; float dist = length(toCam); toCam /= dist;
        vec2 run = uWind.xy * uTime; float calm = 1.0 / (1.0 + dist * 0.018), chop = 0.45 + 0.55 * uWind.z;
        vec4 a = texture2D(uRipple, p * 0.115 - run * 0.020), b = texture2D(uRipple, vec2(-p.y, p.x) * 0.083 + run.yx * 0.013), f = texture2D(uRipple, p * 0.36 - run * 0.045);
        vec2 slope = ((a.xy + b.xy) - 1.0) * 0.17 * chop + (f.xy - 0.5) * 0.12 * chop; float lift = 0.0, spark = 0.0;
        for (int i = 0; i < SPLASHES; i++) {
          vec4 g = uSplash[i]; float age = uTime - g.z; if (age > 3.0 || age < 0.0) continue;
          vec2 d = p - g.xy; float l = length(d), k = (l - age * 1.9) * 5.5, e = exp(-k * k * 0.35) * g.w * (1.0 - age / 3.0) / (1.0 + l * 0.35);
          slope += d / max(l, 0.05) * sin(k * 2.2) * e * 0.9; lift += e;
        }
        // Rain. The same clock moves the drops, so a ring closes to nothing exactly where a drop is about to leave.
        if (uDrops.z > 0.001 && uRings.x > 0.01 && dist < 85.0) {
          float far = 1.0 - smoothstep(30.0, 85.0, dist); vec2 corner = floor(p / uDrops.x - 0.5);
          for (int j = 0; j < 2; j++) for (int i = 0; i < 2; i++) {
            vec4 d = dropOf(corner + vec2(float(i), float(j))); if (d.w > uDrops.z || d.z > uDrops.w) continue;
            float q = d.z / uDrops.w, size = uDrops.x * 0.72, r = (1.0 - q) * size; vec2 o = p - d.xy; float l = length(o);
            float k1 = (l - r) * 15.0 / uDrops.x, k2 = (l - r - size * 0.24) * 15.0 / uDrops.x, seen = smoothstep(0.0, 0.25, q) * far * uRings.x;
            float e = (exp(-k1 * k1) + 0.5 * exp(-k2 * k2)) * seen * (0.55 + 0.75 * q), well = uRings.z * smoothstep(0.72, 1.0, q) * exp(-l * l * 26.0 / (uDrops.x * uDrops.x * 0.4)) * far;
            slope += o / max(l, 0.03) * (sin(k1 * 2.4) * e * 0.55 - well * 0.9); spark += e * 0.55 + well * 1.6;
          }
        }
        slope *= calm;
        vec3 n = normalize(vec3(slope.x, 1.0, slope.y)); float fres = 0.035 + 0.965 * pow(1.0 - max(dot(n, toCam), 0.0), 4.2);
        vec3 R = reflect(-toCam, n); R.y = abs(R.y);
        #ifdef MIRROR
          vec3 refl = texture2D(uMirror, clamp(vM.xy / vM.w + slope * vec2(0.16, 0.22), 0.002, 0.998)).rgb;
        #else
          vec3 refl = skyColor(R); refl = mix(refl, uTone[0] * (uSkyMid * 0.30 + uSunCol * 0.03), smoothstep(0.26, 0.04, R.y + (texture2D(uDetail, R.xz * 0.9).r - 0.5) * 0.2) * 0.5 * smoothstep(160.0, 40.0, length(p)));
        #endif
        vec3 light = uSunCol * 0.20 + uSkyMid * 0.42;
        vec3 body = mix(uShallow, uDeepCol, 1.0 - exp(-max(depth, 0.0) * 0.62)) * light;
        body += uShallow * uSunCol * 0.09 * smoothstep(0.55, 0.95, a.z) * exp(-depth * 0.4);
        // After dark the shallows keep a little light of their own.
        body += uShallow * uNight * (0.030 + 0.07 * exp(-depth * 1.1) * smoothstep(0.45, 0.8, b.z));
        float clear = 1.0 - exp(-max(depth, 0.0) * 1.35); vec3 c = mix(body, refl, clamp(fres, 0.0, 1.0));
        float alpha = clamp(max(clear * 0.95, fres), 0.0, 1.0) * smoothstep(-0.03, 0.05, depth);
        vec3 H = normalize(uSunDir + toCam); c += uSunCol * (pow(max(dot(n, H), 0.0), 420.0) * 1.7 + pow(max(dot(n, H), 0.0), 60.0) * 0.05);
        for (int i = 0; i < LAMPS; i++) {
          vec3 L = uLamp[i].xyz - vW; float far = length(L), reach = uLamp[i].w * 4.0; if (far > reach) continue;
          float m = max(dot(normalize(R * vec3(1.0, 0.30, 1.0)), normalize(L * vec3(1.0, 0.30, 1.0))), 0.0);
          c += uLampCol[i] * uLampPower * (pow(m, 260.0) * 0.85 + pow(m, 26.0) * 0.035) * (1.0 - far / reach);
        }
        c += body * lampLight(vW, vec3(0.0, 1.0, 0.0)) * 1.4;
        float lace = mix(texture2D(uRipple, p * 0.21 - run * 0.02).a, texture2D(uRipple, p * 0.27 + 0.33 + run * 0.016).a, 0.5);
        float bank = smoothstep(0.34, 0.02, depth + (lace - 0.4) * 0.22 + sin(uTime * 0.8 + p.x * 0.7 + p.y * 0.5) * 0.04);
        #ifdef POOL
          bank *= 0.30;
        #endif
        float foam = max(bank * smoothstep(0.18, 0.55, lace + 0.12), smoothstep(0.12, 0.6, lift) * lace * 0.9);
        vec3 fc = uSunCol * 0.24 + uSkyMid * 0.50 + lampLight(vW, vec3(0.0, 1.0, 0.0)) * 0.5;
        c = mix(c, fc, clamp(foam, 0.0, 0.92)); alpha = max(alpha, foam * 0.9);
        c += (fc * 0.42 + uShallow * uNight * 0.30 + vec3(1.0, 0.82, 0.50) * uRings.y * 1.3) * spark; alpha = max(alpha, min(0.9, spark * 0.8));
        c += uShallow * lift * uNight * 0.7;
        gl_FragColor = vec4(air(c, vW, cameraPosition), alpha);
      }`,
  });
}

/** The top of a sea of cloud: soft hills that roll, with light caught along their crests. */
function cloudSea(u: IsleUniforms): Mesh {
  const rings = quality.land < 130 ? 26 : 46, seg = quality.land < 130 ? 56 : 96, P: number[] = [0, 0, 0], I: number[] = [];
  for (let i = 1; i <= rings; i++) for (let j = 0; j < seg; j++) { const r = 2 + 260 * Math.pow(i / rings, 2.1) + (i === rings ? 1100 : 0), a = ((j + (i % 2) * 0.5) / seg) * Math.PI * 2; P.push(Math.cos(a) * r, 0, Math.sin(a) * r); }
  for (let j = 0; j < seg; j++) { I.push(0, 1 + ((j + 1) % seg), 1 + j); for (let i = 1; i < rings; i++) { const a = 1 + (i - 1) * seg + j, b = 1 + (i - 1) * seg + ((j + 1) % seg), c = a + seg, d = b + seg; if (i % 2) I.push(a, b, c, b, d, c); else I.push(a, b, d, a, d, c); } }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(P), 3)); g.setIndex(I);
  const m = new Mesh(g, new ShaderMaterial({
    side: DoubleSide, uniforms: { ...U, ...u }, defines: { LAMPS: quality.lamps },
    vertexShader: `${GLSL_WORLD} varying vec3 vW; float swell(vec2 p) { return (texture2D(uDetail, p * 0.0062 + uTime * 0.0006).r - 0.5) * 9.0 + (texture2D(uDetail, p * 0.019 - uTime * 0.0009).r - 0.5) * 3.2; }
      varying vec3 vN; void main() { vec4 w = modelMatrix * vec4(position, 1.0); w.xz += floor(cameraPosition.xz / 4.0) * 4.0; float far = smoothstep(700.0, 240.0, length(position.xz)) * mix(0.22, 1.0, smoothstep(14.0, 62.0, length(w.xz))); w.y += swell(w.xz) * far; vN = normalize(vec3(swell(w.xz - vec2(3.0, 0.0)) - swell(w.xz + vec2(3.0, 0.0)), 6.0, swell(w.xz - vec2(0.0, 3.0)) - swell(w.xz + vec2(0.0, 3.0)))); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `${GLSL_WORLD} varying vec3 vW, vN; uniform vec3 uShallow;
      void main() { vec4 a = texture2D(uDetail, vW.xz * 0.027 + uTime * 0.0016), b = texture2D(uDetail, vW.xz * 0.091 - uTime * 0.0022); vec2 s = (texture2D(uDetailN, vW.xz * 0.019 + uTime * 0.0016).xy - 0.5) * 0.75 + (texture2D(uDetailN, vW.xz * 0.05 - uTime * 0.0022).xy - 0.5) * 0.28;
        vec3 n = normalize(vN - vec3(s.x, 0.0, s.y)), v = normalize(cameraPosition - vW); float lit = smoothstep(-0.10, 0.85, dot(n, uSunDir) + (a.r - 0.5) * 0.5), crest = smoothstep(0.30, 0.72, a.r * 0.8 + b.r * 0.2);
        vec3 shade = mix(uFogCol * 0.45, uSkyMid * 0.46 + uSkyTop * 0.22, n.y * 0.5 + 0.5) * mix(vec3(1.0), uShallow * 1.6, 0.30), c = shade * (0.78 + 0.34 * crest) + (uSunCol * 0.24 + uGlowCol * 0.14) * lit * (0.62 + 0.5 * crest);
        c += uSkyLow * pow(1.0 - max(dot(n, v), 0.0), 3.0) * 0.30; c += c * lampLight(vW, n) * 1.2; gl_FragColor = vec4(air(c, vW, cameraPosition), 1.0); }`,
  }));
  m.frustumCulled = false; m.name = 'cloud sea';
  return m;
}

/** The floor of the lake, far down. Without it the picture takes open water for sky. */
function lakeBed(u: IsleUniforms): Mesh {
  const m = new Mesh(new PlaneGeometry(REACH, REACH).rotateX(-Math.PI / 2), new ShaderMaterial({ uniforms: { uDeepCol: u.uDeepCol, uSkyMid: U.uSkyMid }, vertexShader: 'void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'uniform vec3 uDeepCol, uSkyMid; void main() { gl_FragColor = vec4(uDeepCol * uSkyMid * 0.4, 1.0); }' }));
  m.position.y = DEEP - 0.1; m.name = 'lake bed';
  return m;
}

let thin: ShaderMaterial | null = null;
/** Falling water that turns to mist before it lands. */
function mistFall(): ShaderMaterial {
  if (thin) return thin;
  thin = fallMaterial().clone();
  thin.uniforms = fallMaterial().uniforms;
  thin.fragmentShader = thin.fragmentShader.replace('gl_FragColor = vec4(', 'alpha *= smoothstep(1.0, 0.42, vUv2.y + (strand - 0.5) * 0.55); gl_FragColor = vec4(');
  return thin;
}

/** All the water of one island. */
export class IsleWater {
  readonly lake: Mesh;
  readonly bed: Mesh | null;
  /** Pools and falls that belong to the land and are replaced with it. */
  high: Object3D[] = [];
  readonly cloudy: boolean;
  private readonly glass: Mirror | null;
  private readonly splashes = Array.from({ length: SPLASHES }, () => new Vector4(0, 0, -99, 0));
  private next = 0;
  private readonly extra;
  private readonly u: IsleUniforms;

  constructor(u: IsleUniforms, drops: Vector4, rings: Vector4, cloudy: boolean) {
    this.u = u; this.cloudy = cloudy;
    this.glass = quality.mirror && !cloudy ? new Mirror(0) : null;
    const blank = new Mirror(0);
    this.extra = { uSplash: { value: this.splashes }, uDrops: { value: drops }, uRings: { value: rings }, uMirror: { value: (this.glass ?? blank).target.texture }, uMirrorM: { value: (this.glass ?? blank).matrix } };
    this.bed = cloudy ? null : lakeBed(u);
    this.lake = cloudy ? cloudSea(u) : new Mesh(new PlaneGeometry(REACH, REACH).rotateX(-Math.PI / 2), waterMaterial(u, this.extra, this.glass ? { MIRROR: '' } : {}));
    this.lake.renderOrder = cloudy ? 0 : 5; this.lake.name = cloudy ? 'cloud sea' : 'lake'; this.lake.frustumCulled = false;
  }

  /** Lay pools where the land holds them, and hang its falls. */
  dress(shape: Shape): Object3D[] {
    const { half } = shape, n = Math.round(Math.min(260, half * 2 / (quality.land < 130 ? 0.8 : 0.42))), step = (half * 2) / n, P: number[] = [], I: number[] = [], Y = new Float32Array((n + 1) * (n + 1)).fill(NaN);
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { const y = shape.pool(-half + i * step, -half + j * step); if (y !== null) Y[j * (n + 1) + i] = y; }
    // Any square touching a pool gets water, so the sheet slides in under its banks.
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const o = j * (n + 1) + i, c = [Y[o]!, Y[o + 1]!, Y[o + n + 1]!, Y[o + n + 2]!].filter((y) => !Number.isNaN(y));
      if (!c.length || Math.max(...c) - Math.min(...c) > 0.05) continue;
      const x = -half + i * step, z = -half + j * step, b = P.length / 3, y = c[0]!;
      P.push(x, y, z, x + step, y, z, x, y, z + step, x + step, y, z + step); I.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
    }
    const out: Object3D[] = [];
    if (P.length) {
      const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(P), 3)); g.setIndex(new BufferAttribute(new Uint32Array(I), 1));
      const m = new Mesh(g, waterMaterial(this.u, this.extra, { POOL: '' })); m.renderOrder = 5; m.name = 'pools'; out.push(m);
    }
    for (const f of shape.falls) { const m = makeFall(f.path, f.width, f.across); if (shape.chunks.length) m.material = mistFall(); out.push(m); }
    return (this.high = out);
  }

  setLevel(y: number): void { this.u.uWaterY.value = y; this.lake.position.y = y - (this.cloudy ? 0.8 : 0); if (this.glass) Object.assign(this.glass, { level: y }); }
  splash(x: number, z: number, strength: number): void { this.splashes[this.next]!.set(x, z, U.uTime.value, strength); this.next = (this.next + 1) % SPLASHES; }
  drawMirror(stage: Stage, hide: Object3D[]): void { this.glass?.draw(stage.gl, stage.scene, stage.camera as PerspectiveCamera, [this.lake, ...hide]); }
  dispose(): void { this.lake.geometry.dispose(); this.bed?.removeFromParent(); this.bed?.geometry.dispose(); this.glass?.target.dispose(); }
}
