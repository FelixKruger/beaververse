// Six kinds of tree. Each kind is a few shapes grown once and planted many times.
import { BufferAttribute, BufferGeometry, Group, InstancedMesh, Matrix4, Mesh, Quaternion, ShaderMaterial, Vector3 } from 'three';
import type { Isle } from '../../shared/isle.ts';
import { canopy, crownGeometry, sprayGeometry } from '../engine/foliage.ts';
import type { Mass, Spray } from '../engine/foliage.ts';
import { curve, Kit } from '../engine/kit.ts';
import { clamp, lerp, rng, smoothstep as ease } from '../engine/noise.ts';
import { paint } from '../engine/paint.ts';
import { quality } from '../engine/quality.ts';
import type { V3 } from '../engine/sdf.ts';
import { GLSL_WORLD, U } from '../engine/uniforms.ts';
import type { Planted } from './shape.ts';
import { lean, v3 } from './tones.ts';

type Kind = Exclude<Isle['trees']['kind'], 'none'>;
const low = quality.land < 130;
/** Grow them simpler: on a phone, or when there are so many that nobody could tell. */
let few = low;
const SUN: V3 = [0.37, 0.28, 0.88];

interface Template {
  wood?: BufferGeometry; crown?: BufferGeometry; glass?: BufferGeometry;
  /** Trunk radius, for bumping into. */
  girth: number; tall: number;
  /** How far the trunk has wandered from its root at the height a ribbon is tied. */
  waist?: [x: number, z: number];
  /** A cap you can stand on. */
  cap?: { y: number; r: number };
  /** Where it glows, if it does. */
  light?: { y: number; radius: number; color: V3 };
}

const tones = (color: string, shift = 0) => {
  const c = shift ? `#${lean(color, shift > 0 ? 0.05 : 0.45, Math.abs(shift), 1, 1 + shift * 0.3).getHexString()}` : color;
  return { dark: v3(lean(c, 0.62, 0.17, 0.85, 0.50)), mid: v3(lean(c, 0.14, 0.06, 1, 1)), light: v3(lean(c, 0.14, 0.34, 1.02, 1.36, 0.05)), mixed: 0 };
};

/** Where a ribbon goes, in metres up an unscaled tree. */
export const WAIST = 0.9;
/** A trunk with roots that grip and limbs that reach for the leaves. */
function trunk(kit: Kit, spine: V3[], r0: number, r1: number, roots: number, limbs: V3[], color: string, from = 0.55): [number, number] {
  const look = { color, kind: 'bark', moss: 0.25 } as const, line = curve(spine, few ? 2 : 4), sides = few ? 6 : 9, salt = kit.r(0, 50);
  if (few) { roots = Math.min(3, roots); limbs = limbs.slice(0, 4); }
  kit.tube(line, (t, a) => lerp(r0, r1, Math.pow(t, 0.75)) * (1 + 1.1 * Math.pow(Math.max(0, 1 - t * 5.5), 2) * (0.75 + 0.45 * Math.sin(a * roots + salt)) + 0.10 * Math.sin(a * 3 + t * 5)), look, sides, false);
  for (let i = 0; i < roots; i++) { const a = (i / roots) * 6.283 + salt, d = r0 * (2.6 + kit.r() * 1.8), c = Math.cos(a), s = Math.sin(a), b = spine[0]!; kit.tube(curve([[b[0] + c * r0 * 0.35, r0 * 2.5, b[2] + s * r0 * 0.35], [b[0] + c * r0 * 0.95, r0 * 1.4, b[2] + s * r0 * 0.95], [b[0] + c * d * 0.6, r0 * 0.45, b[2] + s * d * 0.6], [b[0] + c * d + s * 0.3, -0.5, b[2] + s * d - c * 0.3]], 2), (t) => r0 * (t < 0.3 ? lerp(0.12, 0.46, t / 0.3) : lerp(0.46, 0.16, (t - 0.3) / 0.7)), look, few ? 4 : 6, false); }
  limbs.forEach((q, i) => { const k = from + (1 - from) * (i / Math.max(1, limbs.length)), p = line[Math.min(line.length - 1, Math.floor(k * (line.length - 1)))]!, mid: V3 = [lerp(p[0], q[0], 0.62), lerp(p[1], q[1], 0.36), lerp(p[2], q[2], 0.62)]; kit.tube(curve([p, mid, q], 2), (t) => r1 * (0.95 - 0.6 * t), look, few ? 4 : 6, false); });
  const w = line.reduce((a, b) => (Math.abs(b[1] - WAIST) < Math.abs(a[1] - WAIST) ? b : a));
  return [w[0], w[2]];
}

