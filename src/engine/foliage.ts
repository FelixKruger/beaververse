import { finish } from './slices.ts';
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
export function leafAtlas(): CanvasTexture {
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

/** One card of leaves. `out` is the way the mass it belongs to faces, so light wraps the whole mass and not the card. */
export interface Spray {
  at: V3; out: V3; color: V3; size: number; spin: number;
  leaf?: LeafName;
  shade?: number;
  /** How much sun, sky and lamplight reaches it, and when that lamp lights. */
  sun?: number; sky?: number; warm?: number; phase?: number;
}

/** Leaf cards, and solid leafy lumps behind them, gathered into one mesh. */
class Leaves {
  private readonly pos: number[] = [];
  private readonly nrm: number[] = [];
  private readonly col: number[] = [];
  private readonly card: number[] = [];
  private readonly light: number[] = [];
  private readonly idx: number[] = [];

  /** `u` and `v` run 0 to 1 across the painted cell. */
  vertex(s: Spray, dx: number, dy: number, u: number, v: number): number {
    this.pos.push(...s.at); this.nrm.push(...s.out); this.col.push(...s.color);
    this.card.push(dx, dy, (Leaf[s.leaf ?? 'broad'] * 1024 + Math.round(v * 1023)) * 1024 + Math.round(u * 1023), s.shade ?? 1);
    this.light.push(s.sun ?? 1, s.sky ?? 1, s.warm ?? 0, s.phase ?? 0);
    return this.pos.length / 3 - 1;
  }
  spray(s: Spray): void {
    const c = Math.cos(s.spin) * s.size, n = Math.sin(s.spin) * s.size;
    const o = this.vertex(s, -c + n, -n - c, 0, 0);
    this.vertex(s, c + n, n - c, 1, 0);
    this.vertex(s, c - n, n + c, 1, 1);
    this.vertex(s, -c - n, -n + c, 0, 1);
    this.idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
  }
  tri(a: number, b: number, c: number): void { this.idx.push(a, b, c); }

  build(margin: number): BufferGeometry {
    const g = new BufferGeometry(), count = this.pos.length / 3;
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(this.nrm), 3));
    g.setAttribute('color', new BufferAttribute(new Float32Array(this.col), 3));
    // xy corner offset, z packed cell and uv, w baked depth shade
    g.setAttribute('aCard', new BufferAttribute(new Float32Array(this.card), 4));
    // sun, sky, lamplight, lamp phase
    g.setAttribute('aLight', new BufferAttribute(new Float32Array(this.light), 4));
    g.setIndex(count > 65535 ? new BufferAttribute(new Uint32Array(this.idx), 1) : new BufferAttribute(new Uint16Array(this.idx), 1));
    g.computeBoundingSphere();
    g.boundingSphere!.radius += margin;
    return g;
  }
}

/** Loose cards placed one by one: vines, moss, flower boxes. Cells can be mixed freely. */
export function sprayGeometry(sprays: Spray[]): BufferGeometry {
  const leaves = new Leaves();
  let big = 0;
  for (const s of sprays) { leaves.spray(s); big = Math.max(big, s.size); }
  return leaves.build(big * 1.5);
}

/** Leaf cards scattered through round puffs. Each remembers which way is out, so light wraps the whole mass. */
export function canopyGeometry(puffs: Puff[], look: CanopyLook): BufferGeometry {
  const rand = rng(look.seed ?? 5), dark = hex(look.dark), mid = hex(look.mid), light = hex(look.light), leaves = new Leaves();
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
      const hue = 1 + (rand() - 0.5) * 0.22, spin = look.leaf === 'pine' ? (rand() - 0.5) * 0.9 : rand() * 6.283, size = look.size * (0.72 + rand() * 0.62);
      const shade = 0.52 + 0.48 * Math.min(1, Math.max(0, (depth - 0.72) / 0.32 * 0.65 + high * 0.55));
      leaves.spray({ at: x, out: d, color: [c[0]! * hue, c[1]!, c[2]! / hue], size, spin, leaf: look.leaf, shade });
    }
  }
  return leaves.build(look.size * 1.5);
}

