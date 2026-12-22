// Weather with a direction you can feel. One clock drives every drop and every ring on the water, so turning the
// direction round turns time round: drops slow, hang as round beads, and go back the way they came.
import { AdditiveBlending, BufferAttribute, Color, DoubleSide, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, NormalBlending, ShaderMaterial, SphereGeometry, BackSide, Vector2, Vector3, Vector4 } from 'three';
import type { PerspectiveCamera } from 'three';
import type { Isle } from '../../shared/isle.ts';
import type { Lamp } from '../engine/stage.ts';
import { clamp, lerp, rng, smoothstep as ease } from '../engine/noise.ts';
import { quality } from '../engine/quality.ts';
import { GLSL_WORLD, U } from '../engine/uniforms.ts';
import { CELLS } from './ground.ts';
import type { IsleUniforms } from './ground.ts';
import type { Tones } from './tones.ts';

type What = Exclude<Isle['falls']['what'], 'nothing'>;
export const CLOUDS = 7;
const low = quality.land < 130;

/** cell in metres, seconds from sky to ground and from ground to sky, share of its life spent as a ring, how much ring, light of the ring */
const KINDS: Record<What, { cell: number; down: number; up: number; ring: number; strength: number; glow: number; reach: number; share: [number, number] }> = {
  rain: { cell: low ? 2.1 : 1.22, down: 2.1, up: 9.5, ring: 0.16, strength: 1, glow: 0, reach: 80, share: [0.08, 1] },
  leaves: { cell: low ? 4.6 : 3.1, down: 14, up: 17, ring: 0.05, strength: 0.35, glow: 0, reach: 84, share: [0.03, 1] },
  petals: { cell: low ? 3.2 : 2, down: 15, up: 18, ring: 0, strength: 0, glow: 0, reach: 84, share: [0.03, 1] },
  snow: { cell: low ? 2.6 : 1.55, down: 17, up: 19, ring: 0, strength: 0, glow: 0, reach: 92, share: [0.03, 1] },
  stars: { cell: low ? 9 : 6, down: 8, up: 11, ring: 0.2, strength: 0.5, glow: 1, reach: 150, share: [0.03, 1] },
  bubbles: { cell: low ? 5.4 : 3.8, down: 16, up: 14, ring: 0.1, strength: 0.6, glow: 0, reach: 100, share: [0.03, 1] },
  lanterns: { cell: 14, down: 46, up: 46, ring: 0.02, strength: 0.4, glow: 0.2, reach: 154, share: [0.06, 1] },
};

/** Where the drop of each cell is. The water shader and the drops run exactly this, so rings and drops always meet. */
export const DROP_GLSL = /* glsl */ `
uniform vec4 uDrops; // cell, clock, share of cells in use, share of life spent as a ring
vec3 cellHash(vec2 c) { vec3 p = fract(vec3(c.xyx) * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yzz) * p.zyx); }
vec4 dropOf(vec2 c) {
  vec3 h = cellHash(c); float t = h.z * 17.0 + uDrops.y * (0.82 + 0.36 * h.x);
  vec3 k = cellHash(c + mod(floor(t), 61.0) * vec2(3.0, 5.0));
  return vec4((c + 0.5 + (k.xy - 0.5) * 0.5) * uDrops.x, fract(t), k.z);
}`;
const fr = (x: number) => x - Math.floor(x);
function cellHash(x: number, z: number): [number, number, number] {
  let a = fr(x * 0.1031), b = fr(z * 0.103), c = fr(x * 0.0973);
  const d = a * (b + 33.33) + b * (a + 33.33) + c * (c + 33.33);
  a += d; b += d; c += d;
  return [fr((a + b) * c), fr((a + c) * b), fr((b + c) * a)];
}

