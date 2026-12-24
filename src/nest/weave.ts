// The nest in the top of the great tree: a few hundred sticks laid the way birds lay them, a lip of moss, white down where the river
// runs over the edge, and a perch wide enough for friends. Measured from the point where the middle of the valley lies.
import { BufferAttribute, BufferGeometry } from 'three';
import { curve, hex, Kit, mixHex, sag, WOOD } from '../engine/kit.ts';
import type { Look } from '../engine/kit.ts';
import { clamp, fbm, lerp, noise3, smoothstep } from '../engine/noise.ts';
import { tier } from '../engine/quality.ts';
import type { V3 } from '../engine/sdf.ts';
import { DAM, damPoint, groundHeight } from '../../shared/plan.ts';
import { HEART, HOLLOW, LIP, NAN, NEST, PERCH, SCALE } from '../../shared/nest.ts';

const TAU = Math.PI * 2, LOW = tier === 'low';
const at = (a: number, r: number, y: number): V3 => [Math.sin(a) * r, y, Math.cos(a) * r];
const STICKS: Look[] = [
  { color: '#8f6b47', kind: 'wood', vary: 0.2 }, { color: '#6f5239', kind: 'bark', vary: 0.18, moss: 0.2 }, { color: '#a98a60', kind: 'wood', vary: 0.2 },
  { color: '#b9a583', kind: 'wood', vary: 0.14 }, { color: '#7c4f34', kind: 'wood', vary: 0.18 },
];
const DARK: Look = { color: '#3c2c20', kind: 'bark', vary: 0.05 };
const DOWN = '#f3ead9';

/** How far the land reaches in this direction, in nest metres. To the north, past the town's lake, it goes on right up to the moss. */
export function landEdge(a: number): number {
  const s = Math.abs(Math.sin(a)), c = Math.cos(a), south = (704 - HEART[2]) / SCALE, side = 384 / SCALE;
  if (c < -(HEART[2] + 40) / SCALE / HOLLOW) return HOLLOW - 0.01;
  return Math.min(HOLLOW - 0.01, side / Math.max(s, 1e-4), c > 0 ? south / Math.max(c, 1e-4) : Infinity);
}
/** How high the land is where it ends. */
const landEnd = (a: number, edge: number): number => { const x = HEART[0] + Math.sin(a) * edge * SCALE, z = HEART[2] + Math.cos(a) * edge * SCALE, k = Math.min(1, 372 / Math.max(1, Math.abs(x))); return clamp(groundHeight(x * k, Math.min(z, 690)) / SCALE, -0.05, 0.34); };

