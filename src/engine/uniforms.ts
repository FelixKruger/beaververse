import { BufferGeometry, BufferAttribute } from 'three';
import { ready } from './ready.ts';
import { Color, DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, RGBAFormat, Vector2, Vector3, Vector4 } from 'three';
import { fbm, noise3 } from './noise.ts';

export const MAX_LAMPS = 14;

/** Uniform objects shared by every material, so the whole world changes light together. */
export const U = {
  uTime: { value: 0 },
  uAurora: { value: 0 },
  uSunDir: { value: new Vector3(0.5, 0.4, 0.3).normalize() },
  uSunCol: { value: new Color(1, 0.8, 0.6) },
  uSkyTop: { value: new Color(0.2, 0.4, 0.8) },
  uSkyMid: { value: new Color(0.6, 0.7, 0.8) },
  uSkyLow: { value: new Color(1, 0.8, 0.6) },
  uFogCol: { value: new Color(0.6, 0.7, 0.75) },
  uGlowCol: { value: new Color(1, 0.75, 0.45) },
  /** density, mist height, mist falloff, mist amount */
  uFog: { value: new Vector4(0.006, 0, 0.12, 0.35) },
  uRimCol: { value: new Color(0.5, 0.6, 0.8) },
  uNight: { value: 0 },
  uLampPower: { value: 1 },
  /** Sweeps 0 to 1 to light the town in order. A lamp is on once this passes its phase. */
  uIgnite: { value: 1 },
  uLamp: { value: Array.from({ length: MAX_LAMPS }, () => new Vector4(0, -999, 0, 1)) },
  uLampCol: { value: Array.from({ length: MAX_LAMPS }, () => new Vector3()) },
  /** direction x, direction z, strength, gust phase */
  uWind: { value: new Vector4(0.8, 0.6, 0.5, 0) },
  uPlayer: { value: new Vector3(0, -999, 0) },
  /** Paws of those who are bigger than the valley: x, z, how wide, and how hard they press. */
  uPaw: { value: Array.from({ length: 3 }, () => new Vector4(0, 0, 1, 0)) },
  /** Somebody up there is blowing: x and z of the mouth, which way (0 is south, positive east), and how far the front of the breath has come. Below 0 there is none. */
  uGust: { value: new Vector4(0, 0, 0, -1) },
  uDetail: { value: null as DataTexture | null },
  /** Slopes of the detail texture: RG for soft noise, BA for brush strokes. */
  uDetailN: { value: null as DataTexture | null },
  uRes: { value: new Vector2(1, 1) },
};

/** One tiling texture carries all surface detail: R soft noise, G brush strokes, B cells, A fine grain. */
export function sculptDetail(size = 256): BufferGeometry {
  const data = new Uint8Array(size * size * 4);
  const cells: [number, number][] = [];
  const grid = 10;
  for (let j = 0; j < grid; j++) for (let i = 0; i < grid; i++) cells.push([(i + noise3(i, j, 91)) / grid, (j + noise3(i, j, 47)) / grid]);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size, v = y / size, o = (y * size + x) * 4;
      const soft = fbm(u * 6, v * 6, 3, 5, 6);
      const strokes = 0.62 * noise3(u * 5, v * 48, 7, 0) + 0.38 * noise3(u * 11, v * 96, 21, 0);
      const wrapped = 0.62 * noise3(u * 5 - 5, v * 48, 7, 0) + 0.38 * noise3(u * 11 - 11, v * 96, 21, 0);
      const seam = Math.max(0, (u - 0.85) / 0.15);
      let near = 9, second = 9;
      const gx = Math.floor(u * grid), gy = Math.floor(v * grid);
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        const ci = gx + di, cj = gy + dj;
        const c = cells[((cj + grid) % grid) * grid + ((ci + grid) % grid)]!;
        const px = c[0] + Math.floor(ci / grid) - u, py = c[1] + Math.floor(cj / grid) - v;
        const d = Math.hypot(px, py) * grid;
        if (d < near) { second = near; near = d; } else if (d < second) second = d;
      }
      const grain = fbm(u * 40, v * 40, 11, 2, 40);
      data[o] = soft * 255;
      data[o + 1] = (strokes * (1 - seam) + wrapped * seam) * 255;
      data[o + 2] = Math.min(1, second - near) * 255;
      data[o + 3] = grain * 255;
    }
  }
  const slopes = new Uint8Array(size * size * 4);
  const at = (x: number, y: number, ch: number) => data[(((y + size) % size) * size + ((x + size) % size)) * 4 + ch]!;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const o = (y * size + x) * 4;
    for (const [ch, k, gain] of [[0, 0, 5], [1, 2, 2.2]] as const) {
      slopes[o + k] = 127.5 + Math.max(-127, Math.min(127, (at(x + 1, y, ch) - at(x - 1, y, ch)) * gain));
      slopes[o + k + 1] = 127.5 + Math.max(-127, Math.min(127, (at(x, y + 1, ch) - at(x, y - 1, ch)) * gain));
    }
  }
  const geo = new BufferGeometry();
  geo.setAttribute('data', new BufferAttribute(data,4));geo.setAttribute('slopes', new BufferAttribute(slopes,4));return geo;
}
export function makeDetailTextures(size = 256): void {
  const baked = ready('detail', () => sculptDetail(size));
  const data = baked.getAttribute('data').array as Uint8Array<ArrayBuffer>, slopes = baked.getAttribute('slopes').array as Uint8Array<ArrayBuffer>;
  const tex = (d: Uint8Array<ArrayBuffer>) => {
    const t = new DataTexture(d, size, size, RGBAFormat);
    t.wrapS = t.wrapT = RepeatWrapping;
    t.magFilter = LinearFilter;
    t.minFilter = LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = 8;
    t.needsUpdate = true;
    return t;
  };
  U.uDetail.value = tex(data);
  U.uDetailN.value = tex(slopes);
}

