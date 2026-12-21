import { BufferAttribute, BufferGeometry, DataTexture, DataUtils, HalfFloatType, InstancedBufferAttribute, InstancedBufferGeometry, LinearFilter, Mesh, MeshLambertMaterial, RGBAFormat, ShaderMaterial, DoubleSide } from 'three';
import { GLSL_WORLD, U } from './uniforms.ts';
import { quality } from './quality.ts';
import { rng } from './noise.ts';
import { hex } from './kit.ts';

/** Ground described by functions, baked once into a map that grass, water and shaders all read. */
export interface Ground {
  /** Half-width of the square of land, in metres, centred on the origin. */
  half: number;
  height(x: number, z: number): number;
  /** 0 to 1 each: grass, worn path, paving stone, damp or sandy shore. */
  cover(x: number, z: number, y: number): [grass: number, path: number, stone: number, shore: number];
}

export interface Land { mesh: Mesh; map: DataTexture; cover: DataTexture; height(x: number, z: number): number; half: number }

export const landUniforms = { uLandMap: { value: null as DataTexture | null }, uCoverMap: { value: null as DataTexture | null }, uLandHalf: { value: 1 } };

export function makeLand(ground: Ground, cells = 512, waterY = 0): Land {
  const { half } = ground, n = cells + 1, H = new Float32Array(n * n), step = (half * 2) / cells;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) H[j * n + i] = ground.height(-half + i * step, -half + j * step);
  const height = (x: number, z: number) => {
    const u = Math.min(cells - 0.001, Math.max(0, (x + half) / step)), v = Math.min(cells - 0.001, Math.max(0, (z + half) / step));
    const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, o = j * n + i;
    return (H[o]! * (1 - a) + H[o + 1]! * a) * (1 - b) + (H[o + n]! * (1 - a) + H[o + n + 1]! * a) * b;
  };
  const map = new Uint16Array(n * n * 4), cov = new Uint8Array(n * n * 4);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const o = j * n + i, x = -half + i * step, z = -half + j * step, y = H[o]!;
    const l = H[j * n + Math.max(0, i - 1)]!, r = H[j * n + Math.min(cells, i + 1)]!, d = H[Math.max(0, j - 1) * n + i]!, u = H[Math.min(cells, j + 1) * n + i]!;
    const nx = l - r, ny = step * 2, nz = d - u, len = Math.hypot(nx, ny, nz);
    map.set([y, nx / len, nz / len, 1].map(DataUtils.toHalfFloat), o * 4);
    const c = ground.cover(x, z, y);
    cov.set(c.map((q) => Math.round(Math.min(1, Math.max(0, q)) * 255)), o * 4);
  }
  // Half floats: many phones cannot smooth full ones.
  const tex = (data: Uint16Array<ArrayBuffer> | Uint8Array<ArrayBuffer>) => {
    const t = data instanceof Uint16Array ? new DataTexture(data, n, n, RGBAFormat, HalfFloatType) : new DataTexture(data, n, n, RGBAFormat);
    t.magFilter = t.minFilter = LinearFilter; t.needsUpdate = true;
    return t;
  };
  const mapTex = tex(map), covTex = tex(cov);
  landUniforms.uLandMap.value = mapTex; landUniforms.uCoverMap.value = covTex; landUniforms.uLandHalf.value = half;
  // The mesh is coarser than the map. Shading reads the map, so nobody can tell.
  const m = quality.land, w = m + 1, P = new Float32Array(w * w * 3), N = new Float32Array(w * w * 3), idx: number[] = [], big = (half * 2) / m;
  for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) {
    const o = j * w + i, x = -half + i * big, z = -half + j * big, e = step;
    P.set([x, height(x, z), z], o * 3);
    const nx = height(x - e, z) - height(x + e, z), nz = height(x, z - e) - height(x, z + e), l = Math.hypot(nx, 2 * e, nz);
    N.set([nx / l, (2 * e) / l, nz / l], o * 3);
    if (i < m && j < m) { if ((i + j) % 2) idx.push(o, o + w, o + 1, o + 1, o + w, o + w + 1); else idx.push(o, o + w, o + w + 1, o, o + w + 1, o + 1); }
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(P, 3));
  geo.setAttribute('normal', new BufferAttribute(N, 3));
  geo.setIndex(new BufferAttribute(new Uint32Array(idx), 1));
  const mesh = new Mesh(geo, groundMaterial(waterY));
  mesh.receiveShadow = true;
  mesh.name = 'land';
  return { mesh, map: mapTex, cover: covTex, height, half };
}