export interface Tone { dark: V3; mid: V3; light: V3 }
/** A leafy mass of a big crown. `mixed` is the share of its clumps that take the `other` tone. */
export interface Mass extends Puff, Tone { mixed: number; other?: Tone }
export interface CrownLook {
  /** Card size in metres, and cards per square metre over it. */
  size: number; density: number;
  /** Rings in each solid core. */
  detail: number;
  seed: number;
  /** Direction of the low sun, for shade baked across the whole crown. */
  sun: V3;
  /** Lamplight at a place, and when it lights. */
  warm?: (at: V3, out: V3) => [amount: number, phase: number];
  /** Vines, moss and flowers that hang from it. They pick up lamplight too. */
  extra?: Spray[];
}

/** A crown of solid leafy lumps with cards breaking the outline. The lumps hide what is behind them, so a phone draws few leaves. */
export function crownGeometry(masses: Mass[], look: CrownLook): BufferGeometry { return finish(crownGeometrySteps(masses, look)); }
export function* crownGeometrySteps(masses: Mass[], look: CrownLook): Generator<void, BufferGeometry> {
  const rand = rng(look.seed), leaves = new Leaves(), squash = (p: Puff) => p.squash ?? 0.8;
  const within = (at: V3, q: Puff) => Math.hypot(at[0] - q.c[0], (at[1] - q.c[1]) / squash(q), at[2] - q.c[2]) / q.r;
  /** Metres of leaves between here and the light. */
  const through = (at: V3, dir: V3): number => {
    let sum = 0;
    for (const q of masses) {
      const s = squash(q), o = [at[0] - q.c[0], (at[1] - q.c[1]) / s, at[2] - q.c[2]], d = [dir[0], dir[1] / s, dir[2]];
      const a = d[0]! ** 2 + d[1]! ** 2 + d[2]! ** 2, b = o[0]! * d[0]! + o[1]! * d[1]! + o[2]! * d[2]!, c = o[0]! ** 2 + o[1]! ** 2 + o[2]! ** 2 - (q.r * 0.86) ** 2, h = b * b - a * c;
      if (h <= 0) continue;
      const root = Math.sqrt(h);
      sum += Math.max(0, (root - b) / a) - Math.max(0, (-root - b) / a);
    }
    return sum;
  };
  // Every mass is a heap of clumps, each lit on top and dark where it meets the next. That is what stops it being a green ball.
  const heaps = masses.map((p) => {
    const n = Math.round(7 + p.r * 2.2);
    return Array.from({ length: n }, (_, i) => {
      const y = 1 - 2 * ((i + 0.5) / n), a = i * 2.39996 + rand() * 0.9, s = Math.sqrt(1 - y * y), low = y < -0.2 ? 0.86 : 1;
      return { u: [s * Math.cos(a), y, s * Math.sin(a)] as V3, far: (0.58 + rand() * 0.16) * low, wide: 0.31 + rand() * 0.13, tone: rand(), kin: rand() };
    });
  });
  /** How far out the leaves reach this way, which way they face there, how deep in a crease, and on which clump. */
  const surface = (m: number, d: V3) => {
    let best = 0.62, second = 0.56, n: V3 = d, tone = 0.5, kin = 0.5;
    for (const c of heaps[m]!) {
      const k = (d[0] * c.u[0] + d[1] * c.u[1] + d[2] * c.u[2]) * c.far, h = c.wide ** 2 - c.far ** 2 + k * k;
      if (h <= 0 || k < 0) continue;
      const t = k + Math.sqrt(h);
      if (t > best) { second = best; best = t; tone = c.tone; kin = c.kin; n = [(d[0] * t - c.u[0] * c.far) / c.wide, (d[1] * t - c.u[1] * c.far) / c.wide, (d[2] * t - c.u[2] * c.far) / c.wide]; } else if (t > second) second = t;
    }
    const o = [n[0] * 0.72 + d[0] * 0.45, n[1] * 0.72 + d[1] * 0.45, n[2] * 0.72 + d[2] * 0.45], l = Math.hypot(o[0]!, o[1]!, o[2]!) || 1;
    return { far: best, n: [o[0]! / l, o[1]! / l, o[2]! / l] as V3, open: Math.min(1, (best - second) / 0.15), tone, kin };
  };
  const spray = (m: number, at: V3, on: ReturnType<typeof surface>, lift: number, shade: number): Omit<Spray, 'size' | 'spin'> => {
    const p = masses[m]!, kin = on.kin < p.mixed && p.other ? p.other : p, sun = Math.exp(-through(at, look.sun) * 0.17), sky = 1.75 * Math.exp(-through(at, [0, 1, 0]) * 0.12);
    const k = Math.min(1, Math.max(0, 0.34 + on.n[1] * 0.42 + on.open * 0.12 + (on.tone - 0.5) * 0.24 + lift)), a = k < 0.5 ? kin.dark : kin.mid, b = k < 0.5 ? kin.mid : kin.light, t = k < 0.5 ? k * 2 : k * 2 - 1;
    const [warm, phase] = look.warm?.(at, on.n) ?? [0, 0];
    return { at, out: on.n, color: [0, 1, 2].map((i) => a[i]! + (b[i]! - a[i]!) * t) as V3, shade: shade * (0.56 + 0.44 * on.open), sun, sky, warm, phase };
  };
  for (const [m, p] of masses.entries()) {
    yield;
    const rows = Math.max(5, Math.round(look.detail * Math.sqrt(p.r / 4))), cols = rows * 2, grid: number[][] = [], buried: boolean[][] = [];
    for (let i = 0; i <= rows; i++) {
      grid.push([]); buried.push([]);
      for (let j = 0; j <= cols; j++) {
        const f = (i / rows) * Math.PI, a = (j / cols) * Math.PI * 2, d: V3 = [Math.sin(f) * Math.cos(a), Math.cos(f), Math.sin(f) * Math.sin(a)];
        const on = surface(m, d), r = p.r * on.far * 0.93, at: V3 = [p.c[0] + d[0] * r, p.c[1] + d[1] * r * squash(p), p.c[2] + d[2] * r];
        buried[i]!.push(masses.some((q) => q !== p && within(at, q) < 0.58));
        // The painted cell is folded back and forth over the lump, staying in its leafy middle.
        const fold = (t: number) => 0.32 + 0.36 * Math.abs(((t % 2) + 2) % 2 - 1);
        grid[i]!.push(leaves.vertex({ ...spray(m, at, on, -0.16, 0.66), size: 0, spin: 0 }, 0, 0, fold(j * 0.5), fold(i * 0.5)));
      }
    }
    for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
      if (buried[i]![j] && buried[i]![j + 1] && buried[i + 1]![j] && buried[i + 1]![j + 1]) continue;
      const [a, b, c, d] = [grid[i]![j]!, grid[i]![j + 1]!, grid[i + 1]![j]!, grid[i + 1]![j + 1]!];
      leaves.tri(a, b, c); leaves.tri(b, d, c);
    }
    const n = Math.round((4 * Math.PI * p.r * p.r * look.density) / (look.size * look.size));
    for (let i = 0; i < n; i++) {
      if(i % 32 === 0) yield;
      const y = 1 - 2 * ((i + 0.5) / n), a = i * 2.39996 + rand() * 0.8, s = Math.sqrt(1 - y * y), d: V3 = [s * Math.cos(a), y, s * Math.sin(a)];
      // One card in eight is a stray twig that breaks the outline.
      const stray = rand() < 0.125, on = surface(m, d), depth = on.far + (stray ? 0.06 + rand() * 0.12 : rand() * 0.07 - 0.02);
      const at: V3 = [p.c[0] + d[0] * p.r * depth, p.c[1] + d[1] * p.r * depth * squash(p), p.c[2] + d[2] * p.r * depth];
      if (masses.some((q) => q !== p && within(at, q) < 0.66)) continue;
      const warmer = 1 + (rand() - 0.5) * 0.12, card = spray(m, at, on, (rand() - 0.5) * 0.16, 0.88 + rand() * 0.14);
      card.color = [card.color[0] * warmer, card.color[1], card.color[2] / warmer];
      leaves.spray({ ...card, size: look.size * (stray ? 0.5 + rand() * 0.3 : 0.72 + rand() * 0.6), spin: rand() * 6.283 });
    }
  }
  for (const s of look.extra ?? []) { const [warm, phase] = look.warm?.(s.at, s.out) ?? [0, 0]; leaves.spray({ warm, phase, sky: 0.45 + 0.55 * Math.exp(-through(s.at, [0, 1, 0]) * 0.13), ...s }); }
  return leaves.build(look.size * 1.5);
}