const FLIGHT = /* glsl */ `
attribute vec2 aCell;
uniform sampler2D uLandMap; uniform float uLandHalf, uWaterY;
uniform vec4 uFlight; // height of the clouds, how much it rises, how much it goes sideways, speed and way now
uniform vec4 uClouds[${CLOUDS}]; uniform vec2 uAhead; uniform float uGrid, uWander;
varying vec3 vW; varying float vH, vLuck, vFade; varying vec2 vQ;
${DROP_GLSL}
float surface(vec2 p) { if (max(abs(p.x), abs(p.y)) > uLandHalf - 1.0) return uWaterY; return max(uWaterY, texture2D(uLandMap, ((p + uLandHalf) / (2.0 * uLandHalf) * ${CELLS.toFixed(1)} + 0.5) / ${(CELLS + 1).toFixed(1)}).x); }
/** Middle of the thing this cell holds. Also sets the varyings. */
vec3 fly(out vec3 way) {
  vec2 home = floor(uAhead / uDrops.x), c = mod(aCell - home + uGrid * 0.5, uGrid) - uGrid * 0.5 + home;
  vec4 d = dropOf(c); vLuck = d.w;
  float ring = uDrops.w, h = clamp((d.z - ring) / (1.0 - ring), 0.0, 1.0), up = uFlight.y, side = uFlight.z; vH = h;
  float from = surface(d.xy), top = uFlight.x + (d.w - 0.5) * 3.0;
  float y = mix(from, top, pow(h, mix(1.0, 1.75, up)));
  vec2 xz = d.xy; vec2 wind = uWind.xy;
  xz -= wind * uWind.z * 0.42 * (y - from) * (1.0 - up);
  // Rising drops lean towards the nearest cloud and pour into its belly.
  if (up > 0.01) {
    vec4 best = uClouds[0]; float far = 1e9;
    for (int i = 0; i < ${CLOUDS}; i++) { float q = distance(xz, uClouds[i].xz); if (q < far) { far = q; best = uClouds[i]; } }
    float pull = smoothstep(0.12, 1.0, h); pull = pull * pull * up * smoothstep(48.0, 20.0, far) * uClouds[0].w / max(uClouds[0].w, 0.001);
    xz = mix(xz, best.xz + (xz - best.xz) * min(1.0, best.w * 0.42 / max(far, 0.1)), pull); y = mix(y, mix(from, best.y - 0.5, pow(h, 1.6)), pull);
  }
  xz += uWander * vec2(sin(uTime * 0.9 + d.w * 40.0 + y * 0.35), cos(uTime * 0.7 + d.w * 70.0 + y * 0.3)) * smoothstep(0.0, 0.12, h);
  vec3 at = vec3(xz.x, y, xz.y), flat_ = vec3(d.x, max(from, uWaterY) + 0.5 + 13.0 * fract(d.w * 9.0) * (0.3 + 0.7 * d.w), d.y) + vec3(wind.x, 0.0, wind.y) * (h - 0.5) * 46.0;
  flat_.y += sin(h * 9.0 + d.w * 30.0) * 0.7;
  at = mix(at, flat_, side);
  way = normalize(mix(vec3(-wind.x * uWind.z * 0.42 * (1.0 - up), 1.0, -wind.y * uWind.z * 0.42 * (1.0 - up)), vec3(wind.x, 0.12, wind.y), side));
  float edge = 1.0 - smoothstep(0.42, 0.5, length(at.xz - uAhead) / (uGrid * uDrops.x));
  vFade = step(d.w, uDrops.z) * step(ring, d.z + 0.0001) * edge * smoothstep(1.0, 0.94, h) * mix(1.0, smoothstep(0.0, 0.06, h), side);
  vW = at; return at;
}`;

const card = (corners: number[], idx: number[]) => { const g = new InstancedBufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(corners), 3)); g.setIndex(idx); return g; };
const quad = () => card([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], [0, 1, 2, 0, 2, 3]);
/** A drop, and on bigger screens a bead that left the water just after it. */
const drop = () => { const P: number[] = [], I: number[] = []; for (let k = 0; k < (low ? 1 : 2); k++) { for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) P.push(x, y, k); I.push(k * 4, k * 4 + 1, k * 4 + 2, k * 4, k * 4 + 2, k * 4 + 3); } return card(P, I); };
/** A leaf folded along its rib, tip up. */
const blade = (fold: number) => card([0, -1, 0, -0.52, -0.1, fold, 0, 0.05, 0, 0.52, -0.1, fold, 0, 1, fold * 0.5], [0, 2, 1, 0, 3, 2, 1, 2, 4, 2, 3, 4]);
function paperLantern(): InstancedBufferGeometry {
  const P: number[] = [], I: number[] = [], rows: [number, number][] = [[0.24, -0.42], [0.4, -0.16], [0.44, 0.12], [0.34, 0.36], [0.1, 0.48]], n = 8;
  for (const [r, y] of rows) for (let j = 0; j < n; j++) { const a = (j / n) * Math.PI * 2; P.push(Math.cos(a) * r, y, Math.sin(a) * r); }
  for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < n; j++) { const a = i * n + j, b = i * n + ((j + 1) % n); I.push(a, a + n, b, b, a + n, b + n); }
  return card(P, I);
}

const BILLBOARD = (body: string) => /* glsl */ `${GLSL_WORLD}\n${FLIGHT}\nvoid main() { vec3 way; vec3 at = fly(way), toCam = normalize(cameraPosition - at); float far = distance(cameraPosition, at); vQ = position.xy; ${body} gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0); }`;
const FACING = 'vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), over = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);';
const HEAD = `${GLSL_WORLD}\nvarying vec3 vW; varying float vH, vLuck, vFade; varying vec2 vQ;`;
const TUMBLE = (size: string) => /* glsl */ `${GLSL_WORLD}\n${FLIGHT}\nvarying vec3 vN;
  void main() { vec3 way; vec3 at = fly(way); vQ = position.xy; float a = uTime * (0.7 + vLuck) + vLuck * 60.0, b = uTime * (0.9 + 0.8 * fract(vLuck * 7.0)) + vLuck * 90.0;
    mat3 r = mat3(cos(a), 0.0, sin(a), 0.0, 1.0, 0.0, -sin(a), 0.0, cos(a)) * mat3(1.0, 0.0, 0.0, 0.0, cos(b), -sin(b), 0.0, sin(b), cos(b));
    float s = ${size} * vFade * (0.7 + 0.6 * fract(vLuck * 13.0)); vN = r * normalize(vec3(-position.x * 0.8, 0.15, 1.0)); vW = at + r * position * s;
    gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0); }`;
const LEAFY = (tint: string) => /* glsl */ `${HEAD}\nvarying vec3 vN; uniform vec3 uPaint[3];
  void main() { if (vFade < 0.02) discard; vec3 v = normalize(cameraPosition - vW), n = normalize(vN); if (dot(n, v) < 0.0) n = -n;
    float pick = fract(vLuck * 5.3); vec3 c = ${tint}; c *= 0.82 + 0.3 * smoothstep(0.08, 0.0, abs(vQ.x)) + 0.14 * vQ.y;
    vec3 light = uSunCol * (0.30 * paintRamp(dot(n, uSunDir)) + 0.14 * max(dot(-n, uSunDir), 0.0)) + mix(uFogCol, uSkyTop, 0.5) * 0.42;
    c = c * light + c * lampLight(vW, n); gl_FragColor = vec4(air(c, vW, cameraPosition), 1.0); }`;

