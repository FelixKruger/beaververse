import { BufferAttribute, BufferGeometry } from 'three';

/** Signed distance: negative inside. Soft unions of these give bodies and trees with no seams. */
export type Sdf = (x: number, y: number, z: number) => number;
export type V3 = [number, number, number];

export const smin = (a: number, b: number, k: number) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
};
export const smax = (a: number, b: number, k: number) => -smin(-a, -b, k);

export const ball = (cx: number, cy: number, cz: number, r: number): Sdf => (x, y, z) => Math.hypot(x - cx, y - cy, z - cz) - r;

export const egg = (cx: number, cy: number, cz: number, rx: number, ry: number, rz: number): Sdf => {
  const m = Math.min(rx, ry, rz);
  return (x, y, z) => {
    const px = (x - cx) / rx, py = (y - cy) / ry, pz = (z - cz) / rz;
    const k0 = Math.hypot(px, py, pz);
    if (k0 < 1e-4) return -m;
    const k1 = Math.hypot(px / rx, py / ry, pz / rz);
    return (k0 * (k0 - 1)) / k1;
  };
};

/** A capsule whose radius changes from a to b. */
export const limb = (a: V3, b: V3, ra: number, rb: number): Sdf => {
  const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2];
  const len2 = bx * bx + by * by + bz * bz || 1e-6;
  return (x, y, z) => {
    const px = x - a[0], py = y - a[1], pz = z - a[2];
    const t = Math.max(0, Math.min(1, (px * bx + py * by + pz * bz) / len2));
    return Math.hypot(px - bx * t, py - by * t, pz - bz * t) - (ra + (rb - ra) * t);
  };
};

export const slab = (cx: number, cy: number, cz: number, hx: number, hy: number, hz: number, r: number): Sdf => (x, y, z) => {
  const qx = Math.abs(x - cx) - hx + r, qy = Math.abs(y - cy) - hy + r, qz = Math.abs(z - cz) - hz + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0) - r;
};

export const blend = (k: number, ...parts: Sdf[]): Sdf => (x, y, z) => {
  let d = parts[0]!(x, y, z);
  for (let i = 1; i < parts.length; i++) d = smin(d, parts[i]!(x, y, z), k);
  return d;
};

export interface Bone { name: string; parent: number; head: V3; tail: V3; radius: number }

export interface MeshOptions {
  min: V3;
  max: V3;
  cell: number;
  color: (x: number, y: number, z: number, nx: number, ny: number, nz: number) => V3;
  /** kind, moss, glow, phase */
  surf?: (x: number, y: number, z: number, nx: number, ny: number, nz: number) => [number, number, number, number];
  /** Reach in metres of baked shade in creases. */
  shade?: number;
  bones?: Bone[];
}

