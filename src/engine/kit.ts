import { BufferAttribute, BufferGeometry, Color, Matrix4, Quaternion, Vector3 } from 'three';
import { fbm, noise3, rng } from './noise.ts';
import { Kind } from './paint.ts';
import type { KindName } from './paint.ts';
import type { V3 } from './sdf.ts';

export interface Look {
  color: string | V3;
  kind?: KindName;
  /** 0 to 1: how much moss gathers on upward faces. */
  moss?: number;
  /** Brightness for `glow` surfaces. */
  glow?: number;
  /** When this lights during an ignition sweep, 0 to 1. */
  phase?: number;
  /** Piece-to-piece colour variation. */
  vary?: number;
}

const tmp = new Color();
/** Hex to linear colour, the space the shaders light in. */
export function hex(c: string | V3): V3 {
  if (typeof c !== 'string') return c;
  tmp.set(c);
  return [tmp.r, tmp.g, tmp.b];
}
export const mixHex = (a: string, b: string, t: number): V3 => {
  const p = hex(a), q = hex(b);
  return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t];
};

export const WOOD = { oak: '#8a5a34', honey: '#b57a42', dark: '#5b3a25', pale: '#cfa36c', cut: '#e3bd84', red: '#8f4a2e', grey: '#8b8078' };
export const AMBER = '#ffb347';

const UP = new Vector3(0, 1, 0);

/** Gathers hand-shaped pieces into one mesh. A whole building should be one Kit and one draw call. */
export class Kit {
  private readonly P: number[] = [];
  private readonly N: number[] = [];
  private readonly C: number[] = [];
  private readonly S: number[] = [];
  private readonly T: number[] = [];
  private readonly I: number[] = [];
  private readonly rand: () => number;
  private readonly stack: Matrix4[] = [new Matrix4()];

  constructor(seed = 1) { this.rand = rng(seed); }

  r(lo = 0, hi = 1): number { return lo + (hi - lo) * this.rand(); }
  get size(): number { return this.P.length / 3; }