export const CARD_VERT = /* glsl */ `
attribute vec4 aCard; attribute vec4 aLight;
varying vec3 vUv2; varying float vShade; varying vec4 vLight;
uniform float uShake;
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
  w.xyz += vec3(sin(uTime * 23.0 + w.y * 1.7), 0.7 * sin(uTime * 29.0 + w.x * 1.3), sin(uTime * 26.0 + w.z * 1.5)) * uShake;
  #ifdef BOW_M
    vec3 bow = pressed(m[3].xz); float tall = max(0.0, w.y - m[3].y); w.xz += bow.xy * tall * BOW_M; w.y -= tall * (bow.z * 0.34 + 0.2 * min(1.0, length(bow.xy)));
  #endif
  world = w.xyz; worldN = normalize(mat3(m) * normal);
  float cell = floor(aCard.z / 1048576.0), rest = aCard.z - cell * 1048576.0, v = floor(rest / 1024.0);
  vUv2 = vec3((rest - v * 1024.0) / 1023.0, v / 1023.0, cell);
  vShade = aCard.w; vLight = aLight;
  float tw = f * 0.05;
  vec2 c = vec2(aCard.x * cos(tw) - aCard.y * sin(tw), aCard.x * sin(tw) + aCard.y * cos(tw)) * scale;
  vec4 e = viewMatrix * w;
  e.xy += c * 0.5;
  return e;
}`;

