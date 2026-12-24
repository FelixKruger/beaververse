// The old one. She sits in the top of the tree and fishes in the pond. She has never wondered what she is sitting on, and she is quite sure that we are fish.
import { BufferGeometry, CircleGeometry, Group, Matrix4, Mesh, Quaternion, ShaderMaterial, Vector3 } from 'three';
import { Beaver } from '../play/beaver.ts';
import { curve, hex, Kit, mixHex } from '../engine/kit.ts';
import type { Look } from '../engine/kit.ts';
import { clamp, lerp, noise3, smoothstep } from '../engine/noise.ts';
import { paint } from '../engine/paint.ts';
import { quality } from '../engine/quality.ts';
import type { V3 } from '../engine/sdf.ts';
import { GLSL_WORLD, U } from '../engine/uniforms.ts';
import { asSmall, NAN, NAN_AT, ROD_TIP, THREAD } from '../../shared/nest.ts';

const TAU = Math.PI * 2, BRASS: Look = { color: '#b8894a', kind: 'brass', vary: 0.03 }, ROD: Look = { color: '#7a5638', kind: 'bark', moss: 0.15, vary: 0.05 }, WOOL: Look = { color: '#c8281f', kind: 'cloth', vary: 0.05 };
/** Where her eyes are and which way they look, in the resting body. */
const EYE: V3 = [0.111, 0.909, 0.155], OUT = new Vector3(0.2, 0.06, 0.98).normalize();

function lensAt(x: number): { at: Vector3; turn: Quaternion } {
  const out = new Vector3(OUT.x * x, OUT.y, OUT.z);
  return { at: new Vector3(EYE[0] * x, EYE[1] - 0.004, EYE[2]).addScaledVector(out, 0.07), turn: new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1), out) };
}
const RIM = 0.083;
function glasses(): { frame: BufferGeometry; glass: Mesh[] } {
  const kit = new Kit(5), glass: Mesh[] = [];
  for (const x of [1, -1]) {
    const { at, turn } = lensAt(x), pts: V3[] = [];
    for (let i = 0; i <= 30; i++) { const a = (i / 30) * TAU, p = new Vector3(Math.cos(a) * RIM, Math.sin(a) * RIM, 0).applyQuaternion(turn).add(at); pts.push([p.x, p.y, p.z]); }
    pts[30] = pts[0]!;
    kit.tube(pts, 0.0082, BRASS, 7, false);
    const outer = new Vector3(RIM * x, 0.01, 0).applyQuaternion(turn).add(at);
    kit.tube(curve([[outer.x, outer.y, outer.z], [0.205 * x, 0.925, 0.09], [0.2 * x, 0.945, -0.02], [0.185 * x, 0.92, -0.07]], 3), 0.0062, BRASS, 5);
    const pane = new Mesh(new CircleGeometry(RIM * 0.98, 28), lens); pane.position.copy(at); pane.quaternion.copy(turn); pane.renderOrder = 4; glass.push(pane);
  }
  const l = lensAt(1), r = lensAt(-1), a = new Vector3(-RIM, 0.012, 0).applyQuaternion(l.turn).add(l.at), b = new Vector3(RIM, 0.012, 0).applyQuaternion(r.turn).add(r.at);
  kit.tube(curve([[a.x, a.y, a.z], [0, a.y + 0.026, (a.z + b.z) / 2 + 0.014], [b.x, b.y, b.z]], 5), 0.0072, BRASS, 6);
  return { frame: kit.build(), glass };
}
/** Thick old glass. What it mirrors is the valley: sky on top, land and little lights below. */
const lens = new ShaderMaterial({
  transparent: true, depthWrite: false, uniforms: U, defines: { LAMPS: quality.lamps },
  vertexShader: 'varying vec3 vW, vN; varying vec2 vQ; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal); vQ = uv * 2.0 - 1.0; gl_Position = projectionMatrix * viewMatrix * w; }',
  fragmentShader: `${GLSL_WORLD} varying vec3 vW, vN; varying vec2 vQ;
    void main() {
      float r = length(vQ); vec3 v = normalize(cameraPosition - vW), n = normalize(vN + (vec3(vQ.x, vQ.y, 0.0) * 0.55));
      vec3 R = reflect(-v, n); float edge = pow(clamp(1.0 - abs(dot(normalize(vN), v)), 0.0, 1.0), 2.0);
      vec3 c = skyColor(normalize(vec3(R.x, abs(R.y) + 0.04, R.z)));
      // Below the horizon lies the land, as small as it always is up here.
      vec2 q = R.xz / (0.22 + abs(R.y)); float hills = texture2D(uDetail, vec2(atan(R.x, R.z) * 0.6, 0.3)).r * 0.16;
      float land = smoothstep(0.02, -0.03, R.y - hills);
      vec4 d = texture2D(uDetail, q * 0.21 + 0.3); vec3 light = uSunCol * 0.2 + uSkyMid * 0.4;
      vec3 field = mix(vec3(0.10, 0.17, 0.05), vec3(0.42, 0.30, 0.08), smoothstep(0.35, 0.65, d.r)); field = mix(field, vec3(0.45, 0.12, 0.04), smoothstep(0.55, 0.72, d.g)); field = mix(field, vec3(0.10, 0.34, 0.42), smoothstep(0.06, 0.02, abs(d.a - 0.5)));
      vec2 cell = fract(q * 5.0) - 0.5; float lit = step(0.82, fract(sin(dot(floor(q * 5.0), vec2(12.99, 78.23))) * 43758.5)) * smoothstep(0.16, 0.0, length(cell));
      field = field * light + vec3(1.0, 0.6, 0.2) * lit * (0.3 + 1.6 * uNight);
      c = mix(c, field, land);
      float shine = smoothstep(0.93, 1.0, dot(R, uSunDir)) * 1.2 + smoothstep(0.045, 0.0, abs(vQ.x * 0.8 + vQ.y - 0.75)) * 0.22;
      gl_FragColor = vec4(c + shine, clamp(0.24 + 0.55 * edge + 0.22 * smoothstep(0.55, 1.0, r) + shine * 0.5 + lit * land * 0.3, 0.0, 0.92));
    }`,
});

