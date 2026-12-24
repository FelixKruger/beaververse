// Old Plonk: one log, an adze and an afternoon. He stands in when nobody else will, and he always gets thrown.
import { ready } from '../engine/ready.ts';
import { BufferGeometry, Group, Mesh, Object3D, Vector3 } from 'three';
import { hex, Kit } from '../engine/kit.ts';
import { clamp, lerp, noise3, rng, smoothstep } from '../engine/noise.ts';
import { Kind, paint } from '../engine/paint.ts';
import { tier } from '../engine/quality.ts';
import { finish } from '../engine/slices.ts';
import { blend, egg, limb, meshSdf, slab, smax, smin } from '../engine/sdf.ts';
import type { Sdf, V3 } from '../engine/sdf.ts';

const TAU = Math.PI * 2;
const OLD = hex('#8a6a4a'), WORN = hex('#c09363'), DEEP = hex('#4a3426'), INDIGO = hex('#3c4a86'), CREAM = hex('#dccba3'), INK = hex('#1c1a24');

/** A rounded form worked all over with a gouge: every stroke is a shallow hollow, and where two meet they leave a ridge. Also says which stroke a point belongs to and how near its ridge is. */
interface Hewn { d: Sdf; stroke(x: number, y: number, z: number): [id: number, ridge: number] }
function hewn(c: V3, r: V3, strokes: number, seed: number, hollow = 0.42, bite = 0.06): Hewn {
  const rand = rng(seed), gouge: V3[] = [];
  for (let i = 0; i < strokes; i++) {
    const y = clamp(1 - (2 * (i + 0.5)) / strokes + (rand() - 0.5) * 0.08, -1, 1), a = i * 2.39996 + (rand() - 0.5) * 0.45, s = Math.sqrt(1 - y * y), n: V3 = [s * Math.cos(a), y, s * Math.sin(a)];
    const far = Math.hypot(n[0] * r[0], n[1] * r[1], n[2] * r[2]) * (0.985 - rand() * bite) + hollow;
    gouge.push([c[0] + n[0] * far, c[1] + n[1] * far, c[2] + n[2] * far]);
  }
  const whole = egg(...c, r[0] * 1.03, r[1] * 1.03, r[2] * 1.03);
  return {
    d: (x, y, z) => { let m = whole(x, y, z); if (m > 0.12) return m; for (const g of gouge) m = smax(m, hollow - Math.hypot(x - g[0], y - g[1], z - g[2]), 0.004); return m; },
    stroke: (x, y, z) => { let a = -9, b = -9, id = 0; gouge.forEach((g, i) => { const d = hollow - Math.hypot(x - g[0], y - g[1], z - g[2]); if (d > a) { b = a; a = d; id = i; } else if (d > b) b = d; }); return [id, a - b]; },
  };
}

const HEAD_Y = 0.92, SHOULDER = 0.64;
const belly = hewn([0, 0.33, 0], [0.315, 0.32, 0.285], 58, 5), chest = hewn([0, 0.58, 0], [0.24, 0.24, 0.22], 44, 9), skull = hewn([0, HEAD_Y, 0], [0.255, 0.225, 0.23], 52, 23), muzzle = hewn([0, 0.865, 0.2], [0.125, 0.09, 0.1], 16, 31);
const wood: Sdf = (() => {
  const feet = blend(0.02, slab(0.15, 0.05, 0.08, 0.1, 0.055, 0.19, 0.03), slab(-0.15, 0.05, 0.08, 0.1, 0.055, 0.19, 0.03));
  // The saw went flat across the top, so a hat has somewhere to sit.
  return (x, y, z) => {
    let d = smin(smin(belly.d(x, y, z), chest.d(x, y, z), 0.04), skull.d(x, y, z), 0.022);
    d = smin(d, muzzle.d(x, y, z), 0.014);
    d = smin(d, feet(x, y, z), 0.02);
    d = smax(d, y - 1.105, 0.012);
    return smax(d, 0.004 - y, 0.01);
  };
})();
const slope = (f: Sdf, x: number, y: number, z: number): Vector3 => { const e = 0.004; return new Vector3(f(x + e, y, z) - f(x - e, y, z), f(x, y + e, z) - f(x, y - e, z), f(x, y, z + e) - f(x, y, z - e)).normalize(); };