/** Sticks laid round and round, each a little askew, from the bottom of the cup to its brim. */
function* cup(kit: Kit): Generator<void> {
  kit.turned([[0.2, -0.98], [1.5, -0.95], [2.15, -0.7], [2.52, -0.38], [2.62, -0.24], [PERCH.to - 0.02, PERCH.y - 0.055], [PERCH.from - 0.02, PERCH.y - 0.055], [HOLLOW + 0.13, PERCH.y - 0.02], [HOLLOW + 0.1, -0.02], [HOLLOW + 0.03, -0.06], [HOLLOW - 0.01, -0.3], [HOLLOW - 0.2, -0.44], [0.1, -0.46]], DARK, LOW ? 30 : 44);
  const n = LOW ? 120 : 250;
  for (let i = 0; i < n; i++) {
    const u = kit.r(), low = Math.pow(u, 0.8), y0 = lerp(-0.86, 0.0, low), r0 = lerp(1.85, PERCH.to + 0.06, Math.pow(low, 0.62)) + kit.r(-0.05, 0.12), a0 = kit.r(0, TAU), long = kit.r(0.42, 1.12), rise = kit.r(-0.11, 0.13), out = kit.r(-0.09, 0.14), w = kit.r(0.012, 0.034), pts: V3[] = [];
    // The ends of a stick stand off the curve, because a stick would rather be straight.
    for (let k = 0; k <= 6; k++) { const t = (k / 6) * 2 - 1; pts.push(at(a0 + (t * long) / 2, r0 + out * t + 0.13 * long * long * t * t, y0 + rise * t + 0.012 * Math.sin(k * 2.3 + i))); }
    kit.tube(pts, (t) => w * (1.15 - 0.55 * t), STICKS[Math.floor(kit.r(0, 5))]!, LOW ? 4 : 5);
    if (i % 40 === 39) yield;
  }
  // The ones nobody could bend stick out all round. From the valley their tips stand over the hills like the bare branches of a bigger wood.
  for (let i = 0; i < (LOW ? 26 : 46); i++) {
    const a = kit.r(0, TAU), y = kit.r(-0.5, -0.02), r = lerp(2.2, 2.6, smoothstep(-0.5, 0, y)), long = kit.r(0.5, 1.15), side = kit.r(-0.5, 0.5), up = kit.r(0.02, 0.5), w = kit.r(0.012, 0.03);
    const p = at(a, r - 0.4, y - 0.05), q = at(a + side * 0.3, r + long * 0.5, y + up * 0.42), e = at(a + side * 0.52, r + long, y + up);
    kit.tube(curve([p, q, e], 3), (t) => w * (1.1 - 0.75 * t), STICKS[i % 5]!, 4);
    if (i % 3 === 0) kit.tube(curve([q, [lerp(q[0], e[0], 0.5) + kit.r(-0.1, 0.1), q[1] + up * 0.5 + 0.12, lerp(q[2], e[2], 0.5) + kit.r(-0.1, 0.1)]], 3), (t) => w * 0.55 * (1 - 0.7 * t), STICKS[(i + 1) % 5]!, 4);
  }
}
/** Where feet go: a mat of short sticks, criss-cross, pressed flat by a long time of sitting. */
function* perch(kit: Kit): Generator<void> {
  let n = 0;
  for (let r = PERCH.from + 0.05; r < PERCH.to; r += 0.15) {
    const segs = LOW ? 36 : 56, pts: V3[] = [], off = kit.r(0, 9), w = kit.r(0.034, 0.05);
    for (let i = 0; i <= segs; i++) { const a = (i / segs) * TAU; pts.push(at(a, r + 0.035 * Math.sin(a * 5 + off) + 0.02 * noise3(a * 4, n, 1), PERCH.y - w - 0.012 + 0.012 * Math.sin(a * 13 + n))); }
    pts[segs] = pts[0]!; n++;
    kit.tube(pts, w, STICKS[[1, 4, 1, 0][n % 4]!]!, 5, false);
  }
  yield;
  const many = LOW ? 210 : 460;
  for (let i = 0; i < many; i++) {
    const r = lerp(PERCH.from + 0.02, PERCH.to - 0.02, Math.pow(kit.r(), 0.85)), a = kit.r(0, TAU), long = kit.r(0.24, 0.66), skew = kit.r(-1, 1) ** 3 * 1.35, w = kit.r(0.011, 0.024), top = kit.r(-0.02, 0.004), pts: V3[] = [];
    for (let k = 0; k <= 4; k++) { const t = (k / 4 - 0.5) * long, q = r + Math.sin(skew) * t; pts.push(at(a + (Math.cos(skew) * t) / Math.max(q, 0.8), clamp(q, PERCH.from - 0.03, PERCH.to + 0.12) + 0.05 * long * (k / 2 - 1) ** 2, PERCH.y + top - w * 0.6 + 0.01 * Math.sin(k * 1.7 + i))); }
    kit.tube(pts, (t) => w * (1.1 - 0.4 * t), STICKS[Math.floor(kit.r(0, 5))]!, 4);
    if (i % 60 === 59) yield;
  }
  // Dry grass and a leaf or two between them.
  for (let i = 0; i < (LOW ? 40 : 110); i++) { const r = kit.r(PERCH.from, PERCH.to), a = kit.r(0, TAU), b = a + kit.r(-0.22, 0.22), q = r + kit.r(-0.16, 0.16); kit.tube([at(a, r, PERCH.y + 0.004), at((a + b) / 2, (r + q) / 2, PERCH.y + kit.r(0.01, 0.05)), at(b, q, PERCH.y + 0.003)], 0.005, { color: '#c9b56f', kind: 'wood', vary: 0.2 }, 3, false); }
}

