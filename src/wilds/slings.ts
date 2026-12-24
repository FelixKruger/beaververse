// The bent young trees, their ropes and nests of moss, and the heaps of leaves people land in. One draw for all the trees, one for all the heaps.
import { BufferAttribute, DynamicDrawUsage, Group, InstancedBufferAttribute, InstancedMesh, Matrix4, Quaternion, Vector3 } from 'three';
import type { BufferGeometry, MeshLambertMaterial } from 'three';
import { Kit, WOOD } from '../engine/kit.ts';
import { clamp, rng, smoothstep } from '../engine/noise.ts';
import { makePaint, paint } from '../engine/paint.ts';
import { tier } from '../engine/quality.ts';
import { finish } from '../engine/slices.ts';

import type { Solid } from '../contract.ts';
import { groundHeight } from '../../shared/plan.ts';
import { NEST, THROWS, WIND_UP } from '../../shared/slings.ts';

/** The trunk, straight, before anybody has pulled it down. It bends as one long curve, backwards, away from where it throws. */
const LONG = 6.2, ROPE = 1.35;
/** How far over it leans, from root to tip, in radians: waiting, and with somebody in it. */
const IDLE = 1.98, LOADED = 2.44;
const UP = new Vector3(0, 1, 0);

/** Tip of the bent trunk: how far back, how high. */
function tipOf(bend: number): [back: number, high: number] {
  if (Math.abs(bend) < 1e-3) return [0, LONG];
  const k = bend / LONG;
  return [(1 - Math.cos(bend)) / k, Math.sin(bend) / k];
}

