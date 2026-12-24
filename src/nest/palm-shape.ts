// The shape of a paw thirty metres wide, cut in the background while you ride up. Pure numbers: no page, no scene.
import { BufferAttribute, BufferGeometry, Vector3 } from 'three';
import { rng, smoothstep } from '../engine/noise.ts';
import { addWeights, limb, meshSdf, smax, smin } from '../engine/sdf.ts';
import type { Bone, Sdf, V3 } from '../engine/sdf.ts';
import { padAt, PALM, palmTop } from '../../shared/palm.ts';

/** Every finger is two bones. The thumb is the last one, on the -x side, because it is a right paw with the palm up. */
export interface Finger { at: V3; fan: number; rise: [number, number]; long: [number, number]; r: [number, number, number] }
export const FINGERS: readonly Finger[] = [
  { at: [-10.9, -1.6, 12.2], fan: -0.36, rise: [0.16, 0.62], long: [9.6, 9], r: [4.5, 4.0, 3.5] },
  { at: [-3.8, -1.9, 15.0], fan: -0.11, rise: [0.14, 0.58], long: [11.2, 10], r: [4.7, 4.2, 3.7] },
  { at: [3.8, -1.9, 15.0], fan: 0.11, rise: [0.14, 0.58], long: [11.2, 10], r: [4.7, 4.2, 3.7] },
  { at: [10.9, -1.6, 12.2], fan: 0.36, rise: [0.16, 0.62], long: [9.6, 9], r: [4.5, 4.0, 3.5] },
  { at: [-14.2, -2.0, -3.4], fan: -0.98, rise: [0.12, 0.42], long: [8.6, 8], r: [4.8, 4.2, 3.6] },
];
const along = (fan: number, rise: number): Vector3 => new Vector3(Math.sin(fan) * Math.cos(rise), Math.sin(rise), Math.cos(fan) * Math.cos(rise));
const plus = (a: V3, d: Vector3, l: number): V3 => [a[0] + d.x * l, a[1] + d.y * l, a[2] + d.z * l];

/** The skeleton: the palm, the wrist, then each finger's two parts. `parent` counts in this same list. */
export const BONES: readonly Bone[] = (() => {
  const list: Bone[] = [
    { name: 'palm', parent: -1, head: [0, -4.5, -8], tail: [0, -4, 9], radius: 9 },
    { name: 'wrist', parent: 0, head: [0, -5, -15], tail: [0, -4, PALM.elbow], radius: 10 },
  ];
  FINGERS.forEach((f, i) => {
    const mid = plus(f.at, along(f.fan, f.rise[0]), f.long[0]), tip = plus(mid, along(f.fan, f.rise[1]), f.long[1]);
    list.push({ name: `a${i}`, parent: 0, head: f.at, tail: mid, radius: 3.4 }, { name: `b${i}`, parent: 2 + i * 2, head: mid, tail: tip, radius: 3.1 });
  });
  return list;
})();
/** The inside of each bone: where its palm side looks. */
const INSIDE = BONES.map((b, i) => {
  if (i < 2) return new Vector3(0, 1, 0);
  const d = new Vector3(b.tail[0] - b.head[0], b.tail[1] - b.head[1], b.tail[2] - b.head[2]).normalize();
  return new Vector3(0, 1, 0).addScaledVector(d, -d.y).normalize();
});

const SKIN: V3 = [0.205, 0.088, 0.062], FOLD: V3 = [0.098, 0.036, 0.029], PAD: V3 = [0.46, 0.2, 0.165], WORN: V3 = [0.61, 0.32, 0.265];
const mix = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