/** Knitted by herself, a long time ago, with a fringe that has been chewed on. */
function shawl(): BufferGeometry {
  const kit = new Kit(8), around = 54, down = 16, pos: number[] = [], nrm: number[] = [], uv: number[] = [], col: number[] = [], idx: number[] = [], row = around + 1, a0 = 0.34, dark = hex('#566a2c'), mid = hex('#879a4c'), pale = hex('#b9c37d');
  const at = (u: number, v: number): V3 => {
    const a = a0 + u * (TAU - 2 * a0), fold = Math.sin(u * 40) * 0.013 * v * v + Math.sin(u * 17 + 1) * 0.012 * v, r = lerp(0.15, 0.318, Math.pow(v, 0.62)) + fold, front = smoothstep(0.7, 0, Math.min(u, 1 - u) * 6);
    return [Math.sin(a) * r * 1.1, 0.735 - 0.33 * v - 0.05 * Math.pow(v, 2) + 0.03 * front * v, Math.cos(a) * r * (0.97 + 0.08 * front) - 0.008];
  };
  for (let j = 0; j <= down; j++) for (let i = 0; i <= around; i++) {
    const u = i / around, v = j / down, p = at(u, v), e = 0.01, pu = at(Math.min(1, u + e), v), pv = at(u, Math.min(1, v + e)), pu0 = at(Math.max(0, u - e), v), pv0 = at(u, Math.max(0, v - e));
    const n = new Vector3(pv[0] - pv0[0], pv[1] - pv0[1], pv[2] - pv0[2]).cross(new Vector3(pu[0] - pu0[0], pu[1] - pu0[1], pu[2] - pu0[2])).normalize(), rib = 0.5 + 0.5 * Math.sin(u * 88), cable = 0.5 + 0.5 * Math.sin(v * 46 + Math.sin(u * 44) * 2), band = j === 3 || j === 11 || j === 12 ? 1 : 0;
    pos.push(...p); nrm.push(n.x, n.y, n.z); uv.push(u * 1.6, v * 0.5);
    col.push(...[0, 1, 2].map((k) => lerp(lerp(dark[k]!, mid[k]!, 0.35 + 0.65 * rib * cable), pale[k]!, band * 0.55) * (0.86 + 0.2 * noise3(u * 9, v * 5, 3))));
  }
  for (let j = 0; j < down; j++) for (let i = 0; i < around; i++) { const o = j * row + i; idx.push(o, o + row, o + 1, o + 1, o + row, o + row + 1); }
  kit.tris(pos, nrm, uv, idx, { color: '#ffffff', kind: 'cloth' }, col);
  for (let i = 0; i <= around; i++) { const u = i / around, p = at(u, 1), l = kit.r(0.045, 0.075), out = kit.r(-0.01, 0.012); kit.tube([p, [p[0] * (1.02 + out), p[1] - l * 0.5, p[2] * (1.02 + out)], [p[0] * (1.0 + out), p[1] - l, p[2] * 1.0]], (t) => 0.0062 * (1 + 0.5 * t), { color: i % 5 === 2 ? '#93a05a' : '#596a32', kind: 'cloth', vary: 0.12 }, 4, false); }
  // One big wooden button that does all the work.
  const b = at(0.0, 0.12); kit.rock((b[0] + at(1, 0.12)[0]) / 2, b[1] - 0.005, b[2] + 0.022, 0.026, 0.026, 0.011, { color: '#8a5a34', kind: 'wood' }, 6);
  return kit.build();
}