/** Everything in one shape. `aSling.x`: 0 bends with the trunk, 1 hangs from its tip, 2 stands still. */
function* slingShape(): Generator<void, BufferGeometry> {
  const parts: [Kit, number][] = [], bark = new Kit(91), hung = new Kit(92), still = new Kit(93), r = rng(17), low = tier === 'low';
  // A young birch: pale, with dark marks, thinner to the tip, and a tuft left on.
  bark.tube(Array.from({ length: low ? 9 : 15 }, (_, i, a = i / (low ? 8 : 14)) => [Math.sin(a * 9) * 0.02 * a, a * LONG, Math.cos(a * 7) * 0.02 * a]), (t) => 0.135 - 0.088 * t, { color: '#cdbf9f', kind: 'bark' }, low ? 7 : 11);
  for (let i = 0; i < (low ? 5 : 11); i++) { const y = 0.5 + r() * 4.8, w = 0.137 - 0.088 * (y / LONG); bark.at(0, y, 0, r() * 6.28, () => bark.block(0, 0, w * 0.86, 0.13, 0.035, 0.05, { color: '#4a3a30', kind: 'bark' }, 0.012), 0, (r() - 0.5) * 0.3); }
  for (const [y, a, l] of [[3.4, 1.2, 0.7], [4.3, 4.0, 0.62], [5.0, 2.4, 0.5]] as const) {
    const dx = Math.sin(a), dz = Math.cos(a);
    bark.tube([[0, y, 0], [dx * l * 0.5, y + l * 0.35, dz * l * 0.5], [dx * l, y + l * 0.95, dz * l]], (t) => 0.036 - 0.022 * t, { color: '#a08a6a', kind: 'bark' }, 5);
  }
  const blade = (k: Kit, x: number, y: number, z: number, s: number, yaw: number, pitch: number, color: string) => k.at(x, y, z, yaw, () => { for (const side of [1, -1]) k.tris([0, 0, 0, -s * 0.34, s * 0.12, s * 0.5, s * 0.34, s * 0.12, s * 0.5, 0, 0, s * 1.1], [0, side, 0, -0.3, side, 0, 0.3, side, 0, 0, side, 0.2], [0, 0, 0, 1, 1, 0, 1, 1], side > 0 ? [0, 1, 2, 2, 1, 3] : [0, 2, 1, 2, 3, 1], { color, kind: 'leaf', vary: 0.22 }); }, pitch);
  for (let i = 0; i < (low ? 26 : 74); i++) {
    const tuft = [[0, 6.15, 0, 0.42], [0.62, 4.1, 0.24, 0.3], [-0.46, 4.95, -0.4, 0.3], [0.32, 5.4, -0.36, 0.26]][i % 4]!, a = r() * 6.28, b = Math.acos(r() * 2 - 1), d = tuft[3]! * (0.35 + 0.65 * r());
    blade(bark, tuft[0]! + Math.sin(a) * Math.sin(b) * d, tuft[1]! + Math.cos(b) * d, tuft[2]! + Math.cos(a) * Math.sin(b) * d, 0.17 + r() * 0.12, a, r() * 1.2 - 0.6, ['#7f9a3a', '#a8b04a', '#c9b24a', '#6c8a3c'][i % 4]!);
  }
  yield;
  bark.turned([[0.075, -0.06], [0.092, 0], [0.075, 0.06]], { color: '#b99a62', kind: 'cloth' }, 9, 0, LONG - 0.12, 0);
  // Three ropes from the tip to a nest, which is a fat ring of twigs with a cushion of moss.
  for (let i = 0; i < 3; i++) { const a = i * 2.094 + 0.5, x = Math.sin(a) * 0.5, z = Math.cos(a) * 0.5; hung.tube([[0, 0.02, 0], [x * 0.35, -ROPE * 0.5, z * 0.35], [x, -ROPE + 0.12, z]], 0.024, { color: '#c4a46c', kind: 'cloth' }, 5); hung.turned([[0.05, -0.05], [0.066, 0], [0.05, 0.05]], { color: '#a98950', kind: 'cloth' }, 7, x, -ROPE + 0.1, z); }
  for (let i = 0; i < (low ? 14 : 30); i++) {
    const a = (i / (low ? 14 : 30)) * 6.28 * 2.03, y = -ROPE - 0.06 + (i % 3) * 0.085 + r() * 0.03, R = 0.53 + (i % 2) * 0.05, a2 = a + 1.05 + r() * 0.3;
    hung.tube([[Math.sin(a) * R, y, Math.cos(a) * R], [Math.sin((a + a2) / 2) * (R + 0.09), y + 0.03, Math.cos((a + a2) / 2) * (R + 0.09)], [Math.sin(a2) * (R + 0.02), y + 0.05 * r(), Math.cos(a2) * (R + 0.02)]], 0.034 - 0.01 * r(), { color: [WOOD.oak, WOOD.dark, WOOD.honey, WOOD.grey][i % 4]!, kind: 'bark' }, 5);
  }
  hung.turned([[0, -ROPE - 0.13], [0.3, -ROPE - 0.13], [0.52, -ROPE - 0.02], [0.5, -ROPE + 0.05], [0.34, -ROPE - 0.0], [0.12, -ROPE - 0.035], [0, -ROPE - 0.04]].reverse() as [number, number][], { color: '#6f8f35', kind: 'leaf', moss: 1 }, low ? 12 : 20);
  yield;
  // What holds it all down: roots, a stone rolled against them, and the peg the rope was once tied to.
  for (let i = 0; i < 5; i++) { const a = i * 1.257 + 0.3, l = 0.65 + 0.25 * r(); still.tube([[Math.sin(a) * 0.05, 0.28, Math.cos(a) * 0.05], [Math.sin(a) * l * 0.5, 0.1, Math.cos(a) * l * 0.5], [Math.sin(a + 0.2) * l, -0.14, Math.cos(a + 0.2) * l]], (t) => 0.12 - 0.07 * t, { color: '#b7a584', kind: 'bark', moss: 0.5 }, 6); }
  still.rock(0.42, 0.12, 0.5, 0.38, 0.3, 0.33, { color: '#8d8a83', kind: 'stone', moss: 0.7 }, low ? 6 : 9);
  still.rock(-0.44, 0.08, 0.36, 0.26, 0.2, 0.24, { color: '#7f7d7a', kind: 'stone', moss: 0.5 }, low ? 5 : 8);
  parts.push([bark, 0], [hung, 1], [still, 2]);
  const all = new Kit(1), marks: number[] = [];
  for (const [k, part] of parts) { yield; all.add(k.build()); while (marks.length < all.size) marks.push(part); }
  const g = all.build();
  g.setAttribute('aPart', new BufferAttribute(new Float32Array(marks), 1));
  return g;
}