const wrist = limb([0, -5.2, -10], [0, -5, PALM.wrist - 6], 10.6, 12.2);
const digits = FINGERS.map((f, i) => { const a = BONES[2 + i * 2]!, b = BONES[3 + i * 2]!, one = limb(a.head, a.tail, f.r[0], f.r[1]), two = limb(b.head, b.tail, f.r[1], f.r[2]); return (x: number, y: number, z: number) => smin(one(x, y, z), two(x, y, z), 1.6); });
/** The pad at the end of each finger, and the smaller one under it: an egg pressed into the inside. */
const beans = FINGERS.flatMap((f, i) => ([[BONES[3 + i * 2]!, INSIDE[3 + i * 2]!, 0.72, f.r[2] * 0.92, 4.6], [BONES[2 + i * 2]!, INSIDE[2 + i * 2]!, 0.62, f.r[1] * 0.74, 3.5]] as const).map(([b, inside, t, wide, long]) => {
  const d = new Vector3(b.tail[0] - b.head[0], b.tail[1] - b.head[1], b.tail[2] - b.head[2]).normalize(), r = b.name[0] === 'b' ? (f.r[1] + f.r[2]) / 2 : (f.r[0] + f.r[1]) / 2;
  const c = new Vector3(...b.head).lerp(new Vector3(...b.tail), t).addScaledVector(inside, r - 0.55), side = new Vector3().crossVectors(inside, d);
  return { c, d, inside, side, wide, long, thick: 1.25 };
}));
const bean = (x: number, y: number, z: number): number => {
  let best = 99;
  for (const b of beans) {
    const px = x - b.c.x, py = y - b.c.y, pz = z - b.c.z;
    if (Math.abs(px) + Math.abs(py) + Math.abs(pz) > 14) continue;
    const l = (px * b.d.x + py * b.d.y + pz * b.d.z) / b.long, s = (px * b.side.x + py * b.side.y + pz * b.side.z) / b.wide, n = (px * b.inside.x + py * b.inside.y + pz * b.inside.z) / b.thick, k0 = Math.hypot(l, s, n), k1 = Math.hypot(l / b.long, s / b.wide, n / b.thick);
    best = Math.min(best, k0 < 1e-4 ? -b.thick : (k0 * (k0 - 1)) / k1);
  }
  return best;
};
const flesh: Sdf = (x, y, z) => {
  const k0 = Math.hypot(x / 17.2, (y + 4.4) / 8.6, (z + 0.6) / 17), k1 = Math.hypot(x / 17.2 ** 2, (y + 4.4) / 8.6 ** 2, (z + 0.6) / 17 ** 2), body = k0 < 1e-4 ? -8.6 : (k0 * (k0 - 1)) / k1;
  let d = smin(body, wrist(x, y, z), 7), g = digits[0]!(x, y, z);
  for (let i = 1; i < 5; i++) g = smin(g, digits[i]!(x, y, z), 0.9);
  d = smin(d, g, 3.4);
  // The hollow is exactly the floor that feet use.
  const r = Math.hypot(x, z);
  if (r < 24 && y > -9) d = smax(d, (y - palmTop(x, z)) * 0.9 - smoothstep(PALM.r - 1.6, PALM.r + 4, r) * 30, 1.1);
  return smin(d, bean(x, y, z), 0.7);
};

const WHERE = BONES.map((b) => limb(b.head, b.tail, 0, 0));
/** 0 is bare skin, 1 is fur. */
function furAt(x: number, y: number, z: number, n: Vector3): number {
  let k = 0, near = 1e9;
  WHERE.forEach((w, i) => { const d = w(x, y, z) - BONES[i]!.radius; if (d < near) { near = d; k = i; } });
  const inside = INSIDE[k]!.dot(n), r = Math.hypot(x, z);
  if (k === 1) return smoothstep(0.93, 0.5, inside) + smoothstep(-17, -23, z);
  if (k === 0) return Math.max(smoothstep(PALM.r - 1.2, PALM.r + 1.6, r) * smoothstep(0.94, 0.55, inside), smoothstep(0.32, -0.05, inside));
  return smoothstep(0.34, -0.02, inside);
}