/** A branch that was too crooked for the dam, an acorn for a reel, and a leaf that never fell off. Measured from the paw, along z. */
function rod(long: number): BufferGeometry {
  const kit = new Kit(21), pts: V3[] = [[0, -0.02, -0.2], [0.008, -0.012, -0.05], [0, 0, 0.1], [-0.014, 0.022, long * 0.3], [0.012, 0.05, long * 0.52], [-0.006, 0.048, long * 0.72], [0.01, 0.026, long * 0.88], [0, 0, long]];
  kit.tube(curve(pts, 4), (t) => lerp(0.018, 0.0048, Math.pow(t, 0.8)) * (1 + 0.25 * Math.max(0, Math.sin(t * 31))), ROD, 8);
  const knob = (z: number, r: number) => { const pts2: V3[] = []; for (let i = 0; i <= 26; i++) { const a = (i / 26) * TAU * 4; pts2.push([Math.cos(a) * r, Math.sin(a) * r + 0.012, z + i * 0.0021]); } kit.tube(pts2, 0.0036, WOOL, 4); };
  knob(0.17, 0.0195); knob(long * 0.55, 0.015); knob(long * 0.965, 0.0085);
  // The acorn. The cup is the handle, and the nut has the wool on it.
  kit.at(0.0, -0.042, 0.13, Math.PI / 2, () => { kit.turned([[0, -0.036], [0.02, -0.028], [0.027, -0.006], [0.026, 0.012], [0, 0.014]], { color: '#b98a4c', kind: 'skin' }, 14); kit.turned([[0.026, 0.008], [0.031, 0.016], [0.027, 0.03], [0.012, 0.038], [0, 0.04]], { color: '#6d4a2c', kind: 'bark' }, 14); for (let k = 0; k < 6; k++) { const p: V3[] = []; for (let i = 0; i <= 14; i++) { const a = (i / 14) * TAU; p.push([Math.cos(a) * 0.029, -0.022 + k * 0.005 + 0.001 * Math.sin(a), Math.sin(a) * 0.029]); } kit.tube(p, 0.0033, WOOL, 4, false); } }, 0, Math.PI / 2);
  // The leaf.
  const L = long * 0.74; kit.tube([[0.0, 0.048, L], [0.03, 0.075, L + 0.015]], 0.0024, ROD, 4, false);
  kit.at(0.03, 0.075, L + 0.015, 0.9, () => { const n = 6, P: number[] = [], N: number[] = [], T: number[] = [], I: number[] = []; for (let i = 0; i <= n; i++) { const t = i / n, w = 0.027 * Math.sin(Math.PI * Math.pow(t, 0.75)); for (const s of [-1, 0, 1]) { P.push(s * w, Math.abs(s) * 0.008 - 0.02 * t * t, t * 0.085); N.push(-s * 0.3, 1, 0); T.push(t, s); } } for (let i = 0; i < n; i++) for (const s of [0, 1]) { const o = i * 3 + s; I.push(o, o + 3, o + 1, o + 1, o + 3, o + 4, o, o + 1, o + 3, o + 1, o + 4, o + 3); } kit.tris(P, N, T, I, { color: '#7c9a3c', kind: 'leaf' }); }, -0.5);
  return kit.build();
}

const v = new Vector3();
export type NanMood = 'fishing' | 'winding' | 'startled' | 'watching' | 'waving';
/** The pond as she sees it, and everybody who is on her thread. */
const POND_AT = new Vector3(...asSmall([THREAD.x, 0.7, THREAD.z]));

