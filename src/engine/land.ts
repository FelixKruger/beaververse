import { OLD_DAM, OLD_LAKE } from '../../shared/wilds.ts';
import { finish } from './slices.ts';
import { BufferAttribute, BufferGeometry, Color, DataTexture, DataUtils, DoubleSide, HalfFloatType, InstancedBufferAttribute, InstancedBufferGeometry, InstancedMesh, LinearFilter, LinearMipmapLinearFilter, Matrix4, Mesh, MeshLambertMaterial, RGBAFormat, SRGBColorSpace } from 'three';
import { GLSL_WORLD, U } from './uniforms.ts';
import { quality, tier } from './quality.ts';
import { rng } from './noise.ts';
import { hex } from './kit.ts';
import type { V3 } from './sdf.ts';

/** Ground described by functions, baked once into a map that grass, water and shaders all read. */
export interface Ground {
  /** Half-width of the square of land, in metres, centred on the origin. */
  half: number;
  height(x: number, z: number): number;
  /** 0 to 1 each: grass (also how tall it grows), worn path, paving stone, damp or sandy shore. */
  cover(x: number, z: number, y: number): [grass: number, path: number, stone: number, shore: number];
}

export interface Land {
  mesh: Mesh; map: DataTexture; cover: DataTexture; height(x: number, z: number): number; half: number;
  /** Make this the land that grass and water stand on. Call it when coming back from another place. */
  use(): void;
}

export const landUniforms = { uLandMap: { value: null as DataTexture | null }, uCoverMap: { value: null as DataTexture | null }, uLandHalf: { value: 1 }, uWaterY: { value: 0 } };

export function makeLand(ground: Ground, cells = 512, waterY = 0): Land { return finish(makeLandSteps(ground, cells, waterY)); }
export function* makeLandSteps(ground: Ground, cells = 512, waterY = 0, cached?: BufferGeometry): Generator<void, Land> {
  const baked = cached ?? (yield* bakeLandSteps(ground, cells));
  const { half } = ground, n = cells + 1, step = half * 2 / cells;
  const H = baked.getAttribute('height').array, map = baked.getAttribute('map').array as Uint16Array<ArrayBuffer>, cov = baked.getAttribute('cover').array as Uint8Array<ArrayBuffer>;
  const height = (x: number, z: number) => {
    const u = Math.min(cells - 0.001, Math.max(0, (x + half) / step)), v = Math.min(cells - 0.001, Math.max(0, (z + half) / step));
    const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, o = j * n + i;
    return (H[o]! * (1 - a) + H[o + 1]! * a) * (1 - b) + (H[o + n]! * (1 - a) + H[o + n + 1]! * a) * b;
  };
  // Half floats: many phones cannot smooth full ones.
  const tex = (data: Uint16Array<ArrayBuffer> | Uint8Array<ArrayBuffer>) => {
    const t = data instanceof Uint16Array ? new DataTexture(data, n, n, RGBAFormat, HalfFloatType) : new DataTexture(data, n, n, RGBAFormat);
    t.magFilter = t.minFilter = LinearFilter; t.needsUpdate = true;
    return t;
  };
  const mapTex = tex(map), covTex = tex(cov);
  const use = () => { landUniforms.uLandMap.value = mapTex; landUniforms.uCoverMap.value = covTex; landUniforms.uLandHalf.value = half; landUniforms.uWaterY.value = waterY; };
  use();
  // The mesh is coarser than the map, and finest in the middle where people walk. Shading reads the map, so nobody can tell.
  const m = Math.max(96, Math.round(quality.land * 0.34) * 2), w = m + 1, P = new Float32Array(w * w * 3), N = new Float32Array(w * w * 3), idx: number[] = [];
  const line = Array.from({ length: w }, (_, i) => { const u = (i / m) * 2 - 1; return half * (0.55 * u + 0.45 * u * u * u); });
  for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) {
    const o = j * w + i, x = line[i]!, z = line[j]!, e = step;
    P.set([x, height(x, z), z], o * 3);
    const nx = height(x - e, z) - height(x + e, z), nz = height(x, z - e) - height(x, z + e), l = Math.hypot(nx, 2 * e, nz);
    N.set([nx / l, (2 * e) / l, nz / l], o * 3);
    if (i < m && j < m) { if ((i + j) % 2) idx.push(o, o + w, o + 1, o + 1, o + w, o + w + 1); else idx.push(o, o + w, o + w + 1, o, o + w + 1, o + 1); }
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(P, 3));
  geo.setAttribute('normal', new BufferAttribute(N, 3));
  geo.setIndex(new BufferAttribute(new Uint32Array(idx), 1));
  const mesh = new Mesh(geo, groundMaterial(waterY, cells));
  mesh.receiveShadow = true;
  mesh.name = 'land';
  return { mesh, map: mapTex, cover: covTex, height, half, use };
}

export function* bakeLandSteps(ground: Ground, cells: number): Generator<void, BufferGeometry> {
  const { half } = ground, n = cells + 1, H = new Float32Array(n * n), step = (half * 2) / cells;
  for (let j = 0; j < n; j++) {
    yield;
    for (let i = 0; i < n; i++) H[j * n + i] = ground.height(-half + i * step, -half + j * step);
  }
  const map = new Uint16Array(n * n * 4), cov = new Uint8Array(n * n * 4), one = DataUtils.toHalfFloat(1), skip = tier === 'low' && cells % 2 === 0 ? 2 : 1;
  for (let j = 0; j < n; j++) {
    yield;
    for (let i = 0; i < n; i++) {
    const o = j * n + i, x = -half + i * step, z = -half + j * step, y = H[o]!;
    const l = H[j * n + Math.max(0, i - 1)]!, r = H[j * n + Math.min(cells, i + 1)]!, d = H[Math.max(0, j - 1) * n + i]!, u = H[Math.min(cells, j + 1) * n + i]!;
    const nx = l - r, ny = step * 2, nz = d - u, len = Math.sqrt(nx * nx + ny * ny + nz * nz);
    map[o * 4] = DataUtils.toHalfFloat(y); map[o * 4 + 1] = DataUtils.toHalfFloat(nx / len); map[o * 4 + 2] = DataUtils.toHalfFloat(nz / len); map[o * 4 + 3] = one;
    // Phones work out the cover at every other point and fill in between.
    if (i % skip || j % skip) continue;
    const c = ground.cover(x, z, y);
    for (let k = 0; k < 4; k++) cov[o * 4 + k] = Math.round(Math.min(1, Math.max(0, c[k]!)) * 255);
  }
  }
  if (skip > 1) for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    if (!(i % 2 || j % 2)) continue;
    const o = (j * n + i) * 4, a = i % 2 ? 4 : 0, b = j % 2 ? n * 4 : 0;
    for (let k = 0; k < 4; k++) cov[o + k] = (cov[o + k - a - b]! + cov[o + k + a - b]! + cov[o + k - a + b]! + cov[o + k + a + b]!) / 4;
  }
  const g = new BufferGeometry();
  g.setAttribute('height', new BufferAttribute(H, 1));
  g.setAttribute('map', new BufferAttribute(map, 4));
  g.setAttribute('cover', new BufferAttribute(cov, 4));
  return g;
}

/** Colours of the ground, shared with the grass so blades melt into it at a distance. */
export const GROUND = {
  grassDark: '#3f7a48', grassMid: '#639f45', grassLight: '#97bf55', grassGold: '#b4bb5c',
  earth: '#c9a77c', earthDark: '#a07b59', stone: '#aaa08c', stoneDark: '#7d776b', stoneWarm: '#bba27c', moss: '#76903a', shore: '#a98f66', bed: '#5d6b4c',
};

const vec3 = (h: string) => `vec3(${hex(h).map((v) => v.toFixed(4)).join(', ')})`;
const landDefines = (cells: number) => ({ LAND_N: cells + 1 });