/** Cards of one kind laid over leafy lumps. */
function dress(masses: Mass[], leaf: Spray['leaf'], size: number, density: number, seed: number, spin: () => number): Spray[] {
  const out: Spray[] = [], R = rng(seed);
  for (const p of masses) {
    const n = Math.round((4 * Math.PI * p.r * p.r * density * (few ? 0.5 : 1)) / (size * size)), sq = p.squash ?? 0.8;
    for (let i = 0; i < n; i++) {
      const y = 1 - 2 * ((i + 0.5) / n), a = i * 2.39996 + R() * 0.8, s = Math.sqrt(1 - y * y), d: V3 = [s * Math.cos(a), y, s * Math.sin(a)], r = p.r * (0.80 + 0.24 * R()), at: V3 = [p.c[0] + d[0] * r, p.c[1] + d[1] * r * sq, p.c[2] + d[2] * r];
      if (masses.some((q) => q !== p && Math.hypot(at[0] - q.c[0], (at[1] - q.c[1]) / (q.squash ?? 0.8), at[2] - q.c[2]) < q.r * 0.7)) continue;
      const k = clamp(0.46 + d[1] * 0.42 + (R() - 0.5) * 0.3), from = k < 0.5 ? p.dark : p.mid, to = k < 0.5 ? p.mid : p.light, t = (k % 0.5) * 2;
      out.push({ at, out: d, color: [0, 1, 2].map((q) => lerp(from[q]!, to[q]!, k >= 1 ? 1 : t)) as V3, size: size * (0.75 + 0.55 * R()), spin: spin(), leaf, shade: 0.8 + 0.2 * R(), sky: 0.55 + 0.45 * (d[1] * 0.5 + 0.5), sun: 0.7 + 0.3 * (d[1] * 0.5 + 0.5) });
    }
  }
  return out;
}

function merge(...list: BufferGeometry[]): BufferGeometry {
  const g = new BufferGeometry(), I: number[] = [];
  let base = 0;
  for (const p of list) { for (let i = 0; i < p.index!.count; i++) I.push(p.index!.getX(i) + base); base += p.getAttribute('position').count; }
  for (const k of ['position', 'normal', 'color', 'aCard', 'aLight']) { const size = list[0]!.getAttribute(k).itemSize, out = new Float32Array(base * size); let o = 0; for (const p of list) { out.set(p.getAttribute(k).array, o); o += p.getAttribute(k).array.length; } g.setAttribute(k, new BufferAttribute(out, size)); }
  g.setIndex(I); g.computeBoundingSphere(); g.boundingSphere!.radius += 1.5;
  return g;
}
/** Upright cards squeezed into long slips, for leaves that hang. */
function narrow(g: BufferGeometry): BufferGeometry { const c = g.getAttribute('aCard'); for (let i = 0; i < c.count; i++) { c.setX(i, c.getX(i) * 0.36); c.setY(i, c.getY(i) * 1.35); } return g; }
const crown = (masses: Mass[], size: number, density: number, seed: number) => crownGeometry(masses, { size, density: density * (few ? 0.42 : 1), detail: few ? 5 : 8, seed, sun: SUN });