/** Paint that bends: the trunk along its curve, the nest hanging straight from wherever the tip is. */
function bendy(): MeshLambertMaterial {
  const m = makePaint({ local: true, gobo: 0.4 }), plain = m.onBeforeCompile;
  const move = /* glsl */ `
    float slB = aSling.x, slK = slB / ${LONG.toFixed(2)};
    vec2 slTip = abs(slB) < 0.001 ? vec2(0.0, ${LONG.toFixed(2)}) : vec2((1.0 - cos(slB)) / slK, sin(slB) / slK);`;
  const place = /* glsl */ `
    if (aPart < 0.5) {
      float a = clamp(position.y, 0.0, ${LONG.toFixed(2)}) * slK, over = max(position.y - ${LONG.toFixed(2)}, 0.0) + min(position.y, 0.0);
      vec2 on = abs(slB) < 0.001 ? vec2(0.0, clamp(position.y, 0.0, ${LONG.toFixed(2)})) : vec2((1.0 - cos(a)) / slK, sin(a) / slK);
      // Its own forwards turns with the curve. The curve goes back, towards -z.
      transformed = vec3(position.x, on.y + sin(a) * position.z + cos(a) * over, -on.x + cos(a) * position.z - sin(a) * over);
    } else if (aPart < 1.5) {
      vec2 sw = aSling.yz; float d = -position.y / ${ROPE.toFixed(2)};
      transformed = vec3(position.x + sw.x * d, slTip.y + position.y * (1.0 - 0.18 * dot(sw, sw)), -slTip.x + position.z + sw.y * d);
    }`;
  m.onBeforeCompile = (s, gl) => {
    plain.call(m, s, gl);
    s.vertexShader = s.vertexShader.replace('void main() {', `attribute float aPart; attribute vec4 aSling;\nvoid main() {${move}`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
        if (aPart < 0.5) { float a = clamp(position.y, 0.0, ${LONG.toFixed(2)}) * slK; objectNormal = vec3(objectNormal.x, cos(a) * objectNormal.y + sin(a) * objectNormal.z, cos(a) * objectNormal.z - sin(a) * objectNormal.y); }`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>${place}`);
  };
  m.customProgramCacheKey = () => 'sling';
  return m;
}