/** Colours of the ground, shared with the grass so blades melt into it at a distance. */
export const GROUND = { grassDark: '#3f6b2c', grassMid: '#6f9a37', grassLight: '#a9bf4f', earth: '#a37a52', earthDark: '#6f4c34', stone: '#9b978d', stoneDark: '#5d5f63', shore: '#c2a775', bed: '#5d6b4c' };

const GROUND_GLSL = /* glsl */ `
uniform sampler2D uLandMap, uCoverMap; uniform float uLandHalf;
vec2 landUv(vec2 xz) { float n = float(LAND_N); return ((xz + uLandHalf) / (2.0 * uLandHalf) * (n - 1.0) + 0.5) / n; }
vec3 grassTone(vec2 xz) {
  float a = texture2D(uDetail, xz * 0.0113).r, b = texture2D(uDetail, xz * 0.047 + 0.3).r;
  vec3 c = mix(GRASS_DARK, GRASS_MID, smoothstep(0.30, 0.62, a));
  return mix(c, GRASS_LIGHT, smoothstep(0.46, 0.76, b * 0.6 + a * 0.4) * 0.75);
}`;

const vec3 = (h: string) => `vec3(${hex(h).map((v) => v.toFixed(4)).join(', ')})`;
const groundDefines = (cells: number) => ({ LAND_N: cells + 1, GRASS_DARK: vec3(GROUND.grassDark), GRASS_MID: vec3(GROUND.grassMid), GRASS_LIGHT: vec3(GROUND.grassLight) });