const GROW: Record<Kind, (color: string, seed: number, n: number) => Template> = {
  broad(color, seed, n) {
    const R = rng(seed), kit = new Kit(seed), base = tones(color, [0, 0.10, -0.08][n]), accent = tones(color, 0.28), sway: V3 = [0.7 + R() * 0.7, 0, -0.3 + R() * 0.6], H = 5.6 + n * 0.7, masses: Mass[] = [];
    masses.push({ c: [sway[0], H + 0.6, sway[2]], r: 3.0, squash: 0.80, ...base, mixed: 0.14, other: accent });
    for (let i = 0; i < (few ? 4 : 8); i++) { const a = i * 2.39996 + R(), d = 2.2 + R() * 1.2, r = 1.55 + R() * 0.95; masses.push({ c: [sway[0] * (1 + 0.3 * R()) + Math.cos(a) * d, H - 1.6 + R() * 2.4, sway[2] + Math.sin(a) * d], r, squash: 0.74, ...(i === n ? accent : base) }); }
    const waist = trunk(kit, [[0, -0.5, 0], [0.12, 1.3, 0.05], [-0.10 + sway[0] * 0.2, 3.1, 0.1], [sway[0] * 0.8, H - 0.6, sway[2] * 0.8]], 0.36, 0.16, 5, masses.slice(1, 6).map((m) => m.c), '#7a5a43', 0.5);
    return { waist, wood: kit.build(), crown: crown(masses, 1.05, 1.15, seed), girth: 0.4, tall: H + 3 };
  },
  pine(color, seed, n) {
    const R = rng(seed), kit = new Kit(seed), t = tones(color, [0, -0.10, 0.08][n]), H = 9 + n * 1.9, rows = few ? 6 + n : 9 + n, wide = 2.5 - n * 0.12, cards: Spray[] = [], bend = (y: number) => 0.32 * Math.sin((y / H) * 2.4 + n);
    for (let i = 0; i < rows; i++) {
      const k = i / (rows - 1), y = lerp(H * 0.17, H * 0.93, k), r = lerp(wide, 0.38, Math.pow(k, 0.86)) * (0.92 + 0.16 * R());
      // A skirt of boughs, solid enough that the sky never shows through the middle.
      const drop = 0.42 * r + 0.35, skirt = [0, 1, 2].map((q) => lerp(t.dark[q]!, t.mid[q]!, 0.30 + 0.25 * k)) as V3;
      kit.turned([[0.04, y + drop * 1.15], [r * 0.42, y + drop * 0.42], [r * 0.80, y - drop * 0.16], [r * 0.90, y - drop * 0.42], [r * 0.45, y - drop * 0.18]], { color: skirt, kind: 'leaf', vary: 0.08 }, few ? 7 : 11, bend(y), 0, 0);
      const cardsHere = Math.round((9 + r * 17) * (few ? 0.42 : 1));
      for (let j = 0; j < cardsHere; j++) { const a = (j / cardsHere) * 6.283 + i * 0.7 + R() * 0.3, out = r * (0.74 + 0.36 * R()), light = R() * 0.34 + 0.24 * k + 0.30; cards.push({ at: [bend(y) + Math.cos(a) * out, y - 0.16 * r - 0.30 * out * 0.5 + 0.35 * R(), Math.sin(a) * out], out: [Math.cos(a) * 0.86, 0.5, Math.sin(a) * 0.86], color: [0, 1, 2].map((q) => lerp(light < 0.5 ? t.dark[q]! : t.mid[q]!, light < 0.5 ? t.mid[q]! : t.light[q]!, (light % 0.5) * 2)) as V3, size: (few ? 0.78 : 0.60) + 0.16 * r, spin: Math.PI + (R() - 0.5) * 1.3, leaf: 'pine', shade: 0.72 + 0.28 * R(), sun: 0.65 + 0.35 * k, sky: 0.6 + 0.4 * k }); }
    }
    cards.push({ at: [bend(H), H + 0.15, 0], out: [0, 1, 0], color: t.light, size: 0.8, spin: 0, leaf: 'pine' });
    const waist = trunk(kit, [[0, -0.5, 0], [bend(H * 0.3), H * 0.3, 0], [bend(H * 0.92), H * 0.92, 0]], 0.27, 0.05, 4, [], '#6b4a3a');
    return { waist, wood: kit.build(), crown: sprayGeometry(cards), girth: 0.32, tall: H + 0.8 };
  },
  blossom(color, seed, n) {
    const R = rng(seed), kit = new Kit(seed), t = tones(color, [0, 0.06, -0.05][n]), H = 4.5 + n * 0.5, masses: Mass[] = [], lie = 0.7 + n * 0.4;
    masses.push({ c: [lie, H + 0.7, 0], r: 2.5, squash: 0.55, ...t });
    for (let i = 0; i < (few ? 5 : 8); i++) { const a = i * 2.39996 + R(), d = 2.3 + R() * 1.2; masses.push({ c: [lie + Math.cos(a) * d, H - 0.6 + R() * 1.1, Math.sin(a) * d], r: 1.4 + R() * 0.8, squash: 0.52, ...t }); }
    // Old cherry shape: the trunk leans out few and forks early.
    const waist = trunk(kit, [[0, -0.5, 0], [-0.32, 0.9, 0.1], [0.18, 2.0, -0.12], [lie * 0.9, H - 0.7, 0]], 0.38, 0.17, 5, masses.slice(1).map((m) => [m.c[0], m.c[1] - 0.1, m.c[2]] as V3), '#5d4440', 0.34);
    return { waist, wood: kit.build(), crown: merge(crown(masses, 1, 0, seed), sprayGeometry(dress(masses, 'blossom', 0.95, 1.5, seed, () => R() * 6.283))), girth: 0.42, tall: H + 1.6 };
  },
  willow(color, seed, n) {
    const R = rng(seed), kit = new Kit(seed), t = tones(color, [0, -0.07, 0.08][n]), H = 6 + n * 0.7, masses: Mass[] = [{ c: [0.3, H, 0], r: 2.0, squash: 0.68, ...t }], cards: Spray[] = [];
    for (let i = 0; i < 5; i++) { const a = i * 1.2566 + R(), d = 1.5 + R() * 0.5; masses.push({ c: [0.3 + Math.cos(a) * d, H - 0.5 + R() * 0.7, Math.sin(a) * d], r: 1.15 + R() * 0.4, squash: 0.66, ...t }); }
    const strands = few ? 24 : 42;
    for (let i = 0; i < strands; i++) {
      const a = i * 2.39996, d = 1.5 + 1.75 * Math.sqrt(R()), foot = 0.5 + R() * R() * 3.4, x = 0.3 + Math.cos(a) * d, z = Math.sin(a) * d, high = H + 0.5 - 0.26 * d * d * 0.8, step = few ? 0.42 : 0.30;
      for (let y = high; y > foot; y -= step) { const k = (high - y) / (high - foot), out = 1 + 0.10 * Math.sin(k * 2.6); cards.push({ at: [0.3 + (x - 0.3) * out + (R() - 0.5) * 0.10, y, z * out + (R() - 0.5) * 0.10], out: [Math.cos(a) * 0.9, 0.35, Math.sin(a) * 0.9], color: [0, 1, 2].map((q) => lerp(t.mid[q]!, t.light[q]!, 0.15 + 0.75 * k)) as V3, size: (few ? 0.70 : 0.68) - 0.26 * k, spin: Math.PI + (R() - 0.5) * 0.5, leaf: 'pine', shade: 0.74 + 0.26 * R(), sky: 0.7, sun: 0.75 }); }
    }
    const waist = trunk(kit, [[0, -0.5, 0], [0.22, 1.4, 0.1], [-0.05, 3.0, 0], [0.3, H - 0.5, 0]], 0.44, 0.2, 6, masses.slice(1).map((m) => m.c), '#7d6a4c', 0.45);
    return { waist, wood: kit.build(), crown: merge(crown(masses, 1, 0, seed), sprayGeometry(dress(masses, 'ivy', 0.9, 1.0, seed, () => R() * 6.283)), narrow(sprayGeometry(cards))), girth: 0.5, tall: H + 1.6 };
  },
  mushroom(color, seed, n) {
    const kit = new Kit(seed), H = [2.4, 4.6, 6.9][n]!, W = [1.7, 2.5, 3.1][n]!, bend = [0.2, 0.5, -0.6][n]!;
    const glow = lean(color, 0.14, 0.42, 1, 1.5, 0.12), cap = tones(color), pale = lean(color, 0.10, 0.6, 0.35, 1.5, 0.22);
    const one = (x: number, z: number, h: number, w: number, lie: number) => {
      const topX = x + lie, seg = few ? 11 : 20, rows: [number, number][] = [[0, 0.62], [0.30, 0.60], [0.56, 0.50], [0.78, 0.33], [0.93, 0.12], [1.0, -0.10], [0.97, -0.20], [0.90, -0.17]];
      kit.tube(curve([[x, -0.4, z], [x + lie * 0.1, h * 0.3, z], [x + lie * 0.75, h * 0.72, z], [topX, h, z]], few ? 2 : 4), (t, a) => w * (0.155 + 0.10 * Math.pow(1 - t, 2.4) + 0.05 * Math.max(0, t - 0.85) * 6) * (1 + 0.05 * Math.sin(a * 5)), { color: v3(pale), kind: 'skin', vary: 0.05 }, few ? 8 : 12, false);
      // Skirt.
      kit.turned([[w * 0.17, h * 0.80], [w * 0.36, h * 0.74], [w * 0.40, h * 0.71], [w * 0.17, h * 0.77]], { color: v3(pale), kind: 'cloth', vary: 0.05 }, few ? 10 : 16, x + lie * 0.80, 0, z);
      const P: number[] = [], C: number[] = [], T: number[] = [], I: number[] = [];
      rows.forEach(([r, y], i) => { for (let j = 0; j <= seg; j++) { const a = (j / seg) * 6.283, wob = 1 + 0.05 * Math.sin(a * 3 + n) * r, k = ease(0, 1, r); P.push(topX + Math.cos(a) * r * w * wob, h + y * w * 0.72 + 0.05 * w * Math.sin(a * 2 + n) * r, z + Math.sin(a) * r * w * wob); T.push(a, y); for (let q = 0; q < 3; q++) C.push(lerp(cap.mid[q]! * 0.92, cap.light[q]!, k * 0.5)); if (i && j) { const o = i * (seg + 1) + j; I.push(o - seg - 2, o - 1, o - seg - 1, o - seg - 1, o - 1, o); } } });
      const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(P), 3)); g.setIndex(I); g.computeVertexNormals();
      kit.tris(P, Array.from(g.getAttribute('normal').array), T, I, { color: '#fff', kind: 'skin' }, C);
      // Gills, lit from somewhere inside.
      const gills = few ? 18 : 36, under: number[] = [], nrm: number[] = [], uv: number[] = [], idx: number[] = [], tint: number[] = [];
      for (let j = 0; j < gills; j++) for (const [b, r, y] of [[0, 0.16, -0.02], [1, 0.16, -0.02], [0, 0.93, -0.15], [1, 0.93, -0.15]] as const) { const a = ((j + b) / gills) * 6.283, dark = b ? 1 : 0.45; under.push(topX + Math.cos(a) * r * w, h + y * w * 0.72 + (b ? 0.05 * w * Math.sin(r * 3) : 0), z + Math.sin(a) * r * w); nrm.push(0, -1, 0); uv.push(a, r); tint.push(glow.r * dark, glow.g * dark, glow.b * dark); }
      for (let j = 0; j < gills; j++) { const o = j * 4; idx.push(o, o + 2, o + 1, o + 1, o + 2, o + 3); }
      kit.tris(under, nrm, uv, idx, { color: '#fff', kind: 'glow', glow: 1.0 }, tint);
      const spots = Math.round((5 + w * 3) * (few ? 0.6 : 1));
      for (let j = 0; j < spots; j++) { const r = 0.22 + 0.66 * Math.sqrt(kit.r()), a = j * 2.39996, y = 0.62 - 0.52 * Math.pow(r, 2.6), s = w * (0.05 + 0.055 * kit.r()) * (1.25 - r * 0.6); kit.rock(topX + Math.cos(a) * r * w, h + y * w * 0.72, z + Math.sin(a) * r * w, s, s * 0.42, s, { color: v3(glow), kind: 'glow', glow: 1.3, vary: 0.05 }, 3); }
    };
    one(0, 0, H, W, bend); one(0.9 + n * 0.3, 0.6, H * 0.36, W * 0.34, 0.12); if (n) one(-0.7 - n * 0.2, 0.9, H * 0.22, W * 0.24, -0.08);
    return { wood: kit.build(), girth: W * 0.24, tall: H + W * 0.45, cap: { y: H + W * 0.40, r: W * 0.62 }, light: { y: H - W * 0.45, radius: 3.4 + W * 1.7, color: [glow.r * 0.9, glow.g * 0.9, glow.b * 0.9] } };
  },
  crystal(color, seed, n) {
    const R = rng(seed), P: number[] = [], N: number[] = [], C: number[] = [], S: number[] = [], t = tones(color, [0, 0.10, -0.10][n]), H = 5.4 + n * 1.7;
    const shard = (from: V3, to: V3, r: number, tone: number) => {
      const a = new Vector3(...from), d = new Vector3(...to).sub(a), len = d.length(), z = d.clone().normalize(), x = new Vector3(z.y, -z.x, 0.3).cross(z).normalize(), y = new Vector3().crossVectors(z, x), turn = R() * 6;
      const at = (k: number, w: number, j: number) => { const g = turn + (j / 6) * 6.283, wob = 1 + 0.22 * Math.sin(j * 2.4 + tone * 9); return a.clone().addScaledVector(d, k).addScaledVector(x, Math.cos(g) * r * w * wob).addScaledVector(y, Math.sin(g) * r * w * wob); };
      const tri = (p: Vector3, q: Vector3, s: Vector3, ks: V3) => { const m = q.clone().sub(p).cross(s.clone().sub(p)).normalize(); [p, q, s].forEach((v, i) => { P.push(v.x, v.y, v.z); N.push(m.x, m.y, m.z); const k = ks[i]!; C.push(...[0, 1, 2].map((c) => lerp(lerp(t.dark[c]!, t.mid[c]!, Math.min(1, k * 1.6)), t.light[c]!, Math.max(0, k * 1.5 - 0.6)))); S.push(k, tone); }); };
      const lip = 0.70 + 0.16 * R();
      for (let j = 0; j < 6; j++) { const p = at(0, 0.62, j), q = at(0, 0.62, j + 1), u = at(lip, 1, j), v = at(lip + 0.05 * Math.sin(j * 3), 1, j + 1), tip = a.clone().addScaledVector(d, 1).addScaledVector(x, r * 0.2); tri(p, u, q, [0, lip, 0]); tri(q, u, v, [0, lip, lip]); tri(u, tip, v, [lip, 1, lip]); }
      return len;
    };
    shard([0, -0.5, 0], [0.3, H, 0.1], 0.42, 0.2);
    for (let i = 0; i < 5; i++) { const a = i * 2.39996 + R(); shard([Math.cos(a) * 0.3, -0.4, Math.sin(a) * 0.3], [Math.cos(a) * (1.0 + R()), H * (0.22 + 0.24 * R()), Math.sin(a) * (1.0 + R())], 0.20 + R() * 0.12, R()); }
    // Branches: shorter and flatter towards the top, each with splinters of its own.
    const arms = few ? 7 : 11;
    for (let i = 0; i < arms; i++) {
      const k = 0.34 + 0.58 * (i / arms), a = i * 2.39996 + R() * 0.4, reach = lerp(2.5, 0.7, k) * (0.8 + 0.4 * R()), from: V3 = [0.3 * k, H * k * 0.96, 0.1 * k], to: V3 = [from[0] + Math.cos(a) * reach, from[1] + reach * (0.62 + 0.3 * R()), from[2] + Math.sin(a) * reach];
      shard(from, to, 0.13 + 0.06 * (1 - k), R());
      for (let j = 0; j < (few ? 1 : 3); j++) { const q = 0.45 + j * 0.2, p: V3 = [lerp(from[0], to[0], q), lerp(from[1], to[1], q), lerp(from[2], to[2], q)], b = a + (j % 2 ? 1 : -1) * 0.9; shard(p, [p[0] + Math.cos(b) * reach * 0.34, p[1] + reach * (0.34 + 0.2 * R()), p[2] + Math.sin(b) * reach * 0.34], 0.075, R()); }
    }
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(P), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(N), 3)); g.setAttribute('color', new BufferAttribute(new Float32Array(C), 3)); g.setAttribute('aShard', new BufferAttribute(new Float32Array(S), 2));
    return { glass: g, girth: 0.5, tall: H, light: { y: 0.9, radius: 6, color: [t.light[0] * 0.75, t.light[1] * 0.75, t.light[2] * 0.75] } };
  },
};