const GROUND_GLSL = /* glsl */ `
uniform sampler2D uLandMap, uCoverMap; uniform float uLandHalf, uWaterY;
vec2 landUv(vec2 xz) { float n = float(LAND_N); return ((xz + uLandHalf) / (2.0 * uLandHalf) * (n - 1.0) + 0.5) / n; }
// Four chosen greens in patches a few strides wide.
vec3 grassTone(vec2 xz) {
  float a = texture2D(uDetail, xz * 0.0113).r, b = texture2D(uDetail, xz * 0.037 + 0.3).r;
  vec3 c = mix(${vec3(GROUND.grassDark)}, ${vec3(GROUND.grassMid)}, smoothstep(0.34, 0.56, a * 0.6 + b * 0.4));
  c = mix(c, ${vec3(GROUND.grassLight)}, smoothstep(0.50, 0.70, b) * 0.8);
  return mix(c, ${vec3(GROUND.grassGold)}, smoothstep(0.56, 0.72, texture2D(uDetail, xz * 0.021 + 0.71).r) * 0.5);
}
// Wind you can watch: one slow front crossing the whole town.
float gustAt(vec2 p) { return smoothstep(0.40, 0.66, texture2D(uDetail, p * 0.0125 - uWind.xy * uTime * 0.024).r); }`;

/** Sun with drifting leaf shade, the same for soil and for everything that grows out of it. */
export const GROUND_LIGHT = /* glsl */ `
varying vec3 vViewPosition; struct LambertMaterial { vec3 diffuseColor; float specularStrength; };
vec3 sunSeen = vec3(0.0);
void RE_Direct_G(const in IncidentLight l, const in vec3 gp, const in vec3 gn, const in vec3 gv, const in vec3 cc, const in LambertMaterial m, inout ReflectedLight r) {
  vec2 g = vWPos.xz - uSunDir.xz / max(uSunDir.y, 0.25) * vWPos.y;
  float gobo = texture2D(uDetail, g * 0.021 + uTime * 0.0016).r * 0.65 + texture2D(uDetail, g * 0.083 - uTime * 0.0034).r * 0.35;
  vec3 sun = sunlight(vWPos) * mix(0.34, 1.0, smoothstep(0.34, 0.60, gobo)) * l.color;
  sunSeen += sun;
  r.directDiffuse += paintRamp(dot(gn, l.direction)) * sun * BRDF_Lambert(m.diffuseColor);
}
void RE_Indirect_G(const in vec3 i, const in vec3 gp, const in vec3 gn, const in vec3 gv, const in vec3 cc, const in LambertMaterial m, inout ReflectedLight r) { r.indirectDiffuse += i * BRDF_Lambert(m.diffuseColor); }
// Eyes open wider after sunset, and what they gain is teal.
#define DUSK_FILL (vec3(0.045, 0.105, 0.125) * uNight)
#define RE_Direct RE_Direct_G
#define RE_IndirectDiffuse RE_Indirect_G`;

const SUM = 'vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;';

