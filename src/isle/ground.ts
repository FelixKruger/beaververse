// The ground of an island, and the grass on it. Its own colours and its own height map, so the town's land is never touched.
import { BufferAttribute, BufferGeometry, Color, DataTexture, DataUtils, HalfFloatType, LinearFilter, Mesh, MeshLambertMaterial, RGBAFormat, Vector4 } from 'three';
import type { IUniform, Object3D } from 'three';
import { makeGrass } from '../engine/land.ts';
import { clamp, fbm, lerp, noise3, smoothstep as ease } from '../engine/noise.ts';
import { quality } from '../engine/quality.ts';
import { GLSL_WORLD, U } from '../engine/uniforms.ts';
import { DEEP, pathDistance } from './shape.ts';
import type { Shape } from './shape.ts';
import type { Tones } from './tones.ts';

/** Cells across the baked map. */
export const CELLS = 256;
const N = CELLS + 1;
/** Deeper than this the water hides the bed. */
const SEEN = -2.9;

/** Numbers every shader on one island shares. */
export function isleUniforms() {
  const c = () => ({ value: new Color() });
  return {
    uLandMap: { value: null as DataTexture | null }, uCoverMap: { value: null as DataTexture | null }, uMudMap: { value: null as DataTexture | null }, uLandHalf: { value: 1 }, uWaterY: { value: 0 },
    uPrints: { value: Array.from({ length: 8 }, () => new Vector4(0, 0, -1000, 0)) },
    uPress: { value: new Vector4() },
    uTone: { value: [new Color(), new Color(), new Color(), new Color()] },
    uShore: c(), uEarth: c(), uEarthDark: c(), uRock: c(), uRockDark: c(), uBed: c(), uShallow: c(), uDeepCol: c(), uSnow: { value: 0 },
  };
}
export type IsleUniforms = ReturnType<typeof isleUniforms>;

export function setTones(u: IsleUniforms, a: Tones, b: Tones = a, k = 0): void {
  u.uTone.value.forEach((c, i) => c.copy(a.grass[i]!).lerp(b.grass[i]!, k));
  for (const [slot, key] of [['uShore', 'shore'], ['uEarth', 'earth'], ['uEarthDark', 'earthDark'], ['uRock', 'rock'], ['uRockDark', 'rockDark'], ['uBed', 'bed'], ['uShallow', 'shallow'], ['uDeepCol', 'deep']] as const) u[slot].value.copy(a[key]).lerp(b[key], k);
}

/** Heights baked once on a grid, then read back smoothly. */
export class Field {
  readonly half: number;
  readonly H = new Float32Array(N * N);
  constructor(shape: Shape) {
    const h = (this.half = shape.half), step = (h * 2) / CELLS;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) this.H[j * N + i] = shape.height(-h + i * step, -h + j * step);
  }
  at(x: number, z: number, H: Float32Array = this.H): number {
    const { half } = this, step = (half * 2) / CELLS;
    if (Math.abs(x) >= half || Math.abs(z) >= half) return DEEP;
    const u = Math.min(CELLS - 0.001, (x + half) / step), v = Math.min(CELLS - 0.001, (z + half) / step), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, o = j * N + i;
    return (H[o]! * (1 - a) + H[o + 1]! * a) * (1 - b) + (H[o + N]! * (1 - a) + H[o + N + 1]! * a) * b;
  }
}

const GROUND_GLSL = /* glsl */ `
uniform vec4 uPrints[8];
uniform sampler2D uLandMap, uCoverMap, uMudMap; uniform float uLandHalf, uWaterY, uSnow;
uniform vec3 uTone[4]; uniform vec3 uShore, uEarth, uEarthDark, uRock, uRockDark, uBed;
vec2 landUv(vec2 xz) { return ((xz + uLandHalf) / (2.0 * uLandHalf) * ${CELLS.toFixed(1)} + 0.5) / ${N.toFixed(1)}; }`;
const TONE_GLSL = /* glsl */ `vec3 grassTone(vec2 xz) {
  float a = texture2D(uDetail, xz * 0.0113).r, b = texture2D(uDetail, xz * 0.037 + 0.3).r;
  vec3 c = mix(uTone[0], uTone[1], smoothstep(0.34, 0.56, a * 0.6 + b * 0.4));
  c = mix(c, uTone[2], smoothstep(0.50, 0.70, b) * 0.8);
  c = mix(c, uTone[3], smoothstep(0.56, 0.74, texture2D(uDetail, xz * 0.021 + 0.71).r) * 0.55);
  return mix(c, vec3(0.80, 0.88, 1.0), uSnow * smoothstep(0.62, 0.38, b * 0.5 + a * 0.5 - uSnow * 0.18));
}`;