let glass: ShaderMaterial | null = null;
/** Facets that hold the sky, with a slow light deep inside. */
const crystalMaterial = () => (glass ??= new ShaderMaterial({
  vertexColors: true, uniforms: { ...U }, defines: { LAMPS: quality.lamps },
  vertexShader: `attribute vec2 aShard; varying vec3 vW, vN, vC; varying vec2 vS; void main() { mat4 m = modelMatrix * instanceMatrix; vec4 w = m * vec4(position, 1.0); vW = w.xyz; vN = normalize(mat3(m) * normal); vC = color; vS = aShard; gl_Position = projectionMatrix * viewMatrix * w; }`,
  fragmentShader: `${GLSL_WORLD} varying vec3 vW, vN, vC; varying vec2 vS;
    void main() { vec3 n = normalize(vN), v = normalize(cameraPosition - vW); vec4 a = texture2D(uDetail, vec2(vW.x + vW.z, vW.y) * 0.21 + vS.y); n = normalize(n + (vec3(a.r, a.b, a.a) - 0.5) * 0.10);
      float face = max(dot(n, v), 0.0), edge = pow(1.0 - face, 3.0), sun = paintRamp(dot(n, uSunDir)); vec3 R = reflect(-v, n), back = refract(-v, n, 0.72);
      vec3 through = skyColor(vec3(back.x, abs(back.y) * 0.6 + 0.05, back.z)); vec3 c = vC * (uSunCol * sun * 0.30 + uSkyMid * 0.16 + uSkyTop * 0.14) + vC * vC * through * 1.2;
      c = mix(c, skyColor(vec3(R.x, abs(R.y), R.z)) * 0.9, 0.14 + 0.60 * edge + 0.22 * step(0.72, fract(vS.y * 7.0 + n.x * 1.7))); c += uSunCol * pow(max(dot(n, normalize(uSunDir + v)), 0.0), 90.0) * 0.8 + vC * uSunCol * pow(max(dot(-v, uSunDir), 0.0), 3.0) * 0.5;
      float beat = 0.75 + 0.25 * sin(uTime * 0.8 + vW.x * 0.3 + vW.z * 0.4 - vS.x * 3.0), core = (1.0 - vS.x) * (0.4 + face); c += vC * vC * (core * core * 3.6 + 0.10) * beat * (0.12 + 0.75 * uNight) * (0.55 + 0.9 * a.r);
      c += vC * lampLight(vW, n) * 0.8; gl_FragColor = vec4(air(c, vW, cameraPosition), 1.0); }`,
}));

