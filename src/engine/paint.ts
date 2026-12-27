import { DoubleSide, FrontSide, MeshLambertMaterial } from 'three';
import { GLSL_WORLD, U } from './uniforms.ts';
import { quality } from './quality.ts';

/** What a surface is made of. Stored per vertex, so one material and one draw call can hold a whole house. */
export const Kind = { plain: 0, wood: 1, stone: 2, shingle: 3, cloth: 4, glow: 5, fur: 6, leaf: 7, brass: 8, bark: 9, skin: 10, wet: 11 } as const;
export type KindName = keyof typeof Kind;

const VERT_PARS = /* glsl */ `
attribute vec4 aSurf; // kind, moss, glow, ignite phase
varying vec4 vSurf;
varying vec3 vWPos;
varying vec3 vWNrm;
varying vec3 vOPos;
varying vec2 vPUv;
uniform float uTime;
uniform vec4 uWind;
#ifdef SWAY
vec3 sway(vec3 p, float amount) {
  float g = sin(uTime * 0.7 + p.x * 0.11 + p.z * 0.13) * 0.5 + 0.5;
  float f = sin(uTime * 2.3 + p.x * 0.9 + p.y * 0.7) * 0.35 + sin(uTime * 3.7 + p.z * 1.3) * 0.2;
  return vec3(uWind.x, 0.0, uWind.y) * (g + f) * uWind.z * amount;
}
#endif
`;

const VERT_WORLD = /* glsl */ `
vSurf = aSurf;
vPUv = uv;
vOPos = position;
vec4 paintW = vec4(transformed, 1.0);
vec3 paintN = objectNormal;
#ifdef USE_INSTANCING
  paintW = instanceMatrix * paintW;
  paintN = mat3(instanceMatrix) * paintN;
#endif
paintW = modelMatrix * paintW;
vWPos = paintW.xyz;
vWNrm = normalize(mat3(modelMatrix) * paintN);
`;