/** The carved body, still unpainted by the sun. Pure, so it can be baked. */
export function sculptPlonk(fine: boolean): BufferGeometry {
  const geo = meshSdf(wood, {
    min: [-0.36, -0.02, -0.34], max: [0.36, 1.15, 0.36], cell: fine ? 0.0285 : 0.048, shade: 0.12,
    surf: (x, y) => [Kind.wood, 0.5 * smoothstep(0.3, 0.02, y + 0.1 * noise3(x * 9, y * 5, 2)), 0, 0],
    color: (x, y, z, _nx, ny, nz) => {
      const part = y > 0.755 ? (z > 0.17 && y < 0.95 ? muzzle : skull) : y > 0.5 ? chest : belly, [id, near] = part.stroke(x, y, z);
      const ridge = smoothstep(0.018, 0.002, near), tone = 0.78 + 0.4 * noise3(id * 3.7, 1, 4);
      let c = [0, 1, 2].map((i) => lerp(OLD[i]! * tone, WORN[i]! * 1.15, ridge * 0.55)) as V3;
      const to = (p: V3, k: number) => { c = [0, 1, 2].map((i) => lerp(c[i]!, p[i]!, clamp(k))) as V3; };
      // Paint: a waistcoat, long since weathered, worn through on every ridge.
      const flake = smoothstep(0.76, 0.66, noise3(x * 5 + 4, y * 5, z * 5)) * (1 - 0.38 * ridge);
      const lapel = 0.035 + Math.max(0, y - 0.42) * 0.34, coat = smoothstep(0.2, 0.24, y) * smoothstep(0.735, 0.71, y) * (nz > 0 ? smoothstep(lapel - 0.012, lapel + 0.012, Math.abs(x)) : 1);
      to(INDIGO, coat * flake * 0.95);
      if (y > 0.24 && y < 0.73 && nz > 0) to(CREAM, (1 - smoothstep(lapel - 0.012, lapel + 0.012, Math.abs(x))) * flake * 0.7);
      if (part === muzzle) to(CREAM, flake * 0.75);
      if (y > 1.09) to(WORN, 0.7 * (0.6 + 0.4 * Math.sin(Math.hypot(x + 0.03, z) * 130)));
      to(DEEP, smoothstep(0.12, 0.0, y) * 0.55 + (ny < -0.5 ? 0.3 : 0));
      return c;
    },
  });
  // Grain runs up the log. The seam falls down his back, under the tail.
  const p = geo.getAttribute('position'), uv = geo.getAttribute('uv');
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getY(i) * 1.6, Math.atan2(p.getX(i), p.getZ(i)) * 0.62);
  return geo;
}

/** Lay a flat shape on the front of him, like paint from a brush. */
function brush(kit: Kit, cx: number, cy: number, outline: (a: number) => [number, number], color: V3, lift: number, sides = 18): void {
  const at = (x: number, y: number): [V3, Vector3] => { let z = 0.42; for (let i = 0; i < 40; i++) { const d = wood(x, y, z); if (d < 0.0008) break; z -= d * 0.7; } const n = slope(wood, x, y, z); return [[x + n.x * lift, y + n.y * lift, z + n.z * lift], n]; };
  const pos: number[] = [], nrm: number[] = [], uv: number[] = [], idx: number[] = [];
  const put = (x: number, y: number) => { const [p, n] = at(x, y); pos.push(...p); nrm.push(n.x, n.y, n.z); uv.push(y, x); };
  put(cx, cy);
  for (const k of [0.5, 1]) for (let i = 0; i < sides; i++) { const [x, y] = outline((i / sides) * TAU); put(cx + x * k, cy + y * k); }
  for (let i = 0; i < sides; i++) { const j = (i + 1) % sides; idx.push(0, 1 + i, 1 + j, 1 + i, 1 + sides + i, 1 + j, 1 + j, 1 + sides + i, 1 + sides + j); }
  kit.tris(pos, nrm, uv, idx, { color, kind: 'plain', vary: 0 });
}