function groundMaterial(u: IsleUniforms): MeshLambertMaterial {
  const m = new MeshLambertMaterial();
  m.defines = { ...(m.defines ?? {}), LAMPS: quality.lamps };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWPos, vWN; uniform vec4 uPress;').replace('#include <project_vertex>', 'transformed.y -= uPress.w*(1.0-smoothstep(0.0,uPress.z+0.001,distance(transformed.xz,uPress.xy))); vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz; vWN = normal;\n#include <project_vertex>');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${GLSL_WORLD}\n${GROUND_GLSL}\n${TONE_GLSL}\nvarying vec3 vWPos, vWN; vec3 gN; float gloss; vec3 sunSeen = vec3(0.0);
        vec3 groundColor() {
          vec2 p = vWPos.xz;
          vec3 mud = texture2D(uMudMap, ((p+uLandHalf)/(2.0*uLandHalf)*96.0+0.5)/97.0).rgb;
          p += (texture2D(uDetailN,p*0.19+vec2(0.04,-0.023)*uTime).rg-0.5)*0.19*mud.b;
          vec4 cv = texture2D(uCoverMap, landUv(p));
          float dist = length(cameraPosition - vWPos), near = 1.0 - smoothstep(8.0, 60.0, dist), up = vWPos.y - uWaterY;
          vec4 big = texture2D(uDetail, p * 0.031), fine = texture2D(uDetail, p * 0.21), grit = texture2D(uDetail, p * 0.83);
          float rag = (fine.r - 0.5) * 0.75 + (grit.a - 0.5) * 0.35;
          vec3 tone = grassTone(p);
          vec3 c = tone * (0.78 + 0.34 * fine.r) * mix(1.0, 0.74, cv.r * (1.0 - smoothstep(14.0, 40.0, dist)));
          vec3 earth = mix(uEarthDark, uEarth, smoothstep(0.26, 0.66, fine.r * 0.55 + big.r * 0.45));
          float pebble = smoothstep(0.10, 0.34, grit.b) * step(0.56, texture2D(uDetail, p * 0.37 + 0.2).r);
          earth *= 0.88 + 0.20 * grit.a + 0.22 * pebble;
          float path = smoothstep(0.34, 0.56, cv.g + rag * 0.55);
          c = mix(c, mix(tone * 0.7, earth, smoothstep(0.0, 0.7, path)), path);
          float shore = max(smoothstep(0.30, 0.62, cv.a + rag * 0.5), smoothstep(0.85, 0.25, up + rag * 0.9));
          vec3 sand = uShore * (0.70 + 0.22 * grit.a + 0.30 * fine.r + 0.10 * pebble);
          c = mix(c, sand, shore);
          c = mix(c, uBed * (0.55 + 0.30 * fine.r), smoothstep(0.66, 0.78, cv.a));
          vec2 tilt = (texture2D(uDetailN, p * 0.21).xy - 0.5) * 0.9 + (texture2D(uDetailN, p * 0.83).xy - 0.5) * 0.55 * max(path, shore);
          // Cliffs: leaning strata, dark cracks, and grass creeping over the lip.
          vec3 n0 = normalize(vWN); float steep = smoothstep(0.71, 0.61, n0.y + (fine.r - 0.5) * 0.34 + (grit.r - 0.5) * 0.16);
          // Seen from the side a wall is read off whichever upright plane it faces most, so nothing smears round a bend.
          float turn = smoothstep(0.30, 0.70, n0.z * n0.z / max(0.001, n0.x * n0.x + n0.z * n0.z)); vec2 px = vec2(vWPos.z, vWPos.y), pz = vec2(vWPos.x, vWPos.y), wob = (big.rg - 0.5) * 0.5;
          #define WALL(s, o) mix(texture2D(uDetail, px * (s) + (o)), texture2D(uDetail, pz * (s) + (o)), turn)
          #define WALLN(s, o) mix(texture2D(uDetailN, px * (s) + (o)), texture2D(uDetailN, pz * (s) + (o)), turn)
          vec4 beds = WALL(vec2(0.045, 0.17), wob * 0.35), slabs = WALL(vec2(0.10, 0.052), wob * 0.4), skin = WALL(vec2(0.36), vec2(0.0));
          float crack = smoothstep(0.10, 0.01, slabs.b) * smoothstep(0.44, 0.58, skin.r * 0.5 + big.b * 0.3 + 0.2), face = beds.g * 0.36 + slabs.r * 0.28 + skin.r * 0.36;
          vec3 rock = mix(uRockDark, uRock, smoothstep(0.34, 0.60, face)) * (0.86 + 0.28 * skin.a);
          rock *= mix(vec3(0.90, 0.94, 1.08), vec3(1.10, 1.03, 0.92), smoothstep(0.4, 0.6, big.g + 0.2 * beds.r)) * (1.0 - 0.45 * crack);
          rock = mix(rock, tone * 0.62, smoothstep(0.50, 0.74, n0.y * 0.7 + skin.r * 0.55) * 0.9 * step(0.0, n0.y));
          rock = mix(rock, rock * vec3(0.62, 0.64, 0.86), smoothstep(0.1, -0.9, n0.y));
          c = mix(c, rock, steep);
          tilt = mix(tilt, vec2(0.0), steep);
          float white = uSnow * smoothstep(0.35, 0.85, n0.y + (fine.r - 0.5) * 0.5 + uSnow * 0.15) * smoothstep(0.05, 0.4, up);
          c = mix(c, vec3(0.80, 0.88, 1.0) * (0.92 + 0.12 * fine.r), white);
          c = mix(c, c * vec3(0.52, 0.56, 0.56), smoothstep(0.30, 0.0, up - (fine.r - 0.5) * 0.18));
          c = mix(c, uBed * (0.6 + 0.6 * fine.r), smoothstep(0.0, 2.6, -up) * 0.75);
          vec4 dent = WALLN(vec2(0.36), vec2(0.0)), ledge = WALLN(vec2(0.045, 0.17), wob * 0.35); vec3 cut = (mix(vec3(0.0, 0.0, 1.0), vec3(1.0, 0.0, 0.0), turn) * (dent.x - 0.5) * 0.9 + vec3(0.0, (dent.y - 0.5) * 0.9 + (ledge.w - 0.5) * 0.55, 0.0)) * steep;
          gN = normalize(n0 - vec3(tilt.x, 0.0, tilt.y) * near - cut * (0.35 + 0.65 * near));
          float soil=smoothstep(0.11,0.68,mud.g+rag*0.42);
          vec3 crumbs=mix(vec3(0.092,0.043,0.022),vec3(0.39,0.185,0.083),smoothstep(0.24,0.76,grit.r+0.26*rag));
          crumbs*=0.36+0.64*grit.a+0.42*grit.g+0.53*pebble;
          if(mud.g>0.12) for(int i=0;i<8;i++){
            vec4 print=uPrints[i]; float age=uTime-print.z; if(age>32.0)continue;
            vec2 a=p-print.xy;
            a.x+=a.y*0.26*print.w;
            a.x=abs(a.x);
            float pad=length(a*vec2(0.85,1.3))-0.105;
            float toes=min(length(a-vec2(0.047,0.135)),length(a-vec2(0.127,0.082)))-0.041;
            crumbs*=1.0-0.63*(1.0-smoothstep(0.0,0.022,min(pad,toes)))*(1.0-age/32.0);
          }
          c=mix(c,crumbs,soil);
          vec3 gravel=mix(vec3(0.072,0.049,0.038),vec3(0.37,0.31,0.23),smoothstep(0.18,0.68,grit.b+0.48*(grit.r-0.5)))*(0.32+fine.r+0.44*grit.a);
          c=mix(c,gravel,mud.b);
          gloss=max(mud.r,mud.g*0.54);
          return c * (1.0 - 0.39 * gloss);
        }`)
      .replace('#include <lights_lambert_pars_fragment>', `
        varying vec3 vViewPosition; struct LambertMaterial { vec3 diffuseColor; float specularStrength; };
        void RE_Direct_G(const in IncidentLight l, const in vec3 gp, const in vec3 gn, const in vec3 gv, const in vec3 cc, const in LambertMaterial m, inout ReflectedLight r) {
          vec2 g = vWPos.xz - uSunDir.xz / max(uSunDir.y, 0.25) * vWPos.y;
          float gobo = texture2D(uDetail, g * 0.021 + uTime * 0.0016).r * 0.65 + texture2D(uDetail, g * 0.083 - uTime * 0.0034).r * 0.35;
          r.directDiffuse += paintRamp(dot(gn, l.direction)) * mix(0.46, 1.0, smoothstep(0.34, 0.60, gobo)) * l.color * BRDF_Lambert(m.diffuseColor);
        }
        void RE_Indirect_G(const in vec3 i, const in vec3 gp, const in vec3 gn, const in vec3 gv, const in vec3 cc, const in LambertMaterial m, inout ReflectedLight r) { r.indirectDiffuse += i * BRDF_Lambert(m.diffuseColor); }
        #define RE_Direct RE_Direct_G
        #define RE_IndirectDiffuse RE_Indirect_G`)
      .replace('#include <color_fragment>', 'diffuseColor.rgb = groundColor();')
      .replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(gN, 0.0)).xyz);')
      .replace('vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;', `
        vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + diffuseColor.rgb * lampLight(vWPos + vec3(0.0, 0.15, 0.0), gN);
        outgoingLight += uRimCol * diffuseColor.rgb * pow(1.0 - max(dot(gN, normalize(cameraPosition - vWPos)), 0.0), 3.0) * 0.35;
        vec3 eye=normalize(cameraPosition-vWPos);
        outgoingLight += gloss*gloss*(0.22*skyColor(reflect(-eye,gN))*pow(1.0-clamp(dot(gN,eye),0.0,1.0),2.0)+0.58*uSunCol*pow(max(dot(gN,normalize(eye+uSunDir)),0.0),54.0));
        if (vWPos.y < uWaterY) { // sunlight broken by ripples, dancing on the bed
          vec2 q = vWPos.xz * 0.16; float k = min(texture2D(uDetail, q + uTime * 0.013).b, texture2D(uDetail, q * 1.31 - uTime * 0.011).b);
          outgoingLight += diffuseColor.rgb * uSunCol * pow(smoothstep(0.24, 0.0, k), 2.0) * 0.24 * smoothstep(-2.6, -0.3, vWPos.y - uWaterY); }`)
      .replace('#include <fog_fragment>', 'gl_FragColor.rgb = air(gl_FragColor.rgb, vWPos, cameraPosition);');
  };
  m.customProgramCacheKey = () => 'isle-ground';
  return m;
}