const FRAG_PARS = /* glsl */ `
varying vec4 vSurf;
varying vec3 vWPos;
varying vec3 vWNrm;
varying vec3 vOPos;
varying vec2 vPUv;
uniform float uFlash;
vec3 paintWorldN;
float paintGloss = 0.0;
vec3 paintGlow = vec3(0.0);

vec4 tri(vec3 p, vec3 n) {
  vec3 w = pow(abs(n), vec3(4.0));
  w /= (w.x + w.y + w.z);
  return texture2D(uDetail, p.zy) * w.x + texture2D(uDetail, p.xz) * w.y + texture2D(uDetail, p.xy) * w.z;
}
// Relief from stored slopes, projected along each axis. No screen derivatives, so it never turns to grit.
vec3 triSlope(vec3 p, vec3 n) {
  vec3 w = pow(abs(n), vec3(4.0));
  w /= (w.x + w.y + w.z);
  vec2 a = texture2D(uDetailN, p.zy).xy - 0.5, b = texture2D(uDetailN, p.xz).xy - 0.5, c = texture2D(uDetailN, p.xy).xy - 0.5;
  return vec3(b.x, 0.0, b.y) * w.y + vec3(0.0, a.y, a.x) * w.x + vec3(c.x, c.y, 0.0) * w.z;
}
vec3 grainSlope(vec2 uv, vec2 scale) {
  vec2 s = texture2D(uDetailN, uv * scale).zw - 0.5;
  vec3 dx = dFdx(vWPos), dy = dFdy(vWPos); vec2 ux = dFdx(uv), uy = dFdy(uv);
  float det = ux.x * uy.y - uy.x * ux.y;
  if (abs(det) < 1e-12) return vec3(0.0);
  vec3 T = normalize((dx * uy.y - dy * ux.y) * sign(det)), B = normalize((dy * ux.x - dx * uy.x) * sign(det));
  return T * s.x * 0.4 + B * s.y;
}
vec3 paintSurface(vec3 base) {
  vec3 n = normalize(vWNrm);
  if (!gl_FrontFacing) n = -n;
  int kind = int(vSurf.x + 0.5);
  vec3 dp = DETAIL_POS;
  float dist = length(cameraPosition - vWPos);
  float near = 1.0 - smoothstep(10.0, 55.0, dist);
  float h = 0.5;
  vec3 slope = vec3(0.0);
  vec3 c = base;
  vec4 big = tri(dp * 0.05, n);
  if (kind == 1) {
    vec4 a = texture2D(uDetail, vPUv * vec2(0.22, 1.15));
    vec4 b = texture2D(uDetail, vPUv * vec2(0.6, 3.4) + 0.37);
    h = a.g * 0.65 + b.g * 0.35;
    float groove = smoothstep(0.42, 0.24, h);
    c *= mix(vec3(0.80, 0.77, 0.80), vec3(1.16, 1.12, 1.03), smoothstep(0.25, 0.72, h));
    c *= 1.0 - 0.34 * groove * near;
    if (near > 0.02) slope = grainSlope(vPUv, vec2(0.22, 1.15)) * 0.9;
    paintGloss = 0.10;
  } else if (kind == 2) {
    vec4 a = tri(dp * 0.33, n);
    vec4 b = tri(dp * 1.15, n);
    h = a.r * 0.6 + b.a * 0.2 + smoothstep(0.02, 0.24, a.b) * 0.2;
    c *= mix(vec3(0.76, 0.79, 0.90), vec3(1.18, 1.13, 1.04), a.r);
    c *= 0.86 + 0.22 * smoothstep(0.0, 0.2, a.b);
    slope = triSlope(dp * 0.33, n) * 1.3 + triSlope(dp * 1.15, n) * 0.5;
  } else if (kind == 3) {
    vec4 a = texture2D(uDetail, vPUv * vec2(1.1, 0.35).yx);
    h = a.g;
    c *= mix(vec3(0.74, 0.72, 0.80), vec3(1.2, 1.14, 1.0), a.g);
  } else if (kind == 4) {
    float weave = sin(vPUv.x * 190.0) * sin(vPUv.y * 190.0);
    c *= 0.94 + 0.13 * big.r + 0.035 * weave * near;
  } else if (kind == 5) {
    float on = smoothstep(vSurf.w, vSurf.w + 0.035, uIgnite * 1.05);
    float flick = 0.9 + 0.1 * sin(uTime * 2.1 + vSurf.w * 91.0 + vWPos.x) * sin(uTime * 3.3 + vWPos.z);
    float spread = 0.72 + 0.5 * texture2D(uDetail, vPUv * 0.7 + vSurf.w).r;
    paintGlow = base * vSurf.z * on * flick * spread * uLampPower;
    c = mix(vec3(0.05, 0.055, 0.075), base * 0.35, on);
  } else if (kind == 6) {
    vec4 a = tri(dp * vec3(1.7, 0.55, 1.7), n);
    vec4 b = tri(dp * vec3(5.6, 1.5, 5.6), n);
    h = b.r;
    slope = triSlope(dp * vec3(5.6, 1.5, 5.6), n) * 0.55;
    c *= mix(vec3(0.84, 0.80, 0.80), vec3(1.14, 1.10, 1.04), a.r * 0.6 + b.r * 0.4);
  } else if (kind == 7) {
    vec4 a = tri(dp * 0.5, n);
    h = a.r;
    c *= mix(vec3(0.72, 0.80, 0.74), vec3(1.24, 1.16, 0.92), a.r);
  } else if (kind == 8) {
    c *= 0.85 + 0.3 * big.r;
    paintGloss = 1.0;
  } else if (kind == 9) {
    vec4 a = tri(dp * vec3(0.42, 0.085, 0.42), n);
    vec4 b = tri(dp * vec3(1.35, 0.26, 1.35), n);
    h = a.r * 0.62 + b.r * 0.38;
    float crack = smoothstep(0.47, 0.30, h);
    c *= mix(vec3(0.70, 0.66, 0.74), vec3(1.26, 1.18, 1.03), smoothstep(0.25, 0.75, h));
    c *= 1.0 - 0.42 * crack;
    slope = triSlope(dp * vec3(0.42, 0.085, 0.42), n) * 1.8 + triSlope(dp * vec3(1.35, 0.26, 1.35), n) * 0.7;
  } else if (kind == 10) {
    c *= 0.96 + 0.08 * big.r;
    paintGloss = 0.35;
  } else if (kind == 11) {
    vec4 a = tri(dp * 0.4, n);
    h = a.r;
    c *= 0.6 + 0.3 * a.r;
    paintGloss = 0.8;
  } else {
    c *= 0.92 + 0.16 * big.r;
  }
  if (vSurf.y > 0.01) {
    vec4 m = tri(dp * 0.21, n);
    float mossy = smoothstep(0.42, 0.80, n.y * 0.72 + (m.r - 0.5) * 1.25 + vSurf.y * 0.34) * min(vSurf.y * 1.4, 1.0);
    vec3 mc = mix(vec3(0.098, 0.165, 0.040), vec3(0.330, 0.420, 0.095), smoothstep(0.25, 0.75, tri(dp * 0.9, n).r));
    c = mix(c, mc, mossy);
    slope = mix(slope, triSlope(dp * 1.8, n) * 1.4, mossy);
    paintGloss *= 1.0 - mossy;
  }
  // Big slow drift in hue is what stops generated surfaces looking stamped.
  c *= mix(vec3(0.93, 0.96, 1.06), vec3(1.07, 1.03, 0.94), big.r);
  paintWorldN = normalize(n - slope * BUMP * near);
  return c;
}
`;

