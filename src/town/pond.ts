// The Returning Pond: the oval rim, its fourteen logs, the two stumps, the holes that beg to be filled, and the water.
import { finish } from '../engine/slices.ts';
import { BufferAttribute, BufferGeometry, Color, DoubleSide, DynamicDrawUsage, Group, InstancedMesh, Matrix4, Mesh, MeshLambertMaterial, Object3D, PerspectiveCamera, Quaternion, Scene, ShaderMaterial, Vector3, Vector4, WebGLRenderer } from 'three';
import type { Deck, Part } from '../contract.ts';
import type { Lamp } from '../engine/stage.ts';
import { Kit, WOOD, hex, mixHex } from '../engine/kit.ts';
import type { Look } from '../engine/kit.ts';
import { Kind, makePaint } from '../engine/paint.ts';
import { GLSL_SEA, GLSL_SPLASH, PondWater, SEA, WAVES, RIPPLES, makeFall, rippleTexture, seaHeight } from '../engine/water.ts';
import { GLSL_WORLD, U } from '../engine/uniforms.ts';
import { clamp, fbm, hashString, noise3, rng, smoothstep } from '../engine/noise.ts';
import { quality, tier } from '../engine/quality.ts';
import type { V3 } from '../engine/sdf.ts';
import { Spray } from '../play/spray.ts';
import { GRAVITY, PACE, POND, SLOTS, inPond, other, rippleBeat, slotAt, slotBeat, slotReach, stumpAt } from '../../shared/pond.ts';
import type { Ripple, Stump, Wave } from '../../shared/pond.ts';
import { RINGS } from '../../shared/log.ts';
import type { LogShape } from '../../shared/log.ts';
import type { RimLog } from '../../shared/protocol.ts';
import { RIDE_LENGTH, groundHeight, rideAt } from '../../shared/plan.ts';

export type GapLook = 'open' | 'yours' | 'not-yours' | 'none';
export interface PondView extends Part {
  /** Replace the whole ring, without ceremony. */
  setRim(logs: RimLog[]): void;
  /** One log drops into its socket with a thunk and a wobble. */
  addLog(log: RimLog): void;
  wave(w: Wave): void;
  dropWave(id: number): void;
  ripple(r: Ripple): void;
  /** The water throws whoever stands on this stump. */
  column(stump: Stump, height: number): void;
  /** The Big Wet: over the rim everywhere, then glass. */
  wet(): void;
  gap(slot: number, look: GapLook, hue?: number): void;
  update(dt: number, beat: number): void;
  drawMirror(gl: WebGLRenderer, scene: Scene, camera: PerspectiveCamera): void;
  splash(x: number, z: number, size: number): void;
  /** The middle of the part of a log you can see, or of the hole where one belongs. */
  logPoint(slot: number): Vector3;
  /** Height of the water here, waves and all, or null outside the pond. */
  surface(x: number, z: number): number | null;
  /** How many beavers other than you stand on a stump, so it sits lower. */
  stand(stump: Stump, beavers: number): void;
  /** The colour of a person's waves, as a hue. Without it, a colour is drawn from their id. */
  hueOf: (by: string) => number | null;
  /** Droplets, crowns and mist, free for anyone who needs a splash. */
  readonly spray: Spray;
  /** Fresh wood flying off somebody's teeth. */
  chips(at: Vector3): void;
  /** Left out of the mirror. Add anything else too small or busy to reflect. */
  unmirrored: Object3D[];
}

const TAU = Math.PI * 2, LOW = tier === 'low', RICH = tier === 'high';
const LOG_FOOT = 0.38, LOG_LONG = 1.2, LOG_WIDE = 0.21, STUMP_TOP = 0.95, STUMP_WIDE = 0.6;
const FRESH = '#e3a35c', PALE = '#f6c983', GROOVE = '#b5652f', INDIGO = '#3c4a86', CREAM = '#f2e2be', MUD = '#6d5038';
/** Bark and fresh wood for each of WOODS, the same tones the log has in your paws. */
const BARKS = ['#7d4b34', '#d8c9b4', '#8a7a4f', '#7c3b32', '#7a5a3d', '#a09688'], INNER = ['#e8b36c', '#f3d9a6', '#e6c98a', '#d98f62', '#edc37e', '#cdb79a'];

// ---- The oval, measured along its edge --------------------------------------------------------------------------

const STEPS = 1440, lengths = new Float64Array(STEPS + 1);
const edge = (a: number): [number, number] => [POND.b * Math.sin(a), POND.a * Math.cos(a)];
for (let i = 1; i <= STEPS; i++) { const [x0, z0] = edge(((i - 1) / STEPS) * TAU), [x1, z1] = edge((i / STEPS) * TAU); lengths[i] = lengths[i - 1]! + Math.hypot(x1 - x0, z1 - z0); }
const ROUND = lengths[STEPS]!;
const wrap = (s: number) => ((s % ROUND) + ROUND) % ROUND;
/** Shortest way round from b to a. */
const apart = (a: number, b: number) => { const d = wrap(a - b); return d > ROUND / 2 ? d - ROUND : d; };
/** Metres round the rim from its southern tip, going east. */
const along = (x: number, z: number): number => { const t = (((Math.atan2(x / POND.b, z / POND.a) / TAU) % 1) + 1) % 1 * STEPS, i = Math.floor(t); return lengths[i]! + (lengths[Math.min(STEPS, i + 1)]! - lengths[i]!) * (t - i); };
interface Edge { x: number; z: number; nx: number; nz: number }
function rimAt(s: number): Edge {
  const d = wrap(s);
  let lo = 0, hi = STEPS;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (lengths[m]! <= d) lo = m; else hi = m; }
  const [x, z] = edge(((lo + (d - lengths[lo]!) / (lengths[hi]! - lengths[lo]!)) / STEPS) * TAU), nx = x / POND.b ** 2, nz = z / POND.a ** 2, l = Math.hypot(nx, nz);
  return { x, z, nx: nx / l, nz: nz / l };
}
/** A place by the rim: metres round, metres outward, height. */
const by = (s: number, out: number, y: number): V3 => { const e = rimAt(s); return [e.x + e.nx * out, y, e.z + e.nz * out]; };
const facingOut = (s: number) => { const e = rimAt(s); return Math.atan2(e.nx, e.nz); };

const SOCKETS = Array.from({ length: SLOTS }, (_, i) => { const p = slotAt(i); return along(p.x, p.z); });
/** Between two sockets on the east side, where the creek begins. */
const SPILL = along(3.52, 3.36);
const STAIRS = [{ s: 0, wide: 3.3 }, { s: along(-3.87, 1.14), wide: 1.5 }, { s: along(3.87, -1.14), wide: 1.5 }];
/** How far the bank is cut away here: 0 whole, 1 down to the sill. */
const holeDepth = (s: number, out: number): number => {
  const p = by(s - 0.05, out, 0), q = by(s + 0.05, out, 0), spread = Math.hypot(p[0] - q[0], p[2] - q[2]) / 0.1;
  let d = 0;
  for (const k of SOCKETS) d = Math.max(d, smoothstep(0.34, 0.28, Math.abs(apart(s, k)) * spread));
  return Math.max(d, smoothstep(0.46, 0.38, Math.abs(apart(s, SPILL)) * spread));
};

// ---- Timber that has been chewed --------------------------------------------------------------------------------

const TEETH = /* glsl */ `
  if ((kind == 1 || kind == 9) && vSurf.w > 0.5) {
    // Bites laid over each other like fish scales: a pale lip at the front of each, honey in the hollow, burnt orange where the next one starts.
    vec2 q = vPUv * vec2(6.6, 9.4) + 3.0, id = floor(q), fr = q - id, to = vec2(0.0), who = vec2(0.5); float top = -9.0, near1 = 9.0, rim1 = 1.0;
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
      vec2 o = vec2(float(i), float(j)), r = fract(sin(vec2(dot(id + o, vec2(127.1, 311.7)), dot(id + o, vec2(269.5, 183.3)))) * 43758.5453), k = o + 0.15 + 0.70 * r - fr;
      float l = length(k) * 0.90, rank = o.x + r.x * 0.7 + (r.y - 0.5) * 0.9;
      if (l < 1.0 ? rank > top : top < -8.0 && l < near1) { if (l < 1.0) top = rank; near1 = l; to = k; who = r; rim1 = l; }
    }
    float fall = smoothstep(-0.75, 0.80, to.x + (who.y - 0.5) * 0.3);
    c *= mix(vec3(0.70, 0.57, 0.44), vec3(1.07, 1.16, 1.28), fall) * (0.93 + 0.16 * who.x);
    c *= 1.0 + vec3(0.10, 0.20, 0.34) * smoothstep(0.80, 0.97, rim1);
    c *= 0.93 + 0.14 * texture2D(uDetail, vPUv * vec2(0.5, 3.2)).g;
    vec3 dx = dFdx(vWPos), dy = dFdy(vWPos); vec2 ux = dFdx(vPUv), uy = dFdy(vPUv); float det = ux.x * uy.y - uy.x * ux.y;
    if (abs(det) > 1e-12) slope = -(normalize((dx * uy.y - dy * ux.y) * sign(det)) * to.x + normalize((dy * ux.x - dx * uy.x) * sign(det)) * to.y) * 0.62;
    paintGloss = 0.12;
  } else if (kind == 9) {
    // Bark on a log is small plates running along it, not the great ridges of a standing tree.
    vec4 a = texture2D(uDetail, vPUv * vec2(0.26, 0.78) + 0.13), b = texture2D(uDetail, vPUv * vec2(0.55, 1.7));
    float crack = smoothstep(0.20, 0.03, a.b + (b.r - 0.5) * 0.10); h = a.g * 0.5 + b.r * 0.5;
    c *= mix(vec3(0.72, 0.68, 0.74), vec3(1.26, 1.18, 1.04), smoothstep(0.25, 0.75, h)) * (1.0 - 0.50 * crack);
    slope = grainSlope(vPUv, vec2(0.45, 1.5)) * 1.1 + triSlope(dp * 1.4, n) * 0.6;
  } else `;

/** The world's paint, plus tooth marks wherever `phase` is set on wood or bark. With `moves`, sixteen pieces hop and light up on their own. */
function chewPaint(moves?: { uMove: { value: Vector4[] }; uPivot: { value: Vector3[] }; uShine: { value: Vector3[] } }): MeshLambertMaterial {
  const m = makePaint(moves ? { local: true, gobo: 0.35 } : { gobo: 0.45 }), before = m.onBeforeCompile;
  m.onBeforeCompile = (s, gl) => {
    before(s, gl);
    s.fragmentShader = s.fragmentShader.replace('if (kind == 1) {', `${TEETH} if (kind == 1) {`);
    if (!moves) return;
    Object.assign(s.uniforms, moves);
    s.vertexShader = s.vertexShader.replace('attribute vec4 aSurf;', `attribute float aPiece; uniform vec4 uMove[${PIECES}]; uniform vec3 uPivot[${PIECES}], uShine[${PIECES}]; varying vec3 vShine;\nattribute vec4 aSurf;`)
      .replace('vSurf = aSurf;', 'int piece = int(aPiece + 0.5); vec4 mv = uMove[piece]; transformed += cross(vec3(mv.x, 0.0, mv.z), transformed - uPivot[piece]) + vec3(0.0, mv.y, 0.0); vShine = uShine[piece];\nvSurf = aSurf;');
    s.fragmentShader = s.fragmentShader.replace('varying vec4 vSurf;', 'varying vec4 vSurf; varying vec3 vShine;')
      .replace('+ paintGlow +', '+ vShine * (diffuseColor.rgb * mix(1.0, 1.7, step(0.5, vSurf.w)) + 0.035 + 0.45 * edge) + paintGlow +');
  };
  m.customProgramCacheKey = () => (moves ? 'chewed-moving' : 'chewed');
  return m;
}

const bark = (color: string, moss = 0.3): Look => ({ color, kind: 'bark', moss, vary: 0.12 });
const bitten: Look = { color: FRESH, kind: 'wood', phase: 1, vary: 0.10 };
/** Bitten long ago. Honey is kept for fresh work, so the logs stay the brightest wood here. */
const aged: Look = { color: '#9c7044', kind: 'wood', phase: 1, moss: 0.12, vary: 0.16 };