const texture = (data: Uint16Array<ArrayBuffer> | Uint8Array<ArrayBuffer>): DataTexture => {
  const t = data instanceof Uint16Array ? new DataTexture(data, N, N, RGBAFormat, HalfFloatType) : new DataTexture(data, N, N, RGBAFormat);
  t.magFilter = t.minFilter = LinearFilter; t.needsUpdate = true;
  return t;
};

/** Ground you can see: mesh, height map and what grows where. */
export class IsleGround {
  readonly mesh: Mesh;
  readonly field: Field;
  private readonly generated: Float32Array;
  private readonly offsets: Float32Array;
  private readonly from: Field | null;
  private readonly u: IsleUniforms;
  private readonly map = new Uint16Array(N * N * 4);
  private readonly maps: DataTexture;
  private readonly cover: DataTexture;
  /** Heights of the mesh before and after a change. */
  private readonly rise: { from: Float32Array; to: Float32Array } | null = null;

  constructor(shape: Shape, u: IsleUniforms, from: Field | null) {
    this.field = new Field(shape); this.from = from; this.u = u;
    this.generated = this.field.H.slice();
    this.maps = texture(this.map);
    this.cover = texture(this.bakeCover(shape));
    this.mesh = new Mesh(shape.chunks.length ? floating(shape) : this.sheet(), groundMaterial(u));
    const vertices = this.mesh.geometry.getAttribute('position');
    this.offsets = Float32Array.from({ length: vertices.count }, (_, i) => vertices.getY(i) - this.field.at(vertices.getX(i), vertices.getZ(i)));
    this.mesh.receiveShadow = true; this.mesh.castShadow = true; this.mesh.name = 'isle ground';
    if (from && !shape.chunks.length) {
      const P = this.mesh.geometry.getAttribute('position') as BufferAttribute, to = Float32Array.from({ length: P.count }, (_, i) => P.getY(i));
      this.rise = { from: Float32Array.from({ length: P.count }, (_, i) => from.at(P.getX(i), P.getZ(i))), to };
    }
    this.morph(from ? 0 : 1);
    u.uLandMap.value = this.maps; u.uCoverMap.value = this.cover; u.uLandHalf.value = shape.half;
  }