const MAPLE = ['#b8401f', '#d3702a', '#e0a23c', '#8f3a24', '#c98a34'];
/** A heap as high as a beaver, made of leaves somebody has raked together for exactly this. */
function* heapShape(): Generator<void, BufferGeometry> {
  const k = new Kit(61), r = rng(8), low = tier === 'low', high = (d: number, a: number) => 0.92 * (1 - smoothstep(0.15, 1.75, d)) * (1 + 0.16 * Math.sin(a * 3 + 1)) - 0.05;
  const P: number[] = [], N: number[] = [], T: number[] = [], C: number[] = [], I: number[] = [], rings = low ? 5 : 8, n = low ? 14 : 26;
  for (let i = 0; i <= rings; i++) for (let j = 0; j < n; j++) {
    const d = (i / rings) * 1.85, a = (j / n) * 6.2832, x = Math.sin(a) * d, z = Math.cos(a) * d, e = 0.1, hx = high(Math.hypot(x + e, z), a) - high(Math.hypot(x - e, z), a), hz = high(Math.hypot(x, z + e), a) - high(Math.hypot(x, z - e), a), l = Math.hypot(hx, 2 * e, hz), q = r();
    P.push(x, high(d, a) + (r() - 0.5) * 0.06, z); N.push(-hx / l, (2 * e) / l, -hz / l); T.push(x, z);
    const c = q > 0.5 ? [0.42, 0.13, 0.05] : [0.5, 0.22, 0.06]; C.push(c[0]! * (0.7 + 0.5 * q), c[1]! * (0.7 + 0.5 * q), c[2]!);
    if (i < rings) { const o = i * n + j, p = i * n + ((j + 1) % n); I.push(o, o + n, p, p, o + n, p + n); }
  }
  k.tris(P, N, T, I, { color: '#ffffff', kind: 'leaf' }, C);
  for (let i = 0; i < (low ? 60 : 210); i++) {
    if (i % 20 === 0) yield;
    const a = r() * 6.2832, d = Math.sqrt(r()) * 2.05, s = 0.12 + r() * 0.12, y = Math.max(0.015, high(d, a)) + 0.02, lift = r() * 0.8 - 0.25;
    // Five points and a stem: at this size that is a maple.
    k.at(Math.sin(a) * d, y, Math.cos(a) * d, r() * 6.28, () => {
      const pts = [0, 0, 0, -0.95, 0.1, -0.25, -0.35, 0.16, 0.05, -0.75, 0.08, 0.75, -0.2, 0.18, 0.45, 0, 0.02, 1.15, 0.2, 0.18, 0.45, 0.75, 0.08, 0.75, 0.35, 0.16, 0.05, 0.95, 0.1, -0.25].map((v) => v * s), nn = Array.from({ length: 10 }, () => [0, 1, 0]).flat();
      k.tris(pts, nn, Array.from({ length: 20 }, (_, q) => pts[Math.floor(q / 2) * 3 + (q % 2) * 2]!), [0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 5, 0, 5, 6, 0, 6, 7, 0, 7, 8, 0, 8, 9], { color: MAPLE[i % 5]!, kind: 'leaf', vary: 0.25 });
    }, lift, r() * 0.7 - 0.35);
  }
  return k.build();
}

/** Somebody sitting in a nest, or just thrown out of it. */
export interface Rider { x: number; z: number; mode: string }

export class Slings {
  readonly group = new Group();
  readonly solids: Solid[];
  private readonly trees: InstancedMesh;
  private readonly heaps: InstancedMesh;
  private readonly state: InstancedBufferAttribute;
  private readonly now = THROWS.map(() => ({ bend: IDLE, v: 0, sit: 0, away: 99, sx: 0, sz: 0, vx: 0, vz: 0 }));
  private readonly puffs = THROWS.map(() => 0);
  /** How high each heap stands. It is flat for a while after somebody has been in it. */
  private readonly high = THROWS.filter((t) => !t.pond).map(() => 1);

  static *grow(): Generator<void, Slings> { const tree = yield* slingShape(), heap = yield* heapShape(); yield; return new Slings(tree, heap); }
  constructor(shape = finish(slingShape()), heap = finish(heapShape())) {
    const n = THROWS.length, m = new Matrix4(), q = new Quaternion(), landings = THROWS.filter((t) => !t.pond);
    this.state = new InstancedBufferAttribute(new Float32Array(n * 4), 4); this.state.setUsage(DynamicDrawUsage);
    shape.setAttribute('aSling', this.state);
    this.trees = new InstancedMesh(shape, bendy(), n); this.trees.name = 'slings';
    // The root stands ahead of the nest, so the tree is bent back over whoever sits in it.
    const [back] = tipOf(LOADED), roots = THROWS.map((t) => [t.from[0] + Math.sin(t.yaw) * back, t.from[2] + Math.cos(t.yaw) * back] as const);
    THROWS.forEach((t, i) => { const [x, z] = roots[i]!; this.trees.setMatrixAt(i, m.compose(new Vector3(x, this.level(i, x, z), z), q.setFromAxisAngle(UP, t.yaw), new Vector3(1, 1, 1))); });
    this.heaps = new InstancedMesh(heap, paint({}, true), landings.length); this.heaps.name = 'leaf-heaps';
    landings.forEach((t, i) => this.heaps.setMatrixAt(i, m.compose(new Vector3(t.to[0], t.to[1] - 0.04, t.to[2]), q.setFromAxisAngle(UP, i * 1.9), new Vector3(1, 1, 1))));
    for (const mesh of [this.trees, this.heaps]) { mesh.frustumCulled = false; mesh.castShadow = mesh.receiveShadow = true; this.group.add(mesh); }
    this.solids = roots.map(([x, z]) => { const y = groundHeight(x, z); return { x, z, r: 0.16, y0: y - 0.5, y1: y + 2.2 }; });
    this.write();
  }
  /** The root sits so that the nest hangs exactly where the throw begins, even when the land is not quite level. */
  private level(i: number, x: number, z: number): number { return Math.min(THROWS[i]!.from[1] - NEST.down, groundHeight(x, z) + 0.12); }