function groundMaterial(waterY: number, cells: number): MeshLambertMaterial {
  const m = new MeshLambertMaterial();
  m.defines = { ...(m.defines ?? {}), LAMPS: quality.lamps, WATER_Y: waterY.toFixed(3), ...landDefines(cells) };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U, landUniforms, { uDye: valleyMaps.uDye, uValley: valleyMaps.uValley });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWPos, vWN;').replace('#include <project_vertex>', 'vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz; vWN = normal;\n#include <project_vertex>');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${GLSL_WORLD}\n${GROUND_GLSL}\nvarying vec3 vWPos, vWN; vec3 gN; float gWet = 0.0; uniform sampler2D uDye; uniform bool uValley;
        vec2 hash2(vec2 p) { vec3 a = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); a += dot(a, a.yzx + 33.33); return fract((a.xx + a.yz) * a.zy); }
        // Hand-laid flags. Each stone asks the cover map at its own centre whether it is there, so paving
        // breaks up into whole stones instead of fading out. Returns lie of the stone: rim distance, then its id.
        vec3 flag(vec2 p, out vec2 rim) {
          vec2 c = floor(p), f = p - c, mr = vec2(0.0), id = c; float best = 9.0;
          for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
            vec2 g = vec2(float(i), float(j)), r = g + 0.5 + (hash2(c + g) - 0.5) * 0.72 - f; float d = dot(r, r);
            if (d < best) { best = d; mr = r; id = c + g; }
          }
          // Adding the sides up softly wears the corners round.
          float edge = 9.0, worn = 0.0; rim = vec2(0.0);
          for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
            vec2 g = vec2(float(i), float(j)), r = g + 0.5 + (hash2(c + g) - 0.5) * 0.72 - f, q = r - mr;
            if (dot(q, q) > 0.001) { float l = length(q), d = dot(0.5 * (mr + r), q / l); worn += exp(-13.0 * d); if (d < edge) { edge = d; rim = q / l; } }
          }
          return vec3(-log(worn) / 13.0, id);
        }
        vec3 groundColor() {
          vec2 p = vWPos.xz; vec4 cv = texture2D(uCoverMap, landUv(p));
          float dist = length(cameraPosition - vWPos), near = 1.0 - smoothstep(8.0, 46.0, dist);
          vec4 big = texture2D(uDetail, p * 0.031), fine = texture2D(uDetail, p * 0.21), grit = texture2D(uDetail, p * 0.83);
          float rag = (fine.r - 0.5) * 0.75 + (grit.a - 0.5) * 0.35;
          // Under thick grass the soil sits in shade. Far off, where no blades are drawn, it takes their colour.
          vec3 tone = grassTone(p);
          float turf = texture2D(uDetail, p * vec2(1.9, 0.62)).g * 0.5 + texture2D(uDetail, p.yx * vec2(1.7, 0.7) + 0.4).g * 0.5;
          vec3 c = tone * (0.78 + 0.34 * fine.r) * mix(1.0, 0.52 + 0.98 * turf, near * 0.85) * mix(1.0, 0.76, cv.r * (1.0 - smoothstep(14.0, 40.0, dist)));
          c *= mix(vec3(1.0), vec3(1.13, 1.09, 0.94), gustAt(p) * cv.r * smoothstep(16.0, 34.0, dist));
          vec3 earth = mix(${vec3(GROUND.earthDark)}, ${vec3(GROUND.earth)}, smoothstep(0.26, 0.66, fine.r * 0.55 + big.r * 0.45));
          float pebble = smoothstep(0.10, 0.34, grit.b) * step(0.56, texture2D(uDetail, p * 0.37 + 0.2).r);
          earth *= 0.90 + 0.20 * grit.a + 0.07 * pebble;
          // Where nothing is marked it is woodland floor: dark soil, moss and last year's leaves.
          float leafy = smoothstep(0.30, 0.10, dot(cv, vec4(1.0)) + (fine.r - 0.5) * 0.3);
          vec3 floorTone = mix(vec3(0.115, 0.085, 0.045), vec3(0.150, 0.170, 0.055), smoothstep(0.38, 0.60, big.r)) * (0.75 + 0.5 * grit.r);
          floorTone = mix(floorTone, mix(vec3(0.42, 0.17, 0.05), vec3(0.48, 0.30, 0.08), grit.g), smoothstep(0.30, 0.50, grit.b) * step(0.55, texture2D(uDetail, p * 0.29 + 0.6).r) * near);
          c = mix(c, floorTone, leafy * 0.85);
          // Towards the edge of town the ground takes the colour of the valley it runs out into.
          if (uValley) { float out_ = smoothstep(56.0, 95.0, max(abs(p.x), abs(p.y)) + (big.r - 0.5) * 30.0) * step(-62.0, p.y); c = mix(c, texture2D(uDye, (p + vec2(384.5, 64.5)) / 769.0).rgb * (0.82 + 0.5 * fine.r + 0.4 * rag), out_); }
          float path = smoothstep(0.34, 0.56, cv.g + rag * 0.55);
          c = mix(c, mix(tone * 0.7, earth, smoothstep(0.0, 0.7, path)), path);
          vec2 tilt = (texture2D(uDetailN, p * 0.21).xy - 0.5) * 0.9 + (texture2D(uDetailN, p * 0.83).xy - 0.5) * 0.55 * path;
          if (cv.b + cv.g > 0.04) {
            vec2 rim, bend = (big.rg - 0.5) * 0.9 + (fine.rg - 0.5) * 0.16;
            vec3 st = flag(p * 0.96 + bend, rim);
            vec2 luck = hash2(st.yz + 17.0);
            vec4 there = texture2D(uCoverMap, landUv((st.yz + 0.5 - bend) / 0.96));
            // Marked as both path and paving: real flags lie here, so only their mossy bed is painted.
            float bed = smoothstep(0.55, 0.8, min(there.b, there.g)), laid = step(luck.x * 0.55 + 0.22, there.b) * (1.0 - step(0.5, bed)), loose = (1.0 - laid) * step(luck.y, there.g * 0.46) * (1.0 - step(0.5, bed)) * step(there.a, 0.05);
            float gap = mix(0.02 + 0.05 * luck.y, 0.08 + 0.10 * luck.x, loose), wob = (fine.a - 0.5) * 0.07 + (grit.r - 0.5) * 0.05;
            float have = max(laid, loose), top = smoothstep(gap, gap + 0.045, st.x + wob) * have;
            vec3 stone = mix(${vec3(GROUND.stoneDark)}, ${vec3(GROUND.stone)}, 0.25 + 0.9 * luck.x);
            stone = mix(stone, ${vec3(GROUND.stoneWarm)}, step(0.62, luck.y) * 0.75);
            float lip = smoothstep(gap + 0.15, gap + 0.03, st.x + wob), side = dot(rim, normalize(uSunDir.xz));
            stone *= (0.62 + 0.34 * fine.r + 0.20 * grit.a + 0.12 * luck.y) * (1.0 + lip * (0.10 + 0.34 * side)) * (0.84 + 0.22 * smoothstep(0.0, 0.42, st.x));
            float mossy = smoothstep(0.53, 0.68, big.r * 0.5 + fine.r * 0.35 + (luck.x - 0.5) * 0.3 + 0.12 * smoothstep(0.24, 0.05, st.x));
            stone = mix(stone, ${vec3(GROUND.moss)} * (0.75 + 0.5 * grit.r), mossy * 0.62);
            float paved = smoothstep(0.30, 0.55, cv.b + rag * 0.2);
            vec3 joint = mix(earth * 0.52, ${vec3(GROUND.moss)} * 0.66, smoothstep(0.40, 0.58, big.r * 0.6 + fine.r * 0.4));
            c = mix(c, joint, paved * (1.0 - top));
            c *= 1.0 - (0.44 - 0.22 * side) * have * (1.0 - top) * smoothstep(gap - 0.13, gap, st.x);
            c = mix(c, stone, top);
            tilt = mix(tilt, rim * -(0.8 * lip + 0.26 * smoothstep(0.42, 0.0, st.x)) + (luck - 0.5) * 0.10 + (texture2D(uDetailN, p * 0.33).xy - 0.5) * 0.5, top);
          }
          float steep = smoothstep(0.80, 0.62, vWN.y + (fine.r - 0.5) * 0.22);
          vec4 cl = texture2D(uDetail, vec2(p.x + p.y, vWPos.y * 1.6) * 0.12);
          c = mix(c, mix(${vec3('#5b5148')}, ${vec3('#a39682')}, cl.r) * (0.72 + 0.4 * cl.g), steep * (1.0 - cv.b));
          float shore = smoothstep(0.30, 0.62, cv.a + rag * 0.5);
          c = mix(c, ${vec3(GROUND.shore)} * (0.62 + 0.34 * grit.a + 0.34 * pebble), shore * (1.0 - cv.b));
          gWet = smoothstep(0.26, 0.0, vWPos.y - WATER_Y - (fine.r - 0.5) * 0.14);
          c = mix(c, c * vec3(0.50, 0.54, 0.52), gWet);
          float under = smoothstep(0.0, 2.2, WATER_Y - vWPos.y);
          c = mix(c, ${vec3(GROUND.bed)} * (0.6 + 0.6 * fine.r), under * 0.7);
          gN = normalize(normalize(vWN) - vec3(tilt.x, 0.0, tilt.y) * near);
          return c;
        }`)
      .replace('#include <lights_lambert_pars_fragment>', GROUND_LIGHT)
      .replace('#include <color_fragment>', 'diffuseColor.rgb = groundColor();')
      .replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(gN, 0.0)).xyz);')
      .replace(SUM, `
        vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + diffuseColor.rgb * (lampLight(vWPos + vec3(0.0, 0.15, 0.0), gN) + DUSK_FILL);
        if (vWPos.y < WATER_Y) { // sunlight broken by ripples, dancing on the bed
          vec2 q = vWPos.xz * 0.27; float k = min(texture2D(uDetail, q + uTime * 0.013).b, texture2D(uDetail, q * 1.31 - uTime * 0.011).b);
          outgoingLight += diffuseColor.rgb * uSunCol * smoothstep(0.09, 0.0, k) * 0.07 * smoothstep(0.42, 0.62, texture2D(uDetail, q * 0.4 - uTime * 0.01).r) * smoothstep(-2.6, -0.1, vWPos.y - WATER_Y); }`)
      .replace('#include <fog_fragment>', 'gl_FragColor.rgb = air(gl_FragColor.rgb, vWPos, cameraPosition);');
  };
  m.customProgramCacheKey = () => 'ground';
  return m;
}

/** Small plants painted once with canvas strokes. Grey ones take the colour of the meadow they stand in. */
export const Plant = { lawn: 0, arching: 1, meadow: 2, clover: 3, daisy: 4, bluebell: 5, foxglove: 6, frond: 7, reed: 8, leaf: 9, buttercup: 10, heather: 11, bough: 12, strand: 13, fir: 14, crown: 15 } as const;
export type PlantName = keyof typeof Plant;

let plants: DataTexture | null = null;
const plantAtlas = (): DataTexture => plants ?? finish(plantSteps());
/** Draw the plants ahead of time, a few at a go. */
export function* plantSteps(): Generator<void, DataTexture> {
  if (plants) return plants;
  const S = tier === 'low' ? 128 : 256, c = document.createElement('canvas'), rand = rng(41);
  c.width = c.height = S * 4;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  const r = (a: number, b: number) => a + (b - a) * rand();
  const grey = (v: number) => { const k = Math.round(Math.min(1, v) * 255); return `rgb(${k},${k},${k})`; };
  // Every cell is drawn in a unit square: x from -0.5 to 0.5, y up from the ground at 0.
  const cell = (name: PlantName, fn: () => void) => {
    const i = Plant[name], x = (i % 4) * S, y = Math.floor(i / 4) * S;
    g.save(); g.beginPath(); g.rect(x + 2, y + 2, S - 4, S - 4); g.clip();
    g.translate(x + S / 2, y + S); g.scale(S, -S); fn(); g.restore();
  };
  const blade = (x: number, len: number, lean: number, wid: number, low: string, high: string) => {
    const tip = x + lean, mid = x + lean * 0.28, f = g.createLinearGradient(0, 0, 0, len);
    f.addColorStop(0, low); f.addColorStop(1, high);
    g.fillStyle = f; g.beginPath(); g.moveTo(x - wid * 0.6, 0);
    g.quadraticCurveTo(mid - wid, len * 0.6, tip, len); g.quadraticCurveTo(mid + wid, len * 0.6, x + wid * 0.6, 0); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.16)'; g.beginPath(); g.moveTo(x, len * 0.15); g.quadraticCurveTo(mid, len * 0.6, tip, len); g.quadraticCurveTo(mid + wid, len * 0.6, x + wid * 0.6, len * 0.15); g.fill();
  };
  const dot = (x: number, y: number, w: number, h: number, a: number, fill: string) => { g.fillStyle = fill; g.beginPath(); g.ellipse(x, y, w, h, a, 0, 6.2832); g.fill(); };
  const stem = (x0: number, x1: number, y: number, wid: number, col: string) => { g.strokeStyle = col; g.lineWidth = wid; g.lineCap = 'round'; g.beginPath(); g.moveTo(x0, 0); g.quadraticCurveTo(x0 + (x1 - x0) * 0.2, y * 0.6, x1, y); g.stroke(); };
  const tuft = (n: number, lo: number, hi: number, spread: number, wid: number, fan: number, lowGrey = 0.42) => {
    for (let k = 0; k < n; k++) {
      const x = r(-spread, spread), back = 1 - k / n, len = r(lo, hi) * (1 - 0.45 * Math.pow(Math.abs(x) / 0.5, 1.6)) * (0.86 + 0.2 * back), v = r(-0.05, 0.05) - back * 0.13;
      blade(x, len, x * fan + r(-0.1, 0.1), wid * r(0.7, 1.25), grey(lowGrey + v), grey(0.82 + v));
    }
  };
  yield;
  cell('lawn', () => tuft(46, 0.42, 0.92, 0.40, 0.019, 0.35));
  yield;
  cell('arching', () => tuft(24, 0.40, 0.88, 0.26, 0.030, 0.95));
  yield;
  cell('meadow', () => {
    tuft(26, 0.35, 0.72, 0.36, 0.015, 0.4);
    for (let k = 0; k < 11; k++) { const x = r(-0.32, 0.32), t = x * 1.25 + r(-0.05, 0.05), y = r(0.66, 0.95); stem(x, t, y, 0.007, grey(0.70)); for (let j = 0; j < 7; j++) dot(t + (j % 2 ? 0.010 : -0.010) - (t - x) * 0.05 * j, y - j * 0.019, 0.010, 0.017, j % 2 ? -0.5 : 0.5, grey(0.93 - j * 0.02)); }
  });
  yield;
  cell('clover', () => {
    for (let k = 0; k < 40; k++) { const x = r(-0.42, 0.42), y = r(0.10, 0.52) * (1 - Math.pow(Math.abs(x) / 0.5, 2) * 0.6), v = 0.44 + 0.42 * (k / 40); stem(x * 0.7, x, y, 0.008, grey(0.4)); for (let j = 0; j < 3; j++) { const a = j * 2.094 + r(0, 0.6); dot(x + Math.cos(a) * 0.036, y + Math.sin(a) * 0.028, 0.038, 0.029, a, grey(v + r(-0.04, 0.06))); } }
  });
  const GREENS = ['#4c7a38', '#5f8f3c', '#77a344', '#8fb850'];
  const green = () => GREENS[Math.floor(rand() * 4)]!;
  const undergrowth = (n: number, hi: number) => { for (let k = 0; k < n; k++) { const x = r(-0.34, 0.34); blade(x, r(hi * 0.4, hi), x * 0.5 + r(-0.1, 0.1), 0.020, '#3f6a34', green()); } };
  yield;
  cell('daisy', () => {
    undergrowth(26, 0.42);
    for (let k = 0; k < 9; k++) {
      const x = -0.36 + (k / 8) * 0.72 + r(-0.04, 0.04), y = r(0.42, 0.84), s = r(0.052, 0.074), flat = r(0.62, 0.95), q = x * 1.08;
      stem(x * 0.8, q, y, 0.010, '#5c8a3c');
      for (let j = 0; j < 11; j++) { const a = (j / 11) * 6.2832 + k; dot(q + Math.cos(a) * s * 0.66, y + Math.sin(a) * s * 0.66 * flat, s * 0.44, s * 0.20, Math.atan2(Math.sin(a) * flat, Math.cos(a)), j % 3 ? '#fffaf0' : '#e6e4ea'); }
      dot(q, y, s * 0.34, s * 0.30 * flat + 0.004, 0, '#f2b632'); dot(q - 0.004, y + 0.004, s * 0.17, s * 0.13, 0, '#ffdc6a');
    }
  });
  yield;
  cell('bluebell', () => {
    undergrowth(24, 0.46);
    for (let k = 0; k < 8; k++) { const x = -0.34 + (k / 7) * 0.68, q = x + r(-0.05, 0.09), y = r(0.50, 0.90); stem(x, q, y, 0.009, '#55803c'); for (let j = 0; j < 7; j++) { const side = j % 2 ? 1 : -1; dot(q + side * 0.026 - (q - x) * j * 0.05, y - 0.02 - j * 0.038, 0.020, 0.027, side * 0.4, j % 3 ? '#6f86e0' : '#95a8f2'); dot(q + side * 0.030 - (q - x) * j * 0.05, y - 0.038 - j * 0.038, 0.017, 0.008, 0, '#b6c2fb'); } }
  });
  yield;
  cell('foxglove', () => {
    for (let k = 0; k < 16; k++) { const x = r(-0.10, 0.10); blade(x, r(0.12, 0.27), x * 2.4 + r(-0.12, 0.12), 0.048, '#3c6636', green()); }
    const bell = (x: number, y: number, turn: number, s: number, hue: string) => {
      g.save(); g.translate(x, y); g.rotate(Math.PI + turn); g.scale(s, s);
      g.fillStyle = hue; g.beginPath(); g.moveTo(-0.012, 0); g.bezierCurveTo(-0.026, 0.02, -0.024, 0.045, -0.034, 0.068); g.lineTo(0.034, 0.068); g.bezierCurveTo(0.024, 0.045, 0.026, 0.02, 0.012, 0); g.fill();
      dot(0, 0.068, 0.034, 0.012, 0, '#e9dcfa'); dot(0, 0.069, 0.020, 0.006, 0, '#7a55b0'); g.restore();
    };
    const HUES = ['#7d5cbe', '#9674d4', '#a98ae0', '#8a68ca'];
    for (const [x, top, s] of [[-0.23, 0.68, 0.74], [0.25, 0.76, 0.8], [0.0, 0.99, 1.0]] as const) {
      stem(x * 0.5, x, top, 0.016 * s, '#5a8440');
      const n = Math.round(13 * s);
      for (let j = 0; j < n; j++) { const t = (j + 0.6) / n, y = top - 0.05 - top * 0.64 * t, big = s * (0.44 + 0.72 * t), cx = x - x * 0.5 * (1 - y / top) * 0.7; for (const side of j % 2 ? [-1, 1, 0.15] : [1, -1, -0.2]) bell(cx + side * 0.010, y + r(-0.008, 0.008), -side * r(0.75, 1.05), big * r(0.9, 1.1), HUES[Math.floor(rand() * 4)]!); }
      for (let j = 0; j < 6; j++) dot(x + (j % 2 ? 0.007 : -0.007) * s, top - 0.004 - j * 0.010, 0.008 * s, 0.011 * s, 0, j < 3 ? '#a9c066' : '#a48bc8');
    }
  });
  yield;
  cell('frond', () => {
    g.strokeStyle = grey(0.40); g.lineWidth = 0.022; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, 0.97); g.stroke();
    for (let k = 0; k < 22; k++) {
      const y = 0.07 + (k / 22) * 0.89, w = 0.46 * Math.pow(Math.sin(Math.min(1, (1 - k / 22.5) * 0.93 + 0.07) * Math.PI * 0.62), 0.9) * (k < 4 ? 0.5 + k * 0.14 : 1);
      for (const s of [-1, 1]) {
        g.save(); g.translate(0, y); g.scale(s, 1); g.rotate(0.46);
        g.fillStyle = grey(0.50 + 0.26 * (k / 22) + (k % 2) * 0.05); g.beginPath(); g.moveTo(0, -0.012); g.quadraticCurveTo(w * 0.55, -0.021, w, 0); g.quadraticCurveTo(w * 0.55, 0.021, 0, 0.012); g.fill();
        g.fillStyle = grey(0.66 + 0.26 * (k / 22)); g.beginPath(); g.moveTo(0, 0); g.lineTo(w, 0); g.quadraticCurveTo(w * 0.55, 0.021, 0, 0.012); g.fill();
        g.restore();
      }
    }
  });
  yield;
  cell('reed', () => {
    for (let k = 0; k < 24; k++) { const x = r(-0.30, 0.30); blade(x, r(0.45, 0.94), x * 0.55 + r(-0.07, 0.07), 0.014, '#41683a', k % 3 ? '#7f9f4a' : '#a9b45c'); }
    for (const [x, q, y] of [[-0.18, -0.24, 0.80], [0.04, 0.07, 0.93], [0.20, 0.27, 0.72]] as const) { stem(x, q, y + 0.05, 0.010, '#86974c'); dot(q - (q - x) * 0.08, y - 0.03, 0.020, 0.072, -(q - x) * 0.5, '#7a4a2c'); dot(q - (q - x) * 0.08 - 0.006, y - 0.02, 0.007, 0.055, -(q - x) * 0.5, '#a96c40'); }
  });
  yield;
  cell('leaf', () => {
    g.fillStyle = grey(0.56); g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(-0.52, 0.30, -0.44, 0.74, 0, 0.98); g.bezierCurveTo(0.44, 0.74, 0.52, 0.30, 0, 0); g.fill();
    g.fillStyle = grey(0.70); g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(0.52, 0.30, 0.44, 0.74, 0, 0.98); g.fill();
    g.strokeStyle = grey(0.86); g.lineWidth = 0.018; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, 0.95); g.stroke(); g.lineWidth = 0.009;
    for (let k = 1; k < 7; k++) for (const s of [-1, 1]) { g.beginPath(); g.moveTo(0, k * 0.12); g.quadraticCurveTo(s * 0.18, k * 0.12 + 0.05, s * 0.32 * Math.sin((k / 7) * 2.6 + 0.4), k * 0.12 + 0.17); g.stroke(); }
  });
  yield;
  cell('buttercup', () => {
    undergrowth(22, 0.40);
    for (let k = 0; k < 9; k++) { const x = r(-0.36, 0.36), q = x + r(-0.05, 0.05), y = r(0.36, 0.78), s = r(0.030, 0.044); stem(x, q, y, 0.008, '#628f3e'); for (let j = 0; j < 5; j++) { const a = j * 1.2566 + k; dot(q + Math.cos(a) * s * 0.6, y + Math.sin(a) * s * 0.45, s * 0.55, s * 0.42, a, j % 2 ? '#ffd23e' : '#f5b82e'); } dot(q, y, s * 0.28, s * 0.22, 0, '#d98a20'); }
  });
  yield;
  cell('heather', () => { for (let k = 0; k < 60; k++) { const x = r(-0.42, 0.42), y = r(0.20, 0.62) * (1 - Math.pow(Math.abs(x) / 0.5, 2) * 0.55); stem(x * 0.6, x, y, 0.007, '#5a6f3c'); for (let j = 0; j < 6; j++) dot(x + r(-0.012, 0.012), y - j * 0.022, 0.013, 0.012, 0, ['#c67fae', '#e0a3c6', '#a9609a'][j % 3]!); } });
  yield;
  cell('bough', () => {
    g.strokeStyle = grey(0.34); g.lineWidth = 0.026; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, 0.95); g.stroke();
    for (let k = 0; k < 12; k++) {
      const y = 0.02 + (k / 12) * 0.86, w = 0.47 * Math.pow(1 - k / 13.5, 0.6) * (k < 1 ? 0.75 : 1);
      for (const s of [-1, 1]) {
        g.save(); g.translate(0, y + (s > 0 ? 0.02 : 0)); g.scale(s, 1); g.rotate(0.50 + r(-0.08, 0.08));
        for (let j = 0; j < 17; j++) { const t = j / 17, v = 0.38 + 0.36 * t + 0.16 * (k / 12) + r(-0.05, 0.05); g.strokeStyle = grey(v); g.lineWidth = 0.013; for (const q of [-1, 1]) { g.beginPath(); g.moveTo(t * w, 0); g.lineTo(t * w + 0.038, q * 0.034 * (1.15 - t * 0.75)); g.stroke(); } }
        g.restore();
      }
    }
    for (let j = 0; j < 9; j++) { g.strokeStyle = grey(0.82); g.lineWidth = 0.012; g.beginPath(); g.moveTo(0, 0.86 + j * 0.008); g.lineTo((j - 4) * 0.012, 0.93 + j * 0.006); g.stroke(); }
  });
  yield;
  cell('strand', () => {
    for (const [x0, x1] of [[-0.26, -0.20], [0.02, -0.03], [0.27, 0.21]] as const) {
      g.strokeStyle = grey(0.46); g.lineWidth = 0.010; g.beginPath(); g.moveTo(x0, 0); g.lineTo(x1, 0.93); g.stroke();
      for (let k = 0; k < 24; k++) { const t = k / 24, x = x0 + (x1 - x0) * t; for (const s of [-1, 1]) { const len = 0.125 * (1 - 0.45 * t); g.save(); g.translate(x, 0.01 + t * 0.92); g.scale(s, 1); g.rotate(1.02 + r(-0.12, 0.12)); g.fillStyle = grey(0.50 + 0.30 * t + r(-0.09, 0.11)); g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(len * 0.5, -0.022, len, 0); g.quadraticCurveTo(len * 0.5, 0.022, 0, 0); g.fill(); g.restore(); } }
    }
  });
  // Whole trees for the far hills, light on the right as if the sun were low.
  yield;
  cell('fir', () => {
    stem(0, 0, 0.3, 0.03, grey(0.30));
    for (let k = 0; k < 13; k++) {
      const y = 0.05 + k * 0.062, w = 0.29 * Math.pow(1 - k / 13.4, 0.85) + 0.010;
      for (let j = 0; j < 26; j++) { const u = (j / 25) * 2 - 1, x = u * w, v = 0.36 + 0.20 * (u * 0.5 + 0.5) + 0.12 * (k / 13) + r(-0.05, 0.07); g.fillStyle = grey(v); g.beginPath(); g.moveTo(x * 0.3 - 0.010, y + 0.08); g.lineTo(x * 0.3 + 0.010, y + 0.08); g.lineTo(x * 1.06 + r(-0.012, 0.012), y - 0.012 - Math.abs(u) * 0.03 + r(-0.014, 0.01)); g.fill(); }
    }
    g.fillStyle = grey(0.62); g.beginPath(); g.moveTo(-0.022, 0.80); g.lineTo(0.022, 0.80); g.lineTo(0, 0.97); g.fill();
  });
  yield;
  cell('crown', () => {
    stem(0, 0.01, 0.4, 0.035, grey(0.30)); stem(0, -0.12, 0.45, 0.018, grey(0.30)); stem(0, 0.14, 0.42, 0.018, grey(0.30));
    for (const [cx, cy, cr] of [[-0.20, 0.46, 0.17], [0.22, 0.45, 0.17], [0.0, 0.42, 0.18], [-0.24, 0.62, 0.15], [0.24, 0.63, 0.15], [0.0, 0.62, 0.21], [-0.10, 0.78, 0.15], [0.12, 0.80, 0.14]] as const) for (let j = 0; j < 150; j++) {
      const a = r(0, 6.2832), d = Math.sqrt(rand()) * cr, x = Math.cos(a) * d, y = Math.sin(a) * d * 0.86, lit = 0.40 + 0.30 * (0.5 + (x * 0.55 + y * 0.85) / cr * 0.5) + 0.10 * cy + r(-0.05, 0.06);
      dot(cx + x, cy + y, r(0.011, 0.020), r(0.007, 0.012), a + r(-0.8, 0.8), grey(lit));
    }
  });
  const px = g.getImageData(0, 0, S * 4, S * 4), d = px.data, row = S * 4, out = new Uint8Array(d.length);
  // Fill the empty pixels with each cell's own average, or shrinking the picture would draw dark outlines.
  for (let cy = 0; cy < 4; cy++) for (let cx = 0; cx < 4; cx++) {
    const sum = [0, 0, 0, 1];
    const each = (fn: (o: number, y: number) => void) => { for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) fn(((cy * S + y) * row + cx * S + x) * 4, y); };
    each((o) => { const a = d[o + 3]! / 255; sum[0]! += d[o]! * a; sum[1]! += d[o + 1]! * a; sum[2]! += d[o + 2]! * a; sum[3]! += a; });
    // Flip each cell upright, so v runs up from the ground.
    each((o, y) => { const t = ((cy * S + S - 1 - y) * row + (o / 4) % row) * 4, on = d[o + 3]! > 24; for (let k = 0; k < 3; k++) out[t + k] = on ? d[o + k]! : sum[k]! / sum[3]!; out[t + 3] = d[o + 3]!; });
  }
  plants = new DataTexture(out, row, row, RGBAFormat);
  plants.colorSpace = SRGBColorSpace; plants.magFilter = LinearFilter; plants.minFilter = LinearMipmapLinearFilter; plants.generateMipmaps = true; plants.anisotropy = 4; plants.needsUpdate = true;
  return plants;
}

type Stand = 'blades' | 'meadow' | 'placed' | 'fronds';

// Separate from uLandMap: islands and the pond keep their own local maps.
export const valleyMaps = {
  uRelief: { value: null as DataTexture | null }, uDye: { value: null as DataTexture | null },
  uValley: { value: false }, uLake: { value: OLD_LAKE.puddle as number },
  /** Which way a big paw has stroked the land: direction in red and green, how firmly in blue. */
  uStroke: { value: null as DataTexture | null },
};
export const VALLEY_GLSL = /* glsl */ `
uniform sampler2D uRelief, uDye;
uniform bool uValley;
uniform float uLake;
uniform sampler2D uStroke;
bool inLake(vec2 p) {
  vec2 d = p - vec2(${OLD_LAKE.x}.0,${OLD_LAKE.z}.0);
  return p.y < ${OLD_DAM.z + OLD_DAM.radius}.0 && length(d*vec2(.86,d.y<0.?.78:1.)) < ${OLD_LAKE.r*1.3};
}
vec2 valleyUv(vec2 p) { return (p + vec2(384.5,64.5)) / 769.0; }
// Same diagonal as the triangles underfoot. Bilinear sampling cuts across the ridge.
float bed(vec2 p, float stepSize) {
  vec2 a = floor(p/stepSize)*stepSize, f = (p-a)/stepSize;
  vec2 s = vec2(stepSize,0.);
  if(f.x+f.y>1.) { a += stepSize; f=1.-f; s=-s; }
  return dot(vec3(1.-f.x-f.y,f), vec3(texture2D(uRelief,valleyUv(a)).x,
    texture2D(uRelief,valleyUv(a+s)).x,texture2D(uRelief,valleyUv(a+s.yx)).x));
}`;

// Blades and cards wrap round the camera on either side of the town boundary.
const WRAP = /* glsl */ `
  float span = SPAN(aSeat);
  vec2 ahead = cameraPosition.xz - vec2(viewMatrix[0][2], viewMatrix[2][2]) * span * 0.36;
  vec2 xz = mod(aSeat.xy - ahead + span * 0.5, span) - span * 0.5 + ahead;
  vec4 land = texture2D(uLandMap, landUv(xz)), cv = texture2D(uCoverMap, landUv(xz));
  bool outside = max(abs(xz.x),abs(xz.y)) >= uLandHalf;
  bool valley = outside && uValley && xz.y > 32.;
  vec3 dye = vec3(1.);
  if(valley) {
    land = texture2D(uRelief,valleyUv(xz));
    land.x = bed(xz,1.);
    cv = vec4(land.w,0.,0.,0.);
    dye = texture2D(uDye,valleyUv(xz)).rgb;
    if(inLake(xz) && land.x < uLake) cv.r = 0.;
  }
  // Where a big paw has been, the grass lies the way it was stroked. Where one is now, it lies flat.
  vec3 lay = vec3(0.0);
  if(valley) { vec4 nap = texture2D(uStroke, valleyUv(xz)); lay = vec3((nap.rg * 2.0 - 1.0) * nap.b * 1.5, nap.b * 0.62); vec3 now = pressed(xz); lay = vec3(lay.xy + now.xy * 1.7, clamp(lay.z + now.z * 0.85, 0.0, 0.9)); }
  float edge = 1.0 - smoothstep(0.38, 0.5, length(xz - ahead) / span);
  float patchy = texture2D(uDetail, xz * 0.05).r, dist = distance(xz, cameraPosition.xz);
  float damp = 1.0 - smoothstep(0.12, 0.75, land.x - uWaterY);
  float keep = step(fract(aSeat.w * 7.31), smoothstep(0.02, 0.22, cv.r)) * edge * step(uWaterY - 0.04, land.x);
  if(outside) {
    keep = valley ? edge * smoothstep(.0,.2,cv.r) * (1.-smoothstep(68.,79.,dist)) : 0.;
    damp = 0.;
  }
  float gust = gustAt(xz);
  vec3 up = vec3(land.y, sqrt(max(0.0, 1.0 - land.y * land.y - land.z * land.z)), land.z);`;

const STANDS: Record<Stand, string> = {
  blades: /* glsl */ `${WRAP}
    float tall = mix(0.12, 0.27, cv.r) * (0.62 + 0.76 * aSeat.z) * (0.72 + 0.62 * patchy) * (1.0 + 0.7 * damp) * keep;
    if(valley) tall *= 1.15 + cv.r * 1.15;
    float t = position.y, yaw = aSeat.z * 40.0;
    vec2 side = vec2(cos(yaw), sin(yaw)), lean = vec2(-side.y, side.x) * (0.35 + 0.65 * aSeat.w);
    lean += uWind.xy * uWind.z * (gust * 1.5 + 0.20 * sin(uTime * 3.6 + aSeat.z * 30.0 + xz.x));
    vec2 away = xz - uPlayer.xz; float push = (1.0 - smoothstep(0.25, 1.05, length(away))) * step(abs(land.x - uPlayer.y), 1.2);
    lean += normalize(away + 0.001) * push * 2.4 + lay.xy; tall *= 1.0 - lay.z;
    float wide = (0.0100 + 0.007 * aSeat.w) * (1.0 + 0.05 * dist) * mix(1.5, 1.0, cv.r) * step(0.01, keep);
    transformed = vec3(xz.x, land.x, xz.y);
    plantBase = transformed;
    transformed.xz += side * position.x * wide + lean * tall * t * t;
    transformed.y += tall * t * (1.0 - 0.5 * push) - 0.015;
    objectNormal = normalize(up + vec3(side.x, 0.0, side.y) * position.x * 0.25);
    vUp = t; vLeaf = vec3(0.0);
    vTint = (valley ? mix(dye,grassTone(xz),.33) * 1.16 : grassTone(xz)) * mix(vec3(0.88, 1.0, 0.94), vec3(1.16, 1.10, 0.86), aSeat.w) * (1.0 + 0.16 * gust) * (1.0 + 0.13 * position.x);`,
  meadow: /* glsl */ `${WRAP}
    float luck = fract(aSeat.w * 23.7), t = position.y;
    float driftA = texture2D(uDetail, xz * 0.027 + 0.17).r, driftB = texture2D(uDetail, xz.yx * 0.033 + 0.61).r;
    float kind = luck < 0.55 ? 0.0 : 1.0; vec2 size = vec2(0.50, 0.26); vec3 tint = grassTone(xz) * 1.72 * (1.0 + 0.14 * gust);
    if (cv.r > 0.62 && patchy > 0.47 && luck > 0.36) { kind = 2.0; size = vec2(0.52, 0.40); }
    if (luck > 0.88 && patchy < 0.52) { kind = 3.0; size = vec2(0.46, 0.22); }
    if ((cv.r > 0.30 || (valley && cv.r>.11 && luck<.16)) && dist < 40.0) {
      if (driftA > 0.575 && luck < 0.28) { kind = 4.0; size = vec2(0.46, 0.40); tint = vec3(1.0); }
      else if (driftB > 0.585 && luck < 0.30) { kind = 5.0; size = vec2(0.42, 0.42); tint = vec3(1.0); }
      else if (driftA < 0.415 && luck < 0.20) { kind = 10.0; size = vec2(0.44, 0.36); tint = vec3(1.0); }
    }
    if(valley && kind < 3.5) {
      tint = mix(dye,grassTone(xz),.28) * 1.9;
      size *= vec2(1.25,1.2+cv.r*1.5);
      if(dye.b > dye.r && patchy > .5) { kind = 8.; size.y *= 1.7; }
      if(xz.x > 100. && xz.y > 390. && driftA > .54) { kind = 11.; tint = vec3(1.3); }
    }
    float grown = kind < 3.5 ? mix(0.45, 1.05, cv.r) * (0.75 + 0.5 * patchy) * (1.0 + 0.75 * damp) : mix(0.72, 1.0, cv.r);
    size *= (0.78 + 0.5 * aSeat.z) * vec2(1.0, grown) * keep * smoothstep(1.6, 3.2, dist) * (aSeat.w > SHARE ? 2.1 : 1.0);
    vec2 right = normalize(vec2(viewMatrix[0][0], viewMatrix[2][0])); float turn = (aSeat.z - 0.5) * 0.9; right = mat2(cos(turn), -sin(turn), sin(turn), cos(turn)) * right;
    vec2 away = xz - uPlayer.xz; float push = (1.0 - smoothstep(0.3, 1.1, length(away))) * step(abs(land.x - uPlayer.y), 1.2);
    vec2 lean = uWind.xy * uWind.z * (gust * 0.95 + 0.10 * sin(uTime * 2.9 + aSeat.z * 30.0 + xz.x)) + normalize(away + 0.001) * push * 1.4 + lay.xy;
    size.y *= 1.0 - lay.z;
    transformed = vec3(xz.x, land.x, xz.y);
    plantBase = transformed;
    transformed += vec3(right.x, -dot(up.xz, right) / max(up.y, 0.4), right.y) * position.x * size.x;
    transformed.xz += lean * size.y * t * t; transformed.y += size.y * (t * (1.0 - 0.45 * push) - 0.06);
    objectNormal = normalize(up + vec3(right.x, 0.0, right.y) * position.x * 0.3);
    vUp = t; vLeaf = vec3(luck > 0.5 ? position.x + 0.5 : 0.5 - position.x, t, kind); vTint = tint * mix(vec3(0.94, 1.0, 0.95), vec3(1.10, 1.05, 0.90), aSeat.z);`,
  placed: /* glsl */ `
    float t = position.y, dist = distance(aSeat.xz, cameraPosition.xz), gust = gustAt(aSeat.xz);
    vec2 size = aSize.xy * smoothstep(0.7, 1.7, dist);
    vec2 right = normalize(vec2(viewMatrix[0][0], viewMatrix[2][0])); float turn = (fract(aSeat.w * 5.7) - 0.5) * 0.8; right = mat2(cos(turn), -sin(turn), sin(turn), cos(turn)) * right;
    vec2 away = aSeat.xz - uPlayer.xz; float push = (1.0 - smoothstep(0.3, 1.1, length(away))) * step(abs(aSeat.y - uPlayer.y), 1.2);
    vec2 lean = uWind.xy * uWind.z * (gust * 0.55 + 0.07 * sin(uTime * 2.6 + aSeat.w * 30.0)) / (1.0 + 0.5 * size.y * size.y) + normalize(away + 0.001) * push * 0.8;
    transformed = aSeat.xyz; plantBase = aSeat.xyz;
    transformed.xz += right * position.x * size.x + lean * size.y * t * t; transformed.y += size.y * (t * (1.0 - 0.3 * push) - 0.05);
    objectNormal = normalize(vec3(right.x * position.x * 0.5, 1.0, right.y * position.x * 0.5));
    vUp = t; vLeaf = vec3(aSeat.w > 0.5 ? position.x + 0.5 : 0.5 - position.x, t, aSize.z); vTint = aTint;`,
  fronds: /* glsl */ `
    vec4 w = instanceMatrix * vec4(position, 1.0); float gust = gustAt(w.xz), h = max(position.y, 0.0), bend = uv.y * uv.y;
    transformed = w.xyz; plantBase = (instanceMatrix * vec4(position * vec3(0.4, 0.0, 0.4), 1.0)).xyz;
    vec2 away = w.xz - uPlayer.xz; float push = (1.0 - smoothstep(0.25, 1.1, length(away))) * step(abs(plantBase.y - uPlayer.y), 1.2);
    transformed.xz += uWind.xy * uWind.z * bend * (gust * 0.24 + 0.06 * sin(uTime * 2.2 + w.x * 1.3 + w.z)) + normalize(away + 0.001) * push * min(h, 1.0) * 0.5;
    objectNormal = normalize(mat3(instanceMatrix) * normal);
    vUp = uv.y; vLeaf = vec3(uv, aCell); vTint = instanceColor * (0.55 + 0.75 * smoothstep(0.0, 0.5, h));`,
};

const stands = new Map<string, MeshLambertMaterial>();
/** One light for soil, blades, painted tufts and ferns, so they read as one meadow. */
function plantMaterial(stand: Stand, cells = 512, span = SPAN): MeshLambertMaterial {
  const key = `${stand}${cells}-${span}`, hit = stands.get(key);
  if (hit) return hit;
  const card = stand !== 'blades', m = new MeshLambertMaterial({ side: DoubleSide, alphaToCoverage: card && quality.samples > 0 });
  m.defines = { ...(m.defines ?? {}), LAMPS: quality.lamps, SHARE: SHARE.toFixed(3), ROOT: stand === 'fronds' ? '0.42' : '0.72', ...landDefines(cells), ...(card ? { CARD: '' } : {}), 'SPAN(s)': stand === 'blades' ? (span * NEAR).toFixed(1) : `(s.w > ${SHARE.toFixed(3)} ? ${(span * FAR).toFixed(1)} : ${span.toFixed(1)})` };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U, landUniforms, valleyMaps, { uPlants: { value: plantAtlas() } });
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\n${GLSL_WORLD}\n${GROUND_GLSL}\n${VALLEY_GLSL}
        ${stand === 'fronds' ? 'attribute float aCell;' : 'attribute vec4 aSeat;'} ${stand === 'placed' ? 'attribute vec3 aSize, aTint;' : ''}
        varying vec3 vWPos, vWNrm, vTint, vLeaf; varying float vUp; vec3 plantBase;`)
      .replace('#include <beginnormal_vertex>', `vec3 objectNormal = vec3(0.0, 1.0, 0.0), transformed = vec3(0.0);\n{ ${STANDS[stand]} }\nvWPos = transformed; vWNrm = objectNormal;`)
      .replace('#include <defaultnormal_vertex>', 'vec3 transformedNormal = normalMatrix * objectNormal;')
      .replace('#include <begin_vertex>', '')
      .replace('#include <project_vertex>', 'vec4 mvPosition = viewMatrix * vec4(transformed, 1.0); gl_Position = projectionMatrix * mvPosition;')
      // The whole plant takes the shade of the ground it stands on, so shadows lie across a meadow unbroken.
      .replace('#include <worldpos_vertex>', 'vec4 worldPosition = vec4(plantBase + vec3(0.0, 0.06, 0.0), 1.0);');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${GLSL_WORLD}\nvarying vec3 vWPos, vWNrm, vTint, vLeaf; varying float vUp; uniform sampler2D uPlants;`)
      .replace('#include <lights_lambert_pars_fragment>', GROUND_LIGHT)
      .replace('#include <color_fragment>', `
        #ifdef CARD
          float kind = floor(vLeaf.z + 0.5); vec2 cell = vec2(mod(kind, 4.0), floor(kind / 4.0));
          vec4 tx = texture2D(uPlants, (cell + clamp(vLeaf.xy, 0.012, 0.988)) * 0.25);
          float cut = mix(0.46, 0.24, smoothstep(6.0, 34.0, length(cameraPosition - vWPos)));
          float a = clamp((tx.a - cut) / max(fwidth(tx.a), 0.03) + 0.5, 0.0, 1.0);
          if (a < 0.35) discard;
          diffuseColor = vec4(tx.rgb * vTint * mix(ROOT, 1.12, vUp), a);
        #else
          diffuseColor.rgb = vTint * mix(0.50, 1.28, vUp);
        #endif`)
      .replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(normalize(vWNrm), 0.0)).xyz);')
      .replace(SUM, `
        vec3 toCam = normalize(cameraPosition - vWPos), n = normalize(vWNrm);
        vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + diffuseColor.rgb * lampLight(vWPos, n);
        outgoingLight += diffuseColor.rgb * DUSK_FILL;
        // Low sun shining through the tips.
        outgoingLight += diffuseColor.rgb * vec3(1.15, 1.10, 0.45) * sunSeen * pow(max(dot(-toCam, uSunDir), 0.0), 3.0) * vUp * 0.24;
        outgoingLight += uRimCol * diffuseColor.rgb * vUp * vUp * 0.16;`)
      .replace('#include <fog_fragment>', 'gl_FragColor.rgb = air(gl_FragColor.rgb, vWPos, cameraPosition);');
  };
  m.customProgramCacheKey = () => key;
  stands.set(key, m);
  return m;
}