  height(x: number, z: number, k = 1): number { return k < 1 && this.from ? lerp(this.from.at(x, z), this.field.at(x, z), k) : this.field.at(x, z); }
  natural(x: number, z: number): number { return this.field.at(x, z, this.generated); }

  sculpt(difference: (x: number, z: number) => number): void {
    const { half, H } = this.field, step = half * 2 / CELLS;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) H[j * N + i] = this.generated[j * N + i]! + difference(-half + i * step, -half + j * step);
    const p = this.mesh.geometry.getAttribute('position') as BufferAttribute;
    for (let i = 0; i < p.count; i++) { const y = this.field.at(p.getX(i), p.getZ(i)) + this.offsets[i]!; p.setY(i, y); if (this.rise) this.rise.to[i] = y; }
    p.needsUpdate = true; this.mesh.geometry.computeVertexNormals(); this.mesh.geometry.computeBoundingSphere(); this.morph(1);
  }

  /** Bring the ground part of the way from what it was to what it is. */
  morph(k: number): void {
    if (this.rise) {
      const P = this.mesh.geometry.getAttribute('position') as BufferAttribute, { from, to } = this.rise;
      for (let i = 0; i < P.count; i++) P.setY(i, lerp(from[i]!, to[i]!, k));
      P.needsUpdate = true;
      this.mesh.geometry.computeVertexNormals();
    }
    const { H, half } = this.field, step = (half * 2) / CELLS, half16 = DataUtils.toHalfFloat, one = half16(1), blend = k < 1 && this.from;
    const Y = blend ? new Float32Array(N * N) : H;
    if (blend) for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) Y[j * N + i] = lerp(this.from!.at(-half + i * step, -half + j * step), H[j * N + i]!, k);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const o = j * N + i, nx = Y[j * N + Math.max(0, i - 1)]! - Y[j * N + Math.min(CELLS, i + 1)]!, nz = Y[Math.max(0, j - 1) * N + i]! - Y[Math.min(CELLS, j + 1) * N + i]!, l = 1 / Math.hypot(nx, step * 2, nz);
      this.map[o * 4] = half16(Y[o]!); this.map[o * 4 + 1] = half16(nx * l); this.map[o * 4 + 2] = half16(nz * l); this.map[o * 4 + 3] = one;
    }
    this.maps.needsUpdate = true;
  }

  private bakeCover(shape: Shape): Uint8Array<ArrayBuffer> {
    const out = new Uint8Array(N * N * 4), { H, half } = this.field, step = (half * 2) / CELLS;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const o = j * N + i, y = H[o]!;
      if (y < -1) continue;
      const x = -half + i * step, z = -half + j * step;
      const slope = Math.hypot(H[j * N + Math.min(CELLS, i + 1)]! - H[j * N + Math.max(0, i - 1)]!, H[Math.min(CELLS, j + 1) * N + i]! - H[Math.max(0, j - 1) * N + i]!) / (2 * step);
      const path = 1 - ease(0.45, 1.6, pathDistance(shape.paths, x, z) + (noise3(x * 0.6, z * 0.6, 2) - 0.5) * 0.7), wet = shape.pool(x, z) !== null ? 1 : 0;
      const lush = 0.42 + 0.75 * fbm(x * 0.055 + 3, z * 0.055, 21, 3), sand = 1 - ease(0.5, 1.3, y + (noise3(x * 0.2, z * 0.2, 4) - 0.5) * 0.8);
      out[o * 4] = 255 * clamp(lush * (1 - path * 1.2) * (1 - sand) * (1 - ease(0.7, 1.3, slope)) * (1 - wet));
      out[o * 4 + 1] = 255 * clamp(path * (1 - ease(1.4, 2.2, slope)));
      out[o * 4 + 3] = 255 * clamp(Math.max(sand * 0.6, wet * 0.8));
    }
    return out;
  }

  /** A grid that leaves out the deep water, where nobody can see the bed. */
  private sheet(): BufferGeometry {
    const { half } = this.field, target = quality.land > 200 ? 36000 : quality.land > 130 ? 24000 : 6400;
    // Squares as small as the budget allows for the land there is to show.
    let shown = 0; for (let o = 0; o < N * N; o += 7) if (this.field.H[o]! > SEEN) shown++;
    const area = ((shown * 7) / (N * N)) * (half * 2) ** 2, m = Math.round((half * 2) / Math.max(0.36, Math.sqrt((area * 2) / target))), w = m + 1, big = (half * 2) / m;
    const y = new Float32Array(w * w), seat = new Int32Array(w * w).fill(-1), P: number[] = [], I: number[] = [];
    for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) { const x = -half + i * big, z = -half + j * big; y[j * w + i] = Math.max(this.field.at(x, z), this.from ? this.from.at(x, z) : DEEP); }
    const use = (i: number, j: number) => { const o = j * w + i; if (seat[o]! < 0) { seat[o] = P.length / 3; P.push(-half + i * big, this.field.at(-half + i * big, -half + j * big), -half + j * big); } return seat[o]!; };
    for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) {
      if (Math.max(y[j * w + i]!, y[j * w + i + 1]!, y[(j + 1) * w + i]!, y[(j + 1) * w + i + 1]!) < SEEN) continue;
      const a = use(i, j), b = use(i + 1, j), c = use(i, j + 1), d = use(i + 1, j + 1);
      // Split each square along the flatter diagonal, so ledges and cliff edges stay clean.
      if (Math.abs(y[j * w + i]! - y[(j + 1) * w + i + 1]!) < Math.abs(y[j * w + i + 1]! - y[(j + 1) * w + i]!)) I.push(a, c, d, a, d, b); else I.push(a, c, b, b, c, d);
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(P), 3));
    g.setIndex(new BufferAttribute(new Uint32Array(I), 1));
    g.computeVertexNormals();
    return g;
  }

  dispose(): void { this.mesh.geometry.dispose(); this.maps.dispose(); this.cover.dispose(); }
}