/** Moss that holds the land from outside, and white down at the south end, where the river falls into it. */
function moss(kit: Kit): void {
  const around = LOW ? 96 : 180, out = LOW ? 10 : 18, pos: number[] = [], nrm: number[] = [], uv: number[] = [], col: number[] = [], idx: number[] = [], row = around + 1;
  const tones = [hex('#33471f'), hex('#5f6f2c'), hex('#86793a'), hex('#46563a')], white = hex(DOWN), rows: { edge: number; high: number; open: number }[] = [];
  for (let i = 0; i <= around; i++) { const a = (i / around) * TAU - Math.PI, edge = landEdge(a), open = smoothstep(0.98, 0.62, Math.abs(a)); rows.push({ edge: edge - 0.02 - 0.05 * open, high: landEnd(a, edge), open }); }
  const heightAt = (q: (typeof rows)[number], a: number, u: number): number => {
    const r = lerp(q.edge, HOLLOW + 0.16, u), x = Math.sin(a) * r, z = Math.cos(a) * r, lump = fbm(x * 5 + 3, z * 5, 2, 3) - 0.5, fine = noise3(x * 24, z * 24, 5) - 0.5;
    const held = lerp(q.high - 0.012, 0.02, smoothstep(0, 0.62, u)) + (lump * 0.13 + fine * 0.016) * smoothstep(0, 0.25, u) * (1 - 0.7 * smoothstep(0.8, 1, u)) - 0.08 * smoothstep(0.88, 1, u);
    const down = lerp(-0.31, -0.2, smoothstep(0, 0.35, u)) + 0.26 * smoothstep(0.42, 0.95, u) + lump * 0.09 + fine * 0.014;
    return lerp(held, down, q.open);
  };
  for (let j = 0; j <= out; j++) for (let i = 0; i <= around; i++) {
    const q = rows[i]!, a = (i / around) * TAU - Math.PI, u = j / out, r = lerp(q.edge, HOLLOW + 0.16, u), h = heightAt(q, a, u), x = Math.sin(a) * r, z = Math.cos(a) * r, k = noise3(x * 3.2, z * 3.2, 9) * 3, t0 = tones[Math.floor(k)]!, t1 = tones[Math.min(3, Math.floor(k) + 1)]!, f = k % 1, shade = 0.62 + 0.6 * noise3(x * 21, z * 21, 1) + (h - 0.0) * 0.8;
    pos.push(x, h, z); nrm.push(0, 0, 0); uv.push(a * 2, r); col.push(...[0, 1, 2].map((m) => lerp(lerp(t0[m]!, t1[m]!, f) * shade, white[m]! * (0.84 + 0.2 * shade), q.open)));
  }
  for (let j = 0; j < out; j++) for (let i = 0; i < around; i++) { const o = j * row + i; idx.push(o, o + row, o + 1, o + 1, o + row, o + row + 1); }
  for (let t = 0; t < idx.length; t += 3) {
    const [p, q, r] = [idx[t]! * 3, idx[t + 1]! * 3, idx[t + 2]! * 3], ux = pos[q]! - pos[p]!, uy = pos[q + 1]! - pos[p + 1]!, uz = pos[q + 2]! - pos[p + 2]!, vx = pos[r]! - pos[p]!, vy = pos[r + 1]! - pos[p + 1]!, vz = pos[r + 2]! - pos[p + 2]!;
    const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx], s = n[1]! < 0 ? -1 : 1;
    for (const o of [p, q, r]) for (let m = 0; m < 3; m++) nrm[o + m]! += n[m]! * s;
  }
  for (let j = 0; j <= out; j++) for (let m = 0; m < 3; m++) { const p = j * row * 3 + m, q = (j * row + around) * 3 + m, v = nrm[p]! + nrm[q]!; nrm[p] = v; nrm[q] = v; }
  for (let i = 0; i < nrm.length; i += 3) { const l = Math.hypot(nrm[i]!, nrm[i + 1]!, nrm[i + 2]!) || 1; nrm[i]! /= l; nrm[i + 1]! /= l; nrm[i + 2]! /= l; }
  kit.tris(pos, nrm, uv, idx, { color: '#ffffff', kind: 'plain', moss: 0.42 }, col);
  // Down: white, soft and piled up where the river falls. From the valley it is the sea of cloud under the end of the world.
  for (let i = 0; i < (LOW ? 34 : 78); i++) { const a = kit.r(-0.98, 0.98), edge = landEdge(a), r = lerp(edge + 0.02, HOLLOW + 0.02, Math.pow(kit.r(), 0.8)), s = kit.r(0.045, 0.125), y = lerp(-0.3, -0.12, smoothstep(edge, HOLLOW, r)); kit.rock(Math.sin(a) * r, y, Math.cos(a) * r, s * 1.15, s * 0.72, s, { color: mixHex('#f6efe2', '#f3d9cf', kit.r(0, 0.7)).map((v) => v * 1.45) as V3, kind: 'plain', vary: 0.03 }, LOW ? 5 : 7); }
  // And small green things that grow in moss.
  for (let i = 0; i < (LOW ? 110 : 330); i++) {
    const side = kit.r() < 0.5 ? 1 : -1, a = side * kit.r(1.02, 2.45), edge = landEdge(a), u = kit.r(0.06, 0.94), r = lerp(edge, HOLLOW + 0.1, u), k = Math.min(around - 1, Math.max(0, Math.round(((a + Math.PI) / TAU) * around))), j = Math.round(u * out), y = pos[(j * row + k) * 3 + 1]!;
    if (r - edge < 0.01) continue;
    const x = Math.sin(a) * r, z = Math.cos(a) * r, tall = kit.r(0.025, 0.075), c = mixHex('#5f7f2c', '#b4a83f', kit.r());
    for (let b = 0; b < 3; b++) { const q = kit.r(0, TAU), l = tall * kit.r(0.6, 1), w = 0.0055, dx = Math.cos(q), dz = Math.sin(q); kit.tris([x - dz * w, y - 0.004, z + dx * w, x + dz * w, y - 0.004, z - dx * w, x + dx * l * 0.45, y + l, z + dz * l * 0.45], [0, 1, 0, 0, 1, 0, 0, 1, 0], [0, 0, 1, 0, 0.5, 1], [0, 1, 2], { color: c, kind: 'leaf', vary: 0.12 }); }
  }
}
/** One small curled feather, lying wherever it landed. */
function feather(kit: Kit, x: number, y: number, z: number, yaw: number, s: number, tilt: number): void {
  kit.at(x, y, z, yaw, () => {
    const pos: number[] = [], nrm: number[] = [], uv: number[] = [], idx: number[] = [], n = 7;
    for (let i = 0; i <= n; i++) { const t = i / n, w = 0.24 * Math.sin(Math.PI * Math.pow(t, 0.7)) + 0.012, up = 0.34 * t * t; for (const k of [-1, 0, 1]) { pos.push(k * w, up + Math.abs(k) * 0.05, t); nrm.push(-k * 0.3, 0.95, -0.4 * t); uv.push(t, k); } }
    for (let i = 0; i < n; i++) for (const k of [0, 1]) { const o = i * 3 + k; idx.push(o, o + 3, o + 1, o + 1, o + 3, o + 4); }
    kit.tris(pos, nrm, uv, idx, { color: DOWN, kind: 'cloth', vary: 0.05 });
    kit.tube([[0, 0.004, -0.16], [0, 0.012, 0.1], [0, 0.35 * 0.36 + 0.012, 0.6], [0, 0.345, 0.97]], (t) => 0.014 * (1.1 - t), { color: '#d8cbb2', kind: 'skin' }, 4, false);
  }, tilt, 0, s);
}
function feathers(kit: Kit): void {
  for (let i = 0; i < (LOW ? 46 : 96); i++) {
    const south = i % 3 !== 0, a = south ? kit.r(-0.95, 0.95) : kit.r(0, TAU), edge = landEdge(a), r = south ? lerp(edge + 0.03, HOLLOW + 0.1, kit.r()) : kit.r(HOLLOW - 0.06, PERCH.to), y = r > PERCH.from ? PERCH.y + 0.012 : south ? lerp(-0.22, 0.02, smoothstep(edge, HOLLOW + 0.06, r)) : 0.05;
    feather(kit, Math.sin(a) * r, y, Math.cos(a) * r, kit.r(0, TAU), kit.r(0.07, 0.19), kit.r(-0.35, 0.05));
  }
}