/** GLSL shared by every shader in the world: air, lamps and the painted light ramp. */
export const GLSL_WORLD = /* glsl */ `
uniform float uTime, uNight, uLampPower, uIgnite;
uniform vec3 uSunDir, uSunCol, uSkyTop, uSkyMid, uSkyLow, uFogCol, uGlowCol, uRimCol, uPlayer;
uniform vec4 uFog, uWind;
uniform vec4 uLamp[LAMPS];
uniform vec3 uLampCol[LAMPS];
uniform sampler2D uDetail, uDetailN;
uniform vec4 uPaw[3], uGust;
// How anything rooted at p gives way to a paw or to a breath: sideways for every metre of its height, and in z how far it is pressed down.
vec3 pressed(vec2 p) {
  vec3 s = vec3(0.0);
  for (int i = 0; i < 3; i++) {
    vec4 w = uPaw[i]; if (w.w < 0.002) continue;
    vec2 d = p - w.xy; float l = length(d), k = w.w * (1.0 - smoothstep(w.z * 0.3, w.z * 1.9, l));
    s += vec3(d / max(l, 0.6) * k * 1.15, k);
  }
  if (uGust.w >= 0.0) {
    vec2 d = p - uGust.xy; float l = length(d), aim = dot(d / max(l, 1.0), vec2(sin(uGust.z), cos(uGust.z))), off = l - uGust.w;
    float wave = exp(-off * off / 2600.0) + 0.42 * smoothstep(0.0, -60.0, off) * (1.0 - smoothstep(-60.0, -340.0, off)) * (0.75 + 0.25 * sin(l * 0.09 - uTime * 9.0));
    s.xy += d / max(l, 1.0) * wave * smoothstep(0.62, 0.9, aim) * 0.95;
  }
  return s;
}
// Bend a leaf over and it shows its pale side. A breath runs through the woods as a bright wave, and a paw stands in a ring of light.
vec3 turned(vec3 c, vec2 p) {
  vec3 s = pressed(p);
  float day = max(max(uSkyMid.r, uSkyMid.g), uSkyMid.b);
  return mix(c, c * 1.55 + vec3(0.21, 0.23, 0.13) * (0.3 + 0.7 * day), 0.85 * smoothstep(0.10, 0.80, length(s.xy)));
}

vec3 skyColor(vec3 d) {
  float h = clamp(d.y, -0.08, 1.0);
  vec3 c = mix(uSkyLow, uSkyMid, smoothstep(-0.04, 0.24, h));
  c = mix(c, uSkyTop, smoothstep(0.14, 0.78, h));
  float s = max(dot(d, uSunDir), 0.0);
  c += uGlowCol * (0.42 * pow(s, 5.0) + 0.5 * pow(s, 42.0)) * (1.0 - 0.6 * uNight);
  return c;
}
float sunlight(vec3 p) {
  vec2 shadow = p.xz + (178.-p.y)*uSunDir.xz/max(.25,uSunDir.y);
  float bank = texture2D(uDetail,(shadow-uTime*vec2(1.65,.54))*.0026).r;
  return 1.-.38*smoothstep(.48,.64,bank);
}
vec3 air(vec3 col, vec3 wpos, vec3 cam) {
  vec3 v = wpos - cam;
  float dist = length(v);
  vec3 dir = v / max(dist, 0.001);
  // Long sight lines above the mist keep a little contrast, even at dusk.
  float height = smoothstep(3.0, 44.0, max(wpos.y, cam.y) - uFog.y);
  float reach = mix(0.76, 0.40, height);
  float far = 1.0 - exp(-pow(dist * uFog.x * reach, 1.13));
  float a0 = max(cam.y - uFog.y, 0.0) * uFog.z;
  float a1 = max(wpos.y - uFog.y, 0.0) * uFog.z;
  float low = abs(a1-a0) < 0.001 ? exp(-a0) : (exp(-a0)-exp(-a1))/(a1-a0);
  float mist = uFog.w * low * (1.0 - exp(-dist * 0.022));
  float wisps = texture2D(uDetail, wpos.xz * 0.006 + uTime * vec2(0.0016, 0.0009)).r;
  mist *= 0.45 + 1.1 * wisps;
  float a = clamp(far + mist * (1.0 - far), 0.0, 1.0);
  float s = pow(max(dot(dir, uSunDir), 0.0), 6.0);
  vec3 f = mix(uFogCol, uGlowCol, s * 0.62 * (1.0 - 0.5 * uNight));
  f = mix(f, skyColor(vec3(dir.x, max(dir.y, 0.11), dir.z)), smoothstep(0.55, 1.0, far));
  return mix(col, f, a);
}
vec3 lampLight(vec3 p, vec3 n) {
  vec3 sum = vec3(0.0);
  for (int i = 0; i < LAMPS; i++) {
    vec3 d = uLamp[i].xyz - p;
    float r = uLamp[i].w;
    float k = length(d) / r;
    if (k >= 1.0) continue;
    float fall = 1.0 - k * k;
    fall = fall * fall / (1.0 + 7.0 * k * k);
    float ndl = dot(n, d / max(length(d), 0.001)) * 0.62 + 0.38;
    sum += uLampCol[i] * fall * max(ndl, 0.0);
  }
  return sum * uLampPower;
}
float paintRamp(float d) {
  float w = clamp((d + 0.18) / 1.18, 0.0, 1.0);
  return mix(w, smoothstep(0.08, 0.62, w), 0.55);
}
`;

export const worldUniforms = () => ({ ...U });