const LOOKS: Record<What, { geo: () => InstancedBufferGeometry; vert: string; frag: string; add?: boolean; solid?: boolean; wander: number }> = {
  rain: {
    geo: drop, wander: 0,
    // Falling fast it is a streak, rising slowly it is a tear, and while it hangs it is a bead.
    vert: BILLBOARD(`float fast = abs(uFlight.w), rises = smoothstep(-0.2, 0.2, uFlight.w); float grow = mix(1.0, smoothstep(0.0, 0.05, vH), rises);
      float wide = mix(0.016, 0.050 + 0.035 * fract(vLuck * 11.0), max(rises, 1.0 - fast)) * grow, tall = mix(0.052, mix(0.46, 0.15 + 0.55 * vH * vH * vH, rises), fast) * grow, bead = position.z;
      if (bead > 0.5) { wide *= 0.5; tall = mix(tall, wide * 1.3, rises); }
      wide = max(wide, far * 0.00085) * vFade * smoothstep(0.5, 1.8, far); vec3 right = normalize(cross(way, toCam)); vW = at + right * position.x * wide + way * (position.y * tall + tall * 0.8 * rises - bead * (0.26 + 0.75 * vH + 0.2 * fract(vLuck * 23.0)) * rises * min(1.0, vH * 30.0)); if (bead > 0.5) vW.xz += (vec2(fract(vLuck * 31.0), fract(vLuck * 43.0)) - 0.5) * 0.5 * (1.0 - rises); vQ.y *= mix(-1.0, 1.0, step(0.0, uFlight.w));`),
    frag: `${HEAD} uniform vec4 uFlight; void main() { if (vFade < 0.02) discard; float t = vQ.y, wide = t > 0.25 ? sqrt(max(0.0, 1.0 - pow((t - 0.25) / 0.75, 2.0))) : pow(max(0.0, (1.0 + t) / 1.25), 1.25), x = vQ.x / max(wide, 0.001);
      float a = smoothstep(1.0, 0.72, abs(x)) * step(0.001, wide); if (a < 0.02) discard;
      vec3 v = normalize(cameraPosition - vW); vec3 inside = mix(skyColor(vec3(v.x, 0.55, v.z)), skyColor(vec3(-v.x, 0.04, -v.z)), smoothstep(-0.7, 0.9, t));
      vec3 c = inside * (0.72 + 0.75 * x * x) + uGlowCol * 0.22 * smoothstep(0.2, 1.0, t); c += (uSunCol * 0.30 + uSkyLow * 0.7) * smoothstep(0.34, 0.1, length(vec2(x + 0.32, (t - 0.42) * 1.6)));
      c += (inside + 0.2) * min(lampLight(vW, v), vec3(1.0)) * 0.7; c += vec3(0.05, 0.08, 0.13) * uNight;
      gl_FragColor = vec4(air(c, vW, cameraPosition), a * mix(0.50, 0.93, max(x * x, smoothstep(0.0, 0.8, t))) * mix(0.55, 1.0, max(smoothstep(-0.3, 0.3, uFlight.w), 1.0 - abs(uFlight.w)))); }`,
  },
  leaves: { geo: () => blade(0.22), wander: 0.8, solid: true, vert: TUMBLE('0.17'), frag: LEAFY('mix(mix(uPaint[0], uPaint[1], pick * 1.6), uPaint[2], step(0.72, pick))') },
  petals: { geo: () => blade(0.34), wander: 0.6, solid: true, vert: TUMBLE('0.095'), frag: LEAFY('mix(uPaint[2], vec3(1.0, 0.93, 0.94), 0.35 + 0.5 * pick)') },
  snow: {
    geo: quad, wander: 0.45, vert: BILLBOARD(`${FACING} float s = max(0.035 + 0.04 * fract(vLuck * 9.0), far * 0.0011) * vFade; vW = at + (right * position.x + over * position.y) * s;`),
    frag: `${HEAD} void main() { float a = smoothstep(1.0, 0.25, length(vQ)) * vFade; if (a < 0.02) discard; vec3 c = uSunCol * 0.20 + uSkyMid * 0.42 + uSkyTop * 0.24 + vec3(0.04, 0.05, 0.08) * uNight; c += lampLight(vW, vec3(0.0, 1.0, 0.0)) * 0.6; gl_FragColor = vec4(air(c, vW, cameraPosition), a * 0.94); }`,
  },
  stars: {
    geo: quad, wander: 0.25, add: true,
    vert: BILLBOARD(`float size = (0.30 + 0.36 * fract(vLuck * 7.0)) * vFade, tail = 1.0 + 4.6 * abs(uFlight.w); vec3 right = normalize(cross(way, toCam)); size = max(size, far * 0.0035 * vFade); vQ = vec2(position.x, position.y > 0.0 ? 1.0 : -tail) * vec2(1.0, 1.0); vW = at + (right * position.x - way * vQ.y * (uFlight.w < 0.0 ? 1.0 : -1.0)) * size;`),
    frag: `${HEAD} uniform vec3 uPaint[3]; void main() { if (vFade < 0.02) discard; float l = length(vQ), ray = max(0.0, 1.0 - abs(vQ.x * vQ.y) * 26.0) * max(0.0, 1.0 - l), core = exp(-l * l * 26.0), halo = exp(-l * l * 4.5) * max(0.0, 1.0 - l * 0.9);
      float tail = vQ.y < 0.0 ? exp(vQ.y * 0.75) * exp(-vQ.x * vQ.x * 60.0 / (1.0 + vQ.y * vQ.y * 0.1)) : 0.0, twinkle = 0.75 + 0.25 * sin(uTime * 7.0 + vLuck * 90.0);
      vec3 warm = mix(vec3(1.0, 0.86, 0.55), mix(vec3(0.62, 0.80, 1.0), uPaint[2] * 1.4, 0.35), step(0.55, fract(vLuck * 17.0)));
      vec3 c = vec3(1.0, 0.98, 0.92) * core * 3.4 + warm * (ray * 1.6 + halo * 0.42 + tail * 0.8) * twinkle; gl_FragColor = vec4(c * vFade * (0.5 + 0.7 * uNight), 1.0); }`,
  },
  bubbles: {
    geo: quad, wander: 0.7,
    vert: BILLBOARD(`${FACING} float s = (0.10 + 0.34 * pow(fract(vLuck * 7.0), 2.2)) * vFade * smoothstep(0.0, 0.04, vH) * (1.0 + 0.5 * smoothstep(0.965, 0.99, vH)); vec2 wob = vec2(1.0 + 0.07 * sin(uTime * 4.0 + vLuck * 50.0), 1.0 - 0.07 * sin(uTime * 4.0 + vLuck * 50.0)); vW = at + right * position.x * s * wob.x + over * position.y * s * wob.y;`),
    frag: `${HEAD} void main() { float r = length(vQ); if (r > 1.0 || vFade < 0.02) discard; vec3 f = vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]), rt = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), u = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
      vec3 n = normalize(rt * vQ.x + u * vQ.y + f * sqrt(1.0 - r * r)), v = normalize(cameraPosition - vW), R = reflect(-v, n); float rim = pow(r, 3.5);
      float film = r * 3.2 + texture2D(uDetail, vQ * 0.18 + uTime * 0.03 + vLuck).r * 5.0; vec3 hue = 0.55 + 0.45 * cos(6.283 * (film * 0.6 + vec3(0.0, 0.33, 0.67)));
      vec3 c = skyColor(vec3(R.x, abs(R.y), R.z)) * (0.35 + rim) + hue * (uSkyMid * 0.35 + uSunCol * 0.13 + 0.05) * (0.22 + rim * 1.3); c += (uSunCol * 0.5 + 0.35) * smoothstep(0.16, 0.05, length(vQ - vec2(-0.38, 0.46))) + (uSkyLow * 0.6) * smoothstep(0.12, 0.04, length(vQ - vec2(0.42, -0.44)));
      c += hue * lampLight(vW, n) * 0.8; gl_FragColor = vec4(air(c, vW, cameraPosition), (0.10 + 0.72 * rim + smoothstep(0.16, 0.05, length(vQ - vec2(-0.38, 0.46))) * 0.8) * vFade * smoothstep(1.0, 0.965, r)); }`,
  },
  lanterns: {
    geo: paperLantern, wander: 1.1, solid: true,
    vert: `${GLSL_WORLD}\n${FLIGHT}\nvarying float vY; varying vec3 vN; void main() { vec3 way; vec3 at = fly(way); float s = 1.15 * vFade * smoothstep(0.0, 0.03, vH), a = sin(uTime * 0.8 + vLuck * 40.0) * 0.12; vY = position.y; vN = normalize(vec3(position.x, 0.0, position.z)); vQ = position.xz;
      vec3 p = vec3(position.x * cos(a) - position.y * sin(a), position.x * sin(a) + position.y * cos(a), position.z); vW = at + p * s; gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0); }`,
    frag: `${HEAD} varying float vY; varying vec3 vN; uniform vec3 uPaint[3]; void main() { if (vFade < 0.02) discard; float flick = 0.88 + 0.12 * sin(uTime * 5.0 + vLuck * 90.0) * sin(uTime * 3.1 + vLuck * 50.0), seam = smoothstep(0.93, 1.0, abs(cos(atan(vQ.y, vQ.x) * 4.0)));
      float heat = smoothstep(0.55, -0.45, vY); vec3 paper = mix(vec3(1.0, 0.62, 0.24), mix(vec3(1.0, 0.80, 0.52), uPaint[2], 0.35), step(0.5, fract(vLuck * 3.7)));
      vec3 c = paper * (0.55 + 1.9 * heat * heat) * flick * (1.0 - 0.28 * seam) * (0.75 + 0.45 * uNight); c += paper * uSunCol * 0.05; gl_FragColor = vec4(air(c, vW, cameraPosition), 1.0); }`,
  },
};