/** What an old lady needs who sits in one place for a very long time. */
export function things(kit: Kit): void {
  const seat = at(NAN.a, NAN.r + 0.06, PERCH.y), by = (da: number, r: number, y = PERCH.y): V3 => at(NAN.a + da, r, y);
  // Her stool, one leg propped with a biscuit tin lid.
  kit.log([seat[0], seat[1], seat[2]], [seat[0], seat[1] + 0.1, seat[2]], 0.16, 0.18, { color: WOOD.oak, kind: 'bark', moss: 0.3 }, 12);
  // Red wool, a basket of it. The thread starts here.
  const wool = by(0.27, NAN.r + 0.26);
  kit.turned([[0.13, 0], [0.18, 0.09], [0.19, 0.15], [0.165, 0.15], [0.14, 0.05], [0.0, 0.045]], STICKS[2]!, 14, ...wool);
  for (const [dx, dz, y, r, c] of [[0.02, 0.0, 0.15, 0.105, '#c22d2a'], [-0.09, 0.05, 0.17, 0.07, '#d7a13a'], [0.08, -0.07, 0.16, 0.066, '#5f7f73']] as const) {
    kit.rock(wool[0] + dx, wool[1] + y, wool[2] + dz, r, r, r, { color: c, kind: 'cloth', vary: 0.02 }, 6);
    for (let i = 0; i < 5; i++) { const pts: V3[] = [], t = i * 0.63, lean = 0.5 + i * 0.4; for (let k = 0; k <= 12; k++) { const q = (k / 12) * TAU, p: V3 = [Math.cos(q), Math.sin(q) * Math.cos(lean), Math.sin(q) * Math.sin(lean)], cx = p[0] * Math.cos(t) - p[2] * Math.sin(t), cz = p[0] * Math.sin(t) + p[2] * Math.cos(t); pts.push([wool[0] + dx + cx * r * 1.0, wool[1] + y + p[1] * r * 1.0, wool[2] + dz + cz * r * 1.0]); } kit.tube(pts, 0.009, { color: c, kind: 'cloth', vary: 0.1 }, 4, false); }
  }
  // Tea. Where the clouds come from.
  const tea = by(-0.25, HOLLOW + 0.33);
  kit.turned([[0.0, 0], [0.12, 0.005], [0.13, 0.02], [0.05, 0.02]], { color: '#e9dcc2', kind: 'skin', vary: 0.02 }, 18, ...tea);
  kit.turned([[0.035, 0.02], [0.062, 0.035], [0.08, 0.075], [0.086, 0.115], [0.079, 0.115], [0.07, 0.07], [0.0, 0.05]], { color: '#e9dcc2', kind: 'skin', vary: 0.02 }, 18, ...tea);
  kit.turned([[0.0, 0.098], [0.077, 0.099]].reverse() as [number, number][], { color: '#7a3d17', kind: 'wet', vary: 0.02 }, 16, ...tea);
  kit.tube([[tea[0] + 0.078, tea[1] + 0.1, tea[2]], [tea[0] + 0.122, tea[1] + 0.09, tea[2]], [tea[0] + 0.12, tea[1] + 0.055, tea[2]], [tea[0] + 0.07, tea[1] + 0.045, tea[2]]], 0.009, { color: '#e9dcc2', kind: 'skin', vary: 0.02 }, 6);
  // The biscuit tin, open, with a lid that no longer fits.
  const tin = by(-0.46, HOLLOW + 0.52);
  kit.turned([[0.0, 0], [0.13, 0], [0.13, 0.11], [0.121, 0.11], [0.121, 0.03], [0, 0.03]], { color: '#4e6f86', kind: 'brass', vary: 0.03 }, 18, ...tin);
  for (const [dx, dz, y] of [[0.03, 0.02, 0.055], [-0.04, 0.03, 0.06], [0.0, -0.045, 0.075], [0.045, -0.03, 0.09]] as const) biscuit(kit, [tin[0] + dx, tin[1] + y, tin[2] + dz], 0.052, 1.45, 0.4 + dx * 20);
  kit.at(tin[0] - 0.13, tin[1] + 0.055, tin[2] + 0.1, 0.8, () => { kit.turned([[0, 0.012], [0.134, 0.01], [0.136, -0.012], [0.128, -0.012], [0.126, 0.002], [0, 0.002]], { color: '#4e6f86', kind: 'brass', vary: 0.03 }, 18); }, 1.15);
  // A crooked stick with a lantern, so that she can see what she is doing at night.
  const post = by(0.46, PERCH.to - 0.12), top: V3 = [post[0] * 0.93, PERCH.y + 1.16, post[2] * 0.93];
  kit.tube(curve([post, [post[0] * 1.03, PERCH.y + 0.6, post[2] * 1.03], [post[0] * 0.99, PERCH.y + 1.12, post[2] * 0.99], top], 4), (t) => 0.028 - 0.012 * t, STICKS[1]!, 6);
  kit.tube([top, [top[0], top[1] - 0.09, top[2]]], 0.006, { color: '#4a3a2c' }, 4, false);
  kit.lantern(top[0], top[1] - 0.08, top[2], 0.46, 0.05, '#ffbf62', 6);
  // A bunting she once started and never finished.
  const b = by(-0.78, PERCH.to - 0.06);
  kit.log(b, [b[0], b[1] + 0.8, b[2]], 0.02, 0.014, STICKS[3]!, 5);
  const line = sag([post[0] * 0.995, PERCH.y + 1.02, post[2] * 0.995], [b[0], b[1] + 0.78, b[2]], 0.2, 15);
  kit.tube(line, 0.005, { color: '#d9c9a5' }, 4, false);
  line.slice(1, 13).forEach((p, i) => { const q = line[i + 2]!, m: V3 = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2], c = ['#c4513a', '#e0b04a', '#5f8a7d', '#e9dcc2'][i % 4]!; kit.tris([p[0], p[1], p[2], q[0], q[1], q[2], m[0], m[1] - 0.12, m[2]], [0, 0, 1, 0, 0, 1, 0, 0, 1], [0, 0, 1, 0, 0.5, 1], [0, 1, 2, 0, 2, 1], { color: c, kind: 'cloth', vary: 0.06 }); });
}
/** Round, golden, a hole in the middle, eight holes from a fork. */
export function biscuit(kit: Kit, p: V3, r: number, pitch = 0, yaw = 0): void {
  kit.at(...p, yaw, () => {
    const pts: [number, number][] = []; for (let i = 0; i <= 12; i++) { const a = (i / 12) * TAU; pts.push([r * (0.66 + 0.34 * Math.cos(a)), r * 0.2 * Math.sin(a)]); }
    kit.turned(pts.reverse(), { color: mixHex('#d99a45', '#e8b565', 0.4), kind: 'skin', vary: 0.03 }, 26);
    for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; kit.rock(Math.sin(a) * r * 0.66, r * 0.19, Math.cos(a) * r * 0.66, r * 0.05, r * 0.03, r * 0.05, { color: '#8a5424', kind: 'skin' }, 3); }
  }, pitch);
}