/** `fine` for good machines: smaller cells and three times the hair. */
export function sculptPalm(fine: boolean): BufferGeometry {
  const n = new Vector3(), geo = meshSdf(flesh, {
    min: [-32, -19, PALM.wrist], max: [22, 18, 40], cell: fine ? 0.62 : 1.02, shade: 3.4,
    color: (x, y, z, nx, ny, nz) => {
      n.set(nx, ny, nz);
      const fur = furAt(x, y, z, n), on = bean(x, y, z) < 0.35 ? 1 : Math.hypot(x, z) < PALM.r + 1 && ny > 0 ? smoothstep(0.02, 0.16, padAt(x, z)) : 0;
      // Lines in a palm: one round the thumb, one across.
      const life = Math.abs(Math.hypot(x + 15, z + 3) - 12.5), heart = Math.abs(z + 2.6 - 0.018 * x * x - 0.1 * x), line = on ? 0 : Math.max(smoothstep(0.75, 0.1, life), smoothstep(0.7, 0.1, heart)) * smoothstep(PALM.r, PALM.r - 3, Math.hypot(x, z));
      const skin = mix(mix(SKIN, FOLD, line * 0.85), mix(PAD, WORN, smoothstep(0.25, 0.9, padAt(x, z))), on);
      return fur > 0.5 ? [0.9, 0.9, 0.9] : skin;
    },
    // How furry, how much of a pad, nothing.
    surf: (x, y, z, nx, ny, nz) => { n.set(nx, ny, nz); return [30, Math.min(1, furAt(x, y, z, n)), bean(x, y, z) < 0.35 || (ny > 0 && padAt(x, z) > 0.05) ? 1 : 0, 0]; },
  });
  const arm = sleeve(fine), whole = join([geo, arm, claws(fine), hair(geo, fine ? 2600 : 850, fine), hair(arm, fine ? 1500 : 450, fine)]);
  addWeights(whole, BONES as Bone[]);
  return whole;
}

/** From the wrist to where the arm of a giant takes over: wider and wider, and all of it fur. */
function sleeve(fine: boolean): BufferGeometry {
  const pos: number[] = [], nor: number[] = [], col: number[] = [], sur: number[] = [], idx: number[] = [], rows = fine ? 12 : 7, round = fine ? 40 : 24;
  for (let k = 0; k <= rows; k++) {
    const t = k / rows, z = -19 + (PALM.elbow + 19) * t, r = 10.9 + 12 * smoothstep(0.1, 1, t) + 0.5 * Math.sin(t * 9), slope = -(12 / (PALM.elbow + 19)) * 0.9;
    for (let j = 0; j < round; j++) {
      const a = (j / round) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), bump = 1 + 0.035 * Math.sin(a * 5 + z * 0.2) + 0.02 * Math.sin(a * 11 - z * 0.31), n = new Vector3(c, s, slope).normalize();
      pos.push(c * r * bump, -5.1 + s * r * 0.94 * bump, z); nor.push(n.x, n.y, n.z); const v = 0.9 - 0.18 * Math.max(0, -s); col.push(v, v, v); sur.push(30, 1, 0, 0);
      if (k < rows) { const A = k * round + j, B = k * round + ((j + 1) % round); idx.push(A, B, A + round, B, B + round, A + round); }
    }
  }
  return shape(pos, nor, col, sur, idx);
}

/** Digging claws, smooth and dark, with pale worn ends. */
function claws(fine: boolean): BufferGeometry {
  const pos: number[] = [], nor: number[] = [], col: number[] = [], sur: number[] = [], idx: number[] = [], rings = fine ? 7 : 4, round = fine ? 10 : 6;
  FINGERS.forEach((f, i) => {
    const b = BONES[3 + i * 2]!, d = along(f.fan, f.rise[1]), up = INSIDE[3 + i * 2]!, out = up.clone().negate(), side = new Vector3().crossVectors(up, d).normalize(), root = new Vector3(...b.tail).addScaledVector(d, f.r[2] * 0.5).addScaledVector(out, f.r[2] * 0.45), base = pos.length / 3;
    for (let k = 0; k <= rings; k++) {
      const t = k / rings, r = 1.45 * Math.sqrt(1 - t * 0.985), c = root.clone().addScaledVector(d, 6.6 * t).addScaledVector(up, 2.6 * t * t);
      for (let j = 0; j < round; j++) {
        const a = (j / round) * Math.PI * 2, o = side.clone().multiplyScalar(Math.cos(a) * 1.15).addScaledVector(up, Math.sin(a) * 0.8), p = c.clone().addScaledVector(o, r);
        pos.push(p.x, p.y, p.z); o.normalize(); nor.push(o.x, o.y, o.z);
        const s = 0.55 + 0.45 * Math.max(0, o.dot(up)), tone = mix([0.05, 0.03, 0.026], [0.34, 0.25, 0.19], smoothstep(0.45, 1, t)); col.push(tone[0] * s, tone[1] * s, tone[2] * s); sur.push(31, 0, 0, 0);
        if (k < rings) { const A = base + k * round + j, B = base + k * round + ((j + 1) % round); idx.push(A, B, A + round, B, B + round, A + round); }
      }
    }
  });
  return shape(pos, nor, col, sur, idx);
}