/** One kind of falling thing. */
class Falls {
  readonly mesh: Mesh;
  readonly what: What;
  /** Strength now, and where it is heading. */
  share = 0;
  want: number;
  readonly drops = new Vector4();
  private readonly grid: number;
  private readonly u;

  constructor(what: What, amount: number, shared: IsleUniforms, flight: Vector4, clouds: Vector4[], paint: Color[]) {
    const k = KINDS[what], look = LOOKS[what], n = (this.grid = Math.round((k.reach * (low ? 0.72 : 1)) / k.cell));
    this.what = what; this.want = lerp(...k.share, amount);
    this.drops.set(k.cell, 40, 0, k.ring);
    this.u = { ...U, uLandMap: shared.uLandMap, uLandHalf: shared.uLandHalf, uWaterY: shared.uWaterY, uDrops: { value: this.drops }, uFlight: { value: flight }, uClouds: { value: clouds }, uAhead: { value: new Vector2() }, uGrid: { value: n }, uWander: { value: look.wander }, uPaint: { value: paint } };
    const geo = look.geo(), cells = new Float32Array(n * n * 2);
    for (let i = 0; i < n * n; i++) cells.set([i % n, Math.floor(i / n)], i * 2);
    geo.setAttribute('aCell', new InstancedBufferAttribute(cells, 2)); geo.instanceCount = n * n;
    this.mesh = new Mesh(geo, new ShaderMaterial({ uniforms: this.u, defines: { LAMPS: quality.lamps }, vertexShader: look.vert, fragmentShader: look.frag, transparent: !look.solid, depthWrite: !!look.solid, side: DoubleSide, blending: look.add ? AdditiveBlending : NormalBlending }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 9; this.mesh.name = `falling ${what}`;
  }
  tick(dt: number, way: number, up: number, ahead: Vector2): void {
    const k = KINDS[this.what];
    this.share += clamp(this.want - this.share, -dt * 1.6, dt * 1.1);
    this.drops.z = this.share;
    this.drops.y += (dt * way) / lerp(k.down, k.up, up);
    this.u.uAhead.value.copy(ahead);
    this.mesh.visible = this.share > 0.001;
  }
  /** Where the lit things nearest a point are, for lamps. */
  nearest(at: Vector3, flight: Vector4, surface: (x: number, z: number) => number, out: Lamp[]): void {
    const { x: cell, y: clock, w: ring } = this.drops, cx = Math.floor(at.x / cell), cz = Math.floor(at.z / cell), found: { x: number; y: number; z: number; d: number; f: number }[] = [];
    for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) {
      const X = cx + i, Z = cz + j, h0 = cellHash(X, Z), t = h0[2] * 17 + clock * (0.82 + 0.36 * h0[0]), m = ((Math.floor(t) % 61) + 61) % 61, k = cellHash(X + m * 3, Z + m * 5), life = fr(t);
      if (k[2] > this.share || life < ring) continue;
      const h = (life - ring) / (1 - ring), x = (X + 0.5 + (k[0] - 0.5) * 0.5) * cell, z = (Z + 0.5 + (k[1] - 0.5) * 0.5) * cell, y = lerp(surface(x, z), flight.x + (k[2] - 0.5) * 3, Math.pow(h, lerp(1, 1.75, flight.y)));
      found.push({ x, y, z, d: Math.hypot(x - at.x, y - at.y, z - at.z), f: ease(0, 0.05, h) * ease(1, 0.9, h) });
    }
    found.sort((a, b) => a.d - b.d);
    out.forEach((l, i) => { const f = found[i]; if (f) { l.x = f.x; l.y = f.y; l.z = f.z; l.radius = 9; l.color = [1.0 * f.f, 0.55 * f.f, 0.22 * f.f]; } else { l.y = -999; l.color = [0, 0, 0]; } });
  }
  dispose(): void { this.mesh.geometry.dispose(); }
}

export interface PuffAt { x: number; y: number; z: number; r: number; seed: number; /** Taller than wide above 1. */ squash?: number }
/** Soft painted cloud. Each puff is a flat card shaded as a lump, sorted far to near. */
export class Puffs {
  readonly mesh: Mesh;
  readonly list: PuffAt[];
  readonly alpha = { value: 1 };
  private readonly at: InstancedBufferAttribute;
  private readonly look: InstancedBufferAttribute;
  private readonly order: number[];