/** A pole with a slight bow and both ends chewed to blunt points. */
function pole(k: Kit, a: V3, b: V3, r: number, look: Look, tips: [number, number] = [1, 1], sides = LOW ? 5 : 8, through?: V3, ends = aged): void {
  const A = new Vector3(...a), B = new Vector3(...b), d = B.clone().sub(A), len = d.length(), seed = k.r(0, 90);
  d.normalize();
  const x = (Math.abs(d.y) > 0.9 ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0)).cross(d).normalize(), y = d.clone().cross(x), bow = through ? new Vector3(...through).sub(A.clone().lerp(B, 0.5)) : x.clone().multiplyScalar(k.r(-1, 1)).addScaledVector(y, k.r(-1, 1)).multiplyScalar(len * 0.02);
  const rows = (list: [t: number, w: number][], what: Look) => {
    const pos: number[] = [], nrm: number[] = [], uv: number[] = [], idx: number[] = [];
    list.forEach(([t, w], i) => {
      const [t0, w0] = list[Math.max(0, i - 1)]!, [t1, w1] = list[Math.min(list.length - 1, i + 1)]!, lean = -((w1 - w0) * r) / Math.max(0.01, (t1 - t0) * len);
      const at = A.clone().addScaledVector(d, t * len).addScaledVector(bow, 4 * clamp(t) * (1 - clamp(t)));
      for (let j = 0; j <= sides; j++) {
        const q = (j / sides) * TAU, c = Math.cos(q), s = Math.sin(q), wob = r * w * (0.90 + 0.22 * noise3(c * 1.4 + seed, s * 1.4, t * 3)), o = x.clone().multiplyScalar(c).addScaledVector(y, s);
        pos.push(at.x + o.x * wob, at.y + o.y * wob, at.z + o.z * wob);
        const n = o.clone().addScaledVector(d, lean).normalize();
        nrm.push(n.x, n.y, n.z); uv.push(t * len + seed, (j / sides) * TAU * r + seed);
        if (i && j) { const e = i * (sides + 1) + j; idx.push(e - sides - 2, e - sides - 1, e - 1, e - sides - 1, e, e - 1); }
      }
    });
    k.tris(pos, nrm, uv, idx, what);
  };
  const tip = clamp((r * 2.1) / len, 0, 0.3), lo = tips[0] ? tip : 0, hi = tips[1] ? 1 - tip : 1;
  rows(LOW ? [[lo, 1], [(lo + hi) / 2, 1], [hi, 0.94]] : [[lo, 1], [lo + (hi - lo) * 0.3, 1], [lo + (hi - lo) * 0.7, 0.96], [hi, 0.94]], look);
  if (tips[0]) rows([[0, 0.02], [tip * 0.10, 0.42], [tip, 1.03]], ends);
  if (tips[1]) rows([[1 - tip, 0.97], [1 - tip * 0.10, 0.40], [1, 0.02]], ends);
}

/** A thick flagstone with worn edges: broad steps and the path along the rim. */
function flag(k: Kit, at: V3, yaw: number, w: number, d: number, h: number, look: Look, n = LOW ? 8 : 14): void {
  const seed = k.r(0, 80), pos: number[] = [], nrm: number[] = [], uv: number[] = [], idx: number[] = [];
  const rings: [number, number, number][] = LOW ? [[0, 0.5, 1], [0.86, 0.5, 0.92], [1, 0.2, 0.25], [0.97, -0.5, -0.1]] : [[0, 0.5, 1], [0.80, 0.5, 0.96], [0.955, 0.40, 0.62], [1, 0.12, 0.10], [0.97, -0.5, -0.2]];
  rings.forEach(([r, y, up], i) => {
    for (let j = 0; j <= n; j++) {
      const a = (j / n) * TAU, c = Math.cos(a), s = Math.sin(a), box = 1 / Math.pow(Math.abs(c) ** 3.2 + Math.abs(s) ** 3.2, 1 / 3.2), k2 = r * box * (0.88 + 0.22 * noise3(c * 1.7 + seed, s * 1.7, 3)), l = Math.sqrt(1 - Math.min(1, up * up));
      const dip = (noise3(c * r * 1.6 + seed, s * r * 1.6, 9) - 0.5) * h * 0.22;
      pos.push((c * k2 * w) / 2, y * h + dip, (s * k2 * d) / 2); nrm.push(c * l, up, s * l); uv.push(c * k2 * w, s * k2 * d);
      if (i && j) { const e = i * (n + 1) + j; idx.push(e - n - 2, e - n - 1, e - 1, e - n - 1, e, e - 1); }
    }
  });
  k.at(at[0], at[1], at[2], yaw, () => k.tris(pos, nrm, uv, idx, look), k.r(-0.02, 0.02), k.r(-0.02, 0.02));
}

// ---- The rim ------------------------------------------------------------------------------------------------------

const STONES = ['#8d8c84', '#77807c', '#a39a86', '#6b7470', '#958878'];
const stone = (k: Kit, moss: number): Look => ({ color: STONES[Math.floor(k.r(0, STONES.length))]!, kind: 'stone', moss, vary: 0.10 });
const freeOf = (s: number, room: number) => SOCKETS.every((q) => Math.abs(apart(s, q)) > room) && Math.abs(apart(s, SPILL)) > room + 0.12;
const onStairs = (s: number, room = 0) => STAIRS.some((q) => Math.abs(apart(s, q.s)) < q.wide / 2 + room);

/** The mud and turf the whole ring is packed with. */
function bank(k: Kit): void {
  const cuts = new Set<number>(), step = LOW ? 0.9 : 0.36, near = LOW ? [1, -2] : [1, 0, -1, -2];
  for (let i = 0; i < Math.round(ROUND / step); i++) cuts.add(i * step);
  for (const s of [...SOCKETS.map((q) => [q, 0.28, 0.34]), [SPILL, 0.38, 0.46]] as [number, number, number][]) for (const n of near) for (const side of [-1, 1]) cuts.add(wrap(s[0] + side * (n > 0 ? s[2] : s[1] * (1 + n * 0.2))));
  const at = [...cuts].sort((a, b) => a - b).filter((s, i, all) => i === 0 || s - all[i - 1]! > 0.03);
  at.push(ROUND);
  const shape: [number, number][] = [[0.05, -0.12], [0.0, 0.42], [0.02, 0.86], [0.10, 1.03], [0.28, 1.09], [0.56, 1.10], [0.84, 1.07], [1.02, 0.95], [1.16, 0.58], [1.36, 0.16], [1.66, -0.14]];
  const strips: [number, number, Look][] = [[0, 3, { color: '#5f5a4c', kind: 'stone', moss: 0.35, vary: 0 }], [3, 7, { color: '#7a5c3f', kind: 'stone', moss: 0.62, vary: 0 }], [7, 10, { color: MUD, kind: 'stone', moss: 0.82, vary: 0 }]];
  const point = (s: number, j: number): V3 => {
    const e = rimAt(s), [o, h] = shape[j]!, lump = (noise3(e.x * 0.9, j * 0.7, e.z * 0.9) - 0.5), sill = 0.35 - 0.10 * o;
    const out = o + lump * (j > 6 ? 0.34 : j > 2 ? 0.10 : 0.05), y = h + (noise3(e.x * 1.3 + 9, j, e.z * 1.3) - 0.5) * (j > 2 && j < 7 ? 0.05 : 0.10);
    return [e.x + e.nx * out, y + (Math.min(y, sill) - y) * holeDepth(s, o), e.z + e.nz * out];
  };
  for (const [from, to, look] of strips) {
    const pos: number[] = [], nrm: number[] = [], uv: number[] = [], idx: number[] = [], col: number[] = [], w = to - from + 1, base = hex(look.color), pale = mixHex(look.color as string, '#b08f63', 0.55), dark = mixHex(look.color as string, '#3a3630', 0.5);
    at.forEach((s, i) => {
      for (let j = from; j <= to; j++) {
        const p = point(s, j), a = new Vector3(...point(s + 0.04, j)).sub(new Vector3(...point(s - 0.04, j))), b = new Vector3(...point(s, Math.min(10, j + 1))).sub(new Vector3(...point(s, Math.max(0, j - 1)))), n = b.cross(a).normalize();
        pos.push(...p); nrm.push(-n.x, -n.y, -n.z); uv.push(s, j * 0.3);
        const v = fbm(p[0] * 0.8, p[1] * 1.6, p[2] * 0.8, 3), tone = v > 0.5 ? pale : dark, m = Math.min(1, Math.abs(v - 0.5) * 3.2);
        col.push(...base.map((q, c) => q + (tone[c]! - q) * m));
        if (i && j > from) { const o = i * w + j - from; idx.push(o - w - 1, o - w, o - 1, o - w, o, o - 1); }
      }
    });
    if (new Vector3(nrm[3], nrm[4], nrm[5]).dot(new Vector3(...point(at[0]!, from + 1)).sub(new Vector3(...by(at[0]!, 0.5, 0.4)))) < 0) for (let i = 0; i < nrm.length; i++) nrm[i] = -nrm[i]!;
    k.tris(pos, nrm, uv, idx, look, col);
  }
}

/** Darker and cooler towards the ground and the waterline, the way damp things are. */
function dampen(geo: BufferGeometry): BufferGeometry {
  const P = geo.getAttribute('position'), C = geo.getAttribute('color') as BufferAttribute, S = geo.getAttribute('aSurf');
  for (let i = 0; i < P.count; i++) {
    if (S.getX(i) === Kind.glow) continue;
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i), rho = Math.hypot(x / POND.b, z / POND.a), inner = smoothstep(1.06, 0.99, rho);
    const foot = 0.46 + 0.54 * smoothstep(-0.12, 0.42, y - (rho > 1.2 ? Math.min(0.1, groundHeight(x, z) + 0.1) : 0));
    const wet = inner * smoothstep(0.90, 0.74, y + (noise3(x * 3, 1, z * 3) - 0.5) * 0.14), k = foot * (1 - 0.52 * wet);
    C.setXYZ(i, C.getX(i) * k * (1 - 0.10 * wet), C.getY(i) * (k + (1 - k) * 0.06), C.getZ(i) * (k + (1 - k) * 0.12));
  }
  return geo;
}