/** Floating land: a green top, a torn rim and a long root of rock hanging under it. */
function floating(shape: Shape): BufferGeometry {
  const P: number[] = [], I: number[] = [], low = quality.land < 130;
  shape.chunks.forEach((c, n) => {
    const seg = Math.round((low ? 30 : 48) * clamp(c.r / 12, 0.6, 1.5)), tops = Math.round((low ? 8 : 16) * clamp(c.r / 12, 0.6, 1.5)), under = low ? 7 : 12, first = P.length / 3;
    const rims = Array.from({ length: seg }, (_, j) => c.rim((j / seg) * Math.PI * 2) - 0.05);
    const put = (j: number, r: number, y: number) => { const a = (j / seg) * Math.PI * 2; P.push(c.x + Math.cos(a) * r, y, c.z + Math.sin(a) * r); };
    const y0 = (j: number, r: number) => { const a = (j / seg) * Math.PI * 2; return shape.height(c.x + Math.cos(a) * r, c.z + Math.sin(a) * r); };
    for (let i = 0; i <= tops; i++) for (let j = 0; j < seg; j++) { const r = rims[j]! * Math.pow(i / tops, 0.85); put(j, r, y0(j, r)); }
    for (let i = 1; i <= under; i++) for (let j = 0; j < seg; j++) {
      const t = i / under, a = (j / seg) * Math.PI * 2, q = i === under ? 0 : Math.pow(1 - t, 0.72) * (1 + 0.07 * Math.sin(Math.min(1, t * 5) * Math.PI)), r = rims[j]! * q, x = Math.cos(a) * r, z = Math.sin(a) * r;
      const teeth = 0.45 + 1.1 * Math.pow(1 - Math.abs(2 * fbm(x * 0.17 + n * 9, z * 0.17, 3, 3) - 1), 2);
      put(j, r, y0(j, rims[j]!) - 0.35 - c.deep * Math.pow(t, 1.25) * (i === under ? 1 : teeth) * 0.8);
    }
    const rows = tops + under;
    for (let i = 0; i < rows; i++) for (let j = 0; j < seg; j++) { const a = first + i * seg + j, b = first + i * seg + ((j + 1) % seg); I.push(a, b, a + seg, b, b + seg, a + seg); }
  });
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(P), 3));
  g.setIndex(I);
  g.computeVertexNormals();
  return g;
}