  constructor(list: PuffAt[], tint: Color) {
    this.list = list; this.order = list.map((_, i) => i);
    const g = quad();
    this.at = new InstancedBufferAttribute(new Float32Array(list.length * 4), 4); this.look = new InstancedBufferAttribute(new Float32Array(list.length * 2), 2);
    g.setAttribute('aAt', this.at); g.setAttribute('aLook', this.look); g.instanceCount = list.length;
    this.mesh = new Mesh(g, new ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { ...U, uAlpha: this.alpha, uTint: { value: tint } }, defines: { LAMPS: quality.lamps },
      vertexShader: `${GLSL_WORLD} attribute vec4 aAt; attribute vec2 aLook; varying vec3 vW; varying vec2 vQ; varying vec2 vLook; varying float vNear;
        void main() { vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), over = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]); vQ = position.xy; vLook = aLook;
          vec3 at = (modelMatrix * vec4(aAt.xyz, 1.0)).xyz; vW = at + (right * position.x + over * position.y * aLook.y) * aAt.w * 1.25; vNear = smoothstep(aAt.w * 0.35, aAt.w * 1.6, distance(cameraPosition, at)); gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0); }`,
      fragmentShader: `${GLSL_WORLD} varying vec3 vW; varying vec2 vQ; varying vec2 vLook; varying float vNear; uniform float uAlpha; uniform vec3 uTint;
        void main() { vec2 s = vec2(fract(vLook.x * 7.13), fract(vLook.x * 3.71)); vec4 a = texture2D(uDetail, vQ * 0.16 + s + uTime * 0.0022), b = texture2D(uDetail, vQ * 0.43 - s + uTime * 0.0035);
          float lump = a.r * 0.62 + b.r * 0.38, r = length(vQ) * 1.12 + (0.5 - lump) * 1.05; float alpha = smoothstep(1.0, 0.62, r); if (alpha < 0.01) discard;
          vec3 f = vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]), rt = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), u = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
          vec2 q = vQ * 0.9 + (vec2(texture2D(uDetailN, vQ * 0.10 + s + uTime * 0.0022).xy) - 0.5) * -0.6; vec3 n = normalize(rt * q.x + u * q.y + f * sqrt(max(0.05, 1.05 - min(1.0, dot(q, q))))), v = normalize(cameraPosition - vW);
          float lit = smoothstep(-0.45, 0.75, dot(n, uSunDir) * 0.8 + n.y * 0.25 + (lump - 0.5) * 0.9), over = n.y * 0.5 + 0.5;
          vec3 shade = mix(uFogCol * 0.42 + uSkyLow * 0.10, uSkyTop * 0.34 + uSkyMid * 0.42, over), c = (shade + uSunCol * lit * 0.27 + uGlowCol * lit * 0.16) * uTint;
          c += uSunCol * pow(max(dot(-v, uSunDir), 0.0), 6.0) * (1.0 - smoothstep(0.3, 0.9, 1.0 - r)) * 0.35; c += c * lampLight(vW, n) * 0.8;
          gl_FragColor = vec4(air(c, vW, cameraPosition), alpha * vNear * uAlpha * 0.96); }`,
    }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 7; this.mesh.name = 'cloud';
  }
  sort(eye: Vector3): void {
    const far = (p: PuffAt) => (p.x - eye.x) ** 2 + (p.y - eye.y) ** 2 + (p.z - eye.z) ** 2;
    this.order.sort((a, b) => far(this.list[b]!) - far(this.list[a]!));
    this.order.forEach((k, i) => { const p = this.list[k]!; this.at.setXYZW(i, p.x, p.y, p.z, p.r); this.look.setXY(i, p.seed, p.squash ?? 0.72); });
    this.at.needsUpdate = this.look.needsUpdate = true;
  }
  dispose(): void { this.mesh.geometry.dispose(); }
}

/** Small lights that wander at knee height after sunset. */
function motes(shared: IsleUniforms, paint: Color[]): Mesh {
  const n = low ? 90 : 260, g = quad(), seat = new Float32Array(n * 4), R = rng(5);
  for (let i = 0; i < n; i++) seat.set([R(), R(), R(), R()], i * 4);
  g.setAttribute('aSeat', new InstancedBufferAttribute(seat, 4)); g.instanceCount = n;
  const m = new Mesh(g, new ShaderMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending, uniforms: { ...U, uLandMap: shared.uLandMap, uLandHalf: shared.uLandHalf, uWaterY: shared.uWaterY, uPaint: { value: paint } }, defines: { LAMPS: quality.lamps },
    vertexShader: `${GLSL_WORLD} attribute vec4 aSeat; uniform sampler2D uLandMap; uniform float uLandHalf, uWaterY; varying vec2 vQ; varying float vGlow, vPick;
      void main() { vec2 span = vec2(46.0), xz = mod(aSeat.xy * span - cameraPosition.xz + span * 0.5, span) - span * 0.5 + cameraPosition.xz; xz += vec2(sin(uTime * 0.31 + aSeat.z * 40.0), cos(uTime * 0.27 + aSeat.w * 40.0)) * 1.6;
        float land = max(abs(xz.x), abs(xz.y)) > uLandHalf - 1.0 ? -9.0 : texture2D(uLandMap, (xz + uLandHalf) / (2.0 * uLandHalf)).x, ground = max(uWaterY, land); vec3 at = vec3(xz.x, ground + 0.3 + 1.7 * aSeat.w + 0.35 * sin(uTime * 0.6 + aSeat.z * 30.0), xz.y); float far = distance(at, cameraPosition);
        vGlow = pow(0.5 + 0.5 * sin(uTime * (0.8 + aSeat.z) + aSeat.w * 60.0), 3.0) * smoothstep(0.25, 0.7, uNight) * smoothstep(23.0, 15.0, far) * smoothstep(1.2, 3.5, far) * smoothstep(-1.2, -0.2, land - uWaterY); vPick = aSeat.z; vQ = position.xy;
        vec4 e = viewMatrix * vec4(at, 1.0); e.xy += position.xy * 0.085; gl_Position = projectionMatrix * e; }`,
    fragmentShader: `varying vec2 vQ; varying float vGlow, vPick; uniform vec3 uPaint[3]; void main() { float l = dot(vQ, vQ); if (l > 1.0) discard; vec3 c = mix(vec3(1.0, 0.78, 0.30), uPaint[2] * 1.5, step(0.6, vPick) * 0.7); gl_FragColor = vec4((c * exp(-l * 5.0) * 1.5 + exp(-l * 30.0) * 2.0) * vGlow, 1.0); }`,
  }));
  m.frustumCulled = false; m.renderOrder = 10; m.name = 'fireflies';
  return m;
}