  /** Draw with a local frame. */
  at(x: number, y: number, z: number, yaw: number, fn: () => void, pitch = 0, roll = 0, scale = 1): this {
    const m = new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromAxisAngle(UP, yaw).multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), pitch)).multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), roll)), new Vector3(scale, scale, scale));
    this.stack.push(this.stack[this.stack.length - 1]!.clone().multiply(m));
    fn();
    this.stack.pop();
    return this;
  }

  private tint(look: Look): V3 {
    const c = hex(look.color), v = look.vary ?? 0.13;
    const k = 1 + (this.rand() - 0.5) * 2 * v, warm = (this.rand() - 0.5) * v * 0.7;
    return [c[0] * k * (1 + warm), c[1] * k, c[2] * k * (1 - warm)];
  }

  /** Raw triangles. Everything else ends here. */
  tris(pos: number[], nrm: number[], uv: number[], idx: number[], look: Look, colors?: number[]): this {
    const base = this.size, m = this.stack[this.stack.length - 1]!, c = colors ? null : this.tint(look);
    const v = new Vector3(), n = new Vector3();
    const s = [Kind[look.kind ?? 'plain'], look.moss ?? 0, look.glow ?? 0, look.phase ?? 0];
    for (let i = 0; i < pos.length / 3; i++) {
      v.set(pos[i * 3]!, pos[i * 3 + 1]!, pos[i * 3 + 2]!).applyMatrix4(m);
      n.set(nrm[i * 3]!, nrm[i * 3 + 1]!, nrm[i * 3 + 2]!).transformDirection(m);
      this.P.push(v.x, v.y, v.z);
      this.N.push(n.x, n.y, n.z);
      if (colors) this.C.push(colors[i * 3]!, colors[i * 3 + 1]!, colors[i * 3 + 2]!); else this.C.push(c![0], c![1], c![2]);
      this.S.push(s[0]!, s[1]!, s[2]!, s[3]!);
      this.T.push(uv[i * 2]!, uv[i * 2 + 1]!);
    }
    for (const i of idx) this.I.push(base + i);
    return this;
  }

  /** Copy in a finished geometry, for example a shape from the SDF mesher. */
  add(geo: BufferGeometry, matrix?: Matrix4): this {
    const base = this.size, m = this.stack[this.stack.length - 1]!.clone();
    if (matrix) m.multiply(matrix);
    const g = (k: string) => geo.getAttribute(k);
    const p = g('position'), n = g('normal'), c = g('color'), s = g('aSurf'), t = g('uv');
    const v = new Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(m); this.P.push(v.x, v.y, v.z);
      v.fromBufferAttribute(n, i).transformDirection(m); this.N.push(v.x, v.y, v.z);
      if (c) this.C.push(c.getX(i), c.getY(i), c.getZ(i)); else this.C.push(1, 1, 1);
      if (s) this.S.push(s.getX(i), s.getY(i), s.getZ(i), s.getW(i)); else this.S.push(0, 0, 0, 0);
      if (t) this.T.push(t.getX(i), t.getY(i)); else this.T.push(0, 0);
    }
    const idx = geo.index;
    if (idx) for (let i = 0; i < idx.count; i++) this.I.push(base + idx.getX(i));
    else for (let i = 0; i < p.count; i++) this.I.push(base + i);
    return this;
  }

  /** A soft-cornered block with its long axis along Z. `hew` roughens it like an adze did. */
  block(cx: number, cy: number, cz: number, w: number, h: number, d: number, look: Look, soft = 0.035, hew = 0.012): this {
    const hw = w / 2, hh = h / 2, hd = d / 2, r = Math.min(soft, hw * 0.9, hh * 0.9, hd * 0.9);
    const pos: number[] = [], nrm: number[] = [], uv: number[] = [], idx: number[] = [];
    const seed = this.rand() * 100, along = d >= w && d >= h ? 2 : w >= h ? 0 : 1;
    const faces: [V3, V3, V3][] = [[[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[-1, 0, 0], [0, 0, 1], [0, 1, 0]], [[0, 1, 0], [0, 0, 1], [1, 0, 0]], [[0, -1, 0], [1, 0, 0], [0, 0, 1]], [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [0, 1, 0], [1, 0, 0]]];
    const H: V3 = [hw, hh, hd];
    for (const [n, a, b] of faces) {
      const base = pos.length / 3;
      const stops = (axis: V3) => { const e = Math.abs(axis[0]) * hw + Math.abs(axis[1]) * hh + Math.abs(axis[2]) * hd; return [-e, -e + r, e - r, e]; };
      const sa = stops(a), sb = stops(b);
      for (const u of sa) for (const v of sb) {
        const p: V3 = [0, 1, 2].map((i) => n[i]! * H[i]! + a[i]! * u + b[i]! * v) as V3;
        const core = p.map((q, i) => Math.max(-H[i]! + r, Math.min(H[i]! - r, q))) as V3;
        const o: V3 = [p[0] - core[0], p[1] - core[1], p[2] - core[2]];
        const l = Math.hypot(...o) || 1;
        const q = core.map((k, i) => k + (o[i]! / l) * r) as V3;
        const wob = hew * 2;
        pos.push(cx + q[0] + (noise3(q[0] * 3 + seed, q[1] * 3, q[2] * 1.7) - 0.5) * wob, cy + q[1] + (noise3(q[0] * 3, q[1] * 3 + seed, q[2] * 1.7) - 0.5) * wob, cz + q[2]);
        nrm.push(o[0] / l, o[1] / l, o[2] / l);
        const len = q[along]!, across = q[(along + 1) % 3]! + q[(along + 2) % 3]!;
        uv.push(len + seed, across + seed * 0.3);
      }
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) { const o = base + i * 4 + j; idx.push(o, o + 4, o + 1, o + 1, o + 4, o + 5); }
    }
    return this.tris(pos, nrm, uv, idx, look);
  }

  /** A timber from a to b. */
  beam(a: V3, b: V3, w: number, h: number, look: Look, soft = 0.04, hew = 0.014): this {
    const A = new Vector3(...a), B = new Vector3(...b), d = B.clone().sub(A), len = d.length();
    if (len < 1e-4) return this;
    d.normalize();
    const x = Math.abs(d.y) > 0.995 ? new Vector3(1, 0, 0) : new Vector3().crossVectors(UP, d).normalize();
    const y = new Vector3().crossVectors(d, x);
    this.stack.push(this.stack[this.stack.length - 1]!.clone().multiply(new Matrix4().makeBasis(x, y, d).setPosition(A.add(B).multiplyScalar(0.5))));
    this.block(0, 0, 0, w, h, len, look, soft, hew);
    this.stack.pop();
    return this;
  }

  /** A cheap thin board: 12 triangles with normals bent outward so edges still catch light. */
  board(cx: number, cy: number, cz: number, w: number, h: number, d: number, look: Look): this {
    const pos: number[] = [], nrm: number[] = [], uv: number[] = [], idx: number[] = [], s = this.rand() * 50;
    const F: [V3, V3, V3][] = [[[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[-1, 0, 0], [0, 0, 1], [0, 1, 0]], [[0, 1, 0], [0, 0, 1], [1, 0, 0]], [[0, -1, 0], [1, 0, 0], [0, 0, 1]], [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [0, 1, 0], [1, 0, 0]]];
    for (const [n, a, b] of F) {
      const o = pos.length / 3;
      for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
        const p = [0, 1, 2].map((i) => n[i]! + a[i]! * u + b[i]! * v);
        pos.push(cx + p[0]! * w / 2, cy + p[1]! * h / 2, cz + p[2]! * d / 2);
        const m = [0, 1, 2].map((i) => n[i]! + (a[i]! * u + b[i]! * v) * 0.22), l = Math.hypot(m[0]!, m[1]!, m[2]!);
        nrm.push(m[0]! / l, m[1]! / l, m[2]! / l);
        uv.push(p[2]! * d / 2 + s, (p[0]! * w + p[1]! * h) / 2 + s * 0.3);
      }
      idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
    }
    return this.tris(pos, nrm, uv, idx, look);
  }

  /** A tube along points, with a radius for each. Roots, ropes, branches, pipes. */
  tube(points: V3[], radius: number | ((t: number, angle: number) => number), look: Look, sides = 8, caps = true): this {
    const pts = points.map((p) => new Vector3(...p)), n = pts.length;
    const pos: number[] = [], nrm: number[] = [], uv: number[] = [], idx: number[] = [], s = this.rand() * 40;
    const rad = typeof radius === 'number' ? () => radius : radius;
    let side = new Vector3();
    let run = 0;
    for (let i = 0; i < n; i++) {
      const dir = pts[Math.min(n - 1, i + 1)]!.clone().sub(pts[Math.max(0, i - 1)]!).normalize();
      if (i === 0) side = (Math.abs(dir.y) > 0.9 ? new Vector3(1, 0, 0) : new Vector3().crossVectors(UP, dir)).normalize();
      side.sub(dir.clone().multiplyScalar(side.dot(dir))).normalize();
      const other = new Vector3().crossVectors(dir, side);
      if (i > 0) run += pts[i]!.distanceTo(pts[i - 1]!);
      const t = i / (n - 1);
      for (let j = 0; j <= sides; j++) {
        const a = (j / sides) * Math.PI * 2, r = rad(t, a), c = Math.cos(a), q = Math.sin(a);
        const o = side.clone().multiplyScalar(c).addScaledVector(other, q);
        pos.push(pts[i]!.x + o.x * r, pts[i]!.y + o.y * r, pts[i]!.z + o.z * r);
        nrm.push(o.x, o.y, o.z);
        uv.push(run + s, (j / sides) * Math.PI * 2 * r + s * 0.3);
      }
    }
    const row = sides + 1;
    for (let i = 0; i < n - 1; i++) for (let j = 0; j < sides; j++) { const o = i * row + j; idx.push(o, o + 1, o + row, o + 1, o + row + 1, o + row); }
    this.tris(pos, nrm, uv, idx, look);
    if (caps) for (const end of [0, n - 1]) {
      const dir = (end ? pts[n - 1]!.clone().sub(pts[n - 2]!) : pts[0]!.clone().sub(pts[1]!)).normalize();
      const P: number[] = [pts[end]!.x + dir.x * 0.01, pts[end]!.y + dir.y * 0.01, pts[end]!.z + dir.z * 0.01], N: number[] = [dir.x, dir.y, dir.z], T: number[] = [0, 0], I: number[] = [];
      for (let j = 0; j <= sides; j++) { const o = (end * row + j) * 3; P.push(pos[o]!, pos[o + 1]!, pos[o + 2]!); N.push(dir.x, dir.y, dir.z); T.push(Math.cos(j) * 0.1, Math.sin(j) * 0.1); }
      for (let j = 1; j <= sides; j++) if (end) I.push(0, j, j + 1); else I.push(0, j + 1, j);
      this.tris(P, N, T, I, look.kind === 'wood' || look.kind === 'bark' ? { ...look, color: WOOD.cut, kind: 'wood', moss: 0 } : look);
    }
    return this;
  }

  /** A round log with pale cut ends and a slightly uneven girth. */
  log(a: V3, b: V3, ra: number, rb: number, look: Look, sides = 10): this {
    const seed = this.rand() * 90, pts: V3[] = [], steps = 5;
    for (let i = 0; i <= steps; i++) { const t = i / steps; pts.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]); }
    return this.tube(pts, (t, ang) => (ra + (rb - ra) * t) * (0.94 + 0.14 * noise3(Math.cos(ang) * 1.4 + seed, Math.sin(ang) * 1.4, t * 3)), look, sides);
  }

  /** A shape turned on a lathe: pairs of [radius, height]. */
  turned(profile: [number, number][], look: Look, sides = 18, x = 0, y = 0, z = 0): this {
    const pos: number[] = [], nrm: number[] = [], uv: number[] = [], idx: number[] = [];
    profile.forEach(([r, h], i) => {
      const [r0, h0] = profile[Math.max(0, i - 1)]!, [r1, h1] = profile[Math.min(profile.length - 1, i + 1)]!;
      const l = Math.hypot(h1 - h0, r1 - r0) || 1, nr = (h1 - h0) / l, ny = -(r1 - r0) / l;
      for (let j = 0; j <= sides; j++) {
        const a = (j / sides) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
        pos.push(x + c * r, y + h, z + s * r); nrm.push(c * nr, ny, s * nr); uv.push(h * 1.0, (j / sides) * 6.28 * Math.max(r, 0.1));
      }
    });
    const row = sides + 1;
    for (let i = 0; i < profile.length - 1; i++) for (let j = 0; j < sides; j++) { const o = i * row + j; idx.push(o, o + row, o + 1, o + 1, o + row, o + row + 1); }
    return this.tris(pos, nrm, uv, idx, look);
  }

  /** A weathered boulder. Squash it for paving stones. */
  rock(cx: number, cy: number, cz: number, rx: number, ry: number, rz: number, look: Look, detail = 9): this {
    const pos: number[] = [], nrm: number[] = [], uv: number[] = [], idx: number[] = [], seed = this.rand() * 200, yaw = this.rand() * 6.28;
    const shape = (dx: number, dy: number, dz: number): V3 => {
      // Clipping a sphere with a few planes gives the flat facets real stones have.
      let k = 1;
      for (let i = 0; i < 9; i++) {
        const a = noise3(i, seed, 1) * 6.28, b = noise3(i, seed, 5) * 2 - 1, s = Math.sqrt(1 - b * b);
        const d = dx * s * Math.cos(a) + dy * b + dz * s * Math.sin(a);
        if (d > 0.55) k = Math.min(k, 0.80 / d);
      }
      k *= 0.93 + 0.14 * fbm(dx * 1.8 + seed, dy * 1.8, dz * 1.8, 3);
      const X = dx * k * rx, Z = dz * k * rz;
      return [X * Math.cos(yaw) - Z * Math.sin(yaw), dy * k * ry, X * Math.sin(yaw) + Z * Math.cos(yaw)];
    };
    const row = detail * 2 + 1;
    for (let i = 0; i <= detail; i++) for (let j = 0; j < row; j++) {
      const p = (i / detail) * Math.PI, a = (j / (row - 1)) * Math.PI * 2;
      const q = shape(Math.sin(p) * Math.cos(a), Math.cos(p), Math.sin(p) * Math.sin(a));
      pos.push(cx + q[0], cy + q[1], cz + q[2]); uv.push(a * rx, p * ry); nrm.push(0, 0, 0);
    }
    for (let i = 0; i < detail; i++) for (let j = 0; j < row - 1; j++) { const o = i * row + j; idx.push(o, o + 1, o + row, o + 1, o + row + 1, o + row); }
    smoothNormals(pos, nrm, idx, row, detail);
    return this.tris(pos, nrm, uv, idx, look);
  }

  /** Overlapping shingles laid over any curved surface. u runs along the eave, v climbs to the ridge. */
  shingles(surface: (u: number, v: number) => V3, acrossM: number, upM: number, look: Look, tile = 0.42, rows = 0): this {
    const nRows = rows || Math.max(3, Math.round(upM / (tile * 0.62)));
    const e = 0.004;
    for (let r = 0; r < nRows; r++) {
      const v = r / nRows, n = Math.max(3, Math.round(acrossM / tile));
      for (let i = 0; i < n + 1; i++) {
        const u = (i + (r % 2 ? 0 : 0.5) + (this.rand() - 0.5) * 0.18) / n;
        if (u < 0.002 || u > 0.998) continue;
        const p = new Vector3(...surface(u, v)), du = new Vector3(...surface(Math.min(1, u + e), v)).sub(new Vector3(...surface(Math.max(0, u - e), v))).normalize();
        const dv = new Vector3(...surface(u, Math.min(1, v + e * 4))).sub(new Vector3(...surface(u, Math.max(0, v - e * 4)))).normalize();
        const nn = new Vector3().crossVectors(dv, du).normalize();
        if (nn.y < 0) nn.negate();
        const x = new Vector3().crossVectors(nn, dv).normalize();
        const lift = 0.05 + this.rand() * 0.035;
        this.stack.push(this.stack[this.stack.length - 1]!.clone().multiply(new Matrix4().makeBasis(x, nn, dv).setPosition(p.addScaledVector(nn, lift))));
        this.at(0, 0, 0, (this.rand() - 0.5) * 0.12, () => {
          const w = tile * (0.86 + this.rand() * 0.22), l = tile * (1.35 + this.rand() * 0.35);
          this.board(0, 0, l * 0.32, w, 0.055, l, look);
        }, 0.10 + this.rand() * 0.05);
        this.stack.pop();
      }
    }
    return this;
  }

  /** A hanging lantern: the town's signature. Returns nothing; pair it with a Lamp for real light. */
  lantern(x: number, y: number, z: number, s: number, phase: number, color = AMBER, glow = 5): this {
    const frame: Look = { color: '#4a2f1f', kind: 'wood' };
    this.block(x, y - 0.40 * s, z, 0.40 * s, 0.05 * s, 0.40 * s, frame, 0.02 * s, 0.004);
    this.block(x, y - 0.02 * s, z, 0.46 * s, 0.05 * s, 0.46 * s, frame, 0.02 * s, 0.004);
    this.turned([[0.24 * s, 0], [0.13 * s, 0.10 * s], [0.03 * s, 0.17 * s], [0, 0.19 * s]], frame, 8, x, y, z);
    for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const) this.block(x + a * 0.165 * s, y - 0.21 * s, z + b * 0.165 * s, 0.035 * s, 0.36 * s, 0.035 * s, frame, 0.01 * s, 0);
    this.block(x, y - 0.21 * s, z, 0.27 * s, 0.32 * s, 0.27 * s, { color, kind: 'glow', glow, phase, vary: 0.04 }, 0.05 * s, 0);
    return this;
  }

  build(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.P), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(this.N), 3));
    g.setAttribute('color', new BufferAttribute(new Float32Array(this.C), 3));
    g.setAttribute('aSurf', new BufferAttribute(new Float32Array(this.S), 4));
    g.setAttribute('uv', new BufferAttribute(new Float32Array(this.T), 2));
    g.setIndex(this.size > 65535 ? new BufferAttribute(new Uint32Array(this.I), 1) : new BufferAttribute(new Uint16Array(this.I), 1));
    return g;
  }
}