function face(kit: Kit): void {
  const round = (rx: number, ry: number) => (a: number): [number, number] => [Math.cos(a) * rx, Math.sin(a) * ry];
  // One eye was painted on a better day than the other.
  for (const [x, y, r, px, py] of [[0.095, 0.967, 0.05, -0.012, -0.004], [-0.098, 0.955, 0.042, 0.017, 0.007]] as const) {
    brush(kit, x, y, round(r, r * 1.08), CREAM, 0.004);
    brush(kit, x + px, y + py, round(r * 0.52, r * 0.56), INK, 0.0065, 12);
    brush(kit, x + px + 0.008, y + py + 0.009, round(0.0065, 0.0065), hex('#f4ead0'), 0.009, 7);
  }
  // Eyebrows: two proud swipes that do not agree with each other.
  const swipe = (long: number, thick: number, tilt: number) => (a: number): [number, number] => { const x = Math.cos(a) * long, y = Math.sin(a) * thick * (1 - 0.35 * Math.cos(a)); return [x * Math.cos(tilt) - y * Math.sin(tilt), x * Math.sin(tilt) + y * Math.cos(tilt)]; };
  brush(kit, 0.1, 1.05, swipe(0.066, 0.0165, 0.30), INK, 0.006);
  brush(kit, -0.105, 1.028, swipe(0.062, 0.0185, 0.10), INK, 0.006);
  kit.block(0, 0.905, 0.302, 0.105, 0.06, 0.05, { color: '#33211a', kind: 'wood', vary: 0 }, 0.018, 0.006);
  brush(kit, 0, 0.824, (a) => { const x = Math.cos(a) * 0.075; return [x, x * x * 6 + Math.sin(a) * 0.006 - 0.01]; }, INK, 0.004);
  // One wide tooth on a dowel. The other went in the pond.
  kit.block(0.014, 0.785, 0.286, 0.048, 0.07, 0.024, { color: '#d99a52', kind: 'wood', vary: 0 }, 0.007, 0.003);
  kit.log([0.014, 0.8, 0.27], [0.014, 0.8, 0.304], 0.008, 0.008, { color: '#5b3a25', kind: 'wood' }, 7);
}