/** Naive surface nets, skipping empty blocks, then snapping vertices onto the true surface. */
export function meshSdf(f: Sdf, o: MeshOptions): BufferGeometry {
  const { min, cell } = o;
  const nx = Math.ceil((o.max[0] - min[0]) / cell) + 1;
  const ny = Math.ceil((o.max[1] - min[1]) / cell) + 1;
  const nz = Math.ceil((o.max[2] - min[2]) / cell) + 1;
  const sx = nx + 1, sy = ny + 1, sz = nz + 1;
  const at = (i: number, j: number, k: number) => i + sx * (j + sy * k);
  const field = new Float32Array(sx * sy * sz).fill(1);
  const B = 8;
  const reach = Math.sqrt(3) * (B / 2 + 1.5) * cell * 1.35;
  const live: [number, number, number][] = [];
  for (let k = 0; k < sz; k += B) for (let j = 0; j < sy; j += B) for (let i = 0; i < sx; i += B) {
    const d = f(min[0] + (i + B / 2) * cell, min[1] + (j + B / 2) * cell, min[2] + (k + B / 2) * cell);
    const hit = Math.abs(d) < reach;
    if (hit) live.push([i, j, k]);
    for (let kk = k; kk < Math.min(k + B, sz); kk++) for (let jj = j; jj < Math.min(j + B, sy); jj++) for (let ii = i; ii < Math.min(i + B, sx); ii++) {
      field[at(ii, jj, kk)] = hit ? f(min[0] + ii * cell, min[1] + jj * cell, min[2] + kk * cell) : d > 0 ? 1 : -1;
    }
  }
  const index = new Int32Array(sx * sy * sz).fill(-1);
  const pos: number[] = [];
  const eps = cell * 0.4;
  const EDGES = [[0, 1], [0, 2], [0, 4], [1, 3], [1, 5], [2, 3], [2, 6], [3, 7], [4, 5], [4, 6], [5, 7], [6, 7]] as const;
  const v = new Float32Array(8);
  for (const [bi, bj, bk] of live) {
    for (let k = bk; k < Math.min(bk + B, nz); k++) for (let j = bj; j < Math.min(bj + B, ny); j++) for (let i = bi; i < Math.min(bi + B, nx); i++) {
      let mask = 0;
      for (let c = 0; c < 8; c++) {
        v[c] = field[at(i + (c & 1), j + ((c >> 1) & 1), k + ((c >> 2) & 1))]!;
        if (v[c]! < 0) mask |= 1 << c;
      }
      if (mask === 0 || mask === 255) continue;
      let x = 0, y = 0, z = 0, n = 0;
      for (const [a, b] of EDGES) {
        if (((mask >> a) & 1) === ((mask >> b) & 1)) continue;
        const t = v[a]! / (v[a]! - v[b]!);
        x += (a & 1) + t * ((b & 1) - (a & 1));
        y += ((a >> 1) & 1) + t * (((b >> 1) & 1) - ((a >> 1) & 1));
        z += ((a >> 2) & 1) + t * (((b >> 2) & 1) - ((a >> 2) & 1));
        n++;
      }
      index[at(i, j, k)] = pos.length / 3;
      pos.push(min[0] + (i + x / n) * cell, min[1] + (j + y / n) * cell, min[2] + (k + z / n) * cell);
    }
  }
  const tris: number[] = [];
  const quad = (a: number, b: number, c: number, d: number, flip: boolean) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    if (flip) tris.push(a, c, b, a, d, c);
    else tris.push(a, b, c, a, c, d);
  };
  for (const [bi, bj, bk] of live) {
    for (let k = bk; k < Math.min(bk + B, nz); k++) for (let j = bj; j < Math.min(bj + B, ny); j++) for (let i = bi; i < Math.min(bi + B, nx); i++) {
      const s = field[at(i, j, k)]! < 0;
      if (j > 0 && k > 0 && s !== field[at(i + 1, j, k)]! < 0) quad(index[at(i, j - 1, k - 1)]!, index[at(i, j, k - 1)]!, index[at(i, j, k)]!, index[at(i, j - 1, k)]!, !s);
      if (i > 0 && k > 0 && s !== field[at(i, j + 1, k)]! < 0) quad(index[at(i - 1, j, k - 1)]!, index[at(i - 1, j, k)]!, index[at(i, j, k)]!, index[at(i, j, k - 1)]!, !s);
      if (i > 0 && j > 0 && s !== field[at(i, j, k + 1)]! < 0) quad(index[at(i - 1, j - 1, k)]!, index[at(i, j - 1, k)]!, index[at(i, j, k)]!, index[at(i - 1, j, k)]!, !s);
    }
  }
  const count = pos.length / 3;
  const P = new Float32Array(pos), N = new Float32Array(count * 3), C = new Float32Array(count * 3), S = new Float32Array(count * 4), T = new Float32Array(count * 2);
  const reachAo = o.shade ?? cell * 6;
  for (let i = 0; i < count; i++) {
    let x = P[i * 3]!, y = P[i * 3 + 1]!, z = P[i * 3 + 2]!;
    let gx = 0, gy = 0, gz = 0;
    for (let pass = 0; pass < 2; pass++) {
      gx = f(x + eps, y, z) - f(x - eps, y, z);
      gy = f(x, y + eps, z) - f(x, y - eps, z);
      gz = f(x, y, z + eps) - f(x, y, z - eps);
      const g = Math.hypot(gx, gy, gz) || 1;
      gx /= g; gy /= g; gz /= g;
      if (pass === 0) {
        const d = Math.max(-cell, Math.min(cell, f(x, y, z)));
        x -= gx * d; y -= gy * d; z -= gz * d;
      }
    }
    P[i * 3] = x; P[i * 3 + 1] = y; P[i * 3 + 2] = z;
    N[i * 3] = gx; N[i * 3 + 1] = gy; N[i * 3 + 2] = gz;
    let occ = 0;
    for (let s = 1; s <= 4; s++) {
      const r = (reachAo * s) / 4;
      occ += Math.max(0, r - f(x + gx * r, y + gy * r, z + gz * r)) / r / 4;
    }
    const ao = 1 - 0.72 * Math.min(1, occ);
    const c = o.color(x, y, z, gx, gy, gz);
    C[i * 3] = c[0] * ao; C[i * 3 + 1] = c[1] * ao; C[i * 3 + 2] = c[2] * ao;
    const u = o.surf ? o.surf(x, y, z, gx, gy, gz) : [0, 0, 0, 0];
    S.set(u as number[], i * 4);
    T[i * 2] = x; T[i * 2 + 1] = y;
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(P, 3));
  geo.setAttribute('normal', new BufferAttribute(N, 3));
  geo.setAttribute('color', new BufferAttribute(C, 3));
  geo.setAttribute('aSurf', new BufferAttribute(S, 4));
  geo.setAttribute('uv', new BufferAttribute(T, 2));
  geo.setIndex(count > 65535 ? new BufferAttribute(new Uint32Array(tris), 1) : new BufferAttribute(new Uint16Array(tris), 1));
  if (o.bones) addWeights(geo, o.bones);
  return geo;
}

/** Bind each vertex to its nearest bones, with sharp enough falloff that paws do not drag the belly. */
export function addWeights(geo: BufferGeometry, bones: Bone[]): void {
  const P = geo.getAttribute('position');
  const idx = new Uint16Array(P.count * 4), wgt = new Float32Array(P.count * 4);
  const segs = bones.map((b) => limb(b.head, b.tail, b.radius, b.radius));
  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i);
    const near = segs.map((s, b) => ({ b, w: 1 / Math.pow(Math.max(s(x, y, z) + bones[b]!.radius * 0.5, 0.004), 5) })).sort((p, q) => q.w - p.w).slice(0, 4);
    const sum = near.reduce((a, n) => a + n.w, 0);
    near.forEach((n, j) => { idx[i * 4 + j] = n.b; wgt[i * 4 + j] = n.w / sum; });
  }
  geo.setAttribute('skinIndex', new BufferAttribute(idx, 4));
  geo.setAttribute('skinWeight', new BufferAttribute(wgt, 4));
}