  /** Everybody near enough to matter, you included. The trees follow what they see, so nobody has to send a word about them. */
  tick(dt: number, time: number, riders: readonly Rider[], eye: { x: number; z: number }): void {
    const sits = this.puffs.fill(0), gone = new Set<number>();
    for (const r of riders) {
      if (r.mode !== 'nest' && r.mode !== 'fling') continue;
      THROWS.forEach((t, i) => { const d = Math.hypot(t.from[0] - r.x, t.from[2] - r.z); if (r.mode === 'nest' && d < 1.6) sits[i] = 1; else if (r.mode === 'fling' && d < 14) gone.add(i); });
    }
    THROWS.forEach((t, i) => {
      const s = this.now[i]!;
      if (sits[i]) { s.sit += dt; s.away = 99; } else { if (s.sit > 0.4 || (gone.has(i) && s.away > 2)) s.away = 0; s.sit = 0; }
      s.away += dt;
      // Pulled down slowly, let go at once: a stiff spring with very little to stop it, then tired and back to waiting.
      const free = s.away < 1.5, goal = sits[i] ? IDLE + (LOADED - IDLE) * smoothstep(0, 1.05, s.sit) : free ? -0.12 : IDLE, hz = sits[i] ? 3 : free ? 2.1 : 0.45, damp = sits[i] ? 1 : free ? 0.13 : 0.9, w = hz * 6.283;
      for (let k = 0; k < 2; k++) { const h = Math.min(dt, 0.05) / 2; s.v += ((goal - s.bend) * w * w - 2 * damp * w * s.v) * h; s.bend += s.v * h; }
      // The nest swings after it.
      const push = free ? clamp(-s.v * 0.16, -1.2, 1.2) : 0, breeze = Math.sin(time * 0.9 + i * 1.7) * 0.05 * (sits[i] ? 0.2 : 1);
      s.vx += ((breeze - s.sx) * 22 - s.vx * 2.2) * dt; s.vz += ((push * 0.9 + breeze * 0.6 - s.sz) * 22 - s.vz * 2.2) * dt; s.sx += s.vx * dt; s.sz += s.vz * dt;
    });
    let moved = false;
    const people = riders;
    THROWS.filter((t) => !t.pond).forEach((t, i) => {
      const under = people.some((r) => Math.hypot(t.to[0] - r.x, t.to[2] - r.z) < 1.9 && r.mode !== 'fling'), was = this.high[i]!, now = this.high[i] = was + ((under ? 0.24 : 1) - was) * (1 - Math.exp(-(under ? 9 : 0.5) * dt));
      if (Math.abs(now - was) < 1e-4) return;
      moved = true;
      const wide = 1 + 0.3 * (1 - now);
      this.heaps.setMatrixAt(i, new Matrix4().compose(new Vector3(t.to[0], t.to[1] - 0.04, t.to[2]), new Quaternion().setFromAxisAngle(UP, i * 1.9), new Vector3(wide, now, wide)));
    });
    if (moved) this.heaps.instanceMatrix.needsUpdate = true;
    const near = THROWS.some((t) => Math.hypot(t.from[0] - eye.x, t.from[2] - eye.z) < 240 || Math.hypot(t.to[0] - eye.x, t.to[2] - eye.z) < 240);
    this.group.visible = near;
    if (near) this.write();
  }
  private write(): void {
    this.now.forEach((s, i) => this.state.setXYZW(i, s.bend, clamp(s.sx, -0.9, 0.9), clamp(s.sz, -0.9, 0.9), 0));
    this.state.needsUpdate = true;
  }
  static readonly windUp = WIND_UP;
}