/** What holds it together: branches as thick as an arm, wound in and out of each other, with moss where the rain stays longest. */
function* plait(kit: Kit): Generator<void> {
  const thick: Look[] = [{ color: '#7d5a3d', kind: 'bark', moss: 0.35, vary: 0.08 }, { color: '#8d6a47', kind: 'bark', moss: 0.2, vary: 0.08 }, { color: '#6a4b35', kind: 'bark', moss: 0.45, vary: 0.08 }], segs = LOW ? 60 : 108;
  // Three strands under the moss at the edge of the land.
  for (let k = 0; k < 3; k++) {
    const pts: V3[] = []; for (let i = 0; i <= segs; i++) { const a = (i / segs) * TAU, f = a * 13 + (k / 3) * TAU, w = noise3(Math.sin(a) * 4, Math.cos(a) * 4, k * 7) - 0.5; pts.push(at(a, HOLLOW + 0.125 + 0.052 * Math.cos(f) + 0.03 * w, 0.012 + 0.046 * Math.sin(f) + 0.03 * w)); } pts[segs] = pts[0]!;
    kit.tube(pts, (t, a) => 0.05 * (0.86 + 0.34 * noise3(t * 60, Math.cos(a) * 2, k * 3)), thick[k]!, LOW ? 6 : 8, false);
  }
  yield;
  // And a loose, thick crown of them round the outside, high enough to lean your back on.
  for (let k = 0; k < 9; k++) {
    const p1 = kit.r(0, TAU), p2 = kit.r(0, TAU), n1 = 3 + (k % 3), n2 = 4 + (k % 4), r0 = PERCH.to + 0.03 + 0.05 * (k % 3), y0 = lerp(-0.42, 0.03, k / 8), w0 = kit.r(0.036, 0.066), pts: V3[] = [];
    for (let i = 0; i <= segs; i++) { const a = (i / segs) * TAU; pts.push(at(a, r0 + 0.085 * Math.sin(a * n1 + p1) + 0.03 * noise3(Math.sin(a) * 7, Math.cos(a) * 7, k), y0 + 0.062 * Math.sin(a * n2 + p2) + 0.03 * Math.sin(a * 9 + p1))); } pts[segs] = pts[0]!;
    kit.tube(pts, (t, a) => w0 * (0.8 + 0.42 * noise3(t * 44, Math.cos(a) * 2, k * 3)), thick[k % 3]!, LOW ? 6 : 7, false);
    if (k % 3 === 2) yield;
  }
  // Moss cushions, and flowers that came with the moss.
  const petal = (p: V3, s: number, c: string) => { const yaw = kit.r(0, TAU), tilt = kit.r(-0.5, 0.5); kit.at(p[0], p[1], p[2], yaw, () => { for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU, b = a + 0.42, d = a - 0.42; kit.tris([0, 0, 0, Math.sin(d) * s, 0.25 * s, Math.cos(d) * s, Math.sin(a) * s * 1.35, 0.32 * s, Math.cos(a) * s * 1.35, Math.sin(b) * s, 0.25 * s, Math.cos(b) * s], [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], [0, 0, 0, 1, 1, 1, 1, 0], [0, 1, 2, 0, 2, 3], { color: c, kind: 'cloth', vary: 0.03 }); } kit.rock(0, 0.012, 0, s * 0.3, s * 0.22, s * 0.3, { color: '#e2b03a', kind: 'skin' }, 3); }, tilt, tilt * 0.6); };
  for (let i = 0; i < (LOW ? 16 : 30); i++) {
    const inner = i % 3 === 0, a = kit.r(0, TAU);
    if (Math.abs(Math.atan2(Math.sin(a - NAN.a), Math.cos(a - NAN.a))) < 0.75 && inner) continue;
    const r = inner ? HOLLOW + 0.14 : PERCH.to + kit.r(-0.03, 0.14), y = inner ? 0.05 : 0.04, s = kit.r(0.07, 0.17), p = at(a, r, y);
    kit.rock(p[0], p[1], p[2], s, s * 0.46, s * 0.8, { color: ['#5e7a2b', '#728a33', '#4d6a2a'][i % 3]!, kind: 'leaf', moss: 1, vary: 0.08 }, LOW ? 5 : 8);
    for (let k = 0; k < i % 4; k++) petal([p[0] + kit.r(-s, s) * 0.7, p[1] + s * 0.42 + 0.01, p[2] + kit.r(-s, s) * 0.55], kit.r(0.018, 0.028), i % 5 === 0 ? '#e7a9b8' : '#f6f0e2');
  }
  yield;
  // Five feathers nobody has ever seen the bird of.
  for (const [a, r, s, yaw, tilt] of [[0.55, PERCH.to - 0.1, 0.52, 1.9, -0.12], [-0.9, PERCH.to - 0.02, 0.46, -2.5, -0.25], [1.9, HOLLOW + 0.3, 0.38, 0.4, -0.06], [-2.0, PERCH.to - 0.2, 0.5, 2.6, -0.1], [-0.2, HOLLOW + 0.42, 0.34, -0.7, -0.05]] as const) feather(kit, Math.sin(a) * r, PERCH.y + 0.03, Math.cos(a) * r, yaw, s, tilt);
}