const SHAPES = low ? 2 : 3;
const UP = new Vector3(0, 1, 0);

let parted: ShaderMaterial | null = null;
/** Leaves that thin out when they hang right in front of the lens, so walking under a willow never blinds anyone. */
function parting(leaves: ShaderMaterial): ShaderMaterial {
  if (parted) return parted;
  parted = leaves.clone(); parted.uniforms = leaves.uniforms;
  parted.fragmentShader = leaves.fragmentShader.replace('if (a < 0.35) discard;', 'if (a < 0.35 || smoothstep(0.8, 3.4, distance(cameraPosition, vW)) < fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 0.999) discard;');
  return parted;
}

/** The trees of one kind on one island. */
export class Grove {
  readonly group = new Group();
  readonly list: Planted[];
  readonly kind: Kind;
  private readonly shapes: Template[] = [];
  private meshes: { mesh: InstancedMesh; ids: number[] }[] = [];
  private readonly scale: Float32Array;
  /** Each tree's size at the start and end of a change. */
  private readonly from: Float32Array;
  private readonly to: Float32Array;
  private readonly tall: number;
  private readonly dyes: { attr: BufferAttribute; from: Float32Array; to: Float32Array }[] = [];
  readonly color: string;

  constructor(kind: Kind, color: string, seed: number, list: Planted[], gravity: number) {
    this.kind = kind; this.color = color; this.list = list;
    // Light air makes them stretch, heavy air makes them squat.
    this.tall = 1 + (1 - gravity) * 0.30;
    this.scale = new Float32Array(list.length).fill(1); this.from = new Float32Array(list.length).fill(1); this.to = new Float32Array(list.length).fill(1);
    few = low || list.length > 26;
    for (let n = 0; n < SHAPES; n++) this.shapes.push(GROW[kind](color, (seed % 9973) + n * 71 + 5, n));
    this.remake();
  }
  /** Sort the trees into one mesh for each shape. */
  remake(): void {
    for (const { mesh } of this.meshes) { mesh.removeFromParent(); mesh.dispose(); }
    this.meshes = [];
    for (let n = 0; n < SHAPES; n++) {
      const ids = this.list.flatMap((t, i) => (this.pick(t) === n ? [i] : [])), s = this.shapes[n]!;
      if (!ids.length) continue;
      const put = (mesh: Mesh, name: string) => { mesh.name = name; mesh.castShadow = true; mesh.receiveShadow = name !== 'leaves'; this.meshes.push({ mesh: mesh as InstancedMesh, ids }); this.group.add(mesh); };
      const blank = ids.map(() => new Matrix4());
      if (s.wood) put(new InstancedMesh(s.wood, paint({ local: true }, true), ids.length), 'trunks');
      if (s.glass) put(new InstancedMesh(s.glass, crystalMaterial(), ids.length), 'crystals');
      if (s.crown) { const m = canopy(s.crown, 'broad', blank); m.material = parting(m.material as ShaderMaterial); put(m, 'leaves'); }
    }
    for (const m of this.meshes) m.mesh.frustumCulled = false;
  }
  private pick(t: Planted): number { return t.heart ? SHAPES - 1 : t.pick % SHAPES; }
  shapeOf(t: Planted): Template { return this.shapes[this.pick(t)]!; }
  /** Metres its trunk, crown and so on are stretched by. */
  size(i: number): number { return this.list[i]!.size * this.scale[i]!; }
  get stretch(): number { return this.tall; }
  end(i: number): number { return this.to[i]!; }
  /** True once nothing here is left standing. */
  get empty(): boolean { return this.to.every((v) => v === 0); }