/** Metres across for the patch of painted tufts that follows the camera. Single blades fill its middle, big sparse tufts reach past it. */
const SPAN = tier === 'low' ? 38 : 54, NEAR = 0.35, FAR = 2.4, SHARE = 0.72;

function seats(count: number, span: (w: number) => number, per: number, reach: number, seed: number): InstancedBufferAttribute {
  const rand = rng(seed), seat = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    const w = rand(), s = span(w), q = rng(Math.floor(i / per) * 7919 + seed), a = rand() * 6.283, d = Math.pow(rand(), 0.7) * reach;
    seat.set([q() * s + Math.cos(a) * d, q() * s + Math.sin(a) * d, rand(), w], i * 4);
  }
  return new InstancedBufferAttribute(seat, 4);
}

const CARD = { p: [-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], i: [0, 1, 2, 0, 2, 3] };
function cardGeometry(): InstancedBufferGeometry {
  const g = new InstancedBufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(CARD.p), 3));
  g.setIndex(CARD.i);
  return g;
}

/** Grass that follows you: the same blades and painted tufts wrap around the camera forever, so it costs the CPU nothing. */
export function makeGrass(span = SPAN, count: number = quality.grass, cells = 512): Mesh {
  const blades = new InstancedBufferGeometry(), near = Math.round(count * 0.31), far = Math.round(count * 0.36);
  blades.setAttribute('position', new BufferAttribute(new Float32Array([-0.8, 0, 0, 0.8, 0, 0, -1, 0.5, 0, 1, 0.5, 0, 0, 1, 0]), 3));
  blades.setIndex([0, 1, 2, 1, 3, 2, 2, 3, 4]);
  blades.setAttribute('aSeat', seats(near, () => span * NEAR, 6, 0.26, 3));
  blades.instanceCount = near;
  const tufts = cardGeometry();
  tufts.setAttribute('aSeat', seats(far, (w) => (w > SHARE ? span * FAR : span), 3, 0.5, 8));
  tufts.instanceCount = far;
  const mesh = new Mesh(blades, plantMaterial('blades', cells, span)), painted = new Mesh(tufts, plantMaterial('meadow', cells, span));
  for (const m of [mesh, painted]) { m.frustumCulled = false; m.receiveShadow = true; }
  mesh.name = 'grass';
  mesh.add(painted);
  return mesh;
}