const RAMPED_LAMBERT = /* glsl */ `
varying vec3 vViewPosition;
struct LambertMaterial { vec3 diffuseColor; float specularStrength; };
void RE_Direct_Lambert(const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in LambertMaterial material, inout ReflectedLight reflectedLight) {
  float d = paintRamp(dot(geometryNormal, directLight.direction));
  // Leaf shade drifting over everything, projected along the sun so it moves over walls and fur alike.
  vec2 g = vWPos.xz - uSunDir.xz / max(uSunDir.y, 0.25) * vWPos.y;
  float gobo = texture2D(uDetail, g * 0.021 + uTime * 0.0016).r * 0.65 + texture2D(uDetail, g * 0.083 - uTime * 0.0034).r * 0.35;
  float shade = sunlight(vWPos) * mix(1.0, smoothstep(0.34, 0.60, gobo), GOBO);
  reflectedLight.directDiffuse += d * shade * directLight.color * BRDF_Lambert(material.diffuseColor);
  if (paintGloss > 0.0) {
    vec3 hv = normalize(directLight.direction + geometryViewDir);
    reflectedLight.directDiffuse += directLight.color * shade * paintGloss * 0.16 * pow(max(dot(geometryNormal, hv), 0.0), mix(14.0, 60.0, paintGloss));
  }
}
void RE_IndirectDiffuse_Lambert(const in vec3 irradiance, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in LambertMaterial material, inout ReflectedLight reflectedLight) {
  reflectedLight.indirectDiffuse += irradiance * BRDF_Lambert(material.diffuseColor);
}
#define RE_Direct RE_Direct_Lambert
#define RE_IndirectDiffuse RE_IndirectDiffuse_Lambert
`;

export interface PaintOptions {
  /** Detail sticks to the model, for anything that moves or bends. */
  local?: boolean;
  /** Bends in the wind by this many metres, scaled by vertex height. */
  sway?: number;
  doubleSided?: boolean;
  bump?: number;
  /** How strongly drifting leaf shade shows. */
  gobo?: number;
  transparent?: boolean;
}

const cache = new Map<string, MeshLambertMaterial>();

/** The one material almost everything uses. Colour comes from vertices, character from `aSurf`. */
/** `crowd` for an InstancedMesh: it needs another shader, and one paint for both would have to look that up again at every change. */
export function paint(options: PaintOptions = {}, crowd = false): MeshLambertMaterial {
  const key = JSON.stringify(options) + (crowd ? ' crowd' : '');
  const hit = cache.get(key);
  if (hit) return hit;
  const m = makePaint(options);
  cache.set(key, m);
  return m;
}

export function makePaint(options: PaintOptions = {}): MeshLambertMaterial {
  const { local = false, sway = 0, doubleSided = false, bump = 1, gobo = 0.62, transparent = false } = options;
  const m = new MeshLambertMaterial({ vertexColors: true, side: doubleSided ? DoubleSide : FrontSide, transparent });
  m.userData.flash = { value: 0 };
  m.defines = { ...(m.defines ?? {}), LAMPS: quality.lamps, BUMP: bump.toFixed(4), GOBO: gobo.toFixed(3), DETAIL_POS: local ? 'vOPos' : 'vWPos' };
  if (sway) m.defines.SWAY = '';
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U, { uFlash: m.userData.flash });
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\n${VERT_PARS}`)
      .replace('#include <project_vertex>', `${sway ? `
        #ifdef USE_INSTANCING
          vec3 swayAt = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
        #else
          vec3 swayAt = (modelMatrix * vec4(position, 1.0)).xyz;
        #endif
        transformed += sway(swayAt + position * 0.3, ${sway.toFixed(3)} * max(position.y, 0.0));` : ''}
        ${VERT_WORLD}
        #include <project_vertex>`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${GLSL_WORLD}\n${FRAG_PARS}`)
      .replace('#include <lights_lambert_pars_fragment>', RAMPED_LAMBERT)
      .replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb = paintSurface(diffuseColor.rgb);')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n normal = normalize((viewMatrix * vec4(paintWorldN, 0.0)).xyz);')
      .replace('vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;', `
        vec3 toCam = normalize(cameraPosition - vWPos);
        float edge = pow(1.0 - max(dot(paintWorldN, toCam), 0.0), 3.0);
        vec3 rim = uRimCol * edge * (0.35 + 0.65 * max(paintWorldN.y, 0.0));
        vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance
          + diffuseColor.rgb * lampLight(vWPos, paintWorldN)
          + rim * (diffuseColor.rgb * 0.75 + 0.05) + paintGlow + diffuseColor.rgb * uFlash;`)
      .replace('#include <fog_fragment>', 'gl_FragColor.rgb = air(gl_FragColor.rgb, vWPos, cameraPosition);');
  };
  m.customProgramCacheKey = () => `paint${sway}`;
  return m;
}
