import { BufferAttribute, BufferGeometry, CanvasTexture, DoubleSide, InstancedMesh, LinearMipmapLinearFilter, Matrix4, Mesh, NoBlending, ShaderMaterial } from 'three';
import { GLSL_WORLD, U } from './uniforms.ts';
import { quality } from './quality.ts';
import { rng } from './noise.ts';
import { hex } from './kit.ts';
import type { V3 } from './sdf.ts';

/** Which painted spray of leaves a card shows. */
export const Leaf = { broad: 0, pine: 1, ivy: 2, blossom: 3 } as const;
export type LeafName = keyof typeof Leaf;

let atlas: CanvasTexture | null = null;

/** Four sprays of leaves, painted with canvas strokes. Red is light, alpha is shape. */
function leafAtlas(): CanvasTexture {
  if (atlas) return atlas;
  const S = 256, c = document.createElement('canvas');
  c.width = c.height = S * 2;
  const g = c.getContext('2d')!, rand = rng(77);
  const leaf = (x: number, y: number, len: number, wid: number, ang: number, light: number, tip = 1) => {
    g.save(); g.translate(x, y); g.rotate(ang);
    const v = Math.round(light * 255);
    g.fillStyle = `rgb(${v},${v},${v})`;
    g.beginPath(); g.moveTo(0, 0);
    g.bezierCurveTo(len * 0.25, -wid, len * 0.75, -wid * 0.9, len, 0);
    g.bezierCurveTo(len * 0.75 * tip, wid * 0.9, len * 0.25, wid, 0, 0);
    g.fill();
    const hi = Math.min(255, v + 34);
    g.fillStyle = `rgba(${hi},${hi},${hi},0.75)`;
    g.beginPath(); g.moveTo(len * 0.05, 0); g.bezierCurveTo(len * 0.3, -wid * 0.8, len * 0.72, -wid * 0.75, len * 0.96, 0); g.lineTo(len * 0.05, 0); g.fill();
    g.restore();
  };
  const cell = (i: number, fn: () => void) => { g.save(); g.beginPath(); g.rect((i % 2) * S, Math.floor(i / 2) * S, S, S); g.clip(); g.translate((i % 2) * S + S / 2, Math.floor(i / 2) * S + S / 2); fn(); g.restore(); };
  cell(0, () => { for (let k = 0; k < 74; k++) { const d = Math.pow(rand(), 0.6) * 88, a = rand() * 6.283, t = k / 74; leaf(Math.cos(a) * d * 0.82, Math.sin(a) * d * 0.82, 30 + rand() * 18, 9 + rand() * 6, a + (rand() - 0.5) * 1.7, 0.40 + 0.42 * t + rand() * 0.12); } });
  cell(1, () => { for (let k = 0; k < 11; k++) { const a = -1.57 + (k - 5) * 0.21; for (let n = 0; n < 34; n++) { const r = 8 + n * 3.1; for (const s of [-1, 1]) leaf(Math.cos(a) * r, 84 + Math.sin(a) * r * 1.55, 22 - n * 0.28, 2.4, a + s * 0.62, 0.42 + 0.4 * (n / 34) + rand() * 0.14); } } });
  cell(2, () => { for (let k = 0; k < 46; k++) { const d = Math.pow(rand(), 0.55) * 82, a = rand() * 6.283, s = 11 + rand() * 9, t = k / 46; for (let j = 0; j < 3; j++) leaf(Math.cos(a) * d, Math.sin(a) * d, s, s * 0.62, a + (j - 1) * 1.0, 0.42 + 0.4 * t + rand() * 0.12); } });
  cell(3, () => { for (let k = 0; k < 40; k++) { const d = Math.pow(rand(), 0.55) * 84, a = rand() * 6.283, s = 11 + rand() * 6, t = 0.62 + 0.3 * (k / 40); for (let j = 0; j < 5; j++) leaf(Math.cos(a) * d, Math.sin(a) * d, s, s * 0.42, a + j * 1.2566, t + rand() * 0.08); } });
  atlas = new CanvasTexture(c);
  atlas.minFilter = LinearMipmapLinearFilter;
  atlas.anisotropy = 4;
  return atlas;
}

export interface Puff { c: V3; r: number; squash?: number }

export interface CanopyLook {
  leaf: LeafName;
  /** Shade, body and sunlit colours. */
  dark: string; mid: string; light: string;
  /** Cards per square metre of puff surface. */
  density?: number;
  /** Card size in metres. */
  size: number;
  seed?: number;
}