export interface Tuft { x: number; y: number; z: number; plant: PlantName; wide: number; tall: number; tint?: V3 }
/** Painted plants in chosen places: skirts round stones and posts, drifts of flowers, reeds. One draw call for the lot. */
export function makeTufts(list: Tuft[]): Mesh {
  const g = cardGeometry(), seat = new Float32Array(list.length * 4), size = new Float32Array(list.length * 3), tint = new Float32Array(list.length * 3), rand = rng(19);
  list.forEach((t, i) => { seat.set([t.x, t.y, t.z, rand()], i * 4); size.set([t.wide, t.tall, Plant[t.plant]], i * 3); tint.set(t.tint ?? [1, 1, 1], i * 3); });
  g.setAttribute('aSeat', new InstancedBufferAttribute(seat, 4));
  g.setAttribute('aSize', new InstancedBufferAttribute(size, 3));
  g.setAttribute('aTint', new InstancedBufferAttribute(tint, 3));
  g.instanceCount = list.length;
  const mesh = new Mesh(g, plantMaterial('placed'));
  mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.name = 'tufts';
  return mesh;
}

export interface FrondLook { plant: PlantName; count: number; length: number; width: number; /** 0 lies flat, 1 stands up. */ rise: number; steps: number }
/** A crown of arching leaves: ferns, docks, butterbur. Stands one metre or so across before scaling. */
export function frondGeometry(looks: FrondLook[], seed = 5): BufferGeometry {
  const P: number[] = [], N: number[] = [], T: number[] = [], K: number[] = [], I: number[] = [], rand = rng(seed);
  for (const l of looks) for (let k = 0; k < l.count; k++) {
    const yaw = (k / l.count) * 6.2832 + rand() * 0.5, len = l.length * (0.72 + 0.5 * rand()), rise = l.rise * (0.75 + 0.5 * rand()), c = Math.cos(yaw), s = Math.sin(yaw), wide = l.width * (0.8 + 0.4 * rand());
    let r = 0.03, y = 0, a = 0.35 + rise * 1.05;
    for (let i = 0; i <= l.steps; i++) {
      const t = i / l.steps, base = P.length / 3, cup = 0.16 * wide;
      for (const u of [-1, 0, 1]) { P.push(c * r - s * u * wide * 0.5, y + (u ? cup : 0), s * r + c * u * wide * 0.5); N.push(-c * Math.sin(a) * 0.6 - s * u * 0.35, Math.max(0.35, Math.cos(a)) + 0.3, -s * Math.sin(a) * 0.6 + c * u * 0.35); T.push(u * 0.5 + 0.5, t); K.push(Plant[l.plant]); }
      if (i) for (const o of [base - 3, base - 2]) I.push(o, o + 1, o + 3, o + 1, o + 4, o + 3);
      r += Math.cos(a) * (len / l.steps); y += Math.sin(a) * (len / l.steps);
      a -= (0.9 + rise * 1.1) / l.steps;
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(P), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(N), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(T), 2)); g.setAttribute('aCell', new BufferAttribute(new Float32Array(K), 1));
  g.setIndex(I);
  return g;
}

export function makeFronds(geo: BufferGeometry, at: Matrix4[], tints: V3[]): InstancedMesh {
  const mesh = new InstancedMesh(geo, plantMaterial('fronds'), at.length), c = new Color();
  at.forEach((m, i) => { mesh.setMatrixAt(i, m); mesh.setColorAt(i, c.setRGB(...tints[i]!)); });
  mesh.computeBoundingSphere();
  mesh.receiveShadow = true; mesh.name = 'fronds';
  return mesh;
}