function* buildRim(lamps: Lamp[]): Generator<void, BufferGeometry> {
  const k = new Kit(1207);
  bank(k);
  yield;
  const detail = LOW ? 3 : 6, big = LOW ? 4 : 8;
  // Inner lip: bent logs between some sockets, river stones between others. Never the same twice in a row.
  const order = [...SOCKETS, SPILL].sort((a, b) => a - b);
  for (const [i, s] of order.entries()) {
    yield;
    const next = i + 1 < order.length ? order[i + 1]! : order[0]! + ROUND, a = s + (s === SPILL ? 0.60 : 0.40), b = next - (wrap(next) === SPILL ? 0.60 : 0.40), len = b - a, tip = len > 3;
    if (i % 3 !== 1 || tip) {
      const n = tip ? 4 : 1;
      for (let q = 0; q < n; q++) {
        const u = a + (len * q) / n - 0.05, v = a + (len * (q + 1)) / n + (tip ? 0.14 : 0.05), y = 1.0 + k.r(-0.04, 0.03), flip = (i + q) % 2;
        pole(k, by(u, 0.11, y + (tip ? 0.05 * flip : 0)), by(v, 0.12, y + k.r(-0.03, 0.04)), k.r(0.115, 0.155), bark(['#6f4a33', '#8a6a4b', '#5d4031'][(i + q) % 3]!, 0.4), tip ? [flip, 1 - flip] : [1, 1], LOW ? 6 : 9, by((u + v) / 2, 0.11, y + 0.02), q ? aged : bitten);
      }
    } else for (let t = a + 0.05; t < b - 0.1;) { const r = k.r(0.19, 0.34), p = by(t + r * 0.6, 0.10, 0.94 + k.r(-0.06, 0.05)); k.rock(p[0], p[1], p[2], r, r * 0.62, r * 0.8, stone(k, 0.55), detail); t += r * k.r(1.35, 1.7); }
    // A scatter of stones at the waterline breaks the long edge.
    for (let t = a; t < b;) { const r = k.r(0.09, 0.24), p = by(t, 0.03 - r * 0.25, 0.62 + k.r(-0.10, 0.10)); if (k.r() < (LOW ? 0.22 : 0.7)) k.rock(p[0], p[1], p[2], r * 1.25, r * 0.72, r, stone(k, 0.3), LOW ? 3 : 4); t += r * k.r(1.7, 3.6); }
  }
  // Sockets: a chewed trough through the bank, wedged by whatever was to hand.
  for (const [i, s] of SOCKETS.entries()) {
    yield;
    k.at(...by(s, 0, 0), facingOut(s), () => {
      trough(k, 0.20, 1.36, 0.33, 0.24, 0.27);
      if (!LOW) for (const side of [-1, 1]) for (const [h, r] of [[1.00, 0.085], [0.80, 0.105], [0.58, 0.115]] as const) {
        const x = side * (0.345 + (1 - h) * 0.03);
        pole(k, [x, h + k.r(-0.02, 0.02), 0.20 + k.r(-0.04, 0.05)], [x + side * k.r(-0.01, 0.04), h - 0.06 + k.r(-0.03, 0.02), k.r(1.10, 1.30) + (1 - h) * 0.25], r, bark(['#6f4a33', '#7d5f45', '#5d4031'][(i + Math.round(h * 9)) % 3]!, 0.4), [0, 1], 6);
      }
      const kind = (i * 5) % 7;
      for (const side of [-1, 1]) {
        const x = side * k.r(0.345, 0.375);
        if (kind === 2 && side > 0 || kind === 5 && side < 0) { k.rock(x * 1.22, 0.86, 0.06, 0.20, 0.34, 0.25, stone(k, 0.5), detail); continue; }
        pole(k, [x * 1.04, 0.30, 0.03], [x + side * k.r(0.0, 0.07), k.r(1.12, 1.30), k.r(0.0, 0.09)], k.r(0.070, 0.095), bark(k.r() < 0.5 ? '#5d4031' : '#76583f', 0.3), [0, 1]);
      }
      // One board to walk across, never quite level. Its notches say how many beats from the near stump.
      const y = 1.085, tip = k.r(-0.03, 0.03), count = slotReach(i) / PACE, z = 0.62;
      k.at(0, y, z, k.r(-0.05, 0.05), () => {
        const plank: Look = { color: i % 4 === 1 ? '#a8947a' : '#b98a55', kind: 'wood', moss: 0.10 };
        if (LOW) k.board(0, 0, 0, 1.02, 0.078, 0.31, plank); else k.block(0, 0, 0, 1.02, 0.078, 0.31, plank, 0.03, 0.02);
        for (const side of [-1, 1]) k.board(side * 0.515, 0, 0, 0.045, 0.084, 0.318, bitten);
        for (let n = 0; n < count; n++) { const x = (n - (count - 1) / 2) * 0.088, w = 0.014, a = -0.07 + k.r(-0.015, 0.015), b = 0.10 + k.r(-0.015, 0.015); k.tris([x - w, 0.0405, b, x + w * 1.3, 0.0405, b, x + w * 0.5, 0.0405, a, x - w * 0.6, 0.0405, a], [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], [0, 0, 1, 0, 1, 1, 0, 1], [0, 1, 2, 0, 2, 3], { color: '#432716', vary: 0.05 }); }
        if (i === 4) k.board(0.36, 0.006, 0, 0.17, 0.09, 0.33, { color: INDIGO, kind: 'cloth' });
      }, 0, tip);
    });
  }
  // The overflow: a longer trough, two real posts and stones to break the fall.
  k.at(...by(SPILL, 0, 0), facingOut(SPILL), () => {
    trough(k, -0.05, 1.72, 0.50, 0.40, 0.33);
    pole(k, [-0.50, 0.2, 0.06], [-0.56, 1.62, 0.10], 0.115, bark('#6a4a35'), [0, 1]);
    pole(k, [0.51, 0.2, 0.02], [0.47, 1.40, -0.02], 0.10, bark('#7d6248'), [0, 1]);
    pole(k, [-0.86, 1.20, 0.10], [0.80, 1.26, 0.03], 0.075, bark('#8a6a4b', 0.4));
    k.beam([-0.62, 1.085, 0.72], [0.62, 1.10, 0.68], 0.34, 0.08, { color: WOOD.pale, kind: 'wood', moss: 0.15 }, 0.03, 0.02);
  });
  for (const [ds, out, r] of [[-0.62, 1.75, 0.38], [0.66, 1.90, 0.44], [-0.35, 2.55, 0.30], [0.15, 2.75, 0.24], [0.78, 2.70, 0.30], [-0.95, 2.35, 0.27]] as const) { const p = by(SPILL + ds, out, 0); k.rock(p[0], Math.max(-0.62, groundHeight(p[0], p[2])) + r * 0.28, p[2], r * 1.15, r * 0.8, r, stone(k, 0.65), LOW ? 3 : 7); }
  // Path stones along the top.
  for (let s = 0.2; s < ROUND - 0.3;) { const w = k.r(0.44, 0.78); if (freeOf(s, 0.62)) flag(k, by(s, 0.56 + k.r(-0.09, 0.09), 1.085), facingOut(s) + k.r(-0.25, 0.25), w, k.r(0.42, 0.6), 0.09, stone(k, 0.22)); s += w * k.r(1.05, 1.5) * (LOW ? 1.35 : 1); }
  // Outside: boulders first, then armfuls of poles leaned on by different paws, some with the bark eaten off.
  for (let s = 0.3, i = 0; s < ROUND - 0.3; i++) {
    yield;
    if (!freeOf(s, 0.40) || onStairs(s, 0.30)) { s += 0.12; continue; }
    if (i % 5 === 2) { const r = k.r(0.38, 0.60), p = by(s, 1.24 + r * 0.18, r * 0.42); k.rock(p[0], p[1], p[2], r * 1.1, r * 0.92, r * 0.82, stone(k, 0.8), big); s += r * 1.25; continue; }
    const lean = (i % 2 ? 1 : -1) * k.r(0.18, 0.62), peeled = k.r() < 0.30, r = k.r(0.068, 0.135), over = k.r(0.90, 1.24);
    const look: Look = peeled ? { color: k.r() < 0.5 ? '#b89a72' : '#a58c70', kind: 'wood', moss: 0.35, vary: 0.12 } : bark(['#6f4a33', '#8a6a4b', '#5d4031', '#9b8a73'][Math.floor(k.r(0, 4))]!, 0.45);
    pole(k, by(s - lean * 0.5, 1.66 + k.r(-0.10, 0.12), -0.10), by(s + lean * 0.5, 1.06 + (1.24 - over) * 0.4 + k.r(-0.03, 0.05), over), r, look, [0, 1], LOW ? 5 : 7, undefined, i % 4 === 0 ? bitten : aged);
    s += r * k.r(1.5, 3.2) * (LOW ? 2.6 : 1);
  }
  // Broad steps to the south, west and east, sunk in the ground.
  for (const st of STAIRS) {
    yield;
    const pieces = st.wide > 2 ? 3 : 1;
    for (const [out, top, thick, deep] of [[1.90, 0.42, 0.62, 0.76], [1.40, 0.78, 0.70, 0.70]] as const) for (let q = 0; q < pieces; q++) {
      const s = st.s + ((q - (pieces - 1) / 2) * st.wide) / pieces, p = by(s - st.wide / pieces / 2, out, 0), e = by(s + st.wide / pieces / 2, out, 0), wide = Math.hypot(p[0] - e[0], p[2] - e[2]);
      flag(k, by(s + k.r(-0.04, 0.04), out + k.r(-0.04, 0.04), top - thick / 2 + k.r(-0.012, 0.012)), facingOut(s) + k.r(-0.05, 0.05), wide * k.r(1.02, 1.10), deep, thick, stone(k, 0.35));
    }
    for (const side of [-1, 1]) { const p = by(st.s + side * (st.wide / 2 + 0.26), 1.52, 0.12), r = k.r(0.32, 0.46); k.rock(p[0], p[1], p[2], r, r * 0.85, r * 1.05, stone(k, 0.8), big); }
  }
  // Whoever climbs out will want a towel.
  const dry = by(2.62, 1.92, 0), y0 = groundHeight(dry[0], dry[2]);
  k.at(...dry, facingOut(2.62) + 0.25, () => {
    pole(k, [-0.52, y0 - 0.1, 0], [-0.55, 1.22, 0.03], 0.055, bark('#76583f'), [0, 1], 6); pole(k, [0.50, y0 - 0.1, 0.02], [0.53, 1.13, -0.02], 0.06, bark('#5d4031'), [0, 1], 6);
    pole(k, [-0.70, 1.05, 0.02], [0.70, 0.99, 0], 0.035, { color: '#b89a72', kind: 'wood' }, [1, 1], 6);
    towel(k, -0.20, 1.045, 0.40, 0.55, CREAM, INDIGO); towel(k, 0.27, 1.02, 0.28, 0.42, INDIGO, CREAM);
  });
  // Shavings swept into a heap by the last person who fitted a log.
  for (const [at, out] of [[SOCKETS[12]! + 0.75, 1.85], [SOCKETS[4]! - 0.8, 1.9]] as const) { const p = by(at, out, 0), y = groundHeight(p[0], p[2]); for (let i = 0; i < (LOW ? 4 : 18); i++) k.at(p[0] + k.r(-0.22, 0.22), y + k.r(0.01, 0.09), p[2] + k.r(-0.2, 0.2), k.r(0, TAU), () => k.board(0, 0, 0, k.r(0.05, 0.10), 0.012, k.r(0.03, 0.05), { color: k.r() < 0.5 ? PALE : FRESH, vary: 0.15 }), k.r(-0.5, 0.5), k.r(-0.5, 0.5)); }
  // Pebbles where the bank meets the square, so nothing stands on bare ground.
  for (let s = 0; s < ROUND; s += k.r(0.26, 0.6) * (LOW ? 4 : 1)) { const p = by(s, k.r(1.62, 2.05), 0), r = k.r(0.05, 0.15); if (Math.abs(apart(s, SPILL)) > 0.8) k.rock(p[0], groundHeight(p[0], p[2]) + r * 0.25, p[2], r * 1.3, r * 0.75, r, stone(k, 0.5), 3); }
  // Lanterns lean over the water on crooked posts. Their long reflections are half the picture at night.
  for (const [s, out, tall, reach, phase] of [[along(-1.9, 7.0), 1.95, 2.5, 0.55, 0.40], [along(2.75, -6.1), 0.95, 2.6, 0.62, 0.44], [along(-1.75, -7.25), 0.95, 2.25, 0.55, 0.42], [along(3.45, 3.9) - 0.28, 1.05, 2.1, 0.5, 0.46]] as const) {
    yield;
    const f = by(s, out, 0.2), t = by(s + 0.07, out - 0.12, tall), end = by(s - 0.05, out - reach, tall - 0.02);
    pole(k, f, t, 0.085, bark('#5d4031', 0.35), [0, 1]);
    pole(k, by(s, out + 0.22, tall - 0.26), by(s - 0.05, out - reach - 0.12, tall - 0.01), 0.05, bark('#7b5a41', 0.2));
    k.tube([[end[0], end[1], end[2]], [end[0], end[1] - 0.17, end[2]]], 0.012, { color: '#c8a86b', kind: 'cloth' }, 5, false);
    lantern(k, end[0], end[1] - 0.33, end[2], phase);
    lamps.push({ x: end[0], y: end[1] - 0.45, z: end[2], radius: 6.5, color: [1.5, 0.78, 0.28], phase });
  }
  return dampen(k.build());
}

function lantern(k: Kit, x: number, y: number, z: number, phase: number): void {
  const frame: Look = { color: '#4a2f1f', kind: 'wood' };
  k.board(x, y - 0.355, z, 0.34, 0.05, 0.34, frame); k.board(x, y - 0.015, z, 0.40, 0.045, 0.40, frame);
  k.turned([[0.215, 0], [0.12, 0.085], [0.03, 0.15], [0, 0.17]], frame, 7, x, y, z);
  for (const a of [-1, 1]) for (const b of [-1, 1]) k.board(x + a * 0.142, y - 0.185, z + b * 0.142, 0.032, 0.31, 0.032, frame);
  const glow: Look = { color: '#ffb347', kind: 'glow', glow: 5, phase, vary: 0.04 };
  if (LOW) k.board(x, y - 0.185, z, 0.23, 0.28, 0.23, glow); else k.block(x, y - 0.185, z, 0.23, 0.28, 0.23, glow, 0.045, 0);
}

/** A cloth folded over a rail at the local x, with two stripes near its hem. */
function towel(k: Kit, x: number, y: number, wide: number, long: number, color: string, stripe: string): void {
  const pos: number[] = [], nrm: number[] = [], uv: number[] = [], idx: number[] = [], col: number[] = [], a = hex(color), b = hex(stripe), n = LOW ? 8 : 16, w = 4;
  for (let i = 0; i <= n; i++) for (let j = 0; j <= w; j++) {
    const t = (i / n) * 2 - 1, u = j / w - 0.5, d = Math.abs(t), fold = Math.sin(j * 2.1 + x * 9) * 0.016 * d, side = Math.sign(t) || 1, c = d > 0.72 && d < 0.79 || d > 0.85 && d < 0.92 ? b : a, dark = 1 - 0.22 * d;
    pos.push(x + u * wide * (1 - 0.06 * d), y + 0.045 - long * (t > 0 ? 1 : 0.8) * Math.max(0, d - 0.06), side * (0.045 * Math.min(1, d * 9) + 0.025 * d) + fold); nrm.push(u * 0.3, d < 0.08 ? 1 : 0.15, d < 0.08 ? 0 : side); uv.push(u * wide, t * long); col.push(c[0] * dark, c[1] * dark, c[2] * dark);
    if (i && j) { const e = i * (w + 1) + j, q = w + 1; idx.push(e - q - 1, e - 1, e - q, e - q, e - 1, e); }
  }
  k.tris(pos, nrm, uv, idx, { color, kind: 'cloth' }, col);
}