function smoothNormals(pos: number[], nrm: number[], idx: number[], row: number, detail: number): void {
  const v = (i: number) => new Vector3(pos[i * 3]!, pos[i * 3 + 1]!, pos[i * 3 + 2]!);
  for (let t = 0; t < idx.length; t += 3) {
    const [a, b, c] = [idx[t]!, idx[t + 1]!, idx[t + 2]!], A = v(a), n = v(b).sub(A).cross(v(c).sub(A));
    for (const i of [a, b, c]) { nrm[i * 3]! += n.x; nrm[i * 3 + 1]! += n.y; nrm[i * 3 + 2]! += n.z; }
  }
  // Join the seam and the poles.
  for (let i = 0; i <= detail; i++) {
    const a = i * row, b = a + row - 1;
    for (let k = 0; k < 3; k++) { const s = nrm[a * 3 + k]! + nrm[b * 3 + k]!; nrm[a * 3 + k] = s; nrm[b * 3 + k] = s; }
  }
  for (const pole of [0, detail * row]) {
    const s = [0, 0, 0];
    for (let j = 0; j < row; j++) for (let k = 0; k < 3; k++) s[k]! += nrm[(pole + j) * 3 + k]!;
    for (let j = 0; j < row; j++) for (let k = 0; k < 3; k++) nrm[(pole + j) * 3 + k] = s[k]!;
  }
  for (let i = 0; i < nrm.length; i += 3) { const l = Math.hypot(nrm[i]!, nrm[i + 1]!, nrm[i + 2]!) || 1; nrm[i]! /= l; nrm[i + 1]! /= l; nrm[i + 2]! /= l; }
}

/** Points along a smooth curve through the given ones. */
export function curve(points: V3[], per = 8): V3[] {
  const out: V3[] = [], at = (i: number) => points[Math.max(0, Math.min(points.length - 1, i))]!;
  for (let i = 0; i < points.length - 1; i++) for (let s = 0; s < per; s++) {
    const t = s / per, a = at(i - 1), b = at(i), c = at(i + 1), d = at(i + 2);
    out.push([0, 1, 2].map((k) => 0.5 * (2 * b[k]! + (c[k]! - a[k]!) * t + (2 * a[k]! - 5 * b[k]! + 4 * c[k]! - d[k]!) * t * t + (3 * b[k]! - a[k]! - 3 * c[k]! + d[k]!) * t * t * t)) as V3);
  }
  out.push([...at(points.length - 1)] as V3);
  return out;
}

/** A rope that sags. */
export const sag = (a: V3, b: V3, drop: number, steps = 10): V3[] => Array.from({ length: steps + 1 }, (_, i) => {
  const t = i / steps;
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - drop * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t] as V3;
});