/** A number that makes leaves tremble, in metres. Share one object between meshes that shake together. */
export interface Shake { value: number }
const STILL: Shake = { value: 0 };
const mats = new Map<string, { main: ShaderMaterial; depth: ShaderMaterial }>();

function canopyMaterial(sway: number, shake: Shake) {
  const key = `${sway}`, hit = shake === STILL ? mats.get(key) : undefined;
  if (hit) return hit;
  const uniforms = { ...U, uLeaf: { value: leafAtlas() }, uShake: shake }, defines = { LAMPS: quality.lamps, SWAY_M: sway.toFixed(3) };
  const sample = `uniform sampler2D uLeaf; varying vec3 vUv2; varying float vShade; varying vec4 vLight;
    vec4 leafTexel() { float cell = floor(vUv2.z + 0.5); vec2 at = vec2(mod(cell, 2.0), 1.0 - floor(cell / 2.0)); return texture2D(uLeaf, (at + clamp(vUv2.xy, 0.01, 0.99)) * 0.5); }`;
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
        float lit = smoothstep(-0.30, 0.78, d + (t.r - 0.6) * 0.75 + (gob - 0.5) * 0.7) * vLight.x;
        vec3 base = vC * (0.52 + t.r * 0.95);
        vec3 sky = mix(uSkyLow * 0.16 + uFogCol * 0.16, uSkyTop * 0.42 + uSkyMid * 0.24, n.y * 0.5 + 0.5) * vLight.y;
        vec3 c = base * (uSunCol * lit * 0.40 + sky) * vShade;
        // Leaves lit from behind glow. This is most of what makes a wood feel alive at sunset.
        float back = pow(max(dot(-v, uSunDir), 0.0), 3.5) * (0.35 + 0.65 * vShade) * (0.3 + 0.7 * vLight.x);
        c += vC * vec3(1.25, 1.12, 0.45) * uSunCol * back * 0.36 * t.r;
        c += uRimCol * pow(1.0 - max(dot(n, v), 0.0), 3.0) * max(n.y, 0.0) * 0.10 * vLight.y;
        // Lamps too far off to be in the live set were baked; whichever is brighter wins, so nothing is lit twice.
        vec3 baked = vec3(1.5, 0.78, 0.28) * vLight.z * smoothstep(vLight.w, vLight.w + 0.035, uIgnite * 1.05) * uLampPower;
        c += base * max(lampLight(vW, n) * 0.85, baked);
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
  if (shake === STILL) mats.set(key, pair);
  return pair;
}

/** `_leaf` says what is on the cards; the geometry already carries it. */
export function canopy(geo: BufferGeometry, _leaf: LeafName, at?: Matrix4[], sway = 0.16, shake: Shake = STILL): Mesh {
  const { main, depth } = canopyMaterial(sway, shake);
  const mesh = at ? new InstancedMesh(geo, main, at.length) : new Mesh(geo, main);
  if (at) { at.forEach((m, i) => (mesh as InstancedMesh).setMatrixAt(i, m)); (mesh as InstancedMesh).computeBoundingSphere(); }
  mesh.customDepthMaterial = depth;
  mesh.castShadow = true;
  return mesh;
}