/** Leaf cards scattered through round puffs. Each remembers which way is out, so light wraps the whole mass. */
export function canopyGeometry(puffs: Puff[], look: CanopyLook): BufferGeometry {
  const rand = rng(look.seed ?? 5), dark = hex(look.dark), mid = hex(look.mid), light = hex(look.light);
  const pos: number[] = [], nrm: number[] = [], col: number[] = [], card: number[] = [], idx: number[] = [];
  let lo = Infinity, hi = -Infinity;
  for (const p of puffs) { lo = Math.min(lo, p.c[1] - p.r); hi = Math.max(hi, p.c[1] + p.r); }
  for (const p of puffs) {
    const n = Math.max(4, Math.round(4 * Math.PI * p.r * p.r * (look.density ?? 1.2) * quality.leaves / (look.size * look.size)));
    for (let i = 0; i < n; i++) {
      const y = 1 - 2 * ((i + 0.5) / n), a = i * 2.39996 + rand() * 0.7, s = Math.sqrt(1 - y * y);
      const d: V3 = [s * Math.cos(a), y, s * Math.sin(a)];
      const depth = 0.72 + 0.32 * Math.pow(rand(), 0.6), sq = p.squash ?? 0.82;
      const x: V3 = [p.c[0] + d[0] * p.r * depth, p.c[1] + d[1] * p.r * depth * sq, p.c[2] + d[2] * p.r * depth];
      // Cards buried in a neighbouring puff are never seen.
      if (puffs.some((q) => q !== p && Math.hypot(x[0] - q.c[0], (x[1] - q.c[1]) / (q.squash ?? 0.82), x[2] - q.c[2]) < q.r * 0.66)) continue;
      const high = (x[1] - lo) / Math.max(0.01, hi - lo), k = Math.min(1, Math.max(0, high * 0.72 + d[1] * 0.26 + (rand() - 0.5) * 0.34));
      const c = k < 0.5 ? dark.map((q, j) => q + (mid[j]! - q) * k * 2) : mid.map((q, j) => q + (light[j]! - q) * (k * 2 - 1));
      const hue = 1 + (rand() - 0.5) * 0.22, spin = look.leaf === 'pine' ? (rand() - 0.5) * 0.9 : rand() * 6.283, size = look.size * (0.72 + rand() * 0.62), o = pos.length / 3;
      const shade = 0.52 + 0.48 * Math.min(1, Math.max(0, (depth - 0.72) / 0.32 * 0.65 + high * 0.55));
      for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
        pos.push(...x); nrm.push(...d);
        col.push(c[0]! * hue, c[1]!, c[2]! / hue);
        card.push((u * Math.cos(spin) - v * Math.sin(spin)) * size, (u * Math.sin(spin) + v * Math.cos(spin)) * size, u * 0.5 + 0.5 + (v * 0.5 + 0.5) * 2 * 1000, shade);
      }
      idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(nrm), 3));
  g.setAttribute('color', new BufferAttribute(new Float32Array(col), 3));
  // xy corner offset, z packed uv, w baked depth shade
  g.setAttribute('aCard', new BufferAttribute(new Float32Array(card), 4));
  g.setIndex(pos.length / 3 > 65535 ? new BufferAttribute(new Uint32Array(idx), 1) : new BufferAttribute(new Uint16Array(idx), 1));
  g.computeBoundingSphere();
  g.boundingSphere!.radius += look.size * 1.5;
  return g;
}

const CARD_VERT = /* glsl */ `
attribute vec4 aCard;
varying vec2 vUv2; varying float vShade;
vec4 cardPosition(out vec3 world, out vec3 worldN) {
  mat4 m = modelMatrix;
  #ifdef USE_INSTANCING
    m = m * instanceMatrix;
  #endif
  vec4 w = m * vec4(position, 1.0);
  float scale = length(m[0].xyz);
  float g = sin(uTime * 0.75 + w.x * 0.10 + w.z * 0.12) * 0.5 + 0.5;
  float f = sin(uTime * 2.1 + w.x * 0.8 + w.y * 0.9) * 0.5 + sin(uTime * 3.4 + w.z * 1.1) * 0.3;
  w.xyz += vec3(uWind.x, 0.25 * f, uWind.y) * (g * 0.7 + f * 0.22) * uWind.z * SWAY_M;
  world = w.xyz; worldN = normalize(mat3(m) * normal);
  float v = floor(aCard.z / 2000.0 + 0.0001);
  vUv2 = vec2(clamp(aCard.z - v * 2000.0, 0.0, 1.0), v);
  vShade = aCard.w;
  float tw = f * 0.05;
  vec2 c = vec2(aCard.x * cos(tw) - aCard.y * sin(tw), aCard.x * sin(tw) + aCard.y * cos(tw)) * scale;
  vec4 e = viewMatrix * w;
  e.xy += c * 0.5;
  return e;
}`;