function hardware(kit: Kit, fine: boolean): void {
  const around = (a: number, y: number, lift: number): [V3, Vector3] => { let r = 0.5; for (let i = 0; i < 40; i++) { const d = wood(Math.sin(a) * r, y, Math.cos(a) * r); if (d < 0.0008) break; r -= d * 0.7; } const n = slope(wood, Math.sin(a) * r, y, Math.cos(a) * r); return [[Math.sin(a) * r + n.x * lift, y + n.y * lift, Math.cos(a) * r + n.z * lift], n]; };
  // The crack, from the collar down past the belt.
  const steps = fine ? 26 : 12, pos: number[] = [], nrm: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps, y = lerp(0.72, 0.15, t), a = -0.62 + 0.13 * (noise3(t * 9, 3, 1) - 0.5) + 0.05 * Math.sin(t * 7), w = (0.058 * Math.sin(Math.PI * Math.pow(t, 0.75)) + 0.004) * (0.75 + 0.5 * noise3(t * 14, 8, 2));
    for (const s of [-1, 1]) { const [p, n] = around(a + s * w, y, 0.0045); pos.push(...p); nrm.push(n.x, n.y, n.z); uv.push(y, a); }
    if (i < steps) { const o = i * 2; idx.push(o, o + 2, o + 1, o + 1, o + 2, o + 3); }
  }
  kit.tris(pos, nrm, uv, idx, { color: '#150d0a', kind: 'plain', vary: 0 });
  // The strap someone mended him with, nailed on and rather too long.
  const strap = { color: '#5a3520', kind: 'skin' as const, vary: 0 }, n = fine ? 36 : 20;
  const sp: number[] = [], sn: number[] = [], su: number[] = [], si: number[] = [];
  for (let i = 0; i <= n; i++) {
    const a = -0.95 + (i / n) * (TAU + 0.35), y = 0.46 + 0.022 * Math.sin(a + 0.6), up = i > n * 0.95 ? 0.017 : 0.010;
    for (const [dy, h] of [[-0.034, -0.004], [-0.028, up], [0.028, up], [0.034, -0.004]] as const) { const [p, q] = around(a, y + dy, h); sp.push(...p); sn.push(q.x, q.y, q.z); su.push(a * 0.3, dy); }
    if (i < n) for (let j = 0; j < 3; j++) { const o = i * 4 + j; si.push(o, o + 4, o + 1, o + 1, o + 4, o + 5); }
  }
  kit.tris(sp, sn, su, si, strap);
  for (const [a, dy] of [[-0.88, 0], [-0.38, 0.012], [-0.38, -0.012], [-0.76, 0.004], [0.5, 0], [1.9, 0], [3.6, 0]] as const) { const [p, q] = around(a, 0.46 + 0.022 * Math.sin(a + 0.6) + dy, 0.012); kit.log(p, [p[0] + q.x * 0.013, p[1] + q.y * 0.013, p[2] + q.z * 0.013], 0.0125, 0.009, { color: '#c08a3a', kind: 'brass', vary: 0.05 }, 7); }
  // Three pegs for buttons. The middle one is a replacement.
  [[0.63, '#5b3a25'], [0.535, '#d9b06f'], [0.345, '#5b3a25']].forEach(([y, c], i) => { const [p, q] = around(0.02 * (i - 1), y as number, -0.004); kit.log(p, [p[0] + q.x * 0.026, p[1] + q.y * 0.026, p[2] + q.z * 0.026], 0.021, 0.018, { color: c as string, kind: 'wood', vary: 0.05 }, 9); });
  // Ears: two slices of branch, pegged on.
  for (const s of [1, -1]) kit.at(0.2 * s, 1.045 - (s < 0 ? 0.012 : 0), -0.02, 0.35 * s, () => { kit.log([0, 0, -0.026], [0, 0, 0.026], 0.07, 0.066, { color: '#6a4a36', kind: 'bark' }, fine ? 12 : 8); kit.log([0, -0.004, 0.02], [0, -0.004, 0.042], 0.014, 0.012, { color: '#4a2f1f', kind: 'wood' }, 6); }, 0, -0.25 * s);
  // The peg in his bottom. It fits a hole in the stump and nothing else.
  kit.log([0, 0.03, -0.02], [0.006, -0.2, -0.016], 0.062, 0.046, { color: '#b98a55', kind: 'wood', vary: 0.04 }, fine ? 12 : 7);
  // Axle for the arms.
  kit.log([-0.315, SHOULDER, 0], [0.315, SHOULDER, 0], 0.03, 0.03, { color: '#6b4630', kind: 'wood' }, 9);
}