/** The planted flower and fern cards have fixed seats, unlike the wrapping meadow. */
export function trimBank(plants: Object3D[], u: IsleUniforms): void {
  for (const mesh of plants) {
    if (!(mesh instanceof Mesh) || !['tufts', 'fronds'].includes(mesh.name)) continue;
    const kept = mesh.material as MeshLambertMaterial, m = Object.assign(kept.clone(), { defines: { ...kept.defines } });
    const base = mesh.name === 'tufts' ? 'aSeat.xz' : 'instanceMatrix[3].xz';
    m.onBeforeCompile = (s, gl) => {
      kept.onBeforeCompile(s, gl);
      Object.assign(s.uniforms, u);
      s.vertexShader = s.vertexShader.replace('void main()', 'uniform sampler2D uMudMap;\nvoid main()').replace('vWPos = transformed;', `
        vec3 bank = texture2D(uMudMap, ((${base} + uLandHalf) / (2.0*uLandHalf)*96.0+0.5)/97.0).rgb;
        if(max(bank.b,bank.g)>0.055) transformed.y -= 8.0;
        vWPos = transformed;`);
    };
    m.customProgramCacheKey = () => 'bank-' + kept.customProgramCacheKey();
    mesh.geometry.addEventListener('dispose', () => m.dispose());
    mesh.material = m;
  }
}