/** Half a hollowed log, open on top, running outward. */
function trough(k: Kit, from: number, to: number, y: number, r: number, tilt: number): void {
  const n = LOW ? 4 : 8, thick = 0.055, seed = k.r(0, 50), ragged = (j: number) => 0.035 * Math.sin(j * 1.9 + seed);
  const skin = (rad: number, inside: boolean, look: Look) => {
    const pos: number[] = [], nrm: number[] = [], uv: number[] = [], idx: number[] = [];
    for (let i = 0; i <= 2; i++) for (let j = 0; j <= n; j++) {
      const a = Math.PI + (j / n) * Math.PI, u = i / 2, c = Math.cos(a), s = Math.sin(a), g = rad * (1 + 0.10 * (noise3(c + seed, s, u * 3) - 0.5)), z = from + (to - from) * u + (i === 2 ? ragged(j) : 0);
      pos.push(c * g, y + r * 0.62 - tilt * 0.18 * u * (to - from) + s * g, z); nrm.push(inside ? -c : c, inside ? -s : s, 0); uv.push(u * (to - from) + seed, (j / n) * Math.PI * rad);
      if (i && j) { const e = i * (n + 1) + j; if (inside) idx.push(e - n - 2, e - 1, e - n - 1, e - n - 1, e - 1, e); else idx.push(e - n - 2, e - n - 1, e - 1, e - n - 1, e, e - 1); }
    }
    k.tris(pos, nrm, uv, idx, look);
  };
  skin(r - thick, true, { color: '#8f6a45', kind: 'wood', vary: 0.1 });
  skin(r, false, bark('#6a4a35', 0.45));
  // The bitten lip where the water leaves.
  const pos: number[] = [], nrm: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let j = 0; j <= n; j++) for (const g of [r - thick * 1.15, r * 1.02]) { const a = Math.PI + (j / n) * Math.PI, c = Math.cos(a), s = Math.sin(a); pos.push(c * g, y + r * 0.62 - tilt * 0.18 * (to - from) + s * g, to + ragged(j) + 0.004); nrm.push(c * 0.3, 0.45, 0.85); uv.push(g * 1.4, (j / n) * Math.PI * r); if (j && g > r) { const e = j * 2 + 1; idx.push(e - 3, e - 2, e - 1, e - 2, e, e - 1); } }
  k.tris(pos, nrm, uv, idx, bitten);
}

// ---- Logs and stumps: sixteen pieces that move, one mesh ------------------------------------------------------------

const PIECES = SLOTS + 2, SIDES = LOW ? 8 : RICH ? 18 : 15, ROWS = LOW ? 14 : RICH ? 31 : 24;
const LOG_VERTS = (ROWS + 1) * (SIDES + 1), LOG_TRIS = ROWS * SIDES * 2;
const pieceOf = (s: Stump) => (s === 'A' ? SLOTS : SLOTS + 1);

interface Skin { P: number[]; N: number[]; C: number[]; S: number[]; T: number[]; I: number[] }

/** A chewed log standing on its end. Its outline is exactly the shape somebody bit. */
function turnLog(log: LogShape, slot: number, mark: V3 | null): Skin {
  const out: Skin = { P: [], N: [], C: [], S: [], T: [], I: [] }, { x, z } = slotAt(slot), q = rng(slot * 977 + 5), yaw = q() * TAU, seed = q() * 50, leanX = (q() - 0.5) * 0.06, leanZ = (q() - 0.5) * 0.06;
  const skin = hex(BARKS[log.wood]!), inner = mixHex(INNER[log.wood]!, '#dd9a50', 0.45), cutAt = (t: number) => { const f = clamp(t) * (RINGS - 1), i = Math.min(RINGS - 2, Math.floor(f)); return (log.cut[i]! + (log.cut[i + 1]! - log.cut[i]!) * (f - i)) / 100; };
  const END = 3, profile: [h: number, r: number, bit: number, slope: number][] = [];
  for (let i = 0; i <= ROWS; i++) {
    const lo = i < END, hi = i > ROWS - END, e = lo ? i / END : hi ? (ROWS - i) / END : 1, t = lo || hi ? (lo ? 0 : 1) : (i - END) / (ROWS - 2 * END), cap = 0.075;
    // Ends are bitten to a blunt dome beyond the ring that sets the pitch.
    const w = lo || hi ? [0.015, 0.52, 0.83][Math.round(e * END)]! : 1, far = lo || hi ? cap * [1, 0.86, 0.45][Math.round(e * END)]! : 0;
    profile.push([(lo ? -far : hi ? LOG_LONG + far : t * LOG_LONG), cutAt(t) * w * LOG_WIDE, lo || hi ? 1 : clamp((1 - cutAt(t)) * 9 - 0.25), 0]);
  }
  profile.forEach((p, i) => { const a = profile[Math.max(0, i - 1)]!, b = profile[Math.min(ROWS, i + 1)]!; p[3] = Math.atan2(b[1] - a[1], Math.max(0.004, b[0] - a[0])); });
  profile.forEach(([h, r, bit, slope], i) => {
    for (let j = 0; j <= SIDES; j++) {
      const a = (j / SIDES) * TAU, c = Math.cos(a + yaw), s = Math.sin(a + yaw), knob = (noise3(c * 1.5 + seed, s * 1.5, h * 2.4) - 0.5) * (bit > 0.5 ? 0.016 : 0.034), g = Math.max(0.002, r + knob * Math.min(1, r / 0.1)), cn = Math.cos(slope);
      const gnaw = clamp(bit * 1.5 - noise3(c * 2.6 + seed, s * 2.6, h * 7) * 0.62 + (bit > 0.9 ? 0.6 : 0)), dark = 0.62 + 0.38 * smoothstep(0, 0.45, h);
      out.P.push(x + c * g + leanX * h, LOG_FOOT + h, z + s * g + leanZ * h); out.N.push(c * cn, -Math.sin(slope), s * cn);
      const ring = mark && h > 1.03 && h < 1.115 && bit < 0.5 ? 0.85 : 0, scar = log.wood === 1 && noise3(c * 1.2 + seed, s * 1.2, h * 22) > 0.72 ? 0.35 : 1;
      out.C.push(...skin.map((v, n) => { const b = (v * scar) * (1 - gnaw) + inner[n]! * gnaw * 0.92; return (b + ((mark?.[n] ?? 0) * 0.55 - b) * ring) * dark; }));
      out.S.push(Kind.bark, 0.12, 0, gnaw); out.T.push(h + seed, a * Math.max(0.09, r));
      if (i && j) { const e = i * (SIDES + 1) + j, w = SIDES + 1; out.I.push(e - w - 1, e - 1, e - w, e - w, e - 1, e); }
    }
  });
  return out;
}

function buildStump(which: Stump): BufferGeometry {
  const k = new Kit(which === 'A' ? 31 : 47), [x, z] = stumpAt(which), n = LOW ? 13 : 26, seed = which === 'A' ? 3 : 11;
  const girth = (a: number, h: number) => 1 + 0.10 * (noise3(Math.cos(a) * 1.3 + seed, Math.sin(a) * 1.3, h) - 0.5) + 0.018 * Math.sin(a * 5 + seed);
  const turn = (rows: [r: number, y: number, tone: V3][], look: Look, flat = false, cx = x, cz = z) => {
    const pos: number[] = [], nrm: number[] = [], uv: number[] = [], idx: number[] = [], col: number[] = [];
    rows.forEach(([r, y, tone], i) => {
      const a0 = rows[Math.max(0, i - 1)]!, b0 = rows[Math.min(rows.length - 1, i + 1)]!, l = Math.hypot(b0[0] - a0[0], b0[1] - a0[1]) || 1, nr = -(b0[1] - a0[1]) / l, ny = (b0[0] - a0[0]) / l;
      for (let j = 0; j <= n; j++) {
        const a = (j / n) * TAU, c = Math.cos(a), s = Math.sin(a), g = r * girth(a, y * 2), dome = flat ? 0 : (noise3(c * 2 + seed, y * 5, s * 2) - 0.5) * 0.02;
        pos.push(cx + c * g, y + dome, cz + s * g); nrm.push(c * nr, ny, s * nr); uv.push(flat ? a * 0.35 + seed : y + seed, flat ? r * 1.4 : a * Math.max(r, 0.2)); col.push(...tone);
        if (i && j) { const e = i * (n + 1) + j, w = n + 1; idx.push(e - w - 1, e - w, e - 1, e - w, e, e - 1); }
      }
    });
    k.tris(pos, nrm, uv, idx, look, col);
  };
  const mid = hex('#d9a263'), light = hex('#f3cd8d'), deep = hex('#a9682f'), heart = hex('#8f5227');
  // Growth rings: thirteen summers, unevenly spaced, with a brighter bitten edge.
  const widths = LOW ? [0, 0.11, 0.235, 0.335, 0.46] : [0, 0.06, 0.13, 0.17, 0.235, 0.27, 0.335, 0.365, 0.43, 0.46, 0.515];
  turn(widths.flatMap((r, i): [number, number, V3][] => (i ? [[r - 0.012, STUMP_TOP, i < 3 ? mixHex('#d9a263', '#8f5227', 0.5) : mid], [r, STUMP_TOP - 0.004, i < 2 ? heart : deep], [r + 0.011, STUMP_TOP, light]] : [[0.001, STUMP_TOP, heart]])).concat([[0.545, STUMP_TOP + 0.004, light]]), { color: FRESH, kind: 'wood' }, true);
  turn([[0.545, STUMP_TOP + 0.004, hex('#ffe0a0')], [0.585, 0.925, hex(PALE)], [STUMP_WIDE, 0.87, hex(FRESH)], [0.575, 0.79, hex(FRESH)], [0.535, 0.70, hex('#d08d4a')], [0.55, 0.60, hex(GROOVE)]], bitten);
  turn([[0.55, 0.60, hex('#5b3f2d')], [0.63, 0.53, hex('#6f4d37')], [0.645, 0.34, hex('#54402f')], [0.60, 0.14, hex('#3f362c')], [0.42, 0.04, hex('#2f2c26')], [0.02, 0.02, hex('#2f2c26')]], { color: '#5b3f2d', kind: 'bark', moss: 0.35 });
  // A split that somebody pinned with a wedge, and was proud of.
  k.at(x, STUMP_TOP + 0.007, z, which === 'A' ? 0.7 : 2.4, () => {
    // Fans from the first point, clockwise seen from above.
    const flat = (points: [number, number][], y: number, color: string) => k.tris(points.flatMap(([u, v]) => [u, y, v]), points.flatMap(() => [0, 1, 0]), points.flat(), points.slice(2).flatMap((_, i) => [0, i + 1, i + 2]), { color, kind: 'wood', vary: 0.04 });
    flat([[0.56, -0.022], [0.40, -0.012], [0.27, -0.020], [0.10, 0], [0.27, -0.004], [0.40, 0.010], [0.56, 0.026]], 0, '#3a2214');
    flat([[0.355, 0], [0.31, 0.085], [0.40, 0.085]], 0.004, '#8a4a30');
    flat([[0.355, 0], [0.40, -0.085], [0.31, -0.085]], 0.004, '#8a4a30');
  });
  if (which === 'A') {
    // The low step you climb out by, lashed on with rope.
    const p: V3 = [0.64, 0, 6.24];
    pole(k, [p[0], 0.05, p[2]], [p[0] + 0.02, 0.74, p[2]], 0.27, bark('#6f4d37', 0.4), [0, 0], LOW ? 10 : 16);
    turn([[0.001, 0.80, heart], [0.05, 0.80, mid], [0.055, 0.797, deep], [0.11, 0.80, mid], [0.115, 0.797, deep], [0.165, 0.80, mid], [0.17, 0.797, deep], [0.222, 0.802, light], [0.255, 0.79, hex('#ffe0a0')], [0.278, 0.73, hex(FRESH)]], { color: FRESH, kind: 'wood' }, true, p[0], p[2]);
  } else for (const y of [0.745, 0.785]) k.tube(Array.from({ length: 21 }, (_, i) => { const a = (i / 20) * TAU, g = 0.585 * girth(a, y * 2); return [x + Math.cos(a) * g, y + 0.006 * Math.sin(a * 3), z + Math.sin(a) * g] as V3; }), 0.021, { color: '#c8a86b', kind: 'cloth' }, 5, false);
  return k.build();
}

class Pieces {
  readonly mesh: Mesh;
  readonly move = { uMove: { value: Array.from({ length: PIECES }, () => new Vector4()) }, uPivot: { value: Array.from({ length: PIECES }, () => new Vector3()) }, uShine: { value: Array.from({ length: PIECES }, () => new Vector3()) } };
  private readonly geo = new BufferGeometry();
  constructor() {
    const stumps = [buildStump('A'), buildStump('B')], own = SLOTS * LOG_VERTS, count = own + stumps[0]!.getAttribute('position').count + stumps[1]!.getAttribute('position').count;
    const piece = new Float32Array(count), idx: number[] = [];
    for (const [name, size] of [['position', 3], ['normal', 3], ['color', 3], ['aSurf', 4], ['uv', 2]] as const) {
      const all = new Float32Array(count * size);
      let o = own * size;
      for (const g of stumps) { all.set(g.getAttribute(name).array as Float32Array, o); o += g.getAttribute(name).array.length; }
      const a = new BufferAttribute(all, size); a.setUsage(DynamicDrawUsage); this.geo.setAttribute(name, a);
    }
    for (let s = 0; s < SLOTS; s++) { piece.fill(s, s * LOG_VERTS, (s + 1) * LOG_VERTS); for (let i = 0; i < LOG_TRIS * 3; i++) idx.push(0); this.move.uPivot.value[s]!.set(slotAt(s).x, LOG_FOOT, slotAt(s).z); }
    let base = own;
    stumps.forEach((g, i) => { const n = g.getAttribute('position').count; piece.fill(SLOTS + i, base, base + n); for (let t = 0; t < g.index!.count; t++) idx.push(base + g.index!.getX(t)); base += n; });
    for (const s of ['A', 'B'] as const) { const [x, z] = stumpAt(s); this.move.uPivot.value[pieceOf(s)]!.set(x, 0.35, z); }
    this.geo.setAttribute('aPiece', new BufferAttribute(piece, 1));
    this.geo.setIndex(new BufferAttribute(count > 65535 ? new Uint32Array(idx) : new Uint16Array(idx), 1));
    this.mesh = new Mesh(this.geo, chewPaint(this.move));
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    this.mesh.name = 'pond logs and stumps';
  }