function groundMaterial(waterY: number): MeshLambertMaterial {
  const m = new MeshLambertMaterial();
  m.defines = { ...(m.defines ?? {}), LAMPS: quality.lamps, ...groundDefines(512) };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U, landUniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWPos, vWN;').replace('#include <project_vertex>', 'vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz; vWN = normal;\n#include <project_vertex>');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${GLSL_WORLD}\n${GROUND_GLSL}\nvarying vec3 vWPos, vWN; vec3 gN; float gWet = 0.0;
        vec3 groundColor() {
          vec2 p = vWPos.xz; vec4 cv = texture2D(uCoverMap, landUv(p));
          vec4 big = texture2D(uDetail, p * 0.031), fine = texture2D(uDetail, p * 0.21), grit = texture2D(uDetail, p * 0.83);
          float rag = (fine.r - 0.5) * 0.75 + (grit.a - 0.5) * 0.35;
          vec3 c = grassTone(p) * (0.70 + 0.42 * fine.r);
          float h = fine.r * 0.4;
          vec3 earth = mix(${vec3(GROUND.earthDark)}, ${vec3(GROUND.earth)}, smoothstep(0.22, 0.72, fine.r * 0.6 + big.r * 0.4));
          earth *= 0.86 + 0.28 * grit.a;
          float path = smoothstep(0.34, 0.60, cv.g + rag * 0.55);
          c = mix(c, earth, path); h = mix(h, grit.a * 0.5 + fine.r * 0.5, path);
          // Flagstones: the cell channel gives rounded stones with mossy joints.
          vec4 st = texture2D(uDetail, p * 0.092 + (big.rg - 0.5) * 0.02);
          float face = smoothstep(0.05, 0.17, st.b);
          vec3 stone = mix(${vec3(GROUND.stoneDark)}, ${vec3(GROUND.stone)}, 0.35 + 0.65 * fine.r) * mix(vec3(0.9, 0.95, 1.06), vec3(1.1, 1.03, 0.92), big.a);
          vec3 joint = mix(earth * 0.55, grassTone(p) * 0.72, smoothstep(0.4, 0.62, big.r));
          float pav = smoothstep(0.36, 0.58, cv.b + rag * 0.30);
          c = mix(c, mix(joint, stone, face), pav); h = mix(h, face * 0.9 + grit.a * 0.12, pav);
          float steep = smoothstep(0.80, 0.62, vWN.y + (fine.r - 0.5) * 0.22);
          vec4 cl = texture2D(uDetail, vec2(p.x + p.y, vWPos.y * 1.6) * 0.12);
          c = mix(c, mix(${vec3('#5b5148')}, ${vec3('#a39682')}, cl.r) * (0.72 + 0.4 * cl.g), steep * (1.0 - pav));
          float shore = smoothstep(0.30, 0.62, cv.a + rag * 0.5);
          c = mix(c, ${vec3(GROUND.shore)} * (0.78 + 0.34 * grit.a), shore * (1.0 - pav));
          gWet = smoothstep(0.22, -0.02, vWPos.y - WATER_Y - (fine.r - 0.5) * 0.1);
          c = mix(c, c * vec3(0.46, 0.50, 0.50), gWet);
          float under = smoothstep(0.0, 2.2, WATER_Y - vWPos.y);
          c = mix(c, ${vec3(GROUND.bed)} * (0.6 + 0.6 * fine.r), under * 0.7);
          vec3 n = normalize(vWN);
          float near = 1.0 - smoothstep(8.0, 46.0, length(cameraPosition - vWPos));
          vec2 sl = (texture2D(uDetailN, p * 0.21).xy - 0.5) * 0.9 + (texture2D(uDetailN, p * 0.83).xy - 0.5) * 0.55 * (path + pav * 0.4);
          gN = normalize(n - vec3(sl.x, 0.0, sl.y) * near);
          return c;
        }`)
      .replace('#include <lights_lambert_pars_fragment>', `
        varying vec3 vViewPosition; struct LambertMaterial { vec3 diffuseColor; float specularStrength; };
        void RE_Direct_G(const in IncidentLight l, const in vec3 gp, const in vec3 gn, const in vec3 gv, const in vec3 cc, const in LambertMaterial m, inout ReflectedLight r) {
          vec2 g = vWPos.xz - uSunDir.xz / max(uSunDir.y, 0.25) * vWPos.y;
          float gobo = texture2D(uDetail, g * 0.021 + uTime * 0.0016).r * 0.65 + texture2D(uDetail, g * 0.083 - uTime * 0.0034).r * 0.35;
          r.directDiffuse += paintRamp(dot(gn, l.direction)) * mix(0.34, 1.0, smoothstep(0.34, 0.60, gobo)) * l.color * BRDF_Lambert(m.diffuseColor);
        }
        void RE_Indirect_G(const in vec3 i, const in vec3 gp, const in vec3 gn, const in vec3 gv, const in vec3 cc, const in LambertMaterial m, inout ReflectedLight r) { r.indirectDiffuse += i * BRDF_Lambert(m.diffuseColor); }
        #define RE_Direct RE_Direct_G
        #define RE_IndirectDiffuse RE_Indirect_G`)
      .replace('#include <color_fragment>', 'diffuseColor.rgb = groundColor();')
      .replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(gN, 0.0)).xyz);')
      .replace('vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;', `
        vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + diffuseColor.rgb * lampLight(vWPos + vec3(0.0, 0.15, 0.0), gN);
        if (vWPos.y < WATER_Y) { // sunlight broken by ripples, dancing on the bed
          vec2 q = vWPos.xz * 0.16; float k = min(texture2D(uDetail, q + uTime * 0.013).b, texture2D(uDetail, q * 1.31 - uTime * 0.011).b);
          outgoingLight += diffuseColor.rgb * uSunCol * smoothstep(0.15, 0.0, k) * 0.45 * smoothstep(-2.6, -0.1, vWPos.y - WATER_Y); }`)
      .replace('#include <fog_fragment>', 'gl_FragColor.rgb = air(gl_FragColor.rgb, vWPos, cameraPosition);');
  };
  m.defines.WATER_Y = waterY.toFixed(3);
  m.customProgramCacheKey = () => 'ground';
  return m;
}