/** The engine's grass, standing on this island and dyed its colours. */
export function isleGrass(u: IsleUniforms): Mesh {
  const low = quality.land < 130, span = low ? 30.5 : 42.5, grass = makeGrass(span, low ? 3200 : quality.land > 200 ? 16500 : 11000, CELLS);
  for (const mesh of [grass, ...grass.children] as Mesh[]) {
    // A copy, because the engine keeps its own by size and two islands may be on show at once.
    const kept = mesh.material as MeshLambertMaterial, m = Object.assign(kept.clone(), { defines: { ...kept.defines } }), key = `isle-${kept.customProgramCacheKey()}`;
    m.onBeforeCompile = (s, gl) => {
      kept.onBeforeCompile(s, gl);
      Object.assign(s.uniforms, u as Record<string, IUniform>);
      s.vertexShader = s.vertexShader.replace(/vec3 grassTone\(vec2 xz\) \{[\s\S]*?\n\}/, `uniform vec3 uTone[4]; uniform float uSnow;\n${TONE_GLSL}`);
      s.vertexShader = s.vertexShader.replace('void main()', 'uniform sampler2D uMudMap;\nvoid main()').replace('float gust = gustAt(xz);', 'vec3 mud=texture2D(uMudMap, ((xz+uLandHalf)/(2.0*uLandHalf)*96.0+0.5)/97.0).rgb; keep *= 1.0-smoothstep(0.02,0.14,max(mud.g,max(mud.b,mud.r*0.28))); float gust = gustAt(xz);');
    };
    m.customProgramCacheKey = () => key;
    mesh.material = m;
  }
  return grass;
}