/** More sky than the town has: denser stars in several colours, a river of light, and on the starriest islands a moon much too close. */
function starDome(stars: { value: number }, seed: number, tint: Color): Mesh {
  const a = 3.9 + (seed % 13) * 0.11, moon = new Vector3(Math.cos(a), 0.30 + (seed % 5) * 0.03, Math.sin(a)).normalize();
  const m = new Mesh(new SphereGeometry(9, low ? 16 : 32, low ? 10 : 20), new ShaderMaterial({
    side: BackSide, transparent: true, depthWrite: false, uniforms: { ...U, uStars: stars, uMoon: { value: moon }, uTint: { value: tint } }, defines: { LAMPS: quality.lamps },
    vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = (projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0)).xyww; }',
    fragmentShader: `${GLSL_WORLD} varying vec3 vDir; uniform float uStars; uniform vec3 uMoon, uTint;
      vec3 h3(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yzz) * p.zyx); }
      vec3 layer(vec3 d, float scale, float share, float size) { vec3 g = d * scale, id = floor(g), h = h3(id); if (h.x > share) return vec3(0.0); float l = length(fract(g) - 0.5 - (h - 0.5) * 0.5);
        vec3 c = h.y < 0.3 ? vec3(1.0, 0.76, 0.52) : h.y < 0.6 ? vec3(0.66, 0.80, 1.0) : vec3(1.0, 0.97, 0.92); float t = 0.72 + 0.28 * sin(uTime * (0.8 + h.z * 2.4) + h.y * 50.0); return c * t * (smoothstep(size, 0.0, l) + 0.22 * smoothstep(size * 3.4, 0.0, l)); }
      void main() {
        vec3 d = normalize(vDir); float seen = uStars * smoothstep(0.02, 0.55, uNight + uStars * 0.12) * smoothstep(-0.02, 0.22, d.y); vec3 c = vec3(0.0); float cover = 0.0;
        c += layer(d, 46.0, 0.05 + 0.10 * uStars, 0.085) * 1.25 + layer(d, 24.0, 0.05 * uStars, 0.075) * 2.3;
        float line = d.x * 0.55 + d.y * 0.42 - d.z * 0.30 + (texture2D(uDetail, d.xz * 0.45 + d.y).r - 0.5) * 0.5, band = exp(-line * line * 9.0);
        vec4 dust = texture2D(uDetail, d.xz * 0.9 + d.y * 0.4); c += mix(vec3(0.16, 0.24, 0.55), vec3(0.62, 0.32, 0.52), dust.g) * uTint * band * smoothstep(0.30, 0.75, dust.r) * 0.55 * smoothstep(0.35, 0.9, uStars);
        c += layer(d, 90.0, 0.30 * band * uStars, 0.12) * 0.55;
        // Every so often one lets go.
        float n = floor(uTime / 7.0), k = fract(uTime / 7.0) * 9.0; vec3 r = h3(vec3(n, 3.0, 7.0)); vec3 s = normalize(vec3(cos(r.x * 6.28), 0.55 + r.y * 0.4, sin(r.x * 6.28))), run = normalize(cross(s, vec3(r.z - 0.5, 0.6, 0.3))); vec3 q = d - s; float u = dot(q, run), w = length(q - run * u);
        if (k < 1.0) c += vec3(0.9, 0.95, 1.0) * smoothstep(0.0035, 0.0, w) * smoothstep(k * 0.5 - 0.20, k * 0.5, u) * step(u, k * 0.5) * (1.0 - k) * 2.2;
        float near = smoothstep(0.68, 0.9, uStars), size = 0.155; vec3 mx = normalize(cross(vec3(0.0, 1.0, 0.0), uMoon)), my = cross(uMoon, mx); vec2 m = vec2(dot(d, mx), dot(d, my)) / size; float mr = length(m);
        if (near > 0.0 && mr < 3.0 && dot(d, uMoon) > 0.0) {
          float z = sqrt(max(0.0, 1.0 - mr * mr)); vec3 nn = vec3(m, z); float lit = smoothstep(-0.25, 0.75, dot(nn, normalize(vec3(-0.55, 0.45, 0.62)))); vec4 pit = texture2D(uDetail, m * 0.21 + 0.3), fine = texture2D(uDetail, m * 0.6);
          vec3 face = mix(uSkyMid, vec3(1.05, 0.98, 0.88), 0.62) * uTint * (0.62 + 0.55 * smoothstep(0.32, 0.62, pit.r) + 0.12 * fine.r) * (0.16 + 0.95 * lit); face = mix(face, uSkyLow, 0.30 * smoothstep(0.3, -0.9, m.y));
          float disc = smoothstep(1.0, 0.985, mr); cover = disc * near * 0.96; c = mix(c, vec3(0.0), disc); c += vec3(0.55, 0.62, 0.85) * uTint * exp(-max(0.0, mr - 1.0) * 2.6) * 0.20 * near * (1.0 - disc); seen = mix(seen, near * 0.96, max(disc, 0.0)); c = mix(c, face, disc);
        }
        gl_FragColor = vec4(c * seen, cover); }`,
    blending: NormalBlending, premultipliedAlpha: true,
  }));
  m.frustumCulled = false; m.renderOrder = -999; m.name = 'stars';
  return m;
}