/** An arm split from a plank: shoulder at the origin, mitten at the bottom, three saw cuts for fingers. */
function armShape(side: number, fine: boolean): BufferGeometry {
  const f: Sdf = (() => {
    const blank = blend(0.03, slab(0, 0, 0, 0.03, 0.062, 0.062, 0.02), limb([0, -0.02, 0], [0.012 * side, -0.24, 0.02], 0.05, 0.036), slab(0.014 * side, -0.33, 0.026, 0.027, 0.075, 0.06, 0.02));
    return (x, y, z) => { let d = blank(x, y, z); for (const k of [-0.03, 0, 0.03]) d = smax(d, -slab(0.014 * side, -0.385, 0.026 + k, 0.06, 0.045, 0.0055, 0.003)(x, y, z), 0.004); return smax(d, Math.abs(x) - 0.036, 0.008); };
  })();
  const g = meshSdf(f, { min: [-0.09, -0.44, -0.1], max: [0.1, 0.09, 0.12], cell: fine ? 0.02 : 0.032, shade: 0.04, surf: () => [Kind.wood, 0, 0, 0], color: (x, y, z, nx) => { const t = 0.8 + 0.3 * noise3(y * 9, z * 14, side), k = smoothstep(0.5, 0.95, 1 - Math.abs(nx)); return [0, 1, 2].map((i) => lerp(OLD[i]! * t, WORN[i]!, k * 0.55) * (1 - 0.25 * smoothstep(-0.3, -0.4, y) * Math.abs(x) * 10)) as V3; } });
  const p = g.getAttribute('position'), uv = g.getAttribute('uv');
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getY(i), p.getZ(i) + p.getX(i) * 0.4);
  return g;
}

/** The tail is a shingle on a leather hinge, scored with a saw. */
function tailShape(): BufferGeometry {
  const k = new Kit(77), plank = { color: '#6e4a38', kind: 'wood' as const, vary: 0.08 };
  const half = (t: number) => 0.075 + 0.105 * smoothstep(0, 0.55, t) - 0.07 * smoothstep(0.75, 1, t);
  const steps = 8;
  for (let i = 0; i < steps; i++) { const t = (i + 0.5) / steps; k.block(0, -0.01 * Math.sin(t * 2.4), -t * 0.5 - 0.03, half(t) * 2, 0.036 - 0.01 * t, 0.5 / steps + 0.012, { ...plank, vary: 0 }, 0.007, 0.001); }
  // Saw cuts, corner to corner, both ways.
  for (let i = -3; i <= 4; i++) for (const lean of [0.8, -0.8]) {
    const z = (x: number) => -0.26 + i * 0.095 + lean * x, onTail = (x: number) => { const t = (-z(x) - 0.03) / 0.5; return t > 0.04 && t < 0.97 && Math.abs(x) < half(t) - 0.012; };
    const xs = Array.from({ length: 13 }, (_, q) => lerp(-0.15, 0.15, q / 12)).filter(onTail), a = xs[0], b = xs[xs.length - 1];
    if (a !== undefined && b !== undefined && b > a) k.tube([[a, 0.013, z(a)], [b, 0.013, z(b)]], 0.0055, { color: '#2c1a13', kind: 'plain', vary: 0 }, 4, false);
  }
  for (const x of [-0.045, 0.045]) k.beam([x, 0.018, 0.03], [x, 0.022, -0.1], 0.034, 0.012, { color: '#4a2b1a', kind: 'skin', vary: 0.05 }, 0.004, 0.001);
  return k.build();
}

const near = (from: number, to: number) => from + Math.atan2(Math.sin(to - from), Math.cos(to - from));

export interface PlonkState {
  flying: boolean;
  judging?: boolean;
  /** How fast he tumbles while flying. 2 is a turn a second. */
  spin: number;
  /** 0 standing on his stump, 1 floating face down. */
  bob: number;
}