export class Nan {
  readonly group = new Group();
  readonly beaver = new Beaver({ fur: 7, scarf: '#7a8a4a', coat: { coat: '#a39b90', dark: '#7f766e', belly: '#e9dfcd' } });
  private readonly rodMesh: Mesh;
  /** The tip of the rod right now, in the nest's own metres. The thread hangs from here. */
  readonly tip = new Vector3(...ROD_TIP);
  mood: NanMood = 'fishing';
  /** What she looks at. Without it she watches the water. */
  look: Vector3 | null = null;
  /** Where the end of the thread is while she winds, so that the rod can lift it. */
  private t = 0;
  private clock = 0;
  private readonly rest = new Vector3(...ROD_TIP);
  /** Somewhere else she holds the tip: up in front of her nose, or over the perch to put somebody down. */
  tipTo: Vector3 | null = null;
  private wind = 0;
  private lift = 0;
  private readonly to = new Vector3();
  private readonly hand = new Vector3();

  constructor() {
    const b = this.beaver, cloth = paint({ local: true, doubleSided: true }), { frame, glass } = glasses(), specs = new Mesh(frame, paint({ local: true })), cape = new Mesh(shawl(), cloth);
    b.group.scale.setScalar(NAN.tall);
    b.group.position.set(...NAN_AT); b.group.position.y += NAN.stool;
    b.group.rotation.y = Math.atan2(POND_AT.x - NAN_AT[0], POND_AT.z - NAN_AT[2]);
    const face = new Group(); face.add(specs, ...glass); b.hang('head', face); b.hang('chest', cape);
    // One of the two is gone. It is a mountain now.
    const gap = new Kit(1); gap.rock(-0.0126, 0.79, 0.2735, 0.0135, 0.0272, 0.0098, { color: '#1d0f0c', kind: 'plain', vary: 0 }, 6); const hole = new Mesh(gap.build(), paint({ local: true })); b.hang('snout', hole);
    this.rodMesh = new Mesh(rod(1), paint({ local: true, doubleSided: true }));
    for (const m of [specs, cape, this.rodMesh]) m.castShadow = true;
    this.group.add(b.group, this.rodMesh);
    this.update(0.016);
  }

  feel(mood: NanMood): void { if (mood !== this.mood) { this.mood = mood; this.t = 0; } }

  update(dt: number): void {
    this.t += dt; this.clock += dt;
    const { mood, beaver: b } = this, want = mood === 'winding' ? 1 : 0, start = mood === 'startled' ? Math.exp(-this.t * 2.2) : 0;
    this.wind += (want - this.wind) * (1 - Math.exp(-5 * dt));
    // Winding, she leans back and the tip comes up. A fish that jumps out of the water at her makes her drop it a little.
    this.lift += ((mood === 'winding' ? 0.07 : mood === 'watching' ? 0.03 : 0) - this.lift) * (1 - Math.exp(-3 * dt));
    const jig = mood === 'fishing' ? Math.max(0, Math.sin(this.clock * 0.9)) ** 9 * 0.022 : this.wind * 0.012 * Math.sin(this.clock * 9);
    this.rest.lerp(this.tipTo ?? v.set(...ROD_TIP), 1 - Math.exp(-(this.tipTo ? 5 : 3) * dt));
    this.tip.copy(this.rest); this.tip.y += this.lift + jig - 0.1 * start; this.tip.x += 0.004 * Math.sin(this.clock * 0.7);
    b.update(dt, { mode: 'fish' as never, speed: 0, vy: 0, charge: this.wind, lean: 0, turn: 0, wet: 0, look: this.look ?? POND_AT, paw: mood === 'waving' ? this.to.set(b.group.position.x, 0, 0) && this.waveAt() : null });
    // The rod lies in her right paw, wherever that is, and points at its own tip.
    b.group.updateMatrixWorld(true);
    this.hand.setFromMatrixPosition(b.pawAt('R'));
    const long = this.hand.distanceTo(this.tip);
    this.rodMesh.position.copy(this.hand); this.rodMesh.lookAt(this.tip); this.rodMesh.scale.set(1, 1, long);
  }
  /** A place in front of her glasses, this far away. */
  before(far: number, out = new Vector3()): Vector3 { return out.set(0, 0.9, 0.2 + far / NAN.tall).applyMatrix4(this.beaver.group.matrixWorld); }
  private waveAt(): Vector3 { return this.to.set(0.3 + 0.07 * Math.sin(this.clock * 13), 0.86, 0.1).applyMatrix4(this.beaver.group.matrixWorld); }
}
export const lookAt = (from: Vector3, to: Vector3): Matrix4 => new Matrix4().lookAt(from, to, new Vector3(0, 1, 0));
export { clamp, mixHex };