/** Everything in the air of one island. */
export class Weather {
  readonly meshes: Mesh[] = [];
  /** What the water reads to draw rings that meet the drops. */
  readonly drops = new Vector4(1.5, 0, 0, 0.17);
  /** strength, light, how much it gathers in, spare */
  readonly rings = new Vector4();
  /** Lamps that travel with floating lanterns. */
  readonly lamps: Lamp[] = Array.from({ length: 4 }, () => ({ x: 0, y: -999, z: 0, radius: 9, color: [0, 0, 0], phase: 0 }));
  private readonly flight = new Vector4(20, 0, 0, -1);
  private readonly clouds: Vector4[] = Array.from({ length: CLOUDS }, () => new Vector4());
  private readonly homes: { x: number; y: number; z: number; r: number }[];
  private readonly puffs: Puffs;
  private readonly paint = [new Color(), new Color(), new Color()];
  private readonly stars = { value: 0 };
  private readonly dome: Mesh;
  private readonly tint = new Color();
  private readonly shared: IsleUniforms;
  private readonly add: (m: Mesh) => void;
  private falls: Falls[] = [];
  private isle: Isle;
  private way: number;
  private up: number;
  private side: number;
  private cover = 0;

  constructor(isle: Isle, shared: IsleUniforms, tones: Tones, add: (m: Mesh) => void, roof: number) {
    this.isle = isle; this.shared = shared; this.add = add;
    const R = rng(isle.seed + 77), S = isle.land.size;
    this.homes = Array.from({ length: CLOUDS }, (_, i) => { const a = i * 2.39996 + R(), d = i ? (0.42 + 0.62 * Math.sqrt(i / CLOUDS)) * Math.max(30, S * 1.15) : S * 0.18; return { x: Math.cos(a) * d, z: Math.sin(a) * d - S * 0.15, y: roof + R() * 5, r: 5.5 + R() * 4 }; });
    const list: PuffAt[] = [];
    this.homes.forEach((h, i) => { const n = low ? 5 : 9; for (let k = 0; k < n; k++) { const a = k * 2.39996, d = k ? h.r * (0.35 + 0.55 * Math.sqrt(k / n)) : 0; list.push({ x: h.x + Math.cos(a) * d * 1.35, z: h.z + Math.sin(a) * d * 0.9, y: h.y + h.r * 0.34 + (k ? -0.12 * h.r * R() : h.r * 0.22), r: h.r * (k ? 0.40 + 0.26 * R() : 0.72), seed: i * 3.7 + k * 1.31, squash: 0.68 }); } });
    this.puffs = new Puffs(list, new Color('#fff'));
    this.way = isle.falls.way === 'up' ? 1 : -1; this.up = isle.falls.way === 'up' ? 1 : 0; this.side = isle.falls.way === 'sideways' ? 1 : 0;
    this.dome = starDome(this.stars, isle.seed, this.tint);
    this.stars.value = isle.sky.stars; this.tint.set(isle.sky.tint);
    this.dye(tones);
    this.start(isle, true);
    for (const m of [this.dome, this.puffs.mesh, motes(shared, this.paint)]) this.show(m);
  }
  private show(m: Mesh): void { this.meshes.push(m); this.add(m); }
  dye(t: Tones): void { this.paint[0]!.copy(t.leafDark); this.paint[1]!.copy(t.leafMid); this.paint[2]!.copy(t.leafLight); }