/** Grass that follows you: the same blades wrap around the player forever, so it costs the CPU nothing. */
export function makeGrass(span = 58, count: number = quality.grass, cells = 512): Mesh {
  const g = new InstancedBufferGeometry(), rand = rng(3);
  const P: number[] = [], I: number[] = [];
  for (let s = 0; s < 4; s++) { const t = s / 4; P.push(-1 + t * 0.6, t, 0, 1 - t * 0.6, t, 0); }
  P.push(0, 1, 0);
  for (let s = 0; s < 3; s++) { const o = s * 2; I.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); }
  I.push(6, 7, 8);
  g.setAttribute('position', new BufferAttribute(new Float32Array(P), 3));
  g.setIndex(I);
  const seat = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    // Clumps: most blades sit near a tuft centre.
    const tuft = Math.floor(i / 7), q = rng(tuft * 7919 + 11), cx = q() * span, cz = q() * span, a = rand() * 6.283, d = Math.pow(rand(), 0.7) * 0.42;
    seat.set([cx + Math.cos(a) * d, cz + Math.sin(a) * d, rand(), rand()], i * 4);
  }
  g.setAttribute('aSeat', new InstancedBufferAttribute(seat, 4));
  g.instanceCount = count;
  const m = new ShaderMaterial({
    side: DoubleSide, uniforms: { ...U, ...landUniforms, uSpan: { value: span }, uFocus: { value: U.uPlayer.value } }, defines: { LAMPS: quality.lamps, ...groundDefines(cells) },
    vertexShader: `${GLSL_WORLD}\n${GROUND_GLSL}
      attribute vec4 aSeat; uniform float uSpan; uniform vec3 uFocus; varying vec3 vW, vN, vC; varying float vT;
      void main() {
        vec2 c = cameraPosition.xz - vec2(viewMatrix[0][2], viewMatrix[2][2]) * uSpan * 0.34;
        vec2 xz = mod(aSeat.xy - c + uSpan * 0.5, uSpan) - uSpan * 0.5 + c;
        vec4 land = texture2D(uLandMap, landUv(xz)), cv = texture2D(uCoverMap, landUv(xz));
        float edge = 1.0 - smoothstep(0.34, 0.5, length(xz - c) / uSpan);
        float patchy = texture2D(uDetail, xz * 0.05).r;
        float keep = step(aSeat.w, cv.r * (0.35 + 1.05 * patchy)) * edge;
        float tall = (0.13 + 0.27 * aSeat.z * (0.5 + patchy)) * keep;
        float t = position.y, yaw = aSeat.z * 40.0;
        vec2 side = vec2(cos(yaw), sin(yaw)), lean = vec2(-side.y, side.x) * (0.25 + 0.45 * aSeat.w);
        float gust = sin(uTime * 1.1 + xz.x * 0.21 + xz.y * 0.17) * 0.5 + 0.5;
        lean += uWind.xy * (gust * 0.75 + 0.22 * sin(uTime * 4.1 + aSeat.z * 30.0)) * uWind.z;
        vec2 away = xz - uFocus.xz; float push = (1.0 - smoothstep(0.25, 1.05, length(away))) * step(abs(land.x - uFocus.y), 1.2);
        lean += normalize(away + 0.001) * push * 2.2;
        float w = 0.015 + 0.011 * aSeat.w + 0.0011 * distance(xz, cameraPosition.xz);
        vec3 p = vec3(xz.x, land.x, xz.y);
        p.xz += side * position.x * w + lean * tall * t * t;
        p.y += tall * t * (1.0 - 0.45 * push) - 0.02;
        vec3 n = normalize(vec3(land.y, sqrt(max(0.0, 1.0 - land.y * land.y - land.z * land.z)), land.z) + vec3(side.x, 0.0, side.y) * position.x * 0.28);
        vW = p; vN = n; vT = t;
        vC = grassTone(xz) * mix(vec3(0.92, 1.0, 0.9), vec3(1.16, 1.08, 0.86), aSeat.w);
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: `${GLSL_WORLD} varying vec3 vW, vN, vC; varying float vT;
      void main() {
        vec3 n = normalize(vN), v = normalize(cameraPosition - vW);
        vec2 g = vW.xz - uSunDir.xz / max(uSunDir.y, 0.25) * vW.y;
        float gobo = texture2D(uDetail, g * 0.021 + uTime * 0.0016).r * 0.65 + texture2D(uDetail, g * 0.083 - uTime * 0.0034).r * 0.35;
        float sun = paintRamp(dot(n, uSunDir)) * mix(0.34, 1.0, smoothstep(0.34, 0.60, gobo));
        vec3 base = vC * mix(0.66, 1.32, vT);
        vec3 c = base * (uSunCol * sun * 0.31 + mix(uFogCol, uSkyTop, 0.5) * 0.46);
        c += vC * vec3(1.2, 1.15, 0.4) * uSunCol * pow(max(dot(-v, uSunDir), 0.0), 4.0) * vT * 0.34;
        c += base * lampLight(vW, n);
        gl_FragColor = vec4(air(c, vW, cameraPosition), 1.0);
      }`,
  });
  const mesh = new Mesh(g, m);
  mesh.frustumCulled = false;
  mesh.name = 'grass';
  return mesh;
}