/** Tufts as long as a beaver is tall, wherever there is fur and most of all along the edge of it, where it meets the sky. */
function hair(on: BufferGeometry, count: number, fine: boolean): BufferGeometry {
  const P = on.getAttribute('position'), N = on.getAttribute('normal'), S = on.getAttribute('aSurf'), rand = rng(412), pos: number[] = [], nor: number[] = [], col: number[] = [], sur: number[] = [], idx: number[] = [];
  const seats: number[] = [];
  for (let i = 0; i < P.count; i++) { const f = S.getY(i); if (f > 0.42) for (let k = f < 0.95 ? 3 : 1; k--;) seats.push(i); }
  const n = new Vector3(), flow = new Vector3(), side = new Vector3(), p = new Vector3(), d = new Vector3(), steps = fine ? 3 : 2;
  for (let q = 0; q < count; q++) {
    const i = seats[Math.floor(rand() * seats.length)]!; n.fromBufferAttribute(N, i); p.fromBufferAttribute(P, i);
    // Fur grows from the wrist to the fingers, and a little every which way.
    flow.set((rand() - 0.5) * 0.7 + p.x * 0.012, -0.15, 1).addScaledVector(n, -n.dot(flow)).normalize();
    const edge = S.getY(i) < 0.95, long = (edge ? 1.5 : 2.3) * (0.65 + rand() * 0.8), wide = 0.2 + rand() * 0.2, lift = 0.35 + rand() * 0.5, tone = 0.72 + rand() * 0.5, base = pos.length / 3;
    side.crossVectors(n, flow).normalize(); p.addScaledVector(side, (rand() - 0.5) * 0.6).addScaledVector(n, -0.12); d.copy(flow).addScaledVector(n, lift).normalize();
    for (let k = 0; k <= steps; k++) {
      const t = k / steps, w = wide * (1 - t ** 1.6) + 0.015, shade = tone * (0.5 + 0.62 * t);
      for (const s of k === steps ? [0] : [-1, 1]) { pos.push(p.x + side.x * w * s, p.y + side.y * w * s, p.z + side.z * w * s); nor.push(n.x * 0.75 + side.x * s * 0.5 + d.x * 0.1, n.y * 0.75 + side.y * s * 0.5 + d.y * 0.1, n.z * 0.75 + side.z * s * 0.5 + d.z * 0.1); col.push(shade, shade, shade); sur.push(30, 1, 0, t); }
      p.addScaledVector(d, long / steps); d.addScaledVector(n, -0.28 * lift).normalize(); d.y -= 0.1; d.normalize();
    }
    for (let k = 0; k < steps; k++) { const A = base + k * 2; if (k === steps - 1) idx.push(A, A + 1, A + 2); else idx.push(A, A + 1, A + 2, A + 1, A + 3, A + 2); }
  }
  return shape(pos, nor, col, sur, idx);
}

function shape(pos: number[], nor: number[], col: number[], sur: number[], idx: number[]): BufferGeometry {
  const g = new BufferGeometry(), a = (name: string, list: number[], size: number) => g.setAttribute(name, new BufferAttribute(new Float32Array(list), size));
  a('position', pos, 3); a('normal', nor, 3); a('color', col, 3); a('aSurf', sur, 4); g.setIndex(idx);
  return g;
}
function join(parts: BufferGeometry[]): BufferGeometry {
  const out = new BufferGeometry(), count = parts.reduce((n, g) => n + g.getAttribute('position').count, 0), index: number[] = [];
  for (const [name, size] of [['position', 3], ['normal', 3], ['color', 3], ['aSurf', 4]] as const) { const all = new Float32Array(count * size); let o = 0; for (const g of parts) { const a = g.getAttribute(name).array; all.set(a, o); o += a.length; } out.setAttribute(name, new BufferAttribute(all, size)); }
  out.setAttribute('uv', new BufferAttribute(new Float32Array(count * 2), 2));
  let base = 0; for (const g of parts) { for (const i of g.getIndex()!.array) index.push(i + base); base += g.getAttribute('position').count; }
  out.setIndex(new BufferAttribute(count > 65535 ? new Uint32Array(index) : new Uint16Array(index), 1));
  return out;
}