  private start(isle: Isle, atOnce: boolean): void {
    const { what, amount } = isle.falls, now = this.falls.find((f) => f.what === what);
    for (const f of this.falls) if (f !== now) f.want = 0;
    if (what === 'nothing') return;
    if (now) { now.want = lerp(...KINDS[what].share, amount); return; }
    const f = new Falls(what, amount, this.shared, this.flight, this.clouds, this.paint);
    if (atOnce) f.share = f.want;
    this.falls.push(f); this.show(f.mesh);
  }
  patch(next: Isle): void { this.isle = next; this.start(next, false); }

  tick(dt: number, time: number, camera: PerspectiveCamera, focus: Vector3, surface: (x: number, z: number) => number): void {
    const { falls, sky } = this.isle, near = (v: number, to: number, rate: number) => v + (to - v) * (1 - Math.exp(-dt * rate));
    // About a second and a half to turn the weather round, passing through stillness.
    const target = falls.way === 'up' ? 1 : falls.way === 'down' ? -1 : 1;
    this.way += clamp(target - this.way, -dt * 1.5, dt * 1.5);
    this.up = near(this.up, falls.way === 'up' ? 1 : 0, 2.4); this.side = near(this.side, falls.way === 'sideways' ? 1 : 0, 2.4);
    const wet = falls.what === 'rain' || falls.what === 'snow' ? 1 : 0;
    this.cover = near(this.cover, wet * (0.55 + 0.45 * falls.amount), 1.6);
    const roof = Math.min(...this.homes.map((h) => h.y));
    this.flight.set(roof + 3, this.up, this.side, this.way);
    this.homes.forEach((h, i) => { const dx = Math.sin(time * 0.02 + i) * 3; this.clouds[i]!.set(h.x + dx, h.y, h.z, h.r * this.cover); });
    this.puffs.alpha.value = ease(0.05, 0.6, this.cover);
    this.puffs.mesh.visible = this.cover > 0.05;
    if (this.puffs.mesh.visible) this.puffs.sort(camera.position);
    const e = camera.matrixWorld.elements, l = Math.hypot(e[8]!, e[10]!) || 1, ahead = new Vector2(camera.position.x - (e[8]! / l) * 26, camera.position.z - (e[10]! / l) * 26);
    for (const f of this.falls) f.tick(dt, this.way, this.up, ahead);
    for (const f of this.falls.filter((q) => q.want === 0 && q.share <= 0)) { f.mesh.removeFromParent(); f.dispose(); this.meshes.splice(this.meshes.indexOf(f.mesh), 1); }
    this.falls = this.falls.filter((q) => q.want > 0 || q.share > 0);
    const lead = this.falls.reduce<Falls | null>((a, b) => (a && a.share > b.share ? a : b), null);
    if (lead) { const k = KINDS[lead.what]; this.drops.copy(lead.drops); this.rings.set(k.strength * (1 - this.side), k.glow * (1 - this.side), this.up, 0); } else this.drops.z = 0;
    const lit = this.falls.find((f) => f.what === 'lanterns');
    if (lit) lit.nearest(focus, this.flight, surface, this.lamps); else for (const lamp of this.lamps) lamp.y = -999;
    this.stars.value = near(this.stars.value, sky.stars, 2.4);
    this.dome.visible = this.stars.value > 0.01;
  }
  setTint(c: Color): void { this.tint.copy(c); }
  dispose(): void { for (const m of this.meshes) m.geometry.dispose(); }
}