export const makePlonk = () => finish(plonkSteps());
export function* plonkSteps(): Generator<void, { group: Group; crown: Object3D; lift(amount: number): void; update(dt: number, state: PlonkState): void }> {
  const fine = tier === 'high', group = new Group(), body = new Object3D(), crown = new Object3D(), mat = paint({ local: true });
  const solid = (g: BufferGeometry, to: Object3D): Mesh => { const m = new Mesh(g, mat); m.castShadow = m.receiveShadow = true; to.add(m); return m; };
  group.name = 'Old Plonk';
  group.add(body);
  const MIDDLE = 0.55, inner = new Object3D();
  inner.position.y = -MIDDLE;
  body.position.y = MIDDLE;
  body.add(inner);
  const kit = new Kit(41);
  kit.add(ready('plonk', () => sculptPlonk(fine)));
  yield;
  face(kit);
  yield;
  hardware(kit, fine);
  yield;
  solid(kit.build(), inner);
  yield;
  const arms: { m: Mesh; a: number; v: number }[] = [];
  for (const s of [1, -1] as const) { const m = solid(armShape(s, fine), inner); m.position.set(0.292 * s, SHOULDER, 0); arms.push({ m, a: 0.1 * s, v: 0 }); yield; }
  const tail = solid(tailShape(), inner);
  tail.position.set(0, 0.2, -0.255);
  crown.position.set(0, 1.105, 0);
  crown.rotation.z = -0.04;
  inner.add(crown);

  let turn = 0, float = 0, rock = 0, rockV = 0, hinge = 0, hingeV = 0, time = 0, was = false, wasTurn = 0;
  const update = (dt: number, state: PlonkState): void => {
    dt = Math.min(0.05, dt); time += dt;
    if (state.judging) turn *= Math.exp(-9 * dt);
    else if (state.flying) turn -= state.spin * 0.5 * TAU * dt;
    else {
      // However he comes down, he ends up face down in the water or bolt upright on his peg.
      const goal = near(turn, state.bob > 0.5 ? Math.PI / 2 : 0);
      turn += (goal - turn) * (1 - Math.exp(-(state.bob > 0.5 ? 9 : 5) * dt));
    }
    if (was && !state.flying) rockV += state.judging ? 1 : 5;
    was = state.flying;
    float += ((state.flying ? 0 : state.bob) - float) * (1 - Math.exp(-(state.bob > 0.5 ? 12 : 4) * dt));
    rockV += (-rock * 95 - rockV * 2.6) * dt; rock += rockV * dt;
    const swell = Math.sin(time * 1.7) * float;
    body.position.y = MIDDLE - 0.42 * float + 0.16 * Math.sin(Math.PI * clamp(float)) * (state.bob > 0.5 ? 0 : 1);
    body.rotation.set(turn + 0.05 * swell, 0, rock * 0.35 + 0.10 * Math.sin(time * 1.1) * float);
    const rate = (turn - wasTurn) / dt; wasTurn = turn;
    // The arms are loose on their axle. In the air they go round like a whirligig; at rest they just hang.
    arms.forEach((arm, i) => {
      const s = i ? -1 : 1, drive = state.flying ? (s * (11 + state.spin * 2.5) - arm.v) * 7 : -Math.sin(arm.a + (state.bob > 0.5 ? turn : 0)) * 46 - arm.v * 2.1 + (state.bob > 0.5 ? Math.sin(time * 2 + s) * 2 : 0);
      arm.v += drive * dt; arm.a += arm.v * dt;
      arm.m.rotation.set(arm.a, 0, s * (0.09 + 0.03 * Math.abs(Math.sin(arm.a))));
    });
    hingeV += ((state.flying ? 0.7 : -0.42 + 0.35 * float) - hinge) * 120 * dt - hingeV * 4.5 * dt - rate * dt * 9; hinge = clamp(hinge + hingeV * dt, -1.1, 1.2);
    if (Math.abs(hinge) > 1.09) hingeV *= -0.4;
    tail.rotation.x = hinge;
  };
  update(0.016, { flying: false, spin: 0, bob: 0 });
  return { group, crown, update, lift(amount) {
    for (const arm of arms) arm.m.rotation.x = -Math.PI * (0.46 + amount * 0.49);
  } };
}