  log(slot: number, log: LogShape | null, mark: V3 | null): void {
    const index = this.geo.index!, first = slot * LOG_TRIS * 3, base = slot * LOG_VERTS;
    if (!log) { for (let i = 0; i < LOG_TRIS * 3; i++) index.setX(first + i, 0); index.needsUpdate = true; return; }
    const g = turnLog(log, slot, mark);
    for (const [name, data, size] of [['position', g.P, 3], ['normal', g.N, 3], ['color', g.C, 3], ['aSurf', g.S, 4], ['uv', g.T, 2]] as const) { const a = this.geo.getAttribute(name) as BufferAttribute; (a.array as Float32Array).set(data, base * size); a.needsUpdate = true; }
    g.I.forEach((v, i) => index.setX(first + i, base + v));
    index.needsUpdate = true;
  }
}

// ---- Holes in the rim ------------------------------------------------------------------------------------------------

/** Everything a hole does: a jet over the board, a dribble down the trough, a puddle, and the pale shape of the log that is missing. */
class Holes {
  readonly mesh: Mesh;
  readonly flow = Array.from({ length: SLOTS }, (_, i) => { const e = rimAt(SOCKETS[i]!), x = e.x + e.nx * 2, z = e.z + e.nz * 2; return new Vector4(0, 1, groundHeight(x, z) + 0.03, i * 1.7); });
  readonly ask = Array.from({ length: SLOTS }, () => new Vector4());
  private readonly parts: number[][] = [];
  private shown = -1;
  constructor() {
    const info: number[] = [], pos: number[] = [], idx: number[] = [];
    // kind 0 jet, 1 dribble, 2 puddle, 3 missing log
    const shell = (slot: number, kind: number, rows: number, sides: number) => { const base = pos.length / 3; for (let i = 0; i <= rows; i++) for (let j = 0; j <= sides; j++) { pos.push(0, 0, 0); info.push(slot, kind, i / rows, (j / sides) * TAU); if (i && j) { const e = base + i * (sides + 1) + j, w = sides + 1; idx.push(e - w - 1, e - 1, e - w, e - w, e - 1, e); } } };
    for (let s = 0; s < SLOTS; s++) { const from = idx.length; shell(s, 2, LOW ? 3 : 5, LOW ? 12 : 20); shell(s, 1, LOW ? 6 : 10, 5); shell(s, 0, LOW ? 9 : 16, LOW ? 6 : 9); shell(s, 3, 12, LOW ? 9 : 16); this.parts.push(idx.slice(from)); }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute('aInfo', new BufferAttribute(new Float32Array(info), 4));
    g.setIndex(idx);
    const spots = SOCKETS.map((s) => { const e = rimAt(s); return new Vector4(e.x, e.z, e.nx, e.nz); });
    this.mesh = new Mesh(g, new ShaderMaterial({
      transparent: true, depthWrite: false, side: DoubleSide, defines: { LAMPS: quality.lamps },
      uniforms: { ...U, uRipple: { value: rippleTexture() }, uSpot: { value: spots }, uFlow: { value: this.flow }, uAsk: { value: this.ask } },
      vertexShader: `attribute vec4 aInfo; uniform vec4 uSpot[${SLOTS}], uFlow[${SLOTS}], uAsk[${SLOTS}]; uniform float uTime; varying vec3 vW, vN; varying vec4 vI, vAsk; varying float vOpen;
        void main() {
          int i = int(aInfo.x + 0.5); float kind = aInfo.y, t = aInfo.z, a = aInfo.w; vec4 s = uSpot[i], f = uFlow[i]; vec2 n = s.zw, side = vec2(n.y, -n.x);
          vI = vec4(kind, t, a, f.w); vAsk = uAsk[i]; vOpen = f.x; vec3 p, nr = vec3(0.0, 1.0, 0.0);
          float vy = 4.55 * sqrt(f.y), vo = 2.15 * f.y, T = (vy + sqrt(vy * vy + 24.0 * (0.6 - f.z))) / 12.0;
          if (kind < 1.5) {
            float o, y, go, up, w, h;
            if (kind < 0.5) { float q = t * T; o = 0.16 + vo * q; y = 0.58 + vy * q - 6.0 * q * q; go = vo; up = vy - 12.0 * q; w = mix(0.115, 0.20, t); h = mix(0.075, 0.15, t); }
            else if (t < 0.5) { o = mix(0.10, 1.31, t * 2.0); y = 0.385 - 0.06 * t; go = 1.0; up = -0.05; w = 0.135; h = 0.03; }
            else { float q = (t - 0.5) * 2.0 * sqrt((0.35 - f.z) / 6.0); o = 1.31 + 0.75 * q; y = 0.352 - 6.0 * q * q; go = 0.75; up = -12.0 * q; w = mix(0.13, 0.08, t * 2.0 - 1.0); h = mix(0.03, 0.06, t * 2.0 - 1.0); }
            float l = length(vec2(go, up)); vec2 k = vec2(-up, go) / l; w *= f.x; h *= f.x * (1.0 + 0.22 * sin(t * 21.0 - uTime * 17.0 + f.w));
            float sway = kind < 0.5 ? sin(t * 7.0 - uTime * 6.0 + f.w * 3.0) * 0.055 * t : 0.0;
            vec2 q2 = n * (o + k.x * sin(a) * h) + side * (cos(a) * w + sway); p = vec3(s.x + q2.x, y + k.y * sin(a) * h, s.y + q2.y);
            nr = normalize(vec3(n.x * k.x * sin(a) + side.x * cos(a), k.y * sin(a), n.y * k.x * sin(a) + side.y * cos(a)));
          } else if (kind < 2.5) {
            float land = 0.16 + vo * T; vec2 q2 = n * (land + cos(a) * t * 0.95) + side * sin(a) * t * 0.80; p = vec3(s.x + q2.x, f.z + 0.015, s.y + q2.y);
          } else {
            float k = t * 12.0, y = k < 0.5 ? 0.0 : k < 1.5 ? 0.01 : k > 11.5 ? 1.0 : k > 10.5 ? 0.99 : 0.07 + 0.86 * (k - 2.0) / 8.0, waist = (y - 0.56) / 0.17;
            float r = ${LOG_WIDE} * (k < 0.5 || k > 11.5 ? 0.02 : k < 1.5 || k > 10.5 ? 0.76 : 1.0 - 0.42 * exp(-waist * waist));
            vec2 d = vec2(cos(a), sin(a)); p = vec3(s.x + d.x * r, ${LOG_FOOT.toFixed(2)} + y * ${(LOG_LONG + 0.06).toFixed(2)}, s.y + d.y * r); nr = normalize(vec3(d.x, (t - 0.5) * 0.6, d.y));
          }
          if ((kind < 2.5 && f.x < 0.01) || (kind > 2.5 && vAsk.w < 0.01)) p = vec3(0.0, -90.0, 0.0);
          vW = p; vN = nr; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: `varying vec3 vW, vN; varying vec4 vI, vAsk; varying float vOpen; uniform sampler2D uRipple; ${GLSL_WORLD} ${GLSL_SPLASH}
        void main() {
          float t = vI.y, a = vI.z;
          if (vI.x < 1.5) {
            if (dot(vN, cameraPosition - vW) < 0.0) discard;
            float run = vI.x < 0.5 ? t * 1.35 - uTime * 1.55 : t * 0.9 - uTime * 0.8, m = textureLod(uDetail, vec2(a * 0.07 + vI.w, run * 0.40), 3.0).r;
            float n = (sin(a * 4.0 + sin(run * 2.3 + vI.w) * 1.4 + vI.w) * 0.5 + 0.5) * 0.55 + (sin(a * 9.0 - sin(run * 3.9) * 1.2) * 0.5 + 0.5) * 0.25 + m * 0.35;
            float hole = n * 0.6 + m * 0.4, ragged = vI.x < 0.5 ? smoothstep(0.42, 1.0, t) * 0.47 : smoothstep(0.7, 1.0, t) * 0.3; if (hole < ragged - 0.02) discard;
            float torn = smoothstep(0.52, 0.86, n) * 0.85 + smoothstep(0.12, 0.0, hole - ragged) + smoothstep(0.55, 1.0, t) * 0.45 + smoothstep(0.12, 0.0, t) * 0.7;
            gl_FragColor = thrownWater(vW, normalize(vN), clamp(torn, 0.0, 1.0), vAsk.rgb * vAsk.w * 0.22, cameraPosition); return;
          }
          if (vI.x < 2.5) {
            float lace = texture2D(uRipple, vW.xz * 0.45).a, rag = t + (lace - 0.4) * 0.45, wave = sin(t * 23.0 - uTime * 11.0 + lace * 3.0);
            vec3 v = normalize(cameraPosition - vW), day = uSunCol * 0.22 + uSkyMid * 0.44, sky = skyColor(reflect(-v, normalize(vec3(cos(a) * wave * 0.08, 1.0, sin(a) * wave * 0.08))));
            float foam = smoothstep(0.42, 0.10, rag) + smoothstep(0.55, 1.0, wave) * smoothstep(0.95, 0.2, t) * 0.55;
            vec3 c = mix(vec3(0.05, 0.10, 0.09) * day + sky * (0.16 + 0.5 * pow(1.0 - v.y, 3.0)), vec3(0.92, 0.98, 1.0) * day * 1.1, clamp(foam, 0.0, 1.0)); c += c * lampLight(vW, vec3(0.0, 1.0, 0.0)) + vAsk.rgb * vAsk.w * 0.05;
            gl_FragColor = vec4(air(c, vW, cameraPosition), smoothstep(1.0, 0.72, rag) * mix(0.62, 0.92, clamp(foam, 0.0, 1.0)) * vOpen); return;
          }
          // The missing log, drawn in light: brightest at its edge, with rings climbing it.
          vec3 v = normalize(cameraPosition - vW); float rim = pow(1.0 - abs(dot(normalize(vN), v)), 2.6), h = (vW.y - ${LOG_FOOT.toFixed(2)}) / ${LOG_LONG.toFixed(2)}, climb = smoothstep(0.80, 1.0, sin((h * 4.0 - uTime * 0.30) * 6.2831)), beat = 0.70 + 0.30 * sin(uTime * 2.6);
          rim = max(rim, smoothstep(0.05, 0.0, min(h, 1.05 - h)) * 0.8);
          gl_FragColor = vec4(vAsk.rgb * (0.7 + 1.6 * rim + 0.9 * climb), clamp((0.045 + 1.0 * rim + 0.42 * climb) * beat * (0.45 + 0.55 * vAsk.w), 0.0, 1.0) * min(1.0, vAsk.w * 1.6));
        }`,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 6;
    this.mesh.name = 'pond holes';
  }
  /** Draw only the holes that have something to show. */
  show(): void {
    let bits = 0;
    this.flow.forEach((f, i) => { if (f.x > 0.01 || this.ask[i]!.w > 0.01) bits |= 1 << i; });
    if (bits === this.shown) return;
    this.shown = bits;
    const index = this.mesh.geometry.index!;
    let n = 0;
    this.parts.forEach((p, i) => { if (bits & (1 << i)) for (const v of p) index.setX(n++, v); });
    index.needsUpdate = true;
    this.mesh.geometry.setDrawRange(0, n);
    this.mesh.visible = n > 0;
  }
}

/** Two sticks crossed and tied: kindly, not here. */
function crossedTwigs(): InstancedMesh {
  const k = new Kit(77);
  pole(k, [-0.36, 0.52, 0.24], [0.33, 1.30, 0.27], 0.036, bark('#6a4a35', 0.1), [1, 1], 6);
  pole(k, [0.35, 0.50, 0.29], [-0.31, 1.33, 0.25], 0.032, bark('#8a6a4b', 0.1), [1, 1], 6);
  k.tube([[-0.05, 0.87, 0.32], [0.05, 0.93, 0.33], [0.05, 0.99, 0.27], [-0.05, 0.94, 0.22], [-0.05, 0.87, 0.32], [0.06, 0.86, 0.31], [-0.04, 0.99, 0.31]], 0.020, { color: INDIGO, kind: 'cloth' }, 6);
  k.board(0.05, 0.80, 0.335, 0.055, 0.17, 0.012, { color: INDIGO, kind: 'cloth' }); k.board(-0.02, 0.79, 0.34, 0.05, 0.13, 0.012, { color: '#4a5a98', kind: 'cloth' });
  for (const [x, y, s] of [[-0.31, 1.33, -1], [0.33, 1.30, 1], [-0.22, 1.22, -1]] as const) k.at(x, y, 0.26, 0, () => leaf(k, 0.15, 0.052, '#7d9a3c'), 0.5, s * 0.9);
  const mesh = new InstancedMesh(k.build(), chewPaint(), SLOTS);
  mesh.count = 0; mesh.castShadow = true; mesh.frustumCulled = false; mesh.name = 'pond crossed twigs';
  return mesh;
}

// ---- Growing and floating things --------------------------------------------------------------------------------------

/** One leaf or blade, rooted at the local origin, growing up y and folding along its middle. */
function leaf(k: Kit, long: number, wide: number, color: string, curl = 0.35, look: Partial<Look> = {}): void {
  const n = LOW ? 3 : 4, pos: number[] = [], nrm: number[] = [], uv: number[] = [], idx: number[] = [], col: number[] = [], base = hex(color), tint = 0.86 + k.r(0, 0.28);
  for (let i = 0; i <= n; i++) {
    const t = i / n, w = wide * Math.sin(Math.PI * Math.pow(clamp(t * 0.94 + 0.06), 0.72)) * (i === n ? 0 : 1), y = long * (t - curl * 0.3 * t * t), z = long * curl * t * t;
    for (const s of [-1, 0, 1]) { pos.push(s * w, y, z + (s ? w * 0.28 : 0)); nrm.push(s * 0.35, 0.45, 0.82); uv.push(t, s); const c = tint * (0.55 + 0.6 * t) * (s ? 1 : 0.82); col.push(base[0] * c, base[1] * c, base[2] * c); }
    if (i) { const o = (i - 1) * 3; idx.push(o, o + 1, o + 3, o + 1, o + 4, o + 3, o + 1, o + 2, o + 4, o + 2, o + 5, o + 4); }
  }
  k.tris(pos, nrm, uv, idx, { color, kind: 'leaf', ...look }, col);
}

/** Four corners are plenty for a petal. */
const petal = (k: Kit, long: number, wide: number, color: string) => k.tris([0, 0, 0, wide, long * 0.6, 0.004, 0, long, 0.012, -wide, long * 0.6, 0.004], [0, 0.4, 0.9, 0.3, 0.4, 0.9, 0, 0.4, 0.9, -0.3, 0.4, 0.9], [0, 0, 1, 1, 0, 2, -1, 1], [0, 1, 2, 0, 2, 3], { color, kind: 'cloth', vary: 0.06 });

/** A blade of grass: a leaf with no fold, at a third of the cost. */
function blade(k: Kit, long: number, wide: number, color: string, curl: number): void {
  const n = LOW ? 2 : 3, pos: number[] = [], nrm: number[] = [], uv: number[] = [], idx: number[] = [], col: number[] = [], base = hex(color), tint = 0.86 + k.r(0, 0.28);
  for (let i = 0; i <= n; i++) {
    const t = i / n, w = wide * (1 - t * t * 0.96);
    for (const s of [-1, 1]) { pos.push(s * w, long * (t - curl * 0.3 * t * t), long * curl * t * t); nrm.push(s * 0.4, 0.5, 0.77); uv.push(t, s); const c = tint * (0.50 + 0.68 * t); col.push(base[0] * c, base[1] * c, base[2] * c); }
    if (i) { const o = i * 2; idx.push(o - 2, o - 1, o, o - 1, o + 1, o); }
  }
  k.tris(pos, nrm, uv, idx, { color, kind: 'leaf' }, col);
}

function buildPlants(): Mesh {
  const k = new Kit(4021), some = LOW ? 0.36 : 0.8;
  const spot = (s: number, out: number): V3 => { const p = by(s, out, 0); return [p[0], groundHeight(p[0], p[2]) - 0.02, p[2]]; };
  const tuft = (p: V3, n: number, tall: number, colors: string[]) => { for (let i = 0; i < n; i++) k.at(p[0] + k.r(-0.12, 0.12), p[1], p[2] + k.r(-0.12, 0.12), k.r(0, TAU), () => blade(k, tall * k.r(0.6, 1.15), 0.016 + tall * 0.018, colors[Math.floor(k.r(0, colors.length))]!, k.r(0.35, 1.0))); };
  const GRASS = ['#6f9a37', '#8db043', '#55802f', '#a9bf4f'], clear = (s: number) => !onStairs(s, 0.15) && Math.abs(apart(s, SPILL)) > 0.7;
  for (let s = 0; s < ROUND; s += k.r(0.30, 0.62) / some) if (clear(s)) tuft(spot(s, k.r(1.55, 1.95)), Math.round(k.r(4, 8) * (LOW ? 0.6 : 1)), k.r(0.24, 0.46), GRASS);
  // On top, only along the two edges, so nobody wades through flowers to sit down.
  for (let s = 0; s < ROUND; s += k.r(0.55, 1.2) / some) if (freeOf(s, 0.55) && !onStairs(s)) { const p = by(s, k.r() < 0.6 ? k.r(0.94, 1.08) : k.r(0.22, 0.30), 0.98); tuft(p, Math.round(k.r(3, 6)), k.r(0.12, 0.24), GRASS); }
  const daisy = (p: V3, h: number, petals: string) => k.at(p[0], p[1], p[2], k.r(0, TAU), () => {
    blade(k, h, 0.010, '#5f8a33', 0.25);
    k.at(0, h * 0.93, h * 0.22, 0, () => { const n = LOW ? 5 : 6; for (let i = 0; i < n; i++) k.at(0, 0, 0, (i / n) * TAU, () => petal(k, 0.075, 0.026, petals), 1.15); k.rock(0, 0.012, 0, 0.022, 0.014, 0.022, { color: '#f0b030', kind: 'plain' }, 2); }, 0.3);
  });
  for (const [at, n, tone] of [[along(2.6, 6.6) + 0.3, 7, CREAM], [along(-3.2, 5.0), 6, CREAM], [along(-3.85, -1.2), 6, '#d8b6d8'], [along(3.75, -2.6), 5, CREAM], [along(-2.2, -7.0), 5, '#d8b6d8'], [along(1.6, -7.9), 5, CREAM]] as const) for (let i = 0; i < n * some; i++) { const s = at + k.r(-0.7, 0.7); if (clear(s)) daisy(spot(s, k.r(1.6, 2.15)), k.r(0.24, 0.42), tone); }
  // Broad ferny clumps in the corners where the wall meets the ground.
  for (const at of [along(2.9, 5.4), along(-2.6, 6.4), along(-3.7, 3.2), along(-3.8, -2.9), along(3.4, -4.3), along(-1.2, -8), along(2.4, -6.7)]) { const p = spot(at, 1.72), n = LOW ? 5 : 9; for (let i = 0; i < n; i++) k.at(p[0], p[1], p[2], (i / n) * TAU + k.r(-0.25, 0.25), () => leaf(k, k.r(0.42, 0.66), k.r(0.07, 0.11), ['#3f7a3a', '#4f8f3c', '#2f6a42'][i % 3]!, k.r(0.5, 0.9)), k.r(0.35, 0.8)); }
  // Bulrushes stand in the shallows either side of the far stump, a frame for whoever is about to fly.
  for (const [cx, cz, n] of [[-2.05, -5.95, 11], [2.35, -5.05, 8]] as const) for (let i = 0; i < n * (LOW ? 0.6 : 1); i++) {
    const x = cx + k.r(-0.3, 0.3), z = cz + k.r(-0.45, 0.45), h = k.r(0.85, 1.55);
    k.at(x, 0.1, z, k.r(0, TAU), () => { blade(k, h + 0.6, 0.026, ['#5f8a3c', '#7a9a45', '#4a7a3f'][i % 3]!, k.r(0.08, 0.30)); if (i % 2 === 0) { k.tube([[0.03, 0, 0], [0.05, h * 0.6, 0.02], [0.04, h + 0.45, 0.05]], 0.010, { color: '#7a8a45' }, 4, false); k.tube([[0.042, h + 0.40, 0.045], [0.04, h + 0.48, 0.05], [0.04, h + 0.64, 0.052], [0.04, h + 0.68, 0.052]], (t) => 0.034 * Math.sin(0.4 + t * 2.3), { color: '#7a4a2c', kind: 'cloth' }, 6); } });
  }
  const mesh = new Mesh(k.build(), makePaint({ sway: 0.05, doubleSided: true, gobo: 0.4 }));
  mesh.castShadow = RICH; mesh.receiveShadow = true; mesh.name = 'pond plants';
  return mesh;
}

/** Lily pads and fallen leaves. They ride every crest, so you can read a wave from across the square. */
function buildFloaters(): Mesh {
  const k = new Kit(90), seats: number[] = [];
  const seat = (x: number, z: number, fn: () => void) => { const from = k.size; k.at(x, POND.water + 0.012, z, k.r(0, TAU), fn); for (let i = from; i < k.size; i++) seats.push(x, z); };
  const pad = (r: number) => {
    const n = LOW ? 9 : 16, pos: number[] = [0, 0, 0], nrm: number[] = [0, 1, 0], uv: number[] = [0, 0], idx: number[] = [], base = hex(k.r() < 0.6 ? '#4f8a3a' : '#6d9a3f'), col = [base[0] * 1.35, base[1] * 1.3, base[2] * 1.1];
    for (const [f, up, shade] of [[0.6, 0.004, 1.0], [0.93, 0.010, 0.86], [1, 0.034, 1.35]] as const) for (let j = 0; j <= n; j++) { const a = 0.28 + (j / n) * (TAU - 0.56), g = r * f * (0.96 + 0.05 * Math.sin(a * 7)), v = shade * (j % 2 ? 0.92 : 1.05); pos.push(Math.cos(a) * g, up, Math.sin(a) * g); nrm.push(Math.cos(a) * f * -0.22, 0.97, Math.sin(a) * f * -0.22); uv.push(Math.cos(a), Math.sin(a)); col.push(base[0] * v, base[1] * v, base[2] * v); }
    for (let j = 0; j < n; j++) { idx.push(0, j + 2, j + 1); for (let q = 0; q < 2; q++) { const o = 1 + q * (n + 1) + j, w = n + 1; idx.push(o, o + 1, o + w, o + 1, o + w + 1, o + w); } }
    k.tris(pos, nrm, uv, idx, { color: '#4f8a3a', kind: 'leaf' }, col);
  };
  const lily = (tone: string) => { for (const [n, tilt, long] of [[8, 1.12, 0.155], [7, 0.72, 0.13], [5, 0.34, 0.10]] as const) for (let i = 0; i < n; i++) k.at(0, 0.03, 0, (i / n) * TAU + tilt, () => petal(k, long, 0.034, tone), tilt); k.rock(0, 0.065, 0, 0.026, 0.024, 0.026, { color: '#ffb347', kind: 'glow', glow: 1.6, phase: 0.5 }, 3); };
  const pads: [number, number, number, string?][] = [[-2.62, -3.15, 0.40, CREAM], [-2.05, -3.62, 0.27], [-2.95, -2.35, 0.23], [2.75, -2.35, 0.36], [2.30, -2.95, 0.24, '#f0b9b0'], [2.62, 1.05, 0.34], [3.02, 0.42, 0.21], [-2.75, 3.35, 0.38, '#f0b9b0'], [-2.18, 3.80, 0.24], [-3.1, 0.75, 0.26], [1.95, 5.35, 0.24]];
  for (const [x, z, r, flower] of pads) { seat(x, z, () => pad(r)); if (flower) seat(x + r * 0.55, z + r * 0.55, () => lily(flower)); }
  const rand = rng(33);
  for (let i = 0; i < (LOW ? 12 : 34); i++) {
    const a = rand() * TAU, d = Math.pow(rand(), 0.45) * 0.92, x = Math.cos(a) * d * POND.b, z = Math.sin(a) * d * POND.a;
    if (Math.abs(Math.abs(z) - POND.f) < 1.1 && Math.abs(x) < 1.1) continue;
    seat(x, z, () => k.at(0, 0.006, 0, 0, () => leaf(k, 0.13 + rand() * 0.10, 0.038 + rand() * 0.02, ['#e0912f', '#c9702a', '#efb64a', '#b5542b', '#cfae45'][i % 5]!, 0.12, { vary: 0.2 }), Math.PI / 2 - 0.06));
  }
  const geo = k.build();
  geo.setAttribute('aSeat', new BufferAttribute(new Float32Array(seats), 2));
  const m = makePaint({ doubleSided: true, local: true, gobo: 0.3 }), before = m.onBeforeCompile;
  m.onBeforeCompile = (s, gl) => {
    before(s, gl);
    Object.assign(s.uniforms, SEA);
    s.vertexShader = s.vertexShader.replace('void main() {', `attribute vec2 aSeat;\n${GLSL_SEA}\nvoid main() {`)
      .replace('vSurf = aSurf;', `Sea sw = sea(aSeat); vec2 off = position.xz - aSeat; float spin = sin(uTime * 0.13 + aSeat.x * 3.0) * 0.5; vec2 drift = 0.14 * vec2(sin(uTime * 0.17 + aSeat.y * 2.0), cos(uTime * 0.14 + aSeat.x * 2.0));
        transformed.xz = aSeat + drift + vec2(off.x * cos(spin) - off.y * sin(spin), off.x * sin(spin) + off.y * cos(spin)); transformed.y += sw.h + dot(clamp(sw.g, -0.7, 0.7), off) + smoothstep(0.065, 0.145, sw.h) * (0.19 + dot(off, clamp(sw.g * 2.7, -1.0, 1.0)));\nvSurf = aSurf;`);
  };
  m.customProgramCacheKey = () => 'afloat';
  const mesh = new Mesh(geo, m);
  mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.name = 'pond lilies';
  return mesh;
}

/** The Big Wet: a wall of water that stands up all round the rim, curls outward and falls on the square. */
function buildCurtain(): { mesh: Mesh; age: { value: number } } {
  const age = { value: 9 }, across = LOW ? 60 : 132, up = LOW ? 6 : 11, P: number[] = [], N: number[] = [], I: number[] = [];
  for (let j = 0; j <= up; j++) for (let i = 0; i <= across; i++) { const s = (i / across) * ROUND, e = rimAt(s); P.push(e.x, j / up, e.z); N.push(e.nx, (i / across), e.nz); if (i && j) { const o = j * (across + 1) + i, w = across + 1; I.push(o - w - 1, o - w, o - 1, o - w, o, o - 1); } }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(P), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(N), 3)); g.setIndex(I);
  const mesh = new Mesh(g, new ShaderMaterial({
    transparent: true, depthWrite: false, side: DoubleSide, defines: { LAMPS: quality.lamps }, uniforms: { ...U, uAge: age },
    vertexShader: `uniform float uAge, uTime; varying vec3 vW, vN; varying vec3 vT;
      void main() {
        float v = position.y, s = normal.y, t = uAge, late = 0.10 * sin(s * 6.2831 * 3.0) + 0.06 * sin(s * 6.2831 * 7.0 + 1.0), q = max(t - late - 0.05, 0.0);
        float tall = 2.35 * (0.82 + 0.18 * sin(s * 6.2831 * 11.0 + 2.0) + 0.10 * sin(s * 6.2831 * 23.0)) * smoothstep(0.0, 0.42, q), fallen = max(q - 0.55, 0.0);
        float o = -0.10 + v * v * (0.25 + 1.35 * smoothstep(0.18, 0.9, q)) + 2.0 * fallen * (0.35 + v), y = 0.72 + tall * v - 6.4 * fallen * fallen * (0.55 + 0.75 * v) - v * v * v * 0.55 * smoothstep(0.35, 0.9, q);
        vec2 n = vec2(normal.x, normal.z); vW = vec3(position.x + n.x * o, max(y, -0.04), position.z + n.y * o); vN = normalize(vec3(n.x, 0.5 - v, n.y)); vT = vec3(s, v, q);
        gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0);
      }`,
    fragmentShader: `varying vec3 vW, vN; varying vec3 vT; ${GLSL_WORLD} ${GLSL_SPLASH}
      void main() {
        float n = texture2D(uDetail, vec2(vT.y * 0.20 - vT.z * 0.55, vT.x * 9.0)).g, m = texture2D(uDetail, vec2(vT.x * 5.0, vT.y * 0.45 - vT.z * 0.35)).r, hole = n * 0.45 + m * 0.55;
        float rip = smoothstep(0.45, 1.25, vT.z) * 0.86 + vT.y * vT.y * 0.30 - 0.06; if (hole < rip) discard;
        float torn = smoothstep(0.14, 0.0, hole - rip) + smoothstep(0.52, 0.70, n) * 0.6 + smoothstep(0.72, 1.0, vT.y) * 0.9;
        vec4 c = thrownWater(vW, normalize(vN), clamp(torn, 0.0, 1.0), vec3(0.0), cameraPosition); gl_FragColor = c;
      }`,
  }));
  mesh.visible = false; mesh.frustumCulled = false; mesh.renderOrder = 8; mesh.name = 'pond big wet';
  return { mesh, age };
}

// ---- Alive ------------------------------------------------------------------------------------------------------------

const paintbox = new Color();
/** A hue, in degrees or 0 to 1, as light. */
const hueLight = (hue: number, light = 0.56, full = 0.92): V3 => { paintbox.setHSL((((hue > 1 ? hue / 360 : hue) % 1) + 1) % 1, full, light); return [paintbox.r, paintbox.g, paintbox.b]; };
const HONEY: V3 = [1.0, 0.56, 0.16];
/** Colours that read against teal water, for people who have not told us theirs. */
const HUES = [38, 14, 330, 285, 88, 52, 350, 205];

/** A log struck by a crest: up 6 cm, down, one small bounce. In beats since it was struck. */
function hop(age: number): number {
  if (age < 0 || age > 0.75) return 0;
  return age < 0.45 ? 4 * (age / 0.45) * (1 - age / 0.45) : 0.24 * 4 * ((age - 0.45) / 0.3) * (1 - (age - 0.45) / 0.3);
}
const shine = (age: number) => (age < -0.12 ? 0 : age < 0.06 ? smoothstep(-0.12, 0.06, age) : Math.exp(-(age - 0.06) * 1.55));

interface Seat { log: RimLog | null; tint: V3; look: GapLook; hue: V3; open: number; ask: number; fell: number }

export function buildPond(): PondView { return finish(buildPondSteps()); }
export function* buildPondSteps(): Generator<void, PondView> {
  const group = new Group(), lamps: Lamp[] = [], unmirrored: Object3D[] = [];
  const water = new PondWater(); yield;
  const pieces = new Pieces(); yield;
  const holes = new Holes(); yield;
  const twigs = crossedTwigs(); yield;
  const curtain = buildCurtain(); yield;
  group.name = 'pond';
  yield;
  const rim = new Mesh((yield* buildRim(lamps)), chewPaint());
  rim.castShadow = rim.receiveShadow = true;
  rim.name = 'pond rim';
  yield;
  const plants = buildPlants(); yield;
  const floaters = buildFloaters(); yield;
  const spray = new Spray({ water: (x, z) => surface(x, z), ground: (x, z) => (Math.hypot(x / (POND.b + 1), z / (POND.a + 1)) < 1 ? POND.rim : groundHeight(x, z)), ring: (x, z, s) => water.plip(x, z, s) });
  const spillAt = (out: number, y: number): V3 => by(SPILL, out, y), e = rimAt(SPILL);
  const fall = makeFall([spillAt(-0.35, 0.70), spillAt(0.1, 0.695), spillAt(0.9, 0.64), spillAt(1.62, 0.585), spillAt(1.84, 0.46), spillAt(1.99, 0.16), spillAt(2.09, -0.22), spillAt(2.15, -0.58)], 0.62, [e.nz, 0, -e.nx]);
  fall.name = 'pond overflow';
  group.add(rim, pieces.mesh, plants, floaters, water.bed, water.film, fall, holes.mesh, twigs, curtain.mesh, spray.mesh);
  unmirrored.push(water.bed, water.film, spray.mesh, curtain.mesh, floaters);

  // The flume runs all day, and its water comes down beside the far stump.
  const lip = rideAt(RIDE_LENGTH), up = lip.dir[1] * 5.7, air = (up + Math.sqrt(up * up + 2 * GRAVITY * (lip.at[1] - POND.water))) / GRAVITY;
  SEA.uPour.value.set(lip.at[0] + lip.dir[0] * 5.7 * air, lip.at[2] + lip.dir[2] * 5.7 * air, 1);

  // The two lights that swell under a closing ring. Off the list entirely while nothing is coming.
  const hearts: Record<Stump, Lamp> = { A: { x: 0, y: 1.25, z: POND.f, radius: 5.5, color: [0, 0, 0], phase: 9 }, B: { x: 0, y: 1.25, z: -POND.f, radius: 5.5, color: [0, 0, 0], phase: 9 } };
  lamps.push(hearts.A, hearts.B);

  const seats: Seat[] = Array.from({ length: SLOTS }, () => ({ log: null, tint: HONEY, look: 'open', hue: HONEY, open: 1, ask: 0, fell: 9 }));
  let waves: { w: Wave; fresh: boolean }[] = [], ripples: Ripple[] = [], last = 0, clock = 0, wetAge = 99, still = 0, trickle = 0;
  const float: Record<Stump, { dip: number; speed: number; load: number; tx: number; tz: number; spent: number; threw: number }> = { A: { dip: 0, speed: 0, load: 0, tx: 0, tz: 0, spent: -9, threw: -9 }, B: { dip: 0, speed: 0, load: 0, tx: 0, tz: 0, spent: -9, threw: -9 } };
  const decks: Deck[] = [], tops = { A: { kind: 'disc' as const, x: 0, y: STUMP_TOP, z: POND.f, r: STUMP_WIDE }, B: { kind: 'disc' as const, x: 0, y: STUMP_TOP, z: -POND.f, r: STUMP_WIDE } };
  decks.push(tops.A, tops.B, { kind: 'disc', x: 0.62, y: 0.80, z: 6.24, r: 0.27 }, { kind: 'ribbon', width: 0.98, points: Array.from({ length: 73 }, (_, i) => by((i / 72) * ROUND, 0.54, POND.rim)) });
  for (const st of STAIRS) for (const [out, y] of [[1.38, 0.78], [1.86, 0.42]] as const) decks.push({ kind: 'ribbon', width: 0.62, points: Array.from({ length: 7 }, (_, i) => by(st.s + (i / 6 - 0.5) * st.wide, out, y)) });

  const surface = (x: number, z: number): number | null => (inPond(x, z, -0.02) ? POND.water + seaHeight(x, z) : null);
  const colorOf = (w: Wave): V3 => { const who = w.by[w.by.length - 1] ?? '', hue = view.hueOf(who); return hueLight(hue ?? HUES[hashString(who) % HUES.length]!); };
  const seatLog = (log: RimLog, falling: boolean) => {
    const s = seats[log.slot]!;
    s.log = log; s.tint = log.plain ? HONEY : hueLight(log.mark, 0.58, 0.88); s.fell = falling ? 0 : 9; if (!falling) s.open = 0;
    pieces.log(log.slot, log.log, log.plain ? null : hueLight(log.mark, 0.5, 0.75));
  };
  const showTwigs = () => {
    let n = 0;
    seats.forEach((s, i) => { if (s.look === 'not-yours' && !s.log) twigs.setMatrixAt(n++, new Matrix4().compose(new Vector3(...by(SOCKETS[i]!, 0, 0)), new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), facingOut(SOCKETS[i]!)), new Vector3(1, 1, 1))); });
    twigs.count = n; twigs.visible = n > 0; twigs.instanceMatrix.needsUpdate = true;
  };

  const view: PondView = {
    group, lamps, decks, solids: [], unmirrored, spray, hueOf: () => null,
    setRim(logs) {
      for (let i = 0; i < SLOTS; i++) { const log = logs.find((l) => l.slot === i); if (log) { if (seats[i]!.log?.id !== log.id) seatLog(log, false); } else if (seats[i]!.log) { seats[i]!.log = null; pieces.log(i, null, null); spray.burst(new Vector3(...by(SOCKETS[i]!, 0, POND.water)), { kind: 'crown', size: 0.5 }); } }
      showTwigs();
    },
    addLog(log) { seatLog(log, true); showTwigs(); },
    wave(w) { waves = [...waves.filter((q) => q.w.id !== w.id), { w, fresh: true }].slice(-WAVES); },
    dropWave(id) { waves = waves.filter((q) => q.w.id !== id); },
    ripple(r) { ripples = [...ripples.filter((q) => q.id !== r.id), r].slice(-RIPPLES); },
    column(stump, height) {
      const [x, z] = stumpAt(stump), f = float[stump];
      f.spent = f.threw = last; f.speed += 2.4; f.tx += 0.10; f.tz -= 0.07;
      spray.burst(new Vector3(x, POND.water, z), { kind: 'fist', size: height, glow: lightNow[stump] });
    },
    wet() {
      wetAge = 0;
      for (let i = 0; i < (LOW ? 5 : 10); i++) spray.burst(new Vector3(...by(((i + 0.5) / (LOW ? 5 : 10)) * ROUND, 0.3, POND.rim)), { kind: 'drips', size: 2.2, dir: [rimAt(((i + 0.5) / (LOW ? 5 : 10)) * ROUND).nx * 2.2, rimAt(((i + 0.5) / (LOW ? 5 : 10)) * ROUND).nz * 2.2] });
    },
    gap(slot, look, hue) { const s = seats[slot]!; s.look = look; s.hue = hue === undefined ? HONEY : hueLight(hue); showTwigs(); },
    splash(x, z, size) { const y = surface(x, z) ?? groundHeight(x, z); spray.burst(new Vector3(x, y, z), { kind: 'crown', size, glow: size > 1.8 ? [0.14, 0.24, 0.26] : undefined }); water.plip(x, z, Math.min(1.6, 0.5 + size)); if (size > 0.9) spray.burst(new Vector3(x, y + 0.2, z), { kind: 'mist', size: size * 0.8 }); },
    logPoint: (slot) => new Vector3(slotAt(slot).x, 1.15, slotAt(slot).z),
    surface,
    chips(at) { spray.burst(at, { kind: 'chips' }); },
    stand(stump, beavers) { float[stump].load = beavers; },
    drawMirror(gl, scene, camera) { water.drawMirror(gl, scene, camera, unmirrored); },
    update,
  };
  const lightNow: Record<Stump, V3> = { A: [0, 0, 0], B: [0, 0, 0] };

  function update(dt: number, beat: number): void {
    const before = last || beat;
    last = beat; clock += dt;
    // Waves: turn each record into numbers the shaders can draw.
    waves = waves.filter(({ w }) => beat - w.at < 8.9);
    ripples = ripples.filter((r) => beat - r.at < 7.6);
    lightNow.A = [0, 0, 0]; lightNow.B = [0, 0, 0];
    const calm: Record<Stump, number> = { A: 0, B: 0 };
    for (let i = 0; i < WAVES; i++) {
      const W = SEA.uWave.value[i]!, A = SEA.uAmp.value[i]!, live = waves[i];
      if (!live || beat < live.w.at) { W.set(0, 0, 0, 0); A.set(0, 0, 0, 0); continue; }
      const { w } = live, run = PACE * (beat - w.at), rem = 2 * POND.a - run, to = other(w.from), color = colorOf(w), power = Math.min(1.35, 0.34 + 0.5 * w.q), spent = beat - float[to].spent < 1.2 && rem < 0.8;
      if (live.fresh) {
        live.fresh = false;
        const f = float[w.from], [x, z] = stumpAt(w.from);
        if (beat - w.at < 0.9 && beat - f.threw > 0.3) { f.speed -= 1.1 + w.q * 0.5; f.tx += 0.05; spray.burst(new Vector3(x, POND.water, z), { kind: 'crown', size: 0.75 + 0.25 * Math.min(2, w.q), glow: color.map((c) => c * 0.25) as V3 }); }
      }
      const close = clamp(1 - rem / 14), grow = close ** 3, gone = rem < 0 ? Math.exp(rem * 4) : 1;
      const out = 0.215 * power * smoothstep(0.1, 1.1, run) / Math.sqrt(1 + run * 0.09), back = 0.215 * power * (0.60 + 0.95 * grow) * gone * smoothstep(-0.4, 0.5, rem);
      // Suck in, swell, hold its breath until the throw.
      const swell = spent ? 0 : smoothstep(0.84, 0.0, rem) * smoothstep(-1.7, -1.0, rem) * (0.30 + 0.16 * Math.min(2, w.q)), draw = -0.10 * smoothstep(3.4, 1.2, rem) * smoothstep(0.5, 1.2, rem);
      const bright = (0.34 + 0.42 * w.q) * (0.55 + 0.65 * U.uNight.value);
      W.set(stumpAt(w.from)[1], Math.min(run, 2 * POND.a + 2), swell + draw, bright * (0.50 + 1.15 * grow) * gone);
      A.set(rem < -1 ? 0 : out, back, 0.35 + 1.1 * grow, bright * 0.62 * smoothstep(0.2, 1.2, run));
      SEA.uWaveCol.value[i]!.set(...color);
      const near = smoothstep(5.0, 0.0, rem) * gone * (spent ? 0.4 : 1);
      calm[to] = Math.max(calm[to], near);
      lightNow[to] = lightNow[to].map((c, n) => Math.max(c, color[n]! * near * Math.min(1.5, 0.5 + 0.5 * w.q))) as V3;
      if (rem < 2.6 && rem > 0 && Math.random() < dt * 26 * near) { const a = Math.random() * TAU, [x, z] = stumpAt(to); spray.burst(new Vector3(x + Math.cos(a) * Math.max(0.7, rem), POND.water + 0.1, z + Math.sin(a) * Math.max(0.7, rem)), { kind: 'drips', size: 0.3, dir: [-Math.cos(a) * 0.7, -Math.sin(a) * 0.7], glow: color.map((c) => c * 0.5) as V3 }); }
    }
    for (let i = 0; i < RIPPLES; i++) { const r = ripples[i], R = SEA.uRip.value[i]!; if (!r || beat < r.at) { R.set(0, 0, 0, 0); continue; } const run = PACE * (beat - r.at); R.set(r.x, r.z, run, (0.05 + 0.05 * r.q) * smoothstep(0.05, 0.6, run) * smoothstep(15, 6, run) / Math.sqrt(1 + run * 0.16)); }
    for (const s of ['A', 'B'] as const) { const l = hearts[s], c = lightNow[s]; l.color = c.map((v) => v * 1.7) as V3; l.phase = calm[s] > 0.01 ? 0 : 9; }

    // The Big Wet, then glass.
    wetAge += dt;
    curtain.age.value = wetAge; curtain.mesh.visible = wetAge < 1.75;
    if (wetAge < 1.0 && Math.random() < dt * (LOW ? 22 : 60)) { const s = Math.random() * ROUND, p = rimAt(s); spray.burst(new Vector3(...by(s, 1.1 + wetAge, 1.7)), { kind: wetAge > 0.6 && Math.random() < 0.10 ? 'mist' : 'drips', size: 1.3, dir: [p.nx * 1.8, p.nz * 1.8] }); }
    const disturbed = waves.some(({ w }) => beat - w.at < 8 && w.at > last - 8) && wetAge > 2;
    still += ((wetAge > 1.0 && wetAge < 8 && !disturbed ? 1 : 0) - still) * (1 - Math.exp(-dt * (wetAge < 8 && !disturbed ? 4.5 : 0.8)));
    SEA.uMood.value.set(still, wetAge < 1.3 ? Math.sin(Math.min(1, wetAge / 1.3) * Math.PI) * 0.62 : 0);

    // Each log answers each crest on its beat.
    seats.forEach((s, i) => {
      let up = 0, lit = 0, gush = 0; const glow: V3 = [0, 0, 0];
      const struck = (age: number, force: number, color: V3 | null) => {
        const h = hop(age) * force, g = shine(age) * force;
        up += h; lit = Math.max(lit, g); gush = Math.max(gush, g);
        if (color) color.forEach((c, n) => { glow[n]! += (c * 0.35 + s.tint[n]! * 0.65) * g; }); else s.tint.forEach((c, n) => { glow[n]! += c * g * 0.55; });
        if (age >= 0 && age - (beat - before) < 0 && force > 0.25) { const at = by(SOCKETS[i]!, -0.24, POND.water + 0.12), p = rimAt(SOCKETS[i]!); spray.burst(new Vector3(...at), { kind: 'drips', size: 0.25 + 0.5 * force, dir: s.log ? [-p.nx * 0.6, -p.nz * 0.6] : [p.nx * 2.2, p.nz * 2.2], glow: s.tint.map((c) => c * 0.4) as V3 }); }
      };
      for (const { w } of waves) struck(beat - w.at - slotBeat(i, w.from), Math.min(1.3, 0.45 + 0.5 * w.q), colorOf(w));
      for (const r of ripples) { const b = rippleBeat(r, i); if (b !== null) struck(beat - r.at - b, 0.32 + 0.2 * r.q, null); }
      s.fell += dt;
      const drop = Math.max(0, 0.75 - 6 * s.fell * s.fell * 2), wob = s.fell < 2 && drop === 0 ? Math.exp(-(s.fell - 0.25) * 3.6) * 0.11 : 0, e2 = rimAt(SOCKETS[i]!), sw = Math.sin(s.fell * 21) * wob, sq = Math.cos(s.fell * 17) * wob;
      if (s.log && s.fell - dt < 0.25 && s.fell >= 0.25) { spray.burst(new Vector3(...by(SOCKETS[i]!, -0.2, POND.water)), { kind: 'crown', size: 0.62 }); spray.burst(new Vector3(...by(SOCKETS[i]!, 0.3, 0.9)), { kind: 'drips', size: 1.6, dir: [e2.nx * 2, e2.nz * 2] }); const [px, , pz] = by(SOCKETS[i]!, -0.3, 0); water.plip(px, pz, 1.4); }
      const warm = s.fell > 0.25 && s.fell < 4 ? 0.6 * Math.exp((0.25 - s.fell) * 1.3) : 0;
      pieces.move.uMove.value[i]!.set(sw * e2.nx + sq * e2.nz + Math.sin(beat * 9 + i) * 0.012 * lit, 0.062 * up + drop, sw * e2.nz - sq * e2.nx + Math.cos(beat * 11 + i) * 0.012 * lit, 0);
      const night = 0.7 + 0.8 * U.uNight.value;
      pieces.move.uShine.value[i]!.set((glow[0] + s.tint[0] * warm) * night, (glow[1] + s.tint[1] * warm) * night, (glow[2] + s.tint[2] * warm) * night);
      // An empty place gushes where a note should have been.
      const want = s.log && s.fell > 0.2 ? 0 : 1, soft = s.look === 'yours' ? 1 : s.look === 'open' ? 0.40 : 0;
      s.open += (want - s.open) * (1 - Math.exp(-dt * (want ? 3 : 14))); s.ask += ((s.log ? 0 : soft) - s.ask) * (1 - Math.exp(-dt * 5));
      const F = holes.flow[i]!, Q = holes.ask[i]!;
      F.x = s.open < 0.16 ? 0 : s.open; F.y = (s.look === 'not-yours' ? 0.72 : 1) * (1 + 0.42 * gush) * (1 + 0.03 * Math.sin(clock * 5 + i * 2));
      Q.set(s.hue[0], s.hue[1], s.hue[2], Math.min(1.3, s.ask * (1 + gush)));
      SEA.uMouth.value[i]!.set(slotAt(i).x, slotAt(i).z, s.open, 0);
      if (s.open > 0.5 && Math.random() < dt * (LOW ? 1.2 : 3)) { const p = by(SOCKETS[i]!, 1.75 + 0.3 * F.y, F.z + 0.05); spray.burst(new Vector3(...p), { kind: 'drips', size: 0.18 }); }
    });
    SEA.uMouth.value[SLOTS]!.set(rimAt(SPILL).x, rimAt(SPILL).z, 0.8, 0);
    if ((trickle -= dt) < 0) { trickle = LOW ? 0.5 : 0.16; const p = by(SPILL + (Math.random() - 0.5) * 0.4, 2.15, -0.5); spray.burst(new Vector3(...p), { kind: Math.random() < 0.25 ? 'mist' : 'drips', size: Math.random() < 0.3 ? 0.35 : 0.2 }); }

    holes.show();

    // Stumps float: they sit lower under a beaver, ride the crests, rock when hit.
    for (const s of ['A', 'B'] as const) {
      const f = float[s], [x, z] = stumpAt(s), me = U.uPlayer.value, mine = Math.hypot(me.x - x, me.z - z) < STUMP_WIDE + 0.1 && Math.abs(me.y - tops[s].y) < 0.25 ? 1 : 0, load = Math.max(f.load, mine) + (mine && f.load ? 1 : 0);
      const ride = seaHeight(x, z), rest = -0.055 * Math.min(3, load) + Math.sin(clock * 1.3 + z) * 0.012 * (1 - still);
      f.speed += ((rest - f.dip) * 95 - f.speed * 7.5) * dt; f.dip = clamp(f.dip + f.speed * dt, -0.24, 0.5);
      const leanX = mine ? clamp((me.z - z) * 0.09, -0.06, 0.06) : 0, leanZ = mine ? clamp((x - me.x) * 0.09, -0.06, 0.06) : 0, g = 0.25, slopeZ = (seaHeight(x, z + g) - seaHeight(x, z - g)) / (2 * g), slopeX = (seaHeight(x + g, z) - seaHeight(x - g, z)) / (2 * g), ease = 1 - Math.exp(-7 * dt);
      f.tx += (leanX - slopeZ * 0.5 + Math.sin(clock * 0.9 + z) * 0.012 - f.tx) * ease; f.tz += (leanZ + slopeX * 0.5 + Math.cos(clock * 0.8 + z) * 0.012 - f.tz) * ease;
      const lift = f.dip + ride * 0.85, lit = calm[s];
      pieces.move.uMove.value[pieceOf(s)]!.set(f.tx, lift, f.tz, 0);
      pieces.move.uShine.value[pieceOf(s)]!.set(...(lightNow[s].map((c) => c * lit * 1.3) as V3));
      tops[s].y = STUMP_TOP + lift;
    }
    spray.update(dt);
  }
  showTwigs();
  return view;
}