  place(ground: (x: number, z: number) => number): void {
    const m = new Matrix4(), q = new Quaternion(), p = new Vector3(), s = new Vector3();
    for (const { mesh, ids } of this.meshes) {
      ids.forEach((id, k) => { const t = this.list[id]!, g = Math.max(0.0001, t.size * this.scale[id]!); mesh.setMatrixAt(k, m.compose(p.set(t.x, ground(t.x, t.z) - 0.12 * g, t.z), q.setFromAxisAngle(UP, t.yaw), s.set(g, g * this.tall, g))); });
      mesh.instanceMatrix.needsUpdate = true;
    }
  }
  /** Say how big each tree should end up. Those already standing start full size, the rest sprout. */
  aim(start: (t: Planted, i: number) => number, end: (t: Planted) => number): void { this.list.forEach((t, i) => { this.from[i] = start(t, i); this.to[i] = end(t); }); }
  /** Take over the look of the grove it replaces, then drift to its own colours. */
  dyeFrom(old: Grove): void {
    if (old.kind !== this.kind || old.color === this.color) return;
    this.shapes.forEach((s, n) => { for (const k of ['crown', 'glass', 'wood'] as const) { const a = s[k]?.getAttribute('color') as BufferAttribute | undefined, b = old.shapes[n]?.[k]?.getAttribute('color'); if (a && b && a.count === b.count) this.dyes.push({ attr: a, from: Float32Array.from(b.array), to: Float32Array.from(a.array) }); } });
  }
  step(k: number): void {
    // A small overshoot, as if each one shrugged into place.
    const spring = k >= 1 ? 1 : 1 - Math.pow(1 - k, 3) * Math.cos(k * 5.2);
    this.list.forEach((_, i) => { this.scale[i] = lerp(this.from[i]!, this.to[i]!, this.to[i]! > this.from[i]! ? spring : Math.min(1, k * 1.6)); });
    for (const d of this.dyes) { for (let i = 0; i < d.from.length; i++) d.attr.array[i] = lerp(d.from[i]!, d.to[i]!, k); d.attr.needsUpdate = true; }
    if (k >= 1) this.dyes.length = 0;
  }
  dispose(): void { for (const s of this.shapes) for (const g of [s.wood, s.crown, s.glass]) g?.dispose(); for (const { mesh } of this.meshes) mesh.dispose(); }
}