const mats = new Map<string, { main: ShaderMaterial; depth: ShaderMaterial }>();

function canopyMaterial(leaf: LeafName, sway: number) {
  const key = `${leaf}${sway}`, hit = mats.get(key);
  if (hit) return hit;
  const uniforms = { ...U, uLeaf: { value: leafAtlas() } }, defines = { LAMPS: quality.lamps, SWAY_M: sway.toFixed(3), CELL: Leaf[leaf] };
  const sample = `uniform sampler2D uLeaf; varying vec2 vUv2; varying float vShade;
    vec4 leafTexel() { vec2 cell = vec2(mod(float(CELL), 2.0), 1.0 - floor(float(CELL) / 2.0)); return texture2D(uLeaf, (cell + clamp(vUv2, 0.01, 0.99)) * 0.5); }`;
  const main = new ShaderMaterial({
    uniforms, defines, side: DoubleSide, alphaToCoverage: quality.samples > 0,
    vertexShader: `${GLSL_WORLD}\nvarying vec3 vW, vN, vC;\n${CARD_VERT}\nvoid main() { vec4 e = cardPosition(vW, vN); vC = color; gl_Position = projectionMatrix * e; }`,
    fragmentShader: `${GLSL_WORLD}\nvarying vec3 vW, vN, vC;\n${sample}
      void main() {
        vec4 t = leafTexel();
        float a = clamp((t.a - 0.42) / max(fwidth(t.a), 0.02) + 0.5, 0.0, 1.0);
        if (a < 0.35) discard;
        vec3 n = normalize(vN), v = normalize(cameraPosition - vW);
        float d = dot(n, uSunDir);
        float gob = texture2D(uDetail, vW.xz * 0.035 + vW.y * 0.021).r;
        float lit = smoothstep(-0.30, 0.78, d + (t.r - 0.6) * 0.75 + (gob - 0.5) * 0.7);
        vec3 base = vC * (0.52 + t.r * 0.95);
        vec3 sky = mix(uSkyLow * 0.16 + uFogCol * 0.16, uSkyTop * 0.42 + uSkyMid * 0.24, n.y * 0.5 + 0.5);
        vec3 c = base * (uSunCol * lit * 0.40 + sky) * vShade;
        // Leaves lit from behind glow. This is most of what makes a wood feel alive at sunset.
        float back = pow(max(dot(-v, uSunDir), 0.0), 3.5) * (0.35 + 0.65 * vShade);
        c += vC * vec3(1.25, 1.12, 0.45) * uSunCol * back * 0.36 * t.r;
        c += uRimCol * pow(1.0 - max(dot(n, v), 0.0), 3.0) * max(n.y, 0.0) * 0.10;
        c += base * lampLight(vW, n) * 0.85;
        gl_FragColor = vec4(air(c, vW, cameraPosition), a);
      }`,
    vertexColors: true,
  });
  const depth = new ShaderMaterial({
    uniforms, defines, side: DoubleSide, blending: NoBlending,
    vertexShader: `${GLSL_WORLD}\n${CARD_VERT}\nvoid main() { vec3 a, b; gl_Position = projectionMatrix * cardPosition(a, b); }`,
    fragmentShader: `#include <packing>\n${sample}\nvoid main() { if (leafTexel().a < 0.5) discard; gl_FragColor = packDepthToRGBA(gl_FragCoord.z); }`,
  });
  const pair = { main, depth };
  mats.set(key, pair);
  return pair;
}

export function canopy(geo: BufferGeometry, leaf: LeafName, at?: Matrix4[], sway = 0.16): Mesh {
  const { main, depth } = canopyMaterial(leaf, sway);
  const mesh = at ? new InstancedMesh(geo, main, at.length) : new Mesh(geo, main);
  if (at) { at.forEach((m, i) => (mesh as InstancedMesh).setMatrixAt(i, m)); (mesh as InstancedMesh).computeBoundingSphere(); }
  mesh.customDepthMaterial = depth;
  mesh.castShadow = true;
  return mesh;
}