/** The whole nest as one mesh. */
export function* weave(): Generator<void, BufferGeometry> {
  const kit = new Kit(47);
  yield* cup(kit); yield* perch(kit); yield* plait(kit);
  moss(kit); yield;
  feathers(kit); yield;
  // The lip: a roll of moss with grass in it, soft enough to lean on for a long time.
  const pts: V3[] = [], n = LOW ? 60 : 110;
  for (let i = 0; i <= n; i++) { const a = (i / n) * TAU; pts.push(at(a, LIP.r - 0.03 + 0.02 * Math.sin(a * 9), LIP.y - 0.045 + 0.02 * noise3(Math.sin(a) * 6, Math.cos(a) * 6, 2))); }
  pts[n] = pts[0]!;
  kit.tube(pts, (t, a) => 0.056 * (0.85 + 0.4 * noise3(t * 90, Math.cos(a) * 2, 6)), { color: '#5b6b2e', kind: 'leaf', moss: 1, vary: 0.02 }, 8, false);
  things(kit); yield;
  return kit.build();
}

/** The town's lake, cut off where the nest begins. */
export function smallLake(radius: number): BufferGeometry {
  const P: number[] = [], N: number[] = [], T: number[] = [], I: number[] = [], n = 48, m = 6;
  for (let j = 0; j <= m; j++) for (let i = 0; i <= n; i++) {
    const a = lerp(-1.612, 1.612, i / n);
    let far = 45; while (far < 400) { const p = damPoint(a, far + 6); if (Math.hypot(p[0] - HEART[0], p[2] - HEART[2]) > radius) break; far += 6; }
    const p = damPoint(a, lerp(DAM.outer - 0.1, far, j / m)); P.push(p[0], 0, p[2]); N.push(0, 1, 0); T.push(0, 0);
  }
  for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) { const o = j * (n + 1) + i; I.push(o, o + 1, o + n + 1, o + 1, o + n + 2, o + n + 1); }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(P), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(N), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(T), 2)); g.setIndex(I);
  return g;
}
/** The nest hangs here, in the space the whole game uses. */
export const PLACE: V3 = [...NEST];
